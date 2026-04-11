import logging
import asyncio
from datetime import datetime, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select, update
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.models.reminder import Reminder, ReminderChannel
from app.models.extracted_item import ExtractedItem

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()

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
                
                # We can mark 'email' reminders as sent
                if reminder.channel == ReminderChannel.email:
                    reminder.sent = True
                    reminder.sent_at = now
            except Exception as e:
                logger.error(f"Error processing reminder {reminder.id}: {e}")

        await session.commit()

def start_scheduler():
    scheduler.add_job(process_due_reminders, "interval", minutes=1)
    scheduler.start()
    logger.info("Reminder scheduler started")

def stop_scheduler():
    scheduler.shutdown()
    logger.info("Reminder scheduler stopped")
