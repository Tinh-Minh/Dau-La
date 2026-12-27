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
import { getCanonicalCharacterAppearance, CHARACTER_SHEET_META } from './characterAppearanceRegistry.js';
import { getNormalizedSpriteSheet } from './spriteNormalizer.js';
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
  idle:     { startCol: 0, frames: 1, seq: [0] }, // Frame 0: balanced standing idle pose
  run:      { startCol: 0, frames: 4, seq: [1, 0, 2, 0] }, // STRICTLY [1, 0, 2, 0] — NEVER Frame 3 (Attack)!
  attack:   { startCol: 3, frames: 1, seq: [3] }, // Frame 3: strictly reserved for Attack / Cast
  mounted:  { startCol: 0, frames: 1, seq: [0] }, // Clean seated original hero posture on mount
  fly:      { startCol: 0, frames: 1, seq: [0] }, // Same hero gliding smoothly during Khinh Công
  meditate: { startCol: 0, frames: 1, seq: [0] }, // Same hero seated calmly during Meditation
};

/**
 * Pure deterministic animation-frame selector (ZERO Frame 3 leak during walk/idle!):
 * - idle: Frame 0
 * - walk/run: [1, 0, 2, 0] cycle
 * - attack/cast: Frame 3 ONLY while attackAnimTimer is active
 */
export function selectCharacterSheetFrame({
  animState = 'idle',
  attacking = false,
  casting = false,
  mounted = false,
  meditating = false,
  khinhCong = false,
  animPhase = 0,
  sheetMeta = CHARACTER_SHEET_META,
} = {}) {
  const meta = sheetMeta || CHARACTER_SHEET_META;
  const idleCol = Number.isInteger(meta.idleFrame) ? meta.idleFrame : 0;
  const atkCol = Number.isInteger(meta.attackFrame) ? meta.attackFrame : 3;
  const walkSeq = Array.isArray(meta.walkSeq) && meta.walkSeq.length > 0 ? meta.walkSeq : [1, 0, 2, 0];

  if (meditating || mounted || khinhCong) return idleCol;
  if (attacking || casting || animState === 'attack') return atkCol;
  if (animState === 'run' || animState === 'walk') {
    const idx = ((Math.floor(Math.max(0, Number(animPhase) || 0)) % walkSeq.length) + walkSeq.length) % walkSeq.length;
    const col = walkSeq[idx];
    return col === atkCol ? idleCol : col;
  }
  return idleCol;
}

/**
 * Resolve frame coordinates `{ sx, sy, sw, sh, flipX, col, row, dirName }`
 * for 4-frame illustrated strips (`[0: Idle, 1: Walk A, 2: Walk B, 3: Attack]`).
 */
export function resolveHeroSheetFrame(dir8, animState = 'idle', animPhase = 0, sheetW = 640, sheetH = 160) {
  const sheet = mapDir8ToSheet5(dir8);
  const col = selectCharacterSheetFrame({
    animState,
    attacking: animState === 'attack',
    mounted: animState === 'mounted',
    meditating: animState === 'meditate',
    khinhCong: animState === 'fly',
    animPhase,
  });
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
 * Resolve canonical 46-character appearance bundle (ALWAYS canonical `(classId, gender)`, ZERO fallback drift!).
 */
export function resolveBespokeCharacterBundle(outfitKey, classId = null, gender = 'male') {
  if (classId) {
    return getCanonicalCharacterAppearance(classId, gender);
  }
  if (typeof outfitKey === 'string' && outfitKey.startsWith('characters/')) {
    const parts = outfitKey.split('/');
    const cid = parts[1] || 'lamnganthao';
    const file = parts[2] || '';
    const gen = file.startsWith('female') ? 'female' : (file.startsWith('male') ? 'male' : gender);
    return getCanonicalCharacterAppearance(cid, gen);
  }
  return getCanonicalCharacterAppearance('lamnganthao', gender);
}

const BESPOKE_WALK_SEQ = CHARACTER_SHEET_META.walkSeq; // [1, 0, 2, 0] — Frame 3 STRICTLY reserved for Attack/Cast!

/**
 * Draw the authentic illustrated hero with TRUE multi-frame walk, attack & dedicated lotus meditation!
 * - Uses 46 bespoke Class × Gender packs (`characters/<classId>/<gender>_{showcase,sheet,meditate}.png`)
 * - Normalizes foot bottomY & lower-55% torsoCenterX ONCE onto a cached OffscreenCanvas (0px jump!)
 * - Respects hysteresis-stabilized `facingX` (ZERO rapid left-right flicker on vertical movement!)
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
  mountedTuck = false,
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
    const isMoving = !isAtkPose && (animState === 'run' || animState === 'walk') && !mounted && !meditating && !khinhCong;
    const d8 = ((Math.round(dir8 || 0) % 8) + 8) % 8;

    // Normalized sheets 100% face RIGHT (+1): facingX >= 0 -> scale(+1, 1) RIGHT; facingX < 0 -> scale(-1, 1) LEFT!
    const flipX = Number(facingX) < 0;

    let scaleX = 1;
    let scaleY = 1;
    let bobY = 0;
    if (meditating) {
      // Dedicated lotus meditation sprite — serene hover with gentle breathing
      bobY = -2 + Math.sin(now * 2.8) * 1.6;
      scaleY = 1 + Math.sin(now * 2.8) * 0.012;
    } else if (khinhCong) {
      // Smooth aerodynamic hover is handled by unifiedCharacterRenderer altitudeY; subtle stretch here
      bobY = 0;
      scaleY = 1.015;
    } else if (mounted) {
      // 1:1 vertical sync with mount saddle (NO independent bob fighting the mount!)
      bobY = 0;
    } else if (isMoving) {
      // Micro step bounce anchored firmly above ground shadow (`2.2px` peak)
      bobY = -Math.abs(Math.sin(animPhase * Math.PI)) * 2.2;
    } else if (!isAtkPose) {
      // Idle: fixed Frame 0 + ultra-subtle breathing `scaleY in [1.000, 1.014]` anchored at foot bottom (0px jump!)
      const breath = (Math.sin(now * 2.7) + 1) * 0.5; // 0..1
      scaleY = 1.0 + breath * 0.014;
      scaleX = 1.0 - breath * 0.005;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, feetY + bobY);
    if (extraRot) ctx.rotate(extraRot);

    if (inShallowWater && !mounted && !khinhCong) {
      ctx.beginPath();
      ctx.rect(-drawSize, -drawSize * 1.25, drawSize * 2, drawSize * 1.25 - 5);
      ctx.clip();
    } else if (mounted && mountedTuck) {
      // Softly tuck lower boots (~11%) behind mount's dorsal ridge so rider seats naturally astride saddle!
      ctx.beginPath();
      ctx.rect(-drawSize * 1.1, -drawSize * 1.35, drawSize * 2.2, drawSize * 1.35 - Math.round(drawSize * 0.11));
      ctx.clip();
    }

    ctx.scale(flipX ? -scaleX : scaleX, scaleY);
    if (hitFlash) ctx.filter = 'brightness(2.05)';

    if (meditating && medImg) {
      ctx.drawImage(medImg, -drawSize / 2, -drawSize, drawSize, drawSize);
    } else if (sheetImg && sheetImg.naturalWidth >= 4 && sheetImg.naturalHeight > 0) {
      // Khinh Công locks steady upright glide Frame 0 (NO 1st-second dive/stride flicker, NEVER Frame 3 Attack!)
      // Mounted uses steady seated Frame 0; Walk strictly runs [1, 0, 2, 0]; Attack uses Frame 3!
      const col = khinhCong
        ? 0
        : selectCharacterSheetFrame({
            animState: isMoving ? 'walk' : (isAtkPose ? 'attack' : 'idle'),
            attacking,
            casting,
            mounted,
            meditating,
            khinhCong,
            animPhase,
            sheetMeta: CHARACTER_SHEET_META,
          });
      const norm = getNormalizedSpriteSheet(sheetImg, {
        ...CHARACTER_SHEET_META,
        nativeFacing: bespoke.nativeFacing,
        flipFrames: bespoke.flipFrames,
      });
      if (norm && norm.canvas) {
        // Draw normalized OffscreenCanvas cell with exact foot `(anchorX, anchorY)` pinned at `(0, 0)`!
        const drawH = drawSize * (norm.cellH / Math.max(1, sheetImg.naturalHeight));
        const drawW = drawH * (norm.cellW / Math.max(1, norm.cellH));
        const footPadPx = (norm.cellH - norm.anchorY) * (drawH / Math.max(1, norm.cellH));
        ctx.drawImage(
          norm.canvas,
          col * norm.cellW, 0, norm.cellW, norm.cellH,
          -drawW * (norm.anchorX / Math.max(1, norm.cellW)),
          -(drawH - footPadPx),
          drawW,
          drawH
        );
      } else {
        const fw = Math.floor(sheetImg.naturalWidth / 4);
        const fh = sheetImg.naturalHeight;
        ctx.drawImage(sheetImg, col * fw, 0, fw, fh, -drawSize / 2, -drawSize, drawSize, drawSize);
      }
    } else if (showcaseImg) {
      if (bespoke.showcaseFacing === 'left') ctx.scale(-1, 1);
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
  const isAtkPose = !meditating && !mounted && (attacking || casting || animState === 'attack');
  const isMoving = !isAtkPose && (animState === 'run' || animState === 'walk') && !mounted && !meditating && !khinhCong;
  const d8 = ((Math.round(dir8 || 0) % 8) + 8) % 8;

  // Strictly honor hysteresis-stabilized `facingX`
  const flipX = Number(facingX) < 0;

  let scaleX = 1;
  let scaleY = 1;
  let bobY = 0;
  if (meditating) {
    bobY = -3 + Math.sin(now * 2.8) * 1.6;
    scaleY = 0.90 + Math.sin(now * 2.8) * 0.012;
    scaleX = 1.04;
  } else if (khinhCong) {
    bobY = Math.sin(now * 5.0) * 1.6;
    scaleY = 1.02;
  } else if (mounted) {
    bobY = Math.sin(animPhase * Math.PI * 0.5) * 1.4;
  } else if (isMoving) {
    bobY = -Math.abs(Math.sin(animPhase * Math.PI)) * 2.2;
  } else if (!isAtkPose) {
    const breath = (Math.sin(now * 2.7) + 1) * 0.5;
    scaleY = 1.0 + breath * 0.014;
    scaleX = 1.0 - breath * 0.005;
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
    const col = selectCharacterSheetFrame({
      animState: isMoving ? 'walk' : (isAtkPose ? 'attack' : 'idle'),
      attacking,
      casting,
      mounted,
      meditating,
      khinhCong,
      animPhase,
      sheetMeta: CHARACTER_SHEET_META,
    });
    const norm = getNormalizedSpriteSheet(walkImg, CHARACTER_SHEET_META);
    if (norm && norm.canvas) {
      const drawH = drawSize * (norm.cellH / Math.max(1, walkImg.naturalHeight));
      const drawW = drawH * (norm.cellW / Math.max(1, norm.cellH));
      const footPadPx = (norm.cellH - norm.anchorY) * (drawH / Math.max(1, norm.cellH));
      ctx.drawImage(
        norm.canvas,
        col * norm.cellW, 0, norm.cellW, norm.cellH,
        -drawW * (norm.anchorX / Math.max(1, norm.cellW)),
        -(drawH - footPadPx),
        drawW,
        drawH
      );
    } else {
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
    }
  } else if (staticImg) {
    ctx.drawImage(staticImg, -drawSize / 2, -drawSize, drawSize, drawSize);
  }

  ctx.restore();

  // Subtle non-obstructing weapon rarity glow & attack slash trail
  drawHeroWeaponRarityAura(ctx, x, feetY + bobY, d8, weaponItem, animState, animPhase, now);
  return true;
}

export { resolveHeroArchetype };
