import json
import logging
import os
from pathlib import Path
import re
from decimal import Decimal

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.extracted_item import ExtractedItem

logger = logging.getLogger(__name__)


class AIService:
    ITEM_TYPES = {"bill", "deadline", "appointment", "renewal", "subscription", "other"}
    PRIORITY_LEVELS = {"critical", "high", "medium", "low"}

    @staticmethod
    def _cleanup_json_text(content: str) -> str:
        cleaned = content.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:]
        if cleaned.startswith("```"):
            cleaned = cleaned[3:]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        return cleaned.strip()

    @staticmethod
    def _parse_items(content: str) -> list[dict]:
        parsed = json.loads(AIService._cleanup_json_text(content))
        if isinstance(parsed, list):
            return [AIService._normalize_item(item) for item in parsed if isinstance(item, dict)]
        if isinstance(parsed, dict):
            items = parsed.get("items")
            if isinstance(items, list):
                return [AIService._normalize_item(item) for item in items if isinstance(item, dict)]
            return [AIService._normalize_item(parsed)]
        raise ValueError("AI response must be a JSON array or object")

    @staticmethod
    def _truncate(value: str | None, max_len: int) -> str | None:
        if value is None:
            return None
        text = str(value).strip()
        if not text:
            return None
        return text[:max_len]

    @staticmethod
    def _normalize_item(item: dict) -> dict:
        item_type = str(item.get("item_type") or "other").strip().lower()
        if item_type not in AIService.ITEM_TYPES:
            item_type = "other"

        due_date = item.get("due_date")
        if due_date is not None:
            due_date = str(due_date).strip()
            if not re.match(r"^\d{4}-\d{2}-\d{2}$", due_date):
                due_date = None

        amount = item.get("amount")
        if amount is not None:
            try:
                amount = float(amount)
            except (TypeError, ValueError):
                amount = None

        currency = item.get("currency")
        if currency is not None:
            currency = str(currency).strip().upper()
            if len(currency) != 3:
                currency = None

        context_priority = str(item.get("context_priority") or "medium").strip().lower()
        if context_priority not in AIService.PRIORITY_LEVELS:
            context_priority = "medium"

        return {
            "title": AIService._truncate(item.get("title") or "Untitled Item", 255) or "Untitled Item",
            "item_type": item_type,
            "due_date": due_date,
            "amount": amount,
            "currency": currency,
            "entity_name": AIService._truncate(item.get("entity_name"), 255),
            "description": AIService._truncate(item.get("description"), 200),
            "context_priority": context_priority,
            "priority_reason": AIService._truncate(item.get("priority_reason"), 100),
        }

    @staticmethod
    async def _call_gemini(api_key: str, system_prompt: str, user_msg: str) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
        payload = {
            "contents": [
                {
                    "parts": [{"text": system_prompt + "\n\nTEXT:\n" + user_msg}]
                }
            ],
            "generationConfig": {"responseMimeType": "application/json"},
        }

        async with httpx.AsyncClient() as client:
            response = await client.post(url=url, json=payload, timeout=60.0)
            response.raise_for_status()
            data = response.json()
            return data["candidates"][0]["content"]["parts"][0]["text"]

    @staticmethod
    async def _call_openrouter(api_key: str, system_prompt: str, user_msg: str) -> str:
        model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini").strip()
        url = "https://openrouter.ai/api/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "X-Title": "LifeSync",
        }

        referer = os.getenv("FRONTEND_URL", "http://localhost:5173").strip()
        if referer:
            headers["HTTP-Referer"] = referer

        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"TEXT:\n{user_msg}"},
            ],
            "temperature": 0,
        }

        async with httpx.AsyncClient() as client:
            response = await client.post(url=url, headers=headers, json=payload, timeout=60.0)
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]

    @staticmethod
    async def extract_actionable_items(text: str, hints: dict) -> list[dict]:
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()

        system_prompt = (
            "You are a document parser and priority assessor. Extract all actionable items from the following text. "
            "Return ONLY a valid JSON array. Each item must have these exact keys:\n"
            "- title (string)\n"
            "- item_type (one of: bill, deadline, appointment, renewal, subscription, other)\n"
            "- due_date (ISO date string YYYY-MM-DD or null)\n"
            "- amount (number or null)\n"
            "- currency (3-letter code or null)\n"
            "- entity_name (string or null)\n"
            "- description (string, max 200 chars)\n"
            "- context_priority (one of: critical, high, medium, low) - assess this from the LANGUAGE and CONTENT of the document, not just the date. "
            "'FINAL NOTICE', 'OVERDUE', 'LEGAL ACTION', 'DISCONNECTION', 'LAST WARNING' = critical. "
            "Formal letters from banks/utilities with firm deadlines = high. "
            "Regular bills with standard due dates = medium. "
            "Newsletters, promotions, routine confirmations = low.\n"
            "- priority_reason (string, max 100 chars) - one sentence explaining why you assigned this priority level."
        )

        user_msg = f"{text}\n\nHints extracted via NLP context: {hints}"

        try:
            if openrouter_key and not openrouter_key.startswith("your-openrouter-"):
                content = await AIService._call_openrouter(openrouter_key, system_prompt, user_msg)
            elif gemini_key and not gemini_key.startswith("your-gemini-"):
                content = await AIService._call_gemini(gemini_key, system_prompt, user_msg)
            else:
                logger.error("No AI provider key configured (OPENROUTER_API_KEY or GEMINI_API_KEY).")
                raise HTTPException(
                    status_code=500,
                    detail="AI service misconfigured: set OPENROUTER_API_KEY or GEMINI_API_KEY in backend/.env",
                )

            return AIService._parse_items(content)
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"AI provider failure or parsing error: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to process document using AI: {e}")

    @staticmethod
    async def flag_duplicate_item(db: AsyncSession, new_item: ExtractedItem) -> None:
        # Duplicate detection requires these exact fields by design.
        if not new_item.entity_name or new_item.due_date is None or new_item.amount is None:
            return

        normalized_entity = new_item.entity_name.strip().lower()
        if not normalized_entity:
            return

        stmt = (
            select(ExtractedItem)
            .where(
                ExtractedItem.user_id == new_item.user_id,
                ExtractedItem.is_resolved.is_(False),
                ExtractedItem.id != new_item.id,
                ExtractedItem.item_type == new_item.item_type,
                ExtractedItem.due_date == new_item.due_date,
                ExtractedItem.amount.is_not(None),
                ExtractedItem.entity_name.is_not(None),
            )
            .order_by(ExtractedItem.created_at.asc())
        )
        result = await db.execute(stmt)
        candidates = result.scalars().all()

        new_amount = Decimal(str(new_item.amount))
        for candidate in candidates:
            candidate_entity = (candidate.entity_name or "").strip().lower()
            if candidate_entity != normalized_entity:
                continue

            candidate_amount = Decimal(str(candidate.amount))
            tolerance = max(abs(candidate_amount) * Decimal("0.05"), Decimal("0.01"))
            if abs(candidate_amount - new_amount) > tolerance:
                continue

            new_item.is_duplicate = True
            new_item.duplicate_of = candidate.duplicate_of or candidate.id
            return
