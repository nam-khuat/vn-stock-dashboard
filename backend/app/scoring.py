from __future__ import annotations

import logging
from typing import Any

import pandas as pd

from indicators import calc_levels, calc_rsi
from utils import safe_float

logger = logging.getLogger(__name__)

# Phiên bản công thức — tăng khi đổi luật chấm để biết snapshot nào tính theo luật nào.
# v1: port nguyên từ n8n. v2: RSI/ATR Wilder, KL so với tb10 phiên TRƯỚC, thanh khoản
#     chỉ cộng khi giá tăng, so ngưỡng bằng giá trị chưa làm tròn, MA20 cần đủ 20 phiên.
SCORE_VERSION = 2

MA_PERIOD = 20
VOL_AVG_PERIOD = 10
RSI_PERIOD = 14
MIN_BARS = 2  # tối thiểu để có change_pct; các tiêu chí khác tự bỏ qua nếu thiếu dữ liệu

PRICE_STRONG_PCT = 2.5
VOL_STRONG = 1.5
VOL_WARM = 1.2
RSI_LOW, RSI_HIGH = 48.0, 72.0


def score_components(
    change_pct: float,
    vol_ratio: float | None,
    above_ma20: bool | None,
    rsi_14: float | None,
) -> dict[str, int]:
    """Chấm 4 tiêu chí (tổng tối đa 10). Nhận giá trị CHƯA làm tròn."""
    price = 3 if change_pct >= PRICE_STRONG_PCT else 2 if change_pct > 0 else 0

    # Khối lượng chỉ là tín hiệu tốt khi xác nhận phiên tăng (dòng tiền mua vào).
    # KL đột biến ở phiên giảm/đứng = áp lực bán/phân phối → không cộng điểm.
    liquidity = 0
    if vol_ratio is not None and change_pct > 0:
        liquidity = 3 if vol_ratio >= VOL_STRONG else 2 if vol_ratio >= VOL_WARM else 0

    trend = 2 if above_ma20 else 0
    momentum = 2 if rsi_14 is not None and RSI_LOW <= rsi_14 <= RSI_HIGH else 0
    return {"price": price, "liquidity": liquidity, "trend": trend, "momentum": momentum}


def analyze_stock(df: pd.DataFrame) -> dict[str, Any] | None:
    if df is None or df.empty or len(df) < MIN_BARS:
        return None

    close_s = df["close"].astype(float)
    vol_s = df["volume"].astype(float)
    latest = df.iloc[-1]

    close_price = safe_float(latest.get("close", 0))
    prev_close = safe_float(close_s.iloc[-2])
    if prev_close <= 0 or close_price <= 0:
        return None

    change = close_price - prev_close
    change_pct = change / prev_close * 100
    volume = safe_float(latest.get("volume", 0))

    # Trung bình KL của 10 phiên TRƯỚC phiên hiện tại (không gồm hôm nay, nếu không
    # phiên đột biến tự kéo trung bình lên → tỷ lệ bị đánh giá thấp).
    prev_vols = vol_s.iloc[:-1].tail(VOL_AVG_PERIOD)
    avg_vol_10 = safe_float(prev_vols.mean()) if len(prev_vols) else 0.0
    vol_ratio = volume / avg_vol_10 if avg_vol_10 > 0 else None

    ma20 = safe_float(close_s.tail(MA_PERIOD).mean()) if len(close_s) >= MA_PERIOD else None
    above_ma20 = bool(close_price > ma20) if ma20 is not None else None

    rsi_14 = calc_rsi(close_s, RSI_PERIOD)

    breakdown = score_components(change_pct, vol_ratio, above_ma20, rsi_14)

    result: dict[str, Any] = {
        "close": close_price,
        "change": round(change, 2),
        "change_pct": round(change_pct, 2),
        "volume": volume,
        "open": safe_float(latest.get("open", 0)),
        "high": safe_float(latest.get("high", 0)),
        "low": safe_float(latest.get("low", 0)),
        "avg_vol_10": round(avg_vol_10, 2),
        "vol_vs_avg10": f"{round(vol_ratio, 2)}x" if vol_ratio is not None else None,
        "ma20": round(ma20, 2) if ma20 is not None else None,
        "above_ma20": above_ma20,
        "rsi_14": rsi_14,
        "score": sum(breakdown.values()),
        "score_max": 10,
        "score_breakdown": {**breakdown, "v": SCORE_VERSION},
        "trend_5d": [safe_float(c) for c in close_s.tail(5).tolist()],
    }
    result.update(calc_levels(df, close_price))
    return result
