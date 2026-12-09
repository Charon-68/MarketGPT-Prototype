"""Budget advisor (ADR-012, AI_SPEC §6): "where should the next rupee go?"

For each client x platform, fit a log-log response curve on daily data,
    log(outcome) = log(a) + b * log(spend)
(outcome = revenue for revenue clients, conversions for lead/order clients),
excluding days the anomaly engine flagged and days with no spend. b is the
elasticity: b < 1 means diminishing returns. 200 bootstrap resamples give a CI on b.

Marginal return at spend s: d(outcome)/d(spend) = a * b * s^(b-1).
Reallocation: greedy, in 5% steps of a platform's current spend, from the lowest
to the highest marginal return, keeping total budget fixed and each platform
within +/-30% of today's spend. Expected uplift and its 10th-90th percentile range
come from re-evaluating the move under every bootstrap draw.

Caveat shown every time: this is observational (correlation between daily spend
and outcomes), not an incrementality test.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Any

import numpy as np
import pandas as pd

from app import db
from app.config import settings

N_BOOT = 200
# Partial pooling: daily spend/outcome data on one platform rarely pins down an elasticity
# (spend moves with seasonality and promotions, which also move conversion rates). Each fitted
# b is shrunk toward a prior in proportion to its bootstrap uncertainty, the usual normal-normal
# update. Prior: diminishing returns typical of paid social/search, b ~ N(0.70, 0.10^2).
PRIOR_B, PRIOR_SD = 0.70, 0.10
B_BOUNDS = (0.2, 0.98)  # b >= 1 would mean no diminishing returns: not plausible at these spends
MIN_WIN_PROB = 0.8  # recommend a move only if it improves the outcome in >= 80% of bootstrap draws
STEP = 0.05
MAX_CHANGE = 0.30
CAVEAT = ("Observational, not incremental: curves are fitted to how daily outcomes moved with daily spend. "
          "Validate large moves with a geo or holdout test.")


def _daily(client_id: str) -> pd.DataFrame:
    rows = db.fetch(
        """
        SELECT platform, date, SUM(spend) AS spend, SUM(conversions) AS conversions,
               SUM(conversion_value) AS revenue
        FROM fct_ad_daily WHERE client_id = ? GROUP BY ALL ORDER BY platform, date
        """,
        [client_id],
    )
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    for c in ["spend", "conversions", "revenue"]:
        df[c] = pd.to_numeric(df[c], errors="coerce").astype(float)
    return df


def _shrink(b_ols: float, se: float) -> tuple[float, float]:
    w = PRIOR_SD**2 / (PRIOR_SD**2 + se**2) if se > 0 else 1.0
    return float(np.clip(w * b_ols + (1 - w) * PRIOR_B, *B_BOUNDS)), float(w)


def _fit(x: np.ndarray, y: np.ndarray, rng: np.random.Generator) -> dict[str, Any]:
    lx, ly = np.log(x), np.log(y)
    b_ols, _ = np.polyfit(lx, ly, 1)
    n = len(x)
    raw = []
    for _ in range(N_BOOT):
        idx = rng.integers(0, n, n)
        if np.ptp(lx[idx]) < 1e-6:
            continue
        bb, _ = np.polyfit(lx[idx], ly[idx], 1)
        raw.append(float(bb))
    se = float(np.std(raw)) if raw else 1.0
    b, w = _shrink(float(b_ols), se)
    # Anchor every curve at the data's geometric-mean point, so shrinking b rotates the curve
    # around where we actually have data instead of extrapolating the intercept.
    mx, my = float(lx.mean()), float(ly.mean())
    la = my - b * mx
    pred = la + b * lx
    ss_res = float(((ly - pred) ** 2).sum())
    ss_tot = float(((ly - my) ** 2).sum()) or 1e-9
    # Posterior draws: centre on the pooled estimate, spread by the posterior sd (sqrt(w) * se).
    boots = []
    raw_mean = float(np.mean(raw)) if raw else b
    for bb in raw:
        bs_ = float(np.clip(b + np.sqrt(w) * (bb - raw_mean), *B_BOUNDS))
        boots.append((float(np.exp(my - bs_ * mx)), bs_))
    bs = np.array([b_ for _, b_ in boots])
    return {
        "a": float(np.exp(la)), "b": b, "b_ols": float(b_ols), "shrink_weight": round(w, 3),
        "r2": 1 - ss_res / ss_tot, "n_days": int(n),
        "b_ci": [float(np.percentile(bs, 5)), float(np.percentile(bs, 95))] if len(bs) else [None, None],
        "boot": boots,
    }


def _marginal(a: float, b: float, s: float) -> float:
    return a * b * s ** (b - 1) if s > 0 else 0.0


@lru_cache(maxsize=16)
def _advise_cached(client_id: str, _stamp: float) -> dict[str, Any]:
    from app.ai.anomalies import alerts_for

    client = db.fetch("SELECT * FROM dim_client WHERE client_id = ?", [client_id])[0]
    df = _daily(client_id)
    has_revenue = df["revenue"].fillna(0).sum() > 0
    outcome = "revenue" if has_revenue else "conversions"
    excluded: set[tuple[str, pd.Timestamp]] = set()
    for a in alerts_for(client_id):
        for d in pd.date_range(a["start"], a["end"]):
            excluded.add((a["platform"], d))
    # Promotions lift conversion rate and spend together, which would read as "spend works
    # better than it does". Fit only on business-as-usual days.
    from app.ai.anomalies import EVENTS
    for e in EVENTS:
        if client_id in e["clients"]:
            for d in pd.date_range(e["start"], e["end"]):
                for p in df["platform"].unique():
                    excluded.add((p, d))
    rng = np.random.default_rng(42)
    end = df["date"].max()
    curves: list[dict[str, Any]] = []
    for platform, g in df.groupby("platform", sort=True):
        keep = np.array([(platform, d) not in excluded for d in g["date"]], dtype=bool)
        keep &= (g["spend"] > 0).to_numpy() & (g[outcome].fillna(0) > 0).to_numpy()
        fit_df = g[keep]
        current = float(g[g["date"] > end - pd.Timedelta(days=14)]["spend"].mean())
        if len(fit_df) < 20:
            continue
        fit = _fit(fit_df["spend"].to_numpy(), fit_df[outcome].to_numpy(), rng)
        ci_w = (fit["b_ci"][1] - fit["b_ci"][0]) if fit["b_ci"][0] is not None else 9
        conf = "high" if fit["r2"] >= 0.6 and ci_w <= 0.25 and fit["n_days"] >= 60 else (
            "medium" if fit["r2"] >= 0.35 and ci_w <= 0.5 else "low")
        curves.append({
            "platform": platform, **fit, "current_spend": current,
            "marginal": _marginal(fit["a"], fit["b"], current),
            "average": fit["a"] * current ** fit["b"] / current if current else None,
            "spend_min": float(fit_df["spend"].min()), "spend_max": float(fit_df["spend"].max()),
            "confidence": conf,
            "points": [{"spend": float(s), "outcome": float(o)} for s, o in zip(fit_df["spend"], fit_df[outcome])],
        })

    # Greedy reallocation
    spend = {c["platform"]: c["current_spend"] for c in curves}
    base_spend = dict(spend)
    params = {c["platform"]: (c["a"], c["b"]) for c in curves}
    moves: dict[tuple[str, str], float] = {}
    for _ in range(200):
        if len(spend) < 2:
            break
        marg = {p: _marginal(*params[p], spend[p]) for p in spend}
        lo = min(marg, key=marg.get)
        hi = max(marg, key=marg.get)
        if lo == hi or marg[hi] <= marg[lo] * 1.02:
            break
        amt = STEP * base_spend[lo]
        if spend[lo] - amt < base_spend[lo] * (1 - MAX_CHANGE) - 1e-9:
            # lo can't give more; try next-lowest donor
            donors = sorted((p for p in spend if p != hi and spend[p] - STEP * base_spend[p] >=
                             base_spend[p] * (1 - MAX_CHANGE) - 1e-9), key=marg.get)
            if not donors:
                break
            lo = donors[0]
            amt = STEP * base_spend[lo]
            if marg[hi] <= marg[lo] * 1.02:
                break
        if spend[hi] + amt > base_spend[hi] * (1 + MAX_CHANGE) + 1e-9:
            receivers = sorted((p for p in spend if p != lo and spend[p] + amt <= base_spend[p] * (1 + MAX_CHANGE)
                                + 1e-9), key=marg.get, reverse=True)
            if not receivers or marg[receivers[0]] <= marg[lo] * 1.02:
                break
            hi = receivers[0]
        spend[lo] -= amt
        spend[hi] += amt
        moves[(lo, hi)] = moves.get((lo, hi), 0) + amt

    def total(params_: dict[str, tuple[float, float]], sp: dict[str, float]) -> float:
        return sum(params_[p][0] * sp[p] ** params_[p][1] for p in sp)

    delta_day = total(params, spend) - total(params, base_spend) if moves else 0.0
    boot_deltas = []
    for i in range(N_BOOT):
        bp = {}
        for c in curves:
            if i < len(c["boot"]):
                bp[c["platform"]] = c["boot"][i]
        if len(bp) == len(spend):
            boot_deltas.append(total(bp, spend) - total(bp, base_spend))
    low, high = (np.percentile(boot_deltas, [10, 90]).tolist() if boot_deltas else [None, None])
    win_prob = float(np.mean(np.array(boot_deltas) > 0)) if boot_deltas and moves else None
    confs = [c["confidence"] for c in curves]
    overall = "low" if "low" in confs else ("medium" if "medium" in confs else "high")
    held_back = None
    if moves and (win_prob is None or win_prob < MIN_WIN_PROB):
        # Not confident enough that the move helps: recommend holding and testing instead.
        held_back = {"moves": [{"from": f, "to": t, "amount_per_day": a} for (f, t), a in moves.items()],
                     "win_probability": win_prob,
                     "reason": f"The shift improves the outcome in only {round(100 * (win_prob or 0))}% of "
                               f"bootstrap draws (threshold {round(100 * MIN_WIN_PROB)}%). Hold budgets and "
                               "run a holdout test before moving money."}
        moves, spend, delta_day, low, high = {}, dict(base_spend), 0.0, None, None
        overall = "low"

    reasons = []
    for c in sorted(curves, key=lambda c: -c["marginal"]):
        reasons.append(f"{c['platform']}: elasticity b={c['b']:.2f} (90% CI {c['b_ci'][0]:.2f}-{c['b_ci'][1]:.2f}; "
                       f"raw fit {c['b_ols']:.2f}, {round(100 * c['shrink_weight'])}% data weight), "
                       f"R²={c['r2']:.2f} over {c['n_days']} days")
    for c in curves:
        c.pop("boot", None)
    return {
        "client_id": client_id,
        "currency": client["reporting_currency"],
        "outcome": outcome,
        "curves": curves,
        "moves": [{"from": f, "to": t, "amount_per_day": a, "amount_30d": a * 30} for (f, t), a in moves.items()],
        "proposed_spend": spend,
        "current_spend": base_spend,
        "expected_delta": {"per_day": delta_day, "per_30d": delta_day * 30,
                           "low_30d": low * 30 if low is not None else None,
                           "high_30d": high * 30 if high is not None else None},
        "confidence": overall,
        "win_probability": win_prob,
        "held_back": held_back,
        "reasons": reasons,
        "caveat": CAVEAT,
        "constraints": {"step": STEP, "max_change": MAX_CHANGE, "total_budget": "unchanged"},
    }


def advise(client_id: str) -> dict[str, Any]:
    stamp = settings.warehouse_path.stat().st_mtime if settings.warehouse_path.exists() else 0
    return _advise_cached(client_id, stamp)


def advice_for_tool(client_id: str, call_id: str) -> dict[str, Any]:
    r = advise(client_id)
    ccy = r["currency"]
    cur_fmt = "currency" if r["outcome"] == "revenue" else "number"
    cols = ["platform", "b", "r2", "n_days", "current_spend_per_day", "marginal_return", "confidence"]
    rows, facts = [], []
    for c in r["curves"]:
        p = c["platform"]
        rows.append([p, round(c["b"], 3), round(c["r2"], 3), c["n_days"], c["current_spend"], c["marginal"],
                     c["confidence"]])
        facts += [
            {"id": f"{call_id}.b.platform={p}", "label": f"elasticity b ({p})", "value": c["b"], "format": "z"},
            {"id": f"{call_id}.current_spend.platform={p}", "label": f"current daily spend ({p})",
             "value": c["current_spend"], "format": "currency", "currency": ccy},
            {"id": f"{call_id}.marginal.platform={p}",
             "label": f"marginal {r['outcome']} per extra 1 of spend ({p})", "value": c["marginal"],
             "format": "ratio" if r["outcome"] == "revenue" else "number"},
            {"id": f"{call_id}.proposed_spend.platform={p}", "label": f"proposed daily spend ({p})",
             "value": r["proposed_spend"][p], "format": "currency", "currency": ccy},
        ]
    for i, m in enumerate(r["moves"], 1):
        facts.append({"id": f"{call_id}.move{i}.amount_30d", "label": f"move {m['from']}->{m['to']} over 30 days",
                      "value": m["amount_30d"], "format": "currency", "currency": ccy})
    ed = r["expected_delta"]
    facts += [
        {"id": f"{call_id}.expected_delta_30d", "label": f"expected extra {r['outcome']} over 30 days",
         "value": ed["per_30d"], "format": cur_fmt, "currency": ccy},
        {"id": f"{call_id}.expected_delta_30d.low", "label": "10th percentile", "value": ed["low_30d"],
         "format": cur_fmt, "currency": ccy},
        {"id": f"{call_id}.expected_delta_30d.high", "label": "90th percentile", "value": ed["high_30d"],
         "format": cur_fmt, "currency": ccy},
    ]
    return {"sql": None, "columns": cols, "rows": rows, "facts": facts, "resolved_date_range": None,
            "compare_range": None,
            "notes": [f"moves: {r['moves']}", f"confidence: {r['confidence']}", r["caveat"]]}
