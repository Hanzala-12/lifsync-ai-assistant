from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.models.user import User
from app.schemas.utility import (
    BillComparisonItem,
    ManualFetchResponse,
    UtilityAccountCreate,
    UtilityAccountResponse,
    UtilityAccountUpdate,
)
from app.services.auth_service import AuthService
from app.services.scrapers.taxonomy import ALL_PROVIDER_IDS, UTILITY_TAXONOMY
from app.services.utility_service import (
    add_utility_account,
    export_bill_history,
    fetch_and_save_bill,
    get_analytics_for_user,
    get_comparison_for_account,
    serialize_account,
    serialize_bill,
)

router = APIRouter()

_manual_fetch_counts: dict[str, int] = defaultdict(int)


def _rate_limit_key(user_id: UUID, account_id: UUID) -> str:
    return f"{user_id}:{account_id}:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"


async def _get_latest_bill_for_account(account_id: UUID, db: AsyncSession) -> UtilityBill | None:
    stmt = (
        select(UtilityBill)
        .where(UtilityBill.utility_account_id == account_id)
        .order_by(UtilityBill.billing_month_key.desc(), UtilityBill.fetched_at.desc())
        .limit(24)
    )
    result = await db.execute(stmt)
    bills = result.scalars().all()
    if not bills:
        return None

    for bill in bills:
        raw = bill.raw_data if isinstance(bill.raw_data, dict) else {}
        if str(raw.get("mode", "")).strip().lower() != "mock":
            return bill

    return bills[0]


@router.get("/taxonomy")
async def get_taxonomy():
    return {
        "taxonomy": UTILITY_TAXONOMY,
        "provider_ids": ALL_PROVIDER_IDS,
    }


@router.get("/accounts", response_model=list[UtilityAccountResponse])
async def list_accounts(
    category: str | None = Query(None),
    property: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(UtilityAccount.user_id == user.id)

    if category:
        stmt = stmt.where(UtilityAccount.category == category)
    if property:
        stmt = stmt.where(UtilityAccount.property_label == property)

    stmt = stmt.order_by(UtilityAccount.category.asc(), UtilityAccount.created_at.desc())
    result = await db.execute(stmt)
    accounts = result.scalars().all()

    payload = []
    for account in accounts:
        latest_bill = await _get_latest_bill_for_account(account.id, db)
        payload.append(serialize_account(account, latest_bill=latest_bill))
    return payload


@router.post("/accounts", response_model=UtilityAccountResponse)
async def create_account(
    body: UtilityAccountCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    try:
        result = await add_utility_account(
            user_id=user.id,
            category=body.category,
            provider_id=body.provider_id,
            reference_number=body.reference_number,
            nickname=body.nickname,
            property_label=body.property_label,
            budget_limit=body.budget_limit,
            split_count=body.split_count,
            db=db,
        )
        return serialize_account(result["account"], latest_bill=result.get("bill"), latest_new_bill=result.get("new_bill", False))
    except HTTPException as exc:
        if exc.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
            return JSONResponse(
                status_code=status.HTTP_202_ACCEPTED,
                content={
                    "status": "saved",
                    "message": "Account saved. Bill will be fetched tonight.",
                },
            )
        raise


@router.patch("/accounts/{account_id}", response_model=UtilityAccountResponse)
async def update_account(
    account_id: UUID,
    body: UtilityAccountUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(UtilityAccount.id == account_id, UtilityAccount.user_id == user.id)
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    updates = body.model_dump(exclude_unset=True)
    for key, value in updates.items():
        if key == "budget_limit" and value is not None:
            setattr(account, key, Decimal(str(value)))
        else:
            setattr(account, key, value)

    await db.commit()
    await db.refresh(account)

    latest_bill = await _get_latest_bill_for_account(account.id, db)
    return serialize_account(account, latest_bill=latest_bill)


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    account_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(UtilityAccount.id == account_id, UtilityAccount.user_id == user.id)
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    await db.delete(account)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/accounts/{account_id}/fetch", response_model=ManualFetchResponse)
async def fetch_now(
    account_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(UtilityAccount.id == account_id, UtilityAccount.user_id == user.id)
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    key = _rate_limit_key(user.id, account_id)
    if _manual_fetch_counts[key] >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum 5 manual refreshes per day for this account. Next reset: midnight.",
        )
    _manual_fetch_counts[key] += 1

    fetch_result = await fetch_and_save_bill(account, db)
    await db.commit()

    if not fetch_result.get("success"):
        if fetch_result.get("error") == "No bill found":
            ptcl_hint = ""
            if account.provider_id in {"PTCL_BB", "PTCL_LANDLINE"}:
                ptcl_hint = (
                    " For PTCL, try entering both identifiers separated by '|': "
                    "MDN|ESN for PTCL Broadband, or PhoneNo|AccountID for PTCL Landline."
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"No current bill was found for reference '{account.reference_number}' on {account.provider_id}. "
                    "The reference may still be correct (for example, if a bill is not issued yet). "
                    f"Please try again later or verify on the provider portal.{ptcl_hint}"
                ),
            )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{account.provider_id} website is currently unavailable. Your account is saved and will sync tonight at 7 AM.",
        )

    bill_payload = serialize_bill(
        fetch_result.get("bill"),
        split_count=account.split_count,
        new_bill=fetch_result.get("new_bill", False),
    )
    return {
        "success": True,
        "new_bill": fetch_result.get("new_bill", False),
        "bill": bill_payload,
        "error": None,
    }


@router.get("/accounts/{account_id}/history", response_model=list[BillComparisonItem])
async def bill_history(
    account_id: UUID,
    months: int = Query(12, ge=1, le=36),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_comparison_for_account(account_id=account_id, user_id=user.id, months=months, db=db)


@router.get("/accounts/{account_id}/export")
async def export_history(
    account_id: UUID,
    format: str = Query("csv"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    content = await export_bill_history(account_id=account_id, user_id=user.id, format=format, db=db)

    account_stmt = select(UtilityAccount).where(UtilityAccount.id == account_id, UtilityAccount.user_id == user.id)
    account_result = await db.execute(account_stmt)
    account = account_result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
    ext = "pdf" if format.lower() == "pdf" else "csv"
    filename = f"{account.provider_id}_{account.reference_number}_{today_str}.{ext}"

    media_type = "application/pdf" if ext == "pdf" else "text/csv"
    headers = {"Content-Disposition": f"attachment; filename=\"{filename}\""}
    return Response(content=content, media_type=media_type, headers=headers)


@router.patch("/bills/{bill_id}/mark-paid")
async def mark_bill_paid(
    bill_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    bill_stmt = select(UtilityBill).where(UtilityBill.id == bill_id, UtilityBill.user_id == user.id)
    bill_result = await db.execute(bill_stmt)
    bill = bill_result.scalar_one_or_none()
    if not bill:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    bill.bill_status = "paid"

    if bill.extracted_item_id:
        item_stmt = select(ExtractedItem).where(ExtractedItem.id == bill.extracted_item_id, ExtractedItem.user_id == user.id)
        item_result = await db.execute(item_stmt)
        item = item_result.scalar_one_or_none()
        if item:
            item.is_resolved = True
            item.resolved_at = datetime.now(timezone.utc)

    await db.commit()
    return {"success": True}


@router.get("/analytics")
async def utility_analytics(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_analytics_for_user(user_id=user.id, db=db)
