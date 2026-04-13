import asyncio
import base64
import logging
import os
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path

import httpx
import requests
from dotenv import load_dotenv
from fastapi import HTTPException
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.extracted_item import ExtractedItem
from app.models.sent_reply import SentReply, SentViaChannel
from app.models.user import User
from app.services.outlook_service import OutlookService

logger = logging.getLogger(__name__)


class ReplyService:
    @staticmethod
    def _load_env() -> None:
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

    @staticmethod
    def _item_prompt_details(item: ExtractedItem) -> str:
        amount_text = f"{item.currency} {item.amount}" if item.amount is not None else "N/A"
        due_text = item.due_date.isoformat() if item.due_date else "N/A"
        return (
            f"Title: {item.title}\n"
            f"Type: {item.item_type.value}\n"
            f"Entity: {item.entity_name or 'N/A'}\n"
            f"Due Date: {due_text}\n"
            f"Amount: {amount_text}\n"
            f"Urgency: {item.final_urgency}\n"
            f"Priority Reason: {item.priority_reason or 'N/A'}\n"
            f"Description: {item.description or 'N/A'}"
        )

    @staticmethod
    async def _generate_text(system_prompt: str, user_prompt: str) -> str:
        ReplyService._load_env()
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()

        use_gemini = bool(gemini_key and not gemini_key.startswith("your-gemini-"))
        use_openrouter = bool(openrouter_key and not openrouter_key.startswith("your-openrouter-"))
        if not use_gemini and not use_openrouter:
            raise HTTPException(status_code=500, detail="AI provider is not configured")

        async with httpx.AsyncClient() as client:
            if use_gemini:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={gemini_key}"
                payload = {
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.2},
                }
                response = await client.post(url=url, json=payload, timeout=60.0)
                response.raise_for_status()
                data = response.json()
                parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                if not parts or not parts[0].get("text"):
                    raise HTTPException(status_code=500, detail="Failed to generate draft")
                return str(parts[0]["text"]).strip()

            model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini").strip()
            referer = os.getenv("FRONTEND_URL", "http://localhost:5173").strip()
            headers = {
                "Authorization": f"Bearer {openrouter_key}",
                "Content-Type": "application/json",
                "X-Title": "LifeSync",
            }
            if referer:
                headers["HTTP-Referer"] = referer

            payload = {
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.2,
            }
            response = await client.post(
                url="https://openrouter.ai/api/v1/chat/completions",
                headers=headers,
                json=payload,
                timeout=60.0,
            )
            response.raise_for_status()
            data = response.json()
            choices = data.get("choices") or []
            if not choices or not (choices[0].get("message") or {}).get("content"):
                raise HTTPException(status_code=500, detail="Failed to generate draft")
            return str(choices[0]["message"]["content"]).strip()

    @staticmethod
    async def get_item_for_user(db: AsyncSession, item_id, user_id) -> ExtractedItem:
        result = await db.execute(
            select(ExtractedItem).where(
                ExtractedItem.id == item_id,
                ExtractedItem.user_id == user_id,
                ExtractedItem.deleted_at.is_(None),
            )
        )
        item = result.scalar_one_or_none()
        if not item:
            raise HTTPException(status_code=404, detail="Item not found")
        return item

    @staticmethod
    async def generate_draft(db: AsyncSession, item_id, user_id) -> dict[str, str]:
        item = await ReplyService.get_item_for_user(db, item_id, user_id)
        subject = f"Re: {item.title}"[:255]

        system_prompt = (
            "Write a professional, polite email reply related to the following item. "
            "The email should: acknowledge the item, state that the user is aware of it, and if it's a bill, "
            "confirm intent to pay or request an extension if needed. "
            "Keep it under 150 words. Return ONLY the email body text, no subject line, no greetings formatting."
        )
        user_prompt = ReplyService._item_prompt_details(item)
        body = await ReplyService._generate_text(system_prompt, user_prompt)

        return {
            "subject": subject,
            "body": body,
        }

    @staticmethod
    def _send_via_gmail(user: User, to_email: str, subject: str, body: str) -> str:
        creds = Credentials(
            token=user.gmail_access_token,
            refresh_token=user.gmail_refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=os.getenv("GOOGLE_CLIENT_ID", "").strip(),
            client_secret=os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
        )
        message = EmailMessage()
        message["To"] = to_email
        message["Subject"] = subject
        message.set_content(body)
        encoded = base64.urlsafe_b64encode(message.as_bytes()).decode("utf-8")

        service = build("gmail", "v1", credentials=creds)
        service.users().messages().send(userId="me", body={"raw": encoded}).execute()
        return creds.token

    @staticmethod
    def _send_via_outlook(user: User, to_email: str, subject: str, body: str) -> str:
        headers = {
            "Authorization": f"Bearer {user.outlook_access_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "message": {
                "subject": subject,
                "body": {"contentType": "Text", "content": body},
                "toRecipients": [{"emailAddress": {"address": to_email}}],
            },
            "saveToSentItems": "true",
        }

        response = requests.post(
            "https://graph.microsoft.com/v1.0/me/sendMail",
            headers=headers,
            json=payload,
            timeout=20,
        )
        if response.status_code in {401, 403} and user.outlook_refresh_token:
            refresh = OutlookService.refresh_access_token(user.outlook_refresh_token)
            user.outlook_access_token = refresh.get("access_token")
            user.outlook_refresh_token = refresh.get("refresh_token") or user.outlook_refresh_token
            headers["Authorization"] = f"Bearer {user.outlook_access_token}"
            response = requests.post(
                "https://graph.microsoft.com/v1.0/me/sendMail",
                headers=headers,
                json=payload,
                timeout=20,
            )

        if response.status_code >= 400:
            raise HTTPException(status_code=500, detail=f"Outlook send failed: {response.text}")

        return user.outlook_access_token

    @staticmethod
    async def send_reply(
        db: AsyncSession,
        item_id,
        user: User,
        to_email: str,
        subject: str,
        body: str,
        channel: str,
    ) -> SentReply:
        await ReplyService.get_item_for_user(db, item_id, user.id)

        if channel == SentViaChannel.gmail.value:
            if not user.gmail_access_token:
                raise HTTPException(status_code=400, detail="Gmail account is not connected")
            new_token = await asyncio.to_thread(ReplyService._send_via_gmail, user, to_email, subject, body)
            if new_token and new_token != user.gmail_access_token:
                user.gmail_access_token = new_token

        elif channel == SentViaChannel.outlook.value:
            if not user.outlook_access_token:
                raise HTTPException(status_code=400, detail="Outlook account is not connected")
            await asyncio.to_thread(ReplyService._send_via_outlook, user, to_email, subject, body)
        else:
            raise HTTPException(status_code=400, detail="Invalid send channel")

        now = datetime.now(timezone.utc)
        sent_reply = SentReply(
            user_id=user.id,
            extracted_item_id=item_id,
            to_email=to_email,
            subject=subject,
            body=body,
            sent_via=SentViaChannel(channel),
            sent_at=now,
            draft_shown_at=now,
        )
        db.add(sent_reply)
        await db.commit()
        await db.refresh(sent_reply)
        return sent_reply
