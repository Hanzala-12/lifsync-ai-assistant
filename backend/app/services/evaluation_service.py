from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.extraction_golden_set import ExtractionGoldenSet
from app.services.ai_service import AIService
from app.services.nlp_service import NLPService

logger = logging.getLogger(__name__)


def _normalize_title(value: str | None) -> str:
    return " ".join((value or "").strip().lower().split())


def _extract_expected_titles(expected_items: list[dict[str, Any]]) -> set[str]:
    titles: set[str] = set()
    for item in expected_items:
        title = _normalize_title(str(item.get("title") or ""))
        if title:
            titles.add(title)
    return titles


def _extract_predicted_titles(predicted_items: list[dict[str, Any]]) -> set[str]:
    titles: set[str] = set()
    for item in predicted_items:
        title = _normalize_title(str(item.get("title") or ""))
        if title:
            titles.add(title)
    return titles


async def run_extraction_accuracy_eval(db: AsyncSession) -> dict[str, Any]:
    stmt = select(ExtractionGoldenSet).where(ExtractionGoldenSet.is_active.is_(True)).order_by(ExtractionGoldenSet.created_at.asc())
    result = await db.execute(stmt)
    rows = result.scalars().all()

    if not rows:
        metrics = {
            "sample_count": 0,
            "expected_total": 0,
            "matched_total": 0,
            "accuracy": 1.0,
            "status": "no_golden_set",
        }
        logger.info("extraction_eval_metrics %s", metrics)
        return metrics

    sample_count = 0
    expected_total = 0
    matched_total = 0
    failures = 0

    for row in rows:
        sample_count += 1
        expected_items = row.expected_items if isinstance(row.expected_items, list) else []
        expected_titles = _extract_expected_titles(expected_items)
        if not expected_titles:
            continue

        try:
            text = row.source_text or ""
            hints = NLPService.extract_hints(text)
            document_type = AIService.classify_document(text, hints)
            predicted = await AIService.extract_actionable_items(
                text=text,
                hints=hints,
                endpoint="eval.golden",
                document_type=document_type,
            )
            predicted_titles = _extract_predicted_titles(predicted)
            matched = len(expected_titles.intersection(predicted_titles))

            expected_total += len(expected_titles)
            matched_total += matched
        except Exception as exc:  # pragma: no cover - external provider/runtime variability
            failures += 1
            logger.warning("golden_eval_sample_failed sample_id=%s error=%s", row.id, exc)

    accuracy = float(matched_total / expected_total) if expected_total > 0 else 1.0
    metrics = {
        "sample_count": sample_count,
        "expected_total": expected_total,
        "matched_total": matched_total,
        "accuracy": round(accuracy, 4),
        "failures": failures,
        "status": "ok",
    }
    logger.info("extraction_eval_metrics %s", metrics)
    return metrics