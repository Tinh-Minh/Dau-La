# Báo Cáo Đồng Nhất 100% Tạo Hình Class, Chuẩn Hóa Hướng Mặt, Tách Khung Alpha-Valley & Đại Tu Khinh Công / Cưỡi Thú (`v2.14.4` / `dtdl-shell-v57`)

**Ngày hoàn thành:** 2026-12-27  
**Phiên bản:** `v2.14.4` (`dtdl-shell-v57` / `dtdl-runtime-v22`)  
**Nguyên tắc bắt buộc:** 100% Root-Cause Fix (Zero Band-Aids), Single Source of Truth cho 46/46 tạo hình (`23 Môn Phái × Nam/Nữ`) & `10/10` Thú Cưỡi, **`0` chỉnh sửa bố cục UI/HUD/CSS (`css/*.css`), `0` chỉnh sửa SQL/DB, `0` chỉnh sửa `companion*.js` / `skillVfxEngine.js` / `skillLoadout.js` (`FORBIDDEN_FILES_COUNT = 0`)**.

---

## 1. Bảng Kiểm Kê & Thống Nhất Toàn Bộ Vị Trí Hiển Thị Ảnh Nhân Vật Về 1 Nguồn Duy Nhất (`characterAppearanceRegistry.js`)

Trước bản vá, hệ thống bị phân mảnh bởi biến `G.appearance?.sprite` (từ bảng `APPEARANCES` 8 ngoại hình cũ ở Quán Trọ) và fallback `outfit_*` nằm rải rác ở 9 file, khiến nhân vật dễ bị lệch tạo hình giữa đi bộ, bay Khinh Công, cưỡi thú, HUD và Hành Trang/Hồ Sơ. Toàn bộ đã được khóa cứng về duy nhất **`getCanonicalCharacterAppearance(classId, gender)`** (`appearanceKey = "${classId}:${gender}"`):

| # | Vị trí hiển thị trong game | File & hàm đã thống nhất | Trạng thái sau bản vá |
|---|---|---|---|
| 1 | Canvas World — Nhân vật chính (`idle`, `walk`, `attack`, `fly`, `mount`, `meditate`, `spectator`) | `js/render/renderer.js`, `js/render/unifiedCharacterRenderer.js`, `js/render/hero8DirRenderer.js` | Dùng 100% `getCanonicalCharacterAppearance` + `normalizedSheet` (xóa hoàn toàn `G.appearance?.sprite` & cấm fallback `khinh_cong_*`) |
| 2 | Canvas World — Người chơi khác (Realtime Multiplayer) | `js/render/renderer.js`, `js/services/realtimeMultiplayer.js` (`buildAppearanceSnapshot`) | Gửi & vẽ đúng `getCanonicalLocalPlayerAppearance(G).showcaseKey`, đồng nhất 100% khi đi/bay/cưỡi thú |
| 3 | Màn Tạo Nhân Vật (23 thẻ + sân khấu Nam/Nữ) | `js/core/game.js` (`showTitleMenu`) | 100% `getCanonicalCharacterAppearance(s.id, creatorGender).showcasePath` |
| 4 | Màn Chọn Nhân Vật (3 ô Slot) | `js/core/game.js` (`showPostLoginScreen`, `loadSlotData`) | Xóa bỏ nhánh ghi đè `APPEARANCES[slotChar.appearanceIdx]`, ép `G.appearance = null; G.appearanceIdx = -1` kể cả với save cũ |
| 5 | HUD Avatar góc trên trái (PC & Mobile) | `js/render/hud.js` (`drawHUD` Mobile & PC) | Dùng `getCanonicalLocalPlayerAppearance(G)` + `getCanonicalAvatarCropRect` (cắt phần đầu–vai chuẩn) + fallback tự trích Frame `0` từ `normalizedSheet` |
| 6 | Popup Hành Trang / Bối Bao (Paper-Doll) | `js/systems/inventoryUI.js` (`renderVisualInventory`), `js/systems/shopBag.js` (`renderBag`) | Xóa `G.appearance?.sprite` và xóa lớp dán vũ khí giả `xx-wpn-img`, khóa đúng `canonicalApp.showcasePath` & `data-appearance-key` |
| 7 | Popup Nhân Vật / Thuộc Tính | `js/systems/profileUI.js` (`openProfile`) | Xóa `G.appearance?.sprite`, khóa đúng `canonicalApp.showcasePath` & `data-appearance-key` |
| 8 | Popup Đột Phá Cảnh Giới | `js/systems/cultivation.js` (`openBreakthroughHub`) | Khóa đúng `getCanonicalLocalPlayerAppearance(G).showcasePath` & `data-appearance-key` |
| 9 | Popup Soi / Tương Tác Người Chơi Khác | `js/systems/playerInteractionUI.js` | Dùng `getCanonicalRemotePlayerAppearance(rp).showcasePath` & `data-appearance-key` |
| 10 | Tủ Đồ Quán Trọ (`openAppearancePicker`) & `getPlayerOutfitSprite` | `js/systems/shopBag.js`, `js/core/assetLoader.js` | Chỉ cho đổi giữa 2 tạo hình chuẩn **Nam ↔ Nữ** của đúng Môn Phái đang chơi, xóa vĩnh viễn tùy chọn đè 8 sprite cũ |

*(Ghi chú kiểm toán: Tổ Đội `#partyHudBox`, Giao Dịch 1-1 `directTradeUI.js` và Sơn Môn `openWorldSect.js` hiện chỉ hiển thị tên/thanh máu hoặc biểu tượng công trình/đệ tử, không vẽ chân dung nhân vật nên giữ nguyên `0` thay đổi bố cục theo lệnh cấm sửa UI/CSS.)*

---

## 2. Bảng Kiểm Toán `nativeFacing` Cho Đủ 23 Môn Phái (`46/46` Bộ) & `10/10` Thú Cưỡi

Toàn bộ 46 bộ tạo hình (`23 phái × Nam & Nữ`) và 18 ảnh thú cưỡi (`10 mount_* + 8 anim_mount_*`) đã được dựng ảnh đối chiếu trực quan và kiểm toán từng khung `F0/F1/F2/F3`:

- **Nhóm 9 bộ tạo hình có khung vẽ gốc quay TRÁI (`'left'`) — đã đăng ký tường minh trong `CHARACTER_FACING_AUDIT` (`js/render/characterAppearanceRegistry.js`) và tự động lật chuẩn sang PHẢI (`+1`) 1 lần khi bake `OffscreenCanvas`:**
  1. `vandoc_male` (`Vạn Độc Giáo` Nam — nguyên nhân gốc khiến `Minh` quay ngược khi đi phải!): `nativeFacing: 'left'`, tự lật khung `[0, 1]` → 100% 4 khung quay **PHẢI (`+1`)**.
  2. `hoaphuonghoang_female` (`Hỏa Phượng Hoàng` Nữ): `nativeFacing: 'left'`, tự lật khung `[0, 1]` → 100% quay **PHẢI (`+1`)**.
  3. `cuubaoluuly_male` (`Cửu Bảo Lưu Ly Tháp` Nam): `nativeFacing: 'left'`, tự lật khung `[0, 2]` → 100% quay **PHẢI (`+1`)**.
  4. `cuubaoluuly_female` (`Cửu Bảo Lưu Ly Tháp` Nữ): tự lật khung `[1]` → 100% quay **PHẢI (`+1`)**.
  5. `haothienchuy_male` (`Hạo Thiên Chùy` Nam): tự lật khung `[1]` → 100% quay **PHẢI (`+1`)**.
  6. `hoaphuonghoang_male` (`Hỏa Phượng Hoàng` Nam): tự lật khung `[1]` → 100% quay **PHẢI (`+1`)**.
  7. `lamnganthao_male` (`Lam Ngân Thảo` Nam): `nativeFacing: 'left'`, tự lật khung `[0]` → 100% quay **PHẢI (`+1`)**.
  8. `thanhphong_female` (`Thanh Phong Tiêu Dao Phái` Nữ): tự lật khung `[1]` → 100% quay **PHẢI (`+1`)**.
  9. `tinhthan_female` (`Tinh Thần Thánh Điện` Nữ): tự lật khung `[2]` → 100% quay **PHẢI (`+1`)**.
- **37/46 bộ tạo hình còn lại** (`amluat`, `cothuvien`, `cuutieuloi`, `duocvuong`, `hanbang`, `haothienchuy/female`, `hondon`, `huyetsat`, `khoiloi`, `kimcuong`, `lamnganthao/female`, `longtoc`, `nguthu`, `quycoc`, `thaicuc`, `thanhphong/male`, `thatsatkiem`, `thienco`, `tinhthan/male`, `uminhlinhmieu`, `vandoc/female`): cả 4 khung `F0–F3` đều có `nativeFacing: 'right'` (`+1`).
- **Toàn bộ `10/10` Thú Cưỡi (`MOUNT_NATIVE_FACING`)** (`wind_wolf`, `jade_deer`, `flame_lion`, `thunder_tiger`, `chaos_qilin`, `spirit_crane`, `sky_sword`, `ice_phoenix`, `flame_phoenix`, `celestial_dragon` — cùng 8 `anim_mount_*`): 100% quay **PHẢI (`+1`)** và được chuẩn hóa qua `getNormalizedMountImage`.
- **Khóa công thức hướng mặt thống nhất toàn game (`locomotion8Dir.js`, `renderer.js`, `unifiedCharacterRenderer.js`, `mountAnimator.js`):**
  - `vx > 0.25 * maxSpeed` → `facingX = +1` → `scale(+1, 1)` (**Nhân vật & Thú cưỡi cùng quay PHẢI**).
  - `vx < -0.25 * maxSpeed` → `facingX = -1` → `scale(-1, 1)` (**Nhân vật & Thú cưỡi cùng quay TRÁI**).
  - `|vx| <= 0.25 * maxSpeed` → giữ nguyên `facingX` (chống lật mặt khi đi dọc).

---

## 3. Tách Khung Alpha-Valley, Khinh Công & Cưỡi Thú 4 Lớp

1. **Alpha-Valley Slicing & Dọn Rác Mép (`js/render/spriteNormalizer.js`):**
   - Gỡ bỏ chia cứng `img.width / 4`, thay bằng `findAlphaValleyCuts()` quét khe trống alpha thực tế quanh `25% / 50% / 75%` (`±14%`) kết hợp `stripEdgeDebris()` tự xóa sạch mảnh pixel rời `< 2%` bám mép khung hàng xóm (đã dọn tổng cộng **`175px`** rác mép trên 46 bộ, gồm mảnh áo choàng `54px` của `thatsatkiem/male` và chấm thương `6px` của `longtoc/male`).
   - Ô đích có đệm rộng `1.40×` chiều rộng (`>= 20%` mỗi bên), chuẩn hóa chiều cao khung đi `[0, 1, 2]`, kết quả đo thực tế trên Chrome `OffscreenCanvas` cho **46/46 bộ tạo hình**: **`maxBottom = 0px` (`<= 1px`)**, **`maxCenterX = 1px` (`<= 2px`)**, **`0`** lần rò Khung `3` (Attack) vào vòng đi bộ `[1, 0, 2, 0]`.
2. **Đại Tu Bay Khinh Công (`js/systems/khinhCong.js`, `js/render/unifiedCharacterRenderer.js`):**
   - Dùng chính `normalizedSheet` của class đang chọn (khung lướt gió `Frame 1`), nâng độ cao bay thật `altitudeY = 32px + sin(t * 4.5) * 4px` (`28–36px`), bóng đổ giữ cố định dưới mặt đất (`scale = 0.65`, `alpha = 0.26`), nghiêng thân tỷ lệ vận tốc `clamp(vx / maxSpeed, -1, 1) * 0.14 rad` cùng dải mây & tia gió dưới gót chân (`0` `ctx.shadowBlur`).
3. **Đại Tu Cưỡi Thú 4 Lớp (`js/render/unifiedCharacterRenderer.js`, `js/systems/mountAnimator.js`, `js/systems/mounts.js`, `js/render/hero8DirRenderer.js`, `js/render/renderer.js`):**
   - **Lớp 1 (Mặt đất dưới gầm thú):** Chỉ vẽ bóng đổ động của Thú Cưỡi + chuyển toàn bộ Hồn Hoàn / Hào Quang (nếu bật) xuống **mặt đất dưới gầm thú**, tắt 100% bóng chân riêng, vòng quần và Hồn Hoàn đè lên lưng rồng.
   - **Lớp 2 (Thân Thú):** Xóa bỏ vệt bầu dục vàng cũ cắt ngang bụng rồng trong `mountAnimator.js`, thay bằng mây nhẹ dưới gầm & sau đuôi (`drawMountUnderBellyCloud`); đồng bộ chuyển động uốn lượn / nhấp nhô cho cả Local lẫn Remote.
   - **Lớp 3 (Nhân vật trên yên):** Dùng chính `normalizedSheet` của class đang chọn với tỉ lệ `riderScale = 0.80` (`0.82` cho Phi Kiếm), ngồi ôm yên (`seatOffset` tinh chỉnh + `mountedTuck` ẩn mềm 9% gót giày sau sống lưng thú) và nhấp nhô `1:1` cùng thú.
   - **Lớp 4 (Nhãn tên):** Nâng cao thoáng `>= 12px` phía trên đỉnh đầu người cưỡi/bay cho cả Local và Remote.

---

## 4. Kết Quả Kiểm Chứng Thực Tế (Chrome CDP + Soi Ảnh + Hồi Quy Toàn Bộ)

- **Kiểm tra cú pháp & khóa phạm vi:** `SYNTAX_ERR = 0` trên toàn bộ `js/**/*.js`, `sw.js`, `scripts/*.mjs`; **`FORBIDDEN_FILES_COUNT = 0`** (`0` chỉnh sửa `css/*.css`, HUD layout, SQL/DB, `companion*.js`, `skillVfxEngine.js`, `skillLoadout.js`).
- **Bộ test mới `tests/unified_class_appearance_facing_fly_mount.test.mjs`:** **100% PASS** (0 Console error, 0 Page error, 0 HTTP `>= 400`):
  - `46/46` sheet Chrome OffscreenCanvas: `maxBottom = 0px`, `maxCenterX = 1px`, `debrisCleaned = 175px`.
  - 5 môn phái (`vandoc/male`, `thatsatkiem/male`, `hoaphuonghoang/female`, `hanbang/female`, `haothienchuy/male`) đồng nhất 100% giữa Đi bộ / Khinh Công / Cưỡi Rồng / HUD / Bối Bao / Hồ Sơ / Đột Phá kể cả khi bơm `G.appearance` cũ gây nhiễu.
  - Đã chụp & soi trực tiếp bằng mắt thường bộ ảnh Chrome của 3 phái (`Vạn Độc Giáo`, `Thất Sát Kiếm`, `Hỏa Phượng Hoàng`): Đi Phải quay Phải, Đi Trái quay Trái, Khinh Công tách bóng rõ, Cưỡi `Thái Cổ Kim Long` sạch hoàn toàn bóng & vòng sáng trên lưng rồng (chuyển gọn xuống mặt đất dưới gầm rồng), Rider & Rồng quay cùng hướng 100%, Bối Bao & Hồ Sơ khớp 100% cùng tạo hình.
