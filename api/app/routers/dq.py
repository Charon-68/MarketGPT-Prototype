"""Data-quality endpoints: the checklist, reconciliation vs first-party orders, lineage."""
from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any

from fastapi import APIRouter

from app import db

router = APIRouter(prefix="/api", tags=["data-quality"])
SEVERITY_ORDER = {"error": 0, "warn": 1, "info": 2}


def _clean(r: dict[str, Any]) -> dict[str, Any]:
    out = {}
    for k, v in r.items():
        if isinstance(v, (date, datetime)):
            v = v.isoformat()
        if k == "details_json" and isinstance(v, str):
            try:
                v = json.loads(v)
            except json.JSONDecodeError:
                pass
            k = "details"
        out[k] = v
    return out


@router.get("/dq")
def dq(client: str | None = None) -> dict[str, Any]:
    if client:
        rows = db.fetch("SELECT * FROM dq_results WHERE client_id = ? OR client_id IS NULL", [client])
    else:
        rows = db.fetch("SELECT * FROM dq_results")
    checks = [_clean(r) for r in rows if r.get("check_name") != "platform_vs_orders"]
    checks.sort(key=lambda r: (r.get("failed_rows", 0) == 0, SEVERITY_ORDER.get(r.get("severity"), 3),
                               r.get("check_name", "")))
    failing = [c for c in checks if (c.get("failed_rows") or 0) > 0]
    summary = {
        "checks": len(checks),
        "passing": len(checks) - len(failing),
        "errors": sum(1 for c in failing if c.get("severity") == "error"),
        "warnings": sum(1 for c in failing if c.get("severity") == "warn"),
        "info": sum(1 for c in failing if c.get("severity") == "info"),
    }
    run = rows[0].get("run_id") if rows else None
    checked_at = rows[0].get("checked_at") if rows else None
    return {"summary": summary, "checks": checks, "run_id": run,
            "checked_at": checked_at.isoformat() if hasattr(checked_at, "isoformat") else checked_at}


@router.get("/reconciliation")
def reconciliation(client: str) -> dict[str, Any]:
    """Platform-claimed conversions vs first-party orders (the over-attribution gap)."""
    rows = db.fetch(
        """
        WITH claimed AS (
          SELECT CAST(date_trunc('week', date) AS DATE) AS week, platform, SUM(conversions) AS claimed,
                 SUM(conversion_value) AS claimed_revenue
          FROM fct_ad_daily WHERE client_id = ? GROUP BY ALL
        ), actual AS (
          SELECT CAST(date_trunc('week', date) AS DATE) AS week, SUM(orders) AS orders, SUM(revenue) AS revenue
          FROM fct_orders WHERE client_id = ? GROUP BY ALL
        )
        SELECT c.week, c.platform, c.claimed, c.claimed_revenue, a.orders, a.revenue
        FROM claimed c LEFT JOIN actual a USING (week) ORDER BY c.week, c.platform
        """,
        [client, client],
    )
    weeks: dict[str, dict[str, Any]] = {}
    for r in rows:
        w = r["week"].isoformat()
        d = weeks.setdefault(w, {"week": w, "orders": r["orders"], "revenue": r["revenue"], "claimed_total": 0.0,
                                 "claimed_revenue_total": 0.0})
        d[r["platform"]] = r["claimed"]
        d["claimed_total"] += r["claimed"] or 0
        d["claimed_revenue_total"] += r["claimed_revenue"] or 0
    series = list(weeks.values())
    tot_claimed = sum(w["claimed_total"] for w in series)
    tot_orders = sum((w["orders"] or 0) for w in series)
    has_orders = tot_orders > 0
    dq_row = db.fetch("SELECT details_json FROM dq_results WHERE check_name = 'platform_vs_orders' AND client_id = ?",
                      [client])
    return {
        "client_id": client,
        "has_orders": has_orders,
        "series": series,
        "ratio": (tot_claimed / tot_orders) if has_orders else None,
        "claimed": tot_claimed,
        "orders": tot_orders,
        "note": ("Each platform credits itself for conversions it touched within its own attribution window "
                 "(Meta 7d click/1d view, Google 30d data-driven, TikTok 7d click/1d view), so the sum of "
                 "platform-claimed conversions exceeds real orders. First-party orders are the truth."),
        "dq_details": _clean(dq_row[0])["details"] if dq_row else None,
        "sql": "see app/routers/dq.py reconciliation()",
    }


@router.get("/lineage")
def lineage() -> dict[str, Any]:
    try:
        files = [_clean(r) for r in db.fetch("SELECT * FROM etl_file_stats ORDER BY 1")]
    except Exception:  # noqa: BLE001 - table is optional
        files = []
    counts = db.fetch(
        """SELECT platform, COUNT(*) AS rows, COUNT(DISTINCT source_file) AS files,
                  COUNT(*) FILTER (WHERE len(dq_flags) > 0) AS flagged_rows
           FROM fct_ad_daily GROUP BY 1 ORDER BY 1"""
    )
    return {"files": files, "by_platform": counts}
