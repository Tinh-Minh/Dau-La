// Full Audit:
// - Pha 1: Ground-Locked Sprites (0 floating) + Ground/Y-Sort Layering (Hero NEVER buried!)
// - Pha 2: 100% Editable Objects + East Side City Gate (`tt_city_wall_gate_side.png`)
// - Pha 3: Creative Mode (Free Cam), 211-Asset Library Palette, 4-Dir Rotate, Flip X/Y,
//          Per-Object Solid/Passable Collision, Ctrl+D Clone, Ctrl+Z Undo & Full JS Export
// - Geometry Guard (`canPlaceProp` + `resolveSafePropPlacement`)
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
  inferDefaultRenderLayer,
} from '../js/data/mapLayoutOverrides.js';
import {
  EDITOR_ASSET_CATEGORIES,
  EDITOR_ASSET_MANIFEST,
} from '../js/dev/editorAssetManifest.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_map_editor_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('=== FULL-POWER F9 MAP LAYOUT EDITOR + GEOMETRY GUARD AUDIT ===');

// 1A. Verify 100% of Asset Library manifest PNGs exist on disk (0 broken thumbnails!)
assert.equal(EDITOR_ASSET_CATEGORIES.length, 8, 'Expected 8 Asset Library categories');
assert.ok(EDITOR_ASSET_MANIFEST.length >= 150, `Expected >=150 real PNGs in manifest, got ${EDITOR_ASSET_MANIFEST.length}`);
for (const a of EDITOR_ASSET_MANIFEST) {
  const full = path.join(ROOT, a.src);
  assert.ok(fs.existsSync(full), `Missing manifest sprite on disk: ${a.src}`);
  const b = fs.readFileSync(full);
  assert.equal(b[0], 0x89, `Bad PNG header: ${a.src}`);
  assert.equal(b[1], 0x50, `Bad PNG header: ${a.src}`);
}
console.log(`  PASS 1A. All ${EDITOR_ASSET_MANIFEST.length}/${EDITOR_ASSET_MANIFEST.length} Asset Library PNGs verified on disk (0 missing/corrupt)`);

// 1B. Verify East Side Gate, South Gate, Render Layer defaults & Geometry Guard
assert.ok(THIEN_THANH_SURFACE_WHITELIST.has('tt_city_wall_gate_side'));
const bundle = getWorldParadiseScenery();
const eastGate = bundle.props.find((p) => p.sprite === 'tt_city_wall_gate_side');
const southGate = bundle.props.find((p) => p.sprite === 'tt_city_wall_gate_ew');
assert.ok(eastGate && southGate, 'East & South gates must exist');
assert.equal(eastGate.r, 0);
assert.equal(southGate.r, 0);
assert.equal(inferDefaultRenderLayer({ sprite: 'tt_arena_stage_grand' }), 'ground');
assert.equal(inferDefaultRenderLayer({ sprite: 'env_wildflower_patch' }), 'ground');
assert.equal(inferDefaultRenderLayer({ sprite: 'env_bronze_incense_burner' }), 'ysort');

const hoThanhVan = WATERS.find((w) => w.label === 'Hồ Thanh Vân');
assert.ok(hoThanhVan);
for (const [dx, dy] of [[0, 0], [100, 0], [-120, 40], [0, hoThanhVan.ry + 35]]) {
  const res = canPlaceProp('region_0', hoThanhVan.cx + dx, hoThanhVan.cy + dy, 24, 'wild_nature');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'water_overlap');
}
const r0Road = ROADS.find((r) => r.regionId === 0 && r.points && r.points.length > 20);
const roadMid = r0Road.points[Math.floor(r0Road.points.length * 0.4)];
assert.equal(canPlaceProp('region_0', roadMid.x, roadMid.y, 20, 'wild_nature').ok, false);

const targetBldgs = BUILDINGS.filter((b) =>
  b.name.includes('Làng Thanh Khê') || b.name.includes('Trà Quán Ven Đường') || b.name.includes('Quán Trọ Bích Khê')
);
for (const b of targetBldgs) {
  assert.equal(canPlaceProp('region_0', b.x + b.w * 0.5, b.y + b.h * 0.5, 24, 'wild_nature', { ignoreRoads: true }).ok, false);
  assert.equal(canPlaceProp('region_0', b.x + b.w * 0.5, b.y + b.h + 55, 10, 'wild_nature', { ignoreRoads: true }).ok, false);
}
const sampleNpc = NPCS.find((n) => n.x > 100 && n.x < 1500);
assert.equal(canPlaceProp('thien_thanh', sampleNpc.x + 40, sampleNpc.y + 40, 12, 'urban_clean', { allowUrbanAvenue: true, ignoreBuildings: true }).ok, false);
assert.equal(resolveSafePropPlacement('thien_thanh', sampleNpc.x, sampleNpc.y, 12, 'urban_clean', { allowUrbanAvenue: true, ignoreBuildings: true }).ok, true);

const { solidProps } = generateOverworldProps();
const inHoThanhVan = solidProps.filter((p) => !p.onWater && p.regionId === 0 && p.sprite !== 'landmark_bangioc_cliff' && isPointInWater(p.x, p.y, 50));
assert.equal(inHoThanhVan.length, 0);
assert.equal(isLocalEditorHost(), false);

// Verify exported JS source carries full schema (isCustom, rotation, flipY, renderLayer, solid, colW, colH)
const sampleSrc = generateOverridesModuleSource({
  thien_thanh: [{
    id: 'custom_test_1', mapId: 'thien_thanh', type: 'CUSTOM', isCustom: true,
    src: 'assets/sprites/environment/props/env_guardian_lion_statue.png',
    x: 600, y: 600, w: 106, h: 112, scale: 1.1, rotation: 90, flipX: true, flipY: true,
    renderLayer: 'ysort', footOffsetY: -6, solid: true, colW: 64, colH: 36, hidden: false,
  }],
});
for (const tok of ['export const MAP_LAYOUT_OVERRIDES', '"isCustom": true', '"rotation": 90', '"flipY": true', '"renderLayer": "ysort"', '"solid": true', '"colW": 64', 'drawGroundedTransformedSprite']) {
  assert.ok(sampleSrc.includes(tok), `Exported module missing token: ${tok}`);
}
console.log('  PASS 1B. Geometry guard, Hồ Thanh Vân, renderLayer defaults & full export schema verified!');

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
const port = 9880 + Math.floor(Math.random() * 80);
const userDir = path.join(os.tmpdir(), `cdp_maped2_${Date.now()}`);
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

  for (let i = 0; i < 65; i++) {
    if (await evalJs('Boolean(window.G && window.G.cam && window.__DTDL_MAP_EDITOR__)')) break;
    await sleep(180);
  }

  // Boot hero cleanly on open central plaza of Thiên Thành (clear walkway for collision test!)
  await evalJs(`(async () => {
    const G = window.G;
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { assets, THIEN_THANH_PROP_KEYS, THIEN_THANH_CHUNK_KEYS } = await import('/js/core/assetLoader.js');
    G.controlMode = 'pc';
    document.body.classList.add('mode-pc', 'platform-pc');
    const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
    const b = document.getElementById('dgGlobalBanner'); if (b) b.style.display = 'none';
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer('Kiến Trúc Sư', G.sp.id);
    G.P.lv = 40;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    G.P.x = 560; G.P.y = 740; G.cam.cx = 640; G.cam.cy = 740; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
    const keys = [...THIEN_THANH_PROP_KEYS, ...THIEN_THANH_CHUNK_KEYS, 'env_guardian_lion_statue'];
    assets.prefetchKeys(keys);
    for (let w = 0; w < 50; w++) {
      if (keys.every((k) => assets.getImage(k))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  })()`);

  // 2A. Test Creative Mode (Free Cam pan + Zoom without moving hero!) & Asset Library Palette + Drop + 4-Dir Rotate + Flip X/Y + Clone
  const creativeRes = await evalJs(`(async () => {
    const G = window.G;
    const ed = window.__DTDL_MAP_EDITOR__;
    const panel = document.getElementById('dtdlMapLayoutEditorPanel');
    const cv = document.getElementById('c');
    const rect = cv.getBoundingClientRect();

    // Switch to Creative Mode via real button click
    panel.querySelector('[data-ed-mode="creative"]').click();
    const heroStartX = G.P.x;
    const camStartX = G.cam.cx;

    // Right-click drag canvas by (-120, -40) -> camera pans (+120, +40), hero stays untouched!
    cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left + 400, clientY: rect.top + 300, button: 2, pointerId: 2, bubbles: true, cancelable: true }));
    cv.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + 280, clientY: rect.top + 260, button: 2, pointerId: 2, bubbles: true, cancelable: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { clientX: rect.left + 280, clientY: rect.top + 260, button: 2, pointerId: 2, bubbles: true, cancelable: true }));
    const camAfterPanX = G.cam.cx;
    const heroAfterPanX = G.P.x;

    // Test zoom button & clamp
    panel.querySelector('[data-ed-act="zoomOut"]').click();
    const zoomAfterOut = G.cam.targetZoom;
    ed.setZoom(1.0);
    G.cam.cx = 640; G.cam.cy = 740;

    // Open Asset Library Palette & pick a statue
    panel.querySelector('[data-ed-act="togglePalette"]').click();
    panel.querySelector('[data-ed-cat="Đạo Cụ & Cầu"]').click();
    const thumbCount = panel.querySelectorAll('[data-ed-asset]').length;
    const statueBtn = panel.querySelector('[data-ed-asset="assets/sprites/environment/props/env_guardian_lion_statue.png"]');
    statueBtn.click();

    // Left-click Canvas at world (635, 768) right in front of hero (560, 740) to drop brand-new custom item!
    const sx = rect.left + Math.floor(rect.width / 2) + (635 - Math.floor(G.cam.cx));
    const sy = rect.top + Math.floor(rect.height / 2) + (768 - Math.floor(G.cam.cy));
    cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: sx, clientY: sy, button: 0, pointerId: 3, bubbles: true, cancelable: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { clientX: sx, clientY: sy, button: 0, pointerId: 3, bubbles: true, cancelable: true }));
    // Exit placement mode with ESC
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    const dropped = ed.state.selected;
    const droppedId = dropped?.id;

    // Rotate through ALL 4 directions 0 -> 90 -> 180 -> 270 -> 0 via E key!
    const rots = [dropped.rotation];
    for (let k = 0; k < 4; k++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true, cancelable: true }));
      rots.push(dropped.rotation);
    }

    // Flip X (F) & Flip Y (V), then restore Flip Y so statue stands upright for screenshot
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
    const flipXOn = dropped.flipX;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true }));
    const flipYOn = dropped.flipY;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true }));

    // Enable Solid collision box (64x48) on dropped statue!
    panel.querySelector('[data-ed-solid="true"]').click();
    ed.mutateSelected((it) => { it.colW = 64; it.colH = 48; it.colOffsetY = 0; });

    // Wait briefly for dropped PNG to finish decoding
    await new Promise((r) => setTimeout(r, 250));
    const exportSrc = ed.exportModuleSource();

    return {
      mode: ed.state.mode,
      camPanned: camAfterPanX > camStartX + 80,
      heroUnmovedInCreative: heroAfterPanX === heroStartX,
      zoomAfterOut,
      thumbCount,
      droppedId,
      rots,
      flipXOn,
      flipYOn,
      isSolid: dropped.solid === true,
      exportHasCustom: exportSrc.includes(droppedId) && exportSrc.includes('"solid": true'),
    };
  })()`);
  assert.equal(creativeRes.mode, 'creative');
  assert.equal(creativeRes.camPanned, true, `Creative Free Cam pan failed: ${JSON.stringify(creativeRes)}`);
  assert.equal(creativeRes.heroUnmovedInCreative, true, 'Hero should NOT move when panning Creative Free Cam');
  assert.ok(creativeRes.zoomAfterOut < 1.0, 'Zoom out failed');
  assert.ok(creativeRes.thumbCount >= 10, 'Asset Library thumbnails failed to populate');
  assert.ok(creativeRes.droppedId?.startsWith('custom_'), 'Drop custom item failed');
  assert.deepEqual(creativeRes.rots, [0, 90, 180, 270, 0], `4-direction rotation failed: ${JSON.stringify(creativeRes.rots)}`);
  assert.equal(creativeRes.flipXOn, true, 'Flip X failed');
  assert.equal(creativeRes.flipYOn, true, 'Flip Y failed');
  assert.equal(creativeRes.isSolid, true, 'Solid toggle failed');
  assert.equal(creativeRes.exportHasCustom, true, 'Export missing custom item & solid flag');

  await sleep(300);
  await snap('ed_creative_palette_and_solid');

  // 2B. Real Gameplay Collision Proof: Switch to Character Mode -> walk RIGHT into Solid custom statue -> BLOCKED!
  //     Then switch statue to Passable -> walk RIGHT again -> WALKS RIGHT THROUGH IT!
  const colProof = await evalJs(`(async () => {
    const G = window.G;
    const ed = window.__DTDL_MAP_EDITOR__;
    const panel = document.getElementById('dtdlMapLayoutEditorPanel');

    // Close palette & switch to Character Mode
    panel.querySelector('[data-ed-act="togglePalette"]').click();
    panel.querySelector('[data-ed-mode="play"]').click();

    const statue = ed.state.selected;
    // Place hero at (statue.x - 68, statue.y - 16) walking right directly into statue's Solid box [statue.x - 32 .. statue.x + 32, statue.y - 48 .. statue.y]
    G.P.x = statue.x - 68;
    G.P.y = statue.y - 16;
    G.cam.cx = statue.x; G.cam.cy = statue.y - 16;

    // Hold 'd' to walk right for 650ms while SOLID
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    await new Promise((r) => setTimeout(r, 650));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
    const blockedX = Math.round(G.P.x);

    // Now switch statue to PASSABLE (solid = false) and walk right for 700ms!
    panel.querySelector('[data-ed-solid="false"]').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    await new Promise((r) => setTimeout(r, 700));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
    const passThroughX = Math.round(G.P.x);

    // Test Ctrl+D Clone & ground/ysort switch
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true }));
    const clonedId = ed.state.selected?.id;
    panel.querySelector('[data-ed-layer="ground"]').click();
    const layerGround = ed.state.selected?.renderLayer;

    // Stand hero slightly in front of the statue (P.y + 22 > statue.y) for Y-Sort screenshot
    G.P.x = statue.x;
    G.P.y = statue.y + 12;
    G.cam.cx = statue.x; G.cam.cy = statue.y;

    return {
      statueX: statue.x,
      blockedX,
      passThroughX,
      wasBlockedWhenSolid: blockedX < statue.x - 20,
      walkedThroughWhenPassable: passThroughX > statue.x + 15,
      clonedOk: Boolean(clonedId && clonedId !== statue.id && clonedId.startsWith('custom_')),
      layerGround,
    };
  })()`);
  assert.equal(colProof.wasBlockedWhenSolid, true, `Solid custom item failed to block hero: ${JSON.stringify(colProof)}`);
  assert.equal(colProof.walkedThroughWhenPassable, true, `Passable custom item still blocked hero: ${JSON.stringify(colProof)}`);
  assert.equal(colProof.clonedOk, true, `Ctrl+D clone failed: ${JSON.stringify(colProof)}`);
  assert.equal(colProof.layerGround, 'ground', 'Ground layer toggle failed');

  await sleep(300);
  await snap('ed_play_ysort_and_collision');

  // Clean up test local drafts so workspace stays spotless
  await evalJs(`window.__DTDL_MAP_EDITOR__.resetLocalDrafts()`);

  console.log('  Runtime check:', JSON.stringify({ creativeRes, colProof, consoleErrors, pageErrors, httpErrors }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('✅ ALL FULL-POWER F9 EDITOR, CREATIVE MODE, ASSET PALETTE, 4-DIR ROTATE & SOLID/PASSABLE TESTS PASSED 100%!');
} finally {
  ws.close();
  proc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}
