# vnstock==4.0.5 đã bị gỡ khỏi PyPI (vnstock chuyển sang thế hệ 6, cần khóa Open API của
# công ty chứng khoán) → không `pip install -r requirements.txt` được nữa.
# Tạm thời: dựng trên image backend đã build trước đó (có sẵn vnstock 4.0.5 + toàn bộ
# dependency), chỉ chép code mới vào. Image nền được giữ bằng tag cố định:
#
#   docker tag <image-backend-cũ> vnstock-backend-base:vnstock-4.0.5
#
# Đừng `docker image prune -a` / xóa tag này — mất là không build lại được.
# Sao lưu: docker save vnstock-backend-base:vnstock-4.0.5 | gzip > vnstock-backend-base.tar.gz
# Khi chuyển sang vnstock thế hệ 6: quay lại FROM python:3.11-slim + pip install (xem README).
ARG BASE_IMAGE=vnstock-backend-base:vnstock-4.0.5
FROM ${BASE_IMAGE}

WORKDIR /app

# Xóa code cũ trong image nền để không sót module đã bị bỏ.
RUN rm -rf /app/app /app/tests

COPY requirements.txt .
COPY app ./app
COPY tests ./tests

WORKDIR /app/app

EXPOSE 8010

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8010"]
