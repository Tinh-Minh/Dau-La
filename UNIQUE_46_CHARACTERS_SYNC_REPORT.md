# Báo Cáo Hoàn Thành 46 Tạo Hình Độc Bản (23 Môn Phái × Nam & Nữ) & Đồng Bộ 9 Vị Trí (`v2.14.0`)

- **Phiên bản:** `2.14.0` (`shellCache: dtdl-shell-v53`, `runtimeCache: dtdl-runtime-v22`)
- **Ngày hoàn thành:** `2026-12-27`

## 1. Tổng Kết Tài Sản Nghệ Thuật (`138 / 138` PNG — 46/46 Bộ Nhân Vật)
Mỗi cặp `(classId, gender)` trong đủ **23 Môn Phái × 2 Giới Tính (Nam / Nữ)** có 1 thư mục độc lập `assets/sprites/characters/<classId>/` gồm 3 file PNG nền trong suốt (4/4 góc `alpha = 0`):
- `<gender>_showcase.png` (`256×256`): Chân dung toàn thân đứng cầm vũ khí bản môn tự nhiên.
- `<gender>_sheet.png` (`512×128`): 4 khung hoạt ảnh chuẩn (`0 = Đứng`, `1 = Bước A`, `2 = Bước B`, `3 = Đánh/Tung chiêu`).
- `<gender>_meditate.png` (`256×256`): Tư thế ngồi thiền kiết già riêng biệt của đúng môn phái và giới tính đó.

### Danh sách đủ 23/23 Môn Phái (46/46 Nam & Nữ)
`lamnganthao`, `haothienchuy`, `hoaphuonghoang`, `thatsatkiem`, `uminhlinhmieu`, `cuubaoluuly`, `thaicuc`, `hanbang`, `cuutieuloi`, `vandoc`, `huyetsat`, `thanhphong`, `kimcuong`, `tinhthan`, `khoiloi`, `nguthu`, `amluat`, `quycoc`, `cothuvien`, `longtoc`, `thienco`, `hondon`, `duocvuong`.

## 2. Nguồn Sự Thật Duy Nhất & Đồng Bộ 9 Vị Trí
Toàn bộ hệ thống tra cứu qua `js/render/characterAppearanceRegistry.js` (`getCharacterVisualBundle`, `getLocalPlayerVisualBundle`, `ALL_CHARACTER_SPRITE_KEYS`):
1. **Tạo Nhân Vật (`js/core/game.js`):** 23 thẻ môn phái + khung mẫu trung tâm hiển thị đúng `<gender>_showcase.png`, đổi `Nam`/`Nữ` cập nhật tức thì cả 23 thẻ & mẫu giữa; xóa hoàn toàn dán đè `<img class="ah-wpn">`.
2. **Chọn Nhân Vật (`js/core/game.js`):** Mỗi ô nhân vật hiển thị đúng tạo hình Class × Giới tính, không dán đè vũ khí giả.
3. **Avatar HUD góc trên trái PC & Mobile (`js/render/hud.js`):** Cắt khung chân dung rõ mặt/thân trên từ `showcaseKey` của đúng nhân vật.
4. **Bối Bao Paper-Doll & Hồ Sơ (`js/systems/inventoryUI.js`, `js/systems/profileUI.js`):** Dùng đúng `showcaseKey`; xóa `<img class="xx-wpn-img">`.
5. **Đại Lục & 100 Bí Cảnh (`js/render/hero8DirRenderer.js`, `js/render/unifiedCharacterRenderer.js`, `js/render/renderer.js`):** Đi 8 hướng theo chuỗi khung `[0, 1, 0, 2]` (không bao giờ chớp khung đánh khi đi bộ), khung `3` cho Đánh/Tung chiêu; bỏ qua `drawGrippedWeapon` trên 46 nhân vật độc bản để không dán chồng vũ khí giả.
6. **Thiền Định (`js/render/hero8DirRenderer.js`):** Vẽ trực tiếp `<gender>_meditate.png` thay vì bóp chiều cao ảnh đứng.
7. **Khinh Công (`js/render/unifiedCharacterRenderer.js`, `js/render/hero8DirRenderer.js`):** Giữ nguyên đúng nhân vật đang chơi lướt trên vân khí, không tráo sang `khinh_cong_male/female`.
8. **Cưỡi Thú (`js/render/unifiedCharacterRenderer.js`):** Giữ nguyên đúng nhân vật ngồi trên yên thú cưỡi.
9. **Multiplayer Realtime & Popup Tương Tác (`js/services/realtimeMultiplayer.js`, `js/systems/playerInteractionUI.js`):** Đồng bộ `outfitKey` đầy đủ (nâng giới hạn lên 64 ký tự) và hiển thị ảnh đại diện thật của người chơi khác trong Popup Tương Tác.

## 3. Kết Quả Kiểm Chứng Tự Động & Trực Quan (`[Đã xác minh]`)
- `node --check` trên **130/130** file JS/MJS (`js/**`, `scripts/**`, `sw.js`): **0 lỗi**.
- `tests/unique_46_characters_audit.test.mjs`: **5/5 PASS** — `138/138` PNG tồn tại, `138/138` góc `alpha = 0`, `46/46` SHA-256 duy nhất mỗi loại, khác biệt pixel nhóm phái tối thiểu **`86.9%`**, khác biệt pixel Nam/Nữ tối thiểu **`66.5%`**, `0` overlay dán đè vũ khí.
- `tests/browser_unique_46_characters.test.mjs` (Google Chrome CDP thật PC `1280×720` & Mobile `800×360`): **5/5 PASS**, `0` console error, `0` page error, `0` HTTP `404`; đã kiểm tra trực quan 7 ảnh chụp màn hình.
- Hồi quy: `ui_clean_consistent_hero_mouse_pwd.test.mjs` (**7/7 PASS**), `dual_power_and_skeleton_summon.test.mjs` (**100% PASS**), `ota_shell_security.test.mjs` (**PASS**), `trade_party_pvp_partychat.test.mjs` (**6/6 PASS**).
