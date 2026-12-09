"""Regression gates on the deterministic AI pieces, scored against generator ground truth."""
from evals.advisor_eval import run as advisor_run
from evals.anomaly_eval import run as anomaly_run


def test_anomaly_recall_and_precision():
    r = anomaly_run(write=False)
    assert r["recall"] == 1.0, r["per_anomaly"]
    assert r["precision"] >= 0.6, r["unmatched_alerts"]


def test_advisor_never_harmful_and_calibrated():
    r = advisor_run(write=False)
    assert r["harmful_recommendations"] == 0, r["clients"]
    assert r["elasticity_mae"] <= 0.12
    assert r["ci_coverage"] >= 0.7
