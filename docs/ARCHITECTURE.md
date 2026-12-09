# Architecture

## Request paths
**Dashboard pages:** Next.js client components → TanStack Query → FastAPI (`/api/overview`, `/api/timeseries`, …) → the semantic layer compiles a `MetricQuery` into one SQL statement → read-only DuckDB. Every response includes the SQL that ran, so the UI's "SQL" button shows exactly that.

**Copilot:** `POST /api/copilot` (server-sent events)
1. In demo mode, a recorded answer for this question and prompt version is replayed with the same event sequence (ADR-021).
2. Otherwise a manual tool loop runs on Gemini 3.6 Flash (Claude Opus 5.5 with `LLM_PROVIDER=anthropic`; ADR-024):
   - adaptive thinking at effort low; strict tools with `tool_choice: auto`; at most 6 steps;
   - tools: `query_metrics` (semantic layer), `run_sql` (sqlglot guard: SELECT-only allowlist, LIMIT ≤ 1000, 5s timeout, client scope enforced by rewriting every table reference to a filtered subquery), `get_anomalies`, `get_pacing`, `get_budget_advice`;
   - each tool result registers *facts* with stable ids.
3. The model's final answer is structured JSON (`output_config.format`): an answer template with `{{fact:id}}` placeholders, a chart spec and follow-ups.
4. The renderer fills in the placeholders. The verifier then:
   - (a) checks every placeholder refers to a real fact;
   - (b) extracts every numeral left in the prose and matches it against tool results, within rounding tolerance.
   Result: `verified`, `flagged` (with the unmatched numbers) or `no_numbers`.

**Report:** a fact pack (KPIs, platform split, top movers, alerts, pacing) goes to the LLM at effort medium with a structured schema. Each section is rendered and verified. Without an API key, a deterministic template builds the same sections from the same facts.

## Deterministic engines (the LLM only explains them)
- **Anomalies:** per client × platform × metric (spend, CPM, CTR, conversions, CPA, ROAS). Robust z against a weekday-adjusted 28-day trailing median/MAD; a sustained-shift detector; materiality floors; a Poisson gate on conversion metrics; a promotions calendar; linking to ingestion rejects. Each alert includes a driver decomposition (CPA → CPC × 1/CVR, and so on) and money at stake.
- **Advisor:** a log-log response curve per platform; bootstrap uncertainty; shrinkage toward a prior elasticity; promotion days excluded; a greedy budget-neutral reallocation in 5% steps within ±30%. A move is recommended only if it wins in at least 80% of posterior draws.

## Data
`make data` → `app.pipeline.build`: generate (seed 42) → write native raw files (`data/raw/`) → normalize per platform → FX → dedupe → load DuckDB → DQ checks → `dq_results`. Ground truth (`data/ground_truth/`) feeds the evals. In production the Docker build runs the same pipeline, so the image ships with its warehouse, read-only.

## Hosting
Web on Vercel (static + client components); API on Render (Docker). If the API is asleep or down, the web client falls back to static JSON snapshots in `web/public/snapshots/` and shows a "snapshot" badge (ADR-015).

## Security notes
- The model never gets a connection; it gets tools. Raw SQL goes through the guard.
- Client scope comes from the session, not from model arguments.
- Campaign names are treated as data. One seeded campaign is named like a prompt injection, and an eval case checks it.
- Portal links are HMAC-signed tokens. No secrets are in the repo; `.env` is gitignored.
