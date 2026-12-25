// ============================================================================
// REALISTIC 2.5D WUXIA/XIANXIA 8-DIRECTION HERO & MOUNTED RENDERER (v2.5.0)
//
// Sprite-Sheet Grid Contract (`assets/sprites/hero_8dir_<arch>.png`):
//   - 5 Rows = 5 Base Camera Angles:
//       Row 0: S  (South / Facing Camera)
//       Row 1: SE (South-East / 3/4 Front-Right)
//       Row 2: E  (East / Side Right)
//       Row 3: NE (North-East / 3/4 Back-Right)
//       Row 4: N  (North / Facing Away)
//     (NW, W, SW automatically mirror rows 3, 2, 1 with flipX = true -> Full 8 Directions!)
//   - 16 Columns per Row (each frame 96 x 128 px, locked footAnchor at y = 114):
//       Cols 0..3  (4 frames): Idle (gentle breathing & flowing silk sash)
//       Cols 4..9  (6 frames): Run  (full stride legs, arm swing & trailing robe)
//       Cols 10..15(6 frames): Attack / Cast (heroic weapon slash / spell arc)
//   - Mounted state composites rider cleanly in saddle on the active mount with synced gallop bob!
//   - Weapon Rarity Aura & Slash Trail rendered along the exact 8-dir vector!
// ============================================================================

import { assets } from '../core/assetLoader.js';
import { ITEM_COLORS } from '../config/items.js';
import {
  DIR8_ANGLES,
  mapDir8ToSheet5,
  getHero8DirSheetKey,
  resolveHeroArchetype,
} from '../systems/locomotion8Dir.js';

export const HERO_SHEET_FRAME_W = 96;
export const HERO_SHEET_FRAME_H = 128;
export const HERO_SHEET_COLS = 16;
export const HERO_SHEET_ROWS = 5;
export const HERO_FOOT_ANCHOR_Y = 114; // Exact pixel row of boot sole inside 128px tall frame

export const HERO_ANIM_LAYOUT = {
  idle:    { startCol: 0,  frames: 4 },
  run:     { startCol: 4,  frames: 6 },
  attack:  { startCol: 10, frames: 6 },
  mounted: { startCol: 4,  frames: 6 }, // Rider posture row paired with synced mount gallop!
  meditate:{ startCol: 0,  frames: 4 },
};

/**
 * Compute exact sprite-sheet source rectangle `{ sx, sy, sw, sh, flipX, row, col }`
 * for any 8-dir direction (`0..7`), animation state, and velocity-synced `animPhase`.
 */
export function resolveHeroSheetFrame(dir8, animState = 'idle', animPhase = 0) {
  const sheet = mapDir8ToSheet5(dir8);
  const lay = HERO_ANIM_LAYOUT[animState] || HERO_ANIM_LAYOUT.idle;
  const fIdx = ((Math.floor(Math.max(0, Number(animPhase) || 0)) % lay.frames) + lay.frames) % lay.frames;
  const col = lay.startCol + fIdx;
  const row = sheet.row;
  return {
    sx: col * HERO_SHEET_FRAME_W,
    sy: row * HERO_SHEET_FRAME_H,
    sw: HERO_SHEET_FRAME_W,
    sh: HERO_SHEET_FRAME_H,
    flipX: sheet.flipX,
    row,
    col,
    dirName: sheet.name,
  };
}

/**
 * Draw Weapon Rarity Aura & Directional Slash Glow matching exact 8-direction orientation!
 */
export function drawHeroWeaponRarityAura(ctx, x, feetY, dir8, weaponItem, animState, animPhase, now) {
  if (!weaponItem) return;
  const tier = Math.max(0, Math.min(5, Number(weaponItem.t || 0)));
  if (tier < 1 && !(weaponItem.enh > 0)) return;

  const col = ITEM_COLORS[tier] || '#38BDF8';
  const ang = DIR8_ANGLES[((Math.round(dir8 || 0) % 8) + 8) % 8] ?? 0;
  const isAtk = animState === 'attack';

  ctx.save();
  ctx.translate(x, feetY - 34);

  // Persistent radiant weapon aura orb / filament along weapon hand
  const handDist = 18;
  const hx = Math.cos(ang) * handDist;
  const hy = Math.sin(ang) * (handDist * 0.65);
  const pulse = 0.65 + Math.sin(now * 5.2) * 0.25;
  const glowR = (10 + tier * 3.5) * pulse;
  const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, glowR);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.35, col);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = Math.min(0.85, 0.28 + tier * 0.11);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(hx, hy, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Dynamic curved luminous slash trail during Attack / Cast aligned to exact 8-dir angle!
  if (isAtk) {
    const swing = ((animPhase % 6) / 6);
    ctx.globalAlpha = Math.max(0.15, Math.sin(swing * Math.PI) * 0.85);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.5 + tier * 0.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 2, 28 + tier * 2, ang - 0.95, ang + 0.95);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 2, 26 + tier * 2, ang - 0.72, ang + 0.72);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draw a realistic 1:6.8 adult-proportion 2.5D Xianxia Hero on the world canvas!
 * Supports:
 *  - Full 8-direction facing (5 base angles + 3 mirrored angles)
 *  - Locked `footAnchor` ground contact
 *  - Velocity-synced Idle / Run / Attack / Mounted frames
 *  - Ankle water submersion fade when wading in shallow shoreline water
 *  - Weapon rarity glow & attack slash trail
 */
export function drawHero8Dir(ctx, {
  x,
  feetY,
  soulId = 'lamnganthao',
  dir8 = 0,
  animState = 'idle',
  animPhase = 0,
  mounted = false,
  inShallowWater = false,
  weaponItem = null,
  worldScale = 1.0,
  hitFlash = false,
  alpha = 1.0,
  now = 0,
} = {}) {
  const sheetKey = getHero8DirSheetKey(soulId);
  const img = assets.getImage(sheetKey);
  if (!img || !img.complete || img.naturalWidth <= 0) return false;

  const frame = resolveHeroSheetFrame(dir8, animState, animPhase);
  // Crisp world scale proportional to buildings, trees & monsters (tall slender 1:6.8 adult hero!)
  const drawW = Math.round(62 * worldScale);
  const drawH = Math.round(82 * worldScale);
  const footRatio = HERO_FOOT_ANCHOR_Y / HERO_SHEET_FRAME_H;
  const topY = Math.round(feetY - drawH * footRatio);

  // Subtle vertical gallop rhythm when mounted so rider & mount move as ONE unified silhouette
  const mountBob = mounted
    ? Math.sin(animPhase * Math.PI * 0.65) * (animState === 'mounted' ? 3.2 : 1.2)
    : 0;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, topY + drawH * footRatio - mountBob);

  // Subtle wade submerge clip (trims lowest 7px of boots into translucent turquoise water!)
  if (inShallowWater && !mounted) {
    ctx.beginPath();
    ctx.rect(-drawW, -drawH * 1.2, drawW * 2, drawH * 1.2 - 5);
    ctx.clip();
  }

  if (frame.flipX) ctx.scale(-1, 1);

  ctx.drawImage(
    img,
    frame.sx, frame.sy, frame.sw, frame.sh,
    -drawW / 2, -drawH * footRatio, drawW, drawH
  );

  if (hitFlash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(-drawW / 2, -drawH * footRatio, drawW, drawH);
  }

  ctx.restore();

  // Draw directional weapon rarity glow & slash arc on top
  drawHeroWeaponRarityAura(ctx, x, feetY - mountBob, dir8, weaponItem, animState, animPhase, now);
  return true;
}

export { resolveHeroArchetype };
