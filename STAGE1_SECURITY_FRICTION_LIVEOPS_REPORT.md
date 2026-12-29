# BÁO CÁO TRIỂN KHAI GIAI ĐOẠN 1 (`v2.18.0` — `dtdl-shell-v89`)

> **Phạm vi:** Vá bảo mật `app_private` (100% RLS trên toàn bộ 40/40 bảng), Cân bằng Độ Khó chống Soft-Lock & Anti-Combat-Logging, và Hạ tầng LiveOps + Bảng Xếp Hạng Toàn Máy Chủ (0 Kim Cương miễn phí · Đơn Mệnh Giá Linh Thạch).  
> **Trạng thái kiểm chứng:** `[Đã xác minh]` trên Supabase Live (`iogyrqqdibtstzsltgny`), Node Audit Suite (`18/18 PASS`), 5 Bộ Hồi Quy (`0 FAIL`), Syntax Check (`161/161`), và Chrome CDP thực tế (PC `1280×720` & Mobile ngang `844×390`, `0` lỗi Console/Page/HTTP).

---

## 1. Hạ Tầng Bảo Mật & Cơ Sở Dữ Liệu Supabase (`Pha 1`)

- **File migration (0 `DROP` / `DELETE` / `TRUNCATE`):** `database/migration_035_stage1_security_friction_liveops.sql` (đã áp dụng trực tiếp lên Supabase `iogyrqqdibtstzsltgny` cùng bản tinh chỉnh `migration_035b_leaderboard_power_coalesce`).
- **Khóa chặt `app_private` (`40/40` bảng đạt `rls_enabled = true`):**
  - Bật `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM PUBLIC, anon, authenticated` trên `app_private.account_credentials`, `app_private.account_sessions`, `app_private.rare_skill_roll_log`.
  - `[Đã xác minh]` Kiểm thử `anon` REST đọc thẳng `app_private.*` bị chặn 100%, không rò rỉ `password_hash`; các RPC `SECURITY DEFINER` (`rpc_auth_register`, `rpc_auth_login`) tiếp tục chạy thông suốt 100%.
- **Feature Flags (7 công tắc bảo trì tức thì):** `public.feature_flags` + `rpc_get_feature_flags()` cho 7 nhóm tính năng (`open_world_death_penalty`, `gear_durability`, `tribulation_bottleneck_item`, `system_mailbox`, `daily_checkin`, `gift_codes`, `global_leaderboard`).
- **Hộp Thư Hệ Thống (`system_mails`, `mail_claims`, `rpc_mail_list`, `rpc_mail_claim`):**
  - Khóa nguyên tử `pg_advisory_xact_lock` + `FOR UPDATE` + `ON CONFLICT DO NOTHING`.
  - Kiểm tra đầy túi (`INVENTORY_FULL`) giữ nguyên trạng thái chưa nhận của thư; đơn mệnh giá Linh Thạch & **0 Kim Cương**.
- **Điểm Danh 7 Ngày & Giftcode (`daily_checkins`, `gift_codes`, `gift_code_redemptions`):**
  - Chuỗi 7 ngày theo giờ Việt Nam (`UTC+7`), Ngày 7 thưởng `Trúc Cơ Đan` + `Bùa Bảo Hộ` (khóa, **0 Kim Cương**).
  - Giftcode (`rpc_redeem_gift_code`) chuẩn hóa `UPPER(TRIM)`, khóa hàng `FOR UPDATE`, kiểm tra hết hạn (`CODE_EXPIRED`), hết lượt (`CODE_LIMIT_REACHED`), trùng tài khoản (`ALREADY_REDEEMED`), đầy túi (`INVENTORY_FULL`). Seed sẵn 2 mã: `DAUTU2026` (hiệu lực) và `DAUTUEXPIRED` (kiểm thử hết hạn).
- **Bảng Xếp Hạng Toàn Máy Chủ & Chốt Thưởng Tuần (`leaderboard_snapshots`, `season_rewards`, `rpc_get_global_leaderboard`, `rpc_finalize_weekly_leaderboard`):**
  - 4 bảng độc lập (`power`, `realm`, `arena`, `sect`), tự động loại bỏ tài khoản có cờ gian lận mức `high/critical/severe/ban` trong `cheat_flags` và giá trị `NaN`/bất thường.
  - `rpc_finalize_weekly_leaderboard` đảm bảo lũy đẳng (idempotent), tự gửi quà Top 1–50 qua `system_mails` (**0 Kim Cương**, đơn mệnh giá).
- **Chống Combat-Logging Độ Kiếp (`tribulation_sessions`, `rpc_tribulation_begin`, `rpc_tribulation_resolve`, `rpc_tribulation_check_pending`):**
  - Ghi phiên Độ Kiếp kèm cửa sổ 45 giây; nếu thoát/tải lại trang giữa chừng sẽ tự động áp hình phạt `-15%` Tu Vi hiện tại và không hoàn Linh Vật Đột Phá.

---

## 2. Cân Bằng Độ Khó, Chống Soft-Lock & Tương Thích Ngược (`Pha 2`)

- **Phạt Tử Vong Ngoài Đại Lục (`js/core/game.js`, `js/entities/player.js`, `js/config/balanceConstants.js`):**
  - Miễn phạt 100% cho Tân Thủ dưới Trúc Cơ (`Lv.1–7`).
  - Từ Trúc Cơ (`Lv.8+`, kiểm soát qua cờ `open_world_death_penalty`): mất `5%` Tu Vi tầng hiện tại (**không bao giờ rớt cấp**), giảm `10` độ bền trang bị đang mặc, hồi sinh tại Thiên Thành với `35% Sinh Mệnh / 35% Nội Năng`, dính trạng thái **Trọng Thương** (`-15%` Sức Mạnh Vật Lý & Ma Pháp trong `120` giây).
  - **Hóa giải Trọng Thương tức thì** khi dùng Đan Hồi Huyết / Phím `H` / Đan Luyện chế (`hp_pct`, `antidote`), nghỉ tại Quán Trọ Thanh Vân (`js/systems/shopBag.js`), hoặc bước vào / nghỉ ngơi trong Gia Viên (`js/systems/homestead.js`).
- **Độ Bền Trang Bị & Sửa Đồ Chống Soft-Lock (`js/config/items.js`, `js/systems/forging.js`):**
  - Tự động khởi tạo `durability: 100, maxDurability: 100` cho mọi tài khoản cũ (`ensurePlayerGearDurability`).
  - Khi độ bền `< 20`: cảnh báo đỏ tại Lò Rèn và giảm `30%` chỉ số món đó; **kể cả về `0/100` vẫn giữ nguyên `70%` chỉ số và tuyệt đối không bao giờ phá hủy/xóa trang bị**.
  - Bổ sung nút **Sửa Món Này** (`repair_one`) và **Sửa Toàn Bộ** (`repair_all`) tại Lò Rèn & Lò Rèn Gia Viên với giá đơn mệnh giá Linh Thạch, khôi phục tức thì `100%` chỉ số sau khi sửa.
- **Vật Phẩm Đột Phá Bắt Buộc Tầng 7 (`js/config/balanceConstants.js`, `js/config/items.js`, `js/systems/tribulation.js`, `js/systems/cultivation.js`, `js/systems/alchemy.js`):**
  - 7 mốc Linh Vật Đột Phá (`bt_truc_co_dan`, `bt_ket_dan_linh_qua`, `bt_nguyen_anh_dan`, `bt_hoa_than_chau`, `bt_hu_khong_tinh_hach`, `bt_phi_thang_tien_dan`, `bt_tien_dao_tinh_hoa`), có công thức chế tạo tại Đan Đường (giao dịch được trên Chợ Tự Do), rơi từ Boss/Tinh Anh và Điểm Danh Ngày 7.
  - Màn Đột Phá hiển thị rõ `(Có X/1)` hoặc cảnh báo thiếu kèm nguồn kiếm; tiêu hao ngay khi gọi Lôi Kiếp và đồng bộ phiên `rpc_tribulation_begin/resolve/check_pending`.
- **Tái Cân Bằng Gia Viên vs Địa Mạch Hoang Dã (`js/systems/homestead.js`, `js/systems/spiritVein.js`, `js/core/game.js`):**
  - Gia Viên Cấp 4 điều chỉnh từ `+120%` về **`+65%` Tu Vi** (`1.65×`), bù bằng hồi Sinh Mệnh/Nội Năng `×2` và hóa giải Trọng Thương tức thì.
  - Địa Mạch Hoang Dã nâng lên **`+220%` Tu Vi** (`3.20×`) + cơ hội kết tụ `Mảnh Công Pháp Hoang Dã` (`manual_fragment`) mỗi chu kỳ thiền an toàn 60 giây.

---

## 3. Giao Diện LiveOps 100% Tiếng Việt (`Pha 3`)

- **Module mới:** `js/services/liveOpsService.js`, `js/systems/liveOpsUI.js`, nối vào `js/services/supabaseCloud.js`, `js/core/game.js`, `js/systems/pcRightHudDock.js`, `game.html`.
- **Không chạm 1 dòng CSS khóa cách ly** (`css/popupDesignSystem.css`, `css/mobileMobaUi.css`) và **không mất tính năng cũ** (giữ nguyên Lôi Đài Tỉ Thí qua nút `⚔️ Mở Lôi Đài Tỉ Thí` trong Bảng Xếp Hạng, menu Mobile và NPC/Đài Lôi Đài).

---

## 4. Kết Quả Kiểm Định 4 Cổng (`Pha 4`)

| Cổng Kiểm Định | Công Cụ / Lệnh Chạy Thật | Kết Quả |
|---|---|---|
| **Cổng 1 — Bảo mật & Auth** | `tests/stage1_security_friction_liveops_audit.test.mjs` | **PASS** — `app_private.*` chặn `anon` 100%, `40/40` bảng RLS, `rpc_auth_register/login` & 7 Feature Flags hoạt động bình thường |
| **Cổng 2 — LiveOps & Concurrency** | 5× Race song song (Thư, Điểm Danh, Giftcode), `INVENTORY_FULL`, `INVALID_CODE`, `CODE_EXPIRED`, 4 BXH | **PASS** — Đúng `1` thắng / `4` chặn trong mọi bài test race, `0` Kim Cương, Đơn Mệnh Giá 100% |
| **Cổng 3 — Gameplay & Tương Thích Ngược** | Death Lv.5 vs Lv.20, Durability 0/100 (70% stats) + Repair, Tribulation thiếu đồ + Combat-Log, Legacy Lv.1/15/72 | **PASS** — `18/18` ca đạt (`12/18 = 67%` Unhappy-Cases), `0` lỗi `NaN` |
| **Cổng 4 — Cách Ly, Hồi Quy & Chrome CDP** | `git diff --name-only main`, `node --check` (`161` file), 5 bộ hồi quy, Chrome CDP PC `1280×720` & Mobile `844×390` | **PASS** — `0` file khóa bị sửa, `0` lỗi cú pháp, `0` lỗi hồi quy, `6/6` màn hình CDP sạch (`0` lỗi Console/Page/HTTP) |
