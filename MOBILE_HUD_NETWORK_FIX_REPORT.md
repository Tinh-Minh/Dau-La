# Báo Cáo Vá Lỗi v2.3.1 — Thanh Tầng Bí Cảnh Mobile (0px Chồng Lấn) & Chống Báo Mất Mạng Giả Trên Di Động

Ngày phát hành: **25/12/2026**  
Phiên bản: **`v2.3.1`** · Cache PWA: **`dtdl-shell-v29`** / **`dtdl-runtime-v13`**

---

## 1. Truy Vết Nguyên Nhân Gốc Đã Xác Minh `[Đã xác minh]`

### Lỗi 1: Thanh thông tin tầng Bí Cảnh trên Mobile bị che khuất / cắt cụt chữ `Tầng`
- **Vị trí lỗi cũ:** [`js/systems/dungeonEngine.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/dungeonEngine.js) (`renderDungeon100Overlay`) và [`js/render/renderer.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/renderer.js) (dòng `2283` vs `2327`).
- **Nguyên nhân thật:**
  1. Thanh Bí Cảnh vẽ trên Canvas với tọa độ cứng `bx = 290` và chiều rộng tối thiểu `230px`, trong khi trên điện thoại có tai thỏ (`safe-area-inset-left`) hoặc màn hình hẹp `667×375`, khung HUD Nhân Vật góc trên-trái có thể vươn quá `290px` (hoặc cụm `< ⚙️` + Minimap bên phải bắt đầu từ `508px < 290 + 230 = 520px`).
  2. `renderer.js` gọi `drawHUD()` **sau** `renderDungeon100Overlay()`, nên Khung Nhân Vật vẽ đè thẳng lên mép trái thanh Bí Cảnh, cắt cụt chữ `Tầng`.
- **Giải pháp triệt để:** Chuyển sang khung DOM `#dungeonHudBar` (`game.html`, `css/style.css`) đồng bộ trực tiếp với `getMobileHudSafeZone(VW, VH, G)` (`js/render/hud.js`) cập nhật `--mob-hud-left-w` / `--mob-hud-right-w` theo kích thước màn hình, `safe-area`, `uiScale` và tọa độ thực tế của `#topTools` + Minimap; tinh gọn 2 dòng chuẩn Mobile (`T1/20 · Tên Bí Cảnh (ellipsis) (B5) · ❤️3/3 · 00:02` / `Quái · Boss`) và giữ nguyên giao diện đầy đủ trên Desktop PC.

### Lỗi 2: Báo "Mất kết nối tới máy chủ" giả sau vài phút chơi dù Wi-Fi / 4G ổn định
- **Vị trí lỗi cũ:** [`js/core/smartSaveManager.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/smartSaveManager.js), [`js/services/supabaseCloud.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js), [`js/services/realtimeMultiplayer.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/realtimeMultiplayer.js), [`js/core/game.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/game.js), [`sw.js`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/sw.js).
- **6 nguyên nhân thật cộng hưởng gây báo mất mạng giả:**
  1. **Timeout quá ngắn cho di động:** `checkSession` đặt `timeoutMs: 5000` (5 giây) và `sbFetch` đặt `6500ms`; chỉ cần 4G/Wi-Fi di động đổi cell hoặc TLS reconnect chậm > 5s là bị `AbortController` cắt đứt oan.
  2. **Hai vòng heartbeat 5 giây song song:** Cả `game.js` (`setInterval` 5s) lẫn Web Worker `realtimeMultiplayer.js` (`SESSION_WORKER_VERIFY_MS = 5000`) đều gọi `rpc_verify_active_session`, lại cộng thêm `visibilitychange` + `focus` nổ đôi khi sáng màn hình.
  3. **Ngưỡng khóa quá nhạy (`consecutiveErrors >= 2`):** Chỉ 2 lần timeout/503 thoáng qua trong 10 giây lập tức đóng băng toàn màn hình mà không có cơ chế tự thử lại giãn nhịp.
  4. **Đóng băng tức thì ở 0ms khi gặp sự kiện `offline` thoáng qua:** `game.js` gắn `window.addEventListener('offline', () => triggerOfflineDisconnectFreeze(...))` khiến mỗi cú chuyển sóng 4G/Wi-Fi 1–2 giây trên Android WebView lập tức bật bảng mất mạng.
  5. **RPC khác thành công không xóa bộ đếm lỗi:** `smart_save_player`, chat, bí cảnh, chợ vừa chạy thành công vẫn không reset `consecutiveErrors` và không miễn nhịp heartbeat thừa.
  6. **Gộp nhầm HTTP `401` / lỗi tạm thời:** `UNAUTHORIZED` / `401` bị gộp chung với `SESSION_REPLACED` hoặc lỗi mạng, trong khi `sw.js` chưa có điều kiện bypass tường minh cho `*.supabase.co`.
- **Giải pháp triệt để:**
  - Tăng timeout di động lên **`14s`** (`sbFetch`) và **`12s`** (`rpc_verify_active_session`); giãn nhịp heartbeat đơn luồng lên **`9s`** (khóa `_verifyInFlight` chống chồng request, bỏ qua 1 nhịp nếu bất kỳ RPC nào vừa thành công `< 8s` qua `recordSuccessfulCloudRpc()`).
  - Tách bạch tuyệt đối **4 trạng thái**:
    1. **`SESSION_REPLACED`:** Giữ nguyên đá tức thì `< 1s` qua Layer 1 Realtime `session_lock:<user_id>`.
    2. **Lỗi tạm thời (`429/502/503/504`, timeout, 1–2 lần fail, `offline` `< 6s`):** Tự thử lại ngầm 3 bước **`2s → 4s → 6s`**; từ lần fail #2 chỉ hiện nhãn nhỏ không chặn `#netStabilizePill` (`🟡 Đang ổn định kết nối...`), tự tắt và xóa sạch bộ đếm ngay khi 1 gói thành công.
    3. **HTTP `401` / Hết hạn token:** Thử làm mới hoặc hiển thị đúng hộp thoại **🔑 Phiên Đăng Nhập Đã Hết Hạn** (không báo sai mất mạng).
    4. **Mất mạng thực sự (`>= 3` lần thử lại thất bại kéo dài `>= 15s` hoặc `offline >= 6s` kèm probe thất bại):** Kích hoạt khóa màn hình chuẩn NRO và **tự động mở khóa cho chơi tiếp êm ái** ngay khi mạng có lại + server xác nhận `ACTIVE`.
  - Ép **`sw.js`** bỏ qua hoàn toàn mọi request tới `*.supabase.co` và `*.supabase.in`.

---

## 2. Số Liệu Đo Tọa Độ Thực Tế Trên Google Chrome (CDP) `[Đã xác minh]`

Kịch bản: Vào Bí Cảnh Bậc 5 tên dài **`Hồng Mông Băng Cung` (`20` tầng, `100` quái)** trên Google Chrome thật (`tests/browser_mobile_dungeon_bar_and_network.test.mjs`):

| Khung hình | `playerHudRect.right` | `#dungeonHudBar` (`[left..right]`, `W×H`) | `rightClusterRect.left` | Khe Trái (`>= 4px`) | Khe Phải (`>= 4px`) | Tương phản WCAG | Tràn / Đè |
|---|---:|---|---:|---:|---:|---:|---:|
| **`667×375` (Mobile)** | `260px` | `[266..502]` (`236×46px`) | `508px` | **`+6px`** | **`+6px`** | `7.18` / `15.56` | **`0px`** |
| **`800×360` (Mobile)** | `286px` | `[292..638]` (`346×46px`) | `644px` | **`+6px`** | **`+6px`** | `7.18` / `15.56` | **`0px`** |
| **`844×390` (Mobile)** | `286px` | `[306..662]` (`356×46px`) | `682px` | **`+20px`** | **`+20px`** | `7.18` / `15.56` | **`0px`** |
| **`1280×720` (Desktop PC)** | `346px` | `[395..885]` (`490×59px`) | `1084px` | **`+49px`** | **`+199px`** | `7.18` / `15.56` | **`0px`** |

---

## 3. Kết Quả Kiểm Chứng Tự Động & Hồi Quy `[Đã xác minh]`

- **Kiểm tra cú pháp:** `151/151` file `.js`/`.mjs` (`js/`, `scripts/`, `tests/`, `sw.js`) — **`0` lỗi**.
- **Bộ test chuyên biệt [`tests/mobile_hud_and_network_resilience.test.mjs`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/mobile_hud_and_network_resilience.test.mjs):** **PASS 100%** (2 fail liên tiếp `0` freeze, blip `offline` ngắn `0` freeze, mất mạng thật kéo dài có khóa & tự mở khóa êm, `SESSION_REPLACED` đá tức thì, `401` tách riêng, Single-Flight + recent-RPC skip + `sw.js` bypass `*.supabase.co`).
- **Hồi quy toàn dự án:** **`25/25`** bộ Node unit test PASS (`0` lỗi, gồm `nro_online_autosave.test.mjs` & `strict_single_device_kick.test.mjs` trên Supabase Live).
- **Chrome thật (CDP):** [`tests/browser_mobile_dungeon_bar_and_network.test.mjs`](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/tests/browser_mobile_dungeon_bar_and_network.test.mjs) PASS 100% trên **cả Local `8080` lẫn Live Cloudflare Pages** (`0` mất kết nối giả, `0` lỗi `429/401/403/500`, `0` console/page/HTTP errors).

