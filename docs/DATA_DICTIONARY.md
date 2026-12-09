# Data dictionary

Generated from `data/warehouse.duckdb` after `make data` (seed 42, data window 2026-09-08 → 2026-12-06), plus hand notes. Re-generate the tables section if the schema changes.

## How the warehouse is built
`raw/` (native platform exports, deliberately messy) → `pipeline/normalize/{meta,google,tiktok}.py` → one common schema → FX to each client's reporting currency → dedupe by `(platform, campaign_id, date)`, keeping the latest `pulled_at` → `fct_ad_daily`. Every row keeps `source_file` and `ingested_at` (lineage) and a `dq_flags` list. Rows that can't be trusted (null spend, UI summary rows) go to `etl_rejected_rows` with a reason, not silently dropped.

## Platform quirks the normalizers handle
| Platform | Quirk | Where handled |
|---|---|---|
| Meta | Insights API JSONL: numbers as strings, `actions` / `action_values` arrays keyed by `action_type`; conversions = `offsite_conversion.fb_pixel_purchase` or `lead` | `normalize/meta.py` |
| Meta | Ads Manager UI export: `₹1,234.50` currency strings and a trailing "Total" summary row | `normalize/common.py` (`parse_number`, summary-row rejection) |
| Meta | Re-pull of the same days a week later (attribution matured): duplicates with higher conversions | dedupe keeps latest `pulled_at`; `etl_deduped_rows` keeps the losers |
| Meta | A file declaring GBP while the account master says USD | account master wins; row flagged `currency_mismatch` |
| Google | `cost_micros` (÷1,000,000); account-timezone dates | `normalize/google.py` |
| Google | `;`-delimited CSV with European decimals (`1.234,56`) | sniffed per file, `decimal_comma=True` |
| Google | Null `cost` cells | rejected (`null_spend`) |
| TikTok | Report API `stat_time_day` sometimes `DD/MM/YYYY` | day-first parse when unambiguous per file |
| All | Campaign renames (same id, new name), emoji and trailing spaces in names | `dim_campaign.previous_names`; names are trimmed but emoji are kept |
| All | Negative spend (refund adjustments) | kept, flagged `negative_spend`, surfaced in DQ |

## Semantic layer
Ratios are computed as ratios of sums (`metrics.yml`), never as averages of daily ratios: CTR = Σclicks/Σimpressions, CPC = Σspend/Σclicks, CPA = Σspend/Σconversions, ROAS = Σconversion_value/Σspend, CPM = 1000·Σspend/Σimpressions, CVR = Σconversions/Σclicks.

## Tables
### `dim_budget_plan` (40 rows)

| column | type |
|---|---|
| `client_id` | VARCHAR |
| `platform` | VARCHAR |
| `month` | DATE |
| `planned_spend` | DOUBLE |
| `currency` | VARCHAR |

### `dim_campaign` (39 rows)

| column | type |
|---|---|
| `campaign_id` | VARCHAR |
| `client_id` | VARCHAR |
| `platform` | VARCHAR |
| `name` | VARCHAR |
| `channel_type` | VARCHAR |
| `first_seen` | DATE |
| `last_seen` | DATE |
| `previous_names` | VARCHAR[] |

### `dim_client` (4 rows)

| column | type |
|---|---|
| `client_id` | VARCHAR |
| `name` | VARCHAR |
| `type` | VARCHAR |
| `reporting_currency` | VARCHAR |
| `timezone` | VARCHAR |
| `goal` | VARCHAR |
| `aov` | DOUBLE |
| `daily_budget` | DOUBLE |
| `platforms` | VARCHAR |
| `has_first_party_orders` | BOOLEAN |

### `dim_fx_daily` (360 rows)

| column | type |
|---|---|
| `date` | DATE |
| `from_ccy` | VARCHAR |
| `to_ccy` | VARCHAR |
| `rate` | DOUBLE |
| `source` | VARCHAR |

### `dq_results` (123 rows)

| column | type |
|---|---|
| `run_id` | VARCHAR |
| `check_name` | VARCHAR |
| `severity` | VARCHAR |
| `table_name` | VARCHAR |
| `client_id` | VARCHAR |
| `platform` | VARCHAR |
| `failed_rows` | BIGINT |
| `details_json` | JSON |
| `checked_at` | TIMESTAMP |

### `etl_deduped_rows` (12 rows)

| column | type |
|---|---|
| `date` | DATE |
| `client_id` | VARCHAR |
| `platform` | VARCHAR |
| `campaign_id` | VARCHAR |
| `source_file` | VARCHAR |
| `pulled_at` | VARCHAR |

### `etl_file_stats` (14 rows)

| column | type |
|---|---|
| `source_file` | VARCHAR |
| `platform` | VARCHAR |
| `client_id` | VARCHAR |
| `rows_in` | BIGINT |
| `loaded` | BIGINT |
| `rejected` | BIGINT |
| `deduped` | BIGINT |
| `currency_declared` | VARCHAR |
| `currency_master` | VARCHAR |
| `rejected_reasons_json` | VARCHAR |
| `handled_json` | VARCHAR |
| `ingested_at` | TIMESTAMP |

### `etl_rejected_rows` (4 rows)

| column | type |
|---|---|
| `source_file` | VARCHAR |
| `row_number` | BIGINT |
| `reason` | VARCHAR |
| `campaign_id` | VARCHAR |
| `campaign_name` | VARCHAR |
| `date_raw` | VARCHAR |
| `spend_raw` | VARCHAR |
| `client_id` | VARCHAR |
| `platform` | VARCHAR |

### `etl_runs` (1 rows)

| column | type |
|---|---|
| `run_id` | VARCHAR |
| `seed` | BIGINT |
| `data_start` | TIMESTAMP_S |
| `data_end` | TIMESTAMP_S |
| `built_at` | TIMESTAMP |
| `raw_files` | BIGINT |

### `fct_ad_daily` (3,068 rows)

| column | type |
|---|---|
| `date` | DATE |
| `client_id` | VARCHAR |
| `platform` | VARCHAR |
| `account_id` | VARCHAR |
| `campaign_id` | VARCHAR |
| `campaign_name` | VARCHAR |
| `campaign_name_raw` | VARCHAR |
| `channel_type` | VARCHAR |
| `spend_native` | DOUBLE |
| `currency_native` | VARCHAR |
| `fx_rate` | DOUBLE |
| `spend` | DOUBLE |
| `impressions` | BIGINT |
| `clicks` | BIGINT |
| `conversions` | DOUBLE |
| `conversion_value` | DOUBLE |
| `attribution_window` | VARCHAR |
| `source_file` | VARCHAR |
| `row_hash` | VARCHAR |
| `ingested_at` | TIMESTAMP |
| `dq_flags` | VARCHAR[] |

### `fct_orders` (270 rows)

| column | type |
|---|---|
| `date` | DATE |
| `client_id` | VARCHAR |
| `orders` | BIGINT |
| `revenue` | DOUBLE |
| `currency` | VARCHAR |

