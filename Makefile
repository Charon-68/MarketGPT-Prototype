# MarketGPT (concept build): one-command developer workflow.
# Requires: uv (Python), pnpm (Node). Docker is not needed locally.

.PHONY: help install data api web dev test lint eval record-demo snapshots build-web clean

help:
	@grep -E '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-11s\033[0m %s\n",$$1,$$2}'

install: ## Install API and web dependencies
	cd api && uv sync
	cd web && pnpm install

data: ## Generate synthetic raw data, normalize, load DuckDB, run DQ (deterministic, seed 42)
	cd api && uv run python -m app.pipeline.build

api: ## Run the FastAPI server on :8000 (auto-reload)
	cd api && uv run uvicorn app.main:app --reload --port 8000

web: ## Run the Next.js dev server on :3000
	cd web && pnpm dev

dev: ## Run API and web together (Ctrl-C stops both)
	@trap 'kill 0' INT TERM; \
	(cd api && uv run uvicorn app.main:app --reload --port 8000) & \
	(cd web && pnpm dev) & \
	wait

test: ## Run API tests and the web type-check/build
	cd api && uv run pytest -q
	cd web && pnpm exec tsc --noEmit

lint: ## Lint Python and TypeScript
	cd api && uv run ruff check app tests evals
	cd web && pnpm lint

eval: ## Anomaly + advisor evals, then the copilot golden set (needs ANTHROPIC_API_KEY)
	cd api && uv run python -m evals.anomaly_eval && uv run python -m evals.advisor_eval
	-cd api && uv run python -m evals.run

record-demo: ## Record copilot answers, AI reports and anomaly explanations for demo replay (needs ANTHROPIC_API_KEY)
	cd api && uv run python -m app.ai.record_demo

snapshots: ## Regenerate the web app's static API snapshots (API must be running)
	cd web && pnpm snapshots

build-web: ## Production build of the web app
	cd web && pnpm build

clean: ## Remove the built warehouse and caches
	rm -f data/warehouse.duckdb data/warehouse.duckdb.wal
	rm -rf data/cache
