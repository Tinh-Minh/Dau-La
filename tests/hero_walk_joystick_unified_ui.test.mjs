// Comprehensive Automated Verification for v2.6.0:
//   Pillar 1: Authentic Original Hero + Real Multi-Frame Walk Sheets (ZERO stick-figure, ZERO leg-slicing)
//   Pillar 2: Real Chrome Mobile Multi-Touch Joystick Drag (E, SE, NW + simultaneous Attack button)
//   Pillar 3: Unified 7-Tab PersonalHubShell across PC (1280x720) & Mobile (667x375, 800x360, 844x390)
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/hero_walk_joystick_unified_ui.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

import { resolveHeroSheetFrame, resolveOriginalHeroWalkKey } from '../js/render/hero8DirRenderer.js';
import { WALK_SHEET_MAP } from '../js/core/assetLoader.js';
import { PERSONAL_HUB_TABS } from '../js/core/personalHubShell.js';

const ROOT = process.cwd();
const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V260_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ============================================================================
// PART 1: STATIC & ASSET INTEGRITY CHECKS (ZERO STICK-FIGURE, ZERO LEG-SLICING)
// ============================================================================
console.log('=== Pillar 1: Authentic Original Hero & Real Walk Sheets Verification ===');

const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
assert.ok(!loaderSrc.includes('splitRatio = 0.74'), 'Leg-slicing hack (splitRatio) MUST be completely removed from assetLoader.js');
assert.ok(!loaderSrc.includes('leftStrideX'), 'Leg-slicing hack (leftStrideX) MUST be completely removed from assetLoader.js');

const heroRendSrc = fs.readFileSync(path.join(ROOT, 'js/render/hero8DirRenderer.js'), 'utf8');
assert.ok(!heroRendSrc.includes('fillRect('), 'hero8DirRenderer.js must NOT draw geometric stick-figure rectangles');

for (const gender of ['male', 'female']) {
  const baseKey = `walk_outfit_${gender}`;
  assert.ok(fs.existsSync(path.join(ROOT, `assets/sprites/${baseKey}.png`)), `Missing ${baseKey}`);
  for (let tier = 1; tier <= 6; tier++) {
    const key = `walk_outfit_${gender}_tier${tier}`;
    const p = path.join(ROOT, `assets/sprites/${key}.png`);
    assert.ok(fs.existsSync(p), `Missing tier walk sheet: ${key}`);
    const buf = fs.readFileSync(p);
    assert.ok(buf.length > 5000, `Walk sheet too small: ${key}`);
    assert.equal(buf[0], 0x89, `Invalid PNG header for ${key}`);
    assert.equal(WALK_SHEET_MAP[`outfit_${gender}_tier${tier}`], key, `WALK_SHEET_MAP missing outfit_${gender}_tier${tier}`);
    assert.equal(resolveOriginalHeroWalkKey(`outfit_${gender}_tier${tier}`, gender), key);
  }
}

// Verify real frame stepping across whole-body walk cycle 0..3
const seenCols = new Set();
for (let ph = 0; ph < 4; ph++) {
  const f = resolveHeroSheetFrame(2, 'run', ph, 640, 160);
  seenCols.add(f.col);
  assert.equal(f.sw, 160);
  assert.equal(f.sh, 160);
}
assert.equal(seenCols.size, 4, 'Walk cycle must step cleanly through all 4 distinct whole-body stride frames');
assert.equal(PERSONAL_HUB_TABS.length, 7, 'PersonalHubShell must define all 7 personal tabs');
console.log('  PASS Pillar 1 static & asset integrity (14 authentic walk sheets, 0 leg-slicing, 0 stick-figure)');

// ============================================================================
// PART 2 & 3: REAL CHROME CDP VERIFICATION (HERO WALK + JOYSTICK + 7-TAB HUB)
// ============================================================================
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
        if (st >= 400 && !u.includes('favicon') && !u.includes('supabase.co')) this.badHttp.push(`${st} ${u}`);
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
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    });
    await this.eval(`window.dispatchEvent(new Event('resize'));`);
    await sleep(220);
  }
  async screenshot(name) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(SHOT_DIR, name);
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log(`  [shot] ${out}`);
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function run() {
  const port = 9480 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v260-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=800,360',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); if (targets?.length) break; } catch {}
      await sleep(200);
    }
    assert.ok(targets?.length, 'Chrome CDP failed to start');
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    tab = new TabCdp(port, pageTarget.id);
    await tab.connect();
    await tab.setViewport(800, 360, true);

    console.log(`=== Chrome CDP E2E (v2.6.0) -> ${TARGET_URL} ===`);
    await tab.send('Page.navigate', { url: `${TARGET_URL}?v260=${Date.now()}` });

    for (let i = 0; i < 50; i++) {
      const ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
      if (ready) break;
      await sleep(200);
    }

    // Bootstrap authenticated in-memory hero in open safe meadow near NPC Mộc Lão
    await tab.eval(`(async () => {
      const G = window.G;
      const { createPlayer, recalcStats } = await import('./js/entities/player.js');
      const { makeItem, makeConsumable, makeMaterial } = await import('./js/config/items.js');
      const { SOULS } = await import('./js/config/souls.js');
      const { NPCS } = await import('./js/config/worldData.js');
      const { closeAllPages } = await import('./js/core/uiManager.js');

      closeAllPages(G);
      const ov = document.getElementById('ov');
      if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
      if (G.controlMode !== 'mobile') G.toggleControlMode();
      G.pause = false;
      G.D = null;
      G.soulIdx = 3;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.P = createPlayer(G.soulIdx, 'Kiếm Tôn Nguyên Bản', 'male');
      G.P.name = 'Kiếm Tôn Nguyên Bản';
      G.P.lv = 35;
      G.P.xp = 999999; // Ready for breakthrough badge test!
      G.P.statPts = 12;
      G.P.gold = 35000;
      G.P.spiritCrystal = 820;
      G.P.sectContrib = 1500;
      G.P.attrs = { str: 40, spi: 36, con: 38, agi: 42, men: 32 };
      G.P.ownedMounts = ['wind_wolf', 'jade_deer', 'flame_lion', 'celestial_dragon'];
      G.P.activeMountId = 'wind_wolf';
      G.P.mounted = false;
      G.P.eq.weapon = makeItem(3, 'weapon');
      G.P.eq.armor = makeItem(2, 'armor');
      G.P.bag = [makeItem(4, 'weapon'), makeConsumable('hp_pill', 10), makeMaterial('enhance_stone', 25)];
      G.P.warehouse = [makeItem(3, 'ring')];
      recalcStats(G.P);

      // Place hero right beside NPC Mộc Lão in open courtyard so both appear in frame
      const mocLao = NPCS.find((n) => n.id === 'moc_lao') || NPCS[0];
      G.P.x = (mocLao ? mocLao.x : 1960) + 58;
      G.P.y = (mocLao ? mocLao.y : 1860) + 22;
      G.cam.cx = G.P.x;
      G.cam.cy = G.P.y;
      G.cam.zoom = 1.45;
      G.cam.targetZoom = 1.45;
      await new Promise((r) => setTimeout(r, 700));
    })()`);

    // ========================================================================
    // PILLAR 2: REAL CHROME MOBILE JOYSTICK DRAG TEST (E, SE, NW + MULTI-TOUCH ATTACK)
    // ========================================================================
    console.log('=== Pillar 2: Real Chrome Mobile Joystick Drag & Multi-Touch Test ===');

    const runJoyDrag = async (label, offsetX, offsetY, durationMs = 600, alsoTapAttack = false) => {
      const res = await tab.eval(`(async () => {
        const zone = document.getElementById('mobileJoystickZone');
        const knob = document.getElementById('mobileJoystickKnob');
        if (!zone || !knob) return { ok: false, reason: 'missing joystick DOM' };
        const zr = zone.getBoundingClientRect();
        const cx = zr.left + zr.width / 2;
        const cy = zr.top + zr.height / 2;
        const tx = cx + ${offsetX};
        const ty = cy + ${offsetY};
        const startX = window.G.P.x;
        const startY = window.G.P.y;

        zone.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx, clientY: cy, buttons: 1
        }));
        zone.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: tx, clientY: ty, buttons: 1
        }));

        await new Promise((r) => setTimeout(r, 150));
        const knobTransform = knob.style.transform || '';
        const midAnimState = window.G.P.locomotion?.animState || '';
        const midPhase1 = window.G.P.locomotion?.animPhase || 0;

        let attackFired = false;
        if (${alsoTapAttack ? 'true' : 'false'}) {
          const atkBtn = document.querySelector('#R button[data-k="a"]');
          if (atkBtn) {
            const ar = atkBtn.getBoundingClientRect();
            atkBtn.dispatchEvent(new PointerEvent('pointerdown', {
              bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch',
              clientX: ar.left + ar.width / 2, clientY: ar.top + ar.height / 2, buttons: 1
            }));
            atkBtn.dispatchEvent(new PointerEvent('pointerup', {
              bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch',
              clientX: ar.left + ar.width / 2, clientY: ar.top + ar.height / 2, buttons: 0
            }));
            attackFired = (window.G.P.atkAnim || 0) > 0 || (window.G.P.animTimer || 0) > 0 || (window.G.P.atkCd || 0) > 0;
          }
        }

        await new Promise((r) => setTimeout(r, ${Math.max(200, durationMs - 150)}));
        const midPhase2 = window.G.P.locomotion?.animPhase || 0;
        const endX = window.G.P.x;
        const endY = window.G.P.y;

        zone.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: tx, clientY: ty, buttons: 0
        }));
        await new Promise((r) => setTimeout(r, 140));
        const releasedTransform = knob.style.transform || '';
        const releasedState = window.G.P.locomotion?.animState || '';

        return {
          ok: true,
          dx: Math.round(endX - startX),
          dy: Math.round(endY - startY),
          dist: Math.round(Math.hypot(endX - startX, endY - startY)),
          knobTransform,
          releasedTransform,
          midAnimState,
          releasedState,
          phaseDelta: +(midPhase2 - midPhase1).toFixed(2),
          attackFired,
        };
      })()`);

      assert.equal(res.ok, true, `${label}: ${res.reason}`);
      assert.ok(res.dist > 40, `${label}: Hero MUST move >40px on joystick drag (got ${res.dist}px, dx=${res.dx}, dy=${res.dy})`);
      assert.ok(res.knobTransform !== 'translate3d(0px, 0px, 0px)' && res.knobTransform !== 'translate3d(0, 0, 0)' && res.knobTransform !== '', `${label}: Joystick knob must move off center (${res.knobTransform})`);
      assert.match(res.releasedTransform, /^translate3d\(0(px)?,\s*0(px)?,\s*0(px)?\)$/, `${label}: Knob must snap back to center on release (got ${res.releasedTransform})`);
      assert.ok(res.phaseDelta > 0.5, `${label}: Walk animation phase must advance while moving (delta=${res.phaseDelta})`);
      if (alsoTapAttack) {
        assert.equal(res.attackFired, true, `${label}: Simultaneous right-hand Attack button must fire while dragging Joystick`);
      }
      console.log(`  PASS Joystick ${label}: moved (${res.dx}, ${res.dy}) = ${res.dist}px | knob=${res.knobTransform} | phase+${res.phaseDelta}${alsoTapAttack ? ' | multiTouchAtk=OK' : ''}`);
      return res;
    };

    // Capture hero standing beside NPC before moving
    await tab.screenshot('v260_hero_beside_npc.png');

    // Drag East & capture 2 live walking frames for visual verification!
    const dragE = await runJoyDrag('East + MultiTouch Attack (800x360)', 42, 0, 620, true);
    assert.ok(dragE.dx > 40, 'East drag must increase X');

    // Capture 2 consecutive running stride screenshots
    await tab.eval(`(() => {
      const z = document.getElementById('mobileJoystickZone');
      const r = z.getBoundingClientRect();
      z.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', clientX: r.left + r.width/2, clientY: r.top + r.height/2, buttons: 1 }));
      z.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', clientX: r.left + r.width/2 + 40, clientY: r.top + r.height/2, buttons: 1 }));
    })()`);
    await sleep(140);
    await tab.screenshot('v260_hero_walk_frame1.png');
    await sleep(170);
    await tab.screenshot('v260_hero_walk_frame2.png');
    await tab.eval(`(() => {
      const z = document.getElementById('mobileJoystickZone');
      z.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', buttons: 0 }));
    })()`);

    // Drag South-East
    const dragSE = await runJoyDrag('South-East (800x360)', 34, 34, 600, false);
    assert.ok(dragSE.dx > 25 && dragSE.dy > 25, 'SE drag must increase both X and Y');

    // Drag North-West on 844x390
    await tab.setViewport(844, 390, true);
    const dragNW = await runJoyDrag('North-West (844x390)', -34, -34, 600, false);
    assert.ok(dragNW.dx < -25 && dragNW.dy < -25, 'NW drag must decrease both X and Y');

    // ========================================================================
    // PILLAR 3: UNIFIED 7-TAB PERSONAL HUB SHELL ON PC & 3 MOBILE VIEWPORTS
    // ========================================================================
    console.log('=== Pillar 3: Unified 7-Tab PersonalHubShell Verification ===');
    const TAB_IDS = ['bag', 'warehouse', 'profile', 'martialArts', 'mounts', 'breakthrough', 'settings'];

    const auditHubOnViewport = async (vw, vh, mobile, captureTabs = []) => {
      await tab.setViewport(vw, vh, mobile);
      await tab.eval(`(() => {
        if (window.G.controlMode !== ${JSON.stringify(mobile ? 'mobile' : 'pc')}) window.G.toggleControlMode();
        window.G.openBag('bag');
      })()`);
      await sleep(320);

      for (const tId of TAB_IDS) {
        await tab.eval(`(() => {
          const btn = document.querySelector('.jx-hub-vrail [data-hub-tab="${tId}"]');
          if (btn) btn.click();
        })()`);
        await sleep(240);

        const chk = await tab.eval(`(() => {
          const page = document.querySelector('.ui-page.jx-hub-page');
          const hub = page?.querySelector('[data-personal-hub="1"]');
          if (!page || !hub) return { ok: false, reason: 'missing unified PersonalHubShell' };
          const hdr = hub.querySelector('.jx-hub-header');
          const rail = hub.querySelector('.jx-hub-vrail');
          const tabs = [...(rail?.querySelectorAll('[data-hub-tab]') || [])];
          const active = hub.getAttribute('data-hub-active');
          const pr = page.getBoundingClientRect();
          const horizOverflow = page.scrollWidth > page.clientWidth + 2 || hub.scrollWidth > hub.clientWidth + 2;

          // Check vertical rail buttons do not overlap each other
          let railOverlap = 0;
          for (let i = 0; i < tabs.length - 1; i++) {
            const a = tabs[i].getBoundingClientRect();
            const b = tabs[i + 1].getBoundingClientRect();
            if (a.bottom > b.top + 1) railOverlap++;
          }

          // Check nested scrollbars
          const scrollers = [...hub.querySelectorAll('*')].filter((el) => {
            const cs = getComputedStyle(el);
            return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
          });
          let nested = 0;
          for (const c of scrollers) for (const a of scrollers) if (a !== c && a.contains(c)) nested++;

          return {
            ok: true,
            active,
            hasHeader: Boolean(hdr && hdr.getBoundingClientRect().height >= 28),
            tabCount: tabs.length,
            horizOverflow,
            railOverlap,
            nested,
            fitsViewport: pr.right <= window.innerWidth + 2 && pr.bottom <= window.innerHeight + 2,
          };
        })()`);

        assert.equal(chk.ok, true, `${vw}x${vh} tab ${tId}: ${chk.reason}`);
        assert.equal(chk.active, tId, `${vw}x${vh}: expected active hub tab ${tId}, got ${chk.active}`);
        assert.equal(chk.hasHeader, true, `${vw}x${vh} tab ${tId}: missing shared hub header`);
        assert.equal(chk.tabCount, 7, `${vw}x${vh} tab ${tId}: expected 7 rail tabs`);
        assert.equal(chk.horizOverflow, false, `${vw}x${vh} tab ${tId}: horizontal overflow detected`);
        assert.equal(chk.railOverlap, 0, `${vw}x${vh} tab ${tId}: vertical rail buttons overlap`);
        assert.equal(chk.nested, 0, `${vw}x${vh} tab ${tId}: nested scroll detected`);
        assert.equal(chk.fitsViewport, true, `${vw}x${vh} tab ${tId}: hub exceeds viewport`);

        if (captureTabs.includes(tId)) {
          await tab.screenshot(`v260_hub_${vw}_${tId}.png`);
        }
      }
      console.log(`  PASS Unified 7/7 Tabs on ${vw}x${vh} (${mobile ? 'Mobile' : 'PC'}): 0 overflow, 0 rail overlap, 0 nested scroll`);
    };

    await auditHubOnViewport(800, 360, true, ['bag', 'profile', 'martialArts', 'mounts', 'breakthrough']);
    await auditHubOnViewport(667, 375, true, []);
    await auditHubOnViewport(844, 390, true, []);
    await auditHubOnViewport(1280, 720, false, ['bag', 'profile', 'martialArts', 'mounts', 'breakthrough']);

    assert.equal(tab.pageErrors.length, 0, `JS Page Errors: ${tab.pageErrors.join(' | ')}`);
    assert.equal(tab.consoleErrors.length, 0, `Console Errors: ${tab.consoleErrors.join(' | ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP >=400 Errors: ${tab.badHttp.join(' | ')}`);

    console.log('ALL v2.6.0 HERO WALK + MOBILE JOYSTICK + UNIFIED 7-TAB HUB TESTS PASSED (0 ERRORS, 0 404)!');
  } finally {
    tab?.close();
    try { chrome.kill('SIGKILL'); } catch {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
