import { REGIONS, WATERS, PORTALS, TRIBULATION_GROUND, isPointInDeepSea, isSafeInteriorLand } from '../config/worldData.js';
import { getSyncedWorldNowMs, getWorldEpochMs, deterministicWorldHash } from '../core/worldClock.js';
import { getPortalCoords } from './portalManager.js';
import { audio } from '../core/audio.js';

export const WILD_CAPTURE_TIME = 30; // seconds
export const WILD_MAX_SLOTS = 5;
export const WILD_CYCLE_TIME = 540; // 9 minutes
export const WILD_RADIUS = 92;

let _nextVeinId = 1;

export function spawnWildVein(existing = [], G = null, slotSalt = null) {
  const nowMs = getSyncedWorldNowMs();
  const cycleIdx = Math.floor(Math.max(0, (nowMs - getWorldEpochMs()) / 1000) / WILD_CYCLE_TIME);
  const slot = slotSalt != null ? slotSalt : existing.length;
  let step = 0;
  const rng = () => deterministicWorldHash(cycleIdx * 31 + slot, step++, 709);

  // Prefer a region that does not currently have a wild vein (deterministic from WORLD_SEED + cycle)
  const used = new Set(existing.map((v) => v.regionId));
  const pool = REGIONS.filter((r) => !used.has(r.id));
  const pickList = pool.length ? pool : REGIONS;
  const r = pickList[Math.floor(rng() * pickList.length) % pickList.length];

  let x = r.tp ? r.tp.x + 860 : r.x + 1500;
  let y = r.tp ? r.tp.y + 640 : r.y + 1100;
  const checkDry = typeof isSafeInteriorLand === 'function'
    ? (cx, cy) => isSafeInteriorLand(cx, cy, 240)
    : (cx, cy) => !isPointInDeepSea(cx, cy, 220);

  for (let tries = 0; tries < 48; tries++) {
    const cx = r.x + 360 + rng() * Math.max(400, r.w - 720);
    const cy = r.y + 360 + rng() * Math.max(400, r.h - 720);
    const c = r.cityRect;
    if (cx > c.x - 160 && cx < c.x + c.w + 160 && cy > c.y - 160 && cy < c.y + c.h + 160) continue;
    if (WATERS.some((w) => cx > w.x - 110 && cx < w.x + w.w + 110 && cy > w.y - 110 && cy < w.y + w.h + 110)) continue;
    if (!checkDry(cx, cy)) continue;
    if (PORTALS.some((p) => {
      const pos = G ? getPortalCoords(G, p) : p;
      return Math.hypot(cx - pos.x, cy - pos.y) < 200;
    })) continue;
    if (Math.hypot(cx - TRIBULATION_GROUND.x, cy - TRIBULATION_GROUND.y) < 180) continue;
    x = cx; y = cy;
    break;
  }

  const secElapsedInCycle = Math.max(0, ((nowMs - getWorldEpochMs()) / 1000) % WILD_CYCLE_TIME);
  const syncedRemLife = Math.max(30, WILD_CYCLE_TIME - secElapsedInCycle);

  return {
    id: _nextVeinId++,
    regionId: r.id,
    regionName: r.name,
    x: Math.round(x),
    y: Math.round(y),
    r: WILD_RADIUS,
    life: syncedRemLife,
    state: 'idle', // 'idle' | 'capturing' | 'contested' | 'captured'
    captureProg: 0, // 0..30s
    owner: null, // 'player' | null
    occupants: 0, // 0..5
    playerMed: false,
  };
}

export function initWildVeins() {
  const list = [];
  for (let i = 0; i < 4; i++) {
    list.push(spawnWildVein(list, null, i));
  }
  return list;
}

export function getActiveCityVein(P) {
  for (const r of REGIONS) {
    if (Math.hypot(P.x - r.cityVein.x, P.y - r.cityVein.y) < r.cityVein.r) {
      return r.cityVein;
    }
  }
  return null;
}

export function updateWildVeins(G, dt) {
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect || !G.P) return;
  const { P, E, wildVeins } = G;

  // Maintain 3–5 wild veins across the continent
  for (let i = wildVeins.length - 1; i >= 0; i--) {
    const v = wildVeins[i];
    v.life -= dt;
    if (v.life <= 0) {
      wildVeins.splice(i, 1);
      const nv = spawnWildVein(wildVeins, G);
      wildVeins.push(nv);
      G.say(`✨ Địa Mạch Hoang Dã mới đã xuất hiện tại ${nv.regionName}! (Mở Bản Đồ để xem)`, 5);
    }
  }
  while (wildVeins.length < 4) {
    wildVeins.push(spawnWildVein(wildVeins, G));
  }

  // Update each wild vein near player
  for (const v of wildVeins) {
    const distP = Math.hypot(P.x - v.x, P.y - v.y);
    const pInside = distP < v.r;

    // Count enemies inside circle & pull nearby hostile cultivators to contest!
    let enemiesInside = 0;
    for (const e of E) {
      if (e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
      const de = Math.hypot(e.x - v.x, e.y - v.y);
      if (de < v.r) enemiesInside++;
      // AI contesting pull: hostile rivals/cultivators within 580px move toward active vein
      if (de >= v.r - 12 && de < 580 && (e.t === 'rival' || (e.t === 'npc' && e.hostile)) && (pInside || v.owner === 'player')) {
        e.x += ((v.x - e.x) / de) * e.sp * 0.85 * dt;
        e.y += ((v.y - e.y) / de) * e.sp * 0.85 * dt;
      }
    }

    // Count occupants inside captured vein (player + nearby companions + enemies/cultivators)
    let occ = 0;
    if (pInside && v.owner === 'player' && P.med) occ++;
    if (G.companions && v.owner === 'player') {
      for (const c of G.companions) {
        if (c.downTimer <= 0 && Math.hypot(c.x - v.x, c.y - v.y) < v.r) occ++;
      }
    }
    if (G.retinue && v.owner === 'player') {
      for (const f of G.retinue) {
        if (f && f.hp > 0 && Math.hypot(f.x - v.x, f.y - v.y) < v.r) occ++;
      }
    }
    occ += enemiesInside;
    v.occupants = Math.min(WILD_MAX_SLOTS, occ);

    if (v.owner === 'player') {
      if (enemiesInside > 0) {
        v.state = 'contested';
      } else {
        v.state = 'captured';
      }
      // Enforce 5/5 meditation cap notice for player
      if (pInside && P.med && occ > WILD_MAX_SLOTS) {
        P.med = false;
        G.say('Địa mạch đã đầy (5/5 người)! Hãy đánh bật kẻ khác ra ngoài để chiếm chỗ.', 3.5);
      }
      continue;
    }

    // Uncaptured vein logic (30s continuous hold)
    if (pInside) {
      if (enemiesInside > 0) {
        v.state = 'contested';
        // Progress pauses while contested
      } else {
        v.state = 'capturing';
        v.captureProg += dt;
        if (v.captureProg >= WILD_CAPTURE_TIME) {
          v.captureProg = WILD_CAPTURE_TIME;
          v.owner = 'player';
          v.state = 'captured';
          audio.playVeinCapture();
          G.FX.push({ k: 'r', x: v.x, y: v.y, r: v.r * 1.9, c: '#ffd54a', life: 1.1, m: 1.1 });
          G.say(`🔥 Đã chiếm lĩnh Địa Mạch Hoang Dã tại ${v.regionName}! Thiền tại đây +220% Tu Vi & có cơ hội nhận Mảnh Công Pháp (Tối đa 5/5 người)!`, 5.5);
        }
      }
    } else {
      if (v.captureProg > 0) {
        v.captureProg = Math.max(0, v.captureProg - dt * 2.5);
      }
      v.state = enemiesInside > 0 ? 'contested' : 'idle';
    }
  }
}

export function getPlayerWildVein(G) {
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect || !G.P || !G.wildVeins) return null;
  for (const v of G.wildVeins) {
    if (Math.hypot(G.P.x - v.x, G.P.y - v.y) < v.r) return v;
  }
  return null;
}
