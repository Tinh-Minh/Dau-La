# Báo Cáo Đợt Nâng Cấp 2 — Sơn Môn Lộ Thiên Ngoài Đại Lục & Công Thành Chiến 5 Phút (v1.8.5)

- **Ngày hoàn thành:** 2026-12-24
- **Phiên bản phát hành:** `v1.8.5` (`shellCache: dtdl-shell-v14`, `runtimeCache: dtdl-runtime-v9`)
- **Nhánh làm việc:** `feat/upgrade2-openworld-sect-warfare` → gộp sạch về `main`

---

## 1. Pha 1 — CSDL & 7 RPC Server-Authoritative (`database/migration_006_openworld_sect_territories.sql`)

- **Bảng `public.open_world_sects`:** Lưu lãnh địa Sơn Môn lộ thiên (`leader_user_id text NOT NULL UNIQUE` khóa cứng 1 người không thể làm chủ 2 Sơn Môn, `member_ids text[]`, `center_x/y`, `radius`, `gate_angle`, `level`, `wall_level`, `gate_hp`, `gate_max_hp`, `buildings jsonb`, `shield_until`, `siege_vulnerable`, `capturer_user_id/name/has_sect`, `capture_started_at`).
- **Bảo mật RLS & Realtime:** Bật `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL` quyền ghi trực tiếp khỏi `PUBLIC, anon, authenticated`, chỉ `GRANT SELECT` công khai; bật `REPLICA IDENTITY FULL` và thêm vào `supabase_realtime`.
- **7 RPC `SECURITY DEFINER` khóa dòng `FOR UPDATE`:**
  1. `rpc_sect_claim_land`: kiểm tra chưa thuộc Sơn Môn nào, cách mọi Sơn Môn khác `>= r1 + r2 + 300px`, trừ nguyên tử 1 `sect_claim_flag` + `1.000 LT`, cấp khiên tân thủ `15 phút`.
  2. `rpc_sect_upgrade_territory`: nâng cấp Tường/Cổng, sửa Cổng 100% HP, mở rộng Quy Mô Sơn Môn, xây Chính Điện / Luyện Đan Phòng / Kho Tông Môn / Tháp Canh / Tụ Linh Trận bằng Linh Thạch.
  3. `rpc_sect_damage_gate`: trừ HP Cổng Chính có chặn trong 15 phút khiên & giới hạn sát thương/đòn.
  4. `rpc_sect_report_defender_wiped`: mở cờ `siege_vulnerable = true` khi Bang Chủ chết hoặc toàn bộ phe Thủ bị tiêu diệt.
  5. `rpc_sect_start_capture` & 6. `rpc_sect_cancel_capture`: kiểm tra DB thật để gán `capturer_has_sect`, bắt đầu/hủy đồng hồ 5 phút trên server.
  7. `rpc_sect_resolve_capture`: xác thực **`now() - capture_started_at >= 300s`** trên đồng hồ server; khóa cứng luật **người đã có Sơn Môn chỉ được chọn `'destroy'`** (từ chối tuyệt đối `'occupy'` bằng mã `ALREADY_HAS_SECT`); xóa sạch `P.sect` trong `game_saves` của chủ cũ và toàn bộ thành viên cũ (khóa dòng theo `ORDER BY user_id ASC` chống deadlock).
- **Trạng thái áp dụng lên Supabase Live:** `[Chưa chạy trực tiếp lên Supabase Live do môi trường shell hiện tại không có CLI psql/supabase và supabase_mcp OAuth bị lỗi Unrecognized client_id]` — file SQL đã kiểm tra cú pháp chuẩn idempotent 100%, chỉ cần dán chạy 1 lần trong **Supabase Dashboard → SQL Editor**. Phía client đã có cơ chế tự nhận bảng khi SQL được chạy & không spam lỗi 404 trước khi chạy.

---

## 2. Pha 2 & Pha 3 — Vật Phẩm Cờ, 7 Sprite Mới, Tường Rào Chặn Bay & Công Thành 5 Phút

- **Vật phẩm `sect_claim_flag` (`js/config/items.js`, `js/systems/shopBag.js`):** Mua tại **Tụ Bảo Các** (`500 LT`), bấm **🚩 Cắm Cờ** trong Túi Đồ để bật vòng xem trước địa phận trên Đại Lục (Xanh ngọc = hợp lệ, Đỏ = nêu rõ lý do vướng Thành/NPC/Cổng Bí Cảnh/Biển Sâu/Sông Hồ/Sơn Môn khác) + đặt tên Sơn Môn & cắm cờ (`1.000 LT`).
- **7 Sprite PNG mới (4/4 góc `alpha = 0`, khớp 100% `SPRITE_KEYS` trong `assetLoader.js`):** `sect_claim_flag`, `sect_wall_segment`, `sect_main_gate`, `sect_main_gate_broken`, `sect_hall`, `sect_alchemy_pavilion`, `sect_watchtower`. *(Lưu ý: máy chủ `gemini-nano-banana-3` trả `HTTP 503 No capacity available`, đã thiết kế thủ công dạng pixel-art 16/32-bit bằng Python Pillow có viền tối và kiểm duyệt trực quan qua contact sheet + script kiểm pixel.)*
- **Hệ thống Sơn Môn Lộ Thiên (`js/systems/openWorldSect.js`):**
  - **Tường rào khép kín & Chặn tuyệt đối vượt rào:** `enforceOpenWorldSectBarrier` chạy vô điều kiện trong `game.js` & `combat.js` (kể cả khi đang bật Khinh Công hay cưỡi Linh Thú Bay) — mọi nỗ lực đi/lướt/bay vượt tường đều bị Hộ Sơn Trận đẩy nhẹ ra kèm thông báo; chỉ có thể đi qua đúng **1 Cổng Chính** duy nhất (thành viên qua tự do, người ngoài phải phá vỡ HP Cổng).
  - **Công Thành & Cảnh Báo Đỏ:** Đánh thường/chiêu vào Cổng Chính (`tryDamageSectGates`) gửi báo động đỏ khẩn cấp qua Realtime (`sect_siege_alert`) lên HUD & Chat của toàn bộ thành viên phe Thủ.
  - **Đứng Tâm Cờ 5 Phút (300s) & Hộp Thoại Định Đoạt WCAG AAA:** Hiện vòng tiến độ + đồng hồ đếm ngược `05:00` trên cờ; rời vòng/chết/bị phe Thủ bước vào tranh chấp sẽ lập tức reset. Đủ 300s hiện hộp thoại Vàng Kem WCAG AAA đúng luật (người chưa có Sơn Môn: 2 nút **Chiếm Đóng** / **Xóa Bỏ**; người đã có Sơn Môn: chỉ duy nhất 1 nút **Xóa Bỏ Tông Môn**).
  - **Bản Đồ Lớn & Radar Minimap (`worldMap.js`, `hud.js`):** Hiển thị ranh giới mọi Sơn Môn lộ thiên kèm biểu tượng kiếm chéo `⚔️` nhấp nháy khi có công thành.

---

## 3. Pha 4 — Kết Quả Kiểm Chứng `[Đã xác minh]`

| Hạng mục kiểm chứng | Kết quả |
|---|---|
| Pixel audit 7 sprite PNG mới (`4/4` góc `alpha = 0`, `rgb_std > 10`) | **PASS (7/7)** |
| `node --check` toàn bộ `js/**/*.js`, `sw.js`, `scripts/**/*.mjs`, `tests/*.mjs` | **PASS (112/112 file, 0 lỗi)** |
| `tests/upgrade2_openworld_sect_war.test.mjs` (SQL 006, 7 sprite, cắm cờ + chặn chồng lấn/thành/biển, tường chặn cả đi bộ & bay vượt rào, nâng cấp bằng Linh Thạch, chặn chiếm <300s, luật cứng `occupy`/`destroy` + xóa sạch Sơn Môn chủ cũ) | **PASS (6/6)** |
| Toàn bộ các bộ Node test hồi quy trong `tests/*.mjs` | **PASS (14/14 suites)** |
| Chrome thật `tests/browser_e2e_full.mjs` (10 cụm PC `1280×720` & Mobile `844×390`, 1.819 text nodes WCAG, 0 ảnh gãy, 0 console/page/HTTP error) | **PASS (10/10)** |
| Chrome thật 2 Tab `tests/browser_2tab_sync_auth_map.test.mjs` (Cloudflare Pages Live `v1.8.5`) | **PASS** |

---

## 4. Chủ Động Bổ Sung Để Hoàn Thiện (`@game-art-craftsman` & `@backend-architect-pro`)
- **Chặn Lướt Chiêu (Dash Skill) xuyên tường Sơn Môn (`combat.js`):** Ngoài đi bộ và bay, mọi kỹ năng lướt cũng đi qua `enforceOpenWorldSectBarrier` để không bao giờ có kẽ hở xuyên tường rào.
- **Phá vòng lặp circular ESM & Backoff thông minh trước khi chạy SQL:** Tách hook `setSectRealtimeHooks` phá triệt để circular TDZ giữa `supabaseCloud.js` ↔ `openWorldSect.js` ↔ `realtimeMultiplayer.js`, và tự backoff 5 phút khi bảng `open_world_sects` chưa được tạo trong Dashboard để không bao giờ gây spam 404.
- **Lối tắt `[E]` tại Tâm Cờ & Nút điều hướng trực tiếp trong `sectSystem.js`:** Bang Chủ đứng cạnh Cờ Trung Tâm bấm `[E]` hoặc bấm nút trong trang Quản Lý Sơn Môn để mở ngay bảng Xây Dựng Địa Phận Lộ Thiên.
