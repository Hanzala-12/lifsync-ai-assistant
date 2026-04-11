import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict


class MonthlyReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    month: int
    year: int
    total_amount: Decimal
    report_data: dict[str, Any]
    ai_summary: str
    generated_at: datetime
    created_at: datetime
