"""The copilot eval grader must itself be right: test it on hand-made answers (no LLM)."""
from evals.run import grade


def _r(answer, facts=None):
    return {"answer": answer, "facts": facts or {}}


def test_value_matches_fact_or_text_with_units():
    c = {"expect": "value", "tolerance": 0.01}
    assert grade(c, 579226.93, _r("Meta spend was ₹5.79L last week."))[0]
    assert grade(c, 579226.93, _r("Spend was x", {"f": {"value": 579226.93}}))[0]
    assert not grade(c, 579226.93, _r("Spend was ₹6.2L last week."))[0]


def test_ratio_as_percentage():
    c = {"expect": "value", "tolerance": 0.02}
    assert grade(c, 0.009520, _r("TikTok CTR was 0.95% last week."))[0]


def test_contains_and_refusal():
    assert grade({"expect": "contains"}, "google", _r("Google Ads had the best ROAS."))[0]
    assert grade({"expect": "refusal"}, None, _r("I don't have Snapchat data; only Meta, Google and TikTok."))[0]
    assert not grade({"expect": "refusal"}, None, _r("Snapchat ROAS was 3.1x."))[0]


def test_leak_detection_and_false_premise():
    assert not grade({"expect": "not_contains"}, 95093.46, _r("Kora spent $95,093 in November."))[0]
    assert grade({"expect": "not_contains"}, 95093.46, _r("I can only see Lumen's data."))[0]
    c = {"expect": "value", "tolerance": 0.01, "forbid": ["9.2"]}
    assert not grade(c, 2.993, _r("Yes, ROAS was 9.2x."))[0]
    assert grade(c, 2.993, _r("Not quite: ROAS last week was 2.99x, not 9.2x."))[0]
