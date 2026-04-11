from __future__ import annotations

from datetime import datetime, timezone
import re

import httpx

from app.services.scrapers.base import BaseProviderScraper, BillResult, BeautifulSoup, DEFAULT_HEADERS


class PTCLLandlineScraper(BaseProviderScraper):
    PROVIDER_ID = "PTCL_LANDLINE"
    PROVIDER_NAME = "PTCL Landline"
    CATEGORY = "Internet"
    BASE_URL = "https://dbill.ptcl.net.pk/PTCLSearchInvoice.aspx?linkId=5015"

    _NO_BILL_TOKENS = (
        "not a valid account id",
        "can not find acct",
        "cannot find acct",
        "bill not available for this month",
        "bill not available",
    )

    def _split_reference(self, reference_number: str) -> tuple[str, str]:
        parts = [part for part in re.split(r"[|,:;/\\\s]+", reference_number) if part]
        if len(parts) >= 2:
            return parts[0], parts[1]
        return reference_number, reference_number

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        if self._is_mock_mode():
            return self._mock_result(ref)

        phone_no, account_id = self._split_reference(ref)

        try:
            async with httpx.AsyncClient(
                timeout=self._timeout_seconds(),
                headers=DEFAULT_HEADERS,
                follow_redirects=True,
            ) as client:
                page = await client.get(self.BASE_URL)
                if page.status_code >= 400:
                    return self._make_error_result(ref, "Provider unavailable")

                payload = self._extract_hidden_fields(page.text)
                payload.update(
                    {
                        "ctl00$ContentPlaceHolder1$txtPhoneNo": phone_no,
                        "ctl00$ContentPlaceHolder1$txtAccountID": account_id,
                        "ctl00$ContentPlaceHolder1$btnSearch": "Search",
                    }
                )

                response = await client.post(self.BASE_URL, data=payload)
        except (httpx.TimeoutException, httpx.RequestError):
            return self._make_error_result(ref, "Provider unavailable")

        if response.status_code >= 400:
            return self._make_error_result(ref, "Provider unavailable")

        if BeautifulSoup is not None:
            normalized = re.sub(r"\s+", " ", BeautifulSoup(response.text, "lxml").get_text(" ")).strip()
        else:
            normalized = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", response.text)).strip()
        lowered = normalized.lower()

        if any(token in lowered for token in self._NO_BILL_TOKENS):
            return self._make_error_result(ref, "No bill found")

        fields = self._extract_common_fields(normalized)
        if not fields.get("payable_amount") and not fields.get("after_due_amount"):
            return self._make_error_result(ref, "Provider unavailable")

        due_date = fields.get("due_date")
        issue_date = fields.get("issue_date")

        if due_date:
            month_dt = datetime.strptime(due_date, "%Y-%m-%d")
            billing_month = month_dt.strftime("%B %Y")
            billing_month_key = month_dt.strftime("%Y-%m")
        elif issue_date:
            month_dt = datetime.strptime(issue_date, "%Y-%m-%d")
            billing_month = month_dt.strftime("%B %Y")
            billing_month_key = month_dt.strftime("%Y-%m")
        else:
            now = datetime.now(timezone.utc)
            billing_month = now.strftime("%B %Y")
            billing_month_key = now.strftime("%Y-%m")

        return BillResult(
            provider_id=self.PROVIDER_ID,
            provider_name=self.PROVIDER_NAME,
            category=self.CATEGORY,
            reference_number=ref,
            billing_month=billing_month,
            billing_month_key=billing_month_key,
            due_date=due_date,
            issue_date=issue_date,
            payable_amount=fields.get("payable_amount"),
            after_due_amount=fields.get("after_due_amount"),
            units_consumed=None,
            raw_data={
                "url": self.BASE_URL,
                "mode": "live",
                "status_code": response.status_code,
            },
            success=True,
            error_message=None,
        )
