# ⚔️ Đấu Tu Đại Lục — Game Nhập Vai Tu Tiên 2D Trực Tuyến

<p align="center">
  <img src="assets/promo/cover_do_kiep_phi_thang.jpg" alt="Đấu Tu Đại Lục — Độ Kiếp Phi Thăng" width="100%" />
</p>

Game nhập vai tu tiên 2D trực tuyến chuẩn MMORPG: **16 Đại Cảnh Giới (7 tầng/cảnh giới · Lv.1 → Lv.112)**, **23 môn phái** với **46 tạo hình Nam/Nữ độc bản** và **138 chiêu thức VFX vẽ tay**, **40 bộ trang bị phối ghép**, **100 Bí Cảnh 10 chủ đề** đồng bộ 100% trên máy chủ, **Kinh tế 2 mệnh giá Linh Thạch**, **Lôi Đài**, **Đấu Giá Thương Hội**, **Luyện Đan · Rèn Binh**, **Sơn Môn**, **Gia Viên**, **Đồ Sát PK Đỏ · Truy Nã · Thiên Lao** và **Thánh Thiên Giới**.

---

## 🖼️ Thư Viện Hình Ảnh Giới Thiệu

| Sơn Môn & Gia Viên | Luyện Đan · Rèn Binh |
| :---: | :---: |
| <img src="assets/promo/promo_son_mon_gia_vien.jpg" alt="Sơn Môn & Gia Viên" width="100%" /> | <img src="assets/promo/promo_luyen_dan_ren_binh.jpg" alt="Luyện Đan · Rèn Binh" width="100%" /> |

| Lôi Đài · Tỷ Thí | Đấu Giá · Thương Hội |
| :---: | :---: |
| <img src="assets/promo/promo_loi_dai_ty_thi.jpg" alt="Lôi Đài · Tỷ Thí" width="100%" /> | <img src="assets/promo/promo_dau_gia_thuong_hoi.jpg" alt="Đấu Giá · Thương Hội" width="100%" /> |

| Phó Bản · Săn Boss | Thánh Thiên Giới |
| :---: | :---: |
| <img src="assets/promo/promo_pho_ban_san_boss.jpg" alt="Phó Bản · Săn Boss" width="100%" /> | <img src="assets/promo/promo_thanh_thien_gioi.jpg" alt="Thánh Thiên Giới" width="100%" /> |

---

## 📦 Tải Ứng Dụng Chính Thức (Cài 1 Lần — Tự Cập Nhật OTA Trong Game)

- **PC Windows (`.exe`):** [`dau-tu-dai-luc-windows.exe`](https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-windows.exe)
- **Android (`.apk`):** [`dau-tu-dai-luc-mobile.apk`](https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-mobile.apk)
- **Trang tải chính thức:** `https://dau-tu-dai-luc.pages.dev/`

### 🚀 Xuất Bộ Cài `.exe` / `.apk` Lần Đầu Bằng 1 Nút Trên GitHub Actions
1. Vào tab **Actions → Release App (PC EXE + Android APK) & Publish GitHub OTA Bundle** (`.github/workflows/release-app-and-ota.yml`).
2. Nhấn **Run workflow** (hoặc đẩy tag `git tag v2.18.2 && git push origin v2.18.2`).
3. GitHub Actions sẽ tự động tạo `ota-manifest.json`, phát hành gói tài nguyên OTA lên GitHub Pages (0 đồng VPS), đồng thời biên dịch và đính kèm `dau-tu-dai-luc-windows.exe` cùng `dau-tu-dai-luc-mobile.apk` vào GitHub Releases.

### 🔄 Phát Hành Bản Cập Nhật OTA Cho Các Lần Sau (Chỉ Cần `git push`)
1. Cập nhật phiên bản trong `version.json`, chạy `node scripts/build_ota_bundle.mjs` để cập nhật `ota-manifest.json`.
2. Đẩy mã lên nhánh `main` (`git push origin main`) và deploy Cloudflare Pages / GitHub Pages.
3. Khi người chơi mở App `.exe` / `.apk`, màn hình cập nhật tài nguyên sẽ tự so sánh SHA-256, tải đúng những tệp thay đổi (Delta Download) vào `.ota_staging/`, xác thực toàn vẹn 100% và hoán đổi nguyên tử vào thẳng game — **không bao giờ phải tải hay cài lại `.exe` / `.apk`**.

---

## 💻 Chạy Cục Bộ (Phát Triển)
```bash
python -m http.server 8080
```
Mở `http://localhost:8080/index.html` (Trang tải App) hoặc `http://localhost:8080/game.html` (Vào game).
