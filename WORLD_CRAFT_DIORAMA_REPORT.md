# BÁO CÁO ĐẠI TU NGHỆ THUẬT THẾ GIỚI — ĐƯỜNG CONG HỮU CƠ, CẦU KHỚP GÓC 100%, NÚI THÁC & CỤM DIORAMA CÓ HỒN (`v1.8.7`)

- **Ngày hoàn tất:** 2026-12-24
- **Nhánh phát triển → Nhánh chuẩn:** `feat/world-craft-organic-roads-dioramas` → `main`
- **Phiên bản phát hành:** `v1.8.7` (`SHELL_CACHE = dtdl-shell-v16`, `RUNTIME_CACHE = dtdl-runtime-v10` — khớp `version.json` & `sw.js`)

---

## 1. Thống kê quy mô thế giới sau đại tu **[Đã xác minh]**

| Hạng mục địa hình & sinh hoạt | Số lượng mới | Mô tả kỹ thuật chính |
|---|---:|---|
| **Tuyến đường cong Catmull-Rom Spline** | **54** | Đường cong mượt 5 lớp (mép cỏ gợn hữu cơ, lề đất ẩm, lõi đá lát/đất mòn có vết bánh xe, đá bản gần thành/ngã ba, cột mốc đèn lồng); nối chính xác Cổng Thành/Ngã Ba/Đầu Cầu (`sai số <= 4px`), `0` đường thẳng cứng |
| **Cây cầu khớp góc đường 100%** | **16** | Sinh tại đúng giao điểm Đường × Sông, `\|bridgeAngle - roadTangentAngle\| < 0.01 rad`, 2 mố cầu chạm đất liền, ván gỗ lệch sáng tối, cọc nước có bóng rung & vòng bọt trắng, lan can dây thừng, đèn góc cầu, lờ cá, thuyền gỗ & đá rêu |
| **Dãy núi cao giật cấp (3 tầng)** | **20** | Phủ đủ **10/10 lục địa**; tầng chân núi cỏ/đá rêu, tầng vách đá giật cấp + tùng/đào bám vách, tầng đỉnh sương mù + đình hóng gió/cổ miếu; chặn đi bộ tại lõi vách (mở lối mòn chân núi, Khinh Công & Thú Bay vượt đỉnh) |
| **Thác nước núi đổ ra sông** | **5** | Dòng thác thuôn tự nhiên lọt khe đá núi, dải bọt uốn lượn, vòng sóng đồng tâm & sương mù chân thác đổ trực tiếp vào đầu nguồn sông uốn lượn 4 tầng bờ đá rêu + cá bơi dưới nước |
| **Cụm cảnh quan Diorama có hồn** | **293** | Làng quê đủ bộ (nhà mái ngói + hiên củi + vườn rau hàng rào tre + cây Đào/Đa đại thụ + giếng cổ + cột đèn), xóm chài bến thuyền, rừng rậm đa tầng, trại sơn tặc lửa trại, cổng đá di tích, bản tuyết, ốc đảo, đầm lầy, thánh địa |
| **Sinh vật & hiệu ứng đời sống nền** | **101** sinh vật · **25+** ống khói · **10+** lửa trại | Chó vàng chạy sân, gà mổ thóc, bướm lượn vườn hoa, chim sải cánh qua sông/bến, khói bếp bay lên, cánh hoa đào rơi, lửa trại bập bùng (viewport culling 60 FPS) |
| **Sprite PNG mới (tách nền alpha sạch 4/4 góc)** | **16** | **11 ảnh sinh trực tiếp từ Nano Banana** (`prop_peach_giant`, `prop_banyan_giant`, `prop_snow_pine_giant`, `prop_veggie_garden`, `prop_village_well`, `prop_road_signpost`, `prop_wooden_boat`, `prop_fish_trap`, `prop_ruin_stone_arch`, `prop_mountain_pavilion`, `prop_snow_cabin`) + **5 ảnh pixel-art ghép/tô bóng thủ công** (`prop_firewood_shed`, `prop_mossy_bank_rock`, `prop_mountain_cliff_tier`, `ambient_yellow_dog`, `ambient_chicken_flock`) do Nano Banana chạm hạn mức `429 RESOURCE_EXHAUSTED` |

---

## 2. Kết quả kiểm chứng thị giác trực tiếp trên Chrome thật (CDP) **[Đã xác minh]**

Đã chụp và kiểm tra trực tiếp **5 khung cảnh thực tế trên PC (`1280×720`) + 1 khung cảnh Mobile ngang (`844×390`)** bằng `tests/browser_world_craft_4scenes.test.mjs`, tự phát hiện và sửa ngay **5 điểm mỹ thuật** sau lượt chụp 1 rồi chụp nghiệm thu lần 2:

1. **Khung cảnh 1 — Cụm Làng Thanh Khê (`2620, 2820`):**
   - *Vòng 1 phát hiện:* Đường nhánh rẽ đông-bắc & đông-nam còn màu be phẳng, thiếu kết cấu đất.
   - *Đã sửa & xác nhận Vòng 2:* Pha kết cấu đá/đất mòn kết hợp mép cỏ gợn hữu cơ cho toàn bộ đường nhánh; cụm nhà gỗ mái ngói + mái hiên củi + vườn rau hàng rào tre + cây Đào/Đa đại thụ + giếng cổ + chó vàng + gà + cột mốc hiển thị sắc nét, ấm áp, `std=43.3`.
2. **Khung cảnh 2 — Cầu Gỗ Sông Thanh Khê (`4827, 2211`):**
   - *Vòng 1 phát hiện:* Mép sông hai bên cầu hơi đều.
   - *Đã sửa & xác nhận Vòng 2:* Thêm cụm đá rêu gồ ghề + cỏ nhô mép bờ + bọt nước mỏng sát đá; cây cầu gỗ khớp hướng đường cong **100%**, đủ mố cầu, lan can dây thừng, 4 đèn góc, thuyền gỗ neo thượng nguồn, lờ tre bắt cá hạ nguồn, đình thưởng cảnh & cây đào bên bờ, `std=42.7`.
3. **Khung cảnh 3 — Dãy Bích Vân Sơn & Thác Nước (`4420, 1290`):**
   - *Vòng 1 phát hiện:* Thân thác còn dáng chữ nhật đứng hơi cứng.
   - *Đã sửa & xác nhận Vòng 2:* Dựng lại thác thuôn cong lọt khe đá núi phủ rêu, tia nước gợn sóng, 2 vòng sóng đồng tâm & bọt nước trắng xóa đổ thẳng vào đầu nguồn Sông Thanh Khê; vách đá giật cấp + tùng/đào bám vách + đình Vọng Vân hiện rõ nét, `std=42.8`.
4. **Khung cảnh 4 — Rừng Rậm Hắc Lâm & Trại Sơn Tặc (`13192, 11803`):**
   - *Vòng 1 phát hiện:* Vùng rừng phía trái trại sơn tặc còn thoáng.
   - *Đã sửa & xác nhận Vòng 2:* Bổ sung vòng tán cổ thụ dày 8 cây đại thụ/tùng/đa vây quanh trại sơn tặc, củi gỗ, khúc cây mục, đá rêu và lửa trại bập bùng, `std=41.1`.
5. **Khung cảnh 5 — Làng Tuyết Hộ Lửa, Băng Vực (`171051, 78099`) & Mobile `844×390`:**
   - *Vòng 1 phát hiện:* Nhà gỗ tuyết bị trùng 2 mái hiên củi hai bên.
   - *Đã sửa & xác nhận Vòng 2:* Thay bên phải bằng cây thông tuyết & giếng cổ, giữ 1 mái củi áp hông nhà gỗ phủ tuyết bên dòng Hàn Băng Hà có cá bơi, `std=57.0`; giao diện Mobile ngang `844×390` hiển thị thoáng đẹp, 0 đè HUD.

---

## 3. Kết quả kiểm chứng tự động toàn dự án **[Đã xác minh]**

- `node --check`: **119/119** file JS/MJS (`0` lỗi).
- Node Unit Tests: **16/16 bộ PASS** (`0` FAIL), gồm `tests/world_craft_dioramas.test.mjs` (`5/5` PASS).
- Chrome E2E 4+ Scenes (`tests/browser_world_craft_4scenes.test.mjs`): **PASS** (`0` consoleErrors, `0` pageErrors, `0` asset 404).
- Chrome E2E 10 Cụm (`tests/browser_e2e_full.mjs`): **10/10 PASS** (`0` console/page/HTTP errors, `0` lỗi WCAG `< 4.5` trên PC `1280×720` & Mobile `844×390`).
- Chrome 2-Tab Live (`tests/browser_2tab_sync_auth_map.test.mjs`): **PASS** trên Local & Cloudflare Pages Live (`v1.8.7`, `dtdl-shell-v16`, `dtdl-runtime-v10`).

