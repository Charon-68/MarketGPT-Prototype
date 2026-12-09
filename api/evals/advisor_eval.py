"""Budget advisor eval: does the fitted response curve recover the generator's true elasticity,
and does the recommended reallocation improve true expected output?

For each client x platform we compare the fitted elasticity b with the true b (curves.json) and
check whether the true b falls inside the bootstrap 90% interval. For each client we then score
the advisor's proposed spend with the TRUE curves: a good advisor never makes true expected
output worse and captures a share of the gain an oracle (true-curve optimiser) would get.
"""
from __future__ import annotations

import json
from datetime import UTC, datetime

import numpy as np

from app.ai.advisor import advise
from app.config import API_DIR, DATA_DIR


def _true_output(curves: dict[str, dict], spend: dict[str, float], key: str) -> float:
    return sum(curves[p][key] * max(s, 0) ** curves[p]["b"] for p, s in spend.items() if p in curves)


def _oracle(curves: dict[str, dict], current: dict[str, float], key: str) -> dict[str, float]:
    """Same greedy rules as the product (5% steps, +/-30% per platform, budget-neutral) but on true curves."""
    spend = dict(current)
    lo = {p: s * 0.7 for p, s in current.items()}
    hi = {p: s * 1.3 for p, s in current.items()}
    step = 0.05 * sum(current.values()) / len(current)
    for _ in range(200):
        marg = {p: curves[p][key] * curves[p]["b"] * max(spend[p], 1) ** (curves[p]["b"] - 1) for p in spend}
        give = [p for p in spend if spend[p] - step >= lo[p]]
        take = [p for p in spend if spend[p] + step <= hi[p]]
        if not give or not take:
            break
        src = min(give, key=marg.get)
        dst = max(take, key=marg.get)
        if src == dst or marg[dst] <= marg[src] * 1.01:
            break
        spend[src] -= step
        spend[dst] += step
    return spend


def run(write: bool = True) -> dict:
    """Score against ground truth; write results/*_latest.json unless write=False (tests)."""
    truth = json.loads((DATA_DIR / "ground_truth" / "curves.json").read_text())["curves"]
    by_client: dict[str, dict[str, dict]] = {}
    for c in truth:
        by_client.setdefault(c["client_id"], {})[c["platform"]] = c
    fits, clients = [], []
    for client_id, curves in sorted(by_client.items()):
        adv = advise(client_id)
        key = "revenue_a" if adv["outcome"] == "revenue" else "a"
        for fc in adv["curves"]:
            t = curves.get(fc["platform"])
            if not t:
                continue
            lo, hi = fc["b_ci"]
            fits.append({"client_id": client_id, "platform": fc["platform"], "b_true": t["b"],
                         "b_fit": round(fc["b"], 3), "b_ols": round(fc["b_ols"], 3), "abs_err": round(abs(fc["b"] - t["b"]), 3),
                         "in_ci": lo is not None and lo <= t["b"] <= hi, "ci": [lo, hi],
                         "confidence": fc["confidence"]})
        current = {c["platform"]: c["current_spend"] for c in adv["curves"]}
        proposed = adv.get("proposed_spend") or current
        cur_out = _true_output(curves, current, key)
        prop_out = _true_output(curves, proposed, key)
        orc_out = _true_output(curves, _oracle(curves, current, key), key)
        gain, orc_gain = prop_out - cur_out, orc_out - cur_out
        clients.append({"client_id": client_id, "objective": "revenue" if key == "revenue_a" else "conversions",
                        "true_gain_pct": round(100 * gain / cur_out, 2) if cur_out else None,
                        "oracle_gain_pct": round(100 * orc_gain / cur_out, 2) if cur_out else None,
                        "share_of_oracle": round(gain / orc_gain, 2) if orc_gain > 1e-9 else None,
                        "harmful": gain < -1e-9, "moves": len(adv.get("moves") or []),
                        "held_back": bool(adv.get("held_back")), "win_probability": adv.get("win_probability")})
    errs = [f["abs_err"] for f in fits]
    out = {"timestamp": datetime.now(UTC).isoformat(timespec="seconds"),
           "elasticity_mae": round(float(np.mean(errs)), 3) if errs else None,
           "ci_coverage": round(sum(f["in_ci"] for f in fits) / len(fits), 3) if fits else None,
           "elasticity_mae_unpooled": round(float(np.mean([abs(f["b_ols"] - f["b_true"]) for f in fits])), 3)
           if fits else None,
           "harmful_recommendations": sum(c["harmful"] for c in clients),
           "fits": fits, "clients": clients}
    if write:
        path = API_DIR / "evals" / "results" / "advisor_latest.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(out, indent=2))
    return out


if __name__ == "__main__":
    r = run()
    print(f"elasticity MAE={r['elasticity_mae']} (unpooled {r['elasticity_mae_unpooled']}) CI coverage={r['ci_coverage']} harmful={r['harmful_recommendations']}")
    for f in r["fits"]:
        print(f"  {f['client_id']:10} {f['platform']:7} true={f['b_true']:.2f} fit={f['b_fit']:.2f} ols={f['b_ols']:.2f} "
              f"ci={f['ci']} in_ci={f['in_ci']} conf={f['confidence']}")
    for c in r["clients"]:
        print(f"  {c}")
