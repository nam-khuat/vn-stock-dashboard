from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Double,
    ForeignKey,
    Integer,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from config import DATABASE_URL

engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=10, max_overflow=20)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Basket(Base):
    __tablename__ = "baskets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    source_group: Mapped[str | None] = mapped_column(Text, nullable=True)
    icb_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    slug: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    symbol_count: Mapped[int] = mapped_column(Integer, default=0)


class StockScore(Base):
    __tablename__ = "stock_scores"
    __table_args__ = (UniqueConstraint("basket_id", "symbol", "snap_day"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    symbol: Mapped[str] = mapped_column(Text, nullable=False)
    company_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    trade_date: Mapped[date] = mapped_column(Date, nullable=False)
    snap_day: Mapped[date] = mapped_column(Date, nullable=False)
    basket_id: Mapped[int] = mapped_column(Integer, ForeignKey("baskets.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    open: Mapped[float | None] = mapped_column(Double, nullable=True)
    high: Mapped[float | None] = mapped_column(Double, nullable=True)
    low: Mapped[float | None] = mapped_column(Double, nullable=True)
    close: Mapped[float | None] = mapped_column(Double, nullable=True)
    change: Mapped[float | None] = mapped_column(Double, nullable=True)
    change_pct: Mapped[float | None] = mapped_column(Double, nullable=True)
    volume: Mapped[float | None] = mapped_column(Double, nullable=True)
    avg_vol_10: Mapped[float | None] = mapped_column(Double, nullable=True)
    vol_vs_avg10: Mapped[str | None] = mapped_column(Text, nullable=True)
    ma20: Mapped[float | None] = mapped_column(Double, nullable=True)
    rsi_14: Mapped[float | None] = mapped_column(Double, nullable=True)
    above_ma20: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    score_max: Mapped[int | None] = mapped_column(Integer, nullable=True)
    score_breakdown: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    trend_5d: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    support_20d: Mapped[float | None] = mapped_column(Double, nullable=True)
    resistance_20d: Mapped[float | None] = mapped_column(Double, nullable=True)
    atr14: Mapped[float | None] = mapped_column(Double, nullable=True)
    buy_zone: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    stop_loss: Mapped[float | None] = mapped_column(Double, nullable=True)
    target: Mapped[float | None] = mapped_column(Double, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UpdateStatus(Base):
    __tablename__ = "update_status"

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, default=1)
    last_success: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_try: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(Text, default="idle")
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    snap_day: Mapped[date | None] = mapped_column(Date, nullable=True)


def init_db() -> None:
    Base.metadata.create_all(engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()