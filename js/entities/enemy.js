import { WW, WH, realmLabel, ringTierFromAge } from '../config/constants.js';
import { calcBalancedMobHp, calcBalancedMobDef, calcBalancedMobXp } from '../config/balanceConstants.js';
import { getSyncedPatrolSlot } from '../core/worldClock.js';
import {
  GUARD_WAYPOINTS,
  REGIONS,
  HD,
  HMT,
  NPC_SURNAMES,
  NPC_NAMES,
  WANDER_RIGHTEOUS,
  WANDER_EVIL,
  GUARD_SPRITES,
  isPointInWater,
  isPointInDeepSea,
  isSafeInteriorLand,
  snapToSafeInteriorLand,
  getBlockingCityRect,
} from '../config/worldData.js';

const rI = (n) => (Math.random() * n) | 0;

let wanderRightCursor = 0;
let wanderEvilCursor = 0;
let guardSpriteCursor = 0;

function pickNext(arr, cursorType) {
  if (cursorType === 'right') return arr[wanderRightCursor++ % arr.length];
  if (cursorType === 'evil') return arr[wanderEvilCursor++ % arr.length];
  return arr[guardSpriteCursor++ % arr.length];
}

export function makeEnemyBase(t, x, y) {
  return {
    t, x, y,
    homeX: x,
    homeY: y,
    hp: 50, mhp: 50,
    sp: 75, cd: 1, cm: 0, slow: 0, hit: 0,
    xp: 25, lv: 2, r: 15,
    dir: Math.random() < 0.5 ? 1 : -1,
    moving: false,
    facingLeft: Math.random() < 0.5,
    animPhase: Math.random() * 6.28,
    guardFlash: 0,
    retreatTimer: 0,
    _barrierCd: 0,
    nm: 'Địch', ar: 0, sprite: 'beast_green_wolf', dead: 0, gq: null, gt: 0,
  };
}

// Strict Hộ Thành Đại Trận — monsters NEVER enter any city/town safe zone!

// Reset displaced overworld monsters back to their natural spawn (homeX, homeY)
// without EVER deleting monsters. Clears aggro/chase timers so exiting a dungeon
// or teleporting to a city never causes monsters to swarm the city gate.
export function resetOverworldMonstersToHome(enemies) {
  if (!Array.isArray(enemies)) return 0;
  let moved = 0;
  for (const e of enemies) {
    if (!e || e.dead) continue;
    if (e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;

    // Ensure a valid natural home strictly inside dry interior land outside any city safe zone
    if (typeof e.homeX !== 'number' || typeof e.homeY !== 'number' || getBlockingCityRect(e.homeX, e.homeY, 130) || isPointInDeepSea(e.homeX, e.homeY, 180)) {
      const r = REGIONS[Math.max(0, Math.min(REGIONS.length - 1, e.regionId ?? 0))] || REGIONS[0];
      const safe = snapToSafeInteriorLand(r.id, r.safeCenterX + 1200, r.safeCenterY + 900, 380, 260, 75);
      e.homeX = safe.x;
      e.homeY = safe.y;
    }

    const distHome = Math.hypot(e.x - e.homeX, e.y - e.homeY);
    const nearCityGate = !!getBlockingCityRect(e.x, e.y, 340);
    if (distHome > 120 || nearCityGate || e.retreatTimer > 0 || e._leashing) {
      e.x = e.homeX;
      e.y = e.homeY;
      moved++;
    }
    e.retreatTimer = 0;
    e._leashing = false;
    e.aggro = false;
    e.hit = 0;
    e.slow = 0;
    e.rooted = 0;
    e.moving = false;
  }
  return moved;
}

export function enforceCityMonsterBarrier(G, e) {
  if (!e || e.dead || G.dungeon || G.inCelestialRealm) return false;
  if (e.arenaOpponent) return false; // Arena duelists fight legally inside Lôi Đài Thiên Thành!
  if (e.t === 'guard' || (e.t === 'npc' && !e.hostile)) return false;

  const hit = getBlockingCityRect(e.x, e.y, (e.r || 16) + 18);
  if (!hit) return false;

  const c = hit.rect;
  const pad = (e.r || 16) + 42;
  const distLeft = Math.abs(e.x - c.x);
  const distRight = Math.abs(c.x + c.w - e.x);
  const distTop = Math.abs(e.y - c.y);
  const distBottom = Math.abs(c.y + c.h - e.y);

  // If city sits against map border (e.g. Thiên Thành x=0, y=0), never push off-map!
  const candidates = [];
  if (c.x - pad > 40) candidates.push({ d: distLeft, nx: c.x - pad, ny: e.y });
  if (c.x + c.w + pad < WW - 40) candidates.push({ d: distRight, nx: c.x + c.w + pad, ny: e.y });
  if (c.y - pad > 40) candidates.push({ d: distTop, nx: e.x, ny: c.y - pad });
  if (c.y + c.h + pad < WH - 40) candidates.push({ d: distBottom, nx: e.x, ny: c.y + c.h + pad });

  candidates.sort((a, b) => a.d - b.d);
  const chosen = candidates[0] || { nx: c.x + c.w + pad, ny: c.y + c.h + pad };

  const bx = e.x;
  const by = e.y;
  e.x = chosen.nx;
  e.y = chosen.ny;
  e.retreatTimer = 2.2;

  if ((e._barrierCd || 0) <= 0) {
    e._barrierCd = 2.5;
    if (G && G.FX) {
      G.FX.push({ k: 'r', x: bx, y: by, r: 58, c: '#ffd740', life: 0.45, m: 0.45 });
      G.FX.push({ k: 'r', x: bx, y: by, r: 36, c: '#4dd0e1', life: 0.35, m: 0.35 });
      G.FX.push({ k: 't', x: e.x, y: e.y - 26, txt: '🛡 Hộ Thành Trận ngăn chặn yêu thú!', c: '#ffe082', life: 1.4, m: 1.4 });
    }
  }
  return true;
}

export function spawnBeast(forcedRegionId = null, forcedElite = false) {
  const r = forcedRegionId !== null
    ? REGIONS[Math.max(0, Math.min(REGIONS.length - 1, forcedRegionId))]
    : REGIONS[rI(REGIONS.length)];

  const cityPad = forcedElite ? 520 : 380;
  let x = r.safeCenterX + 1100;
  let y = r.safeCenterY + 850;
  let foundDry = false;
  for (let i = 0; i < 36; i++) {
    const cx = r.x + 220 + rI(Math.max(400, r.w - 440));
    const cy = r.y + 220 + rI(Math.max(400, r.h - 440));
    if (getBlockingCityRect(cx, cy, cityPad)) continue;
    if (!isSafeInteriorLand(cx, cy, 320) || isPointInWater(cx, cy, 65)) continue;
    x = cx; y = cy; foundDry = true;
    break;
  }
  if (!foundDry) {
    const snapped = snapToSafeInteriorLand(r.id, x, y, 380, cityPad, 70);
    x = snapped.x; y = snapped.y;
  }

  const beasts = r.beasts && r.beasts.length ? r.beasts : [['beast_green_wolf', 'Sói Hồn Thú Xanh', 0]];
  const beastDef = forcedElite
    ? beasts[beasts.length - 1]
    : beasts[rI(Math.max(1, beasts.length))];
  const [spriteKey, beastName, zTier] = beastDef;
  const z = zTier || 0;

  const lv = r.minLv + rI(Math.max(2, r.maxLv - r.minLv + 1)) + (forcedElite ? 2 : 0);
  let age;
  if (r.id === 9 || z >= 3) age = forcedElite ? 25000 + rI(35000) : 12000 + rI(18000);
  else if (z === 0) age = forcedElite ? 260 + rI(620) : 20 + rI(130);
  else if (z === 1) age = forcedElite ? 1800 + rI(3200) : 180 + rI(920);
  else age = forcedElite ? 10500 + rI(9500) : 1500 + rI(8200);

  const tier = ringTierFromAge(age);
  const btype = r.id === 5 ? 'scorpion' : r.id === 8 ? 'snowwolf' : 'wolf';
  const mult = forcedElite ? 1.85 : 1;

  // Canonical v2.15.0 balanced HP, DEF & XP curve aligned with player stats!
  const kind = forcedElite ? 'elite' : 'normal';
  const mobHp = calcBalancedMobHp(lv, kind);
  const mobDef = calcBalancedMobDef(lv, kind);
  const mobXp = calcBalancedMobXp(lv, kind);

  const e = makeEnemyBase('wolf', x, y);
  Object.assign(e, {
    btype,
    regionId: r.id,
    lv,
    age,
    tier,
    elite: forcedElite ? 1 : 0,
    hp: mobHp,
    mhp: mobHp,
    physicalDef: mobDef,
    magicDef: Math.max(4, Math.round(mobDef * 0.9)),
    ar: Math.max(1, Math.floor(mobDef * 0.35)),
    xp: mobXp,
    sp: 76 + Math.min(3, z) * 10 + (forcedElite ? 8 : 0),
    r: forcedElite ? 22 : 16,
    sprite: spriteKey,
    nm: `${forcedElite ? '★ ' : ''}${beastName} (${age.toLocaleString('vi-VN')} năm)`,
    col: ['#8d8d99', '#d4a017', '#b3e5fc', '#ce93d8'][Math.min(3, z)],
  });
  return e;
}

export function spawnDungeonBoss(bossDef) {
  const lv = bossDef.lv || 20;
  const hp = Math.round(calcBalancedMobHp(lv, 'boss') * (bossDef.hpMult || 1));
  const def = calcBalancedMobDef(lv, 'boss');
  const e = makeEnemyBase('wolf', bossDef.x, bossDef.y);
  Object.assign(e, {
    boss: 1,
    bossId: bossDef.bossId,
    hiddenDungeonId: bossDef.dungeonId,
    lv,
    age: bossDef.age || (lv * 650),
    tier: Math.min(3, Math.floor(lv / 20) + 1),
    elite: 1,
    hp,
    mhp: hp,
    physicalDef: def,
    magicDef: def,
    ar: Math.max(2, Math.floor(def * 0.4)),
    sp: bossDef.sp || 86,
    xp: calcBalancedMobXp(lv, 'boss'),
    r: 30,
    sprite: bossDef.sprite,
    nm: `👑 ${bossDef.name} (${realmLabel(lv)})`,
  });
  return e;
}

export function spawnBossHacY() {
  const r = REGIONS[1];
  const pos = snapToSafeInteriorLand(1, r.safeCenterX + 1650, r.safeCenterY - 1250, 480, 420, 90);
  const b = makeEnemyBase('rival', pos.x, pos.y);
  Object.assign(b, {
    boss: 1,
    lv: 12,
    hp: 380, mhp: 380,
    ar: 3, xp: 220, r: 22,
    sprite: 'npc_hac_y',
    nm: 'Hắc Y Hồn Sư (Trúc Cơ tầng 3)',
  });
  return b;
}

export function spawnRival(x, y, lv = null) {
  const l = lv || (10 + rI(14));
  const e = makeEnemyBase('rival', x, y);
  Object.assign(e, {
    lv: l,
    hp: 75 + l * 18 + Math.round(l * l * 0.35),
    mhp: 75 + l * 18 + Math.round(l * l * 0.35),
    ar: 1 + Math.floor(l / 12),
    xp: 45 + l * 8, r: 16,
    sprite: pickNext(WANDER_EVIL, 'evil'),
    nm: `Tà Hồn Sư (${realmLabel(l)})`,
    inSat: x >= REGIONS[6].x && y >= REGIONS[6].y,
  });
  return e;
}

export function spawnGuards() {
  const list = [];
  for (let k = 0; k < 9; k++) {
    const l = 38 + (k * 3) % 12;
    const slot = getSyncedPatrolSlot(GUARD_WAYPOINTS.length, 45, k);
    const w0 = GUARD_WAYPOINTS[slot.index];
    const w1 = GUARD_WAYPOINTS[slot.nextIndex];
    const gx = Math.round(w0[0] + (w1[0] - w0[0]) * slot.progress + (k % 3 - 1) * 32);
    const gy = Math.round(w0[1] + (w1[1] - w0[1]) * slot.progress + (Math.floor(k / 3) - 1) * 28);
    const g = makeEnemyBase('guard', gx, gy);
    Object.assign(g, {
      lv: l, hp: 220 + l * 30, mhp: 220 + l * 30,
      sp: 64, r: 17, ar: 6, xp: 180 + l * 8,
      wi: slot.nextIndex,
      sprite: pickNext(GUARD_SPRITES, 'guard'),
      nm: `Lính Canh (${realmLabel(l)})`,
    });
    list.push(g);
  }
  return list;
}

export function spawnWanderingNPC(inCityFlag) {
  const r = inCityFlag ? REGIONS[0] : REGIONS[rI(REGIONS.length)];
  const c = r.cityRect;
  let x = inCityFlag ? c.x + 240 : r.safeCenterX + 900;
  let y = inCityFlag ? c.y + 240 : r.safeCenterY + 600;
  let placed = false;
  for (let i = 0; i < 24; i++) {
    const cx = inCityFlag ? c.x + 140 + rI(c.w - 280) : r.x + 260 + rI(Math.max(400, r.w - 520));
    const cy = inCityFlag ? c.y + 140 + rI(c.h - 280) : r.y + 260 + rI(Math.max(400, r.h - 520));
    if (!inCityFlag && (!isSafeInteriorLand(cx, cy, 300) || isPointInWater(cx, cy, 65))) continue;
    x = cx; y = cy; placed = true; break;
  }
  if (!inCityFlag && !placed) {
    const safe = snapToSafeInteriorLand(r.id, x, y, 360, 0, 70);
    x = safe.x; y = safe.y;
  }
  const l = inCityFlag
    ? (Math.random() < 0.22 ? 19 + rI(30) : 1 + rI(12))
    : r.minLv + rI(Math.max(2, r.maxLv - r.minLv + 1));
  const isEvil = !inCityFlag && (r.id === 6 || r.id === 7 || Math.random() < 0.35);
  const h = makeEnemyBase('npc', x, y);
  Object.assign(h, {
    lv: l,
    hp: 40 + l * 14, mhp: 40 + l * 14,
    sp: 48, xp: 20 + l * 6,
    hostile: isEvil,
    wt: 0, wx: 0, wy: 0,
    sprite: isEvil ? pickNext(WANDER_EVIL, 'evil') : pickNext(WANDER_RIGHTEOUS, 'right'),
    nm: `${NPC_SURNAMES[rI(NPC_SURNAMES.length)]} ${NPC_NAMES[rI(NPC_NAMES.length)]} (${realmLabel(l)})`,
    inSat: r.id === 6 || r.id === 3,
  });
  return h;
}

export function spawnHacDaoPhu(P, duel) {
  const a = Math.random() * Math.PI * 2;
  const x = Math.max(80, Math.min(WW - 80, P.x + Math.cos(a) * 320));
  const y = Math.max(80, Math.min(WH - 80, P.y + Math.sin(a) * 320));
  const l = Math.max(4, P.lv + (duel ? 3 : 1 + rI(3)));
  const h = makeEnemyBase('hd', x, y);
  Object.assign(h, {
    lv: l, hp: 75 + l * 22, mhp: 75 + l * 22,
    sp: 98, r: 18, ar: 3, xp: 90 + l * 9,
    sprite: 'npc_luc_uyen',
    nm: `${HD} (${realmLabel(l)})`,
    duel: duel ? 1 : 0, lt: 0, lx: 0, ly: 0, cd: 1.5, flee: 0,
  });
  return h;
}

export function spawnBossCoMo(x, y) {
  const b = makeEnemyBase('wolf', x, y);
  Object.assign(b, {
    boss: 1, bossId: 'boss_como', btype: 'como',
    lv: 16, age: 15000, tier: 3, elite: 1,
    hp: 780, mhp: 780, ar: 4, sp: 78, xp: 420, r: 30,
    sprite: 'beast_ancient_dragon',
    nm: 'Cổ Mộ Thú Vương (15.000 năm)',
  });
  return b;
}

export function spawnHallGuard(x, y, idx) {
  const g = makeEnemyBase('rival', x, y);
  Object.assign(g, {
    boss: 1, bossId: 'hall_guard', lv: 20,
    hp: 520, mhp: 520, ar: 4, sp: 82, xp: 300, r: 22,
    sprite: idx % 2 === 0 ? 'evil_blade' : 'evil_mage',
    nm: `Hộ Pháp Hồn Điện ${idx} (Kim Đan)`,
  });
  return g;
}

export function spawnFinalBoss(x, y) {
  const b = makeEnemyBase('rival', x, y);
  Object.assign(b, {
    boss: 1, bossId: 'boss_huyen_minh', lv: 24,
    hp: 1550, mhp: 1550, ar: 5, sp: 76, xp: 1000, r: 28,
    phase: 1, summonCd: 7, zoneCd: 5, novaCd: 4,
    sprite: 'npc_huyen_minh',
    nm: `${HMT} (Đỉnh Phong Hồn Điện)`,
  });
  return b;
}
