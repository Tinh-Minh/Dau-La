# BẢN KIỂM KÊ PHẠM VI KIỂM TOÁN TOÀN DỰ ÁN (`AUDIT_COVERAGE_MANIFEST.md`)

- **Dự án:** Đấu Tu Đại Lục (`G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc`)
- **Mốc mã nguồn kiểm toán:** Nhánh `main` · Commit `3600959` (`v2.16.17`) · **0 dòng mã sản phẩm bị chỉnh sửa**
- **Môi trường đối chiếu:** Local Dev Server (`http://localhost:8080`) · Supabase Live (`iogyrqqdibtstzsltgny`) · Chrome Headless CDP (5 viewport)
- **Bộ script kiểm toán tự động:**
  - [scripts/blind_static_and_math_audit.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/scripts/blind_static_and_math_audit.mjs)
  - [scripts/blind_full_ui_audit.mjs](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/scripts/blind_full_ui_audit.mjs)

---

## 1. Kiểm Kê 100% Tệp Mã Nguồn & Tài Nguyên Trong Repo (`[RUNTIME]` Đếm Trực Tiếp Trên Đĩa)

| Nhóm tệp | Tổng số | Trạng thái kiểm tra | Phạm vi kiểm tra |
| --- | ---: | --- | --- |
| HTML (`*.html`) | **2** | **2/2** (`100%`) | `game.html`, `index.html` — quét thẻ `<script>`, đường dẫn asset, bí mật |
| JavaScript (`js/**/*.js`) | **147** | **147/147** (`100%`) | `node --check`, đồ thị import/export ESM, đường dẫn sprite, chuỗi viết tắt/XSS/leak |
| Service Worker & Manifest | **2** | **2/2** (`100%`) | `sw.js` (`node --check` + kiểm precache), `version.json` |
| CSS (`css/**/*.css`) | **10** | **10/10** (`100%`) | Quét đường dẫn asset + kiểm runtime trên 5 viewport Chrome CDP |
| SQL Migrations (`database/*.sql`) | **34** | **34/34** (`100%`) | Quét lộ secret + đối chiếu trực tiếp Live `pg_proc` / `pg_tables` / `pg_policies` |
| Scripts (`scripts/*.mjs`) | **4** | **4/4** (`100%`) | `build_prod.mjs`, `deploy_cloudflare.mjs`, `blind_static_and_math_audit.mjs`, `blind_full_ui_audit.mjs` |
| Test Suites (`tests/*.mjs`) | **112** | **Kiểm kê** | Các test hiện hữu (không chạy lại bộ test cũ để giữ tính blind audit độc lập) |
| Sprite PNG (`assets/sprites/**`) | **2.041** | **Kiểm đường dẫn tĩnh + `naturalWidth` runtime** | 0 đường dẫn asset tĩnh 404; 0 ảnh vỡ (`naturalWidth === 0`) trên toàn bộ 50 ảnh chụp |

### 1.1 Danh sách đầy đủ các nhóm tệp
- **HTML (2):** `game.html`, `index.html`
- **CSS (10):** `css/hud-jx2.css`, `css/inventory-visual.css`, `css/mobile-popups.css`, `css/mobile-ui.css`, `css/pc-mmorpg-hud.css`, `css/personal-hub-unified.css`, `css/popupDesignSystem.css`, `css/style.css`, `css/ui-pages.css`, `css/ui-scale-tokens.css`
- **JS theo thư mục (147):**
  - `js/config/` (**15**): `balanceConstants.js`, `basicAttackProfiles.js`, `constants.js`, `cultivationTalents.js`, `divineManuals50.js`, `factions.js`, `furnaces.js`, `hiddenQuests.js`, `items.js`, `manuals300.js`, `pillRecipes100.js`, `quests.js`, `souls.js`, `statLabels.js`, `worldData.js`
  - `js/core/` (**17**): `assetLoader.js`, `audio.js`, `autoUpdater.js`, `characterSlots.js`, `collision.js`, `currencyStore.js`, `game.js`, `input.js`, `mapStreamer.js`, `otaUpdater.js`, `personalHubShell.js`, `sanitize.js`, `saveSystem.js`, `smartSaveManager.js`, `tabLifecycleManager.js`, `uiManager.js`, `worldClock.js`
  - `js/data/` (**5**): `bountyQuests50.js`, `dungeons100.js`, `equipmentSets40.js`, `sectDisciples300.js`, `worldManuals300.js`
  - `js/entities/` (**5**): `companion.js`, `enemy.js`, `npc.js`, `player.js`, `spiritRing.js`
  - `js/render/` (**23**): `characterAppearanceRegistry.js`, `cultivationAuraSystem.js`, `discipleSpriteRenderer.js`, `equipmentSetIcons.js`, `hero8DirRenderer.js`, `hud.js`, `privateMaps.js`, `renderer.js`, `skillAnimations.js`, `skillVfxEngine.js`, `skillVfxLot1.js`, `skillVfxLot2.js`, `skillVfxLot3.js`, `skillVfxLot4.js`, `skillVfxNonClass.js`, `spriteNormalizer.js`, `unifiedCharacterRenderer.js`, `vfx.js`, `vfxPool.js`, `waterAnimationSystem.js`, `weaponGripSystem.js`, `worldMap.js`, `worldMapCamera.js`
  - `js/services/` (**11**): `antiCheat.js`, `arenaService.js`, `authService.js`, `chatModeration.js`, `chatService.js`, `marketService.js`, `privateChatService.js`, `realtimeMultiplayer.js`, `saveRepository.js`, `supabaseCloud.js`, `worldGlobalRegistry.js`
  - `js/systems/` (**68**): `alchemy.js`, `arena.js`, `auctionHouse.js`, `biomeWeather.js`, `celestialRealm.js`, `chatUI.js`, `combat.js`, `commissionBoard.js`, `companionAlchemy.js`, `companionTrain.js`, `cultivation.js`, `currencyStore.js`, `dailyAndBountySystem.js`, `dailyResetClock.js`, `directTradeUI.js`, `discipleMastery.js`, `dungeon.js`, `dungeonEngine.js`, `dungeonPortalScheduler.js`, `dungeonUI.js`, `economyEngine.js`, `familySystem.js`, `farming.js`, `forging.js`, `hiddenQuests.js`, `homestead.js`, `inventoryUI.js`, `khinhCong.js`, `lifeSkills.js`, `locomotion8Dir.js`, `manualDropPool.js`, `monsterCamps.js`, `mountAnimator.js`, `mounts.js`, `notificationBus.js`, `npcMemory.js`, `npcPersonality.js`, `openWorldSect.js`, `partyChatSystem.js`, `pcRightHudDock.js`, `playerInteractionSystem.js`, `playerInteractionUI.js`, `portalManager.js`, `profileUI.js`, `quickUse.js`, `relationship.js`, `rootBoneSystem.js`, `rumorEngine.js`, `sectLivingAI.js`, `sectSystem.js`, `serverDungeonSync.js`, `settingsUI.js`, `shopBag.js`, `shopStock.js`, `skeletonSummonSystem.js`, `skillLoadout.js`, `skillMechanicsEngine.js`, `skillTeaching.js`, `spiritVein.js`, `stallSystem.js`, `story.js`, `supportBuffSystem.js`, `teleport.js`, `tradeHubShell.js`, `tradePermissionMatrix.js`, `tradeUI.js`, `tribulation.js`, `worldClock.js`
  - `js/world/` (**3**): `dioramaClusters.js`, `mountainAndWaterSystem.js`, `roadAndBridgeSystem.js`
- **SQL (34):** `schema_draft.sql` + `migration_002` → `migration_034`

---

## 2. Kiểm Kê 100% Màn Hình, Cửa Sổ Popup, Tab & Điểm Mở (`[RUNTIME]` Chrome CDP 5 Viewport)

| STT | Màn hình / Popup | Điểm mở (`Entrypoint`) | PC `1280×720` | PC `1366×768` | Mobile `844×390` | Mobile `800×360` | Mobile `390×844` (Dọc) |
| --- | --- | --- | :---: | :---: | :---: | :---: | :---: |
| 1 | Đăng Nhập / Đăng Ký | `#ov` khởi động | Đã mở + ảnh | — | — | Đã mở + ảnh | Đã mở + ảnh |
| 2 | Chọn 3 Ô Nhân Vật & Tạo Nhân Vật (23 Phái × 2 Giới tính) | `G.openCharacterSlots()` | **CHƯA KIỂM** *(xem mục 5)* | **CHƯA KIỂM** | **CHƯA KIỂM** | **CHƯA KIỂM** | **CHƯA KIỂM** |
| 3 | Overworld HUD + Chat + Thanh Kỹ Năng | `closeAllPages(G)` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở + ảnh | Khóa xoay ngang (đúng thiết kế) |
| 4 | Trung Tâm Nhân Vật · **Bối Bao** | `G.openPersonalHub('bag')` | Đã mở + ảnh + Flicker | Đã mở + ảnh | Đã mở | Đã mở + ảnh | Khóa xoay ngang |
| 5 | Trung Tâm Nhân Vật · **Kho Đồ** | `G.openPersonalHub('warehouse')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 6 | Trung Tâm Nhân Vật · **Nhân Vật** | `G.openPersonalHub('profile')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 7 | Trung Tâm Nhân Vật · **Võ Học** | `G.openPersonalHub('martialArts')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 8 | Trung Tâm Nhân Vật · **Thú Cưỡi** | `G.openPersonalHub('mounts')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 9 | Trung Tâm Nhân Vật · **Rèn Pháp Bảo** | `G.openPersonalHub('forging')` | Đã mở + ảnh + Flicker | Đã mở + ảnh | Đã mở | Đã mở + ảnh | Khóa xoay ngang |
| 10 | Trung Tâm Nhân Vật · **Đan Lô** | `G.openPersonalHub('alchemy')` | Đã mở + ảnh + Flicker | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 11 | Trung Tâm Nhân Vật · **Đột Phá** | `G.openPersonalHub('breakthrough')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 12 | Trung Tâm Nhân Vật · **Cài Đặt** | `G.openPersonalHub('settings')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 13 | Trung Tâm Giao Thương · **Tụ Bảo Các** | `G.openTradeHub('shop')` | Đã mở + ảnh + Flicker | Đã mở + ảnh | Đã mở | Đã mở + ảnh | Khóa xoay ngang |
| 14 | Trung Tâm Giao Thương · **Chợ Tự Do** | `G.openTradeHub('market')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 15 | Trung Tâm Giao Thương · **Sạp Hàng** | `G.openTradeHub('stall')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 16 | Trung Tâm Giao Thương · **Đơn Hàng** | `G.openTradeHub('commissions')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 17 | Trung Tâm Giao Thương · **Đấu Giá** | `G.openTradeHub('auction')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 18 | Nhật Ký Nhiệm Vụ · **Treo Thưởng (50)** | `G.openQuestLog('bounty')` | Đã mở + ảnh + Flicker | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 19 | Nhật Ký Nhiệm Vụ · **Hằng Ngày (4)** | `G.openQuestLog('daily')` | Đã mở | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 20 | Nhật Ký Nhiệm Vụ · **Chính & Phụ Tuyến** | `G.openQuestLog('main')` | Đã mở + ảnh | Đã mở + ảnh | Đã mở | Đã mở | Khóa xoay ngang |
| 21 | Sảnh **100 Bí Cảnh** | `G.openDungeons100('open')` | Đã mở + ảnh + Flicker | Đã mở | Đã mở | Đã mở + ảnh | Khóa xoay ngang |
| 22 | **Bản Đồ Đại Lục & Thánh Thiên Giới** | `G.openWorldMap()` | Đã mở + ảnh | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 23 | **Lôi Đài Tỉ Thí & Đặt Cược** | `G.openArena()` | Đã mở + ảnh *(phát hiện race hijack!)* | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 24 | **Sơn Môn Lộ Thiên** | `G.openSect()` | Đã mở | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 25 | **Gia Viên & Nông Trại** | `G.openHomestead()` | Đã mở | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 26 | **Gia Đình / Đệ Tử / Con Cái** | `G.openFamily()` | Đã mở | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 27 | **Chat Toàn Màn Hình & Tin Nhắn Riêng** | `G.openFullChat('world')` | Đã mở | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 28 | **Tương Tác Người Chơi Khác** | `openRemotePlayerMenu(G, rp)` | Đã mở + ảnh | Đã mở | Đã mở | Đã mở | Khóa xoay ngang |
| 29 | **Giao Dịch 1-1 Trực Tiếp** | `directTradeUI.js` (`openTradeWindow`) | **CHƯA KIỂM RUNTIME UI** *(đã kiểm SQL `exec_trade_confirm_core`)* | — | — | — | — |
| 30 | **Popup Rơi Đồ / Đột Phá Lôi Kiếp / Thức Tỉnh Thể Chất** | `tribulation.js`, `game.js` | **CHƯA KIỂM TRONG ĐỢT NÀY** | — | — | — | — |

---

## 3. Sơ Đồ Luồng Gameplay Chính (`Trigger -> Logic -> Render -> Persistence`)

1. **Đăng Nhập & Khóa 1 Thiết Bị:** `#ov` → `authService` / `supabaseCloud` (`claim_game_session`) → `smartSaveManager` (`rpc_verify_active_session` 9s + Realtime kick) → `public.user_active_sessions` + `public.game_saves`.
2. **Tạo Nhân Vật & Quay Thể Chất/Linh Căn:** Character Creator → `rpc_roll_or_get_innate_talent` (`SECURITY DEFINER`, `1` lệnh `random()`) → `public.character_innate_talents` + `slots[slotIdx].P.innateTalent` → `smart_save_player`.
3. **Chiến Đấu, Sát Thương Thích Ứng & 138 Chiêu:** PC Mouse / phím `1–6`, `7/Q` hoặc Mobile Joystick → `combat.js` + `skillMechanicsEngine.js` + `resolveAdaptiveDamageChannel(P)` → `skillVfxEngine.js` (`skillVfxLot1..4.js`, `skillVfxNonClass.js`) → Broadcast Realtime.
4. **100 Bí Cảnh Server-Authoritative:** `openDungeon100Lobby` → `rpc_dungeon_join` → `rpc_dungeon_enter_and_sync` → `serverDungeonSync.js` (`rpc_dungeon_apply_action`, `rpc_dungeon_claim_chest`, `rpc_roll_dungeon_rare_skill`) → `dungeon_instances`, `dungeon_entities`, `dungeon_chests`, `dungeon_contributions`.
5. **Kinh Tế 2 Mệnh Giá & 5 Tab Giao Thương:** `openTradeHub` → `tradeHubShell.js` + `tradePermissionMatrix.js` + `currencyStore.js` → `rpc_market_create_listing` / `rpc_market_buy_listing_safe` / `rpc_market_cancel_listing` / `rpc_market_claim_payouts` → `market_listings`, `market_payouts`, `game_saves`.
6. **Cường Hóa & Luyện Đan:** `PersonalHubShell` (`forging`, `alchemy`) → `forging.js` (`attemptEnhance`) & `alchemy.js` (`resolveAlchemyBrew`) → `currencyStore.js` → `smart_save_player`.
7. **Sơn Môn Lộ Thiên 24/24:** `openWorldSect.js` → `rpc_sect_claim_land` / `rpc_sect_damage_gate` / `rpc_sect_flag_circle_tick` / `rpc_sect_upgrade_territory` / `rpc_sect_upgrade_and_harvest_facility` / `rpc_sect_disband` → `public.open_world_sects`.
8. **Nhiệm Vụ Treo Thưởng (50) & Hằng Ngày (4):** `story.js` + `dailyAndBountySystem.js` + `bountyQuests50.js` + `dailyResetClock.js` (`00:00:00` UTC+7) → `currencyStore.js` → `smart_save_player`.

---

## 4. Kiểm Kê Cơ Sở Dữ Liệu Supabase Live (`iogyrqqdibtstzsltgny`) — `[RUNTIME]`

- **Tổng số bảng (`pg_tables`):** **31 bảng**
  - Schema `app_private` (**3 bảng**, RLS OFF — chỉ truy cập qua `SECURITY DEFINER`): `account_credentials`, `account_sessions`, `rare_skill_roll_log`.
  - Schema `public` (**28 bảng**, **28/28 bật RLS `rowsecurity = true`**): `arena_fighters`, `arena_matches`, `character_innate_talents`, `cheat_flags`, `dungeon_boss_damage`, `dungeon_chests`, `dungeon_contributions`, `dungeon_entities`, `dungeon_instances`, `dungeon_player_states`, `dungeon_portal_occupancy`, `friend_requests`, `friendships`, `game_saves`, `market_listings`, `market_payouts`, `open_world_sects`, `player_save_backups`, `private_messages`, `profiles`, `rare_skill_drops`, `sect_defense_notifications`, `trade_logs`, `trade_sessions`, `user_active_sessions`, `world_chat_messages`, `world_entities`, `world_global_registry`.
- **Tổng số hàm/RPC (`pg_proc`):** **95 hàm** (**21** hàm `app_private`, **74** hàm `public`).
  - Đã đọc và kiểm toán mã nguồn SQL trực tiếp trên Live cho **22 hàm trọng yếu nhất**: `smart_save_player`, `rpc_save_game`, `claim_game_session`, `rpc_verify_active_session`, `restore_save_backup`, `rpc_change_password`, `rpc_market_create_listing`, `rpc_market_buy_listing`, `rpc_market_buy_listing_safe`, `rpc_market_cancel_listing`, `rpc_market_claim_payouts`, `rpc_trade_confirm_v2`, `app_private.exec_trade_confirm_core`, `app_private.deduct_actor_sect_cost`, `app_private.resolve_actor_user_id`, `rpc_arena_record_match`, `rpc_world_apply_hit`, `rpc_dungeon_join`, `rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action`, `rpc_dungeon_claim_chest`, `rpc_roll_dungeon_rare_skill`, `rpc_roll_or_get_innate_talent`, `rpc_sect_claim_land`, `rpc_sect_damage_gate`, `rpc_sect_flag_circle_tick`, `rpc_sect_disband`, `rpc_sect_upgrade_and_harvest_facility`, `rpc_sect_upgrade_territory`, `rpc_chat_post_message`, `rpc_registry_sync_entry`.
- **Tổng số RLS Policies (`pg_policies`):** **35 policies**.
- **Supabase Security & Performance Advisors (`get_advisors`):** Đã chạy trực tiếp cả 2 bộ advisor trên Live.

---

## 5. Danh Sách Hạng Mục `CHƯA KIỂM` (Khai Báo Trung Thực, Không Chấm Qua Loa)

1. **Realtime 2 tài khoản đồng thời trên Supabase Live** (2 tab cùng vào 1 Bí Cảnh đánh quái/mở rương Boss Top 3, Giao Dịch 1-1 trực tiếp `directTradeUI.js` hoàn tất 2 chữ ký, PvP Tỉ Thí 1v1, công thành phá cổng & đứng vòng cờ Sơn Môn): *Chưa chạy thử nghiệm live 2 tài khoản* để tránh ghi dữ liệu giả vào DB production; chỉ kiểm toán mã nguồn SQL Live và mã client tĩnh.
2. **Đăng ký / Đăng nhập / Đổi Mật Khẩu / Tạo & Xóa 3 Ô Nhân Vật trực tiếp trên Supabase Live**: *Chưa ghi trực tiếp lên DB production* trong phiên kiểm toán chỉ-đọc.
3. **Thiết bị Android APK WebView thật** (bàn phím ảo đẩy khung chat, cảm ứng đa điểm Joystick + nút kỹ năng): *Chỉ kiểm trên Chrome Headless CDP giả lập Mobile (`844×390`, `800×360`, `390×844`)*.
4. **Chụp hình thực chiến toàn bộ 138/138 hiệu ứng VFX của 23 phái & 30+ chiêu ngoài phái khi tung trên Canvas**: *Đã kiểm `0` lỗi cú pháp/import/đường dẫn sprite tĩnh; chưa tung thử trực quan cả 138 chiêu trong đợt này*.
5. **Tải thử payload save cũ thực tế từ tài khoản người chơi thật trên bảng `public.game_saves`**: *Không đọc dữ liệu cá nhân người chơi trên production; mới kiểm tĩnh hàm `migrateSingleSaveData` (`js/core/saveSystem.js`)*.
6. **45/74 hàm `public` RPC phụ còn lại** (nhóm bạn bè `rpc_friend_*`, tin nhắn riêng `rpc_pm_*`, một số hàm phụ của Sơn Môn/Bí Cảnh không nằm trong 29 hàm lõi đã soi SQL body): *Mới kiểm danh sách chữ ký, policy và Supabase Advisors*.
