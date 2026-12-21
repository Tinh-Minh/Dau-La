import { FACTIONS } from './factions.js';

// 8 Playable Appearances (4 male, 4 female) + 6 Martial Souls with distinct Skill Aiming & Variable Ranges (v7)

export const APPEARANCES = [
  { id: 'thanh_van', n: 'Thanh Vân Kiếm Khách', gender: 'Nam', sprite: 'hero_thanh_van', c: '#80deea' },
  { id: 'linh_dao', n: 'Linh Dao Tiên Tử', gender: 'Nữ', sprite: 'hero_linh_dao', c: '#b3e5fc' },
  { id: 'xich_diem', n: 'Xích Diễm Võ Giả', gender: 'Nam', sprite: 'hero_xich_diem', c: '#ff7043' },
  { id: 'phuong_vu', n: 'Phượng Vũ Nữ Hiệp', gender: 'Nữ', sprite: 'hero_phuong_vu', c: '#ffab40' },
  { id: 'huyen_anh', n: 'Huyền Ảnh Sát Thủ', gender: 'Nam', sprite: 'hero_huyen_anh', c: '#90a4ae' },
  { id: 'u_lan', n: 'U Lan Ma Nữ', gender: 'Nữ', sprite: 'hero_u_lan', c: '#ba68c8' },
  { id: 'co_phong', n: 'Cổ Phong Đạo Sĩ', gender: 'Nam', sprite: 'hero_co_phong', c: '#ffd54a' },
  { id: 'bang_tuyet', n: 'Băng Tuyết Thánh Nữ', gender: 'Nữ', sprite: 'hero_bang_tuyet', c: '#e0f7fa' },
];

// Expanded to 23 Unique Factions in Stage 2 (v17) — legacy indices 0..5 preserved verbatim
export const SOULS = FACTIONS;
