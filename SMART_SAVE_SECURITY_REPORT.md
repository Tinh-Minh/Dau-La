# BÁO CÁO TRIỂN KHAI & KIỂM CHỨNG — GÓI 1: LƯU GAME THÔNG MINH & BẢO MẬT
**Dự án:** Đấu Tu Đại Lục (`G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc`)  
**Nhánh làm việc:** `feat/smart-save-security` *(tách từ `main` `afdf740`, chưa push lên GitHub theo đúng yêu cầu)*  
**Phạm vi:** SQL Migration Supabase (`database/`), Client Smart Hybrid Save & Anti-XSS (`js/`, `sw.js`), Kiểm thử tự động (`tests/`). **Không chỉnh sửa** `desktop/`, `mobile/`, và bảo toàn 100% chế độ Khách (`guest_offline`) cùng dữ liệu save cũ (`v20`).

---

## 1. Kiến Trúc Đã Triển Khai

### 1.1. Tầng Cơ Sở Dữ Liệu & Bảo Mật (`database/migration_002_smart_save_security.sql`)
- **Kiểm toán kiến trúc thực tế (Pha 1):** Khớp chính xác 100% tên bảng đang chạy trên dự án Supabase `iogyrqqdibtstzsltgny` (`public.game_saves`, `public.player_profiles`, `public.market_listings`, `public.market_payouts`, `public.world_chat_messages`, `public.arena_fighters`, `public.arena_matches`, `public.world_global_registry`, `public.auction_lots`, `app_private.account_credentials`, `app_private.account_sessions`).
- **Mở rộng Schema (idempotent):**
  - Bổ sung vào `public.game_saves`: `session_token uuid`, `save_revision bigint NOT NULL DEFAULT 1`, `last_cloud_save_at timestamptz`, `last_backup_at timestamptz`, `schema_version integer NOT NULL DEFAULT 20`, `device_info text`, cùng ràng buộc `CHECK (save_revision >= 1)` và `CHECK (schema_version >= 1)`.
  - Tạo bảng `public.player_save_backups` lưu xoay vòng tối đa **3 mốc dự phòng** (`slot_index BETWEEN 1 AND 3`, `UNIQUE(user_id, slot_index)` + index `idx_player_save_backups_user_created`).
  - Tạo bảng `public.cheat_flags` (`id`, `user_id`, `flag_code`, `severity`, `details jsonb`, `created_at`) thu hồi toàn quyền (`REVOKE ALL`) của `PUBLIC, anon, authenticated` và gắn RLS deny-all — chỉ RPC `SECURITY DEFINER` / admin được ghi & đọc.
  - Bổ sung `CHECK` chặn số âm cho tiền tệ/giá/số lượng trên các bảng kinh tế hiện có.
- **Khóa chặt RLS trên 100% bảng:**
  - `ENABLE ROW LEVEL SECURITY` và `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` đối với `anon, authenticated` trên toàn bộ bảng công khai; mọi thay đổi dữ liệu bắt buộc đi qua RPC `SECURITY DEFINER SET search_path = public, app_private`.
  - Danh tính luôn xác định từ phía server qua `app_private.resolve_actor_user_id(p_token)` (ưu tiên `auth.uid()`, fallback sang kiểm tra hash phiên hợp lệ trong `app_private.account_sessions`; tuyệt đối không tin `user_id` do client gửi).
- **Hệ RPC Server-Authoritative:**
  - `public.claim_game_session(p_device_info, p_token)`: sinh `session_token` UUID mới, ghi DB, vô hiệu hóa phiên thiết bị trước và trả về `{ session_token, save_revision, payload, last_cloud_save_at }`.
  - `public.smart_save_player(p_session_token, p_expected_revision, p_is_milestone, p_milestone_reason, p_payload, p_token)`:
    - Khóa dòng bằng `SELECT ... FOR UPDATE`.
    - Kiểm tra khớp `session_token` → sai trả `SESSION_REPLACED`.
    - Kiểm tra `p_expected_revision = current_revision` → lệch trả `REVISION_CONFLICT` kèm `server_revision` và `server_payload`.
    - Rate limit: `>= 20 giây` cho lưu định kỳ, `>= 2 giây` cho Mốc Vàng → vi phạm trả `RATE_LIMITED` + `retry_after_sec`.
    - Sanity check delta theo thời gian thực: kiểm tra trần tăng `gold`, `lv`/cảnh giới, chỉ số âm, `bag.length <= 125`, đối chiếu Đan Lô/Công Pháp `isDivineUnique` với `world_global_registry` → bất thường sẽ từ chối ghi đè, âm thầm ghi `cheat_flags` và trả `SANITY_REJECTED`.
    - Tự động chụp bản save trước khi ghi đè vào `player_save_backups` theo vòng xoay `slot 1 → 2 → 3` mỗi `>= 15 phút` hoặc tại các mốc lớn (`breakthrough`, `divine_drop`, `pre_restore`).
  - `public.list_save_backups(p_token)` & `public.restore_save_backup(p_slot_index, p_session_token, p_token)`: xem & khôi phục an toàn (chụp bản hiện tại trước khi khôi phục và tăng `save_revision`).
  - `public.rpc_market_buy_listing_safe(...)`: khóa 2 bên mua/bán theo thứ tự `user_id ASC FOR UPDATE` chống deadlock & chống dupe click đúp.
  - `public.sanitize_game_text(...)` & gia cố `public.rpc_chat_post_message(...)`: lọc thẻ HTML/`<script>`/`javascript:` và giới hạn tốc độ chat `2 giây/tin`.

### 1.2. Tầng Client — Smart Hybrid Save, Bảo Vệ Phiên & Anti-XSS (`js/`)
- **`js/core/smartSaveManager.js` (mới):**
  - Lưu cục bộ tức thời luôn hoạt động cả khi offline (`dirty = true` + `save_revision`).
  - Lưu Cloud tự động theo lịch mỗi **60 giây** khi `dirty === true`.
  - Lưu Cloud tức thì tại **5 Mốc Vàng (`saveNowMilestone`)**: Đột phá cảnh giới (`cultivation.js`, `tribulation.js`), Mua/Bán Chợ (`tradeUI.js`), Cường hóa Lò Rèn (`forging.js`), Rơi vật phẩm Sử Thi/Cấp Thần/Đan Lô Thần (`divineManuals50.js`, `furnaces.js`, `pillRecipes100.js`), và khi ẩn/đóng tab (`visibilitychange` / `pagehide` qua `fetch(..., { keepalive: true })` trong `game.js`).
  - Xử lý trọn vẹn `SESSION_REPLACED` (dừng auto-save Cloud + hiện modal vàng kem chuẩn WCAG), `REVISION_CONFLICT` (không ghi đè bản cũ + hiện modal tải bản mới hơn), `RATE_LIMITED` (hàng đợi thử lại an toàn), `SANITY_REJECTED`, và tự động đồng bộ lại khi kết nối mạng trở lại (`online`).
  - Hỗ trợ 3 mốc dự phòng xoay vòng cho cả tài khoản Cloud lẫn Chế Độ Khách (`localStorage`).
- **`js/services/supabaseCloud.js`:** Hỗ trợ `keepalive: true`, truyền `p_token` & transport mới (`setSmartSaveRpcTransport`), đồng thời tự động fallback êm sang `rpc_save_game`/`rpc_load_game` **chỉ khi** Supabase trả HTTP `404` (tức là admin chưa dán chạy Migration 002 trên Dashboard).
- **`js/core/sanitize.js` (mới):** Cung cấp `escapeHtml`, `sanitizeUserText`, `sanitizeEntityName` và đã áp dụng bịt kín 100% điểm `innerHTML` có dữ liệu người dùng tại `game.js`, `saveSystem.js`, `settingsUI.js`, `tradeUI.js`, `sectSystem.js`, `profileUI.js`.
- **`js/systems/settingsUI.js` & `js/render/hud.js`:** Hiển thị chỉ báo đồng bộ gọn trên HUD PC & Mobile, và bổ sung bảng trạng thái Smart Save + mục **🕰️ Khôi Phục Bản Lưu Dự Phòng (3 Mốc)** với xác nhận 2 bước đúng tông nền vàng kem WCAG AAA.
- **`sw.js`:** Nâng khóa cache lên `dtdl-shell-v8` / `dtdl-runtime-v7`.

---

## 2. Kết Quả Kiểm Chứng — Tách Rõ Runtime-Verified & Static Inspection

### 2.1. `[Runtime-Verified]` — Đã Chạy Thật & Đạt 100% PASS
1. **Quét bảo mật tĩnh trên mã nguồn (`js/`, `database/`, `game.html`, `sw.js`):**
   - `0` khóa `service_role` hoặc mật khẩu DB bị lộ trong mã nguồn.
   - `0` đường dẫn ghi PostgREST trực tiếp (`/rest/v1/game_saves`, `/rest/v1/cheat_flags`, `/rest/v1/player_save_backups`) trong `js/`.
2. **Kiểm tra cú pháp toàn cục (`node --check`):**
   - **98 / 98** file (`js/**/*.js` + `sw.js` + `tests/*.mjs`) → **`0` lỗi cú pháp**.
3. **Bộ kiểm thử Smart Save & Security mới (`tests/smart_save_security.test.mjs`) — PASS 100%:**
   - Kịch bản 1: Lưu cục bộ + Tự động đồng bộ Cloud sau 60s khi `dirty` + Lưu tức thì tại Mốc Vàng (`breakthrough`, `forge_enhance`, `market_trade`, `divine_drop`).
   - Kịch bản 2: `REVISION_CONFLICT` khi `expected_revision` cũ → không ghi đè mất dữ liệu mới hơn trên server.
   - Kịch bản 3: `SESSION_REPLACED` khi thiết bị thứ 2 gọi `claim_game_session` → khóa ghi Cloud tức thì cho thiết bị cũ.
   - Kịch bản 4: `SANITY_REJECTED` (hack vàng/cấp bất thường) ghi âm thầm `cheat_flags` và từ chối ghi đè; `RATE_LIMITED` tôn trọng giới hạn 20s thường / 2s mốc vàng.
   - Kịch bản 5: Offline lưu cục bộ `dirty` → `online` tự đẩy đồng bộ + xoay vòng 3 mốc dự phòng & khôi phục an toàn (cả Cloud lẫn Chế Độ Khách).
   - Kịch bản 6: Chống XSS (`<script>`, `<img onerror=...>`, `javascript:`), tương thích ngược save cũ `v20`, và xác minh cấu trúc RLS/RPC trong file SQL migration.
4. **Hồi quy toàn bộ 9 / 9 bộ test trong `tests/*.mjs` — PASS 100%:**
   - `smart_save_security.test.mjs` — PASS
   - `cluster1_world.overnight.test.mjs` — PASS
   - `cluster2_economy.overnight.test.mjs` — PASS
   - `cluster3_combat_craft.overnight.test.mjs` — PASS
   - `cluster4_social_life.overnight.test.mjs` — PASS
   - `cluster5_state_save.overnight.test.mjs` — PASS
   - `map_sea_anim.overnight.test.mjs` — PASS
   - `realtime_stress.test.mjs` (`80` người chơi đồng thời, `8,000` frames hợp lệ, `400` frames cheat bị chặn) — PASS
   - `browser_e2e_full.mjs` trên **Google Chrome thật qua CDP** — **10 / 10 cụm PASS**:
     - `consoleErrors: []`, `pageErrors: []`, `httpErrors: []`, `failedRequests: []`.
     - PC `1280×720`: `12/12` popup (`950` text nodes) → `0` lỗi WCAG `< 4.5`, `0` ảnh gãy, `0` HUD đè.
     - Mobile ngang `844×390`: `9/9` popup (`777` text nodes, bao gồm trang **Cài Đặt — Lưu Thông Minh & 3 Mốc Dự Phòng** kiểm chứng thực tế bấm `#setSaveNow` → `#setRefreshBackups` → nút xác nhận 2 bước `slot=true, 2-step=true`) → `0` lỗi WCAG, `0` ảnh gãy.

### 2.2. `[Static Inspection]` — Phần SQL Migration Chưa Chạy Trực Tiếp Lên Production DB
> ⚠️ **Lưu ý trung thực:** File [`database/migration_002_smart_save_security.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_002_smart_save_security.sql) đã được kiểm tra kỹ về cú pháp PostgreSQL, khớp chính xác tên bảng/cột của schema hiện tại, cân bằng 12 khối `$$` trong giao dịch `BEGIN ... COMMIT` và được mô phỏng trạng thái trong `tests/smart_save_security.test.mjs`. **Tuy nhiên, file SQL này CHƯA được chạy trực tiếp lên cơ sở dữ liệu Supabase live (`iogyrqqdibtstzsltgny`)** từ phiên làm việc này. Client vẫn hoạt động bình thường nhờ cơ chế fallback HTTP `404` cho đến khi bạn thực hiện 3 bước dán chạy bên dưới.

---

## 3. Hướng Dẫn Chạy SQL Migration Trên Supabase Dashboard

1. Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard) → chọn project **`iogyrqqdibtstzsltgny`** → mở mục **SQL Editor** → bấm **New query**.
2. Mở file [`database/migration_002_smart_save_security.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_002_smart_save_security.sql), copy toàn bộ nội dung dán vào SQL Editor và bấm **Run** (file hoàn toàn idempotent, chạy lại nhiều lần không lỗi).
3. Chạy nhanh truy vấn kiểm chứng sau ngay trong SQL Editor để xác nhận Migration đã áp dụng 100%:

```sql
-- 1. Xác nhận 100% bảng public đều đã bật RLS
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Xác nhận 2 bảng mới player_save_backups & cheat_flags cùng cột mới trên game_saves
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'game_saves'
  AND column_name IN ('session_token', 'save_revision', 'last_cloud_save_at', 'last_backup_at', 'schema_version');

-- 3. Xác nhận các hàm RPC mới đã sẵn sàng
SELECT proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND proname IN (
    'claim_game_session',
    'smart_save_player',
    'list_save_backups',
    'restore_save_backup',
    'rpc_market_buy_listing_safe',
    'rpc_chat_post_message',
    'sanitize_game_text'
  )
ORDER BY proname;

-- 4. Xác nhận anon & authenticated KHÔNG còn quyền ghi trực tiếp lên game_saves / cheat_flags
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('game_saves', 'cheat_flags', 'player_save_backups')
  AND grantee IN ('anon', 'authenticated');
```

---

## 4. Danh Sách Commit Trên Nhánh `feat/smart-save-security`
1. `7fba11b` — `feat(db): add migration_002 smart hybrid save, RLS lock, 3-slot backups, cheat_flags & XSS guard` (Pha 2)
2. `46ae5a3` — `feat(client): add Smart Hybrid Save, session lock, 3-slot backup restore UI & XSS sanitization` (Pha 3)
3. *(Commit Pha 4 ngay sau báo cáo này)* — `test(security): verify smart hybrid save, bump sw cache & add Phase 4 report` (Pha 4)

---

## 5. Checklist Test Tay Nhanh Trên Trình Duyệt (1 Phút)
1. Mở game bằng link local phía dưới → vào **Chế Độ Khách** hoặc đăng nhập tài khoản → quan sát góc trên HUD có biểu tượng đồng bộ gọn.
2. Mở **Cài Đặt (⚙️)** → bấm **💾 Lưu Ngay** → bấm **↻ Tải danh sách** ở mục **🕰️ Khôi Phục Bản Lưu Dự Phòng (3 Mốc)** → xác nhận xuất hiện Mốc `#1`, bấm **Khôi phục** sẽ hiện xác nhận 2 bước (**Xác nhận khôi phục** / **Hủy**).
3. Chuyển sang chế độ **Mobile ngang** (`📱 Mobile` hoặc F12 `844×390`) → mở lại **Cài Đặt** xác nhận nền vàng kem dễ đọc, không vỡ chữ hay đè nút.
4. Thử đột phá cảnh giới hoặc cường hóa ở Lò Rèn → kiểm tra trạng thái lưu tự động cập nhật mốc tức thì.
5. (Sau khi chạy Migration 002 trên Supabase) Mở game cùng 1 tài khoản trên 2 tab/thiết bị khác nhau → tab cũ sẽ nhận cảnh báo `SESSION_REPLACED` và tự dừng ghi đè Cloud.
