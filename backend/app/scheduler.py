from __future__ import annotations

import logging
import re
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy.dialects.postgresql import insert as pg_insert

from config import ANALYZE_MAX_WORKERS, INDEX_GROUPS, REFRESH_SCHEDULE, REFRESH_TIMEZONE
from db import Basket, SessionLocal, StockScore, UpdateStatus
from market import (
    RateLimiter,
    get_company_name_map,
    get_ohlcv_data,
    get_symbol_industry_map,
    get_symbols_by_group,
    get_trade_date,
    get_universe_symbols,
)
from scoring import analyze_stock

logger = logging.getLogger(__name__)

_refresh_lock = threading.Lock()
_scheduler: BackgroundScheduler | None = None

_index_fields = [
    "open", "high", "low", "close", "change", "change_pct", "volume",
    "avg_vol_10", "vol_vs_avg10", "ma20", "rsi_14", "above_ma20",
    "score", "score_max", "score_breakdown", "trend_5d",
    "support_20d", "resistance_20d", "atr14", "buy_zone", "stop_loss", "target",
]


def _slugify(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "-", name).strip("-").lower()
    return s or "basket"


def _now_vn() -> datetime:
    return datetime.now(ZoneInfo(REFRESH_TIMEZONE))


def _today_vn() -> date:
    return _now_vn().date()


def _parse_cron(expr: str) -> dict[str, str]:
    parts = expr.split()
    if len(parts) != 5:
        raise ValueError(f"Cron biểu thức không hợp lệ: {expr}")
    return {
        "minute": parts[0],
        "hour": parts[1],
        "day": parts[2],
        "month": parts[3],
        "day_of_week": parts[4],
    }


def _set_status(db, status: str, message: str | None = None, snap_day: date | None = None, last_success: datetime | None = None) -> None:
    st = db.get(UpdateStatus, 1)
    if st is None:
        st = UpdateStatus(id=1)
        db.add(st)
    st.status = status
    st.last_try = datetime.now(timezone.utc)
    if message is not None:
        st.message = message
    if snap_day is not None:
        st.snap_day = snap_day
    if last_success is not None:
        st.last_success = last_success
    db.commit()


def _collect_basket_defs() -> tuple[list[dict[str, Any]], set[str]]:
    defs: list[dict[str, Any]] = []

    for group in INDEX_GROUPS:
        symbols = get_symbols_by_group(group)
        if not symbols:
            symbols = []
        defs.append({
            "name": group,
            "kind": "index",
            "source_group": group,
            "icb_name": None,
            "slug": group.lower(),
            "symbols": list(dict.fromkeys(symbols)),
        })

    universe = get_universe_symbols()
    universe_set = set(universe)
    industry_map = get_symbol_industry_map()

    by_icb: dict[str, list[str]] = {}
    for sym, icb in industry_map.items():
        if sym in universe_set:
            by_icb.setdefault(icb, []).append(sym)

    for icb in sorted(by_icb.keys()):
        syms = list(dict.fromkeys(by_icb[icb]))
        defs.append({
            "name": icb,
            "kind": "industry",
            "source_group": None,
            "icb_name": icb,
            "slug": _slugify("icb-" + icb),
            "symbols": syms,
        })

    return defs, universe_set


def _persist_baskets(db, defs: list[dict[str, Any]]) -> dict[str, int]:
    current_slugs = {d["slug"] for d in defs}
    db.query(Basket).filter(Basket.slug.not_in(current_slugs)).delete(synchronize_session=False)

    ids: dict[str, int] = {}
    for d in defs:
        basket = db.query(Basket).filter_by(slug=d["slug"]).first()
        if basket is None:
            basket = Basket(
                name=d["name"], kind=d["kind"], source_group=d["source_group"],
                icb_name=d["icb_name"], slug=d["slug"], symbol_count=len(d["symbols"]),
            )
            db.add(basket)
            db.flush()
        else:
            basket.name = d["name"]
            basket.kind = d["kind"]
            basket.source_group = d["source_group"]
            basket.icb_name = d["icb_name"]
            basket.symbol_count = len(d["symbols"])
        ids[d["slug"]] = basket.id
    db.commit()
    return ids


def _analyze_one(symbol: str, limiter: RateLimiter) -> dict[str, Any] | None:
    limiter.wait_if_needed()
    df = get_ohlcv_data(symbol)
    analysis = analyze_stock(df)
    if not analysis:
        return None
    analysis["symbol"] = symbol
    analysis["trade_date"] = get_trade_date(df)
    return analysis


def _analyze_all(symbols: list[str]) -> dict[str, dict[str, Any]]:
    limiter = RateLimiter()
    results: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=ANALYZE_MAX_WORKERS) as pool:
        futures = {pool.submit(_analyze_one, sym, limiter): sym for sym in symbols}
        for fut in as_completed(futures):
            sym = futures[fut]
            try:
                analysis = fut.result()
                if analysis:
                    results[sym] = analysis
            except Exception as err:
                logger.warning("Lỗi phân tích mã %s: %s", sym, err)
    return results


def _persist_scores(db, defs: list[dict[str, Any]], basket_ids: dict[str, int], results: dict[str, dict[str, Any]], snap_day: date) -> tuple[int, int]:
    company_map = get_company_name_map()
    ok_rows: list[dict[str, Any]] = []
    err_rows: list[dict[str, Any]] = []

    for d in defs:
        bid = basket_ids[d["slug"]]
        kind = d["kind"]
        for sym in d["symbols"]:
            company = company_map.get(sym)
            if sym in results:
                r = results[sym]
                values: dict[str, Any] = {
                    "symbol": sym,
                    "company_name": company,
                    "trade_date": r.get("trade_date") or snap_day,
                    "snap_day": snap_day,
                    "basket_id": bid,
                    "kind": kind,
                    "error": None,
                }
                for f in _index_fields:
                    values[f] = r.get(f)
                ok_rows.append(values)
            else:
                err_rows.append({
                    "symbol": sym,
                    "company_name": company,
                    "trade_date": snap_day,
                    "snap_day": snap_day,
                    "basket_id": bid,
                    "kind": kind,
                    "error": "Không lấy được dữ liệu cho mã này",
                })

    if ok_rows:
        stmt = pg_insert(StockScore).values(ok_rows)
        set_cols = {c: stmt.excluded[c] for c in ok_rows[0] if c not in ("basket_id", "symbol", "snap_day")}
        db.execute(stmt.on_conflict_do_update(index_elements=["basket_id", "symbol", "snap_day"], set_=set_cols))

    if err_rows:
        stmt_err = pg_insert(StockScore).values(err_rows)
        set_cols_err = {c: stmt_err.excluded[c] for c in err_rows[0] if c not in ("basket_id", "symbol", "snap_day")}
        db.execute(stmt_err.on_conflict_do_update(index_elements=["basket_id", "symbol", "snap_day"], set_=set_cols_err))

    db.commit()
    return len(ok_rows), len(err_rows)


def run_refresh(trigger: str = "thu cong") -> bool:
    if not _refresh_lock.acquire(blocking=False):
        logger.info("Refresh đang chạy, bỏ qua lệnh mới (%s).", trigger)
        return False

    db = SessionLocal()
    snap_day = _today_vn()
    try:
        _set_status(db, "running", message=f"Bắt đầu quét ({trigger})", snap_day=snap_day)

        defs, _universe = _collect_basket_defs()
        basket_ids = _persist_baskets(db, defs)

        all_symbols: list[str] = []
        for d in defs:
            all_symbols.extend(d["symbols"])
        union = list(dict.fromkeys(all_symbols))

        logger.info("Quét %d mã duy nhất (union %d rổ).", len(union), len(defs))
        results = _analyze_all(union)

        ok_count, err_count = _persist_scores(db, defs, basket_ids, results, snap_day)
        _set_status(db, "ok", message=f"Xong: {ok_count} dòng ok, {err_count} dòng lỗi, {len(union)} mã duy nhất.",
                    snap_day=snap_day, last_success=datetime.now(timezone.utc))
        logger.info("Refresh hoàn tất: %d ok, %d err.", ok_count, err_count)
        return True
    except Exception as err:
        logger.exception("Refresh lỗi: %s", err)
        try:
            _set_status(db, "error", message=str(err), snap_day=snap_day)
        except Exception:
            pass
        return False
    finally:
        db.close()
        _refresh_lock.release()


def is_running() -> bool:
    db = SessionLocal()
    try:
        st = db.get(UpdateStatus, 1)
        return bool(st and st.status == "running")
    finally:
        db.close()


def needs_initial_refresh() -> bool:
    db = SessionLocal()
    try:
        st = db.get(UpdateStatus, 1)
        if st is None or st.status == "error" or not st.last_success:
            return True
        latest = (
            db.query(StockScore.trade_date)
            .order_by(StockScore.trade_date.desc())
            .first()
        )
        if latest is None or latest[0] != date.today():
            return True
        if st.snap_day != _today_vn():
            return True
        return False
    finally:
        db.close()


def start_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        return

    def kick():
        try:
            if needs_initial_refresh():
                run_refresh(trigger="khoi dong")
        except Exception as err:
            logger.warning("Kick cập nhật lúc khởi động lỗi: %s", err)

    _scheduler = BackgroundScheduler(timezone=ZoneInfo(REFRESH_TIMEZONE))
    try:
        cron = _parse_cron(REFRESH_SCHEDULE)
        trigger = CronTrigger(timezone=ZoneInfo(REFRESH_TIMEZONE), **cron)
        _scheduler.add_job(run_refresh, trigger, kwargs={"trigger": "schedule"})
    except Exception as err:
        logger.warning("Không parse được REFRESH_SCHEDULE=%s: %s", REFRESH_SCHEDULE, err)

    _scheduler.start()

    threading.Thread(target=kick, daemon=True).start()


def stop_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None