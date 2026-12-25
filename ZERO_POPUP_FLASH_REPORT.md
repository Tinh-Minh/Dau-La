# Báo Cáo Sửa Lỗi v2.9.2 — Triệt Tiêu 100% Nháy Chớp Khi Mở Popup & Chuyển Tab (PC + Mobile)

- **Phiên bản:** `2.9.2` (`dtdl-shell-v38` / `dtdl-runtime-v19`)
- **Ngày hoàn tất:** 25/12/2026
- **Môi trường kiểm chứng:** Quét tĩnh CSS/JS, Real Chrome CDP trên **3 độ phân giải** (`1280×720` PC, `800×360` & `844×390` Mobile ngang), `tests/mobile_popups_audit.test.mjs` (`48/48` PASS) và toàn bộ `33/33` unit test suites.

---

## 1. Các Nguyên Nhân Gây Nháy Chớp Đã Gỡ Bỏ Triệt Để

| File | Nguyên nhân gây nháy trước đó | Đã sửa triệt để (`v2.9.2`) |
|---|---|---|
| `css/ui-pages.css` | `@keyframes uiPageIn` (`opacity: 0 → 1`, `scale(0.99 → 1)` 160ms) chạy lại trên MỌI lần mở popup/đổi tab; `#ui { transition: opacity 0.16s }`; `.ui-page-backdrop { backdrop-filter: blur(8px) }` gây chớp đen 1 frame GPU Android WebView; `:hover { filter: brightness(...) }` | Xóa hoàn toàn `@keyframes uiPageIn`; ép `animation: none !important; transition: none !important; opacity: 1 !important;` cho toàn bộ vỏ popup/tab/nút; bỏ `backdrop-filter` thay bằng scrim tĩnh `rgba(20, 13, 6, 0.62)`; bổ sung `-webkit-tap-highlight-color: transparent !important` & kích thước cố định `16×16` cho icon tiền tệ |
| `css/inventory-visual.css`, `css/style.css` | `@keyframes jxEquipFlash`, `jxArrayPulse`, `equipFlash`, `transition: transform/filter`, `#ov { backdrop-filter: blur(8px) }`, `filter: brightness(...)` | Gỡ sạch các keyframes nháy, bỏ `backdrop-filter` trên `#ov`, tắt `filter: brightness` chớp khi bấm |
| `js/core/uiManager.js` | `openPage()` gọi `root.innerHTML = ...` phá hủy toàn bộ `.ui-page`, header, icon tiền tệ và thanh tab `.ui-nav-tabs` trên mỗi lần chuyển tab/popup | Tái kiến trúc **Persistent Shell (`ensurePersistentShell`) + Hoán Đổi Nguyên Tử (`replaceChildrenAtomic`)**: giữ nguyên cùng 1 DOM node `.ui-page`, giữ nguyên `.ui-nav-tabs` (chỉ đổi `.active`), cập nhật số tiền tệ tại chỗ (không vẽ lại `<img>`), hoán đổi `.ui-body` trong 1 nhịp đồng bộ `replaceChildren()` |
| `js/core/personalHubShell.js` | Mỗi lần bấm 1 trong 7 Tab Dọc (`Bối Bao ↔ Kho ↔ Nhân Vật ↔ Võ Học ↔ Thú Cưỡi ↔ Đột Phá ↔ Cài Đặt`) đều dựng lại toàn bộ `.jx-hub-root`, thanh đỉnh, dải tiền tệ, cột tab dọc và tải lại ảnh nhân vật | Giữ nguyên **100% cùng 1 DOM node** `.jx-hub-root`, `.jx-hub-header`, `.jx-inv-currencies`, `.jx-hub-vrail`; tự động giữ nguyên node `<img class="jx-hero-portrait">` đã decode khi chuyển `Bối Bao ↔ Nhân Vật`; chỉ hoán đổi `.jx-hub-content` bằng `replaceChildrenAtomic()` |
| `js/systems/inventoryUI.js`, `js/systems/shopBag.js`, `js/systems/chatUI.js` | Gọi `closeAllPages(G)` trước khi mở Lò Rèn / Đan Đường / Quán Trọ (lộ khe hở đóng-trước-mở-sau); mini-chat gán `listEl.innerHTML` trực tiếp | Xóa sạch 4 lời gọi `closeAllPages(G)` dư thừa trước khi chuyển popup; chuyển mini-chat sang `replaceChildrenAtomic()` |

---

## 2. Kết Quả Kiểm Chứng Thực Tế Trên Chrome Thật (CDP)

- **Quét tĩnh CSS & JS (`tests/zero_popup_flash.test.mjs`):** `0` keyframe nháy còn sót, `tap-highlight` tắt 100%, `backdrop-filter: none !important`, Persistent Shell + Atomic Swap xác minh đầy đủ.
- **Kiểm chứng 6 luồng chuyển liên tục (24+ chuyển đổi × 3 viewport = 72+ chuyển đổi):**
  1. `PersonalHubShell` 7 tab dọc: `Bối Bao → Kho → Nhân Vật → Võ Học → Thú Cưỡi → Đột Phá → Cài Đặt → Bối Bao`
  2. 4 tab lọc Bối Bao: `Tất cả → Thường Dùng → Trang Bị → Tạp Mục`
  3. Toàn bộ tab Sơn Môn: `Tổng Quan → Đệ Tử → Xây Dựng → Thủ Thành`
  4. Bộ lọc 100 Bí Cảnh: `Đang Mở → Bậc 1 → Bậc 5`
  5. Tab Chat mở rộng: `Thế Giới → Hệ Thống → Cá Nhân`
  6. Nhảy thẳng giữa các popup: `Sơn Môn → Bối Bao → Bản Đồ → 100 Bí Cảnh`
  - **PC `1280×720`:** PASS (`animationName === 'none'`, `opacity === 1`, cùng 1 node `.ui-page` / `.jx-hub-root` / `.jx-hub-vrail` / `.ui-nav-tabs`, `0` khung rỗng, `0` tràn khung, `0` lỗi console/page/404).
  - **Mobile `800×360` & `844×390`:** PASS 100% cùng bộ tiêu chí.
- **Mobile Popups Audit (`tests/mobile_popups_audit.test.mjs`):** **48/48 PASS** (`0` overflow, `0` overlap, `0` WCAG `< 4.5`, `0` lỗi).
- **Hồi quy toàn dự án:** `node --check` 100% JS/MJS (`0` lỗi), **`33/33`** bộ Unit Test PASS.

