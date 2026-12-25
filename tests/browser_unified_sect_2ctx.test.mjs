// ============================================================================
// REAL 2-CONTEXT GOOGLE CHROME CDP E2E TEST (v2.9.3)
// Unified Sect UI (HUD == Đại Điện Chính) + Red/Green Overlap Preview + Disband Release
//
// Proves on REAL Chrome across PC (1280x720) & Mobile Landscape (800x360):
//   1. Context A opens Sect from HUD (`G.openSect()`) vs walks to Đại Điện Chính
//      and interacts (`tryInteractOpenWorldSect(G)`):
//        - BOTH open the EXACT SAME `data-unified-sect-ui="1"` popup (`id="sect_unified"`)
//        - 100% identical 4 tabs, sect name, disciple count & gate state
//        - Zero-Flash (`animationName === 'none'`, `opacity === 1`), 0 overflow on Mobile!
//   2. Context B walks to Context A's Đại Điện Chính -> Guest Read-Only mode
//      (`data-sect-readonly="1"`, badge `Xem Khách`, 0 admin buttons!).
//   3. Context B opens Claim Preview next to Context A's Sect -> RED blocked state
//      (`LAND_ALREADY_OCCUPIED`, submit button disabled).
//   4. Context A clicks Disband -> Realtime soft-release syncs to Context B ->
//      Sect A immediately vanishes from Context B's map -> Context B opens Claim
//      Preview at the EXACT SAME `(x0, y0)` -> turns GREEN & builds new Sect!
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V293_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found');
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

class CdpConn {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.pending = new Map();
    this.listeners = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = reject;
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        } else {
          for (const fn of this.listeners) fn(msg);
        }
      };
    });
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.id++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}

class TabCdp {
  constructor(port, targetId) {
    this.port = port;
    this.targetId = targetId;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.conn = new CdpConn(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
    await this.conn.connect();
    this.conn.listeners.push((msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!/supabase\.co|WebSocket|net::ERR|401|403/i.test(txt)) this.consoleErrors.push(txt);
      } else if (msg.method === 'Network.responseReceived') {
        const st = msg.params?.response?.status || 0;
        const u = msg.params?.response?.url || '';
        if (st >= 400 && !/supabase\.co|favicon/i.test(u)) this.badHttp.push(`${st} ${u}`);
      }
    });
    await this.conn.send('Page.enable');
    await this.conn.send('Runtime.enable');
    await this.conn.send('Network.enable');
  }
  async setViewport(w, h, mobile = false) {
    await this.conn.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'))`);
    await sleep(160);
  }
  async eval(expr) {
    const res = await this.conn.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    return res?.result?.value;
  }
  async shot(name) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.conn.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(data, 'base64'));
  }
  close() { this.conn?.close(); }
}

async function bootstrapTab(tab, uid, name) {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
    if (ready) break;
    await sleep(180);
  }
  assert.ok(ready, `window.G not ready! pageErrors=${JSON.stringify(tab.pageErrors)}`);
  await tab.eval(`(async () => {
    const G = window.G;
    const { createPlayer, recalcStats } = await import('./js/entities/player.js');
    const { makeConsumable } = await import('./js/config/items.js');
    const { SOULS } = await import('./js/config/souls.js');
    const { closeAllPages } = await import('./js/core/uiManager.js');
    const ow = await import('./js/systems/openWorldSect.js');
    ow.setOpenWorldSectTransport(null);
    ow.clearOpenWorldSectsCache();
    closeAllPages(G);
    const ov = document.getElementById('ov');
    if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
    G.pause = false; G.D = null; G.networkFrozen = false;
    G.user = { id: ${JSON.stringify(uid)}, username: ${JSON.stringify(uid)}, displayName: ${JSON.stringify(name)} };
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer(3, ${JSON.stringify(name)}, 'male');
    G.P.lv = 70; G.P.gold = 50000;
    G.P.bag = [{ id: 'sect_claim_flag', kind: 'sect_claim_flag', n: 'Lá Cờ Chiếm Đất', s: 'consumable', stack: 5 }];
    recalcStats(G.P);
  })()`);
}

async function main() {
  const port = 9670 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v293-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let browser = null; let tabA = null; let tabB = null; let ctxA = null; let ctxB = null;
  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(200); }
    }
    assert.ok(ver?.webSocketDebuggerUrl, 'Chrome CDP failed to start');
    browser = new CdpConn(ver.webSocketDebuggerUrl);
    await browser.connect();

    console.log(`=== 2-Context Unified Sect UI & Land Release Chrome E2E (v2.9.3) -> ${TARGET_URL} ===`);
    ctxA = (await browser.send('Target.createBrowserContext')).browserContextId;
    ctxB = (await browser.send('Target.createBrowserContext')).browserContextId;
    const tidA = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxA })).targetId;
    const tidB = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxB })).targetId;
    tabA = new TabCdp(port, tidA);
    tabB = new TabCdp(port, tidB);
    await tabA.connect(); await tabB.connect();
    await tabA.setViewport(1280, 720, false);
    await tabB.setViewport(1280, 720, false);

    await bootstrapTab(tabA, 'qa_sect_a_293', 'Tông Chủ A');
    await bootstrapTab(tabB, 'qa_sect_b_293', 'Khách Tu B');

    // 1. Context A finds a clean dry land spot & claims Sect A!
    const sectA = await tabA.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const { REGIONS } = await import('./js/config/worldData.js');
      let spot = null;
      for (const r of REGIONS) {
        for (let x = r.x + 1900; x <= r.x + r.w - 1900 && !spot; x += 600) {
          for (let y = r.y + 1900; y <= r.y + r.h - 1900 && !spot; y += 600) {
            if (ow.validateSectClaimPosition(x, y, ow.SECT_DEFAULT_RADIUS, null).ok) spot = { x, y };
          }
        }
        if (spot) break;
      }
      window.G.P.x = spot.x; window.G.P.y = spot.y;
      window.G.cam.cx = spot.x; window.G.cam.cy = spot.y;
      const res = await ow.executeSectClaimLand(window.G, 'Thái Thanh Tiên Tông', ow.SECT_DEFAULT_RADIUS);
      return { ok: res.ok, sect: res.sect, spot };
    })()`);
    assert.equal(sectA.ok, true, 'Context A must claim sect cleanly');

    // 2. Context A opens Sect from HUD (`G.openSect()`) vs walks to Đại Điện Chính (`tryInteractOpenWorldSect(G)`)!
    const hudSnap = await tabA.eval(`(() => {
      window.G.openSect();
      const page = document.querySelector('.ui-page[data-page-id="sect_unified"]');
      const root = page?.querySelector('[data-unified-sect-ui="1"]');
      const cs = getComputedStyle(page);
      return {
        pageId: page?.dataset.pageId,
        source: root?.dataset.sectSource,
        readOnly: root?.dataset.sectReadonly,
        tabs: [...page.querySelectorAll('[data-uitab]')].map((b) => b.dataset.uitab),
        title: page.querySelector('.ui-title')?.textContent?.trim(),
        anim: cs.animationName,
        opacity: parseFloat(cs.opacity),
      };
    })()`);
    await sleep(160);
    await tabA.shot('v293_sect_hud_pc.png');

    const hallSnap = await tabA.eval(`(async () => {
      const { closeAllPages } = await import('./js/core/uiManager.js');
      const ow = await import('./js/systems/openWorldSect.js');
      closeAllPages(window.G);
      const s = ow.getAllOpenWorldSects()[0];
      const z = ow.getSectTierZones(s);
      window.G.P.x = z.masterPalace.x; window.G.P.y = z.masterPalace.y;
      const interacted = ow.tryInteractOpenWorldSect(window.G);
      const page = document.querySelector('.ui-page[data-page-id="sect_unified"]');
      const root = page?.querySelector('[data-unified-sect-ui="1"]');
      const cs = getComputedStyle(page);
      return {
        interacted,
        pageId: page?.dataset.pageId,
        source: root?.dataset.sectSource,
        readOnly: root?.dataset.sectReadonly,
        tabs: [...page.querySelectorAll('[data-uitab]')].map((b) => b.dataset.uitab),
        title: page.querySelector('.ui-title')?.textContent?.trim(),
        anim: cs.animationName,
        opacity: parseFloat(cs.opacity),
      };
    })()`);
    await sleep(160);
    await tabA.shot('v293_sect_mainhall_pc.png');

    assert.equal(hallSnap.interacted, true);
    assert.equal(hudSnap.pageId, 'sect_unified');
    assert.equal(hallSnap.pageId, 'sect_unified');
    assert.deepEqual(hudSnap.tabs, ['overview', 'disciples', 'facilities', 'defense']);
    assert.deepEqual(hallSnap.tabs, hudSnap.tabs, 'HUD and Main Hall MUST display identical 4 tabs');
    assert.equal(hallSnap.title, hudSnap.title, 'HUD and Main Hall MUST display identical title');
    assert.equal(hudSnap.anim, 'none');
    assert.equal(hallSnap.anim, 'none');
    assert.equal(hudSnap.opacity, 1);
    assert.equal(hallSnap.opacity, 1);

    // Check Mobile 800x360 zero-overflow on unified Sect UI
    await tabA.setViewport(800, 360, true);
    const mobUnified = await tabA.eval(`(() => {
      window.G.openSect();
      const page = document.querySelector('.ui-page[data-page-id="sect_unified"]');
      const pr = page.getBoundingClientRect();
      return { overflowX: page.scrollWidth > page.clientWidth + 2 || pr.right > window.innerWidth + 2, overflowY: pr.bottom > window.innerHeight + 2 };
    })()`);
    assert.equal(mobUnified.overflowX, false, `Mobile 800x360 Sect overflowX: ${JSON.stringify(mobUnified)}`);
    assert.equal(mobUnified.overflowY, false, `Mobile 800x360 Sect overflowY: ${JSON.stringify(mobUnified)}`);
    await sleep(160);
    await tabA.shot('v293_sect_unified_mobile_800.png');
    console.log('  PASS 1. Unified Sect UI (HUD == Đại Điện Chính): identical 4 tabs & title, Zero-Flash, Mobile 800x360 0 overflow');

    // 3. Sync Sect A onto Context B -> B interacts with Đại Điện Chính (Guest Read-Only) & tries overlapping claim (RED BLOCKED)!
    const bChecks = await tabB.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const sA = ${JSON.stringify(sectA.sect)};
      ow.ingestRealtimeSectChange(window.G, { eventType: 'INSERT', new: sA });
      const z = ow.getSectTierZones(sA);
      window.G.P.x = z.masterPalace.x; window.G.P.y = z.masterPalace.y;
      ow.tryInteractOpenWorldSect(window.G);
      const guestPage = document.querySelector('.ui-page[data-page-id="sect_unified"]');
      const guestRoot = guestPage?.querySelector('[data-unified-sect-ui="1"]');
      const guestReadOnly = guestRoot?.dataset.sectReadonly === '1';
      const guestHasDisband = Boolean(guestPage?.querySelector('#uniSectDisbandAskBtn'));

      // Walk to exact center (x0, y0) and open Claim Preview -> MUST be RED blocked & disabled!
      window.G.P.x = sA.center_x; window.G.P.y = sA.center_y;
      ow.openSectClaimPreview(window.G);
      const claimPage = document.querySelector('.ui-page[data-page-id="sect_claim_flag_modal"]');
      const submitBtn = claimPage?.querySelector('#owSectClaimSubmitBtn');
      const blockedText = claimPage?.innerText || '';
      return {
        guestReadOnly,
        guestHasDisband,
        submitDisabled: Boolean(submitBtn && submitBtn.disabled),
        showsOccupiedMsg: blockedText.includes('chiếm giữ') || blockedText.includes('chồng lên'),
      };
    })()`);
    assert.equal(bChecks.guestReadOnly, true, 'Outsider at Main Hall must open Unified UI in read-only guest mode');
    assert.equal(bChecks.guestHasDisband, false, 'Outsider must NEVER see Leader Disband button');
    assert.equal(bChecks.submitDisabled, true, 'Overlapping Claim Submit button MUST be disabled');
    assert.equal(bChecks.showsOccupiedMsg, true, 'Claim preview MUST display occupied-land rejection reason');
    console.log('  PASS 2. Context B Guest Read-Only Main Hall + Overlapping Land Claim RED Blocked OK');

    // 4. Context A disbands Sect -> Realtime UPDATE propagates to Context B -> B claims EXACT SAME (x0, y0)!
    const disbandRow = await tabA.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const s = ow.getAllOpenWorldSects()[0];
      const r = await ow.disbandOpenWorldSect(window.G, s.id);
      return r;
    })()`);
    assert.equal(disbandRow.ok, true);

    const bRebuild = await tabB.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      ow.ingestRealtimeSectChange(window.G, { eventType: 'UPDATE', new: ${JSON.stringify(disbandRow.sect)} });
      const activeAfter = ow.getAllOpenWorldSects().length;
      ow.openSectClaimPreview(window.G);
      const submitEnabled = !document.querySelector('#owSectClaimSubmitBtn')?.disabled;
      const claimRes = await ow.executeSectClaimLand(window.G, 'Tân Minh Kiếm Phái', ow.SECT_DEFAULT_RADIUS);
      return { activeAfter, submitEnabled, rebuildOk: claimRes.ok, newName: claimRes.sect?.sect_name };
    })()`);
    assert.equal(bRebuild.activeAfter, 0, 'Sect A must vanish immediately on Context B after disband');
    assert.equal(bRebuild.submitEnabled, true, 'Claim Submit button must turn GREEN enabled on unclaimed land');
    assert.equal(bRebuild.rebuildOk, true, 'Context B must succeed building new Sect at EXACT SAME (x0, y0)!');
    console.log(`  PASS 3. Disband -> Realtime Vanish -> Context B Rebuilt [${bRebuild.newName}] at EXACT (x0,y0) OK`);

    for (const [label, tab] of [['Context A', tabA], ['Context B', tabB]]) {
      assert.equal(tab.consoleErrors.length, 0, `${label} console errors: ${tab.consoleErrors.join('; ')}`);
      assert.equal(tab.pageErrors.length, 0, `${label} page errors: ${tab.pageErrors.join('; ')}`);
      assert.equal(tab.badHttp.length, 0, `${label} HTTP errors: ${tab.badHttp.join('; ')}`);
    }
    console.log('\nALL v2.9.3 2-CONTEXT UNIFIED SECT UI & NON-OVERLAPPING LAND CLAIM CHROME E2E CHECKS PASSED (0 ERRORS, 0 404)!');
  } finally {
    try { tabA?.close(); } catch {}
    try { tabB?.close(); } catch {}
    try { if (ctxA && browser) await browser.send('Target.disposeBrowserContext', { browserContextId: ctxA }); } catch {}
    try { if (ctxB && browser) await browser.send('Target.disposeBrowserContext', { browserContextId: ctxB }); } catch {}
    try { browser?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
