// ============================================================================
// CENTRALIZED GEOMETRY PLACEMENT GUARD (`js/world/sceneryPlacementRules.js`)
//
// Single source of truth for `canPlaceProp(mapId, x, y, radius, category)` and
// smart spiral relocation (`resolveSafePropPlacement`).
// Enforces hard geometric barriers so NO automatic diorama, tree, or prop can
// ever overlap lakes (e.g. Hồ Thanh Vân), rivers, sea, roads, building roofs,
// building front doors, NPCs, Spawn, Teleport, or Arena Stage!
// ============================================================================

import {
  REGIONS,
  WATERS,
  RIVERS,
  ROADS,
  BUILDINGS,
  CITY_WALLS,
  NPCS,
  PORTALS,
  isPointInWater,
  isPointInDeepSea,
} from '../config/worldData.js';
import { HIDDEN_NPCS } from '../config/hiddenQuests.js';
import { ARENA_STAGE } from '../systems/arena.js';

export const DRY_LAND_CATEGORIES = new Set([
  'dry_land',
  'village',
  'wild_nature',
  'urban_clean',
]);

export const PLACEMENT_MARGINS = {
  waterPadPx: 50,
  roadExtraPadPx: 25,
  buildingSidePadPx: 30,
  buildingFrontDoorPadPx: 70,
  npcMinDistPx: 95,
  spawnMinDistPx: 105,
  teleportMinDistPx: 105,
  portalMinDistPx: 120,
  maxSpiralAttempts: 16,
  maxSpiralRadiusPx: 320,
};

function parseRegionIdFromMapId(mapId, explicitRegionId) {
  if (explicitRegionId != null && Number.isFinite(explicitRegionId)) return explicitRegionId;
  if (mapId === 'thien_thanh' || mapId === 'region_0') return 0;
  if (typeof mapId === 'string' && mapId.startsWith('region_')) {
    const n = Number(mapId.slice(7));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Exact distance from (x, y) to the closest road segment edge (subtracting half road width).
 * Returns `{ distToCenter, clearance, road }` where `clearance = distToCenter - halfRoadWidth`.
 */
export function measureRoadClearance(x, y, regionId = null) {
  let minClearance = Infinity;
  let minCenter = Infinity;
  let closestRoad = null;
  for (let i = 0; i < (ROADS || []).length; i++) {
    const rd = ROADS[i];
    if (regionId != null && rd.regionId !== regionId) continue;
    const halfW = (rd.width || 62) * 0.5;
    const padBox = halfW + 240;
    if (x < rd.minX - padBox || x > rd.maxX + padBox || y < rd.minY - padBox || y > rd.maxY + padBox) continue;
    const pts = rd.points || [];
    for (let j = 0; j < pts.length; j++) {
      const dx = pts[j].x - x;
      const dy = pts[j].y - y;
      const d = Math.hypot(dx, dy);
      const clr = d - halfW;
      if (clr < minClearance) {
        minClearance = clr;
        minCenter = d;
        closestRoad = rd;
      }
    }
  }
  return { distToCenter: minCenter, clearance: minClearance, road: closestRoad };
}

/**
 * Centralized geometric validator for placing any prop, tree, or diorama.
 *
 * @param {string} mapId - e.g. 'thien_thanh', 'region_0', 'region_1', 'private_homestead', 'private_sect'
 * @param {number} x - world X coordinate
 * @param {number} y - world Y coordinate
 * @param {number} [radius=24] - footprint / canopy clearance radius in px
 * @param {string} [category='wild_nature'] - 'dry_land' | 'village' | 'wild_nature' | 'urban_clean' | 'water_prop'
 * @param {object} [opts={}] - optional fine overrides (e.g., footprintRx/Ry, allowUrbanAvenue, allowCityWall, ignoreBuildingId)
 * @returns {{ ok: boolean, reason: string | null }}
 */
export function canPlaceProp(mapId, x, y, radius = 24, category = 'wild_nature', opts = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return { ok: false, reason: 'invalid_coords' };
  }
  const r = Math.max(0, Number(radius) || 0);
  const isDryLand = DRY_LAND_CATEGORIES.has(category);
  const isPrivate = mapId === 'private_homestead' || mapId === 'private_sect';
  const regionId = parseRegionIdFromMapId(mapId, opts.regionId);

  // Private maps have their own dedicated layouts (Homestead / Sect)
  if (isPrivate) {
    return { ok: true, reason: null };
  }

  // 1. ABSOLUTE WATER BAN (+50px safety margin outside lakes like Hồ Thanh Vân, rivers, streams & ocean!)
  if (isDryLand && !opts.allowWater) {
    const waterPad = PLACEMENT_MARGINS.waterPadPx + r;
    if (isPointInWater(x, y, waterPad) || isPointInDeepSea(x, y, waterPad)) {
      return { ok: false, reason: 'water_overlap' };
    }
    // Check full visual footprint perimeter for large dioramas (e.g. terrace village)
    const fpRx = Number(opts.footprintRx) || 0;
    const fpRy = Number(opts.footprintRy) || 0;
    if (fpRx > 0 || fpRy > 0) {
      const samplePts = [
        [x - fpRx, y - fpRy],
        [x + fpRx, y - fpRy],
        [x - fpRx, y + fpRy * 0.45],
        [x + fpRx, y + fpRy * 0.45],
        [x, y - fpRy],
        [x - fpRx, y],
        [x + fpRx, y],
      ];
      for (let i = 0; i < samplePts.length; i++) {
        const [sx, sy] = samplePts[i];
        if (isPointInWater(sx, sy, PLACEMENT_MARGINS.waterPadPx) || isPointInDeepSea(sx, sy, PLACEMENT_MARGINS.waterPadPx)) {
          return { ok: false, reason: 'water_footprint_overlap' };
        }
      }
    }
  }

  // 2. ROAD & AVENUE BAN (`dist >= halfRoadWidth + radius + 25px`)
  if (!opts.allowUrbanAvenue && !opts.ignoreRoads) {
    const minReqClearance = r + (opts.roadExtraPadPx ?? PLACEMENT_MARGINS.roadExtraPadPx);
    const { clearance } = measureRoadClearance(x, y, regionId);
    if (clearance < minReqClearance) {
      return { ok: false, reason: 'road_overlap' };
    }
  }

  // 3. BUILDING BODY (+30px) & FRONT-DOOR (+70px) BAN
  if (!opts.ignoreBuildings) {
    const sidePad = (opts.buildingSidePadPx ?? PLACEMENT_MARGINS.buildingSidePadPx) + r;
    const frontPad = (opts.buildingFrontDoorPadPx ?? PLACEMENT_MARGINS.buildingFrontDoorPadPx) + r;
    for (let i = 0; i < (BUILDINGS || []).length; i++) {
      const b = BUILDINGS[i];
      if (!b || b.hidden) continue;
      if (opts.ignoreBuildingId && b.id === opts.ignoreBuildingId) continue;
      if (regionId != null && b.regionId != null && b.regionId !== regionId) continue;

      // Building body + roof footprint + 30px side/top clearance
      if (x >= b.x - sidePad && x <= b.x + b.w + sidePad &&
          y >= b.y - sidePad && y <= b.y + b.h + sidePad) {
        return { ok: false, reason: 'building_overlap' };
      }
      // Building south front-door apron (+70px)
      if (x >= b.x - 16 - r && x <= b.x + b.w + 16 + r &&
          y >= b.y + b.h && y <= b.y + b.h + frontPad) {
        return { ok: false, reason: 'building_front_door' };
      }
    }
  }

  // Optional City Wall ban (except explicit city gates placed directly on the wall seam!)
  if (!opts.allowCityWall && (regionId === 0 || mapId === 'thien_thanh')) {
    for (let i = 0; i < (CITY_WALLS || []).length; i++) {
      const cw = CITY_WALLS[i];
      if (x >= cw.x - r - 12 && x <= cw.x + cw.w + r + 12 &&
          y >= cw.y - r - 12 && y <= cw.y + cw.h + r + 12) {
        return { ok: false, reason: 'city_wall_overlap' };
      }
    }
  }

  // 4. NPC (95px), SPAWN (105px), TELEPORT (105px), ARENA & PORTALS BAN
  const npcMin = opts.minNpcDist ?? PLACEMENT_MARGINS.npcMinDistPx;
  if (npcMin > 0) {
    for (let i = 0; i < (NPCS || []).length; i++) {
      const n = NPCS[i];
      if (!n || n.hidden) continue;
      if (Math.hypot(x - n.x, y - n.y) < npcMin) {
        return { ok: false, reason: 'npc_overlap' };
      }
    }
    for (let i = 0; i < (HIDDEN_NPCS || []).length; i++) {
      const h = HIDDEN_NPCS[i];
      if (!h || h.celestial || h.hidden) continue;
      if (Math.hypot(x - h.x, y - h.y) < npcMin) {
        return { ok: false, reason: 'hidden_npc_overlap' };
      }
    }
  }

  if (Math.hypot(x - 460, y - 460) < PLACEMENT_MARGINS.spawnMinDistPx) {
    return { ok: false, reason: 'spawn_overlap' };
  }
  if (Math.hypot(x - 560, y - 560) < PLACEMENT_MARGINS.teleportMinDistPx) {
    return { ok: false, reason: 'teleport_overlap' };
  }
  if (!opts.allowArena && Math.hypot(x - ARENA_STAGE.x, y - ARENA_STAGE.y) < ARENA_STAGE.r + 58) {
    return { ok: false, reason: 'arena_overlap' };
  }
  if (!opts.ignorePortals) {
    for (let i = 0; i < (PORTALS || []).length; i++) {
      const p = PORTALS[i];
      if (p && Math.hypot(x - p.x, y - p.y) < PLACEMENT_MARGINS.portalMinDistPx) {
        return { ok: false, reason: 'portal_overlap' };
      }
    }
  }

  return { ok: true, reason: null };
}

/**
 * Smart golden-angle spiral relocation: tries (x, y) first; if blocked by any
 * geometric rule, searches up to 16 points within 320px radius. If none is clean,
 * returns `{ ok: false }` so caller SKIPS drawing cleanly (NEVER force-places!).
 */
export function resolveSafePropPlacement(mapId, x, y, radius = 24, category = 'wild_nature', opts = {}) {
  const first = canPlaceProp(mapId, x, y, radius, category, opts);
  if (first.ok) {
    return { ok: true, x: Math.round(x), y: Math.round(y), relocated: false, reason: null };
  }
  const maxAttempts = Math.min(16, opts.maxAttempts ?? PLACEMENT_MARGINS.maxSpiralAttempts);
  const maxRadius = Math.min(320, opts.maxRadius ?? PLACEMENT_MARGINS.maxSpiralRadiusPx);
  const minStep = Math.max(64, radius * 1.45);
  const goldenAngle = 2.399963229728653; // ~137.508°

  for (let i = 0; i < maxAttempts; i++) {
    const frac = (i + 1) / maxAttempts;
    const dist = minStep + frac * Math.max(0, maxRadius - minStep);
    const ang = i * goldenAngle;
    const nx = Math.round(x + Math.cos(ang) * dist);
    const ny = Math.round(y + Math.sin(ang) * dist);
    const check = canPlaceProp(mapId, nx, ny, radius, category, opts);
    if (check.ok) {
      return { ok: true, x: nx, y: ny, relocated: true, reason: null };
    }
  }
  return { ok: false, x: Math.round(x), y: Math.round(y), relocated: false, reason: first.reason };
}

/**
 * Provides exact geometry overlay primitives (Water=Blue, Roads=Yellow, Buildings=Red, NPC/Spawn=Green)
 * for the localhost `F9` Map Layout Editor (`G` key toggle).
 */
export function getGeometryAuditPrimitives(regionId = 0) {
  return {
    waters: (WATERS || []).filter((w) => regionId == null || w.regionId === regionId),
    rivers: (RIVERS || []).filter((r) => regionId == null || r.regionId === regionId),
    roads: (ROADS || []).filter((r) => regionId == null || r.regionId === regionId),
    buildings: (BUILDINGS || []).filter((b) => !b.hidden && (regionId == null || b.regionId == null || b.regionId === regionId)),
    cityWalls: regionId === 0 ? (CITY_WALLS || []) : [],
    npcs: [
      ...(NPCS || []).filter((n) => !n.hidden),
      ...(HIDDEN_NPCS || []).filter((h) => !h.celestial && !h.hidden),
    ],
    criticalCircles: [
      { x: 460, y: 460, r: PLACEMENT_MARGINS.spawnMinDistPx, label: 'Hồi Sinh' },
      { x: 560, y: 560, r: PLACEMENT_MARGINS.teleportMinDistPx, label: 'Truyền Tống' },
      { x: ARENA_STAGE.x, y: ARENA_STAGE.y, r: ARENA_STAGE.r + 58, label: 'Lôi Đài' },
    ],
  };
}

