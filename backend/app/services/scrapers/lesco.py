from app.services.scrapers.pitc import PITCElectricityScraper


class LESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "LESCO"
    PROVIDER_NAME = "LESCO"
    BASE_URL = "https://bill.pitc.com.pk/lescobill"
