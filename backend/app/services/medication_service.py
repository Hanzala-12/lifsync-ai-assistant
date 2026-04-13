from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.medication import Medication
from app.models.medication_fill import MedicationFill
from app.models.user import User
from app.schemas.medication import (
    FillCreate,
    FillResponse,
    MedicationChartResponse,
    MedicationCreate,
    MedicationResponse,
    MedicationSummaryResponse,
    MedicationUpdate,
)


def _to_decimal(value: float | Decimal | None) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _as_float(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)


def _month_key(dt: date) -> str:
    return dt.strftime("%Y-%m")


def _month_label_from_key(key: str) -> str:
    return datetime.strptime(f"{key}-01", "%Y-%m-%d").strftime("%b")


def _recent_month_keys(months: int) -> list[str]:
    now = datetime.utcnow()
    year = now.year
    month = now.month
    keys: list[str] = []
    for idx in range(months - 1, -1, -1):
        y = year
        m = month - idx
        while m <= 0:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        keys.append(f"{y}-{m:02d}")
    return keys


def _paginate(rows: list[object], page: int, limit: int) -> tuple[list[object], int, int]:
    safe_page = max(1, page)
    safe_limit = max(1, min(limit, 100))
    total = len(rows)
    pages = math.ceil(total / safe_limit) if total else 0
    start = (safe_page - 1) * safe_limit
    end = start + safe_limit
    return rows[start:end], total, pages


def _status_from_days(days_until: int | None, is_active: bool) -> str:
    if not is_active:
        return "inactive"
    if days_until is None:
        return "ok"
    if days_until <= 0:
        return "overdue"
    if days_until <= 3:
        return "due_soon"
    return "ok"


def _status_sort_key(status: str) -> int:
    order = {"overdue": 0, "due_soon": 1, "ok": 2, "inactive": 3}
    return order.get(status, 4)


async def _get_medication_or_404(db: AsyncSession, medication_id: UUID) -> Medication:
    medication = await db.get(Medication, medication_id)
    if medication is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    return medication


async def _build_medication_response(db: AsyncSession, medication: Medication) -> MedicationResponse:
    fills_stmt = (
        select(MedicationFill)
        .where(MedicationFill.medication_id == medication.id, MedicationFill.user_id == medication.user_id)
        .order_by(MedicationFill.fill_date.desc(), MedicationFill.created_at.desc())
    )
    fills_result = await db.execute(fills_stmt)
    fills = fills_result.scalars().all()

    latest_fill = fills[0] if fills else None
    next_refill_date = latest_fill.next_refill_date if latest_fill else None
    days_until_refill = None
    if next_refill_date is not None:
        days_until_refill = (next_refill_date - date.today()).days

    costs = [fill.cost_pkr for fill in fills if fill.cost_pkr is not None]
    avg_cost = None
    if costs:
        avg_cost = round(float(sum(costs) / Decimal(len(costs))), 2)

    refill_status = _status_from_days(days_until_refill, medication.is_active)

    return MedicationResponse(
        id=medication.id,
        user_id=medication.user_id,
        name=medication.name,
        dosage=medication.dosage,
        frequency=medication.frequency,
        quantity_per_fill=medication.quantity_per_fill,
        days_supply=medication.days_supply,
        cost_per_fill_pkr=_as_float(medication.cost_per_fill_pkr),
        pharmacy_name=medication.pharmacy_name,
        notes=medication.notes,
        is_active=medication.is_active,
        created_at=medication.created_at,
        updated_at=medication.updated_at,
        next_refill_date=next_refill_date,
        days_until_refill=days_until_refill,
        refill_status=refill_status,
        total_fills=len(fills),
        avg_cost_per_fill=avg_cost,
    )


async def get_medications(
    db: AsyncSession,
    user_id: UUID,
    include_inactive: bool = False,
    page: int = 1,
    limit: int = 20,
) -> dict[str, object]:
    stmt = select(Medication).where(Medication.user_id == user_id)
    if not include_inactive:
        stmt = stmt.where(Medication.is_active.is_(True))
    stmt = stmt.order_by(Medication.created_at.desc())

    result = await db.execute(stmt)
    medications = result.scalars().all()

    payload: list[MedicationResponse] = []
    for medication in medications:
        payload.append(await _build_medication_response(db, medication))

    payload.sort(
        key=lambda row: (
            _status_sort_key(row.refill_status),
            row.days_until_refill if row.days_until_refill is not None else 999999,
            row.name.lower(),
        )
    )

    page_rows, total, pages = _paginate(payload, page, limit)
    return {
        "data": page_rows,
        "total": total,
        "page": max(1, page),
        "pages": pages,
    }


async def create_medication(db: AsyncSession, user_id: UUID, data: MedicationCreate) -> MedicationResponse:
    medication = Medication(
        user_id=user_id,
        name=data.name.strip(),
        dosage=data.dosage.strip(),
        frequency=data.frequency,
        quantity_per_fill=data.quantity_per_fill,
        days_supply=data.days_supply,
        cost_per_fill_pkr=_to_decimal(data.cost_per_fill_pkr),
        pharmacy_name=data.pharmacy_name.strip() if data.pharmacy_name else None,
        notes=data.notes.strip() if data.notes else None,
        is_active=True,
    )
    db.add(medication)
    await db.commit()
    await db.refresh(medication)
    return await _build_medication_response(db, medication)


async def update_medication(
    db: AsyncSession,
    user_id: UUID,
    medication_id: UUID,
    data: MedicationUpdate,
) -> MedicationResponse:
    medication = await _get_medication_or_404(db, medication_id)
    if medication.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")

    updates = data.model_dump(exclude_unset=True)
    for key, value in updates.items():
        if key in {"cost_per_fill_pkr"}:
            setattr(medication, key, _to_decimal(value))
        elif isinstance(value, str):
            setattr(medication, key, value.strip())
        else:
            setattr(medication, key, value)

    await db.commit()
    await db.refresh(medication)
    return await _build_medication_response(db, medication)


async def delete_medication(db: AsyncSession, user_id: UUID, medication_id: UUID) -> bool:
    medication = await _get_medication_or_404(db, medication_id)
    if medication.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")

    await db.delete(medication)
    await db.commit()
    return True


async def log_fill(db: AsyncSession, user_id: UUID, data: FillCreate) -> FillResponse:
    medication = await _get_medication_or_404(db, data.medication_id)
    if medication.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Medication does not belong to current user")

    next_refill_date = data.fill_date + timedelta(days=max(0, data.days_supply - 3))
    fill = MedicationFill(
        medication_id=data.medication_id,
        user_id=user_id,
        fill_date=data.fill_date,
        cost_pkr=_to_decimal(data.cost_pkr),
        quantity=data.quantity,
        days_supply=data.days_supply,
        next_refill_date=next_refill_date,
        pharmacy_name=data.pharmacy_name.strip() if data.pharmacy_name else None,
        notes=data.notes.strip() if data.notes else None,
        reminder_sent=False,
    )
    db.add(fill)

    if data.cost_pkr is not None:
        medication.cost_per_fill_pkr = _to_decimal(data.cost_pkr)

    await db.commit()
    await db.refresh(fill)

    return FillResponse(
        id=fill.id,
        medication_id=fill.medication_id,
        user_id=fill.user_id,
        fill_date=fill.fill_date,
        cost_pkr=_as_float(fill.cost_pkr),
        quantity=fill.quantity,
        days_supply=fill.days_supply,
        next_refill_date=fill.next_refill_date,
        pharmacy_name=fill.pharmacy_name,
        notes=fill.notes,
        reminder_sent=fill.reminder_sent,
        created_at=fill.created_at,
    )


async def get_fills(
    db: AsyncSession,
    user_id: UUID,
    medication_id: UUID,
    page: int = 1,
    limit: int = 20,
) -> dict[str, object]:
    medication = await _get_medication_or_404(db, medication_id)
    if medication.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")

    stmt = (
        select(MedicationFill)
        .where(MedicationFill.user_id == user_id, MedicationFill.medication_id == medication_id)
        .order_by(MedicationFill.fill_date.desc(), MedicationFill.created_at.desc())
    )
    result = await db.execute(stmt)
    fills = result.scalars().all()

    payload = [
        FillResponse(
            id=fill.id,
            medication_id=fill.medication_id,
            user_id=fill.user_id,
            fill_date=fill.fill_date,
            cost_pkr=_as_float(fill.cost_pkr),
            quantity=fill.quantity,
            days_supply=fill.days_supply,
            next_refill_date=fill.next_refill_date,
            pharmacy_name=fill.pharmacy_name,
            notes=fill.notes,
            reminder_sent=fill.reminder_sent,
            created_at=fill.created_at,
        )
        for fill in fills
    ]

    page_rows, total, pages = _paginate(payload, page, limit)
    return {
        "data": page_rows,
        "total": total,
        "page": max(1, page),
        "pages": pages,
    }


async def get_medication_summary(db: AsyncSession, user_id: UUID) -> MedicationSummaryResponse:
    meds_stmt = select(Medication).where(Medication.user_id == user_id)
    meds_result = await db.execute(meds_stmt)
    medications = meds_result.scalars().all()

    fill_stmt = select(MedicationFill).where(MedicationFill.user_id == user_id)
    fill_result = await db.execute(fill_stmt)
    fills = fill_result.scalars().all()

    now = datetime.utcnow()
    this_month = now.strftime("%Y-%m")
    month_cursor = date(now.year, now.month, 1)
    previous_month = (month_cursor - timedelta(days=1)).strftime("%Y-%m")

    spend_by_month: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for fill in fills:
        if fill.cost_pkr is not None:
            spend_by_month[_month_key(fill.fill_date)] += fill.cost_pkr

    due_for_refill_count = 0
    overdue_count = 0
    for medication in medications:
        if not medication.is_active:
            continue
        med_response = await _build_medication_response(db, medication)
        if med_response.refill_status == "due_soon":
            due_for_refill_count += 1
        elif med_response.refill_status == "overdue":
            overdue_count += 1

    spend_this_month = spend_by_month[this_month]
    spend_last_month = spend_by_month[previous_month]

    return MedicationSummaryResponse(
        total_monthly_spend_pkr=round(float(spend_this_month), 2),
        active_medications_count=sum(1 for med in medications if med.is_active),
        due_for_refill_count=due_for_refill_count,
        overdue_count=overdue_count,
        spend_this_month_pkr=round(float(spend_this_month), 2),
        spend_last_month_pkr=round(float(spend_last_month), 2),
    )


async def get_medication_chart_data(
    db: AsyncSession,
    user_id: UUID,
    months: int = 6,
) -> MedicationChartResponse:
    keys = _recent_month_keys(max(1, months))
    labels = [_month_label_from_key(key) for key in keys]

    med_stmt = select(Medication).where(Medication.user_id == user_id).order_by(Medication.created_at.desc())
    med_result = await db.execute(med_stmt)
    medications = med_result.scalars().all()

    fill_stmt = select(MedicationFill).where(MedicationFill.user_id == user_id)
    fill_result = await db.execute(fill_stmt)
    fills = fill_result.scalars().all()

    per_med: dict[UUID, dict[str, Decimal]] = {
        med.id: {key: Decimal("0") for key in keys}
        for med in medications
    }

    for fill in fills:
        if fill.cost_pkr is None:
            continue
        key = _month_key(fill.fill_date)
        if key in keys and fill.medication_id in per_med:
            per_med[fill.medication_id][key] += fill.cost_pkr

    datasets: list[dict[str, object]] = []
    for med in medications:
        datasets.append(
            {
                "label": med.name,
                "medication_id": str(med.id),
                "data": [round(float(per_med[med.id][key]), 2) for key in keys],
            }
        )

    return MedicationChartResponse(labels=labels, datasets=datasets)


async def get_medications_due_for_reminder(db: AsyncSession):
    threshold_date = date.today() + timedelta(days=3)

    stmt = (
        select(MedicationFill, Medication, User)
        .join(Medication, MedicationFill.medication_id == Medication.id)
        .join(User, User.id == Medication.user_id)
        .where(MedicationFill.next_refill_date <= threshold_date)
        .where(MedicationFill.reminder_sent.is_(False))
        .where(Medication.is_active.is_(True))
        .order_by(MedicationFill.next_refill_date.asc())
    )
    result = await db.execute(stmt)
    rows = result.all()

    return [(medication, fill, user) for fill, medication, user in rows]
