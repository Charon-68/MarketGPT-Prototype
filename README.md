# MarketGPT · an AI analyst for marketing agencies that never makes up a number

> **Concept build. Synthetic data. Not affiliated with YPoint Combinator.** Built in one day as an internship application project, with heavy AI assistance (Claude Code). [`BUILD_LOG.md`](BUILD_LOG.md) records what broke and what was decided, honestly.

**Live demo:** https://market-gpt-prototype.vercel.app (API: https://marketgpt-api.onrender.com/health). The API runs on a free instance that sleeps after 15 minutes idle, so the first page may show cached snapshots for up to a minute while it wakes. Starter questions in the copilot replay recorded answers; new questions run live on a free-tier Gemini key with a small daily quota.

An agency running Meta, Google and TikTok for a dozen clients spends its Mondays stitching exports together and writing the same weekly report. MarketGPT does that work and shows its evidence:

- **One trusted dataset from messy exports.** Native platform formats go through normalizers with lineage, FX conversion, dedupe and a visible data-quality layer. Nothing is silently "fixed": rejected rows and every repair are on the Data Quality page. Drop in an unknown CSV and the column mapper proposes a mapping, with a confidence score for each column.
- **A copilot that shows its work.** The model chooses *what* to ask for; a semantic layer compiles it to SQL; the database does every calculation. Each number in an answer is bound to a query result (`{{fact:id}}`), and an independent verifier re-extracts every numeral from the prose and checks it. Click any number to see the SQL behind it.
- **Alerts and budget advice you can audit.** Anomaly detection and the budget advisor are deterministic statistics. The LLM only explains them. Both are scored against ground truth injected by the data generator.
- **Agency-ready.** White-label branding, a read-only client portal, and a printable weekly report.

## Screenshots
![Performance overview](docs/screenshots/overview.png)

| | |
|---|---|
| ![Alerts with driver decomposition](docs/screenshots/alerts.png) **Alerts:** each anomaly with its baseline, money at stake and the arithmetic behind it | ![Budget advisor](docs/screenshots/advisor.png) **Budget advisor:** pooled response curves, a win-probability gate and a what-if |
| ![Weekly report](docs/screenshots/reports.png) **Weekly report:** every number is a chip bound to the SQL that produced it | ![Data quality](docs/screenshots/data-quality.png) **Data quality:** checks, and platform-claimed conversions vs first-party orders |
| ![Evals](docs/screenshots/evals.png) **Evals:** scores against the generator's ground truth, misses included | ![White-label settings](docs/screenshots/settings.png) **White-label:** presets, colours, logo and font re-skin the whole app |

Regenerate with `web/scripts/screenshots.sh` (headless Chrome against a running build).

## Measured, not claimed
| What | Result | How it's measured |
|---|---|---|
| Anomaly detection | **recall 6/6, precision 0.76** | `api/evals/anomaly_eval.py` vs 6 injected anomalies (pixel break, budget cap removed, creative fatigue, tracking outage, auction pressure, a positive ROAS lift) |
| Budget advisor | **elasticity MAE 0.074** (0.195 before partial pooling), 90% CI coverage 0.9, **0 harmful recommendations** (2 before) | `api/evals/advisor_eval.py`: fitted response curves vs the generator's true `a·spend^b`; proposed moves scored on the true curves |
| Copilot | 41-case golden set (lookup, ratio, comparison, ranking, trend, dates, ambiguity, out of scope, prompt injection, fabrication traps) | `api/evals/run.py`; gold answers come from SQL, grading is deterministic. Runs once an API key is configured |
| Tests | 147 passing | `make test` |

The calibration story is in [ADR-022](docs/DECISIONS.md) and [ADR-023](docs/DECISIONS.md). The first anomaly engine raised 60 alerts and missed 2 of 6 anomalies. The first advisor would have lost conversions for 2 of 4 clients. The evals caught both.

## Architecture
```mermaid
flowchart LR
  RAW["Raw exports<br/>Meta JSONL · Ads Manager CSV<br/>Google CSV (micros, ; decimals)<br/>TikTok JSON · uploads"] --> N["Normalizers<br/>types · tz · FX · dedupe<br/>lineage · dq_flags"]
  N --> WH[("DuckDB<br/>fct_ad_daily · fct_orders<br/>dim_* · dq_results")]
  WH --> SEM["Semantic layer<br/>metrics.yml → SQL<br/>ratios of sums"]
  SEM --> API["FastAPI"]
  WH --> ENG["Deterministic engines<br/>anomalies (robust z + shift)<br/>advisor (pooled log-log)"]
  ENG --> API
  API <--> LLM["Gemini 3.6 Flash (or Claude)<br/>validated tools · structured output<br/>fact placeholders"]
  LLM --> VER["Verifier<br/>binding + numeral check"]
  VER --> API
  API --> WEB["Next.js 16<br/>workspace · portal · report"]
  GT[["Ground truth<br/>anomalies · curves"]] -. evals .-> ENG
```
More in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); decisions are in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Run it locally
Requirements: Python 3.12+ with [uv](https://docs.astral.sh/uv/), Node 22 with pnpm.
```bash
make install   # uv sync + pnpm install
make data      # deterministic synthetic data + warehouse (seed 42, ~3s)
make dev       # API on :8000, web on :3000
```
Open http://localhost:3000. Everything works without an API key: reports fall back to a deterministic template, and the copilot replays recorded answers in demo mode. For live AI, put `GEMINI_API_KEY=…` (from Google AI Studio) in `api/.env`. The original Claude path still works with `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` ([ADR-024](docs/DECISIONS.md)).

```bash
make test      # pytest (147)
make eval      # anomaly + advisor evals (copilot eval needs the API key)
```

## Repo map
| Path | What |
|---|---|
| `api/app/pipeline/` | generator, raw writers, normalizers, FX, load, DQ, column mapping |
| `api/app/metrics/` | `metrics.yml`, query compiler, SQL guard (sqlglot allowlist; client scope enforced by rewriting table references) |
| `api/app/ai/` | LLM wrapper, copilot loop and tools, renderer, verifier, anomalies, advisor, report |
| `api/app/prompts/` | versioned prompts + CHANGELOG |
| `api/evals/` | golden set, runners, results |
| `web/` | Next.js app: workspace, client portal, print report, landing |
| `data/raw/` | the messy native exports (committed so reviewers can see them) |
| `docs/` | decisions (ADRs), data spec, AI spec, data dictionary, architecture |

## Honest limitations
- The data is synthetic (4 clients, 3 platforms, 90 days). It was designed to be realistic, with festive surges, attribution overlap (platforms claim ~140% of real orders) and 9 kinds of export mess, but it isn't real.
- The budget advisor is observational: it fits how outcomes moved with spend, not incrementality. It says so on every recommendation. See [ROADMAP](ROADMAP.md) for geo-lift and MMM.
- Platform connectors (OAuth to Meta/Google/TikTok APIs) are not built; data arrives as exports or uploads.

---
MarketGPT concept build · synthetic data · not affiliated with YPoint Combinator.
