"""Travel times between neighborhoods, by road and by public transit.

Both are shortest-path problems on a graph whose edges are minutes. Times are
worked out once here, so the browser only looks them up.
"""

import csv
import io
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as pa_csv
import pyarrow.dataset as ds
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from .geography import bbox_filter, local_miles, overture

UNREACHABLE = 255  # stored in one byte; anything over MAX_MINUTES counts as this
MAX_MINUTES = 120

WALK_MPH = 3.0
DETOUR = 1.25  # streets are not straight lines
WALK_MINUTES_PER_MILE = 60 / WALK_MPH * DETOUR

# Miles per hour used where OpenStreetMap has no posted limit.
DEFAULT_MPH = {
    "motorway": 60, "trunk": 50, "primary": 35, "secondary": 30, "tertiary": 30,
    "unclassified": 25, "residential": 25, "living_street": 15,
}  # fmt: skip
# Share of the posted limit actually achieved without congestion, allowing for
# signals and turns on city streets. An assumption, not a measurement.
FLOW = defaultdict(lambda: 0.6, motorway=1.0, trunk=0.85)
PARKING_MINUTES = 4  # getting to the car and parking it

RUSH = (7 * 3600, 9 * 3600)  # weekday trips leaving a stop between 7 and 9 am
MAX_WALK_TO_STOP = 0.75  # miles
MAX_TRANSFER_WALK = 0.2
MAX_WAIT = 10  # riders on infrequent lines time their arrival


@dataclass
class Graph:
    """Directed edges in minutes. Points are in local miles from city hall."""

    size: int
    tail: np.ndarray
    head: np.ndarray
    minutes: np.ndarray

    def minutes_to(self, targets: np.ndarray, sources: np.ndarray, extra: float = 0) -> np.ndarray:
        """Matrix [target, source]: minutes from each source to each target."""
        order = np.lexsort((self.minutes, self.head, self.tail))
        tail, head, cost = self.tail[order], self.head[order], self.minutes[order]
        first = np.ones(len(tail), bool)  # keep only the fastest of parallel edges
        first[1:] = (tail[1:] != tail[:-1]) | (head[1:] != head[:-1])
        # Edges are reversed, so one search per workplace reaches every home.
        cost = np.maximum(cost[first], 1e-6)
        matrix = coo_matrix((cost, (head[first], tail[first])), shape=(self.size, self.size)).tocsr()
        rows = []
        for start in range(0, len(targets), 100):
            found = dijkstra(matrix, indices=targets[start : start + 100], limit=MAX_MINUTES)
            rows.append(found[:, sources].astype(np.float32))
        return np.vstack(rows) + extra


def to_bytes(minutes: np.ndarray) -> np.ndarray:
    whole = np.where(minutes <= MAX_MINUTES, np.round(minutes), UNREACHABLE)
    return whole.astype(np.uint8)


def road_graph(
    box: tuple[float, float, float, float], center: tuple[float, float]
) -> tuple[Graph, np.ndarray, list]:
    """Road network from Overture. Returns the graph, node positions and highway lines."""
    _, segments = overture("transportation", "segment")
    f = ds.field
    table = segments.to_table(
        columns=["class", "connectors", "speed_limits", "access_restrictions", "geometry"],
        filter=bbox_filter(*box) & (f("subtype") == "road") & f("class").isin(list(DEFAULT_MPH)),
    )
    shapes = shapely.transform(shapely.from_wkb(table["geometry"].to_numpy()), local_miles(*center))
    lengths = shapely.length(shapes)
    index: dict[str, int] = {}
    points: list[tuple[int, float]] = []  # (segment, position along it) for each node
    tail, head, minutes = [], [], []
    highways = []
    columns = [table[c].to_pylist() for c in ("class", "connectors", "speed_limits", "access_restrictions")]
    for i, (kind, connectors, limits, access) in enumerate(zip(*columns, strict=True)):
        mph = DEFAULT_MPH[kind]
        for rule in limits or []:
            top = rule["max_speed"]
            if top and not rule["when"]:
                mph = top["value"] * (0.621 if top["unit"] == "km/h" else 1)
                break
        denied = {
            (r["when"] or {}).get("heading") for r in access or []
            if r["access_type"] == "denied" and not (r["when"] or {}).get("mode")
        }  # fmt: skip
        if None in denied and any(
            r["access_type"] == "denied" and not r["when"] and not r["between"] for r in access or []
        ):
            continue  # closed to everyone
        pace = 60 / max(5, mph * FLOW[kind])
        stops = sorted(connectors or [], key=lambda c: c["at"])
        nodes = []
        for c in stops:
            node = index.setdefault(c["connector_id"], len(index))
            if node == len(points):
                points.append((i, c["at"]))
            nodes.append(node)
        for a, b, na, nb in zip(stops, stops[1:], nodes, nodes[1:], strict=False):
            cost = (b["at"] - a["at"]) * lengths[i] * pace
            if "forward" not in denied:
                tail.append(na), head.append(nb), minutes.append(cost)
            if "backward" not in denied:
                tail.append(nb), head.append(na), minutes.append(cost)
        if kind == "motorway":
            highways.append(shapes[i])
    where = np.array(points)
    located = shapely.line_interpolate_point(shapes[where[:, 0].astype(int)], where[:, 1], normalized=True)
    graph = Graph(len(index), np.array(tail), np.array(head), np.array(minutes))
    return graph, shapely.get_coordinates(located), highways


def drive_minutes(graph: Graph, positions: np.ndarray, homes: np.ndarray, traffic: float) -> np.ndarray:
    """Rush-hour minutes [workplace, home]: free-flow time, stretched by the metro's traffic index."""
    # Snap to roads that connect both ways to the main network, not a stub or ramp.
    links = coo_matrix((np.ones(len(graph.tail)), (graph.tail, graph.head)), shape=(graph.size, graph.size))
    _, part = connected_components(links, directed=True, connection="strong")
    main = np.flatnonzero(part == np.bincount(part).argmax())
    _, nearest = cKDTree(positions[main]).query(homes)
    nodes = main[nearest]
    return graph.minutes_to(nodes, nodes) * traffic + PARKING_MINUTES


# ---- Transit ---------------------------------------------------------------


def _rows(archive: zipfile.ZipFile, name: str) -> list[dict[str, str]]:
    if name not in archive.namelist():
        return []
    with archive.open(name) as raw:
        return list(csv.DictReader(io.TextIOWrapper(raw, "utf-8-sig"), skipinitialspace=True))


def busiest_wednesday(archive: zipfile.ZipFile, trips: list[dict[str, str]]) -> tuple[date, set[str]]:
    """An ordinary weekday: the Wednesday in the feed with the most trips."""
    per_service = Counter(t["service_id"] for t in trips)
    active: dict[date, set[str]] = defaultdict(set)

    def parse(text: str) -> date:
        return date(int(text[:4]), int(text[4:6]), int(text[6:8]))

    for row in _rows(archive, "calendar.txt"):
        if row["wednesday"].strip() == "1":
            day, end = parse(row["start_date"]), parse(row["end_date"])
            day += timedelta(days=(2 - day.weekday()) % 7)
            while day <= end:
                active[day].add(row["service_id"])
                day += timedelta(days=7)
    for row in _rows(archive, "calendar_dates.txt"):
        day = parse(row["date"])
        if day.weekday() == 2:
            (active[day].add if row["exception_type"].strip() == "1" else active[day].discard)(
                row["service_id"]
            )
    # Schedules often repeat for months. The earliest is the closest to what was published.
    best = max(active, key=lambda d: (sum(per_service[s] for s in active[d]), -d.toordinal()))
    return best, active[best]


def _parse_time(text: str) -> float:
    parts = text.strip().split(":")
    return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2]) if len(parts) == 3 else np.nan


def _seconds(column: pa.ChunkedArray) -> np.ndarray:
    """Seconds after midnight. Times repeat a lot, so each distinct one is parsed once."""
    encoded = pc.fill_null(column, "").combine_chunks().dictionary_encode()
    values = np.array([_parse_time(t) for t in encoded.dictionary.to_pylist()])
    return values[encoded.indices.to_numpy()]


def read_feed(content: bytes, prefix: str) -> tuple[dict, dict, dict, date]:
    """One agency's rush hour as rides between consecutive stops.

    Returns stop positions, seconds for each (line, stop, next stop), rush-hour
    departures for each (line, stop), and the day sampled.
    """
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        stops = {
            prefix + s["stop_id"]: (float(s["stop_lat"]), float(s["stop_lon"]))
            for s in _rows(archive, "stops.txt") if s.get("stop_lat", "").strip()
        }  # fmt: skip
        trips = _rows(archive, "trips.txt")
        day, services = busiest_wednesday(archive, trips)
        line = {
            t["trip_id"]: f"{prefix}{t['route_id']}/{t.get('direction_id') or t.get('trip_headsign', '')}"
            for t in trips if t["service_id"] in services
        }  # fmt: skip
        # A trip listed in frequencies.txt repeats: count each repeat as a departure.
        repeats: dict[str, float] = defaultdict(float)
        for row in _rows(archive, "frequencies.txt"):
            start, end = _parse_time(row["start_time"]), _parse_time(row["end_time"])
            overlap = min(end, RUSH[1]) - max(start, RUSH[0])
            if overlap > 0:
                repeats[row["trip_id"]] += overlap / float(row["headway_secs"])
        names = ["trip_id", "stop_id", "stop_sequence", "arrival_time", "departure_time"]
        with archive.open("stop_times.txt") as raw:
            # Some agencies put spaces after the commas, in the header and the values.
            header = raw.readline().decode("utf-8-sig")
            table = pa_csv.read_csv(
                raw,
                read_options=pa_csv.ReadOptions(column_names=[c.strip(' "\r\n') for c in header.split(",")]),
                parse_options=pa_csv.ParseOptions(ignore_empty_lines=True),
                convert_options=pa_csv.ConvertOptions(
                    include_columns=names, column_types=dict.fromkeys(names, "string")
                ),
            )
    if " " in header:
        table = pa.table({n: pc.utf8_trim_whitespace(table[n]) for n in names})
    table = table.filter(pc.is_in(table["trip_id"], pa.array(list(line))))
    arrive, depart = _seconds(table["arrival_time"]), _seconds(table["departure_time"])
    trip, stop = (table[c].to_numpy() for c in ("trip_id", "stop_id"))
    trip_code = table["trip_id"].combine_chunks().dictionary_encode().indices.to_numpy()
    order = pc.cast(pc.utf8_trim_whitespace(table["stop_sequence"]), pa.int32()).to_numpy()
    rank = np.lexsort((order, trip_code))
    trip, stop, arrive, depart = trip[rank], stop[rank], arrive[rank], depart[rank]
    known = ~np.isnan(depart) & ~np.isnan(arrive)
    trip, stop, arrive, depart = trip[known], stop[known], arrive[known], depart[known]

    same = trip[1:] == trip[:-1]
    rides: dict[tuple[str, str, str], list[float]] = defaultdict(list)
    departures: dict[tuple[str, str], float] = defaultdict(float)
    for i in np.flatnonzero(same):
        repeated = repeats.get(trip[i])
        if repeated is None and not RUSH[0] <= depart[i] < RUSH[1]:
            continue
        name, here = line[trip[i]], prefix + stop[i]
        rides[name, here, prefix + stop[i + 1]].append(max(arrive[i + 1] - depart[i], 20))
        departures[name, here] += repeated if repeated is not None else 1
    return stops, {k: float(np.median(v)) for k, v in rides.items()}, dict(departures), day


def transit_minutes(
    feeds: list[tuple[dict, dict, dict, date]], homes: np.ndarray, center: tuple[float, float]
) -> tuple[np.ndarray, np.ndarray]:
    """Door-to-door minutes [workplace, home] and rush-hour stop positions.

    Waiting is half the gap between departures, up to MAX_WAIT. Branches of one
    line share a platform, so their departures are pooled.
    """
    project = local_miles(*center)
    limit = np.abs(homes).max() + 1
    positions: dict[str, tuple[float, float]] = {}
    for stops, *_ in feeds:
        for name, (lat, lon) in stops.items():
            x, y = project([(lon, lat)])[0]
            if abs(x) <= limit and abs(y) <= limit:
                positions[name] = (x, y)
    boarding = [(k, n) for _, _, d, _ in feeds for k, n in d.items() if k[1] in positions and n >= 2]
    served = sorted({stop for (_, stop), _ in boarding} | {
        k[2] for _, rides, _, _ in feeds for k in rides if k[2] in positions
    })  # fmt: skip
    count = len(homes)
    stop_node = {s: count + i for i, s in enumerate(served)}
    places = np.array([positions[s] for s in served])
    tail: list[np.ndarray] = []
    head: list[np.ndarray] = []
    cost: list[np.ndarray] = []

    def connect(a, b, minutes) -> None:
        (
            tail.append(np.asarray(a, int)),
            head.append(np.asarray(b, int)),
            cost.append(np.asarray(minutes, float)),
        )

    stop_tree, home_tree = cKDTree(places), cKDTree(homes)
    near = home_tree.sparse_distance_matrix(stop_tree, MAX_WALK_TO_STOP, output_type="coo_matrix")
    connect(near.row, near.col + count, near.data * WALK_MINUTES_PER_MILE)
    connect(near.col + count, near.row, near.data * WALK_MINUTES_PER_MILE)
    change = stop_tree.query_pairs(MAX_TRANSFER_WALK, output_type="ndarray")
    apart = np.linalg.norm(places[change[:, 0]] - places[change[:, 1]], axis=1) * WALK_MINUTES_PER_MILE + 1
    connect(change[:, 0] + count, change[:, 1] + count, apart)
    connect(change[:, 1] + count, change[:, 0] + count, apart)

    # Riding happens on separate "on board" nodes, so every boarding costs a wait.
    aboard: dict[tuple[str, str], int] = {}

    def on(line: str, stop: str) -> int:
        return aboard.setdefault((line, stop), count + len(served) + len(aboard))

    wait_edges = [
        (stop_node[stop], on(line, stop), min((RUSH[1] - RUSH[0]) / 60 / n / 2, MAX_WAIT))
        for (line, stop), n in boarding
    ]
    ride_edges = [
        (on(line, a), on(line, b), seconds / 60)
        for _, rides, _, _ in feeds for (line, a, b), seconds in rides.items()
        if a in stop_node and b in stop_node
    ]  # fmt: skip
    leave_edges = [(node, stop_node[stop], 0.0) for (_, stop), node in aboard.items()]
    for edges in (wait_edges, ride_edges, leave_edges):
        if edges:
            connect(*zip(*edges, strict=True))
    graph = Graph(count + len(served) + len(aboard), *(np.concatenate(x) for x in (tail, head, cost)))
    ids = np.arange(count)
    minutes = graph.minutes_to(ids, ids)
    apart = np.linalg.norm(homes[:, None] - homes[None], axis=2) * WALK_MINUTES_PER_MILE
    return np.minimum(minutes, apart), places
