// Real Chrome CDP Mobile Popups Overhaul Audit (3 Mobile Viewports + Desktop PC)
// Tests 15 popups on 667x375, 800x360, 844x390 (Mobile) and 1280x720 (PC):
//   - 0 frame overflow (overflowPx <= 1)
//   - 0 sibling button/tab/text overlaps (overlapCount === 0)
//   - 0 PC shortcut trash strings ("Đóng (ESC)", "Tab Mở/Đóng", "Nhấn ESC") on Mobile
//   - 0 outer popup scroll & 0 nested scroll containers
//   - Strict 0-scroll on fixed/paginated popups (Auth, Bag, Warehouse, Profile, MartialArts,
//     Mounts, WorldMap, 100 Dungeons, Sect Disciples, Breakthrough, Settings)
//   - Captures visual screenshots on 800x360 & 844x390 when MOB_SHOT_DIR is set
//   - Confirms Desktop PC 1280x720 retains full PC UI + 0 console/page/HTTP errors

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.MOB_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MOBILE_VIEWPORTS = [
  { name: '667x375', width: 667, height: 375 },
  { name: '800x360', width: 800, height: 360 },
  { name: '844x390', width: 844, height: 390 },
];

const ZERO_SCROLL_POPUPS = new Set([
  'auth_login',
  'auth_register',
  'bag',
  'warehouse',
  'profile',
  'martialArts',
  'mounts',
  'worldMap',
  'dungeons100',
  'sect_disciples',
  'breakthrough',
  'settings',
]);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found');
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class TabCdp {
  constructor(port, targetId) {
    this.port = port;
    this.targetId = targetId;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400) this.httpErrors.push({ url, status });
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async setViewport(width, height, mobile = true) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expr}); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error');
    }
    return r.result?.value;
  }
  async waitFor(expr, timeoutMs = 15000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try {
        const v = await this.eval(expr);
        if (v) return v;
      } catch {}
      await sleep(120);
    }
    throw new Error(`waitFor timeout: ${expr}`);
  }
  async screenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function auditCurrentPopup(tab, rootSelector, popupName, expectZeroScroll) {
  return tab.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(rootSelector)});
    if (!root || root.hidden) return { ok: false, reason: 'root_missing' };
    const rRect = root.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const isVisible = (el) => {
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const b = el.getBoundingClientRect();
      return b.width >= 2 && b.height >= 2;
    };

    // 1. Check outer popup bounds against viewport
    let maxOverflowPx = Math.max(
      0,
      -rRect.left,
      -rRect.top,
      rRect.right - vw,
      rRect.bottom - vh
    );

    // 2. Check all scrollable containers & nested scroll
    const scrollables = [];
    const allEls = [root, ...root.querySelectorAll('*')];
    for (const el of allEls) {
      if (!isVisible(el)) continue;
      const cs = getComputedStyle(el);
      const ovY = cs.overflowY;
      const canScrollY = (ovY === 'auto' || ovY === 'scroll') && (el.scrollHeight > el.clientHeight + 2);
      if (canScrollY) scrollables.push(el);
    }

    let nestedScrollCount = 0;
    for (const child of scrollables) {
      for (const anc of scrollables) {
        if (anc !== child && anc.contains(child)) {
          nestedScrollCount++;
        }
      }
    }

    const bodyEl = root.querySelector('.ui-body');
    const outerScroll = (root.scrollHeight > root.clientHeight + 2 && (getComputedStyle(root).overflowY === 'auto' || getComputedStyle(root).overflowY === 'scroll'))
      || (bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 2 && (getComputedStyle(bodyEl).overflowY === 'auto' || getComputedStyle(bodyEl).overflowY === 'scroll'));

    // 3. Check sibling button / tab overlaps & frame overflow for direct interactive elements
    const parentGroups = new Map();
    const overflowDetails = [];
    for (const el of root.querySelectorAll('button, .ui-nav-tab, .ui-subtab, .mob-md-row, .mob-attr-row, .mob-setting-card, input, select')) {
      if (!isVisible(el)) continue;
      // Skip elements inside an actively scrollable container that are scrolled out of view
      const scAnc = el.closest('.ui-scroll, .ui-chat-feed, .ui-legacy-scroll');
      const clipRect = scAnc ? scAnc.getBoundingClientRect() : rRect;
      const b = el.getBoundingClientRect();
      if (!scAnc) {
        const ovL = clipRect.left - b.left;
        const ovR = b.right - clipRect.right;
        const ovT = clipRect.top - b.top;
        const ovB = b.bottom - clipRect.bottom;
        const m = Math.max(0, ovL, ovR, ovT, ovB);
        if (m > maxOverflowPx) maxOverflowPx = m;
        if (m > 2) {
          overflowDetails.push({ tag: el.tagName, cls: el.className, text: (el.textContent || '').trim().slice(0, 24), px: Math.round(m) });
        }
      }
      const p = el.parentElement;
      if (p) {
        if (!parentGroups.has(p)) parentGroups.set(p, []);
        parentGroups.get(p).push({ el, b });
      }
    }

    let overlapCount = 0;
    const overlapDetails = [];
    for (const [, list] of parentGroups.entries()) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i].b;
          const b = list[j].b;
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > 2 && oy > 2) {
            overlapCount++;
            overlapDetails.push({
              a: (list[i].el.textContent || list[i].el.className || '').trim().slice(0, 20),
              b: (list[j].el.textContent || list[j].el.className || '').trim().slice(0, 20),
              ox: Math.round(ox),
              oy: Math.round(oy),
            });
          }
        }
      }
    }

    // 4. PC Trash strings check on visible text
    const visibleText = root.innerText || '';
    const pcTrashPatterns = ['Đóng (ESC)', 'Tab Mở/Đóng', 'Nhấn ESC', 'Đóng Bản Đồ (ESC)'];
    const pcTrashHits = pcTrashPatterns.filter((pat) => visibleText.includes(pat));

    // 5. Strict zero-scroll check
    const totalScrollableCount = scrollables.length;
    const zeroScrollViolation = ${expectZeroScroll ? 'true' : 'false'} && (totalScrollableCount > 0 || root.scrollHeight > root.clientHeight + 2 || (bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 2));

    // 6. WCAG AAA contrast sample check
    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effBg = (el) => {
      let cur = el;
      while (cur && cur !== document.body) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.65) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 252, b: 224, a: 1 };
    };
    let wcagLow = [];
    for (const el of root.querySelectorAll('button, .ui-title, .mob-attr-name, .mob-md-row-title, .mob-setting-card-head')) {
      if (!isVisible(el) || el.disabled) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length < 2) continue;
      const fg = parseRgb(getComputedStyle(el).color);
      const bg = effBg(el);
      if (!fg || !bg) continue;
      const cr = contrast(fg, bg);
      if (cr < 4.5) wcagLow.push({ txt: txt.slice(0, 24), cr: +cr.toFixed(2) });
    }

    return {
      ok: maxOverflowPx <= 2 && overlapCount === 0 && pcTrashHits.length === 0 && !outerScroll && nestedScrollCount === 0 && !zeroScrollViolation && wcagLow.length === 0,
      popup: ${JSON.stringify(popupName)},
      viewport: vw + 'x' + vh,
      overflowPx: Math.round(maxOverflowPx * 10) / 10,
      overflowDetails: overflowDetails.slice(0, 4),
      overlapCount,
      overlapDetails: overlapDetails.slice(0, 4),
      pcTrashHits,
      outerScroll,
      nestedScrollCount,
      scrollableCount: totalScrollableCount,
      scrollableTags: scrollables.map((s) => s.className || s.id || s.tagName).slice(0, 5),
      zeroScrollViolation,
      wcagLowCount: wcagLow.length,
      wcagLow: wcagLow.slice(0, 4),
    };
  })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-mob-audit-'));
  const port = 9650 + Math.floor(Math.random() * 150);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=844,390',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const sfx = Date.now().toString(36).slice(-6);
  const acc = { u: `mob_${sfx}`, p: 'QaPass2026!', d: 'MobileQA' };
  const results = [];
  const failures = [];

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    const pageTarget = targets.find((t) => t.type === 'page');
    assert(pageTarget, 'No Chrome page target');
    tab = new TabCdp(port, pageTarget.id);
    await tab.connect();

    // 1. Audit Auth Login & Register on ALL 3 Mobile viewports BEFORE logging in!
    await tab.setViewport(800, 360, true);
    await tab.send('Page.navigate', { url: `${TARGET_URL}?t=${Date.now()}` });
    await tab.waitFor(`Boolean(document.querySelector('#authUser'))`, 18000);
    await sleep(300);

    for (const vp of MOBILE_VIEWPORTS) {
      await tab.setViewport(vp.width, vp.height, true);
      await tab.eval(`window.dispatchEvent(new Event('resize'))`);
      await sleep(180);

      // Login screen
      await tab.eval(`document.querySelector('[data-atab="login"]')?.click()`);
      await sleep(150);
      const rLogin = await auditCurrentPopup(tab, '#ov', 'auth_login', true);
      results.push(rLogin);
      if (!rLogin.ok) failures.push(rLogin);
      if (SHOT_DIR && vp.name === '800x360') await tab.screenshot(path.join(SHOT_DIR, `mob_800_auth_login.png`));

      // Register screen
      await tab.eval(`document.querySelector('[data-atab="register"]')?.click()`);
      await sleep(150);
      const rReg = await auditCurrentPopup(tab, '#ov', 'auth_register', true);
      results.push(rReg);
      if (!rReg.ok) failures.push(rReg);
      if (SHOT_DIR && vp.name === '800x360') await tab.screenshot(path.join(SHOT_DIR, `mob_800_auth_register.png`));
    }

    // 2. Register test account & enter world with rich test data (items, sect, disciples, points)
    await tab.setViewport(844, 390, true);
    await tab.eval(`(() => {
      document.querySelector('[data-atab="register"]').click();
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
      document.querySelector('button[data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.querySelector('#menu button[data-start], #menu button[data-enter], #menu button[data-create-slot]'))`, 22000);
    await tab.eval(`(() => {
      const n = document.getElementById('heroNameInp');
      if (n) n.value = 'KiếmTiênMob';
      const btn = document.querySelector('#menu button[data-start]') || document.querySelector('#menu button[data-enter]');
      if (btn) btn.click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);

    // Seed rich in-memory test state for thorough UI testing (items, warehouse, statPts, sect + disciples)
    await tab.eval(`(async () => {
      const itemsMod = await import('./js/config/items.js');
      const sectMod = await import('./js/systems/sectSystem.js');
      const G = window.G;
      if (G.controlMode !== 'mobile') G.toggleControlMode();
      G.D = null;
      const dlg = document.getElementById('dlg');
      if (dlg) dlg.hidden = true;
      G.P.gold = 99999;
      G.P.statPts = 35;
      G.P.lv = 35;
      for (let i = 0; i < 24; i++) G.P.bag.push(itemsMod.makeItem(i % 5));
      G.P.warehouse = [itemsMod.makeItem(3), itemsMod.makeItem(4), itemsMod.makeItem(2)];
      if (!G.P.sect || !G.P.sect.founded) {
        sectMod.foundSect(G.P, { name: 'Thanh Vân Tiên Môn', slogan: 'Kiếm Chỉ Thương Khung' });
      }
      if ((G.P.sect.disciples || []).length < 3) {
        sectMod.spawnApplicants(G.P.sect, 3);
        for (const ap of [...G.P.sect.applicants]) {
          sectMod.recruitApplicant(G.P, ap.id, 'outer');
        }
      }
      return true;
    })()`);
    await sleep(300);

    const POPUP_OPENERS = [
      { id: 'bag', open: `window.G.openBag('bag')` },
      { id: 'warehouse', open: `window.G.openBag('warehouse')` },
      { id: 'profile', open: `window.G.openProfile()` },
      { id: 'martialArts', open: `window.G.openMartialArts()` },
      { id: 'mounts', open: `window.G.openMounts()` },
      { id: 'worldMap', open: `window.G.openWorldMap('continent')` },
      { id: 'dungeons100', open: `window.G.openDungeons100('open')` },
      { id: 'sect_overview', open: `window.G.openSect()` },
      { id: 'sect_disciples', open: `(async () => { const m = await import('./js/systems/sectSystem.js'); m.openSectModal(window.G, 'disciples'); })()` },
      { id: 'market', open: `window.G.openMarket('market')` },
      { id: 'quests', open: `(async () => { const m = await import('./js/systems/story.js'); m.openQuestLogModal(window.G); })()` },
      { id: 'breakthrough', open: `(async () => { const m = await import('./js/systems/cultivation.js'); m.openRingSelectionModal(window.G, { label: 'Vạn Niên Hồn Hoàn', tier: 3, age: 12000 }); })()` },
      { id: 'settings', open: `window.G.openSettings()` },
      { id: 'chat', open: `document.getElementById('chatExpandBtn')?.click()` },
    ];

    // 3. Audit EVERY popup across ALL 3 Mobile viewports!
    for (const vp of MOBILE_VIEWPORTS) {
      await tab.setViewport(vp.width, vp.height, true);
      await tab.eval(`window.dispatchEvent(new Event('resize'))`);
      await sleep(150);

      for (const p of POPUP_OPENERS) {
        await tab.eval(`window.G.closeAllPages?.()`);
        await tab.eval(p.open);
        await tab.waitFor(`Boolean(document.querySelector('.ui-page') && !document.getElementById('uiPageBackdrop')?.hidden)`, 6000);
        await sleep(220);

        const res = await auditCurrentPopup(tab, '.ui-page', p.id, ZERO_SCROLL_POPUPS.has(p.id));
        results.push(res);
        if (!res.ok) failures.push(res);

        // Capture visual screenshots on 800x360 and 844x390 for manual visual inspection
        if (SHOT_DIR && (vp.name === '800x360' || (vp.name === '844x390' && ['bag', 'profile', 'martialArts', 'worldMap', 'dungeons100', 'sect_disciples', 'settings'].includes(p.id)))) {
          await tab.screenshot(path.join(SHOT_DIR, `mob_${vp.name.split('x')[0]}_${p.id}.png`));
        }

        // Extra WorldMap Mobile Drawer test on 800x360
        if (p.id === 'worldMap' && vp.name === '800x360') {
          const drawerWorks = await tab.eval(`(() => {
            const pg = document.querySelector('.ui-page');
            const aside = pg?.querySelector('aside.ui-panel');
            const fab = pg?.querySelector('#wmapMobDrawerBtn');
            const hiddenBefore = aside ? getComputedStyle(aside).display === 'none' : false;
            fab?.click();
            const shownAfter = aside ? getComputedStyle(aside).display !== 'none' : false;
            pg?.querySelector('#wmapMobDrawerClose')?.click();
            const hiddenClosed = aside ? getComputedStyle(aside).display === 'none' : false;
            return hiddenBefore && shownAfter && hiddenClosed;
          })()`);
          assert.equal(drawerWorks, true, 'WorldMap mobile drawer FAB toggle failed');
        }
      }
    }

    // 4. Desktop PC 1280x720 Regression Check
    await tab.setViewport(1280, 720, false);
    await tab.eval(`(() => { if (window.G.controlMode !== 'pc') window.G.toggleControlMode(); window.dispatchEvent(new Event('resize')); return true; })()`);
    await sleep(200);
    await tab.eval(`window.G.openSettings()`);
    await sleep(220);
    const pcCheck = await tab.eval(`(() => ({
      isMobileClass: document.documentElement.classList.contains('is-mobile'),
      hasKeybindTable: Boolean(document.querySelector('.ui-kbd-table')),
      hasFooter: Boolean(document.querySelector('.ui-footer') && getComputedStyle(document.querySelector('.ui-footer')).display !== 'none'),
      overflowX: document.querySelector('.ui-page').scrollWidth > document.querySelector('.ui-page').clientWidth + 2,
    }))()`);
    assert.equal(pcCheck.isMobileClass, false, 'Desktop 1280x720 must NOT have is-mobile class');
    assert.equal(pcCheck.hasKeybindTable, true, 'Desktop 1280x720 Settings must preserve keybinding table');
    assert.equal(pcCheck.hasFooter, true, 'Desktop 1280x720 must preserve full PC footer');
    assert.equal(pcCheck.overflowX, false, 'Desktop 1280x720 must have 0 horizontal overflow');

    const summary = {
      ok: failures.length === 0 && tab.consoleErrors.length === 0 && tab.pageErrors.length === 0 && tab.httpErrors.length === 0,
      url: TARGET_URL,
      totalAudits: results.length,
      passedAudits: results.filter((r) => r.ok).length,
      failedCount: failures.length,
      failures,
      pcCheck,
      consoleErrors: tab.consoleErrors,
      pageErrors: tab.pageErrors,
      httpErrors: tab.httpErrors,
    };
    console.log(JSON.stringify(summary, null, 2));
    assert.equal(failures.length, 0, `Mobile popup audit failed on ${failures.length} checks`);
    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP errors: ${JSON.stringify(tab.httpErrors)}`);
  } finally {
    tab?.close();
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('MOBILE_POPUPS_AUDIT_FAILED:', err);
  process.exit(1);
});

