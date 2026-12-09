"""Normalizers: native platform exports → common schema `fct_ad_daily` (DATA_SPEC §5).

Two entry points:
- `normalize_file(path)`: read one raw file in its native format (platform detected from the
  folder name or the content) and normalize it.
- `normalize_frame(df, platform, client_id, source_file)`: normalize an already-tabular frame
  whose columns use the canonical input names (see `common.CANONICAL_INPUT`). The upload
  feature maps an arbitrary CSV to those names and calls this.

Both return `NormalizeResult(frame, rejected, stats)`, which also unpacks as a tuple.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

from app.pipeline.fx import FxTable
from app.pipeline.normalize import google, meta, tiktok
from app.pipeline.normalize.common import (
    NATURAL_KEY,
    SCHEMA_COLUMNS,
    NormalizeResult,
    NormalizeStats,
    apply_latest_names,
    dedupe_latest,
    normalize_frame,
)
from app.pipeline.registry import CLIENTS, PLATFORMS

READERS = {
    "meta": (meta.read_meta_file, meta.resolve_client),
    "google": (google.read_google_csv, google.resolve_client),
    "tiktok": (tiktok.read_tiktok_json, tiktok.resolve_client),
}


def detect_platform(path: Path) -> str:
    """Folder name first (data/raw/<platform>/...), then a content sniff."""
    if path.parent.name in PLATFORMS:
        return path.parent.name
    head = path.read_text(encoding="utf-8-sig", errors="replace")[:2000]
    if "campaign.id" in head or "metrics.cost_micros" in head:
        return "google"
    if "stat_time_day" in head or "advertiser_id" in head:
        return "tiktok"
    if "inline_link_clicks" in head or "date_start" in head or "Amount spent" in head:
        return "meta"
    raise ValueError(f"cannot detect platform for {path}")


def _client_from_filename(path: Path) -> str | None:
    prefix = path.name.split("_", 1)[0].lower()
    return prefix if prefix in CLIENTS else None


def normalize_file(
    path: Path,
    *,
    data_dir: Path | None = None,
    platform: str | None = None,
    client_id: str | None = None,
    fx: FxTable | None = None,
    ingested_at: datetime | None = None,
) -> NormalizeResult:
    """Read and normalize one raw platform file.

    The client is resolved from the account id via the account master (most reliable), then
    from the `<client_id>_...` filename prefix. `source_file` is stored relative to `data_dir`
    so lineage is identical wherever the repo is checked out.
    """
    path = Path(path)
    platform = platform or detect_platform(path)
    reader, resolve = READERS[platform]
    frame, info = reader(path)
    client_id = client_id or resolve(info, path) or _client_from_filename(path)
    if client_id is None:
        raise ValueError(f"cannot resolve client for {path}")
    if data_dir is not None:
        try:
            source = path.resolve().relative_to(Path(data_dir).resolve()).as_posix()
        except ValueError:
            source = path.name
    else:
        source = path.name
    return normalize_frame(
        frame, platform, client_id, source,
        account_timezone=info.get("account_timezone"),
        decimal_comma=info.get("decimal_comma"),
        fx=fx, ingested_at=ingested_at, handled=info.get("handled"),
    )


__all__ = [
    "NATURAL_KEY", "SCHEMA_COLUMNS", "NormalizeResult", "NormalizeStats", "apply_latest_names",
    "dedupe_latest", "detect_platform", "normalize_file", "normalize_frame",
]
