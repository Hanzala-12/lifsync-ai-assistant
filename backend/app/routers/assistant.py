import json
import logging
import os
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from typing import Literal

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.gemini import gemini_model, gemini_url
from app.core.rate_limit import limiter
from app.core.ai_quota import enforce_ai_quota
from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.user import User
from app.services.auth_service import AuthService
from app.services.reminder_service import scheduler

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_CHAT_REQUESTS_PER_HOUR = 20
RATE_LIMIT_RESET_JOB_ID = "assistant_chat_rate_limit_reset"
_chat_counts: dict[str, int] = defaultdict(int)


class AssistantHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_history: list[AssistantHistoryMessage] = Field(default_factory=list)


class AssistantChatResponse(BaseModel):
    reply: str


def reset_chat_rate_limits() -> None:
    _chat_counts.clear()
    logger.info("Assistant chat rate limit counters reset")


def setup_chat_rate_limiter() -> None:
    scheduler.add_job(
        reset_chat_rate_limits,
        "interval",
        hours=1,
        id=RATE_LIMIT_RESET_JOB_ID,
        replace_existing=True,
    )


setup_chat_rate_limiter()


def _json_amount(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)


def _extract_reply_text(response_data: dict) -> str:
    candidates = response_data.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no candidates")

    parts = (candidates[0].get("content") or {}).get("parts") or []
    if not parts:
        raise ValueError("Gemini returned empty response parts")

    text = parts[0].get("text")
    if not text:
        raise ValueError("Gemini returned empty text")

    return text.strip()


def _extract_openrouter_reply(response_data: dict) -> str:
    choices = response_data.get("choices") or []
    if not choices:
        raise ValueError("OpenRouter returned no choices")

    message = choices[0].get("message") or {}
    content = message.get("content")
    if not content:
        raise ValueError("OpenRouter returned empty content")

    return str(content).strip()


@router.post("/chat", response_model=AssistantChatResponse, dependencies=[Depends(enforce_ai_quota)])
@limiter.limit("20/hour")
async def chat_with_assistant(
    request: Request,
    payload: AssistantChatRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    user_key = str(user.id)
    if _chat_counts[user_key] >= MAX_CHAT_REQUESTS_PER_HOUR:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="You've reached the chat limit. Try again in an hour.",
        )
    _chat_counts[user_key] += 1

    stmt = (
        select(ExtractedItem)
        .where(
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
            ExtractedItem.is_resolved.is_(False),
        )
        .order_by(ExtractedItem.due_date.asc().nulls_last(), ExtractedItem.created_at.desc())
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    items_summary = [
        {
            "title": item.title,
            "item_type": item.item_type.value,
            "due_date": item.due_date.isoformat() if item.due_date else None,
            "amount": _json_amount(item.amount),
            "entity_name": item.entity_name,
            "final_urgency": item.final_urgency,
            "priority_reason": item.priority_reason,
        }
        for item in items
    ]
    items_json = json.dumps(items_summary, separators=(",", ":"), ensure_ascii=False)

    system_prompt = (
        "You are LifeSync, a personal life admin assistant. The user's current unresolved items are provided below as JSON. "
        "Answer the user's question based ONLY on this data. Be concise, friendly, and specific - mention real item names, amounts, and dates. "
        "If the answer is not in the data, say so honestly. Never make up items or amounts.\n\n"
        "USER'S ITEMS:\n"
        f"{items_json}"
    )

    contents = []
    for message in payload.conversation_history[-20:]:
        gemini_role = "model" if message.role == "assistant" else "user"
        contents.append({"role": gemini_role, "parts": [{"text": message.content}]})
    contents.append({"role": "user", "parts": [{"text": payload.message}]})

    env_path = Path(__file__).resolve().parents[2] / ".env"
    load_dotenv(dotenv_path=env_path, override=True)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()

    use_gemini = bool(gemini_key and not gemini_key.startswith("your-gemini-"))
    use_openrouter = bool(openrouter_key and not openrouter_key.startswith("your-openrouter-"))
    if not use_gemini and not use_openrouter:
        raise HTTPException(status_code=500, detail="AI provider is not configured")

    try:
        async with httpx.AsyncClient() as client:
            if use_gemini:
                url = gemini_url()
                payload = {
                    "system_instruction": {
                        "parts": [{"text": system_prompt}],
                    },
                    "contents": contents,
                    "generationConfig": {
                        "temperature": 0.2,
                    },
                }
                response = await client.post(url=url, json=payload, headers={"x-goog-api-key": gemini_key}, timeout=60.0)
                response.raise_for_status()
                reply_text = _extract_reply_text(response.json())
                return {"reply": reply_text}

            model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini").strip()
            referer = os.getenv("FRONTEND_URL", "http://localhost:5173").strip()
            headers = {
                "Authorization": f"Bearer {openrouter_key}",
                "Content-Type": "application/json",
                "X-Title": "LifeSync",
            }
            if referer:
                headers["HTTP-Referer"] = referer

            history_messages = []
            for message in payload.conversation_history[-20:]:
                history_messages.append(
                    {
                        "role": "assistant" if message.role == "assistant" else "user",
                        "content": message.content,
                    }
                )

            payload = {
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    *history_messages,
                    {"role": "user", "content": payload.message},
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
            reply_text = _extract_openrouter_reply(response.json())
            return {"reply": reply_text}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Assistant chat failed: {e}")
        raise HTTPException(status_code=500, detail="Failed to process assistant chat request")
