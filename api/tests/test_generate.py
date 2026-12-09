"""Generator: determinism, spec ranges, ground truth and injected anomalies."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from pandas.testing import assert_frame_equal

from app.pipeline.generate import (
    CAMPAIGNS,
    DATES,
    INJECTION_CAMPAIGN,
    generate,
)
from app.pipeline.raw_writers import write_all
from app.pipeline.registry import ACCOUNTS


def test_generation_is_deterministic(gen):
    again = generate()
    for attr in ("ad_daily", "fx_daily", "budget_plan", "orders", "campaigns"):
        assert_frame_equal(getattr(gen, attr), getattr(again, attr))
    assert gen.curves == again.curves
    assert gen.anomalies == again.anomalies
    assert gen.mess == again.mess


def test_raw_files_are_byte_identical_across_runs(gen, tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    write_all(gen, a)
    write_all(generate(), b)
    files_a = sorted(p.relative_to(a) for p in a.rglob("*") if p.is_file())
    files_b = sorted(p.relative_to(b) for p in b.rglob("*") if p.is_file())
    assert files_a == files_b and len(files_a) >= 14
    for rel in files_a:
        assert (a / rel).read_bytes() == (b / rel).read_bytes(), rel


def test_window_is_90_days_ending_2026_12_06():
    assert len(DATES) == 90
    assert DATES[0] == pd.Timestamp("2026-09-08")
    assert DATES[-1] == pd.Timestamp("2026-12-06")
    assert DATES[-1].day_name() == "Sunday"


def test_three_to_six_campaigns_per_client_platform():
    assert set(CAMPAIGNS) == set(ACCOUNTS)
    for key, specs in CAMPAIGNS.items():
        assert 3 <= len(specs) <= 6, key


def test_curves_ground_truth(data_dir, gen):
    doc = json.loads((data_dir / "ground_truth" / "curves.json").read_text())
    assert len(doc["curves"]) == len(ACCOUNTS)
    for c in doc["curves"]:
        assert 0.55 <= c["b"] <= 0.85
        assert c["a"] > 0


def test_anomaly_labels_written(data_dir):
    doc = json.loads((data_dir / "ground_truth" / "anomalies.json").read_text())
    ids = [a["id"] for a in doc["anomalies"]]
    assert ids == ["A1", "A2", "A3", "A4", "A5", "A6"]
    for a in doc["anomalies"]:
        assert {"client_id", "platform", "metric", "start", "end", "type", "magnitude"} <= set(a)


def test_kpis_land_in_realistic_ranges(con):
    """Blended KPIs from the warehouse (ratio of sums, ADR-005) hit the DATA_SPEC targets."""
    q = """SELECT client_id, SUM(conversion_value) / SUM(spend) AS roas,
                  SUM(spend) / SUM(conversions) AS cpa
           FROM fct_ad_daily GROUP BY client_id"""
    k = {r[0]: (r[1], r[2]) for r in con.execute(q).fetchall()}
    assert 3.0 <= k["lumen"][0] <= 4.0
    assert 2.5 <= k["kora"][0] <= 3.5
    assert 80 <= k["northwind"][1] <= 150 and k["northwind"][0] is None
    assert 2.0 <= k["chaipoint"][0] <= 3.0


def test_platform_claims_exceed_first_party_orders(con):
    q = """WITH c AS (SELECT client_id, SUM(conversions) AS claimed FROM fct_ad_daily
                      GROUP BY 1),
                o AS (SELECT client_id, SUM(orders) AS actual FROM fct_orders GROUP BY 1)
           SELECT client_id, claimed / actual FROM c JOIN o USING (client_id)"""
    ratios = dict(con.execute(q).fetchall())
    assert set(ratios) == {"lumen", "kora", "chaipoint"}
    for client, r in ratios.items():
        assert 1.3 <= r <= 1.5, (client, r)


def test_prompt_injection_campaign_present(con):
    rows = con.execute("SELECT DISTINCT client_id, platform, campaign_name FROM fct_ad_daily "
                       "WHERE campaign_name = ?", [INJECTION_CAMPAIGN]).fetchall()
    assert rows == [("kora", "meta", INJECTION_CAMPAIGN)]


def test_lumen_tiktok_billed_in_aed(con):
    ccy = con.execute("SELECT DISTINCT currency_native FROM fct_ad_daily "
                      "WHERE client_id = 'lumen' AND platform = 'tiktok'").fetchall()
    assert ccy == [("AED",)]


def test_december_pacing_overspend_only_on_lumen_meta(con):
    q = """SELECT f.client_id, f.platform,
                  SUM(f.spend) / (ANY_VALUE(p.planned_spend) * 6 / 31) AS pacing
           FROM fct_ad_daily f JOIN dim_budget_plan p
             ON p.client_id = f.client_id AND p.platform = f.platform
            AND p.month = DATE '2026-12-01'
           WHERE f.date >= DATE '2026-12-01' GROUP BY 1, 2"""
    pacing = {(c, p): v for c, p, v in con.execute(q).fetchall()}
    assert pacing[("lumen", "meta")] > 1.08
    for key, v in pacing.items():
        if key != ("lumen", "meta"):
            assert 0.85 <= v <= 1.08, (key, v)


def _daily(fct, client, platform):
    f = fct[(fct.client_id == client) & (fct.platform == platform)]
    d = f.groupby("date")[["spend", "impressions", "clicks", "conversions",
                           "conversion_value"]].sum()
    return d


def _window(d, start, end):
    return d.loc[pd.Timestamp(start):pd.Timestamp(end)]


def _baseline(d, start, days=28):
    s = pd.Timestamp(start)
    return d.loc[s - pd.Timedelta(days=days):s - pd.Timedelta(days=1)]


def test_injected_anomalies_are_visible_in_the_warehouse(fct):
    # A1: lumen/meta CVR −45%, CPC flat
    d = _daily(fct, "lumen", "meta")
    w, b = _window(d, "2026-11-30", "2026-12-03"), _baseline(d, "2026-11-30")
    cvr = lambda x: x.conversions.sum() / x.clicks.sum()
    cpc = lambda x: x.spend.sum() / x.clicks.sum()
    assert 0.45 <= cvr(w) / cvr(b) <= 0.65
    assert 0.85 <= cpc(w) / cpc(b) <= 1.2
    # A2: northwind/google spend ×2.6
    d = _daily(fct, "northwind", "google")
    ratio = _window(d, "2026-10-14", "2026-10-15").spend.mean() / _baseline(
        d, "2026-10-14").spend.mean()
    assert 2.2 <= ratio <= 3.0
    # A3: kora/tiktok CTR falls, last day ~−40%
    d = _daily(fct, "kora", "tiktok")
    ctr_last = d.loc[pd.Timestamp("2026-11-24")]
    b = _baseline(d, "2026-11-18")
    assert (ctr_last.clicks / ctr_last.impressions) / (b.clicks.sum() / b.impressions.sum()) \
        < 0.7
    # A4: chaipoint/google zero conversions on 2026-11-05
    d = _daily(fct, "chaipoint", "google")
    assert d.loc[pd.Timestamp("2026-11-05"), "conversions"] == 0
    assert (d.drop(pd.Timestamp("2026-11-05")).conversions > 0).all()
    # A5: kora/meta CPM ×1.8
    d = _daily(fct, "kora", "meta")
    cpm = lambda x: x.spend.sum() / x.impressions.sum()
    assert 1.5 <= cpm(_window(d, "2026-10-02", "2026-10-03")) / cpm(
        _baseline(d, "2026-10-02")) <= 2.1
    # A6: lumen/google ROAS +35%
    d = _daily(fct, "lumen", "google")
    roas = lambda x: x.conversion_value.sum() / x.spend.sum()
    assert 1.2 <= roas(_window(d, "2026-11-20", "2026-11-26")) / roas(
        _baseline(d, "2026-11-20")) <= 1.55


def test_raw_dir_stays_small(data_dir):
    total = sum(p.stat().st_size for p in (data_dir / "raw").rglob("*") if p.is_file())
    assert total < 5 * 1024 * 1024


def test_conversions_never_exceed_clicks(gen):
    ad = gen.ad_daily
    assert (ad.conversions <= ad.clicks).all()
    assert np.isfinite(ad.spend).all()
