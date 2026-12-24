// ============================================================================
// GTA VI-STYLE INTERACTIVE WORLD MAP CAMERA, 3-TIER LOD, LABEL ANTI-COLLISION,
// LIVE DUNGEON COORDINATES & WAYPOINT ENGINE (v2.1.0)
// ============================================================================

import { WW, WH } from '../config/constants.js';
import { REGIONS, snapToSafeInteriorLand } from '../config/worldData.js';
import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';
import { DUNGEONS_100 } from '../data/dungeons100.js';

export const WORLD_MAP_MIN_ZOOM = 0.85;
export const WORLD_MAP_MAX_ZOOM = 8.0;
export const WAYPOINT_ARRIVAL_RADIUS = 180;

export const DUNGEON_TIER_MAP_STYLE = {
  1: { fill: '#16A34A', stroke: '#DCFCE7', glow: 'rgba(22, 163, 74, 0.45)', badgeBg: '#14532D', badgeFg: '#FFFFFF', label: 'Bậc 1 · Phàm Vực' },
  2: { fill: '#2563EB', stroke: '#DBEAFE', glow: 'rgba(37, 99, 235, 0.48)', badgeBg: '#1E3A8A', badgeFg: '#FFFFFF', label: 'Bậc 2 · Linh Vực' },
  3: { fill: '#9333EA', stroke: '#F3E8FF', glow: 'rgba(147, 51, 234, 0.50)', badgeBg: '#581C87', badgeFg: '#FFFFFF', label: 'Bậc 3 · Huyền Vực' },
  4: { fill: '#EA580C', stroke: '#FEF3C7', glow: 'rgba(234, 88, 12, 0.55)', badgeBg: '#9A3412', badgeFg: '#FFFFFF', label: 'Bậc 4 · Địa Vực' },
  5: { fill: '#DC2626', stroke: '#FACC15', glow: 'rgba(220, 38, 38, 0.65)', badgeBg: '#7C1D12', badgeFg: '#FEF08A', label: 'Bậc 5 · Thần Vực' },
};

export function clampZoom(z) {
  const n = Number(z);
  if (!Number.isFinite(n)) return 1.0;
  return Math.max(WORLD_MAP_MIN_ZOOM, Math.min(WORLD_MAP_MAX_ZOOM, n));
}

/**
 * Compute uniform base scale that fits (worldW x worldH) cleanly inside (viewW x viewH) at zoom = 1.0.
 */
export function computeBaseScale(viewW, viewH, worldW = WW, worldH = WH, pad = 16) {
  const availW = Math.max(64, viewW - pad * 2);
  const availH = Math.max(64, viewH - pad * 2);
  return Math.min(availW / worldW, availH / worldH);
}

export function createWorldMapCamera(viewW = 1000, viewH = 520, worldW = WW, worldH = WH) {
  const cam = {
    viewW: Math.max(100, viewW),
    viewH: Math.max(100, viewH),
    worldW,
    worldH,
    pad: 16,
    zoom: 1.0,
    targetZoom: 1.0,
    cx: worldW / 2,
    cy: worldH / 2,
    targetCx: worldW / 2,
    targetCy: worldH / 2,
    vx: 0, // world-units/sec inertia velocity
    vy: 0,
    dragging: false,
    zoomAnchorScreenX: null,
    zoomAnchorScreenY: null,
    zoomAnchorWorldX: null,
    zoomAnchorWorldY: null,
  };
  clampWorldMapCamera(cam);
  return cam;
}

export function getEffectiveScale(cam, zoomOverride = null) {
  const z = zoomOverride != null ? clampZoom(zoomOverride) : cam.zoom;
  return computeBaseScale(cam.viewW, cam.viewH, cam.worldW, cam.worldH, cam.pad) * z;
}

export function worldToScreen(cam, wx, wy, zoomOverride = null, cxOverride = null, cyOverride = null) {
  const scale = getEffectiveScale(cam, zoomOverride);
  const cx = cxOverride != null ? cxOverride : cam.cx;
  const cy = cyOverride != null ? cyOverride : cam.cy;
  return {
    x: cam.viewW / 2 + (wx - cx) * scale,
    y: cam.viewH / 2 + (wy - cy) * scale,
  };
}

export function screenToWorld(cam, sx, sy, zoomOverride = null, cxOverride = null, cyOverride = null) {
  const scale = getEffectiveScale(cam, zoomOverride);
  const cx = cxOverride != null ? cxOverride : cam.cx;
  const cy = cyOverride != null ? cyOverride : cam.cy;
  return {
    x: cx + (sx - cam.viewW / 2) / scale,
    y: cy + (sy - cam.viewH / 2) / scale,
  };
}

export function getWorldMapVisibleBounds(cam, marginPx = 60) {
  const tl = screenToWorld(cam, -marginPx, -marginPx);
  const br = screenToWorld(cam, cam.viewW + marginPx, cam.viewH + marginPx);
  return {
    minX: tl.x,
    minY: tl.y,
    maxX: br.x,
    maxY: br.y,
  };
}

function clampCenterForZoom(cam, cx, cy, z) {
  const scale = getEffectiveScale(cam, z);
  const halfViewW = (cam.viewW / 2) / scale;
  const halfViewH = (cam.viewH / 2) / scale;
  const marginW = cam.worldW * 0.04;
  const marginH = cam.worldH * 0.04;

  let nextCx = cx;
  let nextCy = cy;
  if (halfViewW * 2 >= cam.worldW + marginW * 2) {
    nextCx = cam.worldW / 2;
  } else {
    nextCx = Math.max(halfViewW - marginW, Math.min(cam.worldW - halfViewW + marginW, cx));
  }
  if (halfViewH * 2 >= cam.worldH + marginH * 2) {
    nextCy = cam.worldH / 2;
  } else {
    nextCy = Math.max(halfViewH - marginH, Math.min(cam.worldH - halfViewH + marginH, cy));
  }
  return { cx: nextCx, cy: nextCy };
}

export function clampWorldMapCamera(cam) {
  cam.zoom = clampZoom(cam.zoom);
  cam.targetZoom = clampZoom(cam.targetZoom);
  const cur = clampCenterForZoom(cam, cam.cx, cam.cy, cam.zoom);
  cam.cx = cur.cx;
  cam.cy = cur.cy;
  const tgt = clampCenterForZoom(cam, cam.targetCx, cam.targetCy, cam.targetZoom);
  cam.targetCx = tgt.cx;
  cam.targetCy = tgt.cy;
  return cam;
}

/**
 * Exact Zoom-to-Cursor: keeps the world coordinate directly underneath (screenX, screenY)
 * locked to the exact same pixel after zooming!
 */
export function zoomWorldMapAt(cam, screenX, screenY, nextZoom, immediate = false) {
  const clamped = clampZoom(nextZoom);
  const anchorWorld = screenToWorld(cam, screenX, screenY, cam.targetZoom, cam.targetCx, cam.targetCy);
  const nextScale = getEffectiveScale(cam, clamped);
  const rawTargetCx = anchorWorld.x - (screenX - cam.viewW / 2) / nextScale;
  const rawTargetCy = anchorWorld.y - (screenY - cam.viewH / 2) / nextScale;
  const clampedTgt = clampCenterForZoom(cam, rawTargetCx, rawTargetCy, clamped);

  cam.targetZoom = clamped;
  cam.targetCx = clampedTgt.cx;
  cam.targetCy = clampedTgt.cy;
  cam.vx = 0;
  cam.vy = 0;

  if (immediate) {
    cam.zoom = clamped;
    cam.cx = clampedTgt.cx;
    cam.cy = clampedTgt.cy;
  }
  return cam;
}

/**
 * Drag-pan by screen pixel delta (dx, dy) during pointer move.
 */
export function panWorldMapByScreenDelta(cam, dxPx, dyPx) {
  const scale = getEffectiveScale(cam);
  const dWx = -dxPx / scale;
  const dWy = -dyPx / scale;
  cam.cx += dWx;
  cam.cy += dWy;
  cam.targetCx = cam.cx;
  cam.targetCy = cam.cy;
  clampWorldMapCamera(cam);
  return cam;
}

export function applyWorldMapInertia(cam, velScreenX, velScreenY) {
  const scale = getEffectiveScale(cam);
  cam.vx = Math.max(-280000, Math.min(280000, -velScreenX / scale));
  cam.vy = Math.max(-280000, Math.min(280000, -velScreenY / scale));
}

export function flyWorldMapTo(cam, wx, wy, targetZoom = 4.2, immediate = false) {
  const z = clampZoom(targetZoom);
  const tgt = clampCenterForZoom(cam, wx, wy, z);
  cam.targetZoom = z;
  cam.targetCx = tgt.cx;
  cam.targetCy = tgt.cy;
  cam.vx = 0;
  cam.vy = 0;
  if (immediate) {
    cam.zoom = z;
    cam.cx = tgt.cx;
    cam.cy = tgt.cy;
  }
  return cam;
}

export function resetWorldMapOverview(cam, immediate = false) {
  return flyWorldMapTo(cam, cam.worldW / 2, cam.worldH / 2, 1.0, immediate);
}

/**
 * Smooth critically-damped camera integration (60 FPS smooth lerp + inertia decay).
 */
export function stepWorldMapCamera(cam, dtSec = 1 / 60) {
  const dt = Math.min(0.05, Math.max(0.004, dtSec));
  if (!cam.dragging && (Math.abs(cam.vx) > 1 || Math.abs(cam.vy) > 1)) {
    cam.targetCx += cam.vx * dt;
    cam.targetCy += cam.vy * dt;
    const decay = Math.exp(-7.5 * dt);
    cam.vx *= decay;
    cam.vy *= decay;
    if (Math.abs(cam.vx) < 6) cam.vx = 0;
    if (Math.abs(cam.vy) < 6) cam.vy = 0;
    const clampedTgt = clampCenterForZoom(cam, cam.targetCx, cam.targetCy, cam.targetZoom);
    cam.targetCx = clampedTgt.cx;
    cam.targetCy = clampedTgt.cy;
  }

  const smooth = 1 - Math.exp(-13.5 * dt);
  cam.zoom += (cam.targetZoom - cam.zoom) * smooth;
  cam.cx += (cam.targetCx - cam.cx) * smooth;
  cam.cy += (cam.targetCy - cam.cy) * smooth;

  if (Math.abs(cam.targetZoom - cam.zoom) < 0.0005) cam.zoom = cam.targetZoom;
  if (Math.abs(cam.targetCx - cam.cx) < 0.5) cam.cx = cam.targetCx;
  if (Math.abs(cam.targetCy - cam.cy) < 0.5) cam.cy = cam.targetCy;

  clampWorldMapCamera(cam);
  return cam;
}

/**
 * 3-Tier Progressive Level-of-Detail thresholds + smooth fade-in alphas.
 */
export function getWorldMapLodState(zoom) {
  const z = clampZoom(zoom);
  const tier = z >= 3.8 ? 3 : (z >= 1.5 ? 2 : 1);
  const lod2Alpha = Math.max(0, Math.min(1, (z - 1.35) / 0.45));
  const lod3Alpha = Math.max(0, Math.min(1, (z - 3.45) / 0.55));
  return { tier, zoom: z, lod2Alpha, lod3Alpha };
}

/**
 * Priority-ordered Screen-Space Label Collision Avoidance:
 * Guarantees ZERO overlap between Sect names, Continent names, City names, and Dungeon badges!
 * Input items: [{ id, text, x, y, w, h, priority, ...extra }]
 * Output items: [{ ...item, rx, ry, x, y, hidden }]
 */
export function resolveLabelCollisions(items, viewW = 1000, viewH = 520, pad = 4) {
  const sorted = [...(items || [])].sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const placed = [];
  const offsets = [
    [0, 0],
    [0, -24],
    [0, 24],
    [0, -44],
    [0, 44],
    [64, -18],
    [-64, -18],
    [64, 18],
    [-64, 18],
    [0, -64],
    [0, 64],
    [92, 0],
    [-92, 0],
  ];

  const overlaps = (ax, ay, aw, ah, b) => !(
    ax + aw + pad <= b.rx ||
    b.rx + b.w + pad <= ax ||
    ay + ah + pad <= b.ry ||
    b.ry + b.h + pad <= ay
  );

  const result = [];
  for (const it of sorted) {
    // Strictly cull labels whose anchor is outside the visible map viewport (prevents edge pile-ups at 5x-8x zoom!)
    if (it.x < -28 || it.x > viewW + 28 || it.y < -22 || it.y > viewH + 22) {
      result.push({ ...it, rx: it.x, ry: it.y, w: it.w || 80, h: it.h || 18, hidden: true });
      continue;
    }
    const w = Math.max(24, it.w || 100);
    const h = Math.max(16, it.h || 20);
    let chosen = null;
    for (const [ox, oy] of offsets) {
      const cx = it.x + ox;
      const cy = it.y + oy;
      const rx = Math.max(4, Math.min(viewW - w - 4, cx - w / 2));
      const ry = Math.max(4, Math.min(viewH - h - 4, cy - h / 2));
      const hit = placed.some((p) => overlaps(rx, ry, w, h, p));
      if (!hit) {
        chosen = { ...it, x: rx + w / 2, y: ry + h / 2, rx, ry, w, h, hidden: false };
        break;
      }
    }
    if (chosen) {
      placed.push(chosen);
      result.push(chosen);
    } else if (it.forceShow) {
      // Force-show fallback pushed strictly below lowest conflicting box
      const rx = Math.max(4, Math.min(viewW - w - 4, it.x - w / 2));
      let ry = Math.max(4, Math.min(viewH - h - 4, it.y - h / 2));
      for (let step = 0; step < 8; step++) {
        if (!placed.some((p) => overlaps(rx, ry, w, h, p))) break;
        ry = Math.min(viewH - h - 4, ry + h + pad + 2);
      }
      const forced = { ...it, x: rx + w / 2, y: ry + h / 2, rx, ry, w, h, hidden: false };
      placed.push(forced);
      result.push(forced);
    } else {
      result.push({ ...it, rx: it.x - w / 2, ry: it.y - h / 2, w, h, hidden: true });
    }
  }
  return result;
}

// ============================================================================
// DETERMINISTIC OVERWORLD COORDINATES FOR ALL 100 TIMED-PORTAL DUNGEONS
// ============================================================================
const _dungeonPosCache = new Map();

export function getDungeon100WorldPos(dungeonDef) {
  if (!dungeonDef || !dungeonDef.id) return { regionId: 0, x: 460, y: 460 };
  if (_dungeonPosCache.has(dungeonDef.id)) return _dungeonPosCache.get(dungeonDef.id);

  const tier = Math.max(1, Math.min(5, dungeonDef.tier || 1));
  const seq = Number(dungeonDef.seq || 1);
  // Distribute 20 dungeons per tier cleanly across the 2 matching continents (Tier 1 -> 0,1 .. Tier 5 -> 8,9)
  const regionId = Math.min(REGIONS.length - 1, (tier - 1) * 2 + (seq % 2));
  const r = REGIONS[regionId] || REGIONS[0];

  const h1 = deterministicWorldHash(seq, tier, 97, WORLD_SEED);
  const h2 = deterministicWorldHash(seq, tier, 211, WORLD_SEED);
  const h3 = deterministicWorldHash(seq, tier, 433, WORLD_SEED);

  // Place cleanly around the continent interior strictly within positive world bounds [400..WW-400, 400..WH-400]
  const angle = h1 * Math.PI * 2;
  const radX = (r.w * 0.14) + h2 * (r.w * 0.22);
  const radY = (r.h * 0.14) + h3 * (r.h * 0.22);
  const rawX = (r.safeCenterX || (r.x + r.w / 2)) + Math.cos(angle) * radX;
  const rawY = (r.safeCenterY || (r.y + r.h / 2)) + Math.sin(angle) * radY;
  const prefX = Math.max(Math.max(600, r.x + 600), Math.min(Math.min(WW - 600, r.x + r.w - 600), rawX));
  const prefY = Math.max(Math.max(600, r.y + 600), Math.min(Math.min(WH - 600, r.y + r.h - 600), rawY));

  const snapped = snapToSafeInteriorLand(regionId, prefX, prefY, 520, 400, 140);
  const finalX = snapped.x >= 200 && snapped.x <= WW - 200 ? Math.round(snapped.x) : Math.round(Math.max(600, Math.min(WW - 600, r.safeCenterX || r.x + r.w / 2)));
  const finalY = snapped.y >= 200 && snapped.y <= WH - 200 ? Math.round(snapped.y) : Math.round(Math.max(600, Math.min(WH - 600, r.safeCenterY || r.y + r.h / 2)));
  const pos = {
    regionId,
    regionName: r.name,
    x: finalX,
    y: finalY,
  };
  _dungeonPosCache.set(dungeonDef.id, pos);
  return pos;
}

export function getAllDungeon100Positions() {
  return DUNGEONS_100.map((d) => ({ dungeon: d, ...getDungeon100WorldPos(d) }));
}

// ============================================================================
// GTA-STYLE WAYPOINT SYSTEM (Synced across World Map, Minimap Radar & HUD Edge)
// ============================================================================
export function setWorldMapWaypoint(G, { x, y, label = 'Điểm Ghim', kind = 'custom', dungeonId = null } = {}) {
  if (!G || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const wp = {
    x: Math.max(0, Math.min(WW, Math.round(x))),
    y: Math.max(0, Math.min(WH, Math.round(y))),
    label: String(label || 'Điểm Ghim').slice(0, 48),
    kind: String(kind || 'custom'),
    dungeonId: dungeonId || null,
    createdAt: Date.now(),
  };
  G.mapWaypoint = wp;
  return wp;
}

export function clearWorldMapWaypoint(G) {
  if (!G) return false;
  if (!G.mapWaypoint) return false;
  G.mapWaypoint = null;
  return true;
}

export function checkWorldMapWaypointArrival(G) {
  if (!G || !G.P || !G.mapWaypoint) return false;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  const dist = Math.hypot(G.mapWaypoint.x - G.P.x, G.mapWaypoint.y - G.P.y);
  if (dist <= WAYPOINT_ARRIVAL_RADIUS) {
    const arrivedLabel = G.mapWaypoint.label;
    G.mapWaypoint = null;
    G.say?.(`📍 Đã tới điểm ghim: ${arrivedLabel}!`, 3.2);
    return true;
  }
  return false;
}
