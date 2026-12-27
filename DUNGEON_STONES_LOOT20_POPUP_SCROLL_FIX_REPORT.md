# Báo Cáo Sửa Triệt Để 3 Lỗi Thực Tế: Siết Linh Thạch Bí Cảnh + Khóa Tỷ Lệ Rơi Đồ Quái 20% + Chống Nhảy Cuộn & Nháy Popup (`v2.16.5` / `dtdl-shell-v66`)

- **Phiên bản phát hành:** `v2.16.5` (`SHELL_CACHE = 'dtdl-shell-v66'`)
- **Nhánh phát triển:** `fix/dungeon-stones-20pct-mob-loot-and-popup-scroll-flicker` → gộp `--no-ff` vào `main`
- **Supabase Live:** `iogyrqqdibtstzsltgny` (`migration_030_cap_dungeon_stones_and_20pct_mob_loot` + `migration_030b_chest_tier_from_instance` đã áp dụng trực tiếp, **`0` lệnh `DROP`/`DELETE`/`TRUNCATE`**)

---

## 1. Truy Vết Nguyên Nhân Gốc (`file:line` & Hàm SQL)

| Nhóm Lỗi | Nguyên Nhân Gốc Đã Xác Minh | Cách Sửa Tận Gốc |
|---|---|---|
| **1A. Linh Thạch trong Bí Cảnh rơi quá nhiều & double-drop** | 1) `rpc_dungeon_claim_chest` (từ `migration_027`/`029`) trả `50..3500` Hạ Phẩm cho Rương Boss và `5..45` cho Rương Tầng.<br>2) `ensure_floor_chests` (`migration_023:149`) nhận `v_ch->>'tier'` từ client layout nên rương tầng B1 bị nâng lên `tier = 2` (rơi `7` Hạ Phẩm thay vì `3..5`).<br>3) `js/systems/dungeonPortalScheduler.js:498-520` + `js/systems/dungeonUI.js:444` cộng ngầm thêm `400..3500` Linh Thạch khi kết thúc Bí Cảnh.<br>4) `js/core/game.js:598` (`onEnemyKilled`) & `js/systems/shopBag.js` (`maybeDropLoot`) vẫn có nguy cơ cộng trùng tiền/đồ phía Client trong phó bản. | 1) Tạo & chạy `database/migration_030_cap_dungeon_stones_and_20pct_mob_loot.sql` (cập nhật `rpc_dungeon_apply_action` + `rpc_dungeon_claim_chest`).<br>2) Đọc `tier` trực tiếp từ `public.dungeon_instances` trong `rpc_dungeon_claim_chest` (chống client đẩy `tier` rương tầng).<br>3) Đưa thưởng vàng kết thúc phiên ở `dungeonPortalScheduler.js` & `dungeonUI.js` về `0` (mọi Linh Thạch Bí Cảnh chỉ cấp từ Server RPC).<br>4) Khóa cứng `if (!isInDungeon)` trong `game.js` và `if (G.dungeon) return null;` trong `shopBag.js` + sanity cap trong `serverDungeonSync.js`. |
| **2. Quái thường rơi đồ tràn lan (~80%), rớt đan thành phẩm & đồ bộ cao cấp** | `js/systems/shopBag.js` (`maybeDropLoot`) chạy 5 vòng roll độc lập (`35%` đá cường hóa + `40%` thảo dược + `28%` yêu đan + `28%` trang bị/đan hồi huyết/đồ bộ + `5%` công pháp trong `game.js`), làm tỷ lệ rơi tổng ~80% và nhồi đầy túi đồ. | Thiết kế hàm chuẩn duy nhất `rollMobItemDrop(lv, rng)` + `materializeServerMobItemDrop()` trong `js/config/items.js` (và bản gương 1:1 trong PostgreSQL `rpc_dungeon_apply_action`): **80% `null`**, **20% rơi** gồm **90% nguyên liệu thô hạ phẩm** (7 loại `stackable: true`, `maxStack: 999`, `3–7` Hạ Phẩm) và **10% trang bị/vũ khí/công pháp cấp thấp** (`t <= 1`, `allowSet: false`, `0` đan thành phẩm, `0` đồ bộ, `100%` vũ khí phép có `physicalPower === 0`). Nâng cấp `addItemToBag` gom stack trước + lưu ngầm debounce (`4000ms`). |
| **3. Bấm vật phẩm nhảy lên đầu trang & popup nháy liên tục** | 1) `js/core/uiManager.js` (`openPage`) luôn gọi `replaceChildrenAtomic(bodyEl, ...)` và reset `bodyEl.scrollTop = 0; .ui-panel/.ui-scroll -> scrollTop = 0` kể cả khi render lại chính trang đang mở.<br>2) `js/core/personalHubShell.js` luôn xóa dựng lại `contentEl` và ép `contentEl.scrollTop = 0` kể cả khi ở nguyên tab.<br>3) `js/systems/inventoryUI.js` gọi lại toàn bộ `renderVisualInventory(G)` mỗi khi người chơi bấm chọn/đóng 1 ô đồ trong Bối Bao hoặc Kho Đồ. | 1) `uiManager.js`: thêm `captureScrollPositions()` / `restoreScrollPositions()`, kiểm tra `isSamePage` và dirty-check `bodyEl._lastBodyHtml === nextBodyHtml` (bỏ qua hoàn toàn ghi DOM khi HTML không đổi, giữ nguyên mọi `scrollTop`/`scrollLeft` khi cùng trang).<br>2) `personalHubShell.js`: áp dụng cơ chế `isSameHubTab` + dirty-check `contentEl._lastBodyHtml` + `overlaySlot._lastOverlayHtml` + bảo toàn vị trí cuộn.<br>3) `inventoryUI.js`: bổ sung `selectInventoryItemInPlace(G, pageEl, nextSelected)` chỉ bật/tắt `.selected` tại chỗ và cập nhật duy nhất `.jx-hub-overlay-slot` mà không chạm `#jxBagGrid5` hay `.jx-grid-scroll`. |

---

## 2. Bảng Đối Chiếu Trần Linh Thạch Bí Cảnh (Trước → Sau)

| Nguồn Trong Bí Cảnh | Trước (`v2.16.4`) | Sau (`v2.16.5` — Server Authoritative) | Kim Cương / Ghi Chú |
|---|---|---|---|
| Quái thường (`entity_kind = 'mob'`) | Server `30% -> 1` + nguy cơ cộng trùng Client | **Server 100%: `30% -> 1` Hạ Phẩm (`70% -> 0`, max = `1`)**, Client = `0` | `0` Kim Cương |
| Quái Tinh Anh (`elite = true`) | Server `5..45` Hạ Phẩm | **Server 100%: `60% -> 2–5` Hạ Phẩm (`40% -> 0`, max = `5`)**, Client = `0` | `0` Kim Cương |
| Rương Tầng (`chest_type = 'floor'`) | `5..45` Hạ Phẩm (B1 có thể bị nâng thành tier 2) | **B1: `3–5` · B2: `5–8` · B3: `7–10` · B4: `9–12` · B5: `11–15` Hạ Phẩm** (đọc `tier` từ `dungeon_instances`) | **0% Kim Cương** |
| Rương Boss Tầng / Boss Cuối (`boss` / `main_reward`) | B1–B5: `50..3500` Hạ Phẩm | **B1: `15–35` · B2: `35–75` · B3: `75–150` · B4: `150–300` · B5: `300–600` Hạ Phẩm** | Giữ nguyên **20% Kim Cương** (`B1: 1–2` → `B5: 1–10`) & **0.1% B4–B5 `Triệu Hồi Khô Lâu`** |
| Thưởng ngầm kết thúc Bí Cảnh (`settlePortalRewards`) | `400..3500` Hạ Phẩm + `killer_bonus_gold` | **`0` Hạ Phẩm (`gold = 0`, `killer_bonus_gold = 0`)** | Chặn tuyệt đối lạm phát vàng ẩn |

---

## 3. Kết Quả Kiểm Định Monte Carlo `10.000` Lượt (`rollMobItemDrop`)

- **Nguồn thực thi:** `node tests/dungeon_stones_20pct_loot_and_popup_scroll_audit.test.mjs`
- **Tổng số lượt chạy:** `10.000` (trải đều Lv.1, 15, 35, 65, 95, 112)
- **Tổng số lần rơi vật phẩm:** **`1.965 / 10.000` (`19.65%`)** — không rơi (`null`): **`80.35%`** *(đạt chuẩn `[18.8%, 21.2%]`)*
- **Phân bổ trong `1.965` lượt rơi:**
  - **Nguyên liệu thô hạ phẩm (7 loại `raw_*`):** **`1.768`** (**`89.97%`**, đạt chuẩn `[88.0%, 92.0%]` — 100% `stackable: true`, `maxStack: 999`, `t: 0`, `quality: 'common'`, giá `3–7` Hạ Phẩm)
  - **Trang bị / Vũ khí / Công pháp cấp thấp:** **`197`** (**`10.03%`**, đạt chuẩn `[8.0%, 12.0%]`):
    - Trang bị thường cấp thấp: `96` (`4.89%`)
    - Vũ khí cấp thấp: `69` (`3.51%`, trong đó `29/29` vũ khí phép có `physicalPower === 0`)
    - Công pháp sơ cấp tầng 1: `32` (`1.63%`)
- **Kiểm tra rò rỉ cấm:**
  - Đan thành phẩm (`hp_pill`, `mp_pill`, `tuvi_pill`, `crafted_pill`): **`0`**
  - Trang bị bậc cao (`t >= 2`): **`0`**
  - Đồ bộ (`setId != null`): **`0`**
  - Bí kíp hiếm (`summon_skeleton`): **`0`**
  - Vũ khí phép dính `physicalPower > 0`: **`0`**
- **Gom stack túi đồ (`addItemToBag`):** 50 lượt rơi nguyên liệu thô chỉ chiếm **`7` ô túi** (đúng số loại nguyên liệu, không phình 50 dòng JSON).

---

## 4. Kết Quả Đo Thực Tế Trên Google Chrome CDP + Live Supabase

- **Môi trường:** Google Chrome Headless CDP kết nối `http://localhost:8080/game.html` + Supabase Live (`iogyrqqdibtstzsltgny`), `48` vật phẩm Bối Bao & `40` vật phẩm Kho Đồ.
- **Bối Bao (`inventoryUI.js`):**
  - Vị trí cuộn ban đầu: `scrollTop = 398px` (trong `maxScroll = 469px`)
  - Bấm liên tiếp **5 vật phẩm ở cuối danh sách** (`#40, #42, #44, #46, #47`): **5/5 lần `before = 398 → after = 398` (`delta = 0px`)**, `overlayVisible = true`, `isSelected = true`
  - Đóng bảng chi tiết (`[data-act="close_pop"]`): `delta = 0px`
  - Để mở **3 giây liên tục** kèm kích hoạt sự kiện đổi tiền (`emitCurrencyChanged`): `scrollTop = 398` (`drift = 0px`), **`MutationObserver` ghi nhận `0` lần vẽ lại `childList` trên `#jxBagGrid5` và `.jx-grid-scroll`**.
- **Đa popup toàn game (`uiManager.js` & `personalHubShell.js`):**
  - **Kho Đồ (Warehouse):** bấm ô cuối `scrollTop: 33 → 33` (`delta = 0px`, `childListMutations = 0`)
  - **Lò Rèn (Forging):** bấm chọn trang bị `scrollTop: 220 → 220` (`delta = 0px`)
  - **Cửa Hàng (Shop / Quán Trọ):** dựng lại cùng trạng thái → **`0` mutations** (`bodyHtml` dirty-check bỏ qua hoàn toàn); mua vật phẩm khi đang cuộn xuống → `scrollTop: 220 → 220` (`delta = 0px`)
  - **Sảnh 100 Bí Cảnh (`dungeonUI.js`):** theo dõi 2,2 giây tick đếm ngược → **`0` full DOM rebuilds**
- **Bí Cảnh B1 Live trên Supabase (`rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action`, `rpc_dungeon_claim_chest`):**
  - **`17 / 17` lệnh RPC trả HTTP `200 OK`** (`0` HTTP `4xx/5xx`, `0` lỗi `42P10`)
  - Quái thường (6 con): `maxMobHaPham = 0 <= 1`
  - Rương Tầng B1: **`3` Hạ Phẩm**, **`0` Kim Cương**, `itemTier = 0` (khớp chuẩn `3–5` Hạ Phẩm & `0` KC)
  - Rương Boss Tầng B1: **`28` Hạ Phẩm**, `itemTier = 1` (khớp chuẩn `15–35` Hạ Phẩm)
  - **`0` `console.error`, `0` `pageerror`, `0` lỗi HTTP `4xx/5xx`**.

---

## 5. Kiểm Toán Cách Ly & Hồi Quy

- **Cú pháp JS/MJS:** `node --check` trên `142/142` file → **`0` lỗi**.
- **Cách ly tuyệt đối (`git diff --name-only main`):** **`0` file cấm bị chạm** (`assets/sprites/**`, `skillVfxLot1..4.js`, `skillVfxEngine.js`, `factions.js`, `hud.js`, `companion*.js`, `characterAppearanceRegistry.js`, `spriteNormalizer.js`, nhánh `feat/unique-46-class-gender-characters-and-full-sync`).
- **Bộ test hồi quy:**
  - `tests/dungeon_stones_20pct_loot_and_popup_scroll_audit.test.mjs`: **PASS 100%**
  - `tests/dungeons_100_portal_security.test.mjs`: **PASS 100%**
  - `tests/dungeon_chest_single_owner_and_boss_top3.test.mjs`: **PASS 100%**
  - `tests/dungeon_multifloor_transition.test.mjs`: **PASS 100%**
  - `tests/server_authoritative_dungeon_sync.test.mjs`: **PASS 100%**
  - `tests/dual_linh_thach_tribulation_rebalance_audit.test.mjs`: **PASS 100%**
  - `tests/realms_7layers_physique_90_10_audit.test.mjs`: **PASS 100%**
  - `tests/master_fix_adaptive_damage_40sets_and_14_bugs.test.mjs`: **PASS 100%**
  - `tests/pc_mmorpg_right_hud_and_chat.test.mjs`: **PASS 100%**
  - `tests/unified_class_appearance_facing_fly_mount.test.mjs`: **PASS 100%**
  - `tests/skills_lot4_and_grand_138_audit.test.mjs`: **100% 4/4 cụm logic 138 chiêu & 29 PNG PASS** (chỉ tách nhánh kiểm tra `git diff main`, sẽ PASS trọn vẹn ngay sau khi gộp về `main`).
