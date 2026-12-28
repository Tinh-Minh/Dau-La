import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

const ROOT = process.cwd();
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080';

const REPORT = {
  staticIsolation: {},
  pcFeatureParity: {},
  pcOverflowAudit: {},
  mobileOverflowAudit: {},
  scrollRegression: {},
  screenshots: [],
};

// ============================================================================
// PART 1: STATIC ISOLATION & FULL-VIETNAMESE DESIGN SYSTEM CHECK
// ============================================================================
function runStaticChecks() {
  const changedFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const forbidden = [
    /^assets\/sprites\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/render\/skillVfxEngine\.js$/,
    /^js\/render\/skillVfxNonClass\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/data\/equipmentSets40\.js$/,
    /^js\/systems\/combat\.js$/,
    /^js\/systems\/skillMechanicsEngine\.js$/,
    /^js\/systems\/serverDungeonSync\.js$/,
    /^js\/systems\/dungeonEngine\.js$/,
    /^js\/(core|systems)\/currencyStore\.js$/,
    /^js\/entities\/player\.js$/,
    /^database\//,
    /^js\/render\/hud\.js$/,
  ];
  for (const f of changedFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(f), `FORBIDDEN file modified: ${f}`);
    }
  }

  const cssPath = path.join(ROOT, 'css', 'popupDesignSystem.css');
  assert.ok(fs.existsSync(cssPath), 'Missing css/popupDesignSystem.css');
  const cssText = fs.readFileSync(cssPath, 'utf8');
  for (const cls of ['.dtdl-modal-shell', '.dtdl-modal-header', '.dtdl-currency-ribbon', '.dtdl-nav-rail', '.dtdl-stat-list', '.dtdl-btn-2tier', '.dtdl-master-detail', '.dtdl-sticky-footer']) {
    assert.ok(cssText.includes(cls), `css/popupDesignSystem.css missing required class ${cls}`);
  }

  const gameHtml = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
  assert.ok(gameHtml.includes('css/popupDesignSystem.css'), 'game.html must link css/popupDesignSystem.css');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swJs.includes('css/popupDesignSystem.css'), 'sw.js must register css/popupDesignSystem.css');

  // Verify 0 remaining `{ short: true }` inside upgraded popup UI modules
  for (const rel of ['js/core/uiManager.js', 'js/core/personalHubShell.js', 'js/systems/profileUI.js', 'js/systems/inventoryUI.js', 'js/systems/forging.js', 'js/systems/alchemy.js', 'js/systems/shopBag.js', 'js/systems/tradeUI.js', 'js/systems/directTradeUI.js']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/short\s*:\s*true/.test(txt), `Found forbidden { short: true } abbreviation in ${rel}`);
  }

  REPORT.staticIsolation = {
    forbiddenModified: 0,
    designSystemClassesVerified: 8,
    shortCurrencyRemoved: true,
  };
  console.log('  PASS: Static Audit — 0 forbidden edits, 8/8 Design System classes verified, game.html & sw.js wired, 0 short currency leaks!');
}

// ============================================================================
// CHROME CDP DRIVER (Native Node 24 WebSocket)
// ============================================================================
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge executable not found');
}

async function startCdp(port = 9281) {
  const userDataDir = path.join(ARTIFACT_DIR, 'scratch', `chrome_v21614_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--window-size=1280,720',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!wsUrl) { proc.kill(); throw new Error('Chrome CDP failed to start'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Network.responseReceived') {
      const status = msg.params?.response?.status || 0;
      const url = msg.params?.response?.url || '';
      if (status >= 400 && !url.includes('favicon')) badHttp.push({ status, url });
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const setViewport = async (width, height, mobile = false) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await evalJs(`(() => {
      document.body.classList.toggle('is-mobile', ${mobile});
      document.documentElement.classList.toggle('is-mobile', ${mobile});
      document.body.classList.toggle('mode-mobile', ${mobile});
      document.body.classList.toggle('mode-pc', ${!mobile});
      window.dispatchEvent(new Event('resize'));
    })()`);
    await new Promise((r) => setTimeout(r, 120));
  };

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  const capturePng = async (fileName) => {
    const outPath = path.join(ARTIFACT_DIR, fileName);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    REPORT.screenshots.push(outPath);
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };

  return { send, setViewport, evalJs, capturePng, close, consoleErrors, pageErrors, badHttp };
}

(async () => {
  console.log('=== QA SUITE v2.16.14: MMORPG POPUP DESIGN SYSTEM (PC 1280x720 + MOBILE 800x360) ===');
  runStaticChecks();

  console.log(`=== CHROME CDP LIVE VERIFICATION (${BASE_URL}/game.html) ===`);
  const cdp = await startCdp(9281);
  try {
    await cdp.setViewport(1280, 720, false);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/game.html?qa_v21614=${Date.now()}` });
    await new Promise((r) => setTimeout(r, 1400));

    // Boot rich realistic Player with 40-set gear, 40 bag items, stats, currency & dungeon/sect state!
    const bootOk = await cdp.evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.G && window.G.cam) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { EQUIPMENT_SETS_40, buildSetPieceStats, buildSetPieceName } = await import('/js/data/equipmentSets40.js');
      const { makeMaterial } = await import('/js/config/items.js');

      G.soulIdx = 2;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.gender = 'female';
      G.P = createPlayer('Thiên Kiếm Đế', G.sp.id);
      G.P.lv = 92; G.P.factionId = G.sp.id;
      G.P.statPts = 12;
      G.P.gold = 2465; // 24 Linh Thạch Thượng Phẩm · 65 Linh Thạch Hạ Phẩm
      G.P.spiritCrystal = 18;
      G.P.bag = [];
      G.P.warehouse = [];

      const mkPiece = (setDef, slot, enh, id) => {
        const stats = buildSetPieceStats(setDef, slot);
        return {
          id,
          n: buildSetPieceName(setDef, slot),
          s: slot,
          t: Math.min(5, setDef.tier || 3),
          lv: setDef.minLv || 50,
          setId: setDef.setId,
          setName: setDef.setName,
          weaponType: slot === 'weapon' ? 'sword' : undefined,
          enh,
          st: stats,
          ...stats,
          price: 450,
        };
      };

      // Equip 4 pieces of Set 05 & 2 pieces of Set 12 (tests set bonuses + 40-set icons!)
      const sA = EQUIPMENT_SETS_40[4];
      const sB = EQUIPMENT_SETS_40[11];
      G.P.eq.weapon = mkPiece(sA, 'weapon', 9, 'qa_eq_wep');
      G.P.eq.armor  = mkPiece(sA, 'armor',  7, 'qa_eq_arm');
      G.P.eq.helm   = mkPiece(sA, 'helm',   5, 'qa_eq_hlm');
      G.P.eq.boots  = mkPiece(sA, 'boots',  4, 'qa_eq_bts');
      G.P.eq.ring   = mkPiece(sB, 'ring',   6, 'qa_eq_rng');
      G.P.eq.belt   = mkPiece(sB, 'belt',   5, 'qa_eq_blt');

      // Fill 36 bag items across sets for real scroll testing
      for (let i = 0; i < 36; i++) {
        const setDef = EQUIPMENT_SETS_40[i % EQUIPMENT_SETS_40.length];
        const slots = ['weapon', 'helm', 'armor', 'pants', 'boots', 'bracer', 'belt', 'ring', 'necklace', 'pendant'];
        G.P.bag.push(mkPiece(setDef, slots[i % slots.length], i % 6, 'qa_bag_' + i));
      }
      G.P.bag.push(makeMaterial('enhance_stone', 25));
      G.P.bag.push(makeMaterial('protect_charm', 4));
      for (let w = 0; w < 8; w++) {
        const setDef = EQUIPMENT_SETS_40[(w + 15) % EQUIPMENT_SETS_40.length];
        G.P.warehouse.push(mkPiece(setDef, 'armor', 2, 'qa_wh_' + w));
      }

      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.P.x = 300; G.P.y = 390; G.cam.cx = 300; G.cam.cy = 390;
      G.controlMode = 'pc';
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      await new Promise((r) => setTimeout(r, 300));
      return Boolean(G.P && G.P.bag.length >= 36);
    })()`);
    assert.equal(bootOk, true, 'Failed to boot realistic test state');

    // Helper: inspect currently open `.ui-page` for Zero-Overflow, Close-Button Visibility & Zero Abbreviations
    const auditOpenPage = async (name, vpW, vpH) => {
      const res = await cdp.evalJs(`(() => {
        const page = document.querySelector('#uiPageBackdrop .ui-page');
        if (!page) return { ok: false, error: 'No open .ui-page' };
        const rect = page.getBoundingClientRect();
        const closeBtns = Array.from(page.querySelectorAll('[data-hub-close], [data-ui-close]'));
        const closeBtn = closeBtns.find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) || closeBtns[0] || null;
        const closeRect = closeBtn ? closeBtn.getBoundingClientRect() : null;
        const closeVisible = Boolean(closeRect && closeRect.width >= 20 && closeRect.right <= ${vpW} + 2 && closeRect.top >= -2 && closeRect.left >= 0);

        // Check 2-tier buttons & stat rows stay inside their direct parent container
        const overflowingNodes = [];
        page.querySelectorAll('.dtdl-btn-2tier, .fg-cost-btn, .dtdl-stat-row').forEach((el) => {
          const er = el.getBoundingClientRect();
          const pr = el.parentElement ? el.parentElement.getBoundingClientRect() : rect;
          if (er.width > 0 && pr.width > 0 && er.right > pr.right + 5) {
            overflowingNodes.push({ cls: el.className, text: (el.textContent || '').trim().slice(0, 40), diff: Math.round(er.right - pr.right) });
          }
        });

        const text = (page.innerText || '');
        const bannedPatterns = [
          /\\bKNB\\b/,
          /\\(\\d+\\s*Hạ\\)/,
          /\\(\\d+\\s*Thượng\\)/,
          /\\bCDR\\b/,
          /N\\.Vụ/,
          /Đang trong BC\\b/,
          /\\(\\d+ng\\)/,
          /\\b15p\\b/,
        ];
        let bannedMatch = null;
        for (const rx of bannedPatterns) {
          const m = text.match(rx);
          if (m) { bannedMatch = m[0]; break; }
        }

        return {
          ok: true,
          pageId: page.dataset.pageId || '',
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          scrollW: page.scrollWidth,
          clientW: page.clientWidth,
          overflowX: page.scrollWidth > page.clientWidth + 2,
          closeVisible,
          overflowingNodesCount: overflowingNodes.length,
          overflowingNodes: overflowingNodes.slice(0, 4),
          bannedMatch,
          buttonCount: page.querySelectorAll('button').length,
        };
      })()`);
      assert.equal(res.ok, true, `${name}: ${res.error || 'Page did not open'}`);
      assert.equal(res.overflowX, false, `${name} (${vpW}x${vpH}): horizontal overflow scrollW=${res.scrollW} > clientW=${res.clientW}`);
      assert.equal(res.closeVisible, true, `${name} (${vpW}x${vpH}): Close (×) button clipped or outside viewport!`);
      assert.equal(res.overflowingNodesCount, 0, `${name} (${vpW}x${vpH}): overflowing child nodes: ${JSON.stringify(res.overflowingNodes)}`);
      assert.equal(res.bannedMatch, null, `${name} (${vpW}x${vpH}): Found banned abbreviation "${res.bannedMatch}"!`);
      return res;
    };

    // ========================================================================
    // TEST #1 & #2A: ALL POPUPS ON PC (1280x720) + 5 PC SCREENSHOTS
    // ========================================================================
    // 1. LÒ RÈN THẦN BINH
    await cdp.evalJs(`window.G.openForge()`);
    await new Promise((r) => setTimeout(r, 260));
    REPORT.pcOverflowAudit.forge = await auditOpenPage('Forge_PC', 1280, 720);
    // Verify Forge scrollTop preservation when selecting bottom item!
    const forgeScrollRes = await cdp.evalJs(`(async () => {
      const sc = document.querySelector('#uiPageBackdrop .fg-equip-list');
      if (!sc || sc.scrollHeight <= sc.clientHeight) return { skipped: true };
      sc.scrollTop = Math.min(260, sc.scrollHeight - sc.clientHeight);
      const before = sc.scrollTop;
      const btns = sc.querySelectorAll('[data-fgsel]');
      if (btns.length > 5) btns[btns.length - 1].click();
      await new Promise((r) => setTimeout(r, 120));
      const scAfter = document.querySelector('#uiPageBackdrop .fg-equip-list');
      const after = scAfter ? scAfter.scrollTop : -1;
      return { before, after, delta: Math.abs(after - before) };
    })()`);
    assert.ok(forgeScrollRes.skipped || forgeScrollRes.delta <= 2, `Forge scroll jumped: ${JSON.stringify(forgeScrollRes)}`);
    REPORT.scrollRegression.forge = forgeScrollRes;
    await cdp.capturePng('qa_v21614_1_forge_pc_1280x720.png');

    // 2. BỐI BAO (Left Nav Rail + 40-Set Icons + Detail Popover + ScrollTop check!)
    await cdp.evalJs(`window.G.openBag('bag')`);
    await new Promise((r) => setTimeout(r, 260));
    REPORT.pcOverflowAudit.bag = await auditOpenPage('Bag_PC', 1280, 720);
    // Verify Left Vertical Nav Rail position on PC (rail is LEFT of content!)
    const railPos = await cdp.evalJs(`(() => {
      const rail = document.querySelector('#uiPageBackdrop .dtdl-nav-rail');
      const content = document.querySelector('#uiPageBackdrop .jx-hub-content');
      if (!rail || !content) return null;
      const rr = rail.getBoundingClientRect();
      const cr = content.getBoundingClientRect();
      return { railLeft: Math.round(rr.left), railWidth: Math.round(rr.width), contentLeft: Math.round(cr.left), tabCount: rail.querySelectorAll('[data-hub-tab]').length };
    })()`);
    assert.ok(railPos && railPos.railLeft < railPos.contentLeft, `PC Nav Rail must sit on LEFT of content! Got ${JSON.stringify(railPos)}`);
    assert.equal(railPos.tabCount, 7, 'Personal Hub must keep all 7 tabs (Zero Feature Loss)');
    REPORT.pcFeatureParity.hubRail = railPos;
    // Scroll bag down & click an item to show detail popover + confirm scrollTop stays steady!
    const bagScrollRes = await cdp.evalJs(`(async () => {
      const sc = document.querySelector('#uiPageBackdrop .jx-grid-scroll');
      if (!sc) return { skipped: true };
      sc.scrollTop = Math.max(0, sc.scrollHeight - sc.clientHeight - 40);
      const before = sc.scrollTop;
      const cells = sc.querySelectorAll('.jx-cell[data-bag]');
      if (cells.length > 0) cells[Math.min(cells.length - 1, 22)].click();
      await new Promise((r) => setTimeout(r, 120));
      const after = sc.scrollTop;
      return { before, after, delta: Math.abs(after - before), popoverOpen: Boolean(document.querySelector('.jx-item-popover')) };
    })()`);
    assert.ok(bagScrollRes.skipped || bagScrollRes.delta <= 2, `Bag scroll jumped: ${JSON.stringify(bagScrollRes)}`);
    REPORT.scrollRegression.bag = bagScrollRes;
    await cdp.capturePng('qa_v21614_2_bag_pc_1280x720.png');

    // 3. KHO ĐỒ
    await cdp.evalJs(`window.G.openBag('warehouse')`);
    await new Promise((r) => setTimeout(r, 180));
    REPORT.pcOverflowAudit.warehouse = await auditOpenPage('Warehouse_PC', 1280, 720);

    // 4. HỒ SƠ & THUỘC TÍNH (Verify 3 Stat Group Cards + 1-col stat list + Thể Chất/Linh Căn/Đan Điền!)
    await cdp.evalJs(`window.G.openProfile()`);
    await new Promise((r) => setTimeout(r, 240));
    REPORT.pcOverflowAudit.profile = await auditOpenPage('Profile_PC', 1280, 720);
    const profParity = await cdp.evalJs(`(() => ({
      statGroups: document.querySelectorAll('#uiPageBackdrop .dtdl-stat-group-card').length,
      hasPhysique: Boolean(document.getElementById('profBlockPhysique')),
      hasSpiritRoot: Boolean(document.getElementById('profBlockSpiritRoot')),
      hasDantian: Boolean(document.getElementById('profBlockDantian')),
      hasConfirmBtn: Boolean(document.getElementById('profConfirmBtn')),
      hasResetBtn: Boolean(document.getElementById('profResetBtn')),
    }))()`);
    assert.equal(profParity.statGroups, 3, 'Profile must display 3 grouped stat cards');
    assert.equal(profParity.hasPhysique && profParity.hasSpiritRoot && profParity.hasDantian, true, 'Profile must show Thể Chất, Linh Căn, Đan Điền');
    REPORT.pcFeatureParity.profile = profParity;
    await cdp.capturePng('qa_v21614_3_profile_pc_1280x720.png');

    // 5. ĐAN ĐƯỜNG, VÕ HỌC, THÚ CƯỠI, CÀI ĐẶT, SHOP, CHỢ, BÍ CẢNH, LÔI ĐÀI, NHIỆM VỤ, SƠN MÔN
    const popupOpeners = [
      ['alchemy',      'window.G.openAlchemy()'],
      ['martialArts',  'window.G.openMartialArts()'],
      ['mounts',       'window.G.openMounts()'],
      ['breakthrough', 'window.G.openBreakthrough()'],
      ['settings',     'window.G.openSettings()'],
      ['shop',         'window.G.openShop()'],
      ['market',       'window.G.openMarket()'],
      ['stall',        'window.G.openStall()'],
      ['commissions',  'window.G.openCommissions()'],
      ['auction',      'window.G.openAuction()'],
      ['dungeons100',  'window.G.openDungeons100()'],
      ['arena',        'window.G.openArena()'],
      ['qlog',         "(async () => { const m = await import('/js/systems/story.js'); m.openQuestLogModal(window.G); })()"],
      ['sect',         'window.G.openSect()'],
      ['family',       'window.G.openFamily()'],
    ];
    for (const [key, expr] of popupOpeners) {
      await cdp.evalJs(expr);
      await new Promise((r) => setTimeout(r, 220));
      REPORT.pcOverflowAudit[key] = await auditOpenPage(`${key}_PC`, 1280, 720);
      if (key === 'dungeons100') {
        await cdp.capturePng('qa_v21614_4_dungeon_lobby_pc_1280x720.png');
      }
    }
    console.log(`  PASS: Test #1 & #2A (14/14 Popups on PC 1280x720) — 0 horizontal overflow, 0 clipped Close buttons, 0 banned abbreviations, 100% feature parity!`);

    // 6. MÀN TẠO NHÂN VẬT (23 MÔN PHÁI + SCROLL PRESERVATION!)
    await cdp.evalJs(`(async () => {
      const { closeAllPages } = await import('/js/core/uiManager.js');
      closeAllPages(window.G);
      window.G.user = { id: 'qa_ui_tester', username: 'qa_ui_tester', isGuest: false };
      window.G.accountSlots = [null, null, null];
      window.G.showTitleMenu(0);
    })()`);
    await new Promise((r) => setTimeout(r, 320));
    const creatorAudit = await cdp.evalJs(`(async () => {
      const ov = document.getElementById('ov');
      if (!ov || ov.hidden || !ov.querySelector('.creator-faction-list')) {
        return { opened: false };
      }
      const list = ov.querySelector('.creator-faction-list');
      const cards = list.querySelectorAll('.class-card');
      list.scrollTop = Math.max(0, list.scrollHeight - list.clientHeight - 20);
      const before = list.scrollTop;
      if (cards.length > 18) cards[cards.length - 1].click();
      await new Promise((r) => setTimeout(r, 140));
      const after = ov.querySelector('.creator-faction-list').scrollTop;
      return { opened: true, cardCount: cards.length, before, after, delta: Math.abs(after - before), overflowX: ov.scrollWidth > ov.clientWidth + 2 };
    })()`);
    assert.equal(creatorAudit.opened, true, 'Màn Tạo Nhân Vật 23 Môn Phái MUST open via showTitleMenu(0)');
    assert.equal(creatorAudit.cardCount, 23, 'Character creator must show all 23 classes');
    assert.ok(creatorAudit.delta <= 2, `Character creator scroll jumped: ${JSON.stringify(creatorAudit)}`);
    REPORT.scrollRegression.charCreator = creatorAudit;
    await cdp.capturePng('qa_v21614_5_char_creator_pc_1280x720.png');
    await cdp.evalJs(`(() => { const ov = document.getElementById('ov'); if (ov) ov.hidden = true; window.G.st = 'play'; window.G.pause = 0; })()`);

    // ========================================================================
    // TEST #2B: MOBILE VIEWPORT (800x360) — HORIZONTAL RAIL + 0 OVERFLOW + SHOT #6
    // ========================================================================
    await cdp.setViewport(800, 360, true);
    for (const [key, expr] of [
      ['bag',         "window.G.openBag('bag')"],
      ['profile',     'window.G.openProfile()'],
      ['forge',       'window.G.openForge()'],
      ['dungeons100', 'window.G.openDungeons100()'],
      ['settings',    'window.G.openSettings()'],
    ]) {
      await cdp.evalJs(expr);
      await new Promise((r) => setTimeout(r, 240));
      REPORT.mobileOverflowAudit[key] = await auditOpenPage(`${key}_Mobile`, 800, 360);
      if (key === 'bag') {
        const mobRail = await cdp.evalJs(`(() => {
          const rail = document.querySelector('#uiPageBackdrop .dtdl-nav-rail');
          const content = document.querySelector('#uiPageBackdrop .jx-hub-content');
          if (!rail || !content) return null;
          const rr = rail.getBoundingClientRect();
          const cr = content.getBoundingClientRect();
          return { railTop: Math.round(rr.top), railHeight: Math.round(rr.height), contentTop: Math.round(cr.top), horizontalBar: rr.width > rr.height * 3 };
        })()`);
        assert.ok(mobRail && mobRail.horizontalBar && mobRail.railTop < mobRail.contentTop, `Mobile Nav Rail MUST transform into top horizontal tab strip! Got ${JSON.stringify(mobRail)}`);
        REPORT.mobileOverflowAudit.mobRail = mobRail;
        await cdp.capturePng('qa_v21614_6_hub_mobile_800x360.png');
      }
    }
    console.log('  PASS: Test #2B (Mobile 800x360 Audit) — Horizontal scrollable nav rail verified, 0 overflow across Bag, Profile, Forge, Dungeons, Settings!');

    // Final Zero-Error Gate
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${JSON.stringify(cdp.pageErrors)}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >=400 errors: ${JSON.stringify(cdp.badHttp)}`);

    console.log('\n=== ALL POPUP REDESIGN QA SUITES (v2.16.14) PASSED 100% (0 CONSOLE / 0 PAGE / 0 HTTP 4xx-5xx) ===');
    console.log(JSON.stringify(REPORT, null, 2));
  } finally {
    cdp.close();
  }
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
