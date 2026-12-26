import asyncio
import base64
import json
import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from google.oauth2.credentials import Credentials
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ai_quota import enforce_ai_quota
from app.database import get_db
from app.models.document import DocumentSource
from app.models.user import User
from app.routers.documents import process_document_logic
from app.services.audit_service import enqueue_audit_event
from app.services.auth_service import AuthService
from app.services.gmail_service import GmailService

logger = logging.getLogger(__name__)
router = APIRouter()

# Replace in-memory store with Redis for multi-instance deployments.
_oauth_state_store: dict[str, datetime] = {}
_OAUTH_STATE_TTL_SECONDS = 300


def _resolve_frontend_url(frontend_origin: str | None) -> str:
    """Where to send the browser after OAuth. Only a local dev server overrides FRONTEND_URL.

    FRONTEND_URL keeps its path (GitHub Pages project sites need it), and the
    Android app's https://localhost origin is not reachable from a system browser.
    """
    fallback = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    try:
        parsed = urlparse((frontend_origin or "").strip())
        if parsed.scheme in {"http", "https"} and parsed.hostname in {"localhost", "127.0.0.1"} and parsed.port:
            return f"{parsed.scheme}://{parsed.netloc}"
    except ValueError:
        pass
    return fallback


def _prune_oauth_state_store() -> None:
    now = datetime.now(timezone.utc)
    expired = [nonce for nonce, expires_at in _oauth_state_store.items() if expires_at <= now]
    for nonce in expired:
        _oauth_state_store.pop(nonce, None)


def _issue_oauth_nonce() -> str:
    _prune_oauth_state_store()
    nonce = secrets.token_urlsafe(32)
    _oauth_state_store[nonce] = datetime.now(timezone.utc) + timedelta(seconds=_OAUTH_STATE_TTL_SECONDS)
    return nonce


def _consume_oauth_nonce(nonce: str) -> bool:
    _prune_oauth_state_store()
    expires_at = _oauth_state_store.pop(nonce, None)
    return bool(expires_at and expires_at > datetime.now(timezone.utc))


def _encode_state(user_id: str, frontend_origin: str | None, nonce: str) -> str:
    payload = {"uid": user_id, "frontend": _resolve_frontend_url(frontend_origin), "nonce": nonce}
    raw_payload = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw_payload).decode("utf-8")


def _decode_state(raw_state: str) -> tuple[str, str | None, str | None]:
    try:
        padded_state = raw_state + "=" * (-len(raw_state) % 4)
        decoded = base64.urlsafe_b64decode(padded_state.encode("utf-8")).decode("utf-8")
        payload = json.loads(decoded)
        uid = payload.get("uid")
        frontend = payload.get("frontend")
        nonce = payload.get("nonce")

        if isinstance(uid, str) and uid.strip():
            parsed_frontend = frontend if isinstance(frontend, str) else None
            parsed_nonce = nonce if isinstance(nonce, str) else None
            return uid.strip(), parsed_frontend, parsed_nonce
    except Exception:
        # Backward compatibility for older plain-UUID state values.
        pass

    return raw_state, None, None

@router.get("/auth-url")
def get_auth_url(request: Request, user: User = Depends(AuthService.get_current_user)):
    try:
        nonce = _issue_oauth_nonce()
        state = _encode_state(str(user.id), request.headers.get("origin"), nonce)
        url = GmailService.get_auth_url(state)
        return {"url": url}
    except Exception as e:
        logger.error(f"Error getting auth URL: {e}")
        raise HTTPException(status_code=400, detail="Gmail connection is not set up on this server yet.")


@router.get("/callback")
async def gmail_callback(
    request: Request,
    state: str = Query(..., description="User ID state passed back from Google"),
    code: str = Query(..., description="Auth code from Google"),
    scope: str | None = Query(None, description="Granted scope list from Google"),
    error: str | None = Query(None, description="OAuth error from Google"),
    error_description: str | None = Query(None, description="OAuth error description from Google"),
    db: AsyncSession = Depends(get_db)
):
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")

    try:
        if error:
            reason = error_description or error
            raise HTTPException(status_code=400, detail=f"Google OAuth error: {reason}")

        if not code or not state:
            raise HTTPException(status_code=400, detail="Missing required query params")

        user_id, frontend_origin, nonce = _decode_state(state)
        frontend_url = _resolve_frontend_url(frontend_origin)

        if not nonce or not _consume_oauth_nonce(nonce):
            raise HTTPException(status_code=400, detail="Invalid OAuth state")

        try:
            parsed_user_id = uuid.UUID(user_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid OAuth state") from exc

        result = await db.execute(select(User).where(User.id == parsed_user_id))
        user = result.scalar_one_or_none()
        
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        credentials = GmailService.exchange_code_with_scope(code, scope)
        if not credentials.token:
            raise HTTPException(status_code=400, detail="Google did not return an access token")

        user.gmail_access_token = credentials.token
        if credentials.refresh_token:
            user.gmail_refresh_token = credentials.refresh_token
        user.gmail_connected_at = datetime.now(timezone.utc)
        
        await db.commit()

        enqueue_audit_event(
            event="gmail.oauth.connected",
            user_id=user.id,
            ip_address=(request.client.host if request.client else None),
            metadata={"status": "success"},
        )

        return RedirectResponse(f"{frontend_url}/settings?gmail_connected=true")
        
    except Exception as e:
        logger.error(f"Gmail callback failed: {e}")
        detail = e.detail if isinstance(e, HTTPException) else str(e)
        encoded_detail = quote(str(detail), safe="")
        return RedirectResponse(f"{frontend_url}/settings?error=gmail_failed&error_detail={encoded_detail}")


@router.get("/status")
def get_status(user: User = Depends(AuthService.get_current_user)):
    return {
        "connected": bool(user.gmail_access_token or user.gmail_refresh_token),
        "connected_at": user.gmail_connected_at
    }


@router.post("/sync", dependencies=[Depends(enforce_ai_quota)])
async def sync_gmail(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user)
):
    if not user.gmail_access_token:
        raise HTTPException(status_code=400, detail="Gmail not connected")
        
    creds = Credentials(
        token=user.gmail_access_token,
        refresh_token=user.gmail_refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=os.getenv("GOOGLE_CLIENT_ID"),
        client_secret=os.getenv("GOOGLE_CLIENT_SECRET"),
    )
    
    # Run fetch in background thread to not block async event loop
    try:
        emails = await asyncio.to_thread(GmailService.fetch_recent_emails, creds)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
    # Update token if it refreshed
    if creds.token != user.gmail_access_token:
        user.gmail_access_token = creds.token
        await db.commit()

    processed_count = 0
    for email in emails:
        raw_text = email["raw_text"]
        title = email["subject"]
        if not title.strip():
            title = "Untitled Email"
            
        await process_document_logic(
            db=db,
            user=user,
            doc_title=title,
            raw_text=raw_text,
            source=DocumentSource.gmail,
            sender_email=str(email.get("from") or "").strip() or None,
        )
        processed_count += 1
        
    return {"message": "Sync complete", "emails_processed": processed_count}
