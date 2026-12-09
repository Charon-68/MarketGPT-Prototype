"""MarketGPT API entrypoint."""
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.db import WarehouseMissing
from app.routers import ai, analytics, dq, portal, upload

app = FastAPI(
    title="MarketGPT API",
    version="1.0.0",
    description="Concept build: unified paid-media warehouse, semantic metrics layer and a grounded AI analyst.",
)

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(WarehouseMissing)
def _warehouse_missing(_: Request, exc: WarehouseMissing) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": str(exc)})


app.include_router(analytics.router)
app.include_router(dq.router)
app.include_router(ai.router)
app.include_router(upload.router)
app.include_router(portal.router)


@app.get("/health")
def health() -> dict:
    from app.ai import llm

    return {
        "status": "ok",
        "demo_mode": settings.demo_mode,
        "warehouse_built": settings.warehouse_path.exists(),
        "llm_configured": llm.available(),
        "provider": settings.provider, "model": settings.active_model,
    }
