from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from utils import safe_float


def calc_change_pct(close: float, prev_close: float) -> float:
    if prev_close <= 0:
        return 0.0
    return round(((close - prev_close) / prev_close) * 100, 2)


def _wilder_mean(values: pd.Series, period: int) -> float | None:
    """Trung bình làm mượt Wilder (RMA): seed = SMA `period` giá trị đầu, sau đó
    avg = (avg_prev * (period - 1) + x) / period. Đây là cách RSI/ATR chuẩn (TradingView,
    bảng điện) tính. Trả None nếu chưa đủ dữ liệu."""
    vals = values.dropna().astype(float).tolist()
    if len(vals) < period:
        return None
    avg = sum(vals[:period]) / period
    for x in vals[period:]:
        avg = (avg * (period - 1) + x) / period
    return avg


def calc_rsi(close: pd.Series, period: int = 14) -> float | None:
    """RSI chuẩn Wilder. Cần ≥ period+1 giá đóng cửa; càng nhiều phiên càng hội tụ
    (≥ ~100 phiên thì sai số < 0.1 so với bảng điện)."""
    delta = close.astype(float).diff().iloc[1:]
    if len(delta) < period:
        return None
    avg_gain = _wilder_mean(delta.clip(lower=0), period)
    avg_loss = _wilder_mean((-delta).clip(lower=0), period)
    if avg_gain is None or avg_loss is None:
        return None
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    rs = avg_gain / avg_loss
    return float(round(100 - (100 / (1 + rs)), 1))


def calc_atr(df: pd.DataFrame, period: int = 14) -> float:
    """ATR chuẩn Wilder trên True Range (bỏ phiên đầu vì chưa có prev_close)."""
    try:
        high = df["high"].astype(float)
        low = df["low"].astype(float)
        prev_close = df["close"].astype(float).shift(1)
        tr = np.maximum(high - low, np.maximum((high - prev_close).abs(), (low - prev_close).abs())).iloc[1:]
        atr = _wilder_mean(tr, period)
        if atr is None:  # ít phiên: dùng trung bình đơn giản những gì có
            atr = safe_float(tr.mean())
        return safe_float(atr)
    except Exception:
        return 0.0


def calc_levels(df: pd.DataFrame, close_price: float) -> dict[str, Any]:
    try:
        support_20d = safe_float(df["low"].tail(20).min())
        resistance_20d = safe_float(df["high"].tail(20).max())
        atr14 = calc_atr(df, 14)
        ma10 = safe_float(df["close"].tail(10).mean())

        ma10_floor = min(ma10, close_price)
        buy_zone_low = round(max(close_price - 1.0 * atr14, ma10_floor), 2)
        buy_zone_high = round(close_price + 0.25 * atr14, 2)

        if buy_zone_low >= buy_zone_high:
            buy_zone_low = round(close_price * 0.98, 2)

        stop_loss = round(buy_zone_low - 1.5 * atr14, 2)
        target_short_term = round(close_price + (2.5 * atr14), 2)
        target = max(target_short_term, resistance_20d)

        return {
            "support_20d": round(support_20d, 2),
            "resistance_20d": round(resistance_20d, 2),
            "atr14": round(atr14, 2),
            "buy_zone": [buy_zone_low, buy_zone_high],
            "stop_loss": stop_loss,
            "target": target,
        }
    except Exception:
        return {}