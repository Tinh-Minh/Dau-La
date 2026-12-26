# Báo Cáo Kiểm Chứng Hệ Thống 2 Chỉ Số Sức Mạnh Vật Lý / Ma Pháp & Kỹ Năng Cực Hiếm Triệu Hồi Khô Lâu (`v2.13.0`)

**Ngày phát hành:** 26/12/2026  
**Nhánh làm việc:** `feat/dual-physical-magic-power-and-skeleton-summon` → `main`  
**Phiên bản:** `2.13.0` (`shellCache: dtdl-shell-v45`, `runtimeCache: dtdl-runtime-v21`)

---

## 1. Bảng Phân Loại Sức Mạnh Vật Lý / Ma Pháp Đủ 23 Môn Phái (`js/config/factions.js`)

| # | Mã Phái | Tên Môn Phái | Vai Trò MOBA | Hướng Chính (`primaryPowerType`) |
| :-: | :--- | :--- | :--- | :---: |
| 1 | `kimcuong` | Kim Cương Tự (Thể Tu) | Đỡ Đòn Thuần | **Vật Lý (`physical`)** |
| 2 | `haothienchuy` | Hạo Thiên Chùy | Đấu Sĩ + Đỡ Đòn | **Vật Lý (`physical`)** |
| 3 | `thatsatkiem` | Thất Sát Kiếm | Sát Thủ + Đấu Sĩ | **Vật Lý (`physical`)** |
| 4 | `uminhlinhmieu` | U Minh Linh Miêu | Sát Thủ Thuần | **Vật Lý (`physical`)** |
| 5 | `hanbang` | Hàn Băng Tuyết Cung | AD / Xạ Thủ Thuần | **Vật Lý (`physical`)** |
| 6 | `huyetsat` | Huyết Sát Ma Tông | Đấu Sĩ + Sát Thủ | **Vật Lý (`physical`)** |
| 7 | `thanhphong` | Thanh Phong Tiêu Dao Phái | AD + Sát Thủ | **Vật Lý (`physical`)** |
| 8 | `nguthu` | Ngự Thú Tông | AD + Đấu Sĩ | **Vật Lý (`physical`)** |
| 9 | `khoiloi` | Khôi Lỗi Môn | Đỡ Đòn + Support | **Vật Lý (`physical`)** |
| 10 | `longtoc` | Long Tộc Cổ Chiến | Đấu Sĩ Thuần | **Vật Lý (`physical`)** |
| 11 | `duocvuong` | Dược Vương Cốc | Đấu Sĩ + Support | **Vật Lý (`physical`)** |
| 12 | `thienco` | Thiên Cơ Các | Sát Thủ + Support | **Vật Lý (`physical`)** |
| 13 | `hondon` | Hỗn Độn Cổ Phái | Đỡ Đòn + AD | **Vật Lý (`physical`)** |
| 14 | `hoaphuonghoang` | Hỏa Phượng Hoàng | Pháp Sư Thuần | **Ma Pháp (`magic`)** |
| 15 | `cuubaoluuly` | Cửu Bảo Lưu Ly Tháp | Support / Trợ Thủ Thuần | **Ma Pháp (`magic`)** |
| 16 | `lamnganthao` | Lam Ngân Thảo | Support + Pháp Sư | **Ma Pháp (`magic`)** |
| 17 | `thaicuc` | Thái Cực Đạo Môn | Đỡ Đòn + Pháp Sư | **Ma Pháp (`magic`)** |
| 18 | `cuutieuloi` | Cửu Tiêu Lôi Điện | Pháp Sư + Sát Thủ | **Ma Pháp (`magic`)** |
| 19 | `vandoc` | Vạn Độc Giáo | Pháp Sư + AD | **Ma Pháp (`magic`)** |
| 20 | `tinhthan` | Tinh Thần Các | AD + Pháp Sư | **Ma Pháp (`magic`)** |
| 21 | `amluat` | Âm Luật Cung | Support + AD | **Ma Pháp (`magic`)** |
| 22 | `quycoc` | U Minh Quỷ Cốc | Pháp Sư + Đỡ Đòn | **Ma Pháp (`magic`)** |
| 23 | `cothuvien` | Cổ Thư Viện (Nho Tu) | Pháp Sư + Support | **Ma Pháp (`magic`)** |

- **Tổng kết:** `13` phái Vật Lý + `10` phái Ma Pháp = **`23/23` phái** (`138/138` kỹ năng khai báo rõ `damageType: 'physical' | 'magic' | 'true'`).
- **Tương thích ngược tài khoản cũ (`normalizeLegacyPlayerDualStats`):** Tự quy đổi sạch dữ liệu cũ chỉ có `atk`/`def` sang `physicalPower`, `magicPower`, `physicalDef`, `magicDef` (`0` `NaN`).
- **Màu số sát thương bay lên (`js/core/game.js`):** Vật Lý `#ffb74d` / `#ff3d00` (bạo), Ma Pháp `#b388ff` / `#e040fb` (bạo), Chuẩn `#ffffff`.

---

## 2. Xác Nhận Server-Authoritative Tỉ Lệ Rơi `0.1%` B4–B5 Trên Supabase (`database/migration_016_rare_skeleton_skill_drop.sql`)
- **Đã áp dụng trực tiếp lên Supabase Live (`iogyrqqdibtstzsltgny`)** — sạch `0` lệnh phá hủy (`DROP`/`DELETE FROM`/`TRUNCATE`).
- **Bảng `public.rare_skill_drops`:** `rowsecurity = true`, chỉ cho `SELECT` công khai (vinh danh người nhặt), `REVOKE INSERT/UPDATE/DELETE` khỏi `anon/authenticated`.
- **RPC `public.rpc_roll_dungeon_rare_skill(p_dungeon_tier, p_dungeon_id, p_token)`:**
  - Xác thực phiên qua `app_private.account_sessions` (đã xác minh live: token rỗng trả `{ ok: false, error: 'AUTH_REQUIRED', dropped: false }`).
  - Khóa cứng `p_dungeon_tier NOT IN (4, 5)` → trả ngay `TIER_NOT_ELIGIBLE` (`0%` ở B1, B2, B3 và ngoài map).
  - Chống spam qua `app_private.rare_skill_roll_log (user_id, dungeon_key)` (`ALREADY_ROLLED`).
  - Xác suất server-side chính xác `random() < 0.001` (**`0.1%`**), ghi nhận vào `public.rare_skill_drops` và trao `skill_book_summon_skeleton` kèm thông báo toàn server.

---

## 3. Xác Nhận Kỹ Năng `Triệu Hồi Khô Lâu` & Tài Nguyên Nano Banana
- **Tài nguyên Nano Banana (đã cắt nền sạch 4/4 góc alpha = `0`, HTTP `200`):**
  - `assets/sprites/skill_summon_skeleton.png` (`128×128`, `34,120 bytes`, corners alpha `[0, 0, 0, 0]`)
  - `assets/sprites/summon_skeleton_sheet.png` (`512×128`, 4 khung chuẩn hóa Idle / Walk-L / Walk-R / Spectral Slash, `61,675 bytes`, corners alpha `[0, 0, 0, 0]`)
- **Kiểm chứng thông số chuẩn (`tests/dual_power_and_skeleton_summon.test.mjs`):**
  - Nhân vật mẫu `maxMP = 1000`, `maxHP = 5000`, `physicalDef = 300`, `magicDef = 280`, `magicPower = 1200`, `physicalPower = 400`:
    - Mana tiêu hao = **`20`** (chính xác `2%` của `1000`, MP `1000 → 980`).
    - Khô Lâu sinh ra có `maxHP = 5000`, `physicalDef = 300`, `magicDef = 280` (`100%` chủ), **`attackPower = 600`** (chính xác `50%` của `magicPower = 1200`, `damageType = 'magic'`), `remainingMs = 180000` (`3 phút`).
    - Giả lập trôi hết `180s` → tự tan biến sạch (`0` con sót lại).
    - Gọi `4` lần liên tiếp → giới hạn cứng tối đa `3` Khô Lâu (tự thu hồi con sắp hết giờ nhất).
    - Đồng bộ đầy đủ sang người chơi xung quanh qua `companions_sync` (`kind: 'skeleton'`) trong `realtimeMultiplayer.js` và vẽ trên `renderer.js`.

---

## 4. Kết Quả Kiểm Chứng Toàn Diện (`100% PASS`)
- **Cú pháp (`node --check`):** `126/126` file (`js/**/*.js`, `sw.js`, `scripts/**/*.mjs`) — `0` lỗi.
- **`tests/dual_power_and_skeleton_summon.test.mjs`:** **PASS 100%** (6/6 hạng mục).
- **`tests/browser_dual_power_skeleton.test.mjs` (Chrome CDP thực tế PC `1280×720` & Mobile `800×360`):** **PASS 100%** — đã soi trực quan 5 ảnh chụp màn hình (Tab Nhân Vật PC/Mobile, So sánh Bối Bao `SM Vật Lý`/`SM Ma Pháp` diff `▲` xanh, Khô Lâu Nano Banana chém quái gây sát thương Ma Pháp tím trên PC & Mobile), `0` console error, `0` page error, `0` HTTP 404.
- **Hồi quy toàn dự án:** `true_support_system.test.mjs`, `browser_true_support_2ctx.test.mjs`, `moba_diverse_23_classes.test.mjs`, `unique_23_classes_audit.test.mjs`, `ota_shell_security.test.mjs`, `ui_clean_consistent_hero_mouse_pwd.test.mjs` — **100% PASS**.
