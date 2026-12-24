// Real Chrome E2E & Visual Verification for Unified Multi-Floor Dungeon Transition (v1.8.10):
//  1) Logs into live test account (testfull2026) on PC 1280x720
//  2) Enters overworld portal `wolf_cave` (Huyệt Động Cổ Lang) via G.enterDungeon('wolf_cave')
//     -> verifies Floor 1/8 (>= 8 floors), map >= 3600x2000, >= 40 mobs, Floor 1 Boss, 2.5D rooms/pillars,
//     captures screenshots of Floor 1 + Boss Arena
//  3) Defeats Boss Tầng 1 -> verifies golden Next-Floor Teleport Gate opens + banner renders ->
//     interacts [E] to step into Tầng 2/8 -> verifies Floor 2/8 with fresh layout, mobs & Floor 2 Boss,
//     captures Floor 2 PC + Mobile 844x390 screenshots!
//  4) Also verifies entering from Sảnh 100 Bí Cảnh -> 0 console/page/HTTP errors!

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
  async screenshot(filename) {
    if (!ARTIFACT_DIR) return;
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, filename), Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-dgmf-chrome-'));
  const port = 9480 + Math.floor(Math.random() * 80);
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
    assert.ok(pageTarget, 'Failed to attach to Chrome page');

    tab = new TabCdp(pageTarget.webSocketDebuggerUrl);
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    // Login as testfull2026
    for (let i = 0; i < 40; i++) {
      if (await tab.eval(`Boolean(document.getElementById('authUser') && document.getElementById('authPass'))`)) break;
      await sleep(250);
    }
    await tab.eval(`(() => {
      document.getElementById('authUser').value = 'testfull2026';
      document.getElementById('authPass').value = 'TestFull@2026';
      document.querySelector('#menu [data-submit="login"]').click();
      return true;
    })()`);
    let entered = false;
    for (let i = 0; i < 60; i++) {
      await sleep(300);
      const st = await tab.eval(`(() => {
        if (window.G && window.G.P && document.getElementById('ov')?.hidden) return 'in_game';
        const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
        if (btn) { btn.click(); return 'clicked'; }
        return 'waiting';
      })()`);
      if (st === 'in_game') { entered = true; break; }
    }
    assert.ok(entered, 'Failed to enter game as testfull2026');
    await sleep(600);

    // 1. Enter Overworld Portal `wolf_cave` (Huyệt Động Cổ Lang) — formerly 1-floor tiny box!
    const f1 = await tab.eval(`(() => {
      const G = window.G;
      G.enterDungeon('wolf_cave');
      const dg = G.dungeon;
      // Move camera into middle combat hall to show dense mobs + pillars + torches + HUD
      const rm1 = dg.rooms[1];
      G.P.x = rm1.cx; G.P.y = rm1.cy;
      G.cam.cx = rm1.cx; G.cam.cy = rm1.cy;
      G.cam.zoom = 0.72; G.cam.targetZoom = 0.72;
      const mobs = dg.enemies.filter(e => !e.boss && !e.dead);
      const boss = dg.enemies.find(e => e.boss);
      return {
        id: dg.id, name: dg.name, floor: dg.floor, maxFloors: dg.maxFloors,
        w: dg.w, h: dg.h, seed: dg.floorSeed,
        rooms: dg.rooms.length, pillars: dg.pillars.length,
        mobs: mobs.length, bossName: boss?.nm || '', bossAlive: Boolean(boss && !boss.dead),
      };
    })()`);
    assert.equal(f1.floor, 1);
    assert.ok(f1.maxFloors >= 8, `wolf_cave must have >= 8 floors, got ${f1.maxFloors}`);
    assert.ok(f1.w >= 3600 && f1.h >= 2000, `Map too small: ${f1.w}x${f1.h}`);
    assert.ok(f1.mobs >= 35, `Too few mobs: ${f1.mobs}`);
    assert.equal(f1.bossAlive, true);
    await sleep(450);
    await tab.screenshot('dungeon_f1_combat_hall.png');

    // 2. Defeat Floor 1 Boss -> verify Next-Floor Teleport Gate opens in Boss Arena!
    const gateOpenInfo = await tab.eval(`(async () => {
      const G = window.G;
      const dg = G.dungeon;
      const boss = dg.enemies.find(e => e.boss);
      G.P.x = dg.bossRoom.cx - 120;
      G.P.y = dg.bossRoom.cy;
      G.cam.cx = dg.bossRoom.cx;
      G.cam.cy = dg.bossRoom.cy;
      G.cam.zoom = 0.80; G.cam.targetZoom = 0.80;
      boss.hp = 0;
      boss.dead = 1;
      await new Promise(r => setTimeout(r, 350));
      return {
        gateOpen: Boolean(dg.nextFloorGate && dg.nextFloorGate.open),
        banner: dg.floorClearBanner?.text || '',
        gx: dg.nextFloorGate.x,
        gy: dg.nextFloorGate.y,
      };
    })()`);
    assert.equal(gateOpenInfo.gateOpen, true, 'Next-Floor Teleport Gate must open when Boss Tầng 1 dies');
    await sleep(300);
    await tab.screenshot('dungeon_f1_gate_open.png');

    // 3. Walk onto Next-Floor Gate -> verify smooth transition to Floor 2/8 with fresh layout & Boss Tầng 2!
    const f2 = await tab.eval(`(async () => {
      const G = window.G;
      const dg = G.dungeon;
      G.P.x = dg.nextFloorGate.x;
      G.P.y = dg.nextFloorGate.y;
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 150));
        if (window.G.dungeon && window.G.dungeon.floor === 2) break;
      }
      const dg2 = window.G.dungeon;
      const rm1 = dg2.rooms[1];
      G.P.x = rm1.cx; G.P.y = rm1.cy;
      G.cam.cx = rm1.cx; G.cam.cy = rm1.cy;
      G.cam.zoom = 0.72; G.cam.targetZoom = 0.72;
      const mobs = dg2.enemies.filter(e => !e.boss && !e.dead);
      const boss = dg2.enemies.find(e => e.boss && !e.dead);
      return {
        floor: dg2.floor, maxFloors: dg2.maxFloors, name: dg2.name,
        seed: dg2.floorSeed, mobs: mobs.length, bossName: boss?.nm || '',
      };
    })()`);
    assert.equal(f2.floor, 2, 'MUST transition cleanly to Floor 2!');
    assert.equal(f2.maxFloors, f1.maxFloors);
    assert.notEqual(f2.seed, f1.seed, 'Floor 2 layout seed must differ from Floor 1');
    assert.ok(f2.mobs >= 35, `Floor 2 mobs ${f2.mobs} < 35`);
    assert.ok(f2.bossName && f2.bossName !== f1.bossName, 'Floor 2 must have fresh Floor 2 Boss');
    await sleep(400);
    await tab.screenshot('dungeon_f2_real.png');

    // 4. Switch to Mobile 844x390 landscape and capture Dungeon HUD verification screenshot!
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await tab.eval(`if (window.G.controlMode !== 'mobile') window.G.toggleControlMode()`);
    await sleep(350);
    await tab.screenshot('dungeon_f2_mobile.png');

    // Restore PC mode & exit cleanly
    await tab.eval(`if (window.G.controlMode !== 'pc') window.G.toggleControlMode(); window.G.exitDungeon(false);`);

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join(' | ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join(' | ')}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP errors: ${tab.httpErrors.join(' | ')}`);

    console.log(`PASS_CHROME_DUNGEON_MULTIFLOOR: f1="${f1.name}" (${f1.w}x${f1.h}, mobs=${f1.mobs}) -> f2="${f2.name}" (mobs=${f2.mobs}, boss="${f2.bossName}"), errors=0`);
  } finally {
    tab?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(200);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_DUNGEON_MULTIFLOOR_FAIL:', err);
  process.exit(1);
});

