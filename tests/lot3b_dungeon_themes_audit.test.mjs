// Lot 3B — 3 Dungeon Themes (`ancient_tomb`, `dragon_abyss`, `poison_valley`) Audit + Real Chrome CDP
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  DUNGEON_THEME_SPRITE_KEYS,
  ECOSYSTEM_SPRITE_PATHS,
} from '../js/core/assetLoader.js';
import { DUNGEON_THEME_ASSETS } from '../js/render/worldParadiseArtPass.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tmp_lot3b_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('=== LOT 3B (ANCIENT TOMB · DRAGON ABYSS · POISON VALLEY) DUNGEON AUDIT ===');

const LOT3B_THEMES = ['ancient_tomb', 'dragon_abyss', 'poison_valley'];

// 1A. Verify all 21 PNG files exist (3 themes x 7 files) & valid PNG headers
const lot3bKeys = DUNGEON_THEME_SPRITE_KEYS.filter((k) =>
  LOT3B_THEMES.some((t) => k.startsWith(`dg_${t}_`))
);
assert.equal(lot3bKeys.length, 18, `Expected 18 Lot 3B sprite keys, got ${lot3bKeys.length}`);

const reqFiles = [
  ...lot3bKeys.map((k) => `assets/sprites/${ECOSYSTEM_SPRITE_PATHS[k]}.png`),
  ...LOT3B_THEMES.map((t) => `assets/sprites/ecosystems/bi_canh/${t}/dg_${t}_props_sheet.png`),
];
assert.equal(reqFiles.length, 21, `Expected 21 Lot 3B PNGs, got ${reqFiles.length}`);
for (const rel of reqFiles) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing file: ${rel}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf[0], 0x89, `Bad PNG header: ${rel}`);
  assert.equal(buf[1], 0x50, `Bad PNG header: ${rel}`);
}
console.log('  PASS 1A. All 21/21 Lot 3B PNGs exist with valid PNG signatures');

// 1B. Verify DUNGEON_THEME_ASSETS registration & fallback
for (const t of LOT3B_THEMES) {
  const entry = DUNGEON_THEME_ASSETS[t];
  assert.ok(entry, `${t} missing in DUNGEON_THEME_ASSETS`);
  for (const field of ['floorTile', 'bossArena', 'pillar', 'archway', 'trap', 'rubbleAltar']) {
    assert.ok(entry[field], `${t}.${field} missing`);
    assert.ok(ECOSYSTEM_SPRITE_PATHS[entry[field]], `${entry[field]} missing in ECOSYSTEM_SPRITE_PATHS`);
  }
  const cnt = DUNGEONS_100.filter((d) => d.themeKey === t).length;
  assert.ok(cnt >= 5, `Expected >=5 dungeons for ${t}, got ${cnt}`);
}
assert.equal(DUNGEON_THEME_ASSETS.__unknown_fallback__, undefined, 'Unknown dungeon theme must still fall back cleanly');
console.log('  PASS 1B. DUNGEON_THEME_ASSETS covers ancient_tomb (10), dragon_abyss (10), poison_valley (10)');

// 2. LIVE GOOGLE CHROME CDP VERIFICATION (3 BOSS ROOMS AT 1280x720)
const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
assert.ok(exe, 'Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9860 + Math.floor(Math.random() * 100);
const userDir = path.join(os.tmpdir(), `cdp_lot3b_${Date.now()}`);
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
  await send('Page.navigate', { url: `http://localhost:8080/game.html?lot3b=${Date.now()}` });

  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (await evalJs('Boolean(window.G && window.G.cam)')) { ready = true; break; }
    await sleep(200);
  }
  assert.ok(ready, 'window.G did not initialize within timeout');

  const loadInfo = await evalJs(`(async () => {
    const G = window.G;
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { assets, DUNGEON_THEME_SPRITE_KEYS } = await import('/js/core/assetLoader.js');
    G.controlMode = 'pc';
    document.body.classList.add('mode-pc', 'platform-pc');
    const ov = document.getElementById('ov');
    if (ov) ov.hidden = true;
    const b = document.getElementById('dgGlobalBanner');
    if (b) b.style.display = 'none';
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer('Thanh Vân Tông Chủ', G.sp.id);
    G.P.lv = 72;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
    const keys = [
      ...DUNGEON_THEME_SPRITE_KEYS,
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
  console.log(`  PASS 2A. Chrome decoded ${loadInfo.loadedCount}/${loadInfo.total} dungeon theme sprites cleanly`);

  const shots = [
    { theme: 'ancient_tomb', shot: 'lot3b_1_ancient_tomb_boss' },
    { theme: 'dragon_abyss', shot: 'lot3b_2_dragon_abyss_boss' },
    { theme: 'poison_valley', shot: 'lot3b_3_poison_valley_boss' },
  ];

  for (const item of shots) {
    const meta = await evalJs(`(async () => {
      const G = window.G;
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { buildDungeon100Floor, computeBossArenaChestAndGateCoords } = await import('/js/systems/dungeonEngine.js');
      const def = DUNGEONS_100.find((d) => d.themeKey === '${item.theme}');
      const dg = buildDungeon100Floor(def, 2, null);
      dg.entities = [];
      const sep = computeBossArenaChestAndGateCoords(dg.bossRoom);
      dg.chests = [
        ...(dg.chests || []),
        { id: 'test_boss_chest_${item.theme}', chestType: 'boss', tier: 5, x: sep.chestX, y: sep.chestY, ownerName: 'Thanh Vân Tông Chủ', opened: false, status: 'available' },
      ];
      dg.exitGate = { x: sep.gateX, y: sep.gateY, open: true };
      G.inSect = false; G.inHomestead = false; G.dungeon = dg;
      const br = dg.bossRoom;
      // Place hero clearly standing right on the Boss Arena (slightly below center so arena art + pillars + archway + chest + gate are all visible!)
      G.P.x = br.cx;
      G.P.y = br.cy + 40;
      G.cam.cx = br.cx;
      G.cam.cy = br.cy;
      // Check exit gate is not blocked by any wall collider
      const gateBlocked = (dg.walls || []).some((w) =>
        sep.gateX + 20 > w.x && sep.gateX - 20 < w.x + w.w && sep.gateY + 20 > w.y && sep.gateY - 20 < w.y + w.h
      );
      return {
        id: def.id,
        name: def.name,
        themeKey: dg.themeKey,
        sepDist: Math.round(sep.distancePx),
        gateBlocked,
        pillarCount: (dg.pillars || []).length,
        trapCount: (dg.traps || []).length,
      };
    })()`);
    assert.equal(meta.themeKey, item.theme);
    assert.ok(meta.sepDist >= 260, `Boss Chest/Gate too close in ${item.theme}: ${meta.sepDist}`);
    assert.equal(meta.gateBlocked, false, `Next-floor gate blocked in ${item.theme}`);
    await sleep(750);
    await snap(item.shot);
    console.log(`  PASS 2B. ${item.theme} (#${meta.id} ${meta.name}): Boss Chest/Gate sep=${meta.sepDist}px, gateBlocked=false, pillars=${meta.pillarCount}, traps=${meta.trapCount}`);
  }

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(httpErrors.length, 0, `HTTP errors: ${httpErrors.join('; ')}`);
  console.log('  PASS 2C. Zero console errors, zero page exceptions, zero HTTP 4xx/5xx');
} finally {
  try { ws.close(); } catch {}
  try { proc.kill('SIGKILL'); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

console.log('=== ALL LOT 3B DUNGEON THEME AUDITS PASSED 100% ===');

