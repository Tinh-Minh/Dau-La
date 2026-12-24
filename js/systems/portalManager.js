// Secret Realm & Dungeon Portal Lifecycle Manager
// - Ensures every portal is enterable reliably (fixes blocked/small-radius issues).
// - When cleared, the portal CLOSES & DISAPPEARS from world & map.
// - After a random cooldown (3–6 minutes), it RESPAWNS at a new random valid position inside its region!

import { PORTALS, REGIONS, getBlockingCityRect, isPointInWater, isSafeInteriorLand, snapToSafeInteriorLand } from '../config/worldData.js';

export const PORTAL_RESPAWN_MIN_SEC = 180; // 3 minutes
export const PORTAL_RESPAWN_MAX_SEC = 360; // 6 minutes

export function ensurePortalStates(G) {
  if (!G) return {};
  if (!G.portalStates || typeof G.portalStates !== 'object') G.portalStates = {};
  return G.portalStates;
}

export function getPortalState(G, portalId) {
  const states = ensurePortalStates(G);
  return states[portalId] || null;
}

export function isPortalClosed(G, portalId, nowMs = Date.now()) {
  const st = getPortalState(G, portalId);
  if (!st || !st.closed) return false;
  if (st.respawnAtMs && nowMs >= st.respawnAtMs) return false;
  return true;
}

export function getPortalRemainingSec(G, portalId, nowMs = Date.now()) {
  const st = getPortalState(G, portalId);
  if (!st || !st.closed || !st.respawnAtMs) return 0;
  return Math.max(0, Math.ceil((st.respawnAtMs - nowMs) / 1000));
}

export function getPortalCoords(G, portalDef) {
  if (!portalDef) return { x: 0, y: 0 };
  const st = getPortalState(G, portalDef.id);
  if (st && Number.isFinite(st.x) && Number.isFinite(st.y)) {
    return { x: st.x, y: st.y };
  }
  return { x: portalDef.x, y: portalDef.y };
}

export function pickRandomPortalSpot(regionId, rng = Math.random) {
  const r = REGIONS[Math.max(0, Math.min(REGIONS.length - 1, regionId || 0))] || REGIONS[0];
  for (let tries = 0; tries < 48; tries++) {
    const x = r.x + 800 + Math.round(rng() * Math.max(1000, r.w - 1600));
    const y = r.y + 800 + Math.round(rng() * Math.max(1000, r.h - 1600));
    if (getBlockingCityRect(x, y, 420)) continue;
    if (!isSafeInteriorLand(x, y, 420) || isPointInWater(x, y, 90)) continue;
    return { x, y };
  }
  return snapToSafeInteriorLand(r.id, r.safeCenterX + 1400, r.safeCenterY + 900, 480, 450, 90);
}

export function closeAndSchedulePortalRespawn(G, portalId, nowMs = Date.now(), rng = Math.random) {
  const pDef = PORTALS.find((p) => p.id === portalId);
  if (!pDef) return null;
  const states = ensurePortalStates(G);
  const waitSec = PORTAL_RESPAWN_MIN_SEC + Math.floor(rng() * (PORTAL_RESPAWN_MAX_SEC - PORTAL_RESPAWN_MIN_SEC + 1));
  const nextSpot = pickRandomPortalSpot(pDef.regionId ?? 0, rng);
  states[portalId] = {
    closed: true,
    respawnAtMs: nowMs + waitSec * 1000,
    x: nextSpot.x,
    y: nextSpot.y,
    waitSec,
  };
  return states[portalId];
}

let _respawnCheckTimer = 0;
export function updatePortalRespawns(G, dt, nowMs = Date.now(), rng = Math.random) {
  if (!G) return 0;
  _respawnCheckTimer += dt;
  if (_respawnCheckTimer < 1.0) return 0;
  _respawnCheckTimer = 0;

  const states = ensurePortalStates(G);
  let reopened = 0;
  for (const pDef of PORTALS) {
    const st = states[pDef.id];
    if (!st || !st.closed) continue;
    if (st.respawnAtMs && nowMs >= st.respawnAtMs) {
      if (!Number.isFinite(st.x) || !Number.isFinite(st.y)) {
        const spot = pickRandomPortalSpot(pDef.regionId ?? 0, rng);
        st.x = spot.x;
        st.y = spot.y;
      }
      st.closed = false;
      st.respawnAtMs = 0;
      reopened++;
      const r = REGIONS[pDef.regionId ?? 0] || REGIONS[0];
      G.say?.(`🌀 Bí Cảnh [${pDef.name}] đã tái xuất hiện tại một vị trí bí ẩn ở ${r.name}!`, 5);
      G.broadcastSystem?.(`🌀 Bí Cảnh [${pDef.name}] vừa mở lại tại ${r.name} (${Math.round(st.x / 10)}, ${Math.round(st.y / 10)})!`);
    }
  }
  return reopened;
}

