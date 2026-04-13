from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from aiocache import Cache
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.notification import Notification, NotificationType
from app.models.user import User
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.services import medication_service
from app.services.auth_service import AuthService

router = APIRouter()
dashboard_cache = Cache(Cache.MEMORY, ttl=300)


def _status_for_due_date(due_date: date | None, today: date, soon_cutoff: date) -> str:
    if due_date is None:
        return "upcoming"
    if due_date < today:
        return "overdue"
    if due_date <= soon_cutoff:
        return "due_soon"
    return "upcoming"


def _status_rank(status: str) -> int:
    if status == "overdue":
        return 0
    if status == "due_soon":
        return 1
    return 2


def _decimal_to_float(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


@router.get("/upcoming")
async def get_upcoming_attention(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    cache_key = f"dashboard:upcoming:{user.id}"
    cached = await dashboard_cache.get(cache_key)
    if isinstance(cached, dict):
        return cached

    today = date.today()
    soon_cutoff = today + timedelta(days=7)

    items: list[dict[str, object]] = []

    item_stmt = (
        select(ExtractedItem)
        .where(
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
            ExtractedItem.is_resolved.is_(False),
            ExtractedItem.is_duplicate.is_(False),
            ExtractedItem.requires_confirmation.is_(False),
        )
        .order_by(ExtractedItem.due_date.asc().nulls_last(), ExtractedItem.created_at.asc())
        .limit(100)
    )
    item_result = await db.execute(item_stmt)
    for row in item_result.scalars().all():
        status = _status_for_due_date(row.due_date, today, soon_cutoff)
        items.append(
            {
                "kind": "task",
                "id": str(row.id),
                "title": row.title,
                "subtitle": row.entity_name or row.item_type.value,
                "due_date": row.due_date.isoformat() if row.due_date else None,
                "status": status,
                "amount_pkr": _decimal_to_float(row.amount) if row.currency == "PKR" else None,
                "path": f"/documents/{row.document_id}",
            }
        )

    bill_stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
            UtilityBill.bill_status != "paid",
            UtilityBill.due_date.is_not(None),
        )
        .order_by(UtilityBill.due_date.asc(), UtilityBill.created_at.asc())
        .limit(100)
    )
    bill_result = await db.execute(bill_stmt)
    for bill, account in bill_result.all():
        due_date = bill.due_date
        status = _status_for_due_date(due_date, today, soon_cutoff)
        items.append(
            {
                "kind": "bill",
                "id": str(bill.id),
                "title": f"{account.provider_id} bill due",
                "subtitle": account.nickname or account.provider_id,
                "due_date": due_date.isoformat() if due_date else None,
                "status": status,
                "amount_pkr": _decimal_to_float(bill.payable_amount),
                "path": "/utility",
            }
        )

    medication_payload = await medication_service.get_medications(
        db=db,
        user_id=user.id,
        include_inactive=False,
        page=1,
        limit=200,
    )
    for medication in medication_payload["data"]:
        due = medication.next_refill_date
        if due is None:
            continue
        status = _status_for_due_date(due, today, soon_cutoff)
        items.append(
            {
                "kind": "medication",
                "id": str(medication.id),
                "title": f"Refill {medication.name}",
                "subtitle": medication.dosage,
                "due_date": due.isoformat(),
                "status": status,
                "amount_pkr": medication.cost_per_fill_pkr,
                "path": "/medications",
            }
        )

    alert_stmt = (
        select(Notification)
        .where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
            Notification.type.in_([NotificationType.system, NotificationType.budget_alert, NotificationType.utility_overdue]),
        )
        .order_by(Notification.created_at.desc())
        .limit(20)
    )
    alert_result = await db.execute(alert_stmt)
    for alert in alert_result.scalars().all():
        items.append(
            {
                "kind": "alert",
                "id": str(alert.id),
                "title": alert.title,
                "subtitle": alert.body,
                "due_date": alert.created_at.date().isoformat() if alert.created_at else None,
                "status": "overdue",
                "amount_pkr": None,
                "path": "/dashboard",
            }
        )

    items.sort(
        key=lambda row: (
            _status_rank(str(row.get("status") or "upcoming")),
            str(row.get("due_date") or "9999-12-31"),
            str(row.get("title") or ""),
        )
    )

    counts = {
        "overdue": sum(1 for row in items if row["status"] == "overdue"),
        "due_soon": sum(1 for row in items if row["status"] == "due_soon"),
        "upcoming": sum(1 for row in items if row["status"] == "upcoming"),
    }

    payload = {
        "items": items,
        "counts": counts,
        "last_synced_at": datetime.now(timezone.utc).isoformat(),
    }
    await dashboard_cache.set(cache_key, payload, ttl=300)
    return payload
