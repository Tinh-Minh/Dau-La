// ============================================================================
// COMPREHENSIVE AUDIT + REAL GOOGLE CHROME CDP VERIFICATION (LOT 1 — v2.16.6)
// Verifies ALL 4 pillars:
//   Test #1: 40/40 Equipment Sets standardized `[Slot Prefix] + [Set Name]`, 0 duplicate set names
//   Test #2: 120/120 PNG icons for SET_01..SET_10 exist, 128x128 RGBA, 4/4 corners alpha===0, 0 shared paths
//   Test #3: Zero abbreviations (`formatSpiritStones`, no KNB/N.Vụ/H.Động/CDR/Th· on DOM popups)
//   Test #4: Real Chrome CDP — Class Creator scrollTop lock across 4 bottom-list clicks + gender toggle,
//            + 4 real Chrome screenshots (Creator, Bag SET_01/SET_05, Profile+Tooltip, PC 1280x720 & Mobile 800x360),
//            + 0 Console / 0 Page / 0 HTTP 404 errors!
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync, spawn } from 'node:child_process';

import {
  EQUIPMENT_SETS_40,
  SET_SLOT_PREFIXES,
  buildSetItemName,
} from '../js/data/equipmentSets40.js';
import {
  EQUIP_SLOTS,
  makeSetItem,
  migrateEquipmentSetNamesAndIconsV1,
} from '../js/config/items.js';
import {
  SET_ICON_SLOTS,
  LOT1_PNG_SET_IDS,
  getSetIconPath,
  getEquipmentItemIconSrc,
} from '../js/render/equipmentSetIcons.js';
import { formatSpiritStones, formatSpiritStonesHud } from '../js/systems/currencyStore.js';

const ROOT = path.resolve(process.cwd());
const TARGET_URL = process.env.TEST_GAME_URL || 'http://localhost:8080/game.html';
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('=== AUDIT: CLASS SCROLL + FULL VIETNAMESE LABELS + 40 SET NAMES + SET_01..10 ICONS ===');

// ----------------------------------------------------------------------------
// ISOLATION CHECK (STRICT ZERO SIDE-EFFECTS VS MAIN)
// ----------------------------------------------------------------------------
{
  const branch = execSync('git branch --show-current', { encoding: 'utf8' }).trim();
  if (branch !== 'main') {
    const changed = execSync('git diff --name-only main', { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const FORBIDDEN = [
      /^assets\/sprites\/characters\//,
      /^assets\/sprites\/vfx\//,
      /^database\//,
      /characterAppearanceRegistry\.js$/,
      /spriteNormalizer\.js$/,
      /hero8DirRenderer\.js$/,
      /unifiedCharacterRenderer\.js$/,
      /mountAnimator\.js$/,
      /skillVfxLot[1-4]\.js$/,
      /skillVfxEngine\.js$/,
      /^js\/config\/factions\.js$/,
      /skillMechanicsEngine\.js$/,
      /serverDungeonSync\.js$/,
      /dungeonEngine\.js$/,
      /^js\/systems\/arena\.js$/,
      /^js\/systems\/tribulation\.js$/,
      /companion.*\.js$/,
    ];
    for (const f of changed) {
      for (const rx of FORBIDDEN) {
        assert.equal(rx.test(f), false, `FORBIDDEN FILE MODIFIED vs main: ${f}`);
      }
    }
    console.log(`  PASS: Isolation Check (${changed.length} changed files vs main, 0 forbidden files touched)`);
  }
}

// ----------------------------------------------------------------------------
// TEST #1: 40/40 SETS STANDARDIZED `[Tiền Tố Món] + [Tên Bộ]` & MIGRATION
// ----------------------------------------------------------------------------
{
  assert.equal(EQUIPMENT_SETS_40.length, 40, 'Must have exactly 40 sets');
  const seenNames = new Set();
  for (const def of EQUIPMENT_SETS_40) {
    assert.ok(def.name && !/\s+Bộ$/i.test(def.name), `Set ${def.id} name must be clean without trailing "Bộ": ${def.name}`);
    assert.equal(seenNames.has(def.name), false, `Duplicate set name detected: ${def.name}`);
    seenNames.add(def.name);

    // Zero abbreviations in set bonus labels
    for (const lbl of [def.bonus2?.label || '', def.bonus4?.label || '']) {
      assert.equal(/\b(HP|MP|SM|ST|Crit|CDR|LT|KNB)\b/.test(lbl), false, `Set ${def.id} bonus label still has abbreviation: "${lbl}"`);
    }

    for (const slot of EQUIP_SLOTS) {
      const prefix = SET_SLOT_PREFIXES[slot];
      assert.ok(prefix, `Missing SET_SLOT_PREFIXES for slot ${slot}`);
      const expected = `${prefix} ${def.name}`;
      const builtName = buildSetItemName(def.id, slot);
      assert.equal(builtName, expected, `buildSetItemName(${def.id}, ${slot}) mismatch: got "${builtName}" expected "${expected}"`);
      const piece = makeSetItem(def.id, slot);
      assert.equal(piece.n, expected, `makeSetItem(${def.id}, ${slot}).n mismatch`);
      assert.equal(piece.name, expected, `makeSetItem(${def.id}, ${slot}).name mismatch`);
      assert.equal(piece.setName, def.name, `makeSetItem(${def.id}, ${slot}).setName mismatch`);
    }
  }

  // Test idempotent save migration preserves stats, enh, locked, reqLv
  const legacySaveP = {
    eq: {
      armor: { id: 'old1', n: 'Huyết Lang Sát Chiến Giáp', s: 'armor', t: 1, enh: 7, locked: true, setId: 'SET_01', setName: 'Huyết Lang Sát Bộ', reqLv: 10, stats: { physicalPower: 18, hp: 69 } },
    },
    bag: [
      { id: 'old2', n: 'Thanh Tuyền Linh Đạo Trượng', s: 'weapon', t: 1, enh: 5, setId: 'SET_05', setName: 'Thanh Tuyền Linh Bộ', reqLv: 12, stats: { magicPower: 22 } },
    ],
    warehouse: [
      { id: 'old3', n: 'Huyết Liên Pháp Y Hộ Thối', s: 'pants', t: 1, enh: 3, setId: 'SET_09', setName: 'Huyết Liên Pháp Y Bộ', reqLv: 14, stats: { magicPower: 15 } },
    ],
  };
  const m1 = migrateEquipmentSetNamesAndIconsV1(legacySaveP);
  assert.equal(m1.migratedCount, 3);
  assert.equal(legacySaveP.eq.armor.n, 'Áo Giáp Huyết Lang');
  assert.equal(legacySaveP.eq.armor.iconPath, 'assets/sprites/items/sets/set_01/armor.png');
  assert.equal(legacySaveP.eq.armor.enh, 7);
  assert.equal(legacySaveP.eq.armor.locked, true);
  assert.equal(legacySaveP.eq.armor.stats.physicalPower, 18);
  assert.equal(legacySaveP.bag[0].n, 'Vũ Khí Thanh Tuyền');
  assert.equal(legacySaveP.bag[0].iconPath, 'assets/sprites/items/sets/set_05/weapon.png');
  assert.equal(legacySaveP.warehouse[0].n, 'Quần Huyết Liên');
  const m2 = migrateEquipmentSetNamesAndIconsV1(legacySaveP);
  assert.equal(m2.migratedCount, 0, 'Migration must be 100% idempotent');

  console.log(`  PASS: Test #1 — 40/40 unique sets × ${EQUIP_SLOTS.length} slots (${40 * EQUIP_SLOTS.length} canonical names) + idempotent save migration`);
}

// ----------------------------------------------------------------------------
// TEST #2: 120/120 PNG ICONS FOR SET_01..SET_10 (RGBA, 128x128, 4 CORNERS ALPHA===0)
// ----------------------------------------------------------------------------
function readPngInfo(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not a PNG: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25]; // 6 = RGBA
  assert.equal(bitDepth, 8, `Expected 8-bit PNG: ${filePath}`);
  assert.equal(colorType, 6, `Expected RGBA (colorType=6) PNG: ${filePath}`);

  // Inflate IDAT chunks & check 4 corners alpha === 0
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
    }
  }
  const alphaAt = (x, y) => recon[y * stride + x * 4 + 3];
  const corners = [
    alphaAt(0, 0),
    alphaAt(width - 1, 0),
    alphaAt(0, height - 1),
    alphaAt(width - 1, height - 1),
  ];
  return { width, height, corners };
}

{
  assert.equal(LOT1_PNG_SET_IDS.size, 10);
  const usedPaths = new Set();
  let checkedCount = 0;
  for (const setId of LOT1_PNG_SET_IDS) {
    for (const slot of SET_ICON_SLOTS) {
      const relPath = getSetIconPath(setId, slot);
      assert.ok(relPath, `Missing icon path for ${setId}/${slot}`);
      assert.equal(usedPaths.has(relPath), false, `Duplicate icon path shared across sets: ${relPath}`);
      usedPaths.add(relPath);
      const piece = makeSetItem(setId, slot);
      assert.equal(getEquipmentItemIconSrc(piece), relPath, `getEquipmentItemIconSrc mismatch for ${setId}/${slot}`);

      const absPath = path.join(ROOT, relPath);
      assert.equal(fs.existsSync(absPath), true, `Missing PNG file: ${relPath}`);
      const info = readPngInfo(absPath);
      assert.equal(info.width, 128, `Expected width=128 for ${relPath}, got ${info.width}`);
      assert.equal(info.height, 128, `Expected height=128 for ${relPath}, got ${info.height}`);
      assert.deepEqual(info.corners, [0, 0, 0, 0], `Corners must be transparent (alpha===0) for ${relPath}, got ${JSON.stringify(info.corners)}`);
      checkedCount++;
    }
  }
  console.log(`  PASS: Test #2 — ${checkedCount}/120 SET_01..SET_10 PNG icons verified (128x128 RGBA, 4/4 corners alpha===0, 0 shared paths)`);
}

// ----------------------------------------------------------------------------
// TEST #3: ZERO ABBREVIATIONS IN CURRENCY FORMATTER & GAME HTML
// ----------------------------------------------------------------------------
{
  assert.equal(formatSpiritStones(45), '45 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStones(100), '1 Linh Thạch Thượng Phẩm');
  assert.equal(formatSpiritStones(250), '2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStonesHud(45), '45 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStonesHud(250), '2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm');
  assert.equal(/Th·|\d+H(?:\s|$)|\bLT\b|\bKNB\b/.test(formatSpiritStones(250)), false);

  const html = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
  assert.equal(html.includes('N.Vụ'), false, 'game.html must not contain N.Vụ');
  assert.equal(html.includes('N.vụ'), false, 'game.html must not contain N.vụ');
  assert.equal(html.includes('S.môn'), false, 'game.html must not contain S.môn');
  console.log('  PASS: Test #3 — formatSpiritStones & game.html 100% full Vietnamese (0 abbreviations)');
}

// ----------------------------------------------------------------------------
// TEST #4: REAL GOOGLE CHROME CDP — CREATOR SCROLL + 4 REAL SCREENSHOTS
// ----------------------------------------------------------------------------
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
  const port = 9870 + Math.floor(Math.random() * 120);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-lot1-sets-'));
  const proc = spawn(exe, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    'about:blank',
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
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
      return;
    }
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) {
      throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r?.result?.value;
  };

  const snap = async (filename) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`  📸 Saved: ${filename} (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
    return outPath;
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
    console.log(`=== CHROME CDP LIVE VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_lot1_sets=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // 4A. Open Character Creation screen & test 4 bottom class clicks + gender toggle (scrollTop MUST NOT jump!)
    const creatorScrollTest = await cdp.evalJs(`(async () => {
      const G = window.G;
      G.user = { id: 'usr_qa_creator', username: 'qa_creator', displayName: 'QA Creator', isGuest: false };
      G.accountSlots = [null, null, null];
      G.showTitleMenu(0);
      await new Promise((r) => setTimeout(r, 200));

      const listEl = document.querySelector('.creator-faction-list');
      if (!listEl) throw new Error('Missing .creator-faction-list');
      const maxScroll = Math.max(0, listEl.scrollHeight - listEl.clientHeight);
      const targetScroll = Math.min(maxScroll, Math.max(220, Math.floor(maxScroll * 0.85)));
      listEl.scrollTop = targetScroll;
      await new Promise((r) => setTimeout(r, 60));
      const startTop = listEl.scrollTop;

      let listRebuilds = 0;
      const obs = new MutationObserver((ms) => {
        for (const m of ms) if (m.addedNodes.length || m.removedNodes.length) listRebuilds++;
      });
      obs.observe(listEl, { childList: true });

      const bottomIndices = [17, 19, 21, 22];
      const clicks = [];
      for (const idx of bottomIndices) {
        const before = listEl.scrollTop;
        const card = listEl.querySelector('.class-card[data-soul="' + idx + '"]');
        if (!card) throw new Error('Missing class card ' + idx);
        card.click();
        await new Promise((r) => setTimeout(r, 70));
        const after = listEl.scrollTop;
        const titleTxt = document.querySelector('.creator-class-title')?.textContent?.trim() || '';
        clicks.push({ idx, before, after, delta: Math.abs(after - before), titleTxt, selected: card.classList.contains('selected') });
      }

      // Toggle Female -> Male and confirm scrollTop STILL stays locked!
      const beforeGen = listEl.scrollTop;
      document.querySelector('.gender-bar button[data-gen="female"]')?.click();
      await new Promise((r) => setTimeout(r, 80));
      const afterGen = listEl.scrollTop;
      obs.disconnect();

      const statLabels = Array.from(document.querySelectorAll('.creator-stat-bar-row .csb-lbl')).map((e) => e.textContent.trim());
      return {
        maxScroll,
        startTop,
        clicks,
        genderDelta: Math.abs(afterGen - beforeGen),
        listRebuilds,
        statLabels,
      };
    })()`);
    console.log('  4A) Creator Scroll + Labels:', JSON.stringify(creatorScrollTest));
    assert.ok(creatorScrollTest.startTop >= 200, `Creator list must scroll >= 200px, got ${creatorScrollTest.startTop}`);
    for (const c of creatorScrollTest.clicks) {
      assert.ok(c.delta <= 2, `Clicking bottom class #${c.idx} MUST NOT jump scrollTop (before=${c.before}, after=${c.after})`);
      assert.equal(c.selected, true);
    }
    assert.ok(creatorScrollTest.genderDelta <= 2, `Gender switch must keep scrollTop (delta=${creatorScrollTest.genderDelta})`);
    assert.equal(creatorScrollTest.listRebuilds, 0, `ZERO .creator-faction-list childList rebuilds allowed (got ${creatorScrollTest.listRebuilds})`);
    assert.ok(creatorScrollTest.statLabels.includes('Sức Mạnh Vật Lý') && creatorScrollTest.statLabels.includes('Sức Mạnh Ma Pháp'), 'Creator stat labels must use full Vietnamese');
    await sleep(160);
    await cdp.snap('lot1_shot1_creator_bottom_scroll_full_labels.png');

    // 4B. Enter gameplay in PC 1280x720 with FULL SET_01 (Huyết Lang) equipped + SET_05 (Thanh Tuyền) in Bag!
    const bagCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { makeSetItem, EQUIP_SLOTS } = await import('/js/config/items.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');

      G.soulIdx = 3; // Thất Sát Kiếm
      G.sp = SOULS[G.soulIdx];
      G.gender = 'male';
      G.P = createPlayer('Kiếm Thánh Đợt 1', G.sp.id);
      G.P.lv = 45;
      G.P.factionId = G.sp.id;
      G.P.gold = 250; // 2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm
      G.P.spiritCrystal = 18;
      G.P.bag = [];
      G.P.warehouse = [];
      for (const slot of EQUIP_SLOTS) {
        G.P.eq[slot] = makeSetItem('SET_01', slot); // Full 12-piece Huyết Lang equipped!
      }
      for (const slot of EQUIP_SLOTS) {
        G.P.bag.push(makeSetItem('SET_05', slot)); // Full 12-piece Thanh Tuyền in Bag!
      }
      for (const slot of EQUIP_SLOTS.slice(0, 6)) {
        G.P.bag.push(makeSetItem('SET_04', slot)); // 6 pieces Thái Cổ Huyết Đế!
      }
      for (const slot of EQUIP_SLOTS.slice(0, 6)) {
        G.P.bag.push(makeSetItem('SET_08', slot)); // 6 pieces Hồng Mông Pháp Nguyên!
      }
      ensureSkillLoadout(G);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      G.st = 'play';
      G.pause = 0;
      G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;

      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 320));

      // Click Bag item #1 (Vũ Khí Thanh Tuyền — EQUIP_SLOTS[1] === 'weapon') to open detail popover!
      document.querySelector('[data-bagidx="1"]')?.click();
      await new Promise((r) => setTimeout(r, 140));

      const bagText = document.querySelector('.jx-hub-root')?.innerText || '';
      const loadedImgs = Array.from(document.querySelectorAll('.jx-eq-slot img, .jx-bag-cell img'))
        .filter((img) => (img.getAttribute('src') || '').includes('assets/sprites/items/sets/'));
      const brokenImgs = loadedImgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      return {
        setImgsRendered: loadedImgs.length,
        brokenCount: brokenImgs.length,
        hasFullSpiritStones: bagText.includes('2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm'),
        hasKimCuong: bagText.includes('18 Kim Cương'),
        hasHuyetLang: document.querySelector('[data-eqslot="armor"]')?.getAttribute('title')?.includes('Áo Giáp Huyết Lang'),
        hasThanhTuyenPop: bagText.includes('Vũ Khí Thanh Tuyền'),
        hasForbiddenAbbrev: /\b(KNB|CDR|N\.Vụ|H\.Động)\b|Th·/.test(bagText),
      };
    })()`);
    console.log('  4B) Bag SET_01 + SET_05 + Popover:', JSON.stringify(bagCheck));
    assert.ok(bagCheck.setImgsRendered >= 24, `Must render >= 24 real set PNG icons, got ${bagCheck.setImgsRendered}`);
    assert.equal(bagCheck.brokenCount, 0, 'ZERO broken set icon PNGs allowed');
    assert.equal(bagCheck.hasFullSpiritStones, true, 'Must display full Vietnamese Spirit Stones');
    assert.equal(bagCheck.hasKimCuong, true, 'Must display full Kim Cương');
    assert.equal(bagCheck.hasHuyetLang, true, 'Equipped SET_01 armor must be named Áo Giáp Huyết Lang');
    assert.equal(bagCheck.hasThanhTuyenPop, true, 'Popover must display Vũ Khí Thanh Tuyền');
    assert.equal(bagCheck.hasForbiddenAbbrev, false, 'Bag DOM must have ZERO forbidden abbreviations (KNB/CDR/N.Vụ/H.Động/Th·)');
    await cdp.snap('lot1_shot2_bag_set01_set05_icons_full_labels.png');

    // 4C. Open Profile & Attributes popup -> verify full Vietnamese stats + active SET_01 bonus -> screenshot #3
    const profCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openProfile } = await import('/js/systems/profileUI.js');
      openProfile(G);
      await new Promise((r) => setTimeout(r, 200));
      const txt = document.querySelector('.jx-hub-root')?.innerText || '';
      return {
        hasPhysFull: txt.includes('Sức Mạnh Vật Lý'),
        hasMagicFull: txt.includes('Sức Mạnh Ma Pháp'),
        hasCritFull: txt.includes('Tỉ Lệ Chí Mạng'),
        hasLeechFull: txt.includes('Hút Sinh Mệnh'),
        hasActiveHuyetLang: txt.includes('Huyết Lang'),
        hasForbiddenAbbrev: /\b(KNB|CDR|N\.Vụ|H\.Động|SM Vật|SM Ma|Tỉ Lệ Crit|ST Crit|Hút HP|Hút MP)\b|Th·/.test(txt),
      };
    })()`);
    console.log('  4C) Profile full Vietnamese check:', JSON.stringify(profCheck));
    assert.equal(profCheck.hasPhysFull, true);
    assert.equal(profCheck.hasMagicFull, true);
    assert.equal(profCheck.hasCritFull, true);
    assert.equal(profCheck.hasLeechFull, true);
    assert.equal(profCheck.hasActiveHuyetLang, true);
    assert.equal(profCheck.hasForbiddenAbbrev, false, 'Profile popup must have ZERO abbreviations');
    await cdp.snap('lot1_shot3_profile_full_vietnamese.png');

    // 4D. Close popup -> check PC 1280x720 HUD (Right Dock `Theo dõi Nhiệm Vụ`, Top-Left HUD) + Mobile 800x360!
    const pcHudCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { closeAllPages } = await import('/js/core/uiManager.js');
      closeAllPages(G);
      await new Promise((r) => setTimeout(r, 220));
      const dockTxt = document.getElementById('pcRightDock')?.innerText || '';
      const actTxt = document.getElementById('pcRightActivityBar')?.innerText || '';
      return {
        hasFullNhiemVu: dockTxt.includes('Theo dõi Nhiệm Vụ'),
        hasNoShortNv: !dockTxt.includes('N.Vụ'),
        hasXepHang: actTxt.includes('Xếp Hạng'),
      };
    })()`);
    console.log('  4D) PC 1280x720 HUD check:', JSON.stringify(pcHudCheck));
    assert.equal(pcHudCheck.hasFullNhiemVu, true);
    assert.equal(pcHudCheck.hasNoShortNv, true);
    assert.equal(pcHudCheck.hasXepHang, true);
    await cdp.snap('lot1_shot4_pc_1280x720_hud.png');

    // Also test Mobile 800x360 viewport with Bối Bao open!
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 360, deviceScaleFactor: 2, mobile: true });
    await cdp.evalJs(`(async () => {
      const G = window.G;
      G.controlMode = 'mobile';
      document.body.classList.add('mode-mobile', 'is-mobile');
      document.body.classList.remove('mode-pc');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 240));
    })()`);
    await cdp.snap('lot1_shot5_mobile_800x360_bag.png');

    // Assert 0 Console / 0 Page / 0 HTTP 4xx/5xx!
    assert.equal(cdp.consoleErrors.length, 0, `Zero console errors allowed: ${cdp.consoleErrors.join('; ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Zero page errors allowed: ${cdp.pageErrors.join('; ')}`);
    assert.equal(cdp.badHttp.length, 0, `Zero HTTP 4xx/5xx allowed: ${cdp.badHttp.join('; ')}`);

    console.log('\nALL 4 LOT-1 AUDIT PILLARS + CHROME CDP (5 SCREENSHOTS, 0 ERRORS): PASS 100%!');
  } finally {
    cdp.close();
  }
})();
