from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import urljoin
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models.fuel_fetch_log import FuelFetchLog
from app.models.fuel_price_current import FuelPriceCurrent
from app.models.fuel_price_history import FuelPriceHistory

logger = logging.getLogger(__name__)

PAKISTAN_TZ = ZoneInfo("Asia/Karachi")
SANITY_MAX_CHANGE = Decimal("80")
DEFAULT_HISTORY_PAGE_LIMIT = 10

OGRA_LISTING_URL = "https://www.ogra.org.pk/notified-petroleum-prices"
PSO_CANDIDATE_URLS = [
    "https://www.psopk.com/en/product-and-services/consumer-fuels",
    "https://www.psopk.com/en",
    "https://psopk.com/en/product-and-services/consumer-fuels",
    "https://psopk.com/en",
]
PAKFUEL_CANDIDATE_URLS = [
    "https://pakfuel.com/petrol-price-in-pakistan",
    "https://pakfuel.com/petrol-prices-in-pakistan",
    "https://pakfuel.com/diesel-price-in-pakistan",
]
GLOBALPETROLPRICES_GASOLINE_URL = "https://www.globalpetrolprices.com/Pakistan/gasoline_prices/"
GLOBALPETROLPRICES_DIESEL_URL = "https://www.globalpetrolprices.com/Pakistan/diesel_prices/"

FUEL_PRICE_FIELDS: tuple[str, ...] = (
    "petrol_price",
    "diesel_hsd_price",
    "diesel_lsd_price",
    "kerosene_price",
    "lpg_price",
    "cng_region_1_price",
    "cng_region_2_price",
)

MANDATORY_FUEL_FIELDS: tuple[str, ...] = (
    "petrol_price",
    "diesel_hsd_price",
)

CHANGE_FIELD_BY_PRICE_FIELD: dict[str, str] = {
    field: field.replace("_price", "_change") for field in FUEL_PRICE_FIELDS
}

FUEL_LABELS: dict[str, str] = {
    "petrol_price": "Petrol",
    "diesel_hsd_price": "High Speed Diesel",
    "diesel_lsd_price": "Light Speed Diesel",
    "kerosene_price": "Kerosene Oil",
    "lpg_price": "LPG",
    "cng_region_1_price": "CNG Region I",
    "cng_region_2_price": "CNG Region II",
}

FUEL_UNITS: dict[str, str] = {
    "petrol_price": "L",
    "diesel_hsd_price": "L",
    "diesel_lsd_price": "L",
    "kerosene_price": "L",
    "lpg_price": "Kg",
    "cng_region_1_price": "Kg",
    "cng_region_2_price": "Kg",
}

FUEL_KEYWORD_GROUPS: dict[str, list[tuple[str, ...]]] = {
    "petrol_price": [("petrol",), ("motor spirit",)],
    "diesel_hsd_price": [("high speed diesel",), ("hsd",)],
    "diesel_lsd_price": [("light speed diesel",), ("lsd",)],
    "kerosene_price": [("kerosene",), ("super kerosene",), ("sko",)],
    "lpg_price": [("lpg",), ("liquefied petroleum gas",)],
    "cng_region_1_price": [("cng", "region-i"), ("cng", "region 1"), ("cng", "r-1")],
    "cng_region_2_price": [("cng", "region-ii"), ("cng", "region 2"), ("cng", "r-2")],
}

FUEL_REGEX_PATTERNS: dict[str, list[str]] = {
    "petrol_price": [
        r"(?:petrol|motor\s*spirit|\bms\b)[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "diesel_hsd_price": [
        r"(?:high\s*speed\s*diesel|\bhsd\b)[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
        r"diesel[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "diesel_lsd_price": [
        r"(?:light\s*speed\s*diesel|\blsd\b)[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "kerosene_price": [
        r"(?:kerosene|super\s*kerosene|\bsko\b)[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "lpg_price": [
        r"(?:lpg|liquefied\s*petroleum\s*gas)[^0-9]{0,70}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "cng_region_1_price": [
        r"cng[^\n]{0,60}region[-\s]*i(?!i)[^0-9]{0,50}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
        r"cng[^\n]{0,60}region\s*1[^0-9]{0,50}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
    "cng_region_2_price": [
        r"cng[^\n]{0,60}region[-\s]*ii[^0-9]{0,50}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
        r"cng[^\n]{0,60}region\s*2[^0-9]{0,50}(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)",
    ],
}


@dataclass
class ScrapedFuelPrices:
    revision_date: date
    source_name: str
    source_url: str
    petrol_price: Decimal | None = None
    diesel_hsd_price: Decimal | None = None
    diesel_lsd_price: Decimal | None = None
    kerosene_price: Decimal | None = None
    lpg_price: Decimal | None = None
    cng_region_1_price: Decimal | None = None
    cng_region_2_price: Decimal | None = None

    def price_map(self) -> dict[str, Decimal | None]:
        return {field: _to_decimal(getattr(self, field, None)) for field in FUEL_PRICE_FIELDS}


class FuelPriceFetchError(RuntimeError):
    def __init__(self, message: str, steps: list[dict[str, str]]):
        super().__init__(message)
        self.steps = steps


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _to_float(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)


def _to_decimal(value: Decimal | str | float | int | None) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _coerce_price(raw: str) -> Decimal | None:
    candidate = raw.replace(",", "").strip()
    if not candidate:
        return None

    try:
        value = Decimal(candidate)
    except Exception:
        return None

    if value < Decimal("20") or value > Decimal("1200"):
        return None
    return value.quantize(Decimal("0.01"))


def _normalize_text_from_html(html: str) -> str:
    soup = BeautifulSoup(html, "lxml")
    text = soup.get_text("\n")
    return re.sub(r"[ \t]+", " ", text)


def _extract_numbers(text: str) -> list[Decimal]:
    values: list[Decimal] = []
    for match in re.finditer(r"(?:rs\.?\s*)?(\d{2,4}(?:,\d{3})?(?:\.\d{1,2})?)", text, flags=re.IGNORECASE):
        coerced = _coerce_price(match.group(1))
        if coerced is not None:
            values.append(coerced)
    return values


def _parse_effective_date(text: str) -> date | None:
    patterns = [
        r"effective\s+dated\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
        r"effective\s+date\s*[:\-]?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
        r"effective\s+from\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
        r"w\.?e\.?f\.?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
        r"effective\s+dated\s*(\d{1,2}[\-/]\d{1,2}[\-/]\d{4})",
    ]

    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if not match:
            continue

        raw = match.group(1).strip().replace("  ", " ")
        for fmt in ("%B %d, %Y", "%B %d %Y", "%b %d, %Y", "%b %d %Y", "%d-%m-%Y", "%d/%m/%Y"):
            try:
                return datetime.strptime(raw, fmt).date()
            except ValueError:
                continue

    return None


def _extract_price_by_keywords(lines: list[str], keyword_groups: list[tuple[str, ...]]) -> Decimal | None:
    lowered_lines = [line.lower() for line in lines]

    for idx, lowered in enumerate(lowered_lines):
        for keywords in keyword_groups:
            if all(keyword in lowered for keyword in keywords):
                phrase = ".*?".join(re.escape(word) for word in keywords)
                pattern = rf"{phrase}[^0-9]{{0,80}}(?:rs\.?\s*)?(\d{{2,4}}(?:,\d{{3}})?(?:\.\d{{1,2}})?)"
                line_match = re.search(pattern, lines[idx], flags=re.IGNORECASE)
                if line_match:
                    coerced = _coerce_price(line_match.group(1))
                    if coerced is not None:
                        return coerced

                window = " ".join(lines[max(0, idx - 1): idx + 2])
                numbers = _extract_numbers(window)
                if numbers:
                    return numbers[0]

    full_text = "\n".join(lines)
    for keywords in keyword_groups:
        phrase = ".*?".join(re.escape(word) for word in keywords)
        pattern = rf"{phrase}[^0-9]{{0,100}}(?:rs\.?\s*)?(\d{{2,4}}(?:,\d{{3}})?(?:\.\d{{1,2}})?)"
        match = re.search(pattern, full_text, flags=re.IGNORECASE | re.DOTALL)
        if not match:
            continue
        coerced = _coerce_price(match.group(1))
        if coerced is not None:
            return coerced

    return None


def _extract_price_by_patterns(text: str, patterns: list[str]) -> Decimal | None:
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE | re.DOTALL)
        if not match:
            continue
        coerced = _coerce_price(match.group(1))
        if coerced is not None:
            return coerced
    return None


def _extract_prices_from_text(text: str) -> dict[str, Decimal | None]:
    lines = [line.strip() for line in text.splitlines() if line and line.strip()]
    extracted: dict[str, Decimal | None] = {}

    for field in FUEL_PRICE_FIELDS:
        price = _extract_price_by_patterns(text, FUEL_REGEX_PATTERNS.get(field, []))
        if price is None:
            price = _extract_price_by_keywords(lines, FUEL_KEYWORD_GROUPS.get(field, []))
        extracted[field] = price

    return extracted


def _ensure_mandatory_prices(prices: dict[str, Decimal | None]) -> None:
    missing = [FUEL_LABELS[field] for field in MANDATORY_FUEL_FIELDS if prices.get(field) is None]
    if missing:
        raise ValueError("Could not identify mandatory prices from source content: " + ", ".join(missing))


def _build_scraped_payload(
    *,
    revision_date: date,
    source_name: str,
    source_url: str,
    prices: dict[str, Decimal | None],
) -> ScrapedFuelPrices:
    return ScrapedFuelPrices(
        revision_date=revision_date,
        source_name=source_name,
        source_url=source_url,
        petrol_price=prices.get("petrol_price"),
        diesel_hsd_price=prices.get("diesel_hsd_price"),
        diesel_lsd_price=prices.get("diesel_lsd_price"),
        kerosene_price=prices.get("kerosene_price"),
        lpg_price=prices.get("lpg_price"),
        cng_region_1_price=prices.get("cng_region_1_price"),
        cng_region_2_price=prices.get("cng_region_2_price"),
    )


def _extract_ogra_download_link(html: str, base_url: str) -> str | None:
    href_matches = re.findall(r"href=[\"']([^\"']*/download/\d+)[\"']", html, flags=re.IGNORECASE)
    for href in href_matches:
        return urljoin(base_url, href)

    plain_matches = re.findall(r"https?://www\.ogra\.org\.pk/download/\d+", html, flags=re.IGNORECASE)
    if plain_matches:
        return plain_matches[0]

    return None


def _extract_text_from_pdf(pdf_bytes: bytes) -> str:
    try:
        import fitz  # type: ignore
    except Exception as exc:
        raise RuntimeError("PDF parser unavailable for OGRA source") from exc

    try:
        with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
            return "\n".join(page.get_text("text") for page in doc)
    except Exception as exc:
        raise RuntimeError("Failed to parse OGRA PDF content") from exc


async def _scrape_ogra(client: httpx.AsyncClient) -> ScrapedFuelPrices:
    listing = await client.get(OGRA_LISTING_URL)
    listing.raise_for_status()

    download_url = _extract_ogra_download_link(listing.text, OGRA_LISTING_URL)
    if not download_url:
        raise RuntimeError("OGRA latest download link was not found")

    source_response = await client.get(download_url)
    source_response.raise_for_status()

    content_type = source_response.headers.get("content-type", "").lower()
    if "pdf" in content_type or source_response.content.startswith(b"%PDF"):
        source_text = _extract_text_from_pdf(source_response.content)
    else:
        source_text = _normalize_text_from_html(source_response.text)

    prices = _extract_prices_from_text(source_text)
    _ensure_mandatory_prices(prices)

    revision_date = _parse_effective_date(source_text) or _parse_effective_date(_normalize_text_from_html(listing.text))
    if revision_date is None:
        revision_date = datetime.now(PAKISTAN_TZ).date()

    return _build_scraped_payload(
        revision_date=revision_date,
        source_name="OGRA",
        source_url=download_url,
        prices=prices,
    )


def _parse_globalpetrolprices_date(text: str) -> date | None:
    match = re.search(
        r"(?:updated\s+on|latest\s+update\s+from)\s+(\d{1,2}-[A-Za-z]{3}-\d{4})",
        text,
        flags=re.IGNORECASE,
    )
    if not match:
        return None

    raw = match.group(1)
    try:
        return datetime.strptime(raw, "%d-%b-%Y").date()
    except ValueError:
        return None


def _parse_globalpetrolprices_pkr(text: str, pattern: str) -> Decimal | None:
    match = re.search(pattern, text, flags=re.IGNORECASE)
    if not match:
        return None
    return _coerce_price(match.group(1))


async def _scrape_globalpetrolprices(client: httpx.AsyncClient) -> ScrapedFuelPrices:
    gasoline_response = await client.get(GLOBALPETROLPRICES_GASOLINE_URL)
    gasoline_response.raise_for_status()
    gasoline_text = _normalize_text_from_html(gasoline_response.text)

    diesel_response = await client.get(GLOBALPETROLPRICES_DIESEL_URL)
    diesel_response.raise_for_status()
    diesel_text = _normalize_text_from_html(diesel_response.text)

    kerosene_response = await client.get("https://www.globalpetrolprices.com/Pakistan/kerosene_prices/")
    kerosene_text = ""
    if kerosene_response.status_code == 200:
        kerosene_text = _normalize_text_from_html(kerosene_response.text)

    petrol_price = _parse_globalpetrolprices_pkr(
        gasoline_text,
        r"current\s+gasoline\s+price\s+in\s+pakistan\s+is\s+pkr\s+(\d{2,4}(?:\.\d{1,2})?)",
    )
    diesel_price = _parse_globalpetrolprices_pkr(
        diesel_text,
        r"current\s+price\s+of\s+diesel\s+fuel\s+in\s+pakistan\s+is\s+pkr\s+(\d{2,4}(?:\.\d{1,2})?)",
    )
    kerosene_price = _parse_globalpetrolprices_pkr(
        kerosene_text,
        r"current\s+price\s+of\s+kerosene\s+in\s+pakistan\s+is\s+pkr\s+(\d{2,4}(?:\.\d{1,2})?)",
    )

    if petrol_price is None or diesel_price is None:
        raise RuntimeError("GlobalPetrolPrices did not provide parseable petrol and diesel values")

    gasoline_date = _parse_globalpetrolprices_date(gasoline_text)
    diesel_date = _parse_globalpetrolprices_date(diesel_text)
    revision_date = gasoline_date or diesel_date or datetime.now(PAKISTAN_TZ).date()

    prices: dict[str, Decimal | None] = {
        "petrol_price": petrol_price,
        "diesel_hsd_price": diesel_price,
        "diesel_lsd_price": None,
        "kerosene_price": kerosene_price,
        "lpg_price": None,
        "cng_region_1_price": None,
        "cng_region_2_price": None,
    }

    return _build_scraped_payload(
        revision_date=revision_date,
        source_name="GlobalPetrolPrices",
        source_url=GLOBALPETROLPRICES_GASOLINE_URL,
        prices=prices,
    )


async def _scrape_pso(client: httpx.AsyncClient) -> ScrapedFuelPrices:
    pso_url = "https://psopk.com/en/fuels/fuel-prices"
    response = await client.get(pso_url, follow_redirects=True)
    response.raise_for_status()
    try:
        from bs4 import BeautifulSoup
    except ImportError:
        raise RuntimeError("BeautifulSoup is not available for PSO scraper")
        
    soup = BeautifulSoup(response.text, "lxml")
    
    prices: dict[str, Decimal | None] = {
        "petrol_price": None,
        "diesel_hsd_price": None,
        "diesel_lsd_price": None,
        "kerosene_price": None,
        "lpg_price": None,
        "cng_region_1_price": None,
        "cng_region_2_price": None,
    }
    
    petrol_keys = ["premier euro 5", "altron premium", "petrol"]
    hsd_keys = ["hi-cetane diesel", "action+ diesel", "action+", "hsd"]
    lsd_keys = ["ldo", "light diesel"]
    sko_keys = ["sko", "kerosene", "kero"]
    
    table = soup.find('table')
    if table:
        for tr in table.find_all("tr"):
            cols = [td.text.strip().lower() for td in tr.find_all(["th", "td"])]
            if len(cols) >= 2:
                name = cols[0]
                price_str = cols[1]
                match = re.search(r'\d+(?:\.\d+)?', price_str)
                if not match:
                    continue
                val = _coerce_price(match.group(0))
                if not val:
                    continue
                
                if any(k in name for k in petrol_keys):
                    prices["petrol_price"] = val
                elif any(k in name for k in hsd_keys):
                    prices["diesel_hsd_price"] = val
                elif any(k in name for k in lsd_keys):
                    prices["diesel_lsd_price"] = val
                elif any(k in name for k in sko_keys):
                    prices["kerosene_price"] = val

    lpg_labels = soup.find_all("label")
    for lbl in lpg_labels:
        if "LPG" in lbl.text.upper():
            parent = lbl.find_parent("div")
            if parent:
                p = parent.find("p", class_="fptitle")
                if p:
                    match = re.search(r'\d+(?:\.\d+)?', p.text)
                    if match:
                        prices["lpg_price"] = _coerce_price(match.group(0))
                        break
                        
    dates = re.findall(r"Effective From:\s*(\d{4}-\d{2}-\d{2})", soup.get_text(), re.IGNORECASE)
    if dates:
        revision_date = datetime.strptime(max(dates), "%Y-%m-%d").date()
    else:
        revision_date = datetime.now(PAKISTAN_TZ).date()
                        
    _ensure_mandatory_prices(prices)

    return _build_scraped_payload(
        revision_date=revision_date,
        source_name="PSO",
        source_url=pso_url,
        prices=prices,
    )


async def _scrape_generic_html_source(
    client: httpx.AsyncClient,
    source_name: str,
    urls: list[str],
) -> ScrapedFuelPrices:
    last_error: Exception | None = None

    for url in urls:
        try:
            response = await client.get(url)
            response.raise_for_status()
            text = _normalize_text_from_html(response.text)
            prices = _extract_prices_from_text(text)
            _ensure_mandatory_prices(prices)
            revision_date = _parse_effective_date(text) or datetime.now(PAKISTAN_TZ).date()
            return _build_scraped_payload(
                revision_date=revision_date,
                source_name=source_name,
                source_url=url,
                prices=prices,
            )
        except Exception as exc:
            last_error = exc

    if last_error is not None:
        raise RuntimeError(f"{source_name} did not provide parseable prices: {last_error}") from last_error
    raise RuntimeError(f"{source_name} source list is empty")


def _merge_with_previous_prices(
    scraped_prices: dict[str, Decimal | None],
    previous_prices: dict[str, Decimal | None] | None,
) -> tuple[dict[str, Decimal | None], list[str]]:
    merged: dict[str, Decimal | None] = {}
    missing_mandatory_labels: list[str] = []

    for field in FUEL_PRICE_FIELDS:
        value = _to_decimal(scraped_prices.get(field))
        if value is None and previous_prices is not None:
            value = _to_decimal(previous_prices.get(field))

        merged[field] = value
        if value is None and field in MANDATORY_FUEL_FIELDS:
            missing_mandatory_labels.append(FUEL_LABELS[field])

    return merged, missing_mandatory_labels


async def fetch_latest_fuel_prices_with_fallback(
    *,
    previous_prices: dict[str, Decimal | None] | None = None,
) -> tuple[ScrapedFuelPrices, list[dict[str, str]]]:
    steps: list[dict[str, str]] = []
    timeout = httpx.Timeout(35.0)
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    }

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True, headers=headers) as client:
        sources: list[tuple[str, Any]] = [
            ("OGRA", _scrape_ogra),
            ("PSO", _scrape_pso),
            ("GlobalPetrolPrices", _scrape_globalpetrolprices),
            ("PakFuel", lambda c: _scrape_generic_html_source(c, "PakFuel", PAKFUEL_CANDIDATE_URLS)),
        ]

        last_error: str | None = None
        for source_name, source_fn in sources:
            steps.append({"source": source_name, "status": "started", "message": f"Trying {source_name} source"})
            try:
                partial = await source_fn(client)
                merged_prices, missing = _merge_with_previous_prices(partial.price_map(), previous_prices)
                if missing:
                    raise RuntimeError("Missing mandatory prices after fallback merge: " + ", ".join(missing))

                full_payload = _build_scraped_payload(
                    revision_date=partial.revision_date,
                    source_name=partial.source_name,
                    source_url=partial.source_url,
                    prices=merged_prices,
                )
                steps.append({"source": source_name, "status": "success", "message": "Prices extracted successfully"})
                return full_payload, steps
            except Exception as exc:
                logger.warning("Fuel price fetch failed on %s: %s", source_name, exc)
                last_error = str(exc)
                steps.append({"source": source_name, "status": "failed", "message": str(exc)})

    raise FuelPriceFetchError(last_error or "All fuel price sources failed", steps)


async def _get_current_row(db: AsyncSession) -> FuelPriceCurrent | None:
    result = await db.execute(select(FuelPriceCurrent).order_by(FuelPriceCurrent.updated_at.desc()).limit(1))
    return result.scalars().first()


def _build_price_map_from_row(row: Any | None) -> dict[str, Decimal | None] | None:
    if row is None:
        return None
    return {field: _to_decimal(getattr(row, field, None)) for field in FUEL_PRICE_FIELDS}


def _serialize_price_map(prices: dict[str, Decimal | None]) -> dict[str, float | None]:
    return {field: _to_float(prices.get(field)) for field in FUEL_PRICE_FIELDS}


def _serialize_changes(changes: dict[str, Decimal | None]) -> dict[str, float | None]:
    payload: dict[str, float | None] = {}
    for field in FUEL_PRICE_FIELDS:
        payload[CHANGE_FIELD_BY_PRICE_FIELD[field]] = _to_float(changes.get(field))
    return payload


def _compute_changes(
    current_row: FuelPriceCurrent | None,
    scraped: ScrapedFuelPrices,
) -> dict[str, Decimal | None]:
    changes: dict[str, Decimal | None] = {field: None for field in FUEL_PRICE_FIELDS}
    if current_row is None:
        return changes

    current_prices = _build_price_map_from_row(current_row) or {}
    new_prices = scraped.price_map()

    for field in FUEL_PRICE_FIELDS:
        current_value = current_prices.get(field)
        new_value = new_prices.get(field)
        if current_value is None or new_value is None:
            changes[field] = None
            continue
        changes[field] = (new_value - current_value).quantize(Decimal("0.01"))

    return changes


def _build_sanity_warning(changes: dict[str, Decimal | None]) -> str | None:
    warnings: list[str] = []

    for field in FUEL_PRICE_FIELDS:
        change = changes.get(field)
        if change is None or abs(change) <= SANITY_MAX_CHANGE:
            continue
        warnings.append(f"{FUEL_LABELS[field]} changed by PKR {float(abs(change)):.2f}/{FUEL_UNITS[field]}")

    if not warnings:
        return None
    return "Sanity check triggered: " + "; ".join(warnings)


def _required_price(prices: dict[str, Decimal | None], field: str) -> Decimal:
    value = prices.get(field)
    if value is None:
        raise ValueError(f"Missing required price for {field}")
    return value


def _log_change_map(changes: dict[str, Decimal | None]) -> dict[str, Decimal | None]:
    return {CHANGE_FIELD_BY_PRICE_FIELD[field]: changes.get(field) for field in FUEL_PRICE_FIELDS}


def _build_change_map_from_log(log_row: FuelFetchLog) -> dict[str, Decimal | None]:
    return {
        field: _to_decimal(getattr(log_row, CHANGE_FIELD_BY_PRICE_FIELD[field], None))
        for field in FUEL_PRICE_FIELDS
    }


async def _upsert_current_and_history(
    db: AsyncSession,
    scraped: ScrapedFuelPrices,
    triggered_by: str,
) -> FuelPriceCurrent:
    now_utc = _utc_now()
    current_row = await _get_current_row(db)
    prices = scraped.price_map()

    if current_row is None:
        current_row = FuelPriceCurrent(
            revision_date=scraped.revision_date,
            petrol_price=_required_price(prices, "petrol_price"),
            diesel_hsd_price=_required_price(prices, "diesel_hsd_price"),
            diesel_lsd_price=prices.get("diesel_lsd_price"),
            kerosene_price=prices.get("kerosene_price"),
            lpg_price=prices.get("lpg_price"),
            cng_region_1_price=prices.get("cng_region_1_price"),
            cng_region_2_price=prices.get("cng_region_2_price"),
            source_name=scraped.source_name,
            source_url=scraped.source_url,
            fetched_at=now_utc,
            updated_at=now_utc,
        )
        db.add(current_row)
    else:
        current_row.revision_date = scraped.revision_date
        current_row.petrol_price = _required_price(prices, "petrol_price")
        current_row.diesel_hsd_price = _required_price(prices, "diesel_hsd_price")
        current_row.diesel_lsd_price = prices.get("diesel_lsd_price")
        current_row.kerosene_price = prices.get("kerosene_price")
        current_row.lpg_price = prices.get("lpg_price")
        current_row.cng_region_1_price = prices.get("cng_region_1_price")
        current_row.cng_region_2_price = prices.get("cng_region_2_price")
        current_row.source_name = scraped.source_name
        current_row.source_url = scraped.source_url
        current_row.fetched_at = now_utc
        current_row.updated_at = now_utc

    history_result = await db.execute(
        select(FuelPriceHistory).where(FuelPriceHistory.revision_date == scraped.revision_date).limit(1)
    )
    history_row = history_result.scalars().first()

    if history_row is None:
        db.add(
            FuelPriceHistory(
                revision_date=scraped.revision_date,
                petrol_price=_required_price(prices, "petrol_price"),
                diesel_hsd_price=_required_price(prices, "diesel_hsd_price"),
                diesel_lsd_price=prices.get("diesel_lsd_price"),
                kerosene_price=prices.get("kerosene_price"),
                lpg_price=prices.get("lpg_price"),
                cng_region_1_price=prices.get("cng_region_1_price"),
                cng_region_2_price=prices.get("cng_region_2_price"),
                source_name=scraped.source_name,
                source_url=scraped.source_url,
                triggered_by=triggered_by,
                fetched_at=now_utc,
                created_at=now_utc,
            )
        )
    else:
        history_row.petrol_price = _required_price(prices, "petrol_price")
        history_row.diesel_hsd_price = _required_price(prices, "diesel_hsd_price")
        history_row.diesel_lsd_price = prices.get("diesel_lsd_price")
        history_row.kerosene_price = prices.get("kerosene_price")
        history_row.lpg_price = prices.get("lpg_price")
        history_row.cng_region_1_price = prices.get("cng_region_1_price")
        history_row.cng_region_2_price = prices.get("cng_region_2_price")
        history_row.source_name = scraped.source_name
        history_row.source_url = scraped.source_url
        history_row.triggered_by = triggered_by
        history_row.fetched_at = now_utc

    await db.flush()
    return current_row


def _next_revision_date(reference: date | None = None) -> date:
    base = reference or datetime.now(PAKISTAN_TZ).date()
    if base.day < 16:
        return date(base.year, base.month, 16)

    if base.month == 12:
        return date(base.year + 1, 1, 1)
    return date(base.year, base.month + 1, 1)


def _serialize_current_row(row: FuelPriceCurrent) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "revision_date": row.revision_date,
        "source_name": row.source_name,
        "source_url": row.source_url,
        "fetched_at": row.fetched_at,
        "next_revision_date": _next_revision_date(),
    }
    payload.update(_serialize_price_map(_build_price_map_from_row(row) or {}))
    return payload


def _serialize_history_row_as_current(row: FuelPriceHistory) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "revision_date": row.revision_date,
        "source_name": row.source_name,
        "source_url": row.source_url,
        "fetched_at": row.fetched_at,
        "next_revision_date": _next_revision_date(),
    }
    payload.update(_serialize_price_map(_build_price_map_from_row(row) or {}))
    return payload


def _extract_steps(details_json: dict | None) -> list[dict[str, str]]:
    if not isinstance(details_json, dict):
        return []

    raw_steps = details_json.get("steps")
    if not isinstance(raw_steps, list):
        return []

    steps: list[dict[str, str]] = []
    for item in raw_steps:
        if not isinstance(item, dict):
            continue
        source = str(item.get("source", "Unknown"))
        status = str(item.get("status", "skipped"))
        message = str(item.get("message", ""))
        steps.append({"source": source, "status": status, "message": message})
    return steps


async def run_fuel_price_fetch(
    db: AsyncSession,
    *,
    triggered_by: str,
    require_confirmation: bool = True,
) -> dict[str, Any]:
    current_row = await _get_current_row(db)
    previous_prices = _build_price_map_from_row(current_row)

    try:
        scraped, steps = await fetch_latest_fuel_prices_with_fallback(previous_prices=previous_prices)
    except FuelPriceFetchError as exc:
        failed_log = FuelFetchLog(
            triggered_by=triggered_by,
            status="failed",
            warning_text=str(exc),
            details_json={"steps": exc.steps},
            requires_confirmation=False,
            created_at=_utc_now(),
        )
        db.add(failed_log)
        await db.commit()
        await db.refresh(failed_log)
        return {
            "status": "failed",
            "message": str(exc),
            "log_id": failed_log.id,
            "steps": exc.steps,
        }

    prices = scraped.price_map()
    changes = _compute_changes(current_row, scraped)
    warning = _build_sanity_warning(changes)

    if warning and require_confirmation:
        pending_log = FuelFetchLog(
            triggered_by=triggered_by,
            status="pending_confirmation",
            source_name=scraped.source_name,
            source_url=scraped.source_url,
            revision_date=scraped.revision_date,
            petrol_price=prices.get("petrol_price"),
            diesel_hsd_price=prices.get("diesel_hsd_price"),
            diesel_lsd_price=prices.get("diesel_lsd_price"),
            kerosene_price=prices.get("kerosene_price"),
            lpg_price=prices.get("lpg_price"),
            cng_region_1_price=prices.get("cng_region_1_price"),
            cng_region_2_price=prices.get("cng_region_2_price"),
            **_log_change_map(changes),
            warning_text=warning,
            details_json={"steps": steps},
            requires_confirmation=True,
            created_at=_utc_now(),
        )
        db.add(pending_log)
        await db.commit()
        await db.refresh(pending_log)

        payload: dict[str, Any] = {
            "status": "pending_confirmation",
            "message": "Fetched prices require admin confirmation before saving.",
            "log_id": pending_log.id,
            "revision_date": scraped.revision_date,
            "source_name": scraped.source_name,
            "source_url": scraped.source_url,
            "warning": warning,
            "steps": steps,
            "current": _serialize_current_row(current_row) if current_row else None,
        }
        payload.update(_serialize_price_map(prices))
        payload.update(_serialize_changes(changes))
        return payload

    saved_row = await _upsert_current_and_history(db, scraped, triggered_by)
    saved_log = FuelFetchLog(
        triggered_by=triggered_by,
        status="saved",
        source_name=scraped.source_name,
        source_url=scraped.source_url,
        revision_date=scraped.revision_date,
        petrol_price=prices.get("petrol_price"),
        diesel_hsd_price=prices.get("diesel_hsd_price"),
        diesel_lsd_price=prices.get("diesel_lsd_price"),
        kerosene_price=prices.get("kerosene_price"),
        lpg_price=prices.get("lpg_price"),
        cng_region_1_price=prices.get("cng_region_1_price"),
        cng_region_2_price=prices.get("cng_region_2_price"),
        **_log_change_map(changes),
        warning_text=warning,
        details_json={"steps": steps},
        requires_confirmation=False,
        created_at=_utc_now(),
    )
    db.add(saved_log)
    await db.commit()
    await db.refresh(saved_log)

    message = "Fuel prices fetched and saved."
    if warning and not require_confirmation:
        message = "Fuel prices saved with warning override."

    payload = {
        "status": "saved",
        "message": message,
        "log_id": saved_log.id,
        "revision_date": scraped.revision_date,
        "source_name": scraped.source_name,
        "source_url": scraped.source_url,
        "warning": warning,
        "steps": steps,
        "current": _serialize_current_row(saved_row),
    }
    payload.update(_serialize_price_map(prices))
    payload.update(_serialize_changes(changes))
    return payload


async def save_pending_fuel_price_fetch(
    db: AsyncSession,
    *,
    log_id: UUID,
    triggered_by: str,
) -> dict[str, Any]:
    result = await db.execute(select(FuelFetchLog).where(FuelFetchLog.id == log_id).limit(1))
    log_row = result.scalars().first()
    if log_row is None:
        raise ValueError("Pending fetch log not found")

    if log_row.status != "pending_confirmation" or not log_row.requires_confirmation:
        raise ValueError("Selected fetch log is not awaiting confirmation")

    if log_row.revision_date is None:
        raise ValueError("Pending fetch log does not contain complete price payload")

    log_prices = _build_price_map_from_row(log_row)
    if log_prices is None:
        raise ValueError("Pending fetch log does not contain complete price payload")

    missing = [FUEL_LABELS[field] for field in MANDATORY_FUEL_FIELDS if log_prices.get(field) is None]
    if missing:
        raise ValueError("Pending fetch log does not contain complete price payload")

    scraped = _build_scraped_payload(
        revision_date=log_row.revision_date,
        source_name=log_row.source_name or "Unknown",
        source_url=log_row.source_url or "",
        prices=log_prices,
    )

    saved_row = await _upsert_current_and_history(db, scraped, triggered_by)
    log_row.status = "saved"
    log_row.requires_confirmation = False
    await db.commit()

    steps = _extract_steps(log_row.details_json)
    changes = _build_change_map_from_log(log_row)

    payload = {
        "status": "saved",
        "message": "Pending fuel price update saved.",
        "log_id": log_row.id,
        "revision_date": scraped.revision_date,
        "source_name": scraped.source_name,
        "source_url": scraped.source_url,
        "warning": log_row.warning_text,
        "steps": steps,
        "current": _serialize_current_row(saved_row),
    }
    payload.update(_serialize_price_map(log_prices))
    payload.update(_serialize_changes(changes))
    return payload


async def discard_pending_fuel_price_fetch(db: AsyncSession, *, log_id: UUID) -> dict[str, Any]:
    result = await db.execute(select(FuelFetchLog).where(FuelFetchLog.id == log_id).limit(1))
    log_row = result.scalars().first()
    if log_row is None:
        raise ValueError("Pending fetch log not found")

    if log_row.status != "pending_confirmation" or not log_row.requires_confirmation:
        raise ValueError("Selected fetch log is not awaiting confirmation")

    log_row.status = "discarded"
    log_row.requires_confirmation = False
    await db.commit()

    return {
        "status": "discarded",
        "message": "Pending fuel price update discarded.",
        "log_id": log_row.id,
        "warning": log_row.warning_text,
        "steps": _extract_steps(log_row.details_json),
    }


async def get_current_fuel_prices(db: AsyncSession) -> dict[str, Any] | None:
    row = await _get_current_row(db)
    if row is not None:
        return _serialize_current_row(row)

    # Recovery fallback: if current table is empty but history exists, surface latest history.
    history_result = await db.execute(
        select(FuelPriceHistory)
        .order_by(FuelPriceHistory.revision_date.desc(), FuelPriceHistory.fetched_at.desc())
        .limit(1)
    )
    history_row = history_result.scalars().first()
    if history_row is None:
        return None
    return _serialize_history_row_as_current(history_row)


async def get_fuel_price_history(db: AsyncSession, *, page: int = 1, limit: int = DEFAULT_HISTORY_PAGE_LIMIT) -> dict[str, Any]:
    safe_page = max(1, int(page))
    safe_limit = max(1, min(int(limit), 50))

    result = await db.execute(
        select(FuelPriceHistory)
        .order_by(FuelPriceHistory.revision_date.desc(), FuelPriceHistory.fetched_at.desc())
    )
    rows = result.scalars().all()

    enriched: list[dict[str, Any]] = []
    for idx, row in enumerate(rows):
        previous_row = rows[idx + 1] if idx + 1 < len(rows) else None
        current_prices = _build_price_map_from_row(row) or {}
        previous_prices = _build_price_map_from_row(previous_row) if previous_row is not None else None

        changes: dict[str, Decimal | None] = {field: None for field in FUEL_PRICE_FIELDS}
        if previous_prices is not None:
            for field in FUEL_PRICE_FIELDS:
                current_value = current_prices.get(field)
                previous_value = previous_prices.get(field)
                if current_value is None or previous_value is None:
                    changes[field] = None
                else:
                    changes[field] = (current_value - previous_value).quantize(Decimal("0.01"))

        payload: dict[str, Any] = {
            "id": row.id,
            "revision_date": row.revision_date,
            "source_name": row.source_name,
            "triggered_by": row.triggered_by,
            "fetched_at": row.fetched_at,
        }
        payload.update(_serialize_price_map(current_prices))
        payload.update(_serialize_changes(changes))
        enriched.append(payload)

    total = len(enriched)
    start = (safe_page - 1) * safe_limit
    end = start + safe_limit
    items = enriched[start:end]

    return {
        "items": items,
        "page": safe_page,
        "limit": safe_limit,
        "total": total,
        "has_more": end < total,
    }


async def get_recent_fuel_fetch_logs(db: AsyncSession, *, limit: int = 10) -> list[dict[str, Any]]:
    safe_limit = max(1, min(int(limit), 50))
    result = await db.execute(
        select(FuelFetchLog)
        .order_by(FuelFetchLog.created_at.desc())
        .limit(safe_limit)
    )
    rows = result.scalars().all()

    payload: list[dict[str, Any]] = []
    for row in rows:
        row_prices = _build_price_map_from_row(row) or {}
        row_changes = _build_change_map_from_log(row)
        row_payload: dict[str, Any] = {
            "id": row.id,
            "triggered_by": row.triggered_by,
            "status": row.status,
            "source_name": row.source_name,
            "source_url": row.source_url,
            "revision_date": row.revision_date,
            "warning_text": row.warning_text,
            "requires_confirmation": bool(row.requires_confirmation),
            "details": _extract_steps(row.details_json),
            "created_at": row.created_at,
        }
        row_payload.update(_serialize_price_map(row_prices))
        row_payload.update(_serialize_changes(row_changes))
        payload.append(row_payload)

    return payload


async def sync_latest_fuel_prices_job() -> None:
    async with AsyncSessionLocal() as db:
        # Scheduled jobs should publish latest prices automatically; warnings are still logged.
        result = await run_fuel_price_fetch(db, triggered_by="auto", require_confirmation=False)
        if result.get("status") == "failed":
            raise RuntimeError(str(result.get("message") or "Fuel price sync failed"))
        logger.info("[Fuel Price Sync] %s", result)
