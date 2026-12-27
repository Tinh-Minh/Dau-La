import {
  expForLevel,
  REALMS_16,
  REALM_LAYERS,
  MAX_LEVEL,
  ASCENSION_BOTTLENECK_LV,
  getRealmInfo,
  isBottleneckLevel,
} from './balanceConstants.js';
export { expForLevel, REALMS_16, REALM_LAYERS, ASCENSION_BOTTLENECK_LV, getRealmInfo, isBottleneckLevel };

// Organic 10-Continent Great Ocean World Dimensions (Deterministic WORLD_SEED layout)
export const COLS = 5;
export const ROWS = 2;

// Baseline minimum playable land area reference per continent (NEVER shrunk: every organic continent area >= ZONE_W * ZONE_H!)
export const ZONE_W = 29700; // 50x larger area than original 4200x2800! (NEVER shrunk)
export const ZONE_H = 19800; // 50x larger area than original 4200x2800! (NEVER shrunk)
export const MIN_CONTINENT_LAND_AREA = ZONE_W * ZONE_H; // 588,060,000 px² minimum land per continent

// Vast real-scale Great Ocean separating the 10 organic continents (traversed via Flying Mount or Khinh Công island-hopping)
export const SEA_CHANNEL_W = 7200;
export const CHASM_W = SEA_CHANNEL_W; // Compatibility alias
export const BRIDGE_W = 220; // Legacy compatibility export

export const WORLD_W = 248000; // Expanded Great Ocean world width (>> previous 152,340)
export const WORLD_H = 112000; // Expanded Great Ocean world height (>> previous 40,560)
export const CW = 1600; // Thiên Thành full original size inside Thảo Nguyên

// Compatibility aliases
export const RW = ZONE_W;
export const RH = ZONE_H;
export const GAP = CHASM_W;
export const WW = WORLD_W;
export const WH = WORLD_H;

export const REALMS = REALMS_16.map((r) => r.name);
export const MAX_LV = MAX_LEVEL; // Exact 16 Đại Cảnh Giới × 7 Tầng Nhỏ = 112 Cấp

export const TIER_COLORS = ['#f4f4f4', '#ffd54a', '#b66dff', '#2d1b4e', '#ff3355', '#ffd700'];
export const TIER_STROKE = ['#dcdcdc', '#ffe066', '#d8a6ff', '#ff4d6d', '#ff8fa3', '#fff4b8'];
export const TIER_NAMES = ['Trắng (10–99 năm)', 'Vàng (100–999 năm)', 'Tím (1.000–9.999 năm)', 'Đen (Vạn năm+)', 'Đỏ (Thập Vạn Niên)', 'Vàng Kim (Bách Vạn Niên)'];
export const SAFE_TIER_LIMIT = [1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5];

export const SAVE_KEY = 'dau_tu_dai_luc_save_v2'; // Backward-compatible key with auto-migration

export const realmLabel = (lv) => getRealmInfo(lv).label;

export const realmIndex = (lv) => getRealmInfo(lv).realmIndex;
export const xpNeed = (lv, playerOrMult = 1.0) => expForLevel(lv, playerOrMult);

export const safeNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const ringTierFromAge = (age) => {
  const a = safeNum(age, 10);
  if (a >= 10000) return 3;
  if (a >= 1000) return 2;
  if (a >= 100) return 1;
  return 0;
};

export const ringPowerMult = (ring) => {
  if (!ring) return 1;
  const age = Math.max(10, safeNum(ring.age ?? ring.years, 10));
  const tier = Math.max(0, safeNum(ring.tier, ringTierFromAge(age)));
  const ageFactor = Math.log10(age);
  const res = 0.9 + ageFactor * 0.28 + tier * 0.14;
  return Number.isFinite(res) ? res : 1;
};

export const ringCdFactor = (ring) => {
  if (!ring) return 1;
  const tier = Math.max(0, safeNum(ring.tier, 0));
  return Math.max(0.65, 1 - tier * 0.08);
};
