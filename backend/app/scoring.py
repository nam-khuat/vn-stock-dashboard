from __future__ import annotations

import logging
from typing import Any

import pandas as pd

from indicators import calc_change_pct, calc_levels, calc_rsi
from utils import safe_float

logger = logging.getLogger(__name__)


def analyze_stock(df: pd.DataFrame) -> dict[str, Any] | None:
    if df is None or df.empty or len(df) < 10:
        return None

    latest = df.iloc[-1]
    prev = df.iloc[-2]

    close_price = safe_float(latest.get("close", 0))
    prev_close = safe_float(prev.get("close", 0))
    if prev_close <= 0:
        return None

    change_pct = calc_change_pct(close_price, prev_close)
    change = round(close_price - prev_close, 2)
    volume = safe_float(latest.get("volume", 0))
    open_price = safe_float(latest.get("open", 0))
    high_price = safe_float(latest.get("high", 0))
    low_price = safe_float(latest.get("low", 0))

    vol_series = df["volume"].tail(10)
    avg_vol_10 = safe_float(vol_series.mean())
    vol_ratio = round(volume / avg_vol_10, 2) if avg_vol_10 > 0 else 1.0

    ma20 = safe_float(df["close"].tail(20).mean())
    above_ma20 = bool(close_price > ma20)

    rsi_14 = calc_rsi(df["close"])

    score = 0
    score_breakdown: dict[str, int] = {}

    if change_pct >= 2.5:
        score += 3
        score_breakdown["price"] = 3
    elif change_pct > 0:
        score += 2
        score_breakdown["price"] = 2
    else:
        score_breakdown["price"] = 0

    if vol_ratio >= 1.5:
        score += 3
        score_breakdown["liquidity"] = 3
    elif vol_ratio >= 1.2:
        score += 2
        score_breakdown["liquidity"] = 2
    else:
        score_breakdown["liquidity"] = 0

    if above_ma20:
        score += 2
        score_breakdown["trend"] = 2
    else:
        score_breakdown["trend"] = 0

    if 48 <= rsi_14 <= 72:
        score += 2
        score_breakdown["momentum"] = 2
    else:
        score_breakdown["momentum"] = 0

    result: dict[str, Any] = {
        "close": close_price,
        "change": change,
        "change_pct": change_pct,
        "volume": volume,
        "open": open_price,
        "high": high_price,
        "low": low_price,
        "avg_vol_10": round(avg_vol_10, 2),
        "vol_vs_avg10": f"{vol_ratio}x",
        "ma20": round(ma20, 2),
        "above_ma20": above_ma20,
        "rsi_14": rsi_14,
        "score": score,
        "score_max": 10,
        "score_breakdown": score_breakdown,
        "trend_5d": [safe_float(c) for c in df["close"].tail(5).tolist()],
    }
    result.update(calc_levels(df, close_price))
    return result