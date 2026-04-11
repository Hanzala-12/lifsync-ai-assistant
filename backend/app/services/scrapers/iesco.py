from app.services.scrapers.pitc import PITCElectricityScraper


class IESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "IESCO"
    PROVIDER_NAME = "IESCO"
    BASE_URL = "https://bill.pitc.com.pk/iescobill"
