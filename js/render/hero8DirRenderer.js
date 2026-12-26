// ============================================================================
// AUTHENTIC ORIGINAL HERO MULTI-FRAME WALK & 8-DIR RENDERER (v2.6.0)
//
// Strict Visual Guarantees:
//   - Restores 100% authentic original illustrated pixel-art Xianxia hero
//     (`walk_outfit_male/female_tier0..6`, `walk_hero_*`, `outfit_*_tier0..6`)
//     matching HUD avatar & NPCs (`Diệp Vân`, `Mộc Lão`).
//   - ZERO Canvas geometric stick-figure drawing.
//   - ZERO static-image cut-leg / leg-slicing / pendulum-rotate hacks.
//   - TRUE whole-body multi-frame walk cycle (`Frame 0..3` stride poses from
//     real illustrated 4-frame strips) driven by velocity-synced `animPhase`
//     (ZERO ice skating!) and 8-direction horizontal mirror & stride tilt.
//   - If a walk strip is momentarily still loading, renders the intact static
//     original hero sprite — NEVER a stick figure or geometric circle.
// ============================================================================

import { assets, WALK_SHEET_MAP } from '../core/assetLoader.js';
import { getCharacterVisualBundle } from './characterAppearanceRegistry.js';
import { ITEM_COLORS } from '../config/items.js';
import {
  DIR8_ANGLES,
  mapDir8ToSheet5,
  resolveHeroArchetype,
} from '../systems/locomotion8Dir.js';

export const HERO_WALK_FRAMES = 4;
export const HERO_SHEET_FRAME_W = 160;
export const HERO_SHEET_FRAME_H = 160;
export const HERO_SHEET_COLS = 4;
export const HERO_SHEET_ROWS = 1;
export const HERO_FOOT_ANCHOR_Y = 152;

export const HERO_ANIM_LAYOUT = {
  idle:     { startCol: 1, frames: 1 }, // Frame 1 is the balanced standing pose in 4-frame strip
  run:      { startCol: 0, frames: 4 }, // Full 4-frame stride cycle (Left -> Pass -> Right -> Pass)
  attack:   { startCol: 0, frames: 4 },
  mounted:  { startCol: 1, frames: 1 }, // Clean seated original hero posture on mount
  fly:      { startCol: 1, frames: 1 }, // Same hero gliding smoothly during Khinh Công
  meditate: { startCol: 1, frames: 1 }, // Same hero seated calmly during Meditation
};

/**
 * Resolve frame coordinates `{ sx, sy, sw, sh, flipX, col, row, dirName }`
 * for the authentic 4-frame illustrated walk-cycle strip (`640x160` or `512x128`).
 */
export function resolveHeroSheetFrame(dir8, animState = 'idle', animPhase = 0, sheetW = 640, sheetH = 160) {
  const sheet = mapDir8ToSheet5(dir8);
  const lay = HERO_ANIM_LAYOUT[animState] || HERO_ANIM_LAYOUT.idle;
  const fIdx = lay.frames > 1
    ? (((Math.floor(Math.max(0, Number(animPhase) || 0)) % lay.frames) + lay.frames) % lay.frames)
    : 0;
  const col = lay.startCol + fIdx;
  const fw = Math.max(1, Math.floor((sheetW || 640) / HERO_WALK_FRAMES));
  const fh = Math.max(1, sheetH || 160);
  return {
    sx: col * fw,
    sy: 0,
    sw: fw,
    sh: fh,
    flipX: sheet.flipX,
    row: 0,
    col,
    dirName: sheet.name,
  };
}

/**
 * Resolve the authentic illustrated walk-sheet key for a given outfit/hero sprite key.
 */
export function resolveOriginalHeroWalkKey(outfitSpriteKey, gender = 'male') {
  if (outfitSpriteKey && WALK_SHEET_MAP[outfitSpriteKey]) {
    return WALK_SHEET_MAP[outfitSpriteKey];
  }
  return gender === 'female' ? 'walk_outfit_female' : 'walk_outfit_male';
}

/**
 * Draw subtle non-obstructing weapon rarity aura & directional slash arc aligned to exact `dir8`.
 */
export function drawHeroWeaponRarityAura(ctx, x, feetY, dir8, weaponItem, animState, animPhase, now) {
  if (!weaponItem) return;
  const tier = Math.max(0, Math.min(5, Number(weaponItem.t || 0)));
  if (tier < 1 && !(weaponItem.enh > 0)) return;

  const col = ITEM_COLORS[tier] || '#38BDF8';
  const ang = DIR8_ANGLES[((Math.round(dir8 || 0) % 8) + 8) % 8] ?? 0;
  const isAtk = animState === 'attack';

  ctx.save();
  ctx.translate(x, feetY - 26);

  // Subtle weapon-tip glow kept gently off-face
  const hx = Math.cos(ang) * 20;
  const hy = Math.sin(ang) * 12;
  const pulse = 0.7 + Math.sin(now * 4.6) * 0.2;
  const glowR = (7 + tier * 2.2) * pulse;
  const grad = ctx.createRadialGradient(hx, hy, 1, hx, hy, glowR);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.4, col);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = Math.min(0.55, 0.18 + tier * 0.07);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(hx, hy, glowR, 0, Math.PI * 2);
  ctx.fill();

  if (isAtk) {
    const swing = ((animPhase % 4) / 4);
    ctx.globalAlpha = Math.max(0.18, Math.sin(swing * Math.PI) * 0.80);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.0 + tier * 0.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 26 + tier * 2, ang - 0.88, ang + 0.88);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 24 + tier * 2, ang - 0.65, ang + 0.65);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Resolve bespoke 46-character bundle when `outfitKey` is `characters/<classId>/<gender>_*`.
 */
export function resolveBespokeCharacterBundle(outfitKey, classId = null, gender = 'male') {
  if (typeof outfitKey === 'string' && outfitKey.startsWith('characters/')) {
    const parts = outfitKey.split('/');
    const cid = parts[1] || classId || 'lamnganthao';
    const file = parts[2] || '';
    const gen = file.startsWith('female') ? 'female' : (file.startsWith('male') ? 'male' : gender);
    return getCharacterVisualBundle(cid, gen);
  }
  return null;
}

const BESPOKE_WALK_SEQ = [0, 1, 0, 2]; // 0=Idle, 1=WalkA, 0=Idle, 2=WalkB (Frame 3 reserved strictly for Attack/Cast!)

/**
 * Draw the authentic illustrated hero with TRUE multi-frame walk, attack & dedicated lotus meditation!
 * - Uses 46 bespoke Class × Gender packs (`characters/<classId>/<gender>_{showcase,sheet,meditate}.png`)
 * - ZERO Canvas stick-figure drawing
 * - ZERO leg-slicing / cut-half-rotate hacks
 */
export function drawHero8Dir(ctx, {
  x,
  feetY,
  outfitKey = 'outfit_male_tier0',
  classId = null,
  gender = 'male',
  dir8 = 0,
  facingX = 1,
  animState = 'idle',
  animPhase = 0,
  attacking = false,
  casting = false,
  mounted = false,
  meditating = false,
  khinhCong = false,
  inShallowWater = false,
  weaponItem = null,
  worldScale = 1.0,
  extraRot = 0,
  hitFlash = false,
  alpha = 1.0,
  now = 0,
} = {}) {
  const bespoke = resolveBespokeCharacterBundle(outfitKey, classId, gender);

  if (bespoke) {
    const medImg = meditating ? assets.getImage(bespoke.meditateKey) : null;
    const sheetImg = assets.getImage(bespoke.sheetKey);
    const showcaseImg = assets.getImage(bespoke.showcaseKey);
    if (!medImg && !sheetImg && !showcaseImg) return false;

    const drawSize = Math.round(70 * worldScale);
    const isAtkPose = !meditating && !mounted && (attacking || casting || animState === 'attack');
    const isMoving = !isAtkPose && animState === 'run' && !mounted && !meditating && !khinhCong;
    const d8 = ((Math.round(dir8 || 0) % 8) + 8) % 8;

    let flipX = false;
    if (d8 === 5 || d8 === 6 || d8 === 7) flipX = true;
    else if (d8 === 1 || d8 === 2 || d8 === 3) flipX = false;
    else flipX = facingX < 0;

    let scaleX = 1;
    let scaleY = 1;
    let bobY = 0;
    if (meditating) {
      // Dedicated lotus meditation sprite — serene hover with gentle breathing (NO vertical squishing!)
      bobY = -2 + Math.sin(now * 2.8) * 1.6;
      scaleY = 1 + Math.sin(now * 2.8) * 0.012;
    } else if (khinhCong) {
      bobY = Math.sin(now * 5.0) * 1.6;
      scaleY = 1.02;
    } else if (mounted) {
      bobY = Math.sin(animPhase * Math.PI * 0.5) * 1.4;
    } else if (isMoving) {
      bobY = -Math.abs(Math.sin(animPhase * Math.PI * 0.5)) * 1.8;
    } else if (!isAtkPose) {
      const breath = Math.sin(now * 2.7);
      scaleY = 1 + breath * 0.015;
      scaleX = 1 - breath * 0.009;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, feetY + bobY);
    if (extraRot) ctx.rotate(extraRot);

    if (inShallowWater && !mounted && !khinhCong) {
      ctx.beginPath();
      ctx.rect(-drawSize, -drawSize * 1.25, drawSize * 2, drawSize * 1.25 - 5);
      ctx.clip();
    }

    ctx.scale(flipX ? -scaleX : scaleX, scaleY);
    if (hitFlash) ctx.filter = 'brightness(2.05)';

    if (meditating && medImg) {
      ctx.drawImage(medImg, -drawSize / 2, -drawSize, drawSize, drawSize);
    } else if (sheetImg && sheetImg.naturalWidth >= 4 && sheetImg.naturalHeight > 0) {
      let col = 0;
      if (isAtkPose) {
        col = 3;
      } else if (isMoving) {
        const seqIdx = ((Math.floor(Math.max(0, Number(animPhase) || 0)) % BESPOKE_WALK_SEQ.length) + BESPOKE_WALK_SEQ.length) % BESPOKE_WALK_SEQ.length;
        col = BESPOKE_WALK_SEQ[seqIdx];
      }
      const fw = Math.floor(sheetImg.naturalWidth / 4);
      const fh = sheetImg.naturalHeight;
      ctx.drawImage(sheetImg, col * fw, 0, fw, fh, -drawSize / 2, -drawSize, drawSize, drawSize);
    } else if (showcaseImg) {
      ctx.drawImage(showcaseImg, -drawSize / 2, -drawSize, drawSize, drawSize);
    }

    ctx.restore();

    drawHeroWeaponRarityAura(ctx, x, feetY + bobY, d8, weaponItem, isAtkPose ? 'attack' : animState, animPhase, now);
    return true;
  }

  const walkKey = resolveOriginalHeroWalkKey(outfitKey, gender);
  const walkImg = assets.getImage(walkKey);
  const staticImg = assets.getImage(outfitKey) || assets.getImage(gender === 'female' ? 'outfit_female_tier0' : 'outfit_male_tier0');

  // Strict guarantee: NEVER draw Canvas stick figures — only real illustrated PNG sprites!
  if (!walkImg && !staticImg) return false;

  const drawSize = Math.round(68 * worldScale);
  const isMoving = animState === 'run' && !mounted && !meditating && !khinhCong;
  const d8 = ((Math.round(dir8 || 0) % 8) + 8) % 8;

  // All original hero walk strips face RIGHT (+1); flip cleanly for West / NW / SW or explicit left facing
  let flipX = false;
  if (d8 === 5 || d8 === 6 || d8 === 7) flipX = true;
  else if (d8 === 1 || d8 === 2 || d8 === 3) flipX = false;
  else flipX = facingX < 0;

  // Gentle organic vertical breathing / 1.5px human stride bounce (whole intact frame, zero slicing!)
  let scaleX = 1;
  let scaleY = 1;
  let bobY = 0;
  if (meditating) {
    // Seated calmly on meditation cushion — compact lower silhouette with serene breathing glow
    bobY = -3 + Math.sin(now * 2.8) * 1.6;
    scaleY = 0.90 + Math.sin(now * 2.8) * 0.012;
    scaleX = 1.04;
  } else if (khinhCong) {
    // Same hero soaring lightly on wind currents
    bobY = Math.sin(now * 5.0) * 1.6;
    scaleY = 1.02;
  } else if (mounted) {
    bobY = Math.sin(animPhase * Math.PI * 0.5) * 1.4;
  } else if (isMoving) {
    bobY = -Math.abs(Math.sin(animPhase * Math.PI * 0.5)) * 1.8;
  } else {
    const breath = Math.sin(now * 2.7);
    scaleY = 1 + breath * 0.016;
    scaleX = 1 - breath * 0.010;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, feetY + bobY);
  if (extraRot) ctx.rotate(extraRot);

  // Subtle ankle shallow-water clip when wading on foot
  if (inShallowWater && !mounted && !khinhCong) {
    ctx.beginPath();
    ctx.rect(-drawSize, -drawSize * 1.25, drawSize * 2, drawSize * 1.25 - 5);
    ctx.clip();
  }

  ctx.scale(flipX ? -scaleX : scaleX, scaleY);
  if (hitFlash) ctx.filter = 'brightness(2.05)';

  if (walkImg && walkImg.naturalWidth >= 4 && walkImg.naturalHeight > 0) {
    const frame = resolveHeroSheetFrame(
      d8,
      isMoving ? 'run' : (mounted ? 'mounted' : (khinhCong ? 'fly' : (meditating ? 'meditate' : 'idle'))),
      animPhase,
      walkImg.naturalWidth,
      walkImg.naturalHeight
    );
    ctx.drawImage(
      walkImg,
      frame.sx, frame.sy, frame.sw, frame.sh,
      -drawSize / 2, -drawSize, drawSize, drawSize
    );
  } else if (staticImg) {
    ctx.drawImage(staticImg, -drawSize / 2, -drawSize, drawSize, drawSize);
  }

  ctx.restore();

  // Subtle non-obstructing weapon rarity glow & attack slash trail
  drawHeroWeaponRarityAura(ctx, x, feetY + bobY, d8, weaponItem, animState, animPhase, now);
  return true;
}

export { resolveHeroArchetype };
