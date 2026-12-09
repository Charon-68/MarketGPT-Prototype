"""Dashboard endpoints. Every figure comes from the semantic layer (metrics.yml),
and every response carries the SQL that produced it."""
from __future__ import annotations

import calendar
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app import db
from app.metrics.semantic import DateRange, MetricQuery, catalog, data_end_date, run_query

router = APIRouter(prefix="/api", tags=["analytics"])

KPI_METRICS = ["spend", "revenue", "roas", "conversions", "cpa", "ctr", "cpc", "cvr", "cpm", "impressions", "clicks"]


class Scope:
    """Common query parameters: client, date range and platform filter."""

    def __init__(
        self,
        client: Annotated[str, Query(description="client_id")],
        preset: Annotated[str, Query()] = "last_30d",
        start: Annotated[date | None, Query()] = None,
        end: Annotated[date | None, Query()] = None,
        platforms: Annotated[str | None, Query(description="comma-separated")] = None,
    ):
        self.client = client
        if start and end:
            preset = "custom"
        self.date_range = DateRange(preset=preset, start=start, end=end)  # type: ignore[arg-type]
        self.platforms = [p for p in (platforms or "").split(",") if p] or None
        self.client_row = _client(client)

    def query(self, **kw: Any) -> MetricQuery:
        return MetricQuery(client_id=self.client, platforms=self.platforms, date_range=self.date_range, **kw)


def _client(client_id: str) -> dict[str, Any]:
    rows = db.fetch("SELECT * FROM dim_client WHERE client_id = ?", [client_id])
    if not rows:
        raise HTTPException(404, f"unknown client {client_id}")
    return rows[0]


def _run(q: MetricQuery, prefix: str = "") -> dict[str, Any]:
    try:
        with db.cursor() as cur:
            return run_query(cur, q, fact_prefix=prefix)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


def _meta(scope: Scope, res: dict[str, Any]) -> dict[str, Any]:
    return {
        "client": scope.client_row,
        "currency": scope.client_row["reporting_currency"],
        "range": res["resolved_date_range"],
        "compare_range": res.get("compare_range"),
    }


@router.get("/clients")
def clients() -> list[dict[str, Any]]:
    rows = db.fetch(
        """
        SELECT c.*, s.platforms, s.first_date, s.last_date, s.spend_90d
        FROM dim_client c
        LEFT JOIN (
          SELECT client_id, list(DISTINCT platform ORDER BY platform) AS platforms,
                 min(date) AS first_date, max(date) AS last_date, SUM(spend) AS spend_90d
          FROM fct_ad_daily GROUP BY 1
        ) s USING (client_id)
        ORDER BY c.client_id
        """
    )
    for r in rows:
        for k in ("first_date", "last_date"):
            if isinstance(r.get(k), date):
                r[k] = r[k].isoformat()
    return rows


@router.get("/meta")
def meta() -> dict[str, Any]:
    cat = catalog()
    return {
        "data_end_date": data_end_date().isoformat(),
        "metrics": {
            m.name: {"label": m.label, "format": m.format, "good_direction": m.good_direction,
                     "description": m.description}
            for m in cat.metrics.values()
        },
        "dimensions": {k: v["description"] for k, v in cat.dimensions.items()},
    }


@router.get("/overview")
def overview(scope: Annotated[Scope, Depends()]) -> dict[str, Any]:
    """KPI cards: value, previous-period value, delta and a daily sparkline."""
    totals = _run(scope.query(metrics=KPI_METRICS, compare_to="previous_period"), "kpi")
    daily = _run(scope.query(metrics=KPI_METRICS, dimensions=["date"], limit=400))
    cat = catalog()
    rec = dict(zip(totals["columns"], totals["rows"][0])) if totals["rows"] else {}
    di = daily["columns"].index
    kpis = []
    for m in KPI_METRICS:
        v, p = rec.get(m), rec.get(f"{m}__prev")
        kpis.append({
            "metric": m,
            "label": cat.metrics[m].label,
            "format": cat.metrics[m].format,
            "good_direction": cat.metrics[m].good_direction,
            "value": v,
            "previous": p,
            "delta_pct": ((v - p) / abs(p)) if (v is not None and p not in (None, 0)) else None,
            "sparkline": [{"date": r[di("date")], "value": r[di(m)]} for r in daily["rows"]],
        })
    return {**_meta(scope, totals), "kpis": kpis, "sql": [totals["sql"], daily["sql"]]}


@router.get("/timeseries")
def timeseries(
    scope: Annotated[Scope, Depends()],
    metrics: Annotated[str, Query()] = "spend,revenue,roas,conversions,cpa",
    grain: Annotated[str, Query(pattern="^(date|week)$")] = "date",
    split: Annotated[bool, Query(description="split by platform")] = True,
) -> dict[str, Any]:
    ms = [m for m in metrics.split(",") if m]
    dims = [grain, "platform"] if split else [grain]
    res = _run(scope.query(metrics=ms, dimensions=dims, limit=1000))
    total = _run(scope.query(metrics=ms, dimensions=[grain], limit=1000))
    return {
        **_meta(scope, res),
        "columns": res["columns"],
        "rows": res["rows"],
        "total": {"columns": total["columns"], "rows": total["rows"]},
        "sql": [res["sql"], total["sql"]],
    }


@router.get("/platforms")
def platforms(scope: Annotated[Scope, Depends()]) -> dict[str, Any]:
    ms = ["spend", "revenue", "roas", "conversions", "cpa", "ctr", "cpc", "cpm", "cvr"]
    res = _run(scope.query(metrics=ms, dimensions=["platform"], compare_to="previous_period"))
    return {**_meta(scope, res), "columns": res["columns"], "rows": res["rows"], "sql": [res["sql"]]}


@router.get("/campaigns")
def campaigns(
    scope: Annotated[Scope, Depends()],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    ms = ["spend", "revenue", "roas", "conversions", "cpa", "ctr", "cvr"]
    res = _run(scope.query(metrics=ms, dimensions=["campaign_id", "campaign_name", "platform"],
                           compare_to="previous_period", limit=limit))
    return {**_meta(scope, res), "columns": res["columns"], "rows": res["rows"], "sql": [res["sql"]]}


@router.get("/pacing")
def pacing(client: str) -> dict[str, Any]:
    """Month-to-date spend vs the prorated budget plan, with a straight-line projection."""
    c = _client(client)
    today = data_end_date()
    month_start = today.replace(day=1)
    days_in_month = calendar.monthrange(today.year, today.month)[1]
    elapsed = (today - month_start).days + 1
    sql = f"""
SELECT p.platform,
       p.planned_spend,
       COALESCE(a.mtd_spend, 0) AS mtd_spend,
       COALESCE(a.last7_spend, 0) AS last7_spend
FROM dim_budget_plan p
LEFT JOIN (
  SELECT platform,
         SUM(spend) AS mtd_spend,
         SUM(spend) FILTER (WHERE date > DATE '{today.isoformat()}' - INTERVAL 7 DAY) AS last7_spend
  FROM fct_ad_daily
  WHERE client_id = '{client}' AND date BETWEEN DATE '{month_start.isoformat()}' AND DATE '{today.isoformat()}'
  GROUP BY 1
) a USING (platform)
WHERE p.client_id = '{client}' AND p.month = DATE '{month_start.isoformat()}'
ORDER BY p.planned_spend DESC""".strip()
    rows = db.fetch(sql)
    out = []
    for r in rows:
        plan = r["planned_spend"] or 0
        prorated = plan * elapsed / days_in_month
        run_rate = (r["last7_spend"] or 0) / 7
        projected = r["mtd_spend"] + run_rate * (days_in_month - elapsed)
        out.append({
            "platform": r["platform"],
            "planned": plan,
            "mtd_spend": r["mtd_spend"],
            "prorated_plan": prorated,
            "pacing_pct": (r["mtd_spend"] / prorated) if prorated else None,
            "projected_month_end": projected,
            "projected_pct_of_plan": (projected / plan) if plan else None,
        })
    tot_plan = sum(o["planned"] for o in out)
    tot_mtd = sum(o["mtd_spend"] for o in out)
    tot_proj = sum(o["projected_month_end"] for o in out)
    return {
        "client": c,
        "currency": c["reporting_currency"],
        "month": month_start.isoformat(),
        "as_of": today.isoformat(),
        "days_elapsed": elapsed,
        "days_in_month": days_in_month,
        "platforms": out,
        "total": {
            "planned": tot_plan,
            "mtd_spend": tot_mtd,
            "pacing_pct": tot_mtd / (tot_plan * elapsed / days_in_month) if tot_plan else None,
            "projected_month_end": tot_proj,
            "projected_pct_of_plan": tot_proj / tot_plan if tot_plan else None,
        },
        "sql": [sql],
    }


@router.get("/campaign/{campaign_id}/daily")
def campaign_daily(campaign_id: str, scope: Annotated[Scope, Depends()]) -> dict[str, Any]:
    q = MetricQuery(client_id=scope.client, campaign_ids=[campaign_id], date_range=scope.date_range,
                    metrics=["spend", "revenue", "roas", "conversions", "cpa", "ctr"], dimensions=["date"],
                    limit=400)
    res = _run(q)
    return {**_meta(scope, res), "columns": res["columns"], "rows": res["rows"], "sql": [res["sql"]]}

