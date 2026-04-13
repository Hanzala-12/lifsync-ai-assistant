from __future__ import annotations

import re
from collections import Counter
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user_ai_context import UserAIContext

_STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "from",
    "this",
    "that",
    "your",
    "bill",
    "date",
    "due",
    "amount",
    "item",
    "items",
}


def _normalize_text(value: str | None) -> str:
    return (value or "").strip().lower()


def _top_keys(counts: dict[str, int], limit: int = 6) -> list[str]:
    ranked = sorted(
        ((key, int(value)) for key, value in counts.items() if key),
        key=lambda entry: (-entry[1], entry[0]),
    )
    return [key for key, _ in ranked[:limit]]


def _extract_terms(value: str | None) -> list[str]:
    text = _normalize_text(value)
    if not text:
        return []

    terms: list[str] = []
    for token in re.findall(r"[a-z0-9]{3,}", text):
        if token in _STOP_WORDS:
            continue
        terms.append(token)
    return terms


async def update_user_context_from_items(db: AsyncSession, user_id: UUID, items: list[dict[str, Any]]) -> None:
    result = await db.execute(select(UserAIContext).where(UserAIContext.user_id == user_id))
    row = result.scalar_one_or_none()

    existing = row.context_json if row and isinstance(row.context_json, dict) else {}
    type_counts = Counter({key: int(value) for key, value in (existing.get("type_counts") or {}).items()})
    entity_counts = Counter({key: int(value) for key, value in (existing.get("entity_counts") or {}).items()})
    keyword_counts = Counter({key: int(value) for key, value in (existing.get("keyword_counts") or {}).items()})

    for item in items:
        item_type = _normalize_text(str(item.get("item_type") or ""))
        if item_type:
            type_counts[item_type] += 1

        entity_name = _normalize_text(str(item.get("entity_name") or ""))
        if entity_name:
            entity_counts[entity_name] += 1

        for term in _extract_terms(str(item.get("title") or "")):
            keyword_counts[term] += 1
        for term in _extract_terms(str(item.get("source_text") or "")):
            keyword_counts[term] += 1

    context_json = {
        "type_counts": dict(type_counts.most_common(30)),
        "entity_counts": dict(entity_counts.most_common(30)),
        "keyword_counts": dict(keyword_counts.most_common(50)),
    }

    if row is None:
        db.add(UserAIContext(user_id=user_id, context_json=context_json))
    else:
        row.context_json = context_json


async def build_user_context_prefix(db: AsyncSession, user_id: UUID | None) -> str:
    if user_id is None:
        return ""

    result = await db.execute(select(UserAIContext).where(UserAIContext.user_id == user_id))
    row = result.scalar_one_or_none()
    if row is None or not isinstance(row.context_json, dict):
        return ""

    context_json = row.context_json
    frequent_types = _top_keys(context_json.get("type_counts") or {}, limit=4)
    frequent_entities = _top_keys(context_json.get("entity_counts") or {}, limit=5)
    frequent_keywords = _top_keys(context_json.get("keyword_counts") or {}, limit=8)

    if not frequent_types and not frequent_entities and not frequent_keywords:
        return ""

    lines = [
        "User context memory (historical patterns; apply only when current evidence supports it):",
    ]
    if frequent_types:
        lines.append(f"- Frequent item types: {', '.join(frequent_types)}")
    if frequent_entities:
        lines.append(f"- Frequent entities: {', '.join(frequent_entities)}")
    if frequent_keywords:
        lines.append(f"- Repeated keywords: {', '.join(frequent_keywords)}")

    return "\n".join(lines)