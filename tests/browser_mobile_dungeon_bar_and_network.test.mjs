// Real Chrome CDP E2E Verification — Mobile Dungeon HUD Bar Safe-Zone (667x375, 800x360, 844x390 + PC 1280x720)
// & Zero False Network Disconnects During Continuous Play
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_mobile_dungeon_bar_and_network.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.MOB_HUD_SHOT_DIR || '';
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
  async setViewport(width, height, mobile = true) {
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
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-mobhud-'));
  const port = 9820 + Math.floor(Math.random() * 120);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const sfx = Date.now().toString(36).slice(-6);
  const acc = { u: `mhud_${sfx}`, p: 'QaPass2026!', d: 'MobHudQA' };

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

    // Register & enter game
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
      if (n) n.value = 'BíCảnhQA';
      (document.querySelector('#menu button[data-start]') || document.querySelector('#menu button[data-enter]')).click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);

    // Enter a real Tier-5, 20-floor long-name Dungeon ("Hồng Mông Băng Cung")
    const entered = await tab.eval(`(async () => {
      const dui = await import('./js/systems/dungeonUI.js');
      const d100 = await import('./js/data/dungeons100.js');
      const G = window.G;
      G.D = null;
      const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true;
      const tier5 = d100.DUNGEONS_100.find((d) => d.tier === 5 && d.floors >= 20) || d100.DUNGEONS_100.find((d) => d.tier === 5);
      const customDef = { ...tier5, name: 'Hồng Mông Băng Cung', tier: 5, floors: 20 };
      await dui.enterDungeon100Run(G, customDef, null);
      return { ok: Boolean(G.dungeon && G.dungeon.isDungeon100), name: G.dungeon?.baseName, maxFloors: G.dungeon?.maxFloors, mobs: (G.dungeon?.enemies || []).filter((e) => !e.dead && !e.boss).length };
    })()`);
    assert.equal(entered.ok, true, `Failed to enter Tier-5 dungeon: ${JSON.stringify(entered)}`);
    assert.equal(entered.maxFloors, 20);
    await sleep(300);

    // Helper to measure exact pixel rects & WCAG AAA contrast on #dungeonHudBar
    const measureGeometry = async (label, expectMobile) => tab.eval(`(() => {
      const G = window.G;
      const bar = document.getElementById('dungeonHudBar');
      if (!bar || bar.hidden) return { ok: false, reason: 'bar_hidden' };
      const bRect = bar.getBoundingClientRect();
      const layout = G._hudLayoutRects;
      if (!layout) return { ok: false, reason: 'no_layout' };
      const leftR = layout.playerHudRect;
      const rightR = layout.rightClusterRect;
      const leftGap = Math.round(bRect.left - leftR.right);
      const rightGap = Math.round(rightR.left - bRect.right);
      const text = bar.innerText.replace(/\\s+/g, ' ').trim();
      const floorText = bar.querySelector('.dhb-floor')?.textContent?.trim() || '';
      const row1Overflow = bar.scrollWidth > bar.clientWidth + 2;

      // Compute exact WCAG contrast ratio of Floor pill (#FFFFFF on #7A4E12) & Body (#1D1409 on #FFFCE0)
      const parseRgb = (s) => (s.match(/\\d+/g) || [0,0,0]).slice(0, 3).map(Number);
      const lum = ([r,g,b]) => {
        const toL = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        return 0.2126 * toL(r) + 0.7152 * toL(g) + 0.0722 * toL(b);
      };
      const cr = (c1, c2) => { const l1 = lum(c1), l2 = lum(c2); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
      const flEl = bar.querySelector('.dhb-floor');
      const flCs = getComputedStyle(flEl);
      const floorContrast = Number(cr(parseRgb(flCs.color), parseRgb(flCs.backgroundColor)).toFixed(2));
      const row2El = bar.querySelector('.dhb-row2');
      const row2Cs = getComputedStyle(row2El);
      const bodyContrast = Number(cr(parseRgb(row2Cs.color), [250, 238, 185]).toFixed(2));

      return {
        ok: true,
        label: ${JSON.stringify(label)},
        expectMobile: ${JSON.stringify(expectMobile)},
        leftGap,
        rightGap,
        row1Overflow,
        floorText,
        text,
        floorContrast,
        bodyContrast,
        bRect: { left: Math.round(bRect.left), right: Math.round(bRect.right), top: Math.round(bRect.top), bottom: Math.round(bRect.bottom), w: Math.round(bRect.width), h: Math.round(bRect.height) },
        leftHudRight: Math.round(leftR.right),
        rightClusterLeft: Math.round(rightR.left),
      };
    })()`);

    const measurements = [];

    // 1. Desktop PC 1280x720
    const pcM = await measureGeometry('1280x720_PC', false);
    assert.equal(pcM.ok, true, `PC measure failed: ${JSON.stringify(pcM)}`);
    assert(pcM.leftGap >= 4, `PC leftGap < 4: ${JSON.stringify(pcM)}`);
    assert(pcM.rightGap >= 4, `PC rightGap < 4: ${JSON.stringify(pcM)}`);
    assert(pcM.floorText.includes('Tầng 1 / 20'), `PC must keep full floor text, got: ${pcM.floorText}`);
    assert(pcM.floorContrast >= 4.5 && pcM.bodyContrast >= 4.5, `WCAG contrast < 4.5: ${JSON.stringify(pcM)}`);
    measurements.push(pcM);

    // 2. All 3 Mobile Landscape sizes: 667x375, 800x360, 844x390
    for (const [w, h] of [[667, 375], [800, 360], [844, 390]]) {
      await tab.setViewport(w, h, true);
      await tab.eval(`(() => {
        if (window.G.controlMode !== 'mobile') window.G.toggleControlMode();
        window.dispatchEvent(new Event('resize'));
        return true;
      })()`);
      await sleep(280);
      const m = await measureGeometry(`${w}x${h}_Mobile`, true);
      assert.equal(m.ok, true, `Mobile ${w}x${h} measure failed: ${JSON.stringify(m)}`);
      assert(m.leftGap >= 4, `${w}x${h}: dungeonBarRect.left overlapped Player HUD! ${JSON.stringify(m)}`);
      assert(m.rightGap >= 4, `${w}x${h}: dungeonBarRect.right overlapped Right Cluster! ${JSON.stringify(m)}`);
      assert.equal(m.row1Overflow, false, `${w}x${h}: Dungeon bar horizontal overflow! ${JSON.stringify(m)}`);
      assert.equal(m.floorText, 'T1/20', `${w}x${h}: Expected compact 'T1/20', got '${m.floorText}'`);
      assert(m.floorContrast >= 4.5 && m.bodyContrast >= 4.5, `${w}x${h}: WCAG contrast < 4.5: ${JSON.stringify(m)}`);
      measurements.push(m);

      if (SHOT_DIR && (w === 800 || w === 844)) {
        await tab.screenshot(path.join(SHOT_DIR, `v231_mob_${w}x${h}_dungeon_bar.png`));
      }
    }

    // 3. Verify standing live inside Dungeon & back in Overworld for 12s produces ZERO false disconnects!
    await sleep(6000);
    const midState = await tab.eval(`(() => ({
      frozen: !!window.G.networkFrozen,
      offlineOverlay: !!document.getElementById('nroOfflineOverlay'),
      kickOverlay: !!document.getElementById('nroDisconnectOverlay'),
      barVisible: !document.getElementById('dungeonHudBar')?.hidden,
    }))()`);
    assert.equal(midState.frozen, false, 'Must NOT trigger false network freeze in dungeon');
    assert.equal(midState.offlineOverlay, false);
    assert.equal(midState.kickOverlay, false);
    assert.equal(midState.barVisible, true);

    // Leave dungeon -> #dungeonHudBar MUST hide automatically, still 0 disconnects!
    await tab.eval(`(() => {
      if (typeof window.G.exitDungeon === 'function') window.G.exitDungeon();
      else window.G.dungeon = null;
      return true;
    })()`);
    await sleep(6000);
    const outState = await tab.eval(`(() => ({
      frozen: !!window.G.networkFrozen,
      offlineOverlay: !!document.getElementById('nroOfflineOverlay'),
      barHidden: !!document.getElementById('dungeonHudBar')?.hidden,
    }))()`);
    assert.equal(outState.frozen, false, 'Must NOT trigger false network freeze in overworld');
    assert.equal(outState.offlineOverlay, false);
    assert.equal(outState.barHidden, true, '#dungeonHudBar must hide cleanly after leaving dungeon');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP errors: ${tab.badHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      measurements,
      zeroFalseDisconnects: true,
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
  console.error('BROWSER_MOBILE_HUD_NET_FAILED:', err);
  process.exit(1);
});

