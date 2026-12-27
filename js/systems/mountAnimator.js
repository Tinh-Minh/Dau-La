// v10: Biological Mount Animation Engine for all 10 Mounts across 4 Groups
// Group 1: 5 Ground Mounts (4-frame gallop sheet + bounce + pitch + squash/stretch + hoof FX)
// Group 2: 3 Flying Birds (4-frame wing-flap sheet + continuous hover + downstroke lift + wind-wave & feathers)
// Group 3: Flying Dragon (22-strip sine-wave mesh deformation + golden cloud/dust tail trail)
// Group 4: Flying Sword (sinusoidal hover + rotating Trận Pháp rune ring + banking tilt + glowing ribbon trail)
// Includes ~0.04s elastic Rider Sync + Dynamic Ground Shadow (zero per-frame Canvas allocations).

import { assets, shouldFlipSprite } from '../core/assetLoader.js';
import { getMountNativeFacing } from '../render/characterAppearanceRegistry.js';
import { getNormalizedMountImage } from '../render/spriteNormalizer.js';

const DRAGON_STRIPS = 22;
const SWORD_TRAIL_MAX = 22;
const RIDER_LAG_TAU = 0.04;

export function createMountAnimState() {
  return {
    mountId: null,
    time: 0,
    phase: 0,
    prevSin: 0,
    frame: 0,
    prevFrame: 0,
    downstrokeLift: 0,
    squashX: 1,
    squashY: 1,
    pitch: 0,
    bounceY: 0,
    altitude: 0,
    // Elastic-lagged rider transforms (~0.04s)
    seatOffsetX: 0,
    seatOffsetY: -20,
    seatTilt: 0,
    // Flying sword curved ribbon trail history (world or preview coords)
    trailHistory: [],
    fxTimer: 0,
    hiltFlash: 0,
    facingX: 1,
  };
}

export function resetMountAnimState(state, mountId = null) {
  state.mountId = mountId;
  state.time = 0;
  state.phase = 0;
  state.prevSin = 0;
  state.frame = 0;
  state.prevFrame = 0;
  state.downstrokeLift = 0;
  state.squashX = 1;
  state.squashY = 1;
  state.pitch = 0;
  state.bounceY = 0;
  state.altitude = 0;
  state.seatTilt = 0;
  state.trailHistory.length = 0;
  state.fxTimer = 0;
  state.hiltFlash = 0;
}

function getMountGroup(mount) {
  if (!mount) return 'ground';
  if (mount.animGroup) return mount.animGroup;
  if (mount.id === 'celestial_dragon') return 'dragon';
  if (mount.id === 'sky_sword') return 'sword';
  if (mount.type === 'flying') return 'bird';
  return 'ground';
}

function emitHoofBurst(FX, mount, x, feetY, facingX) {
  if (!FX) return;
  const kind = mount.trailKind || 'wind';
  const count = kind === 'rainbow' || kind === 'lightning' ? 4 : 3;
  const rainbowPal = ['#ff5252', '#ffca28', '#69f0ae', '#40c4ff', '#e040fb'];

  for (let i = 0; i < count; i++) {
    let col = i % 2 === 0 ? mount.trailColor : mount.trailColor2;
    if (kind === 'rainbow') col = rainbowPal[(Math.random() * rainbowPal.length) | 0];
    const spreadX = (Math.random() - 0.5) * 28 - facingX * 14;
    const isSpark = kind === 'fire' || kind === 'lightning' || kind === 'blossom';
    FX.push({
      k: isSpark ? 'p' : 'dust',
      x: x + spreadX,
      y: feetY - 2 + (Math.random() - 0.5) * 6,
      vx: -facingX * (34 + Math.random() * 44) + (Math.random() - 0.5) * 20,
      vy: -(16 + Math.random() * 30),
      c: col,
      r: isSpark ? (2.6 + Math.random() * 2.0) : (3.6 + Math.random() * 2.2),
      life: 0.36 + Math.random() * 0.16,
      m: 0.52,
    });
  }

  // Extra lightning arc spark or subtle shock ring for top-tier beasts
  if (kind === 'lightning' || kind === 'fire' || kind === 'rainbow') {
    FX.push({
      k: 'wind_ring',
      x: x - facingX * 10,
      y: feetY,
      r: 20,
      c: mount.trailColor,
      life: 0.24,
      m: 0.24,
    });
  }
}

function emitBirdDownstrokeFX(FX, mount, x, bodyY, facingX) {
  if (!FX) return;
  // Translucent wind-wave ring under wings
  FX.push({
    k: 'wind_ring',
    x: x - facingX * 4,
    y: bodyY + 12,
    r: 36,
    c: mount.trailColor2 || '#e0f7fa',
    life: 0.38,
    m: 0.38,
  });
  // 2-3 glowing feathers drifting behind
  const featherCount = 2 + ((Math.random() * 2) | 0);
  for (let i = 0; i < featherCount; i++) {
    FX.push({
      k: 'leaf',
      x: x - facingX * (12 + Math.random() * 14) + (Math.random() - 0.5) * 16,
      y: bodyY + (Math.random() - 0.5) * 14,
      vx: -facingX * (28 + Math.random() * 34),
      vy: 14 + Math.random() * 20,
      rot: Math.random() * Math.PI * 2,
      c: i === 0 ? mount.trailColor : mount.trailColor2,
      life: 0.55 + Math.random() * 0.22,
      m: 0.75,
    });
  }
}

function emitDragonTailFX(FX, mount, x, bodyY, facingX, tailWaveY, moving) {
  if (!FX) return;
  const tailX = x - facingX * (mount.drawW * 0.42);
  const tailY = bodyY + tailWaveY;
  // Golden cloud puff + gold-dust sparkle
  FX.push({
    k: 'dust',
    x: tailX + (Math.random() - 0.5) * 10,
    y: tailY + (Math.random() - 0.5) * 8,
    vx: -facingX * (moving ? 42 : 16) + (Math.random() - 0.5) * 12,
    vy: (Math.random() - 0.5) * 10,
    c: 'rgba(255, 241, 168, 0.62)',
    r: 4.8 + Math.random() * 2.2,
    life: 0.52,
    m: 0.52,
  });
  FX.push({
    k: 'p',
    x: tailX + (Math.random() - 0.5) * 16,
    y: tailY + (Math.random() - 0.5) * 12,
    vx: -facingX * (moving ? 54 : 20),
    vy: -8 + (Math.random() - 0.5) * 16,
    c: Math.random() < 0.5 ? mount.trailColor : mount.trailColor2,
    r: 2.8 + Math.random() * 1.6,
    life: 0.48,
    m: 0.48,
  });
}

/**
 * Advances the mount's biological animation state and computes elastic-lagged rider offsets.
 * @param {object} state - state created by createMountAnimState()
 * @param {object} mount - entry from MOUNTS
 * @param {object} opts - { dt, moving, speedRatio, facingX, moveDx, moveDy, x, feetY, FX }
 */
export function stepMountAnim(state, mount, opts) {
  if (!state || !mount) return state;
  const dt = Math.min(0.05, Math.max(0.001, opts.dt || 0.016));
  const moving = !!opts.moving;
  const speedRatio = moving ? Math.min(1.8, Math.max(0.45, opts.speedRatio || 1)) : 0;
  const facingX = (opts.facingX || 1) < 0 ? -1 : 1;
  const moveDy = opts.moveDy || 0;
  const x = opts.x || 0;
  const feetY = opts.feetY || 0;
  const FX = opts.FX || null;

  if (state.mountId !== mount.id) {
    resetMountAnimState(state, mount.id);
    state.seatOffsetX = (mount.seatOffsetX || 0) * facingX;
    state.seatOffsetY = (mount.seatOffsetY || -20) - (mount.altitude || 0);
  }

  state.time += dt;
  state.facingX = facingX;
  const group = getMountGroup(mount);

  let targetSeatX = (mount.seatOffsetX || 0) * facingX;
  let targetSeatY = (mount.seatOffsetY || -20);
  let targetSeatTilt = 0;

  if (group === 'ground') {
    state.altitude = 0;
    if (moving) {
      // Gallop cycle frequency scales smoothly with actual speedRatio
      const freq = 7.6 + speedRatio * 4.4;
      state.phase += dt * freq;
      const s = Math.sin(state.phase);
      const c = Math.cos(state.phase);

      // 4-frame gallop sheet synced to phase (0..3)
      const cyclePos = ((state.phase / (Math.PI * 2)) % 1 + 1) % 1;
      state.prevFrame = state.frame;
      state.frame = Math.floor(cyclePos * 4) % 4;

      // Gallop bounce: 8..12px peak
      const amp = 8.5 + Math.min(3.5, speedRatio * 2.6);
      state.bounceY = -Math.abs(s) * amp;

      // Pitch tilt: nose up on leap, dip on landing
      state.pitch = c * 0.095 * facingX;

      // Squash & Stretch right on hoof impact (when |sin| is near 0)
      const nearGround = Math.max(0, 1 - Math.abs(s) / 0.28);
      state.squashY = 1 - nearGround * 0.08 + (1 - nearGround) * 0.03;
      state.squashX = 1 + nearGround * 0.07 - (1 - nearGround) * 0.025;

      // Hoof/paw particle burst right when sin(phase) crosses 0!
      if ((state.prevSin > 0 && s <= 0) || (state.prevSin < 0 && s >= 0)) {
        emitHoofBurst(FX, mount, x, feetY, facingX);
      }
      state.prevSin = s;

      targetSeatY = (mount.seatOffsetY || -22) + state.bounceY;
      targetSeatTilt = state.pitch * 0.72;
    } else {
      // Idle: subtle chest breathing anchored at feet
      const breath = Math.sin(state.time * 3.1);
      state.frame = 0;
      state.bounceY = 0;
      state.pitch = 0;
      state.squashY = 1 + breath * 0.028;
      state.squashX = 1 - breath * 0.02;
      state.prevSin = 0;

      targetSeatY = (mount.seatOffsetY || -22) - breath * 1.4;
      targetSeatTilt = 0;
    }
  } else if (group === 'bird') {
    const baseAlt = mount.altitude || 26;
    // Continuous wing-flap both when idle (gentle hover) and moving (fast flight)
    const flapFps = moving ? (7.4 + speedRatio * 3.4) : 4.4;
    state.phase += dt * flapFps;
    state.prevFrame = state.frame;
    state.frame = Math.floor(state.phase) % 4;

    // Trigger downstroke lift + wind-wave + glowing feathers right on Frame 2 (downstroke)
    if (state.frame === 2 && state.prevFrame !== 2) {
      state.downstrokeLift = moving ? 9.5 : 6.5;
      const bodyY = feetY - baseAlt - state.downstrokeLift - mount.drawH * 0.35;
      emitBirdDownstrokeFX(FX, mount, x, bodyY, facingX);
    }
    // Smooth exponential decay of lift impulse
    state.downstrokeLift *= Math.exp(-dt * 5.2);

    const hoverWave = Math.sin(state.time * (moving ? 5.0 : 2.8)) * (moving ? 3.2 : 4.5);
    state.altitude = baseAlt + hoverWave + state.downstrokeLift;
    state.bounceY = -(hoverWave + state.downstrokeLift);

    // Forward glide tilt when flying fast + subtle vertical climb/dive pitch
    const glideTilt = moving ? (0.085 * facingX + moveDy * 0.12 * facingX) : Math.sin(state.time * 2.2) * 0.025;
    state.pitch = glideTilt;
    state.squashX = 1;
    state.squashY = 1;

    targetSeatY = (mount.seatOffsetY || -21) - state.altitude;
    targetSeatTilt = state.pitch * 0.65;
  } else if (group === 'dragon') {
    const baseAlt = mount.altitude || 32;
    const freq = moving ? (5.4 + speedRatio * 2.2) : 3.2;
    state.phase += dt * freq;

    const hoverWave = Math.sin(state.phase * 0.55) * (moving ? 5.5 : 4.5);
    state.altitude = baseAlt + hoverWave;
    state.bounceY = -hoverWave;
    state.pitch = moving ? (moveDy * 0.12 * facingX) : 0;
    state.squashX = 1;
    state.squashY = 1;

    // Saddle sits around mid-front body (progress ~ 0.32)
    const amp = moving ? (10.5 + speedRatio * 3.8) : 7.5;
    const saddleWave = Math.sin(state.phase - 0.32 * 5.2) * (amp * 0.42);
    const tailWave = Math.sin(state.phase - 1.0 * 5.2) * amp;

    state.fxTimer -= dt;
    if (state.fxTimer <= 0) {
      state.fxTimer = moving ? 0.06 : 0.13;
      const bodyY = feetY - state.altitude - mount.drawH * 0.36;
      emitDragonTailFX(FX, mount, x, bodyY, facingX, tailWave, moving);
    }

    targetSeatY = (mount.seatOffsetY || -22) - state.altitude + saddleWave;
    targetSeatTilt = Math.cos(state.phase - 0.32 * 5.2) * 0.055 * facingX;
  } else if (group === 'sword') {
    const baseAlt = mount.altitude || 26;
    const hoverWave = Math.sin(state.time * (moving ? 4.4 : 2.8)) * (moving ? 3.5 : 6.0);
    state.altitude = baseAlt + hoverWave;
    state.bounceY = -hoverWave;

    // Banking tilt into movement direction
    const targetPitch = moving
      ? (0.11 * facingX + moveDy * 0.18 * facingX)
      : Math.sin(state.time * 2.0) * 0.03;
    state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 12);
    state.hiltFlash = moving ? (0.55 + Math.sin(state.time * 16) * 0.45) : (0.2 + Math.sin(state.time * 4) * 0.15);
    state.squashX = 1;
    state.squashY = 1;

    // Record curved glowing sword-beam ribbon history
    const bladeY = feetY - state.altitude - mount.drawH * 0.32;
    const tailPtX = x - facingX * (mount.drawW * 0.36);
    const tailPtY = bladeY + 2;

    if (moving) {
      const last = state.trailHistory[0];
      if (!last || Math.hypot(tailPtX - last.x, tailPtY - last.y) > 4.5) {
        state.trailHistory.unshift({ x: tailPtX, y: tailPtY, life: 0.42, maxLife: 0.42 });
        if (state.trailHistory.length > SWORD_TRAIL_MAX) state.trailHistory.pop();
      }
    }
    for (let i = state.trailHistory.length - 1; i >= 0; i--) {
      state.trailHistory[i].life -= dt;
      if (state.trailHistory[i].life <= 0) state.trailHistory.splice(i, 1);
    }

    // Subtle sword-qi sparks
    state.fxTimer -= dt;
    if (state.fxTimer <= 0 && FX) {
      state.fxTimer = moving ? 0.055 : 0.16;
      FX.push({
        k: 'p',
        x: tailPtX + (Math.random() - 0.5) * 10,
        y: tailPtY + (Math.random() - 0.5) * 8,
        vx: -facingX * (moving ? 68 : 14),
        vy: (Math.random() - 0.5) * 14,
        c: Math.random() < 0.6 ? mount.trailColor : mount.trailColor2,
        r: moving ? 3.2 : 2.2,
        life: 0.34,
        m: 0.34,
      });
    }

    targetSeatY = (mount.seatOffsetY || -12) - state.altitude;
    targetSeatTilt = state.pitch * 0.45;
  }

  // Elastic ~0.04s lag for Rider Sync (feels grounded and physically attached!)
  const lagAlpha = 1 - Math.exp(-dt / RIDER_LAG_TAU);
  state.seatOffsetX += (targetSeatX - state.seatOffsetX) * lagAlpha;
  state.seatOffsetY += (targetSeatY - state.seatOffsetY) * lagAlpha;
  state.seatTilt += (targetSeatTilt - state.seatTilt) * lagAlpha;

  return state;
}

/**
 * Draws the Dynamic Ground Shadow that shrinks and fades with altitude/jump height.
 */
function drawDynamicMountShadow(ctx, x, feetY, mount, state) {
  const height = Math.max(0, (state.altitude || 0) + Math.max(0, -(state.bounceY || 0)));
  // Smooth scale from 1.0 at ground down to 0.52 at high altitude
  const scale = Math.max(0.50, 1 - height * 0.010);
  const alpha = Math.max(0.18, 0.38 - height * 0.0040);
  const rx = Math.max(14, (mount.drawW * 0.36) * scale);
  const ry = Math.max(6, (mount.type === 'flying' ? 10.5 : 12.0) * scale);

  // Soft solid radialGradient elliptical shadow (ZERO hollow ring, ZERO harsh border!)
  ctx.save();
  ctx.translate(x, feetY + 2);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  grad.addColorStop(0, `rgba(10, 14, 22, ${alpha.toFixed(3)})`);
  grad.addColorStop(0.56, `rgba(10, 14, 22, ${(alpha * 0.62).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the rotating luminous Formation Ring (Trận Pháp) for the Flying Sword.
 */
function drawSwordFormationRing(ctx, x, y, time, mount, moving) {
  ctx.save();
  ctx.translate(x, y + 6);
  ctx.scale(1, 0.36);

  const col1 = mount.trailColor || '#26c6da';
  const col2 = mount.trailColor2 || '#ffd54a';
  const rad = moving ? 44 : 40;

  // Outer rotating dashed rune ring
  ctx.save();
  ctx.rotate(time * (moving ? 2.8 : 1.4));
  ctx.strokeStyle = col1;
  ctx.globalAlpha = moving ? 0.72 : 0.56;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([12, 6, 4, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Inner counter-rotating golden hexagram
  ctx.save();
  ctx.rotate(-time * (moving ? 2.1 : 1.0));
  ctx.strokeStyle = col2;
  ctx.globalAlpha = moving ? 0.65 : 0.45;
  ctx.lineWidth = 1.6;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + (tri * Math.PI) / 3;
      const px = Math.cos(a) * (rad * 0.74);
      const py = Math.sin(a) * (rad * 0.74);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Draws the curved glowing Sword-Beam Ribbon Trail from state.trailHistory.
 */
function drawSwordRibbonTrail(ctx, state, mount) {
  const pts = state.trailHistory;
  if (!pts || pts.length < 2) return;
  const col1 = mount.trailColor || '#26c6da';
  const col2 = mount.trailColor2 || '#ffd54a';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const t = Math.max(0, p0.life / p0.maxLife);
    // Outer cyan glow ribbon
    ctx.strokeStyle = col1;
    ctx.globalAlpha = t * 0.55;
    ctx.lineWidth = Math.max(1.5, t * 14);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    // Inner bright golden core
    ctx.strokeStyle = col2;
    ctx.globalAlpha = t * 0.8;
    ctx.lineWidth = Math.max(1, t * 5.2);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws clean under-belly / behind-tail clouds for flying mounts (ZERO oval blob cutting across the body!).
 */
function drawMountUnderBellyCloud(ctx, x, feetY, mount, state, dir) {
  if (!mount || mount.type !== 'flying') return;
  const alt = Math.max(12, state.altitude || mount.altitude || 26);
  const underY = feetY - alt + Math.round((mount.drawH || 80) * 0.08);
  const tailX = x - dir * Math.round((mount.drawW || 100) * 0.24);
  const drift = Math.sin(state.time * 4.5) * 2.5;
  ctx.save();
  // Soft translucent cloud wisps strictly underneath belly & trailing behind tail
  const c1 = ctx.createRadialGradient(tailX, underY + drift * 0.4, 2, tailX, underY + drift * 0.4, 24);
  c1.addColorStop(0, 'rgba(255, 250, 224, 0.48)');
  c1.addColorStop(0.55, 'rgba(255, 228, 148, 0.20)');
  c1.addColorStop(1, 'rgba(255, 228, 148, 0)');
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.ellipse(tailX, underY + drift * 0.4, 24, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const c2 = ctx.createRadialGradient(x - dir * 6, underY + 5 - drift * 0.3, 2, x - dir * 6, underY + 5 - drift * 0.3, 20);
  c2.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
  c2.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = c2;
  ctx.beginPath();
  ctx.ellipse(x - dir * 6, underY + 5 - drift * 0.3, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the animated mount + dynamic ground shadow + special group VFX.
 * Returns { riderX, riderFeetY, riderTilt } for immediate Rider Sync!
 * Optionally calls `underMountHook(ctx, x, feetY)` right after ground shadow so
 * ground Spirit Rings / Cultivation Aura sit STRICTLY BELOW THE MOUNT (never on its back!).
 */
export function drawAnimatedMount(ctx, mount, state, x, feetY, facingX, moving = false, underMountHook = null) {
  const dir = facingX < 0 ? -1 : 1;
  const group = getMountGroup(mount);

  // Layer 1A: Dynamic Ground Shadow (strictly on ground beneath mount)
  drawDynamicMountShadow(ctx, x, feetY, mount, state);

  // Layer 1B: Optional ground-level Spirit Rings / Aura drawn UNDERNEATH the mount body!
  if (typeof underMountHook === 'function') {
    underMountHook(ctx, x, feetY);
  }

  // Layer 2A: Clean under-belly / behind-tail cloud wisps for flying mounts (NO belly-cutting flat oval!)
  drawMountUnderBellyCloud(ctx, x, feetY, mount, state, dir);

  // Layer 2B: Draw Mount according to its biological animation group (all normalized to face RIGHT +1!)
  if (group === 'ground') {
    const sheetKey = mount.animSheet;
    const rawSheet = sheetKey ? assets.getImage(sheetKey) : null;
    const rawStatic = assets.getImage(mount.sprite);
    const sheetImg = rawSheet ? getNormalizedMountImage(rawSheet, getMountNativeFacing(sheetKey), 4) : null;
    const staticImg = rawStatic ? getNormalizedMountImage(rawStatic, getMountNativeFacing(mount.sprite), 1) : null;
    const flipX = dir < 0;

    // Anchor at feet so squash/stretch and breathing plant cleanly on the ground!
    const anchorY = feetY + (state.bounceY || 0) + 4;
    ctx.save();
    ctx.translate(x, anchorY);
    if (state.pitch) ctx.rotate(state.pitch);
    ctx.scale(flipX ? -state.squashX : state.squashX, state.squashY);

    if (sheetImg) {
      const fw = (sheetImg.naturalWidth || sheetImg.width) / 4;
      const fh = sheetImg.naturalHeight || sheetImg.height;
      const frameIdx = moving ? (state.frame % 4) : 0;
      ctx.drawImage(sheetImg, frameIdx * fw, 0, fw, fh, -mount.drawW / 2, -mount.drawH, mount.drawW, mount.drawH);
    } else if (staticImg) {
      ctx.drawImage(staticImg, -mount.drawW / 2, -mount.drawH, mount.drawW, mount.drawH);
    }
    ctx.restore();
  } else if (group === 'bird') {
    const sheetKey = mount.animSheet;
    const rawSheet = sheetKey ? assets.getImage(sheetKey) : null;
    const rawStatic = assets.getImage(mount.sprite);
    const sheetImg = rawSheet ? getNormalizedMountImage(rawSheet, getMountNativeFacing(sheetKey), 4) : null;
    const staticImg = rawStatic ? getNormalizedMountImage(rawStatic, getMountNativeFacing(mount.sprite), 1) : null;
    const flipX = dir < 0;

    const centerY = feetY - (state.altitude || 26) - mount.drawH * 0.36;
    ctx.save();
    ctx.translate(x, centerY);
    if (state.pitch) ctx.rotate(state.pitch);
    if (flipX) ctx.scale(-1, 1);

    if (sheetImg) {
      const fw = (sheetImg.naturalWidth || sheetImg.width) / 4;
      const fh = sheetImg.naturalHeight || sheetImg.height;
      const frameIdx = state.frame % 4;
      ctx.drawImage(sheetImg, frameIdx * fw, 0, fw, fh, -mount.drawW / 2, -mount.drawH / 2, mount.drawW, mount.drawH);
    } else if (staticImg) {
      ctx.drawImage(staticImg, -mount.drawW / 2, -mount.drawH / 2, mount.drawW, mount.drawH);
    }
    ctx.restore();
  } else if (group === 'dragon') {
    // 22-Strip Sine-Wave Mesh Deformation directly on ctx.drawImage (zero Canvas allocation)
    const rawImg = assets.getImage(mount.sprite);
    const img = rawImg ? getNormalizedMountImage(rawImg, getMountNativeFacing(mount.sprite), 1) : null;
    const flipX = dir < 0;
    const centerY = feetY - (state.altitude || 32) - mount.drawH * 0.36;

    if (img) {
      const sw = (img.naturalWidth || img.width) / DRAGON_STRIPS;
      const sh = img.naturalHeight || img.height;
      const dw = mount.drawW / DRAGON_STRIPS;
      const dh = mount.drawH;
      const amp = moving ? 12.5 : 7.5;

      ctx.save();
      ctx.translate(x, centerY);
      if (state.pitch) ctx.rotate(state.pitch);
      if (flipX) ctx.scale(-1, 1);

      for (let i = 0; i < DRAGON_STRIPS; i++) {
        // Dragon sprite normalized to face RIGHT (+1): head at right (i = N-1, progress = 0), tail at left (i = 0, progress = 1)
        const progress = 1 - i / (DRAGON_STRIPS - 1);
        const waveAmp = amp * (0.14 + 0.86 * Math.pow(progress, 1.15));
        const offsetY = Math.sin(state.phase - progress * 5.2) * waveAmp;

        const sx = i * sw;
        const dx = -mount.drawW / 2 + i * dw;
        // +0.8px overlap prevents any subpixel seams between strips
        ctx.drawImage(img, sx, 0, sw, sh, dx, -dh / 2 + offsetY, dw + 0.8, dh);
      }
      ctx.restore();
    }
  } else if (group === 'sword') {
    const centerY = feetY - (state.altitude || 26) - mount.drawH * 0.32;

    // Draw curved glowing sword-beam ribbon behind blade
    drawSwordRibbonTrail(ctx, state, mount);

    // Draw rotating Trận Pháp rune ring around blade
    drawSwordFormationRing(ctx, x, centerY, state.time, mount, moving);

    const rawImg = assets.getImage(mount.sprite);
    const img = rawImg ? getNormalizedMountImage(rawImg, getMountNativeFacing(mount.sprite), 1) : null;
    const flipX = dir < 0;
    ctx.save();
    ctx.translate(x, centerY);
    if (state.pitch) ctx.rotate(state.pitch);
    if (flipX) ctx.scale(-1, 1);

    if (img) {
      ctx.drawImage(img, -mount.drawW / 2, -mount.drawH / 2, mount.drawW, mount.drawH);
    }

    // Hilt flash flare when flying
    if (state.hiltFlash > 0.25) {
      const hiltX = -mount.drawW * 0.26;
      const flashR = 8 + state.hiltFlash * 7;
      const grad = ctx.createRadialGradient(hiltX, 0, 1, hiltX, 0, flashR);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(0.45, mount.trailColor2 || '#ffd54a');
      grad.addColorStop(1, 'rgba(38, 198, 218, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hiltX, 0, flashR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    riderX: x + state.seatOffsetX,
    riderFeetY: feetY + state.seatOffsetY,
    riderTilt: state.seatTilt,
  };
}
