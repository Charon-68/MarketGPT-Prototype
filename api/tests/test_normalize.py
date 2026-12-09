"""Normalizer schema, parsing primitives, dedupe, FX and the reusable upload entry point."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.pipeline.fx import FxTable
from app.pipeline.normalize import SCHEMA_COLUMNS, normalize_frame
from app.pipeline.normalize.common import (
    clean_campaign_name,
    dedupe_latest,
    detect_decimal_comma,
    parse_dates,
    parse_numbers,
)

EXPECTED_TYPES = {
    "date": "DATE", "client_id": "VARCHAR", "platform": "VARCHAR", "account_id": "VARCHAR",
    "campaign_id": "VARCHAR", "campaign_name": "VARCHAR", "campaign_name_raw": "VARCHAR",
    "channel_type": "VARCHAR", "spend_native": "DOUBLE", "currency_native": "VARCHAR",
    "fx_rate": "DOUBLE", "spend": "DOUBLE", "impressions": "BIGINT", "clicks": "BIGINT",
    "conversions": "DOUBLE", "conversion_value": "DOUBLE", "attribution_window": "VARCHAR",
    "source_file": "VARCHAR", "row_hash": "VARCHAR", "ingested_at": "TIMESTAMP",
    "dq_flags": "VARCHAR[]",
}


def test_fct_schema_matches_spec_exactly(con):
    cols = [(r[0], r[1]) for r in con.execute("DESCRIBE fct_ad_daily").fetchall()]
    assert [c for c, _ in cols] == SCHEMA_COLUMNS
    assert dict(cols) == EXPECTED_TYPES


def test_fct_values_are_sane(fct):
    assert set(fct.platform) == {"meta", "google", "tiktok"}
    assert fct.row_hash.str.fullmatch(r"[0-9a-f]{32}").all()
    assert fct.row_hash.is_unique
    assert not fct.duplicated(["date", "client_id", "platform", "campaign_id"]).any()
    assert (fct.campaign_name == fct.campaign_name.str.strip()).all()
    assert fct.source_file.str.startswith("raw/").all()
    assert set(fct.channel_type) <= {"SEARCH", "PMAX", "DISPLAY", "SOCIAL", "VIDEO"}
    nw = fct[fct.client_id == "northwind"]
    assert nw.conversion_value.isna().all()  # lead-gen: NULL, not 0
    assert fct[fct.client_id != "northwind"].conversion_value.notna().all()
    meta = fct[fct.platform == "meta"]
    assert meta.account_id.str.startswith("act_").all()
    assert set(fct.attribution_window) == {"7d_click_1d_view", "30d_click_dda"}


def test_meta_clicks_are_link_clicks(data_dir, vs_truth):
    """Meta `clicks` counts all clicks; we must load `inline_link_clicks`."""
    import json

    first = json.loads((data_dir / "raw/meta/northwind_insights.jsonl").open().readline())
    assert int(first["clicks"]) > int(first["inline_link_clicks"])
    meta = vs_truth[(vs_truth.platform == "meta") & vs_truth.t_clicks.notna()]  # excl. refund
    assert len(meta) > 1000
    assert (meta.clicks == meta.t_clicks).all()


def test_every_file_reconciles(con):
    rows = con.execute("SELECT source_file, rows_in, loaded, rejected, deduped "
                       "FROM etl_file_stats").fetchall()
    assert len(rows) == 14
    for f, rows_in, loaded, rejected, deduped in rows:
        assert rows_in == loaded + rejected + deduped, f
    loaded_total = sum(r[2] for r in rows)
    assert loaded_total == con.execute("SELECT COUNT(*) FROM fct_ad_daily").fetchone()[0]


def test_warehouse_matches_truth_except_injected_mess(vs_truth, gen, mess):
    """After normalization, every loaded value equals the generator's truth."""
    rows = vs_truth[vs_truth.spend >= 0]
    assert rows.t_spend.notna().all()
    assert np.allclose(rows.spend, rows.t_spend, atol=1e-6)
    assert (rows.impressions == rows.t_impressions).all()
    assert np.allclose(rows.conversions, rows.t_conversions)
    rev = rows[rows.client_id != "northwind"]
    assert np.allclose(rev.conversion_value, rev.t_conversion_value, atol=1e-6)
    expected = len(gen.ad_daily) - len(mess["5_null_and_negative_spend"]["null_spend"]["rows"])
    nw_meta = gen.ad_daily[(gen.ad_daily.client_id == "northwind")
                           & (gen.ad_daily.platform == "meta")]
    expected -= int(nw_meta.date.dt.strftime("%Y-%m-%d").isin(
        mess["6_missing_days"]["dates"]).sum())
    assert len(rows) == expected


# --- dedupe ---------------------------------------------------------------------------------
def test_dedupe_keeps_latest_pulled_at_regardless_of_order():
    base = {"date": pd.Timestamp("2026-11-24"), "client_id": "lumen", "platform": "meta",
            "campaign_id": "1"}
    df = pd.DataFrame([
        {**base, "conversions": 50, "_pulled_at": "2026-12-01T06:00:00Z", "_order": 1},
        {**base, "conversions": 44, "_pulled_at": "2026-11-25T06:10:00Z", "_order": 2},
        {**base, "campaign_id": "2", "conversions": 9, "_pulled_at": None, "_order": 3},
    ])
    kept, dropped = dedupe_latest(df)
    assert len(kept) == 2 and len(dropped) == 1
    assert kept[kept.campaign_id == "1"].conversions.item() == 50
    assert dropped.conversions.item() == 44


def test_normalize_frame_dedupes_within_frame_and_reports_it():
    df = pd.DataFrame({
        "date": ["2026-11-24", "2026-11-24"], "campaign_id": ["c1", "c1"],
        "campaign_name": ["X", "X"], "spend": ["100", "100"], "impressions": ["1000", "1000"],
        "clicks": ["10", "10"], "conversions": ["2", "3"],
        "_pulled_at": ["2026-11-25T06:00:00Z", "2026-11-28T06:00:00Z"],
    })
    frame, _, stats = normalize_frame(df, "meta", "kora", "upload.csv")
    assert len(frame) == 1 and frame.conversions.item() == 3
    assert (stats.rows_in, stats.loaded, stats.deduped, stats.rejected) == (2, 1, 1, 0)
    assert stats.reconciles


# --- FX -------------------------------------------------------------------------------------
def test_fx_converts_aed_to_inr_for_lumen_tiktok(con, fct):
    tt = fct[(fct.client_id == "lumen") & (fct.platform == "tiktok")]
    fx = con.execute("SELECT date, rate FROM dim_fx_daily WHERE from_ccy='AED' "
                     "AND to_ccy='INR'").df()
    fx["date"] = pd.to_datetime(fx["date"])
    m = tt.merge(fx, on="date")
    assert len(m) == len(tt)
    assert np.allclose(m.fx_rate, m.rate)
    assert np.allclose(m.spend, m.spend_native * m.rate)
    assert m.rate.between(22.0, 23.5).all()


def test_fx_identity_for_same_currency(fct):
    same = fct[fct.currency_native.isin(["INR"]) & fct.client_id.isin(["lumen", "chaipoint"])]
    assert (same.fx_rate == 1.0).all()
    assert np.allclose(same.spend, same.spend_native)


def test_fx_table_inverse_cross_and_fallback(gen):
    fx = FxTable(gen.fx_daily)
    d = pd.Series(pd.to_datetime(["2026-10-01", "2027-03-01"]))
    usd_inr, fb = fx.rates(d, "USD", "INR")
    inr_usd, _ = fx.rates(d, "INR", "USD")
    assert np.allclose(usd_inr * inr_usd, 1.0)
    assert list(fb) == [False, True]  # out-of-range date falls back to the nearest rate
    aed_inr, _ = fx.rates(d.iloc[:1], "AED", "INR")
    assert aed_inr.iloc[0] == pytest.approx(usd_inr.iloc[0] / 3.6725, rel=1e-5)
    with pytest.raises(KeyError):
        fx.rates(d, "JPY", "INR")


# --- parsing primitives ---------------------------------------------------------------------
@pytest.mark.parametrize("raw,decimal_comma,expected", [
    ("₹1,234.50", False, 1234.5),
    ("1,23,456.70", False, 123456.7),
    ("1.234,56", True, 1234.56),
    ("7.701", True, 7701.0),
    ("(12.00)", False, -12.0),
    ("-1250.00", False, -1250.0),
    ("USD 12", False, 12.0),
    ("0.61%", False, 0.61),
    ("", False, np.nan),
    ("--", False, np.nan),
    (None, False, np.nan),
])
def test_parse_numbers(raw, decimal_comma, expected):
    out, _ = parse_numbers(pd.Series([raw], dtype=object), decimal_comma)
    if np.isnan(expected):
        assert np.isnan(out.iloc[0])
    else:
        assert out.iloc[0] == pytest.approx(expected)


def test_detect_decimal_comma():
    assert detect_decimal_comma(pd.Series(["7,41", "527,77", "1.234,56"]))
    assert not detect_decimal_comma(pd.Series(["7.41", "1,23,456.70", "1,234"]))


def test_parse_dates_formats():
    d, _, notes = parse_dates(pd.Series(["18/11/2026", "01/11/2026"]))
    assert list(d) == [pd.Timestamp("2026-11-18"), pd.Timestamp("2026-11-01")]
    assert "dmy_dates" in notes
    d, _, notes = parse_dates(pd.Series(["11/18/2026"]))
    assert d.iloc[0] == pd.Timestamp("2026-11-18") and "mdy_dates" in notes
    d, shifted, notes = parse_dates(pd.Series(["2026-11-15 20:00:00"]), "Asia/Dubai")
    assert d.iloc[0] == pd.Timestamp("2026-11-16") and shifted.iloc[0]
    d, shifted, _ = parse_dates(pd.Series(["2026-11-15 00:00:00"]), "Asia/Dubai")
    assert d.iloc[0] == pd.Timestamp("2026-11-15") and not shifted.iloc[0]
    d, _, _ = parse_dates(pd.Series(["30 Nov 2026"]))
    assert d.iloc[0] == pd.Timestamp("2026-11-30")


def test_clean_campaign_name():
    assert clean_campaign_name("Lumen | Retargeting 30D ") == "Lumen | Retargeting 30D"
    assert clean_campaign_name("  Diwali  Sale 🪔 ") == "Diwali Sale 🪔"
    assert clean_campaign_name("   ") is None


# --- reusable entry point on the demo upload samples -----------------------------------------
def test_normalize_frame_on_agency_custom_export(data_dir):
    raw = pd.read_csv(data_dir / "samples/agency_custom_export.csv", dtype=str,
                      keep_default_na=False)
    mapping = {"Day": "date", "Campaign": "campaign_name", "Amount spent (INR)": "spend",
               "Impr.": "impressions", "Link clicks": "clicks", "Results": "conversions",
               "Purchase conv. value": "conversion_value"}
    frame, _, stats = normalize_frame(raw.rename(columns=mapping), "meta", "lumen",
                                             "agency_custom_export.csv")
    assert stats.loaded == len(raw) and stats.rejected == 0
    assert "campaign_id_derived_from_name" in stats.handled
    assert frame.campaign_id.str.startswith("derived_").all()
    assert frame.date.min() == pd.Timestamp("2026-11-23")
    assert frame.spend.max() > 10_000  # Indian grouping "1,23,456.70" parsed, not truncated
    assert frame.dq_flags.map(lambda f: "campaign_id_derived" in f).all()


def test_normalize_frame_on_tiktok_ui_export(data_dir):
    raw = pd.read_csv(data_dir / "samples/tiktok_ui_export_kora.csv", dtype=str)
    mapping = {"Campaign name": "campaign_name", "By Day": "date", "Cost": "spend",
               "Impressions": "impressions", "Clicks (destination)": "clicks",
               "Conversions": "conversions", "Total complete payment": "conversion_value",
               "Currency": "currency"}
    frame, rejected, stats = normalize_frame(raw.rename(columns=mapping), "tiktok", "kora",
                                             "tiktok_ui_export_kora.csv")
    assert stats.loaded == len(raw) and len(rejected) == 0
    assert set(frame.columns) >= set(SCHEMA_COLUMNS)
    assert (frame.currency_native == "USD").all() and (frame.fx_rate == 1.0).all()


def test_normalize_frame_rejects_with_reasons():
    df = pd.DataFrame({
        "date": ["2026-11-01", "not a date", "2026-11-01", "2026-11-01"],
        "campaign_id": ["a", "b", "", "d"], "campaign_name": ["A", "B", "", "Total"],
        "spend": ["10", "10", "10", ""], "impressions": ["100", "100", "100", "100"],
        "clicks": ["1", "1", "1", "1"],
    })
    frame, rejected, stats = normalize_frame(df, "google", "kora", "x.csv")
    assert len(frame) == 1
    assert dict(zip(rejected.row_number, rejected.reason, strict=True)) == {
        2: "invalid_date", 3: "missing_campaign", 4: "null_spend"}
    assert stats.reconciles
