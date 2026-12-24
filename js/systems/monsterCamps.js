// Massive 50x World Monster Camps Manager (48 Camps per Region = 480 Camps Total!)
// Uses deterministic seeding + proximity streaming so FPS stays silky-smooth (60–90 FPS)
// with zero startup freeze!

import { REGIONS, getRegionAt, getSubBiomeAt, getRegionSubBiomes, getBlockingCityRect, isPointInWater, isPointInDeepSea, isSafeInteriorLand, snapToSafeInteriorLand } from '../config/worldData.js';
import { spawnBeast } from '../entities/enemy.js';

export const CAMPS_PER_REGION = 48; // 45–50 monster camps per map!
export const CAMP_STREAM_IN_DIST = 3400;  // Spawn beasts when player approaches camp
export const CAMP_STREAM_OUT_DIST = 4800; // Hibernate beasts when far away
const CAMP_RESPAWN_MS = 45000;
const MAX_ACTIVE_CAMP_ENEMIES = 120; // Hard safety cap for smooth 60–90 FPS

function seededRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) / 4294967296);
  };
}

let _campsByRegion = null;

function buildAllCamps() {
  if (_campsByRegion) return _campsByRegion;
  _campsByRegion = new Map();

  for (const r of REGIONS) {
    const rng = seededRng(10007 + r.id * 7919);
    const camps = [];
    // Distribute 48 camps across the vast 29700×19800 region in an 8×6 jittered grid
    const cols = 8, rows = 6;
    const cellW = Math.floor((r.w - 1800) / cols);
    const cellH = Math.floor((r.h - 1800) / rows);

    const dangerousSubs = getRegionSubBiomes(r.id).filter((sb) => sb.dangerTier >= 3);
    let idx = 0;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        let cx = r.x + 900 + gx * cellW + Math.round((0.18 + rng() * 0.64) * cellW);
        let cy = r.y + 900 + gy * cellH + Math.round((0.18 + rng() * 0.64) * cellH);
        // Concentrate extra dangerous Elite camps inside Dark Forests, Toxic Swamps & Ancient Battlefields!
        if (dangerousSubs.length > 0 && idx % 6 === 5) {
          const dSub = dangerousSubs[Math.floor(idx / 6) % dangerousSubs.length];
          const ang = rng() * Math.PI * 2;
          const rad = (0.18 + rng() * 0.62) * Math.min(dSub.rx, dSub.ry);
          cx = Math.round(dSub.cx + Math.cos(ang) * rad);
          cy = Math.round(dSub.cy + Math.sin(ang) * rad);
        }
        // Push strictly inside organic continent dry interior land (0% sea/bay spawns!)
        for (let t = 0; t < 24; t++) {
          if (!getBlockingCityRect(cx, cy, 620) && isSafeInteriorLand(cx, cy, 360) && !isPointInWater(cx, cy, 100)) break;
          cx = r.x + 900 + Math.round(rng() * Math.max(1000, r.w - 1800));
          cy = r.y + 900 + Math.round(rng() * Math.max(1000, r.h - 1800));
        }
        if (getBlockingCityRect(cx, cy, 620) || !isSafeInteriorLand(cx, cy, 360) || isPointInWater(cx, cy, 100)) {
          const snapped = snapToSafeInteriorLand(r.id, cx, cy, 420, 620, 100);
          cx = snapped.x;
          cy = snapped.y;
        }
        const sub = getSubBiomeAt(cx, cy);
        const dangerTier = sub ? sub.dangerTier : (idx % 6 === 5 ? 3 : 2);
        const isEliteCamp = dangerTier >= 3 ? (idx % 3 === 0 || idx % 6 === 5) : (idx % 6 === 5);
        const targetCount = dangerTier >= 3
          ? (isEliteCamp ? 6 : 5)
          : dangerTier === 1
            ? (2 + Math.floor(rng() * 2))
            : (3 + Math.floor(rng() * 3));
        camps.push({
          id: `camp_${r.id}_${idx}`,
          regionId: r.id,
          subBiomeId: sub ? sub.id : null,
          subBiomeName: sub ? sub.name : r.name,
          dangerTier,
          x: cx,
          y: cy,
          radius: isEliteCamp ? 380 : 280,
          targetCount,
          isEliteCamp,
          label: isEliteCamp
            ? `Bãi Hung Thú Tinh Anh (${sub ? sub.name : r.name})`
            : `Bãi Yêu Thú (${sub ? sub.name : r.name})`,
          nextRespawnAt: 0,
        });
        idx++;
      }
    }
    _campsByRegion.set(r.id, camps);
  }
  return _campsByRegion;
}

export function getRegionMonsterCamps(regionId) {
  const map = buildAllCamps();
  return map.get(regionId) || [];
}

export function getAllMonsterCamps() {
  const map = buildAllCamps();
  const out = [];
  for (const list of map.values()) out.push(...list);
  return out;
}

export function resetMonsterCamps() {
  if (!_campsByRegion) return;
  for (const list of _campsByRegion.values()) {
    for (const c of list) c.nextRespawnAt = 0;
  }
}

let _campTimer = 0;
export function updateMonsterCampStreamer(G, dt, force = false) {
  if (!G || !G.P || !Array.isArray(G.E)) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return;

  _campTimer += dt;
  if (!force && _campTimer < 0.75) return;
  _campTimer = 0;

  const { P } = G;
  const curR = getRegionAt(P.x, P.y);
  if (!curR) return;

  const camps = getRegionMonsterCamps(curR.id);
  const now = Date.now();

  // 1. Hibernate camp-owned wild beasts beyond CAMP_STREAM_OUT_DIST
  let campBeastCount = 0;
  const campCounts = new Map();
  const kept = [];
  for (let i = 0; i < G.E.length; i++) {
    const e = G.E[i];
    if (!e || e.dead) continue;
    if (e.campId) {
      const dist = Math.hypot(e.x - P.x, e.y - P.y);
      if (dist > CAMP_STREAM_OUT_DIST) continue; // hibernate cleanly
      campBeastCount++;
      campCounts.set(e.campId, (campCounts.get(e.campId) || 0) + 1);
    }
    kept.push(e);
  }
  if (kept.length !== G.E.length) G.E = kept;

  // 2. Spawn beasts for camps within CAMP_STREAM_IN_DIST
  if (campBeastCount >= MAX_ACTIVE_CAMP_ENEMIES) return;

  for (let i = 0; i < camps.length; i++) {
    const camp = camps[i];
    const dist = Math.hypot(camp.x - P.x, camp.y - P.y);
    if (dist > CAMP_STREAM_IN_DIST) continue;
    if (now < camp.nextRespawnAt) continue;

    const have = campCounts.get(camp.id) || 0;
    const need = Math.min(camp.targetCount - have, MAX_ACTIVE_CAMP_ENEMIES - campBeastCount);
    if (need <= 0) continue;

    for (let k = 0; k < need; k++) {
      const isElite = camp.isEliteCamp && k === 0 && have === 0;
      const b = spawnBeast(camp.regionId, isElite || Math.random() < 0.16);
      const ang = Math.random() * Math.PI * 2;
      const rad = 40 + Math.random() * camp.radius;
      const bx = camp.x + Math.cos(ang) * rad;
      const by = camp.y + Math.sin(ang) * rad;
      if (!getBlockingCityRect(bx, by, 420) && !isPointInWater(bx, by, 70) && !isPointInDeepSea(bx, by, 160)) {
        b.x = bx;
        b.y = by;
        b.homeX = bx;
        b.homeY = by;
      } else {
        b.x = camp.x;
        b.y = camp.y;
        b.homeX = camp.x;
        b.homeY = camp.y;
      }
      b.campId = camp.id;
      G.E.push(b);
      campBeastCount++;
      if (campBeastCount >= MAX_ACTIVE_CAMP_ENEMIES) return;
    }
    camp.nextRespawnAt = now + CAMP_RESPAWN_MS;
  }
}

