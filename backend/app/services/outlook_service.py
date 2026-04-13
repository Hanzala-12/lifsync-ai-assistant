import html
import logging
import os
import re
from pathlib import Path
from typing import Any

import msal
import requests
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

SCOPES = ["Mail.Read", "User.Read", "offline_access"]


class OutlookService:
    @staticmethod
    def _is_placeholder(value: str) -> bool:
        if not value:
            return True
        lowered = value.strip().lower()
        return lowered.startswith("your-") or lowered in {"changeme", "placeholder"}

    @staticmethod
    def _load_env() -> None:
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

    @staticmethod
    def validate_oauth_config() -> None:
        OutlookService._load_env()

        client_id = os.getenv("MICROSOFT_CLIENT_ID", "").strip()
        client_secret = os.getenv("MICROSOFT_CLIENT_SECRET", "").strip()
        redirect_uri = os.getenv("MICROSOFT_REDIRECT_URI", "").strip()

        missing = []
        if OutlookService._is_placeholder(client_id):
            missing.append("MICROSOFT_CLIENT_ID")
        if OutlookService._is_placeholder(client_secret):
            missing.append("MICROSOFT_CLIENT_SECRET")
        if missing:
            raise ValueError(
                "Microsoft OAuth is not configured. Set {} in backend/.env.".format(
                    ", ".join(missing)
                )
            )

        if not redirect_uri.startswith("http://") and not redirect_uri.startswith("https://"):
            raise ValueError("MICROSOFT_REDIRECT_URI must be a valid absolute URL")

    @staticmethod
    def _client_app() -> msal.ConfidentialClientApplication:
        OutlookService.validate_oauth_config()
        return msal.ConfidentialClientApplication(
            client_id=os.getenv("MICROSOFT_CLIENT_ID", "").strip(),
            authority="https://login.microsoftonline.com/common",
            client_credential=os.getenv("MICROSOFT_CLIENT_SECRET", "").strip(),
        )

    @staticmethod
    def get_auth_url(user_id: str) -> str:
        app = OutlookService._client_app()
        return app.get_authorization_request_url(
            scopes=SCOPES,
            state=user_id,
            redirect_uri=os.getenv("MICROSOFT_REDIRECT_URI", "http://localhost:8000/api/outlook/callback"),
            prompt="select_account",
        )

    @staticmethod
    def handle_callback(code: str) -> dict[str, Any]:
        app = OutlookService._client_app()
        result = app.acquire_token_by_authorization_code(
            code,
            scopes=SCOPES,
            redirect_uri=os.getenv("MICROSOFT_REDIRECT_URI", "http://localhost:8000/api/outlook/callback"),
        )
        if "error" in result:
            raise ValueError(result.get("error_description") or result.get("error") or "Outlook token exchange failed")
        return result

    @staticmethod
    def refresh_access_token(refresh_token: str) -> dict[str, Any]:
        app = OutlookService._client_app()
        result = app.acquire_token_by_refresh_token(refresh_token, scopes=SCOPES)
        if "error" in result:
            raise ValueError(result.get("error_description") or result.get("error") or "Outlook token refresh failed")
        return result

    @staticmethod
    def _strip_html(content: str) -> str:
        text = re.sub(r"<[^>]+>", " ", content)
        text = html.unescape(text)
        text = re.sub(r"\s+", " ", text)
        return text.strip()

    @staticmethod
    def fetch_recent_emails(access_token: str, max_results: int = 50) -> list[dict[str, str]]:
        url = "https://graph.microsoft.com/v1.0/me/messages"
        params = {
            "$top": max_results,
            "$select": "subject,body,from,receivedDateTime",
            "$orderby": "receivedDateTime desc",
        }
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/json",
        }

        response = requests.get(url, headers=headers, params=params, timeout=20)
        if response.status_code >= 400:
            logger.error(f"Outlook fetch failed: {response.status_code} {response.text}")
            response.raise_for_status()

        data = response.json()
        messages = data.get("value", [])
        extracted = []
        for msg in messages:
            subject = (msg.get("subject") or "No Subject").strip() or "No Subject"
            body_obj = msg.get("body") or {}
            from_obj = msg.get("from") or {}
            email_obj = from_obj.get("emailAddress") if isinstance(from_obj, dict) else {}
            sender = ""
            if isinstance(email_obj, dict):
                sender = str(email_obj.get("address") or "").strip()
            content = body_obj.get("content") or ""
            content_type = str(body_obj.get("contentType") or "").lower()
            body_text = OutlookService._strip_html(content) if content_type == "html" else content.strip()

            extracted.append(
                {
                    "subject": subject,
                    "from": sender,
                    "body": body_text,
                    "raw_text": f"{subject}\n\n{body_text}",
                }
            )

        return extracted
