// Locked 10-Region Continental World Dimensions (5 columns × 2 rows)
export const COLS = 5;
export const ROWS = 2;

export const ZONE_W = 29700; // 50x larger area than original 4200x2800! (NEVER shrunk)
export const ZONE_H = 19800; // 50x larger area than original 4200x2800! (NEVER shrunk)
export const SEA_CHANNEL_W = 960; // Wide Genshin-style Great Ocean strait between continents
export const CHASM_W = SEA_CHANNEL_W; // Compatibility alias (expanded 320 -> 960, strictly larger world!)
export const BRIDGE_W = 220; // Legacy compatibility export

export const WORLD_W = COLS * ZONE_W + (COLS - 1) * SEA_CHANNEL_W; // 152340 (>= previous 149780)
export const WORLD_H = ROWS * ZONE_H + (ROWS - 1) * SEA_CHANNEL_W; // 40560 (>= previous 39920)
export const CW = 1600; // Thiên Thành full original size inside Thảo Nguyên

// Compatibility aliases
export const RW = ZONE_W;
export const RH = ZONE_H;
export const GAP = CHASM_W;
export const WW = WORLD_W;
export const WH = WORLD_H;

export const REALMS = [
  'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh',
  'Hóa Thần', 'Luyện Hư', 'Hợp Thể', 'Đại Thừa', 'Độ Kiếp Kỳ',
  'Chân Tiên', 'Kim Tiên', 'Đại La Kim Tiên',
];
export const MAX_LV = 108; // 12 Đại Cảnh Giới × 9 tầng

export const TIER_COLORS = ['#f4f4f4', '#ffd54a', '#b66dff', '#2d1b4e'];
export const TIER_STROKE = ['#dcdcdc', '#ffe066', '#d8a6ff', '#ff4d6d'];
export const TIER_NAMES = ['Trắng (10–99 năm)', 'Vàng (100–999 năm)', 'Tím (1.000–9.999 năm)', 'Đen (Vạn năm+)'];
export const SAFE_TIER_LIMIT = [1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3];

export const SAVE_KEY = 'dau_tu_dai_luc_save_v2'; // Backward-compatible key with auto-migration

export const realmLabel = (lv) => {
  const clamped = Math.max(1, Math.min(MAX_LV, lv | 0 || 1));
  const rIdx = Math.min(REALMS.length - 1, Math.floor((clamped - 1) / 9));
  const floor = ((clamped - 1) % 9) + 1;
  return `${REALMS[rIdx]} tầng ${floor}`;
};

export const realmIndex = (lv) => Math.min(REALMS.length - 1, Math.floor((Math.max(1, lv) - 1) / 9));
export const xpNeed = (lv) => {
  const l = Math.max(1, lv | 0);
  // Smooth polynomial curve up to lv 108 without integer overflow
  return Math.round(36 + 20 * l + Math.pow(l, 1.48) * 3.2);
};

export const ringTierFromAge = (age) => {
  if (age >= 10000) return 3;
  if (age >= 1000) return 2;
  if (age >= 100) return 1;
  return 0;
};

export const ringPowerMult = (ring) => {
  if (!ring) return 1;
  const ageFactor = Math.log10(Math.max(10, ring.age));
  return 0.9 + ageFactor * 0.28 + ring.tier * 0.14;
};

export const ringCdFactor = (ring) => {
  if (!ring) return 1;
  return Math.max(0.65, 1 - ring.tier * 0.08);
};
