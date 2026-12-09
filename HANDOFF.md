# HANDOFF: continue MarketGPT in a new session

Paste this to the new Claude session:

> Continue the MarketGPT concept build in `/Users/shouryasaxena/Desktop/MarketGPT` (repo github.com/Charon-68/MarketGPT-Prototype, **private: never change visibility**). Read `HANDOFF.md`, then `CLAUDE.md`, the Status block in `TASKS.md`, and the last entries of `BUILD_LOG.md`. Continue from "Next steps" below. Ask me only when truly blocked.

## Where things stand (2026-12-10, session 3)
- **`main` is pushed and demo-ready.** Session 3 merged `feat/ai-layer` (recorder, SDK wire tests, screenshots, 375px fix) and then `feat/gemini-provider`: the LLM is now Gemini (ADR-024), working live, with 4 copilot answers and 2 reports recorded. See the last BUILD_LOG entry.
- **L0, L1 and L2 are done; L3/L4 code is done.** All pages are built and checked in the browser: landing, overview, copilot, alerts, reports + print view, advisor + what-if, data quality, upload, evals, settings/white-label, client portal.
- **Tests:** `cd api && uv run pytest -q` gives 158 passing (including `tests/test_gemini.py`, the Gemini adapter against a fake client), plus `tests/test_llm_wire.py`, which runs the copilot/report/explainer through the real SDK against a mocked API. `ruff check app evals tests` is clean. `cd web && pnpm exec tsc --noEmit && pnpm lint && pnpm build` passes (lint: 0 errors, 2 old warnings).
- **Measured results** (`api/evals/results/*_latest.json`):
  - anomalies: recall 6/6, precision 0.76, F1 0.867;
  - advisor: elasticity MAE 0.074 (0.195 unpooled), CI coverage 0.9, 0 harmful recommendations.
- **Copilot golden set:** `api/evals/golden.yaml` has 41 cases. The runner is `api/evals/run.py`; it needs the key. `--check-gold` runs the gold queries without an LLM, and all of them pass.
- **New decisions:** ADR-021 (demo replays recorded answers first), ADR-022 (anomaly calibration, with an amendment), ADR-023 (advisor partial pooling and the no-harm gate).
- **Offline fallback:** 152 static API snapshots in `web/public/snapshots` (regenerate with `cd web && pnpm snapshots` while the API runs). GETs time out after 6s and fall back to the snapshot while a ping wakes the API (`web/lib/api.ts`).

## Waiting on the user
1. **Hosting.** The user is connecting Render (Blueprint from `render.yaml`) and then Vercel (root `web`, env `NEXT_PUBLIC_API_URL` = the Render URL, no trailing slash). The full click-by-click steps were given in chat. Render first, because Vercel needs the API URL at build time. `render.yaml` already sets `LLM_PROVIDER=gemini` and `GEMINI_MODEL`; Render will prompt for `GEMINI_API_KEY` and `ALLOWED_ORIGINS`.
2. **LLM key: done locally.** The user chose **Gemini** (Google AI Studio key, ADR-024). It is in `api/.env` as `GEMINI_API_KEY` (gitignored). It still has to go into Render's Environment as `GEMINI_API_KEY`.

## Next steps (in order)
1. **When the URLs arrive:**
   - check `https://<render>/health`, then every page on the Vercel URL (desktop and 375px);
   - optionally set Render's `ALLOWED_ORIGINS` to the Vercel URL (`*.vercel.app` is already allowed by regex in `api/app/main.py`);
   - put the live URL in the README;
   - mark T0.5 done in TASKS.md.
2. **Finish recording (the key works; the free tier is the limit: 5 requests/min and 20/day per model):**
   - `cd api && uv run python -m app.ai.record_demo --missing-only`. It keeps the verified recordings, waits out per-minute limits and stops on the daily one. Repeat the next day until all 16 copilot answers, 4 reports and the anomaly explanations are verified, or ask the user to enable billing on the key. Commit `api/app/ai/demo_cache/` each time;
   - `make eval` needs about 100 calls, so do it with billing on or spread it over days. Commit `api/evals/results/latest.json`;
   - fix the top failures with a prompt v2 (`api/app/prompts/copilot/v2.md`, `active.yml`, `CHANGELOG.md`). Bumping the version invalidates recorded copilot answers, so re-record them after;
   - regenerate the snapshots (`make snapshots` with the API running) so they carry the AI reports and explanations.
3. **L5:** README screenshots are done (`web/scripts/screenshots.sh`; re-run with `BASE=<vercel url>` after deploy). Still to do: a demo GIF, rehearse the demo script (PLAN.md §2.7) on the live URL, then tag `v1.0`.

## Not yet verified
Everything that needs the key (live copilot, the AI-written report, LLM column mapping, real token and cost telemetry). Also the print-to-PDF dialog, the advisor's "hold and test" card (no client triggers it on this data), real clipboard copy, and the Render and Vercel builds themselves.

## Gotchas
- git is 2.15: use `git checkout -b`; there is no `switch` and no `branch --show-current`. Commits use Conventional Commits with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, on feature branches merged with `--no-ff`. Before every push, run `gh repo view Charon-68/MarketGPT-Prototype --json visibility` and confirm it is PRIVATE.
- The dev servers are defined in `.claude/launch.json` (`api` on :8000, `web` on :3000). The API runs without `--reload`, so restart it after backend changes.
- Next.js 16 has Cache Components on, so URL-reading hooks must sit inside Suspense.
- The LLM is Gemini via `app/ai/gemini.py` (google-genai 3.8), an adapter behind `llm.create` (ADR-024). Model turns must be echoed back with their thought signatures; the adapter keeps the original Parts. `gemini-3.8-flash` was badly overloaded on build day, so the default is `gemini-3.6-flash`, with fallback `gemini-3.5-flash`.
- Tests never touch a real key: an autouse fixture in `tests/conftest.py` clears both keys.
- For the optional Claude path, load the `claude-api` skill first (the anthropic SDK is 2.x and uses `httpx2`).
- Screenshots: `web/scripts/screenshots.sh` needs a `next start` build (no dev badge). Locally the API's CORS only allows :3000, so use the `api-shots` (:8001) + `web-prod` (:3005) entries in `.claude/launch.json` and build with `NEXT_PUBLIC_API_URL=http://localhost:8001`. `?static` on any URL skips animations.
- No local Docker. The Dockerfile's steps were rehearsed outside Docker and work.
