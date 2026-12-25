# Báo Cáo Đợt v2.9.5 — UI Sạch Rác, Tạo Nhân Vật 3 Cột, Đồng Nhất Nhân Vật Khinh Công/Thiền, Chuột PC Thuần Tấn Công & Đổi Mật Khẩu Thật

**Phiên bản phát hành:** `v2.9.5` (`shellCache: dtdl-shell-v41`)  
**Ngày hoàn tất:** 25/12/2026  
**Nhánh phát triển:** `feat/clean-ui-consistent-hero-pc-mouse-and-change-password` → gộp về `main`

---

## 1. Bảng Xác Nhận Hoàn Thành Đủ 7 Hạng Mục (`[Đã xác minh]`)

| # | Hạng Mục Yêu Cầu | Kết Quả | Số Liệu & Bằng Chứng Thực Tế |
|---|---|---|---|
| **1** | **Chọn Nhân Vật căn giữa tuyệt đối & dọn sạch rác** | **PASS** | Vá gốc `#menu` từ `560px` → `100%`; sai số đối xứng `|leftMargin - rightMargin| <= 2px` trên `1280×720`, `1920×1080` và `800×360`; xóa nút trùng `Tạo Nhân Vật Mới (1/3)` ở đáy (chỉ giữ `Đăng xuất`), xóa mô tả dài ô trống & icon lỗi |
| **2** | **Đại tu Tạo Nhân Vật 3 cột rộng thoáng trong 1 màn hình** | **PASS** | Bố cục `34% | 28% | 38%` (`asym = 0px`): thanh đỉnh 1 hàng (`← Quay lại`, `Tạo Nhân Vật`, `Tên Đạo Hiệu`, `Nam/Nữ`); cột trái hiện `4–5` hàng phái cùng lúc; cột giữa hiện nhân vật + 4 chỉ số đủ 100% + `Bắt Đầu Hành Tẩu`; cột phải hiện đủ 6 kỹ năng Chủ Động + tab Bị Động, `0` chuỗi `(210px)`/`Tầm 360px`/`Hệ số ×` |
| **3** | **Đồng nhất 100% nhân vật khi Khinh Công & Thiền** | **PASS** | Xóa 100% nhánh đổi sang `khinh_cong_male/female`; `resolveUnifiedHeroSpriteKey` trả về đúng `outfit_male_tier5` ở cả `normal`, `fly` (nâng thân + nghiêng nhẹ + mây gió dưới chân) và `meditate` (ngồi trên tọa bồ đoàn + vòng trận pháp); đồng bộ `khinhCongActive`, `khinhCongAlt` & `med` sang Multiplayer |
| **4** | **Chuột PC chỉ Đánh Thường & định vị skill (cấm Click-to-Move)** | **PASS** | Click chuột trái lên mặt đất PC: `clickTarget = null`, `movedDist = 0px`, phát động Đánh Thường xoay thẳng về hướng chuột (`cos = 1.00`); bấm phím `1` khi chuột ở Tây: quay thẳng hướng Tây (`cos = -1.00`); giữ `W/A/S/D` chạy mượt (`+42.4px`); Joystick Mobile đa chạm giữ nguyên `155px` |
| **5** | **Tổng vệ sinh thuật ngữ Server, câu giải thích thừa & icon lỗi** | **PASS** | Quét DOM thực tế Đăng Nhập, Chọn Nhân Vật, Tạo Nhân Vật, Cài Đặt (PC & Mobile), Sơn Môn: **`0` chuỗi kỹ thuật Server** (`Supabase`, `Cloudflare`, `RPC`, `RLS`, `Web Worker`, `OTA`, `localStorage`, `shellVersion`, `mốc dự phòng`, `Đám Mây`) |
| **6** | **Chức năng Đổi Mật Khẩu thật & an toàn** | **PASS** | Áp dụng `database/migration_015_change_password_rpc.sql` (`0` `DROP`/`DELETE`/`TRUNCATE`, `tables_without_rls = 0`) trực tiếp lên Supabase Live; test thật End-to-End trên tài khoản QA (`qa_pwd_v295`): sai mật khẩu cũ → từ chối `WRONG_CURRENT_PASSWORD`, mật khẩu `< 6` ký tự / trùng cũ → từ chối, đổi `passA → passB` → thành công, đăng nhập mật khẩu cũ thất bại & mật khẩu mới thành công, sau đó hoàn trả sạch về `passA`; giao diện 3 ô + nút mắt hoạt động gọn đẹp trên cả PC & Mobile |
| **7** | **Soi trực tiếp 6 ảnh Chrome thật & hồi quy 100% bộ test** | **PASS** | Soi trực tiếp 6 ảnh (`v295_char_select_1280x720`, `v295_class_creator_1280x720`, `v295_hero_khinhcong_1280x720`, `v295_hero_meditate_1280x720`, `v295_settings_1280x720`, `v295_settings_800x360`), phát hiện & sửa ngay `.gender-bar` top-bar + tên đầy đủ 6 kỹ năng + Cài Đặt PC 0 scroll |

---

## 2. Danh Sách Thông Tin Kỹ Thuật / Dư Thừa Đã Dọn Sạch Khỏi Giao Diện
- Hộp cảnh báo kỹ thuật *"🌐 Máy chủ 100% Trực Tuyến: Dữ liệu nhân vật tự động lưu ngầm trên máy chủ..."* trên màn hình Đăng Nhập.
- Mục *"Bản Cập Nhật Nóng OTA & Nền Tảng"*, *"Kiểm tra OTA tự động mỗi 10 phút"*, *"Nền tảng & Vỏ"*, *"Máy Chủ Đấu Tu Đại Lục (projectRef · #saveRevision)"*, *"Đồng Bộ Multiplayer & Cloud"*, *"Tự động lưu ngầm định kỳ 50 giây"* trong Cài Đặt & Bảng Phím Tắt.
- Nhãn *"Xác thực đủ 300s trên máy chủ Supabase"* trong hộp công thành Sơn Môn (đổi thành *"Giữ vững vòng chiếm cờ 300s để hạ cờ"*).
- Nút trùng *"✨ Tạo Nhân Vật Mới (1/3)"*, câu giải thích dài trên ô trống, và các icon lỗi/thừa trên màn hình Chọn Nhân Vật.
- Các thông số kỹ thuật thô `(210px)`, `(125px)`, `Tầm 360px`, `Hệ số ×2.2` trên màn hình Tạo Nhân Vật.

---

## 3. Kết Quả Kiểm Chứng Toàn Hệ Thống (`[Đã xác minh]`)
- `node --check` **180/180** file JS/MJS + `sw.js`: **0 lỗi cú pháp**.
- **32/32** Node Unit Test suites: **100% PASS**.
- `tests/ui_clean_consistent_hero_mouse_pwd.test.mjs`: **7/7 PASS** (Chrome thật + Live Supabase Change Password RPC).
- `tests/e2e_ui_proportions_audit.test.mjs`: **7/7 kích thước màn hình × 17 Popup + 6 Vùng HUD PASS 100%**.
- `tests/zero_popup_flash.test.mjs`: **4/4 PASS** (`0` nháy chớp).
- `tests/mobile_popups_audit.test.mjs`: **48/48 PASS** + PC Check PASS.
- `tests/hero_walk_joystick_unified_ui.test.mjs`: **PASS 100%** (Joystick đa chạm + 7/7 Tab Hub).
- `tests/browser_mobile_dungeon_bar_and_network.test.mjs`: **PASS 100%**.
- `tests/browser_unified_sect_2ctx.test.mjs`: **3/3 PASS**.
