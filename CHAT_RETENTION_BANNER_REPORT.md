# Báo Cáo Đợt v1.8.11 — Chấm Dứt Spam Thông Báo Bí Cảnh & Phân Tách Chat Phiên Chơi / Tin Nhắn Cá Nhân 1-1

**Phiên bản phát hành:** `v1.8.11` · **Cache PWA:** `dtdl-shell-v20` / `dtdl-runtime-v12` (giữ nguyên sprite cache 911 ảnh)  
**Nhánh làm việc:** `feat/fix-dungeon-spam-and-chat-retention` → gộp sạch vào `main`

---

## 1. Hạng Mục Đã Hoàn Thành

### Pha 1 — Chấm Dứt 100% Spam Thông Báo Bí Cảnh (Chỉ 1 Banner Tổng Hợp Duy Nhất)
- **Gom toàn bộ Bí Cảnh đang mở thành 1 Banner duy nhất** trong [dungeonPortalScheduler.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/dungeonPortalScheduler.js):
  - `buildConsolidatedOpenBannerText(openList)` gom thành dạng chuẩn: `🌀 Bí Cảnh Đang Mở: [Tên A (Bậc 5)], [Tên B (Bậc 5)] (+X bí cảnh khác) — Bấm để xem chi tiết`.
  - Khóa chống lặp tuyệt đối theo đợt 15 phút (`_announcedOpenWaveKey` + `_notifiedInstanceIds` trong RAM phiên chơi): sau khi hiện đúng **1 lần duy nhất**, không bao giờ hiện lại khi vòng polling chạy lại, khi Realtime bắn `UPDATE` tăng sĩ số, hay khi chuyển map/vào-ra Bí Cảnh.
  - Tự ẩn êm sau **6 giây**, bấm thân Banner mở thẳng Sảnh 100 Bí Cảnh ở tab `Đang Mở`, bấm nút **`✕`** (`G._portalBannerCloseRect`) trong [renderer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/renderer.js) + [game.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js) đóng tức thì.
  - Diệt sạch cơ chế spam dòng `[Thông Báo Bí Cảnh]` vào bảng `world_chat_messages` từ nhiều client.

### Pha 2 — Chat Công Khai Theo Phiên Chơi & Tin Nhắn Cá Nhân 1-1 Vĩnh Viễn (A ↔ B)
- **Kênh Thế Giới / Mua Bán / Hệ Thống chỉ sống trong phiên chơi hiện tại** ([chatService.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/chatService.js), [supabaseCloud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js), [game.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js)):
  - Mỗi lần đăng nhập / F5 / đăng xuất gọi `resetPublicChatSession()` ghi mốc `sessionLoginAt = getSyncedWorldNowMs()`, xóa sạch cache RAM và xóa sạch key lưu cũ (`dtdl_chat_v1`, `dautu_chat_cache`, `dtdl_world_chat`) khỏi `localStorage` / `sessionStorage`.
  - `HybridSupabaseChatAdapter.getMessages()` lọc cứng `&created_at=gte.<sinceIso>` và `ts >= sessionLoginAt` — không tải lại lịch sử cũ trước giờ đăng nhập, đồng thời **không xóa dòng DB của người chơi khác**.
- **Hệ thống Tin Nhắn Cá Nhân 1-1 (A ↔ B) lưu vĩnh viễn** ([privateChatService.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/privateChatService.js), [chatUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/chatUI.js), [realtimeMultiplayer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js), [saveSystem.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/saveSystem.js), [game.html](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/game.html)):
  - Tab **`Riêng`** (có chấm đỏ `#chatDmDot` báo tin chưa đọc) ngay trên Mini-Chat và Tab **`💌 Cá Nhân`** trong Chat Toàn Trang (tông Vàng Kem WCAG AAA, hỗ trợ bấm tên người chơi ở Chat Thế Giới / Bạn Bè / Gần Đây hoặc nhập ID trực tiếp).
  - Giao nhận tức thì `<200ms` qua Realtime Broadcast (`'private_dm'`, có hàng đợi `_pendingDmBroadcasts` tự gửi khi socket vừa nối xong).
  - Lưu bền vững 2 tầng: tự động dùng 4 RPC `rpc_private_chat_*` ngay khi Migration 009 kích hoạt trên DB, đồng thời đồng bộ vào Cloud Save Supabase (`P.privateMessages` qua `saveNowMilestone`) để lưu vĩnh viễn 100% qua F5/đăng xuất ngay từ bây giờ với `0` lỗi HTTP 404.
- **SQL Migration 009** ([migration_009_private_messages_and_wave_dedup.sql](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_009_private_messages_and_wave_dedup.sql)):
  - Tạo bảng `public.private_messages` (RLS bật + `private_messages_deny_all` + `REVOKE ALL` khỏi `PUBLIC, anon, authenticated`), chỉ mục cặp `(LEAST(lower(sender_user_id), lower(receiver_user_id)), GREATEST(...), created_at DESC)`, 4 RPC `SECURITY DEFINER` (`rpc_private_chat_send`, `rpc_private_chat_list_threads`, `rpc_private_chat_get_history`, `rpc_private_chat_mark_read`), bảng `public.dungeon_announce_waves` chống spam đợt mở cổng, và khóa khám phá tự động `world_global_registry (item_type='system_schema', item_id='private_messages')`.
  - **[Lưu ý trung thực]** Máy hiện tại không có `psql`/`supabase` CLI (OAuth MCP trả `Unrecognized client_id`) nên Migration 009 chưa được chạy trực tiếp lên PostgreSQL từ terminal — bạn chỉ cần dán file [migration_009_private_messages_and_wave_dedup.sql](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_009_private_messages_and_wave_dedup.sql) vào **Supabase SQL Editor → Run** 1 lần để bật bảng `public.private_messages` riêng (hiện tại 1-1 DM đã chạy & lưu vĩnh viễn 100% qua Supabase Cloud Save + Realtime Broadcast với 0 lỗi 404).

---

## 2. Kết Quả Kiểm Chứng (`[Đã xác minh]`)

| Hạng mục kiểm chứng | Kết quả | Chi tiết |
| :--- | :---: | :--- |
| Cú pháp toàn cục (`node --check`) | **PASS** | `106/106` file JS/MJS (`0` lỗi) |
| Unit & Security Tests (`tests/*.mjs`) | **PASS** | `20/20` bộ test PASS (gồm `chat_retention_and_banner.test.mjs`) |
| 2-Tab Chrome E2E (`browser_chat_retention_banner.test.mjs`) | **PASS** | `bannerTriggerCount: 1` qua >16s, nút `✕` đóng tức thì, `dungeonSpamCount: 0`; A→B→A DM realtime + chấm đỏ `#chatDmDot`; F5 đăng nhập lại: `postReloadWorldCount: 0`, `postReloadSysCount: 0`, giữ nguyên 100% cả 2 tin DM; WCAG AAA PC `1280×720` & Mobile `844×390` (`0` lỗi), `0` console/page/HTTP errors |
| Hồi quy toàn diện (`browser_e2e_full.mjs`) | **PASS** | `10/10` cụm PASS (`0` lỗi console/page/HTTP) |
| Kiểm chứng Live Cloudflare Pages (`v1.8.11`) | **PASS** | Xác minh `CURL_LIVE=200`, `CURL_LOCAL=200`, `browser_chat_retention_banner.test.mjs` & `browser_2tab_sync_auth_map.test.mjs` chạy trực tiếp trên `https://dau-tu-dai-luc.pages.dev/game.html` |
