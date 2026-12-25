"""Turns extracted tables into the dataset the web app reads."""

from statistics import fmean

from .config import CBP_YEAR, CEX_SIZES, CITIES, CityConfig, cex_series

US = "0100000US"
PLANS = ("low", "moderate", "liberal")


class MissingValue(ValueError):
    """A required input is absent. The build stops instead of guessing."""


def need(value: float | None, what: str) -> float:
    if value is None:
        raise MissingValue(what)
    return value


def place_id(geoid: str) -> str:
    return f"1600000US{geoid}"


def county_id(geoid: str) -> str:
    return f"0500000US{geoid}"


RESTAURANTS, BARS = "7225//", "7224//"
# A day counts as comfortable when its normal high is in this range (Fahrenheit).
COMFORTABLE_HIGH = (60, 85)


def build_climate(normals: dict[str, list[dict[str, str]]]) -> dict:
    """NOAA averages for 1991 to 2020, in Fahrenheit and days a year."""
    year = normals["annualseasonal"][0]
    month = {int(r["DATE"]): r for r in normals["monthly"]}
    low, high = COMFORTABLE_HIGH
    days = [r for r in normals["daily"] if r["DATE"] != "02-29"]
    if len(days) != 365:
        raise MissingValue(f"{year['STATION']} has {len(days)} daily normals")

    def number(row: dict[str, str], key: str) -> float:
        return float(need(row.get(key) or None, f"{row['STATION']} {key}"))

    return {
        "comfortableDays": sum(low <= number(r, "DLY-TMAX-NORMAL") <= high for r in days),
        "hotDays": round(number(year, "ANN-TMAX-AVGNDS-GRTH090")),
        "freezingNights": round(number(year, "ANN-TMIN-AVGNDS-LSTH032")),
        "wetDays": round(number(year, "ANN-PRCP-AVGNDS-GE001HI")),
        "julyHigh": round(number(month[7], "MLY-TMAX-NORMAL")),
        "januaryLow": round(number(month[1], "MLY-TMIN-NORMAL")),
        "station": year["NAME"],
    }


def build_airports(rows: list[dict]) -> dict:
    known = [r["international"] for r in rows if r["international"] is not None]
    return {
        "codes": [r["code"] for r in rows],
        "annualBoardings": sum(r["boardings"] for r in rows),
        # None means "below the 40 busiest gateways", which is not the same as zero.
        "internationalPassengers": sum(known) if known else None,
    }


def build_amenities(city: CityConfig, acs: dict, cbp: dict) -> dict:
    residents = sum(
        need(acs["b01003"].get(county_id(c), {}).get("B01003_E001"), f"{c} population") for c in city.counties
    )

    def per_10k(naics: str) -> float:
        total = sum(need(cbp[naics].get(c), f"{c} businesses in {naics}") for c in city.counties)
        return round(total / residents * 10_000, 2)

    return {"restaurantsPer10k": per_10k(RESTAURANTS), "barsPer10k": per_10k(BARS)}


def build_city(city: CityConfig, acs: dict, rpp: dict, fmr: dict, transit: dict) -> dict:
    geo = place_id(city.place_geoid)

    def cell(table: str, column: str) -> float:
        return need(acs[table].get(geo, {}).get(f"{table.upper()}_{column}"), f"{city.id} {table} {column}")

    def parity(line: int) -> float:
        return need(rpp.get(city.cbsa, {}).get(line), f"{city.id} price parity line {line}")

    workers = cell("b08301", "E001")
    commuters = workers - cell("b08301", "E021")  # E021: worked from home
    fare = transit[city.id]
    monthly_fare = fare["monthlyCap"] if "monthlyCap" in fare else fare["weeklyCap"] * 52 / 12
    out = {
        "id": city.id,
        "name": city.name,
        "state": city.state,
        "placeGeoid": city.place_geoid,
        "cbsa": city.cbsa,
        "hudArea": fmr["areas"][city.hud_area]["name"],
        "fairMarketRent": fmr["areas"][city.hud_area]["rents"],
        "cityMedianGrossRent": cell("b25064", "E001"),
        "contractRentShare": round(cell("b25058", "E001") / cell("b25064", "E001"), 4),
        "priceParity": {"all": parity(1), "goods": parity(2), "services": parity(5)},
        "commute": {
            # Aggregate minutes divided by people who travel, which is how the
            # Census Bureau defines mean travel time to work.
            "meanOneWayMinutes": round(cell("b08013", "E001") / commuters, 1),
            "transitShare": round(cell("b08301", "E010") / workers, 4),
            "driveShare": round(cell("b08301", "E002") / workers, 4),
            "noVehicleHouseholdShare": round(cell("b08201", "E002") / cell("b08201", "E001"), 4),
        },
        "transitPassMonthly": round(monthly_fare, 2),
        "population": cell("b01003", "E001"),
        # E018 bicycle, E019 walked
        "walkBikeShare": round((cell("b08301", "E018") + cell("b08301", "E019")) / workers, 4),
    }
    if city.locality:
        out["locality"] = city.locality
    return out


def build_costs(acs: dict, cex: dict, published: dict) -> dict:
    def spend(item: str, size: str) -> float:
        series = cex_series(item, size)
        return need(cex["values"].get(series), series)

    food = published["usdaFoodMonthly"]
    vehicle = published["vehicleSpendingPerHousehold"]
    per_household = vehicle["vehiclePurchases"] + vehicle["gasoline"] + vehicle["otherVehicleExpenses"]
    vehicles = need(acs["b25046"][US]["B25046_E001"], "US vehicles")
    households = need(acs["b08201"][US]["B08201_E001"], "US households")
    return {
        "spendingByHouseholdSize": [
            {
                "diningOut": spend("FOODAWAY", size),
                "entertainment": spend("ENTRTAIN", size),
                "other": sum(spend(i, size) for i in ("APPAREL", "PERSCARE", "HKPGSUPP", "HHFURNSH", "MISC")),
                "phone": spend("PHONE", size),
                # Premiums are modeled separately, as a payroll deduction.
                "outOfPocketHealth": spend("HEALTH", size) - spend("HLTHINSR", size),
            }
            for size in CEX_SIZES
        ],
        "carAnnualCost": round(per_household / (vehicles / households)),
        "groceryAdultMonthly": {
            p: round(fmean([food["female19to50"][p], food["male19to50"][p]]), 2) for p in PLANS
        },
        "groceryChildMonthly": {
            p: round(fmean(age[p] for age in food["childrenByAge"].values()), 2) for p in PLANS
        },
        "healthPremiumAnnual": {k: published["healthPremiumAnnual"][k] for k in ("single", "family")},
    }


def provenance(acs_year: int, rpp_year: int, transit: dict, outdoors: dict) -> dict:
    def entry(label: str, source: str, level: str, period: str, note: str = "") -> dict:
        out = {"label": label, "sourceId": source, "level": level, "period": period}
        return out | ({"note": note} if note else {})

    acs = str(acs_year)
    return {
        "fairMarketRent": entry(
            "Rent by home size", "hud-fmr-2027", "metro", "Oct 2026 to Sep 2027",
            "40th percentile, with basic utilities. HUD areas can differ from city limits: New York includes "
            "Westchester, Rockland and Putnam, and San Francisco includes Marin and San Mateo.",
        ),
        "cityMedianGrossRent": entry(
            "What current renters pay", "census-acs", "city", acs,
            "Median across all home sizes, including rent-regulated tenants. Shown for context only.",
        ),
        "contractRentShare": entry(
            "Split between rent and utilities", "census-acs", "city", acs,
            "Median rent before utilities divided by median rent with them. The total does not depend on it.",
        ),
        "priceParity": entry("Local price levels", "bea-rpp", "metro", str(rpp_year)),
        "meanOneWayMinutes": entry(
            "Average commute", "census-acs", "city", acs, "By where people live, excluding remote workers."
        ),
        "transitShare": entry("Commuting by transit, homes without a car", "census-acs", "city", acs),
        "spendingByHouseholdSize": entry(
            "Eating out, entertainment, phone, health and other spending", "bls-cex-2025", "national", "2025",
            "Average for households of your size, scaled to local prices.",
        ),
        "groceries": entry(
            "Groceries", "usda-food-2026", "national", "Nov 2026",
            "Average of the plans for men and women aged 19 to 50, scaled to local prices.",
        ),
        "carAnnualCost": entry(
            "Cost of a car", "bls-cesan-2025", "national", "2025",
            "Average household vehicle spending divided by vehicles per household from the Census Bureau, "
            "scaled to local prices.",
        ),
        "healthPremiumAnnual": entry(
            "Health premium", "kff-ehbs-2026", "national", "2026", "Average worker share, employer plans."
        ),
        "restaurantsPer10k": entry(
            "Restaurants and bars", "census-cbp", "county", str(CBP_YEAR),
            "Businesses per 10,000 residents of the county holding the city center, or all of New York City.",
        ),
        "walkBikeShare": entry(
            "Walking and biking", "census-acs", "city", acs,
            "Share of workers who walk or bike to work. It shows habits, not how good the sidewalks are.",
        ),
        "climate": entry(
            "Weather", "noaa-normals", "station", "1991 to 2020",
            "Averages at one weather station, usually the main airport. A comfortable day has a normal high "
            "of 60 to 85 degrees.",
        ),
        "openLandShare": entry(
            "Parks and nature", "overture-land-use", "metro", outdoors["release"][:7],
            f"Share of land within {outdoors['radiusMiles']} miles of city hall mapped as park or protected.",
        ),
        "annualBoardings": entry(
            "Airport size", "faa-enplanements-2025", "metro", "2025",
            "Passengers boarding at metro-area airports with at least 1 million boardings.",
        ),
        "internationalPassengers": entry(
            "International flights", "dot-international-2025", "metro", "2025",
            "Published only for the 40 busiest gateways. Indianapolis is not among them.",
        ),
        **{
            f"transit-{c.id}": entry(f"{c.name} transit", fare["sourceId"], "city", "Dec 2026", fare["note"])
            for c in CITIES
            for fare in (transit[c.id],)
        },
    }  # fmt: skip
