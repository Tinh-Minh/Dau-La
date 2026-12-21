# ĐẤU TU ĐẠI LỤC — TÀI LIỆU TỔNG QUAN PHIÊN BẢN HOÀN CHỈNH (v15 · GIAI ĐOẠN 1–5)

## 1. Kiến trúc & Cách chạy
- **Công nghệ:** HTML5 Canvas 2D + Vanilla ES Modules (50 module JS), không cần build step, chạy mượt 60 FPS trên cả PC & Mobile.
- **Khởi chạy cục bộ:** Giải nén `dau-tu-dai-luc-full.zip`, mở terminal trong thư mục `dau-tu-dai-luc` và chạy:
  ```bash
  python -m http.server 8080
  ```
  Sau đó truy cập `http://localhost:8080` và nhấn `Ctrl + F5`.
- **Tài nguyên đồ họa:** **302 sprite Pixel-Art cổ trang Nano Banana** tách nền alpha sạch 100% trong `assets/sprites/`.
- **Kiến trúc lưu trữ:** Hệ thống lưu `saveSystem.js` (v15, tự động tương thích ngược với mọi bản lưu cũ) + lớp service trừu tượng (`authService`, `saveRepository`, `marketService`, `chatService`, `arenaService`) và schema SQL đầy đủ 16 bảng tại `database/schema_draft.sql`.

## 2. Bản đồ Thế giới & Cảnh Giới
- **10 Khu vực Đại Lục** kích thước chuẩn `4200×2800 px` mỗi vùng + **Thánh Thiên Giới** (`4200×2800 px`, 6 Vị Thần Tiên, `+400%` Địa Mạch Tiên Khí) + **Bản đồ Gia Viên riêng** (`1400×1000 px`, an toàn 100%) + **Bản đồ Sơn Môn riêng** (`1600×1200 px` trên đỉnh Linh Sơn).
- **12 Cảnh Giới (108 cấp)** với vầng sáng 4 bậc tinh tế, **Độ Kiếp tự do mọi nơi ngoài thành** (quy tắc người thứ 2 bước vào Lôi Vực 340px làm Thiên Lôi tăng `+500%` sát thương), **Hộ Thành Đại Trận** cấm tuyệt đối yêu thú vào thành, và **8 Phó Bản Ẩn + 3 Cột Sấm Lôi Vực**.

## 3. Tổng hợp 5 Giai Đoạn Đã Hoàn Thiện
1. **Giai đoạn 1 — Đập Đồ & Luyện Đan Chuyên Sâu:** Cường hóa vũ khí `+1 → +15` (hào quang 5 bậc + Bùa Bảo Hộ + pity), Luyện Đan 5 phẩm chất (`Phế Đan` → `Thần Đan`) với mini-game khống hỏa & Thiên Phú Đan Đế hiếm.
2. **Giai đoạn 2 — Độ Kiếp, Hộ Thành, 8 Phó Bản Ẩn & Thánh Thiên Giới:** Đại tu Độ Kiếp, 17 công trình thành trì, 12 yêu thú cao cấp, 10 cư dân thành thị và cảnh giới Phi Thăng.
3. **Giai đoạn 3 — Kinh Tế, Chợ Bày Bán, Giao Dịch Liên Tài Khoản, Chat Thế Giới & Lôi Đài:** Cân bằng rơi Linh Thạch (`-85%` quái thường), giá tham chiếu `getMarketPrice`, Sạp Bày Bán NPC mặc cả/từ chối, Chợ liên tài khoản phí 5% + Giao dịch 2 bên nguyên tử, Chat Thế Giới 3 tab kèm thẻ `[+ Đồ]`, và Lôi Đài 2 chế độ (Tự lên đài & Xem đặt cược kèo động).
4. **Giai đoạn 4 — Hảo Cảm NPC, Gia Viên, Nông Trại & 4 Nghề An Nhàn:** Thanh Hảo Cảm 0–1000 (5 mốc, giảm 10% giá, Tri Kỷ tặng quà, mở khóa Đạo Lữ), Mua 3 cỡ đất + 4 cấp nhà Gia Viên (`Thảo Lư` → `Tụ Linh Tiên Phủ`), Nông Trại 9 loại cây 4 giai đoạn lớn theo thời gian thực + Gà Linh/Cá Koi, và 4 Nghề An Nhàn Cấp 1–10 (Câu Cá, Nấu Ăn, Khai Khoáng & Đốn Củi, Thương Nhân Chạy Hàng xuyên 10 thành).
5. **Giai đoạn 5 — Sơn Môn, Đệ Tử, Kết Đạo Lữ, Sinh Con & Truyền Dạy Võ Công:**
   - **Sơn Môn (`sectSystem.js`):** Khai Sơn Lập Phái, 5 công trình Nano Banana (`Đại Môn` gắn tên Sơn Môn, `Tông Chủ Đại Điện`, `Tàng Kinh Các`, `Luyện Võ Trường`, `Dược Viên`), nâng cấp Cấp 1→5 (tối đa 25 đệ tử), Chiêu Sinh 5 phẩm chất (`Phàm` → `Thánh`), đệ tử tự tập luyện/sản xuất/lịch luyện và dẫn tối đa 2 Đệ Tử Chân Truyền xuất chiến.
   - **Đạo Lữ & Sinh Con (`familySystem.js`):** Kết Đạo Lữ khi Hảo Cảm `≥ 900` + Nhà Cấp 2+, sinh tối đa 3 người con có kế thừa & Đột Biến Huyết Mạch, nuôi lớn qua 3 giai đoạn (`Ấu Thơ` → `Thiếu Niên` → `Trưởng Thành`) đổi sprite riêng cho bé trai/bé gái, ra trận cùng cha mẹ hoặc phong làm Phó Tông Chủ.
   - **Truyền Dạy Võ Công (`skillTeaching.js`):** Truyền Hồn Kỹ & Bí Kíp của nhân vật chính cho Đệ Tử và Con Cái (2–4 chiêu theo phẩm chất), tăng Độ Thông Thạo (`Sơ Nhập → Viên Mãn`) và **tung đúng chiêu thức + VFX đã học trong chiến đấu thực tế**.


## 4. Nhật Ký Sửa Lỗi & Tính Năng Mới (2026-12-22)

### A. Sửa lỗi đơ/crash khi di chuột vào màn hình game
- **`js/core/input.js`:** Cache `cv.getBoundingClientRect()` (`cachedRect`), chỉ cập nhật khi `resize`, `scroll`, `pointerenter` thay vì gọi ép reflow mỗi lần `pointermove`.
- **`js/core/game.js` (`syncAimAndMouse`):**
  - Chặn `findClickableNpcAt(...)` quét toàn bộ NPC/quái 60 lần/giây: chỉ tính lại khi chuột/camera dịch chuyển `> 2.5px` hoặc sau mỗi `0.12s`.
  - Theo dõi `_lastCursor` và **chỉ** gán `cv.style.cursor` khi giá trị thực sự thay đổi (hết style/cursor thrashing trên trình duyệt).
- **`js/render/renderer.js` (`drawPCReticle`):** Thêm kiểm tra `Number.isFinite(x) && Number.isFinite(y)`.

### B. Sửa các lỗi logic thực tế còn sót
- **Ngưỡng cấp độ cũ `36` → `MAX_LV` (`108`):** Sửa tại `js/render/hud.js:492` (hiện lại nút Đột Phá từ cấp 36–108) và `js/systems/shopBag.js:215`.
- **Đảo tham số hiệu ứng chiêu môn phái:** Sửa `js/render/vfx.js:47` từ `drawFactionSkillFX(ctx, f, a, prog)` thành `drawFactionSkillFX(ctx, f, prog, a)` khớp chữ ký trong `js/render/skillAnimations.js:190`.
- **Áp dụng buff thủ từ đan dược (`pillBuffs.def`):** Nối vào `G.hurtPlayer` trong `js/core/game.js` (giảm sát thương nhận vào theo `pct`, tối đa 65%).
- **Nối dây `G.refreshSkillButtons`:** Gán `G.refreshSkillButtons = () => syncSkillButtons(G)` trong `js/core/game.js` để `skillLoadout.js` cập nhật ngay thanh chiêu.
- **Chặn reload khi bấm `F5`:** Thêm `e.preventDefault()` cho phím `f5` trong `js/core/input.js`.
- **Dọn tàn dư `TRIBULATION_GROUND` & import chết:** `js/systems/story.js:65` trả `null` cho mục tiêu `q.t === 'lv'`; bỏ import thừa `updateDeployedRetinue` trong `js/core/game.js`.

### C. Tính năng mới — Streaming Map & Asset kiểu GTA VI
- **Tạo mới `js/core/mapStreamer.js`:**
  - Giới hạn tối đa **`MAX_LOADED_REGIONS = 3`** khu vực trong bộ nhớ cùng lúc (khu hiện tại + tối đa 2 khu lân cận dự đoán trước theo hướng di chuyển).
  - Prefetch chủ động khi nhân vật tiến vào cách biên khu liền kề **`PREFETCH_MARGIN = 1100px`**.
  - Tự động giải phóng chunk địa hình (`evictChunksOutsideRegions`), giải phóng sprite đặc thù vùng xa và hibernate yêu thú thường ngoài vùng đang tải (giữ nguyên Boss, NPC, đối tượng nhiệm vụ).
  - Expose `G.getStreamStats()` để theo dõi trạng thái streaming (`activeRegionId`, `loadedRegions`, `evictedRegions`, `activeEntities`, `loadedSprites`, `totalSprites`).
- **Nâng cấp `js/core/assetLoader.js` sang tải lười (Lazy / Streaming):**
  - `loadAll()` chỉ tải trước sprite cốt lõi (hero, outfit, vũ khí, NPC, icon UI/chiêu, công trình, cầu, thú cưỡi, tile cơ bản).
  - Các sprite nặng còn lại (350 bí kíp, tile/quái/prop riêng từng vùng...) tải theo nhu cầu khi `getImage(key)` hoặc `prefetchKeys(keys)` được gọi, dùng `decoding = 'async'`.
  - Gom nhóm `tileVersion++` theo `requestAnimationFrame` (`_scheduleTileVersionBump`) để không xóa `chunkCache` liên tục mỗi khi từng tile tải xong.
  - Bổ sung `prefetchKeys(keys)`, `releaseKeys(keys)`, `getStats()`.
- **Nối dây vào `js/core/game.js`:** Bỏ spawn quái đồng loạt 10 vùng lúc mới vào game trong `spawnInitialWorld()`, thay bằng `initMapStreamer(G)`; lưu vận tốc `P.vx`, `P.vy` và gọi `updateMapStreamer(G, dt)` trong `update(dt)`.
- **Kiểm tra cú pháp:** Cả **9/9** file JS thay đổi/tạo mới đều vượt qua `node --check` không lỗi.


### D. Sửa lỗi bắt được qua test trực tiếp trên Chrome (`http://localhost:8080`)
- **`js/core/game.js` (Nguyên nhân gốc gây đơ/crash khi di chuột):** Bổ sung import thiếu `findClickableNpcAt` và `interactWithClickableTarget` từ `../systems/story.js` (trước đó gây `Uncaught ReferenceError: findClickableNpcAt is not defined` ~29 lần/giây mỗi khi chuột ở trên canvas và làm liệt click NPC).
- **`js/core/game.js`:** Expose `window.G = G` để có thể kiểm tra trực tiếp `G.getStreamStats()` từ Console.
- **`index.html`:** Thêm inline SVG favicon để xóa lỗi 404 `/favicon.ico`.
- **`css/ui-pages.css`:** Bổ sung `.ui-nav-tab` vào rule theme parchment để chữ các tab trên thanh tiêu đề modal rõ nét, dễ đọc.
- **`js/systems/profileUI.js`:** Đổi nhãn `Kháng Độ Kiếp` từ `-${st.tribResist}% sát thương Lôi Kiếp` thành `Giảm ${st.tribResist}% ST Lôi Kiếp` cho rõ nghĩa.
- **Lập kế hoạch đào sâu & kịch bản toàn game:** Tạo file `plan.md` phân tích độ sâu toàn bộ hệ thống và lên kịch bản 10 hồi (Hồi 0 → Hồi 9) bao phủ 100% tính năng theo định hướng thế giới tu tiên sống như đời thật.


### E. Sửa toàn bộ lỗi UI đè, mờ chữ & cắt chữ (đã xác minh trực tiếp trên Chrome)
- **`css/ui-pages.css`:** Sửa lỗi rule toàn cục `canvas { position: absolute; inset: 0; }` làm `#wmapCanvas` (và các canvas trong modal) đè kín tiêu đề, tab, nút `×` và chân trang của Bản Đồ (`Tab`). Đã thêm `.ui-page canvas { position: static !important; inset: auto !important; max-width: 100% !important; display: block; }` (chỉ 1 rule duy nhất, sạch).
- **`js/systems/lifeSkills.js`:** Di dời 6 bãi khai khoáng/đốn củi quanh Thiên Thành ra bãi cỏ thoáng ngoài thành (`x: 1890..2220`) hết chồng NPC/tường thành/`Tháp Chuông Cổ`/cổng Sơn Môn; thêm nền pill tối tương phản cao cho nhãn chữ.
- **`js/render/renderer.js`:** Thêm nền pill tối tương phản cao cho nhãn công trình (`Đan Đường Thiên Thành`...), `Truyền Tống Trận`, `Địa Mạch Thành (+50% TV)`, `Khu Chợ Trời`, `Sơn Môn`, `Cổng Gia Viên`.
- **`js/render/hud.js`:** Nới khung góc trái (`pw: 282 → 336`) và tự co cỡ chữ để `Luyện Khí tầng 1 · Huyết Sát Ma Tông` hiển thị trọn vẹn không bị cắt `...`.
- **`css/hud-jx2.css`:** Nới `#pcHotbar button` lên `66×50px`, chữ `9px` để toàn bộ nút (`Đánh`, `Huyết Đao`, ..., `Nhiên Huyết`, `Thuộc Tính`) hiển thị rõ nét không mất chữ.
- **Kiểm chứng trên Chrome (`http://localhost:8080`):** Toàn bộ **PASS**, **0 lỗi Console**, **0 lỗi 404**.


### F. Bản Mobile (PWA + Android APK Cloud Build) & Hệ Thống Tự Động Cập Nhật Trong Game
- **Biểu tượng ứng dụng:** Tạo `assets/icons/icon-192.png` và `assets/icons/icon-512.png`.
- **Cấu hình Mobile PWA:** Thêm `manifest.json`, thẻ meta toàn màn hình iOS/Android & `apple-touch-icon` trong `index.html`.
- **Tự động cập nhật trong game (`version.json`, `sw.js`, `js/core/autoUpdater.js`):**
  - `sw.js` tương thích hoàn toàn với **streaming map kiểu GTA VI** (KHÔNG precache toàn bộ 906 PNG, chỉ cache shell cơ bản + cache sprite sau khi stream, `version.json` luôn lấy mới từ mạng `no-store`).
  - `autoUpdater.js` tự kiểm tra `version.json` khi mở game, mỗi 2 phút và khi quay lại app; có bản mới sẽ hiện thanh thông báo **"Cập nhật ngay"** (tự lưu game trước khi kích hoạt Service Worker mới & reload sạch cache).
  - Bắt `beforeinstallprompt` hỗ trợ nút **"📲 Cài App"** 1 chạm trên Android Chrome (kèm hướng dẫn Safari iOS).
- **Nối dây vào game:** Gắn `initAutoUpdater(G)` trong `js/core/game.js`, thêm mục **"Bản Điện Thoại & Tự Động Cập Nhật"** trong `js/systems/settingsUI.js`.
- **CI/CD GitHub Actions:**
  - `.github/workflows/deploy.yml`: tự đóng dấu `build` vào `version.json` và deploy lên GitHub Pages mỗi lần `git push`.
  - `.github/workflows/build-apk.yml`: workflow đóng gói file `dau-tu-dai-luc-mobile.apk` (Capacitor Android) khi chạy thủ công hoặc push tag `v*`.
- **Tài liệu & Git:** Tạo `README.md`, `.gitignore` và khởi tạo repository Git nhánh `main` sẵn sàng đẩy lên GitHub.
