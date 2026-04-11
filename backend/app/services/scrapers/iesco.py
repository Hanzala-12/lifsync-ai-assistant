from app.services.scrapers.base import BaseProviderScraper, BillResult


class IESCOScraper(BaseProviderScraper):
    PROVIDER_ID = "IESCO"
    PROVIDER_NAME = "IESCO"
    CATEGORY = "Electricity"
    BASE_URL = "https://bill.pitc.com.pk/iescobill"

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        result = await self._fetch_generic_bill(
            reference_number=ref,
            payload={
                "rbSearchByList": "refno",
                "searchTextBox": ref,
                "btnSearch": "Search",
                "consumer_id": ref,
                "reference_number": ref,
            },
        )
        if self.CATEGORY == "Internet" and result.success:
            result.units_consumed = None
        return result
