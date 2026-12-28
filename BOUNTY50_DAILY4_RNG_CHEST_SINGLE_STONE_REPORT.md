# Báo Cáo Tổng Tái Cân Bằng Kinh Tế Nhiệm Vụ, Rương Bí Cảnh Quay Độc Lập & Đơn Mệnh Giá Linh Thạch (`v2.16.16` / `dtdl-shell-v77`)

**Ngày phát hành:** 2026-12-28  
**Nhánh phát triển:** `feat/bounty50-daily4-midnight-reset-rng-chest-and-single-stone` → gộp `--no-ff` vào `main`  
**Kiểm soát cách ly:** `0` tệp cấm bị chỉnh sửa (`assets/sprites/**`, `skillVfxLot1..4.js`, `skillVfxEngine.js`, `factions.js`, `equipmentSets40.js`, `combat.js`, `skillMechanicsEngine.js`, `hud.js`, `companion*.js` giữ nguyên 100%).

---

## 1. Luật Đơn Mệnh Giá Linh Thạch Tuyệt Đối `[Đã xác minh]`
- Bổ sung tại `js/systems/currencyStore.js`: `normalizeSingleStonePrice`, `normalizeSingleStoneHaPham`, `validateSingleStoneDenomination`, `assertSingleStoneDenomination`, `stoneSpecToHaPham`, `formatPriceOrReward`, `grantSingleStoneReward`.
- Mọi giá bán/mua, phần thưởng, sạp hàng, đơn hàng, bước giá đấu giá (`computeAuctionBidStep`), lò rèn (`+3: 2 Thượng Phẩm`), đan đường (`Lò Huyền Thiết 3 Thượng · Tử Kim 10 Thượng · Cửu Long 22 Thượng`) và giao dịch 1-1 (`directTradeUI.js`) chỉ dùng **đúng 1 loại** (`Linh Thạch Hạ Phẩm` hoặc `Linh Thạch Thượng Phẩm`).
- **Bảo toàn 100% số dư tài khoản cũ:** tổng ví người chơi (`P.gold`) không bị cắt giảm hay xóa bất kỳ Hạ Phẩm nào.

---

## 2. Hệ Thống 50 Nhiệm Vụ Treo Thưởng, 4 Hằng Ngày & Reset Cứng `00:00:00` `[Đã xác minh]`
- **50 Nhiệm Vụ Treo Thưởng (`js/data/bountyQuests50.js`):** 50/50 ID và tiêu đề duy nhất gắn 100% `regionId` (`0..9`), `beastSprite` và `materialId` thật trong game:
  - `10 × 1★`: `5–8 Linh Thạch Hạ Phẩm`
  - `12 × 2★`: `10–14 Linh Thạch Hạ Phẩm`
  - `12 × 3★`: `16–22 Linh Thạch Hạ Phẩm`
  - `10 × 4★`: `25–30 Linh Thạch Hạ Phẩm` (khóa trần cứng `<= 30`)
  - `6 × 5★`: `1 Linh Thạch Thượng Phẩm` (`0` Hạ Phẩm)
  - Mỗi tài khoản nhận bảng riêng **5 nhiệm vụ/ngày** (tối đa `1` nhiệm vụ `5★`), làm đúng 1 lần/ngày, không ai tranh ai.
- **4 Nhiệm Vụ Hằng Ngày (`js/systems/dailyAndBountySystem.js`):** Rút `4` nhiệm vụ/ngày từ bể `14` hoạt động sinh hoạt & tu luyện (Đả tọa, Lò Rèn, Đan Đường, Lôi Đài, Bí Cảnh, Rương, Giao Thương, Khinh Công, Sơn Môn, Gia Viên, Đệ Tử/Thú Cưỡi, Thu thập, Hồn Hoàn, Giao lưu) — `0` trùng lặp với Treo Thưởng, thưởng cứng **`10–20 Linh Thạch Hạ Phẩm`**.
- **Reset cứng `00:00:00` UTC+7 (`js/systems/dailyResetClock.js`):** Đồng bộ lệch giờ Server, đếm ngược trực tiếp `Reset sau: HH:MM:SS` chỉ cập nhật `textContent` (`0` DOM rebuilds / `0` nháy), tự reset sạch cả trường hợp đã làm dở lẫn chưa chạm tới lúc `23:59:59 → 00:00:00`.
- **Chính Tuyến / Phụ Tuyến, Sơn Môn & Thành Tựu (`js/config/quests.js`, `js/systems/hiddenQuests.js`, `js/systems/dailyAndBountySystem.js`):**
  - Nhiệm vụ thường & 10 Phụ Tuyến: `10–20 Linh Thạch Hạ Phẩm`.
  - 4 cột mốc lớn Chính Tuyến (Chương 4, 6, 10, 12): `5 / 6 / 8 / 10 Linh Thạch Thượng Phẩm`.
  - Sơn Môn & Thành Tựu: mốc dễ `10–20 Linh Thạch Hạ Phẩm`, mốc khó `5–10 Linh Thạch Thượng Phẩm`.

---

## 3. Rương Bí Cảnh Quay Độc Lập Hên Xui & Kết Quả Monte Carlo `20.000` Lượt `[Đã xác minh]`
- Đã áp dụng trực tiếp `database/migration_034_dungeon_chest_independent_rng_and_single_stone.sql` lên Supabase Live (`iogyrqqdibtstzsltgny`, `0` lệnh `DROP`/`DELETE`/`TRUNCATE`) và đồng bộ Client `js/systems/serverDungeonSync.js`.

| Chỉ tiêu (`20.000` lượt/nhóm) | Rương Thường `B1–B4` | Rương Thường `B5` | Rương Boss `B5` | Mục tiêu thiết kế |
| --- | :---: | :---: | :---: | --- |
| Có Linh Thạch (đơn mệnh giá) | `59.72%` | `59.12%` | `76.41%` | Thường `60%` / Boss `75%` (+an ủi) |
| Có Nguyên liệu / Cây cỏ / Rác | `64.72%` | `64.84%` | `77.19%` | Thường `65%` / Boss `75%` (+an ủi) |
| Có Công pháp / Công thức Đan | `20.18%` | `20.25%` | `20.15%` | `20%` (`80%` không có) |
| Có Vũ khí / Trang bị | `5.15%` | `5.05%` | `5.01%` | `5%` (`95%` không có) |
| **Cấp Thần tổng lượt mở** | **`0.00%`** (`0` vượt Hiếm) | **`1.13%`** | **`1.07%`** | `B1–B4`: `0%` · `B5`: `~1.0%` (`[0.75%, 1.25%]`) |
| Kim Cương | `0.00%` | `0.00%` | `19.79%` | Thường `0%` · Boss `20%` |
| **Rương trống rỗng (`empty_chest`)** | **`10.76%`** (`2.151/20.000`) | **`11.13%`** (`2.227/20.000`) | `0.00%` (An ủi `3.92%`) | Thường `~10.6%` · Boss an ủi `~3.8%` |
| Chỉ có Linh Thạch (1 nhóm) | `16.08%` | `15.68%` | `13.10%` | Chứng minh quay độc lập thật |
| Chỉ có Nguyên liệu/Rác (1 nhóm) | `19.57%` | `19.71%` | `13.61%` | Chứng minh quay độc lập thật |
| Trúng kép (`>= 2` nhóm) | `50.28%` | `50.19%` | `71.20%` | Chứng minh đa tổ hợp hên xui |
| Trộn 2 loại Linh Thạch | **`0`** | **`0`** | **`0`** | Bắt buộc **`0`** |

---

## 4. Xác Minh Chrome CDP Thực Tế & Tự Soi 3 Ảnh `[Đã xác minh]`
- `tests/bounty50_daily4_midnight_rng_chest_audit.test.mjs`: **PASS 100%** (`0` console errors, `0` page errors, `0` HTTP `>= 400`).
- Đã tự soi 3 ảnh Chrome (`qa_v21616_1_bounty50_pc.png`, `qa_v21616_2_daily4_pc.png`, `qa_v21616_3_trade_single_stone_pc.png`): `0` chuỗi trộn 2 loại Linh Thạch, `0` viết tắt, 4 tab Nhật Ký Nhiệm Vụ hiển thị trọn vẹn không thanh cuộn thừa, đồng hồ `Reset sau: HH:MM:SS` chạy mượt với `0` DOM rebuilds.
