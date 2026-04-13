from __future__ import annotations

import os

REQUIRED_ENV_VARS = [
    "DATABASE_URL",
    "SECRET_KEY",
    "FRONTEND_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "MICROSOFT_CLIENT_ID",
    "MICROSOFT_CLIENT_SECRET",
    "MICROSOFT_REDIRECT_URI",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_CLAIMS_EMAIL",
]


def validate_required_env_vars() -> None:
    missing = [name for name in REQUIRED_ENV_VARS if not (os.getenv(name) or "").strip()]

    if not (os.getenv("GEMINI_API_KEY", "").strip() or os.getenv("OPENROUTER_API_KEY", "").strip()):
        missing.append("GEMINI_API_KEY|OPENROUTER_API_KEY (at least one required)")

    if missing:
        missing_list = ", ".join(missing)
        raise ValueError(f"Missing required environment variables: {missing_list}")