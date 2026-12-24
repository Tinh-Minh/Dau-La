# Báo Cáo Đợt Nâng Cấp 1 — Hệ Sinh Thái Đa Tầng, Công Trình Thế Giới & Khí Hậu Đồng Bộ (v1.8.4)

- **Ngày hoàn thành:** 2026-12-24
- **Phiên bản phát hành:** `v1.8.4` (`shellCache: dtdl-shell-v13`, `runtimeCache: dtdl-runtime-v8`)
- **Nhánh làm việc:** `feat/upgrade1-living-biomes-weather` → gộp sạch về `main`

---

## 1. Pha 1 — Hệ Sinh Thái Đa Tầng, Sông Suối Nội Địa, Công Trình & Tài Nguyên Ảnh

### 1.1. 32 Tiểu Hệ Sinh Thái (Sub-Biomes) lồng trong 10 Lục Địa (`js/config/worldData.js`)
- Sinh **100% thuần tất định từ `WORLD_SEED = 20260418`** (mọi người chơi nhìn thấy giống hệt nhau).
- **Lục địa Khởi Đầu (*Thảo Nguyên*, Region 0):**
  - `r0_village_terrace` (*Làng Thanh Khê & Ruộng Bậc Thang*, `dangerTier 1`): ruộng bậc thang nung vào chunk, cụm nhà dân thôn quê, trà quán ven đường.
  - `r0_flower_hill` (*Đồi Hoa Linh Điệp*, `dangerTier 1`): thảm hoa rực rỡ (`prop_flower_meadow`, `prop_flowers`, `prop_peach`), cánh hoa bay, buff `+22%` hồi MP & Tu Luyện.
  - `r0_river_valley` (*Thung Lũng Bích Khê*, `dangerTier 1`): sông *Sông Thanh Khê* uốn lượn kèm cầu gỗ đi bộ qua được và đình vọng giang.
  - `r0_dark_forest` (*Rừng Rậm Hắc Lâm*, `dangerTier 3`): tán cây cổ thụ dày, ánh sáng lọc qua lá, tập trung bãi Hung Thú Tinh Anh, trại sơn tặc & phế tích cổ đàn.
- **9 Lục Địa còn lại (28 Tiểu Khu):** Bao phủ trọn vẹn *Đầm Lầy Độc Chướng, Rừng Cổ Thụ, Rừng Trúc, Hồ Linh Tuyền, Đầm Sen, Động Tinh Thể, Bình Nguyên Lôi Tích Điện, Rừng Tinh Thể, Cổ Chiến Trường, Đồi Hoa Đào, Thánh Địa Linh Khí, Cồn Cát Cháy Rực, Ốc Đảo Bích Thủy, Khe Dung Nham, Tuyết Sơn Băng Nguyên, Hồ Băng Ngàn Năm, Làng Tuyết Hộ Lửa*.

### 1.2. Hệ Thống Nước Nội Địa, Công Trình Thế Giới & Bãi Quái Phân Tầng
- **5 Sông Nội Địa (`RIVERS`) & 7 Cầu Qua Sông (`RIVER_BRIDGES`):** Đi bộ qua cầu mượt mà (`isPointOnRiverBridge`), ranh giới sông chặn đi bộ trượt bờ mượt tương tự bờ biển (`game.js`), hỗ trợ giải nhiệt khi lại gần (`isNearFreshWater`).
- **108 Công Trình Thế Giới (`WORLD_LANDMARKS`) & 28 Bến Thuyền Ven Biển (`COASTAL_PIERS`):** Nhà dân, quán trọ ven đường, trà quán, miếu cổ, tháp canh biên ải, di tích đổ nát, doanh trại sơn tặc, đình ven sông. Kiểm chứng tự động `0` công trình nằm ngoài biển, `0` đè thành/NPC/cổng bí cảnh/sông hồ.
- **Cảnh quan dày dặn & 480 Bãi Quái Phân Tầng (`monsterCamps.js`):** `915` vật thể cản + `2.571` chi tiết mặt đất chọn theo Tiểu Khu; giữ nguyên `48` bãi/lục địa (`480` tổng), gắn `subBiomeId`, `subBiomeName`, `dangerTier (1..3)` (`126` bãi cấp nguy hiểm cao tập trung Tinh Anh).

### 1.3. 10 Sprite Mới (Tách Nền Sạch 4/4 Góc `alpha = 0`)
- **Tạo bằng Nano Banana (`gemini-nano-banana-3`):** `bldg_village_cottage.png` (`264×238`, flood-fill tách nền `#FF00FF` + khử halo).
- **9 Sprite còn lại** (`bldg_ancient_shrine`, `bldg_watchtower`, `bldg_ancient_ruins`, `bldg_bandit_camp`, `prop_boat_pier`, `prop_flower_meadow`, `prop_swamp_tree`, `prop_spirit_crystal`, `prop_ancient_bones`): do máy chủ `gemini-nano-banana-3` trả `HTTP 503 No capacity available`, đã thiết kế thủ công dạng pixel-art 16/32-bit bằng Python Pillow có viền tối & phối màu đa lớp, kiểm định trực quan bằng contact sheet và script pixel (`4/4` góc `alpha = 0`, `rgb_std > 10`), đăng ký đầy đủ 10/10 vào `SPRITE_KEYS` và preload trong `js/core/assetLoader.js`.

---

## 2. Pha 2 — Khí Hậu & Hiệu Ứng Môi Trường Đồng Bộ 100% + Tối Ưu 60 FPS

- **Module trung tâm:** `js/systems/biomeWeather.js` tính thuần tất định từ `getSyncedWorldNowMs()` + `WORLD_SEED` + `getSubBiomeAt(x, y)`.
- **Các hiệu ứng gameplay thật đã nối vào `game.js` & `khinhCong.js`:**
  1. **Bão Sấm Sét & Sét Đánh Thật (`lightning_storm`):** Vòng cảnh báo tích điện `1.5s` (`LIGHTNING_RADIUS = 78px`) đồng bộ tọa độ giữa mọi người chơi cùng khu vực; né kịp không mất máu, trúng sét nhận sát thương Lôi + tê liệt `0.8s` (`P.shockTimer`) kèm hiệu ứng tia điện quanh nhân vật (cả quái vật trong vùng nổ cũng trúng sét).
  2. **Nắng Nóng, Rung Nhiệt & Ảo Ảnh (`heat_wave`):** Tại Sa Mạc/Khe Dung Nham ngoài trời: `+35%` hao Khinh Công, `-28%` hồi Nội Lực, sóng nhiệt rung màn hình & ảo ảnh sa mạc; lại gần Ốc Đảo/Sông/Hồ/Thành/Đan sẽ hóa giải (`oasis_cool`).
  3. **Băng Giá & Bão Tuyết (`frost_chill`):** Viền sương lạnh dịu mắt + làm chậm `-17%` đến `-24%` tốc chạy ngoài trời ở Băng Vực; đứng gần Thành/Nhà Dân/Làng Tuyết/Đan được giữ ấm (`warm_shelter`).
  4. **Độc Chướng Đầm Lầy (`toxic_miasma`):** Sương độc bốc lên, rút nhẹ khí huyết theo giây (không gây chết, dừng ở `1 HP`); kháng hoàn toàn khi `CON >= 35` / vào Thành / uống Đan.
  5. **Linh Khí Đồi Hoa / Linh Tuyền / Thánh Địa (`spirit_aura`):** Cánh hoa bay / linh quang + `+22%..+35%` hồi Nội Lực & tốc độ Tu Luyện thiền định.
- **Tối ưu hiệu năng 60 FPS (`js/render/renderer.js`):** Nung Sub-Biome, họa tiết ruộng/hoa/tán rừng/đầm lầy/dung nham và toàn bộ Sông + Cầu trực tiếp vào offscreen chunk `512×512`; thêm lưới băm không gian `1024px` (`querySpatialGrid`) cho `G.props` & `G.groundDetails`.
- **Huy Hiệu Môi Trường Vàng Kem WCAG AAA (`js/render/hud.js`):** Hiển thị gọn gàng trên cả HUD PC & Mobile (nền `#FFFBE2`, chữ mực đậm `#1D1409`, viền đổi theo mức nguy hiểm), hỗ trợ rê chuột (PC) / chạm (Mobile & PC) để xem chi tiết hiệu ứng.

---

## 3. Pha 3 — Kết Quả Kiểm Chứng [Đã xác minh]

| Hạng mục kiểm chứng | Kết quả |
|---|---|
| Pixel audit 10 sprite PNG mới (4/4 góc `alpha = 0`, `rgb_std > 10`) | **PASS (10/10)** |
| `node --check` toàn bộ `js/**/*.js`, `sw.js`, `scripts/**/*.mjs`, `tests/*.mjs` | **PASS (110/110 file, 0 lỗi)** |
| `tests/upgrade1_biomes_weather.test.mjs` (7 nhóm Sub-Biome, Sông/Cầu, 108 Landmark, 480 Bãi Quái, Sprite, Modifier Lạnh/Nóng/Độc/Linh Khí, Sét 1.5s + 2-Client Sync) | **PASS (7/7)** |
| Toàn bộ các bộ Node test hồi quy trong `tests/*.mjs` | **PASS (13/13 suites)** |
| Chrome thật `tests/browser_e2e_full.mjs` (10 cụm PC `1280×720` & Mobile `844×390`, 1.792 text nodes WCAG, 0 ảnh gãy, 0 console/HTTP error) | **PASS (10/10)** |
| Chrome thật 2 Tab `tests/browser_2tab_sync_auth_map.test.mjs` (Local & Cloudflare Pages Live) | **PASS (`driftSec: 0`, `brokenImgs: []`)** |

---

## 4. Chủ Động Bổ Sung Để Hoàn Thiện (`@game-art-craftsman`)
- **Hiển thị Sub-Biome, Sông & Cầu đồng bộ trên cả Bản Đồ Thế Giới (`worldMap.js`) lẫn Radar Minimap (`hud.js`):** Người chơi dễ dàng định hướng tìm Đồi Hoa, Làng Thanh Khê, Rừng Rậm Hắc Lâm, cầu qua sông hay Ốc Đảo từ xa.
- **Trượt bờ sông tự nhiên khi đi bộ:** Nhân vật không thể đi xuyên sông nội địa mà phải bước qua cầu gỗ/ngọc/băng hoặc dùng Khinh Công/Thú Bay.
- **Chạm/Click trực tiếp Huy Hiệu Môi Trường trên PC & Mobile:** Ngoài tooltip rê chuột trên PC, chạm trực tiếp vào huy hiệu môi trường sẽ báo chi tiết hiệu ứng khí hậu và cách hóa giải.
- **Tia điện giật quanh nhân vật khi dính Sét (`P.shockTimer > 0`):** Cung cấp phản hồi thị giác rõ rệt trong `0.8s` tê liệt.
