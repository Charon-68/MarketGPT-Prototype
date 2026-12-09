"""Semantic layer: date presets, ratio-of-sums, compare periods, facts."""
from datetime import date

import duckdb
import pytest

from app.metrics.semantic import (
    DateRange,
    MetricQuery,
    compile_query,
    previous_period,
    resolve_dates,
    run_query,
)

END = date(2026, 12, 6)  # Sunday


@pytest.fixture
def con():
    c = duckdb.connect()
    c.execute(
        """CREATE TABLE fct_ad_daily (date DATE, client_id VARCHAR, platform VARCHAR,
        campaign_id VARCHAR, campaign_name VARCHAR, channel_type VARCHAR, spend DOUBLE,
        impressions BIGINT, clicks BIGINT, conversions DOUBLE, conversion_value DOUBLE)"""
    )
    # Two days that make average-of-ratios differ from ratio-of-sums.
    rows = [
        ("2026-12-05", "lumen", "meta", "c1", "A", "SOCIAL", 100.0, 1000, 10, 1.0, 400.0),
        ("2026-12-06", "lumen", "meta", "c1", "A", "SOCIAL", 900.0, 100000, 90, 9.0, 1800.0),
        ("2026-12-06", "lumen", "google", "g1", "B", "SEARCH", 500.0, 5000, 250, 10.0, 2500.0),
        ("2026-11-28", "lumen", "meta", "c1", "A", "SOCIAL", 500.0, 10000, 50, 5.0, 1000.0),
        ("2026-12-06", "kora", "meta", "k1", "K", "SOCIAL", 999.0, 999, 9, 9.0, 9.0),
    ]
    c.executemany("INSERT INTO fct_ad_daily VALUES (?,?,?,?,?,?,?,?,?,?,?)", rows)
    yield c
    c.close()


def test_presets():
    assert resolve_dates("last_week", today=END) == (date(2026, 11, 30), date(2026, 12, 6))
    assert resolve_dates("last_7d", today=END) == (date(2026, 11, 30), date(2026, 12, 6))
    # mid-week "today" -> last complete Mon-Sun
    assert resolve_dates("last_week", today=date(2026, 12, 3)) == (date(2026, 11, 23), date(2026, 11, 29))
    assert resolve_dates("this_month", today=END) == (date(2026, 12, 1), END)
    assert resolve_dates("last_month", today=END) == (date(2026, 11, 1), date(2026, 11, 30))
    assert resolve_dates("last_30d", today=END)[0] == date(2026, 11, 7)
    assert previous_period(date(2026, 11, 30), date(2026, 12, 6)) == (date(2026, 11, 23), date(2026, 11, 29))
    with pytest.raises(ValueError):
        resolve_dates("custom")


def test_ratio_of_sums(con):
    q = MetricQuery(metrics=["ctr", "roas"], client_id="lumen", platforms=["meta"],
                    date_range=DateRange(preset="custom", start=date(2026, 12, 5), end=END))
    res = run_query(con, q)
    ctr, roas = res["rows"][0]
    assert ctr == pytest.approx(100 / 101000)  # not mean(10/1000, 90/100000)
    assert roas == pytest.approx(2200 / 1000)


def test_client_scoping_and_platform_filter(con):
    q = MetricQuery(metrics=["spend"], client_id="kora", date_range=DateRange(preset="last_7d"))
    assert run_query(con, q)["rows"][0][0] == 999.0
    q = MetricQuery(metrics=["spend"], dimensions=["platform"], client_id="lumen",
                    date_range=DateRange(preset="last_7d"))
    res = run_query(con, q)
    assert res["rows"] == [["meta", 1000.0], ["google", 500.0]]


def test_compare_previous_period_and_facts(con):
    q = MetricQuery(metrics=["spend", "roas"], client_id="lumen", platforms=["meta"],
                    date_range=DateRange(preset="last_7d"), compare_to="previous_period")
    res = run_query(con, q, fact_prefix="t1")
    rec = dict(zip(res["columns"], res["rows"][0]))
    assert rec["spend"] == 1000.0 and rec["spend__prev"] == 500.0
    assert rec["roas__prev"] == pytest.approx(2.0)
    facts = {f["id"]: f["value"] for f in res["facts"]}
    assert facts["t1.spend"] == 1000.0
    assert facts["t1.spend.prev"] == 500.0
    assert facts["t1.spend.delta_pct"] == pytest.approx(1.0)
    assert res["compare_range"] == {"start": "2026-11-23", "end": "2026-11-29"}


def test_dimension_fact_ids(con):
    q = MetricQuery(metrics=["spend"], dimensions=["platform"], client_id="lumen",
                    date_range=DateRange(preset="last_7d"))
    ids = [f["id"] for f in run_query(con, q)["facts"]]
    assert ids == ["spend.platform=meta", "spend.platform=google"]


def test_time_dimension_ignores_compare(con):
    q = MetricQuery(metrics=["spend"], dimensions=["date"], client_id="lumen",
                    date_range=DateRange(preset="last_7d"), compare_to="previous_period")
    cq = compile_query(q)
    assert cq.compare is None and cq.notes
    assert "ORDER BY date ASC" in cq.sql


@pytest.mark.parametrize("bad", [
    {"metrics": ["profit"]},
    {"metrics": ["spend"], "dimensions": ["ad_id"]},
    {"metrics": ["spend"], "platforms": ["snapchat"]},
    {"metrics": ["spend"], "client_id": "x'; DROP TABLE t; --"},
    {"metrics": ["spend"], "order_by": "ctr"},
])
def test_rejects_unknown_inputs(bad):
    with pytest.raises(ValueError):
        MetricQuery(**{"client_id": "lumen", **bad})


def test_facts_are_cut_at_whole_rows_and_announced(con):
    """Regression: a 120-fact cap once dropped the facts of the last (worst-ROAS) campaigns
    mid-table with no notice, so the model guessed their fact ids and got flagged."""
    q = MetricQuery(metrics=["spend", "roas"], dimensions=["platform"], client_id="lumen",
                    date_range=DateRange(preset="last_7d"), compare_to="previous_period")
    full = run_query(con, q)
    assert len(full["rows"]) == 2 and len(full["facts"]) == 2 * 2 * 3
    assert not any("Facts cover only" in n for n in full["notes"])

    cut = run_query(con, q, max_facts=7)  # room for one whole row (6 facts), not a partial second
    assert {f["id"].split(".")[1] for f in cut["facts"]} == {"platform=meta"}
    assert len(cut["facts"]) == 6 and len(cut["rows"]) == 2
    assert any("Facts cover only the first 1 of 2 rows" in n for n in cut["notes"])
