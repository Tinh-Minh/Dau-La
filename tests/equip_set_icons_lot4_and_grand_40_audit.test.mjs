// ============================================================================
// LOT 4 & GRAND 40/40 EQUIPMENT SET ICONS AUDIT + CHROME CDP (`SET_01` -> `SET_40`)
// Verifies:
//   1. Strict Zero Side-Effect Isolation (`git diff --name-only main` -> 0 forbidden files)
//   2. GRAND 40/40 SETS × 12 SLOTS = 480/480 REAL PNGs (128x128 RGBA, 4/4 corners alpha===0,
//      non-empty coverage, 480 unique icon paths, 0 shared paths, 0 legacy/SVG fallback!)
//   3. 40/40 unique set names + 480/480 canonical `[Tiền tố món] + [Tên Bộ]` names + 0 abbreviations
//   4. Real Google Chrome CDP: 4 real screenshots showing SET_31, SET_35, SET_40 + SET_01/SET_21
//      comparison, Bag scrollTop lock (0px jump), 0 Console / 0 Page / 0 HTTP 404!
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync, spawn } from 'node:child_process';

import {
  EQUIPMENT_SETS_40,
  EQUIPMENT_SET_BY_ID,
  SET_SLOT_PREFIXES,
  buildSetItemName,
} from '../js/data/equipmentSets40.js';
import { makeSetItem } from '../js/config/items.js';
import {
  SET_ICON_SLOTS,
  LOT1_PNG_SET_IDS,
  LOT2_PNG_SET_IDS,
  LOT3_PNG_SET_IDS,
  LOT4_PNG_SET_IDS,
  REAL_PNG_SET_IDS,
  hasRealSetIconPng,
  getSetIconPath,
  getEquipmentItemIconSrc,
} from '../js/render/equipmentSetIcons.js';

const ROOT = path.resolve(process.cwd());
const TARGET_URL = process.env.TEST_GAME_URL || 'http://localhost:8080/game.html';
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('=== GRAND 40/40 AUDIT: SET_01..SET_40 (480/480 REAL PNGs) + CHROME CDP ===');

// 1. Strict Lot 4 Isolation Check vs main
{
  const branch = execSync('git branch --show-current', { encoding: 'utf8' }).trim();
  if (branch !== 'main') {
    const changed = execSync('git diff --name-only main', { encoding: 'utf8' })
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const FORBIDDEN = [
      /^assets\/sprites\/items\/sets\/set_0[1-9]\//,
      /^assets\/sprites\/items\/sets\/set_1[0-9]\//,
      /^assets\/sprites\/items\/sets\/set_2[0-9]\//,
      /^assets\/sprites\/items\/sets\/set_30\//,
      /^assets\/sprites\/characters\//,
      /^assets\/sprites\/vfx\//,
      /^database\//,
      /^css\//,
      /^js\/data\/equipmentSets40\.js$/,
      /^js\/config\/factions\.js$/,
      /^js\/config\/balanceConstants\.js$/,
      /^js\/entities\/player\.js$/,
      /^js\/render\/hud\.js$/,
      /^js\/render\/skillVfx/,
      /characterAppearanceRegistry\.js$/,
      /spriteNormalizer\.js$/,
      /hero8DirRenderer\.js$/,
      /unifiedCharacterRenderer\.js$/,
      /mountAnimator\.js$/,
      /assetLoader\.js$/,
      /skillMechanicsEngine\.js$/,
      /serverDungeonSync\.js$/,
      /dungeonEngine\.js$/,
      /arena\.js$/,
      /tribulation\.js$/,
      /currencyStore\.js$/,
      /companion.*\.js$/,
    ];
    for (const f of changed) {
      for (const rx of FORBIDDEN) {
        assert.equal(rx.test(f), false, `FORBIDDEN FILE MODIFIED vs main: ${f}`);
      }
    }
    console.log(`  PASS: Isolation Check (${changed.length} files vs main, 0 forbidden files touched)`);
  }
}

// Helper: decode PNG dimensions, RGBA colorType, 4 corners alpha === 0 & non-empty coverage
function readPngAudit(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not PNG: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  assert.equal(bitDepth, 8);
  assert.equal(colorType, 6, `Must be RGBA: ${filePath}`);

  const idatParts = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IDAT') idatParts.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = width * 4;
  const recon = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  let opaquePixels = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + x];
      const a = x >= 4 ? recon[outStart + x - 4] : 0;
      const b = y > 0 ? recon[outStart - stride + x] : 0;
      const c = (x >= 4 && y > 0) ? recon[outStart - stride + x - 4] : 0;
      let r = val;
      if (f === 1) r = (val + a) & 255;
      else if (f === 2) r = (val + b) & 255;
      else if (f === 3) r = (val + ((a + b) >> 1)) & 255;
      else if (f === 4) r = (val + paeth(a, b, c)) & 255;
      recon[outStart + x] = r;
      if ((x & 3) === 3 && r > 20) opaquePixels++;
    }
  }
  const alphaAt = (x, y) => recon[y * stride + x * 4 + 3];
  return {
    width,
    height,
    corners: [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)],
    coveragePct: (opaquePixels / (width * height)) * 100,
  };
}

// 2. GRAND AUDIT: Verify ALL 40/40 SETS × 12 SLOTS = 480/480 REAL PNGs + 40 UNIQUE NAMES
{
  assert.equal(EQUIPMENT_SETS_40.length, 40, 'Must have exactly 40 sets');
  assert.equal(LOT1_PNG_SET_IDS.size, 10);
  assert.equal(LOT2_PNG_SET_IDS.size, 10);
  assert.equal(LOT3_PNG_SET_IDS.size, 10);
  assert.equal(LOT4_PNG_SET_IDS.size, 10);
  assert.equal(REAL_PNG_SET_IDS.size, 40, 'ALL 40/40 sets must be registered as real PNGs');

  const uniqueSetNames = new Set();
  const uniqueItemNames = new Set();
  const allPaths = new Set();
  let minCov = 100, maxCov = 0;

  for (let n = 1; n <= 40; n++) {
    const setId = `SET_${String(n).padStart(2, '0')}`;
    const def = EQUIPMENT_SET_BY_ID[setId];
    assert.ok(def, `Missing set def ${setId}`);
    assert.equal(uniqueSetNames.has(def.name), false, `Duplicate set name: ${def.name}`);
    uniqueSetNames.add(def.name);
    assert.equal(hasRealSetIconPng(setId), true, `${setId} must be registered as real PNG`);

    for (const slot of SET_ICON_SLOTS) {
      const rel = getSetIconPath(setId, slot);
      assert.equal(allPaths.has(rel), false, `Shared icon path detected: ${rel}`);
      allPaths.add(rel);

      const piece = makeSetItem(setId, slot);
      const resolvedSrc = getEquipmentItemIconSrc(piece);
      assert.equal(resolvedSrc, rel, `Must return real PNG (not fallback) for ${setId}/${slot}`);
      assert.equal(resolvedSrc.startsWith('data:'), false, `SVG fallback forbidden for ${setId}/${slot}`);

      const expectedName = `${SET_SLOT_PREFIXES[slot]} ${def.name}`;
      assert.equal(piece.n, expectedName, `Canonical naming broken for ${setId}/${slot}`);
      assert.equal(buildSetItemName(setId, slot), expectedName);
      assert.equal(uniqueItemNames.has(expectedName), false, `Duplicate item name: ${expectedName}`);
      uniqueItemNames.add(expectedName);

      const abs = path.join(ROOT, rel);
      assert.equal(fs.existsSync(abs), true, `Missing PNG: ${rel}`);
      const info = readPngAudit(abs);
      assert.equal(info.width, 128, `Width !== 128 on ${rel}`);
      assert.equal(info.height, 128, `Height !== 128 on ${rel}`);
      assert.deepEqual(info.corners, [0, 0, 0, 0], `Non-transparent corner on ${rel}`);
      assert.ok(info.coveragePct >= 4.0 && info.coveragePct <= 85, `Unexpected coverage ${info.coveragePct.toFixed(1)}% on ${rel}`);
      if (info.coveragePct < minCov) minCov = info.coveragePct;
      if (info.coveragePct > maxCov) maxCov = info.coveragePct;
    }
  }
  assert.equal(uniqueSetNames.size, 40);
  assert.equal(uniqueItemNames.size, 480);
  assert.equal(allPaths.size, 480);
  console.log(
    `  PASS: GRAND 40/40 SETS VERIFIED — 40 unique set names, 480 unique item names, ` +
    `480/480 RGBA 128x128 PNGs (4/4 corners alpha===0, coverage ${minCov.toFixed(1)}%..${maxCov.toFixed(1)}%, 0 fallbacks!)`
  );
}

// 3. Real Google Chrome CDP verification + 4 real screenshots
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge not found');
}

async function createCdpSession(exe) {
  const port = 9895 + Math.floor(Math.random() * 90);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-lot4-grand40-'));
  const proc = spawn(exe, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--window-size=1280,720',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Failed to get Chrome CDP wsUrl');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 1;
  const pending = new Map();
  const consoleErrors = [], pageErrors = [], badHttp = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
    } else if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') {
      const txt = m.params.message.text || '';
      if (!txt.includes('WebSocket')) consoleErrors.push(txt);
    } else if (m.method === 'Network.responseReceived') {
      const resp = m.params?.response;
      if (resp && resp.url && resp.status >= 400 && !resp.url.includes('favicon')) {
        badHttp.push(`${resp.status} ${resp.url}`);
      }
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const cid = id++;
    pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id: cid, method, params }));
  });

  await send('Page.enable'); await send('Runtime.enable'); await send('Console.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r?.result?.value;
  };
  const snap = async (filename) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`  📸 Saved: ${filename} (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
  };
  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };
  return { send, evalJs, snap, close, consoleErrors, pageErrors, badHttp };
}

(async () => {
  const exe = findChrome();
  const cdp = await createCdpSession(exe);
  try {
    console.log(`=== CHROME CDP GRAND 40/40 VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_lot4_grand40=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      if (await cdp.evalJs('Boolean(window.G && window.G.cam)')) break;
      await sleep(180);
    }

    // Shot 1: Equip SET_40 (Thiên Đạo Pháp Thân - Ultimate!) + SET_31, SET_35, SET_38, SET_01 in Bag
    const check1 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { makeSetItem, EQUIP_SLOTS } = await import('/js/config/items.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');

      G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
      G.P = createPlayer('Đợt 4 Grand QA', G.sp.id);
      G.P.lv = 112; G.P.factionId = G.sp.id; G.P.gold = 988; G.P.spiritCrystal = 88;
      G.P.bag = []; G.P.warehouse = [];
      for (const s of EQUIP_SLOTS) G.P.eq[s] = makeSetItem('SET_40', s);
      for (const sid of ['SET_31', 'SET_35', 'SET_38', 'SET_01']) {
        for (const s of EQUIP_SLOTS) G.P.bag.push(makeSetItem(sid, s));
      }
      ensureSkillLoadout(G); recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.controlMode = 'pc'; document.body.classList.add('mode-pc'); document.body.classList.remove('mode-mobile');
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;

      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-eq-slot img, .jx-bag-cell img'))
        .filter((img) => (img.getAttribute('src') || '').includes('assets/sprites/items/sets/'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      return { renderedSetImgs: imgs.length, brokenCount: broken.length };
    })()`);
    console.log('  1) Bag SET_40 equipped + SET_31/35/38/01:', JSON.stringify(check1));
    assert.equal(check1.renderedSetImgs, 60);
    assert.equal(check1.brokenCount, 0);
    await cdp.snap('lot4_shot1_bag_set40_eq_set31_35_38_01.png');

    // Shot 2: Scroll bag to bottom -> click SET_38 (Vũ Khí Vạn Pháp Quy Tông) -> verify scrollTop lock + popover
    const scrollCheck = await cdp.evalJs(`(async () => {
      const scroller = document.querySelector('.jx-grid-scroll');
      const maxS = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = Math.min(maxS, 380);
      await new Promise((r) => setTimeout(r, 60));
      const before = scroller.scrollTop;
      document.querySelector('[data-bagidx="25"]')?.click(); // Vũ Khí Vạn Pháp Quy Tông
      await new Promise((r) => setTimeout(r, 120));
      const after = scroller.scrollTop;
      const popTxt = document.querySelector('.jx-item-popover')?.innerText || '';
      return { before, after, delta: Math.abs(after - before), hasTitle: popTxt.includes('Vũ Khí Vạn Pháp Quy Tông') };
    })()`);
    console.log('  2) Bottom scroll click SET_38:', JSON.stringify(scrollCheck));
    assert.ok(scrollCheck.delta <= 2, `ScrollTop must NOT jump (delta=${scrollCheck.delta})`);
    assert.equal(scrollCheck.hasTitle, true);
    await cdp.snap('lot4_shot2_bag_scrolled_set38_popover.png');

    // Shot 3: Equip SET_36 (Hồng Mông Tạo Hóa) + SET_32, 33, 34, 37, 39 in Bag
    const check3 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { makeSetItem, EQUIP_SLOTS } = await import('/js/config/items.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      for (const s of EQUIP_SLOTS) G.P.eq[s] = makeSetItem('SET_36', s);
      G.P.bag = [];
      for (const sid of ['SET_32', 'SET_33', 'SET_34', 'SET_37', 'SET_39']) {
        for (const s of EQUIP_SLOTS.slice(0, 6)) G.P.bag.push(makeSetItem(sid, s));
      }
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-eq-slot img, .jx-bag-cell img'))
        .filter((img) => (img.getAttribute('src') || '').includes('assets/sprites/items/sets/'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      return { renderedSetImgs: imgs.length, brokenCount: broken.length };
    })()`);
    console.log('  3) Bag SET_36 equipped + SET_32/33/34/37/39:', JSON.stringify(check3));
    assert.equal(check3.renderedSetImgs, 42);
    assert.equal(check3.brokenCount, 0);
    await cdp.snap('lot4_shot3_bag_set36_eq_set32_33_34_37_39.png');

    // Shot 4: Cross-Lot Grand Comparison — Equip SET_39 (Chiến Thần Phá Giới) + Weapons from ALL 40 SETS (SET_01..SET_40!) in Bag!
    const check4 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { makeSetItem, EQUIP_SLOTS } = await import('/js/config/items.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      for (const s of EQUIP_SLOTS) G.P.eq[s] = makeSetItem('SET_39', s);
      G.P.bag = [];
      for (let n = 1; n <= 40; n++) {
        const sid = 'SET_' + String(n).padStart(2, '0');
        G.P.bag.push(makeSetItem(sid, 'weapon'));
      }
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-eq-slot img, .jx-bag-cell img'))
        .filter((img) => (img.getAttribute('src') || '').includes('assets/sprites/items/sets/'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      const uniqueSrcs = new Set(imgs.map((i) => i.getAttribute('src')));
      return { renderedSetImgs: imgs.length, uniqueSrcs: uniqueSrcs.size, brokenCount: broken.length };
    })()`);
    console.log('  4) Cross-Lot ALL 40 Weapons (SET_01..SET_40) + SET_39 equipped:', JSON.stringify(check4));
    assert.equal(check4.renderedSetImgs, 52);
    assert.equal(check4.brokenCount, 0);
    assert.equal(check4.uniqueSrcs, 51, '12 SET_39 slots + 40 distinct weapons (SET_39 weapon shared once = 51 unique)');
    await cdp.snap('lot4_shot4_grand40_all_40_set_weapons_showcase.png');

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join('; ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join('; ')}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP 4xx/5xx: ${cdp.badHttp.join('; ')}`);
    console.log('\nGRAND 40/40 AUDIT (480/480 REAL PNGs + 4 CHROME CDP SCREENSHOTS + 0 ERRORS): PASS 100%!');
  } finally {
    cdp.close();
  }
})();
