# Báo Cáo Tổng Tái Cân Bằng Kinh Tế 2 Mệnh Giá, Kim Cương Boss 20%, Lôi Kiếp & Chỉ Số (`v2.15.0`)

**Nhánh phát triển:** `feat/dual-tier-spirit-stones-tribulation-and-stats-rebalance` → gộp `--no-ff` vào `main`  
**Phiên bản:** `2.15.0` (`dtdl-shell-v60`)  
**Migration Supabase Live (`iogyrqqdibtstzsltgny`):** `database/migration_027_dual_linh_thach_and_boss_diamonds.sql` (`Success`, `0` lệnh `DROP`/`DELETE`/`TRUNCATE`)

---

## 1. Bảng Đối Chiếu Nguồn Kinh Tế & Cắt Sạch Kim Cương Miễn Phí (Pha 0 → Pha 1)

| Hạng Mục | Trước `v2.15.0` (Cũ) | Sau `v2.15.0` (Mới — Đã Xác Minh) |
|---|---|---|
| Mệnh giá Linh Thạch | 1 đơn vị phẳng `LT` dễ lạm phát | **2 mệnh giá (`1 Thượng Phẩm = 100 Hạ Phẩm`)** lưu 1 số nguyên dương `totalHaPham` (`P.gold`), tự thối tiền lẻ & gom Hạ Phẩm trả Thượng Phẩm (`100:1`) |
| Rơi từ Quái Thường | `Math.round(xp * 0.08)` rơi 100% mỗi con | **Đúng `30%` → đúng `1` Hạ Phẩm** (`70% → 0`, `0` Thượng Phẩm, `0` rơi đúp trong Bí Cảnh — khóa cứng cả PostgreSQL lẫn Overworld) |
| Khai thác Mỏ Nguyên Thạch | Chỉ rơi vật liệu khoáng | **`90%` rơi `2–3` Hạ Phẩm**, **`10%` nhân phẩm rơi `3–10` Hạ Phẩm** (trần cứng `10`) |
| Kim Cương từ Quái / Rương Túi / Quest / Tân Thủ | Rơi miễn phí từ `shopBag.js:42`, `inventoryUI.js:485`, `story.js:522`, `manuals300.js:9197`, `player.js:64` | **CẮT SẠCH 100% (`0` KNB miễn phí)**. Duy nhất 2 nguồn: **Rương Boss mỗi tầng Bí Cảnh (`20%` phía Server)** và **Nạp tiền** |
| Chợ & Giao Dịch 1-1 | Chỉ nhập 1 con số thô | Có **bộ chọn đơn vị (Hạ / Thượng)** + **dòng xem trước quy đổi (`= X Thượng · Y Hạ`)** + khóa nguyên không âm |
| Di cư tài khoản cũ (`migrateDualCurrencyAndRebalanceV1`) | Chưa có | **Idempotent (`balanceRebalanceVersion = 2`)**: giữ nguyên giá trị làm `totalHaPham` cho `<= 500.000` (`<= 5.000 Thượng`), nén mượt liên tục phần vượt trên `500.000` với trần `2.500.000 Hạ` (`25.000 Thượng`); bảo toàn 100% KNB/Cấp/Phái/Đồ/Kỹ năng |

---

## 2. Bảng Phân Khúc Giá Mua/Bán (`sellPrice = 30% buyPrice`, `0` Exploit Đẻ Tiền)

### A. Linh Thạch Hạ Phẩm & Thượng Phẩm
| Phân Khúc | Ví Dụ Mặt Hàng / Tính Năng | Giá Mua | Giá Bán Lại (`30%`) |
|---|---|---|---|
| **Tầng Hạ Phẩm (`5 – 95 Hạ`)** | Nghỉ Quán Trọ, Đan Hồi Huyết nhanh, Đan HP/MP Sơ Cấp, Sửa Đồ | `5 – 25 Hạ Phẩm` | `2 – 8 Hạ Phẩm` |
| **Tầng Hạ Phẩm (`25 – 90 Hạ`)** | Linh Thảo 100 năm, Yêu Đan, Tụ Linh Đan, Đá Cường Hóa (`15 Hạ/viên`), Đồ Tân Thủ Lv.1–20, Cường Hóa `+1` (`50 Hạ`) | `30 – 90 Hạ Phẩm` | `9 – 27 Hạ Phẩm` |
| **Tầng Thượng Phẩm Dân Cày (`1 – 100 Thượng`)** | Học Võ Học 6 chiêu (`1–25 Thượng`), Tẩy Điểm (`2 Thượng`), Bùa Bảo Hộ (`4 Thượng`), Đồ Linh/Huyền (`4–40 Thượng`), Cường Hóa `+2..+9` (`1–75 Thượng`) | `1 – 75 Thượng Phẩm` | `30 Hạ – 22 Thượng` |
| **Tầng Cao Cấp (`100 – 1.000 Thượng`)** | Cường Hóa `+10..+11` (`120–400 Thượng`), Lập Sơn Môn (`150 Thượng`), Trang Bị 40 Bộ B3–B4 (`120–650 Thượng`), Thú Cưỡi trung cấp (`80–950 Thượng`) | `80 – 950 Thượng Phẩm` | `24 – 285 Thượng` |
| **Tầng Đại Gia (`1.000 – 10.000 Thượng`)** | Cường Hóa `+12..+14` (`1.200–4.500 Thượng`), Thần Binh B5 (`2.800–4.060 Thượng`), Thần Thú (`2.200–8.500 Thượng`) | `1.200 – 8.500 Thượng Phẩm` | `360 – 2.550 Thượng` |
| **Siêu Tuyệt Phẩm (`> 10.000 Thượng`)** | Cường Hóa `+15` (`15.000 Thượng`), Vũ Khí Siêu Cực Phẩm B5 Tụ Bảo Các (`15.000 Thượng`) | `15.000 Thượng Phẩm` | `4.500 Thượng` |

### B. Bảng Giá Kim Cương (`10` ít · `100` vừa · `1.000` nhiều)
| Hạng Mục | Giá Kim Cương (KC) |
|---|---|
| Tiện ích nhỏ (Tẩy điểm `15 KC`, Đổi tên `25 KC`, Phù Bảo Hộ Lôi Kiếp `30 KC`) | `10 – 40 KC` |
| Tầm trung (Mở rộng kho `90 KC`, Bích Ngọc Tiên Lộc `110 KC`, Bạch Vũ Tiên Hạc `150 KC`, Thanh Liên Phi Kiếm `220 KC`) | `80 – 220 KC` |
| Cao cấp / Thần Thú (Hỗn Nguyên Kỳ Lân `550 KC`, Cửu Thiên Hỏa Phượng `680 KC`, Thái Cổ Kim Long `950 KC`, Ngoại trang cực phẩm `1.150 KC`) | `500 – 1.200 KC` |

---

## 3. Kết Quả Kiểm Chứng Monte Carlo (`10.000` Lần Thử) — `[Đã xác minh]`

| Phép Thử (`N = 10.000`) | Yêu Cầu Chuẩn | Kết Quả Thực Đo | Trạng Thái |
|---|---|---|---|
| Quái Thường (`rollMobLinhThachHaPhamDrop`) | `28.5% – 31.5%`, chỉ trả `0` hoặc `1` (`max === 1`) | **`30.10%`** (`3.010 / 10.000`), `max = 1`, `0` mẫu `>= 2` | **PASS** |
| Mỏ Nguyên Thạch (`rollOreLinhThachHaPhamDrop`) | `88.5% – 91.5%` nhánh `2–3`, `min >= 2`, `max <= 10` | **`89.93%`** nhánh `2–3`, `min = 2`, `max = 10`, `767` nhân phẩm `4–10` | **PASS** |
| Rương Thường Bí Cảnh (`floor`) | `0%` Kim Cương | **`0 / 10.000`** (`0%`) | **PASS** |
| Rương Boss Tầng **B1** (PostgreSQL `20%`) | `~20%`, biên `[1, 2]` | **`19.92%`**, `min = 1`, `max = 2` | **PASS** |
| Rương Boss Tầng **B2** (PostgreSQL `20%`) | `~20%`, biên `[1, 4]` | **`20.04%`**, `min = 1`, `max = 4` | **PASS** |
| Rương Boss Tầng **B3** (PostgreSQL `20%`) | `~20%`, biên `[1, 6]` | **`19.81%`**, `min = 1`, `max = 6` | **PASS** |
| Rương Boss Tầng **B4** (PostgreSQL `20%`) | `~20%`, biên `[1, 8]` | **`20.89%`**, `min = 1`, `max = 8` | **PASS** |
| Rương Boss Tầng **B5** (PostgreSQL `20%`) | `~20%`, biên `[1, 10]` | **`19.54%`**, `min = 1`, `max = 10` | **PASS** |

---

## 4. Đường Cong Chỉ Số `Lv.1 → Lv.120` & Sát Thương Lôi Kiếp — `[Đã xác minh]`

### A. Đường Cong Chỉ Số An Toàn PostgreSQL (`js/config/balanceConstants.js`)
| Cấp | Tank HP (`< 50.000`) | DPS Power (`< 4.000`) | Mana (`< 6.000`) | Khinh Công (`100–200`) | Tu Vi (`< 150.000`) | Đạo Hạnh (`< 250.000`) |
|---:|---:|---:|---:|---:|---:|---:|
| **Lv.1** | `323` | `33` | `156` | `100` | `129` | `155` |
| **Lv.30** | `2.301` | `298` | `1.074` | `120` | `7.126` | `7.397` |
| **Lv.60** | `5.813` | `711` | `2.352` | `170` | `28.062` | `24.065` |
| **Lv.90** *(Set B4)* | `13.779` | `1.801` | `3.954` | `200` | `64.581` | `54.303` |
| **Lv.120** *(Full B5)* | `22.483` | `2.777` | `5.870` | `200` | `117.688` | `96.183` |

- **Giảm thương Giáp / Kháng Phép:** `100 / (100 + effDef)` mượt từ `12% → 62%`.
- **Mana chiêu thức:** Đánh thường `0 MP` (+`2 MP` khi trúng); Slot 1–3 tốn `5%–7%`; Slot 4–5 tốn `10%–12%`; Tuyệt Kỹ Slot 6 tốn `19%`; Triệu Hồi Khô Lâu `2%`; hồi MP `+3.5%/s` ngoài chiến đấu, `+1.2%/s` trong chiến đấu.
- **Khinh Công:** Bể `100 → 120 → 145 → 170 → 200`; bay tốn `7/s`; Lướt `Space` tốn `15/lần`; hồi đất `+12/s` (đứng yên/thiền `+16/s`).

### B. Bảng Kiểm Định Lôi Kiếp Đánh Đau (`js/systems/tribulation.js`)
| Cảnh Giới Đột Phá | Số Đạo Sét | Đứng Im AFK (Không Né / Khiên / Đan) | Counterplay (Né `0.9s` + Khiên + Đan) |
|---|---:|---|---|
| **Trúc Cơ** | `3 đạo` (đạo cuối `×1.45`) | **CHẾT THẬT** (`120% MaxHP`) | **SỐNG SÓT** (còn `315 HP`) |
| **Kim Đan** | `5 đạo` (đạo cuối `×1.45`) | **CHẾT THẬT** (`103% MaxHP`) | **SỐNG SÓT** (còn `656 HP`) |
| **Nguyên Anh** | `6 đạo` (đạo cuối `×1.45`) | **CHẾT THẬT** (`110% MaxHP`) | **SỐNG SÓT** (còn `892 HP`) |
| **Hóa Thần** | `9 đạo` (đạo cuối `×1.45`) | **CHẾT THẬT** (`122% MaxHP`) | **SỐNG SÓT** (còn `1.465 HP`) |
| **Chân Tiên** | `9 đạo` (đạo cuối `×1.45`) | **CHẾT THẬT** (`109% MaxHP`) | **SỐNG SÓT** (còn `5.235 HP`) |

- Lôi Sát bỏ qua `50%` Giáp & Kháng Phép; cảnh báo vòng sét `0.9s`; thất bại hồi sinh `30% HP`, mất `15%` Tu Vi hiện tại (không rớt cấp, không hỏng đồ), hồi `60s` đánh lại.
