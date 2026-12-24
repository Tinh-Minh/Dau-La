// GTA VI-style Predictive Region & Asset Streaming Manager
// Keeps only the active region + up to 2 predicted/adjacent regions loaded in memory
// (tiles, ambient wild beasts, and region-specific PNG sprites).

import { REGIONS, getRegionAt } from '../config/worldData.js';
import { assets } from './assetLoader.js';
import { evictChunksOutsideRegions } from '../render/renderer.js';
import { spawnBeast } from '../entities/enemy.js';

export const MAX_LOADED_REGIONS = 3; // Active region + up to 2 prefetched neighbors
export const PREFETCH_MARGIN = 4200; // Start streaming neighbor ahead across the Great Ocean before arrival
const CHECK_INTERVAL = 0.35; // Run streaming evaluation ~3x/sec (zero per-frame overhead)
const MIN_BEASTS_PER_ACTIVE_REGION = 5;

let _timer = 0;
let _lastActiveId = -1;
let _loadedRegionIds = new Set();
let _regionSpriteCache = new Map();
let _evictedCount = 0;

function collectRegionSpriteKeys(r) {
  if (_regionSpriteCache.has(r.id)) return _regionSpriteCache.get(r.id);
  const set = new Set();
  if (r.tiles) r.tiles.forEach((k) => set.add(k));
  if (r.cityTile) set.add(r.cityTile);
  if (r.bridge) set.add(r.bridge);
  if (r.trees) r.trees.forEach((k) => set.add(k));
  if (r.clutter) r.clutter.forEach((k) => set.add(k));
  if (r.mountains) r.mountains.forEach((k) => set.add(k));
  if (r.beasts) r.beasts.forEach((b) => { if (b && b[0]) set.add(b[0]); });
  const list = [...set];
  _regionSpriteCache.set(r.id, list);
  return list;
}

function getNeighborCandidates(cur, px, py, vx, vy) {
  // Predict movement direction ahead by ~0.8s (or 350px) so we prefetch the region player is heading toward
  const predX = px + (vx || 0) * 1.1;
  const predY = py + (vy || 0) * 1.1;

  const list = [];
  for (const r of REGIONS) {
    if (r.id === cur.id) continue;
    const isAdjacent = Math.abs(r.col - cur.col) + Math.abs(r.row - cur.row) === 1;
    // Distance from predicted point to nearest edge of region r
    const nx = Math.max(r.x, Math.min(r.x + r.w, predX));
    const ny = Math.max(r.y, Math.min(r.y + r.h, predY));
    const dist = Math.hypot(predX - nx, predY - ny);
    // Slight bonus if player velocity points toward this region
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const dot = (vx || 0) * (cx - px) + (vy || 0) * (cy - py);
    const headingBonus = dot > 0 ? -450 : 0;
    if (isAdjacent || dist <= PREFETCH_MARGIN * 1.5) {
      list.push({ r, score: dist + headingBonus, dist, isAdjacent });
    }
  }
  list.sort((a, b) => a.score - b.score);
  return list;
}

function countBeastsInRegion(E, r) {
  let n = 0;
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    if (!e || e.dead || e.t !== 'wolf') continue;
    if (e.x >= r.x && e.x <= r.x + r.w && e.y >= r.y && e.y <= r.y + r.h) n++;
  }
  return n;
}

export function initMapStreamer(G) {
  _loadedRegionIds.clear();
  _lastActiveId = -1;
  _timer = CHECK_INTERVAL; // force immediate run on first update
  if (G && G.P) {
    updateMapStreamer(G, 1, true);
  }
}

export function updateMapStreamer(G, dt, force = false) {
  if (!G || !G.P) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return;

  _timer += dt;
  if (!force && _timer < CHECK_INTERVAL) return;
  _timer = 0;

  const { P } = G;
  const cur = getRegionAt(P.x, P.y);
  if (!cur) return;

  const vx = P.vx || 0;
  const vy = P.vy || 0;
  const desired = new Set([cur.id]);
  const desiredRegions = [cur];

  // Add up to (MAX_LOADED_REGIONS - 1) closest / heading-ahead neighbor regions
  const candidates = getNeighborCandidates(cur, P.x, P.y, vx, vy);
  for (let i = 0; i < candidates.length && desired.size < MAX_LOADED_REGIONS; i++) {
    const c = candidates[i];
    // Always prefetch the #1 closest neighbor; prefetch #2 only when close to border
    if (i === 0 || c.dist <= PREFETCH_MARGIN) {
      desired.add(c.r.id);
      desiredRegions.push(c.r);
    }
  }

  // Detect changes
  let changed = cur.id !== _lastActiveId || desired.size !== _loadedRegionIds.size;
  if (!changed) {
    for (const id of desired) {
      if (!_loadedRegionIds.has(id)) { changed = true; break; }
    }
  }
  if (!changed && !force) return;

  const toEvict = [];
  for (const oldId of _loadedRegionIds) {
    if (!desired.has(oldId)) toEvict.push(oldId);
  }

  // 1. Prefetch sprites for newly active / predicted regions
  const keepSpriteKeys = new Set();
  for (const r of desiredRegions) {
    for (const k of collectRegionSpriteKeys(r)) keepSpriteKeys.add(k);
  }
  assets.prefetchKeys([...keepSpriteKeys]);

  // 2. Evict far regions: release unused region sprites + tile chunks + hibernate wild beasts
  if (toEvict.length > 0) {
    const releaseCandidates = [];
    for (const id of toEvict) {
      const rr = REGIONS.find((x) => x.id === id);
      if (!rr) continue;
      for (const k of collectRegionSpriteKeys(rr)) {
        if (!keepSpriteKeys.has(k)) releaseCandidates.push(k);
      }
      _evictedCount++;
    }
    if (releaseCandidates.length > 0) {
      assets.releaseKeys(releaseCandidates);
    }

    // Evict cached offscreen terrain chunks outside the loaded regions
    evictChunksOutsideRegions(desiredRegions);

    // Hibernate non-boss ambient wild beasts in unloaded regions so G.E stays lightweight
    if (Array.isArray(G.E) && G.E.length > 0) {
      const keep = [];
      for (let i = 0; i < G.E.length; i++) {
        const e = G.E[i];
        if (!e || e.dead) continue;
        // Never remove bosses, quest NPCs, guards, rivals, or story entities
        if (e.t !== 'wolf' || e.boss || e.bossId || e.questTarget) {
          keep.push(e);
          continue;
        }
        const er = getRegionAt(e.x, e.y);
        if (er && desired.has(er.id)) {
          keep.push(e);
        }
      }
      G.E = keep;
    }
  }

  // 3. Seed ambient wild beasts into newly prefetched regions ahead of arrival
  if (Array.isArray(G.E)) {
    for (const r of desiredRegions) {
      if (_loadedRegionIds.has(r.id) && !force) continue;
      const have = countBeastsInRegion(G.E, r);
      const need = Math.min(4, Math.max(0, MIN_BEASTS_PER_ACTIVE_REGION - have));
      for (let i = 0; i < need; i++) {
        G.E.push(spawnBeast(r.id, Math.random() < 0.22));
      }
    }
  }

  _loadedRegionIds = desired;
  _lastActiveId = cur.id;
  G.streamStats = getStreamStats(G);
}

export function getStreamStats(G) {
  const aStats = assets.getStats ? assets.getStats() : { loaded: 0, total: 0 };
  return {
    activeRegionId: _lastActiveId,
    loadedRegions: [..._loadedRegionIds],
    maxLoadedRegions: MAX_LOADED_REGIONS,
    evictedRegions: _evictedCount,
    activeEntities: G && Array.isArray(G.E) ? G.E.length : 0,
    loadedSprites: aStats.loaded,
    totalSprites: aStats.total,
  };
}

