# BUILD_LOG

An honest, timestamped log of the build: what was built, what broke, what was decided. The build is AI-assisted (Claude Code), and decisions and reviews are the author's own.

Format: `## YYYY-MM-DD HH:MM (local): <task id> <title>`, then **Built**, **Broke / surprises**, **Decided**.

---

## 2026-12-09: Session 1: research, plan, context files
**Built**
- Researched YPoint Combinator and MarketGPT (findings + sources in PLAN.md §1). Public info on MarketGPT is thin: it appears only as a portfolio name on ypointcombinator.com.
- Wrote the full plan (PLAN.md): stack, architecture, schedule, cut list, demo script, interview prep.
- Locked the decisions in docs/DECISIONS.md (18 ADRs), the data spec, the AI spec and the task board.

**Broke / surprises**
- ypointcombinator.com is client-rendered; a plain fetch returned only the title, so it was read in a real browser.
- Local git is 2.15 (no `init -b`, no `switch`). Docker isn't available locally, so Render builds the image remotely.

**Decided**
- Hosting: Vercel Hobby (web) + Render free (API, Docker), deployed from a private repo. Sleep/cold-start risk is handled by DEMO_MODE, static snapshots and pre-warming.
- LLM: `claude-opus-5-5`, adaptive thinking, strict tools with auto tool_choice, structured outputs, prompt caching, server-side refusal fallback.
- The repo stays private; the author will change its visibility personally.

## 2026-12-09: T0.2 API skeleton
**Built:** `api/` uv project (no build backend, `package = false`), app layout per TASKS.md, `/health` endpoint, CORS (localhost + `*.vercel.app`), pydantic-settings config, smoke test. `uv run pytest` passes.
**Broke / surprises:** `uv init --app` made a `src/` layout. Replaced it with a flat `app/` package so uvicorn/Docker paths stay simple.
**Decided:** Python 3.12 pinned for parity with the Docker image (local 3.13 also works).
