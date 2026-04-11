from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.report import MonthlyReportResponse
from app.services.auth_service import AuthService
from app.services.report_service import ReportService

router = APIRouter()


@router.get("/", response_model=MonthlyReportResponse)
async def get_monthly_report(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    report = await ReportService.get_or_generate_monthly_report(db, user.id, month, year)
    return report


@router.get("/latest", response_model=MonthlyReportResponse)
async def get_latest_monthly_report(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    now = datetime.now(timezone.utc)
    if now.month == 1:
        month = 12
        year = now.year - 1
    else:
        month = now.month - 1
        year = now.year
    report = await ReportService.get_or_generate_monthly_report(db, user.id, month, year)
    return report
