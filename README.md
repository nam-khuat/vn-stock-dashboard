# VN Stock Dashboard

Dashboard chứng khoán Việt Nam: xem toàn bộ mã trong các rổ (VN30, VN100, ngành ICB),
sắp xếp theo điểm kỹ thuật (score 0–10, giữ nguyên công thức từ `vnstock-api` bên n8n).

🚀 Live: https://vnstock.namkq.io.vn (Cloudflare Tunnel → localhost:5173)

## Tính năng

- Các rổ: **VN30, VN100** + từng **ngành** ICB level 2 (giới hạn mã trong VN100).
- Mỗi rổ hiển thị toàn bộ mã, sắp theo `(score desc, change_pct desc)`.
- Bảng: mã + tên công ty, giá, sparkline xu hướng 5 phiên, ± lượng đổi, % đổi,
  KL, KL/avg10, RSI14, MA20, score (thanh progress + số `/10`).
- Click 1 mã → **drawer chi tiết**: OHLC, breakdown score 4 tiêu chí, thanh khoản,
  MA20/RSI, 5 giá đóng cửa, hỗ trợ/kháng cự/ATR/buy_zone/stop_loss/target.
- Cập nhật **tự động 07:30 giờ VN các ngày trong tuần** + nút **Refresh** thủ công.
- Theme tối kiểu bảng điện + **responsive mobile** (sidebar drawer, bảng 4 cột).

## Kiến trúc

- **frontend** — React + Vite. Build `dist/` và serve bằng **nginx** (Docker),
  đồng thời proxy `/api/*` sang backend.
- **backend** — FastAPI + APScheduler (cron `30 7 * * 1-5`, Asia/Ho_Chi_Minh).
  Quét ~100 mã (dedup union), tính score, lưu snapshot theo ngày vào Postgres.
- **db** — Postgres 16 (container riêng, không đụng n8n-postgres).

Chỉ port **5173** được expose (Cloudflare Tunnel `vnstock.namkq.io.vn → localhost:5173`).
Backend/DB chỉ nằm trong network nội bộ docker-compose.

## Khởi động toàn bộ stack

```bash
# Chuẩn bị env (lần đầu hoặc khi đổi mật khẩu/key)
cp .env.example .env
#   → điền DB_PASSWORD, VNSTOCK_API_KEY (để trống vẫn chạy, nhưng 20 req/phút)

# Build & start (bạn dùng lệnh này khi cần restart thủ công / deploy lại)
docker compose up -d --build
```

Sau khi chạy:
- Frontend: `http://localhost:5173`
- Backend API (nội bộ, qua proxy frontend): `http://localhost:5173/api/...`
- Postgres: `5433` (local), DB `vn_stock_dashboard`, user `stock`

Containers dùng `restart: always` → tự khởi động lại khi máy reboot / container crash.

## Các lệnh thường dùng

```bash
docker compose ps                     # xem trạng thái 3 service
docker compose logs -f backend        # xem log backend (quét, rate limit...)
docker compose logs -f frontend       # xem log nginx
docker compose up -d --build          # restart lại stack sau khi sửa code
docker compose down                   # dừng stack (giữ dữ liệu DB)
```

> Ghi chú: khi backend khởi động lại, nếu chưa có dữ liệu cho phiên mới nhất nó sẽ
> tự quét lại (~4 phút, status báo `running`). Dữ liệu cũ vẫn hiển thị trong lúc quét.

## Cập nhật dữ liệu

- **Tự động**: 07:30 sáng các ngày trong tuần (giờ VN).
- **Thủ công**: bấm nút **Refresh** trên dashboard (hoặc `POST /api/refresh`).
  Refresh trong ngày ghi đè snapshot cùng ngày (upsert), giữ lịch sử theo ngày.

## Dev (chạy local, không dùng Docker)

```bash
# Backend
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8010   # cần Postgres đang chạy

# Frontend (proxy /api → localhost:8010 có sẵn trong vite.config.js)
cd frontend && npm install && npm run dev             # http://localhost:5173
```