# KẾ HOẠCH ĐÀO SÂU & KỊCH BẢN TỔNG THỂ — "ĐẤU TU ĐẠI LỤC" (`plan.md`)

> **Tầm nhìn cốt lõi:** Biến **"Đấu Tu Đại Lục"** từ một game có *rất nhiều tính năng đã dựng khung* thành một **Thế Giới Tu Tiên Sống Như Đời Thật (Living Xianxia Sandbox)** — nơi **NPC thực sự có ký ức, yêu/ghét, thù/ân, lịch trình sinh hoạt và tự mua bán với nhau**; nơi người chơi có thể **sống trọn đời bằng nghề Luyện Đan, Rèn Binh, Trồng Trọt, Buôn Bán hoặc Tu Tiên Vấn Đạo**, và **mọi giao dịch đều vận hành bằng tiền tệ & cung–cầu thật** chứ không chỉ là nút bấm nhận thưởng.

---

## PHẦN 1: KẾT QUẢ TEST TRỰC TIẾP TRÊN CHROME & CÁC LỖI ĐÃ XỬ LÝ

### 1.1. Lỗi nghiêm trọng nhất đã bắt tận gốc (Mouse Hover Freeze/Crash)
- **Triệu chứng ban đầu:** Đưa chuột vào màn hình game là đơ/giật/crash; đưa chuột ra ngoài lại mượt.
- **Nguyên nhân thực tế bắt được trên Chrome DevTools:**
  1. `js/core/game.js` **quên import `findClickableNpcAt` và `interactWithClickableTarget`** từ `js/systems/story.js` → mỗi khi chuột nằm trong canvas (`!G.pause && !G.D`), `syncAimAndMouse()` ném **`Uncaught ReferenceError: findClickableNpcAt is not defined` ~29 lần/giây** (gần 1.000 lỗi chỉ trong vài giây!), làm đứt giữa chừng hàm `update()` và làm hỏng hoàn toàn tính năng click vào NPC!
  2. Ngoài ra còn có 3 điểm gây nghẽn hiệu năng khi di chuột: `cv.getBoundingClientRect()` gọi lại mỗi sự kiện `pointermove`, `findClickableNpcAt` quét toàn bộ danh sách NPC/quái 60 lần/giây, và ghi đè `cv.style.cursor` liên tục mỗi frame.
- **Đã sửa:** Import đủ 2 hàm từ `story.js`, cache `cachedRect` trong `input.js`, throttle quét hover (`> 2.5px` hoặc `0.12s`), chỉ gán `cv.style.cursor` khi thay đổi, guard `Number.isFinite` trong `drawPCReticle`, expose `window.G = G`.

### 1.2. Các lỗi phụ phát hiện khi chơi thử trên Chrome
| Lỗi phát hiện | Trạng thái | Ghi chú |
|---|---|---|
| `GET /favicon.ico` bị 404 (2 lần) | ✅ Đã sửa | Thêm inline SVG icon trong `index.html`. |
| Chữ tab chưa chọn trên thanh header modal (Kho Đồ, Thuộc Tính, Võ Học, Thú Cưỡi...) mờ trên nền kem | ✅ Đã sửa | Bổ sung `.ui-nav-tab` vào rule theme parchment trong `css/ui-pages.css`. |
| `Kháng Độ Kiếp` hiển thị `-4% sát thương Lôi Kiếp` dễ hiểu nhầm là âm | ✅ Đã sửa | Đổi thành `Giảm 4% ST Lôi Kiếp` trong `profileUI.js`. |
| `window.G` không lộ ra console để kiểm tra `G.getStreamStats()` | ✅ Đã sửa | Gán `window.G = G` trong `game.js`. |
| Streaming map kiểu GTA VI (`mapStreamer.js` + lazy `assetLoader.js`) | ✅ Hoạt động thật | Lúc khởi động chỉ tải **271/906 PNG** (~70% tiết kiệm), vào map tự stream thêm **+26 PNG** của vùng liền kề (Sa Mạc). |
| Modal Bản Đồ (`Tab`) đè lên Võ Học, chưa rõ tiêu đề/nút đóng/chú giải | ⏳ Đưa vào Đợt tối ưu UI | Đề xuất nâng cấp thành bản đồ lục địa có nhãn vùng, đường cầu, vị trí NPC/Địa mạch/Phó bản. |
| Prop/cây thu thập chồng lên đầu NPC (`Tiểu Liên`), `Tháp Chuông Cổ` & tên bãi quái cắt chữ | ⏳ Đưa vào Đợt tối ưu Map | Kiểm tra khoảng cách tối thiểu `minClearance` giữa `GATHER_NODES`, `NPCS`, `BUILDINGS` và cổng thành. |
| Vệt ghép tile (vertical seam) bên phải cổng thành & quầng tím/hồng ở gốc `Cổ Mộc Ngoại Ô` | ⏳ Đưa vào Đợt tối ưu Đồ họa | Rà `tile_grass_1`/`tile_grass_2` border và shadow/alpha sprite prop. |
| Cắt chữ nhẹ ở góc trái HUD (`Huyết Sát...`) và thanh chiêu dưới (`Huyết ...`, `Thuộc ...`) | ⏳ Đưa vào Đợt tối ưu UI | Nới `max-width` nhãn tên phái & dùng tên rút gọn thông minh cho ô kỹ năng. |
| `Sói Chúa Bạch Ngân` spawn sát cổng thành | ⏳ Đưa vào Đợt cân bằng | Tăng bán kính vùng an toàn quanh cổng thành thêm `120–180px` cho quái tinh anh. |

---

## PHẦN 2: CHẨN ĐOÁN ĐỘ SÂU HIỆN TẠI (MẢNG NÀO ĐANG "NÔNG"?)

Dự án hiện có **bộ khung số lượng rất lớn** (10 map `4200×2800`, 23 phái, 300+50 công pháp, 12 cảnh giới/108 cấp, 32 đan lô/5 Thần lô, 108 công thức đan, 24 tính cách, 48 NPC ẩn, 8 phó bản ẩn, 4 nghề an nhàn, Sơn Môn, Gia Viên, Đạo Lữ, Con Cái, Lôi Đài, Chợ/Sạp hàng, Chat, Thánh Thiên Giới).

Tuy nhiên, xét theo mục tiêu **"giống đời sống thật — có yêu/ghét, có sinh hoạt, có kinh doanh tự sản tự tiêu bằng tiền thật"**, hiện có **7 lỗ hổng chiều sâu lớn** cần đào sâu nhất:

1. **NPC có 24 tính cách nhưng chưa có *Ký Ức, Cảm Xúc Dài Hạn & Lịch Trình Sống*:**
   - Hiện `relationship.js` chỉ lưu **1 con số `score` (0→1000)** (chỉ thiên về tăng hảo cảm, **chưa có thanh Ghen Ghét / Thù Hận âm `-1000..0`**, chưa có **Ký ức sự kiện** như *"Ngươi từng cướp sạp của ta / từng cứu ta / từng bán đan giả cho ta / từng phản bội ta"*).
   - Chưa có **mạng lưới quan hệ NPC ↔ NPC**: làm mất lòng sư huynh của Tiểu Nguyệt thì Tiểu Nguyệt cũng lạnh nhạt theo; giúp Thợ Rèn thì bạn rượu của ông ta giảm giá cho bạn!
   - NPC đứng yên một chỗ thay vì có **Lịch trình Ngày/Đêm** (sáng mở sạp/đến xưởng, trưa vào quán trọ ăn uống, chiều tu luyện/ra ngoài hái thuốc, tối về nghỉ).

2. **Kinh tế có Sạp hàng & Chợ nhưng chưa có *Cung–Cầu Động, Đơn Đặt Hàng & Uy Tín Thương Nhân*:**
   - Giá tham chiếu `getMarketPrice` còn gần như **tĩnh** — chưa biến động theo vùng địa lý, thời tiết, chiến sự hay lượng hàng bán ra (ví dụ: bán 20 viên Hồi Huyết Đan liên tục ở Thiên Thành phải làm **giá rớt** vì bão hòa; trong khi ở **Ma Vực / Lôi Vực** đang chiến loạn giá **tăng vọt +50–80%**!).
   - Chưa có **Nhu cầu thật của NPC (NPC Needs)**: NPC bị thương đi tìm mua Hồi Huyết Đan; NPC sắp độ kiếp đi lùng mua Hộ Tâm Đan; NPC đao khách đi săn vũ khí `+5` trở lên!
   - Chưa có **Đơn Đặt Hàng (Custom Commission)** cho người chơi tự luyện đan & tự rèn đồ bán trực tiếp lấy tiền.

3. **Nghề Luyện Đan & Nghề Rèn chưa khép kín thành *Chuỗi Giá Trị Đời Thực*:**
   - **Luyện Đan (`alchemy.js`):** Đan bán ở sạp chưa gắn **chữ ký người luyện (`craftedBy`) + chỉ số thuần khiết + uy tín Đan Sư**. Nếu bán **Phế Đan / Đan Độc** cho NPC, họ uống bị ngộ độc → quay lại chửi, hạ Uy Tín, thậm chí kéo bảo vệ/thách đấu! Ngược lại bán **Thần Đan** → tin đồn lan ra cả vùng, NPC tự tìm tận Gia Viên đặt mua!
   - **Rèn Đồ (`forging.js`):** Mới tập trung vào **Đập Đồ (`+1..+15`)**, chưa có **Rèn Từ Phôi (Tự Chế Tạo Vũ Khí/Giáp từ quặng khai khoáng + gân/huyết yêu thú)** gắn tên người rèn (`forgedBy`: *"Thanh Vân Kiếm — Minh chú tạo"*), chưa có **độ bền & sửa chữa trang bị**, chưa có **mở lò nhận gia công đập đồ thuê cho NPC có trả công + tiền bồi thường nếu đập rớt!**

4. **Thiếu *Đồng Hồ Thế Giới (Ngày/Đêm, Mùa, Thời Tiết & Sự Kiện Sống)*:**
   - Chưa có nhịp sinh học (Bình minh → Trưa → Hoàng hôn → Đêm khuya) và **Lễ Hội / Phiên Chợ Đêm / Đấu Giá Hội định kỳ** để kéo toàn bộ NPC tụ họp, tạo cảm giác thế giới vẫn sống ngay cả khi người chơi chỉ đi dạo uống trà.

5. **Thiếu *Danh Tiếng Giang Hồ, Luật Pháp Thành Trì & Hậu Quả Nhân Quả*:**
   - Chưa tách rõ **Danh Vọng Chính Đạo / Tai Tiếng Tà Đạo / Uy Tín Thương Gia / Danh Hiệu Nghề (Đan Sư, Lò Rèn, Địa Chủ)**.
   - Hành động lừa đảo bán đan giả, quỵt kèo cá cược, PK vô tội hay cướp đồ đều phải có **truy nã, cấm vào chợ, lính gác truy bắt, hoặc Tà Tu mời gia nhập**.

6. **Gia Viên, Nông Trại, Sơn Môn, Đệ Tử & Con Cái còn tách rời khỏi Kinh Tế Chợ:**
   - Nông trại chưa tự **cung cấp nguyên liệu sạch** cho Bếp/Đan Phòng rồi xuất hàng ra Sạp bán.
   - Đệ tử Sơn Môn & Con cái **tự luyện đan** chưa gắn thẳng vào chuỗi **cửa hàng/chi nhánh Sơn Môn** (mở tiệm thuốc/tiệm rèn mang tên Tông Môn để kiếm quỹ cho cả phái!).
   - Chưa có **tình cảm gia đình sâu**: vợ/chồng/con cái phản ứng khi người chơi bỏ đi quá lâu, tặng quà sai ý, hoặc mang chiến lợi phẩm về nhà.

7. **Giao diện Bản Đồ Thế Giới, Thông Tin Nổi & Tối Ưu Tải Tài Nguyên Sâu Hơn:**
   - `mapStreamer.js` đã giảm tải PNG từ **906 → 271**, có thể giảm sâu hơn nữa xuống **~100–130 PNG lúc mở game** (lazy-load 48 chân dung NPC ẩn, bộ vũ khí/icon 23 phái, outfit nam/nữ chưa dùng).
   - Nâng cấp `worldMap.js` thành bản đồ sơn thủy đẹp thật, có đường cầu, địa mạch động, khu chợ, biểu tượng tin đồn & sự kiện nóng.

---

## PHẦN 3: KẾ HOẠCH ĐÀO SÂU THEO 6 TRỤ CỘT (LIVING XIANXIA SANDBOX)

### Trụ cột 1 — Bộ Não Xã Hội Cho NPC (`npcMemory.js` & `npcSocialGraph.js` mới)
- Mở rộng `relationship` từ `0..1000` thành **`-1000..+1000`** với 8 bậc:
  `Cừu Địch (-1000..-600)` · `Oán Ghét (-599..-300)` · `Khó Chịu (-299..-100)` · `Xa Lạ (-99..99)` · `Quen Biết (100..299)` · `Thân Thiết (300..599)` · `Tri Kỷ (600..899)` · `Tâm Đầu Ý Hợp (900..1000)`.
- **Ký ức sự kiện (Memory Log):** lưu 10–15 sự kiện gần nhất với người chơi (`saved_life`, `sold_poison_pill`, `sold_divine_pill`, `haggle_insult`, `helped_quest`, `cheated_trade`, `defeated_in_duel`, `married_friend`, `murdered_ally`, `gift_loved`, `gift_hated`). NPC **nhắc lại đúng sự kiện đó** khi trò chuyện!
- **Mạng lưới NPC ↔ NPC (`npcSocialGraph`):** Gắn mỗi NPC với 2–4 mối quan hệ (`bạn thân`, `sư phụ/đệ tử`, `người yêu`, `kẻ thù`, `đối tác làm ăn`). Thay đổi hảo cảm với A sẽ **lan truyền ±15–30%** sang người thân/kẻ thù của A.
- **Lịch trình sinh hoạt Ngày/Đêm (`worldClock.js`):** 1 ngày trong game ≈ 24 phút thực (hoặc tùy chỉnh). NPC tự di chuyển giữa *Nhà/Quán Trọ → Chợ/Xưởng → Địa điểm tu luyện/Bến sông → Về nghỉ*.

### Trụ cột 2 — Kinh Tế Cung–Cầu Thật & Đơn Đặt Hàng (`economyEngine.js` mới)
- **Giá động theo 10 khu vực + Cung–Cầu + Sự kiện:**
  - Mỗi khu vực có hệ số khan hiếm riêng (vd: *Thủy Động* thừa cá/linh thủy nhưng thiếu quặng hỏa; *Sa Mạc* khát nước/đan hồi phục nhưng giàu cổ vật; *Băng Vực* chuộng đan hỏa/lò rèn).
  - Người chơi bán ồ ạt 1 loại hàng tại cùng 1 thành → cung vượt cầu → giá giảm dần tới `-40%` (tự hồi theo thời gian).
- **Nhu cầu NPC động (`npcNeeds`):** Mỗi NPC lang thang/thành thị có trạng thái ngẫu nhiên (đang *trúng độc*, *chấn thương*, *kẹt bình cảnh*, *thiếu vũ khí*, *đói bụng*, *tìm quà tặng người thương*). Khi đi ngang sạp của bạn, **AI ưu tiên mua đúng thứ họ đang cần và sẵn sàng trả giá cao `+15%..+45%`!**
- **Bảng Đơn Đặt Hàng (`commissionBoard.js` mới):**
  - *Đơn Luyện Đan:* NPC đặt 3 viên Hồi Huyết Đan **tối thiểu Thượng Phẩm** hoặc 1 viên **Hộ Tâm Đan có Đan Văn**, hạn 1 ngày game, đặt cọc 30%, giao đúng hạn tăng Uy Tín Đan Sư + thưởng hậu!
  - *Đơn Rèn Binh / Đập Đồ Thuê:* NPC gửi vũ khí kèm nguyên liệu, thuê bạn rèn/đập lên `+7`. Làm hỏng → phải đền hoặc mất uy tín; đập thành công kèm ánh quang đẹp → thưởng lớn + tiếng tăm lan xa!
  - *Đơn Nông Sản / Ẩm Thực / Hộ Tống Hàng:* Kết nối trực tiếp Nông Trại + Bếp + Thương Đội.

### Trụ cột 3 — Chế Tác Rèn Binh, Sửa Chữa & Thương Hiệu Cá Nhân
- Bổ sung vào **`forging.js`**:
  - **Tự Chế Tạo Trang Bị (Crafting from Blueprints):** Từ `quặng khai khoáng` + `gỗ linh` + `yêu đan/da thú` → rèn ra vũ khí/giáp mang **tên người rèn (`craftedBy`) + chỉ số ngẫu nhiên + dòng ẩn (Thần Binh phẩm)**.
  - **Độ bền (`durability`) & Dịch vụ Mài/Sửa Đồ:** Đánh nhau & độ kiếp hao mòn vũ khí/giáp → mở sạp thợ rèn sửa thuê hoặc tự sửa.
  - **Uy Tín Đan Sư & Thợ Rèn (`reputation.alchemy`, `reputation.forging`, `reputation.merchant`):** Càng cao thì khách NPC càng tin tưởng, ít mặc cả hơn, dám đặt hàng phẩm Sử Thi / Cấp Thần.
- Bổ sung vào **`alchemy.js`**:
  - **Thương hiệu & Hậu quả chất lượng đan:** Đan tự luyện gắn `craftedBy`, `purity`, `hasDefect`. Bán đan dở/đan độc cho NPC → NPC bị trúng độc, quay lại **tố cáo, tụt Uy Tín, cấm sạp 5 phút hoặc kéo người đánh**! Bán đan Cực Phẩm/Thần Đan → NPC **giới thiệu bạn bè tới mua**.

### Trụ cột 4 — Đấu Giá Hội, Cầm Đồ, Cho Vay & Tin Đồn Toàn Đại Lục
- **Đấu Giá Hội định kỳ tại Tụ Bảo Các (`auctionHouse.js` mới):** Cứ mỗi chu kỳ ngày game mở 1 phiên đấu giá các món quý (công pháp hiếm, Đan Lô Sử Thi, thú cưỡi, vật phẩm người chơi ký gửi). NPC giàu có (theo tính cách *Hào Phóng*, *Tham Lam*, *Kiêu Ngạo*) trực tiếp **trả giá tranh giành** theo thời gian thực!
- **Tiệm Cầm Đồ & Quỹ Vay/Trả Góp:** Kẹt tiền mở tiệm hay mua đất? Có thể cầm trang bị hoặc vay ở Tụ Bảo Các có lãi suất & hạn trả (quá hạn sẽ bị đòi nợ/trừ uy tín/truy nã!).
- **Hệ thống Tin Đồn (`rumorEngine.js`):** Khi người chơi làm việc lớn (nhặt 1 trong 5 Đan Lô Cấp Thần, ngộ ra 50 bộ Thần Thánh, bán 10 viên Phế Đan lừa đảo, thắng 5 trận Lôi Đài, kết Đạo Lữ...), NPC ở các thành **tự bàn tán** và thái độ thay đổi thật.

### Trụ cột 5 — Chiều Sâu Đời Sống Sơn Môn, Gia Viên, Đệ Tử & Gia Đình
- **Cửa Hàng Sơn Môn:** Đệ tử luyện đan/rèn đồ/trồng thuốc tự **đổ hàng về kho Tông Môn**, mở quầy bán hàng tự động cho NPC qua đường → tiền chảy vào quỹ Tông Môn.
- **Tình cảm Gia Đình & Đệ Tử sống động:**
  - Con cái & Đạo Lữ có thanh tâm trạng, sở thích ăn uống/học võ, sự kiện ngẫu nhiên (*"Con muốn đi xem Lôi Đài"*, *"Đạo lữ nhờ hái Băng Tâm Liên"*).
  - Đệ tử **tự xin rời phái nếu bị bỏ đói/đối xử tệ**, hoặc **trung thành tử chiến bảo vệ Sơn Môn** nếu được đối đãi tốt.
  - Đệ tử tính cách *Âm Hiểm/Tham Lam* có nguy cơ **trộm đan dược/lộ bí kíp** nếu không quản lý chặt!

### Trụ cột 6 — Tối Ưu Đồ Họa, UI Bản Đồ & Streaming Sâu Hơn
- **Tinh chỉnh `assetLoader.js`:** Hạ lượng tải khởi đầu từ **271 PNG → ~110 PNG** (chuyển 48 chân dung NPC ẩn, bộ icon 23 phái, outfit chưa mặc, anim mount chưa sở hữu sang tải lười khi cần).
- **Làm lại `worldMap.js`:** Hiển thị bản đồ sơn thủy đẹp, rõ nút đóng/tiêu đề/chú giải, biểu tượng **giá cả nóng từng thành** (vd: *"Sa Mạc đang khát Hồi Huyết Đan +55%!"*), vị trí Địa mạch hoang dã, Phó bản ẩn, Phiên đấu giá.
- **Dọn chồng lấn cảnh quan:** Tự động đẩy `GATHER_NODES` cách NPC & công trình tối thiểu `90px`, thêm viền tối (`strokeText`) cho nhãn chữ trên nền đá sáng, xử lý quầng tím `Cổ Mộc Ngoại Ô`, tăng vùng cấm spawn quái tinh anh quanh cổng thành.

---

## PHẦN 4: KỊCH BẢN TỔNG THỂ XUYÊN SUỐT TOÀN BỘ MỌI TÍNH NĂNG TRONG GAME

> Kịch bản **"Từ Kẻ Vô Danh Ven Sông Đến Chí Tôn Vạn Đạo"** — đi qua **100% mọi hệ thống** trong dự án (không bỏ sót bất kỳ cơ chế nào), chia làm **10 Hồi liền mạch**. Mỗi hồi gắn chặt **Tu Luyện + Xã Hội NPC + Kinh Doanh + Đời Sống**.

### Hồi 0 — Khởi Nguyên Phàm Trần (Tạo nhân vật · 23 Phái · Streaming · Điều khiển PC/Mobile)
- Người chơi đăng ký/đăng nhập tài khoản (`authService` tách riêng dữ liệu & định danh Thiên Phú Luyện Đan theo `accountId`), chọn **1 trong 23 môn phái** (ngoại hình nam/nữ liền mạch + vũ khí phái riêng), đặt tên.
- Game khởi động nhẹ nhờ **streaming map kiểu GTA VI** (chỉ tải sprite cốt lõi + Thảo Nguyên & vùng kề dự đoán).
- Làm quen **2 chế độ điều khiển PC (`WASD` + nhắm chuột) / Mobile (joystick + kéo nút chiêu + ô hủy chiêu)**, zoom mượt `0.1x–3.0x` (có LOD chống lag).
- Bước ra khỏi Quán Trọ gặp **Mộc Lão** & **Tiểu Nguyệt**: lần đầu tiếp xúc cơ chế **24 tính cách NPC** (một người điềm đạm, một người hào phóng) và **ký ức đầu tiên** được ghi vào hồ sơ xã hội.

### Hồi 1 — Lập Thân Ở Thiên Thành (Nghề An Nhàn · Hảo Cảm · Chợ Trời · Bày Sạp)
- Túi còn rỗng, **quái thường rơi rất ít Linh Thạch** → người chơi buộc phải sống như người thật:
  - Ra bờ sông **Câu Cá**, vào rừng **Khai Khoáng & Đốn Củi**, hái thảo dược, về Quán Thanh Vân **Nấu Ăn** (`lifeSkills.js`).
  - Luyện dần kỹ năng **Thương Nhân Chạy Hàng**, xem **bảng giá động từng vùng** để mua rẻ bán đắt.
- Bày **Sạp Hàng tại Khu Chợ Trời Thiên Thành**: NPC mang 24 tính cách (kẻ *Keo Kiệt* ép giá `0.72×`, kẻ *Ngây Thơ* mua cao `1.18×`, kẻ *Đa Nghi* sợ hàng giả) tự tiến lại xem, mặc cả, mua hoặc bỏ đi.
- Dùng tiền **mua quà tặng đúng sở thích** để tăng hảo cảm với **Chưởng Quầy Tụ Bảo Các** (đạt *Thân Thiết* giảm giá 10%), **Bác Nông Dân**, **Thợ Rèn**, **Đan Sư** — đồng thời thử **lỡ lời / tặng đồ rác** cho 1 NPC *Nóng Nảy* để trải nghiệm **ghét bỏ, nhớ thù & bị thách đấu ngay tại chỗ!**

### Hồi 2 — Cánh Cửa Tu Luyện (15/6–7 Kỹ Năng · 300 Công Pháp · Căn Cốt · Thú Cưỡi · Địa Mạch)
- Bắt đầu học võ học từ **300 Công Pháp rải rác** (nhận thưởng nhiệm vụ NPC đúng tỷ lệ **40% công pháp / 60% tài nguyên**).
- Tự sắp xếp trong giới hạn cứng **học tối đa 15 kỹ năng (chủ động + bị động)**, kéo ra thanh chiến đấu **6–7 ô** với animation & tầm chiêu khác biệt theo từng phái.
- **Nhánh rủi ro Căn Cốt:** Người chơi lỡ ham học công pháp khắc hệ/tà đạo → dính debuff **Thương Tổn Căn Cốt** (hồ sơ & thanh trạng thái báo đỏ, đan thường/cao uống không khỏi!). Phải tìm **Đan phẩm Sử Thi hoặc Cấp Thần** mới chữa tận gốc; nếu liều bấm hủy công pháp để học lại sẽ bị **tụt thẳng 1 Đại Cảnh Giới**.
- Mua & thuần hóa **Thú Cưỡi** (trong 10 loài: 5 đất chạy nhún/phi, 5 trời vỗ cánh/uốn lượn bay vượt sông nhưng cấm hạ cánh trên nước).
- Chiếm giữ **Địa Mạch**: thiền tại Địa Mạch thành (`+50%` tu vi, không giới hạn người), sau đó mạo hiểm ra **Địa Mạch Hoang Dã** (`+200%`, đứng trụ **30 giây liên tục**, có địch vào vòng thì tạm dừng tranh đoạt, giới hạn tối đa **5 người**).

### Hồi 3 — Nghề Đan & Nghề Rèn Lập Nghiệp (32 Đan Lô · 5 Thần Lô · 108 Công Thức · Đập Đồ `+1..+15`)
- Tới **Đan Đường** thử vận mệnh **Thiên Phú Luyện Đan** (cố định vĩnh viễn theo `accountId`, không reset gian lận được):
  - Nếu là Chiến Sĩ cố luyện không có thiên phú → ra **Phế Đan / Đan Độc** tệ hơn đan chợ! Nếu đem Phế Đan lừa bán cho NPC → NPC trúng độc, quay lại tố cáo, tụt uy tín & bị căm ghét!
  - Nếu có Thiên Phú Luyện Đan & rèn luyện chỉ số → kích hoạt **Buff Thiên Phú Đan Đế**, luyện ra **Thượng/Cực/Thần Đan (có Đan Văn)** + nhận **Đơn Đặt Hàng** từ NPC giàu có khắp thành.
- Săn **108 Công thức Đan dược** từ mọi hoạt động (Thường `10%`, Cấp Cao `5%`, Sử Thi `2%`, Cấp Thần `1%` — phẩm Cấp Thần rơi xong khóa toàn cục `22–44 giờ`).
- Sưu tầm **32 Đan Lô (4 phẩm)**, bày bán/mua bán Đan Lô với cả NPC lẫn người chơi qua chợ; săn lùng manh mối **5 Đan Lô Cấp Thần duy nhất toàn server** trong `WorldGlobalRegistry`.
- Tới **Lò Rèn Thần Binh**: **chế tạo phôi vũ khí/giáp** mang tên mình (`craftedBy`), nhận **đơn gia công rèn thuê**, và **đập đồ `+1 → +15`** dùng Đá Cường Hóa + Bùa Bảo Hộ để khoe **hào quang 5 bậc** rực rỡ trên nhân vật; rao bán món thần binh lên **Chat Thế Giới** & **Giao Dịch 2 bên nguyên tử** (không bug nhân bản đồ).

### Hồi 4 — Gia Viên Ven Sông, Nông Trại & An Nhàn Điền Viên (Mua Đất · Xây Nhà · Trồng Trọt)
- Dành dụm tiền từ kinh doanh/luyện đan/rèn đồ đến gặp **Quan Địa Chính** **mua đất ven sông** (3 cỡ đất), **xây & nâng cấp nhà 4 cấp** (*Thảo Lư → Tụ Linh Tiên Phủ*).
- Mở **Nông Trại** trồng 9 loại linh thảo/hoa quả tính thời gian thực (4 giai đoạn lớn, tưới nước tăng tốc 30%), nuôi **Gà Linh / Cá Koi**.
- Mở khóa **Bếp, Lò Rèn, Lò Đan tại gia**: thu hoạch dược liệu sạch → tự luyện đan/nấu tiệc → đem ra chợ bán hoặc tặng tăng hảo cảm NPC → khép kín **chuỗi kinh tế điền viên**.

### Hồi 5 — Giang Hồ Bất Ổn: 10 Khu Vực, 48 NPC Ẩn, 50 Bộ Thần Thánh & Lôi Đài
- Dùng **Truyền Tống Trận** di chuyển giữa các thành khắp **10 khu vực** (`4200×2800` mỗi map, qua **13 cây cầu** ngăn khe núi sâu, mang theo đồng đội/đệ tử không kẹt tọa độ), tận hưởng **streaming map mượt mà**.
- Gặp gỡ **48 NPC ẩn thế** (40 hạ giới, 8 thiên giới): giải câu đố, tặng đúng món họ thích, tỷ thí luận võ để làm **nhiệm vụ ẩn**; săn cơ hội **10% nhận công pháp hiếm duy nhất 1 lần toàn game** (tặng xong khóa vĩnh viễn!).
- Khám phá **50 Công Pháp Độc Quyền (Phẩm Thần Thánh)** tỷ lệ rơi **`1%`** từ mọi hoạt động; mỗi khi rơi ra 1 bộ, `WorldGlobalRegistry` **khóa ngẫu nhiên `22–44 giờ`** rồi mới mở rơi lại!
- Lên **Lôi Đài Tỉ Thí**: tự lên đài so tài với cao thủ (xây dựng danh tiếng võ học, tạo ra đối thủ/ân oán với NPC bại trận) hoặc đứng dưới đài **xem cao thủ PK thật & đặt cược** theo tỷ lệ động.
- Bị NPC *Âm Hiểm / Tham Lam* phục kích ngoài thành lúc suy yếu; được NPC *Chính Nghĩa* từng được giúp lao ra cứu nguy! *(Lưu ý: yêu thú luôn bị Hộ Thành Trận đẩy lùi ngoài thành).*

### Hồi 6 — Khai Sơn Lập Phái & Đời Sống Tông Môn (Sơn Môn · Chiêu Sinh · Kinh Doanh Phái)
- Đủ thực lực (**Kim Đan Kỳ 19+** hoặc giàu có **1.500 LT / Thương Nhân Cấp 3**) lên đỉnh Linh Sơn **Khai Sơn Lập Phái** (`2800×2000`).
- Xây & nâng cấp 5 công trình (*Đại Môn, Tông Chủ Đại Điện, Tàng Kinh Các, Luyện Võ Trường, Dược Viên*) từ Cấp 1→5 (tối đa 25 đệ tử).
- **NPC tự tìm đến xin gia nhập** với 5 phẩm chất (*Phàm → Thánh*) và 24 tính cách khác nhau: tuyển người trung thành, đề phòng kẻ *Âm Hiểm/Tham Lam* có thể phản bội hoặc trộm đồ!
- Phân công đệ tử trồng thuốc, canh gác, đi lịch luyện mang về tài nguyên và cung ứng hàng hóa cho **quầy buôn bán của Sơn Môn**.

### Hồi 7 — Nhân Duyên, Con Cái, Treo Máy Tự Train & Đạo Luyện Đan 3 Bước
- Đạt **Hảo Cảm ≥ 900** (Tâm Đầu Ý Hợp) với NPC yêu thích + Nhà Cấp 2+ → **Kết Đạo Lữ** (cưới hỏi, ghi nhận tin đồn toàn thành!).
- **Sinh tối đa 3 người con**, kế thừa/đột biến huyết mạch, nuôi lớn qua 3 giai đoạn (*Ấu Thơ → Thiếu Niên → Trưởng Thành*) tại sân Gia Viên.
- **Truyền Dạy Võ Công** cho Đệ tử & Con cái:
  - Dạy các chiêu bình thường & bí kíp từ 300 bộ → họ tăng độ thông thạo và **tung đúng chiêu + VFX đã dạy trong trận chiến thật!**
  - **Cố truyền 1 trong 50 bộ Thần Thánh** → bị chặn ngay với thông báo **`"Không đủ tư cách để học"`**.
- **Treo máy tự train:** Đem tối đa 2 đệ tử/con cái theo ra bãi quái, ra lệnh tấn công → đệ tử/con tự đánh quái lên Tu Vi.
- **Đi học Luyện Đan bắt buộc 3 bước:** muốn đệ tử/con luyện đan phụ giúp phải **① đóng tiền học phí + ② tốn tiền/nguyên liệu + ③ mua Đan Lô riêng** cho họ!

### Hồi 8 — 8 Phó Bản Ẩn & Đại Thiên Kiếp Sinh Tử (`+500%` Liên Đới)
- Càn quét **8 Phó Bản Ẩn** (có cơ chế, va chạm, boss và rương báu riêng) để hoàn thiện trang bị Thiên/Thần Phẩm, săn công thức Cấp Thần & giải trừ Căn Cốt bị thương.
- Khi đủ Tu Vi tại bất kỳ nơi nào ngoài thành an toàn, **khởi động Độ Kiếp** (không còn bãi cố định!):
  - **Kịch tính xã hội đỉnh điểm:** Nếu kẻ thù/kẻ ghen ghét/NPC hiếu chiến (hoặc quái bị dụ) là **người thứ 2 bước vào vùng Lôi Vực `340px`**, sát thương sét lập tức **tăng `+500%`**!
  - **Bất kỳ ai đứng trúng tia sét** (dù không phải người đột phá) đều **mất máu y hệt người độ kiếp** — có thể dùng mưu lôi kẻ thù vào vòng sét hoặc nhờ đồng minh/đạo lữ canh ngoài vòng hộ pháp!

### Hồi 9 — Bá Chủ Hạ Giới & Phi Thăng Thánh Thiên Giới
- Chạm đỉnh **Độ Kiếp Kỳ tầng 9 (Cấp 81)** → kích hoạt **9 đợt Cửu Tiêu Thần Lôi Phi Thăng** (đột phá 81 → 82), vầng sáng 4 bậc quanh người tỏa hào quang Chân Tiên.
- Bước qua Cổng Phi Thăng lên **Thánh Thiên Giới** (`4200×2800`, địa mạch tiên khí `+400%`): gặp **8 NPC ẩn Thiên Giới** & **6 Vị Thần siêu cường** (*Thiên Đế, Lôi Thần, Hỏa Thần, Băng Thần, Chiến Thần, Đan Thần*).
- Tiếp tục tu luyện tới đỉnh **Đại La Kim Tiên (Cấp 108)**, thử thách các vị Thần, giao thương thần vật tại **Đấu Giá Hội liên giới**, truyền lại cơ nghiệp **Sơn Môn + Gia Viên + Con Cái (Phó Tông Chủ)** và lưu danh huyền thoại trong `WorldGlobalRegistry`.

---

## PHẦN 5: LỘ TRÌNH TRIỂN KHAI ĐỀ XUẤT (ĐỂ BẠN DUYỆT TỪNG ĐỢT)

| Đợt | Trọng tâm | File tạo mới / chỉnh sửa chính | Mức ưu tiên |
|---|---|---|---|
| **Đợt 1** | **Dọn sạch lỗi UI/Map phát hiện trên Chrome** (chồng lấn prop/NPC, quầng tím Cổ Mộc, cắt chữ HUD, làm đẹp `worldMap.js`, hạ tải PNG khởi đầu `271 → ~110`) | `worldMap.js`, `lifeSkills.js`, `renderer.js`, `hud.js`, `assetLoader.js`, `enemy.js` | **P0 (Làm ngay)** |
| **Đợt 2** | **Ký Ức, Yêu/Ghét (`-1000..+1000`), Quan Hệ NPC↔NPC & Lịch Trình Ngày/Đêm** | `npcMemory.js` (mới), `worldClock.js` (mới), `relationship.js`, `npcPersonality.js`, `saveSystem.js` | **P1 (Linh hồn thế giới)** |
| **Đợt 3** | **Kinh Tế Cung–Cầu Động, Nhu Cầu NPC & Bảng Đơn Đặt Hàng (Đan/Rèn/Nông/Ẩm Thực)** | `economyEngine.js` (mới), `commissionBoard.js` (mới), `stallSystem.js`, `tradeUI.js`, `items.js` | **P1 (Đời sống kinh doanh)** |
| **Đợt 4** | **Rèn Từ Phôi, Độ Bền/Sửa Đồ, Thương Hiệu `craftedBy` & Hậu Quả Bán Phế Đan** | `forging.js`, `alchemy.js`, `stallSystem.js`, `rumorEngine.js` (mới) | **P1 (Khép kín nghề)** |
| **Đợt 5** | **Đấu Giá Hội Tụ Bảo Các, Cầm Đồ/Vay Nợ & Hệ Thống Danh Tiếng/Truy Nã** | `auctionHouse.js` (mới), `story.js`, `marketService.js`, `profileUI.js` | **P2 (Thương trường sống)** |
| **Đợt 6** | **Cửa Hàng Sơn Môn, Tâm Trạng Gia Đình & Hoàn Thiện Luồng Kịch Bản Hồi 0–9** | `sectSystem.js`, `familySystem.js`, `companionTrain.js`, `companionAlchemy.js` | **P2 (Gắn kết trọn đời)** |

> **Quy tắc kiểm thử mỗi đợt:** Mọi thay đổi đều kiểm tra `node --check`, chơi thử trực tiếp trên Chrome (`http://localhost:8080`), đối chiếu Console 0 lỗi, và ghi nhật ký đầy đủ vào `dau-tu-dai-luc-mo-ta.md`.

