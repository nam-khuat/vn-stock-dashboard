from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from pydantic import BaseModel


class BasketOut(BaseModel):
    id: int
    name: str
    kind: str
    slug: str
    symbol_count: int


class StockOut(BaseModel):
    symbol: str
    company_name: Optional[str] = None
    trade_date: Optional[date] = None
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    close: Optional[float] = None
    change: Optional[float] = None
    change_pct: Optional[float] = None
    volume: Optional[float] = None
    avg_vol_10: Optional[float] = None
    vol_vs_avg10: Optional[str] = None
    ma20: Optional[float] = None
    rsi_14: Optional[float] = None
    above_ma20: Optional[bool] = None
    score: Optional[int] = None
    score_max: Optional[int] = None
    score_breakdown: Optional[dict[str, Any]] = None
    trend_5d: Optional[list[float]] = None
    support_20d: Optional[float] = None
    resistance_20d: Optional[float] = None
    atr14: Optional[float] = None
    buy_zone: Optional[list[float]] = None
    stop_loss: Optional[float] = None
    target: Optional[float] = None
    error: Optional[str] = None


class BasketStocksOut(BaseModel):
    basket_id: int
    basket_name: str
    snap_day: Optional[date] = None
    updated_at: Optional[datetime] = None
    stocks: list[StockOut]


class StatusOut(BaseModel):
    status: str
    last_success: Optional[datetime] = None
    last_try: Optional[datetime] = None
    snap_day: Optional[date] = None
    message: Optional[str] = None
    next_run: Optional[datetime] = None
    cooldown_until: Optional[datetime] = None


class RefreshOut(BaseModel):
    status: str
    retry_after: Optional[int] = None


class HistoryPoint(BaseModel):
    snap_day: date
    trade_date: Optional[date] = None
    close: Optional[float] = None
    change_pct: Optional[float] = None
    score: Optional[int] = None


class StockHistoryOut(BaseModel):
    symbol: str
    points: list[HistoryPoint]