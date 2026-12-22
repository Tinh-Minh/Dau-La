# Đấu Tu Đại Lục — Phiên Bản PC & Mobile (PWA + Auto-Update)

Game nhập vai tu tiên 2D sống động: 10 khu vực đại lục (`4200×2800`), 23 môn phái, 300+50 công pháp, 12 cảnh giới (108 cấp), 32 đan lô (5 Đan Lô Cấp Thần duy nhất), 108 công thức đan dược, 24 tính cách NPC, 48 NPC ẩn, 8 phó bản ẩn, Thánh Thiên Giới, Lôi Đài, Chợ & Bày Sạp, Gia Viên, Nông Trại, Sơn Môn, Đệ Tử & Đạo Lữ.

## 📱 Chơi & Cài Về Điện Thoại (Tự Động Cập Nhật)
1. Sau khi bật **GitHub Pages** (`Settings → Pages → Source: GitHub Actions`), mở link game dạng:
   `https://<ten-github>.github.io/<ten-repo>/`
2. **Android (Chrome):** Chọn nút **📲 Cài về điện thoại** trong **Cài Đặt** (hoặc menu `⋮ → Thêm vào màn hình chính`).
3. **iPhone (Safari):** Bấm nút **Chia sẻ (□↑) → Thêm vào MH chính**.
4. **File cài `.apk` (Android):** Vào tab **Actions → Build Android APK** và bấm **Run workflow** (hoặc push tag `v1.0.1`), sau vài phút tải trực tiếp file `dau-tu-dai-luc-mobile.apk`!

## 🔄 Cơ Chế Tự Động Cập Nhật Trong Game
- Mỗi lần `git push` lên nhánh `main`, GitHub Actions tự động:
  1. Cập nhật `build` trong `version.json`.
  2. Deploy bản mới lên GitHub Pages.
- Trên máy người chơi (`js/core/autoUpdater.js` + `sw.js`), game tự kiểm tra `version.json` khi mở game, mỗi 2 phút và khi quay lại ứng dụng. Khi có bản mới sẽ hiện thanh thông báo **"Cập nhật ngay"** — tự lưu tiến trình trước khi tải lại phiên bản mới nhất!

## 💻 Chạy Cục Bộ (PC)
```bash
python -m http.server 8080
```
Mở `http://localhost:8080`.

