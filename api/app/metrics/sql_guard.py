"""Guard for the copilot's fallback `run_sql` tool (ADR-004).

The model can write SQL when the semantic layer can't express a question. That SQL
is untrusted, so before it runs it must pass these checks:

1. It parses (DuckDB dialect) to exactly one statement, and that statement is a
   query (SELECT / WITH ... SELECT / set operation). No DDL, DML, PRAGMA, COPY,
   ATTACH, SET or anything else.
2. Every table it reads is on the allowlist (CTE names are fine). Table functions
   such as read_csv / read_parquet / glob, and file paths, are rejected, because
   they would let a query read the server's filesystem.
3. Client scoping is *enforced, not checked*: every reference to a table that has
   a client_id column is rewritten to a subquery pinned to the session's client.
   A query can't see another client's rows no matter how it's written.
4. A LIMIT of at most 1000 is applied.

Execution adds a read-only connection and a 5-second interrupt (see db.py).
"""
from __future__ import annotations

from dataclasses import dataclass

import sqlglot
from sqlglot import exp

ALLOWED_TABLES: dict[str, bool] = {
    # table -> has client_id column (so must be client-scoped)
    "fct_ad_daily": True,
    "fct_orders": True,
    "dim_campaign": True,
    "dim_client": True,
    "dim_budget_plan": True,
    "dim_fx_daily": False,
}
MAX_LIMIT = 1000

BLOCKED_FUNCTIONS = {
    "read_csv", "read_csv_auto", "read_parquet", "read_json", "read_json_auto", "read_text",
    "read_blob", "glob", "parquet_scan", "csv_scan", "sniff_csv", "query", "query_table",
    "getenv", "current_setting", "duckdb_settings", "duckdb_extensions", "duckdb_secrets",
    "pragma_database_list", "duckdb_databases", "duckdb_tables", "duckdb_columns", "httpfs",
}

FORBIDDEN_NODE_NAMES = (
    "Insert", "Update", "Delete", "Create", "Drop", "Alter", "Command", "Pragma", "Copy",
    "Attach", "Detach", "Set", "Merge", "TruncateTable", "Use", "Transaction", "Commit",
    "Rollback", "Install", "LoadData", "Export",
)


class SQLGuardError(ValueError):
    """Raised with a human-readable reason when SQL is rejected."""


@dataclass
class GuardedSQL:
    sql: str
    tables: list[str]


def _forbidden_types() -> tuple[type, ...]:
    # Some node classes don't exist in every sqlglot version; keep the ones that do.
    return tuple(t for n in FORBIDDEN_NODE_NAMES if isinstance(t := getattr(exp, n, None), type))


def guard_sql(sql: str, client_id: str) -> GuardedSQL:
    if not sql or not sql.strip():
        raise SQLGuardError("empty SQL")
    if len(sql) > 8000:
        raise SQLGuardError("SQL too long")
    try:
        statements = [s for s in sqlglot.parse(sql, read="duckdb") if s is not None]
    except sqlglot.errors.ParseError as e:
        raise SQLGuardError(f"could not parse SQL: {str(e).splitlines()[0]}") from e
    if len(statements) != 1:
        raise SQLGuardError("exactly one statement is allowed")
    tree = statements[0]

    if not isinstance(tree, exp.Query):
        raise SQLGuardError(f"only SELECT queries are allowed (got {tree.key.upper()})")
    for node in tree.walk():
        if isinstance(node, _forbidden_types()):
            raise SQLGuardError(f"statement type {node.key.upper()} is not allowed")

    # Functions: block filesystem / settings access.
    for fn in tree.find_all(exp.Func):
        name = (fn.sql_name() if not isinstance(fn, exp.Anonymous) else fn.name).lower()
        if name in BLOCKED_FUNCTIONS or name.startswith(("read_", "duckdb_")):
            raise SQLGuardError(f"function {name} is not allowed")

    cte_names = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    used: list[str] = []
    for table in list(tree.find_all(exp.Table)):
        name = table.name.lower()
        if isinstance(table.this, exp.Func) or not isinstance(table.this, exp.Identifier):
            raise SQLGuardError("table functions and file paths are not allowed")
        if table.args.get("db") or table.args.get("catalog"):
            raise SQLGuardError("schema/catalog-qualified tables are not allowed")
        if name in cte_names:
            continue
        if name not in ALLOWED_TABLES:
            raise SQLGuardError(f"table {name} is not allowed")
        used.append(name)
        if ALLOWED_TABLES[name]:
            alias = table.alias or name
            scoped = sqlglot.parse_one(
                f"(SELECT * FROM {name} WHERE client_id = {_lit(client_id)}) AS {alias}", read="duckdb"
            )
            table.replace(scoped)

    # LIMIT: apply or tighten.
    limit = tree.args.get("limit")
    current = None
    if limit is not None:
        try:
            current = int(limit.expression.name) if limit.expression else None
        except (TypeError, ValueError):
            current = None
    if isinstance(tree, exp.Select) and (current is None or current > MAX_LIMIT):
        tree = tree.limit(MAX_LIMIT if current is None else min(current, MAX_LIMIT))
    elif not isinstance(tree, exp.Select):
        tree = exp.select("*").from_(tree.subquery("q")).limit(MAX_LIMIT)

    return GuardedSQL(sql=tree.sql(dialect="duckdb", pretty=True), tables=sorted(set(used)))


def _lit(v: str) -> str:
    return "'" + v.replace("'", "''") + "'"
