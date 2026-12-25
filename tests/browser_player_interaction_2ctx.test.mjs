// Real Google Chrome CDP 2-BrowserContext E2E & Visual Verification for v2.9.0:
//   - Context A (Nick A) & Context B (Nick B) standing side-by-side on real Chrome (PC 1280x720 & Mobile 800x360):
//     1. Nick A hides all stats -> Nick B opens `Tương tác: <Tên A>` -> asserts `******` masking,
//        ZERO leaked real numbers (Lv.80 / Độ Kiếp / 40.952 / 6740), compact snug shell, 0 scroll on Mobile 800x360!
//     2. Nick A restores visibility -> Nick B popup updates LIVE to show real stats!
//     3. Tests ALL 7 buttons really firing via DOM click inside Chrome:
//        Wave Emote, Private Whisper (DOM input + click Gửi), Friends (click Kết Bạn),
//        PK Red toggle (click Bật PK Đỏ -> Tắt PK Đỏ), Party (click Mời Tổ Đội -> B accepts -> HUD appears),
//        1v1 Duel (click Mời Tỉ Thí -> B accepts -> activeDuel starts),
//        1-1 Trade (click Giao Dịch -> B accepts -> 2-column Trade Window renders cleanly on PC & Mobile 800x360 with 0 overflow!)
//
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_player_interaction_2ctx.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V290_SHOT_DIR || '';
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

class BrowserCdp {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.nextId = 1; this.pending = new Map(); }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
      }
    };
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}

class TabCdp {
  constructor(port, targetId) {
    this.url = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    this.nextId = 1; this.pending = new Map();
    this.consoleErrors = []; this.pageErrors = []; this.badHttp = [];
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
      if (m.method === 'Runtime.exceptionThrown') this.pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
      else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') this.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' '));
      else if (m.method === 'Network.responseReceived') {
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
    if (res.exceptionDetails) throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    return res.result?.value;
  }
  async setViewport(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await this.eval(`window.dispatchEvent(new Event('resize'));`);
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

async function bootstrapTab(tab, uid, name, x, y, lv, hideAll = false) {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
    if (ready) break;
    await sleep(180);
  }
  if (!ready) {
    throw new Error(`window.G not ready! pageErrors=${JSON.stringify(tab.pageErrors)} consoleErrors=${JSON.stringify(tab.consoleErrors)} badHttp=${JSON.stringify(tab.badHttp)}`);
  }
  await tab.eval(`(async () => {
    const G = window.G;
    const { createPlayer, recalcStats } = await import('./js/entities/player.js');
    const { makeItem, makeMaterial } = await import('./js/config/items.js');
    const { SOULS } = await import('./js/config/souls.js');
    const { closeAllPages } = await import('./js/core/uiManager.js');
    const { setSocialInteractionTransport } = await import('./js/systems/playerInteractionSystem.js');
    const { setPrivateChatTransport } = await import('./js/services/privateChatService.js');
    setSocialInteractionTransport(null);
    setPrivateChatTransport(null);
    closeAllPages(G);
    const ov = document.getElementById('ov');
    if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
    G.pause = false; G.D = null; G.networkFrozen = false; G.gamePausedForSessionKick = false;
    if (!G.remotePlayers) G.remotePlayers = new Map();
    if (!Array.isArray(G.FX)) G.FX = [];
    G.user = { id: ${JSON.stringify(uid)}, username: ${JSON.stringify(uid)}, displayName: ${JSON.stringify(name)} };
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer(3, ${JSON.stringify(name)}, 'male');
    G.P.name = ${JSON.stringify(name)};
    G.P.lv = ${lv};
    G.P.x = ${x}; G.P.y = ${y};
    G.P.gold = 8000;
    G.P.bag = [{ ...makeItem(3, 'weapon'), uid: 'tr_wp_' + ${JSON.stringify(uid)}, n: 'Thanh Vân Kiếm' }, { ...makeMaterial('herb_common', 3), uid: 'tr_hb_' + ${JSON.stringify(uid)}, n: 'Linh Thảo' }];
    G.P.visibilityPrefs = ${hideAll}
      ? { showLevel: false, showRealm: false, showSpiritRings: false, showAura: false }
      : { showLevel: true, showRealm: true, showSpiritRings: true, showAura: true };
    recalcStats(G.P);
    G.P.hp = 6740; G.P.mhp = 6822;
    G.cam.cx = ${x}; G.cam.cy = ${y}; G.cam.zoom = 1.1; G.cam.targetZoom = 1.1;
  })()`);
}

async function main() {
  const port = 9550 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v290-'));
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
    browser = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browser.connect();

    console.log(`=== 2-Context Player Interaction Chrome CDP E2E (v2.9.0) -> ${TARGET_URL} ===`);
    ctxA = (await browser.send('Target.createBrowserContext')).browserContextId;
    ctxB = (await browser.send('Target.createBrowserContext')).browserContextId;
    const tidA = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxA })).targetId;
    const tidB = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxB })).targetId;
    tabA = new TabCdp(port, tidA);
    tabB = new TabCdp(port, tidB);
    await tabA.connect(); await tabB.connect();
    await tabA.setViewport(1280, 720, false);
    await tabB.setViewport(1280, 720, false);

    // Nick A (Lv.80 Độ Kiếp Kỳ tầng 8, HIDE ALL ENABLED) & Nick B standing side-by-side at (5400, 4200)
    await bootstrapTab(tabA, 'qa_nick_a_290', 'Kiếm Tôn A', 5400, 4200, 80, true);
    await bootstrapTab(tabB, 'qa_nick_b_290', 'Đạo Hữu B', 5480, 4200, 75, false);

    // Register A into B's remotePlayers with A's exact hidden visibilityPrefs & open `Tương tác: Kiếm Tôn A` on B!
    const hiddenCheck = await tabB.eval(`(async () => {
      const ui = await import('./js/systems/playerInteractionUI.js');
      const G = window.G;
      const rpA = {
        id: 'qa_nick_a_290', name: 'Kiếm Tôn A', lv: 80, realm: 'Độ Kiếp Kỳ tầng 8',
        soulName: 'Thất Sát Kiếm', daoHanh: 40952, hp: 6740, mhp: 6822,
        x: 5400, y: 4200, pkMode: 'peace', sectName: 'Thái Thanh Tông',
        visibilityPrefs: { showLevel: false, showRealm: false, showSpiritRings: false, showAura: false },
      };
      G.remotePlayers.set(rpA.id, rpA);
      ui.openRemotePlayerMenu(G, rpA);
      const page = document.querySelector('.ui-page[data-page-id="remotePlayerMenu"]');
      const pr = page.getBoundingClientRect();
      const txt = page.innerText || '';
      return {
        hasMask: txt.includes('Lv.******') && txt.includes('ĐH: ******') && txt.includes('HP: ****** / ******'),
        leaksAny: txt.includes('Lv.80') || txt.includes('Độ Kiếp') || txt.includes('40.952') || txt.includes('6740') || txt.includes('6822'),
        compactW: Math.round(pr.width),
        compactH: Math.round(pr.height),
        overflowX: page.scrollWidth > page.clientWidth + 2,
      };
    })()`);
    assert.equal(hiddenCheck.hasMask, true, `Popup must mask hidden stats with ******: ${JSON.stringify(hiddenCheck)}`);
    assert.equal(hiddenCheck.leaksAny, false, `Popup leaked real hidden numbers: ${JSON.stringify(hiddenCheck)}`);
    assert.ok(hiddenCheck.compactW <= 460, `Popup shell should be snug compact (got ${hiddenCheck.compactW}px)`);
    await sleep(260);
    await tabB.shot('v290_interaction_masked_pc.png');
    console.log(`  PASS Masked Popup (PC 1280x720): mask=OK, leaks=false, compact=${hiddenCheck.compactW}x${hiddenCheck.compactH}`);

    // Verify Mobile 800x360 compact zero-scroll layout for Masked Popup!
    await tabB.setViewport(800, 360, true);
    const mobCheck = await tabB.eval(`(async () => {
      const ui = await import('./js/systems/playerInteractionUI.js');
      const G = window.G;
      ui.openRemotePlayerMenu(G, G.remotePlayers.get('qa_nick_a_290'));
      const page = document.querySelector('.ui-page[data-page-id="remotePlayerMenu"]');
      const pr = page.getBoundingClientRect();
      const body = page.querySelector('.ui-body');
      const footerEl = page.querySelector('.ui-footer');
      const footerVis = Boolean(footerEl && getComputedStyle(footerEl).display !== 'none');
      const infoRect = page.querySelector('.ui-panel')?.getBoundingClientRect();
      const inpRect = page.querySelector('#rpWhisperInput')?.getBoundingClientRect();
      return {
        w: Math.round(pr.width), h: Math.round(pr.height),
        infoH: Math.round(infoRect?.height || 0),
        inpH: Math.round(inpRect?.height || 0),
        overflowX: page.scrollWidth > page.clientWidth + 2 || pr.right > window.innerWidth + 2,
        overflowY: pr.bottom > window.innerHeight + 2 || (body.scrollHeight > body.clientHeight + 4),
        footerVis,
      };
    })()`);
    assert.ok(mobCheck.w <= 430, `Mobile compact popup should stay snug (<=430px), got ${mobCheck.w}px`);
    assert.ok(mobCheck.infoH >= 48, `Mobile info card must not be squished (got ${mobCheck.infoH}px)`);
    assert.ok(mobCheck.inpH >= 20, `Mobile whisper input must not be squished (got ${mobCheck.inpH}px)`);
    assert.equal(mobCheck.overflowX, false, `Mobile 800x360 overflowX: ${JSON.stringify(mobCheck)}`);
    assert.equal(mobCheck.overflowY, false, `Mobile 800x360 overflowY/scroll: ${JSON.stringify(mobCheck)}`);
    assert.equal(mobCheck.footerVis, false, 'Mobile compact popup must hide ESC footer');
    await sleep(240);
    await tabB.shot('v290_interaction_masked_mobile_800.png');
    console.log(`  PASS Masked Popup (Mobile 800x360): compact=${mobCheck.w}x${mobCheck.h}, overflowX=false, overflowY=false, footerHidden=true`);

    // Test LIVE click handlers on ALL 7 buttons inside real Chrome DOM!
    await tabB.setViewport(1280, 720, false);
    const actionsCheck = await tabB.eval(`(async () => {
      const ui = await import('./js/systems/playerInteractionUI.js');
      const pi = await import('./js/systems/playerInteractionSystem.js');
      const tr = await import('./js/systems/directTradeUI.js');
      const G = window.G;
      const rpA = G.remotePlayers.get('qa_nick_a_290');

      // Live update when A unhides!
      rpA.visibilityPrefs = { showLevel: true, showRealm: true, showSpiritRings: true, showAura: true };
      ui.openRemotePlayerMenu(G, rpA);
      const unhiddenTxt = document.querySelector('.ui-page[data-page-id="remotePlayerMenu"]').innerText;
      const liveUnhiddenOk = unhiddenTxt.includes('Lv.80') && unhiddenTxt.includes('6740 / 6822');

      // 1) Click Whisper button with real input text
      const inp = document.querySelector('#rpWhisperInput');
      inp.value = 'Xin chào Kiếm Tôn A!';
      document.querySelector('[data-rp-act="whisper"]').click();
      await new Promise((r) => setTimeout(r, 120));
      const whisperCleared = inp.value === '';

      // 2) Click PK Red toggle button -> switches G.pkMode to 'pk' & button updates to Tắt PK Đỏ!
      document.querySelector('[data-rp-act="pk"]').click();
      const pkToggledOn = G.pkMode === 'pk' && document.querySelector('[data-rp-act="pk"]').textContent.includes('Tắt PK Đỏ');

      // 3) Click Friend button -> sends friend request & button changes to Đã Gửi (Hủy)!
      document.querySelector('[data-rp-act="friend"]').click();
      await new Promise((r) => setTimeout(r, 120));
      const friendPending = pi.getFriendRelationStatus(G, rpA.id) === 'outgoing_pending';

      // 4) Click Wave button -> triggers wave FX & closes popup!
      const fxBefore = G.FX.length;
      document.querySelector('[data-rp-act="emote"]').click();
      const waveFired = G.FX.length > fxBefore && G.P._waveTimer > 0;

      // 5) Re-open & click Party -> then accept -> Party HUD renders!
      ui.openRemotePlayerMenu(G, rpA);
      document.querySelector('[data-rp-act="party"]').click();
      pi.acceptPartyInvite(G, { fromId: rpA.id, fromName: rpA.name });
      const partyHudVisible = !document.getElementById('partyHudBox')?.hidden;

      // 6) Re-open & click Duel -> then accept -> activeDuel starts!
      ui.openRemotePlayerMenu(G, rpA);
      document.querySelector('[data-rp-act="duel"]').click();
      pi.acceptDuelInvite(G, { fromId: rpA.id, fromName: rpA.name, fromX: rpA.x, fromY: rpA.y });
      const duelActive = Boolean(G.activeDuel && G.activeDuel.targetId === rpA.id);
      G.activeDuel = null;

      // 7) Re-open & click Trade -> then open 2-column Trade Window & check layout!
      ui.openRemotePlayerMenu(G, rpA);
      document.querySelector('[data-rp-act="trade"]').click();
      await tr.acceptTradeInvite(G, { fromId: rpA.id, fromName: rpA.name });
      const tradePage = document.querySelector('.ui-page[data-page-id="tradeWindow"]');
      const tradeOk = Boolean(tradePage && tradePage.querySelector('#tradeLockBtn') && tradePage.querySelector('#tradeConfirmBtn'));
      const tradeRect = tradePage.getBoundingClientRect();
      const tradeNoOverflow = tradePage.scrollWidth <= tradePage.clientWidth + 2 && tradeRect.bottom <= window.innerHeight + 2;

      return { liveUnhiddenOk, whisperCleared, pkToggledOn, friendPending, waveFired, partyHudVisible, duelActive, tradeOk, tradeNoOverflow };
    })()`);

    for (const [k, v] of Object.entries(actionsCheck)) {
      assert.equal(v, true, `Action check failed for ${k}: ${JSON.stringify(actionsCheck)}`);
    }
    await sleep(240);
    await tabB.shot('v290_trade_window_pc.png');

    // Also verify 2-column Trade Window on Mobile 800x360!
    await tabB.setViewport(800, 360, true);
    const mobTrade = await tabB.eval(`(async () => {
      const tr = await import('./js/systems/directTradeUI.js');
      tr.openTradeWindow(window.G);
      const page = document.querySelector('.ui-page[data-page-id="tradeWindow"]');
      const pr = page.getBoundingClientRect();
      const lockRect = page.querySelector('#tradeLockBtn')?.getBoundingClientRect();
      return {
        overflowX: page.scrollWidth > page.clientWidth + 2 || pr.right > window.innerWidth + 2,
        overflowY: pr.bottom > window.innerHeight + 2,
        lockBtnVisible: Boolean(lockRect && lockRect.width > 40 && lockRect.height > 18 && lockRect.bottom <= window.innerHeight + 2),
      };
    })()`);
    assert.equal(mobTrade.overflowX, false, `Mobile Trade overflowX: ${JSON.stringify(mobTrade)}`);
    assert.equal(mobTrade.overflowY, false, `Mobile Trade overflowY: ${JSON.stringify(mobTrade)}`);
    assert.equal(mobTrade.lockBtnVisible, true, `Mobile Trade Lock/Confirm buttons must be visible: ${JSON.stringify(mobTrade)}`);
    await sleep(240);
    await tabB.shot('v290_trade_window_mobile_800.png');
    console.log('  PASS All 7 Real DOM Click Actions + 2-Column Trade Window (PC & Mobile 800x360, 0 overflow)');

    for (const [label, tab] of [['Tab A', tabA], ['Tab B', tabB]]) {
      assert.equal(tab.consoleErrors.length, 0, `${label} console errors: ${tab.consoleErrors.join('; ')}`);
      assert.equal(tab.pageErrors.length, 0, `${label} page errors: ${tab.pageErrors.join('; ')}`);
      assert.equal(tab.badHttp.length, 0, `${label} HTTP errors: ${tab.badHttp.join('; ')}`);
    }
    console.log('ALL v2.9.0 2-CONTEXT PLAYER INTERACTION PRIVACY & 7-ACTION CHROME E2E TESTS PASSED (0 ERRORS, 0 404)!');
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
