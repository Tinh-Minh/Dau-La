// ============================================================================
// CENTERED 2.5D SPIRIT RINGS (BACK/FRONT ARC) & REFINED RISING STREAK AURA
// (v2.8.1 — PURE thin rising light streaks & floating sparks ONLY:
//           ZERO giant yellow oval glow, ZERO flat-bottomed dense flame blocks,
//           ZERO dashed circles, ZERO floating '+' crosses!)
//
// Features:
//   1. `DEFAULT_VISIBILITY_PREFS` & `normalizeVisibilityPrefs`:
//      Independent + Master toggles for Realm, Spirit Rings, Aura & Level.
//   2. Centered 2.5D Isometric Spirit Rings (`offsetX === 0`, `ry = rx * 0.34`):
//      - `drawSpiritRingsBack`  (PI -> 2*PI) rendered BEHIND hero body
//      - `drawSpiritRingsFront` (0  -> PI)   rendered IN FRONT of hero legs
//   3. Airy Rising Light Streaks & Floating Sparks (`cultivationAuraSystem`):
//      - Keeps surrounding grass/terrain 100% crystal clear (no radial haze!)
//      - Thin vertical streaks (1.0px - 2.2px) with soft bottom-fading tail
//      - Delicate rising spirit motes (1.5px - 3.0px) skirting the silhouette
//        so the hero's face & outfit remain crisp and unobstructed
//      - Distinct realm progression from Luyện Khí -> Thần Cảnh & Layer 1 -> 9
// ============================================================================

import { TIER_COLORS, TIER_STROKE } from '../config/constants.js';
import { isTabHidden, VFX_HARD_CAPS } from '../core/tabLifecycleManager.js';

let _auraBudgetFrameNow = -1;
let _auraFrameSparksDrawn = 0;

export const DEFAULT_VISIBILITY_PREFS = Object.freeze({
  showRealm: true,
  showSpiritRings: true,
  showAura: true,
  showLevel: true,
});

export function normalizeVisibilityPrefs(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_VISIBILITY_PREFS };
  }
  return {
    showRealm: raw.showRealm !== false,
    showSpiritRings: raw.showSpiritRings !== false,
    showAura: raw.showAura !== false,
    showLevel: raw.showLevel !== false,
  };
}

export function areAllVisibilityHidden(prefs) {
  const p = normalizeVisibilityPrefs(prefs);
  return !p.showRealm && !p.showSpiritRings && !p.showAura && !p.showLevel;
}

// ============================================================================
// REALM-TIERED RISING STREAK & SPARK PROFILES (12 Realms x 9 Layers)
// ============================================================================
const REALM_AURA_PROFILES = [
  // 0: Luyện Khí (Lv 1–9) — Few slow ivory-white thin streaks
  {
    key: 'luyen_khi',
    label: 'Luyện Khí',
    wispColor: '#F8FAFC',
    accentColor: '#E2E8F0',
    sparkColor: '#FFFFFF',
    wispCount: 4,
    sparkCount: 2,
    heightPx: 44,
    speed: 0.72,
    minWidth: 1.0,
    maxWidth: 1.35,
    minAlpha: 0.42,
    maxAlpha: 0.56,
    intensity: 0.42,
    ultraInstinct: false,
  },
  // 1: Trúc Cơ (Lv 10–18) — Delicate sky-cyan thin streaks
  {
    key: 'truc_co',
    label: 'Trúc Cơ',
    wispColor: '#BAE6FD',
    accentColor: '#38BDF8',
    sparkColor: '#E0F2FE',
    wispCount: 6,
    sparkCount: 3,
    heightPx: 52,
    speed: 0.90,
    minWidth: 1.05,
    maxWidth: 1.5,
    minAlpha: 0.45,
    maxAlpha: 0.64,
    intensity: 0.54,
    ultraInstinct: false,
  },
  // 2: Kim Đan (Lv 19–27) — Warm golden thin streaks
  {
    key: 'kim_dan',
    label: 'Kim Đan',
    wispColor: '#FDE047',
    accentColor: '#F59E0B',
    sparkColor: '#FFFBEB',
    wispCount: 8,
    sparkCount: 4,
    heightPx: 58,
    speed: 1.05,
    minWidth: 1.1,
    maxWidth: 1.65,
    minAlpha: 0.46,
    maxAlpha: 0.70,
    intensity: 0.65,
    ultraInstinct: false,
  },
  // 3: Nguyên Anh (Lv 28–36) — Ethereal violet-indigo thin streaks
  {
    key: 'nguyen_anh',
    label: 'Nguyên Anh',
    wispColor: '#C084FC',
    accentColor: '#818CF8',
    sparkColor: '#F3E8FF',
    wispCount: 10,
    sparkCount: 5,
    heightPx: 65,
    speed: 1.18,
    minWidth: 1.1,
    maxWidth: 1.75,
    minAlpha: 0.48,
    maxAlpha: 0.74,
    intensity: 0.74,
    ultraInstinct: false,
  },
  // 4–5: Hóa Thần / Luyện Hư (Lv 37–54) — Silver-white & glacial ice-blue thin streaks
  {
    key: 'hoa_than_luyen_hu',
    label: 'Hóa Thần · Luyện Hư',
    wispColor: '#F0F9FF',
    accentColor: '#38BDF8',
    sparkColor: '#FFFFFF',
    wispCount: 12,
    sparkCount: 6,
    heightPx: 72,
    speed: 1.32,
    minWidth: 1.15,
    maxWidth: 1.9,
    minAlpha: 0.48,
    maxAlpha: 0.78,
    intensity: 0.83,
    ultraInstinct: true,
  },
  // 6–7: Hợp Thể / Đại Thừa (Lv 55–72) — Imperial gold & bright white thin streaks
  {
    key: 'hop_the_dai_thua',
    label: 'Hợp Thể · Đại Thừa',
    wispColor: '#FEF08A',
    accentColor: '#FFFFFF',
    sparkColor: '#FFFBEB',
    wispCount: 14,
    sparkCount: 7,
    heightPx: 78,
    speed: 1.45,
    minWidth: 1.2,
    maxWidth: 2.05,
    minAlpha: 0.50,
    maxAlpha: 0.82,
    intensity: 0.91,
    ultraInstinct: true,
  },
  // 8+: Độ Kiếp / Chân Tiên / Đại La / Thần Cảnh (Lv 73–108 / Ascended) — Graceful Gold & Silver-White Streaks
  {
    key: 'do_kiep_than_canh',
    label: 'Độ Kiếp · Tiên Thần (Kim Ngân Tinh Quang)',
    wispColor: '#FCD34D',
    accentColor: '#FFFFFF',
    sparkColor: '#E0F2FE',
    wispCount: 16,
    sparkCount: 8,
    heightPx: 86,
    speed: 1.60,
    minWidth: 1.2,
    maxWidth: 2.2,
    minAlpha: 0.50,
    maxAlpha: 0.85,
    intensity: 1.0,
    ultraInstinct: true,
  },
];

/**
 * Resolve exact Rising Streak Aura profile based on player level (`1..112`, 16 realms × 7 layers) & ascended status.
 * Scales smoothly from Layer 1 -> Layer 7 inside every realm with ZERO oval haze or dense flame mass!
 */
export function getCultivationAuraProfile(lv = 1, ascended = false) {
  const safeLv = Math.max(1, Math.min(112, Number(lv) || 1));
  const realmIdx = Math.floor((safeLv - 1) / 7); // 0..15
  const layer = ((safeLv - 1) % 7) + 1;          // 1..7
  const layerScale = 0.88 + (layer - 1) * 0.04;  // 0.88 -> 1.12 across layers 1..7

  let profIdx = 0;
  if (ascended || realmIdx >= 9) profIdx = 6;
  else if (realmIdx >= 7) profIdx = 5;
  else if (realmIdx >= 5) profIdx = 4;
  else if (realmIdx >= 3) profIdx = 3;
  else profIdx = Math.min(3, realmIdx);

  const base = REALM_AURA_PROFILES[profIdx];
  return {
    ...base,
    realmIdx,
    layer,
    wispCount: Math.max(3, Math.round(base.wispCount * layerScale)),
    sparkCount: Math.max(2, Math.round(base.sparkCount * layerScale)),
    heightPx: Math.round(base.heightPx * layerScale),
    intensity: Math.min(1.0, +(base.intensity * layerScale).toFixed(3)),
    hasEnvelopeGlow: false,
    hasSolidFlameMass: false,
  };
}

/**
 * Shared thin rising streak + floating spark emitter (pure lines & tiny motes, ZERO oval haze!).
 * - `layer === 'back'`: draws behind the character torso (evenly fanned around silhouette).
 * - `layer === 'front'`: draws in front, skirting the left/right edges so hero face & torso stay unobstructed!
 */
function drawRisingStreaksAndSparks(ctx, x, feetY, lv, now, { ascended = false, scale = 1.0, showAura = true } = {}, layer = 'front') {
  if (!showAura || isTabHidden()) return false;
  if (now !== _auraBudgetFrameNow) {
    _auraBudgetFrameNow = now;
    _auraFrameSparksDrawn = 0;
  }
  const prof = getCultivationAuraProfile(lv, ascended);
  const h = prof.heightPx * scale;
  const isBack = layer === 'back';

  // Split total wisps cleanly between back & front so streaks feel genuinely 3D around the hero without clumping
  const backCount = Math.ceil(prof.wispCount * 0.5);
  const startIdx = isBack ? 0 : backCount;
  const endIdx = isBack ? backCount : prof.wispCount;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (let i = startIdx; i < endIdx; i++) {
    const seed = i * 2.3999632 + (isBack ? 0.37 : 1.73);
    const speedJitter = 0.76 + (i % 4) * 0.11;
    const cycle = ((now * prof.speed * speedJitter + seed) % 1 + 1) % 1;

    // Distribute streaks cleanly around the character so they never merge into a solid wall behind the back
    const side = (i % 2 === 0) ? 1 : -1;
    const radialSlot = ((i * 37) % 100) / 100; // deterministic 0..0.99
    // Front streaks stay strictly outside the central face/chest zone (12px..28px)
    const minOff = isBack ? 7 : 12;
    const maxOff = isBack ? 27 : 29;
    const lane = side * (minOff + radialSlot * (maxOff - minOff)) * scale;
    const sway = Math.sin(now * 2.6 + seed * 2.3) * 1.8 * scale;

    const sx = x + lane + sway;
    const startY = feetY - (4 + (i % 3) * 5) * scale;
    const tipY = startY - cycle * h * 1.06;
    const streakLen = (11 + prof.intensity * 10 + (i % 3) * 3.2) * scale * (0.65 + (1 - cycle) * 0.4);
    const tailY = Math.min(feetY, tipY + streakLen);

    // Smooth fade-in from ground & graceful fade-out near top
    const env = Math.sin(cycle * Math.PI);
    const peakAlpha = prof.minAlpha + (prof.maxAlpha - prof.minAlpha) * (0.55 + 0.45 * (i % 2));
    const alpha = Math.max(0, Math.min(0.85, env * peakAlpha * (isBack ? 0.86 : 1.0)));
    if (alpha <= 0.02) continue;

    const col = (i % 3 === 0)
      ? prof.sparkColor
      : (i % 2 === 0 ? prof.wispColor : prof.accentColor);

    // Thin streak (strictly 1.0px - 2.2px) with smooth bottom-fading gradient tail
    const grad = ctx.createLinearGradient(sx, tipY, sx, tailY);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.24, col);
    grad.addColorStop(0.65, col);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    const lineW = (prof.minWidth + ((i % 3) / 2) * (prof.maxWidth - prof.minWidth)) * scale;
    ctx.strokeStyle = grad;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1.0 * scale, Math.min(2.2 * scale, lineW));
    ctx.beginPath();
    ctx.moveTo(sx, tailY);
    ctx.lineTo(sx, tipY);
    ctx.stroke();
  }

  // Delicate floating spirit sparks (1.5px - 3.0px diameter => 0.75px - 1.5px radius), skirting silhouette
  const backSparks = Math.ceil(prof.sparkCount * 0.45);
  const sStart = isBack ? 0 : backSparks;
  const sEnd = isBack ? backSparks : prof.sparkCount;

  for (let s = sStart; s < sEnd; s++) {
    if (_auraFrameSparksDrawn >= VFX_HARD_CAPS.auraSparks) break;
    const seed = s * 3.14159 + (isBack ? 0.8 : 2.1);
    const cycle = ((now * prof.speed * (0.52 + (s % 3) * 0.12) + seed) % 1 + 1) % 1;
    const side = (s % 2 === 0) ? 1 : -1;
    const radFrac = ((s * 53 + 17) % 100) / 100;
    const minOff = isBack ? 9 : 14;
    const maxOff = 30;
    const px = x + side * (minOff + radFrac * (maxOff - minOff)) * scale + Math.sin(now * 3.2 + seed) * 2.4 * scale;
    const py = feetY - 6 * scale - cycle * h * 1.12;
    const env = Math.sin(cycle * Math.PI);
    const alpha = Math.max(0, Math.min(0.85, env * (0.48 + prof.intensity * 0.36)));
    if (alpha <= 0.02) continue;

    const r = (0.75 + ((s % 3) * 0.28) + prof.intensity * 0.18) * scale; // 1.5px - 3.0px diameter
    ctx.fillStyle = (s % 2 === 0) ? prof.sparkColor : prof.wispColor;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.75 * scale, Math.min(1.5 * scale, r)), 0, Math.PI * 2);
    ctx.fill();
    _auraFrameSparksDrawn += 1;
  }

  ctx.restore();
  return true;
}

/**
 * LAYER A (BEFORE HERO): Back thin rising streaks & floating sparks (ZERO oval haze, ZERO solid flames).
 */
export function drawCultivationAuraBack(ctx, x, feetY, lv, now = 0, opts = {}) {
  return drawRisingStreaksAndSparks(ctx, x, feetY, lv, now, opts, 'back');
}

/**
 * LAYER B (AFTER HERO): Front thin rising streaks & floating sparks skirting the hero silhouette.
 */
export function drawCultivationAuraFront(ctx, x, feetY, lv, now = 0, opts = {}) {
  return drawRisingStreaksAndSparks(ctx, x, feetY, lv, now, opts, 'front');
}

// ============================================================================
// CENTERED 2.5D ISOMETRIC SPIRIT RINGS (BACK-ARC BEFORE HERO / FRONT-ARC AFTER)
// ============================================================================
export const SPIRIT_RING_PERSPECTIVE_RATIO = 0.28;

export function computeSpiritRingGeometry(screenX, footY, ringIndex, now = 0, scale = 1.0) {
  // Grounded concentric rings around the feet/ankles (max heightOff ~14px even at 7 rings!)
  // NEVER stacks up over the hero's chest/face and NEVER merges into a bright white bowl!
  const rx = (20 + ringIndex * 3.1) * scale;
  const ry = +(rx * SPIRIT_RING_PERSPECTIVE_RATIO).toFixed(2);
  const floatOff = Math.sin(now * 2.1 + ringIndex * 1.15) * 0.9 * scale;
  const heightOff = (1.5 + ringIndex * 2.1) * scale;
  return {
    cx: screenX, // Strictly locked to entity horizontal center (offsetX === 0!)
    cy: footY - heightOff + floatOff,
    rx,
    ry,
  };
}

function drawSpiritRingHalf(ctx, rings, screenX, footY, now, isFront, scale = 1.0) {
  if (!Array.isArray(rings) || rings.length === 0) return 0;
  let drawn = 0;
  const startA = isFront ? 0 : Math.PI;
  const endA = isFront ? Math.PI : Math.PI * 2;

  for (let i = 0; i < Math.min(7, rings.length); i++) {
    const r = rings[i];
    if (!r) continue;
    drawn += 1;
    const tier = Math.max(0, Math.min(TIER_COLORS.length - 1, Number(r.tier) || 0));
    const col = TIER_COLORS[tier] || '#ff3355';
    const str = TIER_STROKE[tier] || col;
    const g = computeSpiritRingGeometry(screenX, footY, i, now, scale);

    ctx.save();
    // Delicate translucent outer rim (ZERO shadowBlur — crystal clear at 60 FPS!)
    ctx.strokeStyle = str;
    ctx.globalAlpha = isFront ? 0.16 : 0.14;
    ctx.lineWidth = 3.0 * scale;
    ctx.beginPath();
    ctx.ellipse(g.cx, g.cy, g.rx, g.ry, 0, startA, endA);
    ctx.stroke();

    // Razor-crisp thin inner luminous ring (front arc subtle so hero body stays 100% clear!)
    ctx.strokeStyle = col;
    ctx.globalAlpha = isFront ? 0.52 : 0.62;
    ctx.lineWidth = (tier >= 4 ? 1.8 : 1.5) * scale;
    ctx.beginPath();
    ctx.ellipse(g.cx, g.cy, g.rx, g.ry, 0, startA, endA);
    ctx.stroke();

    // Orbiting spirit pearl rendered only on the half-arc where it currently travels!
    const ang = ((now * (1.7 + i * 0.35) + i * 1.5) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const orbInFront = ang >= 0 && ang <= Math.PI;
    if (orbInFront === isFront) {
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.arc(g.cx + Math.cos(ang) * g.rx, g.cy + Math.sin(ang) * g.ry, 1.9 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  return drawn;
}

export function drawSpiritRingsBack(ctx, rings, screenX, footY, now = 0, { scale = 1.0, showSpiritRings = true } = {}) {
  if (!showSpiritRings) return 0;
  return drawSpiritRingHalf(ctx, rings, screenX, footY, now, false, scale);
}

export function drawSpiritRingsFront(ctx, rings, screenX, footY, now = 0, { scale = 1.0, showSpiritRings = true } = {}) {
  if (!showSpiritRings) return 0;
  return drawSpiritRingHalf(ctx, rings, screenX, footY, now, true, scale);
}
