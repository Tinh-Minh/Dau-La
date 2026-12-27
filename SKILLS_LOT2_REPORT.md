# BÁO CÁO TRIỂN KHAI LÔ 2 (`v2.16.2` / `dtdl-shell-v63`)
## Làm Mới Đồng Bộ 36 Chiêu Gốc (`S1 → S6`) Cho 6 Phái Tiếp Theo

### 1. Phạm vi & Cách ly tuyệt đối `[Đã xác minh]`
- **6 phái Lô 2:** `thaicuc` (Thái Cực Đạo Môn), `hanbang` (Hàn Băng Tuyết Cung), `cuutieuloi` (Cửu Tiêu Lôi Điện), `vandoc` (Vạn Độc Giáo), `huyetsat` (Huyết Sát Ma Tông), `thanhphong` (Thanh Phong Tiêu Dao Phái).
- **Cách ly (`git diff --name-only main`):** `0` file bị khóa bị chỉnh sửa (`assets/sprites/characters/**`, `assets/sprites/vfx/lot1/**`, `skillVfxLot1.js`, `characterAppearanceRegistry.js`, `spriteNormalizer.js`, `hero8DirRenderer.js`, `unifiedCharacterRenderer.js`, `mountAnimator.js`, `assetLoader.js`, `balanceConstants.js`, `player.js`, `cultivation*.js`, `khinhCong.js`, `tribulation.js`, `currencyStore.js`, `equipmentSets40.js`, `items.js`, `shopBag.js`, `forging.js`, `alchemy.js`, `arena.js`, `dungeonEngine.js`, `saveSystem.js`, `smartSaveManager.js`, `supabaseCloud.js`, `database/**`, `css/**`, `hud.js`, `companion*.js`).
- **Bảo toàn 100% byte-for-byte:** 6 phái Lô 1 (`0..5`), 11 phái Lô 3–4 (`12..22`), và toàn bộ `baseStats`, `statGrowth`, `sprite`, `weaponSprite`, `passives` cùng 36 `skill.id` gốc (`<factionId>_s1..s6`) của 6 phái Lô 2.

### 2. Bộ 7 ảnh PNG VFX (`assets/sprites/vfx/lot2/`) `[Đã xác minh]`
Toàn bộ 7 ảnh đều đạt chuẩn RGBA 8-bit, `<= 384px`, `cornersAlpha = [0, 0, 0, 0]`, đã soi trực tiếp trên cả nền cỏ xanh (`#4c7c3e`) và nền tối (`#181c28`) không có halo/nền đọng:

| File | Kích thước | Dung lượng | Nguồn tạo (minh bạch) | Ghi chú hướng / sử dụng |
|---|---:|---:|---|---|
| `thai_cuc_ca_am_duong.png` | `374×384` | `207 KB` | Nano Banana (`image-generator`) + chroma-key `#FF00FF` | Xoay tròn · Thái Cực `S6` |
| `han_bang_thuong_tien.png` | `384×78` | `37 KB` | Nano Banana (`image-generator`) + chroma-key `#FF00FF` | Hướng **PHẢI (`+X`)** + tự lật `scale(1,-1)` khi bắn trái · Hàn Băng `S6` |
| `cuu_tieu_may_set.png` | `384×336` | `194 KB` | Nano Banana (`image-generator`) + chroma-key `#00FF00` | Mây giông đứng thẳng · Cửu Tiêu `S5, S6` |
| `van_doc_xa_anh.png` | `384×169` | `50 KB` | Minh họa 2D Canvas 2x supersampling (`768px → 384px` Lanczos)* | Hướng **PHẢI (`+X`)** + tự lật khi bắn trái · Vạn Độc `S3, S6` |
| `van_doc_thien_co.png` | `384×169` | `62 KB` | Minh họa 2D Canvas 2x supersampling (`768px → 384px` Lanczos)* | Hướng **PHẢI (`+X`)** + tự lật khi bắn trái · Vạn Độc `S4` |
| `huyet_sat_trang_khuyet.png` | `379×384` | `84 KB` | Minh họa 2D Canvas 2x supersampling (`768px → 384px` Lanczos)* | Xoay nghiêng · Huyết Sát `S6` |
| `thanh_phong_quat_la.png` | `384×365` | `105 KB` | Minh họa 2D Canvas 2x supersampling (`768px → 384px` Lanczos)* | Hướng **PHẢI (`+X`)** + tự lật khi bắn trái · Thanh Phong `S4` |

> *Ghi chú minh bạch: Nano Banana (`image-generator`) chạm hạn mức `HTTP 429 RESOURCE_EXHAUSTED` (reset sau ~4h20m) ngay sau khi sinh xong 3 ảnh đầu; 4 ảnh còn lại được vẽ minh họa 2D đa lớp 2x-supersampling sắc nét trên Chrome thật để đạt đủ 7/7 PNG không lỗi 404 và có thể thay thế trực tiếp bất kỳ lúc nào mà không cần sửa code.*

### 3. 36 Công thức `vfxRecipeId` độc bản & Cơ chế chiến đấu `[Đã xác minh]`
- **72/72 chữ ký `geometry|motionCurve|impactType` độc nhất** khi gộp kiểm tra Lô 1 (36) + Lô 2 (36).
- **0 lời gọi `shadowBlur`**, **0 `fillText`**, **0 khung chữ nhật / hình thoi chữ `毒`** trên toàn bộ `js/render/skillVfxLot2.js` và đã khóa chặn `sig_particle` chứa chữ Hán khi chiêu có `vfxRecipeId` trong `js/systems/combat.js`.
- **Cơ chế nổi bật đã kiểm thử đơn vị:**
  - Đường ống `resolveAdaptiveDamageChannel(P)` (1 kênh Vật Lý hoặc Ma Pháp duy nhất), Crit + Hút HP/MP cho cả 2 hệ, chi phí MP đúng khung `v2.15–v2.16`, `tenacity` giảm thời gian khống chế.
  - **Huyết Sát `S4` (`Hiến Tế Cuồng Huyết`):** Tốn 5% HP hiện tại nhưng khóa sàn cứng `>= 15% HP tối đa`, không bao giờ tự trừ máu đến chết.
  - **Thanh Phong `S6` (`Tiêu Dao Cửu Phong`):** Phá/thổi lệch đạn địch lọt vào vùng 3 lốc xoáy hoa sen.
  - **Vạn Độc `S6` (`Vạn Độc Thực Nhật`):** Kích nổ toàn bộ cộng dồn Độc + tạo vùng DoT 3 miệng hố đầm lầy cùng đàn rắn độc xoáy.
  - **Đồng bộ mạng & vệ sinh bộ nhớ:** Dedupe `castId`, `isRemote: true` chỉ vẽ VFX (chặn tick sát thương trên `groundZones` có `visualOnly: true`), `vfxPool.releaseFxObject` reset `vfxRecipeId = null`, dọn sạch bẫy/vùng/xích/boomerang/beam khi đổi bản đồ hoặc chết.

### 4. Kết quả kiểm thử & Thị giác Chrome thật `[Đã xác minh]`
- `node --check` toàn bộ `js/**/*.js`, `scripts/*.mjs`, `sw.js`: **0 lỗi**.
- `tests/skills_lot2_36_unique_vfx_and_mechanics.test.mjs`: **8/8 PASS**.
- **7/7 bộ test hồi quy lõi (`v2.13–v2.16`):** PASS 100% (`realms_7layers_physique_90_10_audit`, `dual_linh_thach_tribulation_rebalance_audit`, `master_fix_adaptive_damage_40sets_and_14_bugs`, `pc_mmorpg_right_hud_and_chat`, `unified_class_appearance_facing_fly_mount`, `combat_nan_state_and_disciple`, `dual_power_and_skeleton_summon`).
- `tests/browser_skills_lot2_6classes.test.mjs` (Chrome CDP thật): **7/7 PNG preload `ready`**, **0 lỗi Console/Page/Network**, đã chụp và tự mở soi đủ 7 ảnh (bao gồm bắn song song 2 hướng Phải & Trái cho Hàn Băng `S6` xác nhận không lộn ngược và ảnh nhân vật cả 6 phái giữ nguyên 100%).

### 5. Chủ động bổ sung để hoàn thiện
- Chặn triệt để phát sinh `sig_particle` (có mang chữ Hán `glyph` cũ như `毒`, `雷`, `太`) khi chiêu đã dùng công thức `vfxRecipeId` Lô 1/Lô 2, xóa sạch mọi mảnh vỡ chữ Hán sót lại từ hệ thống cũ.
- Thêm bảo vệ `if (z.visualOnly) continue;` trong vòng tick `groundZones` của `combat.js` để vùng AoE nhân bản từ người chơi khác không bao giờ gây sát thương lặp cục bộ.
- Tự động dọn sạch toàn bộ `G.groundZones`, `G.tethers`, `G.boomerangs`, `G.activeBeams` khi chuyển bản đồ trong `updateMobaMechanics` để tránh rò rỉ hiệu ứng sang khu vực mới.
