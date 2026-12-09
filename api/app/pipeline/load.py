"""Combine per-file normalization results and load the DuckDB warehouse (ADR-002).

Cross-file work happens here because a single file cannot know about the others:
- **Dedupe across files**: a re-pull of three days lives in its own file, so duplicates only
  show up once all files are stacked. The latest `_pulled_at` wins; dropped rows are
  attributed back to their source file so per-file reconciliation still balances.
- **Latest name wins across files**: a rename can straddle two files.
- **dim_campaign**: current name, first/last seen and every previous name per campaign_id.

The database file is deleted and recreated on every build, so a build is idempotent.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import duckdb
import pandas as pd

from app.pipeline.normalize import NATURAL_KEY, SCHEMA_COLUMNS, NormalizeResult
from app.pipeline.normalize.common import apply_latest_names, dedupe_latest
from app.pipeline.registry import CLIENTS


@dataclass
class Combined:
    fct: pd.DataFrame  # SCHEMA_COLUMNS + internal columns
    rejected: pd.DataFrame
    deduped: pd.DataFrame  # superseded duplicate rows (keys only), for DQ details
    file_stats: pd.DataFrame


def combine_results(results: list[NormalizeResult]) -> Combined:
    frames, rejected, stats = [], [], []
    for seq, res in enumerate(results):
        f = res.frame.copy()
        # Global tie-break order: file sequence first, then row number within the file.
        f["_order"] = seq * 10_000_000 + f["_order"]
        frames.append(f)
        rejected.append(res.rejected.assign(client_id=res.stats.client_id,
                                            platform=res.stats.platform))
        stats.append(res.stats)

    allrows = pd.concat(frames, ignore_index=True)
    kept, dropped = dedupe_latest(allrows)
    kept = apply_latest_names(kept)
    dropped_per_file = dropped.groupby("source_file").size().to_dict()

    rows = []
    for s in stats:
        extra = int(dropped_per_file.get(s.source_file, 0))
        d = s.as_dict()
        d["deduped"] = s.deduped + extra
        d["loaded"] = s.loaded - extra
        rows.append(d)
    file_stats = pd.DataFrame(rows)

    kept = kept.sort_values(["client_id", "platform", "date", "campaign_id"], ignore_index=True)
    deduped = dropped[[*NATURAL_KEY, "source_file", "_pulled_at"]].rename(
        columns={"_pulled_at": "pulled_at"}).reset_index(drop=True)
    rej = pd.concat(rejected, ignore_index=True) if rejected else pd.DataFrame()
    return Combined(kept, rej, deduped, file_stats)


def build_dim_campaign(fct: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for (client_id, platform, cid), g in fct.groupby(["client_id", "platform", "campaign_id"],
                                                     sort=True):
        name = g["campaign_name"].iloc[0]
        by_first_seen = g.groupby("_clean_name")["date"].min().sort_values()
        previous = [n for n in by_first_seen.index if n != name]
        rows.append({
            "campaign_id": cid, "client_id": client_id, "platform": platform, "name": name,
            "channel_type": g.sort_values("date")["channel_type"].iloc[-1],
            "first_seen": g["date"].min(), "last_seen": g["date"].max(),
            "previous_names": "\x1f".join(previous),
        })
    return pd.DataFrame(rows)


def build_dim_client() -> pd.DataFrame:
    return pd.DataFrame([{
        "client_id": c.client_id, "name": c.name, "type": c.type,
        "reporting_currency": c.reporting_currency, "timezone": c.timezone, "goal": c.goal,
        "aov": c.aov, "daily_budget": c.daily_budget, "platforms": ",".join(c.platforms),
        "has_first_party_orders": c.has_first_party_orders,
    } for c in CLIENTS.values()])


# Explicit casts so column types are exactly DATA_SPEC §5, not whatever pandas inferred.
_FCT_SELECT = """
SELECT
    CAST(date AS DATE)               AS date,
    CAST(client_id AS VARCHAR)       AS client_id,
    CAST(platform AS VARCHAR)        AS platform,
    CAST(account_id AS VARCHAR)      AS account_id,
    CAST(campaign_id AS VARCHAR)     AS campaign_id,
    CAST(campaign_name AS VARCHAR)   AS campaign_name,
    CAST(campaign_name_raw AS VARCHAR) AS campaign_name_raw,
    CAST(channel_type AS VARCHAR)    AS channel_type,
    CAST(spend_native AS DOUBLE)     AS spend_native,
    CAST(currency_native AS VARCHAR) AS currency_native,
    CAST(fx_rate AS DOUBLE)          AS fx_rate,
    CAST(spend AS DOUBLE)            AS spend,
    CAST(impressions AS BIGINT)      AS impressions,
    CAST(clicks AS BIGINT)           AS clicks,
    CAST(conversions AS DOUBLE)      AS conversions,
    CAST(conversion_value AS DOUBLE) AS conversion_value,
    CAST(attribution_window AS VARCHAR) AS attribution_window,
    CAST(source_file AS VARCHAR)     AS source_file,
    CAST(row_hash AS VARCHAR)        AS row_hash,
    CAST(ingested_at AS TIMESTAMP)   AS ingested_at,
    CASE WHEN dq_flags = '' THEN []::VARCHAR[] ELSE string_split(dq_flags, '|') END AS dq_flags
FROM src
"""


def fct_for_load(fct: pd.DataFrame) -> pd.DataFrame:
    out = fct[SCHEMA_COLUMNS].copy()
    out["dq_flags"] = out["dq_flags"].map(lambda fl: "|".join(fl))
    return out


def write_warehouse(db_path: Path, tables: dict[str, pd.DataFrame]) -> None:
    """Delete and recreate the DuckDB file with the given tables."""
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    for p in (db_path, db_path.with_name(db_path.name + ".wal")):
        p.unlink(missing_ok=True)
    con = duckdb.connect(str(db_path))
    try:
        for name, df in tables.items():
            con.register("src", df)
            if name == "fct_ad_daily":
                con.execute(f"CREATE TABLE {name} AS {_FCT_SELECT}")
            elif name == "dim_campaign":
                con.execute(f"""
                    CREATE TABLE {name} AS SELECT
                        campaign_id, client_id, platform, name, channel_type,
                        CAST(first_seen AS DATE) AS first_seen,
                        CAST(last_seen AS DATE) AS last_seen,
                        CASE WHEN previous_names = '' THEN []::VARCHAR[]
                             ELSE string_split(previous_names, chr(31)) END AS previous_names
                    FROM src ORDER BY client_id, platform, campaign_id""")
            else:
                con.execute(f"CREATE TABLE {name} AS SELECT * FROM src")
                # pandas has no DATE dtype; calendar columns arrive as TIMESTAMP.
                for col in ("date", "month"):
                    if col in df.columns:
                        con.execute(f"ALTER TABLE {name} ALTER COLUMN {col} TYPE DATE")
            con.unregister("src")
    finally:
        con.close()
