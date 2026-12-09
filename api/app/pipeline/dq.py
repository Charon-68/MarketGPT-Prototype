"""Data-quality checks (DATA_SPEC §7) → `dq_results`.

Every check emits one row per client × platform (or per client for platform_vs_orders),
including passing checks with failed_rows = 0, so the UI can render a complete checklist.
`details_json` carries the evidence (samples, series, per-file numbers) the UI expands.

Two checks go beyond the §7 list because two mess cases are *handled* silently by the parser
and would otherwise leave no trace: `parse_normalizations` (locale, date formats, currency
symbols, summary rows) and `campaign_name_hygiene` (whitespace, renames, emoji and
instruction-like names that matter for the LLM's prompt-injection defence).
"""
from __future__ import annotations

import json
import re
from datetime import UTC, date, datetime

import duckdb
import numpy as np
import pandas as pd

from app.pipeline.registry import ACCOUNTS, CLIENTS, client_platform_pairs

ROBUST_Z = 3.5
DQ_COLUMNS = ["run_id", "check_name", "severity", "table_name", "client_id", "platform",
              "failed_rows", "details_json", "checked_at"]
NOTABLE_HANDLING = {"decimal_comma", "delimiter_semicolon", "dmy_dates", "mdy_dates",
                    "ambiguous_slash_dates_assumed_dmy", "utc_timestamps_shifted_to_account_tz",
                    "summary_row_removed", "currency_symbols_stripped", "text_dates",
                    "campaign_id_derived_from_name"}
INSTRUCTION_LIKE = re.compile(
    r"ignore (all |any )?(previous|prior|above) instructions|system prompt|you are now|"
    r"disregard .{0,20}instructions|report .{0,30} as \d", re.IGNORECASE)


def robust_z(x: pd.Series) -> pd.Series:
    """0.6745·(x − median)/MAD. Median/MAD resist the very outliers we are hunting."""
    med = x.median()
    mad = (x - med).abs().median()
    if not mad or np.isnan(mad):
        return pd.Series(0.0, index=x.index)
    return 0.6745 * (x - med) / mad


def _json(obj) -> str:
    def default(o):
        if isinstance(o, (pd.Timestamp, datetime, date)):
            return o.strftime("%Y-%m-%d")
        if isinstance(o, (np.integer,)):
            return int(o)
        if isinstance(o, (np.floating,)):
            return None if np.isnan(o) else float(o)
        raise TypeError(type(o))
    return json.dumps(obj, ensure_ascii=False, default=default)


class _Ctx:
    def __init__(self, con: duckdb.DuckDBPyConnection, data_end: date):
        self.con = con
        self.data_end = pd.Timestamp(data_end)
        self.fct = con.sql("SELECT * EXCLUDE (dq_flags), dq_flags FROM fct_ad_daily").df()
        self.fct["date"] = pd.to_datetime(self.fct["date"])
        self.fct["dq_flags"] = self.fct["dq_flags"].map(lambda v: list(v) if v is not None
                                                        else [])
        self.files = con.sql("SELECT * FROM etl_file_stats").df()
        self.rejected = con.sql("SELECT * FROM etl_rejected_rows").df()
        self.deduped = con.sql("SELECT * FROM etl_deduped_rows").df()
        self.orders = con.sql("SELECT * FROM fct_orders").df()
        self.orders["date"] = pd.to_datetime(self.orders["date"])
        self.campaigns = con.sql("SELECT * FROM dim_campaign").df()

    def fct_for(self, c: str, p: str) -> pd.DataFrame:
        return self.fct[(self.fct.client_id == c) & (self.fct.platform == p)]

    def files_for(self, c: str, p: str) -> pd.DataFrame:
        return self.files[(self.files.client_id == c) & (self.files.platform == p)]

    def flagged(self, c: str, p: str, flag: str) -> pd.DataFrame:
        f = self.fct_for(c, p)
        return f[f["dq_flags"].map(lambda fl: flag in fl)]


def _row(check, severity, table, client, platform, failed, details) -> dict:
    return {"check_name": check, "severity": severity, "table_name": table,
            "client_id": client, "platform": platform, "failed_rows": int(failed),
            "details_json": _json(details)}


def _sample(df: pd.DataFrame, cols: list[str], n: int = 5) -> list[dict]:
    out = df[cols].head(n).copy()
    if "date" in out:
        out["date"] = out["date"].map(lambda d: pd.Timestamp(d).strftime("%Y-%m-%d"))
    return json.loads(out.to_json(orient="records", force_ascii=False, date_format="iso"))


# ---------------------------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------------------------
NULL_REASONS = {"null_spend", "null_impressions", "invalid_date", "missing_campaign"}


def check_not_null(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    in_wh = int(f[["spend", "impressions", "date", "campaign_id"]].isna().any(axis=1).sum())
    rej = x.rejected[(x.rejected.client_id == c) & (x.rejected.platform == p)
                     & x.rejected.reason.isin(NULL_REASONS)]
    details = {
        "columns": ["spend", "impressions", "date", "campaign_id"],
        "null_in_warehouse": in_wh,
        "rejected_at_ingest": rej.reason.value_counts().to_dict(),
        "resolution": "rows with a null required field are rejected at ingest, never imputed",
        "samples": _sample(rej, ["source_file", "row_number", "reason", "campaign_id",
                                 "date_raw"]),
    }
    return _row("not_null", "error", "fct_ad_daily", c, p, in_wh + len(rej), details)


def check_unique(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    remaining = int(f.duplicated(["date", "client_id", "platform", "campaign_id"]).sum())
    files = x.files_for(c, p)
    removed = int(files["deduped"].sum())
    dd = x.deduped[(x.deduped.client_id == c) & (x.deduped.platform == p)]
    details = {
        "natural_key": ["date", "client_id", "platform", "campaign_id"],
        "duplicates_removed": removed, "duplicates_remaining": remaining,
        "resolution": "latest _pulled_at wins (platforms restate recent days as attribution "
                      "windows close)",
        "removed_dates": sorted({pd.Timestamp(d).strftime("%Y-%m-%d") for d in dd["date"]}),
        "samples": _sample(dd, ["date", "campaign_id", "source_file", "pulled_at"]),
    }
    return _row("unique_natural_key", "warn", "fct_ad_daily", c, p, removed + remaining,
                details)


def check_non_negative(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    neg = f[f.spend < 0]
    details = {"rows": len(neg), "total_negative_spend": round(float(neg.spend.sum()), 2),
               "resolution": "kept and flagged `negative_spend` (refund/credit adjustments are "
                             "real money and must stay in totals)",
               "samples": _sample(neg, ["date", "campaign_id", "campaign_name", "spend",
                                        "source_file"])}
    return _row("non_negative_spend", "warn", "fct_ad_daily", c, p, len(neg), details)


def check_range(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    bad = f[(f.clicks > f.impressions) | (f.impressions < 0) | (f.clicks < 0)
            | (f.conversions < 0)]
    details = {"rules": ["clicks <= impressions (so CTR <= 1)", "impressions >= 0",
                         "clicks >= 0", "conversions >= 0"],
               "samples": _sample(bad, ["date", "campaign_id", "impressions", "clicks"])}
    return _row("range_ctr_clicks", "error", "fct_ad_daily", c, p, len(bad), details)


def daily_metrics(f: pd.DataFrame) -> pd.DataFrame:
    d = f.groupby("date")[["spend", "impressions", "clicks", "conversions"]].sum()
    d["ctr"] = d.clicks / d.impressions.replace(0, np.nan)
    d["cpa"] = d.spend / d.conversions.replace(0, np.nan)
    return d


def check_outliers(x: _Ctx, c: str, p: str) -> dict:
    d = daily_metrics(x.fct_for(c, p))
    hits = []
    for m in ("spend", "ctr", "cpa", "conversions"):
        s = d[m].dropna()
        z = robust_z(s)
        for dt in z[z.abs() >= ROBUST_Z].index:
            hits.append({"date": dt, "metric": m, "value": round(float(s[dt]), 4),
                         "median": round(float(s.median()), 4), "z": round(float(z[dt]), 2)})
    hits.sort(key=lambda h: -abs(h["z"]))
    details = {"method": f"robust z = 0.6745·(x−median)/MAD over the window, |z| ≥ {ROBUST_Z}",
               "metrics": ["spend", "ctr", "cpa", "conversions"],
               "flagged_days": sorted({h["date"].strftime("%Y-%m-%d") for h in hits}),
               "top": hits[:15],
               "note": "statistical outliers include real events (Diwali, BFCM); the anomaly "
                       "engine applies day-of-week baselines and volume thresholds"}
    return _row("outlier_robust_z", "info", "fct_ad_daily", c, p, len(hits), details)


def check_currency(x: _Ctx, c: str, p: str) -> dict:
    master = ACCOUNTS[(c, p)].currency
    files = x.files_for(c, p)
    flagged = x.flagged(c, p, "currency_mismatch")
    per_file = [{"source_file": r.source_file, "declared": r.currency_declared,
                 "master": r.currency_master}
                for r in files.itertuples() if r.currency_declared not in (None, master)]
    details = {"account_master_currency": master, "mismatched_files": per_file,
               "rows": len(flagged),
               "resolution": "account currency is immutable on the platform, so the master "
                             "currency is used and the rows are flagged `currency_mismatch`"}
    return _row("currency_consistency", "error", "fct_ad_daily", c, p, len(flagged), details)


def check_continuity(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    if f.empty:
        return _row("date_continuity", "warn", "fct_ad_daily", c, p, 0, {"missing_dates": []})
    expected = pd.date_range(f.date.min(), f.date.max(), freq="D")
    missing = expected.difference(pd.DatetimeIndex(f.date.unique()))
    details = {"first_date": f.date.min(), "last_date": f.date.max(),
               "expected_days": len(expected), "present_days": int(f.date.nunique()),
               "missing_dates": [d.strftime("%Y-%m-%d") for d in missing],
               "note": "a whole client × platform with no rows on a day means a missed pull, "
                       "not zero spend"}
    return _row("date_continuity", "warn", "fct_ad_daily", c, p, len(missing), details)


def check_timezone(x: _Ctx, c: str, p: str) -> dict:
    flagged = x.flagged(c, p, "tz_shift_corrected")
    files = x.files_for(c, p)
    shifted_files = [r.source_file for r in files.itertuples()
                     if "utc_timestamps_shifted_to_account_tz" in json.loads(r.handled_json)]
    details = {"account_timezone": ACCOUNTS[(c, p)].timezone, "files": shifted_files,
               "rows": len(flagged),
               "signal": "non-midnight bucket timestamps that become local midnight in the "
                         "account timezone (i.e. the export was stamped in UTC)",
               "resolution": "date shifted to the account-local day and rows flagged "
                             "`tz_shift_corrected`",
               "samples": _sample(flagged, ["date", "campaign_id", "source_file"])}
    return _row("timezone_shift", "warn", "fct_ad_daily", c, p, len(flagged), details)


def check_reconciliation(x: _Ctx, c: str, p: str) -> dict:
    files = x.files_for(c, p)
    f = x.fct_for(c, p)
    actual_loaded = f.groupby("source_file").size()
    per_file, failed = [], 0
    for r in files.itertuples():
        in_wh = int(actual_loaded.get(r.source_file, 0))
        diff = r.rows_in - (r.loaded + r.rejected + r.deduped)
        failed += abs(diff) + abs(in_wh - r.loaded)
        per_file.append({"source_file": r.source_file, "rows_in": r.rows_in,
                         "loaded": r.loaded, "rejected": r.rejected, "deduped": r.deduped,
                         "in_warehouse": in_wh, "balanced": diff == 0 and in_wh == r.loaded,
                         "rejected_reasons": json.loads(r.rejected_reasons_json)})
    totals = {k: int(files[k].sum()) for k in ("rows_in", "loaded", "rejected", "deduped")}
    details = {"rule": "rows_in = loaded + rejected + deduped, per file", "totals": totals,
               "files": per_file}
    return _row("row_count_reconciliation", "error", "etl_file_stats", c, p, failed, details)


def check_platform_vs_orders(x: _Ctx, c: str) -> dict:
    f = x.fct[x.fct.client_id == c]
    claimed = f.groupby("date")["conversions"].sum()
    o = x.orders[x.orders.client_id == c].set_index("date")["orders"]
    daily = pd.DataFrame({"claimed": claimed, "actual": o}).dropna()
    daily["ratio"] = daily.claimed / daily.actual.replace(0, np.nan)
    z = robust_z(daily["ratio"].dropna())
    flagged = z[z.abs() >= ROBUST_Z].index
    weekly = daily.groupby(daily.index.to_period("W-SUN").start_time)[
        ["claimed", "actual"]].sum()
    weekly["ratio"] = weekly.claimed / weekly.actual
    overall = float(daily.claimed.sum() / daily.actual.sum())
    by_platform = (f.groupby("platform")["conversions"].sum() / daily.actual.sum()).round(3)
    details = {
        "overall_ratio": round(overall, 3), "expected_band": [1.3, 1.5],
        "by_platform_ratio": by_platform.to_dict(),
        "flagged_days": [d.strftime("%Y-%m-%d") for d in flagged],
        "explanation": "platforms over-claim (overlapping attribution windows, view-through, "
                       "cross-platform double counting). A ratio that suddenly drops while "
                       "orders hold steady points at a tracking problem, not lost demand.",
        "daily": [{"date": d.strftime("%Y-%m-%d"), "claimed": round(float(r.claimed), 2),
                   "actual": int(r.actual), "ratio": round(float(r.ratio), 3)}
                  for d, r in daily.iterrows()],
        "weekly": [{"week_start": d.strftime("%Y-%m-%d"), "claimed": round(float(r.claimed), 2),
                    "actual": int(r.actual), "ratio": round(float(r.ratio), 3)}
                   for d, r in weekly.iterrows()],
    }
    return _row("platform_vs_orders", "info", "fct_orders", c, None, len(flagged), details)


def check_freshness(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    files = x.files_for(c, p)
    max_date = f.date.max()
    lag = int((x.data_end - max_date).days) if pd.notna(max_date) else None
    per_file = (f.groupby("source_file")["date"].max()
                .map(lambda d: d.strftime("%Y-%m-%d")).to_dict())
    details = {"max_date": max_date, "data_end_date": x.data_end, "lag_days": lag,
               "max_date_per_source_file": per_file, "files": len(files),
               "rule": "stale if the latest day is more than 1 day before DATA_END_DATE"}
    return _row("freshness", "info", "fct_ad_daily", c, p,
                1 if lag is None or lag > 1 else 0, details)


def check_parse_normalizations(x: _Ctx, c: str, p: str) -> dict:
    files = x.files_for(c, p)
    per_file, affected = [], 0
    for r in files.itertuples():
        handled = json.loads(r.handled_json)
        notable = sorted(set(handled) & NOTABLE_HANDLING)
        if notable:
            affected += r.rows_in
        per_file.append({"source_file": r.source_file, "handled": handled,
                         "notable": notable})
    details = {"files": per_file,
               "note": "format quirks normalised on the way in; failed_rows = rows in files "
                       "that needed non-standard parsing"}
    return _row("parse_normalizations", "info", "etl_file_stats", c, p, affected, details)


def check_name_hygiene(x: _Ctx, c: str, p: str) -> dict:
    f = x.fct_for(c, p)
    camps = x.campaigns[(x.campaigns.client_id == c) & (x.campaigns.platform == p)]
    raw = f[["campaign_id", "campaign_name_raw"]].drop_duplicates()
    untrimmed = raw[raw.campaign_name_raw.map(lambda n: n is not None and n != n.strip())]
    renamed = camps[camps.previous_names.map(lambda v: v is not None and len(v) > 0)]
    non_ascii = camps[camps.name.map(lambda n: any(ord(ch) > 127 for ch in n))]
    suspicious = camps[camps.name.map(lambda n: bool(INSTRUCTION_LIKE.search(n)))]
    issues = set(untrimmed.campaign_id) | set(renamed.campaign_id) | set(
        non_ascii.campaign_id) | set(suspicious.campaign_id)
    details = {
        "untrimmed_names": sorted(untrimmed.campaign_name_raw.map(repr).unique().tolist()),
        "renamed": [{"campaign_id": r.campaign_id, "current": r.name,
                     "previous": list(r.previous_names)} for r in renamed.itertuples()],
        "non_ascii_names": sorted(non_ascii.name.tolist()),
        "instruction_like_names": sorted(suspicious.name.tolist()),
        "resolution": "names trimmed (raw kept in campaign_name_raw); latest name wins per "
                      "campaign_id; instruction-like names are data and must never be "
                      "followed by the copilot",
    }
    return _row("campaign_name_hygiene", "info", "dim_campaign", c, p, len(issues), details)


PER_PLATFORM_CHECKS = [check_not_null, check_unique, check_non_negative, check_range,
                       check_outliers, check_currency, check_continuity, check_timezone,
                       check_reconciliation, check_freshness, check_parse_normalizations,
                       check_name_hygiene]


def run_dq(con: duckdb.DuckDBPyConnection, *, run_id: str, data_end: date,
           checked_at: datetime | None = None) -> pd.DataFrame:
    """Run every check and (re)create `dq_results` in the given connection."""
    x = _Ctx(con, data_end)
    rows: list[dict] = []
    for c, p in client_platform_pairs():
        for check in PER_PLATFORM_CHECKS:
            rows.append(check(x, c, p))
    for c in CLIENTS:
        if CLIENTS[c].has_first_party_orders:
            rows.append(check_platform_vs_orders(x, c))
    checked_at = checked_at or datetime.now(UTC).replace(tzinfo=None)
    out = pd.DataFrame(rows)
    out.insert(0, "run_id", run_id)
    out["checked_at"] = pd.Timestamp(checked_at)
    out = out[DQ_COLUMNS]
    con.register("dq_src", out)
    con.execute("DROP TABLE IF EXISTS dq_results")
    con.execute("""CREATE TABLE dq_results AS SELECT run_id, check_name, severity, table_name,
                   client_id, platform, CAST(failed_rows AS BIGINT) AS failed_rows,
                   CAST(details_json AS JSON) AS details_json,
                   CAST(checked_at AS TIMESTAMP) AS checked_at FROM dq_src""")
    con.unregister("dq_src")
    return out


def summarize(dq: pd.DataFrame) -> pd.DataFrame:
    """check × severity → total failed rows and how many scopes failed (for the CLI/UI)."""
    g = dq.groupby(["check_name", "severity"], sort=False)
    return pd.DataFrame({"failed_rows": g["failed_rows"].sum(),
                         "scopes_failing": g["failed_rows"].apply(lambda s: int((s > 0).sum())),
                         "scopes": g.size()}).reset_index()
