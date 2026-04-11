from app.services.scrapers.base import BaseProviderScraper
from app.services.scrapers.fesco import FESCOScraper
from app.services.scrapers.gepco import GEPCOScraper
from app.services.scrapers.hesco import HESCOScraper
from app.services.scrapers.iesco import IESCOScraper
from app.services.scrapers.kwsb import KWSBScraper
from app.services.scrapers.lesco import LESCOScraper
from app.services.scrapers.mepco import MEPCOScraper
from app.services.scrapers.nayatel import NayatelScraper
from app.services.scrapers.pesco import PESCOScraper
from app.services.scrapers.ptcl_bb import PTCLBroadbandScraper
from app.services.scrapers.ptcl_landline import PTCLLandlineScraper
from app.services.scrapers.qesco import QESCOScraper
from app.services.scrapers.sepco import SEPCOScraper
from app.services.scrapers.sngpl import SNGPLScraper
from app.services.scrapers.ssgc import SSGCScraper
from app.services.scrapers.stormfiber import StormFiberScraper
from app.services.scrapers.tesco import TESCOScraper
from app.services.scrapers.wasa_lhr import WASALahoreScraper

PROVIDER_REGISTRY: dict[str, type] = {
    "LESCO": LESCOScraper,
    "IESCO": IESCOScraper,
    "FESCO": FESCOScraper,
    "GEPCO": GEPCOScraper,
    "MEPCO": MEPCOScraper,
    "HESCO": HESCOScraper,
    "PESCO": PESCOScraper,
    "QESCO": QESCOScraper,
    "SEPCO": SEPCOScraper,
    "TESCO": TESCOScraper,
    "SNGPL": SNGPLScraper,
    "SSGC": SSGCScraper,
    "PTCL_BB": PTCLBroadbandScraper,
    "PTCL_LANDLINE": PTCLLandlineScraper,
    "STORMFIBER": StormFiberScraper,
    "NAYATEL": NayatelScraper,
    "WASA_LHR": WASALahoreScraper,
    "KWSB": KWSBScraper,
}


def get_scraper(provider_id: str) -> BaseProviderScraper:
    cls = PROVIDER_REGISTRY.get(provider_id.upper())
    if not cls:
        raise ValueError(f"Unknown provider: {provider_id}")
    return cls()
