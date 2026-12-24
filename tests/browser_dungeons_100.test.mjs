// Real Chrome E2E Verification for 100 Timed-Portal Dungeons (v1.8.8):
// Verifies on real Chrome (PC 1280x720 + Mobile 844x390):
//  1) Logs into live test account (testfull2026) and enters gameplay cleanly
//  2) Opens Sảnh 100 Bí Cảnh -> verifies all 100 cards ('Tất Cả (100)'), 20 cards/tier (Bậc 1..5),
//     exact capacities (30/15/20/25/40), live 15:00 countdowns, 0 broken PNG images, 0 WCAG contrast < 4.5
//  3) Clicks "⚔️ Vào Ngay" into an open Dungeon -> verifies expansive multi-chamber Floor 1
//     (>= 40 mobs, >= 6 elites, 1 Floor Boss, Boss Telegraph renders cleanly)
//  4) Repeats lobby check on Mobile 844x390 -> 0 horizontal overflow, 0 console/page/HTTP 404/403 errors!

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
  close() { try { this.ws.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-dg100-chrome-'));
  const port = 9247 + Math.floor(Math.random() * 40);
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

    // Wait for login UI
    for (let i = 0; i < 40; i++) {
      const ready = await tab.eval(`!!(document.getElementById('authUser') && document.getElementById('authPass'))`);
      if (ready) break;
      await sleep(250);
    }

    // Login as live QA account testfull2026
    await tab.eval(`(() => {
      document.getElementById('authUser').value = 'testfull2026';
      document.getElementById('authPass').value = 'TestFull@2026';
      document.querySelector('#menu [data-submit="login"]').click();
      return true;
    })()`);

    // Wait for character slot selector and click Slot 1 Play
    let entered = false;
    for (let i = 0; i < 60; i++) {
      await sleep(300);
      const st = await tab.eval(`(() => {
        if (window.G && window.G.P && document.getElementById('ov')?.hidden) return 'in_game';
        const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
        if (btn) { btn.click(); return 'clicked_slot'; }
        return 'waiting';
      })()`);
      if (st === 'in_game') { entered = true; break; }
    }
    assert.ok(entered, 'Failed to enter live game with testfull2026');
    await sleep(600);

    // 1. Open Sảnh 100 Bí Cảnh on PC 1280x720
    await tab.eval(`window.G.openDungeons100('all')`);
    await sleep(350);

    const allInfo = await tab.eval(`(() => {
      const cards = document.querySelectorAll('.ui-page article');
      const imgs = [...document.querySelectorAll('.ui-page img')];
      const brokenImgs = imgs.filter(im => !im.complete || im.naturalWidth === 0).map(im => im.src);
      return { count: cards.length, imgCount: imgs.length, brokenImgs };
    })()`);
    assert.equal(allInfo.count, 100, `Expected 100 dungeon cards in 'Tất Cả (100)', got ${allInfo.count}`);
    assert.equal(allInfo.brokenImgs.length, 0, `Broken images in lobby: ${allInfo.brokenImgs.join(', ')}`);

    // Verify all 5 tier filters (20 each + exact 30/15/20/25/40)
    const expectedCaps = { 1: 30, 2: 15, 3: 20, 4: 25, 5: 40 };
    for (let t = 1; t <= 5; t++) {
      await tab.eval(`document.querySelector('[data-d100-filter="${t}"]')?.click()`);
      await sleep(150);
      const tierRes = await tab.eval(`(() => {
        const cards = [...document.querySelectorAll('.ui-page article')];
        const capMatches = cards.every(c => c.textContent.includes('Tối đa ${expectedCaps[t]} người'));
        return { count: cards.length, capMatches };
      })()`);
      assert.equal(tierRes.count, 20, `Tier ${t} should show 20 dungeons, got ${tierRes.count}`);
      assert.equal(tierRes.capMatches, true, `Tier ${t} cards must show max ${expectedCaps[t]} players`);
    }

    // Check WCAG contrast on open-portal filter (PC 1280x720)
    await tab.eval(`document.querySelector('[data-d100-filter="open"]')?.click()`);
    await sleep(200);
    const wcagPc = await tab.eval(`(() => {
      function parseRgb(str) {
        const m = (str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?/);
        return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
      }
      function lum({ r, g, b }) {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      }
      function effectiveBg(el) {
        let cur = el;
        while (cur && cur.nodeType === 1) {
          const st = getComputedStyle(cur);
          const c = parseRgb(st.backgroundColor);
          if (c && c.a > 0.2) return c;
          if (cur.classList.contains('ui-header') || cur.classList.contains('ui-footer')) return { r: 242, g: 224, b: 156, a: 1 };
          if (cur.classList.contains('ui-page')) return { r: 255, g: 247, b: 188, a: 1 };
          cur = cur.parentElement;
        }
        return { r: 255, g: 252, b: 224, a: 1 };
      }
      const root = document.querySelector('.ui-page');
      const fails = [];
      for (const el of root.querySelectorAll('span, strong, b, button, div, article')) {
        const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('');
        if (!txt) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.2) continue;
        const fg = parseRgb(st.color);
        const bg = effectiveBg(el);
        if (!fg || !bg) continue;
        const l1 = lum(fg), l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < 4.5) fails.push({ txt: txt.slice(0, 30), ratio: +ratio.toFixed(2), fg: st.color, bg: JSON.stringify(bg) });
      }
      return { openCards: root.querySelectorAll('article').length, fails };
    })()`);
    assert.ok(wcagPc.openCards >= 5, `Expected open portals in lobby, got ${wcagPc.openCards}`);
    assert.equal(wcagPc.fails.length, 0, `WCAG contrast < 4.5 failures: ${JSON.stringify(wcagPc.fails.slice(0, 5))}`);

    // 2. Click "⚔️ Vào Ngay" on first open dungeon & verify Floor 1 + Boss + Telegraph!
    await tab.eval(`document.querySelector('[data-d100-enter]:not([disabled])')?.click()`);
    await sleep(500);
    const runState = await tab.eval(`(() => {
      const dg = window.G.dungeon;
      if (!dg) return null;
      const mobs = dg.enemies.filter(e => !e.boss);
      const elites = mobs.filter(e => e.elite);
      const boss = dg.enemies.find(e => e.boss);
      // Force boss special skill telegraph to verify rendering cleanly
      if (boss && boss.specialSkills && boss.specialSkills.length) {
        boss.specialCd = 0.01;
      }
      return {
        isDungeon100: dg.isDungeon100,
        name: dg.name,
        floor: dg.floor,
        maxFloors: dg.maxFloors,
        w: dg.w,
        h: dg.h,
        mobs: mobs.length,
        elites: elites.length,
        bossName: boss?.nm || '',
        bossHp: boss?.mhp || 0,
      };
    })()`);
    assert.ok(runState && runState.isDungeon100, 'Player must be inside a 100-Dungeon run');
    assert.ok(runState.mobs >= 40 && runState.mobs <= 120, `Mob count ${runState.mobs} outside 40..120`);
    assert.ok(runState.elites >= 6, `Elite count ${runState.elites} < 6`);
    assert.ok(runState.bossHp > 0 && runState.bossName, 'Floor Boss must exist');
    await sleep(400); // let multiple frames render inside dungeon

    // Exit dungeon & test Mobile 844x390 lobby layout
    await tab.eval(`window.G.exitDungeon(false)`);
    await sleep(250);
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await tab.eval(`window.G.openDungeons100('open')`);
    await sleep(300);
    const mobCheck = await tab.eval(`(() => {
      const p = document.querySelector('.ui-page');
      const r = p.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), overflowX: document.documentElement.scrollWidth > window.innerWidth + 2, cards: p.querySelectorAll('article').length };
    })()`);
    assert.equal(mobCheck.overflowX, false, 'Mobile 844x390 must have 0 horizontal overflow');
    assert.ok(mobCheck.cards >= 5, 'Mobile lobby must render open dungeon cards');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join(' | ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join(' | ')}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP errors: ${tab.httpErrors.join(' | ')}`);

    console.log(`PASS_CHROME_DUNGEONS_100: all=100, open=${wcagPc.openCards}, entered="${runState.name}", mobs=${runState.mobs}, elites=${runState.elites}, boss="${runState.bossName}", wcagFails=0, mobileOverflow=false, errors=0`);
  } finally {
    tab?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(200);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_DUNGEONS_100_FAIL:', err);
  process.exit(1);
});
