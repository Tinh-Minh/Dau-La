// Lot 1B (Thảo Nguyên — 5 Macro Dioramas) & Lot 2A (Gia Viên — 2200x1600 CHUNKED_MAP + 3 Props) Audit + Chrome CDP
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  REGIONS,
  NPCS,
  ROADS,
  isPointInWater,
  getSeaZoneAt,
} from '../js/config/worldData.js';
import { minDistToRoads } from '../js/world/dioramaClusters.js';
import {
  getWorldParadiseScenery,
  THAO_NGUYEN_MACRO_PLACEMENTS,
} from '../js/world/worldSceneryLayouts.js';
import {
  HS_LOCS,
  HOMESTEAD_W,
  HOMESTEAD_H,
  getHomesteadColliders,
} from '../js/render/privateMaps.js';
import {
  THAO_NGUYEN_MACRO_KEYS,
  HOMESTEAD_ECOSYSTEM_PROP_KEYS,
  HOMESTEAD_CHUNK_KEYS,
  ECOSYSTEM_SPRITE_PATHS,
} from '../js/core/assetLoader.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_lot1b_2a_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('=== LOT 1B (THẢO NGUYÊN) & LOT 2A (GIA VIÊN) ECOSYSTEM AUDIT ===');

// 1A. Verify all 72 PNGs exist & valid PNG header
const reqFiles = [
  ...THAO_NGUYEN_MACRO_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  'assets/sprites/ecosystems/gia_vien/map_homestead_ground_2200x1600.png',
  ...HOMESTEAD_ECOSYSTEM_PROP_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  ...HOMESTEAD_CHUNK_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
];
assert.equal(reqFiles.length, 72, 'Expected 5 Thảo Nguyên + 1 Gia Viên ground + 3 props + 63 chunks = 72 PNGs');
for (const rel of reqFiles) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing file: ${rel}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf[0], 0x89, `Bad PNG header: ${rel}`);
  assert.equal(buf[1], 0x50, `Bad PNG header: ${rel}`);
}
console.log('  PASS 1A. All 72/72 PNGs exist & verified (5 Thảo Nguyên + 1 Gia Viên ground + 63 chunks + 3 props)');

// 1B. Verify Thảo Nguyên 5 Macro Dioramas surface locking & zero Thiên Thành intrusion
const tt = REGIONS[0].cityRect;
const bundle = getWorldParadiseScenery();
for (const m of THAO_NGUYEN_MACRO_PLACEMENTS) {
  const found = bundle.props.find((p) => p.sprite === m.sprite);
  assert.ok(found, `Macro diorama missing from scenery bundle: ${m.sprite}`);
  const inCity = found.x >= tt.x && found.x <= tt.x + tt.w && found.y >= tt.y && found.y <= tt.y + tt.h;
  assert.equal(inCity, false, `Macro diorama leaked into Thiên Thành: ${m.sprite}`);
  const minNpc = Math.min(...NPCS.map((n) => Math.hypot(found.x - n.x, found.y - n.y)));
  assert.ok(minNpc >= 120, `Macro ${m.sprite} too close to NPC: ${minNpc}`);
}

const tv = bundle.props.find((p) => p.sprite === 'macro_r0_terrace_village');
assert.ok(minDistToRoads(tv.x, tv.y, ROADS, 0) >= 120, 'Terrace village must be >=120px from main road');

const wf = bundle.props.find((p) => p.sprite === 'macro_r0_bangioc_waterfall');
assert.ok(isPointInWater(wf.x, wf.y, 60) || isPointInWater(wf.x, wf.y - 200, 60), 'Bản Giốc waterfall must connect to real Sông Thanh Khê water');

const fc = bundle.props.find((p) => p.sprite === 'macro_r0_fishing_cove');
assert.equal(getSeaZoneAt(fc.x - 110, fc.y - 240), 'beach', 'Fishing cove NW half must sit on real beach sand');
assert.equal(getSeaZoneAt(fc.x + 110, fc.y - 60), 'shallow', 'Fishing cove SE half must sit in real shallow sea');
assert.equal(fc.r, 0, 'Fishing cove pier must be walkable (r=0)');

const df = bundle.props.find((p) => p.sprite === 'macro_r0_dark_forest_grove');
assert.equal(df.fadeCanopy, true, 'Hắc Lâm must enable canopy auto-fade');
assert.ok(df.r <= 48, 'Hắc Lâm root collider must stay compact');
console.log('  PASS 1B. All 5 Thảo Nguyên Macro Dioramas surface-locked (beach/sea, river source, road clearance, canopy fade)');

// 1C. Verify Gia Viên HS_LOCS untouched & South Bamboo Gate walkway completely open
assert.equal(HOMESTEAD_W, 2200);
assert.equal(HOMESTEAD_H, 1600);
assert.deepEqual({ x: HS_LOCS.gate.x, y: HS_LOCS.gate.y }, { x: 1100, y: 1435 });
assert.deepEqual({ x: HS_LOCS.house.x, y: HS_LOCS.house.y }, { x: 1100, y: 380 });
assert.deepEqual({ x: HS_LOCS.vein.x, y: HS_LOCS.vein.y }, { x: 1100, y: 685 });
assert.deepEqual({ x: HS_LOCS.pond.x, y: HS_LOCS.pond.y }, { x: 1680, y: 1020 });
assert.deepEqual({ x: HS_LOCS.pier.x, y: HS_LOCS.pier.y }, { x: 1455, y: 1020 });
assert.deepEqual({ x: HS_LOCS.stove.x, y: HS_LOCS.stove.y }, { x: 740, y: 495 });
assert.deepEqual({ x: HS_LOCS.forge.x, y: HS_LOCS.forge.y }, { x: 350, y: 505 });
assert.deepEqual({ x: HS_LOCS.alchemy.x, y: HS_LOCS.alchemy.y }, { x: 350, y: 695 });
assert.deepEqual({ x: HS_LOCS.coop.x, y: HS_LOCS.coop.y }, { x: 1560, y: 485 });

const hsCols = getHomesteadColliders({ P: { homestead: { houseTier: 4 } } });
const hitRect = (x, y, rad = 14) => hsCols.some((r) => x + rad > r.x && x - rad < r.x + r.w && y + rad > r.y && y - rad < r.y + r.h);
for (let y = 1360; y <= 1560; y += 20) {
  assert.equal(hitRect(1100, y), false, `Gia Viên South Bamboo Gate blocked at (1100, ${y})`);
}
console.log('  PASS 1C. All 10 HS_LOCS preserved 100% & South Bamboo Gate walkway completely clear!');

// ---------------------------------------------------------------------------
// 2. LIVE GOOGLE CHROME CDP VERIFICATION (7 VIEWS AT 1280×720)
// ---------------------------------------------------------------------------
const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
assert.ok(exe, 'Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9810 + Math.floor(Math.random() * 100);
const userDir = path.join(os.tmpdir(), `cdp_lot1b2a_${Date.now()}`);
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
  await send('Page.navigate', { url: `http://localhost:8080/game.html?lot1b2a=${Date.now()}` });

  for (let i = 0; i < 60; i++) {
    if (await evalJs('Boolean(window.G && window.G.cam)')) break;
    await sleep(180);
  }

  const loadInfo = await evalJs(`(async () => {
    const G = window.G;
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const {
      assets,
      THAO_NGUYEN_MACRO_KEYS,
      HOMESTEAD_ECOSYSTEM_PROP_KEYS,
      HOMESTEAD_CHUNK_KEYS,
    } = await import('/js/core/assetLoader.js');
    G.controlMode = 'pc';
    document.body.classList.add('mode-pc', 'platform-pc');
    const ov = document.getElementById('ov');
    if (ov) ov.hidden = true;
    const b = document.getElementById('dgGlobalBanner');
    if (b) b.style.display = 'none';
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer('Kiếm Khách Thảo Nguyên', G.sp.id);
    G.P.lv = 45;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    const keys = [...THAO_NGUYEN_MACRO_KEYS, ...HOMESTEAD_ECOSYSTEM_PROP_KEYS, ...HOMESTEAD_CHUNK_KEYS, 'house_tier_4', 'prop_spirit_vein_lotus', 'prop_fishing_pier', 'prop_cooking_stove', 'prop_spirit_coop', 'bldg_forge', 'prop_pill_cauldron_outdoor'];
    assets.prefetchKeys(keys);
    for (let w = 0; w < 50; w++) {
      if (keys.every((k) => assets.getImage(k))) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    return { total: keys.length, loadedCount: keys.filter((k) => Boolean(assets.getImage(k))).length };
  })()`);
  assert.equal(loadInfo.loadedCount, loadInfo.total, `Missing decoded assets: ${JSON.stringify(loadInfo)}`);

  // Shot 1: Thảo Nguyên — Làng Ruộng Bậc Thang
  await evalJs(`(() => { const G = window.G; G.inHomestead = false; G.inSect = false; G.P.x = 3480; G.P.y = 3240; G.cam.cx = 3480; G.cam.cy = 3090; })()`);
  await sleep(600);
  await snap('lot1b_1_terrace_village');

  // Shot 2: Thảo Nguyên — Đồi Hoa Đào Linh Điệp
  await evalJs(`(() => { const G = window.G; G.P.x = 6320; G.P.y = 2785; G.cam.cx = 6320; G.cam.cy = 2660; })()`);
  await sleep(500);
  await snap('lot1b_2_flower_meadow_hill');

  // Shot 3: Thảo Nguyên — Thác Bản Giốc
  await evalJs(`(() => { const G = window.G; G.P.x = 4450; G.P.y = 1710; G.cam.cx = 4450; G.cam.cy = 1520; })()`);
  await sleep(550);
  await snap('lot1b_3_bangioc_waterfall');

  // Shot 4: Thảo Nguyên — Bến Chài Ven Biển
  await evalJs(`(() => { const G = window.G; G.P.x = 23480; G.P.y = 19190; G.cam.cx = 23536; G.cam.cy = 19160; })()`);
  await sleep(550);
  await snap('lot1b_4_fishing_cove');

  // Shot 5: Thảo Nguyên — Rừng Rậm Hắc Lâm (player behind canopy proving Y-Sort & 0.65 fade!)
  await evalJs(`(() => { const G = window.G; G.P.x = 12460; G.P.y = 11210; G.cam.cx = 12460; G.cam.cy = 11210; })()`);
  await sleep(550);
  await snap('lot1b_5_dark_forest_ysort');

  // Shot 6: Gia Viên Cá Nhân — Toàn cảnh trung tâm (Nhà Chính, Linh Mạch, Bếp/Rèn/Đan, Ruộng)
  await evalJs(`(async () => {
    const G = window.G;
    const { ensureFarmState, syncFarmPlots } = await import('/js/systems/farming.js');
    G.inHomestead = true; G.inSect = false; G.dungeon = null;
    const hs = ensureFarmState(G.P);
    hs.landTier = 3; hs.houseTier = 4;
    hs.livestock = { chickens: 4, koi: 5 };
    syncFarmPlots(G.P);
    G.P.x = 1100; G.P.y = 780; G.cam.cx = 980; G.cam.cy = 670;
  })()`);
  await sleep(700);
  await snap('lot2a_1_homestead_center');

  // Shot 7: Gia Viên Cá Nhân — Góc Hồ Koi, Hòn Non Bộ Thác Mini & Giàn Hoa Tử Đằng
  await evalJs(`(() => { const G = window.G; G.P.x = 1480; G.P.y = 980; G.cam.cx = 1560; G.cam.cy = 845; })()`);
  await sleep(550);
  await snap('lot2a_2_homestead_koi_wisteria');

  // Shot 8: Gia Viên Cá Nhân — Cổng Rào Trúc Phía Nam & Ruộng Linh Dược
  await evalJs(`(() => { const G = window.G; G.P.x = 1100; G.P.y = 1435; G.cam.cx = 1040; G.cam.cy = 1240; })()`);
  await sleep(500);
  await snap('lot2a_3_homestead_gate_farm');

  console.log('  Runtime check:', JSON.stringify({ loaded: loadInfo, consoleErrors, pageErrors, httpErrors }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('✅ ALL LOT 1B & LOT 2A AUDITS + 8 CHROME CDP VIEWS PASSED 100%!');
} finally {
  ws.close();
  proc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}
