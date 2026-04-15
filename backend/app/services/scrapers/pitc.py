from __future__ import annotations

import re
from datetime import datetime, timezone

import httpx

from app.services.scrapers.base import (
    DEFAULT_HEADERS,
    BaseProviderScraper,
    BeautifulSoup,
    BillResult,
)


class PITCElectricityScraper(BaseProviderScraper):
    CATEGORY = "Electricity"

    _NO_BILL_TOKENS = (
        "no bill found",
        "incorrect reference",
        "record not found",
        "reference number not found",
        "reference no not found",
        "consumer not found",
        "no record found",
        "u r given ref/app no is invalid",
        "the given input does not belongs",
        "does not belongs to",
    )

    def _normalize_space(self, value: str) -> str:
        return re.sub(r"\s+", " ", value or "").strip()

    def _sanitize_reference(self, value: str) -> str:
        return re.sub(r"\D", "", value or "")

    def _reference_variants(self, reference_number: str) -> list[str]:
        variants: list[str] = []

        raw = (reference_number or "").strip()
        digits = self._sanitize_reference(raw)

        for candidate in (raw, digits):
            if candidate and candidate not in variants:
                variants.append(candidate)

        # PITC references are typically 14 digits; users sometimes omit the leading zero.
        if digits:
            if len(digits) == 13:
                padded = f"0{digits}"
                if padded not in variants:
                    variants.append(padded)
            if len(digits) == 14 and digits.startswith("0"):
                unpadded = digits[1:]
                if unpadded not in variants:
                    variants.append(unpadded)

        return variants

    def _extract_hidden_fields(self, html: str) -> dict[str, str]:
        if BeautifulSoup is None:
            return {}

        soup = BeautifulSoup(html, "lxml")
        hidden: dict[str, str] = {}
        for name in (
            "__VIEWSTATE",
            "__VIEWSTATEGENERATOR",
            "__EVENTVALIDATION",
            "__RequestVerificationToken",
        ):
            node = soup.find("input", attrs={"name": name})
            if node and node.get("value"):
                hidden[name] = str(node.get("value"))
        return hidden

    def _is_label(self, text: str) -> bool:
        if not text or len(text) > 96:
            return False
        letters = sum(ch.isalpha() for ch in text)
        return letters >= 3

    def _normalize_label(self, text: str) -> str:
        cleaned = re.sub(r"[^A-Za-z0-9 ]", " ", text or "")
        return self._normalize_space(cleaned).upper()

    def _collect_label_value_pairs(self, html: str) -> list[tuple[str, str]]:
        if BeautifulSoup is None:
            return []

        soup = BeautifulSoup(html, "lxml")
        pairs: list[tuple[str, str]] = []

        # Pattern 1: rows that alternate label/value cells.
        for row in soup.find_all("tr"):
            cells = row.find_all("td", recursive=False)
            if len(cells) < 2:
                continue
            for idx in range(0, len(cells) - 1, 2):
                label = self._normalize_space(cells[idx].get_text(" ", strip=True)).upper()
                value = self._normalize_space(cells[idx + 1].get_text(" ", strip=True))
                is_name_label = "NAME" in label
                if self._is_label(label) and value and (re.search(r"\d", value) or is_name_label):
                    pairs.append((label, value))

        # Pattern 2: table header row followed by a value row.
        for table in soup.find_all("table"):
            rows = table.find_all("tr", recursive=False)
            for idx in range(len(rows) - 1):
                label_cells = rows[idx].find_all("td", recursive=False)
                value_cells = rows[idx + 1].find_all("td", recursive=False)
                if not label_cells or len(label_cells) != len(value_cells):
                    continue
                for label_cell, value_cell in zip(label_cells, value_cells):
                    label = self._normalize_space(label_cell.get_text(" ", strip=True)).upper()
                    value = self._normalize_space(value_cell.get_text(" ", strip=True))
                    is_name_label = "NAME" in label
                    if self._is_label(label) and value and (re.search(r"\d", value) or is_name_label):
                        pairs.append((label, value))

        return pairs

    def _find_value(self, pairs: list[tuple[str, str]], labels: tuple[str, ...]) -> str | None:
        normalized_targets = {self._normalize_label(label) for label in labels}
        for label, value in pairs:
            if self._normalize_label(label) in normalized_targets:
                return value
        return None

    def _extract_amount(self, value: str | None, use_last: bool = False) -> float | None:
        if not value:
            return None
        amount_tokens = re.findall(r"\d[\d,]*(?:\.\d{1,2})?", value)
        if not amount_tokens:
            return None
        token = amount_tokens[-1] if use_last else amount_tokens[0]
        return self._parse_amount(token)

    def _parse_bill_month(self, raw: str | None) -> tuple[str | None, str | None]:
        if not raw:
            return None, None

        value = self._normalize_space(raw).upper()
        for fmt in ("%b %y", "%b %Y", "%B %y", "%B %Y"):
            try:
                parsed = datetime.strptime(value, fmt)
                return parsed.strftime("%B %Y"), parsed.strftime("%Y-%m")
            except ValueError:
                continue
        return None, None

    def _extract_live_fields(self, html: str, reference_number: str) -> dict[str, str | float | int | None]:
        if BeautifulSoup is None:
            return {"error": "Provider unavailable"}

        soup = BeautifulSoup(html, "lxml")
        normalized = self._normalize_space(soup.get_text(" "))
        lowered = normalized.lower()
        if any(token in lowered for token in self._NO_BILL_TOKENS):
            return {"error": "No bill found"}

        pairs = self._collect_label_value_pairs(html)
        if not pairs:
            return {"error": "Provider unavailable"}

        ref_text = self._find_value(pairs, ("REFERENCE NO",))
        if ref_text:
            submitted = self._sanitize_reference(reference_number)
            returned = self._sanitize_reference(ref_text)
            if submitted and returned and submitted not in returned:
                return {"error": "No bill found"}

        bill_month_raw = self._find_value(pairs, ("BILL MONTH",))
        issue_date_raw = self._find_value(pairs, ("ISSUE DATE",))
        due_date_raw = self._find_value(pairs, ("DUE DATE",))
        payable_raw = self._find_value(
            pairs,
            ("PAYABLE WITHIN DUE DATE", "PAYABLE AMOUNT", "BILL AMOUNT", "NET AMOUNT"),
        )
        after_due_raw = self._find_value(
            pairs,
            ("PAYABLE AFTER DUE DATE", "AFTER DUE", "LATE PAYMENT"),
        )
        units_raw = self._find_value(pairs, ("UNITS CONSUMED",))
        customer_name_raw = self._find_value(pairs, ("CUSTOMER NAME", "CONSUMER NAME", "NAME OF CONSUMER", "NAME"))
        customer_name = self._clean_customer_name(customer_name_raw) or self._extract_customer_name(normalized)

        due_date = self._parse_date(due_date_raw or "")
        issue_date = self._parse_date(issue_date_raw or "")
        payable_amount = self._extract_amount(payable_raw)
        after_due_amount = self._extract_amount(after_due_raw, use_last=True)

        # Some PITC bill layouts keep payable-after-due in a row-spanned cell,
        # so we also parse directly from normalized text when needed.
        payable_block = re.search(
            r"PAYABLE\s+WITHIN\s+DUE\s+DATE\s+([0-9][0-9,]*(?:\.\d{1,2})?).*?After\s+[0-9]{1,2}-[A-Z]{3}-[0-9]{2}\s+([0-9][0-9,]*(?:\.\d{1,2})?)",
            normalized,
            flags=re.IGNORECASE,
        )
        if payable_block:
            if payable_amount is None:
                payable_amount = self._parse_amount(payable_block.group(1))
            if after_due_amount is None:
                after_due_amount = self._parse_amount(payable_block.group(2))

        units_consumed = None
        if units_raw:
            units_match = re.search(r"\d{1,6}", units_raw.replace(",", ""))
            if units_match:
                units_consumed = int(units_match.group(0))

        billing_month, billing_month_key = self._parse_bill_month(bill_month_raw)
        if not billing_month and due_date:
            due_dt = datetime.strptime(due_date, "%Y-%m-%d")
            billing_month = due_dt.strftime("%B %Y")
            billing_month_key = due_dt.strftime("%Y-%m")

        if not billing_month:
            now = datetime.now(timezone.utc)
            billing_month = now.strftime("%B %Y")
            billing_month_key = now.strftime("%Y-%m")

        if payable_amount is None and after_due_amount is None:
            return {"error": "Provider unavailable"}

        return {
            "billing_month": billing_month,
            "billing_month_key": billing_month_key,
            "due_date": due_date,
            "issue_date": issue_date,
            "payable_amount": payable_amount,
            "after_due_amount": after_due_amount,
            "units_consumed": units_consumed,
            "customer_name": customer_name,
        }

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        if self._is_mock_mode():
            return self._mock_result(ref)

        reference_variants = self._reference_variants(ref)

        try:
            async with httpx.AsyncClient(
                timeout=self._timeout_seconds(),
                headers=DEFAULT_HEADERS,
                follow_redirects=True,
            ) as client:
                page = await client.get(self.BASE_URL)
                if page.status_code >= 400:
                    return self._make_error_result(ref, "Provider unavailable")

                payload_base = {
                    "__EVENTTARGET": "",
                    "__EVENTARGUMENT": "",
                    "__LASTFOCUS": "",
                    "rbSearchByList": "refno",
                    "btnSearch": "Search",
                }
                payload_base.update(self._extract_hidden_fields(page.text))

                last_error = "No bill found"
                for candidate_ref in reference_variants:
                    payload = dict(payload_base)
                    payload["searchTextBox"] = candidate_ref

                    response = await client.post(self.BASE_URL, data=payload)

                    if response.status_code >= 400:
                        return self._make_error_result(ref, "Provider unavailable")

                    parsed = self._extract_live_fields(response.text, candidate_ref)
                    if parsed.get("error"):
                        last_error = str(parsed["error"])
                        if last_error != "No bill found":
                            return self._make_error_result(ref, last_error)
                        continue

                    return BillResult(
                        provider_id=self.PROVIDER_ID,
                        provider_name=self.PROVIDER_NAME,
                        category=self.CATEGORY,
                        reference_number=candidate_ref,
                        billing_month=str(parsed["billing_month"]),
                        billing_month_key=str(parsed["billing_month_key"]),
                        due_date=parsed["due_date"] if isinstance(parsed["due_date"], str) else None,
                        issue_date=parsed["issue_date"] if isinstance(parsed["issue_date"], str) else None,
                        payable_amount=parsed["payable_amount"] if isinstance(parsed["payable_amount"], float) else None,
                        after_due_amount=parsed["after_due_amount"] if isinstance(parsed["after_due_amount"], float) else None,
                        units_consumed=parsed["units_consumed"] if isinstance(parsed["units_consumed"], int) else None,
                        raw_data={
                            "url": self.BASE_URL,
                            "final_url": str(response.url),
                            "mode": "live",
                            "status_code": response.status_code,
                            "customer_name": parsed.get("customer_name"),
                            "submitted_reference": ref,
                            "resolved_reference": candidate_ref,
                            "reference_variants_tried": reference_variants,
                        },
                        success=True,
                        error_message=None,
                    )

                return self._make_error_result(ref, last_error)
        except (httpx.TimeoutException, httpx.RequestError):
            return self._make_error_result(ref, "Provider unavailable")
