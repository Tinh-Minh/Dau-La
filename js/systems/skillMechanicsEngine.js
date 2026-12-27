// MOBA 14-Mechanic Skill Execution & Simulation Engine (`js/systems/skillMechanicsEngine.js`)
// Powers all 23 Cultivation Factions with real Liên Quân Mobile-grade gameplay mechanics:
//   1. cone_slash            2. line_pierce / beam_channel   3. volley_fan / moving_barrage
//   4. boomerang             5. hook_pull                    6. wall_barrier
//   7. blink_backstab / untargetable_slash                   8. stealth_empower
//   9. aa_steroid           10. chain_bounce                11. tether_link
//  12. shield_taunt_reflect 13. summon_or_trap (+dual laser) 14. multi_wave_or_execute
//  (+ styled ground_zone — strictly <= 1 per faction!)

import { WORLD_W, WORLD_H } from '../config/constants.js';
import { isPointInAnyWater } from '../config/worldData.js';
import { pointInRect } from '../core/collision.js';
import { guardMax, resolveAdaptiveDamageChannel } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { tryDamageRemotePlayers, tryDamageRemotePlayersOnSegment, canDealPvpDamageTo, dispatchPvpDamage } from '../services/realtimeMultiplayer.js';
import { tryDamageSectGates, enforceOpenWorldSectBarrier } from './openWorldSect.js';
import { playSkillVfx } from '../render/skillVfxEngine.js';
import {
  applySupportPackageToAllies,
  applyEnemyDebuff,
  calcSupportPower,
  healAlliedEntity,
  restoreMpToEntity,
} from './supportBuffSystem.js';

function num(v, fb = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

function applyCcTenacity(target, rawSec) {
  const sec = Math.max(0, num(rawSec, 0));
  if (sec <= 0) return 0;
  const tenacity = Math.max(0, Math.min(50, num(target?.tenacity ?? target?.stats?.tenacity, 0)));
  return Math.max(0.05, +(sec * (1 - tenacity / 100)).toFixed(3));
}

function pointToSegDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1, vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function mapBounds(G) {
  const maxW = G.dungeon ? (G.dungeon.w || 1200) : (G.inCelestialRealm ? 4200 : WORLD_W);
  const maxH = G.dungeon ? (G.dungeon.h || 900) : (G.inCelestialRealm ? 2800 : WORLD_H);
  return { maxW, maxH };
}

function clampPos(x, y, maxW, maxH) {
  return {
    x: Math.max(36, Math.min(maxW - 36, x)),
    y: Math.max(36, Math.min(maxH - 36, y)),
  };
}

/**
 * Intercept enemy projectiles hitting any active player `wall_barrier`!
 * Reflects projectile back if `wall.reflectBullets` is true (e.g., Thái Cực Phản Đạn Bích).
 */
export function interceptBulletByPlayerWalls(G, b) {
  if (!G || !Array.isArray(G.wallsActive) || G.wallsActive.length === 0) return false;
  if (!b || b.own === 'p' || b.own === 'p_fx') return false;
  for (const w of G.wallsActive) {
    if (!w || w.life <= 0) continue;
    const halfL = (w.length || 220) * 0.5;
    const ca = Math.cos(w.angle || 0), sa = Math.sin(w.angle || 0);
    const x1 = w.x - ca * halfL, y1 = w.y - sa * halfL;
    const x2 = w.x + ca * halfL, y2 = w.y + sa * halfL;
    if (pointToSegDist(b.x, b.y, x1, y1, x2, y2) <= (w.thickness || 24) * 0.65 + (b.r || 8)) {
      G.FX.push({ k: 'moba_vfx', mobaKind: 'cone_slash', x: b.x, y: b.y, angle: Math.atan2(-b.vy, -b.vx), r: 52, coneDeg: 90, c: w.color, c2: w.color2, life: 0.22, m: 0.22 });
      if (w.reflectBullets) {
        b.own = 'p';
        b.vx = -b.vx * 1.25;
        b.vy = -b.vy * 1.25;
        b.d = Math.max(b.d || 15, w.reflectDmg || 40);
        b.c = w.color || '#ffffff';
        b.life = 1.2;
        G.FX.push({ k: 't', x: b.x, y: b.y - 18, txt: '↩ Phản Đạn!', c: '#ffe082', life: 0.7, m: 0.7 });
        return false; // Reflected back as player bullet!
      }
      G.FX.push({ k: 't', x: b.x, y: b.y - 18, txt: '🛡 Chặn Đạn', c: w.color || '#ffd54f', life: 0.65, m: 0.65 });
      return true;
    }
  }
  return false;
}

/**
 * Execute any MOBA skill defined with one of the 14+ mechanics.
 * Returns `true` if handled cleanly by the MOBA engine.
 */
export function executeMobaSkill(G, s, i, aim, ctx) {
  const { P, sp, FX } = G;
  const { E, A, skillPower, pMult, c, c2, glyph, skillRange, applyHitExtras, applyLifeStealTotal, sanitizeDamage } = ctx;
  const supportPower = ctx.supportPower || calcSupportPower(P, sp);
  const mech = s.mechanic;
  if (!mech) return false;
  const a = aim.angle;
  const { maxW, maxH } = mapBounds(G);
  const walls = (G.dungeon && G.dungeon.walls) || G.walls || [];
  const checkWater = !G.dungeon && !G.inCelestialRealm && !G.inHomestead && !G.inSect;
  const isZeroDmgSupport = skillPower <= 0 && !s.maxHpDmgPct;
  const baseDmg = isZeroDmgSupport ? 0 : (A * skillPower * pMult + (s.maxHpDmgPct ? P.mhp * s.maxHpDmgPct : 0));
  const selfUid = String(G.user?.id || G._guestRtId || 'local_self');
  const selfName = P.name || 'Hỗ Trợ';

  const triggerSupportPkg = (ox, oy) => {
    if (!s.supportPkg) return;
    const pk = s.supportPkg;
    const healAmt = Math.round((pk.healBase || 0) + (pk.healMult || 0) * supportPower + (pk.healMaxHpPct || 0) * P.mhp);
    const shieldAmt = Math.round((pk.shieldBase || 0) + (pk.shieldMult || 0) * supportPower + (pk.shieldMaxHpPct || 0) * P.mhp);
    const mpAmt = Math.round((pk.mpBase || 0) + (pk.mpMaxPct || 0) * P.mmp);
    const effects = pk.effects ? {
      ...pk.effects,
      hotPerSec: pk.hotMult ? Math.round(pk.hotMult * supportPower) : (pk.effects.hotPerSec || 0),
    } : null;
    applySupportPackageToAllies(G, {
      originX: ox,
      originY: oy,
      radius: pk.radius || s.range || 360,
      buffKey: pk.buffKey || s.id,
      label: pk.label || s.n,
      effects,
      healAmt,
      mpAmt,
      shieldAmt,
      shieldDur: pk.shieldDur || s.shieldDur || 5.0,
      cleanse: !!(pk.cleanse || s.cleanse),
      reduceCdSec: pk.reduceCdSec || 0,
      includeSelf: pk.includeSelf !== false,
      maxLowHpTargets: pk.maxLowHpTargets || 0,
      color: c,
    });
  };

  const tagEnemyDebuff = (enemy) => {
    if (!s.enemyDebuff || !enemy || enemy.dead) return;
    const db = s.enemyDebuff;
    applyEnemyDebuff(enemy, db.key || `${s.id}_db`, {
      duration: db.duration || 4.5,
      enemyWeakenPct: db.enemyWeakenPct || 0,
      enemyVulnerablePct: db.enemyVulnerablePct || 0,
      sourceId: selfUid,
      sourceName: selfName,
    });
    if (db.enemyVulnerablePct > 0) {
      FX.push({ k: 't', x: enemy.x, y: enemy.y - 38, txt: `🎯 Điểm Yếu +${Math.round(db.enemyVulnerablePct * 100)}%`, c: '#ffab40', life: 0.95, m: 0.95 });
    } else if (db.enemyWeakenPct > 0) {
      FX.push({ k: 't', x: enemy.x, y: enemy.y - 38, txt: `⬇ Suy Yếu -${Math.round(db.enemyWeakenPct * 100)}%`, c: '#90caf9', life: 0.95, m: 0.95 });
    }
  };

  const skillDmgType = ctx.skillDmgType || (s.damageType === 'true' ? 'true' : resolveAdaptiveDamageChannel(P).damageType);
  const buildCcEffect = () => {
    const cc = {};
    if (s.s > 0) cc.slow = s.s;
    if (s.silenceDur > 0) cc.silence = s.silenceDur;
    if (s.stunDur > 0) cc.stun = s.stunDur;
    if (s.rootDur > 0) cc.root = s.rootDur;
    if (s.knockback > 0) cc.knockback = s.knockback;
    if (s.pullOnReturn) cc.pull = 60;
    return Object.keys(cc).length ? cc : null;
  };
  const pvpOpts = {
    isSkill: true,
    damageType: skillDmgType,
    armorPen: s.armorPen || 0,
    magicPen: s.magicPen || 0,
    skillId: s.id || mech,
    ccEffect: buildCcEffect(),
  };

  const safePvpCheck = (cx, cy, rad, dmg, extraOpts = null) => {
    if (isZeroDmgSupport || dmg <= 0) return;
    if (!G.inHomestead && !G.inSect) {
      const cleanDmg = sanitizeDamage(dmg, 1);
      tryDamageRemotePlayers(G, cx, cy, rad, cleanDmg, extraOpts ? { ...pvpOpts, ...extraOpts } : pvpOpts);
      tryDamageSectGates(G, cx, cy, rad, cleanDmg);
    }
  };

  const safePvpSegment = (x1, y1, x2, y2, halfW, dmg, extraOpts = null) => {
    if (isZeroDmgSupport || dmg <= 0) return;
    if (!G.inHomestead && !G.inSect) {
      const cleanDmg = sanitizeDamage(dmg, 1);
      tryDamageRemotePlayersOnSegment(G, x1, y1, x2, y2, halfW, cleanDmg, extraOpts ? { ...pvpOpts, ...extraOpts } : pvpOpts);
      tryDamageSectGates(G, (x1 + x2) * 0.5, (y1 + y2) * 0.5, Math.max(80, Math.hypot(x2 - x1, y2 - y1) * 0.5), cleanDmg);
    }
  };

  // Trigger allied Support Package immediately for buff/heal/cleanse/shield/immortal skills!
  if (s.supportPkg && !s.supportPkg.atTarget) {
    triggerSupportPkg(P.x, P.y);
  } else if (s.supportPkg && s.supportPkg.atTarget) {
    triggerSupportPkg(aim.x ?? P.x, aim.y ?? P.y);
  }

  // 1. CONE_SLASH — Sweeping glowing crescent arc (70°–150°) + optional short charge or ally wave
  if (mech === 'cone_slash') {
    audio.playSkill();
    if (s.chargeDist > 0) {
      const steps = 6;
      const prevX = P.x, prevY = P.y;
      for (let st = 1; st <= steps; st++) {
        const cx = Math.max(36, Math.min(maxW - 36, prevX + Math.cos(a) * (s.chargeDist * st / steps)));
        const cy = Math.max(36, Math.min(maxH - 36, prevY + Math.sin(a) * (s.chargeDist * st / steps)));
        if (checkWater && isPointInAnyWater(cx, cy, 14)) break;
        if (walls.some((w) => pointInRect(cx, cy, 14, w))) break;
        P.x = cx; P.y = cy;
      }
      enforceOpenWorldSectBarrier(G, prevX, prevY);
    }
    const rad = s.aoeRadius || s.range || 165;
    const coneDeg = s.coneDeg || 115;
    const halfAng = (coneDeg * Math.PI / 180) * 0.5;
    if (ctx.castEvent) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'cone_slash', x: P.x, y: P.y, angle: a, r: rad, coneDeg, c, c2, life: 0.44, m: 0.44 });
    }
    safePvpCheck(P.x + Math.cos(a) * rad * 0.5, P.y + Math.sin(a) * rad * 0.5, rad * 0.75, baseDmg);

    let totalDealt = 0;
    let hitCount = 0;
    const hits = s.multiHit || 1;
    if (!isZeroDmgSupport) {
      for (const e of E) {
        if (e.dead) continue;
        const dist = Math.hypot(e.x - P.x, e.y - P.y);
        const diff = Math.abs(((Math.atan2(e.y - P.y, e.x - P.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (dist <= rad + e.r && diff <= halfAng + 0.14) {
          hitCount++;
          for (let h = 0; h < hits; h++) {
            totalDealt += applyHitExtras(e, baseDmg / hits);
          }
          tagEnemyDebuff(e);
          if (s.healReduceDur > 0) e.healReduceTimer = Math.max(e.healReduceTimer || 0, s.healReduceDur);
          if (s.rootDur > 0) e.rooted = Math.max(e.rooted || 0, applyCcTenacity(e, s.rootDur));
          if (s.stunDur > 0) {
            const stSec = applyCcTenacity(e, s.stunDur);
            e.stunned = Math.max(e.stunned || 0, stSec);
            e.slow = Math.max(e.slow || 0, stSec);
          }
          if (s.fearDur) {
            const fa = Math.atan2(e.y - P.y, e.x - P.x);
            const pos = clampPos(e.x + Math.cos(fa) * 90, e.y + Math.sin(fa) * 90, maxW, maxH);
            e.x = pos.x; e.y = pos.y;
            e.slow = Math.max(e.slow || 0, s.fearDur);
          }
        }
      }
    }
    if (s.missingHpHealPerHit && hitCount > 0) {
      const hAmt = Math.max(5, Math.round((P.mhp - P.hp) * s.missingHpHealPerHit * Math.min(3, hitCount)));
      P.hp = Math.min(P.mhp, P.hp + hAmt);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${hAmt}`, c: '#69f0ae', life: 0.75, m: 0.75 });
    }
    if (s.grantShieldPct && hitCount > 0) {
      const sh = Math.round(P.mhp * s.grantShieldPct);
      P.shieldHp = Math.max(P.shieldHp || 0, sh);
      P.shieldTimer = Math.max(P.shieldTimer || 0, 4.0);
    }
    applyLifeStealTotal(totalDealt);
    return true;
  }

  // 2. LINE_PIERCE & BEAM_CHANNEL — Sharp piercing beam / channeled laser / sweeping wave corridor
  if (mech === 'line_pierce' || mech === 'beam_channel') {
    audio.playSkill();
    const len = Math.max(220, skillRange);
    const halfW = Math.max(22, (s.width || 56) * 0.5);
    const endX = P.x + Math.cos(a) * len;
    const endY = P.y + Math.sin(a) * len;
    if (ctx.castEvent) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: mech, x: P.x, y: P.y, x2: endX, y2: endY, angle: a, w: halfW * 2, range: len, c, c2, life: mech === 'beam_channel' ? 0.65 : 0.4, m: mech === 'beam_channel' ? 0.65 : 0.4 });
    }
    safePvpSegment(P.x, P.y, endX, endY, halfW, mech === 'beam_channel' ? baseDmg * 0.42 : baseDmg);

    if (mech === 'beam_channel') {
      if (!Array.isArray(G.activeBeams)) G.activeBeams = [];
      G.activeBeams.push({
        x: P.x, y: P.y, x2: endX, y2: endY,
        width: halfW * 2,
        dmgPerTick: sanitizeDamage(baseDmg * 0.34, 1),
        tickInterval: 0.32,
        tickTimer: 0.28,
        life: s.beamDur || 1.15,
        maxLife: s.beamDur || 1.15,
        color: c, color2: c2,
        slow: s.s || 1.5,
        stackTag: s.stackTag || null,
        stackApply: s.stackApply || 0,
        pushBack: s.knockback || 0,
        angle: a,
      });
    }

    let totalDealt = 0;
    let hitAny = false;
    if (s.reflectPct > 0) {
      P.reflectPct = Math.max(P.reflectPct || 0, s.reflectPct);
      P.reflectTimer = Math.max(P.reflectTimer || 0, s.shieldDur || 3.5);
    }
    if (!isZeroDmgSupport) {
      if (s.splitRefract2) {
        // Cửu Bảo S4: Mirror splits beam into 2 angled rays hitting up to 2 targets!
        const mx = P.x + Math.cos(a) * 95;
        const my = P.y + Math.sin(a) * 95;
        const remLen = Math.max(140, len - 95);
        const rays = [a - 0.42, a + 0.42].map((ra) => ({ x2: mx + Math.cos(ra) * remLen, y2: my + Math.sin(ra) * remLen }));
        let splitHits = 0;
        for (const e of E) {
          if (e.dead || splitHits >= 2) continue;
          const hitMain = pointToSegDist(e.x, e.y, P.x, P.y, mx, my) <= halfW + e.r;
          const hitFork = rays.some((r) => pointToSegDist(e.x, e.y, mx, my, r.x2, r.y2) <= halfW + e.r);
          if (hitMain || hitFork) {
            hitAny = true;
            splitHits++;
            totalDealt += applyHitExtras(e, baseDmg);
            tagEnemyDebuff(e);
          }
        }
      } else {
        for (const e of E) {
          if (e.dead) continue;
          if (pointToSegDist(e.x, e.y, P.x, P.y, endX, endY) <= halfW + e.r) {
            hitAny = true;
            const distScale = s.snipeScale ? (1 + Math.min(0.5, Math.hypot(e.x - P.x, e.y - P.y) / len * 0.5)) : 1.0;
            totalDealt += applyHitExtras(e, (mech === 'beam_channel' ? baseDmg * 0.42 : baseDmg) * distScale);
            tagEnemyDebuff(e);
            if (s.rootDur > 0) {
              e.rooted = Math.max(e.rooted || 0, applyCcTenacity(e, s.rootDur));
              FX.push({ k: 't', x: e.x, y: e.y - 34, txt: '🌿 Trói Chân', c: '#22c55e', life: 0.85, m: 0.85 });
            }
            if (s.stunDur > 0) {
              const stSec = applyCcTenacity(e, s.stunDur);
              e.stunned = Math.max(e.stunned || 0, stSec);
              e.slow = Math.max(e.slow || 0, stSec);
            }
            if (s.charmDur) {
              const pullA = Math.atan2(P.y - e.y, P.x - e.x);
              const pos = clampPos(e.x + Math.cos(pullA) * 75, e.y + Math.sin(pullA) * 75, maxW, maxH);
              e.x = pos.x; e.y = pos.y;
              e.slow = Math.max(e.slow || 0, s.charmDur);
            }
            if (s.silenceDur) {
              e.silenced = Math.max(e.silenced || 0, s.silenceDur);
              FX.push({ k: 't', x: e.x, y: e.y - 34, txt: '🔇 Câm Lặng', c: '#ffd54f', life: 0.85, m: 0.85 });
            }
          }
        }
      }
    }
    if (hitAny && s.cdRefundOnHit) {
      P.cd[i] = Math.max(0.5, (P.cd[i] || 0) - s.cdRefundOnHit);
    }
    if (s.healAlliesPct) {
      const h = Math.round(P.mhp * s.healAlliesPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.8, m: 0.8 });
    }
    applyLifeStealTotal(totalDealt);
    return true;
  }

  // 3. VOLLEY_FAN & MOVING_BARRAGE — Multi-arrow fan shotgun OR Hayate moving rapid-fire stream!
  if (mech === 'volley_fan' || mech === 'moving_barrage') {
    audio.playSkill();
    const cnt = s.fanCount || 5;
    const coneDeg = s.coneDeg || 55;
    if (mech === 'moving_barrage') {
      if (s.grantShieldPct) {
        const sh = Math.round(P.mhp * s.grantShieldPct);
        P.shieldHp = Math.max(P.shieldHp || 0, sh);
        P.shieldTimer = Math.max(P.shieldTimer || 0, s.barrageDur || 2.4);
      }
      P.movingBarrage = {
        timer: s.barrageDur || 2.2,
        shotsLeft: s.barrageShots || 7,
        interval: (s.barrageDur || 2.2) / (s.barrageShots || 7),
        shotCd: 0.02,
        dmgPerShot: sanitizeDamage(baseDmg / Math.max(3, (s.barrageShots || 7) * 0.55), 1),
        range: skillRange,
        color: c,
        color2: c2,
        shape: (sp.visualSignature && sp.visualSignature.particleShape === 'wind_blade') ? 'fan_wave' : 'dart',
      };
      FX.push({ k: 'moba_vfx', mobaKind: 'moving_barrage', x: P.x, y: P.y, angle: a, range: skillRange, fanCount: 3, coneDeg: 28, c, c2, life: 0.35, m: 0.35 });
      return true;
    }

    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'volley_fan', x: P.x, y: P.y, angle: a, range: skillRange * 0.45, fanCount: cnt, coneDeg, c, c2, life: 0.28, m: 0.28 });
    }
    if (isZeroDmgSupport) {
      return true;
    }
    const spreadRad = (coneDeg * Math.PI / 180);
    const spd = 560;
    const life = Math.max(0.42, skillRange / spd);
    for (let k = 0; k < cnt; k++) {
      const off = cnt > 1 ? ((k / (cnt - 1)) - 0.5) * spreadRad : 0;
      G.shoot(P.x + Math.cos(a + off) * 16, P.y + Math.sin(a + off) * 16, a + off, spd, sanitizeDamage(baseDmg * 0.52, 1), 'p', c, 9, P.lv, s.s || 0, {
        c2,
        shape: sp.id === 'hanbang' ? 'ice_shard' : sp.id === 'cothuvien' ? 'brush_ink' : 'dart',
        trail: (sp.visualSignature && sp.visualSignature.particleShape) || 'spark',
        life,
        stackTag: s.stackTag || null,
        stackApply: s.stackApply || 0,
        armorBreakDur: s.armorBreakDur || 0,
        mpRefund: s.mpRefundPerHit || 0,
      });
    }
    if (s.healAlliesPct) {
      const h = Math.round(P.mhp * s.healAlliesPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.8, m: 0.8 });
    }
    return true;
  }

  // 4. BOOMERANG — Flies straight out then curves back to live player position (hits twice!)
  if (mech === 'boomerang') {
    audio.playSkill();
    if (!Array.isArray(G.boomerangs)) G.boomerangs = [];
    const hasCustomVfx = Boolean(s.vfxRecipeId && ctx.castEvent);
    if (hasCustomVfx) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    }
    G.boomerangs.push({
      x: P.x + Math.cos(a) * 18,
      y: P.y + Math.sin(a) * 18,
      startX: P.x,
      startY: P.y,
      angle: a,
      maxDist: Math.max(240, skillRange),
      distTraveled: 0,
      returning: false,
      speed: 580,
      r: 28,
      dmgOut: sanitizeDamage(baseDmg * 0.65, 1),
      dmgBack: sanitizeDamage(baseDmg * 0.85, 1),
      hitOut: new Set(),
      hitBack: new Set(),
      color: c,
      color2: c2,
      vfxRecipeId: s.vfxRecipeId || null,
      skipVisual: hasCustomVfx,
      slow: s.s || 2.0,
      knockbackOut: s.knockback || 0,
      lifesteal: s.lifesteal || 0,
      healOnReturn: s.healOnReturn || 0,
      shieldOnReturn: s.shieldOnReturn || 0,
      pullOnReturn: !!s.pullOnReturn,
      armorBreakDur: s.armorBreakDur || 0,
      trail: [],
    });
    return true;
  }

  // 5. HOOK_PULL — Shoots fast chain/vine; latches first enemy and yanks right in front of caster!
  if (mech === 'hook_pull') {
    audio.playSkill();
    if (!Array.isArray(G.hooks)) G.hooks = [];
    G.hooks.push({
      x: P.x + Math.cos(a) * 18,
      y: P.y + Math.sin(a) * 18,
      angle: a,
      maxDist: Math.max(250, skillRange),
      dist: 0,
      speed: 740,
      retracting: false,
      latched: null,
      dmg: sanitizeDamage(baseDmg, 1),
      color: c,
      color2: c2,
      dualPushIfClose: !!s.dualPushIfClose,
      pullBoth: !!s.pullBoth,
    });
    return true;
  }

  // 6. WALL_BARRIER — Perpendicular energy wall blocking enemies & destroying/reflecting enemy bullets!
  if (mech === 'wall_barrier') {
    audio.playSkill();
    if (!Array.isArray(G.wallsActive)) G.wallsActive = [];
    if (s.dashBeforeWall > 0) {
      const prevX = P.x, prevY = P.y;
      const steps = 6;
      for (let st = 1; st <= steps; st++) {
        const cx = Math.max(36, Math.min(maxW - 36, prevX + Math.cos(a) * (s.dashBeforeWall * st / steps)));
        const cy = Math.max(36, Math.min(maxH - 36, prevY + Math.sin(a) * (s.dashBeforeWall * st / steps)));
        if (checkWater && isPointInAnyWater(cx, cy, 14)) break;
        if (walls.some((w) => pointInRect(cx, cy, 14, w))) break;
        P.x = cx; P.y = cy;
      }
      enforceOpenWorldSectBarrier(G, prevX, prevY);
    }
    const wx = s.dashBeforeWall ? (P.x - Math.cos(a) * 65) : (aim.x ?? (P.x + Math.cos(a) * Math.min(skillRange, 180)));
    const wy = s.dashBeforeWall ? (P.y - Math.sin(a) * 65) : (aim.y ?? (P.y + Math.sin(a) * Math.min(skillRange, 180)));
    if (G.wallsActive.length >= 4) G.wallsActive.shift();
    G.wallsActive.push({
      x: wx, y: wy,
      angle: a + Math.PI / 2, // Perpendicular to aim angle!
      length: s.wallWidth || 220,
      thickness: 26,
      life: s.wallDur || 4.0,
      maxLife: s.wallDur || 4.0,
      color: c, color2: c2, glyph,
      vfxRecipeId: s.vfxRecipeId || null,
      reflectBullets: !!s.reflectBullets,
      reflectDmg: isZeroDmgSupport ? 0 : sanitizeDamage(baseDmg, 1),
      touchDmg: isZeroDmgSupport ? 0 : sanitizeDamage(baseDmg * 0.45, 1),
      tickTimer: 0.2,
    });
    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, { ...ctx.castEvent, targetX: Math.round(wx), targetY: Math.round(wy) }, { isRemote: false });
    }
    if (!isZeroDmgSupport && s.knockback > 0) {
      safePvpCheck(wx, wy, 160, baseDmg * 0.55);
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - wx, e.y - wy) < 160) {
          const ka = Math.atan2(e.y - P.y, e.x - P.x);
          const pos = clampPos(e.x + Math.cos(ka) * s.knockback, e.y + Math.sin(ka) * s.knockback, maxW, maxH);
          e.x = pos.x; e.y = pos.y;
          applyHitExtras(e, baseDmg * 0.55);
        }
      }
    }
    return true;
  }

  // 7. BLINK_BACKSTAB & UNTARGETABLE_SLASH — Assassin blink behind target OR 5-cut untargetable pentagram!
  if (mech === 'blink_backstab' || mech === 'untargetable_slash') {
    audio.playDash ? audio.playDash() : audio.playSkill();
    const startX = P.x, startY = P.y;
    const rad = s.aoeRadius || 220;

    if (mech === 'untargetable_slash') {
      const cx = Math.round(aim.x ?? P.x);
      const cy = Math.round(aim.y ?? P.y);
      P.inv = Math.max(P.inv || 0, 0.95);
      P.untargetableTimer = 0.95;
      if (ctx.castEvent) {
        playSkillVfx(G, { ...ctx.castEvent, targetX: cx, targetY: cy, radius: rad }, { isRemote: false });
      } else {
        FX.push({ k: 'moba_vfx', mobaKind: 'untargetable_slash', x: cx, y: cy, angle: a, r: rad, c, c2, life: 0.72, m: 0.72 });
      }
      G.shake = Math.max(G.shake || 0, 0.35);
      safePvpCheck(cx, cy, rad, baseDmg);
      // Deflect / destroy enemy bullets caught inside whirlwind tornadoes (e.g. Thanh Phong S6)
      if (s.deflectBullets && Array.isArray(G.B)) {
        for (let bi = G.B.length - 1; bi >= 0; bi--) {
          const b = G.B[bi];
          if (!b || b.own === 'p' || b.own === 'p_fx') continue;
          if (Math.hypot((b.x || 0) - cx, (b.y || 0) - cy) <= rad + (b.r || 8)) {
            G.B.splice(bi, 1);
          }
        }
      }
      let totalDealt = 0;
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - cx, e.y - cy) <= rad + e.r) {
          totalDealt += applyHitExtras(e, baseDmg);
          if (s.stunDur > 0) {
            const stSec = applyCcTenacity(e, s.stunDur);
            e.stunned = Math.max(e.stunned || 0, stSec);
            e.slow = Math.max(e.slow || 0, stSec);
          }
        }
      }
      if (s.cleanse) { P.shockTimer = 0; if (P.pillBuffs?.poison) P.pillBuffs.poison = 0; }
      if (s.stealthBriefSec > 0) {
        P.stealthTimer = Math.max(P.stealthTimer || 0, s.stealthBriefSec);
        P.stealthVfxRecipeId = s.vfxRecipeId || null;
      }
      applyLifeStealTotal(totalDealt);
      return true;
    }

    const dashDist = Math.min(skillRange, s.dashDist || 250);
    let endX = startX, endY = startY;
    if (s.blinkBehind) {
      let target = null, bestD = dashDist + 110;
      for (const e of E) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - aim.x, e.y - aim.y);
        if (Math.hypot(e.x - startX, e.y - startY) <= dashDist + 90 && d < bestD) { bestD = d; target = e; }
      }
      if (target) {
        const ang = Math.atan2(target.y - startY, target.x - startX);
        const bx = Math.max(36, Math.min(maxW - 36, target.x + Math.cos(ang) * (target.r + 22)));
        const by = Math.max(36, Math.min(maxH - 36, target.y + Math.sin(ang) * (target.r + 22)));
        if (!walls.some((w) => pointInRect(bx, by, 14, w)) && (!checkWater || !isPointInAnyWater(bx, by, 14))) {
          endX = bx; endY = by;
        }
      }
    }
    if (endX === startX && endY === startY) {
      for (let st = 1; st <= 10; st++) {
        const cx = Math.max(36, Math.min(maxW - 36, startX + Math.cos(a) * (dashDist * st / 10)));
        const cy = Math.max(36, Math.min(maxH - 36, startY + Math.sin(a) * (dashDist * st / 10)));
        if (checkWater && isPointInAnyWater(cx, cy, 14)) break;
        if (walls.some((w) => pointInRect(cx, cy, 14, w))) break;
        endX = cx; endY = cy;
      }
    }
    P.x = endX; P.y = endY;
    enforceOpenWorldSectBarrier(G, startX, startY);
    endX = P.x; endY = P.y;
    P.inv = Math.max(P.inv || 0, 0.35);
    const finalBlinkEv = ctx.castEvent
      ? { ...ctx.castEvent, originX: Math.round(startX), originY: Math.round(startY), targetX: Math.round(endX), targetY: Math.round(endY) }
      : null;
    if (finalBlinkEv) {
      playSkillVfx(G, finalBlinkEv, { isRemote: false });
      ctx.onBroadcastFinalEvent?.(finalBlinkEv);
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'blink_backstab', x: startX, y: startY, x2: endX, y2: endY, c, c2, life: 0.42, m: 0.42 });
    }
    safePvpSegment(startX, startY, endX, endY, 64, baseDmg);
    safePvpCheck(endX, endY, 82, baseDmg);
    let totalDealt = 0;
    for (const e of E) {
      if (e.dead) continue;
      if (pointToSegDist(e.x, e.y, startX, startY, endX, endY) <= 58 + e.r || Math.hypot(e.x - endX, e.y - endY) <= 78 + e.r) {
        totalDealt += applyHitExtras(e, baseDmg);
      }
    }
    if (s.nextDualShot) {
      P.aaSteroid = { timer: 3.5, atkSpdBonus: 0.25, rangeBonus: 40, bonusDmgMult: 0.45, thirdHitEffect: 'dual', color: c, hits: 0 };
    }
    applyLifeStealTotal(totalDealt);
    return true;
  }

  // 8. STEALTH_EMPOWER — Invisibility + Speed boost + Guaranteed Crit Next Hit (or Mist Phase)
  if (mech === 'stealth_empower') {
    audio.playSkill();
    const dur = s.stealthDur || 3.0;
    P.stealthTimer = dur;
    P.stealthSpeedBonus = 0.35;
    P.stealthEmpowerMult = s.empowerMult || 2.2;
    P.stealthVfxRecipeId = s.vfxRecipeId || null;
    if (s.dodgeBonusPct > 0) P.inv = Math.max(P.inv || 0, 0.45);
    if (s.phaseInvuln) P.inv = Math.max(P.inv || 0, dur);
    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'stealth_empower', x: P.x, y: P.y, c, c2, life: 0.55, m: 0.55 });
    }
    FX.push({ k: 't', x: P.x, y: P.y - 78, txt: s.dodgeBonusPct > 0 ? '🐾 Mị Ảnh Dạ Hành' : '👁 Ẩn Thân', c: c2, life: 1.0, m: 1.0 });
    return true;
  }

  // 9. AA_STEROID — Basic Attack Overdrive + 3rd-Hit Passive Proc (AD / Fighter!)
  if (mech === 'aa_steroid') {
    audio.playSkill();
    if (s.hpSacrificePct > 0) {
      const mhp = Math.max(100, num(P.mhp, 100));
      const minFloor = Math.ceil(mhp * 0.15);
      const sac = Math.max(1, Math.round(num(P.hp, mhp) * s.hpSacrificePct));
      if (P.hp > minFloor) {
        P.hp = Math.max(minFloor, P.hp - sac);
      }
    }
    const dur = s.steroidDur || 5.0;
    P.aaSteroid = {
      timer: dur,
      atkSpdBonus: s.atkSpdBonus || 0.42,
      rangeBonus: s.rangeBonus || 65,
      bonusDmgMult: s.bonusDmgMult || 0.35,
      maxHpOnHitPct: s.maxHpOnHitPct || 0,
      lifeStealBonus: s.lifesteal || 0,
      thirdHitEffect: s.thirdHitEffect || 'burst',
      stackTag: s.stackTag || null,
      color: c,
      color2: c2,
      hits: 0,
    };
    if (s.whirlwindDur > 0) {
      P.orbitTimer = s.whirlwindDur;
      P.orbitCount = 4;
      P.orbitR = s.aoeRadius || 145;
      P.orbitDmg = sanitizeDamage(baseDmg * 0.32, 1);
      P.orbitTick = 0.35;
      P.orbitColor = c;
      P.orbitLifesteal = s.lifesteal || 0.15;
    }
    if (ctx.castEvent) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'aa_steroid', x: P.x, y: P.y, c, c2, life: 0.6, m: 0.6 });
    }
    return true;
  }

  // 10. CHAIN_BOUNCE — Zigzag lightning / poison / sonic arcs bouncing across 4–5 targets!
  if (mech === 'chain_bounce') {
    audio.playSkill();
    const maxB = Math.max(3, s.chainCount || 4);
    const hitSet = new Set();
    const pts = [{ x: P.x, y: P.y }];
    let cur = null, bestD = skillRange + 140;
    for (const e of E) {
      if (e.dead) continue;
      if (Math.hypot(e.x - P.x, e.y - P.y) > skillRange + 90) continue;
      const d = Math.hypot(e.x - aim.x, e.y - aim.y);
      if (d < bestD) { bestD = d; cur = e; }
    }
    let totalDealt = 0;
    let spreadStacks = 0;
    for (let b = 0; b < maxB && cur; b++) {
      hitSet.add(cur);
      pts.push({ x: cur.x, y: cur.y });
      if (s.spreadPoison && b === 0 && cur.skillStacks?.poison) spreadStacks = cur.skillStacks.poison;
      if (s.spreadPoison && b > 0 && spreadStacks > 0) {
        if (!cur.skillStacks) cur.skillStacks = {};
        cur.skillStacks.poison = Math.max(cur.skillStacks.poison || 0, spreadStacks);
      }
      totalDealt += applyHitExtras(cur, baseDmg * Math.max(0.65, 1 - b * 0.08));
      tagEnemyDebuff(cur);
      if (s.silenceDur) cur.silenced = Math.max(cur.silenced || 0, s.silenceDur);
      let nxt = null, nxtD = 260;
      for (const cand of E) {
        if (cand.dead || hitSet.has(cand)) continue;
        const dd = Math.hypot(cand.x - cur.x, cand.y - cur.y);
        if (dd < nxtD) { nxtD = dd; nxt = cand; }
      }
      cur = nxt;
    }
    if (pts.length === 1) pts.push({ x: aim.x, y: aim.y });
    safePvpCheck(aim.x ?? P.x, aim.y ?? P.y, Math.max(180, skillRange * 0.65), baseDmg);
    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, { ...ctx.castEvent, chainPoints: pts }, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'chain_bounce', x: P.x, y: P.y, points: pts, c, c2, life: 0.45, m: 0.45 });
    }
    if (s.healAlliesPct) {
      const h = Math.round(P.mhp * s.healAlliesPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.8, m: 0.8 });
    }
    applyLifeStealTotal(totalDealt);
    return true;
  }

  // 11. TETHER_LINK — Live undulating cord linking Caster <-> Ally (Buff/Undying) OR Enemy (Drain + Stun)!
  if (mech === 'tether_link') {
    audio.playSkill();
    if (!Array.isArray(G.tethers)) G.tethers = [];
    const isOffensive = !!s.tetherEnemy;
    let target = null;
    if (isOffensive) {
      let bestD = skillRange + 60;
      for (const e of E) {
        if (!e.dead) {
          const d = Math.hypot(e.x - aim.x, e.y - aim.y);
          if (Math.hypot(e.x - P.x, e.y - P.y) <= skillRange + 40 && d < bestD) { bestD = d; target = e; }
        }
      }
      if (!target && G.remotePlayers) {
        for (const rp of G.remotePlayers.values()) {
          if (!canDealPvpDamageTo(G, rp).allowed) continue;
          const d = Math.hypot(rp.x - aim.x, rp.y - aim.y);
          if (Math.hypot(rp.x - P.x, rp.y - P.y) <= skillRange + 40 && d < bestD) {
            bestD = d;
            target = rp;
            target._isRemotePvp = true;
          }
        }
      }
      if (target && !target._isRemotePvp) tagEnemyDebuff(target);
    } else {
      // Ally buff / self buff / summon link
      if (Array.isArray(G.summons) && G.summons.length > 0) target = G.summons[0];
      else if (Array.isArray(G.retinue) && G.retinue.length > 0) target = G.retinue[0];
      else if (Array.isArray(G.companions) && G.companions.length > 0) target = G.companions[0];
      // Cửu Bảo S1 solo fallback: when playing solo with no ally target, fire weak prism ray at nearest enemy!
      if (!target && s.soloFallbackDmg > 0) {
        let bestE = null, bestD = skillRange + 40;
        for (const e of E) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - P.x, e.y - P.y);
          if (d < bestD) { bestD = d; bestE = e; }
        }
        if (bestE) {
          target = bestE;
          const soloDealt = applyHitExtras(bestE, A * s.soloFallbackDmg * pMult);
          applyLifeStealTotal(soloDealt);
        }
      }
      if (!s.supportPkg && s.partyBuffPct) { P.partyBuffPct = Math.max(P.partyBuffPct || 0, s.partyBuffPct); P.partyBuffTimer = Math.max(P.partyBuffTimer || 0, s.tetherDur || 5.5); }
      if (!s.supportPkg && s.grantShieldPct) { const sh = Math.round(P.mhp * s.grantShieldPct); P.shieldHp = Math.max(P.shieldHp || 0, sh); P.shieldTimer = Math.max(P.shieldTimer || 0, s.tetherDur || 5.0); }
      if (!s.supportPkg && s.undyingDur) { P.undyingTimer = Math.max(P.undyingTimer || 0, s.undyingDur); }
      if (!s.supportPkg && s.selfHealPct) {
        const h = Math.round(P.mhp * s.selfHealPct);
        P.hp = Math.min(P.mhp, P.hp + h);
        FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.9, m: 0.9 });
      }
    }
    const tetherTx = target ? target.x : (aim.x ?? P.x + Math.cos(a) * 180);
    const tetherTy = target ? target.y : (aim.y ?? P.y + Math.sin(a) * 180);
    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, { ...ctx.castEvent, targetX: Math.round(tetherTx), targetY: Math.round(tetherTy) }, { isRemote: false });
    }
    G.tethers.push({
      target,
      tx: tetherTx,
      ty: tetherTy,
      vfxRecipeId: s.vfxRecipeId || null,
      isEnemy: isOffensive,
      maxRange: skillRange + 60,
      life: s.tetherDur || 3.5,
      maxLife: s.tetherDur || 3.5,
      tickTimer: 0.4,
      dps: (isOffensive && !isZeroDmgSupport) ? sanitizeDamage(baseDmg * 0.42, 1) : 0,
      stunAtEnd: !!s.stunAtEnd,
      healRatio: s.lifesteal || 0.45,
      mpRefundPerTick: s.mpRefundPerHit || 0,
      color: c,
      color2: c2,
    });
    return true;
  }

  // 12. SHIELD_TAUNT_REFLECT — Octagonal Vajra Bell / Counter Stance / Orbiting Shields / Taunt / Cleanse!
  if (mech === 'shield_taunt_reflect') {
    audio.playSkill();
    const dur = s.shieldDur || 4.5;
    if (s.shieldPct > 0) {
      const shVal = Math.max(25, Math.round(P.mhp * s.shieldPct));
      P.shieldHp = shVal; P.shieldMax = shVal; P.shieldTimer = dur;
    }
    if (s.reflectPct > 0) { P.reflectPct = s.reflectPct; P.reflectTimer = dur; }
    if (s.fullGuard) { P.gq = guardMax(P); P.guardFlash = 1.3; }
    if (s.cleanse) { P.shockTimer = 0; if (P.pillBuffs?.poison) P.pillBuffs.poison = 0; }
    if (s.selfHealPct) {
      const h = Math.round(P.mhp * s.selfHealPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.9, m: 0.9 });
    }
    if (s.cocoonInvuln) { P.inv = Math.max(P.inv || 0, 1.5); }
    if (s.orbitCount > 0) {
      P.orbitTimer = dur;
      P.orbitCount = s.orbitCount;
      P.orbitR = s.orbitVfxRecipeId ? 66 : (s.aoeRadius || 135);
      P.orbitDmg = sanitizeDamage(baseDmg * 0.45, 1);
      P.orbitTick = 0.45;
      P.orbitColor = c;
      P.orbitVfxRecipeId = s.orbitVfxRecipeId || s.vfxRecipeId || null;
      P.orbitLifesteal = s.lifesteal || 0;
    }
    if (ctx.castEvent) {
      playSkillVfx(G, ctx.castEvent, { isRemote: false });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'shield_taunt_reflect', x: P.x, y: P.y, tauntR: s.tauntRadius || 0, c, c2, life: 0.65, m: 0.65 });
    }
    // Lock #4: Zero-damage pure support ultimates (e.g. Cửu Bảo S6) STILL push back nearby enemies when s.knockback > 0!
    if (isZeroDmgSupport && s.knockback > 0) {
      const kbRad = s.aoeRadius || 240;
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - P.x, e.y - P.y) <= kbRad + e.r) {
          const ka = Math.atan2(e.y - P.y, e.x - P.x);
          const pos = clampPos(e.x + Math.cos(ka) * s.knockback, e.y + Math.sin(ka) * s.knockback, maxW, maxH);
          e.x = pos.x; e.y = pos.y;
          e.slow = Math.max(e.slow || 0, 1.2);
        }
      }
    }
    if (!isZeroDmgSupport && (s.tauntRadius > 0 || s.novaDmg)) {
      const rad = s.tauntRadius || s.aoeRadius || 170;
      if (baseDmg > 0) safePvpCheck(P.x, P.y, rad, baseDmg * 0.7);
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - P.x, e.y - P.y) <= rad + e.r) {
          if (s.tauntRadius > 0) { e.aggro = true; e.tauntTarget = P; e.slow = Math.max(e.slow || 0, 2.0); }
          if (baseDmg > 0) {
            applyHitExtras(e, baseDmg * 0.7);
            tagEnemyDebuff(e);
          }
        }
      }
    }
    return true;
  }

  // 13. SUMMON_OR_TRAP — Autonomous Puppet/Wolf/Pagoda OR Armed Trap OR Jump-Back Trap OR Dual-Star Laser!
  if (mech === 'summon_or_trap') {
    audio.playSkill();
    if (s.jumpBackDist > 0) {
      const dropX = P.x, dropY = P.y;
      const backA = a + Math.PI;
      for (let st = 1; st <= 8; st++) {
        const cx = Math.max(36, Math.min(maxW - 36, dropX + Math.cos(backA) * (s.jumpBackDist * st / 8)));
        const cy = Math.max(36, Math.min(maxH - 36, dropY + Math.sin(backA) * (s.jumpBackDist * st / 8)));
        if (checkWater && isPointInAnyWater(cx, cy, 14)) break;
        if (walls.some((w) => pointInRect(cx, cy, 14, w))) break;
        P.x = cx; P.y = cy;
      }
      enforceOpenWorldSectBarrier(G, dropX, dropY);
      if (!Array.isArray(G.traps)) G.traps = [];
      G.traps.push({
        x: dropX, y: dropY, angle: a, triggerR: s.trapRadius || 85, aoeR: s.aoeRadius || 125,
        dmg: sanitizeDamage(baseDmg, 1), slow: s.s || 2.0, armDelay: s.decoyPounce ? 0.55 : 0.12,
        life: s.trapDur || (s.decoyPounce ? 0.65 : 10), maxLife: s.trapDur || (s.decoyPounce ? 0.65 : 10),
        explodeOnExpire: !!s.decoyPounce,
        vfxRecipeId: s.vfxRecipeId || null,
        color: c, color2: c2, glyph,
      });
      if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
        playSkillVfx(G, { ...ctx.castEvent, originX: Math.round(dropX), originY: Math.round(dropY), targetX: Math.round(P.x), targetY: Math.round(P.y) }, { isRemote: false });
      } else {
        FX.push({ k: 'moba_vfx', mobaKind: 'blink_backstab', x: dropX, y: dropY, x2: P.x, y2: P.y, c, c2, life: 0.35, m: 0.35 });
      }
      return true;
    }

    if (s.dualStarLaser) {
      if (!Array.isArray(G.laserLinks)) G.laserLinks = [];
      const cx = aim.x ?? (P.x + Math.cos(a) * 200);
      const cy = aim.y ?? (P.y + Math.sin(a) * 200);
      const perp = a + Math.PI / 2;
      const half = 125;
      G.laserLinks.push({
        x1: cx - Math.cos(perp) * half, y1: cy - Math.sin(perp) * half,
        x2: cx + Math.cos(perp) * half, y2: cy + Math.sin(perp) * half,
        dmgPerTick: sanitizeDamage(baseDmg * 0.45, 1),
        tickTimer: 0.15,
        life: 3.5, maxLife: 3.5,
        color: c, color2: c2, slow: s.s || 2.0,
      });
      return true;
    }

    if (s.summonType) {
      if (!Array.isArray(G.summons)) G.summons = [];
      const sx = Math.max(48, Math.min(maxW - 48, aim.x ?? (P.x + Math.cos(a) * 110)));
      const sy = Math.max(48, Math.min(maxH - 48, aim.y ?? (P.y + Math.sin(a) * 110)));
      if (G.summons.length >= 3) G.summons.shift();
      G.summons.push({
        type: s.summonType,
        name: s.summonName || s.n,
        x: sx, y: sy,
        aimAngle: a,
        vfxRecipeId: s.vfxRecipeId || null,
        atk: isZeroDmgSupport ? 0 : Math.max(10, Math.round(A * (s.summonPower || 0.9))),
        life: s.summonDur || 10, maxLife: s.summonDur || 10,
        atkTimer: 0.45,
        slow: s.s || 0,
        color: c, color2: c2, glyph,
        isPagoda: s.summonType === 'pagoda' || s.summonType === 'banner' || s.summonType === 'seal_totem' || s.summonType === 'turret' || s.summonType === 'astrolabe',
        auraR: s.aoeRadius || 240,
        auraBuff: s.summonAuraBuff || null,
        r: s.ultimate ? 22 : 18,
      });
      if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
        playSkillVfx(G, { ...ctx.castEvent, targetX: Math.round(sx), targetY: Math.round(sy) }, { isRemote: false });
      } else {
        FX.push({ k: 'moba_vfx', mobaKind: 'multi_wave_or_execute', x: sx, y: sy, x2: sx, y2: sy, r: 90, w: 40, c, c2, glyph, life: 0.45, m: 0.45 });
      }
      return true;
    }

    // Hidden Trap (or autonomous crawling gear-mines!)
    if (!Array.isArray(G.traps)) G.traps = [];
    const tx = Math.round(Math.max(48, Math.min(maxW - 48, aim.x ?? (P.x + Math.cos(a) * 160))));
    const ty = Math.round(Math.max(48, Math.min(maxH - 48, aim.y ?? (P.y + Math.sin(a) * 160))));
    const trapCnt = Math.max(1, Math.min(3, s.trapCount || 1));
    for (let ti = 0; ti < trapCnt; ti++) {
      if (G.traps.length >= 6) G.traps.shift();
      const spreadOff = trapCnt > 1 ? ((ti === 0 ? -1 : 1) * 28) : 0;
      G.traps.push({
        castId: ctx.castEvent?.castId || null,
        x: Math.round(tx - Math.sin(a) * spreadOff),
        y: Math.round(ty + Math.cos(a) * spreadOff),
        vfxRecipeId: s.vfxRecipeId || null,
        chaseEnemy: !!s.chaseEnemy,
        triggerR: s.trapRadius || 85, aoeR: s.aoeRadius || 135,
        dmg: isZeroDmgSupport ? 0 : sanitizeDamage(baseDmg / trapCnt, 1), slow: s.s || 2.0, armDelay: 0.15,
        life: s.trapDur || 14, maxLife: s.trapDur || 14,
        color: c, color2: c2, glyph,
        stackTag: s.stackTag || null, stackApply: s.stackApply || 0,
        enemyDebuff: s.enemyDebuff || null,
      });
    }
    if (ctx.castEvent) {
      playSkillVfx(G, { ...ctx.castEvent, targetX: tx, targetY: ty }, { isRemote: false });
    }
    return true;
  }

  // 14. MULTI_WAVE_OR_EXECUTE — Sequential meteor/sword lanes OR vertical sky-cleave execute OR circular detonation (`aoe_detonate_burst`)!
  if (mech === 'multi_wave_or_execute') {
    audio.playSkill();
    const cx = Math.round(aim.x ?? (P.x + Math.cos(a) * Math.min(skillRange, 220)));
    const cy = Math.round(aim.y ?? (P.y + Math.sin(a) * Math.min(skillRange, 220)));
    if (s.waveCount > 1) {
      if (ctx.castEvent) {
        playSkillVfx(G, { ...ctx.castEvent, targetX: cx, targetY: cy, waveCount: s.waveCount, waveSpan: s.waveSpan || 240, waveRadius: s.waveRadius || 105 }, { isRemote: false });
      }
      if (!Array.isArray(G.delayedWaves)) G.delayedWaves = [];
      const count = s.waveCount;
      const span = s.waveSpan || 240;
      for (let k = 0; k < count; k++) {
        const frac = (k / Math.max(1, count - 1)) - 0.5;
        const wx = Math.max(48, Math.min(maxW - 48, cx + Math.cos(a) * span * frac));
        const wy = Math.max(48, Math.min(maxH - 48, cy + Math.sin(a) * span * frac));
        G.delayedWaves.push({
          delay: k * 0.18,
          x: wx, y: wy,
          r: s.waveRadius || 105,
          dmg: sanitizeDamage(baseDmg / Math.max(1.8, count * 0.55), 1),
          color: c, color2: c2, glyph,
          vfxRecipeId: s.vfxRecipeId || null,
          slow: s.s || 1.2,
          armorBreakDur: s.armorBreakDur || 0,
        });
      }
      return true;
    }

    // Single dramatic sky-cleave / execution slam OR circular poison detonation (`Dị Độc Bạo Phá` -> `aoe_detonate_burst`)!
    const rad = s.aoeRadius || 185;
    if (ctx.castEvent) {
      playSkillVfx(G, { ...ctx.castEvent, targetX: cx, targetY: cy, radius: rad }, { isRemote: false });
    } else if (s.stackDetonate) {
      FX.push({ k: 'moba_vfx', mobaKind: 'aoe_detonate_burst', x: cx, y: cy, x2: cx, y2: cy, r: rad, c, c2, glyph, life: 0.65, m: 0.65 });
    } else {
      FX.push({ k: 'moba_vfx', mobaKind: 'multi_wave_or_execute', x: P.x, y: P.y, x2: cx, y2: cy, r: rad, w: 72, c, c2, glyph, life: 0.65, m: 0.65 });
    }
    G.shake = Math.max(G.shake || 0, 0.35);
    safePvpCheck(cx, cy, rad, baseDmg);

    let totalDealt = 0;
    let killedAny = false;
    let hitCount = 0;
    if (!isZeroDmgSupport) {
      for (const e of E) {
        if (e.dead) continue;
        if (Math.hypot(e.x - cx, e.y - cy) <= rad + e.r) {
          hitCount++;
          const missingHp = Math.max(0, (e.mhp || e.maxHp || 100) - (e.hp || 0));
          const execBonus = s.executeMissingPct ? missingHp * s.executeMissingPct : 0;
          const wasAlive = !e.dead;
          totalDealt += applyHitExtras(e, baseDmg + execBonus);
          tagEnemyDebuff(e);
          if (s.pullDir === 'in') {
            const pa = Math.atan2(cy - e.y, cx - e.x);
            const pullD = Math.min(85, Math.hypot(cx - e.x, cy - e.y) * 0.55);
            const pos = clampPos(e.x + Math.cos(pa) * pullD, e.y + Math.sin(pa) * pullD, maxW, maxH);
            e.x = pos.x; e.y = pos.y;
          }
          if (s.rootDur > 0) e.rooted = Math.max(e.rooted || 0, applyCcTenacity(e, s.rootDur));
          if (s.silenceDur > 0) e.silenced = Math.max(e.silenced || 0, applyCcTenacity(e, s.silenceDur));
          if (s.stunDur > 0) {
            const stSec = applyCcTenacity(e, s.stunDur);
            e.stunned = Math.max(e.stunned || 0, stSec);
            e.slow = Math.max(e.slow || 0, stSec);
          }
          if (wasAlive && e.dead) killedAny = true;
        }
      }
    }
    if (s.missingHpHealPerHit > 0 && hitCount > 0) {
      const hAmt = Math.max(5, Math.round((P.mhp - P.hp) * s.missingHpHealPerHit * Math.min(4, hitCount)));
      P.hp = Math.min(P.mhp, P.hp + hAmt);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${hAmt}`, c: '#69f0ae', life: 0.75, m: 0.75 });
    }
    if (s.mpRefundPerHit > 0 && hitCount > 0) {
      const mAmt = Math.round(s.mpRefundPerHit * Math.min(5, hitCount));
      P.mp = Math.min(P.mmp || 120, (P.mp || 0) + mAmt);
    }
    if (s.spawnZoneDur > 0) {
      if (!Array.isArray(G.groundZones)) G.groundZones = [];
      if (G.groundZones.length >= 3) G.groundZones.shift();
      G.groundZones.push({
        x: cx, y: cy, r: rad,
        color: c, color2: c2, glyph,
        vfxRecipeId: s.vfxRecipeId || null,
        dmgPerTick: sanitizeDamage(baseDmg * 0.22, 1),
        tickInterval: 0.55, tickTimer: 0.45,
        life: s.spawnZoneDur, maxLife: s.spawnZoneDur,
        slow: s.s || 1.8,
        stackTag: s.stackTag || null,
        stackApply: 1,
      });
    }
    if (killedAny && s.resetCdOnKillSlot != null) {
      const slot = s.resetCdOnKillSlot;
      if (Array.isArray(P.cd) && P.cd[slot] > 0) P.cd[slot] *= 0.3;
    }
    if (killedAny && s.healOnKillPct) {
      const h = Math.round(P.mhp * s.healOnKillPct);
      P.hp = Math.min(P.mhp, P.hp + h);
      FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `+${h}`, c: '#69f0ae', life: 0.9, m: 0.9 });
    }
    applyLifeStealTotal(totalDealt);
    return true;
  }

  // 15. GROUND_ZONE (STRICTLY <= 1 per faction! Stylized rotating domain, never plain circle)
  if (mech === 'ground_zone') {
    audio.playSkill();
    if (!Array.isArray(G.groundZones)) G.groundZones = [];
    const rad = s.aoeRadius || 220;
    const cx = aim.x ?? P.x;
    const cy = aim.y ?? P.y;
    const dur = s.dotDur || 3.8;
    if (s.reflectPct > 0) {
      P.reflectPct = Math.max(P.reflectPct || 0, s.reflectPct);
      P.reflectTimer = Math.max(P.reflectTimer || 0, dur);
    }
    if (G.groundZones.length >= 3) G.groundZones.shift();
    G.groundZones.push({
      x: cx, y: cy, originX: P.x, originY: P.y, angle: a, r: rad,
      color: c, color2: c2, glyph,
      vfxRecipeId: s.vfxRecipeId || null,
      dmgPerTick: isZeroDmgSupport ? 0 : sanitizeDamage(baseDmg * 0.28, 1),
      tickInterval: 0.55, tickTimer: 0.45,
      life: dur, maxLife: dur,
      slow: s.s || 2.5,
      pullDir: s.pullDir || null,
      stackTag: s.stackTag || null,
      stackApply: s.stackApply || 0,
      silenceDur: s.silenceDur || 0,
      allyHealPerTick: s.zoneAllyHealMult ? Math.round(s.zoneAllyHealMult * supportPower) : 0,
      allyMpPerTick: s.supportPkg?.zoneMpPct ? Math.max(4, Math.round((P.mmp || 120) * s.supportPkg.zoneMpPct)) : 0,
      allyCleanse: !!s.zoneAllyCleanse,
    });
    if (ctx.castEvent && ctx.castEvent.vfxRecipeId) {
      playSkillVfx(G, { ...ctx.castEvent, targetX: Math.round(cx), targetY: Math.round(cy), radius: rad }, { isRemote: false });
    }
    if (!isZeroDmgSupport) {
      safePvpCheck(cx, cy, rad, baseDmg);
      let totalDealt = 0;
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - cx, e.y - cy) <= rad + e.r) {
          totalDealt += applyHitExtras(e, baseDmg * 0.45);
          tagEnemyDebuff(e);
          if (s.silenceDur) e.silenced = Math.max(e.silenced || 0, s.silenceDur);
        }
      }
      applyLifeStealTotal(totalDealt);
    }
    return true;
  }

  return false;
}

/**
 * Tick all live MOBA persistent entities every frame (`G.wallsActive`, `G.boomerangs`, `G.hooks`,
 * `G.tethers`, `G.laserLinks`, `G.activeBeams`, `G.delayedWaves`, `P.movingBarrage`, `P.aaSteroid`,
 * `P.stealthTimer`, `P.orbitTimer`, `P.undyingTimer`).
 */
export function updateMobaMechanics(G, dt) {
  const { P, FX } = G;
  if (!P) return;
  const safeDt = Math.min(Math.max(num(dt, 0), 0), 0.1);
  const E = (G.inHomestead || G.inSect || !Array.isArray(G.E)) ? [] : G.E;
  const { maxW, maxH } = mapBounds(G);

  // Lock #5 Runtime Hygiene: clear persistent orbitTimer/decoys cleanly on death or map change!
  const mapSig = `${G.dungeon ? G.dungeon.id : 'ow'}|${G.inCelestialRealm ? 1 : 0}|${G.inHomestead ? 1 : 0}|${G.inSect ? 1 : 0}`;
  if (P._lastMobaMapSig && P._lastMobaMapSig !== mapSig) {
    P.orbitTimer = 0; P.orbitCount = 0; P.orbitVfxRecipeId = null;
    P.stealthVfxRecipeId = null;
    if (Array.isArray(G.traps)) G.traps.length = 0;
    if (Array.isArray(G.wallsActive)) G.wallsActive.length = 0;
    if (Array.isArray(G.groundZones)) G.groundZones.length = 0;
    if (Array.isArray(G.tethers)) G.tethers.length = 0;
    if (Array.isArray(G.boomerangs)) G.boomerangs.length = 0;
    if (Array.isArray(G.activeBeams)) G.activeBeams.length = 0;
    if (Array.isArray(G.summons)) G.summons.length = 0;
  }
  P._lastMobaMapSig = mapSig;
  if ((P.hp || 0) <= 0 || P.isSpectating) {
    P.orbitTimer = 0; P.orbitCount = 0; P.orbitVfxRecipeId = null;
    P.stealthTimer = 0; P.stealthVfxRecipeId = null;
    if (Array.isArray(G.summons)) G.summons.length = 0;
  }
  // Autonomous clockwork crawler mines skittering gently toward nearest live enemy!
  if (Array.isArray(G.traps) && E.length > 0) {
    for (const tr of G.traps) {
      if (!tr || !tr.chaseEnemy || tr.visualOnly) continue;
      let nearest = null, bd = 320;
      for (const e of E) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - tr.x, e.y - tr.y);
        if (d < bd) { bd = d; nearest = e; }
      }
      if (nearest && bd > 12) {
        const step = 95 * safeDt;
        const ca = Math.atan2(nearest.y - tr.y, nearest.x - tr.x);
        const pos = clampPos(tr.x + Math.cos(ca) * step, tr.y + Math.sin(ca) * step, maxW, maxH);
        tr.x = pos.x; tr.y = pos.y;
      }
    }
  }

  if (P.stealthTimer > 0) {
    P.stealthTimer = Math.max(0, P.stealthTimer - safeDt);
    if (P.stealthTimer <= 0) P.stealthVfxRecipeId = null;
  }
  if (P.untargetableTimer > 0) P.untargetableTimer = Math.max(0, P.untargetableTimer - safeDt);
  if (P.undyingTimer > 0) P.undyingTimer = Math.max(0, P.undyingTimer - safeDt);
  if (P.aaSteroid && P.aaSteroid.timer > 0) {
    P.aaSteroid.timer = Math.max(0, P.aaSteroid.timer - safeDt);
    if (P.aaSteroid.timer <= 0) P.aaSteroid = null;
  }

  // Moving Barrage (Hayate style: move freely while firing rapid stream toward live cursor!)
  if (P.movingBarrage && P.movingBarrage.timer > 0 && P.movingBarrage.shotsLeft > 0) {
    const mb = P.movingBarrage;
    mb.timer -= safeDt;
    mb.shotCd -= safeDt;
    if (mb.shotCd <= 0) {
      mb.shotCd = mb.interval;
      mb.shotsLeft--;
      const ang = (G.controlMode === 'pc' && G.mouseWorld && G.mouseWorld.valid)
        ? Math.atan2(G.mouseWorld.y - P.y, G.mouseWorld.x - P.x)
        : (P.face || 0);
      G.shoot(P.x + Math.cos(ang) * 18, P.y + Math.sin(ang) * 18, ang + (Math.random() - 0.5) * 0.08, 620, mb.dmgPerShot, 'p', mb.color, 9, P.lv, 0, {
        c2: mb.color2, shape: mb.shape, trail: 'wind_blade', life: Math.max(0.45, mb.range / 620),
      });
    }
    if (mb.timer <= 0 || mb.shotsLeft <= 0) P.movingBarrage = null;
  }

  // Orbiting blades / wraiths / whirlwind spin
  if (P.orbitTimer > 0) {
    P.orbitTimer = Math.max(0, P.orbitTimer - safeDt);
    P.orbitTick = (P.orbitTick || 0) - safeDt;
    if (P.orbitTick <= 0) {
      P.orbitTick = 0.4;
      tryDamageRemotePlayers(G, P.x, P.y, P.orbitR || 140, P.orbitDmg || 25, { isSkill: true, skillId: 'orbit_blade' });
      let dealt = 0;
      for (const e of E) {
        if (!e.dead && Math.hypot(e.x - P.x, e.y - P.y) <= (P.orbitR || 140) + e.r) {
          dealt += G.hurtEnemy(e, P.orbitDmg || 25, false, false);
        }
      }
      if (P.orbitLifesteal > 0 && dealt > 0) {
        P.hp = Math.min(P.mhp, P.hp + Math.max(1, Math.round(dealt * P.orbitLifesteal)));
      }
    }
    if (P.orbitTimer <= 0) P.orbitCount = 0;
  }

  // Boomerangs
  if (Array.isArray(G.boomerangs)) {
    for (let i = G.boomerangs.length - 1; i >= 0; i--) {
      const bm = G.boomerangs[i];
      bm.trail.push({ x: bm.x, y: bm.y });
      if (bm.trail.length > 7) bm.trail.shift();
      if (!bm.returning) {
        const step = bm.speed * safeDt;
        bm.x += Math.cos(bm.angle) * step;
        bm.y += Math.sin(bm.angle) * step;
        bm.distTraveled += step;
        for (const e of E) {
          if (!e.dead && !bm.hitOut.has(e) && Math.hypot(e.x - bm.x, e.y - bm.y) <= bm.r + e.r) {
            bm.hitOut.add(e);
            const d = G.hurtEnemy(e, bm.dmgOut, false, false);
            if (bm.slow) e.slow = Math.max(e.slow || 0, bm.slow);
            if (bm.knockbackOut > 0) {
              const ka = Math.atan2(e.y - P.y, e.x - P.x);
              const pos = clampPos(e.x + Math.cos(ka) * bm.knockbackOut, e.y + Math.sin(ka) * bm.knockbackOut, maxW, maxH);
              e.x = pos.x; e.y = pos.y;
            }
            if (bm.lifesteal > 0 && d > 0) P.hp = Math.min(P.mhp, P.hp + Math.round(d * bm.lifesteal));
          }
        }
        if (G.remotePlayers) {
          for (const rp of G.remotePlayers.values()) {
            if (!bm.hitOut.has(rp.id) && Math.hypot(rp.x - bm.x, rp.y - bm.y) <= bm.r + 22 && canDealPvpDamageTo(G, rp).allowed) {
              bm.hitOut.add(rp.id);
              dispatchPvpDamage(G, { targetUserId: rp.id, rawDamage: bm.dmgOut, damageType: G.sp?.damageType === 'magic' ? 'magic' : 'physical', skillId: 'boomerang_out', ccEffect: bm.slow ? { slow: bm.slow } : null, isSkill: true });
            }
          }
        }
        if (bm.distTraveled >= bm.maxDist) bm.returning = true;
      } else {
        const dx = P.x - bm.x, dy = P.y - bm.y;
        const dist = Math.hypot(dx, dy);
        const step = bm.speed * 1.15 * safeDt;
        if (dist <= step + 20) {
          if (bm.healOnReturn > 0) P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * bm.healOnReturn));
          if (bm.shieldOnReturn > 0) { P.shieldHp = Math.max(P.shieldHp || 0, Math.round(P.mhp * bm.shieldOnReturn)); P.shieldTimer = Math.max(P.shieldTimer || 0, 3.5); }
          G.boomerangs.splice(i, 1);
          continue;
        }
        bm.x += (dx / dist) * step;
        bm.y += (dy / dist) * step;
        for (const e of E) {
          if (!e.dead && !bm.hitBack.has(e) && Math.hypot(e.x - bm.x, e.y - bm.y) <= bm.r + e.r) {
            bm.hitBack.add(e);
            const d = G.hurtEnemy(e, bm.dmgBack, false, false);
            if (bm.armorBreakDur) e.armorBreak = Math.max(e.armorBreak || 0, bm.armorBreakDur);
            if (bm.lifesteal > 0 && d > 0) P.hp = Math.min(P.mhp, P.hp + Math.round(d * bm.lifesteal));
            if (bm.pullOnReturn) {
              const pa = Math.atan2(P.y - e.y, P.x - e.x);
              const pos = clampPos(e.x + Math.cos(pa) * 55, e.y + Math.sin(pa) * 55, maxW, maxH);
              e.x = pos.x; e.y = pos.y;
            }
          }
        }
        if (G.remotePlayers) {
          for (const rp of G.remotePlayers.values()) {
            if (!bm.hitBack.has(rp.id) && Math.hypot(rp.x - bm.x, rp.y - bm.y) <= bm.r + 22 && canDealPvpDamageTo(G, rp).allowed) {
              bm.hitBack.add(rp.id);
              dispatchPvpDamage(G, { targetUserId: rp.id, rawDamage: bm.dmgBack, damageType: G.sp?.damageType === 'magic' ? 'magic' : 'physical', skillId: 'boomerang_back', ccEffect: bm.pullOnReturn ? { pull: 55 } : null, isSkill: true });
            }
          }
        }
      }
    }
  }

  // Hook Chains
  if (Array.isArray(G.hooks)) {
    for (let i = G.hooks.length - 1; i >= 0; i--) {
      const hk = G.hooks[i];
      const step = hk.speed * safeDt;
      if (!hk.retracting) {
        hk.x += Math.cos(hk.angle) * step;
        hk.y += Math.sin(hk.angle) * step;
        hk.dist += step;
        for (const e of E) {
          if (!e.dead && Math.hypot(e.x - hk.x, e.y - hk.y) <= 24 + e.r) {
            G.hurtEnemy(e, hk.dmg, false, false);
            if (hk.dualPushIfClose && Math.hypot(e.x - P.x, e.y - P.y) < 130) {
              const pa = Math.atan2(e.y - P.y, e.x - P.x);
              const pos = clampPos(e.x + Math.cos(pa) * 200, e.y + Math.sin(pa) * 200, maxW, maxH);
              e.x = pos.x; e.y = pos.y;
            } else {
              hk.latched = e;
              e.slow = Math.max(e.slow || 0, 1.4);
            }
            hk.retracting = true;
            break;
          }
        }
        if (!hk.retracting && G.remotePlayers) {
          for (const rp of G.remotePlayers.values()) {
            if (Math.hypot(rp.x - hk.x, rp.y - hk.y) <= 28 && canDealPvpDamageTo(G, rp).allowed) {
              dispatchPvpDamage(G, {
                targetUserId: rp.id,
                rawDamage: hk.dmg,
                damageType: G.sp?.damageType === 'magic' ? 'magic' : 'physical',
                skillId: 'hook_pull',
                ccEffect: hk.dualPushIfClose && Math.hypot(rp.x - P.x, rp.y - P.y) < 130 ? { knockback: 140 } : { pull: 130, slow: 1.4 },
                isSkill: true,
              });
              hk.retracting = true;
              break;
            }
          }
        }
        if (hk.dist >= hk.maxDist) hk.retracting = true;
      } else {
        const dx = P.x - hk.x, dy = P.y - hk.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= step + 48) {
          G.hooks.splice(i, 1);
          continue;
        }
        hk.x += (dx / dist) * step * 1.15;
        hk.y += (dy / dist) * step * 1.15;
        if (hk.latched && !hk.latched.dead) {
          const pos = clampPos(hk.x, hk.y, maxW, maxH);
          hk.latched.x = pos.x;
          hk.latched.y = pos.y;
        }
      }
    }
  }

  // Energy Walls (block enemy passage & burn/damage on contact!)
  if (Array.isArray(G.wallsActive)) {
    for (let i = G.wallsActive.length - 1; i >= 0; i--) {
      const w = G.wallsActive[i];
      w.life -= safeDt;
      w.tickTimer -= safeDt;
      const halfL = (w.length || 220) * 0.5;
      const ca = Math.cos(w.angle || 0), sa = Math.sin(w.angle || 0);
      const x1 = w.x - ca * halfL, y1 = w.y - sa * halfL;
      const x2 = w.x + ca * halfL, y2 = w.y + sa * halfL;
      const nx = -sa, ny = ca;
      for (const e of E) {
        if (e.dead) continue;
        const dist = pointToSegDist(e.x, e.y, x1, y1, x2, y2);
        if (dist < (w.thickness || 26) * 0.65 + e.r) {
          // Push enemy outside wall cleanly
          const side = ((e.x - w.x) * nx + (e.y - w.y) * ny) >= 0 ? 1 : -1;
          const pos = clampPos(e.x + nx * side * 12, e.y + ny * side * 12, maxW, maxH);
          e.x = pos.x; e.y = pos.y;
          if (w.tickTimer <= 0 && w.touchDmg > 0) {
            G.hurtEnemy(e, w.touchDmg, false, false);
          }
        }
      }
      if (w.tickTimer <= 0) {
        if (w.touchDmg > 0) tryDamageRemotePlayersOnSegment(G, x1, y1, x2, y2, (w.thickness || 26) * 0.65, w.touchDmg, { skillId: 'wall_barrier' });
        w.tickTimer = 0.65;
      }
      if (w.life <= 0) G.wallsActive.splice(i, 1);
    }
  }

  // Dual-Star Laser Links
  if (Array.isArray(G.laserLinks)) {
    for (let i = G.laserLinks.length - 1; i >= 0; i--) {
      const ll = G.laserLinks[i];
      ll.life -= safeDt;
      ll.tickTimer -= safeDt;
      if (ll.tickTimer <= 0) {
        ll.tickTimer = 0.45;
        tryDamageRemotePlayersOnSegment(G, ll.x1, ll.y1, ll.x2, ll.y2, 24, ll.dmgPerTick, { skillId: 'laser_link', ccEffect: ll.slow ? { slow: ll.slow } : null });
        for (const e of E) {
          if (!e.dead && pointToSegDist(e.x, e.y, ll.x1, ll.y1, ll.x2, ll.y2) <= 22 + e.r) {
            G.hurtEnemy(e, ll.dmgPerTick, false, false);
            if (ll.slow) e.slow = Math.max(e.slow || 0, ll.slow);
          }
        }
      }
      if (ll.life <= 0) G.laserLinks.splice(i, 1);
    }
  }

  // Energy Tethers
  if (Array.isArray(G.tethers)) {
    for (let i = G.tethers.length - 1; i >= 0; i--) {
      const te = G.tethers[i];
      te.life -= safeDt;
      te.tickTimer -= safeDt;
      if (te.isEnemy && te.target) {
        if (te.target.dead || Math.hypot(te.target.x - P.x, te.target.y - P.y) > te.maxRange) {
          G.tethers.splice(i, 1);
          continue;
        }
        if (te.tickTimer <= 0) {
          te.tickTimer = 0.55;
          if (te.target._isRemotePvp || G.remotePlayers?.has(te.target.id)) {
            if (te.dps > 0) {
              dispatchPvpDamage(G, {
                targetUserId: te.target.id,
                rawDamage: te.dps,
                damageType: G.sp?.damageType === 'magic' ? 'magic' : 'physical',
                skillId: 'tether_link',
                ccEffect: te.life <= 0.6 && te.stunAtEnd ? { stun: 1.4, root: 1.4 } : null,
                isSkill: true,
              });
            }
          } else {
            const d = G.hurtEnemy(te.target, te.dps, false, false);
            if (te.healRatio > 0 && d > 0) P.hp = Math.min(P.mhp, P.hp + Math.max(1, Math.round(d * te.healRatio)));
            if (te.mpRefundPerTick > 0 && d > 0) P.mp = Math.min(P.mmp || 120, (P.mp || 0) + te.mpRefundPerTick);
          }
        }
        if (te.life <= 0 && te.stunAtEnd) {
          te.target.slow = Math.max(te.target.slow || 0, 1.8);
          te.target.rooted = Math.max(te.target.rooted || 0, 1.4);
          FX.push({ k: 't', x: te.target.x, y: te.target.y - 30, txt: '⚡ Choáng!', c: '#ffd54f', life: 0.85, m: 0.85 });
        }
      }
      if (te.life <= 0) G.tethers.splice(i, 1);
    }
  }

  // Channeled Beams
  if (Array.isArray(G.activeBeams)) {
    for (let i = G.activeBeams.length - 1; i >= 0; i--) {
      const bm = G.activeBeams[i];
      bm.life -= safeDt;
      if (bm.visualOnly) {
        if (bm.life <= 0) G.activeBeams.splice(i, 1);
        continue;
      }
      bm.tickTimer -= safeDt;
      if (bm.tickTimer <= 0) {
        bm.tickTimer = bm.tickInterval || 0.32;
        tryDamageRemotePlayersOnSegment(G, bm.x, bm.y, bm.x2, bm.y2, (bm.width || 65) * 0.5, bm.dmgPerTick, { skillId: 'beam_channel', ccEffect: bm.slow ? { slow: bm.slow } : null });
        for (const e of E) {
          if (!e.dead && pointToSegDist(e.x, e.y, bm.x, bm.y, bm.x2, bm.y2) <= (bm.width || 65) * 0.5 + e.r) {
            G.hurtEnemy(e, bm.dmgPerTick, false, false);
            if (bm.slow) e.slow = Math.max(e.slow || 0, bm.slow);
            if (bm.stackTag && bm.stackApply) {
              if (!e.skillStacks) e.skillStacks = {};
              e.skillStacks[bm.stackTag] = Math.min(8, (e.skillStacks[bm.stackTag] || 0) + bm.stackApply);
            }
          }
        }
      }
      if (bm.life <= 0) G.activeBeams.splice(i, 1);
    }
  }

  // Sequential Meteor / Sword Corridor Waves
  if (Array.isArray(G.delayedWaves)) {
    for (let i = G.delayedWaves.length - 1; i >= 0; i--) {
      const wv = G.delayedWaves[i];
      wv.delay -= safeDt;
      if (wv.delay <= 0) {
        if (!wv.vfxRecipeId) {
          FX.push({ k: 'moba_vfx', mobaKind: 'multi_wave_or_execute', x: wv.x, y: wv.y, x2: wv.x, y2: wv.y, r: wv.r, w: 54, c: wv.color, c2: wv.color2, glyph: wv.glyph, life: 0.45, m: 0.45 });
        }
        tryDamageRemotePlayers(G, wv.x, wv.y, wv.r, wv.dmg, { isSkill: true, skillId: 'multi_wave', ccEffect: wv.slow ? { slow: wv.slow } : null });
        for (const e of E) {
          if (!e.dead && Math.hypot(e.x - wv.x, e.y - wv.y) <= wv.r + e.r) {
            G.hurtEnemy(e, wv.dmg, false, false);
            if (wv.slow) e.slow = Math.max(e.slow || 0, wv.slow);
            if (wv.armorBreakDur) e.armorBreak = Math.max(e.armorBreak || 0, wv.armorBreakDur);
          }
        }
        G.delayedWaves.splice(i, 1);
      }
    }
  }
}

