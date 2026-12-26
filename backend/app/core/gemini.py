import os

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"


def gemini_model() -> str:
    return os.getenv("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL


def gemini_url() -> str:
    return f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model()}:generateContent"
