"""Turns extracted tables into the dataset the web app reads."""

from statistics import fmean

from .config import CEX_SIZES, CityConfig, cex_series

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


def provenance(acs_year: int, rpp_year: int) -> dict:
    def entry(label: str, source: str, level: str, period: str, note: str = "") -> dict:
        out = {"label": label, "sourceId": source, "level": level, "period": period}
        return out | ({"note": note} if note else {})

    acs = str(acs_year)
    return {
        "fairMarketRent": entry(
            "Rent by home size", "hud-fmr-2027", "metro", "Oct 2026 to Sep 2027",
            "40th percentile, with basic utilities. HUD's areas: Phoenix metro; Chicago and its Illinois "
            "suburbs; New York City with Westchester, Rockland and Putnam.",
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
        "transitPhoenix": entry("Phoenix transit", "valley-metro-fares", "metro", "Dec 2026", "Monthly cap."),
        "transitChicago": entry("Chicago transit", "cta-fares-2026", "city", "Dec 2026", "30-day pass."),
        "transitNewYork": entry(
            "New York transit", "mta-fares-2026", "city", "2026", "Weekly fare cap, over 52 weeks."
        ),
    }  # fmt: skip
