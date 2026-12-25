"""Uses small made-up networks and timetables. None of it reaches the app."""

import io
import zipfile
from datetime import date

import numpy as np
import pytest

from citydna_pipeline import network
from citydna_pipeline.areas import check_areas, rent_estimates

METRO = {f"B25031_E{c}": 1000 for c in ("001", "002", "003", "004", "005", "006")}
FAIR = [1100, 1200, 1400, 1800, 2000]


def test_rent_scales_the_metro_figure_by_the_tract():
    tract = {"B25031_E003": 1500, "B25031_M003": 100, "B25031_E001": 900, "B25031_M001": 50}
    rents, codes = rent_estimates(tract, METRO, FAIR)
    assert rents == [990, 1800, 1260, 1620, 1800]
    assert codes == "babbb"


def test_rent_marks_weak_and_missing_figures():
    noisy = {"B25031_E003": 1500, "B25031_M003": 900}
    assert rent_estimates(noisy, METRO, FAIR) == ([None] * 5, "xxxxx")
    assert rent_estimates({"B25031_E001": 3501, "B25031_M001": None}, METRO, FAIR)[1] == "ttttt"
    assert rent_estimates({"B25031_E001": 300, "B25031_M001": 20}, METRO, FAIR)[1] == "lllll"


def test_shortest_path_respects_one_way_roads():
    # 0 -> 1 -> 2 is quick; the only way back from 2 is a slow direct road.
    graph = network.Graph(4, np.array([0, 1, 2, 0]), np.array([1, 2, 0, 2]), np.array([5.0, 5, 30, 20]))
    everyone = np.arange(4)
    minutes = graph.minutes_to(everyone, everyone)  # [to, from]
    assert minutes[2, 0] == 10
    assert minutes[0, 2] == 30
    assert np.isinf(minutes[3, 0])


def test_minutes_fit_in_a_byte():
    assert network.to_bytes(np.array([0.4, 119.6, 120.4, np.inf])).tolist() == [0, 120, 255, 255]


def feed(spaces: bool = False) -> bytes:
    """One line, A to B in 10 minutes, every 15 minutes from 7 to 9 on weekdays."""
    trips = [f"t{i}" for i in range(8)]
    times = []
    for i, trip in enumerate(trips):
        minute = 7 * 60 + i * 15
        for seq, (stop, at) in enumerate((("A", minute), ("B", minute + 10)), 1):
            clock = f"{at // 60:02d}:{at % 60:02d}:00"
            times.append(f"{trip},{clock},{clock},{stop},{seq}")
    files = {
        "stops.txt": ["stop_id,stop_lat,stop_lon", "A,40.0,-90.0", "B,40.1,-90.0"],
        "trips.txt": [
            "route_id,service_id,trip_id,direction_id",
            *(f"r,wk,{t},0" for t in trips),
            "r,sun,s0,0",
        ],
        "calendar.txt": [
            "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
            "wk,1,1,1,1,1,0,0,20260601,20260630",
            "sun,0,0,0,0,0,0,1,20260601,20260630",
        ],
        "stop_times.txt": ["trip_id,arrival_time,departure_time,stop_id,stop_sequence", *times],
    }  # fmt: skip
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        for name, rows in files.items():
            archive.writestr(name, "\n".join(r.replace(",", ", ") if spaces else r for r in rows))
    return out.getvalue()


@pytest.mark.parametrize("spaces", [False, True])
def test_reads_a_timetable(spaces):
    stops, rides, departures, day = network.read_feed(feed(spaces), "x:")
    assert day == date(2026, 6, 3)  # the first of several equally busy Wednesdays
    assert set(stops) == {"x:A", "x:B"}
    assert list(rides.values()) == [600]
    assert list(departures.values()) == [8]


def test_transit_time_is_walk_plus_wait_plus_ride():
    homes = np.array([[0.0, 0.0], [0.0, 0.1 * network.local_miles(40.0, -90.0)([(-90.0, 41.0)])[0][1]]])
    minutes, _ = network.transit_minutes([network.read_feed(feed(), "")], homes, (40.0, -90.0))
    # Both homes stand at a stop. Every 15 minutes means a 7.5 minute wait, then a 10 minute ride.
    assert minutes[1, 0] == pytest.approx(17.5, abs=1.1)
    assert not minutes[0, 1] <= network.MAX_MINUTES  # nothing runs from B back to A


def test_a_broken_build_is_stopped():
    row = {"rent": [1000] * 5, "groceries": 1, "restaurants": 1, "departures": 1}
    rows = [{**row, "id": str(i)} for i in range(120)]
    good = np.full((120, 120), 30, np.uint8)
    assert check_areas(rows, good, good) == []
    lost = np.full((120, 120), network.UNREACHABLE, np.uint8)
    assert check_areas(rows, lost, good) == ["too few drive routes were found"]
    assert "a rent is outside $100 to $20,000" in check_areas(
        [{**rows[0], "rent": [5] * 5}, *rows[1:]], good, good
    )
