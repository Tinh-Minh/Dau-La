import { getRootBonePenalties } from './rootBoneSystem.js';
import { getEquippedSkill, isFactionExclusiveSkill, checkSkillWeaponRequirement, resolveSkillDef } from './skillLoadout.js';
import { FACTION_BY_ID } from '../config/factions.js';
import { getBasicAttackProfile } from '../config/basicAttackProfiles.js';
import { spawnFactionSkillAnimation } from '../render/skillAnimations.js';
import { TIER_COLORS, WORLD_W, WORLD_H, ringPowerMult, ringCdFactor } from '../config/constants.js';
import { isPointInWater, isPointInAnyWater } from '../config/worldData.js';
import { pointInRect } from '../core/collision.js';
import { guardMax, playerAtk, playerSkillAtk, getDetailedStats } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { isFlyingMounted, canLandHere } from './mounts.js';
import { damageEquippedDurability } from './forging.js';
import { tryDamageRemotePlayers, broadcastSkillVfx } from '../services/realtimeMultiplayer.js';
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

export function mitigate(dmg, atkLv, target) {
  const baseDmg = safeNum(dmg, 1);
  if (baseDmg <= 0) return 1;
  const aLv = Math.max(1, safeNum(atkLv, 1));
  const tLv = Math.max(1, safeNum(target?.lv ?? target?.level, 1));
  const mult = Math.max(0.12, Math.min(3.0, Math.pow(1.13, aLv - tLv)));
  const attrDef = target && target.attrs ? Math.floor(safeNum(target.attrs.con, 5) * 0.35) : 0;
  const rawDef = Math.max(0, safeNum(target?.ar, 0) + safeNum(target?.ae, 0) + safeNum(target?.def ?? target?.defense, 0) + attrDef);
  const armorBreakFactor = (target && safeNum(target.armorBreak, 0) > 0) ? 0.65 : 1.0;
  const def = rawDef * armorBreakFactor;
  const denom = Math.max(0.25, 1 + def * 0.14 + tLv * 0.02);
  return sanitizeDamage((baseDmg * mult) / denom, 1);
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

export function rollPlayerCrit(P, dmg) {
  const baseDmg = sanitizeDamage(dmg, 1);
  const st = P ? getDetailedStats(P) : { critChance: 5, critDmg: 150 };
  const critChance = safeNum(st?.critChance, 5);
  const critDmg = Math.max(100, safeNum(st?.critDmg, 150));
  const isCrit = Math.random() * 100 < critChance;
  return {
    dmg: isCrit ? sanitizeDamage(baseDmg * (critDmg / 100), 1) : baseDmg,
    isCrit,
  };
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

  // Mobile quick-tap: auto-target nearest enemy within range
  let best = null;
  let bd = range;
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

export function playerAttack(G, aimOverride = null) {
  const { P, sp, FX } = G;
  const E = getCombatEnemies(G);
  if (!P || P.ca > 0 || P.absorbing) return;
  if (!dismountForCombat(G)) return;

  const step = P.comboReset > 0 ? (P.comboStep + 1) % 3 : 0;
  P.comboStep = step;
  P.comboReset = 1.15;

  const prof = getBasicAttackProfile(sp.id);
  const isRanged = prof.mode.startsWith('ranged');
  const basicRange = sp.basicRange || (isRanged ? 340 : 130);

  P.ca = prof.cooldown + (prof.group === 'blade' && step === 2 ? 0.06 : 0);
  const aim = resolveAimTarget(G, basicRange, aimOverride);
  const a = aim.angle;
  const rawA = playerAtk(P) * (step === 2 ? 1.24 : 1.0);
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

  // Sync basic attack visual VFX to all nearby online players in real time!
  broadcastSkillVfx(G, {
    skillId: `basic_${sp.id}`,
    kind: prof.fxKind || (isRanged ? 'slash' : 'sword_slash'),
    weaponType: prof.group || 'sword',
    elemColor: prof.primary || sp.c || '#80deea',
    elemColor2: prof.secondary || '#ffffff',
    originX: P.x,
    originY: P.y,
    targetX: P.x + Math.cos(a) * Math.min(basicRange, 180),
    targetY: P.y + Math.sin(a) * Math.min(basicRange, 180),
    angle: a,
    range: basicRange,
    radius: 75,
    step,
  });

  // Real-time PK / Duel check against online players & Open-World Sect Main Gates (never in peaceful private maps)
  if (!G.inHomestead && !G.inSect) {
    const atkCx = P.x + Math.cos(a) * Math.min(basicRange * 0.5, 90);
    const atkCy = P.y + Math.sin(a) * Math.min(basicRange * 0.5, 90);
    const atkRad = Math.max(68, basicRange * 0.6);
    tryDamageRemotePlayers(G, atkCx, atkCy, atkRad, rawA, false);
    tryDamageSectGates(G, atkCx, atkCy, atkRad, rawA);
  }

  // Ranged basic attacks — distinct shape, color, trail & launch VFX per faction (NO shared orange fireball)
  if (isRanged) {
    if (prof.mode === 'ranged_slash') {
      audio.playAttack();
      FX.push({ k: 'sword_slash', x: P.x, y: P.y, a, step, range: 64, life: 0.22, m: 0.22, c: prof.primary, c2: prof.secondary });
    } else if (prof.mode === 'ranged_fan') {
      audio.playAttack();
      FX.push({ k: 'fan_sweep', x: P.x, y: P.y, a, step, range: 68, life: 0.26, m: 0.26, c: prof.primary, c2: prof.secondary });
    } else if (prof.mode === 'ranged_cast') {
      audio.playFireball();
      FX.push({ k: 'cast_sigil', x: handOx, y: handOy, a, r: step === 2 ? 22 : 16, life: 0.24, m: 0.24, c: prof.primary, c2: prof.secondary });
    } else {
      audio.playAttack();
    }

    const spd = prof.speed || 500;
    const life = Math.max(0.38, basicRange / spd);
    const angles = [];
    let dmgMult = 1.0;

    if (prof.mode === 'ranged_fan' && step === 2) {
      angles.push(a - 0.14, a, a + 0.14);
      dmgMult = 0.56;
    } else if (prof.dualOnFinisher && step === 2) {
      angles.push(a - 0.065, a + 0.065);
      dmgMult = 0.68;
    } else {
      angles.push(a + (step === 1 ? 0.025 : step === 2 ? -0.025 : 0));
    }

    for (const ang of angles) {
      const { dmg, isCrit } = rollPlayerCrit(P, Math.max(1, Math.round(rawA * dmgMult)));
      G.shoot(handOx, handOy, ang, spd, dmg, 'p', prof.primary, (prof.radius || 9) + (step === 2 ? 1.5 : 0), P.lv, 0, {
        shape: prof.shape,
        trail: prof.trail,
        c2: prof.secondary,
        step,
        explode: prof.explode ? (step === 2 ? prof.explode + 12 : prof.explode) : 0,
        life,
        isCrit,
      });
    }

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

  // Melee basic attacks — distinct weapon swings, thrusts, cleaves, palms & claws
  audio.playAttack();
  const reach = basicRange + (step === 2 ? 18 : 0);

  if (prof.mode === 'melee_vine') {
    FX.push({ k: 'vine_whip', x: P.x, y: P.y, a, step, range: reach, life: 0.24, m: 0.24, c: prof.primary });
    for (let k = 0; k < 5; k++) {
      const ang = a + (Math.random() - 0.5) * 0.9;
      const spd = 110 + Math.random() * 90;
      FX.push({ k: 'leaf', x: P.x + Math.cos(a) * 28, y: P.y + Math.sin(a) * 28, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, rot: Math.random() * 6, c: '#7be495', life: 0.42, m: 0.42 });
    }
  } else if (prof.mode === 'melee_hammer') {
    FX.push({ k: 'hammer_smash', x: P.x, y: P.y, a, step, enraged: P.buff > 0, life: 0.28, m: 0.28, c: P.buff > 0 ? '#ffab40' : prof.primary });
    if (step === 2) {
      const ix = P.x + Math.cos(a) * 56;
      const iy = P.y + Math.sin(a) * 56;
      G.shake = Math.max(G.shake || 0, prof.shake || 0.22);
      FX.push({ k: 'fissure', x: ix, y: iy, r: 62, c: prof.primary, life: 0.65, m: 0.65 });
      for (let k = 0; k < 7; k++) {
        const ang = Math.random() * Math.PI * 2;
        FX.push({ k: 'dust', x: ix, y: iy, vx: Math.cos(ang) * 70, vy: Math.sin(ang) * 70, r: 5, c: 'rgba(195,180,150,0.8)', life: 0.4, m: 0.4 });
      }
    }
  } else if (prof.mode === 'melee_cleave') {
    FX.push({ k: 'blade_cleave', x: P.x, y: P.y, a, step, range: Math.min(96, reach * 0.68), life: 0.26, m: 0.26, c: prof.primary, c2: prof.secondary });
    if (step === 2) G.shake = Math.max(G.shake || 0, prof.shake || 0.14);
  } else if (prof.mode === 'melee_thrust') {
    FX.push({ k: 'spear_thrust', x: P.x, y: P.y, a, step, range: Math.min(118, reach * 0.78), life: 0.24, m: 0.24, c: prof.primary, c2: prof.secondary });
    if (step === 2) G.shake = Math.max(G.shake || 0, prof.shake || 0.08);
  } else if (prof.mode === 'melee_palm') {
    FX.push({ k: 'palm_shockwave', x: P.x, y: P.y, a, step, range: Math.min(88, reach * 0.68), life: 0.24, m: 0.24, c: prof.primary, c2: prof.secondary });
    if (step === 2) G.shake = Math.max(G.shake || 0, prof.shake || 0.12);
  } else if (prof.mode === 'melee_claw') {
    FX.push({ k: 'claw_slash', x: P.x, y: P.y, a, step, range: Math.min(82, reach * 0.65), life: 0.22, m: 0.22, c: prof.primary, c2: prof.secondary });
  } else {
    FX.push({ k: 'sword_slash', x: P.x, y: P.y, a, step, range: 66, life: 0.22, m: 0.22, c: prof.primary, c2: prof.secondary });
  }

  for (const e of E) {
    if (e.dead) continue;
    const dist = Math.hypot(e.x - P.x, e.y - P.y);
    const g = Math.abs(((Math.atan2(e.y - P.y, e.x - P.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const arc = prof.arc || 1.2;
    if (dist < reach + e.r && g < arc) {
      const blockedSect = checkAnySectBarrierBlock(P, e, getAllOpenWorldSects(), G.user?.id || G._guestRtId);
      if (blockedSect) { emitBarrierBlockedFx(G, e.x, e.y, blockedSect.id); continue; }
      const { dmg, isCrit } = rollPlayerCrit(P, rawA);
      G.hurtEnemy(e, dmg, false, isCrit);
    }
  }
}

export function castSkill(G, i, aimOverride = null) {
  const { P, sp, FX } = G;
  const E = getCombatEnemies(G);
  if (!P || P.absorbing) return { ok: false, code: 'BUSY' };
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
  if (P.mp < (s.c || 0)) {
    G.say('Không đủ Nội Năng để thi triển chiêu này!', 1.8);
    return { ok: false, code: 'NO_MP' };
  }
  if (!dismountForCombat(G)) return { ok: false, code: 'DISMOUNT_BLOCKED' };

  const skillFaction = (s.factionId && FACTION_BY_ID[s.factionId]) || sp;
  const branch = ring ? ((s.branches || []).find((b) => b.id === ring.branchId) || {}) : {};
  const pMult = (ring ? ringPowerMult(ring) : 1.0) * (branch.dMult || 1);
  const cdFactor = ring ? ringCdFactor(ring) : 1.0;
  const skillRange = s.range || s.r || 260;

  P.mp -= (s.c || 0);
  P.cd[i] = (s.cd || 4) * cdFactor;
  P.med = false;

  const aim = resolveAimTarget(G, skillRange, aimOverride);
  const a = aim.angle;
  const A = Math.max(1, safeNum(playerSkillAtk(P), 20));
  const skillPower = Math.max(0.5, safeNum(s.d ?? s.dmgMult, 1.5));
  const sig = skillFaction && skillFaction.visualSignature;
  const c = (ring && TIER_COLORS[ring.tier]) || (sig && sig.primaryColor) || '#ffd54a';
  P.face = a;
  if (Math.abs(Math.cos(a)) > 0.05) P.facingX = Math.cos(a) < 0 ? -1 : 1;
  P.dir8 = ((Math.round((a + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;

  P.animState = 'cast';
  P.activeSkillIdx = i;
  P.animDuration = (s.role === 'ultimate' || i >= 5) ? 0.68 : 0.46;
  P.animTimer = P.animDuration;
  P.atkAnim = 0.30;
  P.atkAngle = a;

  const skillName = branch.name ? `${s.n} · ${branch.name}` : s.n;
  FX.push({ k: 't', x: P.x, y: P.y - 46, txt: skillName, c, life: 1.35, m: 1.35 });

  // Sync skill VFX broadcast to all nearby online players in real time!
  broadcastSkillVfx(G, {
    skillId: s.id || `skill_${i}`,
    kind: s.t || s.aimType || 'aoe',
    weaponType: s.weaponType || null,
    elemColor: c,
    elemColor2: (sig && sig.secondaryColor) || '#ffffff',
    originX: P.x,
    originY: P.y,
    targetX: aim.x ?? (P.x + Math.cos(a) * Math.min(skillRange, 240)),
    targetY: aim.y ?? (P.y + Math.sin(a) * Math.min(skillRange, 240)),
    angle: a,
    range: skillRange,
    radius: s.aoeRadius || s.r || 120,
    step: i,
    rarity: ring ? (ring.tier || 0) : 0,
  });

  // Root Bone Injury backlash (5% Max HP damage occasionally when casting skills)
  const rbPen = getRootBonePenalties(P);
  if (rbPen.active && Math.random() < rbPen.backlashChance) {
    const blDmg = Math.max(5, Math.round(P.mhp * rbPen.backlashHpPct));
    P.hp = Math.max(1, P.hp - blDmg);
    FX.push({ k: 't', x: P.x, y: P.y - 62, txt: `💔 Tẩu Hỏa Phản Phệ -${blDmg}`, c: '#ff1744', life: 1.4, m: 1.4 });
  }

  // Spawn signature multi-layer faction & skill-role animation
  spawnFactionSkillAnimation(G, skillFaction, s, aim, i);

  // Signature Divine World Manual VFX Burst on Canvas (15 new Cấp Thần manuals!)
  if (s.isWorldManual && (s.rarity === 'divine' || s.isDivineManual)) {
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

  // 0. DASH / BLINK STRIKE SKILLS (role === 'dash' or t === 'dash')
  if (s.t === 'dash') {
    audio.playDash ? audio.playDash() : audio.playSkill();
    const dashDist = Math.min(skillRange, 220);
    const startX = P.x;
    const startY = P.y;
    const maxW = G.dungeon ? (G.dungeon.w || 1200) : (G.inCelestialRealm ? 4200 : WORLD_W);
    const maxH = G.dungeon ? (G.dungeon.h || 900) : (G.inCelestialRealm ? 2800 : WORLD_H);
    const walls = (G.dungeon && G.dungeon.walls) || G.walls || [];
    const checkWater = !G.dungeon && !G.inCelestialRealm && !G.inHomestead && !G.inSect;
    let endX = startX;
    let endY = startY;
    const steps = 10;
    for (let stIdx = 1; stIdx <= steps; stIdx++) {
      const candX = Math.max(36, Math.min(maxW - 36, startX + Math.cos(a) * (dashDist * stIdx / steps)));
      const candY = Math.max(36, Math.min(maxH - 36, startY + Math.sin(a) * (dashDist * stIdx / steps)));
      if (checkWater && isPointInAnyWater(candX, candY, 14)) break;
      if (walls.some((w) => pointInRect(candX, candY, 14, w))) break;
      endX = candX;
      endY = candY;
    }
    const prevDashX = P.x, prevDashY = P.y;
    P.x = endX;
    P.y = endY;
    enforceOpenWorldSectBarrier(G, prevDashX, prevDashY);
    endX = P.x;
    endY = P.y;
    P.inv = Math.max(P.inv || 0, 0.35);
    if (!G.inHomestead && !G.inSect) {
      tryDamageRemotePlayers(G, (startX + endX) * 0.5, (startY + endY) * 0.5, Math.max(80, dashDist * 0.65), A * skillPower * pMult, true);
      tryDamageSectGates(G, (startX + endX) * 0.5, (startY + endY) * 0.5, Math.max(80, dashDist * 0.65), A * skillPower * pMult);
    }
    for (const e of E) {
      if (e.dead) continue;
      // Point-to-segment distance along dash trajectory
      const vx = endX - startX, vy = endY - startY;
      const len2 = vx * vx + vy * vy || 1;
      const tProj = Math.max(0, Math.min(1, ((e.x - startX) * vx + (e.y - startY) * vy) / len2));
      const px = startX + tProj * vx;
      const py = startY + tProj * vy;
      if (Math.hypot(e.x - px, e.y - py) < (s.width || 48) + e.r) {
        const blockedSect = checkAnySectBarrierBlock({ x: startX, y: startY }, e, getAllOpenWorldSects(), G.user?.id || G._guestRtId);
        if (blockedSect) { emitBarrierBlockedFx(G, e.x, e.y, blockedSect.id); continue; }
        const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult);
        G.hurtEnemy(e, dmg, false, isCrit);
        applyWorldManualEffect(e, dmg);
        if (s.s) e.slow = Math.max(e.slow || 0, s.s);
      }
    }
    return { ok: true, skill: s };
  }

  // 1. HEAL SKILLS
  if (s.t === 'heal') {
    audio.playHeal();
    const heal = Math.max(5, Math.round((safeNum(s.d, 25) + safeNum(P.lv, 1) * 7 + (P.attrs ? safeNum(P.attrs.spi, 5) * 3 : 0)) * safeNum(branch.hMult, 1) * Math.max(1, (ring ? safeNum(ringPowerMult(ring), 1) : 1) * 0.7)));
    P.hp = Math.min(P.mhp, P.hp + heal);
    FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${heal}`, c: '#69f0ae', life: 0.95, m: 0.95 });

    if (sp.id === 'hoaphuonghoang') {
      FX.push({ k: 'phoenix_cocoon', x: P.x, y: P.y, r: 78, life: 0.9, m: 0.9 });
    } else {
      FX.push({ k: 'life_pillar', x: P.x, y: P.y, r: 74, life: 0.95, m: 0.95 });
    }

    if (branch.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.2; }
    if (branch.healComp && G.companions) {
      for (const comp of G.companions) {
        if (comp.downTimer <= 0) comp.hp = Math.min(comp.mhp, comp.hp + heal);
      }
    }
    if (branch.burnNova) {
      FX.push({ k: 'r', x: P.x, y: P.y, r: 155, c: '#ff7043', life: 0.55, m: 0.55 });
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - P.x, e.y - P.y) < 155 + e.r) {
          G.hurtEnemy(e, A * 1.8, false);
        }
      }
    }
    return { ok: true, skill: s };
  }

  // 2. BUFF SKILLS
  if (s.t === 'buff') {
    audio.playSkill();
    P.buff = branch.buffDur || s.d;
    P.buffMult = branch.buffMult || 2.0;
    G.shake = Math.max(G.shake || 0, 0.25);
    FX.push({ k: 'rage_pillar', x: P.x, y: P.y, r: 95, life: 0.85, m: 0.85 });
    if (branch.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.2; }
    if (branch.selfHealPct) P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * branch.selfHealPct));
    return { ok: true, skill: s };
  }

  audio.playSkill();

  // Real-time PK / Duel offensive skill damage check (never fires on heal/buff skills or peaceful private maps!)
  if (!G.inHomestead && !G.inSect) {
    const skCx = P.x + Math.cos(a) * Math.min(skillRange * 0.5, 110);
    const skCy = P.y + Math.sin(a) * Math.min(skillRange * 0.5, 110);
    const skRad = Math.max(96, skillRange * 0.7);
    const skDmg = sanitizeDamage(A * skillPower * pMult, 1);
    tryDamageRemotePlayers(G, skCx, skCy, skRad, skDmg, true);
    tryDamageSectGates(G, skCx, skCy, skRad, skDmg);
  }

  // 3. AOE / TARGETED CIRCLE / CONE SKILLS
  if (s.t === 'aoe' || branch.asAoe) {
    const rad = (branch.r || s.aoeRadius || s.r || 150) * (branch.rMult || 1);
    const isCircle = s.aimType === 'circle' && !branch.asAoe;
    const isCone = s.aimType === 'cone';
    const cx = isCircle ? aim.x : P.x;
    const cy = isCircle ? aim.y : P.y;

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
        const blockedSect = checkAnySectBarrierBlock(P, e, getAllOpenWorldSects(), G.user?.id || G._guestRtId);
        if (blockedSect) { emitBarrierBlockedFx(G, e.x, e.y, blockedSect.id); continue; }
        const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult);
        const dealt = G.hurtEnemy(e, dmg, false, isCrit);
        totalDealt += dealt;
        applyWorldManualEffect(e, dealt);
        const slowDur = branch.slow || s.s || 0;
        if (slowDur) e.slow = Math.max(e.slow || 0, slowDur);
        if (sp.id === 'lamnganthao' && (i === 0 || i === 3)) {
          e.rooted = Math.max(e.rooted || 0, slowDur || 3.2);
        }
      }
    }
    if (branch.lifesteal && totalDealt > 0) {
      const h = Math.round(totalDealt * branch.lifesteal);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 24, txt: `+${h}`, c: '#69f0ae', life: 0.8, m: 0.8 });
    }
    if (branch.selfHealPct) {
      P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * branch.selfHealPct));
    }
  } else if (s.t === 'bolt') {
    const cnt = branch.multi || 1;
    const spd = 480;
    const life = Math.max(0.5, skillRange / spd);
    for (let k = 0; k < cnt; k++) {
      const off = cnt > 1 ? (k - 0.5) * 0.14 : 0;
      const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult);
      G.shoot(P.x + Math.cos(a) * 18, P.y + Math.sin(a) * 18, a + off, spd, dmg, 'p', '#ff5722', branch.bigBolt ? 16 : 13, P.lv, 0, {
        trail: 'phoenix',
        explode: branch.bigBolt ? 96 : 74,
        life,
        isCrit,
      });
    }
  } else if (s.t === 'fan') {
    FX.push({ k: 'phoenix_wings', x: P.x, y: P.y, a, life: 0.65, m: 0.65 });
    const cnt = branch.fanCount || 6;
    const spd = i === 3 ? 520 : 450;
    const life = Math.max(0.55, skillRange / spd);
    for (let k = 0; k < cnt; k++) {
      const spread = i === 3 ? 0.11 : (cnt > 5 ? 0.16 : 0.2);
      const { dmg, isCrit } = rollPlayerCrit(P, A * skillPower * pMult);
      G.shoot(P.x + Math.cos(a) * 14, P.y + Math.sin(a) * 14, a + (k - (cnt - 1) / 2) * spread, spd, dmg, 'p', '#ffab40', i === 3 ? 11 : 8, P.lv, branch.slow || 0, {
        trail: i === 3 ? 'phoenix' : 'feather',
        explode: i === 3 ? 54 : 36,
        life,
        isCrit,
      });
    }
  }
  return { ok: true, skill: s };
}

export function playerDash(G) {
  const { P } = G;
  if (!P || P.cdash > 0 || P.st < 24) return;
  const st = getDetailedStats(P);
  P.st -= 24;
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
