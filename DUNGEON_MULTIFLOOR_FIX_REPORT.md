# BÁO CÁO HỢP NHẤT BÍ CẢNH ĐA TẦNG, ĐỒ HỌA 2.5D & KIỂM CHỨNG CHUYỂN TẦNG 1 → TẦNG 2 (`v1.8.10`)

**Ngày hoàn tất:** 24/12/2026  
**Nhánh làm việc:** `feat/fix-dungeon-multifloor-real-map` → gộp sạch vào `main`  
**Phiên bản OTA:** `v1.8.10` (`SHELL_CACHE = dtdl-shell-v19`, `RUNTIME_CACHE = dtdl-runtime-v12`)

---

## 1. Vì Sao Trước Đó `Huyệt Động Cổ Lang` (`Huyệt Động C...`) Chỉ Có 1 Phòng Nhỏ Phẳng Lì? (`[Đã xác minh]`)

1. **Tách đôi luồng cũ – mới:** Dù hệ thống 100 Bí Cảnh đa tầng (`js/systems/dungeonEngine.js`) đã tồn tại ở Sảnh 100 Bí Cảnh, toàn bộ 10 cổng đứng ngoài Đại Lục (`wolf_cave` / *Huyệt Động Cổ Lang*, `tomb`, `hall`, `poison_maze`, `dragon_palace`, `thunder_hall`, `pyramid`, `blood_cavern`, `nether_valley`, `ice_palace`) vẫn gọi qua hàm `G.enterDungeon(id)` → `buildDungeon(id)` cũ trong `js/systems/dungeon.js`.
2. **Map cũ quá nhỏ & 1 tầng:** `buildDungeon(id)` cũ chỉ dựng 1 phòng chữ nhật `1680×1160px`, chỉ sinh 6 con quái, không có `floor` / `maxFloors` (`isDungeon100 = undefined`) nên không có Cổng Lên Tầng và bỏ qua hoàn toàn HUD Bí Cảnh.
3. **Đồ họa cũ sơ sài:** `js/render/renderer.js` trước đây vẽ nền `fillRect` trơn, tường bằng hình chữ nhật viền tím `#4e3f5e/#9575cd`, bẫy bằng hình tròn xám phẳng lì; Minimap cắt cụt tên thành `Huyệt Động C...`.
4. **Lỗi thật bắt được khi test Chrome đăng nhập thật (`testfull2026`):** Khi vào từ cổng ngoài Đại Lục, `buildUnifiedMultiFloorDungeon` ban đầu đăng ký `userId = 'local_self'` thay vì `G.user.id`, khiến người chơi đã đăng nhập bị chặn `NOT_PARTICIPANT` lúc chạm Cổng Lên Tầng 2 — đã vá dứt điểm bằng việc truyền `G` vào `buildDungeon(id, G)` và tự đồng bộ `G.user.id` vào `instance.participants`.

---

## 2. Kiến Trúc Mới Sau Khi Hợp Nhất 100% (`[Đã xác minh]`)

- **Xóa sổ hoàn toàn 100% map hộp 1 tầng (`js/systems/dungeon.js`, `js/systems/dungeonEngine.js`):**
  - Mọi cổng ngoài Đại Lục (`wolf_cave` 8 tầng, `tomb` 8 tầng, `poison_maze` 10 tầng, `dragon_palace` 10 tầng, `thunder_hall` 12 tầng, `pyramid` 12 tầng, `hall` 12 tầng, `blood_cavern` 15 tầng, `nether_valley` 16 tầng, `ice_palace` 18 tầng) và 100 Bí Cảnh (`dg_001..dg_100`, 8–20 tầng) đều chạy chung 1 lõi **`buildDungeon100Floor`** (`0` Bí Cảnh nào còn 1 tầng).
- **Bản đồ tầng dài rộng & sinh theo `seed + floorIndex` có kiểm chứng BFS:**
  - Kích thước: **`3600×2000px`** (Bậc 1), **`4000×2150px`** (Bậc 2), **`4400×2350px`** (Bậc 3), **`4900×2550px`** (Bậc 4), **`5400×2800px`** (Bậc 5) — không thể zoom `0.4×` thấy hết cả map.
  - Mỗi tầng gồm **4–6 phòng nối tiếp bằng hành lang rộng uốn lượn** (`Sảnh Nhập Cổng` phía Tây có cổng `[E] Rời Bí Cảnh (Về Thành)` → `3–4 Điện Chiến Đấu` → `Đấu Trường Boss` phía Đông khắc Trận Pháp bát giác), chạy kiểm tra **BFS Flood-Fill (`verifyFloorPathBFS`)** bảo đảm đường đi thông suốt 100%.
  - Mỗi tầng luôn sinh **40–100 quái + 6–14 Tinh Anh + 1 Boss Tầng/Boss Cuối + 2–3 Rương Báu**.
- **Đồ họa 2.5D 10 chủ đề + Offscreen Canvas Cache 60 FPS (`renderDungeonWorldRich`):**
  - Sàn đá cổ lát gạch có vết nứt, rêu/dung nham/băng/lôi theo từng chủ đề; tường đá 2.5D có vách đứng + mạch vữa + bóng đổ xuống sàn; cột đá cổ đế vuông có đuốc lửa / tinh thể phát sáng bập bùng; bẫy nguyên tố động (không còn hình tròn xám / hộp tím trơn).
- **Cơ chế lên tầng rõ ràng & HUD Vàng Kem WCAG AAA (`js/systems/dungeonEngine.js`, `js/render/hud.js`):**
  - Hạ Boss Tầng → bật ngay banner giữa màn hình *"✨ Đã hạ Boss Tầng X! Cổng Truyền Tống lên Tầng (X+1)/N đã mở!"*, hiện **Cổng Vàng Kim `[E] Lên Tầng (X+1)/N`** giữa Đấu Trường Boss + **mũi tên vàng dẫn đường quanh nhân vật**. Chạm hoặc bấm `[E]` chuyển ngay sang Tầng mới.
  - HUD trên đỉnh tông vàng kem `#FFFCE0` / chữ tối `#3B1E06` hiển thị rõ **`Tầng X / N`** + thanh tiến độ + `Quái còn` + trạng thái Boss + `❤️ Hồi sinh 3/3` + `⏱ MM:SS` + bảng `🏆 Top Cống Hiến` thu gọn được; tự ẩn Banner thông báo cổng toàn server khi đang trong Bí Cảnh để **không bao giờ đè lên HUD tầng** trên cả PC `1280×720` và Mobile `844×390`.
  - Minimap góc trên phải hiển thị trọn tên **`Tên Bí Cảnh (T1/8)`** kèm hình khối các phòng/hành lang, chấm đỏ quái, biểu tượng Boss đỏ viền vàng, cổng về thành xanh dương và cổng lên tầng vàng kim.

---

## 3. Kết Quả Kiểm Chứng Thực Tế (`[Đã xác minh]`)

- `node --check`: **`105/105`** file JS/MJS (`0` lỗi).
- **Node Unit & Security Tests (`19/19` suite PASS):** gồm `tests/dungeon_multifloor_transition.test.mjs` (`3/3` PASS — kiểm tra 100% cổng Đại Lục + đại diện 5 bậc 100 Bí Cảnh đều `>= 8` tầng, `>= 3600×2000px`, `>= 35` quái, BFS thông suốt 100%, chuyển Tầng 1 → Tầng 2 đổi seed & sinh Boss Tầng 2 mới).
- **Trình duyệt Chrome thật (`tests/browser_dungeon_multifloor.test.mjs`):**
  - Đăng nhập `testfull2026` → vào trực tiếp **`Huyệt Động Cổ Lang`** (`Tầng 1/8`, `3600×2000px`, `40` quái, Boss Tầng 1) → hạ Boss Tầng 1 → xác minh Cổng Vàng `Lên Tầng 2 / 8` + Banner hiện rõ → bước qua cổng → xác minh HUD & map chuyển hẳn sang **`Huyệt Động Cổ Lang (Tầng 2/8)`** (`40` quái mới + `👑 Thủ Vệ Tầng 2 · Huyệt Động Cổ Lang`, `errors=0`) + kiểm tra ảnh chụp thị giác cả PC `1280×720` và Mobile `844×390` (`0` đè HUD).
- **Toàn hệ thống Chrome E2E (`tests/browser_e2e_full.mjs`):** **10/10 cụm PASS**, `0` WCAG `< 4.5`, `0` console/page/HTTP error.
