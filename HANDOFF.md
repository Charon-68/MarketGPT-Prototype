# HANDOFF: continue MarketGPT in a new session

Paste this to the new Claude session:

> Continue the MarketGPT concept build in `/Users/shouryasaxena/Desktop/MarketGPT` (repo github.com/Charon-68/MarketGPT-Prototype, **private: never change visibility**). Read `HANDOFF.md`, then `CLAUDE.md`, the Status block in `TASKS.md`, and the last entries of `BUILD_LOG.md`. Continue from "Next steps" below. Ask me only when truly blocked.

## Where things stand (2026-12-10, ~08:00)
- **`main` is pushed and demo-ready.** Last commit: `ec283f3` (merge of `fix/cold-start`). The working tree is clean.
- **L0, L1 and L2 are done; L3/L4 code is done.** All pages are built and checked in the browser: landing, overview, copilot, alerts, reports + print view, advisor + what-if, data quality, upload, evals, settings/white-label, client portal.
- **Tests:** `cd api && uv run pytest -q` gives 144 passing. `ruff check app evals tests` is clean. `cd web && pnpm exec tsc --noEmit && pnpm lint && pnpm build` passes (lint: 0 errors, 2 old warnings).
- **Measured results** (`api/evals/results/*_latest.json`):
  - anomalies: recall 6/6, precision 0.76, F1 0.867;
  - advisor: elasticity MAE 0.074 (0.195 unpooled), CI coverage 0.9, 0 harmful recommendations.
- **Copilot golden set:** `api/evals/golden.yaml` has 41 cases. The runner is `api/evals/run.py`; it needs the key. `--check-gold` runs the gold queries without an LLM, and all of them pass.
- **New decisions:** ADR-021 (demo replays recorded answers first), ADR-022 (anomaly calibration, with an amendment), ADR-023 (advisor partial pooling and the no-harm gate).
- **Offline fallback:** 152 static API snapshots in `web/public/snapshots` (regenerate with `cd web && pnpm snapshots` while the API runs). GETs time out after 6s and fall back to the snapshot while a ping wakes the API (`web/lib/api.ts`).

## Waiting on the user
1. **Hosting.** The user is connecting Render (Blueprint from `render.yaml`) and then Vercel (root `web`, env `NEXT_PUBLIC_API_URL` = the Render URL, no trailing slash). The full click-by-click steps were given in chat. Render first, because Vercel needs the API URL at build time.
2. **`ANTHROPIC_API_KEY`**, from console.anthropic.com. Locally it goes in `api/.env`; on Render, in Environment. It is not provided yet.

## Next steps (in order)
1. **When the URLs arrive:**
   - check `https://<render>/health`, then every page on the Vercel URL (desktop and 375px);
   - optionally set Render's `ALLOWED_ORIGINS` to the Vercel URL (`*.vercel.app` is already allowed by regex in `api/app/main.py`);
   - put the live URL in the README;
   - mark T0.5 done in TASKS.md.
2. **When the key arrives** (on branch `feat/ai-layer`):
   - try a live copilot question in the UI;
   - record the demo cache: run with `RECORD_DEMO=true` and ask each question in `SUGGESTED` (`api/app/routers/ai.py`) for all 4 clients; answers save to `api/app/ai/demo_cache/copilot.json` and must be committed;
   - generate AI reports (`/api/report?client=X&refresh=1`) and anomaly explanations;
   - run `make eval` and commit `api/evals/results/latest.json`;
   - fix the top failures with a prompt v2 (`api/app/prompts/copilot/v2.md`, `active.yml`, `CHANGELOG.md`), re-run, and log the score change and the cost in BUILD_LOG;
   - regenerate the snapshots.
3. **L5:** screenshots or a GIF for the README, rehearse the demo script (PLAN.md §2.7) on the live URL, then tag `v1.0`.

## Not yet verified
Everything that needs the key (live copilot, the AI-written report, LLM column mapping, real token and cost telemetry). Also the print-to-PDF dialog, the advisor's "hold and test" card (no client triggers it on this data), real clipboard copy, and the Render and Vercel builds themselves.

## Gotchas
- git is 2.15: use `git checkout -b`; there is no `switch` and no `branch --show-current`. Commits use Conventional Commits with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, on feature branches merged with `--no-ff`. Before every push, run `gh repo view Charon-68/MarketGPT-Prototype --json visibility` and confirm it is PRIVATE.
- The dev servers are defined in `.claude/launch.json` (`api` on :8000, `web` on :3000). The API runs without `--reload`, so restart it after backend changes.
- Next.js 16 has Cache Components on, so URL-reading hooks must sit inside Suspense.
- Load the `claude-api` skill before touching LLM code (the anthropic SDK is 2.x).
- No local Docker. The Dockerfile's steps were rehearsed outside Docker and work.
