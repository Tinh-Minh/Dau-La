# Báo Cáo Kiểm Chứng Hệ Thống Support Chuẩn Vai Trò & Buff Đồng Đội (`v2.12.0`)

**Ngày phát hành:** 26/12/2026  
**Nhánh làm việc:** `feat/true-support-buff-heal-utility-system` → `main`  
**Phiên bản:** `2.12.0` (`shellCache: dtdl-shell-v44`)

---

## 1. Tóm tắt kiến trúc đã triển khai

### Pha 1 — Lõi Buff Chỉ Số, Hồi Phục, Khiên, Giải Khống, Bất Tử & Cống Hiến (`js/systems/supportBuffSystem.js`)
- **Module lá 0 phụ thuộc vòng lặp:** Tách `calcSupportPower(P, faction)` khỏi `baseAtk` (tính từ `maxMP + lv + spi + supportFactor`) để Support trị liệu và tạo khiên cực mạnh mà không cần chỉ số tấn công cao.
- **Định tuyến đồng minh toàn diện (`resolveAlliedTargets`):** Tự động phủ hiệu ứng lên Bản thân, Đồng đội Tổ Đội (`partyMembers` / `isPartyMember`), Đồng môn Sơn Môn cùng phe (loại trừ đối thủ Tỉ Thí / PK thù địch), Đệ Tử Thân Truyền, Con Cái, Đồng Hành (`G.retinue`, `G.companions`) và Vật Triệu Hồi (`G.summons`).
- **14 hiệu ứng đồng đội + 2 debuff kẻ địch:** `atkPct`, `defPct`, `atkSpeedPct`, `moveSpeedPct`, `critRatePct`, `cdrPct`, `lifestealPct`, `dmgReductionPct`, `armorPenPct`, `healRecvPct`, `shieldHp`, `hotPerSec`, `mpRegenPerSec`, `cleanse`, `immortal` (khóa sàn `HP === 1`), `dmgShareToCaster` (gánh 35% sát thương hộ đồng đội), `allyStealth`, cùng `enemyWeakenPct` (-30% sát thương địch) và `enemyVulnerablePct` (+25% sát thương cả đội lên địch).
- **Đồng bộ Realtime Multiplayer (`ally_buff_sync`):** Tích hợp `setSupportRealtimeHooks` và `handleIncomingAllyBuffSync` trong `js/services/realtimeMultiplayer.js`.
- **Hệ thống Cống Hiến Bí Cảnh / Boss (`recordSupportContribution`):** Ghi nhận `1.0x` lượng HP hồi phục thực tế, `1.0x` sát thương Khiên hấp thụ và `25%` sát thương cộng thêm từ Buff/Điểm Yếu vào `G.dungeon.contributions` và `G.supportContributions` mà không trừ điểm của DPS.
- **HUD Khiên Trắng-Vàng & Huy Hiệu Buff (`js/render/hud.js`):** Hiển thị lớp Khiên sáng trắng-vàng trực tiếp trên thanh HP (`HP / MHP 🛡️Khiên`) kèm dải Buff Badge gọn (`👁️ Bất Tử`, `⚔️ +Công`, `⚡ +Tốc`, `🛡️ +Giáp`, `🎯 +Bạo`...) trên cả PC `1280×720` lẫn Mobile `800×360`.

### Pha 2 — Cân Bằng Lại 7/23 Môn Phái Support Thuần & Support Lai (`js/config/factions.js`)
| Môn Phái | Vai Trò | DMG Rating | `supportFactor` | Đặc Trưng Support Chính |
| :--- | :--- | :---: | :---: | :--- |
| **Cửu Bảo Lưu Ly Tháp** | Support / Trợ Thủ Thuần | **28** | `1.50` | **5/6 chiêu `0% ST`** thuần Buff (+28% Công, +32% Tốc Đánh, Quang Ấn 18 MP/s + 22% CDR, Giải Khống +35% Giáp + Khiên dày, Cửu Bảo Bất Tử 2.5s); chỉ Chiêu 5 `60% Công` tự vệ Câm Lặng |
| **Lam Ngân Thảo** | Support + Pháp Sư | **46** | `1.32` | Thảo Mộc Tái Sinh `0% ST` (HoT + 12% Trị liệu), Dây Leo giảm 20% công địch, Rừng Lam Ngân hồi máu & giải khống liên tục |
| **Khôi Lỗi Môn** | Đỡ Đòn + Support | **50** | `1.24` | Thiết Giáp Khôi Lỗi tỏa hào quang +25% Giáp, Dây Hộ Giáp `0% ST` (+30% Giáp + Khiên), Tường thép chặn 100% đạn |
| **Âm Luật Cung** | Support + AD | **54** | `1.28` | Tỳ Bà `0% ST` (+35% Tốc Đánh đội), Tịnh Tâm Khúc `0% ST` (Giải Khống -2s CD), Kim Qua `0% ST` (+22% Công + 20% Xuyên Giáp) |
| **Cổ Thư Viện (Nho Tu)** | Pháp Sư + Support | **58** | `1.25` | Bình Phong chặn đạn +15% Công/Giáp, Vạn Tự giảm 30% công địch, Hạo Nhiên `0% ST` (Khiên + hồi 25% MP + Giải Khống) |
| **Thiên Cơ Các (#22)** | Sát Thủ + Support | **60** | `1.20` | Độn Giáp `0% ST` (Tàng Hình đồng đội 3s +30% Tốc), Bẫy Thiên Cơ đánh dấu địch chịu **+25% ST từ cả đội**, Dây Cứu Nguy `0% ST` |
| **Dược Vương Cốc (#21)** | Đấu Sĩ + Support | **62** | `1.24` | Chiến Kỳ `0% ST` (+18% Công & +20% Hút Máu đội), Đan Tâm Đồng Mệnh `0% ST` (**Gánh 35% sát thương hộ đồng đội** 5s) |

### Pha 3 — Phân Biệt Vai Trò Support Trên Giao Diện (`js/core/game.js`, `js/systems/skillLoadout.js`, `css/style.css`)
- Gắn nhãn xanh ngọc `.cc-badge.support`, viền thẻ `.creator-skill-card.is-support` và chữ nổi bật `.csc-meta.is-support-meta` (`0% ST · Buff/Khiên/Giải Khống`) trên Tạo Nhân Vật và Võ Học (PC & Mobile).

---

## 2. Các lỗi thực tế đã phát hiện & sửa triệt để trong quá trình kiểm chứng
1. **Lỗi vòng lặp ESM TDZ (`ReferenceError: Cannot access '_allyBuffBroadcaster' before initialization`):** Do `supportBuffSystem.js` import tĩnh `dungeonEngine.js`. Đã tách `supportBuffSystem.js` thành leaf module 0 import phụ thuộc, ghi trực tiếp vào `G.dungeon.contributions`.
2. **Lỗi mất Buff trên Đệ Tử Thân Truyền mỗi khung hình:** `syncActiveTrainRetinue` (`js/systems/companionTrain.js`) và `syncDeployedRetinue` (`js/entities/companion.js`) tạo mới object mà không bảo toàn `supportBuffs` / `shieldHp`. Đã bảo toàn đầy đủ trạng thái Buff & Khiên qua mọi frame.
3. **Lỗi hiển thị `undefined` trên Huy Hiệu Buff HUD (phát hiện khi soi ảnh Chrome CDP):** `getBuffBadgesForEntity` trả `text`/`col` trong khi `hud.js` đọc `label`/`color`. Đã đồng bộ cả hai khóa và kiểm chứng lại bằng ảnh chụp thực tế trên PC `1280×720` & Mobile `800×360`.

---

## 3. Kết quả kiểm chứng tự động (`100% PASS`)
- **Kiểm tra cú pháp (`node --check`):** `123/123` file `js/**/*.js` + `sw.js` — `0` lỗi.
- **`tests/true_support_system.test.mjs`:** **PASS 100%**
  - Cửu Bảo Lv.20: `5/6` chiêu `0` ST, Basic ATK `44.1%` DPS (`57` vs `129`), 6-skill combo `2.2%` DPS (`42` vs `1954`), `supportPower = 907` vs DPS `462`.
  - 6/6 Support Lai `<= 65%` DPS combo; đồng bộ Party buff AD B `+28%` ATK (`142 → 182`), `+30%` SPD, `+32%` ASPD (`1.24 → 1.64`) và tự hết hạn sạch về gốc; Cleanse + Shield (`1793`) + Immortal (`HP = 1`) + Dungeon Score (`1793`); 35% Damage Share + 25% Vulnerability + 30% Weaken; Solo Buff Đệ Tử Thân Truyền (`100 → 128` dmg).
- **`tests/browser_true_support_2ctx.test.mjs` (2-Context Chrome CDP thực tế):** **PASS 100%**
  - Tạo Nhân Vật (`cuubaoluuly` DMG `28`, `lamnganthao` DMG `46`, `amluat` DMG `54`), 0 `px`.
  - Context A (`cuubaoluuly`) cast 4 chiêu → Realtime `ally_buff_sync` sang Context B (`hanbang`): ATK `164 → 235`, ASPD `1.24 → 1.64`, Shield `1928`, Immortal `true`, Cleanse `OK`, 5 Buff Badges (`Bất Tử | +43% Công | +45% Tốc | +50% Giáp | +15% Bạo`).
  - `0` console error, `0` page error, `0` HTTP 404 trên cả PC `1280×720` và Mobile `800×360`.
- **Hồi quy toàn diện:** `moba_diverse_23_classes.test.mjs` (`100% PASS`), `unique_23_classes_audit.test.mjs` (`DMG spread 28..98 = 70`, `100% PASS`), `ota_shell_security.test.mjs` (`100% PASS`), `ui_clean_consistent_hero_mouse_pwd.test.mjs` (`7/7 PASS`), `browser_moba_vfx_4classes.test.mjs` (`100% PASS`).
