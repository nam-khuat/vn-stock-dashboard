from __future__ import annotations

import logging
import os
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(exist_ok=True)

if not logging.getLogger().handlers:
    _formatter = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    _file_handler = TimedRotatingFileHandler(
        LOG_DIR / "app.log",
        when="midnight",
        interval=1,
        backupCount=14,
        encoding="utf-8",
    )
    _file_handler.setFormatter(_formatter)
    _console_handler = logging.StreamHandler()
    _console_handler.setFormatter(_formatter)
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.addHandler(_file_handler)
    root.addHandler(_console_handler)

VNSTOCK_API_KEY = os.getenv("VNSTOCK_API_KEY", "")
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://stock:change_me@localhost:5433/vn_stock_dashboard",
)

REFRESH_SCHEDULE = os.getenv("REFRESH_SCHEDULE", "30 7 * * 1-5")
REFRESH_TIMEZONE = os.getenv("REFRESH_TIMEZONE", "Asia/Ho_Chi_Minh")
# Chặn spam POST /api/refresh (endpoint công khai qua tunnel): sau 1 lần quét thành công
# phải chờ ít nhất N phút mới cho quét thủ công tiếp. 0 = tắt.
REFRESH_COOLDOWN_MINUTES = float(os.getenv("REFRESH_COOLDOWN_MINUTES", "15"))

CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]

UNIVERSE_GROUP = "VN100"
INDEX_GROUPS = ["VN30", "VN100"]
FALLBACK_WATCHLIST = ["FPT", "HPG", "TCB", "SSI", "MWG", "VHM", "VIC", "VNM", "MBB", "STB"]

INDUSTRY_ICB_LEVEL = 2

_RATE_LIMIT_PH = 60 if VNSTOCK_API_KEY else 20
_REQUEST_DELAY_DEFAULT = str(round(60.0 / _RATE_LIMIT_PH + 1.5, 2))
REQUEST_DELAY = float(os.getenv("REQUEST_DELAY", _REQUEST_DELAY_DEFAULT))
RATE_LIMIT_WAIT = 30
RATE_LIMIT_MAX_RETRY = 1
RETRY_BASE_DELAY = 2.0
RETRY_MAX_ATTEMPTS = 2
ANALYZE_MAX_WORKERS = 4

# 120 phiên (~6 tháng): đủ cho MA20 và để RSI/ATR kiểu Wilder hội tụ về giá trị chuẩn.
OHLCV_COUNT = int(os.getenv("OHLCV_COUNT", "120"))