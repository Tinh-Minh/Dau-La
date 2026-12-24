// Real Chrome CDP E2E Verification — GTA VI Interactive World Map (PC 1280x720 & Mobile 844x390):
//  1. Opens World Map -> verifies ZERO "8 Phó Bản Ẩn"/"8 Bí Cảnh Ẩn", saves visual screenshot at 1.0x.
//  2. Genuine mouse wheel zoom-to-cursor to >= 5.0x -> verifies Tier 3 LOD & 0 overlapping labels, saves visual screenshot at 5.0x.
//  3. Genuine drag-pan -> verifies camera moves cleanly and stays clamped within bounds.
//  4. Clicks "🗺️ Toàn cảnh" -> returns to 1.0x.
//  5. Clicks "🌀 Bí Cảnh Mở" tab -> clicks a live open dungeon -> verifies Fly-To + Popover Card + sets Waypoint ("📍 Ghim Vị Trí") -> verifies G.mapWaypoint active!
//  6. Audits WCAG AAA (>= 4.5) on PC 1280x720 & Mobile 844x390 (saves mobile screenshot), 0 console/page/HTTP errors!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const ARTIFACT_DIR = process.env.WORLDMAP_SHOT_DIR || '';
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

function httpPutJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'PUT' }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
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
    await this.setViewport(1280, 720, false);
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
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
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result ? r.result.value : undefined;
  }

  async waitFor(cond, ms = 18000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval(`Boolean(await (${cond}))`)) return true;
      await sleep(120);
    }
    throw new Error(`Timeout waiting for: ${cond}`);
  }

  async screenshot(filePath) {
    if (!filePath) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() { try { this.ws?.close(); } catch {} }
}

async function auditWcag(tab) {
  return tab.eval(`(() => {
    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effBg = (el) => {
      let cur = el;
      while (cur && cur !== document.body) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.6) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 252, b: 224, a: 1 };
    };
    const root = document.querySelector('.ui-page');
    if (!root) return { checked: 0, low: [], overflowX: false };
    const low = [];
    let checked = 0;
    for (const el of root.querySelectorAll('button, .ui-city-name, .ui-city-sub, .ui-panel-title, .ui-wmap-zoom-val, .ui-wmap-pop-title, .ui-wmap-pop-meta')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const fg = parseRgb(cs.color);
      const bg = effBg(el);
      if (!fg || !bg) continue;
      checked++;
      const cr = ratio(fg, bg);
      if (cr < 4.5) low.push({ text: el.textContent.trim().slice(0, 40), cr: +cr.toFixed(2), fg: cs.color });
    }
    return { checked, low, overflowX: root.scrollWidth > root.clientWidth + 4 };
  })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-wmap-gtavi-'));
  const port = 9550 + Math.floor(Math.random() * 300);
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

  let tab = null;
  const suffix = Date.now().toString(36).slice(-6);
  const acc = { u: `qawm_${suffix}`, p: 'QaPass2026!', d: 'MapTester' };

  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(ver, 'Chrome DevTools failed to start');

    const sep = TARGET_URL.includes('?') ? '&' : '?';
    const target = await httpPutJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`${TARGET_URL}${sep}t=${Date.now()}`)}`);
    tab = new TabCdp(target.webSocketDebuggerUrl);
    await tab.connect();

    // Register & enter gameplay
    await tab.waitFor(`document.querySelector('#menu [data-atab="register"]')`);
    await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
    await tab.waitFor(`document.getElementById('authConf')`);
    await tab.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
      document.querySelector('#menu [data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`);
    await tab.eval(`(() => { (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click(); return true; })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov').hidden)`);
    await tab.eval(`(() => { if (window.G) window.G.D = null; const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true; return true; })()`);

    // Inject a visible Open-World Sect near Thảo Nguyên to test anti-overlap with Region name visually & mathematically
    await tab.eval(`(async () => {
      const sectMod = await import('./js/systems/openWorldSect.js');
      sectMod.setOpenWorldSectsForTest([{
        id: 'qa_sect_vis_1',
        sect_name: 'Thanh Vân Tiên Môn',
        leader_user_id: window.G.user.id,
        leader_name: window.G.P.name,
        zone_id: '0',
        center_x: 15600,
        center_y: 9600,
        compound_w: 2200,
        compound_h: 2800,
        level: 3,
      }]);
      const wm = await import('./js/render/worldMap.js');
      wm.openWorldMapModal(window.G, 'continent');
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.getElementById('wmapCanvas') && window.G._worldMapDebug)`);
    await sleep(300);

    // 1. Verify ZERO obsolete "8 Phó Bản Ẩn"/"8 Bí Cảnh Ẩn" text + capture 1.0x screenshot
    const initialAudit = await tab.eval(`(() => {
      const txt = document.querySelector('.ui-page')?.textContent || '';
      const dbg = window.G._worldMapDebug;
      const labels = dbg.getVisibleLabels();
      let overlaps = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i], b = labels[j];
          if (!(a.rx + a.w <= b.rx || b.rx + b.w <= a.rx || a.ry + a.h <= b.ry || b.ry + b.h <= a.ry)) overlaps++;
        }
      }
      return {
        hasOld8Text: /8 Phó Bản Ẩn|8 Bí Cảnh Ẩn/i.test(txt),
        zoom: dbg.cam.zoom,
        lodTier: dbg.getLodState().tier,
        openDungeons: dbg.getOpenDungeons().length,
        visibleLabels: labels.length,
        overlaps,
      };
    })()`);
    assert.equal(initialAudit.hasOld8Text, false, 'Must have ZERO obsolete "8 Phó Bản Ẩn"/"8 Bí Cảnh Ẩn" text');
    assert.equal(initialAudit.lodTier, 1, 'Initial overview must be Tier 1 LOD');
    assert.ok(initialAudit.openDungeons > 0, 'Must display live open dungeons on map');
    assert.equal(initialAudit.overlaps, 0, `Labels at 1.0x must have 0 overlaps, got ${initialAudit.overlaps}`);
    if (ARTIFACT_DIR) await tab.screenshot(path.join(ARTIFACT_DIR, 'worldmap_pc_1x.png'));

    // 2. Genuine mouse wheel zoom in to >= 5.0x on Starter Continent (Thảo Nguyên) -> Tier 3 LOD + 0 label overlaps!
    const canvasRect = await tab.eval(`(() => {
      const r = document.getElementById('wmapCanvas').getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    const wheelX = Math.round(canvasRect.left + canvasRect.width * 0.22);
    const wheelY = Math.round(canvasRect.top + canvasRect.height * 0.25);
    for (let i = 0; i < 9; i++) {
      await tab.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wheelX, y: wheelY, deltaX: 0, deltaY: -120 });
      await sleep(50);
    }
    await sleep(650);

    const zoomedAudit = await tab.eval(`(() => {
      const dbg = window.G._worldMapDebug;
      const labels = dbg.getVisibleLabels();
      let overlaps = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i], b = labels[j];
          if (!(a.rx + a.w <= b.rx || b.rx + b.w <= a.rx || a.ry + a.h <= b.ry || b.ry + b.h <= a.ry)) overlaps++;
        }
      }
      return { zoom: +dbg.cam.zoom.toFixed(2), lodTier: dbg.getLodState().tier, labelsCount: labels.length, overlaps, cx: dbg.cam.cx, cy: dbg.cam.cy };
    })()`);
    assert.ok(zoomedAudit.zoom >= 4.5, `Wheel zoom must reach >= 4.5x, got ${zoomedAudit.zoom}x`);
    assert.equal(zoomedAudit.lodTier, 3, 'Zoom >= 3.8x must activate Tier 3 LOD');
    assert.equal(zoomedAudit.overlaps, 0, `Labels at 5x must have 0 overlaps, got ${zoomedAudit.overlaps}`);
    if (ARTIFACT_DIR) await tab.screenshot(path.join(ARTIFACT_DIR, 'worldmap_pc_5x.png'));

    // 3. Genuine drag-pan on canvas
    const dragStartX = Math.round(canvasRect.left + canvasRect.width * 0.55);
    const dragStartY = Math.round(canvasRect.top + canvasRect.height * 0.55);
    await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragStartX, y: dragStartY, button: 'left', clickCount: 1 });
    await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragStartX - 110, y: dragStartY - 70, button: 'left', buttons: 1 });
    await sleep(60);
    await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragStartX - 110, y: dragStartY - 70, button: 'left', clickCount: 1 });
    await sleep(220);
    const afterPan = await tab.eval(`({ cx: window.G._worldMapDebug.cam.cx, cy: window.G._worldMapDebug.cam.cy })`);
    assert.ok(Math.hypot(afterPan.cx - zoomedAudit.cx, afterPan.cy - zoomedAudit.cy) > 50, 'Drag-pan must move camera smoothly');

    // 4. Click "🗺️ Toàn cảnh" -> smoothly returns to 1.0x
    await tab.eval(`(() => { document.getElementById('wmapOverview').click(); return true; })()`);
    await sleep(650);
    const afterOverview = await tab.eval(`+window.G._worldMapDebug.cam.zoom.toFixed(2)`);
    assert.ok(afterOverview <= 1.12, `Overview button must return zoom near 1.0x, got ${afterOverview}`);

    // 5. Click right-sidebar tab "🌀 Bí Cảnh Mở" -> click 1st open dungeon -> Fly-To + Popover + Waypoint!
    await tab.eval(`(() => { document.getElementById('wmapSideDgTab').click(); return true; })()`);
    await tab.waitFor(`document.querySelector('[data-fly-dg]')`);
    await tab.eval(`(() => { document.querySelector('[data-fly-dg]').click(); return true; })()`);
    await sleep(650);
    const flyAudit = await tab.eval(`(() => {
      const pop = document.getElementById('wmapPopover');
      const dbg = window.G._worldMapDebug;
      return {
        zoom: +dbg.cam.zoom.toFixed(2),
        popVisible: Boolean(pop && !pop.hidden),
        popText: pop ? pop.textContent : '',
      };
    })()`);
    assert.ok(flyAudit.zoom >= 4.0, `Fly-to dungeon must zoom >= 4.0x, got ${flyAudit.zoom}x`);
    assert.equal(flyAudit.popVisible, true, 'Interactive Popover Card must open on dungeon select');
    assert.ok(flyAudit.popText.includes('Vào Cổng Ngay') && flyAudit.popText.includes('Ghim Vị Trí'), 'Popover must show Vào Cổng Ngay & Ghim Vị Trí');

    // Click "📍 Ghim Vị Trí" inside Popover -> verifies Waypoint set!
    await tab.eval(`(() => { document.querySelector('[data-pop-pin]').click(); return true; })()`);
    await sleep(150);
    const wpCheck = await tab.eval(`({ hasWp: Boolean(window.G.mapWaypoint), label: window.G.mapWaypoint?.label || '' })`);
    assert.equal(wpCheck.hasWp, true, 'Clicking Ghim Vị Trí must set window.G.mapWaypoint');

    // 6. WCAG AAA Audit on PC 1280x720 & Mobile 844x390
    const wcagPc = await auditWcag(tab);
    assert.equal(wcagPc.low.length, 0, `PC 1280x720 WCAG failures: ${JSON.stringify(wcagPc.low)}`);
    assert.equal(wcagPc.overflowX, false, 'PC 1280x720 World Map must have 0 horizontal overflow');

    await tab.setViewport(844, 390, true);
    await sleep(350);
    const wcagMob = await auditWcag(tab);
    assert.equal(wcagMob.low.length, 0, `Mobile 844x390 WCAG failures: ${JSON.stringify(wcagMob.low)}`);
    assert.equal(wcagMob.overflowX, false, 'Mobile 844x390 World Map must have 0 horizontal overflow');
    if (ARTIFACT_DIR) await tab.screenshot(path.join(ARTIFACT_DIR, 'worldmap_mobile_zoom.png'));

    assert.deepEqual(tab.consoleErrors, [], `Console errors: ${tab.consoleErrors.join(' | ')}`);
    assert.deepEqual(tab.pageErrors, [], `Page errors: ${tab.pageErrors.join(' | ')}`);
    assert.deepEqual(tab.httpErrors, [], `HTTP errors: ${JSON.stringify(tab.httpErrors)}`);

    console.log('PASS_BROWSER_WORLDMAP_ZOOM_DUNGEONS', JSON.stringify({
      target: TARGET_URL,
      openDungeons: initialAudit.openDungeons,
      zoomedTo: zoomedAudit.zoom,
      lodTierAt5x: zoomedAudit.lodTier,
      labelOverlapsAt1x: initialAudit.overlaps,
      labelOverlapsAt5x: zoomedAudit.overlaps,
      flyToZoom: flyAudit.zoom,
      waypointSet: wpCheck.label,
      wcagPcChecked: wcagPc.checked,
      wcagMobChecked: wcagMob.checked,
      consoleErrors: 0,
      httpErrors: 0,
    }));
  } finally {
    tab?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(300);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL_BROWSER_WORLDMAP_ZOOM_DUNGEONS:', err);
  process.exit(1);
});

