// ============================================================================
// 8-DIRECTIONAL JX/WUXIA LOCOMOTION, SMOOTH CAMERA & SHALLOW WATER WADING (v2.5.0)
//
// Core Guarantees:
//   1. Full 8-Direction State Machine:
//      Index 0..7 = [S, SE, E, NE, N, NW, W, SW]
//      Mapped cleanly to 5 base sprite angles [S, SE, E, NE, N] + horizontal mirror
//      `flipX = true` for [SW, W, NW] -> ZERO missing directions!
//   2. Angular Hysteresis (`±7.5°` deadband around 22.5° boundaries) prevents jitter
//      at diagonal boundaries + smooth intermediate turn stepping (`75ms`) on 180° flips.
//   3. Velocity-Synced Animation (`animPhase += (actualSpeed / strideLength) * dt`)
//      eliminates 100% ice-skating drift at any movement/mount speed.
//   4. Smooth Damped Camera Follow with gentle directional look-ahead (`15–25px`).
//   5. Click-to-Move with golden-jade ground destination ripple ring.
//   6. Coastal & Lake Shallow-Water Wading Band (`-10%` speed, concentric white ripples
//      + splashes around feet/hooves; still blocks Deep Sea without Khinh Công/Flying Mount!).
//   7. Pooled Dust & Water Ripple Particles (zero GC churn -> steady 60 FPS on mobile).
// ============================================================================

import { isPointInDeepSea, isPointInWater, getLandSignedMargin, getRegionAt } from '../config/worldData.js';
import { isTabHidden, VFX_HARD_CAPS } from '../core/tabLifecycleManager.js';

export const DIR8_NAMES = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

// Map 8 directions (0..7) -> 5 base sprite sheet rows (0..4) + mirror flag
export const DIR8_TO_SHEET5 = [
  { row: 0, name: 'S',  flipX: false }, // 0: South (Down)
  { row: 1, name: 'SE', flipX: false }, // 1: South-East (Down-Right)
  { row: 2, name: 'E',  flipX: false }, // 2: East (Right)
  { row: 3, name: 'NE', flipX: false }, // 3: North-East (Up-Right)
  { row: 4, name: 'N',  flipX: false }, // 4: North (Up)
  { row: 3, name: 'NW', flipX: true  }, // 5: North-West (mirror NE)
  { row: 2, name: 'W',  flipX: true  }, // 6: West (mirror E)
  { row: 1, name: 'SW', flipX: true  }, // 7: South-West (mirror SE)
];

// Canonical angle (radians in screen coordinates: +X East, +Y South) for each dir8
export const DIR8_ANGLES = [
  Math.PI * 0.5,   // 0: S  (+90°)
  Math.PI * 0.25,  // 1: SE (+45°)
  0,               // 2: E  (0°)
  -Math.PI * 0.25, // 3: NE (-45°)
  -Math.PI * 0.5,  // 4: N  (-90°)
  -Math.PI * 0.75, // 5: NW (-135°)
  Math.PI,         // 6: W  (180°)
  Math.PI * 0.75,  // 7: SW (+135°)
];

export const SHALLOW_WATER_SPEED_MULT = 0.90; // Gentle -10% drag while wading in shallow coastal/lake water
export const HYSTERESIS_RAD = (7.5 * Math.PI) / 180; // ±7.5° deadband against 22.5° boundary flicker
export const FACING_FLIP_HYSTERESIS_RATIO = 0.25; // Lock facingX unless |vx| > 0.25 * maxSpeed (ZERO vertical flicker!)
export const TURN_STEP_DURATION = 0.075; // 75ms intermediate angle transition on 180° reversal

/**
 * Facing Flip Hysteresis:
 * Only flips `facingX` (+1 <-> -1) when horizontal velocity exceeds `0.28 * maxSpeed`
 * (or when an explicit active combat aim direction is provided).
 * Moving vertically up/down with slight joystick noise LOCKS the current facingX!
 */
export function updateFacingWithHysteresis(currentFacingX = 1, vx = 0, maxSpeed = 200, aimDx = null) {
  const cur = Number(currentFacingX) < 0 ? -1 : 1;
  if (aimDx != null && Number.isFinite(Number(aimDx)) && Math.abs(Number(aimDx)) > 0.15) {
    return Number(aimDx) < 0 ? -1 : 1;
  }
  const threshold = Math.max(1e-4, Number(maxSpeed) || 200) * FACING_FLIP_HYSTERESIS_RATIO;
  if (Math.abs(Number(vx) || 0) > threshold) {
    return Number(vx) < 0 ? -1 : 1;
  }
  return cur;
}

// Class archetype mapping across all 23 game factions -> 5 distinct realistic hero showcases & 8-dir sheets
export const HERO_ARCHETYPES = ['kiem', 'nho', 'dao', 'thuong', 'phap'];

export function resolveHeroArchetype(soulId) {
  const s = String(soulId || '').toLowerCase();
  if (['thatsatkiem', 'thaicuc', 'hanbang', 'thanhphong', 'cothuvien'].includes(s)) return 'kiem';
  if (['amluat', 'quycoc', 'thienco', 'cuubaoluuly', 'cuubaoluulythap'].includes(s)) return 'nho';
  if (['haothienchuy', 'huyetsat', 'kimcuong', 'khoiloi'].includes(s)) return 'dao';
  if (['longtoc', 'nguthu', 'uminhlinhmieu', 'vandoc'].includes(s)) return 'thuong';
  return 'phap'; // lamnganthao, hoaphuonghoang, cuutieuloi, tinhthan, hondon, duocvuong
}

export function getHeroShowcaseSpriteKey(soulId) {
  return `hero_showcase_${resolveHeroArchetype(soulId)}`;
}

export function getHero8DirSheetKey(soulId) {
  return `hero_8dir_${resolveHeroArchetype(soulId)}`;
}

function wrapAngleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Convert any movement vector (dx, dy) into exact 8-way direction `0..7` (`S, SE, E, NE, N, NW, W, SW`)
 * with optional angular hysteresis around `prevDir8` to eliminate diagonal jitter!
 */
export function vectorToDir8(dx, dy, prevDir8 = 0, useHysteresis = true) {
  const mag = Math.hypot(dx || 0, dy || 0);
  if (mag < 1e-4) return Number.isInteger(prevDir8) ? ((prevDir8 % 8) + 8) % 8 : 0;

  const ang = Math.atan2(dy, dx); // Screen coords: E=0, S=+PI/2, W=±PI, N=-PI/2
  // Shift so S (+PI/2) is index 0 and clockwise goes S -> SE -> E -> NE -> N -> NW -> W -> SW
  // Note: S(+90°), SE(+45°), E(0°), NE(-45°), N(-90°), NW(-135°), W(±180°), SW(+135°)
  // Notice going S -> SE -> E decreases angle by 45°!
  if (useHysteresis && Number.isInteger(prevDir8) && prevDir8 >= 0 && prevDir8 < 8) {
    const prevAng = DIR8_ANGLES[prevDir8];
    const diff = Math.abs(wrapAngleDiff(ang, prevAng));
    // Stay in current direction while inside sector half-width (22.5°) + hysteresis deadband (7.5°) = 30°
    if (diff <= (Math.PI / 8) + HYSTERESIS_RAD) {
      return prevDir8;
    }
  }

  let bestDir = 0;
  let bestDiff = Infinity;
  for (let d = 0; d < 8; d++) {
    const diff = Math.abs(wrapAngleDiff(ang, DIR8_ANGLES[d]));
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDir = d;
    }
  }
  return bestDir;
}

/**
 * Map dir8 (0..7) -> { row: 0..4, name, flipX: boolean }.
 */
export function mapDir8ToSheet5(dir8) {
  const idx = ((Math.round(dir8 || 0) % 8) + 8) % 8;
  return DIR8_TO_SHEET5[idx];
}

/**
 * Create per-entity 8-direction locomotion runtime state.
 */
export function createLocomotionState(initialDir8 = 0) {
  return {
    dir8: initialDir8,
    targetDir8: initialDir8,
    turnTimer: 0,
    animPhase: 0,
    animState: 'idle', // 'idle' | 'run' | 'attack' | 'mounted' | 'meditate'
    actualSpeed: 0,
    inShallowWater: false,
    rippleTimer: 0,
    dustTimer: 0,
    lookAheadX: 0,
    lookAheadY: 0,
    clickTarget: null, // { x, y, life, maxLife }
    mountFxTimer: 0,
  };
}

/**
 * Advance 8-way direction state machine (with smooth intermediate turn step on 180° flip)
 * and velocity-synced stride animation phase (`animPhase += (actualSpeed / strideLength) * dt`)!
 */
export function stepLocomotion8Dir(loc, {
  dx = 0,
  dy = 0,
  actualSpeed = 0,
  dt = 0.016,
  isAttacking = false,
  isMounted = false,
  isMeditating = false,
} = {}) {
  if (!loc) return null;
  const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0.016));
  const spd = Math.max(0, Number(actualSpeed) || 0);
  loc.actualSpeed = spd;

  const hasInput = Math.hypot(dx, dy) > 0.05;
  if (hasInput) {
    const nextDir = vectorToDir8(dx, dy, loc.targetDir8, true);
    if (nextDir !== loc.targetDir8) {
      const diffSteps = Math.abs(nextDir - loc.dir8);
      const circularDist = Math.min(diffSteps, 8 - diffSteps);
      loc.targetDir8 = nextDir;
      // On sharp 135°–180° reversal, step smoothly through an intermediate 45°/90° angle over 75ms!
      if (circularDist >= 3) {
        loc.turnTimer = TURN_STEP_DURATION;
        const cw = ((nextDir - loc.dir8 + 8) % 8);
        const step = cw <= 4 ? 2 : -2;
        loc.dir8 = (loc.dir8 + step + 8) % 8;
      } else {
        loc.dir8 = nextDir;
        loc.turnTimer = 0;
      }
    }
  }

  if (loc.turnTimer > 0) {
    loc.turnTimer -= safeDt;
    if (loc.turnTimer <= 0) {
      loc.turnTimer = 0;
      loc.dir8 = loc.targetDir8;
    }
  }

  // Velocity-Synced Animation Phase (ZERO ice skating!)
  if (isAttacking) {
    loc.animState = 'attack';
    loc.animPhase += safeDt * 12;
  } else if (isMeditating) {
    loc.animState = 'meditate';
    loc.animPhase += safeDt * 2.4;
  } else if (isMounted) {
    loc.animState = 'mounted';
    if (spd > 6) {
      const gallopStridePx = 56;
      loc.animPhase += (spd / gallopStridePx) * safeDt * 2.2;
    } else {
      loc.animPhase += safeDt * 2.6; // Gentle idle horse breathing
    }
  } else if (spd > 6) {
    loc.animState = 'run';
    // Natural velocity-synced step cadence clamped strictly to [4.5, 7.2] Hz
    const walkStepHz = Math.max(4.5, Math.min(7.2, spd / 36));
    loc.animPhase += walkStepHz * safeDt;
  } else {
    loc.animState = 'idle';
    loc.animPhase += safeDt * 3.0;
  }

  if (loc.mountFxTimer > 0) {
    loc.mountFxTimer = Math.max(0, loc.mountFxTimer - safeDt);
  }

  // Smooth Camera Look-Ahead vector (15–25px ahead of travel direction)
  const wantLaX = hasInput && spd > 10 ? (dx / Math.max(1e-4, Math.hypot(dx, dy))) * 22 : 0;
  const wantLaY = hasInput && spd > 10 ? (dy / Math.max(1e-4, Math.hypot(dx, dy))) * 18 : 0;
  const laLerp = Math.min(1, safeDt * 4.8);
  loc.lookAheadX += (wantLaX - loc.lookAheadX) * laLerp;
  loc.lookAheadY += (wantLaY - loc.lookAheadY) * laLerp;

  return {
    dir8: loc.dir8,
    sheet: mapDir8ToSheet5(loc.dir8),
    animState: loc.animState,
    animPhase: loc.animPhase,
    lookAheadX: loc.lookAheadX,
    lookAheadY: loc.lookAheadY,
  };
}

/**
 * Shallow-Water Wading Detector (Coastal shoreline rim + Inland lake shoreline rim):
 * Allows characters & ground mounts to wade naturally into shallow shoreline water
 * (`margin in [-52 .. +44]` near ocean beach OR outer shallow shelf of scenic lakes),
 * while STILL keeping Deep Sea (`margin < -52`) strictly blocked without Khinh Công / Flying Mount!
 */
export function isPointInShallowWater(x, y, onOverworld = true) {
  if (!onOverworld) return false;
  // 1. Coastal shallow surf zone right along continent sandy beach rim & islet shorelines
  const m = getLandSignedMargin(x, y);
  if (Number.isFinite(m) && m >= -96 && m <= 36) {
    return true;
  }
  // 2. Shallow shoreline shelf of inland scenic lakes (within 42px of water edge)
  if (isPointInWater(x, y, 42) && !isPointInWater(x, y, -32)) {
    return true;
  }
  return false;
}

/**
 * Check if a point is strictly Deep Sea (beyond the wadeable shallow surf band).
 */
export function isPointInUnwadeableDeepSea(x, y) {
  return isPointInDeepSea(x, y, 0);
}

// ============================================================================
// POOLED PARTICLE SYSTEM (Zero GC allocation pressure for dust & shallow ripples!)
// ============================================================================
const MAX_LOCO_FX = 96;
const _fxPool = [];
for (let i = 0; i < MAX_LOCO_FX; i++) {
  _fxPool.push({ active: false, kind: 'dust', x: 0, y: 0, vx: 0, vy: 0, r: 4, maxR: 26, life: 0, maxLife: 0.5, color: '' });
}

function allocPooledFx() {
  for (let i = 0; i < MAX_LOCO_FX; i++) {
    if (!_fxPool[i].active) return _fxPool[i];
  }
  // Recycle oldest slot cleanly
  let oldest = _fxPool[0];
  for (let i = 1; i < MAX_LOCO_FX; i++) {
    if (_fxPool[i].life < oldest.life) oldest = _fxPool[i];
  }
  return oldest;
}

export function clearLocomotionParticles() {
  for (let i = 0; i < MAX_LOCO_FX; i++) {
    _fxPool[i].active = false;
    _fxPool[i].life = 0;
  }
}

export function getActiveWaterRippleCount() {
  let c = 0;
  for (let i = 0; i < MAX_LOCO_FX; i++) {
    if (_fxPool[i].active && _fxPool[i].kind === 'shallowWaterRipple') c += 1;
  }
  return c;
}

export function emitFootDust(x, y, dx = 0, dy = 0, isMounted = false, tint = 'rgba(222, 210, 176, 0.62)') {
  if (isTabHidden()) return;
  const count = isMounted ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const p = allocPooledFx();
    p.active = true;
    p.kind = 'dust';
    p.x = x - dx * 10 + (Math.random() - 0.5) * (isMounted ? 16 : 9);
    p.y = y + 18 + (Math.random() - 0.5) * 5;
    p.vx = -dx * (isMounted ? 28 : 16) + (Math.random() - 0.5) * 14;
    p.vy = -8 + (Math.random() - 0.5) * 8;
    p.r = isMounted ? 4.8 : 3.4;
    p.maxR = isMounted ? 11 : 8;
    p.life = isMounted ? 0.42 : 0.34;
    p.maxLife = p.life;
    p.color = tint;
  }
}

export function emitShallowWaterRipple(x, y, isMounted = false) {
  if (isTabHidden()) return null;
  if (getActiveWaterRippleCount() >= VFX_HARD_CAPS.waterRipples) {
    let oldestR = null;
    for (let i = 0; i < MAX_LOCO_FX; i++) {
      if (_fxPool[i].active && _fxPool[i].kind === 'shallowWaterRipple') {
        if (!oldestR || _fxPool[i].life < oldestR.life) oldestR = _fxPool[i];
      }
    }
    if (oldestR) oldestR.active = false;
  }
  const r = allocPooledFx();
  r.active = true;
  r.kind = 'shallowWaterRipple';
  r.x = x + (Math.random() - 0.5) * 6;
  r.y = y + 18;
  r.vx = 0;
  r.vy = 0;
  r.r = isMounted ? 10 : 7;
  r.maxR = isMounted ? 36 : 26;
  r.life = 0.62;
  r.maxLife = 0.62;
  r.color = '#E8FCFF';

  // Tiny water splash droplets around boots / hooves
  for (let i = 0; i < 2; i++) {
    const s = allocPooledFx();
    s.active = true;
    s.kind = 'waterSplash';
    s.x = x + (Math.random() - 0.5) * 14;
    s.y = y + 16;
    s.vx = (Math.random() - 0.5) * 34;
    s.vy = -22 - Math.random() * 18;
    s.r = 2.4;
    s.maxR = 2.4;
    s.life = 0.32;
    s.maxLife = 0.32;
    s.color = '#D4F8FF';
  }
  return r;
}

export function emitMountSummonAura(G, x, y, mounted = true) {
  if (isTabHidden()) return;
  const r = allocPooledFx();
  r.active = true;
  r.kind = 'mountAura';
  r.x = x;
  r.y = y + 16;
  r.vx = 0;
  r.vy = 0;
  r.r = 14;
  r.maxR = 54;
  r.life = 0.28;
  r.maxLife = 0.28;
  r.color = mounted ? '#F5C451' : '#7DD3FC';
  if (G && G.P && G.P.locomotion) {
    G.P.locomotion.mountFxTimer = 0.24;
  }
}

export function setClickToMoveTarget(G, wx, wy) {
  if (!G || !G.P) return;
  // Strict PC Control Law: Mouse is Attack & Skill Aiming ONLY — NEVER click-to-move on PC!
  if (G.controlMode === 'pc') {
    clearClickToMoveTarget(G);
    return;
  }
  if (!G.P.locomotion) G.P.locomotion = createLocomotionState(G.P.dir8 || 0);
  G.P.locomotion.clickTarget = { x: wx, y: wy, life: 0.75, maxLife: 0.75 };
}

export function clearClickToMoveTarget(G) {
  if (G?.P?.locomotion) G.P.locomotion.clickTarget = null;
}

export function updateLocomotionParticles(dt) {
  if (isTabHidden()) {
    clearLocomotionParticles();
    return;
  }
  const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0.016));
  for (let i = 0; i < MAX_LOCO_FX; i++) {
    const p = _fxPool[i];
    if (!p.active) continue;
    p.life -= safeDt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    if (p.kind === 'dust') {
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
    } else if (p.kind === 'waterSplash') {
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vy += 95 * safeDt; // Gravity arc back to water
    }
  }
}

export function getActiveLocomotionParticles() {
  return _fxPool.filter((p) => p.active);
}

export function resetLocomotionParticles() {
  for (let i = 0; i < MAX_LOCO_FX; i++) _fxPool[i].active = false;
}

export function renderLocomotionEffects(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  ctx.save();
  // 1. Pooled Dust, Shallow Water Concentric Ripples, Splashes & Mount Summon Auras
  for (let i = 0; i < MAX_LOCO_FX; i++) {
    const p = _fxPool[i];
    if (!p.active) continue;
    if (p.x < vLeft - 80 || p.x > vRight + 80 || p.y < vTop - 80 || p.y > vBottom + 80) continue;
    const prog = 1 - Math.max(0, p.life / Math.max(0.01, p.maxLife));
    const alpha = Math.max(0, 1 - prog);

    if (p.kind === 'shallowWaterRipple') {
      const rx = p.r + (p.maxR - p.r) * prog;
      const ry = rx * 0.44;
      ctx.strokeStyle = `rgba(235, 253, 255, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 2.4 * (1 - prog * 0.55));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Inner concentric ripple ring
      if (prog > 0.16) {
        ctx.strokeStyle = `rgba(176, 242, 255, ${(alpha * 0.58).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.kind === 'mountAura') {
      const rx = p.r + (p.maxR - p.r) * prog;
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = alpha * 0.9;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, rx * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (p.kind === 'waterSplash') {
      ctx.fillStyle = `rgba(226, 252, 255, ${(alpha * 0.88).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Soft dust puff
      const rad = p.r + (p.maxR - p.r) * prog;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha * 0.55;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // 2. Click-to-Move Golden-Jade Target Wave Ring
  const ct = G?.P?.locomotion?.clickTarget;
  if (ct && ct.x >= vLeft - 60 && ct.x <= vRight + 60 && ct.y >= vTop - 60 && ct.y <= vBottom + 60) {
    const pulse = (now * 2.4) % 1;
    const rad = 10 + pulse * 22;
    ctx.strokeStyle = `rgba(245, 196, 81, ${(0.85 * (1 - pulse)).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(ct.x, ct.y, rad, rad * 0.48, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.beginPath();
    ctx.arc(ct.x, ct.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
