from __future__ import annotations

import io
import logging
import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import urljoin

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models.grocery_price_rate import GroceryPriceRate

logger = logging.getLogger(__name__)

SOURCE_NAME = "Pakistan Bureau of Statistics (Weekly SPI Appendix-A)"

PROVINCE_ORDER = ["Punjab", "Sindh", "Balochistan", "KPK"]

CITY_TO_PROVINCE = {
    "rawalpindi": "Punjab",
    "gujranwala": "Punjab",
    "sialkot": "Punjab",
    "lahore": "Punjab",
    "faisalabad": "Punjab",
    "sargodha": "Punjab",
    "multan": "Punjab",
    "bahawalpur": "Punjab",
    "karachi": "Sindh",
    "hyderabad": "Sindh",
    "sukkur": "Sindh",
    "larkana": "Sindh",
    "peshawar": "KPK",
    "bannu": "KPK",
    "quetta": "Balochistan",
    "khuzdar": "Balochistan",
}

ITEM_DEFS = {
    "wheat_flour": {
        "label": "Wheat Flour (Atta)",
        "unit": "20kg",
        "match": lambda text: "wheat flour" in text,
    },
    "rice_basmati": {
        "label": "Rice (Basmati)",
        "unit": "1kg",
        "match": lambda text: "rice basmati" in text,
    },
    "sugar": {
        "label": "Sugar",
        "unit": "1kg",
        "match": lambda text: "sugar refined" in text,
    },
    "ghee_cooking_oil": {
        "label": "Ghee/Cooking Oil",
        "unit": "1kg",
        "match": lambda text: "vegetable ghee" in text and "1 kg" in text,
    },
    "chicken": {
        "label": "Chicken",
        "unit": "1kg",
        "match": lambda text: "chicken farm broiler" in text,
    },
    "eggs": {
        "label": "Eggs",
        "unit": "Dozen",
        "match": lambda text: "eggs hen" in text,
    },
    "milk": {
        "label": "Milk",
        "unit": "1L",
        "match": lambda text: "milk fresh" in text,
    },
    "potato": {
        "label": "Potato",
        "unit": "1kg",
        "match": lambda text: "potatoes" in text,
    },
}

ITEM_ORDER = list(ITEM_DEFS.keys())

PBS_WEEKLY_LINK_RE = re.compile(
    r"https://www\.pbs\.gov\.pk/weekly-sensitive-price-indicator-spi-for-the-week-ended-on-(\d{2}-\d{2}-\d{4})/?",
    re.IGNORECASE,
)
ANNEX_XLSX_LINK_RE = re.compile(r"(?:https?://[^\"'\s>]*|/[^\"'\s>]*)Annex[_-]\d{2}\.\d{2}\.\d{4}\.xlsx", re.IGNORECASE)
PRICES_ON_RE = re.compile(r"PRICES\s+ON\s+(\d{2}[-.]\d{2}[-.]\d{4})", re.IGNORECASE)


@dataclass
class ParsedRate:
    province: str
    item_key: str
    item_name: str
    unit: str
    min_rate: Decimal
    max_rate: Decimal
    city_count: int


@dataclass
class ScrapeResult:
    source_name: str
    source_url: str
    report_date: date
    rates: list[ParsedRate]


def _to_decimal(value: float) -> Decimal:
    return Decimal(str(round(float(value), 2)))


def _normalize_city(city: str) -> str:
    return city.strip().lower().split("(")[0].strip().replace("-", "")


def _cell_to_value(cell: ET.Element, shared_strings: list[str], ns: dict[str, str]) -> Any:
    cell_type = cell.attrib.get("t")
    if cell_type == "s":
        node = cell.find("x:v", ns)
        if node is None or node.text is None:
            return None
        try:
            idx = int(node.text)
            return shared_strings[idx]
        except Exception:
            return None

    if cell_type == "inlineStr":
        node = cell.find("x:is/x:t", ns)
        return node.text if node is not None else None

    node = cell.find("x:v", ns)
    if node is None or node.text is None:
        return None

    raw = node.text.strip()
    if raw == "":
        return None

    if cell_type == "b":
        return raw == "1"

    try:
        if "." in raw:
            return float(raw)
        return int(raw)
    except ValueError:
        return raw


def _column_index_from_ref(ref: str | None) -> int | None:
    if not ref:
        return None
    match = re.match(r"([A-Z]+)", ref)
    if not match:
        return None
    letters = match.group(1)
    value = 0
    for ch in letters:
        value = value * 26 + (ord(ch) - ord("A") + 1)
    return value


def _read_xlsx_rows(xlsx_bytes: bytes, worksheet_name: str = "Appendix-A") -> dict[int, dict[int, Any]]:
    ns_wb = {
        "x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    ns_rel = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}

    with zipfile.ZipFile(io.BytesIO(xlsx_bytes)) as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            shared_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in shared_root.findall("x:si", ns_wb):
                text_parts = [node.text or "" for node in si.findall(".//x:t", ns_wb)]
                shared_strings.append("".join(text_parts))

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        sheet_rel_id: str | None = None
        for sheet in wb_root.findall("x:sheets/x:sheet", ns_wb):
            if str(sheet.attrib.get("name", "")).strip().lower() == worksheet_name.lower():
                sheet_rel_id = sheet.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
                break

        if not sheet_rel_id:
            raise ValueError(f"Worksheet '{worksheet_name}' not found in source workbook")

        rel_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        target_path: str | None = None
        for rel in rel_root.findall("r:Relationship", ns_rel):
            if rel.attrib.get("Id") == sheet_rel_id:
                target = rel.attrib.get("Target", "")
                target_path = f"xl/{target}" if not target.startswith("xl/") else target
                break

        if not target_path:
            raise ValueError("Worksheet relationship target not found")

        sheet_root = ET.fromstring(zf.read(target_path))
        rows: dict[int, dict[int, Any]] = {}

        for row in sheet_root.findall(".//x:sheetData/x:row", ns_wb):
            r_idx = int(row.attrib.get("r", "0") or 0)
            if r_idx <= 0:
                continue

            row_data: dict[int, Any] = {}
            for cell in row.findall("x:c", ns_wb):
                col_idx = _column_index_from_ref(cell.attrib.get("r"))
                if col_idx is None:
                    continue
                row_data[col_idx] = _cell_to_value(cell, shared_strings, ns_wb)

            if row_data:
                rows[r_idx] = row_data

        return rows


def _extract_report_date(rows: dict[int, dict[int, Any]]) -> date:
    for _, row_data in sorted(rows.items()):
        for value in row_data.values():
            if not isinstance(value, str):
                continue
            match = PRICES_ON_RE.search(value)
            if not match:
                continue
            cleaned = match.group(1).replace(".", "-")
            return datetime.strptime(cleaned, "%d-%m-%Y").date()
    raise ValueError("Unable to identify report date from source workbook")


def _match_item_key(description: str) -> str | None:
    lowered = description.lower().strip()
    for item_key, item_meta in ITEM_DEFS.items():
        if item_meta["match"](lowered):
            return item_key
    return None


def _to_positive_float(value: Any) -> float | None:
    if isinstance(value, (int, float)) and value > 0:
        return float(value)
    return None


def _parse_rates_from_rows(rows: dict[int, dict[int, Any]]) -> list[ParsedRate]:
    city_column_starts = (4, 7, 10, 13, 16, 19, 22)
    aggregated: dict[tuple[str, str], dict[str, Any]] = {}
    sorted_rows = sorted(rows.keys())

    for row_idx in sorted_rows:
        row_data = rows[row_idx]
        if str(row_data.get(1, "")).strip().upper() != "SL.":
            continue

        city_by_col: dict[int, str] = {}
        for col in city_column_starts:
            value = row_data.get(col)
            if isinstance(value, str) and value.strip():
                city_name = value.split("(")[0].strip()
                city_by_col[col] = city_name

        if not city_by_col:
            continue

        data_row = row_idx + 4
        while data_row in rows:
            row_item = rows[data_row]
            if str(row_item.get(1, "")).strip().upper() == "SL.":
                break

            number = row_item.get(1)
            description = row_item.get(2)
            if not isinstance(number, (int, float)) or not isinstance(description, str):
                data_row += 1
                continue

            item_key = _match_item_key(description)
            if not item_key:
                data_row += 1
                continue

            for col, city_name in city_by_col.items():
                province = CITY_TO_PROVINCE.get(_normalize_city(city_name))
                if not province:
                    continue

                min_rate = _to_positive_float(row_item.get(col))
                max_rate = _to_positive_float(row_item.get(col + 2))
                if min_rate is None or max_rate is None:
                    continue

                key = (province, item_key)
                slot = aggregated.setdefault(
                    key,
                    {
                        "mins": [],
                        "maxs": [],
                        "cities": set(),
                    },
                )
                slot["mins"].append(min_rate)
                slot["maxs"].append(max_rate)
                slot["cities"].add(city_name)

            data_row += 1

    parsed: list[ParsedRate] = []
    for province in PROVINCE_ORDER:
        for item_key in ITEM_ORDER:
            slot = aggregated.get((province, item_key))
            if not slot:
                continue
            min_value = min(slot["mins"])
            max_value = max(slot["maxs"])
            item_meta = ITEM_DEFS[item_key]
            parsed.append(
                ParsedRate(
                    province=province,
                    item_key=item_key,
                    item_name=item_meta["label"],
                    unit=item_meta["unit"],
                    min_rate=_to_decimal(min_value),
                    max_rate=_to_decimal(max_value),
                    city_count=len(slot["cities"]),
                )
            )

    return parsed


def _extract_annex_link(page_html: str, base_url: str) -> str | None:
    matches = ANNEX_XLSX_LINK_RE.findall(page_html)
    if not matches:
        return None

    candidate = matches[0]
    if candidate.startswith("http://") or candidate.startswith("https://"):
        return candidate
    return urljoin(base_url, candidate)


async def _discover_latest_annex_url(client: httpx.AsyncClient) -> str:
    home_url = "https://www.pbs.gov.pk/"
    response = await client.get(home_url)
    response.raise_for_status()

    weekly_links: list[tuple[date, str]] = []
    seen = set()
    for match in PBS_WEEKLY_LINK_RE.finditer(response.text):
        dt = datetime.strptime(match.group(1), "%d-%m-%Y").date()
        url = match.group(0).rstrip("/") + "/"
        if url in seen:
            continue
        seen.add(url)
        weekly_links.append((dt, url))

    weekly_links.sort(key=lambda x: x[0], reverse=True)

    for _, weekly_url in weekly_links[:8]:
        try:
            weekly_page = await client.get(weekly_url)
            weekly_page.raise_for_status()
            annex = _extract_annex_link(weekly_page.text, weekly_url)
            if annex:
                return annex
        except Exception as exc:
            logger.warning("Failed to inspect PBS weekly page %s: %s", weekly_url, exc)

    for day_delta in range(0, 70):
        probe_date = datetime.now(timezone.utc).date() - timedelta(days=day_delta)
        probe_url = f"https://www.pbs.gov.pk/wp-content/uploads/2020/07/Annex_{probe_date.strftime('%d.%m.%Y')}.xlsx"
        try:
            probe_response = await client.get(probe_url)
            if probe_response.status_code == 200 and probe_response.content:
                return probe_url
        except Exception:
            continue

    raise RuntimeError("Could not discover a downloadable PBS Annex XLSX source")


async def scrape_latest_grocery_rates() -> ScrapeResult:
    timeout = httpx.Timeout(35.0)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        annex_url = await _discover_latest_annex_url(client)
        annex_response = await client.get(annex_url)
        annex_response.raise_for_status()

    rows = _read_xlsx_rows(annex_response.content, worksheet_name="Appendix-A")
    report_date = _extract_report_date(rows)
    rates = _parse_rates_from_rows(rows)

    if not rates:
        raise RuntimeError("Source data was fetched but no mapped grocery rates were extracted")

    return ScrapeResult(
        source_name=SOURCE_NAME,
        source_url=annex_url,
        report_date=report_date,
        rates=rates,
    )


async def sync_latest_grocery_rates(db: AsyncSession) -> dict[str, Any]:
    scraped = await scrape_latest_grocery_rates()

    existing_result = await db.execute(
        select(GroceryPriceRate).where(GroceryPriceRate.source_report_date == scraped.report_date)
    )
    existing_rows = existing_result.scalars().all()
    existing_map = {(row.province, row.item_key): row for row in existing_rows}

    touched_keys: set[tuple[str, str]] = set()
    inserted_or_updated = 0

    for rate in scraped.rates:
        key = (rate.province, rate.item_key)
        touched_keys.add(key)
        existing = existing_map.get(key)

        if existing is None:
            db.add(
                GroceryPriceRate(
                    source_report_date=scraped.report_date,
                    province=rate.province,
                    item_key=rate.item_key,
                    item_name=rate.item_name,
                    unit=rate.unit,
                    min_rate=rate.min_rate,
                    max_rate=rate.max_rate,
                    source_name=scraped.source_name,
                    source_url=scraped.source_url,
                    city_count=rate.city_count,
                    fetched_at=datetime.now(timezone.utc),
                )
            )
            inserted_or_updated += 1
            continue

        existing.item_name = rate.item_name
        existing.unit = rate.unit
        existing.min_rate = rate.min_rate
        existing.max_rate = rate.max_rate
        existing.source_name = scraped.source_name
        existing.source_url = scraped.source_url
        existing.city_count = rate.city_count
        existing.fetched_at = datetime.now(timezone.utc)
        inserted_or_updated += 1

    for row in existing_rows:
        key = (row.province, row.item_key)
        if key not in touched_keys:
            await db.delete(row)

    await db.commit()

    province_count = len({rate.province for rate in scraped.rates})
    return {
        "source": scraped.source_name,
        "sourceUrl": scraped.source_url,
        "reportDate": scraped.report_date,
        "provinceCount": province_count,
        "itemCount": len(scraped.rates),
        "insertedOrUpdated": inserted_or_updated,
    }


async def get_latest_province_rate_lists(db: AsyncSession, province: str | None = None) -> list[dict[str, Any]]:
    latest_date = await db.scalar(select(func.max(GroceryPriceRate.source_report_date)))
    if latest_date is None:
        return []

    stmt = select(GroceryPriceRate).where(GroceryPriceRate.source_report_date == latest_date)
    if province:
        stmt = stmt.where(func.lower(GroceryPriceRate.province) == province.strip().lower())

    stmt = stmt.order_by(GroceryPriceRate.province.asc(), GroceryPriceRate.item_name.asc())
    result = await db.execute(stmt)
    rows = result.scalars().all()

    grouped: dict[str, dict[str, Any]] = {}
    for row in rows:
        group = grouped.setdefault(
            row.province,
            {
                "province": row.province,
                "updatedAt": row.source_report_date.isoformat(),
                "notes": "Derived from official PBS weekly SPI Appendix-A city price observations.",
                "source": row.source_name,
                "sourceUrl": row.source_url,
                "items": [],
            },
        )
        group["items"].append(
            {
                "name": row.item_name,
                "unit": row.unit,
                "min": float(row.min_rate),
                "max": float(row.max_rate),
            }
        )

    ordered_payload: list[dict[str, Any]] = []
    for province_name in PROVINCE_ORDER:
        payload = grouped.get(province_name)
        if payload:
            payload["items"].sort(key=lambda x: ITEM_ORDER.index(_reverse_item_key(x["name"])))
            ordered_payload.append(payload)

    for province_name, payload in grouped.items():
        if province_name not in PROVINCE_ORDER:
            ordered_payload.append(payload)

    return ordered_payload


def _reverse_item_key(item_name: str) -> str:
    for item_key, item_meta in ITEM_DEFS.items():
        if item_meta["label"] == item_name:
            return item_key
    return ITEM_ORDER[-1]


async def sync_latest_grocery_rates_job() -> None:
    async with AsyncSessionLocal() as db:
        try:
            summary = await sync_latest_grocery_rates(db)
            logger.info("[Grocery Price Sync] %s", summary)
        except Exception as exc:
            logger.error("[Grocery Price Sync] Failed: %s", exc)