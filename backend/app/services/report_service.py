import json
import logging
import os
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import httpx
from dotenv import load_dotenv
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.gemini import gemini_url
from app.database import AsyncSessionLocal
from app.models.extracted_item import ExtractedItem
from app.models.monthly_report import MonthlyReport
from app.models.user import User

logger = logging.getLogger(__name__)


class ReportService:
    @staticmethod
    def _month_range(month: int, year: int) -> tuple[datetime, datetime]:
        start = datetime(year, month, 1, tzinfo=timezone.utc)
        if month == 12:
            end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
        else:
            end = datetime(year, month + 1, 1, tzinfo=timezone.utc)
        return start, end

    @staticmethod
    def _load_env() -> None:
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

    @staticmethod
    async def _generate_ai_summary(summary_payload: dict) -> str:
        try:
            return await ReportService._request_ai_summary(summary_payload)
        except httpx.HTTPError as exc:
            logger.warning("AI summary unavailable: %s", type(exc).__name__)
            return "No AI summary available for this month."

    @staticmethod
    async def _request_ai_summary(summary_payload: dict) -> str:
        ReportService._load_env()
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()

        prompt = (
            "Generate a concise 3-sentence monthly life-admin spending summary based on this JSON. "
            "Highlight key spend categories, notable entities, and urgency/resolution trend.\n\n"
            f"{json.dumps(summary_payload)}"
        )

        async with httpx.AsyncClient() as client:
            if gemini_key and not gemini_key.startswith("your-gemini-"):
                url = gemini_url()
                payload = {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.2},
                }
                response = await client.post(url=url, json=payload, headers={"x-goog-api-key": gemini_key}, timeout=60.0)
                response.raise_for_status()
                data = response.json()
                parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                if parts and parts[0].get("text"):
                    return str(parts[0]["text"]).strip()

            if openrouter_key and not openrouter_key.startswith("your-openrouter-"):
                model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini").strip()
                headers = {
                    "Authorization": f"Bearer {openrouter_key}",
                    "Content-Type": "application/json",
                    "X-Title": "LifeSync",
                }
                payload = {
                    "model": model,
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a concise reporting assistant. Respond in exactly 3 sentences.",
                        },
                        {"role": "user", "content": prompt},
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
                if choices and (choices[0].get("message") or {}).get("content"):
                    return str(choices[0]["message"]["content"]).strip()

        return "No AI summary available for this month."

    @staticmethod
    async def generate_monthly_report(db: AsyncSession, user_id, month: int, year: int) -> MonthlyReport:
        start, end = ReportService._month_range(month, year)
        result = await db.execute(
            select(ExtractedItem).where(
                and_(
                    ExtractedItem.user_id == user_id,
                    ExtractedItem.deleted_at.is_(None),
                    ExtractedItem.created_at >= start,
                    ExtractedItem.created_at < end,
                    ExtractedItem.amount.is_not(None),
                )
            )
        )
        items = result.scalars().all()

        total_amount = sum((Decimal(str(item.amount)) for item in items), Decimal("0"))
        count_by_type = Counter(item.item_type.value for item in items)
        spending_by_type: dict[str, float] = defaultdict(float)
        entity_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
        entity_counts: Counter[str] = Counter()

        overdue_count = 0
        resolved_count = 0
        unresolved_count = 0

        for item in items:
            amount_val = Decimal(str(item.amount)) if item.amount is not None else Decimal("0")
            spending_by_type[item.item_type.value] += float(amount_val)
            entity = item.entity_name or "Unknown"
            entity_totals[entity] += amount_val
            entity_counts[entity] += 1

            if item.final_urgency == "overdue":
                overdue_count += 1
            if item.is_resolved:
                resolved_count += 1
            else:
                unresolved_count += 1

        top_entities = [
            {
                "entity_name": entity,
                "total_amount": float(total),
                "count": entity_counts[entity],
            }
            for entity, total in sorted(entity_totals.items(), key=lambda x: x[1], reverse=True)[:5]
        ]

        report_data = {
            "count_by_type": dict(count_by_type),
            "spending_by_type": dict(spending_by_type),
            "top_entities": top_entities,
            "overdue_count": overdue_count,
            "resolved_count": resolved_count,
            "unresolved_count": unresolved_count,
        }

        summary_payload = {
            "month": month,
            "year": year,
            "total_amount": float(total_amount),
            **report_data,
        }
        ai_summary = await ReportService._generate_ai_summary(summary_payload)

        existing_result = await db.execute(
            select(MonthlyReport).where(
                MonthlyReport.user_id == user_id,
                MonthlyReport.month == month,
                MonthlyReport.year == year,
            )
        )
        report = existing_result.scalar_one_or_none()
        now = datetime.now(timezone.utc)

        if report is None:
            report = MonthlyReport(
                user_id=user_id,
                month=month,
                year=year,
                total_amount=total_amount,
                report_data=report_data,
                ai_summary=ai_summary,
                generated_at=now,
            )
            db.add(report)
        else:
            report.total_amount = total_amount
            report.report_data = report_data
            report.ai_summary = ai_summary
            report.generated_at = now

        await db.commit()
        await db.refresh(report)
        return report

    @staticmethod
    async def get_or_generate_monthly_report(db: AsyncSession, user_id, month: int, year: int) -> MonthlyReport:
        result = await db.execute(
            select(MonthlyReport).where(
                MonthlyReport.user_id == user_id,
                MonthlyReport.month == month,
                MonthlyReport.year == year,
            )
        )
        report = result.scalar_one_or_none()
        if report:
            return report
        return await ReportService.generate_monthly_report(db, user_id, month, year)


async def generate_previous_month_reports_job() -> None:
    now = datetime.now(timezone.utc)
    if now.month == 1:
        target_month = 12
        target_year = now.year - 1
    else:
        target_month = now.month - 1
        target_year = now.year

    from app.services.notification_service import (
        NotificationChannel,
        NotificationType,
        send_notification,
    )
    async with AsyncSessionLocal() as session:
        result = await session.execute(select(User))
        users = result.scalars().all()
        for user in users:
            try:
                # Idempotency guard: skip if already exists
                existing = await session.execute(
                    select(MonthlyReport).where(
                        MonthlyReport.user_id == user.id,
                        MonthlyReport.month == target_month,
                        MonthlyReport.year == target_year,
                    )
                )
                if existing.scalar_one_or_none():
                    continue

                report = await ReportService.generate_monthly_report(session, user.id, target_month, target_year)

                channels = [NotificationChannel.email]
                if getattr(user, 'whatsapp_notifications_enabled', False):
                    channels.append(NotificationChannel.whatsapp)
                
                await send_notification(
                    db=session,
                    user_id=user.id,
                    title=f"LifeSync Monthly AI Summary ({target_month:02d}/{target_year})",
                    body=report.ai_summary,
                    notification_type=NotificationType.system,
                    channels=channels
                )
            except Exception as e:
                logger.error(f"Failed generating monthly report for user {user.id}: {e}")
