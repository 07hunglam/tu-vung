# Từ vựng tiếng Anh

Học và ôn từ vựng tiếng Anh có nghĩa tiếng Việt, từ A1 đến C2, TOEIC và CNTT: https://cellhunglam.id.vn

## Chạy trên máy

`start.bat` mở bản dùng riêng, tiến độ nằm trong `progress.json` (không đưa lên git).

## Bản web

Push lên `main` là Vercel tự chạy `python3 build_web.py` rồi cập nhật trang.

- `static/`: giao diện và dữ liệu, dùng chung cho hai bản
- `web/`: phần chỉ bản web có (lưu trong trình duyệt, đồng bộ, tài khoản, phông chữ)
- `api/`: hàm chạy trên Vercel, dữ liệu ở Upstash Redis. Cần biến môi trường `KV_REST_API_URL` và `KV_REST_API_TOKEN`
- `build.py`: dựng `static/data.json` từ `raw/`, `picks/`, `it_terms.txt`. Cần tải thêm `raw/simple-extract.jsonl.gz` và `raw/vi-extract.jsonl.gz` từ https://kaikki.org

## Kiểm tra trước khi push

```
python test_web.py
python test_server.py
node test_session.js
node test_backend.js
node test_sync.js
node test_account.js
```

## Nguồn dữ liệu

Xem trang "Nguồn và giấy phép" trong app.

## Ẩn bộ từ

Muốn ẩn một bộ từ trên bản web thì thêm id của nó vào `HIDDEN` trong `build_web.py`. NAWL và BSL đã được rà hết nghĩa ngày 23/12/2026 và đang hiện.
