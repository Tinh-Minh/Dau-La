# SỔ ĐĂNG KÝ LỖI TỔNG KIỂM TOÁN ĐỘC LẬP (`MASTER_BUG_AUDIT_REGISTER.md`)

- **Phạm vi:** Kiểm toán chủ động toàn diện (Fresh Blind Audit — **0 dòng mã sản phẩm bị sửa**).
- **Mốc mã nguồn:** Nhánh `main` · Commit `3600959` (`v2.16.17`) · Supabase Live (`iogyrqqdibtstzsltgny`).
- **Tài liệu phạm vi đi kèm:** [AUDIT_COVERAGE_MANIFEST.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/AUDIT_COVERAGE_MANIFEST.md)
- **Thống kê lỗi xác minh được (0 cảnh báo giả):**
  - **`P0` (Chí mạng / Mất dữ liệu / Hỏng tiến trình / Lỗ hổng lớn):** **5 lỗi** (`BUG-001` → `BUG-005`)
  - **`P1` (Hỏng logic lõi / Vỡ UI nghiêm trọng / Sai luật thiết kế):** **9 lỗi** (`BUG-006` → `BUG-014`)
  - **`P2` (UI đè nhau / Mobile touch / Ngôn ngữ / Bảo mật DB / Leak):** **6 lỗi** (`BUG-015` → `BUG-020`)
  - **`P3` (Mã chết / Tinh chỉnh nhỏ):** **4 lỗi** (`BUG-021` → `BUG-024`)
  - **Tổng cộng:** **24 lỗi thật đã xác minh bằng bằng chứng cụ thể**.

---

## Bảng Độ Phủ Kiểm Toán (`Coverage Summary`)

| Mặt trận | Đã kiểm / Tổng | Phương pháp & Kết quả tóm tắt |
| --- | --- | --- |
| **Front A — Tĩnh, Import/Export, Asset 404, SW** | `147/147` JS, `10/10` CSS, `2/2` HTML, `sw.js` | `[RUNTIME]` `node --check`: **0 lỗi cú pháp**, **0 import thiếu**, **0 export thiếu**, **0 asset tĩnh 404**. Phát hiện `1` module chết + `1` nhánh `/live-release.json` chết. |
| **Front B — Giao diện & Responsive 5 Viewport** | `27` màn hình × `5` viewport (`50` ảnh chụp) | `[RUNTIME]` Chrome CDP (`1280×720`, `1366×768`, `844×390`, `800×360`, `390×844`): **0 lỗi Console**, **0 PageError**, **0 HTTP 4xx/5xx**, **0 ảnh vỡ**; phát hiện **8 nhóm lỗi UI/vỡ layout/đè nút thật** (đã tự soi ảnh trực tiếp). |
| **Front C — Ngôn ngữ Tiếng Việt & Đơn Mệnh Giá** | `147` JS tĩnh + `27` màn hình `innerText` runtime | `[RUNTIME]` + `[STATIC]` Phát hiện sót viết tắt (`MP`, `CD`, `HP`, `Lv.`, `LT`, `ĐH:`, `SM`, `NL`, `B1`), chữ Anh (`cone`, `M`), đơn vị `px` (`185px`, `120px`, `194 px/giây`) và **5 nguồn vi phạm đơn mệnh giá Linh Thạch**. |
| **Front D — Toán học, 23 Phái & Monte Carlo** | `23` phái × `5` mốc cấp + `10.000` mẫu/hệ thống | `[RUNTIME]` Tỷ lệ rơi đồ (`20.33%`, nguyên liệu `90.75%`), Linh Thạch quái (`30.70%`), Mỏ (`92.58%` 2–3 / `7.42%` 4–10), Kim Cương Boss (`20.41%` / `0%` rương tầng), Cường hóa +7 (`40.58%`), Luyện Đan (`8.25%` vs `70.60%`), Treo Thưởng & Hằng Ngày (`5.000` hạt giống, `0` trùng) đều **ĐẠT**. Phát hiện **`cuubaoluuly` Cấp 1 dính tie-breaker Vật Lý**. |
| **Front E — Luồng nghiệp vụ, Concurrency, Scroll** | `6` popup kiểm `scrollTop` & `MutationObserver` + đọc mã async | `[RUNTIME]` `hub_bag`, `hub_forging`, `hub_alchemy`, `trade_shop`: **0 mutation/0 nhảy scroll**. Phát hiện **Async Modal Hijack** nghiêm trọng trong `openArenaModal`. |
| **Front F — Bảo mật, Chống Cheat & Supabase Live** | `31/31` bảng, `35/35` RLS, `29/95` RPC soi SQL body, `2` Advisors | `[RUNTIME]` Soi trực tiếp PostgreSQL Live `iogyrqqdibtstzsltgny`: phát hiện **5 lỗi `P0`** (`Lv > 108` bị chặn lưu, `gs.data` làm rơi Khô Lâu `0%`, 1-shot World Boss, `rpc_save_game` vượt khóa 1 thiết bị & bơm tiền, 5 RPC Chợ hỏng đa ô nhân vật) + **3 lỗi `P1/P2`**. |
| **Front G — Hiệu năng & Rò rỉ tài nguyên** | `147/147` JS + `2.8s` `MutationObserver` | `[STATIC]` + `[RUNTIME]` **0 `shadowBlur`** trong `js/render/`. Phát hiện `initChatUI` chưa chặn gọi lặp `setInterval` & global listeners. |
| **Hạng mục `CHƯA KIỂM`** | 6 hạng mục | Ghi rõ từng hạng mục & lý do tại Mục 5 của [AUDIT_COVERAGE_MANIFEST.md](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/AUDIT_COVERAGE_MANIFEST.md). |

---

## NHÓM `P0` — CHÍ MẠNG / MẤT DỮ LIỆU / HỎNG TIẾN TRÌNH / LỖ HỔNG NGHIÊM TRỌNG

### `BUG-001` · **`P0`** — Chặn lưu Cloud & gắn cờ gian lận mọi nhân vật đạt Cấp `109–112`
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Ảnh hưởng cả PC & Mobile).
- **Vị trí chính xác:** Supabase Live RPC `public.smart_save_player` và `public.rpc_save_game` (`database/migration_002_smart_save_security.sql`, `database/migration_025_guard_slot_class_integrity.sql`).
- **Bằng chứng:** `[RUNTIME]` Truy vấn `pg_get_functiondef` trên Live `iogyrqqdibtstzsltgny`:
  - `public.smart_save_player`: `IF v_new_lv < 1 OR v_new_lv > 108 ... RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', ...)` đồng thời chèn bản ghi vào `public.cheat_flags` (`INVALID_BOUNDS`).
  - `public.rpc_save_game`: `v_lv := greatest(1, least(108, ...))`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Nhân vật lên Cấp `109` → `112` (16 Đại Cảnh Giới × 7 Tầng = `MAX_LV = 112` từ `v2.16.0`) rồi kích hoạt autosave (`smart_save_player`).
  - *Kỳ vọng:* Lưu thành công Cấp `109–112` lên `public.game_saves`.
  - *Thực tế:* Server từ chối lưu (`SANITY_REJECTED`), gắn cờ gian lận oan cho người chơi và làm mất toàn bộ tiến trình sau Cấp `108` khi F5.
- **Nguyên nhân gốc & Phương án sửa gọn:** `v2.16.0` nâng `MAX_LV` trên Client từ `108` lên `112` (`js/config/constants.js`) nhưng chưa cập nhật cận trên `108 → 112` trong `smart_save_player` và `rpc_save_game`. Sửa bằng 1 migration `CREATE OR REPLACE FUNCTION` nâng ngưỡng kiểm tra `> 112` (và kiểm tra `CHECK` constraint cột `level` nếu có).

---

### `BUG-002` · **`P0`** — Kỹ năng cực hiếm `Triệu Hồi Khô Lâu` có tỷ lệ rơi thực tế `0.000%` vì lỗi cột `gs.data`
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Ảnh hưởng cả PC & Mobile).
- **Vị trí chính xác:** Supabase Live RPC `public.rpc_roll_dungeon_rare_skill` (`database/migration_016_rare_skeleton_skill_drop.sql`) và điểm gọi trong `public.rpc_dungeon_claim_chest`.
- **Bằng chứng:** `[RUNTIME]` Truy vấn `pg_get_functiondef('public.rpc_roll_dungeon_rare_skill')` và `information_schema.columns` của `public.game_saves` trên Live:
  - Trong nhánh `IF v_hit THEN` (khi `random() < 0.001`), hàm chạy `SELECT COALESCE(NULLIF(btrim(gs.data->'P'->>'name'), ''), ...) FROM public.game_saves gs`.
  - Bảng `public.game_saves` thực tế **không có cột `data`** (tên cột JSONB thật là **`save_payload`**).
  - Trong `public.rpc_dungeon_claim_chest`, lời gọi được bọc `BEGIN v_rare_drop := public.rpc_roll_dungeon_rare_skill(...); EXCEPTION WHEN others THEN v_rare_drop := NULL; END;`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Mở Rương Boss Bí Cảnh Bậc 4–5 và trúng xác suất `0.1%` (`v_hit = true`).
  - *Kỳ vọng:* Ghi nhận vào `rare_skill_drops`, cập nhật `rare_skill_roll_log.dropped = true`, trả về `itemId: 'skill_book_summon_skeleton'`.
  - *Thực tế:* PostgreSQL ném lỗi `42703: column gs.data does not exist`, bị khối `EXCEPTION WHEN others` nuốt lặng lẽ và trả `v_rare_drop = NULL` — **không một người chơi nào có thể nhặt được `Triệu Hồi Khô Lâu` trên bản Live!**
- **Nguyên nhân gốc & Phương án sửa gọn:** Nhầm tên cột `gs.data` thay vì `gs.save_payload` khi viết `migration_016`. Sửa `gs.data` → `gs.save_payload` (ưu tiên đọc theo `activeSlot` hoặc `character_name`) bằng `CREATE OR REPLACE FUNCTION public.rpc_roll_dungeon_rare_skill`, và bổ sung test gọi ép nhánh `v_hit`.

---

### `BUG-003` · **`P0`** — Lỗ hổng hạ gục Boss Thế Giới trong 1 đòn (`rpc_world_apply_hit`) & 2 đòn Boss Bí Cảnh (`rpc_dungeon_apply_action`)
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Chống gian lận Server-Authoritative).
- **Vị trí chính xác:** Supabase Live RPC `public.rpc_world_apply_hit` và `public.rpc_dungeon_apply_action`.
- **Bằng chứng:** `[RUNTIME]` Soi SQL thật trên Live:
  - `rpc_world_apply_hit`: `v_valid_dmg := GREATEST(1, LEAST(GREATEST(1, COALESCE(p_damage, 1)), GREATEST(500000::bigint, v_ent.max_hp)));`
  - `rpc_dungeon_apply_action`: `v_valid_dmg := GREATEST(1, LEAST(p_damage, GREATEST(250000 * v_hits, floor(v_ent.max_hp * 0.90)::bigint)));`
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Client gửi trực tiếp `POST /rest/v1/rpc/rpc_world_apply_hit` với `p_damage = 999999999`.
  - *Kỳ vọng:* Server chặn trần sát thương dựa trên chỉ số thật của nhân vật từ `game_saves` (cấp độ, lực công, giới hạn tốc độ đánh).
  - *Thực tế:* Vì trần là `GREATEST(500000, v_ent.max_hp)`, 1 request duy nhất gây đúng `v_ent.max_hp` sát thương và **1-shot mọi Boss Thế Giới**; tương tự chỉ cần 2 request là hạ Boss Bí Cảnh.
- **Nguyên nhân gốc & Phương án sửa gọn:** Trần sát thương đặt theo `max_hp` của Boss thay vì theo cấp độ / sức mạnh của người chơi trong `game_saves`. Sửa bằng cách đọc cấp độ & chỉ số từ `game_saves` để tính trần sát thương hợp lệ mỗi hit + kiểm tra cooldown / tốc độ gọi RPC.

---

### `BUG-004` · **`P0`** — `rpc_save_game` công khai vượt khóa 1 thiết bị (`SESSION_REPLACED`) và cho phép bơm tiền/Kim Cương
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Bảo mật & Chống gian lận).
- **Vị trí chính xác:** Supabase Live RPC `public.rpc_save_game` (và `js/services/supabaseCloud.js`).
- **Bằng chứng:** `[RUNTIME]` Soi SQL thật trên Live:
  - Hàm `public.rpc_save_game(p_token, p_payload, ...)` chạy `SECURITY DEFINER`, **không kiểm tra `p_session_token`**, **không kiểm tra `save_revision`**, **không kiểm tra khóa môn phái đa ô (`slots`)**, và cho phép chênh lệch tiền/Kim Cương khổng lồ mỗi lần ghi (`+2.500.000` Linh Thạch / `+50.000` Kim Cương).
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Gọi trực tiếp `/rest/v1/rpc/rpc_save_game` với token tài khoản đang đăng nhập và payload sửa tay `gold` + `spiritCrystal` + `bag`.
  - *Kỳ vọng:* Mọi thao tác lưu phải đi qua `smart_save_player` có kiểm tra `session_token`, `save_revision` và giới hạn biến động hợp lệ; không tồn tại cửa hậu ghi đè `game_saves`.
  - *Thực tế:* Có thể bơm tiền/đồ và ghi đè save từ thiết bị đã bị đá phiên.
- **Nguyên nhân gốc & Phương án sửa gọn:** Hàm lưu cũ còn tồn tại song song với `smart_save_player`. Chuyển `rpc_save_game` sang trả lỗi `DEPRECATED_USE_SMART_SAVE` (hoặc ủy quyền bắt buộc qua kiểm tra `session_token` + `save_revision` + chống bơm tiền nghiêm ngặt) và gỡ mọi fallback gọi `rpc_save_game` ở client.

---

### `BUG-005` · **`P0`** — Toàn bộ 5 RPC Chợ Tự Do hỏng với tài khoản chơi Ô nhân vật 2 / 3 (mất tiền bán & lệch túi đồ)
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Đa ô nhân vật & Kinh tế).
- **Vị trí chính xác:** Live RPCs `rpc_market_create_listing`, `rpc_market_buy_listing`, `rpc_market_buy_listing_safe`, `rpc_market_cancel_listing`, `rpc_market_claim_payouts` + `js/services/supabaseCloud.js:446`.
- **Bằng chứng:** `[RUNTIME]` Soi SQL thật trên Live:
  - Cả 5 RPC đều truy cập cứng `save_payload->'P'->'bag'` và `save_payload->'P'->'gold'` (tức Ô 0 gốc) thay vì phân giải `slots[activeSlot].P` (như cách `app_private.exec_trade_confirm_core` đã làm đúng).
  - `rpc_market_create_listing`, `rpc_market_buy_listing`, `rpc_market_cancel_listing`, `rpc_market_claim_payouts` **không tăng `save_revision`**, gây lỗi `REVISION_CONFLICT` ở lần autosave tiếp theo.
  - `rpc_market_buy_listing` (vẫn là fallback trong `supabaseCloud.js:446`) còn nhận thẳng `p_buyer_gold` từ Client và không kiểm tra `MAX_BAG = 125` hay `session_token`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Đăng nhập nhân vật ở Ô 2/3, đăng bán hoặc nhận tiền bán (`claimPayouts`) trên Chợ Tự Do.
  - *Kỳ vọng:* Đọc/ghi đúng túi đồ và số dư của nhân vật ở `activeSlot`, tăng `save_revision`, giữ giới hạn `125` ô túi.
  - *Thực tế:* Không tìm thấy vật phẩm trong túi Ô 0 khi đăng bán, hoặc cộng tiền bán vào Ô 0 rồi bị autosave Ô 2/3 ghi đè làm **bốc hơi tiền bán**.
- **Nguyên nhân gốc & Phương án sửa gọn:** Các RPC Chợ viết trước khi nâng cấp cấu trúc 3 ô (`slots[0..2]`). Tái sử dụng trực tiếp 2 helper đã có sẵn trên Live (`app_private.resolve_save_slot_player` và `app_private.write_save_slot_player`), tăng `save_revision`, kiểm tra `session_token` + `MAX_BAG <= 125`, và vô hiệu hóa hàm cũ `rpc_market_buy_listing`.

---

## NHÓM `P1` — HỎNG LOGIC LÕI / VỠ GIAO DIỆN NGHIÊM TRỌNG / VI PHẠM LUẬT THIẾT KẾ

### `BUG-006` · **`P1`** — Tab `Rèn Pháp Bảo` trên Mobile Landscape xẹp hoàn toàn danh sách trang bị về `0px`
- **Mặt trận & Nền tảng:** Front B & E (Mobile Landscape `800×360` và `844×390`).
- **Vị trí chính xác:** `js/systems/forging.js` kết hợp `css/mobile-popups.css` / `css/personal-hub-unified.css`.
- **Bằng chứng:** `[RUNTIME]` Ảnh chụp thật `tmp_audit_shots/audit_mob_800x360_hub_forging.png` + log DOM overlap (`hub_forging` báo 7–8 cặp nút chồng nhau diện tích `4.875–11.238 px²`).
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Mở game ở viewport Mobile ngang `800×360` hoặc `844×390` → Mở `Trung Tâm Nhân Vật` → bấm tab `Rèn Pháp Bảo`.
  - *Kỳ vọng:* Người chơi thấy và cuộn được danh sách `Chọn Trang Bị (24)`, xem bảng tỷ lệ cường hóa và bấm được các nút `Đập Cường Hóa`, `Đúc Vũ Khí`, `Đúc Giáp`.
  - *Thực tế:* Khung `Chọn Trang Bị (24)` bị xẹp sạch phần danh sách (chỉ còn 2 nút `+5 Đá Cường Hóa` và `+1 Bùa Bảo Hộ` đè lên vùng danh sách); khung `Tỷ Lệ & Bùa Bảo Hộ` bên dưới ẩn hết bảng tỷ lệ và cắt cụt nút `Đúc Vũ Khí` chỉ còn viền xanh `2px`.
- **Nguyên nhân gốc & Phương án sửa gọn:** Khi chuyển `Rèn Pháp Bảo` vào `PersonalHubShell` ở `v2.16.17`, grid 3 cột của Lò Rèn không còn chiều cao đủ trên Mobile Landscape (`360px` trừ header + rail ngang 9 tab còn ~`250px`). Trên Mobile Landscape cần chuyển sang bố cục cuộn dọc hoặc tab con (`Chọn Đồ` / `Cường Hóa & Đúc`) với `min-height` hợp lý và không cố định `overflow: hidden` đè lên list.

---

### `BUG-007` · **`P1`** — Async Modal Hijack & Stored XSS trong Lôi Đài (`openArenaModal`)
- **Mặt trận & Nền tảng:** Front E & F (PC & Mobile).
- **Vị trí chính xác:** [js/systems/arena.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/arena.js#L472-L555) (`openArenaModal`).
- **Bằng chứng:** `[RUNTIME]` Trong crawl 5 viewport: sau khi gọi `G.openArena()` rồi mở tiếp `homestead` (PC `1280×720`) hoặc `full_chat` (PC `1366×768`), phản hồi `await arenaService.listFighters()` hoàn tất muộn đã **tự động ghi đè popup đang mở bằng giao diện Lôi Đài** (`audit_pc_1280x720_arena.png` còn kẹt World Map trước khi hijack ở bước sau). `[STATIC]` Dòng `485`, `530–539` nội suy thô `${f.name}`, `${h.player}`, `${h.opponent}`, `${h.winner}` từ Supabase vào `bodyHtml` không qua `escapeHtml`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Mở Lôi Đài rồi bấm nhanh sang Gia Viên / Bản Đồ / Chat trong lúc mạng chậm 300ms.
  - *Kỳ vọng:* Phản hồi cũ của Lôi Đài phải bị hủy nếu `pageNavToken` đã đổi; mọi tên người chơi từ DB phải được `escapeHtml`.
  - *Thực tế:* Popup Lôi Đài tự nhảy đè cướp màn hình cửa sổ khác; có rủi ro XSS nếu tên đấu sĩ chứa thẻ HTML.
- **Nguyên nhân gốc & Phương án sửa gọn:** Ghi `const navTok = bumpPageNavToken();` trước `await`, kiểm tra `if (getPageNavToken() !== navTok) return;` sau `await` trước khi gọi `openPage`, đồng thời bọc `escapeHtml(...)` cho toàn bộ trường tên đấu sĩ & lịch sử trận.

---

### `BUG-008` · **`P1`** — Cửa sổ `Bản Đồ Đại Lục` gắn nhầm thanh 9 tab Nhân Vật vào header gây cắt tiêu đề & đè nút `✕`
- **Mặt trận & Nền tảng:** Front B (PC & Mobile).
- **Vị trí chính xác:** [js/render/worldMap.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/worldMap.js#L1342-L1354).
- **Bằng chứng:** `[RUNTIME]` Ảnh chụp thật `tmp_audit_shots/audit_pc_1280x720_world_map.png` + log DOM overlap (`{"a":"⚡ Đột Phá","b":"✕","area":272}`, `{"a":"⚙️ Cài Đặt","b":"✕","area":403}` trên PC và `area: 896` trên Mobile).
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Mở `Bản Đồ Đại Lục` (`M` hoặc nút Bản Đồ).
  - *Kỳ vọng:* Thanh tiêu đề chỉ hiện tên `Bản Đồ Đại Lục & Thánh Thiên Giới`, tài sản và nút `✕` gọn gàng.
  - *Thực tế:* `worldMap.js:1348` truyền `tabs: getCharacterNavTabs(G.P)` (9 tab `Bối Bao · Kho Đồ · ... · Cài Đặt`) vào header hẹp khiến tiêu đề bị cắt, xuất hiện thanh cuộn ngang xấu trong header và nút tab tràn đè nút đóng `✕`.
- **Nguyên nhân gốc & Phương án sửa gọn:** `getCharacterNavTabs` tăng từ 7 lên 9 tab ở `v2.16.17`, trong khi Bản Đồ là cửa sổ độc lập không nằm trong `PersonalHubShell`. Gỡ `tabs: getCharacterNavTabs(G.P)` khỏi `openWorldMapModal` (để `tabs: []`).

---

### `BUG-009` · **`P1`** — Vi phạm luật Đơn Mệnh Giá Linh Thạch tại 5 hệ thống (Đan Lô, Công Thức Đan, Gia Viên, Nông Trại, Sơn Môn SQL)
- **Mặt trận & Nền tảng:** Front C & D (PC, Mobile & Backend Supabase).
- **Vị trí chính xác:**
  1. [js/config/furnaces.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/config/furnaces.js#L29-L550): 14/32 Đan Lô có `basePrice` pha tạp (`260, 280, 310, 320, 340, 350, 360, 380, 390, 420, 1550, 1650, 1750, 1850`).
  2. [js/systems/alchemy.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/alchemy.js#L182-L210): phí luyện đan `gold: 160, 360` và `basePrice: 120, 210`.
  3. [js/systems/homestead.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/homestead.js#L20-L95): Đất Cấp 1 (`350`), Nhà Cấp 2 (`750`), 3 đồ trang trí (`120, 150, 180`), và trừ tiền bằng `P.gold -= cost` không đi qua `spendCanonicalGold`.
  4. `js/systems/farming.js`: 2 hạt giống `ice_lotus` (`110`), `phoenix_grass` (`185`).
  5. Supabase Live SQL: `rpc_sect_upgrade_and_harvest_facility` (`v_lv * 550`), `rpc_sect_upgrade_territory` (`gate_repair` `>= 250`, công trình `(v_cur_lv + 1) * 750`).
- **Bằng chứng:** `[RUNTIME]` `tmp_audit_shots/audit_pc_1280x720_hub_alchemy.png` hiển thị rõ 16 chuỗi pha tạp (VD `Mua: 2 Linh Thạch Thượng Phẩm · 80 Linh Thạch Hạ Phẩm`, `1 Linh Thạch Thượng Phẩm · 60 Linh Thạch Hạ Phẩm`); và JSON từ `scripts/blind_static_and_math_audit.mjs` (`mixedDenomConfigs`).
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Kỳ vọng:* Mọi giá mua/bán/nâng cấp phải đúng 1 mệnh giá (`1..99` Hạ Phẩm HOẶC bội số tròn của `100` tức `N` Thượng Phẩm).
  - *Thực tế:* 21 cấu hình sản phẩm/công trình và 2 RPC Sơn Môn đang dùng giá lẻ trên `100` làm hiển thị đồng thời cả 2 mệnh giá.
- **Nguyên nhân gốc & Phương án sửa gọn:** Đợt `v2.16.16` chỉ chuẩn hóa nhiệm vụ, rương và shop chính mà bỏ sót 5 bảng giá trên. Làm tròn các mốc giá trên về bội `100` (hoặc `< 100` Hạ Phẩm) và đổi `homestead.js` sang gọi `spendCanonicalGold` + `formatPriceOrReward`.

---

### `BUG-010` · **`P1`** — Phái Phép `Cửu Bảo Lưu Ly Tháp` ở Cấp 1 đánh ra sát thương Vật Lý do lỗi tie-breaker
- **Mặt trận & Nền tảng:** Front D (Toán học 23 Phái · PC & Mobile).
- **Vị trí chính xác:** `js/entities/player.js` (`recalcStats` và `resolveAdaptiveDamageChannel`).
- **Bằng chứng:** `[RUNTIME]` `scripts/blind_static_and_math_audit.mjs`: ở `lv = 1`, `cuubaoluuly` có `physPower = 18`, `magicPower = 18`, và `resolveAdaptiveDamageChannel(P)` trả về `damageType: "physical"`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Tạo mới nhân vật phái `Cửu Bảo Lưu Ly Tháp` (`cuubaoluuly`) ở Cấp 1 chưa mặc đồ.
  - *Kỳ vọng:* Thuộc nhóm Pháp Sư/Hỗ Trợ Ma Pháp (`damageType === 'magic'`).
  - *Thực tế:* Vì `physPower === magicPower === 18`, điều kiện so sánh hòa ưu tiên Vật Lý nên Cấp 1 gây sát thương Vật Lý; sang Cấp 2+ mới chuyển sang Ma Pháp.
- **Nguyên nhân gốc & Phương án sửa gọn:** Khi `physPower === magicPower`, `resolveAdaptiveDamageChannel(P)` không kiểm tra hệ gốc của môn phái (`faction.primaryDamageType` / `damageChannel`). Sửa nhánh hòa ưu tiên theo hệ mặc định của môn phái.

---

### `BUG-011` · **`P1`** — Nâng cấp Quy Mô Sơn Môn (`sect_level`) làm thu nhỏ bán kính lãnh địa từ `1400` xuống `860`
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Hệ thống Sơn Môn).
- **Vị trí chính xác:** Supabase Live RPC `public.rpc_sect_upgrade_territory` (nhánh `WHEN 'sect_level'`).
- **Bằng chứng:** `[RUNTIME]` Soi SQL Live:
  - `rpc_sect_claim_land` tạo Sơn Môn với `v_radius := GREATEST(620, LEAST(1800, COALESCE(p_radius, 1400)))` (mặc định `1400`).
  - `rpc_sect_upgrade_territory` cập nhật `radius = LEAST(860, radius + 45)`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Lập Sơn Môn mới (`radius = 1400`) rồi bấm nâng cấp Quy Mô Sơn Môn lên Cấp 2.
  - *Kỳ vọng:* Bán kính tăng lên (`1445` → tối đa `1800`).
  - *Thực tế:* Bị kẹp ngược xuống `860` làm co rút lãnh địa và lệch khung công trình 4 tầng (`2200×2800`).
- **Nguyên nhân gốc & Phương án sửa gọn:** Hằng số trần cũ `860` từ bản Sơn Môn 1 tầng chưa được cập nhật lên `1800` khi mở rộng Sơn Môn 4 tầng. Đổi `LEAST(860, radius + 45)` → `LEAST(1800, radius + 80)` bằng `CREATE OR REPLACE FUNCTION`.

---

### `BUG-012` · **`P1`** — `rpc_arena_record_match` tin tưởng kết quả/tiền thưởng từ Client & `market_listings` lộ đơn đã bán/hủy
- **Mặt trận & Nền tảng:** Front F (Backend Supabase · Bảo mật & RLS).
- **Vị trí chính xác:** Supabase Live RPC `public.rpc_arena_record_match` và bảng `public.market_listings` (policy `public_read_market`).
- **Bằng chứng:** `[RUNTIME]` Soi `pg_get_functiondef` và `pg_policies` trên Live:
  - `rpc_arena_record_match` ghi thẳng `p_winner`, `p_wager`, `p_payout` từ Client vào `arena_matches` và tăng `wins` không xác thực trận.
  - `public.market_listings` có đồng thời `market_listings_public_read` (`status = 'active'`) VÀ `public_read_market` (`qual = true`). Trong PostgreSQL, 2 policy `PERMISSIVE` ghép bằng toán tử `OR`, nên `true` vô hiệu hóa điều kiện `status = 'active'`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Kỳ vọng:* `anon` chỉ đọc được tin đăng `status = 'active'`; bảng thành tích Lôi Đài không cho phép Client tự bơm số trận thắng / payout giả.
  - *Thực tế:* Query REST vào `market_listings` trả về cả đơn `sold` / `cancelled`; gọi thẳng `rpc_arena_record_match` bơm được lịch sử & `wins` vô hạn.
- **Nguyên nhân gốc & Phương án sửa gọn:** Gỡ policy dư `public_read_market` (chỉ giữ `status = 'active'` hoặc `seller_user_id = auth.uid()`) và bổ sung rate-limit + kiểm tra giới hạn cược/thắng trong `rpc_arena_record_match`.

---

### `BUG-013` · **`P1`** — Mobile HUD hiển thị sai `Khinh Công 101%` (lên tới `345%`) thay vì `điểm / tối đa`
- **Mặt trận & Nền tảng:** Front B (Mobile Landscape `800×360` & `844×390`).
- **Vị trí chính xác:** [js/render/hud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/hud.js#L955-L963).
- **Bằng chứng:** `[RUNTIME]` Ảnh chụp thật `tmp_audit_shots/audit_mob_800x360_overworld_hud.png` in rõ **`Khinh Công 101%`** trong bảng máu góc trên trái. Mã nguồn dòng `962`: ``Khinh Công ${Math.floor(kcVal)}%`` trong khi `kcMax` tăng tiến `35 → 345` từ `v2.16.0` (PC HUD ở dòng `1391` đã sửa thành `${Math.floor(kcVal)}/${kcMax} [V]`).
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Đăng nhập nhân vật cấp cao (`khinhCongMax > 100`) trên Mobile để thanh Khinh Công hồi vượt `100`.
  - *Kỳ vọng:* Hiển thị `Khinh Công 101/227` (đồng nhất với PC) hoặc tính đúng phần trăm `Math.round(kcVal / kcMax * 100)%`.
  - *Thực tế:* In trực tiếp số điểm thô kèm dấu `%` thành `101%` → `345%`.
- **Nguyên nhân gốc & Phương án sửa gọn:** Quên cập nhật nhánh vẽ Mobile HUD khi đổi `khinhCongMax` ở `v2.16.0`. Đổi dòng `962` sang `Khinh Công ${Math.floor(kcVal)}/${kcMax}`.

---

### `BUG-014` · **`P1`** — Cắt mất nút thao tác chính ở Đan Lô PC (`GIỮ TĂNG LỬA`) & Tụ Bảo Các Mobile (`Chi Tiết Mặt Hàng`)
- **Mặt trận & Nền tảng:** Front B (PC `1280×720` và Mobile `800×360`).
- **Vị trí chính xác:** `js/systems/alchemy.js` + `css/personal-hub-unified.css`; `js/systems/tradeHubShell.js` + `css/mobile-popups.css`.
- **Bằng chứng:** `[RUNTIME]`
  - `tmp_audit_shots/audit_pc_1280x720_hub_alchemy.png`: nút đỏ `🔥 GIỮ TĂNG LỬA (Space)` ở đáy cột giữa bị cắt ngang mất nửa dưới!
  - `tmp_audit_shots/audit_mob_800x360_trade_shop.png`: hộp mô tả vật phẩm ở cột phải Tụ Bảo Các bị cắt ngang dưới nút `Mua Ngay Vào Bối Bao`, và hàng filter bên trái cắt mất nửa pill thứ 4.
- **Cách tái hiện & Kỳ vọng vs Thực tế:**
  - *Cách tái hiện:* Mở `Đan Lô` trên PC `1280×720` (chưa hoàn thành Khảo Nghiệm Đan Đạo nên hiện thêm khung Khảo Nghiệm + Cảnh báo Chiến Sĩ); hoặc mở `Tụ Bảo Các` trên Mobile `800×360`.
  - *Kỳ vọng:* Toàn bộ nút `GIỮ TĂNG LỬA` và hộp chi tiết sản phẩm nằm gọn trong khung hoặc cuộn được sạch sẽ không bị cắt chữ.
  - *Thực tế:* Nội dung vượt quá chiều cao cố định của cột giữa/phải và bị cắt ngang.
- **Nguyên nhân gốc & Phương án sửa gọn:** Cho cột giữa Đan Lô cuộn dọc `overflow-y: auto` (hoặc thu gọn padding khung Khảo Nghiệm + Cảnh báo) để luôn lộ trọn nút `GIỮ TĂNG LỬA`; trên Mobile Tụ Bảo Các cho vùng mô tả cuộn độc lập (`flex: 1; min-height: 0; overflow-y: auto`) trước thanh nút Mua cố định đáy.

---

## NHÓM `P2` — ĐÈ GIAO DIỆN / MOBILE TOUCH / NGÔN NGỮ / BẢO MẬT DB / RÒ RỈ

### `BUG-015` · **`P2`** — Đè giao diện trên Overworld HUD (Banner Bí Cảnh, thanh Tab Chat PC, tiêu đề Theo Dõi Nhiệm Vụ PC)
- **Mặt trận & Nền tảng:** Front B (PC `1280×720`, `1366×768` & Mobile `800×360`).
- **Vị trí chính xác:** `css/pc-mmorpg-hud.css`, `js/systems/chatUI.js`, `js/systems/pcRightHudDock.js`, `js/systems/notificationBus.js` / banner Bí Cảnh trong `css/style.css`.
- **Bằng chứng:** `[RUNTIME]`
  - `tmp_audit_shots/audit_pc_1280x720_overworld_hud.png` & `tmp_audit_shots/audit_mob_800x360_overworld_hud.png`:
    1. Banner `Bí Cảnh Đang Mở` chui dưới mép phải bảng máu góc trên trái (trên Mobile `800×360` bị che gần hết chỉ ló chữ `2m`).
    2. Thanh tab Chat PC góc dưới trái bị 2 nút `⤢` và `—` đè lên chữ `Hệ Thống` (cụt thành `Hệ Thố`) và che tab `Riêng` (`overlaps: area 140–440`).
    3. Header `Theo dõi Nhiệm Vụ | Hoạt Động` góc phải bị nút `◐` đè lên chữ `Hoạt Động` (`area: 124`).
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Vào Overworld khi có Bí Cảnh đang mở (mặc định luôn có 29–30 cổng mở).
- **Nguyên nhân gốc & Phương án sửa gọn:** Banner Bí Cảnh căn `left: 50%` chưa cộng vùng an toàn bên trái `>= 350px` (PC) / `>= 290px` (Mobile); thanh tab Chat PC có 6 tab + 2 nút điều khiển trên bề rộng hẹp (`flex-shrink` chồng nhau); header Quest Dock thiếu `gap` / `padding-right` cho 2 nút thu gọn.

---

### `BUG-016` · **`P2`** — Tiêu đề `Tương tác` bị đè, cột chữ `Võ Học` bóp dọc, và `Bậc 5` ở 100 Bí Cảnh Mobile bị cắt đôi
- **Mặt trận & Nền tảng:** Front B (PC `1280×720` & Mobile `800×360`).
- **Vị trí chính xác:** `js/systems/playerInteractionUI.js`, `js/systems/skillLoadout.js`, `js/systems/dungeonUI.js`.
- **Bằng chứng:** `[RUNTIME]`
  - `tmp_audit_shots/audit_pc_1280x720_player_interact.png`: 2 pill `2.500 Linh Thạch Thượng Phẩm` & `120 Kim Cương` xuống 2 hàng đè lên chữ `Tương tác: Ẩn Thế Cao Nhân`.
  - `tmp_audit_shots/audit_pc_1280x720_hub_martialArts.png`: Tiêu đề cột giữa bị ép hẹp thành 5 dòng dọc `Kỹ / Năng / Đã / Học / (8/15)` cạnh 3 nút tab xếp chồng.
  - `tmp_audit_shots/audit_mob_800x360_dungeon100.png`: Nút `Bậc 5` trên header bị cắt mất một nửa thành `Bậ`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Mở 3 popup tương ứng.
- **Nguyên nhân gốc & Phương án sửa gọn:** Tắt `resourcesHtml` (truyền `resourcesHtml: ''`) trên popup nhỏ `remotePlayerMenu` vì không cần hiển thị ví tiền khi tương tác người chơi; xếp tiêu đề `Kỹ Năng Đã Học` thành 1 dòng phía trên nhóm 3 nút tab ở `skillLoadout.js`; cho thanh tab bậc trên header 100 Bí Cảnh Mobile `overflow-x: auto` kèm padding phải đủ để thấy trọn `Bậc 5`.

---

### `BUG-017` · **`P2`** — 17 màn hình Mobile Landscape có nút bấm dưới chuẩn `36px` + chồng nút lọc ở `Nhân Vật` & `Đan Lô` Mobile
- **Mặt trận & Nền tảng:** Front B (Mobile Landscape `800×360` & `844×390`).
- **Vị trí chính xác:** `css/mobile-popups.css`, `css/mobile-ui.css`, `js/systems/profileUI.js`, `js/systems/alchemy.js`.
- **Bằng chứng:** `[RUNTIME]` Báo cáo `tmp_audit_shots/full_ui_audit.json` trên cả `mob_800x360` và `mob_844x390`:
  - Tab Chat Mobile cao `18px` (`49×18`); filter pills Bối Bao / Đan Lô / Tụ Bảo Các / Nhiệm Vụ cao `24px`; nút hành động `player_interact` cao `26px`; ô trang bị `29px`.
  - Chồng nút thực tế trên Mobile: `hub_profile` (`+1 / +10 / Max` đè `Tẩy Điểm`), `hub_alchemy` (`Đã học / Chưa học / Tất cả` đè `Mọi bậc / Thường / Cao`), `hub_martialArts` (`◀ / ▶` đè tên chiêu cuối).
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Mở các tab trên ở màn hình điện thoại ngang `800×360` / `844×390`.
- **Nguyên nhân gốc & Phương án sửa gọn:** Nâng `min-height: 32px–36px` cho tab/nút thao tác Mobile và bỏ `height` cố định gây tràn dòng giữa 2 hàng filter của Đan Lô & khối cộng điểm của Nhân Vật.

---

### `BUG-018` · **`P2`** — Còn sót chữ viết tắt, từ tiếng Anh thô & đơn vị `px` lập trình trên 9 popup thực tế
- **Mặt trận & Nền tảng:** Front C (PC & Mobile).
- **Vị trí chính xác:**
  1. `js/systems/skillLoadout.js` (`hub_martialArts`): `MP 12 · CD 3.2s`, `12 NL`, `Giảm 0.8s CD`, `Định vị: cone`, `Tầm chiêu: 185px` (`audit_pc_1280x720_hub_martialArts.png`).
  2. `js/systems/profileUI.js` & `js/config/cultivationTalents.js` (`hub_profile`): `+24% MP, +22% SM Ma Pháp`, `194 px/giây` (`audit_pc_1280x720_hub_profile.png`).
  3. [js/render/worldMap.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/render/worldMap.js#L1218): `Mở (30 LT)` (`audit_pc_1280x720_world_map.png`).
  4. `js/systems/playerInteractionUI.js` & `playerInteractionSystem.js`: `Lv.85`, `ĐH: 45.000`, `HP: 5000 / 5200` (`audit_pc_1280x720_player_interact.png`).
  5. `js/systems/dungeonUI.js` (Mobile): `Quái: Lv.10–21`, `(Lv.23)`, huy hiệu `B1` (`audit_mob_800x360_dungeon100.png`).
  6. `js/systems/cultivation.js`, `js/systems/homestead.js:31`, `js/systems/arena.js:487`: `hồi đầy HP/MP`, `HP: 352`.
  7. `js/systems/openWorldSect.js` & [js/systems/stallSystem.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/stallSystem.js#L487): `cách Sơn Môn khác ≥ 120px`, `Đi xa quá 120px`.
  8. [js/systems/shopBag.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/shopBag.js#L1081): `(15 Hạ/viên)`.
  9. [js/systems/chatUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/chatUI.js#L69-L72): gán cứng `Linh Thạch Hạ Phẩm` cho thẻ rao đồ Chat kể cả món giá Thượng Phẩm (và thiếu `escapeHtml` ở `data-fchatbuy="${c.listingId}"`); [js/core/personalHubShell.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/personalHubShell.js#L44) `fmtNum` in hậu tố tiếng Anh `M`.
- **Bằng chứng:** `[RUNTIME]` 5 ảnh chụp thật + `tmp_audit_shots/full_ui_audit.json` + `[STATIC]` `tmp_audit_shots/static_and_math_audit.json`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Mở từng popup tương ứng; kỳ vọng 100% tiếng Việt đầy đủ, không lộ `px` / `cone` / `MP` / `CD` / `Lv.` / `LT`.
- **Nguyên nhân gốc & Phương án sửa gọn:** Đợt dọn viết tắt trước chưa quét vào nhánh Mobile `dungeonUI.js`, mô tả chiêu `skillLoadout.js`, `cultivationTalents.js`, `worldMap.js`, `playerInteractionSystem.js` và `chatUI.js`. Thay trực tiếp sang chuỗi tiếng Việt chuẩn (`Nội Năng`, `Hồi Chiêu`, `Sinh Mệnh`, `Cấp`, `Linh Thạch Hạ Phẩm`, `Hình nón`, `bước` / `tầm trung`) và dùng `formatSpiritStones(c.price)` + `escapeHtml(c.listingId)` ở `chatUI.js`.

---

### `BUG-019` · **`P2`** — 13 hàm PostgreSQL thiếu `search_path` cố định, 1 bảng thiếu PK & 8 bảng trùng policy SELECT
- **Mặt trận & Nền tảng:** Front F (Backend Supabase Advisors).
- **Vị trí chính xác:** Supabase Live `iogyrqqdibtstzsltgny` (`get_advisors` security & performance):
  - `0011_function_search_path_mutable` (13 hàm): `fn_segment_blocked_by_obstacles`, `fn_move_entity_with_obstacles`, `fn_point_collides_obstacles` và 10 hàm `app_private.*`.
  - `0004_no_primary_key`: bảng `public.dungeon_boss_damage`.
  - `0003_auth_rls_initplan`: bảng `public.character_innate_talents` dùng `auth.uid()` trực tiếp thay vì `(select auth.uid())`.
  - `0006_multiple_permissive_policies`: 8 bảng (`arena_fighters`, `arena_matches`, `market_listings`, `open_world_sects`, `profiles`, `world_chat_messages`, `world_entities`, `world_global_registry`) trùng policy SELECT.
- **Bằng chứng:** `[RUNTIME]` Kết quả trực tiếp từ `supabase_mcp:get_advisors(type='security')` và `get_advisors(type='performance')`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Chạy Supabase Security/Performance Advisor trên Live.
- **Nguyên nhân gốc & Phương án sửa gọn:** Viết 1 migration hardening dùng `ALTER FUNCTION ... SET search_path = public, app_private`, thêm Primary Key cho `dungeon_boss_damage`, bọc `(select auth.uid())` cho `character_innate_talents`, và gộp các policy SELECT thừa (không xóa dữ liệu).

---

### `BUG-020` · **`P2`** — `initChatUI` đăng ký `setInterval(3500)` & global listeners không có cờ chống lặp / `clearInterval`
- **Mặt trận & Nền tảng:** Front G (Hiệu năng & Rò rỉ tài nguyên · PC & Mobile).
- **Vị trí chính xác:** [js/systems/chatUI.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/systems/chatUI.js#L951-L1021).
- **Bằng chứng:** `[STATIC]` Quét `setIntervalWithoutClear` (`scripts/blind_static_and_math_audit.mjs`) và đọc trực tiếp dòng `951–1021`: không có biến `_chatUiInitialized` hay `clearInterval(_chatPollId)` bảo vệ `setInterval(..., 3500)`, `window.addEventListener('keydown'/'online')`, `document.addEventListener('visibilitychange')`, `chatService.subscribe(...)`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Nếu luồng đổi tài khoản / khởi động lại game gọi lại `initChatUI(G)`, mỗi lần sẽ nhân đôi 1 timer poll chat 3.5 giây và 1 listener Enter toàn cục.
- **Nguyên nhân gốc & Phương án sửa gọn:** Thêm cờ idempotent `_chatUiBound` hoặc lưu `_chatPollTimer` + `clearInterval` trước khi tạo timer mới.

---

## NHÓM `P3` — MÃ CHẾT / DỌN DẸP / TINH CHỈNH NHỎ

### `BUG-021` · **`P3`** — 5 lời gọi RPC cổ không còn tồn tại trên Server trong `supabaseCloud.js` & 1 file barrel thừa `js/core/currencyStore.js`
- **Mặt trận & Nền tảng:** Front A & F (Codebase cleanup).
- **Vị trí chính xác:** [js/services/supabaseCloud.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/services/supabaseCloud.js#L814) (`get_world_clock`), dòng `1148–1171` (`rpc_dungeon_sync_or_open_portal`, `rpc_dungeon_enter_portal`, `rpc_dungeon_advance_floor`, `rpc_dungeon_submit_and_claim_reward`); và [js/core/currencyStore.js](file:///G:/Dau_LA/dau-tu-dai-luc-full/dau-tu-dai-luc/js/core/currencyStore.js).
- **Bằng chứng:** `[RUNTIME]` Đối chiếu `pg_proc` & `world_global_registry` trên Live: 5 RPC trên không tồn tại trong DB (hiện không bắn 404 nhờ cờ `_worldClockSchemaReady`/`_dungeons100SchemaReady` đều `false`); `js/core/currencyStore.js` là file duy nhất trong 147 file JS không được import ở đâu.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Nếu ai đó bật cờ `system_schema:dungeons_100` hoặc `world_clock` trên DB, client sẽ bắn loạt lỗi HTTP 404.
- **Nguyên nhân gốc & Phương án sửa gọn:** Gỡ 5 nhánh RPC di sản chết khỏi `supabaseCloud.js` và xóa file re-export không dùng `js/core/currencyStore.js`.

---

### `BUG-022` · **`P3`** — `sw.js` còn nhánh kiểm tra `/live-release.json` không tồn tại
- **Mặt trận & Nền tảng:** Front A (PWA / Service Worker).
- **Vị trí chính xác:** `sw.js` (nhánh đối chiếu `/live-release.json`).
- **Bằng chứng:** `[STATIC]` `scripts/blind_static_and_math_audit.mjs` (`swPrecacheMissing: ["/live-release.json"]`) — repo chỉ có `version.json`, không có `live-release.json`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Không gây lỗi cài đặt SW nhưng là mã chết dễ gây nhầm lẫn khi kiểm soát OTA.
- **Nguyên nhân gốc & Phương án sửa gọn:** Dọn bỏ tham chiếu `/live-release.json` thừa trong `sw.js` (chỉ giữ `version.json`).

---

### `BUG-023` · **`P3`** — Cắt dấu `...` trên ô `Dây Chuyền` / `Thắt Lưng` ở Bối Bao & nhãn `Lv.68` trên đầu nhân vật Overworld
- **Mặt trận & Nền tảng:** Front B & C (PC & Mobile).
- **Vị trí chính xác:** `css/inventory-visual.css` (nhãn ô trang bị quanh nhân vật) và `js/render/renderer.js` (vẽ bảng tên trên đầu nhân vật Overworld).
- **Bằng chứng:** `[RUNTIME]` `tmp_audit_shots/audit_pc_1280x720_hub_bag.png` (`Dây Chu...`), `tmp_audit_shots/audit_mob_800x360_hub_bag.png` (`Dây Ch...`, `Thắt Lư...`), `tmp_audit_shots/audit_pc_1280x720_overworld_hud.png` (`Kiểm Toán Đế (Lv.68 · Ngụy Tiên Tầng 5)`).
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Mở Bối Bao hoặc đứng ngoài Overworld; kỳ vọng hiện đủ chữ `Dây Chuyền`, `Thắt Lưng` và `Cấp 68` đồng nhất với bảng máu góc trái (`Cấp 68`).
- **Nguyên nhân gốc & Phương án sửa gọn:** Tăng nhẹ chiều rộng ô slot / giảm nhẹ `font-size` nhãn slot `1px` để hiện đủ 2 chữ tiếng Việt; đổi `Lv.` → `Cấp ` ở nameplate Overworld.

---

### `BUG-024` · **`P3`** — Thông báo lỗi SQL `deduct_actor_sect_cost` còn dùng viết tắt `LT`
- **Mặt trận & Nền tảng:** Front C & F (Backend Supabase).
- **Vị trí chính xác:** Supabase Live function `app_private.deduct_actor_sect_cost`.
- **Bằng chứng:** `[RUNTIME]` Soi SQL thật trên Live: `'error', format('Không đủ Linh Thạch (cần %s LT, hiện có %s LT).', p_gold_cost, v_gold)`.
- **Cách tái hiện & Kỳ vọng vs Thực tế:** Thao tác cắm cờ / nâng cấp Sơn Môn khi không đủ Linh Thạch → toast hiện viết tắt `LT`.
- **Nguyên nhân gốc & Phương án sửa gọn:** Định dạng rõ `Linh Thạch Hạ Phẩm` / `Linh Thạch Thượng Phẩm` trong `app_private.deduct_actor_sect_cost`.

---

## Đề Xuất Thứ Tự Sửa (Chờ Người Dùng Duyệt Trước Khi Chạm Mã Sản Phẩm)

1. **Đợt 1 — Khóa Chặt `P0` Backend Supabase (`BUG-001` → `BUG-005`) + `BUG-011`, `BUG-012`, `BUG-019`, `BUG-024`:** 1 SQL migration an toàn (0 `DROP`/`DELETE`/`TRUNCATE`) mở khóa lưu Cấp `109–112`, sửa `gs.data → gs.save_payload` để rơi thật `Triệu Hồi Khô Lâu`, siết trần sát thương World/Dungeon Boss, đóng cửa hậu `rpc_save_game`, sửa 5 RPC Chợ hỗ trợ 3 ô nhân vật, sửa thu nhỏ bán kính Sơn Môn, và vá RLS/Advisors.
2. **Đợt 2 — Sửa Triệt Để Lỗi Gameplay/UI `P1` (`BUG-006` → `BUG-010`, `BUG-013`, `BUG-014`):** Cứu vỡ layout `Rèn Pháp Bảo` Mobile, chặn race hijack + XSS `Lôi Đài`, gỡ 9 tab thừa khỏi header `Bản Đồ`, chuẩn hóa đơn mệnh giá 5 hệ thống, sửa tie-breaker Cấp 1 cho `Cửu Bảo Lưu Ly Tháp`, sửa `Khinh Công 101%` Mobile HUD, và sửa cắt nút ở `Đan Lô` PC + `Tụ Bảo Các` Mobile.
3. **Đợt 3 — Dọn Sạch `P2` & `P3` (`BUG-015` → `BUG-018`, `BUG-020` → `BUG-023`):** Sửa đè banner Bí Cảnh / Chat PC / Quest Dock, sửa header `Tương tác`, cột chữ dọc `Võ Học`, `Bậc 5` Mobile, nâng touch target Mobile, quét sạch 100% viết tắt/`px`/`cone`, khóa leak `initChatUI`, và dọn mã chết.
