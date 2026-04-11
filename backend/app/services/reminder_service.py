import logging
import asyncio
import os
from calendar import monthrange
from datetime import datetime, timedelta, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.models.reminder import Reminder, ReminderChannel, ReminderRecurrencePattern
from app.models.extracted_item import ExtractedItem
from app.services.push_service import PushService
from app.services.report_service import generate_previous_month_reports_job
from app.services import utility_service

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


def effective_remind_at(reminder: Reminder) -> datetime:
    return reminder.snoozed_until or reminder.remind_at


def _advance_datetime(current: datetime, pattern: ReminderRecurrencePattern, interval: int) -> datetime:
    safe_interval = max(1, int(interval or 1))

    if pattern == ReminderRecurrencePattern.daily:
        return current + timedelta(days=safe_interval)

    if pattern == ReminderRecurrencePattern.weekly:
        return current + timedelta(weeks=safe_interval)

    month_offset = (current.month - 1) + safe_interval
    year = current.year + (month_offset // 12)
    month = (month_offset % 12) + 1
    day = min(current.day, monthrange(year, month)[1])
    return current.replace(year=year, month=month, day=day)


def compute_next_occurrence(reminder: Reminder, reference_time: datetime | None = None) -> datetime | None:
    if not reminder.is_recurring or reminder.recurrence_pattern is None:
        return None

    now = reference_time or datetime.now(timezone.utc)
    next_run = effective_remind_at(reminder)
    while next_run <= now:
        next_run = _advance_datetime(next_run, reminder.recurrence_pattern, reminder.recurrence_interval)
    return next_run


async def run_daily_utility_check():
    async with AsyncSessionLocal() as db:
        try:
            summary = await utility_service.run_daily_check(db)
            logger.info(f"[Utility Daily Check] {summary}")
        except Exception as e:
            logger.error(f"[Utility Daily Check] Failed: {e}")

async def process_due_reminders():
    """Background task to find pending reminders and send notifications."""
    now = datetime.now(timezone.utc)
    logger.info(f"Checking for due reminders at {now}")

    async with AsyncSessionLocal() as session:
        # Get pending reminders that are due
        stmt = (
            select(Reminder)
            .options(selectinload(Reminder.extracted_item), selectinload(Reminder.user))
            .where(Reminder.sent.is_(False))
            .where(func.coalesce(Reminder.snoozed_until, Reminder.remind_at) <= now)
        )
        result = await session.execute(stmt)
        due_reminders = result.scalars().all()

        for reminder in due_reminders:
            try:
                effective_at = effective_remind_at(reminder)
                if reminder.last_notified_at and reminder.last_notified_at >= effective_at:
                    continue

                logger.info(f"Processing reminder {reminder.id} for user {reminder.user_id}")
                
                if reminder.channel == ReminderChannel.email:
                    # In a real app we would send an email here using SMTP
                    logger.info(f"Sending Email to {reminder.user.email} for {reminder.extracted_item.title}")
                elif reminder.channel == ReminderChannel.in_app:
                    # In-app reminders stay unread until the user marks them read.
                    pass

                await PushService.send_user_notification(
                    db=session,
                    user_id=reminder.user_id,
                    title="LifeSync Reminder",
                    body=f"{reminder.extracted_item.title} is due soon.",
                    data={
                        "reminder_id": str(reminder.id),
                        "item_id": str(reminder.extracted_item_id),
                    },
                )

                reminder.last_notified_at = now
                
                if reminder.channel == ReminderChannel.email:
                    if reminder.is_recurring and reminder.recurrence_pattern is not None:
                        next_occurrence = compute_next_occurrence(reminder, now)
                        if next_occurrence is not None:
                            reminder.remind_at = next_occurrence
                        reminder.snoozed_until = None
                        reminder.sent = False
                        reminder.sent_at = None
                        reminder.last_notified_at = None
                    else:
                        reminder.sent = True
                        reminder.sent_at = now
            except Exception as e:
                logger.error(f"Error processing reminder {reminder.id}: {e}")

        await session.commit()

def start_scheduler():
    scheduler.add_job(process_due_reminders, "interval", minutes=1)
    scheduler.add_job(
        generate_previous_month_reports_job,
        "cron",
        day=1,
        hour=8,
        minute=0,
        id="monthly_reports_job",
        replace_existing=True,
    )
    scheduler.add_job(
        func=run_daily_utility_check,
        trigger="cron",
        hour=int(os.getenv("UTILITY_DAILY_CHECK_HOUR", "7")),
        minute=0,
        id="daily_utility_check",
        replace_existing=True,
        misfire_grace_time=3600,
    )
    scheduler.start()
    logger.info("Reminder scheduler started")

def stop_scheduler():
    scheduler.shutdown()
    logger.info("Reminder scheduler stopped")
