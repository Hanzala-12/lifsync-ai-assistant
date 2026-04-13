from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.medication import (
    DueMedicationItem,
    DueMedicationListResponse,
    FillCreate,
    FillListResponse,
    FillResponse,
    MedicationChartResponse,
    MedicationCreate,
    MedicationListResponse,
    MedicationResponse,
    MedicationSummaryResponse,
    MedicationUpdate,
)
from app.services.auth_service import AuthService
from app.services.medication_service import (
    create_medication,
    delete_medication,
    get_fills,
    get_medication_chart_data,
    get_medication_summary,
    get_medications,
    get_medications_due_for_reminder,
    log_fill,
    update_medication,
)

router = APIRouter()


@router.get("", response_model=MedicationListResponse)
async def list_medications(
    include_inactive: bool = Query(False),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_medications(
        db=db,
        user_id=user.id,
        include_inactive=include_inactive,
        page=page,
        limit=limit,
    )


@router.post("", response_model=MedicationResponse, status_code=status.HTTP_201_CREATED)
async def add_medication(
    payload: MedicationCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await create_medication(db=db, user_id=user.id, data=payload)


@router.get("/summary", response_model=MedicationSummaryResponse)
async def medication_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_medication_summary(db=db, user_id=user.id)


@router.get("/chart", response_model=MedicationChartResponse)
async def medication_chart(
    months: int = Query(6, ge=1, le=24),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_medication_chart_data(db=db, user_id=user.id, months=months)


@router.get("/due", response_model=DueMedicationListResponse)
async def due_medications(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    rows = await get_medications_due_for_reminder(db)

    payload: list[DueMedicationItem] = []
    for medication, fill, due_user in rows:
        if due_user.id != user.id:
            continue
        payload.append(
            DueMedicationItem(
                medication_id=medication.id,
                name=medication.name,
                dosage=medication.dosage,
                next_refill_date=fill.next_refill_date,
                days_until_refill=(fill.next_refill_date - date.today()).days,
            )
        )

    total = len(payload)
    pages = (total + limit - 1) // limit if total else 0
    start = (max(1, page) - 1) * limit
    end = start + limit
    return {
        "data": payload[start:end],
        "total": total,
        "page": max(1, page),
        "pages": pages,
    }


@router.patch("/{medication_id}", response_model=MedicationResponse)
async def patch_medication(
    medication_id: UUID,
    payload: MedicationUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await update_medication(db=db, user_id=user.id, medication_id=medication_id, data=payload)


@router.delete("/{medication_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_medication(
    medication_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    await delete_medication(db=db, user_id=user.id, medication_id=medication_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{medication_id}/fills", response_model=FillResponse, status_code=status.HTTP_201_CREATED)
async def create_fill_log(
    medication_id: UUID,
    payload: FillCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    merged = payload.model_copy(update={"medication_id": medication_id})
    return await log_fill(db=db, user_id=user.id, data=merged)


@router.get("/{medication_id}/fills", response_model=FillListResponse)
async def list_fill_logs(
    medication_id: UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_fills(db=db, user_id=user.id, medication_id=medication_id, page=page, limit=limit)
