"""Shared fixtures: build the whole warehouse ONCE per test session into a temp dir.

Building into a temp dir (not the repo's data/) keeps tests hermetic and lets them run in
parallel with a developer's own build.
"""
from __future__ import annotations

import duckdb
import pandas as pd
import pytest

from app.pipeline.build import build
from app.pipeline.generate import generate


@pytest.fixture(autouse=True)
def _no_real_llm(monkeypatch):
    """Tests never reach a real LLM, even when api/.env holds a key. Tests that exercise
    the LLM path set a fake key and a mocked transport themselves."""
    from app.ai import gemini, llm
    from app.config import settings

    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "anthropic_api_key", None)
    monkeypatch.setattr(settings, "llm_provider", "auto")
    monkeypatch.setattr(llm, "_client", None)
    monkeypatch.setattr(gemini, "_client", None)


@pytest.fixture(scope="session")
def gen():
    return generate()


@pytest.fixture(scope="session")
def built(tmp_path_factory):
    data_dir = tmp_path_factory.mktemp("data")
    summary = build(data_dir, verbose=False)
    return data_dir, summary


@pytest.fixture(scope="session")
def data_dir(built):
    return built[0]


@pytest.fixture(scope="session")
def con(built):
    c = duckdb.connect(str(built[1].db_path), read_only=True)
    yield c
    c.close()


@pytest.fixture(scope="session")
def fct(con) -> pd.DataFrame:
    df = con.execute("SELECT * FROM fct_ad_daily").df()
    df["date"] = pd.to_datetime(df["date"])
    return df


@pytest.fixture(scope="session")
def mess(gen) -> dict:
    return gen.mess


@pytest.fixture(scope="session")
def vs_truth(fct, gen) -> pd.DataFrame:
    """Warehouse rows joined to generator truth on the natural key."""
    truth = gen.ad_daily.rename(columns=lambda c: c if c in
                                {"date", "client_id", "platform", "campaign_id"} else f"t_{c}")
    return fct.merge(truth, on=["date", "client_id", "platform", "campaign_id"], how="left")


def dq_row(con, check: str, client: str, platform: str | None) -> dict:
    import json

    q = "SELECT failed_rows, severity, details_json FROM dq_results WHERE check_name = ? " \
        "AND client_id = ? AND " + ("platform IS NULL" if platform is None else "platform = ?")
    params = [check, client] + ([] if platform is None else [platform])
    rows = con.execute(q, params).fetchall()
    assert len(rows) == 1, (check, client, platform, rows)
    failed, severity, details = rows[0]
    return {"failed_rows": failed, "severity": severity, "details": json.loads(details)}
