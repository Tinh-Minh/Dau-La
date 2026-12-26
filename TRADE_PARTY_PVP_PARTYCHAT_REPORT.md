# Báo Cáo Sửa Lỗi Multiplayer (Giao Dịch 1-1, Tổ Đội, PvP 1v1) & Chat Nhóm Độc Lập (`v2.13.1`)

- **Phiên bản:** `2.13.1` (`SHELL_CACHE = 'dtdl-shell-v46'`, `RUNTIME_CACHE = 'dtdl-runtime-v21'`)
- **Nhánh phát triển:** `feat/fix-trade-party-pvp-damage-and-party-chat` → gộp về `main`
- **Supabase Migration Live:** `database/migration_017_atomic_trade_inventory_fix.sql` (đã áp dụng `Success` trên project `iogyrqqdibtstzsltgny`, **`0` từ khóa `DROP`/`DELETE`/`TRUNCATE`**, giữ nguyên RLS kín 100%).

---

## 1. Nguyên Nhân Gốc & Giải Pháp Cho Từng Hạng Mục

### Hạng mục 1: Giao Dịch 1-1 (`Vật phẩm không còn tồn tại trong Bối Bao!`) & Chống Spam Toast
- **Nguyên nhân gốc [Đã xác minh]:**
  1. `js/systems/directTradeUI.js` trước đây tạo giả `uid = "${it.id}_${bagIdx}"` cho các vật phẩm xếp chồng không có `uid` (Đan Phương, Dược Liệu, Hồi Huyết Đan...). SQL `extract_trade_items_from_bag` so khớp `v_item->>'uid' = 'pillrec_001_0'` hoặc `v_item->>'id' = 'pillrec_001_0'` nên luôn thất bại `ITEM_NOT_FOUND`.
  2. Client chưa gọi `flushSaveNow()` trước `rpc_trade_lock` / `rpc_trade_confirm`, khiến đồ mới nhặt/mua/ép chưa kịp đồng bộ lên `public.game_saves`.
  3. Chưa có mutex khóa nút `Xác Nhận Trao Đổi` (`_tradeSubmitting`) và `showToast()` trong `js/core/uiManager.js` không có deduplication hay giới hạn số lượng, gây tràn 15+ khung thông báo khi bấm liên tiếp.
  4. Cạnh tranh đồng bộ `trade_state_sync` khi 2 bên đặt đồ/tiền cùng lúc dễ ghi đè offer của nhau.
- **Khắc phục:**
  - Áp dụng `database/migration_017_atomic_trade_inventory_fix.sql`: tách rõ khớp `uid` thật (trang bị `+12`) và khớp `itemId`/`id` + `enh`/`slotIndex` (vật phẩm xếp chồng đọc đủ `stack`/`qty`/`count`), cộng dồn đồ xếp chồng bên nhận (`app_private.merge_trade_items_into_bag`), hỗ trợ đủ `slots[activeSlot].P`, `slots[activeSlot].data.P` và root `P`, tự động mở khóa cả 2 bên nếu có lỗi thật kèm tên vật phẩm cụ thể.
  - `js/systems/directTradeUI.js`: gửi payload chuẩn `{ slotIndex, itemUid, itemId, name, qty, enhance, isStackable, activeCharSlot }` (không bao giờ chế giả `uid`), tự `await flushSaveNow(G)` trước `rpc_trade_lock` & `rpc_trade_confirm`, khóa nút bằng `_tradeSubmitting`, merge an toàn `trade_state_sync` theo từng phía, bỏ dòng thừa `Nhấn ESC hoặc X để đóng`.
  - `js/core/uiManager.js`: bổ sung dedup Toast trong cửa sổ `2000ms` và giới hạn cứng tối đa `3` toast hiển thị đồng thời.

### Hạng mục 2: Lỗi Mời Tổ Đội Tự Kick Văng Khỏi Nhóm
- **Nguyên nhân gốc [Đã xác minh]:**
  1. `js/systems/playerInteractionUI.js` (dòng 66 & 155 cũ) hiển thị nút `👥 Rời Tổ Đội` khi bấm vào đồng đội và gọi thẳng `leaveParty(G)` — khiến người chơi tự văng và làm tan rã Tổ Đội khi tưởng đang bấm mời/kiểm tra!
  2. `realtimeMultiplayer.js` chưa đồng bộ `partyId` & `partyLeaderId` lên `remotePlayers`; `sendPartyInvite` & `acceptPartyInvite` thiếu các bước chặn khi đối phương ở đội khác, bản thân không phải Đội Trưởng, hoặc người nhận đã có đội.
- **Khắc phục:**
  - Đồng bộ `partyId` & `partyLeaderId` qua `buildAppearanceSnapshot` / `buildSelfSnapshot` / `pos` trong `js/services/realtimeMultiplayer.js`.
  - Khóa chặt 4 quy tắc mời trong `sendPartyInvite` (`ALREADY_IN_MY_PARTY`, `TARGET_ALREADY_IN_PARTY`, `NOT_PARTY_LEADER`, `PARTY_FULL`) + tự động từ chối mềm `party_invite_rejected_already_in_party` ở phía người nhận nếu đang có đội (không bao giờ tự rời/reset đội đang ở).
  - Đổi nút trên Popup Tương Tác thành `✓ Đã cùng Tổ Đội` (`disabled`) khi đã cùng đội, bổ sung nút `Giải Tán` riêng cho Đội Trưởng trên `#partyHudBox`.

### Hạng mục 3: Lỗi PK 1-1 & PvP Không Tụt Máu (Số Damage Ảo)
- **Nguyên nhân gốc [Đã xác minh]:**
  1. `tryDamageRemotePlayers` vẽ số `-finalDmg` cục bộ ngay trên máy A mà không chờ xác nhận từ máy B.
  2. `antiCheat.js` khóa tầm `MAX_PK_RANGE_PX = 440` và `MIN_PK_HIT_INTERVAL_MS = 160` làm rơi ngầm chiêu tầm xa & đa hit; đồng thời nhiều cơ chế trong `skillMechanicsEngine.js`, đạn `G.B` trong `game.js`, bẫy/vùng/triệu hồi trong `combat.js` và Khô Lâu trong `skeletonSummonSystem.js` chưa gọi kênh PvP.
  3. Gói `pos` định kỳ ghi đè lại `rp.hp` bằng máu cũ trước khi máy B kịp phát vòng mới.
- **Khắc phục:**
  - Xây dựng luồng authoritative `dispatchPvpDamage` (`pvp_damage_event`) → `handleIncomingPvpHit` (lọc trùng `hitId`, xác thực Tỉ Thí 1v1 / PK Đỏ / Tự vệ, kiểm tra `untargetable`, `physicalDef`/`magicDef` + xuyên giáp/phép, giảm thương & gánh thương Support, trừ `shieldHp` trước rồi trừ `P.hp` thật, áp dụng CC & Phản đòn, giữ tối thiểu `1 HP` trong Tỉ Thí) → phát ngay `pvp_damage_confirmed` + `duel_finish`.
  - Máy A chỉ vẽ số sát thương khớp `finalDamage` thật (Vật Lý cam-đỏ, Ma Pháp tím-lam, Chuẩn trắng) và bảo vệ `rp.hp` khỏi gói `pos` cũ.
  - Đấu nối 100% Đánh Thường + 14 cơ chế kỹ năng + đạn `G.B` + Bẫy + Vùng + Triệu Hồi + Khô Lâu + tự động khóa mục tiêu PvP trên Mobile (`resolveAimTarget`).
  - Tách riêng rate-limit bucket `rt_social` (36/2s) và chống `NaN` tọa độ khi `rp.tx`/`rp.ty` chưa khởi tạo.

### Hạng mục 4: Hệ Thống `Chat Nhóm` Độc Lập Cho Tổ Đội (`js/systems/partyChatSystem.js`)
- Nút `💬 Chat Nhóm (n/5)` (có chấm đỏ số tin chưa đọc) tự động **ẩn hoàn toàn** khi chưa có Tổ Đội và **tự hiện** ngay khi lập/vào Tổ Đội, bố trí gọn cạnh `#partyHudBox` (bên phải trên cả PC `1280×720` & Mobile `800×360`, Zero-Flash, không đè HUD/Joystick/Skill/Chat Thế Giới).
- Sử dụng kênh Supabase Realtime Broadcast tạm thời `realtime:party_chat:<partyId>` (**không lưu DB**), cách ly 100% với Thế Giới / Mua Bán / Hệ Thống / Riêng.
- Ghi mốc `myJoinedPartyAt = Date.now()` khi vào đội và lọc cứng `msg.partyId === G.partyId && msg.sentAt >= myJoinedPartyAt` để người vào sau không bao giờ thấy lịch sử nhắn trước đó.
- Khi Giải Tán / Rời / Bị đuổi: lập tức hủy đăng ký kênh, xóa trắng 100% bộ nhớ & DOM tin nhắn, đóng khung và ẩn nút `💬 Chat Nhóm`.

---

## 2. Kết Quả Kiểm Chứng [Đã xác minh]
- **Supabase Migration 017:** Áp dụng live `Success`, kiểm chứng SQL `extract_trade_items_from_bag` & `merge_trade_items_into_bag` trực tiếp trên DB (`stack: 5 -> 3 + 2 = 5`, trang bị `+12` khớp `uid` chính xác).
- **Cú pháp JS/MJS:** `node --check` 127 file → **`0` lỗi**.
- **Unit & Regression Tests:**
  - `tests/trade_party_pvp_partychat.test.mjs`: **6/6 PASS**.
  - `tests/player_interaction_privacy_and_actions.test.mjs` + toàn bộ 43 bộ test đơn vị (sau khi vá TDZ `openWorldSect.js` & tương thích ngược `pk_hit`): **PASS 100%**.
- **Real 3-Tab Google Chrome CDP E2E (`tests/browser_trade_party_pvp_partychat.test.mjs`):**
  - Flow 1 (Trade 1-1 + Toast Dedup): `goldA: 4300`, `goldB: 2700`, `toastCounts: { afterSame: 1, afterDiff: 3 }`, `0` dòng thừa footer, `0` overflow.
  - Flow 2 (Party Zero-Kick + 3-Tab Isolated Party Chat PC `1280×720` & Mobile `800×360` + Disband Wipe): **PASS 100%** (đã kiểm tra trực quan 4 ảnh chụp màn hình).
  - Flow 3 (1v1 Duel Real HP Drop): B tụt HP thật `900 → 731` (Đánh Thường) → `472` (Kỹ Năng `Kiếm Khí Xuyên Vân`) khớp 100% thanh HP trên máy A → kết thúc trận ở `1 HP` an toàn.
  - Console / Page / HTTP errors trên cả 3 tab Chrome: **`0` lỗi**.
