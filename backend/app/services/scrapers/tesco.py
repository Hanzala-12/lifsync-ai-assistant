from app.services.scrapers.pitc import PITCElectricityScraper


class TESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "TESCO"
    PROVIDER_NAME = "TESCO"
    BASE_URL = "https://bill.pitc.com.pk/tescobill"
