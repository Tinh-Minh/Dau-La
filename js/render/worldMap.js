// ============================================================================
// INTERACTIVE GTA VI-STYLE WORLD MAP MODAL (Zoom 0.85x..8.0x, Inertia Pan,
// Pinch-to-Zoom, 3-Tier Progressive LOD, Offscreen Terrain Cache,
// Anti-Collision Vector Labels, Live Open Dungeons, Popover Cards & Waypoints)
// ============================================================================

import { WW, WH } from '../config/constants.js';
import {
  REGIONS, BRIDGES, SEA_ISLETS, SEA_LANE_PATHS, WATERS, RIVERS, RIVER_BRIDGES,
  SUB_BIOMES, PORTALS, ROADS, MOUNTAIN_RANGES, WATERFALLS, DIORAMA_CLUSTERS,
  WORLD_LANDMARKS, COASTAL_PIERS, NPCS,
} from '../config/worldData.js';
import { isPortalClosed, getPortalCoords } from '../systems/portalManager.js';
import { getRegionMonsterCamps } from '../systems/monsterCamps.js';
import {
  CELESTIAL_W, CELESTIAL_H, CELESTIAL_ISLANDS, CELESTIAL_BRIDGES,
  CELESTIAL_VEIN, CELESTIAL_RETURN_PORTAL, CELESTIAL_PALACE, CELESTIAL_DEITIES,
} from '../systems/celestialRealm.js';
import { getQuestObjective } from '../systems/story.js';
import { teleportToRegion } from '../systems/teleport.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast, getCharacterNavTabs, handleCharacterNavTab, isMobilePopupViewport } from '../core/uiManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { getSyncedWorldNowMs } from '../core/worldClock.js';
import { SECT_W, SECT_H, SECT_LOCS, SECT_STREAM_POINTS, SECT_POND, SECT_BRIDGES, HOMESTEAD_W, HOMESTEAD_H, HS_LOCS } from './privateMaps.js';
import { enterSectMap, exitSectMap } from '../systems/sectSystem.js';
import { getAllOpenWorldSects, isSectShieldActive, getSectBounds } from '../systems/openWorldSect.js';
import { enterHomestead, exitHomestead } from '../systems/homestead.js';
import { getCachedBountyBoard, fetchBountyBoardServer } from '../systems/pkKarmaSystem.js';
import { openBountyBoardModal } from '../systems/pkKarmaUI.js';
import { formatSpiritStones } from '../systems/currencyStore.js';
import {
  getCurrentlyOpenDungeons,
  requestEnterDungeon100Portal,
  formatCountdownMMSS,
} from '../systems/dungeonPortalScheduler.js';
import { enterDungeon100Run } from '../systems/dungeonUI.js';
import {
  WORLD_MAP_MIN_ZOOM,
  WORLD_MAP_MAX_ZOOM,
  DUNGEON_TIER_MAP_STYLE,
  createWorldMapCamera,
  getEffectiveScale,
  worldToScreen,
  screenToWorld,
  getWorldMapVisibleBounds,
  zoomWorldMapAt,
  panWorldMapByScreenDelta,
  applyWorldMapInertia,
  flyWorldMapTo,
  resetWorldMapOverview,
  stepWorldMapCamera,
  getWorldMapLodState,
  resolveLabelCollisions,
  getDungeon100WorldPos,
  setWorldMapWaypoint,
  clearWorldMapWaypoint,
} from './worldMapCamera.js';

// Offscreen Terrain Cache (built once -> 0.2ms drawImage per frame at 60 FPS!)
let _terrainCacheCanvas = null;
const TERRAIN_CACHE_W = 2048;
const TERRAIN_CACHE_H = 960;

function getOrBuildBaseTerrainCache() {
  if (_terrainCacheCanvas) return _terrainCacheCanvas;
  if (typeof document === 'undefined') return null;
  const off = document.createElement('canvas');
  off.width = TERRAIN_CACHE_W;
  off.height = TERRAIN_CACHE_H;
  const ctx = off.getContext('2d');
  const sx = TERRAIN_CACHE_W / WW;
  const sy = TERRAIN_CACHE_H / WH;
  const tx = (x) => x * sx;
  const ty = (y) => y * sy;

  // 1. Rich deep ocean radial gradient + nautical contour rings & subtle graticules
  const seaGrad = ctx.createRadialGradient(
    TERRAIN_CACHE_W * 0.5, TERRAIN_CACHE_H * 0.48, 80,
    TERRAIN_CACHE_W * 0.5, TERRAIN_CACHE_H * 0.5, TERRAIN_CACHE_W * 0.68,
  );
  seaGrad.addColorStop(0, '#0f5686');
  seaGrad.addColorStop(0.55, '#0b3e67');
  seaGrad.addColorStop(1, '#062644');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, TERRAIN_CACHE_W, TERRAIN_CACHE_H);

  // Subtle nautical latitude/longitude grid & soft ocean wave contours
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 214, 240, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 64; y < TERRAIN_CACHE_H; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(TERRAIN_CACHE_W, y);
    ctx.stroke();
  }
  for (let x = 128; x < TERRAIN_CACHE_W; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, TERRAIN_CACHE_H);
    ctx.stroke();
  }
  // Dashed Khinh Công Sea-Lane Guides across the Great Ocean
  ctx.strokeStyle = 'rgba(148, 232, 248, 0.28)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([7, 8]);
  for (const lane of (SEA_LANE_PATHS || [])) {
    if (!lane.points || lane.points.length < 2) continue;
    ctx.beginPath();
    lane.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 2. 10 Organic Continents with shallow-sea bathymetric rings + golden sandy coastlines
  for (const r of REGIONS) {
    const rx = tx(r.x);
    const ry = ty(r.y);
    const rw = r.w * sx;
    const rh = r.h * sy;
    const grad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    grad.addColorStop(0, r.bg);
    grad.addColorStop(1, '#121a28');

    if (Array.isArray(r.landPoly) && r.landPoly.length >= 3) {
      ctx.save();
      ctx.beginPath();
      r.landPoly.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
      ctx.closePath();
      ctx.lineJoin = 'round';
      // Outer bathymetric contour ring
      ctx.strokeStyle = 'rgba(56, 206, 232, 0.24)';
      ctx.lineWidth = 22;
      ctx.stroke();
      // Turquoise shallow shelf
      ctx.strokeStyle = 'rgba(54, 198, 224, 0.54)';
      ctx.lineWidth = 11;
      ctx.stroke();
      // Golden sandy beach
      ctx.strokeStyle = '#ecd495';
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  // 3. 167 Stepping-Stone Transfer Islets & Coastal Reefs
  for (const isl of (SEA_ISLETS || [])) {
    ctx.fillStyle = isl.isSteppingStone ? '#f2dc9b' : '#d8c48a';
    ctx.strokeStyle = isl.isSteppingStone ? 'rgba(92, 224, 242, 0.72)' : 'rgba(72, 206, 228, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(tx(isl.cx), ty(isl.cy), Math.max(3, isl.rx * sx), Math.max(3, isl.ry * sy), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  _terrainCacheCanvas = off;
  return off;
}

function drawLabelPill(ctx, text, cx, cy, bg = 'rgba(8, 12, 24, 0.86)', fg = '#ffffff', font = '700 12px system-ui, sans-serif', border = null, maxW = 196) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(text);
  const w = Math.min(maxW, Math.ceil(metrics.width) + 14);
  const h = 20;
  const rx = Math.round(cx - w / 2);
  const ry = Math.round(cy - h / 2);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 5);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.fillText(text, Math.round(cx), Math.round(cy) + 0.5, maxW - 8);
  ctx.restore();
}

function measurePillWidth(ctx, text, font = '700 12px system-ui, sans-serif', maxW = 196) {
  ctx.save();
  ctx.font = font;
  const w = Math.min(maxW, Math.ceil(ctx.measureText(text).width) + 16);
  ctx.restore();
  return w;
}

function formatRatesSummary(rates) {
  if (!rates) return '';
  const parts = [];
  if (rates.divine > 0) parts.push(`Cấp Thần ${rates.divine}%`);
  if (rates.epic > 0) parts.push(`Sử Thi ${rates.epic}%`);
  if (rates.high > 0) parts.push(`Cấp Cao ${rates.high}%`);
  if (rates.rare > 0) parts.push(`Cấp Hiếm ${rates.rare}%`);
  if (rates.common > 0) parts.push(`Thường ${rates.common}%`);
  return parts.join(' · ');
}

function drawInteractiveContinentMap(wcv, G, cam, state, nowSec) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width;
  const H = wcv.height;
  cam.viewW = W;
  cam.viewH = H;

  const scale = getEffectiveScale(cam);
  const lod = getWorldMapLodState(cam.zoom);
  const bounds = getWorldMapVisibleBounds(cam, 90);
  const toPt = (wx, wy) => worldToScreen(cam, wx, wy);
  const inBounds = (x, y, pad = 600) => x >= bounds.minX - pad && x <= bounds.maxX + pad && y >= bounds.minY - pad && y <= bounds.maxY + pad;

  // 1. Deep Sea background (for zoom < 1.0 or edge padding)
  ctx.fillStyle = '#062644';
  ctx.fillRect(0, 0, W, H);

  // 2. Layer 1: Blit Cached Base Terrain in 1 GPU-accelerated drawImage() call!
  const baseCache = getOrBuildBaseTerrainCache();
  if (baseCache) {
    const tl = toPt(0, 0);
    const br = toPt(WW, WH);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baseCache, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  }

  const filters = state.filters;
  const streamedSet = new Set((G.getStreamStats && G.getStreamStats().loadedRegions) || []);
  const hitTargets = [];
  const labelQueue = [];

  // Highlight currently streamed continents softly
  for (const r of REGIONS) {
    if (!streamedSet.has(r.id) || !Array.isArray(r.landPoly)) continue;
    ctx.save();
    ctx.beginPath();
    r.landPoly.forEach((pt, idx) => {
      const sp = toPt(pt[0], pt[1]);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(105, 240, 174, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // TIER 2 PROGRESSIVE LOD (1.5x .. 8.0x — Smooth Fade-In Geography & Biomes)
  // =========================================================================
  if (lod.lod2Alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = lod.lod2Alpha;

    // 2A. Organic Sub-Biome Patches (Flower Hills, Dark Forest, Oasis, Snow, Swamp, Supernatural)
    for (const sb of (SUB_BIOMES || [])) {
      if (!inBounds(sb.cx, sb.cy, Math.max(sb.rx, sb.ry) + 400)) continue;
      const p = toPt(sb.cx, sb.cy);
      const rx = Math.max(6, sb.rx * scale);
      const ry = Math.max(6, sb.ry * scale);
      ctx.save();
      ctx.fillStyle = sb.mapTint || 'rgba(134, 239, 172, 0.25)';
      ctx.globalAlpha = lod.lod2Alpha * 0.48;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 248, 220, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      if (cam.zoom >= 2.0 && sb.name) {
        labelQueue.push({
          id: `sb_${sb.id || sb.name}`,
          text: sb.name,
          x: p.x,
          y: p.y,
          w: measurePillWidth(ctx, sb.name, '600 10.5px system-ui, sans-serif', 150),
          h: 17,
          priority: 48,
          bg: 'rgba(16, 28, 24, 0.78)',
          fg: '#d1fae5',
          font: '600 10.5px system-ui, sans-serif',
        });
      }
    }

    // 2B. Inland Lakes & Waters
    for (const w of (WATERS || [])) {
      if (!inBounds(w.x + w.w / 2, w.y + w.h / 2, Math.max(w.w, w.h))) continue;
      const tl = toPt(w.x, w.y);
      ctx.fillStyle = w.color || '#1c8eb3';
      ctx.globalAlpha = lod.lod2Alpha * 0.82;
      ctx.beginPath();
      ctx.roundRect(tl.x, tl.y, Math.max(3, w.w * scale), Math.max(3, w.h * scale), 4);
      ctx.fill();
    }

    // 2C. Inland Freshwater Rivers (Curved)
    ctx.globalAlpha = lod.lod2Alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const riv of (RIVERS || [])) {
      if (!riv.pts || riv.pts.length < 2) continue;
      if (riv.maxX < bounds.minX || riv.minX > bounds.maxX || riv.maxY < bounds.minY || riv.minY > bounds.maxY) continue;
      ctx.strokeStyle = 'rgba(14, 72, 98, 0.65)';
      ctx.lineWidth = Math.max(3.6, (riv.width || 90) * scale + 2.4);
      ctx.beginPath();
      riv.pts.forEach((pt, idx) => {
        const sp = toPt(pt[0], pt[1]);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.stroke();

      ctx.strokeStyle = riv.color || '#38bdf8';
      ctx.lineWidth = Math.max(2.0, (riv.width || 90) * scale);
      ctx.stroke();
    }

    // 2D. Terraced Mountain Ranges & Waterfalls
    for (const mt of (MOUNTAIN_RANGES || [])) {
      if (!inBounds(mt.cx, mt.cy, Math.max(mt.rx, mt.ry) + 300)) continue;
      const p = toPt(mt.cx, mt.cy);
      const rx = Math.max(8, mt.rx * scale);
      const ry = Math.max(6, mt.ry * scale);
      // 3 terraced contour rings
      for (const [frac, col] of [[1.0, 'rgba(90, 78, 66, 0.55)'], [0.68, 'rgba(128, 114, 98, 0.68)'], [0.36, 'rgba(218, 210, 196, 0.78)']]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx * frac, ry * frac, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Mountain peak icon
      ctx.fillStyle = '#f5f0e1';
      ctx.beginPath();
      ctx.moveTo(p.x - 5, p.y + 3);
      ctx.lineTo(p.x, p.y - 5);
      ctx.lineTo(p.x + 5, p.y + 3);
      ctx.closePath();
      ctx.fill();

      if (cam.zoom >= 2.2 && mt.name) {
        labelQueue.push({
          id: `mt_${mt.id}`,
          text: `⛰️ ${mt.name}`,
          x: p.x,
          y: p.y - ry * 0.45 - 10,
          w: measurePillWidth(ctx, `⛰️ ${mt.name}`, '600 10.5px system-ui, sans-serif', 165),
          h: 17,
          priority: 52,
          bg: 'rgba(34, 28, 22, 0.82)',
          fg: '#f3e8d2',
          font: '600 10.5px system-ui, sans-serif',
        });
      }
    }

    for (const wf of (WATERFALLS || [])) {
      if (!inBounds(wf.x, wf.y, 400)) continue;
      const p = toPt(wf.x, wf.y);
      ctx.fillStyle = '#bae6fd';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 2E. Organic Curved Catmull-Rom Spline Roads & Exact Wooden Bridges
    for (const rd of (ROADS || [])) {
      if (rd.maxX < bounds.minX || rd.minX > bounds.maxX || rd.maxY < bounds.minY || rd.minY > bounds.maxY) continue;
      const pts = rd.points;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      ctx.strokeStyle = 'rgba(72, 48, 24, 0.72)';
      ctx.lineWidth = Math.max(2.6, (rd.width || 66) * scale + 1.4);
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const sp = toPt(pts[i].x, pts[i].y);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      const lastPt = toPt(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.stroke();

      ctx.strokeStyle = '#e7d3a3';
      ctx.lineWidth = Math.max(1.3, (rd.width || 66) * scale * 0.7);
      ctx.stroke();
    }

    for (const br of (RIVER_BRIDGES || [])) {
      if (!inBounds(br.x, br.y, 300)) continue;
      const p = toPt(br.x, br.y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(br.angle || 0);
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-6, -3, 12, 6);
      ctx.strokeRect(-6, -3, 12, 6);
      ctx.restore();
    }

    for (const b of (BRIDGES || [])) {
      if (!inBounds(b.x, b.y, 400)) continue;
      const tl = toPt(b.x, b.y);
      ctx.fillStyle = '#ffd54a';
      ctx.fillRect(tl.x, tl.y, Math.max(5, b.w * scale), Math.max(5, b.h * scale));
    }

    // 2F. Village Diorama Clusters & Coastal Piers (controlled by campsAndProps filter)
    if (filters.campsAndProps) {
      for (const dio of (DIORAMA_CLUSTERS || [])) {
        if (!inBounds(dio.cx, dio.cy, 300)) continue;
        const p = toPt(dio.cx, dio.cy);
        ctx.fillStyle = dio.kind === 'village' ? '#fde68a' : dio.kind === 'harbor' ? '#7dd3fc' : '#d6d3d1';
        ctx.strokeStyle = '#3b1e06';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, cam.zoom >= 3.8 ? 3.8 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      for (const pier of (COASTAL_PIERS || [])) {
        if (!inBounds(pier.x, pier.y, 300)) continue;
        const p = toPt(pier.x, pier.y);
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
        ctx.strokeRect(p.x - 3.5, p.y - 3.5, 7, 7);
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // TIER 3 PROGRESSIVE LOD (3.8x .. 8.0x — Street, Buildings, NPCs, Camps, 4-Tier Sects)
  // =========================================================================
  if (lod.lod3Alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = lod.lod3Alpha;

    if (filters.campsAndProps) {
      // 3A. Landmark Buildings (houses, pagodas, inns, ruins)
      for (const lm of (WORLD_LANDMARKS || [])) {
        if (!inBounds(lm.x, lm.y, 300)) continue;
        const p = toPt(lm.x, lm.y);
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p.x - 4.5, p.y - 4.5, 9, 9);
        ctx.strokeRect(p.x - 4.5, p.y - 4.5, 9, 9);
      }

      // 3B. Named NPCs
      for (const npc of (NPCS || [])) {
        if (!inBounds(npc.x, npc.y, 200)) continue;
        const p = toPt(npc.x, npc.y);
        ctx.fillStyle = '#34d399';
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (cam.zoom >= 5.2 && npc.nm) {
          labelQueue.push({
            id: `npc_${npc.nm}_${npc.x}`,
            text: npc.nm,
            x: p.x,
            y: p.y - 12,
            w: measurePillWidth(ctx, npc.nm, '600 10px system-ui, sans-serif', 120),
            h: 16,
            priority: 42,
            bg: 'rgba(6, 78, 59, 0.86)',
            fg: '#d1fae5',
            font: '600 10px system-ui, sans-serif',
          });
        }
      }

      // 3C. Monster Camps with explicit Level Range badges (Lv.X-Y)
      for (const r of REGIONS) {
        if (r.x + r.w < bounds.minX || r.x > bounds.maxX || r.y + r.h < bounds.minY || r.y > bounds.maxY) continue;
        const camps = getRegionMonsterCamps(r.id);
        const minLv = Math.max(1, r.id * 9 + 1);
        const maxLv = Math.min(108, minLv + 10);
        for (let i = 0; i < camps.length; i++) {
          const c = camps[i];
          if (!inBounds(c.x, c.y, 200)) continue;
          const p = toPt(c.x, c.y);
          ctx.fillStyle = c.isEliteCamp ? '#ef4444' : '#f59e0b';
          ctx.strokeStyle = '#1f1308';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, c.isEliteCamp ? 4.4 : 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (c.isEliteCamp || cam.zoom >= 5.0) {
            const cMin = c.minLv || (c.isEliteCamp ? minLv + 4 : minLv);
            const cMax = c.maxLv || (c.isEliteCamp ? maxLv + 4 : maxLv);
            const txt = `${c.isEliteCamp ? '💀 ' : ''}Lv.${cMin}-${cMax}`;
            labelQueue.push({
              id: `camp_${r.id}_${i}`,
              text: txt,
              x: p.x,
              y: p.y + 13,
              w: measurePillWidth(ctx, txt, '700 9.5px system-ui, sans-serif', 92),
              h: 15,
              priority: c.isEliteCamp ? 46 : 36,
              bg: c.isEliteCamp ? 'rgba(124, 29, 18, 0.88)' : 'rgba(59, 30, 6, 0.82)',
              fg: c.isEliteCamp ? '#fef08a' : '#fde68a',
              font: '700 9.5px system-ui, sans-serif',
            });
          }
        }
      }

      // 3D. Overworld Fixed Portals (hidden when cleared)
      for (const p of (PORTALS || [])) {
        if (isPortalClosed(G, p.id)) continue;
        const pos = getPortalCoords(G, p);
        if (!inBounds(pos.x, pos.y, 200)) continue;
        const sp = toPt(pos.x, pos.y);
        ctx.fillStyle = p.color || '#c084fc';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // ALWAYS-CRISP CORE LAYERS (Cities, Open-World Sects, Wild Veins, Live Open Dungeons)
  // =========================================================================

  // A. 10 Cities (Screen-space crisp citadel markers)
  if (filters.cities) {
    for (const r of REGIONS) {
      const c = r.cityRect;
      if (!c) continue;
      const cxW = c.x + c.w / 2;
      const cyW = c.y + c.h / 2;
      const unlocked = (G.unlockedCities || [0]).includes(r.id);
      const tl = toPt(c.x, c.y);
      const cw = Math.max(10, c.w * scale);
      const ch = Math.max(10, c.h * scale);
      const cp = toPt(cxW, cyW);

      ctx.save();
      ctx.fillStyle = unlocked ? 'rgba(77, 208, 225, 0.52)' : 'rgba(255, 255, 255, 0.22)';
      ctx.strokeStyle = unlocked ? '#67e8f9' : '#f5d08a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(tl.x, tl.y, cw, ch, 3);
      ctx.fill();
      ctx.stroke();

      // Citadel emblem center
      ctx.fillStyle = unlocked ? '#083344' : '#3b1e06';
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = unlocked ? '#67e8f9' : '#fde68a';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(unlocked ? '✦' : '🔒', cp.x, cp.y + 0.5);
      ctx.restore();

      hitTargets.push({
        kind: 'city',
        id: `city_${r.id}`,
        region: r,
        wx: cxW,
        wy: cyW,
        sx: cp.x,
        sy: cp.y,
        r: Math.max(15, Math.min(28, Math.max(cw, ch) * 0.55)),
      });

      // Region Name + City Name queued into collision-avoidance resolver!
      const lp = toPt(r.labelX || (r.x + r.w / 2), r.labelY || (r.y + r.h / 2));
      const regText = r.name;
      const cityText = `${unlocked ? '✦ ' : '🔒 '}${r.city}`;
      labelQueue.push({
        id: `region_${r.id}`,
        text: regText,
        x: lp.x,
        y: lp.y - 16,
        w: measurePillWidth(ctx, regText, '700 11.5px system-ui, sans-serif', 168),
        h: 20,
        priority: 85,
        forceShow: cam.zoom <= 1.6,
        bg: 'rgba(10, 14, 28, 0.88)',
        fg: '#fff4d2',
        border: 'rgba(236, 212, 149, 0.45)',
        font: '700 11.5px system-ui, sans-serif',
      });
      labelQueue.push({
        id: `citylbl_${r.id}`,
        text: cityText,
        x: cp.x,
        y: cp.y + Math.max(14, ch / 2 + 12),
        w: measurePillWidth(ctx, cityText, '700 10.5px system-ui, sans-serif', 168),
        h: 19,
        priority: 78,
        bg: unlocked ? 'rgba(12, 46, 58, 0.92)' : 'rgba(34, 24, 38, 0.88)',
        fg: unlocked ? '#80f0ff' : '#fde68a',
        border: unlocked ? 'rgba(103, 232, 249, 0.45)' : 'rgba(253, 230, 138, 0.35)',
        font: '700 10.5px system-ui, sans-serif',
      });
    }
  }

  // B. Open-World 4-Tier Sect Compounds (Full 4-Zone Breakdown at Tier 3 Zoom!)
  if (filters.sects) {
    for (const s of getAllOpenWorldSects()) {
      const b = getSectBounds(s);
      const tl = toPt(b.left, b.top);
      const rw = Math.max(16, b.w * scale);
      const rh = Math.max(20, b.h * scale);
      const center = toPt(s.center_x, s.center_y);
      const underSiege = !!(s.capturer_user_id || s.gate_hp < s.gate_max_hp || s.siege_vulnerable);
      const shielded = isSectShieldActive(s);

      ctx.save();
      ctx.fillStyle = underSiege
        ? 'rgba(239, 68, 68, 0.38)'
        : shielded
          ? 'rgba(56, 189, 248, 0.32)'
          : 'rgba(245, 196, 81, 0.36)';
      ctx.strokeStyle = underSiege && Math.sin(nowSec * 7) > 0 ? '#ef4444' : (shielded ? '#38bdf8' : '#fde047');
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(tl.x, tl.y, rw, rh, 4);
      ctx.fill();
      ctx.stroke();

      // 4 terraced horizontal divider bands
      ctx.strokeStyle = 'rgba(255, 245, 200, 0.72)';
      ctx.lineWidth = 1;
      for (const frac of [0.22, 0.46, 0.74]) {
        ctx.beginPath();
        ctx.moveTo(tl.x, tl.y + rh * frac);
        ctx.lineTo(tl.x + rw, tl.y + rh * frac);
        ctx.stroke();
      }

      // At Tier 3 zoom (>= 3.8x), draw the 4 distinct Sect Zones inside the compound!
      if (lod.lod3Alpha > 0.15 && rh >= 48) {
        const zones4 = [
          { name: '👑 Đại Điện Chưởng Môn', fracY: 0.11 },
          { name: '📜 Trưởng Lão Viện', fracY: 0.34 },
          { name: '⚔️ Đệ Tử Viện', fracY: 0.60 },
          { name: '⛩️ Cổng Sơn Môn', fracY: 0.87 },
        ];
        for (const z4 of zones4) {
          labelQueue.push({
            id: `sect4_${s.id}_${z4.name}`,
            text: z4.name,
            x: tl.x + rw / 2,
            y: tl.y + rh * z4.fracY,
            w: measurePillWidth(ctx, z4.name, '700 10px system-ui, sans-serif', 156),
            h: 16,
            priority: 62,
            bg: 'rgba(59, 30, 6, 0.88)',
            fg: '#fef3c7',
            border: '#d97706',
            font: '700 10px system-ui, sans-serif',
          });
        }
      }
      ctx.restore();

      const sectTitle = `${underSiege ? '⚔️ ' : '🏯 '}${s.sect_name}`;
      labelQueue.push({
        id: `sect_${s.id}`,
        text: sectTitle,
        x: center.x,
        y: tl.y - 14,
        w: measurePillWidth(ctx, sectTitle, '700 11px system-ui, sans-serif', 180),
        h: 20,
        priority: 92, // Higher priority than continent name -> ZERO overlap!
        forceShow: true,
        bg: underSiege ? 'rgba(124, 29, 18, 0.95)' : 'rgba(24, 15, 6, 0.92)',
        fg: underSiege ? '#fef08a' : '#ffe39c',
        border: underSiege ? '#f87171' : '#eab308',
        font: '700 11px system-ui, sans-serif',
      });

      hitTargets.push({
        kind: 'sect',
        id: `sect_${s.id}`,
        sect: s,
        wx: s.center_x,
        wy: s.center_y,
        sx: center.x,
        sy: center.y,
        r: Math.max(16, Math.min(34, Math.max(rw, rh) * 0.55)),
      });
    }
  }

  // C. Wild Spirit Veins
  if (filters.veins) {
    for (const v of (G.wildVeins || [])) {
      const vp = toPt(v.x, v.y);
      ctx.save();
      ctx.fillStyle = v.owner === 'player' ? '#4ade80' : '#fb923c';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(vp.x, vp.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // D. LIVE OPEN DUNGEONS (5-Tier Color-Coded Pulsing Vortex Portals!)
  const nowMs = getSyncedWorldNowMs();
  const openDungeons = state.openDungeons || [];
  if (filters.dungeons) {
    for (const item of openDungeons) {
      const d = item.dungeon;
      const st = item.status;
      const inst = st.instance;
      const pos = getDungeon100WorldPos(d);
      if (!inBounds(pos.x, pos.y, 1200)) continue;
      const sp = toPt(pos.x, pos.y);
      const sty = DUNGEON_TIER_MAP_STYLE[d.tier] || DUNGEON_TIER_MAP_STYLE[1];
      const isSelected = state.selectedTarget?.kind === 'dungeon' && state.selectedTarget?.dungeon?.id === d.id;
      const isHovered = state.hoveredTargetId === `dg_${d.id}`;

      const pulse = (nowSec * 1.35 + (d.seq || 0) * 0.37) % 1;
      const baseR = d.tier >= 5 ? 8.5 : (d.tier === 4 ? 7.5 : 6.5);

      ctx.save();
      // Expanding ripple wave ring
      ctx.strokeStyle = sty.fill;
      ctx.globalAlpha = (1 - pulse) * 0.78;
      ctx.lineWidth = d.tier >= 5 ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, baseR + pulse * (d.tier >= 5 ? 16 : 12), 0, Math.PI * 2);
      ctx.stroke();

      // Glowing halo
      ctx.globalAlpha = 1;
      ctx.fillStyle = sty.glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, baseR + (isSelected || isHovered ? 5.5 : 3), 0, Math.PI * 2);
      ctx.fill();

      // Core vortex portal disc
      ctx.fillStyle = sty.fill;
      ctx.strokeStyle = isSelected ? '#ffffff' : sty.stroke;
      ctx.lineWidth = d.tier >= 5 || isSelected ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, baseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating inner spiral arc
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      const rot = nowSec * 2.4 + (d.seq || 0);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, baseR * 0.52, rot, rot + Math.PI * 1.25);
      ctx.stroke();
      ctx.restore();

      hitTargets.push({
        kind: 'dungeon',
        id: `dg_${d.id}`,
        dungeon: d,
        status: st,
        pos,
        wx: pos.x,
        wy: pos.y,
        sx: sp.x,
        sy: sp.y,
        r: baseR + 9,
      });

      // Show crisp badge under portal at medium/close zoom, Tier 5 highlight, or hover/select!
      if (cam.zoom >= 1.55 || isHovered || isSelected || d.tier === 5) {
        const remMs = Math.max(0, (inst?.gate_closes_at_ms || (nowMs + 60000)) - nowMs);
        const mmss = formatCountdownMMSS(remMs);
        const curP = inst?.player_count || 0;
        const maxP = inst?.max_players || d.maxPlayers;
        const badgeText = isHovered || isSelected
          ? `${d.name} · Bậc ${d.tier} · ${mmss} · ${curP}/${maxP}`
          : `Bậc ${d.tier} · ${mmss} · ${curP}/${maxP}`;
        labelQueue.push({
          id: `dglbl_${d.id}`,
          text: badgeText,
          x: sp.x,
          y: sp.y + baseR + 13,
          w: measurePillWidth(ctx, badgeText, '700 10px system-ui, sans-serif', 240),
          h: 18,
          priority: isSelected || isHovered ? 102 : (d.tier === 5 ? 74 : 68),
          bg: sty.badgeBg,
          fg: sty.badgeFg,
          border: sty.stroke,
          font: '700 10px system-ui, sans-serif',
        });
      }
    }
  }

  // E. Quest Objective Diamond
  if (filters.quest) {
    const o = getQuestObjective(G);
    if (o && !G.dungeon && !G.inCelestialRealm) {
      const op = toPt(o.x, o.y);
      ctx.save();
      ctx.translate(op.x, op.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = '#1b1407';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.strokeRect(-5.5, -5.5, 11, 11);
      ctx.restore();
    }
  }

  // F. Active GTA Waypoint (Dashed golden route line + pulsing golden pin!)
  if (G.mapWaypoint && !G.inCelestialRealm && !G.dungeon) {
    const wp = G.mapWaypoint;
    const wpPt = toPt(wp.x, wp.y);
    const pPt = toPt(G.P.x, G.P.y);
    ctx.save();
    // Dashed route line from Player -> Waypoint
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.82)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(pPt.x, pPt.y);
    ctx.lineTo(wpPt.x, wpPt.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing outer ring
    const pWave = (nowSec * 1.8) % 1;
    ctx.strokeStyle = '#facc15';
    ctx.globalAlpha = (1 - pWave) * 0.9;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wpPt.x, wpPt.y, 7 + pWave * 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Golden teardrop pin
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#3b1e06';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wpPt.x, wpPt.y - 11, 7.5, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(wpPt.x, wpPt.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7c1d12';
    ctx.beginPath();
    ctx.arc(wpPt.x, wpPt.y - 11, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const distM = Math.round(Math.hypot(wp.x - G.P.x, wp.y - G.P.y) / 10);
    const wpText = `📍 ${wp.label} (${distM}m)`;
    labelQueue.push({
      id: 'active_waypoint',
      text: wpText,
      x: wpPt.x,
      y: wpPt.y - 28,
      w: measurePillWidth(ctx, wpText, '700 11px system-ui, sans-serif', 220),
      h: 20,
      priority: 105,
      forceShow: true,
      bg: '#7A4E12',
      fg: '#FFFFFF',
      border: '#FEF08A',
      font: '700 11px system-ui, sans-serif',
    });
  }

  // F2. Stage 1B Crimson Wanted Skull Markers (☠️ Red Skull Pins on World Map!)
  const wantedList = getCachedBountyBoard();
  if (Array.isArray(wantedList) && wantedList.length > 0) {
    for (const w of wantedList) {
      const wx = Number(w.posX) || 0;
      const wy = Number(w.posY) || 0;
      const wp = toPt(wx, wy);
      ctx.save();
      const pulse = 1 + Math.sin(nowSec * 5.2) * 0.18;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 13 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('☠', wp.x, wp.y + 0.5);
      ctx.restore();

      const wLabel = `☠️ ${w.targetName || 'Ma Đầu'} · ${formatSpiritStones(Number(w.bountyHa) || 200)}`;
      labelQueue.push({
        id: `wanted_${w.targetAccountId}`,
        text: wLabel,
        x: wp.x,
        y: wp.y - 18,
        w: measurePillWidth(ctx, wLabel, '700 10.5px system-ui, sans-serif', 210),
        h: 19,
        priority: 102,
        forceShow: true,
        bg: 'rgba(127, 29, 29, 0.94)',
        fg: '#fef2f2',
        border: '#f87171',
        font: '700 10.5px system-ui, sans-serif',
      });
      hitTargets.push({
        kind: 'wanted',
        id: `wanted_${w.targetAccountId}`,
        wanted: w,
        wx,
        wy,
        sx: wp.x,
        sy: wp.y,
        r: 18,
      });
    }
  }

  // G. Player Beacon (Crisp white + crimson directional chevron)
  if (!G.inCelestialRealm && !G.dungeon) {
    const pp = toPt(G.P.x, G.P.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 11 + Math.sin(nowSec * 4) * 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.translate(pp.x, pp.y);
    ctx.rotate(Number.isFinite(G.P.face) ? G.P.face : 0);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // H. Resolve ALL Labels with Anti-Collision & Render Vector-Crisp Text!
  const resolvedLabels = resolveLabelCollisions(labelQueue, W, H, 4);
  for (const lbl of resolvedLabels) {
    if (lbl.hidden) continue;
    drawLabelPill(ctx, lbl.text, lbl.x, lbl.y, lbl.bg, lbl.fg, lbl.font, lbl.border || null, lbl.w + 8);
  }

  // I. Top-Left Compact LOD & Coordinates Telemetry Pill on Canvas
  const lodName = lod.tier === 3 ? 'Tầng 3 · Đường Phố & Công Trình' : (lod.tier === 2 ? 'Tầng 2 · Địa Lý & Hệ Sinh Thái' : 'Tầng 1 · Toàn Cảnh Đại Lục');
  drawLabelPill(
    ctx,
    `${lodName} · ${cam.zoom.toFixed(1)}×`,
    118,
    18,
    'rgba(255, 253, 244, 0.94)',
    '#3B1E06',
    '700 11px system-ui, sans-serif',
    '#A88032',
    228,
  );

  state.hitTargets = hitTargets;
  state.visibleLabels = resolvedLabels.filter((l) => !l.hidden);
}

function drawCelestialMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width;
  const H = wcv.height;
  const pad = 24;
  const sx = (W - pad * 2) / CELESTIAL_W;
  const sy = (H - pad * 2) / CELESTIAL_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  const grad = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.65);
  grad.addColorStop(0, '#1e2c54');
  grad.addColorStop(1, '#090f24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  for (const b of CELESTIAL_BRIDGES) {
    ctx.fillStyle = 'rgba(255, 217, 125, 0.72)';
    ctx.fillRect(tx(b.x), ty(b.y), Math.max(6, b.w * sx), Math.max(6, b.h * sy));
  }
  for (const isl of CELESTIAL_ISLANDS) {
    const ix = tx(isl.x), iy = ty(isl.y), iw = isl.w * sx, ih = isl.h * sy;
    ctx.fillStyle = 'rgba(220, 238, 255, 0.16)';
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 18);
    ctx.fill();
    ctx.stroke();
    drawLabelPill(ctx, isl.name || 'Tiên Đảo', ix + iw / 2, iy + 20, 'rgba(12, 22, 46, 0.85)', '#ffe8a3', '700 12px system-ui, sans-serif', null, iw - 12);
  }
  if (CELESTIAL_PALACE) {
    const px = tx(CELESTIAL_PALACE.x), py = ty(CELESTIAL_PALACE.y);
    ctx.fillStyle = '#ffd740';
    ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, '🏛️ Hỗn Nguyên Thần Điện', px, py - 20, 'rgba(30, 18, 5, 0.88)', '#ffd740');
  }
  if (CELESTIAL_VEIN) {
    const vx = tx(CELESTIAL_VEIN.x), vy = ty(CELESTIAL_VEIN.y);
    ctx.fillStyle = '#69f0ae';
    ctx.beginPath(); ctx.arc(vx, vy, 8, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, '✦ Tiên Mạch Thượng Cổ', vx, vy + 20, 'rgba(8, 36, 26, 0.88)', '#69f0ae');
  }
  if (CELESTIAL_RETURN_PORTAL) {
    const rx = tx(CELESTIAL_RETURN_PORTAL.x), ry = ty(CELESTIAL_RETURN_PORTAL.y);
    ctx.fillStyle = '#4dd0e1';
    ctx.beginPath(); ctx.arc(rx, ry, 8, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, '🌀 Hạ Giới Truyền Tống', rx, ry + 20, 'rgba(10, 32, 48, 0.88)', '#80f0ff');
  }
  for (const d of CELESTIAL_DEITIES) {
    ctx.fillStyle = '#f48fb1';
    ctx.beginPath(); ctx.arc(tx(d.x), ty(d.y), 5, 0, Math.PI * 2); ctx.fill();
  }
  if (G.inCelestialRealm) {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#090d1a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx(G.P.x), ty(G.P.y), 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawSectFullMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width, H = wcv.height, pad = 20;
  const sx = (W - pad * 2) / SECT_W;
  const sy = (H - pad * 2) / SECT_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  ctx.fillStyle = '#142a24';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2d5744';
  ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);
  ctx.strokeStyle = 'rgba(210, 245, 250, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  ctx.fillStyle = '#b9aa8c';
  ctx.fillRect(tx(1320), ty(500), 160 * sx, 1270 * sy);
  ctx.fillRect(tx(1080), ty(250), 640 * sx, 355 * sy);
  ctx.fillRect(tx(1110), ty(955), 580 * sx, 350 * sy);
  ctx.fillRect(tx(470), ty(935), 680 * sx, 92 * sy);
  ctx.fillRect(tx(1660), ty(935), 650 * sx, 92 * sy);

  ctx.strokeStyle = '#24879d';
  ctx.lineWidth = Math.max(8, 76 * sx);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  SECT_STREAM_POINTS.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(tx(x), ty(y)) : ctx.lineTo(tx(x), ty(y))));
  ctx.stroke();

  ctx.fillStyle = '#1f7a91';
  ctx.beginPath();
  ctx.ellipse(tx(SECT_POND.x), ty(SECT_POND.y), SECT_POND.rx * sx, SECT_POND.ry * sy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffe082';
  for (const br of SECT_BRIDGES) ctx.fillRect(tx(br.x - br.w / 2), ty(br.y - br.h / 2), br.w * sx, br.h * sy);

  const zones = [
    { loc: SECT_LOCS.mainHall, label: '🏯 Tông Chủ Đại Điện', col: '#ffd54f' },
    { loc: SECT_LOCS.library, label: '📜 Tàng Kinh Các', col: '#80deea' },
    { loc: SECT_LOCS.training, label: '⚔️ Luyện Võ Trường', col: '#ffe082' },
    { loc: SECT_LOCS.garden, label: '🌿 Dược Viên & Đan Phòng', col: '#a5d6a7' },
    { loc: SECT_LOCS.gate, label: '🚪 Sơn Môn Đại Môn', col: '#ffd54f' },
    { loc: SECT_LOCS.teleport, label: '🌀 Trận Truyền Tống', col: '#4dd0e1' },
  ];
  for (const z of zones) {
    ctx.fillStyle = z.col;
    ctx.beginPath(); ctx.arc(tx(z.loc.x), ty(z.loc.y), 7, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, z.label, tx(z.loc.x), ty(z.loc.y) - 18, 'rgba(10,16,20,0.86)', z.col, '700 12px system-ui, sans-serif', null, 190);
  }
  if (G.inSect && G.P) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx(G.P.x), ty(G.P.y), 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawHomesteadFullMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width, H = wcv.height, pad = 20;
  const sx = (W - pad * 2) / HOMESTEAD_W;
  const sy = (H - pad * 2) / HOMESTEAD_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  ctx.fillStyle = '#1f3b22';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#477a42';
  ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);
  ctx.strokeStyle = '#c5a06b';
  ctx.lineWidth = 4;
  ctx.strokeRect(tx(115), ty(115), (HOMESTEAD_W - 230) * sx, (HOMESTEAD_H - 230) * sy);

  ctx.fillStyle = '#c5b493';
  ctx.fillRect(tx(1044), ty(445), 112 * sx, 995 * sy);
  ctx.fillRect(tx(900), ty(560), 400 * sx, 250 * sy);
  ctx.fillRect(tx(320), ty(650), 1280 * sx, 74 * sy);

  ctx.fillStyle = '#6d4c41';
  ctx.fillRect(tx(236), ty(868), 676 * sx, 366 * sy);
  drawLabelPill(ctx, '🌾 Ruộng Linh Thảo (24 Ô)', tx(574), ty(1050), 'rgba(30,20,12,0.85)', '#ffe082', '700 12px system-ui, sans-serif', null, 190);

  ctx.fillStyle = '#2594a6';
  ctx.beginPath();
  ctx.ellipse(tx(HS_LOCS.pond.x), ty(HS_LOCS.pond.y), HS_LOCS.pond.rx * sx, HS_LOCS.pond.ry * sy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a1887f';
  ctx.fillRect(tx(HS_LOCS.pier.x - 65), ty(HS_LOCS.pier.y - 32), 130 * sx, 64 * sy);

  const tier = G.P?.homestead?.houseTier || 1;
  const spots = [
    { loc: HS_LOCS.house, label: `🏡 Nhà Cấp ${tier}`, col: '#ffd54f' },
    { loc: HS_LOCS.gate, label: '🚪 Cổng Gia Viên', col: '#a5d6a7' },
    { loc: HS_LOCS.pier, label: '🎣 Cầu Câu Cá & Ao Koi', col: '#80deea' },
  ];
  if (tier >= 2) {
    spots.push({ loc: HS_LOCS.stove, label: '🍲 Bếp Gia Đình', col: '#ffcc80' });
    spots.push({ loc: HS_LOCS.coop, label: '🐓 Chuồng Gà Linh', col: '#ffe082' });
  }
  if (tier >= 3) {
    spots.push({ loc: HS_LOCS.forge, label: '🔨 Lò Rèn', col: '#ffab91' });
    spots.push({ loc: HS_LOCS.alchemy, label: '⚗️ Lò Luyện Đan', col: '#80deea' });
  }
  if (tier >= 4) spots.push({ loc: HS_LOCS.vein, label: '💎 Tiểu Linh Mạch', col: '#69f0ae' });

  for (const z of spots) {
    ctx.fillStyle = z.col;
    ctx.beginPath(); ctx.arc(tx(z.loc.x), ty(z.loc.y), 6.5, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, z.label, tx(z.loc.x), ty(z.loc.y) - 18, 'rgba(10,16,20,0.86)', z.col, '700 12px system-ui, sans-serif', null, 180);
  }
  if (G.inHomestead && G.P) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx(G.P.x), ty(G.P.y), 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

export function openWorldMapModal(G, initialRealmTab = null) {
  if (!G || !G.P || G.D) return;
  let realmTab = initialRealmTab || (G.inSect ? 'sect' : G.inHomestead ? 'homestead' : G.inCelestialRealm ? 'celestial' : 'continent');
  let sideTab = 'cities'; // 'cities' | 'dungeons'
  let statusMsg = 'Lăn chuột / 2 ngón phóng to (0.85×–8×) · Kéo để di chuyển · Chuột phải ghim đường · Bấm biểu tượng xem chi tiết.';
  let pinMode = false;

  const cam = createWorldMapCamera(1000, 520, WW, WH);
  const mapState = {
    filters: {
      dungeons: true,
      cities: true,
      sects: true,
      veins: true,
      campsAndProps: true,
      quest: true,
    },
    openDungeons: [],
    hitTargets: [],
    visibleLabels: [],
    selectedTarget: null,
    hoveredTargetId: null,
  };

  let rafId = 0;
  let liveTimer = 0;

  const stopLoops = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (liveTimer) { clearInterval(liveTimer); liveTimer = 0; }
    if (G._worldMapDebug) G._worldMapDebug = null;
  };

  const refreshOpenDungeonsData = () => {
    const nowMs = getSyncedWorldNowMs();
    mapState.openDungeons = getCurrentlyOpenDungeons(nowMs)
      .sort((a, b) => (b.dungeon.tier - a.dungeon.tier) || (a.dungeon.seq - b.dungeon.seq));
  };

  const buildOpenDungeonsListHtml = () => {
    const nowMs = getSyncedWorldNowMs();
    if (!mapState.openDungeons.length) {
      return '<div class="ui-inspector-empty">Hiện chưa có cổng Bí Cảnh nào mở — đợt mới sẽ mở tự động theo giờ máy chủ!</div>';
    }
    return mapState.openDungeons.map(({ dungeon: d, status: st }) => {
      const inst = st.instance;
      const pos = getDungeon100WorldPos(d);
      const remMs = Math.max(0, (inst?.gate_closes_at_ms || (nowMs + 60000)) - nowMs);
      const mmss = formatCountdownMMSS(remMs);
      const curP = inst?.player_count || 0;
      const maxP = inst?.max_players || d.maxPlayers;
      const sty = DUNGEON_TIER_MAP_STYLE[d.tier] || DUNGEON_TIER_MAP_STYLE[1];
      const active = mapState.selectedTarget?.kind === 'dungeon' && mapState.selectedTarget?.dungeon?.id === d.id;
      return `<div class="ui-city-item ${active ? 'current' : ''}" data-fly-dg="${escapeHtml(d.id)}" style="cursor:pointer;border-left:3px solid ${sty.fill}">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:#3B1E06">
            <span style="display:inline-block;padding:1px 6px;border-radius:3px;background:${sty.badgeBg};color:${sty.badgeFg};font-size:10.5px;margin-right:4px">Bậc ${d.tier}</span>
            ${escapeHtml(d.name)}
          </div>
          <div class="ui-city-sub" style="color:#4D391F">
            ${escapeHtml(pos.regionName || 'Đại Lục')} · ${d.floors} tầng · ⏱ <b>${mmss}</b> · 👥 <b>${curP}/${maxP}</b>
          </div>
        </div>
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-enter-dg="${escapeHtml(d.id)}">Vào</button>
      </div>`;
    }).join('');
  };

  const render = () => {
    stopLoops();
    refreshOpenDungeonsData();
    const unlocked = G.unlockedCities || [0];
    const curRegion = REGIONS.find((r) => G.P.x >= r.x && G.P.x <= r.x + r.w && G.P.y >= r.y && G.P.y <= r.y + r.h);

    const cityListHtml = REGIONS.map((r) => {
      const isUnl = unlocked.includes(r.id);
      const isHere = !G.inCelestialRealm && !G.dungeon && curRegion && curRegion.id === r.id;
      return `<div class="ui-city-item ${isHere ? 'current' : ''}" data-fly-city="${r.id}" style="cursor:pointer">
        <div class="ui-city-info">
          <div class="ui-city-name">${isUnl ? '✦' : '🔒'} ${escapeHtml(r.city)} ${isHere ? '<span style="color:#7C1D12;font-size:11px">(Đang ở đây)</span>' : ''}</div>
          <div class="ui-city-sub">${escapeHtml(r.name)} · Khu #${r.id + 1}</div>
        </div>
        ${isUnl
          ? `<button type="button" class="ui-btn ui-btn-sm ui-btn-gold" data-tp-id="${r.id}">Dịch chuyển</button>`
          : `<button type="button" class="ui-btn ui-btn-sm ui-btn-sec" data-tp-unlock="${r.id}" title="Mở khóa nhanh bằng Truyền Tống Trận (30 LT)">Mở (30 LT)</button>`}
      </div>`;
    }).join('');

    const veinsHtml = (G.wildVeins || []).length > 0
      ? G.wildVeins.map((v, idx) => `
          <div class="ui-city-item" data-fly-xy="${Math.round(v.x)},${Math.round(v.y)}" style="cursor:pointer">
            <div class="ui-city-info">
              <div class="ui-city-name" style="color:${v.owner === 'player' ? '#146630' : '#9A4400'}">🔥 Địa Mạch #${idx + 1} (${v.owner === 'player' ? 'Đang chiếm' : 'Hoang dã'})</div>
              <div class="ui-city-sub">Tọa độ (${Math.round(v.x / 10)}, ${Math.round(v.y / 10)}) · Tu vi +220%</div>
            </div>
          </div>`).join('')
      : '<div style="font-size:12px;color:#4D391F;padding:6px">Hiện chưa có Địa Mạch Hoang Dã nào hoạt động.</div>';

    const celestialSideHtml = `
      <div class="ui-panel-title">☁️ Thánh Thiên Giới</div>
      <div style="font-size:12.5px;color:#1D1409;line-height:1.5;margin-bottom:8px">
        Cảnh giới tối thượng phía trên Cửu Châu Đại Lục. Nơi tọa lạc <b>Hỗn Nguyên Thần Điện</b>, <b>Tiên Mạch Thượng Cổ</b> và các Cổ Thần.
      </div>
      <div class="ui-city-item">
        <div class="ui-city-info">
          <div class="ui-city-name">Trạng thái phi thăng</div>
          <div class="ui-city-sub">${G.P.ascended ? '✦ Đã mở thông đạo Thánh Thiên Giới' : '🔒 Cần đạt Hóa Thần & vượt Thiên Kiếp Phi Thăng'}</div>
        </div>
      </div>
      ${G.inCelestialRealm
        ? `<button type="button" class="ui-btn ui-btn-gold" data-celest-act="exit" style="margin-top:8px">🌀 Hạ Giới về Đại Lục</button>`
        : (G.P.ascended
          ? `<button type="button" class="ui-btn ui-btn-jade" data-celest-act="enter" style="margin-top:8px">☁️ Tiến vào Thánh Thiên Giới</button>`
          : `<div style="font-size:12px;color:#7C1D12;margin-top:6px">Hãy tiếp tục tu luyện để kích hoạt Thiên Môn Phi Thăng.</div>`)}
    `;

    const isMob = isMobilePopupViewport();
    const legendButtons = [
      ['dungeons', '#DC2626', isMob ? '🌀 Bí Cảnh' : '🌀 Bí Cảnh Đang Mở'],
      ['cities', '#0E7490', isMob ? '🏯 Thành' : '🏯 Thành Trì'],
      ['sects', '#B45309', isMob ? '⛩️ Môn' : '⛩️ Sơn Môn'],
      ['veins', '#EA580C', isMob ? '🔥 Mạch' : '🔥 Địa Mạch'],
      ['campsAndProps', '#7C2D12', isMob ? '⚔️ Quái' : '⚔️ Bãi Quái & Công Trình'],
      ['quest', '#CA8A04', isMob ? '✦ NV' : '✦ Nhiệm Vụ'],
    ].map(([k, dotCol, lbl]) => `
      <button type="button" class="ui-wmap-legend-btn ${mapState.filters[k] ? 'active' : ''}" data-map-filter="${k}">
        <i class="ui-dot" style="background:${dotCol};border:1px solid rgba(255,255,255,0.65)"></i> ${lbl}
      </button>
    `).join('');

    const bodyHtml = `
      <div class="ui-cols-2">
        <section class="ui-panel mob-no-scroll" style="min-height:0">
          <div class="ui-panel-title">
            <span>${realmTab === 'continent' ? (isMob ? '🗺️ Đại Lục' : '🗺️ Cửu Châu Đại Lục (10 Khu Vực · Zoom 8×)') : realmTab === 'sect' ? `⛩️ Sơn Môn` : realmTab === 'homestead' ? '🏡 Gia Viên' : '☁️ Thiên Giới'}</span>
            <div class="ui-subtabs">
              <button type="button" class="ui-subtab ${realmTab === 'continent' ? 'active' : ''}" data-rtab="continent">🗺️ Đại Lục</button>
              ${G.P?.sect?.founded ? `<button type="button" class="ui-subtab ${realmTab === 'sect' ? 'active' : ''}" data-rtab="sect">⛩️ Sơn Môn</button>` : ''}
              ${(G.P?.homestead?.landTier || 0) >= 1 ? `<button type="button" class="ui-subtab ${realmTab === 'homestead' ? 'active' : ''}" data-rtab="homestead">🏡 Gia Viên</button>` : ''}
              <button type="button" class="ui-subtab ${realmTab === 'celestial' ? 'active' : ''}" data-rtab="celestial">☁️ Thiên Giới</button>
            </div>
          </div>

          <div class="ui-wmap-stage">
            <div class="ui-wmap-canvas-box" id="wmapCanvasBox">
              <canvas id="wmapCanvas" class="ui-wmap-canvas" width="1000" height="520"></canvas>
              ${isMob ? `<button type="button" class="mob-wmap-drawer-fab" id="wmapMobDrawerBtn">📍 Danh Sách (${REGIONS.length})</button>` : ''}
              ${realmTab === 'continent' ? `
                <div class="ui-wmap-controls" id="wmapControls">
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapZoomOut" title="Thu nhỏ">−</button>
                  <span class="ui-wmap-zoom-val" id="wmapZoomVal">${cam.zoom.toFixed(1)}×</span>
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapZoomIn" title="Phóng to">+</button>
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapCenterMe" title="Bay về vị trí nhân vật">${isMob ? '🎯 Tôi' : '🎯 Về vị trí tôi'}</button>
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapOverview" title="Thu về toàn cảnh 10 lục địa">${isMob ? '🗺️ 10 Vùng' : '🗺️ Toàn cảnh'}</button>
                  <button type="button" class="ui-wmap-ctrl-btn ${pinMode ? 'active' : ''}" id="wmapPinToggle" title="Chạm lên bản đồ để ghim lộ trình">📍 Ghim</button>
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapBountyBtn" title="Mở Bảng Lệnh Truy Nã Ma Đầu Đỏ Thẫm" style="background:rgba(153,27,27,0.92);color:#fef2f2;border-color:#f87171">☠️ Truy Nã</button>
                  <button type="button" class="ui-wmap-ctrl-btn" id="wmapClearPin" style="${G.mapWaypoint ? '' : 'display:none'}" title="Xóa ghim hiện tại">✕</button>
                </div>
                <div class="ui-wmap-popover" id="wmapPopover" hidden></div>
              ` : ''}
            </div>

            ${realmTab === 'continent' ? `
              <div class="ui-wmap-legend" id="wmapLegendBar">${legendButtons}</div>
            ` : ''}
            <div id="wmapStatusMsg" style="font-size:12px;color:#4D391F;min-height:18px;font-weight:600">${escapeHtml(statusMsg)}</div>
          </div>
        </section>

        <aside class="ui-panel" style="min-height:0">
          ${isMob ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="font-size:12px;color:#3B1E06">📍 Danh Sách Điểm Đến</b><button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="wmapMobDrawerClose">✕</button></div>` : ''}
          ${realmTab === 'continent' ? `
            <div class="ui-wmap-side-tabs">
              <button type="button" class="ui-wmap-side-tab ${sideTab === 'cities' ? 'active' : ''}" data-sidetab="cities">🏯 Thành Trì (${unlocked.length}/${REGIONS.length})</button>
              <button type="button" class="ui-wmap-side-tab ${sideTab === 'dungeons' ? 'active' : ''}" data-sidetab="dungeons" id="wmapSideDgTab">🌀 Bí Cảnh Mở (${mapState.openDungeons.length})</button>
            </div>
            <div class="ui-scroll" id="wmapSideList">
              ${sideTab === 'cities' ? `
                ${cityListHtml}
                <div class="ui-panel-title" style="margin-top:10px">🔥 Địa Mạch Hoang Dã</div>
                ${veinsHtml}
              ` : buildOpenDungeonsListHtml()}
            </div>
          ` : realmTab === 'sect' ? `
            <div class="ui-panel-title">⛩️ Sơn Môn ${escapeHtml(G.P?.sect?.name || '')}</div>
            <div style="font-size:12.5px;color:#1D1409;line-height:1.5;margin-bottom:8px">
              Bản đồ Sơn Môn rộng 2800×2000 với 6 khu chức năng: <b>Tông Chủ Đại Điện</b>, <b>Tàng Kinh Các</b>, <b>Luyện Võ Trường</b>, <b>Dược Viên & Đan Phòng</b>, <b>Sơn Môn Đại Môn</b> và <b>Trận Truyền Tống</b>.
            </div>
            ${G.inSect
              ? `<button type="button" class="ui-btn ui-btn-gold" data-priv-act="exitSect">🌀 Hạ Sơn về Đại Lục</button>`
              : `<button type="button" class="ui-btn ui-btn-jade" data-priv-act="enterSect">⛩️ Hồi Sơn về Sơn Môn</button>`}
          ` : realmTab === 'homestead' ? `
            <div class="ui-panel-title">🏡 Gia Viên Tiên Gia</div>
            <div style="font-size:12.5px;color:#1D1409;line-height:1.5;margin-bottom:8px">
              Khu điền viên an toàn tuyệt đối (2200×1600): Nhà chính, 24 ô ruộng linh thảo, Ao Cá Koi & Cầu Câu Cá, Chuồng Gà Linh, Bếp Gia Đình, Lò Rèn/Đan riêng và Tiểu Linh Mạch.
            </div>
            ${G.inHomestead
              ? `<button type="button" class="ui-btn ui-btn-gold" data-priv-act="exitHs">🚪 Rời Gia Viên về Đại Lục</button>`
              : `<button type="button" class="ui-btn ui-btn-jade" data-priv-act="enterHs">🏡 Về Gia Viên</button>`}
          ` : celestialSideHtml}
        </aside>
      </div>
    `;

    openPage(G, {
      id: 'worldMap',
      icon: '🗺️',
      title: 'Bản Đồ Đại Lục & Thánh Thiên Giới',
      mobileTitle: 'Bản Đồ',
      subtitle: '10 Thành Trì · Bí Cảnh Đang Mở (Live) · Sơn Môn 4 Tầng & Địa Mạch',
      theme: 'ink',
      tabs: getCharacterNavTabs(G.P),
      activeTab: 'worldMap',
      onTab: (tabId) => {
        if (tabId === 'worldMap') return;
        stopLoops();
        handleCharacterNavTab(G, tabId);
      },
      onClose: () => {
        stopLoops();
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint"><b>Lăn chuột / 2 ngón</b> Phóng to · <b>Kéo</b> Di chuyển · <b>Chuột phải</b> Ghim lộ trình · <b>Tab / ESC</b> Đóng</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng Bản Đồ (ESC)</button>`,
      reopen: () => openWorldMapModal(G, realmTab),
      onMount: (pageEl) => {
        const wcv = pageEl.querySelector('#wmapCanvas');
        const popEl = pageEl.querySelector('#wmapPopover');
        const zoomValEl = pageEl.querySelector('#wmapZoomVal');
        const msgEl = pageEl.querySelector('#wmapStatusMsg');
        const clearPinBtn = pageEl.querySelector('#wmapClearPin');
        const pinToggleBtn = pageEl.querySelector('#wmapPinToggle');
        const bountyBtn = pageEl.querySelector('#wmapBountyBtn');
        if (bountyBtn) {
          bountyBtn.onclick = () => {
            audio.playUI();
            stopLoops();
            openBountyBoardModal(G);
          };
        }
        fetchBountyBoardServer().catch(() => {});

        const setStatus = (t) => {
          statusMsg = t;
          if (msgEl) msgEl.textContent = t;
        };

        const syncClearPinVisibility = () => {
          if (clearPinBtn) clearPinBtn.style.display = G.mapWaypoint ? '' : 'none';
        };

        const enterDungeonById = async (dungeonId) => {
          const res = await requestEnterDungeon100Portal(G, dungeonId);
          if (!res || !res.ok) {
            showToast(res?.error || 'Không thể vào cổng Bí Cảnh lúc này.', 'warn');
            setStatus(`⚠️ ${res?.error || 'Cổng Bí Cảnh đã đóng hoặc đã đủ người.'}`);
            return;
          }
          stopLoops();
          closeAllPages(G);
          await enterDungeon100Run(G, res.dungeonDef, res.instance);
        };

        const renderPopover = () => {
          if (!popEl) return;
          const sel = mapState.selectedTarget;
          if (!sel || realmTab !== 'continent') {
            popEl.hidden = true;
            return;
          }
          const nowMs = getSyncedWorldNowMs();
          let html = '';
          if (sel.kind === 'dungeon') {
            const d = sel.dungeon;
            const liveItem = mapState.openDungeons.find((x) => x.dungeon.id === d.id);
            const inst = liveItem?.status?.instance || sel.status?.instance;
            const sty = DUNGEON_TIER_MAP_STYLE[d.tier] || DUNGEON_TIER_MAP_STYLE[1];
            const remMs = Math.max(0, (inst?.gate_closes_at_ms || (nowMs + 60000)) - nowMs);
            const curP = inst?.player_count || 0;
            const maxP = inst?.max_players || d.maxPlayers;
            const canEnter = remMs > 0 && curP < maxP && !G.dungeon;
            html = `
              <div class="ui-wmap-pop-head">
                <div>
                  <span style="display:inline-block;padding:1px 6px;border-radius:3px;background:${sty.badgeBg};color:${sty.badgeFg};font-size:10.5px;font-weight:700">${escapeHtml(sty.label)}</span>
                  <div class="ui-wmap-pop-title">${escapeHtml(d.name)}</div>
                </div>
                <button type="button" class="ui-wmap-pop-close" data-pop-close="1" aria-label="Đóng">✕</button>
              </div>
              <div class="ui-wmap-pop-meta">
                <div>🏰 Quy mô: <b>${d.floors} tầng</b> · Quái <b>Lv.${d.minLv}–${d.maxLv}</b></div>
                <div>👥 Sĩ số: <b>${curP} / ${maxP}</b> · ⏱ Đóng cổng sau: <b style="color:#7C1D12">${formatCountdownMMSS(remMs)}</b></div>
                <div>🎁 Rương Chính: <b>${escapeHtml(formatRatesSummary(d.mainChestRates))}</b></div>
              </div>
              <div class="ui-wmap-pop-actions">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-pop-enter-dg="${escapeHtml(d.id)}" ${canEnter ? '' : 'disabled'}>🌀 Vào Cổng Ngay</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-pop-pin="${sel.pos.x},${sel.pos.y}" data-pop-pin-lbl="${escapeHtml(d.name)}">📍 Ghim Vị Trí</button>
              </div>
            `;
          } else if (sel.kind === 'city') {
            const r = sel.region;
            const isUnl = (G.unlockedCities || [0]).includes(r.id);
            html = `
              <div class="ui-wmap-pop-head">
                <div>
                  <span style="font-size:10.5px;font-weight:700;color:#4D391F">${escapeHtml(r.name)} · Khu #${r.id + 1}</span>
                  <div class="ui-wmap-pop-title">${isUnl ? '✦ ' : '🔒 '}${escapeHtml(r.city)}</div>
                </div>
                <button type="button" class="ui-wmap-pop-close" data-pop-close="1" aria-label="Đóng">✕</button>
              </div>
              <div class="ui-wmap-pop-meta">
                <div>Trạng thái: <b>${isUnl ? 'Đã mở Truyền Tống Trận' : 'Chưa mở khóa (30 Linh Thạch)'}</b></div>
              </div>
              <div class="ui-wmap-pop-actions">
                ${isUnl
                  ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-pop-tp="${r.id}">⚡ Dịch Chuyển</button>`
                  : `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade" data-pop-unlock="${r.id}">🔓 Mở (30 LT)</button>`}
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-pop-pin="${Math.round(sel.wx)},${Math.round(sel.wy)}" data-pop-pin-lbl="${escapeHtml(r.city)}">📍 Ghim Vị Trí</button>
              </div>
            `;
          } else if (sel.kind === 'wanted') {
            const w = sel.wanted;
            const reg = REGIONS[w.regionId] || REGIONS[0];
            html = `
              <div class="ui-wmap-pop-head">
                <div>
                  <span style="font-size:10.5px;font-weight:700;color:#b91c1c">☠️ LỆNH TRUY NÃ ĐỎ THẪM</span>
                  <div class="ui-wmap-pop-title">${escapeHtml(w.targetName || 'Ma Đầu')} · Cấp ${Number(w.targetLevel || 15)}</div>
                </div>
                <button type="button" class="ui-wmap-pop-close" data-pop-close="1" aria-label="Đóng">✕</button>
              </div>
              <div class="ui-wmap-pop-meta">
                <div>Sát Khí: <b style="color:#b91c1c">${Number(w.pkKarma || 300)}</b> · Khu vực: <b>${escapeHtml(reg?.name || 'Đại Lục')}</b></div>
                <div>💰 Tiền Truy Nã: <b>${escapeHtml(formatSpiritStones(Number(w.bountyHa) || 200))}</b></div>
              </div>
              <div class="ui-wmap-pop-actions">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-pop-pin="${Math.round(sel.wx)},${Math.round(sel.wy)}" data-pop-pin-lbl="${escapeHtml('Truy Nã: ' + (w.targetName || 'Ma Đầu'))}">📍 Ghim Truy Sát</button>
              </div>
            `;
          } else if (sel.kind === 'sect') {
            const s = sel.sect;
            const underSiege = !!(s.capturer_user_id || s.gate_hp < s.gate_max_hp || s.siege_vulnerable);
            html = `
              <div class="ui-wmap-pop-head">
                <div>
                  <span style="font-size:10.5px;font-weight:700;color:${underSiege ? '#A31616' : '#146630'}">${underSiege ? '⚔️ Đang Giao Chiến Công Thành' : '⛩️ Sơn Môn 4 Tầng Lộ Thiên'}</span>
                  <div class="ui-wmap-pop-title">${escapeHtml(s.sect_name)}</div>
                </div>
                <button type="button" class="ui-wmap-pop-close" data-pop-close="1" aria-label="Đóng">✕</button>
              </div>
              <div class="ui-wmap-pop-meta">
                <div>👑 Chưởng Môn: <b>${escapeHtml(s.leader_name || 'Tông Chủ')}</b> · Cấp <b>${s.level || 1}</b></div>
                <div>🏯 4 Phân Khu: Cổng Sơn Môn · Đệ Tử Viện · Trưởng Lão Viện · Đại Điện</div>
              </div>
              <div class="ui-wmap-pop-actions">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-pop-zoom-sect="${Math.round(s.center_x)},${Math.round(s.center_y)}">🔍 Soi 4 Tầng</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-pop-pin="${Math.round(s.center_x)},${Math.round(s.center_y)}" data-pop-pin-lbl="${escapeHtml(s.sect_name)}">📍 Ghim Vị Trí</button>
              </div>
            `;
          }
          popEl.innerHTML = html;
          popEl.hidden = false;

          // Position cleanly near target inside canvas box without clipping!
          const box = pageEl.querySelector('#wmapCanvasBox');
          if (box && wcv) {
            const sp = worldToScreen(cam, sel.wx, sel.wy);
            const scaleX = wcv.clientWidth / Math.max(1, wcv.width);
            const scaleY = wcv.clientHeight / Math.max(1, wcv.height);
            const popW = Math.min(266, Math.max(180, box.clientWidth - 12));
            const popH = Math.min(180, popEl.offsetHeight || 156);
            const leftPx = Math.max(6, Math.min(box.clientWidth - popW - 6, sp.x * scaleX + 12));
            const topPx = Math.max(4, Math.min(Math.max(4, box.clientHeight - popH - 6), sp.y * scaleY - 30));
            popEl.style.left = `${Math.round(leftPx)}px`;
            popEl.style.top = `${Math.round(topPx)}px`;
          }

          popEl.querySelector('[data-pop-close]')?.addEventListener('click', () => {
            mapState.selectedTarget = null;
            popEl.hidden = true;
          });
          popEl.querySelector('[data-pop-enter-dg]')?.addEventListener('click', (ev) => {
            audio.playUI();
            enterDungeonById(ev.currentTarget.dataset.popEnterDg);
          });
          popEl.querySelector('[data-pop-tp]')?.addEventListener('click', (ev) => {
            audio.playUI();
            const rid = +ev.currentTarget.dataset.popTp;
            stopLoops();
            closeAllPages(G);
            teleportToRegion(G, rid);
          });
          popEl.querySelector('[data-pop-unlock]')?.addEventListener('click', (ev) => {
            const rid = +ev.currentTarget.dataset.popUnlock;
            const btn = pageEl.querySelector(`[data-tp-unlock="${rid}"]`);
            if (btn) btn.click();
          });
          popEl.querySelector('[data-pop-zoom-sect]')?.addEventListener('click', (ev) => {
            audio.playUI();
            const [sx, sy] = ev.currentTarget.dataset.popZoomSect.split(',').map(Number);
            flyWorldMapTo(cam, sx, sy, 6.2);
          });
          popEl.querySelector('[data-pop-pin]')?.addEventListener('click', (ev) => {
            audio.playUI();
            const [px, py] = ev.currentTarget.dataset.popPin.split(',').map(Number);
            const lbl = ev.currentTarget.dataset.popPinLbl || 'Điểm Ghim';
            setWorldMapWaypoint(G, { x: px, y: py, label: lbl, kind: sel.kind });
            syncClearPinVisibility();
            setStatus(`📍 Đã ghim lộ trình tới [${lbl}] — Mũi tên dẫn đường đã hiển thị trên Minimap & màn hình!`);
            showToast(`📍 Đã ghim lộ trình: ${lbl}`, 'info');
          });
        };

        const bindSideDungeonButtons = () => {
          pageEl.querySelectorAll('[data-fly-dg]').forEach((row) => {
            row.addEventListener('click', (ev) => {
              if (ev.target.closest('[data-enter-dg]')) return;
              audio.playUI();
              const dId = row.dataset.flyDg;
              const entry = mapState.openDungeons.find((x) => x.dungeon.id === dId);
              if (!entry) return;
              const pos = getDungeon100WorldPos(entry.dungeon);
              mapState.selectedTarget = {
                kind: 'dungeon',
                id: `dg_${entry.dungeon.id}`,
                dungeon: entry.dungeon,
                status: entry.status,
                pos,
                wx: pos.x,
                wy: pos.y,
              };
              flyWorldMapTo(cam, pos.x, pos.y, 4.6);
              renderPopover();
              setStatus(`🌀 Camera đã bay tới [${entry.dungeon.name}] (Bậc ${entry.dungeon.tier}) tại ${pos.regionName}.`);
            });
          });
          pageEl.querySelectorAll('[data-enter-dg]').forEach((btn) => {
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              audio.playUI();
              enterDungeonById(btn.dataset.enterDg);
            });
          });
        };

        if (wcv) {
          if (realmTab === 'continent') {
            // Expose clean read/test inspection handle while map modal is open
            G._worldMapDebug = {
              cam,
              filters: mapState.filters,
              getLodState: () => getWorldMapLodState(cam.zoom),
              getVisibleLabels: () => mapState.visibleLabels,
              getOpenDungeons: () => mapState.openDungeons,
              getSelectedTarget: () => mapState.selectedTarget,
              flyTo: (wx, wy, z = 4.5, immediate = false) => flyWorldMapTo(cam, wx, wy, z, immediate),
              zoomAt: (sx, sy, z, immediate = false) => zoomWorldMapAt(cam, sx, sy, z, immediate),
              setFilter: (k, v) => { mapState.filters[k] = !!v; },
            };

            const getCanvasCoords = (clientX, clientY) => {
              const rect = wcv.getBoundingClientRect();
              return {
                x: ((clientX - rect.left) / Math.max(1, rect.width)) * wcv.width,
                y: ((clientY - rect.top) / Math.max(1, rect.height)) * wcv.height,
              };
            };

            const findHitAt = (cx, cy) => {
              let best = null;
              let bestD = Infinity;
              for (const t of mapState.hitTargets) {
                const d = Math.hypot(cx - t.sx, cy - t.sy);
                if (d <= t.r && d < bestD) {
                  best = t;
                  bestD = d;
                }
              }
              return best;
            };

            // 1. PC Mouse Wheel -> Exact Zoom-to-Cursor!
            wcv.addEventListener('wheel', (ev) => {
              ev.preventDefault();
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              const factor = ev.deltaY < 0 ? 1.24 : (1 / 1.24);
              zoomWorldMapAt(cam, pt.x, pt.y, cam.targetZoom * factor, false);
            }, { passive: false });

            // 2. Double-Click -> Smooth Zoom-In at Cursor!
            wcv.addEventListener('dblclick', (ev) => {
              ev.preventDefault();
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              zoomWorldMapAt(cam, pt.x, pt.y, Math.min(WORLD_MAP_MAX_ZOOM, cam.targetZoom * 1.85), false);
            });

            // 3. Right-Click (PC) -> Drop GTA Waypoint at Exact World Coord!
            wcv.addEventListener('contextmenu', (ev) => {
              ev.preventDefault();
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              const w = screenToWorld(cam, pt.x, pt.y);
              const hit = findHitAt(pt.x, pt.y);
              const lbl = hit
                ? (hit.kind === 'dungeon' ? hit.dungeon.name : hit.kind === 'city' ? hit.region.city : hit.sect.sect_name)
                : `Tọa độ (${Math.round(w.x / 10)}, ${Math.round(w.y / 10)})`;
              const wx = hit ? hit.wx : w.x;
              const wy = hit ? hit.wy : w.y;
              audio.playUI();
              setWorldMapWaypoint(G, { x: wx, y: wy, label: lbl, kind: hit ? hit.kind : 'custom' });
              syncClearPinVisibility();
              setStatus(`📍 Đã ghim lộ trình tới [${lbl}]!`);
            });

            // 4. Unified Pointer Events: 1-Finger Drag Pan + Inertia + 2-Finger Pinch-to-Zoom (PC & Mobile APK)!
            const activePointers = new Map();
            let dragStartPt = null;
            let lastDragPt = null;
            let lastDragTs = 0;
            let dragMovedPx = 0;
            let velX = 0;
            let velY = 0;
            let pinchStartDist = 0;
            let pinchStartZoom = 1;

            wcv.addEventListener('pointerdown', (ev) => {
              if (ev.button === 2) return;
              wcv.setPointerCapture?.(ev.pointerId);
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              activePointers.set(ev.pointerId, pt);
              if (activePointers.size === 1) {
                cam.dragging = true;
                cam.vx = 0;
                cam.vy = 0;
                dragStartPt = pt;
                lastDragPt = pt;
                lastDragTs = performance.now();
                dragMovedPx = 0;
                velX = 0;
                velY = 0;
              } else if (activePointers.size === 2) {
                const [p1, p2] = [...activePointers.values()];
                pinchStartDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
                pinchStartZoom = cam.zoom;
                dragMovedPx = 999; // Suppress tap after pinch
              }
            });

            wcv.addEventListener('pointermove', (ev) => {
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              if (!activePointers.has(ev.pointerId)) {
                const hit = findHitAt(pt.x, pt.y);
                mapState.hoveredTargetId = hit ? hit.id : null;
                wcv.style.cursor = pinMode ? 'crosshair' : (hit ? 'pointer' : 'grab');
                return;
              }
              activePointers.set(ev.pointerId, pt);

              if (activePointers.size === 2) {
                const [p1, p2] = [...activePointers.values()];
                const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                const nextZ = pinchStartZoom * (dist / pinchStartDist);
                zoomWorldMapAt(cam, midX, midY, nextZ, true);
                return;
              }

              if (activePointers.size === 1 && lastDragPt) {
                const dx = pt.x - lastDragPt.x;
                const dy = pt.y - lastDragPt.y;
                const now = performance.now();
                const dt = Math.max(0.008, (now - lastDragTs) / 1000);
                dragMovedPx += Math.hypot(dx, dy);
                panWorldMapByScreenDelta(cam, dx, dy);
                velX = velX * 0.45 + (dx / dt) * 0.55;
                velY = velY * 0.45 + (dy / dt) * 0.55;
                lastDragPt = pt;
                lastDragTs = now;
                wcv.style.cursor = 'grabbing';
              }
            });

            const finishPointer = (ev) => {
              const wasSingle = activePointers.size === 1;
              const pt = getCanvasCoords(ev.clientX, ev.clientY);
              activePointers.delete(ev.pointerId);
              if (activePointers.size === 0) {
                cam.dragging = false;
                wcv.style.cursor = pinMode ? 'crosshair' : 'grab';
                if (wasSingle && dragMovedPx < 7 && dragStartPt) {
                  // Genuine Tap / Click!
                  if (pinMode) {
                    const w = screenToWorld(cam, pt.x, pt.y);
                    audio.playUI();
                    setWorldMapWaypoint(G, { x: w.x, y: w.y, label: `Điểm Ghim (${Math.round(w.x / 10)}, ${Math.round(w.y / 10)})`, kind: 'custom' });
                    pinMode = false;
                    pinToggleBtn?.classList.remove('active');
                    syncClearPinVisibility();
                    setStatus(`📍 Đã đặt Ghim Đường tại (${Math.round(w.x / 10)}, ${Math.round(w.y / 10)})!`);
                  } else {
                    const hit = findHitAt(pt.x, pt.y);
                    if (hit) {
                      audio.playUI();
                      mapState.selectedTarget = hit;
                      renderPopover();
                    } else {
                      mapState.selectedTarget = null;
                      if (popEl) popEl.hidden = true;
                    }
                  }
                } else if (wasSingle && dragMovedPx >= 7) {
                  applyWorldMapInertia(cam, velX, velY);
                }
                dragStartPt = null;
                lastDragPt = null;
              }
            };
            wcv.addEventListener('pointerup', finishPointer);
            wcv.addEventListener('pointercancel', finishPointer);

            // 5. Floating Map Controls (+ / - / Center Me / Overview / Pin Mode / Clear Pin)
            pageEl.querySelector('#wmapZoomIn')?.addEventListener('click', () => {
              audio.playUI();
              zoomWorldMapAt(cam, cam.viewW / 2, cam.viewH / 2, cam.targetZoom * 1.45, false);
            });
            pageEl.querySelector('#wmapZoomOut')?.addEventListener('click', () => {
              audio.playUI();
              zoomWorldMapAt(cam, cam.viewW / 2, cam.viewH / 2, cam.targetZoom / 1.45, false);
            });
            pageEl.querySelector('#wmapCenterMe')?.addEventListener('click', () => {
              audio.playUI();
              flyWorldMapTo(cam, G.P.x, G.P.y, Math.max(3.6, cam.targetZoom));
              setStatus('🎯 Đã đưa camera về vị trí nhân vật của bạn.');
            });
            pageEl.querySelector('#wmapOverview')?.addEventListener('click', () => {
              audio.playUI();
              resetWorldMapOverview(cam, false);
              mapState.selectedTarget = null;
              if (popEl) popEl.hidden = true;
              setStatus('🗺️ Toàn cảnh 10 Lục Địa & Đại Dương.');
            });
            pinToggleBtn?.addEventListener('click', () => {
              audio.playUI();
              pinMode = !pinMode;
              pinToggleBtn.classList.toggle('active', pinMode);
              setStatus(pinMode ? '📍 Chế độ Ghim Đường: Chạm vào bất kỳ điểm nào trên bản đồ để đặt ghim!' : 'Đã tắt chế độ đặt ghim.');
            });
            clearPinBtn?.addEventListener('click', () => {
              audio.playUI();
              clearWorldMapWaypoint(G);
              syncClearPinVisibility();
              setStatus('Đã xóa điểm ghim lộ trình.');
            });

            // 6. Interactive Legend Filter Toggles
            pageEl.querySelectorAll('[data-map-filter]').forEach((btn) => {
              btn.addEventListener('click', () => {
                audio.playUI();
                const k = btn.dataset.mapFilter;
                mapState.filters[k] = !mapState.filters[k];
                btn.classList.toggle('active', mapState.filters[k]);
              });
            });

            // 7. 60 FPS Smooth Render Loop + 1:1 Native Pixel Resize + 1s Live Dungeon Countdown Refresh
            const syncCanvasSize = () => {
              const box = pageEl.querySelector('#wmapCanvasBox');
              if (!box) return;
              const tw = Math.max(300, Math.round(box.clientWidth));
              const th = Math.max(150, Math.round(box.clientHeight));
              if (wcv.width !== tw || wcv.height !== th) {
                wcv.width = tw;
                wcv.height = th;
                cam.viewW = tw;
                cam.viewH = th;
              }
            };
            syncCanvasSize();

            let prevTs = performance.now();
            const frame = (ts) => {
              if (!wcv.isConnected) {
                stopLoops();
                return;
              }
              syncCanvasSize();
              const dt = Math.min(0.05, Math.max(0.004, (ts - prevTs) / 1000));
              prevTs = ts;
              stepWorldMapCamera(cam, dt);
              drawInteractiveContinentMap(wcv, G, cam, mapState, ts / 1000);
              if (zoomValEl) zoomValEl.textContent = `${cam.zoom.toFixed(1)}×`;
              rafId = requestAnimationFrame(frame);
            };
            // Render frame 0 synchronously so tests/users see crisp graphics immediately
            drawInteractiveContinentMap(wcv, G, cam, mapState, performance.now() / 1000);
            rafId = requestAnimationFrame(frame);

            liveTimer = setInterval(() => {
              if (!wcv.isConnected) { stopLoops(); return; }
              refreshOpenDungeonsData();
              const tabBtn = pageEl.querySelector('#wmapSideDgTab');
              if (tabBtn) tabBtn.textContent = `🌀 Bí Cảnh Mở (${mapState.openDungeons.length})`;
              if (sideTab === 'dungeons') {
                const listBox = pageEl.querySelector('#wmapSideList');
                if (listBox) {
                  const st = listBox.scrollTop;
                  listBox.innerHTML = buildOpenDungeonsListHtml();
                  listBox.scrollTop = st;
                  bindSideDungeonButtons();
                }
              }
              if (mapState.selectedTarget?.kind === 'dungeon') renderPopover();
            }, 1000);
          } else if (realmTab === 'sect') {
            drawSectFullMap(wcv, G);
          } else if (realmTab === 'homestead') {
            drawHomesteadFullMap(wcv, G);
          } else {
            drawCelestialMap(wcv, G);
          }
        }

        // Sub-tabs (Đại Lục / Sơn Môn / Gia Viên / Thiên Giới)
        pageEl.querySelectorAll('[data-rtab]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            realmTab = btn.dataset.rtab;
            render();
          };
        });

        // Right Sidebar Tabs (Thành Trì / Bí Cảnh Mở)
        pageEl.querySelectorAll('[data-sidetab]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            sideTab = btn.dataset.sidetab;
            render();
          };
        });

        // Mobile slide-out drawer toggle
        const drawerBtn = pageEl.querySelector('#wmapMobDrawerBtn');
        const drawerClose = pageEl.querySelector('#wmapMobDrawerClose');
        if (drawerBtn) {
          drawerBtn.onclick = () => {
            audio.playUI();
            pageEl.classList.toggle('wmap-drawer-open');
          };
        }
        if (drawerClose) {
          drawerClose.onclick = () => {
            audio.playUI();
            pageEl.classList.remove('wmap-drawer-open');
          };
        }

        // Fly-to City when clicking City Row (outside teleport button)
        pageEl.querySelectorAll('[data-fly-city]').forEach((row) => {
          row.addEventListener('click', (ev) => {
            if (ev.target.closest('[data-tp-id], [data-tp-unlock]')) return;
            audio.playUI();
            const rid = +row.dataset.flyCity;
            const r = REGIONS.find((x) => x.id === rid);
            if (!r) return;
            const wx = r.cityRect ? r.cityRect.x + r.cityRect.w / 2 : (r.labelX || r.x + r.w / 2);
            const wy = r.cityRect ? r.cityRect.y + r.cityRect.h / 2 : (r.labelY || r.y + r.h / 2);
            mapState.selectedTarget = { kind: 'city', id: `city_${r.id}`, region: r, wx, wy };
            pageEl.classList.remove('wmap-drawer-open');
            flyWorldMapTo(cam, wx, wy, 4.2);
            renderPopover();
          });
        });

        pageEl.querySelectorAll('[data-fly-xy]').forEach((row) => {
          row.addEventListener('click', () => {
            audio.playUI();
            const [vx, vy] = row.dataset.flyXy.split(',').map(Number);
            pageEl.classList.remove('wmap-drawer-open');
            flyWorldMapTo(cam, vx, vy, 4.4);
          });
        });

        bindSideDungeonButtons();

        pageEl.querySelectorAll('[data-tp-id]').forEach((btn) => {
          btn.onclick = (ev) => {
            ev.stopPropagation();
            audio.playUI();
            const rid = +btn.dataset.tpId;
            stopLoops();
            closeAllPages(G);
            teleportToRegion(G, rid);
          };
        });

        pageEl.querySelectorAll('[data-tp-unlock]').forEach((btn) => {
          btn.onclick = (ev) => {
            ev.stopPropagation();
            audio.playUI();
            const rid = +btn.dataset.tpUnlock;
            const r = REGIONS.find((x) => x.id === rid);
            if (!r) return;
            if ((G.P.gold || 0) < 30) {
              setStatus(`⚠️ Cần 30 Linh Thạch để kích hoạt Truyền Tống Trận tới ${r.city}!`);
              return;
            }
            G.P.gold -= 30;
            if (!G.unlockedCities) G.unlockedCities = [0];
            if (!G.unlockedCities.includes(rid)) G.unlockedCities.push(rid);
            G.autoSave?.();
            stopLoops();
            closeAllPages(G);
            teleportToRegion(G, rid);
          };
        });

        pageEl.querySelectorAll('[data-priv-act]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const act = btn.dataset.privAct;
            stopLoops();
            closeAllPages(G);
            if (act === 'enterSect') enterSectMap(G);
            else if (act === 'exitSect') exitSectMap(G);
            else if (act === 'enterHs') enterHomestead(G);
            else if (act === 'exitHs') exitHomestead(G);
          };
        });

        pageEl.querySelectorAll('[data-celest-act]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const act = btn.dataset.celestAct;
            stopLoops();
            closeAllPages(G);
            if (act === 'enter') G.enterCelestialRealm?.();
            else if (act === 'exit') G.exitCelestialRealm?.(true);
          };
        });
      },
    });
  };

  render();
}
