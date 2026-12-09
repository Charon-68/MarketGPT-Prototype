"""Thin wrapper around the Anthropic Messages API (AI_SPEC §1, ADR-017).

- claude-opus-5-5, adaptive thinking (always on for this model), effort per task.
- Server-side refusal fallback (beta server-side-fallback-2026-07-01, fallbacks="default").
- Prompt caching: the stable system prompt is the last block marked cache_control;
  volatile context (dates, selected client) goes in the user turn after it.
- Telemetry: tokens, cache reads, cost and latency per call into a ring buffer
  exposed at /api/ai/telemetry.
- Cost guards: per-IP rate limit and a daily token cap (ADR-015).
"""
from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from typing import Any

import anthropic

from app.ai import gemini
from app.config import settings

FALLBACK_BETA = "server-side-fallback-2026-07-01"
# $ per million tokens: input, output, cache read, cache write. Claude: write = 1.25x input.
# Gemini: paid Standard tier from aistudio.google.com/docs/pricing (read 2026-12-10; Flash prices
# double on 2027-01-01). Free-tier keys are billed $0, so for them this is what it *would* cost.
# Matched exactly, then by prefix; an unknown model is logged at $0 rather than a guess.
PRICES = {
    "claude-opus-5-5": (4.0, 20.0, 0.20, 5.0),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
    "gemini-3.8-flash": (0.75, 3.75, 0.075, 0.75),
    "gemini-3.6-flash": (0.75, 3.75, 0.075, 0.75),
    "gemini-3.5-flash-lite": (0.30, 2.50, 0.03, 0.30),
    "gemini-3.1-flash-lite": (0.25, 1.50, 0.025, 0.25),
    "gemini-3.1-pro": (2.00, 12.00, 0.20, 2.00),
    "gemini-4-hydrogen": (1.50, 7.50, 0.075, 1.50),
    "gemini-4-neon": (3.00, 15.00, 0.15, 3.00),
    "gemini-4-carbon": (4.00, 20.00, 0.20, 4.00),
}


class LLMUnavailable(RuntimeError):
    """No API key configured, or the daily cap is reached."""


class QuotaExhausted(LLMUnavailable):
    """The provider refused for quota (Gemini free tier: a few requests per minute, ~20 per day per model)."""


class RateLimited(RuntimeError):
    pass


@dataclass
class CallRecord:
    ts: str
    task: str
    model: str
    input_tokens: int
    output_tokens: int
    cache_read_tokens: int
    cache_write_tokens: int
    latency_ms: int
    cost_usd: float
    stop_reason: str | None
    prompt_version: str
    ok: bool = True
    error: str | None = None
    fallback: bool = False


@dataclass
class Telemetry:
    calls: deque = field(default_factory=lambda: deque(maxlen=500))
    tokens_today: int = 0
    day: date = field(default_factory=lambda: datetime.now(UTC).date())
    lock: threading.Lock = field(default_factory=threading.Lock)

    def add(self, rec: CallRecord) -> None:
        with self.lock:
            today = datetime.now(UTC).date()
            if today != self.day:
                self.day, self.tokens_today = today, 0
            self.tokens_today += rec.input_tokens + rec.output_tokens
            self.calls.append(rec)

    def summary(self) -> dict[str, Any]:
        with self.lock:
            calls = [asdict(c) for c in self.calls]
        n = len(calls)
        lat = sorted(c["latency_ms"] for c in calls if c["ok"])

        def pct(p: float) -> int | None:
            return lat[min(len(lat) - 1, int(p * len(lat)))] if lat else None

        cache_in = sum(c["cache_read_tokens"] for c in calls)
        all_in = sum(c["input_tokens"] + c["cache_read_tokens"] + c["cache_write_tokens"] for c in calls)
        by_task: dict[str, dict[str, float]] = {}
        for c in calls:
            t = by_task.setdefault(c["task"], {"calls": 0, "cost_usd": 0.0, "latency_ms": 0})
            t["calls"] += 1
            t["cost_usd"] += c["cost_usd"]
            t["latency_ms"] += c["latency_ms"]
        for t in by_task.values():
            t["avg_latency_ms"] = round(t.pop("latency_ms") / max(t["calls"], 1))
        return {
            "calls": n,
            "errors": sum(1 for c in calls if not c["ok"]),
            "refusals": sum(1 for c in calls if c["stop_reason"] == "refusal"),
            "cost_usd": round(sum(c["cost_usd"] for c in calls), 4),
            "tokens_today": self.tokens_today,
            "daily_token_cap": settings.daily_token_cap,
            "cache_hit_ratio": (cache_in / all_in) if all_in else None,
            "latency_p50_ms": pct(0.5),
            "latency_p95_ms": pct(0.95),
            "by_task": by_task,
            "recent": calls[-50:][::-1],
        }


telemetry = Telemetry()

_rate: dict[str, deque] = {}
_rate_lock = threading.Lock()


def check_rate_limit(key: str) -> None:
    """Sliding-window limit on AI requests per client IP (ADR-015)."""
    now = time.monotonic()
    with _rate_lock:
        q = _rate.setdefault(key, deque())
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= settings.ai_requests_per_minute:
            raise RateLimited(f"limit is {settings.ai_requests_per_minute} AI requests per minute")
        q.append(now)


_client: anthropic.Anthropic | None = None


def available() -> bool:
    return settings.provider is not None


def client() -> anthropic.Anthropic:
    global _client
    if not settings.anthropic_api_key:
        raise LLMUnavailable("ANTHROPIC_API_KEY is not configured")
    if _client is None:
        _client = anthropic.Anthropic(api_key=settings.anthropic_api_key, max_retries=2, timeout=120.0)
    return _client


def _cost(model: str, usage: Any) -> float:
    prices = PRICES.get(model) or next((v for k, v in PRICES.items() if model.startswith(k)), None)
    if prices is None:  # unknown model: report no cost rather than a made-up one
        return 0.0
    pin, pout, pread, pwrite = prices
    return (
        (getattr(usage, "input_tokens", 0) or 0) * pin
        + (getattr(usage, "output_tokens", 0) or 0) * pout
        + (getattr(usage, "cache_read_input_tokens", 0) or 0) * pread
        + (getattr(usage, "cache_creation_input_tokens", 0) or 0) * pwrite
    ) / 1e6


def create(
    *,
    task: str,
    system: str,
    messages: list[dict[str, Any]],
    effort: str = "low",
    tools: list[dict[str, Any]] | None = None,
    output_schema: dict[str, Any] | None = None,
    max_tokens: int = 16000,
    prompt_version: str = "v1",
    model: str | None = None,
) -> Any:
    """One Messages API call with caching, fallback and telemetry."""
    if telemetry.tokens_today >= settings.daily_token_cap:
        raise LLMUnavailable("daily token cap reached")
    if settings.provider is None:
        raise LLMUnavailable("no LLM API key is configured")
    model = model or settings.active_model
    if settings.provider == "gemini":
        return _record(task, model, prompt_version, lambda: gemini.create(
            system=system, messages=messages, effort=effort, tools=tools, output_schema=output_schema,
            max_tokens=max_tokens, model=model))
    kwargs: dict[str, Any] = {
        "model": model,
        "max_tokens": max_tokens,
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "messages": messages,
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": effort},
        "betas": [FALLBACK_BETA],
        "fallbacks": "default",
    }
    if tools:
        kwargs["tools"] = tools
    if output_schema:
        kwargs["output_config"]["format"] = {"type": "json_schema", "schema": output_schema}
    return _record(task, model, prompt_version, lambda: client().beta.messages.create(**kwargs))


def _record(task: str, model: str, prompt_version: str, call: Any) -> Any:
    """Run one provider call and log tokens, cost, latency and errors to telemetry."""
    t0 = time.perf_counter()
    try:
        resp = call()
    except (anthropic.APIError, gemini.APIError, gemini.QuotaExceeded) as e:
        telemetry.add(CallRecord(
            ts=datetime.now(UTC).isoformat(), task=task, model=model, input_tokens=0, output_tokens=0,
            cache_read_tokens=0, cache_write_tokens=0, latency_ms=int((time.perf_counter() - t0) * 1000),
            cost_usd=0.0, stop_reason=None, prompt_version=prompt_version, ok=False, error=type(e).__name__,
        ))
        if isinstance(e, gemini.QuotaExceeded):
            raise QuotaExhausted(str(e)) from e
        raise
    u = resp.usage
    served_by = resp.model or model
    fallback = (any(getattr(i, "type", "") == "fallback_message" for i in (getattr(u, "iterations", None) or []))
                or not served_by.startswith(model))
    telemetry.add(CallRecord(
        ts=datetime.now(UTC).isoformat(), task=task, model=served_by,
        input_tokens=u.input_tokens or 0, output_tokens=u.output_tokens or 0,
        cache_read_tokens=getattr(u, "cache_read_input_tokens", 0) or 0,
        cache_write_tokens=getattr(u, "cache_creation_input_tokens", 0) or 0,
        latency_ms=int((time.perf_counter() - t0) * 1000), cost_usd=round(_cost(served_by, u), 6),
        stop_reason=resp.stop_reason, prompt_version=prompt_version, fallback=fallback,
    ))
    return resp


def text_of(resp: Any) -> str:
    return "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
