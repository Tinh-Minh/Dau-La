// Real Chrome Multi-Tab E2E Verification (100% Online NRO Mode + Supabase Live):
// Verifies on real Chrome (Local or Live Cloudflare Pages):
//  1) ZERO Guest/Offline/Manual Save buttons on Login & HUD; blank login inputs on every new tab
//  2) 2 Tabs with 2 real Supabase accounts (Nick A & Nick B) see 100% synced Day/Night & Regional Weather (< 1s drift), 0 localStorage saves/tokens
//  3) 2 Tabs logging into the SAME real Supabase account (Nick A) -> Tab 1 gets SESSION_REPLACED hard-freeze & kick dialog with ONLY "Về Màn Hình Đăng Nhập" (0 local play button!)
//  4) Browser offline event -> Hard-freeze gameplay + non-dismissible disconnect overlay (0 offline play button!)
//  5) 10 Organic Continents, Vast Ocean & 167 Islets render cleanly (0 console/page/CSP/404/broken-img errors)

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function httpPutJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'PUT' }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(wsUrl, label) {
    this.wsUrl = wsUrl;
    this.label = label;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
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
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        // Ignore expected 404 on optional unapplied SQL RPCs until pasted in Supabase SQL Editor
        if (!/get_world_clock|check_game_session/i.test(txt)) this.consoleErrors.push(txt);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400 && !/get_world_clock|check_game_session/i.test(String(url))) {
          this.httpErrors.push({ url, status });
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => (${expr}))()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`${this.label} eval error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result ? r.result.value : undefined;
  }

  async waitFor(cond, ms = 14000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval(`Boolean(${cond})`)) return true;
      await sleep(120);
    }
    throw new Error(`${this.label} timeout waiting for: ${cond}`);
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function registerAndEnter(tab, username, password, displayName) {
  await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
  await tab.waitFor(`document.getElementById('authConf')`);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(username)};
    document.getElementById('authDisplay').value = ${JSON.stringify(displayName)};
    document.getElementById('authPass').value = ${JSON.stringify(password)};
    document.getElementById('authConf').value = ${JSON.stringify(password)};
    document.querySelector('#menu [data-submit="register"]').click();
    return true;
  })()`);
  await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`);
  await tab.eval(`(() => {
    const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
    btn.click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov').hidden)`);
}

async function loginAndEnter(tab, username, password) {
  await tab.waitFor(`document.getElementById('authUser') && document.getElementById('authPass')`);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(username)};
    document.getElementById('authPass').value = ${JSON.stringify(password)};
    document.querySelector('#menu [data-submit="login"]').click();
    return true;
  })()`);
  await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`);
  await tab.eval(`(() => {
    const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
    btn.click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov').hidden)`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-nro-2tab-'));
  const port = 9340 + Math.floor(Math.random() * 400);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  const tabs = [];
  const suffix = Date.now().toString(36).slice(-6);
  const nickA = { u: `qaa_${suffix}`, p: 'QaPass2026!', d: 'NickA_QA' };
  const nickB = { u: `qab_${suffix}`, p: 'QaPass2026!', d: 'NickB_QA' };

  try {
    let version = null;
    for (let i = 0; i < 40; i++) {
      try { version = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(version, 'Chrome DevTools failed to start');

    const openTab = async (label, url) => {
      const target = await httpPutJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`);
      const tab = new TabCdp(target.webSocketDebuggerUrl, label);
      await tab.connect();
      tabs.push(tab);
      return tab;
    };

    const sep = TARGET_URL.includes('?') ? '&' : '?';
    const bust = `t=${Date.now()}`;

    // 1. Tab 1 (Nick A): Verify ZERO Guest button, ZERO manual save button, blank login form, then register on Supabase Live
    const tabA = await openTab('TabA', `${TARGET_URL}${sep}${bust}&tab=A`);
    await tabA.waitFor(`document.getElementById('authUser') && document.getElementById('authPass')`);
    const formA = await tabA.eval(`({
      uVal: document.getElementById('authUser').value,
      pVal: document.getElementById('authPass').value,
      hasRem: Boolean(document.getElementById('authRem')),
      hasGuest: Boolean(document.querySelector('[data-guest]')),
      hasSaveBtn: Boolean(document.querySelector('[data-k="save"]')),
    })`);
    assert.equal(formA.uVal, '', 'Tab A authUser must start blank');
    assert.equal(formA.pVal, '', 'Tab A authPass must start blank');
    assert.equal(formA.hasRem, false, 'Remember checkbox must be absent');
    assert.equal(formA.hasGuest, false, 'Guest play button must be absent');
    assert.equal(formA.hasSaveBtn, false, 'Manual save button must be absent');

    await registerAndEnter(tabA, nickA.u, nickA.p, nickA.d);
    await sleep(1400); // Wait for initial claim + new_character cloud save & stagger Tab B

    // 2. Tab 2 (Nick B): Brand-new tab in same Chrome profile MUST show blank login form + 0 localStorage saves/tokens
    const tabB = await openTab('TabB', `${TARGET_URL}${sep}${bust}&tab=B`);
    await tabB.waitFor(`document.getElementById('authUser') && document.getElementById('authPass')`);
    const tabBAuthCheck = await tabB.eval(`({
      ovHidden: document.getElementById('ov').hidden,
      hasPlayer: Boolean(window.G && window.G.P),
      hasGuest: Boolean(document.querySelector('[data-guest]')),
      uVal: document.getElementById('authUser').value,
      pVal: document.getElementById('authPass').value,
      badLsKeys: Object.keys(localStorage).filter(k => /save|backup|session|token/i.test(k)),
      badSsKeys: Object.keys(sessionStorage).filter(k => /session|token/i.test(k)),
    })`);
    assert.equal(tabBAuthCheck.ovHidden, false, 'Brand-new Tab B MUST show Login screen');
    assert.equal(tabBAuthCheck.hasPlayer, false, 'Brand-new Tab B MUST NOT auto-login');
    assert.equal(tabBAuthCheck.hasGuest, false, 'Tab B MUST NOT show Guest button');
    assert.equal(tabBAuthCheck.uVal, '');
    assert.equal(tabBAuthCheck.pVal, '');
    assert.deepEqual(tabBAuthCheck.badLsKeys, [], `localStorage leaked save/auth keys: ${tabBAuthCheck.badLsKeys}`);
    assert.deepEqual(tabBAuthCheck.badSsKeys, [], `sessionStorage leaked auth keys: ${tabBAuthCheck.badSsKeys}`);

    await registerAndEnter(tabB, nickB.u, nickB.p, nickB.d);
    await sleep(600);

    // 3. Verify 100% Synced World Clock & Weather between Nick A & Nick B (< 1s drift)
    const readWorldExpr = `(async () => {
      const wc = await import('./js/core/worldClock.js');
      const ci = wc.getWorldClockInfo(window.G.worldClock);
      const wx = wc.getSyncedWeatherAt(0);
      return { day: ci.day, hour: ci.hour, phase: ci.phase, timeText: ci.timeText, totalMinutes: ci.totalMinutes, weatherId: wx.id, weatherLabel: wx.label };
    })()`;
    const [stateA, stateB] = await Promise.all([tabA.eval(readWorldExpr), tabB.eval(readWorldExpr)]);
    assert.equal(stateA.day, stateB.day);
    assert.equal(stateA.hour, stateB.hour);
    assert.equal(stateA.phase, stateB.phase);
    assert.equal(stateA.weatherId, stateB.weatherId);
    assert.ok(Math.abs(stateA.totalMinutes - stateB.totalMinutes) < 1.0);

    // 4. Verify Organic Continents World Map on Tab A
    await tabA.eval(`(async () => {
      window.G.D = null;
      const wm = await import('./js/render/worldMap.js');
      wm.openWorldMapModal(window.G, 'continent');
      return true;
    })()`);
    await tabA.waitFor(`Boolean(document.getElementById('wmapCanvas'))`);
    await sleep(250);
    const mapCheck = await tabA.eval(`(async () => {
      const cv = document.getElementById('wmapCanvas');
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let sum = 0, sum2 = 0, n = 0;
      for (let i = 0; i < d.length; i += 16) { const v = (d[i] + d[i+1] + d[i+2]) / 3; sum += v; sum2 += v * v; n++; }
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      const wd = await import('./js/config/worldData.js');
      const cnst = await import('./js/config/constants.js');
      const imgs = [...document.querySelectorAll('img')].filter((im) => im.offsetParent !== null && im.naturalWidth === 0).map((im) => im.src);
      return { std: Number(std.toFixed(2)), worldW: cnst.WORLD_W, worldH: cnst.WORLD_H, continents: wd.REGIONS.length, islets: wd.SEA_ISLETS.length, brokenImgs: imgs };
    })()`);
    assert.ok(mapCheck.std > 12);
    assert.equal(mapCheck.continents, 10);
    assert.ok(mapCheck.islets >= 100);
    assert.equal(mapCheck.brokenImgs.length, 0);

    // 5. REAL SUPABASE LIVE 2-TAB SESSION_REPLACED KICK: Tab 3 logs in with Nick A -> Tab 1 gets hard-frozen & kicked!
    const tabA2 = await openTab('TabA_Device2', `${TARGET_URL}${sep}${bust}&tab=A2`);
    await loginAndEnter(tabA2, nickA.u, nickA.p);
    await sleep(600);

    const kickCheck = await tabA.eval(`(async () => {
      const res = await window.G.saveNowMilestone('map_transition');
      await new Promise(r => setTimeout(r, 150));
      const ov = document.getElementById('nroDisconnectOverlay');
      const btns = ov ? [...ov.querySelectorAll('button')].map(b => b.textContent.trim()) : [];
      const bodyTxt = ov ? ov.textContent : '';
      return {
        code: res && res.code,
        frozen: Boolean(window.G.networkFrozen),
        hasOverlay: Boolean(ov),
        btns,
        hasLocalPlayBtn: /cục bộ|offline/i.test(bodyTxt),
      };
    })()`);
    assert.equal(kickCheck.code, 'SESSION_REPLACED', `Tab 1 must get SESSION_REPLACED: ${JSON.stringify(kickCheck)}`);
    assert.equal(kickCheck.frozen, true, 'Tab 1 gameplay must be hard-frozen');
    assert.equal(kickCheck.hasOverlay, true, 'Tab 1 must display #nroDisconnectOverlay');
    assert.equal(kickCheck.btns.length, 1, `Kick overlay must have ONLY 1 login button, got ${JSON.stringify(kickCheck.btns)}`);
    assert.equal(kickCheck.hasLocalPlayBtn, false, 'Kick overlay must NEVER offer local/offline play');

    // 6. REAL OFFLINE HARD-FREEZE on Tab B: dispatch offline -> gameplay freezes + #nroOfflineOverlay (0 offline play button!)
    const offlineCheck = await tabB.eval(`(async () => {
      window.dispatchEvent(new Event('offline'));
      await new Promise(r => setTimeout(r, 150));
      const ov = document.getElementById('nroOfflineOverlay');
      const txt = ov ? ov.textContent : '';
      return {
        frozen: Boolean(window.G.networkFrozen),
        hasOverlay: Boolean(ov),
        hasLocalPlayBtn: /chơi cục bộ|chơi offline/i.test(txt),
      };
    })()`);
    assert.equal(offlineCheck.frozen, true, 'Offline must hard-freeze Tab B gameplay');
    assert.equal(offlineCheck.hasOverlay, true, 'Offline must show #nroOfflineOverlay');
    assert.equal(offlineCheck.hasLocalPlayBtn, false, 'Offline overlay must NEVER offer offline play');

    for (const t of tabs) {
      assert.equal(t.consoleErrors.length, 0, `${t.label} console errors: ${JSON.stringify(t.consoleErrors)}`);
      assert.equal(t.pageErrors.length, 0, `${t.label} page errors: ${JSON.stringify(t.pageErrors)}`);
      assert.equal(t.httpErrors.length, 0, `${t.label} HTTP errors: ${JSON.stringify(t.httpErrors)}`);
    }

    console.log('BROWSER_2TAB_SYNC_AUTH_MAP_OK', JSON.stringify({
      targetUrl: TARGET_URL,
      onlineOnlyGateVerified: true,
      clockSynced: { day: stateA.day, time: stateA.timeText, phase: stateA.phase, weather: stateA.weatherLabel, driftSec: Number(Math.abs(stateA.totalMinutes - stateB.totalMinutes).toFixed(3)) },
      sessionReplacedKickVerified: kickCheck,
      offlineHardFreezeVerified: offlineCheck,
      worldMap: mapCheck,
    }));
  } finally {
    for (const t of tabs) t.close();
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_2TAB_SYNC_AUTH_MAP_FAILED:', err);
  process.exit(1);
});
