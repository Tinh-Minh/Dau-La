# Báo Cáo Triển Khai & Kiểm Định QA (`v2.16.12` / `dtdl-shell-v73`)

> **Ngày hoàn tất:** 2026-12-28  
> **Phạm vi:** (1) Bỏ ép nhảy tầng Bí Cảnh & tách xa Rương Boss khỏi Cửa Xuống Tầng (`>= 260px`) · (2) Bỏ Cửa Ra Ngoài ở Tầng 1 & thêm Cửa Về Tầng Trước (`N → N-1`) 2 chiều · (3) Nối đủ VFX Lô 1–4 cho kỹ năng truyền công của Đệ Tử / Con Cái · (4) Kiểm kê chỉ-đọc 100% kỹ năng ngoài 23 Class.

---

## 1. Hạng Mục 1 & 2 — Cổng Bí Cảnh 2 Chiều, Bỏ Ép Nhảy Tầng, Tách Xa Rương Boss & Bỏ Cửa Thoát Tầng 1 (`[Đã xác minh]`)

### Cơ sở dữ liệu Supabase Live (`iogyrqqdibtstzsltgny`)
- **Migration mới:** `database/migration_032_dungeon_manual_floor_and_back_portal.sql` (**0 lệnh `DROP` / `DELETE` / `TRUNCATE`**, đã chạy trực tiếp lên Supabase Live → `{"success":true}`).
- **Nâng cấp schema & RPC Server-Authoritative:**
  - Mở rộng `public.dungeon_instances` (`unlocked_max_floor`, `cleared_floors`) và `public.dungeon_player_states` (`current_floor`).
  - Tạo hàm `app_private.compute_boss_chest_coords`: tách Rương Boss (`bossRoom.cx - 170, cy + 110`) và Cửa Xuống Tầng / Cửa Hoàn Thành (`bossRoom.cx + 170, cy - 110`) cách nhau cố định **`405px`** (`>= 260px`).
  - Nâng cấp `rpc_dungeon_apply_action`: **bỏ hoàn toàn cơ chế tự động nhảy tầng** khi hạ Boss (`floorAdvanced: false`), mở khóa tầng kế tiếp (`unlocked_max_floor = floor + 1`), sinh Rương Boss ở tọa độ tách xa, trả cờ `nextPortalUnlocked` / `finalExitUnlocked`.
  - Tạo mới `public.rpc_dungeon_change_floor(p_instance_id, p_target_floor, p_floor_config, p_token)`:
    - Từ chối cứng `p_target_floor < 1` với mã **`EXIT_PORTAL_DISABLED_ON_FLOOR_1`**.
    - Từ chối cứng lên tầng chưa hạ Boss với mã **`FLOOR_LOCKED_BOSS_ALIVE`**.
    - Chuyển tầng 2 chiều (`N → N+1` và `N → N-1`), tái sử dụng nguyên trạng quái/Boss/rương hiện có của tầng đích (**0 respawn Boss, 0 dupe rương, giữ nguyên Rương Boss chưa mở**).

### Client (`js/services/supabaseCloud.js`, `js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`, `js/systems/story.js`)
- `dg.exit = null` trên mọi tầng Bí Cảnh (Tầng 1 **không vẽ, không có hitbox, không có phím `[E]` thoát ra ngoài**; chỉ thoát khi hết giờ Timeout hoặc qua `Cửa Hoàn Thành Bí Cảnh (Về Thiên Thành)` sau khi hạ Boss tầng cuối).
- Tầng `N >= 2` hiển thị **`[E] Cửa Về Tầng ${N - 1}`** (`dg.prevFloorGate`, cổng xoáy xanh ngọc) ở đầu tầng; quay ngược về tầng `N - 1` đặt nhân vật ở vị trí an toàn cách `Cửa Xuống Tầng` **`202px`** (`>= 140px`) tránh kích hoạt nhầm.
- Bỏ cơ chế đi ngang tự nhảy tầng trong `updateDungeon100`; mọi thao tác đổi tầng / hoàn thành Bí Cảnh đều yêu cầu chủ động nhấn `[E]` hoặc click vào cổng.
- *Ghi chú phạm vi:* Nút thoát trong modal tổng kết sau khi hoàn thành (`#d100ExitBtn` trong `js/systems/dungeonUI.js`) chỉ xuất hiện khi đã xong Bí Cảnh; không có nút rời nhanh trên HUD Tầng 1.

---

## 2. Hạng Mục 3 — VFX Đầy Đủ Cho Kỹ Năng Truyền Công Của Đệ Tử / Con Cái (`[Đã xác minh]`)

- **`js/systems/skillTeaching.js`:**
  - Bổ sung `resolveTaughtSkillVfxMeta(skill)` & `hydrateCompanionLearnedSkills(unit)` để tự động khôi phục đầy đủ `vfxRecipeId`, `factionId`, `slotIndex`, `mechanicType`, `elemColor2`, `glyph`, `range`, `radius`, `width`, `coneAngle` cho cả kỹ năng truyền mới lẫn **save cũ chưa lưu `vfxRecipeId`**.
  - Nối `castLearnedSkillInCombat` vào đường ống `buildSkillCastEvent` (`casterType: 'companion'`, `casterId: 'comp_' + unit.id`, `originX/Y = fighter.x/y`, `castId` tiền tố `compcast_`) → `playSkillVfx(G, castEv, { isRemote: false })` + `broadcastSkillVfx(G, castEv)`.
  - Tuyệt đối **không chạm `G.P.mp`, `G.P.cd`, `G.P.orbitTimer`, `G.P.buffs`** của người chơi chính.
- **`js/render/skillVfxEngine.js`, `js/entities/companion.js`, `js/systems/companionTrain.js`, `js/services/realtimeMultiplayer.js`:**
  - Export `preloadSkillVfxForClass`, mở rộng nhận diện `casterType === 'companion'` và giữ nguyên `casterId`/`casterType` khi đồng bộ Multiplayer.

---

## 3. Hạng Mục 4 — Kiểm Kê Chỉ-Đọc 100% Kỹ Năng Ngoài 23 Class (`[Đã xác minh]`)

- Xuất đầy đủ danh sách 7 cột trong **`NON_CLASS_SKILLS_VFX_AUDIT_LIST.md`** (**CHỈ ĐỌC — 0 sửa đổi file kỹ năng ngoài Class**):
  - **593 kỹ năng chủ động** (`3 CÓ VFX RIÊNG`, `590 VFX CHUNG (GENERIC)`, `0 CHƯA CÓ VFX`) + **100 tâm pháp bị động**.

---

## 4. Bằng Chứng Kiểm Định Tự Động, Ảnh Chụp & Hồi Quy (`[Đã xác minh]`)

- **Kiểm tra cú pháp (`node --check`):** **144 / 144** file `js/**/*.js`, `sw.js`, `scripts/**/*.mjs` → **`0` lỗi**.
- **Khóa cách ly (`git diff --name-only main`):** **`0` file cấm bị sửa** (bảo toàn 100% `assets/sprites/characters/**`, `assets/sprites/vfx/lot1..lot4/**`, `assets/sprites/items/sets/**`, `js/render/skillVfxLot1..4.js`, `js/config/factions.js`, `js/render/hud.js`, `js/systems/currencyStore.js`).
- **Bộ test Chrome CDP thật (`tests/dungeon_portals_and_companion_vfx_audit.test.mjs`) — PASS 4/4 (0 Console / 0 Page / 0 HTTP `4xx/5xx`):**
  1. **Test #1 (Tầng 1 không cửa thoát + Cổng khóa):** `dg.exit = null`, Server từ chối `EXIT_PORTAL_DISABLED_ON_FLOOR_1` & `FLOOR_LOCKED_BOSS_ALIVE`.
  2. **Test #2 (Không tự nhảy tầng + Tách xa 405px):** Hạ Boss Tầng 1, đứng chờ 5 giây vẫn ở Tầng 1, `Rương Boss <-> Cửa Xuống Tầng 2 = 405px` (`>= 260px`).
  3. **Test #3 (Chuyển tầng 2 chiều `1 → 2 → 1` & Chống farm):** Xuống Tầng 2 thấy `Cửa Về Tầng 1`, quay lại Tầng 1 vẫn còn nguyên Rương Boss chưa mở, `0` Boss hồi sinh, điểm đáp cách cổng xuống tầng `202px`.
  4. **Test #4 (VFX Đệ Tử / Con Cái & 0 tác dụng phụ):** Đệ Tử bắn `hph_s1_feather_converge` (Lô 1) & Con Cái gọi `lt_s6_oriental_dragon_spiral_dive` (Lô 4) ngay từ tọa độ Đệ Tử/Con, `G.P.mp` / `G.P.cd` / `G.P.orbitTimer` giữ nguyên 100%.
- **3 ảnh chụp thực tế đã tự soi bằng `read_file`:**
  - `qa_v21612_floor1_boss_chest_and_next_gate.png`
  - `qa_v21612_floor2_return_gate.png`
  - `qa_v21612_companion_imparted_skill_vfx.png`
