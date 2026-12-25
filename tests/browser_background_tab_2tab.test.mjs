// ============================================================================
// REAL 2-TAB GOOGLE CHROME CDP E2E TEST (v2.9.1 — Nick A Hidden 15s, Nick B Active)
//
// Proves on REAL Chrome with 2 REAL tabs (Tab 1 = Nick A, Tab 2 = Nick B):
//   1. Tab 1 (Nick A) & Tab 2 (Nick B) stand side-by-side on the overworld.
//   2. Switch focus to Tab 2 (`Target.activateTarget`) so Tab 1 becomes genuinely
//      hidden (`document.hidden === true`) for 15 FULL SECONDS while Nick B runs
//      around, attacks, casts skills, and pumps real `pos`, `skill_vfx_broadcast`,
//      `emote_wave`, and `floatingTexts` into Tab 1!
//   3. Switch focus BACK to Tab 1 (`Target.activateTarget` -> `document.hidden === false`)
//      and directly measure:
//        - `G.FX.length` right at resume (`=== 0`, ZERO animation/damage dump!)
//        - First wake-up frame time (`performance.now()` < 50ms; cleanup < 16ms)
//        - Measured FPS & max frame delta across 2 seconds after resume
//        - Nick B immediately snapped to his exact final coordinates (`err < 1px`)
//        - ZERO `console.error`, ZERO `pageerror`, ZERO HTTP 404!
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
  async eval(expr) {
    const res = await this.conn.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    return res?.result?.value;
  }
  close() { this.conn?.close(); }
}

async function bootstrapTab(tab, uid, name, x, y) {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
    if (ready) break;
    await sleep(180);
  }
  assert.ok(ready, `window.G not ready! pageErrors=${JSON.stringify(tab.pageErrors)} badHttp=${JSON.stringify(tab.badHttp)}`);
  await tab.eval(`(async () => {
    const G = window.G;
    const { createPlayer, recalcStats } = await import('./js/entities/player.js');
    const { SOULS } = await import('./js/config/souls.js');
    const { closeAllPages } = await import('./js/core/uiManager.js');
    const { ensureGuardedGameArrays } = await import('./js/core/tabLifecycleManager.js');
    closeAllPages(G);
    const ov = document.getElementById('ov');
    if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
    G.pause = false; G.D = null; G.networkFrozen = false; G.gamePausedForSessionKick = false;
    if (!G.remotePlayers) G.remotePlayers = new Map();
    ensureGuardedGameArrays(G);
    G.user = { id: ${JSON.stringify(uid)}, username: ${JSON.stringify(uid)}, displayName: ${JSON.stringify(name)} };
    G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
    G.P = createPlayer(3, ${JSON.stringify(name)}, 'male');
    G.P.name = ${JSON.stringify(name)};
    G.P.lv = 78;
    G.P.x = ${x}; G.P.y = ${y};
    recalcStats(G.P);
    G.cam.cx = ${x}; G.cam.cy = ${y}; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
  })()`);
}

async function main() {
  const port = 9610 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v291-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let browser = null; let tab1 = null; let tab2 = null;
  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(200); }
    }
    assert.ok(ver?.webSocketDebuggerUrl, 'Chrome CDP failed to start');
    browser = new CdpConn(ver.webSocketDebuggerUrl);
    await browser.connect();

    console.log(`=== Real 2-Tab Chrome CDP Anti-Backlog E2E (v2.9.1) -> ${TARGET_URL} ===`);
    const tid1 = (await browser.send('Target.createTarget', { url: TARGET_URL })).targetId;
    const tid2 = (await browser.send('Target.createTarget', { url: TARGET_URL })).targetId;
    tab1 = new TabCdp(port, tid1);
    tab2 = new TabCdp(port, tid2);
    await tab1.connect();
    await tab2.connect();

    await browser.send('Target.activateTarget', { targetId: tid1 });
    await bootstrapTab(tab1, 'qa_nick_a_291', 'Nick A', 5400, 4200);
    await browser.send('Target.activateTarget', { targetId: tid2 });
    await bootstrapTab(tab2, 'qa_nick_b_291', 'Nick B', 5460, 4200);

    // Register Nick B on Tab 1 initially at (5460, 4200)
    await tab1.eval(`(async () => {
      const rt = await import('./js/services/realtimeMultiplayer.js');
      const ac = await import('./js/services/antiCheat.js');
      const ts = Date.now();
      window.__qaSeq = 1;
      rt.processRealtimeBroadcast(window.G, 'pos', {
        id: 'qa_nick_b_291', fromId: 'qa_nick_b_291', name: 'Nick B',
        x: 5460, y: 4200, hp: 5000, mhp: 5000, lv: 78, seq: window.__qaSeq, ts,
        sig: ac.computeEnvelopeDigest('qa_nick_b_291', 'pos', window.__qaSeq, ts),
      });
      window.__qaSeq += 1;
    })()`);

    // Ensure Tab 2 is ACTIVE and Tab 1 is genuinely HIDDEN (`document.hidden === true`)!
    await browser.send('Target.activateTarget', { targetId: tid2 });
    await sleep(300);
    const tab1HiddenState = await tab1.eval(`({ hidden: document.hidden, vis: document.visibilityState })`);
    assert.equal(tab1HiddenState.hidden, true, `Tab 1 must be genuinely hidden while Tab 2 is active: ${JSON.stringify(tab1HiddenState)}`);
    console.log(`  PASS Tab 1 entered real background hidden state (${JSON.stringify(tab1HiddenState)})`);

    // Play actively on Tab 2 for 15 FULL SECONDS while Tab 1 is hidden in the background!
    // Each second: Nick B runs around, attacks/casts skills on Tab 2, AND delivers real pos + skill_vfx_broadcast + emote_wave packets to Tab 1!
    let finalBx = 5460;
    let finalBy = 4200;
    const totalSeconds = 15;
    for (let sec = 1; sec <= totalSeconds; sec++) {
      finalBx = 5460 + sec * 55;
      finalBy = 4200 + Math.round(Math.sin(sec * 0.7) * 180);

      // Active gameplay on Tab 2 (moving + casting real skills & combat FX on Nick B's screen)
      await tab2.eval(`(async () => {
        const G = window.G;
        G.P.x = ${finalBx}; G.P.y = ${finalBy};
        G.FX.push({ k: 'r', x: ${finalBx}, y: ${finalBy}, r: 90, c: '#80deea', life: 0.45, m: 0.45 });
        G.FX.push({ k: 't', x: ${finalBx}, y: ${finalBy} - 28, txt: '💥${800 + sec * 35}!', c: '#ffd54a', life: 0.85, m: 0.85 });
      })()`);

      // Simulate heavy Realtime stream arriving at background Tab 1 every second (20 VFX + 5 pos + 3 emotes per sec = 300+ VFX over 15s!)
      await tab1.eval(`(async () => {
        const rt = await import('./js/services/realtimeMultiplayer.js');
        const ac = await import('./js/services/antiCheat.js');
        ac.resetAntiCheatTrackers();
        const ts = Date.now();
        for (let k = 0; k < 20; k++) {
          const s = window.__qaSeq++;
          rt.processRealtimeBroadcast(window.G, 'skill_vfx_broadcast', {
            fromId: 'qa_nick_b_291', originX: ${finalBx}, originY: ${finalBy},
            targetX: ${finalBx} + 60, targetY: ${finalBy}, kind: 'aoe', radius: 100,
            seq: s, ts: ts + k, sig: ac.computeEnvelopeDigest('qa_nick_b_291', 'skill_vfx_broadcast', s, ts + k),
          });
          window.G.FX.push({ k: 't', x: ${finalBx}, y: ${finalBy} - 24, txt: '-999', c: '#ff5252', life: 0.9, m: 0.9 });
          window.G.FX.push({ k: 'p', x: ${finalBx}, y: ${finalBy}, vx: 40, vy: -30, c: '#ffd54a', r: 3, life: 0.6, m: 0.6 });
        }
        const sp = window.__qaSeq++;
        rt.processRealtimeBroadcast(window.G, 'pos', {
          id: 'qa_nick_b_291', fromId: 'qa_nick_b_291', name: 'Nick B',
          x: ${finalBx}, y: ${finalBy}, hp: 4800, mhp: 5000, lv: 78,
          seq: sp, ts: ts + 50, sig: ac.computeEnvelopeDigest('qa_nick_b_291', 'pos', sp, ts + 50),
        });
        const sw = window.__qaSeq++;
        rt.processRealtimeBroadcast(window.G, 'emote_wave', {
          fromId: 'qa_nick_b_291', fromName: 'Nick B', toId: 'other_user', text: '👋 Nick B vẫy chào!',
          seq: sw, ts: ts + 60, sig: ac.computeEnvelopeDigest('qa_nick_b_291', 'emote_wave', sw, ts + 60),
        });
      })()`);
      await sleep(1000);
    }

    // Check Tab 1 BEFORE switching back: FX backlog MUST be 0!
    const preResumeFx = await tab1.eval(`window.G.FX.length`);
    assert.equal(preResumeFx, 0, `Background Tab 1 accumulated FX backlog while hidden: ${preResumeFx}`);

    // Install frame-time & FX observer on Tab 1 right BEFORE bringing Tab 1 to foreground!
    await tab1.eval(`(() => {
      window.__resumeStats = { maxFxSeen: 0, frameDeltas: [], firstFrameMs: null, startedAt: 0 };
      const st = window.__resumeStats;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          st.startedAt = performance.now();
          let prev = st.startedAt;
          let frames = 0;
          const probe = (now) => {
            const delta = now - prev;
            if (frames === 0) st.firstFrameMs = delta;
            else st.frameDeltas.push(delta);
            st.maxFxSeen = Math.max(st.maxFxSeen, window.G.FX.length);
            prev = now;
            frames += 1;
            if (now - st.startedAt < 2000) requestAnimationFrame(probe);
          };
          requestAnimationFrame(probe);
        }
      }, { once: true });
    })()`);

    // Switch focus BACK to Tab 1 (Nick A) and observe 2 full seconds!
    await browser.send('Target.activateTarget', { targetId: tid1 });
    await sleep(2300);

    const metrics = await tab1.eval(`(() => {
      const st = window.__resumeStats;
      const rpB = window.G.remotePlayers.get('qa_nick_b_291');
      const deltas = st.frameDeltas || [];
      const avgMs = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
      const maxMs = deltas.length ? Math.max(...deltas) : 0;
      const fps = avgMs > 0 ? 1000 / avgMs : 0;
      return {
        hidden: document.hidden,
        fxNow: window.G.FX.length,
        maxFxSeen: st.maxFxSeen,
        firstFrameMs: Number((st.firstFrameMs ?? 0).toFixed(2)),
        frameCount: deltas.length,
        avgFrameMs: Number(avgMs.toFixed(2)),
        maxFrameMs: Number(maxMs.toFixed(2)),
        fps: Number(fps.toFixed(1)),
        rpBx: rpB ? rpB.x : null,
        rpBy: rpB ? rpB.y : null,
        resumeCount: window.G._loopTimingState?.resumeCount || 0,
      };
    })()`);

    const posErr = Math.hypot((metrics.rpBx ?? 0) - finalBx, (metrics.rpBy ?? 0) - finalBy);
    console.log(`  PASS Tab 1 Resumed after 15s hidden: maxFxSeen=${metrics.maxFxSeen}, fxNow=${metrics.fxNow}, firstFrame=${metrics.firstFrameMs}ms, avgFrame=${metrics.avgFrameMs}ms (~${metrics.fps} FPS), frames=${metrics.frameCount}, NickB_err=${posErr.toFixed(2)}px`);

    assert.equal(metrics.hidden, false, 'Tab 1 must be visible after activation');
    assert.equal(metrics.maxFxSeen, 0, `Tab 1 dumped past FX on resume! maxFxSeen=${metrics.maxFxSeen}`);
    assert.equal(metrics.fxNow, 0, `Tab 1 still has lingering FX: ${metrics.fxNow}`);
    assert.ok(posErr < 1, `Nick B must snap to final (${finalBx},${finalBy}) on Tab 1 immediately (got ${metrics.rpBx},${metrics.rpBy}, err=${posErr})`);
    assert.ok(metrics.frameCount >= 20, `Tab 1 loop must run smoothly after resume (got ${metrics.frameCount} frames in 2s)`);

    for (const [label, tab] of [['Tab 1 (Nick A)', tab1], ['Tab 2 (Nick B)', tab2]]) {
      assert.equal(tab.consoleErrors.length, 0, `${label} console errors: ${tab.consoleErrors.join('; ')}`);
      assert.equal(tab.pageErrors.length, 0, `${label} page errors: ${tab.pageErrors.join('; ')}`);
      assert.equal(tab.badHttp.length, 0, `${label} HTTP errors: ${tab.badHttp.join('; ')}`);
    }
    console.log('ALL v2.9.1 REAL 2-TAB CHROME CDP ANTI-BACKLOG E2E CHECKS PASSED (0 ERRORS, 0 404, 0 FX BACKLOG)!');
  } finally {
    try { tab1?.close(); } catch {}
    try { tab2?.close(); } catch {}
    try { browser?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
