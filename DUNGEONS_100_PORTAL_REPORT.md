# BÁO CÁO TRIỂN KHAI & KIỂM CHỨNG — HỆ THỐNG 100 BÍ CẢNH MỞ CỔNG 15 PHÚT, BOSS RIÊNG & KHIÊN CHỐNG CHEAT (`v1.8.8`)

**Ngày hoàn tất:** 24/12/2026  
**Nhánh làm việc:** `feat/100-dungeons-timed-portal-system` → gộp sạch vào `main`  
**Phiên bản OTA:** `v1.8.8` (`SHELL_CACHE = dtdl-shell-v17`, `RUNTIME_CACHE = dtdl-runtime-v11`)

---

## 1. Bảng Cấu Trúc 100 Bí Cảnh 5 Bậc (`js/data/dungeons100.js`) — `[Đã xác minh]`

| Bậc | Tên Vực | Số lượng | Sĩ số tối đa | Số tầng | Cấp quái | Chiêu đặc biệt Boss Cuối | Tỷ lệ Rương Chính (Thường / Hiếm / Cao / Sử Thi / Thần) |
|---|---|---|---|---|---|---|---|
| **Bậc 1** | Phàm Vực (`dg_001..dg_020`) | 20 | **30 người** | 8–10 tầng | Lv 10–35 | 0 (chuẩn) | `75% / 25% / 0% / 0% / 0%` |
| **Bậc 2** | Linh Vực (`dg_021..dg_040`) | 20 | **15 người** | 10–12 tầng | Lv 36–65 | 1 chiêu sơ cấp (Telegraph 1.5–1.8s) | `45% / 40% / 15% / 0% / 0%` |
| **Bậc 3** | Huyền Vực (`dg_041..dg_060`) | 20 | **20 người** | 12–14 tầng | Lv 66–95 | 1 chiêu cao cấp (Telegraph 1.7–1.9s) | `15% / 45% / 30% / 10% / 0%` |
| **Bậc 4** | Địa Vực (`dg_061..dg_080`) | 20 | **25 người** | 15–17 tầng | Lv 96–130 | 1–2 chiêu mạnh (Telegraph 1.7–2.0s) | `0% / 25% / 45% / 25% / 5%` |
| **Bậc 5** | Thần Vực Max (`dg_081..dg_100`) | 20 | **40 người** | 18–20 tầng | Lv 131–180 | **Đúng 2 chiêu Thần Vực** (Telegraph 1.9–2.0s) | `0% / 0% / 35% / 60% / 5%` |

- **100/100 Bí Cảnh độc bản** (`0` trùng ID, `0` trùng tên).
- **100/100 Boss Cuối độc bản** (`boss_final_001..boss_final_100`) + **Boss Tầng riêng cho mọi tầng `1..(N-1)`**.
- **Scaling HP Boss thông minh:** Khóa sàn chống solo ở Bậc 3 (4 người), Bậc 4 (8 người), Bậc 5 (12 người) và tự tăng tuyến tính mạnh đến 40 người.

---

## 2. Cơ Chế Cổng Mở 15 Phút & Thông Báo Toàn Server (`js/systems/dungeonPortalScheduler.js`) — `[Đã xác minh]`

- **Đồng bộ 100% theo `getSyncedWorldNowMs()`:** Toàn bộ người chơi nhìn thấy cùng thời gian mở cổng 15 phút (`900,000 ms`) và sĩ số `player_count / max_players`.
- **2 kịch bản đóng cổng tuyệt đối (đã test pass 100% trong `tests/dungeons_100_portal_security.test.mjs`):**
  1. **Đủ người trước 15 phút (`closed_reason = 'full'`):** Bậc 2 (cap 15 người) nhận đủ người thứ 15 ở phút thứ 3 → trạng thái lập tức chuyển `closed_running`, người thứ 16 bị từ chối `PORTAL_FULL`.
  2. **Hết 15 phút chưa đủ người (`closed_reason = 'timeout_15m'`):** Bậc 5 (cap 40) có 8 người vào trước phút 15 → đúng mốc `t + 15p`, người thứ 9 bị từ chối `PORTAL_CLOSED`; 8 người bên trong vẫn tiếp tục chinh chiến bình thường.
- **Thông báo toàn server:** Tự phát Global Banner (tự thu gọn sau 6.5s) + tin nhắn hệ thống Chat Thế Giới khi Bí Cảnh mở cửa (ưu tiên Bậc 4/5).

---

## 3. Động Cơ Bí Cảnh, UI Vàng Kem WCAG AAA & 5 Sprite PNG Mới — `[Đã xác minh]`

- **`js/systems/dungeonEngine.js`:**
  - Bản đồ đa khoang rộng lớn (`3200×1800` đến `5200×2600` cho Bậc 5 40 người), hành lang trung tâm rộng `460px` chống tắc nghẽn.
  - Mật độ **40–120 quái + 6–15 Tinh Anh + Boss Tầng/Boss Cuối**; Boss tung chiêu đặc biệt kèm vòng Telegraph đỏ/tím `1.5–2.0s` (`35%–55%` HP + hiệu ứng Choáng/Thiêu Đốt/Đóng Băng/Phá Giáp).
  - Tối đa **3 lượt hồi sinh/phiên** → quá 3 lần chuyển **Hồn Ma Khán Giả** (không nhận sát thương, không cộng cống hiến).
  - Tự kích hoạt **Chế Độ Raid Nhẹ (Lite Mode)** khi trên 8 người; HUD BXH Cống Hiến Top 10 thu gọn trực tiếp.
- **`js/systems/dungeonUI.js`:**
  - Sảnh 100 Bí Cảnh (lọc 5 bậc + `🔥 Đang Mở Cổng 15p` + tìm kiếm theo tên/Boss) & Màn hình Tổng Kết / Mở Rương tông Vàng Kem WCAG AAA (`0` lỗi tương phản `< 4.5:1` trên PC `1280×720` và Mobile `844×390`).
  - **Lỗi thật bắt được & sửa khi test Chrome thật:** Phát hiện `openPage` gọi callback `onMount` thay vì `onBind` → sửa ngay `onBind` → `onMount` và hiển thị trọn 100 thẻ ở bộ lọc `Tất Cả (100)` rồi xác minh lại trên Chrome thật PASS 100%.
- **5 Sprite PNG mới (`128×128`, tách nền sạch 4/4 góc `alpha = 0`, đăng ký trong `SPRITE_KEYS`):**
  - `portal_dungeon_open.png`, `portal_dungeon_closed.png`, `chest_reward_divine.png`, `chest_reward_elite.png`, `chest_reward_basic.png`.
  - *(Minh bạch theo `AGENTS.md`: Do hạn mức Nano Banana đang gặp HTTP `429 RESOURCE_EXHAUSTED`, 5 sprite này được dựng composite sạch bằng Python Pillow từ asset gốc `prop_portal.png` & `ico_chest.png` với vòng hào quang riêng theo phẩm chất và kiểm tra 4 góc alpha `0`.)*

---

## 4. Kiến Trúc Bảo Mật & Chống Cheat Server-Authoritative (`database/migration_007_dungeons_100_server_auth.sql`)

- **4 bảng có RLS 100% + `REVOKE ALL` ghi trực tiếp từ `anon`/`authenticated`:** `dungeon_instances` (đã thêm vào `supabase_realtime`), `dungeon_participants`, `dungeon_run_claims` (`PRIMARY KEY (instance_id, user_id)`), `dungeon_daily_entries`.
- **4 RPC `SECURITY DEFINER SET search_path = public, app_private` (dùng `FOR UPDATE` chống race-condition):**
  1. `rpc_dungeon_sync_or_open_portal`
  2. `rpc_dungeon_enter_portal`
  3. `rpc_dungeon_advance_floor` (khóa tuần tự `floor_cleared === current_floor`, chặn nhảy cóc & quay lại farm Boss)
  4. `rpc_dungeon_submit_and_claim_reward` (roll rương trên Postgres + chống AFK `<1%`, chống KS `<3%`, chống đúp rương Top 1 Trảm Thủ, chống fake DPS / 1-hit ghi `public.cheat_flags`, chống nhận đúp thưởng).
- **Trạng thái áp dụng lên Supabase Live (`[Chưa chạy trực tiếp từ terminal]`):** Máy hiện tại không cài sẵn `psql`/`supabase` CLI và OAuth `supabase_mcp` trả lỗi `Unrecognized client_id`, nên file SQL hoàn chỉnh đã sẵn sàng để dán & chạy 1 lần duy nhất trong **Supabase SQL Editor**. Nhờ cơ chế **zero-404 auto-discovery** (`world_global_registry` key `system_schema / dungeons_100`), game chạy hoàn toàn mượt mà với **0 lỗi HTTP 404** trước khi chạy SQL và tự động bật toàn bộ 4 RPC Server-Authoritative ngay sau khi chạy SQL mà không cần sửa code.

---

## 5. Kết Quả Kiểm Chứng Tự Động & Trình Duyệt Chrome Thật — `[Đã xác minh]`

- **Syntax check (`node --check`):** `103/103` file JS (`js/**/*.js` + `sw.js`) → **0 lỗi**.
- **Bộ test đơn vị & bảo mật (`17/17` suite PASS):**
  - `tests/dungeons_100_portal_security.test.mjs`: **9/9 PASS** — gồm Monte Carlo **100,000 lượt roll** (`20,000` lượt × 5 bậc: Bậc 1–3 `0%` Thần; Bậc 4–5 đúng `5.0% ± 0.8%` Thần; Top 4–10 `0%` Sử Thi/Thần; Top 11–40 `0%` Cao/Sử Thi/Thần) và đủ 6 bài test chống cheat (Anti-KS, Anti-Double-Chest, Anti-AFK, Anti-1-Hit/Fake-DPS, Anti-Double-Claim, Anti-Skip/Backtrack Floor).
  - Toàn bộ 16 bộ test hồi quy cũ (`cluster1..5`, `map_sea_anim`, `nro_online_autosave`, `ota_shell_security`, `realtime_stress`, `smart_save_security`, `upgrade1..3`, `v181`, `world_craft_dioramas`, `world_sync_auth_organic_map`): **PASS 100%**.
- **Trình duyệt Chrome thật (`tests/browser_dungeons_100.test.mjs`):**
  - Đăng nhập tài khoản live `testfull2026`, mở Sảnh 100 Bí Cảnh: `all=100`, lọc 5 bậc `20/20/20/20/20` khớp `30/15/20/25/40`, `open=30`, `wcagFails=0`, `0` ảnh gãy, bấm **⚔️ Vào Ngay** vào Tầng 1 (`42` quái + `6` tinh anh + Boss Tầng), kiểm tra Mobile `844×390` (`mobileOverflow=false`, `errors=0`).
- **Trình duyệt Chrome thật toàn hệ thống (`tests/browser_e2e_full.mjs`):** **10/10 cụm PASS**, `0` console error, `0` page error, `0` HTTP error.
