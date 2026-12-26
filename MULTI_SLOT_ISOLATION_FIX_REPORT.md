# BÁO CÁO PHÁP Y & SỬA TẬN GỐC LỖI CÔ LẬP 3 Ô NHÂN VẬT + CHẶN DUPE LINH THẠCH (`v2.14.2` · `dtdl-shell-v55`)

- **Ngày hoàn tất:** 2026-12-27
- **Phiên bản phát hành:** `v2.14.2` (`shellCache: dtdl-shell-v55`, `runtimeCache: dtdl-runtime-v22`)
- **Supabase Project Live:** `iogyrqqdibtstzsltgny` (Migration 025 áp dụng thành công, `0` từ khóa phá hủy `DROP/DELETE/TRUNCATE`)
- **Khóa phạm vi tuyệt đối:** **`0` file CSS (`css/*.css`)**, **`0` file VFX kỹ năng**, **`0` sửa bảng Võ Học / nhãn `7/Q`**, **`0` sửa AI/logic nội bộ Đệ Tử** (`FORBIDDEN_FILES_COUNT=0`).

---

## 1. Truy Vết Pháp Y Chính Xác Các Dòng Code Gây Rò Rỉ Slot & Dupe `+1.200 LT` `[Đã xác minh]`

1. **Xóa Ô 2/3 làm ghi đè môn phái của Ô 1/3 (`js/core/game.js` cũ dòng 1351–1362 — `b.dataset.delConfirm`):**
   - Khi đang chơi Ô 2/3 (`Hỏa Phượng Hoàng`, `G.soulIdx = 2`) rồi ra Chọn Nhân Vật bấm Xác nhận xóa Ô 2/3, đoạn code cũ chỉ gán `G.P = updated.P` (là `P` của Ô 1/3 `Minh · Lv.81 · Vạn Độc Giáo`) **mà quên đặt lại `G.soulIdx`, `G.sp`, `G.gender`, `G.qi/qs/pr/done`, `G.compTNUnlocked`**, sau đó gọi `saveNowMilestone(G, 'delete_slot')` → `buildSavePayload(G)` ghép `G.soulIdx = 2` (`hoaphuonghoang`) của Ô 2 đã xóa vào `P` của Ô 1 rồi lưu đè lên Supabase!
2. **Lỗi `WeakSet` làm `slots[activeSlot].P === null` trên mọi bản lưu (`js/core/saveSystem.js` cũ dòng 18–26 & `js/core/characterSlots.js` cũ dòng 104–110):**
   - `mergeActiveSlotIntoPayload` sao chép nông khiến `merged.P` và `merged.slots[idx].P` trỏ cùng 1 vùng nhớ; `sanitizeSavePayload` dùng `WeakSet` tích lũy vĩnh viễn nên khi duyệt tới `slots[idx].P` thấy đã duyệt qua liền thay bằng `null`. Kiểm tra trực tiếp trên DB Live xác nhận toàn bộ các tài khoản cũ đều bị `slots[activeSlot].P = null`.
3. **Rò rỉ trạng thái runtime & Sơn Môn từ Ô 1 sang Ô 2 mới tạo (`js/core/game.js` `startNewGame`, `js/systems/settingsUI.js` `#setSwitchCharBtn`, `js/systems/openWorldSect.js` `syncLocalPlayerSectOwnership`):**
   - Khi bấm Đổi Nhân Vật hoặc Tạo Nhân Vật mới, hệ thống không hủy `debounceTimer`/auto-save đang xếp hàng và không xóa sạch trạng thái runtime (`G.P`, `G.companions`, `G.retinue`, `G.skeletonSummons`, `G.partyMembers`, `G.activeSlot`).
   - Trong `startNewGame`, `syncCompanionCommandBarUI(G)` chạy trước khi xóa `G.companions`/`G.retinue`; đồng thời `refreshOpenWorldSects` → `syncLocalPlayerSectOwnership` tra bảng `open_world_sects` theo `user_id` tài khoản và gắn luôn Sơn Môn + Đệ Tử của Ô 1 sang nhân vật Ô 2 `Lv.1`!
4. **Lỗ hổng dupe `+1.200 Linh Thạch` vô hạn (`js/systems/skillLoadout.js` cũ dòng 120–150 — `sanitizeCrossFactionSkills`):**
   - Khi Ô 1/3 bị ghi đè `soulIdx = 2` (`hoaphuonghoang`) nhưng `P.learnedSkills` vẫn chứa 8 chiêu `Vạn Độc Giáo` (6 chủ động + 2 bị động), mỗi lần đăng nhập lại `sanitizeCrossFactionSkills` chạy không có cờ 1 lần và không kiểm tra lệch toàn bộ bộ kỹ năng, lập tức xóa sạch 6 chiêu chủ động + 2 bị động và cộng `8 × 150 = +1.200 Linh Thạch` (`3.793 → 4.993 LT`).

---

## 2. Giải Pháp Cô Lập Toàn Diện (Client + Server Migration 025)

- **Đóng băng & Xóa sạch trạng thái Slot (`resetAllSlotRuntimeState` trong `js/core/game.js` + `cancelAllQueuedSavesForSlotTransition` trong `js/core/smartSaveManager.js`):**
  - Bắt buộc gọi trước mọi chuyển cảnh: mở Chọn Nhân Vật, Tạo Nhân Vật mới, Xóa Slot, Vào Game ở Slot khác.
  - Hủy lập tức mọi `debounceTimer` / `backoffTimer` / `pendingSave`, ngắt Realtime & Phó Bản, đặt `G.activeSlot = null` (`clearTabActiveSlot()`), xóa sạch `G.P`, `G.sp`, `G.soulIdx`, `G.companions`, `G.retinue`, `G.skeletonSummons`, `G.E/B/FX`, `G.party*`, và chặn `syncLocalPlayerSectOwnership` không gắn Sơn Môn của Ô khác sang Ô mới.
- **Định danh bất biến & Deep-Clone 100% (`js/core/characterSlots.js`, `js/core/saveSystem.js`, `js/core/smartSaveManager.js`):**
  - Mỗi Slot bắt buộc mang `slotIndex`, `characterUid`, `classId`, `originalClassId`, `expectedClassId`; mọi hàm `stripNestedSlots`, `extractAccountSlots`, `mergeActiveSlotIntoPayload`, `removeSlotFromAccountSave` đều deep-clone (`structuredClone`), kèm khóa `buildSlotCacheKey(userId, slotIdx)` theo chuẩn `${userId}::slot_${slotIdx}`.
  - Sửa `sanitizeSavePayload` sang theo dõi chuỗi tổ tiên (`ancestors.add`/`finally ancestors.delete`) để giữ nguyên `slots[activeSlot].P` khác `null`.
  - Xóa nhân vật gọi thẳng `saveExplicitAccountPayload(G.user, updated, 'delete_slot')` trên bản sao sâu — **tuyệt đối không gán `G.P` hay đụng `G.soulIdx`**.
- **Khóa vĩnh viễn lỗ hổng dupe `+1.200 LT` (`js/systems/skillLoadout.js`):**
  - Gắn cờ bền vững theo từng Slot `P.migratedCrossClassSkillsV1 = true` (chỉ cho phép chạy di cư cũ tối đa 1 lần duy nhất).
  - Thêm chốt bảo vệ dữ liệu: nếu nhân vật `Lv >= 10` có `0` chiêu bản môn đúng phái và `>= 3` chiêu thuộc phái khác → **KHÔNG xóa skill, KHÔNG cộng Linh Thạch, gắn `_classIntegrityMismatch` để chặn mọi lệnh lưu ghi đè DB**.
- **Bảo vệ phía Server PostgreSQL (`database/migration_025_guard_slot_class_integrity.sql`):**
  - Nâng cấp `public.smart_save_player` kiểm tra nhất quán `slots[activeSlot].P` (`SLOT_PAYLOAD_MISMATCH`) và khóa bất biến `classId`/`soulIdx`/`characterUid` trên cả 3 Slot (`CLASS_IMMUTABLE_VIOLATION` + ghi `cheat_flags`).

---

## 3. Kết Quả Soi & Khôi Phục An Toàn Tài Khoản `Minh` (`usr_4389c02c71fcf31b`, Lv.81) `[Đã xác minh]`

| Trường dữ liệu | Bản sao lưu sạch (`player_save_backups` rev 261 · 00:47:45) | Trạng thái bị lỗi (`game_saves` rev 282 · 00:52:06) | Sau khôi phục (`game_saves` rev 283) |
|---|---|---|---|
| `soul_idx` / Môn phái | `9` (`vandoc` — Vạn Độc Giáo) | `2` (`hoaphuonghoang` — **Bị ghi đè lỗi**) | **`9` (`vandoc` — Vạn Độc Giáo)** |
| `level` / `xp` / `bag_len` | `81` / `1273` / `60` | `81` / `1327` / `60` | **`81` / `1327` / `60` (giữ nguyên 100%)** |
| `gold` (Linh Thạch) | `1.393` *(ghi chú: trước 00:48 từng xảy ra 2 vòng +1.200 LT lên `3.793`)* | `4.993` (`3.793 + 1.200` dupe) | **`3.793` (đã trừ đúng `+1.200 LT` dupe)** |
| `learnedSkills` & `equippedSkills` | `vandoc_s1..s6`, `vandoc_p1..p2` | `hoaphuonghoang_s1..s6` (**Bị xóa sạch chiêu Vạn Độc**) | **`vandoc_s1..s6`, `vandoc_p1..p2` (đủ 6/6 chiêu + 2 bị động)** |
| `slots[0].P` | Có đầy đủ | `null` (lỗi WeakSet cũ) | **Đầy đủ đối tượng `Minh · vandoc · 3793 LT` + `migratedCrossClassSkillsV1 = true`** |

---

## 4. Bằng Chứng Kiểm Chứng Tự Động & Chrome Thật (CDP) `[Đã xác minh]`

- **Phạm vi & Cú pháp:** `FORBIDDEN_FILES_COUNT=0` (`0` sửa CSS/VFX/Võ Học UI/AI Đệ Tử), `M025_DESTRUCTIVE_KEYWORDS_COUNT=0`, `ALL_JS_CHECKED=130 SYNTAX_ERR=0`.
- **Bộ test tái hiện nguyên văn kịch bản video (`tests/multi_slot_isolation_and_no_class_overwrite.test.mjs`):** **100% PASS**:
  - **Part 1 (Unit):** `sanitizeSavePayload` giữ nguyên `slots[0].P`, `mergeActiveSlotIntoPayload` chặn đổi `classId`/nhầm `slotIndex`, `sanitizeCrossFactionSkills` chặn lệch toàn bộ bộ chiêu (`0` LT cộng thêm) & chỉ di cư tối đa 1 lần.
  - **Step 1–2 (Chrome CDP):** Tạo Ô 2/3 (`Hỏa Phượng Hoàng · Lv.1`) sau khi đang ở Ô 1/3 có Đệ Tử Thân Truyền + Sơn Môn → Ô 2/3 có `companions = 0`, `retinue = 0`, `sect = false` (đã soi ảnh `mslot_01_slot2_hph_lv1_clean.png`).
  - **Step 3 (Chrome CDP):** Xóa Ô 2/3 → Vào Game Ô 1/3 → giữ nguyên `classId = 'vandoc'`, đủ 6/6 chiêu Vạn Độc, **đúng `3.793 LT` (`0` dupe, `0` thông báo gỡ võ học trái phái)** (đã soi ảnh `mslot_02_slot1_vandoc_intact_after_del.png`).
  - **Step 4 (Tấn công Server Live):** Gửi gói giả mạo đổi `characterUid` Ô 1/3 từ `vandoc` sang `hoaphuonghoang` trực tiếp vào `smart_save_player` → **Server chặn cứng `CLASS_IMMUTABLE_VIOLATION`**, DB giữ nguyên `vandoc · 3.793 LT`.
  - **Step 5 (3 vòng tạo-xóa Ô 2/3 & 3/3 + F5 tải lại trang):** Ô 1/3 vẫn nguyên vẹn `vandoc`, đủ 6/6 chiêu, **`3.793 LT` (`0` xu sai lệch)**, `0` `console.error`, `0` `pageerror`, `0` HTTP `>= 400` (đã soi ảnh `mslot_03_slot1_after_3loops_and_f5.png`).
- **Hồi quy toàn hệ thống:** `smart_save_security.test.mjs`, `spectator_smooth_mob_true_range_audit.test.mjs`, `unique_46_characters_audit.test.mjs` — **100% PASS**.
