from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def safe_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def calc_change_pct(close: float, prev_close: float) -> float:
    if prev_close <= 0:
        return 0.0
    return round(((close - prev_close) / prev_close) * 100, 2)


def calc_rsi(close: pd.Series, period: int = 14) -> float:
    delta = close.diff()
    gain = delta.where(delta > 0, 0).tail(period).mean()
    loss = (-delta.where(delta < 0, 0)).tail(period).mean()
    if loss == 0:
        return 100.0 if gain > 0 else 50.0
    rs = gain / loss
    return float(round(100 - (100 / (1 + rs)), 1))


def calc_atr(df: pd.DataFrame, period: int = 14) -> float:
    try:
        high = df["high"].astype(float)
        low = df["low"].astype(float)
        close = df["close"].astype(float)
        prev_close = close.shift(1)
        tr = np.maximum(
            high - low,
            np.maximum((high - prev_close).abs(), (low - prev_close).abs()),
        )
        return safe_float(tr.tail(period).mean())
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