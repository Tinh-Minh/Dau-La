# Báo Cáo Đại Tu Toàn Diện Popup Mobile — v2.2.3

- **Phiên bản phát hành:** `v2.2.3` (`dtdl-shell-v27` / `dtdl-runtime-v12`)
- **Ngày hoàn tất:** 25/12/2026
- **Nhánh làm việc:** `feat/mobile-popups-clean-overhaul` → gộp sạch về `main` & deploy OTA lên Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev/game.html`).

---

## 1. Hệ Khung Kiến Trúc Mobile Popups ([mobile-popups.css](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/mobile-popups.css) + [uiManager.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/uiManager.js))
- **Nhận diện chính xác 100% Mobile:** Đồng bộ lớp `html.is-mobile` & `body.is-mobile` qua `isMobilePopupViewport()` cho cả trình duyệt di động, chế độ Mobile (`body.mode-mobile`), viewport ngang `<= 960px` / `<= 520px`, và vỏ APK Android (`window.__DTDL_SHELL__.platform === 'android'`). **Desktop PC (`1280×720`) giữ nguyên 100% bố cục chuẩn PC.**
- **Khung tràn gọn tôn trọng Safe Area:** `96vw × 94dvh` trừ `env(safe-area-inset-*)`, `overflow: hidden`, `min-width: 0; min-height: 0` trên mọi nhánh flex/grid.
- **Thanh đỉnh 1 hàng duy nhất (`38px`) & Xóa chân trang thừa:** Bỏ hoàn toàn `.ui-subtitle`, `.ui-hk-hint`, và nút `"Đóng (ESC)"` trên Mobile; chỉ hiện `.ui-footer` khi popup có nút hành động thực sự (`mobileFooterHtml` như Bỏ qua Hồn Hoàn, Khóa/Xác nhận Giao Dịch, Cắm Cờ Sơn Môn).
- **Kiến trúc Chống Cuộn (Anti-Scroll):** Cấm 100% cuộn vỏ ngoài (`.ui-body` & `.ui-panel` cố định `overflow: hidden`) và cấm 100% cuộn lồng cuộn (`nestedScrollCount === 0`).

---

## 2. Bảng Đối Chiếu Trước / Sau Từng Popup Trên Mobile (`667×375`, `800×360`, `844×390`)

| Popup | Scroll Trước → Sau | Lỗi Đè Ép (`overlap`) | Lỗi Tràn Khung | Những phần dư thừa / ô rỗng đã cắt bỏ & cải tiến |
| :--- | :---: | :---: | :---: | :--- |
| **Đăng Nhập (`#ov`)** | 1 → **0** | **0** | **0** | Ẩn câu giới thiệu, gợi ý phím tắt PC (`p.hint`), banner `.auth-note`; tách nút mắt mật khẩu sang flex ngang hết đè input. |
| **Đăng Ký (`#ov`)** | 1 → **0** | **0** | **0** | Xếp 4 ô nhập thành lưới 2 cột × 2 hàng gọn khít `360px` cao, tách nút mắt mật khẩu sang flex ngang. |
| **Túi Đồ (`shopBag.js`)** | 3 lồng → **0** | **0** | **0** | Thay 3 cột chất đống thành 2 cột Master-Detail (`5×4 = 20 ô/trang` + `◀ 1/N ▶` + chip `Tất cả/Trang bị/Đan/Bí Kíp/Khác/Đang mặc`), tự chọn món đầu (không còn khung trống). |
| **Kho Đồ (`shopBag.js`)** | 3 lồng → **0** | **0** | **0** | Gộp nút chuyển `Kho (X/25)` / `Túi (Y/125)` vào 1 lưới `5×4` phân trang + cột phải chi tiết & nút `Lấy ra túi`. |
| **Thuộc Tính (`profileUI.js`)** | 3 lồng → **0** | **0** | **0** | Bỏ khung ảnh dọc dài, đoạn mô tả 5 chỉ số, ô Hồn Hoàn trống `"Ô 1: Trống"`, khối tin đồn; nén thành 2 cột ngang (6 chip chỉ số + 5 dòng `+1/+10/Max` + lưới 12 ô trang bị tự tháo in-place). |
| **Võ Học & 300 Công Pháp (`skillLoadout.js`)** | 3 lồng → **0** | **0** | **0** | Tách 3 tab 1 hàng (`Bản Môn` / `Giang Hồ 300` / `7 Ô Chiêu`), bộ lọc gọn Phẩm/Vũ Khí + `Khớp vũ khí`, phân trang 6 bộ/trang, bỏ văn xuôi dài trong thẻ danh sách. |
| **Thú Cưỡi (`mounts.js`)** | 2 lồng → **0** | **0** | **0** | 5 dòng gọn bên trái không cần cuộn, sân khấu xem trước co khít bên phải kèm 1 dòng công năng + nút `Cưỡi Ngay / Mua`. |
| **Bản Đồ Lớn (`worldMap.js`)** | 2 lồng → **0** | **0** | **0** | Canvas chiếm **100%** diện tích; ẩn mặc định cột danh sách thành nút nổi `📍 Danh Sách (10)` trượt ngăn kéo & tự đóng khi chọn điểm; thanh chú thích 1 hàng ngang không rớt dòng; xóa dòng status trống. |
| **Sảnh 100 Bí Cảnh (`dungeonUI.js`)** | 2 lồng → **0** | **0** | **0** | Xóa hộp luật dài phía trên; 6 tab 1 hàng (`Đang Mở \| Bậc 1..5`), danh sách 6 dòng/trang + `◀ 1/N ▶`, cột phải chi tiết + nút `🌀 Vào Cổng Ngay`. |
| **Sơn Môn Tổng Quan & Đệ Tử (`sectSystem.js`)** | 2 lồng → **0** | **0** | **0** | Tab Đệ Tử dùng Master-Detail phân trang 5 người/trang; cột phải 4 dòng kiểm tra Phong Thân Truyền siêu gọn không cắt chữ + lưới 4 nút `Khao/Up/Đan/Công` đều 1 hàng. |
| **Chợ Liên Tài Khoản (`tradeUI.js`)** | 2 lồng → **1** | **0** | **0** | Xóa chân trang phím tắt PC, chống cắt chữ tên vật phẩm/giá bán, giữ nút `Khóa/Xác Nhận` ở `mobileFooterHtml` cho tab Giao Dịch. |
| **Nhiệm Vụ (`story.js`)** | 2 lồng → **0–1** | **0** | **0** | Ẩn câu giải thích dài ở Phó Bản Ẩn / Trụ Lôi, bỏ khung nét đứt trống khổng lồ khi chưa nhận nhiệm vụ phụ. |
| **Hồn Hoàn / Đột Phá (`cultivation.js`)** | 1 → **0** | **0** | **0** | Lưới 2×2 ô Hồn Kỹ vừa khít 1 màn hình ngang, nút `Bỏ qua (+80 Tu Vi)` nằm gọn ở `mobileFooterHtml`. |
| **Cài Đặt (`settingsUI.js`)** | 3 lồng → **0** | **0** | **0** | Ẩn hoàn toàn bảng 19 dòng phím tắt PC trên điện thoại; bố trí lưới 2×3 gồm Điều khiển, Âm thanh, UI Scale/Full, OTA, Máy chủ, Tài khoản/Đổi NV/Thoát. |
| **Chat Toàn Trang (`chatUI.js`)** | 2 lồng → **1** | **0** | **0** | Tab `Thế Giới` / `Hệ Thống` ẩn cột Đính kèm để danh sách tin nhắn chiếm 100% chiều rộng, thanh gõ tin 1 dòng sát đáy. |

---

## 3. Kết Quả Kiểm Chứng Thực Tế (`[Đã xác minh]`)
- **Kiểm tra cú pháp:** `node --check` trên **144/144** file `.js`/`.mjs` → **`0` lỗi**.
- **Node Unit Tests:** **24/24 PASS** (bao gồm `v181_chat_multitab_3slots.test.mjs`, `system_chat_dungeon_notices.test.mjs`, `smart_save_security.test.mjs`, `strict_single_device_kick.test.mjs`, v.v.).
- **Google Chrome thật — Audit DOM Geometry + Visual Inspection ([mobile_popups_audit.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/mobile_popups_audit.test.mjs)):**
  - **48/48 lượt kiểm định PASS** trên cả 3 kích thước điện thoại ngang (`667×375`, `800×360`, `844×390`): `0` tràn khung (`overflowPx <= 2`), `0` đè ép (`overlapCount === 0`), `0` chuỗi phím tắt PC, `0` cuộn vỏ ngoài, `0` cuộn lồng cuộn, `0` vi phạm 0-scroll trên các popup cố định/phân trang, `0` lỗi WCAG AAA `< 4.5`, `0` lỗi Console / Page / HTTP.
  - **Desktop PC (`1280×720`):** `isMobileClass: false`, giữ nguyên bảng phím tắt PC trong Cài Đặt, giữ nguyên thanh chân trang đầy đủ và `0` tràn ngang.
  - Đã tự mở kiểm tra trực tiếp ảnh chụp màn hình thật của toàn bộ popup tại `800×360` và `844×390`.
