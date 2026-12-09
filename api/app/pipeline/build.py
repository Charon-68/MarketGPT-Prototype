"""One-command warehouse build: generate → raw files → normalize → load → DQ.

    uv run python -m app.pipeline.build            # from api/, writes ../data/
    uv run python -m app.pipeline.build --quiet

Idempotent and deterministic: the raw dir and the DuckDB file are recreated every run, and
all data is a pure function of SEED = 42. Only `ingested_at` / `checked_at` change between
runs (and `run_id` is derived from the data, so it does not).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path

import duckdb
import pandas as pd

from app.config import DATA_DIR, settings
from app.pipeline.dq import run_dq, summarize
from app.pipeline.fx import FxTable
from app.pipeline.generate import END, SEED, START, generate
from app.pipeline.load import (
    build_dim_campaign,
    build_dim_client,
    combine_results,
    fct_for_load,
    write_warehouse,
)
from app.pipeline.normalize import normalize_file
from app.pipeline.raw_writers import RAW_PLATFORM_DIRS, write_all

RAW_SUFFIXES = {".jsonl", ".json", ".csv"}


@dataclass
class BuildSummary:
    db_path: Path
    run_id: str
    seconds: float
    row_counts: dict[str, int] = field(default_factory=dict)
    dq: pd.DataFrame | None = None
    file_stats: pd.DataFrame | None = None


def raw_files(data_dir: Path) -> list[Path]:
    out = []
    for sub in RAW_PLATFORM_DIRS:
        d = data_dir / "raw" / sub
        if d.exists():
            out += sorted(p for p in d.iterdir() if p.suffix.lower() in RAW_SUFFIXES)
    return out


def build(data_dir: Path = DATA_DIR, db_path: Path | None = None, *, write_files: bool = True,
          data_end: date | None = None, verbose: bool = True) -> BuildSummary:
    t0 = time.perf_counter()
    data_dir = Path(data_dir)
    db_path = Path(db_path) if db_path else data_dir / "warehouse.duckdb"
    data_end = data_end or date.fromisoformat(settings.data_end_date)
    now = datetime.now(UTC).replace(tzinfo=None)

    gen = generate(SEED)
    if write_files:
        write_all(gen, data_dir)
    fx = FxTable(gen.fx_daily)

    results = [normalize_file(p, data_dir=data_dir, fx=fx, ingested_at=now)
               for p in raw_files(data_dir)]
    combined = combine_results(results)
    fct = combined.fct
    run_id = "run_" + hashlib.md5("".join(sorted(fct["row_hash"])).encode()).hexdigest()[:12]

    file_stats = combined.file_stats.copy()
    file_stats["rejected_reasons_json"] = file_stats.pop("rejected_reasons").map(json.dumps)
    file_stats["handled_json"] = file_stats.pop("handled").map(json.dumps)
    file_stats["ingested_at"] = pd.Timestamp(now)

    budget = gen.budget_plan.assign(month=pd.to_datetime(gen.budget_plan["month"]))
    tables = {
        "fct_ad_daily": fct_for_load(fct),
        "dim_client": build_dim_client(),
        "dim_campaign": build_dim_campaign(fct),
        "dim_fx_daily": gen.fx_daily,
        "dim_budget_plan": budget,
        "fct_orders": gen.orders,
        "etl_file_stats": file_stats,
        "etl_rejected_rows": combined.rejected,
        "etl_deduped_rows": combined.deduped,
        "etl_runs": pd.DataFrame([{
            "run_id": run_id, "seed": SEED, "data_start": pd.Timestamp(START),
            "data_end": pd.Timestamp(END), "built_at": pd.Timestamp(now),
            "raw_files": len(results),
        }]),
    }
    write_warehouse(db_path, tables)

    con = duckdb.connect(str(db_path))
    try:
        dq = run_dq(con, run_id=run_id, data_end=data_end, checked_at=now)
        counts = {t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                  for t in [*tables, "dq_results"]}
        con.execute("CHECKPOINT")
    finally:
        con.close()

    summary = BuildSummary(db_path=db_path, run_id=run_id, seconds=time.perf_counter() - t0,
                           row_counts=counts, dq=dq, file_stats=combined.file_stats)
    if verbose:
        print_summary(summary)
    return summary


def print_summary(s: BuildSummary) -> None:
    print(f"\nMarketGPT warehouse built → {s.db_path}  ({s.seconds:.1f}s, {s.run_id})")
    print("\nTables:")
    for t, n in s.row_counts.items():
        print(f"  {t:<20} {n:>6,}")
    fs = s.file_stats
    print(f"\nETL: {len(fs)} raw files · rows_in {fs.rows_in.sum():,} = loaded "
          f"{fs.loaded.sum():,} + rejected {fs.rejected.sum():,} + deduped "
          f"{fs.deduped.sum():,}")
    print("\nData quality (failed rows across scopes):")
    for r in summarize(s.dq).itertuples():
        mark = "PASS" if r.failed_rows == 0 else r.severity.upper()
        print(f"  [{mark:<5}] {r.check_name:<26} failed_rows={r.failed_rows:<5} "
              f"scopes_failing={r.scopes_failing}/{r.scopes}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build the MarketGPT DuckDB warehouse")
    ap.add_argument("--data-dir", type=Path, default=DATA_DIR)
    ap.add_argument("--db", type=Path, default=None)
    ap.add_argument("--no-write", action="store_true",
                    help="normalize existing raw files instead of regenerating them")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()
    build(args.data_dir, args.db, write_files=not args.no_write, verbose=not args.quiet)


if __name__ == "__main__":
    main()
