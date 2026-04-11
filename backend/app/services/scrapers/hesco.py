from app.services.scrapers.pitc import PITCElectricityScraper


class HESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "HESCO"
    PROVIDER_NAME = "HESCO"
    BASE_URL = "https://bill.pitc.com.pk/hescobill"
