# CLAUDE.md: start here

You are continuing a one-day build of **MarketGPT (concept build)**: an AI marketing-analytics product for agencies, built for an internship application at YPoint Combinator (which lists "MarketGPT" as one of its MVPs). The project is being continued across Claude sessions and accounts. **Everything you need is in this folder.**

## Read in this order
1. `CLAUDE.md` (this file): rules, final decisions, current status.
2. `TASKS.md`: the task board. **Pick the first unchecked task in the current layer.** Update it as you go.
3. `docs/DECISIONS.md`: finalised architecture and design decisions. Don't re-litigate them; add a new ADR if something must change.
4. `docs/DATA_SPEC.md`: exact spec for synthetic data, platform quirks, common schema, metrics, DQ checks.
5. `docs/AI_SPEC.md`: copilot tools, verifier, anomalies, advisor, report, evals, prompts.
6. `BUILD_LOG.md`: what happened so far. **Append an entry after every task** (time, what was built, what broke, decisions).
7. `PLAN.md`: original research + plan (background; the demo script and interview prep are there).

## Hard rules
- **Never make the GitHub repo public**, and never change its visibility. The user will do that themselves. Create repos with `--private` only, and only when the user asks.
- **Never commit secrets.** `.env` is gitignored; `.env.example` lists the variable names only.
- The user will say openly in the interview that the build was AI-assisted. Keep BUILD_LOG honest: real breakages, real decisions.
- The model never computes numbers. All figures come from SQL. See `docs/AI_SPEC.md`.
- Commits use Conventional Commits (`feat(data): …`, `fix(api): …`, `docs: …`). Work on feature branches, merge to `main` with `--no-ff`. Branches are listed in TASKS.md.
- Commit message trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Keep every checkpoint demo-ready. Don't leave `main` broken.
- Label the product "concept build, not affiliated with YPoint Combinator" in the landing footer and README.

## Final stack (locked)
| Area | Choice |
|---|---|
| Monorepo | `web/` (Next.js), `api/` (Python), `data/` (generated raw + warehouse), `docs/` |
| Frontend | Next.js 15 App Router, TypeScript, Tailwind v4, shadcn/ui, shadcn charts (Recharts), Motion, cmdk, sonner, TanStack Query, nuqs. Package manager: **pnpm** |
| Backend | Python 3.12+ (local is 3.13), **uv** for deps, FastAPI, Pydantic v2, DuckDB, pandas, numpy, sqlglot, rapidfuzz, scipy, anthropic SDK, pytest |
| LLM | **Gemini since ADR-024**: Google AI Studio key in `GEMINI_API_KEY`, model `gemini-3.6-flash` (fallback `gemini-3.5-flash`), via `app/ai/gemini.py`, an adapter behind `llm.create`. The original Anthropic path below still works with `LLM_PROVIDER=anthropic`: Anthropic API, **`claude-opus-5-5`**, adaptive thinking (`effort: "low"` for chat, `"medium"` for the report), `tool_choice: auto` + `strict: true` tools (forced tool_choice returns 400 on Opus 5.5), `output_config.format` / `messages.parse` for structured outputs, prompt caching on the system prompt + tools, server-side refusal fallback (`betas=["server-side-fallback-2026-07-01"]`, `fallbacks="default"`). Use `claude-haiku-5-5` only for the optional LLM judge. Key via `ANTHROPIC_API_KEY` |
| Hosting (free) | **Web on Vercel Hobby** (private GitHub repo). **API on Render free web service** (Docker, private repo). Render free instances sleep after ~15 min idle, so: (1) warm `/health` before demos, (2) frontend ships static JSON snapshots as a fallback, (3) DEMO_MODE serves recorded AI answers. Check free-tier terms at deploy time; fallback is Hugging Face Spaces (Docker) or Koyeb |
| Data | DuckDB file `data/warehouse.duckdb`, built by `make data` (deterministic, seed 42). In production, the Docker build runs the pipeline and the file is read-only |

## Environment notes (user's Mac)
- node 22.18, pnpm 10.12, python 3.13.4, uv 0.13.9, gh 2.105 (logged in as `Charon-68`).
- **git is 2.15 (old):** `git init -b` and `git switch` don't exist. Use `git init` + `git symbolic-ref HEAD refs/heads/main`, and `git checkout -b`.
- **Docker isn't available locally.** Render builds the Dockerfile remotely, so test the API locally with `uv run`.

## Library version notes
- The installed `anthropic` Python SDK is **2.x** (2.18). Before writing LLM code, load the `claude-api` skill and follow its Python README. Don't guess signatures.
- pandas is 3.x, numpy 2.5, duckdb 2.0, fastapi 0.166.

## Open items needing the user
- [x] **LLM key.** The user chose a Google AI Studio (Gemini) key, not Anthropic (ADR-024). It is in `api/.env` as `GEMINI_API_KEY`; it still has to go into Render's environment settings.
- [ ] **Private GitHub repo.** Create one only when the user says so (`gh repo create <name> --private --source . --push`).
- [x] **Vercel + Render** connected and live (2026-12-10): web https://market-gpt-prototype.vercel.app, API https://marketgpt-api.onrender.com (service `marketgpt-api`, Blueprint `marketgpt`).
- [ ] The internship listing text was never pasted. Some claims are still unverified (see PLAN.md §1).

## Current status
See the **Status** block at the top of `TASKS.md`. It is the single source of truth.
