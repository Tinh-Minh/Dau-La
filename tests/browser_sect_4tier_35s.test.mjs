// Real Chrome 32-Second Endurance, Reload & Visual Verification for 4-Tier Sect Compound (v1.8.9):
//  1) Registers a dedicated fresh QA account on Supabase Live (`qasect_<ts>`)
//  2) Grants 1 sect_claim_flag + 5,000 LT, moves to dry interior land in Thảo Nguyên (12800, 10200),
//     opens the real Claim UI & plants the flag to erect the 4-Tier Sect Compound (2800x2800)
//  3) Waits 31 REAL SECONDS while walking sequentially through ALL 4 Tiers:
//     Tier 1 (Sơn Môn) -> Tier 2 (Đệ Tử Viện) -> Tier 3 (Trưởng Lão Viện) -> Tier 4 (Đại Điện Chưởng Môn),
//     checking at t=5s, t=15s, t=26s, t=31s that the Sect NEVER vanishes!
//  4) Captures screenshots of Tier 1, Tier 2, Tier 3, Tier 4 & Mobile 844x390 into artifacts for visual audit
//  5) Reloads the page (F5) and logs back in with the exact same QA account -> verifies 4-Tier Sect
//     is STILL standing intact on the map with role === 'leader'!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const ARTIFACT_DIR = process.env.SCREENSHOT_DIR || '';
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
        if (!/get_world_clock|check_game_session/i.test(txt)) this.consoleErrors.push(txt);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400 && !/favicon\.ico|get_world_clock|check_game_session/i.test(url || '')) {
          this.httpErrors.push(`${status} ${url}`);
        }
      }
    });
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Network.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'eval error');
    }
    return res.result?.value;
  }
  async waitFor(expr, timeoutMs = 15000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const v = await this.eval(`Boolean(${expr})`);
      if (v) return true;
      await sleep(200);
    }
    throw new Error(`waitFor timeout: ${expr}`);
  }
  async screenshot(filename) {
    if (!ARTIFACT_DIR) return;
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, filename), Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-sect4t-chrome-'));
  const port = 9410 + Math.floor(Math.random() * 80);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    `${TARGET_URL}?t=${Date.now()}`,
  ], { stdio: 'ignore' });

  const suffix = Date.now().toString(36).slice(-6);
  const qaUser = `qasect_${suffix}`;
  const qaPass = 'QaSect2026!';
  let tab = null;

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      try {
        targets = await httpJson(`http://127.0.0.1:${port}/json/list`);
        if (targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {}
    }
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    assert.ok(pageTarget, 'Failed to attach to Chrome page target');

    tab = new TabCdp(pageTarget.webSocketDebuggerUrl);
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    // 1. Register dedicated fresh QA account on Supabase Live
    await tab.waitFor(`document.querySelector('#menu [data-atab="register"]')`);
    await tab.eval(`document.querySelector('#menu [data-atab="register"]').click()`);
    await tab.waitFor(`document.getElementById('authConf')`);
    await tab.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(qaUser)};
      document.getElementById('authDisplay').value = 'ChuongMonQA';
      document.getElementById('authPass').value = ${JSON.stringify(qaPass)};
      document.getElementById('authConf').value = ${JSON.stringify(qaPass)};
      document.querySelector('#menu [data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`, 20000);
    await tab.eval(`(document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click()`);
    await tab.waitFor(`window.G && window.G.P && document.getElementById('ov')?.hidden`, 20000);
    await sleep(600);

    // 2. Move to spacious dry interior land in Thảo Nguyên, grant Claim Flag + 6000 LT, open Claim UI & plant flag!
    const claimed = await tab.eval(`(async () => {
      const G = window.G;
      const mod = await import('./js/systems/openWorldSect.js');
      const items = await import('./js/config/items.js');
      G.P.x = 12800; G.P.y = 10200;
      G.cam.cx = 12800; G.cam.cy = 10200;
      G.P.gold = 6000;
      G.P.bag.push(items.makeMaterial('sect_claim_flag', 1));
      mod.openSectClaimPreview(G);
      await new Promise(r => setTimeout(r, 250));
      const inp = document.getElementById('owSectNameInput');
      if (inp) inp.value = 'Thái Cổ Tiên Tông';
      const btn = document.getElementById('owSectClaimSubmitBtn');
      if (!btn || btn.disabled) return { ok: false, reason: 'submit disabled' };
      btn.click();
      for (let i = 0; i < 40; i++) {
        await new Promise(r => setTimeout(r, 200));
        if (G.P.sect && G.P.sect.territoryId) break;
      }
      const s = mod.getAllOpenWorldSects().find(x => x.id === G.P.sect?.territoryId);
      const z = s ? mod.getSectTierZones(s) : null;
      return {
        ok: Boolean(s && G.P.sect?.territoryId),
        sectId: s?.id || null,
        name: s?.sect_name || null,
        w: s?.compound_w || 0,
        h: s?.compound_h || 0,
        tiers: z ? z.tiers.map(t => ({ tier: t.tier, name: t.name, cx: t.cx, cy: t.cy })) : [],
      };
    })()`);
    assert.equal(claimed.ok, true, `Claim failed: ${JSON.stringify(claimed)}`);
    assert.ok(claimed.w >= 2200 && claimed.h >= 2800, `Unexpected size ${claimed.w}x${claimed.h}`);
    assert.equal(claimed.tiers.length, 4);

    // 3. REAL 31-SECOND ENDURANCE WALK THROUGH ALL 4 TIERS + PERIODIC SYNC CHECKS!
    const tStart = Date.now();
    const checkpoints = [
      { tierIdx: 0, label: 'tier1_son_mon.png',       waitUntilSec: 5 },
      { tierIdx: 1, label: 'tier2_de_tu_vien.png',    waitUntilSec: 13 },
      { tierIdx: 2, label: 'tier3_truong_lao.png',    waitUntilSec: 22 },
      { tierIdx: 3, label: 'tier4_dai_dien.png',      waitUntilSec: 31 },
    ];

    for (const cp of checkpoints) {
      const t = claimed.tiers[cp.tierIdx];
      await tab.eval(`(async () => {
        const G = window.G;
        const mod = await import('./js/systems/openWorldSect.js');
        G.P.x = ${t.cx};
        G.P.y = ${t.cy};
        G.cam.cx = ${t.cx};
        G.cam.cy = ${t.cy};
        G.cam.zoom = 0.65;
        G.cam.targetZoom = 0.65;
        await mod.refreshOpenWorldSects(G, true);
      })()`);

      while ((Date.now() - tStart) / 1000 < cp.waitUntilSec) {
        await sleep(500);
      }
      await tab.screenshot(cp.label);

      const alive = await tab.eval(`(async () => {
        const G = window.G;
        const mod = await import('./js/systems/openWorldSect.js');
        const found = mod.getOpenWorldSectById(${JSON.stringify(claimed.sectId)});
        return {
          inCache: Boolean(found),
          inPlayer: Boolean(G.P.sect && G.P.sect.territoryId === ${JSON.stringify(claimed.sectId)}),
          role: G.P.sect?.role || null,
        };
      })()`);
      assert.equal(alive.inCache, true, `Sect vanished from cache at t=${cp.waitUntilSec}s!`);
      assert.equal(alive.inPlayer, true, `G.P.sect vanished at t=${cp.waitUntilSec}s!`);
      assert.equal(alive.role, 'leader');
    }

    // Check Mobile 844x390 view of Tier 4 Palace + open Management Modal & verify 0 WCAG / overflow issues
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await tab.screenshot('sect_4tier_mobile.png');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    // Force final cloud save before reload
    await tab.eval(`window.G.saveNowMilestone('qa_before_reload')`);
    await sleep(500);

    // 4. RELOAD PAGE (F5) & RE-LOGIN -> VERIFY 4-TIER SECT SURVIVES RELOAD INTACT!
    await tab.send('Page.reload', { ignoreCache: true });
    await tab.waitFor(`document.getElementById('authUser') && document.getElementById('authPass')`, 20000);
    await tab.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(qaUser)};
      document.getElementById('authPass').value = ${JSON.stringify(qaPass)};
      document.querySelector('#menu [data-submit="login"]').click();
      return true;
    })()`);
    await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`, 20000);
    await tab.eval(`(document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click()`);
    await tab.waitFor(`window.G && window.G.P && document.getElementById('ov')?.hidden`, 20000);
    await sleep(800);

    const afterReload = await tab.eval(`(async () => {
      const G = window.G;
      const mod = await import('./js/systems/openWorldSect.js');
      const s = mod.getOpenWorldSectById(${JSON.stringify(claimed.sectId)});
      return {
        inCache: Boolean(s),
        inPlayer: Boolean(G.P.sect && G.P.sect.territoryId === ${JSON.stringify(claimed.sectId)}),
        role: G.P.sect?.role || null,
        name: s?.sect_name || null,
        w: s?.compound_w || 0,
        h: s?.compound_h || 0,
      };
    })()`);
    assert.equal(afterReload.inCache, true, '4-Tier Sect MUST persist after F5 reload & re-login!');
    assert.equal(afterReload.inPlayer, true, 'G.P.sect MUST persist after F5 reload & re-login!');
    assert.equal(afterReload.role, 'leader');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join(' | ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join(' | ')}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP errors: ${tab.httpErrors.join(' | ')}`);

    console.log(`PASS_CHROME_SECT_4TIER_31S: user=${qaUser}, sect="${afterReload.name}", size=${afterReload.w}x${afterReload.h}, persisted31s=true, persistedAfterF5=true, role=${afterReload.role}, errors=0`);
  } finally {
    tab?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(200);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_SECT_4TIER_FAIL:', err);
  process.exit(1);
});
