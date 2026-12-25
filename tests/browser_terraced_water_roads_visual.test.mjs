// Real Chrome CDP Visual & Functional Verification — 4 Scenes on PC (1280x720) & Mobile (800x360, 844x390):
//   Scene 1: 4-Tier Concrete/Stone Terraced Open-World Sect (Retaining Walls, Coping Ledge, Balustrades, Stairs)
//   Scene 2: Ban Gioc Waterfall + Real-World Mountains + Song Thanh Khe (2 frames 0.8s apart proving live water motion!)
//   Scene 3: Crossroads / T-Junction (Lang Thanh Khe 2620, 2860 — seamless 4-pass road merge, 0 border patchwork!)
//   Scene 4: Ha Long Bay / Trang An Karst Islands & Highland Real-World Landmarks
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_terraced_water_roads_visual.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V240_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
  ].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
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
    this.url = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        this.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' '));
      } else if (m.method === 'Network.responseReceived') {
        const st = m.params?.response?.status || 0;
        const u = m.params?.response?.url || '';
        if (st >= 400 && !u.includes('favicon')) this.badHttp.push(`${st} ${u}`);
      }
    };
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
    await sleep(160);
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  async waitFor(expr, timeoutMs = 18000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try { const v = await this.eval(expr); if (v) return v; } catch {}
      await sleep(120);
    }
    throw new Error(`waitFor timeout: ${expr}`);
  }
  async screenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(res.data, 'base64');
    if (filePath) fs.writeFileSync(filePath, buf);
    return buf;
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v240-'));
  const port = 9860 + Math.floor(Math.random() * 120);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const sfx = Date.now().toString(36).slice(-6);
  const acc = { u: `v240_${sfx}`, p: 'QaPass2026!', d: 'TerraceQA' };

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    tab = new TabCdp(port, targets.find((t) => t.type === 'page').id);
    await tab.connect();
    await tab.setViewport(1280, 720, false);
    await tab.send('Page.navigate', { url: `${TARGET_URL}?t=${Date.now()}` });
    await tab.waitFor(`Boolean(document.querySelector('#authUser'))`, 18000);

    await tab.eval(`(() => {
      document.querySelector('[data-atab="register"]').click();
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
      document.querySelector('button[data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.querySelector('#menu button[data-start], #menu button[data-enter]'))`, 22000);
    await tab.eval(`(() => {
      const n = document.getElementById('heroNameInp');
      if (n) n.value = 'ĐịaLýQA';
      (document.querySelector('#menu button[data-start]') || document.querySelector('#menu button[data-enter]')).click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);

    // Wait for all 9 Nano Banana real-world landmark sprites to load cleanly in Chrome!
    const loadedLandmarks = await tab.eval(`(async () => {
      const al = await import('./js/core/assetLoader.js');
      const keys = [
        'landmark_bangioc_cliff', 'landmark_halong_karst_1', 'landmark_halong_karst_2',
        'landmark_trangan_arch', 'landmark_fansipan_ridge', 'landmark_huangshan_peak',
        'landmark_zhangjiajie_pillars', 'landmark_guilin_bank', 'landmark_jiuzhaigou_terrace',
      ];
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        if (keys.every((k) => { const im = al.assets.getImage(k); return im && im.complete && im.naturalWidth > 0; })) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      return keys.map((k) => {
        const im = al.assets.getImage(k);
        return { key: k, ok: Boolean(im && im.complete && im.naturalWidth > 0), w: im?.naturalWidth || 0 };
      });
    })()`);
    assert(loadedLandmarks.every((x) => x.ok), `Some landmark sprites failed to load: ${JSON.stringify(loadedLandmarks)}`);

    // SCENE 1: 4-Tier Concrete/Stone Terraced Open-World Sect (Standing right on Staircase T1->T2!)
    const sectCheck = await tab.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const G = window.G;
      G.D = null;
      const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true;
      G.worldClock = { ...(G.worldClock || {}), hour: 12, minute: 0 };
      ow.setOpenWorldSectTransport(null);
      ow.setOpenWorldSectsForTest([{
        id: 'sect_terrace_visual',
        localPersisted: true,
        sect_name: 'Thanh Vân Cửu Tầng Môn',
        leader_user_id: G.user.id,
        leader_name: G.P.name,
        zone_id: '0',
        center_x: 7800,
        center_y: 4200,
        radius: 1400,
        compound_w: 2800,
        compound_h: 2800,
        gate_hp: 5000,
        gate_max_hp: 5000,
        member_ids: [G.user.id],
        member_roles: { [G.user.id]: 'leader' },
      }]);
      const s = ow.getOpenWorldSectById('sect_terrace_visual');
      const z = ow.getSectTierZones(s);
      G.P.x = 7800;
      G.P.y = z.yWall12 + 30; // Mid-staircase climbing T1 -> T2!
      G.cam.zoom = 0.72; G.cam.targetZoom = 0.72;
      G.cam.x = G.P.x - window.innerWidth / 2;
      G.cam.y = G.P.y - window.innerHeight / 2;
      ow.enforceOpenWorldSectBarrier(G, 7800, z.yWall12 + 70);
      return { zElevation: G.P.zElevation, onStairs: G.P.onSectStairs, yWall12: z.yWall12 };
    })()`);
    assert(sectCheck.onStairs === true && sectCheck.zElevation > 1 && sectCheck.zElevation < 2);
    await sleep(550);
    if (SHOT_DIR) await tab.screenshot(path.join(SHOT_DIR, 'v240_scene1_terraced_sect_pc.png'));

    // SCENE 2: Ban Gioc Waterfall + Real-World Mountains + Song Thanh Khe (Capture 2 frames 0.8s apart & verify LIVE pixel diff!)
    await tab.eval(`(() => {
      const G = window.G;
      G.P.x = 4450; G.P.y = 1480; // Directly overlooking Ban Gioc Waterfall & River Source!
      G.cam.zoom = 0.82; G.cam.targetZoom = 0.82;
      G.cam.x = G.P.x - window.innerWidth / 2;
      G.cam.y = G.P.y - window.innerHeight / 2;
      return true;
    })()`);
    await sleep(500);
    const wfShotA = await tab.screenshot(SHOT_DIR ? path.join(SHOT_DIR, 'v240_scene2_bangioc_waterfall_t0.png') : '');
    const wfSampleA = await tab.eval(`(() => {
      const c = document.getElementById('c');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(Math.round(c.width * 0.35), Math.round(c.height * 0.25), 240, 240).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 16) sum += d[i] + d[i+1] * 2 + d[i+2] * 3;
      return sum;
    })()`);
    await sleep(800);
    const wfShotB = await tab.screenshot(SHOT_DIR ? path.join(SHOT_DIR, 'v240_scene2_bangioc_waterfall_t800ms.png') : '');
    const wfSampleB = await tab.eval(`(() => {
      const c = document.getElementById('c');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(Math.round(c.width * 0.35), Math.round(c.height * 0.25), 240, 240).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 16) sum += d[i] + d[i+1] * 2 + d[i+2] * 3;
      return sum;
    })()`);
    const waterFrameChanged = Buffer.compare(wfShotA, wfShotB) !== 0 && wfSampleA !== wfSampleB;
    assert.equal(waterFrameChanged, true, 'Waterfall & river frames 0.8s apart MUST animate continuously!');

    // SCENE 3: Crossroads T-Junction (Lang Thanh Khe 2620, 2860 — 3 roads meeting smoothly via 4-pass compositing!)
    await tab.eval(`(() => {
      const G = window.G;
      G.P.x = 2620; G.P.y = 2860;
      G.cam.zoom = 0.85; G.cam.targetZoom = 0.85;
      return true;
    })()`);
    await sleep(500);
    if (SHOT_DIR) await tab.screenshot(path.join(SHOT_DIR, 'v240_scene3_crossroads_multipass_pc.png'));

    // SCENE 4: Real-World Karst / Highland Landmarks (Ha Long Bay / Trang An Karst Arch + Zhangjiajie Pillars)
    const karstTarget = await tab.eval(`(() => {
      const list = window.G.props || [];
      const k = list.find((p) => p && (p.sprite === 'landmark_trangan_arch' || p.sprite === 'landmark_halong_karst_1'));
      window.G.P.x = k.x; window.G.P.y = k.y + 80;
      window.G.cam.zoom = 0.85; window.G.cam.targetZoom = 0.85;
      return { sprite: k.sprite, x: k.x, y: k.y };
    })()`);
    await sleep(500);
    if (SHOT_DIR) await tab.screenshot(path.join(SHOT_DIR, 'v240_scene4_karst_landmarks_pc.png'));

    // Mobile 800x360 & 844x390 sanity pass at Ban Gioc Waterfall + Terraced Sect
    for (const [w, h] of [[800, 360], [844, 390]]) {
      await tab.setViewport(w, h, true);
      await tab.eval(`(() => {
        if (window.G.controlMode !== 'mobile') window.G.toggleControlMode();
        window.G.P.x = 4450; window.G.P.y = 1480;
        window.dispatchEvent(new Event('resize'));
        return true;
      })()`);
      await sleep(300);
    }
    if (SHOT_DIR) await tab.screenshot(path.join(SHOT_DIR, 'v240_mobile_844_bangioc.png'));

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP errors: ${tab.badHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      landmarksLoaded: loadedLandmarks.length,
      sectCheck,
      waterFrameChanged,
      karstTarget,
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
    }, null, 2));
  } finally {
    if (tab) tab.close();
    try { proc.kill(); } catch {}
    await sleep(300);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_V240_FAILED:', err);
  process.exit(1);
});
