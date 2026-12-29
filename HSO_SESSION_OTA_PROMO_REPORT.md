# BÁO CÁO TRIỂN KHAI & KIỂM TOÁN — GÓI HẠ TẦNG APP RIÊNG, KHÓA PHIÊN HSO & 7 ẢNH QUẢNG CÁO (`v2.18.2`)

- **Phiên bản:** `v2.18.2` (`shellCache: dtdl-shell-v91`, `runtimeCache: dtdl-runtime-v23`, `shellVersion: 2`)
- **Nhánh phát triển:** `feat/hso-session-guard-ota-app-and-promo-art` → gộp `--no-ff` vào `main`
- **Bản trực tuyến:** `https://dau-tu-dai-luc.pages.dev/` (Trang tải App) · `https://dau-tu-dai-luc.pages.dev/game.html` (Game)
- **Bảo mật & Cách ly:** `0` tệp bị khóa bị chỉnh sửa, `0` bí mật bị lộ (`scanForSecrets` = `0`).

---

## 1. Tóm Tắt 3 Hạng Mục Cốt Lõi Đã Triển Khai

### ① Khóa Phiên Chống "Offline Ma" Kiểu HSO (`js/services/sessionGuard.js`)
- **Cô lập token theo từng cửa sổ / tab (`activeSessionStore`):** Lưu `active_auth_token`, `active_account_id`, `active_session_id` độc lập trong RAM + `sessionStorage` thay vì đọc `localStorage` dùng chung. `localStorage` chỉ giữ gợi ý tên đăng nhập gần nhất (`dtdl_last_username_hint_v1`) và tín hiệu phát hiện đăng nhập chéo (`dtdl_cross_tab_login_notice_v1`). Sự kiện `window.addEventListener('storage', ...)` chặn hoàn toàn việc tab khác ghi đè token của phiên đang chạy và khóa tức thì nếu cùng tài khoản đăng nhập ở cửa sổ khác.
- **Chốt chặn `expected_account_id` chống lưu chéo 100%:** Nối `assertExpectedAccountForSave(...)` vào toàn bộ đường dẫn lưu (`js/core/saveSystem.js`, `js/core/smartSaveManager.js`, `js/services/supabaseCloud.js` `smart_save_player`). Lệch dù chỉ 1 ký tự giữa `currentLoadedAccountId` và `activeSession.accountId` → hủy lệnh lưu ngay lập tức (`ACCOUNT_MISMATCH_SAVE_ABORTED`, gửi `0` request) và khóa auto-save.
- **Bộ giám sát liên tục 3 tín hiệu (`startHsoSessionMonitor`):** Theo dõi đồng thời `window.offline`/`online`, `document.visibilitychange` (`visible` → lập tức xác thực phiên `rpc_verify_active_session` & tự nối lại Supabase Realtime trong `1–2s` nếu rớt), và heartbeat định kỳ.
- **Cưỡng chế chặn "Offline Ma":** Khi xảy ra `SESSION_DISPLACED` hoặc `NETWORK_LOST`, lập tức đặt `G.pause = true`, xóa sạch phím di chuyển/tấn công, khóa mọi timer auto-save và bật Overlay chặn toàn màn hình tiếng Việt 100% trên nền mờ `assets/promo/cover_do_kiep_phi_thang.jpg` (`Đăng Nhập Lại` khi bị đăng nhập nơi khác; `Thử Kết Nối Lại` / `Về Màn Hình Đăng Nhập` khi rớt mạng).

### ② OTA Delta Hot-Update Trực Tiếp Trong App (GitHub · 0 Đồng VPS)
- **Sinh Manifest Chênh Lệch (`scripts/build_ota_bundle.mjs`):** Quét toàn bộ ruột game (`game.html`, `version.json`, `manifest.json`, `js/`, `css/`, `assets/`, `config/`), loại trừ sạch tệp dev/test/báo cáo/vỏ App (`tests/`, `desktop/`, `mobile/`, `database/`, `tmp_*`, `*_REPORT.md`), tính `SHA-256` & dung lượng từng tệp và xuất **`ota-manifest.json`** (`2.559` tệp · `134.87 MB`).
- **Cấu hình nguồn tập trung (`config/ota-config.json`):** 1 tệp duy nhất chứa URL `ota-manifest.json` trên GitHub Pages (`https://tinh-minh.github.io/Dau-La/ota-manifest.json`, fallback Cloudflare Pages) và cờ tùy chọn **`appOnlyMode`** (`false` mặc định; khi đổi thành `true`, trình duyệt web thường tự chuyển về Trang Tải App `index.html`, còn App PC `.exe` và Android `.apk` vào thẳng game qua `js/core/appOnlyGate.js`).
- **Vỏ App PC Windows (`desktop/`):** `desktop/otaEngine.js`, `desktop/ota-splash.html`, `desktop/main.js`, `desktop/preload.js`, `desktop/package.json` — tải chênh lệch vào `userData/ota/.ota_staging/`, xác thực `100%` SHA-256, hoán đổi nguyên tử vào `userData/ota/current/` và phục vụ qua giao thức bảo mật `dtdl-ota://app/game.html` (bỏ qua tải `< 1s` khi trùng phiên bản). Khi rớt mạng, HTTP 500 hoặc sai SHA-256 → xóa sạch `.ota_staging/` và bảo toàn `100%` bản cũ.
- **Vỏ App Android (`mobile/`):** `mobile/android-plugins/OtaDeltaUpdater.java`, `mobile/ota-splash.html`, `mobile/android-plugins/ShellHardeningHelper.java` — triển khai đầy đủ tải delta vào `filesDir/ota/.ota_staging/`, kiểm tra `MessageDigest("SHA-256")`, hoán đổi nguyên tử vào `filesDir/ota/current/` và rollback an toàn khi lỗi.
- **CI/CD Tự Động (`.github/workflows/release-app-and-ota.yml`):** Tự động xuất `ota-manifest.json` + đẩy gói OTA lên GitHub Pages, đồng thời build và đính kèm `dau-tu-dai-luc-windows.exe` + `dau-tu-dai-luc-mobile.apk` lên GitHub Releases.

### ③ Tích Hợp Đủ 7 Ảnh Bìa & Quảng Cáo Sắc Nét (`assets/promo/`)
- Đã đối chiếu đúng cả thứ tự 1 → 7 lẫn nội dung chữ, tẩy sạch ngôi sao góc dưới phải giữ tỉ lệ `16:9` (`1344×756`, bản `.jpg` + `.webp`):
  1. `assets/promo/cover_do_kiep_phi_thang.jpg` *(Ảnh Bìa Chính — Độ Kiếp Phi Thăng)*
  2. `assets/promo/promo_son_mon_gia_vien.jpg` *(Sơn Môn & Gia Viên)*
  3. `assets/promo/promo_luyen_dan_ren_binh.jpg` *(Luyện Đan · Rèn Binh)*
  4. `assets/promo/promo_loi_dai_ty_thi.jpg` *(Lôi Đài · Tỷ Thí)*
  5. `assets/promo/promo_dau_gia_thuong_hoi.jpg` *(Đấu Giá · Thương Hội)*
  6. `assets/promo/promo_pho_ban_san_boss.jpg` *(Phó Bản · Săn Boss)*
  7. `assets/promo/promo_thanh_thien_gioi.jpg` *(Thánh Thiên Giới)*
- Đăng ký tập trung tại `js/config/promoMedia.js`, tích hợp trình chiếu cross-fade 5s tại Màn Hình Đăng Nhập (`js/ui/promoBackdrop.js` + `game.html`) và Màn Hình Tải OTA (`desktop/ota-splash.html`, `mobile/ota-splash.html`), nâng cấp Trang Tải App (`index.html` Hero Banner + 2 nút tải PC/Android + Thư Viện 7 Ảnh + Lightbox toàn màn hình), gắn `og:image`/`twitter:image` (`index.html`, `game.html`), cập nhật `manifest.json` và `README.md`.

---

## 2. Kết Quả 4 Cổng Kiểm Toán (`[Đã xác minh]`)

| Cổng Kiểm Định | Kết Quả Thực Thi |
| :--- | :--- |
| **Cổng 1 — Cách Ly (`git diff --name-only main`)** | **PASS (`0` vi phạm)** — Không chạm `assets/sprites/**`, `skillVfxLot1..4.js`, `factions.js`, `equipmentSets40.js`, `serverDungeonSync.js`, `dungeonEngine.js`, `mapLayoutEditor.js`, `hud.js`, `popupDesignSystem.css`, `mobileMobaUi.css`, `companion*.js`, `database/**`, Stage 1 & 1B. |
| **Cổng 2 — Cú Pháp (`node --check`)** | **PASS (`171/171` file JS/MJS, `0` lỗi)** gồm `js/**/*.js`, `desktop/**/*.js`, `scripts/**/*.mjs`, `sw.js`. |
| **Cổng 3 — Bộ Test Mới (`tests/hso_session_ota_promo_audit.test.mjs`)** | **PASS (`12/12`, Unhappy-Case `9/12 = 75%`)** — Đã kiểm chứng cô lập token giữa 2 tab, chặn `expected_account_id` lệch (`0` RPC), cưỡng chế `G.pause = true` khi `SESSION_DISPLACED`/`NETWORK_LOST`, tự nối lại Realtime khi quay lại tab, `build_ota_bundle.mjs` + Delta diff, rollback SHA-256 mismatch & đứt mạng / HTTP 500 giữ nguyên 100% bản cũ, Atomic Swap & bỏ qua tải khi trùng bản, `APP_ONLY_MODE`, và đủ `7/7` ảnh promo. |
| **Cổng 4 — Hồi Quy Toàn Hệ Thống + Soi Chrome CDP Thật** | **PASS (`6/6` bộ hồi quy `REGRESSION_FAILS=0`):** `ota_shell_security`, `dungeons_100_portal_security`, `bounty50_daily4_midnight_rng_chest_audit`, `lot4b_dungeon_themes_100pct_audit`, `stage1_security_friction_liveops_audit` (`18/18`), `stage1b_pk_karma_bounty_prison_audit` (`14/14`). **Chrome CDP (`1280×720` PC & `390×844` / `844×390` Mobile):** đã soi trực tiếp đủ 7 ảnh chụp (`index.html` Hero/Gallery/Lightbox/Mobile + `game.html` Login/HSO Overlay/Mobile), **`0` HTTP 404, `0` `console.error`, `0` `pageerror`, `0` ảnh gãy**. |

> **Ghi chú minh bạch (`[Static Inspection]`):** Phần biên dịch nhị phân `.exe` (Windows NSIS) và `.apk` (Android Gradle/Capacitor) được đóng gói trên runner GitHub Actions (`.github/workflows/release-app-and-ota.yml`), chưa chạy `electron-builder` / `gradlew` cục bộ trên máy này.

---

## 3. Hướng Dẫn Vận Hành (0 Đồng VPS)

### A. Bấm 1 Nút Trên GitHub Actions Để Xuất Bộ Cài `.exe` & `.apk` Lần Đầu
1. Mở kho mã nguồn GitHub (`Tinh-Minh/Dau-La`) → vào **Settings → Pages → Source: GitHub Actions** (chỉ bật 1 lần đầu để lưu trữ miễn phí `ota-manifest.json` và ruột game).
2. Vào tab **Actions → `Release App (PC EXE + Android APK) & Publish GitHub OTA Bundle` → bấm `Run workflow`** (hoặc chạy lệnh đẩy tag: `git tag v2.18.2 && git push origin v2.18.2`).
3. Chờ ~4–6 phút, tải 2 tệp cài đặt tại **Releases** (`dau-tu-dai-luc-windows.exe` và `dau-tu-dai-luc-mobile.apk`) hoặc gửi link `https://dau-tu-dai-luc.pages.dev/` cho người chơi tải.

### B. Phát Hành Bản Cập Nhật OTA Cho Các Lần Sau (Chỉ Cần `git push`)
1. Cập nhật số phiên bản trong `version.json` và đồng bộ `sw.js`.
2. Chạy `node scripts/build_ota_bundle.mjs` để cập nhật `ota-manifest.json` mới.
3. Chạy `git push origin main` (và đẩy tag `v*` hoặc chạy job `publish-ota-bundle` / deploy Cloudflare Pages `node scripts/deploy_cloudflare.mjs`).
4. Người chơi mở lại App `.exe` / `.apk` → màn hình cập nhật 7 ảnh tự tải đúng những tệp thay đổi (Delta), xác thực SHA-256, hoán đổi nguyên tử và vào thẳng game **không bao giờ phải cài lại App**.

### C. Bật/Tắt Chế Độ Chỉ Cho Chơi Trên App (`APP_ONLY_MODE`)
- Mở đúng 1 tệp [`config/ota-config.json`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/config/ota-config.json) (và `desktop/ota-config.json`) → đổi `"appOnlyMode": true` để khóa trình duyệt web thường về Trang Tải App `index.html`, trong khi App `.exe` & `.apk` vẫn vào game bình thường.
