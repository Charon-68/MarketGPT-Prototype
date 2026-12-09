"""Write generated truth into each platform's *native* raw export format (DATA_SPEC §4, ADR-008).

The point is to make the normalizers earn their keep: every platform names, types and dates
things differently, and real exports arrive dirty. The mess plan (`GeneratedData.mess`) says
exactly where each of the nine mess cases is injected, so tests can prove each is handled.

Output is byte-for-byte deterministic (files are committed to git, so they must not churn).
"""
from __future__ import annotations

import csv
import io
import json
import shutil
from pathlib import Path

import numpy as np
import pandas as pd

from app.pipeline.generate import GeneratedData, rng_for
from app.pipeline.registry import ACCOUNTS

RAW_PLATFORM_DIRS = ("meta", "google", "tiktok")


def _money(x: float) -> str:
    return f"{x:.2f}"


def _write_text(path: Path, text: str, encoding: str = "utf-8") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding=encoding, newline="") as fh:
        fh.write(text)
    return path


def _pulled_at(day: pd.Timestamp, rng: np.random.Generator) -> str:
    """Our connector pulls yesterday's data each morning (06:00–06:59 UTC)."""
    minute = int(rng.integers(0, 60))
    return (day + pd.Timedelta(days=1)).strftime("%Y-%m-%d") + f"T06:{minute:02d}:00Z"


def _rows(gen: GeneratedData, client_id: str, platform: str) -> pd.DataFrame:
    ad = gen.ad_daily
    sub = ad[(ad.client_id == client_id) & (ad.platform == platform)]
    return sub.sort_values(["date", "campaign_id"], ignore_index=True)


# ---------------------------------------------------------------------------------------------
# Meta
# ---------------------------------------------------------------------------------------------
def _meta_record(r, *, declared_currency: str, conv_scale: float = 1.0,
                 pulled_at: str, rng: np.random.Generator) -> dict:
    """One Marketing API Insights row (level=campaign, time_increment=1).

    Quirks reproduced on purpose:
    - every numeric field is a JSON *string* ("1234.56");
    - `account_id` has no "act_" prefix in Insights, unlike everywhere else in the Graph API;
    - `clicks` counts ALL clicks (likes, profile taps, "see more"); link clicks are separate in
      `inline_link_clicks` and inside `actions` as `link_click`;
    - zero-valued actions are omitted from `actions`, and `actions` is omitted entirely when
      nothing happened.
    """
    account = ACCOUNTS[(r.client_id, "meta")]
    clicks_all = int(r.clicks + rng.binomial(int(r.impressions), 0.007))
    conv = round(r.conversions * conv_scale)
    value = r.conversion_value_native * conv_scale
    event = account.conversion_event
    actions = []
    if r.clicks > 0:
        actions.append({"action_type": "link_click", "value": str(int(r.clicks))})
        actions.append({"action_type": "landing_page_view",
                        "value": str(int(r.clicks * 0.78))})
    if conv > 0:
        actions.append({"action_type": event, "value": str(conv)})
        if event == "offsite_conversion.fb_pixel_purchase":
            actions.append({"action_type": "omni_purchase", "value": str(conv)})
        elif event == "lead":
            actions.append({"action_type": "onsite_conversion.lead_grouped", "value": str(conv)})
    rec = {
        "account_id": account.account_id.removeprefix("act_"),
        "account_currency": declared_currency,
        "account_timezone_name": account.timezone,
        "campaign_id": r.campaign_id,
        "campaign_name": r.campaign_name_raw,
        "date_start": r.date.strftime("%Y-%m-%d"),
        "date_stop": r.date.strftime("%Y-%m-%d"),
        "spend": _money(r.spend_native),
        "impressions": str(int(r.impressions)),
        "clicks": str(clicks_all),
        "inline_link_clicks": str(int(r.clicks)),
    }
    if actions:
        rec["actions"] = actions
    if conv > 0 and not np.isnan(value):
        rec["action_values"] = [{"action_type": event, "value": _money(value)}]
    rec["attribution_setting"] = "7d_click_1d_view"
    rec["_pulled_at"] = pulled_at
    return rec


def _jsonl(records: list[dict]) -> str:
    return "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in records)


def write_meta(gen: GeneratedData, raw: Path) -> list[Path]:
    mess = gen.mess
    out: list[Path] = []
    dup = mess["1_duplicate_repull"]
    dup_dates = set(dup["dates"])
    neg = mess["5_null_and_negative_spend"]["negative_spend"]
    missing = set(mess["6_missing_days"]["dates"])

    for client_id in ("lumen", "northwind", "kora"):
        rows = _rows(gen, client_id, "meta")
        rng = rng_for("raw", client_id, "meta")
        master_ccy = ACCOUNTS[(client_id, "meta")].currency
        main, sep_gbp, repull = [], [], []
        for r in rows.itertuples(index=False):
            ds = r.date.strftime("%Y-%m-%d")
            if client_id == "northwind" and ds in missing:
                continue  # mess 6: the connector silently skipped these days
            pulled = _pulled_at(r.date, rng)
            if client_id == "lumen" and ds in dup_dates:
                # mess 1: first pull had immature attribution; a re-pull days later has the
                # final numbers. Both land in raw; the later _pulled_at must win.
                main.append(_meta_record(r, declared_currency=master_ccy,
                                         conv_scale=0.88, pulled_at=pulled, rng=rng))
                repull.append(_meta_record(r, declared_currency=master_ccy,
                                           pulled_at=dup["pulled_at"], rng=rng))
                continue
            if client_id == "kora" and r.date.month == 9:
                # mess 7: this backfill declared GBP although the account is billed in USD.
                sep_gbp.append(_meta_record(r, declared_currency="GBP",
                                            pulled_at="2026-10-01T09:30:00Z", rng=rng))
                continue
            main.append(_meta_record(r, declared_currency=master_ccy,
                                     pulled_at=pulled, rng=rng))

        if client_id == "lumen":
            # mess 5b: refund adjustment booked after the Diwali flight ended.
            account = ACCOUNTS[("lumen", "meta")]
            main.append({
                "account_id": account.account_id.removeprefix("act_"),
                "account_currency": "INR",
                "account_timezone_name": account.timezone,
                "campaign_id": neg["campaign_id"],
                "campaign_name": "Diwali Sale 🪔 - Advantage+",
                "date_start": neg["date"], "date_stop": neg["date"],
                "spend": _money(neg["spend"]), "impressions": "0", "clicks": "0",
                "inline_link_clicks": "0", "attribution_setting": "7d_click_1d_view",
                "_pulled_at": "2026-11-21T06:05:00Z",
            })
            main.sort(key=lambda d: (d["date_start"], d["campaign_id"]))
            out.append(_write_text(raw / "meta" / "lumen_insights.jsonl", _jsonl(main)))
            out.append(_write_text(raw / "meta" / Path(dup["file"]).name, _jsonl(repull)))
        elif client_id == "kora":
            out.append(_write_text(raw / "meta" / "kora_insights_2026-09.jsonl", _jsonl(sep_gbp)))
            out.append(_write_text(raw / "meta" / "kora_insights.jsonl", _jsonl(main)))
        else:
            out.append(_write_text(raw / "meta" / f"{client_id}_insights.jsonl", _jsonl(main)))

    out.append(write_meta_ui_export(gen, raw))
    return out


def _thousands(x: float, decimals: int = 0) -> str:
    return f"{x:,.{decimals}f}"


def write_meta_ui_export(gen: GeneratedData, raw: Path) -> Path:
    """Chai Point (an MSME) sends Ads Manager UI exports instead of granting API access.

    UI exports differ from the API: human column names, the currency baked into the spend
    header *and* the value ("₹1,234.50"), thousands separators, a UTF-8 BOM, the attribution
    setting spelled out in words, and a trailing summary row (mess case 2).
    """
    rows = _rows(gen, "chaipoint", "meta")
    account = ACCOUNTS[("chaipoint", "meta")]
    rng = rng_for("raw", "chaipoint", "meta")
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    header = ["Reporting starts", "Reporting ends", "Account ID", "Campaign name", "Campaign ID",
              "Amount spent (INR)", "Impressions", "Clicks (all)", "Link clicks", "Results",
              "Result indicator", "Conversion value", "Attribution setting"]
    w.writerow(header)
    for r in rows.itertuples(index=False):
        ds = r.date.strftime("%Y-%m-%d")
        clicks_all = int(r.clicks + rng.binomial(int(r.impressions), 0.007))
        w.writerow([ds, ds, account.account_id.removeprefix("act_"), r.campaign_name_raw,
                    r.campaign_id, "₹" + _thousands(r.spend_native, 2),
                    _thousands(r.impressions), _thousands(clicks_all), _thousands(r.clicks),
                    _thousands(r.conversions), "actions:offsite_conversion.fb_pixel_custom",
                    _thousands(r.conversion_value_native, 2), "7-day click or 1-day view"])
    w.writerow([rows.date.min().strftime("%Y-%m-%d"), rows.date.max().strftime("%Y-%m-%d"), "",
                "Total", "", "₹" + _thousands(rows.spend_native.sum(), 2),
                _thousands(rows.impressions.sum()), "", _thousands(rows.clicks.sum()),
                _thousands(rows.conversions.sum()), "", "", ""])
    return _write_text(raw / "meta" / "chaipoint_ads_manager_export.csv", buf.getvalue(),
                       encoding="utf-8-sig")


# ---------------------------------------------------------------------------------------------
# Google Ads
# ---------------------------------------------------------------------------------------------
GOOGLE_CHANNEL = {"SEARCH": "SEARCH", "PMAX": "PERFORMANCE_MAX", "DISPLAY": "DISPLAY"}
GOOGLE_COLUMNS = ["customer.id", "customer.currency_code", "customer.time_zone", "campaign.id",
                  "campaign.name", "campaign.advertising_channel_type", "segments.date",
                  "metrics.impressions", "metrics.clicks", "metrics.cost_micros",
                  "metrics.conversions", "metrics.conversions_value"]


def _eu_int(x: int) -> str:
    return f"{x:,}".replace(",", ".")


def _eu_dec(x: float) -> str:
    return f"{x:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


def write_google(gen: GeneratedData, raw: Path) -> list[Path]:
    """GAQL-style campaign × day report.

    Quirks: spend arrives as integer `cost_micros` (spend × 1,000,000); conversions are
    fractional under data-driven attribution; lead-gen accounts report conversions_value 0.
    Kora's file was exported from a UK colleague's spreadsheet with a European locale
    (mess case 3), and three Northwind rows came back with an empty cost (mess case 5).
    """
    out = []
    null_rows = {(d["date"], d["campaign_id"]) for d in
                 gen.mess["5_null_and_negative_spend"]["null_spend"]["rows"]}
    for client_id in ("lumen", "northwind", "kora", "chaipoint"):
        rows = _rows(gen, client_id, "google")
        account = ACCOUNTS[(client_id, "google")]
        european = client_id == "kora"
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";" if european else ",", lineterminator="\n")
        w.writerow(GOOGLE_COLUMNS)
        for r in rows.itertuples(index=False):
            ds = r.date.strftime("%Y-%m-%d")
            micros = round(r.spend_native * 1_000_000)
            value = 0.0 if np.isnan(r.conversion_value_native) else r.conversion_value_native
            if european:
                imps, clicks, cost = _eu_int(int(r.impressions)), _eu_int(int(r.clicks)), \
                    _eu_int(micros)
                conv, val = _eu_dec(r.conversions), _eu_dec(value)
            else:
                imps, clicks, cost = str(int(r.impressions)), str(int(r.clicks)), str(micros)
                conv, val = f"{r.conversions:.2f}", f"{value:.2f}"
            if (ds, r.campaign_id) in null_rows:
                cost = ""
            w.writerow([account.account_id, account.currency, account.timezone, r.campaign_id,
                        r.campaign_name_raw, GOOGLE_CHANNEL[r.channel_type], ds, imps, clicks,
                        cost, conv, val])
        out.append(_write_text(raw / "google" / f"{client_id}_google_ads_campaign_daily.csv",
                               buf.getvalue()))
    return out


# ---------------------------------------------------------------------------------------------
# TikTok
# ---------------------------------------------------------------------------------------------
def _tiktok_doc(rows: pd.DataFrame, client_id: str, pulled_at: str, date_fmt,
                rng: np.random.Generator) -> str:
    """Reporting API (BASIC report, AUCTION_CAMPAIGN, dimensions campaign_id × stat_time_day).

    Quirks: all metric values are strings; currency is account-level (top of the document,
    not per row); `ctr` is a percentage string; `conversion` counts the *optimisation event*
    (which includes add-to-carts for some ad groups), while purchases are `complete_payment`
    and purchase value is — despite the name — `total_complete_payment_rate`.
    """
    account = ACCOUNTS[(client_id, "tiktok")]
    items = []
    for r in rows.itertuples(index=False):
        purchases = int(r.conversions)
        extra = int(rng.poisson(0.15 * max(r.expected_conversions, 0)))
        ctr_pct = 100 * r.clicks / r.impressions if r.impressions else 0.0
        items.append({
            "dimensions": {"campaign_id": r.campaign_id, "stat_time_day": date_fmt(r.date)},
            "metrics": {
                "campaign_name": r.campaign_name_raw,
                "spend": _money(r.spend_native),
                "impressions": str(int(r.impressions)),
                "clicks": str(int(r.clicks)),
                "ctr": f"{ctr_pct:.2f}",
                "conversion": str(purchases + extra),
                "complete_payment": str(purchases),
                "total_complete_payment_rate": _money(r.conversion_value_native),
            },
        })
    doc = {
        "advertiser_id": account.account_id,
        "currency": account.currency,
        "_pulled_at": pulled_at,
        "page_info": {"page": 1, "page_size": 1000, "total_number": len(items), "total_page": 1},
        "list": items,
    }
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def write_tiktok(gen: GeneratedData, raw: Path) -> list[Path]:
    out = []
    iso = lambda d: d.strftime("%Y-%m-%d 00:00:00")
    # mess 9: local midnight in Dubai (UTC+4) rendered as a UTC timestamp → previous day 20:00
    utc = lambda d: (d - pd.Timedelta(hours=4)).strftime("%Y-%m-%d %H:%M:%S")
    dmy = lambda d: d.strftime("%d/%m/%Y")
    plans = {
        "lumen": (pd.Timestamp("2026-11-16"), iso, utc, "2026-11-16T07:00:00Z",
                  "2026-12-07T07:00:00Z"),
        "kora": (pd.Timestamp("2026-11-01"), iso, dmy, "2026-11-01T07:00:00Z",
                 "2026-12-07T07:00:00Z"),
    }
    for client_id, (split, fmt1, fmt2, pulled1, pulled2) in plans.items():
        rows = _rows(gen, client_id, "tiktok")
        rng = rng_for("raw", client_id, "tiktok")
        first, second = rows[rows.date < split], rows[rows.date >= split]
        out.append(_write_text(raw / "tiktok" / f"{client_id}_tiktok_report_1.json",
                               _tiktok_doc(first, client_id, pulled1, fmt1, rng)))
        out.append(_write_text(raw / "tiktok" / f"{client_id}_tiktok_report_2.json",
                               _tiktok_doc(second, client_id, pulled2, fmt2, rng)))
    return out


# ---------------------------------------------------------------------------------------------
# Demo upload samples
# ---------------------------------------------------------------------------------------------
def _inr_grouping(x: float) -> str:
    """Indian digit grouping: 1,23,456.70 (lakh/crore), common in Indian agency sheets."""
    neg = x < 0
    whole, frac = f"{abs(x):.2f}".split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups + [tail])
    return ("-" if neg else "") + whole + "." + frac


def write_samples(gen: GeneratedData, samples: Path) -> list[Path]:
    """Two files for the upload demo (T1.7/T2.6): neither matches a known raw format."""
    ad = gen.ad_daily
    last14 = ad.date >= ad.date.max() - pd.Timedelta(days=13)

    kora = ad[(ad.client_id == "kora") & (ad.platform == "tiktok") & last14]
    kora = kora.sort_values(["date", "campaign_name_raw"])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["Campaign name", "By Day", "Cost", "Impressions", "Clicks (destination)",
                "CTR (destination)", "Conversions", "Total complete payment", "Currency"])
    for r in kora.itertuples(index=False):
        ctr = f"{100 * r.clicks / r.impressions:.2f}%" if r.impressions else "0.00%"
        w.writerow([r.campaign_name_raw, r.date.strftime("%Y-%m-%d"), _money(r.spend_native),
                    int(r.impressions), int(r.clicks), ctr, int(r.conversions),
                    _money(r.conversion_value_native), "USD"])
    p1 = _write_text(samples / "tiktok_ui_export_kora.csv", buf.getvalue())

    lumen = ad[(ad.client_id == "lumen") & (ad.platform == "meta") & last14]
    lumen = lumen.sort_values(["date", "campaign_name_raw"])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["Day", "Campaign", "Amount spent (INR)", "Impr.", "Link clicks", "Results",
                "Purchase conv. value"])
    for r in lumen.itertuples(index=False):
        w.writerow([r.date.strftime("%d %b %Y"), r.campaign_name_raw.strip(),
                    _inr_grouping(r.spend_native), int(r.impressions), int(r.clicks),
                    int(r.conversions), _inr_grouping(r.conversion_value_native)])
    p2 = _write_text(samples / "agency_custom_export.csv", buf.getvalue())
    return [p1, p2]


# ---------------------------------------------------------------------------------------------
# Ground truth
# ---------------------------------------------------------------------------------------------
def write_ground_truth(gen: GeneratedData, gt: Path) -> list[Path]:
    def dump(name: str, obj) -> Path:
        return _write_text(gt / name, json.dumps(obj, ensure_ascii=False, indent=2) + "\n")

    return [
        dump("curves.json", {"seed": 42, "note": "True response curves used by the generator. "
                             "Spend in the client's reporting currency.", "curves": gen.curves}),
        dump("anomalies.json", {"seed": 42, "anomalies": gen.anomalies}),
        dump("mess_manifest.json", gen.mess),
    ]


def write_all(gen: GeneratedData, data_dir: Path) -> dict[str, list[Path]]:
    """(Re)write raw files, samples and ground truth. The raw dir is wiped first so a rebuild
    never leaves stale files behind (idempotent)."""
    raw = data_dir / "raw"
    for sub in RAW_PLATFORM_DIRS:
        shutil.rmtree(raw / sub, ignore_errors=True)
    return {
        "raw": write_meta(gen, raw) + write_google(gen, raw) + write_tiktok(gen, raw),
        "samples": write_samples(gen, data_dir / "samples"),
        "ground_truth": write_ground_truth(gen, data_dir / "ground_truth"),
    }

