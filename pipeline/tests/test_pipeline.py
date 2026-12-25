import copy
import io
import json
import zipfile

import pytest
import shapely

from citydna_pipeline import extract, transform
from citydna_pipeline.config import OUT, REPO, CityConfig
from citydna_pipeline.geography import albers, open_land_share
from citydna_pipeline.transform import MissingValue, build_airports, build_climate
from citydna_pipeline.validate import validate

DATASET = json.loads((OUT / "dataset.json").read_text())
SOURCES = json.loads((REPO / "data" / "sources.json").read_text())


def test_census_codes_for_unavailable_become_missing():
    raw = b"GEO_ID|B1_E001|B1_M001\n1600000US01|42|-555555555\n1600000US02|7|\nother|1|1\n"
    rows = extract.acs_rows(raw, {"1600000US01", "1600000US02"})
    assert rows == {
        "1600000US01": {"B1_E001": 42, "B1_M001": None},
        "1600000US02": {"B1_E001": 7, "B1_M001": None},
    }


def test_price_parities_use_the_latest_year_and_keep_gaps():
    text = (
        "GeoFIPS,GeoName,Region,TableName,LineCode,IndustryClassification,Description,Unit,2024,2025\n"
        ' "38060","Phoenix, AZ", ,MARPP,1,"...","All","Index",99.0,101.5\n'
        ' "38060","Phoenix, AZ", ,MARPP,2,"...","Goods","Index",98.0,(NA)\n'
        '"Note: footnote"\n'
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("MARPP_MSA_2008_2025.csv", text)
    assert extract.rpp_table(buffer.getvalue()) == (2025, {"38060": {1: 101.5, 2: None}})


def test_a_missing_input_stops_the_build():
    city = CityConfig("x", "X", "AZ", "01", "1", "A", ("01001",), "S", (0, 0))
    empty = {t: {} for t in ("b08013", "b08201", "b08301", "b25058", "b25064")}
    with pytest.raises(transform.MissingValue, match="x b08301 E001"):
        transform.build_city(city, empty, {}, {"areas": {}}, {})


def test_committed_dataset_is_valid():
    assert validate(DATASET, SOURCES) == []


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d.update(synthetic=True), "marked synthetic"),
        (lambda d: d["cities"][0]["fairMarketRent"].reverse(), "do not rise"),
        (lambda d: d["cities"][0]["commute"].update(meanOneWayMinutes=600), "commute is 600"),
        (lambda d: d["cities"][1].update(fairMarketRent=[1, 2, 3, 4, 5]), "HUD 2-bedroom"),
        (lambda d: d["provenance"]["priceParity"].update(sourceId="nope"), "unknown source nope"),
    ],
)
def test_validation_catches_bad_data(change, message):
    broken = copy.deepcopy(DATASET)
    change(broken)
    assert any(message in problem for problem in validate(broken, SOURCES))


def test_the_map_puts_north_up_and_west_left():
    seattle, miami = albers(-122.3, 47.6), albers(-80.2, 25.8)
    assert seattle[0] < miami[0]
    assert seattle[1] > miami[1]


def test_open_land_counts_overlaps_once_and_ignores_water():
    center = (40.0, -100.0)
    land = shapely.box(-100, 39, -98, 41)  # everything west of the center is water
    park = shapely.box(-100, 40, -98, 41)  # the northern half of the land
    share = open_land_share(center, land, [park, shapely.box(-99.9, 40.1, -99.8, 40.2)])
    assert share == pytest.approx(0.5, abs=1e-6)
    marine = shapely.box(-102, 39, -100, 41)
    assert open_land_share(center, land, [marine]) == pytest.approx(0, abs=1e-6)


def normals(high="72.0"):
    days = [{"DATE": f"d{i}", "STATION": "S", "DLY-TMAX-NORMAL": high} for i in range(365)]
    year = {"STATION": "S", "NAME": "TEST", "ANN-TMAX-AVGNDS-GRTH090": "10.4",
            "ANN-TMIN-AVGNDS-LSTH032": "5", "ANN-PRCP-AVGNDS-GE001HI": "80"}  # fmt: skip
    months = [
        {"DATE": f"{m:02}", "STATION": "S", "MLY-TMAX-NORMAL": "80", "MLY-TMIN-NORMAL": "30"}
        for m in range(1, 13)
    ]
    return {"annualseasonal": [year], "monthly": months, "daily": [*days, {**days[0], "DATE": "02-29"}]}


def test_climate_ignores_leap_day_and_includes_both_ends_of_the_comfortable_range():
    assert build_climate(normals("60.0"))["comfortableDays"] == 365
    assert build_climate(normals("85.0"))["comfortableDays"] == 365
    assert build_climate(normals("85.1"))["comfortableDays"] == 0
    broken = normals()
    broken["annualseasonal"][0]["ANN-TMAX-AVGNDS-GRTH090"] = ""
    with pytest.raises(MissingValue):
        build_climate(broken)


def test_an_unlisted_gateway_stays_unknown_instead_of_zero():
    row = {"code": "AAA", "boardings": 5, "international": None}
    assert build_airports([row])["internationalPassengers"] is None
    assert build_airports([row, {**row, "international": 3}])["internationalPassengers"] == 3
