# Báo Cáo Kiến Trúc & Kiểm Chứng E2E: 100% Server-Authoritative (Zero Chrome/Client Dependence) — `v2.13.4`

- **Dự án:** Đấu Tu Đại Lục (`dau-tu-dai-luc.pages.dev`)
- **Supabase Project:** `iogyrqqdibtstzsltgny`
- **Migration mới:** `database/migration_020_server_authoritative_dungeons_and_world.sql` (0 câu lệnh `DROP`/`DELETE`/`TRUNCATE`, áp dụng trực tiếp thành công lên DB live)
- **Phiên bản phát hành:** `v2.13.4` · Service Worker `dtdl-shell-v49`

---

## 1. Nguyên Nhân Gốc Rễ Lỗi 2 Người Vào Cùng 1 Bí Cảnh Nhưng 1 Người Thấy 90 Quái, Người Kia Thấy Phòng Trống
- Trước `v2.13.4`, `enterDungeon100Run()` gọi `buildDungeon100Floor()` cục bộ trên từng trình duyệt mà không chia sẻ trạng thái thực thể trên Server; các đồng bộ quái/Boss/sát thương không đi qua PostgreSQL authoritative nên khi 2 người vào lệch thời điểm hoặc chuyển trạng thái, danh sách quái và lượng máu lệch nhau hoàn toàn.
- **Giải pháp triệt để (100% Server-Authoritative, 0 Chrome-Host):**
  1. **PostgreSQL làm 1 Nguồn Sự Thật Duy Nhất:** `rpc_dungeon_enter_and_sync` tạo (hoặc lấy lại) đúng 1 dòng `public.dungeon_instances (dungeon_id, cycle_key)` duy nhất với `pg_advisory_xact_lock`, và tự gọi `app_private.spawn_dungeon_floor_entities(...)` để sinh toàn bộ quái thường, Tinh Anh, Boss Tầng / Boss Cuối bằng hàm băm quyết định `hashtext` ngay trong PostgreSQL.
  2. **Mọi đòn đánh đều là Input Intent gửi lên Server:** `G.hurtEnemy` với thực thể `isServerAuthoritative` **KHÔNG** trừ `e.hp` giả ở máy khách mà gom batch `~110ms` (`queueServerDungeonHit` → `flushServerDungeonActions` → `rpc_dungeon_apply_action`). PostgreSQL khóa dòng `FOR UPDATE`, kiểm tra chống cheat sát thương, cập nhật `hp`/`status`, tính `dungeon_contributions`, tự động mở **Tầng `X+1`** và sinh quái Tầng `X+1` (hoặc tổng kết + roll `0.1%` Bí Kíp `Triệu Hồi Khô Lâu` ở Bậc 4–5).
  3. **Realtime 2 lớp không bỏ sót gói:** Kênh riêng `dungeon_room:<instanceId>` phát delta authoritative `<150ms` kết hợp `postgres_changes` trên `dungeon_entities` & `dungeon_instances`.
  4. **Boss Thế Giới chung (`world_shared_entities`):** `rpc_world_sync_zone` & `rpc_world_apply_hit` đồng bộ máu Boss Thế Giới giữa mọi người chơi và tự hồi sinh theo đồng hồ PostgreSQL (`now() >= respawn_at`) ngay cả khi không có ai mở trình duyệt.
  5. **Sửa triệt để lỗi HUD chồng lấn:** Bổ sung `body.in-dungeon` trong `css/hud-jx2.css` và `css/style.css` dịch `#partyChatToggleBtn` và `#partyHudBox` sang trái `Top Cống Hiến` (`right: 256px` PC / `right: 204px` Mobile) → **0px chồng lấn**.
  6. **Hiến pháp kiến trúc trong `AGENTS.md`:** Bổ sung mục bắt buộc vĩnh viễn `LUẬT KIẾN TRÚC BẤT BIẾN: 100% SERVER-AUTHORITATIVE (ZERO CHROME/CLIENT DEPENDENCE)`.

---

## 2. Ma Trận 8/8 Hệ Thống Chung Đã Khóa Server-Authoritative

| # | Hệ Thống Thế Giới Chung | Bảng / RPC Authoritative Trên Supabase (`iogyrqqdibtstzsltgny`) | RLS | Realtime / Sync | Trạng Thái |
|---|---|---|---|---|---|
| 1 | **100 Bí Cảnh — Phòng, Quái, Boss, Tầng X+1, Cống Hiến** | `dungeon_instances`, `dungeon_entities`, `dungeon_contributions` · `rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action` (Migration 020) | `true` | `dungeon_room:<id>` + `postgres_changes` | **[Đã xác minh]** |
| 2 | **Sĩ Số Cổng 100 Bí Cảnh & Đồng Hồ Đếm Ngược 15p** | `dungeon_portal_occupancy` · `rpc_dungeon_join/leave/heartbeat/lobby_snapshot` (Migration 019) | `true` | `dungeon_lobby_global` + `postgres_changes` + RTT Clock Sync | **[Đã xác minh]** |
| 3 | **Boss Thế Giới Chung & Tự Hồi Sinh Server** | `world_shared_entities` · `rpc_world_sync_zone`, `rpc_world_apply_hit` (Migration 020) | `true` | Server `now() >= respawn_at` auto-respawn | **[Đã xác minh]** |
| 4 | **Sơn Môn Lộ Thiên 24/24, Cắm Cờ, Cổng Kép & Thủ Thành** | `open_world_sects`, `open_world_sect_members` · `rpc_sect_*` (Migration 006/008/011/012/015) | `true` | Supabase Realtime + Server DB 24/24 | **[Đã xác minh]** |
| 5 | **Giao Dịch 1-1 Đa Slot & Chợ Liên Tài Khoản** | `player_trades`, `market_listings`, `game_saves` · `rpc_trade_*_v2`, `smart_save_player` (Migration 002/014/018) | `true` | `FOR UPDATE` atomic swap + Realtime | **[Đã xác minh]** |
| 6 | **Tổ Đội, Kết Bạn, Chat Nhóm & PvP 1v1** | `player_parties`, `player_party_members`, `player_friendships`, `pvp_duels` · `rpc_party_*`, `rpc_duel_*` (Migration 013) | `true` | Realtime Broadcast + DB | **[Đã xác minh]** |
| 7 | **Rơi Bí Kíp Cực Hiếm (`0.1%` Triệu Hồi Khô Lâu B4–B5)** | `dungeon_rare_skill_rolls` · `rpc_roll_dungeon_rare_skill` (Migration 017, gọi trực tiếp trong `rpc_dungeon_apply_action`) | `true` | 100% Server Roll | **[Đã xác minh]** |
| 8 | **Phiên Đăng Nhập 1 Thiết Bị & Lưu Ngầm Tự Động** | `game_saves` (`session_token`, `save_revision`) · `claim_game_session`, `smart_save_player` (Migration 002/010/018) | `true` | Instant Kick + Worker Heartbeat | **[Đã xác minh]** |

---

## 3. Kết Quả Kiểm Chứng Thực Tế (Live Supabase + Real Google Chrome 2-Context CDP)

### A. Kiểm Chứng DB Live (`tests/server_authoritative_dungeon_sync.test.mjs`) — **4/4 Kịch Bản PASS**
1. **Kịch bản 1 — Vào lệch thời điểm (`#64 Vạn Ma Hỏa Quật`):** Nick A vào tạo phòng → 2s sau Nick B vào → **91 thực thể (`mobs_alive = 90`, `boss_alive = true`), trùng 100% tập UUID, tọa độ `(x, y)` và `hp`**.
2. **Kịch bản 2 — Chiến đấu & Cống Hiến real-time:** Nick A đánh & hạ 1 quái qua `rpc_dungeon_apply_action` → `mobs_alive` giảm `90 → 89`, quái chết biến mất khỏi danh sách của Nick B, `dungeon_contributions` cập nhật trùng khớp 100%.
3. **Kịch bản 3 — Chứng minh 0 phụ thuộc Chrome Host (Tắt Tab A → Tab B dọn Tầng 1 → Server tự lên Tầng 2):** Nick A mở phòng rồi ngắt kết nối hoàn toàn → Nick B một mình hạ toàn bộ quái + Boss Tầng 1 → PostgreSQL tự động trả về `floorAdvanced: true, newFloor: 2` kèm 5 thực thể mới của Tầng 2 → Nick A kết nối lại lập tức nhận thẳng **Tầng 2** & toàn bộ thực thể Tầng 2.
4. **Kịch bản 4 — Boss Thế Giới tự hồi sinh trên Server + Kiểm toán tĩnh Zero-Local-Spawn:** Nick A đánh giảm máu Boss Thế Giới `1000 → 600` (Nick B thấy đúng `600/1000`), hạ Boss → Server đặt `status = 'dead'` & `respawn_at = +15s`, sau `15.5s` gọi `rpc_world_sync_zone` → Server tự hồi sinh về `status = 'alive', hp = 1000`. Quét tĩnh xác nhận `dungeonUI.js` không còn gọi `buildDungeon100Floor()`.

### B. Kiểm Chứng Trình Duyệt Google Chrome Thật 2 Ngữ Cảnh (`tests/browser_server_authoritative_dungeon_sync.test.mjs`) — **PASS 100%**
- **2 tài khoản thật** (`qa_tr_mslot_a1` & `qa_tr_mslot_b1`) vào cùng Tổ Đội (`2/5`) và vào cùng Bí Cảnh đang mở (`#45 Phá Quân Cổ Mộ`, `13` tầng):
  - **Đồng nhất 100%:** Cả 2 màn hình Chrome nhận chung `serverInstanceId`, **70 thực thể giống hệt nhau từng UUID** trên `Tầng 1/13`.
  - **Hạ quái đồng bộ tức thì:** Tab A đánh chết `mob0` qua `G.hurtEnemy` → `flushServerDungeonActions` → Tab B cập nhật `mobs_alive: 69 → 68`, xóa `mob0` khỏi màn hình và cập nhật `#1 Thiên Kiếm Đ · 28.161 CH`.
  - **Kiểm tra ảnh chụp thật PC (`1280×720`) & Mobile (`800×360`):** `Chat Nhóm (2/5)` và `Tổ Đội (2/5)` nằm gọn bên trái `Top Cống Hiến` với **0px chồng lấn**; **`0` `console.error`, `0` `pageerror`, `0` lỗi HTTP `4xx/5xx`**.

