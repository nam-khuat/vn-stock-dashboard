# VN Stock Dashboard

Dashboard chứng khoán Việt Nam: xem toàn bộ mã trong các rổ (VN30, VN100, ngành ICB),
sắp xếp theo điểm kỹ thuật (score 0–10, công thức v2 — xem DESIGN.md mục 5; test ở `backend/tests`).

🚀 Live: https://vnstock.namkq.io.vn (Cloudflare Tunnel → localhost:5173)

## Tính năng

- Các rổ: **VN30, VN100** + từng **ngành** ICB level 2 (giới hạn mã trong VN100).
- Mỗi rổ hiển thị toàn bộ mã, sắp theo `(score desc, change_pct desc)`.
- Bảng: mã + tên công ty, giá, sparkline xu hướng 5 phiên, ± lượng đổi, % đổi,
  KL, KL/avg10, RSI14, MA20, score (thanh progress + số `/10`).
- **Tổng quan rổ**: độ rộng tăng/đứng/giảm, điểm TB, số mã score mạnh, trên MA20, KL đột biến.
- Bảng: **sắp xếp theo mọi cột**, lọc theo band score (Mạnh/Khá/Yếu) và "Trên MA20",
  tìm theo mã/tên; highlight RSI quá mua/quá bán và KL đột biến.
- Click 1 mã → **drawer chi tiết**: breakdown score kèm luật chấm, **lịch sử score/giá
  30 phiên**, OHLC + vị trí trong biên độ phiên, MA20, thước giá cắt lỗ–vùng mua–mục tiêu.
  Chuyển mã bằng ←/→, đóng bằng Esc; `/` để tìm.
- Rổ đang xem lưu trên URL (`#/vn30`, `#/icb-ngan-hang`) → reload/chia sẻ link giữ nguyên.
- Cập nhật **tự động 07:30 giờ VN các ngày trong tuần** + nút **Cập nhật** thủ công
  (cooldown 15 phút sau mỗi lần quét thành công).
- Theme tối kiểu bảng điện + **responsive mobile** (sidebar drawer, bottom sheet chi tiết).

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
docker exec -w /app/app vn-stock-backend python /app/tests/test_scoring.py   # chạy test score
docker compose down                   # dừng stack (giữ dữ liệu DB)
```

> Ghi chú: khi backend khởi động lại, nó chỉ tự quét nếu đã lỡ lần chạy theo lịch gần
> nhất (~4 phút, status báo `running`). Dữ liệu cũ vẫn hiển thị trong lúc quét.

> ⚠️ **vnstock 4.0.5 đã bị gỡ khỏi PyPI** (vnstock chuyển sang thế hệ 6, cần khóa Open API
> của công ty chứng khoán — dự kiến dùng SSI FastConnect, nâng cấp sau). Tạm thời
> `backend/Dockerfile` dựng trên image nền có sẵn vnstock 4.0.5 và chỉ chép code mới vào,
> nên `docker compose up -d --build` vẫn chạy bình thường. Image nền giữ bằng tag:
>
> ```bash
> docker images vnstock-backend-base          # phải thấy tag vnstock-4.0.5
> ```
>
> **Không xóa tag này** (`docker image prune -a` sẽ xóa). Nên sao lưu một lần:
>
> ```bash
> docker save vnstock-backend-base:vnstock-4.0.5 | gzip > ~/vnstock-backend-base.tar.gz
> # khôi phục: gunzip -c ~/vnstock-backend-base.tar.gz | docker load
> ```

## Cập nhật dữ liệu

- **Tự động**: 07:30 sáng các ngày trong tuần (giờ VN).
- **Thủ công**: bấm nút **Cập nhật** trên dashboard (hoặc `POST /api/refresh`).
  Refresh trong ngày ghi đè snapshot cùng ngày (upsert), giữ lịch sử theo ngày.
  Sau mỗi lần quét thành công có cooldown `REFRESH_COOLDOWN_MINUTES` (mặc định 15 phút).

## Dev (chạy local, không dùng Docker)

```bash
# Backend (cần Python 3.10+; vnstock 4.0.5 không còn trên PyPI → dev local khó,
# nên chạy backend bằng Docker, chỉ chạy frontend local)
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8010   # cần Postgres đang chạy

# Frontend (proxy /api → localhost:8010 có sẵn trong vite.config.js)
cd frontend && npm install && npm run dev             # http://localhost:5173
```