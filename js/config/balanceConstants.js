// ============================================================================
// CANONICAL GAME BALANCE CONSTANTS & FORMULAS (`js/config/balanceConstants.js`)
//
// Single Source of Truth for:
//   1. Dual-Tier Spirit Stones Economy (100 Hạ Phẩm = 1 Thượng Phẩm, integer totalHaPham)
//   2. Strict Drop Rules (Mob 30% -> 1 Hạ Phẩm; Ore 90% 2..3 / 10% 3..10; Boss Chest 20% KNB)
//   3. Anti-Exploit Pricing Scale (sellPrice = 30% buyPrice, strictly < buyPrice)
//   4. Smooth PostgreSQL-Safe Stat Curves (Lv.1 -> Lv.120: HP, Phys/Magic Power, MP, Def,
//      Khinh Công 100->200, Tu Vi, Đạo Hạnh < 250.000)
//   5. Lethal Counterplay Tribulation (Lôi Kiếp đánh đau, xuyên 50% giáp, né 0.9s / khiên / đan)
//   6. Idempotent Continuous Account Migration (`migrateLegacyGoldToHaPham`)
// ============================================================================

export const BALANCE_REBALANCE_VERSION = 2;
export const REALM_SYSTEM_VERSION = 3;
export const REALM_LAYERS = 7;
export const MAX_LEVEL = 112;                // Exact 16 Đại Cảnh Giới × 7 Tầng Nhỏ
export const ASCENSION_BOTTLENECK_LV = 63;   // Độ Kiếp Tầng 7 -> Cửu Trọng Phi Thăng Lôi Kiếp -> Lv.64 Ngụy Tiên Tầng 1

// Exact 16 Major Realms × 7 Layers (112 Levels)
export const REALMS_16 = Object.freeze([
  // Hạ Cảnh Giới (Lv.1–35)
  { idx: 0,  name: 'Luyện Khí',        tierGroup: 'ha_gioi',     tierBadge: 'Hạ Giới',   minLv: 1,   maxLv: 7 },
  { idx: 1,  name: 'Trúc Cơ',          tierGroup: 'ha_gioi',     tierBadge: 'Hạ Giới',   minLv: 8,   maxLv: 14 },
  { idx: 2,  name: 'Kết Đan',          tierGroup: 'ha_gioi',     tierBadge: 'Hạ Giới',   minLv: 15,  maxLv: 21 },
  { idx: 3,  name: 'Nguyên Anh',       tierGroup: 'ha_gioi',     tierBadge: 'Hạ Giới',   minLv: 22,  maxLv: 28 },
  { idx: 4,  name: 'Hóa Thần',         tierGroup: 'ha_gioi',     tierBadge: 'Hạ Giới',   minLv: 29,  maxLv: 35 },
  // Trung Cảnh Giới (Lv.36–56)
  { idx: 5,  name: 'Luyện Hư',         tierGroup: 'trung_gioi',  tierBadge: 'Trung Giới',minLv: 36,  maxLv: 42 },
  { idx: 6,  name: 'Hợp Thể',          tierGroup: 'trung_gioi',  tierBadge: 'Trung Giới',minLv: 43,  maxLv: 49 },
  { idx: 7,  name: 'Đại Thừa',         tierGroup: 'trung_gioi',  tierBadge: 'Trung Giới',minLv: 50,  maxLv: 56 },
  // Thượng Cảnh Giới (Lv.57–63)
  { idx: 8,  name: 'Độ Kiếp',          tierGroup: 'thuong_gioi', tierBadge: 'Thượng Giới',minLv: 57, maxLv: 63 },
  // Tiên Giới — Tiên Nhân (Lv.64–98)
  { idx: 9,  name: 'Ngụy Tiên',        tierGroup: 'tien_gioi',   tierBadge: 'Tiên Giới', minLv: 64,  maxLv: 70 },
  { idx: 10, name: 'Chân Tiên',        tierGroup: 'tien_gioi',   tierBadge: 'Tiên Giới', minLv: 71,  maxLv: 77 },
  { idx: 11, name: 'Kim Tiên',         tierGroup: 'tien_gioi',   tierBadge: 'Tiên Giới', minLv: 78,  maxLv: 84 },
  { idx: 12, name: 'Thái Ất Ngọc Tiên',tierGroup: 'tien_gioi',   tierBadge: 'Tiên Giới', minLv: 85,  maxLv: 91 },
  { idx: 13, name: 'Đại La Kim Tiên',  tierGroup: 'tien_gioi',   tierBadge: 'Tiên Giới', minLv: 92,  maxLv: 98 },
  // Tiên Giới — Đỉnh Cao (Lv.99–112)
  { idx: 14, name: 'Tiên Đế',          tierGroup: 'dinh_cao',    tierBadge: 'Đỉnh Cao',  minLv: 99,  maxLv: 105 },
  { idx: 15, name: 'Đạo Tổ',           tierGroup: 'dinh_cao',    tierBadge: 'Đỉnh Cao',  minLv: 106, maxLv: 112 },
]);

export function getRealmInfo(lv = 1) {
  const clamped = clampLevel(lv);
  const rIdx = Math.min(REALMS_16.length - 1, Math.floor((clamped - 1) / REALM_LAYERS));
  const layer = ((clamped - 1) % REALM_LAYERS) + 1;
  const def = REALMS_16[rIdx];
  return {
    lv: clamped,
    realmIndex: rIdx,
    realmName: def.name,
    layer,
    tierGroup: def.tierGroup,
    tierBadge: def.tierBadge,
    isBottleneck: clamped < MAX_LEVEL && layer === REALM_LAYERS,
    isAscensionBottleneck: clamped === ASCENSION_BOTTLENECK_LV,
    isAscensionGate: clamped === ASCENSION_BOTTLENECK_LV,
    isImmortal: clamped >= 64,
    label: `${def.name} Tầng ${layer}`,
  };
}

export function isBottleneckLevel(lv = 1) {
  const l = clampLevel(lv);
  return l > 0 && l < MAX_LEVEL && (l % REALM_LAYERS === 0);
}

/**
 * Realm-preserving migration from legacy 12×9 (Lv.1..108) -> canonical 16×7 (Lv.1..112):
 *   - Old Lv.1..81 (9 mortal realms × 9 layers) preserves exact Major Realm 0..8 and maps layer 1..9 -> 1..7
 *   - Old Lv.82..108 (Chân Tiên / Kim Tiên / Đại La Kim Tiên) preserves Immortal rank inside Lv.71..98!
 */
export function mapLegacyLevel108To112(oldLv = 1) {
  const l = Math.max(1, Math.min(108, Math.floor(Number(oldLv) || 1)));
  const oldRealm = Math.floor((l - 1) / 9); // 0..11
  const oldLayer = ((l - 1) % 9) + 1;       // 1..9
  const newLayer = Math.max(1, Math.min(7, Math.round(((oldLayer - 1) / 8) * 6) + 1));
  if (oldRealm <= 8) {
    // Luyện Khí (0) .. Độ Kiếp (8) -> exact same realm index in 16×7!
    return oldRealm * REALM_LAYERS + newLayer;
  }
  // Old 9 (Chân Tiên) -> 10, Old 10 (Kim Tiên) -> 11, Old 11 (Đại La Kim Tiên) -> 13
  const immortalRealmMap = { 9: 10, 10: 11, 11: 13 };
  const targetRealm = immortalRealmMap[oldRealm] ?? 10;
  return Math.min(MAX_LEVEL, targetRealm * REALM_LAYERS + newLayer);
}

export function legacyExpNeedV2(lv = 1) {
  const l = Math.max(1, Math.floor(Number(lv) || 1));
  return Math.round(80 + l * 45 + Math.pow(l, 2.15) * 3.8);
}

// ----------------------------------------------------------------------------
// 1. DUAL-TIER SPIRIT STONES & DROP RULES
// ----------------------------------------------------------------------------
export const LT_EXCHANGE_RATE = 100; // 1 Linh Thạch Thượng Phẩm = 100 Linh Thạch Hạ Phẩm
export const THUONG = 100;           // Helper multiplier for readable price tables

export const MOB_DROP_CHANCE = 0.30; // Exact 30% chance to drop EXACTLY 1 Linh Thạch Hạ Phẩm
export const MOB_DROP_AMOUNT = 1;

export const ORE_COMMON_CHANCE = 0.90; // 90%: 2 or 3 Hạ Phẩm; 10%: 3..10 Hạ Phẩm (low-weighted)
export const ORE_MAX_DROP = 10;

export const BOSS_CHEST_DIAMOND_CHANCE = 0.20; // Exact 20% on Boss/Main Reward chests ONLY!
export const BOSS_CHEST_DIAMOND_CAPS = Object.freeze({
  1: 2,  // B1: 1–2 Kim Cương
  2: 4,  // B2: 1–4 Kim Cương
  3: 6,  // B3: 1–6 Kim Cương
  4: 8,  // B4: 1–8 Kim Cương
  5: 10, // B5: 1–10 Kim Cương
});

/**
 * Default Mob drop roll (Overworld + fallback reference):
 *   - 30% -> EXACTLY 1 Linh Thạch Hạ Phẩm
 *   - 70% -> 0
 *   - NEVER returns >= 2 and NEVER drops Thượng Phẩm!
 */
export function rollMobLinhThachHaPhamDrop(rng = Math.random) {
  return rng() < MOB_DROP_CHANCE ? MOB_DROP_AMOUNT : 0;
}

/**
 * Ore Mining drop roll (Khai Thác Mỏ Nguyên Thạch):
 *   - 90% -> random 2 or 3 Hạ Phẩm
 *   - 10% (nhân phẩm) -> 3..10 Hạ Phẩm (low-weighted, hard max 10)
 */
export function rollOreLinhThachHaPhamDrop(rng = Math.random) {
  if (rng() < ORE_COMMON_CHANCE) {
    return rng() < 0.5 ? 2 : 3;
  }
  // Low-weighted distribution over [3..10]: 3(26%), 4(22%), 5(17%), 6(13%), 7(9%), 8(6%), 9(4%), 10(3%)
  const r = rng();
  if (r < 0.26) return 3;
  if (r < 0.48) return 4;
  if (r < 0.65) return 5;
  if (r < 0.78) return 6;
  if (r < 0.87) return 7;
  if (r < 0.93) return 8;
  if (r < 0.97) return 9;
  return ORE_MAX_DROP;
}

/**
 * Elite / World Boss / Floor Chest Spirit Stone range (in Hạ Phẩm):
 */
export function rollEliteLinhThachHaPham(tier = 1, rng = Math.random) {
  const t = Math.max(1, Math.min(5, tier | 0));
  const min = 5 + (t - 1) * 6;
  const max = Math.min(45, min + 14);
  return min + Math.floor(rng() * (max - min + 1));
}

export function rollWorldBossLinhThachHaPham(lv = 15, rng = Math.random) {
  const tier = Math.max(1, Math.min(5, Math.ceil(Math.max(1, lv) / 22)));
  const ranges = [
    [50, 120],     // B1: 50 Hạ – 1.2 Thượng
    [150, 320],    // B2: 1.5 – 3.2 Thượng
    [350, 750],    // B3: 3.5 – 7.5 Thượng
    [700, 1500],   // B4: 7 – 15 Thượng
    [1200, 3500],  // B5: 12 – 35 Thượng
  ];
  const [lo, hi] = ranges[tier - 1] || ranges[0];
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/**
 * Exact mirror of PostgreSQL `rpc_dungeon_claim_chest` diamond roll for audits.
 * Production dungeon chest drops are ALWAYS rolled authoritatively on PostgreSQL!
 */
export function rollBossChestDiamondDrop(tier = 1, chestType = 'boss', rng = Math.random) {
  if (chestType !== 'boss' && chestType !== 'main_reward') return 0;
  const t = Math.max(1, Math.min(5, tier | 0));
  const cap = BOSS_CHEST_DIAMOND_CAPS[t] || 2;
  if (rng() >= BOSS_CHEST_DIAMOND_CHANCE) return 0;
  return Math.min(cap, Math.max(1, 1 + Math.floor(rng() * cap)));
}

// ----------------------------------------------------------------------------
// 2. ANTI-EXPLOIT PRICING CONSTANTS (ALL PRICES IN totalHaPham; 100 = 1 Thượng)
// ----------------------------------------------------------------------------
export function calcSellPrice(buyPriceHaPham, ratio = 0.30) {
  const b = Math.max(1, Math.floor(Number(buyPriceHaPham) || 1));
  const r = Math.max(0.25, Math.min(0.35, Number(ratio) || 0.30));
  let s = Math.max(1, Math.round(b * r));
  if (s >= THUONG) {
    s = Math.max(1, Math.round(s / THUONG)) * THUONG;
  }
  return s >= b ? Math.max(1, b >= THUONG ? Math.max(THUONG, b - THUONG) : b - 1) : s;
}

// 6 Faction Active Skill learning fees (1 -> 25 Thượng Phẩm)
export const SKILL_LEARN_FEES_HA_PHAM = Object.freeze([
  1 * THUONG,   // Chiêu 1: 1 Thượng Phẩm
  3 * THUONG,   // Chiêu 2: 3 Thượng Phẩm
  6 * THUONG,   // Chiêu 3: 6 Thượng Phẩm
  11 * THUONG,  // Chiêu 4: 11 Thượng Phẩm
  17 * THUONG,  // Chiêu 5: 17 Thượng Phẩm
  25 * THUONG,  // Chiêu 6 (Tuyệt Kỹ): 25 Thượng Phẩm
]);

// Equipment Enhancement Costs (+1 -> +15) in totalHaPham:
// +1: 50 Hạ | +4: 3 Thượng | +7: 25 Thượng | +10: 120 Thượng | +12..+14: 1.200–4.500 Thượng | +15: 15.000 Thượng
export const ENHANCE_GOLD_COSTS_HA_PHAM = Object.freeze([
  0,               // 0 unused
  50,              // +1:  50 Hạ Phẩm
  1 * THUONG,      // +2:  1 Thượng Phẩm
  2 * THUONG,      // +3:  2 Thượng Phẩm (Single-Denomination!)
  3 * THUONG,      // +4:  3 Thượng Phẩm
  6 * THUONG,      // +5:  6 Thượng Phẩm
  12 * THUONG,     // +6:  12 Thượng Phẩm
  25 * THUONG,     // +7:  25 Thượng Phẩm
  45 * THUONG,     // +8:  45 Thượng Phẩm
  75 * THUONG,     // +9:  75 Thượng Phẩm
  120 * THUONG,    // +10: 120 Thượng Phẩm
  400 * THUONG,    // +11: 400 Thượng Phẩm
  1200 * THUONG,   // +12: 1.200 Thượng Phẩm
  2500 * THUONG,   // +13: 2.500 Thượng Phẩm
  4500 * THUONG,   // +14: 4.500 Thượng Phẩm
  15000 * THUONG,  // +15: 15.000 Thượng Phẩm (siêu đắt đỏ)
]);

// Diamond (Kim Cương / KNB) Utility & Premium Catalog (10 ít · 100 vừa · 1.000 nhiều)
export const DIAMOND_SHOP_PRICES = Object.freeze({
  resetStats: 15,          // Tẩy điểm (10–40 KC)
  renameCard: 25,          // Đổi tên (10–40 KC)
  tribulationCharm: 30,    // Phù bảo hộ Lôi Kiếp (10–40 KC)
  expandWarehouse: 90,     // Mở rộng kho (80–220 KC)
  mountMid: 150,           // Thú cưỡi tầm trung (80–220 KC)
  mountHigh: 550,          // Linh thú cao cấp (500–1.200 KC)
  mountDragon: 950,        // Thái Cổ Kim Long (500–1.200 KC)
  supremeCostume: 1150,    // Ngoại trang cực phẩm (500–1.200 KC)
});

// ----------------------------------------------------------------------------
// 3. CONTINUOUS LEGACY CURRENCY MIGRATION (LOCK #2)
//    - Keep exact value as totalHaPham for <= 500.000 (<= 5.000 Thượng Phẩm)
//    - Smooth monotonic compression ONLY above 500.000 with hard cap 2.500.000 (25.000 Thượng)
// ----------------------------------------------------------------------------
export const LEGACY_GOLD_KEEP_THRESHOLD = 500_000;   // 5.000 Thượng Phẩm
export const LEGACY_GOLD_HARD_CAP = 2_500_000;       // 25.000 Thượng Phẩm

export function migrateLegacyGoldToHaPham(oldGold) {
  const n = Math.max(0, Math.floor(Number(oldGold) || 0));
  if (n <= LEGACY_GOLD_KEEP_THRESHOLD) return n;
  const excess = n - LEGACY_GOLD_KEEP_THRESHOLD;
  const compressedExtra = Math.round(
    (LEGACY_GOLD_HARD_CAP - LEGACY_GOLD_KEEP_THRESHOLD) * (1 - Math.exp(-excess / 6_000_000))
  );
  return Math.min(LEGACY_GOLD_HARD_CAP, LEGACY_GOLD_KEEP_THRESHOLD + compressedExtra);
}

// ----------------------------------------------------------------------------
// 4. CANONICAL STAT CURVES (Lv.1 -> Lv.120, PostgreSQL-Safe)
// ----------------------------------------------------------------------------
export function clampLevel(lv) {
  const n = Math.floor(Number(lv) || 1);
  return Math.max(1, Math.min(MAX_LEVEL, n));
}

export function calcCanonicalBaseHp(lv, fac = null) {
  const l = clampLevel(lv);
  const bs = fac?.baseStats || {};
  const rawBase = Number(bs.baseHP);
  const roleFactor = Number.isFinite(rawBase) ? Math.max(0.84, Math.min(1.26, rawBase / 168)) : 1.0;
  const rawCurve = 190 + (l - 1) * 18 + Math.pow(l - 1, 2.08) * 0.45;
  return Math.round(rawCurve * roleFactor);
}

export function calcCanonicalBaseMp(lv, fac = null) {
  const l = clampLevel(lv);
  const bs = fac?.baseStats || {};
  const rawBase = Number(bs.baseMP);
  const roleFactor = Number.isFinite(rawBase) ? Math.max(0.86, Math.min(1.25, rawBase / 110)) : 1.0;
  const rawCurve = 95 + (l - 1) * 10.5 + Math.pow(l - 1, 1.95) * 0.21;
  return Math.round(rawCurve * roleFactor);
}

export function calcCanonicalBasePower(lv, fac = null, channel = 'physical') {
  const l = clampLevel(lv);
  const bs = fac?.baseStats || {};
  const isPrimary = (fac?.primaryPowerType || 'physical') === channel;
  const isHybrid = fac?.roleTag && /Lai|Đấu Pháp|Chiến Pháp|Hỗ Trợ/.test(fac.roleTag);
  const refRaw = channel === 'magic'
    ? Number(bs.baseMagicPower ?? bs.baseSkillAtk ?? 16)
    : Number(bs.basePhysicalPower ?? bs.baseAtk ?? 16);
  const rawBias = Number.isFinite(refRaw) ? Math.max(0.72, Math.min(1.22, refRaw / 17.5)) : 1.0;
  let alignMult = isPrimary ? 1.04 : (isHybrid ? 0.82 : 0.62);
  // Keep Support pure offensive power strictly lower than DPS roles
  if (fac?.archetype === 'pure_support' || fac?.roleTag === 'Hỗ Trợ Thuần') {
    alignMult *= 0.72;
  }
  const rawCurve = 15 + (l - 1) * 2.2 + Math.pow(l - 1, 1.98) * 0.068;
  return Math.max(8, Math.round(rawCurve * rawBias * alignMult));
}

export function calcCanonicalBaseDef(lv, fac = null, channel = 'physical') {
  const l = clampLevel(lv);
  const bs = fac?.baseStats || {};
  const refRaw = channel === 'magic'
    ? Number(bs.magicDef ?? bs.baseDef ?? 9)
    : Number(bs.physicalDef ?? bs.baseDef ?? 9);
  const roleFactor = Number.isFinite(refRaw) ? Math.max(0.78, Math.min(1.38, refRaw / 9.5)) : 1.0;
  const rawCurve = 12 + (l - 1) * 0.72;
  return Math.max(4, Math.round(rawCurve * roleFactor));
}

/**
 * Smooth Armor / Magic Resist Mitigation: `100 / (100 + effDef)`
 * Gives smooth 12% -> 62% damage reduction (eliminates 0-damage & 1-shot extremes).
 */
export function calcDefenseMitigation(effDef) {
  const d = Math.max(0, Number(effDef) || 0);
  return 100 / (100 + d);
}

// ----------------------------------------------------------------------------
// 5. MANA COSTS, REGEN, KHINH CÔNG, TU VI & ĐẠO HẠNH
// ----------------------------------------------------------------------------
export const BASIC_ATTACK_MP_GAIN_ON_HIT = 2;
export const MP_REGEN_PCT_OUT_OF_COMBAT = 0.035; // +3.5% maxMP / sec out of combat
export const MP_REGEN_PCT_IN_COMBAT = 0.012;     // +1.2% maxMP / sec in combat
export const COMBAT_RECENT_WINDOW_SEC = 4.0;

/**
 * Canonical Skill Mana Cost (percentage of maxMP by slot index):
 *   - Slot 0–2 (1–3): 5%, 6%, 7% maxMP
 *   - Slot 3–4 (4–5): 10%, 12% maxMP
 *   - Slot 5 (Ult 6): 19% maxMP
 *   - Slot 6 (`summon_skeleton`): 2% maxMP (strict rule)
 */
export function getCanonicalSkillManaCost(P, slotIdx = 0, skillDef = null) {
  const maxMp = Math.max(30, Number(P?.mmp ?? P?.maxMP) || 120);
  if (skillDef?.id === 'summon_skeleton') {
    return Math.max(1, Math.round(maxMp * 0.02));
  }
  const slotPcts = [0.05, 0.06, 0.07, 0.10, 0.12, 0.19, 0.02];
  const pct = slotPcts[Math.max(0, Math.min(slotPcts.length - 1, slotIdx | 0))] || 0.06;
  return Math.max(4, Math.round(maxMp * pct));
}

// Progressive Khinh Công Profile by Realm & Minor Layer (16 Realms × 7 Layers):
//   Luyện Khí (1–7):       pool 35 -> 50 (+2.5/layer), drain 14/s (~2.5–3.5s flight!), dash 18, speed ×1.12
//   Trúc Cơ – Kết Đan:     pool 60 -> 90,  drain 11/s,   dash 16, speed ×1.22
//   Nguyên Anh – Hóa Thần: pool 100 -> 130,drain 9/s,    dash 15, speed ×1.32
//   Luyện Hư – Đại Thừa:   pool 140 -> 180,drain 7.5/s,  dash 14, speed ×1.42
//   Độ Kiếp:               pool 190 -> 210,drain 6.5/s,  dash 13, speed ×1.50
//   Ngụy Tiên -> Đại La:   pool 220 -> 280,drain 5.0->4.0/s, dash 12, speed ×1.65
//   Tiên Đế – Đạo Tổ:      pool 290 -> 320,drain 3.5/s,  dash 10, speed ×1.85
export const KHINH_CONG_FLY_DRAIN_PER_SEC = 7.0;
export const KHINH_CONG_DASH_COST = 15;
export const KHINH_CONG_REGEN_GROUND_MOVE = 12.0;
export const KHINH_CONG_REGEN_GROUND_IDLE = 16.0;

export function getKhinhCongProfile(lv = 1) {
  const l = clampLevel(lv);
  if (l <= 7) {
    const t = (l - 1) / 6;
    return { max: Math.round((35 + t * 15) * 10) / 10, drainPerSec: 14.0, dashCost: 18, speedMult: 1.12, regenMove: 10.0, regenIdle: 14.0 };
  }
  if (l <= 21) {
    const t = (l - 8) / 13;
    return { max: Math.round(60 + t * 30), drainPerSec: 11.0, dashCost: 16, speedMult: 1.22, regenMove: 12.0, regenIdle: 16.0 };
  }
  if (l <= 35) {
    const t = (l - 22) / 13;
    return { max: Math.round(100 + t * 30), drainPerSec: 9.0, dashCost: 15, speedMult: 1.32, regenMove: 14.0, regenIdle: 19.0 };
  }
  if (l <= 56) {
    const t = (l - 36) / 20;
    return { max: Math.round(140 + t * 40), drainPerSec: 7.5, dashCost: 14, speedMult: 1.42, regenMove: 16.0, regenIdle: 22.0 };
  }
  if (l <= 63) {
    const t = (l - 57) / 6;
    return { max: Math.round(190 + t * 20), drainPerSec: 6.5, dashCost: 13, speedMult: 1.50, regenMove: 18.0, regenIdle: 25.0 };
  }
  if (l <= 98) {
    const t = (l - 64) / 34;
    return {
      max: Math.round(220 + t * 60),
      drainPerSec: Math.round((5.0 - t * 1.0) * 100) / 100,
      dashCost: 12,
      speedMult: 1.65,
      regenMove: 21.0,
      regenIdle: 29.0,
    };
  }
  const t = (l - 99) / 13;
  return { max: Math.round(290 + t * 30), drainPerSec: 3.5, dashCost: 10, speedMult: 1.85, regenMove: 25.0, regenIdle: 34.0 };
}

export function getKhinhCongMaxByRealm(lv = 1) {
  return getKhinhCongProfile(lv).max;
}

// Piecewise-smooth slow-and-steady Tu Vi anchors (2.5x-3x slower, strictly < 300.000 DB safe!)
//   Lv.1=220 | Lv.7=950 | Lv.21=7.500 | Lv.35=26.000 | Lv.56=75.000 | Lv.63=115.000 | Lv.112=278.000
const EXP_ANCHORS = [
  [1, 220],
  [7, 950],
  [14, 3400],
  [21, 7500],
  [28, 15200],
  [35, 26000],
  [42, 41000],
  [49, 57000],
  [56, 75000],
  [63, 115000],
  [77, 156000],
  [91, 202000],
  [105, 248000],
  [112, 278000],
];

export function expForLevel(lv = 1, multOrPlayer = 1.0) {
  const l = clampLevel(lv);
  let base = 278000;
  for (let i = 0; i < EXP_ANCHORS.length - 1; i++) {
    const [x0, y0] = EXP_ANCHORS[i];
    const [x1, y1] = EXP_ANCHORS[i + 1];
    if (l >= x0 && l <= x1) {
      const t = (l - x0) / Math.max(1, x1 - x0);
      base = Math.round(y0 + (y1 - y0) * Math.pow(t, 1.08));
      break;
    }
  }
  let mult = 1.0;
  if (typeof multOrPlayer === 'number' && Number.isFinite(multOrPlayer) && multOrPlayer > 0) {
    mult = multOrPlayer;
  } else if (multOrPlayer && typeof multOrPlayer === 'object') {
    const m = Number(multOrPlayer._expCostMultiplier ?? multOrPlayer.stats?.expCostMultiplier);
    if (Number.isFinite(m) && m > 0) mult = m;
  }
  const scaled = Math.round(base * mult);
  return mult === 1.0 ? Math.min(295_000, scaled) : scaled;
}

/**
 * Canonical Đạo Hạnh (`< 250.000`, integer) aligned to 16 Realms × 7 Layers (Lv.1 -> Lv.112)
 */
export function computeCanonicalDaoHanh(P, gearPowerSum = 0, enhSum = 0, ringScore = 0) {
  if (!P || typeof P !== 'object') return 100;
  const lv = clampLevel(P.lv || 1);
  const rIdx = Math.floor((lv - 1) / REALM_LAYERS);
  const a = P.attrs || {};
  const attrSum =
    (Number(a.str) || 5) +
    (Number(a.spi) || 5) +
    (Number(a.con) || 5) +
    (Number(a.agi) || 5) +
    (Number(a.men) || 5);
  const lvScore = 65 + lv * 24 + Math.pow(lv, 2.02) * 3.05;
  const realmBonus = rIdx * rIdx * 175;
  const attrScore = Math.max(0, attrSum - 25) * 14 + 35;
  const gearScore = Math.round(Math.max(0, Number(gearPowerSum) || 0) * 1.65);
  const enhScore = Math.round(Math.max(0, Number(enhSum) || 0) * 120);
  const ascBonus = P.ascended ? 6500 : 0;
  const total = lvScore + realmBonus + attrScore + gearScore + enhScore + Math.round(Number(ringScore) || 0) + ascBonus;
  return Math.min(249_999, Math.max(100, Math.round(total)));
}

// ----------------------------------------------------------------------------
// 6. LETHAL COUNTERPLAY TRIBULATION (LÔI KIẾP ĐÁNH ĐAU)
// ----------------------------------------------------------------------------
export const TRIBULATION_WARNING_SEC = 0.90;
export const TRIBULATION_ARMOR_PEN = 0.50;      // Ignores 50% Armor & Magic Resist!
export const TRIBULATION_FINAL_BOLT_MULT = 1.45;
export const TRIBULATION_DODGE_MITIGATION = 0.45; // -45% dmg when dashing/dodging out of core
export const TRIBULATION_SHIELD_MITIGATION = 0.40; // -40% dmg when Shield / Hộ Thể active
export const TRIBULATION_FAIL_HP_PCT = 0.30;    // Revive at 30% HP on fail
export const TRIBULATION_FAIL_XP_LOSS_PCT = 0.15; // Lose 15% current Tu Vi (NO level loss, NO gear break)
export const TRIBULATION_FAIL_COOLDOWN_SEC = 60;

/**
 * Returns the exact Tribulation lightning profile for the target breakthrough level:
 *   - Trúc Cơ (rIdx <= 1):         3 bolts, 22%–28% MaxHP/bolt (+ final ×1.45)
 *   - Kim Đan (rIdx === 2):        5 bolts, 26%–34% MaxHP/bolt (+ final ×1.45)
 *   - Nguyên Anh (rIdx === 3):     6 bolts, 30%–38% MaxHP/bolt (+ final ×1.45)
 *   - Hóa Thần -> Chân Tiên (>=4): 9 bolts, 34%–46% MaxHP/bolt (+ final ×1.45)
 */
export function getTribulationProfile(targetLv = 8, forceAscension = false) {
  const lv = clampLevel(targetLv);
  const rIdx = Math.floor((lv - 1) / REALM_LAYERS);
  if (forceAscension || lv >= 64 || rIdx >= 4) {
    return {
      realmTier: lv >= 64 ? 'ascension_immortal' : 'hoa_than_plus',
      totalWaves: 9,
      minPct: 0.34,
      maxPct: 0.46,
      finalMult: TRIBULATION_FINAL_BOLT_MULT,
      warningSec: TRIBULATION_WARNING_SEC,
      armorPen: TRIBULATION_ARMOR_PEN,
      aftershockPct: 0.12,
    };
  }
  if (rIdx === 3) {
    return {
      realmTier: 'nguyen_anh',
      totalWaves: 6,
      minPct: 0.30,
      maxPct: 0.38,
      finalMult: TRIBULATION_FINAL_BOLT_MULT,
      warningSec: TRIBULATION_WARNING_SEC,
      armorPen: TRIBULATION_ARMOR_PEN,
      aftershockPct: 0.10,
    };
  }
  if (rIdx === 2) {
    return {
      realmTier: 'ket_dan',
      totalWaves: 5,
      minPct: 0.26,
      maxPct: 0.34,
      finalMult: TRIBULATION_FINAL_BOLT_MULT,
      warningSec: TRIBULATION_WARNING_SEC,
      armorPen: TRIBULATION_ARMOR_PEN,
      aftershockPct: 0.10,
    };
  }
  return {
    realmTier: 'truc_co',
    totalWaves: 3,
    minPct: 0.22,
    maxPct: 0.28,
    finalMult: TRIBULATION_FINAL_BOLT_MULT,
    warningSec: TRIBULATION_WARNING_SEC,
    armorPen: TRIBULATION_ARMOR_PEN,
    aftershockPct: 0.14,
  };
}

/**
 * Pure deterministic bolt damage calculator (used by live runtime AND unit tests).
 * Standing still without dodge/shield/pills MUST deal > 100% MaxHP across all waves!
 */
export function calcTribulationBoltDamage({
  maxHp = 500,
  wave = 1,
  totalWaves = 3,
  minPct = 0.22,
  maxPct = 0.28,
  finalMult = TRIBULATION_FINAL_BOLT_MULT,
  aftershockPct = 0.12,
  avgDefense = 25,
  dodged = false,
  shielded = false,
  pillResistPct = 0,
  intruderMult = 1.0,
} = {}) {
  const mhp = Math.max(50, Number(maxHp) || 500);
  const frac = totalWaves <= 1 ? 1 : Math.max(0, Math.min(1, (wave - 1) / (totalWaves - 1)));
  const basePct = minPct + (maxPct - minPct) * frac;
  const isFinal = wave >= totalWaves;
  // Direct core hit (un-dodged) includes Lôi Chấn aftershock; dodging avoids aftershock AND cuts bolt by 45%!
  const rawPct = (basePct * (isFinal ? finalMult : 1.0)) + (dodged ? 0 : aftershockPct);
  const rawDmg = mhp * rawPct;

  // Lôi Sát Xuyên Thấu: ignores 50% Armor & Magic Resist!
  const effDef = Math.max(0, Number(avgDefense) || 0) * (1 - TRIBULATION_ARMOR_PEN);
  // Cap passive defense reduction against Heavenly Tribulation at 28% so raw armor can never trivialize it
  const defMult = Math.max(0.72, calcDefenseMitigation(effDef));

  let dmg = rawDmg * defMult * Math.max(1, Number(intruderMult) || 1);
  if (dodged) dmg *= (1 - TRIBULATION_DODGE_MITIGATION);
  if (shielded) dmg *= (1 - TRIBULATION_SHIELD_MITIGATION);
  const pRed = Math.max(0, Math.min(60, Number(pillResistPct) || 0)) / 100;
  dmg *= (1 - pRed);
  return Math.max(10, Math.round(dmg));
}

// ----------------------------------------------------------------------------
// 7. OVERWORLD & DUNGEON MONSTER SCALING (MATCHES PLAYER CURVE)
// ----------------------------------------------------------------------------
export function calcBalancedMobHp(lv = 1, kind = 'normal') {
  const l = clampLevel(lv);
  const base = 135 + (l - 1) * 26 + Math.pow(l - 1, 1.98) * 0.55;
  if (kind === 'boss') return Math.round(base * 6.5);
  if (kind === 'elite') return Math.round(base * 2.4);
  return Math.round(base);
}

export function calcBalancedMobDamage(lv = 1, kind = 'normal') {
  const l = clampLevel(lv);
  const base = 14 + (l - 1) * 2.4 + Math.pow(l - 1, 1.85) * 0.045;
  if (kind === 'boss') return Math.round(base * 2.15);
  if (kind === 'elite') return Math.round(base * 1.45);
  return Math.round(base);
}

export function calcBalancedMobDef(lv = 1, kind = 'normal') {
  const l = clampLevel(lv);
  const base = 8 + (l - 1) * 0.68;
  if (kind === 'boss') return Math.round(base * 1.45);
  if (kind === 'elite') return Math.round(base * 1.2);
  return Math.round(base);
}

export function calcBalancedMobXp(lv = 1, kind = 'normal') {
  const l = clampLevel(lv);
  const need = expForLevel(l);
  // 2.5x-3.0x slower steady progression so players truly experience all 7 layers per realm!
  const div = Math.min(135, 22 + l * 1.05);
  const base = Math.max(8, Math.round(need / div));
  if (kind === 'boss') return Math.round(base * 6.0);
  if (kind === 'elite') return Math.round(base * 2.2);
  return base;
}

// ----------------------------------------------------------------------------
// 8. STAGE 1 PROGRESSION FRICTION, DURABILITY & BREAKTHROUGH BOTTLENECK ITEMS
// ----------------------------------------------------------------------------
export const OPEN_WORLD_DEATH_MIN_LV = 8; // Lv.1..7 (Luyện Khí) exempt from open-world death penalty!
export const OPEN_WORLD_DEATH_XP_LOSS_PCT = 0.05; // -5% current layer Tu Vi (NEVER drops level!)
export const OPEN_WORLD_DEATH_DURABILITY_LOSS = 10; // -10 durability on equipped gear
export const OPEN_WORLD_DEATH_RESPAWN_HP_PCT = 0.35;
export const OPEN_WORLD_DEATH_RESPAWN_MP_PCT = 0.35;
export const HEAVY_WOUND_DURATION_SEC = 120; // 2 minutes (-15% Phys/Magic Power, cleared by Pill/Inn/Homestead)
export const HEAVY_WOUND_POWER_PENALTY = 0.15;

export const DURABILITY_DEFAULT_MAX = 100;
export const DURABILITY_LOW_THRESHOLD = 20; // < 20 triggers warning & -30% item stats (keeps 70% even at 0 — NEVER breaks!)
export const DURABILITY_LOW_STAT_MULT = 0.70;

export const HOMESTEAD_TIER4_VEIN_MULT = 1.65; // +65% Tu Vi (safe home meditation)
export const HOMESTEAD_TIER4_PASSIVE_MULT = 1.30; // +30% away from home vein
export const WILD_VEIN_CAPTURED_MULT = 3.20; // +220% Tu Vi (high risk / high reward wild vein)

export const BREAKTHROUGH_BOTTLENECK_ITEMS = Object.freeze([
  {
    id: 'bt_truc_co_dan',
    name: 'Trúc Cơ Đan',
    minLv: 7,
    maxLv: 7,
    tier: 2,
    buyPrice: 2 * THUONG,
    sources: 'Đan Đường (Luyện Đan) · Điểm Danh Ngày 7 · Boss Thế Giới / Bí Cảnh Bậc 1 · Chợ Tự Do',
  },
  {
    id: 'bt_ket_dan_linh_qua',
    name: 'Kết Đan Linh Quả',
    minLv: 14,
    maxLv: 14,
    tier: 3,
    buyPrice: 4 * THUONG,
    sources: 'Đan Đường (Luyện Đan) · Boss Thế Giới / Bí Cảnh Bậc 2 · Chợ Tự Do',
  },
  {
    id: 'bt_nguyen_anh_dan',
    name: 'Nguyên Anh Tụ Hồn Đan',
    minLv: 21,
    maxLv: 21,
    tier: 3,
    buyPrice: 8 * THUONG,
    sources: 'Đan Đường (Luyện Đan) · Boss Thế Giới / Bí Cảnh Bậc 2–3 · Chợ Tự Do',
  },
  {
    id: 'bt_hoa_than_chau',
    name: 'Hóa Thần Linh Châu',
    minLv: 28,
    maxLv: 28,
    tier: 4,
    buyPrice: 15 * THUONG,
    sources: 'Đan Đường (Luyện Đan) · Boss Thế Giới / Bí Cảnh Bậc 3 · Chợ Tự Do',
  },
  {
    id: 'bt_hu_khong_tinh_hach',
    name: 'Hư Không Tinh Hạch',
    minLv: 35,
    maxLv: 56,
    tier: 4,
    buyPrice: 25 * THUONG,
    sources: 'Đan Đường (Luyện Đan) · Boss Thế Giới / Bí Cảnh Bậc 3–4 · Chợ Tự Do',
  },
  {
    id: 'bt_phi_thang_tien_dan',
    name: 'Phi Thăng Tiên Đan',
    minLv: 63,
    maxLv: 63,
    tier: 5,
    buyPrice: 50 * THUONG,
    sources: 'Đan Đường (Luyện Đan Cực Phẩm) · Boss Bậc 4–5 · Chợ Tự Do',
  },
  {
    id: 'bt_tien_dao_tinh_hoa',
    name: 'Tiên Đạo Tinh Hoa',
    minLv: 70,
    maxLv: 105,
    tier: 5,
    buyPrice: 80 * THUONG,
    sources: 'Boss Thánh Thiên Giới · Bí Cảnh Bậc 5 · Đan Đường · Chợ Tự Do',
  },
]);

export function getBreakthroughItemForLevel(lv = 7) {
  const l = clampLevel(lv);
  if (!isBottleneckLevel(l)) return null;
  for (const def of BREAKTHROUGH_BOTTLENECK_ITEMS) {
    if (l >= def.minLv && l <= def.maxLv) return def;
  }
  return l >= 70 ? BREAKTHROUGH_BOTTLENECK_ITEMS[BREAKTHROUGH_BOTTLENECK_ITEMS.length - 1] : BREAKTHROUGH_BOTTLENECK_ITEMS[0];
}
