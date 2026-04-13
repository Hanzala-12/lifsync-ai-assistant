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


class PTCLBroadbandScraper(BaseProviderScraper):
    PROVIDER_ID = "PTCL_BB"
    PROVIDER_NAME = "PTCL Broadband"
    CATEGORY = "Internet"
    BASE_URL = "https://dbill.ptcl.net.pk/PTCLSearchInvoiceEVO.aspx?linkId=5016"

    _NO_BILL_TOKENS = (
        "bill not available for this month",
        "not a valid mdn",
        "not a valid esn",
        "invalid mdn",
        "invalid esn",
        "can not find",
        "cannot find",
        "no bill found",
    )

    def _reference_candidates(self, reference_number: str) -> list[tuple[str, str]]:
        parts = [part for part in re.split(r"[|,:;/\\\s]+", reference_number) if part]
        candidates: list[tuple[str, str]] = []
        seen: set[tuple[str, str]] = set()

        def add_candidate(first: str, second: str) -> None:
            key = (first.strip(), second.strip())
            if key in seen:
                return
            seen.add(key)
            candidates.append(key)

        if len(parts) >= 2:
            add_candidate(parts[0], parts[1])
            add_candidate(parts[1], parts[0])
            return candidates

        if parts:
            token = parts[0]
            # PTCL forms can behave differently depending on whether MDN/ESN is placed
            # in one or both fields, so try safe permutations before giving up.
            add_candidate(token, token)
            add_candidate(token, "")
            add_candidate("", token)
            return candidates

        return [(reference_number.strip(), reference_number.strip())]

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        if self._is_mock_mode():
            return self._mock_result(ref)

        candidates = self._reference_candidates(ref)
        saw_inconclusive_response = False
        saw_no_bill_response = False

        try:
            async with httpx.AsyncClient(
                timeout=self._timeout_seconds(),
                headers=DEFAULT_HEADERS,
                follow_redirects=True,
            ) as client:
                for mdn, esn in candidates:
                    page = await client.get(self.BASE_URL)
                    if page.status_code >= 400:
                        return self._make_error_result(ref, "Provider unavailable")

                    payload = self._extract_hidden_fields(page.text)
                    payload.update(
                        {
                            "ctl00$ContentPlaceHolder1$txtMDN": mdn,
                            "ctl00$ContentPlaceHolder1$txtESN": esn,
                            "ctl00$ContentPlaceHolder1$btnSearch": "Search",
                        }
                    )

                    response = await client.post(self.BASE_URL, data=payload)
                    if response.status_code >= 400:
                        continue

                    if BeautifulSoup is not None:
                        normalized = re.sub(r"\s+", " ", BeautifulSoup(response.text, "lxml").get_text(" ")).strip()
                    else:
                        normalized = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", response.text)).strip()
                    lowered = normalized.lower()

                    if any(token in lowered for token in self._NO_BILL_TOKENS):
                        saw_no_bill_response = True
                        continue

                    fields = self._extract_common_fields(normalized)
                    if not fields.get("payable_amount") and not fields.get("after_due_amount"):
                        saw_inconclusive_response = True
                        continue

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
                            "final_url": str(response.url),
                            "mode": "live",
                            "status_code": response.status_code,
                            "customer_name": self._extract_customer_name(normalized),
                        },
                        success=True,
                        error_message=None,
                    )
        except (httpx.TimeoutException, httpx.RequestError):
            return self._make_error_result(ref, "Provider unavailable")

        if saw_no_bill_response:
            return self._make_error_result(ref, "No bill found")

        if saw_inconclusive_response:
            return self._make_error_result(ref, "Provider unavailable")

        return self._make_error_result(ref, "No bill found")
