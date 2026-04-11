from app.services.scrapers.base import BaseProviderScraper, BillResult


class StormFiberScraper(BaseProviderScraper):
    PROVIDER_ID = "STORMFIBER"
    PROVIDER_NAME = "StormFiber"
    CATEGORY = "Internet"
    BASE_URL = "https://my.stormfiber.com/bill-inquiry"

    async def fetch_bill(self, reference_number: str) -> BillResult:
        ref = reference_number.strip()
        if len(ref) < 5:
            return self._make_error_result(ref, "No bill found")

        result = await self._fetch_generic_bill(
            reference_number=ref,
            payload={
                "account_number": ref,
                "reference_number": ref,
            },
        )
        if self.CATEGORY == "Internet" and result.success:
            result.units_consumed = None
        return result
