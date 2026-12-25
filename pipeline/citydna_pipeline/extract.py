"""Downloads and parsing. Nothing here decides what a number means."""

import csv
import hashlib
import io
import json
import os
import urllib.request
import zipfile
from datetime import UTC, date, datetime
from pathlib import Path

from . import config

USER_AGENT = "citydna-pipeline/0.1"


def _request(url: str, body: dict | None = None) -> bytes:
    data = json.dumps(body).encode() if body is not None else None
    headers = {"User-Agent": USER_AGENT, "Content-Type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=90) as response:
        return response.read()


class Downloader:
    """Caches files on disk and records where each one came from."""

    def __init__(self, cache: Path = config.CACHE, refresh: bool = False) -> None:
        self.cache = cache
        self.refresh = refresh
        self.manifest: dict[str, dict] = {}

    def get(self, name: str, url: str) -> bytes:
        path = self.cache / name
        if self.refresh or not path.exists():
            content = _request(url)
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(".part")
            temporary.write_bytes(content)
            temporary.rename(path)
        content = path.read_bytes()
        self.manifest[name] = {
            "url": url,
            "sha256": hashlib.sha256(content).hexdigest(),
            "bytes": len(content),
            "downloaded": datetime.fromtimestamp(path.stat().st_mtime, UTC).date().isoformat(),
        }
        return content


def acs_rows(content: bytes, geo_ids: set[str]) -> dict[str, dict[str, float | None]]:
    """Read selected rows of a Census summary file. Negative codes mean "not available"."""
    lines = io.StringIO(content.decode("utf-8-sig"))
    rows = {}
    for row in csv.DictReader(lines, delimiter="|"):
        if row["GEO_ID"] in geo_ids:
            rows[row["GEO_ID"]] = {
                key: None if value == "" or float(value) < 0 else float(value)
                for key, value in row.items()
                if key != "GEO_ID"
            }
    return rows


def rpp_table(content: bytes) -> tuple[int, dict[str, dict[int, float | None]]]:
    """Latest year of BEA regional price parities, as {cbsa: {line code: index}}."""
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        name = next(n for n in archive.namelist() if n.startswith("MARPP_MSA") and n.endswith(".csv"))
        text = archive.read(name).decode("latin-1")
    reader = csv.DictReader(io.StringIO(text), skipinitialspace=True)
    year = max(int(f) for f in reader.fieldnames or [] if f.isdigit())
    table: dict[str, dict[int, float | None]] = {}
    for row in reader:
        geo = (row["GeoFIPS"] or "").strip().strip('"')
        if not geo.isdigit():
            continue
        try:
            value = float(row[str(year)])
        except (TypeError, ValueError):  # "(NA)" and similar
            value = None
        table.setdefault(geo, {})[int(row["LineCode"])] = value
    return year, table


def cbp_establishments(
    content: bytes, counties: set[str], naics: tuple[str, ...]
) -> dict[str, dict[str, int]]:
    """Business counts from County Business Patterns, as {industry: {county: count}}."""
    out: dict[str, dict[str, int]] = {code: {} for code in naics}
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        name = next(n for n in archive.namelist() if n.endswith(".txt"))
        with archive.open(name) as raw:
            for row in csv.DictReader(io.TextIOWrapper(raw, "latin-1")):
                county = row["fipstate"] + row["fipscty"]
                if row["naics"] in out and county in counties:
                    out[row["naics"]][county] = int(row["est"])
    return out


def normals_rows(content: bytes) -> list[dict[str, str]]:
    """NOAA pads numbers with spaces, so strip every cell."""
    rows = csv.DictReader(io.StringIO(content.decode()))
    return [{k: (v or "").strip() for k, v in row.items()} for row in rows]


def fetch_cex(year: int = config.CEX_YEAR) -> dict:
    """Household spending from the BLS API, which allows 25 series per keyless request."""
    ids = [config.cex_series(i, s) for i in config.CEX_ITEMS for s in config.CEX_SIZES]
    values: dict[str, float] = {}
    for start in range(0, len(ids), 25):
        body = {"seriesid": ids[start : start + 25], "startyear": str(year), "endyear": str(year)}
        if key := os.environ.get("BLS_API_KEY"):
            body["registrationkey"] = key
        reply = json.loads(_request(config.BLS_URL, body))
        if reply["status"] != "REQUEST_SUCCEEDED":
            raise RuntimeError(f"BLS API: {reply['message']}")
        for series in reply["Results"]["series"]:
            for point in series["data"]:
                if point["year"] == str(year):
                    values[series["seriesID"]] = float(point["value"])
    missing = sorted(set(ids) - set(values))
    if missing:
        raise RuntimeError(f"BLS API returned no {year} value for {missing}")
    return {"sourceId": "bls-cex-2025", "year": year, "read": date.today().isoformat(), "values": values}
