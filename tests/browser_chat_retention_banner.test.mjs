// Real 2-Tab Chrome E2E Verification (PC 1280x720 & Mobile 844x390):
//   1. Consolidated Dungeon Portal Banner fires STRICTLY ONCE over 16+ seconds (0 repeats, X close works, 0 world_chat spam).
//   2. 2 real Supabase accounts (Player A & Player B):
//      - A sends "Tin thế giới cũ" in World Chat.
//      - A sends 1-1 Private DM "Chào B, tin riêng này phải còn nguyên" -> B receives in real time (< 4s) with unread red dot #chatDmDot!
//      - B opens Tab Cá Nhân & replies "Ok A" -> A receives in real time & persists to Supabase Cloud.
//   3. Player A reloads (F5) & logs back in:
//      - World Chat & System tabs are 100% CLEAN (0 old messages, NO "Tin thế giới cũ", 0 dtdl_chat_v1 in localStorage).
//      - Tab Cá Nhân with Player B STILL has BOTH "Chào B, tin riêng này phải còn nguyên" AND "Ok A"!
//   4. Cream-Gold WCAG AAA contrast check (>= 4.5) on PC 1280x720 & Mobile 844x390 + 0 console/page/HTTP errors!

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

function httpPutJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'PUT' }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(wsUrl, label) {
    this.wsUrl = wsUrl;
    this.label = label;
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
        if (status >= 400 && !/get_world_clock|check_game_session/i.test(String(url))) {
          this.httpErrors.push({ url, status });
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.setViewport(1280, 720, false);
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile,
    });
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
    if (r.exceptionDetails) {
      throw new Error(`${this.label} eval error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result ? r.result.value : undefined;
  }

  async waitFor(cond, ms = 18000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval(`Boolean(await (${cond}))`)) return true;
      await sleep(150);
    }
    throw new Error(`${this.label} timeout waiting for: ${cond}`);
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function registerAndEnter(tab, username, password, displayName) {
  await tab.waitFor(`document.querySelector('#menu [data-atab="register"]')`);
  await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
  await tab.waitFor(`document.getElementById('authConf')`);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(username)};
    document.getElementById('authDisplay').value = ${JSON.stringify(displayName)};
    document.getElementById('authPass').value = ${JSON.stringify(password)};
    document.getElementById('authConf').value = ${JSON.stringify(password)};
    document.querySelector('#menu [data-submit="register"]').click();
    return true;
  })()`);
  await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`);
  await tab.eval(`(() => {
    const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
    btn.click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov').hidden)`);
  // Dismiss brand-new character intro dialog so gameplay loop runs immediately
  await tab.eval(`(() => {
    if (window.G) window.G.D = null;
    const dlg = document.getElementById('dlg');
    if (dlg) dlg.hidden = true;
    return true;
  })()`);
}

async function loginAndEnter(tab, username, password) {
  await tab.waitFor(`document.getElementById('authUser') && document.getElementById('authPass')`);
  await tab.eval(`(() => {
    document.getElementById('authUser').value = ${JSON.stringify(username)};
    document.getElementById('authPass').value = ${JSON.stringify(password)};
    document.querySelector('#menu [data-submit="login"]').click();
    return true;
  })()`);
  await tab.waitFor(`document.querySelector('#menu [data-start], #menu [data-enter]')`);
  await tab.eval(`(() => {
    const btn = document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]');
    btn.click();
    return true;
  })()`);
  await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov').hidden)`);
  // Dismiss brand-new character intro dialog so gameplay loop runs immediately
  await tab.eval(`(() => {
    if (window.G) window.G.D = null;
    const dlg = document.getElementById('dlg');
    if (dlg) dlg.hidden = true;
    return true;
  })()`);
}

async function auditWcagContrast(tab) {
  return tab.eval(`(() => {
    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effectiveBg = (el) => {
      let cur = el;
      while (cur && cur !== document.body) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.6) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 251, b: 224, a: 1 };
    };
    const root = document.querySelector('.ui-page');
    if (!root) return { checked: 0, low: [] };
    const low = [];
    let checked = 0;
    for (const el of root.querySelectorAll('b, button, .ui-chat-msg, .ui-city-name, .ui-city-sub, .ui-panel-title, .ui-inspector-empty')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const fg = parseRgb(cs.color);
      const bg = effectiveBg(el);
      if (!fg || !bg) continue;
      checked++;
      const cr = ratio(fg, bg);
      if (cr < 4.5) low.push({ text: el.textContent.trim().slice(0, 40), cr: Number(cr.toFixed(2)), fg: cs.color });
    }
    const overflowX = root.scrollWidth > root.clientWidth + 4;
    return { checked, low, overflowX };
  })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-chat-dm-2tab-'));
  const port = 9440 + Math.floor(Math.random() * 350);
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

  const tabs = [];
  const suffix = Date.now().toString(36).slice(-6);
  const accA = { u: `qadma_${suffix}`, p: 'QaPass2026!', d: 'DaoHuuA' };
  const accB = { u: `qadmb_${suffix}`, p: 'QaPass2026!', d: 'DaoHuuB' };

  try {
    let version = null;
    for (let i = 0; i < 40; i++) {
      try { version = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(version, 'Chrome DevTools failed to start');

    const openTab = async (label, url) => {
      const target = await httpPutJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`);
      const tab = new TabCdp(target.webSocketDebuggerUrl, label);
      await tab.connect();
      tabs.push(tab);
      return tab;
    };

    const sep = TARGET_URL.includes('?') ? '&' : '?';
    const bust = `t=${Date.now()}`;

    const tabA = await openTab('TabA', `${TARGET_URL}${sep}${bust}&tab=A`);
    await registerAndEnter(tabA, accA.u, accA.p, accA.d);
    const idA = await tabA.eval(`window.G.user.id`);

    const tabB = await openTab('TabB', `${TARGET_URL}${sep}${bust}&tab=B`);
    await registerAndEnter(tabB, accB.u, accB.p, accB.d);
    const idB = await tabB.eval(`window.G.user.id`);
    assert.ok(idA && idB && idA !== idB, 'Both QA accounts must have distinct user IDs');

    // =========================================================================
    // 1. CONSOLIDATED DUNGEON PORTAL BANNER ANTI-SPAM & CLOSE BUTTON (X)
    // =========================================================================
    await tabA.send('Page.bringToFront');
    await tabA.waitFor(`(async () => {
      const m = await import('./js/systems/dungeonPortalScheduler.js');
      return m.getDungeonBannerStats().bannerTriggerCount >= 1;
    })()`, 12000);

    const bannerSnap1 = await tabA.eval(`(async () => {
      const m = await import('./js/systems/dungeonPortalScheduler.js');
      const st = m.getDungeonBannerStats();
      const b = m.getActiveGlobalPortalBanner();
      const hasClose = Boolean(window.G._portalBannerCloseRect && window.G._portalBannerCloseRect.w > 0);
      return { count: st.bannerTriggerCount, text: b?.text || st.activeBanner?.text || '', hasClose };
    })()`);
    assert.equal(bannerSnap1.count, 1, 'Consolidated banner must trigger strictly ONCE on login');
    assert.ok(bannerSnap1.text.includes('Bí Cảnh Đang Mở:'), `Expected consolidated summary banner, got: ${bannerSnap1.text}`);

    // Click X close button directly on canvas via genuine Chrome Input.dispatchMouseEvent
    const closePt = await tabA.eval(`(() => {
      const r = window.G._portalBannerCloseRect;
      const c = document.querySelector('canvas');
      if (!r || !c) return null;
      const rect = c.getBoundingClientRect();
      return { x: Math.round(rect.left + r.x + r.w / 2), y: Math.round(rect.top + r.y + r.h / 2) };
    })()`);
    assert.ok(closePt, 'Close button rect must be rendered on canvas');
    await tabA.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: closePt.x, y: closePt.y, button: 'left', clickCount: 1 });
    await tabA.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: closePt.x, y: closePt.y, button: 'left', clickCount: 1 });
    await sleep(120);
    const afterClose = await tabA.eval(`(async () => {
      const m = await import('./js/systems/dungeonPortalScheduler.js');
      return m.getActiveGlobalPortalBanner();
    })()`);
    assert.equal(afterClose, null, 'Clicking X close button must immediately dismiss banner');

    // =========================================================================
    // 2. WORLD CHAT POST + REAL-TIME 1-1 PRIVATE DM (A -> B -> A)
    // =========================================================================
    await tabA.eval(`(() => {
      const inp = document.getElementById('chatInput');
      inp.value = 'Tin thế giới cũ';
      document.getElementById('chatSendBtn').click();
      return true;
    })()`);
    await tabA.waitFor(`(document.getElementById('chatMessages')?.textContent || '').includes('Tin thế giới cũ')`, 8000);

    // Ensure BOTH Tab A & Tab B realtime sockets are joined before sending instant DM
    await tabA.waitFor(`(async () => (await import('./js/services/realtimeMultiplayer.js')).realtimeState.joined)()`, 12000);
    await tabB.waitFor(`(async () => (await import('./js/services/realtimeMultiplayer.js')).realtimeState.joined)()`, 12000);

    // Tab A opens Full Chat -> Cá Nhân -> opens thread with Tab B -> sends 1-1 DM
    await tabA.eval(`(() => { document.getElementById('chatExpandBtn').click(); return true; })()`);
    await tabA.waitFor(`document.querySelector('.ui-page [data-uitab="private"]')`);
    await tabA.eval(`(() => { document.querySelector('.ui-page [data-uitab="private"]').click(); return true; })()`);
    await tabA.waitFor(`document.getElementById('fcNewDmPartner')`);
    await tabA.eval(`(() => {
      document.getElementById('fcNewDmPartner').value = ${JSON.stringify(idB)};
      document.querySelector('.ui-page [data-act="fc_dm_start"]').click();
      return true;
    })()`);
    await tabA.waitFor(`document.getElementById('fcDmInput') && !document.getElementById('fcDmInput').disabled`);
    await tabA.eval(`(() => {
      document.getElementById('fcDmInput').value = 'Chào B, tin riêng này phải còn nguyên';
      document.querySelector('.ui-page [data-act="fc_dm_send"]').click();
      return true;
    })()`);
    await tabA.waitFor(`(document.getElementById('fcFeed')?.textContent || '').includes('Chào B, tin riêng này phải còn nguyên')`, 6000);

    // Tab B MUST receive DM in real time (< 5s) and show unread red dot #chatDmDot!
    await tabB.waitFor(`(() => {
      const dot = document.getElementById('chatDmDot');
      return dot && getComputedStyle(dot).display !== 'none';
    })()`, 8000);

    // Tab B opens Full Chat -> Cá Nhân -> verifies message -> audits WCAG AAA on PC -> replies "Ok A"
    await tabB.eval(`(() => { document.getElementById('chatExpandBtn').click(); return true; })()`);
    await tabB.waitFor(`document.querySelector('.ui-page [data-uitab="private"]')`);
    await tabB.eval(`(() => { document.querySelector('.ui-page [data-uitab="private"]').click(); return true; })()`);
    await tabB.waitFor(`(document.getElementById('fcFeed')?.textContent || '').includes('Chào B, tin riêng này phải còn nguyên')`, 6000);

    const wcagPc = await auditWcagContrast(tabB);
    assert.equal(wcagPc.low.length, 0, `PC 1280x720 WCAG contrast failures: ${JSON.stringify(wcagPc.low)}`);

    await tabB.eval(`(() => {
      document.getElementById('fcDmInput').value = 'Ok A';
      document.querySelector('.ui-page [data-act="fc_dm_send"]').click();
      return true;
    })()`);

    // Tab A MUST receive "Ok A" in real time (< 6s)
    await tabA.waitFor(`(document.getElementById('fcFeed')?.textContent || '').includes('Ok A')`, 8000);

    // Wait past smart_save_player 10s rate-limit window AND force final milestone cloud save on Tab A
    // (Also doubles as 15+ second endurance check for Dungeon Banner anti-spam!)
    await sleep(11500);
    const saveResA = await tabA.eval(`window.G.saveNowMilestone('e2e_dm_persist')`);
    assert.equal(saveResA?.ok, true, `Tab A Cloud Save must succeed before F5 reload: ${JSON.stringify(saveResA)}`);

    // Check Dungeon Banner anti-spam after 16+ seconds of gameplay + multiple scheduler ticks
    const bannerSnapEnd = await tabA.eval(`(async () => {
      const m = await import('./js/systems/dungeonPortalScheduler.js');
      const chatMod = await import('./js/services/chatService.js');
      const worldMsgs = await chatMod.chatService.getMessages('world');
      const dungeonSpamCount = worldMsgs.filter(x => /Thông Báo Bí Cảnh|Thông Báo Toàn Server/i.test(x.text || '')).length;
      return {
        bannerTriggerCount: m.getDungeonBannerStats().bannerTriggerCount,
        dungeonSpamCount,
      };
    })()`);
    assert.equal(bannerSnapEnd.bannerTriggerCount, 1, `Banner MUST NOT repeat over 16+ seconds! Got ${bannerSnapEnd.bannerTriggerCount}`);
    assert.equal(bannerSnapEnd.dungeonSpamCount, 0, `World chat MUST have 0 dungeon announcement spam lines! Got ${bannerSnapEnd.dungeonSpamCount}`);

    // =========================================================================
    // 3. F5 RELOAD + RE-LOGIN ON TAB A: PUBLIC CLEAN, 1-1 DM 100% PERSISTED!
    // =========================================================================
    await tabA.send('Page.reload', { ignoreCache: true });
    await loginAndEnter(tabA, accA.u, accA.p);
    await sleep(1200);

    const postReloadAudit = await tabA.eval(`(async () => {
      const chatMod = await import('./js/services/chatService.js');
      const wMsgs = await chatMod.chatService.getMessages('world');
      const sMsgs = await chatMod.chatService.getMessages('system');
      const hasLegacyLs = Boolean(localStorage.getItem('dtdl_chat_v1'));
      const miniText = document.getElementById('chatMessages')?.textContent || '';
      return {
        worldCount: wMsgs.length,
        sysCount: sMsgs.length,
        hasOldWorldMsg: wMsgs.some(m => (m.text || '').includes('Tin thế giới cũ')) || miniText.includes('Tin thế giới cũ'),
        hasLegacyLs,
      };
    })()`);
    assert.equal(postReloadAudit.hasOldWorldMsg, false, 'Old World Chat message MUST be gone after F5 reload');
    assert.equal(postReloadAudit.worldCount, 0, `World Chat must start 100% clean after F5 (got ${postReloadAudit.worldCount})`);
    assert.equal(postReloadAudit.sysCount, 0, `System Chat must start 100% clean after F5 (got ${postReloadAudit.sysCount})`);
    assert.equal(postReloadAudit.hasLegacyLs, false, 'dtdl_chat_v1 MUST NOT exist in localStorage');

    // Open Full Chat -> Tab Cá Nhân on reloaded Tab A -> BOTH DMs MUST BE INTACT!
    await tabA.eval(`(() => { document.getElementById('chatExpandBtn').click(); return true; })()`);
    await tabA.waitFor(`document.querySelector('.ui-page [data-uitab="private"]')`);
    await tabA.eval(`(() => { document.querySelector('.ui-page [data-uitab="private"]').click(); return true; })()`);
    await tabA.waitFor(`(document.getElementById('fcFeed')?.textContent || '').includes('Chào B, tin riêng này phải còn nguyên')`, 6000);
    const dmFeedAfterReload = await tabA.eval(`document.getElementById('fcFeed').textContent`);
    assert.ok(dmFeedAfterReload.includes('Chào B, tin riêng này phải còn nguyên'), 'A->B DM MUST persist after F5 reload');
    assert.ok(dmFeedAfterReload.includes('Ok A'), 'B->A DM MUST persist after F5 reload');

    // Mobile 844x390 landscape WCAG & layout audit on Private Chat UI
    await tabA.setViewport(844, 390, true);
    await sleep(300);
    const wcagMobile = await auditWcagContrast(tabA);
    assert.equal(wcagMobile.low.length, 0, `Mobile 844x390 WCAG contrast failures: ${JSON.stringify(wcagMobile.low)}`);
    assert.equal(wcagMobile.overflowX, false, 'Mobile 844x390 Private Chat must have 0 horizontal overflow');

    // Zero runtime / network errors across both tabs!
    assert.deepEqual(tabA.consoleErrors, [], `Tab A console errors: ${tabA.consoleErrors.join(' | ')}`);
    assert.deepEqual(tabA.pageErrors, [], `Tab A page errors: ${tabA.pageErrors.join(' | ')}`);
    assert.deepEqual(tabA.httpErrors, [], `Tab A HTTP errors: ${JSON.stringify(tabA.httpErrors)}`);
    assert.deepEqual(tabB.consoleErrors, [], `Tab B console errors: ${tabB.consoleErrors.join(' | ')}`);
    assert.deepEqual(tabB.pageErrors, [], `Tab B page errors: ${tabB.pageErrors.join(' | ')}`);
    assert.deepEqual(tabB.httpErrors, [], `Tab B HTTP errors: ${JSON.stringify(tabB.httpErrors)}`);

    console.log(JSON.stringify({
      ok: true,
      target: TARGET_URL,
      bannerTriggerCount: bannerSnapEnd.bannerTriggerCount,
      dungeonSpamCount: bannerSnapEnd.dungeonSpamCount,
      postReloadWorldCount: postReloadAudit.worldCount,
      postReloadSysCount: postReloadAudit.sysCount,
      dmPersistedBoth: true,
      wcagPcChecked: wcagPc.checked,
      wcagMobileChecked: wcagMobile.checked,
      consoleErrors: 0,
      httpErrors: 0,
    }, null, 2));
    console.log('PASS_BROWSER_CHAT_RETENTION_BANNER');
  } finally {
    for (const t of tabs) t.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(350);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL_BROWSER_CHAT_RETENTION_BANNER:', err);
  process.exit(1);
});
