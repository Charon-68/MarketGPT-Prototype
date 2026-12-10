# TASKS: build board

## Status (keep this block current; it is the hand-off point)
- **Current layer:** L3/L4 live on Gemini (ADR-024); demo cache partly recorded
- **Last completed task:** Craft pass (`feat/ui-craft`, merged): design skills in `.claude/skills/`, five text effects (fact-chip decode, rotating word, strike and replace, report marker, scroll-inked statement), fast-closing overlays, spinner delay, sliding alerts and campaign rows, morphing Regenerate/Copy buttons, Add to report with a Reports nav pop, sticky campaign header, honest copilot replay (no added delay). Before that: the details pass and the motion pass.
- **Next task:** `cd api && uv run python -m app.ai.record_demo --missing-only` once the free-tier daily quota resets (or billing is on), commit `api/app/ai/demo_cache/`, then `make eval` (T4.2, needs ~100 calls, so it needs billing or several days), then prompt v2 (T4.4). Deployed (T0.5): https://market-gpt-prototype.vercel.app
- **Branch:** `main`
- **Blockers / waiting on user:** none for the demo. Optional: billing on the AI Studio key (free tier: 5 req/min, 20 req/day per model)
- **Last updated:** 2026-12-10 ~06:45 machine clock (session 3)

How to work: take the next unchecked task, mark it `[~]` while working and `[x]` when its acceptance criteria pass, append to BUILD_LOG.md, then commit. When a layer's checkpoint passes, merge its branch into `main` with `--no-ff`, deploy, and update the Status block.

## Target repo layout
```
MarketGPT/
  CLAUDE.md  TASKS.md  BUILD_LOG.md  PLAN.md  README.md  ROADMAP.md  Makefile  .gitignore
  docs/ DECISIONS.md DATA_SPEC.md AI_SPEC.md DATA_DICTIONARY.md ARCHITECTURE.md
  data/ raw/{meta,google,tiktok}/  ground_truth/  samples/ (demo upload CSVs)  warehouse.duckdb (gitignored; built)
  api/  pyproject.toml  Dockerfile  .env.example
    app/ main.py  config.py  db.py
         pipeline/ generate.py  normalize/{meta,google,tiktok}.py  fx.py  load.py  dq.py  mapping.py  build.py
         metrics/ metrics.yml  semantic.py (query compiler)  sql_guard.py
         routers/ overview.py  dq.py  upload.py  copilot.py  anomalies.py  report.py  advisor.py  evals.py  portal.py
         ai/ llm.py  copilot.py  tools.py  verifier.py  anomalies.py  report.py  advisor.py  demo_cache/
         prompts/ copilot/v1.md … active.yml CHANGELOG.md
    evals/ golden.yaml  run.py  anomaly_eval.py  advisor_eval.py  results/
    tests/
  web/  (Next.js app)
    app/ (marketing)/page.tsx  (app)/workspace/…  portal/[token]/  report/[client]/print/
    components/ ui/ (shadcn)  charts/  kpi/  copilot/  brand/
    lib/ api.ts  brand.ts  format.ts  whatif.ts
    public/snapshots/
```

---

## L0: Scaffold (branch `chore/scaffold`) · target 45 min
- [x] **T0.1** Context files: CLAUDE.md, TASKS.md, docs/DECISIONS.md, DATA_SPEC.md, AI_SPEC.md, BUILD_LOG.md, .gitignore, git init.
- [x] **T0.2** API skeleton: `uv init` in `api/`; deps (fastapi, uvicorn[standard], pydantic, duckdb, pandas, numpy, scipy, sqlglot, rapidfuzz, pyyaml, anthropic, python-dotenv, slowapi; dev: pytest, ruff, httpx). `app/main.py` with `/health` and CORS for localhost:3000 + the Vercel domain via env. Accept: `uv run uvicorn app.main:app` → `/health` returns 200; `uv run pytest` passes (1 smoke test).
- [x] **T0.3** Web skeleton: `pnpm create next-app web` (TS, Tailwind, App Router, src-less, eslint), `shadcn init`, add button, card, badge, tabs, table, dialog, dropdown-menu, select, slider, skeleton, tooltip, sheet, command, sonner, chart, input, label, separator, scroll-area, avatar, popover, switch. Add next-themes (dark/light), Inter + Geist Mono. Placeholder home page. Accept: `pnpm dev` renders; `pnpm build` passes.
- [x] **T0.4** Root `Makefile`: `data`, `api`, `web`, `test`, `eval`, `dev` (runs api + web together). `api/Dockerfile` (python:3.12-slim, uv sync, runs `python -m app.pipeline.build` at build time, then uvicorn on `$PORT`). `.env.example`s.
- [x] **T0.5** Deploy hello-world (done 2026-12-10: web https://market-gpt-prototype.vercel.app, API https://marketgpt-api.onrender.com; Gemini key in Render env) (**needs user**: private GitHub repo, Vercel + Render connected). Web → Vercel (root dir `web`, env `NEXT_PUBLIC_API_URL`). API → Render (Docker, root `api`, env `ANTHROPIC_API_KEY`, `DEMO_MODE=1`, `ALLOWED_ORIGINS`). Accept: both URLs live and the web page calls API `/health`.

## L1: Data foundation (branch `feat/data-foundation`) · target 3.5 h
- [x] **T1.1** `pipeline/generate.py`: clients, campaigns, curves, budgets, FX, orders, anomalies per DATA_SPEC §1–3; writes ground truth.
- [x] **T1.2** Raw writers in native platform formats + all 9 mess cases (DATA_SPEC §4). Also write 2 demo upload files to `data/samples/` (a raw TikTok UI-style CSV and an "unknown agency CSV" with odd headers).
- [x] **T1.3** Normalizers meta/google/tiktok → common schema (DATA_SPEC §5), with dedupe, FX, lineage, `dq_flags`. pytest per mess case.
- [x] **T1.4** `load.py` + `build.py`: DuckDB tables (fct_ad_daily, dim_*, fct_orders). `make data` is idempotent.
- [x] **T1.5** `dq.py`: all checks in DATA_SPEC §7 → `dq_results`. Tests.
- [x] **T1.6** `metrics.yml` + `semantic.py` query compiler (metrics × dimensions × filters × date presets × compare_to). Ratio-of-sums tests. `sql_guard.py` + tests (reject DDL/DML, multiple statements, non-allowlisted tables; enforce client filter + LIMIT).
- [x] **T1.7** `mapping.py` (fingerprint + fuzzy; LLM fallback stubbed until L3) + tests with both sample files.
- [x] **T1.8** API endpoints: `GET /api/clients`, `/api/overview?client&start&end&platforms` (KPIs + deltas + sparklines), `/api/timeseries`, `/api/platforms`, `/api/campaigns` (leaderboard), `/api/pacing`, `/api/dq`, `/api/reconciliation`, `POST /api/upload` (detect + mapping proposal) + `POST /api/upload/confirm`.
- [x] **T1.9** `docs/DATA_DICTIONARY.md` (generated column list + hand notes on each platform quirk).
- [x] **T1.10** *(superseded by the full overview, T2.2)* Minimal web page: client select + KPI cards + DQ table hitting the real API. Deploy.
- [ ] ✅ **Checkpoint 1:** deployed; `make test` green; DQ panel shows the injected issues. Merge → main.

## L2: Product UI (branch `feat/product-ui`) · target 3.5 h
- [x] **T2.1** App shell: sidebar nav (Overview, Copilot, Alerts, Reports, Advisor, Data Quality, Upload, Evals, Settings), top bar with client switcher + date range + platform filter (nuqs URL state), theme toggle, ⌘K palette.
- [x] **T2.2** Overview: KPI cards (value, delta coloured by good_direction, sparkline), spend/revenue/ROAS trend (dual axis), platform comparison bars, campaign leaderboard (sortable, inline bars), pacing card. Skeletons + empty + error states.
- [x] **T2.3** Data Quality page: checks table with severity badges, expandable details, reconciliation chart (claimed vs actual orders), lineage counts.
- [x] **T2.4** White-label: Settings → Brand (agency name, logo upload, primary/accent pickers, radius, font) + 3 presets ("MarketGPT", "Acme Growth Co", "Saffron Digital"). CSS-variable application, persisted in localStorage. Charts use the variables.
- [x] **T2.5** Client portal `/portal/[token]` (HMAC token from `GET /api/portal-token?client=`) showing simplified KPIs, trend and the latest report summary. Read-only, agency-branded.
- [x] **T2.6** Upload page: dropzone → detected platform + mapping table (editable selects, confidence chips) → confirm → DQ results + preview of normalized rows + "view in overview" (session data).
- [x] **T2.7** Landing page `/`: hero, problem, 3 pillars, product screenshots, CTA "Open demo workspace", footer disclaimer.
- [x] **T2.8** Static snapshot fallback (`web/public/snapshots`, generated by a script from the API) + polish pass (motion, responsive check at 375/768/1440). Deploy.
- [ ] ✅ **Checkpoint 2:** a polished white-label product demo with no AI. Merge → main.

## L3: AI layer (branch `feat/ai-layer`) · target 4 h · needs ANTHROPIC_API_KEY
- [x] **T3.1** `llm.py` wrapper (AI_SPEC §1) + telemetry + rate limit + demo cache + replay flag.
- [x] **T3.2** Copilot tools + loop + structured final answer + fact rendering + SSE endpoint `POST /api/copilot`.
- [x] **T3.3** Copilot UI: chat panel, streaming, collapsible SQL, result table, auto chart, verification badge placeholder, follow-up chips, suggested starter questions.
- [x] **T3.4** Anomaly engine + explanations + `/api/anomalies` + Alerts feed UI (severity, sparkline, "Ask copilot").
- [x] **T3.5** Weekly report generation + `/api/report` + report page with fact chips + print route.
- [x] **T3.6** Advisor fitting + recommendations + `/api/advisor` + Advisor page with what-if sliders (client-side curves).
- [ ] **T3.7** *(recorder ready: `make record-demo`; needs the key)* Record demo cache for the scripted questions (PLAN.md §2.7). Deploy.
- [ ] ✅ **Checkpoint 3.** Merge → main.

## L4: Trust & evals (branch `feat/trust-evals`) · target 2 h
- [x] **T4.1** Verifier (binding + extraction) wired into copilot/report/anomalies + exhaustive tests.
- [~] **T4.2** *(golden set + runner + anomaly/advisor evals done; copilot run needs the key)* `golden.yaml` (~40 cases) + `run.py` + anomaly/advisor evals; run; commit results.
- [x] **T4.3** Evals page (overall score, per-category, failures, history by prompt version).
- [ ] **T4.4** Fix the top failures via a prompt v2; re-run; CHANGELOG with the delta. Prompt library page.
- [x] **T4.5** *(panel built; empty until live calls happen)* AI ops telemetry panel. Deploy.
- [ ] ✅ **Checkpoint 4.** Merge → main.

## L5: Polish & proof (branch `docs/polish`) · target 1.5 h
- [x] **T5.1** README (pitch, live URL, GIF, screenshots, mermaid architecture, one-command setup, design-decision highlights, "AI-assisted build" note, disclaimer).
- [x] **T5.2** ROADMAP.md, ARCHITECTURE.md; finalise BUILD_LOG.
- [~] **T5.3** *(README screenshots done via `web/scripts/screenshots.sh`; GIF + live rehearsal + tag remain)* Screenshots + demo GIF (Playwright or manual). Rehearse the demo against the live URL; tag `v1.0`.
- [ ] ✅ **Checkpoint 5.**

## Cut order if behind (drop from the top)
LLM judge → font picker/extra presets → landing (hero only) → prompt library UI → telemetry panel → what-if → LLM column-map fallback → ⌘K → client portal → anomaly LLM text.
**Never cut:** data → normalization → metrics with tests, the DQ panel, the copilot with SQL + verification, a small eval set with its score shown, white-label, README + BUILD_LOG, the live URL, demo mode.
