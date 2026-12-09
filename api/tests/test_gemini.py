"""The Gemini adapter (ADR-024), end to end with a fake google-genai client: no key, no network.

The fake plays the model: a function call carrying a thought signature first, then a
final JSON answer (wrapped in a code fence) that cites a returned fact. This pins the
translation in both directions and that model turns are echoed back unchanged.
"""
from __future__ import annotations

import json
from typing import Any

import pytest
from google.genai import types

from app.ai import anomalies, copilot, gemini, llm, record_demo, report
from app.config import settings

SIG = b"thought-signature-1"


class FakeModels:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []
        self.refuse = False

    def generate_content(self, *, model: str, contents: list[types.Content],
                         config: types.GenerateContentConfig) -> types.GenerateContentResponse:
        self.calls.append({"model": model, "contents": contents, "config": config})
        if self.refuse:
            return self._reply([], "SAFETY")
        schema = config.response_json_schema or {}
        props = schema.get("properties", {})
        if "explanations" in props:
            alerts = json.loads(contents[0].parts[0].text)["alerts"]
            out = {"explanations": [{"id": a["id"], "text": f"{a['metric']} moved.", "next_check": "Check it."}
                                    for a in alerts]}
            return self._reply([{"text": json.dumps(out)}])
        if "headline" in props:
            out = {"headline": "A steady week.", "highlights": ["Spend held."], "concerns": ["CPA."],
                   "next_steps": ["Review creatives."]}
            return self._reply([{"text": json.dumps(out)}])
        last = contents[-1].parts[0]
        if last.function_response is None:
            return self._reply([{"function_call": {"id": "fc-1", "name": "query_metrics", "args": {
                "metrics": ["spend", "roas"], "dimensions": ["platform"], "platforms": [], "campaign_ids": [],
                "date_preset": "last_30d", "start_date": None, "end_date": None, "compare_to": "none",
                "order_by": "roas", "order_dir": "desc", "limit": 10}}, "thought_signature": SIG}])
        fact = last.function_response.response["facts"][0]
        final = {"answer": f"{fact['label']} was {{{{fact:{fact['id']}}}}}.",
                 "chart": {"type": "bar", "source_call": None, "x": None, "y": [], "series": None},
                 "followups": ["And last week?"]}
        return self._reply([{"text": "```json\n" + json.dumps(final) + "\n```"}])

    def _reply(self, parts: list[dict[str, Any]], finish: str = "STOP") -> types.GenerateContentResponse:
        return types.GenerateContentResponse.model_validate({
            "candidates": [{"content": {"role": "model", "parts": parts}, "finish_reason": finish}],
            "usage_metadata": {"prompt_token_count": 1000, "candidates_token_count": 100,
                               "thoughts_token_count": 50, "cached_content_token_count": 200},
            "model_version": "gemini-3.8-flash",
        })


class FakeClient:
    def __init__(self) -> None:
        self.models = FakeModels()


@pytest.fixture
def fake(monkeypatch, tmp_path):
    c = FakeClient()
    monkeypatch.setattr(settings, "gemini_api_key", "test-not-real")
    monkeypatch.setattr(settings, "gemini_model", "gemini-3.8-flash")
    monkeypatch.setattr(settings, "demo_mode", False)
    monkeypatch.setattr(gemini, "_client", c)
    monkeypatch.setattr(llm, "telemetry", llm.Telemetry())
    monkeypatch.setattr(copilot, "CACHE_FILE", tmp_path / "copilot.json")
    monkeypatch.setattr(report, "CACHE", tmp_path / "reports.json")
    monkeypatch.setattr(anomalies, "CACHE_PATH", tmp_path / "anomaly_explanations.json")
    return c.models


def test_provider_selection(monkeypatch):
    assert settings.provider is None and not llm.available()
    monkeypatch.setattr(settings, "anthropic_api_key", "a")
    assert settings.provider == "anthropic" and settings.active_model == settings.llm_model
    monkeypatch.setattr(settings, "gemini_api_key", "g")
    assert settings.provider == "gemini" and settings.active_model == settings.gemini_model  # auto: Gemini first
    monkeypatch.setattr(settings, "llm_provider", "anthropic")
    assert settings.provider == "anthropic"


def test_copilot_round_trip_on_gemini(fake):
    events: list[dict[str, Any]] = []
    out = copilot.run("Compare ROAS by platform for the last 30 days", "lumen", events.append,
                      force_live=True, record=True)
    assert len(fake.calls) == 2
    cfg = fake.calls[0]["config"]
    assert cfg.tool_config.function_calling_config.mode.value == "VALIDATED"
    assert {f.name for f in cfg.tools[0].function_declarations} >= {"query_metrics", "run_sql"}
    assert cfg.response_mime_type == "application/json" and cfg.response_json_schema
    assert cfg.thinking_config.thinking_level.value == "LOW"
    assert cfg.automatic_function_calling.disable is True
    assert "Question:" not in cfg.system_instruction  # volatile context stays out of the system prompt

    second = fake.calls[1]["contents"]
    assert [c.role for c in second] == ["user", "model", "user"]
    echoed = second[1].parts[0]
    assert echoed.thought_signature == SIG and echoed.function_call.name == "query_metrics"
    fr = second[2].parts[0].function_response
    assert fr.name == "query_metrics" and fr.id == "fc-1" and fr.response["facts"]

    assert out["verification"]["status"] == "verified"  # the fenced JSON was parsed, the fact bound
    assert "{{fact:" not in out["answer"] and out["followups"] == ["And last week?"]
    assert out["model"] == "gemini-3.8-flash"
    assert [e["type"] for e in events] == ["status", "tool_call", "tool_result", "status"]
    t = llm.telemetry.summary()
    assert t["calls"] == 2 and t["cost_usd"] > 0 and t["cache_hit_ratio"] > 0


def test_refusal_maps_to_refusal(fake):
    fake.refuse = True
    out = copilot.run("anything", "lumen", lambda _e: None, force_live=True)
    assert out["answer"].startswith("I can't help")


def test_report_and_explanations_on_gemini(fake, tmp_path):
    assert record_demo.main(["--only", "reports", "--only", "anomalies", "--client", "kora"]) == 0
    assert [r["mode"] for r in json.loads((tmp_path / "reports.json").read_text()).values()] == ["ai"]
    kora = {a["id"] for a in anomalies.all_alerts() if a["client_id"] == "kora"}
    assert kora and set(json.loads((tmp_path / "anomaly_explanations.json").read_text())) == kora
    assert {c["config"].thinking_config.thinking_level.value for c in fake.calls} == {"MEDIUM"}


def test_gemini_2_uses_a_thinking_budget():
    assert gemini._thinking("gemini-2.5-flash", "medium").thinking_budget == 4096
    assert gemini._thinking("gemini-3.8-flash", "high").thinking_level.value == "HIGH"


def _quota_error(daily: bool = False):
    from google.genai import errors
    msg = ("Generate content requests per day limit exceeded on Free Tier." if daily
           else "Generate content requests per minute limit exceeded on Free Tier. Please retry in 16.9s.")
    return errors.ClientError(429, {"error": {"code": 429, "message": msg, "status": "RESOURCE_EXHAUSTED"}})


def test_quota_on_main_model_is_served_by_fallback(fake, monkeypatch):
    monkeypatch.setattr(settings, "gemini_fallback_model", "gemini-3.5-flash")
    real = fake.generate_content

    def limited(*, model, contents, config):
        if model == "gemini-3.8-flash":
            raise _quota_error()
        return real(model=model, contents=contents, config=config)

    monkeypatch.setattr(fake, "generate_content", limited)
    out = copilot.run("Compare ROAS by platform", "kora", lambda _e: None)
    assert out["verification"]["status"] == "verified"
    # first turn moved to the fallback; the follow-up turn stays on the model that signed it
    assert [c["model"] for c in fake.calls] == ["gemini-3.5-flash", "gemini-3.5-flash"]


def test_quota_on_both_models_is_a_clean_error(fake, monkeypatch):
    monkeypatch.setattr(settings, "gemini_fallback_model", "gemini-3.5-flash")

    def limited(**_kw):
        raise _quota_error(daily=True)

    monkeypatch.setattr(fake, "generate_content", limited)
    with pytest.raises(llm.QuotaExhausted, match="daily request quota"):
        copilot.run("Compare ROAS by platform", "kora", lambda _e: None)


def test_app_imports_without_dev_only_packages():
    """Regression: the first Render deploy crashed at startup on `import httpx`, which only the
    dev dependencies install. Import the whole app with httpx made unimportable."""
    import subprocess
    import sys

    code = "import sys; sys.modules['httpx'] = None; import app.main"
    r = subprocess.run([sys.executable, "-c", code], check=False, capture_output=True, text=True, cwd=".")
    assert r.returncode == 0, r.stderr[-800:]
