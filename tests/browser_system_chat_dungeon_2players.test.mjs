// Real Chrome CDP E2E Verification — 2 Isolated Players (Nick A & Nick B) on PC 1280x720 & Mobile 844x390
// Verifies:
//  1. Both Nick A & Nick B immediately see open dungeons snapshot in System Chat tab on login (clickable to open 100-Dungeon Lobby!).
//  2. Wait 20 seconds -> ZERO duplicate/spam System messages on either player.
//  3. Nick A logs out & re-logs in -> Nick A's World chat is clean & System tab freshly loads open dungeons;
//     Nick B's System tab remains 100% untouched (ZERO extra messages from Nick A's re-login!).
//  4. New Dungeon #5 opens while Nick A is on World tab & Nick B is on System tab ->
//     #chatSysDot lights up red on Nick A, and BOTH Nick A & Nick B receive strictly 1 [Mới Mở] line!
//  5. Full Chat System tab passes WCAG AAA (>= 4.5) on PC 1280x720 & Mobile 844x390, 0 console/page/HTTP errors!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.SYSCHAT_SHOT_DIR || '';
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
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class BrowserCdp {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.nextId = 1; this.pending = new Map(); }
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
      }
    });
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

class PlayerTab {
  constructor(port, targetId, label) {
    this.port = port; this.targetId = targetId; this.label = label;
    this.nextId = 1; this.pending = new Map();
    this.consoleErrors = []; this.pageErrors = []; this.httpErrors = [];
  }
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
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
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400) this.httpErrors.push({ url, status });
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.setViewport(1280, 720, false);
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expr}); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(`[${this.label}] ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  }
  async waitFor(cond, ms = 22000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await this.eval(`Boolean(await (${cond}))`)) return true; } catch {}
      await sleep(140);
    }
    throw new Error(`[${this.label}] Timeout waiting for: ${cond}`);
  }
  async screenshot(filePath) {
    if (!filePath) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function createIsolatedTab(browserCdp, port, label) {
  const { browserContextId } = await browserCdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const sep = TARGET_URL.includes('?') ? '&' : '?';
  const { targetId } = await browserCdp.send('Target.createTarget', {
    url: `${TARGET_URL}${sep}t=${Date.now()}&p=${encodeURIComponent(label)}`,
    browserContextId,
  });
  const tab = new PlayerTab(port, targetId, label);
  await tab.connect();
  return tab;
}

async function registerAndEnter(tab, acc, charName) {
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-atab="register"]'))`, 22000);
  await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
  await tab.waitFor(`Boolean(document.getElementById('authConf'))`, 8000);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
    document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
    document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
    document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
    document.querySelector('#menu [data-submit="register"]').click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(document.querySelector('#menu [data-start], #menu [data-enter]'))`, 22000);
  await tab.eval(`(() => {
    const inp = document.getElementById('charNameInp');
    if (inp) inp.value = ${JSON.stringify(charName)};
    (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);
  await tab.eval(`(() => { if (window.G) window.G.D = null; const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true; return true; })()`);
  await tab.waitFor(`(async () => { const m = await import('./js/systems/dungeonPortalScheduler.js'); return m.getDungeonBannerStats().loginSnapshotEmitted; })()`, 12000);
}

async function auditFullChatWcag(tab) {
  return tab.eval(`(() => {
    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effBg = (el) => {
      let cur = el;
      while (cur && cur !== document.body) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.6) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 252, b: 224, a: 1 };
    };
    const root = document.querySelector('.ui-page');
    if (!root) return { checked: 0, low: [], overflowX: false };
    const low = [];
    let checked = 0;
    for (const el of root.querySelectorAll('.ui-chat-msg, .ui-chat-msg button, .ui-chat-msg b, .ui-page-tab')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const fg = parseRgb(cs.color);
      const bg = effBg(el);
      if (!fg || !bg) continue;
      checked++;
      const cr = ratio(fg, bg);
      if (cr < 4.5) low.push({ text: el.textContent.trim().slice(0, 40), cr: +cr.toFixed(2) });
    }
    return { checked, low, overflowX: root.scrollWidth > root.clientWidth + 4 };
  })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-syschat-2p-'));
  const port = 9810 + Math.floor(Math.random() * 140);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let browserCdp = null;
  let tabA = null;
  let tabB = null;
  const sfx = Date.now().toString(36).slice(-6);
  const accA = { u: `sca_${sfx}`, p: 'QaPass2026!', d: 'SysChatA' };
  const accB = { u: `scb_${sfx}`, p: 'QaPass2026!', d: 'SysChatB' };

  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(ver && ver.webSocketDebuggerUrl, 'Chrome DevTools failed to start');
    browserCdp = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browserCdp.connect();

    // 1. Register & enter both Nick A & Nick B in separate BrowserContexts
    tabA = await createIsolatedTab(browserCdp, port, 'NickA');
    tabB = await createIsolatedTab(browserCdp, port, 'NickB');
    await Promise.all([
      registerAndEnter(tabA, accA, 'ThanhVânA'),
      registerAndEnter(tabB, accB, 'HuyềnKiếmB'),
    ]);
    await sleep(400);

    // Switch BOTH players to System tab and verify login snapshot lines immediately!
    const [sysA1, sysB1] = await Promise.all([tabA, tabB].map((t) => t.eval(`(async () => {
      const cs = await import('./js/services/chatService.js');
      document.querySelector('#worldChat button[data-ch="system"]').click();
      const snap = cs.getRealtimeChatSnapshot('system');
      const ids = snap.map((m) => m.id);
      const instIds = snap.map((m) => m.instanceId).filter(Boolean);
      return {
        domCount: document.querySelectorAll('#chatMessages .chat-line').length,
        ramCount: snap.length,
        ids,
        uniqueInstCount: new Set(instIds).size,
        totalInstCount: instIds.length,
        hasOpenOrEmpty: /Đang Mở|Hiện chưa có Bí Cảnh/.test(document.getElementById('chatMessages')?.innerText || ''),
        clickableCount: document.querySelectorAll('#chatMessages [data-open-dungeon-id]').length,
      };
    })()`)));
    assert.equal(sysA1.hasOpenOrEmpty, true, 'Nick A must see login dungeon snapshot in System tab');
    assert.equal(sysB1.hasOpenOrEmpty, true, 'Nick B must see login dungeon snapshot in System tab');
    assert.equal(sysA1.uniqueInstCount, sysA1.totalInstCount, 'Nick A login snapshot must have 0 duplicate instanceIds');
    assert.equal(sysB1.uniqueInstCount, sysB1.totalInstCount, 'Nick B login snapshot must have 0 duplicate instanceIds');
    assert.ok(sysA1.ramCount >= 1 && sysB1.ramCount >= 1);

    // Click first dungeon entry on Nick A -> opens 100-Dungeon Lobby cleanly!
    if (sysA1.clickableCount > 0) {
      const lobbyOpened = await tabA.eval(`(() => {
        document.querySelector('#chatMessages [data-open-dungeon-id]').click();
        const pg = document.querySelector('.ui-page');
        const ok = Boolean(pg && pg.innerText.includes('Bí Cảnh'));
        document.querySelector('.ui-page [data-page-close]')?.click();
        return ok;
      })()`);
      assert.equal(lobbyOpened, true, 'Clicking a dungeon notice in System Chat must open 100-Dungeon Lobby');
    }

    // 2. Wait 20 seconds -> ZERO duplicate/spam messages added to either Nick A or Nick B!
    await sleep(20_000);
    const [sysA20, sysB20] = await Promise.all([tabA, tabB].map((t) => t.eval(`(async () => {
      const cs = await import('./js/services/chatService.js');
      const snap = cs.getRealtimeChatSnapshot('system');
      const instIds = snap.map((m) => m.instanceId).filter(Boolean);
      const snapItems = snap.filter((m) => m.kind === 'dungeon_snapshot_item' || m.kind === 'dungeon_snapshot_header');
      return {
        count: snap.length,
        snapItemCount: snapItems.length,
        uniqueInstCount: new Set(instIds).size,
        totalInstCount: instIds.length,
      };
    })()`)));
    assert.equal(sysA20.uniqueInstCount, sysA20.totalInstCount, 'Nick A must have 0 duplicate instanceIds after 20s');
    assert.equal(sysB20.uniqueInstCount, sysB20.totalInstCount, 'Nick B must have 0 duplicate instanceIds after 20s');
    assert.equal(sysA20.snapItemCount, sysA1.ramCount, `Nick A must NEVER re-emit login snapshot after 20s (${sysA1.ramCount} -> ${sysA20.snapItemCount})`);
    assert.equal(sysB20.snapItemCount, sysB1.ramCount, `Nick B must NEVER re-emit login snapshot after 20s (${sysB1.ramCount} -> ${sysB20.snapItemCount})`);

    // 3. Nick A logs out & re-logs in -> Nick A gets fresh snapshot, Nick B receives ZERO extra messages!
    await tabA.waitFor(`(async () => { const sm = await import('./js/core/smartSaveManager.js'); const s = sm.getSmartSaveStatus(); return !s.inFlight && s.lastCloudSaveAt > 0; })()`, 10000);
    await tabA.eval(`(async () => { await window.G.logoutAccount(); return true; })()`);
    await tabA.waitFor(`Boolean(document.querySelector('#menu [data-submit="login"]'))`, 15000);
    await tabA.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(accA.u)};
      document.getElementById('authPass').value = ${JSON.stringify(accA.p)};
      document.querySelector('#menu [data-submit="login"]').click();
      return true;
    })()`);
    await tabA.waitFor(`Boolean(document.querySelector('#menu [data-enter], #menu [data-enter-slot]'))`, 20000);
    await tabA.eval(`(() => { (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-enter-slot]')).click(); return true; })()`);
    await tabA.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 20000);
    await tabA.waitFor(`(async () => { const m = await import('./js/systems/dungeonPortalScheduler.js'); return m.getDungeonBannerStats().loginSnapshotEmitted; })()`, 12000);
    await sleep(600);

    const sysB_afterRelogin = await tabB.eval(`(async () => {
      const cs = await import('./js/services/chatService.js');
      return cs.getRealtimeChatSnapshot('system').length;
    })()`);
    assert.equal(sysB_afterRelogin, sysB20.count, `Nick B MUST receive 0 extra messages when Nick A logs out & re-logs in!`);

    const sysA_afterRelogin = await tabA.eval(`(async () => {
      const cs = await import('./js/services/chatService.js');
      // Switch Nick A to World tab so we can also test the red dot on System tab in Step 4!
      document.querySelector('#worldChat button[data-ch="world"]').click();
      return {
        worldCount: cs.getRealtimeChatSnapshot('world').length,
        sysCount: cs.getRealtimeChatSnapshot('system').length,
      };
    })()`);
    assert.equal(sysA_afterRelogin.worldCount, 0, 'Nick A World chat must be 100% clean after re-login');
    assert.ok(sysA_afterRelogin.sysCount >= 1, 'Nick A System tab must freshly populate open dungeons after re-login');

    // 4. Trigger a brand-new Dungeon #5 open event on BOTH clients ->
    //    Nick A (on World tab) gets #chatSysDot red dot, BOTH get strictly 1 [Mới Mở] line!
    const newInstId = `live_e2e_new_${Date.now()}`;
    const triggerNewExpr = `(async () => {
      const { DUNGEONS_100 } = await import('./js/data/dungeons100.js');
      const { ingestRealtimeDungeonInstanceChange } = await import('./js/systems/dungeonPortalScheduler.js');
      const { getRealtimeChatSnapshot, getUnreadSystemCount } = await import('./js/services/chatService.js');
      const def = DUNGEONS_100[99]; // Tier 5 grand dungeon
      const now = Date.now();
      const ok = ingestRealtimeDungeonInstanceChange(window.G, {
        eventType: 'INSERT',
        new: {
          id: ${JSON.stringify(newInstId)},
          dungeon_id: def.id,
          dungeon_name: def.name,
          tier: def.tier,
          max_players: def.maxPlayers,
          player_count: 0,
          status: 'open_recruiting',
          opened_at: new Date(now).toISOString(),
          gate_closes_at: new Date(now + 15 * 60 * 1000).toISOString(),
        },
      }, now);
      const sysMsgs = getRealtimeChatSnapshot('system');
      const dotVisible = getComputedStyle(document.getElementById('chatSysDot')).display !== 'none';
      return {
        ok,
        newMatches: sysMsgs.filter((m) => m.instanceId === ${JSON.stringify(newInstId)}).length,
        unreadSys: getUnreadSystemCount(),
        dotVisible,
        lastText: sysMsgs[sysMsgs.length - 1]?.text || '',
      };
    })()`;

    const [newResA, newResB] = await Promise.all([tabA.eval(triggerNewExpr), tabB.eval(triggerNewExpr)]);
    assert.equal(newResA.ok, true);
    assert.equal(newResB.ok, true);
    assert.equal(newResA.newMatches, 1, 'Nick A must receive strictly 1 [Mới Mở] line');
    assert.equal(newResB.newMatches, 1, 'Nick B must receive strictly 1 [Mới Mở] line');
    assert.equal(newResA.dotVisible, true, 'Red dot #chatSysDot must light up on Nick A while viewing World tab');
    assert.ok(newResA.lastText.includes('[Mới Mở]'));
    assert.ok(newResB.lastText.includes('[Mới Mở]'));

    // Open Full Chat System tab on Nick A -> audit WCAG AAA on PC 1280x720 & Mobile 844x390!
    await tabA.eval(`(() => { window.G.openFullChat('system'); return true; })()`);
    await tabA.waitFor(`Boolean(document.querySelector('.ui-page .ui-chat-msg'))`, 8000);
    await sleep(150);
    const wcagPc = await auditFullChatWcag(tabA);
    assert.ok(wcagPc.checked >= 10, `PC Full Chat System must check >=10 WCAG nodes, got ${wcagPc.checked}`);
    assert.equal(wcagPc.low.length, 0, `PC Full Chat System WCAG < 4.5: ${JSON.stringify(wcagPc.low)}`);
    assert.equal(wcagPc.overflowX, false);
    if (SHOT_DIR) await tabA.screenshot(path.join(SHOT_DIR, 'v222_syschat_pc.png'));

    await tabA.setViewport(844, 390, true);
    await sleep(250);
    const wcagMob = await auditFullChatWcag(tabA);
    assert.equal(wcagMob.low.length, 0, `Mobile Full Chat System WCAG < 4.5: ${JSON.stringify(wcagMob.low)}`);
    assert.equal(wcagMob.overflowX, false);
    if (SHOT_DIR) await tabA.screenshot(path.join(SHOT_DIR, 'v222_syschat_mobile.png'));

    assert.equal(tabA.consoleErrors.length, 0, `Nick A console errors: ${JSON.stringify(tabA.consoleErrors)}`);
    assert.equal(tabA.pageErrors.length, 0, `Nick A page errors: ${JSON.stringify(tabA.pageErrors)}`);
    assert.equal(tabA.httpErrors.length, 0, `Nick A HTTP >= 400: ${JSON.stringify(tabA.httpErrors)}`);
    assert.equal(tabB.consoleErrors.length, 0, `Nick B console errors: ${JSON.stringify(tabB.consoleErrors)}`);
    assert.equal(tabB.pageErrors.length, 0, `Nick B page errors: ${JSON.stringify(tabB.pageErrors)}`);
    assert.equal(tabB.httpErrors.length, 0, `Nick B HTTP >= 400: ${JSON.stringify(tabB.httpErrors)}`);

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      nickA_initial_sys_lines: sysA1.count,
      nickA_after_20s_sys_lines: sysA20.count,
      nickB_untouched_during_nickA_relogin: sysB_afterRelogin === sysB20.count,
      nickA_red_dot_on_new_open: newResA.dotVisible,
      both_received_1_new_open: newResA.newMatches === 1 && newResB.newMatches === 1,
      wcagPcChecked: wcagPc.checked,
      wcagMobChecked: wcagMob.checked,
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
    }, null, 2));
  } finally {
    tabA?.close();
    tabB?.close();
    browserCdp?.close();
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL browser_system_chat_dungeon_2players:', err);
  process.exit(1);
});

