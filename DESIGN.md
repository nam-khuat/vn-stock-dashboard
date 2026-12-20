# VN Stock Dashboard — Design Spec

> Status: **IMPLEMENTED — Phase 1 hoàn thành (repo: github.com/nam-khuat/vn-stock-dashboard)**
> Ngày: 2026-09-05
> Nguồn tham khảo score: `/Users/namkq/Projects/n8n-postgres/vnstock-api`
> Lưu ý: mục 9, 10, 11 đã được cập nhật theo triển khai thực tế (khác bản spec ban đầu).

## 1. Mục tiêu

Dashboard chứng khoán Việt Nam đơn giản với:

1. Chỉ liên quan chứng khoán VN (dữ liệu từ vnstock SDK).
2. Các **rổ** (basket): chỉ số (VN30, VN100) + các **ngành** (ICB level 2).
3. Click vào rổ → hiển thị **toàn bộ** mã trong rổ, **sắp xếp theo score** giảm dần.
4. Cách tính score **giữ nguyên** như bên n8n (`vnstock-api/analysis.py`).
5. **Tự động cập nhật mỗi ngày** (sáng các ngày giao dịch) + **nút bấm cập nhật thủ công** trong ngày.

## 2. Kiến trúc tổng quan

```
┌─────────────────────┐      ┌────────────────────────┐      ┌─────────────┐
│  React + Vite (SPA) │ HTTP │  FastAPI backend       │ SQL  │  Postgres   │
│  - sidebar danh sách│─────▶│  - /api/baskets        │─────▶│  (Docker)   │
│  rổ                  │      │  - /api/baskets/{id}/..│      │  - baskets  │
│  - bảng score        │◀─────│  - /api/refresh        │◀─────│  - stock_   │
│  - nút Refresh       │      │  - /api/status         │      │    scores   │
│  + APScheduler       │◀─────│  - tự + thủ công       │      │  - update_  │
└─────────────────────┘      └──────────┬─────────────┘      │    status   │
                                        │                    └─────────────┘
                                        ▼
                             vnstock SDK (60 req/phút)
                             Reference.equity.list_by_group (VN30/VN100)
                             explorer.vci.Listing (phân ngành ICB level 2)
                             Market.equity(symbol).ohlcv(count=30)
```

## 3. Quyết định công nghệ (đã chốt)

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Frontend | React + Vite | SPA, state tối thiểu |
| Backend | FastAPI (Python) — repo mới | Tái dựng đúng logic score từ n8n. Chạy trong Docker (`restart: always`) như Nova |
| Storage | PostgreSQL (Docker) | Tách riêng container/port/volume với n8n-postgres |
| Scheduler | APScheduler (trong process) | Cron `30 7 * * 1-5`, **timezone pin `Asia/Ho_Chi_Minh`** + kick khi khởi động |

**Ports (tránh xung đột n8n-postgres: 5432, 5678, 5679):**

| Thành phần | Port | Ghi chú |
|---|---|---|
| Postgres | `127.0.0.1:5433` → 5432 | container `vn-stock-db` |
| Backend FastAPI | `8010` | **container nội bộ, KHÔNG expose ra host** (chỉ frontend gọi qua proxy) |
| Frontend (nginx prod) | `127.0.0.1:5173` → 80 | container `vn-stock-frontend`, là port duy nhất expose (Cloudflare Tunnel trỏ tới) |
| Frontend (Vite dev) | `5173` | dev-only, proxy `/api` → `localhost:8010` |

## 4. Cơ sở dữ liệu

Database: `vn_stock_dashboard`. Tách hoàn toàn khỏi Postgres của n8n-postgres.

```sql
-- Rổ (basket): index (VN30/VN100) hoặc ngành (ICB level 2)
CREATE TABLE baskets (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,          -- "VN30", "VN100", "Ngân hàng", ...
    kind          TEXT NOT NULL,          -- 'index' | 'industry'
    source_group  TEXT,                   -- group vnstock với kind='index' (VD 'VN30')
    icb_name      TEXT,                   -- tên ICB level 2 với kind='industry'
    slug          TEXT NOT NULL UNIQUE,   -- VD 'vn30', 'icb-banks'
    symbol_count  INTEGER DEFAULT 0       -- cache số mã, tính lại mỗi lần quét
);

-- Điểm số từng mã theo ngày (phục vụ hiển thị + lịch sử)
CREATE TABLE stock_scores (
    id             BIGSERIAL PRIMARY KEY,
    symbol         TEXT NOT NULL,
    company_name   TEXT,                  -- tên công ty (hiển thị trong detail)
    trade_date     DATE NOT NULL,         -- ngày dữ liệu (ngày cuối trong OHLCV)
    snap_day       DATE NOT NULL,         -- ngày chạy quét (schedule/refresh)
    basket_id      INTEGER REFERENCES baskets(id) ON DELETE CASCADE,
    kind           TEXT NOT NULL,         -- 'index' | 'industry'
    open           DOUBLE PRECISION,      -- phiên đóng cửa cuối
    high           DOUBLE PRECISION,
    low            DOUBLE PRECISION,
    close          DOUBLE PRECISION,
    change        DOUBLE PRECISION,      -- thay đổi tuyệt đối (close - prev_close)
    change_pct     DOUBLE PRECISION,
    volume         DOUBLE PRECISION,
    avg_vol_10     DOUBLE PRECISION,     -- thanh khoản trung bình 10 phiên
    vol_vs_avg10   TEXT,                  -- dạng "1.8x"
    ma20           DOUBLE PRECISION,      -- giá trị MA20 (hiển thị + breakdown)
    rsi_14         DOUBLE PRECISION,
    above_ma20     BOOLEAN,
    score          INTEGER,
    score_max      INTEGER,               -- luôn = 10
    score_breakdown JSONB,                 -- {price, liquidity, trend, momentum}
    trend_5d       JSONB,                 -- [close x5]
    support_20d    DOUBLE PRECISION,
    resistance_20d DOUBLE PRECISION,
    atr14          DOUBLE PRECISION,
    buy_zone       JSONB,                 -- [low, high]
    stop_loss      DOUBLE PRECISION,
    target         DOUBLE PRECISION,
    error          TEXT,                  -- null nếu lấy dữ liệu thành công
    created_at     TIMESTAMPTZ DEFAULT now(),
    UNIQUE (basket_id, symbol, snap_day)
);

-- Trạng thái cập nhật (1 dòng)
CREATE TABLE update_status (
    id           SMALLINT PRIMARY KEY DEFAULT 1,
    last_success TIMESTAMPTZ,
    last_try     TIMESTAMPTZ,
    status       TEXT,                    -- 'idle' | 'running' | 'ok' | 'error'
    message      TEXT,
    snap_day     DATE
);
```

Ghi chú thiết kế:
- Mỗi mã ở mỗi rổ là **1 dòng riêng theo (basket_id, snap_day)** để mỗi rổ trả đúng
  "toàn bộ mã".
- Cùng mã có thể xuất hiện ở nhiều rổ (VD HPG ở VN30, VN100, ngành "Thép") — đúng mong muốn.

## 5. Logic tính score (v2 — sửa từ bản port n8n)

Bản v1 port nguyên từ n8n (`vnstock-api/analysis.py`). Ngày 2026-12-20 rà soát và sửa
các lỗi công thức thành **v2** (`SCORE_VERSION` trong `scoring.py`, lưu ở
`score_breakdown.v`; snapshot cũ không có `v` = v1). Test: `backend/tests/test_scoring.py`.

Dữ liệu đầu vào: `Market.equity(symbol).ohlcv(count=120, interval="1D")` (v1: 30 phiên —
không đủ để RSI/ATR kiểu Wilder hội tụ).

Các đại lượng:
- `change_pct` = `(close - prev_close)/prev_close*100` — so ngưỡng bằng giá trị **chưa làm tròn**.
- `avg_vol_10` = mean(volume) của **10 phiên trước** phiên hiện tại (v1 gồm cả hôm nay →
  KL gấp đôi chỉ ra 1.82x).
- `vol_ratio` = `volume / avg_vol_10`.
- `MA20` = mean(close, 20) — chỉ tính khi đủ 20 phiên (v1 chấp nhận 10 phiên).
- `RSI14` = **Wilder** (seed SMA 14, sau đó RMA) — khớp bảng điện/TradingView
  (v1 dùng SMA 14 delta = Cutler's RSI, lệch vài điểm).
- `ATR14` = **Wilder** trên True Range.

**Score (thang 0–10):**

| # | Tiêu chí | Điểm | Điều kiện |
|---|---|---|---|
| 1 | Tăng giá | 3 / 2 | `change_pct ≥ 2.5` / `> 0` |
| 2 | Thanh khoản | 3 / 2 | **chỉ khi `change_pct > 0`**: `vol_ratio ≥ 1.5` / `≥ 1.2` (v1 cộng cả phiên giảm — KL lớn phiên giảm là áp lực bán) |
| 3 | Xu hướng | 2 | `close > MA20` |
| 4 | Động lượng | 2 | `48 ≤ RSI14 ≤ 72` |

Mã không có nến ở phiên mới nhất của thị trường (tạm ngừng GD…) → `score = null`,
`error` ghi rõ phiên dữ liệu, xuống cuối bảng (không xếp hạng bằng dữ liệu cũ).

**Sắp xếp mặc định: `(score desc, change_pct desc)`.**

Breakdown điểm lưu ở `score_breakdown` (JSONB `{price, liquidity, trend, momentum, v}`).

Các mốc hỗ trợ/kháng cự 20 phiên, vùng mua, stop-loss, target giữ logic `calc_levels()`
từ n8n (chỉ ATR đổi sang Wilder).

## 6. Nguồn rổ: VN30, VN100, ngành

- **VN30 / VN100** (kind=`index`): lấy trực tiếp từ
  `Reference().equity.list_by_group("VN30")` / `("VN100")`.
- **Ngành** (kind=`industry`): từ `explorer.vci.Listing().symbols_by_industries`,
  lọc `icb_level=2` và `com_type_code="CT"` (loại quỹ đầu tư). Mỗi `icb_name` → 1 rổ.
  Chỉ tạo rổ có `symbol_count > 0`.
- **Phạm vi vũ trụ quét**: union của toàn bộ mã thuộc tất cả rổ được hiển thị,
  giới hạn trong VN100 (gồm cả VN30). Rổ ngành chỉ giữ các mã nằm trong VN100
  (giống `UNIVERSE_GROUP` ở n8n) → tổng ~100 mã, quét dedup 1 lần/mã (mục 8).

> ⚠️ **ĐÁNH ĐỔI ĐÃ XÁC NHẬN (không phải hệ quả phụ)**: Rổ ngành sẽ chỉ hiển thị
> các mã nằm trong VN100, KHÔNG phải toàn bộ mã thị trường của ngành đó. Ví dụ
> ngành "Ngân hàng" có 15 mã trên sàn nhưng chỉ 8 mã trong VN100 → dashboard hiện 8.
> Lý do: giữ universe quét ~100 mã → tránh rate limit vnstock và thời gian quét
> hợp lý. Cách giải quyết sau nếu cần: mở rộng universe (VNALL/midcap/smallcap) và
> chấp nhận quét lâu hơn, hoặc quét increment theo rổ.
- Nếu API lỗi: VN30/VN100 fallback sang `FALLBACK_WATCHLIST` (config.py:32);
  phân ngành lỗi thì chỉ hiển thị 2 rổ index + warning trên `/api/status`.

## 7. API endpoints

| Method | Path | Mô tả |
|---|---|---|
| GET | `/api/baskets` | Danh sách rổ `[{id, name, kind, slug, symbol_count}]`, sắp index trước (VN30→VN100) rồi industry theo thứ tự alphabet. |
| GET | `/api/baskets/{id}/stocks` | Toàn bộ mã trong rổ theo `snap_day` (hoặc `trade_date`) mới nhất, đủ trường score. **Sắp theo (score desc, change_pct desc)**. Kèm `updated_at`. |
| POST | `/api/refresh` | Kích hoạt quét lại. Đang chạy → `{status: running}`. Trong `REFRESH_COOLDOWN_MINUTES` (mặc định 15) sau lần quét thành công → **429** `{status: cooldown, retry_after}` (endpoint công khai qua tunnel, chống spam đốt rate limit vnstock). |
| GET | `/api/status` | `{status, last_success, last_try, snap_day, message, next_run, cooldown_until}`. `status=running` lấy từ lock trong process (không tin cột DB). |
| GET | `/api/stocks/{symbol}/history?days=30` | Lịch sử score/giá theo `snap_day` (DISTINCT ON snap_day vì 1 mã nằm ở nhiều rổ). Dùng cho chart trong drawer. |

Client bấm **Cập nhật** → POST `/api/refresh` → poll `/api/status` mỗi 3s (chỉ khi đang chạy) → hiển thị trạng thái.

**CORS**: backend phải khai báo `CORSMiddleware` cho phép origin `http://localhost:5173`
(Frontend Vite dev, port khác với FastAPI) — nếu quên sẽ bị chặn ngay khi gọi API.

## 8. Lịch chạy & cập nhật

- **Tự động**: APScheduler cron `30 7 * * 1-5`, timezone **khai báo tường minh**
  `timezone="Asia/Ho_Chi_Minh"` (KHÔNG dựa vào timezone hệ thống — nếu deploy server
  đặt UTC sẽ lệch giờ VN). Khi khởi động: chỉ quét nếu `last_success` cũ hơn lần
  chạy theo lịch gần nhất (tính từ chính cron) — restart cuối tuần / trong ngày không
  quét lại vô ích. Status `running` còn sót do process bị kill được reset thành `error`.
- **Thủ công**: POST `/api/refresh`, chặn nếu đang chạy hoặc trong cooldown.
- Lỗi từng mã: ghi `error` ở dòng đó; các mã còn lại vẫn lưu bình thường.

**Scheduler chạy trong backend container** (`restart: always`), tương tự Nova trên
Mac Mini: ngủ khi không chạy + tự khởi động lại nếu crash/reboot. KHÔNG chạy uvicorn
trần trong terminal/tmux (đóng terminal hoặc reboot là mất job 7h30 sáng, không ai báo).
Docker Compose đảm bảo backend + DB cùng `restart: always`. (Phương án thay thế nếu
không dùng Docker: systemd unit hoặc pm2 — nhưng ưu tiên Docker.)

### Ghi & cập nhật snapshot (UPSERT)

- Mỗi ngày 1 `snap_day`; **1 rổ + 1 mã + cùng ngày = 1 dòng duy nhất**.
- Khi refresh lần 2 trở đi trong cùng ngày → `INSERT ... ON CONFLICT
  (basket_id, symbol, snap_day) DO UPDATE SET ...` — **ghi đè** snapshot cũ, giữ
  lịch sử theo ngày chứ không theo số lần chạy.
- Mã lỗi ở lần quét sau trong cùng ngày → `ON CONFLICT DO NOTHING`: giữ dữ liệu tốt đã có.
- Rổ không còn trong nguồn → **ẩn** (`baskets.active=false`), KHÔNG xóa (xóa sẽ cascade
  mất lịch sử). Nếu nguồn danh sách (VN30/VN100/ICB) lỗi → dùng lại danh sách mã của
  snapshot trước và không ẩn rổ nào.
- Slug rổ ngành bỏ dấu tiếng Việt (`icb-bat-dong-san`); slug cũ được đổi tại chỗ (giữ id).
- Schema thay đổi nhỏ áp dụng idempotent trong `db.init_db()` (`ALTER ... IF NOT EXISTS`).

### Quét dedup theo union (chống rate limit)

KHÔNG quét theo từng rổ (sẽ gọi trùng mã nhiều lần). Quy trình:

1. Gom **union toàn bộ mã** của mọi rổ (≈ VN100, ~100 mã) → dedup theo symbol.
2. Quét từng mã **1 lần duy nhất** lấy OHLCV + tính score + all detail fields.
3. Sau khi có kết quả cho 1 mã, **fan-out** ghi vào mọi rổ chứa mã đó (tạo dòng cho
   từng `basket_id` với cùng giá trị score).

### Tính toán rate limit

- vnstock: có `VNSTOCK_API_KEY` → **Community 60 req/phút**; không có key → **Guest 20 req/phút**.
- `config.py` tự tính `REQUEST_DELAY` theo key:
  - Có key: `REQUEST_DELAY = 2.5s` → ~100 mã × 2.5s ≈ **4 phút** (~24 req/phút < 60).
  - Không key: `REQUEST_DELAY = 4.5s` → ~100 mã × 4.5s ≈ **7.5 phút** (~13 req/phút < 20).
- Dùng chung `RateLimiter` (thread-safe, giống n8n `data.py`) + `ThreadPoolExecutor(ANALYZE_MAX_WORKERS)`.
- Có thể override bằng env `REQUEST_DELAY`.

> Trong thực tế đã gặp rate limit khi chạy Guest (20 req/phút) với delay 1.5s ban đầu;
> sửa bằng cách auto-tăng delay theo key (xem mục trên) và set API key thật.

## 9. Frontend (React) — đã triển khai

> Bản UI này lệch so với spec ban đầu (đã cải thiện trong quá trình code) — mô tả dưới
> đây là trạng thái THỰC TẾ hiện tại.

- **Theme**: nền tối kiểu "bảng điện" — content `#0E1116`, card/hàng `#14181F`, zebra
  `#171B23`, sidebar `#0B0D12`. Chữ chính `#E5E7EB`, phụ `#6B7280`.
- **Layout**: sidebar trái (desktop, sticky) + vùng nội dung. Mobile (<768px): sidebar
  thành drawer trượt từ trái (hamburger ☰), bảng thu gọn.
- **Sidebar**: nhóm **Chỉ số** (VN30, VN100) trước, rồi **Ngành** (ICB level 2), kèm
  `symbol_count`. Item active dùng border-left indigo `#6366F1`.
- **Status/refresh** (góc phải header): chấm tròn xanh nhấp nháy (2s) + "Cập nhật HH:MM";
  khi đang quét chấm vàng "Đang cập nhật…", lỗi chấm đỏ. Chi tiết log (X dòng ok...)
  hiển thị trong **tooltip khi hover** (hiện xuống dưới, không bị cắt). Nút **Refresh**
  dạng ghost/outline, đổ màu khi đang loading.
- **Bảng** (desktop — mỗi cột có `col-*` riêng + width cố định, tabular-nums):
  1. `symbol` (mã bold + tên công ty dòng phụ, truncate)
  2. `Giá` (`close`)
  3. `Xu hướng` — sparkline SVG 60×24 nối 5 điểm `trend_5d`, màu xanh/đỏ/vàng theo
     điểm cuối vs đầu; căn phải thẳng header
  4. `+/−` — giá trị thay đổi tuyệt đối (`change`, VD `+2.80`)
  5. `%` — phần trăm thay đổi (`change_pct`, VD `+3.76%`)
  6. `KL` (`volume`), 7. `KL/avg10` (`vol_vs_avg10`), 8. `RSI14`, 9. `MA20` (Trên/Dưới)
  10. `Score` — **thanh progress ngang 40×6px + số `9/10`**
  - Màu `+/−` và `%`: xanh `#16A34A` (tăng), đỏ `#DC2626` (giảm), vàng `#EAB308` (đứng giá).
  - Score dùng **thang tím–xanh riêng** (tránh nhầm màu tăng/giảm): `#6366F1` (8–10),
    `#0EA5E9` (5–7), `#475569` (1–4).
  - Zebra stripe + hover highlight, header sticky.
- **Mobile (<768px)**: chỉ hiện 4 cột `symbol, Giá, +/−, %` và `Score` (ẩn hẳn
  Xu hướng/KL/KL/avg10/RSI/MA20 bằng `.hide-mobile`); detail xem trong drawer. Không
  cuộn ngang.
- **Detail drawer** (click 1 mã): full-screen trên mobile, slide-over 400px trên desktop.
  Gồm: tên+Basket+ngày dữ liệu, `open/high/low/close`, `+/−` + `%` (màu), score bar `9/10`
  + breakdown 4 tiêu chí (thanh màu theo band), thanh khoản (volume/avg_vol_10/vol_vs_avg10),
  kỹ thuật (ma20 + trên/dưới, rsi_14, sparkline + 5 giá đóng cửa, support_20d,
  resistance_20d, atr14, buy_zone, stop_loss, target).
- **Search box** trên bảng: lọc theo mã hoặc tên công ty (không phân biệt hoa thường),
  kèm bộ đếm `12/30 mã`.
- **Polling**: chỉ poll `/api/status` 3s khi đang refresh; idle KHÔNG poll — khi focus/visible
  lại tab thì nạp lại status + dữ liệu rổ.

## 10. Docker Compose (db + backend + frontend) — đã triển khai

```yaml
# docker-compose.yml — thực tế đang dùng
services:
  db:
    image: postgres:16
    container_name: vn-stock-db
    restart: always
    environment:
      POSTGRES_DB: vn_stock_dashboard
      POSTGRES_USER: stock
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    ports:
      - "127.0.0.1:5433:5432"           # riêng, không đụng n8n-postgres (5432)
    volumes:
      - vn-stock-db:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h localhost -U stock -d vn_stock_dashboard"]
      interval: 5s
      timeout: 5s
      retries: 10

  backend:
    build: ./backend
    container_name: vn-stock-backend
    restart: always                     # scheduler không "chết quên" khi reboot/crash
    environment:
      - VNSTOCK_API_KEY=${VNSTOCK_API_KEY:-}
      - DATABASE_URL=postgresql+psycopg://stock:${DB_PASSWORD}@db:5432/vn_stock_dashboard
      - TZ=Asia/Ho_Chi_Minh
      - REFRESH_SCHEDULE=30 7 * * 1-5
      - REFRESH_TIMEZONE=Asia/Ho_Chi_Minh
    depends_on:
      db:
        condition: service_healthy
    # Không expose port — chỉ frontend gọi qua nginx proxy nội bộ

  frontend:
    build: ./frontend                 # multi-stage: node build dist + nginx serve
    container_name: vn-stock-frontend
    restart: always
    ports:
      - "127.0.0.1:5173:80"           # port duy nhất expose (Cloudflare Tunnel trỏ tới)
    depends_on:
      - backend

volumes:
  vn-stock-db:
```

Backend chạy **trong Docker cùng DB** (mục 8, restart: always → scheduler luôn sống).
**Frontend chạy bằng nginx trong container** (không còn `vite dev` ở production): nginx
serve `dist/` + proxy `location /api/ → http://backend:8010`. Chỉ port 5173 expose ra host;
backend và DB hoàn toàn nằm trong network nội bộ docker-compose.

> Khác spec ban đầu: lúc đầu định chạy `vite dev` ngoài Docker; sau đó chuyển sang nginx
> container vì Vite dev chặn Host header lạ (Cloudflare Tunnel gửi `Host: vnstock.namkq.io.vn`).

### Dev (ngoài Docker)

```bash
# Backend
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8010   # cần Postgres đang chạy

# Frontend (proxy /api → localhost:8010 có sẵn trong vite.config.js)
cd frontend && npm install && npm run dev             # http://localhost:5173
# vite.config.js đã khai báo allowedHosts: ['vnstock.namkq.io.vn'] cho kịch bản dev qua tunnel
```

## 11. Cấu trúc repo — đã triển khai

```
vn-stock-dashboard/
├── DESIGN.md
├── README.md
├── docker-compose.yml          # db + backend + frontend (nginx)
├── backend/
│   ├── Dockerfile              # uvicorn + APScheduler, restart policy ở compose
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── __init__.py
│       ├── main.py             # FastAPI app + routes + CORSMiddleware
│       ├── config.py           # env + auto REQUEST_DELAY theo API key
│       ├── db.py               # SQLAlchemy models + session (Basket/StockScore/UpdateStatus)
│       ├── scheduler.py        # APScheduler (cron 7:30 Asia/Ho_Chi_Minh + kick đầu, upsert)
│       ├── scoring.py          # score logic (port từ n8n, thêm score_breakdown)
│       ├── indicators.py       # RSI, MA, ATR, levels (port từ n8n)
│       ├── market.py           # vnstock wrappers (groups, industry, ohlcv, rate limiter)
│       ├── schemas.py          # Pydantic response
│       ├── run.py
│       └── utils.py
└── frontend/
    ├── Dockerfile              # multi-stage: node build dist + nginx
    ├── nginx.conf              # serve static + proxy /api → backend:8010
    ├── package.json
    ├── vite.config.js          # dev proxy /api→8010 + allowedHosts tunnel
    ├── index.html
    ├── public/favicon.png
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── api.js
        ├── format.js
        ├── index.css           # theme tối + responsive media queries
        └── components/         # Sidebar, StockTable, StockDetailDrawer,
                                # ScoreBar, ScoreBreakdown, Sparkline
```

## 12. Env variables (backend)

```
VNSTOCK_API_KEY=                  # có key → Community 60 req/phút, REQUEST_DELAY 2.5s;
                                  # trống → Guest 20 req/phút, REQUEST_DELAY 4.5s (vẫn chạy)
DATABASE_URL=postgresql+psycopg://stock:PASS@localhost:5433/vn_stock_dashboard
DB_PASSWORD=
REFRESH_SCHEDULE=30 7 * * 1-5
REFRESH_TIMEZONE=Asia/Ho_Chi_Minh
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173   # mặc định; prod qua nginx proxy nên không cần
REFRESH_COOLDOWN_MINUTES=15       # khóa refresh thủ công sau 1 lần quét thành công; 0 = tắt
```

> Lưu ý: `Reference().equity.list_by_group`, `explorer.vci.Listing`,
> `Market.equity(...).ohlcv` đều là hàm Community (scrape VCI/TCBS, không cần key ở
> bên n8n). Env `VNSTOCK_API_KEY` chỉ được set nếu có key thật — ĐÃ set key thật trong
> `.env` local (gitignored). Khi khởi động backend sẽ `register_user(api_key=...)` nếu
> key có, bỏ qua nếu trống.

## 13. Phạm vi

- **In scope (đã làm)**: danh sách rổ, bảng score, refresh tự động + thủ công (dedup union,
  chống rate limit), detail drawer cho từng mã, lưu snapshot & lịch sử theo ngày, trạng thái
  cập nhật, **theme tối + responsive mobile**.
- **Out of scope (phiên bản 1)**: auth; chart candlestick đầy đủ (chỉ sparkline
  trend_5d từ JSONB đã lưu).
- Tận dụng snapshot đã lưu để việc xem rổ không phải gọi lại vnstock — chỉ quét khi
  refresh/schedule.

## 14. Review checklist — tất cả đã xong (Phase 1)

- [x] Chốt các phần ở mục 3 (đã chọn).
- [x] Score port từ n8n — đã đối chiếu bằng mã mẫu (STB = 9: +3/+2/+2/+2 khớp).
- [x] "Toàn bộ mã trong rổ" — rổ index (VN30/VN100) toàn bộ; rổ ngành giới hạn
      trong VN100 (trade-off đã xác nhận, mục 6).
- [x] Postgres riêng, không va chạm với n8n-postgres (container/port/volume riêng).
- [x] Lịch sử snapshot theo ngày + refresh trong ngày = upsert ghi đè (mục 8).
- [x] Scheduler trong backend container `restart: always`, timezone pin Asia/Ho_Chi_Minh.
- [x] CORS cho frontend `localhost:5173` (dev); prod qua nginx proxy cùng origin.