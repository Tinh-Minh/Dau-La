# BÁO CÁO TRIỂN KHAI GIAI ĐOẠN 1B (`v2.18.1` — `dtdl-shell-v90`)

> **Phạm vi:** Hệ thống Đồ Sát PK Đỏ · Sát Khí 4 Cấp · Lệnh Truy Nã Toàn Máy Chủ · Thiên Lao · Trạng Thái Tàn Phế & Chợ Đen Huyết Châu (0 Kim Cương · Đơn Mệnh Giá Linh Thạch · 100% Server-Authoritative).  
> **Trạng thái kiểm chứng:** `[Đã xác minh]` trên Supabase Live (`iogyrqqdibtstzsltgny`), Stage 1B Audit (`14/14 PASS`, `93%` Unhappy-Cases), Stage 1 & Toàn bộ hồi quy (`0 FAIL`), Syntax Check (`163/163`), và Chrome CDP thực tế (`7/7` màn hình PC `1280×720` & Mobile ngang `844×390`, `0` lỗi Console/Page/HTTP).

---

## 1. Migration & Kiến Trúc Server-Authoritative (`Pha 1`)

- **File migration (0 `DROP` / `DELETE` / `TRUNCATE`):** `database/migration_036_stage1b_pk_karma_bounty_prison.sql` (đã áp dụng trực tiếp lên Supabase `iogyrqqdibtstzsltgny`).
- **Công tắc khẩn cấp:** Thêm `pk_karma_bounty_prison` (`is_enabled = true`) vào `public.feature_flags`.
- **3 bảng mới bật RLS chặt (`REVOKE ALL` từ `PUBLIC, anon, authenticated`):**
  - `public.pk_profiles` (Sát Khí, Điểm Chính Khí, Huyết Châu, Quỹ Truy Nã, `yellow_until`, `combat_lock_until`, `ghost_vulnerable_until`, `prison_until`, `prison_tasks_required/done`, cooldown khổ sai 5 giây, trần Truy Nã ngày).
  - `public.pk_kill_logs` (nhật ký giết chóc phục vụ chống clone farm 24h & chống nhận đúp thưởng song song).
  - `public.bounty_board` (danh sách Đỏ Thẫm Truy Nã kèm tọa độ cập nhật trên Bản Đồ Thế Giới).
- **10 RPC nguyên tử (`SECURITY DEFINER`, khóa dòng `account_id ASC` `FOR UPDATE` chống deadlock):**
  - `rpc_pk_get_state`, `rpc_pk_record_aggression`, `rpc_pk_resolve_kill`, `rpc_pk_mark_disconnect_ghost`, `rpc_pk_get_bounty_board`, `rpc_pk_update_wanted_position`, `rpc_pk_prison_work`, `rpc_pk_prison_bail`, `rpc_pk_cleanse_karma`, `rpc_pk_buy_black_market`.

---

## 2. Gameplay Chống Exploit & Giao Diện Tiếng Việt (`Pha 2 & Pha 3`)

- **Module mới:** `js/systems/pkKarmaSystem.js`, `js/systems/pkKarmaUI.js`; tích hợp vào `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/render/renderer.js`, `js/render/worldMap.js`, `js/entities/player.js`, `js/config/items.js`, `js/config/statLabels.js`, `js/systems/forging.js`, `js/systems/alchemy.js`, `js/systems/teleport.js`, `js/systems/homestead.js`, `js/systems/dungeonPortalScheduler.js`, `js/systems/shopBag.js`, `js/systems/inventoryUI.js`, `js/systems/pcRightHudDock.js`, `js/core/game.js`, `game.html`.
- **4 bậc tên & huy hiệu trên đầu nhân vật:** Trắng (`#ffffff`), Vàng (`#facc15`, 90s gây hấn), Đỏ (`#ef4444`, 100–299 Sát Khí), Đỏ Thẫm (`#b91c1c` + `☠️`, `>= 300` Sát Khí).
- **Phản ứng thế giới thật:** Lính Canh Thiên Thành truy đuổi tấn công Tên Đỏ / Đỏ Thẫm; NPC Chính Đạo tăng giá `+40%` với Tên Đỏ và từ chối phục vụ Đỏ Thẫm; Thiên Lôi Trừng Phạt giáng sét khi `pkKarma >= 400` ngoài hoang dã; công thức luyện **Tịnh Tâm Đan** mới trong `alchemy.js` bán được trên Chợ Tự Do.
- **Chợ Đen Huyết Châu:** 5 vật phẩm nhánh Ma Đạo đổi hoàn toàn bằng **Huyết Châu** (**0 Kim Cương**).

---

## 3. Kết Quả Kiểm Định 5 Ma Trận Unhappy-Case & 4 Cổng (`Pha 4`)

| Nhóm Kiểm Định / Unhappy-Case | Kết Quả `[Đã xác minh]` |
|---|---|
| **1. Tân thủ `< Lv.15` & Griefing chênh `> 15` cấp** | **PASS** — Đánh `Lv.10` bị chặn `NEWBIE_PROTECTED` cả Client lẫn Server; `Lv.70` giết `Lv.25` phạt **×3 Sát Khí (`+300`, lên thẳng Đỏ Thẫm)**, `0` Huyết Châu, `0` chiến lợi phẩm, `0` Buff Huyết Sát. |
| **2. PK Baiting & Tự Vệ Chính Nghĩa** | **PASS** — Chế độ Hòa Bình tung AoE sát Tên Trắng gây `0` sát thương (`PEACE_AOE_PROTECTED`); hạ gục Tên Vàng/Đỏ/Đỏ Thẫm nhận `+0` Sát Khí, cộng Điểm Chính Khí & lĩnh Truy Nã. |
| **3. Combat Logging (`45s` Lock + `30s` Ghost)** | **PASS** — Đang khóa giao tranh chặn 100% Truyền Tống Trận, Gia Viên và Bí Cảnh (`COMBAT_LOCKED`); ngắt kết nối giữ bóng `30s` (`rpc_pk_mark_disconnect_ghost`) để người truy đuổi vẫn kết liễu & lĩnh Truy Nã. |
| **4. Clone Farm & 5× Race Truy Nã song song** | **PASS** — Cùng IP/thiết bị, cùng Sơn Môn/Tổ Đội/Bạn `48h`, hoặc giết lặp `> 2` lần/24h bị chặn `isAntiFarmBlocked = true` (`0` Truy Nã / Huyết Châu / Buff); **5 request `rpc_pk_resolve_kill` song song** chỉ trả Truy Nã đúng **1 lần duy nhất** (4 request còn lại `ALREADY_RESOLVED`). |
| **5. Bảo vệ đồ khóa & Trang bị Tàn Phế** | **PASS** — `bound`, `questBound`, Kim Cương, bí kíp độc bản, Đan Lô an toàn 100% không bao giờ rơi; Đỏ Thẫm chết chỉ khóa `crippled = true` đúng 1 món mặc (vô hiệu chỉ số, **không xóa đồ**), bấm **Giải Phong / Chuộc Đồ Tàn Phế** tại Lò Rèn khôi phục 100% chỉ số. |
| **6. Thiên Lao (Cooldown `5s`), Tiền Chuộc & Rửa Sát Khí** | **PASS** — Rửa Sát Khí qua `offline`/`idle`/`safe_city` bị từ chối `INVALID_CLEANSE_SOURCE`; spam khổ sai `< 5s` bị chặn `WORK_COOLDOWN`; nộp tiền chuộc `×3` giữ lại `70%` Sát Khí; Tịnh Tâm Đan (`-60`) & Quái ngoài map (`-5`) giảm chuẩn. |
| **7. Tương thích ngược, Kill Switch, Cách Ly & Chrome CDP** | **PASS** — Save cũ `Lv.1 / Lv.15 / Lv.72` nạp sạch `0 NaN`; tắt `pk_karma_bounty_prison` tạm dừng an toàn; `0` file khóa bị chạm; `7/7` ảnh Chrome CDP (PC `1280×720` & Mobile ngang `844×390`) sạch `0` lỗi Console/Page/HTTP; `163/163` JS `0` lỗi cú pháp. |
