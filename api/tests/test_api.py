"""End-to-end API tests against the built warehouse (no LLM calls)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import DATA_DIR
from app.main import app
from app.routers.portal import make_token

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


@pytest.mark.parametrize("path", [
    "/api/clients", "/api/meta", "/api/overview?client=lumen&preset=last_30d",
    "/api/timeseries?client=lumen&preset=last_90d&metrics=spend,roas&split=true",
    "/api/platforms?client=kora&preset=last_30d", "/api/campaigns?client=northwind&preset=last_30d",
    "/api/pacing?client=chaipoint", "/api/dq?client=lumen", "/api/reconciliation?client=lumen", "/api/lineage",
    "/api/anomalies", "/api/advisor?client=lumen", "/api/copilot/suggested?client=lumen", "/api/prompts",
    "/api/evals", "/api/ai/telemetry",
])
def test_endpoints_ok(path):
    r = client.get(path)
    assert r.status_code == 200, r.text


def test_overview_kpis_have_facts():
    body = client.get("/api/overview?client=lumen&preset=last_30d").json()
    assert len(body["kpis"]) >= 8
    spend = next(k for k in body["kpis"] if k["metric"] == "spend")
    assert spend["value"] > 0 and spend["previous"] > 0


def test_report_template_fallback_is_verified(monkeypatch, tmp_path):
    from app.ai import report

    monkeypatch.setattr(report, "CACHE", tmp_path / "reports.json")  # no recorded AI reports, no key
    r = client.get("/api/report?client=kora").json()
    assert r["mode"] == "template" and r["headline"] and r["highlights"]
    assert r["verification"]["status"] in ("verified", "no_numbers")


def test_recorded_ai_reports_verify():
    """Every committed AI report must pass the verifier (empty until recorded)."""
    from app.ai import report

    for key, r in report._load_cache().items():
        assert r["mode"] == "ai" and r["verification"]["status"] in ("verified", "no_numbers"), key


def test_portal_token_roundtrip_and_tamper():
    tok = client.get("/api/portal-token?client=lumen").json()["token"]
    assert client.get(f"/api/portal/{tok}").status_code == 200
    bad = tok[:-2] + ("aa" if not tok.endswith("aa") else "bb")
    assert client.get(f"/api/portal/{bad}").status_code in (401, 403, 404)
    assert make_token("lumen") == tok


@pytest.mark.parametrize("sample,platform", [
    ("tiktok_ui_export_kora.csv", "tiktok"), ("agency_custom_export.csv", "meta"),
])
def test_upload_map_confirm(sample, platform):
    raw = (DATA_DIR / "samples" / sample).read_bytes()
    up = client.post("/api/upload", files={"file": (sample, raw, "text/csv")})
    assert up.status_code == 200, up.text
    u = up.json()
    mapping = {m["source_col"]: m["target_col"] for m in u["mapping"]}
    assert {"date", "spend", "campaign_name"} <= {v for v in mapping.values() if v}
    conf = client.post("/api/upload/confirm", json={
        "upload_id": u["upload_id"], "client_id": "kora", "platform": platform, "mapping": mapping})
    assert conf.status_code == 200, conf.text
    c = conf.json()
    assert c["kpis"]["row"] is not None and c["reconciles"] and c["by_campaign"]["rows"]


def test_upload_rejects_non_csv():
    r = client.post("/api/upload", files={"file": ("x.csv", b"\x00\x01\x02", "text/csv")})
    assert r.status_code == 400
