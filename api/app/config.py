"""Runtime settings, read from environment variables (and api/.env locally)."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = API_DIR.parent
DATA_DIR = Path((REPO_DIR / "data") if (REPO_DIR / "data").exists() else (API_DIR / "data"))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=API_DIR / ".env", extra="ignore")

    # LLM provider (ADR-024): "gemini", "anthropic", or "auto" (whichever key is set; Gemini first).
    llm_provider: str = "auto"
    gemini_api_key: str | None = None
    # 3.6 Flash: same price as 3.8 Flash and measured far faster on build day (3.8 was overloaded).
    gemini_model: str = "gemini-3.6-flash"
    gemini_fallback_model: str = "gemini-3.5-flash"  # used when the main model is overloaded or hangs
    anthropic_api_key: str | None = None
    llm_model: str = "claude-opus-5-5"
    demo_mode: bool = True
    record_demo: bool = False
    allowed_origins: str = "http://localhost:3000"
    portal_secret: str = "dev-only-change-me"
    warehouse_path: Path = DATA_DIR / "warehouse.duckdb"
    data_end_date: str = "2026-12-06"
    ai_requests_per_minute: int = 10
    daily_token_cap: int = 2_000_000

    @property
    def provider(self) -> str | None:
        """The provider that will serve LLM calls, or None when no key is configured."""
        p = self.llm_provider.lower()
        if p == "gemini":
            return "gemini" if self.gemini_api_key else None
        if p == "anthropic":
            return "anthropic" if self.anthropic_api_key else None
        return "gemini" if self.gemini_api_key else "anthropic" if self.anthropic_api_key else None

    @property
    def active_model(self) -> str:
        return self.llm_model if self.provider == "anthropic" else self.gemini_model

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
