from app.services.scrapers.pitc import PITCElectricityScraper


class MEPCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "MEPCO"
    PROVIDER_NAME = "MEPCO"
    BASE_URL = "https://bill.pitc.com.pk/mepcobill"
