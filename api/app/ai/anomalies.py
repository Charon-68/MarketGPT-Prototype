"""Anomaly engine (ADR-011, AI_SPEC §4): robust statistics find it, arithmetic
explains it, the LLM (optionally) phrases it.

Detection, per client x platform x metric:
  1. Daily series of the metric (ratios are ratios of daily sums).
  2. Remove day-of-week seasonality: divide by the series' weekday factor
     (median of that weekday / overall median).
  3. Baseline = rolling median of the previous 28 adjusted days (strictly past,
     so a spike can't hide itself); spread = 1.4826 x rolling MAD.
  4. Robust z = (x - baseline) / spread. Flag |z| >= 3.5 when the day has enough
     volume (>= 1,000 impressions; CPA/ROAS also need >= 5 conversions in the baseline).
  5. Consecutive flagged days with the same direction merge into one alert.

Severity: critical if |z| >= 6 or the money at stake >= 20% of a normal day's
spend; high if |z| >= 4.5; else medium.

Driver decomposition (deterministic): CPA = CPC / CVR, conversions = clicks x CVR,
spend = impressions x CPM / 1000, ROAS = revenue / spend. Each component's change
vs baseline is computed in SQL-equivalent pandas and returned as facts.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app import db
from app.config import settings

Z_FLAG = 3.5
Z_SINGLE_DAY = 5.0
SHIFT_DAYS = 5
SHIFT_MEAN_Z = 2.0  # a one-day blip needs stronger evidence than a sustained shift
WINDOW = 28
MIN_IMPRESSIONS = 1000
MIN_BASE_CONVERSIONS = 8  # per day; below this CPA/ROAS swings are Poisson noise
# Materiality: statistically unusual but commercially trivial moves are not alerts.
MIN_CHANGE = {"spend": 0.30, "cpm": 0.20, "ctr": 0.15, "conversions": 0.25, "cpa": 0.25, "roas": 0.20}
# Planned promotions (agency calendar). Spend/CPM surges inside them are expected, not alerts.
EVENTS = [
    {"name": "Diwali", "start": "2026-11-03", "end": "2026-11-13", "clients": ["lumen", "chaipoint"]},
    {"name": "Black Friday / Cyber Monday", "start": "2026-11-26", "end": "2026-12-01",
     "clients": ["kora", "lumen"]},
]
GOOD_DIRECTION = {"spend": "neutral", "ctr": "up", "cpa": "down", "conversions": "up", "cpm": "down", "roas": "up"}
LABEL = {"spend": "Spend", "ctr": "CTR", "cpa": "CPA", "conversions": "Conversions", "cpm": "CPM", "roas": "ROAS"}
FORMAT = {"spend": "currency", "ctr": "pct", "cpa": "currency2", "conversions": "number", "cpm": "currency2",
          "roas": "ratio", "cpc": "currency2", "cvr": "pct", "clicks": "int", "impressions": "int",
          "revenue": "currency"}
# Committed with the demo cache so the deployed app shows explanations without a live call.
CACHE_PATH = Path(__file__).with_name("demo_cache") / "anomaly_explanations.json"


def _daily() -> pd.DataFrame:
    rows = db.fetch(
        """
        SELECT client_id, platform, date, SUM(spend) AS spend, SUM(impressions) AS impressions,
               SUM(clicks) AS clicks, SUM(conversions) AS conversions, SUM(conversion_value) AS revenue
        FROM fct_ad_daily GROUP BY ALL ORDER BY client_id, platform, date
        """
    )
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    for c in ["spend", "impressions", "clicks", "conversions", "revenue"]:
        df[c] = pd.to_numeric(df[c], errors="coerce").astype(float)
    return df


def _metric_series(g: pd.DataFrame, metric: str) -> pd.Series:
    with np.errstate(divide="ignore", invalid="ignore"):
        if metric == "spend":
            s = g["spend"]
        elif metric == "conversions":
            s = g["conversions"]
        elif metric == "ctr":
            s = g["clicks"] / g["impressions"].replace(0, np.nan)
        elif metric == "cpm":
            s = 1000 * g["spend"] / g["impressions"].replace(0, np.nan)
        elif metric == "cpa":
            s = g["spend"] / g["conversions"].replace(0, np.nan)
        elif metric == "roas":
            s = g["revenue"] / g["spend"].replace(0, np.nan)
        else:
            raise ValueError(metric)
    return s.astype(float)


def _robust_z(s: pd.Series, dow: pd.Series) -> tuple[pd.Series, pd.Series, pd.Series]:
    """Weekday-adjusted rolling-median robust z. Returns (z, baseline_in_raw_units, adjusted)."""
    overall = s.median()
    factor = s.groupby(dow).transform("median") / overall if overall and overall > 0 else pd.Series(1.0, s.index)
    factor = factor.replace(0, np.nan).fillna(1.0)
    adj = s / factor
    past = adj.shift(1)
    med = past.rolling(WINDOW, min_periods=14).median()
    # MAD of each trailing window around that window's own median (not a rolling median
    # of residuals, which would need 2 x WINDOW days of history before the first score).
    mad = past.rolling(WINDOW, min_periods=14).apply(
        lambda x: np.nanmedian(np.abs(x - np.nanmedian(x))), raw=True)
    spread = (1.4826 * mad).clip(lower=0.03 * med.abs())  # floor: 3% of baseline avoids divide-by-tiny
    z = (adj - med) / spread
    return z, med * factor, adj


def _pct(a: float, b: float) -> float | None:
    return (a - b) / abs(b) if b not in (0, None) and not np.isnan(b) else None


def detect_all() -> list[dict[str, Any]]:
    df = _daily()
    clients = {c["client_id"]: c for c in db.fetch("SELECT * FROM dim_client")}
    alerts: list[dict[str, Any]] = []
    rejected: dict[tuple[str, str], set[pd.Timestamp]] = {}
    for r in db.fetch("SELECT DISTINCT client_id, platform, date_raw FROM etl_rejected_rows"):
        try:
            rejected.setdefault((r["client_id"], r["platform"]), set()).add(pd.Timestamp(r["date_raw"]))
        except (ValueError, TypeError):
            pass
    for (client_id, platform), g in df.groupby(["client_id", "platform"], sort=True):
        g = g.set_index("date").sort_index()
        full = pd.date_range(g.index.min(), g.index.max(), freq="D")
        g = g.reindex(full)
        has_revenue = (g["revenue"].fillna(0) > 0).any()
        metrics = ["spend", "cpm", "ctr", "conversions", "cpa"] + (["roas"] if has_revenue else [])
        dow = pd.Series(g.index.day_of_week, index=g.index)
        for metric in metrics:
            s = _metric_series(g, metric)
            z, base, _ = _robust_z(s, dow)
            base_conv = g["conversions"].shift(1).rolling(WINDOW, min_periods=14).median()
            ok = (g["impressions"] >= MIN_IMPRESSIONS) & z.notna()
            if metric in ("cpa", "roas"):
                ok &= base_conv >= MIN_BASE_CONVERSIONS
            spike = ok & (z.abs() >= Z_FLAG)
            # Sustained shift: five days that are each only mildly unusual but all lean the same
            # way (mean z >= 2, i.e. ~4.5 sigma for the window mean) are a level change, not noise.
            zc = z.where(ok).clip(-6, 6)
            m5 = zc.rolling(SHIFT_DAYS, min_periods=SHIFT_DAYS).mean()
            same = np.sign(zc).rolling(SHIFT_DAYS, min_periods=SHIFT_DAYS).sum().abs() >= SHIFT_DAYS - 1
            shift_end = (m5.abs() >= SHIFT_MEAN_Z) & same
            shift = pd.Series(False, index=g.index)
            for d in g.index[shift_end.fillna(False)]:
                win = pd.date_range(d - timedelta(days=SHIFT_DAYS - 1), d)
                shift.loc[win] |= (np.sign(zc.loc[win]) == np.sign(m5[d])).fillna(False)
            flagged = spike | shift
            # merge consecutive flagged days with the same sign (allow a 1-day gap)
            days = [d for d in g.index[flagged]]
            groups: list[list[pd.Timestamp]] = []
            for d in days:
                if groups and (d - groups[-1][-1]).days <= 2 and np.sign(z[d]) == np.sign(z[groups[-1][-1]]):
                    groups[-1].append(d)
                else:
                    groups.append([d])
            for grp in groups:
                if len(grp) == 1 and abs(z[grp[0]]) < Z_SINGLE_DAY:
                    continue
                a = _build_alert(client_id, platform, metric, grp, g, s, z, base, clients[client_id])
                a["kind"] = "shift" if bool(shift.loc[grp].any()) and not bool((spike.loc[grp]).all()) else "spike"
                if a["delta_pct"] is None or abs(a["delta_pct"]) < MIN_CHANGE[metric]:
                    continue
                if metric in ("conversions", "cpa", "roas") and not _poisson_ok(a, g, grp):
                    continue
                issue = rejected.get((client_id, platform), set()) & set(pd.date_range(grp[0], grp[-1]))
                if issue:
                    a["data_issue"] = (f"{len(issue)} source row(s) were rejected on this date during "
                                       "ingestion, so this move may be a data gap rather than performance.")
                ev = _event_for(client_id, a["start"], a["end"])
                # Only the *surge* a promotion causes is expected; a conversions drop during a
                # promotion is still news (it is usually tracking, not the promo).
                if ev and metric in ("spend", "cpm", "conversions") and a["direction"] == "up":
                    a.update(expected=True, event=ev, severity="info", severity_rank=0)
                alerts.append(a)
    alerts.sort(key=lambda a: (a["end"], a["severity_rank"], abs(a["z_max"])), reverse=True)
    return alerts


def _poisson_ok(a: dict[str, Any], g: pd.DataFrame, grp: list[pd.Timestamp]) -> bool:
    """Conversion counts are Poisson. Require the window's conversions to differ from what the
    baseline rate predicts by >= 3 sqrt(expected); otherwise a CPA 'spike' on 9 vs 12 leads is noise."""
    span = pd.date_range(grp[0], grp[-1])
    bl_days = [d for d in pd.date_range(grp[0] - timedelta(days=WINDOW), grp[0] - timedelta(days=1)) if d in g.index]
    obs = float(g.loc[span, "conversions"].sum())
    bl = g.loc[bl_days]
    if a["metric"] == "conversions":
        exp = float(bl["conversions"].mean()) * len(span)
    else:  # cpa / roas: expected conversions at the baseline cost per conversion for this window's spend
        cpa = bl["spend"].sum() / bl["conversions"].sum() if bl["conversions"].sum() else np.nan
        exp = float(g.loc[span, "spend"].sum() / cpa) if cpa and not np.isnan(cpa) else np.nan
        if a["metric"] == "roas":  # revenue lift can come from order value, not count: use revenue units
            aov = bl["revenue"].sum() / bl["conversions"].sum() if bl["conversions"].sum() else np.nan
            if aov and not np.isnan(aov):
                obs = float(g.loc[span, "revenue"].sum()) / aov
    if not exp or np.isnan(exp):
        return False
    return abs(obs - exp) >= 3 * np.sqrt(exp)


def _event_for(client_id: str, start: str, end: str) -> str | None:
    for e in EVENTS:
        if client_id in e["clients"] and start <= e["end"] and end >= e["start"]:
            return e["name"]
    return None


def _period_totals(g: pd.DataFrame, days: list[pd.Timestamp]) -> dict[str, float]:
    sub = g.loc[days]
    t = {c: float(sub[c].sum()) for c in ["spend", "impressions", "clicks", "conversions", "revenue"]}
    n = max(len(days), 1)
    with np.errstate(divide="ignore", invalid="ignore"):
        t.update({
            "spend_per_day": t["spend"] / n,
            "conversions_per_day": t["conversions"] / n,
            "ctr": t["clicks"] / t["impressions"] if t["impressions"] else np.nan,
            "cpc": t["spend"] / t["clicks"] if t["clicks"] else np.nan,
            "cvr": t["conversions"] / t["clicks"] if t["clicks"] else np.nan,
            "cpa": t["spend"] / t["conversions"] if t["conversions"] else np.nan,
            "cpm": 1000 * t["spend"] / t["impressions"] if t["impressions"] else np.nan,
            "roas": t["revenue"] / t["spend"] if t["spend"] else np.nan,
        })
    return t


def _build_alert(client_id, platform, metric, grp, g, s, z, base, client) -> dict[str, Any]:
    start, end = grp[0], grp[-1]
    span = list(pd.date_range(start, end, freq="D"))
    baseline_days = [d for d in pd.date_range(start - timedelta(days=WINDOW), start - timedelta(days=1)) if d in g.index]
    cur = _period_totals(g, span)
    bl = _period_totals(g, baseline_days)
    zmax = float(z.loc[grp].abs().max() * np.sign(z.loc[grp].mean()))
    direction = "up" if zmax > 0 else "down"
    gd = GOOD_DIRECTION[metric]
    tone = "neutral" if gd == "neutral" else ("good" if (gd == "up") == (direction == "up") else "bad")
    value = cur["spend_per_day"] if metric == "spend" else cur["conversions_per_day"] if metric == "conversions" else cur[metric]
    baseline = bl["spend_per_day"] if metric == "spend" else bl["conversions_per_day"] if metric == "conversions" else bl[metric]
    delta = _pct(value, baseline)

    # money at stake, in reporting currency over the alert window
    n = len(span)
    if metric == "cpa":
        stake = max(cur["spend"] - cur["conversions"] * bl["cpa"], 0) if not np.isnan(bl["cpa"]) else 0
    elif metric == "spend":
        stake = abs(cur["spend"] - bl["spend_per_day"] * n)
    elif metric == "conversions":
        stake = abs(bl["conversions_per_day"] * n - cur["conversions"]) * (bl["cpa"] if not np.isnan(bl["cpa"]) else 0)
    elif metric == "roas":
        stake = abs(cur["revenue"] - cur["spend"] * bl["roas"]) if not np.isnan(bl["roas"]) else 0
    elif metric == "cpm":
        stake = max(cur["spend"] - cur["impressions"] / 1000 * bl["cpm"], 0) if not np.isnan(bl["cpm"]) else 0
    else:  # ctr: clicks lost x baseline CPC
        stake = abs(cur["impressions"] * (bl["ctr"] - cur["ctr"])) * (bl["cpc"] if not np.isnan(bl["cpc"]) else 0)
    stake_share = stake / (bl["spend_per_day"] or 1)

    if abs(zmax) >= 6 or stake_share >= 0.2:
        severity = "critical"
    elif abs(zmax) >= 4.5:
        severity = "high"
    else:
        severity = "medium"
    if tone == "good":
        severity = "medium" if severity == "critical" else severity

    drivers_spec = {
        "cpa": ["cpc", "cvr"], "conversions": ["clicks", "cvr"], "spend": ["impressions", "cpm"],
        "roas": ["cvr", "cpc"], "ctr": ["impressions", "clicks"], "cpm": ["impressions", "spend"],
    }[metric]
    drivers = []
    for d in drivers_spec:
        cv = cur[d] / n if d in ("clicks", "impressions", "spend") else cur[d]
        bv = bl[d] / max(len(baseline_days), 1) if d in ("clicks", "impressions", "spend") else bl[d]
        drivers.append({"metric": d, "value": _num(cv), "baseline": _num(bv), "delta_pct": _num(_pct(cv, bv)),
                        "per_day": d in ("clicks", "impressions", "spend")})
    main = max(drivers, key=lambda x: abs(x["delta_pct"] or 0)) if drivers else None

    window_start = end - timedelta(days=45)
    series = [
        {"date": d.date().isoformat(), "value": _num(s.get(d)), "baseline": _num(base.get(d)),
         "flagged": d in span}
        for d in pd.date_range(max(window_start, g.index.min()), min(end + timedelta(days=5), g.index.max()))
    ]
    aid = hashlib.md5(f"{client_id}|{platform}|{metric}|{start.date()}".encode()).hexdigest()[:10]
    alert = {
        "id": aid,
        "client_id": client_id,
        "client_name": client["name"],
        "currency": client["reporting_currency"],
        "platform": platform,
        "metric": metric,
        "metric_label": LABEL[metric],
        "format": FORMAT[metric],
        "start": start.date().isoformat(),
        "end": end.date().isoformat(),
        "days": n,
        "direction": direction,
        "tone": tone,
        "z_max": round(zmax, 2),
        "value": _num(value),
        "baseline": _num(baseline),
        "delta_pct": _num(delta),
        "money_at_stake": _num(stake),
        "severity": severity,
        "severity_rank": {"critical": 3, "high": 2, "medium": 1}[severity],
        "drivers": drivers,
        "main_driver": main["metric"] if main else None,
        "series": series,
        "expected": False,
        "event": None,
        "kind": "spike",
        "data_issue": None,
    }
    alert["summary"] = _deterministic_summary(alert)
    return alert


def _num(v: Any) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if np.isnan(f) or np.isinf(f) else f


DRIVER_LABEL = {"cpc": "CPC", "cvr": "conversion rate", "clicks": "clicks", "impressions": "impressions",
                "cpm": "CPM", "spend": "spend"}


def _deterministic_summary(a: dict[str, Any]) -> str:
    """A template explanation built only from facts (no LLM), with {{fact:}} placeholders."""
    word = "rose" if a["direction"] == "up" else "fell"
    s = (f"{a['metric_label']} {word} {{{{fact:{a['id']}.delta_pct}}}} vs its 28-day baseline "
         f"({{{{fact:{a['id']}.value}}}} vs {{{{fact:{a['id']}.baseline}}}}).")
    if a["drivers"]:
        parts = []
        for d in a["drivers"]:
            if d["delta_pct"] is None:
                continue
            moved = abs(d["delta_pct"]) >= 0.1
            parts.append(f"{DRIVER_LABEL.get(d['metric'], d['metric'])} "
                         f"{'moved' if moved else 'was steady at'} {{{{fact:{a['id']}.{d['metric']}.delta_pct}}}}")
        if parts:
            s += " Drivers: " + "; ".join(parts) + "."
    return s


def alert_facts(a: dict[str, Any], prefix: str | None = None) -> list[dict[str, Any]]:
    p = prefix or a["id"]
    ccy = a["currency"]
    facts = [
        {"id": f"{p}.value", "label": f"{a['metric_label']} during alert", "value": a["value"], "format": a["format"],
         "currency": ccy},
        {"id": f"{p}.baseline", "label": f"{a['metric_label']} 28-day baseline", "value": a["baseline"],
         "format": a["format"], "currency": ccy},
        {"id": f"{p}.delta_pct", "label": f"{a['metric_label']} change vs baseline", "value": a["delta_pct"],
         "format": "pct_delta"},
        {"id": f"{p}.z", "label": "robust z-score", "value": a["z_max"], "format": "z"},
        {"id": f"{p}.money_at_stake", "label": "money at stake", "value": a["money_at_stake"], "format": "currency",
         "currency": ccy},
    ]
    for d in a["drivers"]:
        fmt = FORMAT.get(d["metric"], "number")
        facts += [
            {"id": f"{p}.{d['metric']}.value", "label": f"{d['metric']} during alert", "value": d["value"],
             "format": fmt, "currency": ccy},
            {"id": f"{p}.{d['metric']}.baseline", "label": f"{d['metric']} baseline", "value": d["baseline"],
             "format": fmt, "currency": ccy},
            {"id": f"{p}.{d['metric']}.delta_pct", "label": f"{d['metric']} change", "value": d["delta_pct"],
             "format": "pct_delta"},
        ]
    return facts


@lru_cache(maxsize=4)
def _cached(_stamp: float) -> list[dict[str, Any]]:
    return detect_all()


def all_alerts() -> list[dict[str, Any]]:
    stamp = settings.warehouse_path.stat().st_mtime if settings.warehouse_path.exists() else 0
    alerts = _cached(stamp)
    expl = _load_explanations()
    return [{**a, "explanation": expl.get(a["id"])} for a in alerts]


def alerts_for(client_id: str | None = None, since: str | None = None,
               include_expected: bool = False) -> list[dict[str, Any]]:
    out = [a for a in all_alerts() if include_expected or not a.get("expected")]
    if client_id:
        out = [a for a in out if a["client_id"] == client_id]
    if since:
        out = [a for a in out if a["end"] >= since]
    return out


def anomalies_for_tool(client_id: str, since: str | None, call_id: str) -> dict[str, Any]:
    from app.metrics.semantic import data_end_date

    since = since or (data_end_date() - timedelta(days=30)).isoformat()
    alerts = alerts_for(client_id, since)[:8]
    cols = ["alert", "platform", "metric", "start", "end", "direction", "severity", "z", "main_driver"]
    rows, facts = [], []
    for i, a in enumerate(alerts, 1):
        p = f"{call_id}.a{i}"
        rows.append([f"a{i}", a["platform"], a["metric"], a["start"], a["end"], a["direction"], a["severity"],
                     a["z_max"], a["main_driver"]])
        facts += alert_facts(a, p)
    return {"sql": None, "columns": cols, "rows": rows, "facts": facts,
            "resolved_date_range": {"start": since, "end": data_end_date().isoformat()}, "compare_range": None,
            "notes": ["alerts sorted newest first; facts are prefixed by alert (a1, a2, ...)"]}


# --- optional LLM explanations (one batched call, cached by data hash) -------------
def _load_explanations() -> dict[str, Any]:
    if CACHE_PATH.exists():
        try:
            return json.loads(CACHE_PATH.read_text())
        except json.JSONDecodeError:
            return {}
    return {}


EXPLAIN_SCHEMA = {
    "type": "object",
    "properties": {
        "explanations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "text": {"type": "string"},
                               "next_check": {"type": "string"}},
                "required": ["id", "text", "next_check"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["explanations"],
    "additionalProperties": False,
}


def explain_alerts(alerts: list[dict[str, Any]]) -> dict[str, Any]:
    """One batched effort=medium call explaining each alert with fact placeholders only."""
    from app.ai import llm
    from app.ai.prompts import load
    from app.ai.render import render
    from app.ai.verifier import verify

    prompt, version = load("anomaly_explain")
    items = []
    for a in alerts:
        facts = alert_facts(a)
        items.append({
            "id": a["id"], "client": a["client_name"], "platform": a["platform"], "metric": a["metric_label"],
            "window": f"{a['start']} to {a['end']}", "direction": a["direction"], "severity": a["severity"],
            "facts": [{"id": f["id"], "label": f["label"]} for f in facts],
        })
    resp = llm.create(task="anomaly_explain", system=prompt, effort="medium", output_schema=EXPLAIN_SCHEMA,
                      messages=[{"role": "user", "content": json.dumps({"alerts": items})}],
                      prompt_version=version)
    data = json.loads(llm.text_of(resp))
    out = _load_explanations()
    by_id = {a["id"]: a for a in alerts}
    for e in data["explanations"]:
        a = by_id.get(e["id"])
        if not a:
            continue
        facts = {f["id"]: f for f in alert_facts(a)}
        text, _, _ = render(e["text"], facts, a["currency"])
        v = verify(e["text"], text, facts, [])
        out[e["id"]] = {"template": e["text"], "text": text, "next_check": e["next_check"],
                        "verification": v.to_dict(), "prompt_version": version}
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(out, indent=1))
    return out


def recent_days(n: int = 14) -> date:
    from app.metrics.semantic import data_end_date

    return data_end_date() - timedelta(days=n)
