# BÁO CÁO PHÁP Y & FIX TẬN GỐC 5 LỖI LÕI PHÓ BẢN (`v2.13.6`, `0` SỬA UI/CSS)

- **Ngày hoàn thành:** 2026-12-26
- **Phiên bản:** `v2.13.6` (`sw.js`: `dtdl-shell-v51`)
- **Database Supabase Live:** `iogyrqqdibtstzsltgny` — Migration 022 (`database/migration_022_dungeon_monotonic_sync_walls_and_damage.sql`), `0` từ khóa `DROP/DELETE/TRUNCATE`
- **Phạm vi khóa cứng:** **`0` chỉnh sửa `css/*.css` / bố cục HUD / nút bấm / giao diện** (`git diff --stat` xác nhận)

---

## 1. Pháp Y Nguyên Nhân Gốc Thực Tế Của Từng Lỗi Trong 5 Lỗi

### Lỗi 1 — Lệch thế giới quái 43 giây, `0 CH`, quái ma & nhảy ngược `19 → 20`
- **Nguyên nhân gốc [Đã xác minh trong mã nguồn]:**
  1. Trong `js/services/realtimeMultiplayer.js:1866-1884`, các gói từ kênh `dungeon_room:<instanceId>` (`skill_vfx_broadcast`, `hp_sync`) bị đẩy vào `handleIncomingBroadcast(...)` chạy `validateEnvelope()` đòi hỏi `seq/sig` nên bị loại bỏ sạch.
  2. Chưa có cột `state_seq` đơn điệu và chưa có RPC đối soát nhẹ `rpc_dungeon_room_snapshot` định kỳ `1.5s` / khi hổng sequence.
  3. Race condition giữa `rpc_dungeon_step_ai` (`350ms`) và `dungeon_room_delta`: khi nhịp AI nâng `_localStateSeq` lên trước nhưng không mang `deadEntityIds` và `topContributions`, gói `dungeon_room_delta` đến sau `20ms` bị nhánh `incomingSeq <= _localStateSeq` bỏ qua -> để lại quái ma và `0 CH`!
- **Giải pháp triệt để:**
  - Migration 022 thêm `state_seq` đơn điệu + `rpc_dungeon_room_snapshot(p_instance_id, p_since_seq)` trả `{ unchanged: true }` (~60B) khi đã khớp.
  - `serverDungeonSync.js` (`applyServerDungeonState`): luôn áp dụng `deadEntityIds` & gộp đơn điệu `topContributions` ngay lập tức, từ chối mọi gói hạ ngược `state_seq` / `mobs_alive`, tự gọi `reconcileServerDungeonSnapshot` mỗi `1.5s` hoặc ngay khi phát hiện hổng sequence / lệch số thực thể sống.
- **Kết quả Chrome CDP 2 cửa sổ thật [Đã xác minh]:** Giết 5 quái (`12 → 7`) đồng bộ khớp **`A=7, B=7`, `0` quái ma, `TopCH=220.922`**; bơm gói giả `stateSeq` cũ bị từ chối sạch (`staleRejected=true`, `0` lần nhảy ngược!).

### Lỗi 2 — Quái gây `0` sát thương suốt 77 giây (`12461/12461` & `6752/6752`)
- **Nguyên nhân gốc [Đã xác minh]:**
  - Công thức `mitigate` trong `combat.js` giảm theo hàm mũ chênh cấp (`0.12`) chia cho giáp (`1 + def*0.14`) khiến đòn quái `Lv.58` đánh `Lv.92` bị ép xuống `1 HP`, sau đó bị `gq`/né tránh/hồi máu xóa sạch; ngoài ra `mobAttacks` chỉ phát 1 lần qua broadcast, dễ rơi khi máy kia thắng khóa `320ms`.
- **Giải pháp triệt để:**
  - Migration 022 nâng `attack_damage` theo cấp + bậc Bí Cảnh (`B1..B5`, Tinh Anh `×1.6`, Boss `×2.5`) và lưu đệm `recent_attacks_json` (3.5s) để máy không thắng khóa AI vẫn nhận đủ đòn đánh qua `rpc_dungeon_step_ai` & `rpc_dungeon_room_snapshot`.
  - `handleMobAttackOnPlayer` (`serverDungeonSync.js`) áp dụng đúng công thức giảm thương theo tỉ lệ `rawDamage * (100 / (100 + Math.max(0, effectiveDef * 0.6)))` với sàn tối thiểu `Math.max(Math.round(rawDamage * 0.15), Math.round(maxHP * 0.005), 12, Math.round(mitigated))`, trừ `shieldHp` trước rồi trừ thẳng `P.hp` và phát ngay `hp_sync`.
- **Kết quả Chrome CDP 2 cửa sổ thật [Đã xác minh]:** `Thiên Kiếm Đế` Lv.92 giáp cao đứng cạnh quái tụt máu thật **`12461 → 12318 → 11746`** (`-143 HP/đòn`), và Tab B hiển thị khớp **`12318`** kèm chớp đỏ `-143`.

### Lỗi 3 — Quái đi xuyên tường & cột băng trên bản đồ phó bản
- **Nguyên nhân gốc [Đã xác minh]:** `migration_021` cộng thẳng vector `(dx, dy)` vào `(x, y)` của quái mà không hề lưu hay kiểm tra va chạm với `walls`/`pillars` của tầng.
- **Giải pháp triệt để:**
  - Migration 022 lưu `obstacles_json` (toàn bộ tường ngăn + AABB cột đá/băng) và `map_w/map_h` lên `dungeon_instances`.
  - Xây hàm PostgreSQL `public.fn_move_entity_with_obstacles` (sub-step `<= 16px`, Axis-Separated Sliding Collision X/Y + Corner Wall-Slide) và `public.fn_segment_blocked_by_obstacles` (chặn đánh xuyên tường).
- **Kết quả kiểm chứng trực tiếp trên Supabase Live [Đã xác minh]:** 15 nhịp liên tiếp chạy qua tường chắn `{ x: 1400, y: 700, w: 64, h: 360 }` -> **`penetrations = 0` (`0/15` lần xuyên tường)**, `blockedCount = 14`, `losBlocked = true`.

### Lỗi 4 — VFX kỹ năng người chơi khác sai hình dạng, sai góc & sai tọa độ
- **Nguyên nhân gốc [Đã xác minh]:**
  - `Dị Độc Bạo Phá` dùng `mechanic: 'multi_wave_or_execute'` nên máy Remote vẽ cột laser dọc `-90°` thay vì vòng tròn kích nổ độc!
  - `Thiên Cổ Phục Bẫy` dùng `mechanic: 'summon_or_trap'` không có nhánh trong `drawMobaSkillFx` nên rơi vào `else` vẽ dấu `X` 6 tia ngay dưới chân `(originX, originY)` thay vì ổ bẫy tại `(targetX, targetY)`!
  - Kênh `dungeon_room` làm rơi gói `skill_vfx_broadcast` vì chạy qua `validateEnvelope()`.
- **Giải pháp triệt để:**
  - Xây hợp đồng bất biến **`SkillCastEvent`** + 1 hàm render duy nhất **`playSkillVfx(G, castEvent)`** dùng chung cho cả Local & Remote (`js/render/skillVfxEngine.js`, `js/systems/combat.js`, `js/systems/skillMechanicsEngine.js`, `js/services/realtimeMultiplayer.js`).
  - `Dị Độc Bạo Phá` -> `mechanicType: 'aoe_detonate_burst'` (vòng nổ độc tròn tại đúng tâm); `Thiên Cổ Phục Bẫy` -> sinh bẫy hình thoi `visualOnly` đúng `(targetX, targetY)`; `Vạn Độc Triều Tôn` (`beam_channel`) & `Độc Vụ Phun Quạt` (`cone_slash`) cùng `aimAngle`, `range`, `width`, `durationMs`.
- **Kết quả Chrome CDP 2 cửa sổ thật [Đã xác minh]:** Khớp 100% `mechanicType`, `originX/Y`, `targetX/Y` (làm tròn bit-exact) và `|aimAngleA - aimAngleB| < 0.01 rad` trên cả 3 kỹ năng + xác nhận bằng mắt trên ảnh chụp 2 màn hình song song!

### Lỗi 5 — Đệ Tử/Con (`Lục Uyên`, `Tiểu Nguyệt`) mất sprite, biến mất bên máy kia hoặc kẹt lệch vị trí
- **Giải pháp triệt để:**
  - Lưu `companions_json` vào `public.dungeon_player_states` ngay khi vào phòng (`rpc_dungeon_enter_and_sync`) và cập nhật qua `rpc_dungeon_sync_player_companions` + `pos_sync`; nạp vào `G.remotePlayers` ngay khung hình đầu.
  - Siết chặt bán kính bám chủ trong phó bản `<= 160px`, tự dịch chuyển khi `> 260px` (`js/entities/companion.js` & `js/services/realtimeMultiplayer.js`).
- **Kết quả Chrome CDP 2 cửa sổ thật [Đã xác minh]:** Cả 2 màn hình đều hiển thị đủ 2 đồng hành (`npc_tieunguyet`, `npc_lucuyen`, `naturalWidth > 0 && naturalHeight > 0`), bám sát chủ `maxDist = 92px` (A) / `52px` (B) `<= 260px`.
