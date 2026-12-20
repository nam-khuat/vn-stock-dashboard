"""Test công thức score. Chạy: cd backend/app && python ../tests/test_scoring.py
(hoặc pytest nếu có). Không gọi mạng."""
from __future__ import annotations

import os
import sys

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "app"))

from indicators import calc_atr, calc_rsi  # noqa: E402
from scoring import analyze_stock, score_components  # noqa: E402


def make_df(closes, volumes=None, spread=0.5):
    n = len(closes)
    volumes = volumes or [1_000_000] * n
    return pd.DataFrame({
        "time": pd.date_range("2026-01-01", periods=n, freq="B"),
        "open": closes,
        "high": [c + spread for c in closes],
        "low": [c - spread for c in closes],
        "close": closes,
        "volume": volumes,
    })


def test_rsi_wilder_reference():
    # Bộ dữ liệu kinh điển của Wilder (New Concepts in Technical Trading Systems):
    # RSI14 sau 15 giá đóng cửa đầu tiên = 70.53 (seed SMA), các phiên sau làm mượt Wilder.
    closes = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08,
              45.89, 46.03, 45.61, 46.28, 46.28]
    assert abs(calc_rsi(pd.Series(closes)) - 70.5) < 0.1
    closes2 = closes + [46.00]
    assert abs(calc_rsi(pd.Series(closes2)) - 66.2) < 0.2


def test_rsi_edge_cases():
    assert calc_rsi(pd.Series([10.0] * 5)) is None          # thiếu dữ liệu
    assert calc_rsi(pd.Series([float(i) for i in range(1, 30)])) == 100.0  # chỉ tăng
    assert calc_rsi(pd.Series([10.0] * 30)) == 50.0           # đi ngang


def test_atr_wilder_constant_range():
    df = make_df([10.0] * 40, spread=0.5)  # TR luôn = 1.0
    assert abs(calc_atr(df) - 1.0) < 1e-9


def test_vol_ratio_excludes_today():
    closes = [10.0] * 30 + [10.3]
    vols = [1_000_000] * 30 + [2_000_000]
    r = analyze_stock(make_df(closes, vols))
    assert r["vol_vs_avg10"] == "2.0x", r["vol_vs_avg10"]   # v1 ra 1.82x
    assert r["avg_vol_10"] == 1_000_000


def test_volume_on_down_day_scores_zero():
    b = score_components(change_pct=-3.0, vol_ratio=3.0, above_ma20=True, rsi_14=60)
    assert b["liquidity"] == 0 and b["price"] == 0
    b = score_components(change_pct=0.0, vol_ratio=3.0, above_ma20=True, rsi_14=60)
    assert b["liquidity"] == 0


def test_thresholds_use_unrounded_values():
    assert score_components(2.4999, None, None, None)["price"] == 2
    assert score_components(1.0, 1.4999, None, None)["liquidity"] == 2
    assert score_components(1.0, 1.5, None, None)["liquidity"] == 3


def test_ma20_requires_20_bars():
    r = analyze_stock(make_df([10.0 + i * 0.1 for i in range(12)]))
    assert r["ma20"] is None and r["above_ma20"] is None
    assert r["score_breakdown"]["trend"] == 0


def test_max_score_breakout():
    # Xu hướng tăng đều có điều chỉnh nhẹ, phiên cuối +3% với KL gấp đôi.
    closes = []
    c = 20.0
    for i in range(60):
        c *= 1.006 if i % 3 else 0.995
        closes.append(round(c, 2))
    closes.append(round(closes[-1] * 1.03, 2))
    vols = [1_000_000] * 60 + [2_200_000]
    r = analyze_stock(make_df(closes, vols))
    b = r["score_breakdown"]
    assert b["price"] == 3 and b["liquidity"] == 3 and b["trend"] == 2, b
    assert RSI_OK(r["rsi_14"]) == (b["momentum"] == 2)
    assert r["score"] == b["price"] + b["liquidity"] + b["trend"] + b["momentum"]


def RSI_OK(v):
    return v is not None and 48 <= v <= 72


if __name__ == "__main__":
    tests = [v for k, v in dict(globals()).items() if k.startswith("test_") and callable(v)]
    failed = 0
    for t in tests:
        try:
            t()
            print(f"PASS {t.__name__}")
        except AssertionError as e:
            failed += 1
            print(f"FAIL {t.__name__}: {e}")
    print(f"{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)
