"""SQL guard: the copilot's fallback SQL path must be read-only, scoped and bounded."""
import duckdb
import pytest

from app.metrics.sql_guard import SQLGuardError, guard_sql


@pytest.fixture
def con():
    c = duckdb.connect()
    c.execute("CREATE TABLE fct_ad_daily (client_id VARCHAR, platform VARCHAR, spend DOUBLE)")
    c.execute("CREATE TABLE dim_fx_daily (from_ccy VARCHAR, rate DOUBLE)")
    c.executemany("INSERT INTO fct_ad_daily VALUES (?,?,?)",
                  [("lumen", "meta", 10.0), ("lumen", "google", 5.0), ("kora", "meta", 1000.0)])
    c.execute("INSERT INTO dim_fx_daily VALUES ('USD', 83.5)")
    yield c
    c.close()


@pytest.mark.parametrize("sql", [
    "DROP TABLE fct_ad_daily",
    "DELETE FROM fct_ad_daily",
    "INSERT INTO fct_ad_daily VALUES ('x','y',1)",
    "UPDATE fct_ad_daily SET spend = 0",
    "CREATE TABLE t AS SELECT 1",
    "SELECT 1; SELECT 2",
    "SELECT * FROM fct_ad_daily; DROP TABLE fct_ad_daily",
    "SELECT * FROM read_csv('/etc/passwd')",
    "SELECT * FROM read_parquet('s3://bucket/x.parquet')",
    "SELECT * FROM '/etc/passwd'",
    "SELECT * FROM glob('*')",
    "SELECT getenv('ANTHROPIC_API_KEY')",
    "SELECT * FROM duckdb_settings()",
    "SELECT * FROM information_schema.tables",
    "SELECT * FROM main.fct_ad_daily",
    "SELECT * FROM users",
    "ATTACH 'other.db'",
    "PRAGMA database_list",
    "COPY fct_ad_daily TO 'out.csv'",
    "SET threads = 1",
    "",
    "SELEC spend FROM",
])
def test_rejects(sql):
    with pytest.raises(SQLGuardError):
        guard_sql(sql, "lumen")


def test_client_scope_cannot_be_escaped(con):
    # The model tries to read another client's rows explicitly.
    g = guard_sql("SELECT SUM(spend) FROM fct_ad_daily WHERE client_id = 'kora' OR 1=1", "lumen")
    assert con.execute(g.sql).fetchone()[0] == 15.0


def test_alias_and_cte_preserved(con):
    g = guard_sql(
        "WITH s AS (SELECT platform, SUM(f.spend) AS sp FROM fct_ad_daily f GROUP BY 1) "
        "SELECT * FROM s ORDER BY sp DESC", "lumen")
    assert con.execute(g.sql).fetchall() == [("meta", 10.0), ("google", 5.0)]
    assert g.tables == ["fct_ad_daily"]


def test_limit_applied_and_tightened(con):
    assert "LIMIT 1000" in guard_sql("SELECT * FROM fct_ad_daily", "lumen").sql
    assert "LIMIT 1000" in guard_sql("SELECT * FROM fct_ad_daily LIMIT 50000", "lumen").sql
    assert "LIMIT 5" in guard_sql("SELECT * FROM fct_ad_daily LIMIT 5", "lumen").sql


def test_unscoped_reference_table_allowed(con):
    g = guard_sql("SELECT rate FROM dim_fx_daily", "lumen")
    assert con.execute(g.sql).fetchone()[0] == 83.5
