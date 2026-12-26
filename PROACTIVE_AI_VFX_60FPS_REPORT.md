# BÁO CÁO ĐẠI TU 7 LỖI THỰC CHIẾN 2 MÀN HÌNH — AI QUÁI CHỦ ĐỘNG, VFX 3 LỚP, TỐI ƯU 60 FPS & SỬA LỖI THỊ GIÁC (`v2.13.5`)

- **Ngày hoàn thành:** 2026-12-26
- **Phiên bản phát hành:** `v2.13.5` (`sw.js`: `dtdl-shell-v50`)
- **Database Supabase Live:** `iogyrqqdibtstzsltgny` (Migration 021 đã áp dụng live, `0` lệnh phá hủy `DROP/DELETE/TRUNCATE`)
- **Kiểm chứng tự động:** `tests/proactive_ai_vfx_60fps_audit.test.mjs` (Chrome CDP 2 cửa sổ `960×720` song song + PC `1280×720` + Mobile `800×360` 4× CPU Throttle) & `tests/server_authoritative_dungeon_sync.test.mjs` — **100% PASS**

---

## 1. Truy Vết Nguyên Nhân Gốc & Giải Pháp Cho Từng Lỗi

### Lỗi 1 — Quái Phó Bản bị đơ 39 giây, không chủ động tấn công gây tụt máu
- **Nguyên nhân gốc [Đã xác minh]:**
  1. Ở bản `v2.13.4` (Migration 020), `public.dungeon_entities` chỉ lưu vị trí tĩnh và bị trừ máu khi người chơi đánh, chưa có vòng lặp AI chủ động phía Server (`aggro`, rượt đuổi, đánh theo cooldown) cũng như bảng theo dõi vị trí người chơi trong phó bản.
  2. Trong `js/core/game.js` (`G.hurtPlayer`), hệ thống giáp khí (`absorbGuard(P, remDmg)`) hấp thụ 100% đòn đánh nhỏ từ quái phó bản bậc thấp khiến thanh HP người chơi không tụt `1 HP` nào.
- **Giải pháp triệt để (100% Server-Authoritative):**
  - Áp dụng **Migration 021 (`database/migration_021_proactive_dungeon_mob_ai.sql`)** trực tiếp lên Supabase Live (`{"success":true}`):
    - Tạo bảng `public.dungeon_player_states` (bật RLS, `SELECT` công khai, ghi qua `SECURITY DEFINER`).
    - Mở rộng `public.dungeon_instances` (`instance_version`, `last_ai_tick_at`) và `public.dungeon_entities` (`ai_state`, `aggro_radius` = `400/500px`, `leash_radius` = `760px`, `attack_range` = `88/220px`, `move_speed` = `158/172/185`, `attack_cooldown_ms` = `1400/1300/1200`, `attack_damage`, `last_attack_at`, `attack_seq`, `target_x`, `target_y`).
    - Tạo RPC **`public.rpc_dungeon_step_ai`** khóa dòng chống chạy trùng trong cửa sổ `320ms` (`FOR UPDATE`), tự phát hiện người chơi gần nhất trong tầm `aggro_radius`, cập nhật bước di chuyển, tung đòn khi vào tầm `attack_range`, và trả về **Delta nén** (`changedEntities` + `mobAttacks`).
  - Client (`js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`, `js/core/game.js`, `js/services/realtimeMultiplayer.js`):
    - Chạy nhịp `startServerDungeonAiLoop` (`350ms`), nội suy mượt 60 FPS từ `(x, y)` tới `(serverX, serverY)`, kích hoạt hoạt ảnh quái lao tới / trảo chém / tia năng lượng theo `attack_seq` chống trùng lặp.
    - Bảo đảm đòn từ quái `isServerAuthoritative` luôn xuyên tối thiểu `>= 1 HP` (`G.hurtPlayer`) và lập tức phát sự kiện `hp_sync` lên kênh `dungeon_room:<instanceId>` để mọi người chơi khác thấy thanh HP đồng đội tụt + chớp đỏ `-dmg`.
- **Kết quả kiểm chứng Chrome CDP thật [Đã xác minh]:**
  - Người chơi `Minh` đứng yên giữa bãi quái `#45 Phá Quân Cổ Mộ` không đánh trả → Server tự chuyển `aggroed=11` con rượt đuổi, nổ `attackSeq=5`, máu `Minh` tụt thật **`5456 → 5451`** và màn hình `Thiên Kiếm Đế` đồng bộ đúng **`5451`** tức thì.

### Lỗi 2 — Hiệu ứng đánh thường & kỹ năng quá mờ nhạt và bị thiếu trên màn hình người chơi khác
- **Nguyên nhân gốc [Đã xác minh]:**
  - `js/systems/combat.js` phát `kind: 'sword_slash'` nhưng `spawnRemoteSkillVfx` trong `js/services/realtimeMultiplayer.js` chỉ nhận một tập hẹp các loại melee, khiến `sword_slash` rơi xuống `k: 'slash'` (không tồn tại trong `vfx.js` → tàng hình trên máy đối phương).
  - `broadcastSkillVfx` không gửi kèm `coneDeg`, `width`, `fanCount`, `shape`, `mode`, `isBasic` và không gửi lên kênh phòng riêng `dungeon_room:<instanceId>`.
  - `cone_slash` (`Độc Vụ Phun Quạt`) trước đó vẽ nét mảnh thưa, thiếu lớp lõi phát sáng và sóng khí lan tỏa.
- **Giải pháp triệt để:**
  - Nâng cấp `js/render/skillVfxEngine.js` & `js/render/vfx.js`: vẽ **3 lớp rõ nét** cho `cone_slash` (quạt gradient lục bảo phát sáng + sóng khí mở rộng + hạt độc xoáy) và **2 lớp sắc nét** cho vệt chém `sword_slash` (lưỡi chém ngoài phát sáng + lõi trắng sắc nét via `drawFastGlowPath`).
  - Mở rộng `broadcastSkillVfx` & `spawnRemoteSkillVfx` (`js/services/realtimeMultiplayer.js`) và `js/systems/combat.js`: gửi trọn bộ tham số hình học (`coneDeg`, `width`, `fanCount`, `shape`, `mode`, `isBasic`) trên cả `dungeon_room:<instanceId>` lẫn kênh thế giới; hỗ trợ đầy đủ `sword_slash` lẫn đạn tầm xa.
- **Kết quả kiểm chứng [Đã xác minh]:** Tab A (`Thiên Kiếm Đế`) hiển thị rõ `Độc Vụ Phun Quạt` (`cone_slash`) của Tab B (`Minh`) và Tab B hiển thị rõ vệt kiếm `sword_slash` của Tab A (xác nhận trực quan trên ảnh chụp 2 cửa sổ).

### Lỗi 3 — Game giật lag, trễ khung hình & lệch số `Quái còn` (`22` vs `24`)
- **Nguyên nhân gốc [Đã xác minh]:**
  - Nhiều file render gọi `ctx.shadowBlur = ...` hàng chục lần mỗi khung hình (ép Canvas 2D chạy Gaussian blur trên CPU).
  - Sàn bí cảnh vẽ lại toàn mảng lớn chưa cắt theo khung hình (`viewport culling`), `syncSkillButtons` ghi DOM liên tục mỗi frame không có Dirty-Flag, và đăng ký thừa `postgres_changes` cho bảng `dungeon_entities` gây bão gói tin; gói Delta cũ đến trễ ghi đè `mobs_alive`.
- **Giải pháp triệt để:**
  - Tạo **`js/render/vfxPool.js`**: Pre-baked Glow Sprite Cache + Zero-GC Object Pool (`acquireFxObject`/`releaseFxObject`) + Adaptive Particle Budget tự hạ mật độ hạt khi máy yếu.
  - **Xóa 100% lệnh gán `ctx.shadowBlur =`** trong tất cả 9 file render vòng nóng (`renderer.js`, `vfx.js`, `skillVfxEngine.js`, `skillAnimations.js`, `cultivationAuraSystem.js`, `weaponGripSystem.js`, `hud.js`, `mountAnimator.js`, `forging.js`).
  - Thêm **Viewport-Culled Floor Blit** (`js/systems/dungeonEngine.js`), **Dirty-Flag** cho `syncSkillButtons` (`js/render/hud.js`), **Smart DPR Cap** (`<= 1.5` PC / `<= 1.25` Mobile / `1.0` khi bật `Giảm hiệu ứng` trong `js/core/game.js`), nối thật công tắc **`#setReduceFxBtn`** (`js/systems/settingsUI.js`).
  - Gỡ `postgres_changes` trên `dungeon_entities` (`js/services/realtimeMultiplayer.js`) và khóa tăng đơn điệu **`instanceVersion`** (`_lastAppliedInstanceVersion` trong `js/systems/serverDungeonSync.js`).
- **Benchmark hiệu năng trước / sau (Chrome CDP thật) [Đã xác minh]:**
  | Môi trường đo | Trước tối ưu | Sau tối ưu (`v2.13.5`) | Ghi chú |
  |---|---:|---:|---|
  | Static hot-loop `ctx.shadowBlur =` | > 30 vị trí | **`0`** | Đã thay bằng Pre-baked Glow Sprite |
  | PC `1280×720` combat nặng | `39 FPS` | **`59 – 81 FPS`** | `182 frames`, `longFrames=4` |
  | Mobile `800×360` (4× CPU Throttle) | Giật / rớt < 20 FPS | **`40 – 42 FPS`** | Ổn định mượt suốt trận |
  | Sai lệch `Quái còn` (`mobsAlive`) | `22` vs `24` | **`0` sai lệch (`45` = `45`)** | Giết 3 quái `48 → 45` khớp 100% ≤ 500ms |

### Lỗi 4 — Khối màu trắng chói hình bát/lư hương che kín `Thiên Kiếm Đế`
- **Nguyên nhân gốc [Đã xác minh trực tiếp trên DB live `usr_a59771a965374adc`]:**
  - Tài khoản `Thiên Kiếm Đế` (Lv.92) sở hữu **7 Hồn Hoàn `Thập Vạn Niên Thần Hoàn` có `tier: 4`**.
  - Mảng `TIER_COLORS` và `TIER_STROKE` trong `js/config/constants.js` chỉ định nghĩa 4 phần tử (`0..3`), khiến `TIER_COLORS[4]` trả về `undefined` → rơi về màu mặc định `#FFFFFF`.
  - Hàm `drawSoulRings` vẽ 7 vòng trắng nét cực dày (`6.5px + 2.8px`, `shadowBlur: 10`, `alpha: 0.92`) chồng tầng từ `heightOff = 4px` lên `43px` ngay trước ngực nhân vật → tạo thành 1 khối hình bát màu trắng chói lòa che kín thân `Thiên Kiếm Đế`!
- **Giải pháp triệt để:**
  - Thêm màu chuẩn cho `tier 4` (`#ff3355` Đỏ Thập Vạn Niên) và `tier 5` (`#ffd700` Vàng Kim Thần Cấp) vào `TIER_COLORS` / `TIER_STROKE` trong `js/config/constants.js`.
  - Chỉnh `drawSoulRings` trong `js/render/cultivationAuraSystem.js` thành các vòng mảnh đồng tâm sát mặt đất dưới chân (`heightOff = 1.5 + i * 2.1`, `ry = 0.28 * rx`, `alpha 0.52`, `0` `shadowBlur`) — xác nhận trực quan nhân vật hiển thị sắc nét 100%, không còn mảng trắng che thân.

### Lỗi 5 — Đồng hành (`Tiểu Nguyệt`, `Lục Uyên`) mất ảnh sprite và bị tụt lại quá xa
- **Nguyên nhân gốc [Đã xác minh]:** `npc_tieunguyet` và `npc_lucuyen` không được preload trong `CORE_EXACT`, `remoteComps` thiếu bóng/hình dự phòng khi chưa tải kịp ảnh, và khoảng cách bám đuôi (`tether`) lớn khiến đồng hành đứng tách xa chủ nhân trong phó bản.
- **Giải pháp triệt để:**
  - Đưa `npc_tieunguyet`, `npc_lucuyen`, `disciple_*`, `child_*` vào `CORE_EXACT` (`js/core/assetLoader.js`).
  - Bổ sung hình dáng dự phòng cho `remoteComps` (`js/render/renderer.js`) và siết chặt giới hạn bám chủ `<= 220px` + tự dịch chuyển khi cách `> 380px` (`js/entities/companion.js`).
- **Kết quả kiểm chứng [Đã xác minh]:** `tnLoaded=true`, `hdLoaded=true`, `maxCompDist=109px <= 220px`.

### Lỗi 6 — Thanh kỹ năng, ô `Nhanh:`, khung chat & thanh Bí Cảnh bị cắt/đè ở màn hình chia đôi (`960×720`)
- **Giải pháp triệt để:**
  - Thêm bộ responsive chuyên biệt `@media (min-width: 768px) and (max-width: 1180px)` trong `css/hud-jx2.css` và tinh chỉnh `#dungeonHudBar` trong `css/style.css` để nén gọn `#pcHotbar`, nâng `#worldChat` lên phía trên `#pcHotbar` (`bottom: 64px`), thu gọn `#quickUseBar` (`Nhanh:`) và `#companionCmdBar`.
- **Kết quả kiểm chứng trên Chrome `960×720` [Đã xác minh]:**
  - `#pcHotbar`: `top=658px`, `right=900px <= 958px` (`0px` bị cắt lề phải).
  - `#worldChat`: `bottom=656px <= 658px` (`0px` đè lên nút `Đánh, 1, 2, 3`).
  - `#quickUseBar` (`Nhanh:`): `right=952px <= 958px` (`0px` bị cắt lề phải).
  - `#dungeonHudBar`: `left=360px .. right=716px` (nằm gọn giữa HUD trái và Minimap phải).

### Lỗi 7 — Xóa chữ kỹ thuật `· Hình quạt 90°` hiện trên đầu nhân vật khi tung chiêu
- **Giải pháp triệt để:** Sửa `js/render/renderer.js` để phần chữ báo tung chiêu chỉ hiển thị đúng tên chiêu (`sk.n`), xóa hoàn toàn hậu tố `· ${cleanShape}`. Kiểm chứng tĩnh & thực tế: `0` chuỗi kỹ thuật `Hình quạt` / `°`.

---

## 2. Kết Quả Kiểm Thử Tự Động & Hồi Quy

| Bộ kiểm thử | Kết quả | Chi tiết xác minh |
|---|---|---|
| `node --check` toàn bộ `js/**/*.js` & `sw.js` | **PASS** | `127/127` file, `0` lỗi cú pháp |
| `tests/proactive_ai_vfx_60fps_audit.test.mjs` | **PASS** | Đủ 5 nhóm test (AI quái chủ động, VFX 2 chiều, Zero drift `mobsAlive`, Đồng hành & HUD `960×720`, Benchmark FPS PC `81 FPS` & Mobile 4× `42 FPS`), `0` console error / page error / HTTP ≥ 400 |
| `tests/server_authoritative_dungeon_sync.test.mjs` | **PASS** | Đủ 4 kịch bản live DB (vào lệch giờ, đồng bộ giết quái, Zero Chrome-Host tự lên Tầng 2, Boss Thế Giới tự hồi sinh) |
| Bộ hồi quy lõi (`dungeon_occupancy_and_clock_sync`, `combat_nan_state_and_disciple`, `dungeons_100_portal_security`, `moba_diverse_23_classes`, `multiplayer_sync_grip_aura`) | **PASS** | `5/5` bài test PASS (`0` hồi quy) |

