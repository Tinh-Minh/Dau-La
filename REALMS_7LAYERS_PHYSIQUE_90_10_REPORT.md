# Báo Cáo Kiểm Chứng `v2.16.0` — 16 Đại Cảnh Giới × 7 Tầng, Khinh Công Tăng Tiến, Thể Chất 90/10 Server-Authoritative, Linh Căn, Đan Điền & 5 Chỉ Số Bổ Sung

**Phiên bản phát hành:** `v2.16.0` (`dtdl-shell-v61`)  
**Supabase Live Project:** `iogyrqqdibtstzsltgny` (`migration_028_innate_physique_and_spirit_root.sql` đã áp dụng & kiểm chứng live)  
**Cloudflare Pages Live:** `https://dau-tu-dai-luc.pages.dev/`

---

## 1. Tóm Tắt Hạng Mục Đã Hoàn Thành

### 1.1. 16 Đại Cảnh Giới × 7 Tầng (`MAX_LV = 112`) & Bình Cảnh Tầng 7
- Chuẩn hóa toàn bộ 16 Đại Cảnh Giới × 7 Tầng (`Luyện Khí → Trúc Cơ → Kết Đan → Nguyên Anh → Hóa Thần → Luyện Hư → Hợp Thể → Đại Thừa → Độ Kiếp [Lv.63 Tầng 7 = Cửu Trọng Phi Thăng Lôi Kiếp] → Ngụy Tiên → Chân Tiên → Kim Tiên → Thái Ất Ngọc Tiên → Đại La Kim Tiên → Tiên Đế → Đạo Tổ [Lv.112]`) trong `js/config/balanceConstants.js` và `js/config/constants.js`.
- **Bình Cảnh Tầng 7 (`isBottleneckLevel` = bội số của 7 `< 112`):** `G.gainXP` khóa cứng trần Tu Vi tại `xpNeed(P.lv, P)` khi đứng ở Tầng 7, bắt buộc ra ngoài thành bấm Đột Phá / vượt Lôi Kiếp (`js/core/game.js`, `js/systems/cultivation.js`, `js/systems/tribulation.js`, `js/systems/celestialRealm.js`).
- **Đường cong Tu Vi chậm – chắc:** `Lv.1 = 220`, `Lv.7 = 950`, `Lv.63 = 115.000`, `Lv.112 = 278.000 (< 300.000)`. Toàn bộ 40 bộ trang bị (`js/data/equipmentSets40.js`, `js/config/items.js`) đã được đồng bộ gọn trong `[1..112]`.
- **Kiểm tra biên chỉ số ở Lv.112:** Tank HP `20.715 < 50.000`, DPS Power `2.611 < 4.000`, DPS MP `5.961 < 6.000`, Đạo Hạnh `97.814–100.439 < 250.000`.

### 1.2. Khinh Công Tăng Tiến Theo Cảnh Giới
- Tân thủ `Luyện Khí Tầng 1` khởi đầu thô sơ: **`35/35` Khinh Khí**, tiêu hao `14/s` (**`~2.5s` bay**), tốc bay `×1.12`, phí lướt `18`.
- Tiến hóa liên tục qua 16 Đại Cảnh Giới: `Kết Đan (~6.9s)` → `Ngụy Tiên (~44.0s)` → `Đạo Tổ (320 Khinh Khí, 3.5/s ≈ 91.4s, tốc ×1.85, phí lướt 10)` (`js/config/balanceConstants.js`, `js/systems/khinhCong.js`, `js/entities/player.js`, `js/systems/combat.js`).

### 1.3. 17 Thể Chất Tiên Thiên (90/10) Server-Authoritative + Linh Căn + Đan Điền
- **Database (`database/migration_028_innate_physique_and_spirit_root.sql`):**
  - Bảng `public.character_innate_talents` khóa `UNIQUE (user_id, character_uid)` với `user_id text NOT NULL`, bật **RLS (`rowsecurity = true`)**, thu hồi toàn bộ quyền ghi trực tiếp từ client.
  - Hàm `public.rpc_roll_or_get_innate_talent(p_character_uid, p_token)` dạng `SECURITY DEFINER`, `SET search_path = public, app_private`, từ chối cứng nếu thiếu phiên (`UNAUTHORIZED`), gọi `v_phys_roll := random();` **ĐÚNG 1 LẦN DUY NHẤT** theo bảng lũy tiến 17 Thể Chất (`90.00%` Phổ Thông / `10.00%` Hiếm / `0.20%` Tối Cao), **0 `DROP`/`DELETE`/`TRUNCATE`**.
  - **Không rơi về giả lập local cho tài khoản đã đăng nhập:** Khi lỗi mạng tạm thời, retry tối đa 2 lần rồi gắn cờ `innateTalentPendingSync = true` tự đồng bộ lại (chỉ dùng `rollInnateTalentLocal()` cho guest/offline test).
- **Ưu & Nhược điểm thật sự:** `Hỗn Độn Thể` tăng mạnh chỉ số nhưng bắt buộc tốn **`+35%` Tu Vi** để lên tầng (`xpNeed(21)` tăng `7.500 → 10.125`) và chịu **`+30%` sát thương Lôi Kiếp**; `Âm Dương Dung Hợp Thể` chịu `+25%` tiêu hao MP khi `MP < 10%` và `Tâm Cảnh < 60`.
- **Tách biệt 3 hệ:** **Thể Chất (17 loại)** ≠ **Linh Căn (8 hệ × 5 phẩm)** ≠ **Đan Điền (6 giai đoạn tự tiến hóa `Sơ Khai Khí Hải → Hỗn Nguyên Tiên Hải`)**, hiển thị rõ bằng **Thẻ Thức Tỉnh** khi tạo nhân vật mới và **3 khối độc lập** trong Hồ Sơ (`js/systems/profileUI.js`).

### 1.4. 5 Chỉ Số Hoạt Động Thật & Bất Biến Cộng 4 Phần
- **Thần Thức (`spiritSense` → `accuracyBonus`):** xuyên né tránh trong `G.hurtPlayer` và tăng nhẹ hiệu suất Tu Vi.
- **Tâm Cảnh (`daoHeart`):** giảm sát thương Lôi Kiếp tới `18%` (tăng thêm khi độ kiếp thành công) và ổn định `Âm Dương Dung Hợp Thể`.
- **Kháng Chí Mạng (`critResist`):** giảm cả Tỉ Lệ Crit lẫn Sát Thương Crit cho **CẢ 2 hệ Vật Lý & Ma Pháp** (`rollPlayerCrit`).
- **Kháng Khống Chế (`tenacity`, trần `50%`):** giảm trực tiếp thời gian choáng/trói/làm chậm (`applyControlDuration`).
- **Độ Tinh Thuần (`spiritPurity`) & Đan Độc (`pillToxicity` `0–100%`):** Độ Tinh Thuần khuếch đại uy lực kỹ năng (`castSkill`); spam đan Tu Vi làm tăng Đan Độc kéo hiệu suất từ `100% → 40%`, tự thanh lọc theo thời gian thực kể cả khi offline qua `pillToxicityUpdatedAt`, và giải sạch bằng `Giải Độc Thanh Tâm Đan`.
- **Bất biến cộng 4 phần (`0` sai số):** `base + fromRealmAndStats + fromInnateAndDantian + fromEquipAndSet === total` trên tất cả chỉ số cốt lõi.
- **Di cư an toàn `migrateRealmsAndTalentsV3`:** idempotent, ánh xạ `12×9 → 16×7`, giữ nguyên `ascended = true`, tỷ lệ hóa `xp` và bảo toàn 100% đồ/tiền/Kim Cương/kỹ năng.

---

## 2. Kết Quả Kiểm Chứng `[Đã xác minh]`

| Hạng mục kiểm chứng | Kết quả | Chi tiết bằng chứng |
|---|---|---|
| Cú pháp toàn bộ JS (`node --check`) | **PASS (135/135)** | `JS_CHECK_FILES=135 ERRORS=0` |
| An toàn SQL `migration_028` | **PASS** | `0` lệnh `DROP`/`DELETE`/`TRUNCATE`; `rls_enabled = true`; `policy_count = 1`; `rpc_security_definer = true`; `search_path = public, app_private` |
| Chứng minh chống re-roll live trên Supabase (`iogyrqqdibtstzsltgny`) | **PASS** | Gọi 2 lần cùng `characterUid = v216_live_antireroll_probe_01`: Lần 1 `created=true`, Lần 2 `created=false`, `immutable_physique=true`, `immutable_root_elem=true`, `immutable_root_grade=true`; gọi không token trả `UNAUTHORIZED` |
| Monte Carlo `100.000` lần quay Thể Chất (`realms_7layers_physique_90_10_audit.test.mjs`) | **PASS (11/11)** | Phổ Thông **`89.94%` (`89.935`)**, Hiếm **`10.06%` (`10.065`)**, Tối Cao **`0.181%` (`181`)**; Linh Căn 20k: Thiên Linh Căn `3.12%`, Dị Linh Căn `24.02%` |
| Hồi quy toàn diện (6 bộ test hiện đại) | **PASS 100%** | `dual_linh_thach_tribulation_rebalance_audit`, `master_fix_adaptive_damage_40sets_and_14_bugs`, `pc_mmorpg_right_hud_and_chat`, `unified_class_appearance_facing_fly_mount`, `combat_nan_state_and_disciple`, `dual_power_and_skeleton_summon` |
| Real Chrome CDP + Kiểm tra trực quan 3 ảnh PNG (`browser_v216_realms_physique_audit.test.mjs`) | **PASS (0 lỗi)** | `0` console error, `0` page error, `0` network error; Khung góc trên trái `336×118` giữ nguyên bố cục, hiển thị chuẩn `Kết Đan Tầng 7`, `TV 9375 / 9375` (đã sửa `xpNeed(P.lv, P)` trên `hud.js`), `Khinh Công 90/90`, `43Th·18H` |
