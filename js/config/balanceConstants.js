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
  const s = Math.max(1, Math.round(b * r));
  return s >= b ? Math.max(1, b - 1) : s;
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
  180,             // +3:  1 Thượng · 80 Hạ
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
  return Math.max(1, Math.min(120, n));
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

// Khinh Công Pool by Realm Tier: 100 -> 120 -> 145 -> 170 -> 200
export const KHINH_CONG_FLY_DRAIN_PER_SEC = 7.0;
export const KHINH_CONG_DASH_COST = 15;
export const KHINH_CONG_REGEN_GROUND_MOVE = 12.0;
export const KHINH_CONG_REGEN_GROUND_IDLE = 16.0;

export function getKhinhCongMaxByRealm(lv = 1) {
  const l = clampLevel(lv);
  const rIdx = Math.floor((l - 1) / 9); // 0..13
  if (rIdx <= 1) return 100; // Luyện Khí / Trúc Cơ
  if (rIdx <= 3) return 120; // Kim Đan / Nguyên Anh
  if (rIdx <= 5) return 145; // Hóa Thần / Luyện Hư
  if (rIdx <= 7) return 170; // Hợp Thể / Đại Thừa
  return 200;                // Độ Kiếp / Chân Tiên / Kim Tiên / Đại La
}

/**
 * Canonical Tu Vi curve: `Math.round(80 + lv * 45 + Math.pow(lv, 2.15) * 3.8)`
 *   Lv.1 ~ 129 | Lv.50 ~ 19.476 | Lv.100 ~ 80.326 | Lv.120 ~ 117.785 (< 150.000)
 */
export function expForLevel(lv = 1) {
  const l = Math.max(1, Math.floor(Number(lv) || 1));
  return Math.round(80 + l * 45 + Math.pow(l, 2.15) * 3.8);
}

/**
 * Canonical Đạo Hạnh (`< 250.000`, integer):
 *   Luyện Khí (Lv.1–9):    100 – 800
 *   Độ Kiếp (Lv.73–81):    20.000 – 52.000
 *   Đại Thừa / Chân Tiên:  52.000 – 130.000
 */
export function computeCanonicalDaoHanh(P, gearPowerSum = 0, enhSum = 0, ringScore = 0) {
  if (!P || typeof P !== 'object') return 100;
  const lv = clampLevel(P.lv || 1);
  const rIdx = Math.floor((lv - 1) / 9);
  const a = P.attrs || {};
  const attrSum =
    (Number(a.str) || 5) +
    (Number(a.spi) || 5) +
    (Number(a.con) || 5) +
    (Number(a.agi) || 5) +
    (Number(a.men) || 5);
  const lvScore = 65 + lv * 24 + Math.pow(lv, 2.02) * 3.05;
  const realmBonus = rIdx * rIdx * 185;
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
export function getTribulationProfile(targetLv = 10, forceAscension = false) {
  const lv = clampLevel(targetLv);
  const rIdx = Math.floor((lv - 1) / 9);
  if (forceAscension || rIdx >= 4) {
    return {
      realmTier: 'hoa_than_plus',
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
      realmTier: 'kim_dan',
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
    // Center shockwave on direct un-dodged hit guarantees standing still is strictly lethal (>100% MaxHP)!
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
  // Smooth pacing: ~8-14 mobs early, ~35-55 mobs late; bosses grant substantial chunk
  const div = Math.min(58, 9 + l * 0.42);
  const base = Math.max(12, Math.round(need / div));
  if (kind === 'boss') return Math.round(base * 6.5);
  if (kind === 'elite') return Math.round(base * 2.4);
  return base;
}
