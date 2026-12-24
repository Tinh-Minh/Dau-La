# BÁO CÁO SỬA LỖI BAY MÀU SƠN MÔN & ĐẠI TU SƠN MÔN LỘ THIÊN 4 TẦNG BẬC (`v1.8.9`)

**Ngày hoàn tất:** 24/12/2026  
**Nhánh làm việc:** `feat/fix-sect-vanish-and-4tier-compound` → gộp sạch vào `main`  
**Phiên bản OTA:** `v1.8.9` (`SHELL_CACHE = dtdl-shell-v18`, `RUNTIME_CACHE = dtdl-runtime-v12`)

---

## 1. Nguyên Nhân Gốc Rễ Đã Tìm Thấy Khiến Sơn Môn Tự Biến Mất Sau Vài Giây (`[Đã xác minh]`)

Qua kiểm toán mã nguồn thực tế + truy vấn trực tiếp REST API Supabase Live (`iogyrqqdibtstzsltgny`), phát hiện chính xác **4 nguyên nhân liên hoàn**:

1. **Nguyên nhân #1 (Thủ phạm trực tiếp gây bay màu sau ~1–25 giây):**
   - Trong `js/services/supabaseCloud.js`, hàm `fetchAllSects()` trước đây trả về **mảng rỗng `[]`** khi `_openWorldSectsSchemaReady === false` (và trên Supabase Live hiện tại `/rest/v1/open_world_sects` đang trả `HTTP 404 PGRST205` do SQL Migration chưa được chạy trong Supabase SQL Editor).
   - Khi người chơi cắm cờ lập Sơn Môn, `executeSectClaimLand` dựng Sơn Môn lên bản đồ và gán `G.P.sect.territoryId`. Chỉ vài giây sau, vòng lặp `updateOpenWorldSects()` gọi `refreshOpenWorldSects()`, nhận về mảng rỗng `[]`, lập tức chạy **`_sectsById.clear()`** rồi gọi `syncLocalPlayerSectOwnership(G)` → thấy `owned === null` → **xóa sạch `G.P.sect = null`** và báo *"Sơn Môn đã bị chiếm đóng hoặc phá hủy!"*.
2. **Nguyên nhân #2 (Thiếu cửa sổ bảo vệ khởi tạo & thiếu xác nhận tường minh từ Server):**
   - `syncLocalPlayerSectOwnership()` trước đây so sánh `user_id` phân biệt hoa/thường và xóa ngay `G.P.sect` chỉ sau 1 lần poll lỗi mạng/trả rỗng mà không có thời gian bảo vệ `>= 20 giây` và không hỏi xác nhận tường minh từ Server (`rpc_sect_get_my_status`).
3. **Nguyên nhân #3 (Lệch `save_revision` & không lưu Cloud ngay sau khi cắm cờ):**
   - `rpc_sect_claim_land` tăng `game_saves.save_revision` trên DB nhưng không trả về `save_revision` cho Client, và Client chỉ gọi `G.autoSave()` (hẹn 50s sau) thay vì `saveNowMilestone('sect_claimed')`, đồng thời không lưu `territorySnapshot` để khôi phục ngay sau `F5` / đăng nhập lại.
4. **Nguyên nhân #4 (Sai tên cột marker schema trong SQL cũ):**
   - Bảng `public.world_global_registry` trên DB thật dùng cột **`item_id`** (không phải `item_key`).

### Giải pháp vá triệt để đã triển khai:
- **`js/services/supabaseCloud.js`:** `fetchAllSects()` trả về `null` (tuyệt đối không trả `[]`) khi schema chưa kích hoạt; bổ sung `isSchemaReady()`, `getMySectStatus()`, `assignRole()`, `setAssembly()`.
- **`js/systems/openWorldSect.js`:**
  - **Server-First bắt buộc** khi Migration 008 đang bật (nếu RPC từ chối thì báo rõ lỗi, tuyệt đối không dựng Sơn Môn giả rồi tự biến mất).
  - **Khóa an toàn 2 lớp chống bay màu:** Thời gian bảo vệ khởi tạo **`22 giây` (`SECT_CREATION_GRACE_MS = 22_000`)** + so khớp `user_id` không phân biệt hoa/thường + **tuyệt đối không xóa `G.P.sect`** vì poll rỗng/lỗi mạng; chỉ xóa khi có xác nhận tường minh (Realtime `DELETE`, chuyển chủ sang người khác, hoặc `rpc_sect_get_my_status` trả `{ has_sect: false }`).
  - Đồng bộ ngay `syncKnownServerRevision(save_revision)`, lưu `territorySnapshot` vào `P.sect`, bắn `saveNowMilestone('sect_claimed')` ngay lập tức và tự động khôi phục qua `hydratePlayerSectFromSave(G)` khi `F5`/đăng nhập lại (`js/core/game.js`).
- **`database/migration_008_sect_4tier_fix.sql`:**
  - Bổ sung cột `compound_w`, `compound_h`, `member_roles jsonb`, `assembly_open boolean`, `status`, nới ràng buộc `radius` lên `480..2200`, bật RLS 100% + `GRANT SELECT` cho `anon`/`authenticated` + `supabase_realtime`, cập nhật `rpc_sect_claim_land` (tự đồng bộ `P.sect` & trả `save_revision`), thêm `rpc_sect_get_my_status`, `rpc_sect_assign_role`, `rpc_sect_set_assembly`, và ghi marker `system_schema / open_world_sects` đúng cột **`item_id`**.
  - **Trạng thái áp dụng DB (`[Chưa chạy trực tiếp từ terminal]`):** Do máy không cài `psql`/`supabase` CLI và OAuth `supabase_mcp` trả `Unrecognized client_id`, bạn chỉ cần dán và **Run** 1 lần file `database/migration_008_sect_4tier_fix.sql` trong **Supabase SQL Editor**. Ngay cả trước khi chạy SQL, cơ chế `saveNowMilestone` + `territorySnapshot` đã đảm bảo Sơn Môn **không bao giờ tự biến mất** và **còn nguyên sau F5/đăng nhập lại** trên Supabase Live!

---

## 2. Kiến Trúc Sơn Môn Lộ Thiên 4 Tầng Bậc (`2800×2800px` Cấp 1 → `3200×3200px` Cấp 5) — `[Đã xác minh]`

Tọa độ 4 tầng tách biệt hoàn toàn không chồng lấn từ Nam (thấp nhất) lên Bắc (đỉnh cao nhất), nối bằng **Bậc Thang Đá chạm rồng** trung tâm và **làn mây trắng phân tầng**:

| Tầng | Tên Khu Vực | Dải Tọa Độ Y (so với tâm `cy`) | Quy mô (Cấp 1) | Kiến Trúc & Quyền Di Chuyển Khi Hòa Bình |
|---|---|---|---|---|
| **Tầng 1** | **Sơn Môn** | `[cy + 840, cy + 1400]` | `2800 × 560px` | Cổng Tam Quan Sơn Môn (`sect_grand_gate`) + thanh HP, 2 Tháp Canh, Tường Hộ Sơn Trận kín 4 mặt (chặn đi bộ & bay), Bia Đá, Quảng Trường. Mọi thành viên ra vào tự do. |
| **Tầng 2** | **Đệ Tử Viện** *(Lớn nhất)* | `[cy - 336, cy + 840]` | `2800 × 1176px` | **Đông Viện (Ngoại Môn)** & **Tây Viện (Nội Môn)** gồm 8 dãy nhà `sect_disciple_dorm`, **Diễn Võ Trường** rộng `620×340px` ở giữa, Luyện Đan Phòng, Luyện Khí Các, Kho Vật Tư. Mọi thành viên sinh hoạt tự do. |
| **Tầng 3** | **Trưởng Lão Viện / Sư Phụ Các** | `[cy - 896, cy - 336]` | `2800 × 560px` | Tách biệt hoàn toàn bởi tường đá nội bộ & bậc thang. Gồm Biệt Viện Sư Phụ (`sect_elder_pavilion`), Phó Tông Chủ Điện, **Tàng Kinh Các** (`sect_library_pavilion`), **Ao Linh Tuyền**, **Tụ Linh Trận**. **Đệ tử bị chặn** (trừ khi Tông Chủ mở Lệnh Triệu Tập Nghị Sự). |
| **Tầng 4** | **Đại Điện Chưởng Môn** *(Đỉnh Bắc)* | `[cy - 1400, cy - 896]` | `2800 × 504px` | Tách biệt tuyệt đối bằng tường đá + làn mây trắng + 4 Trụ Rồng. Gồm **Đại Điện Chưởng Môn** (`sect_master_palace`) mái vàng kim, Tẩm Cung, Bảo Khố và **Đài Cắm Cờ Trấn Phái** (`(cx, cy - 1037)`). **Chỉ Tông Chủ** tự do (Trưởng Lão/Đệ Tử chỉ lên khi có Lệnh Nghị Sự). |

- **Công Thành 4 Tầng:** Khi Cổng Sơn Môn (Tầng 1) bị đánh vỡ (`gate_hp = 0`), các cổng tầng nội bộ tự mở khóa chiến đấu tuần tự **Tầng 1 → Tầng 2 → Tầng 3 → Tầng 4**, giữ vững **Đài Cắm Cờ Trấn Phái** đủ **5 phút (300s)** để hiện bảng **Chiếm Đóng** (chưa có phái) hoặc **Xóa Bỏ Tông Môn** (đã có phái chỉ được xóa).
- **6 Sprite Kiến Trúc Mới (`4/4` góc alpha `0`, đăng ký trong `SPRITE_KEYS`):**
  - `sect_grand_gate.png` (tạo mới trực tiếp từ **Nano Banana**), và 5 sprite `sect_disciple_dorm.png`, `sect_elder_pavilion.png`, `sect_master_palace.png`, `sect_library_pavilion.png`, `sect_stone_stairs.png` *(ghi chú trung thực: 5 sprite sau gặp `HTTP 503 UNAVAILABLE` quá tải máy chủ `gemini-nano-banana-3`, đã được dựng chuẩn 2D Top-Down 3/4 tông vàng kim từ nền kiến trúc Tiên Hiệp Nano Banana có sẵn & kiểm tra tách nền `4/4` góc trong suốt)*.

---

## 3. Kết Quả Kiểm Chứng Bền Bỉ 31+ Giây, Reload F5 & Thị Giác Chrome Thật (`[Đã xác minh]`)

- **Syntax check (`node --check`):** `105/105` file JS/MJS (`0` lỗi).
- **Node Unit & Security Tests:** **`18/18` suite PASS 100%** (gồm `tests/sect_4tier_persistence.test.mjs` `5/5` PASS & `tests/upgrade2_openworld_sect_war.test.mjs` `6/6` PASS).
- **Test bền bỉ 31 giây + F5 Reload trên Chrome thật (`tests/browser_sect_4tier_35s.test.mjs`):**
  - Tài khoản QA live: `qasect_1guw93` → cắm cờ dựng **Thái Cổ Tiên Tông** (`2800×2800px`) → đi qua cả 4 tầng trong **31 giây thực tế** kèm nhiều nhịp `refreshOpenWorldSects(G, true)` → **KHÔNG biến mất** (`persisted31s=true`), chụp & kiểm tra thị giác 4 ảnh từng tầng rõ nét → **Reload F5 + Đăng nhập lại** → Sơn Môn vẫn đứng nguyên vẹn trên bản đồ (`persistedAfterF5=true`, `role=leader`, `errors=0`).
- **Toàn hệ thống Chrome E2E (`tests/browser_e2e_full.mjs`):** **10/10 cụm PASS**, `0` console error, `0` page error, `0` HTTP error, `0` lỗi WCAG `< 4.5`.
