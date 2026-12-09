"""Verifier: binding + extraction checks (ADR-006)."""
import pytest

from app.ai.render import format_value, group_digits, render
from app.ai.verifier import extract_numerals, verify

FACTS = {
    "t1.roas": {"value": 3.4123, "format": "ratio"},
    "t1.spend": {"value": 1234567.0, "format": "currency"},
    "t1.cpa": {"value": 512.345, "format": "currency2"},
    "t1.ctr": {"value": 0.01234, "format": "pct"},
    "t1.cpa.delta_pct": {"value": 0.4521, "format": "pct_delta"},
    "t1.roas.delta_pct": {"value": -0.1234, "format": "pct_delta"},
}
TOOLS = [{"rows": [["meta", 900000.0, 2.91], ["google", 334567.0, 4.85]]}]


def check(template, ccy="INR", known=None):
    text, _, _ = render(template, FACTS, ccy)
    return verify(template, text, FACTS, TOOLS, known)


def test_indian_grouping():
    assert group_digits(120000, "INR") == "1,20,000"
    assert group_digits(12345678, "INR") == "1,23,45,678"
    assert group_digits(1234567, "USD") == "1,234,567"
    assert format_value(1234567.0, "currency", "INR") == "₹12,34,567"
    assert format_value(0.4521, "pct_delta") == "+45.2%"
    assert format_value(3.4123, "ratio") == "3.41x"


def test_all_placeholders_verified():
    r = check("ROAS was {{fact:t1.roas}} on {{fact:t1.spend}} spend; CPA rose {{fact:t1.cpa.delta_pct}} "
              "to {{fact:t1.cpa}} and CTR was {{fact:t1.ctr}}.")
    assert r.status == "verified", r.unmatched
    assert r.checked == 5


def test_typed_number_is_flagged():
    r = check("ROAS was {{fact:t1.roas}}, which is about 4.1x the benchmark.")
    assert r.status == "flagged"
    assert "4.1x" in r.unmatched


def test_mental_arithmetic_is_flagged():
    # 3.41 - 2.91 = 0.50 is not a tool value
    r = check("Google beat Meta by 0.50x ROAS.")
    assert r.status == "flagged"


def test_unknown_fact_id_is_flagged():
    r = check("ROAS was {{fact:t9.roas}}.")
    assert r.status == "flagged" and r.unknown_fact_ids == ["t9.roas"]


def test_numbers_from_table_cells_pass():
    # Model quoting a row value it saw (rounded) is fine: provenance is the SQL result.
    assert check("Google ROAS was 4.85x vs Meta at 2.91x.").status == "verified"
    assert check("Meta spent ₹9,00,000 and Google ₹3.3L.").status == "verified"
    assert check("Meta spent ₹9L.").status == "verified"


@pytest.mark.parametrize("text", [
    "Between 2026-11-30 and 2026-12-06 nothing changed.",
    "From 30 Nov to Dec 6, 2026 the trend held.",
    "Over the last 7 days and the 28-day baseline.",
    "The top 3 campaigns. 1. First 2. Second",
    "Campaign `LUMEN_Meta_Prospecting_Q4` and \"Retargeting 30D\" ran.",
    "In Q4 the brand ran.",
])
def test_exemptions(text):
    assert extract_numerals(text) == []


def test_known_strings_removed():
    assert extract_numerals("Lumen | Retargeting 30D was paused", ["Lumen | Retargeting 30D"]) == []


def test_negative_and_percent_matching():
    assert check("ROAS fell 12.3% week on week.").status == "verified"
    assert check("ROAS fell 12% week on week.").status == "verified"  # rounding-consistent
    assert check("ROAS fell 15% week on week.").status == "flagged"


def test_no_numbers():
    assert check("The data cannot answer that question.").status == "no_numbers"


def test_ids_with_digits_not_numbers():
    assert extract_numerals("Anomaly A1 on campaign c12 in v2") == []


def test_currency2_rounds_before_splitting():
    """Regression (found by the verifier on a live Gemini answer): a CPA of 19.998 rendered as
    "$19.00" because the whole part was truncated before the decimals rounded up."""
    assert format_value(19.997944, "currency2", "USD") == "$20.00"
    assert format_value(99999.999, "currency2", "INR") == "₹1,00,000.00"
    assert format_value(-4.996, "currency2", "USD") == "-$5.00"
    assert format_value(12.344, "currency2", "USD") == "$12.34"
