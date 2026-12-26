import logging
import os
import re
from calendar import monthrange
from datetime import datetime, timedelta, timezone
from typing import cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from apscheduler.jobstores.sqlalchemy import SQLAlchemyJobStore
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import delete, func, select
from sqlalchemy.orm import selectinload

from app.database import AsyncSessionLocal
from app.models.extracted_item import ExtractedItem
from app.models.ai_response_log import AIResponseLog
from app.models.audit_log import AuditLog
from app.models.job_run_log import JobRunLog
from app.models.notification import NotificationType
from app.models.reminder import Reminder, ReminderChannel, ReminderRecurrencePattern
from app.models.user import User
from app.services import medication_service, utility_service
from app.services.evaluation_service import run_extraction_accuracy_eval
from app.services.report_service import generate_previous_month_reports_job
from app.services.fuel_price_service import sync_latest_fuel_prices_job
from app.services.grocery_price_service import sync_latest_grocery_rates_job
from app.services.notification_service import NotificationChannel, send_notification
from app.services.report_service import generate_previous_month_reports_job

logger = logging.getLogger(__name__)


def _resolve_scheduler_timezone() -> ZoneInfo:
    timezone_name = os.getenv("TIMEZONE", "Asia/Karachi").strip() or "Asia/Karachi"
    try:
        return ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError:
        logger.warning("Invalid TIMEZONE '%s', defaulting to Asia/Karachi", timezone_name)
        return ZoneInfo("Asia/Karachi")


SCHEDULER_TIMEZONE = _resolve_scheduler_timezone()

def _scheduler_database_url() -> str:
    raw = os.getenv("DATABASE_URL", "postgresql+asyncpg://user:password@localhost:5432/lifesync")
    if raw.startswith("postgresql+asyncpg://"):
        return raw.replace("postgresql+asyncpg://", "postgresql://", 1)
    return raw

from apscheduler.events import EVENT_JOB_ERROR, EVENT_JOB_EXECUTED

async def job_listener(event):
    if event.exception:
        logger.error("Scheduled job failed: %s", event.job_id, exc_info=event.exception, extra={"job_id": event.job_id, "traceback": event.traceback})
        # Admin alert for job failures
        try:
            # Send notification to admin (assuming admin user exists, or send to all users)
            # For now, log as admin alert; in production, integrate with notification service
            logger.error("ADMIN ALERT: Scheduled job '%s' failed with exception: %s", event.job_id, str(event.exception))
            # TODO: Implement proper admin notification via email or in-app alert
        except Exception as alert_exc:
            logger.error("Failed to send admin alert: %s", alert_exc)
    else:
        logger.info("Scheduled job completed: %s", event.job_id)

def _build_scheduler() -> AsyncIOScheduler:
    job_defaults = {"misfire_grace_time": 3600}
    try:
        return AsyncIOScheduler(
            jobstores={"default": SQLAlchemyJobStore(url=_scheduler_database_url())},
            job_defaults=job_defaults,
            timezone=SCHEDULER_TIMEZONE,
        )
    except Exception as exc:
        raise RuntimeError(f"Failed to initialize SQLAlchemyJobStore: {exc}. Multi-worker deployment requires shared job storage.") from exc


scheduler = _build_scheduler()


def _utc_start_of_day() -> datetime:
    now = datetime.now(timezone.utc)
    return datetime(now.year, now.month, now.day, tzinfo=timezone.utc)


async def _job_already_succeeded_today(job_name: str) -> bool:
    async with AsyncSessionLocal() as db:
        stmt = (
            select(JobRunLog)
            .where(JobRunLog.job_name == job_name)
            .where(JobRunLog.status == "success")
            .where(JobRunLog.ran_at >= _utc_start_of_day())
            .limit(1)
        )
        result = await db.execute(stmt)
        return result.scalar_one_or_none() is not None


async def _record_job_run(job_name: str, status: str, started_at: datetime, error_message: str | None = None) -> None:
    duration_ms = int((datetime.now(timezone.utc) - started_at).total_seconds() * 1000)
    async with AsyncSessionLocal() as db:
        db.add(
            JobRunLog(
                job_name=job_name,
                status=status,
                error_message=(error_message[:1000] if error_message else None),
                duration_ms=duration_ms,
                ran_at=datetime.now(timezone.utc),
            )
        )
        await db.commit()


def effective_remind_at(reminder: Reminder) -> datetime:
    return cast("datetime", reminder.snoozed_until or reminder.remind_at)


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


def _extract_accuracy_from_log(log_text: str | None) -> float | None:
    if not log_text:
        return None

    match = re.search(r"accuracy=([0-9]*\.?[0-9]+)", log_text)
    if not match:
        return None

    try:
        return float(match.group(1))
    except ValueError:
        return None


def compute_next_occurrence(reminder: Reminder, reference_time: datetime | None = None) -> datetime | None:
    if not reminder.is_recurring or reminder.recurrence_pattern is None:
        return None

    now = reference_time or datetime.now(timezone.utc)
    next_run = effective_remind_at(reminder)
    while next_run <= now:
        next_run = _advance_datetime(next_run, reminder.recurrence_pattern, reminder.recurrence_interval)
    return next_run


async def run_daily_utility_check() -> None:
    job_name = "daily_utility_check"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Utility Daily Check] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None
    async with AsyncSessionLocal() as db:
        try:
            summary = await utility_service.run_daily_check(db)
            logger.info(f"[Utility Daily Check] {summary}")
        except Exception as e:
            status = "failure"
            error_message = str(e)
            logger.error(f"[Utility Daily Check] Failed: {e}")
    await _record_job_run(job_name, status, started_at, error_message)


async def run_monthly_cleanup_job() -> None:
    job_name = "monthly_cleanup"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Monthly Cleanup] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None
    cutoff_date = started_at - timedelta(days=90)
    async with AsyncSessionLocal() as db:
        try:
            # Cleanup ai_usage (assuming AIUsage model exists, but from report it's ai_response_log)
            ai_deleted = await db.execute(delete(AIResponseLog).where(AIResponseLog.created_at < cutoff_date))
            audit_deleted = await db.execute(delete(AuditLog).where(AuditLog.created_at < cutoff_date))
            job_deleted = await db.execute(delete(JobRunLog).where(JobRunLog.ran_at < cutoff_date))
            await db.commit()
            logger.info(f"[Monthly Cleanup] Deleted {ai_deleted.rowcount} AI logs, {audit_deleted.rowcount} audit logs, {job_deleted.rowcount} job logs older than {cutoff_date}")
        except Exception as e:
            status = "failure"
            error_message = str(e)
            logger.error(f"[Monthly Cleanup] Failed: {e}")
    await _record_job_run(job_name, status, started_at, error_message)


async def run_grocery_sync_job() -> None:
    job_name = "daily_grocery_price_sync"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Grocery Price Sync] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None
    try:
        await sync_latest_grocery_rates_job()
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error(f"[Grocery Price Sync] Failed: {exc}")
    await _record_job_run(job_name, status, started_at, error_message)


async def run_fuel_price_sync_job() -> None:
    job_name = "monthly_fuel_price_sync"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Fuel Price Sync] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None
    try:
        await sync_latest_fuel_prices_job()
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error("[Fuel Price Sync] Failed: %s", exc)
    await _record_job_run(job_name, status, started_at, error_message)


async def run_weekly_extraction_eval_job() -> None:
    job_name = "weekly_extraction_accuracy_eval"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Extraction Eval] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message: str | None = None

    try:
        async with AsyncSessionLocal() as db:
            previous_stmt = (
                select(JobRunLog)
                .where(JobRunLog.job_name == job_name, JobRunLog.status == "success")
                .order_by(JobRunLog.ran_at.desc())
                .limit(1)
            )
            previous_result = await db.execute(previous_stmt)
            previous = previous_result.scalar_one_or_none()
            previous_accuracy = _extract_accuracy_from_log(previous.error_message if previous else None)

            metrics = await run_extraction_accuracy_eval(db)
            current_accuracy = float(metrics.get("accuracy") or 0.0)
            sample_count = int(metrics.get("sample_count") or 0)
            expected_total = int(metrics.get("expected_total") or 0)
            matched_total = int(metrics.get("matched_total") or 0)
            failures = int(metrics.get("failures") or 0)

            error_message = (
                f"accuracy={current_accuracy:.4f}; samples={sample_count}; "
                f"expected={expected_total}; matched={matched_total}; failures={failures}"
            )

            if previous_accuracy is not None and (previous_accuracy - current_accuracy) > 0.05:
                drop = previous_accuracy - current_accuracy
                logger.error(
                    "[Extraction Eval] ALERT accuracy_drop previous=%.4f current=%.4f drop=%.4f",
                    previous_accuracy,
                    current_accuracy,
                    drop,
                )

                admin_email = os.getenv("ADMIN_EMAIL", "admin@lifesync.app").strip().lower()
                admin_result = await db.execute(select(User).where(func.lower(User.email) == admin_email))
                admin_user = admin_result.scalar_one_or_none()
                if admin_user:
                    await send_notification(
                        db=db,
                        user_id=admin_user.id,
                        title="Extraction accuracy alert",
                        body=(
                            "Weekly extraction accuracy dropped more than 5% compared to the previous run. "
                            "Review the AI pipeline and golden set immediately."
                        ),
                        notification_type=NotificationType.system,
                        channels=[NotificationChannel.in_app],
                        data={
                            "type": "extraction_accuracy_alert",
                            "previous_accuracy": previous_accuracy,
                            "current_accuracy": current_accuracy,
                            "drop": drop,
                        },
                    )

            await db.commit()
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error("[Extraction Eval] Failed: %s", exc)

    await _record_job_run(job_name, status, started_at, error_message)


async def cleanup_ai_response_logs() -> None:
    job_name = "weekly_ai_response_log_cleanup"
    if await _job_already_succeeded_today(job_name):
        logger.info("[AI Response Cleanup] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None

    try:
        cutoff = datetime.now(timezone.utc) - timedelta(days=30)
        async with AsyncSessionLocal() as db:
            result = await db.execute(delete(AIResponseLog).where(AIResponseLog.created_at < cutoff))
            await db.commit()
            deleted_count = result.rowcount or 0
            logger.info("[AI Response Cleanup] deleted %s records older than %s", deleted_count, cutoff.isoformat())
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error("[AI Response Cleanup] Failed: %s", exc)

    await _record_job_run(job_name, status, started_at, error_message)


async def send_medication_refill_reminders() -> None:
    job_name = "medication_refill_reminders"
    if await _job_already_succeeded_today(job_name):
        logger.info("[Medication Refill Reminder] skipped duplicate run for today")
        return

    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None

    try:
        async with AsyncSessionLocal() as db:
            due_rows = await medication_service.get_medications_due_for_reminder(db)
            for medication, fill, user in due_rows:
                cost_label = f"PKR {float(fill.cost_pkr):,.0f}" if fill.cost_pkr is not None else "not recorded"
                message = (
                    f"Your {medication.name} is due for refill on "
                    f"{fill.next_refill_date.strftime('%d %b %Y')}. "
                    f"Last fill cost: {cost_label}."
                )

                await send_notification(
                    db=db,
                    user_id=user.id,
                    title=f"Refill reminder: {medication.name}",
                    body=message,
                    notification_type=NotificationType.medication_refill,
                    channels=[NotificationChannel.in_app, NotificationChannel.web_push],
                    data={
                        "type": "medication_refill",
                        "medication_id": str(medication.id),
                        "medication_fill_id": str(fill.id),
                    },
                )

                fill.reminder_sent = True
                logger.info(
                    "medication_reminder_sent user_id=%s medication_id=%s next_refill_date=%s",
                    user.id,
                    medication.id,
                    fill.next_refill_date,
                )

            await db.commit()
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error("[Medication Refill Reminder] Failed: %s", exc)
    finally:
        await _record_job_run(job_name, status, started_at, error_message)

async def process_due_reminders() -> None:
    """Background task to find pending reminders and send notifications."""
    started_at = datetime.now(timezone.utc)
    status = "success"
    error_message = None

    now = datetime.now(timezone.utc)
    logger.info(f"Checking for due reminders at {now}")

    try:
        async with AsyncSessionLocal() as session:
            # Get pending reminders that are due
            stmt = (
                select(Reminder)
                .join(ExtractedItem, Reminder.extracted_item_id == ExtractedItem.id)
                .options(selectinload(Reminder.extracted_item), selectinload(Reminder.user))
                .where(Reminder.sent.is_(False))
                .where(func.coalesce(Reminder.snoozed_until, Reminder.remind_at) <= now)
                .where(ExtractedItem.deleted_at.is_(None))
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

                    await send_notification(
                        db=session,
                        user_id=reminder.user_id,
                        title="LifeSync Reminder",
                        body=f"{reminder.extracted_item.title} is due soon.",
                        notification_type=NotificationType.reminder,
                        channels=[NotificationChannel.in_app, NotificationChannel.web_push],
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
    except Exception as exc:
        status = "failure"
        error_message = str(exc)
        logger.error(f"process_due_reminders failed: {exc}")
    finally:
        await _record_job_run("process_due_reminders", status, started_at, error_message)

def start_scheduler() -> None:
    scheduler.add_job(process_due_reminders, "interval", minutes=1, id="process_due_reminders", replace_existing=True)
    scheduler.add_job(
        generate_previous_month_reports_job,
        "cron",
        day=1,
        hour=8,
        minute=0,
        timezone=SCHEDULER_TIMEZONE,
        id="monthly_reports_job",
        replace_existing=True,
    )
    scheduler.add_job(
        func=run_daily_utility_check,
        trigger="cron",
        hour=int(os.getenv("UTILITY_DAILY_CHECK_HOUR", "7")),
        minute=0,
        timezone=SCHEDULER_TIMEZONE,
        id="daily_utility_check",
        replace_existing=True,
        misfire_grace_time=3600,
    )
    scheduler.add_job(
        func=send_medication_refill_reminders,
        trigger="cron",
        hour=int(os.getenv("UTILITY_DAILY_CHECK_HOUR", "7")),
        minute=5,
        timezone=SCHEDULER_TIMEZONE,
        id="medication_refill_reminders",
        replace_existing=True,
        misfire_grace_time=3600,
    )
    scheduler.add_job(run_grocery_sync_job, "cron", hour=10, minute=30, timezone=SCHEDULER_TIMEZONE, id="daily_grocery_price_sync", replace_existing=True, misfire_grace_time=3600)
    scheduler.add_job(
        run_fuel_price_sync_job,
        "cron",
        day="1,16",
        hour=0,
        minute=5,
        timezone=SCHEDULER_TIMEZONE,
        id="monthly_fuel_price_sync",
        replace_existing=True,
        misfire_grace_time=7200,
    )
    scheduler.add_job(
        run_fuel_price_sync_job,
        "date",
        run_date=datetime.now(SCHEDULER_TIMEZONE) + timedelta(seconds=30),
        id="startup_fuel_price_sync",
        replace_existing=True,
        misfire_grace_time=600,
    )
    scheduler.add_job(
        cleanup_ai_response_logs,
        "cron",
        day_of_week="sun",
        hour=2,
        minute=30,
        timezone=SCHEDULER_TIMEZONE,
        id="weekly_ai_response_log_cleanup",
        replace_existing=True,
        misfire_grace_time=3600,
    )
    scheduler.add_job(
        run_monthly_cleanup_job,
        "cron",
        day=1,
        hour=3,
        minute=0,
        timezone=SCHEDULER_TIMEZONE,
        id="monthly_cleanup",
        replace_existing=True,
        misfire_grace_time=3600,
    )
    scheduler.add_listener(job_listener, EVENT_JOB_ERROR | EVENT_JOB_EXECUTED)
    scheduler.start()
    logger.info("Reminder scheduler started")

def stop_scheduler() -> None:
    scheduler.shutdown()
    logger.info("Reminder scheduler stopped")
