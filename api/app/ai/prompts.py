"""Versioned prompt files (ADR-018): app/prompts/<task>/<version>.md, active versions in active.yml."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml

PROMPTS_DIR = Path(__file__).resolve().parent.parent / "prompts"


@lru_cache(maxsize=1)
def active_versions() -> dict[str, str]:
    return yaml.safe_load((PROMPTS_DIR / "active.yml").read_text())


@lru_cache(maxsize=32)
def load(task: str, version: str | None = None) -> tuple[str, str]:
    """Return (prompt_text, version)."""
    version = version or active_versions()[task]
    return (PROMPTS_DIR / task / f"{version}.md").read_text(), version


def list_prompts() -> list[dict[str, str]]:
    out = []
    active = active_versions()
    for d in sorted(p for p in PROMPTS_DIR.iterdir() if p.is_dir()):
        for f in sorted(d.glob("v*.md")):
            out.append({"task": d.name, "version": f.stem, "active": active.get(d.name) == f.stem,
                        "text": f.read_text()})
    return out
