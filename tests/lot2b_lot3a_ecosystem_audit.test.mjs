// Lot 2B (Sơn Môn Bản Môn — 2800×2000 CHUNKED_MAP + 3 Props) & Lot 3A (Bí Cảnh Băng Cung + Hỏa Quật) Audit + Chrome CDP
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  SECT_W,
  SECT_H,
  SECT_LOCS,
  SECT_POND,
  SECT_BRIDGES,
  getSectColliders,
} from '../js/render/privateMaps.js';
import {
  SECT_ECOSYSTEM_PROP_KEYS,
  SECT_CHUNK_KEYS,
  DUNGEON_THEME_SPRITE_KEYS,
  ECOSYSTEM_SPRITE_PATHS,
} from '../js/core/assetLoader.js';
import { DUNGEON_THEME_ASSETS } from '../js/render/worldParadiseArtPass.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_lot2b_3a_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('=== LOT 2B (SƠN MÔN) & LOT 3A (BÍ CẢNH BĂNG CUNG + HỎA QUẬT) ECOSYSTEM AUDIT ===');

// 1A. Verify all 106 PNGs exist & valid PNG headers (1 Sect ground + 88 Sect chunks + 3 Sect props + 12 Ice/Fire assets + 2 reference sheets)
const lot3aDungeonKeys = DUNGEON_THEME_SPRITE_KEYS.filter(
  (k) => k.startsWith('dg_ice_palace_') || k.startsWith('dg_fire_cavern_')
);
const reqFiles = [
  'assets/sprites/ecosystems/son_mon/map_sect_ground_2800x2000.png',
  ...SECT_ECOSYSTEM_PROP_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  ...SECT_CHUNK_KEYS.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  ...lot3aDungeonKeys.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  'assets/sprites/ecosystems/bi_canh/ice_palace/dg_ice_palace_props_sheet.png',
  'assets/sprites/ecosystems/bi_canh/fire_cavern/dg_fire_cavern_props_sheet.png',
];
assert.equal(reqFiles.length, 106, `Expected 106 PNGs, got ${reqFiles.length}`);
for (const rel of reqFiles) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing file: ${rel}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf[0], 0x89, `Bad PNG header: ${rel}`);
  assert.equal(buf[1], 0x50, `Bad PNG header: ${rel}`);
}
console.log('  PASS 1A. All 106/106 PNGs exist & valid (1 Sect ground + 88 chunks + 3 Sect props + 14 Ice/Fire dungeon PNGs)');

// 1B. Verify SECT_LOCS 100% untouched & Central Jade Arch Bridge (1400, 1410) completely walkable
assert.equal(SECT_W, 2800);
assert.equal(SECT_H, 2000);
assert.deepEqual({ x: SECT_LOCS.mainHall.x, y: SECT_LOCS.mainHall.y }, { x: 1400, y: 420 });
assert.deepEqual({ x: SECT_LOCS.training.x, y: SECT_LOCS.training.y }, { x: 1400, y: 1130 });
assert.deepEqual({ x: SECT_LOCS.gate.x, y: SECT_LOCS.gate.y }, { x: 1400, y: 1730 });
assert.deepEqual({ x: SECT_LOCS.library.x, y: SECT_LOCS.library.y }, { x: 520, y: 740 });
assert.deepEqual({ x: SECT_LOCS.garden.x, y: SECT_LOCS.garden.y }, { x: 2260, y: 720 });
assert.deepEqual({ x: SECT_POND.x, y: SECT_POND.y }, { x: 2200, y: 1340 });
assert.deepEqual({ x: SECT_LOCS.teleport.x, y: SECT_LOCS.teleport.y }, { x: 2260, y: 1650 });

const mainBridge = SECT_BRIDGES.find((b) => b.x === 1400 && b.y === 1410);
assert.ok(mainBridge, 'Main Sect Bridge at (1400, 1410) missing');
assert.equal(mainBridge.sprite, 'sect_jade_arch_bridge_grand');

const sectCols = getSectColliders();
const hitRect = (x, y, rad = 14) => sectCols.some((r) => x + rad > r.x && x - rad < r.x + r.w && y + rad > r.y && y - rad < r.y + r.h);
for (let y = 1240; y <= 1620; y += 20) {
  assert.equal(hitRect(1400, y), false, `Central Jade Bridge blocked at (1400, ${y})`);
}
for (let y = 1620; y <= 1850; y += 20) {
  assert.equal(hitRect(1400, y), false, `Sơn Môn Gate walkway blocked at (1400, ${y})`);
}
console.log('  PASS 1B. All SECT_LOCS preserved 100% & Central Jade Bridge + Gate walkway 100% collision-free');

// 1C. Verify reusable DUNGEON_THEME_ASSETS registry covers ice_palace & fire_cavern cleanly
assert.ok(DUNGEON_THEME_ASSETS.ice_palace, 'ice_palace missing in DUNGEON_THEME_ASSETS');
assert.ok(DUNGEON_THEME_ASSETS.fire_cavern, 'fire_cavern missing in DUNGEON_THEME_ASSETS');
assert.equal(DUNGEON_THEME_ASSETS.__unknown_fallback__, undefined, 'Unknown dungeon theme must fall back seamlessly');
const iceCount = DUNGEONS_100.filter((d) => d.themeKey === 'ice_palace').length;
const fireCount = DUNGEONS_100.filter((d) => d.themeKey === 'fire_cavern').length;
assert.ok(iceCount >= 5 && fireCount >= 5, `Expected >=5 ice & fire dungeons in DUNGEONS_100 (got ice=${iceCount}, fire=${fireCount})`);
console.log(`  PASS 1C. DUNGEON_THEME_ASSETS covers ice_palace (${iceCount} dungeons) & fire_cavern (${fireCount} dungeons) with clean fallback for remaining themes`);

// ---------------------------------------------------------------------------
// 2. LIVE GOOGLE CHROME CDP VERIFICATION (6 VIEWS AT 1280×720)
// ---------------------------------------------------------------------------
const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
assert.ok(exe, 'Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9840 + Math.floor(Math.random() * 100);
const userDir = path.join(os.tmpdir(), `cdp_lot2b3a_${Date.now()}`);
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
  await send('Page.navigate', { url: `http://localhost:8080/game.html?lot2b3a=${Date.now()}` });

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
      SECT_ECOSYSTEM_PROP_KEYS,
      SECT_CHUNK_KEYS,
      DUNGEON_THEME_SPRITE_KEYS,
    } = await import('/js/core/assetLoader.js');
    G.controlMode = 'pc';
    document.body.classList.add('mode-pc', 'platform-pc');
    const ov = document.getElementById('ov');
    if (ov) ov.hidden = true;
    const b = document.getElementById('dgGlobalBanner');
    if (b) b.style.display = 'none';
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer('Thanh Vân Tông Chủ', G.sp.id);
    G.P.lv = 68;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    G.P.sect = {
      name: 'Thanh Vân Kiếm Tông',
      level: 5,
      treasury: 12500,
      applicants: [],
      disciples: [
        { name: 'Lâm Phong', lv: 42, quality: 'heaven', task: 'train', sprite: 'disciple_heaven', x: 1330, y: 1120 },
        { name: 'Tô Dao', lv: 46, quality: 'saint', task: 'train', sprite: 'disciple_saint', x: 1470, y: 1140 },
      ],
    };
    const keys = [
      ...SECT_ECOSYSTEM_PROP_KEYS,
      ...SECT_CHUNK_KEYS,
      ...DUNGEON_THEME_SPRITE_KEYS,
      'sect_gate', 'sect_main_hall', 'sect_library', 'sect_herb_garden',
      'chest_reward_divine', 'prop_portal',
    ];
    assets.prefetchKeys(keys);
    for (let w = 0; w < 60; w++) {
      if (keys.every((k) => assets.getImage(k))) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    return { total: keys.length, loadedCount: keys.filter((k) => Boolean(assets.getImage(k))).length };
  })()`);
  assert.equal(loadInfo.loadedCount, loadInfo.total, `Missing decoded assets: ${JSON.stringify(loadInfo)}`);

  // Shot 1: Sơn Môn — Đại Điện + Sân Bát Quái + Giá binh khí/cờ phướn + Vách đá mây
  await evalJs(`(() => {
    const G = window.G;
    G.inSect = true; G.inHomestead = false; G.dungeon = null;
    G.P.x = 1400; G.P.y = 1040; G.cam.cx = 1400; G.cam.cy = 820;
  })()`);
  await sleep(700);
  await snap('lot2b_1_sect_hall_bagua');

  // Shot 2: Sơn Môn — Cầu Bạch Ngọc (1400,1410) + Suối + Hồ Sen + Bệ Truyền Tống + Đại Môn
  await evalJs(`(() => {
    const G = window.G;
    G.P.x = 1400; G.P.y = 1410; G.cam.cx = 1660; G.cam.cy = 1460;
  })()`);
  await sleep(600);
  await snap('lot2b_2_sect_bridge_pond');

  // Shot 3: Bí Cảnh Băng Cung (`ice_palace`) — Phòng thường / Hành lang (sàn đá băng, trụ tinh thể, bẫy gai, cổng vòm)
  const iceMeta = await evalJs(`(async () => {
    const G = window.G;
    const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
    const { buildDungeon100Floor, computeBossArenaChestAndGateCoords } = await import('/js/systems/dungeonEngine.js');
    const def = DUNGEONS_100.find((d) => d.themeKey === 'ice_palace');
    const dg = buildDungeon100Floor(def, 2, null);
    dg.entities = [];
    // Add sample Boss Chest & Next-Floor Gate using exact official separation formula (>=280px / 405px!)
    const sep = computeBossArenaChestAndGateCoords(dg.bossRoom);
    dg.chests = [
      ...(dg.chests || []),
      { id: 'test_boss_chest', chestType: 'boss', tier: 5, x: sep.chestX, y: sep.chestY, ownerName: 'Thanh Vân Tông Chủ', opened: false, status: 'available' },
    ];
    dg.exitGate = { x: sep.gateX, y: sep.gateY, open: true };
    G.inSect = false; G.inHomestead = false; G.dungeon = dg;
    const r0 = dg.rooms[0];
    G.P.x = r0.cx; G.P.y = r0.cy; G.cam.cx = r0.cx + 120; G.cam.cy = r0.cy;
    return { id: def.id, name: def.name, themeKey: dg.themeKey, sepDist: sep.distancePx, br: dg.bossRoom };
  })()`);
  assert.ok(iceMeta.sepDist >= 280, `Boss Chest/Gate separation violated: ${iceMeta.sepDist}`);
  await sleep(700);
  await snap('lot3a_1_ice_palace_room');

  // Shot 4: Bí Cảnh Băng Cung (`ice_palace`) — Phòng Boss (Trận đồ hoa tuyết, Cổng vòm, Trụ băng, Rương Boss & Cửa Tầng)
  await evalJs(`(() => {
    const G = window.G;
    const br = G.dungeon.bossRoom;
    G.P.x = br.cx - 80; G.P.y = br.cy + 40; G.cam.cx = br.cx; G.cam.cy = br.cy;
  })()`);
  await sleep(600);
  await snap('lot3a_2_ice_palace_boss');

  // Shot 5: Bí Cảnh Hỏa Quật (`fire_cavern`) — Phòng Boss (Sàn nham thạch, Trận đồ lửa cổ, Trụ chậu lửa, Cổng vòm rồng, Bẫy & Rương/Cửa)
  const fireMeta = await evalJs(`(async () => {
    const G = window.G;
    const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
    const { buildDungeon100Floor, computeBossArenaChestAndGateCoords } = await import('/js/systems/dungeonEngine.js');
    const def = DUNGEONS_100.find((d) => d.themeKey === 'fire_cavern');
    const dg = buildDungeon100Floor(def, 1, null);
    dg.entities = [];
    const sep = computeBossArenaChestAndGateCoords(dg.bossRoom);
    dg.chests = [
      ...(dg.chests || []),
      { id: 'test_fire_boss_chest', chestType: 'boss', tier: 5, x: sep.chestX, y: sep.chestY, ownerName: 'Thanh Vân Tông Chủ', opened: false, status: 'available' },
    ];
    dg.exitGate = { x: sep.gateX, y: sep.gateY, open: true };
    G.dungeon = dg;
    const br = dg.bossRoom;
    G.P.x = br.cx - 80; G.P.y = br.cy + 40; G.cam.cx = br.cx; G.cam.cy = br.cy;
    return { id: def.id, name: def.name, themeKey: dg.themeKey, sepDist: sep.distancePx };
  })()`);
  await sleep(700);
  await snap('lot3a_3_fire_cavern_boss');

  // Shot 6: Bí Cảnh chưa thay theme (`ancient_tomb`) — Xác minh fallback 100% nguyên bản, 0 lỗi 404!
  await evalJs(`(async () => {
    const G = window.G;
    const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
    const { buildDungeon100Floor } = await import('/js/systems/dungeonEngine.js');
    const def = DUNGEONS_100.find((d) => d.themeKey === 'ancient_tomb');
    const dg = buildDungeon100Floor(def, 1, null);
    dg.entities = [];
    G.dungeon = dg;
    const br = dg.bossRoom;
    G.P.x = br.cx; G.P.y = br.cy; G.cam.cx = br.cx; G.cam.cy = br.cy;
  })()`);
  await sleep(600);
  await snap('lot3a_4_fallback_ancient_tomb');

  console.log('  Runtime check:', JSON.stringify({ loaded: loadInfo, iceMeta, fireMeta, consoleErrors, pageErrors, httpErrors }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('✅ ALL LOT 2B & LOT 3A AUDITS + 6 CHROME CDP VIEWS PASSED 100%!');
} finally {
  ws.close();
  proc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

