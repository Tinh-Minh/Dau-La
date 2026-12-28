import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

const ROOT = process.cwd();
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080';

// ============================================================================
// PART 1: STATIC ISOLATION AUDIT
// ============================================================================
function runStaticAudit() {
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
    /^js\/render\/hud\.js$/,
    /^database\//,
    /^js\/entities\/companion\.js$/,
    /^js\/systems\/companion/,
    /^js\/systems\/tradeUI\.js$/,
    /^js\/systems\/tradeHubShell\.js$/,
    /^js\/systems\/currencyStore\.js$/,
  ];
  for (const f of changedFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(f), `FORBIDDEN file modified: ${f}`);
    }
  }
  console.log('  PASS [Static Audit]: 0 forbidden files modified (strict isolation verified).');
}

// ============================================================================
// CHROME CDP HELPER (Native Node 24 WebSocket)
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

async function startCdp(port = 9291) {
  const userDataDir = path.join(ARTIFACT_DIR, 'scratch', `chrome_v21617_${Date.now()}`);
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

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  const setViewport = async (width, height, mobile = false) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await evalJs(`(() => {
      document.body.classList.toggle('is-mobile', ${mobile});
      document.documentElement.classList.toggle('is-mobile', ${mobile});
      document.body.classList.toggle('mode-mobile', ${mobile});
      document.body.classList.toggle('mode-pc', ${!mobile});
      window.dispatchEvent(new Event('resize'));
    })()`);
    await new Promise((r) => setTimeout(r, 150));
  };

  const capturePng = async (fileName) => {
    const outPath = path.join(ARTIFACT_DIR, fileName);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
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
  console.log('=== QA SUITE v2.16.17: PERSONAL HUB 9-TAB RAIL (RÈN PHÁP BẢO & ĐAN LÔ UNIFIED) ===');
  runStaticAudit();

  const cdp = await startCdp(9291);
  try {
    await cdp.setViewport(1280, 720, false);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/game.html?qa_v21617=${Date.now()}` });
    await new Promise((r) => setTimeout(r, 1400));

    // Boot realistic player with 24+ equipment items for scroll verification
    const booted = await cdp.evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.G && window.G.cam && typeof window.G.openPersonalHub === 'function') break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { EQUIPMENT_SETS_40, buildSetPieceStats, buildSetPieceName } = await import('/js/data/equipmentSets40.js');
      const { makeMaterial } = await import('/js/config/items.js');

      G.soulIdx = 3;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.gender = 'male';
      G.P = createPlayer('Thiên Kiếm Đế', G.sp.id);
      G.P.lv = 92; G.P.factionId = G.sp.id;
      G.P.gold = 3580; G.P.spiritCrystal = 24;
      G.P.bag = [];

      const mkPiece = (setDef, slot, enh, id) => {
        const stats = buildSetPieceStats(setDef, slot);
        return {
          id,
          n: buildSetPieceName(setDef, slot),
          s: slot,
          t: Math.min(5, Math.max(2, setDef.tier || 3)),
          lv: setDef.minLv || 50,
          setId: setDef.setId,
          setName: setDef.setName,
          weaponType: slot === 'weapon' ? 'sword' : undefined,
          enh,
          st: stats,
          ...stats,
          price: 400,
        };
      };
      G.P.eq.weapon = mkPiece(EQUIPMENT_SETS_40[4], 'weapon', 9, 'qa_eq_wep');
      G.P.eq.armor = mkPiece(EQUIPMENT_SETS_40[4], 'armor', 7, 'qa_eq_arm');
      for (let i = 0; i < 20; i++) {
        const sDef = EQUIPMENT_SETS_40[i % EQUIPMENT_SETS_40.length];
        const slots = ['weapon', 'armor', 'helm', 'boots', 'ring', 'belt'];
        G.P.bag.push(mkPiece(sDef, slots[i % slots.length], i % 7, 'qa_bag_eq_' + i));
      }
      G.P.bag.push(makeMaterial('enhance_stone', 25));
      G.P.bag.push(makeMaterial('protect_charm', 4));
      G.P.bag.push(makeMaterial('herb_100', 12));
      G.P.bag.push(makeMaterial('beast_core', 6));

      recalcStats(G.P, G.sp);
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      return Boolean(G.P && typeof G.openPersonalHub === 'function');
    })()`);
    assert.equal(booted, true, 'Game failed to boot with openPersonalHub');

    // ------------------------------------------------------------------------
    // TEST 1: BỐI BAO — 9 UNIFORM RAIL TABS + NO DUPLICATE BUTTONS UNDER LỰC CHIẾN
    // ------------------------------------------------------------------------
    await cdp.evalJs(`window.G.openBag('bag')`);
    await new Promise((r) => setTimeout(r, 220));
    const bagAudit = await cdp.evalJs(`(() => {
      const hub = document.querySelector('[data-personal-hub="1"]');
      const rail = hub.querySelector('.jx-hub-vrail');
      const tabs = [...rail.querySelectorAll('[data-hub-tab]')].map((b) => {
        const cs = getComputedStyle(b);
        const r = b.getBoundingClientRect();
        return {
          id: b.dataset.hubTab,
          label: b.textContent.trim().replace(/\\s+/g, ' '),
          h: Math.round(r.height),
          w: Math.round(r.width),
          radius: cs.borderRadius,
          fontSize: cs.fontSize,
          bottom: Math.round(r.bottom),
        };
      });
      const railRect = rail.getBoundingClientRect();
      const utils = [...hub.querySelectorAll('.jx-paperdoll-utils button')].map((b) => ({
        act: b.dataset.act,
        text: b.textContent.trim(),
      }));
      const modalCount = document.querySelectorAll('#uiPageBackdrop .ui-page').length;
      return {
        tabCount: tabs.length,
        tabIds: tabs.map((t) => t.id),
        tabs,
        lastTabVisibleInsideRail: tabs.length > 0 && tabs[tabs.length - 1].bottom <= Math.round(railRect.bottom) + 2,
        utils,
        hasOldAlchemyBtn: Boolean(hub.querySelector('.jx-paperdoll-utils [data-act="open_alchemy"]')),
        hasOldForgeBtn: Boolean(hub.querySelector('.jx-paperdoll-utils [data-act="open_forge"]')),
        modalCount,
      };
    })()`);

    assert.equal(bagAudit.tabCount, 9, `Must have strictly 9 tabs in PersonalHub rail, got ${bagAudit.tabCount}`);
    assert.deepEqual(bagAudit.tabIds, ['bag', 'warehouse', 'profile', 'martialArts', 'mounts', 'forging', 'alchemy', 'breakthrough', 'settings']);
    assert.equal(bagAudit.lastTabVisibleInsideRail, true, 'All 9 tabs including Cài Đặt must fit cleanly inside PC 1280x720 rail!');
    assert.equal(bagAudit.hasOldAlchemyBtn, false, 'Old duplicate Đan Lô button under LỰC CHIẾN must be removed!');
    assert.equal(bagAudit.hasOldForgeBtn, false, 'Old duplicate Pháp Bảo button under LỰC CHIẾN must be removed!');
    assert.equal(bagAudit.utils.length, 1, 'Only Chỉ Số button should remain under LỰC CHIẾN');
    assert.equal(bagAudit.modalCount, 1, 'Must have strictly 1 modal open');

    // Exact style parity between Rèn Pháp Bảo / Đan Lô and Thú Cưỡi / Đột Phá
    const mountsT = bagAudit.tabs.find((t) => t.id === 'mounts');
    const forgeT = bagAudit.tabs.find((t) => t.id === 'forging');
    const alchT = bagAudit.tabs.find((t) => t.id === 'alchemy');
    const breakT = bagAudit.tabs.find((t) => t.id === 'breakthrough');
    for (const t of [forgeT, alchT, breakT]) {
      assert.equal(t.w, mountsT.w, `Width mismatch on ${t.id}`);
      assert.ok(Math.abs(t.h - mountsT.h) <= 1, `Height mismatch on ${t.id}: ${t.h} vs ${mountsT.h}`);
      assert.equal(t.radius, mountsT.radius, `Border-radius mismatch on ${t.id}`);
      assert.equal(t.fontSize, mountsT.fontSize, `Font-size mismatch on ${t.id}`);
    }
    await cdp.capturePng('qa_v21617_1_personal_hub_bag_9tabs_pc.png');
    console.log('  PASS [Shot 1 PC]: Bối Bao — 9/9 uniform tabs visible (Rèn Pháp Bảo & Đan Lô match Thú Cưỡi/Đột Phá 100%), 0 duplicate buttons under LỰC CHIẾN.');

    // ------------------------------------------------------------------------
    // TEST 2: CLICK RÈN PHÁP BẢO -> VERIFY EMBEDDED IN HUB, NO DUP SUBTABS, SCROLL PRESERVATION
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-hub-tab="forging"]').click()`);
    await new Promise((r) => setTimeout(r, 240));
    const forgeAudit = await cdp.evalJs(`(async () => {
      const hub = document.querySelector('[data-personal-hub="1"]');
      const page = document.querySelector('.ui-page');
      const modalCount = document.querySelectorAll('#uiPageBackdrop .ui-page').length;
      const dupHeaderTabs = page.querySelectorAll('.ui-header .ui-nav-tab').length;
      const hasEnhanceCta = Boolean(hub.querySelector('[data-fgact="enhance"]'));
      const hasCraftWpn = Boolean(hub.querySelector('[data-fgact="craft_wpn"]'));
      const hasBuyStone = Boolean(hub.querySelector('[data-fgact="buy_stone"]'));
      const title = hub.querySelector('.jx-inv-title')?.textContent?.trim() || '';
      // Test scrollTop preservation when selecting an equipment item near the bottom
      const scroller = hub.querySelector('[data-scroll-key="fg_equip_list"]');
      scroller.scrollTop = 220;
      const beforeScroll = scroller.scrollTop;
      const targetBtn = hub.querySelector('[data-fgsel="qa_bag_eq_14"]');
      targetBtn.click();
      await new Promise((r) => setTimeout(r, 120));
      const afterScroller = document.querySelector('[data-scroll-key="fg_equip_list"]');
      const afterScroll = afterScroller ? afterScroller.scrollTop : -1;
      const overflowX = Math.round(page.scrollWidth - page.clientWidth);
      return {
        activeTab: hub.dataset.hubActive,
        modalCount, dupHeaderTabs, hasEnhanceCta, hasCraftWpn, hasBuyStone,
        title, beforeScroll, afterScroll, overflowX,
      };
    })()`);
    assert.equal(forgeAudit.activeTab, 'forging');
    assert.equal(forgeAudit.modalCount, 1, 'Must remain 1 modal (no stacked modal)');
    assert.equal(forgeAudit.dupHeaderTabs, 0, 'Must have 0 duplicate horizontal subtabs inside Forge');
    assert.equal(forgeAudit.hasEnhanceCta, true, 'Enhance button must be present');
    assert.equal(forgeAudit.hasCraftWpn, true, 'Craft weapon button must be present');
    assert.equal(forgeAudit.hasBuyStone, true, 'Buy stone button must be present');
    assert.ok(forgeAudit.overflowX <= 2, `Forge overflowX=${forgeAudit.overflowX}`);
    assert.ok(forgeAudit.beforeScroll > 0 && Math.abs(forgeAudit.afterScroll - forgeAudit.beforeScroll) <= 6, `Forge scroll jumped: ${forgeAudit.beforeScroll} -> ${forgeAudit.afterScroll}`);
    await cdp.capturePng('qa_v21617_2_personal_hub_forging_pc.png');
    console.log(`  PASS [Shot 2 PC]: Rèn Pháp Bảo — "${forgeAudit.title}", 1 modal, 0 dup tabs, scroll preserved (${forgeAudit.beforeScroll}->${forgeAudit.afterScroll}), 0 overflow.`);

    // ------------------------------------------------------------------------
    // TEST 3: CLICK ĐAN LÔ -> VERIFY EMBEDDED IN HUB, NO DUP SUBTABS, ALL FEATURES INTACT
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-hub-tab="alchemy"]').click()`);
    await new Promise((r) => setTimeout(r, 240));
    const alchAudit = await cdp.evalJs(`(() => {
      const hub = document.querySelector('[data-personal-hub="1"]');
      const page = document.querySelector('.ui-page');
      const modalCount = document.querySelectorAll('#uiPageBackdrop .ui-page').length;
      const dupHeaderTabs = page.querySelectorAll('.ui-header .ui-nav-tab').length;
      const hasBrewBtn = Boolean(hub.querySelector('#alBrewBtn'));
      const hasFurnaces = hub.querySelectorAll('[data-alfurn]').length;
      const hasRecipes = hub.querySelectorAll('[data-alrec]').length;
      const title = hub.querySelector('.jx-inv-title')?.textContent?.trim() || '';
      const overflowX = Math.round(page.scrollWidth - page.clientWidth);
      return {
        activeTab: hub.dataset.hubActive,
        modalCount, dupHeaderTabs, hasBrewBtn, hasFurnaces, hasRecipes, title, overflowX,
      };
    })()`);
    assert.equal(alchAudit.activeTab, 'alchemy');
    assert.equal(alchAudit.modalCount, 1);
    assert.equal(alchAudit.dupHeaderTabs, 0, 'Must have 0 duplicate horizontal subtabs inside Alchemy');
    assert.equal(alchAudit.hasBrewBtn, true, 'Brew button must be present');
    assert.ok(alchAudit.hasFurnaces >= 4, `Expected furnaces list, got ${alchAudit.hasFurnaces}`);
    assert.ok(alchAudit.hasRecipes >= 4, `Expected recipes list, got ${alchAudit.hasRecipes}`);
    assert.ok(alchAudit.overflowX <= 2, `Alchemy overflowX=${alchAudit.overflowX}`);
    await cdp.capturePng('qa_v21617_3_personal_hub_alchemy_pc.png');
    console.log(`  PASS [Shot 3 PC]: Đan Lô — "${alchAudit.title}", ${alchAudit.hasRecipes} recipes, ${alchAudit.hasFurnaces} furnaces, 0 dup tabs, 0 overflow.`);

    // ------------------------------------------------------------------------
    // TEST 4: FULL TAB CYCLE & EXTERNAL CALLERS (openForging / openAlchemy) + MOBILE 800×360
    // ------------------------------------------------------------------------
    const cycleRes = await cdp.evalJs(`(async () => {
      const seq = ['mounts', 'breakthrough', 'bag', 'forging', 'alchemy'];
      const states = [];
      for (const id of seq) {
        document.querySelector('[data-hub-tab="' + id + '"]').click();
        await new Promise((r) => setTimeout(r, 120));
        states.push({
          expected: id,
          actual: document.querySelector('[data-personal-hub="1"]')?.dataset.hubActive,
          modals: document.querySelectorAll('#uiPageBackdrop .ui-page').length,
        });
      }
      // Close all, then invoke external entrypoints openForging() & openAlchemy()
      window.G.closeAllPages();
      await new Promise((r) => setTimeout(r, 80));
      window.G.openForging();
      await new Promise((r) => setTimeout(r, 140));
      const extForge = document.querySelector('[data-personal-hub="1"]')?.dataset.hubActive;
      window.G.openAlchemy();
      await new Promise((r) => setTimeout(r, 140));
      const extAlch = document.querySelector('[data-personal-hub="1"]')?.dataset.hubActive;
      return { states, extForge, extAlch };
    })()`);
    for (const s of cycleRes.states) {
      assert.equal(s.actual, s.expected, `Tab cycle mismatch: expected ${s.expected}, got ${s.actual}`);
      assert.equal(s.modals, 1, `Expected 1 modal on ${s.expected}`);
    }
    assert.equal(cycleRes.extForge, 'forging', 'External openForging() must open PersonalHub on forging tab');
    assert.equal(cycleRes.extAlch, 'alchemy', 'External openAlchemy() must open PersonalHub on alchemy tab');

    // Mobile 800×360 horizontal scrollable 9-tab rail check
    await cdp.setViewport(800, 360, true);
    for (const tid of ['bag', 'forging', 'alchemy']) {
      await cdp.evalJs(`window.G.openPersonalHub('${tid}')`);
      await new Promise((r) => setTimeout(r, 160));
      const mob = await cdp.evalJs(`(() => {
        const page = document.querySelector('.ui-page');
        const hub = document.querySelector('[data-personal-hub="1"]');
        return {
          active: hub?.dataset.hubActive,
          tabs: hub?.querySelectorAll('[data-hub-tab]').length || 0,
          overflowX: page ? Math.round(page.scrollWidth - page.clientWidth) : 999,
        };
      })()`);
      assert.equal(mob.active, tid);
      assert.equal(mob.tabs, 9, `Mobile must have 9 tabs on ${tid}`);
      assert.ok(mob.overflowX <= 2, `Mobile overflowX=${mob.overflowX} on ${tid}`);
    }
    console.log('  PASS [Cycle + External + Mobile 800x360]: All 9 tabs & external openForging/openAlchemy verified with 0 overflow!');

    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join(' | ')}`);
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join(' | ')}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >= 400 errors: ${JSON.stringify(cdp.badHttp)}`);
    console.log('=== ALL v2.16.17 PERSONAL HUB 9-TAB AUDITS PASSED 100% (0 ERRORS · 3 SCREENSHOTS SAVED) ===');
  } finally {
    cdp.close();
  }
})();
