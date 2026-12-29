// v12: Overhauled Tribulation System (Anywhere outside safe cities!)
// - Vòng Lôi Vực Thiên Kiếp (r = 340px)
// - +500% Lightning Damage when ANY 2nd living cultivator/beast/NPC/companion enters the ring (persists 3s after exit)
// - Universal Lightning AoE Damage: bystanders/enemies/NPCs hit by lightning take IDENTICAL full lightning damage!
// - Friendly NPCs & companions auto-evade out of the 340px ring; hostile beasts can be lured in.
// - Ascension Tribulation (lv 63 -> 64): 9 waves of Cửu Tiêu Thần Lôi unlocking Thánh Thiên Giới!

import { xpNeed, realmLabel, realmIndex, ASCENSION_BOTTLENECK_LV } from '../config/constants.js';
import {
  getTribulationProfile,
  calcTribulationBoltDamage,
  TRIBULATION_WARNING_SEC,
  TRIBULATION_FAIL_HP_PCT,
  TRIBULATION_FAIL_XP_LOSS_PCT,
  TRIBULATION_FAIL_COOLDOWN_SEC,
  getBreakthroughItemForLevel,
} from '../config/balanceConstants.js';
import { countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { damageEquippedDurability } from './forging.js';
import {
  getFeatureFlag,
  beginTribulationSessionServer,
  resolveTribulationSessionServer,
  checkPendingTribulationServer,
} from '../services/liveOpsService.js';
import { computeInnateAndDantianBonuses } from '../config/cultivationTalents.js';
import { recalcStats, guardMax, getDetailedStats } from '../entities/player.js';
import { resetOverworldMonstersToHome } from '../entities/enemy.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import { audio } from '../core/audio.js';

export const TRIB_RADIUS = 340;

export function createTribulationState() {
  return {
    active: false,
    cx: 0,
    cy: 0,
    radius: TRIB_RADIUS,
    wave: 0,
    totalWaves: 3,
    timer: 0,
    strikes: [], // { x, y, r, delay, maxDelay, dmg, boosted }
    targetLv: 10,
    isAscension: false,
    skyAlpha: 0,
    flash: 0,
    // +500% Intruder rule state
    intruderActive: false,
    intruderCount: 0,
    intruderGrace: 0,
    damageMult: 1.0,
    warningBanner: '',
    warningTimer: 0,
    sessionId: null,
    consumedItemId: null,
  };
}

export function startTribulation(G, forceAscension = false) {
  const { P, tribulation: T } = G;
  if (!P || !T) return false;
  G._lastTribulationError = null;
  if (G.inHomestead || G.inSect || G.dungeon) {
    G._lastTribulationError = { code: 'SAFE_ZONE_BLOCKED', msg: 'Không thể độ kiếp bên trong Gia Viên, Sơn Môn hoặc Bí Cảnh!' };
    G.say?.('⚠️ Không thể độ kiếp bên trong Gia Viên, Sơn Môn hoặc Bí Cảnh! Hãy ra ngoài Đại Lục.', 3.5);
    return false;
  }
  const nowMs = Date.now();
  if ((P.tribCooldownUntil || 0) > nowMs) {
    const rem = Math.ceil((P.tribCooldownUntil - nowMs) / 1000);
    G._lastTribulationError = { code: 'COOLDOWN', rem, msg: `Còn ${rem} giây hồi phục kinh mạch.` };
    G.say?.(`⏳ Kinh mạch đang hồi phục sau Lôi Kiếp thất bại, còn ${rem}s nữa mới có thể độ kiếp lại!`, 3.2);
    return false;
  }
  const targetLv = forceAscension ? (ASCENSION_BOTTLENECK_LV + 1) : (P.lv + 1);
  const isAscension = forceAscension || P.lv === ASCENSION_BOTTLENECK_LV;

  // Stage 1: Mandatory Bottleneck Breakthrough Item (Tầng 7 -> Đại Cảnh Giới)
  let consumedItemId = null;
  if (getFeatureFlag('tribulation_bottleneck_item', true)) {
    const reqItem = getBreakthroughItemForLevel(isAscension ? ASCENSION_BOTTLENECK_LV : P.lv);
    if (reqItem) {
      const have = countMaterialInBag(P, reqItem.id);
      if (have < 1) {
        G._lastTribulationError = {
          code: 'MISSING_BREAKTHROUGH_ITEM',
          item: reqItem,
          msg: `Thiếu vật phẩm đột phá bắt buộc: [${reqItem.name}] (0/1)! Nơi kiếm: ${reqItem.sources}`,
        };
        G.say?.(`⚠️ Thiếu [${reqItem.name}] để vượt bình cảnh ${realmLabel(targetLv)}! Nguồn kiếm: ${reqItem.sources}`, 5.5);
        return false;
      }
      consumeMaterialFromBag(P, reqItem.id, 1);
      consumedItemId = reqItem.id;
    }
  }
  damageEquippedDurability(P, 3);
  const prof = getTribulationProfile(targetLv, isAscension);

  T.active = true;
  T.cx = P.x;
  T.cy = P.y;
  T.radius = TRIB_RADIUS;
  T.wave = 0;
  T.totalWaves = prof.totalWaves;
  T.profile = prof;
  T.timer = 1.1;
  T.strikes = [];
  T.targetLv = targetLv;
  T.isAscension = isAscension;
  T.skyAlpha = 0.72;
  T.flash = 0.3;
  T.intruderActive = false;
  T.intruderCount = 0;
  T.intruderGrace = 0;
  T.damageMult = 1.0;
  T.warningBanner = '';
  T.warningTimer = 0;
  T.sessionId = null;
  T.consumedItemId = consumedItemId;

  // Register anti-combat-logging session on Server (45s grace window)
  if (P.characterUid) {
    beginTribulationSessionServer({
      characterUid: P.characterUid,
      fromLv: P.lv,
      toLv: targetLv,
      itemId: consumedItemId || '',
      isAscension,
    }).then((res) => {
      if (res && res.ok && res.sessionId && T.active) {
        T.sessionId = res.sessionId;
      }
    }).catch(() => {});
  }
  if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('tribulation_begin');
  else if (typeof G.autoSave === 'function') G.autoSave();

  P.med = false;
  P.absorbing = null;
  audio.playThunder();
  G.say(
    isAscension
      ? `⚡ ĐẠI THIÊN KIẾP PHI THĂNG! Vượt qua ${T.totalWaves} đạo Cửu Tiêu Thần Lôi (xuyên 50% giáp, đạo cuối ×1.45)! Né vòng đỏ [Space] trong 0.9s!`
      : `⚡ THIÊN KIẾP GIÁNG LÂM! Vượt qua ${T.totalWaves} đạo Thiên Lôi (xuyên 50% giáp) để đột phá ${realmLabel(targetLv)}! Căn nhịp [Space] hoặc Khiên/Đan để sống sót!`,
    5.5
  );
  return true;
}

/**
 * Deterministic Tribulation Survival Simulator (unit-testable across all realms):
 *   - Standing still (`dodgeTiming = false, useShield = false, pillsUsed = 0`) MUST deal > 100% MaxHP (lethal!)
 *   - Clean counterplay (`dodgeTiming = true` + shield/pills) survives and completes breakthrough!
 */
export function simulateTribulationSurvival(P, targetLv = 8, { dodgeTiming = false, useShield = false, pillsUsed = 0, pillResistPct = 0 } = {}) {
  const st = getDetailedStats(P);
  const maxHp = Math.max(100, Number(P?.mhp ?? st.hp?.total) || 300);
  const avgDef = ((st.physicalDef?.total || 15) + (st.magicDef?.total || 15)) * 0.5;
  const prof = getTribulationProfile(targetLv, targetLv >= (ASCENSION_BOTTLENECK_LV + 1));
  const innate = computeInnateAndDantianBonuses(P, st.hp?.base || 160, st.mp?.base || 60);
  const daoHeartRedPct = Math.min(18, Math.max(0, (st.daoHeart?.total ?? innate.daoHeart ?? 0) * 0.18));
  const physiqueTribMult = Number(innate.tribulationDmgMultiplier || 1.0);
  let hp = maxHp;
  let totalDmg = 0;
  let pillsLeft = Math.max(0, Math.floor(Number(pillsUsed) || 0));
  const bolts = [];

  for (let w = 1; w <= prof.totalWaves; w++) {
    const rawDmg = calcTribulationBoltDamage({
      maxHp,
      wave: w,
      totalWaves: prof.totalWaves,
      minPct: prof.minPct,
      maxPct: prof.maxPct,
      finalMult: prof.finalMult,
      aftershockPct: prof.aftershockPct,
      avgDefense: avgDef,
      dodged: Boolean(dodgeTiming),
      shielded: Boolean(useShield),
      pillResistPct: Math.min(65, (Number(pillResistPct) || 0) + daoHeartRedPct),
      intruderMult: 1.0,
    });
    const dmg = Math.max(1, Math.round(rawDmg * physiqueTribMult));
    totalDmg += dmg;
    hp -= dmg;
    bolts.push({ wave: w, isFinal: w === prof.totalWaves, dmg });
    if (hp <= 0) {
      return { survived: false, finalHp: 0, maxHp, totalDmg, totalDmgPct: totalDmg / maxHp, totalWaves: prof.totalWaves, physiqueTribMult, daoHeartRedPct, bolts };
    }
    if (pillsLeft > 0 && hp < maxHp * 0.65) {
      hp = Math.min(maxHp, hp + Math.round(maxHp * 0.42));
      pillsLeft--;
    }
  }
  return { survived: true, finalHp: hp, maxHp, totalDmg, totalDmgPct: totalDmg / maxHp, totalWaves: prof.totalWaves, physiqueTribMult, daoHeartRedPct, bolts };
}

/**
 * Scans all living entities inside the 340px Tribulation Ring besides the player.
 */
export function scanTribulationIntruders(G) {
  const { tribulation: T, E, companions } = G;
  if (!T || !T.active) return [];
  const intruders = [];
  for (const e of (E || [])) {
    if (!e || e.dead || e.hp <= 0) continue;
    if (Math.hypot(e.x - T.cx, e.y - T.cy) <= T.radius) {
      intruders.push({ ent: e, kind: 'entity' });
    }
  }
  for (const c of (companions || [])) {
    if (!c || c.hp <= 0) continue;
    if (Math.hypot(c.x - T.cx, c.y - T.cy) <= T.radius) {
      intruders.push({ ent: c, kind: 'companion' });
    }
  }
  for (const f of (G.retinue || [])) {
    if (!f || f.hp <= 0) continue;
    if (Math.hypot(f.x - T.cx, f.y - T.cy) <= T.radius) {
      intruders.push({ ent: f, kind: 'retinue' });
    }
  }
  return intruders;
}

/**
 * Applies full lightning damage to EVERY living entity inside the strike blast radius!
 */
export function applyLightningBlast(G, strike, finalDmg) {
  const { P, E, companions, FX } = G;
  const hitR = strike.r + 14;

  // 1. Player check: Lôi Sát Xuyên Thấu (bỏ qua 50% Giáp/Kháng Phép) + Counterplay né [Space] 0.9s / Khiên / Đan!
  const distToPlayer = Math.hypot(P.x - strike.x, P.y - strike.y);
  if (distToPlayer < hitR) {
    const st = getDetailedStats(P);
    const avgDef = ((st.physicalDef?.total || 15) + (st.magicDef?.total || 15)) * 0.5;
    const innate = computeInnateAndDantianBonuses(P, st.hp?.base || 160, st.mp?.base || 60);
    const daoHeartRedPct = Math.min(18, Math.max(0, (st.daoHeart?.total ?? innate.daoHeart ?? 0) * 0.18));
    const physiqueTribMult = Number(innate.tribulationDmgMultiplier || 1.0);
    const pillRed = Math.min(
      65,
      (P.pillBuffs && P.pillBuffs.tribResist ? P.pillBuffs.tribResist.pct : 0) +
      (P.pillBuffs && P.pillBuffs.breakthrough ? P.pillBuffs.breakthrough.pct : 0) +
      daoHeartRedPct
    );
    const recentDash = (P._lastDashAt || 0) > 0 && (Date.now() - P._lastDashAt) <= 950;
    const dodgedCore = recentDash || distToPlayer > strike.r * 0.52;
    const hasShield = (P.shieldHp > 0 && P.shieldTimer > 0) || (P.gq || 0) > (guardMax(P) * 0.25);
    const prof = G.tribulation?.profile || getTribulationProfile(G.tribulation?.targetLv || P.lv + 1, G.tribulation?.isAscension);
    const basePlayerDmg = calcTribulationBoltDamage({
      maxHp: P.mhp || 300,
      wave: strike.wave || G.tribulation?.wave || 1,
      totalWaves: G.tribulation?.totalWaves || prof.totalWaves,
      minPct: prof.minPct,
      maxPct: prof.maxPct,
      finalMult: prof.finalMult,
      aftershockPct: prof.aftershockPct,
      avgDefense: avgDef,
      dodged: dodgedCore,
      shielded: hasShield,
      pillResistPct: pillRed,
      intruderMult: Math.max(strike.boosted ? 5.0 : 1.0, G.tribulation?.damageMult || 1.0),
    });
    const playerDmg = Math.max(1, Math.round(basePlayerDmg * physiqueTribMult));
    // Direct lethal HP strike (already accounts for 50%-pen defense, dodge, shield, and pills!)
    P.hp = Math.max(0, (P.hp || 0) - playerDmg);
    P.med = false;
    audio.playHit?.();
    const tag = dodgedCore ? '⚡ Né cạnh' : hasShield ? '🛡 Hộ Thể giảm' : '⚡ LÔI KIẾP';
    FX.push({ k: 't', x: P.x, y: P.y - 34, txt: `${tag} -${playerDmg}`, c: dodgedCore ? '#80deea' : '#ff1744', life: 1.05, m: 1.05 });
  }

  // 2. ALL other living entities (NPCs, Bosses, Beasts, Rivals, Guards) take FULL identical damage!
  for (const e of (E || [])) {
    if (!e || e.dead || e.hp <= 0) continue;
    const d = Math.hypot(e.x - strike.x, e.y - strike.y);
    if (d < hitR + (e.r || 14)) {
      e.hp -= finalDmg;
      e.hit = 0.25;
      const ang = Math.atan2(e.y - strike.y, e.x - strike.x);
      e.x += Math.cos(ang) * 28;
      e.y += Math.sin(ang) * 28;
      FX.push({ k: 't', x: e.x, y: e.y - 24, txt: `-${finalDmg} ⚡`, c: '#e040fb', life: 1.0, m: 1.0 });
      FX.push({ k: 'p', x: e.x, y: e.y, vx: Math.cos(ang) * 70, vy: Math.sin(ang) * 70, c: '#ff4081', r: 4, life: 0.45, m: 0.45 });
      if (e.hp <= 0) {
        e.hp = 0;
        if (G.onEnemyKilled) G.onEnemyKilled(e);
        else e.dead = 1;
      }
    }
  }

  // 3. Companions caught in blast also take full lightning damage!
  for (const c of (companions || [])) {
    if (!c || c.hp <= 0) continue;
    const d = Math.hypot(c.x - strike.x, c.y - strike.y);
    if (d < hitR + 12) {
      c.hp = Math.max(1, c.hp - finalDmg);
      const ang = Math.atan2(c.y - strike.y, c.x - strike.x);
      c.x += Math.cos(ang) * 24;
      c.y += Math.sin(ang) * 24;
      FX.push({ k: 't', x: c.x, y: c.y - 22, txt: `-${finalDmg} ⚡`, c: '#e040fb', life: 0.9, m: 0.9 });
    }
  }

  // 4. Deployed Disciples & Children (G.retinue) caught in blast take real lightning damage;
  //    if HP reaches 0, retreat safely outside the Lôi Vực to recover (never deleted from Sect/Family!)
  const T = G.tribulation;
  for (const f of (G.retinue || [])) {
    if (!f || f.hp <= 0) continue;
    const d = Math.hypot(f.x - strike.x, f.y - strike.y);
    if (d < hitR + (f.r || 14)) {
      f.hp -= finalDmg;
      const ang = Math.atan2(f.y - strike.y, f.x - strike.x);
      f.x += Math.cos(ang) * 24;
      f.y += Math.sin(ang) * 24;
      FX.push({ k: 't', x: f.x, y: f.y - 22, txt: `-${finalDmg} ⚡`, c: '#e040fb', life: 0.9, m: 0.9 });
      if (f.hp <= 0) {
        f.hp = 1;
        f.retreating = true;
        f.restTimer = Math.max(f.restTimer || 0, 10);
        if (T && T.active) {
          const outAng = Math.atan2(f.y - T.cy, f.x - T.cx) || 0;
          f.x = T.cx + Math.cos(outAng) * (T.radius + 60);
          f.y = T.cy + Math.sin(outAng) * (T.radius + 60);
        }
        if (typeof G.say === 'function') {
          G.say(`⚠️ ${f.nm} trúng Thiên Lôi trọng thương, tự rút ra ngoài Lôi Vực hồi phục!`, 3.5);
        }
      }
    }
  }
}

export function updateTribulation(G, dt) {
  const { P, tribulation: T, FX } = G;
  if (!T || !T.active) return;

  T.flash = Math.max(0, T.flash - dt * 2.5);
  if (T.warningTimer > 0) T.warningTimer = Math.max(0, T.warningTimer - dt);

  // Friendly NPCs & Companions automatically evade out of the 340px Lôi Vực!
  for (const e of (G.E || [])) {
    if (!e || e.dead || (e.t === 'npc' && e.hostile) || e.t === 'wolf' || e.t === 'rival' || e.t === 'hd' || e.boss) continue;
    const d = Math.hypot(e.x - T.cx, e.y - T.cy);
    if (d < T.radius + 45) {
      const ang = d > 1 ? Math.atan2(e.y - T.cy, e.x - T.cx) : 0;
      e.x += Math.cos(ang) * 145 * dt;
      e.y += Math.sin(ang) * 145 * dt;
    }
  }
  for (const c of (G.companions || [])) {
    if (!c || c.hp <= 0) continue;
    const d = Math.hypot(c.x - T.cx, c.y - T.cy);
    if (d < T.radius + 35) {
      const ang = d > 1 ? Math.atan2(c.y - T.cy, c.x - T.cx) : 0;
      c.x += Math.cos(ang) * 165 * dt;
      c.y += Math.sin(ang) * 165 * dt;
    }
  }
  for (const f of (G.retinue || [])) {
    if (!f || f.hp <= 0) continue;
    const d = Math.hypot(f.x - T.cx, f.y - T.cy);
    if (d < T.radius + 45) {
      const ang = d > 1 ? Math.atan2(f.y - T.cy, f.x - T.cx) : 0;
      f.x += Math.cos(ang) * 175 * dt;
      f.y += Math.sin(ang) * 175 * dt;
    }
  }

  // Scan for 2nd-person intruders inside 340px Lôi Vực -> +500% Lightning Damage!
  const intruders = scanTribulationIntruders(G);
  T.intruderCount = intruders.length;
  if (intruders.length > 0) {
    if (!T.intruderActive) {
      T.flash = 0.95;
      audio.playThunder();
    }
    T.intruderActive = true;
    T.intruderGrace = 3.0;
    T.damageMult = 5.0;
    T.warningBanner = 'THIÊN KIẾP LIÊN ĐỚI! CÓ KẺ XEN VÀO — SÁT THƯƠNG THIÊN LÔI TĂNG 500%!';
    T.warningTimer = 1.5;
  } else if (T.intruderGrace > 0) {
    T.intruderGrace = Math.max(0, T.intruderGrace - dt);
    T.damageMult = T.intruderGrace > 0 ? 5.0 : 1.0;
    if (T.intruderGrace <= 0) {
      T.intruderActive = false;
      T.warningBanner = '';
    }
  } else {
    T.intruderActive = false;
    T.damageMult = 1.0;
  }

  // Spawn next wave of lightning bolts (0.9s warning ring before each lethal strike!)
  T.timer -= dt;
  if (T.timer <= 0 && T.wave < T.totalWaves) {
    T.wave++;
    T.timer = T.isAscension ? 2.1 : 2.3;
    const prof = T.profile || getTribulationProfile(T.targetLv, T.isAscension);
    const isFinalWave = T.wave >= T.totalWaves;
    const baseDmg = calcTribulationBoltDamage({
      maxHp: P.mhp || 300,
      wave: T.wave,
      totalWaves: T.totalWaves,
      minPct: prof.minPct,
      maxPct: prof.maxPct,
      finalMult: prof.finalMult,
      aftershockPct: prof.aftershockPct,
      avgDefense: 18,
    });
    const boosted = T.damageMult >= 5.0;
    const radScale = boosted ? 1.45 : (isFinalWave ? 1.18 : 1.0);

    // 1 lock-on strike at player position with exact 0.9s warning circle!
    T.strikes.push({
      x: P.x,
      y: P.y,
      r: Math.round(72 * radScale),
      delay: TRIBULATION_WARNING_SEC,
      maxDelay: TRIBULATION_WARNING_SEC,
      dmg: baseDmg,
      wave: T.wave,
      isFinal: isFinalWave,
      boosted,
    });

    // Extra strikes inside the 340px Lôi Vực (and targeting intruders if any!)
    const extras = 1 + Math.floor(T.wave / 2) + (boosted ? 1 : 0);
    for (let i = 0; i < extras; i++) {
      let sx, sy;
      if (i === 0 && intruders.length > 0) {
        sx = intruders[0].ent.x;
        sy = intruders[0].ent.y;
      } else {
        const a = Math.random() * Math.PI * 2;
        const dist = 85 + Math.random() * (T.radius - 105);
        sx = T.cx + Math.cos(a) * dist;
        sy = T.cy + Math.sin(a) * dist;
      }
      T.strikes.push({
        x: sx,
        y: sy,
        r: Math.round(58 * radScale),
        delay: TRIBULATION_WARNING_SEC + 0.15 + i * 0.16,
        maxDelay: TRIBULATION_WARNING_SEC + 0.15 + i * 0.16,
        dmg: Math.round(baseDmg * 0.85),
        wave: T.wave,
        isFinal: isFinalWave,
        boosted,
      });
    }
    G.say(
      boosted
        ? `⚡ Đạo ${T.wave}/${T.totalWaves} — THIÊN KIẾP LIÊN ĐỚI (×500% SÁT THƯƠNG)!`
        : isFinalWave
          ? `⚡ ĐẠO SÉT CUỐI ${T.wave}/${T.totalWaves} (×1.45 SÁT THƯƠNG)! Lướt [Space] ngay trong 0.9s!`
          : `⚡ Đạo Thiên Lôi ${T.wave}/${T.totalWaves}! Cảnh báo 0.9s — Né tâm sét [Space] hoặc bật Khiên!`,
      2.1
    );
  }

  // Resolve active lightning strikes
  for (let i = T.strikes.length - 1; i >= 0; i--) {
    const s = T.strikes[i];
    s.delay -= dt;
    if (s.delay <= 0) {
      T.strikes.splice(i, 1);
      T.flash = s.boosted || T.damageMult >= 5.0 ? 1.0 : 0.75;
      audio.playThunder();
      const multNow = Math.max(s.boosted ? 5.0 : 1.0, T.damageMult || 1.0);
      const finalDmg = Math.round(s.dmg * multNow);
      FX.push({ k: 'bolt', x: s.x, y: s.y, r: s.r * (multNow >= 5 ? 1.35 : 1), life: 0.4, m: 0.4, boosted: multNow >= 5 });
      FX.push({ k: 'r', x: s.x, y: s.y, r: s.r * 1.2, c: multNow >= 5 ? '#ff1744' : '#a5f3fc', life: 0.48, m: 0.48 });

      applyLightningBlast(G, s, finalDmg);
      if (P.hp <= 0) {
        failTribulation(G);
        return;
      }
    }
  }

  // Complete!
  if (T.wave >= T.totalWaves && T.strikes.length === 0 && T.timer <= 0.8) {
    completeTribulation(G);
  }
}

function completeTribulation(G) {
  const { P, tribulation: T, FX } = G;
  const need = xpNeed(P.lv, P);
  P.xp = Math.max(0, P.xp - need);
  P.lv = Math.max(P.lv + 1, T.targetLv);
  const bonusPts = T.isAscension ? 25 : 15;
  P.statPts = (P.statPts || 0) + bonusPts;
  P.daoHeartBonus = Math.min(60, (Number(P.daoHeartBonus) || 0) + (T.isAscension ? 10 : 6));
  if (T.isAscension) P.ascended = true;

  recalcStats(P);
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.gq = guardMax(P);

  T.active = false;
  T.skyAlpha = 0;
  T.intruderActive = false;
  T.warningBanner = '';
  const resolvedSessionId = T.sessionId;
  T.sessionId = null;
  if (resolvedSessionId) {
    resolveTribulationSessionServer({ sessionId: resolvedSessionId, survived: true }).catch(() => {});
  }

  audio.playBreakthrough();
  FX.push({ k: 'r', x: P.x, y: P.y, r: 280, c: '#ffd54a', life: 1.2, m: 1.2 });
  G.say(
    T.isAscension
      ? `🌟 PHI THĂNG THÀNH CÔNG! Ngươi đã đạt ${realmLabel(P.lv)} (+${bonusPts} Điểm) và mở khóa THÁNH THIÊN GIỚI!`
      : `🌟 ĐỘ KIẾP THÀNH CÔNG! Đột phá lên ${realmLabel(P.lv)}! (+${bonusPts} Điểm Tiềm Năng)`,
    6
  );
  G.checkQuestProgress('lv');
  if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('breakthrough');
  else G.autoSave();
}

function failTribulation(G) {
  const { P, tribulation: T } = G;
  T.active = false;
  T.strikes = [];
  T.skyAlpha = 0;
  T.intruderActive = false;
  T.warningBanner = '';
  const failedSessionId = T.sessionId;
  T.sessionId = null;
  if (failedSessionId) {
    resolveTribulationSessionServer({ sessionId: failedSessionId, survived: false }).catch(() => {});
  }
  // Fair Failure Rules: revive at 30% HP, lose 15% current Tu Vi (NO level drop, NO gear break), 60s retry cooldown!
  P.xp = Math.max(0, Math.floor((P.xp || 0) * (1 - TRIBULATION_FAIL_XP_LOSS_PCT)));
  P.hp = Math.max(1, Math.round((P.mhp || 100) * TRIBULATION_FAIL_HP_PCT));
  P.mp = Math.max(0, Math.round((P.mmp || 50) * 0.5));
  P.tribCooldownUntil = Date.now() + TRIBULATION_FAIL_COOLDOWN_SEC * 1000;
  if (G.dungeon && typeof G.exitDungeon === 'function') {
    G.exitDungeon(true);
  } else if (G.inCelestialRealm) {
    P.x = 2100;
    P.y = 1400;
  } else {
    P.x = 460;
    P.y = 460;
    if (Array.isArray(G.E)) resetOverworldMonstersToHome(G.E);
  }
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.say(`💀 Độ Kiếp thất bại! Hồi sinh 30% HP, mất 15% Tu Vi hiện tại (không rớt cấp/không hỏng đồ). Hồi ${TRIBULATION_FAIL_COOLDOWN_SEC}s để độ kiếp lại!`, 5.5);
  G.autoSave();
}

/**
 * Anti-Combat-Logging check on character load/login:
 * If the player closed the tab or disconnected mid-Tribulation beyond the 45s Server grace window,
 * apply the exact -15% current Tu Vi failure penalty and 60s cooldown (NEVER refunds breakthrough item!).
 */
export async function checkAndApplyPendingTribulationPenalty(G) {
  const P = G?.P;
  if (!P || !P.characterUid) return { penalized: false };
  const res = await checkPendingTribulationServer(P.characterUid);
  if (res && res.ok && res.hasPendingFailure) {
    const xpLost = Math.floor((P.xp || 0) * TRIBULATION_FAIL_XP_LOSS_PCT);
    P.xp = Math.max(0, (P.xp || 0) - xpLost);
    P.hp = Math.max(1, Math.round((P.mhp || 100) * TRIBULATION_FAIL_HP_PCT));
    P.mp = Math.max(0, Math.round((P.mmp || 50) * 0.5));
    P.tribCooldownUntil = Date.now() + TRIBULATION_FAIL_COOLDOWN_SEC * 1000;
    G.say?.(
      res.message || `⚡ Phiên Độ Kiếp trước bị ngắt kết nối quá 45 giây nên tính thất bại (-15% Tu Vi hiện tại, không hoàn đan đột phá).`,
      6.5
    );
    if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('tribulation_combat_log_penalty');
    else if (typeof G.autoSave === 'function') G.autoSave();
    return { penalized: true, xpLost, res };
  }
  return { penalized: false, res };
}
