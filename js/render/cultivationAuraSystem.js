// ============================================================================
// CENTERED 2.5D SPIRIT RINGS (BACK/FRONT ARC) & ULTRA INSTINCT RISING AURA
// (v2.7.0 — ZERO dashed yellow circles, ZERO floating '+' crosses!)
//
// Features:
//   1. `DEFAULT_VISIBILITY_PREFS` & `normalizeVisibilityPrefs`:
//      Independent + Master toggles for Realm, Spirit Rings, Aura & Level.
//   2. Centered 2.5D Isometric Spirit Rings (`offsetX === 0`, `ry = rx * 0.34`):
//      - `drawSpiritRingsBack`  (PI -> 2*PI) rendered BEHIND hero body
//      - `drawSpiritRingsFront` (0  -> PI)   rendered IN FRONT of hero legs
//   3. Ultra Instinct Style Rising Organic Energy Aura (`cultivationAuraSystem`):
//      - Distinct realm-by-realm progression from Luyện Khí -> Thần Cảnh
//      - Subtle layer progression (Layer 1 -> Layer 9) within every realm
//      - Soft surging heat waves + razor-sharp rising energy wisps & embers
//      - Additive `lighter` compositing, zero GC allocation (deterministic phases)
// ============================================================================

import { TIER_COLORS, TIER_STROKE } from '../config/constants.js';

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
// REALM-TIERED ULTRA INSTINCT RISING AURA PROFILES (12 Realms x 9 Layers)
// ============================================================================
const REALM_AURA_PROFILES = [
  // 0: Luyện Khí (Lv 1–9) — Delicate ivory rising mist
  {
    key: 'luyen_khi',
    label: 'Luyện Khí',
    coreColor: 'rgba(248, 250, 252, 0.20)',
    midColor: 'rgba(226, 232, 240, 0.14)',
    wispColor: '#F8FAFC',
    accentColor: '#CBD5E1',
    sparkColor: '#FFFFFF',
    wispCount: 4,
    flameCount: 3,
    heightPx: 44,
    speed: 1.0,
    intensity: 0.42,
    ultraInstinct: false,
  },
  // 1: Trúc Cơ (Lv 10–18) — Pale cyan-azure rising ribbons
  {
    key: 'truc_co',
    label: 'Trúc Cơ',
    coreColor: 'rgba(186, 230, 253, 0.28)',
    midColor: 'rgba(56, 189, 248, 0.20)',
    wispColor: '#7DD3FC',
    accentColor: '#38BDF8',
    sparkColor: '#E0F2FE',
    wispCount: 6,
    flameCount: 4,
    heightPx: 54,
    speed: 1.25,
    intensity: 0.56,
    ultraInstinct: false,
  },
  // 2: Kim Đan (Lv 19–27) — Radiant warm golden surging qi
  {
    key: 'kim_dan',
    label: 'Kim Đan',
    coreColor: 'rgba(254, 240, 138, 0.34)',
    midColor: 'rgba(245, 158, 11, 0.24)',
    wispColor: '#FDE047',
    accentColor: '#F59E0B',
    sparkColor: '#FFFBEB',
    wispCount: 8,
    flameCount: 5,
    heightPx: 62,
    speed: 1.45,
    intensity: 0.68,
    ultraInstinct: false,
  },
  // 3: Nguyên Anh (Lv 28–36) — Violet-indigo ethereal spirit fire
  {
    key: 'nguyen_anh',
    label: 'Nguyên Anh',
    coreColor: 'rgba(233, 213, 255, 0.36)',
    midColor: 'rgba(139, 92, 246, 0.28)',
    wispColor: '#C084FC',
    accentColor: '#818CF8',
    sparkColor: '#F3E8FF',
    wispCount: 10,
    flameCount: 6,
    heightPx: 70,
    speed: 1.65,
    intensity: 0.76,
    ultraInstinct: false,
  },
  // 4–5: Hóa Thần / Luyện Hư (Lv 37–54) — Ultra Instinct Sign (Silver-Ice Blue Heat Envelope!)
  {
    key: 'hoa_than_luyen_hu',
    label: 'Hóa Thần · Luyện Hư',
    coreColor: 'rgba(240, 249, 255, 0.46)',
    midColor: 'rgba(56, 189, 248, 0.34)',
    wispColor: '#E0F2FE',
    accentColor: '#38BDF8',
    sparkColor: '#FFFFFF',
    wispCount: 13,
    flameCount: 7,
    heightPx: 80,
    speed: 1.95,
    intensity: 0.85,
    ultraInstinct: true,
  },
  // 6–7: Hợp Thể / Đại Thừa (Lv 55–72) — Imperial Gold-Platinum Surging Flame
  {
    key: 'hop_the_dai_thua',
    label: 'Hợp Thể · Đại Thừa',
    coreColor: 'rgba(255, 251, 235, 0.50)',
    midColor: 'rgba(251, 191, 36, 0.38)',
    wispColor: '#FEF08A',
    accentColor: '#F59E0B',
    sparkColor: '#FFFFFF',
    wispCount: 16,
    flameCount: 8,
    heightPx: 90,
    speed: 2.2,
    intensity: 0.92,
    ultraInstinct: true,
  },
  // 8+: Độ Kiếp / Chân Tiên / Đại La Kim Tiên / Thần Cảnh (Lv 73–108 / Ascended) — Mastered Ultra Instinct!
  {
    key: 'do_kiep_than_canh',
    label: 'Độ Kiếp · Tiên Thần (Bản Năng Vô Cực)',
    coreColor: 'rgba(255, 255, 255, 0.56)',
    midColor: 'rgba(253, 224, 71, 0.40)',
    wispColor: '#FFFFFF',
    accentColor: '#FDE047',
    sparkColor: '#E0F2FE',
    wispCount: 20,
    flameCount: 10,
    heightPx: 102,
    speed: 2.55,
    intensity: 1.0,
    ultraInstinct: true,
  },
];

/**
 * Resolve exact Ultra Instinct Aura profile based on player level (`1..108`) & ascended status.
 * Scales smoothly from Layer 1 -> Layer 9 inside every realm!
 */
export function getCultivationAuraProfile(lv = 1, ascended = false) {
  const safeLv = Math.max(1, Math.min(108, Number(lv) || 1));
  const realmIdx = Math.floor((safeLv - 1) / 9); // 0..11
  const layer = ((safeLv - 1) % 9) + 1;          // 1..9
  const layerScale = 0.88 + (layer - 1) * 0.032; // 0.88 -> 1.136 across layers 1..9

  let profIdx = 0;
  if (ascended || realmIdx >= 8) profIdx = 6;
  else if (realmIdx >= 6) profIdx = 5;
  else if (realmIdx >= 4) profIdx = 4;
  else profIdx = realmIdx;

  const base = REALM_AURA_PROFILES[profIdx];
  return {
    ...base,
    realmIdx,
    layer,
    wispCount: Math.max(3, Math.round(base.wispCount * layerScale)),
    flameCount: Math.max(2, Math.round(base.flameCount * layerScale)),
    heightPx: Math.round(base.heightPx * layerScale),
    intensity: Math.min(1.0, +(base.intensity * layerScale).toFixed(3)),
  };
}

/**
 * LAYER A (BEFORE HERO): Rising organic Ultra Instinct energy contour & heat flames behind body.
 */
export function drawCultivationAuraBack(ctx, x, feetY, lv, now = 0, { ascended = false, scale = 1.0, showAura = true } = {}) {
  if (!showAura) return false;
  const prof = getCultivationAuraProfile(lv, ascended);
  const h = prof.heightPx * scale;
  const bodyCenterY = feetY - 28 * scale;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Soft vertical rising heat envelope hugging body silhouette
  const envGrad = ctx.createRadialGradient(x, bodyCenterY, 4 * scale, x, bodyCenterY - h * 0.12, h * 0.62);
  envGrad.addColorStop(0, prof.coreColor);
  envGrad.addColorStop(0.52, prof.midColor);
  envGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = envGrad;
  ctx.beginPath();
  ctx.ellipse(x, bodyCenterY - h * 0.08, 28 * scale * (0.9 + prof.intensity * 0.35), h * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Organic rising flame ribbons undulating upward from feet past crown
  for (let i = 0; i < prof.flameCount; i++) {
    const seed = i * 1.6180339;
    const t = (now * prof.speed * (0.55 + (i % 3) * 0.12) + seed) % 1;
    const spread = (i / Math.max(1, prof.flameCount - 1) - 0.5) * 34 * scale;
    const sway = Math.sin(now * 4.2 + seed * 4.0) * 5.5 * scale;
    const baseX = x + spread;
    const baseY = feetY - 2 * scale;
    const tipY = baseY - h * (0.55 + t * 0.52);
    const tipX = baseX + sway * (0.5 + t * 0.8);
    const width = (6.5 + (i % 2) * 3.5) * scale * (1 - t * 0.55);
    const alpha = Math.sin(t * Math.PI) * (0.30 + prof.intensity * 0.34);

    ctx.fillStyle = i % 2 === 0 ? prof.wispColor : prof.accentColor;
    ctx.globalAlpha = Math.max(0, Math.min(0.85, alpha));
    ctx.beginPath();
    ctx.moveTo(baseX - width, baseY);
    ctx.quadraticCurveTo(baseX - width * 0.4 + sway * 0.5, (baseY + tipY) * 0.5, tipX, tipY);
    ctx.quadraticCurveTo(baseX + width * 0.4 + sway * 0.5, (baseY + tipY) * 0.5, baseX + width, baseY);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Mastered Ultra Instinct outer silver-white shimmer contour (Hóa Thần+)
  if (prof.ultraInstinct) {
    const shimmer = 0.22 + Math.sin(now * 8.5) * 0.08;
    ctx.strokeStyle = prof.wispColor;
    ctx.globalAlpha = shimmer * prof.intensity;
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const ang = -Math.PI + u * Math.PI;
      const rx = (22 + Math.sin(now * 9 + s * 1.4) * 3.2) * scale;
      const ry = (h * 0.62 + Math.cos(now * 7 + s * 1.9) * 3.5) * scale;
      const px = x + Math.cos(ang) * rx;
      const py = feetY - 8 * scale + Math.sin(ang) * ry;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.restore();
  return true;
}

/**
 * LAYER B (AFTER HERO): Sharp Ultra Instinct rising energy needles, light streaks & ascending embers!
 */
export function drawCultivationAuraFront(ctx, x, feetY, lv, now = 0, { ascended = false, scale = 1.0, showAura = true } = {}) {
  if (!showAura) return false;
  const prof = getCultivationAuraProfile(lv, ascended);
  const h = prof.heightPx * scale;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (let i = 0; i < prof.wispCount; i++) {
    const seed = i * 2.3999632;
    const cycle = (now * prof.speed * (0.72 + (i % 4) * 0.14) + seed) % 1;
    const lane = Math.sin(seed * 3.1) * 24 * scale;
    const drift = Math.sin(now * 3.8 + seed) * 3.5 * scale;
    const sx = x + lane + drift;
    const sy = feetY - 4 * scale - cycle * h * 1.08;
    const streakLen = (10 + prof.intensity * 14 + (i % 3) * 4) * scale * (0.65 + cycle * 0.45);
    const alpha = Math.sin(cycle * Math.PI) * (0.42 + prof.intensity * 0.48);

    // Sharp vertical rising energy needle (Ultra Instinct signature!)
    const grad = ctx.createLinearGradient(sx, sy - streakLen, sx, sy + 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.35, i % 3 === 0 ? prof.sparkColor : (i % 2 === 0 ? prof.wispColor : prof.accentColor));
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.strokeStyle = grad;
    ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha));
    ctx.lineWidth = (i % 4 === 0 ? 2.1 : 1.3) * scale;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 2);
    ctx.lineTo(sx + drift * 0.18, sy - streakLen);
    ctx.stroke();

    // Soft glowing ascending spirit mote (circular ember — NEVER '+' cross!)
    if (i % 2 === 0) {
      ctx.fillStyle = prof.sparkColor;
      ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha * 0.92));
      ctx.beginPath();
      ctx.arc(sx, sy - streakLen * 0.65, (1.3 + prof.intensity * 0.9) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return true;
}

// ============================================================================
// CENTERED 2.5D ISOMETRIC SPIRIT RINGS (BACK-ARC BEFORE HERO / FRONT-ARC AFTER)
// ============================================================================
export const SPIRIT_RING_PERSPECTIVE_RATIO = 0.34;

export function computeSpiritRingGeometry(screenX, footY, ringIndex, now = 0, scale = 1.0) {
  const rx = (23 + ringIndex * 3.2) * scale;
  const ry = +(rx * SPIRIT_RING_PERSPECTIVE_RATIO).toFixed(2);
  const floatOff = Math.sin(now * 2.1 + ringIndex * 1.15) * 1.4 * scale;
  const heightOff = (4 + ringIndex * 6.5) * scale;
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
    const tier = Math.max(0, Number(r.tier) || 0);
    const col = TIER_COLORS[tier] || '#FFFFFF';
    const str = TIER_STROKE[tier] || col;
    const g = computeSpiritRingGeometry(screenX, footY, i, now, scale);

    ctx.save();
    // Soft luminous outer halo stroke
    ctx.strokeStyle = col;
    ctx.globalAlpha = isFront ? 0.34 : 0.24;
    ctx.lineWidth = (tier >= 3 ? 6.5 : 5.0) * scale;
    ctx.beginPath();
    ctx.ellipse(g.cx, g.cy, g.rx, g.ry, 0, startA, endA);
    ctx.stroke();

    // Crisp inner luminous ring
    ctx.strokeStyle = col;
    ctx.globalAlpha = isFront ? 0.92 : 0.70;
    ctx.lineWidth = (tier >= 3 ? 2.8 : 2.2) * scale;
    ctx.shadowColor = str;
    ctx.shadowBlur = tier >= 2 ? 10 : 5;
    ctx.beginPath();
    ctx.ellipse(g.cx, g.cy, g.rx, g.ry, 0, startA, endA);
    ctx.stroke();

    // Orbiting spirit pearl rendered only on the half-arc where it currently travels!
    const ang = ((now * (1.7 + i * 0.35) + i * 1.5) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const orbInFront = ang >= 0 && ang <= Math.PI;
    if (orbInFront === isFront) {
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(g.cx + Math.cos(ang) * g.rx, g.cy + Math.sin(ang) * g.ry, 2.3 * scale, 0, Math.PI * 2);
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
