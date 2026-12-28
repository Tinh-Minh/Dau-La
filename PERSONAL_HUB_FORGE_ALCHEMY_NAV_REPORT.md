# Báo Cáo Gom `Rèn Pháp Bảo` & `Đan Lô` Vào Thanh Điều Hướng Dọc 9 Mục Trung Tâm Nhân Vật (`v2.16.17` / `dtdl-shell-v78`)

**Ngày phát hành:** 2026-12-28  
**Nhánh phát triển:** `feat/move-forge-and-alchemy-to-personal-hub-nav` → gộp `--no-ff` vào `main`  
**Kiểm soát cách ly:** `0` tệp cấm bị chỉnh sửa (`assets/sprites/**`, `skillVfxLot1..4.js`, `skillVfxEngine.js`, `factions.js`, `equipmentSets40.js`, `combat.js`, `skillMechanicsEngine.js`, `serverDungeonSync.js`, `dungeonEngine.js`, `hud.js`, `database/**`, `companion*.js`, `tradeUI.js`, `tradeHubShell.js`, `currencyStore.js` giữ nguyên 100%).

---

## 1. Thay Đổi Kiến Trúc & Giao Diện `[Đã xác minh]`
- **Thanh điều hướng dọc trái 9 mục đồng nhất (`js/core/personalHubShell.js`, `js/core/uiManager.js`, `css/popupDesignSystem.css`):**
  1. `🎒 Bối Bao`
  2. `📦 Kho Đồ`
  3. `👤 Nhân Vật`
  4. `🥋 Võ Học`
  5. `🐎 Thú Cưỡi`
  6. `🔨 Rèn Pháp Bảo` (`forging`)
  7. `🔥 Đan Lô` (`alchemy`)
  8. `⚡ Đột Phá`
  9. `⚙️ Cài Đặt`
  - Dùng chung 1 template nút `.jx-vtab`, đồng bộ 100% chiều rộng, chiều cao, bo góc, cỡ chữ và màu chọn (`#4B2910` chữ vàng kem `#FFEAA7`) với `Thú Cưỡi` & `Đột Phá`.
  - Vừa khít toàn bộ 9 mục trong chiều cao modal PC `1280×720` (mục cuối `⚙️ Cài Đặt` hiển thị trọn vẹn) và tự chuyển thanh cuộn ngang đủ 9 mục trên Mobile `800×360`.
- **Dọn sạch nút trùng & tab phụ thừa (`js/systems/inventoryUI.js`, `js/systems/forging.js`, `js/systems/alchemy.js`):**
  - Gỡ bỏ hoàn toàn 2 nút `🔥 Đan Lô` và `🔨 Pháp Bảo` dưới dòng `LỰC CHIẾN` trong `Bối Bao`; giữ gọn nút `📊 Chỉ Số` căn giữa.
  - Chuyển `openForgeUI` và `openAlchemyUI` sang `openPersonalHubPage`, gỡ bỏ dải tab ngang phụ trùng lặp (`Túi Đồ | Lò Rèn | Đan Đường`), dùng chung Header tiêu đề động (`🔨 Rèn Pháp Bảo · Thần Binh` / `🔥 Đan Lô · Luyện Đan`), dải tiền tệ và nút Đóng (`×`).
  - Bảo toàn 100% chức năng (cường hóa, đúc vũ khí/giáp, sửa đồ, mua đá/bùa, 108 công thức đan, mini-game khống hỏa, 32 Đan Lô) và giữ nguyên vị trí cuộn `scrollTop` khi chọn món ở phía dưới danh sách.
- **Thống nhất mọi lối vào (`js/core/game.js`):** `G.openPersonalHub`, `G.openForge`, `G.openForging`, `G.openAlchemy` và NPC Thợ Rèn / Dược Sư đều mở cùng 1 khung `PersonalHubShell` duy nhất (không bật chồng 2 modal).

---

## 2. Kết Quả Kiểm Chứng Chrome CDP & Hồi Quy `[Đã xác minh]`
- **`tests/personal_hub_nav_forge_alchemy.test.mjs`:** PASS 100% trên PC `1280×720` & Mobile `800×360` (`SYNTAX_ERRORS=0`, `0` console/page/HTTP errors, `scrollTop` giữ nguyên `220 → 220`, `0` tràn ngang, `1` modal duy nhất).
- **Đã tự soi 3 ảnh Chrome thật (`1280×720`):** `qa_v21617_1_personal_hub_bag_9tabs_pc.png`, `qa_v21617_2_personal_hub_forging_pc.png`, `qa_v21617_3_personal_hub_alchemy_pc.png` — xác nhận bố cục thoáng cân đối, đã tinh gọn thêm thẻ giữa Đan Đường để nút `Khai Lò Luyện Đan` hiển thị trọn vẹn không bị cấn mép dưới.
- **Hồi quy toàn diện trên `main`:** PASS 100% `bounty50_daily4_midnight_rng_chest_audit`, `trade_hub_5_tabs_strict_boundaries`, `nonclass_590_skills_vfx_audit`.
