from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.grocery import GrocerySyncResponse, ProvinceRateListResponse
from app.services.auth_service import AuthService
from app.services.grocery_price_service import (
    get_latest_province_rate_lists,
    sync_latest_grocery_rates,
)

router = APIRouter()
logger = logging.getLogger(__name__)


async def _try_sync(db: AsyncSession) -> None:
    """The source is a government website; being unreachable is not a server error."""
    try:
        await sync_latest_grocery_rates(db)
    except httpx.HTTPError as exc:
        await db.rollback()
        logger.warning("Grocery source unreachable: %s", type(exc).__name__)


@router.get("/rates", response_model=list[ProvinceRateListResponse])
async def get_latest_rates(
    province: str | None = Query(None, description="Optional province filter, e.g. Punjab"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _ = user

    payload = await get_latest_province_rate_lists(db, province=province)
    if payload:
        return payload

    await _try_sync(db)
    payload = await get_latest_province_rate_lists(db, province=province)
    if not payload:
        raise HTTPException(status_code=503, detail="No grocery rates available yet. Please try again shortly.")
    return payload


@router.get("/rates/{province}", response_model=ProvinceRateListResponse)
async def get_rates_by_province(
    province: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _ = user

    payload = await get_latest_province_rate_lists(db, province=province)
    if payload:
        return payload[0]

    await _try_sync(db)
    payload = await get_latest_province_rate_lists(db, province=province)
    if not payload:
        raise HTTPException(status_code=404, detail=f"No grocery rates found for province '{province}'.")
    return payload[0]


@router.post("/sync", response_model=GrocerySyncResponse)
async def run_manual_sync(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    _ = user
    summary = await sync_latest_grocery_rates(db)
    return GrocerySyncResponse(**summary)