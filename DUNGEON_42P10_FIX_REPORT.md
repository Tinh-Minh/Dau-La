# BÁO CÁO PHẪU THUẬT LỖI `PostgreSQL 42P10` KHI VÀO BÍ CẢNH (`rpc_dungeon_enter_and_sync` → HTTP 400)

## 1. Nguyên Nhân Gốc Rễ Đã Xác Minh Trên Supabase Live (`iogyrqqdibtstzsltgny`)

- **Hàm lỗi:** `app_private.spawn_dungeon_floor_entities` (được gọi trực tiếp bởi `public.rpc_dungeon_enter_and_sync` khi tạo phòng mới hoặc lên tầng mới, và bởi `public.rpc_dungeon_apply_action` khi chuyển tầng).
- **Câu SQL gây `42P10` (`invalid_column_reference`):** Trong `database/migration_027_dual_linh_thach_and_boss_diamonds.sql` (2 chỗ: vòng lặp sinh quái & sinh Boss Tầng):
  ```sql
  INSERT INTO public.dungeon_entities (...)
  VALUES (...)
  ON CONFLICT (instance_id, floor, template_id) DO NOTHING;
  ```
- **Đối chiếu `pg_constraint` & `pg_indexes` thực tế trên `public.dungeon_entities` trước khi vá:**
  - `dungeon_entities_pkey`: `UNIQUE (id)`
  - `idx_dungeon_entities_inst_floor`: `NON-UNIQUE (instance_id, floor, status)`
  - **HOÀN TOÀN KHÔNG CÓ** unique index hay unique constraint trên `(instance_id, floor, template_id)` → PostgreSQL ném lỗi **`42P10`: `there is no unique or exclusion constraint matching the ON CONFLICT specification`**, PostgREST trả về **`400 Bad Request` (`Proxy-Status: PostgREST; error=42P10`)**.
- **2 lỗi liên đới phát hiện cùng lúc qua kiểm toán pháp y & đã vá sạch trong cùng migration:**
  1. `spawn_dungeon_floor_entities` ở `migration_027` chưa gọi `public.fn_move_entity_with_obstacles(...)`, chưa điền cột AI (`ai_state`, `aggro_radius`, `leash_radius`, `attack_range`, `move_speed`, `attack_cooldown_ms`, `attack_damage`, `facing_dir`), chưa đọc `floorBosses`/`finalBoss` từ `p_floor_config`, và vẫn trần cấp `120` thay vì `MAX_LV = 112` (`v2.16.0`).
  2. `rpc_dungeon_apply_action` & `rpc_dungeon_claim_chest` gọi `public.rpc_roll_dungeon_rare_skill(...)` sai thứ tự/số tham số (`4` tham số thay vì chữ ký thật `3` tham số `(integer, text, text)`), khiến rơi bí kíp `0.1%` B4–B5 bị `EXCEPTION WHEN others` nuốt im lặng.

## 2. Giải Pháp Đã Áp Dụng (`database/migration_029_fix_dungeon_enter_42p10.sql`)

- **0 từ khóa phá hủy (`DROP` / `DELETE` / `TRUNCATE`)**, chạy thành công trực tiếp lên Supabase Live (`apply_migration` → `{"success": true}`):
  1. Tạo unique index khớp 100%:
     ```sql
     CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_entities_inst_floor_tpl
       ON public.dungeon_entities (instance_id, floor, template_id);
     ```
     *(Đã xác minh `0` dòng trùng `(instance_id, floor, template_id)` trên bảng live trước khi tạo index).*
  2. Cập nhật `app_private.spawn_dungeon_floor_entities`: giữ nguyên 100% công thức HP/ATK/DEF/XP cân bằng `v2.15.0` & bảo đảm 100% Boss Tầng trên mọi tầng, đồng thời khôi phục đẩy tọa độ tránh tường (`fn_move_entity_with_obstacles`), điền đủ cột AI + `attack_damage`, đọc tên/sprite/kỹ năng từ `floorBosses`/`finalBoss`, và chốt trần `MAX_LV = 112`.
  3. Chuẩn hóa lời gọi `public.rpc_roll_dungeon_rare_skill(v_tier, 'chest_' || v_chest.id::text, p_token)` và `public.rpc_roll_dungeon_rare_skill(v_inst.tier, 'clear_' || v_inst.id::text, p_token)` trong `rpc_dungeon_claim_chest` & `rpc_dungeon_apply_action`. Bảo toàn 100% luật rơi `30% → 1` Hạ Phẩm quái thường, `20%` Kim Cương Rương Boss (`B1: 1–2` → `B5: 1–10`) và `0%` Kim Cương rương thường.

## 3. Kết Quả Kiểm Chứng Thực Chiến (`[Đã xác minh]`)

- **Cách ly tuyệt đối (`git diff --name-only main`):** `0` sửa đổi lên bất kỳ file Frontend/JS/VFX/ảnh nhân vật/HUD/factions/companion nào — **100% thuần SQL migration + test kiểm chứng + báo cáo** (bản Live Cloudflare Pages `v2.16.4` hoạt động ngay lập tức không cần đụng Frontend).
- **Google Chrome thật (CDP) kết nối thẳng Live Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev/game.html`) + Live Supabase:**
  - `tests/browser_dungeon_42p10_live_verify.test.mjs`: **PASS 100%**.
  - **Bậc 4 (`dg_061`, `cycle_key` mới tinh):** `rpc_dungeon_enter_and_sync` → **HTTP `200 OK`**, sinh `86` quái + `1` Boss Tầng (`maxEntityLv = 99 <= 112`).
  - **Bậc 1 (`Thanh Khê Băng Cung Tầng 1/8`, `cycle_key` mới tinh):** `rpc_dungeon_enter_and_sync` → **HTTP `200 OK`**, vào bản đồ đủ `42` quái + Boss Tầng `Thanh Khê Ám Ảnh Hộ Trận` (`3395 HP`); tung chiêu Long Tộc `S6` + `S1` → `rpc_dungeon_apply_action` **HTTP `200 OK`** hạ Boss & sinh Rương Boss; mở Rương Boss → `rpc_dungeon_claim_chest` **HTTP `200 OK`** nhận `110` Hạ Phẩm + vật phẩm; thoát Bí Cảnh về Đại Lục an toàn.
  - **Toàn phiên live:** `0` lỗi `42P10`, `0` HTTP `4xx/5xx`, `0` Console error, `0` Page error.
- **Kiểm tra cú pháp & hồi quy:** `node --check` 100% file JS (`0` lỗi); 7/7 bộ test Bí Cảnh & hồi quy lõi PASS 100%.

