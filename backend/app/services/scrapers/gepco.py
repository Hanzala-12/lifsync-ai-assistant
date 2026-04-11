from app.services.scrapers.pitc import PITCElectricityScraper


class GEPCOScraper(PITCElectricityScraper):
    PROVIDER_ID = "GEPCO"
    PROVIDER_NAME = "GEPCO"
    BASE_URL = "https://bill.pitc.com.pk/gepcobill"
