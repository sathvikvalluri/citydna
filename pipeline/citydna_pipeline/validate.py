"""Checks that run on every build and in CI. An empty list means the dataset is usable."""


def _between(problems: list[str], what: str, value: float, low: float, high: float) -> None:
    if not low <= value <= high:
        problems.append(f"{what} is {value}, expected {low} to {high}")


def validate(dataset: dict, sources: dict) -> list[str]:
    p: list[str] = []
    if dataset.get("synthetic") is not False:
        p.append("dataset is marked synthetic")
    ids = [c["id"] for c in dataset["cities"]]
    if len(ids) != len(set(ids)):
        p.append("duplicate city ids")
    for c in dataset["cities"]:
        name = c["id"]
        rents = c["fairMarketRent"]
        if len(rents) != 5:
            p.append(f"{name} needs rents for 0 to 4 bedrooms")
        if rents != sorted(rents):
            p.append(f"{name} rents do not rise with bedrooms: {rents}")
        _between(p, f"{name} 1-bedroom rent", rents[1], 500, 6000)
        # Two independent agencies should roughly agree. A miss usually means a
        # transposed row or the wrong area code.
        _between(
            p, f"{name} HUD 2-bedroom / Census median rent", rents[2] / c["cityMedianGrossRent"], 0.7, 1.8
        )
        _between(p, f"{name} contract rent share", c["contractRentShare"], 0.75, 1)
        for key, value in c["priceParity"].items():
            _between(p, f"{name} price parity {key}", value, 70, 150)
        m = c["commute"]
        _between(p, f"{name} commute", m["meanOneWayMinutes"], 10, 60)
        for key in ("transitShare", "driveShare", "noVehicleHouseholdShare"):
            _between(p, f"{name} {key}", m[key], 0, 1)
        _between(p, f"{name} drive + transit share", m["transitShare"] + m["driveShare"], 0.2, 1)
        _between(p, f"{name} transit pass", c["transitPassMonthly"], 20, 300)
        _between(p, f"{name} population", c["population"], 100_000, 10_000_000)
        _between(p, f"{name} walk and bike share", c["walkBikeShare"], 0, 0.5)
        _between(p, f"{name} restaurants per 10k", c["restaurantsPer10k"], 5, 100)
        _between(p, f"{name} bars per 10k", c["barsPer10k"], 0.1, 20)
        _between(p, f"{name} open land", c["openLandShare"], 0.001, 0.9)
        w = c["climate"]
        for key in ("comfortableDays", "hotDays", "freezingNights", "wetDays"):
            _between(p, f"{name} {key}", w[key], 0, 365)
        _between(p, f"{name} July high", w["julyHigh"], 50, 115)
        _between(p, f"{name} January low", w["januaryLow"], -10, 70)
        a = c["airports"]
        _between(p, f"{name} boardings", a["annualBoardings"], 1_000_000, 100_000_000)
        # None is allowed here: the source only covers the 40 busiest gateways.
        if a["internationalPassengers"] is not None:
            _between(p, f"{name} international", a["internationalPassengers"], 100_000, 100_000_000)
    costs = dataset["costs"]
    _between(p, "car cost", costs["carAnnualCost"], 3000, 15000)
    if len(costs["spendingByHouseholdSize"]) != 5:
        p.append("need spending for 5 household sizes")
    for i, row in enumerate(costs["spendingByHouseholdSize"], 1):
        for key, value in row.items():
            _between(p, f"household of {i} {key}", value, 100, 20000)
    for key, entry in dataset["provenance"].items():
        if entry["sourceId"] not in sources:
            p.append(f"{key} cites unknown source {entry['sourceId']}")
    return p
