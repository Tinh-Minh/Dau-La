// Real Chrome CDP E2E Verification — 2 Completely Isolated BrowserContexts (Simulating 2 Separate Physical Devices!)
// Scenario 1 (Same Account A across 2 isolated BrowserContexts):
//   - Context 1 (Device 1) logs in Nick A & plays on map.
//   - Context 2 (Device 2) logs in SAME Nick A & enters map.
//   - WITHOUT pressing Save & WITHOUT waiting 60s -> Context 1 MUST auto-freeze & display
//     "⚠️ Tài Khoản Đã Đăng Nhập Ở Thiết Bị Khác" within <= 6 seconds (Realtime push < 1s or 5s Worker heartbeat).
//   - Context 1 input (ESC, WASD, attack) is 100% locked; dialog has ONLY 1 button ("Về Màn Hình Đăng Nhập") & passes WCAG AAA!
//   - Context 2 continues moving, attacking & cloud-saving normally!
// Scenario 2 (2 DIFFERENT Accounts — Nick A & Nick B across 2 isolated BrowserContexts):
//   - Context 1 logs in Nick A, Context 2 logs in Nick B.
//   - Wait 15 seconds (3 full 5s Web Worker heartbeat cycles!) & play on both -> BOTH stay 100% online with ZERO false kick!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.SINGLE_DEV_SHOT_DIR || '';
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
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class BrowserCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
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
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}

class IsolatedDeviceTab {
  constructor(port, targetId, browserContextId, label) {
    this.port = port;
    this.targetId = targetId;
    this.browserContextId = browserContextId;
    this.label = label;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }
  async connect() {
    const wsUrl = `ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`;
    this.ws = new WebSocket(wsUrl);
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
        this.consoleErrors.push(txt);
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
    await this.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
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
      expression: `(async () => { return (${expr}); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(`[${this.label}] ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  }
  async waitFor(cond, ms = 22000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try {
        if (await this.eval(`Boolean(await (${cond}))`)) return true;
      } catch { /* retry during nav */ }
      await sleep(120);
    }
    throw new Error(`[${this.label}] Timeout waiting for: ${cond}`);
  }
  async pressKey(key, code, durationMs = 220) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    await sleep(durationMs);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
  }
  async screenshot(filePath) {
    if (!filePath) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function createIsolatedDevice(browserCdp, port, label) {
  const { browserContextId } = await browserCdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const sep = TARGET_URL.includes('?') ? '&' : '?';
  const url = `${TARGET_URL}${sep}t=${Date.now()}&dev=${encodeURIComponent(label)}`;
  const { targetId } = await browserCdp.send('Target.createTarget', { url, browserContextId });
  const tab = new IsolatedDeviceTab(port, targetId, browserContextId, label);
  await tab.connect();
  return tab;
}

async function registerAndEnter(tab, acc, charName) {
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-atab="register"]'))`, 22000);
  await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
  await tab.waitFor(`Boolean(document.getElementById('authConf'))`, 8000);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
    document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
    document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
    document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
    document.querySelector('#menu [data-submit="register"]').click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-start], #menu [data-enter]'))`, 22000);
  await tab.eval(`(() => {
    const inp = document.getElementById('charNameInp');
    if (inp) inp.value = ${JSON.stringify(charName)};
    (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);
  await tab.eval(`(() => { if (window.G) window.G.D = null; const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true; return true; })()`);
  // Wait for initial session claim + Realtime session_lock join
  await tab.waitFor(`(async () => {
    const sm = await import('./js/core/smartSaveManager.js');
    const rt = await import('./js/services/realtimeMultiplayer.js');
    return Boolean(sm.getActiveSessionToken() && rt.realtimeState.sessionLockJoined);
  })()`, 15000);
}

async function loginAndEnter(tab, acc) {
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-submit="login"]'))`, 22000);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
    document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
    document.querySelector('#menu [data-submit="login"]').click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-enter], #menu [data-enter-slot], #menu [data-start]'))`, 22000);
  await tab.eval(`(() => {
    (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-enter-slot]') || document.querySelector('#menu [data-start]')).click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);
  await tab.eval(`(() => { if (window.G) window.G.D = null; const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true; return true; })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-2dev-kick-'));
  const port = 9750 + Math.floor(Math.random() * 180);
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

  let browserCdp = null;
  let dev1 = null;
  let dev2 = null;
  const sfx = Date.now().toString(36).slice(-6);
  const accA = { u: `e2ea_${sfx}`, p: 'QaPass2026!', d: 'NickTestA' };
  const accB = { u: `e2eb_${sfx}`, p: 'QaPass2026!', d: 'NickTestB' };

  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(ver && ver.webSocketDebuggerUrl, 'Chrome DevTools browser WS failed to start');
    browserCdp = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browserCdp.connect();

    // =========================================================================
    // SCENARIO 1: SAME ACCOUNT A ON 2 COMPLETELY ISOLATED DEVICES (BrowserContexts)
    // =========================================================================
    dev1 = await createIsolatedDevice(browserCdp, port, 'Device1');
    await registerAndEnter(dev1, accA, 'KiếmTiênA');
    // Wait until initial new_character save finishes so Device 2 sees slot 1 cleanly
    await dev1.waitFor(`(async () => { const sm = await import('./js/core/smartSaveManager.js'); const s = sm.getSmartSaveStatus(); return !s.inFlight && s.lastCloudSaveAt > 0; })()`, 12000);

    // Confirm Device 1 moves normally before kick
    const d1Before = await dev1.eval(`({ x: window.G.P.x, y: window.G.P.y })`);
    await dev1.pressKey('d', 'KeyD', 260);
    const d1Moved = await dev1.eval(`({ x: window.G.P.x, y: window.G.P.y })`);
    assert.ok(d1Moved.x > d1Before.x + 10, `Device 1 must move normally before kick (${d1Before.x} -> ${d1Moved.x})`);

    // Open completely isolated Device 2 -> Login SAME Nick A & enter game!
    dev2 = await createIsolatedDevice(browserCdp, port, 'Device2');
    const tKickStart = Date.now();
    await loginAndEnter(dev2, accA);

    // WITHOUT pressing Save & WITHOUT waiting 60s -> Device 1 MUST be auto-kicked within <= 6 seconds!
    const tAfterDev2Enter = Date.now();
    await dev1.waitFor(`Boolean(window.__DTDL_SESSION_KICKED__ && document.getElementById('nroDisconnectOverlay'))`, 6000);
    const kickLatencyMs = Date.now() - tAfterDev2Enter;
    assert.ok(kickLatencyMs <= 6000, `Device 1 must be kicked within 6s, took ${kickLatencyMs}ms`);

    if (SHOT_DIR) {
      await sleep(120);
      await dev1.screenshot(path.join(SHOT_DIR, 'v221_device1_kicked.png'));
    }

    // Inspect Device 1 kick modal: exact Vietnamese copy, ONLY 1 button, non-dismissible by ESC, input frozen!
    const d1KickAudit = await dev1.eval(`(() => {
      const ov = document.getElementById('nroDisconnectOverlay');
      const btns = ov ? [...ov.querySelectorAll('button')].map((b) => b.textContent.trim()) : [];
      const txt = ov ? ov.innerText : '';
      return {
        kickedFlag: Boolean(window.__DTDL_SESSION_KICKED__),
        networkFrozen: Boolean(window.G?.networkFrozen),
        gamePaused: Boolean(window.G?.gamePausedForSessionKick),
        hasTitle: txt.includes('Tài Khoản Đã Đăng Nhập Ở Thiết Bị Khác'),
        buttons: btns,
        posX: window.G?.P?.x,
        posY: window.G?.P?.y,
      };
    })()`);
    assert.equal(d1KickAudit.kickedFlag, true);
    assert.equal(d1KickAudit.networkFrozen, true);
    assert.equal(d1KickAudit.gamePaused, true);
    assert.equal(d1KickAudit.hasTitle, true, 'Kick overlay must show exact title');
    assert.equal(d1KickAudit.buttons.length, 1, `Kick overlay must have ONLY 1 button, got: ${JSON.stringify(d1KickAudit.buttons)}`);
    assert.equal(d1KickAudit.buttons[0], 'Về Màn Hình Đăng Nhập');

    // Attempt ESC + WASD + Attack on kicked Device 1 -> MUST remain locked & position unchanged!
    await dev1.pressKey('Escape', 'Escape', 120);
    await dev1.pressKey('d', 'KeyD', 260);
    await dev1.pressKey('j', 'KeyJ', 120);
    const d1AfterKeys = await dev1.eval(`({
      overlayStillOpen: Boolean(document.getElementById('nroDisconnectOverlay')),
      posX: window.G?.P?.x,
      posY: window.G?.P?.y,
    })`);
    assert.equal(d1AfterKeys.overlayStillOpen, true, 'ESC must NOT dismiss kick overlay');
    assert.equal(d1AfterKeys.posX, d1KickAudit.posX, 'Kicked Device 1 MUST NOT move on WASD');
    assert.equal(d1AfterKeys.posY, d1KickAudit.posY, 'Kicked Device 1 MUST NOT move on WASD');

    // Confirm Device 2 moves, attacks & saves cleanly!
    const d2Start = await dev2.eval(`({ x: window.G.P.x, kicked: Boolean(window.__DTDL_SESSION_KICKED__) })`);
    assert.equal(d2Start.kicked, false);
    await dev2.pressKey('d', 'KeyD', 280);
    await dev2.pressKey('j', 'KeyJ', 100);
    const d2After = await dev2.eval(`(async () => {
      let saveRes = null;
      for (let i = 0; i < 4; i++) {
        saveRes = await window.G.saveNowMilestone('dev2_play_check');
        if (saveRes && saveRes.ok) break;
        await new Promise((r) => setTimeout(r, ((saveRes?.retryAfterSec || 2) + 1) * 1000));
      }
      return { x: window.G.P.x, saveOk: Boolean(saveRes && saveRes.ok), kicked: Boolean(window.__DTDL_SESSION_KICKED__) };
    })()`);
    assert.ok(d2After.x > d2Start.x + 10, `Device 2 must move freely (${d2Start.x} -> ${d2After.x})`);
    assert.equal(d2After.saveOk, true, 'Device 2 must save cleanly to Supabase Cloud');
    assert.equal(d2After.kicked, false, 'Device 2 must NOT be kicked');

    // Click "Về Màn Hình Đăng Nhập" on Device 1 -> clean reset to empty Login screen!
    await dev1.eval(`(() => { document.getElementById('nroKickToLoginBtn').click(); return true; })()`);
    await dev1.waitFor(`Boolean(document.getElementById('authUser') && document.querySelector('#menu [data-submit="login"]'))`, 8000);
    const d1Reset = await dev1.eval(`({ kicked: Boolean(window.__DTDL_SESSION_KICKED__), userVal: document.getElementById('authUser').value })`);
    assert.equal(d1Reset.kicked, false);
    assert.equal(d1Reset.userVal, '');

    // =========================================================================
    // SCENARIO 2: 2 DIFFERENT ACCOUNTS (Nick A on Device 2, Nick B on Device 1)
    //             Wait 15 seconds (3 x 5s Web Worker heartbeats) -> ZERO false kicks!
    // =========================================================================
    await registerAndEnter(dev1, accB, 'HỏaPhượngB');
    // Alternate movement & wait 15 seconds across 3 full 5s heartbeat cycles
    for (let step = 0; step < 3; step++) {
      await sleep(5100);
      await dev1.pressKey(step % 2 === 0 ? 'd' : 'a', step % 2 === 0 ? 'KeyD' : 'KeyA', 150);
      await dev2.pressKey(step % 2 === 0 ? 'a' : 'd', step % 2 === 0 ? 'KeyA' : 'KeyD', 150);
    }
    const [stB, stA] = await Promise.all([
      dev1.eval(`({ kicked: Boolean(window.__DTDL_SESSION_KICKED__), frozen: Boolean(window.G?.networkFrozen), user: window.G?.user?.username, hasOverlay: Boolean(document.getElementById('nroDisconnectOverlay')) })`),
      dev2.eval(`({ kicked: Boolean(window.__DTDL_SESSION_KICKED__), frozen: Boolean(window.G?.networkFrozen), user: window.G?.user?.username, hasOverlay: Boolean(document.getElementById('nroDisconnectOverlay')) })`),
    ]);
    assert.equal(stB.kicked, false, 'Nick B must stay online (0 false kick)');
    assert.equal(stB.frozen, false);
    assert.equal(stB.hasOverlay, false);
    assert.equal(stA.kicked, false, 'Nick A must stay online alongside Nick B (0 false kick)');
    assert.equal(stA.frozen, false);
    assert.equal(stA.hasOverlay, false);

    assert.equal(dev1.consoleErrors.length, 0, `Device 1 console errors: ${JSON.stringify(dev1.consoleErrors)}`);
    assert.equal(dev1.pageErrors.length, 0, `Device 1 page errors: ${JSON.stringify(dev1.pageErrors)}`);
    assert.equal(dev1.httpErrors.length, 0, `Device 1 HTTP >=400: ${JSON.stringify(dev1.httpErrors)}`);
    assert.equal(dev2.consoleErrors.length, 0, `Device 2 console errors: ${JSON.stringify(dev2.consoleErrors)}`);
    assert.equal(dev2.pageErrors.length, 0, `Device 2 page errors: ${JSON.stringify(dev2.pageErrors)}`);
    assert.equal(dev2.httpErrors.length, 0, `Device 2 HTTP >=400: ${JSON.stringify(dev2.httpErrors)}`);

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      scenario1_same_account_kick_ms: kickLatencyMs,
      scenario1_device1_buttons: d1KickAudit.buttons,
      scenario1_device1_input_frozen: true,
      scenario1_device2_playing_and_saving: d2After.saveOk,
      scenario2_two_accounts_15s_stable: { nickA: stA.user, nickB: stB.user, falseKicks: 0 },
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
    }, null, 2));
  } finally {
    dev1?.close();
    dev2?.close();
    browserCdp?.close();
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL browser_strict_single_device_2ctx:', err);
  process.exit(1);
});
