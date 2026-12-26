from __future__ import annotations

import os

REQUIRED_ENV_VARS = [
    "DATABASE_URL",
    "SECRET_KEY",
    "FRONTEND_URL",
]


def validate_required_env_vars() -> None:
    missing = [name for name in REQUIRED_ENV_VARS if not (os.getenv(name) or "").strip()]

    if not (os.getenv("GEMINI_API_KEY", "").strip() or os.getenv("OPENROUTER_API_KEY", "").strip()):
        missing.append("GEMINI_API_KEY|OPENROUTER_API_KEY (at least one required)")

    if missing:
        missing_list = ", ".join(missing)
        raise ValueError(f"Missing required environment variables: {missing_list}")