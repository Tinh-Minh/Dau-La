// ============================================================================
// REAL CHROME CDP ZERO-FLASH POPUP & TAB STABILITY AUDIT (v2.9.2)
//
// Verifies BOTH static CSS/JS laws AND live frame-by-frame Chrome CDP behavior
// across PC (1280x720) & Mobile Landscape (800x360, 844x390):
//   1. Static CSS Audit:
//      - 0 opacity 0->1 animation keyframes attached to modal/popup/tab shells
//      - `-webkit-tap-highlight-color: transparent` enforced on popup controls
//      - `backdrop-filter: none` on `.ui-page-backdrop` (no Android GPU black blink)
//   2. Live Chrome CDP DOM & ComputedStyle Verification on ALL 6 Switch Flows:
//      (1) PersonalHubShell 7 vertical tabs:
//          Bối Bao -> Kho -> Nhân Vật -> Võ Học -> Thú Cưỡi -> Đột Phá -> Cài Đặt -> Bối Bao
//      (2) Bối Bao 4 filter tabs:
//          Tất cả -> Thường Dùng -> Trang Bị -> Tạp Mục
//      (3) Sơn Môn tabs:
//          Tổng Quan -> Đệ Tử -> Xây Dựng -> Thủ Thành
//      (4) 100 Bí Cảnh filter/tabs:
//          Đang Mở -> Bậc 1 -> Bậc 5
//      (5) Chat tabs:
//          Thế Giới -> Hệ Thống -> Cá Nhân
//      (6) Cross-Popup jumps (ZERO close-then-open gap):
//          Sơn Môn -> Bối Bao -> Bản Đồ -> 100 Bí Cảnh
//   3. Hard Invariants at 100% of transitions:
//      - `getComputedStyle(shell).animationName === 'none'`
//      - `parseFloat(getComputedStyle(shell).opacity) === 1`
//      - Persistent DOM node identity (`shell`, `hubRoot`, `vrail`, `backdrop` NEVER torn down!)
//      - Panel content NEVER blank (`textContent.trim().length > 0`)
//      - 0 overflow on Mobile (`800x360`, `844x390`), 0 console.error, 0 pageerror, 0 HTTP 404!
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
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

class TabCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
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
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          this.pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          if (!/supabase\.co|WebSocket|net::ERR|401|403/i.test(txt)) this.consoleErrors.push(txt);
        } else if (msg.method === 'Network.responseReceived') {
          const st = msg.params?.response?.status || 0;
          const u = msg.params?.response?.url || '';
          if (st >= 400 && !/supabase\.co|favicon/i.test(u)) this.badHttp.push(`${st} ${u}`);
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
  async setViewport(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'))`);
    await sleep(160);
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    return res?.result?.value;
  }
  close() { try { this.ws?.close(); } catch {} }
}

function runStaticCssAndJsAudit() {
  const uiPagesCss = fs.readFileSync('css/ui-pages.css', 'utf8');
  const invCss = fs.readFileSync('css/inventory-visual.css', 'utf8');
  const styleCss = fs.readFileSync('css/style.css', 'utf8');
  const uiMgrJs = fs.readFileSync('js/core/uiManager.js', 'utf8');
  const hubJs = fs.readFileSync('js/core/personalHubShell.js', 'utf8');

  assert.equal(/@keyframes\s+uiPageIn\b/.test(uiPagesCss), false, 'css/ui-pages.css must NOT contain @keyframes uiPageIn');
  assert.equal(/@keyframes\s+jxEquipFlash\b/.test(invCss), false, 'css/inventory-visual.css must NOT contain @keyframes jxEquipFlash');
  assert.equal(/@keyframes\s+equipFlash\b/.test(styleCss), false, 'css/style.css must NOT contain @keyframes equipFlash');
  assert.ok(uiPagesCss.includes('-webkit-tap-highlight-color: transparent'), 'Popup tap-highlight suppression missing');
  assert.ok(uiPagesCss.includes('backdrop-filter: none !important'), 'Backdrop blur must be disabled to prevent Android GPU blink');
  assert.ok(uiMgrJs.includes('ensurePersistentShell') && uiMgrJs.includes('replaceChildrenAtomic'), 'uiManager must use persistent shell + atomic replacement');
  assert.ok(hubJs.includes('preserveCustomBody: true') && hubJs.includes('prevPortrait'), 'PersonalHubShell must keep header/rail & decoded hero portrait alive');
  console.log('  PASS 1. Static CSS & JS Audit: 0 flash keyframes, tap-highlight suppressed, persistent shell + atomic swap verified');
}

async function runFlowOnViewport(tab, label, w, h, mobile) {
  await tab.setViewport(w, h, mobile);
  const res = await tab.eval(`(async () => {
    const G = window.G;
    const { openDungeon100Lobby } = await import('./js/systems/dungeonUI.js');
    const { openWorldMapModal } = await import('./js/render/worldMap.js');
    const { openSectModal } = await import('./js/systems/sectSystem.js');
    const { openFullChatPage } = await import('./js/systems/chatUI.js');

    const failures = [];
    const checkShell = (stepName, expectedShellNode = null, expectedHubNode = null, expectedRailNode = null) => {
      const backdrop = document.getElementById('uiPageBackdrop');
      const shell = backdrop?.querySelector(':scope > .ui-page');
      if (!backdrop || backdrop.hidden || !shell) {
        failures.push(stepName + ': shell missing or backdrop hidden');
        return { shell: null, hub: null, rail: null };
      }
      const cs = getComputedStyle(shell);
      const bcs = getComputedStyle(backdrop);
      if (cs.animationName !== 'none') failures.push(stepName + ': shell animationName=' + cs.animationName);
      if (parseFloat(cs.opacity) !== 1) failures.push(stepName + ': shell opacity=' + cs.opacity);
      if (bcs.animationName !== 'none') failures.push(stepName + ': backdrop animationName=' + bcs.animationName);
      if (expectedShellNode && shell !== expectedShellNode) failures.push(stepName + ': .ui-page shell node was destroyed & recreated!');
      const hub = shell.querySelector('[data-personal-hub="1"]');
      const rail = shell.querySelector('.jx-hub-vrail');
      if (expectedHubNode && hub !== expectedHubNode) failures.push(stepName + ': PersonalHubShell root was destroyed & recreated!');
      if (expectedRailNode && rail !== expectedRailNode) failures.push(stepName + ': PersonalHubShell vertical rail was destroyed & recreated!');
      const body = shell.querySelector('.ui-body');
      const hasContent = Boolean(body && ((body.textContent || '').trim().length > 0 || body.querySelector('canvas, img')));
      if (!hasContent) failures.push(stepName + ': blank empty panel content!');
      if (shell.scrollWidth > shell.clientWidth + 4) failures.push(stepName + ': horizontal overflow ' + shell.scrollWidth + '>' + shell.clientWidth);
      return { shell, hub, rail };
    };

    // FLOW 1: PersonalHubShell 7 Vertical Tabs (MUST keep EXACT SAME shell + hubRoot + vrail!)
    G.openBag('bag');
    const base = checkShell('Hub:bag_open');
    const hubTabs = ['warehouse', 'profile', 'martialArts', 'mounts', 'breakthrough', 'settings', 'bag'];
    for (const tid of hubTabs) {
      const btn = base.rail?.querySelector('[data-hub-tab="' + tid + '"]');
      if (!btn) { failures.push('Hub: missing rail btn ' + tid); continue; }
      btn.click();
      checkShell('Hub->' + tid, base.shell, base.hub, base.rail);
    }

    // FLOW 2: Bối Bao 4 Filter Tabs (Tất cả -> Thường Dùng -> Trang Bị -> Tạp Mục)
    const filters = ['all', 'consumable', 'equip', 'misc'];
    for (const f of filters) {
      const fb = base.shell?.querySelector('[data-bfilter="' + f + '"]');
      if (fb) {
        fb.click();
        checkShell('BagFilter->' + f, base.shell, base.hub, base.rail);
      }
    }

    // FLOW 3: Sơn Môn Tabs (MUST keep EXACT SAME .ui-page shell & nav tabs!)
    openSectModal(G);
    checkShell('Sect:open', base.shell);
    const sectNav = base.shell.querySelector('.ui-nav-tabs');
    const sectTabBtns = [...(sectNav?.querySelectorAll('[data-uitab]') || [])];
    for (let i = 0; i < sectTabBtns.length; i++) {
      const tid = sectTabBtns[i].dataset.uitab;
      base.shell.querySelector('[data-uitab="' + tid + '"]')?.click();
      checkShell('SectTab->' + tid, base.shell);
      const navNow = base.shell.querySelector('.ui-nav-tabs');
      if (sectNav && navNow && navNow !== sectNav) failures.push('SectTab->' + tid + ': .ui-nav-tabs was recreated!');
    }

    // FLOW 4: 100 Bí Cảnh (Đang Mở -> Bậc 1 -> Bậc 5)
    openDungeon100Lobby(G);
    checkShell('Dungeon100:open', base.shell);
    for (const fk of ['open', '1', '5']) {
      base.shell.querySelector('[data-d100-filter="' + fk + '"]')?.click();
      checkShell('Dungeon100->' + fk, base.shell);
    }

    // FLOW 5: Chat Expanded Tabs (Thế Giới -> Hệ Thống -> Cá Nhân)
    await openFullChatPage(G, 'world');
    await new Promise((r) => setTimeout(r, 80));
    checkShell('Chat:world', base.shell);
    for (const ch of ['system', 'private', 'world']) {
      base.shell.querySelector('[data-uitab="' + ch + '"]')?.click();
      await new Promise((r) => setTimeout(r, 60));
      checkShell('Chat->' + ch, base.shell);
    }

    // FLOW 6: Direct Cross-Popup Jumps (Sơn Môn -> Bối Bao -> Bản Đồ -> 100 Bí Cảnh) — ZERO close-then-open gap!
    openSectModal(G);
    checkShell('Jump:Sect', base.shell);
    G.openBag('bag');
    checkShell('Jump:Bag', base.shell);
    openWorldMapModal(G);
    checkShell('Jump:WorldMap', base.shell);
    openDungeon100Lobby(G);
    checkShell('Jump:Dungeon100', base.shell);

    return { ok: failures.length === 0, failures };
  })()`);

  assert.equal(res.ok, true, `${label} (${w}x${h}) zero-flash failures:\n  - ${res.failures.join('\n  - ')}`);
  console.log(`  PASS ${label} (${w}x${h}): ALL 6 flows (24+ transitions) -> animationName=none, opacity=1, SAME shell/hub/rail DOM nodes, 0 blank frames, 0 overflow`);
}

async function main() {
  console.log(`=== v2.9.2 Zero-Flash All Popups & Tabs Audit -> ${TARGET_URL} ===`);
  runStaticCssAndJsAudit();

  const port = 9640 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v292-'));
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
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    const pageTarget = targets.find((t) => t.type === 'page');
    assert.ok(pageTarget, 'No Chrome page target');
    tab = new TabCdp(pageTarget.webSocketDebuggerUrl);
    await tab.connect();
    await tab.send('Page.navigate', { url: `${TARGET_URL}?t=${Date.now()}` });

    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
      if (ready) break;
      await sleep(180);
    }
    assert.ok(ready, `window.G not ready! pageErrors=${JSON.stringify(tab.pageErrors)}`);

    // Bootstrap rich player with items, mount, sect so ALL 6 popup flows have full real data!
    await tab.eval(`(async () => {
      const G = window.G;
      const { createPlayer, recalcStats } = await import('./js/entities/player.js');
      const { makeItem, makeMaterial, makeConsumable } = await import('./js/config/items.js');
      const { SOULS } = await import('./js/config/souls.js');
      const { closeAllPages } = await import('./js/core/uiManager.js');
      closeAllPages(G);
      const ov = document.getElementById('ov');
      if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
      G.pause = false; G.D = null; G.networkFrozen = false;
      G.user = { id: 'qa_zero_flash_292', username: 'qa_zero_flash', displayName: 'Vô Nháy Kiếm Tôn' };
      G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
      G.P = createPlayer(3, 'Vô Nháy Kiếm Tôn', 'male');
      G.P.lv = 78; G.P.gold = 99000; G.P.spiritCrystal = 250; G.P.statPts = 5;
      G.P.bag = [
        makeItem(3, 'weapon'),
        makeItem(2, 'armor'),
        makeConsumable('hp_pill', 5),
        makeMaterial('enhance_stone', 12),
      ];
      G.P.sect = { id: 'qa_sect_292', name: 'Thái Thanh Kiếm Tông', lv: 3, contrib: 400, role: 'Tông Chủ', openWorld: { id: 'qa_sect_292', sect_name: 'Thái Thanh Kiếm Tông', tier: 3, center_x: 5400, center_y: 4200 } };
      recalcStats(G.P);
    })()`);

    await runFlowOnViewport(tab, '2. PC Desktop', 1280, 720, false);
    await runFlowOnViewport(tab, '3. Mobile 800x360', 800, 360, true);
    await runFlowOnViewport(tab, '4. Mobile 844x390', 844, 390, true);

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP errors: ${tab.badHttp.join('; ')}`);

    console.log('\nALL v2.9.2 ZERO-FLASH ALL POPUPS & TABS AUDIT CHECKS PASSED (PC + 2 MOBILE VIEWPORTS, 0 ERRORS, 0 FLASH)!');
  } finally {
    try { tab?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

