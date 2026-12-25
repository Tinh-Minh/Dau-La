# Báo Cáo Kiểm Định v2.9.0 — Che Thông Tin `******` & Nối Thật 100% 7 Chức Năng Popup Tương Tác Người Chơi

- **Phiên bản:** `2.9.0` (`dtdl-shell-v36` / `dtdl-runtime-v19`)
- **Ngày hoàn tất:** 25/12/2026
- **Supabase Project:** `iogyrqqdibtstzsltgny` (Live SQL đã chạy & xác minh trực tiếp)
- **Môi trường kiểm chứng:** Node.js unit suite (`32/32` PASS), Real Chrome CDP 2-Context độc lập (`Tab A` ↔ `Tab B`, PC `1280×720` & Mobile `800×360`), `tests/mobile_popups_audit.test.mjs` (`48/48` PASS)

---

## 1. Nguyên Nhân Gốc Đã Xác Minh & Sửa Triệt Để

1. **Nguyên nhân gốc 100% nút trong `Tương tác: <Tên>` từng bị "chết":**
   - `js/core/uiManager.js` (`openPage`) chỉ gọi hook `cfg.onMount(pageEl)`, trong khi bản cũ `js/systems/playerInteractionUI.js` truyền `onBind(body)` nên không có bất kỳ click listener nào được gắn vào 7 nút.
   - Đã sửa triệt để sang `onMount`, tách hệ Giao Dịch 1-1 ra `js/systems/directTradeUI.js` (giữ nguyên `js/systems/tradeUI.js` cho Chợ & Sạp), nối đầy đủ sự kiện Realtime & Supabase RPC.
2. **Nguyên nhân gốc lỗi lộ thông tin khi bật Ẩn:**
   - Popup cũ đọc thẳng `rp.lv`, `rp.realm`, `rp.daoHanh`, `rp.hp / rp.mhp` mà bỏ qua `rp.visibilityPrefs`.
   - Đã áp dụng hàm chuẩn duy nhất `maskRemotePlayerInfo(rp)` trong `js/systems/playerInteractionSystem.js`: tự động che thành `Lv.******`, `******`, `ĐH: ******`, `HP: ****** / ******` (thanh HP trung tính xám) và môn phái `******` (khi bật ẩn toàn bộ), đồng thời tự làm mới popup đang mở ngay khi đối phương bật/tắt công tắc Cài Đặt.
3. **Nguyên nhân gốc Nhắn Mật thất bại trên DB Live:**
   - Bảng `public.private_messages` (Migration 009) chưa được áp dụng lên Supabase Live và cờ `_privateMessagesSchemaReady` mặc định `false`.
   - Đã chạy trực tiếp cả Migration 009 (`public.private_messages` + 4 RPC `rpc_private_chat_*`) và Migration 013 (`database/migration_013_friends_and_atomic_trade.sql`: `public.friendships`, `public.trade_sessions`, `public.trade_logs` + 10 RPC `rpc_friend_*`, `rpc_trade_*`) lên Supabase Live (`iogyrqqdibtstzsltgny`) và xác nhận `tables_without_rls = 0`, 14/14 hàm `SECURITY DEFINER`.

---

## 2. Bảng Kết Quả Kiểm Định 7 Chức Năng & Che `******` (2 Chrome Contexts Độc Lập)

| Hạng mục | Kiểm chứng thực tế | Trạng thái |
|---|---|---|
| **Che Thông Tin `******`** (`maskRemotePlayerInfo`) | Tab A bật Ẩn toàn bộ (`Lv.80`, `Độ Kiếp Kỳ tầng 8`, `ĐH: 40.952`, `HP: 6740/6822`) → Tab B mở popup thấy `Lv.****** · ****** · ******`, `ĐH: ******`, `HP: ****** / ******` (0 rò rỉ chữ số thực); A tắt Ẩn → B cập nhật hiện số ngay | **PASS** |
| **Thu Gọn Khung Popup** (`ui-page-compact`) | PC `1280×720`: `428×418` vừa khít; Mobile `800×360`: `418×313`, `0` scroll, `0` khoảng trống thừa, ẩn footer ESC; Trade Mobile giữ đủ 3 nút `Khóa` / `Xác Nhận` / `Hủy` | **PASS** |
| **1. `⚔️ Mời Tỉ Thí (1v1)`** | Lời mời đếm ngược 15s → đồng ý → đếm ngược 3–2–1 → vòng ranh giới sàn đấu → đánh mất máu thật → dừng an toàn ở `1 HP`, không phạt PK Đỏ | **PASS** |
| **2. `💀 Bật PK Đỏ` ↔ `🕊️ Tắt PK Đỏ`** | Chặn trong Vùng An Toàn, hồi chiêu 10s chống bật/tắt liên tục, đồng bộ `pkMode` tức thì, miễn sát thương đồng đội | **PASS** |
| **3. `👥 Mời Tổ Đội`** | Lời mời 15s, tối đa 5 người, hiện Party HUD mini `#partyHudBox`, rời/đuổi/chuyển đội trưởng, chặn 100% friendly-fire kể cả khi bật PK Đỏ, chia EXP khi hạ quái | **PASS** |
| **4. `⚖️ Giao Dịch` (1-1 Nguyên Tử)** | Lời mời 15s → Cửa sổ 2 cột (`js/systems/directTradeUI.js`) → 2 chữ ký Khóa & Xác Nhận chống tráo đồ (đổi đồ/tiền tự mở khóa cả 2 bên) → trao đổi nguyên tử `ORDER BY user_id ASC FOR UPDATE`, `0` dupe, bảo toàn 100% vàng & vật phẩm | **PASS** |
| **5. `🤝 Kết Bạn`** | Lưu thật trên `public.friendships` (`rpc_friend_request/respond/remove/list`) + đẩy Realtime + đổi nhãn nút động (`Đã Gửi (Hủy)` / `✓ Bạn Bè (Hủy)`) | **PASS** |
| **6. `👋 Vẫy Chào`** | Hồi chiêu 3s + bóng thoại + chữ bay `👋` đồng bộ sang màn hình người xung quanh + dòng tin cục bộ cho người được chào | **PASS** |
| **7. `💬 Nhắn mật` + `Gửi` / `Enter`** | Lưu bền vững vào `public.private_messages` (`rpc_private_chat_send`) + đẩy Realtime `private_dm` vào luồng A↔B + tự xóa trắng ô nhập & hiện toast xác nhận | **PASS** |

---

## 3. Cổng Kiểm Chứng Tổng Hợp

- `node --check` 100% file `js/**/*.js`, `tests/**/*.mjs`, `scripts/**/*.mjs`, `sw.js`: **0 lỗi**.
- Toàn bộ unit tests (`32/32` suites, bao gồm `tests/player_interaction_privacy_and_actions.test.mjs` `7/7`): **32/32 PASS**.
- Real Chrome 2-Context E2E (`tests/browser_player_interaction_2ctx.test.mjs`): **PASS (`0` console error, `0` page error, `0` HTTP 404)** + soi trực tiếp 4 ảnh chụp PC & Mobile.
- Mobile Popups Audit (`tests/mobile_popups_audit.test.mjs`): **48/48 PASS (`0` failures, `0` errors)**.
