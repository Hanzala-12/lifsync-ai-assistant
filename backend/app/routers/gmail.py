import logging
from datetime import datetime, timezone
import os
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
import asyncio

from app.database import get_db
from app.models.document import DocumentSource
from app.models.user import User
from app.routers.documents import process_document_logic
from app.services.auth_service import AuthService
from app.services.gmail_service import GmailService

logger = logging.getLogger(__name__)
router = APIRouter()

@router.get("/auth-url")
def get_auth_url(user: User = Depends(AuthService.get_current_user)):
    try:
        url = GmailService.get_auth_url(str(user.id))
        return {"url": url}
    except Exception as e:
        logger.error(f"Error getting auth URL: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/callback")
async def gmail_callback(
    state: str = Query(..., description="User ID state passed back from Google"),
    code: str = Query(..., description="Auth code from Google"),
    scope: str | None = Query(None, description="Granted scope list from Google"),
    error: str | None = Query(None, description="OAuth error from Google"),
    error_description: str | None = Query(None, description="OAuth error description from Google"),
    db: AsyncSession = Depends(get_db)
):
    try:
        if error:
            reason = error_description or error
            raise HTTPException(status_code=400, detail=f"Google OAuth error: {reason}")

        if not code or not state:
            raise HTTPException(status_code=400, detail="Missing required query params")

        user_id = state
        result = await db.execute(select(User).where(User.id == user_id))
        user = result.scalar_one_or_none()
        
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        credentials = GmailService.exchange_code_with_scope(code, scope)

        user.gmail_access_token = credentials.token
        user.gmail_refresh_token = credentials.refresh_token
        user.gmail_connected_at = datetime.now(timezone.utc)
        
        await db.commit()
        
        frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
        return RedirectResponse(f"{frontend_url}/settings?gmail_connected=true")
        
    except Exception as e:
        logger.error(f"Gmail callback failed: {e}")
        frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
        detail = e.detail if isinstance(e, HTTPException) else str(e)
        encoded_detail = quote(str(detail), safe="")
        return RedirectResponse(f"{frontend_url}/settings?error=gmail_failed&error_detail={encoded_detail}")


@router.get("/status")
def get_status(user: User = Depends(AuthService.get_current_user)):
    return {
        "connected": user.gmail_access_token is not None,
        "connected_at": user.gmail_connected_at
    }


@router.post("/sync")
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
        )
        processed_count += 1
        
    return {"message": "Sync complete", "emails_processed": processed_count}
