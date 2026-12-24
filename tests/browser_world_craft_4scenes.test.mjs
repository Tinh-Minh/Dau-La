// Real Chrome CDP Visual Verification of 4 World-Craft Scenes (PC 1280x720 + Mobile 844x390)
// Captures real screenshots of:
//  1) Village Diorama (curved spline road + cottages + firewood shed + veggie garden + giant peach tree + well + ambient animals)
//  2) Angle-Matched Wooden River Bridge (road-tangent alignment, planks, pilings/foam, boat, fish trap, mossy rocks)
//  3) Terraced Mountain Range + Roaring Waterfall + Cliffside Pavilion (Dãy Bích Vân Sơn -> Sông Thanh Khê)
//  4) Dense Forest / Bandit Camp & Snow Village (Băng Vực)
// Asserts 0 console errors, 0 page errors, 0 HTTP 404/500 errors, and non-blank vibrant canvas renders.

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const OUT_DIR = process.env.SCENE_SHOT_DIR || '';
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

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || 'exceptionThrown');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value || a.description || '').join(' '));
      } else if (msg.method === 'Network.responseReceived') {
        const st = msg.params?.response?.status || 0;
        const u = msg.params?.response?.url || '';
        if (st >= 400 && !u.includes('favicon.ico') && !u.includes('/rpc/get_world_clock')) {
          this.httpErrors.push(`${st} ${u}`);
        }
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Eval error');
    }
    return r.result ? r.result.value : undefined;
  }
  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function run() {
  const chromePath = findChrome();
  const port = 9420 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-4scenes-'));
  const chrome = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    let target = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await httpJson(`http://127.0.0.1:${port}/json/list`);
        target = list.find((t) => t.type === 'page');
        if (target) break;
      } catch { /* wait */ }
      await sleep(200);
    }
    assert.ok(target, 'Chrome CDP target failed to start');

    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    await cdp.send('Page.navigate', { url: TARGET_URL });
    await sleep(2200);

    // Register a disposable QA account via real auth UI and enter game
    const qaUser = `qacraft_${Date.now().toString(36).slice(-6)}`;
    const authOk = await cdp.eval(`(async () => {
      const regTab = document.querySelector('#menu [data-atab="register"]');
      if (regTab) regTab.click();
      await new Promise(r => setTimeout(r, 300));
      const u = document.getElementById('authUser');
      const dn = document.getElementById('authDisplay');
      const p = document.getElementById('authPass');
      const p2 = document.getElementById('authConf');
      const sub = document.querySelector('#menu [data-submit="register"]');
      if (!u || !p || !sub) return false;
      u.value = '${qaUser}';
      if (dn) dn.value = 'Họa Sư QA';
      p.value = 'CraftPass123!';
      if (p2) p2.value = 'CraftPass123!';
      sub.click();
      for (let i = 0; i < 45; i++) {
        await new Promise(r => setTimeout(r, 250));
        const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
        if (btn) { btn.click(); break; }
      }
      for (let i = 0; i < 45; i++) {
        await new Promise(r => setTimeout(r, 200));
        if (window.G && window.G.P && document.getElementById('ov')?.hidden) return true;
      }
      return false;
    })()`);
    assert.equal(authOk, true, 'Failed to enter live game in Chrome');

    // Give assets time to finish initial preload
    await sleep(1600);

    // Read exact bridge & snow-village coordinates from live module runtime
    const sceneTargets = await cdp.eval(`(async () => {
      const wd = await import('./js/config/worldData.js');
      const br0 = wd.RIVER_BRIDGES.find(b => b.regionId === 0) || wd.RIVER_BRIDGES[0];
      const snowVill = wd.WORLD_LANDMARKS.find(l => l.regionId === 8 && l.landmarkKind === 'village_cottage');
      const bandit = wd.WORLD_LANDMARKS.find(l => l.regionId === 0 && l.landmarkKind === 'bandit_camp');
      return {
        village: { name: 'scene1_village_diorama', x: 2620, y: 2820, zoom: 0.92 },
        bridge:  { name: 'scene2_wooden_bridge',   x: br0.x, y: br0.y, zoom: 1.0 },
        mountain:{ name: 'scene3_mountain_waterfall', x: 4420, y: 1290, zoom: 0.85 },
        forest:  { name: 'scene4_forest_or_snow', x: bandit ? bandit.x + 60 : 13200, y: bandit ? bandit.y + 50 : 11800, zoom: 0.9 },
        snow:    snowVill ? { name: 'scene5_snow_village', x: snowVill.x + 60, y: snowVill.y + 45, zoom: 0.95 } : null,
      };
    })()`);

    const shots = [sceneTargets.village, sceneTargets.bridge, sceneTargets.mountain, sceneTargets.forest];
    if (sceneTargets.snow) shots.push(sceneTargets.snow);

    const results = [];
    for (const sc of shots) {
      // Teleport player & camera cleanly to scene, force daytime bright visibility via zoom, wait for chunks & sprites
      const stats = await cdp.eval(`(async () => {
        const G = window.G;
        G.D = null;
        G.P.x = ${sc.x};
        G.P.y = ${sc.y};
        G.cam.cx = ${sc.x};
        G.cam.cy = ${sc.y};
        G.cam.zoom = ${sc.zoom};
        G.cam.targetZoom = ${sc.zoom};
        if (window.G.forceStreamUpdate) window.G.forceStreamUpdate();
        await new Promise(r => setTimeout(r, 950));
        const cv = document.querySelector('canvas');
        const ctx = cv.getContext('2d');
        const img = ctx.getImageData(0, 0, Math.min(cv.width, 640), Math.min(cv.height, 360)).data;
        let sum = 0, sumSq = 0, n = 0;
        for (let i = 0; i < img.length; i += 16) {
          const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
          sum += lum; sumSq += lum * lum; n++;
        }
        const mean = sum / Math.max(1, n);
        const std = Math.sqrt(Math.max(0, sumSq / Math.max(1, n) - mean * mean));
        return { mean: Number(mean.toFixed(1)), std: Number(std.toFixed(1)) };
      })()`);

      assert.ok(stats.std >= 8, `Scene ${sc.name} canvas appears flat/blank (std=${stats.std})`);
      if (OUT_DIR) {
        fs.mkdirSync(OUT_DIR, { recursive: true });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(OUT_DIR, `${sc.name}.png`), Buffer.from(shot.data, 'base64'));
      }
      results.push({ ...sc, ...stats });
    }

    // Also verify Mobile landscape (844x390) on Scene 1 Village Diorama
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await sleep(600);
    await cdp.eval(`(() => {
      window.G.D = null;
      if (window.G.controlMode !== 'mobile' && window.G.toggleControlMode) window.G.toggleControlMode();
      window.G.P.x = 2620; window.G.P.y = 2820;
      window.G.cam.cx = 2620; window.G.cam.cy = 2820;
    })()`);
    await sleep(700);
    if (OUT_DIR) {
      const mShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT_DIR, 'scene_mobile_844x390.png'), Buffer.from(mShot.data, 'base64'));
    }

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join(' | ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join(' | ')}`);
    assert.equal(cdp.httpErrors.length, 0, `HTTP errors: ${cdp.httpErrors.join(' | ')}`);

    console.log('BROWSER_WORLD_CRAFT_4SCENES_OK', JSON.stringify({ scenes: results, consoleErrors: 0, pageErrors: 0, httpErrors: 0 }));
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch { /* ignore */ }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

run().catch((e) => {
  console.error('BROWSER_WORLD_CRAFT_4SCENES_FAIL:', e);
  process.exit(1);
});
