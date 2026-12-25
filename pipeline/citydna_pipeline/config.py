"""What the pipeline covers. Adding a city starts here."""

from dataclasses import dataclass
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
REPO = PIPELINE.parent
CACHE = PIPELINE / ".cache"
SNAPSHOTS = PIPELINE / "snapshots"
MANUAL = PIPELINE / "manual"
OUT = REPO / "data" / "generated"

ACS_YEAR = 2025
CEX_YEAR = 2025
ACS_BASE = f"https://www2.census.gov/programs-surveys/acs/summary_file/{ACS_YEAR}/table-based-SF/data/1YRData"
ACS_TABLES = ("b08013", "b08201", "b08301", "b25046", "b25058", "b25064")
RPP_URL = "https://apps.bea.gov/regional/zip/MARPP.zip"
BLS_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/"


@dataclass(frozen=True)
class CityConfig:
    id: str
    name: str
    state: str
    place_geoid: str  # Census state + place FIPS
    cbsa: str  # metropolitan area code, used by BEA
    hud_area: str  # HUD rent area; not always the same as the CBSA
    locality: str | None = None


CITIES = (
    CityConfig("phoenix", "Phoenix", "AZ", "0455000", "38060", "METRO38060M38060"),
    CityConfig("chicago", "Chicago", "IL", "1714000", "16980", "METRO16980M16980"),
    CityConfig("new-york", "New York", "NY", "3651000", "35620", "METRO35620MM5600", "nyc"),
)

# BLS "size of consumer unit" codes. 03 is "two or more", so it is skipped.
CEX_SIZES = ("02", "04", "05", "06", "07")
CEX_ITEMS = (
    "FOODAWAY", "ENTRTAIN", "PHONE", "HEALTH", "HLTHINSR",
    "APPAREL", "PERSCARE", "HKPGSUPP", "HHFURNSH", "MISC",
)  # fmt: skip


def cex_series(item: str, size: str) -> str:
    return f"CXU{item}LB05{size}M"
