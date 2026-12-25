# Báo Cáo Đợt v2.9.3 — Hợp Nhất Cửa Sổ Sơn Môn & Khóa Cứng Chống Cắm Cờ Đè Đất + Giải Phóng Đất Vô Chủ Tức Thì

**Phiên bản phát hành:** `v2.9.3` (`shellCache: dtdl-shell-v39`)  
**Ngày hoàn tất:** 25/12/2026  
**Nhánh phát triển:** `feat/unified-sect-ui-and-non-overlapping-land-claim` → gộp về `main`

---

## 1. Hạng Mục Đã Hoàn Thành

### 1.1. Hợp Nhất 100% 2 Cửa Sổ Sơn Môn Về Duy Nhất 1 Cửa Sổ Thống Nhất (`openUnifiedSectUI`)
- **Nguyên nhân gốc trước sửa:** Mở Sơn Môn từ thanh chức năng HUD gọi `sectSystem.js:openSectModal()` (giao diện cũ dài 530 dòng tách rời), trong khi bấm `[E]` vào **Đại Điện Chính** gọi `openWorldSect.js:tryInteractOpenWorldSect()` → giao diện riêng khác hẳn nhau.
- **Giải pháp triệt để (`js/systems/openWorldSect.js`, `js/systems/sectSystem.js`):**
  - Xây dựng duy nhất 1 cửa sổ `openUnifiedSectUI(G, { sectId, defaultTab, source })` dùng chung `id: 'sect_unified'`, 1 nguồn dữ liệu thật và đúng **4 tab cố định**:
    1. `Tổng Quan` (thông tin Sơn Môn, tọa độ, linh thạch, nút Dịch Chuyển Về Sơn Môn, nút Giải Tán 2 lần xác nhận inline không cần `window.confirm`)
    2. `Đệ Tử & Chức Vụ` (chiêu mộ & phong chức Trưởng Lão / Giáo Tập / Đệ Tử Nòng Cốt; hỗ trợ phân trang 4/trang trên Mobile để giữ **0 thanh cuộn**)
    3. `Khu Công Năng` (nâng cấp 6+ công trình sản xuất & tường thành)
    4. `Thủ Thành & Cửa` (Mở/Đóng Cửa Chính, máu Cửa Chính & Cửa Tầng 4, Tu Sửa Cửa, Hộ Sơn Trận & Ẩn Náu bảo toàn đệ tử)
  - Thay thế toàn bộ thân `openSectModal()` trong `js/systems/sectSystem.js` thành lời gọi ủy quyền trực tiếp sang `openUnifiedSectUI(...)`; alias `openSectTerritoryBuildModal()` cũng trỏ thẳng về `openUnifiedSectUI(...)`.
  - Hỗ trợ đủ 3 ngữ cảnh trên cùng 1 khung vỏ: **Chủ Sơn Môn / Thành Viên** (đầy đủ thao tác), **Khách bấm vào Đại Điện Chính của phái khác** (Chế Độ Chỉ Đọc `readOnly = true`, khóa mọi nút quản trị), và **Người chơi chưa có Sơn Môn** (hiển thị kiểm tra đất AABB trực tiếp + nút `🚩 Cắm Cờ Chiếm Đất Lập Sơn Môn` tự khóa khi vị trí bị chồng lấn).

### 1.2. Khóa Cứng Chống Cắm Cờ Đè Đất & Giải Phóng Đất Vô Chủ Tức Thì (`database/migration_014_sect_non_overlap_and_land_release.sql`)
- **Tuân thủ tuyệt đối luật SQL không phá hủy:** `0` lệnh `DROP`, `0` lệnh `DELETE`, `0` lệnh `TRUNCATE` trong toàn bộ file migration và thân RPC; chỉ dùng DDL cộng thêm (`ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `DO $$ IF NOT EXISTS ...`) và soft-release bằng `UPDATE`.
- **Áp dụng trực tiếp lên Supabase Live (`iogyrqqdibtstzsltgny`) — `[Đã xác minh]`:**
  - `tables_without_rls = 0` (100% bảng schema `public` đều bật RLS).
  - Đã thêm đủ 7 cột mới vào `public.open_world_sects`: `footprint_min_x`, `footprint_max_x`, `footprint_min_y`, `footprint_max_y`, `land_status` (`'active' | 'disbanded' | 'conquered'`), `released_at`, `previous_leader_user_id` cùng partial index `idx_open_world_sects_active_zone`.
  - **`rpc_sect_claim_land` (`SECURITY DEFINER`):** Dùng `pg_advisory_xact_lock(hashtext('sect_claim:' || p_zone_id))` chống 2 người bấm cùng 1 tích tắc, kiểm tra giao cắt hình chữ nhật AABB cộng đệm an toàn `120px` với mọi Sơn Môn có `status IN ('active', 'under_siege') AND land_status = 'active' AND flag_alive = true`, trả về ngay `LAND_ALREADY_OCCUPIED` kèm tên Sơn Môn đang chiếm giữ nếu chạm/đè mép.
  - **`rpc_sect_disband` (`SECURITY DEFINER`):** Cho phép Chưởng Môn giải tán Sơn Môn — lập tức đánh dấu `status = 'fallen'`, `land_status = 'disbanded'`, `flag_alive = false`, `released_at = now()`, bảo toàn lịch sử `previous_leader_user_id` và giải phóng `leader_user_id = 'released:' || id::text` để nhả khóa `UNIQUE(leader_user_id)` & giải phóng khu đất về vô chủ 100%.
  - **`rpc_sect_flag_circle_tick` (`SECURITY DEFINER`):** Khi vòng chiếm cờ đạt `100%`, lập tức giải phóng mềm khu đất (`status = 'fallen'`, `land_status = 'conquered'`, `flag_alive = false`, giải phóng `leader_user_id`) để người thắng hoặc người khác cắm cờ xây mới ngay tại chỗ mà không bị kẹt đất cũ.
- **Đồng bộ Client & Phản Hồi Trực Quan (`js/services/supabaseCloud.js`, `js/systems/openWorldSect.js`):**
  - `fetchAllSects()` lọc chỉ lấy Sơn Môn đang hoạt động (`status=in.(active,under_siege)&land_status=eq.active&flag_alive=eq.true`).
  - `ingestRealtimeSectChange()` nhận sự kiện Realtime `UPDATE` chuyển sang `fallen` / `disbanded` / `conquered` hoặc `flag_alive = false` → gỡ ngay khỏi bản đồ tất cả người chơi đang online.
  - Hàm `checkSectLandOverlap()` khớp 100% công thức AABB + `120px` của server; vòng preview khi cầm Lá Cờ hiện rõ màu Xanh (`✓ Đất Vô Chủ`) hoặc Đỏ (`✕ Đất Đã Có Sơn Môn Chiếm Giữ`) và vô hiệu hóa nút xác nhận khi bị chặn.

---

## 2. Kết Quả Kiểm Chứng (`[Đã xác minh]`)

| Bộ Kiểm Thử | Kết Quả | Chi Tiết |
|---|---|---|
| `node --check` toàn bộ `js/**/*.js`, `sw.js`, `scripts/*.mjs`, `tests/*.mjs` | **PASS** | `0` lỗi cú pháp |
| `tests/unified_sect_ui_and_land_claim.test.mjs` | **5/5 PASS** | SQL 0 DROP/DELETE/TRUNCATE, 100% thống nhất HUD ↔ Đại Điện Chính, AABB + 120px chặn đè đất, Giải Tán & Chiếm Cờ 100% giải phóng đất xây lại được ngay |
| `tests/browser_unified_sect_2ctx.test.mjs` (Chrome CDP thật PC `1280×720` + Mobile `800×360`) | **PASS** | HUD & Đại Điện Chính khớp cấu trúc `id=sect_unified` + 4 tab giống hệt nhau; Khách xem chỉ-đọc; Cắm cờ chồng mép bị chặn, giải tán xong cắm cờ ngay tại đúng tọa độ cũ thành công; `0` lỗi Console/Page/404 |
| Toàn bộ 34 bộ Node Unit Test regression (gồm `persistent_sect_dual_gates_flag.test.mjs`, `upgrade2_openworld_sect_war.test.mjs`, `strict_single_device_kick.test.mjs`) | **34/34 PASS** | Cập nhật mã lỗi kỳ vọng `LAND_ALREADY_OCCUPIED` và seed lại Sơn Môn cho Test 6 sau khi Test 5 chiếm & giải phóng đất |
| `tests/zero_popup_flash.test.mjs` (PC `1280×720` + Mobile `800×360` + `844×390`) | **4/4 PASS** | `0` nháy chớp, giữ nguyên Persistent Shell & Tab Rail, `0` lỗi |
| `tests/mobile_popups_audit.test.mjs` | **48/48 PASS** | `0` overflow, `0` lỗi Console/Page/HTTP, PC check PASS |
| Kiểm tra trực quan ảnh chụp Chrome (`v293_sect_hud_pc.png`, `v293_sect_mainhall_pc.png`, `v293_sect_unified_mobile_800.png`) | **PASS** | Khung HUD & Đại Điện Chính đồng nhất tuyệt đối; Mobile `800×360` gọn rõ, `0` thanh cuộn |
