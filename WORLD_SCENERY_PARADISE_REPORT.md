# Báo Cáo Đại Tu Mỹ Thuật Tiên Cảnh Toàn Thế Giới (`v2.17.0` / `dtdl-shell-v79`)

> **Nhánh thực hiện:** `feat/world-scenery-paradise-art-pass` (gộp về `main` bằng `--no-ff`)
> **Art Bible chuẩn hóa:** [`WORLD_ART_BIBLE.md`](WORLD_ART_BIBLE.md)
> **Kiểm định trực quan:** 7/7 ảnh Chrome CDP BEFORE & AFTER (PC `1280×720` + Mobile `844×390`), `0` console error, `0` page error, `0` HTTP error (`avgFrameMs = 16.05 ms`, `62.3 FPS`).

---

## 1. Danh sách trọn bộ 36 tài nguyên phong cảnh vẽ tay (`assets/sprites/environment/`)

Toàn bộ 36 tệp được sinh đồng bộ phong cách **Tiên Hiệp Thủy Mặc × Studio Ghibli** (góc nhìn 3/4 từ trên cao `~38°`, ánh sáng ấm Tây Bắc → Đông Nam), tách nền kiểm định pixel tự động bằng [`scripts/extract_environment_art_pass.py`](scripts/extract_environment_art_pass.py) (`BAD_CORNERS = 0`, 32/32 sprite vật thể có **4/4 góc `alpha === 0`**, 4/4 nền đất liền mạch `256×256`, đăng ký đủ 36/36 key `env_*` trong `js/core/assetLoader.js`, `0` tệp thừa):

| Nhóm | Số lượng | Danh sách tệp PNG (`assets/sprites/environment/...`) |
| --- | :---: | --- |
| **Cây Cổ Thụ, Hoa & Thảm Cỏ (`foliage/`)** | 14 | `env_tree_ancient_pine.png`, `env_tree_weeping_willow.png`, `env_tree_bamboo_grove.png`, `env_tree_spirit_luminous.png`, `env_tree_peach_blossom.png`, `env_tree_ginkgo_gold.png`, `env_tree_maple_crimson.png`, `env_wisteria_trellis.png`, `env_bush_ferns.png`, `env_reeds_tall.png`, `env_lotus_cluster.png`, `env_wildflower_patch.png`, `env_petal_carpet_pink.png`, `env_moss_mushrooms.png` |
| **Đá, Nước & Cầu (`terrain_water/`)** | 6 | `env_rock_taihu_moss.png`, `env_rock_coastal_coral.png`, `env_sea_islet_rock.png`, `env_meditation_flat_stone.png`, `env_bridge_stone_arch.png`, `env_waterfall_mist_rock.png` |
| **Kiến Trúc & Bến Thuyền (`architecture/`)** | 3 | `env_octagonal_pavilion.png`, `env_silk_market_canopy.png`, `env_wooden_pier_boat.png` |
| **Đạo Cụ Kể Chuyện (`props/`)** | 9 | `env_bronze_incense_burner.png`, `env_stone_lantern_warm.png`, `env_tea_table_stone.png`, `env_ancient_sword_stone.png`, `env_guardian_lion_statue.png`, `env_prayer_banners.png`, `env_dungeon_ruin_pillar.png`, `env_spirit_crystal_glow.png`, `env_coastal_shells_fire.png` |
| **Nền Đất Liền Mạch (`ground/`)** | 4 | `env_ground_meadow_rich.png`, `env_ground_city_flagstone.png`, `env_ground_beach_sand.png`, `env_ground_dungeon_rune.png` |

---

## 2. Tóm tắt kiến trúc & bố cục nghệ thuật theo từng vùng bản đồ

- **Thiên Thành (`js/world/worldSceneryLayouts.js`):** Thiết kế thủ công quảng trường trung tâm theo **Đường Dẫn Thị Giác (Leading Lines)** bằng dãy đèn đá lồng đèn ấm áp, cặp Kỳ Lân/Sư Tử Đá, cờ phướn môn phái, **Đỉnh Đồng Hóa Hương** tỏa khói trầm, góc trà đá – Đình Bát Giác – Giàn Tử Đằng, sạp lụa chợ cổ, cùng cụm cây chủ đạo Đào Hồng, Ngân Hạnh Vàng, Liễu Rủ & Phong Đỏ ôm viền thành. Giữ trống 100% khu vực spawn `(460, 460)`, toàn bộ NPC, Truyền Tống Trận `(560, 560)` và Lôi Đài `(780, 740)`.
- **Thảo Nguyên & 9 Đại Lục còn lại (`10.098` vật thể + `6.006` thảm hoa/lá):** Áp dụng quy tắc **Cụm 3 Tầng (`Hero + Support + Clutter`)** dọc hai bên bờ sông và tuyến đường uốn lượn cho cả 10 Đại Lục theo bảng màu sinh quyển riêng biệt (Đào/Liễu/Trúc ở Thảo Nguyên & Hoa Hải; Thông Cổ/Tuyết Bạch ở Băng Nguyên; Nham Thạch/Tinh Thể ở Dung Nham & Vực Thẳm...), xen kẽ điểm kể chuyện (kiếm cổ cắm đá, phiến đá tọa thiền, đình nghỉ chân, đèn lồng ven đường) nhưng luôn chừa rộng bãi quái và hành lang di chuyển.
- **Bờ Biển 4 Lớp Sống Động:**
  1. Dải cỏ/thông nội địa & đồi đá rêu hướng biển (`env_tree_ancient_pine`, `env_wildflower_patch`, `env_rock_taihu_moss`).
  2. Bãi cát vàng với cầu gỗ + thuyền mộc (`env_wooden_pier_boat`), đống lửa trại & vỏ ốc (`env_coastal_shells_fire`).
  3. Rạn san hô bọt sóng vùng nước nông (`env_rock_coastal_coral`) kết hợp **4 dải sóng bọt động & ánh lấp lánh mặt biển** theo thời gian thực.
  4. Đảo đá thông nghiêng ngoài khơi (`env_sea_islet_rock`).
- **Gia Viên & Sơn Môn (`js/render/privateMaps.js`):** Nâng cấp toàn bộ gạch lát & thảm cỏ chống lặp trên offscreen chunk; điểm xuyết Giàn Tử Đằng, Đình Bát Giác, Bàn Trà Đá, Hồ Sen Cá Koi, Hoa Dại, Đèn Đá và Cờ Phướn; **thay thế hoàn toàn khối hình chữ nhật nâu thô cũ của Luyện Võ Trường Sơn Môn** bằng vòng đá Bát Quái khắc chìm hòa quyện liền mạch với sân đá.
- **100 Bí Cảnh (`renderDungeonParadiseArtOverlay` trong `js/render/worldParadiseArtPass.js`):** Khắc họa nền cổ ấn phù văn và đóng khung chu vi phòng Boss bằng Trụ Đá Đổ Nát (`env_dungeon_ruin_pillar`), Tinh Thể Linh Thạch Phát Sáng (`env_spirit_crystal_glow`), Đá Rêu Cổ và Cổ Kiếm Cắm Đá — thực hiện **0 sửa đổi** vào `js/systems/dungeonEngine.js` và `js/systems/serverDungeonSync.js`, bảo toàn 100% khoảng trống Cổng và Rương Boss.

---

## 3. Chủ động bổ sung để hoàn thiện

Ngoài 36 sprite vẽ tay và bố cục cảnh quan chính, hệ thống đã chủ động bổ sung thêm các lớp chiều sâu sống động trong [`js/render/worldParadiseArtPass.js`](js/render/worldParadiseArtPass.js):

1. **Đổ bóng tiếp xúc môi trường hướng Đông Nam (`Layer 4`):** Bóng elip mềm màu lam-ngọc trong suốt đặt ngay gốc mọi tán cây, đình chùa, tượng đá và trụ cổ thay cho cảm giác dán hình phẳng.
2. **Bóng mây đại dương trôi chậm (`Layer 2`):** Các mảng bóng mây cỡ lớn lướt chầm chậm trên mặt đất và bờ biển, tạo nhịp thở không gian ngoài trời tự nhiên như phim Ghibli.
3. **Tự động làm mờ tán cây (`Canopy Auto-Fade`, `alpha = 0.62`):** Khi nhân vật bước ra phía sau tán cổ thụ lớn, tán cây tự động mờ dịu giúp không bao giờ bị khuất nhân vật hay mất tầm nhìn khi chiến đấu.
4. **Dấu chân trên cỏ & gợn sóng khi bước qua bờ nước (`Layer 3`):** Hệ thống pool dấu chân / vòng gợn sóng nước siêu nhẹ phản hồi trực tiếp từng bước di chuyển của nhân vật.
5. **Khói trầm bốc nhẹ từ Đỉnh Đồng & ánh sáng ấm theo ngữ cảnh (`Layer 6`):** Luồng khói trầm mảnh xoắn nhẹ bay lên tại quảng trường Thiên Thành cùng quầng sáng vàng ấm từ đèn đá, lửa trại và tinh thể linh thạch (không dùng `shadowBlur` gây lag).
6. **Hệ hạt sinh quyển tối ưu theo vùng & Mobile (`Layer 7`):** Cánh đào rơi, lá ngân hạnh vàng, đom đóm linh khí, tia nắng loang và bóng chim trời bay cao, tự động giảm mật độ `0.58×` trên Mobile để giữ vững `~60 FPS`.
7. **Nâng cấp Luyện Võ Trường Sơn Môn thành vòng Bát Quái đá khắc chìm:** Loại bỏ mảng chữ nhật nâu lệch tông trước đây, thống nhất hoàn toàn với thẩm mỹ kiến trúc Tiên Hiệp.

---

## 4. Kết quả tự kiểm định BEFORE / AFTER & Hiệu năng

| Khu vực kiểm tra (`Chrome CDP`) | Trạng thái BEFORE | Trạng thái AFTER (`v2.17.0`) | Độ rõ chiến đấu / HUD |
| --- | --- | --- | --- |
| **1. Thiên Thành (`1280×720`)** | Quảng trường phẳng, ít điểm nhấn, lặp ô đá | Đỉnh đồng tỏa khói, Kỳ Lân, cờ phướn, Đào/Ngân Hạnh/Liễu, sạp lụa, ánh đèn ấm | Đọc nhân vật, NPC, Lôi Đài, HUD & Chat rõ 100% |
| **2. Thảo Nguyên (`1280×720`)** | Đồng cỏ đơn điệu, ven sông trống | Cỏ đa tầng chống lặp, lau sậy hai bờ sông, bàn trà + đèn đá ven đường, cụm thông & hoa dại | Hành lang đánh quái thoáng rộng 100% |
| **3. Bờ Biển (`1280×720`)** | Bờ cát phẳng, mặt biển tĩnh | Cầu tàu thuyền mộc, thông cổ ven biển, đống lửa vỏ ốc, 4 lớp sóng bọt + lấp lánh | Không che khuất nhân vật/bản đồ |
| **4. Gia Viên (`1280×720`)** | Sân phẳng đơn giản | Sân đá chống lặp, Giàn Tử Đằng, Bàn Trà Đá, Hồ Sen Cá Koi, Đèn Lồng & Hoa Dại | Giữ nguyên 100% điểm tương tác Gia Viên |
| **5. Sơn Môn (`1280×720`)** | Sân tập hình chữ nhật nâu thô | Vòng Bát Quái khắc chìm, Đình Bát Giác, Giàn Tử Đằng, cờ phướn, cầu đá + Đào/Ngân Hạnh | Giữ nguyên 100% logic Sơn Môn 24/24 |
| **6. Phòng Boss Bí Cảnh (`1280×720`)** | Sàn tối ít điểm nhấn kiến trúc | Nền cổ ấn, Tinh Thể Phát Sáng, Trụ Đổ Nát, Cổ Kiếm Cắm Đá ôm viền phòng | `0` sửa đổi `dungeonEngine.js`; tách xa Cổng & Rương |
| **7. Mobile ngang (`844×390`)** | Cũ | Sắc nét, mật độ hạt tự giảm `0.58×`, HUD MOBA & Joystick giữ nguyên 100% | `0` tràn chữ, `0` che nút |

### Kết quả kiểm thử tự động (`[Đã xác minh]`)
- **Chụp ảnh Chrome CDP thực tế (`scripts/capture_world_art_shots.mjs --after`):** `consoleErrors: 0`, `pageErrors: 0`, `httpErrors: 0`, `avgFrameMs: 16.05 ms` (`62.3 FPS`).
- **Kiểm tra cú pháp (`node --check` toàn bộ `js/`, `sw.js`, `scripts/`, `tests/`):** `SYNTAX_FAIL_COUNT = 0`.
- **`tests/world_scenery_art_pass_audit.test.mjs`:** **PASS** (`36 PNGs`, `0 orphans`, `10.098 world props`, `6.006 decals`, `0 NPC/spawn/portal/chest collisions`).
- **Kiểm thử hồi quy trọng tâm:** **PASS** toàn bộ `world_craft_dioramas`, `map_sea_anim.overnight`, `terraced_sect_water_roads`, `ota_shell_security`, `unique_46_characters_audit` (`138/138 PNGs`), `skills_lot4_and_grand_138_audit` (`138/138 skills`), và `personal_hub_nav_forge_alchemy` (`0` lỗi).
- **Khóa cách ly (`git diff --name-only main`):** `0` thay đổi tại toàn bộ tệp bị khóa (`assets/sprites/characters/**`, `assets/sprites/vfx/**`, `assets/sprites/items/sets/**`, `skillVfxLot1..4.js`, `factions.js`, `serverDungeonSync.js`, `dungeonEngine.js`, `database/**`, `hud.js`, `companion*.js`).

