"""Client portal (ADR-014): a signed, read-only link scoped to one client.

Token = base64url(client_id) + "." + HMAC-SHA256(secret, client_id)[:24]. The API
verifies it on every request and only ever queries the client inside the token.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
from typing import Any

from fastapi import APIRouter, HTTPException

from app import db
from app.config import settings
from app.metrics.semantic import DateRange, MetricQuery, run_query

router = APIRouter(prefix="/api", tags=["portal"])


def _sig(client_id: str) -> str:
    return hmac.new(settings.portal_secret.encode(), client_id.encode(), hashlib.sha256).hexdigest()[:24]


def make_token(client_id: str) -> str:
    cid = base64.urlsafe_b64encode(client_id.encode()).decode().rstrip("=")
    return f"{cid}.{_sig(client_id)}"


def verify_token(token: str) -> str:
    try:
        cid_b64, sig = token.split(".", 1)
        client_id = base64.urlsafe_b64decode(cid_b64 + "=" * (-len(cid_b64) % 4)).decode()
    except Exception as e:
        raise HTTPException(401, "invalid portal link") from e
    if not hmac.compare_digest(sig, _sig(client_id)):
        raise HTTPException(401, "invalid portal link")
    return client_id


@router.get("/portal-token")
def portal_token(client: str) -> dict[str, str]:
    if not db.fetch("SELECT 1 FROM dim_client WHERE client_id = ?", [client]):
        raise HTTPException(404, "unknown client")
    return {"client_id": client, "token": make_token(client)}


@router.get("/portal/{token}")
def portal(token: str) -> dict[str, Any]:
    client_id = verify_token(token)
    client = db.fetch("SELECT * FROM dim_client WHERE client_id = ?", [client_id])[0]
    with db.cursor() as cur:
        totals = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "revenue", "roas", "conversions",
                                                                          "cpa"],
                                            date_range=DateRange(preset="last_30d"), compare_to="previous_period"))
        weekly = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "revenue", "conversions", "roas",
                                                                          "cpa"],
                                            dimensions=["week"], date_range=DateRange(preset="last_90d")))
        plat = run_query(cur, MetricQuery(client_id=client_id, metrics=["spend", "revenue", "roas", "conversions",
                                                                        "cpa"],
                                          dimensions=["platform"], date_range=DateRange(preset="last_30d")))
    summary = None
    try:
        from app.ai import report

        r = report.generate(client_id, use_llm=False)  # cached AI report if recorded, else template
        summary = {"headline": r["headline"]["text"], "highlights": [h["text"] for h in r["highlights"]],
                   "range": r["range"], "verification": r["verification"]["status"], "mode": r["mode"]}
    except Exception:  # noqa: BLE001 - the portal works without a report
        summary = None
    return {
        "client": {k: client[k] for k in ("client_id", "name", "reporting_currency", "goal")},
        "currency": client["reporting_currency"],
        "range": totals["resolved_date_range"],
        "totals": {"columns": totals["columns"], "row": totals["rows"][0] if totals["rows"] else None},
        "weekly": {"columns": weekly["columns"], "rows": weekly["rows"]},
        "platforms": {"columns": plat["columns"], "rows": plat["rows"]},
        "report": summary,
    }
