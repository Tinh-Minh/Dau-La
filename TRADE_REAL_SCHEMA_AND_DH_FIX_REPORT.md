# Báo Cáo Pháp Y DB Thực Tế: Sửa Lỗi Giao Dịch 1-1 Đa Slot & `ĐH NaN` (`v2.13.2`)

- **Phiên bản phát hành:** `2.13.2` (`SHELL_CACHE = 'dtdl-shell-v47'`, `RUNTIME_CACHE = 'dtdl-runtime-v21'`)
- **Nhánh làm việc:** `feat/fix-trade-real-db-mismatch-and-dh-nan` → gộp sạch vào `main` (giữ nguyên 100% nhánh `feat/unique-46-class-gender-characters-and-full-sync`)
- **Supabase Migration Live:** [migration_018_multislot_save_and_trade_sync_fix.sql](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/database/migration_018_multislot_save_and_trade_sync_fix.sql) — áp dụng trực tiếp `Success` trên project `iogyrqqdibtstzsltgny`, **`0` từ khóa `DROP`/`DELETE`/`TRUNCATE`**, giữ nguyên RLS 100%.

---

## 1. Kết Quả Soi Pháp Y Trực Tiếp Trên DB Live (`iogyrqqdibtstzsltgny`) — `[Đã xác minh]`

Truy vấn trực tiếp các bảng `public.game_saves`, `public.trade_sessions`, `public.cheat_flags` và định nghĩa hàm trong `pg_proc` đã bắt tận tay **5 nguyên nhân gốc đan xen** (không đoán mò):

### A. Nguyên nhân thực tế của lỗi Giao Dịch 1-1 `⚠️ Vật phẩm [Tru Tiên Hỗn Nguyên Kiếm] không còn tồn tại trong Bối Bao!`

1. **Nguyên nhân số 1 (Chính): `smart_save_player` chặn lưu toàn bộ `Thiên Kiếm Đế` suốt >5 giờ do so chéo giữa 2 Slot nhân vật!**
   - Tài khoản `usr_a59771a965374adc` có **2 nhân vật** trong `game_saves.save_payload->'slots'`:
     - **Slot 0:** `Thiên Kiếm Đế` (Lv.92 · `24.938.172 LT` · `59` món trong `slots[0].P.bag` — cây **`Tru Tiên Hỗn Nguyên Kiếm +12`** nằm chính xác tại `slots[0].P.bag[0]` với `id: "it_my1fn6ch_djxk"`, `enh: 12`, **chưa có trường `uid`**).
     - **Slot 1:** `Tân Thủ Giàu` (Lv.12 · `498.406 LT` · `15` món trong `slots[1].P.bag` — **không có** cây kiếm này).
   - Do trước đó tài khoản lưu ở Slot 1 (`save_payload->>'activeSlot' = "1"`, root `P` chứa `Tân Thủ Giàu` có `old_gold = 498.406`), khi người chơi chuyển sang chơi Slot 0 (`Thiên Kiếm Đế`), `smart_save_player` cũ lại đem `new_gold = 24.938.172` (Slot 0) trừ cho `old_gold = 498.406` (Slot 1!) → sinh độ lệch giả `+24.439.766 LT`.
   - **Bằng chứng trong `public.cheat_flags`:** Cả **15/15** lần lưu gần nhất — bao gồm `trade_lock_sync` (`12:21:28`) và `trade_confirm_sync` (`12:21:34`) — đều bị từ chối với `SANITY_REJECTED (GOLD_SPIKE)`, khiến `game_saves.save_payload->>'activeSlot'` đóng băng ở `"1"` (`Tân Thủ Giàu`) suốt từ `07:23:04`!
2. **Nguyên nhân số 2: `rpc_trade_confirm` (Migration 017) bị ngược thứ tự ưu tiên Slot!**
   - Dù Client đã gửi `activeCharSlot: 0` và `trade_sessions` (`e5d85c46-23f2-47ce-9d66-eade1f9bf110`) ghi nhận `slot_b = 0`, dòng 480 của Migration 017 lại viết:
     `COALESCE(NULLIF(v_pay_b->>'activeSlot','')::integer, ..., v_s.slot_b, 0)`
   - Vì `v_pay_b->>'activeSlot'` đang kẹt ở `"1"` (khác `NULL`), `COALESCE` **bỏ qua `v_s.slot_b = 0`** và đi tìm `Tru Tiên Hỗn Nguyên Kiếm` trong túi 15 món của **`Tân Thủ Giàu` (Slot 1)** → chắc chắn báo `ITEM_NOT_FOUND`!
3. **Nguyên nhân số 3: `rpc_trade_confirm` cứng mức đầy túi `48` ô trong khi `MAX_BAG = 125`!**
   - Trên DB thật, `Thiên Kiếm Đế` đã có **`59` món** (hiện `60` món) và `Minh` (`usr_4389c02c71fcf31b`) có **`55` món** — cả hai đều vượt `48` ô nên kể cả sửa đúng slot vẫn sẽ bị chặn `BAG_FULL` nếu không nâng lên chuẩn `125` (`MAX_BAG`).
4. **Nguyên nhân số 4: `directTradeUI.js` nuốt lỗi `flushSaveNow()` & thiếu hủy auto-save sau giao dịch:**
   - Khi `flushSaveNow()` nhận `SANITY_REJECTED` hoặc `RATE_LIMITED`, Client không dừng mà vẫn gọi tiếp `rpc_trade_confirm`; đồng thời sau khi hoàn tất giao dịch chưa gọi hủy bộ đếm auto-save đang xếp hàng và chưa cập nhật đồng bộ `G.accountSlots[activeSlot].P`.

### B. Nguyên nhân thực tế của lỗi `ĐH NaN` trên HUD của `Thiên Kiếm Đế`

- Soi trực tiếp `save_payload->'slots'->0->'P'->'rings'` của `Thiên Kiếm Đế`: cả **7 Hồn Hoàn** lưu trường **`"years": 100000`** và **`"tier": 4`** (không có trường `"age"`).
- Hàm `ringPowerMult(ring)` trong [constants.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/config/constants.js) trước đây tính `Math.log10(Math.max(10, ring.age))` → `Math.max(10, undefined) = NaN` → `ringPowerMult = NaN` → `computeDaoHanh(P) = NaN` → HUD hiện **`ĐH NaN`**.
- Thêm vào đó, [profileUI.js](file:///g:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/profileUI.js) gọi trực tiếp `r.age.toLocaleString('vi-VN')` và `TIER_NAMES[4]` chưa clamp chỉ số mảng.

---

## 2. Các Hạng Mục Đã Khắc Phục Triệt Để

1. **Diệt tận gốc `ĐH NaN` & Vệ sinh dữ liệu Cloud (`js/config/constants.js`, `js/entities/player.js`, `js/config/items.js`, `js/core/saveSystem.js`, `js/systems/profileUI.js`, `js/systems/cultivation.js`, `js/services/realtimeMultiplayer.js`):**
   - Xuất chuẩn `safeNum(v, fallback = 0)`; sửa `ringPowerMult`/`ringCdFactor` đọc `ring.age ?? ring.years` và bọc `safeNum` toàn bộ công thức `computeDaoHanh(P)` & `itemPowerScore(it)` (luôn ra số nguyên dương hợp lệ).
   - Bổ sung `sanitizeSavePayload(value)` đệ quy khử sạch mọi `NaN`/`Infinity`/`-Infinity` → `0` ngay trong `buildSavePayload(G)` trước khi gửi lên Supabase.
   - Chuẩn hóa Hồn Hoàn (`age = years`, `tier` clamp an toàn) khi `migrateLoadedData` và hiển thị an toàn trong Hồ Sơ / Đột Phá / Multiplayer.
2. **Sửa tận gốc `smart_save_player` & Bộ RPC Giao Dịch Đa Slot (`database/migration_018_multislot_save_and_trade_sync_fix.sql`):**
   - `smart_save_player` giờ giải `v_old_p` từ **đúng slot `v_new_slot`** (`slots[v_new_slot].P`), chấm dứt hoàn toàn lỗi chặn lưu `GOLD_SPIKE` / `LEVEL_JUMP` khi đổi nhân vật giữa các slot (trong khi vẫn giữ chặt anti-cheat bên trong từng slot và trên slot trống mới tạo!).
   - Bổ sung `slot_a_explicit`, `slot_b_explicit`, bộ RPC nhận `p_slot_index` tường minh (`rpc_trade_create_session_v2`, `rpc_trade_update_offer_v2`, `rpc_trade_lock_v2`, `rpc_trade_confirm_v2`) và điều hướng các RPC cũ về cùng 1 lõi `app_private.exec_trade_confirm_core`.
   - Đảo đúng thứ tự ưu tiên slot (**slot tường minh đang giao dịch > `activeCharSlot` > `activeSlot`**), nâng giới hạn sức chứa túi từ `48` → **`125`** (`MAX_BAG`), hỗ trợ khớp `uid` chính xác trước rồi khớp dự phòng an toàn theo `(id/itemId + tên gốc bỏ +enh + enhance)` cho đồ cũ thiếu `uid`, và chỉ ghi đè đúng `slots[slot].P` (không làm hỏng slot khác).
3. **Đồng bộ Client Trade & Bảo vệ đường lưu (`js/systems/directTradeUI.js`, `js/services/supabaseCloud.js`, `js/core/smartSaveManager.js`, `js/core/saveSystem.js`, `js/core/game.js`):**
   - Bổ sung `ensureDeterministicBagUids(bag)` gán `uid` cố định theo công thức quyết định (`eq_<id>`) cho trang bị chưa có `uid`, đồng thời giữ nguyên đồ xếp chồng không gắn `uid` giả.
   - `flushSaveNow({ force: true })` bắt buộc trả về `{ ok, code, error }` rõ ràng (cấm nuốt lỗi im lặng); chỉ gọi `rpc_trade_update_offer_v2` / `rpc_trade_lock_v2` / `rpc_trade_confirm_v2` khi đã đồng bộ thành công.
   - Khi chuyển slot trong `game.js` (`continueSavedGame`), tự lưu `slot_switch`; sau khi giao dịch thành công, đồng bộ ngay `G.accountSlots[activeSlot].P` và gọi `cancelPendingAutoSavesAfterServerCommit(newRev)` để không bao giờ bị auto-save cũ ghi đè ngược!

---

## 3. Bằng Chứng Kiểm Chứng Thực Tế `[Đã xác minh]`

1. **Xác minh tức thì trên dữ liệu thật của `Thiên Kiếm Đế` (`usr_a59771a965374adc` — chỉ đọc, không sửa DB người chơi):**
   - Ngay sau khi áp dụng Migration 018 lên Supabase Live, phiên chơi thật của `Thiên Kiếm Đế` tự thoát kẹt lưu (vàng tự cập nhật `24.938.172 → 24.938.259`, túi `59 → 60`).
   - Kiểm tra read-only `app_private.extract_trade_items_from_bag` trên chính `slots[0].P.bag` của `Thiên Kiếm Đế`: cả offer không `uid` lẫn offer có `uid` quyết định `eq_it_my1fn6ch_djxk` đều trả **`ok = true`**!
   - Tính `computeDaoHanh` trên bản sao cấu trúc thật Lv.92 của `Thiên Kiếm Đế` (7 Hồn Hoàn `years: 100000`): ra **`79.572`** (hết sạch `ĐH NaN`!).
2. **Kiểm tra cú pháp:** `node --check` trên toàn bộ **127** file `js/**/*.js`, `sw.js`, `scripts/*.mjs` → **`0` lỗi**.
3. **Bộ test hồi quy & Live Supabase (`tests/trade_real_schema_and_dh_nan.test.mjs` + toàn bộ `tests/*.mjs`):**
   - `tests/trade_real_schema_and_dh_nan.test.mjs`: **3/3 PASS** (ĐH NaN Lv.92 = `79.572`, deterministic `uid`, giao dịch sống trên Supabase Live từ **Slot 2** với túi `59` & `55` ô, `Tru Tiên Hỗn Nguyên Kiếm +12`, `Linh Thảo Trăm Năm ×1016 → 1000 + 16`, fallback đồ cũ thiếu `uid` + `activeSlot` cũ, Slot 0 giữ nguyên 100%).
   - Toàn bộ **44/44** bộ unit test trong `tests/*.mjs`: **PASS 100% (`0` FAIL)**.
4. **Kiểm chứng E2E trên Google Chrome thật — 2 Contexts (`tests/browser_trade_real_schema_and_dh_nan.test.mjs`):**
   - **Tab A (PC `1280×720`, Slot 2 `Kiếm Đế QA`):** 7 Hồn Hoàn `years: 100000` → HUD `ĐH = 27.007` (0 `NaN`), đặt `Tru Tiên Hỗn Nguyên Kiếm +12` + `Linh Thảo Trăm Năm ×16` + `20.000 LT`.
   - **Tab B (Mobile `800×360`, Slot 1 `Minh QA`):** đặt `2.000 LT` → Khóa 2 bên → Xác Nhận Trao Đổi trên Supabase Live → `0` toast lỗi → chờ `5 giây` (0 auto-save rollback) → **F5 (`Page.reload`) cả 2 tab** → tải lại từ DB Live xác nhận:
     - `Tab A`: `162.000 LT`, `58` món (đã trừ kiếm `+12`, Linh Thảo còn `1000`), `ĐH = 27.007`.
     - `Tab B`: `30.000 LT`, `57/125` món (**`Tru Tiên Hỗn Nguyên Kiếm +12` & `Linh Thảo ×16` hiện rõ trong Bối Bao sau F5** — đã đối chiếu trực quan 4 ảnh chụp màn hình).
   - Console / Page / HTTP errors trên cả 2 tab Chrome: **`0` `console.error`, `0` `pageerror`, `0` lỗi `403/404/500`**.
