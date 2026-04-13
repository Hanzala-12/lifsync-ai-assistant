from __future__ import annotations

from datetime import date

from pydantic import BaseModel


class GroceryRateItemResponse(BaseModel):
    name: str
    unit: str
    min: float
    max: float


class ProvinceRateListResponse(BaseModel):
    province: str
    updatedAt: str
    notes: str
    source: str
    sourceUrl: str | None = None
    items: list[GroceryRateItemResponse]


class GrocerySyncResponse(BaseModel):
    source: str
    sourceUrl: str | None = None
    reportDate: date
    provinceCount: int
    itemCount: int
    insertedOrUpdated: int