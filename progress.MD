# Progress & Architecture Log — Split PDF Web App (`LajaOS`)

> **Mục đích file này:** Ghi chú toàn bộ các file đã xóa, di chuyển, chỉnh sửa và tạo mới; đồng thời tóm tắt đầy đủ kiến trúc để lần sau chỉ cần đọc `progress.MD` là hiểu trọn vẹn dự án và nâng cấp tiếp (Merge, Compress, Convert, Homepage, Smart Split...).

---

## 1. Tóm Tắt Nhanh Dự Án (Executive Summary)

- **Thư mục dự án:** `D:\Các dự án của Antigravity\Tools split pdf`
- **Phiên bản hiện tại:** **v2.0 — 100% Client-Side Static Web App (GitHub Pages Ready)**
- **Ngày cập nhật gần nhất:** 2026-12-26
- **Kiến trúc:** Hoàn toàn chạy phía trình duyệt người dùng (HTML/CSS/JS thuần + thư viện offline trong `vendor/`). **Không có backend server, không upload file.** Mỗi người dùng xử lý PDF trực tiếp bằng RAM/Blob trên máy của họ; khi tải lại trang (F5) mọi dữ liệu sẽ tự động reset sạch sẽ (hoạt động y hệt khi deploy trên `github.io`).
- **Giao diện (UI):** Bố cục y hệt **iLovePDF Split PDF** (Landing Hero + Workspace 2 cột với khung nét đứt `Range N [Trang đầu] ••• [Trang cuối]` + Sidebar cấu hình `Range / Pages / Size` + Result Download), phối lại theo **bảng màu Đen & Xanh dương** của công cụ ban đầu (`#121418`, `#1a1e24`, `#1f6feb`, `#388bfd`, `#58a6ff`), logo lớn `assets/default-logo.svg` (`50px` chiều cao), **không quảng cáo**, **không login/signup**.
- **Scale vô hạn số trang:**
  - Preview dùng `pdf.js` (`PDFDataRangeTransport` gọi `file.slice(begin, end).arrayBuffer()`), **không nạp cả file** khi xem trước.
  - Chế độ **Range** chỉ render ảnh trang đầu & cuối của mỗi khoảng (`[1] ••• [500]`).
  - Chế độ **Pages** phân trang ảo (60 thẻ/batch) + `IntersectionObserver` lazy load + bộ đệm LRU tối đa **60 ảnh** (tự động `URL.revokeObjectURL` khi đẩy ảnh cũ khỏi cache).
  - Chế độ **Split** dùng `pdf-lib` xử lý bất đồng bộ theo từng cụm 20 trang (không làm treo UI, hỗ trợ nút Hủy `AbortSignal`) và đóng gói nhiều file bằng `JSZip` chế độ `STORE` (không nén lại PDF nên gần như tức thì).
- **Trạng thái tính năng:**
  - `SPLIT PDF`: **HOÀN THÀNH & ĐÃ KIỂM THỬ** (Custom Range, Fixed Range, Pages Extract All / Select Pages đồng bộ 2 chiều, Size Limit MB/KB, Merge toggle, ZIP/PDF download, Save to Folder qua File System Access API).
  - `MERGE PDF`, `COMPRESS PDF`, `CONVERT PDF`, `ALL PDF TOOLS`, `Smart Split`: **In Progress** (hiển thị nhãn `SOON` / modal `In Progress` để giữ chỗ cho các bản nâng cấp sau).

---

## 2. Nhật Ký Xóa / Di Chuyển / Tạo Mới / Chỉnh Sửa File

### 2.1. Các file & thư mục ĐÃ XÓA (chuyển từ Python Flask sang Static Web App)
| Đường dẫn cũ | Lý do xóa |
| :--- | :--- |
| `server.py` | Backend Flask cũ — không thể deploy tĩnh lên `github.io` và không cần nữa vì đã chuyển sang 100% client-side. |
| `pdf_engine.py` | Engine Python (`pikepdf` + `pypdfium2`) cũ — đã thay bằng `js/pdf-engine.js` (`pdf.js` + `pdf-lib` + `jszip`) chạy trực tiếp trên trình duyệt. |
| `requirements.txt` | Danh sách gói Python cũ (`pikepdf`, `pypdfium2`, `flask`, `Pillow`) — không còn cần thiết. |
| `test_engine.py` | Bộ test Python cũ — đã thay bằng `scripts/generate-test-pdf.mjs` + kiểm thử trực tiếp trên trình duyệt bằng PDF 150 & 500 trang. |
| `templates/` | Thư mục template Jinja2 cũ (`index.html`) — đã chuyển `index.html` ra thư mục gốc để GitHub Pages mở trực tiếp tại `/`. |
| `static/` | Thư mục tài nguyên Flask cũ (`app.js`, `style.css`, `sortable.min.js`) — đã tách gọn sang `css/` và `js/`. |
| `__pycache__/` | Bytecode cache của Python cũ. |
| `.venv/` | Môi trường ảo Python cũ (~vài trăm MB) — không còn cần thiết vì chỉ dùng `python -m http.server` có sẵn để chạy local. |

*(Lưu ý: các file desktop cũ `app.py`, `cli.py`, `run_gui.bat`, `run_cli.bat`, `start.ps1` đã được xóa ở đợt dọn dẹp trước.)*

### 2.2. File ĐÃ DI CHUYỂN
| Từ | Đến | Ghi chú |
| :--- | :--- | :--- |
| `default-logo.svg` | `assets/default-logo.svg` | Tổ chức gọn vào thư mục `assets/`, giữ nguyên gốc 100% (248,436 B, `LajaOS PERSONAL SYSTEM`). |

### 2.3. Các file ĐÃ TẠO MỚI
| Đường dẫn | Kích thước | Vai trò |
| :--- | ---: | :--- |
| `index.html` | 23,846 B | Trang chính ở root (GitHub Pages entry). Chứa Navbar, `#viewLanding`, `#viewWorkspace`, `#viewResult`, `#inProgressModal`, `#progressModal`, `#passwordModal`. Dùng đường dẫn tương đối `./...` 100%. |
| `css/styles.css` | 39,701 B | Toàn bộ giao diện Dark + Blue y hệt iLovePDF, responsive (`<= 900px` tự xếp chồng sidebar), logo lớn 50px, hiệu ứng hover/active, dashed range boxes, cards, modals. |
| `js/pdf-engine.js` | 36,738 B | Module lõi `window.PdfSplitEngine`: streaming `PDFDataRangeTransport`, fallback `arrayBuffer()`, LRU thumbnail cache (60 entries), max-3 concurrent render queue, chunked `pdf-lib` split (`splitCustomRanges`, `splitFixedRanges`, `splitPages`, `splitBySize`), `bundleZip` (`STORE`), helpers (`formatBytes`, `parsePageExpression`, `compressPagesToExpression`, `computeFixedRanges`, `sanitizeBaseName`). |
| `js/app.js` | 55,849 B | Bộ điều khiển giao diện & state: drag-and-drop toàn trang, nạp file, 3 tab (`Range` / `Pages` / `Size`), preview `[first] ••• [last]`, phân trang ảo (Fixed 24/batch, Pages 60/batch + `IntersectionObserver`), đồng bộ 2 chiều ô nhập trang ↔ click chọn thẻ trang, modal tiến độ & hủy, màn hình kết quả tải PDF/ZIP hoặc `showDirectoryPicker`, reset RAM khi quay lại/reload. |
| `vendor/pdf.min.js` | 320,004 B | Thư viện `pdfjs-dist@3.11.174` (offline, không phụ thuộc CDN). |
| `vendor/pdf.worker.min.js` | 1,087,212 B | Worker của `pdfjs-dist@3.11.174` (nội bộ `./vendor/pdf.worker.min.js` nên không lỗi CORS trên localhost & `github.io`). |
| `vendor/pdf-lib.min.js` | 525,099 B | Thư viện `pdf-lib@1.17.1` cắt/ghép PDF thuần JS phía trình duyệt. |
| `vendor/jszip.min.js` | 97,630 B | Thư viện `jszip@3.10.1` nén file ZIP (`compression: 'STORE'`). |
| `.github/workflows/deploy.yml` | 1,061 B | GitHub Actions workflow tự động deploy tĩnh lên GitHub Pages (`_site/` chỉ lấy `index.html`, `.nojekyll`, `css/`, `js/`, `vendor/`, `assets/` — **loại trừ** `test-samples/` và `scripts/`). |
| `.nojekyll` | 0 B | Tắt Jekyll trên GitHub Pages để phục vụ nguyên trạng file tĩnh. |
| `.gitignore` | 169 B | Bỏ qua `test-samples/`, `_site/`, `.venv/`, `node_modules/`, `__pycache__/`, OS metadata. |
| `scripts/generate-test-pdf.mjs` | 6,314 B | Script Node (dùng trực tiếp `vendor/pdf-lib.min.js`, không cần `npm install`) để tạo PDF mẫu nhiều trang có đánh số & dải màu kiểm thử. |
| `test-samples/sample-150-pages.pdf` | 108,121 B | PDF test 150 trang (`PAGE 1 / 150` → `PAGE 150 / 150`). |
| `test-samples/sample-500-pages.pdf` | 358,314 B | PDF test 500 trang (`PAGE 1 / 500` → `PAGE 500 / 500`). |
| `progress.MD` | *(file này)* | Nhật ký & tài liệu kiến trúc tổng thể cho lần làm việc tiếp theo. |

### 2.4. Các file ĐÃ CHỈNH SỬA
| Đường dẫn | Nội dung chỉnh sửa |
| :--- | :--- |
| `run.bat` | Chuyển sang Pure ASCII 100% (1,110 B, tránh lỗi parse Unicode của `cmd.exe`), chạy `python -m http.server 8000 --bind 127.0.0.1` (tự fallback sang `py`) và mở trình duyệt tại `http://127.0.0.1:8000`. |
| `README.md` | Cập nhật toàn bộ hướng dẫn mở local (`run.bat`) và deploy GitHub Pages (`github.io`). |

---

## 3. Phân Công Swarm Đã Thực Hiện

1. **Coordinator (Chỉ đạo):** Dọn file cũ, chốt hợp đồng DOM/JS giữa UI & Engine, viết `plan.json`, kiểm thử end-to-end bằng trình duyệt (`browser` subagent) với PDF 150 & 500 trang, kiểm tra ảnh chụp màn hình, viết `progress.MD` và `README.md`.
2. **`ui-dev` (Làm UI):** Xây dựng `index.html` và `css/styles.css` chuẩn bố cục iLovePDF tone Đen – Xanh dương với logo lớn `assets/default-logo.svg`.
3. **`engine-dev` (Làm công năng):** Vendor 4 thư viện JS offline, viết `js/pdf-engine.js`, `js/app.js`, `.github/workflows/deploy.yml`, `.nojekyll`, `.gitignore`, `run.bat`, `scripts/generate-test-pdf.mjs` và sinh 2 file PDF mẫu.
4. **`monitor`:** Giám sát bảng swarm chống bị treo.

---

## 4. Kết Quả Kiểm Thử (2026-12-26)

### 4.1. Kiểm thử Unit / Engine (Node.js)
- `node --check` sạch trên `js/pdf-engine.js` và `js/app.js`.
- Đã kiểm tra: `splitCustomRanges` (tách rời & gộp), `splitFixedRanges`, `splitPages` (tách rời & gộp), `splitBySize(500 trang, 120 KB)` → chia thành 4 phần cân đối (`158p / 112 KB`, `159p / 112 KB`, `159p / 112 KB`, `24p / 17.3 KB`), `bundleZip` chế độ `STORE`, `AbortSignal`.
- Kiểm tra `run.bat`: 0 byte non-ASCII.
- Kiểm tra `index.html` ↔ `js/app.js`: 65/65 DOM IDs khớp hoàn toàn, 0 đường dẫn tuyệt đối bắt đầu bằng `/`.

### 4.2. Kiểm thử Thực Tế Trên Trình Duyệt (`http://127.0.0.1:8000`, `1440×900`)
- **Console errors / Page errors:** Không có (`none`).
- **Failed network requests (`>=400`):** Không có (`none`).
- **Landing View:** Giao diện Dark + Blue chuẩn bố cục ảnh mẫu, logo `LajaOS PERSONAL SYSTEM` sắc nét (`150.24 × 50 px`), không quảng cáo, không login/signup.
- **Navbar `In Progress`:** Click `MERGE PDF` / `COMPRESS PDF` mở đúng `#inProgressModal` và đóng gọn.
- **Upload `sample-150-pages.pdf` (150 trang, 106 KB):** Render thật thumbnail `[1] ••• [150]` qua `blob:` URLs trong khung nét đứt `Range 1`.
- **Custom Range (2 khoảng: `1-26` & `50-75`):** Hiển thị 2 khung preview với 4 thumbnail thật; cắt xong trả về màn hình Result với 2 file PDF (`18.7 KB` + `18.8 KB`) và nút `Download ZIP (2 files)`.
- **Smart Mode:** Hiện thẻ thông báo `In Progress — Smart Auto-Split`.
- **Fixed Mode (mỗi 50 trang):** Summary báo đúng 3 file, preview hiển thị 3 khung (`1–50`, `51–100`, `101–150`).
- **Pages Mode (`Select pages`):** Lazy load thumbnail mượt trong `.pages-grid`, click trang 1 & 4 tự cập nhật ô nhập thành `"1, 4"`; gõ `"1-3, 10"` tự highlight đúng 4 thẻ trang với viền xanh + dấu tích.
- **Size Mode (`50 KB`):** Ước tính chính xác số file & trang/file.
- **Scale Test `sample-500-pages.pdf` (500 trang, 350 KB):** Mở tức thì `[1] ••• [500]`; tab `Pages` phân trang `Pages 1–60 of 500 (1/9)` → bấm `Next` tải mượt `Pages 61–120 of 500 (2/9)`; cắt Range `1–200` hoàn thành gọn gàng (1 file PDF, 200 trang, 141 KB).
- **Reload Reset:** F5 trả sạch về `#viewLanding`, giải phóng toàn bộ state/RAM.

---

## 5. Giới Hạn Hiện Tại & Lưu Ý Kỹ Thuật

1. **PDF có mật khẩu mở (User Password):** `pdf.js` xem trước được khi nhập mật khẩu đúng (`#passwordModal`), nhưng `pdf-lib@1.17.1` chưa hỗ trợ giải mã user-password (AES-256) hoàn toàn phía trình duyệt; app sẽ báo lỗi thân thiện nếu người dùng cố cắt file khóa mật khẩu mở. (PDF chỉ khóa quyền in/sửa — owner password — vẫn xử lý bằng `ignoreEncryption: true`).
2. **Định dạng đường dẫn GitHub Pages:** Mọi tài nguyên PHẢI giữ đường dẫn tương đối (`./...`). Khi thêm trang mới (ví dụ `merge.html`, `compress.html`), cũng tuân thủ quy tắc này và cập nhật danh sách copy vào `_site/` trong `.github/workflows/deploy.yml`.
3. **Thư mục kiểm thử:** `test-samples/` và `scripts/` đã nằm trong `.gitignore` và bị loại khỏi workflow deploy lên GitHub Pages.

---

## 6. Lộ Trình Nâng Cấp Tiếp Theo (Roadmap)

- [ ] **Homepage (Trang chủ):** Lưới chọn nhanh các công cụ PDF (hiện tại `index.html` vào thẳng `Split PDF`).
- [ ] **Merge PDF:** Gộp nhiều file PDF bằng `pdf-lib`, kéo thả đổi thứ tự file.
- [ ] **Compress PDF:** Nén ảnh/metadata hoặc rasterize tùy mức độ nén.
- [ ] **Convert PDF:** PDF ↔ JPG/PNG (tận dụng `pdf.js` + canvas + `JSZip`).
- [ ] **Smart Auto-Split:** Tự phát hiện trang trắng / trang ngăn chương / hóa đơn bằng text/pixel analysis.
- [ ] **Hỗ trợ cắt PDF mã hóa mật khẩu mạnh:** Có thể tích hợp bản WASM của `qpdf` (`qpdf-wasm`) nếu sau này cần cắt cả file đặt mật khẩu mở.
