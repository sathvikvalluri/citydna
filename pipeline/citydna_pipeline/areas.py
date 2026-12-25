"""Neighborhood data: one Census tract at a time, one set of files per city.

Tracts are the smallest areas with a published median rent. Nothing here uses
who lives in a tract, only what homes cost and what is nearby.
"""

import csv
import io
import json
import math
import shutil
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import numpy as np
import pyarrow.dataset as ds
import shapely
from scipy.spatial import cKDTree

from . import config, extract, network
from .geography import (
    MILES_PER_DEGREE,
    OPEN_LAND,
    bbox_filter,
    local_miles,
    overture,
    read_shapes,
)  # fmt: skip

OUT = config.REPO / "public" / "areas"
CHUNK = 64  # workplaces per travel-time file
TOP_CODE = 3501  # the Census Bureau prints "$3,500+" as 3501
# Rent medians whose 90% margin of error passes this share are too rough to use.
MAX_MARGIN = 0.4
# Medians far below market rent mostly come from public or subsidized housing,
# which a newcomer cannot simply rent.
LOW_SHARE = 0.6
BEDROOM_COLUMNS = ("002", "003", "004", "005", "006")  # B25031: none, 1, 2, 3, 4

# Minimum Overture confidence that a place exists.
PLACE_CONFIDENCE = 0.9
BASIC_CATEGORIES = ("food_and_beverage_store", "restaurant", "casual_eatery", "coffee_shop", "cafe", "bar")
AMENITIES = {
    "groceries": ("grocery_store",),
    "restaurants": ("restaurant", "casual_eatery"),
    "cafes": ("coffee_shop", "cafe"),
    "bars": ("bar",),
}


@dataclass
class Tract:
    id: str
    shape: shapely.Geometry
    center: tuple[float, float]  # population-weighted, latitude then longitude
    population: int


def load_tracts(
    city: config.CityConfig, downloads: extract.Downloader
) -> tuple[list[Tract], dict[str, shapely.Geometry]]:
    """Tracts with residents, inside the city or within the radius, and place outlines."""
    shapes, centers, places = {}, {}, {}
    for state in config.AREA_STATES[city.id]:
        content = downloads.get(f"tracts_{state}.zip", config.TRACTS_URL.format(state=state))
        shapes |= {r["GEOID"]: g for r, g in read_shapes(content)}
        content = downloads.get(f"places_{state}.zip", config.PLACES_URL.format(state=state))
        places |= {r["GEOID"]: (r["NAME"], g) for r, g in read_shapes(content)}
        text = downloads.get(f"centers_{state}.txt", config.CENTERS_URL.format(state=state)).decode(
            "utf-8-sig"
        )
        for row in csv.DictReader(io.StringIO(text)):
            geoid = row["STATEFP"] + row["COUNTYFP"] + row["TRACTCE"]
            centers[geoid] = (float(row["LATITUDE"]), float(row["LONGITUDE"]), int(row["POPULATION"]))
    boundary = places[city.place_geoid][1]
    shapely.prepare(boundary)
    project = local_miles(*city.center)
    tracts = []
    for geoid, shape in sorted(shapes.items()):
        if geoid not in centers:  # drawn after the 2020 Census
            continue
        lat, lon, people = centers[geoid]
        distance = math.hypot(*project([(lon, lat)])[0])
        if people >= 100 and (
            distance <= config.AREA_RADIUS_MILES or boundary.contains(shapely.Point(lon, lat))
        ):
            tracts.append(Tract(geoid, shape, (lat, lon), people))
    return tracts, places


# ---- Rent ------------------------------------------------------------------


def usable(estimate: float | None, margin: float | None) -> bool:
    if estimate is None:
        return False
    return estimate >= TOP_CODE or (margin is not None and margin / estimate <= MAX_MARGIN)


def rent_estimates(tract: dict, metro: dict, fair_rent: list[int]) -> tuple[list[int | None], str]:
    """Today's rent for 0 to 4 bedrooms, and how each one was reached.

    A tract's median covers five years of surveys and every sitting tenant. Its
    ratio to the metro median says how the area compares, and HUD's current
    metro rent sets the level:  tract median / metro median x HUD rent.

    Codes: "a" uses the tract's own median for that size, "b" its median for all
    sizes, "t" a top-coded median (the real figure is at least this), "l" suspiciously low, "x" none.
    """
    rents: list[int | None] = []
    codes = ""
    for column, fair in zip(BEDROOM_COLUMNS, fair_rent, strict=True):
        for code, c in (("a", column), ("b", "001")):
            own, base = tract.get(f"B25031_E{c}"), metro.get(f"B25031_E{c}")
            if usable(own, tract.get(f"B25031_M{c}")) and base:
                rent = round(own / base * fair)
                rents.append(rent)
                codes += "t" if own >= TOP_CODE else "l" if rent < LOW_SHARE * fair else code
                break
        else:
            rents.append(None)
            codes += "x"
    return rents, codes


# ---- Amenities -------------------------------------------------------------


def nearby_places(
    box: tuple[float, float, float, float], homes: np.ndarray, project
) -> tuple[str, dict[str, np.ndarray]]:
    release, places = overture("places", "place")
    f = ds.field
    table = places.to_table(
        columns=["taxonomy", "geometry"],
        filter=bbox_filter(*box) & (f("confidence") >= PLACE_CONFIDENCE) & (f("operating_status") == "open")
        & f("basic_category").isin(BASIC_CATEGORIES),
    )  # fmt: skip
    where = shapely.get_coordinates(
        shapely.transform(shapely.from_wkb(table["geometry"].to_numpy()), project)
    )
    paths = [set((t or {}).get("hierarchy") or ()) for t in table["taxonomy"].to_pylist()]
    counts = {}
    for name, wanted in AMENITIES.items():
        chosen = np.array([not path.isdisjoint(wanted) for path in paths])
        found = cKDTree(where[chosen]).query_ball_point(homes, config.WALK_RADIUS_MILES, return_length=True)
        counts[name] = np.asarray(found)
    return release, counts


def green_share(box: tuple[float, float, float, float], homes: np.ndarray, project) -> np.ndarray:
    """Share of the half-mile circle around each home that is park or protected."""
    _, land_use = overture("base", "land_use")
    table = land_use.to_table(
        columns=["geometry"], filter=bbox_filter(*box) & ds.field("class").isin(OPEN_LAND)
    )
    shapes = shapely.from_wkb(table["geometry"].to_numpy())
    shapes = shapely.make_valid(shapely.transform(shapes[shapely.get_dimensions(shapes) == 2], project))
    tree = shapely.STRtree(shapes)
    circles = shapely.buffer(shapely.points(homes), config.WALK_RADIUS_MILES)
    out = np.zeros(len(homes))
    for i, circle in enumerate(circles):
        near = shapes[tree.query(circle, predicate="intersects")]
        if len(near):
            out[i] = shapely.area(shapely.union_all(shapely.intersection(near, circle))) / shapely.area(
                circle
            )
    return out


def hourly_departures(feeds, homes: np.ndarray, project) -> np.ndarray:
    """Rush-hour departures an hour within the walk radius, counting each line once."""
    hours = (network.RUSH[1] - network.RUSH[0]) / 3600
    lines, where, rate = [], [], []
    for stops, _, departures, _ in feeds:
        for (line, stop), n in departures.items():
            if stop in stops:
                lat, lon = stops[stop]
                lines.append(line), where.append(project([(lon, lat)])[0]), rate.append(n / hours)
    out = np.zeros(len(homes))
    for i, near in enumerate(cKDTree(np.array(where)).query_ball_point(homes, config.WALK_RADIUS_MILES)):
        best: dict[str, float] = {}
        for j in near:
            best[lines[j]] = max(best.get(lines[j], 0), rate[j])
        out[i] = sum(best.values())
    return out


# ---- Names -----------------------------------------------------------------


def neighborhood_names(
    box: tuple[float, float, float, float], homes: np.ndarray, project
) -> list[str | None]:
    """The closest mapped neighborhood within a mile. A label, not a boundary."""
    _, divisions = overture("divisions", "division")
    kinds = ("macrohood", "neighborhood")
    table = divisions.to_table(
        columns=["names", "geometry"], filter=bbox_filter(*box) & ds.field("subtype").isin(kinds)
    )
    names = [n["primary"] for n in table["names"].to_pylist()]
    where = shapely.get_coordinates(
        shapely.transform(shapely.from_wkb(table["geometry"].to_numpy()), project)
    )
    distance, nearest = cKDTree(where).query(homes, distance_upper_bound=1)
    return [names[j] if math.isfinite(d) else None for d, j in zip(distance, nearest, strict=True)]


# ---- Output ----------------------------------------------------------------


def outlines(tracts: list[Tract]) -> list:
    """Simplified together, so neighbors keep sharing exactly the same edge."""
    simple = shapely.coverage_simplify([t.shape for t in tracts], 0.0006)
    simple = shapely.set_precision(simple, 0.0001, mode="pointwise")
    return [json.loads(shapely.to_geojson(g)) for g in simple]


def lines(highways: list, center: tuple[float, float], radius: float) -> list:
    """Motorways as light context for the map, back in longitude and latitude."""
    lat, lon = center
    kx = MILES_PER_DEGREE * math.cos(math.radians(lat))
    merged = shapely.line_merge(shapely.union_all(highways)).simplify(0.03)
    merged = merged.intersection(shapely.Point(0, 0).buffer(radius))
    parts = [g for g in shapely.get_parts(merged) if g.length > 0.15]
    return [
        [[round(lon + x / kx, 4), round(lat + y / MILES_PER_DEGREE, 4)] for x, y in g.coords] for g in parts
    ]


def check_areas(rows: list[dict], drive: np.ndarray, transit: np.ndarray) -> list[str]:
    """Problems that should stop a build before it replaces good files."""
    count = len(rows)
    problems = []
    if count < 100:
        problems.append(f"only {count} areas")
    if len({r["id"] for r in rows}) != count:
        problems.append("repeated area ids")
    if sum(r["rent"][1] is not None for r in rows) < 0.6 * count:
        problems.append("fewer than 60% of areas have a 1-bedroom rent")
    if any(not 100 <= rent <= 20_000 for r in rows for rent in r["rent"] if rent is not None):
        problems.append("a rent is outside $100 to $20,000")
    for mode, table, share in (("drive", drive, 0.95), ("transit", transit, 0.2)):
        if table.shape != (count, count) or (table != network.UNREACHABLE).mean() < share:
            problems.append(f"too few {mode} routes were found")
    for key in ("groceries", "restaurants", "departures"):
        if not any(r[key] for r in rows):
            problems.append(f"no {key} anywhere")
    return problems


def write_times(folder: Path, mode: str, table: np.ndarray) -> None:
    """One row per workplace, one byte per home, CHUNK workplaces to a file."""
    for start in range(0, len(table), CHUNK):
        (folder / f"{mode}-{start // CHUNK}.bin").write_bytes(table[start : start + CHUNK].tobytes())


def build_areas(
    city: config.CityConfig, downloads: extract.Downloader, fair_rent: list[int], traffic: float
) -> dict:
    tracts, places = load_tracts(city, downloads)
    project = local_miles(*city.center)
    homes = np.array(project([(t.center[1], t.center[0]) for t in tracts]))
    reach = float(np.abs(homes).max()) + 2
    lat, lon = city.center
    dy = reach / MILES_PER_DEGREE
    dx = dy / math.cos(math.radians(lat))
    box = (lon - dx, lat - dy, lon + dx, lat + dy)

    metro_id = f"310M700US{city.cbsa}"
    ids = {f"1400000US{t.id}" for t in tracts} | {metro_id}
    name = f"acsdt5y{config.ACS5_YEAR}-b25031.dat"
    rent = extract.acs_rows(downloads.get(name, f"{config.ACS5_BASE}/{name}"), ids)
    if metro_id not in rent:
        raise ValueError(f"no metro rent for {city.id}")

    feeds = [
        network.read_feed(downloads.get(f"gtfs-{feed}", config.GTFS_URL.format(feed=feed)), f"{i}:")
        for i, feed in enumerate(config.GTFS_FEEDS[city.id])
    ]
    transit, _ = network.transit_minutes(feeds, homes, city.center)
    graph, positions, highways = network.road_graph(box, city.center)
    drive = network.drive_minutes(graph, positions, homes, traffic)

    release, counts = nearby_places(box, homes, project)
    green = green_share(box, homes, project)
    departures = hourly_departures(feeds, homes, project)
    names = neighborhood_names(box, homes, project)

    tree = shapely.STRtree([g for _, g in places.values()])
    towns = list(places.items())
    rows = []
    for i, (t, outline) in enumerate(zip(tracts, outlines(tracts), strict=True)):
        rents, codes = rent_estimates(rent.get(f"1400000US{t.id}", {}), rent[metro_id], fair_rent)
        inside = tree.query(shapely.Point(t.center[1], t.center[0]), predicate="within")
        town_id, (town, _) = towns[inside[0]] if len(inside) else (None, (None, None))
        rows.append({
            "id": t.id, "town": town, "inCity": town_id == city.place_geoid, "near": names[i],
            "center": [round(t.center[1], 4), round(t.center[0], 4)],
            "rent": rents, "rentBasis": codes,
            **{k: int(v[i]) for k, v in counts.items()},
            "green": round(float(green[i]), 2), "departures": round(float(departures[i])),
            "shape": outline,
        })  # fmt: skip

    drive, transit = network.to_bytes(drive), network.to_bytes(transit)
    if problems := check_areas(rows, drive, transit):
        raise ValueError(f"{city.id}: {'; '.join(problems)}")
    folder = OUT / city.id
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    write_times(folder, "drive", drive)
    write_times(folder, "transit", transit)
    data = {
        "cityId": city.id, "built": date.today().isoformat(), "overture": release, "traffic": traffic,
        "timetables": sorted({day.isoformat() for *_, day in feeds}), "chunk": CHUNK,
        "downtown": tracts[int(np.argmin(np.hypot(*homes.T)))].id,
        "highways": lines(highways, city.center, reach), "tracts": rows,
    }  # fmt: skip
    (folder / "areas.json").write_text(json.dumps(data, separators=(",", ":")))
    return data
