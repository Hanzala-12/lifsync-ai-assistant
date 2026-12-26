from __future__ import annotations

import asyncio
import csv
import io
import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models.document import Document, DocumentSource
from app.models.extracted_item import ExtractedItem, ItemType, UrgencyLevel
from app.models.notification import NotificationType
from app.models.reminder import Reminder, ReminderChannel
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.services.ai_service import AIService
from app.services.notification_service import NotificationChannel, send_notification
from app.services.scrapers import get_scraper
from app.services.scrapers.base import BillResult
from app.services.scrapers.taxonomy import ALL_PROVIDER_IDS, PROVIDER_TO_CATEGORY, UTILITY_TAXONOMY

logger = logging.getLogger(__name__)
PAKISTAN_TZ = ZoneInfo("Asia/Karachi")


ALLOWED_PROVIDER_BASE_URLS = [
    "https://bill.pitc.com.pk/",
    # Add other allowed provider base URLs here if needed
]


_PITC_PROVIDER_PATHS = {
    name: f"{name.lower()}bill"
    for name in ("IESCO", "LESCO", "FESCO", "GEPCO", "MEPCO", "PESCO", "HESCO", "SEPCO", "QESCO", "TESCO")
}


def _to_decimal(value: float | Decimal | None) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return None


def _provider_details(provider_id: str) -> dict[str, str]:
    for category_data in UTILITY_TAXONOMY.values():
        for provider in category_data["providers"]:
            if provider["id"] == provider_id:
                return provider
    return {"id": provider_id, "name": provider_id, "region": "Unknown"}


def _float_or_none(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)


def _raw_dict(raw_data: dict | None) -> dict:
    return raw_data if isinstance(raw_data, dict) else {}


def _extract_customer_name_from_raw(raw_data: dict | None) -> str | None:
    raw = _raw_dict(raw_data)
    for key in ("customer_name", "consumer_name", "subscriber_name", "account_name"):
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _extract_bill_source_url(raw_data: dict | None) -> str | None:
    raw = _raw_dict(raw_data)
    for key in ("bill_view_url", "final_url", "url"):
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _normalize_reference_for_url(reference_number: str) -> str:
    cleaned = re.sub(r"\D", "", reference_number or "")
    return cleaned or (reference_number or "").strip()


def resolve_bill_source_url(provider_id: str, reference_number: str, raw_data: dict | None) -> str | None:
    raw_url = _extract_bill_source_url(raw_data)
    if raw_url:
        return raw_url

    provider_key = (provider_id or "").upper().strip()
    pitc_path = _PITC_PROVIDER_PATHS.get(provider_key)
    if not pitc_path:
        return None

    normalized_ref = _normalize_reference_for_url(reference_number)
    if len(normalized_ref) < 8:
        return None

    constructed_url = f"https://bill.pitc.com.pk/{pitc_path}/general?refno={normalized_ref}"
    if not any(constructed_url.startswith(base) for base in ALLOWED_PROVIDER_BASE_URLS):
        logger.warning("Provider URL not in allowlist: %s", constructed_url)
        return None

    return constructed_url


def _is_mock_bill(bill: UtilityBill) -> bool:
    raw = bill.raw_data if isinstance(bill.raw_data, dict) else {}
    mode = str(raw.get("mode", "")).strip().lower()
    return mode == "mock"


def _is_mock_result(result: BillResult) -> bool:
    raw = result.raw_data if isinstance(result.raw_data, dict) else {}
    mode = str(raw.get("mode", "")).strip().lower()
    return mode == "mock"


async def _send_new_bill_push_notification(db: AsyncSession, account: UtilityAccount, bill: UtilityBill) -> None:
    amount = _float_or_none(bill.payable_amount)
    amount_label = f"PKR {amount:,.0f}" if amount is not None else "Amount available in app"
    due_label = bill.due_date.isoformat() if bill.due_date else "No due date"
    customer_name = _extract_customer_name_from_raw(bill.raw_data)

    body = f"{account.provider_id} {bill.billing_month} bill is available ({amount_label}). Due: {due_label}."
    if customer_name:
        body = f"{customer_name}: {body}"

    try:
        await send_notification(
            db=db,
            user_id=account.user_id,
            title="New utility bill arrived",
            body=body,
            notification_type=NotificationType.utility_new_bill,
            channels=[NotificationChannel.in_app, NotificationChannel.web_push],
            data={
                "type": "utility_new_bill",
                "account_id": str(account.id),
                "bill_id": str(bill.id),
                "provider": account.provider_id,
                "billing_month_key": bill.billing_month_key,
            },
        )
    except Exception as exc:  # pragma: no cover - notifications should not block bill ingestion
        logger.warning("Failed to send new bill push notification for bill %s: %s", bill.id, exc)


async def _generate_bill_anomaly_explanation(
    db: AsyncSession,
    account: UtilityAccount,
    bill: UtilityBill,
    *,
    current_amount: Decimal | None,
    current_units: int | None,
) -> str | None:
    if current_amount is None:
        bill.anomaly_explanation = None
        return None

    history_stmt = (
        select(UtilityBill)
        .where(
            UtilityBill.utility_account_id == account.id,
            UtilityBill.id != bill.id,
            UtilityBill.payable_amount.is_not(None),
        )
        .order_by(UtilityBill.billing_month_key.desc(), UtilityBill.fetched_at.desc())
        .limit(6)
    )
    history_result = await db.execute(history_stmt)
    history = [row for row in history_result.scalars().all() if not _is_mock_bill(row)]
    recent_history = history[:3]
    if len(recent_history) < 2:
        bill.anomaly_explanation = None
        return None

    average_amount = sum((entry.payable_amount or Decimal("0")) for entry in recent_history) / Decimal(len(recent_history))
    average_units_candidates = [entry.units_consumed for entry in recent_history if entry.units_consumed is not None]
    average_units = (
        sum(average_units_candidates) / len(average_units_candidates)
        if average_units_candidates
        else None
    )

    amount_anomaly = average_amount > 0 and current_amount > (average_amount * Decimal("1.20"))
    units_anomaly = (
        average_units is not None
        and current_units is not None
        and average_units > 0
        and current_units > (average_units * 1.15)
    )

    if not amount_anomaly and not units_anomaly:
        bill.anomaly_explanation = None
        return None

    history_summary = [
        {
            "billing_month": entry.billing_month,
            "amount": float(entry.payable_amount or 0),
            "units": entry.units_consumed,
        }
        for entry in recent_history
    ]
    explanation = await AIService.explain_anomaly(
        {
            "domain": "utility_bill",
            "provider": account.provider_id,
            "billing_month": bill.billing_month,
            "current_amount": float(current_amount),
            "current_units": current_units,
            "recent_history": history_summary,
        }
    )
    bill.anomaly_explanation = explanation
    return explanation


def build_description(account: UtilityAccount, result: BillResult) -> str:
    parts = [f"Ref: {account.reference_number}"]
    if result.units_consumed:
        parts.append(f"Units: {result.units_consumed}")
    if result.after_due_amount:
        parts.append(f"After due: PKR {result.after_due_amount:,.0f}")
    if account.split_count > 1 and result.payable_amount:
        share = result.payable_amount / account.split_count
        parts.append(f"Your share ({account.split_count} way split): PKR {share:,.0f}")
    return " | ".join(parts)


async def add_utility_account(
    user_id: UUID,
    category: str,
    provider_id: str,
    reference_number: str,
    nickname: str | None,
    property_label: str | None,
    billing_cycle: str | None,
    budget_limit: float | None,
    split_count: int,
    db: AsyncSession,
):
    provider_id = provider_id.upper().strip()
    category = category.strip()
    reference_number = reference_number.strip()

    if provider_id not in ALL_PROVIDER_IDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider '{provider_id}'. See /api/utility/taxonomy for valid providers.",
        )

    expected_category = PROVIDER_TO_CATEGORY[provider_id]
    if category != expected_category:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{provider_id} belongs to '{expected_category}', not '{category}'. Please select the correct category.",
        )

    normalized_billing_cycle = (billing_cycle or "").strip().lower()
    if not normalized_billing_cycle:
        normalized_billing_cycle = "bimonthly" if provider_id == "IESCO" else "monthly"
    if normalized_billing_cycle not in {"monthly", "bimonthly", "quarterly"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="billing_cycle must be one of: monthly, bimonthly, quarterly.",
        )

    duplicate_stmt = select(UtilityAccount).where(
        UtilityAccount.user_id == user_id,
        UtilityAccount.provider_id == provider_id,
        UtilityAccount.reference_number == reference_number,
        UtilityAccount.deleted_at.is_(None),
    )
    duplicate_result = await db.execute(duplicate_stmt)
    duplicate = duplicate_result.scalar_one_or_none()
    if duplicate:
        if duplicate.deleted_at is not None:
            # Reuse a soft-deleted account row instead of creating a new one that
            # would violate the unique key constraint.
            duplicate.deleted_at = None
            duplicate.is_active = True
            duplicate.category = category
            duplicate.nickname = nickname
            duplicate.property_label = property_label
            duplicate.billing_cycle = normalized_billing_cycle
            duplicate.budget_limit = _to_decimal(budget_limit)
            duplicate.split_count = split_count

            fetch_result = await fetch_and_save_bill(duplicate, db)
            if not fetch_result.get("success"):
                error_text = fetch_result.get("error") or "Provider error"

                if error_text == "No bill found":
                    await db.commit()
                    await db.refresh(duplicate)
                    return {
                        "account": duplicate,
                        "bill": None,
                        "new_bill": False,
                        "no_bill_found": True,
                    }

                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=f"{provider_id} website is currently unavailable. Your account is saved and will sync tonight at 7 AM.",
                )

            await db.commit()
            await db.refresh(duplicate)
            return {
                "account": duplicate,
                "bill": fetch_result.get("bill"),
                "new_bill": fetch_result.get("new_bill", False),
            }

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You already track {provider_id} reference '{reference_number}'. Check your existing accounts.",
        )

    account = UtilityAccount(
        user_id=user_id,
        category=category,
        provider_id=provider_id,
        reference_number=reference_number,
        nickname=nickname,
        property_label=property_label,
        billing_cycle=normalized_billing_cycle,
        budget_limit=_to_decimal(budget_limit),
        split_count=split_count,
    )
    db.add(account)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        if "uq_utility_accounts_user_provider_ref" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"You already track {provider_id} reference '{reference_number}'. Check your existing accounts.",
            ) from exc
        raise

    fetch_result = await fetch_and_save_bill(account, db)
    if not fetch_result.get("success"):
        error_text = fetch_result.get("error") or "Provider error"

        if error_text == "No bill found":
            await db.commit()
            await db.refresh(account)
            return {
                "account": account,
                "bill": None,
                "new_bill": False,
                "no_bill_found": True,
            }

        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{provider_id} website is currently unavailable. Your account is saved and will sync tonight at 7 AM.",
        )

    await db.commit()
    await db.refresh(account)

    return {
        "account": account,
        "bill": fetch_result.get("bill"),
        "new_bill": fetch_result.get("new_bill", False),
    }


async def fetch_and_save_bill(account: UtilityAccount, db: AsyncSession) -> dict:
    try:
        scraper = get_scraper(account.provider_id)
    except ValueError as exc:
        return {"success": False, "error": str(exc)}

    try:
        result = await scraper.fetch_bill(account.reference_number)
    except Exception as exc:  # pragma: no cover - network/runtime hardening
        logger.error("Failed to fetch bill for account %s: %s", account.id, exc)
        account.last_checked_at = datetime.now(timezone.utc)
        return {"success": False, "error": "Provider unavailable"}

    account.last_checked_at = datetime.now(timezone.utc)

    if not result.success:
        return {"success": False, "error": result.error_message}

    due_date = _parse_date(result.due_date)
    issue_date = _parse_date(result.issue_date)
    result_raw = dict(_raw_dict(result.raw_data))
    resolved_source_url = resolve_bill_source_url(account.provider_id, account.reference_number, result_raw)
    if resolved_source_url:
        result_raw.setdefault("bill_view_url", resolved_source_url)

    existing_stmt = (
        select(UtilityBill)
        .where(
            UtilityBill.utility_account_id == account.id,
            UtilityBill.billing_month_key == result.billing_month_key,
        )
        .order_by(UtilityBill.fetched_at.desc())
    )
    existing_result = await db.execute(existing_stmt)
    existing_bills = existing_result.scalars().all()

    existing_live_bill = next((bill for bill in existing_bills if not _is_mock_bill(bill)), None)
    if existing_live_bill:
        existing_live_bill.billing_month = result.billing_month or existing_live_bill.billing_month
        if due_date:
            existing_live_bill.due_date = due_date
        if issue_date:
            existing_live_bill.issue_date = issue_date
        if result.payable_amount is not None:
            existing_live_bill.payable_amount = _to_decimal(result.payable_amount)
        if result.after_due_amount is not None:
            existing_live_bill.after_due_amount = _to_decimal(result.after_due_amount)
        if result.units_consumed is not None:
            existing_live_bill.units_consumed = result.units_consumed

        merged_raw = dict(_raw_dict(existing_live_bill.raw_data))
        for key, value in result_raw.items():
            if value not in (None, ""):
                merged_raw[key] = value
        existing_live_bill.raw_data = merged_raw
        existing_live_bill.fetched_at = datetime.now(timezone.utc)
        await _generate_bill_anomaly_explanation(
            db,
            account,
            existing_live_bill,
            current_amount=existing_live_bill.payable_amount,
            current_units=existing_live_bill.units_consumed,
        )
        return {"success": True, "new_bill": False, "bill": existing_live_bill}

    # Only mock rows can be left for this month; overwrite instead of inserting a duplicate.
    if existing_bills:
        existing_mock_bill = existing_bills[0]
        existing_mock_bill.billing_month = result.billing_month
        existing_mock_bill.due_date = due_date
        existing_mock_bill.issue_date = issue_date
        existing_mock_bill.payable_amount = _to_decimal(result.payable_amount)
        existing_mock_bill.after_due_amount = _to_decimal(result.after_due_amount)
        existing_mock_bill.units_consumed = result.units_consumed
        existing_mock_bill.raw_data = result_raw
        existing_mock_bill.fetched_at = datetime.now(timezone.utc)
        await _generate_bill_anomaly_explanation(
            db,
            account,
            existing_mock_bill,
            current_amount=existing_mock_bill.payable_amount,
            current_units=existing_mock_bill.units_consumed,
        )
        return {"success": True, "new_bill": False, "bill": existing_mock_bill}

    doc = Document(
        user_id=account.user_id,
        title=f"{account.provider_id} Utility Bill",
        raw_text=(
            f"Provider: {account.provider_id}\n"
            f"Category: {account.category}\n"
            f"Reference: {account.reference_number}\n"
            f"Billing Month: {result.billing_month}\n"
            f"Payable: {result.payable_amount}\n"
            f"Due Date: {result.due_date}\n"
        ),
        source=DocumentSource.manual,
        ai_processed=True,
        extraction_status="success",
    )
    db.add(doc)
    await db.flush()

    final_urgency = ExtractedItem.compute_final_urgency(
        context_priority="high",
        due_date=due_date,
    )

    extracted_item = ExtractedItem(
        document_id=doc.id,
        user_id=account.user_id,
        item_type=ItemType.bill,
        title=f"{account.provider_id} {account.category} Bill - {result.billing_month}",
        description=build_description(account, result),
        due_date=due_date,
        amount=_to_decimal(result.payable_amount),
        currency="PKR",
        entity_name=account.provider_id,
        urgency=UrgencyLevel(final_urgency),
        context_priority="high",
        priority_reason="Utility bill tracking",
        final_urgency=final_urgency,
    )
    db.add(extracted_item)
    await db.flush()

    new_bill = UtilityBill(
        utility_account_id=account.id,
        user_id=account.user_id,
        billing_month=result.billing_month,
        billing_month_key=result.billing_month_key,
        due_date=due_date,
        issue_date=issue_date,
        payable_amount=_to_decimal(result.payable_amount),
        after_due_amount=_to_decimal(result.after_due_amount),
        units_consumed=result.units_consumed,
        bill_status="new",
        raw_data=result_raw,
        extracted_item_id=extracted_item.id,
        fetched_at=datetime.now(timezone.utc),
    )
    db.add(new_bill)
    await db.flush()
    await _generate_bill_anomaly_explanation(
        db,
        account,
        new_bill,
        current_amount=new_bill.payable_amount,
        current_units=new_bill.units_consumed,
    )

    await _send_new_bill_push_notification(db, account, new_bill)

    if account.budget_limit and result.payable_amount and Decimal(str(result.payable_amount)) > account.budget_limit:
        over_by = Decimal(str(result.payable_amount)) - account.budget_limit
        logger.info(
            "Budget alert triggered for user %s provider %s: bill=%s limit=%s",
            account.user_id,
            account.provider_id,
            result.payable_amount,
            account.budget_limit,
        )
        await send_notification(
            db=db,
            user_id=account.user_id,
            title="Budget alert",
            body=(
                f"Budget alert: {account.provider_id} bill (PKR {result.payable_amount:,.0f}) "
                f"exceeds your limit of PKR {float(account.budget_limit):,.0f}"
            ),
            notification_type=NotificationType.budget_alert,
            channels=[NotificationChannel.in_app, NotificationChannel.web_push],
            data={
                "account_id": str(account.id),
                "provider": account.provider_id,
                "over_by": float(over_by),
            },
        )

    if due_date:
        remind_at_local = datetime(due_date.year, due_date.month, due_date.day, 9, 0, tzinfo=PAKISTAN_TZ) - timedelta(days=2)
        remind_at = remind_at_local.astimezone(timezone.utc)
        if remind_at < datetime.now(timezone.utc):
            remind_at = datetime.now(timezone.utc) + timedelta(minutes=5)

        db.add(
            Reminder(
                extracted_item_id=extracted_item.id,
                user_id=account.user_id,
                remind_at=remind_at,
                channel=ReminderChannel.in_app,
            )
        )
        db.add(
            Reminder(
                extracted_item_id=extracted_item.id,
                user_id=account.user_id,
                remind_at=remind_at,
                channel=ReminderChannel.email,
            )
        )

    return {"success": True, "new_bill": True, "bill": new_bill}


async def get_analytics_for_user(user_id: UUID, db: AsyncSession) -> dict:
    stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(UtilityBill.user_id == user_id, UtilityAccount.deleted_at.is_(None))
    )
    result = await db.execute(stmt)
    rows = result.all()

    now = datetime.now(timezone.utc)
    current_month_key = now.strftime("%Y-%m")
    prev_month_dt = (now.replace(day=1) - timedelta(days=1))
    prev_month_key = prev_month_dt.strftime("%Y-%m")

    totals_by_month: dict[str, float] = defaultdict(float)
    by_category = {"Electricity": 0.0, "Gas": 0.0, "Internet": 0.0, "Water": 0.0}
    by_provider: dict[str, float] = defaultdict(float)

    upcoming_due = []
    due_candidates = []
    bills_overdue = 0
    bills_unpaid = 0
    anomalies_map = {}

    today = now.date()
    next_week = today + timedelta(days=7)

    for bill, account in rows:
        if _is_mock_bill(bill):
            continue

        if bill.anomaly_explanation and str(bill.anomaly_explanation).strip() != "":
            existing = anomalies_map.get(account.id)
            if not existing or bill.billing_month_key > existing["billing_month_key"]:
                anomalies_map[account.id] = {
                    "provider": account.provider_id,
                    "category": account.category,
                    "property_label": account.property_label,
                    "explanation": str(bill.anomaly_explanation).strip(),
                    "billing_month_key": bill.billing_month_key
                }

        amount = _float_or_none(bill.payable_amount) or 0.0
        totals_by_month[bill.billing_month_key] += amount
        by_category[account.category] = by_category.get(account.category, 0.0) + amount
        by_provider[account.provider_id] += amount

        if bill.bill_status != "paid":
            bills_unpaid += 1

        if bill.due_date and bill.bill_status != "paid":
            if bill.due_date < today:
                bills_overdue += 1
            if today <= bill.due_date <= next_week:
                days_left = (bill.due_date - today).days
                upcoming_due.append(
                    {
                        "provider": account.provider_id,
                        "amount": amount,
                        "due_date": bill.due_date.isoformat(),
                        "days_left": days_left,
                    }
                )
                due_candidates.append(
                    {
                        "due_date": bill.due_date,
                        "provider": account.provider_id,
                        "amount": amount,
                        "billing_month": bill.billing_month,
                    }
                )

    month_keys = []
    cursor = now.replace(day=1)
    for _ in range(6):
        month_keys.append(cursor.strftime("%Y-%m"))
        cursor = (cursor - timedelta(days=1)).replace(day=1)
    month_keys.reverse()

    monthly_trend = [{"month": key, "total": round(totals_by_month.get(key, 0.0), 2)} for key in month_keys]

    due_candidates.sort(key=lambda x: x["due_date"])
    clustered_due_dates = []
    cluster = []
    for item in due_candidates:
        if not cluster:
            cluster = [item]
            continue
        prev = cluster[-1]
        if (item["due_date"] - prev["due_date"]).days <= 2:
            cluster.append(item)
        else:
            if len(cluster) > 1:
                clustered_due_dates.append(
                    {
                        "date": cluster[0]["due_date"].isoformat(),
                        "bills": [
                            {
                                "provider": entry["provider"],
                                "amount": entry["amount"],
                                "due_date": entry["due_date"].isoformat(),
                            }
                            for entry in cluster
                        ],
                        "total": round(sum(entry["amount"] for entry in cluster), 2),
                    }
                )
            cluster = [item]

    if len(cluster) > 1:
        clustered_due_dates.append(
            {
                "date": cluster[0]["due_date"].isoformat(),
                "bills": [
                    {
                        "provider": entry["provider"],
                        "amount": entry["amount"],
                        "due_date": entry["due_date"].isoformat(),
                    }
                    for entry in cluster
                ],
                "total": round(sum(entry["amount"] for entry in cluster), 2),
            }
        )

    accounts_stmt = select(UtilityAccount).where(UtilityAccount.user_id == user_id, UtilityAccount.deleted_at.is_(None))
    accounts_result = await db.execute(accounts_stmt)
    accounts_count = len(accounts_result.scalars().all())

    return {
        "total_this_month": round(totals_by_month.get(current_month_key, 0.0), 2),
        "total_last_month": round(totals_by_month.get(prev_month_key, 0.0), 2),
        "by_category": {key: round(value, 2) for key, value in by_category.items()},
        "by_provider": {key: round(value, 2) for key, value in by_provider.items()},
        "monthly_trend": monthly_trend,
        "upcoming_due": sorted(upcoming_due, key=lambda x: x["due_date"]),
        "clustered_due_dates": clustered_due_dates,
        "bills_overdue": bills_overdue,
        "bills_unpaid": bills_unpaid,
        "accounts_count": accounts_count,
        "recent_anomalies": list(anomalies_map.values()),
    }


async def get_comparison_for_account(account_id: UUID, user_id: UUID, months: int, db: AsyncSession) -> list:
    account_stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user_id,
        UtilityAccount.deleted_at.is_(None),
    )
    account_result = await db.execute(account_stmt)
    account = account_result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    bills_stmt = (
        select(UtilityBill)
        .where(UtilityBill.utility_account_id == account_id, UtilityBill.user_id == user_id)
        .order_by(UtilityBill.billing_month_key.desc())
        .limit(max(1, min(months, 36)))
    )
    bills_result = await db.execute(bills_stmt)
    bills = [bill for bill in bills_result.scalars().all() if not _is_mock_bill(bill)]
    bills = list(reversed(bills))

    output = []
    previous_amount = None
    previous_units = None

    for bill in bills:
        amount = _float_or_none(bill.payable_amount)
        units = bill.units_consumed

        pct_change_amount = None
        if previous_amount is not None and amount is not None and previous_amount != 0:
            pct_change_amount = round(((amount - previous_amount) / previous_amount) * 100, 2)

        pct_change_units = None
        if previous_units is not None and units is not None and previous_units != 0:
            pct_change_units = round(((units - previous_units) / previous_units) * 100, 2)

        output.append(
            {
                "billing_month_key": bill.billing_month_key,
                "billing_month": bill.billing_month,
                "payable_amount": amount,
                "units_consumed": units,
                "pct_change_amount": pct_change_amount,
                "pct_change_units": pct_change_units,
            }
        )

        if amount is not None:
            previous_amount = amount
        if units is not None:
            previous_units = units

    return output


async def export_bill_history(account_id: UUID, user_id: UUID, format: str, db: AsyncSession) -> bytes:
    account_stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user_id,
        UtilityAccount.deleted_at.is_(None),
    )
    account_result = await db.execute(account_stmt)
    account = account_result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    bills_stmt = (
        select(UtilityBill)
        .where(UtilityBill.utility_account_id == account_id, UtilityBill.user_id == user_id)
        .order_by(UtilityBill.billing_month_key.desc())
    )
    bills_result = await db.execute(bills_stmt)
    bills = [bill for bill in bills_result.scalars().all() if not _is_mock_bill(bill)]

    export_format = format.lower().strip()
    if export_format == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Month", "Provider", "Reference", "Amount", "After Due", "Units", "Due Date", "Status"])
        for bill in bills:
            writer.writerow(
                [
                    bill.billing_month,
                    account.provider_id,
                    account.reference_number,
                    _float_or_none(bill.payable_amount),
                    _float_or_none(bill.after_due_amount),
                    bill.units_consumed,
                    bill.due_date.isoformat() if bill.due_date else "",
                    bill.bill_status,
                ]
            )
        return output.getvalue().encode("utf-8")

    if export_format == "pdf":
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=letter)
        styles = getSampleStyleSheet()

        elements = [
            Paragraph(f"Utility Bill History - {account.provider_id}", styles["Title"]),
            Spacer(1, 12),
        ]

        table_data = [["Month", "Provider", "Reference", "Amount", "After Due", "Units", "Due Date", "Status"]]
        for bill in bills:
            table_data.append(
                [
                    bill.billing_month,
                    account.provider_id,
                    account.reference_number,
                    f"PKR {_float_or_none(bill.payable_amount) or 0:,.0f}",
                    f"PKR {_float_or_none(bill.after_due_amount) or 0:,.0f}",
                    bill.units_consumed if bill.units_consumed is not None else "-",
                    bill.due_date.isoformat() if bill.due_date else "-",
                    bill.bill_status,
                ]
            )

        table = Table(table_data, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#222222")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                ]
            )
        )
        elements.append(table)
        doc.build(elements)
        return buffer.getvalue()

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="format must be 'csv' or 'pdf'")


def render_single_bill_pdf(account: UtilityAccount, bill: UtilityBill) -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter)
    styles = getSampleStyleSheet()

    amount = _float_or_none(bill.payable_amount)
    after_due = _float_or_none(bill.after_due_amount)
    customer_name = _extract_customer_name_from_raw(bill.raw_data) or "Not available"
    source_url = resolve_bill_source_url(account.provider_id, account.reference_number, bill.raw_data) or "Not available"

    rows = [
        f"<b>Provider:</b> {account.provider_id}",
        f"<b>Category:</b> {account.category}",
        f"<b>Reference:</b> {account.reference_number}",
        f"<b>Customer Name:</b> {customer_name}",
        f"<b>Billing Month:</b> {bill.billing_month}",
        f"<b>Issue Date:</b> {bill.issue_date.isoformat() if bill.issue_date else 'N/A'}",
        f"<b>Due Date:</b> {bill.due_date.isoformat() if bill.due_date else 'N/A'}",
        f"<b>Payable Amount:</b> {'PKR ' + format(amount, ',.0f') if amount is not None else 'N/A'}",
        f"<b>After Due:</b> {'PKR ' + format(after_due, ',.0f') if after_due is not None else 'N/A'}",
        f"<b>Units Consumed:</b> {bill.units_consumed if bill.units_consumed is not None else 'N/A'}",
        f"<b>Status:</b> {bill.bill_status}",
        f"<b>Fetched At:</b> {bill.fetched_at.isoformat()}",
        f"<b>Source URL:</b> {source_url}",
    ]

    elements = [
        Paragraph("Utility Bill Snapshot", styles["Title"]),
        Spacer(1, 12),
    ]

    for row in rows:
        elements.append(Paragraph(row, styles["Normal"]))
        elements.append(Spacer(1, 6))

    doc.build(elements)
    return buffer.getvalue()


async def run_daily_check(db: AsyncSession):
    stmt = select(UtilityAccount).where(UtilityAccount.is_active.is_(True), UtilityAccount.deleted_at.is_(None))
    result = await db.execute(stmt)
    active_accounts = result.scalars().all()

    if not active_accounts:
        summary = "Daily utility check: 0 new bills, 0 errors, 0 unchanged across 0 accounts"
        logger.info(summary)
        return summary

    semaphores: dict[str, asyncio.Semaphore] = {}
    for account in active_accounts:
        if account.provider_id not in semaphores:
            semaphores[account.provider_id] = asyncio.Semaphore(3)

    async def process_account(account_id: UUID, provider_id: str):
        semaphore = semaphores[provider_id]
        async with semaphore, AsyncSessionLocal() as task_db:
            task_account = await task_db.get(UtilityAccount, account_id)
            if not task_account or task_account.deleted_at is not None:
                return {"success": False, "error": "Account missing"}
            outcome = await fetch_and_save_bill(task_account, task_db)
            await task_db.commit()
            return outcome

    tasks = [process_account(account.id, account.provider_id) for account in active_accounts]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    new_bills = 0
    errors = 0
    unchanged = 0

    for outcome in results:
        if isinstance(outcome, Exception):
            logger.error("Daily check account task failed: %s", outcome)
            errors += 1
            continue
        if not outcome.get("success"):
            errors += 1
            continue
        if outcome.get("new_bill"):
            new_bills += 1
        else:
            unchanged += 1

    summary = (
        f"Daily utility check: {new_bills} new bills, {errors} errors, "
        f"{unchanged} unchanged across {len(active_accounts)} accounts"
    )
    logger.info(summary)
    return summary


def serialize_bill(
    bill: UtilityBill | None,
    split_count: int = 1,
    *,
    new_bill: bool = False,
    provider_id: str | None = None,
    reference_number: str | None = None,
) -> dict | None:
    if not bill:
        return None
    raw = _raw_dict(bill.raw_data)
    amount = _float_or_none(bill.payable_amount)
    split_share = None
    if amount is not None and split_count > 1:
        split_share = round(amount / split_count, 2)

    bill_source_url = _extract_bill_source_url(raw)
    if provider_id and reference_number:
        bill_source_url = resolve_bill_source_url(provider_id, reference_number, raw)

    return {
        "id": bill.id,
        "billing_month": bill.billing_month,
        "billing_month_key": bill.billing_month_key,
        "due_date": bill.due_date,
        "issue_date": bill.issue_date,
        "payable_amount": amount,
        "after_due_amount": _float_or_none(bill.after_due_amount),
        "units_consumed": bill.units_consumed,
        "customer_name": _extract_customer_name_from_raw(raw),
        "bill_source_url": bill_source_url,
        "bill_status": bill.bill_status,
        "new_bill": new_bill,
        "split_share": split_share,
        "paid_at": bill.paid_at,
        "paid_amount_pkr": _float_or_none(bill.paid_amount_pkr),
        "anomaly_detected": bool(bill.anomaly_explanation and bill.anomaly_explanation.strip() != ""),
        "anomaly_explanation": bill.anomaly_explanation,
        "fetched_at": bill.fetched_at,
    }


def serialize_account(account: UtilityAccount, latest_bill: UtilityBill | None = None, *, latest_new_bill: bool = False) -> dict:
    provider = _provider_details(account.provider_id)
    return {
        "id": account.id,
        "category": account.category,
        "provider_id": account.provider_id,
        "provider_name": provider["name"],
        "provider_region": provider["region"],
        "reference_number": account.reference_number,
        "nickname": account.nickname,
        "property_label": account.property_label,
        "billing_cycle": account.billing_cycle,
        "is_active": account.is_active,
        "budget_limit": _float_or_none(account.budget_limit),
        "split_count": account.split_count,
        "last_checked_at": account.last_checked_at,
        "latest_bill": serialize_bill(
            latest_bill,
            account.split_count,
            new_bill=latest_new_bill,
            provider_id=account.provider_id,
            reference_number=account.reference_number,
        ),
    }
