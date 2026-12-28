# WORLD ART BIBLE — ĐẤU TU ĐẠI LỤC (`WORLD_ART_BIBLE.md`)

> **Mục tiêu nghệ thuật:** Biến mọi khung hình trên bản đồ thành một **bức tranh phong cảnh Tiên Hiệp sống động** (giao thoa tinh thần thủy mặc *Nghịch Thủy Hàn / Võ Lâm Truyền Kỳ* và chiều sâu ấm áp kiểu *Studio Ghibli*), đồng thời giữ **khoảng thở chiến đấu rõ ràng**, giúp nhân vật 46 tạo hình, 40 bộ trang bị và 138 chiêu VFX luôn nổi bật tức thì ở cả PC lẫn Mobile.

---

## 1. Khóa Góc Nhìn, Ánh Sáng & Bóng Đổ (Unified Camera & Lighting Law)
- **Góc nhìn:** Top-down 3/4 nghiêng `~38°` thống nhất trên 100% công trình, cây cối, đá núi, cầu và tiểu cảnh (tuyệt đối không trộn góc phẳng 90° từ trên thẳng xuống với góc ngang 0°).
- **Hướng sáng chính:** Ánh nắng vàng ấm / ánh trăng dịu rọi từ **Tây Bắc (trên–trái)** xuống **Đông Nam (dưới–phải)**.
- **Bóng đổ tiếp đất (`Soft Contact Shadows`):**
  - Không dùng đen kịt `#000000`. Dùng tông bóng hòa khí quyển (`rgba(22, 32, 46, 0.28)` ban ngày trên cỏ/đá, `rgba(48, 34, 24, 0.26)` trên cát/thành, `rgba(10, 14, 30, 0.38)` trong Bí Cảnh/đêm).
  - Bóng ngả nhẹ về **Đông Nam (`+6px .. +14px` X, `+2px .. +5px` Y)** theo chiều cao vật thể và thời gian trong ngày (`worldClock`).
- **Đường viền:** Mực nâu đen mảnh (`#241B14` / `#1D2428`), dịu mắt, hài hòa với nhân vật 2D illustrated hiện có.

---

## 2. Bảng Màu Tương Phản Nhân Vật ↔ Nền (Figure-Ground Separation)
- **Nguyên tắc vàng:** Nền đất, thảm cỏ, mặt nước và tán lá xa giữ **độ bão hòa trung tính – dịu (`Saturation 28%–52%`)**, tránh xanh neon hay xám gắt để nhân vật, giáp vàng/đỏ, vòng hào quang và kỹ năng VFX nổi bật tức thì.
- **Bảng màu theo vùng (Biome Palettes):**
  1. **Thiên Thành (Kinh Đô Tiên Cảnh):** Đá phiến ngà xám ấm (`#9E9686` / `#B5AA96`), ngói lưu ly xanh lam–đỏ son (`#8C2F27` / `#2E5955`), ánh đèn lồng vàng mật ong (`#FFC857`), điểm hồng đào (`#F4A7B9`) & vàng ngân hạnh (`#E8B93E`).
  2. **Thảo Nguyên (Biển Cỏ Gió & Suối Mát):** Cỏ xanh ngọc dịu (`#5E7F4F`), vạt cỏ non vàng nắng (`#7D9453`), cỏ thu úa nhẹ (`#968B56`), lối đất nện ấm (`#B39872`), suối trong xanh ngọc (`#3A9BA8` → `#1E6075`).
  3. **Bờ Biển (Giao Thoa Lục Địa – Hải Dương):** 4 dải liên tục — Cỏ thông gió (`#5F7D4E`) → Cát vàng nắng (`#DFC896` / `#EFE0B8`) → Nước nông ngọc bích bọt trắng (`#4CC3C8` + `#EAF9FF`) → Biển sâu lam trầm (`#115077` → `#0C3D5E`) có ánh sáng lấp lánh.
  4. **Gia Viên & Sơn Môn (Động Phủ Thanh Tịnh):** Cỏ vườn xanh mát (`#537B4E`), trúc xanh rì (`#3E6B42`), đá bậc thềm sáng sạch (`#C5B89E`), hoa tử đằng tím phấn (`#9E78C9`), ao sen ngọc bích (`#2D8A96`), ánh thạch đăng ấm (`#FFD170`).
  5. **Bí Cảnh (`B1 → B5` & Phòng Boss):** Sàn đá cổ trầm (`#202B3A` / `#2B2536` tùy chủ đề), rêu cổ & vết nứt phù văn phát quang nhẹ, tinh thể linh thạch xanh lam–tím (`#56CCF2` / `#B388FF`), sương mù đáy vực dịu không che tầm nhìn giao tranh.
  6. **Các đại lục hoang dã còn lại (8 vùng):**
     - *Rừng Tai Ương:* Xanh rêu sâu `#2E4738`, cổ thụ rêu, nấm linh chi, đốm nắng lọc tán.
     - *Thủy Động:* Lam ngọc trầm `#245B66`, đá rêu, tinh thể nước, lau sậy & sen.
     - *Lôi Vực:* Tím than `#2E2A42`, đá nứt tĩnh điện, tinh thể lam-tím, tia sáng mờ.
     - *Thiên Nguyên Vực:* Ngọc bích thanh nhã `#678B74`, đào tiên, ngân hạnh, trúc xanh & cánh hoa bay.
     - *Sa Mạc:* Cát vàng mật `#C7A664`, đá Thái Hồ cát gió, ốc đảo cọ & bến nước.
     - *Ma Vực:* Đỏ nâu tro `#402633`, phong đỏ thẫm, đá nham thạch & tàn lửa bay.
     - *Địa Thâm Uyên:* Chàm tối `#1D233B`, trụ đá cổ nứt, xích sắt, tinh thể u linh & đom đóm.
     - *Băng Vực:* Lam tuyết êm `#89AFC4`, tùng tuyết, băng tinh thể & bông tuyết rơi.
     - *Thần Vực Hỗn Nguyên:* Kim ngọc tiên cảnh `#7C7466`, linh mộc phát sáng, đình cổ & mây trôi.

---

## 3. Quy Tắc Tỷ Lệ Chuẩn So Với Nhân Vật (`Hero Height ≈ 60–68px`)
| Nhóm cảnh vật | Tỷ lệ so với nhân vật | Kích thước vẽ chuẩn (`W × H`) |
| --- | --- | --- |
| Hoa dại, cánh hoa rụng, sỏi, nấm, vỏ sò | `0.4× – 0.7×` | `36×28` → `58×42 px` |
| Bụi dương xỉ, lau sậy, lá sen, đèn đá, bàn trà, kiếm cắm đá | `0.8× – 1.3×` | `52×56` → `86×78 px` |
| Tượng kỳ lân, lư hương đồng, cờ phướn, trụ đá cổ, tinh thể | `1.3× – 2.0×` | `76×92` → `110×126 px` |
| Sạp vải lụa, bến tàu & thuyền, giàn tử đằng, cầu vòm đá | `2.0× – 3.0×` | `135×105` → `196×138 px` |
| Cây thường (Trúc, Liễu, Phong, Ngân Hạnh, Đào) | `2.4× – 3.4×` | `145×165` → `196×218 px` |
| Cổ thụ điểm nhấn (Hero Trees, Linh Mộc) & Đình bát giác | `3.5× – 4.6×` | `215×235` → `270×275 px` |

---

## 4. Năm Nguyên Tắc Bố Cục Họa Sĩ Bắt Buộc
1. **Cụm tự nhiên 3 tầng (`Hero + Support + Ground Clutter`):** Không cắm cây đơn lẻ. Mọi cụm đều gồm: `1` đại thụ/landmark chính + `1–2` cây/đá phụ lệch cỡ + `2–3` bụi dương xỉ/hoa/đá rêu ôm gốc + `1–2` thảm cánh hoa/lá rụng sát đất.
2. **Đường dẫn mắt (`Leading Lines`):** Đại lộ đá phiến quảng trường, hàng đèn đá 2 bên đường, cờ phướn trước sơn môn, bờ suối có lau sậy và lối cầu gỗ tự nhiên dẫn mắt đến NPC, Cổng Thành, Bến Tàu và Cổng Bí Cảnh.
3. **Khung tự nhiên & Khoảng thở chiến đấu (`Framing & Negative Space`):** Cây dày và cụm đá ôm rìa màn hình, góc thành, ven đường; **giữ sạch hoàn toàn** lòng đường, nhịp cầu, khu vực đứng quanh NPC (`r >= 88px`), điểm hồi sinh, trung tâm Lôi Đài và vòng chiến đấu Boss (`khoảng cách Rương Boss ↔ Cửa Xuống Tầng >= 260px` giữ nguyên).
4. **Kể chuyện bằng môi trường (`Environmental Storytelling`):**
   - Thiên Thành: Lư hương tỏa khói trước quảng trường, bàn trà dở dưới gốc đào, sạp lụa rực màu, đèn đá dẫn lối.
   - Thảo Nguyên: Cổ kiếm cắm đá rêu, đình nghỉ ven suối, cụm lau sậy–lá sen bên cầu vòm, hoa dại theo vạt.
   - Bờ Biển: Bến tàu gỗ + thuyền nan neo cạnh sóng, vỏ sò/sao biển/đống lửa trại, cụm đá ngầm bọt trắng, đảo đá tùng nghiêng xa bờ.
   - Gia Viên & Sơn Môn: Rừng trúc, giàn tử đằng tím, đình bát giác bên ao sen cá koi, tượng kỳ lân & cờ phướn trước cổng, trận đồ linh khí tĩnh tọa.
   - Bí Cảnh: Trụ rồng gãy & xích cổ, tinh thể phát quang dẫn hướng vào phòng Boss, sương mù đáy vực & đốm linh hỏa.
5. **Chống lặp vô hồn (`Anti-Tiling & Variation`):** Trộn biến thể mặt đất hữu cơ có seed cố định (`WORLD_SEED`) + đắp mảng cỏ đậm/nhạt, vết nứt đá, cánh hoa và bóng mây khổng lồ trôi chậm để xóa hoàn toàn cảm giác ô gạch lặp đều.

---

## 5. Kiến Trúc Dựng Hình 7 Tầng Chiều Sâu (`js/render/worldParadiseArtPass.js`)
1. **Lớp 1 — Địa hình & Đường đi (Offscreen Chunk 512×512):** Tile đa biến thể hòa quyện + vết nứt đá + mảng cỏ tự nhiên nướng sẵn.
2. **Lớp 2 — Mặt nước 4 dải, Bờ biển & Bóng mây:** Bờ cát ướt → nước nông có bọt sóng nhịp `sin(time)` → biển sâu có ánh lấp lánh (specular glints) → dải bóng mây khổng lồ trôi chậm trên toàn lục địa.
3. **Lớp 3 — Thảm chi tiết sát đất & Dấu chân:** Cánh hoa rụng, thảm hoa dại, rêu chân tường, vòng gợn nước / bụi cỏ khi nhân vật bước qua cát, nước nông hoặc bãi cỏ.
4. **Lớp 4 — Bóng đổ tiếp đất mềm:** Bóng màu khí quyển ngả về hướng Đông Nam cho mọi công trình, cây, đá, NPC và nhân vật.
5. **Lớp 5 — Thế giới sắp xếp theo trục Y (`footY`):** Mọi cây, đình, sạp, đèn, tượng, đá, cầu, thuyền, NPC, quái, người chơi sort theo `footY`; tán cây & cờ phướn lay gió mềm (`sway`); khi nhân vật đi khuất sau tán cây lớn hoặc mái đình tự động làm mờ tán (`alpha ~ 0.62`).
6. **Lớp 6 — Ánh sáng điểm & Tia nắng xuyên tán:** Đốm nắng loang ấm dưới tán cây; quầng sáng vàng ấm dịu quanh đèn lồng, thạch đăng, lư hương, trận đồ và tinh thể (nổi rõ hơn khi chiều/đêm/mưa).
7. **Lớp 7 — Hạt khí quyển theo vùng (Pooled & Mobile-Scaled):** Cánh hoa đào, khói trầm, bồ công anh, bướm, bóng chim lướt cao, gợn mưa rơi, bọt sóng/hải âu biển, sương mù & đom đóm linh quang trong Bí Cảnh (Mobile tự giảm ~40% mật độ hạt để giữ FPS mượt).

