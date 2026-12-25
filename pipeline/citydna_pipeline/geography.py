"""Shapes: the national map outline, and how much open land is near each city."""

import io
import math
import os
import zipfile
from datetime import date

import pyarrow.compute as pc
import pyarrow.dataset as ds
import shapefile
import shapely
from pyarrow import fs
from shapely.geometry import Point, shape

from . import config

NOT_ON_MAP = {"AK", "HI", "PR", "GU", "VI", "AS", "MP"}  # left off the map

# Overture land-use classes that mean public green space or protected nature.
# Tribal land is somebody's home, not a park, so it is left out. Marine
# sanctuaries drop out when shapes are clipped to land.
OPEN_LAND = (
    "park", "nature_reserve", "state_park", "national_park", "forest", "wilderness_area",
    "species_management_area", "strict_nature_reserve", "protected", "natural_monument",
)  # fmt: skip
OVERTURE_BUCKET = "overturemaps-us-west-2"
MILES_PER_DEGREE = 69.09


def albers(lon: float, lat: float) -> tuple[float, float]:
    """Albers equal-area conic with the usual contiguous-US parameters, unit sphere."""
    p1, p2, p0, l0 = map(math.radians, (29.5, 45.5, 37.5, -96))
    n = (math.sin(p1) + math.sin(p2)) / 2
    c = math.cos(p1) ** 2 + 2 * n * math.sin(p1)
    rho0 = math.sqrt(c - 2 * n * math.sin(p0)) / n
    rho = math.sqrt(c - 2 * n * math.sin(math.radians(lat))) / n
    theta = n * (math.radians(lon) - l0)
    return rho * math.sin(theta), rho0 - rho * math.cos(theta)


def read_shapes(content: bytes) -> list[tuple[dict, shapely.Geometry]]:
    """Records and shapes from a zipped Census shapefile."""
    archive = zipfile.ZipFile(io.BytesIO(content))
    part = {n.rsplit(".", 1)[-1]: io.BytesIO(archive.read(n)) for n in archive.namelist()}
    reader = shapefile.Reader(shp=part["shp"], shx=part["shx"], dbf=part["dbf"])
    return [(s.record.as_dict(), shape(s.shape.__geo_interface__)) for s in reader.iterShapeRecords()]


def read_states(content: bytes) -> dict[str, shapely.Geometry]:
    return {record["STUSPS"]: outline for record, outline in read_shapes(content)}


def national_map(states: dict[str, shapely.Geometry], width: int = 960, pad: int = 12) -> dict:
    """SVG paths, projected here so the browser needs no map library."""
    projected = {
        k: shapely.transform(g, lambda xy: [albers(x, y) for x, y in xy])
        for k, g in sorted(states.items())
        if k not in NOT_ON_MAP
    }
    x0, y0, x1, y1 = shapely.total_bounds(list(projected.values()))
    scale = (width - 2 * pad) / (x1 - x0)

    def place(x: float, y: float) -> tuple[float, float]:
        return round(float(pad + (x - x0) * scale), 1), round(float(pad + (y1 - y) * scale), 1)

    def path(geometry: shapely.Geometry) -> str:
        rings = [p.exterior for p in shapely.get_parts(geometry)]
        return "".join(
            "M" + "L".join(f"{a},{b}" for a, b in (place(*c) for c in r.coords)) + "Z" for r in rings
        )

    return {
        "width": width,
        "height": round((y1 - y0) * scale + 2 * pad),
        "states": [{"id": k, "path": path(g)} for k, g in projected.items()],
        "cities": {c.id: place(*albers(c.center[1], c.center[0])) for c in config.CITIES},
    }


def local_miles(lat: float, lon: float):
    """Flat projection in miles around a point; under 0.5% off at this radius."""
    kx = MILES_PER_DEGREE * math.cos(math.radians(lat))
    return lambda xy: [((x - lon) * kx, (y - lat) * MILES_PER_DEGREE) for x, y in xy]


def open_land_share(
    center: tuple[float, float], land: shapely.Geometry, parks: list[shapely.Geometry]
) -> float:
    """Share of the land within the radius that is park or protected."""
    to_miles = local_miles(*center)
    circle = Point(0, 0).buffer(config.OUTDOORS_RADIUS_MILES, 64)
    ground = shapely.intersection(shapely.transform(land, to_miles), circle)
    # Parks nest (a trail inside a state park), so take the union before measuring.
    shapes = [shapely.make_valid(shapely.transform(p, to_miles)) for p in parks]
    green = shapely.union_all([shapely.intersection(s, circle) for s in shapes])
    return shapely.area(shapely.intersection(green, ground)) / shapely.area(ground)


def overture(theme: str, kind: str) -> tuple[str, ds.Dataset]:
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"))
    releases = s3.get_file_info(fs.FileSelector(f"{OVERTURE_BUCKET}/release"))
    latest = max(r.path for r in releases)
    path = f"{latest}/theme={theme}/type={kind}"
    return latest.rsplit("/", 1)[-1], ds.dataset(path, filesystem=s3, format="parquet")


def bbox_filter(west: float, south: float, east: float, north: float) -> pc.Expression:
    f = ds.field
    return (
        (f("bbox", "xmin") < east) & (f("bbox", "xmax") > west)
        & (f("bbox", "ymin") < north) & (f("bbox", "ymax") > south)
    )  # fmt: skip


def fetch_outdoors(states: dict[str, shapely.Geometry]) -> dict:
    release, land_use = overture("base", "land_use")
    shares = {}
    for c in config.CITIES:
        lat, lon = c.center
        dy = config.OUTDOORS_RADIUS_MILES / MILES_PER_DEGREE + 0.01
        dx = dy / math.cos(math.radians(lat))
        box = (lon - dx, lat - dy, lon + dx, lat + dy)
        table = land_use.to_table(
            columns=["geometry"], filter=bbox_filter(*box) & ds.field("class").isin(OPEN_LAND)
        )
        shapes = shapely.from_wkb(table["geometry"].to_numpy())
        parks = [g for g in shapes if g.geom_type in ("Polygon", "MultiPolygon")]
        land = shapely.union_all(
            [shapely.clip_by_rect(g, *box) for g in states.values() if g.intersects(shapely.box(*box))]
        )
        shares[c.id] = round(open_land_share(c.center, land, parks), 4)
        print(f"  {c.id}: {len(parks)} areas, {shares[c.id]:.1%} open land")
    return {
        "sourceId": "overture-land-use", "release": release, "read": date.today().isoformat(),
        "radiusMiles": config.OUTDOORS_RADIUS_MILES, "openLandShare": shares,
    }  # fmt: skip
