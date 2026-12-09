"""Shared normalization core: canonical frame → `fct_ad_daily` (DATA_SPEC §5).

Platform readers (meta.py, google.py, tiktok.py) only deal with *where* each field lives in
their native format. They hand this module a "canonical input" frame whose columns have
common names but whose values may still be messy strings:

    date, campaign_id, campaign_name, spend, impressions, clicks, conversions,
    conversion_value, currency, account_id, channel_type, attribution_window,
    _pulled_at, _row_number, _reject_reason

`normalize_frame` then does everything that is platform-agnostic: parse numbers and dates
(locale and timezone quirks included), reject unusable rows with a reason, convert currency,
clean names, flag suspicious rows, dedupe and add lineage. The upload feature (T1.7) maps an
arbitrary CSV's headers to these canonical names and calls the same function, so uploaded data
goes through exactly the same rules as the warehouse.
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime

import numpy as np
import pandas as pd

from app.pipeline.fx import FxTable, default_fx_table
from app.pipeline.registry import CLIENTS, find_account

SCHEMA_COLUMNS: list[str] = [
    "date", "client_id", "platform", "account_id", "campaign_id", "campaign_name",
    "campaign_name_raw", "channel_type", "spend_native", "currency_native", "fx_rate", "spend",
    "impressions", "clicks", "conversions", "conversion_value", "attribution_window",
    "source_file", "row_hash", "ingested_at", "dq_flags",
]
NATURAL_KEY: list[str] = ["date", "client_id", "platform", "campaign_id"]
CANONICAL_INPUT: list[str] = [
    "date", "campaign_id", "campaign_name", "spend", "impressions", "clicks", "conversions",
    "conversion_value", "currency", "account_id", "channel_type", "attribution_window",
]
REJECTED_COLUMNS = ["source_file", "row_number", "reason", "campaign_id", "campaign_name",
                    "date_raw", "spend_raw"]
DEFAULT_CHANNEL = {"meta": "SOCIAL", "tiktok": "VIDEO", "google": "UNKNOWN"}
DEFAULT_ATTRIBUTION = {"meta": "7d_click_1d_view", "google": "30d_click_dda",
                       "tiktok": "7d_click_1d_view"}
SUMMARY_NAMES = {"total", "totals", "grand total", "results", "summary"}


# ---------------------------------------------------------------------------------------------
# Result containers
# ---------------------------------------------------------------------------------------------
@dataclass
class NormalizeStats:
    source_file: str
    platform: str
    client_id: str
    rows_in: int = 0
    loaded: int = 0
    rejected: int = 0
    deduped: int = 0
    rejected_reasons: dict[str, int] = field(default_factory=dict)
    handled: list[str] = field(default_factory=list)  # format quirks that were normalized
    currency_declared: str | None = None
    currency_master: str | None = None

    def as_dict(self) -> dict:
        return asdict(self)

    @property
    def reconciles(self) -> bool:
        return self.rows_in == self.loaded + self.rejected + self.deduped


@dataclass
class NormalizeResult:
    frame: pd.DataFrame  # SCHEMA_COLUMNS + internal `_pulled_at`, `_order`
    rejected: pd.DataFrame
    stats: NormalizeStats

    def __iter__(self):  # allows `frame, rejected, stats = normalize_frame(...)`
        return iter((self.frame, self.rejected, self.stats))


# ---------------------------------------------------------------------------------------------
# Value parsing
# ---------------------------------------------------------------------------------------------
_NULL_TOKENS = {"", "-", "--", "n/a", "na", "null", "none", "nan"}
_CURRENCY_RE = re.compile(r"[₹$£€¥]|\b(?:INR|USD|GBP|EUR|AED|Rs\.?)\b", re.IGNORECASE)
_COMMA_DECIMAL_RE = re.compile(r"^-?[\d.]*\d,\d{1,2}$")
_DOT_DECIMAL_RE = re.compile(r"^-?[\d,]*\d\.\d{1,2}$")


def detect_decimal_comma(values: pd.Series | list[pd.Series]) -> bool:
    """Guess whether numbers use a European decimal comma ("1.234,56").

    "1,234" is ambiguous, so only values ending in a separator + 1–2 digits vote. Indian
    grouping ("1,23,456.70") ends in ".70" and correctly votes for a decimal point.
    """
    series = values if isinstance(values, list) else [values]
    comma = dot = 0
    for s in series:
        if pd.api.types.is_numeric_dtype(s):
            continue
        txt = s.dropna().astype(str).str.strip()
        txt = txt.str.replace(_CURRENCY_RE, "", regex=True).str.strip()
        comma += int(txt.str.match(_COMMA_DECIMAL_RE).sum())
        dot += int(txt.str.match(_DOT_DECIMAL_RE).sum())
    return comma > dot


def parse_numbers(s: pd.Series, decimal_comma: bool = False) -> tuple[pd.Series, set[str]]:
    """Parse messy numeric strings into float64 (NaN for null tokens / garbage).

    Handles currency symbols and codes ("₹1,234.50", "USD 12"), thousands separators
    (western and Indian lakh grouping), European decimal commas, NBSPs, "(12.00)" accounting
    negatives and percentages ("1.2%" → 1.2; callers decide what a percent means).
    """
    notes: set[str] = set()
    if pd.api.types.is_numeric_dtype(s):
        return s.astype("float64"), notes
    txt = s.astype("object").where(s.notna(), None)
    txt = pd.Series([None if v is None else str(v) for v in txt], index=s.index, dtype=object)
    txt = txt.str.replace(" ", "", regex=False).str.strip()
    is_null = txt.isna() | txt.str.lower().isin(_NULL_TOKENS)
    if txt.str.contains(_CURRENCY_RE, na=False).any():
        notes.add("currency_symbols_stripped")
    txt = txt.str.replace(_CURRENCY_RE, "", regex=True).str.strip()
    neg_paren = txt.str.match(r"^\(.*\)$", na=False)
    txt = txt.str.strip("()").str.replace("%", "", regex=False).str.replace(" ", "", regex=False)
    if decimal_comma:
        notes.add("decimal_comma")
        txt = txt.str.replace(".", "", regex=False).str.replace(",", ".", regex=False)
    else:
        if txt.str.contains(",", na=False).any():
            notes.add("thousands_separators")
        txt = txt.str.replace(",", "", regex=False).str.replace("'", "", regex=False)
    out = pd.to_numeric(txt.where(~is_null), errors="coerce").astype("float64")
    out[neg_paren] = -out[neg_paren].abs()
    return out, notes


_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_ISO_DT = re.compile(r"^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?Z?$")
_SLASH = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{4})$")
_TEXT_FORMATS = ["%d %b %Y", "%d-%b-%Y", "%b %d, %Y", "%d %B %Y", "%Y/%m/%d"]


def parse_dates(s: pd.Series, account_timezone: str | None = None
                ) -> tuple[pd.Series, pd.Series, set[str]]:
    """Parse account-local dates from whatever the export used.

    Returns (dates, tz_shifted_mask, notes). Dates are tz-naive midnight timestamps.

    - DD/MM/YYYY vs MM/DD/YYYY is decided per *file*: if any first part > 12 it is DMY, if any
      second part > 12 it is MDY, otherwise DMY (the agencies here are in India/UK) with a note.
    - Timestamps with a non-midnight time are the signature of a report stamped in UTC: local
      midnight in Dubai (UTC+4) prints as "20:00:00" the previous day. If converting to the
      account timezone lands exactly on midnight we correct the date and flag the row.
    """
    notes: set[str] = set()
    txt = pd.Series([None if pd.isna(v) else str(v).strip() for v in s], index=s.index,
                    dtype=object)
    present = txt.dropna()
    present = present[present != ""]
    tz_shifted = pd.Series(False, index=s.index)
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[us]")
    if present.empty:
        return out, tz_shifted, notes

    if present.str.match(_ISO_DATE).all():
        out = pd.to_datetime(txt, format="%Y-%m-%d", errors="coerce")
    elif present.str.match(_ISO_DT).all():
        ts = pd.to_datetime(txt.str.replace("T", " ").str.rstrip("Z"), errors="coerce",
                            format="mixed")
        non_midnight = ts.notna() & (ts != ts.dt.normalize())
        if non_midnight.any() and account_timezone:
            local = ts.dt.tz_localize("UTC").dt.tz_convert(account_timezone).dt.tz_localize(None)
            fixable = non_midnight & (local == local.dt.normalize())
            if fixable.any():
                notes.add("utc_timestamps_shifted_to_account_tz")
                ts = ts.where(~fixable, local)
                tz_shifted = fixable
            if (non_midnight & ~fixable).any():
                notes.add("non_midnight_timestamps_truncated")
        out = ts.dt.normalize()
    elif present.str.match(_SLASH).all():
        parts = present.str.extract(_SLASH).astype(int)
        if (parts[0] > 12).any():
            fmt = "%d/%m/%Y"
            notes.add("dmy_dates")
        elif (parts[1] > 12).any():
            fmt = "%m/%d/%Y"
            notes.add("mdy_dates")
        else:
            fmt = "%d/%m/%Y"
            notes.add("ambiguous_slash_dates_assumed_dmy")
        out = pd.to_datetime(txt, format=fmt, errors="coerce")
    else:
        best, best_ok = None, -1
        for fmt in _TEXT_FORMATS:
            parsed = pd.to_datetime(txt, format=fmt, errors="coerce")
            if parsed.notna().sum() > best_ok:
                best, best_ok = parsed, int(parsed.notna().sum())
        if best_ok <= 0:
            best = pd.to_datetime(txt, errors="coerce", format="mixed", dayfirst=True)
        notes.add("text_dates")
        out = best
    return out.astype("datetime64[us]"), tz_shifted, notes


def clean_campaign_name(name: object) -> str | None:
    """Trim and collapse whitespace, NFC-normalise. Emoji are kept: they are part of the name
    the client recognises, and stripping them could merge two distinct campaigns."""
    if name is None or (isinstance(name, float) and np.isnan(name)):
        return None
    out = re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(name))).strip()
    return out or None


def _derived_campaign_id(name: str) -> str:
    return "derived_" + hashlib.md5(name.encode()).hexdigest()[:12]


def row_hash(df: pd.DataFrame) -> pd.Series:
    """md5 of the natural key + measured values: identical rows hash identically across runs."""
    def fmt(v: float, nd: int) -> str:
        return "" if pd.isna(v) else f"{v:.{nd}f}"

    keys = zip(df["date"].dt.strftime("%Y-%m-%d"), df["client_id"], df["platform"],
               df["campaign_id"], df["currency_native"], df["spend_native"],
               df["impressions"], df["clicks"], df["conversions"], df["conversion_value"],
               strict=True)
    return pd.Series([
        hashlib.md5("|".join([d, c, p, k, cur, fmt(s, 2), str(int(i)), str(int(cl)),
                              fmt(cv, 4), fmt(v, 2)]).encode()).hexdigest()
        for d, c, p, k, cur, s, i, cl, cv, v in keys
    ], index=df.index, dtype=object)


# ---------------------------------------------------------------------------------------------
# Dedupe + naming (also used across files by load.py)
# ---------------------------------------------------------------------------------------------
def _recency_sorted(df: pd.DataFrame) -> pd.DataFrame:
    pulled = pd.to_datetime(df["_pulled_at"], utc=True, errors="coerce").astype(
        "datetime64[us, UTC]")
    never = pd.Timestamp("1970-01-01", tz="UTC")  # no pull timestamp sorts as oldest
    return df.assign(_pulled_sort=pulled.fillna(never)) \
        .sort_values(["_pulled_sort", "_order"], kind="stable")


def dedupe_latest(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Keep the most recently pulled row per natural key (DATA_SPEC §5).

    Why the latest pull wins: platforms restate recent days as attribution windows close
    (a 7-day click window keeps adding conversions for a week), so a re-pull is more complete.
    Ties (no `_pulled_at`) fall back to file/row order. Returns (kept, dropped).
    """
    if df.empty:
        return df, df.iloc[0:0]
    ordered = _recency_sorted(df)
    dup = ordered.duplicated(NATURAL_KEY, keep="last")
    kept = ordered[~dup].drop(columns="_pulled_sort").sort_index()
    dropped = ordered[dup].drop(columns="_pulled_sort").sort_index()
    return kept, dropped


def apply_latest_names(df: pd.DataFrame) -> pd.DataFrame:
    """Latest cleaned name wins per campaign_id, so a mid-period rename (same id) reports as
    one campaign under its current name. `campaign_name_raw` keeps what each row said."""
    if df.empty:
        return df
    ordered = _recency_sorted(df).sort_values(["date", "_pulled_sort", "_order"], kind="stable")
    latest = ordered.groupby(["client_id", "platform", "campaign_id"])["_clean_name"].last()
    keys = pd.MultiIndex.from_frame(df[["client_id", "platform", "campaign_id"]])
    return df.assign(campaign_name=latest.reindex(keys).to_numpy())


# ---------------------------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------------------------
def normalize_frame(
    df: pd.DataFrame,
    platform: str,
    client_id: str,
    source_file: str,
    *,
    account_timezone: str | None = None,
    decimal_comma: bool | None = None,
    fx: FxTable | None = None,
    ingested_at: datetime | None = None,
    handled: set[str] | None = None,
) -> NormalizeResult:
    """Normalize one canonical-input frame (one file or one upload) to `fct_ad_daily`.

    Rows that cannot be loaded go to `rejected` with a reason; nothing is silently dropped,
    so `rows_in == loaded + rejected + deduped` always holds (row_count_reconciliation).
    """
    if client_id not in CLIENTS:
        raise ValueError(f"unknown client_id {client_id!r}")
    client = CLIENTS[client_id]
    fx = fx or default_fx_table()
    ingested_at = ingested_at or datetime.now(UTC).replace(tzinfo=None)
    notes: set[str] = set(handled or ())

    d = df.copy().reset_index(drop=True)
    for col in [*CANONICAL_INPUT, "_pulled_at", "_reject_reason"]:
        if col not in d.columns:
            d[col] = None
    if "_row_number" not in d.columns:
        d["_row_number"] = np.arange(1, len(d) + 1)
    stats = NormalizeStats(source_file=source_file, platform=platform, client_id=client_id,
                           rows_in=len(d))
    reason = pd.Series([r if isinstance(r, str) and r else None for r in d["_reject_reason"]],
                       index=d.index, dtype=object)

    def reject(mask: pd.Series, why: str) -> None:
        nonlocal reason
        reason = reason.where(~(mask & reason.isna()), why)

    # 1. Summary/total rows from UI exports ("Total", "Results") are not data.
    names_raw = d["campaign_name"]
    clean = pd.Series([clean_campaign_name(v) for v in names_raw], index=d.index, dtype=object)
    cid = pd.Series([None if pd.isna(v) or str(v).strip() == "" else str(v).strip()
                     for v in d["campaign_id"]], index=d.index, dtype=object)
    is_summary = clean.fillna("").str.lower().isin(SUMMARY_NAMES) | clean.fillna("") \
        .str.lower().str.startswith("results from")
    reject(is_summary & cid.isna(), "summary_row")

    # 2. Dates (account-local), incl. DMY and UTC-stamped exports.
    account = find_account(client_id, platform, None)
    tz = account_timezone or (account.timezone if account else client.timezone)
    dates, tz_shifted, date_notes = parse_dates(d["date"], tz)
    notes |= date_notes
    reject(dates.isna(), "invalid_date")

    # 3. Campaign identity. Uploads may lack ids: derive a stable one from the cleaned name.
    derived = cid.isna() & clean.notna()
    cid = cid.where(~derived, clean.map(lambda n: _derived_campaign_id(n) if n else None))
    if derived.any() and not is_summary[derived].all():
        notes.add("campaign_id_derived_from_name")
    reject(cid.isna(), "missing_campaign")

    # 4. Numbers.
    num_cols = ["spend", "impressions", "clicks", "conversions", "conversion_value"]
    if decimal_comma is None:
        decimal_comma = detect_decimal_comma([d[c] for c in num_cols])
    parsed: dict[str, pd.Series] = {}
    for c in num_cols:
        parsed[c], n = parse_numbers(d[c], decimal_comma)
        notes |= n
    reject(parsed["spend"].isna(), "null_spend")
    reject(parsed["impressions"].isna(), "null_impressions")

    # ---- split rejected / kept -----------------------------------------------------------
    rej_mask = reason.notna()
    rejected = pd.DataFrame({
        "source_file": source_file,
        "row_number": d.loc[rej_mask, "_row_number"].astype("int64"),
        "reason": reason[rej_mask],
        "campaign_id": cid[rej_mask],
        "campaign_name": names_raw[rej_mask].astype(object),
        "date_raw": d.loc[rej_mask, "date"].astype(object).map(lambda v: None if pd.isna(v)
                                                                 else str(v)),
        "spend_raw": d.loc[rej_mask, "spend"].astype(object).map(lambda v: None if pd.isna(v)
                                                                   else str(v)),
    }, columns=REJECTED_COLUMNS).reset_index(drop=True)
    stats.rejected = int(rej_mask.sum())
    stats.rejected_reasons = {k: int(v) for k, v in reason[rej_mask].value_counts()
                              .sort_index().items()}

    keep = ~rej_mask
    k = d[keep]
    flags: list[list[str]] = [[] for _ in range(int(keep.sum()))]

    def flag(mask: pd.Series, name: str) -> None:
        for i, m in enumerate(mask.to_numpy()):
            if m:
                flags[i].append(name)

    out = pd.DataFrame(index=k.index)
    out["date"] = dates[keep]
    out["client_id"] = client_id
    out["platform"] = platform
    acct_ids = k["account_id"].map(lambda v: None if pd.isna(v) or str(v).strip() == ""
                                   else str(v).strip())
    out["account_id"] = acct_ids.fillna(account.account_id if account else "unknown")
    out["campaign_id"] = cid[keep]
    out["_clean_name"] = clean[keep].fillna(cid[keep])
    out["campaign_name_raw"] = names_raw[keep].map(lambda v: None if pd.isna(v) else str(v))
    chan = k["channel_type"].map(lambda v: None if pd.isna(v) or str(v).strip() == ""
                                 else str(v).strip().upper())
    out["channel_type"] = chan.fillna(DEFAULT_CHANNEL.get(platform, "UNKNOWN"))

    # 5. Currency: the account master wins over what the file declares (see registry.py).
    declared = k["currency"].map(lambda v: None if pd.isna(v) or str(v).strip() == ""
                                 else str(v).strip().upper())
    master = account.currency if account else None
    native = pd.Series(master, index=k.index, dtype=object) if master else declared.fillna(
        client.reporting_currency)
    mismatch = declared.notna() & (declared != native)
    flag(mismatch, "currency_mismatch")
    stats.currency_master = master
    declared_set = sorted(declared.dropna().unique().tolist())
    stats.currency_declared = ",".join(declared_set) if declared_set else None

    spend_native = parsed["spend"][keep]
    out["spend_native"] = spend_native
    out["currency_native"] = native
    rates = pd.Series(np.nan, index=k.index)
    fallback = pd.Series(False, index=k.index)
    for ccy in native.dropna().unique():
        m = native == ccy
        r, fb = fx.rates(out.loc[m, "date"], ccy, client.reporting_currency)
        rates[m], fallback[m] = r.to_numpy(), fb.to_numpy()
    flag(fallback, "fx_rate_fallback")
    out["fx_rate"] = rates
    out["spend"] = spend_native * rates

    out["impressions"] = parsed["impressions"][keep].round().astype("int64")
    clicks = parsed["clicks"][keep]
    flag(clicks.isna(), "clicks_missing_set_zero")
    out["clicks"] = clicks.fillna(0).round().astype("int64")
    # Platforms omit zero-valued conversion actions, so a missing count means zero.
    out["conversions"] = parsed["conversions"][keep].fillna(0.0)
    if client.tracks_revenue:
        out["conversion_value"] = parsed["conversion_value"][keep].fillna(0.0) * rates
    else:
        out["conversion_value"] = np.nan  # lead-gen: no revenue, NULL rather than 0
    attr = k["attribution_window"].map(lambda v: None if pd.isna(v) or str(v).strip() == ""
                                       else str(v).strip())
    out["attribution_window"] = attr.fillna(
        account.attribution_window if account else DEFAULT_ATTRIBUTION.get(platform, "unknown"))
    out["source_file"] = source_file
    out["_pulled_at"] = k["_pulled_at"]
    out["_order"] = k["_row_number"].astype("int64")

    # 6. Row-level flags (kept but marked; the DQ checks count them).
    flag(out["spend"] < 0, "negative_spend")
    flag(out["clicks"] > out["impressions"], "clicks_gt_impressions")
    flag(tz_shifted[keep], "tz_shift_corrected")
    flag(derived[keep], "campaign_id_derived")
    out["dq_flags"] = flags

    # 7. Dedupe within this frame, then latest-name-wins, hash and lineage.
    kept, dropped = dedupe_latest(out)
    stats.deduped = len(dropped)
    if len(dropped):
        notes.add("duplicates_resolved_by_latest_pull")
    kept = apply_latest_names(kept)
    kept["row_hash"] = row_hash(kept)
    kept["ingested_at"] = pd.Timestamp(ingested_at)
    stats.loaded = len(kept)
    stats.handled = sorted(notes)
    frame = kept[[*SCHEMA_COLUMNS, "_pulled_at", "_order", "_clean_name"]].reset_index(drop=True)
    return NormalizeResult(frame, rejected, stats)


def rejected_to_json(rejected: pd.DataFrame) -> list[dict]:
    return json.loads(rejected.to_json(orient="records"))
