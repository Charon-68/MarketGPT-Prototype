"""Semantic query compiler: metrics x dimensions x filters x dates -> one SQL statement.

This is the copilot's primary tool (ADR-004) and the dashboard's only path to the
warehouse. The model picks *what* to ask from closed enums; this module decides
*how*, deterministically, so the same question always compiles to the same SQL.

Design notes
- Two-stage SQL: a `base` CTE sums additive measures (optionally split into the
  current and comparison periods with FILTER clauses), then the outer SELECT
  evaluates metric expressions over those sums. That makes every ratio a ratio of
  sums by construction (ADR-005).
- Dates and ids are inlined as escaped literals rather than bound parameters so
  the SQL shown to the user is exactly what ran and can be copy-pasted.
- Every value in the result also becomes a *fact* with a stable id. The LLM may
  only cite facts by id (ADR-006); the server renders the numbers.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field, field_validator, model_validator

from app.config import settings

METRICS_FILE = Path(__file__).with_name("metrics.yml")
DatePreset = Literal[
    "last_7d", "last_week", "last_14d", "last_30d", "last_90d", "this_month", "last_month", "custom"
]
CompareTo = Literal["none", "previous_period"]
PLATFORMS = ("meta", "google", "tiktok")
_ID_RE = re.compile(r"^[A-Za-z0-9_\-:.]{1,64}$")
TIME_DIMENSIONS = {"date", "week", "month"}


@dataclass(frozen=True)
class MetricDef:
    name: str
    label: str
    expr: str
    format: str
    good_direction: str
    description: str


@dataclass(frozen=True)
class Catalog:
    table: str
    measures: dict[str, str]
    metrics: dict[str, MetricDef]
    dimensions: dict[str, dict[str, str]]


@lru_cache(maxsize=1)
def catalog() -> Catalog:
    raw = yaml.safe_load(METRICS_FILE.read_text())
    metrics = {
        name: MetricDef(name=name, **{k: v for k, v in spec.items()})
        for name, spec in raw["metrics"].items()
    }
    return Catalog(
        table=raw["table"],
        measures=raw["measures"],
        metrics=metrics,
        dimensions=raw["dimensions"],
    )


def data_end_date() -> date:
    return date.fromisoformat(settings.data_end_date)


# ---------------------------------------------------------------------------
# Dates (ADR-010): "today" is pinned to DATA_END_DATE, a Sunday.
# ---------------------------------------------------------------------------
def resolve_dates(
    preset: DatePreset, start: date | None = None, end: date | None = None, today: date | None = None
) -> tuple[date, date]:
    """Resolve a preset to an inclusive [start, end] range."""
    today = today or data_end_date()
    if preset == "custom":
        if not start or not end:
            raise ValueError("custom date_range needs start and end")
        if start > end:
            raise ValueError("start must be on or before end")
        return start, end
    if preset == "last_7d":
        return today - timedelta(days=6), today
    if preset == "last_14d":
        return today - timedelta(days=13), today
    if preset == "last_30d":
        return today - timedelta(days=29), today
    if preset == "last_90d":
        return today - timedelta(days=89), today
    if preset == "last_week":
        # last *complete* Monday-Sunday week
        last_sunday = today if today.weekday() == 6 else today - timedelta(days=today.weekday() + 1)
        return last_sunday - timedelta(days=6), last_sunday
    if preset == "this_month":
        return today.replace(day=1), today
    if preset == "last_month":
        first_this = today.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        return last_prev.replace(day=1), last_prev
    raise ValueError(f"unknown preset {preset}")


def previous_period(start: date, end: date) -> tuple[date, date]:
    days = (end - start).days + 1
    return start - timedelta(days=days), start - timedelta(days=1)


# ---------------------------------------------------------------------------
# Query model
# ---------------------------------------------------------------------------
class DateRange(BaseModel):
    preset: DatePreset = "last_30d"
    start: date | None = None
    end: date | None = None


class MetricQuery(BaseModel):
    metrics: list[str] = Field(min_length=1, max_length=12)
    dimensions: list[str] = Field(default_factory=list, max_length=3)
    client_id: str
    platforms: list[str] | None = None
    campaign_ids: list[str] | None = None
    date_range: DateRange = Field(default_factory=DateRange)
    compare_to: CompareTo = "none"
    order_by: str | None = None
    order_dir: Literal["asc", "desc"] = "desc"
    limit: int = Field(default=100, ge=1, le=1000)

    @field_validator("metrics")
    @classmethod
    def _known_metrics(cls, v: list[str]) -> list[str]:
        unknown = [m for m in v if m not in catalog().metrics]
        if unknown:
            raise ValueError(f"unknown metrics: {unknown}")
        return list(dict.fromkeys(v))

    @field_validator("dimensions")
    @classmethod
    def _known_dims(cls, v: list[str]) -> list[str]:
        unknown = [d for d in v if d not in catalog().dimensions]
        if unknown:
            raise ValueError(f"unknown dimensions: {unknown}")
        return list(dict.fromkeys(v))

    @field_validator("platforms")
    @classmethod
    def _known_platforms(cls, v: list[str] | None) -> list[str] | None:
        if v is None or len(v) == 0:
            return None
        bad = [p for p in v if p not in PLATFORMS]
        if bad:
            raise ValueError(f"unknown platforms: {bad}")
        return v

    @field_validator("client_id")
    @classmethod
    def _safe_client(cls, v: str) -> str:
        if not _ID_RE.match(v):
            raise ValueError("invalid client_id")
        return v

    @field_validator("campaign_ids")
    @classmethod
    def _safe_ids(cls, v: list[str] | None) -> list[str] | None:
        if not v:
            return None
        if any(not _ID_RE.match(x) for x in v):
            raise ValueError("invalid campaign id")
        return v

    @model_validator(mode="after")
    def _order_by_valid(self) -> MetricQuery:
        if self.order_by and self.order_by not in self.metrics and self.order_by not in self.dimensions:
            raise ValueError("order_by must be one of the requested metrics or dimensions")
        return self


@dataclass
class CompiledQuery:
    sql: str
    start: date
    end: date
    compare: tuple[date, date] | None
    notes: list[str] = field(default_factory=list)


def _lit(v: str) -> str:
    return "'" + v.replace("'", "''") + "'"


def _suffix_measures(expr: str, suffix: str) -> str:
    cat = catalog()
    names = sorted(cat.measures, key=len, reverse=True)
    pattern = re.compile(r"\b(" + "|".join(map(re.escape, names)) + r")\b")
    return pattern.sub(lambda m: m.group(1) + suffix, expr)


def compile_query(q: MetricQuery) -> CompiledQuery:
    cat = catalog()
    start, end = resolve_dates(q.date_range.preset, q.date_range.start, q.date_range.end)
    notes: list[str] = []
    compare = None
    if q.compare_to == "previous_period":
        if TIME_DIMENSIONS & set(q.dimensions):
            notes.append("compare_to ignored: a time dimension is already in the breakdown")
        else:
            compare = previous_period(start, end)

    needed = sorted(
        {m for name in q.metrics for m in cat.measures if re.search(rf"\b{m}\b", cat.metrics[name].expr)}
    )
    dim_sql = [(d, cat.dimensions[d]["sql"]) for d in q.dimensions]

    where = [f"client_id = {_lit(q.client_id)}"]
    lo = compare[0] if compare else start
    where.append(f"date BETWEEN DATE {_lit(lo.isoformat())} AND DATE {_lit(end.isoformat())}")
    if q.platforms:
        where.append("platform IN (" + ", ".join(_lit(p) for p in q.platforms) + ")")
    if q.campaign_ids:
        where.append("campaign_id IN (" + ", ".join(_lit(c) for c in q.campaign_ids) + ")")

    cur_filter = f"date BETWEEN DATE {_lit(start.isoformat())} AND DATE {_lit(end.isoformat())}"
    base_cols = [f"{sql} AS {name}" for name, sql in dim_sql]
    for m in needed:
        agg = cat.measures[m]
        if compare:
            prev_filter = (
                f"date BETWEEN DATE {_lit(compare[0].isoformat())} AND DATE {_lit(compare[1].isoformat())}"
            )
            base_cols.append(f"{agg} FILTER (WHERE {cur_filter}) AS {m}")
            base_cols.append(f"{agg} FILTER (WHERE {prev_filter}) AS {m}__prev")
        else:
            base_cols.append(f"{agg} AS {m}")

    base = "SELECT\n    " + ",\n    ".join(base_cols) + f"\n  FROM {cat.table}\n  WHERE " + "\n    AND ".join(where)
    if dim_sql:
        base += "\n  GROUP BY " + ", ".join(str(i + 1) for i in range(len(dim_sql)))

    outer = [name for name, _ in dim_sql]
    for name in q.metrics:
        expr = cat.metrics[name].expr
        outer.append(f"{expr} AS {name}")
        if compare:
            outer.append(f"{_suffix_measures(expr, '__prev')} AS {name}__prev")

    sql = "WITH base AS (\n  " + base + "\n)\nSELECT\n  " + ",\n  ".join(outer) + "\nFROM base"
    order = q.order_by or (q.dimensions[0] if q.dimensions and q.dimensions[0] in TIME_DIMENSIONS else q.metrics[0])
    direction = "ASC" if order in TIME_DIMENSIONS and not q.order_by else q.order_dir.upper()
    if dim_sql:
        sql += f"\nORDER BY {order} {direction} NULLS LAST"
    sql += f"\nLIMIT {q.limit}"
    return CompiledQuery(sql=sql, start=start, end=end, compare=compare, notes=notes)


# ---------------------------------------------------------------------------
# Execution + facts
# ---------------------------------------------------------------------------
def _clean(v: Any) -> Any:
    if isinstance(v, float):
        if math.isnan(v):
            return None
        return v
    if isinstance(v, date):
        return v.isoformat()
    if hasattr(v, "item"):
        return v.item()
    return v


def _slug(v: Any) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", str(v).lower()).strip("_")
    return s[:40] or "x"


def run_query(con, q: MetricQuery, fact_prefix: str = "", max_facts: int = 480) -> dict[str, Any]:
    """Compile, execute and package a query with facts.

    Returns {sql, columns, rows, resolved_date_range, compare_range, facts, notes}.
    Facts are cut at whole rows, never mid-row, and a cut is announced in notes: a row
    with no fact ids must not be cited (the verifier would flag a guessed id).
    """
    cq = compile_query(q)
    cur = con.execute(cq.sql)
    columns = [d[0] for d in cur.description]
    rows = [[_clean(v) for v in r] for r in cur.fetchall()]

    cat = catalog()
    facts: list[dict[str, Any]] = []
    prefix = f"{fact_prefix}." if fact_prefix else ""
    range_label = f"{cq.start.isoformat()}..{cq.end.isoformat()}"
    per_row = max(1, len(q.metrics) * (3 if cq.compare else 1))
    fact_rows = min(len(rows), max(1, max_facts // per_row))
    notes = list(cq.notes)
    if fact_rows < len(rows):
        notes.append(f"Facts cover only the first {fact_rows} of {len(rows)} rows. Rows after that have no fact "
                     "ids, so do not cite their numbers; re-query with fewer metrics, a narrower filter or a "
                     "different order_by to cite them.")
    for row in rows[:fact_rows]:
        rec = dict(zip(columns, row))
        key_parts = [f"{d}={_slug(rec[d])}" for d in q.dimensions]
        key = ("." + ".".join(key_parts)) if key_parts else ""
        dim_label = ", ".join(f"{d}: {rec[d]}" for d in q.dimensions)
        for m in q.metrics:
            mdef = cat.metrics[m]
            val = rec.get(m)
            facts.append({
                "id": f"{prefix}{m}{key}",
                "label": f"{mdef.label}{' (' + dim_label + ')' if dim_label else ''}, {range_label}",
                "value": val,
                "format": mdef.format,
                "metric": m,
            })
            if cq.compare:
                prev = rec.get(f"{m}__prev")
                facts.append({
                    "id": f"{prefix}{m}{key}.prev",
                    "label": f"{mdef.label}{' (' + dim_label + ')' if dim_label else ''}, previous period "
                    f"{cq.compare[0].isoformat()}..{cq.compare[1].isoformat()}",
                    "value": prev,
                    "format": mdef.format,
                    "metric": m,
                })
                delta = (val - prev) / abs(prev) if (val is not None and prev not in (None, 0)) else None
                facts.append({
                    "id": f"{prefix}{m}{key}.delta_pct",
                    "label": f"{mdef.label}{' (' + dim_label + ')' if dim_label else ''} change vs previous period",
                    "value": delta,
                    "format": "pct_delta",
                    "metric": m,
                })
    return {
        "sql": cq.sql,
        "columns": columns,
        "rows": rows,
        "resolved_date_range": {"start": cq.start.isoformat(), "end": cq.end.isoformat()},
        "compare_range": (
            {"start": cq.compare[0].isoformat(), "end": cq.compare[1].isoformat()} if cq.compare else None
        ),
        "facts": facts,
        "notes": notes,
    }


def schema_doc() -> str:
    """Human/LLM-readable description of the semantic layer (cached in the system prompt)."""
    cat = catalog()
    lines = ["Metrics (all ratios are ratios of sums):"]
    for m in cat.metrics.values():
        lines.append(f"- {m.name} [{m.format}, good={m.good_direction}]: {m.description}")
    lines.append("Dimensions:")
    for name, d in cat.dimensions.items():
        lines.append(f"- {name}: {d['description']}")
    return "\n".join(lines)
