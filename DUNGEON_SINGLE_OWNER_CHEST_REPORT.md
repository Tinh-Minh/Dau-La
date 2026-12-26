# Báo Cáo Kiểm Chứng: Luật Rương Bí Cảnh Độc Quyền 1 Chủ Sở Hữu & Boss Top 3 / Fallback Top 1 (`v2.13.7`)

- **Phiên bản phát hành:** `v2.13.7` (`dtdl-shell-v52`)
- **Migration live trên Supabase (`iogyrqqdibtstzsltgny`):** `database/migration_023_dungeon_single_owner_chests.sql` (`0` từ khóa `DROP`/`DELETE`/`TRUNCATE`, bật RLS 100%, `REVOKE` ghi trực tiếp, bật `supabase_realtime` trên `public.dungeon_chests`)
- **Phạm vi giao diện:** `CSS_MODIFIED_COUNT=0` (giữ nguyên 100% bố cục UI/HUD hiện hành)

## 1. Kiến Trúc Server-Authoritative Đã Triển Khai

1. **Cơ sở dữ liệu PostgreSQL (`database/migration_023_dungeon_single_owner_chests.sql`):**
   - Bảng `public.dungeon_boss_damage`: ghi nhận tích lũy sát thương thực tế của từng `user_id` (`text`) lên từng `boss_entity_id` trong mỗi `instance_id` (bao gồm cả sát thương đánh thường, kỹ năng MOBA, Đệ Tử Thân Truyền, Con Cái và Khô Lâu triệu hồi — đều quy về `user_id` của chủ nhân).
   - Bảng `public.dungeon_chests`: quản lý toàn bộ rương thường tầng (`chest_type = 'floor'`) và rương Boss (`chest_type IN ('boss', 'main_reward')`) với `status` (`'available' | 'claimed'`), `owner_user_id`, `owner_name`, `owner_reason` (`'TOP3_KILLER' | 'OUTSIDE_TOP3_FALLBACK_TOP1'`), `killer_user_id`, `killer_rank`, `top3_json`, `claimed_by_user_id`, `claimed_by_name`, `claimed_at`.
   - Hàm `rpc_dungeon_enter_and_sync` & `rpc_dungeon_room_snapshot`: tự sinh rương tầng quyết định 1 lần (`app_private.ensure_floor_chests`) và luôn trả đầy đủ `activeChests` + `claimedChestIds` đồng bộ qua `state_seq` đơn điệu.
   - Hàm `rpc_dungeon_apply_action`: khi Boss Tầng hoặc Boss Cuối bị hạ gục, server xếp hạng sát thương từ `dungeon_boss_damage` cho chính con Boss đó:
     - Nếu người tung đòn kết liễu nằm trong **Top 3** (`rank <= 3`) -> `owner_user_id = killer`, `owner_reason = 'TOP3_KILLER'`.
     - Nếu người tung đòn kết liễu nằm **ngoài Top 3** (`rank > 3` hoặc hạng 4 KS) -> `owner_user_id = Top 1`, `owner_reason = 'OUTSIDE_TOP3_FALLBACK_TOP1'`.
     - Sinh ngay 1 bản ghi rương Boss duy nhất tại vị trí Boss ngã xuống và trả về `spawnedChests` để toàn phòng nhìn thấy tức thì.
   - Hàm `rpc_dungeon_claim_chest(p_instance_id, p_chest_id, p_character_name, p_token)`: khóa nguyên tử kép `pg_advisory_xact_lock` + `SELECT ... FOR UPDATE`, chặn cứng:
     - `CHEST_ALREADY_CLAIMED` nếu rương đã có người mở (chống đua 2 người bấm cùng mili-giây).
     - `CHEST_OWNED_BY_OTHER` kèm `ownerName` nếu rương Boss không thuộc về người gọi.
     - Roll phần thưởng phía Server (Linh Thạch, Đan Dược, Trang Bị, Đá Cường Hóa và `0.1%` Bí Kíp `Triệu Hồi Khô Lâu` ở Rương Boss Bậc 4–5), chuyển `status = 'claimed'`, tăng `state_seq + 1`.

2. **Client Thin-View & Realtime Sync (`js/systems/serverDungeonSync.js`, `js/services/supabaseCloud.js`, `js/services/realtimeMultiplayer.js`, `js/systems/dungeonEngine.js`, `js/systems/dungeon.js`):**
   - Tắt hoàn toàn cơ chế tự mở rương cục bộ khi đi ngang qua trong phó bản `isServerAuthoritative`.
   - Bấm `[E]` gần rương (`<= 88px`) gọi `claimServerDungeonChest` -> `rpc_dungeon_claim_chest` -> phát sự kiện `dungeon_chest_claimed` qua kênh `dungeon_room:<instanceId>` để xóa rương tức thì trên màn hình tất cả người chơi khác, cộng vật phẩm từ server vào Bối Bao và lưu ngầm `saveNowMilestone(G, 'dungeon_chest_claimed')`.
   - Hiển thị nhãn chủ sở hữu ngay trên Rương Boss (`🔒 Rương Boss · <Tên Chủ>` cho người khác / `👑 Rương Boss của bạn [E]` cho chủ sở hữu) mà không sửa bất kỳ tệp CSS hay khung HUD nào.

## 2. Kết Quả Kiểm Chứng Thực Tế (`tests/dungeon_chest_single_owner_and_boss_top3.test.mjs`)

Chạy trực tiếp trên **Supabase Live (`iogyrqqdibtstzsltgny`)** với **4 tài khoản QA thật** (`Nhất Kiếm Top1`, `Nhị Đao Top2`, `Tam Thương Top3`, `Tứ Độc Rank4`) và **2 cửa sổ Chrome CDP thật (`960×720`)**:

| Kịch Bản | Nội Dung Kiểm Chứng | Kết Quả |
|---|---|---|
| **Kịch bản 1** | 2 người chơi gửi đồng thời `Promise.all` mở cùng 1 Rương Tầng | **PASS** — Đúng 1 người thắng (`Nhất Kiếm Top1`), người thứ 2 bị chặn `CHEST_ALREADY_CLAIMED` (`claimedBy=Nhất Kiếm Top1`), rương biến khỏi `activeChests` |
| **Kịch bản 2** | 4 người đánh Boss (`U1 > U2 > U3 > U4`), **U3 (Hạng 3)** tung đòn kết liễu | **PASS** — Chủ rương = `Tam Thương Top3` (`TOP3_KILLER`), U1/U2/U4 bị chặn 100% (`CHEST_OWNED_BY_OTHER`), U3 mở thành công đúng 1 lần và mở lại lần 2 bị chặn `CHEST_ALREADY_CLAIMED` |
| **Kịch bản 3** | 4 người đánh Boss (`U1 > U2 > U3 > U4`), **U4 (Hạng 4)** KS đòn cuối | **PASS** — Server tự động chuyển quyền mở cho Top 1 `Nhất Kiếm Top1` (`OUTSIDE_TOP3_FALLBACK_TOP1`), U4/U2/U3 bị chặn 100%, chỉ U1 mở được |
| **Kịch bản 4** | Sát thương Đệ Tử (`fromComp = true`) + chủ nhân trên trình duyệt thật | **PASS** — `dungeon_boss_damage` ghi nhận trọn vẹn `24.324` sát thương cho chủ nhân `U1` |
| **Kịch bản 5 (2 Chrome CDP)** | Tab A mở rương tầng -> biến mất ngay trên Tab B; Tab B thử mở rương Boss của Tab A -> bị khóa & hiện thông báo `🔒 Rương Boss này thuộc về [Nhất Kiếm Top1]!`; Tab A mở rương Boss -> nhận thưởng & biến mất trên cả 2 màn hình | **PASS** — `0` console error, `0` page error, `0` HTTP >= 400; đã kiểm tra trực quan 2 ảnh chụp màn hình (`b2_tabB_blocked_boss_chest.png`, `b2_tabA_claimed_boss_chest.png`) |

## 3. Kiểm Chứng Hồi Quy Toàn Hệ Thống

- `node --check` toàn bộ `127` tệp JS + `sw.js`: **0 lỗi cú pháp**.
- `tests/root_cause_dungeon_sync_walls_damage_vfx.test.mjs`: **PASS 100%** (5/5 lỗi lõi Đợt 1).
- `tests/server_authoritative_dungeon_sync.test.mjs`: **PASS 100%** (4/4 kịch bản Server-Authoritative).
- `tests/proactive_ai_vfx_60fps_audit.test.mjs`: **PASS 100%** (AI chủ động, VFX 2 chiều, PC `59 FPS` / Mobile 4x throttle `64 FPS`).
- `tests/dungeons_100_portal_security.test.mjs`: **PASS 100%** (9/9 bảo mật 100 Bí Cảnh).
- `tests/dungeon_occupancy_and_clock_sync.test.mjs`: **PASS 100%** (2/2 sĩ số & đồng hồ Server).
