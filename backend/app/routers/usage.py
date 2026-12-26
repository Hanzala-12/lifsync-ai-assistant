from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from datetime import datetime, date, timezone
from dateutil.relativedelta import relativedelta
from typing import List

from app.database import get_db
from app.models.user import User
from app.services.auth_service import AuthService
from app.core.ai_quota import QUOTA_MARKER
from app.models.ai_usage import AIUsage
from pydantic import BaseModel

router = APIRouter()

# COST_ESTIMATE: Rate is approximate. Update USD_PKR_RATE
# in config when exchange rate changes significantly.
USD_PKR_RATE = 280.0
COST_PER_MILLION_TOKENS_USD = 3.0

class MonthlyUsage(BaseModel):
    month: str
    tokens: int
    requests: int

class TokenUsageResponse(BaseModel):
    current_month_tokens: int
    current_month_cost_pkr_estimate: float
    total_tokens_all_time: int
    monthly_breakdown: List[MonthlyUsage]

@router.get("/tokens", response_model=TokenUsageResponse)
async def get_token_usage(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    now = datetime.now(timezone.utc)
    current_month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    # Total tokens all time
    total_stmt = select(
        func.sum(AIUsage.prompt_tokens + AIUsage.completion_tokens)
    ).where(AIUsage.user_id == user.id, AIUsage.model != QUOTA_MARKER)
    total_result = await db.scalar(total_stmt)
    total_tokens_all_time = total_result or 0

    # Monthly breakdown (last 6 months including current)
    # We'll calculate the limits
    six_months_ago = current_month_start - relativedelta(months=5)
    
    monthly_stmt = (
        select(
            func.date_trunc('month', AIUsage.created_at).label('month_start'),
            func.sum(AIUsage.prompt_tokens + AIUsage.completion_tokens).label('total_tokens'),
            func.count(AIUsage.id).label('total_requests')
        )
        .where(AIUsage.user_id == user.id, AIUsage.model != QUOTA_MARKER)
        .where(AIUsage.created_at >= six_months_ago)
        .group_by('month_start')
        .order_by('month_start')
    )
    
    monthly_result = await db.execute(monthly_stmt)
    records = monthly_result.all()
    
    # Fill in all 6 months so chart has full data
    breakdown_map = {}
    for i in range(6):
        dt = current_month_start - relativedelta(months=i)
        key = dt.strftime("%Y-%m")
        breakdown_map[key] = MonthlyUsage(month=key, tokens=0, requests=0)
        
    for r in records:
        dt = r.month_start
        if dt:
            key = dt.strftime("%Y-%m")
            if key in breakdown_map:
                breakdown_map[key].tokens = int(r.total_tokens or 0)
                breakdown_map[key].requests = int(r.total_requests or 0)
                
    # Convert to list sorted chronologically
    monthly_breakdown = sorted(list(breakdown_map.values()), key=lambda x: x.month)
    
    # Current month tokens
    current_month_key = current_month_start.strftime("%Y-%m")
    current_month_tokens = breakdown_map[current_month_key].tokens if current_month_key in breakdown_map else 0
    current_month_cost_pkr_estimate = (current_month_tokens / 1_000_000.0) * COST_PER_MILLION_TOKENS_USD * USD_PKR_RATE
    
    return TokenUsageResponse(
        current_month_tokens=current_month_tokens,
        current_month_cost_pkr_estimate=round(current_month_cost_pkr_estimate, 2),
        total_tokens_all_time=total_tokens_all_time,
        monthly_breakdown=monthly_breakdown
    )
