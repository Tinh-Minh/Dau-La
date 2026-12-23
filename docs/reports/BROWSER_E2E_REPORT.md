# BÁO CÁO KIỂM THỬ TỰ ĐỘNG TRÌNH DUYỆT THẬT (REAL-CHROME E2E) — ĐẤU TU ĐẠI LỤC

- **Nhánh Git:** `qa/auto-browser-e2e` (chưa push lên GitHub theo đúng ràng buộc)
- **Commit sửa lỗi & bộ test E2E:** `7e7ecfc`
- **Môi trường kiểm chứng thực tế [Đã xác minh]:** Google Chrome thật (`chrome.exe --headless=new` qua Chrome DevTools Protocol + Node.js v24 native WebSocket), phục vụ HTTP cục bộ tại `http://localhost:8080/game.html`, đã gỡ đăng ký Service Worker (`sw.js`) và xóa trắng Cache Storage trước khi tải.
- **Kịch bản tái chạy 1 lệnh:** `node tests/browser_e2e_full.mjs`

---

## 1. BẢNG TRẠNG THÁI 10 CỤM TEST TRÊN TRÌNH DUYỆT THẬT

| Cụm | Phạm vi kiểm thử thực tế trên Chrome | Trạng thái | Số lần tự sửa để PASS | Ghi chú kết quả đo thực tế |
| :--- | :--- | :---: | :---: | :--- |
| **Cụm 1** | Khởi động, Tài khoản, Tạo nhân vật, PC ↔ Mobile, Lưu & F5 | **PASS** | 0 lỗi game *(2 lần chỉnh selector test)* | PBKDF2 local register/login + Tab Đăng Ký + Chơi Khách; Canvas live (`1280×720`, `std=36.06`); chuyển đổi `1280×720` ↔ `844×390` mượt; Lưu & F5 khôi phục khớp 100% (`name`, `gold=4321`, `lv=15`, `soulIdx=3`). |
| **Cụm 2** | Thế giới mở, WASD & hướng mặt, Zoom `0.1x..3.0x`, Chiến đấu `6–7` chiêu, Sói rơi Yêu Đan, Dash chặn nước, Click NPC Canvas | **PASS** | 0 lỗi game *(1 lần chỉnh tọa độ `G.cam.cx/cy` trong test)* | WASD Phải/Trái đổi hướng chuẩn (`x: 460→509→459`); Zoom `0.1x..3.0x` sai số `< 0.001px`; tung đủ `6/7` chiêu & Sói rơi Yêu Đan; Dash chặn sạch bờ nước; Click trực tiếp 3 NPC trong thành trên Canvas mở đúng trang. |
| **Cụm 3** | Hành Trang (`I`), Kho Đồ 2 chiều, Ô Dùng Nhanh (`quickUse`), khóa `MAX_BAG 125/125`, Đổi ngoại hình | **PASS** | **0** | Click 5 ô túi liên tiếp: **`0` DOM rebuild / không chớp nháy** (`MutationObserver`); Mặc/Tháo, Dùng đan hồi HP, Cất/Rút Kho 2 chiều, Sắp xếp OK; Gắn & bấm `quickUse` trên màn hình chính trang bị cần câu; Mua đồ lúc túi `125/125` giữ nguyên Linh Thạch; Đổi ngoại hình OK. |
| **Cụm 4** | Hồ Sơ (`+1/+5`/Tẩy điểm), Học Tâm Pháp bị động `300+50`, Võ Học 7 ô & Phế Công tụt 1 Đại Cảnh Giới | **PASS** | **0** | Cộng `+1/+5` (`40→46`) & Tẩy điểm (`5`); Học *Thanh Phong Luyện Thể Quyết* tăng thật chỉ số trên Hồ Sơ; Trang bị ô chiêu & Phế bỏ công pháp tụt đúng 1 Đại Cảnh Giới (`25→16`). |
| **Cụm 5** | Đan Đường (`108` công thức · `32` đan lô · 5 bộ lọc · khai lò đủ chỗ & đầy túi `125/125` · uống đan buff) & Lò Rèn (`+1..+15`) | **PASS** | **0** *(1 lần sửa tên import `PILL_RECIPES_108` trong test)* | Đủ 5 bộ lọc (`Tất cả`, `Thường`, `Cao`, `Sử Thi`, `Thần`); Khai lò đủ chỗ OK & đầy túi `125/125` chặn sạch không trừ dược liệu/Linh Thạch; Uống đan kích hoạt buff thật (`ATK 166→207`); Lò Rèn mua đá/bùa, sửa độ bền `100%` & cường hóa OK. |
| **Cụm 6** | Kinh Tế (Sạp Hàng UI thật, Cầm Đồ/Chuộc Đồ, Chợ, Đơn Đặt Hàng) & Chat Toàn Trang | **PASS** | **2 lỗi game thật đã sửa** (`stallSystem.js`, `supabaseCloud.js`) | Bày/thu đồ trên Sạp bằng click UI thật & khóa Đan Lô đang trang bị/Cấp Thần (không sinh "lò ma"); Cầm/Chuộc đồ OK; Chợ & Đơn đặt hàng OK; Chat Toàn Trang gửi & hiện tin ngay kể cả chế độ Khách/Offline. |
| **Cụm 7** | Bản đồ Sơn Môn (`5/5` công trình gồm Luyện Võ Trường), Chiêu mộ/Xuất chiến/Up CG Đệ tử, Luyện Đan 3 bước & Truyền Công | **PASS** | **1 lỗi tương phản đã sửa** (`skillTeaching.js`) | `5/5` công trình Sơn Môn nạp pixel-art sạch (`0%` khối nâu `#5c4033` ở Luyện Võ Trường); Luyện Đan 3 bước trừ đúng số lượng `.stack` (`herb 10→8`, không nuốt cả chồng); Rút kho đan lúc túi `125/125` an toàn; Truyền Công thường OK & chặn Thần Thánh đúng thông báo `"Không đủ tư cách để học"`. |
| **Cụm 8** | Hảo cảm NPC (chặn tặng Đan Lô Thần), Hôn Nhân, Sinh Con, Bản đồ Gia Viên & Nông Trại / 4 Nghề An Nhàn | **PASS** | **1 lỗi game thật đã sửa** (`lifeSkills.js`) | Tặng quà tăng hảo cảm & chặn tặng Đan Lô Thần; Kết Đạo Lữ & Sinh con OK; Gia Viên nạp sạch sprite nhà/cổng/chuồng/cây; Trồng/Tưới/Thu hoạch, Câu Cá, Nấu Ăn, Khai Khoáng, Chạy Hàng đều PASS kèm khóa `MAX_BAG=125`. |
| **Cụm 9** | Bản Đồ (`Tab`), Truyền Tống, Bí Cảnh & Rương Báu (`125/125`), Độ Kiếp, Thú Bay, Lôi Đài & Thánh Thiên Giới | **PASS** | **1 lỗi game thật đã sửa** (`tribulation.js`) | Truyền Tống thoát sạch Gia Viên/Sơn Môn; Vào/ra Bí Cảnh bảo toàn nguyên `59` quái đại lục & `0` quái bu cổng thành; Rương Báu chặn mở khi túi đầy & mở bình thường khi đủ chỗ; Độ Kiếp bị chặn trong Gia Viên/Sơn Môn; Thú Bay chặn hạ cánh trên nước; Lôi Đài & Thánh Thiên Giới (`5` đảo, `0` `NaN`, Lăng Tiêu Bảo Điện nạp sạch). |
| **Cụm 10** | Kiểm toán Đồ họa, Tương phản WCAG AA/AAA (`>= 4.5:1`) PC & Mobile, `0` ảnh vỡ, `0` HUD đè & Hồi quy toàn bộ `tests/` | **PASS** | **1 lỗi tương phản đã sửa** (`css/style.css`) | PC `1280×720`: **12/12 popup** (`937` text nodes) → `0` lỗi WCAG, `0` ảnh vỡ, `0` HUD đè. Mobile `844×390`: **8/8 popup** (`716` text nodes) → `0` lỗi WCAG, `0` ảnh vỡ. |

---

## 2. DANH SÁCH TOÀN BỘ LỖI PHÁT HIỆN TRÊN TRÌNH DUYỆT & CÁCH SỬA TẬN GỐC

Tất cả 6 lỗi dưới đây đã được sửa sạch trong commit **`7e7ecfc`** (kèm nâng cache PWA `sw.js` lên `dtdl-shell-v5` / `dtdl-runtime-v4`):

1. **[P0/P1 — Gameplay] Sạp Hàng (`js/systems/stallSystem.js` — `render()`):**
   - **Hiện tượng trên Chrome:** Khi người chơi mở Sạp Hàng và bấm nút `+ Bày` trên một vật phẩm hợp lệ, UI vẽ lại xong thì vật phẩm lập tức biến mất khỏi sạp và bị trả ngược về túi (`G.stall.items.length === 0`), khiến người chơi không thể bày hàng lên sạp.
   - **Nguyên nhân gốc:** Trong `render()`, biến cờ bảo vệ `keepStagedOnSwitch` bị reset về `false` **trước** khi gọi `openPage(...)`. Khi `openPage(...)` thay thế trang Sạp hiện tại, nó gọi `onClose()` (`returnStagedIfInactive`) của phiên cũ — lúc này cờ đã bị đặt thành `false` nên toàn bộ đồ vừa bày bị hoàn trả về túi ngay lập tức.
   - **Cách sửa tận gốc:** Dời lệnh reset `keepStagedOnSwitch = false` vào bên trong callback `onMount` (sau khi `openPage(...)` đã gắn xong trang mới). Đồng thời cập nhật 4 mã màu neon lịch sử giao dịch (`#69f0ae`, `#80d8ff`, `#ffb74d`, `#ef9a9a`) sang bảng màu tương phản cao trên nền vàng kem (`#146630`, `#104B8C`, `#B34700`, `#A31616`).
   - **Kiểm chứng lại trên Chrome:** Click UI thật `+ Bày` giữ đúng vật phẩm trên sạp (`staged = 1`), click `Thu lại` hoàn trả sạch về túi (`staged = 0`), Đan Lô đang trang bị/Cấp Thần vẫn bị chặn.

2. **[P1 — Bảo vệ vùng an toàn] Độ Kiếp (`js/systems/tribulation.js` — `startTribulation()`):**
   - **Hiện tượng trên Chrome:** Nếu gọi trực tiếp `startTribulation(G)` khi nhân vật đang ở trong bản đồ riêng (`G.inHomestead`, `G.inSect`, hoặc `G.dungeon`), hàm không tự chặn ở tầng nghiệp vụ mà vẫn cho kích hoạt trạng thái Độ Kiếp.
   - **Nguyên nhân gốc:** Ràng buộc chặn Độ Kiếp chỉ đặt rải rác ở nút gọi bên ngoài, thiếu lớp bảo vệ gốc ngay đầu `startTribulation(G)`.
   - **Cách sửa tận gốc:** Bổ sung chốt chặn trực tiếp đầu hàm `startTribulation(G)` từ chối và thông báo rõ ràng khi `G.inHomestead || G.inSect || G.dungeon`.
   - **Kiểm chứng lại trên Chrome:** Đứng trong Gia Viên gọi `startTribulation(G)` → bị chặn hoàn toàn (`G.tribulation.active === false`).

3. **[P1 — Chat Khách/Offline] Chat Hỗn Hợp (`js/services/supabaseCloud.js` — `HybridSupabaseChatAdapter.getMessages()`):**
   - **Hiện tượng trên Chrome:** Khi người chơi vào bằng Chế Độ Khách (`guest_offline`) hoặc rớt mạng tạm thời và gửi tin nhắn ở Chat Thế Giới/Mua Bán, tin nhắn được lưu cục bộ (`LocalStorageChatAdapter`) nhưng không hề hiện lên khung chat nếu Supabase Cloud trả về danh sách tin nhắn cũ (`rows.length > 0`).
   - **Nguyên nhân gốc:** `HybridSupabaseChatAdapter.getMessages()` trả về **chỉ** mảng tin nhắn từ Supabase khi `rows.length > 0`, bỏ qua hoàn toàn các tin nhắn cục bộ chưa/không gửi lên Cloud của tài khoản Khách.
   - **Cách sửa tận gốc:** Gộp danh sách `cloudMsgs` với `LocalStorageChatAdapter.getMessages(channel)`, khử trùng lặp theo `id`, sắp xếp tăng dần theo `ts` và giữ tối đa `80` tin mới nhất.
   - **Kiểm chứng lại trên Chrome:** Mở Chat Toàn Trang (`world`), nhập tin nhắn và bấm gửi → hiển thị ngay lập tức trong `#fcFeed`.

4. **[P1 — Mất vật phẩm khi đầy túi] Nghề Câu Cá (`js/systems/lifeSkills.js` — `resolveFishingCatch()` & `startFishingMiniGame()`):**
   - **Hiện tượng phát hiện khi rà soát chéo Cụm 8:** Các nghề Nấu Ăn (`cookDish`), Khai Khoáng (`gatherFromNode`) và Chạy Hàng (`buyCaravanGood`) đều kiểm tra `canAddItemToBag(P, item)` trước khi phát thưởng, riêng Câu Cá (`resolveFishingCatch`) gọi `addItemToBag(P, item)` mà không kiểm tra kết quả — nếu túi đầy `125/125`, cá hoặc Ngọc Trai Linh Thủy bị mất trắng vào hư không dù hệ thống vẫn báo `"🐟 Câu trúng..."`.
   - **Nguyên nhân gốc:** Thiếu kiểm tra đối xứng `canAddItemToBag` và `MAX_BAG` ở luồng Câu Cá.
   - **Cách sửa tận gốc:** Kiểm tra `(G.P.bag || []).length >= MAX_BAG` ngay khi quăng cần trong `startFishingMiniGame(G)` và kiểm tra `canAddItemToBag(P, item)` trước khi cộng thưởng/báo trúng cá trong `resolveFishingCatch(P)`.
   - **Kiểm chứng lại trên Chrome:** Khi túi đầy `125/125`, `resolveFishingCatch` trả về `{ ok: false, bagFull: true }` và cảnh báo dọn túi; khi còn chỗ câu trúng bình thường.

5. **[P2 — Tương phản WCAG] Huy hiệu Khóa trong Túi Đồ (`css/style.css` — `.xx-badge-lock`):**
   - **Hiện tượng trên Chrome:** Quét tự động `getComputedStyle` phát hiện nhãn `🔒` trên nền đỏ thẫm `rgba(211,47,47,0.9)` kế thừa màu chữ nâu đen `#1D1409`, cho tỷ lệ tương phản `3.65 < 4.5` (không đạt WCAG AA).
   - **Cách sửa tận gốc:** Đặt tường minh `background: #A31616; color: #FFFFFF; border: 1px solid #5C140B;` (tương phản `6.9:1`).
   - **Kiểm chứng lại trên Chrome:** Quét 12 popup PC (`937` text nodes) & 8 popup Mobile (`716` text nodes) đạt **`0` lỗi WCAG**.

6. **[P2 — Tương phản WCAG] Màu bậc thông thạo Truyền Công (`js/systems/skillTeaching.js` — `MASTERY_TIERS`):**
   - **Hiện tượng:** 4 màu nhãn bậc thông thạo (`#b0bec5`, `#69f0ae`, `#4fc3f7`, `#ffd54f`) quá sáng trên nền vàng kem của popup Truyền Công.
   - **Cách sửa tận gốc:** Quy chuẩn về hệ màu tương phản cao của bảng vàng kem (`#3B3328`, `#146630`, `#104B8C`, `#875000`).

---

## 3. CÁC LOGIC CÒN THIẾU ĐÃ TỰ SUY LUẬN & BỔ SUNG

1. **Khóa Độ Kiếp ngay tại nguồn trong `startTribulation(G)` (`js/systems/tribulation.js`):**
   - **Thiếu gì:** Thiếu chốt chặn tầng logic khi nhân vật đang ở trong không gian khép kín (Gia Viên / Sơn Môn / Bí Cảnh).
   - **Căn cứ trong game:** `dau-tu-dai-luc-mo-ta.md` & `plan.md` quy định Độ Kiếp là sự kiện thiên lôi ngoài Đại Lục (có tương tác người chơi thứ 2 tăng `500%` sát thương sét, không cho ẩn vào map riêng né sét).
   - **Logic đã thêm:** Kiểm tra trực tiếp `if (G.inHomestead || G.inSect || G.dungeon)` đầu `startTribulation(G)`, trả về `{ ok: false }` và thông báo yêu cầu ra ngoài Đại Lục.
   - **Kết quả test lại trên Chrome:** PASS ở Cụm 9 (`tribBlockedInHs === true`).

2. **Hợp nhất nguồn tin nhắn Cloud + Local trong `HybridSupabaseChatAdapter.getMessages()` (`js/services/supabaseCloud.js`):**
   - **Thiếu gì:** Tin nhắn cục bộ của Chế Độ Khách hoặc chế độ mất kết nối bị che mất hoàn toàn khi Supabase có dữ liệu.
   - **Căn cứ trong game:** Kiến trúc Hybrid Cloud + Local Fallback trong `js/services/supabaseCloud.js` cho phép người chơi Khách/Offline vẫn sử dụng Chat cục bộ mà không bị mất phản hồi.
   - **Logic đã thêm:** Merge `cloudMsgs` + `localMsgs` theo `id` duy nhất, sắp xếp theo timestamp và cắt ngưỡng `80` dòng.
   - **Kết quả test lại trên Chrome:** PASS ở Cụm 6 (gửi & thấy ngay tin nhắn trên `#fcFeed`).

3. **Bảo vệ chống đầy túi `MAX_BAG = 125` đối xứng cho Nghề Câu Cá (`js/systems/lifeSkills.js`):**
   - **Thiếu gì:** `startFishingMiniGame` và `resolveFishingCatch` không kiểm tra chỗ trống túi như `cookDish`, `gatherFromNode`, `buyCaravanGood`.
   - **Căn cứ trong game:** `MAX_BAG = 125` và hàm chuẩn `canAddItemToBag(P, item)` trong `js/config/items.js` áp dụng xuyên suốt mọi hệ thống sinh vật phẩm.
   - **Logic đã thêm:** Chặn quăng cần khi túi đã kín `125/125` và kiểm tra `canAddItemToBag` trước khi cộng thưởng câu cá.
   - **Kết quả test lại trên Chrome:** PASS ở Cụm 8 (câu cá đủ chỗ OK · đầy `125/125` chặn an toàn không mất cá).

---

## 4. BẰNG CHỨNG KIỂM CHỨNG CUỐI CÙNG `[Đã xác minh]`

Tất cả lệnh kiểm chứng dưới đây đã được chạy lại **sau lần chỉnh sửa cuối cùng**:

1. **Kiểm tra cú pháp JavaScript (`node --check`):**
   - Toàn bộ `js/**/*.js` + `sw.js` + `tests/browser_e2e_full.mjs`: **`87/87` file PASS (`0` lỗi)**.
2. **Kiểm thử E2E trên trình duyệt Chrome thật (`node tests/browser_e2e_full.mjs`):**
   - **Kết quả:** **`10/10` cụm PASS (`failed: 0`)**.
   - `consoleErrors`: **`0`**
   - `pageErrors`: **`0`**
   - `httpErrors` (HTTP `>= 400` / ảnh `404`): **`0`**
   - `failedRequests`: **`0`**
   - Kiểm toán hình ảnh (`naturalWidth === 0`): **`0` ảnh gãy** trên cả PC & Mobile.
   - Kiểm toán tương phản WCAG (`getComputedStyle`):
     - PC `1280×720`: **12/12 popup** (`937` text nodes) → **`0` lỗi WCAG**, **`0` HUD đè**.
     - Mobile ngang `844×390`: **8/8 popup** (`716` text nodes) → **`0` lỗi WCAG**.
3. **Toàn bộ bộ test hồi quy trong `tests/` (`7/7` file PASS):**
   - `tests/browser_e2e_full.mjs`: **PASS (10/10 cụm)**
   - `tests/cluster1_world.overnight.test.mjs`: **`CLUSTER1_OVERNIGHT_TEST_OK`**
   - `tests/cluster2_economy.overnight.test.mjs`: **`CLUSTER2_OVERNIGHT_TEST_OK`**
   - `tests/cluster3_combat_craft.overnight.test.mjs`: **`CLUSTER3_OVERNIGHT_TEST_OK`**
   - `tests/cluster4_social_life.overnight.test.mjs`: **`CLUSTER4_OVERNIGHT_TEST_OK`**
   - `tests/cluster5_state_save.overnight.test.mjs`: **`CLUSTER5_OVERNIGHT_TEST_OK`**
   - `tests/realtime_stress.test.mjs`: **PASS** (`80` người chơi đồng thời, `8000` frame hợp lệ, `400` frame gian lận tiêm vào, bắt giữ `200` vi phạm, thông lượng `128,093 msg/s`).

---

## 5. CÁC ĐIỂM GIỚI HẠN BÊN NGOÀI KHÔNG THỂ TỰ TEST CỤC BỘ

1. **Đăng ký tài khoản mới / Ghi đè dữ liệu trên Supabase Cloud thật:** Luồng Auth `LocalStorageAuthAdapter` (hash PBKDF2, đăng ký, đăng nhập, lưu/tải F5) và giao diện Tab Đăng Ký đã được kiểm chứng chạy thật trên Chrome. Tuy nhiên kịch bản tự động cố ý **không** spam tạo tài khoản ảo hay gọi các hàm SQL RPC ghi dữ liệu lên database Supabase thật để tránh làm bẩn dữ liệu production và tuân thủ ràng buộc không đụng hạ tầng Supabase.
2. **Đa người chơi Realtime giữa 2 thiết bị thật qua Internet:** Đã kiểm chứng logic chống gian lận và tải 80 người chơi đồng thời qua `tests/realtime_stress.test.mjs` (`128,093 msg/s`); việc test 2 điện thoại/PC thật kết nối đồng thời qua Supabase Realtime channel cần thực hiện thủ công bằng 2 tài khoản thật.
3. **Đóng gói APK Android (`mobile/`) & EXE Windows (`desktop/`) / Push GitHub:** Giữ nguyên hiện trạng theo đúng ràng buộc không đụng thư mục build và không push lên GitHub.
