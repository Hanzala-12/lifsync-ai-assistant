from app.services.scrapers.pitc import PITCElectricityScraper


class PESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "PESCO"
    PROVIDER_NAME = "PESCO"
    BASE_URL = "https://bill.pitc.com.pk/pescobill"
