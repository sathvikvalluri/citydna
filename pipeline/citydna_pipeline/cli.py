"""citydna-data fetch-bls | build [--refresh] | check"""

import argparse
import hashlib
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from . import config, extract, transform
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


def build(refresh: bool) -> int:
    started = time.perf_counter()
    downloads = extract.Downloader(refresh=refresh)
    geos = {transform.place_id(c.place_geoid) for c in config.CITIES} | {transform.US}

    def acs_table(table: str) -> tuple[str, dict]:
        name = f"acsdt1y{config.ACS_YEAR}-{table}.dat"
        return table, extract.acs_rows(downloads.get(name, f"{config.ACS_BASE}/{name}"), geos)

    with ThreadPoolExecutor(4) as pool:
        rpp_future = pool.submit(downloads.get, "MARPP.zip", config.RPP_URL)
        acs = dict(pool.map(acs_table, config.ACS_TABLES))
        rpp_year, rpp = extract.rpp_table(rpp_future.result())
    extracted = time.perf_counter()

    published = read(config.MANUAL / "published_costs.json")
    fmr = read(config.MANUAL / "hud_fmr_2027.json")
    content = {
        "cities": [
            transform.build_city(c, acs, rpp, fmr, published["transitMonthly"]) for c in config.CITIES
        ],
        "costs": transform.build_costs(acs, read(snapshot_path()), published),
        "provenance": transform.provenance(config.ACS_YEAR, rpp_year),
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
    commands.add_parser("build", help="build data/generated").add_argument("--refresh", action="store_true")
    commands.add_parser("check", help="validate the committed dataset")
    args = parser.parse_args()
    if args.command == "fetch-bls":
        fetch_bls()
    else:
        sys.exit(build(args.refresh) if args.command == "build" else check())
