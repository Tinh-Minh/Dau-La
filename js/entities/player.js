import { getRootBonePenalties } from '../systems/rootBoneSystem.js';
import { getPassiveStatBonuses } from '../systems/skillLoadout.js';
import { getActiveBuffModifiers } from '../systems/supportBuffSystem.js';
import { getMountById } from '../systems/mounts.js';
import { MAX_LV, ringPowerMult } from '../config/constants.js';
import { FACTIONS, FACTION_BY_ID, getFactionByIndex } from '../config/factions.js';
import { EQUIP_SLOTS, createEmptyEquip, checkItemRequirements, itemPowerScore, getEnhancedItemStats } from '../config/items.js';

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
    spiritCrystal: 10,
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
    khinhCong: 100,
    khinhCongMax: 100,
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
  const safeLv = Math.max(1, finiteOr(lv, 1));
  const realmIdx = Math.max(0, Math.floor((safeLv - 1) / 9));
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const bHp = finiteOr(bs.baseHP, 160);
  const gHp = finiteOr(gr.hp, 22);
  return Math.round(bHp + (safeLv - 1) * gHp + realmIdx * realmIdx * (38 + gHp * 0.72));
}

function calcBaseMp(lv, fac) {
  const safeLv = Math.max(1, finiteOr(lv, 1));
  const realmIdx = Math.max(0, Math.floor((safeLv - 1) / 9));
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const bMp = finiteOr(bs.baseMP, 100);
  const gMp = finiteOr(gr.mp, 13);
  return Math.round(bMp + (safeLv - 1) * gMp + realmIdx * realmIdx * (14 + gMp * 0.35));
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
  recalcStats(P, fac);
  return P;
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
  const fac = factionOverride || getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = Math.max(1, finiteOr(P.lv, 1));

  let eqAtk = 0, eqSkillAtk = 0, eqDef = 0, eqHp = 0, eqMp = 0, eqGuard = 0, eqCrit = 0, eqSpd = 0;
  let eqPhysPower = 0, eqMagicPower = 0, eqPhysDef = 0, eqMagicDef = 0;
  for (const s of EQUIP_SLOTS) {
    const it = P.eq[s];
    if (!it || !it.stats) continue;
    const st = getEnhancedItemStats(it);
    const pPwr = st.physicalPower != null ? st.physicalPower : (st.atk || 0);
    const mPwr = st.magicPower != null ? st.magicPower : (st.skillAtk || 0);
    const pDef = st.physicalDef != null ? st.physicalDef : (st.def || 0);
    const mDef = st.magicDef != null ? st.magicDef : Math.round((st.def || 0) * 0.85);
    eqPhysPower += pPwr;
    eqMagicPower += mPwr;
    eqPhysDef += pDef;
    eqMagicDef += mDef;
    eqAtk += st.atk ?? pPwr;
    eqSkillAtk += st.skillAtk ?? mPwr;
    eqDef += st.def ?? Math.round((pDef + mDef) * 0.5);
    eqHp += st.hp || 0;
    eqMp += st.mp || 0;
    eqGuard += st.guard || 0;
    eqCrit += st.crit || 0;
    eqSpd += st.spd || 0;
  }

  const pb = getPassiveStatBonuses(P);
  P.passiveBonuses = pb;
  P.factionDef = Math.round(finiteOr(bs.baseDef, 8) + (lv - 1) * finiteOr(gr.def, 1.2));

  P.we = eqAtk + (P.relicHD ? 14 : 0) + (pb.atk || 0);
  P.skillWe = eqSkillAtk + (P.relicHD ? 10 : 0) + (pb.skillAtk || 0);
  P.eqPhysPower = eqPhysPower + (P.relicHD ? 14 : 0) + (pb.physicalPower || pb.atk || 0);
  P.eqMagicPower = eqMagicPower + (P.relicHD ? 10 : 0) + (pb.magicPower || pb.skillAtk || 0);
  P.ae = eqDef + (pb.def || 0);
  P.eqPhysDef = eqPhysDef + (pb.physicalDef || pb.def || 0);
  P.eqMagicDef = eqMagicDef + (pb.magicDef || Math.round((pb.def || 0) * 0.85));
  P.gb = eqGuard + (pb.guard || 0);
  P.eqHp = eqHp + (pb.hp || 0);
  P.eqMp = eqMp + (pb.mp || 0);
  P.eqCrit = eqCrit + (pb.crit || 0);
  P.eqSpd = eqSpd + (pb.spd || 0);

  const baseHp = calcBaseHp(lv, fac);
  const attrHp = (P.attrs.con || 5) * 14;
  const rb = getRootBonePenalties(P);
  P.mhp = Math.max(40, Math.round((baseHp + attrHp + P.eqHp) * rb.hpMult));
  P.maxHP = P.mhp;

  const baseMp = calcBaseMp(lv, fac);
  const attrMp = (P.attrs.spi || 5) * 8;
  P.mmp = Math.max(30, Math.round(baseMp + attrMp + P.eqMp));
  P.maxMP = P.mmp;

  P.hp = Math.min(Number.isFinite(P.hp) ? P.hp : P.mhp, P.mhp);
  P.mp = Math.min(Number.isFinite(P.mp) ? P.mp : P.mmp, P.mmp);

  const gMax = guardMax(P);
  if (P.gq == null || !Number.isFinite(P.gq)) P.gq = gMax;
  else P.gq = Math.min(P.gq, gMax);

  // Sync canonical live dual stats directly onto P for combat, summons & UI
  P.physicalPower = Math.round(playerPhysicalPower(P));
  P.magicPower = Math.round(playerMagicPower(P));
  P.physicalDef = Math.round(playerPhysicalDef(P));
  P.magicDef = Math.round(playerMagicDef(P));
  P.moveSpeed = playerMoveSpeed(P);
  const sb = getActiveBuffModifiers(P);
  P.attackSpeed = Math.min(2.4, finiteOr(bs.attackSpeed, 1.0) * (1 + sb.atkSpeedPct));
  const men = finiteOr(P.attrs.men, 5);
  P.critRate = Math.min(92, Math.round((finiteOr(bs.critRate, 6) + (men - 5) * 0.75 + (P.eqCrit || 0) + sb.critRatePct) * 10) / 10);
  P.critDmg = Math.round(finiteOr(bs.critDmg, 155) + (men - 5) * 1.5);
}

export function playerPhysicalPower(P) {
  if (!P) return 20;
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = Math.max(1, finiteOr(P.lv, 1));
  const strBonus = (P.attrs ? finiteOr(P.attrs.str, 5) : 5) * 2.6;
  const realmIdx = Math.max(0, Math.floor((lv - 1) / 9));
  const bPhys = finiteOr(bs.basePhysicalPower ?? bs.baseAtk, 15);
  const gPhys = finiteOr(gr.physicalPower ?? gr.atk, 3.2);
  const bonus = finiteOr(P.eqPhysPower ?? P.we, 0) + finiteOr(P.bonusPhysicalPower, 0);
  const base = bPhys + (lv - 1) * gPhys + realmIdx * realmIdx * (2.5 + gPhys * 0.35) + finiteOr(P.wp, 0) * 6 + strBonus + bonus;
  const pillMult = P.pillBuffs && P.pillBuffs.atk ? finiteOr(P.pillBuffs.atk.mult, 1) : 1;
  const sb = getActiveBuffModifiers(P);
  const partyMult = (1 + (finiteOr(P.partyBuffTimer, 0) > 0 ? finiteOr(P.partyBuffPct, 0) : 0) + sb.atkPct + (sb.physicalPowerPct || 0));
  const out = base * (finiteOr(P.buff, 0) > 0 ? finiteOr(P.buffMult, 2.0) : 1) * pillMult * partyMult * finiteOr(getRootBonePenalties(P)?.atkMult, 1);
  return Number.isFinite(out) ? Math.max(1, out) : 20;
}

export function playerMagicPower(P) {
  if (!P) return 20;
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = Math.max(1, finiteOr(P.lv, 1));
  const spiBonus = (P.attrs ? finiteOr(P.attrs.spi, 5) : 5) * 2.8;
  const realmIdx = Math.max(0, Math.floor((lv - 1) / 9));
  const bMag = finiteOr(bs.baseMagicPower ?? bs.baseSkillAtk, 16);
  const gMag = finiteOr(gr.magicPower ?? gr.skillAtk, 3.4);
  const bonus = finiteOr(P.eqMagicPower ?? P.skillWe, 0) + finiteOr(P.bonusMagicPower, 0);
  const base = bMag + (lv - 1) * gMag + realmIdx * realmIdx * (2.6 + gMag * 0.36) + finiteOr(P.wp, 0) * 5 + spiBonus + bonus;
  const pillMult = P.pillBuffs && P.pillBuffs.atk ? finiteOr(P.pillBuffs.atk.mult, 1) : 1;
  const sb = getActiveBuffModifiers(P);
  const partyMult = (1 + (finiteOr(P.partyBuffTimer, 0) > 0 ? finiteOr(P.partyBuffPct, 0) : 0) + sb.atkPct + (sb.magicPowerPct || 0));
  const out = base * (finiteOr(P.buff, 0) > 0 ? finiteOr(P.buffMult, 2.0) : 1) * pillMult * partyMult * finiteOr(getRootBonePenalties(P)?.atkMult, 1);
  return Number.isFinite(out) ? Math.max(1, out) : 20;
}

export function playerPhysicalDef(P) {
  if (!P) return 10;
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = Math.max(1, finiteOr(P.lv, 1));
  const conBonus = Math.floor((P.attrs ? finiteOr(P.attrs.con, 5) : 5) * 0.5);
  const facPDef = Math.round(finiteOr(bs.physicalDef ?? bs.baseDef, 8) + (lv - 1) * finiteOr(gr.physicalDef ?? gr.def, 1.2));
  const sb = getActiveBuffModifiers(P);
  const raw = (finiteOr(P.ar, 0) + facPDef + conBonus + finiteOr(P.eqPhysDef ?? P.ae, 0) + finiteOr(P.bonusPhysicalDef, 0));
  return Math.max(1, Math.round(raw * (1 + sb.defPct)));
}

export function playerMagicDef(P) {
  if (!P) return 10;
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const lv = Math.max(1, finiteOr(P.lv, 1));
  const spiBonus = Math.floor((P.attrs ? finiteOr(P.attrs.spi, 5) : 5) * 0.45);
  const conBonus = Math.floor((P.attrs ? finiteOr(P.attrs.con, 5) : 5) * 0.25);
  const facMDef = Math.round(finiteOr(bs.magicDef ?? bs.baseDef, 8) + (lv - 1) * finiteOr(gr.magicDef ?? gr.def, 1.2));
  const sb = getActiveBuffModifiers(P);
  const raw = (finiteOr(P.ar, 0) * 0.8 + facMDef + spiBonus + conBonus + finiteOr(P.eqMagicDef ?? Math.round(finiteOr(P.ae, 0) * 0.85), 0) + finiteOr(P.bonusMagicDef, 0));
  return Math.max(1, Math.round(raw * (1 + sb.defPct)));
}

export function playerAtk(P) {
  if (!P) return 20;
  const fac = getPlayerFaction(P);
  return fac?.primaryPowerType === 'magic' ? playerMagicPower(P) : playerPhysicalPower(P);
}

export function playerSkillAtk(P, damageType = null) {
  if (!P) return 20;
  if (damageType === 'physical') return playerPhysicalPower(P);
  if (damageType === 'magic') return playerMagicPower(P);
  const fac = getPlayerFaction(P);
  return fac?.primaryPowerType === 'magic' ? playerMagicPower(P) : playerPhysicalPower(P);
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
    return Math.round(baseSpd * 1.62);
  }
  if (P?.mounted && P.activeMountId) {
    const mountDef = getMountById(P.activeMountId);
    const bonus = mountDef ? (mountDef.speedBonus ?? 0.35) : 0.35;
    return Math.round(baseSpd * (1 + bonus));
  }
  return baseSpd;
}

export function getDetailedStats(P) {
  const fac = getPlayerFaction(P);
  const bs = fac?.baseStats || {};
  const gr = fac?.statGrowth || {};
  const a = P.attrs || { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  const lv = Math.max(1, finiteOr(P.lv, 1));
  const baseHp = calcBaseHp(lv, fac);
  const baseMp = calcBaseMp(lv, fac);
  const realmIdx = Math.max(0, Math.floor((lv - 1) / 9));
  const baseAtk = Math.round(finiteOr(bs.baseAtk, 15) + (lv - 1) * finiteOr(gr.atk, 3.4) + realmIdx * realmIdx * (2.6 + finiteOr(gr.atk, 3.4) * 0.35) + (P.wp || 0) * 6);
  const attrAtk = Math.round(a.str * 2.4);
  const eqAtk = Math.round(P.we || 0);
  const attrDef = Math.floor(a.con * 0.35);
  const facDef = Math.round(finiteOr(bs.baseDef, 8) + (lv - 1) * finiteOr(gr.def, 1.2));
  const sb = getActiveBuffModifiers(P);
  const totalDef = Math.round(((P.ar || 0) + facDef + attrDef + (P.ae || 0)) * (1 + sb.defPct));
  const pillCrit = P.pillBuffs && P.pillBuffs.crit ? (P.pillBuffs.crit.pct || 0) : 0;
  const baseCrit = finiteOr(bs.critRate, 6);
  const critChance = Math.min(92, Math.round((baseCrit + (a.men - 5) * 0.75 + (P.eqCrit || 0) + pillCrit + sb.critRatePct) * 10) / 10);
  const critDmg = Math.round(finiteOr(bs.critDmg, 155) + (a.men - 5) * 1.5);
  const dodge = Math.min(42, Math.round((2 + a.agi * 0.45 + Math.max(0, (finiteOr(bs.moveSpeed, 155) - 155) * 0.12)) * 10) / 10);
  const dashCdMult = Math.max(0.55, 1 - a.agi * 0.008);
  const mpRegen = Math.round((1.8 + a.spi * 0.18 + (finiteOr(bs.baseMP, 100) - 90) * 0.02 + sb.mpRegenPerSec) * 10) / 10;
  const pillTrib = (P.pillBuffs && P.pillBuffs.tribResist ? P.pillBuffs.tribResist.pct : 0) + (P.pillBuffs && P.pillBuffs.breakthrough ? P.pillBuffs.breakthrough.pct : 0);
  const tribResist = Math.min(80, Math.round(a.men * 0.7) + pillTrib);
  const moveSpd = playerMoveSpeed(P);
  const gMax = guardMax(P);

  const physBase = Math.round(finiteOr(bs.basePhysicalPower ?? bs.baseAtk, 15) + (lv - 1) * finiteOr(gr.physicalPower ?? gr.atk, 3.2) + realmIdx * realmIdx * (2.5 + finiteOr(gr.physicalPower ?? gr.atk, 3.2) * 0.35) + (P.wp || 0) * 6);
  const magicBase = Math.round(finiteOr(bs.baseMagicPower ?? bs.baseSkillAtk, 16) + (lv - 1) * finiteOr(gr.magicPower ?? gr.skillAtk, 3.4) + realmIdx * realmIdx * (2.6 + finiteOr(gr.magicPower ?? gr.skillAtk, 3.4) * 0.36) + (P.wp || 0) * 5);
  const physDefBase = Math.round(finiteOr(bs.physicalDef ?? bs.baseDef, 8) + (lv - 1) * finiteOr(gr.physicalDef ?? gr.def, 1.2));
  const magicDefBase = Math.round(finiteOr(bs.magicDef ?? bs.baseDef, 8) + (lv - 1) * finiteOr(gr.magicDef ?? gr.def, 1.2));
  const physTotal = Math.round(playerPhysicalPower(P));
  const magicTotal = Math.round(playerMagicPower(P));
  const physDefTotal = Math.round(playerPhysicalDef(P));
  const magicDefTotal = Math.round(playerMagicDef(P));

  return {
    factionId: fac.id,
    primaryPowerType: fac.primaryPowerType || 'physical',
    powerTypeLabel: fac.powerTypeLabel || 'Vật Lý',
    roleTag: fac.roleTag || 'Đấu Tu',
    hp: { base: baseHp, attr: a.con * 14, eq: P.eqHp || 0, total: P.mhp },
    mp: { base: baseMp, attr: a.spi * 8, eq: P.eqMp || 0, total: P.mmp },
    guard: { base: lv * 6 + ((P.ar || 0) + facDef * 0.5) * 12, attr: a.con * 6, eq: (P.ae || 0) * 12 + (P.gb || 0), total: gMax },
    physicalPower: { base: physBase, attr: Math.round(a.str * 2.6), eq: Math.round(P.eqPhysPower ?? P.we ?? 0), total: physTotal },
    magicPower: { base: magicBase, attr: Math.round(a.spi * 2.8), eq: Math.round(P.eqMagicPower ?? P.skillWe ?? 0), total: magicTotal },
    physicalDef: { base: (P.ar || 0) + physDefBase, attr: Math.floor(a.con * 0.5), eq: Math.round(P.eqPhysDef ?? P.ae ?? 0), total: physDefTotal },
    magicDef: { base: Math.round((P.ar || 0) * 0.8) + magicDefBase, attr: Math.floor(a.spi * 0.45) + Math.floor(a.con * 0.25), eq: Math.round(P.eqMagicDef ?? Math.round((P.ae || 0) * 0.85)), total: magicDefTotal },
    atk: { base: physBase, attr: Math.round(a.str * 2.6), eq: Math.round(P.eqPhysPower ?? P.we ?? 0), total: Math.round(playerAtk(P)) },
    skillAtk: { base: magicBase, attr: Math.round(a.spi * 2.8), eq: Math.round(P.eqMagicPower ?? P.skillWe ?? 0), total: Math.round(playerSkillAtk(P)) },
    def: { base: (P.ar || 0) + facDef, attr: attrDef, eq: P.ae || 0, total: totalDef },
    critChance,
    critDmg,
    armorPen: Math.min(0.75, finiteOr(bs.armorPen, 0.08) + sb.armorPenPct),
    magicPen: Math.min(0.75, finiteOr(bs.magicPen ?? bs.armorPen, 0.10) + sb.armorPenPct),
    lifeSteal: Math.min(0.65, finiteOr(bs.lifeSteal, 0.02) + sb.lifestealPct),
    dmgReduction: Math.min(0.65, finiteOr(bs.dmgReduction, 0.04) + sb.dmgReductionPct),
    attackSpeed: Math.min(2.4, finiteOr(bs.attackSpeed, 1.0) * (1 + sb.atkSpeedPct)),
    cdrPct: sb.cdrPct,
    attackRange: finiteOr(bs.attackRange, fac.basicRange || 220),
    dodge,
    dashCdMult,
    mpRegen,
    tribResist,
    moveSpd,
    daoHanh: computeDaoHanh(P),
  };
}

export function computeDaoHanh(P) {
  if (!P || typeof P !== 'object') return 1;
  const a = P.attrs || {};
  const lv = Math.max(1, safeNum(P.lv, 1));
  const lvScore = lv * 260;
  const attrSum = safeNum(a.str, 5) + safeNum(a.spi, 5) + safeNum(a.con, 5) + safeNum(a.agi, 5) + safeNum(a.men, 5);
  const attrScore = attrSum * 32;
  let gearScore = (safeNum(P.ar, 0) + safeNum(P.wp, 0)) * 75 + (P.relicHD ? 350 : 0);
  if (P.eq && typeof P.eq === 'object') {
    for (const s of EQUIP_SLOTS) {
      if (P.eq[s]) gearScore += safeNum(itemPowerScore(P.eq[s]), 0) * 5;
    }
  }
  let ringScore = 0;
  for (const r of (Array.isArray(P.rings) ? P.rings : [])) {
    if (!r || typeof r !== 'object') continue;
    const mult = safeNum(ringPowerMult(r), 1);
    const tier = Math.max(0, safeNum(r.tier, 0));
    ringScore += Math.round(280 * mult + tier * 220);
  }
  const total = safeNum(lvScore + attrScore + gearScore + ringScore, lv * 260);
  return Math.max(1, Math.round(total));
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
