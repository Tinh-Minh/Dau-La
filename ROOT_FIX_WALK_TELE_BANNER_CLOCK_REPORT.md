# Báo Cáo Sửa Tận Gốc 4 Lỗi Thực Chiến #63 Cổ Long Cổ Mộ (`v2.14.3` / `dtdl-shell-v56`)

**Ngày hoàn thành:** 2026-12-27  
**Phiên bản:** `v2.14.3` (`dtdl-shell-v56` / `dtdl-runtime-v22`)  
**Nguyên tắc bắt buộc:** 100% Root-Cause Fix (Zero Band-Aids), 100% Server-Authoritative (Zero Chrome Host), `0` từ khóa SQL phá hủy (`DROP`/`DELETE`/`TRUNCATE`), `0` chỉnh sửa ngoài phạm vi (`FORBIDDEN_FILES_COUNT = 0`).

---

## 1. Truy Vết Pháp Y & Giải Pháp Tận Gốc Cho Đủ 4 Lỗi

### Lỗi #1 — Hoạt Ảnh Bước Đi Bị Giật, Rò Khung 3 Attack, Nhảy Chân, Lật Trái/Phải Liên Tục & Bảng Tên Phóng Quá Khổ
- **Nguyên nhân gốc đã xác minh:**
  1. `js/render/hero8DirRenderer.js`: Bảng cấu hình cũ `HERO_ANIM_LAYOUT.run` khai báo `frames: 4` và vẽ thẳng `drawImage` từ sprite sheet chưa chuẩn hóa chiều cao / chân `bottomY` / tâm thân `torsoCenterX`, khiến vũ khí vươn ngang kéo lệch tâm thân và làm nhân vật nhảy chân theo từng khung.
  2. **Phát hiện thực tế khi kiểm định ảnh bước đi 4 khung (`walk_vd_0..3.png`):** Quét toàn bộ 46/46 `assets/sprites/characters/*/*_sheet.png` cho thấy **6 bộ tạo hình** — bao gồm trực tiếp **`vandoc/male_sheet.png`** (`Minh`, nhân vật xuất hiện trong video test 4 phút!) cùng `cuubaoluuly/male|female`, `hoaphuonghoang/female`, `thanhphong/female`, `tinhthan/female` — có 1 khung đi (Khung 2 hoặc Khung 1) bị vẽ **lật gương ngang** so với Khung 0 Idle (độ tương đồng mirror `0.65–0.92`), làm trượng độc và áo choàng nhảy trái↔phải trên từng bước chân!
  3. `js/core/game.js:2073` (`Math.abs(mv.dx) > 0.05`) và `js/render/renderer.js:1682` (`rdx > 0.25`) đổi `facingX` với ngưỡng quá nhỏ, gây chớp lật trái/phải liên tục khi đi thẳng lên/xuống hoặc rung Joystick.
  4. `js/render/renderer.js:887` (`drawLabelsAntiOverlap`) vẽ bảng tên theo hệ tọa độ thế giới chưa bù tỉ lệ zoom camera, nên khi zoom vào `2.4x–2.5x` bảng tên phình to che mất nhân vật.
- **Giải pháp tận gốc:**
  - Tạo **`js/render/spriteNormalizer.js`**: Chuẩn hóa pixel 1 lần duy nhất lên `OffscreenCanvas` (cache bằng `WeakMap`, `0` chi phí CPU/frame) với thuật toán:
    - Đo `bottomY` (điểm chân thấp nhất `alpha > 16`) & `torsoCenterX` (trung vị X của 55% thân dưới, miễn nhiễm vũ khí vươn ngang).
    - Chuẩn hóa chiều cao khung đi `[0, 1, 2]` về trung vị chung và ghim cứng `(anchorX, anchorY)` tại chính xác `(0, 0)` bóng đổ dưới chân.
    - **`detectMirroredWalkFrames()`**: Tự động phát hiện tương đồng gương giữa Khung 1 & Khung 2 so với Khung 0 để tự khử lật ngang khung đi bị mirror ngay trong bước bake 1 lần (đã xác nhận tự động phát hiện & khử `Frame 2` trên `vandoc/male_sheet.png` mà giữ nguyên `[]` trên `thatsatkiem` & `hanbang`).
  - Cập nhật **`js/render/characterAppearanceRegistry.js`** (`CHARACTER_SHEET_META` khóa cứng `walkSeq: [1, 0, 2, 0]`, `attackFrame: 3`) và **`js/render/hero8DirRenderer.js`** (`selectCharacterSheetFrame`, `bobY` vi độ `<= 2.2px`, Idle breathing `scaleY ∈ [1.000, 1.014]`, dùng chung pipeline cho cả Local & Remote).
  - Cập nhật **`js/systems/locomotion8Dir.js`**, **`js/core/game.js`**, **`js/render/renderer.js`**: Hàm `updateFacingWithHysteresis` khóa ngưỡng đổi hướng `0.28 * maxSpeed` (triệt tiêu lật hướng khi đi dọc), nhịp bước `walkStepHz ∈ [4.5, 7.2]` tỷ lệ tốc độ thực, và `computeNameplateZoomScale(zoom)` kẹp `[0.52, 1.0]` giữ bảng tên gọn sắc nét khi zoom.

### Lỗi #2 — Quái Phó Bản "Khựng Rồi Tele" & Bị Kéo Lùi Tọa Độ Do Gói Trễ
- **Nguyên nhân gốc đã xác minh:**
  1. `rpc_dungeon_step_ai` trước đây không lưu/trả vận tốc `(vx, vy)` hay bộ đếm đơn điệu `entity_seq`, khóa chống trùng tới `300ms` và kẹp `dt <= 0.60s` khiến mỗi bước Server nhảy xa gây cảm giác dừng rồi dịch chuyển.
  2. `js/systems/serverDungeonSync.js` (nhánh `damage_delta` & `room_snapshot`) ghi đè thẳng `serverX/Y` mà không kiểm tra `entitySeq` đơn điệu, khiến gói trễ kéo lùi quái về vị trí cũ.
  3. `js/systems/dungeonEngine.js` đặt ngưỡng snap `dist > 320` nhưng không dự đoán theo vận tốc `(serverVx, serverVy)` và không có trần bước khung hình.
- **Giải pháp tận gốc (Server + Client):**
  - **Migration 026 Live (`database/migration_026_smooth_mob_velocity_and_expires_at.sql` — `0` từ khóa phá hủy):** Thêm `vx`, `vy`, `entity_seq` trên `public.dungeon_entities` và `expires_at` trên `public.dungeon_instances`; nâng cấp `rpc_dungeon_enter_and_sync`, `rpc_dungeon_room_snapshot` và `rpc_dungeon_step_ai` (nhịp `190ms/200ms`, kẹp `v_dt <= 0.30s`, trả đủ `vx, vy, entitySeq, expiresAtMs, serverNowMs`).
  - **`js/systems/serverDungeonSync.js` & `js/systems/dungeonEngine.js`:** Nâng nhịp gọi AI lên `210ms`, thêm chốt `entitySeq` đơn điệu chặn 100% gói `damage_delta`/`room_snapshot` lỗi thời kéo ngược tọa độ, và nội suy `stepSmoothServerMobInterpolation` có ngoại suy vận tốc bão hòa (`leadSec = min(ageSec, 0.28) * 0.6`), snap khẩn cấp chỉ khi `>= 950px`, trần bước `<= 12px/frame`.

### Lỗi #3 — Hiện Song Song 2 Banner Sự Kiện Trùng Hệt Nhau (Trên / Dưới)
- **Nguyên nhân gốc đã xác minh:**
  - `js/systems/serverDungeonSync.js` (các dòng `607–608`, `646–647`, `698–699`, `711–712`, `721–722`, `761–762`, `778–779`, `1426–1427`) và `js/systems/dungeonEngine.js` gọi song song cả **`G.say(...)`** (hộp Canvas) lẫn **`showToast(...)`** (DOM Toast) liên tiếp cho cùng 1 sự kiện (`Hồi sinh`, `Mở Rương Báu`, `Cảnh báo Boss`, `Rương Boss thuộc về`, `Mở Rương Boss`).
- **Giải pháp tận gốc (KHÔNG dùng `display: none` che đậy):**
  - Tạo **`js/systems/notificationBus.js`** với duy nhất 1 host DOM `#unifiedEventBanner` tự đo khoảng cách đặt dưới `#dungeonHudBar` tối thiểu `8px` (đo thực tế `9px`), chống trùng `3.000ms` theo `(eventKey || normalizedText)` và xóa trùng `G.msg`.
  - Xóa bỏ triệt để toàn bộ 8 điểm gọi kép `G.say + showToast` trong `serverDungeonSync.js` & `dungeonEngine.js`, chuyển 100% về `publishGameNotification(G, ...)`.

### Lỗi #4 — Đồng Hồ Đếm Ngược Bí Cảnh Lệch ~5 Giây Giữa 2 Máy
- **Nguyên nhân gốc đã xác minh:**
  - `js/systems/dungeonEngine.js` (dòng `87` và `638`) đọc `srvInst.created_at` — cột **không tồn tại** trên bảng `public.dungeon_instances` — khiến `startedAtMs` rơi về thời điểm từng máy bước vào phòng. Ai vào sau `N` giây sẽ lệch vĩnh viễn `N` giây so với người vào trước.
  - Ngoài ra, `syncDungeonHudBar` chỉ chạy trong `requestAnimationFrame`, khiến tab treo nền không cập nhật đồng hồ cho tới khi focus lại.
- **Giải pháp tận gốc (Server + Client):**
  - **Migration 026 Live:** Thêm cột `expires_at timestamptz` trên `public.dungeon_instances` (backfill tự động + mặc định `floor_started_at + 45 phút`), trả `expiresAtMs` và `serverNowMs` trong mọi RPC Bí Cảnh.
  - **`js/core/worldClock.js`:** Nâng cấp `syncServerClock(fetcher, 3)` kiểu NTP 3-ping chọn mẫu có RTT nhỏ nhất (`offsetMs = serverMs - (t0 + t1) / 2`) và hàm thuần `computeAuthoritativeRemainingSec(expiresAtMs)`.
  - **`js/systems/serverDungeonSync.js` & `js/systems/dungeonEngine.js`:** Gọi `syncServerClock()` khi vào Bí Cảnh, đọc duy nhất `expiresAtMs` từ Server và chạy bộ đếm độc lập `setInterval(..., 250ms)` cập nhật `#dungeonHudBar` kể cả khi tab đang chạy nền.

---

## 2. Kết Quả Kiểm Chứng Thực Tế (Unit + Chrome CDP 2 Tab + Soi Ảnh Trực Quan + Hồi Quy)

| Hạng mục kiểm chứng | Công cụ / Kịch bản | Kết quả đo thực tế |
|---|---|---|
| Cú pháp JS/MJS toàn dự án | `node --check` `js/**/*.js` + `sw.js` | **132/132 PASS (`0` lỗi)** |
| An toàn SQL Migration 026 | Quét `DROP`/`DELETE`/`TRUNCATE` + chạy trực tiếp Supabase Live | **`0` từ khóa phá hủy · `{"success":true}`** |
| Khóa phạm vi (Anti-Regression) | Kiểm tra `git diff --name-only` với danh sách cấm (`companion*.js`, `skillVfxEngine.js`, `skillLoadout.js`, `css/*.css`) | **`FORBIDDEN_FILES_COUNT = 0`** |
| Unit #1 — Walk FSM + Hysteresis + Nameplate Zoom | `tests/root_fix_walk_mob_tele_banner_clock.test.mjs` | `walkFrames=[1,0,2]`, `frame3InWalk=0`, `verticalFlips=0`, `nameScale@2.5x=0.52` |
| Chrome OffscreenCanvas Pixel Audit | `thatsatkiem`, `vandoc`, `hanbang` trên Chrome thật | `dBottom=0px`, `dCenterX<=1px`, `vandoc` tự khử `unmirrored=[2]` |
| Soi ảnh trực quan 8 khung bước đi (`KeyD` giữ thật, zoom `2.4x`) | `walk_tsk_0..3.png` & `walk_vd_0..3.png` | Chân bám sát bóng đổ, không rò Khung 3, `Vạn Độc Giáo` giữ trượng & áo choàng cố định 1 bên (`0` lật gương), bảng tên gọn sắc nét |
| Unit #2 — 180-Frame Smooth Mob Velocity + Stale Guard | `tests/root_fix_walk_mob_tele_banner_clock.test.mjs` | `maxFrameJumpPx=2.75px <= 12.5px`, `rollbacks=0` |
| Test #3 — 1 Banner Duy Nhất trên Chrome thật | 5 sự kiện Bí Cảnh bắn lặp đôi | `totalNodes=1` (`0` banner ẩn), `toastNodes=0`, `gapBelowHeader=9px` |
| Unit #4A — NTP 3-Ping lệch giờ OS `30s` | Máy A `+15s` vs Máy B `-15s` | `A=1500s`, `B=1500s`, **`diff=0s <= 1s`** |
| Test #4B — 2 Tab Chrome thật vào `#63 Cổ Long Cổ Mộ` cách nhau `3.2s` | Soi trực tiếp `dual_tabA_banner_clock.png` & `dual_tabB_banner_clock.png` | `A=2696s`, `B=2696s`, **`diff=0s <= 1s`**, 1 banner sạch, `0` lỗi Console/Page/HTTP |
| Hồi quy hiệu năng & 6 bộ test lõi | `proactive_ai_vfx_60fps`, `spectator_smooth_mob_true_range`, `dungeon_chest_single_owner_and_boss_top3`, `multi_slot_isolation_and_no_class_overwrite`, `unique_46_characters_audit`, `smart_save_security` | **100% PASS** (PC **92 FPS**, Mobile 4× throttle **66 FPS**, `0` lỗi Console/Page/HTTP) |
