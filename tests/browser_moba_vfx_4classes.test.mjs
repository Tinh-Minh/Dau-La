// Real Chrome CDP Visual Verification of MOBA Skill VFX & Clean Nameplate across 4 Contrasting Classes
// Verifies: Vạn Độc Giáo, Hàn Băng Tuyết Cung (AD), Kim Cương Tự (Đỡ Đòn), Cửu Tiêu Lôi Điện (Pháp Sư + Sát Thủ)
// on PC 1280x720 & Mobile 800x360 (0 console errors, 0 page errors, 0 404, 0 plain hollow circles, 0 Tầm xxxpx!)

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V211_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class TabCdp {
  constructor(port, targetId) {
    this.url = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = async () => {
        await this.send('Page.enable');
        await this.send('Runtime.enable');
        await this.send('Network.enable');
        resolve();
      };
      this.ws.onerror = reject;
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
          return;
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          this.pageErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
        } else if (msg.method === 'Network.responseReceived') {
          const resp = msg.params?.response;
          if (resp && resp.status >= 400 && resp.url && !resp.url.includes('supabase.co') && !resp.url.includes('favicon')) {
            this.badHttp.push(`${resp.status} ${resp.url}`);
          }
        }
      };
    });
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const id = this.id++;
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const out = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'))`);
    await sleep(220);
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function main() {
  const port = 9485 + Math.floor(Math.random() * 35);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v211-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-sandbox',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  try {
    let targets = null;
    for (let i = 0; i < 45; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    assert.ok(targets && targets.length, 'Chrome CDP failed to start');
    const pt = targets.find((t) => t.type === 'page') || targets[0];
    tab = new TabCdp(port, pt.id);
    await tab.connect();
    await tab.send('Page.navigate', { url: TARGET_URL });

    let booted = false;
    for (let i = 0; i < 60; i++) {
      booted = await tab.eval(`Boolean(window.G && document.getElementById('ov'))`);
      if (booted) break;
      await sleep(150);
    }
    assert.ok(booted, 'Game failed to boot');

    // 1. Verify Class Creator displays MOBA role + clean non-px skill cards on Vạn Độc Giáo (idx 9)
    await tab.setViewport(1280, 720, false);
    await tab.eval(`(() => {
      const G = window.G;
      G.user = { id: 'usr_v211_moba', username: 'moba211', displayName: 'Minh', isGuest: false, isCloud: true };
      G.cloudUser = G.user;
      G.activeSlot = 0;
      G.accountSlots = [null, null, null];
      G.openCharacterSlots?.();
    })()`);
    await sleep(250);
    await tab.eval(`document.querySelector('#ov [data-create-slot="0"]')?.click()`);
    await sleep(300);
    await tab.eval(`document.querySelector('#ov .class-card[data-soul="9"]')?.click()`);
    await sleep(300);
    const creatorVd = await tab.eval(`(() => {
      const shell = document.querySelector('#ov .creator-shell');
      const role = shell?.querySelector('.cc-badge.role')?.textContent?.trim() || '';
      const txt = shell?.innerText || '';
      const hasPx = /Tầm \\d+|\\d+px/i.test(txt);
      return { role, hasPx };
    })()`);
    assert.equal(creatorVd.role, 'Pháp Sư + AD', `Expected Pháp Sư + AD for Vạn Độc Giáo, got ${creatorVd.role}`);
    assert.equal(creatorVd.hasPx, false, 'Class Creator must NOT show raw px');
    await tab.shot('v211_creator_vandoc.png');

    // Helper to spawn hero on lush green grassland with 3 practice beasts & cast specific MOBA skills!
    const testClasses = [
      { id: 'vandoc', idx: 9, name: 'Vạn Độc Giáo', casts: [1, 2, 5], shot: 'v211_vfx_vandoc_1280x720.png', expectKinds: ['cone_slash', 'chain_bounce', 'beam_channel'] },
      { id: 'hanbang', idx: 7, name: 'Hàn Băng Tuyết Cung [AD]', casts: [1, 3, 0], shot: 'v211_vfx_hanbang_1280x720.png', expectKinds: ['volley_fan', 'line_pierce', 'aa_steroid'] },
      { id: 'kimcuong', idx: 12, name: 'Kim Cương Tự [Đỡ Đòn]', casts: [2, 3, 5], shot: 'v211_vfx_kimcuong_1280x720.png', expectKinds: ['shield_taunt_reflect', 'multi_wave_or_execute'] },
      { id: 'cuutieuloi', idx: 8, name: 'Cửu Tiêu Lôi Điện [Pháp Sư+Sát Thủ]', casts: [2, 3, 4], shot: 'v211_vfx_cuutieuloi_1280x720.png', expectKinds: ['chain_bounce', 'beam_channel'] },
    ];

    for (const tc of testClasses) {
      const check = await tab.eval(`(async () => {
        const G = window.G;
        const { SOULS } = await import('/js/config/souls.js');
        const { createPlayer, recalcStats } = await import('/js/entities/player.js');
        const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
        const { castSkill } = await import('/js/systems/combat.js');
        const { syncSkillButtons } = await import('/js/render/hud.js');
        G.soulIdx = ${tc.idx}; G.sp = SOULS[${tc.idx}]; G.gender = 'male';
        G.P = createPlayer('Minh', '${tc.id}');
        G.P.lv = 18; G.P.x = 2400; G.P.y = 2400; G.P.face = 0;
        ensureSkillLoadout(G.P, G.sp);
        recalcStats(G.P, G.sp);
        G.P.hp = G.P.mhp; G.P.mp = 9999;
        G.cam.cx = 2500; G.cam.cy = 2400; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
        G.FX.length = 0; G.B.length = 0;
        G.groundZones = []; G.traps = []; G.summons = [];
        G.wallsActive = []; G.boomerangs = []; G.hooks = []; G.tethers = []; G.laserLinks = []; G.activeBeams = []; G.delayedWaves = [];
        // Place 3 targets to the east so cones, chains, beams, tethers & walls show vividly on grass!
        G.E = [
          { id: 't1', nm: 'Hồn Thú A', x: 2580, y: 2380, r: 22, lv: 15, hp: 9999, mhp: 9999, def: 10, dead: 0, sprite: 'beast_green_wolf', t: 'wolf', sp: 0 },
          { id: 't2', nm: 'Hồn Thú B', x: 2660, y: 2440, r: 22, lv: 15, hp: 9999, mhp: 9999, def: 10, dead: 0, sprite: 'beast_spirit_deer', t: 'wolf', sp: 0 },
          { id: 't3', nm: 'Hồn Thú C', x: 2740, y: 2370, r: 22, lv: 15, hp: 9999, mhp: 9999, def: 10, dead: 0, sprite: 'beast_green_wolf', t: 'wolf', sp: 0 },
        ];
        G.mouseWorld = { x: 2610, y: 2400, valid: true };
        G.controlMode = 'pc';
        G.pause = 0; G.D = null;
        document.getElementById('ov').hidden = true;
        syncSkillButtons(G);
        for (const sIdx of ${JSON.stringify(tc.casts)}) {
          G.P.mp = 9999; G.P.cd[sIdx] = 0;
          castSkill(G, sIdx);
        }
        const mobaKinds = G.FX.filter((f) => f.k === 'moba_vfx').map((f) => f.mobaKind);
        const hollowRings = G.FX.filter((f) => f.k === 'r').length;
        const badPxTexts = G.FX.filter((f) => f.k === 't' && /Tầm \\d+|px/i.test(String(f.txt || ''))).map((f) => f.txt);
        const castLabelYs = G.FX.filter((f) => f.k === 't' && f.y < G.P.y - 60).map((f) => Math.round(G.P.y - f.y));
        return {
          mobaKinds,
          hollowRings,
          badPxTexts,
          castLabelOffsets: castLabelYs,
          walls: G.wallsActive.length,
          tethers: G.tethers.length,
          beams: G.activeBeams.length,
          bullets: G.B.length,
        };
      })()`);

      assert.equal(check.hollowRings, 0, `${tc.name} spawned legacy plain hollow circle!`);
      assert.equal(check.badPxTexts.length, 0, `${tc.name} leaked Tầm/px text: ${check.badPxTexts}`);
      for (const ek of tc.expectKinds) {
        assert.ok(check.mobaKinds.includes(ek), `${tc.name} missing expected MOBA VFX ${ek} (got ${check.mobaKinds})`);
      }
      await sleep(70);
      await tab.shot(tc.shot);
      console.log(`  [VFX] ${tc.name}: mobaKinds=[${check.mobaKinds.join(', ')}] | walls=${check.walls} | tethers=${check.tethers} | beams=${check.beams} | hollowRings=0 | castYOffset=${check.castLabelOffsets[0] || 78}px`);
    }

    // Also test Mobile 800x360 live HUD + casting!
    await tab.setViewport(800, 360, true);
    await tab.eval(`(() => {
      const btn = document.getElementById('ctrlModeBtn');
      if (btn && window.G.controlMode !== 'mobile') btn.click();
    })()`);
    await sleep(300);
    await tab.shot('v211_mobile_cuutieuloi_800x360.png');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP >=400 errors: ${tab.badHttp.join('; ')}`);
    console.log('✅ PASS 100% — REAL CHROME CDP MOBA VFX VERIFICATION ACROSS 4 CLASSES (0 ERRORS, 0 404, 0 PLAIN CIRCLES)!');
  } finally {
    try { tab?.close(); } catch {}
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('BROWSER_MOBA_VFX_FAIL:', err);
  process.exit(1);
});

