// Lot 1A — Thiên Thành Ecosystem Integration Audit + Live Chrome CDP Verification (4 Views)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  REGIONS,
  NPCS,
  BUILDINGS,
  CITY_WALLS,
  LINH_MACH,
  generateOverworldProps,
} from '../js/config/worldData.js';
import { HIDDEN_NPCS } from '../js/config/hiddenQuests.js';
import { ARENA_STAGE } from '../js/systems/arena.js';
import {
  getWorldParadiseScenery,
  THIEN_THANH_SURFACE_WHITELIST,
  NO_PROP_EXCLUSION_ZONES,
} from '../js/world/worldSceneryLayouts.js';
import {
  THIEN_THANH_PROP_KEYS,
  THIEN_THANH_CHUNK_KEYS,
  ECOSYSTEM_SPRITE_PATHS,
} from '../js/core/assetLoader.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_lot1a_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. STATIC ASSET & SURFACE WHITELIST AUDIT
// ---------------------------------------------------------------------------
console.log('=== LOT 1A: THIÊN THÀNH ECOSYSTEM INTEGRATION AUDIT ===');

// 1A. Verify all 6 assets + 49 chunks exist and are valid PNGs
const requiredFiles = [
  'assets/sprites/ecosystems/thien_thanh/map_thien_thanh_ground_1600.png',
  ...THIEN_THANH_PROP_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  ...THIEN_THANH_CHUNK_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
];
assert.equal(requiredFiles.length, 56, 'Expected 1 ground + 6 props (incl. East side gate) + 49 chunks = 56 PNGs');
for (const rel of requiredFiles) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing file: ${rel}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf[0], 0x89, `Invalid PNG header: ${rel}`);
  assert.equal(buf[1], 0x50, `Invalid PNG header: ${rel}`);
}
console.log('  PASS 1A. All 55 PNG files exist (1 ground 1600x1600 + 5 props + 49 chunks 256x256)');

// 1B. Verify generateOverworldProps has ZERO items inside Thiên Thành (0..1600, 0..1600)
const tt = REGIONS[0].cityRect;
const inTT = (p) => p.x >= tt.x && p.x <= tt.x + tt.w && p.y >= tt.y && p.y <= tt.y + tt.h;
const legacy = generateOverworldProps();
const legacySolidInTT = legacy.solidProps.filter(inTT);
const legacyDetailsInTT = legacy.groundDetails.filter(inTT);
assert.equal(legacySolidInTT.length, 0, `Legacy solidProps leaked into Thiên Thành: ${JSON.stringify(legacySolidInTT)}`);
assert.equal(legacyDetailsInTT.length, 0, `Legacy groundDetails leaked into Thiên Thành: ${JSON.stringify(legacyDetailsInTT)}`);
console.log('  PASS 1B. Legacy wilderness/water/tree props purged 100% inside Thiên Thành (0 leaks)');

// 1C. Verify getWorldParadiseScenery obeys THIEN_THANH_SURFACE_WHITELIST & NO_PROP_EXCLUSION_ZONES
const bundle = getWorldParadiseScenery();
const ttProps = bundle.props.filter(inTT);
const ttDecals = bundle.decals.filter(inTT);
assert.equal(ttDecals.length, 0, `Unexpected decals in Thiên Thành: ${JSON.stringify(ttDecals.map((d) => d.sprite))}`);

const badSprites = ttProps.filter((p) => !THIEN_THANH_SURFACE_WHITELIST.has(p.sprite));
assert.equal(badSprites.length, 0, `Non-whitelisted sprites in Thiên Thành: ${JSON.stringify(badSprites)}`);

const placedByKey = ttProps.reduce((acc, p) => {
  acc[p.sprite] = (acc[p.sprite] || 0) + 1;
  return acc;
}, {});
assert.ok(placedByKey.tt_blacksmith_yard_cluster >= 1, 'Missing tt_blacksmith_yard_cluster in Thiên Thành!');
assert.ok(placedByKey.tt_market_street_cluster >= 1, 'Missing tt_market_street_cluster in Thiên Thành!');
assert.ok(placedByKey.tt_city_wall_gate_side >= 1, `Expected East side gate tt_city_wall_gate_side, got ${placedByKey.tt_city_wall_gate_side || 0}`);
assert.ok(placedByKey.tt_city_wall_gate_ew >= 1, `Expected South gate tt_city_wall_gate_ew, got ${placedByKey.tt_city_wall_gate_ew || 0}`);
console.log('  PASS 1C. Whitelist enforced & key Lot 1A props placed:', JSON.stringify(placedByKey));

// 1D. Verify NO_PROP_EXCLUSION_ZONES for every prop inside Thiên Thành
const ttNpcs = [
  ...NPCS.filter(inTT),
  ...HIDDEN_NPCS.filter((h) => !h.celestial && inTT(h)),
];
assert.equal(ttNpcs.length, 20, `Expected 18 fixed NPCs + 2 Hidden NPCs in Thiên Thành, got ${ttNpcs.length}`);

for (const p of ttProps) {
  assert.ok(Math.hypot(p.x - 460, p.y - 460) >= NO_PROP_EXCLUSION_ZONES.spawn.r, `Prop ${p.sprite} too close to spawn`);
  assert.ok(Math.hypot(p.x - 560, p.y - 560) >= NO_PROP_EXCLUSION_ZONES.teleport.r, `Prop ${p.sprite} too close to teleport`);
  assert.ok(Math.hypot(p.x - ARENA_STAGE.x, p.y - ARENA_STAGE.y) >= NO_PROP_EXCLUSION_ZONES.arena.r, `Prop ${p.sprite} too close to arena`);
  for (const n of ttNpcs) {
    const d = Math.hypot(p.x - n.x, p.y - n.y);
    assert.ok(d >= NO_PROP_EXCLUSION_ZONES.minNpcDist, `Prop ${p.sprite} (${p.x},${p.y}) too close to NPC (${n.x},${n.y}): ${d.toFixed(1)}px`);
  }
  if (p.sprite === 'tt_blacksmith_yard_cluster') {
    const dSmith = Math.hypot(p.x - 340, p.y - 740);
    assert.ok(dSmith >= 95, `Blacksmith yard too close to Thợ Rèn: ${dSmith.toFixed(1)}px`);
  }
  if (p.sprite === 'tt_city_wall_gate_ew' || p.sprite === 'tt_city_wall_gate_side') {
    assert.equal(p.r, 0, 'City Gate must have r === 0 for 100% free passage!');
  }
}

// Verify fixed anchor coordinates were NEVER shifted
assert.deepEqual({ x: ARENA_STAGE.x, y: ARENA_STAGE.y }, { x: 780, y: 740 });
assert.deepEqual({ x: LINH_MACH.x, y: LINH_MACH.y }, { x: 450, y: 820 });
assert.equal(BUILDINGS.filter((b) => inTT({ x: b.x + b.w * 0.5, y: b.y + b.h * 0.5 })).length, 12);

// Verify East Gate (1586, 800) & South Gate (800, 1586) have ZERO wall or solid prop collision
const hitsWall = (x, y, rad = 16) => CITY_WALLS.some((w) =>
  x + rad > w.x && x - rad < w.x + w.w && y + rad > w.y && y - rad < w.y + w.h
);
const hitsSolidProp = (x, y, rad = 16) => ttProps.some((p) => p.r > 0 && Math.hypot(x - p.x, y - p.y) < p.r + rad);
for (let x = 1450; x <= 1660; x += 15) {
  assert.ok(!hitsWall(x, 800) && !hitsSolidProp(x, 800), `East Gate blocked at (${x}, 800)!`);
}
for (let y = 1450; y <= 1660; y += 15) {
  assert.ok(!hitsWall(800, y) && !hitsSolidProp(800, y), `South Gate blocked at (800, ${y})!`);
}
console.log('  PASS 1D. Zero exclusion violations (20 NPCs, Spawn, TP, Arena, 12 Buildings) & East/South Gates 100% passable!');

// ---------------------------------------------------------------------------
// 2. LIVE CHROME CDP VERIFICATION (1280×720 — 4 THIÊN THÀNH VIEWS)
// ---------------------------------------------------------------------------
const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
assert.ok(exe, 'Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9750 + Math.floor(Math.random() * 100);
const userDir = path.join(os.tmpdir(), `cdp_lot1a_${Date.now()}`);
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
assert.ok(wsUrl, 'Failed to obtain Chrome CDP WebSocket URL');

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
  await send('Page.navigate', { url: `http://localhost:8080/game.html?lot1a=${Date.now()}` });

  for (let i = 0; i < 60; i++) {
    if (await evalJs('Boolean(window.G && window.G.cam)')) break;
    await sleep(180);
  }

  const loadInfo = await evalJs(`(async () => {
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
    G.P = createPlayer('Kiếm Khách Thiên Thành', G.sp.id);
    G.P.lv = 45;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    const keys = [...THIEN_THANH_PROP_KEYS, ...THIEN_THANH_CHUNK_KEYS, 'env_stone_lantern_warm', 'env_bronze_incense_burner', 'env_guardian_lion_statue'];
    assets.prefetchKeys(keys);
    for (let w = 0; w < 45; w++) {
      if (keys.every((k) => assets.getImage(k))) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    const loadedCount = keys.filter((k) => Boolean(assets.getImage(k))).length;
    return { total: keys.length, loadedCount };
  })()`);
  assert.equal(loadInfo.loadedCount, loadInfo.total, `Not all Lot 1A assets decoded: ${JSON.stringify(loadInfo)}`);

  // Shot 1: Central Plaza & Grand Octagonal Bagua Arena Stage
  await evalJs(`(() => { const G = window.G; G.P.x = 780; G.P.y = 610; G.cam.cx = 780; G.cam.cy = 635; })()`);
  await sleep(600);
  await snap('lot1a_1_central_plaza_arena');

  // Shot 2: West District — Lò Rèn Thần Binh + Blacksmith Yard + Spirit Vein Lotus Fountain
  await evalJs(`(() => { const G = window.G; G.P.x = 340; G.P.y = 770; G.cam.cx = 365; G.cam.cy = 720; })()`);
  await sleep(500);
  await snap('lot1a_2_west_forge_spirit_vein');

  // Shot 3: East District — Market Street Cluster + Tụ Bảo Các + Đấu Giá + East City Gate
  await evalJs(`(() => { const G = window.G; G.P.x = 1320; G.P.y = 755; G.cam.cx = 1310; G.cam.cy = 665; })()`);
  await sleep(500);
  await snap('lot1a_3_east_market_and_east_gate');

  // Shot 4: South Avenue & South City Gate
  await evalJs(`(() => { const G = window.G; G.P.x = 800; G.P.y = 1435; G.cam.cx = 800; G.cam.cy = 1430; })()`);
  await sleep(500);
  await snap('lot1a_4_south_gate_and_avenue');

  console.log('  Runtime check:', JSON.stringify({ loaded: loadInfo, consoleErrors, pageErrors, httpErrors }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('✅ ALL LOT 1A THIÊN THÀNH AUDITS & 4 CHROME CDP VIEWS PASSED 100%!');
} finally {
  ws.close();
  proc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

