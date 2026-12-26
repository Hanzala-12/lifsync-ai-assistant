"""End-to-end API tests. Need the PostgreSQL database in DATABASE_URL; skipped without it."""

import json
import os
import subprocess
import sys
import uuid

import httpx
import pytest

if not os.getenv("DATABASE_URL"):
    pytest.skip("DATABASE_URL is not set", allow_module_level=True)

os.environ.setdefault("UTILITY_SCRAPER_MODE", "mock")
os.environ.setdefault("GEMINI_API_KEY", "test")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.rate_limit import limiter  # noqa: E402
from app.main import app  # noqa: E402

PASSWORD = "Passw0rd!123"
ITEM = {
    "title": "IESCO electricity bill",
    "item_type": "bill",
    "due_date": "2099-01-10",
    "amount": 9600,
    "currency": "PKR",
    "entity_name": "IESCO",
    "description": "Monthly bill",
    "context_priority": "medium",
    "priority_reason": "due soon",
    "confidence": 0.95,
    "source_text": "Amount payable 9600",
}


@pytest.fixture(scope="module")
def client():
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    real_send = httpx.AsyncClient.send

    async def fake_send(self, request, *args, **kwargs):
        if request.url.host == "generativelanguage.googleapis.com":
            body = {"candidates": [{"content": {"parts": [{"text": json.dumps([ITEM])}]}}]}
            return httpx.Response(200, request=request, json=body)
        return await real_send(self, request, *args, **kwargs)

    patch = pytest.MonkeyPatch()
    patch.setattr(httpx.AsyncClient, "send", fake_send)
    patch.setattr(limiter, "enabled", False)
    with TestClient(app) as test_client:
        yield test_client
    patch.undo()


def sign_up(client: TestClient) -> dict[str, str]:
    email = f"{uuid.uuid4().hex[:12]}@example.com"
    account = {"email": email, "password": PASSWORD, "full_name": "Test"}
    assert client.post("/api/auth/register", json=account).status_code < 300
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    client.cookies.clear()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def add_document(client: TestClient, headers: dict[str, str], title: str = "bill") -> str:
    body = {"title": title, "raw_text": f"IESCO bill {title}. Amount payable 9600"}
    response = client.post("/api/documents/text", json=body, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["document_id"]


def test_token_login_and_logout(client):
    headers = sign_up(client)
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code < 300
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_vault_hides_and_restores_a_document(client):
    headers = sign_up(client)
    document_id = add_document(client, headers, "secret")
    token = client.post("/api/vault/setup", json={"pin": "123456"}, headers=headers).json()["vault_token"]
    unlocked = {**headers, "x-vault-token": token}

    move = f"/api/documents/{document_id}/vault"
    assert client.post(move, json={"vaulted": True}, headers=unlocked).status_code == 200
    assert client.get("/api/documents/", headers=headers).json()["items"] == []
    assert "IESCO" not in client.get("/api/items/", headers=headers).text
    assert "secret" not in client.get("/api/search/?q=secret", headers=headers).json().__str__().replace("'query': 'secret'", "")
    assert client.get(f"/api/documents/{document_id}", headers=headers).status_code == 403
    assert client.get("/api/documents/?vaulted=true", headers=headers).status_code == 403
    as_login = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/auth/me", headers=as_login).status_code == 401

    listed = client.get("/api/documents/?vaulted=true", headers=unlocked).json()["items"]
    assert "Amount payable 9600" in listed[0]["raw_text"]
    assert len(client.get(f"/api/documents/{document_id}", headers=unlocked).json()["items"]) == 1

    assert client.post(move, json={"vaulted": False}, headers=unlocked).status_code == 200
    assert len(client.get("/api/documents/", headers=headers).json()["items"]) == 1


def test_daily_ai_limit(client, monkeypatch):
    monkeypatch.setenv("AI_DAILY_LIMIT_PER_USER", "1")
    monkeypatch.setenv("AI_DAILY_LIMIT_TOTAL", "0")
    headers = sign_up(client)
    add_document(client, headers)
    body = {"title": "two", "raw_text": "Gas bill 100"}
    assert client.post("/api/documents/text", json=body, headers=headers).status_code == 429


def test_bill_matching_a_utility_account(client):
    headers = sign_up(client)
    account = client.post(
        "/api/utility/accounts",
        json={"category": "Electricity", "provider_id": "IESCO", "reference_number": "12141111234567", "nickname": "IESCO"},
        headers=headers,
    )
    assert account.status_code < 300, account.text
    add_document(client, headers, "first")
    add_document(client, headers, "second")
    history = client.get(f"/api/utility/accounts/{account.json()['id']}/history", headers=headers)
    assert history.status_code == 200
    assert client.get("/api/reminders/?upcoming=true", headers=headers).json()["items"]


def test_items_medication_and_reply(client):
    headers = sign_up(client)
    add_document(client, headers)
    item_id = client.get("/api/items/", headers=headers).json()["items"][0]["id"]
    assert client.patch(f"/api/items/{item_id}/confirm", headers=headers).status_code == 200
    assert client.post("/api/replies/draft", json={"extracted_item_id": item_id}, headers=headers).status_code == 200

    medication = client.post(
        "/api/medications",
        json={"name": "Test", "dosage": "1", "frequency": "once_daily", "quantity_per_fill": 30, "days_supply": 30, "last_fill_date": "2026-01-01"},
        headers=headers,
    )
    assert medication.status_code == 201, medication.text
    medication_id = medication.json()["id"]
    fill = {"medication_id": medication_id, "fill_date": "2026-02-01", "quantity": 30, "days_supply": 30}
    assert client.post(f"/api/medications/{medication_id}/fills", json=fill, headers=headers).status_code == 201


def test_read_only_screens(client):
    headers = sign_up(client)
    add_document(client, headers)
    for url in (
        "/api/dashboard/upcoming",
        "/api/items/",
        "/api/reminders/",
        "/api/fuel/vehicles",
        "/api/fuel/summary",
        "/api/fuel/efficiency",
        "/api/medications",
        "/api/utility/accounts",
        "/api/utility/analytics",
        "/api/vault/status",
    ):
        response = client.get(url, headers=headers)
        assert response.status_code == 200, f"{url}: {response.text}"
