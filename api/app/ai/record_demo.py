"""Record everything the deployed demo replays, in one command (ADR-021).

    uv run python -m app.ai.record_demo --dry-run     # what would be recorded; no LLM calls
    uv run python -m app.ai.record_demo               # copilot + reports + anomaly explanations
    uv run python -m app.ai.record_demo --only copilot --client lumen
    uv run python -m app.ai.record_demo --missing-only    # keep verified recordings; redo the rest

Writes to app/ai/demo_cache/ (copilot.json, reports.json, anomaly_explanations.json),
which must be committed: the deployed API replays these before going live.
Stops early once the measured spend passes --max-usd. On a rate limit (HTTP 429, e.g. the
Gemini free tier's 5 requests/minute) it waits as long as the API says and tries again.
"""
from __future__ import annotations

import argparse
import re
import sys
import time
from typing import Any

from app.ai import anomalies, copilot, llm, report
from app.routers.ai import SUGGESTED

PARTS = ("copilot", "reports", "anomalies")
RATE_LIMIT_TRIES = 6


def _quota_retry(fn: Any, label: str) -> Any:
    """Call fn(); on a 429 wait the API's suggested delay (or 30s) and retry."""
    for attempt in range(1, RATE_LIMIT_TRIES + 1):
        try:
            return fn()
        except Exception as e:
            msg = str(e)
            if attempt == RATE_LIMIT_TRIES or not ("429" in msg or "RESOURCE_EXHAUSTED" in msg):
                raise
            m = re.search(r"retry in ([\d.]+)s", msg, re.IGNORECASE)
            wait = min(float(m.group(1)) + 2 if m else 30.0, 120.0)
            if "per day" in msg.lower() or "PerDay" in msg:
                raise  # a daily quota won't clear by waiting
            print(f"  .. {label}: rate limited, waiting {wait:.0f}s (try {attempt + 1}/{RATE_LIMIT_TRIES})")
            time.sleep(wait)
    return None


def _spent() -> float:
    return float(llm.telemetry.summary()["cost_usd"])


def _over(budget: float) -> bool:
    if _spent() > budget:
        print(f"  ! stopping: spend ${_spent():.3f} passed --max-usd {budget}")
        return True
    return False


def _verified(rec: dict[str, Any] | None) -> bool:
    return bool(rec) and rec.get("verification", {}).get("status") in ("verified", "no_numbers")


def record_copilot(clients: list[str], budget: float, dry: bool, missing_only: bool) -> list[dict[str, Any]]:
    rows = []
    for cid in clients:
        for q in SUGGESTED.get(cid, []):
            rec = copilot.recorded(q, cid)
            if dry:
                print(f"  [copilot] {cid}: {q}  ({rec['verification']['status'] if rec else 'new'})")
                continue
            if missing_only and _verified(rec):
                print(f"  [copilot] {cid}: {q} -> kept (verified recording)")
                continue
            if _over(budget):
                return rows
            t0 = time.perf_counter()
            try:
                out = _quota_retry(lambda q=q, cid=cid: copilot.run(q, cid, lambda _e: None, force_live=True,
                                                                     record=True), f"{cid}: {q[:30]}")
                v = out.get("verification", {}).get("status")
                rows.append({"client": cid, "question": q, "ok": True, "verification": v})
                print(f"  [copilot] {cid}: {q} -> {v} in {time.perf_counter() - t0:.1f}s, "
                      f"${out.get('usage', {}).get('cost_usd', 0):.4f}")
            except Exception as e:  # noqa: BLE001 - keep going; the summary lists failures
                rows.append({"client": cid, "question": q, "ok": False, "error": f"{type(e).__name__}: {e}"})
                print(f"  [copilot] {cid}: {q} -> FAILED {type(e).__name__}: {e}")
    return rows


def record_reports(clients: list[str], budget: float, dry: bool, missing_only: bool) -> list[dict[str, Any]]:
    rows = []
    cached = report._load_cache()
    for cid in clients:
        rec = next((r for k, r in cached.items() if k.startswith(f"{cid}|")), None)
        if dry:
            print(f"  [report] {cid}  ({rec['verification']['status'] if rec else 'new'})")
            continue
        if missing_only and _verified(rec):
            print(f"  [report] {cid} -> kept (verified recording)")
            continue
        if _over(budget):
            return rows
        try:
            r = _quota_retry(lambda cid=cid: report.generate(cid, use_llm=True, refresh=True), f"report {cid}")
            rows.append({"client": cid, "ok": r["mode"] == "ai", "verification": r["verification"]["status"]})
            print(f"  [report] {cid} -> mode={r['mode']} verification={r['verification']['status']}")
        except Exception as e:  # noqa: BLE001 - keep going; the summary lists failures
            rows.append({"client": cid, "ok": False, "error": f"{type(e).__name__}: {e}"})
            print(f"  [report] {cid} -> FAILED {type(e).__name__}: {e}")
    return rows


def record_anomalies(clients: list[str], budget: float, dry: bool, missing_only: bool) -> list[dict[str, Any]]:
    alerts = [a for a in anomalies.all_alerts() if a["client_id"] in clients]
    if missing_only:
        alerts = [a for a in alerts if not _verified(a.get("explanation"))]
    if dry:
        print(f"  [anomalies] {len(alerts)} alerts in one batched call")
        return []
    if not alerts or _over(budget):
        return []
    try:
        out = _quota_retry(lambda: anomalies.explain_alerts(alerts), "anomaly explanations")
        flagged = [k for k, v in out.items() if v["verification"]["status"] == "flagged"]
        print(f"  [anomalies] explained {len(out)} alerts; flagged by verifier: {flagged or 'none'}")
        return [{"alerts": len(alerts), "ok": True, "flagged": flagged}]
    except Exception as e:  # noqa: BLE001 - keep going; the summary lists failures
        print(f"  [anomalies] FAILED {type(e).__name__}: {e}")
        return [{"alerts": len(alerts), "ok": False, "error": f"{type(e).__name__}: {e}"}]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="list what would be recorded; no LLM calls")
    ap.add_argument("--only", choices=PARTS, action="append", help="record only this part (repeatable)")
    ap.add_argument("--client", action="append", help="limit to these client ids (repeatable)")
    ap.add_argument("--max-usd", type=float, default=5.0, help="stop once measured spend passes this")
    ap.add_argument("--missing-only", action="store_true", help="keep verified recordings; record the rest")
    args = ap.parse_args(argv)

    clients = args.client or list(SUGGESTED)
    parts = args.only or list(PARTS)
    if not args.dry_run and not llm.available():
        print("No LLM key is set (GEMINI_API_KEY in api/.env). Use --dry-run to see the plan.", file=sys.stderr)
        return 2

    results: dict[str, list[dict[str, Any]]] = {}
    for part, fn in (("copilot", record_copilot), ("reports", record_reports), ("anomalies", record_anomalies)):
        if part in parts:
            print(f"{part}:")
            results[part] = fn(clients, args.max_usd, args.dry_run, args.missing_only)

    if args.dry_run:
        return 0
    failed = [r for rs in results.values() for r in rs if not r.get("ok")]
    t = llm.telemetry.summary()
    print(f"\n{t['calls']} calls, ${t['cost_usd']:.3f}, cache hit ratio {t['cache_hit_ratio']}, "
          f"p50 {t['latency_p50_ms']} ms, failures {len(failed)}")
    for r in failed:
        print("  failed:", r)
    print("Commit app/ai/demo_cache/ so the deployed API can replay these.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
