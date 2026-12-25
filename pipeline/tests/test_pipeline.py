import copy
import io
import json
import zipfile

import pytest

from citydna_pipeline import extract, transform
from citydna_pipeline.config import OUT, REPO, CityConfig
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
    city = CityConfig("x", "X", "AZ", "01", "1", "A")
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
