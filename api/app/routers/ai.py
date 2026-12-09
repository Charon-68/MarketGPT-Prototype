"""AI endpoints: copilot (SSE), anomalies, weekly report, advisor, telemetry, prompts, evals."""
from __future__ import annotations

import json
import queue
import threading
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.ai import advisor, anomalies, copilot, llm, report
from app.ai.prompts import active_versions, list_prompts
from app.config import API_DIR, settings

router = APIRouter(prefix="/api", tags=["ai"])

SUGGESTED = {
    "lumen": [
        "Why did CPA spike on Meta last week?",
        "Compare ROAS by platform for the last 30 days",
        "Which campaigns should we pause or scale, and why?",
        "Are we on track to hit the December budget?",
    ],
    "northwind": [
        "What drove the spend spike on Google in October?",
        "Which campaigns have the best cost per lead this month?",
        "How did CPA change last week vs the week before?",
        "Where should we move budget to get more leads?",
    ],
    "kora": [
        "Is our TikTok creative fatiguing?",
        "Compare ROAS by platform for the last 30 days",
        "How much revenue did Black Friday week drive?",
        "Which campaigns should we pause or scale, and why?",
    ],
    "chaipoint": [
        "What happened to conversions on 5 November?",
        "How is spend pacing against the December budget?",
        "Compare CPA between Google and Meta last month",
        "Which campaigns bring orders most cheaply?",
    ],
}


class CopilotRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    client_id: str
    history: list[dict[str, str]] = Field(default_factory=list, max_length=12)
    force_live: bool = False


def _ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


@router.get("/copilot/suggested")
def suggested(client: str) -> dict[str, Any]:
    recorded = {(r["client_id"], r["question"]) for r in copilot.list_recorded()}
    qs = SUGGESTED.get(client, [])
    return {"questions": [{"question": q, "recorded": (client, q) in recorded} for q in qs],
            "live_available": llm.available(), "demo_mode": settings.demo_mode}


@router.post("/copilot")
def copilot_stream(body: CopilotRequest, request: Request) -> StreamingResponse:
    """Server-sent events: status / tool_call / tool_result / final / error."""
    live_needed = body.force_live or not copilot.recorded(body.question, body.client_id) or bool(body.history)
    if live_needed and llm.available():
        try:
            llm.check_rate_limit(_ip(request))
        except llm.RateLimited as e:
            raise HTTPException(429, str(e)) from e

    q: queue.Queue[dict[str, Any] | None] = queue.Queue()

    def worker() -> None:
        try:
            payload = copilot.run(body.question, body.client_id, q.put, history=body.history,
                                  force_live=body.force_live)
            q.put({"type": "final", "payload": payload})
        except llm.QuotaExhausted as e:
            q.put({"type": "error", "message": str(e), "code": "llm_quota"})
        except llm.LLMUnavailable as e:
            q.put({"type": "error", "message": str(e), "code": "llm_unavailable"})
        except Exception as e:  # noqa: BLE001 - report any failure to the client as an event
            q.put({"type": "error", "message": f"{type(e).__name__}: {e}"})
        finally:
            q.put(None)

    threading.Thread(target=worker, daemon=True).start()

    def events():
        while True:
            try:
                ev = q.get(timeout=15)
            except queue.Empty:
                yield ": keep-alive\n\n"
                continue
            if ev is None:
                break
            yield f"data: {json.dumps(ev, default=str)}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/anomalies")
def get_anomalies(client: str | None = None, since: str | None = None,
                  include_expected: bool = False) -> dict[str, Any]:
    alerts = anomalies.alerts_for(client, since, include_expected=include_expected)
    return {"alerts": alerts, "count": len(alerts), "method": anomalies.__doc__}


@router.get("/advisor")
def get_advisor(client: str) -> dict[str, Any]:
    try:
        return advisor.advise(client)
    except IndexError as e:
        raise HTTPException(404, f"unknown client {client}") from e


@router.get("/report")
def get_report(client: str, refresh: bool = False, request: Request = None) -> dict[str, Any]:  # type: ignore[assignment]
    if refresh and llm.available() and request is not None:
        try:
            llm.check_rate_limit(_ip(request))
        except llm.RateLimited as e:
            raise HTTPException(429, str(e)) from e
    try:
        return report.generate(client, use_llm=True, refresh=refresh)
    except llm.LLMUnavailable:
        return report.generate(client, use_llm=False)


@router.get("/ai/telemetry")
def ai_telemetry() -> dict[str, Any]:
    return {**llm.telemetry.summary(), "provider": settings.provider, "model": settings.active_model, "live_available": llm.available(),
            "demo_mode": settings.demo_mode, "prompt_versions": active_versions()}


@router.get("/prompts")
def prompts() -> dict[str, Any]:
    changelog = (API_DIR / "app" / "prompts" / "CHANGELOG.md").read_text()
    return {"prompts": list_prompts(), "active": active_versions(), "changelog": changelog}


EVAL_DIR = API_DIR / "evals" / "results"


@router.get("/evals")
def evals() -> dict[str, Any]:
    latest = EVAL_DIR / "latest.json"
    out: dict[str, Any] = {"copilot": None, "history": [], "anomaly": None, "advisor": None}
    if latest.exists():
        out["copilot"] = json.loads(latest.read_text())
    for p in sorted(EVAL_DIR.glob("copilot_*.json")):
        d = json.loads(p.read_text())
        out["history"].append({"file": p.name, "prompt_version": d.get("prompt_version"),
                               "timestamp": d.get("timestamp"), "score": d.get("summary", {}).get("score"),
                               "cases": d.get("summary", {}).get("cases")})
    for name in ("anomaly", "advisor"):
        f = EVAL_DIR / f"{name}_latest.json"
        if f.exists():
            out[name] = json.loads(f.read_text())
    return out

