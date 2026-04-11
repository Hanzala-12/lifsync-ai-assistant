from app.services.scrapers.base import BaseProviderScraper, BillResult


class WASALahoreScraper(BaseProviderScraper):
    PROVIDER_ID = "WASA_LHR"
    PROVIDER_NAME = "WASA Lahore"
    CATEGORY = "Water"
    BASE_URL = "https://wasalhr.punjab.gov.pk/bill"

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
