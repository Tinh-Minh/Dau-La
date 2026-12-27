# BÁO CÁO TRIỂN KHAI LÔ 3 (`v2.16.3` / `dtdl-shell-v64`)
## Làm Mới Đồng Bộ 36 Chiêu Gốc (`S1 → S6`) Cho 6 Phái Tiếp Theo

### 1. Phạm vi & Cách ly tuyệt đối `[Đã xác minh]`
- **6 phái Lô 3:** `kimcuong` (Kim Cương Tự), `tinhthan` (Tinh Thần Các), `khoiloi` (Khôi Lỗi Môn), `nguthu` (Ngự Thú Tông), `amluat` (Âm Luật Cung), `quycoc` (U Minh Quỷ Cốc).
- **Cách ly (`git diff --name-only main`):** `0` file bị khóa bị chỉnh sửa (`assets/sprites/characters/**`, `assets/sprites/vfx/lot1/**`, `assets/sprites/vfx/lot2/**`, `skillVfxLot1.js`, `skillVfxLot2.js`, `companion*.js`, `characterAppearanceRegistry.js`, `spriteNormalizer.js`, `hero8DirRenderer.js`, `unifiedCharacterRenderer.js`, `mountAnimator.js`, `assetLoader.js`, `balanceConstants.js`, `player.js`, `cultivation*.js`, `khinhCong.js`, `tribulation.js`, `currencyStore.js`, `equipmentSets40.js`, `items.js`, `shopBag.js`, `forging.js`, `alchemy.js`, `arena.js`, `dungeonEngine.js`, `saveSystem.js`, `smartSaveManager.js`, `supabaseCloud.js`, `database/**`, `css/**`, `hud.js`).
- **Bảo toàn 100% byte-for-byte:** 12 phái Lô 1–2 (`0..11`), 5 phái Lô 4 (`18..22`), toàn bộ `baseStats`, `statGrowth`, `sprite`, `weaponSprite`, `passives` và 36 `skill.id` gốc (`<factionId>_s1..s6`) của 6 phái Lô 3.

### 2. Bộ 8 ảnh PNG VFX (`assets/sprites/vfx/lot3/`) `[Đã xác minh]`
Tất cả 8 ảnh đạt chuẩn RGBA 8-bit, `<= 384px`, `cornersAlpha = [0, 0, 0, 0]`, đã soi trực tiếp trên cả nền cỏ xanh (`#4c7c3e`) và nền tối (`#181c28`) sạch halo:

| File | Kích thước | Dung lượng | Ghi chú hướng / sử dụng |
|---|---:|---:|---|
| `kim_cuong_phat_tuong.png` | `372×384` | `124 KB` | Thẳng đứng · Kim Cương Tự `S6` |
| `tinh_than_thien_van_ban.png` | `384×384` | `172 KB` | Xoay lệch trục · Tinh Thần Các `S4` |
| `khoi_loi_phao_dai.png` | `384×326` | `53 KB` | Hướng **PHẢI (`+X`)** + tự lật `scale(1,-1)` khi bắn trái · Khôi Lỗi Môn `S4` |
| `khoi_loi_cu_nhan.png` | `384×340` | `64 KB` | Thẳng đứng · Khôi Lỗi Môn `S6` |
| `ngu_thu_manh_ho.png` | `384×240` | `59 KB` | Hướng **PHẢI (`+X`)** + tự lật khi lao trái · Ngự Thú Tông `S1, S6` |
| `ngu_thu_linh_lang.png` | `384×209` | `52 KB` | Hướng **PHẢI (`+X`)** + tự lật khi chạy vòng/lao trái · Ngự Thú Tông `S4, S6` |
| `am_luat_co_cam.png` | `384×106` | `36 KB` | Nằm ngang đối xứng · Âm Luật Cung `S6` |
| `u_minh_cua_am_phu.png` | `376×384` | `75 KB` | Thẳng đứng · U Minh Quỷ Cốc `S6` |

> *Ghi chú nguồn minh bạch: Phiên kiểm tra Nano Banana (`image-generator`) tiếp tục trả `HTTP 429 RESOURCE_EXHAUSTED` (reset sau `4h3m15s`), nên cả 8 ảnh được vẽ minh họa 2D đa lớp 2x-supersampling (`768px → 384px` Lanczos trên Chrome thật) sạch viền, không 404 và có thể thay thế tại chỗ bất cứ lúc nào khi quota Nano Banana mở lại mà không cần sửa code.*

### 3. 36 Công thức `vfxRecipeId` độc bản & Cơ chế chiến đấu `[Đã xác minh]`
- **108/108 chữ ký `geometry|motionCurve|impactType` độc nhất** trên tổng cả Lô 1 (36) + Lô 2 (36) + Lô 3 (36).
- **0 lời gọi `shadowBlur`**, **0 `fillText`** trong `js/render/skillVfxLot3.js`.
- **Cơ chế nổi bật đã kiểm thử đơn vị:**
  - Đường ống `resolveAdaptiveDamageChannel(P)` (1 kênh Vật Lý hoặc Ma Pháp duy nhất), Crit + Hút HP/MP cho cả 2 hệ, chi phí MP đúng khung `v2.15–v2.16`, `tenacity` giảm khống chế.
  - **Kim Cương Tự `S5` (`Từ Bi Độ Chuyển`):** Chạy tốt cả chế độ đồng đội (nối tràng hạt giảm ST) lẫn solo (chuỗi hạt xoay quanh thân giảm ST & hồi 12% HP).
  - **Khôi Lỗi Môn `S4` & `S5` + Ngự Thú Tông `S4`:** Ụ pháo tự xoay bắn theo hướng địch gần nhất, 2 bọ máy tự bò đuổi mục tiêu, toàn bộ thực thể triệu hồi tạm tự hủy sạch khi hết giờ, đổi bản đồ hoặc chết — độc lập 100% với `companion*.js`.
  - **U Minh Quỷ Cốc `S6` (`Diêm Vương Triệu Lệnh`):** Kích nổ cộng dồn Nguyền Rủa + hồi HP & MP theo số mục tiêu trúng.

### 4. Kết quả kiểm thử & Thị giác Chrome thật `[Đã xác minh]`
- `node --check` toàn bộ `js/**/*.js`, `scripts/*.mjs`, `sw.js`: **0 lỗi**.
- `tests/skills_lot3_36_unique_vfx_and_mechanics.test.mjs`: **8/8 PASS** (và cả `lot1` + `lot2` PASS 100% sau khi gộp `main`).
- **7/7 bộ hồi quy lõi (`v2.13–v2.16`):** PASS 100% (`REGRESSION_FAILED=0`).
- `tests/browser_skills_lot3_6classes.test.mjs` (Chrome CDP thật): **8/8 PNG preload `ready`**, **0 lỗi Console/Page/404**, đã tự mở soi đủ 7 ảnh (bao gồm xác nhận không lộn ngược cho Khôi Lỗi `S4` trái/phải và Ngự Thú `S1/S4/S6` trái/phải, và ảnh nhân vật cả 6 phái giữ nguyên 100%).

### 5. Chủ động bổ sung để hoàn thiện
- **Bảo vệ `visualOnly` cho `G.summons` và tự xoay nòng `sm.aimAngle`** trong `js/systems/combat.js`: ụ pháo và đĩa thiên văn nhân bản từ người chơi khác chỉ hiển thị VFX mà không gây sát thương lặp cục bộ, còn ụ pháo cục bộ tự động xoay nòng hướng về quái gần nhất (tự lật trục khi xoay sang trái).
- **Cơ chế bò đuổi mục tiêu cho 2 bọ máy `Mìn Bánh Răng Tự Hành` (`chaseEnemy`)** cùng dọn sạch toàn bộ `G.summons` khi đổi bản đồ hoặc tử vong trong `js/systems/skillMechanicsEngine.js`.
