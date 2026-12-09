"""Gemini adapter (ADR-024): the same request and response shape as the Anthropic path.

llm.create() builds an Anthropic-style request (system text, messages of content blocks,
tools with input_schema, an optional JSON output schema). This module translates it to a
google-genai generate_content call and translates the answer back into objects with the
attributes callers already read: .content blocks of type text / tool_use, .stop_reason
(end_turn | tool_use | max_tokens | refusal), .model and .usage. So the copilot loop,
report, anomaly explainer and column mapper run unchanged on either provider.

Gemini attaches thought signatures to the parts of a model turn and rejects a later
request that drops them (MISSING_THOUGHT_SIGNATURE). Every block keeps its original
Part, and model turns are sent back from those Parts unchanged.
"""
from __future__ import annotations

import json
import re
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx2
from google import genai
from google.genai import errors, types

from app.config import settings

APIError = errors.APIError


class QuotaExceeded(RuntimeError):
    """HTTP 429 from Google on the main and fallback models (free tier: per-minute and per-day caps)."""


def _is_quota(e: Exception) -> bool:
    return isinstance(e, errors.ClientError) and getattr(e, "code", None) == 429


def _quota_message(e: Exception) -> str:
    daily = "per day" in str(e).lower() or "PerDay" in str(e)
    m = re.search(r"retry in ([\d.]+)s", str(e), re.IGNORECASE)
    wait = "" if daily or not m else f", retry in {float(m.group(1)):.0f}s"
    return ("Gemini daily request quota used up (HTTP 429 RESOURCE_EXHAUSTED, per day)" if daily
            else f"Gemini per-minute request limit reached (HTTP 429 RESOURCE_EXHAUSTED{wait})")
# Worth serving from the fallback model: overloaded (5xx after retries), timed out, or unreachable.
try:  # httpx is a dev-only dependency; the production image has only httpx2 (found on the first Render deploy)
    import httpx

    _HTTPX: tuple[type[Exception], ...] = (httpx.TimeoutException, httpx.ConnectError)
except ImportError:
    _HTTPX = ()
TRANSIENT = (errors.ServerError, httpx2.TimeoutException, httpx2.ConnectError, *_HTTPX)
REFUSALS = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "MODEL_ARMOR"}
EFFORT_LEVEL = {"low": "LOW", "medium": "MEDIUM", "high": "HIGH"}
EFFORT_BUDGET = {"low": 1024, "medium": 4096, "high": 12000}  # Gemini 2.x uses a token budget instead


@dataclass
class Block:
    type: str  # text | tool_use | thinking
    text: str | None = None
    id: str | None = None
    name: str | None = None
    input: dict[str, Any] | None = None
    call_id: str | None = None  # Gemini's own function-call id, if it sent one
    raw: Any = field(default=None, repr=False)  # the original Part, echoed back unchanged
    model: str | None = None  # the model that wrote it: later turns must go back to the same model


@dataclass
class Usage:
    input_tokens: int
    output_tokens: int
    cache_read_input_tokens: int
    cache_creation_input_tokens: int = 0
    iterations: list[Any] | None = None


@dataclass
class Response:
    content: list[Block]
    stop_reason: str
    model: str
    usage: Usage


_client: genai.Client | None = None


def client() -> genai.Client:
    global _client
    if _client is None:
        # Retries 408/429/5xx and timeouts with backoff; Gemini returns 503 "high demand" spikes, and an
        # overloaded model can also just hang, so each attempt is capped at 45s.
        _client = genai.Client(api_key=settings.gemini_api_key, http_options=types.HttpOptions(
            timeout=45_000, retry_options=types.HttpRetryOptions(
                # Not 429: a quota needs ~a minute (or a day), so go straight to the fallback model.
                attempts=3, initial_delay=1.0, max_delay=8.0, http_status_codes=[408, 500, 502, 503, 504])))
    return _client


def _to_contents(messages: list[dict[str, Any]]) -> list[types.Content]:
    calls: dict[str, tuple[str, str | None]] = {}  # our tool_use id -> (function name, Gemini's id)
    out: list[types.Content] = []
    for m in messages:
        role = "model" if m["role"] == "assistant" else "user"
        content = m["content"]
        parts: list[types.Part] = []
        if isinstance(content, str):
            parts.append(types.Part(text=content))
        else:
            for b in content:
                if isinstance(b, Block):
                    if b.type == "tool_use":
                        calls[b.id or ""] = (b.name or "", b.call_id)
                    if b.raw is not None:
                        parts.append(b.raw)
                    elif b.type == "text":
                        parts.append(types.Part(text=b.text or ""))
                    elif b.type == "tool_use":
                        parts.append(types.Part(function_call=types.FunctionCall(
                            id=b.call_id, name=b.name, args=b.input or {})))
                elif b.get("type") == "text":
                    parts.append(types.Part(text=b["text"]))
                elif b.get("type") == "tool_result":
                    name, call_id = calls.get(b["tool_use_id"], ("unknown", None))
                    raw = b.get("content")
                    try:
                        payload = json.loads(raw) if isinstance(raw, str) else raw
                    except json.JSONDecodeError:
                        payload = raw
                    if not isinstance(payload, dict):
                        payload = {"result": payload}
                    if b.get("is_error"):
                        payload = {"error": payload}
                    parts.append(types.Part(function_response=types.FunctionResponse(
                        id=call_id, name=name, response=payload)))
        out.append(types.Content(role=role, parts=parts))
    return out


def _tools(tools: list[dict[str, Any]]) -> list[types.Tool]:
    return [types.Tool(function_declarations=[
        types.FunctionDeclaration(name=t["name"], description=t.get("description", ""),
                                  parameters_json_schema=t["input_schema"])
        for t in tools
    ])]


def _thinking(model: str, effort: str) -> types.ThinkingConfig:
    if model.startswith("gemini-2"):
        return types.ThinkingConfig(thinking_budget=EFFORT_BUDGET.get(effort, 1024))
    return types.ThinkingConfig(thinking_level=EFFORT_LEVEL.get(effort, "LOW"))


_FENCE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL)


def _from_response(resp: types.GenerateContentResponse, model: str, json_mode: bool) -> Response:
    cand = resp.candidates[0] if resp.candidates else None
    blocks: list[Block] = []
    for p in (cand.content.parts if cand and cand.content and cand.content.parts else []):
        if p.thought:
            blocks.append(Block(type="thinking", raw=p))
        elif p.function_call:
            fc = p.function_call
            blocks.append(Block(type="tool_use", id=f"gem_{uuid.uuid4().hex[:12]}", name=fc.name,
                                input=dict(fc.args or {}), call_id=fc.id, raw=p))
        elif p.text is not None:
            blocks.append(Block(type="text", text=p.text, raw=p))
    for b in blocks:
        b.model = model
    if json_mode:  # some models wrap JSON in a fence even when asked not to
        for b in blocks:
            if b.type == "text" and b.text and (m := _FENCE.match(b.text)):
                b.text = m.group(1)

    finish = cand.finish_reason.name if cand and cand.finish_reason else None
    blocked = resp.prompt_feedback is not None and resp.prompt_feedback.block_reason is not None
    if any(b.type == "tool_use" for b in blocks):
        stop = "tool_use"
    elif blocked or finish in REFUSALS:
        stop = "refusal"
    elif finish == "MAX_TOKENS":
        stop = "max_tokens"
    elif finish in (None, "STOP", "FINISH_REASON_UNSPECIFIED"):
        stop = "end_turn"
    else:
        stop = finish.lower()

    u = resp.usage_metadata
    cached = (u.cached_content_token_count or 0) if u else 0
    prompt = (u.prompt_token_count or 0) if u else 0
    output = ((u.candidates_token_count or 0) + (u.thoughts_token_count or 0)) if u else 0
    return Response(content=blocks, stop_reason=stop, model=resp.model_version or model,
                    usage=Usage(input_tokens=max(prompt - cached, 0), output_tokens=output,
                                cache_read_input_tokens=cached))


def create(*, system: str, messages: list[dict[str, Any]], effort: str, tools: list[dict[str, Any]] | None,
           output_schema: dict[str, Any] | None, max_tokens: int, model: str) -> Response:
    # A conversation stays on the model that started it (thought signatures are model-bound),
    # including when its first turn was served by the fallback model.
    model = next((b.model for m in messages if m["role"] == "assistant" and isinstance(m["content"], list)
                  for b in m["content"] if isinstance(b, Block) and b.model), model)
    config = types.GenerateContentConfig(
        system_instruction=system,
        max_output_tokens=max_tokens,
        thinking_config=_thinking(model, effort),
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    )
    if tools:
        config.tools = _tools(tools)
        # VALIDATED: the model may call a tool or answer, and calls must match the schema (like strict: true).
        config.tool_config = types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode="VALIDATED"))
    if output_schema:
        config.response_mime_type = "application/json"
        config.response_json_schema = output_schema
    contents = _to_contents(messages)
    try:
        resp = client().models.generate_content(model=model, contents=contents, config=config)
    except (*TRANSIENT, errors.ClientError) as e:
        # Overloaded, hung or over quota after retries: serve this turn from the fallback model (quotas
        # are per model), like the Claude path's server-side fallback. Not mid-conversation: thought
        # signatures are tied to a model.
        if isinstance(e, errors.ClientError) and not _is_quota(e):
            raise
        fallback = settings.gemini_fallback_model
        if not fallback or fallback == model or any(c.role == "model" for c in contents):
            if _is_quota(e):
                raise QuotaExceeded(_quota_message(e)) from e
            raise
        try:
            resp = client().models.generate_content(model=fallback, contents=contents, config=config)
        except errors.ClientError as e2:
            if _is_quota(e2):
                raise QuotaExceeded(_quota_message(e2)) from e2
            raise
        model = fallback
    return _from_response(resp, model, json_mode=bool(output_schema))
