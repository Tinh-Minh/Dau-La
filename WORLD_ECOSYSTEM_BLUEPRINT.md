# WORLD ECOSYSTEM BLUEPRINT — ĐẤU TU ĐẠI LỤC (`dau-tu-dai-luc`)

> **Tài liệu kỹ thuật & quy hoạch mỹ thuật gửi Họa Sĩ Môi Trường (External Environment Art Brief)**
> **Nguồn dữ liệu:** Trích xuất 100% từ mã nguồn thực tế trong kho mã (`js/config/constants.js`, `js/config/worldData.js`, `js/config/hiddenQuests.js`, `js/render/privateMaps.js`, `js/render/renderer.js`, `js/render/hero8DirRenderer.js`, `js/render/unifiedCharacterRenderer.js`, `js/systems/celestialRealm.js`, `js/systems/homestead.js`, `js/systems/sectSystem.js`, `js/systems/arena.js`, `js/data/dungeons100.js`, `js/systems/dungeonEngine.js`, `assets/sprites/`).

---

## PHẦN 0: QUY CHUẨN KỸ THUẬT CHUNG & KHÓA TỶ LỆ NHÂN VẬT

### 0.1. Chuẩn Tỷ Lệ, Góc Nhìn & Ánh Sáng (Bắt buộc đồng nhất 100% mọi bản đồ)
| Thông số | Giá trị thực tế trong code | Ghi chú cho Họa sĩ |
| --- | --- | --- |
| **Chiều cao sprite nhân vật chuẩn** | **`70 px`** (`drawSize = Math.round(70 * worldScale)` tại `js/render/hero8DirRenderer.js:219`; legacy `68 px`; thú cưỡi `drawH ≈ 74 px` tại `unifiedCharacterRenderer.js:303`) | Khóa mọi tỷ lệ kiến trúc & cây cối theo chuẩn **1 Nhân Vật = `70 px`** (VD: cửa nhà/cổng `90–120 px`, lồng đèn đá `64–78 px`, bàn trà đá `52–60 px`, cây cổ thụ `170–240 px`, đình bát giác `210–250 px`, Đại Điện `260–340 px`). |
| **Điểm neo chân nhân vật** | `HERO_FOOT_ANCHOR_Y = 152 / 160` (`95%` chiều cao khung) | Mọi prop/cây/kiến trúc Y-Sort đặt gốc tiếp đất ở cạnh đáy (`bottom-center`, trừ khoảng thở `4–6 px` cho bóng chân). |
| **Góc nhìn Camera** | Top-down 3/4 Tiên Hiệp (`~38°` so với mặt đất) | Thấy rõ mặt mái + 1 phần mặt tiền kiến trúc, không vẽ chính diện 2D ngang cũng không vẽ thẳng đứng 90° từ trên đỉnh. |
| **Hướng ánh sáng & bóng** | Nắng ấm chiếu từ **Tây Bắc → Đông Nam** | Bóng đổ mềm về phía dưới-phải; không vẽ bóng đen đặc dính cứng trên sprite rời (engine đã có lớp `Layer 4` đổ bóng mềm riêng). |
| **Kích thước ô Chunk Engine** | Chunk cắt nền đề xuất **`256×256 px`** (engine hiện cache `CHUNK_SIZE = 512 px` tại `renderer.js:76` & `privateMaps.js:107`, tương thích trực tiếp ghép lưới `2×2` ô `256×256`). | Nền `CHUNKED_MAP` xuất 1 ảnh nguyên khổ hoặc đã chia sẵn lưới bội số `256 px`, **full-bleed, KHÔNG nền tách màu**. |
| **Quy tắc màu nền tách (Chroma Key)** | **`#FF00FF` (Magenta thuần)** hoặc **`#00FF00` (Xanh lá thuần)** | **Luật chống lem viền bắt buộc:** Vật thể có **tông xanh lá / ngọc / lam / đá rêu / nước / băng / vàng / nâu** → dùng nền **`#FF00FF`**. Vật thể có **tông hồng / đỏ / tím / hoa đào / giàn tử đằng / huyết ma / ma tinh tím / lôi tím** → dùng nền **`#00FF00`**. Cấm dùng đổ bóng mờ (drop shadow) lan ra nền chroma key. |

### 0.2. Kho Tài Nguyên Môi Trường Hiện Có Trong `assets/sprites/` (`205` tệp PNG)
1. **Bộ môi trường vẽ tay mới — `assets/sprites/environment/` (`36` tệp):**
   - `foliage/` (`14`): `env_tree_ancient_pine`, `env_tree_weeping_willow`, `env_tree_bamboo_grove`, `env_tree_spirit_luminous`, `env_tree_peach_blossom`, `env_tree_ginkgo_gold`, `env_tree_maple_crimson`, `env_wisteria_trellis`, `env_bush_ferns`, `env_reeds_tall`, `env_lotus_cluster`, `env_wildflower_patch`, `env_petal_carpet_pink`, `env_moss_mushrooms`.
   - `terrain_water/` (`6`): `env_rock_taihu_moss`, `env_rock_coastal_coral`, `env_sea_islet_rock`, `env_meditation_flat_stone`, `env_bridge_stone_arch`, `env_waterfall_mist_rock`.
   - `architecture/` (`3`): `env_octagonal_pavilion`, `env_silk_market_canopy`, `env_wooden_pier_boat`.
   - `props/` (`9`): `env_bronze_incense_burner`, `env_stone_lantern_warm`, `env_tea_table_stone`, `env_ancient_sword_stone`, `env_guardian_lion_statue`, `env_prayer_banners`, `env_dungeon_ruin_pillar`, `env_spirit_crystal_glow`, `env_coastal_shells_fire`.
   - `ground/` (`4`, `256×256` liền mạch): `env_ground_meadow_rich`, `env_ground_city_flagstone`, `env_ground_beach_sand`, `env_ground_dungeon_rune`.
2. **Bộ kiến trúc / địa hình / đạo cụ gốc tại `assets/sprites/` (`169` tệp):**
   - **Tiles nền (`13`):** `tile_grass_1`, `tile_grass_2`, `tile_city_stone`, `tile_road_cobble`, `tile_forest`, `tile_water_cave`, `tile_lightning`, `tile_immortal`, `tile_desert`, `tile_demon`, `tile_abyss`, `tile_snow`, `tile_divine`.
   - **Kiến trúc thị trấn & làng (`20`):** `bldg_palace`, `bldg_library`, `bldg_shop`, `bldg_auction`, `bldg_forge`, `bldg_alchemy`, `bldg_inn`, `bldg_tavern`, `bldg_teahouse`, `bldg_bell_tower`, `bldg_pavilion`, `bldg_market_gate`, `bldg_tent`, `bldg_village_cottage`, `bldg_ancient_shrine`, `bldg_ancient_ruins`, `bldg_watchtower`, `bldg_bandit_camp`, `bldg_celestial_palace`, `array_teleport`.
   - **Gia Viên & Nông Trại (`14`):** `house_tier_1..4`, `crop_stage_0..3`, `prop_homestead_gate`, `prop_fishing_pier`, `prop_cooking_stove`, `prop_spirit_coop`, `prop_pill_cauldron_outdoor`, `prop_spirit_vein_lotus`, `prop_farm_soil_empty`, `prop_farm_soil_watered`, `prop_garden_decor`, `prop_veggie_garden`, `prop_firewood_shed`, `prop_bamboo_fence_h/v`, `ambient_chicken_flock`, `ambient_yellow_dog`.
   - **Sơn Môn (`18`):** `sect_gate`, `sect_grand_gate`, `sect_main_gate`, `sect_main_gate_broken`, `sect_main_hall`, `sect_hall`, `sect_master_palace`, `sect_library`, `sect_library_pavilion`, `sect_training_ground`, `sect_herb_garden`, `sect_alchemy_pavilion`, `sect_alchemy_furnace`, `sect_blacksmith_forge`, `sect_disciple_dorm`, `sect_elder_pavilion`, `sect_enforcement_hall`, `sect_beast_ranch`, `sect_fishing_pond`, `sect_hidden_sanctum`, `sect_watchtower`, `sect_wall_segment`, `sect_stone_stairs`, `sect_claim_flag`.
   - **Cầu (`5`):** `bridge_wood`, `bridge_jade`, `bridge_iron`, `bridge_desert`, `bridge_ice`.
   - **Cổng Phó Bản & Rương (`13`):** `portal_wolf_cave`, `portal_poison_maze`, `portal_dragon_palace`, `portal_thunder_hall`, `portal_pyramid`, `portal_blood_cavern`, `portal_nether_valley`, `portal_ice_palace`, `portal_dungeon_open`, `portal_dungeon_closed`, `chest_reward_basic`, `chest_reward_elite`, `chest_reward_divine`.
   - **Danh Thắng & Thiên Nhiên gốc (`50+`):** `landmark_bangioc_cliff`, `landmark_fansipan_ridge`, `landmark_guilin_bank`, `landmark_halong_karst_1/2`, `landmark_huangshan_peak`, `landmark_jiuzhaigou_terrace`, `landmark_trangan_arch`, `landmark_zhangjiajie_pillars`, `prop_arena_stage`, `prop_ascension_altar`, `vein_city`, `vein_wild`, cùng nhóm `prop_tree_*`, `prop_mountain_*`, `prop_rock_*`, `prop_cactus`, `prop_palm`, `prop_peach*`, `prop_willow`, `prop_waterfall`, `prop_divine_pillar`, `prop_abyss_crystal`, `prop_bone_totem`, `prop_lava_rock`, `prop_lightning`, `prop_snow_cabin`, `prop_snow_pine_giant`, `prop_ruin_stone_arch`, `prop_stele`, `prop_boat_pier`, `prop_wood_dock`, `prop_wooden_boat`.

---

## PHẦN 1: BẢN ĐỒ ĐỘC LẬP & KHU VỰC CỠ VỪA (KIẾN TRÚC `CHUNKED_MAP`)

Tổng cộng có **5 không gian cốt lõi** dùng trực tiếp kiến trúc **`CHUNKED_MAP`** (nền tĩnh vẽ tay cắt ô `256×256` + lớp vật thể/tán cây/kiến trúc Y-Sort riêng để nhân vật đi ra sau được).

---

### BẢN ĐỒ 1: THIÊN THÀNH (Thủ Phủ Khởi Đầu — Nằm trong góc Tây Bắc Region 0)
- **Thông số kỹ thuật:**
  - `mapId`: `region_0_thien_thanh` (`REGIONS[0].cityRect`)
  - Tên hiển thị: **Thiên Thành**
  - Kích thước thật: **`1.600 × 1.600 px`** (`x: 0..1600`, `y: 0..1600`)
  - Chiều cao nhân vật chuẩn: **`70 px`**
  - Kiến trúc dựng hình: **`CHUNKED_MAP`** (nền quảng trường đá, đường gạch, rãnh nước, bậc thềm vẽ liền khổ `1.600×1.600` cắt lưới `256×256` + nhà/cây/cờ phướn/đỉnh đồng tách riêng Y-Sort).
  - Asset hiện có đang dùng: `env_ground_city_flagstone`, `tile_city_stone`, `bldg_palace`, `bldg_library`, `bldg_shop`, `bldg_auction`, `bldg_forge`, `bldg_alchemy`, `bldg_inn`, `bldg_tavern`, `bldg_teahouse`, `bldg_bell_tower`, `bldg_pavilion`, `bldg_market_gate`, `prop_arena_stage`, `array_teleport`, `vein_city`, `env_bronze_incense_burner`, `env_guardian_lion_statue`, `env_stone_lantern_warm`, `env_prayer_banners`, `env_silk_market_canopy`, `env_octagonal_pavilion`, `env_wisteria_trellis`, `env_tea_table_stone`, `env_tree_peach_blossom`, `env_tree_ginkgo_gold`, `env_tree_weeping_willow`, `env_tree_maple_crimson`.
- **Điểm neo cố định (CẤM đè kín — giữ bán kính trống `>= 90 px` quanh NPC/cổng):**
  - **Điểm hồi sinh tân thủ:** `(460, 460)` (bán kính trống `105 px`).
  - **Truyền Tống Trận:** `(560, 560)` (bán kính trống `105 px`).
  - **Lôi Đài Tỉ Thí Thiên Thành (`ARENA_STAGE`):** tâm `(780, 740)`, bán kính `r = 148 px` (cấm vật cản trong `r + 58 = 206 px`).
  - **Linh Mạch Thành (`LINH_MACH`):** `(450, 820)`, bán kính `r = 72 px`.
  - **Cổng ra ngoài sát tường Đông (ngay mép ngoài Thiên Thành):** `SECT_OVERWORLD_GATE` `(1740, 520)` · `HOMESTEAD_OVERWORLD_GATE` `(1620, 820)`.
  - **12 Công trình cố định (`BUILDINGS`):** Phủ Thành Chủ `(560, 76, 185×110)`, Tàng Kinh Lầu `(800, 92, 150×100)`, Cổng Chợ Trời `(1235, 92, 150×95)`, Tụ Bảo Các `(1010, 295, 145×92)`, Thương Hội Đấu Giá `(1245, 455, 165×100)`, Lò Rèn Thần Binh `(255, 605, 150×95)`, Đan Đường Thiên Thành `(1105, 805, 150×95)`, Tửu Lầu Túy Tiên `(180, 955, 150×96)`, Quán Trọ Thanh Vân `(670, 995, 145×92)`, Tháp Chuông Cổ `(1320, 1120, 120×110)`, Trà Quán Thanh Phong `(965, 1185, 140×88)`, Đình Hóng Gió `(430, 1240, 130×90)`.
  - **18 NPC cố định (`NPCS`) + 2 NPC Ẩn (`HIDDEN_NPCS`):**
    - Mộc Lão `(300, 300)` · Tiểu Nguyệt `(380, 360)` · Thành Chủ Tiên Nhân `(640, 240)` · Tiên Nhân Hộ Pháp `(820, 540)` · Chưởng Quầy Tụ Bảo Các `(1080, 420)` · Chưởng Quầy Giao Dịch `(1180, 265)` · Tiên Sứ Phi Thăng `(1310, 240)` · Thương Nhân Lữ Hành `(1260, 360)` · Chưởng Quầy Đấu Giá `(1320, 590)` · Thợ Rèn Huyền Thiết `(340, 740)` · Chủ Lôi Đài `(945, 740)` · Đan Sư Thanh Hư `(1180, 940)` · Thầy Bói Thiên Cơ `(250, 1120)` · Quan Địa Chính `(560, 1120)` · Đầu Bếp Quán Trọ `(680, 1160)` · Chủ Quán Thanh Vân `(740, 1120)` · Bác Nông Dân `(920, 1120)` · Thương Nhân Cần Câu `(1015, 1120)`.
    - NPC Ẩn ven thành: `hn_teahouse_maiden` `(1520, 680)` · `hn_tipsy_daoist` `(1480, 1280)`.
  - **Quái vật:** Khu vực an toàn (không có bãi quái).
- **Quy hoạch 5 tiểu hệ sinh thái & danh sách PNG cần họa sĩ vẽ:**
  1. **Trục Hoàng Đạo & Quảng Trường Trung Tâm** (`x: 420..1080, y: 0..920`): Sân đá chạm mây rồng, bậc tam cấp dẫn lên Phủ Thành Chủ, nền Lôi Đài bát giác cổ, bệ Đỉnh Đồng.
  2. **Khu Thương Phố & Đấu Giá Đông** (`x: 980..1580, y: 120..920`): Chợ lụa, lồng đèn đỏ treo cao, xe hàng, sạp dược liệu, bảng cáo thị.
  3. **Xưởng Rèn & Linh Mạch Tây** (`x: 80..520, y: 450..920`): Lò bễ rèn đỏ lửa, giá vũ khí, hồ linh thủy quanh Linh Mạch `(450, 820)`, liễu rủ.
  4. **Phố Tửu Quán & Dân Sinh Nam** (`x: 120..1460, y: 920..1540`): Quán trọ, tửu lâu, trà quán, đình hóng gió, sạp nông sản & cần câu, vườn trúc/hoa đào.
  5. **Tường Thành & 4 Cổng Thành** (viền `0..1600`): Tường đá cổ phủ rêu nhẹ, chòi canh 4 góc, cổng mở rộng ở Đông và Nam thông ra Thảo Nguyên.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_thien_thanh_ground_1600.png` | Nền `CHUNKED_MAP` | `1600×1600` (cắt `256×256`) | **KHÔNG** (Full-bleed) | Toàn bộ nền lát đá quảng trường, đường phố, bậc thềm, rãnh nước, bồn hoa trống sẵn chỗ cho 12 nhà & Lôi Đài |
  | `tt_city_wall_gate_ew.png` | Prop Y-Sort | `512×320` | `#FF00FF` | Cổng Thành Đông/Nam mái ngói lưu ly, trụ đá chạm rồng |
  | `tt_arena_stage_grand.png` | Prop nền nổi | `384×384` | `#FF00FF` | Đài Lôi Đài Tỉ Thí bát giác chạm Bát Quái, 4 trụ cờ đồng |
  | `tt_market_street_cluster.png` | Prop Y-Sort | `512×384` | `#00FF00` | Cụm sạp lụa đỏ, đèn lồng, rương hàng & bảng yết thị |
  | `tt_blacksmith_yard_cluster.png` | Prop Y-Sort | `384×320` | `#FF00FF` | Sân rèn có đe, máng nước tôi kiếm, giá binh khí & than hồng |
  | `tt_spirit_vein_fountain.png` | Prop Y-Sort | `256×256` | `#FF00FF` | Bệ hồ Linh Mạch Thiên Thành chạm sen đá phát lam quang |

---

### BẢN ĐỒ 2: GIA VIÊN CÁ NHÂN (`inHomestead`)
- **Thông số kỹ thuật:**
  - `mapId`: `private_homestead` (`js/render/privateMaps.js`, `js/systems/homestead.js`)
  - Tên hiển thị: **Gia Viên Cá Nhân**
  - Kích thước thật: **`2.200 × 1.600 px`** (`HOMESTEAD_W = 2200`, `HOMESTEAD_H = 1600`)
  - Chiều cao nhân vật chuẩn: **`70 px`**
  - Kiến trúc dựng hình: **`CHUNKED_MAP`** (nền nguyên khổ `2.200×1.600` chia ô `256×256`, giữ trống hoàn toàn `6×N` ô đất ruộng để game vẽ cây trồng theo từng giai đoạn `crop_stage_0..3` và nhà `house_tier_1..4` theo cấp nâng cấp).
  - Asset hiện có: `house_tier_1..4`, `crop_stage_0..3`, `prop_homestead_gate`, `prop_fishing_pier`, `prop_cooking_stove`, `prop_spirit_coop`, `bldg_forge`, `prop_pill_cauldron_outdoor`, `prop_spirit_vein_lotus`, `prop_farm_soil_empty`, `prop_farm_soil_watered`, `env_ground_meadow_rich`, `env_ground_city_flagstone`, `env_wisteria_trellis`, `env_tea_table_stone`, `env_lotus_cluster`, `env_reeds_tall`, `env_rock_taihu_moss`, `env_stone_lantern_warm`.
- **Điểm neo cố định (CẤM đè kín):**
  - **Điểm vào / Cổng Gia Viên (`HS_LOCS.gate`):** `(1100, 1435)`, `r = 88 px`.
  - **Chính Điện Gia Viên (`HS_LOCS.house`, nâng cấp 4 bậc):** `(1100, 380)`, `r = 155 px`.
  - **Tiểu Linh Mạch (`HS_LOCS.vein`):** `(1100, 685)`, `r = 84 px`.
  - **Ao Cá Koi Linh Thủy (`HS_LOCS.pond`):** tâm `(1680, 1020)`, hình elip `rx = 245, ry = 160` (vùng nước).
  - **Cầu Câu Cá (`HS_LOCS.pier`):** `(1455, 1020)`, `r = 78 px`.
  - **Bếp Nấu Ăn (`HS_LOCS.stove`):** `(740, 495)`, `r = 74 px`.
  - **Chuồng Gà Linh (`HS_LOCS.coop`):** `(1560, 485)`, `r = 84 px`.
  - **Lò Rèn Gia Viên (`HS_LOCS.forge`):** `(350, 505)`, `r = 76 px`.
  - **Lò Luyện Đan (`HS_LOCS.alchemy`):** `(350, 695)`, `r = 76 px`.
  - **Khu Ruộng Linh Dược (`HS_LOCS.farmOrigin`):** gốc `(300, 920)`, lưới `6 cột × ô 108×86 px` (vùng `x: 240..980, y: 860..1360` — để đất phẳng sạch cho ô ruộng động).
  - **Quái vật:** Không có.
- **Quy hoạch 4 tiểu hệ sinh thái & danh sách PNG cần họa sĩ vẽ:**
  1. **Sân Chính Điện & Tiểu Linh Mạch** (`x: 780..1420, y: 120..820`): Sân đá lát sạch, giàn tử đằng, bàn trà, bậc thang dẫn lên Chính Điện.
  2. **Khu Bếp, Xưởng Rèn & Lò Đan Tây Bắc** (`x: 160..820, y: 360..820`): Mái hiên gỗ mộc, đống củi, chum nước, kệ dược liệu phơi nắng.
  3. **Vườn Linh Dược & Chuồng Trại Tây Nam – Đông Bắc** (`x: 220..1020, y: 840..1400` & `x: 1420..1860, y: 340..660`): Hàng rào trúc thấp, lối đi đá cuội, chuồng gà linh & máng thóc.
  4. **Hồ Sen Cá Koi & Rừng Trúc Đào Viền Ngoài** (`x: 1360..2120, y: 760..1480` + viền 4 cạnh): Bờ đá rêu tự nhiên, cầu gỗ câu cá, hồ nước trong thấy sỏi đáy, rặng trúc & hoa đào ôm 4 góc.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_homestead_ground_2200x1600.png` | Nền `CHUNKED_MAP` | `2200×1600` (cắt `256×256`) | **KHÔNG** (Full-bleed) | Toàn bộ thảm cỏ điền viên, đường lát đá, lòng hồ Koi `(1680,1020)` và bãi đất nông trại sạch vùng `(300,920)` |
  | `hs_bamboo_courtyard_fence.png` | Prop Y-Sort | `512×256` | `#FF00FF` | Hàng rào trúc uốn cong có cổng vòm gỗ leo hoa trắng |
  | `hs_koi_pond_rockery.png` | Prop Y-Sort | `512×320` | `#FF00FF` | Hòn non bộ thác nước mini & đá Thái Hồ viền bờ Bắc hồ Koi |
  | `hs_tea_wisteria_arbor.png` | Prop Y-Sort | `384×384` | `#00FF00` | Giàn hoa tử đằng tím hồng + bàn trà đá điền viên |

---

### BẢN ĐỒ 3: SƠN MÔN BẢN MÔN (`inSect`)
- **Thông số kỹ thuật:**
  - `mapId`: `private_sect` (`js/render/privateMaps.js`, `js/systems/sectSystem.js`)
  - Tên hiển thị: **Sơn Môn Bản Môn** *(lưu ý: Sơn Môn Lộ Thiên dựng ngoài Đại Lục dùng bộ `sect_*` đặt trên bản đồ mở)*
  - Kích thước thật: **`2.800 × 2.000 px`** (`SECT_W = 2800`, `SECT_H = 2000`)
  - Chiều cao nhân vật chuẩn: **`70 px`**
  - Kiến trúc dựng hình: **`CHUNKED_MAP`** (nền đỉnh Linh Sơn nổi giữa biển mây, đại lộ đá bậc thang, suối linh uốn lượn & hồ sen vẽ liền khổ `2.800×2.000` cắt `256×256` + 6 kiến trúc chính & cây cổ thụ Y-Sort).
  - Asset hiện có: `sect_gate`, `sect_main_hall`, `sect_library`, `sect_training_ground`, `sect_herb_garden`, `array_teleport`, `bridge_jade`, `bridge_wood`, `env_ground_city_flagstone`, `env_ground_meadow_rich`, `env_octagonal_pavilion`, `env_wisteria_trellis`, `env_prayer_banners`, `env_tree_peach_blossom`, `env_tree_ginkgo_gold`, `env_tree_ancient_pine`, `env_lotus_cluster`, `env_reeds_tall`.
- **Điểm neo cố định (CẤM đè kín):**
  - **Điểm vào / Sơn Môn Đại Môn (`SECT_LOCS.gate`):** `(1400, 1730)`, `r = 115 px`.
  - **Tông Chủ Đại Điện (`SECT_LOCS.mainHall`):** `(1400, 420)`, `r = 155 px`.
  - **Luyện Võ Trường (`SECT_LOCS.training`):** `(1400, 1130)`, `r = 155 px` (đã khắc vòng đá Bát Quái — giữ sân thoáng để tỷ võ).
  - **Tàng Kinh Các (`SECT_LOCS.library`):** `(520, 740)`, `r = 125 px`.
  - **Dược Viên & Đan Phòng (`SECT_LOCS.garden`):** `(2260, 720)`, `r = 135 px`.
  - **Trận Truyền Tống (`SECT_LOCS.teleport`):** `(2260, 1650)`, `r = 82 px`.
  - **Suối Linh Sơn (`SECT_STREAM_POINTS`, rộng `76 px`):** chảy qua `[360,120] → [520,320] → [740,520] → [880,740] → [900,1020] → [980,1280] → [1180,1410] → [1540,1410] → [1880,1340] → [2180,1340] → [2680,1380]`.
  - **Hồ Sen Sơn Môn (`SECT_POND`):** `(2200, 1340)`, elip `rx = 220, ry = 128`.
  - **3 Cầu đi bộ (`SECT_BRIDGES`):** Cầu Ngọc Tây `(900, 980, 156×108)`, Cầu Ngọc Trung Tâm `(1400, 1410, 168×112)`, Cầu Gỗ Hồ Sen `(1890, 1340, 146×104)`.
  - **Quái vật:** Không có (trừ sự kiện phòng thủ Sơn Môn ngoài map mở).
- **Quy hoạch 5 tiểu hệ sinh thái & danh sách PNG cần họa sĩ vẽ:**
  1. **Đại Lộ Sơn Môn & Thềm Đại Điện** (`x: 1050..1750, y: 180..1860`): Đại lộ đá trắng viền rồng mây, bậc tam cấp đá ngọc nối Đại Môn → Cầu Ngọc → Luyện Võ Trường Bát Quái → Tông Chủ Đại Điện.
  2. **Tây Viện Tàng Kinh Các & Rừng Trúc** (`x: 160..900, y: 360..1120`): Rừng trúc xanh, thạch bi khắc tâm pháp, đình đọc sách cạnh suối.
  3. **Đông Viện Dược Viên & Đan Phòng** (`x: 1860..2640, y: 320..1080`): Luống linh thảo bậc thang, giàn phơi thuốc, lò đan đồng & suối dẫn thủy.
  4. **Hồ Sen & Vườn Ngộ Đạo Đông Nam** (`x: 1750..2680, y: 1120..1850`): Hồ sen bích thủy, cầu gỗ cong, cây ngân hạnh vàng, Trận Truyền Tống đá cổ.
  5. **Vách Núi Biển Mây 4 Cạnh** (viền `180 px` ngoài cùng): Vách đá thông cổ vươn ra biển mây trắng mờ.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_sect_ground_2800x2000.png` | Nền `CHUNKED_MAP` | `2800×2000` (cắt `256×256`) | **KHÔNG** (Full-bleed) | Toàn bộ địa hình đỉnh Linh Sơn, biển mây viền ngoài, đường đá, sân Bát Quái `(1400,1130)`, lòng suối & hồ sen `(2200,1340)` |
  | `sect_cloud_cliff_rim.png` | Prop viền | `512×256` | `#FF00FF` | Cụm vách đá tiên sơn + thông cổ vươn ngang trên biển mây |
  | `sect_martial_weapon_rack_banner.png` | Prop Y-Sort | `384×256` | `#00FF00` | Cụm giá binh khí, cọc gỗ luyện công & cờ phướn đỏ vàng |
  | `sect_jade_arch_bridge_grand.png` | Prop cầu | `256×192` | `#FF00FF` | Cầu đá Bạch Ngọc chạm lan can rồng cho trục chính `(1400,1410)` |

---

### BẢN ĐỒ 4: THÁNH THIÊN GIỚI / TIÊN GIỚI (`inCelestialRealm`)
- **Thông số kỹ thuật:**
  - `mapId`: `celestial_realm` (`js/systems/celestialRealm.js`)
  - Tên hiển thị: **Thánh Thiên Giới (Thượng Giới — dành cho người chơi đã Phi Thăng Chân Tiên)**
  - Kích thước thật: **`4.200 × 2.800 px`** (`CELESTIAL_W = 4200`, `CELESTIAL_H = 2800`) — gồm **5 Đảo Nổi Ngọc Bích độc lập** (`820×760` đến `1.560×1.120 px`) nối bằng **4 Cầu Tiên**, xung quanh là biển mây vô cực.
  - Chiều cao nhân vật chuẩn: **`70 px`**
  - Kiến trúc dựng hình: **`CHUNKED_MAP`** (mỗi Đảo Nổi vẽ riêng nguyên tấm sắc nét cắt `256×256` đặt trên bầu trời biển mây trôi động + Lăng Tiêu Bảo Điện, cây Bàn Đào, thác tiên Y-Sort).
  - Asset hiện có: `bldg_celestial_palace`, `bldg_pavilion`, `prop_peach`, `prop_willow`, `prop_waterfall`, `prop_stone_lantern`, `prop_stele`, `env_tree_peach_blossom`, `env_tree_spirit_luminous`, `env_octagonal_pavilion`, `env_waterfall_mist_rock`.
- **Điểm neo cố định (CẤM đè kín):**
  - **5 Đảo Nổi đi được (`CELESTIAL_ISLANDS`):**
    1. *Đảo Trung Tâm Lăng Tiêu:* `x: 1320..2880, y: 840..1960` (`1560×1120`).
    2. *Vườn Bàn Đào Tây Thiên:* `x: 260..1080, y: 1020..1780` (`820×760`).
    3. *Lôi Hỏa Tiên Đảo (Bắc):* `x: 1540..2660, y: 160..680` (`1120×520`).
    4. *Thần Đan Chiến Đảo (Đông):* `x: 3120..3960, y: 1000..1780` (`840×780`).
    5. *Hàn Băng Tiên Trì (Nam):* `x: 1540..2660, y: 2120..2640` (`1120×520`).
  - **4 Cầu Tiên nối đảo (`CELESTIAL_BRIDGES`):** Cầu Cầu Vồng Tây `(1050,1320,300×160)`, Cầu Bạch Ngọc Đông `(2850,1320,300×160)`, Cầu Tiên Vân Bắc `(2020,650,160×220)`, Cầu Băng Ngọc Nam `(2020,1930,160×220)`.
  - **Điểm vào / Cổng Giáng Giới:** Spawn `(770, 1400)` · `CELESTIAL_RETURN_PORTAL` `(660, 1400, r=62)`.
  - **Lăng Tiêu Bảo Điện (`CELESTIAL_PALACE`):** `(1920, 960, 360×220)`.
  - **Địa Mạch Tiên Khí (`CELESTIAL_VEIN`):** `(2100, 1480, r=115)`.
  - **6 Vị Tiên Đế / Thần (`CELESTIAL_DEITIES`) + 8 NPC Ẩn Thượng Giới (`CELESTIAL_HIDDEN_NPCS`):**
    - Thiên Đế Ngọc Hoàng `(2100, 1230)` · Lôi Thần `(1840, 420)` · Hỏa Thần `(2360, 420)` · Băng Thần `(2100, 2360)` · Chiến Thần `(3420, 1260)` · Đan Thần `(3420, 1540)`.
    - NPC Ẩn: `hn_crane_immortal` `(620, 1220)` · `hn_heaven_gatekeeper` `(1580, 1400)` · `hn_jade_chronicler` `(2620, 1220)` · `hn_star_astronomer` `(1840, 380)` · `hn_celestial_envoy` `(2360, 420)` · `hn_lotus_fairy` `(2100, 2340)` · `hn_phoenix_matriarch` `(3480, 1380)` · `hn_sword_emperor` `(3560, 1620)`.
- **Quy hoạch 5 tiểu hệ sinh thái (trùng khớp 5 Đảo Nổi) & PNG cần họa sĩ vẽ:**
  1. **Đảo Trung Tâm Lăng Tiêu** (`1560×1120`): Sân Bạch Ngọc dát vàng, hoa văn hạc mây, bệ Địa Mạch Tiên Khí phát hào quang, thác tiên đổ xuống biển mây 2 bên mép đảo.
  2. **Vườn Bàn Đào Tây Thiên** (`820×760`): Rừng đào tiên ngàn năm kết quả vàng hồng, đình thưởng đào, Cổng Giáng Giới tỏa cầu vồng.
  3. **Lôi Hỏa Tiên Đảo (Bắc)** (`1120×520`): Đá hắc diệu xen tinh thể sấm chớp xanh & đài chân hỏa cam rực.
  4. **Thần Đan Chiến Đảo (Đông)** (`840×780`): Đàn Lò Bát Quái Đan Thần phía Nam & đài binh khí vàng kim Chiến Thần phía Bắc.
  5. **Hàn Băng Tiên Trì (Nam)** (`1120×520`): Hồ tiên băng ngọc bán trong suốt, hoa sen tuyết, trụ băng thủy tinh.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `cel_island_main_langtieu.png` | Nền đảo `CHUNKED_MAP` | `1560×1120` | `#FF00FF` (mép đảo đá nổi trên mây) | Đảo Bạch Ngọc trung tâm có sân lát vàng kim & viền vách đá bay |
  | `cel_island_west_bandao.png` | Nền đảo `CHUNKED_MAP` | `820×760` | `#00FF00` | Đảo vườn Bàn Đào cỏ ngọc, cánh hoa hồng rơi & bệ Cổng Giáng Giới |
  | `cel_island_north_loihoa.png` | Nền đảo `CHUNKED_MAP` | `1120×520` | `#00FF00` | Đảo Lôi Hỏa chia nửa lôi lam (Tây) & chân hỏa vàng cam (Đông) |
  | `cel_island_east_danchien.png` | Nền đảo `CHUNKED_MAP` | `840×780` | `#00FF00` | Đảo Thần Đan Chiến Đảo nền thạch anh tím nhạt & đàn Bát Quái |
  | `cel_island_south_hanbang.png` | Nền đảo `CHUNKED_MAP` | `1120×520` | `#FF00FF` | Đảo Hàn Băng Tiên Trì có hồ tiên băng ngọc giữa đảo |
  | `cel_bridges_4styles.png` | Sheet 4 cầu Y-Sort | `1024×512` | `#FF00FF` | 4 cây cầu tiên (Cầu Vồng, Bạch Ngọc, Tiên Vân, Băng Ngọc) |
  | `cel_ban_dao_tree_vein.png` | Sheet prop Y-Sort | `1024×512` | `#00FF00` | Cây Bàn Đào trái tiên phát sáng, Đàn Địa Mạch Tiên Khí & Thác Mây |

---

### BẢN ĐỒ 5: HỆ THỐNG 100 BÍ CẢNH (`DUNGEONS_100` — 10 Chủ Đề × 5 Bậc)
- **Thông số kỹ thuật:**
  - `mapId`: `dg_001` → `dg_100` (`js/data/dungeons100.js`, `js/systems/dungeonEngine.js`), chia làm **10 chủ đề kiến trúc (`themeKey`)**, mỗi chủ đề 10 Bí Cảnh trải đều Bậc 1 → Bậc 5:
    1. `ice_palace` (**Băng Cung** — Băng, `#102436/#1a3a54`)
    2. `thunder_pool` (**Lôi Trì** — Lôi, `#1a1633/#2a2452`)
    3. `poison_valley` (**Độc Cốc** — Độc, `#19261f/#263b2f`)
    4. `sword_grave` (**Kiếm Trủng** — Kim, `#242228/#38343e`)
    5. `dragon_abyss` (**Hải Đế Long Cung** — Thủy, `#0c2432/#133a50`)
    6. `sky_ruins` (**Thiên Không Phế Tích** — Quang, `#21263a/#323a57`)
    7. `beast_forest` (**Rừng Yêu Thú** — Mộc, `#182b1e/#25422e`)
    8. `demon_rift` (**Ma Giới Khe Nứt** — Hỗn Nguyên, `#26101c/#3d192c`)
    9. `ancient_tomb` (**Cổ Mộ** — Ám, `#231b2e/#342845`)
    10. `fire_cavern` (**Hỏa Quật** — Hỏa, `#2d1410/#472018`)
  - **Kích thước thật từng tầng (tạo hình học xác định theo Bậc trong `dungeonEngine.js`):**
    - Bậc 1 (`8–10 tầng`): **`3.600 × 2.000 px`** (5 phòng; Phòng Boss `760 × 1.080 px`)
    - Bậc 2 (`10–12 tầng`): **`4.000 × 2.150 px`** (5 phòng; Phòng Boss `840 × 1.161 px`)
    - Bậc 3 (`12–14 tầng`): **`4.400 × 2.350 px`** (5 phòng; Phòng Boss `924 × 1.269 px`)
    - Bậc 4 (`15–17 tầng`): **`4.900 × 2.550 px`** (6 phòng; Phòng Boss `1.029 × 1.377 px`)
    - Bậc 5 (`18–20 tầng`): **`5.400 × 2.800 px`** (6 phòng; Phòng Boss `1.134 × 1.512 px`)
  - Chiều cao nhân vật chuẩn: **`70 px`**
  - **Kiến trúc dựng hình kết hợp:**
    - **Phòng Boss & Phòng Khởi Đầu (`760×1.080` → `1.134×1.512 px`):** **`CHUNKED_MAP`** (mỗi chủ đề 1 sàn Đấu Trường Boss vẽ sẵn vòng trận pháp đặc trưng + 4 cột góc Y-Sort).
    - **Các Phòng Chiến Đấu & Hành Lang (`3.600×2.000` → `5.400×2.800 px`):** **`MACRO_DIORAMA`** (tile sàn `256×256` theo chủ đề + tường vách + cụm cột/đá/bẫy/tinh thể rải viền phòng).
  - Asset hiện có: `env_ground_dungeon_rune`, `env_dungeon_ruin_pillar`, `env_spirit_crystal_glow`, `env_ancient_sword_stone`, `env_rock_taihu_moss`, `chest_reward_basic/elite/divine`, `portal_dungeon_open/closed`.
- **Điểm neo cố định trong mỗi tầng (CẤM đè kín — luật khóa cứng trong `dungeonEngine.js`):**
  - **Điểm hồi sinh / vào tầng (`entry`):** `(startRoom.x + 190, startRoom.cy)` (vùng an toàn `safeSpawnRadius = 240 px`).
  - **Cửa Về Tầng Trước (`prevFloorGate`, chỉ hiện từ Tầng `>= 2`):** `(startRoom.x + 100, startRoom.cy)` (Tầng 1 KHÔNG có cửa rời).
  - **Vị trí Boss Tầng / Boss Cuối (`bossPos`):** `(bossRoom.cx + 40, bossRoom.cy)`.
  - **Rương Boss (`bossChestPos`, công thức `computeBossArenaChestAndGateCoords`):** `(bossRoom.cx - 170, bossRoom.cy + 110)` (bán kính trống `95 px`).
  - **Cửa Xuống Tầng / Cửa Hoàn Thành (`nextFloorGate` / `finalExitGate`):** `(bossRoom.cx + 170, bossRoom.cy - 110)` — tách xa Rương Boss chính xác **`405 px`** (bán kính trống `110 px`).
  - **4 Cột Nội Thất Phòng Boss (`pillars`):** tại `bossRoom.cx ± 0.28·w`, `bossRoom.cy ± 0.30·h` (`r = 30 px`).
  - **3 Rương Tầng & 6–8 Bẫy Nguyên Tố (`chests`, `traps`):** đặt trong các phòng chiến đấu giữa bản đồ.
- **Quy hoạch 4 tiểu hệ sinh thái nội bộ mỗi Bí Cảnh (áp dụng cho cả 10 chủ đề) & PNG cần vẽ:**
  1. **Sảnh Nhập Môn & Tế Đàn An Toàn** (Phòng 0 phía Tây): Bệ đá trận pháp hồi sinh, đuốc/lồng đèn đón cổng, cửa đá về tầng trước.
  2. **Hành Lang Liên Phòng & Cổng Vòm Tường Đá**: Vách đá cổ khắc phù văn, cổng vòm rêu/băng/dung nham phân tách các phòng.
  3. **Phòng Chiến Đấu & Bẫy Nguyên Tố** (Phòng 1..3/4): Nền đá nứt, bẫy gai/lửa/băng/độc/sét, 2 cột đuốc trung tâm và hốc rương tầng.
  4. **Đấu Trường Boss Tầng** (Phòng cuối phía Đông): Sàn trận pháp cổ lớn ở tâm, 4 trụ cổ 4 góc, không gian mở rõ ràng cho Boss + Rương Boss (Tây Nam) + Cửa Tầng (Đông Bắc).

  | Tên file PNG đề xuất (lặp đủ 10 `<theme>`) | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `dg_<theme>_floor_tile_256.png` (×10) | Tile nền liền mạch | `256×256` | **KHÔNG** (Full-bleed) | Sàn gạch/đá/băng/nham thạch/rễ cây liền mạch cho từng chủ đề trong 10 theme |
  | `dg_<theme>_boss_arena_1024.png` (×10) | Nền `CHUNKED_MAP` | `1024×1024` | `#FF00FF` (hoặc `#00FF00` với `demon_rift`/`ancient_tomb`/`fire_cavern`) | Vòng trận pháp Boss trung tâm + nền khảm hoa văn cổ đặc trưng chủ đề |
  | `dg_<theme>_props_sheet.png` (×10) | Sheet 4 prop Y-Sort | `1024×1024` | `#FF00FF` (tông lạnh/xanh/đá) hoặc `#00FF00` (tông đỏ/tím/hỏa/ma) | 4 vật thể riêng: (1) Trụ cổ có đuốc/tinh thể, (2) Cổng vòm tường, (3) Bẫy nguyên tố mặt sàn, (4) Đống đổ nát/bệ thờ viền phòng |

---

## PHẦN 2: THẾ GIỚI MỞ — 10 ĐẠI LỤC (`WORLD_W = 248.000 × WORLD_H = 112.000 px`)

- **Kiến trúc dựng hình chung cho 10 Đại Lục:** **`MACRO_DIORAMA`** (nền đất/cỏ/cát/tuyết hòa sắc chống lặp + đường cong Catmull-Rom + 5 sông lớn + 20 dãy núi bậc thang + **Các Cụm Sinh Thái hoàn chỉnh `512–1.024 px`** đặt theo 32 tiểu khu `SUB_BIOMES`, 108 danh thắng & viền bờ biển). Riêng **9 Trấn/Thành khu vực (`720 × 580 px`)** dùng **`CHUNKED_MAP`** mini (`3×3` ô `256×256`).
- **Chiều cao nhân vật chuẩn:** **`70 px`** (toàn thế giới).
- **Biển & Đảo Ngoài Khơi chung:** Toàn bộ vùng ngoài đa giác 120 đỉnh (`landPoly`) của 10 Đại Lục là **Biển Nông (`SHALLOW_SEA_DEPTH`)** → **Biển Sâu** với `28 Bến Thuyền Ven Biển` (`COASTAL_PIERS`) và `167 đảo nhỏ` (`SEA_ISLETS`).

---

### ĐẠI LỤC 0 (`region_0`): THẢO NGUYÊN (Khởi Đầu · Lv.1–9 · Có Thiên Thành)
- **Thông số kỹ thuật:**
  - `mapId`: `region_0_thao_nguyen` | Kích thước: **`36.032 × 27.576 px`** (`x: 0..36032, y: 0..27576`) | Màu nền gốc `#5a7d4a` | Thời tiết: Đom đóm (`firefly`).
  - Kiến trúc: **`MACRO_DIORAMA`** (trừ Thiên Thành `1.600×1.600` ở góc Tây Bắc dùng **`CHUNKED_MAP`**).
  - Asset hiện có: `env_ground_meadow_rich`, `env_ground_beach_sand`, `env_tree_peach_blossom`, `env_tree_weeping_willow`, `env_tree_ancient_pine`, `env_tree_bamboo_grove`, `env_tree_ginkgo_gold`, `env_wildflower_patch`, `env_petal_carpet_pink`, `env_reeds_tall`, `env_lotus_cluster`, `env_wooden_pier_boat`, `env_coastal_shells_fire`, `env_rock_coastal_coral`, `env_sea_islet_rock`, `bldg_village_cottage`, `bldg_teahouse`, `bldg_ancient_shrine`, `bldg_pavilion`, `bldg_inn`, `bldg_watchtower`, `bldg_bandit_camp`, `bldg_ancient_ruins`, `bridge_wood`, `landmark_bangioc_cliff`.
- **Điểm neo cố định (cấm đè kín):**
  - **Thiên Thành:** `x: 0..1600, y: 0..1600` (chi tiết ở Bản đồ 1).
  - **Cổng Gia Viên & Sơn Môn ngoài map:** `HOMESTEAD_OVERWORLD_GATE` `(1620, 820, r=78)` · `SECT_OVERWORLD_GATE` `(1740, 520, r=82)`.
  - **Độ Kiếp Đài (`TRIBULATION_GROUND`):** `(2450, 1120, r=130)`.
  - **Cổng Phó Bản Ẩn:** `wolf_cave` (*Huyệt Động Cổ Lang*, Lv.10) tại `(2160, 1880)`.
  - **NPC Ẩn ngoài thành:** `hn_hermit_fisher` `(1850, 1520)` · `hn_broken_blade` `(2650, 820)`.
  - **Sông & Thác & Cầu:** Sông Thanh Khê (`riv_r0_thanhkhe`, rộng `86 px`, chảy từ `(4450, 1450)` → `(10200, 11400)`), Thác Bản Giốc · Bích Vân Sơn `(4450, 1450)`, 5 Cầu Gỗ (`(4827,2211)`, `(4185,3934)`, `(6510,6387)`, `(7704,7543)`, `(7067,6869)`).
  - **Bến Thuyền Biển (`COASTAL_PIERS`):** `(32132, 19082)`, `(21118, 18465)`.
  - **Bãi quái chính:** Sói Hồn Thú Xanh, Hươu Linh Giác, Sói Chúa Bạch Ngân (48 bãi quái trải đều từ vùng Tier 1 quanh Làng Thanh Khê → Tier 3 ở Rừng Rậm Hắc Lâm).
- **Quy hoạch 5 tiểu hệ sinh thái & danh sách PNG cần họa sĩ vẽ:**
  1. **Làng Thanh Khê & Ruộng Bậc Thang** (`r0_village_terrace`, tâm `2650, 2950`, bán kính `2450×2150`): Làng quê cổ, ruộng bậc thang lúa xanh-vàng, giếng làng, trà quán ven đường.
  2. **Đồi Hoa Linh Điệp** (`r0_flower_hill`, tâm `6400, 2700`, `3100×2550`): Đồi cỏ hoa dại hồng-trắng, bướm sáng, miếu thổ địa, đình ngắm cảnh.
  3. **Thung Lũng Bích Khê & Thác Bản Giốc** (`r0_river_valley`, tâm `8200, 8400`, `3300×2700` + thác `4450, 1450`): Bờ sông liễu rủ, cầu gỗ, quán trọ ven sông, vách thác đá vôi.
  4. **Rừng Rậm Hắc Lâm** (`r0_dark_forest`, tâm `12388, 11185`, `4700×3900`): Cổ thụ rậm rạp, trại sơn tặc, tháp canh, phế tích cổ đàn, sương xanh đậm.
  5. **Bờ Biển Thảo Nguyên & Làng Chài** (dải bờ Đông/Nam gần `21118, 18465` → `32132, 19082`): Đồi thông hướng biển, bến thuyền gỗ, lưới cá, rạn san hô.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `macro_r0_terrace_village.png` | Macro Diorama | `1024×768` | `#FF00FF` | Cụm ruộng bậc thang lúa vàng-xanh + nhà tranh/ngói & bờ tre |
  | `macro_r0_flower_meadow_hill.png` | Macro Diorama | `768×512` | `#00FF00` | Cụm đồi hoa linh điệp hồng-trắng + cây đào cổ & miếu đá nhỏ |
  | `macro_r0_bangioc_waterfall.png` | Macro Diorama | `1024×768` | `#FF00FF` | Cụm thác nước tầng đá vôi Bản Giốc tung bọt trắng & hồ ngọc |
  | `macro_r0_dark_forest_grove.png` | Macro Diorama | `768×768` | `#FF00FF` | Cụm cổ thụ tán tối Hắc Lâm, rễ chằng chịt, rêu & cọc rào sơn tặc |
  | `macro_r0_fishing_cove.png` | Macro Diorama | `768×512` | `#FF00FF` | Cụm bến chài gỗ, giàn phơi lưới, thúng cá & dừa/thông ven cát |

---

### ĐẠI LỤC 1 (`region_1`): RỪNG TAI ƯƠNG (Trúc Cơ · Lv.10–18)
- **Thông số kỹ thuật:**
  - `mapId`: `region_1_rung_tai_uong` | Kích thước: **`26.773 × 51.640 px`** (`x: 51966..78739, y: 2200..53840`) | Trấn: **Mộc Trấn** (`cityRect: 66507, 32475, 720×580`) | Màu `#2c4434` | Thời tiết: Sương mù (`mist`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Mộc Trấn `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_forest`, `prop_swamp_tree`, `prop_moss_rock`, `prop_tree_ancient`, `env_tree_bamboo_grove`, `env_moss_mushrooms`, `env_bush_ferns`, `bldg_tent`, `bldg_bandit_camp`, `bldg_ancient_ruins`, `bldg_watchtower`, `bridge_wood`.
- **Điểm neo cố định (cấm đè kín):**
  - **Mộc Trấn & NPC:** Lều Dược Sư `(66597, 32785, 120×75)`, Lão Dược Sư Rừng `(66657, 32895)`, Thương Hội Cổ Lâm `(66787, 32895)`.
  - **4 NPC Ẩn:** `hn_spirit_woodcutter` `(53386, 3380)` · `hn_runaway_alchemist` `(54206, 3160)` · `hn_fox_tamer` `(54826, 3820)` · `hn_bamboo_painter` `(53946, 4250)`.
  - **Cổng Phó Bản Ẩn:** `poison_maze` (*Độc Chướng Mê Cung*, Lv.19) tại `(69067, 31165)`.
  - **Sông & Thác & Cầu:** Suối U Lâm (`riv_r1_doclam`, rộng `82 px`, `(64467, 27965) → (64967, 36965)`), Thác Cổ Mộc Sơn `(64467, 27965)`, Cầu Gỗ `(64742, 36327)`.
  - **Bến Thuyền Biển:** `(63054, 2411)`, `(52669, 23091)`, `(64380, 43576)`.
  - **Bãi quái chính:** Nhện Độc Ngàn Năm, Mãng Xà Rừng Sâu, Cổ Thụ Yêu (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Mộc Trấn Dược Sư** (`66507, 32475`, `720×580`): Doanh trại gỗ, lều phơi thảo dược, đèn dầu xua chướng khí.
  2. **Đầm Lầy Độc Chướng** (`r1_toxic_swamp`, tâm `63467, 36965`, `4200×3600`): Vũng bùn độc xanh tím, rễ đước xoắn, nấm phát quang, mạng nhện khổng lồ.
  3. **Rừng Cổ Thụ U Tịch** (`r1_dark_forest`, tâm `70067, 28965`, `4300×3700`): Thân cây ngàn năm mục rỗng, phế tích đá phủ dây leo, trại tà tu.
  4. **Rừng Trúc Thanh U** (`r1_bamboo_grove`, tâm `69467, 36365`, `3400×3100`): Rừng trúc cao thẳng tắp xuyên nắng, đình ẩn sĩ & trà quán.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r1_moctran_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền đất gỗ Mộc Trấn, đường ván qua rễ cây, sân đốt lửa trại |
  | `macro_r1_toxic_swamp_bog.png` | Macro Diorama | `1024×768` | `#00FF00` | Cụm đầm lầy chướng khí tím-lục, cây khô vặn xoắn & nấm độc phát sáng |
  | `macro_r1_ancient_giant_trees.png` | Macro Diorama | `768×768` | `#FF00FF` | Cụm gốc cổ thụ khổng lồ có hốc rễ, dây leo rủ & mạng nhện |
  | `macro_r1_serene_bamboo_shrine.png` | Macro Diorama | `768×512` | `#FF00FF` | Cụm rừng trúc thanh u, đá rêu, lồng đèn rêu & miếu gỗ ẩn |

---

### ĐẠI LỤC 2 (`region_2`): THỦY ĐỘNG (Kim Đan · Lv.19–27)
- **Thông số kỹ thuật:**
  - `mapId`: `region_2_thuy_dong` | Kích thước: **`55.385 × 24.635 px`** (`x: 89403..144788, y: 2807..27442`) | Thành: **Linh Thủy Thành** (`cityRect: 111656, 13434, 720×580`) | Màu `#225964` | Thời tiết: Linh quang (`spark`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Linh Thủy Thành `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_water_cave`, `bridge_jade`, `landmark_guilin_bank`, `landmark_halong_karst_1/2`, `landmark_trangan_arch`, `env_lotus_cluster`, `env_reeds_tall`, `env_rock_coastal_coral`, `env_spirit_crystal_glow`, `env_waterfall_mist_rock`.
- **Điểm neo cố định (cấm đè kín):**
  - **Linh Thủy Thành & NPC:** Thương Nhân Thủy Động `(111806, 13854)`, Thương Hội Thủy Động `(111936, 13854)`.
  - **4 NPC Ẩn:** `hn_dragon_boatman` `(91023, 4267)` · `hn_lost_noblewoman` `(91723, 3887)` · `hn_flute_scholar` `(92223, 4587)` · `hn_poison_master` `(90743, 4927)`.
  - **Cổng Phó Bản Ẩn:** `dragon_palace` (*Long Cung Thủy Đáy*, Lv.28) tại `(113916, 15574)`.
  - **Sông & Thác & Cầu:** Sông Linh Thủy (`riv_r2_linhthuy`, rộng `94 px`, `(106816, 12524) → (116916, 12624)`), Thác Bích Thủy Nham `(106816, 12524)`, 3 Cầu Ngọc (`(108750,11817)`, `(115329,12168)`, `(116278,12447)`).
  - **Bến Thuyền Biển:** `(125286, 7592)`, `(102816, 20446)`, `(98515, 20389)`.
  - **Bãi quái chính:** Giao Long Nhỏ, Rùa Huyền Vũ Đá, Thủy Tinh Cự Ngư, Bích Ngọc Thủy Long (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Linh Thủy Thành (Thủy Trấn Giang Nam)** (`111656, 13434`, `720×580`): Sân đá xanh rêu nước, cầu vòm đá trắng, bến thuyền thương hội.
  2. **Hồ Linh Tuyền Bích Ngọc** (`r2_spirit_spring`, tâm `107816, 11524`, `3600×2900`): Hồ suối ngọc lam như Cửu Trại Câu, đá vôi Tràng An – Quế Lâm, đình thủy tạ.
  3. **Đầm Sen Cổ Thủy** (`r2_lotus_marsh`, tâm `115916, 11324`, `3700×2900`): Đầm sen khổng lồ, lau sậy cao, di tích thủy thần cổ.
  4. **Động Tinh Thể Thủy Lam** (`r2_crystal_grotto`, tâm `115216, 16824`, `3500×2800`): Khối thạch nhũ & tinh thể thủy tinh lam phát sáng quanh lối vào Long Cung.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r2_linhthuy_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền Thủy Trấn lát đá xanh có kênh nước nhỏ & bến đậu thuyền |
  | `macro_r2_jade_karst_spring.png` | Macro Diorama | `1024×768` | `#FF00FF` | Cụm hồ bậc thang bích ngọc Cửu Trại Câu + núi đá vôi & thủy tạ |
  | `macro_r2_ancient_lotus_marsh.png` | Macro Diorama | `768×512` | `#00FF00` | Cụm đầm sen hồng khổng lồ, trụ đá thủy thần rêu & cầu ván mục |
  | `macro_r2_aqua_crystal_grotto.png` | Macro Diorama | `768×768` | `#FF00FF` | Cụm hang thạch nhũ & tinh thể thủy lam phát quang rực rỡ |

---

### ĐẠI LỤC 3 (`region_3`): LÔI VỰC (Hóa Thần · Lv.37–45)
- **Thông số kỹ thuật:**
  - `mapId`: `region_3_loi_vuc` | Kích thước: **`36.740 × 44.397 px`** (`x: 152201..188941, y: 2744..47141`) | Trấn: **Lôi Âm Trấn** (`cityRect: 166797, 25472, 720×580`) | Màu `#2c293d` | Thời tiết: Sấm sét (`thunder`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Lôi Âm Trấn `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_lightning`, `bridge_iron`, `prop_lightning`, `prop_rock_volcano`, `env_spirit_crystal_glow`, `env_dungeon_ruin_pillar`, `env_ancient_sword_stone`.
- **Điểm neo cố định (cấm đè kín):**
  - **Lôi Âm Trấn & NPC:** Thương Hội Hỏa Nham `(167077, 25892)`.
  - **4 NPC Ẩn:** `hn_mad_smith` `(153781, 3984)` · `hn_furnace_keeper` `(154651, 4204)` · `hn_exiled_elder` `(155251, 4664)` · `hn_mine_foreman` `(154121, 4924)`.
  - **Cổng Phó Bản Ẩn & 3 Trụ Lôi kích hoạt (`THUNDER_PILLARS`):** `thunder_hall` (*Lôi Đế Cổ Điện*, Lv.37) tại `(169257, 24362)`; Trụ Lôi Đông `(169617, 24362)`, Trụ Lôi Tây `(168897, 24362)`, Trụ Lôi Bắc `(169257, 24002)`.
  - **Bến Thuyền Biển:** `(185521, 28820)`, `(185814, 19794)`, `(156045, 22412)`.
  - **Bãi quái chính:** Lôi Ưng, Báo Tia Chớp, Lôi Đình Cự Tượng, Lôi Đế Thần Thú (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Lôi Âm Trấn (Thành Sắt Chống Sét)** (`166797, 25472`, `720×580`): Sân đá huyền thiết có cột thu lôi đồng cổ.
  2. **Bình Nguyên Lôi Tích Điện** (`r3_thunder_plains`, tâm `163557, 22562`, `4300×3800`): Đất cháy đen nứt vết sét lam, cột đá nam châm lơ lửng, doanh trại tà tu.
  3. **Rừng Tinh Thể Lôi Quang** (`r3_crystal_forest`, tâm `170957, 22962`, `3800×3400`): Rừng cột tinh thể tím-lam phóng hồ quang điện, miếu cổ huyền quang.
  4. **Cổ Chiến Trường Lôi Phạt** (`r3_ancient_battlefield`, tâm `169557, 29862`, `3900×3500`): Vũ khí gãy cắm đất cháy xém, phế tích tường thành đổ, hố thiên lôi.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r3_loiam_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền đá huyền thiết khắc mạch dẫn lôi & trụ đồng chống sét |
  | `macro_r3_thunder_crater_spires.png` | Macro Diorama | `1024×768` | `#00FF00` | Cụm hố thiên lôi cháy đen + đá nổi từ trường & tia sét tím-lam |
  | `macro_r3_lightning_crystal_grove.png` | Macro Diorama | `768×768` | `#00FF00` | Cụm rừng tinh thể lôi quang tím phát sáng + rễ cây hóa thạch |
  | `macro_r3_ancient_thunder_ruins.png` | Macro Diorama | `768×512` | `#FF00FF` | Phế tích chiến trường cổ, binh khí gãy cắm đá & bia đá nứt sét |

---

### ĐẠI LỤC 4 (`region_4`): THIÊN NGUYÊN VỰC (Hợp Thể · Lv.55–63)
- **Thông số kỹ thuật:**
  - `mapId`: `region_4_thien_nguyen_vuc` | Kích thước: **`34.736 × 31.320 px`** (`x: 203572..238308, y: 3989..35309`) | Thành: **Tiên Sơn Thành** (`cityRect: 219933, 19945, 720×580`) | Màu `#678c73` | Thời tiết: Cánh hoa (`petal`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Tiên Sơn Thành `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_immortal`, `bridge_jade`, `bldg_palace`, `landmark_huangshan_peak`, `landmark_zhangjiajie_pillars`, `env_tree_peach_blossom`, `env_tree_bamboo_grove`, `env_tree_spirit_luminous`, `env_octagonal_pavilion`, `env_wisteria_trellis`, `env_petal_carpet_pink`.
- **Điểm neo cố định (cấm đè kín):**
  - **Tiên Sơn Thành & NPC:** Tiên Sơn Các `(220243, 20025, 165×100)`, Tiên Thương Thiên Nguyên `(220083, 20365)`, Thương Hội Thiên Nguyên `(220213, 20365)`, Thợ Rèn Thiên Nguyên `(220293, 20365)`, Đan Sư Thiên Nguyên `(220453, 20365)`.
  - **4 NPC Ẩn:** `hn_jade_merchant` `(205092, 5069)` · `hn_royal_physician` `(205752, 5269)` · `hn_zither_courtesan` `(206312, 5669)` · `hn_antique_appraiser` `(205332, 5969)`.
  - **Sông & Thác & Cầu:** Suối Đào Tiên (`riv_r4_daotien`, rộng `84 px`, `(216093, 17135) → (224493, 23435)`), Thác Thiên Nguyên Tiên Sơn `(216093, 17135)`, 3 Cầu Ngọc (`(216731,17594)`, `(219906,20253)`, `(223391,22889)`).
  - **Bến Thuyền Biển:** `(225957, 9740)`, `(214652, 7521)`.
  - **Bãi quái chính:** Bạch Hổ Linh Thú, Linh Hạc Tiên, Kỳ Lân Non, Hư Không Kỳ Lân, Thiên Viên Kim Cang (48 bãi quái).
- **Quy hoạch 5 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Tiên Sơn Thành** (`219933, 19945`, `720×580`): Sân đá Bạch Ngọc, hoa đào nở rộ, lầu gác tiên gia.
  2. **Đồi Hoa Đào Tiên Cảnh** (`r4_flower_hill`, tâm `216193, 17435`, `3900×3200`): Biển hoa đào hồng rực, đình thưởng hoa, trà quán.
  3. **Rừng Trúc Tụ Linh** (`r4_bamboo_grove`, tâm `224093, 17635`, `3600×3100`): Rừng trúc ngọc phát linh quang, thạch bàn cờ vây.
  4. **Suối Tiên Thiên Nguyên** (`r4_spirit_spring`, tâm `217093, 23835`, `3600×3100`): Suối khoáng trắng hơi sương ấm, cầu ngọc, thác Hoàng Sơn – Trương Gia Giới.
  5. **Thánh Địa Linh Khí** (`r4_supernatural`, tâm `223693, 23735`, `3900×3300`): Cột đá bay tụ linh, cổ thụ phát sáng, đàn tế thượng cổ.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r4_tienson_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền sân đá trắng ngọc Tiên Sơn Thành rải cánh hoa đào |
  | `macro_r4_peach_paradise_grove.png` | Macro Diorama | `1024×768` | `#00FF00` | Cụm rừng đào tiên hồng phớt, đình mái ngọc & đường lát đá trắng |
  | `macro_r4_zhangjiajie_mist_peaks.png` | Macro Diorama | `768×1024` | `#FF00FF` | Cụm trụ đá Trương Gia Giới phủ thông cổ & sương tiên |
  | `macro_r4_spirit_sanctuary_altar.png` | Macro Diorama | `768×768` | `#FF00FF` | Thánh địa tụ linh có cột đá bay, vòng phù văn ngọc & linh thụ |

---

### ĐẠI LỤC 5 (`region_5`): SA MẠC (Nguyên Anh · Lv.28–36)
- **Thông số kỹ thuật:**
  - `mapId`: `region_5_sa_mac` | Kích thước: **`51.230 × 21.934 px`** (`x: 2200..53430, y: 70533..92467`) | Trấn: **Hoàng Sa Trấn** (`cityRect: 22747, 79955, 720×580`) | Màu `#c4a45e` | Thời tiết: Bão cát (`sand`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Hoàng Sa Trấn `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_desert`, `bridge_desert`, `prop_cactus`, `prop_palm`, `bldg_tent`, `bldg_ancient_ruins`, `portal_pyramid`, `env_ground_beach_sand`.
- **Điểm neo cố định (cấm đè kín):**
  - **Hoàng Sa Trấn & NPC:** Lều Sa Mạc `(22837, 80265, 120×75)`, Thương Nhân Sa Mạc `(22897, 80375)`, Thương Hội Sa Mạc `(23027, 80375)`.
  - **4 NPC Ẩn:** `hn_desert_trader` `(3880, 71873)` · `hn_retired_general` `(4740, 71653)` · `hn_spear_veteran` `(5120, 72513)` · `hn_storyteller` `(3580, 72473)`.
  - **2 Cổng Phó Bản:** `tomb` (*Cổ Mộ Hồn Thú*) tại `(25707, 78845)` · `pyramid` (*Hoàng Sa Kim Tự Tháp*, Lv.37) tại `(21007, 81895)`.
  - **Bến Thuyền Biển:** `(26209, 72461)`, `(43381, 91537)`.
  - **Bãi quái chính:** Bọ Cạp Hỏa Diễm, Giun Cát Khổng Lồ, Nhân Sư Cát Vàng, Hoàng Sa Cự Nhân (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Hoàng Sa Trấn (Trạm Thương Đoàn Lạc Đà)** (`22747, 79955`, `720×580`): Sân đất nện, lều vải đỏ-vàng, giếng nước, thảm dệt & chum gốm.
  2. **Cồn Cát Cháy Rực** (`r5_scorching_dunes`, tâm `18307, 82045`, `4800×3400`): Đụn cát gợn sóng vàng rực, vách đá sa thạch đỏ, xương rồng khổng lồ, cột đá cổ vùi cát.
  3. **Ốc Đảo Bích Thủy** (`r5_desert_oasis`, tâm `25707, 82095`, `2800×2300`): Hồ nước xanh ngọc giữa sa mạc, rặng chà là/dừa, đình nghỉ & trà quán.
  4. **Nghĩa Địa Cổ Long Cát** (`r5_ancient_battlefield`, tâm `27707, 77745`, `4100×3200`): Bộ xương rồng khổng lồ vùi nửa trong cát, tượng nhân sư đổ nát, phế tích thành cổ.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r5_hoangsa_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền gạch sa thạch & cát nén trạm thương đoàn Hoàng Sa Trấn |
  | `macro_r5_oasis_lagoon.png` | Macro Diorama | `1024×768` | `#FF00FF` | Cụm ốc đảo hồ nước ngọc, rừng cọ chà là, cỏ xanh & đá sa thạch |
  | `macro_r5_sand_dragon_skeleton.png` | Macro Diorama | `1024×768` | `#FF00FF` | Xương sườn & đầu rồng khổng lồ vùi cát + cột đền cổ gãy |
  | `macro_r5_red_canyon_ruins.png` | Macro Diorama | `768×512` | `#00FF00` | Vách đá sa thạch đỏ, xương rồng, cổng vòm kim tự tháp vùi cát |

---

### ĐẠI LỤC 6 (`region_6`): MA VỰC (Luyện Hư · Lv.46–54)
- **Thông số kỹ thuật:**
  - `mapId`: `region_6_ma_vuc` | Kích thước: **`25.816 × 50.178 px`** (`x: 60416..86232, y: 57745..107923`) | Trấn: **Huyết Ma Trấn** (`cityRect: 75403, 74239, 720×580`) | Màu `#3e2636` | Thời tiết: Tro tàn (`ember`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Huyết Ma Trấn `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_demon`, `bridge_iron`, `prop_bone_totem`, `prop_lava_rock`, `portal_blood_cavern`, `bldg_ancient_ruins`, `bldg_bandit_camp`.
- **Điểm neo cố định (cấm đè kín):**
  - **Huyết Ma Trấn & NPC:** Hắc Thương Ma Vực `(75553, 74659)`, Thương Hội Ma Vực `(75683, 74659)`.
  - **4 NPC Ẩn:** `hn_night_assassin` `(61976, 59025)` · `hn_bone_hermit` `(63096, 59265)` · `hn_silver_bounty` `(62536, 59885)` · `hn_tavern_brawler` `(61756, 59625)`.
  - **2 Cổng Phó Bản:** `hall` (*Hồn Điện Tổng Đàn*) tại `(73363, 72879)` · `blood_cavern` (*Huyết Hải Ma Quật*, Lv.46) tại `(77713, 76579)`.
  - **Bến Thuyền Biển:** `(72386, 62449)`, `(78610, 58727)`, `(68339, 67850)`.
  - **Bãi quái chính:** Ác Quỷ Sừng Đỏ, Chó Địa Ngục Ba Đầu, Ma Tướng Dung Nham, Huyết Hải Ma Tôn, Cốt Hoàng Bất Diệt (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Huyết Ma Trấn (Chợ Đen Ma Tu)** (`75403, 74239`, `720×580`): Sân đá bazan đen, đuốc ma lửa đỏ, cờ đen rách.
  2. **Khe Dung Nham Hỏa Ngục** (`r6_lava_rift`, tâm `72963, 70329`, `3900×3800`): Nham thạch chảy đỏ cam nứt đất, đá hắc diệu nhọn, cầu sắt đen.
  3. **Đầm Huyết Chướng** (`r6_toxic_swamp`, tâm `78863, 78129`, `3700×3500`): Ao huyết thủy sủi bọt đỏ thẫm, cây khô xương trắng, cột vật tổ ma tộc.
  4. **Cổ Chiến Trường Ma Sát** (`r6_ancient_battlefield`, tâm `72863, 78629`, `3900×3600`): Cánh đồng đại đao & xương khổng lồ, doanh trại ma quân, tường thành cháy.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r6_huyetma_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền đá bazan đen nứt mạch lửa đỏ của Chợ Đen Huyết Ma Trấn |
  | `macro_r6_lava_fissure_spire.png` | Macro Diorama | `1024×768` | `#00FF00` | Cụm khe nứt dung nham cam-đỏ, vách đá núi lửa đen & mỏm nhọn |
  | `macro_r6_blood_marsh_totem.png` | Macro Diorama | `768×768` | `#00FF00` | Đầm huyết thủy đỏ thẫm, cây chết trơ cành & cột xương ma tộc |
  | `macro_r6_demon_battlefield.png` | Macro Diorama | `768×512` | `#00FF00` | Phế tích chiến trường ma sát, đại đao gãy, cờ rách & hố lửa âm ỉ |

---

### ĐẠI LỤC 7 (`region_7`): ĐỊA THÂM UYÊN (Hợp Thể · Lv.55–63)
- **Thông số kỹ thuật:**
  - `mapId`: `region_7_dia_tham_uyen` | Kích thước: **`32.924 × 35.811 px`** (`x: 107889..140813, y: 59513..95324`) | Thành: **U Minh Thành** (`cityRect: 122147, 81792, 720×580`) | Màu `#1b2036` | Thời tiết: Sương u minh (`mist`).
  - Kiến trúc: **`MACRO_DIORAMA`** (U Minh Thành `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_abyss`, `bridge_iron`, `prop_abyss_crystal`, `prop_ancient_bones`, `portal_nether_valley`, `env_spirit_crystal_glow`, `env_dungeon_ruin_pillar`.
- **Điểm neo cố định (cấm đè kín):**
  - **U Minh Thành:** `cityRect: (122147, 81792, 720×580)`.
  - **4 NPC Ẩn:** `hn_thunder_warden` `(109509, 60873)` · `hn_prodigy_swordsman` `(110409, 60653)` · `hn_iron_constable` `(110129, 61573)` · `hn_mystery_beggar` `(109209, 61653)`.
  - **Cổng Phó Bản Ẩn:** `nether_valley` (*U Minh Hoàng Tuyền Cốc*, Lv.55) tại `(124957, 80532)`.
  - **Bến Thuyền Biển:** `(122386, 63193)`, `(137918, 75349)`, `(128093, 91505)`.
  - **Bãi quái chính:** U Minh Ảnh Ma, Khô Lâu Chiến Sĩ, Hắc Long Địa Ngục, Thâm Uyên Cửu Đầu Xà, U Minh Tử Thần (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **U Minh Thành** (`122147, 81792`, `720×580`): Sân đá xanh đen khắc ấn trấn hồn, đèn lồng u hỏa lam-lục.
  2. **U Cốc Độc Vụ** (`r7_toxic_swamp`, tâm `118707, 85182`, `3900×3400`): Hố sương u minh, cây khô phát ánh ma trơi xanh lam, di tích bia mộ cổ.
  3. **Rừng Tinh Thể Hắc Diệu** (`r7_crystal_forest`, tâm `126407, 79182`, `4100×3500`): Cột hắc diệu thạch xen pha lê tím-xanh đậm phát sáng lạnh.
  4. **Vực Xương Bất Diệt** (`r7_ancient_battlefield`, tâm `125307, 85782`, `3800×3400`): Rừng xương cổ thú khổng lồ, cổng đá Hoàng Tuyền, xích sắt cổ.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r7_uminh_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền đá U Minh Thành xanh thẫm khắc ấn trận & bậc đá mòn |
  | `macro_r7_obsidian_crystal_grove.png` | Macro Diorama | `1024×768` | `#00FF00` | Rừng tinh thể hắc diệu đen-tím & lam lạnh vươn lên từ khe vực |
  | `macro_r7_nether_bone_graveyard.png` | Macro Diorama | `768×768` | `#FF00FF` | Vực xương cổ thú khổng lồ, bia đá cổ & đèn ma trơi xanh |
  | `macro_r7_abyss_mist_ruins.png` | Macro Diorama | `768×512` | `#FF00FF` | Cổng đá Hoàng Tuyền sứt mẻ quấn xích sắt & sương u minh |

---

### ĐẠI LỤC 8 (`region_8`): BĂNG VỰC (Đại Thừa · Lv.64–72)
- **Thông số kỹ thuật:**
  - `mapId`: `region_8_bang_vuc` | Kích thước: **`45.899 × 32.100 px`** (`x: 151085..196984, y: 68867..100967`) | Thành: **Hàn Băng Thành** (`cityRect: 174521, 79227, 720×580`) | Màu `#a4cce0` | Thời tiết: Tuyết rơi (`snow`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Hàn Băng Thành `720×580` dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_snow`, `bridge_ice`, `prop_tree_snow`, `prop_snow_pine_giant`, `prop_snow_cabin`, `portal_ice_palace`, `bldg_tent`, `bldg_inn`, `env_tree_ancient_pine`.
- **Điểm neo cố định (cấm đè kín):**
  - **Hàn Băng Thành & NPC:** Lều Băng Vực `(174611, 79537, 120×75)`, Hành Thương Băng Vực `(174671, 79647)`, Thương Hội Băng Vực `(174801, 79647)`.
  - **4 NPC Ẩn:** `hn_ice_swordswoman` `(152825, 70187)` · `hn_snow_hunter` `(153665, 70347)` · `hn_stone_artisan` `(153145, 70987)` · `hn_autumn_monk` `(152425, 70847)`.
  - **Cổng Phó Bản Ẩn:** `ice_palace` (*Hàn Băng Tuyệt Cung*, Lv.64) tại `(172581, 81267)`.
  - **Sông & Thác & Cầu:** Hàn Băng Hà (`riv_r8_bangha`, rộng `82 px`, `(170481, 77717) → (179681, 80717)`), Thác Hàn Băng Tuyết Sơn `(170481, 77717)`, 3 Cầu Băng (`(172225,80173)`, `(178174,81350)`, `(172881,80779)`).
  - **Bến Thuyền Biển:** `(175389, 68915)`, `(196601, 86613)`, `(165659, 78575)`.
  - **Bãi quái chính:** Tuyết Lang, Gấu Băng Khổng Lồ, Băng Phượng Tinh Anh, Hàn Băng Cự Thần (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Hàn Băng Thành** (`174521, 79227`, `720×580`): Sân đá xanh phủ tuyết viền, chậu than hồng sưởi ấm, cờ lam-trắng.
  2. **Làng Tuyết Hộ Lửa** (`r8_snow_village`, tâm `172081, 76917`, `3200×2700`): Nhà gỗ mái dày tuyết, ống khói tỏa khói ấm, đống củi & ánh đèn vàng cửa sổ.
  3. **Tuyết Sơn Băng Nguyên** (`r8_frozen_tundra`, tâm `170281, 81717`, `4600×3500`): Rừng thông cổ phủ tuyết trắng, vách núi băng xanh, miếu tuyết cổ.
  4. **Hồ Băng Ngàn Năm & Thác Đóng Băng** (`r8_frozen_lake`, tâm `178681, 81917`, `3800×3100` + thác `170481, 77717`): Mặt hồ băng nứt pha lê phản chiếu, khối băng trụ khổng lồ, thác nước đóng băng nửa dòng.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r8_hanbang_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền đá lạnh & tuyết nén Hàn Băng Thành có hố lửa sưởi |
  | `macro_r8_snow_village_hearth.png` | Macro Diorama | `768×512` | `#FF00FF` | Cụm nhà gỗ mái tuyết dày ánh cửa sổ vàng ấm, hàng rào gỗ & thông tuyết |
  | `macro_r8_frozen_waterfall_glacier.png` | Macro Diorama | `1024×768` | `#FF00FF` | Thác băng đóng cứng xanh ngọc, cột băng pha lê & mặt hồ băng nứt |
  | `macro_r8_snow_pine_ruins.png` | Macro Diorama | `768×768` | `#FF00FF` | Rừng thông tuyết cổ thụ, di tích trụ đá đóng băng & cờ rách |

---

### ĐẠI LỤC 9 (`region_9`): THẦN VỰC HỖN NGUYÊN (Độ Kiếp Kỳ · Lv.73–81 · Cổng Phi Thăng)
- **Thông số kỹ thuật:**
  - `mapId`: `region_9_than_vuc_hon_nguyen` | Kích thước: **`34.123 × 42.907 px`** (`x: 209401..243524, y: 57194..100101`) | Điện: **Hỗn Nguyên Thần Điện** (`cityRect: 222922, 75979, 720×580`) | Màu `#382557` | Thời tiết: Thần quang (`divine`).
  - Kiến trúc: **`MACRO_DIORAMA`** (Hỗn Nguyên Thần Điện `720×580` + khu Phi Thăng Đài dùng **`CHUNKED_MAP`** mini).
  - Asset hiện có: `tile_divine`, `bridge_jade`, `bldg_bell_tower`, `prop_divine_pillar`, `prop_ascension_altar`, `env_tree_spirit_luminous`, `env_spirit_crystal_glow`, `env_dungeon_ruin_pillar`.
- **Điểm neo cố định (cấm đè kín):**
  - **Hỗn Nguyên Thần Điện:** `cityRect: (222922, 75979, 720×580)`, Hỗn Nguyên Lâu `(223232, 76059, 165×100)`.
  - **Phi Thăng Đài — Cổng Lên Thánh Thiên Giới (`ASCENSION_ALTAR`):** `(225132, 74819, r=86)` (điểm nhấn lịch sử Endgame — cấm che khuất!).
  - **4 NPC Ẩn:** `hn_blind_seer` `(210981, 58454)` · `hn_shaolin_monk` `(211861, 58374)` · `hn_chess_master` `(212161, 59174)` · `hn_blind_swordsaint` `(210881, 59334)`.
  - **Bến Thuyền Biển:** `(231260, 58864)`, `(211857, 87285)`, `(217948, 64829)`.
  - **Bãi quái chính:** Thần Thú Hỗn Độn, Thiên Sứ Cổ Đá, Cổ Long Vạn Năm, Hỗn Độn Thần Phượng, Tinh Thần Thái Cổ Long (48 bãi quái).
- **Quy hoạch 4 tiểu hệ sinh thái & PNG cần họa sĩ vẽ:**
  1. **Hỗn Nguyên Thần Điện & Phi Thăng Đài** (`x: 222700..225500, y: 74500..76700`): Thềm đá cẩm thạch tím-vàng kim, trụ thiên giới cổ, bệ Phi Thăng phát cột sáng lên trời.
  2. **Thần Lâm Hỗn Nguyên** (`r9_supernatural`, tâm `219882, 72869`, `4100×3600`): Cổ thụ ngân hà lá tím-lam phát ánh sao, đá nổi không trọng lực.
  3. **Rừng Tinh Thể Huyền Quang** (`r9_crystal_forest`, tâm `226882, 73169`, `3900×3500`): Cụm pha lê vàng kim & thạch anh tím cỡ lớn, cổ đàn khắc tinh đồ.
  4. **Cổ Chiến Trường Thần Ma** (`r9_ancient_battlefield`, tâm `226082, 80069`, `4100×3500`): Tượng thiên sứ đá vỡ khổng lồ, thần kiếm dài hàng trăm mét gãy nửa, vết rạn không gian.

  | Tên file PNG đề xuất | Loại | Kích thước | Nền tách màu | Mô tả nội dung vẽ |
  | --- | --- | --- | --- | --- |
  | `map_r9_honnguyen_768x640.png` | Nền `CHUNKED_MAP` | `768×640` | **KHÔNG** (Full-bleed) | Nền Thần Điện khảm tinh đồ vàng kim trên đá tím vũ trụ |
  | `macro_r9_ascension_altar_plaza.png` | Macro Diorama | `1024×1024` | `#00FF00` | Quần thể Phi Thăng Đài bậc đá tròn, 6 cột thần long & phù văn vàng |
  | `macro_r9_astral_spirit_grove.png` | Macro Diorama | `768×768` | `#00FF00` | Rừng thần thụ ánh sao tím-vàng, đá bay lơ lửng & hoa pha lê |
  | `macro_r9_god_demon_relics.png` | Macro Diorama | `1024×768` | `#00FF00` | Tượng cổ thần vỡ nửa, cự kiếm cắm đất & khe rạn tinh vân tím |

---

## PHẦN 3: THỨ TỰ ƯU TIÊN CÁC ĐỢT VẼ & GHÉP (`LOT 1 → LOT 7`)

Xếp hạng ưu tiên theo **lưu lượng thời gian người chơi thực tế** (từ giây đầu tiên vào game → cày cuốc hằng ngày → khám phá 10 Đại Lục → Endgame Phi Thăng):

| Đợt | Khu vực mục tiêu | Kiến trúc | Số lượng file PNG mới | Lý do ưu tiên |
| :---: | --- | --- | :---: | --- |
| **Lot 1** | **Thiên Thành** (`1600×1600`) + **Thảo Nguyên** (`region_0`: Làng Thanh Khê, Đồi Hoa, Bích Khê, Hắc Lâm, Bờ Biển) | `CHUNKED_MAP` + `MACRO_DIORAMA` | `11` | **100% người chơi** sinh ra, giao dịch, tỉ thí, làm nhiệm vụ và quay về đây mỗi ngày — tạo ấn tượng đầu tiên quyết định giữ chân người chơi. |
| **Lot 2** | **Gia Viên Cá Nhân** (`2200×1600`) + **Sơn Môn Bản Môn** (`2800×2000`) | `CHUNKED_MAP` | `8` | 2 bản đồ riêng cỡ vừa người chơi ghé hằng ngày (trồng trọt, câu cá, luyện đan, sinh hoạt Sơn Môn), dễ đạt độ đẹp "ảnh nền Ghibli" nhất vì bố cục cố định 100%. |
| **Lot 3** | **100 Bí Cảnh — 5 Chủ Đề Phổ Biến Nhất** (`ice_palace`, `fire_cavern`, `ancient_tomb`, `dragon_abyss`, `poison_valley`) | `CHUNKED_MAP` (Boss Room) + `MACRO_DIORAMA` | `15` | Hoạt động PvE chủ lực kiếm Linh Thạch, Kim Cương Boss 20% & Bí Kíp cực hiếm — nâng tầm trải nghiệm đi Phó Bản ngay lập tức cho 50/100 Bí Cảnh. |
| **Lot 4** | **100 Bí Cảnh — 5 Chủ Đề Còn Lại** (`thunder_pool`, `sword_grave`, `sky_ruins`, `beast_forest`, `demon_rift`) | `CHUNKED_MAP` (Boss Room) + `MACRO_DIORAMA` | `15` | Hoàn thiện đồng bộ 100/100 Bí Cảnh không còn phòng tối lặp sàn. |
| **Lot 5** | **Đại Lục Trung Cấp (`region_1` Rừng Tai Ương · `region_2` Thủy Động · `region_5` Sa Mạc)** | `MACRO_DIORAMA` + 3 Trấn `CHUNKED_MAP` | `12` | Giai đoạn Trúc Cơ → Kim Đan → Nguyên Anh (Lv.10–36), nơi người chơi bắt đầu ra khơi khám phá bản đồ mở. |
| **Lot 6** | **Đại Lục Cao Cấp (`region_3` Lôi Vực · `region_6` Ma Vực · `region_7` Địa Thâm Uyên · `region_4` Thiên Nguyên Vực)** | `MACRO_DIORAMA` + 4 Trấn `CHUNKED_MAP` | `16` | Giai đoạn Hóa Thần → Luyện Hư → Hợp Thể (Lv.37–63), tạo độ tương phản thị giác mạnh giữa Lôi/Ma/Thâm Uyên và Tiên Cảnh Thiên Nguyên. |
| **Lot 7** | **Endgame (`region_8` Băng Vực · `region_9` Thần Vực Hỗn Nguyên · `celestial_realm` Thánh Thiên Giới)** | `MACRO_DIORAMA` + `CHUNKED_MAP` (5 Đảo Nổi) | `15` | Giai đoạn Đại Thừa → Độ Kiếp → Phi Thăng Chân Tiên (Lv.64–112), khép lại toàn bộ thế giới với đỉnh cao mỹ thuật Thánh Thiên Giới. |

> **Tổng cộng toàn lộ trình 7 Đợt:** **`92` tài nguyên lớn chuyên sâu** (kết hợp cùng **`36` sprite môi trường `v2.17.0`** + **`169` kiến trúc/đạo cụ gốc** đã có sẵn trong `assets/sprites/`), phủ kín 100% không gian của **Thiên Thành, Gia Viên, Sơn Môn, Thánh Thiên Giới, 100 Bí Cảnh và cả 10 Đại Lục**.

