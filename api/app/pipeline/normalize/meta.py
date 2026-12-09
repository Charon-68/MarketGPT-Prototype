"""Meta (Facebook/Instagram) readers: Marketing API Insights JSONL and Ads Manager UI CSV.

Meta quirks handled here (see also DATA_DICTIONARY):
- **Clicks = `inline_link_clicks`, not `clicks`.** Meta's `clicks` counts every click on the
  ad (likes, comments, profile taps, "see more"). Google and TikTok clicks are clicks that take
  the user somewhere, so only link clicks are comparable for CTR/CPC.
- **Conversions live inside `actions`**, a list of {action_type, value}. Which action counts
  depends on the client's objective (purchase / lead / custom store order), so we read the
  account's configured `conversion_event` from the account master. Zero-valued actions are
  omitted by the API, and `actions` disappears entirely on days with no activity.
- **`account_id` has no "act_" prefix** in Insights rows, while the rest of the Graph API (and
  our account master) uses "act_<id>". We canonicalise to "act_<id>".
- **Everything is a string** ("1234.56"); the core parser handles it.
- **UI exports** use human headers, put the currency in the spend header and sometimes in the
  value ("₹1,234.50"), add a UTF-8 BOM, spell out the attribution setting and append a
  summary row. Rows spanning more than one day are aggregates, never daily data.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pandas as pd

from app.pipeline.registry import ACCOUNTS_BY_ID, find_account

CONVERSION_EVENT_PRIORITY = [
    "offsite_conversion.fb_pixel_purchase", "purchase", "omni_purchase", "lead",
    "offsite_conversion.fb_pixel_lead", "offsite_conversion.fb_pixel_custom",
]
UI_ATTRIBUTION = {
    "7-day click or 1-day view": "7d_click_1d_view",
    "7-day click": "7d_click",
    "1-day click": "1d_click",
    "28-day click or 1-day view": "28d_click_1d_view",
}


def canonical_account_id(raw: object) -> str | None:
    if raw is None or (isinstance(raw, float) and pd.isna(raw)) or str(raw).strip() == "":
        return None
    s = str(raw).strip()
    return s if s.startswith("act_") else f"act_{s}"


def _action_value(actions: list | None, event: str | None) -> str | None:
    """Pick the conversion count/value for the client's event from a Meta actions list."""
    if not actions:
        return None
    by_type = {a.get("action_type"): a.get("value") for a in actions}
    if event:
        return by_type.get(event)
    for e in CONVERSION_EVENT_PRIORITY:  # unknown account: best-effort priority order
        if e in by_type:
            return by_type[e]
    return None


def read_meta_jsonl(path: Path) -> tuple[pd.DataFrame, dict]:
    """Read an Insights JSONL pull into a canonical-input frame (+ file-level metadata)."""
    records = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                records.append(json.loads(line))
    rows = []
    for i, r in enumerate(records, start=1):
        acct_id = canonical_account_id(r.get("account_id"))
        acct = ACCOUNTS_BY_ID.get(acct_id or "")
        event = acct.conversion_event if acct else None
        multi_day = r.get("date_start") != r.get("date_stop")
        rows.append({
            "date": r.get("date_start"),
            "campaign_id": r.get("campaign_id"),
            "campaign_name": r.get("campaign_name"),
            "spend": r.get("spend"),
            "impressions": r.get("impressions"),
            "clicks": r.get("inline_link_clicks"),  # NOT `clicks` (all clicks), see module doc
            "conversions": _action_value(r.get("actions"), event),
            "conversion_value": _action_value(r.get("action_values"), event),
            "currency": r.get("account_currency"),
            "account_id": acct_id,
            "channel_type": "SOCIAL",
            "attribution_window": r.get("attribution_setting"),
            "_pulled_at": r.get("_pulled_at"),
            "_row_number": i,
            "_reject_reason": "multi_day_aggregate" if multi_day else None,
            "_account_timezone": r.get("account_timezone_name"),
        })
    df = pd.DataFrame(rows)
    first_acct = df["account_id"].dropna().iloc[0] if len(df) else None
    return df, {"account_id": first_acct, "handled": set()}


_SPEND_HEADER = re.compile(r"^Amount spent \((?P<ccy>[A-Z]{3})\)$")
UI_COLUMN_MAP = {
    "Reporting starts": "date",
    "Account ID": "account_id",
    "Campaign name": "campaign_name",
    "Campaign ID": "campaign_id",
    "Impressions": "impressions",
    "Link clicks": "clicks",
    "Results": "conversions",
    "Conversion value": "conversion_value",
    "Attribution setting": "attribution_window",
}


def read_meta_ui_csv(path: Path) -> tuple[pd.DataFrame, dict]:
    """Read an Ads Manager UI export (one row per campaign per day)."""
    raw = pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    df = pd.DataFrame({"_row_number": range(1, len(raw) + 1)})
    handled = {"ui_export_headers"}
    currency = None
    for col in raw.columns:
        m = _SPEND_HEADER.match(col.strip())
        if m:
            df["spend"] = raw[col].to_numpy()
            currency = m.group("ccy")
        elif col in UI_COLUMN_MAP:
            df[UI_COLUMN_MAP[col]] = raw[col].to_numpy()
    df["currency"] = currency
    df["account_id"] = df.get("account_id", pd.Series(dtype=object)).map(canonical_account_id)
    df["channel_type"] = "SOCIAL"
    if "attribution_window" in df:
        df["attribution_window"] = df["attribution_window"].map(
            lambda v: UI_ATTRIBUTION.get(v, v or None))
    # "Results" only means conversions if the result indicator is the client's event.
    acct_id = df["account_id"].dropna()
    acct = ACCOUNTS_BY_ID.get(acct_id.iloc[0]) if len(acct_id) else None
    if "Result indicator" in raw.columns and acct is not None and acct.conversion_event:
        wrong = (raw["Result indicator"] != "") & (
            raw["Result indicator"] != f"actions:{acct.conversion_event}")
        df.loc[wrong.to_numpy(), "conversions"] = None
    # Rows covering more than one day are summary rows (e.g. the trailing "Total").
    if "Reporting ends" in raw.columns:
        multi = (raw["Reporting ends"] != raw["Reporting starts"]).to_numpy()
        df["_reject_reason"] = [("summary_row" if m else None) for m in multi]
        if multi.any():
            handled.add("summary_row_removed")
    return df, {"account_id": acct.account_id if acct else None, "handled": handled}


def read_meta_file(path: Path) -> tuple[pd.DataFrame, dict]:
    if path.suffix.lower() == ".csv":
        return read_meta_ui_csv(path)
    return read_meta_jsonl(path)


def resolve_client(meta: dict, path: Path) -> str | None:
    acct = find_account(None, "meta", meta.get("account_id"))
    return acct.client_id if acct else None
