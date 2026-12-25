"""citydna-data fetch-bls | fetch-outdoors | build-areas [city ...] | build [--refresh] | check"""

import argparse
import hashlib
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from . import areas, config, extract, geography, transform
from .validate import validate


def read(path: Path) -> dict:
    return json.loads(path.read_text())


def write(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


def snapshot_path() -> Path:
    return config.SNAPSHOTS / f"bls_cex_{config.CEX_YEAR}.json"


def fetch_bls() -> None:
    snapshot = extract.fetch_cex()
    write(snapshot_path(), snapshot)
    print(f"saved {len(snapshot['values'])} series to {snapshot_path().name}")


def states(downloads: extract.Downloader, scale: str) -> dict:
    return geography.read_states(downloads.get(f"states_{scale}.zip", config.STATES_URL.format(scale=scale)))


def fetch_outdoors() -> None:
    snapshot = geography.fetch_outdoors(states(extract.Downloader(), "500k"))
    write(config.SNAPSHOTS / "overture_outdoors.json", snapshot)
    print(f"saved open land for {len(snapshot['openLandShare'])} cities")


def build_areas(only: list[str]) -> None:
    fmr = read(config.MANUAL / "hud_fmr_2027.json")["areas"]
    traffic = read(config.MANUAL / "traffic_2025.json")["index"]
    downloads = extract.Downloader()
    for city in config.CITIES:
        if only and city.id not in only:
            continue
        started = time.perf_counter()
        data = areas.build_areas(city, downloads, fmr[city.hud_area]["rents"], traffic[city.id])
        size = sum(f.stat().st_size for f in (areas.OUT / city.id).iterdir()) / 1e6
        print(
            f"{city.id}: {len(data['tracts'])} areas, {size:.1f} MB, {time.perf_counter() - started:.0f}s",
            flush=True,
        )


def build(refresh: bool) -> int:
    started = time.perf_counter()
    downloads = extract.Downloader(refresh=refresh)
    geos = {transform.place_id(c.place_geoid) for c in config.CITIES} | {transform.US}
    counties = {county for c in config.CITIES for county in c.counties}
    geos |= {transform.county_id(c) for c in counties}

    def acs_table(table: str) -> tuple[str, dict]:
        name = f"acsdt1y{config.ACS_YEAR}-{table}.dat"
        return table, extract.acs_rows(downloads.get(name, f"{config.ACS_BASE}/{name}"), geos)

    def normals(city: config.CityConfig) -> tuple[str, dict]:
        def rows(period: str) -> list[dict]:
            url = config.NOAA_URL.format(period=period, station=city.station)
            return extract.normals_rows(downloads.get(f"normals-{period}-{city.station}.csv", url))

        return city.id, {period: rows(period) for period in ("annualseasonal", "monthly", "daily")}

    with ThreadPoolExecutor(6) as pool:
        rpp_future = pool.submit(downloads.get, "MARPP.zip", config.RPP_URL)
        cbp_future = pool.submit(downloads.get, "cbp_counties.zip", config.CBP_URL)
        climate = dict(pool.map(normals, config.CITIES))
        acs = dict(pool.map(acs_table, config.ACS_TABLES))
        rpp_year, rpp = extract.rpp_table(rpp_future.result())
        cbp = extract.cbp_establishments(
            cbp_future.result(), counties, (transform.RESTAURANTS, transform.BARS)
        )
    national_map = geography.national_map(states(downloads, "20m"))
    extracted = time.perf_counter()

    published = read(config.MANUAL / "published_costs.json")
    fmr = read(config.MANUAL / "hud_fmr_2027.json")
    airports = read(config.MANUAL / "airports_2025.json")["airports"]
    outdoors = read(config.SNAPSHOTS / "overture_outdoors.json")
    transit = published["transitMonthly"]
    content = {
        "cities": [
            transform.build_city(c, acs, rpp, fmr, transit)
            | transform.build_amenities(c, acs, cbp)
            | {
                "climate": transform.build_climate(climate[c.id]),
                "openLandShare": transform.need(outdoors["openLandShare"].get(c.id), f"{c.id} open land"),
                "airports": transform.build_airports(airports[c.id]),
            }
            for c in config.CITIES
        ],
        "costs": transform.build_costs(acs, read(snapshot_path()), published),
        "provenance": transform.provenance(config.ACS_YEAR, rpp_year, transit, outdoors),
    }
    digest = hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest()[:8]
    today = date.today()
    dataset = {
        "version": f"{today:%Y.%m}-{digest}",
        "generatedAt": today.isoformat(),
        "synthetic": False,
        **content,
    }
    if problems := validate(dataset, read(config.REPO / "data" / "sources.json")):
        print("\n".join(problems), file=sys.stderr)
        return 1
    write(config.OUT / "dataset.json", dataset)
    (config.OUT / "us-map.json").write_text(json.dumps(national_map, separators=(",", ":")) + "\n")
    write(config.OUT / "manifest.json", dict(sorted(downloads.manifest.items())))
    done = time.perf_counter()
    print(
        f"built {dataset['version']}: extract {extracted - started:.2f}s, transform {done - extracted:.3f}s"
    )
    return 0


def check() -> int:
    problems = validate(read(config.OUT / "dataset.json"), read(config.REPO / "data" / "sources.json"))
    print("\n".join(problems) or "dataset ok")
    return 1 if problems else 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Build and check CityDNA's city dataset")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch-bls", help="refresh the saved BLS spending series")
    commands.add_parser("fetch-outdoors", help="measure parks near each city from Overture Maps")
    neighborhoods = commands.add_parser("build-areas", help="neighborhood rents, amenities and commutes")
    neighborhoods.add_argument("city", nargs="*", help="city ids; all when left out")
    commands.add_parser("build", help="build data/generated").add_argument("--refresh", action="store_true")
    commands.add_parser("check", help="validate the committed dataset")
    args = parser.parse_args()
    if args.command == "fetch-bls":
        fetch_bls()
    elif args.command == "fetch-outdoors":
        fetch_outdoors()
    elif args.command == "build-areas":
        build_areas(args.city)
    else:
        sys.exit(build(args.refresh) if args.command == "build" else check())
