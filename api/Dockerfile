# MarketGPT API image. Build context = repository root (see render.yaml), so the
# committed raw platform files in data/ are available to the pipeline.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PORT=8000

COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv

WORKDIR /srv/api

# Dependencies first so code edits don't bust the layer cache.
COPY api/pyproject.toml api/uv.lock api/.python-version ./
RUN uv sync --frozen --no-dev --no-install-project

COPY api/ ./
COPY data/ /srv/data/

# Build the warehouse at image build time (deterministic, ~seconds). The running
# service then opens it read-only (ADR-002).
RUN uv run --no-dev python -m app.pipeline.build

EXPOSE 8000
CMD ["sh", "-c", "uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers"]
