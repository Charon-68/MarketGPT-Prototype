"""Anomaly detection eval: precision / recall / F1 against labelled ground truth
(data/ground_truth/anomalies.json, injected by the generator).

Matching: an alert matches a labelled anomaly when client and platform agree, the
date windows overlap, and the alert's metric is in the labelled metric's family
(a pixel break that drops CVR legitimately surfaces as CPA, ROAS or conversions).
Planned-promotion alerts flagged `expected` are excluded from the feed and so from
precision, as they are in the product.
"""
from __future__ import annotations

import json
from datetime import UTC, datetime

from app.ai.anomalies import alerts_for
from app.config import API_DIR, DATA_DIR

FAMILY = {
    "cvr": {"cpa", "roas", "conversions", "cvr"},
    "spend": {"spend", "conversions", "cpa"},
    "ctr": {"ctr", "conversions", "cpa"},
    "conversions": {"conversions", "cpa", "roas"},
    "cpm": {"cpm", "spend", "cpa", "conversions"},
    "roas": {"roas", "conversions", "cpa"},
}


def run(write: bool = True) -> dict:
    """Score against ground truth; write results/*_latest.json unless write=False (tests)."""
    truth = json.loads((DATA_DIR / "ground_truth" / "anomalies.json").read_text())["anomalies"]
    all_alerts = alerts_for()
    # Alerts the product itself attributes to an ingestion gap are explained, not false alarms.
    explained = [a for a in all_alerts if a.get("data_issue")]
    alerts = [a for a in all_alerts if not a.get("data_issue")]
    matched_alerts: set[str] = set()
    per_truth = []
    for t in truth:
        hits = [a for a in alerts if a["client_id"] == t["client_id"] and a["platform"] == t["platform"]
                and a["start"] <= t["end"] and a["end"] >= t["start"] and a["metric"] in FAMILY[t["metric"]]]
        matched_alerts.update(a["id"] for a in hits)
        per_truth.append({"id": t["id"], "type": t["type"], "client_id": t["client_id"], "platform": t["platform"],
                          "window": f"{t['start']}..{t['end']}", "detected": bool(hits),
                          "alerts": [f"{a['metric']} {a['start']}..{a['end']} z={a['z_max']}" for a in hits]})
    tp_truth = sum(p["detected"] for p in per_truth)
    precision = len(matched_alerts) / len(alerts) if alerts else 0.0
    recall = tp_truth / len(truth)
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    unmatched = [f"{a['client_id']}/{a['platform']} {a['metric']} {a['start']}..{a['end']} z={a['z_max']}"
                 for a in alerts if a["id"] not in matched_alerts]
    out = {"timestamp": datetime.now(UTC).isoformat(timespec="seconds"), "alerts": len(alerts),
           "labelled": len(truth), "precision": round(precision, 3), "recall": round(recall, 3), "f1": round(f1, 3),
           "per_anomaly": per_truth, "unmatched_alerts": unmatched,
           "explained_by_data_quality": [f"{a['client_id']}/{a['platform']} {a['metric']} {a['start']}"
                                         for a in explained],
           "note": "Unmatched alerts are not necessarily wrong: Poisson noise can produce real-looking shifts. "
                   "Labelled truth only covers injected anomalies."}
    if write:
        path = API_DIR / "evals" / "results" / "anomaly_latest.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(out, indent=2))
    return out


if __name__ == "__main__":
    r = run()
    print(f"alerts={r['alerts']} precision={r['precision']} recall={r['recall']} f1={r['f1']}")
    for p in r["per_anomaly"]:
        print(("  HIT  " if p["detected"] else "  MISS ") + f"{p['id']} {p['type']} {p['alerts']}")
    for u in r["explained_by_data_quality"]:
        print("  DQ   " + u)
    for u in r["unmatched_alerts"]:
        print("  FP   " + u)
