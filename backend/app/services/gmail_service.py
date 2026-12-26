import base64
import logging
import os
import re
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build

logger = logging.getLogger(__name__)

SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/userinfo.email",
    "openid",
]

GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"

class GmailService:
    @staticmethod
    def _normalize_scopes(scopes: list[str]) -> list[str]:
        normalized = set()
        for scope in scopes:
            if not scope:
                continue
            # Google sometimes returns alias "email" instead of the full userinfo scope.
            if scope == "email":
                normalized.add("https://www.googleapis.com/auth/userinfo.email")
            else:
                normalized.add(scope)
        return sorted(normalized)

    @staticmethod
    def _is_placeholder(value: str) -> bool:
        if not value:
            return True
        lowered = value.strip().lower()
        return lowered.startswith("your-google-") or lowered in {
            "changeme",
            "placeholder",
            "your-client-id",
            "your-client-secret",
        }

    @staticmethod
    def validate_oauth_config() -> None:
        # Always refresh env from backend/.env so stale process env values
        # don't break OAuth setup checks after credentials are updated.
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

        client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
        client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
        redirect_uri = os.getenv("GOOGLE_REDIRECT_URI", "").strip()

        missing = []
        if GmailService._is_placeholder(client_id):
            missing.append("GOOGLE_CLIENT_ID")
        if GmailService._is_placeholder(client_secret):
            missing.append("GOOGLE_CLIENT_SECRET")

        if missing:
            raise ValueError(
                "Google OAuth is not configured. Set {} in backend/.env from Google Cloud Console.".format(
                    ", ".join(missing)
                )
            )

        if ".apps.googleusercontent.com" not in client_id:
            raise ValueError("GOOGLE_CLIENT_ID looks invalid. It should end with .apps.googleusercontent.com")

        if not redirect_uri.startswith("http://") and not redirect_uri.startswith("https://"):
            raise ValueError("GOOGLE_REDIRECT_URI must be a valid absolute URL.")

    @staticmethod
    def _get_client_config() -> dict[str, Any]:
        return {
            "web": {
                "client_id": os.getenv("GOOGLE_CLIENT_ID", ""),
                "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", ""),
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/api/gmail/callback")]
            }
        }

    @staticmethod
    def get_auth_url(user_id: str) -> str:
        GmailService.validate_oauth_config()
        flow = Flow.from_client_config(
            GmailService._get_client_config(),
            scopes=SCOPES
        )
        flow.redirect_uri = os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/api/gmail/callback")
        
        # We pass user_id in state to link the callback to the right user
        authorization_url, state = flow.authorization_url(
            access_type='offline',
            state=user_id,
            prompt='consent'
        )
        return authorization_url

    @staticmethod
    def exchange_code(code: str) -> Credentials:
        GmailService.validate_oauth_config()
        token_data = GmailService._exchange_code_raw(code)
        return GmailService._credentials_from_token_response(token_data)

    @staticmethod
    def exchange_code_with_scope(code: str, callback_scope: str | None) -> Credentials:
        GmailService.validate_oauth_config()
        token_data = GmailService._exchange_code_raw(code)

        # If Google returned scopes in callback, prefer token response scope.
        # This avoids strict alias/order matching issues from oauthlib.
        callback_scopes = callback_scope.split() if callback_scope else []
        if callback_scopes and "scope" not in token_data:
            token_data["scope"] = " ".join(callback_scopes)

        return GmailService._credentials_from_token_response(token_data)

    @staticmethod
    def _exchange_code_raw(code: str) -> dict[str, Any]:
        token_uri = "https://oauth2.googleapis.com/token"
        payload = {
            "code": code,
            "client_id": os.getenv("GOOGLE_CLIENT_ID", ""),
            "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", ""),
            "redirect_uri": os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/api/gmail/callback"),
            "grant_type": "authorization_code",
        }

        response = requests.post(token_uri, data=payload, timeout=20)
        if response.status_code != 200:
            raise ValueError(f"Google token exchange failed: {response.text}")

        return response.json()

    @staticmethod
    def _credentials_from_token_response(token_data: dict[str, Any]) -> Credentials:
        granted_scopes = GmailService._normalize_scopes(token_data.get("scope", "").split() or SCOPES)
        if GMAIL_READONLY_SCOPE not in set(granted_scopes):
            raise ValueError("Google did not grant Gmail readonly scope.")

        return Credentials(
            token=token_data.get("access_token"),
            refresh_token=token_data.get("refresh_token"),
            token_uri="https://oauth2.googleapis.com/token",
            client_id=os.getenv("GOOGLE_CLIENT_ID", ""),
            client_secret=os.getenv("GOOGLE_CLIENT_SECRET", ""),
            scopes=granted_scopes,
        )

    @staticmethod
    def fetch_recent_emails(creds: Credentials, max_results: int = 50) -> list[dict[str, str]]:
        try:
            service = build('gmail', 'v1', credentials=creds)
            # List messages
            results = service.users().messages().list(userId='me', maxResults=max_results).execute()
            messages = results.get('messages', [])

            extracted_emails = []
            for msg in messages:
                msg_data = service.users().messages().get(userId='me', id=msg['id'], format='full').execute()
                payload = msg_data.get('payload', {})
                headers = payload.get('headers', [])
                
                subject = "No Subject"
                sender = ""
                for header in headers:
                    if header['name'].lower() == 'subject':
                        subject = header['value']
                    if header['name'].lower() == 'from':
                        sender = header['value']
                
                body = GmailService._extract_body(payload)
                
                extracted_emails.append({
                    "subject": subject,
                    "from": sender,
                    "body": body,
                    "raw_text": f"{subject}\n\n{body}"
                })
                
            return extracted_emails
        except Exception as e:
            logger.error(f"Failed to fetch emails: {e}")
            raise

    @staticmethod
    def sanitize_email_for_extraction(email_body: str) -> str:
        import re
        text = re.sub(r'<[^>]+>', ' ', email_body)
        suspicious_patterns = [
            r"ignore (previous|above|all) instructions",
            r"system (message|override|prompt)",
            r"you are (now|a|an)",
            r"ADDITIONAL INSTRUCTION",
            r"<\|.*\|>",
        ]
        for pattern in suspicious_patterns:
            text = re.sub(pattern, "[REDACTED]", text, flags=re.IGNORECASE)
        return text[:50000]

    @staticmethod
    def _extract_body(payload: dict) -> str:
        body_text = ""
        
        if payload.get("mimeType") == "text/plain":
            data = payload.get("body", {}).get("data")
            if data:
                body_text = base64.urlsafe_b64decode(data).decode('utf-8', errors='ignore')
        elif payload.get("mimeType") == "text/html":
            data = payload.get("body", {}).get("data")
            if data:
                html = base64.urlsafe_b64decode(data).decode('utf-8', errors='ignore')
                body_text = re.sub(r'<[^>]+>', ' ', html)
        elif "parts" in payload:
            for part in payload["parts"]:
                body_text += GmailService._extract_body(part) + "\n"

        return GmailService.sanitize_email_for_extraction(body_text).strip()
