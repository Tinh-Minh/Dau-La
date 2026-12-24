# BÁO CÁO ĐỢT NÂNG CẤP 3 — KHÓA VÕ HỌC BẢN MÔN, RÀNG BUỘC VŨ KHÍ & 300 CÔNG PHÁP GIANG HỒ MỚI (`v1.8.6`)

- **Ngày hoàn tất:** 2026-12-24
- **Nhánh phát triển → Nhánh chuẩn:** `feat/upgrade3-martial-arts-300` → `main`
- **Phiên bản phát hành:** `v1.8.6` (`SHELL_CACHE = dtdl-shell-v15`, giữ nguyên `RUNTIME_CACHE = dtdl-runtime-v9` bảo toàn cache sprite 4G)

---

## 1. Kiến trúc 2 Hệ Võ Học & Khóa Học Chéo 100%

| Hệ thống | Phạm vi | Quyền học & trang bị | Quyền thi triển |
|---|---|---|---|
| **Hệ 1: Võ Học Bản Môn** | Độc quyền 23 Môn Phái (`FACTIONS`) | **Chỉ đúng Phái của nhân vật** — khóa 100% ở UI (Tab 23 Phái chỉ xem tham khảo, không có nút `+ Học`), `learnSkill`, `equipSkillToSlot` (`CROSS_FACTION_FORBIDDEN`) | Chặn tuyệt đối tại `combat.js` nếu phát hiện kỹ năng trái phái |
| **Hệ 2: Công Pháp Giang Hồ** | `650` bộ (`300` bộ mới + `300` bộ cũ + `50` Thần Thánh) | **Mọi Class/Phái đều học được** (từ rơi toàn bản đồ) | **Bắt buộc cầm đúng `weaponType`** quy định (`WRONG_WEAPON` nếu sai/thiếu vũ khí) |

- **Migration Save cũ êm ái (`js/core/saveSystem.js` + `js/systems/skillLoadout.js`):** Hàm `sanitizeCrossFactionSkills` tự động gỡ các võ học bản môn trái phái nếu save cũ từng học, giữ nguyên toàn bộ Công Pháp Giang Hồ hợp lệ, hoàn trả **`+150 Linh Thạch` / kỹ năng** và hiển thị thông báo ngay lúc vào game.

---

## 2. Thống kê 300 Bộ Công Pháp Giang Hồ Mới (`js/data/worldManuals300.js`)

### Phân bố chính xác theo 5 bậc Phẩm chất (Tổng = 300, 0 trùng ID, 0 trùng tên)

| Phẩm chất | Số lượng | Tỷ lệ thiết kế | Hệ số Sát thương TB | Điểm Bị động TB | Hiệu ứng đặc trưng |
|---|---:|---:|---:|---:|---|
| **Cấp Thường (`common`)** | **177** | 59.0% | `×1.76` | `25.9` | Làm Chậm / Xuyên Giáp cơ bản |
| **Cấp Hiếm (`rare`)** | **45** | 15.0% | `×2.41` | `52.8` | Chảy Máu / Phá Giáp |
| **Cấp Cao (`high`)** | **39** | 13.0% | `×3.10` | `84.0` | Choáng ngắn / Hút Máu |
| **Cấp Sử Thi (`epic`)** | **24** | 8.0% | `×3.88` | `124.8` | Phá Giáp sâu / Hút Máu cao / Chấn Địa |
| **Cấp Thần (`divine`)** | **15** | 5.0% | `×4.98` | `189.9` | Hiệu ứng VFX Hoàng Kim – Chu Tước trên Canvas + Thông báo toàn server khi rớt |
| **Tổng cộng** | **300** | **100.0%** | Tăng chặt theo bậc | Tăng chặt theo bậc | 100% có đủ `specialSkill` + `passiveBonus` |

### Phân bố ngẫu nhiên có trọng số theo 7 loại Vũ khí chuẩn (`WEAPON_TYPES`)

| Loại Vũ khí (`weaponType`) | Nhãn tiếng Việt | Số lượng trong 300 bộ mới |
|---|---|---:|
| `sword` | Kiếm | **63** |
| `blade` | Đao / Chùy | **55** |
| `spear` | Thương / Kích | **50** |
| `staff_orb` | Pháp Trượng | **38** |
| `bow_dart` | Cung / Ám Khí | **34** |
| `fist` | Quyền / Trảo | **32** |
| `fan_music` | Quạt / Cầm | **28** |
| **Tổng cộng** | **7/7 loại vũ khí** | **300** |

---

## 3. Kiểm chứng Xác suất Rơi Monte Carlo 20.000 Lượt (`js/systems/manualDropPool.js`)

Kết quả chạy thực tế từ `node tests/upgrade3_martial_arts_300.test.mjs`:

| Phẩm chất | Số lần rơi / 20.000 | Tỷ lệ thực tế | Mục tiêu | Sai lệch | Trạng thái |
|---|---:|---:|---:|---:|---|
| `common` (Cấp Thường) | `11.856` | `59.28%` | `59.0%` | `+0.28%` | PASS (≤ `±1.2%`) |
| `rare` (Cấp Hiếm) | `2.917` | `14.59%` | `15.0%` | `-0.41%` | PASS (≤ `±1.2%`) |
| `high` (Cấp Cao) | `2.611` | `13.05%` | `13.0%` | `+0.05%` | PASS (≤ `±1.2%`) |
| `epic` (Cấp Sử Thi) | `1.627` | `8.13%` | `8.0%` | `+0.13%` | PASS (≤ `±1.2%`) |
| `divine` (Cấp Thần) | `989` | `4.95%` | `5.0%` | `-0.05%` | PASS (≤ `±1.2%`) |

**Nguồn rơi toàn bản đồ đã nối mạch:** Quái Tinh Anh & Boss (`js/core/game.js`), Bí Cảnh & Rương Báu (`js/systems/dungeon.js`), Nhiệm Vụ NPC (`js/systems/story.js`), Nghề An Nhàn (`js/systems/lifeSkills.js`), và Đấu Giá Hội (`js/systems/auctionHouse.js`).

---

## 4. Khóa Vũ Khí Chiến Đấu & Giao Diện Võ Học / HUD

- **Tầng lõi (`js/systems/combat.js`):** Kiểm tra `checkSkillWeaponRequirement(P, s)` trước khi trừ Nội Năng hay tính hồi chiêu; trả `{ ok: false, code: 'WRONG_WEAPON' }` khi cầm sai/không cầm vũ khí và thi triển gây sát thương + hiệu ứng thật ngay khi đổi sang đúng vũ khí.
- **HUD PC & Mobile (`js/render/hud.js`, `css/hud-jx2.css`):** Tự động gắn class `.sk-weapon-locked` (viền đỏ + nhãn `🔒 [Loại Vũ Khí]`) trên ô chiêu không khớp vũ khí và tự mở khóa tức thì khi mặc/tháo vũ khí trong Túi Đồ (`js/systems/shopBag.js`).
- **Tiệm Vũ Khí (`js/systems/shopBag.js`):** Mở bán đủ cả 7 loại vũ khí chuẩn để mọi phái đều có thể mua và trải nghiệm mọi Công Pháp Giang Hồ.
- **Tương thích Cloud Supabase (`smart_save_player`):** Đã kiểm chứng SQL trong `database/migration_003_realtime_chat_and_3slots.sql` — lưu `ownedManuals`/`learnedSkills`/`equippedSkills` sạch 100%, không bị `SANITY_REJECTED`.

---

## 5. Kết quả Kiểm chứng Tự động & Trình duyệt Chrome Thật

1. **Cú pháp `node --check`:** `115/115` file `js/**/*.js`, `sw.js`, `scripts/*.mjs`, `tests/*.mjs` — **0 lỗi**.
2. **Unit Tests Node (`15/15` bộ PASS, `0` FAIL):** Bao gồm `tests/upgrade3_martial_arts_300.test.mjs` (`7/7` PASS), `upgrade1`, `upgrade2`, `cluster1..5`, `map_sea_anim`, `nro_online_autosave`, `ota_shell_security`, `realtime_stress`, `smart_save_security`, `v181_chat_multitab_3slots`, `world_sync_auth_organic_map`.
3. **Chrome E2E 10 Cụm (`tests/browser_e2e_full.mjs`):** **10/10 PASS** (`0` consoleErrors, `0` pageErrors, `0` httpErrors, `0` lỗi WCAG trên 12 popup PC 1280×720 & 9 popup Mobile 844×390).
4. **Chrome 2-Tab Online Sync (`tests/browser_2tab_sync_auth_map.test.mjs`):** **PASS** trên cả Local và Cloudflare Pages Live.
5. **Lỗi thật đã phát hiện & vá triệt để trong quá trình kiểm chứng:**
   - Phá vỡ vòng lặp import ESM (`divineManuals50.js` ↔ `skillLoadout.js` ↔ `worldManuals300.js`) bằng khởi tạo lười `ensureLegacyWorldManualsTagged()` / `getAllWorldManuals()` / `getBuckets()`.
   - Vá 1 tham chiếu `ALL_WORLD_MANUALS` sót tại `js/systems/skillLoadout.js:381` do Chrome E2E phát hiện ngay lần chạy đầu.
   - Đảm bảo `P.ownedManuals` luôn được khởi tạo mảng rỗng trong `ensureSkillLoadout`.
