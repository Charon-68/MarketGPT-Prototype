"""TikTok reader: Reporting API (BASIC, AUCTION_CAMPAIGN, campaign_id × stat_time_day) JSON.

TikTok quirks handled here:
- **Currency is account-level**: one `currency` at the top of the document, none per row.
- **`stat_time_day` is a timestamp string** ("2026-11-30 00:00:00"). Exports seen in the wild
  also arrive as DD/MM/YYYY (a UI download re-saved in a UK/India locale) or stamped in UTC
  ("2026-11-29 20:00:00" = local midnight in Dubai). The core date parser detects both; the
  account timezone comes from the account master because the report does not carry it.
- **Purchases are `complete_payment`, purchase value is `total_complete_payment_rate`**
  (despite "rate" in the name it is a currency amount). `conversion` counts the campaign's
  optimisation event, which can include add-to-carts, so it over-states purchases.
- **`ctr` is a percentage string** ("1.01" means 1.01%). We ignore platform-computed ratios
  altogether and recompute them as ratios of sums (ADR-005).
"""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from app.pipeline.registry import find_account


def read_tiktok_json(path: Path) -> tuple[pd.DataFrame, dict]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    items = doc.get("list")
    if items is None:  # the raw API nests the list under "data"
        items = doc.get("data", {}).get("list", [])
    advertiser = str(doc.get("advertiser_id", "")) or None
    acct = find_account(None, "tiktok", advertiser)
    rows = []
    for i, it in enumerate(items, start=1):
        dims, m = it.get("dimensions", {}), it.get("metrics", {})
        purchases = m.get("complete_payment")
        rows.append({
            "date": dims.get("stat_time_day"),
            "campaign_id": dims.get("campaign_id"),
            "campaign_name": m.get("campaign_name"),
            "spend": m.get("spend"),
            "impressions": m.get("impressions"),
            "clicks": m.get("clicks"),
            "conversions": purchases if purchases is not None else m.get("conversion"),
            "conversion_value": m.get("total_complete_payment_rate"),
            "currency": doc.get("currency"),
            "account_id": advertiser,
            "channel_type": "VIDEO",
            "attribution_window": acct.attribution_window if acct else None,
            "_pulled_at": doc.get("_pulled_at"),
            "_row_number": i,
        })
    df = pd.DataFrame(rows)
    return df, {"account_id": advertiser, "handled": set(),
                "account_timezone": acct.timezone if acct else None}


def resolve_client(meta: dict, path: Path) -> str | None:
    acct = find_account(None, "tiktok", meta.get("account_id"))
    return acct.client_id if acct else None
