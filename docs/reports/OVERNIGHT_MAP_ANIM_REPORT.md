# BÁO CÁO XUYÊN ĐÊM: CÁCH LY MAP RIÊNG · MINIMAP RADAR · BẢN ĐỒ BIỂN LỚN GENSHIN · KHINH CÔNG & HOẠT ẢNH NANO BANANA

- **Nhánh Git:** `feat/map-sea-anim-fix` (tạo sạch từ mốc `v1.6.0` `7f2a9dc`, **chưa push lên GitHub**, không đụng `desktop/`, `mobile/`, hay SQL RPC Supabase)
- **Các mốc Commit Checkpoint theo từng Pha:**
  - **Pha 1 (`ad934b7`):** `fix(phase1): isolate private maps 100% from overworld guards/combat and clear wanted/aggro on death & transitions`
  - **Pha 2 (`c81af72`):** `feat(phase2): player-centered radar minimap for both PC and Mobile across all maps`
  - **Pha 3 (`e772baf`):** `feat(phase3): Genshin-style organic coastlines, sandy beaches, Great Ocean straits & safe-shore save migration`
  - **Pha 4 (`78b3309`):** `feat(phase4): Khinh Cong & Flying Mount sea crossing, Nano Banana flight & 4-frame walk sprites, real stride animation`
  - **Pha 5 (commit chốt cuối trên nhánh):** `test(phase5): add map_sea_anim overnight tests, extend Chrome E2E, bump sw cache & add report`

---

## 1. DANH SÁCH FILE ĐÃ SỬA / TẠO MỚI THEO TỪNG PHA

- **Pha 1 (Cách ly map riêng & Lính Canh):**
  - `js/core/game.js`: Thêm `G.clearCrimeAndAggro()`, chặn sát thương/truy nã trong `G.hurtEnemy` khi `G.inHomestead || G.inSect`, đóng băng vòng lặp AI `G.E`, va chạm đạn `G.B`, nhặt thảo dược `G.H`, và kiểm tra địch thiền khi ở map riêng; gọi `clearCrimeAndAggro()` khi chết hồi sinh và vào/ra Bí Cảnh.
  - `js/systems/combat.js`: Thêm `getCombatEnemies(G)` trả `[]` khi ở Gia Viên / Sơn Môn và chặn `tryDamageRemotePlayers` trong map riêng.
  - `js/systems/homestead.js`, `js/systems/sectSystem.js`, `js/systems/celestialRealm.js`: Gọi `G.clearCrimeAndAggro?.()` ở cả chiều vào lẫn chiều ra.
  - `js/entities/companion.js`, `js/systems/companionTrain.js`: Chặn đồng hành & đệ tử nhắm mục tiêu `G.E` ngoài Đại Lục khi ở trong Gia Viên / Sơn Môn.
- **Pha 2 (Minimap Radar bám tâm nhân vật):**
  - `js/render/hud.js`: Thay Minimap ép toàn cảnh cũ ở cả `drawHUD` (PC) và `drawMobileHUD` (Mobile) bằng hàm hợp nhất `drawPlayerRadarMinimap()` bám sát tâm `(P.x, P.y)` với tỷ lệ đều (0 `NaN`, 0 méo hình), hiển thị bờ biển/bãi cát, sông, đường đi, thành trì, NPC, quái/boss, cổng Bí Cảnh, Địa Mạch, người chơi online và mũi tên dẫn đường nhiệm vụ.
- **Pha 3 (Bản đồ Đại Lục Biển Lớn kiểu Genshin):**
  - `js/config/constants.js`: Mở rộng eo biển giữa các khu vực `SEA_CHANNEL_W = 960` (`CHASM_W = 960`), giữ nguyên `ZONE_W = 29,700` và `ZONE_H = 19,800`.
  - `js/config/worldData.js`: Xóa khe vực tối & cầu cố định (`CHASM_RECTS = []`, `BRIDGES = []`, `BRIDGE_RAILS = []`); xây dựng bờ biển uốn lượn hữu cơ `landPoly` cho 10 lục địa, **34 đảo nhỏ vệ tinh (`SEA_ISLETS`)**, hàm O(1) `getSeaZoneAt`, `isPointInDeepSea`, `isPointInAnyWater`, `findNearestSafeShore`.
  - `js/render/renderer.js` & `js/render/worldMap.js`: Thay nền khe vực tối bằng Biển Lớn xanh thẳm, nước nông xanh ngọc, bãi cát vàng có đá/san hô ven bờ, bọt sóng chuyển động theo viewport và quần đảo trên cả map thực tế lẫn Bản Đồ Lớn (`Tab`/`M`).
  - `js/core/saveSystem.js`, `js/systems/monsterCamps.js`, `js/systems/portalManager.js`, `js/systems/spiritVein.js`, `js/entities/enemy.js`: Đảm bảo 100% thành, NPC, Địa Mạch, cổng Bí Cảnh và 480 bãi quái nằm trên đất liền; tự động dịch save cũ lỡ rơi vào Biển Sâu lên bãi biển an toàn gần nhất.
- **Pha 4 (Vượt Biển Khinh Công/Thú Bay & Hoạt ảnh mới):**
  - `js/systems/khinhCong.js` *(file mới)*: Toàn bộ cơ chế Khinh Công (năng lượng `0..100`, kích hoạt tối thiểu `22%`, tiêu hao khi bay qua biển, hồi phục khi đứng đất liền/thiền, Gió Cứu Hộ đưa về bờ an toàn khi cạn năng lượng giữa biển) và `enforceDeepSeaShorelineBlock` (trượt mượt ven bờ + thông báo cho người đi bộ & Thú Dưới Đất).
  - `js/systems/mounts.js`, `js/entities/player.js`, `js/core/saveSystem.js`, `js/core/input.js`, `js/systems/combat.js`, `js/core/game.js`, `js/render/hud.js`, `game.html`, `css/mobile-ui.css`: Gắn rõ cờ `canFly: true/false` cho 10 Thú Cưỡi, chặn đáp thú giữa Biển Sâu, thêm phím tắt **`V`** (PC) + nút tròn **`Khinh`** (Mobile `#R`) + thanh Năng Lượng Khinh Công trên HUD PC & Mobile, lưu/tải an toàn `khinhCong` qua `F5`.
  - `js/core/assetLoader.js` & `js/render/renderer.js`: Đăng ký 4 sprite Nano Banana mới, gỡ bỏ hoàn toàn hiệu ứng "người giấy lắc nghiêng + nhảy cà tưng", thay bằng hoạt ảnh 4 khung bước chân thật (`walk_outfit_male`/`female`) và lớp chân bước luân phiên trái/phải mượt mà cho các trang phục bậc cao/NPC/đệ tử dùng sprite 1 khung, đồng bộ điểm neo vũ khí.
- **Pha 5 (Kiểm chứng & Cache):**
  - `sw.js`: Nâng khóa cache PWA lên `dtdl-shell-v7` / `dtdl-runtime-v6`.
  - `tests/map_sea_anim.overnight.test.mjs` *(file mới)* & `tests/browser_e2e_full.mjs`: Kiểm chứng đầy đủ cả Node ESM lẫn trình duyệt Google Chrome thật.

---

## 2. DANH SÁCH 4 ẢNH NANO BANANA ĐÃ TẠO & KIỂM ĐỊNH PIXEL `[Đã xác minh]`

Tất cả 4 ảnh được tạo bằng **Nano Banana** theo đúng Art Bible Pixel-Art 2D top-down 3/4, tách nền `#FF00FF` sạch viền (anti-halo despill) và căn chuẩn từng khung hình:

| File đã lưu trong `assets/sprites/` | Kích thước | Khung hình | Pixel đục | 4 góc alpha | Pixel magenta sót | Độ lệch chuẩn màu (`std`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `khinh_cong_male.png` | `160×160` | 1 (bay ngự phong nam) | `8,434 / 25,600` | `0, 0, 0, 0` | **`0`** | `63.88` |
| `khinh_cong_female.png` | `160×160` | 1 (bay ngự phong nữ) | `8,432 / 25,600` | `0, 0, 0, 0` | **`0`** | `64.97` |
| `walk_outfit_male.png` | `640×160` | 4 khung (`160×160`/khung) | `23,249 / 102,400` | `0, 0, 0, 0` | **`0`** | `67.52` |
| `walk_outfit_female.png` | `640×160` | 4 khung (`160×160`/khung) | `24,158 / 102,400` | `0, 0, 0, 0` | **`0`** | `68.79` |

- Đối chiếu `SPRITE_KEYS` trong `js/core/assetLoader.js` vs thư mục `assets/sprites/`: **`911 / 911`** khớp tuyệt đối (`0` thiếu, `0` sai hoa/thường, `0` file dư).

---

## 3. SO SÁNH KÍCH THƯỚC BẢN ĐỒ TRƯỚC & SAU (TUYỆT ĐỐI KHÔNG THU NHỎ)

| Thông số | Trước đại tu (`v1.6.0`) | Sau đại tu (`feat/map-sea-anim-fix`) | Đánh giá |
| :--- | :---: | :---: | :---: |
| Kích thước mỗi khu vực (`ZONE_W × ZONE_H`) | `29,700 × 19,800 px` | **`29,700 × 19,800 px`** *(+ độ phình mũi đất `+42px` trung bình)* | Giữ nguyên / lớn hơn |
| Khoảng cách ngăn cách giữa lục địa | Khe vực tối `320 px` | **Eo Biển Lớn `960 px`** + **34 đảo vệ tinh (`SEA_ISLETS`)** | Mở rộng 3× |
| Tổng kích thước thế giới (`WORLD_W × WORLD_H`) | `149,780 × 39,920 px` | **`152,340 × 40,560 px`** | **Tăng +2,560 × +640 px** |
| Số thành / NPC / Cổng / 480 bãi quái bị rơi xuống biển | N/A | **`0` / 100% trên đất liền** | Đạt tuyệt đối |

---

## 4. KẾT QUẢ KIỂM CHỨNG THỰC TẾ `[Đã xác minh]`

1. **Cú pháp JS (`node --check`):** **`95 / 95`** file (`js/**/*.js` + `sw.js` + `tests/*.mjs`) đạt **`0` lỗi**.
2. **Toàn bộ `8 / 8` bộ test trong `tests/` đạt `100% PASS`:**
   - `tests/browser_e2e_full.mjs` (Chrome thật PC `1280×720` & Mobile ngang `844×390`, xóa cache `sw.js`):
     - **`10 / 10` cụm PASS (`failed: 0`)**
     - **`0` `consoleError` · `0` `pageError` · `0` HTTP `>= 400` (`404`) · `0` `failedRequests` · `0` ảnh `naturalWidth === 0`**
     - Tương phản WCAG thực tế: PC `12/12` popup (`937` text nodes) & Mobile `8/8` popup (`685` text nodes) → **`0` lỗi WCAG**, **`0` HUD đè**.
     - Xác nhận trực tiếp trên Chrome thật: đánh trong Gia Viên tại tọa độ Lính Canh `wanted === 0` & không mất máu; Thú Dưới Đất bị chặn ở Biển Sâu; Thú Bay & Khinh Công vượt Biển mượt; cạn Khinh Công giữa Biển tự cứu vào bờ; 4 sprite Nano Banana nạp `naturalWidth > 0`.
   - `tests/map_sea_anim.overnight.test.mjs`: **`MAP_SEA_ANIM_OVERNIGHT_TEST_OK`**
   - `tests/cluster1..5_*.overnight.test.mjs`: **5/5 PASS**
   - `tests/realtime_stress.test.mjs`: **PASS** (`80` người chơi đồng thời, `267,055 msg/s`, bắt `200` vi phạm).

---

## 5. CHỦ ĐỘNG BỔ SUNG ĐỂ HOÀN THIỆN (PROACTIVE ADDITIONS)

- **34 đảo nhỏ vệ tinh (`SEA_ISLETS`)** rải dọc các eo Biển Lớn để người chơi dùng Khinh Công có thể dừng chân hồi năng lượng giữa hành trình vượt biển (đúng tinh thần khám phá quần đảo kiểu Genshin Impact).
- **Trượt bờ biển mượt (Shoreline Sliding)** thay vì khựng cứng khi đi bộ/cưỡi Thú Đất dọc mép sóng xanh ngọc.
- **Vòng gió tiên khí xoay dưới chân + bóng đổ thu nhỏ theo độ cao bay** khi bật Khinh Công để tạo chiều sâu không gian rõ rệt trên mặt biển.
- **Mũi tên chỉ hướng nhiệm vụ ghim trên viền Radar Minimap** khi mục tiêu nằm ngoài bán kính radar và ký hiệu phương Bắc (`B`) trên radar tròn Mobile.
- **Đồng bộ thanh Năng Lượng Khinh Công** trên cả HUD PC lẫn Mobile kèm trạng thái bật/tắt sáng nút (`Khinh` ↔ `Hạ`).

---

## 6. CÁC ĐIỂM MỜI BẠN XEM MẮT VÀO SÁNG MAI (1 PHÚT SMOKE TEST)

1. Vào **Gia Viên**, chạy lại gần cổng/giữa vườn bấm đánh thường & tung kỹ năng liên tục → xác nhận không mất máu, không hiện truy nã, không có Lính Canh đuổi.
2. Quan sát **Minimap góc trên-phải** (cả PC lẫn Mobile ngang) → xác nhận mũi tên nhân vật luôn ở chính giữa radar và thấy rõ bãi biển/NPC/quái xung quanh; bấm `Tab` vẫn xem được Bản Đồ Toàn Cảnh 10 lục địa trên Biển Lớn.
3. Chạy về mép phía Đông Thảo Nguyên ra **Bãi Cát Vàng & Biển Lớn** → thử đi bộ và cưỡi **Thanh Phong Linh Lang** (bị chặn mượt ở mép sóng + thông báo), sau đó bấm **`V`** (hoặc nút **`Khinh`** trên Mobile) để bay ngự phong vượt biển, thử để cạn năng lượng giữa biển xem hiệu ứng Gió Cứu Hộ đưa về bờ.
4. Di chuyển WASD trái/phải ở ngoại hình mặc định (và thử mặc giáp bậc cao) → kiểm tra bước chân trái/phải rõ ràng, đã hết sạch kiểu lắc người giấy cà tưng.
