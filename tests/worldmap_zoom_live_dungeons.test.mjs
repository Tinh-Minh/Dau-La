import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WW, WH } from '../js/config/constants.js';
import { REGIONS } from '../js/config/worldData.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';
import { getCurrentlyOpenDungeons } from '../js/systems/dungeonPortalScheduler.js';
import {
  WORLD_MAP_MIN_ZOOM,
  WORLD_MAP_MAX_ZOOM,
  createWorldMapCamera,
  worldToScreen,
  screenToWorld,
  zoomWorldMapAt,
  panWorldMapByScreenDelta,
  flyWorldMapTo,
  resetWorldMapOverview,
  stepWorldMapCamera,
  getWorldMapLodState,
  resolveLabelCollisions,
  getDungeon100WorldPos,
  setWorldMapWaypoint,
  clearWorldMapWaypoint,
  checkWorldMapWaypointArrival,
} from '../js/render/worldMapCamera.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ============================================================================
// 1. ZOOM-TO-CURSOR ACCURACY (< 1px DRIFT ACROSS 0.85x .. 8.0x)
// ============================================================================
{
  const cam = createWorldMapCamera(1000, 520, WW, WH);
  assert.equal(WORLD_MAP_MIN_ZOOM, 0.85);
  assert.equal(WORLD_MAP_MAX_ZOOM, 8.0);

  // Pick an interior point well inside clamp bounds
  const cursorX = 620;
  const cursorY = 290;
  const beforeWorld = screenToWorld(cam, cursorX, cursorY);

  zoomWorldMapAt(cam, cursorX, cursorY, 4.5, true);
  assert.equal(cam.zoom, 4.5);
  const afterScreen = worldToScreen(cam, beforeWorld.x, beforeWorld.y);
  const driftPx = Math.hypot(afterScreen.x - cursorX, afterScreen.y - cursorY);
  assert.ok(driftPx < 1.0, `Zoom-to-cursor drift must be < 1px, got ${driftPx.toFixed(3)}px`);

  // Zoom all the way to 8.0x and clamp beyond limits
  zoomWorldMapAt(cam, cursorX, cursorY, 15.0, true);
  assert.equal(cam.zoom, 8.0, 'Zoom must clamp at 8.0x');
  zoomWorldMapAt(cam, cursorX, cursorY, 0.2, true);
  assert.equal(cam.zoom, 0.85, 'Zoom must clamp at 0.85x');
}

// ============================================================================
// 2. CLAMP BOUNDS + FLY-TO SMOOTH CONVERGENCE
// ============================================================================
{
  const cam = createWorldMapCamera(1000, 520, WW, WH);
  zoomWorldMapAt(cam, 500, 260, 4.0, true);
  // Attempt extreme drag far outside world bounds
  panWorldMapByScreenDelta(cam, 90000, 90000);
  assert.ok(cam.cx >= -WW * 0.05 && cam.cx <= WW * 1.05, `Camera cx escaped bounds: ${cam.cx}`);
  assert.ok(cam.cy >= -WH * 0.05 && cam.cy <= WH * 1.05, `Camera cy escaped bounds: ${cam.cy}`);

  // Smooth Fly-To target coordinate
  const targetX = REGIONS[4].safeCenterX;
  const targetY = REGIONS[4].safeCenterY;
  flyWorldMapTo(cam, targetX, targetY, 5.0, false);
  for (let i = 0; i < 120; i++) stepWorldMapCamera(cam, 1 / 60);
  const pt = worldToScreen(cam, targetX, targetY);
  assert.ok(Math.abs(cam.zoom - 5.0) < 0.02, `Fly-to zoom did not converge: ${cam.zoom}`);
  assert.ok(Math.hypot(pt.x - 500, pt.y - 260) < 2.0, `Fly-to target not centered: (${pt.x}, ${pt.y})`);

  resetWorldMapOverview(cam, true);
  assert.equal(cam.zoom, 1.0);
}

// ============================================================================
// 3. 3-TIER PROGRESSIVE LOD & ZERO LABEL COLLISION (SECT vs REGION)
// ============================================================================
{
  const l1 = getWorldMapLodState(1.0);
  assert.equal(l1.tier, 1);
  assert.equal(l1.lod2Alpha, 0);
  assert.equal(l1.lod3Alpha, 0);

  const l2 = getWorldMapLodState(2.4);
  assert.equal(l2.tier, 2);
  assert.equal(l2.lod2Alpha, 1);
  assert.equal(l2.lod3Alpha, 0);

  const l3 = getWorldMapLodState(5.2);
  assert.equal(l3.tier, 3);
  assert.equal(l3.lod2Alpha, 1);
  assert.equal(l3.lod3Alpha, 1);

  // Place Sect label right on top of Region label & City label -> resolver MUST separate with 0 overlap!
  const resolved = resolveLabelCollisions([
    { id: 'sect_1', text: '🏯 Thanh Vân Tiên Môn', x: 300, y: 200, w: 160, h: 20, priority: 92, forceShow: true },
    { id: 'reg_0', text: 'Thảo Nguyên', x: 300, y: 200, w: 120, h: 20, priority: 85, forceShow: true },
    { id: 'city_0', text: '✦ Thiên Thành', x: 300, y: 204, w: 120, h: 19, priority: 78 },
    { id: 'dg_1', text: 'Bậc 5 · 12:30 · 4/40', x: 305, y: 202, w: 140, h: 18, priority: 74 },
  ], 1000, 520, 4);

  const visible = resolved.filter((r) => !r.hidden);
  assert.equal(visible.length, 4, 'All 4 nearby labels must be cleanly placed without dropping');
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i], b = visible[j];
      const overlap = !(a.rx + a.w <= b.rx || b.rx + b.w <= a.rx || a.ry + a.h <= b.ry || b.ry + b.h <= a.ry);
      assert.equal(overlap, false, `Labels ${a.id} and ${b.id} MUST NOT overlap!`);
    }
  }
}

// ============================================================================
// 4. LIVE OPEN DUNGEONS POSITIONS, NO LEGACY "8 PHÓ BẢN ẨN" & WAYPOINT SYNC
// ============================================================================
{
  assert.equal(DUNGEONS_100.length, 100);
  const openNow = getCurrentlyOpenDungeons(Date.now());
  assert.ok(openNow.length > 0, 'Synced schedule must expose live open dungeons');
  for (const { dungeon } of openNow) {
    const pos = getDungeon100WorldPos(dungeon);
    assert.ok(Number.isFinite(pos.x) && pos.x > 0 && pos.x < WW, `Invalid dungeon X for ${dungeon.id}`);
    assert.ok(Number.isFinite(pos.y) && pos.y > 0 && pos.y < WH, `Invalid dungeon Y for ${dungeon.id}`);
  }

  const worldMapSrc = fs.readFileSync(path.join(ROOT, 'js/render/worldMap.js'), 'utf8');
  assert.equal(/8 Phó Bản Ẩn|8 Bí Cảnh Ẩn/i.test(worldMapSrc), false, 'worldMap.js MUST NOT contain obsolete "8 Phó Bản Ẩn" / "8 Bí Cảnh Ẩn"');
  assert.ok(worldMapSrc.includes('getOrBuildBaseTerrainCache'), 'worldMap.js must use Offscreen Terrain Cache');
  assert.ok(worldMapSrc.includes('Bí Cảnh Mở'), 'worldMap.js must have Bí Cảnh Mở live tab');

  const hudSrc = fs.readFileSync(path.join(ROOT, 'js/render/hud.js'), 'utf8');
  assert.ok(hudSrc.includes('G.mapWaypoint') && hudSrc.includes('drawMapWaypointEdgeArrow'), 'hud.js must render GTA Waypoint on Minimap & screen edge');

  // Waypoint set, check arrival auto-clear
  const mockG = { P: { x: 1000, y: 1000 }, say: () => {} };
  const wp = setWorldMapWaypoint(mockG, { x: 5000, y: 5000, label: 'Thiên Thành' });
  assert.ok(wp && mockG.mapWaypoint.label === 'Thiên Thành');
  assert.equal(checkWorldMapWaypointArrival(mockG), false, 'Should not clear while far away');
  mockG.P.x = 4950;
  mockG.P.y = 4950;
  assert.equal(checkWorldMapWaypointArrival(mockG), true, 'Must auto-clear waypoint on player arrival');
  assert.equal(mockG.mapWaypoint, null);

  setWorldMapWaypoint(mockG, { x: 2000, y: 2000, label: 'Test' });
  assert.equal(clearWorldMapWaypoint(mockG), true);
  assert.equal(mockG.mapWaypoint, null);
}

console.log('WORLDMAP_ZOOM_LIVE_DUNGEONS_TEST_OK');

