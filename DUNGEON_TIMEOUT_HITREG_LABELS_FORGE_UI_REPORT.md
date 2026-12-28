# Báo Cáo Sửa 4 Lỗi Thực Chiến (`v2.16.11` / `dtdl-shell-v72`)

## 1. Pháp Y Nguyên Nhân Gốc & Giải Pháp Đã Triển Khai (`[Đã xác minh]`)

### 1.1. Tự Động Đá Khỏi Bí Cảnh Khi Hết Giờ Timeout (Server + Client)
- **Nguyên nhân gốc:**
  - Phía PostgreSQL (`migration_026`, `migration_030`), cả 5 hàm RPC phó bản đều chưa kiểm tra `status IN ('expired','closed')` hoặc `now() >= expires_at`.
  - Phía Client (`js/systems/dungeonEngine.js`), `remainingSec` chỉ dùng để vẽ HUD `Còn 00:00`, còn `updateDungeon100()` và `syncDungeonHudBar()` không có nhánh kích hoạt thoát khi hết giờ. Ngoài ra `hideDungeonHudBar()` trên nhịp tick kế tiếp xóa mất `#unifiedEventBanner` thông báo vừa hiện.
- **Khắc phục tận gốc:**
  - Áp dụng trực tiếp **`database/migration_031_dungeon_timeout_and_batch_hits.sql`** lên Supabase Live (`iogyrqqdibtstzsltgny`, 0 câu lệnh `DROP`/`DELETE`/`TRUNCATE`), nâng cấp đồng bộ cả 5 hàm `rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action`, `rpc_dungeon_claim_chest`, `rpc_dungeon_room_snapshot`, `rpc_dungeon_step_ai`: hết giờ tự động chuyển `status = 'expired'`, từ chối mọi sát thương/mở rương/vào lại, trả `{ ok: false, expired: true, force_exit: true, reason: 'DUNGEON_TIMEOUT', remaining_sec: 0 }`.
  - Phía Client (`js/systems/serverDungeonSync.js`, `js/systems/dungeonEngine.js`, `js/core/game.js`): bổ sung `isDungeonTimeoutPayload()`, `forceExitDungeonOnTimeout(G)` với cờ chống gọi lặp `G._dungeonExiting`, lắng nghe đồng thời cả đồng hồ máy chủ (`computeAuthoritativeRemainingSec <= 0`), cả 5 RPC response lẫn Postgres change; dừng sạch timer/AI/batch, đưa người chơi về Thiên Thành `(300, 390)` và giữ hiển thị banner `⏰ Hết thời gian Bí Cảnh — đã tự động truyền tống về Thiên Thành!`.

### 1.2. Sửa Dứt Điểm Lỗi Đánh Thường Nhiều Phát Mới Tính 1 Damage (4 Nguyên Nhân Cộng Hưởng)
- **RC-A (`serverDungeonSync.js`):** `rpc_dungeon_step_ai` tăng `state_seq` mỗi ~210ms khiến phản hồi `rpc_dungeon_apply_action` đến muộn 50ms có `incomingSeq < _localStateSeq` bị loại bỏ âm thầm toàn bộ damage + số nổi.
  - **Sửa:** Không bao giờ drop kết quả hành động cục bộ (`!fromBroadcast && Array.isArray(payload.updatedEntities)`), luôn cập nhật `_serverConfirmedHp` đơn điệu giảm.
- **RC-B (`serverDungeonSync.js` + `migration_031`):** Hàng đợi hit không gom micro-batch, không phản hồi hình ảnh ngay, và bị `step_ai`/`room_snapshot` kéo ngược HP quái tăng trở lại trong lúc RPC đang bay.
  - **Sửa:** Micro-Batch Queue `165ms` gom tối đa 8 đòn/mục tiêu (`hitCount: 1..8`) lên PostgreSQL với trần chống hack DPS theo từng hit; phản hồi số sát thương & trừ HP tức thì kèm **Anti-HP-Rollback Guard** (`_pendingDmgByEntity` + `_inFlightDmgByEntity`). Giãn nhịp AI tick `210ms → 260ms` giảm tranh chấp khóa `FOR UPDATE`.
- **RC-C (`combat.js` & `game.js`):** Đánh cận chiến áp sát trượt góc `atan2` ở khoảng cách sát thân, và đạn tầm xa tốc độ cao (`500–620px/s`) xuyên qua quái mỏng do chỉ kiểm tra điểm cuối.
  - **Sửa:** Mở rộng vùng áp sát `pointBlank = dist <= e.r + 36` và dùng kiểm tra khoảng cách điểm tới đoạn thẳng `(prevBx, prevBy) → (b.x, b.y)` cho toàn bộ đạn người chơi (`<= e.r + b.r + 4`).
- **RC-D (`game.js`):** Quái thường ngoài Boss có `gq` (Cương Khí) tự hồi nuốt sát thương đòn đánh thường đầu tiên về `1`.
  - **Sửa:** Quái PvE thường không bị Cương Khí nuốt sát thương xuống `1` (giữ sàn `>= 85%` sát thương sau giáp; giữ nguyên cơ chế Cương Khí cho Boss, Tinh Anh, Lôi Đài và Người Chơi).

### 1.3. Quét Sạch 100% Key Tiếng Anh Thô & Viết Tắt Toàn Game
- Tạo nguồn chuẩn duy nhất **`js/config/statLabels.js`** (`STAT_LABEL_MAP`, `getFullStatLabel`, `formatSignedStatValue`, `getMaterialFullName`):
  - `magicPen` → `Xuyên Kháng Ma Pháp`, `armorPen`/`physPen` → `Xuyên Giáp Vật Lý`, `manaSteal` → `Hút Nội Năng`, `lifeSteal` → `Hút Sinh Mệnh`, `crit` → `Tỉ Lệ Chí Mạng` (đưa `%` sang giá trị `+21.5% → +22.4%`), `critDmg` → `Sát Thương Chí Mạng`, `enhance_stone` → `Đá Cường Hóa`, `beast_core` → `Yêu Đan Hồn Thú`.
  - **Bảo toàn 100% số dòng chỉ số của Lò Rèn** (giữ nguyên cả 2 dòng `Sức Mạnh Ma Pháp` trên vũ khí phép, không gộp/xóa).
- Làm sạch toàn bộ viết tắt: `+5 Đá (75 Hạ)` → `+5 Đá Cường Hóa (75 Linh Thạch Hạ Phẩm)`, `+1 Bùa (4 Thượng)` → `+1 Bùa Bảo Hộ (4 Linh Thạch Thượng Phẩm)`, `Đúc Vũ Khí` / `Đúc Giáp` hiển thị đầy đủ, `KC` → `Kim Cương` (`mounts.js`, `shopBag.js`), `◀ N.Vụ` → `◀ Nhiệm Vụ` (`pcRightHudDock.js`), `Giá TT:` → `Giá Thị Trường:` & `<option>Linh Thạch Hạ Phẩm / Thượng Phẩm</option>` (`tradeUI.js`, `directTradeUI.js`), `ST` / `ng` / `15p` (`dungeonUI.js`), `Đá CH` (`serverDungeonSync.js`), và toàn bộ `LT` → `Linh Thạch Hạ Phẩm` trên 16 module popup (`arena.js`, `auctionHouse.js`, `chatUI.js`, `commissionBoard.js`, `discipleMastery.js`, `dungeon.js`, `familySystem.js`, `farming.js`, `homestead.js`, `lifeSkills.js`, `npcPersonality.js`, `openWorldSect.js`, `relationship.js`, `sectSystem.js`, `stallSystem.js`, `teleport.js`).

### 1.4. Nâng Chiều Cao & Cân Lại Tỷ Lệ Giao Diện Lò Rèn (`css/ui-pages.css`, `js/systems/forging.js`)
- **PC (`1280×720`):** Kích thước `.ui-page[data-page-id="forge"]` là **`1080×634`** (`width: min(92vw, 1080px); height: min(88vh, 760px); min-height: 600px;`, tỷ lệ `1.70`), header 1 hàng duy nhất, phụ đề hiện đầy đủ không bị cắt `...`, ghim cố định nút `🔨 ĐẬP CƯỜNG HÓA (+X)` luôn nhìn thấy không cần cuộn, 5+ thẻ trang bị rõ ràng, toàn bộ nút mua/đúc bố cục 2 dòng gọn gàng.
- **Mobile ngang (`800×360`):** Giữ bố cục 3 cột cân đối (`768×338`, `overflowX: false`), không vỡ lưới, không đè chữ.

## 2. Kết Quả Kiểm Định Tự Động & Chrome CDP Thực Tế (`[Đã xác minh]`)
- `tests/dungeon_timeout_hitreg_labels_and_forge_ui.test.mjs`: **PASS 100%** (0 Console / 0 Page / 0 HTTP 4xx–5xx):
  - **Test #1 (Timeout Kick):** Đá tự động về Thiên Thành `(300, 390)` trong **`82ms`**, banner `⏰ Hết thời gian Bí Cảnh — đã tự động truyền tống về Thiên Thành!` hiển thị rõ, `#dungeonHudBar` ẩn sạch.
  - **Test #2 (Hit-Reg):** Cận chiến áp sát ngoài đại lục **`8/8`** (`1.431–4.320` sát thương/đòn); Bí Cảnh live PostgreSQL **`8/8`** đòn tụt HP + nổi số ngay lập tức, chốt trên server chỉ tốn **`2` RPC**, **`0`** lần hồi máu ngược.
  - **Test #3 (Nhãn Tiếng Việt):** **`8/8`** dòng chỉ số Lò Rèn bảo toàn (đủ 2 dòng `Sức Mạnh Ma Pháp`), **`0`** key tiếng Anh thô & **`0`** viết tắt trên cả 7 cửa sổ (Lò Rèn, Túi Đồ, Nhân Vật, Cửa Hàng, Thú Cưỡi, Chợ, Sảnh Bí Cảnh).
  - **Test #4 (Tỷ lệ Lò Rèn):** PC `1080×634` (`1.70`), Mobile `768×338` (`overflowX: false`), đã kiểm tra trực quan 3 ảnh chụp Chrome CDP.
- Hồi quy `tests/dungeon_stones_20pct_loot_and_popup_scroll_audit.test.mjs` & `tests/unique_156_normal_equip_and_misc_icons_audit.test.mjs`: **PASS 100%** (636/636 icon sạch, 0 nhảy đầu trang, 0 lỗi mạng).
- Kiểm tra cú pháp `node --check`: **144/144 file PASS (0 lỗi)**.
