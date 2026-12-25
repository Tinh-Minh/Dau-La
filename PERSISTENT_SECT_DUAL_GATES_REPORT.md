# BÁO CÁO NÂNG CẤP v2.8.0 — SƠN MÔN LỘ THIÊN 24/24, 2 CỔNG ĐỘC LẬP & VÒNG TRÒN CỜ TRẤN PHÁI

- **Phiên bản:** `2.8.0` (`dtdl-shell-v34` / `dtdl-runtime-v17`)
- **Database Supabase Live (`iogyrqqdibtstzsltgny`):** Đã áp dụng thành công `database/migration_012_persistent_sect_gates_and_flag_circle.sql` (`tables_without_rls = 0`, 100% RLS bật kín, 6 RPC `SECURITY DEFINER` + khóa dòng `FOR UPDATE`).
- **Kiến trúc:** 1 Server Online Duy Nhất Hoạt Động 24/24 — Sơn Môn và toàn bộ NPC Đệ Tử tồn tại vĩnh viễn ngay cả khi Tông Chủ offline.

---

## 1. Hạng Mục Đã Thực Hiện & Xác Minh

1. **Cơ Sở Dữ Liệu Supabase 24/24 (`database/migration_012_persistent_sect_gates_and_flag_circle.sql`):**
   - Mở rộng `public.open_world_sects`: `gate_policy` (`'open' | 'closed'`), `inner_gate_hp` (`15000`), `inner_gate_max_hp` (`15000`), `flag_circle_radius` (`130`), `flag_capture_progress` (`0 -> 100`), `flag_capturing_user_id`, `flag_capturing_name`, `flag_last_tick_at`, `flag_alive`, `defense_logs` (tối đa 20 chiến báo).
   - 6 RPC Server-Authoritative (`SECURITY DEFINER SET search_path = public, app_private, extensions`, `FOR UPDATE`):
     - `rpc_sect_set_gate_policy` (chỉ Tông Chủ đổi `'open'` / `'closed'`).
     - `rpc_sect_repair_gates` (Tông Chủ sửa Cổng Chính `outer`, Cửa Tầng 4 `inner` hoặc `both` bằng Linh Thạch).
     - `rpc_sect_damage_gate` (trừ HP Cổng Chính, ghi `defense_logs` & `pendingSectDefenseLogs`; **LUẬT CỨNG:** `gate_hp = 0` không bao giờ làm mất Cờ hay đổi chủ).
     - `rpc_sect_damage_inner_gate` (trừ HP Cửa Tầng 4, chặn Tông Chủ tự phá, chặn người lạ đánh khi Cổng Chính đang đóng và còn HP; `inner_gate_hp = 0` chỉ mở lối lên Tầng 4).
     - `rpc_sect_flag_circle_tick` (xác minh `actor != owner/member`, **chống hack `inner_gate_hp <= 0`**, kiểm tra khoảng cách `<= flag_circle_radius`, tăng tiến độ chuẩn giờ server `5%/giây` đạt `100%` sau `20 giây` đứng liên tục; chỉ hạ Cờ khi đủ `100%`).
     - `rpc_sect_flag_decay_check` (tự hồi tiến độ về `0%` khi người lạ rời vòng tròn Cờ hoặc quá 5 giây không đứng trong vòng; Cờ Trấn Phái giữ nguyên vẹn).

2. **Sơn Môn Tồn Tại 24/24 & AI Đệ Tử Tự Động Bảo Vệ Khi Tông Chủ Offline:**
   - Rà soát toàn bộ sự kiện đăng xuất / rời mạng — không xóa hay ẩn Sơn Môn của người offline.
   - `js/systems/sectLivingAI.js` điều khiển NPC đệ tử của mọi Sơn Môn trong tầm nhìn trực tiếp từ DB (không phụ thuộc Tông Chủ online/offline), tự động phản công bằng kỹ năng `founder_class_id` (0 `NaN`) khi bị đánh Cổng Chính, Cửa Tầng 4 hoặc xâm nhập Vòng Tròn Cờ (cho phép truy kích khắp nội viện Tầng 1–4, giữ dây neo 650px ngoài Cổng Chính).
   - `flushOfflineSectDefenseReports` trong `js/systems/openWorldSect.js` & `js/core/game.js` tự động đưa Chiến Báo lúc offline vào tab **Hệ Thống** ngay khi Tông Chủ đăng nhập lại (chống trùng lặp).

3. **Logic Chế Độ Đóng/Mở Cửa, Khóa Cứng Cửa Tầng Môn Chủ & Vòng Tròn Cờ:**
   - **Cổng Chính Tầng 1:**
     - `open` (Mở Cửa): Khách tự do đi bộ qua Cổng Chính thăm quan Tầng 1–3; tường bao ngoài vẫn chặn đi xuyên/bắn chéo từ ngoài tường.
     - `closed` (Đóng Cửa): Chỉ thành viên/Tông Chủ đi qua; chặn 100% người lạ đi bộ, lướt, Khinh Công và Thú Bay cả vào lẫn ra cho tới khi `gate_hp <= 0`.
   - **Cửa Tầng 4 — Tầng Môn Chủ (`inner_gate_hp`):** Luôn khóa cứng bất kể Cổng Chính Mở hay Đóng; chỉ duy nhất Tông Chủ (`leader_user_id`) đi qua lại tự do; chặn 100% người khác đi bộ, Khinh Công, Thú Bay và kỹ năng tầm xa từ Tầng 3 cho tới khi `inner_gate_hp <= 0`.
   - **Vòng Tròn Trận Pháp Cờ Trấn Phái (`flag_circle_radius`):** Hiển thị trực quan trên nền Tầng 4 (`🛡️ Cờ Vững Chắc` xanh-vàng ngọc → đỏ rực nhấp nháy + cung tròn tiến độ `0% → 100%` + banner nổi phía trên khi bị xâm nhập → tự hồi `0%` khi rời vòng).

4. **UI Quản Lý Sơn Môn (`Thủ Thành` — PC & Mobile 0 Overflow):**
   - Nút gạt `🚪 Mở Cửa Sơn Môn (Đón Khách)` ↔ `🔒 Đóng Cửa Sơn Môn (Cấm Ra/Vào)`.
   - Song song 2 thanh máu **Cổng Chính Tầng 1** và **Cửa Tầng Môn Chủ (Tầng 4)** kèm nút `🛠️ Sửa` trực tiếp.
   - Trạng thái **Cờ Trấn Phái** & bảng **Chiến Báo 24/24** đạt chuẩn WCAG AAA trên PC `1280×720` và Mobile `800×360` / `844×390`.

---

## 2. Kết Quả Kiểm Chứng

- **Cú pháp JS/MJS:** `node --check` trên **168/168** file (`js/`, `tests/`, `scripts/`, `sw.js`) → **0 lỗi**.
- **Unit Test toàn dự án:** **30/30** test suites PASS (bao gồm `tests/persistent_sect_dual_gates_flag.test.mjs` — 6/6 kịch bản cốt lõi).
- **Mobile Popups Audit:** `tests/mobile_popups_audit.test.mjs` **48/48 PASS** (`0` console/page/HTTP error).
- **Real Chrome CDP 2-Context E2E (`tests/browser_persistent_sect_offline_2ctx.test.mjs`):**
  - Context A dựng Sơn Môn → bật `Đóng Cửa` → kiểm tra qua Cửa Tầng 4 tự do → audit Popup Thủ Thành trên `1280×720`, `800×360`, `844×390` (`0` overflow) → **Đóng hoàn toàn Context A (Tông Chủ offline 100%)**.
  - Context B vào cùng bản đồ: thấy nguyên Sơn Môn A & 5 NPC đệ tử sống; đi bộ & Khinh Công vào bị chặn; đánh Cổng Chính bị NPC đệ tử A phản công bằng kỹ năng Class gốc (gây sát thương thật, `0` `NaN`); phá vỡ Cổng Chính xác nhận Cờ vẫn sống; lên Cửa Tầng 4 bị khóa cứng; phá vỡ Cửa Tầng 4 xác nhận Cờ vẫn sống; bước vào Vòng Tròn Cờ thấy vòng đỏ + tiến độ lên `44.5%`; bước ra hồi về `0%` và Cờ giữ nguyên vẹn (**0 lỗi Console/Page/404**).
