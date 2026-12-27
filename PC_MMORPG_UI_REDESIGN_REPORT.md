# Báo Cáo Cải Tổ Giao Diện PC Chuẩn MMORPG Cổ Điển — Phía Bên Phải & Khung Chat Nổi Trong Suốt (`v2.14.5` / `dtdl-shell-v58`)

**Ngày hoàn thành:** 2026-12-27  
**Phiên bản:** `v2.14.5` (`dtdl-shell-v58` / `dtdl-runtime-v22`)  
**Phạm vi áp dụng:** Chỉ kích hoạt trên **PC Desktop màn rộng (`body.mode-pc` ở `@media (min-width: 1024px)`)** — bảo toàn **100%** Bảng Thanh Máu / Nhân Vật góc trên trái, **100%** giao diện Mobile (`800×360`, `390×844`), **0** chỉnh sửa SQL/DB, combat, sprite hay `companion*.js`.

---

## 1. Hạng Mục Đã Thiết Kế & Triển Khai

### 1.1. Phía Bên Phải Màn Hình PC (`css/pc-mmorpg-hud.css`, `js/systems/pcRightHudDock.js`, `js/render/hud.js`, `game.html`)
- **Dẹp thanh 13 icon ngang giữa đỉnh (`#topTools` & `#zoomTools` ẩn sạch trên PC `>= 1024px`):** Giải phóng hoàn toàn tầm nhìn bầu trời phía trên-giữa màn hình trong khi vẫn giữ nguyên DOM/ID cho Mobile & `< 1024px`.
- **Minimap Góc Trên Phải (`196×156px`, `top: 10px; right: 10px`):** Khung viền vàng đồng `#c9a35a`, thanh tiêu đề `22px` rõ ràng hiển thị **Tên Khu Vực** + **tọa độ `(x, y)`**; bấm vào Minimap mở Bản Đồ Lớn (`M / Tab`).
- **Dải Nút Tiện Ích Dọc Bám Sát Cạnh Trái Minimap (`#pcMinimapRail`, cao khớp đúng `156px`):** Gồm `+`, `1.0×`, `−`, `🗺️` (Bản Đồ Lớn), `🔊/🔇` (Âm Thanh), `⚙️` (Cài Đặt) và `🖥` (Chế độ PC/Mobile).
- **Hàng Hoạt Động Gọn Ngay Dưới Minimap (`#pcRightActivityBar`, `top: 172px; right: 10px`):** `🌀 Bí Cảnh`, `⛩️ Sơn Môn`, `⚖️ Chợ`, `⚔️ BXH`, `📜 Quà` kèm nút `▶` thu gọn/mở rộng trong 1 click.
- **Bảng Theo Dõi 2 Tab Cạnh Phải (`#pcRightDock`, `top: 212px; right: 10px; width: 256px`):**
  - 2 tab **`Theo dõi N.Vụ`** (chính tuyến + phụ tuyến + khu vực/tọa độ, click mở chi tiết) | **`Hoạt Động`** (tiến độ Bí Cảnh & Top Cống Hiến, Tổ Đội `X/5`, Sơn Môn & Cắm Cờ) + nút **`◐`** chỉnh độ mờ và nút **`—`** thu gọn thành thẻ **`◀ N.Vụ`** sát mép phải.
  - Dời khung Tổ Đội (`#partyHudBox`) & `💬 Chat Nhóm` trên PC rộng sang gọn dưới thanh khí hậu góc trên trái để **0px chồng lấn** lên `#pcRightDock`.
- **Góc Dưới Phải (`#quickUseBar` + `#pcBottomRightSys`):** Đồng bộ tông **Đen Huyền – Vàng Kim (`rgba(18, 15, 12, 0.84)`, `#c9a35a`)**, gom đầy đủ các nút hệ thống còn lại (`👤 Hồ Sơ`, `🥋 Võ Học`, `🐎 Thú Cưỡi`, `🏪 Sạp`, `🏡 Gia Viên`, `🎣 Câu Cá`, `💖 Gia Đình`, `🤝 Đồng Đội`) kèm nút thu gọn **`»`**, căn ngay ngắn phía trên `#pcHotbar` (`0px` chồng lấn ở cả `1280×720` và `1920×1080`).

### 1.2. Khung Chat MMORPG Nổi Trong Suốt Góc Dưới Trái (`js/systems/chatUI.js`, `css/pc-mmorpg-hud.css`, `game.html`)
- **Vị trí & nền trong suốt thông minh:** Neo góc dưới trái `left: 10px; bottom: 84px; width: 368px` (cách `#pcHotbar` `8–12px`). Nghỉ: nền `rgba(10, 9, 8, 0.24)` thoáng bản đồ, chữ có `text-shadow: 0 1px 2px rgba(0,0,0,0.96)` dễ đọc mọi nền; Hover/Focus: chuyển mượt sang `rgba(14, 12, 10, 0.80)` + viền `#c9a35a`.
- **Thanh cuộn mảnh đặt sát mép trái** + tự cuộn thông minh (chỉ cuộn xuống khi đang ở gần đáy).
- **Nhãn kênh tô màu rõ nét:** `[Thế Giới]` (`#ffd269`), `[Nhóm]` (`#58e6ff` — nối trực tiếp `partyChatSystem.js` giữ nguyên cách ly `partyId`/`myJoinedPartyAt`), `[Sơn Môn]` (`#b794ff`), `[Lân Cận]` (`#f4efe6`), `[Mua Bán]` (`#86efac`), `[Hệ Thống]` (`#ff9c6e`), `[Riêng]` (`#f9a8d4`).
- **Thanh nhập tin & phím nóng chuẩn PC:** Dropdown `#pcChatChannelSelect` + ô nhập `#chatInput` (`Nhấn Enter để chat...`) + cụm nút nhỏ góc phải **`↕`** (3 cỡ chiều cao `144 / 202 / 290px`), **`👁`** (siêu trong suốt / rõ) và **`—`** (thu gọn 1 dòng). Nhấn `Enter` trong game focus ô chat → nhấn `Enter` lần 2 gửi tin & **tự trả focus về Canvas** để `WASD / 1–6 / Space` hoạt động tức thì (`Esc` hủy gõ); thoát 100% XSS.

---

## 2. Kết Quả Kiểm Chứng Thực Tế (Chrome CDP + Soi Ảnh Trực Quan + Hồi Quy Toàn Bộ)

| Hạng mục kiểm chứng | Kết quả thực tế |
|---|---|
| Cú pháp JS/MJS toàn dự án | `SYNTAX_ERR = 0` (`130+` file JS + `sw.js` + `scripts/*.mjs`) |
| Test #1 — Bảo toàn Bảng Máu Góc Trên Trái | Giữ nguyên tuyệt đối `(left: 10, top: 8, 336×118px)` và toàn bộ thanh `HP/MP/TV/Khinh Công/ĐH` |
| Test #2 — Bố cục PC `1280×720` & `1920×1080` | `0px` chồng lấn trên toàn bộ cặp khối (Minimap, Rail dọc, Hàng Hoạt Động, Dock Phải, Party HUD, QuickUse, BottomSys, Hotbar, CompanionBar, Chat); `dockGap = 175px/535px`, `chatGap = 12px/8px` |
| Test #3 — Chat PC Nổi (`Enter`/WASD/XSS/Thu gọn) | `Enter` focus & gửi trả focus Canvas, `WASD` chạy ngay lập tức; `0` `<script>` XSS; `[Thế Giới]` + `[Nhóm]` + `[Tất Cả]` tô màu đúng; 3 cỡ chiều cao `144 / 202 / 290px`, thu gọn Dock & Chat mượt |
| Test #4 — Bảo toàn 100% Mobile (`800×360` & `390×844`) | Toàn bộ khối PC HUD `display: none`; Joystick & `#R` hoạt động nguyên vẹn; `tests/mobile_popups_audit.test.mjs` **48/48 PASS** |
| Hồi quy toàn hệ thống | `unified_class_appearance_facing_fly_mount`, `proactive_ai_vfx_60fps_audit`, `root_fix_walk_mob_tele_banner_clock`, `mobile_popups_audit`, `smart_save_security` **100% PASS (`0` Console/Page/HTTP errors)** |
