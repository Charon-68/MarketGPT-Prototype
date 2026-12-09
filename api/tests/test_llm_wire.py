"""The LLM code paths, end to end through the real anthropic SDK, with no key and no network.

An httpx2 MockTransport stands in for api.anthropic.com. It records every request body
and plays the model: a tool call first, then a final answer that cites a returned fact.
This pins the wire format the live demo depends on (fallback beta, strict tools,
adaptive thinking, structured output, thinking blocks echoed back unchanged) and runs
the demo recorder against temporary cache files.
"""
from __future__ import annotations

import json
from typing import Any

import anthropic
import httpx2
import pytest

from app.ai import anomalies, copilot, llm, record_demo, report
from app.config import settings


class FakeClaude:
    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []

    def __call__(self, req: httpx2.Request) -> httpx2.Response:
        body = json.loads(req.content)
        self.requests.append({"headers": dict(req.headers), "body": body})
        props = body["output_config"].get("format", {}).get("schema", {}).get("properties", {})
        if "explanations" in props:
            alerts = json.loads(body["messages"][0]["content"])["alerts"]
            out = {"explanations": [{"id": a["id"], "text": f"{a['metric']} moved on {a['platform']}.",
                                     "next_check": "Check the platform's change history."} for a in alerts]}
            return self._reply([{"type": "text", "text": json.dumps(out)}], "end_turn")
        if "headline" in props:
            out = {"headline": "A steady week.", "highlights": ["Spend held steady."],
                   "concerns": ["Watch CPA on Meta."], "next_steps": ["Review creatives."]}
            return self._reply([{"type": "text", "text": json.dumps(out)}], "end_turn")
        # copilot: tool call on the first turn, then cite the first fact the tool returned
        last = body["messages"][-1]["content"]
        if isinstance(last, str):
            return self._reply([
                {"type": "thinking", "thinking": "", "signature": "sig-1"},
                {"type": "tool_use", "id": "toolu_1", "name": "query_metrics", "input": {
                    "metrics": ["spend", "roas"], "dimensions": ["platform"], "platforms": [], "campaign_ids": [],
                    "date_preset": "last_30d", "start_date": None, "end_date": None, "compare_to": "none",
                    "order_by": "roas", "order_dir": "desc", "limit": 10}},
            ], "tool_use")
        fact = json.loads(last[0]["content"])["facts"][0]
        final = {"answer": f"{fact['label']} was {{{{fact:{fact['id']}}}}} over the last 30 days.",
                 "chart": {"type": "bar", "source_call": None, "x": None, "y": [], "series": None},
                 "followups": ["And last week?"]}
        return self._reply([{"type": "text", "text": json.dumps(final)}], "end_turn")

    def _reply(self, content: list[dict[str, Any]], stop: str) -> httpx2.Response:
        return httpx2.Response(200, json={
            "id": f"msg_{len(self.requests)}", "type": "message", "role": "assistant", "model": "claude-opus-5-5",
            "content": content, "stop_reason": stop, "stop_sequence": None,
            "usage": {"input_tokens": 1000, "output_tokens": 200, "cache_read_input_tokens": 3000,
                      "cache_creation_input_tokens": 0},
        })


@pytest.fixture
def fake(monkeypatch, tmp_path):
    claude = FakeClaude()
    monkeypatch.setattr(settings, "anthropic_api_key", "sk-test-not-real")
    monkeypatch.setattr(settings, "llm_provider", "anthropic")
    monkeypatch.setattr(settings, "demo_mode", False)
    monkeypatch.setattr(llm, "_client", anthropic.Anthropic(
        api_key="sk-test-not-real", http_client=httpx2.Client(transport=httpx2.MockTransport(claude))))
    monkeypatch.setattr(llm, "telemetry", llm.Telemetry())
    monkeypatch.setattr(copilot, "CACHE_FILE", tmp_path / "copilot.json")
    monkeypatch.setattr(report, "CACHE", tmp_path / "reports.json")
    monkeypatch.setattr(anomalies, "CACHE_PATH", tmp_path / "anomaly_explanations.json")
    return claude


def test_copilot_wire_format_and_verified_answer(fake, tmp_path):
    events: list[dict[str, Any]] = []
    out = copilot.run("Compare ROAS by platform for the last 30 days", "lumen", events.append,
                      force_live=True, record=True)

    assert len(fake.requests) == 2
    for r in fake.requests:
        b = r["body"]
        assert r["headers"]["anthropic-beta"] == llm.FALLBACK_BETA
        assert b["model"] == "claude-opus-5-5" and b["fallbacks"] == "default"
        assert b["thinking"] == {"type": "adaptive"} and b["output_config"]["effort"] == "low"
        assert b["output_config"]["format"]["type"] == "json_schema"
        assert b["system"][-1]["cache_control"] == {"type": "ephemeral"}
        assert "tool_choice" not in b  # forced tool choice is a 400 on Opus 5.5
        assert all(t["strict"] and not t["input_schema"]["additionalProperties"] for t in b["tools"])
    echo = fake.requests[1]["body"]["messages"][1]
    assert echo["role"] == "assistant"
    assert [c["type"] for c in echo["content"]] == ["thinking", "tool_use"]
    assert echo["content"][0]["signature"] == "sig-1"  # thinking block passed back unchanged

    assert out["verification"]["status"] == "verified" and out["verification"]["checked"] >= 1
    assert "{{fact:" not in out["answer"]
    assert [e["type"] for e in events] == ["status", "tool_call", "tool_result", "status"]
    assert out["usage"]["cost_usd"] > 0
    assert copilot.recorded("Compare ROAS by platform for the last 30 days", "lumen")


def test_record_demo_writes_reports_and_explanations(fake, tmp_path):
    code = record_demo.main(["--only", "reports", "--only", "anomalies", "--client", "lumen"])
    assert code == 0
    reports = json.loads((tmp_path / "reports.json").read_text())
    assert [r["mode"] for r in reports.values()] == ["ai"]
    expl = json.loads((tmp_path / "anomaly_explanations.json").read_text())
    lumen_alerts = [a for a in anomalies.all_alerts() if a["client_id"] == "lumen"]
    assert lumen_alerts and set(expl) == {a["id"] for a in lumen_alerts}
    assert all(a["explanation"] for a in anomalies.all_alerts() if a["client_id"] == "lumen")
    efforts = sorted(r["body"]["output_config"]["effort"] for r in fake.requests)
    assert efforts == ["medium", "medium"]


def test_record_demo_needs_a_key(monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", "")
    assert record_demo.main(["--only", "reports"]) == 2


def test_recorder_waits_out_rate_limits(monkeypatch):
    waits: list[float] = []
    monkeypatch.setattr(record_demo.time, "sleep", waits.append)
    calls = iter([RuntimeError("429 RESOURCE_EXHAUSTED ... Please retry in 16.98s."), "ok"])

    def flaky():
        v = next(calls)
        if isinstance(v, Exception):
            raise v
        return v

    assert record_demo._quota_retry(flaky, "q") == "ok" and waits == [pytest.approx(18.98)]
    with pytest.raises(ValueError):  # anything that isn't a rate limit is not retried
        record_demo._quota_retry(lambda: (_ for _ in ()).throw(ValueError("boom")), "q")
    with pytest.raises(RuntimeError):  # a daily quota won't clear by waiting
        record_demo._quota_retry(lambda: (_ for _ in ()).throw(RuntimeError("429 quota PerDay")), "q")
