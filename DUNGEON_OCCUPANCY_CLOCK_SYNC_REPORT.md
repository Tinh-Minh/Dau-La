# Báo Cáo Đồng Bộ Sĩ Số 100 Bí Cảnh & Đồng Hồ Server Authoritative (`v2.13.3`)

- **Phiên bản phát hành:** `2.13.3` (`SHELL_CACHE = 'dtdl-shell-v48'`, `RUNTIME_CACHE = 'dtdl-runtime-v21'`)
- **Nhánh làm việc:** `feat/sync-dungeon-occupancy-and-server-clock` → gộp sạch vào `main` (giữ nguyên 100% nhánh `feat/unique-46-class-gender-characters-and-full-sync`)
- **Supabase Migration Live:** [migration_019_dungeon_occupancy_sync.sql](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_019_dungeon_occupancy_sync.sql) — áp dụng trực tiếp `Success` trên `iogyrqqdibtstzsltgny`, **`0` từ khóa `DROP`/`DELETE`/`TRUNCATE`**, bật RLS kín (`relrowsecurity = true`) và thêm vào publication `supabase_realtime`.

---

## 1. Nguyên Nhân Gốc Đã Xác Minh `[Đã xác minh]`

1. **Lệch sĩ số giữa người trong Bí Cảnh (`1/25`) và người đứng ngoài Sảnh (`0/25`):**
   - Trong [supabaseCloud.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js), cờ `_dungeons100SchemaReady` đang là `false` và DB live chưa có bảng đếm sĩ số theo thời gian thực cho các cổng Bí Cảnh; hàm `requestEnterDungeon100Portal` rơi về cộng `inst.player_count` cục bộ trên RAM của riêng máy Nick A nên máy Nick B ngoài Sảnh luôn đọc `0/25`.
2. **Lệch đồng hồ đếm ngược ~9 giây giữa 2 máy (`10:09` vs `10:18`):**
   - Trong `fetchServerWorldClock()` của `supabaseCloud.js`, cờ `_worldClockSchemaReady = false` khiến hàm trả thẳng `Date.now()` của hệ điều hành từng máy thay vì hiệu chỉnh theo giờ PostgreSQL Server. Do đó đồng hồ hai máy lệch nhau bao nhiêu giây thì đếm ngược Bí Cảnh lệch bấy nhiêu giây.

---

## 2. Giải Pháp Đã Triển Khai

### A. Supabase Authoritative Occupancy & Server Clock (`database/migration_019_dungeon_occupancy_sync.sql`)
- Tạo bảng **`public.dungeon_portal_occupancy`** (`dungeon_id`, `cycle_key`, `user_id`, `character_name`, `status` ∈ `'active'|'left'|'expired'`, `joined_at`, `last_seen_at`, `left_at`) với unique index `(dungeon_id, cycle_key, user_id)` chống đếm trùng 1 người, bật RLS (chỉ `SELECT` công khai, mọi ghi qua `SECURITY DEFINER` RPC) và kích hoạt `supabase_realtime`.
- 4 RPC Authoritative:
  - `public.rpc_dungeon_join`: khóa giao dịch theo cổng (`pg_advisory_xact_lock`), dọn người quá hạn `> 45s` (`expired`), tự động rời cổng cũ nếu người chơi đổi cổng, chặn cứng khi đầy (`DUNGEON_FULL`), trả về `{ ok, activeCount, maxPlayers, members, serverNowMs }`.
  - `public.rpc_dungeon_leave`: chuyển `status = 'left'`, trả `activeCount` mới nhất & `serverNowMs`.
  - `public.rpc_dungeon_heartbeat`: gia hạn `last_seen_at = now()`, dọn các bản ghi mất heartbeat quá `45s`, trả `activeCount` & `serverNowMs`.
  - `public.rpc_dungeon_lobby_snapshot`: dọn bản ghi quá hạn `45s` và trả `serverNowMs` + map `countsByDungeon` cho toàn bộ 100 Bí Cảnh trong 1 gói duy nhất.

### B. Client Realtime, Server Clock & Giao Diện Sảnh Zero-Flash
- **[worldClock.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/worldClock.js) & [supabaseCloud.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js):** Bổ sung `applyServerNowSample(serverNowMs, t0, t1)` tính `offsetMs = Math.round(serverNowMs - (t0 + t1) / 2)` và xuất `getSyncedServerNow()`; `fetchServerWorldClock()` gọi trực tiếp `rpc_dungeon_lobby_snapshot` khi khởi động & hiệu chỉnh lại mỗi `60s`.
- **[dungeonPortalScheduler.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/dungeonPortalScheduler.js):** Thay đếm cục bộ giả bằng `dungeonOccupancyStore` duy nhất; gọi `rpc_dungeon_join` khi vào, bật heartbeat `15s`, gọi `rpc_dungeon_leave` (hỗ trợ `keepalive: true` trên `pagehide`/`beforeunload`, `G.exitDungeon`, và `forceReturnToLogin`), phát Broadcast `dungeon_occupancy_event` thống nhất 1 mẫu thông báo:
  - Vào: `🚪 [Tên] đã vào #[ID] [Tên Bí Cảnh] (X/Y người)`
  - Rời: `🚪 [Tên] đã rời #[ID] [Tên Bí Cảnh] (Y/Z người)`
- **[realtimeMultiplayer.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js):** Đăng ký kênh toàn cục `realtime:dungeon_lobby_global` (Broadcast `< 200ms` + `postgres_changes` bảng `dungeon_portal_occupancy` làm lớp dự phòng hội tụ).
- **[dungeonUI.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/dungeonUI.js), [dungeonEngine.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/dungeonEngine.js) & [game.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js):** Cập nhật in-place Zero-Flash (không vẽ lại danh sách/không giật scroll) trên Sảnh 100 Bí Cảnh mỗi giây & khi có sự kiện Realtime; hiển thị đồng bộ `👥 X/Y người` ngay trên `#dungeonHudBar` + bảng `Top Cống Hiến` trong Bí Cảnh; gỡ bỏ hoàn toàn dòng thừa `"Nhấn ESC hoặc X để đóng"` ở chân Sảnh 100 Bí Cảnh.

---

## 3. Kết Quả Kiểm Chứng Thực Tế `[Đã xác minh]`

1. **Migration 019 trên Supabase Live:** `relrowsecurity = true`, `in_realtime = true`, `0` từ khóa `DROP`/`DELETE`/`TRUNCATE`; kiểm chứng trực tiếp dọn quá hạn `45s` trên DB thật (`last_seen_at = now() - 50s` → `rpc_dungeon_lobby_snapshot` tự chuyển `status = 'expired'`, `has_left_at = true`, `activeCount = 0`).
2. **Cú pháp:** `node --check` 127 file JS/MJS → **`0` lỗi**.
3. **Suite Live Supabase ([dungeon_occupancy_and_clock_sync.test.mjs](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/dungeon_occupancy_and_clock_sync.test.mjs)):** **2/2 PASS** (khử độ lệch đồng hồ 9 giây xuống `0ms`, kiểm chứng đủ luồng `1/25 → 2/25 → trùng join giữ 2/25 → đổi cổng tự rời cổng cũ → 1/25 → 0/25`, khóa `DUNGEON_FULL`).
4. **Google Chrome Thật 2 Contexts Song Song ([browser_dungeon_occupancy_and_clock_sync.test.mjs](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_dungeon_occupancy_and_clock_sync.test.mjs)):**
   - Cố tình giả lập độ lệch đồng hồ OS 9 giây (`-5000ms` vs `+4000ms`) trước khi đồng bộ.
   - Đã chụp & đối chiếu trực quan 2 ảnh màn hình song song (`Context A` trong `#61 Địa Sát Rừng Yêu Thú` vs `Context B` đứng ngoài Sảnh 100 Bí Cảnh):
     - Cả 2 màn hình hiện cùng thông báo `🚪 Kiếm Đế QA đã vào #61 Địa Sát Rừng Yêu Thú (1/25 người)`.
     - Cả 2 màn hình hiện chính xác **`1/25 người`** và cùng đồng hồ đếm ngược **`00:07` === `00:07`** (độ lệch `<= 1s`).
     - B vào cùng cổng → cả 2 lên **`2/25 người`**; A rời → **`1/25 người`**; B rời → **`0/25 người`**.
     - Không còn dòng `"Nhấn ESC hoặc X để đóng"` ở đáy Sảnh; **`0` `console.error`, `0` `pageerror`, `0` lỗi `403/404/500`**.
5. **Toàn bộ Unit Regression (`tests/*.mjs`):** **45/45 PASS (100%)**.

