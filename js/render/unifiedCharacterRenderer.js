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
  const outfitKey = entity.outfitKey || getPlayerOutfitSprite(entity, gender, entity.appearance || null);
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

  // Meditation ground formation circle
  if (med) {
    ctx.save();
    ctx.translate(x, feetY - 2);
    ctx.scale(1, 0.45);
    ctx.rotate(now * (entity.absorbing ? 2.4 : 1.3));
    ctx.strokeStyle = entity.absorbing ? 'rgba(255, 213, 74, 0.70)' : 'rgba(128, 222, 234, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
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
    const lift = kcAlt > 1 ? kcAlt : 26;
    const altRatio = Math.min(1, lift / 28);
    ctx.save();
    ctx.globalAlpha = 0.28 - altRatio * 0.10;
    drawGroundShadow(ctx, x, feetY, 17 - altRatio * 5, 6.5 - altRatio * 2);
    ctx.restore();
    heroFeetY = feetY - lift;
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
  const gripPreview = resolveWeaponGripTransform(gripArgs);

  // Layer 4: Back-facing Weapon (Z-Order behind torso when facing North)
  if (gripPreview.zOrder === 'behind') {
    drawGrippedWeapon(ctx, gripArgs);
  }

  // Layer 5: Authentic Original Illustrated Hero Body
  ctx.save();
  ctx.globalAlpha = alpha;
  const heroMoving = !activeMount && !kcActive && (animState === 'run' || !!entity.moving);
  const pSprite = kcActive ? (gender === 'female' ? 'khinh_cong_female' : 'khinh_cong_male') : outfitKey;
  const drewHero = !kcActive && drawHero8Dir(ctx, {
    x: heroX + lungeX * 0.6,
    feetY: heroFeetY + lungeY * 0.45 - extraLift,
    outfitKey,
    gender,
    dir8,
    facingX,
    animState: activeMount ? 'mounted' : (heroMoving ? 'run' : 'idle'),
    animPhase,
    mounted: !!activeMount,
    meditating: med,
    inShallowWater: !!entity.inShallowWater,
    weaponItem: null, // Weapon aura handled cleanly by weaponGripSystem
    worldScale: activeMount ? worldScale * 0.92 : worldScale,
    extraRot: extraRot + riderTilt,
    hitFlash: !!entity.hitFlash,
    alpha,
    now,
  });
  if (!drewHero) {
    assets.drawAnimatedEntity(ctx, pSprite, heroX, heroFeetY, kcActive ? 70 : 66, kcActive ? 70 : 66, {
      flipX: shouldFlipSprite(pSprite, facingX),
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

  // Layer 6: Front-facing Weapon + Hand-Over-Hilt Grip Overlay
  if (gripPreview.zOrder !== 'behind') {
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
