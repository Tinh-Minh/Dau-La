# Báo Cáo Đợt 1: Fix Cuộn Chọn Class + Xóa Toàn Bộ Chữ Viết Tắt + Chuẩn Hóa 40/40 Tên Bộ & 120 Ảnh Icon `SET_01 → SET_10` (`v2.16.6` / `dtdl-shell-v67`)

- **Phiên bản phát hành:** `v2.16.6` (`SHELL_CACHE = 'dtdl-shell-v67'`)
- **Nhánh phát triển:** `feat/class-scroll-full-labels-and-equip-set-icons-lot1` → gộp `--no-ff` vào `main`
- **Khóa cách ly tuyệt đối (`git diff --name-only main`):** **`0` file cấm bị sửa** (`assets/sprites/characters/**`, `assets/sprites/vfx/**`, `skillVfxLot1..4.js`, `skillVfxEngine.js`, `factions.js`, `skillMechanicsEngine.js`, `database/**`, `serverDungeonSync.js`, `dungeonEngine.js`, `arena.js`, `tribulation.js`, `companion*.js`, ô `7/Q`, nhánh `feat/unique-46-class-gender-characters-and-full-sync`).

---

## 1. Sửa Dứt Điểm Nhảy Cuộn Đầu Trang Màn Tạo Nhân Vật (`js/core/game.js`)

- **Nguyên nhân gốc:** `showTitleMenu()` (`js/core/game.js:1878`) gán lại `menu.innerHTML = html` toàn bộ khung `.creator-shell` mỗi khi bấm chọn `.class-card` hoặc đổi giới tính Nam/Nữ, phá hủy `.creator-faction-list` khiến `scrollTop` bật về `0`.
- **Cách sửa tận gốc:** Tách riêng:
  - `renderFactionSelectorList(menu)` — chỉ chạy 1 lần khi mở Màn Tạo Nhân Vật hoặc đổi bộ lọc.
  - `selectCreatorFactionInPlace(menu, idx)` — chỉ đổi lớp `.selected` trên thẻ phái và cập nhật `.creator-hero-col` + `.creator-skills-col`, tuyệt đối không đụng `.creator-faction-list.innerHTML`.
  - `updateCreatorGenderInPlace(menu, gender)` — đổi thuộc tính `src` ảnh chân dung tại chỗ mà giữ nguyên `scrollTop`.
- **Đo thực tế trên Chrome CDP (`lot1_shot1_creator_bottom_scroll_full_labels.png`):**
  - Cuộn xuống `scrollTop = 633px / 745px`, bấm liên tiếp 4 phái cuối danh sách (`#17 U Minh Quỷ Cốc`, `#19 Thiên Cơ Các`, `#21 Hỗn Độn Cổ Phái`, `#22 Dược Vương Cốc`) và chuyển đổi giới tính Nữ:
    - **`delta = 0px`** trên cả 4 lần bấm phái và lần đổi giới tính!
    - **`MutationObserver` ghi nhận `0` lần vẽ lại `childList` của `.creator-faction-list`**.

---

## 2. Xóa Toàn Bộ Chữ Viết Tắt Sang Tiếng Việt Đầy Đủ Toàn Game

- **Tiền tệ (`js/systems/currencyStore.js` & toàn bộ UI):**
  - `formatSpiritStones(45)` → **`45 Linh Thạch Hạ Phẩm`**
  - `formatSpiritStones(100)` → **`1 Linh Thạch Thượng Phẩm`**
  - `formatSpiritStones(250)` → **`2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm`**
  - Toàn bộ nhãn `KNB` / `KC` → **`Kim Cương`**; `C.Hiến` → **`Cống Hiến`**; `ĐH` → **`Đạo Hạnh`**.
  - Thanh HUD góc trên trái `336×118` (`js/render/hud.js`): hiển thị rõ 2 dòng tự co cỡ chữ bằng `ctx.measureText` (`Đạo Hạnh ... · Kim Cương · Đồng hồ` và `Linh Thạch Thượng Phẩm · Linh Thạch Hạ Phẩm`), `Cấp XX`, `Tu Vi ...`, không đè chữ.
- **Chỉ số, Tab & Nút bấm (`game.html`, `profileUI.js`, `inventoryUI.js`, `shopBag.js`, `forging.js`, `alchemy.js`, `tradeUI.js`, `openWorldSect.js`, `mounts.js`, `story.js`, `items.js`, `equipmentSets40.js`, `personalHubShell.js`, `uiManager.js`):**
  - `HP` → **`Sinh Mệnh`** · `MP` / `NL` → **`Nội Năng`** · `SM Vật Lý` → **`Sức Mạnh Vật Lý`** · `SM Ma Pháp` → **`Sức Mạnh Ma Pháp`**
  - `Tỉ Lệ Crit` / `ST Crit` → **`Tỉ Lệ Chí Mạng`** / **`Sát Thương Chí Mạng`** · `Hút HP` / `Hút MP` → **`Hút Sinh Mệnh`** / **`Hút Nội Năng`**
  - `Hồi HP/s` / `Hồi MP/s` → **`Hồi Sinh Mệnh/giây`** / **`Hồi Nội Năng/giây`** · `Giảm ST Nhận` → **`Giảm Sát Thương Nhận`**
  - `N.Vụ` / `N.vụ` → **`Nhiệm Vụ`** · `S.môn` → **`Sơn Môn`** · `BXH` → **`Xếp Hạng`** · `B2` → **`Bậc 2`**.

---

## 3. Chuẩn Hóa 40/40 Tên Bộ `[Tiền Tố Món] + [Tên Bộ]` & Hệ Thống Icon Riêng (`SET_01 → SET_10`)

- **Quy ước đặt tên chuẩn (`js/data/equipmentSets40.js`, `js/config/items.js`):**
  - 40/40 bộ có `name` duy nhất (bỏ đuôi thừa `Bộ`), `SET_SLOT_PREFIXES` đầy đủ tiếng Việt cho đủ **12 ô trang bị thật (`EQUIP_SLOTS`)**: `Vũ Khí`, `Mũ`, `Áo Giáp`, `Quần`, `Giày`, `Hộ Uyển`, `Thắt Lưng`, `Dây Chuyền`, `Nhẫn`, `Ngọc Bội`, `Pháp Bảo`, `Hồn Cốt`.
  - `buildSetItemName(setId, slot)` trả đúng `${prefix} ${set.name}` (VD: `Áo Giáp Huyết Lang`, `Quần Huyết Lang`, `Vũ Khí Thanh Tuyền`, `Dây Chuyền Thanh Tuyền`) — kiểm chứng **480/480** tổ hợp (`40 bộ × 12 ô`).
  - Hàm di cư idempotent **`migrateEquipmentSetNamesAndIconsV1(P)`** nối trực tiếp vào `js/core/saveSystem.js`: tự chuẩn hóa tên & `iconPath` cho đồ bộ trong `P.eq`, `P.bag`, `P.warehouse` và bảo toàn 100% chỉ số, bậc, cấp yêu cầu, `+enh`, khóa đồ.
- **Bộ 120 Ảnh Icon Độc Bản Cho 10 Bộ Đợt 1 (`assets/sprites/items/sets/set_01..set_10/*.png` + `js/render/equipmentSetIcons.js`):**
  - Mỗi bộ sinh 1 bảng 4×3 đồng nhất bằng Nano Banana trên nền chroma tách biệt (`#00FF00` / `#FF00FF` / `#FFF000`), cắt thông minh theo thung lũng nền + tách alpha + khử viền → **`120/120` file PNG RGBA `128×128px`**, **4/4 góc `alpha === 0`**, **0 đường dẫn trùng nhau**:
    1. `SET_01` — **Huyết Lang** (giáp da sói đỏ sẫm, nanh bạc, lông xám tro)
    2. `SET_02` — **Sát Huyết Ma** (giáp sắt đen gai đỏ thẫm, mạch máu đỏ tươi)
    3. `SET_03` — **Huyết Hải Tu La** (đồng đen Tu La, sóng máu chu sa, ngọc đỏ)
    4. `SET_04` — **Thái Cổ Huyết Đế** (chiến khải hoàng kim, hồng ngọc huyết, ấn rồng)
    5. `SET_05` — **Thanh Tuyền** (lụa xanh ngọc nhạt, viền bạc trắng, giọt nước)
    6. `SET_06` — **Linh Hải Pháp** (pháp bào xanh biển sâu, ngọc trai sáng, sóng mây)
    7. `SET_07` — **Thái Hư Linh Tuyền** (tiên y trắng tinh khôi, lụa thiên thanh, pha lê xanh)
    8. `SET_08` — **Hồng Mông Pháp Nguyên** (thần bào tím ngân hà, vàng cổ, tinh cầu lam-tím)
    9. `SET_09` — **Huyết Liên** (đạo bào sen đỏ thẫm, cánh sen vàng hồng, ngọc liên hoa)
    10. `SET_10` — **Phệ Hồn Huyết Pháp** (pháp bào tím đen, viền đỏ sẫm, hỏa hồn xanh ngọc)
  - Đã nối `getEquipmentItemIconSrc(it)` trên toàn bộ Bối Bao, Kho Đồ, Cửa Hàng, Lò Rèn, Hồ Sơ (kèm fallback SVG theo màu nhóm cho `SET_11 → SET_40` chờ các Đợt sau).

---

## 4. Chủ Động Bổ Sung Để Hoàn Thiện (Proactive Polish)

- Phủ đủ cả **12/12 ô `EQUIP_SLOTS`** (thay vì chỉ 8 ô mặc định cũ) cho từng bộ trong 10 bộ Đợt 1 (`120` ảnh thay vì `80` ảnh), bảo đảm dù người chơi mang bất kỳ ô nào (`Thắt Lưng`, `Dây Chuyền`, `Pháp Bảo`, `Hồn Cốt`) đều có icon đồng bộ 100% với phần còn lại của bộ.
- Tự soi 5 ảnh chụp Chrome thật ở cả `1280×720` PC và `800×360` Mobile, kịp thời mở rộng nút `Bán (...)` sang `jx-btn-wide` và tinh chỉnh `.jx-curr-pill` + `.creator-stat-bar-row` (`122px` PC / `92px` Mobile) để tên tiếng Việt đầy đủ tuyệt đối không tràn nút hay bị cắt `...`.

---

## 5. Kết Quả Kiểm Định & Hồi Quy

- `node --check`: **143/143 file (`0` lỗi)**.
- `tests/class_scroll_full_labels_and_sets_lot1.test.mjs`: **PASS 100%** (Isolation `0` file cấm, `480/480` tên bộ, `120/120` PNG RGBA 4/4 góc trong suốt, Chrome CDP `0px` giật cuộn / `0` rebuild, `36/36` icon bộ render `0` lỗi ảnh, `0` lỗi Console/Page/404).
- Toàn bộ bộ test hồi quy cốt lõi (`dual_linh_thach_tribulation_rebalance_audit`, `master_fix_adaptive_damage_40sets_and_14_bugs`, `realms_7layers_physique_90_10_audit`, `dungeons_100_portal_security`, `dungeon_chest_single_owner_and_boss_top3`, `dungeon_multifloor_transition`, `server_authoritative_dungeon_sync`, `pc_mmorpg_right_hud_and_chat`, `dungeon_stones_20pct_loot_and_popup_scroll_audit`, `skills_lot4_and_grand_138_audit`): **PASS 100%**.
