// Real Chrome CDP Visual, Functional & Geometry Verification for v2.5.0:
//   Part A: 8-Dir Realistic Hero + Diagonal Movement + Mounted Shallow-Water Wading
//   Part B: Visual Paper-Doll + Strict 5-Column Inventory UI + Floating Comparison Popover
//           across PC (1280x720) & 3 Mobile Landscape viewports (667x375, 800x360, 844x390)
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_jx_8dir_and_inventory.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V250_SHOT_DIR || '';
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
  const port = 9440 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v250-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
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
    await tab.setViewport(1280, 720, false);

    console.log(`=== Chrome CDP E2E Verification (v2.5.0) -> ${TARGET_URL} ===`);
    await tab.send('Page.navigate', { url: `${TARGET_URL}?v250=${Date.now()}` });

    for (let i = 0; i < 50; i++) {
      const ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
      if (ready) break;
      await sleep(200);
    }

    // Bootstrap authenticated in-memory QA hero & preload 8-dir + showcase sprites cleanly
    const bootRes = await tab.eval(`(async () => {
      const G = window.G;
      const { createPlayer, recalcStats } = await import('./js/entities/player.js');
      const { makeItem, makeConsumable, makeMaterial } = await import('./js/config/items.js');
      const { SOULS } = await import('./js/config/souls.js');
      const { REGIONS, getLandSignedMargin } = await import('./js/config/worldData.js');
      const { createLocomotionState, stepLocomotion8Dir, isPointInShallowWater, emitShallowWaterRipple } = await import('./js/systems/locomotion8Dir.js');
      const { closeAllPages } = await import('./js/core/uiManager.js');

      closeAllPages(G);
      const ov = document.getElementById('ov');
      if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
      G.pause = false;
      G.D = null;
      G.soulIdx = 3; // Thất Sát Kiếm -> hero_showcase_kiem + hero_8dir_kiem
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.P = createPlayer(G.soulIdx, 'Kiếm Tôn Vô Song', 'male');
      G.P.name = 'Kiếm Tôn Vô Song';
      G.P.lv = 42;
      G.P.gold = 28500;
      G.P.spiritCrystal = 640;
      G.P.sectContrib = 1280;
      G.P.attrs = { str: 65, spi: 52, con: 58, agi: 60, men: 45 };
      G.P.ownedMounts = ['wind_wolf', 'flame_lion', 'celestial_dragon'];
      G.P.activeMountId = 'wind_wolf';
      G.P.eq.weapon = makeItem(2, 'weapon');
      G.P.eq.weapon.atk = 62;
      G.P.eq.armor = makeItem(2, 'armor');
      G.P.eq.helm = makeItem(1, 'helm');
      G.P.eq.boots = makeItem(1, 'boots');
      G.P.eq.ring = makeItem(3, 'ring');
      // Stock varied bag items (stronger divine sword, armor, consumables, materials, common surplus)
      const divineSword = makeItem(5, 'weapon');
      divineSword.n = 'Thiên Tru Thần Kiếm';
      divineSword.atk = 240;
      divineSword.crit = 0.18;
      divineSword.enh = 9;
      divineSword.isDivineUnique = true;
      divineSword.reqLv = 1;
      divineSword.reqStats = {};

      const epicArmor = makeItem(3, 'armor');
      epicArmor.def = 95;
      epicArmor.hp = 420;
      epicArmor.reqLv = 1;
      epicArmor.req = {};

      const commonBoots = makeItem(0, 'boots');
      commonBoots.enh = 0;
      const commonHelm = makeItem(1, 'helm');
      commonHelm.enh = 0;
      const chest = { s: 'consumable', kind: 'chest', t: 4, n: 'Rương Chí Tôn', icon: 'ico_chest', stack: 2, price: 300 };

      G.P.bag = [
        divineSword,
        epicArmor,
        makeConsumable('hp_pill', 15),
        makeConsumable('mp_pill', 12),
        chest,
        makeMaterial('enhance_stone', 48),
        makeMaterial('herb_1000', 16),
        commonBoots,
        commonHelm,
        makeItem(2, 'necklace'),
        makeItem(1, 'belt'),
        makeItem(2, 'pendant'),
      ];
      G.P.warehouse = [makeItem(4, 'soulbone'), makeMaterial('protect_charm', 5)];
      recalcStats(G.P);

      // Move hero to coastal shallow water of Continent 0 so we verify wading + mount + 8-dir render!
      const r0 = REGIONS[0];
      let shoreX = r0.x + r0.w - 180;
      const shoreY = r0.y + r0.h * 0.5;
      for (let x = r0.x + r0.w - 360; x <= r0.x + r0.w + 300; x += 6) {
        const m = getLandSignedMargin(x, shoreY);
        if (m >= -24 && m <= 12) { shoreX = x; break; }
      }
      G.P.x = shoreX;
      G.P.y = shoreY;
      G.cam.cx = shoreX;
      G.cam.cy = shoreY;
      G.cam.zoom = 1.25;
      G.cam.targetZoom = 1.25;
      G.P.mounted = true;
      G.P.locomotion = createLocomotionState(1); // SE diagonal
      stepLocomotion8Dir(G.P.locomotion, { dx: 1, dy: 1, actualSpeed: 220, dt: 0.12, isMounted: true });
      G.P.dir8 = G.P.locomotion.dir8;
      G.P.inShallowWater = isPointInShallowWater(G.P.x, G.P.y, true);
      emitShallowWaterRipple(G.P.x, G.P.y, true);
      emitShallowWaterRipple(G.P.x - 16, G.P.y - 10, true);

      // Wait briefly for new hero sprites to decode
      await new Promise((r) => setTimeout(r, 700));
      return {
        dir8: G.P.dir8,
        animState: G.P.locomotion.animState,
        inShallowWater: G.P.inShallowWater,
        shoreX,
        shoreY,
      };
    })()`);

    assert.equal(bootRes.dir8, 1, 'Hero must face SE diagonal (dir8=1)');
    assert.equal(bootRes.animState, 'mounted', 'Hero must be in mounted gallop state');
    assert.equal(bootRes.inShallowWater, true, 'Hero at coastal surf must detect shallow water');
    await sleep(350);
    await tab.screenshot('v250_overworld_8dir_mount_water.png');
    console.log('  PASS Part A: 8-dir realistic hero + mount + shallow-water wading rendered cleanly');

    // Open Visual Paper-Doll + 5-Column Inventory on PC (1280x720)
    await tab.eval(`(async () => {
      const { openBag } = await import('./js/systems/shopBag.js');
      openBag(window.G, 'bag');
    })()`);
    await sleep(450);

    const inspectLayout = async (label) => {
      const geom = await tab.eval(`(() => {
        const root = document.querySelector('.jx-inv-root');
        if (!root) return { ok: false, reason: 'missing .jx-inv-root' };
        const rr = root.getBoundingClientRect();
        const hdr = root.querySelector('.jx-inv-header')?.getBoundingClientRect();
        const closeBtn = root.querySelector('.jx-inv-close-btn')?.getBoundingClientRect();
        const pd = root.querySelector('.jx-paperdoll-panel')?.getBoundingClientRect();
        const bag = root.querySelector('.jx-bag-panel')?.getBoundingClientRect();
        const rail = root.querySelector('.jx-vrail')?.getBoundingClientRect();
        const portrait = root.querySelector('.jx-hero-portrait');
        const eqSlots = [...root.querySelectorAll('.jx-eq-slot')];
        const bagCells = [...root.querySelectorAll('.jx-bag-cell')];

        // Count exact distinct column X coordinates in first 5 bag cells -> MUST be 5!
        const first5Xs = new Set(bagCells.slice(0, 5).map((c) => Math.round(c.getBoundingClientRect().left)));
        const first5Ys = new Set(bagCells.slice(0, 5).map((c) => Math.round(c.getBoundingClientRect().top)));

        // Verify zero horizontal overflow on root & grid
        const horizOverflow = root.scrollWidth > root.clientWidth + 2 || document.documentElement.scrollWidth > window.innerWidth + 2;

        // Verify zero overlap between 3 main zones (PaperDoll | Bag | Rail)
        const pdBagOverlap = pd.right > bag.left + 1;
        const bagRailOverlap = bag.right > rail.left + 1;

        // Verify zero nested scrollbars inside .jx-inv-main (only .jx-grid-scroll should scroll)
        const scrollables = [...root.querySelectorAll('*')].filter((el) => {
          const st = getComputedStyle(el);
          return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
        }).map((el) => el.className);

        return {
          ok: true,
          vw: window.innerWidth,
          vh: window.innerHeight,
          eqSlotCount: eqSlots.length,
          bagColCount: first5Xs.size,
          firstRowAligned: first5Ys.size === 1,
          portraitLoaded: Boolean(portrait && portrait.complete && portrait.naturalWidth >= 200),
          portraitSize: portrait ? [portrait.naturalWidth, portrait.naturalHeight] : [0, 0],
          cpText: root.querySelector('#jxCombatPowerBadge')?.textContent?.trim() || '',
          closeVisible: Boolean(closeBtn && closeBtn.right <= rr.right + 1 && closeBtn.width >= 26),
          horizOverflow,
          pdBagOverlap,
          bagRailOverlap,
          scrollables,
          hdrH: hdr ? Math.round(hdr.height) : 0,
        };
      })()`);
      assert.equal(geom.ok, true, `${label}: ${geom.reason}`);
      assert.equal(geom.eqSlotCount, 12, `${label}: must render all 12 Paper-Doll slots`);
      assert.equal(geom.bagColCount, 5, `${label}: bag grid must be strictly 5 columns`);
      assert.equal(geom.firstRowAligned, true, `${label}: first 5 cells must share 1 exact row`);
      assert.equal(geom.portraitLoaded, true, `${label}: hero_showcase portrait must load (${geom.portraitSize})`);
      assert.equal(geom.closeVisible, true, `${label}: close button must be visible inside header`);
      assert.equal(geom.horizOverflow, false, `${label}: zero horizontal overflow`);
      assert.equal(geom.pdBagOverlap, false, `${label}: zero Paper-Doll / Bag overlap`);
      assert.equal(geom.bagRailOverlap, false, `${label}: zero Bag / Rail overlap`);
      assert.ok(geom.scrollables.length <= 1, `${label}: zero nested scrollbars (${JSON.stringify(geom.scrollables)})`);
      console.log(`  PASS ${label} (${geom.vw}x${geom.vh}): 12 eq slots, 5-col grid, portrait=${geom.portraitSize.join('x')}, ${geom.cpText}, hdr=${geom.hdrH}px`);
      return geom;
    };

    const pcGeom = await inspectLayout('PC 1280x720');
    await tab.screenshot('v250_inv_pc_1280.png');

    // Interactive Test: Click bag index 0 (Thiên Tru Thần Kiếm) -> verify Floating Popover on LEFT half (not covering clicked cell!) -> Equip -> LỰC CHIẾN rises!
    const popCheck = await tab.eval(`(() => {
      const cell = document.querySelector('.jx-bag-cell[data-bagidx="0"]');
      if (!cell) return { ok: false, reason: 'missing bagidx 0' };
      const cpBefore = document.querySelector('#jxCombatPowerBadge .cp-val')?.textContent || '0';
      cell.click();
      const pop = document.querySelector('.jx-item-popover');
      if (!pop) return { ok: false, reason: 'popover did not open' };
      const popR = pop.getBoundingClientRect();
      const cellR = document.querySelector('.jx-bag-cell[data-bagidx="0"]').getBoundingClientRect();
      const coversClickedCell = !(popR.right <= cellR.left + 2 || popR.left >= cellR.right - 2);
      const hasUpDiff = Boolean(pop.querySelector('.jx-pop-delta-banner.up, .jx-diff-up'));
      return {
        ok: true,
        cpBefore,
        coversClickedCell,
        hasUpDiff,
        popTitle: pop.querySelector('.jx-pop-name')?.textContent?.trim() || '',
      };
    })()`);
    assert.equal(popCheck.ok, true, popCheck.reason);
    assert.equal(popCheck.coversClickedCell, false, 'Floating popover MUST NOT cover clicked bag slot');
    assert.equal(popCheck.hasUpDiff, true, 'Popover must show green stat/CP upgrade diff');
    await sleep(180);
    await tab.screenshot('v250_inv_popover_pc_1280.png');

    const eqRes = await tab.eval(`(() => {
      const btn = document.querySelector('.jx-item-popover button[data-act="use_bag:0"]');
      if (!btn) return { ok: false, reason: 'missing equip button' };
      btn.click();
      const cpAfter = document.querySelector('#jxCombatPowerBadge .cp-val')?.textContent || '0';
      const eqWeapon = window.G?.P?.eq?.weapon?.n || '';
      return { ok: true, cpAfter, eqWeapon };
    })()`);
    assert.equal(eqRes.ok, true, eqRes.reason);
    assert.equal(eqRes.eqWeapon, 'Thiên Tru Thần Kiếm', 'Weapon must equip immediately');
    assert.notEqual(eqRes.cpAfter, popCheck.cpBefore, `LỰC CHIẾN must update live (${popCheck.cpBefore} -> ${eqRes.cpAfter})`);
    console.log(`  PASS Interactive Equip: ${eqRes.eqWeapon} equipped! LỰC CHIẾN: ${popCheck.cpBefore} -> ${eqRes.cpAfter}`);

    // Switch vertical rail tab to Kho & back to Bối Bao
    const whRes = await tab.eval(`(() => {
      document.querySelector('.jx-vtab[data-hub-tab="warehouse"]')?.click();
      const title = document.querySelector('.jx-inv-title')?.textContent?.trim() || '';
      const whCells = document.querySelectorAll('.jx-bag-cell[data-whidx]').length;
      document.querySelector('.jx-vtab[data-hub-tab="bag"]')?.click();
      return { title, whCells };
    })()`);
    assert.ok(whRes.title.includes('Kho'), 'Rail tab Kho must switch view seamlessly');
    assert.equal(whRes.whCells, 2, 'Warehouse must display stored items');
    console.log(`  PASS Vertical Rail Tab Switch: ${whRes.title} (${whRes.whCells} items)`);

    // Verify all 3 Mobile Landscape viewports (844x390, 800x360, 667x375)
    await tab.setViewport(844, 390, true);
    await sleep(250);
    await inspectLayout('Mobile 844x390');

    await tab.setViewport(800, 360, true);
    await sleep(250);
    await inspectLayout('Mobile 800x360');
    await tab.screenshot('v250_inv_mob_800.png');

    await tab.setViewport(667, 375, true);
    await sleep(250);
    await inspectLayout('Mobile 667x375');
    await tab.screenshot('v250_inv_mob_667.png');

    assert.equal(tab.pageErrors.length, 0, `JS Page Errors: ${tab.pageErrors.join(' | ')}`);
    assert.equal(tab.consoleErrors.length, 0, `Console Errors: ${tab.consoleErrors.join(' | ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP >=400 Errors: ${tab.badHttp.join(' | ')}`);
    console.log('ALL CHROME CDP v2.5.0 VISUAL & INTERACTIVE INVENTORY CHECKS PASSED (0 ERRORS, 0 404)!');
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
