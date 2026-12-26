from datetime import datetime, timedelta, timezone

import app.routers.gmail as gmail_router


def test_issue_and_consume_oauth_nonce_once() -> None:
    gmail_router._oauth_state_store.clear()

    nonce = gmail_router._issue_oauth_nonce()

    assert gmail_router._consume_oauth_nonce(nonce) is True
    assert gmail_router._consume_oauth_nonce(nonce) is False


def test_consume_expired_oauth_nonce() -> None:
    gmail_router._oauth_state_store.clear()
    nonce = "expired-nonce"
    gmail_router._oauth_state_store[nonce] = datetime.now(timezone.utc) - timedelta(seconds=1)

    assert gmail_router._consume_oauth_nonce(nonce) is False


def test_oauth_state_encode_decode_round_trip() -> None:
    state = gmail_router._encode_state(
        user_id="user-123",
        frontend_origin="http://localhost:5173",
        nonce="nonce-123",
    )

    user_id, frontend, nonce = gmail_router._decode_state(state)

    assert user_id == "user-123"
    assert frontend == "http://localhost:5173"
    assert nonce == "nonce-123"


def test_decode_state_backward_compat_plain_value() -> None:
    user_id, frontend, nonce = gmail_router._decode_state("plain-state-value")

    assert user_id == "plain-state-value"
    assert frontend is None
    assert nonce is None


def test_redirect_keeps_pages_path_and_skips_android_origin(monkeypatch) -> None:
    monkeypatch.setenv("FRONTEND_URL", "https://someone.github.io/app")
    resolve = gmail_router._resolve_frontend_url

    assert resolve("https://someone.github.io") == "https://someone.github.io/app"
    assert resolve("https://localhost") == "https://someone.github.io/app"
    assert resolve("https://evil.example") == "https://someone.github.io/app"
    assert resolve("http://localhost:5173") == "http://localhost:5173"
