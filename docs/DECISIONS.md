# Architecture & Design Decisions (ADR log)

Status: **Accepted** unless marked otherwise. To change one, add a new ADR that supersedes it; never edit history silently.

## ADR-001: Monorepo, Python API + Next.js web
- **Decision:** `api/` is FastAPI + DuckDB (Python). `web/` is Next.js. They talk over JSON REST, plus SSE for copilot streaming.
- **Why:** Python is the language of data engineering and evals (pandas, scipy, pytest, sqlglot). Next.js + shadcn gives a top-tier UI fast.
- **Rejected:**
  - Streamlit: looks like a student project.
  - All-TS with DuckDB in Node on serverless: native binaries are fragile there.
  - Postgres/Supabase: extra infrastructure with no extra signal.

## ADR-002: DuckDB as the warehouse, built deterministically
- **Decision:** `make data` runs generate → normalize → load → DQ → metrics views into `data/warehouse.duckdb`, seed 42. In production the file is read-only.
- **Why:** real SQL, columnar, zero ops. It's a local stand-in for BigQuery/Snowflake, and the roadmap moves to a warehouse + dbt.
- **Uploads:** CSV uploads go into a per-session in-memory DuckDB connection that ATTACHes the base file read-only. They are never persisted.

## ADR-003: Grain = date × client × platform × campaign
Ad-set/ad level is out of scope (roadmap). Keeps the generator and the UI tractable.

## ADR-004: Semantic metrics layer comes before text-to-SQL
- **Primary tool:** the copilot's main tool is `query_metrics(...)`. It compiles deterministically to SQL from `api/app/metrics/metrics.yml`.
- **Fallback tool:** `run_sql`, guarded by sqlglot:
  - single SELECT statement only;
  - table allowlist;
  - `client_id` filter injected/verified;
  - `LIMIT 1000`;
  - 5s timeout;
  - read-only connection.
- **Always visible:** every answer shows the SQL that ran.

## ADR-005: Ratio metrics are ratios of sums
CTR = SUM(clicks)/SUM(impressions), and so on. Never average daily ratios. Defined once in metrics.yml.

## ADR-006: Numbers are bound to facts; independent verifier
- **Binding:** LLM outputs for the report and copilot summaries are structured, with numbers written as `{{fact:<id>}}` placeholders. Each fact id refers to a value in a tool result. The server renders the values, so the model never types a figure.
- **Verifier:** a second, independent check regex-extracts any numerals still in prose and matches them against all tool-result values, within tolerance and allowing formatting variants (%, ₹/$, k/M, 1–2 dp).
- **Badge:** ✓ Verified when every number matches; ⚠ with a list of unmatched numbers otherwise.

## ADR-007: Synthetic data with ground truth
- **Known curves:** the generator creates spend→conversions/revenue from **known response curves** (`revenue = a·spend^b`, b in 0.55–0.85).
- **Labelled anomalies:** it also injects **labelled anomalies** (a file of the labels is committed).
- **Why:** enables real evals: anomaly precision/recall, and how well the advisor recovers the curves.

## ADR-008: Platform-native raw formats + deliberate mess
Each platform's raw files use its own field names, types, date formats, currency and attribution settings. Mess is injected per `docs/DATA_SPEC.md §4`. The normalizers must handle all of it, and pytest covers each case.

## ADR-009: Currency
- **Storage:** keep `spend_native`/`currency_native`, and convert to the client's `reporting_currency` with a seeded daily FX table (`dim_fx_daily`, clearly labelled synthetic).
- **Display:** money is formatted in the client's reporting currency.

## ADR-010: Dates & time zones
- **Dates:** each row's `date` is the ad account's local date.
- **"Last week":** the last complete Mon–Sun in the client's timezone. The data's "today" is pinned to `DATA_END_DATE = 2026-12-06` (a Sunday). Generated data covers 90 days ending then.
- **Copilot:** states the resolved date range explicitly in every answer.

## ADR-011: Anomaly detection = robust stats + LLM explanation
- **Baseline:** rolling 28-day median/MAD, adjusted for day of week, per client × platform × metric (spend, CTR, CPA, conversions).
- **Flagging:** |robust z| ≥ 3.5 with minimum volume thresholds.
- **Severity:** z combined with the money at stake.
- **Explanation:** the LLM gets a deterministic driver decomposition (CPA = CPC / CVR; conversions = clicks × CVR) and explains it in plain words. It writes no numbers; it uses fact placeholders.

## ADR-012: Budget advisor = fitted log-log response curves
- **Fit:** per client × platform, fit log(revenue or conversions) ~ log(spend), with bootstrap confidence intervals (200 resamples).
- **Marginal return:** marginal ROAS = a·b·spend^(b-1).
- **Recommendation:** greedy reallocation in 5% steps from the lowest to the highest marginal return, with a cap of ±30% change per platform.
- **Confidence:** from R², the CI width and the number of days.
- **Caveat shown every time:** "observational, not incremental".
- **What-if:** the curve parameters go to the browser, which computes projections instantly.

## ADR-013: White-label via CSS variables
Brand = {agency name, logo data-URL, primary, accent, radius, font}. It's stored in localStorage (the demo has no auth) and applied as CSS variables on `<html>`. Charts read the variables, and the print report and client portal use the same variables. There are three presets.

## ADR-014: No real auth; role switcher + scoped portal token
The agency workspace is open. The client portal at `/portal/[token]` uses a signed token (HMAC) that maps to one `client_id`, and the API enforces it on every query. Roadmap: real auth + row-level security.

## ADR-015: Demo reliability
- **DEMO_MODE=1** (default when deployed):
  - The scripted copilot questions have recorded responses in `api/app/ai/demo_cache/*.json`, keyed by normalized question + prompt version + data hash.
  - A live call runs first with an 8s timeout and falls back to the recording.
  - The response carries a `replayed: true` flag, which the UI shows in a tooltip.
- **Static fallback:** the web app bundles snapshots in `web/public/snapshots/*.json` of the overview endpoints, used if the API is unreachable.
- **Cost guards:** per-IP rate limit (10 AI requests/min), a daily token cap, and a 500-character limit on questions.

## ADR-016: Hosting (free tier, private repo)
- **Hosts:** web on Vercel Hobby; API on Render free web service (Docker). Both deploy from the private GitHub repo.
- **Known trade-off:** Render's free tier sleeps after idle. ADR-015 mitigates it, plus warming the API before the interview.
- **If Render's terms block this:** Hugging Face Spaces (Docker SDK) or Koyeb free.

## ADR-017: LLM configuration
- **Model:** `claude-opus-5-5`, adaptive thinking. Effort `low` (copilot), `medium` (weekly report, anomaly explanations batch).
- **Tools:** strict tool schemas; `tool_choice` auto (forced choice returns 400 on Opus 5.5).
- **Prompt caching:** the stable prefix (tools + system prompt + schema doc) is marked `cache_control`.
- **Refusal fallback:** server-side fallback `fallbacks="default"` with beta `server-side-fallback-2026-07-01`. Check `stop_reason` before reading content.
- **Optional LLM judge:** `claude-haiku-5-5`.
- **Telemetry:** tokens, cost and latency logged per call into the `ai_calls` table (in-memory/session), shown in the AI ops panel.

## ADR-018: Prompts are versioned files
`api/app/prompts/<task>/v<N>.md` plus `api/app/prompts/CHANGELOG.md` (what changed, why, eval delta). Active versions are set in `api/app/prompts/active.yml`. Eval results are stored per version in `api/evals/results/`.

## ADR-019: Next.js 16 instead of 15 (supersedes the version in the stack table)
- **Decision:** the web app uses Next.js 16.5 (current stable on build day) with React 19.3, Turbopack, and Cache Components on (the create-next-app default).
- **Why:** starting a new project on the previous major buys nothing and loses Turbopack builds and the newer prefetching. shadcn/ui supports it.
- **Consequence:** with Cache Components on, any client component that reads URL state (nuqs/`useSearchParams`) must sit inside `<Suspense>`. The workspace layout does this once.

## ADR-020: No dual-axis charts
- **Decision:** the overview trend uses a metric switcher (Spend / Revenue / ROAS / Conversions / CPA) and small multiples, not a dual-axis spend+ROAS chart as TASKS T2.2 originally said.
- **Why:** two y-scales on one plot let the reader infer a relationship from where the designer put the axes. This is the most common chart mistake in agency reports, and avoiding it is part of the "trustworthy numbers" story.
- **Also:** platform colours are fixed slots of a colour-blind-validated categorical palette (Meta blue, Google orange, TikTok aqua). They never change with the white-label brand, so a platform keeps its colour on every screen.
