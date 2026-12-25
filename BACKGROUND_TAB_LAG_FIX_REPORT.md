# Báo Cáo Sửa Lỗi v2.9.1 — Triệt Tiêu Dồn Hoạt Ảnh & Giật Lag Khi Quay Lại Tab Treo Nền

- **Phiên bản:** `2.9.1` (`dtdl-shell-v37` / `dtdl-runtime-v19`)
- **Ngày hoàn tất:** 25/12/2026
- **Môi trường kiểm chứng:** Node.js unit suite (`33/33` PASS), Stress Test 120 giây ẩn (`tests/background_tab_no_backlog.test.mjs`), Real 2-Tab Google Chrome CDP (`tests/browser_background_tab_2tab.test.mjs`, Tab 1 ẩn thật 15 giây liên tục)

---

## 1. Danh Sách Nguồn Gây Dồn Hoạt Ảnh Đã Truy Vết & Chặn Triệt Để

| Nguồn gây tồn đọng khi Tab A treo nền | Hiện tượng cũ | Giải pháp tận gốc (`v2.9.1`) |
|---|---|---|
| **WebSocket Realtime (`skill_vfx_broadcast`, `emote`, `emote_wave`, `hit_spark`, `ripple`)** | WebSocket vẫn chạy khi `rAF` bị trình duyệt đóng băng → mỗi chiêu của Nick B đẩy 3–15 object vào `G.FX` mà `updateFX` không chạy, tích tụ hàng nghìn VFX rồi xả cùng 1 frame | Chặn ngay tại `realtimeMultiplayer.js` (`if (isTabHidden()) return;`) + bọc `installGuardedVfxArray(G.FX)` tự động drop toàn bộ VFX thuần thị giác khi `document.hidden === true` |
| **35+ điểm gọi `G.FX.push(...)` & `G.B.push(...)` (`game.js`, `combat.js`, `sectLivingAI.js`...)** | Không có giới hạn trần mảng & bị mất wrapper khi `spawnInitialWorld` gán lại `G.FX = []` | Bọc màng bảo vệ `installGuardedVfxArray` / `installGuardedProjectileArray` + giữ nguyên mảng (`length = 0`) + `ensureGuardedGameArrays(G)` + áp dụng Trần Cứng Ring-Buffer (`particles <= 250`, `floatingTexts <= 60`, `skillVfx <= 40`, `projectiles <= 80`) |
| **Vòng lặp chính `loop(ts)` (`js/core/game.js`)** | Không phát hiện khoảng đóng băng `rawDt > 0.5s`, không gọi dọn hồi phục khi tỉnh dậy | Tách `stepMainLoopTiming(ts, loopTimingState)` trong `js/core/tabLifecycleManager.js`: khóa cứng `dt <= 0.05s`, bỏ qua chạy bù khi `rawDt > 0.5s` và gọi `onTabResumeCleanSync(G)` trước khi vẽ frame mới |
| **Nội suy vị trí `remotePlayers` & `companions` (`realtimeMultiplayer.js`)** | Gói `pos` khi ẩn tab chỉ cập nhật `tx, ty` còn `x, y` đứng yên ở quá khứ → lúc quay lại tab, Nick B trượt dài đuổi theo hàng chục giây | **Latest-State Overwrite** khi tab ẩn (`existing.x = moveCheck.x; existing.y = moveCheck.y;`) + **Snap tức thì** trong `onTabResumeCleanSync()` (kèm snap `companions`, `G.cam`, xóa phím kẹt) |
| **Bụi chân, gợn nước nông, thời tiết, bóng thoại 300 NPC Sơn Môn & hào quang** | Có thể tồn đọng hạt / bóng thoại / chớp sét cũ khi quay lại tab | Chặn `isTabHidden()` + hàm dọn tức thì (`clearLocomotionParticles`, `clearBiomeWeatherTransient`, `clearAllSectSpeechBubbles`), đặt trần `waterRipples <= 40`, `speechBubbles <= 20`, `auraSparks <= 50` và đồng bộ pha tuần hoàn bằng modulo giờ thực (`syncedCyclePhase`) |
| **Lời mời cũ quá hạn (`duel_invite`, `party_invite`, `trade_invite`, `friend_request`)** | Lời mời hết hạn lúc ẩn tab có thể bật lên trễ khi quay lại | Lọc `expiresAt` (`15s` cho Tỉ Thí/Tổ Đội/Giao Dịch, `60s` cho Kết Bạn) & tự dọn cờ chờ quá hạn khi resume |

**Cam kết bảo toàn luồng sống còn (100% không bị ảnh hưởng):** Web Worker Heartbeat (`bgWorker`), khóa 1 thiết bị (`SESSION_REPLACED`), tự lưu ngầm (`smartSaveManager` Beat 1/2/3), Chat Thế Giới / Nhắn Mật (`world_chat_messages`, `private_messages`), đồng bộ Sơn Môn / Bí Cảnh và sát thương HP thật (`pk_hit`) tiếp tục hoạt động 100% bình thường kể cả khi tab đang treo nền.

---

## 2. Số Đo Kiểm Chứng Thực Tế

1. **Stress Test 120 giây ẩn (`tests/background_tab_no_backlog.test.mjs`):**
   - Bơm liên tục **500 `skill_vfx_broadcast` + 500 `floatingTexts` + 500 `particles` + 300 `pos` + 100 `emote_wave` + 80 `waterRipples`** khi `document.hidden = true`.
   - Khi bật lại tab (`rawDt = 120s`): `G.FX.length === 0`, `particles === 0`, `floatingTexts === 0`, `skillVfx === 0`, `dt <= 0.05s` (`0` catch-up), sai số tọa độ Nick B **`0.00px`**, thời gian xử lý hồi phục **`0.38ms`** (`< 16ms`).
   - Kiểm chứng Hard Caps khi đang mở tab: `particles = 250/250`, `texts = 60/60`, `skillVfx = 40/40`, `projectiles = 80/80`, `ripples = 40/40`.
2. **Real 2-Tab Google Chrome CDP (`tests/browser_background_tab_2tab.test.mjs` — Local `8080`):**
   - Tab 1 (Nick A) chuyển sang trạng thái ẩn thật (`document.hidden === true`, `visibilityState === 'hidden'`) trong **15 giây liên tục** trong khi Tab 2 (Nick B) chạy xung quanh và bắn 300+ VFX/sát thương/tọa độ.
   - Khi chuyển focus quay lại Tab 1:
     - **`maxFxSeen = 0`**, **`fxNow = 0`** (`0` cơn mưa hiệu ứng/chữ sát thương cũ xả ra).
     - **Frame đầu tiên sau khi quay lại:** **`4.3ms`** (không giật lag).
     - **Hiệu năng 2 giây đầu sau khi quay lại:** trung bình **`21.5ms/frame` (~`46.5 FPS` trên headless GPU-disabled)**, **`93 frames`** mượt liên tục.
     - **Sai số vị trí Nick B lúc quay lại:** **`0.00px`** (đứng đúng tọa độ mới nhất ngay lập tức).
     - **`0` `console.error`, `0` `pageerror`, `0` HTTP `404`**.
3. **Hồi quy toàn bộ dự án:** `node --check` 100% JS/MJS (`0` lỗi), **`33/33`** bộ Unit Test PASS.
