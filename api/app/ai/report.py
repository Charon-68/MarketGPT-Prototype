"""Weekly client report (AI_SPEC §5).

1. A deterministic *fact pack* for last week vs the week before: KPIs, platform
   split, best/worst campaigns, anomalies, pacing, the advisor's top move. Every
   number in it comes from the semantic layer and has a fact id.
2. The LLM (effort=medium, structured output) writes the narrative using only
   {{fact:id}} placeholders.
3. Each section is rendered and verified. Without an API key, a template writer
   produces the same structure from the same facts (labelled "template draft").
Reports are cached per client + prompt version (demo_cache/reports.json).
"""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from app import db
from app.ai import llm
from app.ai.anomalies import alert_facts, alerts_for
from app.ai.prompts import load
from app.ai.render import format_value, render, to_markdown_with_chips
from app.ai.verifier import verify
from app.metrics.semantic import DateRange, MetricQuery, run_query

CACHE = Path(__file__).with_name("demo_cache") / "reports.json"
_lock = threading.Lock()

REPORT_SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string"},
        "highlights": {"type": "array", "items": {"type": "string"}},
        "concerns": {"type": "array", "items": {"type": "string"}},
        "next_steps": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["headline", "highlights", "concerns", "next_steps"],
    "additionalProperties": False,
}


def fact_pack(client_id: str) -> dict[str, Any]:
    client = db.fetch("SELECT * FROM dim_client WHERE client_id = ?", [client_id])[0]
    ccy = client["reporting_currency"]
    lw = DateRange(preset="last_week")
    facts: dict[str, dict[str, Any]] = {}
    sections: dict[str, Any] = {}
    sql: dict[str, str] = {}
    with db.cursor() as cur:
        kpis = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "revenue", "roas", "conversions",
                                                                        "cpa", "ctr", "cvr"],
                                          date_range=lw, compare_to="previous_period"), "kpi")
        plat = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "revenue", "roas", "conversions",
                                                                        "cpa"],
                                          dimensions=["platform"], date_range=lw, compare_to="previous_period"),
                         "plat")
        camp = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "roas", "cpa", "conversions"],
                                          dimensions=["campaign_name", "platform"], date_range=lw, limit=40), "camp")
    for r in (kpis, plat, camp):
        for f in r["facts"]:
            facts[f["id"]] = {**f, "sql": r["sql"]}
    sql.update({"kpis": kpis["sql"], "platforms": plat["sql"], "campaigns": camp["sql"]})
    has_revenue = bool(kpis["rows"] and kpis["rows"][0][kpis["columns"].index("revenue")])
    eff = "roas" if has_revenue else "cpa"
    sections["range"] = kpis["resolved_date_range"]
    sections["compare_range"] = kpis["compare_range"]
    sections["kpis"] = dict(zip(kpis["columns"], kpis["rows"][0])) if kpis["rows"] else {}
    sections["platforms"] = [dict(zip(plat["columns"], r)) for r in plat["rows"]]

    # best / worst campaigns with meaningful spend (>= 5% of total)
    ci = camp["columns"].index
    total_spend = sum(r[ci("spend")] or 0 for r in camp["rows"])
    eligible = [r for r in camp["rows"] if (r[ci("spend")] or 0) >= 0.05 * total_spend and r[ci(eff)] is not None]
    ranked = sorted(eligible, key=lambda r: r[ci(eff)], reverse=has_revenue)
    sections["best_campaigns"] = [dict(zip(camp["columns"], r)) for r in ranked[:2]]
    sections["worst_campaigns"] = [dict(zip(camp["columns"], r)) for r in ranked[-2:][::-1]] if len(ranked) > 2 else []

    alerts = alerts_for(client_id, kpis["resolved_date_range"]["start"])
    alerts = [a for a in alerts if a["tone"] != "neutral"][:4]
    sections["alerts"] = []
    for i, a in enumerate(alerts, 1):
        for f in alert_facts(a, f"alert{i}"):
            facts[f["id"]] = f
        sections["alerts"].append({"key": f"alert{i}", "platform": a["platform"], "metric": a["metric_label"],
                                   "start": a["start"], "end": a["end"], "direction": a["direction"],
                                   "tone": a["tone"], "severity": a["severity"], "main_driver": a["main_driver"]})

    from app.routers.analytics import pacing

    p = pacing(client_id)
    facts["pacing.projected_pct"] = {"id": "pacing.projected_pct", "label": "projected month-end spend vs plan",
                                     "value": p["total"]["projected_pct_of_plan"], "format": "pct", "sql": p["sql"][0]}
    facts["pacing.projected"] = {"id": "pacing.projected", "label": "projected month-end spend",
                                 "value": p["total"]["projected_month_end"], "format": "currency", "sql": p["sql"][0]}
    facts["pacing.plan"] = {"id": "pacing.plan", "label": "monthly plan", "value": p["total"]["planned"],
                            "format": "currency", "sql": p["sql"][0]}
    sections["pacing_platforms"] = [{"platform": r["platform"], "projected_pct_of_plan": r["projected_pct_of_plan"]}
                                    for r in p["platforms"]]
    for r in p["platforms"]:
        facts[f"pacing.projected_pct.platform={r['platform']}"] = {
            "id": f"pacing.projected_pct.platform={r['platform']}", "label": f"projected vs plan ({r['platform']})",
            "value": r["projected_pct_of_plan"], "format": "pct"}

    try:
        from app.ai.advisor import advice_for_tool, advise

        adv = advise(client_id)
        for f in advice_for_tool(client_id, "adv")["facts"]:
            facts[f["id"]] = f
        sections["advisor"] = {"moves": adv["moves"], "confidence": adv["confidence"], "outcome": adv["outcome"]}
    except Exception:  # noqa: BLE001 - advisor is optional for the report
        sections["advisor"] = None

    return {"client": client, "currency": ccy, "has_revenue": has_revenue, "eff": eff, "facts": facts,
            "sections": sections, "sql": sql}


def _fact_listing(pack: dict[str, Any]) -> list[dict[str, str]]:
    ccy = pack["currency"]
    return [{"id": fid, "label": f["label"], "display": format_value(f["value"], f["format"], f.get("currency") or ccy)}
            for fid, f in pack["facts"].items()]


def _template_report(pack: dict[str, Any]) -> dict[str, Any]:
    """Deterministic fallback writer: same structure, same facts, no LLM."""
    eff = pack["eff"]
    s = pack["sections"]
    k = s["kpis"]
    up = (k.get(f"{eff}") or 0) >= (k.get(f"{eff}__prev") or 0)
    good = up if eff == "roas" else not up
    headline = (f"{eff.upper()} {'improved' if good else 'worsened'} to {{{{fact:kpi.{eff}}}}} "
                f"({{{{fact:kpi.{eff}.delta_pct}}}} week on week) on {{{{fact:kpi.spend}}}} spend.")
    highlights = []
    for c in s["best_campaigns"]:
        cid = f"camp.{eff}.campaign_name={_slug(c['campaign_name'])}.platform={c['platform']}"
        if cid in pack["facts"]:
            highlights.append(f"`{c['campaign_name'].strip()}` led on {eff.upper()} at {{{{fact:{cid}}}}}.")
    for a in s["alerts"]:
        if a["tone"] == "good":
            highlights.append(f"{a['metric']} on {_platform(a['platform'])} moved {{{{fact:{a['key']}.delta_pct}}}} "
                              f"vs baseline ({a['start']} to {a['end']}).")
    if pack["has_revenue"]:
        highlights.append("Revenue was {{fact:kpi.revenue}} ({{fact:kpi.revenue.delta_pct}} week on week).")
    else:
        highlights.append("Conversions were {{fact:kpi.conversions}} ({{fact:kpi.conversions.delta_pct}}).")
    concerns = []
    for a in s["alerts"]:
        if a["tone"] == "bad":
            concerns.append(f"{a['metric']} on {_platform(a['platform'])} moved {{{{fact:{a['key']}.delta_pct}}}} "
                            f"vs baseline ({a['start']} to {a['end']}), main driver: {a['main_driver']} "
                            f"({{{{fact:{a['key']}.{a['main_driver']}.delta_pct}}}}).")
    concerns.append("Month-end spend is projected at {{fact:pacing.projected_pct}} of plan.")
    steps = []
    if any(a["tone"] == "bad" and a["metric"] == "CPA" for a in s["alerts"]):
        steps.append("Check conversion tracking (pixel/tag) on the affected platform: CPC was steady while CVR fell.")
    if s.get("advisor") and s["advisor"]["moves"]:
        m = s["advisor"]["moves"][0]
        steps.append(f"Test moving {{{{fact:adv.move1.amount_30d}}}} over 30 days from {_platform(m['from'])} to "
                     f"{_platform(m['to'])} ({s['advisor']['confidence']} confidence, observational).")
    steps.append("Review the weakest campaigns by efficiency before scaling budget.")
    return {"headline": headline, "highlights": highlights[:3], "concerns": concerns[:3], "next_steps": steps[:3]}


PLATFORM_LABELS = {"meta": "Meta", "google": "Google Ads", "tiktok": "TikTok"}


def _platform(p: str) -> str:
    return PLATFORM_LABELS.get(p, p.title())


def _slug(v: Any) -> str:
    import re

    s = re.sub(r"[^a-z0-9]+", "_", str(v).lower()).strip("_")
    return s[:40] or "x"


def _load_cache() -> dict[str, Any]:
    return json.loads(CACHE.read_text()) if CACHE.exists() else {}


def generate(client_id: str, use_llm: bool = True, refresh: bool = False) -> dict[str, Any]:
    prompt, version = load("report")
    key = f"{client_id}|{version}"
    if not refresh:
        cached = _load_cache().get(key)
        if cached:
            return {**cached, "cached": True}
    pack = fact_pack(client_id)
    mode = "template"
    usage = None
    if use_llm and llm.available():
        payload = {
            "client": {k: pack["client"][k] for k in ("name", "goal", "reporting_currency")},
            "week": pack["sections"]["range"], "previous_week": pack["sections"]["compare_range"],
            "context": {"alerts": pack["sections"]["alerts"], "advisor": pack["sections"]["advisor"],
                        "best_campaigns": [c["campaign_name"] for c in pack["sections"]["best_campaigns"]],
                        "worst_campaigns": [c["campaign_name"] for c in pack["sections"]["worst_campaigns"]]},
            "facts": _fact_listing(pack),
        }
        resp = llm.create(task="report", system=prompt, effort="medium", output_schema=REPORT_SCHEMA,
                          messages=[{"role": "user", "content": json.dumps(payload, default=str)}],
                          prompt_version=version)
        if resp.stop_reason == "end_turn":
            raw = json.loads(llm.text_of(resp))
            mode = "ai"
            last = llm.telemetry.calls[-1]
            usage = {"cost_usd": last.cost_usd, "latency_ms": last.latency_ms, "output_tokens": last.output_tokens}
        else:
            raw = _template_report(pack)
    else:
        raw = _template_report(pack)

    facts = pack["facts"]
    ccy = pack["currency"]
    known = [c["campaign_name"] for c in pack["sections"]["best_campaigns"] + pack["sections"]["worst_campaigns"]]

    def section(t: str) -> dict[str, Any]:
        text, used, _ = render(t, facts, ccy)
        v = verify(t, text, facts, [], known)
        return {"template": t, "text": text, "markdown": to_markdown_with_chips(t, facts, ccy),
                "fact_ids": list(dict.fromkeys(used)), "verification": v.to_dict()}

    report = {
        "client": pack["client"],
        "currency": ccy,
        "range": pack["sections"]["range"],
        "compare_range": pack["sections"]["compare_range"],
        "mode": mode,
        "prompt_version": version,
        "headline": section(raw["headline"]),
        "highlights": [section(x) for x in raw["highlights"][:3]],
        "concerns": [section(x) for x in raw["concerns"][:3]],
        "next_steps": [section(x) for x in raw["next_steps"][:3]],
        "facts": {fid: f for fid, f in facts.items()},
        "kpis": pack["sections"]["kpis"],
        "platforms": pack["sections"]["platforms"],
        "sql": pack["sql"],
        "usage": usage,
    }
    allv = [report["headline"]] + report["highlights"] + report["concerns"] + report["next_steps"]
    report["verification"] = {
        "status": "verified" if all(s["verification"]["status"] != "flagged" for s in allv) else "flagged",
        "checked": sum(s["verification"]["checked"] for s in allv),
        "unmatched": [u for s in allv for u in s["verification"]["unmatched"]],
    }
    if mode == "ai":
        with _lock:
            cache = _load_cache()
            cache[key] = report
            CACHE.parent.mkdir(parents=True, exist_ok=True)
            CACHE.write_text(json.dumps(cache, indent=1, default=str))
    return {**report, "cached": False}
