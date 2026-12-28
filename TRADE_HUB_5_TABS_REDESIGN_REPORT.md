# Báo Cáo Tái Thiết Kế Trung Tâm Giao Thương 5 Mục Độc Lập (`v2.16.15` / `dtdl-shell-v76`)

**Ngày phát hành:** 2026-12-28  
**Nhánh phát triển:** `refactor/trade-hub-5-tabs-strict-boundaries` → gộp `--no-ff` vào `main`  
**Phạm vi kiểm soát cách ly:** `0` tệp cấm bị chỉnh sửa (`assets/sprites/**`, `skillVfx*`, `factions.js`, `equipmentSets40.js`, `combat.js`, `skillMechanicsEngine.js`, `serverDungeonSync.js`, `dungeonEngine.js`, `hud.js`, `companion*.js` giữ nguyên 100%).

---

## 1. Nguyên Nhân Gốc Rễ Của Lỗi Chồng Chéo & Nhảy Tab Trước Đây `[Đã xác minh]`

1. **Async Race Condition cướp màn hình trong `js/systems/tradeUI.js`:**
   - Lệnh `await marketService.listListings(...)` ở dòng `64` không kiểm tra `getPageNavToken()` sau khi trả về, khiến thao tác chuyển nhanh sang tab khác bị phản hồi trễ ghi đè ngược về `commerce_market`.
2. **Trùng lặp chức năng mua/bán giữa `Chợ` và `Sạp Hàng`:**
   - `tradeUI.js` gom cả mua đồ của người chơi khác, đăng bán đồ từ Bối Bao, gỡ tin của mình và nhận tiền vào cùng 1 màn hình trong khi `stallSystem.js` cũng mở giao diện bán hàng riêng.
3. **Tab thứ 6 `🤝 Giao Dịch` chồng chéo với Giao Dịch 1-1 ngoài bản đồ:**
   - `getCommerceNavTabs()` trong `js/core/uiManager.js` chứa tab `direct` (`Giao Dịch` với thương nhân AI) gây nhầm lẫn với luồng Giao Dịch 1-1 thật giữa 2 người chơi ngoài bản đồ (`playerInteractionUI.js` → `directTradeUI.js`).
4. **Đấu Giá chưa tách bạch vật phẩm thường phẩm:**
   - `auctionHouse.js` từng đưa nguyên liệu thường (`herb_1000`) vào lô đấu giá hàng ngày và trộn lẫn giao diện vay nợ/cầm đồ.

---

## 2. Kiến Trúc 5 Mục Độc Lập & Ma Trận Phân Quyền Tập Trung

### 2.1. Vỏ Cố Định Chống Nhảy Tab (`js/systems/tradeHubShell.js`)
- Chỉ còn **đúng 5 tab** trong `.dtdl-nav-rail` (cột dọc trái `176px` trên PC, thanh tab ngang cuộn mượt trên Mobile):
  1. `shop` — **🏮 Tụ Bảo Các**: Chỉ mua vật phẩm trực tiếp từ Hệ Thống (Linh Thạch / Kim Cương), nhận ngay vào Bối Bao.
  2. `market` — **⚖️ Chợ Tự Do**: Chỉ hiển thị & mua ngay tin đăng giá cố định của **người chơi khác** (tự động loại tin của chính mình, không có form đăng bán).
  3. `stall` — **🏪 Sạp Hàng**: Chọn vật phẩm không khóa để treo bán giá cố định (hiển thị phí sàn 5% & thực nhận), gỡ hàng của mình và nhận Linh Thạch đã bán.
  4. `commissions` — **📋 Đơn Hàng**: Xem đơn thu mua kèm đối chiếu số lượng đang có trong Bối Bao, giao hàng nhận Linh Thạch, tạo & hủy đơn thu mua cá nhân có khóa ký quỹ.
  5. `auction` — **🏛️ Đấu Giá**: Chỉ đấu giá cạnh tranh theo thời gian cho vật phẩm quý hiếm (`MM:SS` đếm ngược trực tiếp có dọn timer khi đổi tab) + tạo phiên đấu giá cho đồ quý hiếm.
- **Chống nhảy tab tuyệt đối:** Dùng bộ đếm đơn điệu `_activeRenderToken` + `_activeTabId` + danh sách `_activeCleanups` + kiểm tra `ctx.isStale()` trước mọi cập nhật DOM sau `await`; tuyệt đối không gọi `switchTab` ẩn; giữ nguyên `scrollTop` khi thao tác lại trên cùng 1 tab.

### 2.2. Ma Trận Phân Quyền (`js/systems/tradePermissionMatrix.js`) & PostgreSQL Live (`database/migration_033_trade_hub_5tabs_strict_rules.sql`)
- `canBuyFromSystemMall(item, P)`: kiểm tra sản phẩm hợp lệ, trạng thái giới hạn mua và số dư Linh Thạch / Kim Cương.
- `canListOnStall(item, P)`: cho phép nguyên liệu, đan dược, trang bị không khóa; chặn đồ `bound`/`isBound`, `locked`, `equipped`, `isDivineUnique`.
- `canCreateAuction(item, P)`: **chặn tuyệt đối** vật phẩm thường phẩm / rác / nguyên liệu thông thường (`Cỏ Linh Khí Hạ Phẩm`, `Quặng Sắt Thô`, `Đá Cường Hóa`, đồ Phàm/Linh Phẩm thường) với đúng thông báo tiếng Việt:
  > *"Đấu Giá chỉ nhận vật phẩm quý hiếm; vật phẩm thường phẩm vui lòng bán tại Sạp Hàng hoặc giao tại Đơn Hàng."*
- `canFulfillOrder(order, bag)` & `canTradeDirectly1v1(item, P)`: thống nhất toàn bộ điều kiện khóa.
- **`migration_033` đã áp dụng trực tiếp lên Supabase Live (`iogyrqqdibtstzsltgny`)** (0 lệnh `DROP`/`DELETE`/`TRUNCATE`): siết chặt `rpc_market_create_listing` từ chối đồ `bound`/`isBound`/`locked` cả ở dữ liệu gửi lên lẫn món khớp trong `game_saves`, đồng thời đổi đơn vị lỗi sang tiếng Việt đầy đủ (`Linh Thạch Hạ Phẩm`).

### 2.3. Bảo Toàn 100% Giao Dịch 1-1 Ngoài Bản Đồ
- Tab `🤝 Giao Dịch` đã bị gỡ hoàn toàn khỏi Trung Tâm Giao Thương; mọi lời gọi cũ `openMarket('direct')` được điều hướng an toàn sang `Chợ Tự Do`.
- Luồng Giao Dịch 1-1 trực tiếp khi bấm vào người chơi khác ngoài bản đồ (`js/systems/playerInteractionUI.js` → `js/systems/directTradeUI.js`) hoạt động độc lập 100% và dùng chung `canTradeDirectly1v1`.

---

## 3. Kết Quả Kiểm Thử Tự Động & Tự Soi 6 Ảnh Chrome Thực Tế `[Đã xác minh]`

| Hạng mục kiểm thử | Kết quả |
| --- | --- |
| `node --check` toàn bộ `js/**/*.js`, `sw.js`, `scripts/**/*.mjs` | **PASS** (`SYNTAX_ERRORS=0`) |
| `tests/trade_hub_5_tabs_strict_boundaries.test.mjs` (Unit + Chrome CDP PC `1280×720` & Mobile `800×360`) | **PASS 100%** (`0` console errors, `0` page exceptions, `0` HTTP `>= 400`) |
| Stress test chuyển nhanh 7 lần liên tiếp qua 5 tab khi `listListings` async đang chờ | **PASS** (khóa cứng ở `stall`, `0` lần nhảy tab, giữ nguyên `scrollTop`) |
| Tự soi 6 ảnh Chrome (`qa_v21615_1` → `qa_v21615_6`) & sửa dứt điểm lỗi ép chữ dọc ở `Chợ Tự Do` | **PASS** (`0` tràn ngang, `0` viết tắt, `5/5` tab gọn nét trên cả PC & Mobile) |
| Hồi quy `nonclass_590_skills_vfx_audit`, `dungeon_portals_and_companion_vfx_audit`, `dungeon_stones_20pct_loot_and_popup_scroll_audit` | **PASS 100%** |
