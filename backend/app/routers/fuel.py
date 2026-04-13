from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.fuel import (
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
from app.services.auth_service import AuthService
from app.services.fuel_service import (
    create_fuel_log,
    create_vehicle,
    delete_vehicle,
    get_efficiency_trend,
    get_fuel_chart_data,
    get_fuel_logs,
    get_fuel_summary,
    get_vehicles,
    update_vehicle,
)

router = APIRouter()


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
