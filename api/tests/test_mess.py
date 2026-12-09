"""One test per deliberate mess case (DATA_SPEC §4, ADR-008): detected AND handled."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from app.pipeline.normalize import normalize_file
from tests.conftest import dq_row


def _sub(df, client, platform):
    return df[(df.client_id == client) & (df.platform == platform)]


# 1 ------------------------------------------------------------------------------------------
def test_mess1_duplicate_repull_keeps_latest_pull(vs_truth, con, mess, data_dir):
    m = mess["1_duplicate_repull"]
    rows = _sub(vs_truth, "lumen", "meta")
    rows = rows[rows.date.dt.strftime("%Y-%m-%d").isin(m["dates"])]
    # exactly one row per key survives, and it is the re-pull (final, matured conversions)
    assert not rows.duplicated(["date", "campaign_id"]).any()
    assert (rows.source_file == m["file"]).all()
    assert np.allclose(rows.conversions, rows.t_conversions)
    # the superseded first-pull rows had fewer conversions
    first = normalize_file(data_dir / "raw/meta/lumen_insights.jsonl", data_dir=data_dir).frame
    first = first[first.date.dt.strftime("%Y-%m-%d").isin(m["dates"])]
    assert first.conversions.sum() < rows.conversions.sum()
    dq = dq_row(con, "unique_natural_key", "lumen", "meta")
    assert dq["failed_rows"] == len(rows) == dq["details"]["duplicates_removed"]
    assert dq["details"]["duplicates_remaining"] == 0
    assert dq["details"]["removed_dates"] == m["dates"]


# 2 ------------------------------------------------------------------------------------------
def test_mess2_ui_export_summary_row_and_currency_strings(data_dir, gen, con, mess):
    path = data_dir / mess["2_ui_export_summary_row"]["file"]
    assert path.read_text(encoding="utf-8-sig").splitlines()[-1].split(",")[3] == "Total"
    frame, rejected, stats = normalize_file(path, data_dir=data_dir)
    assert list(rejected.reason) == ["summary_row"]
    assert stats.rows_in == stats.loaded + 1
    assert {"currency_symbols_stripped", "summary_row_removed"} <= set(stats.handled)
    truth = _sub(gen.ad_daily, "chaipoint", "meta")
    assert len(frame) == len(truth)
    assert abs(frame.spend.sum() - truth.spend.sum()) < 0.01  # Total row NOT double counted
    assert frame.impressions.sum() == truth.impressions.sum()
    recon = dq_row(con, "row_count_reconciliation", "chaipoint", "meta")
    assert recon["failed_rows"] == 0
    assert recon["details"]["files"][0]["rejected_reasons"] == {"summary_row": 1}


# 3 ------------------------------------------------------------------------------------------
def test_mess3_european_decimal_commas(data_dir, vs_truth, mess):
    path = data_dir / mess["3_decimal_comma"]["file"]
    header = path.read_text().splitlines()[1]
    assert ";" in header and "," in header  # e.g. "7,41" conversions
    _, _, stats = normalize_file(path, data_dir=data_dir)
    assert {"decimal_comma", "delimiter_semicolon"} <= set(stats.handled)
    rows = _sub(vs_truth, "kora", "google")
    assert np.allclose(rows.spend_native, rows.t_spend_native)
    assert np.allclose(rows.conversions, rows.t_conversions)  # fractional kept
    assert (rows.conversions % 1 != 0).any()
    assert (rows.impressions == rows.t_impressions).all()  # "7.701" → 7701, not 7.701


# 4 ------------------------------------------------------------------------------------------
def test_mess4_dmy_dates(data_dir, vs_truth, mess):
    path = data_dir / mess["4_dmy_dates"]["file"]
    doc = json.loads(path.read_text())
    assert doc["list"][0]["dimensions"]["stat_time_day"] == "01/11/2026"
    frame, _, stats = normalize_file(path, data_dir=data_dir)
    assert "dmy_dates" in stats.handled
    assert frame.date.min() == pd.Timestamp("2026-11-01")
    assert frame.date.max() == pd.Timestamp("2026-12-06")
    rows = _sub(vs_truth, "kora", "tiktok")
    rows = rows[rows.source_file == mess["4_dmy_dates"]["file"]]
    assert rows.t_spend.notna().all()  # every row matched truth on the parsed date
    assert (rows.impressions == rows.t_impressions).all()


# 5 ------------------------------------------------------------------------------------------
def test_mess5_null_spend_rejected_and_negative_spend_flagged(con, fct, mess):
    m = mess["5_null_and_negative_spend"]
    rej = con.execute("SELECT reason, campaign_id, date_raw FROM etl_rejected_rows "
                      "WHERE reason = 'null_spend'").fetchall()
    assert sorted((d, c) for _, c, d in rej) == sorted(
        (r["date"], r["campaign_id"]) for r in m["null_spend"]["rows"])
    assert dq_row(con, "not_null", "northwind", "google")["failed_rows"] == 3
    assert fct.spend.notna().all()

    neg = fct[fct.spend < 0]
    assert len(neg) == 1
    r = neg.iloc[0]
    assert (r.client_id, r.campaign_id) == ("lumen", m["negative_spend"]["campaign_id"])
    assert r.spend_native == m["negative_spend"]["spend"]
    assert list(r.dq_flags) == ["negative_spend"]
    assert dq_row(con, "non_negative_spend", "lumen", "meta")["failed_rows"] == 1


# 6 ------------------------------------------------------------------------------------------
def test_mess6_missing_days_flagged_by_continuity(con, fct, mess):
    m = mess["6_missing_days"]
    nw = _sub(fct, "northwind", "meta")
    present = set(nw.date.dt.strftime("%Y-%m-%d"))
    assert not present & set(m["dates"])
    dq = dq_row(con, "date_continuity", "northwind", "meta")
    assert dq["failed_rows"] == 2
    assert dq["details"]["missing_dates"] == m["dates"]
    # every other scope is continuous
    others = con.execute("SELECT COUNT(*) FROM dq_results WHERE check_name='date_continuity' "
                         "AND failed_rows > 0").fetchone()[0]
    assert others == 1


# 7 ------------------------------------------------------------------------------------------
def test_mess7_wrong_currency_declared(con, vs_truth, mess):
    m = mess["7_wrong_currency"]
    rows = vs_truth[vs_truth.source_file == m["file"]]
    assert len(rows) > 0
    assert (rows.currency_native == "USD").all()  # master wins, not the declared GBP
    assert (rows.fx_rate == 1.0).all()
    assert np.allclose(rows.spend, rows.t_spend)
    assert rows.dq_flags.map(lambda f: "currency_mismatch" in f).all()
    dq = dq_row(con, "currency_consistency", "kora", "meta")
    assert dq["severity"] == "error" and dq["failed_rows"] == len(rows)
    assert dq["details"]["mismatched_files"] == [
        {"source_file": m["file"], "declared": "GBP", "master": "USD"}]


# 8 ------------------------------------------------------------------------------------------
def test_mess8_campaign_names_trimmed_renamed_emoji(con, fct, mess):
    m = mess["8_campaign_names"]
    trailing = fct[fct.campaign_name_raw == "Lumen | Retargeting 30D "]
    assert len(trailing) > 0 and (trailing.campaign_name == "Lumen | Retargeting 30D").all()

    r = m["renamed"]
    rows = fct[fct.campaign_id == r["campaign_id"]]
    assert set(rows.campaign_name) == {r["new_name"]}  # latest name wins for every row
    assert set(rows.campaign_name_raw) == {r["old_name"], r["new_name"]}
    prev = con.execute("SELECT previous_names FROM dim_campaign WHERE campaign_id = ?",
                       [r["campaign_id"]]).fetchone()[0]
    assert prev == [r["old_name"]]

    for name in m["emoji"]:
        assert name.strip() in set(fct.campaign_name), name  # emoji preserved
    assert m["prompt_injection"] in set(fct.campaign_name)  # stored verbatim, as data

    hygiene = dq_row(con, "campaign_name_hygiene", "kora", "meta")["details"]
    assert hygiene["instruction_like_names"] == [m["prompt_injection"]]
    lumen = dq_row(con, "campaign_name_hygiene", "lumen", "meta")["details"]
    assert lumen["untrimmed_names"] == [repr("Lumen | Retargeting 30D ")]
    assert lumen["renamed"][0]["previous"] == [r["old_name"]]


# 9 ------------------------------------------------------------------------------------------
def test_mess9_utc_stamped_dates_shifted_to_account_tz(data_dir, vs_truth, con, mess):
    m = mess["9_timezone_shift"]
    doc = json.loads((data_dir / m["file"]).read_text())
    assert doc["list"][0]["dimensions"]["stat_time_day"].endswith("20:00:00")
    rows = vs_truth[vs_truth.source_file == m["file"]]
    assert rows.date.min() == pd.Timestamp("2026-11-16")  # not 2026-11-15
    assert rows.t_spend.notna().all()  # each corrected date matches the truth row
    assert np.allclose(rows.spend_native, rows.t_spend_native)
    assert rows.dq_flags.map(lambda f: "tz_shift_corrected" in f).all()
    dq = dq_row(con, "timezone_shift", "lumen", "tiktok")
    assert dq["failed_rows"] == len(rows)
    assert dq["details"]["files"] == [m["file"]]
    # no duplicate or missing day at the boundary between the two TikTok files
    assert dq_row(con, "date_continuity", "lumen", "tiktok")["failed_rows"] == 0
