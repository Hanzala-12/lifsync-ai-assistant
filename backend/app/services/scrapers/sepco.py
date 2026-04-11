from app.services.scrapers.pitc import PITCElectricityScraper


class SEPCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "SEPCO"
    PROVIDER_NAME = "SEPCO"
    BASE_URL = "https://bill.pitc.com.pk/sepcobill"
