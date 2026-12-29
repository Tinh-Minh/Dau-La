import { getRootBonePenalties } from '../systems/rootBoneSystem.js';
import { getPassiveStatBonuses } from '../systems/skillLoadout.js';
import { getActiveBuffModifiers } from '../systems/supportBuffSystem.js';
import { getMountById } from '../systems/mounts.js';
import { MAX_LV, ringPowerMult } from '../config/constants.js';
import {
  BALANCE_REBALANCE_VERSION,
  REALM_SYSTEM_VERSION,
  calcCanonicalBaseHp,
  calcCanonicalBaseMp,
  calcCanonicalBasePower,
  calcCanonicalBaseDef,
  getKhinhCongMaxByRealm,
  getKhinhCongProfile,
  computeCanonicalDaoHanh,
  migrateLegacyGoldToHaPham,
  mapLegacyLevel108To112,
  legacyExpNeedV2,
  expForLevel,
  isBottleneckLevel,
  clampLevel,
} from '../config/balanceConstants.js';
import {
  computeInnateAndDantianBonuses,
  syncPillToxicityDetox,
} from '../config/cultivationTalents.js';
import { FACTIONS, FACTION_BY_ID, getFactionByIndex } from '../config/factions.js';
import { EQUIP_SLOTS, createEmptyEquip, checkItemRequirements, itemPowerScore, getEnhancedItemStats, migrateWeaponMagicStats, ensurePlayerGearDurability } from '../config/items.js';
import { computeEquippedSetBonuses } from '../data/equipmentSets40.js';

export function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function finiteOr(v, fallback = 0) {
  return safeNum(v, fallback);
}

export function getPlayerFaction(P) {
  if (P && P.factionId && FACTION_BY_ID[P.factionId]) return FACTION_BY_ID[P.factionId];
  if (P && P.soulIdx != null && FACTIONS[P.soulIdx]) return FACTIONS[P.soulIdx];
  return FACTIONS[0];
}

export function guardMax(ent) {
  if (!ent) return 6;
  const lv = Math.max(1, finiteOr(ent.lv ?? ent.level, 1));
  const conBonus = ent.attrs ? finiteOr(ent.attrs.con, 5) * 6 : 0;
  const facDef = finiteOr(ent.factionDef, 0);
  return Math.max(0, Math.round(lv * 6 + (finiteOr(ent.ar, 0) + finiteOr(ent.ae, 0) + facDef * 0.5) * 12 + finiteOr(ent.gb, 0) + conBonus));
}

export function createPlayer(name = 'Tu Sĩ', factionIdOrIdx = null) {
  let fac = FACTIONS[0];
  let soulIdx = 0;
  if (typeof factionIdOrIdx === 'string' && FACTION_BY_ID[factionIdOrIdx]) {
    fac = FACTION_BY_ID[factionIdOrIdx];
    soulIdx = Math.max(0, FACTIONS.indexOf(fac));
  } else if (typeof factionIdOrIdx === 'number' && FACTIONS[factionIdOrIdx]) {
    fac = FACTIONS[factionIdOrIdx];
    soulIdx = factionIdOrIdx;
  }

  const P = {
    name,
    factionId: fac.id,
    soulIdx,
    x: 460, y: 460,
    hp: 150, mhp: 150,
    mp: 85, mmp: 85,
    st: 100,
    lv: 1, xp: 0,
    ascended: false,
    face: 0,
    facingX: 1,
    cd: [0, 0, 0, 0, 0, 0, 0],
    ca: 0, cdash: 0, inv: 0,
    buff: 0, buffMult: 2.0,
    shieldHp: 0, shieldMax: 0, shieldTimer: 0,
    reflectPct: 0, reflectTimer: 0,
    partyBuffPct: 0, partyBuffTimer: 0,
    rings: [null, null, null, null, null, null, null],
    gold: 160,
    spiritCrystal: 0,
    balanceRebalanceVersion: BALANCE_REBALANCE_VERSION,
    realmSystemVersion: REALM_SYSTEM_VERSION,
    innateTalent: null,
    innateTalentPendingSync: false,
    daoHeartBonus: 0,
    pillToxicity: 0,
    pillToxicityUpdatedAt: Date.now(),
    pot: 3,
    ar: 0, wp: 0,
    factionDef: 0,
    bag: [],
    warehouse: [],
    eq: createEmptyEquip(),
    attrs: { str: 5, spi: 5, con: 5, agi: 5, men: 5 },
    statPts: 5,
    spentPts: 0,
    we: 0, skillWe: 0, ae: 0, gb: 0,
    eqPhysPower: 0, eqMagicPower: 0, eqPhysDef: 0, eqMagicDef: 0,
    physicalPower: 20, magicPower: 20, physicalDef: 10, magicDef: 10,
    learnedRareSkills: [],
    eqHp: 0, eqMp: 0, eqCrit: 0, eqSpd: 0,
    relicHD: false,
    med: false,
    ownedMounts: ['wind_wolf'],
    activeMountId: 'wind_wolf',
    mounted: false,
    mountCombatLock: 0,
    khinhCong: 35,
    khinhCongMax: 35,
    khinhCongActive: false,
    khinhCongAlt: 0,
    ownedFurnaces: ['furnace_bronze'],
    furnaceId: 'furnace_bronze',
    alchemyTalent: null,
    alchemyTalentChecked: false,
    pillBuffs: {},
    marrowUsed: 0,
    divineStatBonusCount: 0,
    dv: { x: 0, y: 0 }, dt: 0,
    gq: null, gt: 0, guardFlash: 0,
    absorbing: null,
    animState: 'idle',
    animTimer: 0,
    animDuration: 0,
    activeSkillIdx: -1,
    comboStep: 0,
    comboReset: 0,
    atkAnim: 0,
    atkAngle: 0,
  };
  recalcStats(P);
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.gq = guardMax(P);
  return P;
}

function calcBaseHp(lv, fac) {
  return calcCanonicalBaseHp(lv, fac);
}

function calcBaseMp(lv, fac) {
  return calcCanonicalBaseMp(lv, fac);
}

/**
 * Idempotent 1-time safe migration for existing accounts onto Dual-Tier Spirit Stones
 * & v2.15.0 Rebalanced Curves (Lock #2):
 *   - Keeps exact gold as totalHaPham for <= 500.000 (<= 5.000 Thượng Phẩm)
 *   - Smooth monotonic compression ONLY for excess above 500.000, hard cap 2.500.000 (25.000 Thượng)
 *   - Preserves 100% Kim Cương (spiritCrystal), Level, Realm, Class, Gear, Skills!
 */
export function migrateDualCurrencyAndRebalanceV1(P, factionOverride = null) {
  if (!P || typeof P !== 'object') return { migrated: false, P };
  if (Number(P.balanceRebalanceVersion) >= BALANCE_REBALANCE_VERSION) {
    return { migrated: false, P };
  }
  const prevGold = Math.max(0, Math.floor(Number(P.gold ?? P.linhThach) || 0));
  const nextHaPham = migrateLegacyGoldToHaPham(prevGold);
  P.gold = nextHaPham;
  P.linhThach = nextHaPham;
  // Preserve existing Kim Cương (spiritCrystal), level, realm, class, bag, eq, skills 100%
  if (!Number.isFinite(Number(P.spiritCrystal))) P.spiritCrystal = 0;
  P.balanceRebalanceVersion = BALANCE_REBALANCE_VERSION;
  recalcStats(P, factionOverride);
  P.hp = Math.min(P.mhp, Math.max(1, Number.isFinite(P.hp) ? P.hp : P.mhp));
  P.mp = Math.min(P.mmp, Math.max(0, Number.isFinite(P.mp) ? P.mp : P.mmp));
  P.khinhCongMax = getKhinhCongMaxByRealm(P.lv || 1);
  P.khinhCong = Math.min(P.khinhCongMax, Math.max(0, Number.isFinite(P.khinhCong) ? P.khinhCong : P.khinhCongMax));
  return { migrated: true, prevGold, nextHaPham, P };
}

/**
 * Idempotent 1-time safe migration onto 16 Realms × 7 Layers (MAX_LV = 112) & Cultivation Talents (Lock #3 & #5):
 *   - Maps legacy 12×9 level onto 16×7 without dropping Major Realm title
 *   - Preserves `P.ascended = true` for legacy Tiên Nhân (old lv >= 82)
 *   - Scales `P.xp` proportionally to new slow Tu Vi curve (clamped at Tầng 7 Bottleneck!)
 *   - Preserves 100% gear, currency, skills, mounts, disciples, and sect!
 */
export function migrateRealmsAndTalentsV3(P, factionOverride = null) {
  if (!P || typeof P !== 'object') return { migrated: false, P };
  if (Number(P.realmSystemVersion) >= REALM_SYSTEM_VERSION) {
    if (!Number.isFinite(Number(P.pillToxicity))) P.pillToxicity = 0;
    if (!Number.isFinite(Number(P.pillToxicityUpdatedAt))) P.pillToxicityUpdatedAt = Date.now();
    if (!Number.isFinite(Number(P.daoHeartBonus))) P.daoHeartBonus = 0;
    return { migrated: false, P };
  }
  const oldLv = Math.max(1, Math.floor(Number(P.lv) || 1));
  const oldXp = Math.max(0, Number(P.xp) || 0);
  const oldNeed = legacyExpNeedV2(oldLv);
  const xpRatio = Math.max(0, Math.min(1, oldXp / Math.max(1, oldNeed)));

  const newLv = clampLevel(mapLegacyLevel108To112(oldLv));
  if (oldLv >= 82) P.ascended = true;
  P.lv = newLv;
  P.realmSystemVersion = REALM_SYSTEM_VERSION;
  if (!Number.isFinite(Number(P.pillToxicity))) P.pillToxicity = 0;
  P.pillToxicityUpdatedAt = Date.now();
  if (!Number.isFinite(Number(P.daoHeartBonus))) P.daoHeartBonus = 0;

  recalcStats(P, factionOverride);
  const newNeed = expForLevel(newLv, P);
  const scaledXp = Math.round(xpRatio * newNeed);
  P.xp = isBottleneckLevel(newLv) ? Math.min(newNeed, scaledXp) : scaledXp;
  P.hp = Math.min(P.mhp, Math.max(1, Number.isFinite(P.hp) ? P.hp : P.mhp));
  P.mp = Math.min(P.mmp, Math.max(0, Number.isFinite(P.mp) ? P.mp : P.mmp));
  P.khinhCongMax = getKhinhCongMaxByRealm(P.lv || 1);
  P.khinhCong = Math.min(P.khinhCongMax, Math.max(0, Number.isFinite(P.khinhCong) ? P.khinhCong : P.khinhCongMax));
  return { migrated: true, oldLv, newLv, oldXp, newXp: P.xp, P };
}

export function normalizeLegacyPlayerDualStats(P, factionOverride = null) {
  if (!P) return P;
  const fac = factionOverride || getPlayerFaction(P);
  const isPhys = (fac?.primaryPowerType || 'physical') === 'physical';
  if (!Array.isArray(P.learnedRareSkills)) P.learnedRareSkills = [];
  if (P.attrs) {
    for (const k of ['str', 'spi', 'con', 'agi', 'men']) {
      const n = Number(P.attrs[k]);
      P.attrs[k] = Number.isFinite(n) ? Math.max(1, Math.round(n)) : 5;
    }
  }
  // Legacy saves may carry raw atk/def fields without eq/recalc
  const legacyAtk = finiteOr(P.atk, 0);
  const legacyDef = finiteOr(P.def, 0);
  if (legacyAtk > 0 && !Number.isFinite(Number(P.physicalPower))) {
    P.physicalPower = isPhys ? legacyAtk : Math.max(5, Math.round(legacyAtk * 0.45));
  }
  if (legacyAtk > 0 && !Number.isFinite(Number(P.magicPower))) {
    P.magicPower = isPhys ? Math.max(5, Math.round(legacyAtk * 0.45)) : legacyAtk;
  }
  if (legacyDef > 0 && !Number.isFinite(Number(P.physicalDef))) {
    P.physicalDef = Math.max(1, Math.round(legacyDef * (isPhys ? 1.1 : 0.9)));
  }
  if (legacyDef > 0 && !Number.isFinite(Number(P.magicDef))) {
    P.magicDef = Math.max(1, Math.round(legacyDef * (isPhys ? 0.9 : 1.1)));
  }
  ensurePlayerGearDurability(P);
  recalcStats(P, fac);
  return P;
}

export function hasHeavyWound(P, nowMs = Date.now()) {
  if (!P || typeof P !== 'object') return false;
  const until = Number(P.heavyWoundUntil || 0);
  return Number.isFinite(until) && until > nowMs;
}

export function getHeavyWoundRemainingSec(P, nowMs = Date.now()) {
  if (!hasHeavyWound(P, nowMs)) return 0;
  return Math.max(0, Math.ceil((Number(P.heavyWoundUntil) - nowMs) / 1000));
}

export function applyHeavyWound(P, durationSec = 120, nowMs = Date.now()) {
  if (!P || typeof P !== 'object') return 0;
  const dur = Math.max(10, Math.floor(Number(durationSec) || 120));
  P.heavyWoundUntil = Math.max(Number(P.heavyWoundUntil || 0), nowMs + dur * 1000);
  return P.heavyWoundUntil;
}

export function clearHeavyWound(P) {
  if (!P || typeof P !== 'object') return false;
  const had = hasHeavyWound(P);
  P.heavyWoundUntil = 0;
  return had;
}

export function computeCanonicalPlayerStats(P, factionOverride = null) {
  const safeP = P || {};
  const fac = factionOverride || getPlayerFaction(safeP);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = clampLevel(finiteOr(safeP.lv, 1));
  const realmIdx = Math.max(0, Math.floor((lv - 1) / 7));
  const a = safeP.attrs || { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  const str = finiteOr(a.str, 5);
  const spi = finiteOr(a.spi, 5);
  const con = finiteOr(a.con, 5);
  const agi = finiteOr(a.agi, 5);
  const men = finiteOr(a.men, 5);

  let eqPhysPower = 0, eqMagicPower = 0, eqPhysDef = 0, eqMagicDef = 0;
  let eqAtk = 0, eqSkillAtk = 0, eqDef = 0, eqHp = 0, eqMp = 0, eqGuard = 0, eqCrit = 0, eqSpd = 0;
  let eqCritDmg = 0, eqLifeSteal = 0, eqManaSteal = 0, eqArmorPen = 0, eqMagicPen = 0;
  let eqCdr = 0, eqAtkSpd = 0, eqDodge = 0, eqHpRegen = 0, eqMpRegen = 0, eqReflect = 0, eqDmgRed = 0;

  if (safeP.eq && typeof safeP.eq === 'object') {
    for (const s of EQUIP_SLOTS) {
      const it = safeP.eq[s];
      if (!it || !it.stats) continue;
      const st = getEnhancedItemStats(it);
      const pPwr = st.physicalPower != null ? finiteOr(st.physicalPower, 0) : finiteOr(st.atk, 0);
      const mPwr = st.magicPower != null ? finiteOr(st.magicPower, 0) : finiteOr(st.skillAtk, 0);
      const pDef = st.physicalDef != null ? finiteOr(st.physicalDef, 0) : finiteOr(st.def, 0);
      const mDef = st.magicDef != null ? finiteOr(st.magicDef, 0) : Math.round(finiteOr(st.def, 0) * 0.85);
      eqPhysPower += pPwr;
      eqMagicPower += mPwr;
      eqPhysDef += pDef;
      eqMagicDef += mDef;
      eqAtk += st.atk != null ? finiteOr(st.atk, 0) : pPwr;
      eqSkillAtk += st.skillAtk != null ? finiteOr(st.skillAtk, 0) : mPwr;
      eqDef += st.def != null ? finiteOr(st.def, 0) : Math.round((pDef + mDef) * 0.5);
      eqHp += finiteOr(st.hp, 0);
      eqMp += finiteOr(st.mp, 0);
      eqGuard += finiteOr(st.guard, 0);
      eqCrit += finiteOr(st.crit, 0);
      eqCritDmg += finiteOr(st.critDmg, 0);
      eqLifeSteal += finiteOr(st.lifeSteal, 0);
      eqManaSteal += finiteOr(st.manaSteal, 0);
      eqArmorPen += finiteOr(st.armorPen, 0);
      eqMagicPen += finiteOr(st.magicPen, 0);
      eqCdr += finiteOr(st.cdr, 0);
      eqAtkSpd += finiteOr(st.attackSpeed, 0);
      eqSpd += finiteOr(st.spd, 0);
      eqDodge += finiteOr(st.dodge, 0);
      eqHpRegen += finiteOr(st.hpRegen, 0);
      eqMpRegen += finiteOr(st.mpRegen, 0);
      eqReflect += finiteOr(st.reflectPct, 0);
      eqDmgRed += finiteOr(st.dmgReduction, 0);
    }
  }

  // Mix-and-Match 40 Equipment Sets Bonuses (stacks 2-piece & 4-piece across multiple sets simultaneously!)
  const setRes = computeEquippedSetBonuses(safeP.eq);
  const ss = setRes.totalStats;

  const pb = getPassiveStatBonuses(safeP);
  const sb = getActiveBuffModifiers(safeP);
  const rb = getRootBonePenalties(safeP);

  const equipPhysPower = Math.round(eqPhysPower + (safeP.relicHD ? 14 : 0) + finiteOr(pb.physicalPower ?? pb.atk, 0) + finiteOr(ss.physicalPower, 0) + finiteOr(safeP.bonusPhysicalPower, 0));
  const equipMagicPower = Math.round(eqMagicPower + (safeP.relicHD ? 10 : 0) + finiteOr(pb.magicPower ?? pb.skillAtk, 0) + finiteOr(ss.magicPower, 0) + finiteOr(safeP.bonusMagicPower, 0));
  const equipPhysDef = Math.round(eqPhysDef + finiteOr(pb.physicalDef ?? pb.def, 0) + finiteOr(ss.physicalDef, 0) + finiteOr(safeP.bonusPhysicalDef, 0));
  const equipMagicDef = Math.round(eqMagicDef + finiteOr(pb.magicDef ?? Math.round(finiteOr(pb.def, 0) * 0.85), 0) + finiteOr(ss.magicDef, 0) + finiteOr(safeP.bonusMagicDef, 0));
  const equipDefLegacy = Math.round(eqDef + finiteOr(pb.def, 0) + Math.round((finiteOr(ss.physicalDef, 0) + finiteOr(ss.magicDef, 0)) * 0.5));
  const equipHp = Math.round(eqHp + finiteOr(pb.hp, 0) + finiteOr(ss.hp, 0));
  const equipMp = Math.round(eqMp + finiteOr(pb.mp, 0) + finiteOr(ss.mp, 0));
  const equipGuard = Math.round(eqGuard + finiteOr(pb.guard, 0) + finiteOr(ss.guard, 0));
  const equipCrit = Math.round((eqCrit + finiteOr(pb.crit, 0) + finiteOr(ss.crit, 0)) * 10) / 10;
  const equipSpd = Math.round(eqSpd + finiteOr(pb.spd, 0) + finiteOr(ss.spd, 0));

  // STRICT 4-PART ADDITIVE INVARIANT: base + fromRealmAndStats + fromInnateAndDantian + fromEquipAndSet === rawTotal
  const baseHp = calcBaseHp(lv, fac);
  const attrHp = Math.round(con * 12);
  const baseMp = calcBaseMp(lv, fac);
  const attrMp = Math.round(spi * 7);

  // Decoupled Innate Physique + Spirit Root + Dan Tian Stage bonuses
  const innate = computeInnateAndDantianBonuses(safeP, baseHp, baseMp);

  const innateHp = Math.round(finiteOr(innate.hpFlat, 0));
  const hpRaw = baseHp + attrHp + innateHp + equipHp;
  const hpTotal = Math.max(40, Math.round(hpRaw * finiteOr(rb.hpMult, 1)));

  const innateMp = Math.round(finiteOr(innate.mpFlat, 0));
  const mpRaw = baseMp + attrMp + innateMp + equipMp;
  const mpTotal = Math.max(30, mpRaw);

  const physBase = Math.round(calcCanonicalBasePower(lv, fac, 'physical') + finiteOr(safeP.wp, 0) * 5);
  const physAttr = Math.round(str * 2.0);
  const innatePhys = Math.round((physBase + physAttr) * finiteOr(innate.physPct, 0));
  const physRaw = physBase + physAttr + innatePhys + equipPhysPower;
  const pillMult = safeP.pillBuffs && safeP.pillBuffs.atk ? finiteOr(safeP.pillBuffs.atk.mult, 1) : 1;
  const buffActiveMult = finiteOr(safeP.buff, 0) > 0 ? finiteOr(safeP.buffMult, 2.0) : 1;
  const heavyWoundActive = hasHeavyWound(safeP);
  const heavyWoundMult = heavyWoundActive ? 0.85 : 1.0;
  // Stage 1B: Bloodlust (+12% Power, +8% LifeSteal, -10% Phys/Magic Def per stack; max 3 stacks)
  const blStacks = (Number(safeP.bloodlustUntilMs || 0) > Date.now())
    ? Math.max(0, Math.min(3, Math.floor(Number(safeP.bloodlustStacks) || 0)))
    : 0;
  const bloodlustAtkMult = 1 + blStacks * 0.12;
  const bloodlustDefMult = Math.max(0.55, 1 - blStacks * 0.10);
  const bloodlustLsPct = blStacks * 8.0;
  const physPartyMult = 1 + (finiteOr(safeP.partyBuffTimer, 0) > 0 ? finiteOr(safeP.partyBuffPct, 0) : 0) + sb.atkPct + (sb.physicalPowerPct || 0);
  const physTotal = Math.max(1, Math.round(physRaw * buffActiveMult * pillMult * physPartyMult * finiteOr(rb.atkMult, 1) * heavyWoundMult * bloodlustAtkMult));

  const magicBase = Math.round(calcCanonicalBasePower(lv, fac, 'magic') + finiteOr(safeP.wp, 0) * 5);
  const magicAttr = Math.round(spi * 2.0);
  const innateMagic = Math.round((magicBase + magicAttr) * finiteOr(innate.magicPct, 0));
  const magicRaw = magicBase + magicAttr + innateMagic + equipMagicPower;
  const magicPartyMult = 1 + (finiteOr(safeP.partyBuffTimer, 0) > 0 ? finiteOr(safeP.partyBuffPct, 0) : 0) + sb.atkPct + (sb.magicPowerPct || 0);
  const magicTotal = Math.max(1, Math.round(magicRaw * buffActiveMult * pillMult * magicPartyMult * finiteOr(rb.atkMult, 1) * heavyWoundMult * bloodlustAtkMult));

  const facPDef = calcCanonicalBaseDef(lv, fac, 'physical');
  const facMDef = calcCanonicalBaseDef(lv, fac, 'magic');
  const facDef = Math.round((facPDef + facMDef) * 0.5);

  const pDefBase = finiteOr(safeP.ar, 0) * 2 + facPDef;
  const pDefAttr = Math.floor(con * 0.35);
  const innatePDef = Math.round((pDefBase + pDefAttr) * finiteOr(innate.physDefPct, 0));
  const pDefRaw = pDefBase + pDefAttr + innatePDef + equipPhysDef;
  const pDefTotal = Math.max(1, Math.round(pDefRaw * (1 + sb.defPct) * bloodlustDefMult));

  const mDefBase = Math.round(finiteOr(safeP.ar, 0) * 1.6) + facMDef;
  const mDefAttr = Math.floor(spi * 0.30) + Math.floor(con * 0.15);
  const innateMDef = Math.round((mDefBase + mDefAttr) * finiteOr(innate.magicDefPct, 0));
  const mDefRaw = mDefBase + mDefAttr + innateMDef + equipMagicDef;
  const mDefTotal = Math.max(1, Math.round(mDefRaw * (1 + sb.defPct) * bloodlustDefMult));

  const guardBase = Math.round(lv * 6 + (finiteOr(safeP.ar, 0) + facDef * 0.5) * 12);
  const guardAttr = Math.round(con * 6);
  const guardEq = Math.round(equipDefLegacy * 12 + equipGuard);
  const guardTotal = Math.max(0, guardBase + guardAttr + guardEq);

  const pillCrit = safeP.pillBuffs && safeP.pillBuffs.crit ? finiteOr(safeP.pillBuffs.crit.pct, 0) : 0;
  const baseCrit = finiteOr(bs.critRate, 6);
  const critAttr = Math.round(((men - 5) * 0.75) * 10) / 10;
  const critChance = Math.min(100, Math.max(0, Math.round((baseCrit + critAttr + equipCrit + pillCrit + sb.critRatePct + finiteOr(innate.critRate, 0)) * 10) / 10));

  const baseCritDmg = finiteOr(bs.critDmg, 155);
  const critDmgAttr = Math.round((men - 5) * 1.5);
  const critDmgEq = Math.round(eqCritDmg + finiteOr(ss.critDmg, 0) + finiteOr(innate.critDmg, 0));
  const critDmg = Math.max(120, Math.round(baseCritDmg + critDmgAttr + critDmgEq));

  const baseLifeStealPct = Math.round(finiteOr(bs.lifeSteal, 0.02) * 1000) / 10;
  const eqLifeStealPct = Math.round((eqLifeSteal + finiteOr(ss.lifeSteal, 0) + finiteOr(innate.lifeSteal, 0)) * 10) / 10;
  const lifeStealPct = Math.min(55, Math.max(0, Math.round((baseLifeStealPct + eqLifeStealPct + sb.lifestealPct * 100 + bloodlustLsPct) * 10) / 10));

  const eqManaStealPct = Math.round((eqManaSteal + finiteOr(ss.manaSteal, 0)) * 10) / 10;
  const manaStealPct = Math.min(35, Math.max(0, eqManaStealPct));

  const armorPen = Math.min(0.75, Math.max(0, finiteOr(bs.armorPen, 0.08) + (eqArmorPen + finiteOr(ss.armorPen, 0)) / 100 + sb.armorPenPct));
  const magicPen = Math.min(0.75, Math.max(0, finiteOr(bs.magicPen ?? bs.armorPen, 0.10) + (eqMagicPen + finiteOr(ss.magicPen, 0)) / 100 + sb.armorPenPct));
  const cdrPct = Math.min(0.45, Math.max(0, (eqCdr + finiteOr(ss.cdr, 0) + finiteOr(innate.cdr, 0)) / 100 + sb.cdrPct));
  const attackSpeed = Math.min(2.6, Math.max(0.5, (finiteOr(bs.attackSpeed, 1.0) + eqAtkSpd + finiteOr(ss.attackSpeed, 0)) * (1 + sb.atkSpeedPct)));
  const dodge = Math.min(55, Math.round((2 + agi * 0.45 + Math.max(0, (finiteOr(bs.moveSpeed, 155) - 155) * 0.12) + eqDodge + finiteOr(ss.dodge, 0) + finiteOr(innate.dodge, 0)) * 10) / 10);
  const hpRegen = Math.round(((eqHpRegen + finiteOr(ss.hpRegen, 0)) + hpTotal * finiteOr(innate.hpRegenPct, 0)) * 10) / 10;
  const mpRegen = Math.round((1.8 + spi * 0.18 + (finiteOr(bs.baseMP, 100) - 90) * 0.02 + eqMpRegen + finiteOr(ss.mpRegen, 0) + sb.mpRegenPerSec + mpTotal * finiteOr(innate.mpRegenPct, 0)) * 10) / 10;
  const reflectPct = Math.min(0.45, Math.max(0, (eqReflect + finiteOr(ss.reflectPct, 0)) / 100));
  const dmgReduction = Math.min(0.65, Math.max(0, finiteOr(bs.dmgReduction, 0.04) + (eqDmgRed + finiteOr(ss.dmgReduction, 0)) / 100 + sb.dmgReductionPct + finiteOr(innate.dmgReduction, 0)));
  const dashCdMult = Math.max(0.55, 1 - agi * 0.008);

  // 5 ACTIVE CULTIVATION STATS (v2.16.0 — every stat works in real combat & cultivation!)
  const spiritSense = Math.max(5, Math.round(10 + realmIdx * 6 + men * 1.4 + finiteOr(innate.spiritSense, 0)));
  const accuracyBonus = Math.min(35, Math.round(spiritSense * 0.14 * 10) / 10);
  const daoHeart = Math.min(100, Math.max(5, Math.round(12 + realmIdx * 3.5 + men * 0.65 + finiteOr(safeP.daoHeartBonus, 0) + finiteOr(innate.daoHeart, 0))));
  const critResist = Math.min(60, Math.max(0, Math.round((4 + realmIdx * 1.8 + con * 0.35 + men * 0.25 + finiteOr(innate.critResist, 0)) * 10) / 10));
  const tenacity = Math.min(50, Math.max(0, Math.round((3 + realmIdx * 1.6 + con * 0.35 + agi * 0.20 + finiteOr(innate.tenacity, 0)) * 10) / 10));
  const spiritPurity = Math.max(0, Math.round(finiteOr(innate.spiritPurity, 0) * 10) / 10);
  const pillToxicity = Math.max(0, Math.min(100, Math.round(finiteOr(innate.pillToxicity, 0) * 10) / 10));

  const pillTrib = (safeP.pillBuffs && safeP.pillBuffs.tribResist ? safeP.pillBuffs.tribResist.pct : 0) + (safeP.pillBuffs && safeP.pillBuffs.breakthrough ? safeP.pillBuffs.breakthrough.pct : 0);
  const daoHeartTribBonus = Math.min(18, Math.round(daoHeart * 0.18));
  const tribResist = Math.min(80, Math.round(men * 0.7) + pillTrib + daoHeartTribBonus);

  // Adaptive dominant channel (tie -> physical!)
  const dominantDamageType = magicTotal > physTotal ? 'magic' : 'physical';

  return {
    fac,
    pb,
    facDef,
    equipAtkLegacy: Math.round(eqAtk + (safeP.relicHD ? 14 : 0) + finiteOr(pb.atk, 0) + finiteOr(ss.physicalPower, 0)),
    equipSkillAtkLegacy: Math.round(eqSkillAtk + (safeP.relicHD ? 10 : 0) + finiteOr(pb.skillAtk, 0) + finiteOr(ss.magicPower, 0)),
    equipDefLegacy,
    equipGuard,
    equipCrit,
    equipSpd,
    dominantDamageType,
    activeSets: setRes.activeSets,
    setCounts: setRes.counts,
    innate,
    hp: { base: baseHp, fromRealmAndStats: attrHp, fromInnateAndDantian: innateHp, fromEquipAndSet: equipHp, attr: attrHp, eq: equipHp, rawTotal: hpRaw, total: hpTotal },
    mp: { base: baseMp, fromRealmAndStats: attrMp, fromInnateAndDantian: innateMp, fromEquipAndSet: equipMp, attr: attrMp, eq: equipMp, rawTotal: mpRaw, total: mpTotal },
    physicalPower: { base: physBase, fromRealmAndStats: physAttr, fromInnateAndDantian: innatePhys, fromEquipAndSet: equipPhysPower, attr: physAttr, eq: equipPhysPower, rawTotal: physRaw, total: physTotal },
    magicPower: { base: magicBase, fromRealmAndStats: magicAttr, fromInnateAndDantian: innateMagic, fromEquipAndSet: equipMagicPower, attr: magicAttr, eq: equipMagicPower, rawTotal: magicRaw, total: magicTotal },
    physicalDef: { base: pDefBase, fromRealmAndStats: pDefAttr, fromInnateAndDantian: innatePDef, fromEquipAndSet: equipPhysDef, attr: pDefAttr, eq: equipPhysDef, rawTotal: pDefRaw, total: pDefTotal },
    magicDef: { base: mDefBase, fromRealmAndStats: mDefAttr, fromInnateAndDantian: innateMDef, fromEquipAndSet: equipMagicDef, attr: mDefAttr, eq: equipMagicDef, rawTotal: mDefRaw, total: mDefTotal },
    guard: { base: guardBase, fromRealmAndStats: guardAttr, fromInnateAndDantian: 0, fromEquipAndSet: guardEq, attr: guardAttr, eq: guardEq, total: guardTotal },
    critChance,
    critDmg,
    lifeStealPct,
    lifeSteal: lifeStealPct / 100,
    manaStealPct,
    manaSteal: manaStealPct / 100,
    armorPen,
    magicPen,
    cdrPct,
    attackSpeed,
    dodge,
    hpRegen,
    mpRegen,
    reflectPct,
    dmgReduction,
    dashCdMult,
    tribResist,
    spiritSense,
    accuracyBonus,
    daoHeart,
    critResist,
    tenacity,
    spiritPurity,
    pillToxicity,
    dantianStage: innate.dantianStage,
    expCostMultiplier: innate.expCostMultiplier,
    tribulationDmgMultiplier: innate.tribulationDmgMultiplier,
    xpGainMult: innate.xpGainMult,
    elementalResonancePct: innate.elementalResonancePct,
    chaosInstability: innate.chaosInstability,
    attackRange: finiteOr(bs.attackRange, fac.basicRange || 220),
  };
}

/**
 * SINGLE ADAPTIVE DAMAGE CHANNEL RESOLVER:
 *   - magic > phys   -> 100% 'magic'    (mitigated by Magic Resist / magicPen)
 *   - phys >= magic  -> 100% 'physical' (mitigated by Armor / armorPen; tie -> physical!)
 * NEVER returns or deals both Physical + Magic in a single hit!
 */
export function resolveAdaptiveDamageChannel(attacker) {
  if (!attacker) {
    return { damageType: 'physical', attackPower: 20, physPower: 20, magicPower: 0 };
  }
  let phys;
  let magic;
  if (attacker.stats && Number.isFinite(Number(attacker.stats.physPower)) && Number.isFinite(Number(attacker.stats.magicPower)) && attacker._useExplicitStats) {
    phys = Math.max(0, Number(attacker.stats.physPower));
    magic = Math.max(0, Number(attacker.stats.magicPower));
  } else if (attacker.attrs || attacker.eq || attacker.factionId) {
    const c = computeCanonicalPlayerStats(attacker);
    phys = c.physicalPower.total;
    magic = c.magicPower.total;
  } else {
    phys = Math.max(0, finiteOr(attacker.physicalPower ?? attacker.stats?.physPower ?? attacker.atk, 20));
    magic = Math.max(0, finiteOr(attacker.magicPower ?? attacker.stats?.magicPower ?? 0, 0));
  }
  if (magic > phys) {
    return { damageType: 'magic', attackPower: Math.max(1, magic), physPower: phys, magicPower: magic };
  }
  return { damageType: 'physical', attackPower: Math.max(1, phys), physPower: phys, magicPower: magic };
}

export function recalcStats(P, factionOverride = null) {
  if (!P) return;
  if (!P.attrs) P.attrs = { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  if (!P.eq) P.eq = createEmptyEquip();
  if (!Array.isArray(P.learnedRareSkills)) P.learnedRareSkills = [];
  if (factionOverride && factionOverride.id) {
    P.factionId = factionOverride.id;
    const idx = FACTIONS.indexOf(factionOverride);
    if (idx >= 0) P.soulIdx = idx;
  }
  // Safe 1-time migration for any legacy magic weapon still holding Physical Power
  migrateWeaponMagicStats(P);

  ensurePlayerGearDurability(P);
  const c = computeCanonicalPlayerStats(P, factionOverride);
  P.passiveBonuses = c.pb;
  P.factionDef = c.facDef;

  P.we = c.equipAtkLegacy;
  P.skillWe = c.equipSkillAtkLegacy;
  P.eqPhysPower = c.physicalPower.fromEquipAndSet;
  P.eqMagicPower = c.magicPower.fromEquipAndSet;
  P.ae = c.equipDefLegacy;
  P.eqPhysDef = c.physicalDef.fromEquipAndSet;
  P.eqMagicDef = c.magicDef.fromEquipAndSet;
  P.gb = c.equipGuard;
  P.eqHp = c.hp.fromEquipAndSet;
  P.eqMp = c.mp.fromEquipAndSet;
  P.eqCrit = c.equipCrit;
  P.eqSpd = c.equipSpd;

  P.mhp = c.hp.total;
  P.maxHP = c.hp.total;
  P.mmp = c.mp.total;
  P.maxMP = c.mp.total;

  P.hp = Math.min(Number.isFinite(P.hp) ? P.hp : P.mhp, P.mhp);
  P.mp = Math.min(Number.isFinite(P.mp) ? P.mp : P.mmp, P.mmp);

  // Sync realm-scaled Khinh Công pool (100 -> 120 -> 145 -> 170 -> 200)
  P.khinhCongMax = getKhinhCongMaxByRealm(P.lv || 1);
  if (P.khinhCong == null || !Number.isFinite(P.khinhCong)) P.khinhCong = P.khinhCongMax;
  else P.khinhCong = Math.max(0, Math.min(P.khinhCongMax, P.khinhCong));

  const gMax = c.guard.total;
  if (P.gq == null || !Number.isFinite(P.gq)) P.gq = gMax;
  else P.gq = Math.min(P.gq, gMax);

  // Sync canonical live dual & adaptive stats directly onto P for combat, summons & UI
  P.physicalPower = c.physicalPower.total;
  P.magicPower = c.magicPower.total;
  P.physicalDef = c.physicalDef.total;
  P.magicDef = c.magicDef.total;
  P.dominantDamageType = c.dominantDamageType;
  P.moveSpeed = playerMoveSpeed(P);
  P.attackSpeed = c.attackSpeed;
  P.critRate = c.critChance;
  P.critDmg = c.critDmg;
  P.lifeSteal = c.lifeStealPct;
  P.manaSteal = c.manaStealPct;
  P.armorPen = c.armorPen;
  P.magicPen = c.magicPen;
  P.cdr = c.cdrPct;
  P.hpRegen = c.hpRegen;
  P.mpRegen = c.mpRegen;
  P.reflectEquipPct = c.reflectPct;
  P.dmgReduction = c.dmgReduction;
  P.activeSets = c.activeSets;
  P._expCostMultiplier = c.expCostMultiplier;
  P.spiritSense = c.spiritSense;
  P.accuracyBonus = c.accuracyBonus;
  P.daoHeart = c.daoHeart;
  P.critResist = c.critResist;
  P.tenacity = c.tenacity;
  P.spiritPurity = c.spiritPurity;
  P.stats = {
    maxHP: c.hp.total,
    maxMP: c.mp.total,
    physPower: c.physicalPower.total,
    magicPower: c.magicPower.total,
    armor: c.physicalDef.total,
    magicResist: c.magicDef.total,
    critRate: c.critChance,
    critDamage: c.critDmg,
    lifeSteal: c.lifeStealPct,
    manaSteal: c.manaStealPct,
    armorPen: c.armorPen,
    magicPen: c.magicPen,
    cdr: c.cdrPct,
    attackSpeed: c.attackSpeed,
    moveSpeed: P.moveSpeed,
    dodge: c.dodge,
    hpRegen: c.hpRegen,
    mpRegen: c.mpRegen,
    reflectPct: c.reflectPct,
    dmgReduction: c.dmgReduction,
    dominantDamageType: c.dominantDamageType,
    spiritSense: c.spiritSense,
    accuracyBonus: c.accuracyBonus,
    daoHeart: c.daoHeart,
    critResist: c.critResist,
    tenacity: c.tenacity,
    spiritPurity: c.spiritPurity,
    pillToxicity: c.pillToxicity,
  };
}

export function playerPhysicalPower(P) {
  if (!P) return 20;
  return computeCanonicalPlayerStats(P).physicalPower.total;
}

export function playerMagicPower(P) {
  if (!P) return 20;
  return computeCanonicalPlayerStats(P).magicPower.total;
}

export function playerPhysicalDef(P) {
  if (!P) return 10;
  return computeCanonicalPlayerStats(P).physicalDef.total;
}

export function playerMagicDef(P) {
  if (!P) return 10;
  return computeCanonicalPlayerStats(P).magicDef.total;
}

export function playerAtk(P) {
  if (!P) return 20;
  return resolveAdaptiveDamageChannel(P).attackPower;
}

export function playerSkillAtk(P, damageType = null) {
  if (!P) return 20;
  if (damageType === 'physical') return playerPhysicalPower(P);
  if (damageType === 'magic') return playerMagicPower(P);
  return resolveAdaptiveDamageChannel(P).attackPower;
}

export function playerMoveSpeed(P) {
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const agi = P && P.attrs ? finiteOr(P.attrs.agi, 5) : 5;
  const sb = getActiveBuffModifiers(P);
  let baseSpd = Math.min(310, Math.round(finiteOr(bs.moveSpeed, 155) + (agi - 5) * 1.6 + finiteOr(P?.eqSpd, 0)));
  if (sb.moveSpeedPct > 0) baseSpd = Math.round(baseSpd * (1 + sb.moveSpeedPct));
  if (P?.stealthTimer > 0) baseSpd = Math.round(baseSpd * (1 + (P.stealthSpeedBonus || 0.35)));
  if (P?.pillBuffs && P.pillBuffs.spd) baseSpd = Math.round(baseSpd * P.pillBuffs.spd.mult);
  if (P?.pillBuffs && P.pillBuffs.poison > 0) baseSpd = Math.round(baseSpd * 0.90);
  if (P?.khinhCongActive) {
    const kcProf = getKhinhCongProfile(P.lv || 1);
    return Math.round(baseSpd * (kcProf.speedMult || 1.12));
  }
  if (P?.mounted && P.activeMountId) {
    const mountDef = getMountById(P.activeMountId);
    const bonus = mountDef ? (mountDef.speedBonus ?? 0.35) : 0.35;
    return Math.round(baseSpd * (1 + bonus));
  }
  return baseSpd;
}

export function getDetailedStats(P) {
  const c = computeCanonicalPlayerStats(P);
  const fac = c.fac;
  const moveSpd = playerMoveSpeed(P);
  const defBase = Math.round((c.physicalDef.base + c.magicDef.base) * 0.5);
  const defAttr = Math.round((c.physicalDef.attr + c.magicDef.attr) * 0.5);
  const defEq = Math.round((c.physicalDef.eq + c.magicDef.eq) * 0.5);
  const defTotal = Math.round((c.physicalDef.total + c.magicDef.total) * 0.5);

  return {
    factionId: fac.id,
    primaryPowerType: fac.primaryPowerType || 'physical',
    dominantDamageType: c.dominantDamageType,
    powerTypeLabel: c.dominantDamageType === 'magic' ? 'Ma Pháp' : 'Vật Lý',
    roleTag: fac.roleTag || 'Đấu Tu',
    hp: c.hp,
    mp: c.mp,
    guard: c.guard,
    physicalPower: c.physicalPower,
    magicPower: c.magicPower,
    physicalDef: c.physicalDef,
    magicDef: c.magicDef,
    atk: c.dominantDamageType === 'magic' ? c.magicPower : c.physicalPower,
    skillAtk: c.magicPower,
    def: { base: defBase, fromRealmAndStats: defAttr, fromEquipAndSet: defEq, attr: defAttr, eq: defEq, total: defTotal },
    critChance: c.critChance,
    critDmg: c.critDmg,
    armorPen: c.armorPen,
    magicPen: c.magicPen,
    lifeSteal: c.lifeSteal,
    lifeStealPct: c.lifeStealPct,
    manaSteal: c.manaSteal,
    manaStealPct: c.manaStealPct,
    dmgReduction: c.dmgReduction,
    reflectPct: c.reflectPct,
    attackSpeed: c.attackSpeed,
    cdrPct: c.cdrPct,
    attackRange: c.attackRange,
    dodge: c.dodge,
    dashCdMult: c.dashCdMult,
    hpRegen: c.hpRegen,
    mpRegen: c.mpRegen,
    tribResist: c.tribResist,
    spiritSense: c.spiritSense,
    accuracyBonus: c.accuracyBonus,
    daoHeart: c.daoHeart,
    critResist: c.critResist,
    tenacity: c.tenacity,
    spiritPurity: c.spiritPurity,
    pillToxicity: c.pillToxicity,
    dantianStage: c.dantianStage,
    expCostMultiplier: c.expCostMultiplier,
    tribulationDmgMultiplier: c.tribulationDmgMultiplier,
    xpGainMult: c.xpGainMult,
    elementalResonancePct: c.elementalResonancePct,
    chaosInstability: c.chaosInstability,
    innate: c.innate,
    moveSpd,
    activeSets: c.activeSets,
    daoHanh: computeDaoHanh(P),
  };
}

export function computeDaoHanh(P) {
  if (!P || typeof P !== 'object') return 100;
  let gearPowerSum = (safeNum(P.ar, 0) + safeNum(P.wp, 0)) * 28 + (P.relicHD ? 180 : 0);
  let enhSum = 0;
  if (P.eq && typeof P.eq === 'object') {
    for (const s of EQUIP_SLOTS) {
      if (P.eq[s]) {
        gearPowerSum += safeNum(itemPowerScore(P.eq[s]), 0);
        enhSum += Math.max(0, Math.min(15, safeNum(P.eq[s].enh, 0)));
      }
    }
  }
  let ringScore = 0;
  for (const r of (Array.isArray(P.rings) ? P.rings : [])) {
    if (!r || typeof r !== 'object') continue;
    const mult = safeNum(ringPowerMult(r), 1);
    const tier = Math.max(0, safeNum(r.tier, 0));
    ringScore += Math.round(140 * mult + tier * 110);
  }
  return computeCanonicalDaoHanh(P, gearPowerSum, enhSum, ringScore);
}

export function unequipInvalidGear(P) {
  const removed = [];
  if (!P.eq) return removed;
  for (const s of EQUIP_SLOTS) {
    const it = P.eq[s];
    if (!it) continue;
    const chk = checkItemRequirements(P, it);
    if (!chk.ok) {
      P.eq[s] = null;
      P.bag.push(it);
      removed.push(it.n);
    }
  }
  if (removed.length > 0) recalcStats(P);
  return removed;
}

export function isPlayerReadyForLevelCap(P) {
  return P.lv < MAX_LV;
}
