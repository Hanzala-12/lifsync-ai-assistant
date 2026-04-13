import pytest

from app.core.env_validation import REQUIRED_ENV_VARS, validate_required_env_vars


def _set_required_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for var_name in REQUIRED_ENV_VARS:
        monkeypatch.setenv(var_name, "x")


def test_validate_required_env_vars_requires_ai_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _set_required_env(monkeypatch)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    with pytest.raises(ValueError) as exc_info:
        validate_required_env_vars()

    assert "GEMINI_API_KEY|OPENROUTER_API_KEY" in str(exc_info.value)


def test_validate_required_env_vars_passes_with_gemini(monkeypatch: pytest.MonkeyPatch) -> None:
    _set_required_env(monkeypatch)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    validate_required_env_vars()


def test_validate_required_env_vars_reports_missing_var(monkeypatch: pytest.MonkeyPatch) -> None:
    _set_required_env(monkeypatch)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.delenv("SECRET_KEY", raising=False)

    with pytest.raises(ValueError) as exc_info:
        validate_required_env_vars()

    assert "SECRET_KEY" in str(exc_info.value)
