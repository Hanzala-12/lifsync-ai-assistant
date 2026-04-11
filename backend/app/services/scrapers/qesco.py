from app.services.scrapers.pitc import PITCElectricityScraper


class QESCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "QESCO"
    PROVIDER_NAME = "QESCO"
    BASE_URL = "https://bill.pitc.com.pk/qescobill"
