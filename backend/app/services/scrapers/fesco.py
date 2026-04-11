from app.services.scrapers.pitc import PITCElectricityScraper


class FESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "FESCO"
    PROVIDER_NAME = "FESCO"
    BASE_URL = "https://bill.pitc.com.pk/fescobill"
