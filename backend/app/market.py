from __future__ import annotations

import logging
import threading
import time
from typing import Any

import pandas as pd
from vnstock import Market, Reference

from config import (
    ANALYZE_MAX_WORKERS,
    FALLBACK_WATCHLIST,
    INDUSTRY_ICB_LEVEL,
    OHLCV_COUNT,
    RATE_LIMIT_MAX_RETRY,
    RATE_LIMIT_WAIT,
    REQUEST_DELAY,
    RETRY_BASE_DELAY,
    RETRY_MAX_ATTEMPTS,
    UNIVERSE_GROUP,
)

logger = logging.getLogger(__name__)


def call_with_retry(func, *args, **kwargs) -> Any:
    max_attempts = max(RATE_LIMIT_MAX_RETRY, RETRY_MAX_ATTEMPTS)
    for attempt in range(max_attempts + 1):
        try:
            return func(*args, **kwargs)
        except SystemExit as err:
            if attempt >= RATE_LIMIT_MAX_RETRY:
                logger.warning("Rate limit vnstock sau %d lần thử: %s", RATE_LIMIT_MAX_RETRY + 1, err)
                return None
            logger.warning(
                "Rate limit vnstock (lần %d/%d): %s. Chờ %ds để retry.",
                attempt + 1, RATE_LIMIT_MAX_RETRY + 1, err, RATE_LIMIT_WAIT,
            )
            time.sleep(RATE_LIMIT_WAIT)
        except Exception as err:
            if attempt >= RETRY_MAX_ATTEMPTS:
                logger.warning("Gọi vnstock thất bại sau %d lần thử: %s", RETRY_MAX_ATTEMPTS + 1, err)
                return None
            wait = RETRY_BASE_DELAY * (2 ** attempt)
            logger.warning(
                "Lỗi gọi vnstock (lần %d/%d): %s. Chờ %.1fs để retry.",
                attempt + 1, RETRY_MAX_ATTEMPTS + 1, err, wait,
            )
            time.sleep(wait)
    return None


class RateLimiter:
    def __init__(self, min_interval: float = REQUEST_DELAY):
        self.min_interval = min_interval
        self._last_call = 0.0
        self._lock = threading.Lock()

    def wait_if_needed(self) -> None:
        with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_call
            if elapsed < self.min_interval:
                time.sleep(self.min_interval - elapsed)
            self._last_call = time.monotonic()


def get_symbols_by_group(group: str) -> list[str]:
    ref = Reference()
    data = call_with_retry(ref.equity.list_by_group, group=group)

    if data is None:
        logger.warning("Không lấy được danh sách mã nhóm %s (trả về None).", group)
        return []

    try:
        if isinstance(data, pd.Series):
            return data.dropna().astype(str).tolist()
        if isinstance(data, pd.DataFrame):
            if data.empty:
                return []
            col = "symbol" if "symbol" in data.columns else data.columns[0]
            return data[col].dropna().astype(str).tolist()
        return [str(s) for s in list(data) if s]
    except Exception as err:
        logger.warning("Lỗi parse danh sách mã nhóm %s: %s", group, err)
        return []


def get_universe_symbols() -> list[str]:
    symbols = get_symbols_by_group(UNIVERSE_GROUP)
    return symbols if symbols else FALLBACK_WATCHLIST


def get_symbol_industry_map() -> dict[str, str]:
    try:
        from vnstock.explorer.vci import Listing

        listing = Listing()
        df = call_with_retry(listing.symbols_by_industries)
        if df is None or df.empty:
            logger.warning("Không lấy được bảng phân ngành ICB (trả về rỗng).")
            return {}

        filtered = df[(df["icb_level"] == INDUSTRY_ICB_LEVEL) & (df["com_type_code"] == "CT")]
        return dict(zip(filtered["symbol"], filtered["icb_name"]))
    except Exception as err:
        logger.warning("Lỗi lấy bảng phân ngành ICB: %s", err)
        return {}


def get_company_name_map() -> dict[str, str]:
    try:
        from vnstock.explorer.vci import Listing

        listing = Listing()
        df = call_with_retry(listing.symbols_by_industries)
        if df is None or df.empty:
            return {}
        if "organ_name" not in df.columns:
            return {}
        return dict(zip(df["symbol"], df["organ_name"]))
    except Exception as err:
        logger.warning("Lỗi lấy tên công ty: %s", err)
        return {}


def get_ohlcv_data(symbol: str) -> pd.DataFrame | None:
    market = Market()
    return call_with_retry(lambda: market.equity(symbol).ohlcv(count=OHLCV_COUNT, interval="1D"))


def get_trade_date(df: pd.DataFrame) -> Any:
    if df is None or df.empty:
        return None
    try:
        if "time" in df.columns:
            return pd.to_datetime(df["time"].iloc[-1]).date()
        idx = df.index[-1]
        if isinstance(idx, pd.Timestamp):
            return idx.date()
        val = df.iloc[-1].get("date")
        if val is not None:
            return pd.to_datetime(val).date()
    except Exception:
        pass
    return None