"""Render fact values for prose (ADR-006). The model writes {{fact:<id>}}; the
server substitutes the formatted value, so the model never types a figure."""
from __future__ import annotations

import re
from typing import Any

PLACEHOLDER = re.compile(r"\{\{\s*fact:([A-Za-z0-9_.=:\-]+)\s*\}\}")
SYMBOL = {"INR": "₹", "USD": "$", "GBP": "£", "AED": "AED "}


def group_digits(n: int, ccy: str) -> str:
    """Thousands separators; Indian grouping (1,20,000) for INR."""
    s = str(abs(n))
    if ccy != "INR" or len(s) <= 3:
        out = f"{abs(n):,}"
    else:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        out = ",".join(parts) + "," + tail
    return ("-" if n < 0 else "") + out


def format_value(value: Any, fmt: str, ccy: str = "USD") -> str:
    if value is None:
        return "n/a"
    if isinstance(value, str):
        return value
    v = float(value)
    sym = SYMBOL.get(ccy, ccy + " ")
    if fmt == "currency":
        if abs(v) >= 100:
            return f"{'-' if v < 0 else ''}{sym}{group_digits(round(abs(v)), ccy)}"
        return f"{'-' if v < 0 else ''}{sym}{abs(v):.2f}"
    if fmt == "currency2":
        whole, frac = f"{abs(v):.2f}".split(".")  # round first: 19.998 -> "20.00", not "19" + ".00"
        return f"{'-' if v < 0 else ''}{sym}{group_digits(int(whole), ccy)}.{frac}"
    if fmt == "int":
        return group_digits(round(v), ccy)
    if fmt == "number":
        if abs(v) >= 100:
            return group_digits(round(v), ccy)
        return f"{v:.1f}"
    if fmt == "pct":
        return f"{v * 100:.2f}%"
    if fmt == "pct_delta":
        return f"{'+' if v >= 0 else '−'}{abs(v) * 100:.1f}%"
    if fmt == "ratio":
        return f"{v:.2f}x"
    if fmt == "z":
        return f"{v:.1f}"
    return f"{v:,.2f}"


def render(template: str, facts: dict[str, dict[str, Any]], ccy: str) -> tuple[str, list[str], list[str]]:
    """Substitute placeholders. Returns (text, used_ids, unknown_ids)."""
    used: list[str] = []
    unknown: list[str] = []

    def sub(m: re.Match[str]) -> str:
        fid = m.group(1)
        f = facts.get(fid)
        if f is None:
            unknown.append(fid)
            return "⟨unverified⟩"
        used.append(fid)
        return format_value(f.get("value"), f.get("format", "number"), f.get("currency") or ccy)

    return PLACEHOLDER.sub(sub, template), used, unknown


def to_markdown_with_chips(template: str, facts: dict[str, dict[str, Any]], ccy: str) -> str:
    """Like render(), but each fact becomes a markdown link `[value](#fact:id)` the UI turns into a chip."""

    def sub(m: re.Match[str]) -> str:
        fid = m.group(1)
        f = facts.get(fid)
        if f is None:
            return "⟨unverified⟩"
        val = format_value(f.get("value"), f.get("format", "number"), f.get("currency") or ccy)
        return f"[{val}](#fact:{fid})"

    return PLACEHOLDER.sub(sub, template)
