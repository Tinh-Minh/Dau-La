# Báo Cáo Tổng Đại Tu `v2.14.6` — Sửa Tận Gốc 14 Lỗi Thực Tế + Sát Thương Thích Ứng, Crit 2 Hệ, Vũ Khí Phép & 40 Bộ Trang Bị Mix-And-Match

- **Phiên bản:** `2.14.6` (`dtdl-shell-v59` / `dtdl-runtime-v22`)
- **Nhánh phát triển:** `feat/master-fix-14-bugs-adaptive-damage-and-40-equip-sets` → gộp `--no-ff` vào `main`
- **Phạm vi bảo vệ giữ nguyên 100%:** Bảng Thanh Máu / Nhân Vật góc trên trái (`0` dòng chỉnh sửa), nhánh `feat/unique-46-class-gender-characters-and-full-sync`, `companion*.js`, `skillVfxEngine.js`, phím `7/Q`.

---

## 1. Xác Nhận Pháp Y & Sửa Tận Gốc Đủ 14 Lỗi Thực Tế

| # | Lỗi Thực Tế | Nguyên Nhân Gốc (`file:line`) | Giải Pháp Đã Áp Dụng & Trạng Thái |
|---|---|---|---|
| 1 | `Chủ Lôi Đài Thiên Thành` spawn ngoài vòng đỏ, đánh `0` ST, không thanh HP | `js/entities/enemy.js:88-90` (`enforceCityMonsterBarrier` đẩy `arenaOpponent` ra khỏi tường Thiên Thành ngay tick 1); `arena.js:77,87` spawn `±75`; `renderer.js:1926` thiếu `e.arenaOpponent` | Miễn trừ `if (e.arenaOpponent) return false;`, spawn chuẩn `±0.42r` trong vòng đỏ, bật HP bar Boss & gắn đầy đủ chỉ số phòng thủ/HP -> **PASS** |
| 2 | Thoát khỏi vòng đỏ & đạn Boss bay xuyên tường ra ngoài thành | `arena.js:220`, `game.js:2405` chưa kẹp biên `r-18` và chưa hủy đạn khi vượt `ARENA_STAGE.r - 10`; thiếu nút Đầu Hàng | Kẹp cả 2 bên trong `dist <= r - 18`, hủy mọi đạn chạm viền vòng đỏ, thêm nút `🏳️ Đầu Hàng / Rời Lôi Đài` -> **PASS** |
| 3 | Báo nhầm `"Vào khu an toàn (Đã tự động lưu)."` khi đang tỉ thí | `game.js:2209-2211` không kiểm tra `G.arena?.mode === 'duel'` | Tắt thông báo khu an toàn suốt trận tỉ thí -> **PASS** |
| 4 | Banner `⚔️ ĐANG TỈ THÍ` mờ khó đọc | `arena.js:368-378` vẽ chữ trần không có nền pill | Vẽ nền pill tối `rgba(16,12,10,0.88)` viền vàng đỏ, độ tương phản WCAG `> 10:1` -> **PASS** |
| 5 | `undefined` trong `Lịch Sử Thắng Thua` | `supabaseCloud.js:650-676` lệch tên trường `fighterA/B` vs `player/opponent/match` | Chuẩn hóa đồng bộ qua `normalizeArenaHistoryEntry()` ở cả ghi & đọc -> **PASS (`0` `undefined`)** |
| 6 | 4 bot giả trùng `HP: 332 · Công: 25` trong `Bảng Cao Thủ` | `supabaseCloud.js:615-635` trả bản ghi lỗi chưa lọc; `NPC_ARENA_MASTERS` thiếu nhãn `(NPC Cao Thủ)` | Thêm `isClonedPlaceholderBot()` lọc bot `332/25`, ưu tiên người chơi thật Supabase trước, gắn nhãn rõ `(NPC Cao Thủ)` phân tầng -> **PASS** |
| 7 | Lệch `400 Linh Thạch` (`4.718` vs `4.318`) giữa các popup & HUD | `smartSaveManager.js:551` ghi đè `G.P.gold = srvGold` khi conflict; thiếu 1 nguồn tiền đồng bộ | Tạo `js/systems/currencyStore.js` (`getCanonicalCurrencies` + `currency:changed`), gỡ rollback gold trong `smartSaveManager.js`, nối đồng bộ toàn bộ `uiManager`, `personalHubShell`, `forging`, `openWorldSect`, `story`, `arena`, `inventoryUI`, `tradeUI`, `profileUI` -> **PASS (`0` lệch)** |
| 8 | Phép cộng `Nội năng` sai `74` (`2810 + 1720 + 108 = 4564`) | `player.js:394` trả `total: P.mmp` rời công thức cộng phân rã | Hợp nhất 1 hàm `computeCanonicalPlayerStats()` đảm bảo `base + fromRealmAndStats + fromEquipAndSet === total` cho 100% chỉ số (23/23 phái) -> **PASS (`0` sai lệch)** |
| 9 | Thiếu `SM Ma Pháp` ở Màn Tạo Nhân Vật & vũ khí phép cộng nhầm `SM Vật Lý` | `game.js:1359` chỉ vẽ 4 thanh tổng; `items.js:126-143` cộng `physicalPower` vào Trượng/Phiến | Bổ sung `SM Vật Lý` & `SM Ma Pháp` trên 23/23 phái; chuyển 100% Vũ Khí Phép sang `magicPower + spi` (`0` `physicalPower`), kèm `migrateWeaponMagicStats()` di cư save cũ -> **PASS** |
| 10 | `Kho Đồ / Bối Bao` hiển thị ảnh kiếm khách áo xanh cũ | `characterAppearanceRegistry.js:154` ưu tiên `P.factionId` cũ trước `G.sp.id`; `personalHubShell.js:156` tái sử dụng `prevPortrait` không kiểm tra `data-appearance-key` | Khóa ưu tiên `G.sp.id` và kiểm tra `data-appearance-key` khớp tuyệt đối -> **PASS** |
| 11 | Attack Frame 3 bị bóp lùn & dính rác biên đỏ-hồng sau lưng | `spriteNormalizer.js:469` scale riêng từng khung theo `visibleHeight`; `stripEdgeDebris` bỏ sót mảng rác biên `2%–14%` | Khóa `uniformBodyScale = 1.0` theo Frame 0 cho cả 4 khung `[0,1,2,3]` trên 23/23 phái; nâng cấp 8-connected `stripEdgeDebris` chỉ xóa mảnh `< 14%` chạm mép cắt (`x <= 2` / `x >= cw - 3`), giữ nguyên 100% pháp bảo nổi gần thân -> **PASS** |
| 12 | Khinh Công chớp tư thế + 3 chấm xám thô; Cưỡi Rồng bóng vòng rỗng | `hero8DirRenderer.js:270` dùng Frame 1; `khinhCong.js:173` xả hạt `k:'p'`; `unifiedCharacterRenderer.js:244` vẽ vòng rỗng dưới Rồng | Khóa Frame 0 khi bay Khinh Công, nâng `0 -> 32px` trong `180ms`, vân khí 2 lớp gradient cong mềm; bóng Rồng `radialGradient` đặc mềm + `mountedTuck` 11% -> **PASS** |
| 13 | PC Chat nổi chưa mở mặc định; hàng nút dưới Minimap tràn ngang | `css/pc-mmorpg-hud.css:93` thiếu `max-width: 248px`; thiếu key state mới tách biệt localStorage cũ | Khóa key `pc_hud_state_v2` mở sẵn Chat nổi (`350×188px`) + Dock phải (`248px`) + Activity Bar `<= 248px` gọn 2 hàng -> **PASS** |
| 14 | Mobile `Cài Đặt` vỡ layout & sót `"Nhấn ESC hoặc X để đóng"` | `css/mobile-popups.css:817` (`repeat(3, 1fr)`) xung đột 4 card; `uiManager.js:347` đặt footer ESC mặc định | Chuẩn hóa lưới 2×2 Mobile `Cài Đặt` (`height: 30px`, `<= 40px`), xóa sạch footer ESC thừa trên toàn bộ popup -> **PASS** |

---

## 2. Kiến Trúc Sát Thương Thích Ứng 1 Hệ, Crit 2 Hệ & Hút HP/MP

- **`resolveAdaptiveDamageChannel(attacker)`** (`js/entities/player.js`):
  - Nếu `magicPower > physicalPower` → **100% `'magic'`** (giảm theo `Kháng Phép` & `magicPen`, số bay tím lam `#a78bfa` / Crit tím hồng `✨<dmg>!` `#f472b6`).
  - Nếu `physicalPower >= magicPower` (bằng nhau ưu tiên Vật Lý) → **100% `'physical'`** (giảm theo `Giáp` & `armorPen`, số bay cam `#ffb74d` / Crit vàng cam đậm `💥<dmg>!` `#ff6d00`).
  - Áp dụng đồng nhất 100% cho Đánh Thường, toàn bộ Kỹ Năng (`combat.js`, `skillMechanicsEngine.js`), Phó Bản (`rpc_dungeon_apply_action`), Boss Thế Giới và Lôi Đài.
- **Crit & Hút HP/MP trên cả 2 hệ:** `rollPlayerCrit()` và `applyDamageLeech()` (`lifeSteal <= 45%`, `manaSteal <= 35%`) chạy chung cho mọi đòn gây sát thương thật `> 0` ở cả Vật Lý lẫn Ma Pháp.

---

## 3. Danh Mục 40 Bộ Trang Bị Tiên Hiệp Mới & Quy Tắc Mix-And-Match (`js/data/equipmentSets40.js`)

**Quy tắc phối đồ tự do (Mix-and-Match):**
- Mặc **2 món** bất kỳ cùng 1 bộ → kích hoạt ngay hiệu ứng **(2/2)**.
- Mặc **4 món** cùng 1 bộ → kích hoạt thêm hiệu ứng **(4/4)**.
- **Cộng dồn nhiều bộ song song:** Có thể phối tự do `2 + 2 + 2` (3 bộ cùng sáng), `4 + 2`, hoặc 6 món lẻ từ 6 bộ khác nhau theo hướng build cá nhân.

| Nhóm Build (10 Trường Phái) | 4 Bộ Trang Bị (B1 → B5, Lv.10 → Lv.120) | Chỉ Số Đặc Trưng |
|---|---|---|
| **1. Huyết Sát (Hút HP Vật Lý)** | `SET_01` Huyết Lang Sát · `SET_02` Sát Huyết Ma Đao · `SET_03` Huyết Hải Tu La · `SET_04` Thái Cổ Huyết Đế | `SM Vật Lý`, `Hút HP (+4%→+12%)`, `Sinh Lực`, `Tốc Đánh` |
| **2. Pháp Tuyền (Hút MP & Ma Pháp)** | `SET_05` Thanh Tuyền Linh · `SET_06` Linh Hải Pháp Lưu · `SET_07` Thái Hư Linh Tuyền · `SET_08` Hồng Mông Pháp Nguyên | `SM Ma Pháp`, `Hút MP (+3%→+10%)`, `Nội Năng`, `Giảm Hồi Chiêu` |
| **3. Huyết Pháp (Hút HP Phép & Hồi Phục)** | `SET_09` Huyết Liên Pháp Y · `SET_10` Phệ Hồn Huyết Pháp · `SET_11` U Minh Huyết Chú · `SET_12` Cửu U Huyết Thánh | `SM Ma Pháp`, `Hút HP (+4%→+10%)`, `Hồi HP/s`, `Kháng Phép` |
| **4. Kim Cương (Thuần Giáp & Phản Đòn)** | `SET_13` Huyền Thiết Hộ Thân · `SET_14` Kim Cương Bất Hoại · `SET_15` Bàn Cổ Chiến Giáp · `SET_16` Thiên Cương Thần Khải | `Giáp Vật Lý`, `Sinh Lực`, `Phản ST`, `Giảm ST Nhận` |
| **5. Huyền Vũ (Kháng Phép & Hộ Thể Khiên)** | `SET_17` Băng Tâm Hộ Pháp · `SET_18` Huyền Vũ Trấn Pháp · `SET_19` Cửu Thiên Pháp Thuẫn · `SET_20` Thái Âm Bất Diệt | `Kháng Phép`, `Khiên Cương Khí`, `Sinh Lực`, `Giáp` |
| **6. Thần Sát (Crit Vật Lý & Xuyên Giáp)** | `SET_21` Liệt Phong Trảm Ảnh · `SET_22` Phá Quân Thần Sát · `SET_23` Tru Tiên Kiếm Ý · `SET_24` Vô Thượng Sát Thần | `SM Vật Lý`, `Crit (+6%→+18%)`, `ST Crit (+20%→+55%)`, `Xuyên Giáp` |
| **7. Thiên Lôi (Crit Ma Pháp & Xuyên Kháng)** | `SET_25` Tử Điện Pháp Ấn · `SET_26` Cửu Tiêu Lôi Phạt · `SET_27` Thiên Kiếp Thần Lôi · `SET_28` Hỗn Nguyên Lôi Đế | `SM Ma Pháp`, `Crit (+6%→+18%)`, `ST Crit (+20%→+55%)`, `Xuyên Kháng` |
| **8. Du Long (Tốc Đánh, Thân Pháp & Né)** | `SET_29` Khinh Phong Vũ Y · `SET_30` Du Long Thân Ảnh · `SET_31` Lăng Ba Tiên Bộ · `SET_32` Tiêu Dao Cửu Thiên | `Tốc Đánh`, `Tốc Chạy`, `Né Tránh`, `SM VL / SM MP` |
| **9. Trường Sinh (Siêu Máu, Nội Năng & CDR)** | `SET_33` Thanh Mộc Trường Sinh · `SET_34` Trường Sinh Đạo Quả · `SET_35` Vạn Cổ Bất Lão · `SET_36` Hồng Mông Tạo Hóa | `Sinh Lực lớn`, `Nội Năng lớn`, `Hồi HP/MP`, `Giảm Hồi Chiêu` |
| **10. Hỗn Độn (Chiến Pháp Đa Dụng)** | `SET_37` Song Hút Huyền Ma · `SET_38` Vạn Pháp Quy Tông · `SET_39` Chiến Thần Phá Giới · `SET_40` Thiên Đạo Pháp Thân | `Hút HP+MP`, `Giáp+Kháng+Crit`, `VL+Giáp+Hút HP`, `MP+Máu+Hút MP` |

---

## 4. Kết Quả Kiểm Chứng Tự Động & Chrome CDP (Đủ 7 Ảnh)

- **`node --check`:** `135/135` file `js/**/*.js`, `scripts/**/*.mjs`, `sw.js` — **`0` lỗi cú pháp**.
- **`tests/master_fix_adaptive_damage_40sets_and_14_bugs.test.mjs`:** **13/13 PASS**.
- **`tests/browser_master_fix_7_screenshots.test.mjs`:** **PASS 100%** với `0` `console.error`, `0` `pageerror`, `0` lỗi HTTP `403/404/500`, đã mở soi trực tiếp đủ **7 ảnh thực tế**:
  1. `shot1_char_creator.png` — Màn Tạo Nhân Vật hiện đủ `SM Vật Lý` & `SM Ma Pháp`.
  2. `shot2_pc_1280_hud_chat_rightdock.png` — PC `1280×720` vừa vào game, Bảng máu góc trên trái nguyên vẹn, Chat nổi & Cụm Phải mở sẵn mặc định (`<= 248px`, `0px` chồng lấn).
  3. `shot3_bag_mixmatch_40sets.png` — Bối Bao phối đồng thời 3 bộ Mix-and-Match, đúng tạo hình class `Cửu Tiêu Lôi Điện`, vũ khí phép hiện `SM Ma Pháp` + tooltip sáng `(2/2)`.
  4. `shot4_profile_stats_exact_mp.png` — Hồ Sơ & Thuộc Tính: `Nội Năng 2642 + 1720 + 0 = 4362` (`0` sai lệch), hiện đủ `Hệ ST Chủ Đạo`, `Tỉ Lệ Crit`, `ST Crit`, `Hút HP`, `Hút MP`.
  5. `shot5_arena_duel_live.png` — Lôi Đài Tỉ Thí đánh `Chủ Lôi Đài Thiên Thành (NPC Cao Thủ)` trong vòng đỏ, Boss tụt máu thật + nhảy số Crit Ma Pháp `✨75!`, banner pill rõ chữ & nút Đầu Hàng.
  6. `shot6_attack_khinhcong_dragon_composite.png` — Cận cảnh Attack Frame 3 (khớp tỉ lệ 23/23 phái, `0` bóp lùn, `0` rác biên), Khinh Công vân khí mềm & Cưỡi `Thái Cổ Kim Long` bóng elip `radialGradient` mềm.
  7. `shot7_mobile_settings_800x360.png` — Mobile `800×360` Popup `Cài Đặt` lưới 2×2 cân đối, nút cao `30px` (`<= 46px`), `0` khoảng trống rỗng.
- **Hồi quy trọng yếu:** `pc_mmorpg_right_hud_and_chat.test.mjs` (**PASS 100%**), `unified_class_appearance_facing_fly_mount.test.mjs` (**PASS 100%**), `combat_nan_state_and_disciple.test.mjs`, `dual_power_and_skeleton_summon.test.mjs`, `moba_diverse_23_classes.test.mjs`, `mobile_popups_audit.test.mjs`, `multi_slot_isolation_and_no_class_overwrite.test.mjs`, `nro_online_autosave.test.mjs`, `ota_shell_security.test.mjs`, `persistent_sect_dual_gates_flag.test.mjs`, `player_interaction_privacy_and_actions.test.mjs` — **PASS 100%**.

