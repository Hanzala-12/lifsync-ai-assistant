from app.services.scrapers.base import BaseProviderScraper, BillResult


class SNGPLScraper(BaseProviderScraper):
    PROVIDER_ID = "SNGPL"
    PROVIDER_NAME = "SNGPL"
    CATEGORY = "Gas"
    BASE_URL = "https://www.sngpl.com.pk/customerBillView.php"

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        result = await self._fetch_generic_bill(
            reference_number=ref,
            payload={
                "consumer_number": ref,
                "reference_number": ref,
            },
        )
        if self.CATEGORY == "Internet" and result.success:
            result.units_consumed = None
        return result
