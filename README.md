# ⚡ Split PDF Web App (`LajaOS` — Dark-Blue iLovePDF UI)

Ứng dụng **cắt PDF 100% phía trình duyệt (Client-Side)**, giao diện **Dark + Blue** theo bố cục iLovePDF Split PDF, **không quảng cáo**, **không upload file lên server** — sẵn sàng chạy local bằng `run.bat` hoặc deploy trực tiếp lên **GitHub Pages (`github.io`)**.

> 📘 Xem nhật ký thay đổi chi tiết và tài liệu kiến trúc đầy đủ tại [progress.MD](./progress.MD).

---

## ✨ Tính Năng Nổi Bật

- **Riêng tư 100%:** File PDF của mỗi người dùng chỉ xử lý trong trình duyệt trên máy của chính họ. Tải lại trang (F5) sẽ tự động reset sạch dữ liệu.
- **Scale vô hạn số trang:**
  - `pdf.js` streaming byte-range (`PDFDataRangeTransport` + `File.slice()`) — chỉ đọc đúng trang đang hiển thị.
  - Chế độ **Range** chỉ render ảnh trang đầu & trang cuối (`[1] ••• [500]`).
  - Chế độ **Pages** phân trang ảo (60 trang/lượt) + lazy load (`IntersectionObserver`) + bộ nhớ đệm LRU giới hạn 60 ảnh.
  - `pdf-lib` cắt theo từng cụm bất đồng bộ (không đơ giao diện, có nút Hủy) và đóng gói `.zip` chế độ `STORE` siêu tốc.
- **3 chế độ Split PDF:**
  1. **Range:** `Custom` (thêm/xóa nhiều khoảng, gộp chung 1 file tùy chọn) • `Fixed` (chia đều mỗi N trang) • `Smart` *(In Progress)*.
  2. **Pages:** `Extract all pages` hoặc `Select pages` (đồng bộ 2 chiều giữa click thẻ trang và ô nhập `1-5, 8, 11-20`, tùy chọn gộp 1 file).
  3. **Size:** Tự động chia theo dung lượng tối đa mỗi file (`MB` / `KB`).
- **Sẵn sàng mở rộng:** Thanh menu trên cùng đã bố trí sẵn `MERGE PDF`, `COMPRESS PDF`, `CONVERT PDF`, `ALL PDF TOOLS` (hiện đang để `In Progress` để phát triển thêm sau).

---

## 🚀 Cách Mở & Chạy Local Trên Máy

### Cách 1: Click đúp `run.bat` (Khuyên dùng)
1. Mở thư mục `D:\Các dự án của Antigravity\Tools split pdf`.
2. Click đúp vào file **`run.bat`**.
3. Trình duyệt mặc định sẽ tự động mở **`http://127.0.0.1:8000`**.
4. Khi dùng xong, chỉ cần đóng cửa sổ đen `cmd` đang chạy server.

> **Yêu cầu:** Máy có sẵn Python 3 (dùng `python -m http.server` có sẵn — **không cần cài thêm bất kỳ thư viện Python nào**, không cần `.venv`!).

### Cách 2: Chạy bằng dòng lệnh
```powershell
cd "D:\Các dự án của Antigravity\Tools split pdf"
python -m http.server 8000 --bind 127.0.0.1
```
Sau đó mở `http://127.0.0.1:8000` trên trình duyệt.

*(Lưu ý: Không mở trực tiếp `index.html` bằng `file://` vì trình duyệt sẽ chặn Web Worker của `pdf.js`; luôn mở qua `run.bat` hoặc HTTP server.)*

---

## 🌐 Cách Deploy Lên GitHub Pages (`github.io`)

Dự án đã có sẵn file workflow **[.github/workflows/deploy.yml](./.github/workflows/deploy.yml)** và `.nojekyll`.

1. Tạo một repository mới trên GitHub (ví dụ `split-pdf`).
2. Đẩy toàn bộ mã nguồn trong thư mục này lên nhánh `main` (thư mục `test-samples/` đã được tự động loại trừ bởi `.gitignore` và workflow):
   ```powershell
   cd "D:\Các dự án của Antigravity\Tools split pdf"
   git init
   git add .
   git commit -m "Initial Split PDF Web App"
   git branch -M main
   git remote add origin https://github.com/<tai-khoan>/<ten-repo>.git
   git push -u origin main
   ```
3. Trên GitHub, vào **Settings → Pages → Build and deployment → Source:** chọn **GitHub Actions**.
4. Đợi vài chục giây để workflow chạy xong — trang web sẽ tự động hoạt động tại:
   `https://<tai-khoan>.github.io/<ten-repo>/`

---

## 🧪 Tạo File PDF Mẫu Nhiều Trang Để Test

Dự án có sẵn script Node (dùng trực tiếp `vendor/pdf-lib.min.js`, không cần `npm install`):

```powershell
node scripts/generate-test-pdf.mjs
```

Script sẽ sinh 2 file mẫu trong `test-samples/`:
- `test-samples/sample-150-pages.pdf` (150 trang đánh số lớn + dải màu theo chương)
- `test-samples/sample-500-pages.pdf` (500 trang)

---

## 📂 Cấu Trúc Thư Mục

```text
Tools split pdf/
├── .github/workflows/deploy.yml   # Tự động deploy lên GitHub Pages
├── .gitignore
├── .nojekyll
├── assets/
│   └── default-logo.svg           # Logo thương hiệu lớn trên Navbar
├── css/
│   └── styles.css                 # Giao diện Dark + Blue chuẩn iLovePDF
├── js/
│   ├── pdf-engine.js              # Streaming preview (pdf.js) & chunked split (pdf-lib, JSZip)
│   └── app.js                     # Logic giao diện & state
├── vendor/                        # Thư viện offline (pdf.js, worker, pdf-lib, jszip)
├── scripts/
│   └── generate-test-pdf.mjs      # Sinh PDF mẫu nhiều trang
├── test-samples/                  # PDF test 150 & 500 trang (không commit/deploy)
├── index.html                     # Trang chính (entry point cho GitHub Pages)
├── run.bat                        # Click đúp mở local server + trình duyệt
├── progress.MD                    # Nhật ký file & tóm tắt kiến trúc dự án
└── README.md                      # Hướng dẫn này
```
