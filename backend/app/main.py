from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from config import CORS_ORIGINS
from db import Basket, StockScore, UpdateStatus, get_db, init_db
from schemas import BasketOut, BasketStocksOut, RefreshOut, StatusOut, StockOut
from scheduler import is_running, run_refresh, start_scheduler, stop_scheduler

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title="VN Stock Dashboard API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/baskets", response_model=list[BasketOut])
def list_baskets(db: Session = Depends(get_db)):
    baskets = db.query(Basket).all()
    def sort_key(b: Basket):
        return (0 if b.kind == "index" else 1, 0 if b.name == "VN30" else 1, b.name)
    baskets.sort(key=sort_key)
    return baskets


@app.get("/api/baskets/{basket_id}/stocks", response_model=BasketStocksOut)
def basket_stocks(basket_id: int, db: Session = Depends(get_db)):
    basket = db.get(Basket, basket_id)
    if basket is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy rổ")

    latest = (
        db.query(StockScore.snap_day)
        .filter(StockScore.basket_id == basket_id)
        .order_by(StockScore.snap_day.desc())
        .first()
    )
    if latest is None:
        return BasketStocksOut(basket_id=basket.id, basket_name=basket.name, stocks=[])

    status = db.get(UpdateStatus, 1)
    rows = (
        db.query(StockScore)
        .filter(StockScore.basket_id == basket_id, StockScore.snap_day == latest[0])
        .order_by(
            StockScore.score.desc().nulls_last(),
            StockScore.change_pct.desc().nulls_last(),
        )
        .all()
    )
    return BasketStocksOut(
        basket_id=basket.id,
        basket_name=basket.name,
        snap_day=latest[0],
        updated_at=status.last_success if status else None,
        stocks=[_to_stock_out(r) for r in rows],
    )


def _to_stock_out(r: StockScore) -> StockOut:
    return StockOut(
        symbol=r.symbol, company_name=r.company_name, trade_date=r.trade_date,
        open=r.open, high=r.high, low=r.low, close=r.close, change=r.change,
        change_pct=r.change_pct, volume=r.volume, avg_vol_10=r.avg_vol_10,
        vol_vs_avg10=r.vol_vs_avg10, ma20=r.ma20, rsi_14=r.rsi_14,
        above_ma20=r.above_ma20, score=r.score, score_max=r.score_max,
        score_breakdown=r.score_breakdown, trend_5d=r.trend_5d,
        support_20d=r.support_20d, resistance_20d=r.resistance_20d,
        atr14=r.atr14, buy_zone=r.buy_zone, stop_loss=r.stop_loss,
        target=r.target, error=r.error,
    )


@app.post("/api/refresh", response_model=RefreshOut)
def refresh():
    if is_running():
        return RefreshOut(status="running")

    def worker():
        run_refresh(trigger="thu cong")

    threading.Thread(target=worker, daemon=True).start()
    return RefreshOut(status="running")


@app.get("/api/status", response_model=StatusOut)
def status(db: Session = Depends(get_db)):
    st = db.get(UpdateStatus, 1)
    if st is None:
        return StatusOut(status="idle")
    return StatusOut(
        status=st.status,
        last_success=st.last_success,
        last_try=st.last_try,
        snap_day=st.snap_day,
        message=st.message,
    )