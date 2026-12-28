import { getRootBonePenalties } from './rootBoneSystem.js';
import { getEquippedSkill, isFactionExclusiveSkill, checkSkillWeaponRequirement, resolveSkillDef } from './skillLoadout.js';
import { FACTION_BY_ID } from '../config/factions.js';
import { getBasicAttackProfile, getBasicAttackStyle } from '../config/basicAttackProfiles.js';
import { spawnFactionSkillAnimation } from '../render/skillAnimations.js';
import { buildSkillCastEvent, buildBasicAttackEvent, playBasicAttackVfx, playSkillVfx } from '../render/skillVfxEngine.js';
import { resolveNonClassVfxRecipe } from '../render/skillVfxNonClass.js';
import { executeMobaSkill, updateMobaMechanics } from './skillMechanicsEngine.js';
import { castSummonSkeleton, updateSkeletonSummons, SKELETON_COOLDOWN_SEC } from './skeletonSummonSystem.js';
import { calcSupportPower, getActiveBuffModifiers, tickSupportBuffs, applySupportPackageToAllies, applyEnemyDebuff } from './supportBuffSystem.js';
import { TIER_COLORS, WORLD_W, WORLD_H, ringPowerMult, ringCdFactor } from '../config/constants.js';
import {
  calcDefenseMitigation,
  getCanonicalSkillManaCost,
  BASIC_ATTACK_MP_GAIN_ON_HIT,
  KHINH_CONG_DASH_COST,
  getKhinhCongMaxByRealm,
  getKhinhCongProfile,
} from '../config/balanceConstants.js';
import { isPointInWater, isPointInAnyWater } from '../config/worldData.js';
import { pointInRect } from '../core/collision.js';
import { guardMax, playerAtk, playerSkillAtk, getDetailedStats, resolveAdaptiveDamageChannel } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { isFlyingMounted, canLandHere } from './mounts.js';
import { damageEquippedDurability } from './forging.js';
import { tryDamageRemotePlayers, broadcastSkillVfx, broadcastBasicAttackVfx, broadcastForcePosSync, canDealPvpDamageTo } from '../services/realtimeMultiplayer.js';
import { tryDamageSectGates, enforceOpenWorldSectBarrier, getAllOpenWorldSects } from './openWorldSect.js';
import { checkAnySectBarrierBlock, emitBarrierBlockedFx } from './sectLivingAI.js';

export function safeNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeDamage(raw, minDmg = 1) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return Math.max(1, Math.round(minDmg));
  return Math.max(minDmg, Math.round(n));
}

export function mitigate(dmg, atkLv, target, armorPen = 0, damageType = 'physical') {
  const baseDmg = safeNum(dmg, 1);
  if (baseDmg <= 0) return 1;
  const aLv = Math.max(1, safeNum(atkLv, 1));
  const tLv = Math.max(1, safeNum(target?.lv ?? target?.level, 1));
  const mult = Math.max(0.12, Math.min(3.0, Math.pow(1.13, aLv - tLv)));
  if (damageType === 'true') {
    return sanitizeDamage(baseDmg * mult, 1);
  }
  const isMagic = damageType === 'magic';
  let rawDef = 0;
  if (isMagic) {
    if (Number.isFinite(Number(target?.magicDef))) {
      rawDef = Math.max(0, Number(target.magicDef));
    } else {
      const spiDef = target && target.attrs ? Math.floor(safeNum(target.attrs.spi, 5) * 0.45) : 0;
      const facDef = safeNum(target?.factionDef, 0);
      rawDef = Math.max(0, safeNum(target?.ar, 0) * 0.8 + safeNum(target?.ae, 0) * 0.85 + facDef + safeNum(target?.def ?? target?.defense, 0) * 0.9 + spiDef);
    }
  } else {
    if (Number.isFinite(Number(target?.physicalDef))) {
      rawDef = Math.max(0, Number(target.physicalDef));
    } else {
      const attrDef = target && target.attrs ? Math.floor(safeNum(target.attrs.con, 5) * 0.5) : 0;
      const facDef = safeNum(target?.factionDef, 0);
      rawDef = Math.max(0, safeNum(target?.ar, 0) + safeNum(target?.ae, 0) + facDef + safeNum(target?.def ?? target?.defense, 0) + attrDef);
    }
  }
  const armorBreakFactor = (target && safeNum(target.armorBreak, 0) > 0) ? 0.65 : 1.0;
  const penFactor = Math.max(0.2, 1 - Math.max(0, Math.min(0.75, safeNum(armorPen, 0))));
  const def = rawDef * armorBreakFactor * penFactor;
  // Canonical smooth mitigation: 100 / (100 + effDef) -> smooth 12%..62% reduction!
  const defMult = calcDefenseMitigation(def);
  return sanitizeDamage(baseDmg * mult * defMult, 1);
}

export function absorbGuard(target, dmg) {
  const safeDmg = sanitizeDamage(dmg, 0);
  if (!target) return safeDmg;
  const gMax = Math.max(0, safeNum(guardMax(target), 0));
  if (target.gq == null || !Number.isFinite(target.gq)) target.gq = gMax;
  target.gq = Math.max(0, Math.min(gMax, target.gq));
  target.gt = 3;
  const absorbed = Math.min(target.gq, safeDmg);
  target.gq = Math.max(0, target.gq - absorbed);
  if (absorbed > 0) target.guardFlash = 1.2;
  if (safeDmg > 0 && target.eq && Math.random() < 0.15) damageEquippedDurability(target, 1);
  const rem = safeDmg - absorbed;
  return Number.isFinite(rem) ? Math.max(0, Math.round(rem)) : Math.max(0, safeDmg);
}

export function regenGuard(target, dt) {
  if (!target) return;
  const safeDt = Math.max(0, safeNum(dt, 0));
  if (target.guardFlash > 0) target.guardFlash = Math.max(0, safeNum(target.guardFlash, 0) - safeDt);
  if (safeNum(target.gt, 0) > 0) target.gt = safeNum(target.gt, 0) - safeDt;
  else {
    const mx = Math.max(0, safeNum(guardMax(target), 0));
    const cur = (target.gq == null || !Number.isFinite(target.gq)) ? mx : target.gq;
    target.gq = Math.min(mx, cur + (5 + Math.max(1, safeNum(target.lv ?? target.level, 1))) * safeDt);
  }
}

/**
 * Applies Tenacity (`Kháng Khống Chế`, capped <= 50%) to any incoming stun/root/slow duration.
 */
export function applyControlDuration(target, rawSec) {
  const sec = Math.max(0, safeNum(rawSec, 0));
  if (sec <= 0) return 0;
  const tenacity = Math.max(0, Math.min(50, safeNum(target?.tenacity ?? target?.stats?.tenacity, 0)));
  return Math.max(0.05, +(sec * (1 - tenacity / 100)).toFixed(3));
}

export function rollPlayerCrit(P, dmg, critBonus = 0, forceCrit = false, target = null) {
  const baseDmg = sanitizeDamage(dmg, 1);
  const st = P ? getDetailedStats(P) : { critChance: 5, critDmg: 150 };
  const rawCritChance = (P && P._useExplicitStats && Number.isFinite(Number(P.stats?.critRate)))
    ? Number(P.stats.critRate)
    : safeNum(st?.critChance, 5);
  const rawCritDmg = (P && P._useExplicitStats && Number.isFinite(Number(P.stats?.critDamage)))
    ? Number(P.stats.critDamage)
    : safeNum(st?.critDmg, 150);
  const targetCritResist = Math.max(0, Math.min(60, safeNum(target?.critResist ?? target?.stats?.critResist, 0)));
  const critChance = Math.min(100, Math.max(0, rawCritChance + safeNum(critBonus, 0) - targetCritResist * 0.5));
  const critDmg = Math.max(115, rawCritDmg - targetCritResist * 0.8);
  const isCrit = Boolean(forceCrit) || (critChance >= 100 ? true : (Math.random() * 100 < critChance));
  return {
    dmg: isCrit ? sanitizeDamage(baseDmg * (critDmg / 100), 1) : baseDmg,
    isCrit,
    critMultiplier: critDmg / 100,
    effectiveCritChance: critChance,
    effectiveCritDmg: critDmg,
  };
}

/**
 * Applies real LifeSteal (`lifeSteal` <= 45%) & ManaSteal (`manaSteal` <= 35%) on ANY hit
 * (Physical OR Magic, Basic Attack OR Skill, Normal OR Crit) when actualDealtDamage > 0.
 */
export function applyDamageLeech(G, P, actualDealtDamage) {
  const dealt = Math.floor(Number(actualDealtDamage) || 0);
  if (!P || dealt <= 0) return { healHp: 0, healMp: 0 };
  const st = getDetailedStats(P);
  const lsPct = Math.max(0, Math.min(45, (P._useExplicitStats && Number.isFinite(Number(P.stats?.lifeSteal))) ? Number(P.stats.lifeSteal) : safeNum(st.lifeStealPct, 0)));
  const msPct = Math.max(0, Math.min(35, (P._useExplicitStats && Number.isFinite(Number(P.stats?.manaSteal))) ? Number(P.stats.manaSteal) : safeNum(st.manaStealPct, 0)));
  const maxHp = Math.max(1, safeNum(P.mhp ?? P.maxHP, 100));
  const maxMp = Math.max(1, safeNum(P.mmp ?? P.maxMP, 50));
  let healHp = 0;
  let healMp = 0;
  if (lsPct > 0) {
    const rawH = Math.floor(dealt * lsPct / 100);
    if (rawH > 0) {
      const prev = safeNum(P.hp, 0);
      P.hp = Math.min(maxHp, prev + rawH);
      healHp = Math.max(0, Math.round(P.hp - prev));
      if (healHp > 0 && G && Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: P.x - 10, y: P.y - 26, txt: `+${healHp} HP`, c: '#69f0ae', life: 0.7, m: 0.7 });
      }
    }
  }
  if (msPct > 0) {
    const rawM = Math.floor(dealt * msPct / 100);
    if (rawM > 0) {
      const prevM = safeNum(P.mp, 0);
      P.mp = Math.min(maxMp, prevM + rawM);
      healMp = Math.max(0, Math.round(P.mp - prevM));
      if (healMp > 0 && G && Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: P.x + 12, y: P.y - 38, txt: `+${healMp} MP`, c: '#60a5fa', life: 0.7, m: 0.7 });
      }
    }
  }
  return { healHp, healMp };
}

function getCombatEnemies(G) {
  if (!G || G.inHomestead || G.inSect) return [];
  return Array.isArray(G.E) ? G.E : [];
}

export function findAimAngle(G, maxRange = 360) {
  const { P } = G;
  const E = getCombatEnemies(G);
  // In PC Mode, always aim directly toward mouse cursor in world space!
  if (G.controlMode === 'pc' && G.mouseWorld && G.mouseWorld.valid) {
    return Math.atan2(G.mouseWorld.y - P.y, G.mouseWorld.x - P.x);
  }
  let best = null;
  let bd = maxRange;
  for (const e of E) {
    if (e.dead) continue;
    if ((e.t === 'npc' && !e.hostile) || (e.t === 'guard' && !G.wanted)) continue;
    const d = Math.hypot(e.x - P.x, e.y - P.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best ? Math.atan2(best.y - P.y, best.x - P.x) : P.face;
}

export function resolveAimTarget(G, range, aimOverride = null) {
  const { P } = G;
  if (aimOverride && aimOverride.angle != null) {
    const a = aimOverride.angle;
    if (aimOverride.targetX != null && aimOverride.targetY != null) {
      const dx = aimOverride.targetX - P.x;
      const dy = aimOverride.targetY - P.y;
      const d = Math.hypot(dx, dy);
      const clamped = Math.min(range, d);
      const ang = d > 1 ? Math.atan2(dy, dx) : a;
      return { angle: ang, x: P.x + Math.cos(ang) * clamped, y: P.y + Math.sin(ang) * clamped };
    }
    const dist = Math.min(range, aimOverride.dist != null ? aimOverride.dist : range * 0.72);
    return { angle: a, x: P.x + Math.cos(a) * dist, y: P.y + Math.sin(a) * dist };
  }

  // PC mode: exact mouse world coordinates clamped to skill range
  if (G.controlMode === 'pc' && G.mouseWorld && G.mouseWorld.valid) {
    const dx = G.mouseWorld.x - P.x;
    const dy = G.mouseWorld.y - P.y;
    const d = Math.hypot(dx, dy);
    const a = d > 1 ? Math.atan2(dy, dx) : P.face;
    const clamped = Math.min(range, d);
    return { angle: a, x: P.x + Math.cos(a) * clamped, y: P.y + Math.sin(a) * clamped };
  }

  // Mobile quick-tap: auto-target nearest valid PvP/Duel opponent or hostile mob within range
  let best = null;
  let bd = range;
  if (G.remotePlayers && !G.inHomestead && !G.inSect) {
    for (const rp of G.remotePlayers.values()) {
      if (!canDealPvpDamageTo(G, rp).allowed) continue;
      const d = Math.hypot(rp.x - P.x, rp.y - P.y);
      if (d < bd) { bd = d; best = rp; }
    }
  }
  for (const e of getCombatEnemies(G)) {
    if (e.dead) continue;
    if ((e.t === 'npc' && !e.hostile) || (e.t === 'guard' && !G.wanted)) continue;
    const d = Math.hypot(e.x - P.x, e.y - P.y);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) {
    return { angle: Math.atan2(best.y - P.y, best.x - P.x), x: best.x, y: best.y };
  }
  const a = P.face;
  return { angle: a, x: P.x + Math.cos(a) * Math.min(range, 160), y: P.y + Math.sin(a) * Math.min(range, 160) };
}


function dismountForCombat(G) {
  const { P } = G;
  if (!P) return true;
  if (P.khinhCongActive) {
    if (!canLandHere(G, P.x, P.y)) {
      G.say('Hãy bay vào bãi biển / đất liền trước khi tấn công!', 2.2);
      return false;
    }
    P.khinhCongActive = false;
  }
  if (!P.mounted) return true;
  if (isFlyingMounted(P) && !canLandHere(G, P.x, P.y)) {
    G.say('Hãy bay vào đất liền trước khi tấn công!', 2.2);
    return false;
  }
  P.mounted = false;
  P.mountCombatLock = 1.5;
  return true;
}

function isPlayerSpectatingLocked(G) {
  const P = G?.P;
  const dg = G?.dungeon;
  if (!P) return true;
  if (P.isSpectating || dg?.ghostMode) return true;
  if (dg?.isDungeon100 && (P.hp || 0) <= 0) return true;
  return false;
}

export function playerAttack(G, aimOverride = null) {
  const { P, sp, FX } = G;
  const E = getCombatEnemies(G);
  if (!P || P.ca > 0 || P.absorbing) return;
  if (isPlayerSpectatingLocked(G)) {
    const nowTs = Date.now();
    if (!P._specWarnAt || nowTs - P._specWarnAt > 2000) {
      P._specWarnAt = nowTs;
      G.say?.('👻 Đang ở trạng thái Tiên Hồn Quan Sát — không thể tấn công!', 2.2);
    }
    return;
  }
  if (!dismountForCombat(G)) return;

  const step = P.comboReset > 0 ? (P.comboStep + 1) % 3 : 0;
  P.comboStep = step;
  P.comboReset = 1.15;

  const prof = getBasicAttackProfile(sp.id);
  const isRanged = prof.mode.startsWith('ranged');
  const stAid = P.aaSteroid && P.aaSteroid.timer > 0 ? P.aaSteroid : null;
  const basicRange = (sp.basicRange || (isRanged ? 340 : 130)) + (stAid ? (stAid.rangeBonus || 0) : 0);
  const pDet = getDetailedStats(P);
  const atkSpd = Math.max(0.65, Math.min(2.1, safeNum(pDet.attackSpeed, 1.0) + (stAid ? (stAid.atkSpdBonus || 0) : 0)));

  P.ca = (prof.cooldown + (prof.group === 'blade' && step === 2 ? 0.06 : 0)) / atkSpd;
  const aim = resolveAimTarget(G, basicRange, aimOverride);
  const a = aim.angle;
  let stealthBonus = 1.0;
  let forceCrit = false;
  if (P.stealthTimer > 0) {
    P.stealthTimer = 0;
    stealthBonus = P.stealthEmpowerMult || 2.2;
    forceCrit = true;
    FX.push({ k: 't', x: P.x, y: P.y - 78, txt: '💥 Phá Ẩn Chí Mạng!', c: '#ea80fc', life: 0.9, m: 0.9 });
  }
  let steroidMult = 1.0;
  let thirdHitProc = false;
  if (stAid) {
    stAid.hits = (stAid.hits || 0) + 1;
    steroidMult = 1 + (stAid.bonusDmgMult || 0.3);
    if (stAid.hits % 3 === 0) {
      thirdHitProc = true;
      steroidMult += 0.35;
    }
  }
  const maxHpBonus = (stAid && stAid.maxHpOnHitPct) ? P.mhp * stAid.maxHpOnHitPct : 0;
  const adaptive = resolveAdaptiveDamageChannel(P);
  const basicDamageType = adaptive.damageType; // STRICTLY 1 channel: 'magic' if magic > phys else 'physical'
  const rawA = (adaptive.attackPower * (step === 2 ? 1.24 : 1.0) * stealthBonus * steroidMult) + maxHpBonus;
  P._forceNextCrit = forceCrit;
  P._thirdHitProc = thirdHitProc ? stAid : null;
  P.face = a;
  if (Math.abs(Math.cos(a)) > 0.05) P.facingX = Math.cos(a) < 0 ? -1 : 1;
  P.dir8 = ((Math.round((a + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;
  P.med = false;

  P.animState = 'attack';
  P.animDuration = prof.duration + (prof.group === 'blade' && step === 2 ? 0.05 : 0);
  P.animTimer = P.animDuration;
  P.activeSkillIdx = -1;
  P.atkAnim = P.animDuration;
  P.atkAngle = a;

  const handOx = P.x + Math.cos(a) * 20;
  const handOy = P.y + Math.sin(a) * 20;
  const reach = isRanged ? basicRange : (basicRange + (step === 2 ? 18 : 0));
  const atkStyle = getBasicAttackStyle(sp.id);

  // Precompute exact projectile angles (so Local & Remote fire identical fan/dual/single trajectories!)
  const rangedAngles = [];
  if (isRanged) {
    if (prof.mode === 'ranged_fan' && step === 2) {
      rangedAngles.push(a - 0.14, a, a + 0.14);
    } else if (prof.dualOnFinisher && step === 2) {
      rangedAngles.push(a - 0.065, a + 0.065);
    } else {
      rangedAngles.push(a + (step === 1 ? 0.025 : step === 2 ? -0.025 : 0));
    }
  }

  // Build ONE immutable BasicAttackEvent with EXACT trueRange & attackStyle -> used identically by Local & Remote!
  const basicEvent = buildBasicAttackEvent(G, {
    classId: sp.id,
    attackStyle: atkStyle,
    damageType: basicDamageType,
    element: sp.element || '',
    mode: prof.mode || (isRanged ? 'ranged_slash' : 'melee_cleave'),
    shape: prof.shape || 'sword_wave',
    trail: prof.trail || 'spark',
    elemColor: stAid ? (stAid.color || prof.primary || sp.c || '#80deea') : (prof.primary || sp.c || '#80deea'),
    elemColor2: stAid ? (stAid.color2 || prof.secondary || '#ffffff') : (prof.secondary || '#ffffff'),
    originX: P.x,
    originY: P.y,
    targetX: P.x + Math.cos(a) * reach,
    targetY: P.y + Math.sin(a) * reach,
    aimAngle: a,
    trueRange: reach,
    arcAngle: prof.arc || 1.2,
    width: sp.basicWidth || 42,
    projectileSpeed: isRanged ? (prof.speed || 500) : 0,
    projectileAngles: isRanged ? rangedAngles : [a],
    isEmpowered: Boolean(stAid || forceCrit),
    isCrit: forceCrit,
    step,
  });
  playBasicAttackVfx(G, basicEvent, { isRemote: false });
  broadcastBasicAttackVfx(G, basicEvent);

  // Real-time PK / Duel check against online players & Open-World Sect Main Gates (never in peaceful private maps)
  // Melee hits resolve immediately; ranged basic attacks also resolve when their projectile touches a remote player in `game.js` (and close-range fallback)!
  if (!G.inHomestead && !G.inSect) {
    const atkCx = P.x + Math.cos(a) * Math.min(basicRange * 0.5, 90);
    const atkCy = P.y + Math.sin(a) * Math.min(basicRange * 0.5, 90);
    const atkRad = Math.max(72, isRanged ? Math.min(96, basicRange * 0.32) : basicRange * 0.65);
    if (!isRanged) {
      const { dmg: pvpBasicDmg, isCrit: pvpBasicCrit } = rollPlayerCrit(P, Math.max(1, Math.round(rawA)), 0, !!P._forceNextCrit);
      tryDamageRemotePlayers(G, atkCx, atkCy, atkRad, pvpBasicDmg, {
        isSkill: false,
        damageType: basicDamageType,
        isCrit: pvpBasicCrit,
        skillId: `basic_${sp.id}`,
        noScale: true,
      });
    }
    tryDamageSectGates(G, atkCx, atkCy, atkRad, rawA);
  }

  // Ranged basic attacks — distinct shape, color, trail & launch VFX per faction (NO shared orange fireball)
  if (isRanged) {
    if (prof.mode === 'ranged_cast') audio.playFireball();
    else audio.playAttack();

    const spd = prof.speed || 500;
    const life = Math.max(0.38, reach / spd);
    const angles = rangedAngles;
    let dmgMult = 1.0;

    if (prof.mode === 'ranged_fan' && step === 2) {
      dmgMult = 0.56;
    } else if (prof.dualOnFinisher && step === 2) {
      dmgMult = 0.68;
    }

    for (const ang of angles) {
      const { dmg, isCrit } = rollPlayerCrit(P, Math.max(1, Math.round(rawA * dmgMult)), 0, !!P._forceNextCrit);
      G.shoot(handOx, handOy, ang, spd, dmg, 'p', stAid ? (stAid.color || prof.primary) : prof.primary, (prof.radius || 9) + (step === 2 ? 1.5 : 0) + (thirdHitProc ? 2.5 : 0), P.lv, thirdHitProc && stAid?.thirdHitEffect === 'freeze' ? 1.2 : 0, {
        shape: prof.shape,
        trail: prof.trail,
        c2: stAid ? (stAid.color2 || prof.secondary) : prof.secondary,
        step,
        explode: prof.explode ? (step === 2 ? prof.explode + 12 : prof.explode) : (thirdHitProc ? 48 : 0),
        life,
        isCrit,
        damageType: basicDamageType,
        stackTag: stAid?.stackTag || null,
        stackApply: stAid?.stackTag ? 1 : 0,
      });
    }
    if (thirdHitProc && stAid?.thirdHitEffect === 'heal_ally') {
      const h = Math.max(8, Math.round(playerAtk(P) * 0.6));
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.75, m: 0.75 });
    }
    P._forceNextCrit = false;
    P._thirdHitProc = null;

    for (let k = 0; k < 3; k++) {
      const spread = a + (Math.random() - 0.5) * 0.55;
      FX.push({
        k: 'p', x: handOx, y: handOy,
        vx: Math.cos(spread) * (75 + Math.random() * 55),
        vy: Math.sin(spread) * (75 + Math.random() * 55),
        c: k % 2 === 0 ? prof.primary : prof.secondary,
        r: 3.2, life: 0.2, m: 0.2,
      });
    }
    if (step === 2 && prof.shake) G.shake = Math.max(G.shake || 0, prof.shake);
    return;
  }

  // Melee basic attacks — unified True-Range VFX already rendered by `playBasicAttackVfx`, add tactile finisher extras!
  audio.playAttack();
  if (prof.mode === 'melee_vine') {
    for (let k = 0; k < 5; k++) {
      const ang = a + (Math.random() - 0.5) * 0.9;
      const spd = 110 + Math.random() * 90;
      FX.push({ k: 'leaf', x: P.x + Math.cos(a) * 28, y: P.y + Math.sin(a) * 28, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, rot: Math.random() * 6, c: '#7be495', life: 0.42, m: 0.42 });
    }
  } else if (prof.mode === 'melee_hammer' && step === 2) {
    const ix = P.x + Math.cos(a) * 56;
    const iy = P.y + Math.sin(a) * 56;
    G.shake = Math.max(G.shake || 0, prof.shake || 0.22);
    FX.push({ k: 'fissure', x: ix, y: iy, r: 62, c: prof.primary, life: 0.65, m: 0.65 });
    for (let k = 0; k < 7; k++) {
      const ang = Math.random() * Math.PI * 2;
      FX.push({ k: 'dust', x: ix, y: iy, vx: Math.cos(ang) * 70, vy: Math.sin(ang) * 70, r: 5, c: 'rgba(195,180,150,0.8)', life: 0.4, m: 0.4 });
    }
  } else if (step === 2 && prof.shake) {
    G.shake = Math.max(G.shake || 0, prof.shake);
  }

  for (const e of E) {
    if (e.dead) continue;
    const dist = Math.hypot(e.x - P.x, e.y - P.y);
    const g = Math.abs(((Math.atan2(e.y - P.y, e.x - P.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const arc = prof.arc || 1.2;
    const pointBlank = dist <= (e.r + 36);
    if (pointBlank || (dist < reach + e.r + 8 && g < arc)) {
      const blockedSect = checkAnySectBarrierBlock(P, e, getAllOpenWorldSects(), G.user?.id || G._guestRtId);
      if (blockedSect) { emitBarrierBlockedFx(G, e.x, e.y, blockedSect.id); continue; }
      const { dmg, isCrit } = rollPlayerCrit(P, rawA, 0, !!P._forceNextCrit, e);
      const dealt = G.hurtEnemy(e, dmg, false, isCrit, basicDamageType);
      if (dealt > 0) {
        P._lastCombatAt = Date.now();
        // Basic attack costs 0 MP and restores +2 MP on hit
        P.mp = Math.min(P.mmp || 120, (P.mp || 0) + BASIC_ATTACK_MP_GAIN_ON_HIT);
      }
      if (stAid && stAid.lifeStealBonus > 0 && dealt > 0) {
        P.hp = Math.min(P.mhp, P.hp + Math.max(1, Math.round(dealt * stAid.lifeStealBonus)));
      }
      if (thirdHitProc && stAid?.thirdHitEffect === 'stun') {
        e.slow = Math.max(e.slow || 0, 1.4);
      }
    }
  }
  P._forceNextCrit = false;
  P._thirdHitProc = null;
}

export function castSkill(G, i, aimOverride = null) {
  const { P, sp, FX } = G;
  const E = getCombatEnemies(G);
  if (!P || P.absorbing) return { ok: false, code: 'BUSY' };
  if (isPlayerSpectatingLocked(G)) {
    const nowTs = Date.now();
    if (!P._specWarnAt || nowTs - P._specWarnAt > 2000) {
      P._specWarnAt = nowTs;
      G.say?.('👻 Đang ở trạng thái Tiên Hồn Quan Sát — không thể thi triển kỹ năng!', 2.2);
    }
    return { ok: false, code: 'SPECTATING' };
  }
  if (!Array.isArray(P.cd) || P.cd.length < 7) P.cd = [0, 0, 0, 0, 0, 0, 0];
  if (!Array.isArray(P.rings) || P.rings.length < 7) {
    P.rings = [...(P.rings || []), null, null, null, null, null, null, null].slice(0, 7);
  }
  // Inspect raw slot before ensureSkillLoadout self-heals so tampered cross-faction skills return explicit CROSS_FACTION_FORBIDDEN
  const rawSlotId = Array.isArray(P.equippedSkills) ? P.equippedSkills[i] : null;
  if (rawSlotId && isFactionExclusiveSkill(rawSlotId)) {
    const rawDef = resolveSkillDef(P, rawSlotId);
    if (rawDef && sp && rawDef.factionId !== sp.id) {
      P.equippedSkills[i] = null;
      G.say(`🔒 [${rawDef.n}] là Võ Học Bản Môn của phái khác — không thể thi triển!`, 2.8);
      return { ok: false, code: 'CROSS_FACTION_FORBIDDEN' };
    }
  }
  const s = getEquippedSkill(P, sp, i);
  if (!s) {
    G.say('Ô kỹ năng này chưa được trang bị! Bấm K (Võ Học) để gắn chiêu.', 2.5);
    return { ok: false, code: 'EMPTY_SLOT' };
  }
  if (s.id === 'summon_skeleton') {
    const res = castSummonSkeleton(G);
    if (res.ok) {
      P.cd[i] = SKELETON_COOLDOWN_SEC;
      P.med = false;
      P.animState = 'cast';
      P.animDuration = 0.42;
      P.animTimer = 0.42;
      broadcastSkillVfx(G, {
        skillId: 'summon_skeleton',
        kind: 'aoe',
        elemColor: '#7c4dff',
        elemColor2: '#80deea',
        originX: P.x,
        originY: P.y,
        radius: 68,
      });
    }
    return { ...res, skill: s };
  }
  // HARD LAW 1: Class-exclusive Võ Học Bản Môn can NEVER be cast by another class!
  if (isFactionExclusiveSkill(s) && sp && s.factionId !== sp.id) {
    G.say(`🔒 [${s.n}] là Võ Học Bản Môn của phái khác — không thể thi triển!`, 2.8);
    return { ok: false, code: 'CROSS_FACTION_FORBIDDEN' };
  }
  // HARD LAW 2: World Manuals with weaponType can ONLY be cast while equipping the matching weapon!
  const wChk = checkSkillWeaponRequirement(P, s);
  if (!wChk.ok) {
    G.say(`🔒 ${wChk.reason}`, 3.0);
    return { ok: false, code: 'WRONG_WEAPON', requiredWeapon: wChk.requiredType, reason: wChk.reason };
  }
  const ring = P.rings[i];
  if ((P.cd[i] || 0) > 0) return { ok: false, code: 'COOLDOWN' };
  const pDetSkill = getDetailedStats(P);
  let skillMpCost = getCanonicalSkillManaCost(P, i, s);
  if (pDetSkill.chaosInstability && P.mp < (P.mmp || 100) * 0.10 && (pDetSkill.daoHeart || 0) < 60) {
    skillMpCost = Math.round(skillMpCost * 1.25);
  }
  if (P.mp < skillMpCost) {
    G.say(`Không đủ Nội Năng (${Math.floor(P.mp)}/${skillMpCost} MP) để thi triển chiêu này!`, 1.8);
    return { ok: false, code: 'NO_MP' };
  }
  if (!dismountForCombat(G)) return { ok: false, code: 'DISMOUNT_BLOCKED' };

  const skillFaction = (s.factionId && FACTION_BY_ID[s.factionId]) || sp;
  const branch = ring ? ((s.branches || []).find((b) => b.id === ring.branchId) || {}) : {};
  const pMult = (ring ? ringPowerMult(ring) : 1.0) * (branch.dMult || 1);
  const cdFactor = ring ? ringCdFactor(ring) : 1.0;
  const skillRange = s.range || s.r || 260;
  const pBuffMods = getActiveBuffModifiers(P);
  const cdrMult = Math.max(0.55, 1 - safeNum(pBuffMods.cdrPct, 0));

  P.mp = Math.max(0, P.mp - skillMpCost);
  P._lastCombatAt = Date.now();
  P.cd[i] = +((s.cd || 4) * cdFactor * cdrMult).toFixed(2);
  P.med = false;

  const aim = resolveAimTarget(G, skillRange, aimOverride);
  const a = aim.angle;
  // STRICT ADAPTIVE LAW: ALL offensive skills resolve 1 single damage channel via resolveAdaptiveDamageChannel(P)
  const adaptiveSkill = resolveAdaptiveDamageChannel(P);
  const skillDmgType = s.damageType === 'true' ? 'true' : adaptiveSkill.damageType;
  const purityMult = 1 + (safeNum(pDetSkill.spiritPurity, 0) / 100);
  const resonanceMult = 1 + (safeNum(pDetSkill.elementalResonancePct, 0) / 100);
  const A = Math.max(1, Math.round(safeNum(adaptiveSkill.attackPower, 20) * purityMult * resonanceMult));
  const rawD = s.d ?? s.dmgMult;
  const skillPower = rawD === 0 ? 0 : Math.max(0.25, safeNum(rawD, 1.5));
  const supportPower = calcSupportPower(P, skillFaction);
  const sig = skillFaction && skillFaction.visualSignature;
  const c = (ring && TIER_COLORS[ring.tier]) || (skillFaction && skillFaction.c) || (sig && sig.particleColor) || (sig && sig.rimColor) || '#ffd54a';
  P.face = a;
  if (Math.abs(Math.cos(a)) > 0.05) P.facingX = Math.cos(a) < 0 ? -1 : 1;
  P.dir8 = ((Math.round((a + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;

  P.animState = 'cast';
  P.activeSkillIdx = i;
  P.animDuration = (s.role === 'ultimate' || i >= 5) ? 0.68 : 0.46;
  P.animTimer = P.animDuration;
  P.atkAnim = 0.30;
  P.atkAngle = a;

  // Floating skill cast name cleanly ABOVE overhead nameplate (P.y - 78, never overlaps P.y - 52, ZERO "Tầm xxxpx"!)
  const skillName = branch.name ? `${s.n}` : s.n;
  FX.push({ k: 't', x: P.x, y: P.y - 78, txt: skillName, c, life: 1.05, m: 1.05 });

  // Build ONE immutable SkillCastEvent in World Coordinates (used identically by Local & Remote!)
  const resolvedMechanic = (s.stackDetonate && (s.mechanic === 'multi_wave_or_execute' || s.n === 'Dị Độc Bạo Phá'))
    ? 'aoe_detonate_burst'
    : (s.mechanic || s.t || s.aimType || 'cone_slash');
  const resolvedTargetX = (resolvedMechanic === 'aoe_detonate_burst' && aimOverride == null && aim.x == null)
    ? P.x
    : (aim.x ?? (P.x + Math.cos(a) * Math.min(skillRange, 220)));
  const resolvedTargetY = (resolvedMechanic === 'aoe_detonate_burst' && aimOverride == null && aim.y == null)
    ? P.y
    : (aim.y ?? (P.y + Math.sin(a) * Math.min(skillRange, 220)));
  const resolvedDurationMs = resolvedMechanic === 'summon_or_trap'
    ? Math.round((s.trapDur || s.summonDur || 14) * 1000)
    : resolvedMechanic === 'beam_channel'
      ? Math.round((s.beamDur || 1.25) * 1000)
      : resolvedMechanic === 'ground_zone'
        ? Math.round((s.dotDur || 3.8) * 1000)
        : 650;
  const nonClassRecipe = !s.vfxRecipeId ? resolveNonClassVfxRecipe(s) : null;
  const skillCastEvent = buildSkillCastEvent(G, {
    classId: skillFaction?.id || sp.id,
    skillId: s.id || `skill_${i}`,
    vfxRecipeId: s.vfxRecipeId || nonClassRecipe || null,
    mechanicType: resolvedMechanic,
    element: s.element || skillFaction?.element || sp.element || '',
    weaponType: s.weaponType || null,
    elemColor: s.color || c,
    elemColor2: (sig && sig.coreColor) || '#ffffff',
    glyph: (sig && sig.glyph) || '道',
    originX: P.x,
    originY: P.y,
    targetX: resolvedTargetX,
    targetY: resolvedTargetY,
    aimAngle: a,
    range: skillRange,
    radius: s.aoeRadius || s.trapRadius || s.r || 150,
    width: s.width || 56,
    coneAngle: s.coneDeg || 105,
    durationMs: resolvedDurationMs,
    fanCount: s.fanCount || 5,
    waveCount: s.waveCount || 0,
    waveSpan: s.waveSpan || 0,
    waveRadius: s.waveRadius || 0,
    tauntRadius: s.tauntRadius || 0,
    step: i,
    rarity: ring ? (ring.tier || 0) : 0,
  });
  // Broadcast single authoritative SkillCastEvent for non-dash skills right away;
  // dash/blink skills (`blink_backstab`) broadcast right after computing final `(endX, endY)` inside `executeMobaSkill`!
  const deferDashBroadcast = (resolvedMechanic === 'blink_backstab');
  if (!deferDashBroadcast) {
    broadcastSkillVfx(G, skillCastEvent);
  }

  // Root Bone Injury backlash (5% Max HP damage occasionally when casting skills)
  const rbPen = getRootBonePenalties(P);
  if (rbPen.active && Math.random() < rbPen.backlashChance) {
    const blDmg = Math.max(5, Math.round(P.mhp * rbPen.backlashHpPct));
    P.hp = Math.max(1, P.hp - blDmg);
    FX.push({ k: 't', x: P.x, y: P.y - 96, txt: `💔 Tẩu Hỏa Phản Phệ -${blDmg}`, c: '#ff1744', life: 1.4, m: 1.4 });
  }

  // Only spawn legacy faction animation for non-MOBA skills WITHOUT bespoke non-class VFX!
  const isMobaSkill = !!(s.mechanic && [
    'cone_slash', 'line_pierce', 'beam_channel', 'volley_fan', 'moving_barrage',
    'boomerang', 'hook_pull', 'wall_barrier', 'blink_backstab', 'untargetable_slash',
    'stealth_empower', 'aa_steroid', 'chain_bounce', 'tether_link', 'shield_taunt_reflect',
    'summon_or_trap', 'multi_wave_or_execute', 'ground_zone',
  ].includes(s.mechanic));
  if (nonClassRecipe) {
    // Bespoke 60-PNG Non-Class VFX (identical on Local Caster & Remote Multiplayer Viewers!)
    playSkillVfx(G, skillCastEvent, { isRemote: false });
  } else if (!isMobaSkill) {
    spawnFactionSkillAnimation(G, skillFaction, s, aim, i);
  } else if (sig && !s.vfxRecipeId) {
    // Emit lightweight faction-signature particles without any fallback ground circle!
    for (let k = 0; k < 7; k++) {
      const pa = a + (Math.random() - 0.5) * 1.4;
      const spd = 75 + Math.random() * 110;
      FX.push({
        k: 'sig_particle', shape: sig.particleShape, glyph: sig.glyph,
        x: P.x + (Math.random() - 0.5) * 20, y: P.y + (Math.random() - 0.5) * 20,
        vx: Math.cos(pa) * spd, vy: Math.sin(pa) * spd - 14,
        rot: Math.random() * Math.PI * 2,
        c: k % 2 === 0 ? sig.particleColor : sig.coreColor, rim: sig.rimColor,
        r: 5, life: 0.42 + Math.random() * 0.25, m: 0.67,
      });
    }
  }

  // Signature Divine World Manual VFX Burst fallback ONLY if no bespoke non-class recipe matched
  if (!nonClassRecipe && s.isWorldManual && (s.rarity === 'divine' || s.isDivineManual)) {
    FX.push({ k: 'r', x: P.x, y: P.y, r: Math.max(130, (s.aoeRadius || 160)), c: '#ffd700', life: 0.65, m: 0.65 });
    FX.push({ k: 'r', x: aim.x, y: aim.y, r: Math.max(110, (s.aoeRadius || 140) * 0.8), c: '#ff2e63', life: 0.55, m: 0.55 });
    G.shake = Math.max(G.shake || 0, 0.28);
  }

  // World Manual special status effects helper (stun, bleed, armor_break, lifesteal, slow)
  const applyWorldManualEffect = (enemy, dealtDmg) => {
    if (!s.effect || !enemy) return;
    if (s.effect === 'stun') enemy.slow = Math.max(enemy.slow || 0, 1.4);
    else if (s.effect === 'slow') enemy.slow = Math.max(enemy.slow || 0, 2.5);
    else if (s.effect === 'bleed') {
      enemy.bleedDmg = Math.max(enemy.bleedDmg || 0, Math.round(dealtDmg * 0.14));
      enemy.bleedTimer = Math.max(enemy.bleedTimer || 0, 3.0);
    } else if (s.effect === 'armor_break') {
      enemy.armorBreak = Math.max(enemy.armorBreak || 0, 4.0);
    } else if (s.effect === 'lifesteal' && dealtDmg > 0) {
      const healAmt = Math.max(2, Math.round(dealtDmg * 0.18));
      P.hp = Math.min(P.mhp, P.hp + healAmt);
      FX.push({ k: 't', x: P.x, y: P.y - 24, txt: `+${healAmt}`, c: '#69f0ae', life: 0.7, m: 0.7 });
    }
  };

  const pDetStats = getDetailedStats(P);
  const baseArmorPen = safeNum(skillDmgType === 'magic' ? (pDetStats.magicPen ?? pDetStats.armorPen) : pDetStats.armorPen, 0.08) + safeNum(s.armorPenBonus, 0);
  // Base/gear/set lifeSteal & manaSteal run universally inside G.hurtEnemy -> applyDamageLeech; only skill-specific bonus lifesteal goes here!
  const baseLifeSteal = safeNum(s.lifesteal, 0) + safeNum(branch.lifesteal, 0);
  const skillCritBonus = safeNum(s.critBonus, 0);
  const mech = s.mechanic || s.t;
  const maxW = G.dungeon ? (G.dungeon.w || 1200) : (G.inCelestialRealm ? 4200 : WORLD_W);
  const maxH = G.dungeon ? (G.dungeon.h || 900) : (G.inCelestialRealm ? 2800 : WORLD_H);
  const walls = (G.dungeon && G.dungeon.walls) || G.walls || [];
  const checkWater = !G.dungeon && !G.inCelestialRealm && !G.inHomestead && !G.inSect;

  const applyHitExtras = (enemy, baseRawDmg, extraMult = 1.0) => {
    if (!enemy || enemy.dead) return 0;
    const blockedSect = checkAnySectBarrierBlock(P, enemy, getAllOpenWorldSects(), G.user?.id || G._guestRtId);
    if (blockedSect) { emitBarrierBlockedFx(G, enemy.x, enemy.y, blockedSect.id); return 0; }
    let mult = extraMult;
    if (s.stackTag && s.stackDetonate) {
      const curSt = (enemy.skillStacks && enemy.skillStacks[s.stackTag]) || 0;
      if (curSt > 0) {
        mult *= (1 + curSt * 0.45);
        enemy.skillStacks[s.stackTag] = 0;
        FX.push({ k: 'r', x: enemy.x, y: enemy.y, r: 92, c, life: 0.45, m: 0.45 });
        FX.push({ k: 't', x: enemy.x, y: enemy.y - 36, txt: `💥 Bạo Ấn ×${curSt}!`, c: '#ffd54a', life: 1.0, m: 1.0 });
      }
    }
    const { dmg, isCrit } = rollPlayerCrit(P, baseRawDmg * mult, skillCritBonus);
    const penBoost = 1 + Math.min(0.45, baseArmorPen * 0.65);
    const dealt = G.hurtEnemy(enemy, sanitizeDamage(dmg * penBoost, 1), false, isCrit, skillDmgType);
    applyWorldManualEffect(enemy, dealt);
    if (s.armorBreakDur) enemy.armorBreak = Math.max(enemy.armorBreak || 0, s.armorBreakDur);
    const slowDur = branch.slow || s.s || 0;
    if (slowDur) enemy.slow = Math.max(enemy.slow || 0, slowDur);
    if (s.stackTag && s.stackApply > 0) {
      if (!enemy.skillStacks) enemy.skillStacks = {};
      enemy.skillStacks[s.stackTag] = Math.min(8, (enemy.skillStacks[s.stackTag] || 0) + s.stackApply);
      FX.push({ k: 't', x: enemy.x, y: enemy.y - 32, txt: `✦ Ấn ×${enemy.skillStacks[s.stackTag]}`, c, life: 0.75, m: 0.75 });
    }
    if (s.knockback && s.pullDir !== 'in') {
      const ka = Math.atan2(enemy.y - P.y, enemy.x - P.x);
      enemy.x = Math.max(36, Math.min(maxW - 36, enemy.x + Math.cos(ka) * s.knockback));
      enemy.y = Math.max(36, Math.min(maxH - 36, enemy.y + Math.sin(ka) * s.knockback));
    }
    return dealt;
  };

  const applyLifeStealTotal = (totalDealt) => {
    if (baseLifeSteal > 0 && totalDealt > 0) {
      const h = Math.max(1, Math.round(totalDealt * baseLifeSteal));
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 24, txt: `+${h}`, c: '#69f0ae', life: 0.75, m: 0.75 });
    }
  };

  // Delegate directly to MOBA 14-Mechanic Engine for all 23 Factions!
  if (isMobaSkill && executeMobaSkill(G, s, i, aim, {
    E, A, skillPower, pMult, supportPower, skillDmgType,
    c, c2: (sig && sig.coreColor) || '#ffffff', glyph: (sig && sig.glyph) || '道',
    skillRange, applyHitExtras, applyLifeStealTotal, sanitizeDamage,
    castEvent: skillCastEvent,
    onBroadcastFinalEvent: deferDashBroadcast ? (finalEv) => {
      broadcastSkillVfx(G, finalEv);
      broadcastForcePosSync(G, 'dash');
    } : null,
  })) {
    return { ok: true, skill: s, castEvent: skillCastEvent };
  }

  // MECHANIC 1: DASH_STRIKE & BLINK_BACKSTAB (Strictly only for the 7 agile/assassin classes!)
  if (s.t === 'dash' || mech === 'dash_strike' || mech === 'blink_backstab') {
    audio.playDash ? audio.playDash() : audio.playSkill();
    const dashDist = Math.min(skillRange, s.dashDist || 240);
    const startX = P.x;
    const startY = P.y;
    let endX = startX;
    let endY = startY;

    if (mech === 'blink_backstab' || s.blinkBackstab) {
      // Find nearest enemy in range/direction and blink right behind them!
      let target = null;
      let bestD = dashDist + 100;
      for (const e of E) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - startX, e.y - startY);
        if (d < bestD) { bestD = d; target = e; }
      }
      if (target) {
        const angToT = Math.atan2(target.y - startY, target.x - startX);
        const bx = Math.max(36, Math.min(maxW - 36, target.x + Math.cos(angToT) * (target.r + 22)));
        const by = Math.max(36, Math.min(maxH - 36, target.y + Math.sin(angToT) * (target.r + 22)));
        if (!walls.some((w) => pointInRect(bx, by, 14, w)) && (!checkWater || !isPointInAnyWater(bx, by, 14))) {
          endX = bx; endY = by;
        }
        FX.push({ k: 'chain_arc', x: startX, y: startY, x2: endX, y2: endY, c, c2: '#ffffff', life: 0.35, m: 0.35 });
      }
    }
    if (endX === startX && endY === startY) {
      const steps = 10;
      for (let stIdx = 1; stIdx <= steps; stIdx++) {
        const candX = Math.max(36, Math.min(maxW - 36, startX + Math.cos(a) * (dashDist * stIdx / steps)));
        const candY = Math.max(36, Math.min(maxH - 36, startY + Math.sin(a) * (dashDist * stIdx / steps)));
        if (checkWater && isPointInAnyWater(candX, candY, 14)) break;
        if (walls.some((w) => pointInRect(candX, candY, 14, w))) break;
        endX = candX;
        endY = candY;
      }
    }
    const prevDashX = P.x, prevDashY = P.y;
    P.x = endX;
    P.y = endY;
    enforceOpenWorldSectBarrier(G, prevDashX, prevDashY);
    endX = P.x;
    endY = P.y;
    P.inv = Math.max(P.inv || 0, 0.35);
    if (!G.inHomestead && !G.inSect) {
      tryDamageRemotePlayers(G, (startX + endX) * 0.5, (startY + endY) * 0.5, Math.max(84, dashDist * 0.65), A * skillPower * pMult, true);
      tryDamageSectGates(G, (startX + endX) * 0.5, (startY + endY) * 0.5, Math.max(84, dashDist * 0.65), A * skillPower * pMult);
    }
    let totalDealt = 0;
    for (const e of E) {
      if (e.dead) continue;
      const vx = endX - startX, vy = endY - startY;
      const len2 = vx * vx + vy * vy || 1;
      const tProj = Math.max(0, Math.min(1, ((e.x - startX) * vx + (e.y - startY) * vy) / len2));
      const px = startX + tProj * vx;
      const py = startY + tProj * vy;
      const hitSeg = Math.hypot(e.x - px, e.y - py) < (s.width || 52) + e.r;
      const hitEnd = Math.hypot(e.x - endX, e.y - endY) < Math.max(76, s.aoeRadius * 0.45) + e.r;
      if (hitSeg || hitEnd) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 2: SHIELD_REFLECT (Real absorbing HP shield + damage reflect + optional Taunt!)
  if (mech === 'shield_reflect') {
    audio.playSkill();
    const shPct = Math.max(0.18, safeNum(s.shieldPct, 0.30));
    const shDur = Math.max(4.0, safeNum(s.shieldDur, 6.5));
    const shVal = Math.max(25, Math.round(P.mhp * shPct));
    P.shieldHp = shVal;
    P.shieldMax = shVal;
    P.shieldTimer = shDur;
    if (s.reflectPct > 0) {
      P.reflectPct = s.reflectPct;
      P.reflectTimer = shDur;
    }
    if (s.fullGuard || branch.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.4; }
    if (s.selfHealPct || branch.selfHealPct) {
      const h = Math.round(P.mhp * (s.selfHealPct || branch.selfHealPct));
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 28, txt: `+${h}`, c: '#69f0ae', life: 0.9, m: 0.9 });
    }
    if (s.d >= 6 && s.t === 'buff') {
      P.buff = Math.max(P.buff || 0, s.d * 0.7);
      P.buffMult = Math.max(P.buffMult || 1.6, 1.75);
    }
    FX.push({ k: 'r', x: P.x, y: P.y, r: 96, c, life: 0.75, m: 0.75 });
    FX.push({ k: 't', x: P.x, y: P.y - 44, txt: `🛡 Khiên +${shVal}${s.reflectPct ? ` · Phản ${Math.round(s.reflectPct * 100)}%` : ''}`, c: '#ffe082', life: 1.3, m: 1.3 });
    if (s.tauntRadius > 0) {
      FX.push({ k: 'r', x: P.x, y: P.y, r: s.tauntRadius, c: '#ffca28', life: 0.65, m: 0.65 });
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - P.x, e.y - P.y) <= s.tauntRadius) {
          e.aggro = true;
          e.tauntTarget = P;
          e.slow = Math.max(e.slow || 0, 2.0);
        }
      }
    }
    return { ok: true, skill: s };
  }

  // MECHANIC 3: HEAL_CLEANSE_BUFF (Heal + Cleanse debuffs + Party Buff + optional Blood Sacrifice or Support Ult AoE!)
  if (mech === 'heal_cleanse_buff' || s.t === 'heal' || s.t === 'buff') {
    if (s.hpSacrificePct > 0) {
      const sac = Math.max(5, Math.round(P.hp * s.hpSacrificePct));
      if (P.hp > sac + 10) {
        P.hp -= sac;
        FX.push({ k: 't', x: P.x, y: P.y - 30, txt: `🩸 Tế Huyết -${sac}`, c: '#ff1744', life: 1.0, m: 1.0 });
      }
      P.buff = Math.max(P.buff || 0, s.d || 9.0);
      P.buffMult = 2.45;
      audio.playSkill();
      G.shake = Math.max(G.shake || 0, 0.28);
      FX.push({ k: 'rage_pillar', x: P.x, y: P.y, r: 105, life: 0.9, m: 0.9 });
    } else if (s.t === 'buff' && !s.selfHealPct && !s.cleanse && !s.partyBuffPct) {
      audio.playSkill();
      P.buff = branch.buffDur || s.d;
      P.buffMult = branch.buffMult || 2.0;
      G.shake = Math.max(G.shake || 0, 0.25);
      FX.push({ k: 'rage_pillar', x: P.x, y: P.y, r: 95, life: 0.85, m: 0.85 });
      if (branch.fullGuard || s.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.2; }
      return { ok: true, skill: s };
    } else {
      audio.playHeal();
      const baseHeal = s.selfHealPct
        ? Math.round(P.mhp * s.selfHealPct + safeNum(P.lv, 1) * 5)
        : Math.max(10, Math.round((safeNum(s.d, 80) + safeNum(P.lv, 1) * 7 + (P.attrs ? safeNum(P.attrs.spi, 5) * 3 : 0)) * safeNum(branch.hMult, 1)));
      P.hp = Math.min(P.mhp, P.hp + baseHeal);
      FX.push({ k: 't', x: P.x, y: P.y - 28, txt: `+${baseHeal} HP`, c: '#69f0ae', life: 1.0, m: 1.0 });
      if (!nonClassRecipe) {
        FX.push({ k: sp.id === 'hoaphuonghoang' ? 'phoenix_cocoon' : 'life_pillar', x: P.x, y: P.y, r: 84, life: 0.95, m: 0.95 });
      }
      // Also heal nearby companions & retinue
      for (const list of [G.companions, G.retinue]) {
        if (!Array.isArray(list)) continue;
        for (const ally of list) {
          if (ally && !(ally.downTimer > 0) && ally.mhp) {
            ally.hp = Math.min(ally.mhp, (ally.hp || 0) + baseHeal);
          }
        }
      }
    }
    if (s.cleanse) {
      P.shockTimer = 0;
      if (P.pillBuffs && P.pillBuffs.poison) P.pillBuffs.poison = 0;
      FX.push({ k: 't', x: P.x, y: P.y - 52, txt: '✨ Thanh Tẩy', c: '#b9f6ca', life: 0.9, m: 0.9 });
    }
    if (s.partyBuffPct > 0) {
      P.partyBuffPct = Math.max(P.partyBuffPct || 0, s.partyBuffPct);
      P.partyBuffTimer = Math.max(P.partyBuffTimer || 0, 10.0);
      FX.push({ k: 't', x: P.x, y: P.y - 68, txt: `✦ Tăng Công +${Math.round(s.partyBuffPct * 100)}%`, c: '#ffd54a', life: 1.15, m: 1.15 });
    }
    if (s.fullGuard || branch.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.2; }

    // Support Ultimates that BOTH heal allies AND blast enemies in AoE
    if (s.t === 'aoe' && s.d >= 2.0) {
      const rad = (branch.r || s.aoeRadius || s.r || 240) * (branch.rMult || 1);
      const cx = s.aimType === 'circle' ? aim.x : P.x;
      const cy = s.aimType === 'circle' ? aim.y : P.y;
      FX.push({ k: 'r', x: cx, y: cy, r: rad, c, life: 0.75, m: 0.75 });
      if (!G.inHomestead && !G.inSect) {
        tryDamageRemotePlayers(G, cx, cy, rad, sanitizeDamage(A * skillPower * pMult, 1), true);
        tryDamageSectGates(G, cx, cy, rad, sanitizeDamage(A * skillPower * pMult, 1));
      }
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - cx, e.y - cy) < rad + e.r) {
          applyHitExtras(e, A * skillPower * pMult);
        }
      }
    }
    return { ok: true, skill: s };
  }

  audio.playSkill();

  // Real-time PK / Duel offensive skill damage check (never fires on peaceful private maps!)
  if (!G.inHomestead && !G.inSect) {
    const skCx = aim.x ?? (P.x + Math.cos(a) * Math.min(skillRange * 0.5, 110));
    const skCy = aim.y ?? (P.y + Math.sin(a) * Math.min(skillRange * 0.5, 110));
    const skRad = Math.max(96, Math.min(260, s.aoeRadius || skillRange * 0.65));
    const skDmg = sanitizeDamage(A * skillPower * pMult, 1);
    tryDamageRemotePlayers(G, skCx, skCy, skRad, skDmg, true);
    tryDamageSectGates(G, skCx, skCy, skRad, skDmg);
  }

  // MECHANIC 4: SUMMON_UNIT (Spawns autonomous Puppet / Spirit Beast / Buff Pagoda / Ghost Wraith!)
  if (mech === 'summon_unit') {
    if (!Array.isArray(G.summons)) G.summons = [];
    const sx = aim.x ?? (P.x + Math.cos(a) * 90);
    const sy = aim.y ?? (P.y + Math.sin(a) * 90);
    const dur = Math.max(8, safeNum(s.summonDur, 14));
    const power = Math.max(0.7, safeNum(s.summonPower, 1.3));
    if (G.summons.length >= 3) G.summons.shift();
    G.summons.push({
      id: `sum_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: s.summonType || 'puppet',
      name: s.summonName || s.n,
      x: Math.max(48, Math.min(maxW - 48, sx)),
      y: Math.max(48, Math.min(maxH - 48, sy)),
      atk: Math.max(10, Math.round(A * power)),
      life: dur,
      maxLife: dur,
      atkTimer: 0.35,
      color: c,
      color2: (sig && sig.coreColor) || '#ffffff',
      glyph: (sig && sig.glyph) || '靈',
      isPagoda: s.summonType === 'pagoda',
      r: s.ultimate ? 24 : 18,
    });
    FX.push({ k: 'r', x: sx, y: sy, r: s.aoeRadius || 150, c, life: 0.7, m: 0.7 });
    FX.push({ k: 't', x: sx, y: sy - 38, txt: `✦ Triệu Hoán: ${s.summonName || s.n}`, c: '#ffe082', life: 1.3, m: 1.3 });
    // Initial summon arrival burst
    const impactRad = s.aoeRadius || 150;
    let totalDealt = 0;
    for (const e of E) {
      if (!e.dead && Math.hypot(e.x - sx, e.y - sy) < impactRad + e.r) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 5: TRAP_PLACE (Places armed trap on ground that roots & explodes when enemies step near!)
  if (mech === 'trap_place') {
    if (!Array.isArray(G.traps)) G.traps = [];
    const tx = Math.max(48, Math.min(maxW - 48, aim.x ?? (P.x + Math.cos(a) * 140)));
    const ty = Math.max(48, Math.min(maxH - 48, aim.y ?? (P.y + Math.sin(a) * 140)));
    const dur = Math.max(6, safeNum(s.trapDur, 14));
    if (G.traps.length >= 5) G.traps.shift();
    G.traps.push({
      id: `trap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: s.n,
      x: tx,
      y: ty,
      triggerR: s.trapRadius || 125,
      aoeR: s.aoeRadius || 165,
      dmg: sanitizeDamage(A * skillPower * pMult * (1 + baseArmorPen * 0.5), 1),
      slow: s.s || 4.0,
      armDelay: 0.15,
      life: dur,
      maxLife: dur,
      color: c,
      color2: (sig && sig.coreColor) || '#ffffff',
      glyph: (sig && sig.glyph) || '陣',
      stackTag: s.stackTag || null,
      stackApply: s.stackApply || 0,
    });
    FX.push({ k: 'r', x: tx, y: ty, r: s.trapRadius || 125, c, life: 0.5, m: 0.5 });
    FX.push({ k: 't', x: tx, y: ty - 28, txt: `⚙ Đặt Bẫy: ${s.n}`, c, life: 1.0, m: 1.0 });
    return { ok: true, skill: s };
  }

  // MECHANIC 6: CHAIN_BOUNCE (Arcs/bounces across up to N distinct enemies with jagged chain lightning/sound FX!)
  if (mech === 'chain_bounce') {
    const maxBounces = Math.max(3, safeNum(s.chainCount, 4));
    const hitSet = new Set();
    let curX = P.x;
    let curY = P.y;
    // Pick first target nearest aim point (or along aim ray)
    let current = null;
    let bestD = skillRange + 120;
    for (const e of E) {
      if (e.dead) continue;
      const dFromP = Math.hypot(e.x - P.x, e.y - P.y);
      if (dFromP > skillRange + 80) continue;
      const dToAim = Math.hypot(e.x - aim.x, e.y - aim.y);
      if (dToAim < bestD) { bestD = dToAim; current = e; }
    }
    let totalDealt = 0;
    for (let bounce = 0; bounce < maxBounces && current; bounce++) {
      hitSet.add(current);
      FX.push({ k: 'chain_arc', x: curX, y: curY, x2: current.x, y2: current.y, c, c2: (sig && sig.coreColor) || '#ffffff', life: 0.42, m: 0.42 });
      const decay = Math.max(0.62, 1 - bounce * 0.08);
      totalDealt += applyHitExtras(current, A * skillPower * pMult * decay);
      curX = current.x;
      curY = current.y;
      let nextTarget = null;
      let nextBest = 290;
      for (const cand of E) {
        if (cand.dead || hitSet.has(cand)) continue;
        const dd = Math.hypot(cand.x - curX, cand.y - curY);
        if (dd < nextBest) { nextBest = dd; nextTarget = cand; }
      }
      current = nextTarget;
    }
    if (hitSet.size === 0) {
      // Visual arc toward aim point even if no target in range
      FX.push({ k: 'chain_arc', x: P.x, y: P.y, x2: aim.x, y2: aim.y, c, c2: '#ffffff', life: 0.35, m: 0.35 });
    }
    applyLifeStealTotal(totalDealt);
    if (s.selfHealPct) {
      const h = Math.round(P.mhp * s.selfHealPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.85, m: 0.85 });
    }
    return { ok: true, skill: s };
  }

  // MECHANIC 7: GROUND_ZONE_DOT (Persistent 4-6.5s elemental zone + initial burst!)
  if (mech === 'ground_zone_dot') {
    if (!Array.isArray(G.groundZones)) G.groundZones = [];
    const rad = (branch.r || s.aoeRadius || s.r || 180) * (branch.rMult || 1);
    const cx = s.aimType === 'self_aoe' ? P.x : (aim.x ?? P.x);
    const cy = s.aimType === 'self_aoe' ? P.y : (aim.y ?? P.y);
    const dur = Math.max(3.5, safeNum(s.dotDur, 5.0));
    if (G.groundZones.length >= 6) G.groundZones.shift();
    G.groundZones.push({
      id: `zone_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: cx,
      y: cy,
      r: rad,
      color: c,
      color2: (sig && sig.coreColor) || '#ffffff',
      glyph: (sig && sig.glyph) || '陣',
      dmgPerTick: sanitizeDamage(A * Math.max(0.45, safeNum(s.dotDmg, 0.85)) * pMult, 1),
      tickInterval: 0.55,
      tickTimer: 0.55,
      life: dur,
      maxLife: dur,
      slow: s.s || 2.0,
      lifesteal: baseLifeSteal,
      stackTag: s.stackTag || null,
      stackApply: s.stackApply || 0,
      pullDir: s.pullDir || null,
    });
    FX.push({ k: 'r', x: cx, y: cy, r: rad, c, life: 0.75, m: 0.75 });
    if (s.ultimate) G.shake = Math.max(G.shake || 0, 0.36);
    let totalDealt = 0;
    for (const e of E) {
      if (!e.dead && Math.hypot(e.x - cx, e.y - cy) < rad + e.r) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 8: PULL_OR_KNOCKBACK (Black-hole vortex pull IN or shockwave blast OUT + Taunt!)
  if (mech === 'pull_or_knockback') {
    const rad = (branch.r || s.aoeRadius || s.r || 180) * (branch.rMult || 1);
    const isCircle = s.aimType === 'circle';
    const cx = isCircle ? aim.x : P.x;
    const cy = isCircle ? aim.y : P.y;
    const dir = s.pullDir || 'out';
    FX.push({ k: 'r', x: cx, y: cy, r: rad, c, life: 0.65, m: 0.65 });
    G.shake = Math.max(G.shake || 0, 0.28);
    let totalDealt = 0;
    for (const e of E) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - cx, e.y - cy);
      const hitLine = s.aimType === 'line'
        ? (Math.hypot(e.x - P.x, e.y - P.y) < skillRange + e.r && Math.abs(((Math.atan2(e.y - P.y, e.x - P.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.42)
        : (dist < rad + e.r);
      if (hitLine) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
        if (dir === 'in' && dist > 18) {
          const pullStrength = Math.min(dist - 14, 130);
          const pa = Math.atan2(cy - e.y, cx - e.x);
          e.x = Math.max(36, Math.min(maxW - 36, e.x + Math.cos(pa) * pullStrength));
          e.y = Math.max(36, Math.min(maxH - 36, e.y + Math.sin(pa) * pullStrength));
        } else if (dir === 'out') {
          const pushDist = s.knockback || 105;
          const pa = Math.atan2(e.y - cx, e.x - cx);
          e.x = Math.max(36, Math.min(maxW - 36, e.x + Math.cos(pa) * pushDist));
          e.y = Math.max(36, Math.min(maxH - 36, e.y + Math.sin(pa) * pushDist));
        }
        if (s.tauntRadius > 0) {
          e.aggro = true;
          e.tauntTarget = P;
        }
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 9: LINE_PIERCE (Piercing beam / sword wave / spear thrust hitting ALL enemies in line!)
  if (mech === 'line_pierce') {
    const len = Math.max(200, skillRange);
    const endX = P.x + Math.cos(a) * len;
    const endY = P.y + Math.sin(a) * len;
    const halfW = Math.max(32, (s.width || 36) * 0.85);
    FX.push({ k: 'pierce_beam', x: P.x, y: P.y, x2: endX, y2: endY, w: halfW, c, c2: (sig && sig.coreColor) || '#ffffff', life: 0.36, m: 0.36 });
    // Also spawn a visual projectile for motion readability
    G.shoot(P.x + Math.cos(a) * 18, P.y + Math.sin(a) * 18, a, 620, 0, 'p_fx', c, 10, P.lv, 0, {
      trail: (sig && sig.particleShape) || 'spark',
      life: Math.min(0.55, len / 620),
      visualOnly: true,
    });
    let totalDealt = 0;
    for (const e of E) {
      if (e.dead) continue;
      const vx = endX - P.x, vy = endY - P.y;
      const len2 = vx * vx + vy * vy || 1;
      const tProj = Math.max(0, Math.min(1, ((e.x - P.x) * vx + (e.y - P.y) * vy) / len2));
      const px = P.x + tProj * vx;
      const py = P.y + tProj * vy;
      if (Math.hypot(e.x - px, e.y - py) <= halfW + e.r) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 10: SINGLE_BURST (Precision high-impact focused nuke with armor pen & crit bonus!)
  if (mech === 'single_burst') {
    const focusRad = Math.max(85, s.aoeRadius || 105);
    const cx = s.aimType === 'circle' ? aim.x : (P.x + Math.cos(a) * Math.min(skillRange, 180));
    const cy = s.aimType === 'circle' ? aim.y : (P.y + Math.sin(a) * Math.min(skillRange, 180));
    FX.push({ k: 'r', x: cx, y: cy, r: focusRad, c, life: 0.55, m: 0.55 });
    G.shake = Math.max(G.shake || 0, s.ultimate ? 0.38 : 0.24);
    let primary = null;
    let bestD = focusRad + 90;
    for (const e of E) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d < bestD) { bestD = d; primary = e; }
    }
    let totalDealt = 0;
    if (primary) {
      // Focused primary strike takes 100%, splash nearby enemies take 45%
      totalDealt += applyHitExtras(primary, A * skillPower * pMult);
      FX.push({ k: 'chain_arc', x: P.x, y: P.y, x2: primary.x, y2: primary.y, c, c2: '#fff59d', life: 0.3, m: 0.3 });
      for (const e of E) {
        if (e === primary || e.dead) continue;
        if (Math.hypot(e.x - primary.x, e.y - primary.y) < focusRad * 0.85 + e.r) {
          totalDealt += applyHitExtras(e, A * skillPower * pMult * 0.45);
        }
      }
    }
    applyLifeStealTotal(totalDealt);
    return { ok: true, skill: s };
  }

  // MECHANIC 11 & 12: STACK_DETONATE, CONE_CLEAVE, plus standard AOE / BOLT / FAN (World Manuals compatible!)
  if (s.t === 'aoe' || branch.asAoe || mech === 'cone_cleave' || (mech === 'stack_detonate' && s.t !== 'bolt' && s.t !== 'fan')) {
    const rad = (branch.r || s.aoeRadius || s.r || 150) * (branch.rMult || 1);
    const isCircle = s.aimType === 'circle' && !branch.asAoe;
    const isCone = s.aimType === 'cone';
    const cx = isCircle ? aim.x : P.x;
    const cy = isCircle ? aim.y : P.y;

    if (!nonClassRecipe) {
      if (sp.id === 'lamnganthao') {
        if (i === 0) FX.push({ k: 'vine_bind', x: cx, y: cy, r: rad, life: 0.85, m: 0.85 });
        else if (i === 1) FX.push({ k: 'vine_storm', x: cx, y: cy, r: rad, life: 0.85, m: 0.85 });
        else { G.shake = Math.max(G.shake || 0, 0.32); FX.push({ k: 'vine_forest', x: cx, y: cy, r: rad, life: 1.05, m: 1.05 }); }
      } else if (sp.id === 'haothienchuy') {
        if (i === 0) { G.shake = Math.max(G.shake || 0, 0.26); FX.push({ k: 'hammer_cone', x: P.x, y: P.y, a, r: rad, life: 0.65, m: 0.65 }); }
        else if (i === 1) { G.shake = Math.max(G.shake || 0, 0.4); FX.push({ k: 'sky_hammer', x: cx, y: cy, r: rad, life: 0.9, m: 0.9 }); }
        else { G.shake = Math.max(G.shake || 0, 0.45); FX.push({ k: 'hammer_cyclone', x: cx, y: cy, r: rad, life: 1.05, m: 1.05 }); }
      } else if (sp.id === 'hoaphuonghoang') {
        G.shake = Math.max(G.shake || 0, 0.36);
        FX.push({ k: 'phoenix_swoop', x: cx, y: cy, a, r: rad, life: 1.0, m: 1.0 });
      } else {
        FX.push({ k: 'r', x: cx, y: cy, r: rad, c, life: 0.55, m: 0.55 });
      }
    }

    let totalDealt = 0;
    for (const e of E) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - cx, e.y - cy);
      let hit = dist < rad + e.r;
      if (hit && isCone) {
        const g = Math.abs(((Math.atan2(e.y - P.y, e.x - P.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        hit = g < (s.width || 1.35) * 0.65;
      }
      if (hit) {
        totalDealt += applyHitExtras(e, A * skillPower * pMult);
        if (sp.id === 'lamnganthao' && (i === 0 || i === 1)) {
          e.rooted = Math.max(e.rooted || 0, s.s || 3.2);
        }
      }
    }
    applyLifeStealTotal(totalDealt);
    if (branch.selfHealPct || s.selfHealPct) {
      P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * (branch.selfHealPct || s.selfHealPct)));
    }
  } else if (s.t === 'bolt') {
    const cnt = branch.multi || 1;
    const spd = 500;
    const life = Math.max(0.5, skillRange / spd);
    for (let k = 0; k < cnt; k++) {
      const off = cnt > 1 ? (k - 0.5) * 0.14 : 0;
      const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult, skillCritBonus);
      G.shoot(P.x + Math.cos(a) * 18, P.y + Math.sin(a) * 18, a + off, spd, dmg, 'p', c, branch.bigBolt ? 15 : 12, P.lv, s.s || 0, {
        trail: sp.id === 'hoaphuonghoang' ? 'phoenix' : ((sig && sig.particleShape) || 'spark'),
        explode: branch.bigBolt ? 96 : 68,
        life,
        isCrit,
        damageType: skillDmgType,
        stackTag: s.stackTag || null,
        stackApply: s.stackApply || 0,
        stackDetonate: !!s.stackDetonate,
        armorBreakDur: s.armorBreakDur || 0,
      });
    }
  } else if (s.t === 'fan') {
    if (sp.id === 'hoaphuonghoang') FX.push({ k: 'phoenix_wings', x: P.x, y: P.y, a, life: 0.65, m: 0.65 });
    const cnt = branch.fanCount || s.fanCount || 6;
    const spd = 480;
    const life = Math.max(0.55, skillRange / spd);
    for (let k = 0; k < cnt; k++) {
      const spread = cnt > 5 ? 0.15 : 0.2;
      const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult, skillCritBonus);
      G.shoot(P.x + Math.cos(a) * 14, P.y + Math.sin(a) * 14, a + (k - (cnt - 1) / 2) * spread, spd, dmg, 'p', c, 10, P.lv, branch.slow || s.s || 0, {
        trail: sp.id === 'hoaphuonghoang' ? 'feather' : ((sig && sig.particleShape) || 'spark'),
        explode: 44,
        life,
        isCrit,
        damageType: skillDmgType,
        stackTag: s.stackTag || null,
        stackApply: s.stackApply || 0,
        stackDetonate: !!s.stackDetonate,
        armorBreakDur: s.armorBreakDur || 0,
      });
    }
  }
  return { ok: true, skill: s };
}

/**
 * Ticks persistent combat mechanics every frame:
 * - Player Shield, Reflect & Party Buff timers
 * - Ground Zones (DoT + pull + slow + stacks)
 * - Armed Traps (proximity detonation + root)
 * - Autonomous Summons (Puppet, Spirit Beast, Buff Pagoda, Ghost Wraith)
 */
export function updateCombatEffects(G, dt) {
  const { P, FX } = G;
  if (!P) return;
  const safeDt = Math.min(Math.max(safeNum(dt, 0), 0), 0.1);
  if (P.shieldTimer > 0) {
    P.shieldTimer = Math.max(0, P.shieldTimer - safeDt);
    if (P.shieldTimer <= 0) { P.shieldHp = 0; P.shieldMax = 0; }
  }
  if (P.reflectTimer > 0) {
    P.reflectTimer = Math.max(0, P.reflectTimer - safeDt);
    if (P.reflectTimer <= 0) P.reflectPct = 0;
  }
  if (P.partyBuffTimer > 0) {
    P.partyBuffTimer = Math.max(0, P.partyBuffTimer - safeDt);
    if (P.partyBuffTimer <= 0) P.partyBuffPct = 0;
  }
  tickSupportBuffs(G, safeDt);
  updateMobaMechanics(G, safeDt);
  updateSkeletonSummons(G, safeDt);
  const E = getCombatEnemies(G);

  // 1. Ground Zones (DoT)
  if (Array.isArray(G.groundZones)) {
    for (let i = G.groundZones.length - 1; i >= 0; i--) {
      const z = G.groundZones[i];
      z.life -= safeDt;
      if (z.visualOnly) {
        if (z.life <= 0) G.groundZones.splice(i, 1);
        continue;
      }
      z.tickTimer -= safeDt;
      if (z.tickTimer <= 0) {
        z.tickTimer = z.tickInterval || 0.55;
        if ((z.dmgPerTick || 0) > 0 && !G.inHomestead && !G.inSect) {
          tryDamageRemotePlayers(G, z.x, z.y, z.r, z.dmgPerTick, {
            isSkill: true,
            skillId: 'ground_zone_tick',
            ccEffect: z.slow ? { slow: Math.min(2.0, z.slow) } : null,
          });
        }
        let tickDealt = 0;
        for (const e of E) {
          if (e.dead) continue;
          const dist = Math.hypot(e.x - z.x, e.y - z.y);
          if (dist <= z.r + e.r) {
            tickDealt += G.hurtEnemy(e, z.dmgPerTick, false, false);
            if (z.slow) e.slow = Math.max(e.slow || 0, Math.min(2.0, z.slow));
            if (z.stackTag && z.stackApply > 0) {
              if (!e.skillStacks) e.skillStacks = {};
              e.skillStacks[z.stackTag] = Math.min(8, (e.skillStacks[z.stackTag] || 0) + z.stackApply);
            }
            if (z.pullDir === 'in' && dist > 20) {
              const pa = Math.atan2(z.y - e.y, z.x - e.x);
              e.x += Math.cos(pa) * 24;
              e.y += Math.sin(pa) * 24;
            }
          }
        }
        if (z.allyHealPerTick > 0 || z.allyMpPerTick > 0) {
          applySupportPackageToAllies(G, {
            originX: z.x,
            originY: z.y,
            radius: z.r,
            healAmt: z.allyHealPerTick || 0,
            mpAmt: z.allyMpPerTick || 0,
            cleanse: !!z.allyCleanse,
            color: z.color || '#69f0ae',
          });
        }
        if (z.lifesteal > 0 && tickDealt > 0) {
          P.hp = Math.min(P.mhp, P.hp + Math.max(1, Math.round(tickDealt * z.lifesteal)));
        }
      }
      if (z.life <= 0) G.groundZones.splice(i, 1);
    }
  }

  // 2. Armed Traps
  if (Array.isArray(G.traps)) {
    for (let i = G.traps.length - 1; i >= 0; i--) {
      const tr = G.traps[i];
      tr.life -= safeDt;
      if (tr.armDelay > 0) { tr.armDelay -= safeDt; continue; }
      let triggered = false;
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - tr.x, e.y - tr.y) <= tr.triggerR + e.r) {
          triggered = true;
          break;
        }
      }
      if (!triggered && G.remotePlayers && !G.inHomestead && !G.inSect) {
        for (const rp of G.remotePlayers.values()) {
          if (Math.hypot(rp.x - tr.x, rp.y - tr.y) <= tr.triggerR + 22) {
            triggered = true;
            break;
          }
        }
      }
      if (!triggered && tr.explodeOnExpire && tr.life <= 0) {
        triggered = true;
      }
      if (triggered) {
        FX.push({ k: 'r', x: tr.x, y: tr.y, r: tr.aoeR, c: tr.color, life: 0.55, m: 0.55 });
        if (!tr.visualOnly) {
          FX.push({ k: 't', x: tr.x, y: tr.y - 26, txt: `💥 Bẫy Kích Hoạt!`, c: tr.color, life: 0.9, m: 0.9 });
          if ((tr.dmg || 0) > 0 && !G.inHomestead && !G.inSect) {
            tryDamageRemotePlayers(G, tr.x, tr.y, tr.aoeR, tr.dmg, {
              isSkill: true,
              skillId: 'trap_detonate',
              ccEffect: tr.slow ? { slow: tr.slow, root: Math.min(2.5, tr.slow * 0.7) } : null,
            });
          }
          for (const e of E) {
            if (!e.dead && Math.hypot(e.x - tr.x, e.y - tr.y) <= tr.aoeR + e.r) {
              if ((tr.dmg || 0) > 0) G.hurtEnemy(e, tr.dmg, false, false);
              if (tr.enemyDebuff) {
                applyEnemyDebuff(e, tr.enemyDebuff.key || 'trap_debuff', tr.enemyDebuff);
              }
              if (tr.slow) {
                e.slow = Math.max(e.slow || 0, tr.slow);
                e.rooted = Math.max(e.rooted || 0, Math.min(3.0, tr.slow * 0.7));
              }
              if (tr.stackTag && tr.stackApply > 0) {
                if (!e.skillStacks) e.skillStacks = {};
                e.skillStacks[tr.stackTag] = Math.min(8, (e.skillStacks[tr.stackTag] || 0) + tr.stackApply);
              }
            }
          }
        }
        G.traps.splice(i, 1);
        continue;
      }
      if (tr.life <= 0) G.traps.splice(i, 1);
    }
  }

  // 3. Autonomous Summons (Puppet, Spirit Beast, Buff Pagoda, Ghost Wraith)
  if (Array.isArray(G.summons)) {
    for (let i = G.summons.length - 1; i >= 0; i--) {
      const sm = G.summons[i];
      sm.life -= safeDt;
      if (sm.visualOnly) {
        if (sm.life <= 0) G.summons.splice(i, 1);
        continue;
      }
      sm.atkTimer -= safeDt;
      if (sm.auraBuff) {
        sm.auraTimer = (sm.auraTimer ?? 0.1) - safeDt;
        if (sm.auraTimer <= 0) {
          sm.auraTimer = sm.auraBuff.interval || 1.0;
          applySupportPackageToAllies(G, {
            originX: sm.x,
            originY: sm.y,
            radius: sm.auraR || 260,
            color: sm.color || '#ffd54f',
            ...sm.auraBuff,
          });
          FX.push({ k: 'r', x: sm.x, y: sm.y, r: sm.auraR || 260, c: sm.color || '#ffd54f', life: 0.45, m: 0.45 });
        }
      }
      if (sm.isPagoda) {
        // Stationary Buff Pagoda / Banner / Seal Totem: heals/buffs allies; only fires bolts if sm.atk > 0
        if (sm.atkTimer <= 0) {
          sm.atkTimer = 1.25;
          if (!sm.auraBuff && Math.hypot(P.x - sm.x, P.y - sm.y) <= 280) {
            const h = Math.max(6, Math.round(P.mhp * 0.05));
            P.hp = Math.min(P.mhp, P.hp + h);
            FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#ffd54f', life: 0.65, m: 0.65 });
          }
          if ((sm.atk || 0) > 0) {
            if (!G.inHomestead && !G.inSect) {
              tryDamageRemotePlayers(G, sm.x, sm.y, 340, sm.atk, { isSkill: true, skillId: 'summon_pagoda' });
            }
            let nearest = null;
            let bd = 340;
            for (const e of E) {
              if (!e.dead) {
                const d = Math.hypot(e.x - sm.x, e.y - sm.y);
                if (d < bd) { bd = d; nearest = e; }
              }
            }
            if (nearest) {
              sm.aimAngle = Math.atan2(nearest.y - sm.y, nearest.x - sm.x);
              FX.push({ k: 'chain_arc', x: sm.x, y: sm.y - 16, x2: nearest.x, y2: nearest.y, c: sm.color, c2: '#ffffff', life: 0.28, m: 0.28 });
              G.hurtEnemy(nearest, sm.atk, true, false);
              if (sm.slow > 0) nearest.slow = Math.max(nearest.slow || 0, sm.slow);
            }
          }
        }
      } else {
        // Mobile combat summon: chases nearest enemy or orbits player
        let target = null;
        let bd = 460;
        for (const e of E) {
          if (!e.dead) {
            const d = Math.hypot(e.x - sm.x, e.y - sm.y);
            if (d < bd) { bd = d; target = e; }
          }
        }
        if (target) {
          const dist = Math.hypot(target.x - sm.x, target.y - sm.y);
          if (dist > 44) {
            const spd = 215;
            sm.x += ((target.x - sm.x) / dist) * spd * safeDt;
            sm.y += ((target.y - sm.y) / dist) * spd * safeDt;
          } else if (sm.atkTimer <= 0) {
            sm.atkTimer = 0.85;
            FX.push({ k: 'r', x: target.x, y: target.y, r: 44, c: sm.color, life: 0.3, m: 0.3 });
            G.hurtEnemy(target, sm.atk, true, false);
          }
        } else {
          if (sm.atkTimer <= 0 && (sm.atk || 0) > 0 && !G.inHomestead && !G.inSect) {
            const pvpHits = tryDamageRemotePlayers(G, sm.x, sm.y, 280, sm.atk, { isSkill: true, skillId: 'summon_unit' });
            if (pvpHits > 0) sm.atkTimer = 0.9;
          }
          const dp = Math.hypot(P.x - sm.x, P.y - sm.y);
          if (dp > 90) {
            sm.x += ((P.x - sm.x) / dp) * 185 * safeDt;
            sm.y += ((P.y - sm.y) / dp) * 185 * safeDt;
          }
        }
      }
      if (sm.life <= 0) G.summons.splice(i, 1);
    }
  }
}

export function playerDash(G) {
  const { P } = G;
  if (!P || P.cdash > 0) return;
  const kcProf = getKhinhCongProfile(P.lv || 1);
  const kcMax = kcProf.max;
  const dashCost = kcProf.dashCost || KHINH_CONG_DASH_COST;
  if (P.khinhCongMax !== kcMax) P.khinhCongMax = kcMax;
  if (P.khinhCong == null || !Number.isFinite(P.khinhCong)) P.khinhCong = kcMax;
  if (P.khinhCong < dashCost) return;
  const st = getDetailedStats(P);
  P.khinhCong = Math.max(0, P.khinhCong - dashCost);
  P._lastDashAt = Date.now();
  P.cdash = +(0.48 * st.dashCdMult).toFixed(2);
  P.inv = 0.24;
  P.dt = 0.18;
  P.med = false;
  P.animState = 'dash';
  P.animDuration = 0.22;
  P.animTimer = 0.22;
  broadcastSkillVfx(G, {
    skillId: 'dash',
    kind: 'dash',
    elemColor: '#80deea',
    elemColor2: '#ffffff',
    originX: P.x,
    originY: P.y,
    angle: P.face || 0,
  });
  broadcastForcePosSync(G, 'dash');
  if (P.absorbing) {
    P.absorbing = null;
    G.say('Đã hủy hấp thụ Hồn Hoàn!', 2);
  }
  P.dv = { x: Math.cos(P.face) * 410, y: Math.sin(P.face) * 410 };
  audio.playDash();
  for (let i = 0; i < 6; i++) {
    G.FX.push({
      k: 'p',
      x: P.x + (Math.random() - 0.5) * 16,
      y: P.y + (Math.random() - 0.5) * 16,
      vx: -Math.cos(P.face) * 60 + (Math.random() - 0.5) * 40,
      vy: -Math.sin(P.face) * 60 + (Math.random() - 0.5) * 40,
      c: G.sp.c, r: 4, life: 0.35, m: 0.35,
    });
  }
}
