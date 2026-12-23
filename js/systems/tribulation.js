// v12: Overhauled Tribulation System (Anywhere outside safe cities!)
// - Vòng Lôi Vực Thiên Kiếp (r = 340px)
// - +500% Lightning Damage when ANY 2nd living cultivator/beast/NPC/companion enters the ring (persists 3s after exit)
// - Universal Lightning AoE Damage: bystanders/enemies/NPCs hit by lightning take IDENTICAL full lightning damage!
// - Friendly NPCs & companions auto-evade out of the 340px ring; hostile beasts can be lured in.
// - Ascension Tribulation (lv 81 -> 82): 9 waves of Cửu Tiêu Thần Lôi unlocking Thánh Thiên Giới!

import { xpNeed, realmLabel, realmIndex } from '../config/constants.js';
import { recalcStats, guardMax } from '../entities/player.js';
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
  };
}

export function startTribulation(G, forceAscension = false) {
  const { P, tribulation: T } = G;
  if (!P || !T) return false;
  if (G.inHomestead || G.inSect || G.dungeon) {
    G.say?.('⚠️ Không thể độ kiếp bên trong Gia Viên, Sơn Môn hoặc Bí Cảnh! Hãy ra ngoài Đại Lục.', 3.5);
    return false;
  }
  const targetLv = forceAscension ? 82 : (P.lv + 1);
  const isAscension = forceAscension || P.lv === 81;
  const rIdx = realmIndex(targetLv);

  T.active = true;
  T.cx = P.x;
  T.cy = P.y;
  T.radius = TRIB_RADIUS;
  T.wave = 0;
  T.totalWaves = isAscension ? 9 : Math.min(7, 3 + Math.floor(rIdx * 0.6));
  T.timer = 1.5;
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

  P.med = false;
  P.absorbing = null;
  audio.playThunder();
  G.say(
    isAscension
      ? `⚡ ĐẠI THIÊN KIẾP PHI THĂNG! Vượt qua 9 đợt Cửu Tiêu Thần Lôi để lên Chân Tiên & mở Thánh Thiên Giới!`
      : `⚡ THIÊN KIẾP GIÁNG LÂM! Vượt qua ${T.totalWaves} đợt Thiên Lôi để đột phá ${realmLabel(targetLv)}! (Cấm kẻ thứ 2 vào vòng Lôi Vực!)`,
    5
  );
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

  // 1. Player check (with Hộ Tâm Đan / Phá Cảnh Đan reduction)
  if (Math.hypot(P.x - strike.x, P.y - strike.y) < hitR) {
    const pillRed = Math.min(
      70,
      (P.pillBuffs && P.pillBuffs.tribResist ? P.pillBuffs.tribResist.pct : 0) +
      (P.pillBuffs && P.pillBuffs.breakthrough ? P.pillBuffs.breakthrough.pct : 0)
    );
    const playerDmg = Math.max(4, Math.round(finalDmg * (1 - pillRed / 100)));
    G.hurtPlayer(playerDmg, G.tribulation.targetLv, true);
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

  // Spawn next wave of lightning bolts
  T.timer -= dt;
  if (T.timer <= 0 && T.wave < T.totalWaves) {
    T.wave++;
    T.timer = T.isAscension ? 2.6 : 3.0;
    const baseDmg = Math.round(28 + T.targetLv * 4.5 + T.wave * 9);
    const boosted = T.damageMult >= 5.0;
    const radScale = boosted ? 1.45 : 1.0;

    // 1 lock-on strike at player position
    T.strikes.push({
      x: P.x,
      y: P.y,
      r: Math.round(68 * radScale),
      delay: 1.2,
      maxDelay: 1.2,
      dmg: baseDmg,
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
        const dist = 60 + Math.random() * (T.radius - 75);
        sx = T.cx + Math.cos(a) * dist;
        sy = T.cy + Math.sin(a) * dist;
      }
      T.strikes.push({
        x: sx,
        y: sy,
        r: Math.round(58 * radScale),
        delay: 1.3 + i * 0.2,
        maxDelay: 1.3 + i * 0.2,
        dmg: Math.round(baseDmg * 0.85),
        boosted,
      });
    }
    G.say(
      boosted
        ? `⚡ Đợt ${T.wave}/${T.totalWaves} — THIÊN KIẾP LIÊN ĐỚI (×500% SÁT THƯƠNG)!`
        : `⚡ Đợt Thiên Lôi ${T.wave}/${T.totalWaves}! Né vòng đỏ trong Lôi Vực!`,
      2.2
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
  const need = xpNeed(P.lv);
  P.xp = Math.max(0, P.xp - need);
  P.lv = Math.max(P.lv + 1, T.targetLv);
  const bonusPts = T.isAscension ? 25 : 15;
  P.statPts = (P.statPts || 0) + bonusPts;
  if (T.isAscension) P.ascended = true;

  recalcStats(P);
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.gq = guardMax(P);

  T.active = false;
  T.skyAlpha = 0;
  T.intruderActive = false;
  T.warningBanner = '';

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
  P.xp = Math.floor(P.xp * 0.72);
  P.hp = Math.round(P.mhp * 0.6);
  P.mp = Math.round(P.mmp * 0.6);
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
  G.say('💀 Độ Kiếp thất bại! Nguyên thần bị trọng thương, mất 28% Tu Vi hiện tại. Hãy chuẩn bị Hộ Tâm Đan rồi thử lại!', 5.5);
  G.autoSave();
}
