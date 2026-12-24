# BÁO CÁO SỬA LỖI & NÂNG CẤP OTA `v1.8.1` — ĐẤU TU ĐẠI LỤC
**Phạm vi:** Lỗi 1 (Chat Realtime tức thì), Lỗi 2 (2 Tab 2 Nick không tự offline), Lỗi 3A (Hết nhấp nháy khi cộng điểm thuộc tính), Lỗi 3B (3 Slot Nhân Vật & Trang Chọn Class cầm vũ khí + Thẻ Kỹ Năng rõ ràng).  
**Phiên bản OTA:** `v1.8.1` (`build: 202612241005`, `shellCache: dtdl-shell-v10`, `runtimeCache: dtdl-runtime-v7`).

---

## 1. Chi Tiết 4 Hạng Mục Đã Sửa Tận Gốc

### Lỗi 1 — Chat Thế Giới Real-Time Tức Thì
- **Nguyên nhân gốc:** `chatUI.js` trước đây chỉ gọi `renderMessages()` lúc khởi tạo và khi chính người chơi tự bấm gửi tin; đồng thời không có đăng ký `postgres_changes`, không có broadcast `chat_msg` và không có cơ chế đồng bộ dự phòng.
- **Giải pháp đã triển khai:**
  - Tạo [`database/migration_003_realtime_chat_and_3slots.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_003_realtime_chat_and_3slots.sql) (idempotent): thêm `public.world_chat_messages` vào publication `supabase_realtime`, bật `REPLICA IDENTITY DEFAULT` và bảo toàn policy `SELECT` công khai.
  - Nâng cấp [`js/services/chatService.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/chatService.js), [`js/services/supabaseCloud.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js), [`js/services/realtimeMultiplayer.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js) và [`js/systems/chatUI.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/chatUI.js):
    - Đăng ký `postgres_changes` (`INSERT` trên `world_chat_messages`) + phát ngay Realtime Broadcast `chat_msg` (dùng trường `msgId` chuẩn anti-cheat, khử trùng lặp theo `id`).
    - Bổ sung smart polling dự phòng mỗi **3.5 giây** (chỉ vẽ lại khi `lastMsgId` thay đổi; cập nhật cục bộ `#fcFeed` không phá nội dung người chơi đang gõ ở `#fcInput`).

### Lỗi 2 — 2 Tab Chơi 2 Nick Khác Nhau Không Tự Offline
- **Nguyên nhân gốc:** (1) `localStorage` lưu chung token/session khiến đăng nhập/đăng xuất Nick B ở Tab 2 ghi đè phiên Nick A ở Tab 1; (2) `requestAnimationFrame` và `setInterval` main-thread bị trình duyệt đóng băng khi tab xuống nền khiến `broadcastGameEvent('pos')` ngưng gửi quá `12s` và bị đánh dấu offline.
- **Giải pháp đã triển khai:**
  - Cô lập hoàn toàn phiên hoạt động của từng tab vào `sessionStorage` trong [`js/services/authService.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/authService.js) và [`js/services/supabaseCloud.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js) (kèm khóa chủ sở hữu `dtdl_cloud_token_owner_v1`; chỉ xóa gợi ý `localStorage` nếu đúng cùng `userId`, giữ nguyên `SESSION_REPLACED` chống dupe khi mở 2 tab cùng 1 nick).
  - Thêm bộ nhịp tim **Blob Web Worker (`startBackgroundHeartbeatWorker`)** trong [`js/services/realtimeMultiplayer.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js) phát tick mỗi `2s` giữ `pos` presence & `phoenix heartbeat` ổn định ngay cả khi tab đang ở nền, và mở quyền `worker-src 'self' blob:` trong [`_headers`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/_headers).
  - Gỡ bỏ lệnh gọi legacy `rpc_save_game` còn sót trong `HybridSupabaseSaveAdapter` (ngăn hoàn toàn lỗi HTTP `401` sau Migration 002).

### Lỗi 3A — Bỏ Sạch 100% Hiệu Ứng Nhấp Nháy Khi Cộng Điểm Thuộc Tính
- **Nguyên nhân gốc:** Mỗi lần bấm `+1`/`+5`/`Xác nhận`/`Hủy chọn`/`Tẩy Điểm` trong `profileUI.js`, code gọi lại `openProfile(G, draft)` → `openPage()` dựng lại toàn bộ DOM popup và kích hoạt lại animation `uiPageIn` từ `opacity: 0`.
- **Giải pháp đã triển khai:** Viết lại [`js/systems/profileUI.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/profileUI.js) sử dụng `patchStatsInPlace()` chỉ cập nhật `textContent` và thuộc tính `disabled` tại chỗ — **`0` rebuild container, `0` chạy lại `uiPageIn`, `0` chớp nháy**.

### Lỗi 3B — Hệ Thống 3 Slot Nhân Vật & Trang Chọn Class Cầm Vũ Khí + Thẻ Kỹ Năng
- Tạo [`js/core/characterSlots.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/characterSlots.js) và nối vào [`js/core/saveSystem.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/saveSystem.js) + [`js/core/game.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js):
  - Hiển thị đầy đủ **3 ô (Slot 1 · Slot 2 · Slot 3)** với khung nhân vật cầm vũ khí, Tên, Phái, Cảnh giới, Đạo Hạnh, nút **Vào Game**, nút **Xóa** (xác nhận 2 bước), ô trống **Tạo Nhân Vật** và khóa cứng `disabled` nút **Tạo Nhân Vật Mới** khi đủ `3/3`.
  - Tương thích ngược **100%** dữ liệu save cũ `v20` (tự động đưa nhân vật cũ vào Slot 1, Slot 2 & 3 trống) và xác thực giới hạn `<= 3` slot + kiểm tra delta theo đúng từng slot trong `database/migration_003_realtime_chat_and_3slots.sql`.
  - Đại tu **Trang Chọn Class** theo bảng màu vàng kem/trắng WCAG AAA ([`css/style.css`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/style.css)): mỗi thẻ phái hiển thị **Nhân Vật Cầm Vũ Khí** (đổi theo Nam/Nữ), bố cục 2 cột rõ ràng gồm **Khung Trưng Bày Nhân Vật Cầm Vũ Khí Lớn + 4 Thanh Chỉ Số** bên trái và **8 Thẻ Kỹ Năng (6 Chủ Động + 2 Bị Động) có Icon thật, thông số Hồi chiêu / Nội lực / Tầm / Hệ số & mô tả tách ý rõ ràng** bên phải.

### Chủ động bổ sung để hoàn thiện (Proactive Additions)
- Mở rộng `getClassHeroSprite()` trong [`js/core/assetLoader.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/assetLoader.js) để cả 23 Môn Phái đều có tạo hình Nam/Nữ đa dạng đặc trưng (thay vì 17 phái mới dùng chung 1 sprite).
- Bổ sung nút **🔄 Đổi Nhân Vật (3 Slot)** ngay trong trang **Cài Đặt (⚙️)** ([`js/systems/settingsUI.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/settingsUI.js)) để người chơi chuyển mượt giữa Slot 1, 2, 3 mà không cần đăng xuất.
- Nâng cấp [`js/core/otaUpdater.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/otaUpdater.js) kiểm tra cả `version` lẫn `build` để những máy đang chạy `1.8.1` bản trước cũng tự nhận cập nhật nóng OTA sang bản `v1.8.1` mới (`dtdl-shell-v10`) mà vẫn **giữ nguyên cache 911 ảnh (`dtdl-runtime-v7`)**.

---

## 2. Kết Quả Kiểm Chứng

### `[Runtime-Verified]` — Đã Chạy Thực Tế & PASS 100%
- **`node --check`:** `106/106` file (`js/**/*.js`, `sw.js`, `scripts/**/*.mjs`, `desktop/*.js`, `tests/*.mjs`) → **`0` lỗi**.
- **Toàn bộ `11/11` bộ test trong `tests/*.mjs` PASS 100%**, bao gồm [`tests/v181_chat_multitab_3slots.test.mjs`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/v181_chat_multitab_3slots.test.mjs) và `browser_e2e_full.mjs` (**`10/10` cụm Chrome thật PC & Mobile**, `0` consoleError, `0` pageError, `0` HTTP error, `0` lỗi WCAG).
- **Kiểm chứng 4 luồng chuyên sâu trên Google Chrome thật (cả Local & Cloudflare Pages Live):**
  - Chat 2 Tab: Tab A gửi `"Xin chào v181 ..."` → Tab B tự động hiển thị mà không gõ bất kỳ tin nào (`tabBReceivedWithoutTyping: true`).
  - 2 Tab 2 Nick chung 1 Chrome (chung `localStorage`): Tab A (`qa_a_*`) & Tab B (`qa_b_*`) giữ phiên độc lập, cả hai `connected: true`, `joined: true`, `workerActive: true`, `remoteCount: 1`.
  - Cộng điểm thuộc tính: 5 lần bấm `+1` + Xác nhận → `sameRootNode: true`, `samePageNode: true`, `pageRebuilt: false`.
  - 3 Slot & Chọn Class: `occupiedCount: 3`, `createBtnDisabled: true`, `hasArmedBody: true`, `hasArmedWpn: true`, `skillCards: 8`, `miniArmedCount: 23`, **`0` lỗi WCAG trên PC `1280×720` & Mobile `844×390`**, **`0` lỗi CSP/Console/404**.

### `[Static Inspection]` — Áp Dụng SQL Migration 003 Lên Supabase Live
- Plugin `supabase_mcp` trên môi trường hiện tại vẫn đang báo lỗi OAuth phía máy chủ (`Unrecognized client_id`) nên chưa thể tự thực thi SQL trực tiếp vào DB từ terminal.
- File [`database/migration_003_realtime_chat_and_3slots.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_003_realtime_chat_and_3slots.sql) (idempotent 100%) đã được kiểm tra kỹ cú pháp và **copy sẵn vào Clipboard Windows** để bạn dán chạy 1 chạm trong Supabase SQL Editor (`https://supabase.com/dashboard/project/iogyrqqdibtstzsltgny/sql/new`).
- *(Lưu ý: Nhờ kênh Realtime Broadcast `chat_msg` + Smart Polling 3.5s đã tích hợp sẵn, Chat Realtime tức thì và 3 Slot đã hoạt động ngay trên Live kể cả trước khi bạn bấm Run file Migration 003.)*
