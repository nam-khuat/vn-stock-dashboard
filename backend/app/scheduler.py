from __future__ import annotations

import logging
import re
import threading
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert

from config import (
    ANALYZE_MAX_WORKERS,
    FALLBACK_WATCHLIST,
    INDEX_GROUPS,
    REFRESH_SCHEDULE,
    REFRESH_TIMEZONE,
    UNIVERSE_GROUP,
)
from db import Basket, SessionLocal, StockScore, UpdateStatus
from market import (
    RateLimiter,
    get_listing_maps,
    get_ohlcv_data,
    get_symbols_by_group,
    get_trade_date,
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
    """Bỏ dấu tiếng Việt trước khi slug hóa: "Bất động sản" → "bat-dong-san"."""
    ascii_name = unicodedata.normalize("NFKD", name.replace("đ", "d").replace("Đ", "D"))
    ascii_name = ascii_name.encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^A-Za-z0-9]+", "-", ascii_name).strip("-").lower()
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


def _previous_symbols(db, slug: str) -> list[str]:
    """Danh sách mã của rổ ở snapshot gần nhất — dùng khi nguồn vnstock tạm lỗi."""
    basket = db.query(Basket).filter_by(slug=slug).first()
    if basket is None:
        return []
    latest = (
        db.query(func.max(StockScore.snap_day))
        .filter(StockScore.basket_id == basket.id)
        .scalar()
    )
    if latest is None:
        return []
    rows = (
        db.query(StockScore.symbol)
        .filter(StockScore.basket_id == basket.id, StockScore.snap_day == latest)
        .all()
    )
    return [r[0] for r in rows]


def _collect_basket_defs(db) -> tuple[list[dict[str, Any]], dict[str, str], bool]:
    """Trả về (defs, company_map, complete).

    complete=False nghĩa là ít nhất 1 nguồn bị lỗi và ta đã dùng lại dữ liệu cũ →
    KHÔNG được ẩn các rổ "biến mất" (chúng biến mất do lỗi chứ không phải thật).
    """
    defs: list[dict[str, Any]] = []
    complete = True
    group_symbols: dict[str, list[str]] = {}

    for group in INDEX_GROUPS:
        slug = group.lower()
        symbols = list(dict.fromkeys(get_symbols_by_group(group)))
        if not symbols:
            complete = False
            symbols = _previous_symbols(db, slug)
            logger.warning("Nhóm %s lỗi, dùng lại %d mã từ snapshot trước.", group, len(symbols))
        group_symbols[group] = symbols
        defs.append({
            "name": group,
            "kind": "index",
            "source_group": group,
            "icb_name": None,
            "slug": slug,
            "symbols": symbols,
        })

    # Không gọi lại list_by_group(VN100) nếu đã có ở trên.
    universe = group_symbols.get(UNIVERSE_GROUP) or get_symbols_by_group(UNIVERSE_GROUP) or FALLBACK_WATCHLIST
    universe_set = set(universe)
    industry_map, company_map = get_listing_maps()

    if industry_map:
        by_icb: dict[str, list[str]] = {}
        for sym in universe:  # giữ thứ tự của rổ gốc
            icb = industry_map.get(sym)
            if icb:
                by_icb.setdefault(icb, []).append(sym)
        for icb in sorted(by_icb.keys()):
            defs.append({
                "name": icb,
                "kind": "industry",
                "source_group": None,
                "icb_name": icb,
                "slug": _slugify("icb-" + icb),
                "symbols": list(dict.fromkeys(by_icb[icb])),
            })
    else:
        complete = False
        existing = db.query(Basket).filter_by(kind="industry", active=True).order_by(Basket.name).all()
        logger.warning("Bảng ngành ICB lỗi, giữ nguyên %d rổ ngành từ lần trước.", len(existing))
        for b in existing:
            syms = [s for s in _previous_symbols(db, b.slug) if s in universe_set] or _previous_symbols(db, b.slug)
            defs.append({
                "name": b.name,
                "kind": "industry",
                "source_group": None,
                "icb_name": b.icb_name,
                "slug": b.slug,
                "symbols": syms,
            })

    return defs, company_map, complete


def _persist_baskets(db, defs: list[dict[str, Any]], prune: bool) -> dict[str, int]:
    current_slugs = {d["slug"] for d in defs}
    if prune:
        # Ẩn (không xóa) để giữ lịch sử stock_scores.
        db.query(Basket).filter(Basket.slug.not_in(current_slugs)).update(
            {Basket.active: False}, synchronize_session=False
        )

    ids: dict[str, int] = {}
    for d in defs:
        basket = db.query(Basket).filter_by(slug=d["slug"]).first()
        if basket is None:
            # Slug cũ (trước khi bỏ dấu đúng cách) → tìm theo kind+name để giữ id & lịch sử.
            basket = db.query(Basket).filter_by(kind=d["kind"], name=d["name"]).first()
            if basket is not None:
                logger.info("Đổi slug rổ %s: %s → %s", d["name"], basket.slug, d["slug"])
                basket.slug = d["slug"]
        if basket is None:
            basket = Basket(slug=d["slug"])
            db.add(basket)
        basket.name = d["name"]
        basket.kind = d["kind"]
        basket.source_group = d["source_group"]
        basket.icb_name = d["icb_name"]
        basket.active = True
        if d["symbols"]:  # nguồn lỗi & không có dữ liệu cũ → giữ symbol_count cũ
            basket.symbol_count = len(d["symbols"])
        elif basket.symbol_count is None:
            basket.symbol_count = 0
        db.flush()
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
    _flag_stale(results)
    return results


def _flag_stale(results: dict[str, dict[str, Any]]) -> None:
    """Mã không có nến ở phiên mới nhất của thị trường (tạm ngừng GD, hủy niêm yết...)
    → điểm đang tính trên phiên cũ, không so sánh được với các mã khác: bỏ khỏi xếp hạng."""
    dates = [r["trade_date"] for r in results.values() if r.get("trade_date")]
    if not dates:
        return
    latest = max(dates)
    for sym, r in results.items():
        td = r.get("trade_date")
        if td and td < latest:
            r["error"] = f"Không có giao dịch phiên {latest:%d/%m/%Y} (dữ liệu phiên {td:%d/%m/%Y}), không xếp hạng."
            r["score"] = None
            logger.info("Mã %s dữ liệu cũ (%s < %s), bỏ khỏi xếp hạng.", sym, td, latest)


def _persist_scores(
    db,
    defs: list[dict[str, Any]],
    basket_ids: dict[str, int],
    results: dict[str, dict[str, Any]],
    company_map: dict[str, str],
    snap_day: date,
) -> tuple[int, int]:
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
                    "error": r.get("error"),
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
        # Nếu lần quét trước trong ngày đã có dữ liệu tốt cho mã này → giữ nguyên, không ghi đè bằng lỗi.
        stmt_err = pg_insert(StockScore).values(err_rows)
        db.execute(stmt_err.on_conflict_do_nothing(index_elements=["basket_id", "symbol", "snap_day"]))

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

        defs, company_map, complete = _collect_basket_defs(db)
        basket_ids = _persist_baskets(db, defs, prune=complete)

        all_symbols: list[str] = []
        for d in defs:
            all_symbols.extend(d["symbols"])
        union = list(dict.fromkeys(all_symbols))

        logger.info("Quét %d mã duy nhất (union %d rổ).", len(union), len(defs))
        results = _analyze_all(union)

        if union and not results:
            raise RuntimeError(f"Không lấy được dữ liệu cho mã nào trong {len(union)} mã (vnstock lỗi/rate limit?).")

        ok_count, err_count = _persist_scores(db, defs, basket_ids, results, company_map, snap_day)
        note = "" if complete else " (một số nguồn danh sách lỗi, đã dùng lại danh sách cũ)"
        _set_status(db, "ok", message=f"Xong: {len(results)}/{len(union)} mã có dữ liệu, {err_count} dòng lỗi{note}.",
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
    # Nguồn sự thật là lock trong process (1 worker uvicorn), không phải cột status trong DB —
    # nếu process chết giữa chừng, DB có thể kẹt "running" mãi.
    return _refresh_lock.locked()


def _build_trigger() -> CronTrigger:
    return CronTrigger(timezone=ZoneInfo(REFRESH_TIMEZONE), **_parse_cron(REFRESH_SCHEDULE))


def last_scheduled_run(now: datetime | None = None) -> datetime | None:
    """Thời điểm gần nhất (<= now) mà cron lẽ ra đã chạy, tìm trong 8 ngày qua."""
    trigger = _build_trigger()
    now = now or _now_vn()
    cursor = now - timedelta(days=8)
    last = None
    for _ in range(64):
        nxt = trigger.get_next_fire_time(None, cursor)
        if nxt is None or nxt > now:
            break
        last = nxt
        cursor = nxt + timedelta(seconds=1)
    return last


def next_scheduled_run() -> datetime | None:
    try:
        return _build_trigger().get_next_fire_time(None, _now_vn())
    except Exception:
        return None


def _recover_stale_status() -> None:
    """Lúc khởi động chưa có refresh nào chạy → status 'running' trong DB là do lần trước bị kill."""
    db = SessionLocal()
    try:
        st = db.get(UpdateStatus, 1)
        if st is not None and st.status == "running":
            _set_status(db, "error", message="Lần quét trước bị gián đoạn (backend khởi động lại).")
    finally:
        db.close()


def needs_initial_refresh() -> bool:
    """Chỉ quét lúc khởi động nếu đã lỡ lần chạy theo lịch gần nhất (hoặc chưa từng thành công)."""
    db = SessionLocal()
    try:
        st = db.get(UpdateStatus, 1)
        if st is None or not st.last_success:
            return True
        try:
            last_due = last_scheduled_run()
        except Exception as err:
            logger.warning("Không tính được lịch gần nhất: %s", err)
            return st.snap_day != _today_vn()
        return last_due is not None and st.last_success < last_due
    finally:
        db.close()


def start_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        return

    _recover_stale_status()

    def kick():
        try:
            if needs_initial_refresh():
                run_refresh(trigger="khoi dong")
            else:
                logger.info("Dữ liệu đã cập nhật sau lần chạy theo lịch gần nhất, bỏ qua quét khởi động.")
        except Exception as err:
            logger.warning("Kick cập nhật lúc khởi động lỗi: %s", err)

    _scheduler = BackgroundScheduler(timezone=ZoneInfo(REFRESH_TIMEZONE))
    try:
        _scheduler.add_job(run_refresh, _build_trigger(), kwargs={"trigger": "schedule"})
    except Exception as err:
        logger.warning("Không parse được REFRESH_SCHEDULE=%s: %s", REFRESH_SCHEDULE, err)

    _scheduler.start()

    threading.Thread(target=kick, daemon=True).start()


def stop_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
