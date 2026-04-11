import asyncio
import logging
import os
from datetime import datetime, timezone
from urllib.parse import quote

import requests
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.document import DocumentSource
from app.models.user import User
from app.routers.documents import process_document_logic
from app.services.auth_service import AuthService
from app.services.outlook_service import OutlookService

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get("/auth-url")
def get_auth_url(user: User = Depends(AuthService.get_current_user)):
    try:
        url = OutlookService.get_auth_url(str(user.id))
        return {"url": url}
    except Exception as e:
        logger.error(f"Error getting Outlook auth URL: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/callback")
async def outlook_callback(
    state: str = Query(..., description="User ID state passed back from Microsoft"),
    code: str = Query(..., description="Authorization code from Microsoft"),
    error: str | None = Query(None, description="OAuth error from Microsoft"),
    error_description: str | None = Query(None, description="OAuth error description"),
    db: AsyncSession = Depends(get_db),
):
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")

    try:
        if error:
            reason = error_description or error
            raise HTTPException(status_code=400, detail=f"Microsoft OAuth error: {reason}")

        result = await db.execute(select(User).where(User.id == state))
        user = result.scalar_one_or_none()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        token_data = OutlookService.handle_callback(code)
        user.outlook_access_token = token_data.get("access_token")
        user.outlook_refresh_token = token_data.get("refresh_token")
        user.outlook_connected_at = datetime.now(timezone.utc)
        await db.commit()

        return RedirectResponse(f"{frontend_url}/settings?outlook_connected=true")
    except Exception as e:
        logger.error(f"Outlook callback failed: {e}")
        detail = e.detail if isinstance(e, HTTPException) else str(e)
        encoded = quote(str(detail), safe="")
        return RedirectResponse(f"{frontend_url}/settings?error=outlook_failed&error_detail={encoded}")


@router.get("/status")
def get_status(user: User = Depends(AuthService.get_current_user)):
    return {
        "connected": user.outlook_access_token is not None,
        "connected_at": user.outlook_connected_at,
    }


@router.post("/sync")
async def sync_outlook(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    if not user.outlook_access_token:
        raise HTTPException(status_code=400, detail="Outlook not connected")

    access_token = user.outlook_access_token
    try:
        emails = await asyncio.to_thread(OutlookService.fetch_recent_emails, access_token, 50)
    except requests.HTTPError as e:
        status_code = e.response.status_code if e.response is not None else 500
        if status_code in {401, 403} and user.outlook_refresh_token:
            token_data = OutlookService.refresh_access_token(user.outlook_refresh_token)
            user.outlook_access_token = token_data.get("access_token")
            user.outlook_refresh_token = token_data.get("refresh_token") or user.outlook_refresh_token
            await db.commit()
            emails = await asyncio.to_thread(OutlookService.fetch_recent_emails, user.outlook_access_token, 50)
        else:
            raise HTTPException(status_code=500, detail=f"Outlook sync failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    processed_count = 0
    for email in emails:
        await process_document_logic(
            db=db,
            user=user,
            doc_title=(email.get("subject") or "Untitled Email").strip() or "Untitled Email",
            raw_text=email.get("raw_text") or "",
            source=DocumentSource.outlook,
        )
        processed_count += 1

    return {"message": "Sync complete", "emails_processed": processed_count}
