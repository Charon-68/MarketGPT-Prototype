"""Build: idempotent, deterministic, ratio-of-sums sanity (ADR-005)."""
from __future__ import annotations

import duckdb
import pandas as pd
from pandas.testing import assert_frame_equal

from app.pipeline.build import build

TABLES = ["fct_ad_daily", "dim_client", "dim_campaign", "dim_fx_daily", "dim_budget_plan",
          "fct_orders", "dq_results", "etl_file_stats", "etl_rejected_rows", "etl_deduped_rows"]
VOLATILE = {"ingested_at", "checked_at", "built_at"}


def _snapshot(db_path) -> dict[str, pd.DataFrame]:
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        out = {}
        for t in TABLES:
            df = con.execute(f"SELECT * FROM {t}").df()
            out[t] = df.drop(columns=[c for c in df.columns if c in VOLATILE])
        return out
    finally:
        con.close()


def test_rebuild_is_deterministic_and_idempotent(built, tmp_path):
    _, first = built
    other = build(tmp_path, verbose=False)
    a, b = _snapshot(first.db_path), _snapshot(other.db_path)
    for t in TABLES:
        assert_frame_equal(a[t], b[t], obj=t)
    assert first.run_id == other.run_id
    # rebuilding in place (same dir) recreates the db rather than appending
    again = build(tmp_path, verbose=False)
    assert again.row_counts == other.row_counts
    assert again.seconds < 30


def test_expected_tables_exist(built):
    _, summary = built
    for t in [*TABLES, "etl_runs"]:
        assert summary.row_counts[t] > 0, t


def test_ratio_metrics_are_ratio_of_sums_not_mean_of_row_ratios(con):
    """CTR across Lumen's Google campaigns: brand search (~8%) and PMax (~1.5%) rows must be
    weighted by impressions. Averaging per-row ratios treats them equally and overstates CTR."""
    q = """SELECT SUM(clicks)::DOUBLE / NULLIF(SUM(impressions), 0) AS ratio_of_sums,
                  AVG(clicks::DOUBLE / NULLIF(impressions, 0)) AS mean_of_ratios
           FROM fct_ad_daily WHERE client_id = 'lumen' AND platform = 'google'"""
    ratio_of_sums, mean_of_ratios = con.execute(q).fetchone()
    df = con.execute("SELECT clicks, impressions FROM fct_ad_daily "
                     "WHERE client_id = 'lumen' AND platform = 'google'").df()
    assert abs(ratio_of_sums - df.clicks.sum() / df.impressions.sum()) < 1e-12
    assert mean_of_ratios > 1.5 * ratio_of_sums

    roas = con.execute("SELECT SUM(conversion_value) / NULLIF(SUM(spend), 0) FROM fct_ad_daily "
                       "WHERE client_id = 'lumen'").fetchone()[0]
    df = con.execute("SELECT spend, conversion_value FROM fct_ad_daily "
                     "WHERE client_id = 'lumen'").df()
    assert abs(roas - df.conversion_value.sum() / df.spend.sum()) < 1e-9


def test_ctr_and_cpa_ratio_of_sums_by_platform(con):
    rows = con.execute("""
        SELECT platform, SUM(clicks)::DOUBLE / SUM(impressions) AS ctr,
               SUM(spend) / NULLIF(SUM(conversions), 0) AS cpa
        FROM fct_ad_daily WHERE client_id = 'kora' GROUP BY platform""").fetchall()
    for platform, ctr, cpa in rows:
        assert 0 < ctr < 0.1, platform
        assert 5 < cpa < 100, platform
