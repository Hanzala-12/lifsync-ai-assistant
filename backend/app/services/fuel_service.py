from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.fuel_log import FuelLog
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.fuel import (
    FuelChartResponse,
    FuelLogCreate,
    FuelLogResponse,
    FuelSummaryResponse,
    VehicleCreate,
    VehicleResponse,
    VehicleUpdate,
)
from app.services.ai_service import AIService


def _to_decimal(value: float | Decimal) -> Decimal:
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


async def _get_vehicle_or_404(db: AsyncSession, vehicle_id: UUID) -> Vehicle:
    vehicle = await db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    return vehicle


async def _compute_efficiency_by_log_id(db: AsyncSession, user_id: UUID, vehicle_id: UUID) -> dict[UUID, float | None]:
    stmt = (
        select(FuelLog)
        .where(
            FuelLog.user_id == user_id,
            FuelLog.vehicle_id == vehicle_id,
            FuelLog.deleted_at.is_(None),
        )
        .order_by(FuelLog.log_date.asc(), FuelLog.created_at.asc())
    )
    result = await db.execute(stmt)
    logs = result.scalars().all()

    efficiencies: dict[UUID, float | None] = {}
    previous_odometer: Decimal | None = None
    for log in logs:
        efficiency: float | None = None
        if previous_odometer is not None and log.odometer_km is not None and log.litres:
            distance = log.odometer_km - previous_odometer
            if distance > 0 and log.litres > 0:
                efficiency = round(float(distance / log.litres), 2)
        efficiencies[log.id] = efficiency

        if log.odometer_km is not None:
            previous_odometer = log.odometer_km

    return efficiencies


async def get_vehicles(db: AsyncSession, user_id: UUID, page: int = 1, limit: int = 20) -> dict[str, object]:
    stmt = select(Vehicle).where(Vehicle.user_id == user_id).order_by(Vehicle.created_at.desc())
    result = await db.execute(stmt)
    vehicles = result.scalars().all()

    payload: list[VehicleResponse] = []
    for vehicle in vehicles:
        logs_stmt = (
            select(FuelLog)
            .where(
                FuelLog.user_id == user_id,
                FuelLog.vehicle_id == vehicle.id,
                FuelLog.deleted_at.is_(None),
            )
            .order_by(FuelLog.log_date.desc(), FuelLog.created_at.desc())
        )
        logs_result = await db.execute(logs_stmt)
        logs = logs_result.scalars().all()

        last_log_date = logs[0].log_date if logs else None
        monthly_spend: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
        for log in logs:
            monthly_spend[_month_key(log.log_date)] += log.amount_pkr

        avg_monthly_spend = None
        if monthly_spend:
            avg_monthly_spend = round(
                float(sum(monthly_spend.values()) / Decimal(len(monthly_spend))),
                2,
            )

        payload.append(
            VehicleResponse(
                id=vehicle.id,
                user_id=vehicle.user_id,
                name=vehicle.name,
                fuel_type=vehicle.fuel_type,
                license_plate=vehicle.license_plate,
        monthly_budget_pkr=vehicle.monthly_budget_pkr,
        expected_mileage_kmpl=vehicle.expected_mileage_kmpl,
        expected_distance_km=vehicle.expected_distance_km,
                is_active=vehicle.is_active,
                created_at=vehicle.created_at,
                updated_at=vehicle.updated_at,
                total_logs=len(logs),
                last_log_date=last_log_date,
                avg_monthly_spend=avg_monthly_spend,
            )
        )

    page_rows, total, pages = _paginate(payload, page, limit)
    return {
        "items": page_rows,
        "data": page_rows,
        "total": total,
        "page": max(1, page),
        "pages": pages,
    }


async def create_vehicle(db: AsyncSession, user_id: UUID, data: VehicleCreate) -> VehicleResponse:
    vehicle = Vehicle(
        user_id=user_id,
        name=data.name.strip(),
        fuel_type=data.fuel_type,
        license_plate=(data.license_plate.strip() if data.license_plate else None),
        is_active=True,
    )
    db.add(vehicle)
    await db.commit()
    await db.refresh(vehicle)

    return VehicleResponse(
        id=vehicle.id,
        user_id=vehicle.user_id,
        name=vehicle.name,
        fuel_type=vehicle.fuel_type,
        license_plate=vehicle.license_plate,
        monthly_budget_pkr=vehicle.monthly_budget_pkr,
        expected_mileage_kmpl=vehicle.expected_mileage_kmpl,
        expected_distance_km=vehicle.expected_distance_km,
        is_active=vehicle.is_active,
        created_at=vehicle.created_at,
        updated_at=vehicle.updated_at,
        total_logs=0,
        last_log_date=None,
        avg_monthly_spend=None,
    )


async def update_vehicle(db: AsyncSession, user_id: UUID, vehicle_id: UUID, data: VehicleUpdate) -> VehicleResponse:
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    updates = data.model_dump(exclude_unset=True)
    for key, value in updates.items():
        if isinstance(value, str):
            setattr(vehicle, key, value.strip())
        else:
            setattr(vehicle, key, value)

    await db.commit()
    await db.refresh(vehicle)

    vehicle_payload = await get_vehicles(db, user_id=user_id, page=1, limit=100)
    for entry in vehicle_payload["data"]:
        if isinstance(entry, VehicleResponse) and entry.id == vehicle.id:
            return entry

    return VehicleResponse(
        id=vehicle.id,
        user_id=vehicle.user_id,
        name=vehicle.name,
        fuel_type=vehicle.fuel_type,
        license_plate=vehicle.license_plate,
        monthly_budget_pkr=vehicle.monthly_budget_pkr,
        expected_mileage_kmpl=vehicle.expected_mileage_kmpl,
        expected_distance_km=vehicle.expected_distance_km,
        is_active=vehicle.is_active,
        created_at=vehicle.created_at,
        updated_at=vehicle.updated_at,
        total_logs=0,
        last_log_date=None,
        avg_monthly_spend=None,
    )


async def delete_vehicle(db: AsyncSession, user_id: UUID, vehicle_id: UUID) -> bool:
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    await db.delete(vehicle)
    await db.commit()
    return True


async def create_fuel_log(db: AsyncSession, user_id: UUID, data: FuelLogCreate) -> FuelLogResponse:
    vehicle = await _get_vehicle_or_404(db, data.vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Vehicle does not belong to current user")

    litres = _to_decimal(data.litres)
    amount_pkr = _to_decimal(data.amount_pkr)
    if litres <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="litres must be greater than 0")

    price_per_litre = (amount_pkr / litres).quantize(Decimal("0.01"))

    fuel_log = FuelLog(
        vehicle_id=data.vehicle_id,
        user_id=user_id,
        log_date=data.log_date,
        litres=litres,
        amount_pkr=amount_pkr,
        odometer_km=_to_decimal(data.odometer_km) if data.odometer_km is not None else None,
        price_per_litre=price_per_litre,
        notes=data.notes.strip() if data.notes else None,
    )
    db.add(fuel_log)
    await db.commit()
    await db.refresh(fuel_log)

    # Trigger anomaly calculation after insert to keep this path aligned with summary logic.
    await get_fuel_summary(db, user_id=user_id, vehicle_id=data.vehicle_id)

    efficiencies = await _compute_efficiency_by_log_id(db, user_id=user_id, vehicle_id=data.vehicle_id)
    return FuelLogResponse(
        id=fuel_log.id,
        vehicle_id=fuel_log.vehicle_id,
        user_id=fuel_log.user_id,
        log_date=fuel_log.log_date,
        litres=float(fuel_log.litres),
        amount_pkr=float(fuel_log.amount_pkr),
        odometer_km=_as_float(fuel_log.odometer_km),
        price_per_litre=float(fuel_log.price_per_litre),
        notes=fuel_log.notes,
        created_at=fuel_log.created_at,
        efficiency_km_per_litre=efficiencies.get(fuel_log.id),
    )


async def get_fuel_logs(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID,
    page: int = 1,
    limit: int = 20,
) -> dict[str, object]:
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    stmt = (
        select(FuelLog)
        .where(
            FuelLog.user_id == user_id,
            FuelLog.vehicle_id == vehicle_id,
            FuelLog.deleted_at.is_(None),
        )
        .order_by(FuelLog.log_date.desc(), FuelLog.created_at.desc())
    )
    result = await db.execute(stmt)
    logs = result.scalars().all()

    efficiencies = await _compute_efficiency_by_log_id(db, user_id=user_id, vehicle_id=vehicle_id)
    payload = [
        FuelLogResponse(
            id=log.id,
            vehicle_id=log.vehicle_id,
            user_id=log.user_id,
            log_date=log.log_date,
            litres=float(log.litres),
            amount_pkr=float(log.amount_pkr),
            odometer_km=_as_float(log.odometer_km),
            price_per_litre=float(log.price_per_litre),
            notes=log.notes,
            created_at=log.created_at,
            efficiency_km_per_litre=efficiencies.get(log.id),
        )
        for log in logs
    ]

    page_rows, total, pages = _paginate(payload, page, limit)
    return {
        "data": page_rows,
        "total": total,
        "page": max(1, page),
        "pages": pages,
    }


async def get_fuel_summary(db: AsyncSession, user_id: UUID, vehicle_id: UUID | None = None) -> FuelSummaryResponse:
    if vehicle_id is not None:
        vehicle = await _get_vehicle_or_404(db, vehicle_id)
        if vehicle.user_id != user_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    stmt = select(FuelLog).where(FuelLog.user_id == user_id, FuelLog.deleted_at.is_(None))
    if vehicle_id is not None:
        stmt = stmt.where(FuelLog.vehicle_id == vehicle_id)

    result = await db.execute(stmt)
    logs = result.scalars().all()

    now = datetime.utcnow()
    this_month = now.strftime("%Y-%m")
    month_cursor = date(now.year, now.month, 1)
    previous_month_keys: list[str] = []
    for _ in range(3):
        month_cursor = (month_cursor.replace(day=1) - timedelta(days=1)).replace(day=1)
        previous_month_keys.append(month_cursor.strftime("%Y-%m"))
    last_month = previous_month_keys[0] if previous_month_keys else ""

    monthly_spend: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    monthly_litres: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for log in logs:
        key = _month_key(log.log_date)
        monthly_spend[key] += log.amount_pkr
        monthly_litres[key] += log.litres

    total_spend_this_month = monthly_spend[this_month]
    total_litres_this_month = monthly_litres[this_month]
    avg_price = (total_spend_this_month / total_litres_this_month) if total_litres_this_month > 0 else Decimal("0")

    last_month_spend = monthly_spend[last_month] if last_month else Decimal("0")
    spend_vs_last_month_pct = 0.0
    if last_month_spend > 0:
        spend_vs_last_month_pct = round(float(((total_spend_this_month - last_month_spend) / last_month_spend) * 100), 2)

    previous_values = [monthly_spend[key] for key in previous_month_keys if monthly_spend[key] > 0]
    anomaly_detected = False
    anomaly_message: str | None = None
    rolling_average = Decimal("0")
    if previous_values:
        rolling_average = sum(previous_values) / Decimal(len(previous_values))
        if rolling_average > 0 and total_spend_this_month > (rolling_average * Decimal("1.20")):
            anomaly_detected = True

    user = await db.get(User, user_id)
    if anomaly_detected:
        if user and user.anomaly_explanation:
            anomaly_message = user.anomaly_explanation
        else:
            anomaly_message = await AIService.explain_anomaly(
                {
                    "domain": "fuel_spend",
                    "vehicle_scope": str(vehicle_id) if vehicle_id is not None else "all_vehicles",
                    "current_month_total": round(float(total_spend_this_month), 2),
                    "rolling_three_month_average": round(float(rolling_average), 2),
                    "months_evaluated": previous_month_keys,
                }
            )

    if user and user.anomaly_explanation != anomaly_message:
        user.anomaly_explanation = anomaly_message
        await db.commit()

    return FuelSummaryResponse(
        total_spend_this_month=round(float(total_spend_this_month), 2),
        total_litres_this_month=round(float(total_litres_this_month), 2),
        avg_price_per_litre_this_month=round(float(avg_price), 2),
        spend_vs_last_month_pct=spend_vs_last_month_pct,
        anomaly_detected=anomaly_detected,
        anomaly_message=anomaly_message,
    )


async def get_fuel_chart_data(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID | None = None,
    months: int = 6,
) -> FuelChartResponse:
    if vehicle_id is not None:
        vehicle = await _get_vehicle_or_404(db, vehicle_id)
        if vehicle.user_id != user_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    vehicle_stmt = select(Vehicle).where(Vehicle.user_id == user_id)
    if vehicle_id is not None:
        vehicle_stmt = vehicle_stmt.where(Vehicle.id == vehicle_id)
    vehicle_result = await db.execute(vehicle_stmt)
    vehicles = vehicle_result.scalars().all()

    keys = _recent_month_keys(max(1, months))
    labels = [_month_label_from_key(key) for key in keys]

    logs_stmt = select(FuelLog).where(FuelLog.user_id == user_id, FuelLog.deleted_at.is_(None))
    if vehicle_id is not None:
        logs_stmt = logs_stmt.where(FuelLog.vehicle_id == vehicle_id)
    logs_result = await db.execute(logs_stmt)
    logs = logs_result.scalars().all()

    per_vehicle: dict[UUID, dict[str, Decimal]] = {
        vehicle.id: {key: Decimal("0") for key in keys}
        for vehicle in vehicles
    }

    for log in logs:
        key = _month_key(log.log_date)
        if key in keys and log.vehicle_id in per_vehicle:
            per_vehicle[log.vehicle_id][key] += log.amount_pkr

    datasets: list[dict[str, object]] = []
    for vehicle in vehicles:
        datasets.append(
            {
                "label": vehicle.name,
                "vehicle_id": str(vehicle.id),
                "data": [round(float(per_vehicle[vehicle.id][key]), 2) for key in keys],
            }
        )

    return FuelChartResponse(labels=labels, datasets=datasets)


async def get_efficiency_trend(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID,
    months: int = 6,
) -> list[dict[str, float | str]]:
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    stmt = (
        select(FuelLog)
        .where(
            FuelLog.user_id == user_id,
            FuelLog.vehicle_id == vehicle_id,
            FuelLog.deleted_at.is_(None),
        )
        .order_by(FuelLog.log_date.asc(), FuelLog.created_at.asc())
    )
    result = await db.execute(stmt)
    logs = result.scalars().all()

    keys = _recent_month_keys(max(1, months))
    efficiency_values: dict[str, list[float]] = {key: [] for key in keys}

    previous_odometer: Decimal | None = None
    for log in logs:
        if previous_odometer is None:
            if log.odometer_km is not None:
                previous_odometer = log.odometer_km
            continue

        if log.odometer_km is not None and log.litres > 0:
            distance = log.odometer_km - previous_odometer
            if distance > 0:
                key = _month_key(log.log_date)
                if key in efficiency_values:
                    efficiency_values[key].append(float(distance / log.litres))
            previous_odometer = log.odometer_km
        elif log.odometer_km is not None:
            previous_odometer = log.odometer_km

    trend = []
    for key in keys:
        values = efficiency_values[key]
        trend.append(
            {
                "month": _month_label_from_key(key),
                "avg_km_per_litre": round(sum(values) / len(values), 2) if values else 0.0,
            }
        )
    return trend


async def get_fuel_efficiency_history(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID | None = None,
) -> list[dict[str, object]]:
    if vehicle_id is not None:
        vehicle = await _get_vehicle_or_404(db, vehicle_id)
        if vehicle.user_id != user_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    stmt = (
        select(FuelLog)
        .where(
            FuelLog.user_id == user_id,
            FuelLog.deleted_at.is_(None)
        )
        .order_by(FuelLog.log_date.asc(), FuelLog.created_at.asc())
    )
    if vehicle_id is not None:
        stmt = stmt.where(FuelLog.vehicle_id == vehicle_id)

    result = await db.execute(stmt)
    logs = result.scalars().all()

    payload = []
    previous_odometer = None
    for log in logs:
        if previous_odometer is None:
            if log.odometer_km is not None:
                previous_odometer = log.odometer_km
            continue
        
        if log.odometer_km is not None and log.litres > 0:
            distance = float(log.odometer_km - previous_odometer)
            litres = float(log.litres)
            if distance > 0:
                km_per_litre = round(distance / litres, 2)
                flagged = km_per_litre < 3 or km_per_litre > 40
                payload.append({
                    "date": log.log_date.isoformat(),
                    "km_per_litre": km_per_litre,
                    "fill_up_id": log.id,
                    "flagged": flagged,
                })
            previous_odometer = log.odometer_km
        elif log.odometer_km is not None:
            previous_odometer = log.odometer_km

    return payload

async def delete_fuel_log(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID,
    log_id: UUID,
) -> FuelLogResponse:
    """Soft-delete a fuel log. Supports undo via restore_fuel_log."""
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    result = await db.execute(
        select(FuelLog).where(
            FuelLog.id == log_id,
            FuelLog.user_id == user_id,
            FuelLog.vehicle_id == vehicle_id,
            FuelLog.deleted_at.is_(None),
        )
    )
    log = result.scalar_one_or_none()
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fuel log not found")

    log.deleted_at = datetime.utcnow()
    await db.commit()
    await db.refresh(log)
    efficiencies = await _compute_efficiency_by_log_id(db, user_id=user_id, vehicle_id=vehicle_id)
    return FuelLogResponse(
        id=log.id, vehicle_id=log.vehicle_id, user_id=log.user_id,
        log_date=log.log_date, litres=float(log.litres), amount_pkr=float(log.amount_pkr),
        odometer_km=_as_float(log.odometer_km), price_per_litre=float(log.price_per_litre),
        notes=log.notes, created_at=log.created_at,
        efficiency_km_per_litre=efficiencies.get(log.id),
    )


async def restore_fuel_log(
    db: AsyncSession,
    user_id: UUID,
    vehicle_id: UUID,
    log_id: UUID,
) -> FuelLogResponse:
    """Restore a soft-deleted fuel log (undo-toast pattern)."""
    vehicle = await _get_vehicle_or_404(db, vehicle_id)
    if vehicle.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    result = await db.execute(
        select(FuelLog).where(
            FuelLog.id == log_id,
            FuelLog.user_id == user_id,
            FuelLog.vehicle_id == vehicle_id,
            FuelLog.deleted_at.is_not(None),
        )
    )
    log = result.scalar_one_or_none()
    if not log:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Fuel log not found or not deleted",
        )

    log.deleted_at = None
    await db.commit()
    await db.refresh(log)
    efficiencies = await _compute_efficiency_by_log_id(db, user_id=user_id, vehicle_id=vehicle_id)
    return FuelLogResponse(
        id=log.id, vehicle_id=log.vehicle_id, user_id=log.user_id,
        log_date=log.log_date, litres=float(log.litres), amount_pkr=float(log.amount_pkr),
        odometer_km=_as_float(log.odometer_km), price_per_litre=float(log.price_per_litre),
        notes=log.notes, created_at=log.created_at,
        efficiency_km_per_litre=efficiencies.get(log.id),
    )
