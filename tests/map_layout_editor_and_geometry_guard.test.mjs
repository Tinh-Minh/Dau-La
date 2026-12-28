// Pha 1 + Pha 2 + Pha 3 + Pha 4 Audit:
// - East Side City Gate (`tt_city_wall_gate_side.png`)
// - Geometry Placement Guard (`canPlaceProp` + `resolveSafePropPlacement`)
// - Localhost-only `F9` Map Layout Editor + `MAP_LAYOUT_OVERRIDES` Export + Chrome CDP Verification
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  WATERS,
  ROADS,
  BUILDINGS,
  NPCS,
  CITY_WALLS,
  isPointInWater,
  generateOverworldProps,
} from '../js/config/worldData.js';
import {
  getWorldParadiseScenery,
  THIEN_THANH_SURFACE_WHITELIST,
} from '../js/world/worldSceneryLayouts.js';
import {
  canPlaceProp,
  resolveSafePropPlacement,
} from '../js/world/sceneryPlacementRules.js';
import {
  isLocalEditorHost,
  generateOverridesModuleSource,
} from '../js/data/mapLayoutOverrides.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_map_editor_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('=== MAP LAYOUT EDITOR + GEOMETRY GUARD + EAST SIDE GATE AUDIT ===');

// 1A. Verify tt_city_wall_gate_side.png exists & is wired on East Gate while South Gate stays ew
const sideGatePath = path.join(ROOT, 'assets/sprites/ecosystems/thien_thanh/tt_city_wall_gate_side.png');
assert.ok(fs.existsSync(sideGatePath), 'Missing tt_city_wall_gate_side.png');
const sideBuf = fs.readFileSync(sideGatePath);
assert.equal(sideBuf[0], 0x89);
assert.equal(sideBuf[1], 0x50);
assert.ok(THIEN_THANH_SURFACE_WHITELIST.has('tt_city_wall_gate_side'), 'tt_city_wall_gate_side must be whitelisted');

const bundle = getWorldParadiseScenery();
const eastGate = bundle.props.find((p) => p.sprite === 'tt_city_wall_gate_side');
const southGate = bundle.props.find((p) => p.sprite === 'tt_city_wall_gate_ew');
assert.ok(eastGate, 'East side gate tt_city_wall_gate_side missing in Thiên Thành');
assert.ok(southGate, 'South horizontal gate tt_city_wall_gate_ew missing in Thiên Thành');
assert.equal(eastGate.r, 0, 'East side gate must have r === 0 (walkable)');
assert.equal(southGate.r, 0, 'South gate must have r === 0 (walkable)');
const hitsWall = (x, y, rad = 16) => CITY_WALLS.some((w) => x + rad > w.x && x - rad < w.x + w.w && y + rad > w.y && y - rad < w.y + w.h);
for (let x = 1460; x <= 1660; x += 20) {
  assert.equal(hitsWall(x, 800), false, `East Gate walkway blocked at (${x}, 800)`);
}
console.log('  PASS 1A. East Side Gate (tt_city_wall_gate_side) & South Gate (tt_city_wall_gate_ew) verified & 100% passable');

// 1B. Verify canPlaceProp strictly rejects Water (Hồ Thanh Vân), Roads, Building Roofs/Front Doors, and NPCs!
const hoThanhVan = WATERS.find((w) => w.label === 'Hồ Thanh Vân');
assert.ok(hoThanhVan, 'Hồ Thanh Vân not found in WATERS');
for (const [dx, dy] of [[0, 0], [100, 0], [-120, 40], [0, hoThanhVan.ry + 35]]) {
  const res = canPlaceProp('region_0', hoThanhVan.cx + dx, hoThanhVan.cy + dy, 24, 'wild_nature');
  assert.equal(res.ok, false, `Expected water rejection at Hồ Thanh Vân offset (${dx},${dy})`);
  assert.equal(res.reason, 'water_overlap');
}

// Roads rejection
const r0Road = ROADS.find((r) => r.regionId === 0 && r.points && r.points.length > 20);
assert.ok(r0Road, 'Region 0 road not found');
const roadMid = r0Road.points[Math.floor(r0Road.points.length * 0.4)];
const roadRes = canPlaceProp('region_0', roadMid.x, roadMid.y, 20, 'wild_nature');
assert.equal(roadRes.ok, false, 'Expected road rejection on road centerline');
assert.ok(roadRes.reason === 'road_overlap' || roadRes.reason === 'water_overlap' || roadRes.reason === 'building_overlap');

// Building roof & front-door rejection (Làng Thanh Khê, Trà Quán, Quán Trọ)
const targetBldgs = BUILDINGS.filter((b) =>
  b.name.includes('Làng Thanh Khê') || b.name.includes('Trà Quán Ven Đường') || b.name.includes('Quán Trọ Bích Khê')
);
assert.ok(targetBldgs.length >= 3, 'Expected starter village buildings in Region 0');
for (const b of targetBldgs) {
  const roofCheck = canPlaceProp('region_0', b.x + b.w * 0.5, b.y + b.h * 0.5, 24, 'wild_nature', { ignoreRoads: true });
  assert.equal(roofCheck.ok, false, `Expected building roof rejection on ${b.name}`);
  assert.equal(roofCheck.reason, 'building_overlap');

  const frontDoorCheck = canPlaceProp('region_0', b.x + b.w * 0.5, b.y + b.h + 55, 10, 'wild_nature', { ignoreRoads: true });
  assert.equal(frontDoorCheck.ok, false, `Expected front-door rejection on ${b.name}`);
  assert.ok(frontDoorCheck.reason === 'building_front_door' || frontDoorCheck.reason === 'building_overlap');
}

// NPC 95px rejection
const sampleNpc = NPCS.find((n) => n.x > 100 && n.x < 1500);
assert.ok(sampleNpc, 'Sample NPC not found');
const npcCheck = canPlaceProp('thien_thanh', sampleNpc.x + 40, sampleNpc.y + 40, 12, 'urban_clean', { allowUrbanAvenue: true, ignoreBuildings: true });
assert.equal(npcCheck.ok, false, 'Expected NPC <95px rejection');
assert.equal(npcCheck.reason, 'npc_overlap');

// Spiral relocation & skip test
const spiralAwayFromNpc = resolveSafePropPlacement('thien_thanh', sampleNpc.x, sampleNpc.y, 12, 'urban_clean', { allowUrbanAvenue: true, ignoreBuildings: true });
assert.equal(spiralAwayFromNpc.ok, true, 'Expected spiral relocation to find clean spot near NPC');
assert.ok(Math.hypot(spiralAwayFromNpc.x - sampleNpc.x, spiralAwayFromNpc.y - sampleNpc.y) >= 95);

// Verify macro_r0_terrace_village is NOT in Hồ Thanh Vân & 0 Region 0 trees overlap Làng Thanh Khê roofs!
const tv = bundle.props.find((p) => p.sprite === 'macro_r0_terrace_village');
assert.ok(tv, 'macro_r0_terrace_village missing');
assert.equal(Boolean(isPointInWater(tv.x, tv.y, 50)), false, 'terrace village must be >=50px outside all water!');
assert.ok(Math.hypot(tv.x - hoThanhVan.cx, tv.y - hoThanhVan.cy) > 600, 'terrace village must be far clear of Hồ Thanh Vân!');

const { solidProps } = generateOverworldProps();
const r0Landmarks = BUILDINGS.filter((b) => b.regionId === 0 && (b.x > 1600 || b.y > 1600));
for (const p of [...solidProps.filter((x) => x.regionId === 0), ...bundle.props.filter((x) => x.regionId === 0 && !x.onWater && !x.decal)]) {
  for (const bl of r0Landmarks) {
    const pw = (p.drawW || p.w || 40) * 0.28;
    const ph = (p.drawH || p.h || 40) * 0.35;
    const overlapsRoof = p.x + pw > bl.x - 10 && p.x - pw < bl.x + bl.w + 10 && p.y > bl.y - 10 && p.y - ph < bl.y + bl.h + 10;
    assert.equal(overlapsRoof, false, `Prop ${p.sprite} (${p.x},${p.y}) overlaps roof of ${bl.name}`);
  }
}
// Verify Hồ Thanh Vân (+50px rim) has ZERO dry-land solid props inside!
const inHoThanhVan = solidProps.filter((p) => !p.onWater && p.regionId === 0 && p.sprite !== 'landmark_bangioc_cliff' && isPointInWater(p.x, p.y, 50));
assert.equal(inHoThanhVan.length, 0, `Unexpected solid props inside Hồ Thanh Vân / water (+50px): ${JSON.stringify(inHoThanhVan.map((p) => `${p.sprite}@${Math.round(p.x)},${Math.round(p.y)}`))}`);

// Verify isLocalEditorHost() returns false in Node / non-localhost and exported source is valid
assert.equal(isLocalEditorHost(), false);
const sampleExport = generateOverridesModuleSource({ thien_thanh: [{ id: 'gate_tt_east', type: 'GATE', x: 1580, y: 900, scale: 1.0, flipX: false, hidden: false }] });
assert.ok(sampleExport.includes('export const MAP_LAYOUT_OVERRIDES'));
assert.ok(sampleExport.includes('gate_tt_east'));
console.log('  PASS 1B. Geometry guard (Water/Road/Building/FrontDoor/NPC), Hồ Thanh Vân cleanup & Làng Thanh Khê roof clearance 100% verified!');

// ---------------------------------------------------------------------------
// 2. LIVE GOOGLE CHROME CDP VERIFICATION (`localhost:8080/game.html?editor=1`)
// ---------------------------------------------------------------------------
const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
assert.ok(exe, 'Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9870 + Math.floor(Math.random() * 80);
const userDir = path.join(os.tmpdir(), `cdp_maped_${Date.now()}`);
const proc = spawn(
  exe,
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--window-size=1280,720', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, 'about:blank'],
  { stdio: 'ignore' }
);

let wsUrl;
for (let i = 0; i < 45; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(150);
}
assert.ok(wsUrl, 'Failed to obtain CDP URL');

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1;
const pending = new Map();
const consoleErrors = [];
const pageErrors = [];
const httpErrors = [];

ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
  if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') consoleErrors.push(m.params.message.text);
  if (m.method === 'Network.responseReceived' && m.params?.response?.status >= 400) {
    const u = m.params.response.url || '';
    if (!u.includes('favicon') && !u.includes('supabase.co')) httpErrors.push(`${m.params.response.status} ${u}`);
  }
};

const send = (method, params = {}) => new Promise((res, rej) => {
  const cid = id++;
  pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id: cid, method, params }));
});
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r?.result?.value;
};
const snap = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(OUT_DIR, `${name}.png`);
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  console.log('  📸 Saved:', outPath);
};

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:8080/game.html?editor=1&ts=${Date.now()}` });

  for (let i = 0; i < 60; i++) {
    if (await evalJs('Boolean(window.G && window.G.cam && window.__DTDL_MAP_EDITOR__)')) break;
    await sleep(180);
  }

  // Boot playable hero in Thiên Thành near East Side Gate
  const bootInfo = await evalJs(`(async () => {
    const G = window.G;
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { assets, THIEN_THANH_PROP_KEYS, THIEN_THANH_CHUNK_KEYS } = await import('/js/core/assetLoader.js');
    G.controlMode = 'pc';
    document.body.classList.add('mode-pc', 'platform-pc');
    const ov = document.getElementById('ov');
    if (ov) ov.hidden = true;
    const b = document.getElementById('dgGlobalBanner');
    if (b) b.style.display = 'none';
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer('Kiểm Duyệt Map', G.sp.id);
    G.P.lv = 40;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    G.P.x = 1480; G.P.y = 815; G.cam.cx = 1520; G.cam.cy = 815; G.cam.zoom = 1.0;
    const keys = [...THIEN_THANH_PROP_KEYS, ...THIEN_THANH_CHUNK_KEYS];
    assets.prefetchKeys(keys);
    for (let w = 0; w < 50; w++) {
      if (keys.every((k) => assets.getImage(k))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const panel = document.getElementById('dtdlMapLayoutEditorPanel');
    return {
      panelVisibleOnUrlParam: Boolean(panel && !panel.hidden),
      sideGateLoaded: Boolean(assets.getImage('tt_city_wall_gate_side')),
    };
  })()`);
  assert.equal(bootInfo.panelVisibleOnUrlParam, true, 'Editor panel should open automatically with ?editor=1 on localhost');
  assert.equal(bootInfo.sideGateLoaded, true, 'tt_city_wall_gate_side failed to decode in Chrome');

  // Shot 1: Pure East Side Gate view (press F9 to hide editor momentarily so we see clean live East Gate!)
  await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true, cancelable: true }))`);
  await sleep(450);
  const hiddenAfterF9 = await evalJs(`document.getElementById('dtdlMapLayoutEditorPanel').hidden`);
  assert.equal(hiddenAfterF9, true, 'F9 must toggle Editor panel OFF');
  await snap('ed_1_east_gate_side');

  // Press F9 again to toggle Editor ON, drag `gate_tt_east` using real pointer events, press G for geometry overlay, and verify export!
  await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true, cancelable: true }))`);
  await sleep(250);
  const editorTest = await evalJs(`(() => {
    const ed = window.__DTDL_MAP_EDITOR__;
    const cv = document.getElementById('c');
    const rect = cv.getBoundingClientRect();
    const G = window.G;
    // Compute exact screen point on gate_tt_east (x=1572, y=912, h=270 -> center ~ 1572, 790)
    const zoom = G.cam.zoom || 1;
    const sx = rect.left + Math.floor(rect.width / 2) + (1572 - Math.floor(G.cam.cx)) * zoom;
    const sy = rect.top + Math.floor(rect.height / 2) + (790 - Math.floor(G.cam.cy)) * zoom;

    const gateBefore = ed.selectById('gate_tt_east');
    const beforeX = gateBefore.x;
    const beforeY = gateBefore.y;

    // Dispatch real pointerdown -> pointermove (+48, -32) -> pointerup on Canvas!
    cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: sx, clientY: sy, button: 0, pointerId: 1, bubbles: true, cancelable: true }));
    cv.dispatchEvent(new PointerEvent('pointermove', { clientX: sx + 48, clientY: sy - 32, button: 0, pointerId: 1, bubbles: true, cancelable: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { clientX: sx + 48, clientY: sy - 32, button: 0, pointerId: 1, bubbles: true, cancelable: true }));

    const afterDragX = ed.state.selected?.x;
    const afterDragY = ed.state.selected?.y;

    // Test keyboard scale ']' (+0.05), flip 'F', and Geometry Overlay 'G'
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true, cancelable: true }));
    const afterScale = ed.state.selected?.scale;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
    const afterFlip = ed.state.selected?.flipX;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true }));
    const geomOn = ed.state.showGeometryOverlay;

    const exportedSrc = ed.exportModuleSource();
    const exportedJson = ed.exportJsonString();

    return {
      panelOpen: !document.getElementById('dtdlMapLayoutEditorPanel').hidden,
      selectedId: ed.state.selected?.id,
      beforeX, beforeY,
      afterDragX, afterDragY,
      afterScale, afterFlip, geomOn,
      hasOverridesExport: exportedSrc.includes('export const MAP_LAYOUT_OVERRIDES') && exportedSrc.includes('"gate_tt_east"') && exportedJson.includes('"thien_thanh"'),
    };
  })()`);
  assert.equal(editorTest.panelOpen, true, 'F9 must toggle Editor panel ON');
  assert.equal(editorTest.selectedId, 'gate_tt_east', 'Pointer click must select gate_tt_east');
  assert.equal(editorTest.afterDragX, editorTest.beforeX + 48, `Drag X mismatch: ${JSON.stringify(editorTest)}`);
  assert.equal(editorTest.afterDragY, editorTest.beforeY - 32, `Drag Y mismatch: ${JSON.stringify(editorTest)}`);
  assert.ok(editorTest.afterScale > 0.96, `Scale ']' failed: ${editorTest.afterScale}`);
  assert.equal(editorTest.afterFlip, true, `Flip 'F' failed`);
  assert.equal(editorTest.geomOn, true, `Geometry Overlay 'G' failed`);
  assert.equal(editorTest.hasOverridesExport, true, 'Exported MAP_LAYOUT_OVERRIDES invalid');
  await sleep(350);
  await snap('ed_2_editor_drag_and_geometry_overlay');

  // Test Ctrl+Z Undo & Reset Local Draft cleanly
  const resetInfo = await evalJs(`(() => {
    const ed = window.__DTDL_MAP_EDITOR__;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    const flipAfterUndo = ed.state.selected?.flipX;
    ed.resetLocalDrafts();
    ed.setActive(false);
    return { flipAfterUndo };
  })()`);
  assert.equal(resetInfo.flipAfterUndo, false, 'Ctrl+Z undo failed to revert flipX');

  // Shot 3: Hồ Thanh Vân (2580, 1980) — Clean open jade lake, ZERO floating village/terrace clutter!
  await evalJs(`(() => { const G = window.G; G.P.x = 2240; G.P.y = 1980; G.cam.cx = 2580; G.cam.cy = 1980; })()`);
  await sleep(600);
  await snap('ed_3_ho_thanh_van_clean');

  // Shot 4: Làng Thanh Khê (2580, 2750) — Clean cottages & Trà Quán with ZERO trees growing on roofs!
  await evalJs(`(() => { const G = window.G; G.P.x = 2580; G.P.y = 2850; G.cam.cx = 2640; G.cam.cy = 2740; })()`);
  await sleep(600);
  await snap('ed_4_lang_thanh_khe_clean');

  console.log('  Runtime check:', JSON.stringify({ bootInfo, editorTest, resetInfo, consoleErrors, pageErrors, httpErrors }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('✅ ALL MAP LAYOUT EDITOR, GEOMETRY GUARD & EAST SIDE GATE TESTS PASSED 100%!');
} finally {
  ws.close();
  proc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}
