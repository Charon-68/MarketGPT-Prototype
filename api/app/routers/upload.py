"""Upload: any CSV -> proposed column mapping -> confirm -> normalized rows + DQ + KPIs.

Uploads are session-scoped and never persisted (ADR-002). Confirmed rows go into a
fresh in-memory DuckDB table shaped like fct_ad_daily, and the KPIs come from the
same semantic layer as the dashboard, so the rules are identical to the warehouse's.
"""
from __future__ import annotations

import io
import time
import uuid
from typing import Any

import duckdb
import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from app.metrics.semantic import DateRange, MetricQuery, run_query
from app.pipeline.mapping import apply_mapping, propose_mapping
from app.pipeline.normalize.common import normalize_frame

router = APIRouter(prefix="/api/upload", tags=["upload"])
MAX_BYTES = 5 * 1024 * 1024
_SESSIONS: dict[str, dict[str, Any]] = {}
TTL = 3600


def _gc() -> None:
    now = time.time()
    for k in [k for k, v in _SESSIONS.items() if now - v["t"] > TTL]:
        _SESSIONS.pop(k, None)


def _read_csv(raw: bytes) -> pd.DataFrame:
    text = raw.decode("utf-8-sig", errors="replace")
    first = text.splitlines()[0] if text else ""
    sep = ";" if first.count(";") > first.count(",") else ("\t" if first.count("\t") > first.count(",") else ",")
    return pd.read_csv(io.StringIO(text), sep=sep, dtype=str, keep_default_na=False, na_values=[""])


@router.post("")
async def upload(file: UploadFile = File(...)) -> dict[str, Any]:  # noqa: B008 (FastAPI idiom)
    _gc()
    raw = await file.read()
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "file too large (max 5 MB)")
    try:
        df = _read_csv(raw)
    except Exception as e:
        raise HTTPException(400, f"could not read CSV: {e}") from e
    if df.empty:
        raise HTTPException(400, "the file has no rows")
    from app.ai import llm

    proposal = propose_mapping(df, use_llm=llm.available())
    uid = uuid.uuid4().hex[:12]
    _SESSIONS[uid] = {"t": time.time(), "df": df, "filename": file.filename}
    return {"upload_id": uid, "filename": file.filename, "rows": len(df), "columns": list(df.columns),
            "preview": df.head(8).fillna("").to_dict(orient="records"), **proposal}


class ConfirmBody(BaseModel):
    upload_id: str
    client_id: str
    platform: str
    mapping: dict[str, str | None]


@router.post("/confirm")
def confirm(body: ConfirmBody) -> dict[str, Any]:
    sess = _SESSIONS.get(body.upload_id)
    if not sess:
        raise HTTPException(404, "upload expired; please upload again")
    if body.platform not in ("meta", "google", "tiktok"):
        raise HTTPException(400, "platform must be meta, google or tiktok")
    canon = apply_mapping(sess["df"], body.mapping)
    missing = [c for c in ("date", "campaign_name", "spend") if c not in canon.columns]
    if missing:
        raise HTTPException(400, f"map these required fields first: {', '.join(missing)}")
    if "spend" in canon.columns and any("micros" in (k or "").lower() for k, v in body.mapping.items()
                                         if v == "spend"):
        canon["spend"] = pd.to_numeric(canon["spend"], errors="coerce") / 1e6
    try:
        res = normalize_frame(canon, body.platform, body.client_id, f"upload:{sess['filename']}")
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    frame = res.frame[[c for c in res.frame.columns if not c.startswith("_")]].copy()

    con = duckdb.connect()
    con.register("uploaded", frame)
    con.execute("CREATE TABLE fct_ad_daily AS SELECT * FROM uploaded")
    lo, hi = frame["date"].min(), frame["date"].max()
    kpis = None
    if len(frame):
        q = MetricQuery(client_id=body.client_id, metrics=["spend", "impressions", "clicks", "conversions", "revenue",
                                                          "ctr", "cpc", "cpa", "roas"],
                        date_range=DateRange(preset="custom", start=pd.Timestamp(lo).date(),
                                             end=pd.Timestamp(hi).date()))
        r = run_query(con, q)
        kpis = {"columns": r["columns"], "row": r["rows"][0] if r["rows"] else None, "sql": r["sql"]}
        by_campaign = run_query(con, MetricQuery(
            client_id=body.client_id, metrics=["spend", "conversions", "roas", "cpa"], dimensions=["campaign_name"],
            date_range=DateRange(preset="custom", start=pd.Timestamp(lo).date(), end=pd.Timestamp(hi).date()),
            limit=20))
    flags: dict[str, int] = {}
    for fl in frame["dq_flags"]:
        for f in (list(fl) if fl is not None else []):
            flags[f] = flags.get(f, 0) + 1
    preview = frame.head(12).copy()
    preview["date"] = preview["date"].astype(str)
    preview["ingested_at"] = preview["ingested_at"].astype(str)
    preview["dq_flags"] = preview["dq_flags"].apply(lambda x: list(x) if x is not None else [])
    st = res.stats.as_dict()
    return {
        "stats": st,
        "reconciles": res.stats.reconciles,
        "flags": flags,
        "rejected": res.rejected.head(20).astype(str).to_dict(orient="records"),
        "date_range": {"start": str(pd.Timestamp(lo).date()) if len(frame) else None,
                       "end": str(pd.Timestamp(hi).date()) if len(frame) else None},
        "preview": preview.to_dict(orient="records"),
        "kpis": kpis,
        "by_campaign": ({"columns": by_campaign["columns"], "rows": by_campaign["rows"]} if len(frame) else None),
    }
