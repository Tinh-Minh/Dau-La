# Báo Cáo Đợt v2.1.0 — Bản Đồ Thế Giới Tương Tác Kiểu GTA VI, 3 Tầng LOD & Bí Cảnh Đang Mở Live

**Phiên bản phát hành:** `v2.1.0` · **Cache PWA:** `dtdl-shell-v23` / `dtdl-runtime-v12` (giữ nguyên sprite cache `955` ảnh)  
**Nhánh làm việc:** `feat/interactive-gtavi-worldmap-dungeons` → gộp sạch vào `main`

---

## 1. Hạng Mục Đã Hoàn Thành (`[Đã xác minh]`)

### Pha 1 — Camera Zoom-to-Cursor (`0.85× – 8.0×`), Quán Tính & Fly-To ([worldMapCamera.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/worldMapCamera.js), [worldMap.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/worldMap.js))
- **Zoom-to-Cursor chuẩn xác (`< 1px` sai số):** Lăn chuột (`wheel`) và nhấp đúp (`dblclick`) trên PC phóng to/thu nhỏ ngay tại vị trí con trỏ; 1 ngón kéo + **2 ngón chụm/mở (Pinch-to-Zoom)** hoạt động mượt trên Mobile/APK (`touch-action: none` trên Canvas).
- **Kéo thả có quán tính & Ràng buộc biên mềm:** Dừng êm nhờ `stepWorldMapCamera` damping, không thể kéo trôi ra ngoài vùng trống vô tận; `flyWorldMapTo` bay mượt khi bấm tên Thành Trì hoặc Bí Cảnh ở cột danh sách bên phải.
- **Cụm nút nổi Vàng Kem WCAG AAA góc phải dưới bản đồ:** `−`, tỷ lệ live `1.0×`–`8.0×`, `+`, `🎯 Về vị trí tôi`, `🗺️ Toàn cảnh`, `📍 Ghim Đường`, `✕ Xóa ghim`.

### Pha 2 — Kiến Trúc 2 Lớp Offscreen Cache + 3-Tier Progressive LOD & Chống Đè Nhãn
- **Lớp 1 (`Offscreen Terrain Cache` `2048×960`):** Pre-render đại dương sâu, đường đồng mức vĩ tuyến, hải trình nét đứt, 10 lục địa hữu cơ với viền thềm san hô/bãi cát vàng và 167 đảo nhỏ — vẽ mỗi frame chỉ bằng 1 lệnh `drawImage` giữ mượt 60 FPS.
- **Lớp 2 (Vector Screen-Space 1:1 native pixel, culling theo viewport):**
  - **Tầng 1 (`0.85× – 1.5×`):** Toàn cảnh 10 lục địa, Thành Trì, Sơn Môn, Địa Mạch, vị trí người chơi và toàn bộ Bí Cảnh đang mở.
  - **Tầng 2 (`1.5× – 3.8×`, fade-in mượt):** Tiểu Hệ Sinh Thái (`SUB_BIOMES`), Dãy Núi giật cấp (`MOUNTAIN_RANGES`) & Thác Nước (`WATERFALLS`), Sông Hồ nội địa (`RIVERS`/`WATERS`), Đường Cong Catmull-Rom Spline (`ROADS`), Cầu Gỗ (`RIVER_BRIDGES`), Làng Mạc (`DIORAMA_CLUSTERS`) & Bến Thuyền (`COASTAL_PIERS`).
  - **Tầng 3 (`3.8× – 8.0×`, fade-in mượt):** Từng Công Trình (`WORLD_LANDMARKS`), NPC (`NPCS`), Bãi Quái kèm dải cấp (`Lv.X-Y`), và trọn bộ **4 phân khu trong Sơn Môn lộ thiên** (`Cổng Sơn Môn`, `Đệ Tử Viện`, `Trưởng Lão Viện`, `Đại Điện Chưởng Môn`).
- **Thuật toán chống đè nhãn (`resolveLabelCollisions`):** Sắp ưu tiên và cắt nhãn ngoài khung nhìn → **`0` overlap** giữa tên Sơn Môn (`Thanh Vân Tiên Môn`), tên khu vực (`Thảo Nguyên`), Thành Trì và badge Bí Cảnh.

### Pha 3 — Bí Cảnh Đang Mở Live, Popover 1 Chạm, Bộ Lọc & Ghim Lộ Trình GTA Waypoint
- **Xóa sạch chuỗi cũ `"8 Phó Bản Ẩn"` / `"8 Bí Cảnh Ẩn"`** trên toàn bộ tiêu đề, chú thích và cột bên phải.
- **Hiển thị Live toàn bộ Bí Cảnh `open_recruiting`** (cập nhật 1 giây/lần từ `dungeonPortalScheduler.js`): biểu tượng Cổng Xoáy có vòng sóng lan tỏa phân màu 5 bậc (Bậc 1 Lục · Bậc 2 Lam · Bậc 3 Tím · Bậc 4 Cam · Bậc 5 Đỏ son viền vàng kim), badge `Bậc X · MM:SS · N/max`.
- **Thẻ Popover Nổi Vàng Kem WCAG AAA:** Bấm bất kỳ Bí Cảnh / Thành Trì / Sơn Môn nào hiện thẻ chi tiết (Bậc, số tầng `8–20`, cấp quái, sĩ số thực tế, đồng hồ `MM:SS`, tỉ lệ Rương Chính có `5% Cấp Thần` ở Bậc 4–5) kèm nút **`🌀 Vào Cổng Ngay`** & **`📍 Ghim Vị Trí`**.
- **Cột phải 2 tab (`Thành Trì` / `Bí Cảnh Mở`) & Hàng Chú thích lọc bật/tắt 6 lớp** (`Bí Cảnh Đang Mở`, `Thành Trì`, `Sơn Môn`, `Địa Mạch`, `Bãi Quái & Công Trình`, `Nhiệm Vụ`).
- **Ghim Lộ Trình Waypoint** ([hud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/hud.js), [game.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js)): Vẽ tuyến đường nét đứt vàng kim trên Bản Đồ Lớn, ghim/mũi tên chỉ hướng trên **Minimap Radar** và mũi tên rìa màn hình gameplay kèm khoảng cách mét, tự xóa ghim khi nhân vật đến nơi (`<= 180px`).

---

## 2. Kết Quả Kiểm Chứng (`[Đã xác minh]`)
- **`node --check` 100% file JS/MJS:** `0` lỗi cú pháp.
- **Unit & Security Tests (`tests/*.mjs`):** **`21/21` bộ PASS** (gồm [worldmap_zoom_live_dungeons.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/worldmap_zoom_live_dungeons.test.mjs)).
- **Chrome thật CDP PC (`1280×720`) & Mobile (`844×390`):**
  - [browser_worldmap_zoom_dungeons.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_worldmap_zoom_dungeons.test.mjs): **PASS** (`openDungeons: 32`, wheel zoom `6.93×` Tier 3 LOD, `0` label overlap ở cả `1.0×` và `6.9×`, drag-pan OK, Fly-To + Popover + Waypoint OK, `125` node WCAG PC & Mobile `0` lỗi `< 4.5`, `0` overflow ngang, `0` console/page/HTTP errors; đã đối chiếu trực tiếp 3 ảnh chụp màn hình PC `1×`, PC `6.9×` & Mobile).
  - [browser_e2e_full.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_e2e_full.mjs): **`10/10` cụm PASS** (`0` lỗi).
- **Live Cloudflare Pages (`v2.1.0`, `dtdl-shell-v23` / `dtdl-runtime-v12`):** Xác nhận HTTP `200` và chạy Chrome thật trực tiếp trên `https://dau-tu-dai-luc.pages.dev/game.html` đạt **`0` lỗi**.

