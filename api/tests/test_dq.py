"""Data-quality results: full checklist, spec severities, every mess case surfaces."""
from __future__ import annotations

import json

from app.pipeline.registry import client_platform_pairs
from tests.conftest import dq_row

SPEC_SEVERITY = {
    "not_null": "error", "unique_natural_key": "warn", "non_negative_spend": "warn",
    "range_ctr_clicks": "error", "outlier_robust_z": "info", "currency_consistency": "error",
    "date_continuity": "warn", "timezone_shift": "warn", "row_count_reconciliation": "error",
    "platform_vs_orders": "info", "freshness": "info",
    # extensions (see dq.py docstring)
    "parse_normalizations": "info", "campaign_name_hygiene": "info",
}


def test_dq_results_columns(con):
    cols = [r[0] for r in con.execute("DESCRIBE dq_results").fetchall()]
    assert cols == ["run_id", "check_name", "severity", "table_name", "client_id", "platform",
                    "failed_rows", "details_json", "checked_at"]


def test_full_checklist_including_passing_checks(con):
    rows = con.execute("SELECT check_name, severity, client_id, platform, failed_rows "
                       "FROM dq_results").fetchall()
    assert {r[0]: r[1] for r in rows} == SPEC_SEVERITY
    per_scope = {(c, p) for name, _, c, p, _ in rows if name == "not_null"}
    assert per_scope == set(client_platform_pairs())
    assert len(rows) == 12 * len(client_platform_pairs()) + 3
    assert sum(1 for r in rows if r[4] == 0) > 60  # passing checks are stored too
    assert len({r for r in con.execute("SELECT DISTINCT run_id FROM dq_results").fetchall()}) \
        == 1


def test_clean_checks_pass(con):
    for check in ("range_ctr_clicks", "row_count_reconciliation", "freshness"):
        failed = con.execute("SELECT SUM(failed_rows) FROM dq_results WHERE check_name = ?",
                             [check]).fetchone()[0]
        assert failed == 0, check


def test_every_mess_case_surfaces_in_dq_results(con):
    expectations = [
        ("unique_natural_key", "lumen", "meta"),        # 1 duplicates
        ("parse_normalizations", "chaipoint", "meta"),  # 2 UI export / ₹ / Total row
        ("parse_normalizations", "kora", "google"),     # 3 decimal comma
        ("parse_normalizations", "kora", "tiktok"),     # 4 DD/MM/YYYY
        ("not_null", "northwind", "google"),            # 5a null spend
        ("non_negative_spend", "lumen", "meta"),        # 5b negative spend
        ("date_continuity", "northwind", "meta"),       # 6 missing days
        ("currency_consistency", "kora", "meta"),       # 7 wrong currency
        ("campaign_name_hygiene", "lumen", "meta"),     # 8 whitespace / rename / emoji
        ("timezone_shift", "lumen", "tiktok"),          # 9 UTC-stamped day
    ]
    for check, client, platform in expectations:
        assert dq_row(con, check, client, platform)["failed_rows"] > 0, (check, client)
    notable = {
        ("chaipoint", "meta"): {"summary_row_removed", "currency_symbols_stripped"},
        ("kora", "google"): {"decimal_comma", "delimiter_semicolon"},
        ("kora", "tiktok"): {"dmy_dates"},
        ("lumen", "tiktok"): {"utc_timestamps_shifted_to_account_tz"},
    }
    for (client, platform), expected in notable.items():
        files = dq_row(con, "parse_normalizations", client, platform)["details"]["files"]
        found = set().union(*(set(f["notable"]) for f in files))
        assert expected <= found, (client, platform, found)


def test_platform_vs_orders_series_for_charting(con):
    for client in ("lumen", "kora", "chaipoint"):
        d = dq_row(con, "platform_vs_orders", client, None)["details"]
        assert len(d["daily"]) == 90
        assert set(d["daily"][0]) == {"date", "claimed", "actual", "ratio"}
        assert set(d["weekly"][0]) == {"week_start", "claimed", "actual", "ratio"}
        assert 1.3 <= d["overall_ratio"] <= 1.5
    # tracking breaks (A1 pixel, A4 outage) show up as ratio collapses while orders hold
    lumen = dq_row(con, "platform_vs_orders", "lumen", None)
    assert lumen["details"]["flagged_days"] == ["2026-11-30", "2026-12-01", "2026-12-02",
                                                "2026-12-03"]
    chai = dq_row(con, "platform_vs_orders", "chaipoint", None)
    assert "2026-11-05" in chai["details"]["flagged_days"]
    assert con.execute("SELECT COUNT(*) FROM dq_results WHERE check_name='platform_vs_orders' "
                       "AND platform IS NOT NULL").fetchone()[0] == 0


def test_outlier_check_catches_spend_spike(con):
    d = dq_row(con, "outlier_robust_z", "northwind", "google")["details"]
    assert {"2026-10-14", "2026-10-15"} <= set(d["flagged_days"])


def test_details_json_is_valid_json(con):
    for (details,) in con.execute("SELECT details_json FROM dq_results").fetchall():
        assert isinstance(json.loads(details), dict)
