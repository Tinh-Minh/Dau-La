# Báo Cáo Kiểm Chứng Lô 1 (`v2.16.1`) — Làm Mới Đồng Bộ 36 Chiêu Gốc (`S1 → S6`) Cho 6 Phái Gốc

**Phiên bản phát hành:** `v2.16.1` (`dtdl-shell-v62`)  
**Nhánh làm việc:** `feat/skills-lot1-original-6-classes-vfx-and-mechanics` → gộp `--no-ff` vào `main`  
**Cloudflare Pages Live:** `https://dau-tu-dai-luc.pages.dev/`

---

## 1. Phạm Vi Triển Khai & Khóa Cách Ly Tuyệt Đối (`Zero Side-Effect`)

### 1.1. 7 Ảnh PNG VFX Vẽ Sẵn Nền Trong Suốt (`assets/sprites/vfx/lot1/`)
Tất cả 7 ảnh đều được sinh 2D illustrated tiên hiệp, chạy pass tách nền alpha flood-fill + khử túi trắng bên trong khe cánh/nhánh cây/mái tháp + khử viền halo, cắt lề gọn `<= 384px`, `4/4` góc `alpha = 0`, tự soi trực quan trên cả nền cỏ xanh và nền tối:
1. `lam_ngan_co_thu.png` (`337×384`, `199 KB`, RGBA) — Lam Ngân Thảo `S6`
2. `hao_thien_trong_chuy.png` (`378×384`, `206 KB`, RGBA) — Hạo Thiên Chùy `S6`
3. `hoa_phuong_hoang.png` (`384×269`, `145 KB`, RGBA, hướng gốc **PHẢI `+1`**) — Hỏa Phượng Hoàng `S5, S6`
4. `phuong_hoang_canh.png` (`384×176`, `91 KB`, RGBA) — Hỏa Phượng Hoàng `S2`
5. `tieu_kiem_bac.png` (`384×86`, `29 KB`, RGBA, hướng gốc **PHẢI `+1`**) — Thất Sát Kiếm `S4, S5`
6. `u_minh_linh_mieu.png` (`384×322`, `162 KB`, RGBA, hướng gốc **PHẢI `+1`**) — U Minh Linh Miêu `S3`
7. `cuu_bao_luu_ly_thap.png` (`149×384`, `98 KB`, RGBA) — Cửu Bảo Lưu Ly Tháp `S6`

### 1.2. 36 Công Thức `vfxRecipeId` Độc Bản 4 Nhịp & 5 Chốt Chặn Kỹ Thuật
- **36/36 `vfxRecipeId` duy nhất (`0` trùng chữ ký `geometry|motionCurve|impactType`)** trong `js/render/skillVfxLot1.js` với đủ 4 nhịp `anticipation → body → impact → afterglow`, **`0` `ctx.shadowBlur`**, **`0` khung chữ Hán**, **`0` gậy nâu** (`Phượng Dực Hỏa Tường` → bán nguyệt **7 cột lửa sống bốc thẳng lên trời** sắp xếp chiều sâu Y), **`0` tam giác đỏ** (`Hỏa Phượng Xuyên Vân` → **3 đợt `hoa_phuong_hoang.png` đội hình chữ V** kéo đuôi tia lửa).
- **Chốt 1 (Hướng vẽ PNG khi bắn sang trái):** 3 ảnh hướng gốc PHẢI (`hoa_phuong_hoang`, `tieu_kiem_bac`, `u_minh_linh_mieu`) tự động `ctx.scale(1, -1)` sau `ctx.rotate(angle)` khi `Math.abs(angle) > Math.PI / 2`.
- **Chốt 2 (Cache, preload & chất lượng alpha):** Tự quản lý cache trong `skillVfxLot1.js` (không đụng `assetLoader.js`), khóa trạng thái `'error'` nếu lỗi tải (không retry 404 mỗi frame), tự `preloadLot1VfxForClass` khi người chơi thuộc 6 phái Lô 1, có Canvas 2D fallback sạch.
- **Chốt 3 (Chống lem `vfxPool` & đồng bộ mạng):** `releaseFxObject` xóa trắng `vfxRecipeId = null` & `mobaKind = null`; `buildSkillCastEvent` & `broadcastSkillVfx` giữ nguyên `vfxRecipeId` cho cả Local & Remote (`isRemote: true` chỉ vẽ VFX, dedupe theo `castId`).
- **Chốt 4 (An toàn save & Pure Support/Stealth):** Giữ nguyên 100% ID chiêu gốc (`<factionId>_s1..s6`), không mất phím tắt ở save cũ; `cuubaoluuly` giữ `isPureSupport: true`, `d <= 0.65` ở `S1/S4`, `d = 0` ở `S2/S3/S5/S6` và vẫn chạy đủ đẩy lùi + khiên + buff đội ở `S6`; `uminhlinhmieu S6` thể hiện `0.5s` tàng hình chớp nhoáng bằng màn sương tím trong `skillVfxLot1.js` mà không đụng renderer nhân vật.
- **Chốt 5 (Cách ly git & vệ sinh runtime):** Chỉ sửa đúng 5 file code được phép (`factions.js`, `skillVfxEngine.js`, `vfxPool.js`, `combat.js`, `skillMechanicsEngine.js`) + `skillVfxLot1.js` + `assets/sprites/vfx/lot1/*.png` + `version.json`/`sw.js`; tự dọn `orbitTimer`/decoy khi đổi map hoặc chết; kiểm chứng byte-for-byte 17 phái còn lại và `baseStats/statGrowth/sprite/weaponSprite` của cả 6 phái Lô 1 không đổi.

---

## 2. Kết Quả Kiểm Chứng `[Đã xác minh]`

| Hạng mục kiểm chứng | Kết quả | Chi tiết bằng chứng |
|---|---|---|
| Kiểm tra cách ly (`git diff --name-only main`) | **PASS (0 file cấm)** | `0` thay đổi trong `assets/sprites/characters/**`, `characterAppearanceRegistry.js`, `assetLoader.js`, `balanceConstants.js`, `player.js`, `currencyStore.js`, `equipmentSets40.js`, `saveSystem.js`, `supabaseCloud.js`, `database/**`, `css/**`, `hud.js`, `companion*.js` |
| Kiểm tra byte-for-byte 17 phái còn lại & header 6 phái Lô 1 | **PASS 100%** | `4B` trong `tests/skills_lot1_36_unique_vfx_and_mechanics.test.mjs` |
| Cú pháp toàn bộ codebase (`node --check`) | **PASS (0 lỗi)** | `136` file JS + `2` scripts + `sw.js` → `ERRORS=0` |
| Test chuyên biệt Lô 1 (`skills_lot1_36_unique_vfx_and_mechanics.test.mjs`) | **PASS (7/7)** | `36/36` công thức độc nhất, `7/7` PNG RGBA `<= 384px`, Adaptive Damage 1 hệ, Crit/Leech, Tenacity, MP `v2.15–v2.16`, Pure Support `cuubaoluuly`, dedupe `castId` & reset `vfxPool` |
| Bộ test hồi quy toàn diện (7 bộ hiện đại) | **PASS 100%** | `REGRESSION_FAILED=0` (`realms_7layers_physique_90_10_audit`, `dual_linh_thach_tribulation_rebalance_audit`, `master_fix_adaptive_damage_40sets_and_14_bugs`, `pc_mmorpg_right_hud_and_chat`, `unified_class_appearance_facing_fly_mount`, `combat_nan_state_and_disciple`, `dual_power_and_skeleton_summon`) |
| Real Chrome CDP 7 ảnh chụp (`browser_skills_lot1_6classes.test.mjs`) | **PASS (0 lỗi)** | `7/7` PNG preload `ready`, `0` Console/Page/404 errors; đã soi trực quan đủ 7 ảnh: `Lam Ngân S6` cổ thụ PNG, `Hạo Thiên S6` trọng chùy PNG, `Hỏa Phượng S3` 7 cột lửa sống bốc lên trời (hết gậy nâu), `Hỏa Phượng S5` 3 Phượng PNG bay chữ V (hết tam giác đỏ), `Thất Sát S4/S5` 4+6 tiểu kiếm PNG, `U Minh S3/S6` mèo PNG + sao 5 cánh, `Cửu Bảo S6` tháp 9 tầng PNG + bát giác cầu vồng; ảnh nhân vật cả 6 phái nguyên vẹn 100% |

---

## 3. Chủ Động Bổ Sung Để Hoàn Thiện (Proactive Additions)
- Bổ sung kiểm tra độ sâu Y (`anchors.sort`) cho **7 cột lửa sống** ở `Phượng Dực Hỏa Tường` để các ngọn lửa phía trước chồng tự nhiên lên các ngọn lửa phía sau theo góc nhìn 3/4 top-down và luôn bốc thẳng lên trời bất kể góc tung chiêu.
- Cân chỉnh đường cong bay kết hợp (`0.65 * linear + 0.35 * easeOutCubic`) cho **3 Phượng Hoàng bay chữ V** ở `Hỏa Phượng Xuyên Vân` giúp người chơi quan sát rõ trọn vẹn đội hình phượng vỗ cánh xuyên qua chiến trường thay vì lao quá nhanh khỏi khung hình.
- Tạo bảng kiểm định alpha 2 nền (cỏ xanh `#4c7c3e` + tối `#181c28`) cho toàn bộ 7 ảnh PNG VFX để loại sạch mọi điểm halo trắng trước khi đóng gói.
