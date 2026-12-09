"""Copilot tools (AI_SPEC §2). Strict JSON schemas; the session's client_id is
injected server-side, so the model can't query another client."""
from __future__ import annotations

import json
from datetime import date
from typing import Any

from app import db
from app.metrics.semantic import PLATFORMS, DateRange, MetricQuery, catalog, run_query
from app.metrics.sql_guard import SQLGuardError, guard_sql

PRESETS = ["last_7d", "last_week", "last_14d", "last_30d", "last_90d", "this_month", "last_month", "custom"]
MAX_ROWS_TO_MODEL = 40


def tool_definitions() -> list[dict[str, Any]]:
    cat = catalog()
    nullable_str = {"type": ["string", "null"]}
    return [
        {
            "name": "query_metrics",
            "description": (
                "Primary tool. Query the semantic metrics layer for the selected client. Compiles to SQL "
                "deterministically; ratios are ratios of sums. Use compare_to='previous_period' to get "
                "previous values and .delta_pct facts. Returns rows and facts with ids you cite as {{fact:id}}."
            ),
            "strict": True,
            "input_schema": {
                "type": "object",
                "properties": {
                    "metrics": {"type": "array", "items": {"type": "string", "enum": list(cat.metrics)}},
                    "dimensions": {"type": "array", "items": {"type": "string", "enum": list(cat.dimensions)}},
                    "platforms": {"type": "array", "items": {"type": "string", "enum": list(PLATFORMS)},
                                  "description": "Empty array means all platforms."},
                    "campaign_ids": {"type": "array", "items": {"type": "string"},
                                     "description": "Empty array means all campaigns."},
                    "date_preset": {"type": "string", "enum": PRESETS},
                    "start_date": {**nullable_str, "description": "YYYY-MM-DD, only for custom"},
                    "end_date": {**nullable_str, "description": "YYYY-MM-DD, only for custom"},
                    "compare_to": {"type": "string", "enum": ["none", "previous_period"]},
                    "order_by": {**nullable_str, "description": "a requested metric or dimension, or null"},
                    "order_dir": {"type": "string", "enum": ["asc", "desc"]},
                    "limit": {"type": "integer", "description": "max rows, 1-200"},
                },
                "required": ["metrics", "dimensions", "platforms", "campaign_ids", "date_preset", "start_date",
                             "end_date", "compare_to", "order_by", "order_dir", "limit"],
                "additionalProperties": False,
            },
        },
        {
            "name": "run_sql",
            "description": (
                "Fallback when query_metrics can't express the question. One read-only DuckDB SELECT over "
                "fct_ad_daily, dim_campaign, dim_client, dim_budget_plan, fct_orders, dim_fx_daily. It is "
                "automatically restricted to the selected client and limited to 1000 rows. Every numeric "
                "cell comes back as a fact. Use ratio-of-sums for rates (SUM(clicks)/SUM(impressions))."
            ),
            "strict": True,
            "input_schema": {
                "type": "object",
                "properties": {
                    "sql": {"type": "string"},
                    "purpose": {"type": "string", "description": "one line: what this query answers"},
                },
                "required": ["sql", "purpose"],
                "additionalProperties": False,
            },
        },
        {
            "name": "get_anomalies",
            "description": (
                "Statistically detected anomalies (robust z-score vs a 28-day weekday-adjusted baseline) for "
                "the selected client, with driver decomposition facts. Use for 'why' and 'what changed' questions."
            ),
            "strict": True,
            "input_schema": {
                "type": "object",
                "properties": {"since": {**nullable_str, "description": "YYYY-MM-DD or null for last 30 days"}},
                "required": ["since"],
                "additionalProperties": False,
            },
        },
        {
            "name": "get_pacing",
            "description": "Month-to-date spend vs the budget plan per platform, with straight-line projection.",
            "strict": True,
            "input_schema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
        {
            "name": "get_budget_advice",
            "description": (
                "Budget advisor: fitted spend->outcome response curves per platform, marginal returns, and a "
                "recommended reallocation with confidence. Observational, not incremental."
            ),
            "strict": True,
            "input_schema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
    ]


FINAL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "answer": {"type": "string"},
        "chart": {
            "type": "object",
            "properties": {
                "type": {"type": "string", "enum": ["line", "bar", "none"]},
                "source_call": {"type": ["string", "null"]},
                "x": {"type": ["string", "null"]},
                "y": {"type": "array", "items": {"type": "string"}},
                "series": {"type": ["string", "null"]},
            },
            "required": ["type", "source_call", "x", "y", "series"],
            "additionalProperties": False,
        },
        "followups": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["answer", "chart", "followups"],
    "additionalProperties": False,
}


class ToolContext:
    """Per-turn state: client scope, call counter, collected facts and results."""

    def __init__(self, client_id: str, currency: str):
        self.client_id = client_id
        self.currency = currency
        self.n = 0
        self.facts: dict[str, dict[str, Any]] = {}
        self.results: dict[str, dict[str, Any]] = {}

    def next_id(self) -> str:
        self.n += 1
        return f"t{self.n}"


def _for_model(call_id: str, res: dict[str, Any], ctx: ToolContext) -> str:
    """What the model sees: a compact table plus facts with display values."""
    from app.ai.render import format_value

    facts = [
        {"id": f["id"], "label": f["label"],
         "display": format_value(f["value"], f["format"], f.get("currency") or ctx.currency)}
        for f in res.get("facts", [])[:150]
    ]
    payload = {
        "call_id": call_id,
        "resolved_date_range": res.get("resolved_date_range"),
        "compare_range": res.get("compare_range"),
        "columns": res.get("columns"),
        "rows": res.get("rows", [])[:MAX_ROWS_TO_MODEL],
        "row_count": len(res.get("rows", [])),
        "facts": facts,
        "notes": res.get("notes", []),
        "currency": ctx.currency,
    }
    return json.dumps(payload, default=str)


def _sql_facts(call_id: str, res: dict[str, Any]) -> list[dict[str, Any]]:
    """Every numeric cell of a run_sql result becomes a fact: <call>.r<row>.<column>."""
    facts = []
    cols = res["columns"]
    for i, row in enumerate(res["rows"][:100]):
        for c, v in zip(cols, row):
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                lc = c.lower()
                fmt = ("ratio" if "roas" in lc else "pct" if lc in {"ctr", "cvr"} or lc.endswith("_rate")
                       else "currency2" if lc in {"cpa", "cpc", "cpm"} else "currency" if any(
                           k in lc for k in ("spend", "revenue", "value", "cost", "budget")) else "number")
                facts.append({"id": f"{call_id}.r{i + 1}.{c}", "label": f"{c} (row {i + 1})", "value": v,
                              "format": fmt})
    return facts


def execute(name: str, args: dict[str, Any], ctx: ToolContext) -> tuple[str, dict[str, Any], bool]:
    """Run a tool. Returns (content_for_model, result_for_ui, is_error)."""
    call_id = ctx.next_id()
    try:
        if name == "query_metrics":
            dr = DateRange(
                preset=args.get("date_preset") or "last_30d",
                start=date.fromisoformat(args["start_date"]) if args.get("start_date") else None,
                end=date.fromisoformat(args["end_date"]) if args.get("end_date") else None,
            )
            q = MetricQuery(
                metrics=args["metrics"], dimensions=args.get("dimensions") or [], client_id=ctx.client_id,
                platforms=args.get("platforms") or None, campaign_ids=args.get("campaign_ids") or None,
                date_range=dr, compare_to=args.get("compare_to") or "none", order_by=args.get("order_by"),
                order_dir=args.get("order_dir") or "desc", limit=max(1, min(int(args.get("limit") or 50), 200)),
            )
            with db.cursor() as cur:
                res = run_query(cur, q, fact_prefix=call_id)
        elif name == "run_sql":
            guarded = guard_sql(args["sql"], ctx.client_id)
            with db.cursor() as cur:
                r = db.execute_with_timeout(cur, guarded.sql)
                cols = [d[0] for d in r.description]
                rows = [[_jsonable(v) for v in row] for row in r.fetchall()]
            res = {"sql": guarded.sql, "columns": cols, "rows": rows, "resolved_date_range": None,
                   "compare_range": None, "notes": [args.get("purpose", "")]}
            res["facts"] = _sql_facts(call_id, res)
        elif name == "get_anomalies":
            from app.ai.anomalies import anomalies_for_tool
            res = anomalies_for_tool(ctx.client_id, args.get("since"), call_id)
        elif name == "get_pacing":
            from app.routers.analytics import pacing
            p = pacing(ctx.client_id)
            res = _pacing_result(p, call_id)
        elif name == "get_budget_advice":
            from app.ai.advisor import advice_for_tool
            res = advice_for_tool(ctx.client_id, call_id)
        else:
            raise ValueError(f"unknown tool {name}")
    except (ValueError, SQLGuardError, TimeoutError, KeyError) as e:
        err = {"call_id": call_id, "error": str(e)}
        return json.dumps(err), {"id": call_id, "name": name, "input": args, "error": str(e)}, True
    except Exception as e:  # noqa: BLE001 - surface DB errors to the model as tool errors
        err = {"call_id": call_id, "error": f"{type(e).__name__}: {e}"}
        return json.dumps(err), {"id": call_id, "name": name, "input": args, "error": str(e)}, True

    for f in res.get("facts", []):
        ctx.facts[f["id"]] = f
    ctx.results[call_id] = res
    ui = {"id": call_id, "name": name, "input": args, "sql": res.get("sql"), "columns": res.get("columns"),
          "rows": res.get("rows", [])[:500], "resolved_date_range": res.get("resolved_date_range"),
          "compare_range": res.get("compare_range")}
    return _for_model(call_id, res, ctx), ui, False


def _jsonable(v: Any) -> Any:
    if isinstance(v, date):
        return v.isoformat()
    if hasattr(v, "item"):
        return v.item()
    return v


def _pacing_result(p: dict[str, Any], call_id: str) -> dict[str, Any]:
    cols = ["platform", "planned", "mtd_spend", "prorated_plan", "pacing_pct", "projected_month_end",
            "projected_pct_of_plan"]
    rows = [[r[c] for c in cols] for r in p["platforms"]]
    facts = []
    for r in p["platforms"]:
        for c, fmt in [("planned", "currency"), ("mtd_spend", "currency"), ("pacing_pct", "pct"),
                       ("projected_month_end", "currency"), ("projected_pct_of_plan", "pct")]:
            facts.append({"id": f"{call_id}.{c}.platform={r['platform']}", "label": f"{c} ({r['platform']})",
                          "value": r[c], "format": fmt})
    for c, fmt in [("planned", "currency"), ("mtd_spend", "currency"), ("pacing_pct", "pct"),
                   ("projected_month_end", "currency"), ("projected_pct_of_plan", "pct")]:
        facts.append({"id": f"{call_id}.{c}.total", "label": f"{c} (all platforms)", "value": p["total"][c],
                      "format": fmt})
    return {"sql": p["sql"][0], "columns": cols, "rows": rows,
            "resolved_date_range": {"start": p["month"], "end": p["as_of"]}, "compare_range": None,
            "facts": facts, "notes": [f"day {p['days_elapsed']} of {p['days_in_month']}"]}
