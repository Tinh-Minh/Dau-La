// ============================================================================
// UNIFIED CHARACTER RENDER PIPELINE (`drawCharacterUnified` — v2.7.0)
//
// BOTH Local Player (`G.P`) AND EVERY Remote Multiplayer Player (`rp`)
// render through THIS EXACT SAME pipeline so outfits, equipped weapons,
// mounts, Spirit Rings (Back + Front Arcs), Ultra Instinct Aura, and
// Visibility Toggles (`showRealm`, `showSpiritRings`, `showAura`, `showLevel`)
// match 100% identically across all screens!
// ============================================================================

import { assets, getPlayerOutfitSprite, shouldFlipSprite } from '../core/assetLoader.js';
import { getCanonicalCharacterAppearance, getMountNativeFacing } from './characterAppearanceRegistry.js';
import { getNormalizedMountImage } from './spriteNormalizer.js';
import { ITEM_COLORS } from '../config/items.js';
import { realmLabel } from '../config/constants.js';
import { getMountById } from '../systems/mounts.js';
import { drawAnimatedMount } from '../systems/mountAnimator.js';
import { drawHero8Dir } from './hero8DirRenderer.js';
import { drawGrippedWeapon, resolveWeaponGripTransform } from './weaponGripSystem.js';
import {
  normalizeVisibilityPrefs,
  drawCultivationAuraBack,
  drawCultivationAuraFront,
  drawSpiritRingsBack,
  drawSpiritRingsFront,
} from './cultivationAuraSystem.js';

function drawGroundShadow(ctx, x, y, rx, ry, maxAlpha = 0.34) {
  const safeRx = Math.max(4, rx);
  const safeRy = Math.max(2, ry);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, safeRy / safeRx);
  const grad = ctx.createRadialGradient(0, 0, safeRx * 0.08, 0, 0, safeRx);
  grad.addColorStop(0, `rgba(12, 16, 22, ${maxAlpha.toFixed(3)})`);
  grad.addColorStop(0.58, `rgba(12, 16, 22, ${(maxAlpha * 0.58).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(12, 16, 22, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, safeRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Format overhead character nameplate honoring `visibilityPrefs.showRealm` and `visibilityPrefs.showLevel`.
 */
export function formatCharacterOverheadLabel({
  name = 'Tu Sĩ',
  lv = 1,
  realm = null,
  prefix = '',
  visibilityPrefs = null,
} = {}) {
  const vis = normalizeVisibilityPrefs(visibilityPrefs);
  const parts = [`${prefix}${name || 'Tu Sĩ'}`];
  const meta = [];
  if (vis.showLevel) meta.push(`Lv.${lv || 1}`);
  if (vis.showRealm) meta.push(realm || realmLabel(lv || 1));
  if (meta.length > 0) parts.push(`(${meta.join(' · ')})`);
  return parts.join(' ');
}

/**
 * Single Source of Truth for Hero Sprite Identity across ALL postures (normal / fly / meditate / mounted / spectator).
 * NEVER swaps the player's class appearance to a legacy generic sprite!
 */
export function resolveUnifiedHeroSpriteKey(entity) {
  if (!entity) return getCanonicalCharacterAppearance('lamnganthao', 'male').showcaseKey;
  const gender = entity.gender === 'female' ? 'female' : 'male';
  const classId = entity.classId || entity.factionId || entity.originalClassId || null;
  if (classId) {
    return getCanonicalCharacterAppearance(classId, gender).showcaseKey;
  }
  if (typeof entity.outfitKey === 'string' && entity.outfitKey.startsWith('characters/')) {
    return entity.outfitKey;
  }
  return getCanonicalCharacterAppearance('lamnganthao', gender).showcaseKey;
}

/**
 * Pure helper computing Khinh Công flight visual metrics (altitude, shadow scale/alpha, lean angle).
 * Exported for deterministic unit + E2E QA audits!
 */
export function computeKhinhCongFlightTransform({
  kcAlt = 32,
  now = 0,
  vx = 0,
  maxSpeed = 240,
  facingX = 1,
  moving = false,
} = {}) {
  const rawAlt = Number(kcAlt);
  // Honor smooth 0 -> 32px 180ms lift when taking off; hover gently once airborne
  const baseAlt = Number.isFinite(rawAlt) && rawAlt > 0 ? Math.min(36, rawAlt) : 32;
  const liftFrac = Math.max(0, Math.min(1, baseAlt / 32));
  const hoverBob = Math.sin(now * 4.2) * 3.2 * liftFrac;
  const altitudeY = baseAlt + hoverBob;
  const shadowScale = 1 - 0.35 * liftFrac;
  const shadowAlpha = 0.32 - 0.06 * liftFrac;
  // Gentle aerodynamic glide lean (capped at <= 0.07 rad to eliminate 1st-second dive flicker!)
  let leanRad = 0;
  if (Number.isFinite(Number(vx)) && Math.abs(Number(vx)) > 8) {
    const ratio = Math.max(-1, Math.min(1, Number(vx) / Math.max(1, Number(maxSpeed) || 240)));
    leanRad = ratio * 0.07 * liftFrac;
  } else if (moving) {
    leanRad = (facingX < 0 ? -1 : 1) * 0.045 * liftFrac;
  }
  return { altitudeY, hoverBob, shadowScale, shadowAlpha, leanRad };
}

/**
 * Pure helper computing mounted rider composite rules (strict 4-layer order: NO character shadow/rings on dragon back!).
 */
export function computeMountedCompositeRules(activeMount, worldScale = 1.0) {
  if (!activeMount) {
    return {
      isMounted: false,
      riderScale: worldScale,
      suppressRiderGroundShadow: false,
      suppressRiderBackRings: false,
      drawAuraUnderMount: false,
      mountedTuck: false,
    };
  }
  const baseRiderFactor = activeMount.standOn ? 0.82 : 0.80;
  return {
    isMounted: true,
    riderScale: worldScale * baseRiderFactor,
    suppressRiderGroundShadow: true,
    suppressRiderBackRings: true,
    drawAuraUnderMount: true,
    mountedTuck: !activeMount.standOn,
  };
}

function drawKhinhCongWindCloud(ctx, x, feetY, facingX, now, color = '#7DD3FC') {
  ctx.save();
  ctx.translate(x, feetY + 3);
  const dir = facingX < 0 ? -1 : 1;
  const sway = Math.sin(now * 4.6) * 2.4;

  // Soft 2-layer Xianxia gradient wind mist beneath feet (ZERO crude grey circle, ZERO 3 white dots!)
  // Layer 1: Wide outer ethereal cyan-jade mist veil
  ctx.save();
  ctx.scale(1, 0.28);
  const outerGrad = ctx.createRadialGradient(-dir * 5, 0, 2, -dir * 5, 0, 32);
  outerGrad.addColorStop(0, 'rgba(186, 230, 253, 0.34)');
  outerGrad.addColorStop(0.55, 'rgba(125, 211, 252, 0.18)');
  outerGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(-dir * 5, 0, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Layer 2: Soft curving dual mist wisps trailing organically behind heels (ZERO straight bar, ZERO dots!)
  const trailLen = 34 + Math.sin(now * 5.2) * 3.5;
  const ribGrad = ctx.createLinearGradient(dir * 10, 0, -dir * trailLen, 0);
  ribGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  ribGrad.addColorStop(0.32, 'rgba(224, 247, 250, 0.36)');
  ribGrad.addColorStop(0.72, 'rgba(125, 211, 252, 0.16)');
  ribGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.strokeStyle = ribGrad;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(dir * 8, 1);
  ctx.bezierCurveTo(-dir * 4, -3 + sway * 0.4, -dir * 18, 4 - sway * 0.35, -dir * trailLen, -1);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(dir * 4, -2);
  ctx.quadraticCurveTo(-dir * 14, -4 - sway * 0.35, -dir * (trailLen * 0.85), -2);
  ctx.stroke();
  ctx.restore();
}

function drawMeditationCushion(ctx, x, feetY, now, absorbing = false) {
  ctx.save();
  // Ground lotus formation circle
  ctx.translate(x, feetY - 1);
  ctx.save();
  ctx.scale(1, 0.44);
  ctx.rotate(now * (absorbing ? 2.2 : 1.1));
  ctx.strokeStyle = absorbing ? 'rgba(255, 213, 74, 0.72)' : 'rgba(128, 222, 234, 0.64)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, 31, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Warm woven meditation cushion (tọa bồ đoàn) seated directly under hero
  ctx.fillStyle = absorbing ? '#9A5B0B' : '#7A4E12';
  ctx.strokeStyle = '#F5C451';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 1, 17, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 243, 196, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Unified 9-Layer Character Renderer for BOTH Local Player and Remote Online Players!
 */
export function drawCharacterUnified(ctx, entity, {
  now = 0,
  isLocal = false,
  mountAnim = null,
  guardShieldFn = null,
  lungeX = 0,
  lungeY = 0,
  extraLift = 0,
  extraRot = 0,
  walkSpeedScale = 1.0,
  worldScale = 1.0,
  duelRingColor = null,
} = {}) {
  if (!entity) return;

  const vis = normalizeVisibilityPrefs(entity.visibilityPrefs);
  const x = entity.x || 0;
  const feetY = entity.feetY != null ? entity.feetY : ((entity.y || 0) + 22);
  const kcActive = !!entity.khinhCongActive;
  const kcAlt = Number(entity.khinhCongAlt || 0);
  const med = !!(entity.med || entity.absorbing);
  const dir8 = Number.isInteger(entity.dir8) ? entity.dir8 : 0;
  const facingX = entity.facingX || (dir8 >= 5 ? -1 : 1);
  const animState = entity.animState || (entity.mounted ? 'mounted' : (entity.moving ? 'run' : 'idle'));
  const animPhase = Number(entity.animPhase || 0);
  const gender = entity.gender === 'female' ? 'female' : 'male';
  const classId = entity.classId || 'lamnganthao';
  const classColor = entity.classColor || '#80deea';
  const outfitKey = resolveUnifiedHeroSpriteKey(entity);
  const activeMount = entity.mounted ? (entity.mountObj || getMountById(entity.mountId || entity.activeMountId || 'wind_wolf')) : null;
  const alpha = entity.alpha != null ? entity.alpha : 1.0;

  // Optional PK / Duel indicator ring at base
  if (duelRingColor) {
    ctx.save();
    ctx.strokeStyle = duelRingColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, feetY, 20, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Meditation cushion + ground formation circle (underneath hero)
  if (med) {
    drawMeditationCushion(ctx, x, feetY, now, !!entity.absorbing);
  }

  // Compute exact hero position & 4-layer Mounted / Khinh Công composite rules
  let heroX = x;
  let heroFeetY = feetY;
  let riderTilt = 0;
  const mountRules = computeMountedCompositeRules(activeMount, worldScale);

  // Under-mount ground aura hook (ONLY subtle aura streaks — NEVER hollow ring outlines overlaying the mount shadow!)
  const drawUnderMountGroundEffects = (c2, gx, gy) => {
    drawCultivationAuraBack(c2, gx, gy, entity.lv || 1, now, {
      ascended: !!entity.ascended,
      scale: worldScale * 0.90,
      showAura: vis.showAura,
    });
  };

  if (activeMount) {
    if (mountAnim) {
      const sync = drawAnimatedMount(ctx, activeMount, mountAnim, x, feetY, facingX, !!entity.moving, drawUnderMountGroundEffects);
      heroX = sync.riderX;
      heroFeetY = sync.riderFeetY;
      riderTilt = sync.riderTilt || 0;
    } else {
      // Remote player mounted 4-layer composite (mount shadow + under-mount rings -> animated mount -> snug rider!)
      const isFlyMount = !!(activeMount.canFly || activeMount.type === 'flying');
      const baseAlt = isFlyMount ? (activeMount.altitude || 28) : 0;
      const bob = isFlyMount ? (Math.sin(now * 5.0) * 5.0) : (entity.moving ? -Math.abs(Math.sin(animPhase * Math.PI)) * 6.0 : 0);
      const liveAlt = baseAlt + (isFlyMount ? bob : 0);
      const shScale = Math.max(0.48, 1 - liveAlt * 0.011);
      ctx.save();
      ctx.globalAlpha = Math.max(0.14, 0.32 - liveAlt * 0.004);
      drawGroundShadow(ctx, x, feetY + 2, (activeMount.drawW || 96) * 0.34 * shScale, (isFlyMount ? 8.5 : 10.5) * shScale);
      ctx.restore();
      drawUnderMountGroundEffects(ctx, x, feetY);

      const mSprite = activeMount.sprite || 'mount_wind_wolf';
      const rawMImg = assets.getImage(mSprite);
      const mImg = rawMImg ? getNormalizedMountImage(rawMImg, getMountNativeFacing(mSprite), 1) : null;
      const mTilt = isFlyMount ? ((facingX < 0 ? -1 : 1) * (entity.moving ? 0.06 : 0.02)) : 0;
      if (mImg) {
        const mw = activeMount.drawW || 96;
        const mh = activeMount.drawH || 74;
        const drawCenterY = isFlyMount ? (feetY - liveAlt - mh * 0.36) : (feetY + bob + 4 - mh * 0.5);
        ctx.save();
        ctx.translate(x, drawCenterY);
        if (mTilt) ctx.rotate(mTilt);
        if (facingX < 0) ctx.scale(-1, 1);
        ctx.drawImage(mImg, -mw / 2, -mh / 2, mw, mh);
        ctx.restore();
      }
      heroX = x + (activeMount.seatOffsetX || 0) * (facingX < 0 ? -1 : 1);
      heroFeetY = feetY + (activeMount.seatOffsetY || -20) - liveAlt + (isFlyMount ? 0 : bob);
      riderTilt = mTilt * 0.65;
    }
  } else if (kcAlt > 1 || kcActive) {
    // Khinh Công Aerial Flight: true altitude 28–36px + grounded separated shadow (~65%, alpha ~0.26) + velocity lean!
    const kcTr = computeKhinhCongFlightTransform({
      kcAlt,
      now,
      vx: entity.vx,
      maxSpeed: entity.maxSpeed || 240,
      facingX,
      moving: !!entity.moving,
    });
    ctx.save();
    ctx.globalAlpha = kcTr.shadowAlpha;
    drawGroundShadow(ctx, x, feetY, 18 * kcTr.shadowScale, 7 * kcTr.shadowScale);
    ctx.restore();
    heroFeetY = feetY - kcTr.altitudeY;
    riderTilt = kcTr.leanRad;
    drawKhinhCongWindCloud(ctx, heroX, heroFeetY, facingX, now, classColor);
  } else {
    drawGroundShadow(ctx, x, feetY, med || extraLift > 4 ? 14 : 18, 7);
  }

  // Layer 2 & 3 (ONLY when NOT mounted — when mounted these are strictly drawn UNDER the mount in Layer 1!)
  if (!mountRules.suppressRiderBackRings) {
    drawCultivationAuraBack(ctx, heroX, heroFeetY, entity.lv || 1, now, {
      ascended: !!entity.ascended,
      scale: worldScale,
      showAura: vis.showAura,
    });

    drawSpiritRingsBack(ctx, entity.rings, heroX, heroFeetY, now, {
      scale: worldScale,
      showSpiritRings: vis.showSpiritRings,
    });

    const eqPants = entity.eq?.pants;
    if (eqPants && vis.showSpiritRings) {
      const pCol = eqPants.auraColor || ITEM_COLORS[eqPants.t] || '#69f0ae';
      ctx.save();
      ctx.translate(heroX, heroFeetY - 2);
      ctx.scale(1, 0.36);
      ctx.strokeStyle = pCol;
      ctx.globalAlpha = 0.35 + Math.sin(now * 4.2) * 0.08;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, 19 * worldScale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  const gripArgs = {
    entity: isLocal ? entity : null,
    classId,
    classColor,
    weaponItem: entity.weaponItem || entity.eq?.weapon || null,
    weaponSpriteKey: entity.weaponSprite || null,
    weaponType: entity.weaponType || null,
    dir8,
    facingX,
    animState: activeMount ? 'mounted' : animState,
    animPhase,
    x: heroX,
    feetY: heroFeetY,
    worldScale: activeMount ? worldScale * 0.92 : worldScale,
    lungeX,
    lungeY,
    extraLift,
    extraRot: extraRot + riderTilt,
    attacking: !!entity.attacking,
    casting: !!entity.casting,
    meditating: med,
    khinhCong: kcActive,
    comboStep: entity.comboStep || 0,
    animProgress: entity.animProgress || 0,
    atkAngle: entity.atkAngle ?? entity.face ?? 0,
    activeSkillIdx: entity.activeSkillIdx || 0,
    now,
  };
  const isBespokeChar = typeof outfitKey === 'string' && outfitKey.startsWith('characters/');
  const gripPreview = isBespokeChar ? { zOrder: 'none' } : resolveWeaponGripTransform(gripArgs);

  // Layer 4: Back-facing Weapon (legacy outfits only — bespoke 46-char packs naturally hold their signature weapon in hand!)
  if (!isBespokeChar && gripPreview.zOrder === 'behind') {
    drawGrippedWeapon(ctx, gripArgs);
  }

  // Layer 5: Bespoke Class × Gender Character Body — 100% SAME HERO across Idle, Walk, Attack, Mounted, Khinh Công & Meditation!
  ctx.save();
  ctx.globalAlpha = alpha;
  const heroMoving = !activeMount && !kcActive && !med && (animState === 'run' || !!entity.moving);
  const resolvedPosture = activeMount ? 'mounted' : (kcActive ? 'fly' : (med ? 'meditate' : (entity.attacking || entity.casting ? 'attack' : (heroMoving ? 'run' : 'idle'))));
  const drewHero = drawHero8Dir(ctx, {
    x: heroX + lungeX * 0.6,
    feetY: heroFeetY + lungeY * 0.45 - extraLift,
    outfitKey,
    classId,
    gender,
    dir8,
    facingX,
    animState: resolvedPosture,
    animPhase,
    attacking: !!entity.attacking,
    casting: !!entity.casting,
    mounted: !!activeMount,
    mountedTuck: mountRules.mountedTuck,
    meditating: med,
    khinhCong: kcActive,
    inShallowWater: !kcActive && !!entity.inShallowWater,
    weaponItem: isBespokeChar ? (entity.weaponItem || entity.eq?.weapon || null) : null,
    worldScale: mountRules.riderScale,
    extraRot: extraRot + riderTilt,
    hitFlash: !!entity.hitFlash,
    alpha,
    now,
  });
  if (!drewHero) {
    // Fallback STILL uses exact same `outfitKey` — NEVER swaps to generic khinh_cong_* sprite!
    assets.drawAnimatedEntity(ctx, outfitKey, heroX, heroFeetY, 68 * mountRules.riderScale, 68 * mountRules.riderScale, {
      flipX: shouldFlipSprite(outfitKey, facingX),
      moving: heroMoving,
      now,
      phase: animPhase,
      meditating: med,
      khinhCong: kcActive,
      speedScale: walkSpeedScale,
      lungeX,
      lungeY,
      extraLift,
      extraRot: extraRot + riderTilt,
      hitFlash: !!entity.hitFlash,
    });
  }
  ctx.restore();

  // Layer 6: Front-facing Weapon + Hand-Over-Hilt Grip Overlay (legacy outfits only — ZERO weapon-sticker pasting on bespoke 46-char packs!)
  if (!isBespokeChar && gripPreview.zOrder !== 'behind') {
    drawGrippedWeapon(ctx, gripArgs);
  }

  // Layer 7 & 8: Spirit Rings FRONT + Cultivation Aura FRONT (suppressed on saddle when mounted — drawn under mount!)
  if (!mountRules.suppressRiderBackRings) {
    drawSpiritRingsFront(ctx, entity.rings, heroX, heroFeetY, now, {
      scale: worldScale,
      showSpiritRings: vis.showSpiritRings,
    });

    drawCultivationAuraFront(ctx, heroX, heroFeetY, entity.lv || 1, now, {
      ascended: !!entity.ascended,
      scale: worldScale,
      showAura: vis.showAura,
    });
  }

  // Layer 9: Guard Shield & Meditation Orbs
  if (typeof guardShieldFn === 'function') {
    guardShieldFn(ctx, heroX, heroFeetY - 22);
  }
  if (med) {
    ctx.save();
    ctx.fillStyle = entity.absorbing ? '#FDE047' : '#7DD3FC';
    for (let i = 0; i < 6; i++) {
      const a = now * (entity.absorbing ? 3.4 : 2.0) + i * 1.047;
      const rad = 26 + Math.sin(now * 4 + i) * 4;
      ctx.beginPath();
      ctx.arc(heroX + Math.cos(a) * rad, heroFeetY - 26 + Math.sin(a) * (rad * 0.42) - ((now * 18 + i * 7) % 18), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
