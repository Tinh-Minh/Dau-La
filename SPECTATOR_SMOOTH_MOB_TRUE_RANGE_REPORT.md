# BÁO CÁO SỬA TẬN GỐC 5 LỖI LÕI PHÓ BẢN & MULTIPLAYER (`v2.14.1` · `dtdl-shell-v54`)

- **Ngày hoàn tất:** 2026-12-27
- **Phiên bản phát hành:** `v2.14.1` (`shellCache: dtdl-shell-v54`, `runtimeCache: dtdl-runtime-v22`)
- **Supabase Project Live:** `iogyrqqdibtstzsltgny` (Migration 024 đã áp dụng thành công, `0` từ khóa phá hủy `DROP/DELETE/TRUNCATE`)
- **Phạm vi khóa cứng:** **`0` file UI/CSS (`css/*.css`) bị chỉnh sửa**, **`0` file Đồng Hành (`js/entities/companion*.js`) bị chỉnh sửa**, **`0` thay đổi va chạm tường quái & tách thực thể**.

---

## 1. Truy Vết Nguyên Nhân Gốc & Giải Pháp 5 Lỗi Lõi

### Lỗi 1: Bất Tử `0 HP` / Xác Sống (`♥ 0/3`, Tiên Hồn Quan Sát vẫn đánh & cày Cống Hiến)
- **Nguyên nhân gốc [Đã xác minh]:**
  1. Ở phía Database (`dungeon_player_states`), chưa có 2 cột `revives_left` và `is_spectator`; mỗi lần người chơi hết 3 lượt hồi sinh, Client chỉ đặt cờ cục bộ `G.dungeon.spectating = true` nhưng heartbeat gửi lên `rpc_dungeon_enter_and_sync` / `rpc_dungeon_room_snapshot` hoặc Client cũ không khóa `rpc_dungeon_apply_action`, dẫn đến Server vẫn nhận sát thương, trừ máu quái và cộng `Top Cống Hiến`.
  2. Ở phía Client (`combat.js`, `skillMechanicsEngine.js`, `skeletonSummonSystem.js`, `serverDungeonSync.js`), hàm `playerAttack`, `castSkill`, `castSummonSkeleton`, `hurtEnemy` và `handleMobAttackOnPlayer` thiếu chốt chặn `isDungeonSpectatingOrDead(G)`.
- **Giải pháp Server-Authoritative (`database/migration_024_spectator_safezone_and_smooth_mob_sync.sql` + Client):**
  - Thêm cột `revives_left`, `is_spectator`, `invulnerable_until`, `pos_seq` vào `public.dungeon_player_states`.
  - Tạo RPC nguyên tử `public.rpc_dungeon_report_death(p_instance_id, p_floor, p_token)`: khi `revives_left <= 1` (hết 3/3 lượt), khóa cứng `revives_left = 0, is_spectator = true, is_alive = false, hp = 0`.
  - Nâng cấp `rpc_dungeon_enter_and_sync`, `rpc_dungeon_room_snapshot`, `rpc_dungeon_step_ai`: bảo vệ cờ `is_spectator = true` trước mọi heartbeat giả mạo muốn tự hồi sinh, đồng thời loại trừ tuyệt đối người chơi đang là Tiên Hồn khỏi danh sách mục tiêu AI.
  - Nâng cấp `rpc_dungeon_apply_action`: từ chối cứng mọi đòn đánh từ tài khoản có `is_spectator = true OR is_alive = false OR hp <= 0` với mã lỗi `PLAYER_IS_SPECTATING_OR_DEAD` (`0` sát thương, `0` điểm Cống Hiến), giữ nguyên 100% logic Rương Boss Top 3 / Fallback Top 1 của Migration 023.
  - Khóa cứng toàn bộ đầu vào chiến đấu trên Client và hiển thị Tiên Hồn mờ (`alpha = 0.45`) + nhãn `👻 <Tên> (Tiên Hồn)` đồng bộ trên cả 2 màn hình.

### Lỗi 2: Quái Spawn-Camping Kín Cổng Hồi Sinh (`[E] Rời Bí Cảnh`)
- **Nguyên nhân gốc [Đã xác minh]:**
  - Khi người chơi ngã xuống trong Phó Bản, `aggro_user_id` của quái trên bảng `dungeon_entities` không bị xóa, đồng thời `rpc_dungeon_step_ai` không có khái niệm vùng an toàn xung quanh cổng hồi sinh (`spawn_x, spawn_y`), khiến bầy quái kéo ùn ùn tới đứng kín cổng và hạ sát người chơi ngay tích tắc hồi sinh.
- **Giải pháp Server-Authoritative:**
  - Thêm `spawn_x`, `spawn_y`, `safe_spawn_radius` (`240px`) vào `public.dungeon_instances`.
  - Ngay trong `rpc_dungeon_report_death`: đặt lại `aggro_user_id = NULL, ai_state = 'return'` cho toàn bộ quái đang nhắm vào người chơi vừa chết; nếu còn lượt hồi sinh, đưa người chơi về `(spawn_x, spawn_y)` kèm khiên bất tử `invulnerable_until = now() + interval '3 seconds'`.
  - Trong `rpc_dungeon_step_ai`: loại trừ mọi mục tiêu đang ở trong bán kính `safe_spawn_radius`, đang `invulnerable_until > now()` hoặc đang `is_spectator = true`; bất kỳ quái nào đi lấn vào vùng an toàn cổng hồi sinh hoặc vượt quá `leash_radius = 650` lập tức bị đẩy quay về vị trí tuần tra (`ai_state = 'return'`).

### Lỗi 3: Quái Phó Bản Di Chuyển Nhảy "Tele" Không Có Hoạt Ảnh Chạy
- **Nguyên nhân gốc [Đã xác minh]:**
  - `serverDungeonSync.js` ghi đè trực tiếp tọa độ `e.x = m.x; e.y = m.y` theo từng nhịp tick Server (~320–500ms), không nội suy tốc độ ở 60 FPS và không truyền `animTime`/`speedScale` sang `drawAnimatedEntity` (`assetLoader.js`), làm quái nhảy giật cục giữa 2 vị trí mà thân hình đứng cứng đơ.
- **Giải pháp:**
  - `rpc_dungeon_step_ai` xuất đầy đủ bộ trường mượt (`x, y, targetX, targetY, moveSpeed, aiState, facingDir, aggroUserId, stateSeq, serverNowMs`).
  - `dungeonEngine.js` nội suy 60 FPS có giới hạn vận tốc (`stepSpeed = Math.max(baseSpd, dist * 4.5)`), chỉ dịch chuyển tức thời khi độ lệch vượt quá ngưỡng bất thường (`> 520px`), đồng thời cập nhật `visualSpeed`, `animTime` liên tục và sinh hạt bụi chân khi chạy.
  - `assetLoader.js` & `renderer.js` bổ sung nhịp chạy sinh động (nhún bước, nghiêng thân theo hướng chạy, squash/stretch tự nhiên) cho cả sprite quái 1 khung lẫn đa khung mà vẫn giữ nguyên va chạm tường hiện có.

### Lỗi 4: Mù Đòn Đánh Thường Các Phái Khác & Mất VFX Kỹ Năng 1 Chiều
- **Nguyên nhân gốc [Đã xác minh]:**
  1. Đòn đánh thường trước đây phát chung gói tối giản không mang `attackStyle` và `trueRange` của 23 môn phái; bên nhận chỉ vẽ vệt mờ nhỏ sát người đánh thay vì cung chém đúng tầm (`260px` cho `Thất Sát Kiếm`) hoặc phi tiêu/đạn tầm xa (`345px` cho `Vạn Độc Giáo`).
  2. Trên `realtimeMultiplayer.js`, bộ lọc `inDungeon` từng bỏ rơi gói VFX 1 chiều khi `rp.inDungeon` của người xem chưa kịp cập nhật bằng `G.dungeon.id`, làm nhiều kỹ năng `Thất Sát Kiếm` (`Kiếm Khí Xuyên Vân`, `Thất Sát Liên Kiếm`, `Vạn Kiếm Hành Lang`) biến mất trên màn hình người chơi kia.
- **Giải pháp:**
  - Chuẩn hóa `attackStyle` rõ ràng cho toàn bộ 23/23 môn phái trong `js/config/basicAttackProfiles.js` (`getBasicAttackStyle`).
  - Bổ sung kênh chuyên dụng `player_basic_attack` (`broadcastBasicAttackVfx` / `spawnRemoteBasicAttackVfx`) cùng bộ dựng `buildBasicAttackEvent` / `playBasicAttackVfx` trong `js/render/skillVfxEngine.js`: hiển thị đủ cung kiếm/đao/thương/chưởng/trảo đúng `trueRange` cho phái cận chiến (kèm lớp `sword_slash` tương thích) và đạn/phi tiêu bay thật (`G.B` với `own: 'p_fx'`) cho phái tầm xa.
  - Bổ sung hiệu ứng hành lang đa đợt cho `Vạn Kiếm Hành Lang` và đồng bộ `player_skill_cast` trên cả `dungeon_room:<instanceId>` lẫn kênh thế giới `dtdl_world`, sửa triệt để điều kiện nhận để 100% 6/6 kỹ năng `Thất Sát Kiếm` hiện rõ 2 chiều.

### Lỗi 5: Lệch Vị Trí & Hồi Sinh (~2 giây / Nửa Màn Hình) Giữa 2 Cửa Sổ
- **Nguyên nhân gốc [Đã xác minh]:**
  - Vị trí người chơi chỉ đẩy định kỳ theo nhịp `pos`, không gửi gói đồng bộ tức thì tại các mốc đổi trạng thái quan trọng (dừng di chuyển, lướt, vào Phó Bản, hồi sinh về cổng, chuyển Tiên Hồn) và không tự vá sai lệch khi 1 tab trình duyệt bị chạy nền (`throttled`).
- **Giải pháp:**
  - Thêm gói đồng bộ tức thì `force_pos_sync` (`broadcastForcePosSync` / `applyIncomingForcePosSync`) kèm số thứ tự tăng dần `posSeq`, `buildAppearanceSnapshot(G)`, `isSpectator`, `revivesLeft`, phát ngay khi dừng di chuyển, lướt, vào cửa, hồi sinh hoặc chuyển Tiên Hồn.
  - Bổ sung hàm `hydrateRoomPlayerStatesToRemotePlayers` trong `serverDungeonSync.js` đọc mảng `players` từ snapshot/AI delta của Database để tự vá sai lệch vị trí/trạng thái kể cả khi 1 tab vừa quay lại từ chế độ nền.

---

## 2. Xác Nhận Khóa Phạm Vi & Cổng Kiểm Chứng Toàn Diện

| Hạng mục kiểm chứng | Kết quả | Bằng chứng [Đã xác minh] |
|---|---|---|
| Cấm sửa UI/CSS (`css/*.css`) | **PASS (`0` file)** | `FORBIDDEN_FILES_COUNT=0` trên `git diff main --name-only` |
| Cấm sửa Đồng Hành (`companion*.js`) | **PASS (`0` file)** | `FORBIDDEN_FILES_COUNT=0` |
| Cấm SQL phá hủy (`DROP`/`DELETE`/`TRUNCATE`) | **PASS (`0` từ khóa)** | `M024_DESTRUCTIVE_KEYWORDS_COUNT=0`, Migration 024 áp dụng Live thành công |
| Kiểm tra cú pháp toàn bộ mã nguồn | **PASS (`130/130`)** | `node --check` toàn bộ `js/**/*.js`, `sw.js`, `scripts/**/*.mjs` → `SYNTAX_ERR=0` |
| **Test mới 5 lỗi lõi (`tests/spectator_smooth_mob_true_range_audit.test.mjs`)** | **100% PASS** | Test #1 `PLAYER_IS_SPECTATING_OR_DEAD` (`0` dmg/`0` CH/`0` aggro); Test #2 `100%` 9 quái cách cổng `>= 240px` sau 10 AI ticks; Test #3 `maxFrameStep=9px <= 16px`, `movingFrames=29`, `animAdvances=29`; Test #4A `Thất Sát Kiếm 260px` & `Vạn Độc Giáo 345px` khớp 100%; Test #4B `6/6` chiêu Thất Sát Kiếm hiện 2 chiều; Test #5A `drift=0.0px`; `0` Console/Page/HTTP error |
| **Kiểm tra trực quan 6 ảnh Chrome 2 cửa sổ** | **100% PASS** | Xác minh trực tiếp 6 ảnh chụp (`b3_tabB_sees_thatsatkiem_basic`, `b3_tabA_sees_vandoc_basic`, `b3_tabA/B_thatsatkiem_skills`, `b3_tabA/B_spectator_0hp`): đúng cấp độ/tạo hình, vệt kiếm & phi tiêu đúng tầm, Tiên Hồn mờ rõ ràng trên cả 2 màn hình |
| **Hồi quy `tests/proactive_ai_vfx_60fps_audit.test.mjs`** | **100% PASS** | AI chủ động gây tụt HP thật `5456 -> 3249`, 2-Way VFX PASS, `mobsAlive` khớp `66/66`, PC `55 FPS` & Mobile 4x CPU `69 FPS` |
| **Hồi quy `tests/dungeon_chest_single_owner_and_boss_top3.test.mjs`** | **100% PASS** | Đua rương tầng, Boss Top 3 (`TOP3_KILLER`), KS ngoài Top 3 rơi về Top 1 (`OUTSIDE_TOP3_FALLBACK_TOP1`), Đồng Hành tính sát thương, Chrome 2 cửa sổ PASS |
| **Hồi quy `tests/root_cause_dungeon_sync_walls_damage_vfx.test.mjs`** | **100% PASS** | Va chạm tường quái, đồng bộ sát thương & VFX gốc giữ nguyên 100% |
| **Hồi quy `tests/server_authoritative_dungeon_sync.test.mjs` + `dungeons_100_portal_security` + `dungeon_occupancy_and_clock_sync`** | **100% PASS** | Đồng bộ server, bảo mật 100 Bí Cảnh & đồng hồ server không hồi quy |
| **Hồi quy `tests/unique_46_characters_audit.test.mjs`** | **100% PASS** | `138/138` PNG độc bản, `0` trùng lặp, `9/9` vị trí đồng bộ giữ nguyên 100% |

---

## 3. Chủ Động Bổ Sung Để Hoàn Thiện
- **Nhúng `buildAppearanceSnapshot(G)` vào gói `force_pos_sync`:** Phát hiện qua ảnh chụp Chrome 2 cửa sổ rằng khi 1 nhân vật vừa vào phòng bằng `force_pos_sync` trước khi nhịp `pos` đầu tiên tới, khung tên bên kia có thể tạm hiện mặc định `Lv.1 · Luyện Khí tầng 1`. Đã tự động bổ sung `buildAppearanceSnapshot(G)` ngay trong `broadcastForcePosSync` và `applyAppearanceToRemote` ở đầu nhận để ngoại hình/tên/cấp độ chuẩn 100% ngay khung hình đầu tiên.
- **Giữ tương thích ngược lớp `sword_slash` & `_remoteVfxCount`:** Trong quá trình chạy hồi quy `proactive_ai_vfx_60fps_audit`, đã chủ động giữ lớp `sword_slash` bên trong `melee_sword_arc` và bộ đếm `_remoteVfxCount` trên `spawnRemoteBasicAttackVfx`, đồng thời nâng cấp `relayBus` kiểm thử để mọi bài test cũ lẫn mới đều xanh 100%.
