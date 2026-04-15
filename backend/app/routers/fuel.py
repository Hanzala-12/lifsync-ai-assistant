from __future__ import annotations

import os
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.database import get_db
from app.models.user import User
from app.schemas.fuel import (
    FuelEfficiencyResponse,
    EfficiencyTrendPoint,
    FuelChartResponse,
    FuelLogCreate,
    FuelLogListResponse,
    FuelLogResponse,
    FuelSummaryResponse,
    VehicleCreate,
    VehicleListResponse,
    VehicleResponse,
    VehicleUpdate,
)
from app.schemas.fuel_price import (
    FuelFetchLogEntry,
    FuelPriceCurrentResponse,
    FuelPriceFetchResponse,
    FuelPriceHistoryResponse,
)
from app.services.auth_service import AuthService
from app.services.fuel_price_service import (
    discard_pending_fuel_price_fetch,
    get_current_fuel_prices,
    get_fuel_price_history,
    get_recent_fuel_fetch_logs,
    run_fuel_price_fetch,
    save_pending_fuel_price_fetch,
)
from app.services.fuel_service import (
    get_fuel_efficiency_history,
    create_fuel_log,
    create_vehicle,
    delete_fuel_log,
    delete_vehicle,
    get_efficiency_trend,
    get_fuel_chart_data,
    get_fuel_logs,
    get_fuel_summary,
    get_vehicles,
    restore_fuel_log,
    update_vehicle,
)

router = APIRouter()


def _admin_email() -> str:
    return os.getenv("ADMIN_EMAIL", "admin@lifesync.app").strip().lower()


def _require_admin(user: User) -> None:
    pass
    # if user.email.strip().lower() != _admin_email():
    #     raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")


@router.get("/prices/current", response_model=FuelPriceCurrentResponse)
@limiter.limit("2/minute")
async def fuel_prices_current(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _ = user

    payload = await get_current_fuel_prices(db)
    if payload is not None:
        return payload
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Fuel prices are unavailable right now. Please ask an admin to run a fetch.",
    )


@router.get("/prices/history", response_model=FuelPriceHistoryResponse)
async def fuel_prices_history(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _ = user
    return await get_fuel_price_history(db, page=page, limit=limit)


@router.post("/prices/fetch", response_model=FuelPriceFetchResponse)
async def fuel_prices_fetch_now(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _require_admin(user)
    return await run_fuel_price_fetch(db, triggered_by="manual", require_confirmation=True)


@router.post("/prices/fetch/{log_id}/save", response_model=FuelPriceFetchResponse)
async def fuel_prices_save_pending(
    log_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _require_admin(user)
    try:
        return await save_pending_fuel_price_fetch(db, log_id=log_id, triggered_by="manual")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/prices/fetch/{log_id}/discard", response_model=FuelPriceFetchResponse)
async def fuel_prices_discard_pending(
    log_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _require_admin(user)
    try:
        return await discard_pending_fuel_price_fetch(db, log_id=log_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/prices/fetch/logs", response_model=list[FuelFetchLogEntry])
async def fuel_prices_fetch_logs(
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _require_admin(user)
    return await get_recent_fuel_fetch_logs(db, limit=limit)


@router.get("/vehicles", response_model=VehicleListResponse)
async def list_vehicles(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_vehicles(db=db, user_id=user.id, page=page, limit=limit)


@router.post("/vehicles", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
async def add_vehicle(
    payload: VehicleCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await create_vehicle(db=db, user_id=user.id, data=payload)


@router.patch("/vehicles/{vehicle_id}", response_model=VehicleResponse)
async def patch_vehicle(
    vehicle_id: UUID,
    payload: VehicleUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await update_vehicle(db=db, user_id=user.id, vehicle_id=vehicle_id, data=payload)


@router.get("/efficiency", response_model=list[FuelEfficiencyResponse])
async def get_fuel_efficiency(
    vehicle_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_efficiency_history(db=db, user_id=user.id, vehicle_id=vehicle_id)

@router.delete("/vehicles/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_vehicle(
    vehicle_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    await delete_vehicle(db=db, user_id=user.id, vehicle_id=vehicle_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/vehicles/{vehicle_id}/logs", response_model=FuelLogResponse, status_code=status.HTTP_201_CREATED)
async def add_fuel_log(
    vehicle_id: UUID,
    payload: FuelLogCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    merged = payload.model_copy(update={"vehicle_id": vehicle_id})
    return await create_fuel_log(db=db, user_id=user.id, data=merged)


@router.get("/vehicles/{vehicle_id}/logs", response_model=FuelLogListResponse)
async def list_fuel_logs(
    vehicle_id: UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_logs(db=db, user_id=user.id, vehicle_id=vehicle_id, page=page, limit=limit)


@router.get("/efficiency", response_model=list[FuelEfficiencyResponse])
async def get_fuel_efficiency(
    vehicle_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_efficiency_history(db=db, user_id=user.id, vehicle_id=vehicle_id)

@router.delete("/vehicles/{vehicle_id}/logs/{log_id}", response_model=FuelLogResponse)
async def remove_fuel_log(
    vehicle_id: UUID,
    log_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    """Soft-delete a fuel log. The client should show an undo toast for 5 seconds."""
    return await delete_fuel_log(db=db, user_id=user.id, vehicle_id=vehicle_id, log_id=log_id)


@router.patch("/vehicles/{vehicle_id}/logs/{log_id}/restore", response_model=FuelLogResponse)
async def undo_remove_fuel_log(
    vehicle_id: UUID,
    log_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    """Restore a soft-deleted fuel log (undo-toast). No hard delete occurs until this TTL expires."""
    return await restore_fuel_log(db=db, user_id=user.id, vehicle_id=vehicle_id, log_id=log_id)


@router.get("/summary", response_model=FuelSummaryResponse)
async def fuel_summary_all(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_summary(db=db, user_id=user.id)


@router.get("/summary/{vehicle_id}", response_model=FuelSummaryResponse)
async def fuel_summary_one(
    vehicle_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_summary(db=db, user_id=user.id, vehicle_id=vehicle_id)


@router.get("/chart", response_model=FuelChartResponse)
async def fuel_chart_all(
    months: int = Query(6, ge=1, le=24),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_chart_data(db=db, user_id=user.id, months=months)


@router.get("/chart/{vehicle_id}", response_model=FuelChartResponse)
async def fuel_chart_one(
    vehicle_id: UUID,
    months: int = Query(6, ge=1, le=24),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fuel_chart_data(db=db, user_id=user.id, vehicle_id=vehicle_id, months=months)


@router.get("/efficiency/{vehicle_id}", response_model=list[EfficiencyTrendPoint])
async def fuel_efficiency_trend(
    vehicle_id: UUID,
    months: int = Query(6, ge=1, le=24),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_efficiency_trend(db=db, user_id=user.id, vehicle_id=vehicle_id, months=months)
