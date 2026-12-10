"""Copilot: the model decides what to ask, SQL computes, the server renders numbers,
the verifier checks (AI_SPEC §2–3).

Loop: Messages API with strict tools + a JSON-schema final answer. Each tool call
is executed server-side and streamed to the UI as an event (with its SQL). The
final answer's {{fact:id}} placeholders are rendered from tool results and then
verified independently.

Demo reliability (ADR-015, ADR-021): answers to scripted questions are recorded
to demo_cache/copilot.json. In DEMO_MODE a recorded answer is replayed (marked
`replayed: true`); the UI offers "run live" to bypass it.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app import db
from app.ai import llm
from app.ai.prompts import load
from app.ai.render import render, to_markdown_with_chips
from app.ai.tools import FINAL_SCHEMA, ToolContext, execute, tool_definitions
from app.ai.verifier import known_strings_from, verify
from app.config import settings
from app.metrics.semantic import data_end_date, resolve_dates, schema_doc

MAX_STEPS = 6
CACHE_FILE = Path(__file__).with_name("demo_cache") / "copilot.json"
_cache_lock = threading.Lock()

Emit = Callable[[dict[str, Any]], None]


def _system_prompt() -> tuple[str, str]:
    text, version = load("copilot")
    tables = (
        "Warehouse tables available to run_sql (all auto-filtered to the selected client):\n"
        "- fct_ad_daily(date, client_id, platform, account_id, campaign_id, campaign_name, campaign_name_raw, "
        "channel_type, spend_native, currency_native, fx_rate, spend, impressions, clicks, conversions, "
        "conversion_value, attribution_window, source_file, dq_flags)\n"
        "- dim_campaign(campaign_id, client_id, platform, name, channel_type, first_seen, last_seen, previous_names)\n"
        "- dim_budget_plan(client_id, platform, month, planned_spend)\n"
        "- fct_orders(date, client_id, orders, revenue): first-party orders, the truth that platforms over-claim\n"
        "- dim_client(client_id, name, reporting_currency, timezone, goal, aov)\n"
        "- dim_fx_daily(date, from_ccy, to_ccy, rate): synthetic FX\n"
        "Platform notes: Meta clicks are inline_link_clicks; Google conversions are fractional (data-driven "
        "attribution); attribution windows differ by platform, so platform-claimed conversions overlap and "
        "sum to more than real orders."
    )
    # Stable across requests -> cacheable prefix. Volatile context goes in the user turn.
    return f"{text}\n\n# Semantic layer\n{schema_doc()}\n\n# Tables\n{tables}", version


def _context_block(client: dict[str, Any]) -> str:
    today = data_end_date()
    lw = resolve_dates("last_week")
    return (
        f"<context>\nSelected client: {client['name']} (client_id={client['client_id']}), goal: {client['goal']}, "
        f"reporting currency {client['reporting_currency']}, timezone {client['timezone']}.\n"
        f"Data is complete through {today.isoformat()} ({today.strftime('%A')}); treat that as today. "
        f"'Last week' = {lw[0].isoformat()} to {lw[1].isoformat()}.\n</context>"
    )


def _key(question: str, client_id: str, version: str) -> str:
    norm = re.sub(r"[^a-z0-9 ]", "", question.lower()).strip()
    norm = re.sub(r"\s+", " ", norm)
    return hashlib.sha1(f"{client_id}|{version}|{norm}".encode()).hexdigest()[:16]


def _load_cache() -> dict[str, Any]:
    if CACHE_FILE.exists():
        return json.loads(CACHE_FILE.read_text())
    return {}


def _save_cache(key: str, payload: dict[str, Any]) -> None:
    with _cache_lock:
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        cache = _load_cache()
        cache[key] = payload
        CACHE_FILE.write_text(json.dumps(cache, indent=1, default=str))


def recorded(question: str, client_id: str) -> dict[str, Any] | None:
    _, version = load("copilot")
    return _load_cache().get(_key(question, client_id, version))


def list_recorded() -> list[dict[str, str]]:
    return [{"question": v["question"], "client_id": v["client_id"]} for v in _load_cache().values()]


def _client_row(client_id: str) -> dict[str, Any]:
    rows = db.fetch("SELECT * FROM dim_client WHERE client_id = ?", [client_id])
    if not rows:
        raise ValueError(f"unknown client {client_id}")
    return rows[0]


def run(
    question: str,
    client_id: str,
    emit: Emit,
    history: list[dict[str, str]] | None = None,
    force_live: bool = False,
    record: bool = False,
) -> dict[str, Any]:
    """Answer one question. Emits progress events; returns the final payload."""
    question = question.strip()[:500]
    client = _client_row(client_id)
    system, version = _system_prompt()
    key = _key(question, client_id, version)

    if settings.demo_mode and not force_live and not history:
        cached = _load_cache().get(key)
        if cached:
            return _replay(cached, emit)

    if not llm.available():
        cached = _load_cache().get(key)
        if cached:
            return _replay(cached, emit)
        raise llm.LLMUnavailable(
            "Live AI is not configured on this deployment. Try one of the suggested questions, which have "
            "recorded answers."
        )

    t0 = time.perf_counter()
    ctx = ToolContext(client_id, client["reporting_currency"])
    tools = tool_definitions()
    messages: list[dict[str, Any]] = []
    for turn in (history or [])[-6:]:
        messages.append({"role": turn["role"], "content": turn["content"]})
    messages.append({"role": "user", "content": f"{_context_block(client)}\n\nQuestion: {question}"})

    calls: list[dict[str, Any]] = []
    final: dict[str, Any] | None = None
    usage_total = {"input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0, "cost_usd": 0.0}
    emit({"type": "status", "text": "Planning the analysis"})
    for _step in range(MAX_STEPS):
        resp = llm.create(task="copilot", system=system, messages=messages, effort="low", tools=tools,
                          output_schema=FINAL_SCHEMA, prompt_version=version)
        last = llm.telemetry.calls[-1]
        usage_total["input_tokens"] += last.input_tokens
        usage_total["output_tokens"] += last.output_tokens
        usage_total["cache_read_tokens"] += last.cache_read_tokens
        usage_total["cost_usd"] += last.cost_usd

        if resp.stop_reason == "refusal":
            final = {"answer": "I can't help with that request.", "chart": {"type": "none", "source_call": None,
                     "x": None, "y": [], "series": None}, "followups": []}
            break
        if resp.stop_reason == "max_tokens":
            raise RuntimeError("the model ran out of output tokens")
        messages.append({"role": "assistant", "content": resp.content})
        tool_uses = [b for b in resp.content if getattr(b, "type", "") == "tool_use"]
        if resp.stop_reason == "tool_use" and tool_uses:
            results = []
            for tu in tool_uses:
                emit({"type": "tool_call", "name": tu.name, "input": tu.input})
                content, ui, is_err = execute(tu.name, tu.input, ctx)
                calls.append(ui)
                emit({"type": "tool_result", **ui})
                results.append({"type": "tool_result", "tool_use_id": tu.id, "content": content,
                                **({"is_error": True} if is_err else {})})
            messages.append({"role": "user", "content": results})
            emit({"type": "status", "text": "Writing the answer"})
            continue
        text = llm.text_of(resp)
        try:
            final = json.loads(text)
        except json.JSONDecodeError:
            final = {"answer": text, "chart": {"type": "none", "source_call": None, "x": None, "y": [],
                                               "series": None}, "followups": []}
        break
    if final is None:
        raise RuntimeError("the copilot did not finish within the step limit")

    payload = _finalize(question, client, final, ctx, calls, version)
    payload["usage"] = {**usage_total, "latency_ms": int((time.perf_counter() - t0) * 1000),
                        "cost_usd": round(usage_total["cost_usd"], 5)}
    if record or settings.record_demo:
        _save_cache(key, payload)
    return payload


def _finalize(question: str, client: dict[str, Any], final: dict[str, Any], ctx: ToolContext,
              calls: list[dict[str, Any]], version: str) -> dict[str, Any]:
    template = final.get("answer", "")
    rendered, used, _unknown = render(template, ctx.facts, ctx.currency)
    tool_results = list(ctx.results.values())
    v = verify(template, rendered, ctx.facts, tool_results, known_strings_from(tool_results))
    used_facts = {fid: {**ctx.facts[fid], "sql": ctx.results.get(fid.split(".")[0], {}).get("sql")}
                  for fid in dict.fromkeys(used)}
    return {
        "question": question,
        "client_id": client["client_id"],
        "answer": rendered,
        "answer_markdown": to_markdown_with_chips(template, ctx.facts, ctx.currency),
        "answer_template": template,
        "facts": used_facts,
        "calls": calls,
        "chart": final.get("chart"),
        "followups": final.get("followups", [])[:3],
        "verification": v.to_dict(),
        "currency": ctx.currency,
        "prompt_version": version,
        "model": settings.active_model,
        "replayed": False,
    }


def _replay(cached: dict[str, Any], emit: Emit) -> dict[str, Any]:
    """Replay a recorded answer with the same event sequence, so the UI behaves identically.

    No added delay (labour illusion, DESIGN.md): a recorded answer has no planning or writing left
    to do, so the status names the one real step, and the recorded tool steps arrive as fast as
    they load instead of being paced to look like work.
    """
    emit({"type": "status", "text": "Loading the recorded answer"})
    for c in cached.get("calls", []):
        emit({"type": "tool_call", "name": c["name"], "input": c["input"]})
        emit({"type": "tool_result", **c})
    return {**cached, "replayed": True}
