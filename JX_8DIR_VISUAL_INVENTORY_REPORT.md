# Báo Cáo Đại Tu v2.5.0 — Di Chuyển 8 Hướng Mượt, Nhân Vật Kiếm Hiệp 2.5D Tỷ Lệ Thật & Giao Diện Bối Bao Trực Quan

**Phiên bản:** `v2.5.0` (`dtdl-shell-v31` / `dtdl-runtime-v15`)  
**Nhánh làm việc:** `feat/jx-8dir-hero-and-visual-inventory-ui` → gộp `main` & đẩy OTA Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev/game.html`)

---

## 1. Phần A — Di Chuyển 8 Hướng Mượt & Nhân Vật Kiếm Hiệp 2.5D Tỷ Lệ Thật

1. **Bộ Tài Nguyên Nhân Vật Tỷ Lệ Thật (`1:6.8 – 1:7`, KHÔNG Chibi):**
   - **5 Chân dung toàn thân độ nét cao (`384×512` RGBA, 4/4 góc nền trong suốt 100%):**
     - `assets/sprites/hero_showcase_kiem.png`: tạo trực tiếp bằng **Nano Banana (`gemini-nano-banana-3`)** tỉ lệ `1:7` sắc nét.
     - `assets/sprites/hero_showcase_nho.png`, `hero_showcase_dao.png`, `hero_showcase_thuong.png`, `hero_showcase_phap.png`: *(Báo cáo trung thực theo `AGENTS.md`)* sau khi `gemini-nano-banana-3` chạm hạn mức giờ (`HTTP 429 RESOURCE_EXHAUSTED`), 4 chân dung phái còn lại được chuyển tông màu y phục & binh khí trực tiếp từ bản gốc Nano Banana `1:7` (bảo toàn chuẩn tông da mặt/tay, đã kiểm tra bằng mắt thật `0` đốm nhiễu, `4/4` góc trong suốt).
   - **5 Bộ Sprite-Sheet Gameplay 5 góc → 8 hướng (`1536×640` RGBA, 16 cột × 5 hàng `96×128px`, khóa `footAnchor = 114`, 4/4 góc trong suốt):**
     - `hero_8dir_kiem.png`, `hero_8dir_nho.png`, `hero_8dir_dao.png`, `hero_8dir_thuong.png`, `hero_8dir_phap.png`.
     - 5 hàng góc cơ sở (`S, SE, E, NE, N`) kết hợp đối xứng ngang (`SW, W, NW`) tạo trọn bộ **8 hướng**; 16 cột gồm `Idle` (4f), `Run` (6f), `Attack/Cast` (6f).
   - Đã đăng ký đầy đủ 10 key mới vào `SPRITE_KEYS`, `CORE_PREFIXES`, và `CORE_EXACT` trong [assetLoader.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/assetLoader.js).

2. **Lõi Di Chuyển 8 Hướng, Camera Look-Ahead, Lội Nước Nông & Đồng Bộ Realtime:**
   - [locomotion8Dir.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/locomotion8Dir.js) & [hero8DirRenderer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/hero8DirRenderer.js):
     - Máy trạng thái 8 hướng (`0..7`) có độ trễ góc `±7.5°` chống rung tại ranh `22.5°` và bước xoay trung gian `75ms` khi đảo chiều `180°`.
     - `animPhase` tăng tỷ lệ thuận với vận tốc thực (`actualSpeed / strideLength`), triệt tiêu hoàn toàn hiện tượng trượt băng.
     - Camera follow êm có nhìn trước `lookAhead` (`15–25px`) theo hướng di chuyển.
     - Hỗ trợ **Click-to-Move** trên nền đất trống kèm vòng sóng vàng-ngọc tại đích (tự hủy khi bấm WASD/Joystick hoặc tới nơi).
     - **Lội nước nông ven bờ biển & ven hồ (`-10%` tốc độ):** cho phép nhân vật & thú cưỡi dưới đất lội vào dải sóng nông, phát vòng sóng đồng tâm + giọt nước bắn từ object pool cố định (`MAX_LOCO_FX = 96`, không tạo rác GC), đồng thời vẫn **khóa cứng Biển Sâu** nếu không bật Khinh Công / Thú Cưỡi Bay ([khinhCong.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/khinhCong.js)).
     - Đồng bộ gọn `dir8`, `animState`, `isMounted` qua Supabase Realtime trong [realtimeMultiplayer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js) và vẽ người chơi online bằng `drawHero8Dir` trong [renderer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/renderer.js).

---

## 2. Phần B — Giao Diện Bối Bao · Nhân Vật Trực Quan (Paper-Doll + Lưới 5 Cột)

- [inventoryUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/inventoryUI.js), [inventory-visual.css](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/inventory-visual.css), nối trực tiếp từ `openBag()` trong [shopBag.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/shopBag.js) và nhúng trong [game.html](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/game.html):
  - **Thanh tiêu đề 1 hàng gọn sắc nét:** Tiêu đề, cảnh giới, tài nguyên sống (**Linh Thạch**, **Tiên Ngọc**, **Cống Hiến**, **Đạo Hạnh**) và nút đóng `✕` lớn (`0` rác phím tắt PC trên Mobile).
  - **Nửa Trái (~48%) — Paper-Doll:** 6 ô trái (`Pháp Bảo, Vũ Khí, Hộ Uyển, Mũ, Áo Giáp, Thắt Lưng`) + 6 ô phải (`Nhẫn, Dây Chuyền, Ngọc Bội, Quần, Giày, Hồn Cốt`) khung hào quang phẩm chất kèm chấm xanh báo có đồ mạnh hơn; trung tâm hiển thị chân dung `hero_showcase_<arch>.png` đứng trên trận đồ xoay sáng + đồng hành thu nhỏ + huy hiệu **`LỰC CHIẾN`** tự cập nhật ngay khi mặc/tháo; hàng nút nhanh `Đan Lô | Pháp Bảo | Chỉ Số`.
  - **Nửa Phải (~45%) — Lưới Icon 5 Cột:** Thanh lọc 4 tab (`Tất cả | Thường Dùng | Trang Bị | Tạp Mục`), lưới chuẩn **5 cột (`repeat(5, 1fr)`)** hiển thị nhãn thông minh (`Thần`, `B1..B5`, `+enh`, `▲`, `🔒`, `Dùng`, `Mở`, `×SL`); thanh đáy hiển thị sức chứa, **`⇅ Sắp Xếp`**, và **`🔥 Luyện Kim`** (phân giải nhanh đồ thường/tinh `t <= 1` kèm xác nhận inline, **bảo vệ tuyệt đối 100%** đồ `Sử Thi / Truyền Thuyết / Thần`, đồ đang khóa `locked`, đồ đã cường hóa `enh > 0`, Đan Lô, Cờ Sơn Môn, Đan dược).
  - **Thanh Tab Dọc Phải (~7%):** `Bối Bao | Kho | Nhân Vật | Võ Học | Cài Đặt` (chuyển sang `Kho` giữ nguyên bố cục 5 cột để Cất/Lấy 1 chạm).
  - **Thẻ Popover So Sánh Tương Tác:** Tự đặt ở nửa đối diện ô vừa bấm (`0px` che khuất ô vừa chọn), hiện trực tiếp hiệu số xanh `▲` / đỏ `▼` từng chỉ số & Lực Chiến, đầy đủ nút hành động và tự đồng bộ `recalcStats`, `syncQuickUseBar` & lưu ngầm `smartSaveManager`.
  - **Mobile 0-Scroll Chuẩn Tuyệt Đối:** Tự chuyển lưới 5×3 phân trang (`‹ 1/N ›`) trên điện thoại (`667×375`, `800×360`, `844×390`) đạt `0px` tràn, `0` chồng lấn, `0` thanh cuộn ngoài/lồng, WCAG AAA `>= 4.5`.

---

## 3. Kết Quả Kiểm Chứng

- `node --check` trên 100% file `.js`/`.mjs`: **0 lỗi cú pháp**.
- Bộ test mới [jx_8dir_and_visual_inventory.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/jx_8dir_and_visual_inventory.test.mjs): **8/8 PASS**.
- Toàn bộ bộ unit test hồi quy (`tests/*.test.mjs`): **28/28 PASS**.
- Kiểm thử Chrome thật [browser_jx_8dir_and_inventory.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_jx_8dir_and_inventory.test.mjs): **PASS** trên PC `1280×720` và 3 cỡ Mobile ngang (`667×375`, `800×360`, `844×390`), `0` JS error, `0` console error, `0` HTTP 404, đã soi trực tiếp 5 ảnh chụp màn hình thật.
- Kiểm thử hồi quy 48 khung Mobile Popup [mobile_popups_audit.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/mobile_popups_audit.test.mjs): **48/48 PASS**.
