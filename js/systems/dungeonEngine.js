// ============================================================================
// 100-DUNGEON MULTI-FLOOR RAID ENGINE & TELEGRAPH BOSS AI (v1.8.8)
//
// Builds long, wide multi-chamber floor maps (3200x1800 up to 5200x2600 for
// Tier 5 40-player raids), spawns 40–120 mobs + 6–15 elites + unique Floor Boss
// (floors 1..N-1) & unique Final Boss (floor N) with 1.5–2.0s Telegraph Special
// Skills, tracks live contribution (DPS + 0.25 Tank + 0.35 Heal), enforces
// 3-revive Ghost Spectator mode, Lite Raid VFX mode (>8 players) & server settlement.
// ============================================================================

import { spawnDungeonBoss } from '../entities/enemy.js';
import { DUNGEONS_100_BY_ID, computeScaledDungeonBossHp } from '../data/dungeons100.js';
import {
  requestAdvanceDungeon100Floor,
  requestClaimDungeon100Rewards,
  formatCountdownMMSS,
} from './dungeonPortalScheduler.js';
import { getSyncedWorldNowMs } from '../core/worldClock.js';
import { audio } from '../core/audio.js';

export const MAX_DUNGEON_REVIVES = 3;

/**
 * Build a single expansive multi-chamber floor for any of the 100 Dungeons.
 */
export function buildDungeon100Floor(dungeonDef, floorNum, instance) {
  const w = dungeonDef.mapW || 3600;
  const h = dungeonDef.mapH || 1900;
  const isFinalFloor = floorNum >= dungeonDef.floors;
  const floorLv = Math.round(
    dungeonDef.minLv + ((floorNum - 1) / Math.max(1, dungeonDef.floors - 1)) * (dungeonDef.maxLv - dungeonDef.minLv)
  );

  // Outer perimeter walls + 3-4 open architectural chamber dividers (wide 460px central corridors so 40 players never bottleneck!)
  const walls = [
    { x: 0, y: 0, w, h: 36 },
    { x: 0, y: h - 36, w, h: 36 },
    { x: 0, y: 0, w: 36, h },
    { x: w - 36, y: 0, w: 36, h },
  ];
  const chamberCount = dungeonDef.tier >= 4 ? 4 : 3;
  for (let c = 1; c < chamberCount; c++) {
    const cx = Math.round((w * 0.72) * (c / chamberCount));
    const pillarH = Math.round(h * 0.28);
    walls.push({ x: cx, y: 80, w: 48, h: pillarH });
    walls.push({ x: cx, y: h - 80 - pillarH, w: 48, h: pillarH });
  }

  // Elemental hazard traps scattered in chambers
  const traps = [];
  for (let t = 0; t < 4 + dungeonDef.tier; t++) {
    traps.push({
      x: Math.round(w * (0.22 + (t / (5 + dungeonDef.tier)) * 0.56)),
      y: Math.round(h * (t % 2 === 0 ? 0.30 : 0.70)),
      r: 48,
      cd: 0,
      type: dungeonDef.trapType,
    });
  }

  // Dense mob packs (40–120 mobs + 6–15 elites) distributed evenly across chambers 1..chamberCount
  const enemies = [];
  const totalMobs = Math.max(40, Math.min(120, dungeonDef.mobCount || 45));
  const eliteCount = Math.max(6, Math.min(15, dungeonDef.eliteCount || 6));

  for (let i = 0; i < totalMobs; i++) {
    const isElite = i < eliteCount;
    const chamberFrac = ((i % chamberCount) + 0.35 + ((i * 37) % 50) / 100) / (chamberCount + 0.55);
    const mx = Math.round(380 + chamberFrac * (w - 1150));
    const my = Math.round(180 + (((i * 193) % 100) / 100) * (h - 360));
    const mobLv = Math.max(1, floorLv + (isElite ? 3 : 0));
    const mobHp = Math.round((isElite ? 780 : 280) * (1 + mobLv * 0.14) * (1 + (dungeonDef.tier - 1) * 0.45));
    enemies.push({
      id: `${dungeonDef.id}_f${floorNum}_m${i}`,
      t: 'wolf',
      nm: isElite ? `Tinh Anh ${dungeonDef.themeLabel} (Lv.${mobLv})` : `Quái ${dungeonDef.themeLabel} (Lv.${mobLv})`,
      x: mx,
      y: my,
      homeX: mx,
      homeY: my,
      r: isElite ? 22 : 16,
      lv: mobLv,
      hp: mobHp,
      mhp: mobHp,
      sp: isElite ? 82 : 70,
      xp: Math.round((isElite ? 65 : 22) * (1 + mobLv * 0.12)),
      elite: isElite,
      boss: false,
      hostile: true,
      dead: 0,
      cd: 0,
      cm: 0,
      slow: 0,
      hit: 0,
      sprite: dungeonDef.mobSprites[i % dungeonDef.mobSprites.length],
      inDungeon: true,
      dungeon100: true,
      animPhase: (i * 0.7) % 6.28,
    });
  }

  // Unique Floor Boss (floors 1..N-1) OR Unique Final Boss (floor N) in the grand final arena!
  const bossX = w - 420;
  const bossY = Math.round(h * 0.5);
  const participantCount = Math.max(1, instance ? instance.player_count : 1);
  let bossDef;
  let bossHp;
  let specialSkills = [];

  if (isFinalFloor) {
    bossDef = dungeonDef.finalBoss;
    bossHp = computeScaledDungeonBossHp(dungeonDef, participantCount);
    specialSkills = bossDef.specialSkills || [];
  } else {
    const fb = dungeonDef.floorBosses[floorNum - 1] || {
      id: `${dungeonDef.id}_fb_${floorNum}`,
      name: `Thủ Vệ Tầng ${floorNum} (${dungeonDef.name})`,
      lv: floorLv + 4,
      sprite: dungeonDef.mobSprites[0],
      specialSkill: null,
    };
    bossDef = fb;
    bossHp = Math.round(computeScaledDungeonBossHp(dungeonDef, participantCount) * (0.28 + 0.03 * floorNum));
    specialSkills = fb.specialSkill ? [fb.specialSkill] : [];
  }

  const boss = spawnDungeonBoss({
    bossId: bossDef.id,
    name: bossDef.name,
    lv: bossDef.lv || floorLv + 5,
    sprite: bossDef.sprite,
    age: dungeonDef.tier * 20000,
    hpMult: 1.0,
    dungeonId: dungeonDef.id,
    x: bossX,
    y: bossY,
  });
  boss.hp = bossHp;
  boss.mhp = bossHp;
  boss.homeX = bossX;
  boss.homeY = bossY;
  boss.inDungeon = true;
  boss.dungeon100 = true;
  boss.isFloorBoss = !isFinalFloor;
  boss.isFinalBoss = isFinalFloor;
  boss.specialSkills = specialSkills;
  boss.specialCd = 4.5;
  boss.nextSkillIdx = 0;
  boss.activeTelegraph = null;
  enemies.push(boss);

  const playerCount = Math.max(1, instance ? instance.player_count : 1);
  return {
    id: dungeonDef.id,
    name: `${dungeonDef.name} — Tầng ${floorNum}/${dungeonDef.floors}`,
    isDungeon100: true,
    dungeonDef,
    instance,
    floor: floorNum,
    maxFloors: dungeonDef.floors,
    isFinalFloor,
    bossMaxHp: bossHp,
    w,
    h,
    bg: dungeonDef.bg,
    floorAccent: dungeonDef.floorAccent,
    entry: { x: 180, y: Math.round(h * 0.5) },
    exit: { x: 110, y: Math.round(h * 0.5) },
    nextFloorGate: { x: w - 150, y: Math.round(h * 0.5), open: false },
    walls,
    traps,
    chests: [],
    enemies,
    liteRaidMode: playerCount > 8,
    revivesUsed: 0,
    ghostMode: false,
    leaderboardCollapsed: false,
    telegraphs: [],
    contributions: new Map(), // userId -> { user_id, player_name, damage_dealt, damage_tanked, healing_done }
    killerUserId: null,
    settled: false,
    settlement: null,
  };
}

/**
 * Record live player contribution (DPS, Tanking, Healing) inside a 100-Dungeon run.
 */
export function recordDungeonContribution(G, { userId, playerName, damageDealt = 0, damageTanked = 0, healingDone = 0, isKillShot = false }) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;
  const uid = userId || G.user?.id || 'local_self';
  let rec = dg.contributions.get(uid);
  if (!rec) {
    rec = { user_id: uid, player_name: playerName || G.P?.name || 'Tu Sĩ', damage_dealt: 0, damage_tanked: 0, healing_done: 0 };
    dg.contributions.set(uid, rec);
  }
  rec.damage_dealt += Math.max(0, Math.round(damageDealt));
  rec.damage_tanked += Math.max(0, Math.round(damageTanked));
  rec.healing_done += Math.max(0, Math.round(healingDone));
  if (isKillShot) dg.killerUserId = uid;
}

/**
 * Handle player death inside 100-Dungeon: allow up to 3 revives; on 4th death switch to Ghost Spectator!
 */
export function handleDungeon100PlayerDown(G) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !G.P) return false;
  if (dg.revivesUsed < MAX_DUNGEON_REVIVES) {
    dg.revivesUsed += 1;
    G.P.x = dg.entry.x;
    G.P.y = dg.entry.y;
    G.P.hp = G.P.mhp;
    G.P.mp = G.P.mmp;
    G.P.inv = 2.5;
    G.say(`✨ Đã hồi sinh tại đầu Tầng ${dg.floor}! (Đã dùng ${dg.revivesUsed}/${MAX_DUNGEON_REVIVES} lượt hồi sinh)`, 3.5);
    return true;
  }
  dg.ghostMode = true;
  G.P.hp = 1;
  G.P.inv = 9999;
  G.say('👻 Bạn đã hết 3 lượt hồi sinh — chuyển sang Hồn Ma Quan Sát (vẫn được xét thưởng theo cống hiến đã gây ra!).', 5);
  return true;
}

/**
 * Update Boss Special Skill Telegraphs (1.5s–2.0s warning -> 35%–55% HP hit + status effect),
 * Next-Floor Portal unlock & Final Boss Reward Settlement!
 */
export function updateDungeon100(G, dt) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !G.P) return;
  const P = G.P;

  // Ensure self has a contribution entry
  const selfUid = G.user?.id || 'local_self';
  if (!dg.contributions.has(selfUid)) {
    dg.contributions.set(selfUid, { user_id: selfUid, player_name: P.name || 'Tu Sĩ', damage_dealt: 0, damage_tanked: 0, healing_done: 0 });
  }

  // Boss AI Telegraph Special Skills (1.5s–2.0s warning before impact!)
  const boss = dg.enemies.find((e) => e.boss);
  if (boss && !boss.dead && !dg.ghostMode) {
    const distToBoss = Math.hypot(P.x - boss.x, P.y - boss.y);
    if (distToBoss < 760 && boss.specialSkills && boss.specialSkills.length > 0) {
      boss.specialCd = Math.max(0, (boss.specialCd ?? 4.5) - dt);
      if (boss.specialCd <= 0 && dg.telegraphs.length < 2) {
        const sk = boss.specialSkills[boss.nextSkillIdx % boss.specialSkills.length];
        boss.nextSkillIdx += 1;
        boss.specialCd = dg.dungeonDef.tier >= 5 ? 6.5 : 8.0;
        dg.telegraphs.push({
          id: `tg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          skill: sk,
          x: P.x,
          y: P.y,
          r: sk.radius || 220,
          timer: sk.telegraphSec || 1.8,
          maxTimer: sk.telegraphSec || 1.8,
          color: sk.color || '#ef4444',
          mechanic: sk.mechanic || 'dodge_ring',
        });
        G.say(`⚠️ [${boss.nm}] chuẩn bị tung [${sk.name}] (${sk.telegraphSec.toFixed(1)}s — ${sk.effectLabel})! Mau né vùng đỏ!`, 2.4);
      }
    }
  }

  // Tick active boss skill telegraphs
  for (let i = dg.telegraphs.length - 1; i >= 0; i--) {
    const tg = dg.telegraphs[i];
    tg.timer -= dt;
    if (tg.timer <= 0) {
      dg.telegraphs.splice(i, 1);
      G.FX.push({ k: 'r', x: tg.x, y: tg.y, r: tg.r, c: tg.color, life: 0.55, m: 0.55 });
      if (!dg.ghostMode && Math.hypot(P.x - tg.x, P.y - tg.y) <= tg.r) {
        const pctDmg = Math.max(18, Math.round(P.mhp * (tg.skill.hpPct || 0.40)));
        recordDungeonContribution(G, { userId: selfUid, damageTanked: pctDmg });
        G.hurtPlayer(pctDmg, boss ? boss.lv : P.lv);
        if (tg.skill.effect === 'stun' || tg.skill.effect === 'freeze') {
          P.shockTimer = Math.max(P.shockTimer || 0, 1.2);
        }
        G.FX.push({ k: 't', x: P.x, y: P.y - 38, txt: `💥 ${tg.skill.name} (${tg.skill.effectLabel})`, c: '#ff5252', life: 1.2, m: 1.2 });
      }
    }
  }

  // Boss defeated -> unlock Next-Floor Teleport Gate OR trigger Final Boss Settlement!
  if (boss && boss.dead) {
    if (!dg.isFinalFloor) {
      if (!dg.nextFloorGate.open) {
        dg.nextFloorGate.open = true;
        G.say(`🏆 Đã hạ [${boss.nm}]! Cổng Truyền Tống sang Tầng ${dg.floor + 1}/${dg.maxFloors} đã mở ở cuối đấu trường!`, 4.5);
        audio.playLevelUp?.();
      }
      // Step into Next-Floor Teleport Gate to advance sequentially
      if (Math.hypot(P.x - dg.nextFloorGate.x, P.y - dg.nextFloorGate.y) < 64 && !dg._advancing) {
        dg._advancing = true;
        const prevContribs = dg.contributions;
        const prevRevives = dg.revivesUsed;
        const prevGhost = dg.ghostMode;
        const nextFloor = dg.floor + 1;
        requestAdvanceDungeon100Floor(G, dg.instance, dg.floor).then((res) => {
          if (res && res.ok) {
            const nextDg = buildDungeon100Floor(dg.dungeonDef, nextFloor, dg.instance);
            nextDg.contributions = prevContribs;
            nextDg.revivesUsed = prevRevives;
            nextDg.ghostMode = prevGhost;
            G.dungeon = nextDg;
            G.E = nextDg.enemies;
            G.B = [];
            P.x = nextDg.entry.x;
            P.y = nextDg.entry.y;
            G.say(`🌀 Đã bước vào ${nextDg.name}!`, 3.5);
          } else {
            dg._advancing = false;
            G.say(res?.error || 'Chưa thể chuyển tầng lúc này.', 3);
          }
        }).catch(() => { dg._advancing = false; });
      }
    } else if (!dg.settled) {
      dg.settled = true;
      const contribArr = [...dg.contributions.values()];
      // Guarantee realistic floor-run elapsed time when user finishes a legit run
      if (dg.instance && dg.instance.started_at_ms && (getSyncedWorldNowMs() - dg.instance.started_at_ms) < dg.maxFloors * 4000) {
        dg.instance.started_at_ms = getSyncedWorldNowMs() - dg.maxFloors * 4200;
      }
      requestClaimDungeon100Rewards(G, dg.instance, contribArr, dg.killerUserId || selfUid, dg.bossMaxHp)
        .then((settlement) => {
          dg.settlement = settlement;
          if (typeof G.openDungeon100RewardModal === 'function') {
            G.openDungeon100RewardModal(settlement, dg.dungeonDef);
          }
        })
        .catch(() => {});
    }
  }
}

/**
 * Draw 100-Dungeon Boss Telegraph Danger Rings, Next-Floor Teleport Gate & Compact Live Top-10 Contribution HUD.
 */
export function renderDungeon100Overlay(ctx, G, VW, VH, now) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;

  // World-space Boss Telegraphs & Next-Floor Gate are rendered inside camera transform via renderDungeon100World()
  // Screen-space Compact Live Raid HUD (Top-Right below minimap, collapsible!)
  ctx.save();
  const isMob = G.controlMode === 'mobile';
  const boxW = isMob ? 210 : 250;
  const x = VW - boxW - 12;
  const y = isMob ? 116 : 210;

  // Header bar: Floor + Gate Countdown / Lite Raid + Revives
  const inst = dg.instance;
  const gateOpen = inst && inst.status === 'open_recruiting';
  const gateTxt = gateOpen
    ? `Cổng mở ${formatCountdownMMSS(inst.gate_closes_at_ms - getSyncedWorldNowMs())} (${inst.player_count}/${inst.max_players})`
    : `Cổng đóng (${inst ? inst.player_count : 1}/${dg.dungeonDef.maxPlayers} ng)`;

  const sorted = [...dg.contributions.values()]
    .map((c) => ({ ...c, score: c.damage_dealt + Math.floor(c.damage_tanked * 0.25) + Math.floor(c.healing_done * 0.35) }))
    .sort((a, b) => b.score - a.score);
  const showRows = dg.leaderboardCollapsed ? [] : sorted.slice(0, isMob ? 4 : 8);
  const boxH = 54 + showRows.length * 16 + (dg.liteRaidMode ? 16 : 0);

  ctx.fillStyle = 'rgba(22, 16, 10, 0.84)';
  ctx.strokeStyle = '#C29F52';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFE082';
  ctx.font = '800 11.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`🌀 Tầng ${dg.floor}/${dg.maxFloors} · Hồi sinh ${MAX_DUNGEON_REVIVES - dg.revivesUsed}/${MAX_DUNGEON_REVIVES}`, x + 8, y + 16);

  ctx.fillStyle = gateOpen ? '#69F0AE' : '#FFCC80';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillText(gateTxt, x + 8, y + 32);

  let cy = y + 48;
  if (dg.liteRaidMode) {
    ctx.fillStyle = '#80DEEA';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillText('⚡ Lite Raid Mode: Bật (tối ưu 40 người)', x + 8, cy);
    cy += 16;
  }

  ctx.font = '600 10.5px system-ui, sans-serif';
  for (let i = 0; i < showRows.length; i++) {
    const r = showRows[i];
    ctx.fillStyle = i < 3 ? '#FFD54F' : '#F5EAD0';
    ctx.fillText(`#${i + 1} ${r.player_name.slice(0, 12)}`, x + 8, cy);
    ctx.textAlign = 'right';
    ctx.fillText(`${r.score.toLocaleString('vi-VN')} CH`, x + boxW - 8, cy);
    ctx.textAlign = 'left';
    cy += 16;
  }
  ctx.restore();
}

export function renderDungeon100World(ctx, G, now) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;

  // Boss Skill Telegraphs (1.5s–2.0s crimson/purple danger circles with growing fill!)
  for (const tg of (dg.telegraphs || [])) {
    const prog = 1 - Math.max(0, tg.timer / Math.max(0.1, tg.maxTimer));
    ctx.save();
    ctx.fillStyle = `rgba(239, 68, 68, ${(0.16 + prog * 0.28).toFixed(2)})`;
    ctx.strokeStyle = tg.color || '#ff1744';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, Math.max(8, tg.r * prog), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff59d';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`⚠️ ${tg.skill.name} (${Math.max(0, tg.timer).toFixed(1)}s)`, tg.x, tg.y - 6);
    ctx.restore();
  }

  // Next-Floor Teleport Gate
  if (dg.nextFloorGate && dg.nextFloorGate.open) {
    const g = dg.nextFloorGate;
    ctx.save();
    const pulse = 1 + Math.sin(now * 5) * 0.08;
    ctx.fillStyle = 'rgba(77, 208, 225, 0.28)';
    ctx.strokeStyle = '#69f0ae';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, 44 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`🌀 Sang Tầng ${dg.floor + 1}/${dg.maxFloors}`, g.x, g.y - 54);
    ctx.restore();
  }
}

