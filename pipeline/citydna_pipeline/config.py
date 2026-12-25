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
ACS_TABLES = ("b01003", "b08013", "b08201", "b08301", "b25046", "b25058", "b25064")
RPP_URL = "https://apps.bea.gov/regional/zip/MARPP.zip"
CBP_YEAR = 2023
CBP_URL = f"https://www2.census.gov/programs-surveys/cbp/datasets/{CBP_YEAR}/cbp{CBP_YEAR % 100}co.zip"
NOAA_URL = "https://noaa-normals-pds.s3.amazonaws.com/normals-{period}/1991-2020/access/{station}.csv"
STATES_URL = "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_{scale}.zip"
OUTDOORS_RADIUS_MILES = 30
BLS_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/"


@dataclass(frozen=True)
class CityConfig:
    id: str
    name: str
    state: str
    place_geoid: str  # Census state + place FIPS
    cbsa: str  # metropolitan area code, used by BEA
    hud_area: str  # HUD rent area; not always the same as the CBSA
    counties: tuple[str, ...]  # state + county FIPS: the counties that hold the city center
    station: str  # NOAA weather station
    center: tuple[float, float]  # city hall, latitude then longitude
    locality: str | None = None


NYC_COUNTIES = ("36005", "36047", "36061", "36081", "36085")
CITIES = (
    CityConfig("atlanta", "Atlanta", "GA", "1304000", "12060", "METRO12060M12060", ("13121",),
               "USW00013874", (33.7490, -84.3880)),
    CityConfig("austin", "Austin", "TX", "4805000", "12420", "METRO12420M12420", ("48453",),
               "USW00013958", (30.2649, -97.7473)),
    CityConfig("boston", "Boston", "MA", "2507000", "14460", "METRO14460MM1120", ("25025",),
               "USW00014739", (42.3604, -71.0580)),
    CityConfig("chicago", "Chicago", "IL", "1714000", "16980", "METRO16980M16980", ("17031",),
               "USW00094846", (41.8837, -87.6319)),
    CityConfig("dallas", "Dallas", "TX", "4819000", "19100", "METRO19100M19100", ("48113",),
               "USW00013960", (32.7763, -96.7969)),
    CityConfig("indianapolis", "Indianapolis", "IN", "1836003", "26900", "METRO26900M26900", ("18097",),
               "USW00093819", (39.7686, -86.1580), "marion-county"),
    CityConfig("new-york", "New York", "NY", "3651000", "35620", "METRO35620MM5600", NYC_COUNTIES,
               "USW00094728", (40.7128, -74.0060), "nyc"),
    CityConfig("phoenix", "Phoenix", "AZ", "0455000", "38060", "METRO38060M38060", ("04013",),
               "USW00023183", (33.4488, -112.0772)),
    CityConfig("san-francisco", "San Francisco", "CA", "0667000", "41860", "METRO41860MM7360", ("06075",),
               "USW00023272", (37.7793, -122.4193)),
    CityConfig("seattle", "Seattle", "WA", "5363000", "42660", "METRO42660MM7600", ("53033",),
               "USW00024233", (47.6038, -122.3301)),
)  # fmt: skip

# BLS "size of consumer unit" codes. 03 is "two or more", so it is skipped.
CEX_SIZES = ("02", "04", "05", "06", "07")
CEX_ITEMS = (
    "FOODAWAY", "ENTRTAIN", "PHONE", "HEALTH", "HLTHINSR",
    "APPAREL", "PERSCARE", "HKPGSUPP", "HHFURNSH", "MISC",
)  # fmt: skip


def cex_series(item: str, size: str) -> str:
    return f"CXU{item}LB05{size}M"


# ---- Neighborhood level -----------------------------------------------------
AREA_RADIUS_MILES = 12  # tracts this close to city hall are covered, plus the whole city
WALK_RADIUS_MILES = 0.5  # "nearby" for amenities: about ten minutes on foot
ACS5_YEAR = 2024
ACS5_BASE = (
    f"https://www2.census.gov/programs-surveys/acs/summary_file/{ACS5_YEAR}/table-based-SF/data/5YRData"
)
TRACTS_URL = "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_{state}_tract_500k.zip"
PLACES_URL = "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_{state}_place_500k.zip"
CENTERS_URL = "https://www2.census.gov/geo/docs/reference/cenpop2020/tract/CenPop2020_Mean_TR{state}.txt"
# The Mobility Database keeps a public copy of each agency's schedule.
GTFS_URL = "https://storage.googleapis.com/storage/v1/b/mdb-latest/o/{feed}?alt=media"
AREA_STATES = {
    "atlanta": ("13",), "austin": ("48",), "boston": ("25",), "chicago": ("17", "18"), "dallas": ("48",),
    "indianapolis": ("18",), "new-york": ("36", "34"), "phoenix": ("04",), "san-francisco": ("06",),
    "seattle": ("53",),
}  # fmt: skip
_MTA = "us-new-york-mta-new-york-city-transit"
GTFS_FEEDS: dict[str, tuple[str, ...]] = {
    "atlanta": ("us-georgia-metropolitan-atlanta-rapid-transit-authority-marta-gtfs-368.zip",),
    "austin": ("us-texas-capital-metro-gtfs-150.zip",),
    "boston": ("us-massachusetts-massachusetts-bay-transportation-authority-mbta-gtfs-437.zip",),
    "chicago": (
        "us-illinois-chicago-transit-authority-cta-gtfs-389.zip", "us-illinois-pace-bus-gtfs-2347.zip",
        "us-illinois-metra-gtfs-2854.zip",
    ),
    "dallas": ("us-texas-dallas-area-rapid-transit-dart-gtfs-152.zip",),
    "indianapolis": ("us-indiana-indygo-gtfs-1237.zip",),
    "new-york": (
        f"{_MTA}-mta-gtfs-516.zip", f"{_MTA}-mta-gtfs-510.zip", f"{_MTA}-gtfs-512.zip",
        f"{_MTA}-mta-gtfs-513.zip", f"{_MTA}-mta-gtfs-514.zip", f"{_MTA}-mta-gtfs-520.zip",
        f"{_MTA}-mta-gtfs-528.zip", "us-new-jersey-port-authority-trans-hudson-path-gtfs-517.zip",
        "us-new-jersey-new-jersey-transit-nj-transit-gtfs-508.zip",
        "us-new-york-nyc-ferry-gtfs-515.zip",
    ),
    "phoenix": ("us-arizona-valley-metro-vm-gtfs-147.zip",),
    "san-francisco": (
        "us-california-san-francisco-municipal-transportation-agency-sfmta-gtfs-2886.zip",
        "us-california-bay-area-rapid-transit-bart-gtfs-53.zip",
        "us-california-alameda-contra-costa-transit-district-ac-transit-gtfs-1244.zip",
        "us-california-caltrain-gtfs-54.zip",
        "us-california-golden-gate-transit-gtfs-67.zip",
    ),
    "seattle": (
        "us-washington-king-county-metro-gtfs-1330.zip", "us-washington-sound-transit-gtfs-268.zip",
    ),
}  # fmt: skip
