# Báo Cáo Sửa Lỗi Triệt Để v2.6.0 — Nhân Vật Gốc Bước Đi Thật, Joystick Mobile Đa Chạm & Khung Giao Diện Cá Nhân Thống Nhất (`PersonalHubShell`)

**Phiên bản:** `v2.6.0` (`dtdl-shell-v32` / `dtdl-runtime-v16`)  
**Nhánh làm việc:** `feat/restore-hero-real-walk-fix-joystick-unify-ui` → gộp `main` & đẩy OTA Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev/game.html`)

---

## 1. Pha 1 — Khôi Phục Tạo Hình Nhân Vật Gốc & Hoạt Ảnh Bước Đi Toàn Thân Nhiều Khung (0 Người Que / 0 Cắt Chân)
- **Nguyên nhân lỗi ở `v2.5.0`:**
  1. `hero8DirRenderer.js` ở bản `v2.5.0` đã vẽ bộ sprite `hero_8dir_*.png` sinh bằng hình học sơ sài (trông như người que), che mất tạo hình pixel-art tinh xảo của nhân vật gốc.
  2. Trong `js/core/assetLoader.js`, `WALK_SHEET_MAP` chỉ phủ `tier0`, còn trang phục bậc `tier1..6` rơi vào nhánh cắt đôi 26% đáy ảnh tĩnh (`splitRatio = 0.74`) rồi đẩy chân qua lại.
- **Khắc phục tận gốc:**
  - **Xóa sạch 100%** code cắt-đẩy phần chân ảnh tĩnh (`splitRatio = 0.74`, `leftStrideX`) trong [assetLoader.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/assetLoader.js) và **xóa sạch 100%** mọi hình người que khỏi [hero8DirRenderer.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/hero8DirRenderer.js) & `assets/sprites/hero_8dir_*.png`.
  - **Bổ sung đầy đủ 12 sprite-sheet bước đi toàn thân 4 khung cho mọi bậc y phục Nam/Nữ** (`assets/sprites/walk_outfit_male_tier1..6.png` & `walk_outfit_female_tier1..6.png`, `640×160` RGBA, `4/4` góc trong suốt), dựng trực tiếp trên bộ khung bước đi thật nguyên gốc của `walk_outfit_male.png` / `walk_outfit_female.png` (giữ nguyên 100% gương mặt, tóc, bốt, viền pixel đậm, động tác gập gối và tà áo tung bay đồng bộ hoàn toàn với NPC `Mộc Lão` / `Tiểu Nguyệt` và Avatar HUD). *(Báo cáo trung thực theo `AGENTS.md`: lần gọi `gemini-nano-banana-3` trả lỗi hạ tầng `HTTP 503: No capacity available`, nên đã kế thừa trực tiếp bộ sprite-sheet Nano Banana nguyên gốc của chính dự án để giữ chuẩn 100% thiết kế nhân vật cũ.)*
  - Đăng ký đủ trong `SPRITE_KEYS` & `WALK_SHEET_MAP`, đồng bộ nhịp bước theo vận tốc thực, giữ vũ khí cầm tay (`drawHeldWeapon`) và dáng ngồi thú cưỡi gốc; nếu sprite-sheet đang tải trong tích tắc đầu tiên thì hiển thị ảnh gốc nguyên vẹn (`outfit_*_tierX.png`), tuyệt đối không vẽ người que.

---

## 2. Pha 2 — Nguyên Nhân Gốc & Khắc Phục Triệt Để Lỗi Liệt Joystick Mobile
- **Nguyên nhân gốc đã truy vết chính xác (`[Đã xác minh]` trong `js/core/input.js` & `js/core/game.js`):**
  - Ở `v2.5.0`, hàm `onCanvasTap(q)` trong `game.js` được bổ sung tính năng `Click-to-Move` và trả về `true` cho mọi cú chạm trên nền trống.
  - Trong `js/core/input.js`, sự kiện `cv.addEventListener('pointerdown')` gọi `if (handlers.onCanvasTap(q)) return;` **TRƯỚC** đoạn kiểm tra vùng Joystick góc dưới trái → **100% cú chạm vào Joystick bị `onCanvasTap` nuốt mất và thoát sớm**, khiến biến `ps`/`joy` không bao giờ được gán!
- **Khắc phục triệt để:**
  - Tạo vùng điều khiển cảm ứng đa chạm độc lập **`#mobileJoystickZone`** (`148×148px`, `z-index: 28`, `touch-action: none`, `pointer-events: auto`) trong [game.html](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/game.html) và [mobile-ui.css](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/mobile-ui.css), hiển thị rõ vòng nền & núm trong (`#mobileJoystickKnob`) dịch chuyển mượt bằng `translate3d`.
  - Trong [input.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/input.js): gắn cả **`PointerEvent` (`setPointerCapture` + `stopPropagation`)** lẫn **`TouchEvent` fallback** theo đúng `touch.identifier`, đồng thời kiểm tra vùng Joystick **TRƯỚC** `onCanvasTap` ngay cả khi chạm trực tiếp trên Canvas; hễ độ lệch `magnitude > 0.12` thì gọi `onJoystickMove` hủy ngay `Click-to-Move` và đẩy thẳng vector `(dx, dy)` vào lõi di chuyển; ngón trái giữ kéo Joystick và ngón phải bấm **Đánh / Chiêu** hoạt động song song hoàn toàn độc lập.
- **Kết quả đo kéo Joystick thật trên Chrome Mobile (`tests/hero_walk_joystick_unified_ui.test.mjs`):**
  - Kéo **Đông (`800×360`) + bấm Đánh đa chạm đồng thời**: nhân vật dịch chuyển **`(+144, 0) = 144px`**, núm `translate3d(42px, 0px, 0px)`, `animPhase +5.64`, `multiTouchAtk = OK`.
  - Kéo **Đông Nam (`800×360`)**: nhân vật dịch chuyển **`(+99, +99) = 139px`**, núm `translate3d(31px, 31px, 0px)`, `animPhase +5.35`.
  - Kéo **Tây Bắc (`844×390`)**: nhân vật dịch chuyển **`(-96, -96) = 136px`**, núm `translate3d(-31px, -31px, 0px)`, `animPhase +5.35`.
  - Thả tay (`pointerup`): núm bật tức thì về tâm `translate3d(0px, 0px, 0px)`, nhân vật dừng êm về trạng thái `idle`.

---

## 3. Pha 3 — Hệ Khung Giao Diện Cá Nhân Thống Nhất 7 Tab (`PersonalHubShell`)
- Xây dựng [personalHubShell.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/personalHubShell.js) + [personal-hub-unified.css](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/personal-hub-unified.css) hợp nhất **100% cả 7 mục cá nhân** về cùng 1 vỏ khung Vàng Kem – Gỗ Hoàng Gia:
  1. **`Bối Bao`** ([inventoryUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/inventoryUI.js))
  2. **`Kho`** ([inventoryUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/inventoryUI.js))
  3. **`Nhân Vật`** ([profileUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/profileUI.js)) — có chấm đỏ hiển thị `+Điểm Tiềm Năng`
  4. **`Võ Học`** ([skillLoadout.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/skillLoadout.js))
  5. **`Thú Cưỡi`** ([mounts.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/mounts.js))
  6. **`Đột Phá`** (`openBreakthroughHub` mới trong [cultivation.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/cultivation.js)) — vòng trận pháp Đột Phá trực quan, hiển thị % Tu Vi, cảnh báo Thiên Kiếp, Đan trợ lực, ô Hồn Hoàn & nút `⚡ Đột Phá Ngay`, có chấm xanh `!` khi đủ Tu Vi
  7. **`Cài Đặt`** ([settingsUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/settingsUI.js))

---

## 4. Tổng Hợp Kiểm Chứng
- `node --check` 100% file `.js`/`.mjs`: **0 lỗi**.
- [hero_walk_joystick_unified_ui.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/hero_walk_joystick_unified_ui.test.mjs) (Local & Live Cloudflare Pages): **PASS 100%** (14 bộ sprite bước đi thật, 0 cắt chân, 0 người que, kéo Joystick E/SE/NW + đa chạm Đánh, 7/7 tab thống nhất trên PC `1280×720` & Mobile `667×375`, `800×360`, `844×390`, đã soi trực tiếp 10 ảnh chụp thật).
- [mobile_popups_audit.test.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/mobile_popups_audit.test.mjs): **48/48 PASS** + PC `1280×720` PASS.
- Toàn bộ unit regression (`tests/*.test.mjs`): **PASS 100%**, `0` `console.error`, `0` `pageerror`, `0` HTTP `404`.

