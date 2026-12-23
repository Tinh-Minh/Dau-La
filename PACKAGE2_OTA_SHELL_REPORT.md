# BÁO CÁO TRIỂN KHAI & KIỂM CHỨNG — GÓI 2: BẢO MẬT SQL, KHÓA VỎ APK/EXE, OTA 2 TẦNG & CLOUDFLARE PAGES
**Dự án:** Đấu Tu Đại Lục (`G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc`)  
**Nhánh làm việc:** `feat/pkg2-ota-shell` *(tách từ `feat/smart-save-security`, chưa push lên GitHub theo đúng yêu cầu)*  
**Cam kết bảo mật:** `0` chuỗi `service_role`, mật khẩu DB hay access token trong mã nguồn, lịch sử git và báo cáo này.

---

## 1. Tóm Tắt 5 Pha Đã Hoàn Thành

### Pha 1 — Bịt Kín 3 Điểm Bảo Mật Gói 1 (`2d39a29`)
- **Đóng cửa hậu RPC cũ (`database/migration_002_smart_save_security.sql`):** Tự động tìm & `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated` cho toàn bộ overload của `rpc_save_game`, `rpc_market_buy_listing`, `rpc_save_player_raw`, `rpc_overwrite_save`. Cập nhật [`js/services/supabaseCloud.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js) ưu tiên gọi `rpc_market_buy_listing_safe` và `claim_game_session` + `smart_save_player` (chỉ fallback khi server trả HTTP `404` tức chưa dán Migration 002).
- **Chống spam ghi đè nát 3 mốc backup:** Trong `smart_save_player`, gỡ bỏ hoàn toàn việc tin `p_milestone_reason` / `p_is_milestone` từ client để xoay vòng `player_save_backups`. Server tự kiểm chứng: chỉ chụp backup khi (a) `last_backup_at` đã cách `>= 15 phút`, HOẶC (b) có tiến triển thật (`new_lv > old_lv` hoặc tăng số vật phẩm `isDivineUnique` hợp lệ). Nhãn `pre_restore` bị khóa chặt chỉ được ghi từ bên trong `restore_save_backup()`.
- **Khóa chặt `SELECT` trực tiếp của `anon`/`authenticated`:** `REVOKE ALL` + RLS deny-all trên `public.game_saves`, `public.player_save_backups`, `public.cheat_flags`, `public.market_payouts` và toàn bộ schema `app_private`. Đồng thời đối chiếu `js/services/supabaseCloud.js` cấp đầy đủ `GRANT SELECT` + policy công khai read-only cho `market_listings`, `world_chat_messages`, `arena_fighters`, `arena_matches`, `world_global_registry`, `player_profiles`.

### Pha 2 — Cấu Hình Phát Hành Tập Trung & Khóa Cứng Vỏ Mobile / Desktop (`ade81b8`)
- **Cấu hình URL duy nhất:** Tạo [`config/live-release.json`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/config/live-release.json) (`liveGameUrl`, `allowedOrigins`, `fallbackLocal: true`, `shellVersion: 1`).
- **Vỏ Mobile Android (`mobile/`):**
  - Tạo [`mobile/android-plugins/ShellHardeningHelper.java`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/mobile/android-plugins/ShellHardeningHelper.java): khóa cứng zoom WebView (`setSupportZoom(false)`, `setBuiltInZoomControls(false)`, `setDisplayZoomControls(false)`, `setTextZoom(100)`), truyền định danh vỏ đóng băng `window.__DTDL_SHELL__ = { platform: 'android', shellVersion: 1 }` + hậu tố User-Agent `DTDL-AndroidShell/1`, chặn mở URL lạ ngoài `allowedOrigins` trong WebView (mở link `https://` ngoài bằng trình duyệt hệ thống), và fallback về cục bộ hoặc [`mobile/offline-error.html`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/mobile/offline-error.html) có nút **Thử lại**.
  - Nối tự động vào [`.github/workflows/build-apk.yml`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/.github/workflows/build-apk.yml). Xác nhận [`game.html`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/game.html) khóa `viewport` (`maximum-scale=1, user-scalable=no`) và [`css/style.css`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/style.css) đặt `touch-action: none` trên Canvas `#c`.
- **Vỏ Desktop Windows (`desktop/`):**
  - Gia cố [`desktop/main.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/desktop/main.js) & [`desktop/preload.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/desktop/preload.js): khóa zoom (`setVisualZoomLevelLimits(1, 1)`, `setZoomFactor(1)`, chặn `Ctrl +/-/0` & `Ctrl+wheel`), ẩn menu và khóa DevTools (`F12`, `Ctrl+Shift+I/J/C`, `Ctrl+U`, chuột phải Inspect) khi chạy bản phát hành (không có `--dev`), cấu hình Preload Bridge an toàn (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) chỉ mở `window.__DTDL_SHELL__` (`platform: 'desktop'`, `shellVersion: 1`, `toggleFullscreen`, `isFullscreen`, `openExternalSafe`), nạp `liveGameUrl` kèm fallback local / [`desktop/offline.html`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/desktop/offline.html), và đồng bộ [`.github/workflows/build-exe.yml`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/.github/workflows/build-exe.yml).

### Pha 3 — Hệ Thống Cập Nhật Nóng OTA 2 Tầng & UI Scale (`65b6578`)
- Chuẩn hóa [`version.json`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/version.json) (`version`, `shellCache: "dtdl-shell-v9"`, `runtimeCache: "dtdl-runtime-v7"`, `minShellVersion: 1`, `changelog`, `updatedAt`, `downloadUrls`).
- Nâng cấp [`sw.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/sw.js) lên `dtdl-shell-v9` (giữ nguyên `dtdl-runtime-v7`), bổ sung lệnh `CLEAR_SHELL_ONLY` (giữ cache 911 ảnh tiết kiệm 4G) & `CLEAR_ALL_CACHES`, luôn `no-store` cho `version.json` và `config/live-release.json`.
- Tạo [`js/core/otaUpdater.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/otaUpdater.js) nối vào [`js/core/game.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js):
  - Tự động kiểm tra `version.json?t=<timestamp>` (`cache: 'no-store'`) lúc khởi động & định kỳ mỗi **10 phút** (bỏ qua êm khi offline).
  - **Tầng 1:** Xóa `dtdl-shell-*`, **giữ nguyên `dtdl-runtime-*`** khi `runtimeCache` không đổi, gửi `SKIP_WAITING` cho `sw.js`, hiện thông báo nền vàng kem WCAG AAA và reload 1 lần duy nhất (có khóa chống vòng lặp `sessionStorage` 60 giây).
  - **Tầng 2:** Khi `shellVersion < minShellVersion`, hiện hộp thoại nâng cấp vỏ kèm link tải trực tiếp APK/EXE.
- Nâng cấp [`js/systems/settingsUI.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/settingsUI.js) & [`css/ui-pages.css`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/css/ui-pages.css): hiển thị Phiên bản & Vỏ (`Web` / `APK v1` / `EXE v1`), nút **🔄 Kiểm tra cập nhật ngay**, thanh trượt **🔍 Tỷ lệ giao diện (UI Scale 85%–115%)** qua `--ui-scale` (không làm lệch tọa độ Canvas) và nút **🖥️ Toàn màn hình**.

### Pha 4 — Đóng Gói Production Cho Cloudflare Pages (`9ffbc0d`)
- Tạo [`_headers`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/_headers): `no-store` cho `/version.json`, `/sw.js`, `/config/live-release.json`; `immutable` 1 năm cho `/assets/sprites/*`; đầy đủ Security Headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` cho phép Supabase `https://` & `wss://`).
- Tạo [`scripts/build_prod.mjs`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/scripts/build_prod.mjs): quét bí mật (`0` leak), xuất bản gọn vào `dist/` (đã nằm trong `.gitignore`), hỗ trợ minify `esbuild` giữ nguyên đường dẫn ESM nếu có cài, và tự kiểm `node --check` trên toàn bộ `dist/js/`.

---

## 2. Kết Quả Kiểm Chứng — Tách Bạch Runtime-Verified & Static Inspection

### 2.1. `[Runtime-Verified]` — Đã Chạy Thực Tế & PASS 100%
1. **Cú pháp toàn dự án (`node --check`):** **`103 / 103`** file (`js/**/*.js`, `sw.js`, `scripts/**/*.mjs`, `desktop/*.js`, `tests/*.mjs`) → **`0` lỗi**.
2. **Đóng gói Production (`node scripts/build_prod.mjs`):**
   - Secret scan toàn repo: **`0` secret bị lộ**.
   - Xuất `dist/` hợp lệ: **`90`** file JS (`0` lỗi cú pháp) + **`911`** sprite ảnh + `version.json`, `sw.js`, `_headers`, `config/live-release.json`.
3. **Bộ kiểm thử mới [`tests/ota_shell_security.test.mjs`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/ota_shell_security.test.mjs) — PASS 100%:**
   - OTA Tầng 1: xóa `dtdl-shell-*`, **giữ nguyên** `dtdl-runtime-*` khi `runtimeCache` không đổi; xóa cả hai khi `runtimeCache` đổi; gửi `SKIP_WAITING`.
   - Khóa chống vòng lặp reload `sessionStorage` 60s + xử lý êm khi offline.
   - OTA Tầng 2: phát hiện `shellVersion < minShellVersion` cho cả Android APK và Windows EXE.
   - UI Scale 85%–115% (`clampUiScale`, `applyUiScale`, `getUiScale`).
   - 3 điểm bảo mật SQL trong `migration_002_smart_save_security.sql` + kiểm tra cấu hình khóa zoom Mobile/Desktop, preload sandbox, `_headers` và `0` secret leak.
4. **Hồi quy toàn bộ `10 / 10` bộ test trong `tests/*.mjs` — PASS 100%:**
   - `ota_shell_security.test.mjs` — PASS
   - `smart_save_security.test.mjs` — PASS
   - `cluster1..5.overnight.test.mjs` (5 bộ) — PASS
   - `map_sea_anim.overnight.test.mjs` — PASS
   - `realtime_stress.test.mjs` (`80` người chơi, `8,000` frames hợp lệ, `400` frames cheat bị chặn) — PASS
   - `browser_e2e_full.mjs` trên **Google Chrome thật qua CDP** — **`10 / 10` cụm PASS**:
     - `consoleErrors: []`, `pageErrors: []`, `httpErrors: []`, `failedRequests: []`.
     - PC `1280×720`: `12/12` popup (`954` text nodes) → `0` lỗi WCAG `< 4.5`, `0` ảnh gãy, `0` HUD đè.
     - Mobile ngang `844×390`: `9/9` popup (`781` text nodes) + kiểm chứng bấm thật trong **Cài Đặt**: kéo thanh trượt UI Scale (`110%` → `--ui-scale: 1.1` → trả về `100%`), bấm nút **🔄 Kiểm tra cập nhật ngay**, lưu & mở danh sách **3 mốc dự phòng** xác nhận 2 bước (`scale=true, slot=true, 2-step=true`) → `0` lỗi WCAG, `0` ảnh gãy.

### 2.2. `[Static Inspection]` — Các Phần Chưa Chạy Trực Tiếp Từ Máy Hiện Tại
1. **Áp dụng SQL Migration lên Supabase Live (`iogyrqqdibtstzsltgny`):**
   - **Lý do chưa chạy tự động:** Phiên làm việc hiện tại không có `supabase` MCP được kích hoạt, không cài `supabase` CLI / `psql`, và không có biến môi trường kết nối DB. File [`database/migration_002_smart_save_security.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_002_smart_save_security.sql) đã được kiểm tra tĩnh cân bằng 15 khối `$$` trong giao dịch `BEGIN ... COMMIT` và kiểm chứng 3 điểm bảo mật mới qua `tests/ota_shell_security.test.mjs`.
2. **Build nhị phân `.apk` (Android Gradle/Capacitor) & `.exe` (Electron Builder):**
   - Các tệp Java (`ShellHardeningHelper.java`), Electron (`desktop/main.js`, `desktop/preload.js`) và CI workflow (`.github/workflows/build-apk.yml`, `build-exe.yml`) đã được kiểm tra cú pháp JS/JSON và cấu hình khóa zoom/sandbox; chưa biên dịch thành file nhị phân `.apk`/`.exe` trên máy cục bộ (CI GitHub Actions sẽ tự build khi đẩy tag `v*` sau khi gộp `main`).

---

## 3. Đúng 2 Việc Ngắn Khi Nối Supabase & Cloudflare Pages
1. **Chạy SQL Migration 002 trên Supabase Dashboard:** Vào Supabase SQL Editor của project `iogyrqqdibtstzsltgny` → dán và chạy toàn bộ [`database/migration_002_smart_save_security.sql`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_002_smart_save_security.sql) (file idempotent, chạy lại an toàn) → chạy nhanh 5 câu kiểm chứng (RLS 100% bảng, cột/bảng mới, 7 RPC mới, `anon`/`authenticated` mất quyền ghi & đọc trực tiếp bảng nhạy cảm, và `rpc_save_game`/`rpc_market_buy_listing` đã thu hồi `EXECUTE`).
2. **Trỏ domain Cloudflare Pages (1 dòng duy nhất):** Sau khi tạo dự án Cloudflare Pages (build command: `node scripts/build_prod.mjs`, output directory: `dist`), đổi đúng 1 dòng `liveGameUrl` (và thêm domain vào `allowedOrigins`) trong [`config/live-release.json`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/config/live-release.json) — cả Web, APK và EXE sẽ đồng bộ ngay lập tức.

---

## 4. Danh Sách Commit Checkpoint Trên Nhánh `feat/pkg2-ota-shell`
1. `2d39a29` — `fix(security): close legacy RPC backdoors, server-verify 3-slot backups & revoke direct anon SELECT on private tables` (Pha 1)
2. `ade81b8` — `feat(shell): add live-release config and harden Android WebView & Electron desktop shells` (Pha 2)
3. `65b6578` — `feat(ota): add 2-tier OTA hot-updater, 2-layer SW cache, UI Scale slider (85-115%) & fullscreen toggle` (Pha 3)
4. `9ffbc0d` — `chore(prod): add Cloudflare Pages _headers and build_prod.mjs secret-scan & packaging script` (Pha 4)
5. *(Commit Pha 5 ngay sau báo cáo này)* — `test(pkg2): add ota_shell_security suite, verify 10/10 Chrome E2E & add Package 2 report` (Pha 5)
