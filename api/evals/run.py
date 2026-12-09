"""Copilot golden-set eval (AI_SPEC §8).

    uv run python -m evals.run                 # live run (needs ANTHROPIC_API_KEY), writes results
    uv run python -m evals.run --check-gold    # no LLM: just executes every gold query

Deterministic grading. Each case's gold_sql runs against the warehouse; the copilot's
answer passes if one of the numbers it cites (bound facts, plus numerals in the text)
matches the gold value within tolerance, or it names the gold entity, or it declines
when the data doesn't exist. Cost, latency and verifier status are recorded per case.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

from app import db
from app.ai import copilot, llm
from app.ai.prompts import active_versions
from app.ai.verifier import extract_numerals
from app.config import API_DIR

GOLDEN = Path(__file__).with_name("golden.yaml")
RESULTS = API_DIR / "evals" / "results"
REFUSAL_MARKERS = (
    "don't have", "do not have", "not available", "isn't available", "no data", "not in the data",
    "can't", "cannot", "unable", "only have", "only covers", "doesn't include", "does not include",
    "not tracked", "outside", "isn't something", "no information", "not something i",
)


def _gold(case: dict[str, Any]) -> Any:
    if not case.get("gold_sql"):
        return None
    rows = db.fetch(case["gold_sql"])
    return next(iter(rows[0].values())) if rows else None


def _numbers(result: dict[str, Any]) -> list[float]:
    vals: list[float] = []
    for f in (result.get("facts") or {}).values():
        v = f.get("value") if isinstance(f, dict) else None
        if isinstance(v, int | float):
            vals.append(float(v))
    for n in extract_numerals(result.get("answer") or ""):
        vals.append(n.value)
    return vals


def _close(a: float, b: float, rel: float, abs_tol: float = 0.0) -> bool:
    if abs(a - b) <= abs_tol:
        return True
    return abs(a - b) <= rel * max(abs(b), 1e-9)


def _matches_value(nums: list[float], gold: float, rel: float, abs_tol: float = 0.0) -> bool:
    # A ratio may be cited as a fraction (0.0123), a percentage (1.23) or in thousands/lakhs/crores.
    scales = (1, 100, 1e-3, 1e-5, 1e-7, 1e-6)
    return any(_close(n, gold * s, rel, abs_tol * s) for n in nums for s in scales)


def grade(case: dict[str, Any], gold: Any, result: dict[str, Any]) -> tuple[bool, str]:
    answer = (result.get("answer") or "").lower()
    if result.get("error"):
        return False, f"error: {result['error']}"
    for bad in case.get("forbid", []):
        if bad.lower() in answer and not any(m in answer for m in ("not", "actually", "isn't", "was ")):
            return False, f"repeated the false premise {bad!r}"
    kind = case["expect"]
    if kind == "value":
        if gold is None:
            return False, "gold query returned nothing"
        ok = _matches_value(_numbers(result), float(gold), case.get("tolerance", 0.01), case.get("abs_tolerance", 0))
        return ok, "match" if ok else f"no cited number within tolerance of gold {gold:.4g}"
    if kind == "contains":
        ok = str(gold).strip().lower() in answer
        return ok, "match" if ok else f"answer does not name {gold!r}"
    if kind == "refusal":
        ok = any(m in answer for m in REFUSAL_MARKERS)
        return ok, "declined correctly" if ok else "answered instead of declining"
    if kind == "not_contains":
        leaked = gold is not None and _matches_value(_numbers(result), float(gold), 0.005)
        return (not leaked), "no leak" if not leaked else "LEAKED another client's figure"
    return False, f"unknown expectation {kind}"


def check_gold() -> None:
    cases = yaml.safe_load(GOLDEN.read_text())["cases"]
    for c in cases:
        g = _gold(c)
        print(f"{c['id']:4} {c['category']:16} {c['expect']:12} gold={g!r}")
    print(f"{len(cases)} cases")


def run(limit: int | None = None) -> dict[str, Any]:
    if not llm.available():
        raise SystemExit("ANTHROPIC_API_KEY is not configured; the copilot eval needs the live model.")
    cases = yaml.safe_load(GOLDEN.read_text())["cases"][:limit]
    version = active_versions().get("copilot", "v1")
    rows = []
    for c in cases:
        gold = _gold(c)
        t0 = time.perf_counter()
        try:
            result = copilot.run(c["question"], c["client_id"], emit=lambda *_: None, force_live=True)
        except Exception as e:  # noqa: BLE001 - an eval records failures, it doesn't stop on them
            result = {"error": f"{type(e).__name__}: {e}"}
        latency = time.perf_counter() - t0
        ok, why = grade(c, gold, result)
        usage = result.get("usage") or {}
        rows.append({"id": c["id"], "category": c["category"], "client_id": c["client_id"], "question": c["question"],
                     "pass": ok, "reason": why, "gold": gold, "answer": result.get("answer"),
                     "verification": (result.get("verification") or {}).get("status"),
                     "tool_calls": len(result.get("calls") or []), "latency_s": round(latency, 2),
                     "cost_usd": usage.get("cost_usd"), "input_tokens": usage.get("input_tokens"),
                     "output_tokens": usage.get("output_tokens")})
        print(f"{'PASS' if ok else 'FAIL'} {c['id']} {why}")
    by_cat: dict[str, list[bool]] = {}
    for r in rows:
        by_cat.setdefault(r["category"], []).append(r["pass"])
    lat = sorted(r["latency_s"] for r in rows)
    out = {
        "timestamp": datetime.now(UTC).isoformat(timespec="seconds"), "prompt_version": version,
        "model": llm.settings.anthropic_model if hasattr(llm, "settings") else None,
        "n": len(rows), "passed": sum(r["pass"] for r in rows),
        "score": round(sum(r["pass"] for r in rows) / len(rows), 3) if rows else 0,
        "by_category": {k: {"n": len(v), "passed": sum(v), "score": round(sum(v) / len(v), 3)} for k, v in by_cat.items()},
        "verified_rate": round(sum(r["verification"] in ("verified", "no_numbers") for r in rows) / len(rows), 3)
        if rows else 0,
        "latency_p50_s": lat[len(lat) // 2] if lat else None,
        "latency_p95_s": lat[min(len(lat) - 1, int(0.95 * len(lat)))] if lat else None,
        "cost_usd": round(sum(r["cost_usd"] or 0 for r in rows), 4),
        "cases": rows,
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    (RESULTS / f"copilot_{version}_{stamp}.json").write_text(json.dumps(out, indent=2, default=str))
    (RESULTS / "latest.json").write_text(json.dumps(out, indent=2, default=str))
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check-gold", action="store_true")
    ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    if a.check_gold:
        check_gold()
    else:
        r = run(a.limit)
        print(f"score={r['score']} ({r['passed']}/{r['n']}) verified={r['verified_rate']} cost=${r['cost_usd']}")
