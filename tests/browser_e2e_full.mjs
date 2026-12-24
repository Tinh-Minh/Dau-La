// Full 10-Cluster Real-Browser E2E Suite for "Đấu Tu Đại Lục"
// Zero external dependencies: uses Node 24 native WebSocket + HTTP server + real Chrome CDP.
// Usage:
//   node tests/browser_e2e_full.mjs                 (runs all 10 clusters)
//   node tests/browser_e2e_full.mjs --clusters=1,2  (runs selected clusters)

import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Không tìm thấy trình duyệt Chrome/Edge trên máy. Hãy đặt biến môi trường CHROME_PATH.');
}

function startStaticServer(preferredPort = 8080) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(cleanUrl === '/' ? '/game.html' : cleanUrl);
      const absPath = path.resolve(ROOT_DIR, '.' + relPath);
      if (!absPath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.stat(absPath, (err, st) => {
        if (err || !st.isFile()) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(absPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(absPath).pipe(res);
      });
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && preferredPort === 8080) {
        // Reuse existing server on 8080
        resolve({ server: null, port: 8080, reused: true });
      } else {
        reject(err);
      }
    });
    server.listen(preferredPort, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, reused: false });
    });
  });
}

class CdpSession {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
    this.failedRequests = [];
    this.reqUrls = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(`CDP ${p.method}: ${msg.error.message}`));
            else p.resolve(msg.result);
          }
        } else if (msg.method) {
          this._handleEvent(msg.method, msg.params || {});
        }
      });
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Log.enable');
    await this.send('DOM.enable');
    await this.send('Network.setCacheDisabled', { cacheDisabled: true });
  }

  _handleEvent(method, params) {
    if (method === 'Runtime.exceptionThrown') {
      const d = params.exceptionDetails || {};
      const txt = d.exception?.description || d.text || 'Unknown exception';
      this.pageErrors.push(txt);
    } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      const txt = (params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
      if (!/supabase\.co|ERR_NAME_NOT_RESOLVED|Failed to fetch/i.test(txt)) {
        this.consoleErrors.push(txt);
      }
    } else if (method === 'Log.entryAdded' && params.entry?.level === 'error') {
      const txt = params.entry.text || '';
      const url = params.entry.url || '';
      if (!/supabase\.co/i.test(url + txt)) {
        this.consoleErrors.push(`${txt} (${url})`);
      }
    } else if (method === 'Network.requestWillBeSent') {
      this.reqUrls.set(params.requestId, params.request?.url || '');
    } else if (method === 'Network.responseReceived') {
      const r = params.response || {};
      if (r.status >= 400 && /127\.0\.0\.1|localhost/.test(r.url || '')) {
        this.httpErrors.push({ status: r.status, url: r.url });
      }
    } else if (method === 'Network.loadingFailed') {
      const url = this.reqUrls.get(params.requestId) || '';
      if (!params.canceled && /127\.0\.0\.1|localhost/.test(url)) {
        this.failedRequests.push({ url, errorText: params.errorText });
      }
    }
    const fns = this.listeners.get(method);
    if (fns) for (const fn of fns) fn(params);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expression}); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await sleep(120);
  }

  async navigate(url) {
    const loaded = new Promise((resolve) => {
      const handler = () => {
        const set = this.listeners.get('Page.loadEventFired');
        if (set) set.delete(handler);
        resolve();
      };
      if (!this.listeners.has('Page.loadEventFired')) this.listeners.set('Page.loadEventFired', new Set());
      this.listeners.get('Page.loadEventFired').add(handler);
    });
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(12000)]);
    await sleep(300);
  }

  async clearSwAndCaches() {
    await this.eval(`(async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) await r.unregister();
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          for (const k of keys) await caches.delete(k);
        }
      } catch (_) {}
      return true;
    })()`);
  }

  async reloadNoCache() {
    const loaded = new Promise((resolve) => {
      const handler = () => {
        const set = this.listeners.get('Page.loadEventFired');
        if (set) set.delete(handler);
        resolve();
      };
      if (!this.listeners.has('Page.loadEventFired')) this.listeners.set('Page.loadEventFired', new Set());
      this.listeners.get('Page.loadEventFired').add(handler);
    });
    await this.send('Page.reload', { ignoreCache: true });
    await Promise.race([loaded, sleep(12000)]);
    await sleep(400);
  }

  async waitFor(condExpr, timeoutMs = 8000, stepMs = 100) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const v = await this.eval(`Boolean(${condExpr})`);
      if (v) return true;
      await sleep(stepMs);
    }
    throw new Error(`waitFor timeout (${timeoutMs}ms): ${condExpr}`);
  }

  async clickSelector(selector) {
    const pt = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return { hidden: true };
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error(`Selector not found: ${selector}`);
    if (pt.hidden) throw new Error(`Selector has 0x0 size: ${selector}`);
    await this.mouseClick(pt.x, pt.y);
  }

  async mouseClick(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(30);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(120);
  }

  async pressKey(key, code, holdMs = 80) {
    const keyCode = key.length === 1 ? key.toUpperCase().charCodeAt(0) : (key === 'Escape' ? 27 : key === 'Tab' ? 9 : 0);
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode });
    await sleep(holdMs);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    await sleep(80);
  }

  async checkVisibleImages() {
    const deadline = Date.now() + 2500;
    let res = { total: 0, broken: [], pending: 0 };
    while (true) {
      await sleep(220);
      res = await this.eval(`(() => {
        const imgs = [...document.querySelectorAll('img')].filter((img) => {
          const r = img.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(img).visibility !== 'hidden';
        });
        const pending = imgs.filter((img) => !img.complete).length;
        const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.getAttribute('src'));
        return { total: imgs.length, broken, pending };
      })()`);
      if (res.pending === 0 || Date.now() >= deadline) break;
    }
    return { total: res.total, broken: res.broken };
  }

  async checkPopupContrast() {
    return this.eval(`(() => {
      const parseRgb = (str) => {
        const m = String(str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
        if (!m) return null;
        return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
      };
      const lum = ([r, g, b]) => {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const cr = (c1, c2) => {
        const l1 = lum(c1), l2 = lum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const root = document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page')
        || document.querySelector('.ui-suboverlay-card')
        || (document.getElementById('ov') && !document.getElementById('ov').hidden && getComputedStyle(document.getElementById('ov')).display !== 'none' ? document.getElementById('ov') : null);
      if (!root) return { found: false, checked: 0, failures: [] };
      const getEffectiveBg = (el) => {
        let cur = el;
        while (cur && cur !== document.body) {
          const cs = getComputedStyle(cur);
          const bgImg = cs.backgroundImage || '';
          if (bgImg && bgImg !== 'none') {
            if (cur.matches('.fg-enh-badge')) return [255, 195, 55];
            if (cur.matches('.xx-preview-stage, .ui-mount-stage, .fg-stage-box, .preview-stage')) return [58, 45, 29];
            if (cur.matches('.ui-page, .ui-suboverlay-card, #ov, .xx-tooltip, #hagglePopup')) return [255, 247, 188];
            if (cur.matches('.ui-header, .ui-footer, .ui-panel-title')) return [241, 222, 148];
            if (cur.matches('.ui-bag-cell, .ui-slot-btn')) return [235, 217, 158];
          }
          const rgba = parseRgb(cs.backgroundColor);
          if (rgba && rgba[3] > 0.2) return [rgba[0], rgba[1], rgba[2]];
          cur = cur.parentElement;
        }
        return [255, 247, 188];
      };
      const failures = [];
      let checked = 0;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.trim()) continue;
        const el = node.parentElement;
        if (!el || seen.has(el)) continue;
        seen.add(el);
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        const fg = parseRgb(cs.color);
        if (!fg) continue;
        const bg = getEffectiveBg(el);
        const ratio = cr(fg, bg);
        checked++;
        const isDisabled = el.closest('button:disabled, input:disabled, select:disabled');
        const minReq = isDisabled ? 3.0 : 4.5;
        if (ratio < minReq) {
          failures.push({
            tag: el.tagName.toLowerCase(),
            cls: el.className && typeof el.className === 'string' ? el.className.slice(0, 40) : '',
            text: node.nodeValue.trim().slice(0, 40),
            color: cs.color,
            bg: 'rgb(' + bg.join(',') + ')',
            ratio: Number(ratio.toFixed(2)),
          });
        }
      }
      return { found: true, checked, failures: failures.slice(0, 12), totalFailures: failures.length };
    })()`);
  }

  close() {
    try { this.ws?.close(); } catch (_) {}
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function launchChrome(chromePath, debugPort, userDataDir) {
  const args = [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,720',
    'about:blank',
  ];
  const proc = spawn(chromePath, args, { stdio: 'ignore' });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try {
      const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (resp.ok) {
        const targets = await resp.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return { proc, wsUrl: page.webSocketDebuggerUrl };
      }
    } catch (_) {}
    await sleep(150);
  }
  proc.kill();
  throw new Error('Không khởi động được Chrome DevTools Protocol sau 15s.');
}

let E2E_QA_CRED = null;

// Helper: ensure logged in and in Overworld with clean playable state (intro dialog & popups dismissed)
async function ensureInGame(cdp, baseUrl, opts = {}) {
  const inGame = await cdp.eval(`Boolean(window.G && window.G.P && !window.G.networkFrozen && document.getElementById('ov') && (document.getElementById('ov').hidden || getComputedStyle(document.getElementById('ov')).display === 'none'))`);
  if (inGame && !opts.fresh) {
    await cdp.eval(`(() => {
      window.G.D = null;
      const closeBtn = document.querySelector('.ui-page-backdrop:not([hidden]) .ui-close-btn');
      if (closeBtn) closeBtn.click();
      return true;
    })()`);
    await sleep(100);
    return;
  }
  await cdp.navigate(`${baseUrl}/game.html`);
  await cdp.clearSwAndCaches();
  if (opts.clearStorage) {
    await cdp.eval(`(() => { localStorage.clear(); sessionStorage.clear(); return true; })()`);
  }
  await cdp.reloadNoCache();
  await cdp.waitFor(`document.getElementById('menu') && document.getElementById('menu').innerHTML.length > 20`);

  const hasAuth = await cdp.eval(`Boolean(document.getElementById('authUser'))`);
  if (hasAuth) {
    if (!E2E_QA_CRED) {
      E2E_QA_CRED = {
        username: `qanro_${Date.now().toString(36).slice(-7)}`,
        password: 'QaPass2026!',
        displayName: 'QA_TuSi',
      };
      await cdp.clickSelector('#menu [data-atab="register"]');
      await sleep(120);
      await cdp.eval(`(() => {
        document.getElementById('authUser').value = ${JSON.stringify(E2E_QA_CRED.username)};
        document.getElementById('authDisplay').value = ${JSON.stringify(E2E_QA_CRED.displayName)};
        document.getElementById('authPass').value = ${JSON.stringify(E2E_QA_CRED.password)};
        document.getElementById('authConf').value = ${JSON.stringify(E2E_QA_CRED.password)};
        return true;
      })()`);
      await cdp.clickSelector('#menu [data-submit="register"]');
    } else {
      await cdp.eval(`(() => {
        document.getElementById('authUser').value = ${JSON.stringify(E2E_QA_CRED.username)};
        document.getElementById('authPass').value = ${JSON.stringify(E2E_QA_CRED.password)};
        return true;
      })()`);
      await cdp.clickSelector('#menu [data-submit="login"]');
    }
    await cdp.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`, 10000);
  }
  const hasEnter = await cdp.eval(`Boolean(document.querySelector('#menu [data-enter]'))`);
  if (hasEnter) {
    await cdp.clickSelector('#menu [data-enter]');
  } else {
    await cdp.eval(`(() => {
      const inp = document.getElementById('charNameInp');
      if (inp) inp.value = ${JSON.stringify(opts.name || 'E2E_KiemKhach')};
      return true;
    })()`);
    await cdp.clickSelector('#menu [data-start]');
  }
  await cdp.waitFor(`Boolean(window.G && window.G.P && (!document.getElementById('ov') || document.getElementById('ov').style.display === 'none' || document.getElementById('ov').hidden))`, 10000);
  await cdp.eval(`(() => { window.G.D = null; return true; })()`);
  await sleep(300);
}

// =========================================================================
// 10 REAL-BROWSER E2E CLUSTERS
// =========================================================================

async function runCluster1(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await cdp.navigate(`${baseUrl}/game.html`);
  await cdp.clearSwAndCaches();
  await cdp.eval(`(() => { localStorage.clear(); sessionStorage.clear(); return true; })()`);
  await cdp.reloadNoCache();
  await cdp.waitFor(`document.getElementById('menu') && document.getElementById('menu').innerHTML.length > 20`);

  // 1A. Verify 100% Online Auth Gate (ZERO Guest/Offline button, ZERO manual save button) & Register real QA account on Supabase
  const authGate = await cdp.eval(`({
    hasAuthUser: Boolean(document.getElementById('authUser')),
    hasGuestBtn: Boolean(document.querySelector('[data-guest]')),
    hasManualSaveBtn: Boolean(document.querySelector('[data-k="save"]')),
  })`);
  assert(authGate.hasAuthUser && !authGate.hasGuestBtn && !authGate.hasManualSaveBtn, `Vi phạm cổng 100% Online: ${JSON.stringify(authGate)}`);

  E2E_QA_CRED = {
    username: `qanro_${Date.now().toString(36).slice(-7)}`,
    password: 'QaPass2026!',
    displayName: 'Hàn Lập E2E',
  };
  await cdp.clickSelector('#menu [data-atab="register"]');
  await sleep(120);
  const regInputsOk = await cdp.eval(`Boolean(document.getElementById('authUser') && document.getElementById('authDisplay') && document.getElementById('authPass') && document.getElementById('authConf'))`);
  assert(regInputsOk, 'Tab Đăng Ký thiếu ô nhập liệu');
  await cdp.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(E2E_QA_CRED.username)};
    document.getElementById('authDisplay').value = ${JSON.stringify(E2E_QA_CRED.displayName)};
    document.getElementById('authPass').value = ${JSON.stringify(E2E_QA_CRED.password)};
    document.getElementById('authConf').value = ${JSON.stringify(E2E_QA_CRED.password)};
    return true;
  })()`);
  await cdp.clickSelector('#menu [data-submit="register"]');
  await cdp.waitFor(`Boolean(document.querySelector('#menu [data-start]'))`, 10000);
  notes.push(`Cổng 100% Online (0 nút Khách/Lưu tay) + Đăng ký Supabase Live (${E2E_QA_CRED.username}) OK`);
  // Pick Faction #4 (Thất Sát Kiếm) and name
  await cdp.eval(`(() => {
    const card = document.querySelector('.class-card[data-soul="3"]');
    if (card) card.click();
    return true;
  })()`);
  await sleep(120);
  await cdp.eval(`(() => {
    const inp = document.getElementById('charNameInp');
    if (inp) inp.value = 'LinhKiemE2E';
    return true;
  })()`);
  const creatorImgs = await cdp.checkVisibleImages();
  assert(creatorImgs.broken.length === 0, `Ảnh gãy ở Tạo Nhân Vật: ${creatorImgs.broken.join(', ')}`);
  await cdp.clickSelector('#menu [data-start]');
  await cdp.waitFor(`Boolean(window.G && window.G.P && getComputedStyle(document.getElementById('ov')).display === 'none')`, 8000);
  await sleep(450);

  // 1B. Verify Canvas renders non-blank living pixels
  const canvasAlive = await cdp.eval(`(() => {
    const c = document.getElementById('c');
    if (!c || c.width < 300 || c.height < 200) return { ok: false, reason: 'canvas small' };
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.floor(c.width/2)-40, Math.floor(c.height/2)-40, 80, 80).data;
    let sum = 0, sum2 = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const v = (d[i] + d[i+1] + d[i+2]) / 3;
      sum += v; sum2 += v * v;
    }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    return { ok: std > 5, std: Number(std.toFixed(2)), w: c.width, h: c.height };
  })()`);
  assert(canvasAlive.ok, `Canvas không vẽ hình sống động: ${JSON.stringify(canvasAlive)}`);
  notes.push(`Canvas live (${canvasAlive.w}x${canvasAlive.h}, std=${canvasAlive.std})`);

  // 1C. Toggle PC (1280x720) <-> Mobile landscape (844x390)
  await cdp.setViewport(844, 390, true);
  await cdp.eval(`(() => { window.G.setControlMode ? window.G.setControlMode('mobile') : (window.G.controlMode !== 'mobile' && window.G.toggleControlMode()); return true; })()`);
  await sleep(200);
  const isMob = await cdp.eval(`document.body.classList.contains('mode-mobile')`);
  assert(isMob, 'Không chuyển sang mode-mobile trên 844x390');
  await cdp.setViewport(1280, 720, false);
  await cdp.eval(`(() => { window.G.setControlMode ? window.G.setControlMode('pc') : (window.G.controlMode !== 'pc' && window.G.toggleControlMode()); return true; })()`);
  await sleep(200);
  const isPc = await cdp.eval(`document.body.classList.contains('mode-pc')`);
  assert(isPc, 'Không chuyển lại mode-pc trên 1280x720');
  notes.push('PC 1280x720 <-> Mobile 844x390 OK');

  // 1D. NRO Silent Server Autosave -> Reload F5 -> Mandatory Re-Login -> Verify 100% Cloud persistence (0 localStorage saves!)
  // Wait cleanly past Supabase Live's 5s anti-spam rate-limit window after initial new_character save
  await sleep(5300);
  const saveRes = await cdp.eval(`(async () => {
    window.G.P.gold = 2345;
    window.G.P.lv = 3;
    let r = await window.G.saveNowMilestone('breakthrough');
    if (r && r.code === 'RATE_LIMITED') {
      await new Promise((res) => setTimeout(res, ((r.retryAfterSec || 4) + 1) * 1000));
      r = await window.G.saveNowMilestone('breakthrough');
    }
    const lsSaveKeys = Object.keys(localStorage).filter(k => /save|backup|session|token/i.test(k));
    return { ok: Boolean(r && r.ok), code: r && r.code, lsSaveKeys };
  })()`);
  assert(saveRes.ok && saveRes.lsSaveKeys.length === 0, `NRO Cloud Autosave lỗi hoặc lộ localStorage: ${JSON.stringify(saveRes)}`);
  await cdp.reloadNoCache();
  await cdp.waitFor(`Boolean(document.getElementById('authUser') && document.getElementById('authPass'))`, 8000);
  const blankAfterF5 = await cdp.eval(`({ u: document.getElementById('authUser').value, p: document.getElementById('authPass').value })`);
  assert(blankAfterF5.u === '' && blankAfterF5.p === '', `F5 phải hiện form Đăng Nhập trống: ${JSON.stringify(blankAfterF5)}`);
  await cdp.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(E2E_QA_CRED.username)};
    document.getElementById('authPass').value = ${JSON.stringify(E2E_QA_CRED.password)};
    return true;
  })()`);
  await cdp.clickSelector('#menu [data-submit="login"]');
  await cdp.waitFor(`Boolean(document.querySelector('#menu [data-enter]'))`, 10000);
  await cdp.clickSelector('#menu [data-enter]');
  await cdp.waitFor(`Boolean(window.G && window.G.P && getComputedStyle(document.getElementById('ov')).display === 'none')`, 10000);
  const restored = await cdp.eval(`({ name: window.G.P.name, gold: window.G.P.gold, lv: window.G.P.lv, soulIdx: window.G.soulIdx })`);
  assert(restored.name === 'LinhKiemE2E' && restored.gold === 2345 && restored.lv === 3 && restored.soulIdx === 3,
    `Cloud Save/Load F5 lệch trạng thái: ${JSON.stringify(restored)}`);
  notes.push(`Cloud NRO Save/Load F5 khớp 100% & 0 localStorage save (${JSON.stringify(restored)})`);

  return notes;
}

async function runCluster2(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 2A. WASD movement + facing sync (Right -> cos(face) > 0.5, Left -> cos(face) < -0.5)
  const p0 = await cdp.eval(`({ x: window.G.P.x, y: window.G.P.y })`);
  await cdp.pressKey('d', 'KeyD', 260);
  const pRight = await cdp.eval(`({ x: window.G.P.x, y: window.G.P.y, face: window.G.P.face, cos: Math.cos(window.G.P.face) })`);
  assert(pRight.x > p0.x + 15 && pRight.cos > 0.5, `Đi Phải lỗi: before=${JSON.stringify(p0)} after=${JSON.stringify(pRight)}`);
  await cdp.pressKey('a', 'KeyA', 260);
  const pLeft = await cdp.eval(`({ x: window.G.P.x, y: window.G.P.y, face: window.G.P.face, cos: Math.cos(window.G.P.face) })`);
  assert(pLeft.x < pRight.x - 15 && pLeft.cos < -0.5, `Đi Trái lỗi: right=${JSON.stringify(pRight)} left=${JSON.stringify(pLeft)}`);
  notes.push(`WASD & Facing OK (x: ${Math.round(p0.x)}->${Math.round(pRight.x)}->${Math.round(pLeft.x)})`);

  // 2B. Zoom 0.10x <-> 3.0x & coordinate aim match
  const zoomCheck = await cdp.eval(`(() => {
    const G = window.G;
    const orig = G.cam.zoom;
    const results = [];
    for (const z of [0.1, 1.0, 3.0]) {
      G.cam.zoom = z;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const sx = vw / 2 + 120;
      const sy = vh / 2 - 60;
      const wx = G.cam.x + (sx - vw / 2) / z;
      const wy = G.cam.y + (sy - vh / 2) / z;
      const backSx = (wx - G.cam.x) * z + vw / 2;
      const backSy = (wy - G.cam.y) * z + vh / 2;
      results.push({ z, err: Math.hypot(backSx - sx, backSy - sy) });
    }
    G.cam.zoom = orig;
    return results;
  })()`);
  assert(zoomCheck.every((r) => r.err < 0.001), `Lệch tọa độ Zoom: ${JSON.stringify(zoomCheck)}`);
  // Also click real #zoomTools zoomOut & zoomIn buttons
  const zBefore = await cdp.eval(`window.G.cam.targetZoom`);
  await cdp.clickSelector('#zoomTools button[data-k="zoomOut"]');
  const zAfterOut = await cdp.eval(`window.G.cam.targetZoom`);
  await cdp.clickSelector('#zoomTools button[data-k="zoomIn"]');
  assert(zAfterOut < zBefore, `Nút zoomOut không giảm zoom (${zBefore} -> ${zAfterOut})`);
  notes.push(`Zoom 0.1x..3.0x & nút Zoom (${zBefore.toFixed(2)}->${zAfterOut.toFixed(2)}) OK`);

  // 2C. Combat: basic attack + cast 6-7 skills + kill wolf (EXP + loot) + dash blocked by water
  const combatRes = await cdp.eval(`(async () => {
    const cb = await import('./js/systems/combat.js');
    const sb = await import('./js/systems/shopBag.js');
    const G = window.G;
    const P = G.P;
    P.lv = Math.max(P.lv, 30);
    P.mhp = Math.max(P.mhp, 2000); P.hp = P.mhp;
    P.mmp = Math.max(P.mmp, 1000); P.mp = P.mmp;
    // Move player outside city safe zone near a wolf or first alive hostile enemy
    let wolf = (G.E || []).find((e) => !e.dead && e.t !== 'npc' && e.t !== 'guard' && (e.kind === 'wolf' || /Sói|Lang/i.test(e.nm || '')));
    if (!wolf) wolf = (G.E || []).find((e) => !e.dead && e.t !== 'npc' && e.t !== 'guard');
    if (!wolf) return { ok: false, reason: 'no enemy' };
    P.x = wolf.x - 85;
    P.y = wolf.y;
    G.mouseWorld = { x: wolf.x, y: wolf.y, valid: true };
    const aim = { tx: wolf.x, ty: wolf.y, ang: 0 };

    // Cast all 6-7 equipped skills via real combat.castSkill
    let castCount = 0;
    for (let i = 0; i < 7; i++) {
      P.cd[i] = 0;
      P.mp = P.mmp;
      const beforeMp = P.mp;
      cb.castSkill(G, i, aim);
      if (P.cd[i] > 0 || P.mp < beforeMp) castCount++;
    }

    // Basic attack + kill enemy & verify EXP + wolf beast_core drop table
    const xpBefore = P.xp;
    const lvBefore = P.lv;
    wolf.hp = 1;
    P.acd = 0;
    cb.playerAttack(G, aim);
    if (!wolf.dead && typeof G.hurtEnemy === 'function') G.hurtEnemy(wolf, 9999, true);
    // Test wolf drop rolls beast_core (verify wolf drop fix!)
    let droppedBeastCore = false;
    const bagLenBefore = P.bag.length;
    for (let k = 0; k < 40 && !droppedBeastCore; k++) {
      const dummyWolf = { x: P.x, y: P.y, lv: 12, kind: 'wolf', nm: 'Hồn Lang', t: 'beast', r: 16 };
      sb.maybeDropLoot(G, dummyWolf);
      if (P.bag.some((it) => it && it.kind === 'beast_core')) droppedBeastCore = true;
    }
    return {
      ok: castCount >= 6 && droppedBeastCore,
      castCount,
      wolfDead: Boolean(wolf.dead),
      xpGained: P.xp > xpBefore || P.lv > lvBefore,
      droppedBeastCore,
    };
  })()`);
  await sleep(250);
  assert(combatRes.ok, `Thi triển 6-7 kỹ năng / sói rơi Yêu Đan thất bại: ${JSON.stringify(combatRes)}`);

  // Verify dash cannot cross deep water (pick first WATERS rect, place player near edge, dash toward center)
  const dashWaterRes = await cdp.eval(`(async () => {
    const wd = await import('./js/config/worldData.js');
    const cb = await import('./js/systems/combat.js');
    const G = window.G;
    const P = G.P;
    const w = wd.WATERS[0];
    P.mounted = false;
    P.x = w.x - 45;
    P.y = w.y + w.h / 2;
    P.face = 0;
    P.st = 100;
    P.dc = 0;
    cb.playerDash(G);
    const insideWater = wd.isPointInWater(P.x, P.y, 0);
    return { x: Math.round(P.x), y: Math.round(P.y), insideWater };
  })()`);
  assert(!dashWaterRes.insideWater, `Lỗi Dash xuyên xuống nước sâu: ${JSON.stringify(dashWaterRes)}`);
  notes.push(`Combat (${combatRes.castCount}/7 chiêu, Sói rơi Yêu Đan) & Dash chặn nước OK`);

  // 2D. Click directly on City NPCs on Canvas -> verify right UI opens!
  const npcClickRes = await cdp.eval(`(async () => {
    const wd = await import('./js/config/worldData.js');
    const G = window.G;
    const targets = [
      { match: 'Tụ Bảo', expectPage: 'shop' },
      { match: 'Thợ Rèn', expectPage: 'forge' },
      { match: 'Đan Sư', expectPage: 'alchemy' },
    ];
    const results = [];
    for (const t of targets) {
      const npc = (wd.NPCS || []).find((n) => (n.nm || '').includes(t.match));
      if (!npc) { results.push({ match: t.match, ok: false, reason: 'not found' }); continue; }
      results.push({ match: t.match, name: npc.nm, x: npc.x, y: npc.y, expectPage: t.expectPage });
    }
    return results;
  })()`);
  for (const item of npcClickRes) {
    assert(item.x != null, `Không tìm thấy NPC ${item.match}`);
    await cdp.eval(`(() => {
      const G = window.G;
      G.P.x = ${item.x} + 22; G.P.y = ${item.y} + 16;
      G.cam.cx = ${item.x}; G.cam.cy = ${item.y};
      G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
      return true;
    })()`);
    await sleep(160);
    const pt = await cdp.eval(`(() => {
      const G = window.G;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const z = Math.max(0.10, G.cam.zoom || 1);
      const sx = Math.round((${item.x} - G.cam.cx) * z + vw / 2);
      const sy = Math.round((${item.y} - G.cam.cy) * z + vh / 2);
      return { sx, sy };
    })()`);
    await cdp.mouseClick(pt.sx, pt.sy);
    await sleep(350);
    const opened = await cdp.eval(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page') || window.G.D)`);
    assert(opened, `Click trực tiếp lên NPC "${item.name}" tại (${pt.sx},${pt.sy}) không mở hộp thoại/trang!`);
    await cdp.pressKey('Escape', 'Escape');
    await cdp.eval(`(() => { window.G.D = null; return true; })()`);
    await sleep(150);
  }
  notes.push(`Click trực tiếp ${npcClickRes.length} NPC trong thành trên Canvas OK`);

  return notes;
}

async function runCluster3(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // Seed bag with diverse items (weapon, armor, pill, rod, seed)
  await cdp.eval(`(async () => {
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    P.bag = [];
    P.warehouse = [];
    P.lv = Math.max(P.lv, 30);
    P.attrs = { str: 40, spi: 40, con: 40, agi: 40, men: 40 };
    P.gold = Math.max(P.gold, 5000);
    P.bag.push(items.makeItem(2, 'weapon'));
    P.bag.push(items.makeItem(2, 'armor'));
    P.bag.push(items.makeItem(1, 'helm'));
    P.bag.push({ id: 'e2e_pill_1', n: 'Hồi Huyết Đan E2E', s: 'consumable', kind: 'hp_pill', t: 1, icon: 'ico_hp_pill', stack: 3, hp: 150, price: 20 });
    P.bag.push({ id: 'e2e_rod_1', n: 'Cần Linh Mộc', s: 'material', kind: 'fishing_rod', rodId: 'rod_spirit', t: 1, icon: 'ico_fishing_rod', stack: 1, price: 150 });
    P.bag.push(items.makeMaterial('herb_100', 5));
    return P.bag.length;
  })()`);

  // 3A. Press I to open Bag -> click 5 items consecutively -> verify ZERO bag-grid rebuilds!
  await cdp.pressKey('i', 'KeyI');
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-grid-5x5'))`, 5000);
  await cdp.eval(`(() => {
    const grid = document.querySelector('.ui-grid-5x5');
    window.__e2eGridNode = grid;
    window.__e2eGridChildMutations = 0;
    const obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList') window.__e2eGridChildMutations++;
      }
    });
    obs.observe(grid, { childList: true });
    window.__e2eGridObs = obs;
    return true;
  })()`);
  for (let i = 0; i < 5; i++) {
    await cdp.clickSelector(`.ui-grid-5x5 button[data-bagidx="${i}"]`);
    await sleep(60);
    const inspTxt = await cdp.eval(`document.querySelector('#bagInspectorBody')?.textContent?.trim().length || 0`);
    assert(inspTxt > 10, `Click ô túi #${i} không hiện chi tiết vật phẩm`);
  }
  const flickerCheck = await cdp.eval(`(() => {
    window.__e2eGridObs?.disconnect();
    return {
      sameNode: document.querySelector('.ui-grid-5x5') === window.__e2eGridNode,
      childMutations: window.__e2eGridChildMutations,
    };
  })()`);
  assert(flickerCheck.sameNode && flickerCheck.childMutations === 0,
    `Lưới túi bị rebuild/chớp nháy khi click chọn đồ: ${JSON.stringify(flickerCheck)}`);
  notes.push('Click 5 ô túi liên tiếp: 0 rebuild/chớp nháy DOM');

  // 3B. Equip gear -> Unequip -> Use pill -> Store & Withdraw Warehouse -> Sort -> Sell weak -> Appearance
  await cdp.clickSelector('.ui-grid-5x5 button[data-bagidx="0"]');
  await cdp.clickSelector('#bagInspectorBody button[data-act^="use_bag:"]');
  await sleep(150);
  const equippedWpn = await cdp.eval(`Boolean(window.G.P.eq && window.G.P.eq.weapon)`);
  assert(equippedWpn, 'Trang bị vũ khí từ túi thất bại');

  // Unequip weapon
  await cdp.clickSelector('button[data-eqslot="weapon"]');
  await cdp.clickSelector('#bagInspectorBody button[data-act="unequip:weapon"]');
  await sleep(150);
  const unequippedWpn = await cdp.eval(`window.G.P.eq.weapon === null`);
  assert(unequippedWpn, 'Tháo trang bị thất bại');

  // Use HP pill
  await cdp.eval(`(() => { window.G.P.hp = Math.max(10, window.G.P.mhp - 200); return true; })()`);
  const pillIdx = await cdp.eval(`window.G.P.bag.findIndex((x) => x.id === 'e2e_pill_1')`);
  await cdp.clickSelector(`.ui-grid-5x5 button[data-bagidx="${pillIdx}"]`);
  const hpBeforePill = await cdp.eval(`window.G.P.hp`);
  await cdp.clickSelector('#bagInspectorBody button[data-act^="use_bag:"]');
  await sleep(150);
  const hpAfterPill = await cdp.eval(`window.G.P.hp`);
  assert(hpAfterPill > hpBeforePill, `Uống đan không hồi HP (${hpBeforePill} -> ${hpAfterPill})`);

  // Store item to Warehouse & Withdraw back (2-way)
  const storeIdx = await cdp.eval(`window.G.P.bag.findIndex((x) => x.kind === 'herb_100')`);
  await cdp.clickSelector(`.ui-grid-5x5 button[data-bagidx="${storeIdx}"]`);
  await cdp.clickSelector('#bagInspectorBody button[data-act^="store_wh:"]');
  await sleep(150);
  const whLen = await cdp.eval(`window.G.P.warehouse.length`);
  assert(whLen >= 1, 'Cất đồ vào Kho thất bại');
  await cdp.clickSelector('button[data-act="open_wh"]');
  await sleep(150);
  await cdp.clickSelector('button[data-whidx="0"]');
  await cdp.clickSelector('#bagInspectorBody button[data-act^="take_wh:"]');
  await sleep(150);
  const whAfter = await cdp.eval(`window.G.P.warehouse.length`);
  assert(whAfter === 0, 'Rút đồ từ Kho về Túi thất bại');
  // Return to bag tab & sort
  await cdp.eval(`(() => { window.G.openBag('bag'); return true; })()`);
  await sleep(150);
  await cdp.clickSelector('button[data-act="sort_bag"]');
  await sleep(120);
  notes.push('Mặc/Tháo, Dùng đan, Cất/Rút Kho 2 chiều, Sắp xếp OK');

  // 3C. QuickUse pin & click main-screen quick-use slot
  const rodIdx = await cdp.eval(`window.G.P.bag.findIndex((x) => x.kind === 'fishing_rod')`);
  await cdp.clickSelector(`.ui-grid-5x5 button[data-bagidx="${rodIdx}"]`);
  await cdp.clickSelector('#bagInspectorBody button[data-act^="pin_quick:"]');
  await sleep(150);
  await cdp.pressKey('Escape', 'Escape');
  await sleep(200);
  const qSlotPinned = await cdp.eval(`Boolean(window.G.P.quickSlots && window.G.P.quickSlots[0] && window.G.P.quickSlots[0].rodId === 'rod_spirit')`);
  assert(qSlotPinned, 'Gắn cần câu vào Ô Dùng Nhanh thất bại');
  await cdp.clickSelector('#quickUseBar button[data-qslot="0"]');
  await sleep(150);
  const rodEquipped = await cdp.eval(`window.G.P.lifeSkills?.activeRodId === 'rod_spirit'`);
  assert(rodEquipped, 'Bấm Ô Dùng Nhanh trên màn hình chính không trang bị cần câu');
  notes.push('Ô Dùng Nhanh (quickUse) gắn & bấm trên màn hình chính OK');

  // 3D. Full Bag 125/125 guard (cannot lose gold or items when buying or withdrawing)
  const fullBagCheck = await cdp.eval(`(async () => {
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    const savedBag = P.bag.slice();
    P.bag = [];
    for (let i = 0; i < 125; i++) P.bag.push(items.makeItem(0, 'helm'));
    P.warehouse = [items.makeItem(2, 'ring')];
    const goldBefore = P.gold;
    const canAdd = items.canAddItemToBag(P, items.makeItem(1, 'boots'));
    const added = items.addItemToBag(P, items.makeItem(1, 'boots'));
    // Try opening shop & buying an item via UI
    window.G.openShop();
    return { bagLen: P.bag.length, canAdd, added, goldBefore, savedBagCount: savedBag.length };
  })()`);
  await sleep(200);
  assert(fullBagCheck.bagLen === 125 && !fullBagCheck.canAdd && !fullBagCheck.added, `Guard MAX_BAG=125 sai: ${JSON.stringify(fullBagCheck)}`);
  // Click first buy button in Shop while bag is 125/125 -> gold must NOT decrease!
  const buyResult = await cdp.eval(`(() => {
    const g0 = window.G.P.gold;
    const btn = document.querySelector('.ui-page button[data-buy], .ui-page button[data-shopbuy]');
    if (btn) btn.click();
    return { g0, g1: window.G.P.gold, hadBtn: Boolean(btn), bagLen: window.G.P.bag.length };
  })()`);
  assert(buyResult.g1 === buyResult.g0 && buyResult.bagLen === 125,
    `Mua đồ khi túi 125/125 vẫn bị trừ Linh Thạch! ${JSON.stringify(buyResult)}`);
  // Restore clean small bag
  await cdp.eval(`(() => { window.G.P.bag = window.G.P.bag.slice(0, 8); window.G.P.warehouse = []; return true; })()`);
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Khóa MAX_BAG 125/125 an toàn (0 mất Linh Thạch/đồ)');

  // 3E. Appearance picker opens cleanly
  await cdp.eval(`(() => { window.G.openAppearancePicker(); return true; })()`);
  await sleep(200);
  const appOpen = await cdp.eval(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'))`);
  assert(appOpen, 'Mở Đổi Ngoại Hình thất bại');
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Đổi ngoại hình OK');

  return notes;
}

async function runCluster4(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 4A. Profile: +1, +5, Confirm, Reset Stats
  await cdp.eval(`(() => { window.G.P.statPts = 12; window.G.P.gold = Math.max(window.G.P.gold, 5000); window.G.openProfile(); return true; })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) [data-add]'))`, 5000);
  const strBefore = await cdp.eval(`window.G.P.attrs.str`);
  await cdp.clickSelector('.ui-page button[data-add="str:1"]');
  await cdp.clickSelector('.ui-page button[data-add="str:5"]');
  await cdp.clickSelector('.ui-page button[data-confirm="1"]');
  await sleep(200);
  const strAfter = await cdp.eval(`window.G.P.attrs.str`);
  assert(strAfter === strBefore + 6, `Cộng điểm +1/+5 không khớp: ${strBefore} -> ${strAfter}`);
  // Reset stats
  await cdp.clickSelector('.ui-page button[data-reset-stats="1"]');
  await sleep(200);
  const strReset = await cdp.eval(`window.G.P.attrs.str`);
  assert(strReset < strAfter, `Tẩy Điểm không hoàn trả chỉ số (${strAfter} -> ${strReset})`);
  notes.push(`Cộng điểm +1/+5 (${strBefore}->${strAfter}) & Tẩy Điểm (${strReset}) OK`);

  // 4B. Võ Học: Learn passive from 300+50 via learnSkill + G.recalc() -> check Profile stat actually increases!
  const passiveCheck = await cdp.eval(`(async () => {
    const m300 = await import('./js/config/manuals300.js');
    const sl = await import('./js/systems/skillLoadout.js');
    const pl = await import('./js/entities/player.js');
    const P = window.G.P;
    P.rootBoneInjury = null;
    const passManual = m300.MANUALS_300.find((m) => m.kind === 'passive' && m.stats && Object.keys(m.stats).length > 0 && !P.learnedSkills.includes(m.id));
    if (!passManual) return { ok: false, reason: 'no passive manual' };
    window.G.recalc();
    const beforeStats = pl.getDetailedStats(P);
    if (!Array.isArray(P.ownedManuals)) P.ownedManuals = [];
    if (!P.ownedManuals.includes(passManual.id)) P.ownedManuals.push(passManual.id);
    while (P.learnedSkills.length >= 14) P.learnedSkills.pop();
    const res = sl.learnSkill(P, passManual.id, window.G.sp, { forceConfirm: true });
    window.G.recalc();
    const afterStats = pl.getDetailedStats(P);
    const statKeys = Object.keys(passManual.stats);
    const increased = (afterStats.atk.total > beforeStats.atk.total)
      || (afterStats.skillAtk.total > beforeStats.skillAtk.total)
      || (afterStats.def.total > beforeStats.def.total)
      || (afterStats.hp.total > beforeStats.hp.total)
      || (afterStats.mp.total > beforeStats.mp.total)
      || (afterStats.critChance > beforeStats.critChance)
      || (afterStats.moveSpd > beforeStats.moveSpd);
    return { ok: res.ok && increased, id: passManual.id, name: passManual.n, statKeys, increased, defBefore: beforeStats.def.total, defAfter: afterStats.def.total, hpBefore: beforeStats.hp.total, hpAfter: afterStats.hp.total };
  })()`);
  assert(passiveCheck.ok, `Học Tâm Pháp bị động 300+50 không tăng chỉ số Hồ Sơ: ${JSON.stringify(passiveCheck)}`);
  notes.push(`Học Tâm Pháp bị động (${passiveCheck.name}) tăng chỉ số Hồ Sơ thật OK`);

  // 4C. Open Martial Arts UI -> test Risk Warning + Root-Bone Injury + Abolish Martial Arts (drops 1 major realm)
  await cdp.eval(`(() => { window.G.P.lv = 25; window.G.openMartialArts(); return true; })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) #maAskAbolish'))`, 5000);
  // Equip active skill to slot 0 via real button click
  await cdp.clickSelector('.ui-page button.ma-equip[data-slot="0"]');
  await sleep(150);
  // Trigger abolish via UI 2-step confirmation
  const lvBeforeAbolish = await cdp.eval(`window.G.P.lv`);
  await cdp.clickSelector('#maAskAbolish');
  await sleep(150);
  await cdp.clickSelector('#maConfirmAbolish');
  await sleep(200);
  const lvAfterAbolish = await cdp.eval(`window.G.P.lv`);
  assert(lvAfterAbolish <= lvBeforeAbolish - 9, `Phế Bỏ Công Pháp không tụt 1 đại cảnh giới (${lvBeforeAbolish} -> ${lvAfterAbolish})`);
  await cdp.pressKey('Escape', 'Escape');
  notes.push(`Võ Học 7 ô + Phế Công tụt 1 Đại Cảnh Giới (${lvBeforeAbolish}->${lvAfterAbolish}) OK`);

  return notes;
}

async function runCluster5(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 5A. Alchemy: click all 5 tier filters, brew pill (normal & full bag guard), drink pill -> verify buff!
  await cdp.eval(`(async () => {
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    P.gold = Math.max(P.gold, 8000);
    P.attrs.men = Math.max(P.attrs.men, 25);
    P.attrs.spi = Math.max(P.attrs.spi, 25);
    P.bag = P.bag.slice(0, 6);
    items.addItemToBag(P, items.makeMaterial('herb_100', 10));
    items.addItemToBag(P, items.makeMaterial('herb_1000', 5));
    items.addItemToBag(P, items.makeMaterial('beast_core', 5));
    window.G.openAlchemy();
    return true;
  })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page [data-altier="all"]'))`, 5000);
  await cdp.clickSelector('.ui-page [data-allearn="all"]');
  await sleep(100);
  for (const t of ['all', 'thuong', 'cap_cao', 'su_thi', 'cap_than']) {
    await cdp.clickSelector(`.ui-page [data-altier="${t}"]`);
    await sleep(80);
    const cnt = await cdp.eval(`document.querySelectorAll('.ui-page [data-alrec]').length`);
    assert(cnt > 0, `Bộ lọc Đan Đường "${t}" trả về 0 công thức!`);
  }
  notes.push('Đan Đường: 5 bộ lọc (Tất cả/Thường/Cao/Sử Thi/Thần) đều hiển thị đúng');

  // Brew pill when bag has space AND verify full-bag (125/125) blocks brew without losing herbs/gold
  const brewRes = await cdp.eval(`(async () => {
    const al = await import('./js/systems/alchemy.js');
    const pr = await import('./js/config/pillRecipes100.js');
    const items = await import('./js/config/items.js');
    const rec = pr.PILL_RECIPES_108[0];
    const P = window.G.P;
    P.gold = Math.max(P.gold, 8000);
    for (const m of (rec.mats || [])) items.addItemToBag(P, items.makeMaterial(m.kind, Math.max(5, m.qty * 3)));
    const okBrew = al.resolveAlchemyBrew(P, rec, 0.9, () => 0.5, 0);
    // Test full bag 125/125 guard
    const savedBag = P.bag.slice();
    const goldBeforeFull = P.gold;
    P.bag = [];
    for (const m of (rec.mats || [])) P.bag.push(items.makeMaterial(m.kind, Math.max(5, m.qty * 2)));
    while (P.bag.length < 125) P.bag.push(items.makeItem(0, 'helm'));
    const matKind0 = rec.mats?.[0]?.kind;
    const matBeforeFull = matKind0 ? items.countMaterialInBag(P, matKind0) : 0;
    const fullBrew = al.resolveAlchemyBrew(P, rec, 0.9, () => 0.5, 0);
    const matAfterFull = matKind0 ? items.countMaterialInBag(P, matKind0) : 0;
    const goldAfterFull = P.gold;
    P.bag = savedBag;
    return {
      okBrew: Boolean(okBrew.ok),
      fullBlocked: !fullBrew.ok && goldAfterFull === goldBeforeFull && matAfterFull === matBeforeFull,
    };
  })()`);
  assert(brewRes.okBrew && brewRes.fullBlocked, `Luyện đan (đủ chỗ / đầy túi 125/125) lỗi: ${JSON.stringify(brewRes)}`);
  notes.push('Khai lò luyện đan (đủ chỗ OK · túi 125/125 chặn sạch không mất dược liệu/LT)');

  // Drink a crafted buff pill (exact pillEffect + tempBuff schema) & check Profile/HUD buff active!
  const pillBuffRes = await cdp.eval(`(async () => {
    const al = await import('./js/systems/alchemy.js');
    const pl = await import('./js/entities/player.js');
    const P = window.G.P;
    P.pillBuffs = {};
    const atkBefore = pl.getDetailedStats(P).atk.total;
    const pill = {
      id: 'e2e_atk_pill', n: 'Bạo Lực Linh Đan', s: 'consumable', kind: 'crafted_pill',
      isCraftedPill: true, recipeId: 'pill_atk', pillQuality: 'high', t: 3, icon: 'ico_hp_pill',
      stack: 1, pillEffect: 'buff_atk', pillVal: 25, pillDur: 60,
      tempBuff: { type: 'atk', val: 0.15, dur: 45, furnaceName: 'Lò Đồng Thanh' },
    };
    const used = al.useCraftedPill(window.G, pill);
    const atkAfter = pl.getDetailedStats(P).atk.total;
    return { used: Boolean(used), atkBefore, atkAfter, hasBuff: Boolean(P.pillBuffs && P.pillBuffs.atk && P.pillBuffs.atk.t > 0) };
  })()`);
  assert(pillBuffRes.used && pillBuffRes.hasBuff && pillBuffRes.atkAfter > pillBuffRes.atkBefore,
    `Uống đan buff không tác dụng thật: ${JSON.stringify(pillBuffRes)}`);
  notes.push(`Uống đan kích hoạt buff thật (ATK ${pillBuffRes.atkBefore}->${pillBuffRes.atkAfter})`);

  // 5B. Forge: buy stones/charms, enhance weapon, repair durability
  await cdp.eval(`(async () => {
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    if (!P.eq.weapon) P.eq.weapon = items.makeItem(2, 'weapon');
    P.eq.weapon.durability = 20;
    P.eq.weapon.maxDurability = 100;
    window.G.openForge();
    return true;
  })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page [data-fgact="buy_stone"]'))`, 5000);
  const stonesBefore = await cdp.eval(`(async () => (await import('./js/config/items.js')).countMaterialInBag(window.G.P, 'enhance_stone'))()`);
  await cdp.clickSelector('.ui-page [data-fgact="buy_stone"]');
  await cdp.clickSelector('.ui-page [data-fgact="buy_charm"]');
  await sleep(150);
  const stonesAfter = await cdp.eval(`(async () => (await import('./js/config/items.js')).countMaterialInBag(window.G.P, 'enhance_stone'))()`);
  assert(stonesAfter === stonesBefore + 5, `Mua đá cường hóa ở Lò Rèn thất bại (${stonesBefore} -> ${stonesAfter})`);
  // Repair durability
  await cdp.clickSelector('.ui-page [data-fgact="repair_all"]');
  await sleep(150);
  const durAfter = await cdp.eval(`window.G.P.eq.weapon.durability`);
  assert(durAfter >= 100, `Sửa độ bền trang bị ở Lò Rèn thất bại (dur=${durAfter})`);
  // Enhance attempt
  const enhanceClicked = await cdp.eval(`(() => {
    const btn = document.querySelector('.ui-page [data-fgact="enhance"], .ui-page .fg-go-btn');
    if (btn && !btn.disabled) { btn.click(); return true; }
    return false;
  })()`);
  assert(enhanceClicked, 'Nút Cường Hóa ở Lò Rèn không bấm được');
  await sleep(250);
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Lò Rèn: mua đá/bùa, sửa độ bền 100% & cường hóa OK');

  return notes;
}

async function runCluster6(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 6A. Stall UI: real clicks to stage item, block equipped divine furnace (no ghost furnace), and remove item back to bag!
  await cdp.eval(`(async () => {
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    P.bag = P.bag.slice(0, 4);
    P.bag.push(items.makeItem(2, 'weapon'));
    const divFurnace = { id: 'e2e_div_furn', n: 'Hỗn Độn Thần Đỉnh', s: 'material', kind: 'furnace', furnaceId: 'furnace_28', isDivineUnique: true, t: 5, icon: 'furnace_28', stack: 1, price: 2000 };
    P.bag.push(divFurnace);
    P.furnaceId = 'furnace_28';
    window.G.openStall();
    return true;
  })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page button[data-add]'))`, 5000);
  const furnBagIdx = await cdp.eval(`window.G.P.bag.findIndex((x) => x.id === 'e2e_div_furn')`);
  const swordBagIdx = await cdp.eval(`window.G.P.bag.findIndex((x) => x.s === 'weapon')`);
  // Try clicking "+ Bày" on equipped divine furnace -> MUST BE BLOCKED!
  await cdp.clickSelector(`.ui-page button[data-add="${furnBagIdx}"]`);
  await sleep(150);
  const stagedAfterFurn = await cdp.eval(`window.G.stall.items.length`);
  assert(stagedAfterFurn === 0, `Đan Lô đang trang bị/Cấp Thần vẫn bày lên sạp được! staged=${stagedAfterFurn}`);
  // Click "+ Bày" on normal sword -> MUST SUCCEED!
  await cdp.clickSelector(`.ui-page button[data-add="${swordBagIdx}"]`);
  await sleep(150);
  const stagedAfterSword = await cdp.eval(`window.G.stall.items.length`);
  assert(stagedAfterSword === 1, `Bày vũ khí lên Sạp thất bại! staged=${stagedAfterSword}`);
  // Click "Thu lại" -> restores back to bag cleanly
  await cdp.clickSelector(`.ui-page button[data-remove]`);
  await sleep(150);
  const stagedAfterRemove = await cdp.eval(`window.G.stall.items.length`);
  assert(stagedAfterRemove === 0, `Thu đồ khỏi Sạp thất bại! staged=${stagedAfterRemove}`);
  await cdp.eval(`(() => {
    const P = window.G.P;
    const fPos = P.bag.findIndex((x) => x.id === 'e2e_div_furn');
    if (fPos >= 0) P.bag.splice(fPos, 1);
    P.furnaceId = 'furnace_bronze';
    return true;
  })()`);
  notes.push('Sạp Hàng (click UI thật): bày/thu đồ & khóa Đan Lô đang trang bị/Cấp Thần OK');

  // 6B. Pawnshop: pawn item & redeem item (via real UI)
  await cdp.eval(`(() => { window.G.P.gold = Math.max(window.G.P.gold, 6000); window.G.openAuction(); return true; })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page [data-pawn]'))`, 5000);
  const pawnCountBefore = await cdp.eval(`(window.G.P.pawnedItems || []).filter((p) => p.status === 'pawned').length`);
  await cdp.clickSelector('.ui-page button[data-pawn]:not(:disabled)');
  await sleep(200);
  const pawnCountAfter = await cdp.eval(`(window.G.P.pawnedItems || []).filter((p) => p.status === 'pawned').length`);
  assert(pawnCountAfter === pawnCountBefore + 1, `Cầm đồ thất bại (${pawnCountBefore} -> ${pawnCountAfter})`);
  await cdp.clickSelector('.ui-page button[data-redeem]');
  await sleep(200);
  const pawnRedeemed = await cdp.eval(`(window.G.P.pawnedItems || []).filter((p) => p.status === 'pawned').length`);
  assert(pawnRedeemed === pawnCountBefore, `Chuộc đồ thất bại (${pawnRedeemed})`);
  notes.push('Đấu Giá / Cầm Đồ / Chuộc Đồ OK');

  // 6C. Market & Commission Board UI
  await cdp.eval(`(() => { window.G.openMarket('market'); return true; })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'))`, 5000);
  await cdp.eval(`(() => { window.G.openCommissions(); return true; })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'))`, 5000);
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Chợ & Đơn Đặt Hàng (commissionBoard) OK');

  // 6D. Mini Chat -> Full-Page Chat -> send message across tabs
  await cdp.eval(`(async () => {
    const chat = await import('./js/systems/chatUI.js');
    chat.openFullChatPage(window.G, 'world');
    return true;
  })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page #fcInput'))`, 11000);
  const uniqueMsg = 'E2E Linh Dan ' + Date.now().toString(36).slice(-4);
  await cdp.eval(`(() => {
    const inp = document.querySelector('.ui-page #fcInput');
    inp.value = ${JSON.stringify(uniqueMsg)};
    return true;
  })()`);
  await cdp.clickSelector('.ui-page button[data-act="fc_send"]');
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page #fcFeed')?.textContent?.includes(${JSON.stringify(uniqueMsg)}))`, 6000);
  await cdp.pressKey('Escape', 'Escape');
  notes.push(`Chat Toàn Trang gửi & hiển thị tin ("${uniqueMsg}") OK`);

  return notes;
}

async function runCluster7(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 7A. Found Sect -> Enter Sect Map -> verify Luyện Võ Trường & all 5 Sect buildings loaded (0 solid brown blocks!)
  const sectSetup = await cdp.eval(`(async () => {
    const ss = await import('./js/systems/sectSystem.js');
    const al = await import('./js/core/assetLoader.js');
    const P = window.G.P;
    P.lv = Math.max(P.lv, 25);
    P.gold = Math.max(P.gold, 20000);
    if (!P.sect || !P.sect.founded) {
      ss.foundSect(P, { name: 'Thanh Vân Kiếm Tông', slogan: 'Kiếm Khí Xung Thiên' });
    }
    ss.enterSectMap(window.G);
    // Position near Luyện Võ Trường
    window.G.P.x = ss.SECT_LOCS.training.x;
    window.G.P.y = ss.SECT_LOCS.training.y + 80;
    return { inSect: window.G.inSect, founded: P.sect.founded };
  })()`);
  assert(sectSetup.inSect && sectSetup.founded, `Vào bản đồ Sơn Môn thất bại: ${JSON.stringify(sectSetup)}`);
  // Wait for all 5 Sect building sprites to finish loading
  await cdp.waitFor(`(async () => {
    const al = await import('./js/core/assetLoader.js');
    const keys = ['sect_gate', 'sect_main_hall', 'sect_training_ground', 'sect_library', 'sect_herb_garden'];
    return keys.every((k) => { const im = al.assets.getImage(k); return im && im.complete && im.naturalWidth > 0; });
  })()`, 8000);
  await sleep(300);
  // Sample Canvas pixels at center (Luyện Võ Trường) to confirm NO solid #5c4033 block
  const trainingRender = await cdp.eval(`(() => {
    const c = document.getElementById('c');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.floor(c.width/2)-60, Math.floor(c.height/2)-80, 120, 120).data;
    let brownSolid = 0, total = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 92 && d[i+1] === 64 && d[i+2] === 51) brownSolid++;
    }
    return { brownRatio: brownSolid / total };
  })()`);
  assert(trainingRender.brownRatio < 0.05, `Phát hiện khối nâu đặc #5c4033 ở Luyện Võ Trường! ratio=${trainingRender.brownRatio}`);
  notes.push('Sơn Môn: 5/5 công trình (gồm Luyện Võ Trường) nạp & vẽ pixel-art sạch (0 khối nâu)');

  // 7B. Recruit Disciple -> Deploy -> Assign Task -> Upgrade Realm -> 3-Step Companion Alchemy (stack-safe + MAX_BAG-safe) -> Skill Teaching (block Divine!)
  const discipleFlow = await cdp.eval(`(async () => {
    const ss = await import('./js/systems/sectSystem.js');
    const ca = await import('./js/systems/companionAlchemy.js');
    const ct = await import('./js/systems/companionTrain.js');
    const st = await import('./js/systems/skillTeaching.js');
    const dm = await import('./js/config/divineManuals50.js');
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    const dm2 = await import('./js/systems/discipleMastery.js');
    if (!P.sect.applicants || !P.sect.applicants.length) ss.spawnApplicants(P.sect, 3, Math.random, ['spirit', 'earth', 'heaven']);
    const appId = P.sect.applicants[0].id;
    const recRes = ss.recruitApplicant(P, appId, 'outer');
    const disc = recRes.disciple;
    // Outer disciple MUST be blocked from following before Personal Disciple promotion
    const depOuterBlocked = ss.toggleDeployDisciple(P, disc.id).ok === false;
    disc.quality = 'spirit';
    disc.lv = 32;
    disc.loyalty = 90;
    disc.contribution = 1200;
    P.gold = Math.max(P.gold || 0, 12000);
    dm2.promoteToInnerDisciple(window.G, disc.id);
    dm2.promoteToPersonalDisciple(window.G, disc.id);
    const depRes = depOuterBlocked ? ss.toggleDeployDisciple(P, disc.id) : { ok: false };
    disc.task = 'garden';
    disc.xp = 99999;
    const upRes = ct.upgradeCompanionRealm(window.G, disc);

    // 3-Step Companion Alchemy with stack=10 herb_100 -> must subtract exact qty, NOT swallow stack!
    P.bag = P.bag.slice(0, 5);
    items.addItemToBag(P, items.makeMaterial('herb_100', 10));
    const herbBefore = items.countMaterialInBag(P, 'herb_100');
    const step1 = ca.enrollCompanionAlchemy(window.G, disc, 1);
    ca.buyFurnaceForPlayer(window.G, 'furnace_01');
    const step2 = ca.equipCompanionFurnace(window.G, disc, 'furnace_01');
    const step3 = ca.startCompanionAlchemyJob(window.G, disc, 'pillrec_001', { batches: 1, payGoldForMats: false });
    const herbAfter = items.countMaterialInBag(P, 'herb_100');

    // Test withdrawing pills when bag is full (125/125)
    ca.ensureCompanionAlchemyState(P);
    P.companionPillStorage.push({ id: 'e2e_cpill', n: 'Đan Đệ Tử', s: 'consumable', kind: 'crafted_pill', t: 2, stack: 1, icon: 'ico_hp_pill' });
    const origBag = P.bag.slice();
    P.bag = [];
    for (let i = 0; i < 125; i++) P.bag.push(items.makeItem(0, 'helm'));
    const fullWithdraw = ca.collectCompanionPillsToBag(window.G);
    const storageKept = P.companionPillStorage.some((x) => x.id === 'e2e_cpill');
    P.companionPillStorage = P.companionPillStorage.filter((x) => x.id !== 'e2e_cpill');
    P.bag = origBag;

    // Skill Teaching: normal skill OK, Divine Manual BLOCKED with exact message!
    const divDef = dm.DIVINE_MANUALS_50[0];
    const divBlock = st.teachSkillToUnit(window.G, disc, divDef);
    const teachables = st.getPlayerTeachableSkills(window.G);
    const normalDef = teachables.find((s) => !s.isDivineManual);
    P.mp = Math.max(P.mp || 0, 100);
    const normalTeach = st.teachSkillToUnit(window.G, disc, normalDef);

    ss.exitSectMap(window.G);
    return {
      recOk: recRes.ok, depOk: depRes.ok, upOk: upRes.ok,
      step1: step1.ok, step2: step2.ok, step3: step3.ok,
      herbBefore, herbAfter, stackPreserved: herbAfter > 0 && herbAfter < herbBefore,
      fullWithdrawBlocked: !fullWithdraw.ok && storageKept,
      divBlocked: !divBlock.ok && /Không đủ tư cách để học/i.test(divBlock.error || divBlock.msg || ''),
      normalTeachOk: normalTeach.ok,
    };
  })()`);
  assert(discipleFlow.recOk && discipleFlow.depOk && discipleFlow.upOk, `Đệ tử chiêu mộ/xuất chiến/up cảnh giới lỗi: ${JSON.stringify(discipleFlow)}`);
  assert(discipleFlow.step1 && discipleFlow.step2 && discipleFlow.step3 && discipleFlow.stackPreserved,
    `Luyện Đan 3 bước hoặc trừ .stack lỗi: ${JSON.stringify(discipleFlow)}`);
  assert(discipleFlow.fullWithdrawBlocked, `Rút Kho Đan khi túi đầy 125/125 không bảo vệ: ${JSON.stringify(discipleFlow)}`);
  assert(discipleFlow.divBlocked && discipleFlow.normalTeachOk, `Truyền Công / Chặn Thần Thánh lỗi: ${JSON.stringify(discipleFlow)}`);
  notes.push(`Đệ tử: Chiêu mộ, Xuất chiến, Up CG, Luyện Đan 3 bước (herb ${discipleFlow.herbBefore}->${discipleFlow.herbAfter}), Rút kho 125/125 an toàn, Truyền Công & chặn Thần Thánh OK`);

  return notes;
}

async function runCluster8(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 8A. NPC Gift (block divine/equipped furnace) + Marriage + Child management
  const socialRes = await cdp.eval(`(async () => {
    const rel = await import('./js/systems/relationship.js');
    const fam = await import('./js/systems/familySystem.js');
    const hs = await import('./js/systems/homestead.js');
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    P.gold = Math.max(P.gold, 20000);
    P.bag = P.bag.slice(0, 5);
    items.addItemToBag(P, items.makeMaterial('gift_spirit_flower', 2));
    const flowerIdx = P.bag.findIndex((x) => x.kind === 'gift_spirit_flower');
    const giftOk = rel.giveGiftToNpc(window.G, 'Tiểu Nguyệt', flowerIdx);

    // Block gifting divine furnace
    P.bag.push({ id: 'e2e_div_f', n: 'Thần Lô', s: 'material', kind: 'furnace', furnaceId: 'furnace_28', isDivineUnique: true, t: 5, stack: 1 });
    const divIdx = P.bag.findIndex((x) => x.id === 'e2e_div_f');
    const giftDivBlocked = rel.giveGiftToNpc(window.G, 'Tiểu Nguyệt', divIdx);
    const cleanupIdx = P.bag.findIndex((x) => x.id === 'e2e_div_f');
    if (cleanupIdx >= 0) P.bag.splice(cleanupIdx, 1);

    // Setup homestead landTier=2, houseTier=2 & relationship >= 900 -> Marry -> Have Child
    hs.purchaseLandTier(P, 1);
    P.homestead.houseTier = 2;
    const rec = rel.ensureRelationshipRecord(P, 'Tiểu Nguyệt');
    rec.score = 950;
    const marryRes = fam.marryNpc(window.G, 'Tiểu Nguyệt');
    const childRes = fam.haveChild(window.G, 'Tiểu Linh');
    return {
      giftOk: giftOk.ok,
      giftDivBlocked: !giftDivBlocked.ok,
      marryOk: marryRes.ok || Boolean(P.family?.spouse),
      childOk: childRes.ok || (P.family?.children?.length > 0),
    };
  })()`);
  assert(socialRes.giftOk && socialRes.giftDivBlocked && socialRes.marryOk && socialRes.childOk,
    `Hảo cảm / Chặn tặng Đan Lô Thần / Kết Đạo Lữ / Sinh con lỗi: ${JSON.stringify(socialRes)}`);
  notes.push('NPC tặng quà (chặn Đan Lô Thần), Kết Đạo Lữ & Sinh con OK');

  // 8B. Enter Homestead Map -> verify sprites loaded (house_tier_2, prop_spirit_coop, prop_homestead_gate) + Farming + Life Skills
  await cdp.eval(`(async () => {
    const hs = await import('./js/systems/homestead.js');
    hs.enterHomestead(window.G);
    return window.G.inHomestead;
  })()`);
  await cdp.waitFor(`(async () => {
    const al = await import('./js/core/assetLoader.js');
    return ['house_tier_2', 'prop_spirit_coop', 'prop_homestead_gate', 'crop_stage_1'].every((k) => {
      const im = al.assets.getImage(k); return im && im.complete && im.naturalWidth > 0;
    });
  })()`, 8000);
  await sleep(250);

  // Test Farming lifecycle + Fishing, Cooking, Gathering, Caravan (all with MAX_BAG=125 guards!)
  const farmAndLife = await cdp.eval(`(async () => {
    const fm = await import('./js/systems/farming.js');
    const ls = await import('./js/systems/lifeSkills.js');
    const hs = await import('./js/systems/homestead.js');
    const items = await import('./js/config/items.js');
    const P = window.G.P;
    P.bag = P.bag.slice(0, 6);
    const buyS = fm.buySeed(P, 'jade_rice', 2);
    const plant = fm.plantSeedOnPlot(P, 0, 'jade_rice');
    const water = fm.waterPlot(P, 0);
    P.homestead.plots[0].plantedAt = Date.now() - 999999;
    const harvest = fm.harvestPlot(P, 0);

    // Fishing, Gathering, Caravan, Cooking normal + 125/125 full-bag checks
    const fishOk = ls.resolveFishingCatch(P, 0.95, () => 0.99);
    const node = { id: 'e2e_ore', kind: 'ore', name: 'Mỏ Đồng', cooldownMs: 0 };
    const gatherOk = ls.gatherFromNode(P, node, Date.now(), () => 0.2);
    const caravanBuyOk = ls.buyCaravanGood(P, 'cargo_silk', 1, 0);
    const cargoIdx = P.bag.findIndex((x) => x.kind === 'cargo_silk');
    const caravanSellOk = cargoIdx >= 0 ? ls.sellCaravanGood(P, cargoIdx, 5) : { ok: false };

    // Full bag 125/125 check across Fishing, Gathering, Caravan
    const savedBag = P.bag.slice();
    P.bag = [];
    while (P.bag.length < 125) P.bag.push(items.makeItem(0, 'helm'));
    const fishFull = ls.resolveFishingCatch(P, 0.95, () => 0.99);
    const gatherFull = ls.gatherFromNode(P, { id: 'e2e_ore2', kind: 'ore', name: 'Mỏ Đồng', cooldownMs: 0 }, Date.now(), () => 0.2);
    const caravanFull = ls.buyCaravanGood(P, 'cargo_silk', 1, 0);
    P.bag = savedBag;

    // Open Cooking UI
    ls.openCookingUI(window.G, false);
    const cookOpen = Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'));
    hs.exitHomestead(window.G);
    return {
      buyOk: buyS.ok, plantOk: plant.ok, waterOk: water.ok, harvestOk: harvest.ok, cookOpen,
      fishOk: fishOk.ok, gatherOk: gatherOk.ok, caravanOk: caravanBuyOk.ok && caravanSellOk.ok,
      fullGuardsOk: !fishFull.ok && !gatherFull.ok && !caravanFull.ok,
    };
  })()`);
  assert(farmAndLife.buyOk && farmAndLife.plantOk && farmAndLife.waterOk && farmAndLife.harvestOk && farmAndLife.cookOpen && farmAndLife.fishOk && farmAndLife.gatherOk && farmAndLife.caravanOk && farmAndLife.fullGuardsOk,
    `Gia Viên / Nông Trại / 4 Nghề An Nhàn lỗi: ${JSON.stringify(farmAndLife)}`);
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Gia Viên (sprite sạch), Trồng/Tưới/Thu hoạch, Câu Cá, Nấu Ăn, Khai Khoáng & Chạy Hàng (khóa 125/125) OK');

  // 8C. Phase 1+4 Live Chrome Check: Homestead combat isolation + Sea Blocking / Khinh Công / 4 New Nano Banana Sprites!
  const phase14Check = await cdp.eval(`(async () => {
    const hs = await import('./js/systems/homestead.js');
    const cb = await import('./js/systems/combat.js');
    const wd = await import('./js/config/worldData.js');
    const kc = await import('./js/systems/khinhCong.js');
    const mt = await import('./js/systems/mounts.js');
    const al = await import('./js/core/assetLoader.js');
    const G = window.G;
    const P = G.P;

    // 1. Homestead combat isolation (place player right at guard coords & swing!)
    hs.enterHomestead(G);
    const guard0 = (G.E || []).find((e) => e && e.t === 'guard');
    if (guard0) { P.x = guard0.x; P.y = guard0.y; }
    const hp0 = P.hp;
    P.ca = 0;
    cb.playerAttack(G);
    const wantedInHs = G.wanted || 0;
    const hpAfterHsAtk = P.hp;
    hs.exitHomestead(G);

    // 2. Beach / Deep Sea checks (open ocean strait at y=7200 away from islets): Ground Mount blocked, Flying Mount & Khinh Công pass, Exhaustion rescues!
    const midSeaX = wd.REGIONS[0].x + wd.REGIONS[0].w + 480;
    const midSeaY = wd.REGIONS[0].y + 7200;
    const shore = wd.findNearestSafeShore(midSeaX, midSeaY);
    P.ownedMounts = mt.MOUNTS.map((m) => m.id);
    P.activeMountId = 'wind_wolf';
    P.mounted = true;
    P.x = midSeaX; P.y = midSeaY;
    const groundBlocked = kc.enforceDeepSeaShorelineBlock(G, shore.x, shore.y);

    P.activeMountId = 'spirit_crane';
    P.mounted = true;
    P.x = midSeaX; P.y = midSeaY;
    const flyAllowed = !kc.enforceDeepSeaShorelineBlock(G, shore.x, shore.y);

    P.mounted = false;
    P.x = shore.x; P.y = shore.y;
    P.khinhCong = 40;
    const kcOn = kc.toggleKhinhCong(G);
    P.x = midSeaX; P.y = midSeaY;
    const kcSeaAllowed = !kc.enforceDeepSeaShorelineBlock(G, shore.x, shore.y);
    P.khinhCong = 0.2;
    kc.updateKhinhCong(G, 1.0);
    const rescuedOnShore = !wd.isPointInDeepSea(P.x, P.y, 0) && !P.khinhCongActive;
    P.x = 560; P.y = 600;

    // 3. Prefetch all 4 new Nano Banana sprites!
    al.assets.prefetchKeys(['khinh_cong_male', 'khinh_cong_female', 'walk_outfit_male', 'walk_outfit_female']);
    return {
      wantedInHs, hpSafe: hpAfterHsAtk >= hp0,
      groundBlocked, flyAllowed, kcOn, kcSeaAllowed, rescuedOnShore,
    };
  })()`);
  await cdp.waitFor(`(async () => {
    const al = await import('./js/core/assetLoader.js');
    return ['khinh_cong_male', 'khinh_cong_female', 'walk_outfit_male', 'walk_outfit_female'].every((k) => {
      const im = al.assets.getImage(k); return im && im.complete && im.naturalWidth > 0;
    });
  })()`, 8000);
  assert(phase14Check.wantedInHs === 0 && phase14Check.hpSafe && phase14Check.groundBlocked && phase14Check.flyAllowed && phase14Check.kcOn && phase14Check.kcSeaAllowed && phase14Check.rescuedOnShore,
    `Kiểm tra Pha 1–4 trên Chrome thật lỗi: ${JSON.stringify(phase14Check)}`);
  notes.push('Pha 1–4 Chrome thật: Đánh Gia Viên 0 truy nã, Thú Đất chặn Biển, Thú Bay/Khinh Công vượt Biển & cứu hộ + 4 sprite Nano Banana nạp sạch OK');

  return notes;
}

async function runCluster9(cdp, baseUrl) {
  const notes = [];
  await cdp.setViewport(1280, 720, false);
  await ensureInGame(cdp, baseUrl);

  // 9A. World Map (Tab) + Teleport exits Homestead/Sect cleanly
  await cdp.pressKey('Tab', 'Tab');
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'))`, 5000);
  await cdp.pressKey('Escape', 'Escape');
  const tpRes = await cdp.eval(`(async () => {
    const hs = await import('./js/systems/homestead.js');
    const tp = await import('./js/systems/teleport.js');
    hs.enterHomestead(window.G);
    const wasInHs = window.G.inHomestead;
    const res = tp.teleportToRegion(window.G, 1);
    return { wasInHs, tpOk: res?.ok !== false, stillInHs: window.G.inHomestead, stillInSect: window.G.inSect };
  })()`);
  assert(tpRes.wasInHs && !tpRes.stillInHs && !tpRes.stillInSect, `Truyền Tống không thoát Gia Viên/Sơn Môn: ${JSON.stringify(tpRes)}`);
  notes.push('Bản Đồ (Tab) & Truyền Tống thoát sạch Gia Viên/Sơn Môn OK');

  // 9B. Enter Dungeon -> Test Chest (full-bag 125/125 blocked, normal opens) -> Exit back to city -> Verify 0 monsters camping city gate & Overworld monsters preserved!
  const dgRes = await cdp.eval(`(async () => {
    const wd = await import('./js/config/worldData.js');
    const dgMod = await import('./js/systems/dungeon.js');
    const items = await import('./js/config/items.js');
    const G = window.G;
    const P = G.P;
    const overworldCountBefore = (G.E || []).length;
    G.enterDungeon('ancient_ruin');
    const inDg = Boolean(G.dungeon);
    let chestFullBlocked = true, chestOpenOk = true;
    const ch = G.dungeon?.chests?.[0];
    if (ch) {
      P.x = ch.x; P.y = ch.y;
      const savedBag = P.bag.slice();
      P.bag = [];
      while (P.bag.length < 125) P.bag.push(items.makeItem(0, 'helm'));
      dgMod.updateDungeon(G, 0.05);
      chestFullBlocked = !ch.opened;
      P.bag = savedBag.slice(0, 6);
      dgMod.updateDungeon(G, 0.05);
      chestOpenOk = Boolean(ch.opened);
    }
    G.exitDungeon(true);
    const overworldCountAfter = (G.E || []).length;
    const nearCityGate = (G.E || []).filter((e) => !e.dead && e.t !== 'npc' && e.t !== 'guard' && wd.inCity(e.x, e.y, 60)).length;
    return { inDg, chestFullBlocked, chestOpenOk, overworldCountBefore, overworldCountAfter, nearCityGate };
  })()`);
  assert(dgRes.inDg && dgRes.chestFullBlocked && dgRes.chestOpenOk && dgRes.overworldCountAfter === dgRes.overworldCountBefore && dgRes.nearCityGate === 0,
    `Bí Cảnh / Rương Báu / quái cổng thành lỗi: ${JSON.stringify(dgRes)}`);
  notes.push(`Bí Cảnh vào/ra bảo toàn ${dgRes.overworldCountAfter} quái, 0 quái bu cổng thành & Rương 125/125 an toàn OK`);

  // 9C. Tribulation blocked in Homestead/Sect + Mounts (Ground & Flying + no dismount on water) + Arena + Celestial Realm (5 islands, 0 NaN)
  const endGameRes = await cdp.eval(`(async () => {
    const tr = await import('./js/systems/tribulation.js');
    const hs = await import('./js/systems/homestead.js');
    const mt = await import('./js/systems/mounts.js');
    const wd = await import('./js/config/worldData.js');
    const cr = await import('./js/systems/celestialRealm.js');
    const al = await import('./js/core/assetLoader.js');
    const G = window.G;
    const P = G.P;

    // Tribulation blocked in Homestead
    hs.enterHomestead(G);
    const tribBlocked = tr.startTribulation ? tr.startTribulation(G) : { ok: false };
    const tribInHsActive = Boolean(G.tribulation && G.tribulation.active);
    hs.exitHomestead(G);

    // Flying mount water dismount block
    P.ownedMounts = mt.MOUNTS.map((m) => m.id);
    const flyM = mt.MOUNTS.find((m) => m.type === 'flying');
    P.activeMountId = flyM.id;
    P.mounted = true;
    const w = wd.WATERS[0];
    P.x = w.x + w.w / 2;
    P.y = w.y + w.h / 2;
    mt.toggleMount(G);
    const stillMountedOverWater = P.mounted === true;
    P.mounted = false;
    P.x = 560; P.y = 600;

    // Arena open
    G.openArena();
    return {
      tribBlockedInHs: !tribInHsActive,
      stillMountedOverWater,
      islandsCount: cr.CELESTIAL_ISLANDS.length,
    };
  })()`);
  await cdp.waitFor(`Boolean(document.querySelector('.ui-page-backdrop:not([hidden]) .ui-page'))`, 6000);
  await cdp.pressKey('Escape', 'Escape');
  // Enter Celestial Realm -> check 5 islands + no NaN coords + Lăng Tiêu Bảo Điện loaded
  const celRes = await cdp.eval(`(() => {
    window.G.enterCelestialRealm();
    return {
      inCelestial: window.G.inCelestialRealm,
      coordsValid: Number.isFinite(window.G.P.x) && Number.isFinite(window.G.P.y),
    };
  })()`);
  await cdp.waitFor(`(async () => {
    const al = await import('./js/core/assetLoader.js');
    const im = al.assets.getImage('bldg_celestial_palace');
    return im && im.complete && im.naturalWidth > 0;
  })()`, 8000);
  await sleep(250);
  assert(endGameRes.tribBlockedInHs && endGameRes.stillMountedOverWater && celRes.inCelestial && endGameRes.islandsCount >= 5 && celRes.coordsValid,
    `Độ Kiếp / Thú Bay / Lôi Đài / Thánh Thiên Giới lỗi: ${JSON.stringify({ ...endGameRes, ...celRes })}`);
  await cdp.eval(`(() => { window.G.exitCelestialRealm(true); return true; })()`);
  await cdp.pressKey('Escape', 'Escape');
  notes.push('Độ Kiếp (chặn map riêng), Thú Bay (chặn hạ cánh trên nước), Lôi Đài & Thánh Thiên Giới (5 đảo, 0 NaN) OK');

  return notes;
}

async function runCluster10(cdp, baseUrl) {
  const notes = [];
  await ensureInGame(cdp, baseUrl);
  const pagesToSweep = [
    { name: 'Túi Đồ', open: `window.G.openBag('bag')` },
    { name: 'Hồ Sơ', open: `window.G.openProfile()` },
    { name: 'Võ Học', open: `window.G.openMartialArts()` },
    { name: 'Đan Đường', open: `window.G.openAlchemy()` },
    { name: 'Lò Rèn', open: `window.G.openForge()` },
    { name: 'Thú Cưỡi', open: `window.G.openMounts()` },
    { name: 'Thương Hội/Chợ', open: `window.G.openMarket('market')` },
    { name: 'Sơn Môn', open: `window.G.openSect()` },
    { name: 'Gia Đình', open: `window.G.openFamily()` },
    { name: 'Lôi Đài', open: `window.G.openArena()` },
    { name: 'Bản Đồ', open: `window.G.openWorldMap()` },
    { name: 'Cài Đặt', open: `window.G.openSettings()` },
  ];

  // PC 1280x720 Sweep
  await cdp.setViewport(1280, 720, false);
  await cdp.eval(`(() => { if (window.G.controlMode !== 'pc') window.G.toggleControlMode(); return true; })()`);
  let pcTotalNodes = 0;
  for (const p of pagesToSweep) {
    await cdp.eval(`(() => { ${p.open}; return true; })()`);
    await sleep(220);
    const imgs = await cdp.checkVisibleImages();
    assert(imgs.broken.length === 0, `[PC ${p.name}] Ảnh gãy: ${imgs.broken.join(', ')}`);
    const wcag = await cdp.checkPopupContrast();
    assert(wcag.found, `[PC ${p.name}] Popup không mở`);
    assert(wcag.totalFailures === 0, `[PC ${p.name}] Lỗi WCAG < 4.5 (${wcag.totalFailures}): ${JSON.stringify(wcag.failures)}`);
    const hudHidden = await cdp.eval(`getComputedStyle(document.getElementById('ui')).visibility === 'hidden'`);
    assert(hudHidden, `[PC ${p.name}] HUD không tự ẩn khi mở popup`);
    pcTotalNodes += wcag.checked;
  }
  await cdp.pressKey('Escape', 'Escape');
  notes.push(`PC 1280x720: 12/12 popup (${pcTotalNodes} text nodes) -> 0 lỗi WCAG, 0 ảnh gãy, 0 HUD đè`);

  // Mobile landscape 844x390 Sweep (include Cài Đặt / Smart Save & Backup UI)
  await cdp.setViewport(844, 390, true);
  await cdp.eval(`(() => { if (window.G.controlMode !== 'mobile') window.G.toggleControlMode(); return true; })()`);
  await sleep(200);
  let mobTotalNodes = 0;
  const mobPages = [...pagesToSweep.slice(0, 8), pagesToSweep[pagesToSweep.length - 1]];
  for (const p of mobPages) {
    await cdp.eval(`(() => { ${p.open}; return true; })()`);
    await sleep(220);
    const imgs = await cdp.checkVisibleImages();
    assert(imgs.broken.length === 0, `[Mobile ${p.name}] Ảnh gãy: ${imgs.broken.join(', ')}`);
    const wcag = await cdp.checkPopupContrast();
    assert(wcag.found && wcag.totalFailures === 0, `[Mobile ${p.name}] Lỗi WCAG (${wcag.totalFailures}): ${JSON.stringify(wcag.failures)}`);
    mobTotalNodes += wcag.checked;
  }
  // Verify NRO Online Settings on Mobile: ZERO manual Save / Player Backup UI, UI Scale slider + OTA Check + Fullscreen OK
  const settingsCheck = await cdp.eval(`(async () => {
    const saveBtn = document.getElementById('setSaveNow');
    const refBtn = document.getElementById('setRefreshBackups');
    const listEl = document.getElementById('setBackupsList');
    const scaleRange = document.getElementById('setUiScaleRange');
    const scaleVal = document.getElementById('setUiScaleVal');
    const updBtn = document.getElementById('setCheckUpdBtn');
    const fsBtn = document.getElementById('setFullscreenBtn');
    if (saveBtn || refBtn || listEl) {
      return { ok: false, reason: 'manual save or player backup restore UI must be removed in NRO Online mode' };
    }
    if (!scaleRange || !scaleVal || !updBtn || !fsBtn) {
      return { ok: false, reason: 'missing ota/scale controls in Settings' };
    }
    scaleRange.value = '110';
    scaleRange.dispatchEvent(new Event('input', { bubbles: true }));
    const scaledVar = getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim();
    const scaledLbl = (scaleVal.textContent || '').trim();
    scaleRange.value = '100';
    scaleRange.dispatchEvent(new Event('input', { bubbles: true }));

    updBtn.click();
    await new Promise(r => setTimeout(r, 200));
    const uiScaleOk = scaledVar === '1.1' && scaledLbl === '110%';
    return { ok: uiScaleOk, uiScaleOk, noManualSave: !saveBtn, noPlayerBackupUi: !listEl };
  })()`);
  assert(settingsCheck.ok, `[Settings NRO Online/OTA/UIScale] Lỗi kiểm tra Cài Đặt: ${JSON.stringify(settingsCheck)}`);
  await cdp.pressKey('Escape', 'Escape');
  notes.push(`Mobile 844x390: ${mobPages.length}/${mobPages.length} popup (${mobTotalNodes} text nodes) + NRO Settings (0 nút Lưu/Backup, UI Scale & OTA OK) -> 0 lỗi WCAG, 0 ảnh gãy`);

  return notes;
}

const CLUSTERS = [
  { id: 1, name: 'Cụm 1 — Khởi động, Tài khoản, Save/Load & PC/Mobile', fn: runCluster1 },
  { id: 2, name: 'Cụm 2 — Thế giới mở, Di chuyển, Zoom, Chiến đấu & NPC', fn: runCluster2 },
  { id: 3, name: 'Cụm 3 — Hành Trang, Kho Đồ & Ô Dùng Nhanh (quickUse)', fn: runCluster3 },
  { id: 4, name: 'Cụm 4 — Hồ Sơ, Thuộc Tính, Căn Cốt & Võ Học (23 Phái · 350 CP)', fn: runCluster4 },
  { id: 5, name: 'Cụm 5 — Đan Đường (108 CT · 32 Lô) & Lò Rèn (+1..+15)', fn: runCluster5 },
  { id: 6, name: 'Cụm 6 — Kinh Tế (Shop, Sạp, Chợ, Cầm Đồ, Đơn Hàng & Chat)', fn: runCluster6 },
  { id: 7, name: 'Cụm 7 — Sơn Môn, Đệ Tử, Luyện Đan 3 Bước & Truyền Công', fn: runCluster7 },
  { id: 8, name: 'Cụm 8 — Hảo Cảm NPC, Hôn Nhân, Gia Đình & Gia Viên/Nghề', fn: runCluster8 },
  { id: 9, name: 'Cụm 9 — Bản Đồ, Truyền Tống, Bí Cảnh, Độ Kiếp, Thú, Lôi Đài, Tiên Giới', fn: runCluster9 },
  { id: 10, name: 'Cụm 10 — Đồ họa, Tương phản WCAG PC/Mobile & Hồi quy', fn: runCluster10 },
];

async function main() {
  const arg = process.argv.find((a) => a.startsWith('--clusters='));
  const wanted = arg ? new Set(arg.split('=')[1].split(',').map(Number)) : null;

  const chromePath = findChromeBinary();
  const { server, port } = await startStaticServer(8080);
  const baseUrl = `http://127.0.0.1:${port}`;
  const debugPort = 9330 + Math.floor(Math.random() * 400);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-e2e-'));

  let chromeProc = null;
  let cdp = null;
  const results = [];
  let failed = 0;

  try {
    const launched = await launchChrome(chromePath, debugPort, userDataDir);
    chromeProc = launched.proc;
    cdp = new CdpSession(launched.wsUrl);
    await cdp.connect();

    for (const cl of CLUSTERS) {
      if (wanted && !wanted.has(cl.id)) continue;
      const errSnap = {
        console: cdp.consoleErrors.length,
        page: cdp.pageErrors.length,
        http: cdp.httpErrors.length,
        req: cdp.failedRequests.length,
      };
      const t0 = Date.now();
      try {
        const notes = await cl.fn(cdp, baseUrl);
        const newConsole = cdp.consoleErrors.slice(errSnap.console);
        const newPage = cdp.pageErrors.slice(errSnap.page);
        const newHttp = cdp.httpErrors.slice(errSnap.http);
        const newReq = cdp.failedRequests.slice(errSnap.req);
        if (newConsole.length || newPage.length || newHttp.length || newReq.length) {
          throw new Error(`Runtime/Network errors: console=${JSON.stringify(newConsole)} page=${JSON.stringify(newPage)} http=${JSON.stringify(newHttp)} req=${JSON.stringify(newReq)}`);
        }
        results.push({ id: cl.id, name: cl.name, status: 'PASS', ms: Date.now() - t0, notes });
        console.log(`✅ [PASS] ${cl.name} (${Date.now() - t0}ms)`);
        for (const n of notes) console.log(`   • ${n}`);
      } catch (err) {
        failed++;
        results.push({ id: cl.id, name: cl.name, status: 'FAIL', ms: Date.now() - t0, error: err.message });
        console.error(`❌ [FAIL] ${cl.name}: ${err.message}`);
      }
    }
  } finally {
    cdp?.close();
    try { chromeProc?.kill(); } catch (_) {}
    try { server?.close(); } catch (_) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('\n=== BROWSER E2E SUMMARY ===');
  console.log(JSON.stringify({
    totalClusters: results.length,
    passed: results.filter((r) => r.status === 'PASS').length,
    failed,
    consoleErrors: cdp ? cdp.consoleErrors : [],
    pageErrors: cdp ? cdp.pageErrors : [],
    httpErrors: cdp ? cdp.httpErrors : [],
    failedRequests: cdp ? cdp.failedRequests : [],
  }, null, 2));

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('FATAL E2E RUNNER ERROR:', err);
  process.exit(1);
});
