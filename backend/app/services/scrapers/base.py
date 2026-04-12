from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
import os
import random
import re
from typing import Optional

import httpx

try:
    from bs4 import BeautifulSoup
except ImportError:  # pragma: no cover - optional fallback when package is missing
    BeautifulSoup = None

logger = logging.getLogger(__name__)


DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    "Connection": "keep-alive",
}


@dataclass
class BillResult:
    provider_id: str
    provider_name: str
    category: str
    reference_number: str
    billing_month: str
    billing_month_key: str
    due_date: Optional[str]
    issue_date: Optional[str]
    payable_amount: Optional[float]
    after_due_amount: Optional[float]
    units_consumed: Optional[int]
    raw_data: dict
    success: bool
    error_message: Optional[str] = None


class BaseProviderScraper(ABC):
    PROVIDER_ID: str = ""
    PROVIDER_NAME: str = ""
    CATEGORY: str = ""
    BASE_URL: str = ""
    TIMEOUT: int = 15

    @abstractmethod
    async def fetch_bill(self, reference_number: str) -> BillResult:
        pass

    def _make_error_result(self, reference_number: str, message: str) -> BillResult:
        now = datetime.now(timezone.utc)
        return BillResult(
            provider_id=self.PROVIDER_ID,
            provider_name=self.PROVIDER_NAME,
            category=self.CATEGORY,
            reference_number=reference_number,
            billing_month=now.strftime("%B %Y"),
            billing_month_key=now.strftime("%Y-%m"),
            due_date=None,
            issue_date=None,
            payable_amount=None,
            after_due_amount=None,
            units_consumed=None,
            raw_data={"error": message},
            success=False,
            error_message=message,
        )

    def _mock_result(self, reference_number: str) -> BillResult:
        now = datetime.now(timezone.utc)
        due_dt = now + timedelta(days=15)
        issue_dt = now - timedelta(days=4)
        amount = float(random.randint(2000, 18000))
        units = random.randint(200, 800)
        logger.warning(f"[{self.PROVIDER_ID}] MOCK MODE for ref {reference_number}")
        return BillResult(
            provider_id=self.PROVIDER_ID,
            provider_name=self.PROVIDER_NAME,
            category=self.CATEGORY,
            reference_number=reference_number,
            billing_month=now.strftime("%B %Y"),
            billing_month_key=now.strftime("%Y-%m"),
            due_date=due_dt.strftime("%Y-%m-%d"),
            issue_date=issue_dt.strftime("%Y-%m-%d"),
            payable_amount=amount,
            after_due_amount=round(amount * 1.08, 2),
            units_consumed=units if self.CATEGORY in {"Electricity", "Gas", "Water"} else None,
            raw_data={
                "mode": "mock",
                "provider": self.PROVIDER_ID,
            },
            success=True,
            error_message=None,
        )

    def _parse_amount(self, raw: str) -> Optional[float]:
        if not raw:
            return None
        cleaned = raw.strip()
        cleaned = re.sub(r"(?i)rs\.?|pkr|/-", "", cleaned)
        cleaned = cleaned.replace(",", "").replace(" ", "")
        cleaned = re.sub(r"[^\d.]", "", cleaned)
        if not cleaned:
            return None
        try:
            return float(cleaned)
        except ValueError:
            return None

    def _parse_date(self, raw: str) -> Optional[str]:
        if not raw:
            return None
        value = re.sub(r"\s+", " ", raw.strip())
        formats = [
            "%d/%m/%Y",
            "%d-%m-%Y",
            "%Y-%m-%d",
            "%d %b %y",
            "%d %b %Y",
            "%d %B %y",
            "%d %B %Y",
            "%b %d, %Y",
            "%B %d, %Y",
        ]
        for fmt in formats:
            try:
                parsed = datetime.strptime(value, fmt)
                return parsed.strftime("%Y-%m-%d")
            except ValueError:
                continue
        return None

    def _to_month_key(self, date_str: str) -> str:
        try:
            return datetime.strptime(date_str, "%Y-%m-%d").strftime("%Y-%m")
        except ValueError:
            return datetime.now(timezone.utc).strftime("%Y-%m")

    def _is_mock_mode(self) -> bool:
        return os.getenv("UTILITY_SCRAPER_MODE", "live").strip().lower() == "mock"

    def _timeout_seconds(self) -> int:
        raw = os.getenv("UTILITY_REQUEST_TIMEOUT")
        if raw and raw.isdigit():
            return int(raw)
        return self.TIMEOUT

    def _extract_hidden_fields(self, html: str) -> dict[str, str]:
        if BeautifulSoup is None:
            return {}

        soup = BeautifulSoup(html, "lxml")
        hidden_fields: dict[str, str] = {}
        for node in soup.find_all("input", attrs={"type": "hidden"}):
            name = node.get("name")
            if not name:
                continue
            value = node.get("value")
            hidden_fields[str(name)] = "" if value is None else str(value)
        return hidden_fields

    def _clean_customer_name(self, value: str | None) -> Optional[str]:
        if not value:
            return None

        candidate = re.sub(r"\s+", " ", value).strip(" :-|")
        candidate = re.split(r"(?i)\b(reference|consumer\s*no|consumer\s*number|account\s*id|due\s*date|bill\s*month)\b", candidate)[0].strip(" :-|")
        candidate = re.split(
            r"(?i)\b(s/o|d/o|w/o|house\s*no|h\s*no\.?|lane\s*no\.?|street|road|mohalla|city|district|cnic|meter\s*no)\b",
            candidate,
        )[0].strip(" :-|,")
        if len(candidate) < 3:
            return None

        digit_count = sum(ch.isdigit() for ch in candidate)
        if digit_count > max(3, len(candidate) // 4):
            return None

        return candidate[:100]

    def _extract_customer_name(self, text: str) -> Optional[str]:
        patterns = [
            r"(?i)name\s*&\s*address\s+([A-Za-z][A-Za-z0-9 .,&'/-]{2,140})",
            r"(?i)name\s+and\s+address\s+([A-Za-z][A-Za-z0-9 .,&'/-]{2,140})",
            r"(?i)(?:consumer\s*name|customer\s*name|subscriber\s*name|account\s*name|name\s*of\s*consumer)\s*[:\-]?\s*([A-Za-z][A-Za-z0-9 .,&'/-]{2,90})",
            r"(?i)(?:consumer|customer|subscriber)\s*[:\-]\s*([A-Za-z][A-Za-z0-9 .,&'/-]{2,90})",
        ]
        for pattern in patterns:
            match = re.search(pattern, text)
            if not match:
                continue
            cleaned = self._clean_customer_name(match.group(1))
            if cleaned:
                return cleaned
        return None

    async def _fetch_generic_bill(self, reference_number: str, payload: dict[str, str]) -> BillResult:
        if self._is_mock_mode():
            return self._mock_result(reference_number)

        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds(), headers=DEFAULT_HEADERS, follow_redirects=True) as client:
                hidden_fields: dict[str, str] = {}
                try:
                    preflight = await client.get(self.BASE_URL)
                    if preflight.status_code < 400:
                        hidden_fields = self._extract_hidden_fields(preflight.text)
                except (httpx.TimeoutException, httpx.RequestError):
                    hidden_fields = {}

                merged_payload = {
                    "__EVENTTARGET": "",
                    "__EVENTARGUMENT": "",
                    "__LASTFOCUS": "",
                    "rbSearchByList": "refno",
                    "searchTextBox": reference_number,
                    "btnSearch": "Search",
                }
                merged_payload.update(hidden_fields)
                merged_payload.update(payload)

                response = await client.post(self.BASE_URL, data=merged_payload)
        except (httpx.TimeoutException, httpx.RequestError) as exc:
            logger.warning("[%s] Live fetch failed (%s).", self.PROVIDER_ID, exc)
            return self._make_error_result(reference_number, "Provider unavailable")

        if response.status_code >= 500:
            logger.warning("[%s] Provider website unavailable (%s).", self.PROVIDER_ID, response.status_code)
            return self._make_error_result(reference_number, "Provider unavailable")

        if response.status_code >= 400:
            logger.warning("[%s] Provider returned HTTP %s.", self.PROVIDER_ID, response.status_code)
            return self._make_error_result(reference_number, "Provider unavailable")

        html = response.text
        if BeautifulSoup is not None:
            normalized = re.sub(r"\s+", " ", BeautifulSoup(html, "lxml").get_text(" ")).strip()
        else:
            normalized = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html)).strip()
        lowered = normalized.lower()

        # Match only explicit "no result" phrases. Generic words like "invalid" may
        # appear in page markup (e.g., CSS classes) and can cause false negatives.
        no_bill_tokens = [
            "no bill found",
            "incorrect reference",
            "record not found",
            "reference number not found",
            "reference no not found",
            "consumer not found",
            "no record found",
            "no data found",
            "no records found",
            "bill not found",
        ]
        if any(token in lowered for token in no_bill_tokens):
            return self._make_error_result(reference_number, "No bill found")

        fields = self._extract_common_fields(normalized)
        due_date = fields.get("due_date")
        issue_date = fields.get("issue_date")

        if due_date:
            month_dt = datetime.strptime(due_date, "%Y-%m-%d")
            billing_month = month_dt.strftime("%B %Y")
            billing_month_key = month_dt.strftime("%Y-%m")
        else:
            billing_month = datetime.now(timezone.utc).strftime("%B %Y")
            billing_month_key = datetime.now(timezone.utc).strftime("%Y-%m")

        if not fields.get("payable_amount") and not fields.get("after_due_amount"):
            # If parser couldn't find amounts reliably, treat as temporary provider issue.
            return self._make_error_result(reference_number, "Provider unavailable")

        return BillResult(
            provider_id=self.PROVIDER_ID,
            provider_name=self.PROVIDER_NAME,
            category=self.CATEGORY,
            reference_number=reference_number,
            billing_month=billing_month,
            billing_month_key=billing_month_key,
            due_date=due_date,
            issue_date=issue_date,
            payable_amount=fields.get("payable_amount"),
            after_due_amount=fields.get("after_due_amount"),
            units_consumed=fields.get("units_consumed"),
            raw_data={
                "url": self.BASE_URL,
                "final_url": str(response.url),
                "status_code": response.status_code,
                "customer_name": self._extract_customer_name(normalized),
            },
            success=True,
            error_message=None,
        )

    def _extract_common_fields(self, text: str) -> dict[str, Optional[float | int | str]]:
        due_match = re.search(
            r"(?i)(due\s*date|payment\s*due\s*date|pay\s*by)\s*[:\-]?\s*([0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{2,4})",
            text,
        )
        issue_match = re.search(
            r"(?i)(issue\s*date|bill\s*date|invoice\s*date)\s*[:\-]?\s*([0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{2,4})",
            text,
        )
        payable_match = re.search(
            r"(?i)(payable\s*within\s*due\s*date|payable\s*amount|current\s*charges|bill\s*amount|net\s*amount|amount\s*due|total\s*amount\s*due|total\s*due|current\s*bill)\s*[:\-]?\s*(Rs\.?\s*)?([0-9,]+(?:\.[0-9]{1,2})?)",
            text,
        )
        after_due_match = re.search(
            r"(?i)(payable\s*after\s*due\s*date|after\s*due\s*amount|late\s*payment\s*amount|after\s*due|amount\s*after\s*due)\s*[:\-]?\s*(Rs\.?\s*)?([0-9,]+(?:\.[0-9]{1,2})?)",
            text,
        )
        units_match = re.search(r"(?i)(units\s*consumed|consumption|kwh|m3|m\u00b3|cu\.?\s*m)\s*[:\-]?\s*([0-9]{1,6})", text)

        due_date = self._parse_date(due_match.group(2)) if due_match else None
        issue_date = self._parse_date(issue_match.group(2)) if issue_match else None
        payable_amount = self._parse_amount(payable_match.group(3)) if payable_match else None
        after_due_amount = self._parse_amount(after_due_match.group(3)) if after_due_match else None
        units_consumed = int(units_match.group(2)) if units_match else None

        return {
            "due_date": due_date,
            "issue_date": issue_date,
            "payable_amount": payable_amount,
            "after_due_amount": after_due_amount,
            "units_consumed": units_consumed,
        }
