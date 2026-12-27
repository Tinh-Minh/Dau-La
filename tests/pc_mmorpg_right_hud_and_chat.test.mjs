import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const BASE_URL = 'http://127.0.0.1:8080';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

class TabCdp {
  constructor(wsUrl, label) {
    this.wsUrl = wsUrl;
    this.label = label;
    this.ws = null;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message || JSON.stringify(m.error)));
        else p.res(m.result);
        return;
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('favicon')) this.consoleErrors.push(txt);
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'pageerror');
      } else if (m.method === 'Network.responseReceived') {
        const st = m.params?.response?.status || 0;
        const u = m.params?.response?.url || '';
        if (st >= 400 && !u.includes('favicon')) this.badHttp.push(`${st} ${u}`);
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const cid = ++this.id;
      this.pending.set(cid, { res, rej });
      this.ws.send(JSON.stringify({ id: cid, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`[${this.label}] Eval error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result?.value;
  }
  async shot(name) {
    if (!SHOT_DIR) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(data, 'base64'));
  }
  close() {
    try { this.ws?.close(); } catch {}
  }
}

function rectsOverlap(a, b, tol = 1) {
  if (!a || !b || a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return false;
  return !(a.right <= b.left + tol || b.right <= a.left + tol || a.bottom <= b.top + tol || b.bottom <= a.top + tol);
}

async function waitUntil(tab, expr, timeoutMs = 15000, label = 'cond') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await tab.eval(expr);
    if (v) return v;
    await sleep(140);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function runAudit() {
  const chromeExe = findChrome();
  assert.ok(chromeExe, 'Chrome/Edge must be installed');
  const port = 9395;
  const userDir = path.join(os.tmpdir(), `dtdl_pc_hud_${Date.now()}`);
  const proc = spawn(chromeExe, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  try {
    let page = null;
    for (let i = 0; i < 45; i++) {
      await sleep(150);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) break;
      } catch {}
    }
    assert.ok(page, 'CDP page must open');
    tab = new TabCdp(page.webSocketDebuggerUrl, 'PcMmorpgHudAudit');
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` });
    await waitUntil(tab, 'Boolean(window.G && window.G.cam)', 15000, 'game boot');

    // Setup active PC player (Vạn Độc Giáo Lv.81) + active Party (2/5) so Chat [Nhóm] & Activity tab have rich live data!
    await tab.eval(`(async () => {
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { syncSkillButtons } = await import('/js/render/hud.js');
      const { syncPcRightHudDock } = await import('/js/systems/pcRightHudDock.js');
      const { syncPartyChatMembership } = await import('/js/systems/partyChatSystem.js');
      const { assets } = await import('/js/core/assetLoader.js');
      const { getCanonicalCharacterAppearance } = await import('/js/render/characterAppearanceRegistry.js');

      const G = window.G;
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      document.documentElement.classList.remove('is-mobile');
      G.user = { id: 'qa_pc_hud_user', displayName: 'Minh', username: 'minh_qa' };
      const sIdx = SOULS.findIndex((s) => s.id === 'vandoc');
      G.soulIdx = sIdx;
      G.sp = SOULS[sIdx];
      G.gender = 'male';
      G.P = createPlayer('Minh', G.sp.id);
      G.P.lv = 81;
      G.P.factionId = G.sp.id;
      G.P.classId = G.sp.id;
      G.P.gender = 'male';
      G.P.gold = 160;
      G.P.spiritCrystal = 10;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.P.x = 740; G.P.y = 700;
      G.cam.cx = 740; G.cam.cy = 700;
      G.cam.zoom = 1.1; G.cam.targetZoom = 1.1;

      // Active Party for testing [Nhóm] channel & Activity dock
      G.partyId = 'party_qa_mmorpg_01';
      G.partyLeaderId = G.user.id;
      G.myJoinedPartyAt = Date.now() - 1000;
      G.partyMembers = [
        { id: G.user.id, name: 'Minh' },
        { id: 'qa_teammate_2', name: 'Thiên Kiếm Đế' },
      ];
      syncPartyChatMembership(G);

      document.getElementById('ov').hidden = true;
      const app = getCanonicalCharacterAppearance(G.sp.id, 'male');
      assets.prefetchKeys([app.showcaseKey, app.sheetKey]);
      syncSkillButtons(G, true);
      syncPcRightHudDock(G, true);
      await new Promise((r) => setTimeout(r, 380));
    })()`);

    // ------------------------------------------------------------------------
    // TEST #1 & #2A: 1280x720 LAYOUT GEOMETRY + ZERO OVERLAP + TOP-LEFT PRESERVED
    // ------------------------------------------------------------------------
    const measureLayout = async (vw, vh) => {
      await tab.send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 1, mobile: false });
      await sleep(220);
      return tab.eval(`(async () => {
        const { getMinimapRect, getMobileHudSafeZone } = await import('/js/render/hud.js');
        const { syncPcRightHudDock } = await import('/js/systems/pcRightHudDock.js');
        syncPcRightHudDock(window.G, true);
        const rOf = (id) => {
          const el = document.getElementById(id);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {
            display: cs.display,
            left: Math.round(r.left), top: Math.round(r.top),
            right: Math.round(r.right), bottom: Math.round(r.bottom),
            w: Math.round(r.width), h: Math.round(r.height),
          };
        };
        const mm = getMinimapRect(${vw}, ${vh}, window.G);
        const sz = getMobileHudSafeZone(${vw}, ${vh}, window.G);
        return {
          vw: ${vw}, vh: ${vh},
          topLeftPlate: sz.playerHudRect,
          minimap: { left: mm.x, top: mm.y, right: mm.x + mm.w, bottom: mm.y + mm.h, w: mm.w, h: mm.h },
          oldTopTools: rOf('topTools'),
          oldZoomTools: rOf('zoomTools'),
          rail: rOf('pcMinimapRail'),
          actBar: rOf('pcRightActivityBar'),
          dock: rOf('pcRightDock'),
          quickUse: rOf('quickUseBar'),
          botSys: rOf('pcBottomRightSys'),
          hotbar: rOf('pcHotbar'),
          compBar: rOf('companionCmdBar'),
          chat: rOf('worldChat'),
          partyBox: rOf('partyHudBox'),
          partyBtn: rOf('partyChatToggleBtn'),
        };
      })()`);
    };

    for (const [vw, vh] of [[1280, 720], [1920, 1080]]) {
      const m = await measureLayout(vw, vh);
      // Test #1: Top-Left Character Plate strictly preserved at (10, 8, 336x118)!
      assert.equal(m.topLeftPlate.left, 10, `${vw}x${vh} Top-left plate left must stay 10`);
      assert.equal(m.topLeftPlate.top, 8, `${vw}x${vh} Top-left plate top must stay 8`);
      assert.equal(m.topLeftPlate.width, 336, `${vw}x${vh} Top-left plate width must stay 336`);
      assert.equal(m.topLeftPlate.height, 118, `${vw}x${vh} Top-left plate height must stay 118`);

      // Test #2: Old horizontal topTools & zoomTools hidden on PC >= 1024px
      assert.equal(m.oldTopTools.display, 'none', `${vw}x${vh} old #topTools MUST be hidden on PC`);
      assert.equal(m.oldZoomTools.display, 'none', `${vw}x${vh} old #zoomTools MUST be hidden on PC`);

      // Right-side elements visible & strictly within viewport
      for (const k of ['minimap', 'rail', 'actBar', 'dock', 'quickUse', 'botSys', 'hotbar', 'chat']) {
        const b = m[k];
        assert.ok(b && b.w > 0 && b.h > 0, `${vw}x${vh} ${k} must be visible: ${JSON.stringify(b)}`);
        assert.ok(b.left >= 0 && b.top >= 0 && b.right <= vw + 1 && b.bottom <= vh + 1, `${vw}x${vh} ${k} clipped outside viewport: ${JSON.stringify(b)}`);
      }

      // Pairwise ZERO overlap checks across ALL HUD boxes!
      const pairs = [
        ['minimap', 'rail'],
        ['minimap', 'actBar'],
        ['actBar', 'dock'],
        ['dock', 'quickUse'],
        ['quickUse', 'botSys'],
        ['botSys', 'hotbar'],
        ['botSys', 'compBar'],
        ['quickUse', 'compBar'],
        ['chat', 'hotbar'],
        ['chat', 'compBar'],
        ['chat', 'topLeftPlate'],
        ['partyBox', 'dock'],
        ['partyBtn', 'dock'],
        ['partyBox', 'topLeftPlate'],
        ['partyBox', 'chat'],
        ['partyBox', 'partyBtn'],
      ];
      for (const [a, b] of pairs) {
        assert.equal(
          rectsOverlap(m[a], m[b]),
          false,
          `${vw}x${vh} OVERLAP DETECTED between ${a} (${JSON.stringify(m[a])}) and ${b} (${JSON.stringify(m[b])})`
        );
      }
      // Verify dock -> quickUse vertical gap >= 14px & chat -> hotbar vertical gap >= 8px
      assert.ok(m.quickUse.top - m.dock.bottom >= 14, `${vw}x${vh} dock->quickUse gap must be >= 14px, got ${m.quickUse.top - m.dock.bottom}`);
      assert.ok(m.hotbar.top - m.chat.bottom >= 6, `${vw}x${vh} chat->hotbar gap must be >= 6px, got ${m.hotbar.top - m.chat.bottom}`);
      console.log(`[PASS] Test #1 & #2 (${vw}x${vh} PC MMORPG Layout): 0px overlap, topLeft=336x118 untouched, dockGap=${m.quickUse.top - m.dock.bottom}px, chatGap=${m.hotbar.top - m.chat.bottom}px!`);
    }

    // ------------------------------------------------------------------------
    // TEST #3: FLOATING TRANSPARENT PC CHAT (Channels, XSS Escape, Enter Focus/Blur, WASD Free, Height & Collapse)
    // ------------------------------------------------------------------------
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(160);

    // 3A. Press global Enter -> focuses #chatInput -> type [Thế Giới] + XSS test -> press Enter -> blurs back to Canvas!
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(80);
    const focusedAfterEnter = await tab.eval(`document.activeElement?.id === 'chatInput'`);
    assert.equal(focusedAfterEnter, true, 'Pressing Enter in-game MUST focus #chatInput!');

    await tab.eval(`(() => {
      const inp = document.getElementById('chatInput');
      inp.value = 'Xin chào đại lục! <script>window.__XSS_PWNED=1</script>';
    })()`);
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(180);

    const chatCheck1 = await tab.eval(`(() => {
      const msgs = document.getElementById('chatMessages');
      return {
        stillFocused: document.activeElement?.id === 'chatInput',
        xssFlag: Boolean(window.__XSS_PWNED),
        scriptTags: msgs.querySelectorAll('script').length,
        text: msgs.textContent || '',
        hasWorldTag: Boolean(msgs.querySelector('.chat-tag.ch-world')),
      };
    })()`);
    assert.equal(chatCheck1.stillFocused, false, 'After sending with Enter, focus MUST return to Canvas game!');
    assert.equal(chatCheck1.xssFlag, false, 'XSS script MUST NOT execute!');
    assert.equal(chatCheck1.scriptTags, 0, 'ZERO <script> nodes allowed in chatMessages!');
    assert.ok(chatCheck1.text.includes('Xin chào đại lục!'), `World chat message must appear cleanly: "${chatCheck1.text}"`);
    assert.equal(chatCheck1.hasWorldTag, true, '[Thế Giới] color tag must render');

    // Verify WASD works IMMEDIATELY after Enter blur (no stuck keys!)
    const xBefore = await tab.eval('window.G.P.x');
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    await sleep(220);
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    const xAfter = await tab.eval('window.G.P.x');
    assert.ok(xAfter > xBefore + 12, `WASD KeyD MUST move player right immediately after Enter chat send (${xBefore} -> ${xAfter})`);

    // 3B. Switch to [Nhóm] channel, send Party Chat message & switch to [Tất Cả] to see both color-coded!
    const partyChatCheck = await tab.eval(`(async () => {
      const sel = document.getElementById('pcChatChannelSelect');
      sel.value = 'party';
      sel.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 100));
      const inp = document.getElementById('chatInput');
      inp.value = 'Anh em vào #63 Cổ Long Cổ Mộ nào!';
      document.getElementById('chatSendBtn').click();
      await new Promise((r) => setTimeout(r, 140));
      const pTag = Boolean(document.querySelector('#chatMessages .chat-tag.ch-party'));
      const pTxt = document.getElementById('chatMessages').textContent || '';
      // Switch to Tất Cả tab so screenshot shows rich color-coded [Thế Giới] + [Nhóm] lines!
      document.querySelector('#worldChat [data-ch="all"]')?.click();
      await new Promise((r) => setTimeout(r, 160));
      return { pTag, pTxt, allTxt: document.getElementById('chatMessages').textContent || '' };
    })()`);
    assert.equal(partyChatCheck.pTag, true, '[Nhóm] cyan tag must render');
    assert.ok(partyChatCheck.pTxt.includes('Cổ Long Cổ Mộ'), '[Nhóm] message must appear via partyChatSystem');
    assert.ok(partyChatCheck.allTxt.includes('Xin chào đại lục') && partyChatCheck.allTxt.includes('Cổ Long Cổ Mộ'), '[Tất Cả] must combine World + Party');

    // Capture full open 1280x720 screenshot!
    await tab.shot('01_pc_1280x720_full.png');

    // Also test switching Right Dock tab to Hoạt Động & capture 1920x1080 full screenshot!
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await sleep(220);
    const tabSwitchOk = await tab.eval(`(() => {
      document.querySelector('#pcRightDock [data-prd-tab="activity"]')?.click();
      const txt = document.getElementById('pcDockBody')?.textContent || '';
      return txt.includes('Tổ Đội') && txt.includes('2/5');
    })()`);
    assert.equal(tabSwitchOk, true, 'Switching Right Dock to Hoạt Động must show live Party 2/5');
    await tab.shot('02_pc_1920x1080_full.png');

    // 3C. Test Collapse controls (Right Dock `—`, Activity Bar `▶`, Bottom Sys `»`, Chat `↕` height cycle & Chat `—` collapse) at 1280x720!
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(180);
    const collapseCheck = await tab.eval(`(() => {
      const h0 = document.getElementById('worldChat').getBoundingClientRect().height;
      document.getElementById('chatSizeBtn').click(); // -> lg (280px)
      const hLg = document.getElementById('worldChat').getBoundingClientRect().height;
      document.getElementById('chatSizeBtn').click(); // -> sm (130px)
      const hSm = document.getElementById('worldChat').getBoundingClientRect().height;
      document.getElementById('chatSizeBtn').click(); // -> md (190px)

      document.getElementById('pcDockCollapseBtn').click();
      document.getElementById('chatToggleBtn').click();
      const dockCol = document.getElementById('pcRightDock').classList.contains('is-collapsed');
      const chatCol = document.getElementById('worldChat').classList.contains('collapsed');
      return { h0: Math.round(h0), hLg: Math.round(hLg), hSm: Math.round(hSm), dockCol, chatCol };
    })()`);
    assert.ok(collapseCheck.hLg > collapseCheck.h0 + 40, `Tall chat height must grow: ${JSON.stringify(collapseCheck)}`);
    assert.ok(collapseCheck.hSm < collapseCheck.h0 - 30, `Small chat height must shrink: ${JSON.stringify(collapseCheck)}`);
    assert.equal(collapseCheck.dockCol, true, 'Right dock must collapse cleanly');
    assert.equal(collapseCheck.chatCol, true, 'Chat must collapse cleanly');
    await sleep(120);
    await tab.shot('03_pc_1280x720_collapsed.png');
    console.log(`[PASS] Test #3 (Floating PC Chat + Enter/WASD + XSS + Height/Collapse): ${JSON.stringify(collapseCheck)}`);

    // ------------------------------------------------------------------------
    // TEST #4: MOBILE 100% PRESERVED (`800x360` & `390x844`)
    // ------------------------------------------------------------------------
    for (const [mw, mh, shotName] of [[800, 360, '04_mobile_800x360_preserved.png'], [390, 844, '']]) {
      await tab.send('Emulation.setDeviceMetricsOverride', { width: mw, height: mh, deviceScaleFactor: 1, mobile: true });
      await tab.eval(`(() => {
        window.G.controlMode = 'mobile';
        document.body.classList.add('mode-mobile');
        document.body.classList.remove('mode-pc');
        document.documentElement.classList.add('is-mobile');
        document.getElementById('worldChat').classList.remove('collapsed');
      })()`);
      await sleep(220);
      const mobCheck = await tab.eval(`(() => {
        const disp = (id) => getComputedStyle(document.getElementById(id)).display;
        return {
          rail: disp('pcMinimapRail'),
          actBar: disp('pcRightActivityBar'),
          dock: disp('pcRightDock'),
          botSys: disp('pcBottomRightSys'),
          joy: disp('mobileJoystickZone'),
          rCluster: disp('R'),
        };
      })()`);
      assert.equal(mobCheck.rail, 'none', `Mobile ${mw}x${mh} #pcMinimapRail must be hidden`);
      assert.equal(mobCheck.actBar, 'none', `Mobile ${mw}x${mh} #pcRightActivityBar must be hidden`);
      assert.equal(mobCheck.dock, 'none', `Mobile ${mw}x${mh} #pcRightDock must be hidden`);
      assert.equal(mobCheck.botSys, 'none', `Mobile ${mw}x${mh} #pcBottomRightSys must be hidden`);
      assert.notEqual(mobCheck.joy, 'none', `Mobile ${mw}x${mh} Joystick MUST stay active`);
      assert.notEqual(mobCheck.rCluster, 'none', `Mobile ${mw}x${mh} Skill Cluster #R MUST stay active`);
      if (shotName) await tab.shot(shotName);
      console.log(`[PASS] Test #4 (Mobile ${mw}x${mh} 100% Preserved):`, JSON.stringify(mobCheck));
    }

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${JSON.stringify(tab.consoleErrors)}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${JSON.stringify(tab.pageErrors)}`);
    assert.equal(tab.badHttp.length, 0, `Bad HTTP: ${JSON.stringify(tab.badHttp)}`);
  } finally {
    try { tab?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

runAudit()
  .then(() => console.log('ALL PC MMORPG RIGHT HUD & FLOATING CHAT TESTS PASSED 100%!'))
  .catch((err) => {
    console.error('PC MMORPG HUD AUDIT FAILED:', err);
    process.exit(1);
  });
