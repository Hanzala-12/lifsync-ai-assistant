import logging
import asyncio
import os
from datetime import datetime, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select, update
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.models.reminder import Reminder, ReminderChannel
from app.models.extracted_item import ExtractedItem
from app.services.push_service import PushService
from app.services.report_service import generate_previous_month_reports_job
from app.services import utility_service

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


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
            .where(Reminder.sent == False)
            .where(Reminder.remind_at <= now)
        )
        result = await session.execute(stmt)
        due_reminders = result.scalars().all()

        for reminder in due_reminders:
            try:
                logger.info(f"Processing reminder {reminder.id} for user {reminder.user_id}")
                
                if reminder.channel == ReminderChannel.email:
                    # In a real app we would send an email here using SMTP
                    logger.info(f"Sending Email to {reminder.user.email} for {reminder.extracted_item.title}")
                elif reminder.channel == ReminderChannel.in_app:
                    # For in-app we just let the frontend pull, but we keep sent=False
                    # Actually, if we mark it sent, the frontend won't see it as "unread_only=True".
                    # Let's keep in-app notifications "unread" until the user explicitly reads them.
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
                
                # We can mark 'email' reminders as sent
                if reminder.channel == ReminderChannel.email:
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
