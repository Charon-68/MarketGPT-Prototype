"""Independent number verifier (ADR-006). A centrepiece: it is why the product can
say "every number is checked against the warehouse".

Two checks, deliberately independent of each other:

1. Binding. Every {{fact:id}} placeholder the model wrote must name a fact that a
   tool returned this turn. An unknown id means the model invented a reference.
2. Extraction. After rendering, every numeral left in the prose is pulled out
   with a regex and must match some value the tools returned (facts plus every
   numeric table cell), within 0.5% or consistent with display rounding. This
   catches figures the model typed itself instead of citing ("ROAS was 4.1x"),
   including ones arrived at by mental arithmetic.

The check is about *provenance*, not truth: a number passes if it came out of
SQL this turn. Exemptions (dates, years, window lengths like "7-day", small bare
counts like "top 3", text inside quotes/backticks, known campaign names) are
listed in EXEMPT_RULES so the badge is explainable.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any

from app.ai.render import PLACEHOLDER

EXEMPT_RULES = [
    "ISO dates, '30 Nov', 'Nov 30', weekday + day",
    "years 1990-2099",
    "window lengths: 7-day, 14 days, 30d, 90 days, 28-day",
    "bare integers <= 12 with no unit (counts, list numbers)",
    "text inside backticks or double quotes, and known dimension values (campaign names)",
]

TOLERANCE = 0.005  # 0.5% relative

MONTHS = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*"
_DATE_PATTERNS = [
    re.compile(r"\b\d{4}-\d{2}-\d{2}\b"),
    re.compile(rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+{MONTHS}\b(?:\s+\d{{4}})?", re.IGNORECASE),
    re.compile(rf"\b{MONTHS}\s+\d{{1,2}}(?:st|nd|rd|th)?\b(?:,?\s+\d{{4}})?", re.IGNORECASE),
    re.compile(r"\b(?:19|20)\d{2}\b"),
    re.compile(r"\b\d{1,3}\s*-?\s*(?:day|days|d|week|weeks|wk|month|months)\b", re.IGNORECASE),
    re.compile(r"\bQ[1-4]\b"),
]

NUM = re.compile(
    r"(?P<sign>[-−+])?\s?"
    r"(?P<cur>₹|\$|£|AED\s?|Rs\.?\s?|INR\s?|USD\s?|GBP\s?)?"
    r"(?P<num>\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
    r"\s?(?P<suf>%|x\b|×|k\b|K\b|M\b|mn\b|bn\b|B\b|L\b|lakh\b|lakhs\b|Cr\b|crore\b|crores\b)?",
)
MULT = {"k": 1e3, "K": 1e3, "M": 1e6, "mn": 1e6, "bn": 1e9, "B": 1e9, "L": 1e5, "lakh": 1e5, "lakhs": 1e5,
        "Cr": 1e7, "crore": 1e7, "crores": 1e7}


@dataclass
class Numeral:
    text: str
    value: float
    decimals: int
    mult: float
    pct: bool
    has_unit: bool


@dataclass
class VerificationResult:
    status: str  # verified | flagged | no_numbers
    checked: int
    matched: int
    unmatched: list[str] = field(default_factory=list)
    unknown_fact_ids: list[str] = field(default_factory=list)
    exempt_rules: list[str] = field(default_factory=lambda: EXEMPT_RULES)

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "checked": self.checked,
            "matched": self.matched,
            "unmatched": self.unmatched,
            "unknown_fact_ids": self.unknown_fact_ids,
            "exempt_rules": self.exempt_rules,
        }


def _strip_exempt(text: str, known_strings: list[str]) -> str:
    # Remove known dimension values (e.g. "Retargeting 30D") before anything else.
    for s in sorted({k for k in known_strings if k and len(k) >= 3}, key=len, reverse=True):
        text = text.replace(s, " ")
    text = re.sub(r"`[^`]*`", " ", text)
    text = re.sub(r"\"[^\"]*\"|“[^”]*”", " ", text)
    text = re.sub(r"\]\(#fact:[^)]*\)", "]", text)  # chip link targets
    for p in _DATE_PATTERNS:
        text = p.sub(" ", text)
    return text


def extract_numerals(text: str, known_strings: list[str] | None = None) -> list[Numeral]:
    clean = _strip_exempt(text, known_strings or [])
    out: list[Numeral] = []
    for m in NUM.finditer(clean):
        raw = m.group("num")
        start = m.start("num")
        # skip digits glued to letters (ids like "c12", "v2", "A1")
        if start > 0 and (clean[start - 1].isalpha() or clean[start - 1] == "_"):
            continue
        end = m.end("num")
        if end < len(clean) and (clean[end].isalpha() and not m.group("suf")):
            continue
        value = float(raw.replace(",", ""))
        decimals = len(raw.split(".")[1]) if "." in raw else 0
        suf = m.group("suf") or ""
        cur = m.group("cur")
        pct = suf == "%"
        mult = MULT.get(suf, 1.0)
        has_unit = bool(suf or cur)
        if not has_unit and decimals == 0 and value <= 12:
            continue  # small bare counts / list numbering
        sign = -1.0 if (m.group("sign") or "") in "-−" and m.group("sign") else 1.0
        out.append(Numeral(text=m.group(0).strip(), value=sign * value, decimals=decimals, mult=mult, pct=pct,
                           has_unit=has_unit))
    return out


def _known_values(tool_results: list[dict[str, Any]], facts: dict[str, dict[str, Any]]) -> list[float]:
    vals: list[float] = []
    for f in facts.values():
        v = f.get("value")
        if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
            vals.append(float(v))
    for tr in tool_results:
        for row in tr.get("rows", []) or []:
            for cell in row:
                if isinstance(cell, (int, float)) and not isinstance(cell, bool) and math.isfinite(cell):
                    vals.append(float(cell))
    return vals


def _matches(n: Numeral, known: list[float]) -> bool:
    candidates: list[tuple[float, float]] = []  # (value, rounding half-step)
    step = 0.5 * 10 ** (-n.decimals)
    if n.pct:
        candidates.append((n.value / 100, step / 100))  # stored as fraction
        candidates.append((n.value, step))  # stored as percent points
    else:
        candidates.append((n.value * n.mult, step * n.mult))
    # Compare magnitudes: "CPA fell 12%" legitimately cites a -0.12 delta. Sign and
    # direction are semantics, which the binding check and evals cover; this check
    # is about provenance.
    for v in known:
        for c, half in candidates:
            a, b = abs(c), abs(v)
            if math.isclose(a, b, rel_tol=TOLERANCE, abs_tol=1e-9) or abs(a - b) <= half + 1e-12:
                return True
    return False


def verify(
    template: str,
    rendered: str,
    facts: dict[str, dict[str, Any]],
    tool_results: list[dict[str, Any]],
    known_strings: list[str] | None = None,
) -> VerificationResult:
    unknown = [m.group(1) for m in PLACEHOLDER.finditer(template) if m.group(1) not in facts]
    numerals = extract_numerals(rendered, known_strings)
    known = _known_values(tool_results, facts)
    unmatched = [n.text for n in numerals if not _matches(n, known)]
    matched = len(numerals) - len(unmatched)
    if unknown or unmatched:
        status = "flagged"
    elif not numerals:
        status = "no_numbers"
    else:
        status = "verified"
    return VerificationResult(status=status, checked=len(numerals), matched=matched, unmatched=unmatched,
                              unknown_fact_ids=unknown)


def known_strings_from(tool_results: list[dict[str, Any]]) -> list[str]:
    out: list[str] = []
    for tr in tool_results:
        for row in tr.get("rows", []) or []:
            out.extend(c for c in row if isinstance(c, str))
    return out
