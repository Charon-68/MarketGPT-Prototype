"""DuckDB access. One read-only base connection per process; a cursor per request.

The warehouse is built offline by `make data` and opened read-only here (ADR-002),
so no API path, including the copilot's guarded SQL, can modify it.
"""
from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import duckdb

from app.config import settings

_lock = threading.Lock()
_base: duckdb.DuckDBPyConnection | None = None
_base_path: Path | None = None
QUERY_TIMEOUT_S = 5.0


class WarehouseMissing(RuntimeError):
    pass


def _open(path: Path) -> duckdb.DuckDBPyConnection:
    if not path.exists():
        raise WarehouseMissing(f"warehouse not found at {path}; run `make data`")
    return duckdb.connect(str(path), read_only=True)


def base_connection() -> duckdb.DuckDBPyConnection:
    global _base, _base_path
    with _lock:
        if _base is None or _base_path != settings.warehouse_path:
            _base = _open(settings.warehouse_path)
            _base_path = settings.warehouse_path
        return _base


def reset_connection() -> None:
    """Drop the cached connection (used by tests and after a rebuild)."""
    global _base
    with _lock:
        if _base is not None:
            _base.close()
        _base = None


@contextmanager
def cursor() -> Iterator[duckdb.DuckDBPyConnection]:
    cur = base_connection().cursor()
    try:
        yield cur
    finally:
        cur.close()


def fetch(sql: str, params: list[Any] | None = None) -> list[dict[str, Any]]:
    with cursor() as cur:
        res = cur.execute(sql, params or [])
        cols = [d[0] for d in res.description]
        return [dict(zip(cols, row)) for row in res.fetchall()]


def execute_with_timeout(con: duckdb.DuckDBPyConnection, sql: str, timeout: float = QUERY_TIMEOUT_S):
    """Run SQL and interrupt it if it exceeds `timeout` seconds."""
    timer = threading.Timer(timeout, con.interrupt)
    timer.start()
    try:
        return con.execute(sql)
    except duckdb.InterruptException as e:
        raise TimeoutError(f"query exceeded {timeout:.0f}s and was cancelled") from e
    finally:
        timer.cancel()
