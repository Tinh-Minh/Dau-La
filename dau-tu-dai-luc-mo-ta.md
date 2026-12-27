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


### G. Kết Nối Supabase Cloud (`iogyrqqdibtstzsltgny`) & Hoàn Thành Đợt 2 (Ký Ức NPC, Yêu/Ghét & Ngày/Đêm)
- **Supabase Cloud (`js/services/supabaseCloud.js`):**
  - Tạo schema 9 bảng bật RLS (`player_profiles`, `game_saves`, `market_listings`, `market_payouts`, `world_chat_messages`, `arena_fighters`, `arena_matches`, `world_global_registry`, `auction_lots`) + schema riêng tư `app_private` (`account_credentials`, `account_sessions`) + 15 hàm RPC bảo mật.
  - Tự động nối adapter hybrid (Cloud-first + Local fallback) cho `authService`, `saveRepository`, `marketService`, `chatService`, `arenaService`, và `worldGlobalRegistry`.
  - Đã kiểm chứng thực tế: đăng ký / lưu / tải game qua Supabase RPC OK; tin nhắn `Thiên Đạo` hiển thị trực tiếp trong tab `Thế Giới` trên Chrome.
- **Dọn lỗi Đợt 1:**
  - `assetLoader.js`: hạ lượng sprite khởi động từ `~297` xuống **`151 / 906`** (~50% nhẹ hơn).
  - `enemy.js`: đẩy vùng cấm spawn quái tinh anh quanh cổng thành lên `520px` (quái thường `380px`).
  - `worldMap.js`: thêm nền chuyển sắc, dáng núi, viền sáng xanh lá đánh dấu vùng đang stream (`[0, 5]`), nhãn cảnh giới đề xuất.
  - `hud-jx2.css`: đẩy `#worldChat` lên `bottom: 72px` để không đè lên `LMB Đánh` / `1 Huyết Đao` của `#pcHotbar`.
  - `settingsUI.js`: sửa độ rộng badge `🟡 Local` / `🟢 Cloud Online` (`width:auto;min-width:max-content;white-space:nowrap;flex-shrink:0`).
- **Đợt 2 — Linh Hồn Thế Giới:**
  - Tạo `js/systems/worldClock.js`: chu kỳ Ngày/Đêm (Bình minh → Ban ngày → Hoàng hôn → Đêm khuya), tint ánh sáng dịu trên canvas, đồng hồ `N1 HH:MM` trên HUD, lịch trình sinh hoạt theo giờ cho NPC.
  - Tạo `js/systems/npcMemory.js`: thanh cảm xúc 8 bậc **`-1000..+1000`** (*Cừu Địch → Oán Ghét → Khó Chịu → Xa Lạ → Quen Biết → Thân Thiết → Tri Kỷ → Tâm Đầu Ý Hợp*), lưu tối đa **15 ký ức** mỗi NPC, mạng lưới **`NPC_SOCIAL_GRAPH`** lan truyền cảm xúc `±15–28%` giữa các NPC liên đới (kèm `Đầu Bếp Quán Trọ` ↔ `Chủ Quán Thanh Vân` ↔ `Bác Nông Dân`).
  - Nối vào `relationship.js`, `saveSystem.js`, `game.js`, `renderer.js`, `hud.js`.
- **Kiểm chứng:** `9/9` file qua `node --check`, unit-test `worldClock` + `npcMemory` PASS, test live trên Chrome PASS (**0 console error, 0 failed request**).


## Đợt 3, 4 & 5 — Kinh Tế Cung–Cầu Động, Bảng Đơn Hàng, Rèn Phôi/Độ Bền, Tin Đồn, Đấu Giá Hội & Cầm Đồ/Vay Nợ

- **Đợt 3 (`js/systems/economyEngine.js`, `js/systems/commissionBoard.js`, `js/systems/stallSystem.js`, `js/systems/tradeUI.js`, `js/core/uiManager.js`):**
  - Thêm `economyEngine.js`: hệ số khan hiếm riêng cho 10 vùng (`REGION_PRICE_PROFILES`), áp lực cung vượt cầu giảm tối đa `-40%` (tự hồi theo thời gian qua `updateEconomy`), sự kiện thị trường xoay theo ngày game (`worldClock`), và hệ thống nhu cầu NPC động (`rollNpcNeed` / `doesItemMatchNpcNeed`, khách sẵn sàng trả `+15%..+45%` đúng món cần, từ chối cộng giá cho Phế Đan).
  - Thêm `commissionBoard.js`: Bảng Đơn Đặt Hàng hằng ngày (Luyện Đan / Rèn Binh / Nông Sản / Yêu Đan), nhận đơn được cọc trước 30%, giao đúng hạn tăng uy tín nghề + hảo cảm NPC (`adjustNpcSentiment`), quá hạn tự động fail & trừ uy tín.
  - Tích hợp tab `📋 Bảng Đơn Hàng` vào thanh điều hướng Thương Hội (`uiManager.js`) và hiển thị giá vùng + sự kiện nóng trong `stallSystem.js` & `tradeUI.js`.

- **Đợt 4 (`js/systems/forging.js`, `js/systems/alchemy.js`, `js/systems/rumorEngine.js`, `js/systems/stallSystem.js`):**
  - **Sửa lỗi gốc:** Bổ sung tham số `homesteadBonusPct = 0` bị thiếu trong `getEnhanceInfo(item)` ở `forging.js` (trước đó sẽ gây `ReferenceError` khi mở/đập đồ ở Lò Rèn).
  - Thêm đúc trang bị từ phôi (`FORGE_BLUEPRINTS`, `craftEquipmentFromBlueprint`) gắn chữ ký người rèn `craftedBy`, độ bền `durability`/`maxDurability` (`damageEquippedDurability`, `repairItem`, `repairAllEquipped`), và nút Đúc/Sửa ngay trong UI Lò Rèn.
  - Cập nhật `alchemy.js`: gắn `craftedBy`, `purity`, `hasDefect`, `isWaste` cho đan tự luyện; cộng uy tín Đan Sư và tung tin đồn khi luyện ra Cực Phẩm/Thần Đan.
  - Thêm `rumorEngine.js`: lưu tin đồn toàn đại lục (`spreadRumor`, `getRecentRumors`) và phân loại danh tiếng/truy nã (`getReputationStatus`).
  - Hậu quả tại `stallSystem.js`: bán Phế Đan cho NPC sẽ gây ngộ độc, tụt hảo cảm `-120`, cộng Tai Tiếng `+35`, Truy Nã `+18`, tụt uy tín Đan/Thương và tung tin đồn cảnh báo; bán Cực/Thần Đan tăng hảo cảm & tung tin đồn tốt.

- **Đợt 5 (`js/systems/auctionHouse.js`, `js/systems/profileUI.js`, `js/core/saveSystem.js`, `js/core/game.js`, `js/core/uiManager.js`):**
  - Thêm `auctionHouse.js`: Đấu Giá Hội định kỳ theo ngày game với 3 lô vật phẩm hiếm và các phú gia NPC tranh giá theo tính cách; hệ thống Vay Nợ (15% lãi suất, hạn 3 ngày, quá hạn bị ghi danh Truy Nã & tung tin đồn, sửa lỗi trùng ID khi tạo 2 khoản vay/cầm cùng mili-giây); Tiệm Cầm Đồ (cầm 60% giá thị trường, chuộc 75% trong 3 ngày, cấm cầm Đan Lô Cấp Thần).
  - Tích hợp tab `🏛️ Đấu Giá & Cầm Đồ` vào Thương Hội (`uiManager.js`), hiển thị Danh Tiếng/Truy Nã & Tin Đồn gần đây trong `profileUI.js`.
  - Lưu & migrate (`v: 20`) `economyState`, `commissions`, `reputation`, `rumors`, `auctionState`, `loans`, `pawnedItems` trong `saveSystem.js`; gắn `openCommissions`, `openAuction`, `updateEconomy` vào `game.js`.

- **Kiểm chứng:** `12/12` file qua `node --check`; toàn bộ 5 nhóm unit test Node.js (Economy Engine, Forging bugfix/crafting/durability, Rumor Engine & Reputation, Commission Board, Auction House/Loans/Pawnshop) đều PASS.


### Đợt kiểm định & sửa lỗi sâu Đợt 3–5
- **Đồng bộ `economyEngine.js` với `worldData.js` & `items.js`:**
  - Sửa toàn bộ tên và hệ số giá của 10 vùng `REGION_PRICE_PROFILES` khớp 1:1 với `REGIONS` trong `js/config/worldData.js` (trước đó 9/10 vùng bị lệch tên/ID và có 2 vùng không tồn tại), sửa `rollNpcNeed` ưu tiên vùng `[3, 5, 6, 7]`.
  - Mở rộng `classifyItemCategory` nhận đủ nhóm vật liệu thực tế (`crop_*`, `copper_ore`, `black_iron`, `spirit_crystal_ore`, `spirit_wood`, `bamboo_wood`, `fish_*`, `beast_hide`, `beast_bone`, `dish_*`, `tuvi_pill`, `xp_scroll`) và bắt `item.pillQuality === 'waste'`.
  - Vá `ensureEconomyState` điền đủ 6 khóa uy tín khi load save cũ bị thiếu khóa; sửa `getActiveMarketEvent` không reset `eventDay` về ngày 1 khi gọi với `clock = null`.
- **Sửa lỗi logic `commissionBoard.js`:** Chặn Phế Đan khi chỉ có `pillQuality: 'waste'` (trước đó `QUALITY_RANK['waste'] || 2` bị nâng thành Trung Phẩm `2`).
- **Sửa lỗi mất đồ/mất vàng khi đầy túi trong `auctionHouse.js` & `forging.js`:** Kiểm tra `addItemToBag` (125/125) trước khi trừ Linh Thạch / nguyên liệu / chốt lô đấu giá / chuộc đồ cầm cố. Mở hiển thị toàn bộ túi đồ trong Tiệm Cầm Đồ (thay vì `slice(0, 8)`) và khóa nút cầm cố với Đan Lô Cấp Thần.
- **Hoàn thiện `forging.js` & `combat.js`:** Đưa các nút **Sửa Đồ Đang Mặc / Đúc Vũ Khí / Đúc Giáp** ra ngoài điều kiện `!selItem`/`info.isMax` để luôn dùng được; gắn hao mòn độ bền thực tế (`damageEquippedDurability`) vào `absorbGuard` trong `js/systems/combat.js` (xác suất 15% mỗi lần nhận đòn).
- **Chặn exploit `tradeUI.js`:** Gỡ `recordMarketSale` khỏi lúc *đăng bán* lên Chợ Liên Tài Khoản (tránh đăng/hủy lặp để cày Uy Tín Thương Nhân và ép giá vùng).
- **Kiểm chứng:** `node --check` 77/77 file JS (`0` lỗi); 7/7 nhóm deep unit test Node.js (ESM) PASS (`REGION_PRICE_PROFILES`, `classifyItemCategory`, partial reputation/`clock=null`, `commissionBoard` waste guard, `auctionHouse` full-bag guard, `forging` full-bag/craft/durability/repair, `rumorEngine`).


### H. Hoàn Thành Kiểm Chứng Chrome Đợt 3–5 & Sửa Lỗi Tràn Ngang Thương Hội
- **`js/core/uiManager.js`:** Rút gọn nhãn 6 tab Thương Hội (`Tụ Bảo`, `Sạp Hàng`, `Đơn Hàng`, `Đấu Giá`, `Chợ`, `Giao Dịch`) — chiều rộng thanh tab giảm từ `940px → 552px`.
- **`css/ui-pages.css`:** Cho phép `.ui-nav-tabs` xuống dòng (`flex-wrap: wrap; max-width: 100%; min-width: 0;`), sửa triệt để lỗi tràn ngang `+147px` (`dlgW: 1360`, `dlgScrollW: 1357`, `overflowPx: 0`).
- **`js/systems/alchemy.js`:** Đổi màu chữ `"Vùng Hỏa Hầu Hoàn Hảo"` sang `#3e2723` rõ nét trên nền kem.
- **Kiểm chứng thực tế trên Chrome (`http://localhost:8080`):** Toàn bộ **Chợ, Đơn Hàng, Đấu Giá, Sạp Hàng, Giao Dịch, Lò Rèn, Đan Đường, Hồ Sơ PASS**, **0 lỗi Console**, **0 lỗi 404 / mạng**.


### I. Lưu Quy Tắc Kiểm Chứng & Phòng Lỗi (`AGENTS.md`)
- Tạo `AGENTS.md` (theo đề xuất `/learn` đã được người dùng duyệt) gồm 4 quy tắc bắt buộc: đọc file thật trước khi kết luận lỗi, đối chiếu trực tiếp bảng ID gốc (`worldData.js` / `items.js`), kiểm tra an toàn giao dịch trước khi trừ tài nguyên, và kiểm chứng kép (`node --check` + unit test + test trực tiếp trên Chrome).


### J. Hoàn Thành Đợt 6 — Cửa Hàng Sơn Môn, Trung Thành Đệ Tử & Tâm Trạng Gia Đình (6/6 Đợt `plan.md`)
- **`js/systems/sectSystem.js`:**
  - Bổ sung **Cửa Hàng Sơn Môn** (`ensureSectShopState`, `depositItemToSectShop`, `processSectShopSales`): đệ tử trồng thuốc (`garden`) & đi lịch luyện (`expedition`) tự động nhập hàng vào kho cửa hàng phái (kể cả khi túi người chơi đầy `125/125`, chống mất đồ!).
  - Khách NPC qua đường tự mua hàng định kỳ (`~45s`) chảy Linh Thạch thẳng vào Quỹ Sơn Môn + tab **`🏪 Cửa Hàng`** (xem tồn kho, tổng doanh thu, nhật ký bán hàng, nút **"⚡ Bán nhanh 1 lô"**).
  - Bổ sung chỉ số **Trung thành (`loyalty 0–100`)** & nút **`🎁 Khao Thưởng (30 LT)`** (`rewardDisciple`: `+18` trung thành, `+45 EXP`).
- **`js/systems/familySystem.js`:**
  - Bổ sung **Tâm trạng (`mood 0–100`)** & **Tâm nguyện ngẫu nhiên (`FAMILY_WISHES`)** cho Đạo Lữ và từng người con.
  - Thêm `careForSpouse(G, 35)` (tăng tâm trạng, cộng `+25` hảo cảm & ghi ký ức vào `npcMemory.js`) và `fulfillChildWish(G, childId)` (tăng tâm trạng & EXP nuôi dưỡng).
  - Sửa tương phản chữ nút `#haveChildBtn` (`#fff8e1` trên nền hồng đậm).
- **`js/systems/relationship.js`:** Sửa tương phản chữ nút `#relMarryBtn` (`#fff8e1`).
- **Kiểm chứng:** `3/3` file qua `node --check`, unit-test Node ESM PASS (doanh thu cửa hàng phái, trung thành đệ tử, tâm trạng/hảo cảm đạo lữ & mong ước con cái), test trực tiếp Chrome (`Sơn Môn` & `Gia Đình`, **`overflowPx: 0`**, **0 lỗi Console**, **0 lỗi 404**).


### K. Đổi Giao Diện Các Trang Riêng (`.ui-page`) Sang Tông Xanh Lam Sương Mù Cân Bằng
- **`css/ui-pages.css`:** Chuyển toàn bộ theme modal full-page (`.ui-page`, header, footer, panel, card, tab, ô túi đồ, ô trang bị, bảng, input, scrollbar) sang nền pha trộn **xanh lam sương mù cân bằng** lấy cảm hứng từ ảnh tham chiếu (không quá tối, không quá sáng, chữ trắng mây & nhấn vàng kem rõ nét).
- Đồng bộ màu chữ/nền inline cũ trong các modal (`Túi Đồ`, `Thuộc Tính`, `Gia Đình`, `.ring-pill`, `.prof-meta-card`, `.ui-stat-row`, `.ui-combat-cell`, `.ui-status-banner`, `.ui-slot-lbl`, `.ui-inspector-empty`) để đảm bảo độ tương phản cao trên toàn game.
- **Kiểm chứng trực tiếp trên Chrome (`http://localhost:8080`):** Toàn bộ **Bản Đồ, Chợ, Cài Đặt (badge `🟡 Local` gọn đẹp), Câu Cá, Túi Đồ, Gia Đình, Thuộc Tính** đều đạt thẩm mỹ cao, **`overflowPx: 0`**, **0 lỗi Console**.


### L. Nâng Cấp Hệ Thống Trồng Cây Thực Tế (`js/systems/farming.js`)
- **9 loại cây có thời gian lớn riêng biệt:** từ `45s` (*Lúa Ngọc*) đến `300s` (*Phượng Vĩ Thảo Ngàn Năm*), chia 2 nhánh Nông sản & Dược liệu.
- **Hiện danh sách hạt giống ngay cả khi ô đất trống:** lại gần ô đất trong Gia Viên nhấn `E` → hiện ngay toàn bộ hạt giống đang có với nút **`⛏️ Cuốc & Gieo`** (tự cuốc đất và gieo luôn).
- **Hệ thống sâu bệnh, cỏ dại & chăm sóc thật như đời thực (`CROP_DISEASES`, `rollPlotRandomEvents`):**
  - 3 loại tình trạng: **Sâu Ăn Lá (`pest`)**, **Nấm Mốc Héo Rũ (`blight`)**, **Khô Hạn Nứt Đất (`drought`)** + **Cỏ dại (`weedy`)** + **Sức khỏe (`health 0–100`)**.
  - 4 thao tác chăm sóc: **💧 Tưới Nước** (`-30%` thời gian chín & chữa khô hạn), **🧪 Chữa Bệnh / Bắt Sâu** (`15–22 LT`, `+25` sức khỏe), **🌿 Làm Cỏ** (miễn phí, xóa phạt `-15%` tốc độ), **✨ Bón Phân Linh** (`25 LT`, `+20%` tốc độ & tăng tỷ lệ ra cây hiếm).
- **Tỷ lệ phẩm chất / đột biến khi thu hoạch (`rollHarvestRarity`):** 5 bậc dựa trên mức độ chăm sóc — *Kém Chất Lượng (Bị Bệnh)*, *Thường*, *Tinh Phẩm*, *Quý Hiếm* (`+1 herb_1000` + `+20 LT`), *Đột Biến Tiên Phẩm* (`+2 sản lượng` + `+1 herb_10000` + `+55 LT`).
- **An toàn giao dịch:** Kiểm tra túi đồ `< 123/125` trước khi thu hoạch để không mất cây/vật phẩm.
- **Kiểm chứng:** `node --check farming.js` OK, unit-test ESM PASS toàn bộ luồng bệnh/cỏ/chăm sóc/đột biến hiếm/túi đầy.


### M. Đại Tu Hệ Thống Câu Cá Trực Tiếp Trên Màn Hình Game & NPC Thương Nhân Cần Câu Độc Quyền
- **Nguyên nhân lỗi cũ:** Thanh câu cá trong modal cũ đặt trùng màu `#F3E7C9` cho cả nền lẫn vùng trúng nên không thấy khoảng trúng cá.
- **Câu cá trực tiếp trên thế giới (`js/systems/lifeSkills.js`, `js/render/renderer.js`, `js/core/game.js`):**
  - Bỏ popup modal riêng: lại gần bờ sông/hồ/ao Gia Viên quăng cần sẽ hiện **thân cần cong + dây câu + phao nổi gợn sóng** trên mặt nước, và **thanh canh lực ngay trên đầu nhân vật** với 3 vùng màu rõ rệt (**đỏ đậm = hụt**, **xanh lá = trúng cá**, **vàng = hoàn hảo `+12 LT` & `+35% XP`**). Nhấn **`E` / `Space` / `Click`** để giật cần!
  - **4 loài/phẩm chất cá có tốc độ & độ khó khác nhau (`FISH_SPECIES`):** *Cá Chép Vàng (`0.72×`, vùng `34%`)*, *Cá Hồi Băng (`1.12×`, vùng `25%`)*, *Cá Koi Linh Thủy (`1.54×`, vùng `18%`, giật lắc)*, *Rương Báu Đáy Hồ (`1.92×`, vùng `13%`, `+180 LT` + `Ngọc Trai Linh Thủy`)*.
  - Có **tỷ lệ giật hụt & tuột cá** thật theo từng loài và độ xịn của cần câu.
- **4 bậc Cần Câu Linh Bảo (`FISHING_RODS`, `openRodShopUI`):** *Cần Trúc Sơ Cấp (0 LT)*, *Cần Linh Mộc (150 LT)*, *Cần Băng Ngọc (480 LT)*, *Cần Thần Ngư Long Vương (1200 LT)*.
- **NPC Thương Nhân Cần Câu độc quyền:** Tạo sprite riêng hoàn toàn mới **`assets/sprites/npc_rod_merchant.png`** (`192×192`, nền trong suốt), đăng ký trong `assetLoader.js`, đặt tại Thiên Thành (`1015, 1120`) trong `worldData.js` và nối menu `story.js` → `openRodShopUI`.
- **Kiểm chứng:** `6/6` file qua `node --check`, unit-test Node ESM PASS, test trực tiếp Chrome (`G.openRodShop()` **PASS `overflowPx: 0`**, `npc_rod_merchant.png` HTTP `200`, **0 lỗi Console**, **0 lỗi mạng**).


### N. Tồn Kho Giới Hạn + Thời Gian Làm Mới, Mua Vào Túi Trước Khi Dùng & Thanh Sử Dụng Nhanh (4 Ô)
- **Hệ thống tồn kho & làm mới (`js/systems/shopStock.js`):** Quản lý số lượng tối đa & đếm ngược thời gian restock thực (`P.shopStockState`) — hết hàng khóa mua kèm đếm ngược (`7p59s`, `45s`...), hết giờ tự động nhập mới.
- **Mua vào Túi đồ trước khi sử dụng (`js/systems/lifeSkills.js`, `js/systems/farming.js`, `js/systems/shopBag.js`):**
  - **Cần Câu:** *Cần Linh Mộc (`3/3`, `180s`)*, *Cần Băng Ngọc (`2/2`, `300s`)*, *Cần Thần Ngư Long Vương (`1/1`, `480s`)*. Mua xong nằm trong **`P.bag`** (`kind: 'fishing_rod'`), **không tự động trang bị** — kiểm tra đầy túi (`125/125`) & tồn kho trước khi trừ tiền.
  - **Hạt Giống:** Nông sản (`10/10`, `90s`), Dược liệu (`4–6`, `150–240s`). Mua xong nằm trong **`P.bag`** (`kind: 'seed'`), hỗ trợ đọc gộp cả hạt cũ trong `hs.seeds`.
- **Thanh Sử Dụng Nhanh 4 ô trên màn hình chính (`js/systems/quickUse.js`, `index.html`, `css/hud-jx2.css`, `js/core/saveSystem.js`, `js/core/game.js`):**
  - Lưu bền vững `P.quickSlots`, gắn trực tiếp từ Túi Đồ qua nút **`📌 Ô Nhanh`** cho **Cần câu, Hạt giống, Đan dược, Đan Lô**.
  - 1 chạm ngay màn hình chính để đổi cần câu, gieo nhanh hạt giống khi đứng cạnh ô đất Gia Viên, hoặc uống đan dược không cần mở túi.
- **Kiểm chứng:** `7/7` file qua `node --check`, unit-test Node ESM PASS, test Chrome (`#quickUseBar` **PASS không đè HUD/Chat**, Rod Shop hiện `Kho: 3/3`, `2/2`, `1/1`, **0 lỗi Console**, **0 lỗi mạng**).


## Đợt Mở Rộng Thế Giới ×50, 480 Bãi Quái & Sửa Lỗi Bí Cảnh / Phó Bản
- **Nguyên nhân gốc rễ không vào được Bí Cảnh/Phó Bản:**
  - `js/core/game.js` thiếu import `resetOverworldMonstersToHome` từ `../entities/enemy.js`, gây lỗi `ReferenceError: resetOverworldMonstersToHome is not defined` (dòng 355, 362, 389) mỗi khi vào/ra phó bản.
  - `js/systems/story.js` kiểm tra cổng sau các điểm thu thập và bán kính tương tác chỉ `76px` (nhỏ hơn sprite cổng `96×96`).
- **Sửa & nâng cấp vòng đời Bí Cảnh / Phó Bản (`js/systems/portalManager.js`, `js/core/game.js`, `js/core/saveSystem.js`, `js/systems/story.js`, `js/render/renderer.js`, `js/render/worldMap.js`):**
  - Bổ sung import `resetOverworldMonstersToHome` trong `game.js`.
  - Ưu tiên kiểm tra cổng trước điểm thu thập và tăng bán kính tương tác lên **`120px`**.
  - Khi hạ boss và rời bí cảnh (`exitDungeon`), cổng **tự đóng & biến mất** khỏi bản đồ và thế giới, đồng thời lưu bền vững `portalStates` vào `saveSystem.js`.
  - Sau **`180–360` giây** ngẫu nhiên, cổng tái xuất ở một **vị trí ngẫu nhiên hợp lệ** mới trong khu vực (tránh thành và nước sâu).
  - Bổ sung nền tối (dark pill) cho nhãn cổng trong `renderer.js` và hiển thị trạng thái đếm ngược trên sidebar `worldMap.js`.
- **Mở rộng bản đồ gấp 50 lần & 480 bãi quái (`js/config/constants.js`, `js/systems/monsterCamps.js`, `js/render/worldMap.js`):**
  - Kích thước mỗi khu vực tăng từ `4200 × 2800` lên **`29700 × 19800`** (**`50.005×`** diện tích); tổng đại lục **`149780 × 39920`**. Các thành giữ nguyên kích thước gốc; khe núi & cầu tự tính lại theo `ZONE_W/ZONE_H`.
  - Thêm **`48` bãi quái / khu vực × `10` khu vực = `480` bãi quái** có đánh dấu trên bản đồ đại lục, dùng cơ chế streaming theo khoảng cách (`CAMP_STREAM_IN_DIST = 3400`, `CAMP_STREAM_OUT_DIST = 4800`, giới hạn `120` quái bãi active) để giữ FPS ổn định.
- **Kiểm chứng:**
  - `node --check` PASS `8/8` file.
  - Unit test Node ESM PASS: tỉ lệ diện tích `50.005×`, `480` bãi quái, `10/10` phó bản build hợp lệ, vòng đời đóng/tái xuất cổng tại tọa độ mới hợp lệ, streaming spawn (`9` quái) & hibernate (`0` quái ở xa).
  - Live Chrome PASS (`http://localhost:8080/?v=portals50x_fix2`): `enterDungeon('wolf_cave')` OK (`7` quái, có boss), hạ boss + `exitDungeon()` OK, `portalStates.wolf_cave = { closed: true, waitSec: 219, x: 2975, y: 1384 }`, World Map `overflowPx: 0`, **`0` lỗi console**, **`87/87` HTTP 200**.


## Phát Hành Bản Android APK `v1.1.0` Lên GitHub Releases
- Sửa lỗi tên GitHub Action trong `.github/workflows/build-apk.yml`: `softprops/action-release@v2` → `softprops/action-gh-release@v2`, bổ sung cấu hình `android/local.properties` tự động từ `$ANDROID_HOME`/`$ANDROID_SDK_ROOT` và tên bản phát hành tiếng Việt kèm `generate_release_notes: true`.
- Nâng `version.json` lên **`1.1.0`** (`build: 202612221145`).
- Đẩy commit và tag **`v1.1.0`** lên GitHub để Actions tự động build **`dau-tu-dai-luc-mobile.apk`** và đính kèm vào trang Releases.


## Chuyển GitHub Pages Thành Trang Chỉ Tải APK Android
- Tạo **`download/index.html`**: giao diện tối giản xanh lam chuyên dùng để tải **`dau-tu-dai-luc-mobile.apk`** từ GitHub Releases (`releases/latest/download/dau-tu-dai-luc-mobile.apk`), tự đọc `version.json` để hiện phiên bản, ghi chú cập nhật, mã build và hướng dẫn cài đặt 3 bước trên Android.
- Cập nhật **`.github/workflows/deploy.yml`**: GitHub Pages chỉ đóng gói và xuất bản thư mục `public/` gồm `index.html` (trang tải), `version.json`, và `assets/icons/icon-192.png`/`icon-512.png` — **không** xuất bản bản game web lên GitHub Pages.
- File `index.html` gốc của game vẫn được giữ nguyên để phục vụ phát triển nội bộ và để `build-apk.yml` đóng gói vào file `.apk`.


## Thiết Kế Lại UI Chuyên Dụng Mobile & Đóng Gói App Độc Lập (APK + Windows EXE)
- **UI Mobile App (`css/mobile-ui.css`, gắn vào `index.html`):**
  - Hỗ trợ đầy đủ `env(safe-area-inset-*)` cho màn hình tai thỏ và thanh cử chỉ Android.
  - `#topTools`: thu gọn thành 1 hàng trượt ngang mượt (`flex-wrap: nowrap; overflow-x: auto`), không che màn hình chơi.
  - `#worldChat`: dời lên góc trên-trái, không còn đè lên joystick và cụm nút trái.
  - `#L` và `#R`: cụm nút ngón cái ARPG gọn đẹp (`sk-btn` tròn, `sk-ult` nổi bật, `dash-btn` riêng, nút `Đánh` lớn).
  - `#quickUseBar` và `#companionCmdBar`: xếp tách biệt ở giữa đáy (hoặc phía trên `#R` với màn dọc hẹp `<= 680px`), không chồng lấn.
  - Toàn bộ modal `.ui-page` chuyển sang **toàn màn hình `100vw × 100dvh`** trên thiết bị nhỏ (`<= 900px` hoặc chiều cao `<= 540px`).
- **App Windows PC độc lập (`desktop/main.js`, `desktop/package.json`, `.github/workflows/build-exe.yml`):**
  - Dùng Electron đóng gói toàn bộ tài nguyên game vào `desktop/www/` bên trong file **`dau-tu-dai-luc-windows.exe`** (chạy trực tiếp trên PC, không cần web/GitHub Pages, hỗ trợ `F11` toàn màn hình).
  - GitHub Actions (`windows-latest`) tự động build và đính kèm `dau-tu-dai-luc-windows.exe` vào cùng Release với `dau-tu-dai-luc-mobile.apk`.
- **Cập nhật trang tải (`download/index.html`) & `version.json` (`v1.2.0`):**
  - Bổ sung 2 nút tải rõ ràng: **Android (`.apk`)** và **PC Windows (`.exe`)**.
  - Đẩy commit và tag **`v1.2.0`** lên GitHub.


## Nâng Cấp Auto-Updater Mức 1 Cho App `.apk` & `.exe` (`v1.2.1`)
- **`js/core/autoUpdater.js`:**
  - Tách biệt đọc phiên bản **nội bộ `./version.json`** (đóng gói trong `.apk`/`.exe`) và kiểm tra **từ xa** qua GitHub Pages (`tinh-minh.github.io/Dau-La/version.json`) kèm dự phòng `raw.githubusercontent.com`.
  - So sánh semver chuẩn (`compareSemver`) + mã `build`, chỉ báo khi bản trên GitHub thực sự mới hơn bản đang cài.
  - Khi bấm nút cập nhật: tự lưu tiến trình (`saveGameState`), sau đó kích hoạt tải thẳng **`dau-tu-dai-luc-mobile.apk`** (Android) hoặc **`dau-tu-dai-luc-windows.exe`** (Windows PC) từ GitHub Releases.
- **`desktop/main.js`:** Thêm `setWindowOpenHandler` mở link tải `.exe` bằng trình duyệt/download manager của Windows, không rời khỏi cửa sổ game.
- Đẩy commit và tag **`v1.2.1`** lên GitHub.


## Fix Toàn Diện UI Mobile & Khóa Bắt Buộc Màn Hình Ngang (`v1.2.2`)
- **Căn chỉnh `css/mobile-ui.css` theo tọa độ thật của `js/render/hud.js` (Khung nhân vật `x: 10..346, y: 8..114`, Minimap `x: VW-196..VW-12, y: 52..164`):**
  - `#topTools`: bắt đầu sau khung nhân vật (`left: 354px`, cao `38px`, trượt ngang 1 hàng).
  - `#zoomTools`: đặt ngay dưới minimap (`top: 168px; right: 12px`), không còn đè bản đồ nhỏ.
  - `#worldChat`: đặt ngay dưới khung nhân vật (`top: 120px; left: 10px`), cố định các tab `Thế Giới / Mua Bán / Hệ Thống` trên 1 hàng (`white-space: nowrap`), `max-height: 112px`.
  - `#L`: cụm 3 cột thấp sát góc dưới-trái (`bottom: 10px; left: 10px`).
  - `#R`: cụm nút ngón cái gọn sát góc dưới-phải (`sk-btn: 42px`, `.a: 42px`).
  - `#quickUseBar` & `#companionCmdBar`: nằm gọn ở giữa đáy (`left: 50%; transform: translateX(-50%)`).
- **Bắt buộc chơi ở màn hình ngang (không cho chơi dọc):**
  - **`manifest.json`:** `"orientation": "landscape"`.
  - **`.github/workflows/build-apk.yml`:** tự động vá `AndroidManifest.xml` thêm `android:screenOrientation="sensorLandscape"` cho `MainActivity`.
  - **`index.html` + `css/mobile-ui.css`:** thêm **`#rotateLandscapeOverlay`** tự hiện khi máy ở chế độ dọc (`@media (orientation: portrait) and (max-width: 900px)`), ẩn hoàn toàn giao diện game cho đến khi xoay ngang.
  - **`js/core/game.js`:** gọi `screen.orientation?.lock?.('landscape')` khi chuyển sang chế độ Mobile.
- Đẩy commit và tag **`v1.2.2`** lên GitHub.


## Nâng Cấp Auto-Updater Mức 2 — Tự Tải & Cài Đặt Trong App (`v1.3.0`)
- **PC Windows (`desktop/package.json`, `desktop/preload.js`, `desktop/main.js`, `.github/workflows/build-exe.yml`):**
  - Chuyển target Windows từ `portable` sang **`nsis`** (`dau-tu-dai-luc-windows.exe` + `latest.yml` + `.blockmap`) để hỗ trợ **`electron-updater`** đầy đủ.
  - Tự động kiểm tra, tải ngầm `%` trong game và gọi **`quitAndInstall()`** để tự cài đè & khởi động lại app.
- **Android APK (`mobile/android-plugins/ApkUpdaterPlugin.java`, `.github/workflows/build-apk.yml`):**
  - Bổ sung plugin native Capacitor **`ApkUpdaterPlugin`** (zero dependency bên thứ 3), tải trực tiếp `.apk` mới vào bộ nhớ app kèm tiến trình **`0–100%`**, sau đó mở hộp thoại cài đặt gốc của Android qua `FileProvider` (`REQUEST_INSTALL_PACKAGES`).
- **Cầu nối client (`js/core/autoUpdater.js`):** Tự nhận diện `window.desktopUpdater` (Windows) hoặc `window.Capacitor.Plugins.ApkUpdater` (Android), hiển thị tiến trình tải ngay trong `#gameUpdateBanner`, giữ fallback web/local.
- Đẩy commit và tag **`v1.3.0`** lên GitHub.


## Fix Triệt Để GitHub Pages Vẫn Hiện Game Thay Vì Trang Tải APK/EXE
- **Nguyên nhân đã xác minh:** Truy cập trực tiếp `https://tinh-minh.github.io/Dau-La/` trả về `index.html` gốc của repo (`<title>Đấu Tu Đại Lục — Đại Lục 10 Khu Vực</title>`), chứng tỏ GitHub Pages đang cấu hình **Deploy from a branch (`main` / root)** và bỏ qua `.github/workflows/deploy.yml`.
- **Cách sửa triệt để (hoạt động dù GitHub Pages dùng Branch hay Actions):**
  - Chuyển file game chính sang **`game.html`**.
  - Đặt trang chỉ tải APK + EXE (`download/index.html`) trực tiếp thành **`index.html`** ở thư mục gốc.
  - Cập nhật **`.github/workflows/build-apk.yml`** và **`.github/workflows/build-exe.yml`** copy `game.html` → `www/index.html` khi đóng gói `.apk` và `.exe` (giữ nguyên toàn bộ `sw.js`, `manifest.json`, `desktop/main.js`).


## Đại Tu Giao Diện Mobile 16:9, Sửa Nút Hủy Chiêu & Khắc Phục Đè Popup (`v1.4.0`)

- **R1 — Sửa nút hủy chiêu (`#skillCancelZone`) (`game.html`, `css/style.css`, `css/mobile-ui.css`, `js/core/input.js`):**
  - Chuyển `#skillCancelZone` sang biểu tượng dấu `✕` hình tròn nền đỏ, kích thước `box-sizing: border-box` bằng đúng kích thước nút kỹ năng (`--sk-size`), đặt phía trên cụm chiêu `s5`/`s6` và lệch trái so với minimap.
  - Bổ sung rule `#ui [hidden], #skillCancelZone[hidden] { display: none !important; }` và reset `top`/`left`/`transform`, đảm bảo nút hủy chiêu ẩn hoàn toàn ở trạng thái bình thường, chỉ hiện khi nhấn vuốt kỹ năng (`pointerdown` → `pointermove`) và tự dọn trạng thái trên `pointerup`, `pointercancel`, `lostpointercapture`, `blur`, `visibilitychange`.
- **R2 — Đại tu giao diện HUD Mobile màn hình ngang 16:9 4 cụm (`game.html`, `css/mobile-ui.css`, `js/render/hud.js`, `js/core/input.js`, `js/core/game.js`):**
  - **Góc trên-trái (`js/render/hud.js`, `js/core/game.js`):** Avatar tròn kèm vòng tiến trình XP vàng `#F5C451`, thông tin cấp độ / cảnh giới / Đạo Hạnh / Linh Thạch gọn nhẹ, tối đa 1 pill trạng thái và thẻ nhiệm vụ bán trong suốt bên dưới; hỗ trợ chạm avatar mở Hồ sơ (`openProfile`) và chạm thẻ nhiệm vụ mở Nhật ký Nhiệm vụ (`openQuestLogModal`).
  - **Góc trên-phải (`game.html`, `css/mobile-ui.css`, `js/render/hud.js`):** Minimap tròn (`--mm-size: clamp(76px, 21dvh, 96px)`) kèm cụm icon SVG trắng đơn sắc gọn một hàng (`#topTools` bỏ nền dày và ẩn các nút `.pc-only`) và nút `#mobileMoreBtn` ở mép minimap để mở `#mobileMoreDrawer`.
  - **Gom gọn HUD phụ & chống trùng ID (`js/core/game.js`, `js/render/hud.js`, `js/systems/settingsUI.js`):** Đưa đủ 7 action (`stall`, `market`, `arena`, `homestead`, `fish`, `sect`, `family`) vào `handleAction(k)` thống nhất; `applyControlMode('mobile')` chuyển trực tiếp các node `#companionCmdBar`, `#quickUseBar`, `#zoomTools` vào `#mobileDrawerModules` (và trả về `#ui` khi về `pc`) không nhân bản ID; `syncSkillButtons(G)` cập nhật nhãn/badge qua child spans mà không ghi đè SVG.
  - **Góc dưới-giữa & biểu ngữ nổi (`js/render/hud.js`, `css/mobile-ui.css`):** Thanh HP mảnh (`#4ADE80`/`#16A34A`, chuyển `#EF4444` khi HP thấp) kèm thanh MP `#38BDF8` mảnh bên dưới và pill Hồn Hoàn; căn chỉnh `#hagglePopup`, banner Địa Mạch/Tu Luyện, hộp thoại `G.D` và toast `G.mt` tránh chồng lấn các góc HUD.
  - **Góc dưới-phải (`css/mobile-ui.css`, `js/render/hud.js`):** Cụm chiến đấu hình cung quạt `#R` gồm nút Đánh thường tròn lớn (`--atk-size`), 2 nút phụ (`Lướt` `d` và `Cưỡi` `mount`), cùng 7 nút kỹ năng `s0..s6` xếp cung 2 tầng có nhãn ngắn `.sk-name` bên dưới và viền vàng `#F5C451` cho Tuyệt Kỹ (loại bỏ hiệu ứng tím trên nút chiêu mobile).
- **R3 — Rà soát & sửa lỗi đè toàn bộ 23 trang popup trên 16:9 (`css/ui-pages.css`, `css/mobile-ui.css`, `js/core/uiManager.js`, `js/systems/settingsUI.js`, `js/systems/shopBag.js`):**
  - Gộp toàn bộ rule responsive popup vào `css/ui-pages.css` (gỡ phần trùng lặp khỏi `css/mobile-ui.css`), bổ sung định nghĩa `.ui-grid-2-eq`, `.ui-grid-2-wide`, `.ui-grid-3` và mở rộng media query sang `@media (max-width: 960px), (max-height: 540px)` với `animation: none` trên mobile.
  - Áp dụng bố cục toàn màn hình `100vw × 100dvh`, thanh tab cuộn ngang, `.ui-panel { overflow-y: auto; }` chống cắt nút trên màn hình thấp `360..480px`, thu gọn chiều cao khung stage (`wmap`, `mount`, `forging`, `shopBag`, `profileUI`, `alchemy`), tối ưu `#ov` đăng nhập & chọn 23 võ hồn, và ẩn `#gameUpdateBanner` khi `body.ui-page-open`.
  - `uiManager.js` tự động đóng `#mobileMoreDrawer` và tắt `body.mobile-chat-open` khi mở modal; `settingsUI.js` và `shopBag.js` đồng bộ nút âm thanh / nút bỏ chọn `32×32`.
- **Đóng gói & Cache (`version.json`, `sw.js`, `www/`):** Nâng `version.json` lên `1.4.0`, cập nhật `SHELL_CACHE = 'dtdl-shell-v2'` và thêm `./css/mobile-ui.css`, `./game.html` vào `SHELL_FILES` trong `sw.js`, đồng bộ `game.html` → `www/index.html`.
- **Kiểm chứng (`GATE_RESULT.md`):**
  - `node --check` đạt **6/6** file JS (`hud.js`, `input.js`, `uiManager.js`, `game.js`, `settingsUI.js`, `shopBag.js`) và `sw.js` (0 lỗi cú pháp).
  - Kiểm chứng trực tiếp trên Chromium 1248 (`http://localhost:8080/game.html`) ở các độ phân giải `640×360`, `844×390`, `854×480`, `960×540` và dọc `390×844` + hồi quy PC `1280×720`: **0 lỗi Console/pageerror**, **0 lỗi HTTP mới** trong gameplay/HUD/popup, R1 `#skillCancelZone` hoạt động đúng, R2 4 cụm HUD không đè nhau, **23/23 popup** hiển thị vừa khung không tràn ngang/đè nút.


## Fix Fullscreen Tràn Viền Android, Icon 2 Hàng Ẩn/Hiện & Thu Gọn Popup (`v1.4.1`)
- **Ẩn thanh trạng thái đen trên Android (`.github/workflows/build-apk.yml`):**
  - Cấu hình `android:windowFullscreen="true"` và `android:windowLayoutInDisplayCutoutMode="shortEdges"` trong `styles.xml`.
  - Bổ sung `hideSystemBars()` (`WindowCompat.setDecorFitsSystemWindows(false)` + `WindowInsetsControllerCompat` ẩn `systemBars()`) trong `MainActivity.java` (`onCreate` & `onWindowFocusChanged`) để game tràn viền 100%.
- **Cụm icon góc trên-phải thu/mở 2 hàng bằng nút mũi tên (`game.html`, `css/mobile-ui.css`, `js/core/game.js`, `js/core/uiManager.js`):**
  - Thêm nút mũi tên **`#mobileToolsToggleBtn` (`◀`/`▶`)** ngay cạnh bánh răng cài đặt.
  - Khi bấm mũi tên sẽ mở **`#mobileToolsGrid`** gồm đúng **2 hàng × 5 icon có nhãn ngắn** (Hàng 1: `Túi`, `Võ học`, `Hồ sơ`, `Bản đồ`, `Chợ` · Hàng 2: `N.vụ`, `Thú`, `Nhà`, `S.môn`, `Chat`) — 100% nút đều mở đúng chức năng ngay lập tức (bỏ 2 nút ngữ cảnh `e`/`p` gây cảm giác "bấm không ăn" trên thanh này). Bấm mũi tên lần nữa hoặc mở popup sẽ tự ẩn cả 2 hàng.
- **Thu gọn toàn bộ popup mobile (`css/ui-pages.css`):**
  - Khung popup đổi sang dạng card gọn **`min(96vw, 860px) × min(92dvh, 460px)`** bo góc, giảm kích thước header (`32px`), tab (`10.5px`), nút đóng (`26×26px`), cỡ chữ nội dung (`11px`), padding/gap/button và chuyển `.ui-combat-grid` sang **2 cột** để hiện nhiều thông tin hơn, giảm tối đa cuộn dọc.
- Đồng bộ `game.html` → `www/index.html`, cập nhật `version.json` (**`1.4.1`**) và đẩy commit + tag **`v1.4.1`** lên GitHub.


## Multiplayer Real-Time, PK & Menu Tương Tác Người Chơi (`v1.5.0`)
- **`js/services/realtimeMultiplayer.js`:**
  - Kết nối WebSocket trực tiếp tới **Supabase Realtime** (giao thức Phoenix Channels thuần, không cần thư viện ngoài, hoạt động ngay trên APK, EXE và web).
  - Đồng bộ vị trí/trạng thái người chơi real-time (~10 Hz + keepalive `2.2s`), nội suy mượt (`lerp`), tự dọn người chơi rời mạng sau `12s`, lọc đúng tầng/bản đồ (`inDungeon`, `inCelestial`, `inHomestead`, `inSect`).
  - Hỗ trợ đầy đủ event real-time: **`pos`**, **`pk_duel_req` / `pk_duel_reply`**, **`pk_hit` / `pk_defeat`**, **`party_req` / `party_reply`**, **`trade_req`**, **`whisper`**, **`friend_req`**, **`emote`**.
- **`js/systems/playerInteractionUI.js`:**
  - Chạm/click vào bất kỳ người chơi online nào trên map sẽ mở menu tương tác gọn đẹp: **Mời Tỉ Thí 1v1**, **Bật/Tắt PK Đỏ** (chặn PK đỏ trong thành/vùng an toàn), **Mời Tổ Đội**, **Giao Dịch**, **Kết Bạn** (lưu bền vững `P.friends` trong `saveSystem.js`), **Vẫy Chào** (floating emote), **Nhắn Mật**.
  - Popup nhận lời mời Tỉ Thí & Tổ Đội trực tiếp.
- **Nối dây vào `game.js`, `renderer.js`, `story.js`, `combat.js`, `saveSystem.js`:**
  - Vẽ người chơi online trong cùng hàng đợi Y-sort với vòng sáng PK/Tỉ Thí, thanh máu HP, nhãn tên xanh lá (hoặc đỏ khi PK).
  - `tryDamageRemotePlayers` trong `combat.js` gây sát thương real-time khi đang Tỉ Thí hoặc PK Đỏ ngoài thành.
- Đẩy commit và tag **`v1.5.0`** lên GitHub.


## Fix Lỗi Xung Đột Gói Khi Cập Nhật Trong Game Android (`v1.5.1`)
- **Nguyên nhân đã xác minh:**
  1. Mỗi lần GitHub Actions tạo VM mới để chạy `./gradlew assembleDebug`, Gradle tự sinh `~/.android/debug.keystore` với chữ ký hoàn toàn khác nhau → Android báo *"Chưa được cài đặt do có xung đột với một ứng dụng hiện có"*.
  2. `android/app/build.gradle` luôn giữ cứng `versionCode 1` và `versionName "1.0"`.
- **Cách khắc phục triệt để:**
  - Tạo keystore cố định `mobile/android-signing/debug.keystore` (hạn 10.000 ngày) và chép vào `$HOME/.android/debug.keystore` trước khi build trong `.github/workflows/build-apk.yml`.
  - Tự động đồng bộ `versionCode` (tăng dần theo công thức `major*10000 + minor*100 + patch`, ví dụ `1.5.1` → `10501`) và `versionName` từ `version.json` vào `android/app/build.gradle`.
- Đẩy commit và tag **`v1.5.1`** lên GitHub.


## Kiểm Toán & Vá Bảo Mật Toàn Diện 4 Hạng Mục (`v1.5.2`)
1. **Xác thực kênh Realtime & Anti-Cheat (`js/services/antiCheat.js`, `js/services/realtimeMultiplayer.js`, `js/systems/teleport.js`):**
   - Kiểm tra chữ ký envelope (`computeEnvelopeDigest`), `seq` đơn điệu chống replay, khóa khớp `fromId === id`, giới hạn tốc độ gói tin (`checkRateLimit`), kiểm tra tốc độ di chuyển/chống speedhack & teleport (`validateMovementSample`, hỗ trợ `grantTeleportGrace` khi dịch chuyển hợp lệ), chặn PK ngoài tầm/cooldown/sát thương ảo (`validateIncomingPkHit`), và từ chối giả thắng đấu `pk_defeat`.
   - Lưu ý trung thực: do kết nối thẳng Supabase Realtime Broadcast (không qua Node.js relay server riêng), tầng Broadcast vẫn là peer pub/sub và không thay thế 100% một game server authoritative độc lập, nhưng mọi gói tin sai lệch đều bị client nhận lọc bỏ + log vi phạm lên bảng `public.anti_cheat_logs`.
2. **Nâng cấp Hash mật khẩu (`js/services/authService.js`):**
   - Supabase Cloud (`rpc_auth_register` / `rpc_auth_login`) đã xác minh dùng **bcrypt (`gen_salt('bf', 10)`)**.
   - Local fallback `authService.js` đã thay SHA-256 salt tĩnh + FNV-1a yếu bằng **PBKDF2-HMAC-SHA256 (`120,000` vòng, salt ngẫu nhiên 16 byte mỗi tài khoản)**, so sánh constant-time, và tự động nâng cấp hash cũ khi đăng nhập (`needsRehash`).
3. **Vá toàn bộ RPC kinh tế trên Supabase (`apply_migration: harden_economy_auth_chat_anticheat` + `supabaseCloud.js` + `tradeUI.js`):**
   - Bổ sung bảng `public.anti_cheat_logs` (bật RLS) & `rpc_report_anti_cheat`.
   - `rpc_market_create_listing`: đối chiếu vật phẩm thật trong `game_saves.save_payload->'P'->'bag'` (chặn rao bán đồ ảo F12) và trừ nguyên tử trong DB bag; `supabaseCloud.js` gọi `flushPendingCloudSave()` trước khi giao dịch.
   - `rpc_market_buy_listing`: bỏ tin tưởng `p_buyer_gold`, kiểm tra & trừ `gold` thật từ `game_saves` (`FOR UPDATE`), trả `serverGold` về client.
   - `rpc_market_cancel_listing` & `rpc_market_claim_payouts`: hoàn đồ/cộng tiền trực tiếp trên `game_saves` DB.
   - `rpc_save_game`: kẹp trần cấp `1..108`, phát hiện & chặn bước nhảy vàng/cấp/linh tinh bất thường + ghi `anti_cheat_logs`.
   - `rpc_arena_record_match` & `rpc_registry_sync_entry`: bắt buộc xác thực `p_token`.
4. **Kiểm duyệt Chat & Stress Test tải cao (`js/services/chatModeration.js`, `js/services/chatService.js`, `js/systems/chatUI.js`, `rpc_chat_post_message`, `tests/realtime_stress.test.mjs`):**
   - Lọc từ thô tục, chặn link lạ/lừa đảo, chặn giả danh `Admin`/`GM`/`Thiên Đạo` & chặn người chơi gửi vào kênh `system`, giới hạn `1 tin / ~2s` ở cả client lẫn Postgres SQL, thông báo rõ lỗi bị chặn trong `chatUI.js`.
   - Stress Test **80 người chơi đồng thời × 100 tick (`8,000` gói vị trí + `400` gói hack/spam)**.


## Đưa Thanh Máu Kiểu PC Lên Trên-Trái & Khung Chat Xuống Giữa-Dưới Mobile (`v1.5.3`)
- **`js/render/hud.js`:**
  - Khôi phục khung trạng thái kiểu PC (`drawJxPanel` + Avatar tròn + Lv + HP đỏ/MP xanh/Tu Vi vàng/Thể lực/Hộ thể + Đạo Hạnh/Linh Thạch/Hồn Hoàn) lên **góc trên-trái** trong `drawMobileHUD` (tỉ lệ scale gọn `0.76–0.84`), giữ thẻ nhiệm vụ ngay bên dưới.
  - Gỡ thanh máu mảnh ở giữa-dưới màn hình; dời toast `G.mt` lên phía trên khung chat.
- **`css/mobile-ui.css` & `js/core/game.js`:**
  - Đặt **`#worldChat`** gọn gàng vào chính **giữa-dưới màn hình** (`bottom: 6px; left: 50%; transform: translateX(-50%)`), hiển thị gọn không đè cụm chiến đấu `#R` hay vùng joystick bên trái; nút Chat trong `#mobileToolsGrid` thu/mở nhanh khung chat ở dưới.
- Kiểm chứng `node --check`, test Chrome `844×390`, đồng bộ `www/` và đẩy **`v1.5.3`** lên GitHub.


## Cố Định Joystick, Thêm Nút Tương Tác Mobile & Chạm Trực Tiếp Mục Tiêu (`v1.5.4`)
- **Núm di chuyển (Joystick) đứng yên cố định (`js/core/input.js`, `js/render/hud.js`):**
  - Cố định tâm vòng tròn joystick ở góc dưới-trái (`ox = clamp(VW*0.11, 74..110)`, `oy = VH - clamp(VH*0.18, 66..92)`).
  - Bỏ cơ chế kéo trôi tâm `ox/oy` theo ngón tay; chỉ kẹp núm tròn trong bán kính `44px`, và hiển thị sẵn vị trí joystick cả khi đứng yên.
- **Nút Tương Tác & Chạm Trực Tiếp (`game.html`, `css/mobile-ui.css`, `js/systems/story.js`):**
  - Thêm nút **`Tác` (`data-k="e"`)** màu ngọc bích ngay phía trên nút `Lướt` trong cụm `#R`.
  - Mở rộng `findClickableNpcAt` & `interactWithClickableTarget` (tăng vùng chạm mobile `+14px`) để chạm trực tiếp vào **NPC, Cổng Bí Cảnh, Sơn Môn, Gia Viên, Phi Thăng Đài, Trụ Lôi Cổ, Hồn Hoàn, Người chơi online** trên màn hình là tương tác ngay.
- Đẩy **`v1.5.4`** lên GitHub.


## Kiểm Toán & Xây Chắc Logic Toàn Hệ Thống (Branch `audit/overnight-logic`)
- Thực hiện rà soát chéo toàn bộ 85 file JS theo 5 cụm nghiệp vụ (không thêm tính năng ngoài thiết kế, gộp về 1 nguồn chuẩn duy nhất):
  - **Cụm 1 (Bản đồ & Streaming — `0830a97`):** Tách cố định Thánh Thiên Giới `4200×2800` khỏi map ×50, sửa `NaN` minimap Tiên Giới (PC & Mobile), cô lập Địa Mạch hoang dã khỏi map riêng, gộp `regionId` cổng bí cảnh, kiểm tra sức chứa túi trước khi mở rương bí cảnh, thêm `resetMonsterCamps()`.
  - **Cụm 2 (Kinh tế, Túi đồ & Khóa tài sản — `6a61c07`):** Hợp nhất `MAX_BAG = 125`, `canAddItemToBag`, `addItemToBag`, `syncFurnaceOwnershipOnReceive` tại `js/config/items.js`; sửa giá `supreme` (`2.60×`); sửa quái `wolf` rơi `beast_core`; chặn trừ vàng/mất đồ khi đầy túi tại Shop, Chợ, Chat, Đấu Giá, Sạp hàng; siết khóa Đan Lô đang mặc/`isDivineUnique` ở Túi, Ô nhanh & Tiệm cầm đồ; siết lọc phẩm đan ở Bảng Đơn Đặt Hàng.
  - **Cụm 3 (Chiến đấu, Tu luyện & Chế tạo — `16a2b2c`):** Sửa `getPassiveStatBonuses` đọc `def.stats` của 300+50 Công Pháp bị động; nối đủ 17 hiệu ứng đan `PILL_RECIPES_108` & 10 buff lò `FURNACES_32`; sửa lọc `"Cao"` (`cap_cao`) Đan Đường; chặn `dash` xuyên tường/nước & chặn PK trên chiêu hồi máu/buff; gộp tốc độ thú cưỡi về `MOUNTS`; thêm guard `MAX_BAG`, Độ Kiếp & Lôi Đài.
  - **Cụm 4 (NPC, Gia Viên, Sơn Môn & Đệ Tử — `e114995`):** Sửa lỗi `.qty` vs `.stack` ở Luyện Đan/Up Cảnh Giới Đệ Tử; thêm guard `MAX_BAG` khi rút kho đan, nấu ăn, chạy hàng, khai thác, thu hoạch vật nuôi; khóa tặng Đan Lô Cấp Thần/đang mặc; đồng bộ chuyển map Gia Viên ↔ Sơn Môn + `grantTeleportGrace`; sửa lực chiến tỉ thí NPC dùng `getDetailedStats(P)`.
  - **Cụm 5 (Save/Load, Realtime & PC/Mobile — `c2cb281`):** Giữ `save v20` + lưu `mountExp`; sửa `realtimeMultiplayer` gửi `playerAtk(P)` thật; `teleportToRegion` thoát sạch Gia Viên/Sơn Môn; gộp công thức thiền Gia Viên + Căn Cốt; reset sạch phiên khi đổi tài khoản; đồng bộ nút `#mobileToolsGrid`.
- **Kiểm chứng:** `node --check` 85/85 file JS (`0` lỗi), 5 bộ test mới `tests/cluster1..5_*.overnight.test.mjs` + `tests/realtime_stress.test.mjs` PASS 100%, Chrome smoke test `1280×720` & `844×390` đạt `0` console error / `0` 404. Xem chi tiết đầy đủ tại `OVERNIGHT_AUDIT_REPORT.md`.


## Kiểm Toán 100% Tài Sản Ảnh & Hiển Thị UI/World Sprites (Branch `audit/overnight-logic`)
- **Dứt điểm lỗi công trình/đồ vật hiện thành khối chữ nhật nâu/vàng đặc (đặc biệt `Luyện Võ Trường`):**
  - `js/core/assetLoader.js`: Đưa `sect_`, `house_tier_`, `portal_` vào `CORE_PREFIXES`; thêm 4 hàm `prefetchSectAssets()`, `prefetchHomesteadAssets()`, `prefetchCelestialAssets()`, `prefetchDungeonAssets()` (kèm guard `typeof Image === 'undefined'` cho môi trường Node test); bổ sung cơ chế tự thử tải lại tối đa 3 lần kèm cache-busting `?r=N` khi gặp lỗi mạng/SW tạm thời thay vì khóa chết `loaded[key] = false`.
  - Nối preload trực tiếp khi vào **Sơn Môn** (`js/systems/sectSystem.js`), **Gia Viên** (`js/systems/homestead.js`), **Thánh Thiên Giới** (`js/systems/celestialRealm.js`, đồng thời reset `inHomestead`/`inSect = false` khi phi thăng) và **Phó Bản** (`js/core/game.js`).
  - Thay toàn bộ nhánh fallback vẽ hình chữ nhật đặc (`#5c4033`, `#8d6e63`, `#6d4c41`, `#ffd54a`) trong `js/render/privateMaps.js`, `js/render/renderer.js` và `js/systems/celestialRealm.js` bằng khung nét đứt trong suốt nhẹ trong lúc chờ ảnh.
- **Sửa 11 key ảnh 404 & thiếu chân dung lazy-load:**
  - `js/config/factions.js`: Sửa 6 key `weaponSprite` cũ của 6 phái cổ điển sang tên file thật (`wpn_lam_ngan`, `wpn_hao_thien`, `wpn_phuong_hoang`, `visual_wpn_1`, `visual_wpn_2`, `visual_wpn_3`).
  - `js/systems/shopBag.js`, `js/config/items.js`, `js/systems/forging.js`: Sửa 5 key icon sai (`ico_pill`, `ico_stone`, `ico_charm`, `ico_herb`, `ico_weapon`), bổ sung `SLOT_ICONS.special = 'ico_chest'` và fallback `'ico_chest'`.
  - `js/systems/familySystem.js` & `js/systems/relationship.js`: Render trực tiếp `assets/sprites/${key}.png` cho chân dung con cái & NPC thay vì gọi `assets.get()` trả về `null` ở lần mở đầu tiên.
- **Tách nền sạch & khử viền hồng `#FF00FF` trên 27 sprite gốc:** Xử lý sạch 34.516 pixel chroma-key `#FF00FF` kẹt bên trong vòm cổng/lan can/hàng rào/dải lụa và khử halo 17.936 pixel viền trên 27 file (`sect_gate.png`, `sect_herb_garden.png`, `sect_training_ground.png`, `house_tier_2..4.png`, `prop_spirit_coop.png`, `prop_homestead_gate.png`, `prop_willow.png`, `prop_bamboo_fence_h.png`, `prop_cloud_cliff.png`, `prop_garden_decor.png`, `prop_sect_banner.png`, `crop_stage_1..2.png`, `disciple_saint.png`, `child_girl_youth/adult.png`, `bldg_bell_tower/celestial_palace/market_gate/pavilion/teahouse.png`, `god_ice/thunder.png`, `faction_haothienchuy.png`, `portal_poison_maze.png`).
- **Đẩy PWA cache & sửa thêm 6 lỗi hiển thị UI trên PC (`1280×720`) & Mobile ngang (`844×390`):**
  - `sw.js`: Tăng `SHELL_CACHE = 'dtdl-shell-v3'`, `RUNTIME_CACHE = 'dtdl-runtime-v2'`.
  - `css/ui-pages.css`: Tách `.ui-page #forgeCanvas { position: absolute !important; inset: 0 !important; }` giúp ảnh vũ khí Lò Rèn căn giữa tuyệt đối (`centerOffsetPx = 0`).
  - `js/systems/alchemy.js`, `js/systems/mounts.js`, `css/style.css`: Chuyển các hộp nền kem sáng chữ nhạt ở Đan Đường & Thú Cưỡi sang nền xanh navy đậm đồng nhất theme, tương phản cao; fix tràn đáy 23/23 thẻ phái và tương phản `<small>`/`strong` ở màn Tạo Nhân Vật.
  - `js/render/hud.js` & `css/mobile-ui.css`: Khôi phục `ctx.textAlign` sau `drawJxBar` để không cắt mất chữ `"Đ"` ở dòng `ĐH ...` trên Mobile HUD ngang; đẩy `.hud-badge` lên góc trên-phải ô nút `#mobileToolsGrid` để không đè chữ `"Hồ sơ"`.
- **Kiểm chứng thực tế:** Quét 909/909 ảnh (`0` hỏng / `0` 1-màu / `0` rỗng / `0` dính hộp đục / `0` chroma-key sót), `node --check` 86/86 file (`0` lỗi), 6/6 test trong `tests/` PASS, Chrome thật PC `1280×720` & Mobile `844×390` đạt `0` console error / `0` 404 / `0` ảnh `naturalWidth === 0`.


## Đại Tu Toàn Bộ Nền Popup Sang Tông Vàng Kem & Tương Phản WCAG AAA (Branch `audit/overnight-logic`)
- **Hệ biến CSS tập trung (`:root` trong `css/ui-pages.css` & `css/style.css`):**
  - Chuyển 100% Popup/Modal/Trang chức năng (`.ui-page`, `.ui-suboverlay-card`, `#ov`, `.xx-tooltip`, `#hagglePopup`, `.stall-sec`/`.direct-col`) sang nền Vàng Kem loang nhẹ `linear-gradient(135deg, #FFFCE0 0%, #FFF7BC 42%, #FEF1A0 74%, #FFFBE2 100%)`, thẻ phụ `#FFFDF4` viền `#C29F52`, header `#F5E5A4 → #ECD684` viền `#A88032`, tab active `#7A4E12` chữ trắng `#FFFFFF`, nút đóng `✕` đỏ thẫm `#94291A` (`36×36` PC / `28×28` Mobile).
  - Bảo toàn độ nổi bật icon & hào quang: ô chứa đồ/trang bị/kỹ năng dùng nền hốc cát đồng trầm `#EBD99E` (`radial-gradient`) + `drop-shadow` cho `<img>` + badge stack `#24180B/#FFF8DC`; khung xem trước nhân vật/thú cưỡi/đe rèn/lửa đan dùng nền trà gỗ cổ `#3A2D1D` viền đồng `#B0883B`; giữ nguyên 100% HUD chơi game ngoài map (thanh máu, minimap, `#worldChat` mini, joystick, `#R`).
- **Chuẩn hóa bảng màu phẩm chất & dọn 100% inline style nền tối/chữ sáng trong JS:**
  - Cập nhật bảng màu đậm WCAG AAA (`#3B3328 / #146630 / #104B8C / #6A1E9C / #B34700 / #A31616 / #875000`) trong `js/config/items.js` (`ITEM_COLORS`), `js/config/furnaces.js` (32 Đan Lô), `js/config/pillRecipes100.js` (108 Công Thức Đan), `js/config/manuals300.js` (300 Công Pháp `rarityColor`), `js/config/divineManuals50.js` (50 Công Pháp Thần Thánh `rarityColor`), `js/systems/sectSystem.js` (`DISCIPLE_QUALITIES`), `js/systems/relationship.js` (`AFFINITY_TIERS`), `js/systems/npcMemory.js` (`SENTIMENT_TIERS`), `js/systems/npcPersonality.js` (24 badge tính cách), `js/systems/lifeSkills.js` (`FISHING_RODS`, `FISH_SPECIES`).
  - Dọn sạch inline nền tối & chữ sáng trong `alchemy.js`, `mounts.js`, `farming.js`, `lifeSkills.js`, `playerInteractionUI.js`, `skillLoadout.js`, `chatUI.js`, `profileUI.js`, `tradeUI.js`, `forging.js`, `arena.js`, `shopBag.js`, `auctionHouse.js`, `stallSystem.js`, `game.js`; tăng khóa cache PWA trong `sw.js` (`dtdl-shell-v4`, `dtdl-runtime-v3`).
- **Kiểm chứng thực tế:** `node --check` 86/86 file (`0` lỗi), `6/6` test `tests/` PASS, quét tương phản `getComputedStyle` trên Chrome thật ở cả PC (`1280×720`, 25 màn hình/tab) và Mobile ngang (`844×390`, 6 popup trọng yếu) đạt **`0` lỗi WCAG `< 4.5`**, **`0` tràn/cắt nút**, **`0` ảnh gãy**, **`0` console/HTTP error**.


## Kiểm Thử Tự Động Trình Duyệt Thật 10 Cụm & Sửa 6 Lỗi Gốc (Branch `qa/auto-browser-e2e`)
- **Bộ E2E trình duyệt Chrome thật tái chạy 1 lệnh (`tests/browser_e2e_full.mjs`, commit `7e7ecfc`):**
  - Tự động khởi chạy HTTP server cục bộ `localhost:8080/game.html` + Google Chrome thật qua CDP, gỡ SW/xóa cache, kiểm thử trọn vẹn 10 cụm nghiệp vụ (Tài khoản/F5, Di chuyển/Zoom/Chiến đấu/Click NPC Canvas, Túi/Kho/QuickUse/125 ô, Hồ Sơ/Võ Học/350 Công Pháp, Đan Đường/Lò Rèn, Sạp/Cầm Đồ/Chợ/Chat, Sơn Môn/Đệ Tử/Luyện Đan 3 bước/Truyền Công, Hảo cảm/Gia Đình/Gia Viên/4 Nghề, Bản Đồ/Bí Cảnh/Độ Kiếp/Thú Bay/Lôi Đài/Thánh Thiên Giới, Tương phản WCAG PC & Mobile).
- **6 lỗi thực tế phát hiện trên Chrome & đã sửa tận gốc:**
  - `js/systems/stallSystem.js`: Sửa lỗi bấm `+ Bày` trên Sạp Hàng bị trả ngược đồ về túi ngay lập tức do reset `keepStagedOnSwitch = false` trước khi gọi `openPage(...)`; chuẩn hóa 4 màu badge lịch sử sạp sang bảng vàng kem WCAG.
  - `js/systems/tribulation.js`: Thêm chốt chặn trực tiếp đầu `startTribulation(G)` cấm kích hoạt Độ Kiếp trong Gia Viên / Sơn Môn / Bí Cảnh.
  - `js/services/supabaseCloud.js`: `HybridSupabaseChatAdapter.getMessages()` hợp nhất tin nhắn Cloud + Local (khử trùng theo `id`, sắp xếp theo `ts`, giới hạn 80 tin) giúp Chế Độ Khách/Offline thấy ngay tin vừa gửi.
  - `js/systems/lifeSkills.js`: Bổ sung khóa `MAX_BAG = 125` đối xứng cho `startFishingMiniGame` và `resolveFishingCatch` (không làm mất cá/ngọc trai khi túi đầy).
  - `css/style.css` & `js/systems/skillTeaching.js`: Đặt màu trắng `#FFFFFF` trên nền `#A31616` cho `.xx-badge-lock` (đạt tương phản `6.9:1`) và chuẩn hóa 4 màu `MASTERY_TIERS` trên nền vàng kem; nâng cache PWA `sw.js` lên `dtdl-shell-v5` / `dtdl-runtime-v4`.
- **Kiểm chứng cuối (`BROWSER_E2E_REPORT.md`):** `node --check` `87/87` file (`0` lỗi), `7/7` bộ test trong `tests/` PASS (gồm `browser_e2e_full.mjs` `10/10` cụm PASS, `0` consoleError, `0` pageError, `0` HTTP 404, `0` ảnh vỡ, `0` lỗi WCAG trên 937 text nodes PC & 716 text nodes Mobile; và `realtime_stress.test.mjs` 80 người chơi đồng thời).


## Đại Tu Bản Đồ Biển Lớn Kiểu Genshin, Khinh Công Vượt Biển, Cách Ly Map Riêng & Hoạt Ảnh Chân Bước Thật (Branch `feat/map-sea-anim-fix`)
- **Pha 1 — Cách ly tuyệt đối 100% map riêng & sửa lỗi Lính Canh đánh trong Gia Viên (`ad934b7`):**
  - Thêm `G.clearCrimeAndAggro()` trong `js/core/game.js`, tự xóa sạch truy nã (`G.wanted = 0`), hoàn trả Lính Canh về vị trí tuần tra và xóa `hostile` NPC trong thành khi chết hồi sinh hoặc vào/ra Gia Viên, Sơn Môn, Bí Cảnh, Thánh Thiên Giới.
  - Cách ly toàn bộ AI thực thể Đại Lục (`G.E`), đạn (`G.B`), thảo dược (`G.H`), chiến đấu (`combat.js`), và đồng hành/đệ tử (`companion.js`, `companionTrain.js`) khi ở trong Gia Viên hoặc Sơn Môn (`G.inHomestead || G.inSect`) — đánh thường/kỹ năng trong Gia Viên không bao giờ chạm Lính Canh thành.
- **Pha 2 — Minimap Radar bám tâm nhân vật trên PC & Mobile (`c81af72`):**
  - Hợp nhất `drawPlayerRadarMinimap()` trong `js/render/hud.js` cho cả PC (`1280×720`) lẫn Mobile (`844×390`): chấm mũi tên nhân vật luôn ở chính giữa radar, hiển thị rõ bờ biển/bãi cát, sông, đường đi, thành trì, NPC, quái/boss, cổng dịch chuyển, Địa Mạch, người chơi online và mũi tên chỉ hướng nhiệm vụ trên viền radar (vẫn giữ Bản Đồ Toàn Cảnh khi bấm `Tab`/`M`).
- **Pha 3 — Bản đồ Đại Lục Biển Lớn & Bãi Biển tự nhiên kiểu Genshin Impact (`e772baf`):**
  - Xóa hoàn toàn khe vực tối `#0c0918` và cầu cố định; thay bằng đường bờ biển uốn lượn hữu cơ (`landPoly` + bãi cát vàng + nước nông xanh ngọc có bọt sóng chuyển động + đá/san hô ven bờ) và eo Biển Lớn mở rộng (`SEA_CHANNEL_W = 960`), nâng kích thước thế giới từ `149,780×39,920` lên **`152,340×40,560`** (giữ nguyên `ZONE_W = 29,700`, `ZONE_H = 19,800`, tuyệt đối không thu nhỏ!) kèm **34 đảo nhỏ vệ tinh (`SEA_ISLETS`)**.
  - Cập nhật `saveSystem.js`: tự động cứu tọa độ file save cũ lỡ nằm giữa biển vào bãi biển an toàn gần nhất (`findNearestSafeShore`). Toàn bộ 10 thành, NPC, cổng Bí Cảnh và 480 bãi quái đều đảm bảo nằm trên đất liền.
- **Pha 4 — Cơ chế vượt Biển (Khinh Công + Linh Thú Bay) & 4 bộ sprite Nano Banana (`78b3309`):**
  - Tạo module `js/systems/khinhCong.js` (phím tắt `V` trên PC + nút tròn `Khinh` trên Mobile `#R` + thanh Năng Lượng Khinh Công trên HUD PC & Mobile). Chặn tuyệt đối đi bộ và Linh Thú Dưới Đất (`canFly: false`) tại mép nước nông; chỉ **Khinh Công (`>= 22%` năng lượng)** hoặc **Linh Thú Bay (`canFly: true`)** mới vượt được Biển Sâu. Nếu hết Khinh Công giữa biển sẽ kích hoạt **Gió Cứu Hộ** đưa an toàn về bãi biển gần nhất (`-8% HP`, không chết/không kẹt).
  - Tạo 4 sprite pixel-art bằng **Nano Banana** tách nền alpha sạch 0 viền magenta: `khinh_cong_male.png` (`160×160`), `khinh_cong_female.png` (`160×160`), `walk_outfit_male.png` (`640×160`, 4 khung bước chân trái/phải), `walk_outfit_female.png` (`640×160`, 4 khung bước chân trái/phải).
  - Gỡ bỏ hoàn toàn hiệu ứng "người giấy lắc nghiêng + nhảy cà tưng" (`rotate` + `offsetY * 4.5`) trong `assetLoader.js` & `renderer.js`, thay bằng chu kỳ bước chân 4 khung chuẩn pixel cho nhân vật chính và lớp chân bước luân phiên trái/phải mượt mà cho mọi trang phục bậc cao/NPC/đệ tử dùng sprite 1 khung, đồng bộ chặt tay cầm vũ khí.
- **Pha 5 — Kiểm chứng toàn cục (`OVERNIGHT_MAP_ANIM_REPORT.md`):** Nâng cache `sw.js` (`dtdl-shell-v7`, `dtdl-runtime-v6`), `911/911` `SPRITE_KEYS` khớp `assets/sprites/`, `95/95` `node --check` (`0` lỗi), `8/8` bộ test `tests/*.mjs` PASS (gồm `map_sea_anim.overnight.test.mjs` và `browser_e2e_full.mjs` `10/10` cụm Chrome thật PC & Mobile với `0` lỗi Console/404/WCAG).


## Gói 1 — Lưu Game Thông Minh (Smart Hybrid Save) & Gia Cố Bảo Mật (Branch `feat/smart-save-security`)
- **Pha 2 — SQL Migration 5 lớp Server-Authoritative (`database/migration_002_smart_save_security.sql`, commit `7fba11b`):**
  - Mở rộng `public.game_saves` với `session_token uuid`, `save_revision bigint`, `last_cloud_save_at`, `last_backup_at`, `schema_version`, `device_info` + ràng buộc `CHECK` không âm; tạo mới `public.player_save_backups` (xoay vòng 3 mốc `slot_index 1..3`, `UNIQUE(user_id, slot_index)`) và `public.cheat_flags` (`REVOKE ALL` từ `anon/authenticated` + policy deny-all).
  - Bật `ENABLE ROW LEVEL SECURITY` và thu hồi quyền `INSERT/UPDATE/DELETE/TRUNCATE` trực tiếp của `anon/authenticated` trên 100% bảng công khai; mọi thao tác ghi đi qua RPC `SECURITY DEFINER SET search_path = public, app_private` với `app_private.resolve_actor_user_id(p_token)` (ưu tiên `auth.uid()`, fallback session token xác thực, tuyệt đối không tin `user_id` client).
  - Bổ sung RPC `claim_game_session`, `smart_save_player` (khóa phiên 1 thiết bị `SESSION_REPLACED`, optimistic concurrency `REVISION_CONFLICT`, rate limit 20s thường / 2s mốc vàng, sanity check delta theo thời gian thực + đối chiếu Đan Lô Cấp Thần + ghi âm thầm `cheat_flags`, tự chụp xoay vòng 3 mốc backup mỗi 15 phút hoặc tại mốc lớn), `list_save_backups`, `restore_save_backup`, `rpc_market_buy_listing_safe` (khóa `FOR UPDATE` theo thứ tự `user_id ASC` chống deadlock/dupe), và gia cố `rpc_chat_post_message` (chống XSS + rate limit 2s/tin).
- **Pha 3 — Client Smart Hybrid Save, Chống XSS & UI Khôi Phục 3 Mốc (`46ae5a3`):**
  - Tạo `js/core/smartSaveManager.js` (tự động đồng bộ Cloud mỗi **60s** khi `dirty`, lưu tức thì `saveNowMilestone` tại 5 Mốc Vàng: Đột phá cảnh giới, Mua/Bán Chợ, Cường hóa Lò Rèn, Rơi vật phẩm Sử Thi/Cấp Thần/Đan Lô Thần, và trước khi đóng/ẩn tab qua `visibilitychange`/`pagehide` với `fetch(..., { keepalive: true })`).
  - Bảo vệ phiên 1 thiết bị & chống mất save: hiện hộp thoại tông vàng kem chuẩn WCAG khi nhận `SESSION_REPLACED` hoặc `REVISION_CONFLICT`; tự động đẩy lại bản lưu `dirty` khi có mạng (`online`); giữ nguyên tương thích 100% với Chế Độ Khách (`guest_offline`) kèm 3 mốc backup cục bộ và save cũ `v20`; fallback êm sang `rpc_save_game`/`rpc_load_game` chỉ khi server trả HTTP `404` (chưa chạy Migration 002).
  - Tạo `js/core/sanitize.js` (`escapeHtml`, `sanitizeUserText`, `sanitizeEntityName`) bịt kín các điểm `innerHTML` đầu vào người dùng trong `game.js`, `saveSystem.js`, `settingsUI.js`, `tradeUI.js`, `sectSystem.js`, `profileUI.js`.
  - Cập nhật `js/systems/settingsUI.js` (badge trạng thái đồng bộ + mục **🕰️ Khôi Phục Bản Lưu Dự Phòng (3 Mốc)** với xác nhận 2 bước) và `js/render/hud.js` (chỉ báo đồng bộ gọn trên HUD PC & Mobile).
- **Pha 4 — Kiểm chứng toàn cục (`SMART_SAVE_SECURITY_REPORT.md`):** Nâng cache `sw.js` (`dtdl-shell-v8`, `dtdl-runtime-v7`), quét bảo mật tĩnh `0` lộ key/password & `0` ghi PostgREST trực tiếp, `98/98` `node --check` (`0` lỗi), `9/9` bộ test `tests/*.mjs` PASS (gồm `tests/smart_save_security.test.mjs` và `tests/browser_e2e_full.mjs` `10/10` cụm trên Chrome thật PC `1280×720` & Mobile `844×390` với `0` lỗi Console/404/WCAG).


## Gói 2 — Bịt 3 Điểm Bảo Mật SQL, Khóa Vỏ Mobile/Desktop, OTA 2 Tầng & Cloudflare Pages (Branch `feat/pkg2-ota-shell`)
- **Pha 1 — Bịt 3 điểm bảo mật trong `database/migration_002_smart_save_security.sql` (`2d39a29`):**
  - Đóng cửa hậu RPC cũ: thu hồi toàn quyền `EXECUTE` (`REVOKE EXECUTE FROM PUBLIC, anon, authenticated`) trên mọi overload của `rpc_save_game`, `rpc_market_buy_listing`, `rpc_save_player_raw`, `rpc_overwrite_save`; cập nhật `js/services/supabaseCloud.js` ưu tiên gọi `rpc_market_buy_listing_safe` & `claim_game_session` + `smart_save_player`.
  - Chống spam đè 3 mốc backup bằng cờ `p_is_milestone`/`p_milestone_reason` giả: trong `smart_save_player`, server tự xác minh `>= 15 phút` từ `last_backup_at` hoặc thực sự tăng cấp (`new_lv > old_lv`) hoặc phát sinh thêm vật phẩm `isDivineUnique` hợp lệ mới chụp backup (`pre_restore` chỉ dành riêng cho `restore_save_backup`).
  - Khóa chặt quyền `SELECT` trực tiếp của `anon`/`authenticated` trên `game_saves`, `player_save_backups`, `cheat_flags`, `market_payouts` và toàn bộ schema `app_private`; giữ đầy đủ policy `SELECT` công khai (read-only) cho `market_listings`, `world_chat_messages`, `arena_fighters`, `arena_matches`, `world_global_registry`, `player_profiles`.
- **Pha 2 — Khóa cứng Vỏ Mobile (`mobile/`) & Vỏ Desktop (`desktop/`) (`ade81b8`):**
  - Tạo 1 nguồn cấu hình URL phát hành duy nhất tại `config/live-release.json` (`liveGameUrl`, `allowedOrigins`, `fallbackLocal: true`, `shellVersion: 1`).
  - **Mobile APK:** Tạo `mobile/android-plugins/ShellHardeningHelper.java` khóa zoom Android WebView (`setSupportZoom(false)`, `setBuiltInZoomControls(false)`, `setDisplayZoomControls(false)`, `setTextZoom(100)`), inject `window.__DTDL_SHELL__`, lọc origin điều hướng & tạo màn hình báo mất mạng `mobile/offline-error.html`, nối vào `.github/workflows/build-apk.yml`.
  - **Desktop EXE:** Gia cố `desktop/main.js` & `desktop/preload.js` (`setVisualZoomLevelLimits(1, 1)`, `setZoomFactor(1)`, chặn `Ctrl +/-/0` & `Ctrl+wheel`, ẩn menu & khóa DevTools/Inspect khi không có `--dev`, sandboxed preload bridge `window.__DTDL_SHELL__` với `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `toggleFullscreen`, `isFullscreen`, `openExternalSafe`, fallback cục bộ & `desktop/offline.html`).
- **Pha 3 — Hệ thống Cập Nhật Nóng OTA 2 Tầng & UI Scale (`65b6578`):**
  - Chuẩn hóa `version.json` (`shellCache`, `runtimeCache`, `minShellVersion`, `changelog`, `updatedAt`, `downloadUrls`), nâng `sw.js` lên `dtdl-shell-v9` (giữ `dtdl-runtime-v7`) với `CLEAR_SHELL_ONLY` / `CLEAR_ALL_CACHES`.
  - Tạo `js/core/otaUpdater.js` & nối vào `game.js`: kiểm tra `version.json?t=<ts>` (`no-store`) lúc mở game & mỗi 10 phút; **Tầng 1** xóa `dtdl-shell-*` và **giữ nguyên cache 911 ảnh (`dtdl-runtime-*`)** khi `runtimeCache` không đổi (kèm khóa chống vòng lặp reload 60s trong `sessionStorage` & thông báo nền vàng kem WCAG AAA); **Tầng 2** báo nâng cấp vỏ APK/EXE khi `shellVersion < minShellVersion`.
  - Nâng cấp `js/systems/settingsUI.js` & `css/ui-pages.css`: hiển thị phiên bản & nền tảng vỏ (`Web`/`APK v1`/`EXE v1`), nút **🔄 Kiểm tra cập nhật ngay**, thanh trượt **🔍 Tỷ lệ giao diện (UI Scale 85%–115%)** qua `--ui-scale`, và nút **🖥️ Toàn màn hình**.
- **Pha 4 & 5 — Cloudflare Pages & Kiểm chứng tổng lực (`PACKAGE2_OTA_SHELL_REPORT.md`):** Tạo `_headers` (CSP + Security Headers + `no-store` cho `version.json`/`sw.js` + `immutable` cho `assets/sprites/*`) và `scripts/build_prod.mjs` (`0` lộ secret, xuất `dist/` hợp lệ). Xác minh `103/103` `node --check` (`0` lỗi), `10/10` bộ test `tests/*.mjs` PASS (gồm `ota_shell_security.test.mjs` và `browser_e2e_full.mjs` `10/10` cụm Chrome thật PC & Mobile với `0` lỗi Console/404/WCAG).
- **Phát hành trực tuyến `v1.8.0` trên Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev`):**
  - Tạo dự án Cloudflare Pages `dau-tu-dai-luc`, cập nhật URL thật vào `config/live-release.json`, nâng `version.json` lên `v1.8.0`, đồng bộ fallback URL vào `desktop/main.js`, `mobile/android-plugins/ShellHardeningHelper.java`, `js/core/otaUpdater.js`, và tạo script deploy 1 chạm `scripts/deploy_cloudflare.mjs`.
  - Kiểm chứng thực tế trên link live `https://dau-tu-dai-luc.pages.dev/game.html` bằng Google Chrome thật: HTTP `200` toàn bộ endpoints, `/version.json` & `/sw.js` trả `Cache-Control: no-store, no-cache, must-revalidate`, `Content-Security-Policy` + `X-Frame-Options: DENY` hoạt động chuẩn, **`0` lỗi CSP, `0` consoleError, `0` pageError, `0` ảnh 404**.


## Cập Nhật OTA `v1.8.1` — Chat Realtime Tức Thì, 2 Tab 2 Nick, Bỏ Nhấp Nháy Thuộc Tính & 3 Slot Nhân Vật + Trang Chọn Class (`V181_FIX_REPORT.md`)
- **Lỗi 1 — Chat Thế Giới Realtime tức thì:**
  - Tạo [database/migration_003_realtime_chat_and_3slots.sql](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_003_realtime_chat_and_3slots.sql) bổ sung `public.world_chat_messages` vào publication `supabase_realtime` và ràng buộc server-side tối đa `3` slot nhân vật (`SLOT_LIMIT_EXCEEDED`).
  - Nâng cấp `js/services/chatService.js`, `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/systems/chatUI.js`: kết hợp `postgres_changes` (`INSERT` trên `world_chat_messages`) + Realtime Broadcast `chat_msg` (khử trùng lặp theo `id`, phát qua trường `msgId` chuẩn antiCheat) + smart polling dự phòng mỗi `3.5s` (chỉ cập nhật khi có tin mới, không làm mất chữ đang gõ ở `#fcInput`).
- **Lỗi 2 — 2 Tab chơi 2 Nick khác nhau không tự offline:**
  - Cô lập phiên theo từng tab bằng `sessionStorage` trong `authService.js` và `supabaseCloud.js` (`CLOUD_TOKEN_OWNER_KEY`, chặn hoàn toàn việc Nick B ở Tab 2 ghi đè hay xóa token của Nick A ở Tab 1; vẫn giữ nguyên `SESSION_REPLACED` khi cùng 1 nick mở 2 tab).
  - Thêm bộ nhịp tim **Blob Web Worker (`startBackgroundHeartbeatWorker`)** trong `realtimeMultiplayer.js` (cập nhật `_headers` thêm `worker-src 'self' blob:`) gửi heartbeat mỗi `2s` & `phoenix heartbeat` mỗi `20s` ngay cả khi tab bị chuyển xuống nền.
- **Lỗi 3A — Bỏ sạch 100% nhấp nháy màn hình khi cộng điểm thuộc tính:**
  - Viết lại luồng cộng/hủy/xác nhận/tẩy điểm trong `js/systems/profileUI.js` dùng `patchStatsInPlace()` cập nhật cục bộ từng `textContent` & trạng thái `disabled` — **0 rebuild DOM, 0 chạy lại animation `uiPageIn`, 0 chớp nháy ảnh nhân vật**.
- **Lỗi 3B — Hệ thống 3 Slot Nhân Vật & Trang Chọn Class Cầm Vũ Khí + Skill Cards:**
  - Tạo `js/core/characterSlots.js` (khóa cứng tối đa `3/3` slot, tương thích ngược 100% save cũ `v20` tự đặt vào Slot 1), mở rộng `getClassHeroSprite` đủ ngoại hình đa dạng Nam/Nữ cho 23 phái, thêm nút **🔄 Đổi Nhân Vật (3 Slot)** trong `settingsUI.js`.
  - Tân trang màn hình **Chọn Nhân Vật 3 Slot** (nút Tạo Mới bị `disabled` cứng khi đủ `3/3`) và **Trang Chọn Class 2 cột** (nền vàng kem WCAG AAA, hiển thị **Nhân Vật Cầm Vũ Khí** theo giới tính Nam/Nữ + 4 thanh chỉ số + 8 Thẻ Kỹ Năng có icon thật & thông số rõ ràng).
- **Kiểm chứng:** `106/106` `node --check` (`0` lỗi), `11/11` bộ test `tests/*.mjs` PASS (gồm `v181_chat_multitab_3slots.test.mjs` và `browser_e2e_full.mjs` `10/10` cụm), kiểm chứng Chrome thật 4 luồng trên cả Local lẫn Cloudflare Pages Live (`dtdl-shell-v10`, `0` lỗi CSP/Console/404/WCAG).


---

## Cập nhật v1.8.2 — Đồng Bộ Thế Giới Chung, Phiên RAM-Only & 10 Lục Địa Hữu Cơ Biển Lớn (2026-12-24)
- **Pha 1 (Đồng bộ 100% Thời gian & Trạng thái Thế Giới Chung):**
  - Thêm `database/migration_004_world_time_sync.sql` cung cấp RPC read-only `public.get_world_clock()` trả về `{ server_epoch_ms, world_seed, world_epoch_ms }` (mở quyền `anon, authenticated`).
  - Tạo nguồn chuẩn duy nhất `js/core/worldClock.js` (bridge `js/systems/worldClock.js`): tính `serverClockOffsetMs` bù `RTT/2`, tự hiệu chuẩn mỗi 5 phút, fallback UTC `Date.now()` khi offline.
  - Chu kỳ Ngày/Đêm, ánh sáng bầu trời, đèn lồng thành trì, Thời tiết 10 khu vực (`getSyncedWeatherAt`), Sóng biển/Thủy triều (`getSyncedOceanCycle`), Sự kiện Thế giới/Huyết Nguyệt/Boss/Chợ (`getSyncedWorldEvents`, `economyEngine.js`), Địa Mạch Hoang Dã (`spiritVein.js`) và tuần tra Lính Canh (`enemy.js`) đều thuần tất định theo `getSyncedWorldNowMs() + WORLD_SEED`.
  - Cấm file save cá nhân ghi đè thời gian thế giới (`saveSystem.js`, `game.js`).
- **Pha 2 (Tắt hoàn toàn Lưu Phiên Đăng Nhập — RAM-Only 100%):**
  - `authService.js`, `supabaseCloud.js`, `characterSlots.js`: giữ `user`, `cloudToken`, `activeSlot` 100% trong biến RAM JS của từng tab; chủ động dọn sạch toàn bộ khóa cũ (`dtdl_session_v1`, `dtdl_cloud_token_v1`, `dtdl_cloud_token_owner_v1`, `dtdl_active_slot_v1`) khỏi `localStorage` & `sessionStorage` khi khởi động/đăng xuất.
  - Bỏ nút "Ghi nhớ đăng nhập" trên `game.js`, đặt `autocomplete="off"` / `new-password` và luôn ép trống ô Tài khoản/Mật khẩu ở mọi tab mới; vẫn giữ trọn chế độ Khách khi bấm và tách biệt hoàn toàn 2 tab 2 nick.
- **Pha 3 (Đại tu Bản đồ Đại Lục Hữu Cơ & Biển Lớn 248.000×112.000 px):**
  - Thay hoàn toàn bố cục lưới chữ nhật trong `js/config/constants.js` & `js/config/worldData.js` bằng **10 lục địa hữu cơ** 10 hình thái riêng biệt (`delta_bays`, `fjord_claws`, `crescent_arc`, `branched_hcmc`, `winged_lotus`, `dune_horn`, `dragon_fangs`, `serpent_s`, `camau_cape`, `divine_crown`), tỷ lệ ngang/dọc đa dạng (`0.514` → `2.336`), diện tích đất thật mỗi lục địa đạt `117.4%–136.1%` bản cũ (`>= 588.060.000 px²`), `0` chồng lấn.
  - Mở rộng Đại Dương bao la (khoảng cách giữa các lục địa `5.861–43.825 px`) kèm `13` tuyến hải lộ, `140` đảo trạm trung chuyển (nhịp nhảy `< 1.985 px` vừa tầm Khinh Công) và `27` đảo san hô ven bờ; tự động kéo `100%` Thành, NPC, Bí Cảnh, Trụ Lôi, Phi Thăng Đài, Địa Mạch, Mỏ Tài Nguyên & `480/480` Bãi Quái lên đất liền an toàn (`snapToSafeInteriorLand`).
  - Nâng cấp Bản Đồ Lớn (`worldMap.js`), Radar Minimap (`hud.js`), lưới SDF thô 28×28 (`~1 µs`/truy vấn giữ mượt 60 FPS) và cơ chế cứu hộ save cũ/Khinh Công (`findNearestSafeShore` hỗ trợ cả đảo trạm).
- **Kiểm chứng:** `100%` `node --check` (`0` lỗi), `11/11` bộ Node test + `browser_e2e_full.mjs` (`10/10` cụm) + `browser_2tab_sync_auth_map.test.mjs` (2 Tab Chrome thật trên Local & Live Cloudflare Pages `dtdl-shell-v11`, `driftSec: 0`, `0` lỗi Console/CSP/404/WCAG).


---

## Cập nhật v1.8.3 — Kiến Trúc 100% Online & Tự Lưu Ngầm 3 Nhịp Chuẩn NRO (2026-12-24)
- **Pha 1 (Xóa bỏ 100% Chế độ Khách / Offline & Lưu cục bộ):**
  - Gỡ sạch nút `Chơi nhanh (Khách / Offline)`, nút `💾 Lưu Ngay`, mục `Khôi Phục Bản Lưu Dự Phòng (3 Mốc)` khỏi UI người chơi (`game.html`, `js/core/game.js`, `js/systems/settingsUI.js`, `js/render/hud.js`); giữ nguyên bảng `player_save_backups` xoay vòng ngầm trên Supabase DB cho Admin nội bộ.
  - Khóa cứng cổng vào game bắt buộc tài khoản được Supabase xác thực (`authService.js`, `supabaseCloud.js`, `saveRepository.js`, `saveSystem.js`); ngừng hoàn toàn ghi save nhân vật xuống `localStorage` và chủ động dọn sạch mọi key save/backup cũ (`purgeLegacyLocalSaves`).
  - Tân trang màn hình Đăng Nhập / Tạo Tài Khoản Mới tông sáng vàng kem-trắng WCAG AAA sắc nét.
- **Pha 2 (Tự Lưu Ngầm 3 Nhịp + Single-Flight Mutex Queue):**
  - `js/core/smartSaveManager.js`: hàng đợi lưu tuần tự 1 luồng (`Single-Flight Mutex`) gộp mọi yêu cầu phát sinh song song, đảm bảo `maxParallel = 1` và `save_revision` tăng nối tiếp không bao giờ tự gây `REVISION_CONFLICT`.
  - Xóa vĩnh viễn popup `REVISION_CONFLICT` ("Phát Hiện Bản Lưu Cloud Mới Hơn"); nếu server tăng `save_revision` do giao dịch nền trong lúc `session_token` vẫn hợp lệ thì tự đồng bộ êm.
  - Đủ 3 nhịp NRO: Định kỳ `50s` khi `dirty`, Tức thì tại các mốc vàng (Đột phá, Chợ/Giao dịch, Lò Rèn, Rơi đồ Sử Thi/Thần/Đan Lô, Hoàn thành Nhiệm vụ, Chuyển bản đồ/Gia Viên/Sơn Môn/Bí Cảnh/Thiên Giới) + debounce `2s` khi cộng điểm/đổi kỹ năng, và `keepalive` khi ẩn/thoát tab kèm kiểm tra đồng bộ lại phiên (`check_game_session`) khi quay lại.
  - Bổ sung `database/migration_005_nro_autosave_tune.sql` (RPC `public.check_game_session()` & tái khẳng định thu hồi `rpc_save_game` / `rpc_market_buy_listing`).
- **Pha 3 (Hard-Freeze & Đá Phiên Kiểu NRO):**
  - Khi `SESSION_REPLACED` hoặc mất mạng (`offline` / lỗi máy chủ liên tiếp): đóng băng tức thì vòng lặp `update(dt)`, khóa mọi thao tác `handleAction`, dừng Realtime & autosave, hiện hộp thoại khóa màn hình không thể tắt ra ngoài và tuyệt đối không có nút "chơi cục bộ".
- **Pha 4 (Vá thêm & Kiểm chứng):**
  - Vá lỗi race-condition async ở `uiManager.js`, `tradeUI.js` và `chatUI.js` (ngăn phản hồi Chợ trả về muộn ghi đè trang đang mở).
  - Kiểm chứng: `100%` `node --check` (`0` lỗi), `12/12` Node test suites (gồm `tests/nro_online_autosave.test.mjs`), `browser_e2e_full.mjs` (`10/10` cụm PC & Mobile WCAG), và `browser_2tab_sync_auth_map.test.mjs` trên cả Local & Cloudflare Pages Live (`v1.8.3`, `dtdl-shell-v12`).


---

## Cập nhật v1.8.4 — Đợt Nâng Cấp 1: Hệ Sinh Thái Đa Tầng, Công Trình Thế Giới & Khí Hậu Đồng Bộ (2026-12-24)
- **Pha 1 (Hệ Sinh Thái Đa Tầng, Sông Nội Địa, Công Trình & Sprite Mới):**
  - Thêm **32 Tiểu Hệ Sinh Thái (`SUB_BIOMES`)** lồng trong 10 Lục Địa sinh thuần tất định từ `WORLD_SEED` trong `js/config/worldData.js` (Lục địa Khởi Đầu có *Làng Thanh Khê & Ruộng Bậc Thang*, *Đồi Hoa Linh Điệp*, *Thung Lũng Bích Khê*, *Rừng Rậm Hắc Lâm*; 9 lục địa còn lại bao phủ đầy đủ *Đầm Lầy Độc Chướng, Rừng Trúc, Hồ Linh Tuyền, Rừng Tinh Thể, Bình Nguyên Lôi Tích Điện, Cồn Cát Cháy Rực, Ốc Đảo, Khe Dung Nham, Tuyết Sơn, Hồ Băng, Làng Tuyết Hộ Lửa, Cổ Chiến Trường, Thánh Địa Linh Khí*).
  - Bổ sung **5 Sông Nội Địa (`RIVERS`)** uốn lượn & **7 Cầu Qua Sông (`RIVER_BRIDGES`)** đi bộ qua được an toàn (`isPointOnRiverBridge`), **108 Công Trình Thế Giới (`WORLD_LANDMARKS`)** (nhà dân, quán trọ, trà quán, miếu cổ, tháp canh, di tích đổ nát, doanh trại sơn tặc, đình ven sông) + **28 Bến Thuyền Ven Biển (`COASTAL_PIERS`)** kiểm tra chặt đất liền an toàn & không chồng lấn.
  - Bổ sung **10 Sprite PNG mới** (`bldg_village_cottage` tạo qua Nano Banana + 9 sprite pixel-art `bldg_ancient_shrine`, `bldg_watchtower`, `bldg_ancient_ruins`, `bldg_bandit_camp`, `prop_boat_pier`, `prop_flower_meadow`, `prop_swamp_tree`, `prop_spirit_crystal`, `prop_ancient_bones`, tách nền sạch 4/4 góc `alpha = 0`), đăng ký đủ vào `SPRITE_KEYS` (`js/core/assetLoader.js`).
  - Phân tầng độ nguy hiểm `dangerTier (1..3)` cho **480 bãi quái** (`48` bãi/lục địa) trong `js/systems/monsterCamps.js` khớp theo Tiểu Khu.
- **Pha 2 (Hệ Thống Khí Hậu & Hiệu Ứng Môi Trường Đồng Bộ 100% + Tối Ưu 60 FPS):**
  - Tạo `js/systems/biomeWeather.js` & nối vào `game.js`, `khinhCong.js`, `renderer.js`, `hud.js`, `worldMap.js`:
    - **Bão Sấm Sét & Sét Đánh Thật**: vòng cảnh báo tích điện `1.5s` (`78px`) đồng bộ tọa độ giữa mọi người chơi → tia sét gây sát thương Lôi + tê liệt `0.8s` (`P.shockTimer`).
    - **Nắng Nóng / Ảo Ảnh (Sa Mạc, Khe Dung Nham)**: hiệu ứng nhiệt rung + ảo ảnh sa mạc + `+35%` hao Khinh Công & `-28%` hồi Nội Lực (hóa giải khi gần Ốc Đảo/Sông/Hồ/Thành/Đan).
    - **Băng Giá / Bão Tuyết (Băng Vực)**: viền sương lạnh + làm chậm `-17%` đến `-24%` tốc chạy (hóa giải gần Thành/Nhà Cửa/Làng/Đan).
    - **Độc Chướng Đầm Lầy**: mây độc rút nhẹ khí huyết theo giây không gây tử vong (kháng khi `CON >= 35`/Thành/Đan).
    - **Đồi Hoa / Linh Tuyền / Thánh Địa**: cánh hoa/hạt linh khí + `+22%..+35%` hồi Nội Lực & tốc độ Tu Luyện.
  - Nung trực tiếp Sub-Biome, Ruộng Bậc Thang, Đồi Hoa, Tán Rừng Rậm, Sông & Cầu vào chunk cache `512×512` + bổ sung lưới không gian `1024px` (`querySpatialGrid`) cho 3.486 vật thể cảnh quan giữ mượt 60 FPS.
  - Bổ sung **Huy Hiệu Môi Trường tông Vàng Kem WCAG AAA** trên cả HUD PC & Mobile (rê chuột trên PC / chạm trên Mobile để xem chi tiết).
- **Kiểm chứng:** `100%` `node --check` (`110` file, `0` lỗi), `13/13` bộ Node test (gồm `tests/upgrade1_biomes_weather.test.mjs`), `browser_e2e_full.mjs` (`10/10` cụm PC & Mobile WCAG), `browser_2tab_sync_auth_map.test.mjs` trên Local & Cloudflare Pages Live (`v1.8.4`, `dtdl-shell-v13`, `dtdl-runtime-v8`).


---

## Cập nhật v1.8.5 — Đợt Nâng Cấp 2: Sơn Môn Lộ Thiên Ngoài Đại Lục & Công Thành Chiến 5 Phút (2026-12-24)
- **Pha 1 (CSDL & 7 RPC Server-Authoritative — `database/migration_006_openworld_sect_territories.sql`):**
  - Bảng `public.open_world_sects` (`leader_user_id text NOT NULL UNIQUE`, `member_ids text[]`, `center_x/y`, `radius`, `gate_angle`, `level`, `wall_level`, `gate_hp/gate_max_hp`, `buildings jsonb`, `shield_until`, `siege_vulnerable`, `capturer_user_id/name/has_sect`, `capture_started_at`).
  - Bật RLS (chỉ `SELECT` công khai, `REVOKE` toàn bộ `INSERT/UPDATE/DELETE` trực tiếp) và đưa vào publication `supabase_realtime` (`REPLICA IDENTITY FULL`).
  - 7 RPC `SECURITY DEFINER` (`rpc_sect_claim_land`, `rpc_sect_upgrade_territory`, `rpc_sect_damage_gate`, `rpc_sect_report_defender_wiped`, `rpc_sect_start_capture`, `rpc_sect_cancel_capture`, `rpc_sect_resolve_capture`) định danh qua `app_private.resolve_actor_user_id(p_token)`, khóa dòng `FOR UPDATE`, kiểm đúng **300 giây** đồng hồ server, khóa cứng luật **người đã có Sơn Môn chỉ được chọn `destroy`** (cấm tuyệt đối `occupy`), và xóa sạch `P.sect` trong `game_saves` của chủ cũ + toàn bộ thành viên cũ khi bị chiếm hoặc phá hủy.
- **Pha 2 & Pha 3 (Vật Phẩm Cờ, 7 Sprite Mới, Tường Rào Chặn Bay & Công Thành 5 Phút):**
  - Thêm `sect_claim_flag` (*Lá Cờ Chiếm Đất*, `500 LT` tại Tụ Bảo Các, bấm Sử dụng bật vòng xem trước Xanh/Đỏ kiểm chồng lấn Thành/NPC/Biển Sâu/Sơn Môn khác cách `< r1+r2+300px` & cắm cờ với `1.000 LT`).
  - 7 sprite PNG mới tách nền sạch `4/4` góc `alpha = 0` đăng ký vào `SPRITE_KEYS` (`sect_claim_flag`, `sect_wall_segment`, `sect_main_gate`, `sect_main_gate_broken`, `sect_hall`, `sect_alchemy_pavilion`, `sect_watchtower`).
  - Xây dựng `js/systems/openWorldSect.js` nối vào `supabaseCloud.js`, `realtimeMultiplayer.js`, `combat.js`, `game.js`, `renderer.js`, `hud.js`, `worldMap.js`, `sectSystem.js`, `shopBag.js`: tường rào khép kín chặn 100% đi bộ, lướt, thú đất, Khinh Công & Linh Thú Bay vượt tường (chỉ qua 1 Cổng Chính), đánh vỡ cổng bắn báo động đỏ HUD/Chat phe Thủ, đứng tâm cờ đủ 5 phút (300s) bật hộp thoại định đoạt Vàng Kem WCAG AAA, hiển thị lãnh địa & kiếm chéo công thành trên Bản Đồ Lớn & Minimap Radar.
- **Kiểm chứng:** `112/112` file `node --check` (`0` lỗi), `14/14` bộ Node test (gồm `tests/upgrade2_openworld_sect_war.test.mjs` `6/6`), `browser_e2e_full.mjs` (`10/10` cụm PC & Mobile WCAG), `browser_2tab_sync_auth_map.test.mjs` trên Local & Cloudflare Pages Live (`v1.8.5`, `dtdl-shell-v14`, `dtdl-runtime-v9`).


### Bản cập nhật v1.8.6 — Đợt Nâng Cấp 3: Khóa Võ Học Bản Môn 23 Phái, Ràng Buộc Vũ Khí & 300 Công Pháp Giang Hồ Mới (2026-12-24)
- **Phân tách 2 hệ Võ Học & khóa 100% học chéo (`js/systems/skillLoadout.js`, `js/systems/combat.js`, `js/core/saveSystem.js`):**
  - **Hệ 1 — Võ Học Bản Môn:** Độc quyền theo từng Môn Phái/Class (`isFactionExclusiveSkill`); chặn tuyệt đối học chéo, trang bị chéo và thi triển chéo (`CROSS_FACTION_FORBIDDEN`) ở UI, logic và `castSkill`.
  - **Migration Save cũ êm ái:** `sanitizeCrossFactionSkills` trong `migrateSingleSaveData` tự động gỡ bỏ kỹ năng bản môn trái phái nếu tồn tại từ bản cũ và hoàn trả `+150 Linh Thạch` mỗi kỹ năng kèm thông báo khi vào game.
- **Ràng buộc cứng theo 7 loại Vũ Khí chuẩn (`js/config/items.js`, `js/systems/combat.js`, `js/render/hud.js`, `js/systems/shopBag.js`, `css/hud-jx2.css`):**
  - Chuẩn hóa 7 loại vũ khí (`sword` Kiếm, `blade` Đao/Chùy, `spear` Thương/Kích, `fist` Quyền/Trảo, `bow_dart` Cung/Ám Khí, `fan_music` Quạt/Cầm, `staff_orb` Pháp Trượng); gắn `weaponType` cho 100% Công Pháp Giang Hồ (`650` bộ gồm `300` bộ mới + `300` bộ cũ + `50` Thần Thánh).
  - Thi triển công pháp khi không cầm hoặc cầm sai loại vũ khí bị chặn tại `castSkill` (`WRONG_WEAPON`, không tốn Nội Năng/CD, hiện cảnh báo tiếng Việt) và khóa mờ viền đỏ `🔒` trên thanh chiêu PC & Mobile HUD; đổi đúng vũ khí trong Túi Đồ mở khóa tức thì.
- **300 Bộ Công Pháp Giang Hồ Mới & Tỷ Lệ Rơi Toàn Bản Đồ (`js/data/worldManuals300.js`, `js/systems/manualDropPool.js`):**
  - Sinh tất định đúng **300 bộ độc lập** (0 trùng ID/tên): **177 Cấp Thường (59%) · 45 Cấp Hiếm (15%) · 39 Cấp Cao (13%) · 24 Cấp Sử Thi (8%) · 15 Cấp Thần (5%)**, phân bổ ngẫu nhiên có trọng số trên đủ 7 loại vũ khí (`Kiếm 63 · Đao 55 · Thương 50 · Trượng 38 · Cung 34 · Quyền 32 · Quạt 28`), có đầy đủ hiệu ứng chiến đấu (`stun`, `slow`, `bleed`, `armor_break`, `lifesteal`, VFX Cấp Thần) và chỉ số bị động phân tầng chặt.
  - Tích hợp `grantRandomWorldManualDrop` chuẩn xác `59% / 15% / 13% / 8% / 5%` vào Boss/Quái Tinh Anh (`game.js`), Bí Cảnh/Rương (`dungeon.js`), Nhiệm Vụ (`story.js`), Nghề An Nhàn (`lifeSkills.js`) và Đấu Giá (`auctionHouse.js`); rớt Cấp Thần phát thông báo toàn server.
- **Giao diện Võ Học 3 Tab chuẩn WCAG AAA (`js/systems/skillLoadout.js`):** Tab **⛩️ Võ Học Bản Môn**, Tab **📜 Công Pháp Giang Hồ** (lọc Phẩm chất, lọc 7 Vũ Khí, nút *"Chỉ hiện dùng được với vũ khí đang cầm"*, huy hiệu xanh/đỏ trạng thái vũ khí) và Tab **🏛️ 23 Phái** chỉ xem tham khảo (0 nút học chéo).
- **Kiểm chứng:** `115/115` file `node --check` (`0` lỗi), `15/15` bộ Node test (gồm `tests/upgrade3_martial_arts_300.test.mjs` `7/7` + Monte Carlo 20.000 lượt sai lệch ≤ `0.41%`), `browser_e2e_full.mjs` (`10/10` cụm PC & Mobile WCAG), `browser_2tab_sync_auth_map.test.mjs` trên Local & Cloudflare Pages Live (`v1.8.6`, `dtdl-shell-v15`, `dtdl-runtime-v9`).


### Bản cập nhật v1.8.7 — Đại Tu Nghệ Thuật Thế Giới: Đường Cong Hữu Cơ, Cầu Khớp Góc 100%, Núi Thác & Cụm Diorama Có Hồn (2026-12-24)
- **Hệ thống Đường Cong 5 Lớp & Cầu Gỗ Khớp Góc 100% (`js/world/roadAndBridgeSystem.js`):**
  - Xóa bỏ đường thẳng cứng; xây dựng **54 tuyến đường cong Catmull-Rom Spline** nối chính xác Cổng Thành (Đông Môn `(1600,800)`, Nam Môn `(800,1600)`), Ngã Ba Làng, Đầu Cầu, Quán Trọ, Bến Thuyền và Cổng Bí Cảnh (sai số `<= 4px`), vẽ đủ 5 lớp (mép cỏ gợn hữu cơ, lề đất tối, lõi đá lát/đất mòn có vết bánh xe, đá bản gần thành/ngã ba, cột mốc đèn lồng).
  - **16 cây cầu gỗ/ngọc/băng** đặt đúng giao điểm Đường × Sông, xoay khớp vector tiếp tuyến đường `|bridgeAngle - roadTangentAngle| < 0.01 rad`, có mố cầu đá, từng thanh ván lệch sáng tối, cọc cắm nước rung bọt trắng, lan can buộc dây thừng, đèn góc cầu, lờ tre bắt cá, thuyền gỗ neo bờ và đá rêu lau sậy.
- **Địa lý Chân thật Từ Cao Xuống Thấp (`js/world/mountainAndWaterSystem.js`):**
  - **20 dãy núi cao giật cấp** phủ đủ 10 lục địa có chân núi, vách đá tầng rêu phong, cây tùng/đào bám vách, sương đỉnh núi, đình hóng gió trên sườn núi, cùng va chạm vách đá chặn đi bộ (lộ rõ lối mòn chân núi; Khinh Công/Thú Bay vượt được đỉnh).
  - **5 thác nước núi** đổ từ khe đá núi có bọt tung & vòng sóng lan nối liền mạch vào hệ thống sông cong Catmull-Rom **4 tầng bờ đá rêu**, dòng chảy động và cá bơi dưới nước.
- **293 Cụm Diorama Có Hồn & 101 Sinh Vật Cảnh Nền (`js/world/dioramaClusters.js`, `js/render/renderer.js`):**
  - Mỗi cụm làng gồm nhà gỗ mái ngói, mái hiên xếp củi áp sát hông nhà, vườn rau hoa hàng rào tre, cây Đào/Đa đại thụ rụng cánh hoa, giếng cổ/sạp hàng, chó vàng chạy sân, gà mổ thóc, bướm, chim bay và khói bếp bay lên; bến thuyền xóm chài đầy đủ cầu cảng, nhà chài, thuyền, lờ cá; rừng rậm đa tầng quanh trại sơn tặc (có lửa trại), cổng đá phế tích, bản tuyết nhà gỗ phủ tuyết.
  - Bổ sung **16 sprite PNG mới** tách nền alpha sạch `4/4` góc (`11` Nano Banana + `5` pixel-art thủ công), đồng bộ bóng đổ theo giờ mặt trời `worldClock.js`, tự làm mờ tán cây/mái nhà khi nhân vật đi phía sau, tối ưu 60 FPS bằng Offscreen Chunk Baking + Spatial Hash Grid.
- **Kiểm chứng:** `119/119` file `node --check` (`0` lỗi), `16/16` bộ Node test (gồm `tests/world_craft_dioramas.test.mjs` `5/5`), kiểm chứng thị giác 5 khung cảnh thực tế PC `1280×720` + Mobile `844×390` (`tests/browser_world_craft_4scenes.test.mjs`), `browser_e2e_full.mjs` (`10/10` cụm WCAG), `browser_2tab_sync_auth_map.test.mjs` trên Local & Cloudflare Pages Live (`v1.8.7`, `dtdl-shell-v16`, `dtdl-runtime-v10`).

### Cập nhật v1.8.8 (24/12/2026) — Hệ Thống 100 Bí Cảnh Mở Cổng 15 Phút, Boss Độc Bản & Khiên Chống Cheat Server-Authoritative
- **100 Bí Cảnh 5 Bậc (`js/data/dungeons100.js`):** 20 Bí Cảnh/bậc × 5 bậc = 100 Bí Cảnh độc bản (`0` trùng ID/tên/Boss) với sĩ số cố định **30 / 15 / 20 / 25 / 40 người** (Bậc 1 Phàm Vực `8–10` tầng Lv `10–35`; Bậc 2 Linh Vực `10–12` tầng Lv `36–65`; Bậc 3 Huyền Vực `12–14` tầng Lv `66–95`; Bậc 4 Địa Vực `15–17` tầng Lv `96–130`; Bậc 5 Thần Vực Max `18–20` tầng Lv `131–180`), 100 Boss Cuối độc bản + Boss Tầng cho mọi tầng `1..(N-1)`, khóa sàn HP chống solo ở Bậc 3–5 và scaling động theo số người vào.
- **Cổng Mở 15 Phút & Thông Báo Toàn Server (`js/systems/dungeonPortalScheduler.js`):** Đồng bộ giờ server qua `getSyncedWorldNowMs()`, đóng cổng tức thì khi đủ người (`closed_reason='full'`) hoặc hết 15 phút (`closed_reason='timeout_15m'`), phát Global Banner toàn server + tin hệ thống Chat Thế Giới.
- **Động Cơ Raid Đa Khoang & UI Vàng Kem WCAG AAA (`js/systems/dungeonEngine.js`, `js/systems/dungeonUI.js`):** Bản đồ rộng `3200×1800` đến `5200×2600`, `40–120` quái + `6–15` Tinh Anh, Boss tung chiêu đặc biệt có vòng Telegraph `1.5–2.0s`, giới hạn 3 lượt hồi sinh -> Hồn Ma Khán Giả, Lite Raid Mode (`>8` người), HUD Top-10 Cống Hiến, Sảnh 100 Bí Cảnh & Màn Hình Mở Rương + 5 sprite PNG tách nền sạch (`portal_dungeon_open/closed`, `chest_reward_divine/elite/basic`).
- **Bảo Mật & Chia Thưởng Server-Authoritative (`database/migration_007_dungeons_100_server_auth.sql`):** 4 bảng bật RLS 100% + `REVOKE` ghi trực tiếp + `supabase_realtime` trên `dungeon_instances` + 4 RPC `SECURITY DEFINER` (`FOR UPDATE`), khóa Cấp Thần đúng `5%` ở Bậc 4–5 (`0%` ở Bậc 1–3), chống AFK `<1%`, chống KS `<3%`, chống đúp rương Top 1 Trảm Thủ, chống fake DPS/1-hit (`cheat_flags`), chống nhảy tầng/quay lại farm và chống nhận đúp thưởng.
- **Kiểm chứng:** `103/103` file JS `node --check` (`0` lỗi), `17/17` bộ Node test PASS (gồm `tests/dungeons_100_portal_security.test.mjs` 9/9 với Monte Carlo 100,000 lượt roll), Chrome thật `tests/browser_dungeons_100.test.mjs` (100 Bí Cảnh PC `1280×720` & Mobile `844×390`, `0` WCAG, `0` lỗi) & `tests/browser_e2e_full.mjs` (`10/10` cụm). Chi tiết tại [DUNGEONS_100_PORTAL_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/DUNGEONS_100_PORTAL_REPORT.md).

### Cập nhật v1.8.9 (24/12/2026) — Sửa Triệt Để Lỗi Sơn Môn Tự Biến Mất & Đại Tu Sơn Môn Lộ Thiên 4 Tầng Bậc (`2800×2800px`)
- **Vá tận gốc lỗi Sơn Môn bay màu sau vài giây (`js/systems/openWorldSect.js`, `js/services/supabaseCloud.js`, `database/migration_008_sect_4tier_fix.sql`):** Sửa `fetchAllSects()` trả `null` thay vì `[]` khi schema chưa kích hoạt, khóa an toàn 2 lớp (Server-First + Grace `22s` + chỉ xóa khi Server xác nhận tường minh qua Realtime `DELETE` / chuyển chủ / `rpc_sect_get_my_status`), đồng bộ `save_revision` + lưu ngay `saveNowMilestone('sect_claimed')` kèm `territorySnapshot` tự khôi phục sau `F5`/đăng nhập lại (`hydratePlayerSectFromSave` trong `js/core/game.js`).
- **Khu Phức Hợp Sơn Môn Lộ Thiên 4 Tầng Bậc (`2800×2800px` Cấp 1 → `3200×3200px` Cấp 5):** Tách khu riêng biệt hoàn toàn từ Nam lên Bắc nối bằng bậc thang đá & làn mây trắng: **Tầng 1 Sơn Môn** (Cổng Tam Quan, 2 Tháp Canh, Tường Hộ Sơn Trận kín 4 mặt, Bia Đá) → **Tầng 2 Đệ Tử Viện** rộng nhất (Đông/Tây Viện 8 dãy nhà, Diễn Võ Trường trung tâm, Luyện Đan/Luyện Khí/Kho) → **Tầng 3 Trưởng Lão Viện / Sư Phụ Các** tách tường nội bộ (Biệt Viện Sư Phụ, Phó Tông Chủ Điện, Tàng Kinh Các, Ao Linh Tuyền, Tụ Linh Trận) → **Tầng 4 Đại Điện Chưởng Môn** đỉnh Bắc tách biệt tuyệt đối (Đại Điện mái vàng kim, Tẩm Cung, 4 Trụ Rồng & Đài Cắm Cờ Trấn Phái).
- **Chức Vụ, Phân Quyền 4 Tầng & Công Thành 4 Tầng:** Lưu `member_roles` (`leader`, `elder`, `inner_disciple`, `outer_disciple`) + `assembly_open` (Lệnh Triệu Tập Nghị Sự); Đệ tử chỉ ở Tầng 1–2 và Trưởng Lão Tầng 1–3 khi hòa bình; khi Cổng Sơn Môn vỡ (`gate_hp = 0`), mở khóa công thành xuyên 4 tầng tiến lên Đài Cắm Cờ Tầng 4 giữ 5 phút (300s) chọn Chiếm Đóng / Xóa Bỏ.
- **Đồ Họa & Bản Đồ:** 6 sprite kiến trúc vàng kim mới (`sect_grand_gate`, `sect_disciple_dorm`, `sect_elder_pavilion`, `sect_master_palace`, `sect_library_pavilion`, `sect_stone_stairs`), bảng tên từng tầng WCAG AAA, cập nhật hình khối 4 tầng trên Bản Đồ Lớn (`worldMap.js`) & Minimap Radar (`hud.js`).
- **Kiểm chứng:** `105/105` file `node --check` (`0` lỗi), `18/18` bộ Node test PASS (gồm `tests/sect_4tier_persistence.test.mjs` 5/5 & `upgrade2_openworld_sect_war.test.mjs` 6/6), Chrome thật `tests/browser_sect_4tier_35s.test.mjs` bền bỉ **31 giây + F5 reload** + kiểm tra thị giác 4 tầng (`errors=0`) & `browser_e2e_full.mjs` (`10/10` cụm). Chi tiết tại [SECT_4TIER_FIX_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/SECT_4TIER_FIX_REPORT.md).

### Cập nhật v1.8.10 (24/12/2026) — Hợp Nhất 100% Bí Cảnh Đa Tầng (8–20 Tầng), Đồ Họa 2.5D Đá Cổ & HUD Tầng WCAG AAA
- **Xóa sổ hoàn toàn phòng hộp 1 tầng cũ (`js/systems/dungeon.js`, `js/systems/dungeonEngine.js`):** Mọi lối vào Bí Cảnh (cả 10 cổng ngoài Đại Lục như *Huyệt Động Cổ Lang*, *Cổ Mộ*, *Hồn Điện*... lẫn Sảnh 100 Bí Cảnh) đều đi qua 1 lõi đa tầng duy nhất (`maxFloors >= 8`, lên tới `20` tầng), kích thước `3600×2000px`..`5400×2800px`, sinh 4–6 phòng & hành lang uốn lượn khác nhau theo `seed + floorIndex` có kiểm chứng BFS Flood-Fill, luôn sinh `40–100` quái + `6–14` Tinh Anh + Boss Tầng/Boss Cuối + Rương Báu.
- **Đồ họa 2.5D theo 10 chủ đề + Offscreen Canvas Cache (`renderDungeonWorldRich`, `js/render/renderer.js`):** Sàn đá cổ lát gạch nứt/rêu/dung nham/băng/lôi, tường 2.5D có vách đứng + bóng đổ, cột đá cổ có đuốc lửa/tinh thể bập bùng, Đấu Trường Boss khắc Trận Pháp bát giác, bẫy nguyên tố động; hạ Boss Tầng mở Cổng Vàng `[E] Lên Tầng (X+1)/N` + mũi tên dẫn đường + banner giữa màn hình.
- **HUD Tầng Vàng Kem WCAG AAA & Minimap Đa Phòng (`js/systems/dungeonEngine.js`, `js/render/hud.js`):** Thanh trạng thái đỉnh màn hình hiện rõ `Tầng X / N`, thanh tiến độ, `Quái còn`, trạng thái Boss, `❤️ Hồi sinh 3/3`, `⏱ MM:SS`, ẩn banner toàn server khi trong Bí Cảnh chống đè HUD trên cả PC `1280×720` & Mobile `844×390`; Minimap vẽ rõ phòng/hành lang/Boss/Cổng Lên Tầng + bảng Top Cống Hiến thu gọn được.
- **Kiểm chứng:** `105/105` file `node --check` (`0` lỗi), `19/19` bộ Node test PASS (gồm `tests/dungeon_multifloor_transition.test.mjs` `3/3`), Chrome thật `tests/browser_dungeon_multifloor.test.mjs` đi thực tế `Huyệt Động Cổ Lang` Tầng `1/8` → hạ Boss → chuyển sang Tầng `2/8` kèm ảnh thị giác PC & Mobile (`0` đè HUD, `0` lỗi) và `browser_e2e_full.mjs` (`10/10` cụm). Chi tiết tại [DUNGEON_MULTIFLOOR_FIX_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/DUNGEON_MULTIFLOOR_FIX_REPORT.md).

### Cập nhật v1.8.11 — Chấm Dứt 100% Spam Thông Báo Bí Cảnh & Phân Tách Chat Phiên Chơi / Tin Nhắn Cá Nhân 1-1 Vĩnh Viễn (24/12/2026)
- **Chấm dứt spam Thông Báo Bí Cảnh (`js/systems/dungeonPortalScheduler.js`, `js/render/renderer.js`, `js/core/game.js`):** Gom toàn bộ Bí Cảnh đang mở thành **đúng 1 Banner tổng hợp duy nhất** mỗi đợt 15 phút (`🌀 Bí Cảnh Đang Mở: [Tên A (Bậc X)], [Tên B (Bậc Y)] (+Z bí cảnh khác) — Bấm để xem chi tiết`), có nút **`✕`** đóng tức thì, tự ẩn êm sau `6s`, khóa chống lặp `_announcedOpenWaveKey` + `_notifiedInstanceIds` (0 lặp khi poll/Realtime `UPDATE`/chuyển map) và dừng hoàn toàn spam vào `world_chat_messages`.
- **Chat công khai theo phiên chơi (`js/services/chatService.js`, `js/services/supabaseCloud.js`):** Mỗi lần đăng nhập / F5 / đăng xuất đặt lại mốc `sessionLoginAt = getSyncedWorldNowMs()`, xóa sạch RAM + xóa key `localStorage` cũ (`dtdl_chat_v1`), chỉ nạp & hiển thị tin có `created_at >= sessionLoginAt` (không xóa DB của người chơi khác).
- **Tin Nhắn Cá Nhân 1-1 vĩnh viễn (`js/services/privateChatService.js`, `js/systems/chatUI.js`, `js/services/realtimeMultiplayer.js`, `database/migration_009_private_messages_and_wave_dedup.sql`, `game.html`):** Thêm Tab `Riêng` (chấm đỏ `#chatDmDot`) trên Mini-Chat và Tab `💌 Cá Nhân` ở Chat Toàn Trang (tông Vàng Kem WCAG AAA), giao nhận tức thì Realtime Broadcast (`private_dm`) + lưu giữ vĩnh viễn qua F5/đăng xuất trên Supabase Cloud (kèm SQL Migration 009 `public.private_messages` RLS deny-all & 4 RPC `SECURITY DEFINER`).
- **Kiểm chứng:** `106/106` file `node --check` (`0` lỗi), `20/20` bộ Node test PASS (`tests/chat_retention_and_banner.test.mjs`), 2-Tab Chrome thật `tests/browser_chat_retention_banner.test.mjs` PASS (Banner 1 lần duy nhất, A↔B DM realtime + F5 giữ nguyên DM & sạch Chat Thế Giới/Hệ Thống, WCAG AAA PC & Mobile `0` lỗi) và `tests/browser_e2e_full.mjs` (`10/10` cụm). Chi tiết tại [CHAT_RETENTION_BANNER_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/CHAT_RETENTION_BANNER_REPORT.md).

### Cập nhật v2.0.0 — Kiến Trúc Vỏ Trình Duyệt Thuần (Pure Remote-URL Thin Shell v2) & Network-First Tức Thì (25/12/2026)
- **Khóa chế độ Remote-URL-Only (`config/live-release.json`):** `mode: "remote-url-only"`, `fallbackLocal: false`, `shellVersion: 2`, nối thẳng `https://dau-tu-dai-luc.pages.dev/game.html`.
- **Android APK Thin Shell v2 (`mobile/`, `.github/workflows/build-apk.yml`):** Xóa sạch `game.html`, `js/`, `css/`, `assets/`, `dist/` khỏi ruột APK (`www/` chỉ còn `index.html` chuyển hướng + `offline-error.html` + `config/live-release.json`); Capacitor `server.url` và `ShellHardeningHelper.java` nạp thẳng URL live, xóa 100% fallback cục bộ, giữ khóa zoom và `window.__DTDL_SHELL__ = { platform: 'android', shellVersion: 2, mode: 'thin-shell' }`.
- **Windows EXE Thin Shell v2 (`desktop/`, `.github/workflows/build-exe.yml`):** `desktop/package.json` chỉ đóng gói `main.js`, `preload.js`, `offline.html`, `live-release.json`, `icon.png` (`0` file game local); `desktop/main.js` luôn `loadURL(liveGameUrl)` kèm ép `no-cache` cho HTML/JS/CSS nhưng giữ cache `/assets/sprites/*`, xóa 100% `loadFile(game.html)`, giữ khóa zoom & DevTools ở bản release.
- **Network-First & Bỏ Popup Ép Cập Nhật (`_headers`, `sw.js`, `js/core/otaUpdater.js`, `js/core/autoUpdater.js`):** `_headers` đặt `no-cache, no-store, must-revalidate` cho HTML/`version.json`/`sw.js`/`live-release.json`, `public, max-age=0, must-revalidate` cho `/js/*` & `/css/*`, giữ `immutable` cho `/assets/sprites/*`; `sw.js` dùng thuần Network-First cho code; gỡ hoàn toàn popup bắt cập nhật phiên bản/APK-EXE lúc mở app.

### Cập nhật v2.0.1 — Kiểm Toán & Vá Xung Đột Toàn Diện (25/12/2026)
- **Loại bỏ 100% HTTP 404 trên Chrome thật (`js/services/supabaseCloud.js`, `migration_004`, `migration_005`):** Gắn cổng tự nhận diện marker `system_schema` (`world_clock`, `nro_session_check`) cho `get_world_clock` & `check_game_session`, đạt `0` lỗi mạng cả trước lẫn sau khi chạy Migration 004–009.
- **Vá 3 lỗi SQL tiềm ẩn trong bộ Migration:** Vá `registry_key` & `ON CONFLICT (registry_key)` trong `migration_007`, sửa kiểu biến `GET DIAGNOSTICS ROW_COUNT` (`integer`) trong `migration_009`, chuẩn hóa khóa marker `migration_006` và bỏ dòng trống cuối `mobile/index.html`.
- **Kiểm chứng:** `27/27` bộ test PASS (`20/20` Node + `7/7` Chrome thật PC/Mobile `0` lỗi), chi tiết tại [CONFLICT_AUDIT_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/CONFLICT_AUDIT_REPORT.md).

### Cập nhật v2.1.0 — Bản Đồ Thế Giới Tương Tác Kiểu GTA VI, 3 Tầng LOD, Bí Cảnh Live & Waypoint (25/12/2026)
- **Camera Zoom-to-Cursor (`0.85×–8.0×`) & Kéo Thả Quán Tính (`js/render/worldMapCamera.js`, `js/render/worldMap.js`):** Lăn chuột/nhấp đúp PC, 1 ngón kéo + 2 ngón Pinch-to-Zoom trên Mobile/APK (`touch-action: none`), ràng buộc biên mềm, Camera Fly-To mượt và cụm nút nổi góc phải dưới (`− / + / 🎯 Về vị trí tôi / 🗺️ Toàn cảnh / 📍 Ghim Đường`).
- **Kiến trúc 2 lớp 60 FPS & 3-Tier Progressive LOD:** Offscreen Terrain Cache (`2048×960`) kết hợp vẽ Vector Screen-Space 1:1 (Tầng 1 toàn cảnh → Tầng 2 Tiểu Hệ Sinh Thái, Núi/Thác, Sông Hồ, Đường Cong Spline, Cầu Gỗ, Làng Mạc → Tầng 3 Công Trình, NPC, Bãi Quái `Lv.X-Y` & 4 phân khu Sơn Môn lộ thiên) + thuật toán chống đè nhãn đạt `0` overlap.
- **Bí Cảnh Đang Mở Live & Ghim Lộ Trình Waypoint (`js/render/worldMap.js`, `js/render/hud.js`, `js/core/game.js`):** Xóa sạch chuỗi cũ `"8 Phó Bản Ẩn"`; vẽ trực tiếp toàn bộ Bí Cảnh `open_recruiting` phân màu 5 bậc với vòng sóng lan tỏa, thẻ Popover có nút `🌀 Vào Cổng Ngay` + `📍 Ghim Vị Trí`, cột phải 2 tab (`Thành Trì` / `Bí Cảnh Mở`), hàng Chú thích lọc 6 lớp và đồng bộ Waypoint sang Minimap Radar + mũi tên rìa màn hình (tự xóa khi tới nơi).
- **Kiểm chứng:** `21/21` bộ Node test PASS (gồm `tests/worldmap_zoom_live_dungeons.test.mjs`), Chrome thật `tests/browser_worldmap_zoom_dungeons.test.mjs` (đối chiếu 3 ảnh PC `1×`, PC `6.9×`, Mobile `844×390`, `0` WCAG `< 4.5`, `0` overlap, `0` lỗi) và `tests/browser_e2e_full.mjs` (`10/10` cụm). Chi tiết tại [WORLDMAP_ZOOM_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/WORLDMAP_ZOOM_REPORT.md).

### Cập nhật v2.2.0 — Khiên Chống `NaN` 100 Bí Cảnh, Lưu 100% Trạng Thái Runtime, Xóa Sổ Đệ Tử Ma & Đệ Tử Thân Truyền 4 Điều Kiện (25/12/2026)
- **Khiên chống `NaN` / `-0` & Chuẩn hóa 100% quái/Boss 100 Bí Cảnh (`js/systems/combat.js`, `js/entities/player.js`, `js/systems/dungeonEngine.js`, `js/core/game.js`, `js/systems/skillTeaching.js`, `js/render/vfx.js`, `js/render/renderer.js`):** Chuẩn hóa 21 trường số hữu hạn cho mọi quái/Boss tầng Bí Cảnh, thêm `safeNum`/`sanitizeDamage`, tự kết liễu ngay khi `HP <= 0` hoặc lỗi số, chặn tuyệt đối `"NaN"`/`"-0"` và hiển thị `🛡 Hộ Thể!` khi khiên đỡ trọn đòn.
- **Lưu & khôi phục 100% `playerRuntimeState` Off → Online (`js/core/saveSystem.js`, `js/core/game.js`, `js/systems/companionTrain.js`, `js/systems/mounts.js`, `js/systems/khinhCong.js`, `js/systems/settingsUI.js`, `js/systems/shopBag.js`):** Đóng gói trọn bộ chế độ đồng hành (`Tự Train`/`Bảo vệ`/`Theo sát`/`Tạm nghỉ`), `activeFollowingIds`, thú cưỡi, Khinh Công, ngồi thiền, Camera Zoom, UI Scale, ô dùng nhanh & buff đan; tự lưu ngầm debounce 1.5s và khôi phục cả state lẫn nút `.active` trên `#companionCmdBar` trước khung hình đầu tiên.
- **Xóa sổ Đệ Tử Ma & Đệ Tử Thân Truyền 4 Điều Kiện (`js/systems/discipleMastery.js`, `js/systems/sectSystem.js`, `js/systems/openWorldSect.js`, `js/systems/familySystem.js`):** Gán `sect.id` duy nhất, tách bạch Con Cái độc lập với Sơn Môn, thanh trừng 100% đệ tử cũ khi bấm **💥 Giải Tán Sơn Môn** hoặc mất/bị chiếm Sơn Môn Lộ Thiên kèm Self-Healing khi đăng nhập; chỉ **★ Đệ Tử Thân Truyền** (đủ 4 điều kiện: Nội Môn + Phẩm ≥ Linh Phẩm & Cấp ≥ ngưỡng + Trung thành ≥ 80 + Cống hiến ≥ 1.000 & 5.000 LT, hạn mức 2/3/5 theo cấp phái) hoặc Con Cái mới được đi theo; giao diện Vàng Kem WCAG AAA kèm checklist 4/4.
- **Kiểm chứng:** `137/137` file `node --check` 0 lỗi, `22/22` Node tests PASS, Chrome thật `tests/browser_nan_state_disciple.test.mjs` PASS (F5 reload + Lôi Trì + Thân Truyền + Giải tán) & `tests/browser_e2e_full.mjs` `10/10` cụm PASS (`0` lỗi). Chi tiết tại [NAN_STATE_DISCIPLE_FIX_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/NAN_STATE_DISCIPLE_FIX_REPORT.md).

### Cập nhật v2.2.1 — Khóa Cứng 1 Tài Khoản / 1 Thiết Bị & Đá Phiên Cũ Tức Thì < 1 Giây (25/12/2026)
- **Nguồn sự thật duy nhất trên PostgreSQL Supabase (`database/migration_010_strict_single_device_session.sql` — đã áp dụng trực tiếp lên DB Live `iogyrqqdibtstzsltgny`):** Tạo bảng `public.user_active_sessions` (RLS deny-all 100%, `0` quyền trực tiếp cho `anon`/`authenticated`), nâng cấp `claim_game_session` luôn sinh `gen_random_uuid()` mới đồng bộ sang cả `game_saves`, tạo `rpc_verify_active_session(p_token, p_session_token)` và siết chặt `smart_save_player`, `restore_save_backup`, `rpc_market_buy_listing_safe` (cấm tuyệt đối bypass `NULL`).
- **3 Lớp Đá Phiên Tức Thì (`js/services/realtimeMultiplayer.js`, `js/services/supabaseCloud.js`, `js/core/smartSaveManager.js`, `js/core/game.js`, `js/core/input.js`):**
  - *Lớp 1 (Realtime Push < 1 giây):* Kênh riêng `realtime:session_lock:<user_id>` phát `SESSION_CLAIMED` ngay khi thiết bị mới vào game; thiết bị cũ gọi `rpc_verify_active_session` xác minh chống giả mạo và đá tức thì (~649ms thực đo).
  - *Lớp 2 (Web Worker Heartbeat 5 giây):* Chạy trong Blob Web Worker chống trình duyệt đóng băng tab ẩn, đảm bảo phát hiện và đá tối đa 5 giây ngay cả khi mạng chặn Realtime.
  - *Lớp 3 (Global Interceptor + Hard Lock `forceKickSessionReplaced`):* `sbFetch` tự chặn `SESSION_REPLACED` ở mọi RPC; máy bị đá bật `window.__DTDL_SESSION_KICKED__`, khóa cứng gameplay/WASD/chuột/cảm ứng/ESC, dừng save/Worker/Realtime, xóa token RAM và hiện hộp thoại Vàng Kem WCAG AAA chỉ có 1 nút `Về Màn Hình Đăng Nhập`.
- **Kiểm chứng:** `141/141` file `node --check` 0 lỗi, `23/23` Node tests PASS (gồm `tests/strict_single_device_kick.test.mjs` chạy trực tiếp Supabase Live), Chrome thật **2 BrowserContext tách biệt hoàn toàn** (`tests/browser_strict_single_device_2ctx.test.mjs`) PASS trên cả Local & Live Cloudflare Pages (`649ms` đá phiên cùng nick; 2 nick khác nhau ổn định 15 giây `0` đá nhầm; `0` lỗi).

### Cập nhật v2.2.2 — Thông Báo Bí Cảnh 2 Nhịp Trong Tab Tin Nhắn Hệ Thống (25/12/2026)
- **Nhịp 1 (Snapshot cục bộ khi đăng nhập / out vào lại):** `initLoginDungeonSystemNotices` & `emitLoginOpenDungeonsSnapshot` (`js/systems/dungeonPortalScheduler.js`, `js/services/chatService.js`, `js/core/game.js`) nạp toàn bộ Bí Cảnh đang mở (Bậc 5 → Bậc 1) chỉ vào RAM tab `Hệ Thống` của riêng người vừa đăng nhập (`0` dòng ghi DB `world_chat_messages`, `0` spam người khác đang online), khóa `announcedDungeonInstanceIds` để không lặp lại qua polling hay `UPDATE` sĩ số.
- **Nhịp 2 (Tin `[Mới Mở]` thời gian thực + Chấm đỏ & Click vào Sảnh):** `realtimeMultiplayer.js` lắng nghe `postgres_changes` bảng `dungeon_instances` + đối chiếu lịch định kỳ; khi có Bí Cảnh mới chưa báo sẽ đẩy đúng 1 dòng `🔥 [Mới Mở]` và bật chấm đỏ `#chatSysDot` trên tab `Hệ Thống` (`game.html`, `js/systems/chatUI.js`); bấm vào bất kỳ dòng Bí Cảnh nào mở thẳng Sảnh 100 Bí Cảnh tập trung vào đúng Bí Cảnh đó (`js/systems/dungeonUI.js`).
- **Kiểm chứng:** `143/143` file `node --check` 0 lỗi, `24/24` Node tests PASS (gồm `tests/system_chat_dungeon_notices.test.mjs`), Chrome thật 2 người chơi (`tests/browser_system_chat_dungeon_2players.test.mjs`) PASS trên cả Local & Live Cloudflare Pages (`0` spam 20s, cô lập 100% khi out/vào lại, WCAG AAA PC/Mobile `0` lỗi). Chi tiết tại [SYSTEM_CHAT_DUNGEON_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/SYSTEM_CHAT_DUNGEON_REPORT.md).

### Đợt v2.2.3 (25/12/2026) — Đại Tu Toàn Diện Giao Diện Popup Mobile (Chống Đè, Chống Tràn & Chống Cuộn)
- **Hệ khung Mobile riêng (`css/mobile-popups.css`, `js/core/uiManager.js`, `game.html`):** Nhận diện tự động Mobile & vỏ APK Android (`isMobilePopupViewport()` / `html.is-mobile`), khung `96vw × 94dvh` tôn trọng Safe Area, thanh đỉnh 1 hàng `38px`, ẩn toàn bộ mô tả dài dòng, nút `"Đóng (ESC)"` & phím tắt PC trên điện thoại, cấm cuộn vỏ ngoài & cuộn lồng cuộn, giữ nguyên 100% giao diện Desktop PC (`1280×720`).
- **Đại tu 15 popup chính trên Mobile (`shopBag.js`, `profileUI.js`, `skillLoadout.js`, `dungeonUI.js`, `worldMap.js`, `sectSystem.js`, `openWorldSect.js`, `settingsUI.js`, `mounts.js`, `cultivation.js`, `chatUI.js`, `tradeUI.js`, `story.js`, `game.js`):** Bố cục Master-Detail 2 cột ngang + phân trang đạt **0 scroll** trên Đăng Nhập/Đăng Ký, Túi Đồ (`5×4`), Kho Đồ, Thuộc Tính (`+1/+10/Max` + lưới 12 ô trang bị tự tháo in-place), Võ Học & 300 Công Pháp, Thú Cưỡi, Bản Đồ Lớn (`100%` Canvas + ngăn kéo trượt `📍 Danh Sách`), Sảnh 100 Bí Cảnh, Sơn Môn Đệ Tử (4 điều kiện Phong Thân Truyền siêu gọn + lưới 4 nút 1 hàng), Hồn Hoàn & Cài Đặt (`2×3` ẩn bảng phím tắt PC).
- **Kiểm chứng:** `144/144` file `node --check` 0 lỗi, `24/24` Node unit tests PASS, Chrome thật (`tests/mobile_popups_audit.test.mjs`) **48/48 PASS** trên `667×375`, `800×360`, `844×390` + Desktop PC `1280×720` (trên cả Local & Live Cloudflare Pages). Chi tiết tại [MOBILE_POPUPS_OVERHAUL_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/MOBILE_POPUPS_OVERHAUL_REPORT.md).

### Đợt v2.3.0 (25/12/2026) — Sơn Môn Lộ Thiên Sống Động: 300 Mẫu Đệ Tử Độc Bản, 9 Khu Công Năng, 9 Chức Vụ & Phòng Thủ Bản Môn
- **Supabase Migration 011 (`database/migration_011_living_sect_facilities_roles.sql` — đã áp dụng trực tiếp lên DB Live, `14/14` bảng bật RLS):** Mở rộng `public.open_world_sects` (`founder_class_id`, `facilities`, `npc_disciples`, `sect_warehouse`, `last_harvest_at`, `last_attacked_at`) và nâng cấp/thêm 4 RPC `SECURITY DEFINER` (`rpc_sect_claim_land`, `rpc_sect_recruit_or_promote_disciple`, `rpc_sect_upgrade_and_harvest_facility`, `rpc_sect_damage_gate`) tính sản lượng thu hoạch bằng đồng hồ Server + bonus `+50%` Đúng Sở Trường.
- **Kho 300 Mẫu NPC Đệ Tử Độc Bản & Renderer Đa Lớp (`js/data/sectDisciples300.js`, `js/render/discipleSpriteRenderer.js`):** Đủ đúng **300** mẫu (`disciple_tpl_001`..`disciple_tpl_300`, `0` trùng ID/tên/`visualSignature`, phủ 9 sở trường), Offscreen Canvas cache 60 FPS có hiệu ứng đi lại/lao động, huy hiệu 9 chức vụ Trưởng Lão/Giáo Tập và lời thoại sinh hoạt Ngày/Đêm.
- **9 Khu Công Năng & 8 Sprite Mới (`assets/sprites/sect_*.png`, `js/core/assetLoader.js`, `js/systems/openWorldSect.js`):** Vườn Linh Dược, Lò Đan, Lò Rèn, Ao Câu, Chăn Nuôi Linh Thú, Khu Luyện Tập, Tàng Kinh Các, Chấp Pháp Đường, Tháp Hộ Sơn & Mật Thất Nòng Cốt; `[E]` tương tác trực tiếp trong khuôn viên 4 tầng + popup Quản Lý 4 tab chuẩn Mobile Master-Detail 0-overflow.
- **Hộ Sơn Trận 100%, Phản Công Đúng Class Gốc & Ẩn Náu Nòng Cốt (`js/systems/sectLivingAI.js`, `js/systems/combat.js`, `js/core/game.js`, `js/services/realtimeMultiplayer.js`):** Chặn 100% đạn/AoE/PK tầm xa từ ngoài tường; đánh Cổng Chính kích hoạt tổng động viên dùng kỹ năng bản môn của `founder_class_id` (`0` `NaN`, dây neo `650px`, `0` EXP/Vàng/Loot, rút quân sau `25s`); Đệ Tử Nòng Cốt tự ẩn náu Mật Thất miễn sát thương (Tông Chủ tùy chọn bật/tắt Lệnh Tử Chiến).
- **Kiểm chứng:** `149/149` file `node --check` (`0` lỗi), `24/24` Node unit tests PASS (gồm `tests/living_sect_300_defense.test.mjs`), Chrome thật `tests/browser_living_sect_300.test.mjs` PASS trên PC `1280×720` & Mobile `800×360`/`844×390` (`0` console/page/HTTP errors). Chi tiết tại [LIVING_SECT_300_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/LIVING_SECT_300_REPORT.md).

### Đợt v2.3.1 (25/12/2026) — Sửa Dứt Điểm Thanh Bí Cảnh Mobile (0px Chồng Lấn) & Chống Báo Mất Mạng Giả Trên Di Động
- **Thanh Thông Tin Tầng Bí Cảnh Mobile vùng an toàn tuyệt đối (`game.html`, `css/style.css`, `js/render/hud.js`, `js/systems/dungeonEngine.js`, `js/render/renderer.js`):** Chuyển từ Canvas hardcode (`bx = 290` bị `drawHUD` vẽ đè) sang khung DOM `#dungeonHudBar` đo trực tiếp vùng an toàn giữa HUD Nhân Vật (trái) và Cụm `< ⚙️` + Minimap (phải) qua `getMobileHudSafeZone()` + CSS variables `--mob-hud-left-w` / `--mob-hud-right-w`, rút gọn 2 dòng chuẩn Mobile (`T1/20 · Tên (B5) · ❤️3/3 · 00:02` / `Quái · Boss`), đạt `0px` chồng lấn trên cả `667×375`, `800×360`, `844×390` và giữ nguyên bản đầy đủ trên PC `1280×720` (tương phản WCAG AAA `7.18:1` & `15.56:1`).
- **Bộ Giám Sát Mạng Di Động Bền Bỉ (`js/core/smartSaveManager.js`, `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/core/game.js`, `sw.js`):** Tăng timeout `14s`/`12s`, heartbeat đơn luồng `9s` tự bỏ qua nếu bất kỳ RPC nào vừa thành công `< 8s`, tự thử lại ngầm 3 bước (`2s → 4s → 6s`) kèm nhãn nhỏ không chặn `#netStabilizePill` (`🟡 Đang ổn định kết nối...`), vùng đệm `6s` + live probe bỏ qua sự kiện `offline` thoáng qua trên Android WebView/4G, tách riêng HTTP `401` (`Phiên đăng nhập đã hết hạn`), giữ nguyên đá trùng thiết bị tức thì `< 1s`, và ép `sw.js` bypass `100%` `*.supabase.co`.
- **Kiểm chứng:** `151/151` file `node --check` (`0` lỗi), `25/25` Node unit tests PASS (gồm `tests/mobile_hud_and_network_resilience.test.mjs`), Chrome thật `tests/browser_mobile_dungeon_bar_and_network.test.mjs` PASS trên cả Local & Live Cloudflare Pages (`0px` chồng lấn trên 3 cỡ điện thoại + PC, `0` báo mất mạng giả, `0` console/page/HTTP errors). Chi tiết tại [MOBILE_HUD_NETWORK_FIX_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/MOBILE_HUD_NETWORK_FIX_REPORT.md).

### Đợt v2.4.0 (25/12/2026) — Đại Tu Địa Hình Chân Thật: Sơn Môn Nền Bê Tông Nâng Tầng 2.5D, 9 Địa Danh Nano Banana, Thác/Sông Chảy Liên Tục & Đường 4-Pass Sạch Cụt
- **Sơn Môn 4 Tầng Nền Bê Tông/Đá Nâng Tầng 2.5D (`js/systems/openWorldSect.js`, `js/render/renderer.js`, `js/render/discipleSpriteRenderer.js`, `js/systems/sectLivingAI.js`):** 5 cao độ (`elevation 0..4`: `+56px/+64px/+72px/+88px`), tường chắn đứng bê tông/đá xếp khối có trụ chống & rêu chân tường, gờ mép hắt sáng, bóng đổ sâu xuống tầng dưới, lan can đá liên tục, cầu thang đá khớp khít 100% chiều cao, khóa cứng đi bộ xuyên vách (chỉ lên qua cầu thang hoặc Khinh Công/Thú Bay) & nội suy leo thang `zElevation`.
- **9 Địa Danh Núi Sông Thực Tế Từ Nano Banana (`assets/sprites/landmark_*.png`, `js/core/assetLoader.js`, `js/world/mountainAndWaterSystem.js`):** `landmark_bangioc_cliff`, `landmark_halong_karst_1`, `landmark_halong_karst_2`, `landmark_trangan_arch`, `landmark_fansipan_ridge`, `landmark_huangshan_peak`, `landmark_zhangjiajie_pillars`, `landmark_guilin_bank`, `landmark_jiuzhaigou_terrace` (`512×512` RGBA, `4/4` góc trong suốt, bố trí theo địa lý 10 lục địa).
- **Hoạt Ảnh Thác Nước & Dòng Chảy Sông Liên Tục (`js/render/waterAnimationSystem.js`):** Texture thác lặp dọc khít mép cuộn 2 lớp lệch pha (`1.0×` & `1.45×`) kèm bọt chân thác, sương mờ, sóng tròn lan & dòng chảy sông cong trượt mượt theo đường cong lòng sông (Viewport Culling 60 FPS).
- **Dọn Sạch 100% Đường Dư Thừa & Vẽ Gộp Đường 4-Pass (`js/world/roadAndBridgeSystem.js`, `js/render/renderer.js`, `js/config/worldData.js`):** Xóa sạch đường cụt vô nghĩa (còn `53` tuyến POI-to-POI, `0` nhánh cụt) và hợp nhất vẽ 4-Pass toàn mạng (`source-atop`) giúp mọi ngã ba/ngã tư trơn tru thành 1 thể thống nhất.
- **Kiểm chứng:** `154/154` file `node --check` (`0` lỗi), `26/26` Node unit tests PASS (gồm `tests/terraced_sect_water_roads.test.mjs`), Chrome thật `tests/browser_terraced_water_roads_visual.test.mjs` PASS 4 khung cảnh PC & Mobile (`0` 404, `0` console/page errors, xác nhận khung hình nước chảy sống động cách nhau `0.8s`). Chi tiết tại [REALISTIC_TERRACE_WATER_ROADS_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/REALISTIC_TERRACE_WATER_ROADS_REPORT.md).

### Đợt v2.5.0 (25/12/2026) — Nhân Vật Kiếm Hiệp 2.5D Tỷ Lệ Thật 8 Hướng & Giao Diện Bối Bao Paper-Doll 5 Cột
- **Tài Nguyên 1:6.8–1:7 & Di Chuyển 8 Hướng Mượt (`assets/sprites/hero_showcase_*.png`, `hero_8dir_*.png`, `js/systems/locomotion8Dir.js`, `js/render/hero8DirRenderer.js`, `js/core/game.js`, `js/systems/khinhCong.js`, `js/render/renderer.js`, `js/services/realtimeMultiplayer.js`):** 5 chân dung toàn thân 1:7 (`hero_showcase_kiem` tạo trực tiếp từ Nano Banana, 4 phái còn lại chuyển tông sạch từ bản gốc 1:7 do hạn mức giờ Nano Banana) + 5 sprite-sheet 5 góc × 16 cột đối xứng đủ 8 hướng; máy trạng thái 8 hướng có độ trễ góc `±7.5°` & quay trung gian `75ms`, `animPhase` đồng bộ vận tốc thực (`0` trượt băng), Camera Look-Ahead, Click-to-Move, lội nước nông ven biển/hồ (`-10%` tốc độ + vòng sóng nước object pool, vẫn chặn Biển Sâu) và đồng bộ `dir8`/`animState`/`isMounted` Realtime.
- **Giao Diện Bối Bao · Nhân Vật Trực Quan (`js/systems/inventoryUI.js`, `css/inventory-visual.css`, `js/systems/shopBag.js`, `game.html`):** Thanh đầu 1 hàng hiển thị tài nguyên sống + nút `✕` lớn; Paper-Doll 6+6 ô trang bị khung hào quang + chân dung toàn thân trên trận đồ + huy hiệu `LỰC CHIẾN` tự cập nhật; lưới icon 5 cột kèm lọc 4 tab, `⇅ Sắp Xếp`, `🔥 Luyện Kim` bảo vệ 100% đồ Sử Thi/Thần/Khóa/Cường hóa; thanh tab dọc phải 5 mục (`Bối Bao | Kho | Nhân Vật | Võ Học | Cài Đặt`); thẻ Popover so sánh chỉ số xanh/đỏ đặt ở nửa đối diện ô vừa bấm; phân trang 5×3 đạt **0-scroll** trên Mobile ngang.
- **Kiểm chứng:** `node --check` 100% file JS/MJS (`0` lỗi), `28/28` Node unit tests PASS (gồm `tests/jx_8dir_and_visual_inventory.test.mjs`), Chrome thật `tests/browser_jx_8dir_and_inventory.test.mjs` PASS (PC `1280×720` + 3 cỡ Mobile `667×375`, `800×360`, `844×390`, `0` lỗi, `0` 404) & `tests/mobile_popups_audit.test.mjs` **48/48 PASS**. Chi tiết tại [JX_8DIR_VISUAL_INVENTORY_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/JX_8DIR_VISUAL_INVENTORY_REPORT.md).

### Đợt v2.6.0 (25/12/2026) — Khôi Phục Nhân Vật Gốc Bước Đi Thật, Sửa Triệt Để Joystick Mobile Đa Chạm & Thống Nhất 7 Popup Cá Nhân (`PersonalHubShell`)
- **Khôi phục nhân vật gốc & bước đi toàn thân nhiều khung (`assets/sprites/walk_outfit_male/female_tier1..6.png`, `js/core/assetLoader.js`, `js/render/hero8DirRenderer.js`, `js/render/renderer.js`):** Xóa sạch 100% hình người que và thủ thuật cắt chân ảnh tĩnh (`splitRatio = 0.74`); bổ sung đủ 12 sprite-sheet bước đi thật 4 khung cho mọi bậc y phục Nam/Nữ (`640×160` RGBA `4/4` góc trong suốt) dựng trên thiết kế pixel-art gốc đồng bộ với NPC & Avatar HUD, đồng bộ `animPhase` theo vận tốc thực và giữ nguyên vũ khí cầm tay + dáng ngồi thú cưỡi gốc.
- **Sửa dứt điểm liệt Joystick Mobile (`game.html`, `css/mobile-ui.css`, `js/core/input.js`, `js/core/game.js`, `js/render/hud.js`):** Khắc phục nguyên nhân `onCanvasTap` (`Click-to-Move`) cướp `pointerdown` trước Joystick; bổ sung vùng cảm ứng đa chạm `#mobileJoystickZone` (`148×148px`, `z-index: 28`, `touch-action: none`, `PointerEvent` + `TouchEvent` fallback) ưu tiên tuyệt đối trên Click-to-Move và chạy đa chạm song song với nút Đánh/Chiêu.
- **Hệ khung `PersonalHubShell` 7 Tab thống nhất (`js/core/personalHubShell.js`, `css/personal-hub-unified.css`, `inventoryUI.js`, `profileUI.js`, `skillLoadout.js`, `mounts.js`, `cultivation.js`, `settingsUI.js`):** Gom toàn bộ 7 mục cá nhân (`Bối Bao`, `Kho`, `Nhân Vật`, `Võ Học`, `Thú Cưỡi`, `Đột Phá`, `Cài Đặt`) vào cùng 1 vỏ khung Vàng Kem – Gỗ Hoàng Gia có chung 1 Thanh Đỉnh tiền tệ và 1 Cột Tab Dọc 7 mục bên phải.
- **Kiểm chứng:** `node --check` 100% file JS/MJS (`0` lỗi), `tests/hero_walk_joystick_unified_ui.test.mjs` PASS (kéo Joystick Đông `144px` + đa chạm Đánh, Đông Nam `139px`, Tây Bắc `136px`, duyệt 7/7 tab trên PC & 3 cỡ Mobile), `tests/mobile_popups_audit.test.mjs` **48/48 PASS** + PC PASS, toàn bộ bộ unit test regression PASS 100% (`0` lỗi Console/404). Chi tiết tại [HERO_JOYSTICK_UNIFIED_UI_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/HERO_JOYSTICK_UNIFIED_UI_REPORT.md).

### Đợt v2.7.0 (25/12/2026) — Đồng Bộ Hiển Thị Multiplayer 100%, Khớp Tay Cầm Vũ Khí 23 Phái, Hồn Hoàn 2.5D, Hào Quang Bản Năng Vô Cực & Cài Đặt Ẩn Thực Lực
- **Đồng bộ Hiển Thị Multiplayer 100% (`js/render/unifiedCharacterRenderer.js`, `js/services/realtimeMultiplayer.js`, `js/systems/combat.js`, `js/services/supabaseCloud.js`, `js/render/renderer.js`):** Dùng chung 1 pipeline `drawCharacterUnified` cho cả nhân vật mình & người chơi xung quanh; đồng bộ tức thì trang phục/vũ khí/thú cưỡi/Hồn Hoàn/Hào Quang/`visibilityPrefs` (`player_appearance_update`), hiệu ứng chiến đấu & chiêu thức (`skill_vfx_broadcast`), Đệ Tử Thân Truyền/Con Cái đi theo (`getVisibleRemoteCompanions`) và mở khóa tải ngay toàn bộ `public.open_world_sects` 4 tầng + NPC đệ tử cho mọi người chơi.
- **Khớp Tay Cầm Vũ Khí Toàn Bộ 23/23 Phái (`js/render/weaponGripSystem.js`):** `WEAPON_GRIP_REGISTRY` phủ `23 Class × 7 Loại Vũ Khí × 8 Hướng × 3 Trạng Thái` (`3.864` tổ hợp, `0 NaN`), gắn `hiltPivot` khít `handSocket` kèm lớp nắm tay & cổ tay áo **Hand-Over-Hilt** đè lên chuôi (`0` vũ khí bay lơ lửng) và chuẩn Z-Order hướng Bắc sau lưng.
- **Hồn Hoàn 2.5D Hai Lớp & Hào Quang Bản Năng Vô Cực (`js/render/cultivationAuraSystem.js`):** Xóa sạch vòng tròn nét đứt vàng + dấu `+` cũ; căn tâm Hồn Hoàn (`offsetX = 0`, `ry = 0.34*rx`) tách cung sau (`π→2π`) & cung trước (`0→π`); Hào Quang tia năng lượng & sóng linh khí bốc lên kiểu Bản Năng Vô Cực phân hóa 7 bậc cảnh giới × 9 tầng.
- **Cài Đặt Ẩn Thực Lực Lưu Cloud (`js/systems/settingsUI.js`, `js/core/saveSystem.js`, `js/core/game.js`, `js/core/personalHubShell.js`):** 1 nút tổng + 4 công tắc độc lập (`Tu Vi`, `Hồn Hoàn`, `Hào Quang`, `Level`, `0 scroll` trên Mobile) lưu `playerRuntimeState` & đồng bộ thật sang góc nhìn người chơi khác.
- **Kiểm chứng:** `node --check` 100% file JS/MJS (`0` lỗi), `29/29` Node unit tests PASS (gồm `tests/multiplayer_sync_grip_aura.test.mjs`), Chrome thật 2 phiên độc lập Nick A ↔ Nick B (`tests/browser_multiplayer_2ctx_grip_aura.test.mjs`, soi trực tiếp 4 Class + đồng bộ 2 máy + Cài Đặt Mobile) & `tests/mobile_popups_audit.test.mjs` **48/48 PASS**. Chi tiết tại [MULTIPLAYER_SYNC_GRIP_AURA_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/MULTIPLAYER_SYNC_GRIP_AURA_REPORT.md).

### v2.8.0 (25/12/2026) — Sơn Môn Lộ Thiên 24/24 Khi Tông Chủ Offline, Chế Độ Đóng/Mở Cửa Tầng 1, Khóa Cứng Cửa Tầng Môn Chủ (Tầng 4) & Vòng Tròn Cờ Trấn Phái Authoritative
- **Cơ Sở Dữ Liệu Supabase 24/24 (`database/migration_012_persistent_sect_gates_and_flag_circle.sql`, `js/services/supabaseCloud.js`):** Mở rộng `public.open_world_sects` với `gate_policy`, `inner_gate_hp`/`inner_gate_max_hp` (`15.000 HP`), `flag_circle_radius` (`130px`), `flag_capture_progress`, `flag_alive`, `defense_logs` và 6 RPC `SECURITY DEFINER` (`FOR UPDATE`, 100% RLS).
- **Sơn Môn Tồn Tại Vĩnh Viễn 24/24 & Tự Động Phòng Thủ Offline (`js/systems/openWorldSect.js`, `js/systems/sectLivingAI.js`, `js/core/game.js`):** Sơn Môn và NPC đệ tử không biến mất khi Tông Chủ offline; NPC đệ tử tự động lao ra phản công bằng kỹ năng `founder_class_id` (0 `NaN`) khi bị đánh cổng/xâm nhập Vòng Tròn Cờ và gửi Chiến Báo vào tab **Hệ Thống** lúc Tông Chủ online lại.
- **2 Cổng Tách Bạch, Vòng Tròn Cờ & UI Thủ Thành (`js/systems/openWorldSect.js`, `js/systems/combat.js`, `js/services/realtimeMultiplayer.js`):** Cổng Chính hỗ trợ `Mở Cửa` (khách thăm Tầng 1–3) vs `Đóng Cửa` (chặn người lạ đi/bay vào & ra cho tới khi `gate_hp = 0`, vỡ cổng không mất Cờ); Cửa Tầng 4 luôn khóa cứng mọi người trừ Tông Chủ (chặn đi bộ, Khinh Công, Thú Bay, bắn tầm xa) tới khi `inner_gate_hp = 0`; Vòng Tròn Cờ chỉ tăng tiến độ khi có người lạ đứng bên trong sau khi phá Cửa Tầng 4 và tự hồi về `0%` khi rời vòng; tab **Thủ Thành** hiển thị nút Đóng/Mở Cửa, 2 thanh máu Cổng Chính & Cửa Tầng 4 kèm nút Sửa, trạng thái Cờ & Chiến Báo sạch `0` overflow trên PC & Mobile (`800×360`, `844×390`).

### v2.8.1 (25/12/2026) — Tinh Chỉnh Hào Quang Nhân Vật: Xóa Vầng Elip Vàng & Khối Đặc, Chỉ Giữ Tia Sáng Mảnh + Hạt Tinh Quang
- **Hào Quang Thanh Thoát (`js/render/cultivationAuraSystem.js`, `js/systems/inventoryUI.js`, `tests/multiplayer_sync_grip_aura.test.mjs`):** Gỡ bỏ 100% lớp `radialGradient` bầu dục vàng và khối ngọn lửa đa giác đặc sau lưng; chỉ giữ các tia sáng mảnh (`1.0px–2.2px`) kéo đuôi gradient mờ dần bốc thẳng lên cùng hạt linh quang (`1.5px–3.0px`) phân hóa 7 bậc cảnh giới (từ Luyện Khí trắng ngà tới Độ Kiếp/Tiên Thần vàng kim xen ngân quang) & Tầng 1–9, đồng bộ cho cả nhân vật chính, Multiplayer, NPC/Boss cảnh giới cao, bệ đứng Bối Bao và công tắc Cài Đặt.

### v2.9.0 (25/12/2026) — Che Thông Tin `******` Tuyệt Đối & Nối Thật 100% 7 Chức Năng Popup Tương Tác Người Chơi
- **Cơ Sở Dữ Liệu Supabase Live (`database/migration_013_friends_and_atomic_trade.sql`, `public.private_messages`, `js/services/supabaseCloud.js`):** Triển khai bảng `public.friendships`, `public.trade_sessions`, `public.trade_logs` và `public.private_messages` (100% RLS deny-all + 14 RPC `SECURITY DEFINER` gồm `rpc_friend_*`, `rpc_trade_*` với khóa hàng `ORDER BY user_id ASC FOR UPDATE` chống deadlock/dupe và `rpc_private_chat_*`).
- **Che Thông Tin `******` & Thu Gọn Khung Popup (`js/systems/playerInteractionSystem.js`, `js/systems/playerInteractionUI.js`, `css/ui-pages.css`, `css/mobile-popups.css`):** Tự động che `Lv.******`, Cảnh Giới `******`, `ĐH: ******`, `HP: ****** / ******` (thanh máu trung tính) & Hệ phái `******` khi đối phương bật Ẩn trong Cài Đặt (cập nhật tức thì khi bật/tắt); thu gọn popup `ui-page-compact` vừa khít (`428×418` PC, `418×313` Mobile `800×360`, `0` scroll, ẩn footer ESC trên Mobile).
- **Nối Thật 100% Cả 7 Nút Chức Năng (`js/systems/playerInteractionSystem.js`, `js/systems/directTradeUI.js`, `js/services/realtimeMultiplayer.js`, `js/render/renderer.js`, `js/core/game.js`):** Sửa lỗi `onBind` → `onMount`; nối thật Tỉ Thí 1v1 (đếm ngược 3-2-1, vòng ranh giới, dừng an toàn ở `1 HP`), Bật/Tắt PK Đỏ (cấm vùng an toàn, hồi chiêu 10s), Tổ Đội tối đa 5 người (Party HUD `#partyHudBox`, miễn sát thương đồng đội, chia EXP), Giao Dịch 1-1 2 chữ ký Khóa/Xác Nhận chống tráo đồ (tự mở khóa cả 2 bên khi đổi đồ/tiền, trao đổi nguyên tử `0` dupe), Kết Bạn (`friendships`), Vẫy Chào (hồi chiêu 3s + bóng thoại + `👋`) và Nhắn Mật 1-1 (`private_messages` + Realtime). Chi tiết tại [PLAYER_INTERACTION_PRIVACY_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/PLAYER_INTERACTION_PRIVACY_REPORT.md).

### v2.9.1 (25/12/2026) — Triệt Tiêu 100% Lỗi Dồn Hoạt Ảnh & Giật Lag Khi Quay Lại Tab Treo Nền
- **Quản Lý Vòng Lặp & Trần Cứng VFX (`js/core/tabLifecycleManager.js`, `js/core/game.js`, `js/render/vfx.js`, `js/core/input.js`):** Khóa trần `dt <= 0.05s`, bỏ qua chạy bù khi `rawDt > 0.5s` (diệt Spiral of Death), bọc màng bảo vệ `isTabHidden()` cho `G.FX` & `G.B` và áp dụng Trần Cứng Ring-Buffer (`particles <= 250`, `floatingTexts <= 60`, `skillVfx <= 40`, `projectiles <= 80`, `waterRipples <= 40`, `auraSparks <= 50`, `speechBubbles <= 20`).
- **Latest-State Overwrite & Dọn Sạch Tức Thì (`js/services/realtimeMultiplayer.js`, `js/systems/locomotion8Dir.js`, `js/systems/biomeWeather.js`, `js/systems/sectLivingAI.js`, `js/render/cultivationAuraSystem.js`):** Drop gói hiệu ứng cũ (`skill_vfx_broadcast`, `emote`, `hit_spark`, `ripple`) và ghi đè thẳng tọa độ mới nhất (`x = tx, y = ty`) cho `remotePlayers` & `companions` khi tab ẩn; `onTabResumeCleanSync()` xả sạch FX tồn đọng, snap camera/người chơi, xóa phím kẹt & đồng bộ pha hoạt ảnh tuần hoàn theo modulo giờ thực trong `< 5ms` (giữ nguyên 100% Web Worker Heartbeat, `SESSION_REPLACED`, SmartSave Cloud, Chat và sát thương thật). Chi tiết tại [BACKGROUND_TAB_LAG_FIX_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/BACKGROUND_TAB_LAG_FIX_REPORT.md).

### v2.9.2 (25/12/2026) — Triệt Tiêu 100% Nháy Chớp Trên Toàn Bộ Popup & Chuyển Tab (PC + Mobile)
- **CSS Chống Nháy Tuyệt Đối (`css/ui-pages.css`, `css/inventory-visual.css`, `css/style.css`):** Xóa bỏ 100% `@keyframes uiPageIn`, `jxEquipFlash`, `equipFlash`, `jxArrayPulse`, gỡ `transition` lên vỏ modal/tab/nút bấm, tắt `backdrop-filter: blur` trên lớp nền tối (thay bằng scrim tĩnh chống chớp đen GPU Android WebView), cố định màu nền tĩnh `#FFFBE2`/`#F4E1A2` và bật `-webkit-tap-highlight-color: transparent` cho toàn bộ nút/tab/ô đồ popup.
- **Persistent Shell & Hoán Đổi DOM Nguyên Tử (`js/core/uiManager.js`, `js/core/personalHubShell.js`, `js/systems/inventoryUI.js`, `js/systems/shopBag.js`, `js/systems/chatUI.js`):** Giữ nguyên cùng 1 DOM node `.ui-page`, `.ui-nav-tabs`, `PersonalHubShell` (`.jx-hub-root` / `.jx-hub-header` / `.jx-hub-vrail`) và ảnh chân dung `.jx-hero-portrait` đã decode khi chuyển tab/popup; hoán đổi phần nội dung đồng bộ bằng `replaceChildrenAtomic()` và xóa sạch khe hở `closeAllPages()` trước khi mở popup kế tiếp. Chi tiết tại [ZERO_POPUP_FLASH_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/ZERO_POPUP_FLASH_REPORT.md).

### v2.9.3 (25/12/2026) — Hợp Nhất 100% Cửa Sổ Sơn Môn Thống Nhất & Khóa Cứng Chống Cắm Cờ Đè Đất + Giải Phóng Đất Vô Chủ Tức Thì
- **Duy Nhất 1 Cửa Sổ Sơn Môn Thống Nhất (`js/systems/openWorldSect.js`, `js/systems/sectSystem.js`):** Hợp nhất hoàn toàn giao diện mở từ thanh chức năng HUD (`openSectModal`) và tương tác `[E]` Đại Điện Chính về chung 1 cửa sổ `openUnifiedSectUI` (`id='sect_unified'`, 4 tab: `Tổng Quan`, `Đệ Tử & Chức Vụ` phân trang Mobile 0-scroll, `Khu Công Năng`, `Thủ Thành & Cửa`), hỗ trợ Khách xem chỉ-đọc và hướng dẫn Cắm Cờ trực tiếp kèm kiểm tra đất AABB khi chưa có Sơn Môn.
- **Khóa Cứng Chống Đè Đất & Giải Phóng Đất Vô Chủ Tức Thì (`database/migration_014_sect_non_overlap_and_land_release.sql`, `js/services/supabaseCloud.js`, `js/systems/openWorldSect.js`):** Áp dụng Migration 014 (0 `DROP`/`DELETE`/`TRUNCATE`, 100% RLS) trực tiếp lên Supabase Live: bổ sung AABB `footprint_min/max`, đệm an toàn `120px`, khóa đồng thời `pg_advisory_xact_lock` trong `rpc_sect_claim_land` (`LAND_ALREADY_OCCUPIED`), thêm `rpc_sect_disband` và cập nhật `rpc_sect_flag_circle_tick` giải phóng mềm ngay lập tức (`land_status = 'disbanded'/'conquered'`, nhả khóa `UNIQUE(leader_user_id)`, xóa ngay trên Realtime mọi client) để người chơi khác dựng Sơn Môn mới ngay tại đúng vị trí đó. Chi tiết tại [UNIFIED_SECT_LAND_CLAIM_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/UNIFIED_SECT_LAND_CLAIM_REPORT.md).

### v2.9.4 (25/12/2026) — Đại Tu Tỉ Lệ & Định Vị UI End-to-End Trên 7 Kích Thước Thiết Bị (Strict Layout-Only, 0 Thay Đổi Logic)
- **Hệ Thống Biến Tỉ Lệ Thống Nhất (`css/ui-scale-tokens.css`, `game.html`):** Khai báo duy nhất 1 nguồn biến Safe-Area (`--safe-top/right/bottom/left`), cỡ chữ (`--ui-font-xs..title`), kích thước cụm HUD (`--mm-size`, `--joy-zone-size`, `--atk-size`, `--sk-size`, `--sub-size`) và khung Popup/PersonalHubShell (`--popup-w/h`, `--hub-w/h`, `--hub-rail-w`, `--compact-w`) cho 4 tầng thiết bị (`667×375`/`800×360`, `844×390`/`915×412`, `1024×768`, `1280×720`/`1920×1080`), tương thích tuyệt đối `--ui-scale` (`85%–115%`).
- **Căn Chỉnh Toàn Luồng Entry Flow, 6 Vùng HUD & 17 Popup (`css/*.css`, `js/render/hud.js`, `js/systems/dungeonEngine.js`):** Sửa lỗi tràn ô input Đăng Nhập trên `1920×1080`, khóa hành lang `#dungeonHudBar` không đè HUD trên Tablet `1024×768` & Mobile, neo `#partyHudBox` + `Top Cống Hiến` gọn dưới Minimap tránh đè cụm kỹ năng `#R`, giữ nút `#R` tròn đều 1:1 cách `#worldChat` & Joystick an toàn, bảo toàn 100% Zero-Flash, Joystick đa chạm và 0% thay đổi logic nghiệp vụ/database. Chi tiết tại [E2E_UI_PROPORTIONS_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/E2E_UI_PROPORTIONS_REPORT.md).

### v2.9.5 (25/12/2026) — Chọn Nhân Vật Cân Giữa, Tạo Nhân Vật 3 Cột Thoáng, Đồng Nhất Khinh Công/Thiền, Chuột PC Chỉ Đánh/Nhắm Chiêu, UI Sạch Thuật Ngữ Server & Đổi Mật Khẩu Thật
- **Chọn Nhân Vật & Tạo Nhân Vật 3 Cột (`js/core/game.js`, `css/style.css`, `css/mobile-popups.css`):** Sửa gốc container `#menu` rộng `560px` đẩy lệch phải, đưa `.char-slots-shell` về cân đối `<= 2px` trên PC & Mobile, gỡ nút trùng `Tạo Nhân Vật Mới` + câu mô tả thừa + icon lỗi; đại tu màn hình Tạo Nhân Vật sang 3 cột rộng thoáng trong đúng 1 khung màn hình (23 phái hiển thị 4–5 hàng rõ nét, sân khấu nhân vật + 4 chỉ số + `Bắt Đầu Hành Tẩu`, bộ 6 kỹ năng Chủ Động + tab Bị Động sạch thông số `px`/`Hệ số ×`).
- **Đồng Nhất Nhân Vật Khinh Công/Thiền & Chuột PC Tấn Công Thuần (`js/render/unifiedCharacterRenderer.js`, `js/render/renderer.js`, `js/render/hero8DirRenderer.js`, `js/services/realtimeMultiplayer.js`, `js/systems/locomotion8Dir.js`, `js/systems/combat.js`):** Bỏ hoàn toàn nhánh đổi sang `khinh_cong_male/female`, giữ 100% tạo hình/trang phục/vũ khí hiện tại kèm hiệu ứng mây gió Khinh Công & tọa bồ đoàn Thiền đồng bộ Multiplayer; tắt tuyệt đối Click-to-Move trên PC (click trái Đánh Thường, phím `1–6`/`Q` định vị theo chuột, di chuyển 100% bằng WASD 8 hướng; giữ nguyên Joystick Mobile).
- **Tổng Vệ Sinh Thuật Ngữ Server & Đổi Mật Khẩu Thật (`database/migration_015_change_password_rpc.sql`, `js/services/supabaseCloud.js`, `js/services/authService.js`, `js/systems/settingsUI.js`, `js/systems/openWorldSect.js`, `game.html`):** Gỡ sạch toàn bộ chữ kỹ thuật phía Server khỏi giao diện & Cài Đặt; chạy trực tiếp Migration 015 (`rpc_change_password`, 0 `DROP`/`DELETE`/`TRUNCATE`) lên DB thật và tích hợp form Đổi Mật Khẩu 3 ô (ẩn/hiện + chống bấm đúp + báo lỗi tức thì) ngay trong Cài Đặt PC & Mobile. Chi tiết tại [UI_CLEAN_CONSISTENT_HERO_PWD_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/UI_CLEAN_CONSISTENT_HERO_PWD_REPORT.md).

### v2.10.0 (26/12/2026) — Đại Tu Toàn Diện 23 Môn Phái Độc Bản (Chỉ Số Thực, Phá Khuôn 6 Chiêu, 13 Cơ Chế Chiến Đấu & 184 Icon Kỹ Năng Riêng)
- **Phân Hóa Chỉ Số, Vai Trò & Tăng Trưởng 23/23 Môn Phái (`js/config/factions.js`, `js/entities/player.js`, `js/core/game.js`):** Xóa triệt để công thức nhân bản `98/84/78/82` trong `getFactionStatBars`; cấp `roleTag`, `baseStats`, `statGrowth` và `statRatings` độc bản cho đủ 23 phái (0 cặp trùng, biên độ 4 thanh `DMG: 48..98`, `SURV: 40..98`, `CC: 50..97`, `MOB: 35..98`), nối trực tiếp vào `createPlayer`, `recalcStats`, `playerAtk`, `playerSkillAtk`, `playerMoveSpeed`, `getDetailedStats` và `G.hurtPlayer`.
- **Phá Khuôn 6 Ô Kỹ Năng & 13 Cơ Chế Chiến Đấu Thật (`js/systems/combat.js`, `js/core/game.js`, `js/render/vfx.js`, `js/render/renderer.js`):** Áp luật cứng chỉ **7/23 phái** có chiêu Lướt/Tốc biến (`hoaphuonghoang`, `thatsatkiem`, `uminhlinhmieu`, `cuutieuloi`, `huyetsat`, `thanhphong`, `nguthu`) trải đều các ô `1/2/3/4/6`, còn **16/23 phái** hoàn toàn không có chiêu Lướt; triển khai đủ 13 cơ chế thực chiến (`single_burst`, `cone_cleave`, `line_pierce`, `ground_zone_dot`, `chain_bounce`, `shield_reflect`, `heal_cleanse_buff`, `stack_detonate`, `summon_unit`, `trap_place`, `pull_or_knockback`, `dash_strike`, `blink_backstab`) kèm vòng lặp `updateCombatEffects` & vẽ vùng DoT/bẫy/triệu hồi/khiên phản đòn trên Canvas.
- **184 Icon Kỹ Năng Độc Bản Đồng Bộ 4 Màn Hình (`assets/sprites/skills/`, `js/core/assetLoader.js`, `js/render/hud.js`, `css/hud-jx2.css`, `js/systems/skillLoadout.js`):** Đóng gói đủ **184 PNG `128×128`** (`23 × (6 Chủ Động + 2 Bị Động)`, 0% trùng hash, 0% trùng bộ 6 icon giữa bất kỳ 2 phái nào), hiển thị đồng nhất trên Tạo Nhân Vật, Võ Học, PC `#pcHotbar` và Mobile `#R`. Chi tiết tại [UNIQUE_23_CLASSES_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/UNIQUE_23_CLASSES_REPORT.md).

### v2.11.0 (26/12/2026) — Đại Tu Toàn Diện 138 Kỹ Năng MOBA (Liên Quân Mobile) & 18 Hình Dạng VFX Độc Lập Cho 23 Môn Phái
- **Động Cơ 18 Cơ Chế & Hình Dạng VFX MOBA (`js/systems/skillMechanicsEngine.js`, `js/render/skillVfxEngine.js`, `js/systems/combat.js`, `js/render/vfx.js`, `js/services/realtimeMultiplayer.js`):** Triệt tiêu hoàn toàn cảnh mọi chiêu đều vẽ vòng tròn rỗng giống nhau; triển khai thật `cone_slash`, `line_pierce`, `beam_channel`, `volley_fan`, `moving_barrage`, `boomerang`, `hook_pull`, `wall_barrier` (chặn/phản ngược đạn địch), `blink_backstab`, `untargetable_slash`, `stealth_empower`, `aa_steroid`, `chain_bounce`, `tether_link`, `shield_taunt_reflect`, `summon_or_trap` (gồm 2 Sao Laser), `multi_wave_or_execute` và `ground_zone` (chỉ 3/138 chiêu trên toàn game), vẽ đúng màu nguyên tố từng phái & đồng bộ Multiplayer.
- **23/23 Môn Phái Phủ Đủ 6 Hệ Căn Bản + 17 Hệ Lai (`js/config/factions.js`, `js/entities/player.js`):** Thiết kế đủ 138 chiêu chủ động (`0` phái có `> 1` chiêu vùng tròn, mỗi phái dùng `>= 4` cơ chế riêng, Vạn Độc Giáo dùng đủ 6 cơ chế `aa_steroid / cone_slash / chain_bounce / summon_or_trap / multi_wave_or_execute / beam_channel`).
- **Chỉ Báo Ngắm Chuẩn Hình Dạng & Sạch Bảng Tên Nhân Vật (`js/render/renderer.js`, `js/core/game.js`, `js/systems/skillLoadout.js`, `js/render/hud.js`, `css/style.css`):** Vẽ đúng hình ngắm (mũi tên thẳng, quạt góc, thanh tường ngang, mũi tên lướt), nâng chữ tung chiêu lên hẳn phía trên tên nhân vật (`P.y - 78` / `P.y - 88`), xóa sạch chuỗi `Tầm xxxpx` và căn gọn thẻ chiêu trong Tạo Nhân Vật & Võ Học. Chi tiết tại [MOBA_DIVERSE_23_CLASSES_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/MOBA_DIVERSE_23_CLASSES_REPORT.md).


### v2.12.0 (26/12/2026) — Hệ Thống Support Thuần & Buff Đồng Đội Chuẩn Vai Trò (Tách Hẳn Khỏi DPS, Đồng Bộ Realtime & Cống Hiến)
- **Lõi Support & 14 Hiệu Ứng Đồng Đội + 2 Debuff Kẻ Địch (`js/systems/supportBuffSystem.js`, `js/entities/player.js`, `js/systems/combat.js`, `js/systems/skillMechanicsEngine.js`, `js/services/realtimeMultiplayer.js`, `js/core/game.js`, `js/systems/companionTrain.js`, `js/entities/companion.js`):** Tách `calcSupportPower` theo `maxMP + lv + spi + supportFactor` (không phụ thuộc `baseAtk`), triển khai đầy đủ Buff Công/Giáp/Tốc Đánh/Tốc Chạy/Chí Mạng/Xuyên Giáp/Hút Máu/Giảm Hồi Chiêu/Hồi MP/HoT/Khiên Hấp Thụ/Giải Khống/Bất Tử (`HP ≥ 1`)/Gánh 35% ST/Tàng Hình đội & Debuff Suy Yếu `-30%` / Điểm Yếu `+25%` đồng bộ Realtime qua `ally_buff_sync`, giữ buff cho Đệ Tử Thân Truyền khi chơi đơn và cộng điểm Cống Hiến Bí Cảnh/Boss (`1.0x` Hồi Máu/Khiên + `25%` ST cộng thêm từ Buff).
- **Cân Bằng 7 Môn Phái Support & Phản Hồi HUD Khiên + Buff Badge (`js/config/factions.js`, `js/render/hud.js`, `js/core/game.js`, `js/systems/skillLoadout.js`, `css/style.css`):** Hạ sát thương trực tiếp Cửu Bảo Lưu Ly Tháp (`DMG=28`, `5/6` chiêu `0% ST`) và 6 phái Support Lai (`Lam Ngân Thảo`, `Âm Luật Cung`, `Cổ Thư Viện`, `Khôi Lỗi Môn`, `Dược Vương Cốc #21`, `Thiên Cơ Các #22`, `<= 65%` DPS thuần); vẽ lớp Khiên trắng-vàng trực tiếp trên thanh HP + dải Buff Badge trên cả PC `1280×720` & Mobile `800×360` cùng nhãn Support xanh ngọc trong Tạo Nhân Vật & Võ Học. Chi tiết tại [TRUE_SUPPORT_SYSTEM_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/TRUE_SUPPORT_SYSTEM_REPORT.md).


### v2.13.0 (26/12/2026) — Hệ Thống 2 Chỉ Số Sức Mạnh Vật Lý / Ma Pháp (23 Phái) & Kỹ Năng Cực Hiếm Triệu Hồi Khô Lâu (0.1% B4–B5)
- **2 Chỉ Số Sức Mạnh & Phòng Thủ Độc Lập (`js/config/factions.js`, `js/entities/player.js`, `js/config/items.js`, `js/systems/combat.js`, `js/systems/supportBuffSystem.js`, `js/systems/profileUI.js`, `js/systems/inventoryUI.js`, `js/core/game.js`, `js/core/saveSystem.js`):** Phân tách toàn bộ 23 phái thành 13 phái Vật Lý & 10 phái Ma Pháp (`physicalPower`/`magicPower`, `physicalDef`/`magicDef`), màu số sát thương riêng (Vật Lý cam-đỏ, Ma Pháp tím-lam, Chuẩn trắng), hỗ trợ tương thích ngược 100% tài khoản cũ (`0` `NaN`), và hiển thị gọn rõ trên Tạo Nhân Vật, tab Nhân Vật & bảng so sánh trang bị Bối Bao.
- **Tỉ Lệ Rơi `0.1%` B4–B5 Authoritative & Kỹ Năng `Triệu Hồi Khô Lâu` (`database/migration_016_rare_skeleton_skill_drop.sql`, `js/services/supabaseCloud.js`, `js/systems/dungeonPortalScheduler.js`, `js/systems/skeletonSummonSystem.js`, `assets/sprites/skill_summon_skeleton.png`, `assets/sprites/summon_skeleton_sheet.png`, `js/render/renderer.js`, `js/services/realtimeMultiplayer.js`):** Áp dụng Migration 016 bật RLS lên Supabase Live với `rpc_roll_dungeon_rare_skill` (0% ở B1–B3, chính xác `0.001` ở B4–B5, chống spam); tạo hình icon & sprite-sheet 4 khung Nano Banana nền trong suốt 4/4 góc, tiêu hao 2% Max MP gọi 1 Khô Lâu tồn tại 3 phút (tối đa 3 con), sinh tồn 100% chỉ số chủ & tấn công Ma Pháp = 50% SM Ma Pháp của chủ, đồng bộ Realtime Multiplayer. Chi tiết tại [DUAL_POWER_SKELETON_SUMMON_REPORT.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/DUAL_POWER_SKELETON_SUMMON_REPORT.md).


---

## Cập Nhật `v2.13.1` (2026-12-26) — Sửa Tận Gốc 3 Lỗi Multiplayer & Ra Mắt Chat Nhóm Tổ Đội Độc Lập
- **Giao Dịch 1-1 & Chống Spam Toast (`database/migration_017_atomic_trade_inventory_fix.sql`, `js/systems/directTradeUI.js`, `js/core/uiManager.js`):** Khắc phục triệt để lỗi `Vật phẩm không còn tồn tại trong Bối Bao!` bằng chuẩn hóa payload tách biệt trang bị (`uid`) và vật phẩm xếp chồng (`itemId`/`stack`/`qty`/`count`), tự động `flushSaveNow()` trước Khóa/Xác Nhận, cộng dồn stack bên nhận bảo toàn 100%, khóa nút chống bấm đúp, dedup Toast 2s & giới hạn tối đa 3 toast.
- **Tổ Đội Chống Tự Kick (`js/systems/playerInteractionSystem.js`, `js/systems/playerInteractionUI.js`, `js/services/realtimeMultiplayer.js`):** Đồng bộ `partyId`/`partyLeaderId` Realtime, khóa đủ 4 điều kiện mời (cùng đội, đội khác, không phải Đội Trưởng, đủ 5 người), đổi nút thành `✓ Đã cùng Tổ Đội` (`disabled`), thêm nút `Giải Tán` cho Đội Trưởng.
- **PK 1-1 & PvP Sát Thương Thật (`js/services/realtimeMultiplayer.js`, `js/services/antiCheat.js`, `js/systems/combat.js`, `js/systems/skillMechanicsEngine.js`, `js/systems/skeletonSummonSystem.js`, `js/core/game.js`):** Xóa số sát thương ảo cục bộ; đấu nối 100% Đánh Thường + 14 cơ chế Kỹ Năng + Đạn bay + Bẫy + Vùng + Triệu Hồi/Khô Lâu qua `pvp_damage_event` → `handleIncomingPvpHit` → `pvp_damage_confirmed` trừ HP/Khiên/Giáp/Kháng Phép/CC thật & kết thúc Tỉ Thí an toàn ở 1 HP.
- **Chat Nhóm Tổ Đội Độc Lập (`js/systems/partyChatSystem.js`, `css/hud-jx2.css`):** Nút `💬 Chat Nhóm` tự bật/ẩn theo Tổ Đội, kênh Broadcast tạm thời `party_chat:<partyId>` không lưu DB, cách ly hoàn toàn với Thế Giới/Hệ Thống/Riêng, người vào sau chỉ thấy tin từ mốc `myJoinedPartyAt`, Giải Tán/Rời xóa trắng 100%. Chi tiết xem `TRADE_PARTY_PVP_PARTYCHAT_REPORT.md`.


---

## Cập Nhật `v2.13.2` (2026-12-26) — Sửa Pháp Y Giao Dịch 1-1 Đa Slot & Diệt Tận Gốc `ĐH NaN`
- **Migration 018 (`database/migration_018_multislot_save_and_trade_sync_fix.sql`):** Sửa `smart_save_player` so sánh biến động Linh Thạch/Cảnh Giới trên **đúng cùng 1 slot nhân vật** (`slots[new_slot].P`, chấm dứt chặn lưu `GOLD_SPIKE` giả khi đổi giữa Slot 1 Lv.12 và Slot 0 Lv.92); nâng sức chứa tối đa túi giao dịch `48 → 125` (`MAX_BAG`); thêm bộ `rpc_trade_*_v2` nhận `p_slot_index` tường minh với cờ `slot_*_explicit` ưu tiên tuyệt đối slot đang giao dịch; hỗ trợ khớp dự phòng trang bị cũ thiếu `uid`.
- **Client Trade & Save (`js/systems/directTradeUI.js`, `js/services/supabaseCloud.js`, `js/core/smartSaveManager.js`, `js/core/saveSystem.js`, `js/core/game.js`):** Gán `uid` quyết định (`eq_<id>`) cho trang bị, kiểm tra kết quả `flushSaveNow({ force: true })` trước RPC (cấm nuốt lỗi), lưu `slot_switch` ngay khi đổi slot, và gọi `cancelPendingAutoSavesAfterServerCommit` chống auto-save cũ ghi đè ngược.
- **Diệt Tận Gốc `ĐH NaN` (`js/config/constants.js`, `js/entities/player.js`, `js/config/items.js`, `js/core/saveSystem.js`, `js/systems/profileUI.js`, `js/systems/cultivation.js`, `js/services/realtimeMultiplayer.js`):** Khắc phục `ringPowerMult` đọc `ring.age ?? ring.years` (nguyên nhân khiến 7 Hồn Hoàn `years: 100000` của `Thiên Kiếm Đế` sinh `NaN`), bọc `safeNum` toàn bộ `computeDaoHanh` & `itemPowerScore`, thêm `sanitizeSavePayload` khử đệ quy `NaN`/`Infinity`. Chi tiết xem `TRADE_REAL_SCHEMA_AND_DH_FIX_REPORT.md`.


---

## Cập Nhật `v2.13.3` (2026-12-26) — Đồng Bộ Sĩ Số 100 Bí Cảnh Authoritative & Khóa Đồng Hồ Server
- **Migration 019 (`database/migration_019_dungeon_occupancy_sync.sql`):** Tạo bảng `public.dungeon_portal_occupancy` (RLS + Realtime, unique `(dungeon_id, cycle_key, user_id)`) và 4 RPC authoritative (`rpc_dungeon_join`, `rpc_dungeon_leave`, `rpc_dungeon_heartbeat`, `rpc_dungeon_lobby_snapshot`), khóa `pg_advisory_xact_lock` chống vượt `maxPlayers`, tự rời cổng cũ khi chuyển cổng và tự hết hạn (`expired`) sau `45s` không có heartbeat.
- **Khóa Đồng Hồ Server & 1 Nguồn Sĩ Số Duy Nhất (`js/core/worldClock.js`, `js/services/supabaseCloud.js`, `js/systems/dungeonPortalScheduler.js`):** Bù RTT trung điểm `offsetMs = round(serverNowMs - (t0+t1)/2)` từ `rpc_dungeon_lobby_snapshot` khi khởi động, mở Sảnh & mỗi `60s` (hết lệch 9 giây → sai số `<= 1s`); xóa sạch đếm cục bộ giả, duy trì heartbeat `15s` & `keepalive` leave khi đóng tab.
- **Realtime `dungeon_lobby_global` & Sảnh Zero-Flash (`js/services/realtimeMultiplayer.js`, `js/systems/dungeonUI.js`, `js/systems/dungeonEngine.js`, `js/core/game.js`):** Đồng bộ `<200ms` số người `X/Y người`, đồng hồ đếm ngược & thông báo vào/ra (`🚪 [Tên] đã vào/rời #[ID] [Tên Bí Cảnh] (X/Y người)`) cho cả trong Bí Cảnh lẫn Sảnh ngoài, bỏ dòng thừa `"Nhấn ESC hoặc X để đóng"`. Chi tiết xem `DUNGEON_OCCUPANCY_CLOCK_SYNC_REPORT.md`.


---

## Cập Nhật `v2.13.4` (2026-12-26) — Kiến Trúc 100% Server-Authoritative Cho 100 Bí Cảnh & Thế Giới Chung (Zero Chrome-Host Dependence)
- **Migration 020 (`database/migration_020_server_authoritative_dungeons_and_world.sql`):** Tạo 4 bảng authoritative (`public.dungeon_instances`, `public.dungeon_entities`, `public.dungeon_contributions`, `public.world_shared_entities` — RLS bật kín 100% + `supabase_realtime` 100%), hàm sinh quái quyết định phía Server `app_private.spawn_dungeon_floor_entities` và 4 RPC (`rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action`, `rpc_world_sync_zone`, `rpc_world_apply_hit`). PostgreSQL tự sinh quái/Boss, tự trừ máu có chống cheat, tự tính Top Cống Hiến, tự mở tầng `X+1`, roll `0.1%` Bí Kíp `Triệu Hồi Khô Lâu` ở B4–B5 và tự hồi sinh Boss Thế Giới — tuyệt đối 0 phụ thuộc trình duyệt/máy khách làm Host.
- **Client Thin-View & Per-Room Realtime (`js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`, `js/systems/dungeonUI.js`, `js/core/game.js`, `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/systems/supportBuffSystem.js`):** Cấm tuyệt đối tự sinh quái cục bộ trong `enterDungeon100Run`; mọi đòn đánh (đánh thường, 14 cơ chế MOBA, Khô Lâu, Support) gom batch `~110ms` gửi lên `rpc_dungeon_apply_action` và đồng bộ qua kênh `dungeon_room:<instanceId>` + `postgres_changes`.
- **Khử Chồng HUD & Hiến Pháp Kiến Trúc (`css/hud-jx2.css`, `css/style.css`, `AGENTS.md`):** Thêm lớp `body.in-dungeon` dịch `#partyChatToggleBtn` và `#partyHudBox` tránh `Top Cống Hiến` (`0px` đè trên PC `1280×720` & Mobile `800×360`); ghi vĩnh viễn luật **100% Server-Authoritative (Zero Chrome/Client Dependence)** vào `AGENTS.md`. Chi tiết xem `SERVER_AUTHORITATIVE_E2E_REPORT.md`.


### 2026-12-26 — Bản vá v2.13.5: AI Quái Phó Bản Chủ Động Phía Server, VFX 3 Lớp 2 Chiều, Tối Ưu 60 FPS & Sửa Triệt Để 7 Lỗi Thực Chiến (`dtdl-shell-v50`)
- **Migration 021 trên Supabase Live (`database/migration_021_proactive_dungeon_mob_ai.sql`):** Tạo bảng `public.dungeon_player_states` (RLS + Realtime), mở rộng `dungeon_instances` (`instance_version`, `last_ai_tick_at`) và `dungeon_entities` (`ai_state`, `aggro_radius`, `leash_radius`, `attack_range`, `move_speed`, `attack_cooldown_ms`, `attack_damage`, `attack_seq`, `target_x`, `target_y`), bổ sung RPC `public.rpc_dungeon_step_ai` (khóa chống trùng `320ms`, trả delta cực nhẹ) giúp quái & Boss chủ động truy kích, tấn công gây tụt HP thật (`>= 1`) và đồng bộ `hp_sync` trên tất cả màn hình.
- **VFX 3 Lớp Rõ Nét & Đồng Bộ 2 Chiều (`js/render/vfxPool.js`, `js/render/skillVfxEngine.js`, `js/render/vfx.js`, `js/services/realtimeMultiplayer.js`, `js/systems/combat.js`):** Nâng cấp `Độc Vụ Phun Quạt` (`cone_slash`), `Thất Sát Kiếm` (`sword_slash`) và toàn bộ 14 kỹ năng MOBA; phát đồng bộ 2 chiều đầy đủ tham số qua `dungeon_room:<instanceId>`; xóa dòng chữ kỹ thuật `· Hình quạt 90°` trên đầu nhân vật (`js/render/renderer.js`).
- **Tối Ưu Hiệu Năng 60 FPS & Khử Lệch `mobsAlive`:** Xóa sạch `100%` lệnh gán `ctx.shadowBlur =` trong 9 file render vòng nóng, áp dụng Pre-baked Glow + Object Pool Zero-GC (`vfxPool.js`), Viewport-Culled Floor Blit (`dungeonEngine.js`), Dirty-Flag DOM hotbar (`hud.js`), giới hạn DPR thông minh (`game.js`), nối công tắc `Giảm hiệu ứng` (`settingsUI.js`), gỡ `postgres_changes` bảng `dungeon_entities` và chặn gói trễ bằng bộ đếm đơn điệu `instanceVersion`.
- **Sửa Lỗi Thị Giác & HUD Chia Đôi (`js/config/constants.js`, `js/render/cultivationAuraSystem.js`, `js/core/assetLoader.js`, `js/entities/companion.js`, `css/hud-jx2.css`, `css/style.css`):** Bổ sung màu chuẩn Hồn Hoàn `tier 4` (`#ff3355` Đỏ Thập Vạn Niên) & `tier 5` (`#ffd700`) vẽ vòng mảnh dưới chân (xóa hoàn toàn bát trắng che `Thiên Kiếm Đế`); preload `npc_tieunguyet`/`npc_lucuyen` & siết tether `<= 220px`; căn chỉnh HUD `0px` cắt/đè cho màn hình `768px–1180px` (`960×720`) và Mobile `800×360`. Chi tiết xem `PROACTIVE_AI_VFX_60FPS_REPORT.md`.


### 2026-12-26 — Bản vá v2.13.6: Fix Tận Gốc 5 Lỗi Lõi Phó Bản — `state_seq` Đơn Điệu, Quái Đánh Thật, Chặn Xuyên Tường, Hợp Đồng VFX `SkillCastEvent` & Đồng Hành (`dtdl-shell-v51`, `0` sửa UI/CSS)
- **Migration 022 trên Supabase Live (`database/migration_022_dungeon_monotonic_sync_walls_and_damage.sql`):** Thêm `state_seq`, `obstacles_json`, `map_w/h`, `recent_attacks_json` trên `dungeon_instances`, `companions_json` trên `dungeon_player_states`, `facing_dir` trên `dungeon_entities`; xây hàm va chạm tường `fn_move_entity_with_obstacles` (Axis-Separated Sliding + Wall-Slide + LOS) và RPC đối soát nhẹ `rpc_dungeon_room_snapshot(instanceId, sinceSeq)`.
- **Client Đồng Bộ & Sát Thương Quái Thật (`js/systems/serverDungeonSync.js`, `js/services/supabaseCloud.js`, `js/systems/dungeonEngine.js`):** Khóa `_localStateSeq` đơn điệu, áp dụng ngay `deadEntityIds` + `topContributions`, tự đối soát `1.5s` / khi hổng sequence; thay công thức trừ tuyến tính bằng giảm thương tỉ lệ + sàn sát thương thực tế (`handleMobAttackOnPlayer`) + `hp_sync` trực tiếp.
- **Hợp Đồng VFX `SkillCastEvent` Duy Nhất & Đồng Hành (`js/render/skillVfxEngine.js`, `js/systems/skillMechanicsEngine.js`, `js/systems/combat.js`, `js/services/realtimeMultiplayer.js`, `js/entities/companion.js`, `js/render/renderer.js`):** Local & Remote dùng chung 1 hàm `playSkillVfx(G, castEvent)` (`Dị Độc Bạo Phá` → `aoe_detonate_burst`, `Thiên Cổ Phục Bẫy` → bẫy đúng `(targetX, targetY)`, `Vạn Độc Triều Tôn` khớp góc `< 0.01 rad`); siết tether đồng hành `<= 160px / > 260px` và đồng bộ `companions_json`. Chi tiết xem `ROOT_CAUSE_DUNGEON_SYNC_WALLS_VFX_REPORT.md`.


### 2026-12-26 — Bản vá v2.13.7: Luật Rương Bí Cảnh Độc Quyền 1 Chủ Sở Hữu & Boss Top 3 / Fallback Top 1 (`dtdl-shell-v52`, `0` sửa UI/CSS)
- **Migration 023 trên Supabase Live (`database/migration_023_dungeon_single_owner_chests.sql`):** Tạo bảng `public.dungeon_boss_damage` & `public.dungeon_chests` (RLS bật kín 100%, `REVOKE` ghi trực tiếp từ `anon`/`authenticated`, bật `supabase_realtime`), cùng RPC khóa nguyên tử `public.rpc_dungeon_claim_chest` (`pg_advisory_xact_lock` + `FOR UPDATE`).
- **Luật Phân Chủ Sở Hữu 100% Server-Authoritative:** Rương thường tầng ai mở trước nhận trước -> chuyển `status = 'claimed'` và biến mất tức thì trên toàn phòng (`CHEST_ALREADY_CLAIMED`); Rương Boss Tầng & Boss Cuối xếp hạng sát thương gây lên chính con Boss đó (gộp sát thương Đệ Tử/Con/Khô Lâu cho chủ nhân): Trảm Thủ thuộc **Top 3** nhận rương (`TOP3_KILLER`), Trảm Thủ ngoài **Top 3** bị chuyển rương về **Top 1** (`OUTSIDE_TOP3_FALLBACK_TOP1`), người khác bị chặn cứng `CHEST_OWNED_BY_OTHER` kèm tên chủ rương.
- **Client Thin-View & Realtime Sync (`js/systems/serverDungeonSync.js`, `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/systems/dungeonEngine.js`, `js/systems/dungeon.js`):** Tắt mở rương cục bộ trong phó bản Server-Authoritative, bấm `[E]` gọi `rpc_dungeon_claim_chest`, phát `dungeon_chest_claimed` đồng bộ xóa rương & hiển thị nhãn chủ sở hữu rương Boss (`0` chỉnh sửa CSS/HUD). Chi tiết xem `DUNGEON_SINGLE_OWNER_CHEST_REPORT.md`.


### 2026-12-27 — Bản phát hành v2.14.0: Bộ 46 Tạo Hình Nhân Vật Độc Bản (23 Môn Phái × Nam & Nữ) & Đồng Bộ 100% Đủ 9 Vị Trí (`dtdl-shell-v53` / `dtdl-runtime-v22`)
- **46/46 Bộ Nhân Vật Độc Bản (`assets/sprites/characters/<classId>/{male,female}_{showcase,sheet,meditate}.png` — `138` PNG):** Hoàn thiện trọn vẹn 23 Môn Phái × 2 Giới tính Nam & Nữ nền trong suốt `4/4` góc `alpha = 0`, `100%` SHA-256 duy nhất, khác biệt pixel nhóm phái tối thiểu `86.9%` & Nam/Nữ tối thiểu `66.5%`, cầm vũ khí bản môn tự nhiên trên tay (chấm dứt triệt để dùng chung thân & dán chồng vũ khí giả).
- **Nguồn Sự Thật Duy Nhất & Đồng Bộ 9 Vị Trí (`js/render/characterAppearanceRegistry.js`, `js/core/assetLoader.js`, `js/core/game.js`, `js/render/hud.js`, `js/systems/inventoryUI.js`, `js/systems/profileUI.js`, `js/render/hero8DirRenderer.js`, `js/render/unifiedCharacterRenderer.js`, `js/render/renderer.js`, `js/services/realtimeMultiplayer.js`, `js/systems/playerInteractionUI.js`):** Thống nhất 100% ngoại hình Nam/Nữ xuyên suốt Tạo Nhân Vật (đổi Nam/Nữ tức thì cả 23 thẻ & mẫu giữa), Chọn Nhân Vật, Avatar HUD (PC & Mobile), Bối Bao Paper-Doll, Hồ Sơ, Đại Lục/100 Bí Cảnh (Đứng/Đi 8 hướng chuỗi `[0,1,0,2]`/Đánh khung `3`), Thiền Định (`<gender>_meditate.png`), Khinh Công, Cưỡi Thú và Multiplayer + Popup Tương Tác Người Chơi.
- **Kiểm Chứng Toàn Diện (`tests/unique_46_characters_audit.test.mjs`, `tests/browser_unique_46_characters.test.mjs`):** `138/138` PNG PASS, Chrome CDP E2E PC `1280×720` & Mobile `800×360` PASS `5/5` (`0` console error, `0` HTTP `404`), hồi quy toàn hệ thống PASS `100%`. Chi tiết xem `UNIQUE_46_CHARACTERS_SYNC_REPORT.md`.


### 2026-12-27 — Bản vá v2.14.1: Khóa Cứng Tiên Hồn 0 HP, Vùng An Toàn Cổng Hồi Sinh, Quái Chạy Mượt 60 FPS, Đòn Đánh Thường Đúng Tầm 23 Phái & Đồng Bộ 2 Chiều (`dtdl-shell-v54`, `0` sửa UI/CSS & `0` sửa Đồng Hành)
- **Migration 024 Live (`database/migration_024_spectator_safezone_and_smooth_mob_sync.sql` — 0 từ khóa phá hủy):** Bổ sung `revives_left`, `is_spectator`, `invulnerable_until`, `pos_seq` trên `dungeon_player_states` và `spawn_x`, `spawn_y`, `safe_spawn_radius` (`240px`) trên `dungeon_instances`; thêm RPC nguyên tử `public.rpc_dungeon_report_death` trừ lượt hồi sinh, dịch chuyển về cổng + cấp `3s` bất tử, hoặc khóa cứng `is_spectator = true, is_alive = false, hp = 0` khi hết `0/3` lượt đồng thời xóa sạch aggro toàn bộ quái đang đuổi; nâng cấp `rpc_dungeon_apply_action` chặn `PLAYER_IS_SPECTATING_OR_DEAD` (`0` sát thương, `0` Cống Hiến) và `rpc_dungeon_step_ai` đẩy quái ra ngoài Vùng An Toàn cổng hồi sinh + gửi trường nội suy mượt (`x, y, targetX, targetY, moveSpeed, aiState, facingDir, aggroUserId, stateSeq, serverNowMs`) cùng `players`.
- **Khóa Tiên Hồn & Quái Chạy Mượt 60 FPS (`js/systems/dungeonEngine.js`, `js/systems/serverDungeonSync.js`, `js/core/assetLoader.js`, `js/render/renderer.js`, `js/systems/combat.js`, `js/systems/skillMechanicsEngine.js`, `js/systems/skeletonSummonSystem.js`):** Khóa cứng hành động ở cả Client lẫn Server khi hết lượt hồi sinh (`alpha = 0.45` + nhãn `👻 ... (Tiên Hồn)` đồng bộ 2 màn hình); nội suy vị trí quái giới hạn vận tốc (`maxFrameStep <= 9px` ở 60 FPS) kèm hoạt ảnh chạy & bụi chân thay vì nhảy dịch chuyển tức thời.
- **Đòn Đánh Thường Đúng Tầm 23 Phái & VFX 2 Chiều (`js/config/basicAttackProfiles.js`, `js/render/skillVfxEngine.js`, `js/services/realtimeMultiplayer.js`):** Gắn `attackStyle` riêng cho 23/23 môn phái, đồng bộ qua kênh `player_basic_attack` (cận chiến cung kiếm `260px` & đạn/phi tiêu tầm xa `345px` bay thật sang màn hình người xem), sửa triệt để mất VFX 1 chiều cả `6/6` kỹ năng `Thất Sát Kiếm` (gồm `Kiếm Khí Xuyên Vân`, `Thất Sát Liên Kiếm`, `Vạn Kiếm Hành Lang`) và đồng bộ tức thì vị trí/hồi sinh/Tiên Hồn qua `force_pos_sync`. Chi tiết xem `SPECTATOR_SMOOTH_MOB_TRUE_RANGE_REPORT.md`.


### 2026-12-27 — Bản vá v2.14.2: Cô Lập Tuyệt Đối 3 Ô Nhân Vật, Chặn Ghi Đè Môn Phái & Vá Lỗ Hổng Dupe +1.200 Linh Thạch (`dtdl-shell-v55`, `0` sửa CSS/VFX/Võ Học UI/AI Đệ Tử)
- **Nguyên nhân gốc rò rỉ & ghi đè Slot:** (1) Nút xóa nhân vật `b.dataset.delConfirm` trong `js/core/game.js` chỉ gán `G.P = updated.P` mà giữ nguyên `G.soulIdx` của Ô 2/3 vừa xóa rồi gọi `saveNowMilestone(G, 'delete_slot')`, ghép `soulIdx = 2` (`hoaphuonghoang`) vào `P` của Ô 1/3 (`vandoc`); (2) `sanitizeSavePayload` dùng `WeakSet` vĩnh viễn khiến tham chiếu dùng chung `slots[activeSlot].P` bị biến thành `null` trên mọi bản lưu; (3) `startNewGame` & `openWorldSect.js` không đóng băng/xóa sạch trạng thái runtime & Sơn Môn của Ô 1 trước khi tạo Ô 2; (4) `sanitizeCrossFactionSkills` không có cờ chạy 1 lần và không chặn lệch toàn bộ bộ chiêu ở nhân vật cấp cao, tạo vòng lặp dupe `+1.200 LT`.
- **Khắc phục trọn bộ Client + Server (`database/migration_025_guard_slot_class_integrity.sql`):** Thêm `resetAllSlotRuntimeState()`, `cancelAllQueuedSavesForSlotTransition()`, `saveExplicitAccountPayload()`, deep-clone 100% mảng `slots`, định danh bất biến `characterUid`/`slotIndex`/`originalClassId`, cờ `migratedCrossClassSkillsV1` + chốt bảo vệ `_classIntegrityMismatch`, và khóa bất biến `classId`/`soulIdx` trên `public.smart_save_player` (`CLASS_IMMUTABLE_VIOLATION`).
- **Khôi phục DB Live & Kiểm chứng:** Khôi phục an toàn tài khoản `Minh` (`usr_4389c02c71fcf31b`) về đúng `Vạn Độc Giáo · Lv.81 · 3.793 LT · đủ 6 chiêu Vạn Độc` (`save_revision = 283`); `tests/multi_slot_isolation_and_no_class_overwrite.test.mjs` PASS 100% qua 3 vòng tạo-xóa + F5 (`0` xu sai lệch, `0` lỗi Console/Page/HTTP). Chi tiết xem `MULTI_SLOT_ISOLATION_FIX_REPORT.md`.


### 2026-12-27 — Bản vá v2.14.3: Sửa Tận Gốc 4 Lỗi Thực Chiến #63 Cổ Long Cổ Mộ — Hoạt Ảnh Bước Đi Chuẩn Pixel, Quái Phó Bản Chạy Mượt `vx/vy`, Duy Nhất 1 Banner & Đồng Hồ NTP Server (`dtdl-shell-v56`, `0` sửa CSS/VFX/Đồng Hành/Võ Học UI)
- **Lỗi 1 — Hoạt Ảnh Bước Đi Mượt, Cấm Rò Khung 3, Chống Lật Hướng & Bảng Tên Zoom (`js/render/spriteNormalizer.js`, `js/render/characterAppearanceRegistry.js`, `js/render/hero8DirRenderer.js`, `js/systems/locomotion8Dir.js`, `js/core/game.js`, `js/render/renderer.js`):** Xây bộ chuẩn hóa pixel 1 lần trên `OffscreenCanvas` (`WeakMap` cache, `dBottom = 0px`, `dCenterX <= 1px`) + tự động phát hiện và khử lật ngang khung đi bị mirror ở 6/46 bộ tạo hình (`vandoc/male`, `cuubaoluuly/male|female`, `hoaphuonghoang/female`, `thanhphong/female`, `tinhthan/female`); khóa chuỗi bước `[1, 0, 2, 0]` loại bỏ 100% Khung 3 Attack khi đi, hysteresis đổi hướng `0.28 * maxSpeed` chống lật trái/phải khi đi dọc và tỉ lệ ngược camera zoom `[0.52, 1.0]` cho bảng tên.
- **Lỗi 2 — Quái Phó Bản Không Khựng Tele (`database/migration_026_smooth_mob_velocity_and_expires_at.sql`, `js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`):** Áp dụng Migration 026 (0 từ khóa phá hủy) lên Supabase Live bổ sung `vx, vy, entity_seq` trên `dungeon_entities` và `expires_at` trên `dungeon_instances`, hạ nhịp `rpc_dungeon_step_ai` xuống `190ms/200ms` (`dt <= 0.30s`); Client khóa `entitySeq` đơn điệu chống rollback tọa độ từ gói trễ và nội suy dự đoán vận tốc bão hòa có trần `<= 12px/frame` (`maxFrameJumpPx = 2.75px`, `rollbacks = 0`).
- **Lỗi 3 — Duy Nhất 1 Banner Sự Kiện (`js/systems/notificationBus.js`, `js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`):** Xóa tận gốc toàn bộ 8 điểm bắn lặp `G.say + showToast`, hợp nhất qua 1 host duy nhất `#unifiedEventBanner` (`totalNodes = 1`, cách `#dungeonHudBar` `9px`, dedup `3.000ms`, 0 thủ thuật `display: none`).
- **Lỗi 4 — Đồng Hồ Bí Cảnh NTP 3-Ping (`js/core/worldClock.js`, `js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`):** Sửa lỗi đọc cột `created_at` không tồn tại khiến mỗi máy tự đếm từ lúc bước vào; nâng cấp `syncServerClock` đo 3 mẫu chọn RTT nhỏ nhất kết hợp bộ đếm độc lập `250ms` đọc `expires_at` từ Server (2 tab Chrome vào lệch `3.2s` đạt sai số `0s`, lệch giờ OS `30s` vẫn sai số `0s`). Chi tiết xem `ROOT_FIX_WALK_TELE_BANNER_CLOCK_REPORT.md`.


### 2026-12-27 — Bản vá v2.14.4: Đồng Nhất 100% Tạo Hình 23 Phái Toàn Game, Chuẩn Hóa Hướng Mặt 46 Bộ & 10 Thú Cưỡi, Tách Khung Alpha-Valley & Đại Tu Khinh Công / Cưỡi Thú 4 Lớp (`dtdl-shell-v57`, `0` sửa CSS/HUD/SQL/Companion)
- **Single Source of Truth 100% (`js/render/characterAppearanceRegistry.js`, `js/core/assetLoader.js`, `js/core/game.js`, `js/render/hud.js`, `js/systems/inventoryUI.js`, `js/systems/profileUI.js`, `js/systems/shopBag.js`, `js/systems/cultivation.js`, `js/systems/playerInteractionUI.js`, `js/services/realtimeMultiplayer.js`):** Khóa cứng `getCanonicalCharacterAppearance(classId, gender)`, xóa sạch 100% nhánh `G.appearance?.sprite` cũ và tùy chọn 8 sprite lạc phái ở Quán Trọ để Đi bộ, Khinh Công, Cưỡi Thú, Tiên Hồn, HUD Avatar, Bối Bao, Hồ Sơ, Đột Phá, Chọn/Tạo Nhân Vật và Multiplayer khớp tuyệt đối 100% cùng 1 tạo hình.
- **Chuẩn Hóa Hướng Mặt & Tách Khung Alpha-Valley (`js/render/spriteNormalizer.js`, `js/systems/locomotion8Dir.js`, `js/render/hero8DirRenderer.js`):** Kiểm toán trực quan toàn bộ 46/46 bộ tạo hình & 10/10 Thú Cưỡi (`CHARACTER_FACING_AUDIT` tự lật chuẩn 9 bộ có khung quay trái gồm `vandoc_male`, `hoaphuonghoang_female`, `cuubaoluuly_male/female`, `haothienchuy_male`, `hoaphuonghoang_male`, `lamnganthao_male`, `thanhphong_female`, `tinhthan_female`); thay chia cứng `width / 4` bằng `findAlphaValleyCuts` + `stripEdgeDebris` (dọn `175px` rác mép), đạt `maxBottom = 0px`, `maxCenterX = 1px` trên 46/46 sheet và khóa deadzone `0.25 * maxSpeed`.
- **Đại Tu Bay Khinh Công & Cưỡi Thú 4 Lớp (`js/render/unifiedCharacterRenderer.js`, `js/systems/mountAnimator.js`, `js/systems/khinhCong.js`, `js/systems/mounts.js`, `js/render/renderer.js`):** Khinh Công nâng cao `32±4px`, tách bóng đất `scale=0.65`, nghiêng thân tỷ lệ vận tốc `<= 0.14 rad`; Cưỡi Thú (`Thái Cổ Kim Long` & 10 thú) chuyển Hồn Hoàn/Hào Quang xuống mặt đất dưới gầm thú, tắt hoàn toàn bóng chân & vòng sáng trên lưng rồng, xóa vệt oval cắt bụng rồng, tỉ lệ ngồi yên `0.80×` ôm sống lưng & nâng bảng tên thoáng. Chi tiết xem `UNIFIED_APPEARANCE_FACING_FLY_MOUNT_REPORT.md`.


### 2026-12-27 — Bản vá v2.14.5: Cải Tổ Giao Diện PC Chuẩn MMORPG Cổ Điển — Phía Bên Phải & Khung Chat Nổi Trong Suốt (`dtdl-shell-v58`, Bảo Toàn 100% Bảng Máu Góc Trên Trái & 100% Mobile)
- **Phía Bên Phải PC Chuẩn MMORPG (`css/pc-mmorpg-hud.css`, `js/systems/pcRightHudDock.js`, `js/render/hud.js`, `js/systems/dungeonEngine.js`, `game.html`):** Dẹp hoàn toàn thanh 13 icon ngang trên đỉnh ở màn PC `>= 1024px`, đặt Minimap `196×156` sát góc trên phải (`top: 10px; right: 10px`) kèm dải nút tiện ích dọc bám khít cạnh trái (`#pcMinimapRail`: `+/1.0×/−/🗺️/🔊/⚙️/🖥`), hàng nút Hoạt Động thu gọn được bằng `▶` (`#pcRightActivityBar`: `Bí Cảnh · Sơn Môn · Chợ · BXH · Quà`), bảng theo dõi 2 tab `Theo dõi N.Vụ | Hoạt Động` bán trong suốt thu gọn `—` / chỉnh mờ `◐` (`#pcRightDock`), đồng bộ cụm `Nhanh` 4 ô + dải nút hệ thống `»` (`#pcBottomRightSys`) ở góc dưới phải theo tông Đen Huyền – Vàng Kim (`#c9a35a`), và chuyển khung Tổ Đội (`#partyHudBox`) sang gọn dưới thanh khí hậu góc trên trái (`0px` chồng lấn).
- **Khung Chat Nổi Trong Suốt Góc Dưới Trái PC (`js/systems/chatUI.js`, `css/pc-mmorpg-hud.css`, `game.html`):** Neo góc dưới trái trên thanh kỹ năng (`gap >= 8px`), nền mờ thông minh (`0.24` nghỉ → `0.80` hover/focus) với chữ có `text-shadow` đọc rõ mọi địa hình, thanh cuộn mảnh mép trái, tô màu nhãn kênh (`[Thế Giới]`, `[Nhóm]` nối trực tiếp `partyChatSystem`, `[Sơn Môn]`, `[Lân Cận]`, `[Hệ Thống]`), chọn kênh dropdown + nút `↕` (3 cỡ chiều cao) + `👁` + `—`, phím tắt `Enter` mở/gửi chat & tự trả focus về Canvas cho `WASD` ngay lập tức, chống XSS 100%. Chi tiết xem `PC_MMORPG_UI_REDESIGN_REPORT.md`.
