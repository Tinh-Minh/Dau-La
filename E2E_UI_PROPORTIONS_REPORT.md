# Báo Cáo Đợt v2.9.4 — Đại Tu Tỉ Lệ & Định Vị UI End-to-End (Strict Layout-Only)

**Phiên bản phát hành:** `v2.9.4` (`shellCache: dtdl-shell-v40`)  
**Ngày hoàn tất:** 25/12/2026  
**Nhánh phát triển:** `feat/e2e-ui-proportions-and-positioning` → gộp về `main`

---

## 1. Xác Nhận Khóa Cứng Phạm Vi (Zero Logic Change Audit — `[Đã xác minh]`)
Đối chiếu trực tiếp `git diff --stat`:
- **`0` file thay đổi trong `database/`** (không tạo/chạy SQL).
- **`0` dòng thay đổi logic nghiệp vụ** trong `supabaseCloud.js`, `smartSaveManager.js`, `realtimeMultiplayer.js`, `combat.js`, `locomotion8Dir.js`, `sectLivingAI.js`, `dungeonPortalScheduler.js`, `playerInteractionSystem.js`, `saveSystem.js`, `game.js`.
- **100% thay đổi thuộc lớp hiển thị & tọa độ HUD thuần túy:**
  - Tạo mới `css/ui-scale-tokens.css` (load đầu tiên trong `game.html`).
  - Tinh chỉnh bố cục/tỉ lệ trong `css/style.css`, `css/hud-jx2.css`, `css/mobile-ui.css`, `css/ui-pages.css`, `css/mobile-popups.css`, `css/personal-hub-unified.css`, `css/inventory-visual.css`.
  - Đồng bộ đúng 2 tọa độ vẽ khung HUD Canvas thuần túy: kích thước Minimap tròn theo `--mm-size` trong `js/render/hud.js` (+4/-1 dòng) và giới hạn chiều cao hộp `Top Cống Hiến` nằm gọn giữa Minimap và cụm chiêu `#R` trong `js/systems/dungeonEngine.js` (+17/-6 dòng).

---

## 2. Những Vấn Đề Hình Học Thực Tế Đã Phát Hiện & Khắc Phục
1. **Hành lang `#dungeonHudBar` bị đè Khung Nhân Vật trên Tablet `1024×768`:** Đổi `#dungeonHudBar` sang khóa cứng hai biên `left: var(--mob-hud-left-w); right: var(--mob-hud-right-w); margin-inline: auto;` trên mọi thiết bị.
2. **Thanh kỹ năng `#pcHotbar` tràn ngang trên Tablet `1024×768`:** Thêm breakpoint `961px–1220px` co tỉ lệ nút `clamp(44px, 4.4vw, 54px)` và cân chỉnh `#worldChat`, `#companionCmdBar`, `#quickUseBar` cách nhau sạch sẽ.
3. **Ô nhập Tên Đăng Nhập bị tràn mép phải `.auth-card` trên PC `1920×1080`:** Bổ sung `box-sizing: border-box` cho `.auth-field input`, căn thẳng hàng tuyệt đối với ô Mật Khẩu và nút bấm.
4. **Cụm dock PC (`#zoomTools`, `#companionCmdBar`, `#quickUseBar`) có thể nổi đè `#worldChat` & `#R` trên Mobile nếu chưa gom vào Drawer:** Khóa cứng ẩn các node này trực tiếp dưới `#ui` khi ở `body.mode-mobile` (chỉ hiện bên trong `#mobileDrawerModules`).
5. **`#partyHudBox` và `Top Cống Hiến` có thể đè xuống Joystick / cụm nút `s5`/`s6`/`Khinh` trên màn `360px` cao:** Chuyển `#partyHudBox` neo gọn góc phải dưới Minimap (Mobile) / dưới Zoom (PC), giới hạn chiều cao tối đa; hộp `Top Cống Hiến` tự giới hạn số dòng theo khoảng trống thực tế phía trên `#R`.
6. **Vòng cung `#R` vs `#worldChat` trên Mobile nhỏ (`667×375`):** Căn lại bán kính hình quạt theo biến `--atk-size`, `--sk-size`, `--sub-size` và `--joy-zone-size` (`clamp(108px, 28dvh, 136px)`), đảm bảo 100% nút tròn 1:1 (`width === height`), mọi nút cách nhau `>= 8px` và `#worldChat` cách cả Joystick lẫn `s3` tối thiểu `>= 10px`.
7. **Tương thích UI Scale (`85% – 115%`):** Chặn trần `max-width: calc(95vw / var(--ui-scale, 1))` và `max-height: calc(92dvh / var(--ui-scale, 1))` để phóng `115%` vẫn không bao giờ tràn mép màn hình.

---

## 3. Ma Trận Kiểm Toán Hình Học Chrome CDP Thật Trên 7 Kích Thước Thiết Bị (`[Đã xác minh]`)

| Kích thước thiết bị | Nhóm thiết bị | Entry Flow (Login + Register) | 6 Vùng HUD (Mở + Bí Cảnh + Tổ Đội) | 17 Popup & Dialog (0 tràn, 0 cuộn lồng, Zero-Flash) | UI Scale 85%–115% | Console / Page / 404 |
|---|---|---:|---:|---:|---:|---:|
| **`667 × 375`** | Mobile Compact Landscape | **PASS** | **PASS** | **17 / 17 PASS** | N/A (Mobile lock 1.0) | **0 / 0 / 0** |
| **`800 × 360`** | Android Phổ Thông Ngang | **PASS** | **PASS** | **17 / 17 PASS** | N/A (Mobile lock 1.0) | **0 / 0 / 0** |
| **`844 × 390`** | Mobile Chuẩn Ngang | **PASS** | **PASS** | **17 / 17 PASS** | N/A (Mobile lock 1.0) | **0 / 0 / 0** |
| **`915 × 412`** | Android Tràn Viền Ngang | **PASS** | **PASS** | **17 / 17 PASS** | N/A (Mobile lock 1.0) | **0 / 0 / 0** |
| **`1024 × 768`** | Tablet Landscape | **PASS** | **PASS** | **17 / 17 PASS** | **PASS** | **0 / 0 / 0** |
| **`1280 × 720`** | Laptop HD | **PASS** | **PASS** | **17 / 17 PASS** | **PASS** | **0 / 0 / 0** |
| **`1920 × 1080`** | PC Full HD | **PASS** | **PASS** | **17 / 17 PASS** | **PASS** | **0 / 0 / 0** |

### Kiểm Chứng Hồi Quy Toàn Hệ Thống (`[Đã xác minh]`)
- `node --check` toàn bộ **179/179** file JS/MJS + `sw.js`: **0 lỗi cú pháp**.
- **32/32** bộ Node Unit Test regression: **100% PASS**.
- `tests/zero_popup_flash.test.mjs`: **4/4 PASS** (`0` nháy chớp, giữ nguyên Persistent Shell & Rail).
- `tests/mobile_popups_audit.test.mjs`: **48/48 PASS** + PC Check PASS.
- `tests/hero_walk_joystick_unified_ui.test.mjs`: **PASS** (Joystick đa chạm 147px + Đánh song song, 7/7 Tab Hub trên 4 cỡ màn hình).
- `tests/browser_mobile_dungeon_bar_and_network.test.mjs`: **PASS** (WCAG AAA `7.18` / `15.56`, `leftGap/rightGap >= 6px`).
- `tests/browser_unified_sect_2ctx.test.mjs`: **3/3 PASS**.
- **Kiểm tra thị giác trực tiếp 10 ảnh chụp Chrome thật** (`800×360` & `1920×1080` cho Đăng Nhập, HUD Bí Cảnh + Tổ Đội, Bối Bao, Sơn Môn, Tương Tác Người Chơi): **PASS 100%**.
