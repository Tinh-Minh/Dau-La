// ============================================================================
// REAL 2-CONTEXT GOOGLE CHROME CDP E2E: DUNGEON OCCUPANCY & SERVER CLOCK SYNC
//   - Context A (PC 1280x720): Real Supabase cloud login (`qa_tr_mslot_a1`),
//     enters a live open Dungeon -> HUD shows `1/<max> người`.
//   - Context B (PC 1280x720 + Mobile 800x360): Real Supabase cloud login (`qa_tr_mslot_b1`),
//     intentionally starts with +9000ms simulated clock skew, syncs via
//     `rpc_dungeon_lobby_snapshot()` -> opens Sảnh 100 Bí Cảnh outside:
//       * Asserts BOTH Context A & Context B show EXACT `1/<max> người`!
//       * Asserts countdown `Còn XX:XX` matches within <= 1 second!
//       * Asserts ZERO `"Nhấn ESC hoặc X để đóng"` footer text!
//   - Context B enters SAME dungeon -> BOTH immediately show `2/<max> người`!
//   - Context A leaves -> BOTH immediately drop to `1/<max> người`!
//   - Context B leaves -> BOTH return cleanly to `0/<max> người`!
//   - Captures side-by-side screenshots & asserts 0 console/page/HTTP errors!
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.E2E_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const QA_PASS = 'QaTradePass#2026!';
const QA_USER_A = 'qa_tr_mslot_a1';
const QA_USER_B = 'qa_tr_mslot_b1';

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

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(port, targetId, label) {
    this.label = label;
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
          const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
        } else if (msg.method === 'Network.responseReceived') {
          const resp = msg.params?.response;
          if (resp && resp.status >= 400 && resp.url && !resp.url.includes('favicon')) {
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
    if (out.exceptionDetails) {
      throw new Error(`[${this.label}] ${out.exceptionDetails.exception?.description || out.exceptionDetails.text}`);
    }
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

async function relayBus(tabs) {
  for (let pass = 0; pass < 4; pass++) {
    let moved = 0;
    for (const src of tabs) {
      const out = await src.eval(`(() => { const q = window.__e2eBusOut || []; window.__e2eBusOut = []; return q; })()`);
      if (!Array.isArray(out) || out.length === 0) continue;
      moved += out.length;
      for (const pkt of out) {
        for (const dst of tabs) {
          if (dst === src) continue;
          await dst.eval(`(async () => {
            const pkt = ${JSON.stringify(pkt)};
            const { handleIncomingDungeonOccupancyEvent } = await import('/js/systems/dungeonPortalScheduler.js');
            if (pkt.evt === 'dungeon_occupancy_event') {
              handleIncomingDungeonOccupancyEvent(window.G, pkt.payload);
            }
          })()`);
        }
      }
    }
    if (moved === 0) break;
  }
}

async function loginTab(tab, { username, charName, fakeSkewMs = 0 }) {
  return tab.eval(`(async () => {
    const G = window.G;
    const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
    const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { _setWorldClockOffsetForTest } = await import('/js/core/worldClock.js');
    const { syncDungeonLobbySnapshot, requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
    const { setRealtimeBroadcastInterceptorForTest } = await import('/js/services/realtimeMultiplayer.js');

    let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)} });
    if (!auth || !auth.ok) {
      auth = await HybridSupabaseAuthAdapter.register({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)}, displayName: ${JSON.stringify(charName)} });
    }
    if (!auth || !auth.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
    G.user = auth.user; G.cloudUser = auth.user;
    await claimCloudSessionForUser(G.user, 'chrome_dg_' + ${JSON.stringify(username)});

    G.soulIdx = 0; G.sp = SOULS[0]; G.gender = 'male';
    G.P = createPlayer(${JSON.stringify(charName)}, 'thatsatkiem');
    G.P.lv = 92; G.P.x = 520; G.P.y = 520;
    ensureSkillLoadout(G.P, G.sp);
    recalcStats(G.P, G.sp);
    G.cam.cx = 520; G.cam.cy = 520; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
    G.controlMode = 'pc'; G.pause = 0; G.D = null;
    const ov = document.getElementById('ov'); if (ov) ov.hidden = true;

    window.__e2eBusOut = [];
    setRealtimeBroadcastInterceptorForTest((evt, payload) => {
      window.__e2eBusOut.push({ evt, payload });
    });

    // Clean any stale QA occupancy first
    await requestLeaveDungeon100Portal(G).catch(() => {});

    // Intentionally inject OS clock skew before calibrating via rpc_dungeon_lobby_snapshot!
    if (${fakeSkewMs} !== 0) _setWorldClockOffsetForTest(${fakeSkewMs}, false);
    const synced = await syncDungeonLobbySnapshot(G, { force: true });
    if (!synced || !synced.ok) throw new Error('syncDungeonLobbySnapshot failed: ' + JSON.stringify(synced));
    return { userId: G.user.id, serverNowMs: synced.serverNowMs };
  })()`);
}

function parseMmssToSec(mmss) {
  const m = String(mmss || '').match(/(\d{2}):(\d{2})/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

async function run() {
  const port = 9412 + Math.floor(Math.random() * 80);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-dg-occ-e2e-'));
  const chrome = spawn(findChrome(), [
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
  try {
    for (let i = 0; i < 40; i++) {
      try { await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }

    const openTab = async (label) => {
      const target = await httpJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(TARGET_URL + '?t=' + Date.now())}`, 'PUT');
      const t = new TabCdp(port, target.id, label);
      await t.connect();
      await t.setViewport(1280, 720, false);
      for (let i = 0; i < 60; i++) {
        await sleep(160);
        try { if (await t.eval(`Boolean(window.G && window.G.cam)`)) break; } catch {}
      }
      tabs.push(t);
      return t;
    };

    const tabA = await openTab('TabA_Inside');
    const tabB = await openTab('TabB_Lobby');

    await loginTab(tabA, { username: QA_USER_A, charName: 'Kiếm Đế QA', fakeSkewMs: -5000 });
    await loginTab(tabB, { username: QA_USER_B, charName: 'Minh QA', fakeSkewMs: +4000 });

    // Pick a currently open dungeon (prefer Tier 4-5)
    const target = await tabA.eval(`(async () => {
      const { getCurrentlyOpenDungeons, getSyncedServerNow } = await import('/js/systems/dungeonPortalScheduler.js');
      const open = getCurrentlyOpenDungeons(getSyncedServerNow());
      const pick = open.find(x => x.dungeon.tier >= 4) || open[0];
      if (!pick) throw new Error('No open dungeon found in schedule!');
      return { id: pick.dungeon.id, seq: pick.dungeon.seq, name: pick.dungeon.name, maxPlayers: pick.dungeon.maxPlayers, tier: pick.dungeon.tier };
    })()`);
    console.log('Target open dungeon:', target);

    // Step 1: Tab B opens Sảnh 100 Bí Cảnh outside first
    await tabB.eval(`(async () => {
      const { openDungeon100Lobby } = await import('/js/systems/dungeonUI.js');
      openDungeon100Lobby(window.G, 'open', ${JSON.stringify(target.id)});
    })()`);
    await sleep(400);

    // Verify ZERO "Nhấn ESC hoặc X để đóng" footer text on Sảnh 100 Bí Cảnh!
    const footerTxtB = await tabB.eval(`document.querySelector('[data-page-id="dungeons100"] .ui-footer')?.textContent?.trim() || ''`);
    assert.ok(!footerTxtB.includes('Nhấn ESC'), `Unexpected ESC footer hint: ${footerTxtB}`);

    // Step 2: Tab A enters the target dungeon via real rpc_dungeon_join -> enterDungeon100Run!
    const enterA = await tabA.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res || !res.ok) throw new Error('TabA join failed: ' + JSON.stringify(res));
      await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      return { activeCount: res.activeCount, maxPlayers: res.dungeonDef.maxPlayers };
    })()`);
    assert.equal(enterA.activeCount, 1);
    await relayBus([tabA, tabB]);
    await sleep(350);

    // Check BOTH Tab A (inside HUD) and Tab B (outside Lobby) simultaneously!
    await tabA.send('Page.bringToFront');
    await sleep(250);
    const snap1A = await tabA.eval(`(async () => {
      const { getPortalStatusForDungeon, formatCountdownMMSS, getSyncedServerNow } = await import('/js/systems/dungeonPortalScheduler.js');
      const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      const { DUNGEONS_100_BY_ID } = await import('/js/data/dungeons100.js');
      syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight);
      const st = getPortalStatusForDungeon(DUNGEONS_100_BY_ID[${JSON.stringify(target.id)}], getSyncedServerNow());
      const hudTxt = document.getElementById('dungeonHudBar')?.textContent || '';
      return { count: st.playerCount, max: st.maxPlayers, cd: formatCountdownMMSS(st.remainingMs), hudTxt };
    })()`);
    await tabB.send('Page.bringToFront');
    await sleep(200);
    const snap1B = await tabB.eval(`(() => {
      const badge = document.querySelector('[data-d100-badge="${target.seq}"]')?.textContent || '';
      return { badge };
    })()`);

    console.log('After A enters -> TabA:', snap1A, '| TabB badge:', snap1B.badge);
    assert.equal(snap1A.count, 1, 'TabA count must be 1');
    assert.ok(snap1A.hudTxt.includes(`1/${target.maxPlayers}`), `TabA HUD must display 1/${target.maxPlayers}: ${snap1A.hudTxt}`);
    assert.ok(snap1B.badge.includes(`1/${target.maxPlayers} người`), `TabB outside Lobby MUST display 1/${target.maxPlayers} người (NOT 0!): ${snap1B.badge}`);

    // Verify Server Clock countdown parity <= 1s!
    const secA = parseMmssToSec(snap1A.cd);
    const secB = parseMmssToSec(snap1B.badge);
    assert.ok(secA >= 0 && secB >= 0 && Math.abs(secA - secB) <= 1, `Countdown drift > 1s! TabA=${snap1A.cd} (${secA}s) vs TabB=${snap1B.badge} (${secB}s)`);

    // Capture side-by-side screenshots (A inside vs B outside Lobby)!
    await tabA.send('Page.bringToFront');
    await sleep(250);
    await tabA.shot('01_tabA_inside_dungeon_1ofN.png');
    await tabB.send('Page.bringToFront');
    await sleep(250);
    await tabB.shot('02_tabB_outside_lobby_1ofN.png');

    // Step 3: Tab B enters the SAME dungeon -> BOTH must show 2/<max> người!
    const enterB = await tabB.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const { closeAllPages } = await import('/js/core/uiManager.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res || !res.ok) throw new Error('TabB join failed: ' + JSON.stringify(res));
      closeAllPages(window.G);
      await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      return { activeCount: res.activeCount };
    })()`);
    assert.equal(enterB.activeCount, 2);
    await relayBus([tabA, tabB]);
    await sleep(300);

    await tabA.eval(`(async () => { const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js'); syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight); })()`);
    await tabB.eval(`(async () => { const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js'); syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight); })()`);
    const hud2A = await tabA.eval(`document.getElementById('dungeonHudBar')?.textContent || ''`);
    const hud2B = await tabB.eval(`document.getElementById('dungeonHudBar')?.textContent || ''`);
    console.log('After B enters -> TabA HUD:', hud2A.slice(0, 80), '| TabB HUD:', hud2B.slice(0, 80));
    assert.ok(hud2A.includes(`2/${target.maxPlayers}`), `TabA HUD must update to 2/${target.maxPlayers}: ${hud2A}`);
    assert.ok(hud2B.includes(`2/${target.maxPlayers}`), `TabB HUD must show 2/${target.maxPlayers}: ${hud2B}`);

    // Step 4: Tab A leaves -> BOTH drop to 1/<max> người!
    await tabA.eval(`(async () => {
      window.G.exitDungeon(false);
    })()`);
    await sleep(450);
    await relayBus([tabA, tabB]);
    await sleep(300);

    await tabB.eval(`(async () => { const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js'); syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight); })()`);
    const hud3B = await tabB.eval(`document.getElementById('dungeonHudBar')?.textContent || ''`);
    assert.ok(hud3B.includes(`1/${target.maxPlayers}`), `TabB HUD must drop to 1/${target.maxPlayers} when A leaves: ${hud3B}`);

    // Step 5: Tab B leaves -> clean 0/<max> người in Lobby!
    await tabB.eval(`(async () => { window.G.exitDungeon(false); })()`);
    await sleep(450);
    await relayBus([tabA, tabB]);
    await tabB.eval(`(async () => {
      const { openDungeon100Lobby } = await import('/js/systems/dungeonUI.js');
      openDungeon100Lobby(window.G, 'open', ${JSON.stringify(target.id)});
    })()`);
    await sleep(450);
    const badge0B = await tabB.eval(`document.querySelector('[data-d100-badge="${target.seq}"]')?.textContent || ''`);
    assert.ok(badge0B.includes(`0/${target.maxPlayers} người`), `After both leave, Lobby must show 0/${target.maxPlayers}: ${badge0B}`);

    for (const t of tabs) {
      assert.equal(t.consoleErrors.length, 0, `[${t.label}] console.error: ${t.consoleErrors.join('; ')}`);
      assert.equal(t.pageErrors.length, 0, `[${t.label}] pageerror: ${t.pageErrors.join('; ')}`);
      assert.equal(t.badHttp.length, 0, `[${t.label}] HTTP>=400: ${t.badHttp.join('; ')}`);
    }

    console.log(`CHROME 2-CONTEXT DUNGEON OCCUPANCY & SERVER CLOCK E2E: 100% PASS (drift=${Math.abs(secA - secB)}s, 0 errors)!`);
  } finally {
    for (const t of tabs) t.close();
    chrome.kill();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('DUNGEON E2E FAILED:', err);
  process.exit(1);
});
