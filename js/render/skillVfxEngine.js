// MOBA Skill VFX Engine (14+ Distinct Visual Silhouettes — ZERO Plain Hollow Circles!)
// Every mechanic renders an unmistakable geometric silhouette tailored to the faction palette.

import { drawFastGlowPath, stampFastGlow, acquireFxObject } from './vfxPool.js';
import { getSyncedServerNow } from '../core/worldClock.js';
import { getBasicAttackProfile, getBasicAttackStyle } from '../config/basicAttackProfiles.js';
import {
  isLot1VfxRecipe,
  spawnLot1SkillVfx,
  drawLot1SkillFx,
  drawLot1PersistentEntity,
  preloadLot1VfxForClass,
} from './skillVfxLot1.js';
import {
  isLot2VfxRecipe,
  spawnLot2SkillVfx,
  drawLot2SkillFx,
  drawLot2PersistentEntity,
  preloadLot2VfxForClass,
} from './skillVfxLot2.js';
import {
  isLot3VfxRecipe,
  spawnLot3SkillVfx,
  drawLot3SkillFx,
  drawLot3PersistentEntity,
  preloadLot3VfxForClass,
} from './skillVfxLot3.js';
import {
  isLot4VfxRecipe,
  spawnLot4SkillVfx,
  drawLot4SkillFx,
  drawLot4PersistentEntity,
  preloadLot4VfxForClass,
} from './skillVfxLot4.js';
import {
  isNonClassVfxRecipe,
  spawnNonClassSkillVfx,
  drawNonClassSkillFx,
} from './skillVfxNonClass.js';

export const MOBA_MECHANIC_TYPES = [
  'cone_slash',
  'line_pierce',
  'beam_channel',
  'volley_fan',
  'moving_barrage',
  'boomerang',
  'hook_pull',
  'wall_barrier',
  'blink_backstab',
  'untargetable_slash',
  'stealth_empower',
  'aa_steroid',
  'chain_bounce',
  'tether_link',
  'shield_taunt_reflect',
  'summon_or_trap',
  'multi_wave_or_execute',
  'aoe_detonate_burst',
  'ground_zone',
];

let _castEventSeq = 0;

/**
 * Preload Lot 1–4 bespoke PNG VFX sprites for any faction classId (used by both Player & Companions).
 */
export function preloadSkillVfxForClass(classId) {
  if (!classId) return;
  try { preloadLot1VfxForClass(classId); } catch { /* ignore */ }
  try { preloadLot2VfxForClass(classId); } catch { /* ignore */ }
  try { preloadLot3VfxForClass(classId); } catch { /* ignore */ }
  try { preloadLot4VfxForClass(classId); } catch { /* ignore */ }
}

/**
 * Build ONE immutable `SkillCastEvent` in 100% World Coordinates.
 * Used identically by BOTH Local Caster, Companions AND Remote Viewer (`playSkillVfx`)!
 */
export function buildSkillCastEvent(G, params = {}) {
  const P = G?.P;
  const casterType = String(params.casterType || 'player').slice(0, 16);
  const casterUserId = String(params.casterUserId || params.casterId || params.fromId || G?.user?.id || G?._guestRtId || 'local');
  const ox = Math.round(Number(params.originX ?? P?.x) || 0);
  const oy = Math.round(Number(params.originY ?? P?.y) || 0);
  const rawRange = Math.max(20, Math.min(800, Math.round(Number(params.range) || 180)));
  const fallbackAngle = Number.isFinite(Number(params.aimAngle ?? params.angle))
    ? Number(params.aimAngle ?? params.angle)
    : (Number.isFinite(Number(P?.face)) ? Number(P.face) : 0);
  const tx = Number.isFinite(Number(params.targetX))
    ? Math.round(Number(params.targetX))
    : Math.round(ox + Math.cos(fallbackAngle) * Math.min(rawRange, 220));
  const ty = Number.isFinite(Number(params.targetY))
    ? Math.round(Number(params.targetY))
    : Math.round(oy + Math.sin(fallbackAngle) * Math.min(rawRange, 220));
  const dAim = Math.hypot(tx - ox, ty - oy);
  const computedAngle = Number.isFinite(Number(params.aimAngle ?? params.angle))
    ? Number(params.aimAngle ?? params.angle)
    : (dAim > 1 ? Math.atan2(ty - oy, tx - ox) : fallbackAngle);
  const safeAngle = Number.isFinite(computedAngle) ? +computedAngle.toFixed(4) : 0;

  _castEventSeq += 1;
  const castPrefix = casterType === 'companion' ? 'compcast' : 'cast';
  const castId = String(params.castId || `${castPrefix}_${casterUserId.slice(0, 10)}_${Date.now().toString(36)}_${_castEventSeq}`);
  const mechanicType = String(params.mechanicType || params.kind || 'cone_slash').slice(0, 32);

  return {
    castId,
    casterType,
    casterUserId,
    casterId: casterUserId,
    fromId: casterUserId,
    classId: String(params.classId || G?.sp?.id || 'lamnganthao').slice(0, 32),
    skillId: String(params.skillId || 'basic').slice(0, 48),
    vfxRecipeId: params.vfxRecipeId ? String(params.vfxRecipeId).slice(0, 48) : null,
    mechanicType,
    kind: mechanicType,
    element: String(params.element || G?.sp?.element || '').slice(0, 24),
    originX: ox,
    originY: oy,
    targetX: tx,
    targetY: ty,
    aimAngle: safeAngle,
    angle: safeAngle,
    range: rawRange,
    radius: Math.max(16, Math.min(420, Math.round(Number(params.radius) || 140))),
    width: Math.max(16, Math.min(280, Math.round(Number(params.width) || 58))),
    coneAngle: Math.max(25, Math.min(360, Math.round(Number(params.coneAngle ?? params.coneDeg) || 105))),
    coneDeg: Math.max(25, Math.min(360, Math.round(Number(params.coneAngle ?? params.coneDeg) || 105))),
    durationMs: Math.max(220, Math.min(20000, Math.round(Number(params.durationMs) || 520))),
    elemColor: String(params.elemColor || '#80deea').slice(0, 24),
    elemColor2: String(params.elemColor2 || '#ffffff').slice(0, 24),
    glyph: String(params.glyph || '道').slice(0, 4),
    fanCount: Math.max(1, Math.min(12, Math.round(Number(params.fanCount) || 5))),
    step: Number(params.step) || 0,
    isBasic: Boolean(params.isBasic),
    mode: params.mode ? String(params.mode).slice(0, 24) : null,
    shape: params.shape ? String(params.shape).slice(0, 24) : null,
    weaponType: params.weaponType ? String(params.weaponType).slice(0, 20) : null,
    waveCount: Math.max(0, Math.min(8, Math.round(Number(params.waveCount) || 0))),
    waveSpan: Math.max(0, Math.min(480, Math.round(Number(params.waveSpan) || 0))),
    waveRadius: Math.max(0, Math.min(220, Math.round(Number(params.waveRadius) || 0))),
    tauntRadius: Math.max(0, Math.min(360, Math.round(Number(params.tauntRadius) || 0))),
    inDungeon: params.inDungeon ?? (G?.dungeon ? G.dungeon.id : null),
    instanceId: params.instanceId ?? (G?.dungeon?.serverInstanceId || null),
    rarity: Number(params.rarity) || 0,
    serverNowMs: Number(params.serverNowMs) || getSyncedServerNow(),
    castAt: Date.now(),
  };
}

let _basicAttackSeq = 0;

/**
 * Build ONE immutable `BasicAttackEvent` in 100% World Coordinates with EXACT `trueRange`
 * and faction `attackStyle` (shared identically by Local Caster & Remote Viewer!).
 */
export function buildBasicAttackEvent(G, params = {}) {
  const P = G?.P;
  const classId = String(params.classId || G?.sp?.id || 'thatsatkiem').slice(0, 32);
  const prof = getBasicAttackProfile(classId);
  const attackStyle = String(params.attackStyle || getBasicAttackStyle(classId)).slice(0, 32);
  const casterUserId = String(params.casterUserId || params.casterId || params.fromId || G?.user?.id || G?._guestRtId || 'local');
  const ox = Math.round(Number(params.originX ?? P?.x) || 0);
  const oy = Math.round(Number(params.originY ?? P?.y) || 0);
  const isRanged = String(params.mode || prof.mode || '').startsWith('ranged');
  const trueRange = Math.max(80, Math.min(720, Math.round(Number(params.trueRange ?? params.range) || (isRanged ? 340 : 145))));
  const fallbackAngle = Number.isFinite(Number(params.aimAngle ?? params.angle))
    ? Number(params.aimAngle ?? params.angle)
    : (Number.isFinite(Number(P?.face)) ? Number(P.face) : 0);
  const safeAngle = Number.isFinite(fallbackAngle) ? +fallbackAngle.toFixed(4) : 0;
  const tx = Number.isFinite(Number(params.targetX))
    ? Math.round(Number(params.targetX))
    : Math.round(ox + Math.cos(safeAngle) * trueRange);
  const ty = Number.isFinite(Number(params.targetY))
    ? Math.round(Number(params.targetY))
    : Math.round(oy + Math.sin(safeAngle) * trueRange);

  _basicAttackSeq += 1;
  const attackId = String(params.attackId || `atk_${casterUserId.slice(0, 8)}_${Date.now().toString(36)}_${_basicAttackSeq}`);

  return {
    attackId,
    casterUserId,
    casterId: casterUserId,
    fromId: casterUserId,
    classId,
    attackStyle,
    damageType: String(params.damageType || (G?.sp?.primaryPowerType === 'magic' ? 'magic' : 'physical')).slice(0, 16),
    element: String(params.element || G?.sp?.element || '').slice(0, 24),
    originX: ox,
    originY: oy,
    targetX: tx,
    targetY: ty,
    aimAngle: safeAngle,
    angle: safeAngle,
    trueRange,
    arcAngle: +(Number(params.arcAngle ?? prof.arc ?? 1.2)).toFixed(3),
    width: Math.max(16, Math.min(180, Math.round(Number(params.width) || (isRanged ? 22 : 48)))),
    projectileSpeed: Math.max(0, Math.round(Number(params.projectileSpeed ?? (isRanged ? (prof.speed || 500) : 0)))),
    projectileAngles: Array.isArray(params.projectileAngles) ? params.projectileAngles.map((a) => +Number(a).toFixed(4)) : [safeAngle],
    hitX: Number.isFinite(Number(params.hitX)) ? Math.round(Number(params.hitX)) : null,
    hitY: Number.isFinite(Number(params.hitY)) ? Math.round(Number(params.hitY)) : null,
    isEmpowered: Boolean(params.isEmpowered),
    isCrit: Boolean(params.isCrit),
    elemColor: String(params.elemColor || prof.primary || '#80deea').slice(0, 24),
    elemColor2: String(params.elemColor2 || prof.secondary || '#ffffff').slice(0, 24),
    shape: String(params.shape || prof.shape || 'sword_wave').slice(0, 24),
    trail: String(params.trail || prof.trail || 'spark').slice(0, 24),
    mode: String(params.mode || prof.mode || 'ranged_slash').slice(0, 24),
    step: Number(params.step) || 0,
    inDungeon: params.inDungeon ?? (G?.dungeon ? G.dungeon.id : null),
    instanceId: params.instanceId ?? (G?.dungeon?.serverInstanceId || null),
    serverNowMs: Number(params.serverNowMs) || getSyncedServerNow(),
  };
}

function drawGlowPath(ctx, color, coreColor, wOuter, wInner, pathFn) {
  drawFastGlowPath(ctx, color, coreColor, wOuter, wInner, pathFn);
}

/**
 * Draw any `k === 'moba_vfx'` entry inside `drawFX` (`js/render/vfx.js`).
 */
export function drawMobaSkillFx(ctx, f, prog, a) {
  if (f && f.vfxRecipeId && isLot1VfxRecipe(f.vfxRecipeId)) {
    return drawLot1SkillFx(ctx, f, prog, a);
  }
  if (f && f.vfxRecipeId && isLot2VfxRecipe(f.vfxRecipeId)) {
    return drawLot2SkillFx(ctx, f, prog, a);
  }
  if (f && f.vfxRecipeId && isLot3VfxRecipe(f.vfxRecipeId)) {
    return drawLot3SkillFx(ctx, f, prog, a);
  }
  if (f && f.vfxRecipeId && isLot4VfxRecipe(f.vfxRecipeId)) {
    return drawLot4SkillFx(ctx, f, prog, a);
  }
  if (f && f.vfxRecipeId && isNonClassVfxRecipe(f.vfxRecipeId)) {
    return drawNonClassSkillFx(ctx, f, prog, a);
  }
  const c1 = f.c || '#ffd54f';
  const c2 = f.c2 || '#ffffff';
  const kind = f.mobaKind || 'cone_slash';

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, a));

  if (kind === 'cone_slash') {
    const rad = (f.r || 180) * (0.76 + prog * 0.28);
    const halfAng = ((f.coneDeg || 110) * Math.PI / 180) * 0.5;
    const sweep = f.angle || 0;
    ctx.translate(f.x, f.y);
    ctx.rotate(sweep);

    // LAYER 1: Rich 3-stop radial gradient fan fill (clearly visible 0.34 -> 0.58 alpha, NEVER faint wireframe!)
    const grad = ctx.createRadialGradient(0, 0, rad * 0.08, 0, 0, rad);
    grad.addColorStop(0, `${c2}55`);
    grad.addColorStop(0.42, `${c1}7a`);
    grad.addColorStop(0.84, `${c1}cc`);
    grad.addColorStop(1, `${c2}ee`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rad, -halfAng, halfAng);
    ctx.closePath();
    ctx.fill();

    // Inner mid-wave shock arc expanding forward across the fan
    const waveR = rad * Math.min(0.98, 0.25 + prog * 0.85);
    ctx.strokeStyle = c2;
    ctx.globalAlpha = a * 0.72;
    ctx.lineWidth = 3.2 * a;
    ctx.beginPath();
    ctx.arc(0, 0, waveR, -halfAng * 0.94, halfAng * 0.94);
    ctx.stroke();

    // LAYER 2: Crisp glowing cone border + sweeping razor outer crescent (ZERO shadowBlur!)
    ctx.globalAlpha = a;
    ctx.strokeStyle = c1;
    ctx.lineWidth = 3.0 * a;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rad, -halfAng, halfAng);
    ctx.closePath();
    ctx.stroke();

    const leadA = -halfAng + halfAng * 2 * Math.min(1, prog * 1.45);
    const trailA = Math.max(-halfAng, leadA - halfAng * 1.55);
    drawGlowPath(ctx, c1, c2, 11 * a, 4.2 * a, () => {
      ctx.arc(0, 0, rad * 0.97, trailA, leadA);
    });

    // LAYER 3: Dynamic mist/energy droplets & air-rip streaks bursting inside the cone!
    ctx.strokeStyle = c2;
    ctx.lineWidth = 2.2 * a;
    for (let k = -2; k <= 2; k++) {
      const sa = (k / 2.4) * halfAng;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa) * rad * 0.28, Math.sin(sa) * rad * 0.28);
      ctx.lineTo(Math.cos(sa) * rad * (0.86 + prog * 0.12), Math.sin(sa) * rad * (0.86 + prog * 0.12));
      ctx.stroke();
    }
    for (let p = 0; p < 10; p++) {
      const pf = ((p * 0.37 + prog * 0.75) % 1);
      const pa = -halfAng * 0.88 + ((p * 19 + 7) % 100) / 100 * (halfAng * 1.76);
      const pr = rad * (0.24 + pf * 0.72);
      const px = Math.cos(pa) * pr;
      const py = Math.sin(pa) * pr;
      ctx.fillStyle = p % 2 === 0 ? c2 : c1;
      ctx.globalAlpha = a * (0.55 + (1 - pf) * 0.35);
      ctx.beginPath();
      ctx.arc(px, py, 3.2 + (p % 3) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'line_pierce' || kind === 'beam_channel') {
    const x1 = f.x, y1 = f.y;
    const x2 = f.x2 ?? (x1 + Math.cos(f.angle || 0) * (f.range || 380));
    const y2 = f.y2 ?? (y1 + Math.sin(f.angle || 0) * (f.range || 380));
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);
    const halfW = Math.max(14, (f.w || 58) * 0.5) * (kind === 'beam_channel' ? (0.88 + Math.sin(prog * 22) * 0.14) : (1.15 - prog * 0.32));

    ctx.translate(x1, y1);
    ctx.rotate(ang);
    // Outer soft additive bloom corridor (replaces shadowBlur!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.32;
    ctx.fillStyle = c1;
    ctx.fillRect(8, -halfW * 1.45, Math.max(20, len - 8), halfW * 2.9);
    ctx.restore();

    const lg = ctx.createLinearGradient(0, -halfW, 0, halfW);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.20, `${c1}dd`);
    lg.addColorStop(0.5, c2);
    lg.addColorStop(0.80, `${c1}dd`);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(10, -halfW, Math.max(20, len - 10), halfW * 2);

    // Side airflow chevrons rushing forward
    ctx.strokeStyle = c2;
    ctx.lineWidth = 2.6 * a;
    const chevCount = Math.max(3, Math.floor(len / 85));
    for (let k = 0; k < chevCount; k++) {
      const cx = ((k / chevCount + prog * 1.4) % 1) * len;
      ctx.beginPath();
      ctx.moveTo(cx - 16, -halfW * 0.85);
      ctx.lineTo(cx + 12, 0);
      ctx.lineTo(cx - 16, halfW * 0.85);
      ctx.stroke();
    }
    // Piercing spearhead tip
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.moveTo(len + 18, 0);
    ctx.lineTo(len - 18, -halfW * 0.9);
    ctx.lineTo(len - 8, 0);
    ctx.lineTo(len - 18, halfW * 0.9);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'volley_fan' || kind === 'moving_barrage') {
    const cnt = f.fanCount || 5;
    const spread = ((f.coneDeg || 55) * Math.PI / 180);
    const len = (f.range || 360) * (0.35 + prog * 0.65);
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle || 0);
    for (let k = 0; k < cnt; k++) {
      const off = cnt > 1 ? ((k / (cnt - 1)) - 0.5) * spread : 0;
      const sx = Math.cos(off) * 18, sy = Math.sin(off) * 18;
      const ex = Math.cos(off) * len, ey = Math.sin(off) * len;
      drawGlowPath(ctx, c1, c2, 5.5 * a, 2.2 * a, () => {
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
      });
    }
  } else if (kind === 'hook_pull') {
    const x1 = f.x, y1 = f.y, x2 = f.x2 ?? f.x, y2 = f.y2 ?? f.y;
    const dx = x2 - x1, dy = y2 - y1;
    const ang = Math.atan2(dy, dx);
    // Dashed glowing chain links + claw head at tip
    ctx.save();
    ctx.strokeStyle = c1;
    ctx.lineWidth = 6 * a;
    ctx.setLineDash([12, 7]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = c2;
    ctx.lineWidth = 2.4 * a;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // Hook claw head
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.moveTo(14, 0); ctx.lineTo(-8, -13); ctx.lineTo(-2, 0); ctx.lineTo(-8, 13);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (kind === 'blink_backstab') {
    const x1 = f.x, y1 = f.y, x2 = f.x2 ?? f.x, y2 = f.y2 ?? f.y;
    // 3 afterimage silhouettes + sharp dark-bright dash streak + X-cut at destination
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      ctx.fillStyle = c1;
      ctx.globalAlpha = a * (0.18 + t * 0.42);
      ctx.beginPath();
      ctx.ellipse(px, py - 8, 13, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = a;
    drawGlowPath(ctx, c1, c2, 8 * a, 3 * a, () => {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    });
    // Backstab X-slash at arrival point
    drawGlowPath(ctx, c1, c2, 7 * a, 2.8 * a, () => {
      ctx.moveTo(x2 - 28, y2 - 28); ctx.lineTo(x2 + 28, y2 + 28);
      ctx.moveTo(x2 + 28, y2 - 28); ctx.lineTo(x2 - 28, y2 + 28);
    });
  } else if (kind === 'untargetable_slash') {
    // Dramatic 5-point pentagram / zigzag lightning slashes across combat zone!
    const rad = f.r || 220;
    ctx.translate(f.x, f.y);
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const ang = (k * 4 * Math.PI) / 5 + (f.angle || 0);
      pts.push([Math.cos(ang) * rad * 0.86, Math.sin(ang) * rad * 0.86]);
    }
    const visCuts = Math.max(1, Math.min(5, Math.ceil(prog * 6)));
    for (let k = 0; k < visCuts; k++) {
      const [ax, ay] = pts[k];
      const [bx, by] = pts[k + 1];
      drawGlowPath(ctx, c1, c2, 10 * a, 3.6 * a, () => {
        ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
      });
    }
  } else if (kind === 'stealth_empower') {
    // Swirling shadow mist wisps (NO hollow circle!)
    ctx.translate(f.x, f.y);
    for (let k = 0; k < 6; k++) {
      const ang = k * (Math.PI / 3) + prog * 3.5;
      const dist = 12 + prog * 46;
      ctx.fillStyle = k % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = a * 0.55;
      ctx.beginPath();
      ctx.ellipse(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.7, 16, 7, ang, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'aa_steroid') {
    // Rising elemental flame/star pillar streaks hugging the caster (NO flat ground circle!)
    ctx.translate(f.x, f.y);
    for (let k = -2; k <= 2; k++) {
      const ox = k * 11;
      const h = 48 + (2 - Math.abs(k)) * 16 + prog * 28;
      drawGlowPath(ctx, c1, c2, 5 * a, 2 * a, () => {
        ctx.moveTo(ox, 16);
        ctx.lineTo(ox + Math.sin(prog * 9 + k) * 6, 16 - h);
      });
    }
  } else if (kind === 'chain_bounce') {
    const pts = Array.isArray(f.points) && f.points.length >= 2
      ? f.points
      : [{ x: f.x, y: f.y }, { x: f.x2 ?? f.x + 120, y: f.y2 ?? f.y }];
    for (let p = 0; p < pts.length - 1; p++) {
      const p0 = pts[p], p1 = pts[p + 1];
      drawGlowPath(ctx, c1, c2, 6 * a, 2.4 * a, () => {
        ctx.moveTo(p0.x, p0.y);
        for (let s = 1; s < 6; s++) {
          const t = s / 6;
          const jx = Math.sin(t * 19 + prog * 30 + p * 3) * 14;
          const jy = Math.cos(t * 23 + prog * 28 + p * 5) * 14;
          ctx.lineTo(p0.x + (p1.x - p0.x) * t + jx, p0.y + (p1.y - p0.y) * t + jy);
        }
        ctx.lineTo(p1.x, p1.y);
      });
    }
  } else if (kind === 'shield_taunt_reflect') {
    // Octagonal Vajra Bell / Sacred Aegis Polygon hugging caster + radial taunt shock spikes!
    ctx.translate(f.x, f.y - 6);
    const rad = 34 + prog * 14;
    drawGlowPath(ctx, c1, c2, 6 * a, 2.5 * a, () => {
      for (let k = 0; k <= 8; k++) {
        const ang = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad * 0.86;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    });
    if (f.tauntR > 0) {
      const tr = f.tauntR * (0.28 + prog * 0.72);
      ctx.strokeStyle = c1;
      ctx.lineWidth = 3.2 * a;
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * tr * 0.7, Math.sin(ang) * tr * 0.7);
        ctx.lineTo(Math.cos(ang) * tr, Math.sin(ang) * tr);
        ctx.stroke();
      }
    }
  } else if (kind === 'multi_wave_or_execute') {
    // Towering vertical sky-cleaving execution blade / golden Buddha palm / meteor pillar!
    const tx = f.x2 ?? f.x;
    const ty = f.y2 ?? f.y;
    const dropY = ty - (1 - Math.min(1, prog * 1.9)) * 220;
    const bladeW = Math.max(24, (f.w || 68) * 0.55);
    // Vertical sky beam
    const vg = ctx.createLinearGradient(tx - bladeW, ty, tx + bladeW, ty);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.28, `${c1}cc`);
    vg.addColorStop(0.5, c2);
    vg.addColorStop(0.72, `${c1}cc`);
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(tx - bladeW, dropY - 220, bladeW * 2, 230);
    stampFastGlow(ctx, tx, ty, bladeW * 1.6, c1, 0.55 * a);
    // Ground impact cracks (starburst polygon, NOT hollow circle!)
    if (prog > 0.32) {
      const cr = (f.r || 130) * Math.min(1, (prog - 0.32) * 1.8);
      drawGlowPath(ctx, c1, c2, 5.5 * a, 2.2 * a, () => {
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + 0.25;
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx + Math.cos(ang) * cr * 0.55, ty + Math.sin(ang) * cr * 0.42);
          ctx.lineTo(tx + Math.cos(ang + 0.12) * cr, ty + Math.sin(ang + 0.12) * cr * 0.72);
        }
      });
    }
    if (f.glyph) {
      ctx.font = `900 ${Math.round(38 + prog * 16)}px serif`;
      ctx.fillStyle = c2;
      ctx.textAlign = 'center';
      ctx.fillText(f.glyph, tx, dropY - 24);
    }
  } else if (kind === 'aoe_detonate_burst') {
    // Vivid circular expanding shockwave detonation (e.g., Dị Độc Bạo Phá) — NEVER a -90° vertical laser!
    const cx = f.x;
    const cy = f.y;
    const maxR = Math.max(60, f.r || 220);
    const curR = maxR * (0.28 + Math.min(1, prog * 1.15) * 0.72);
    ctx.translate(cx, cy);

    // Layer 1: Rich radial detonation aura fill
    const rg = ctx.createRadialGradient(0, 0, curR * 0.12, 0, 0, curR);
    rg.addColorStop(0, `${c2}99`);
    rg.addColorStop(0.55, `${c1}77`);
    rg.addColorStop(0.88, `${c1}cc`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, curR, 0, Math.PI * 2);
    ctx.fill();

    // Layer 2: Crisp glowing expanding shockwave ring + inner counter-rotating rune ring
    drawGlowPath(ctx, c1, c2, 9 * a, 3.4 * a, () => {
      ctx.arc(0, 0, curR * 0.94, 0, Math.PI * 2);
    });
    ctx.strokeStyle = c2;
    ctx.lineWidth = 2.4 * a;
    ctx.beginPath();
    ctx.arc(0, 0, curR * 0.58, 0, Math.PI * 2);
    ctx.stroke();

    // Layer 3: 8 radiant detonation bursts + swirling orbs inside the blast circle
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + prog * 1.4;
      const sx = Math.cos(ang) * curR * 0.32;
      const sy = Math.sin(ang) * curR * 0.32;
      const ex = Math.cos(ang) * curR * 0.96;
      const ey = Math.sin(ang) * curR * 0.96;
      ctx.strokeStyle = k % 2 === 0 ? c2 : c1;
      ctx.lineWidth = 2.6 * a;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.fillStyle = k % 2 === 0 ? c2 : c1;
      ctx.beginPath();
      ctx.arc(Math.cos(ang + 0.2) * curR * 0.72, Math.sin(ang + 0.2) * curR * 0.72, 4.2 * a, 0, Math.PI * 2);
      ctx.fill();
    }

    if (f.glyph) {
      ctx.font = `900 ${Math.round(30 + prog * 14)}px serif`;
      ctx.fillStyle = c2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.glyph, 0, 0);
    }
  } else if (kind === 'true_melee_basic') {
    // True-Range Melee Basic Attack: renders EXACT `trueRange` radius & `arcAngle` with bright core + elemental fill + outer range edge!
    const rad = Math.max(70, f.r || 150);
    const halfArc = Math.max(0.28, (f.arcAngle || 1.2) * 0.5);
    const dir = f.step === 1 ? -1 : 1;
    const style = f.attackStyle || 'melee_sword_arc';
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle || 0);

    if (style === 'melee_spear_thrust') {
      const reach = rad * Math.min(1, 0.32 + prog * 0.92);
      const halfW = Math.max(12, (f.w || 34) * 0.42);
      // Translucent lance sweep showing full thrust corridor
      const lg = ctx.createLinearGradient(0, -halfW, 0, halfW);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.5, `${c1}bb`);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(14, -halfW, Math.max(16, reach - 14), halfW * 2);
      drawGlowPath(ctx, c1, c2, 9 * a, 3.6 * a, () => {
        ctx.moveTo(14, 0);
        ctx.lineTo(reach, 0);
      });
      // Razor spear tip at exact trueRange reach
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.moveTo(reach + 16, 0);
      ctx.lineTo(reach - 14, -11);
      ctx.lineTo(reach - 6, 0);
      ctx.lineTo(reach - 14, 11);
      ctx.closePath();
      ctx.fill();
    } else if (style === 'melee_claw_cross') {
      const rNow = rad * (0.76 + prog * 0.26);
      // True-range arc boundary rim so viewer sees exact melee reach!
      const grad = ctx.createRadialGradient(0, 0, rNow * 0.25, 0, 0, rNow);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.7, `${c1}55`);
      grad.addColorStop(1, `${c2}aa`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rNow, -halfArc, halfArc);
      ctx.closePath();
      ctx.fill();
      // Twin X-claw slashes extending to full rNow
      for (let k = -1; k <= 1; k++) {
        drawGlowPath(ctx, k === 0 ? c2 : c1, '#ffffff', (k === 0 ? 7.5 : 5.0) * a, 2.4 * a, () => {
          ctx.arc(0, k * 9 * dir, rNow * 0.96 - Math.abs(k) * 8, -halfArc * 0.92 * dir, halfArc * 0.92 * dir, dir < 0);
        });
      }
    } else if (style === 'melee_palm_wave') {
      const rNow = rad * Math.min(1, 0.35 + prog * 0.72);
      const grad = ctx.createRadialGradient(0, 0, rNow * 0.2, 0, 0, rNow);
      grad.addColorStop(0, `${c2}22`);
      grad.addColorStop(0.65, `${c1}88`);
      grad.addColorStop(1, `${c2}dd`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rNow, -halfArc, halfArc);
      ctx.closePath();
      ctx.fill();
      drawGlowPath(ctx, c1, c2, 11 * a, 4.2 * a, () => {
        ctx.arc(0, 0, rNow * 0.96, -halfArc, halfArc);
      });
    } else {
      // `melee_sword_arc` & `melee_heavy_cleave`: vivid full-radius crescent arc + bright white blade edge!
      const isHeavy = style === 'melee_heavy_cleave';
      const rNow = rad * (0.78 + prog * 0.24);
      const grad = ctx.createRadialGradient(0, 0, rNow * 0.35, 0, 0, rNow);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.62, `${c1}66`);
      grad.addColorStop(0.90, `${c1}cc`);
      grad.addColorStop(1, `${c2}ee`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rNow, -halfArc, halfArc);
      ctx.closePath();
      ctx.fill();

      // Crisp outer reach border + glowing razor arc sweeping across full trueRange
      ctx.strokeStyle = `${c1}aa`;
      ctx.lineWidth = 2.0 * a;
      ctx.beginPath();
      ctx.arc(0, 0, rNow, -halfArc, halfArc);
      ctx.stroke();

      drawGlowPath(ctx, c1, c2, (isHeavy ? 15 : 11) * a, (isHeavy ? 5.2 : 3.8) * a, () => {
        ctx.arc(0, 0, rNow * 0.96, -halfArc * dir, halfArc * dir, dir < 0);
      });
    }
  } else if (kind === 'ranged_basic_trail') {
    // Crisp glowing trajectory streak for ranged basic attacks showing exact firing vector & true range!
    const x1 = f.x, y1 = f.y;
    const x2 = f.x2 ?? (x1 + Math.cos(f.angle || 0) * (f.range || 300));
    const y2 = f.y2 ?? (y1 + Math.sin(f.angle || 0) * (f.range || 300));
    const curEndT = Math.min(1, 0.25 + prog * 1.15);
    const tailT = Math.max(0, curEndT - 0.52);
    const sx = x1 + (x2 - x1) * tailT;
    const sy = y1 + (y2 - y1) * tailT;
    const ex = x1 + (x2 - x1) * curEndT;
    const ey = y1 + (y2 - y1) * curEndT;
    drawGlowPath(ctx, c1, c2, 5.2 * a, 2.0 * a, () => {
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
    });
  } else {
    // Styled formation burst (glyph + radial spokes — never plain circle!)
    ctx.translate(f.x, f.y);
    const rad = (f.r || 120) * (0.4 + prog * 0.65);
    drawGlowPath(ctx, c1, c2, 4.5 * a, 2 * a, () => {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + prog * 1.2;
        ctx.moveTo(Math.cos(ang) * rad * 0.3, Math.sin(ang) * rad * 0.3);
        ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
    });
  }

  ctx.restore();
}

/**
 * Draw all live persistent MOBA world entities each frame inside `renderer.js`:
 * - `G.wallsActive` (Energy Walls blocking movement & bullets)
 * - `G.boomerangs` (Spinning outbound/return weapons with ribbons)
 * - `G.hooks` (Live extending/retracting hook chains)
 * - `G.tethers` (Undulating energy cords linking caster <-> ally/enemy)
 * - `G.laserLinks` (Dual-Star cutting laser beams)
 * - `G.activeBeams` (Channeled sweeping lasers & poison tidal waves)
 * - `G.groundZones` (Stylized themed domain — MAX 1 per faction!)
 * - `G.traps` (Armed traps with crisp rune diamond)
 * - `G.summons` (Autonomous Puppets / Spirit Wolves / Buff Pagodas)
 * - Player active octagonal Shield / Orbiting blades / Stealth shimmer
 */
export function drawActiveMobaEntities(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  const { P } = G;
  if (P && (P.factionId || G?.sp?.id)) {
    const cid = P.factionId || G.sp.id;
    preloadLot1VfxForClass(cid);
    preloadLot2VfxForClass(cid);
    preloadLot3VfxForClass(cid);
    preloadLot4VfxForClass(cid);
  }

  // 1. Stylized Ground Domains (max 1 per faction — rich layered runes/petals, never plain circle)
  if (Array.isArray(G.groundZones)) {
    for (const z of G.groundZones) {
      if (z.x + z.r < vLeft || z.x - z.r > vRight || z.y + z.r < vTop || z.y - z.r > vBottom) continue;
      if (z.vfxRecipeId && drawLot1PersistentEntity(ctx, z, 'zone', now)) continue;
      if (z.vfxRecipeId && drawLot2PersistentEntity(ctx, z, 'zone', now)) continue;
      if (z.vfxRecipeId && drawLot3PersistentEntity(ctx, z, 'zone', now)) continue;
      if (z.vfxRecipeId && drawLot4PersistentEntity(ctx, z, 'zone', now)) continue;
      const fade = Math.min(1, z.life / Math.min(1, z.maxLife || 1));
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.globalAlpha = 0.34 * fade;
      const rg = ctx.createRadialGradient(0, 0, z.r * 0.1, 0, 0, z.r);
      rg.addColorStop(0, z.color2 || '#ffffff');
      rg.addColorStop(0.65, z.color || '#69f0ae');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, z.r, 0, Math.PI * 2); ctx.fill();

      // Rotating 8-point sacred polygon + central glyph
      ctx.globalAlpha = 0.78 * fade;
      ctx.rotate(now * 0.7);
      ctx.strokeStyle = z.color || '#69f0ae';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = Math.cos(a) * z.r * 0.92;
        const py = Math.sin(a) * z.r * 0.92;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * z.r * 0.48, Math.sin(a) * z.r * 0.48);
        ctx.lineTo(Math.cos(a) * z.r * 0.92, Math.sin(a) * z.r * 0.92);
        ctx.stroke();
      }
      ctx.rotate(-now * 0.7);
      ctx.fillStyle = z.color2 || '#fff';
      ctx.font = '900 32px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(z.glyph || '陣', 0, 0);
      ctx.restore();
    }
  }

  // 2. Energy Wall Barriers (perpendicular solid shields blocking enemies & bullets!)
  if (Array.isArray(G.wallsActive)) {
    for (const w of G.wallsActive) {
      if (w.vfxRecipeId && drawLot1PersistentEntity(ctx, w, 'wall', now)) continue;
      if (w.vfxRecipeId && drawLot3PersistentEntity(ctx, w, 'wall', now)) continue;
      const halfL = (w.length || 220) * 0.5;
      const thick = w.thickness || 24;
      const fade = Math.min(1, w.life / 0.5);
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle || 0); // Wall runs along local X axis (-halfL..+halfL)
      ctx.globalAlpha = 0.9 * fade;
      const grad = ctx.createLinearGradient(0, -thick, 0, thick);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.25, `${w.color || '#ffd54f'}bb`);
      grad.addColorStop(0.5, w.color2 || '#ffffff');
      grad.addColorStop(0.75, `${w.color || '#ffd54f'}bb`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-halfL, -thick * 0.55, halfL * 2, thick * 1.1);
      ctx.strokeStyle = w.color2 || '#fff';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-halfL, -thick * 0.42, halfL * 2, thick * 0.84);
      // Glowing end pillars
      for (const px of [-halfL, halfL]) {
        ctx.fillStyle = w.color || '#ffd54f';
        ctx.beginPath(); ctx.arc(px, 0, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(px, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      // Center glyph seal
      ctx.fillStyle = '#221406';
      ctx.font = '900 16px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(w.glyph || '壁', 0, 0);
      ctx.restore();
    }
  }

  // 3. Dual-Star Cutting Laser Links (`Song Tinh Liên Tuyến`)
  if (Array.isArray(G.laserLinks)) {
    for (const ll of G.laserLinks) {
      const fade = Math.min(1, ll.life / 0.4);
      ctx.save();
      ctx.globalAlpha = fade;
      drawGlowPath(ctx, ll.color || '#7986cb', ll.color2 || '#fff59d', 12 + Math.sin(now * 24) * 3, 4.5, () => {
        ctx.moveTo(ll.x1, ll.y1); ctx.lineTo(ll.x2, ll.y2);
      });
      for (const [sx, sy] of [[ll.x1, ll.y1], [ll.x2, ll.y2]]) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(now * 4);
        stampFastGlow(ctx, 0, 0, 22, ll.color || '#7986cb', 0.6);
        ctx.fillStyle = ll.color2 || '#fff59d';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const rr = k % 2 === 0 ? 15 : 6;
          if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // 4. Armed Ground Traps (Diamond rune cage, NOT plain hollow circle!)
  if (Array.isArray(G.traps)) {
    for (const tr of G.traps) {
      if (tr.x < vLeft - 140 || tr.x > vRight + 140 || tr.y < vTop - 140 || tr.y > vBottom + 140) continue;
      if (tr.vfxRecipeId && drawLot1PersistentEntity(ctx, tr, 'trap', now)) continue;
      if (tr.vfxRecipeId && drawLot2PersistentEntity(ctx, tr, 'trap', now)) continue;
      if (tr.vfxRecipeId && drawLot3PersistentEntity(ctx, tr, 'trap', now)) continue;
      if (tr.vfxRecipeId && drawLot4PersistentEntity(ctx, tr, 'trap', now)) continue;
      const pulse = 0.88 + Math.sin(now * 7) * 0.12;
      const rad = Math.min(48, (tr.triggerR || 75) * 0.58) * pulse;
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.strokeStyle = tr.color || '#ffb74d';
      ctx.fillStyle = `${tr.color || '#ffb74d'}22`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -rad); ctx.lineTo(rad, 0); ctx.lineTo(0, rad); ctx.lineTo(-rad, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tr.color2 || '#ffe082';
      ctx.font = '800 16px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr.glyph || '阱', 0, 0);
      ctx.restore();
    }
  }

  // 5. Spinning Boomerangs
  if (Array.isArray(G.boomerangs)) {
    for (const bm of G.boomerangs) {
      if (bm.skipVisual) continue;
      if (bm.vfxRecipeId && drawLot2PersistentEntity(ctx, bm, 'boomerang', now)) continue;
      if (bm.vfxRecipeId && drawLot4PersistentEntity(ctx, bm, 'boomerang', now)) continue;
      ctx.save();
      // Motion ribbon tail
      if (Array.isArray(bm.trail) && bm.trail.length >= 2) {
        drawGlowPath(ctx, bm.color || '#80deea', bm.color2 || '#fff', 8, 3, () => {
          ctx.moveTo(bm.trail[0].x, bm.trail[0].y);
          for (let k = 1; k < bm.trail.length; k++) ctx.lineTo(bm.trail[k].x, bm.trail[k].y);
        });
      }
      ctx.translate(bm.x, bm.y);
      ctx.rotate(now * 18);
      stampFastGlow(ctx, 0, 0, 26, bm.color || '#80deea', 0.55);
      ctx.strokeStyle = bm.color || '#80deea';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, 18, -1.3, 1.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 18, Math.PI - 1.3, Math.PI + 1.3); ctx.stroke();
      ctx.fillStyle = bm.color2 || '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // 6. Live Extending/Retracting Hook Chains
  if (Array.isArray(G.hooks)) {
    for (const hk of G.hooks) {
      drawMobaSkillFx(ctx, { mobaKind: 'hook_pull', x: P.x, y: P.y, x2: hk.x, y2: hk.y, c: hk.color, c2: hk.color2 }, 0.3, 1);
    }
  }

  // 7. Live Undulating Energy Tethers (Ally Buff / Enemy Soul Drain)
  if (Array.isArray(G.tethers) && P) {
    for (const te of G.tethers) {
      if (te.vfxRecipeId && drawLot2PersistentEntity(ctx, { ...te, originX: P.x, originY: P.y }, 'tether', now)) continue;
      if (te.vfxRecipeId && drawLot3PersistentEntity(ctx, { ...te, originX: P.x, originY: P.y }, 'tether', now)) continue;
      if (te.vfxRecipeId && drawLot4PersistentEntity(ctx, { ...te, originX: P.x, originY: P.y }, 'tether', now)) continue;
      const tx = te.target ? te.target.x : te.tx;
      const ty = te.target ? te.target.y : te.ty;
      const dx = tx - P.x, dy = ty - P.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist, ny = dx / dist;
      drawGlowPath(ctx, te.color || '#ffd54f', te.color2 || '#ffffff', 6.5, 2.5, () => {
        ctx.moveTo(P.x, P.y - 6);
        for (let s = 1; s <= 10; s++) {
          const t = s / 10;
          const wave = Math.sin(t * Math.PI * 3 - now * 11) * 9 * Math.sin(t * Math.PI);
          ctx.lineTo(P.x + dx * t + nx * wave, P.y - 6 + dy * t + ny * wave);
        }
      });
      // Flowing energy orb along tether
      const orbT = (now * 1.8) % 1;
      const ox = P.x + dx * orbT;
      const oy = P.y - 6 + dy * orbT;
      ctx.save();
      stampFastGlow(ctx, ox, oy, 14, te.color || '#ffd54f', 0.72);
      ctx.fillStyle = te.color2 || '#fff';
      ctx.beginPath(); ctx.arc(ox, oy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // 8. Channeled Sweeping Beams & Tidal Waves
  if (Array.isArray(G.activeBeams)) {
    for (const bm of G.activeBeams) {
      const prog = 1 - Math.max(0, bm.life / Math.max(0.1, bm.maxLife));
      drawMobaSkillFx(ctx, {
        mobaKind: 'beam_channel',
        x: bm.x, y: bm.y, x2: bm.x2, y2: bm.y2,
        w: bm.width || 65, c: bm.color, c2: bm.color2,
      }, prog, 0.92);
    }
  }

  // 9. Autonomous Summons (Tank Puppet, Spirit Wolf, Buff Pagoda)
  if (Array.isArray(G.summons)) {
    for (const sm of G.summons) {
      if (sm.x < vLeft - 80 || sm.x > vRight + 80 || sm.y < vTop - 80 || sm.y > vBottom + 80) continue;
      if (sm.vfxRecipeId && drawLot3PersistentEntity(ctx, sm, 'summon', now)) continue;
      const bob = Math.sin(now * 5) * 4;
      ctx.save();
      ctx.translate(sm.x, sm.y + bob);
      // Pagoda aura indicator (subtle dashed octagram)
      if (sm.isPagoda) {
        ctx.strokeStyle = `${sm.color || '#ffd54f'}88`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath(); ctx.arc(0, 0, sm.auraR || 190, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      stampFastGlow(ctx, 0, 0, (sm.r || 18) * 1.7, sm.color || '#ffd54f', 0.55);
      // Distinct silhouette: diamond spire for Pagoda, armored hex for Puppet, sharp beast crest for Wolf
      ctx.fillStyle = sm.color || '#ffd54f';
      ctx.strokeStyle = sm.color2 || '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const rr = sm.r || 18;
      if (sm.isPagoda) {
        ctx.moveTo(0, -rr * 1.4); ctx.lineTo(rr * 0.95, 0); ctx.lineTo(0, rr); ctx.lineTo(-rr * 0.95, 0);
      } else {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
          if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1b1208';
      ctx.font = '900 15px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sm.glyph || '靈', 0, 1);
      const pct = Math.max(0, Math.min(1, sm.life / Math.max(1, sm.maxLife)));
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(-22, -rr - 14, 44, 4);
      ctx.fillStyle = sm.color2 || '#ffe082';
      ctx.fillRect(-22, -rr - 14, Math.round(44 * pct), 4);
      ctx.fillStyle = '#fff8e1';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText(sm.name || 'Triệu Hoán', 0, -rr - 21);
      ctx.restore();
    }
  }

  // 10. Player Active Buff Silhouettes: Octagonal Shield, Orbiting Runes/Wraiths, AA Steroid, Stealth Shimmer
  if (P) {
    if (P.shieldHp > 0 && P.shieldTimer > 0) {
      ctx.save();
      ctx.translate(P.x, P.y - 6);
      const rad = 32;
      drawGlowPath(ctx, '#ffd54f', '#fff9c4', 4.5, 1.8, () => {
        for (let k = 0; k <= 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + now * 0.9;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad * 0.85;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      });
      ctx.restore();
    }
    if (P.orbitTimer > 0 && P.orbitCount > 0) {
      const orbitEnt = { x: P.x, y: P.y, r: P.orbitR || 62, vfxRecipeId: P.orbitVfxRecipeId };
      if (!(P.orbitVfxRecipeId && (drawLot1PersistentEntity(ctx, orbitEnt, 'orbit', now) || drawLot2PersistentEntity(ctx, orbitEnt, 'orbit', now) || drawLot3PersistentEntity(ctx, orbitEnt, 'orbit', now)))) {
        ctx.save();
        for (let k = 0; k < P.orbitCount; k++) {
          const ang = now * 5.2 + (k / P.orbitCount) * Math.PI * 2;
          const ox = P.x + Math.cos(ang) * (P.orbitR || 58);
          const oy = P.y - 4 + Math.sin(ang) * (P.orbitR || 58) * 0.78;
          stampFastGlow(ctx, ox, oy, 16, P.orbitColor || '#80deea', 0.65);
          ctx.fillStyle = P.orbitColor || '#80deea';
          ctx.beginPath(); ctx.arc(ox, oy, 7.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(ox, oy, 3.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }
    if (P.aaSteroid && P.aaSteroid.timer > 0) {
      ctx.save();
      ctx.translate(P.x, P.y - 8);
      ctx.strokeStyle = P.aaSteroid.color || '#80deea';
      ctx.lineWidth = 2.6;
      for (let k = 0; k < 3; k++) {
        const ang = now * 4.5 + (k * Math.PI * 2) / 3;
        const rx = Math.cos(ang) * 26;
        const ry = Math.sin(ang) * 16;
        ctx.beginPath(); ctx.moveTo(rx, ry + 8); ctx.lineTo(rx, ry - 12); ctx.stroke();
      }
      ctx.restore();
    }
    if (P.stealthTimer > 0) {
      if (!(P.stealthVfxRecipeId && drawLot1PersistentEntity(ctx, { x: P.x, y: P.y, life: P.stealthTimer, maxLife: 0.5, vfxRecipeId: P.stealthVfxRecipeId }, 'stealth_shroud', now))) {
        ctx.save();
        ctx.translate(P.x, P.y - 6);
        ctx.strokeStyle = 'rgba(186, 104, 200, 0.7)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.ellipse(0, 4, 22, 12, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }
}

/**
 * SINGLE UNIFIED BASIC ATTACK VFX ENTRYPOINT (`playBasicAttackVfx`):
 * Shared identically by Local Caster & Remote Viewer!
 * - Melee styles: renders full `trueRange` crescent/cleave/thrust/palm/claw arc with clear outer reach rim.
 * - Ranged / Sword-Qi styles: launches real visual projectile(s) flying the FULL `trueRange` along `aimAngle`
 *   with faction-specific shape & glowing trail (NO faint vague blobs around caster!).
 */
export function playBasicAttackVfx(G, rawEvent, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !rawEvent) return false;
  const ev = (rawEvent.attackId && rawEvent.attackStyle && Number.isFinite(Number(rawEvent.trueRange)))
    ? rawEvent
    : buildBasicAttackEvent(G, rawEvent);

  if (ev.attackId) {
    if (!G._playedAttackIds) G._playedAttackIds = new Map();
    const nowTs = Date.now();
    if (G._playedAttackIds.has(ev.attackId)) return false;
    G._playedAttackIds.set(ev.attackId, nowTs);
    if (G._playedAttackIds.size > 160) {
      for (const [k, t] of G._playedAttackIds.entries()) {
        if (nowTs - t > 6000) G._playedAttackIds.delete(k);
      }
    }
  }

  const record = {
    attackId: ev.attackId,
    casterUserId: ev.casterUserId,
    classId: ev.classId,
    attackStyle: ev.attackStyle,
    damageType: ev.damageType,
    originX: Number(ev.originX) || 0,
    originY: Number(ev.originY) || 0,
    targetX: Number(ev.targetX) || 0,
    targetY: Number(ev.targetY) || 0,
    aimAngle: Number(ev.aimAngle) || 0,
    trueRange: Number(ev.trueRange) || 160,
    arcAngle: Number(ev.arcAngle) || 1.2,
    projectileSpeed: Number(ev.projectileSpeed) || 0,
    hitX: ev.hitX ?? null,
    hitY: ev.hitY ?? null,
    isEmpowered: Boolean(ev.isEmpowered),
    isCrit: Boolean(ev.isCrit),
    isRemote: Boolean(isRemote),
  };
  G._lastBasicAttackVfx = record;
  if (isRemote) {
    G._lastRemoteBasicAttackVfx = record;
    if (!Array.isArray(G._remoteBasicAttackLog)) G._remoteBasicAttackLog = [];
    G._remoteBasicAttackLog.push(record);
    if (G._remoteBasicAttackLog.length > 40) G._remoteBasicAttackLog.shift();
  } else {
    G._lastLocalBasicAttackVfx = record;
    if (!Array.isArray(G._localBasicAttackLog)) G._localBasicAttackLog = [];
    G._localBasicAttackLog.push(record);
    if (G._localBasicAttackLog.length > 40) G._localBasicAttackLog.shift();
  }

  const ox = record.originX;
  const oy = record.originY;
  const ang = record.aimAngle;
  const trueRange = record.trueRange;
  const c1 = ev.elemColor || '#80deea';
  const c2 = ev.elemColor2 || '#ffffff';
  const style = record.attackStyle;
  const isRangedStyle = style.startsWith('ranged_') || (record.projectileSpeed > 0 && String(ev.mode || '').startsWith('ranged'));

  if (!isRangedStyle) {
    // Pure Melee True-Range Arc / Cleave / Thrust / Claw / Palm at EXACT `trueRange`!
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'true_melee_basic',
      attackStyle: style,
      x: ox,
      y: oy,
      angle: ang,
      r: trueRange,
      arcAngle: record.arcAngle,
      w: ev.width || 44,
      step: ev.step || 0,
      c: c1,
      c2,
      life: 0.28,
      m: 0.28,
      _pooled: true,
    }));
    const tipX = record.hitX ?? (ox + Math.cos(ang) * trueRange * 0.82);
    const tipY = record.hitY ?? (oy + Math.sin(ang) * trueRange * 0.82);
    for (let s = 0; s < 4; s++) {
      const sa = ang + (s - 1.5) * 0.28;
      G.FX.push(acquireFxObject({
        k: 'p', x: tipX, y: tipY,
        vx: Math.cos(sa) * 145, vy: Math.sin(sa) * 145,
        c: s % 2 === 0 ? c2 : c1, r: 3.4, life: 0.22, m: 0.22, _pooled: true,
      }));
    }
    return true;
  }

  // Ranged & Sword-Qi (`thatsatkiem`, `thaicuc`, `vandoc`, `hanbang`, etc.):
  // 1) Launch arc for sword-qi / fan styles, or cast sigil for staff/orb styles
  if (style === 'melee_sword_arc') {
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'true_melee_basic',
      attackStyle: 'melee_sword_arc',
      x: ox,
      y: oy,
      angle: ang,
      r: Math.min(110, Math.max(76, trueRange * 0.44)),
      arcAngle: record.arcAngle || 1.25,
      step: ev.step || 0,
      c: c1,
      c2,
      life: 0.24,
      m: 0.24,
      _pooled: true,
    }));
    G.FX.push(acquireFxObject({
      k: 'sword_slash',
      x: ox,
      y: oy,
      a: ang,
      step: ev.step || 0,
      range: Math.min(92, Math.max(66, trueRange * 0.36)),
      c: c1,
      c2,
      life: 0.24,
      m: 0.24,
      _pooled: true,
    }));
  } else if (ev.mode === 'ranged_fan') {
    G.FX.push(acquireFxObject({ k: 'fan_sweep', x: ox, y: oy, a: ang, step: ev.step || 0, range: 72, c: c1, c2, life: 0.24, m: 0.24, _pooled: true }));
  } else if (ev.mode === 'ranged_cast') {
    G.FX.push(acquireFxObject({ k: 'cast_sigil', x: ox + Math.cos(ang) * 20, y: oy + Math.sin(ang) * 20, a: ang, r: 18, c: c1, c2, life: 0.22, m: 0.22, _pooled: true }));
  }

  // 2) Bright full-range flight tracer along the EXACT firing path (ox, oy) -> (endX, endY)
  const spd = Math.max(360, record.projectileSpeed || 520);
  const travelDist = (record.hitX != null && record.hitY != null)
    ? Math.max(48, Math.min(trueRange, Math.hypot(record.hitX - ox, record.hitY - oy)))
    : trueRange;
  const angles = (Array.isArray(ev.projectileAngles) && ev.projectileAngles.length > 0) ? ev.projectileAngles : [ang];

  for (const pAng of angles) {
    const endX = Math.round(ox + Math.cos(pAng) * travelDist);
    const endY = Math.round(oy + Math.sin(pAng) * travelDist);
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'ranged_basic_trail',
      x: ox + Math.cos(pAng) * 18,
      y: oy + Math.sin(pAng) * 18,
      x2: endX,
      y2: endY,
      angle: pAng,
      range: travelDist,
      c: c1,
      c2,
      life: Math.max(0.24, Math.min(0.65, travelDist / spd)),
      m: Math.max(0.24, Math.min(0.65, travelDist / spd)),
      _pooled: true,
    }));
    // On Remote viewer, spawn the REAL visual projectile flying at exact `spd` for exact `travelDist`!
    // (Local caster already spawned the damage-dealing `G.shoot(...)` projectile with identical `spd` & `life`.)
    if (isRemote && Array.isArray(G.B)) {
      G.B.push({
        x: ox + Math.cos(pAng) * 20,
        y: oy + Math.sin(pAng) * 20,
        originX: ox,
        originY: oy,
        vx: Math.cos(pAng) * spd,
        vy: Math.sin(pAng) * spd,
        d: 0,
        own: 'p_fx',
        visualOnly: true,
        c: c1,
        c2,
        r: (ev.step === 2 ? 10.5 : 9) + (record.isEmpowered ? 2 : 0),
        shape: ev.shape || 'sword_wave',
        trail: ev.trail || 'spark',
        trueRange,
        attackStyle: style,
        life: Math.max(0.18, travelDist / spd),
      });
    }
  }

  // Impact spark if hit point known
  if (record.hitX != null && record.hitY != null) {
    for (let s = 0; s < 4; s++) {
      const sa = ang + Math.PI + (s - 1.5) * 0.5;
      G.FX.push(acquireFxObject({
        k: 'p', x: record.hitX, y: record.hitY,
        vx: Math.cos(sa) * 120, vy: Math.sin(sa) * 120,
        c: s % 2 === 0 ? c2 : c1, r: 3.4, life: 0.22, m: 0.22, _pooled: true,
      }));
    }
  }
  return true;
}

/**
 * SINGLE UNIFIED VFX ENTRYPOINT (`playSkillVfx`):
 * Called identically by BOTH the local caster AND every remote viewer receiving `player_skill_cast`!
 * Guarantees 100% identical mechanicType, originX/Y, targetX/Y, aimAngle, radius, width & coneAngle.
 */
export function playSkillVfx(G, rawEvent, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !rawEvent) return false;
  if (rawEvent.attackId || rawEvent.attackStyle) {
    return playBasicAttackVfx(G, rawEvent, { isRemote });
  }
  const ev = (rawEvent.castId && rawEvent.mechanicType && Number.isFinite(Number(rawEvent.aimAngle)))
    ? rawEvent
    : buildSkillCastEvent(G, rawEvent);

  // Deduplicate by castId so dual-channel delivery NEVER renders twice!
  if (ev.castId) {
    if (!G._playedCastIds) G._playedCastIds = new Map();
    const nowTs = Date.now();
    if (G._playedCastIds.has(ev.castId)) return false;
    G._playedCastIds.set(ev.castId, nowTs);
    if (G._playedCastIds.size > 140) {
      for (const [k, t] of G._playedCastIds.entries()) {
        if (nowTs - t > 6000) G._playedCastIds.delete(k);
      }
    }
  }

  const record = {
    castId: ev.castId,
    casterType: ev.casterType || 'player',
    casterUserId: ev.casterUserId,
    casterId: ev.casterId || ev.casterUserId,
    classId: ev.classId || null,
    skillId: ev.skillId,
    vfxRecipeId: ev.vfxRecipeId || null,
    mechanicType: ev.mechanicType,
    originX: Number(ev.originX) || 0,
    originY: Number(ev.originY) || 0,
    targetX: Number(ev.targetX) || 0,
    targetY: Number(ev.targetY) || 0,
    aimAngle: Number(ev.aimAngle) || 0,
    range: Number(ev.range) || 180,
    radius: Number(ev.radius) || 140,
    width: Number(ev.width) || 58,
    coneAngle: Number(ev.coneAngle ?? ev.coneDeg) || 105,
    durationMs: Number(ev.durationMs) || 520,
    isRemote: Boolean(isRemote),
  };
  G._lastPlayedSkillVfx = record;
  if (record.casterType === 'companion') {
    G._lastCompanionSkillVfx = record;
    if (!Array.isArray(G._companionVfxLog)) G._companionVfxLog = [];
    G._companionVfxLog.push(record);
    if (G._companionVfxLog.length > 40) G._companionVfxLog.shift();
  }
  if (isRemote) {
    G._lastRemoteSkillVfx = record;
    if (!Array.isArray(G._remoteVfxLog)) G._remoteVfxLog = [];
    G._remoteVfxLog.push(record);
    if (G._remoteVfxLog.length > 40) G._remoteVfxLog.shift();
  } else {
    G._lastLocalSkillVfx = record;
    if (!Array.isArray(G._localVfxLog)) G._localVfxLog = [];
    G._localVfxLog.push(record);
    if (G._localVfxLog.length > 40) G._localVfxLog.shift();
  }

  const kind = ev.mechanicType;
  const ox = record.originX;
  const oy = record.originY;
  const tx = record.targetX;
  const ty = record.targetY;
  const ang = record.aimAngle;
  const range = record.range;
  const rad = record.radius;
  const width = record.width;
  const coneDeg = record.coneAngle;
  const lifeSec = Math.max(0.24, Math.min(18, record.durationMs / 1000));
  const c1 = ev.elemColor || '#80deea';
  const c2 = ev.elemColor2 || '#ffffff';
  const glyph = ev.glyph || '道';

  // LOT 1 & LOT 2 BESPOKE 36-RECIPE DISPATCH (identical on Local & Remote, ZERO shadowBlur / Hanzi boxes!)
  if (ev.vfxRecipeId && isLot1VfxRecipe(ev.vfxRecipeId)) {
    return spawnLot1SkillVfx(G, ev, { isRemote });
  }
  if (ev.vfxRecipeId && isLot2VfxRecipe(ev.vfxRecipeId)) {
    return spawnLot2SkillVfx(G, ev, { isRemote });
  }
  if (ev.vfxRecipeId && isLot3VfxRecipe(ev.vfxRecipeId)) {
    return spawnLot3SkillVfx(G, ev, { isRemote });
  }
  if (ev.vfxRecipeId && isLot4VfxRecipe(ev.vfxRecipeId)) {
    return spawnLot4SkillVfx(G, ev, { isRemote });
  }
  if (ev.vfxRecipeId && isNonClassVfxRecipe(ev.vfxRecipeId)) {
    return spawnNonClassSkillVfx(G, ev, { isRemote });
  }

  // 1. AOE DETONATION BURST (e.g., `Dị Độc Bạo Phá`): circular shockwave centered strictly at (targetX, targetY)!
  if (kind === 'aoe_detonate_burst') {
    const dur = Math.min(0.85, Math.max(0.45, lifeSec));
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'aoe_detonate_burst',
      x: tx,
      y: ty,
      x2: tx,
      y2: ty,
      angle: ang,
      r: rad,
      c: c1,
      c2,
      glyph,
      life: dur,
      m: dur,
      _pooled: true,
    }));
    for (let i = 0; i < 8; i++) {
      const pa = (i / 8) * Math.PI * 2;
      G.FX.push(acquireFxObject({
        k: 'p', x: tx + Math.cos(pa) * 18, y: ty + Math.sin(pa) * 18,
        vx: Math.cos(pa) * 155, vy: Math.sin(pa) * 155,
        c: i % 2 === 0 ? c1 : c2, r: 4.0, life: 0.42, m: 0.42, _pooled: true,
      }));
    }
    return true;
  }

  // 2. TRAP / SUMMON PLACEMENT (e.g., `Thiên Cổ Phục Bẫy`): diamond rune trap at EXACT (targetX, targetY)!
  if (kind === 'summon_or_trap') {
    if (isRemote) {
      if (!Array.isArray(G.traps)) G.traps = [];
      if (G.traps.length >= 10) G.traps.shift();
      G.traps.push({
        castId: ev.castId,
        x: tx,
        y: ty,
        triggerR: Math.max(48, Math.min(120, rad)),
        aoeR: Math.max(90, rad * 1.45),
        dmg: 0,
        armDelay: 0.15,
        life: Math.max(3, Math.min(18, lifeSec)),
        maxLife: Math.max(3, Math.min(18, lifeSec)),
        color: c1,
        color2: c2,
        glyph,
        visualOnly: true,
      });
    }
    // Crisp placement ring at exact trap destination (tx, ty), NEVER an X under caster feet (ox, oy)!
    G.FX.push(acquireFxObject({
      k: 'r', x: tx, y: ty, r: Math.max(34, Math.min(72, rad * 0.7)), c: c1, life: 0.34, m: 0.34, _pooled: true,
    }));
    return true;
  }

  // 3. BEAM CHANNEL / LINE PIERCE (e.g., `Vạn Độc Triều Tôn`): exact origin -> aimAngle * range!
  if (kind === 'beam_channel' || kind === 'line_pierce') {
    const endX = Math.round(ox + Math.cos(ang) * range);
    const endY = Math.round(oy + Math.sin(ang) * range);
    const dur = kind === 'beam_channel' ? Math.max(0.65, Math.min(2.5, lifeSec)) : 0.42;
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: kind,
      x: ox,
      y: oy,
      x2: endX,
      y2: endY,
      angle: ang,
      w: width,
      range,
      c: c1,
      c2,
      life: Math.min(0.65, dur),
      m: Math.min(0.65, dur),
      _pooled: true,
    }));
    if (kind === 'beam_channel' && isRemote) {
      if (!Array.isArray(G.activeBeams)) G.activeBeams = [];
      G.activeBeams.push({
        castId: ev.castId,
        x: ox, y: oy, x2: endX, y2: endY,
        width,
        dmgPerTick: 0,
        tickInterval: 0.32,
        tickTimer: 99,
        life: dur,
        maxLife: dur,
        color: c1,
        color2: c2,
        angle: ang,
        visualOnly: true,
      });
    }
    return true;
  }

  // 4. CONE SLASH (e.g., `Độc Vụ Phun Quạt`): exact 3-layer glowing fan along aimAngle!
  if (kind === 'cone_slash') {
    const dur = 0.44;
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'cone_slash',
      x: ox,
      y: oy,
      x2: tx,
      y2: ty,
      angle: ang,
      r: rad,
      range,
      coneDeg,
      c: c1,
      c2,
      life: dur,
      m: dur,
      _pooled: true,
    }));
    const coneRad = (coneDeg * Math.PI) / 180;
    for (let i = 0; i < 6; i++) {
      const pa = ang + ((i / 5) - 0.5) * coneRad;
      const spd = 135 + (i % 3) * 50;
      G.FX.push(acquireFxObject({
        k: 'p', x: ox + Math.cos(pa) * 24, y: oy + Math.sin(pa) * 24,
        vx: Math.cos(pa) * spd, vy: Math.sin(pa) * spd,
        c: i % 2 === 0 ? c1 : c2, r: 3.8, life: 0.34, m: 0.34, _pooled: true,
      }));
    }
    return true;
  }

  // 5. MULTI-WAVE CORRIDOR (`Vạn Kiếm Hành Lang`, `Liệt Diễm Lưu Tinh`, etc.):
  // Renders all sequential lane impacts along `aimAngle` across `waveSpan` on BOTH Local & Remote!
  if (kind === 'multi_wave_or_execute' && (Number(ev.waveCount) || 0) > 1) {
    const count = Math.min(8, Math.max(2, Number(ev.waveCount) || 4));
    const span = Math.max(120, Number(ev.waveSpan) || 260);
    const wr = Math.max(64, Number(ev.waveRadius) || 95);
    // Immediate glowing corridor telegraph along the sword/meteor lane
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: 'line_pierce',
      x: Math.round(tx - Math.cos(ang) * span * 0.5),
      y: Math.round(ty - Math.sin(ang) * span * 0.5),
      x2: Math.round(tx + Math.cos(ang) * span * 0.5),
      y2: Math.round(ty + Math.sin(ang) * span * 0.5),
      angle: ang,
      w: Math.max(46, wr * 0.65),
      range: span,
      c: c1,
      c2,
      life: 0.55,
      m: 0.55,
      _pooled: true,
    }));
    // Spawn all visual wave strikes along the corridor (on Remote as visual-only; Local also has `G.delayedWaves` for damage!)
    for (let k = 0; k < count; k++) {
      const frac = (k / Math.max(1, count - 1)) - 0.5;
      const wx = Math.round(tx + Math.cos(ang) * span * frac);
      const wy = Math.round(ty + Math.sin(ang) * span * frac);
      G.FX.push(acquireFxObject({
        k: 'moba_vfx',
        mobaKind: 'multi_wave_or_execute',
        x: wx,
        y: wy,
        x2: wx,
        y2: wy,
        angle: ang,
        r: wr,
        w: 58,
        glyph,
        c: c1,
        c2,
        life: 0.48 + k * 0.14,
        m: 0.48 + k * 0.14,
        _pooled: true,
      }));
    }
    return true;
  }

  // 6. ALL OTHER MOBA MECHANICS (identical parameters on both screens!)
  if (MOBA_MECHANIC_TYPES.includes(kind)) {
    const dur = Math.max(0.36, Math.min(0.85, lifeSec));
    const drawX = (kind === 'untargetable_slash' || kind === 'ground_zone') ? tx : ox;
    const drawY = (kind === 'untargetable_slash' || kind === 'ground_zone') ? ty : oy;
    G.FX.push(acquireFxObject({
      k: 'moba_vfx',
      mobaKind: kind,
      x: drawX,
      y: drawY,
      x2: tx,
      y2: ty,
      angle: ang,
      r: rad,
      range,
      w: width,
      coneDeg,
      fanCount: ev.fanCount || 5,
      tauntR: Number(ev.tauntRadius) || 0,
      glyph,
      c: c1,
      c2,
      life: dur,
      m: dur,
      _pooled: true,
    }));
    return true;
  }

  // 6. BASIC ATTACKS & MELEE/RANGED WEAPON SWINGS (identical on both screens!)
  if (
    kind === 'sword_slash' || kind === 'blade_cleave' || kind === 'hammer_smash' ||
    kind === 'spear_thrust' || kind === 'palm_shockwave' || kind === 'fan_sweep' ||
    kind === 'claw_slash' || kind === 'vine_whip'
  ) {
    G.FX.push(acquireFxObject({
      k: kind, x: ox, y: oy, a: ang, step: ev.step || 0,
      range: Math.min(110, Math.max(66, range * 0.72)),
      c: c1, c2, life: 0.28, m: 0.28, _pooled: true,
    }));
    const hitX = ox + Math.cos(ang) * Math.min(82, range * 0.55);
    const hitY = oy + Math.sin(ang) * Math.min(82, range * 0.55);
    for (let s = 0; s < 4; s++) {
      const sa = ang + (s - 1.5) * 0.28;
      G.FX.push(acquireFxObject({
        k: 'p', x: hitX, y: hitY,
        vx: Math.cos(sa) * 140, vy: Math.sin(sa) * 140,
        c: s % 2 === 0 ? c2 : c1, r: 3.4, life: 0.24, m: 0.24, _pooled: true,
      }));
    }
    return true;
  }

  if (ev.shape || String(ev.mode || '').startsWith('ranged')) {
    G.FX.push(acquireFxObject({ k: 'sword_slash', x: ox, y: oy, a: ang, step: ev.step || 0, range: 64, c: c1, c2, life: 0.24, m: 0.24, _pooled: true }));
    if (isRemote && Array.isArray(G.B)) {
      const spd = 520;
      const dist = Math.max(120, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
      G.B.push({
        x: ox + Math.cos(ang) * 20, y: oy + Math.sin(ang) * 20,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        d: 0, own: 'p_fx', c: c1, c2, r: 9,
        shape: ev.shape || 'sword_wave',
        trail: 'remote_fx',
        life: Math.max(0.28, dist / spd),
      });
    }
    return true;
  }

  if (kind === 'aoe' || kind === 'circle' || kind === 'self_aoe') {
    G.FX.push(acquireFxObject({ k: 'moba_vfx', mobaKind: 'aoe_detonate_burst', x: tx, y: ty, r: rad, c: c1, c2, glyph, life: 0.52, m: 0.52, _pooled: true }));
    return true;
  }
  if (kind === 'dash') {
    G.FX.push(acquireFxObject({ k: 'moba_vfx', mobaKind: 'blink_backstab', x: ox, y: oy, x2: tx, y2: ty, c: c1, c2, life: 0.34, m: 0.34, _pooled: true }));
    return true;
  }
  if (kind === 'heal' || kind === 'buff') {
    G.FX.push(acquireFxObject({ k: 'r', x: ox, y: oy, r: 72, c: '#69f0ae', life: 0.55, m: 0.55, _pooled: true }));
    return true;
  }

  G.FX.push(acquireFxObject({ k: 'sword_slash', x: ox, y: oy, a: ang, step: ev.step || 0, range: 74, c: c1, c2, life: 0.28, m: 0.28, _pooled: true }));
  return true;
}

/**
 * Legacy alias forwarding directly into the single unified `playSkillVfx` contract.
 */
export function spawnRemoteMobaVfx(G, payload) {
  return playSkillVfx(G, payload, { isRemote: true });
}

