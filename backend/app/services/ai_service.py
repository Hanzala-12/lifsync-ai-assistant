import json
import logging
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException

logger = logging.getLogger(__name__)


class AIService:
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
            return parsed
        if isinstance(parsed, dict):
            items = parsed.get("items")
            if isinstance(items, list):
                return items
            return [parsed]
        raise ValueError("AI response must be a JSON array or object")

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
            "response_format": {"type": "json_object"},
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
            "You are a document parser. Extract all actionable items from the following text. "
            "Return ONLY a valid JSON array. Each item in the array must have these exact keys: "
            "title (string), item_type (one of: bill, deadline, appointment, renewal, subscription, other), "
            "due_date (ISO date string YYYY-MM-DD or null), amount (number or null), "
            "currency (3-letter code or null), entity_name (string or null), description (string, max 200 chars). "
            "Do not include any text outside the JSON array."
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
