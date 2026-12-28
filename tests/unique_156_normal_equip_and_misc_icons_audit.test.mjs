// ============================================================================
// GRAND 636-ICON UNIQUENESS AUDIT + CHROME CDP (`480 Set + 108 Normal + 48 Misc`)
// Verifies:
//   1. 156/156 new PNGs (108 Normal Equip/Weapons + 48 Misc Materials/Farm/Fish/Food/Gift/Cargo)
//      are 128x128 RGBA, 4/4 corners alpha===0, non-empty, 0 duplicate SHA-256 across ALL 636 PNGs!
//   2. 100% distinct icon paths for:
//      - User-reported items: Lam Linh Chiến Y, Kim Long Chiến Giáp, Huyền Thiết Khôi, Tử Kim Phượng Quán
//      - ALL 6 Normal Pants vs ALL 6 Normal Boots (0 overlap!)
//      - ALL 42 Normal Weapons (7 types × 6 tiers = 42 distinct paths!)
//      - ALL 48 Misc Materials/Farm/Fish/Food/Gift/Cargo/Consumables (0 overlap with Armor/Soulbone/Diamond/Koi!)
//      - Legacy saved items (without iconPath!) auto-resolve AND migrate idempotently!
//   3. Real Google Chrome CDP (3 screenshots):
//      - Shot 1: Normal Equip T0..T5 in Bag + T4 Kim Long Chiến Giáp equipped (inc. Lam Linh Chiến Y, Huyền Thiết Khôi, Tử Kim Phượng Quán, 6 Pants vs 6 Boots)
//      - Shot 2: All 42 Normal Weapons (7 types × 6 tiers) in Bag — 42/42 distinct PNGs rendered!
//      - Shot 3: All 48 Misc Materials/Farm/Fish/Food/Gift/Cargo/Consumables in Bag — 48/48 distinct PNGs rendered!
//      - 0 broken images, 0 Console errors, 0 Page errors, 0 HTTP 404!
// ============================================================================

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';

import {
  EQUIP_SLOTS,
  WEAPON_TYPES,
  makeItem,
  makeSetItem,
  makeMaterial,
  makeConsumable,
  migrateEquipmentSetNamesAndIconsV1,
} from '../js/config/items.js';
import {
  SET_ICON_SLOTS,
  MISC_ITEM_ICON_MAP,
  getSetIconPath,
  getNormalEquipIconPath,
  getMiscItemIconPath,
  getEquipmentItemIconSrc,
} from '../js/render/equipmentSetIcons.js';

const ROOT = path.resolve(process.cwd());
const TARGET_URL = process.env.TEST_GAME_URL || 'http://localhost:8080/game.html';
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('=== GRAND 636-ICON AUDIT (480 SET + 108 NORMAL + 48 MISC) + CHROME CDP ===');

function readPngAudit(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not PNG: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  assert.equal(buf[24], 8);
  assert.equal(buf[25], 6, `Must be RGBA: ${filePath}`);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');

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
    sha,
    width,
    height,
    corners: [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)],
    coveragePct: (opaquePixels / (width * height)) * 100,
  };
}

// 1. Verify ALL 636 unique PNG paths & 0 duplicate SHA-256 across Set (480) + Normal (108) + Misc (48)
{
  const allPaths = new Set();
  const allShas = new Map();

  const verifyOne = (rel, fullDecode) => {
    assert.equal(allPaths.has(rel), false, `Duplicate path: ${rel}`);
    allPaths.add(rel);
    const abs = path.join(ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `Missing PNG: ${rel}`);
    if (fullDecode) {
      const info = readPngAudit(abs);
      assert.equal(info.width, 128, `Width !== 128: ${rel}`);
      assert.equal(info.height, 128, `Height !== 128: ${rel}`);
      assert.deepEqual(info.corners, [0, 0, 0, 0], `Non-transparent corner: ${rel}`);
      assert.ok(info.coveragePct >= 4.0 && info.coveragePct <= 85, `Bad coverage ${info.coveragePct.toFixed(1)}%: ${rel}`);
      assert.equal(allShas.has(info.sha), false, `Duplicate SHA-256 between ${allShas.get(info.sha)} and ${rel}`);
      allShas.set(info.sha, rel);
    } else {
      const sha = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
      assert.equal(allShas.has(sha), false, `Duplicate SHA-256 between ${allShas.get(sha)} and ${rel}`);
      allShas.set(sha, rel);
    }
  };

  // 480 Set PNGs
  for (let n = 1; n <= 40; n++) {
    const sid = `SET_${String(n).padStart(2, '0')}`;
    for (const slot of SET_ICON_SLOTS) verifyOne(getSetIconPath(sid, slot), false);
  }

  // 108 Normal Equipment & Weapon PNGs
  for (let t = 0; t <= 5; t++) {
    for (const slot of SET_ICON_SLOTS) {
      if (slot === 'weapon') {
        for (const wt of WEAPON_TYPES) {
          const it = makeItem(t, 'weapon', wt, { allowSet: false, setChance: 0 });
          const rel = getNormalEquipIconPath('weapon', t, wt);
          assert.equal(getEquipmentItemIconSrc(it), rel);
          assert.equal(it.iconPath, rel);
          verifyOne(rel, true);
        }
      } else {
        const it = makeItem(t, slot, null, { allowSet: false, setChance: 0 });
        const rel = getNormalEquipIconPath(slot, t);
        assert.equal(getEquipmentItemIconSrc(it), rel);
        assert.equal(it.iconPath, rel);
        verifyOne(rel, true);
      }
    }
  }

  // 48 Misc Item PNGs
  const miscKinds = Object.keys(MISC_ITEM_ICON_MAP);
  assert.equal(miscKinds.length, 48, 'Must have exactly 48 misc icon mappings');
  for (const kind of miscKinds) {
    const rel = getMiscItemIconPath(kind);
    verifyOne(rel, true);
    if (kind === 'tuvi_pill' || kind === 'xp_scroll') {
      const c = makeConsumable(kind, 1);
      assert.equal(getEquipmentItemIconSrc(c), rel);
      assert.equal(c.iconPath, rel);
    } else if (kind !== 'trib_charm' && kind !== 'fishing_rod') {
      const m = makeMaterial(kind, 1);
      assert.equal(getEquipmentItemIconSrc(m), rel);
      assert.equal(m.iconPath, rel);
    }
  }

  assert.equal(allPaths.size, 636, 'Expected 480 + 108 + 48 = 636 unique item PNGs');
  assert.equal(allShas.size, 636, 'Expected 636 distinct SHA-256 hashes');
  console.log('  PASS: 636/636 Unique Item PNGs (480 Set + 108 Normal + 48 Misc, 0 duplicate SHA-256, 156/156 new 128x128 RGBA 4/4 corners alpha===0)');
}

// 2. Verify specifically user-reported items + legacy save items (WITHOUT iconPath!)
{
  const legacySavedPlayer = {
    eq: {
      armor: { n: 'Lam Linh Chiến Y', s: 'armor', t: 2, icon: 'ico_armor' },
      helm: { n: 'Huyền Thiết Khôi', s: 'helm', t: 2, icon: 'ico_helm' },
      pants: { n: 'Chiến Khố Hàn Thiết', s: 'pants', t: 2, icon: 'ico_boots' },
      boots: { n: 'Vân Bộ Ngoa', s: 'boots', t: 2, icon: 'ico_boots' },
    },
    bag: [
      { n: 'Kim Long Chiến Giáp', s: 'armor', t: 4, icon: 'ico_armor' },
      { n: 'Tử Kim Phượng Quán', s: 'helm', t: 3, icon: 'ico_helm' },
      { n: 'Da Yêu Thú', s: 'material', kind: 'beast_hide', icon: 'ico_armor' },
      { n: 'Xương Yêu Thú', s: 'material', kind: 'beast_bone', icon: 'ico_soulbone' },
      { n: 'Trứng Linh Kê', s: 'material', kind: 'spirit_egg', icon: 'pet_spirit_chicken' },
      { n: 'Ngọc Trai Linh Thủy', s: 'material', kind: 'spirit_pearl', icon: 'pet_spirit_koi' },
      { n: 'Tụ Linh Đan (Chợ · Hạ Phẩm)', s: 'consumable', kind: 'tuvi_pill', icon: 'ico_soul_crystal' },
      { n: 'Hạo Thiên Trọng Chùy', s: 'weapon', t: 4, icon: 'wpn_hao_thien' }, // missing weaponType!
    ],
    warehouse: [],
  };

  // Even BEFORE migration, getEquipmentItemIconSrc must resolve 100% distinct unique PNGs!
  const resolved = [
    getEquipmentItemIconSrc(legacySavedPlayer.eq.armor),
    getEquipmentItemIconSrc(legacySavedPlayer.eq.helm),
    getEquipmentItemIconSrc(legacySavedPlayer.eq.pants),
    getEquipmentItemIconSrc(legacySavedPlayer.eq.boots),
    ...legacySavedPlayer.bag.map((it) => getEquipmentItemIconSrc(it)),
  ];
  assert.equal(new Set(resolved).size, resolved.length, `Expected all 12 legacy items to have distinct icons: ${resolved.join(', ')}`);
  assert.equal(resolved[0], 'assets/sprites/items/normal/t2/armor.png'); // Lam Linh Chiến Y
  assert.equal(resolved[1], 'assets/sprites/items/normal/t2/helm.png');  // Huyền Thiết Khôi
  assert.equal(resolved[2], 'assets/sprites/items/normal/t2/pants.png'); // Pants != Boots!
  assert.equal(resolved[3], 'assets/sprites/items/normal/t2/boots.png');
  assert.equal(resolved[4], 'assets/sprites/items/normal/t4/armor.png'); // Kim Long Chiến Giáp
  assert.equal(resolved[5], 'assets/sprites/items/normal/t3/helm.png');  // Tử Kim Phượng Quán
  assert.equal(resolved[11], 'assets/sprites/items/normal/weapons/blade_t4.png'); // Hạo Thiên Trọng Chùy inferred!

  // Migration idempotency check
  const m1 = migrateEquipmentSetNamesAndIconsV1(legacySavedPlayer);
  assert.equal(m1.migratedCount, 12);
  const m2 = migrateEquipmentSetNamesAndIconsV1(legacySavedPlayer);
  assert.equal(m2.migratedCount, 0, 'Second migration pass must be 0 (idempotent)');
  console.log('  PASS: Legacy Save Auto-Resolution & Idempotent Migration (Lam Linh Chiến Y, Kim Long Chiến Giáp, Huyền Thiết Khôi, Tử Kim Phượng Quán, Pants != Boots, Materials)');
}

// 3. Real Google Chrome CDP verification + 3 real screenshots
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
  const port = 9915 + Math.floor(Math.random() * 80);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-156-unique-'));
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
    console.log(`=== CHROME CDP 156 UNIQUE ICONS VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_156=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      if (await cdp.evalJs('Boolean(window.G && window.G.cam)')) break;
      await sleep(180);
    }

    // Shot 1: Equip T4 Normal (Kim Long Chiến Giáp!) + Bag has T0, T1, T2 (Lam Linh Chiến Y + Huyền Thiết Khôi), T3 (Tử Kim Phượng Quán), T5!
    const s1 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { makeItem, EQUIP_SLOTS } = await import('/js/config/items.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');

      G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
      G.P = createPlayer('Đồ Lẻ QA', G.sp.id);
      G.P.lv = 90; G.P.factionId = G.sp.id; G.P.gold = 450; G.P.spiritCrystal = 30;
      G.P.bag = []; G.P.warehouse = [];
      for (const s of EQUIP_SLOTS) G.P.eq[s] = makeItem(4, s, s === 'weapon' ? 'sword' : null, { allowSet: false, setChance: 0 });
      // Put 6 Armors, 6 Helms, 6 Pants, 6 Boots, 6 Talismans, 6 Soulbones in Bag (36 distinct normal items!)
      for (const slot of ['armor', 'helm', 'pants', 'boots', 'talisman', 'soulbone']) {
        for (let t = 0; t <= 5; t++) G.P.bag.push(makeItem(t, slot, null, { allowSet: false, setChance: 0 }));
      }
      ensureSkillLoadout(G); recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.controlMode = 'pc'; document.body.classList.add('mode-pc'); document.body.classList.remove('mode-mobile');
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;

      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-eq-slot img, .jx-bag-cell img'))
        .filter((img) => (img.getAttribute('src') || '').includes('assets/sprites/items/normal/'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      const bagSrcs = new Set(Array.from(document.querySelectorAll('.jx-bag-cell img')).map((i) => i.getAttribute('src')));
      return { rendered: imgs.length, bagUniqueSrcs: bagSrcs.size, brokenCount: broken.length };
    })()`);
    console.log('  1) Normal Equip T0..T5 (Armors/Helms/Pants/Boots/Talismans/Soulbones):', JSON.stringify(s1));
    assert.equal(s1.rendered, 48);
    assert.equal(s1.bagUniqueSrcs, 36, 'All 36 bag items (6 tiers × 6 slots) must have 36 unique PNGs!');
    assert.equal(s1.brokenCount, 0);
    await cdp.snap('unique156_shot1_normal_t0_to_t5_armors_helms_pants_boots.png');

    // Shot 2: All 42 Normal Weapons (7 types × 6 tiers) in Bag!
    const s2 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { makeItem, WEAPON_TYPES } = await import('/js/config/items.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      G.P.bag = [];
      for (const wt of WEAPON_TYPES) {
        for (let t = 0; t <= 5; t++) G.P.bag.push(makeItem(t, 'weapon', wt, { allowSet: false, setChance: 0 }));
      }
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-bag-cell img'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      const uniqueSrcs = new Set(imgs.map((i) => i.getAttribute('src')));
      return { count: imgs.length, uniqueSrcs: uniqueSrcs.size, brokenCount: broken.length };
    })()`);
    console.log('  2) All 42 Normal Weapons:', JSON.stringify(s2));
    assert.equal(s2.count, 42);
    assert.equal(s2.uniqueSrcs, 42, 'All 42 normal weapons must have 42 distinct PNGs!');
    assert.equal(s2.brokenCount, 0);
    await cdp.snap('unique156_shot2_all_42_normal_weapons.png');

    // Shot 3: All 48 Misc Materials/Farm/Fish/Food/Gift/Cargo/Consumables in Bag!
    const s3 = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { makeMaterial, makeConsumable } = await import('/js/config/items.js');
      const { MISC_ITEM_ICON_MAP } = await import('/js/render/equipmentSetIcons.js');
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      G.P.bag = [];
      for (const kind of Object.keys(MISC_ITEM_ICON_MAP)) {
        if (kind === 'tuvi_pill' || kind === 'xp_scroll') G.P.bag.push(makeConsumable(kind, 1));
        else if (kind === 'trib_charm') G.P.bag.push({ id: 'tc1', n: 'Phù Bảo Hộ Lôi Kiếp', s: 'consumable', kind: 'trib_charm', t: 4, stack: 1 });
        else if (kind === 'fishing_rod') G.P.bag.push({ id: 'fr1', n: 'Cần Câu Linh Trúc', s: 'consumable', kind: 'fishing_rod', t: 1, stack: 1 });
        else G.P.bag.push(makeMaterial(kind, 1));
      }
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 150));
      const imgs = Array.from(document.querySelectorAll('.jx-bag-cell img'));
      await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; setTimeout(res, 4000); })));
      const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
      const uniqueSrcs = new Set(imgs.map((i) => i.getAttribute('src')));
      return { count: imgs.length, uniqueSrcs: uniqueSrcs.size, brokenCount: broken.length };
    })()`);
    console.log('  3) All 48 Misc Items:', JSON.stringify(s3));
    assert.equal(s3.count, 48);
    assert.equal(s3.uniqueSrcs, 48, 'All 48 misc items must have 48 distinct PNGs!');
    assert.equal(s3.brokenCount, 0);
    await cdp.snap('unique156_shot3_all_48_misc_items.png');

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join('; ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join('; ')}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP 4xx/5xx: ${cdp.badHttp.join('; ')}`);
    console.log('\nGRAND 636-ICON AUDIT + 156 NEW UNIQUE ICONS + CHROME CDP (3 SCREENSHOTS, 0 ERRORS): PASS 100%!');
  } finally {
    cdp.close();
  }
})();
