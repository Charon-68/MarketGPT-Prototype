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

## 2026-12-10 00:20: T0.3 Web skeleton
**Built:** `web/` with create-next-app 16.5.1 (TS, Tailwind v4, App Router, ESLint, Turbopack), shadcn/ui (Radix base, Nova preset) with 30 components incl. sidebar, chart, command, sonner. Added next-themes, TanStack Query, nuqs, Motion, cmdk, Recharts. Theme tokens rewritten around two brand variables (`--brand`, `--brand-accent`) so white-label is a variable swap; a pre-paint script applies a saved brand with no flash. Fonts: Inter (default) + Geist Mono, plus Geist/Manrope/Fraunces for the brand font picker. Placeholder home page. `pnpm build` passes.
**Broke / surprises:**
- Next.js is now 16.5, not 15, and ships with Cache Components on. The bundled docs (`node_modules/next/dist/docs`) say URL-reading client hooks must sit inside `<Suspense>`, otherwise the prerender fails. Noted for the workspace layout.
- `shadcn add` made 10 components import `cn` from an npm package called `cn`. I removed it, suspecting a typo-squat, then checked the package's repository: it is shadcn's own (`shadcn-ui/cn`). Reinstalled it; components import via `@/lib/utils`.
- `shadcn init` ignores `-y` for the style preset and prompts interactively. Passing `-p nova` fixed it.
**Decided:** ADR-019 (Next 16) and ADR-020 (no dual-axis charts; fixed CVD-safe platform colours). Dark theme is the default.

## 2026-12-10 00:35: T0.4 Makefile, Dockerfile, env examples
**Built:** root `Makefile` (`install data api web dev test lint eval snapshots build-web clean`, self-documenting `make help`). `api/Dockerfile` (python:3.12-slim + uv 0.13.9, deps layer cached before code, the warehouse is built at image build time, uvicorn on `$PORT`). `render.yaml` Blueprint so Render setup is "pick the repo" instead of clicking through settings. `.dockerignore`, `api/.env.example`, `web/.env.example`.
**Broke / surprises:** create-next-app's `web/.gitignore` ignores `.env*`, which would have swallowed `web/.env.example`. Added a negation. No local Docker, so the image is untested until Render builds it. I confirmed the pinned `ghcr.io/astral-sh/uv:0.13.9` tag exists via the registry API, so the lockfile format matches local uv.
**Decided:** the Docker build context is the repo root, not `api/`, so the committed raw platform files in `data/` ship in the image. The pipeline is deterministic either way.

## 2026-12-10 01:10: T1.6 Semantic metrics layer + SQL guard
**Built:**
- `metrics.yml` splits additive **measures** (sums) from **metrics** (expressions over measures). Every ratio is therefore a ratio of sums by construction (ADR-005), not by convention.
- `semantic.py` compiles `MetricQuery` (closed enums: metrics, dimensions, platforms, presets, compare) into one two-stage SQL statement. A `base` CTE sums the measures, using `FILTER (WHERE date BETWEEN …)` to split current and previous periods in a single scan, and the outer SELECT evaluates the metrics. Literals are escaped and inlined so the SQL shown in the UI is exactly what ran. Each result value becomes a fact with a stable id (`kpi.roas.platform=meta.delta_pct`) for ADR-006 binding.
- `sql_guard.py` (sqlglot): one statement; SELECT/set ops only; table allowlist; blocks table functions, file paths, `read_*`/`duckdb_*`/`getenv`, and catalog-qualified names (`information_schema.*`, `main.*`). **Client scoping is enforced, not checked:** every client-bearing table reference is rewritten to `(SELECT * FROM t WHERE client_id = <session client>) AS t`, so even `WHERE client_id='kora' OR 1=1` can't leak another client. LIMIT is clamped to 1000.
- `db.py`: read-only DuckDB connection, cursor per request, 5s `interrupt()` timer.
- 37 tests (date presets incl. "last complete Mon–Sun", ratio-of-sums vs average-of-ratios, compare periods, fact ids, 22 rejected SQL inputs, scope escape attempt).
**Broke / surprises:** some sqlglot node classes (e.g. `Install`) don't exist in every version, and referencing a missing one would crash at import, so the forbidden list is resolved with `getattr`. Ruff flagged `v != v` as a NaN check; switched to `math.isnan`.
**Decided:** "enforce by rewrite" over "verify a WHERE clause exists". A verifier can be fooled by `OR`, a rewrite can't. `compare_to` is ignored, with a note, when a time dimension is in the breakdown, because a day-by-day comparison needs an offset join that the overview doesn't need.
