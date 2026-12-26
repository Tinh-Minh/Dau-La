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
import { getCharacterVisualBundle } from './characterAppearanceRegistry.js';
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

function drawGroundShadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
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
 * Single Source of Truth for Hero Sprite Identity across ALL postures (normal / fly / meditate / mounted).
 * NEVER swaps the player's equipped outfit/appearance to an unrelated generic sprite!
 */
export function resolveUnifiedHeroSpriteKey(entity) {
  if (!entity) return 'characters/lamnganthao/male_showcase';
  const gender = entity.gender === 'female' ? 'female' : 'male';
  if (entity.appearance && entity.appearance.sprite) return entity.appearance.sprite;
  if (typeof entity.outfitKey === 'string' && entity.outfitKey.startsWith('characters/')) {
    return entity.outfitKey;
  }
  const classId = entity.classId || entity.factionId || null;
  if (classId) {
    return getCharacterVisualBundle(classId, gender).showcaseKey;
  }
  return entity.outfitKey || getPlayerOutfitSprite(entity, gender, entity.appearance || null);
}

function drawKhinhCongWindCloud(ctx, x, feetY, facingX, now, color = '#7DD3FC') {
  ctx.save();
  ctx.translate(x, feetY + 3);
  // Flowing translucent wind & spirit cloud ribbons directly beneath flying feet
  const drift = Math.sin(now * 7.2) * 3;
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.5, 'rgba(186, 230, 253, 0.42)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(-facingX * 4, 0, 26, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const oy = -2 + i * 3;
    const len = 16 + i * 5 + Math.sin(now * 9 + i * 2) * 3;
    ctx.beginPath();
    ctx.moveTo(-facingX * (4 + i * 3), oy);
    ctx.quadraticCurveTo(-facingX * (10 + i * 4), oy + drift * 0.35, -facingX * (4 + i * 3 + len), oy - 1);
    ctx.stroke();
  }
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

  // Compute exact hero position (on ground, on mount, or Khinh Công flight)
  let heroX = x;
  let heroFeetY = feetY;
  let riderTilt = 0;

  if (activeMount) {
    if (mountAnim) {
      const sync = drawAnimatedMount(ctx, activeMount, mountAnim, x, feetY, facingX, !!entity.moving);
      heroX = sync.riderX;
      heroFeetY = sync.riderFeetY;
      riderTilt = sync.riderTilt || 0;
    } else {
      // Remote player mounted clean composite (mount sprite + rider seated directly on saddle!)
      drawGroundShadow(ctx, x, feetY, 22, 8);
      const mSprite = activeMount.sprite || 'mount_wind_wolf';
      assets.drawAnimatedEntity(ctx, mSprite, x, feetY - (activeMount.altitude || 0), (activeMount.drawW || 86) * 0.9, (activeMount.drawH || 70) * 0.9, {
        flipX: shouldFlipSprite(mSprite, facingX),
        moving: !!entity.moving,
        now,
        phase: animPhase,
      });
      heroX = x + (activeMount.seatOffsetX || 0) * facingX;
      heroFeetY = feetY + (activeMount.seatOffsetY || -20) - (activeMount.altitude || 0);
    }
  } else if (kcAlt > 1 || kcActive) {
    // Khinh Công Aerial Flight: hover same exact hero cleanly above ground with wind/cloud ribbon below!
    const baseLift = kcAlt > 1 ? Math.max(24, kcAlt) : 28;
    const hoverBob = Math.sin(now * 5.0) * 3.8;
    const lift = baseLift + hoverBob;
    const altRatio = Math.min(1, lift / 32);
    ctx.save();
    ctx.globalAlpha = 0.26 - altRatio * 0.10;
    drawGroundShadow(ctx, x, feetY, 16 - altRatio * 5, 6 - altRatio * 2);
    ctx.restore();
    heroFeetY = feetY - lift;
    riderTilt = facingX * (entity.moving ? 0.11 : 0.05);
    drawKhinhCongWindCloud(ctx, heroX, heroFeetY, facingX, now, classColor);
  } else {
    drawGroundShadow(ctx, x, feetY, med || extraLift > 4 ? 14 : 18, 7);
  }

  // Layer 2: Ultra Instinct Cultivation Aura — BACK Layer (respecting `visibilityPrefs.showAura`)
  drawCultivationAuraBack(ctx, heroX, heroFeetY, entity.lv || 1, now, {
    ascended: !!entity.ascended,
    scale: worldScale,
    showAura: vis.showAura,
  });

  // Layer 3: Centered 2.5D Spirit Rings — BACK Arc (PI -> 2*PI, respecting `visibilityPrefs.showSpiritRings`)
  drawSpiritRingsBack(ctx, entity.rings, heroX, heroFeetY, now, {
    scale: worldScale,
    showSpiritRings: vis.showSpiritRings,
  });

  // Pants luminous foot aura (subtle solid ring, no dashed lines)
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
    meditating: med,
    khinhCong: kcActive,
    inShallowWater: !kcActive && !!entity.inShallowWater,
    weaponItem: isBespokeChar ? (entity.weaponItem || entity.eq?.weapon || null) : null,
    worldScale: activeMount ? worldScale * 0.92 : worldScale,
    extraRot: extraRot + riderTilt,
    hitFlash: !!entity.hitFlash,
    alpha,
    now,
  });
  if (!drewHero) {
    // Fallback STILL uses exact same `outfitKey` — NEVER swaps to generic khinh_cong_* sprite!
    assets.drawAnimatedEntity(ctx, outfitKey, heroX, heroFeetY, 68, 68, {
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

  // Layer 7: Centered 2.5D Spirit Rings — FRONT Arc (0 -> PI, wrapping in front of legs!)
  drawSpiritRingsFront(ctx, entity.rings, heroX, heroFeetY, now, {
    scale: worldScale,
    showSpiritRings: vis.showSpiritRings,
  });

  // Layer 8: Ultra Instinct Cultivation Aura — FRONT Rising Needles & Embers
  drawCultivationAuraFront(ctx, heroX, heroFeetY, entity.lv || 1, now, {
    ascended: !!entity.ascended,
    scale: worldScale,
    showAura: vis.showAura,
  });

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
