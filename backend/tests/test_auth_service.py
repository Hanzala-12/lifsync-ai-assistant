import uuid
from datetime import timedelta

import pytest

import app.services.auth_service as auth_service_module
from app.services.auth_service import AuthService


def test_create_and_decode_access_token_contains_jti() -> None:
    token = AuthService.create_access_token(
        {"sub": "user@example.com"},
        expires_delta=timedelta(minutes=5),
    )

    payload = AuthService.decode_access_token(token)

    assert payload["sub"] == "user@example.com"
    assert "jti" in payload
    assert uuid.UUID(str(payload["jti"]))


def test_validate_auth_settings_rejects_short_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_service_module, "SECRET_KEY", "short-key")

    with pytest.raises(ValueError):
        auth_service_module.validate_auth_settings()


def test_validate_auth_settings_accepts_long_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_service_module, "SECRET_KEY", "x" * 32)

    auth_service_module.validate_auth_settings()
