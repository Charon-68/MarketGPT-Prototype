"""Google Ads reader: GAQL-style campaign × day CSV reports.

Google quirks handled here:
- **Spend is `metrics.cost_micros`**, an integer in millionths of the account currency
  (₹1,234.56 → 1234560000). Divide by 1,000,000.
- **Conversions are fractional** (data-driven attribution splits credit across touchpoints,
  e.g. 3.47). We keep the fraction; never round to an integer.
- **Lead-gen accounts report `conversions_value` = 0**; the core turns that into NULL for
  clients without revenue so ROAS is "not applicable" rather than 0.
- **Locale**: a file saved from a European spreadsheet uses ";" as the delimiter and
  "1.234,56" numbers. We sniff the delimiter from the header and the decimal style from the
  fractional columns, then parse every numeric column with the same convention.
- `advertising_channel_type` PERFORMANCE_MAX is shortened to PMAX in the common schema.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from app.pipeline.normalize.common import detect_decimal_comma, parse_numbers
from app.pipeline.registry import find_account

CHANNEL_MAP = {"SEARCH": "SEARCH", "PERFORMANCE_MAX": "PMAX", "DISPLAY": "DISPLAY",
               "VIDEO": "VIDEO", "SHOPPING": "SHOPPING", "DEMAND_GEN": "DEMAND_GEN"}


def sniff_delimiter(header_line: str) -> str:
    counts = {d: header_line.count(d) for d in (",", ";", "\t")}
    return max(counts, key=counts.get)


def read_google_csv(path: Path) -> tuple[pd.DataFrame, dict]:
    with path.open(encoding="utf-8-sig") as fh:
        header = fh.readline()
    sep = sniff_delimiter(header)
    raw = pd.read_csv(path, sep=sep, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    handled: set[str] = set()
    if sep != ",":
        handled.add(f"delimiter_{'semicolon' if sep == ';' else 'tab'}")

    numeric = ["metrics.impressions", "metrics.clicks", "metrics.cost_micros",
               "metrics.conversions", "metrics.conversions_value"]
    decimal_comma = detect_decimal_comma(
        [raw["metrics.conversions"], raw["metrics.conversions_value"]])
    parsed = {}
    for c in numeric:
        parsed[c], notes = parse_numbers(raw[c], decimal_comma)
        handled |= notes

    df = pd.DataFrame({
        "date": raw["segments.date"].to_numpy(),
        "campaign_id": raw["campaign.id"].to_numpy(),
        "campaign_name": raw["campaign.name"].to_numpy(),
        "spend": (parsed["metrics.cost_micros"] / 1_000_000).to_numpy(),
        "impressions": parsed["metrics.impressions"].to_numpy(),
        "clicks": parsed["metrics.clicks"].to_numpy(),
        "conversions": parsed["metrics.conversions"].to_numpy(),
        "conversion_value": parsed["metrics.conversions_value"].to_numpy(),
        "currency": raw["customer.currency_code"].to_numpy(),
        "account_id": raw["customer.id"].to_numpy(),
        "channel_type": raw["campaign.advertising_channel_type"].map(
            lambda v: CHANNEL_MAP.get(v.strip().upper(), v.strip().upper() or None)).to_numpy(),
        "attribution_window": "30d_click_dda",
        "_row_number": range(1, len(raw) + 1),
    })
    handled.add("cost_micros_to_units")
    acct_ids = df["account_id"].replace("", None).dropna()
    return df, {"account_id": acct_ids.iloc[0] if len(acct_ids) else None, "handled": handled,
                "decimal_comma": decimal_comma}


def resolve_client(meta: dict, path: Path) -> str | None:
    acct = find_account(None, "google", meta.get("account_id"))
    return acct.client_id if acct else None
