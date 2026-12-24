# Báo Cáo Triển Khai & Kiểm Chứng v1.8.3 — 100% Online NRO & Tự Lưu Ngầm 3 Nhịp

- **Phiên bản OTA:** `v1.8.3` (`shellCache: dtdl-shell-v12`, `runtimeCache: dtdl-runtime-v7`)
- **Nhánh làm việc → gộp:** `feat/nro-online-only-autosave` → `main`

---

## 1. Pha 1 — Xóa 100% Chế Độ Khách / Offline & Lưu Cục Bộ `[Đã xác minh — Runtime]`
- Gỡ bỏ hoàn toàn nút **Chơi Khách / Offline**, nút **💾 Lưu Ngay** (HUD PC, Mobile Drawer, Cài Đặt) và mục **Khôi Phục Bản Lưu Dự Phòng (3 Mốc)** trên UI người chơi ([game.html](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/game.html), [game.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js), [settingsUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/settingsUI.js), [hud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/hud.js)).
- Bảng `player_save_backups` 3 mốc xoay vòng trên Supabase DB vẫn được giữ nguyên phía server cho Admin nội bộ.
- [authService.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/authService.js), [supabaseCloud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js), [saveRepository.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/saveRepository.js), [saveSystem.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/saveSystem.js): bắt buộc đăng nhập/tạo tài khoản Supabase hợp lệ, ngừng ghi save nhân vật xuống `localStorage` và chủ động xóa sạch các key save/backup cũ (`purgeLegacyLocalSaves`).
- Tân trang màn hình Đăng Nhập & Tạo Tài Khoản Mới tông sáng vàng kem-trắng WCAG AAA, không autofill.

## 2. Pha 2 — Tự Lưu Ngầm 3 Nhịp & Single-Flight Mutex `[Đã xác minh — Runtime]`
- [smartSaveManager.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/smartSaveManager.js): khóa hàng đợi 1 luồng (`Single-Flight Mutex`) gộp mọi yêu cầu đồng thời (`maxParallel = 1`, `0` lỗi `REVISION_CONFLICT`).
- Xóa vĩnh viễn popup `REVISION_CONFLICT` ("Phát Hiện Bản Lưu Cloud Mới Hơn"); nếu server tăng `save_revision` do giao dịch nền trong lúc `session_token` vẫn hợp lệ thì tự đồng bộ êm.
- Gắn đủ 3 nhịp NRO:
  - **Nhịp 1:** Lưu ngầm định kỳ `50s` khi `dirty`.
  - **Nhịp 2:** Lưu tức thì tại Đột phá ([tribulation.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/tribulation.js)), Chợ/Giao dịch ([tradeUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/tradeUI.js)), Lò Rèn ([forging.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/forging.js)), Rơi đồ Sử Thi/Thần/Đan Lô, Hoàn thành Nhiệm vụ ([story.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/story.js)), Chuyển map/Gia Viên/Sơn Môn/Bí Cảnh/Thiên Giới ([homestead.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/homestead.js), [sectSystem.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/sectSystem.js), [teleport.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/teleport.js), [celestialRealm.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/celestialRealm.js)) + debounce `2s` khi cộng điểm ([profileUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/profileUI.js)) / đổi kỹ năng ([skillLoadout.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/skillLoadout.js)).
  - **Nhịp 3:** `keepalive: true` khi ẩn/thoát trang + tự kiểm tra đồng bộ phiên/revision khi quay lại tab.
- **[Static Inspection — SQL Migration 005]:** Đã tạo [database/migration_005_nro_autosave_tune.sql](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_005_nro_autosave_tune.sql) định nghĩa `public.check_game_session()` và xác nhận khóa `rpc_save_game` / `rpc_market_buy_listing`. Do plugin Supabase MCP của IDE vẫn gặp lỗi OAuth phía máy chủ (`Unrecognized client_id`) và máy không có `supabase` CLI / `psql`, SQL chưa tự chạy trực tiếp từ terminal; client có fallback kiểm tra qua `rpc_load_game` mượt mà và đã copy sẵn SQL vào Clipboard để dán chạy 1 lần trong Supabase SQL Editor.

## 3. Pha 3 — Hard-Freeze & Đá Phiên Kiểu NRO `[Đã xác minh — Runtime]`
- **Trùng tài khoản (`SESSION_REPLACED`):** Đóng băng tức thì gameplay (`G.networkFrozen = true`, `G.pause = 1`), dừng Realtime & autosave, xóa RAM token, hiện `#nroDisconnectOverlay` chỉ có duy nhất nút `"🚪 Về Màn Hình Đăng Nhập"` (không có nút chơi cục bộ).
- **Mất mạng (`offline` / lỗi liên tiếp):** Đóng băng tức thì gameplay, hiện `#nroOfflineOverlay` tự thử nối lại 5 lần + nút `"🚪 Về Màn Hình Đăng Nhập"` (không có nút chơi cục bộ).

## 4. Lỗi Phụ Phát Hiện & Vá Tận Gốc Trong QA
- **Async UI Page Race Condition:** Khi mở trang Chợ (`tradeUI.js`) hoặc Chat (`chatUI.js`) trên mạng thật rồi nhanh tay chuyển sang Cài Đặt / trang khác, phản hồi Supabase trả về muộn từng ghi đè trang đang mở. Đã thêm `pageNavToken` trong [uiManager.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/uiManager.js) để hủy sạch render lỗi thời.

## 5. Kết Quả Kiểm Chứng Tự Động `[Đã xác minh]`
- `node --check`: 100% file `js/**/*.js`, `sw.js`, `scripts/**/*.mjs`, `tests/*.mjs` (`0` lỗi).
- `12/12` Node test suites PASS (gồm file mới 100% [tests/nro_online_autosave.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/nro_online_autosave.test.mjs)).
- Chrome thật 10 cụm ([tests/browser_e2e_full.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_e2e_full.mjs)): **10/10 PASS** trên PC `1280×720` & Mobile `844×390` (`0` console/page/HTTP/WCAG error).
- Chrome thật Multi-Tab + Supabase Live ([tests/browser_2tab_sync_auth_map.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_2tab_sync_auth_map.test.mjs)): **PASS cả Local lẫn Cloudflare Pages Live** (`v1.8.3`, `dtdl-shell-v12`, 2 tab cùng nick đá phiên tức thì, `offline` đóng băng gameplay, `0` lỗi Console/CSP/404).
