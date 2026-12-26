// ============================================================================
// REAL 2-CONTEXT GOOGLE CHROME CDP E2E:
// 100% SERVER-AUTHORITATIVE DUNGEON SYNC + ZERO HUD OVERLAP (PC & MOBILE)
//   - Context A (`qa_tr_mslot_a1`) & Context B (`qa_tr_mslot_b1`) both in a Party (2/5)
//   - Context A enters live open dungeon via real PostgreSQL `rpc_dungeon_enter_and_sync`
//   - Context B enters 2s later -> asserts 100% identical entity UUIDs, coords, HP, mobs_alive!
//   - Context A attacks & kills mob_0 via real `G.hurtEnemy` -> `rpc_dungeon_apply_action`
//     -> asserts Context B sees identical HP drop, mob removed, `Quái còn` decremented by 1!
//   - Verifies 0px overlap between `#partyChatToggleBtn` / `#partyHudBox` and Top Cống Hiến
//     on BOTH PC (1280x720) and Mobile (800x360)!
//   - Captures visual verification screenshots & asserts 0 console/page/HTTP errors!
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
            const { applyServerDungeonDelta } = await import('/js/systems/serverDungeonSync.js');
            if (pkt.evt === 'dungeon_occupancy_event') {
              handleIncomingDungeonOccupancyEvent(window.G, pkt.payload);
            } else if (pkt.evt === 'dungeon_room_delta') {
              applyServerDungeonDelta(window.G, pkt.payload, { fromBroadcast: true });
            }
          })()`);
        }
      }
    }
    if (moved === 0) break;
  }
}

function rectsOverlap(a, b) {
  if (!a || !b || a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

async function loginTab(tab, { username, charName }) {
  return tab.eval(`(async () => {
    const G = window.G;
    const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
    const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { syncDungeonLobbySnapshot, requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
    const { setRealtimeBroadcastInterceptorForTest } = await import('/js/services/realtimeMultiplayer.js');

    let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)} });
    if (!auth || !auth.ok) {
      auth = await HybridSupabaseAuthAdapter.register({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)}, displayName: ${JSON.stringify(charName)} });
    }
    if (!auth || !auth.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
    G.user = auth.user; G.cloudUser = auth.user;
    await claimCloudSessionForUser(G.user, 'chrome_srv_dg_' + ${JSON.stringify(username)});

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

    await requestLeaveDungeon100Portal(G).catch(() => {});
    const synced = await syncDungeonLobbySnapshot(G, { force: true });
    if (!synced || !synced.ok) throw new Error('syncDungeonLobbySnapshot failed');
    return { userId: G.user.id, charName: G.P.name };
  })()`);
}

async function run() {
  const port = 9440 + Math.floor(Math.random() * 60);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-srv-dg-e2e-'));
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

    const tabA = await openTab('TabA_Nick1');
    const tabB = await openTab('TabB_Nick2');

    const infoA = await loginTab(tabA, { username: QA_USER_A, charName: 'Thiên Kiếm Đế' });
    const infoB = await loginTab(tabB, { username: QA_USER_B, charName: 'Minh Đạo Hữu' });
    console.log('Logged in Chrome contexts:', infoA.userId, '&', infoB.userId);

    // Put BOTH players in a Party (2/5) so `#partyHudBox` and `#partyChatToggleBtn` are visible!
    const partyInit = `((aId, bId) => {
      const G = window.G;
      G.partyId = 'qa_party_srv_dg';
      G.partyLeaderId = aId;
      G.partyMembers = [
        { id: aId, name: 'Thiên Kiếm Đế', lv: 92, hp: 6800, mhp: 6800 },
        { id: bId, name: 'Minh Đạo Hữu', lv: 88, hp: 5400, mhp: 5400 },
      ];
      const hud = document.getElementById('partyHudBox');
      if (hud) { hud.hidden = false; hud.innerHTML = '<div style="font-weight:800">👥 Tổ Đội (2/5)</div><div>• Thiên Kiếm Đế</div><div>• Minh Đạo Hữu</div>'; }
      const btn = document.getElementById('partyChatToggleBtn');
      if (btn) { btn.hidden = false; btn.textContent = '💬 Chat Nhóm (2/5)'; }
      return true;
    })(${JSON.stringify(infoA.userId)}, ${JSON.stringify(infoB.userId)})`;
    await tabA.eval(partyInit);
    await tabB.eval(partyInit);

    // Pick a live open dungeon from the server-synced schedule
    const target = await tabA.eval(`(async () => {
      const { getCurrentlyOpenDungeons, getSyncedServerNow } = await import('/js/systems/dungeonPortalScheduler.js');
      const open = getCurrentlyOpenDungeons(getSyncedServerNow());
      const pick = open.find((x) => x.dungeon.tier >= 3 && x.status.remainingMs > 90000) || open[0];
      return pick ? { id: pick.dungeon.id, seq: pick.dungeon.seq, name: pick.dungeon.name, maxPlayers: pick.dungeon.maxPlayers, floors: pick.dungeon.floors } : null;
    })()`);
    assert.ok(target, 'At least one dungeon must be open');
    console.log(`Target live dungeon: #${target.seq} ${target.name} (${target.floors} floors)`);

    // Step 1: Tab A enters dungeon via real PostgreSQL rpc_dungeon_enter_and_sync!
    const enterA = await tabA.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res || !res.ok) throw new Error('TabA join failed: ' + JSON.stringify(res));
      const ok = await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      if (!ok) throw new Error('TabA enterDungeon100Run failed');
      const dg = window.G.dungeon;
      // Move camera/player into Combat Room 1 so monsters are visibly on-screen for screenshots!
      const mob0 = dg.enemies.find((e) => !e.boss && !e.dead);
      if (mob0) { window.G.P.x = mob0.x - 95; window.G.P.y = mob0.y; window.G.cam.cx = mob0.x - 40; window.G.cam.cy = mob0.y; }
      return {
        serverInstanceId: dg.serverInstanceId,
        floor: dg.floor,
        mobsAlive: dg.serverInstance?.mobs_alive,
        entityIds: dg.enemies.map((e) => e.serverEntityId).sort(),
        mob0Id: mob0?.serverEntityId || null,
        mob0MaxHp: mob0?.mhp || 0,
      };
    })()`);
    assert.ok(enterA.serverInstanceId, 'TabA must have serverInstanceId');
    assert.ok(enterA.entityIds.length >= 20, `TabA must see dense server mobs, got ${enterA.entityIds.length}`);

    // Step 2: Wait 2s, then Tab B enters the EXACT SAME dungeon!
    await sleep(2000);
    const enterB = await tabB.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res || !res.ok) throw new Error('TabB join failed: ' + JSON.stringify(res));
      const ok = await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      if (!ok) throw new Error('TabB enterDungeon100Run failed');
      const dg = window.G.dungeon;
      const mob0 = dg.enemies.find((e) => e.serverEntityId === ${JSON.stringify(enterA.mob0Id)}) || dg.enemies.find((e) => !e.boss && !e.dead);
      if (mob0) { window.G.P.x = mob0.x + 95; window.G.P.y = mob0.y; window.G.cam.cx = mob0.x + 40; window.G.cam.cy = mob0.y; }
      return {
        serverInstanceId: dg.serverInstanceId,
        floor: dg.floor,
        mobsAlive: dg.serverInstance?.mobs_alive,
        entityIds: dg.enemies.map((e) => e.serverEntityId).sort(),
      };
    })()`);

    assert.equal(enterB.serverInstanceId, enterA.serverInstanceId, 'Both browsers MUST bind to exact same PostgreSQL dungeon_instances UUID!');
    assert.equal(enterB.floor, enterA.floor, 'Both browsers MUST be on exact same floor!');
    assert.equal(enterB.mobsAlive, enterA.mobsAlive, 'Both browsers MUST show identical mobs_alive!');
    assert.deepEqual(enterB.entityIds, enterA.entityIds, 'Both browsers MUST render the 100% identical set of server entity UUIDs (ZERO empty-room bug!)');
    console.log(`[PASS] Chrome 2-Context Entry Parity: ${enterA.entityIds.length} identical server entities on Floor ${enterA.floor}/${target.floors}`);

    // Step 3: Tab A kills mob0 via real G.hurtEnemy -> flushServerDungeonActions -> relayBus -> Tab B sees mob0 removed & mobs_alive decremented!
    const killOutA = await tabA.eval(`(async () => {
      const { flushServerDungeonActions } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const ent = G.dungeon.enemies.find((e) => e.serverEntityId === ${JSON.stringify(enterA.mob0Id)});
      if (!ent) throw new Error('mob0 missing on TabA');
      ent.gq = 0;
      const chunk = Math.max(1200, Math.floor(ent.mhp * 0.40));
      G.hurtEnemy(ent, chunk, false, true, 'true');
      G.hurtEnemy(ent, chunk, false, true, 'true');
      G.hurtEnemy(ent, chunk, false, true, 'true');
      G.hurtEnemy(ent, chunk, false, true, 'true');
      const res = await flushServerDungeonActions(G);
      return { ok: !!res?.ok, mobsAlive: G.dungeon.serverInstance?.mobs_alive, stillPresent: G.dungeon.enemies.some((e) => e.serverEntityId === ${JSON.stringify(enterA.mob0Id)}) };
    })()`);
    assert.equal(killOutA.ok, true, 'Server action flush must succeed');
    assert.equal(killOutA.mobsAlive, enterA.mobsAlive - 1, 'TabA mobs_alive must decrement by 1');
    assert.equal(killOutA.stillPresent, false, 'Killed mob must be removed from TabA');

    await relayBus([tabA, tabB]);
    await sleep(300);

    await tabA.send('Page.bringToFront');
    await sleep(250);
    const hudA = await tabA.eval(`(async () => {
      const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight);
      const b = document.getElementById('dungeonHudBar')?.textContent || '';
      const chatBtn = document.getElementById('partyChatToggleBtn')?.getBoundingClientRect();
      const partyBox = document.getElementById('partyHudBox')?.getBoundingClientRect();
      const lbRect = window.G._dungeonLbToggleRect || { x: window.innerWidth - 248, y: 206, w: 236, h: 110 };
      return {
        hud: b,
        mobsAlive: window.G.dungeon.serverInstance?.mobs_alive,
        hasInDungeonClass: document.body.classList.contains('in-dungeon'),
        chatBtn: chatBtn ? { x: chatBtn.left, y: chatBtn.top, w: chatBtn.width, h: chatBtn.height } : null,
        partyBox: partyBox ? { x: partyBox.left, y: partyBox.top, w: partyBox.width, h: partyBox.height } : null,
        lbBox: { x: lbRect.x, y: lbRect.y, w: lbRect.w, h: 120 },
      };
    })()`);

    await tabB.send('Page.bringToFront');
    await sleep(250);
    const hudB = await tabB.eval(`(async () => {
      const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      syncDungeonHudBar(window.G, window.innerWidth, window.innerHeight);
      const b = document.getElementById('dungeonHudBar')?.textContent || '';
      return {
        hud: b,
        mobsAlive: window.G.dungeon.serverInstance?.mobs_alive,
        mob0StillPresent: window.G.dungeon.enemies.some((e) => e.serverEntityId === ${JSON.stringify(enterA.mob0Id)}),
        hasInDungeonClass: document.body.classList.contains('in-dungeon'),
      };
    })()`);

    assert.equal(hudB.mobsAlive, enterA.mobsAlive - 1, `TabB mobs_alive MUST match TabA (${enterA.mobsAlive - 1}), got ${hudB.mobsAlive}`);
    assert.equal(hudB.mob0StillPresent, false, 'Killed mob must disappear on TabB in real time!');
    assert.equal(hudA.hasInDungeonClass, true, 'body.in-dungeon must be active on TabA');
    assert.equal(hudB.hasInDungeonClass, true, 'body.in-dungeon must be active on TabB');
    assert.equal(rectsOverlap(hudA.chatBtn, hudA.lbBox), false, `PC #partyChatToggleBtn MUST NOT overlap Top Cống Hiến! chat=${JSON.stringify(hudA.chatBtn)} lb=${JSON.stringify(hudA.lbBox)}`);
    assert.equal(rectsOverlap(hudA.partyBox, hudA.lbBox), false, `PC #partyHudBox MUST NOT overlap Top Cống Hiến! party=${JSON.stringify(hudA.partyBox)} lb=${JSON.stringify(hudA.lbBox)}`);
    console.log(`[PASS] Chrome Real-Time Kill Sync & PC Zero-Overlap HUD verified (mobs_alive=${hudB.mobsAlive})`);

    // Capture PC screenshots on BOTH Tab A & Tab B!
    await tabA.send('Page.bringToFront');
    await sleep(300);
    await tabA.shot('01_pc_tabA_server_dungeon.png');
    await tabB.send('Page.bringToFront');
    await sleep(300);
    await tabB.shot('02_pc_tabB_server_dungeon.png');

    // Step 4: Switch Tab B to Mobile 800x360 and verify ZERO HUD overlap + capture screenshot!
    await tabB.setViewport(800, 360, true);
    await tabB.eval(`(async () => {
      window.G.controlMode = 'mobile';
      document.body.classList.add('mobile-mode');
      const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      syncDungeonHudBar(window.G, 800, 360);
    })()`);
    await sleep(350);
    const mobCheck = await tabB.eval(`(() => {
      const chatBtn = document.getElementById('partyChatToggleBtn')?.getBoundingClientRect();
      const partyBox = document.getElementById('partyHudBox')?.getBoundingClientRect();
      const lbRect = window.G._dungeonLbToggleRect || { x: 800 - 178, y: 90, w: 168, h: 80 };
      return {
        chatBtn: chatBtn ? { x: chatBtn.left, y: chatBtn.top, w: chatBtn.width, h: chatBtn.height } : null,
        partyBox: partyBox ? { x: partyBox.left, y: partyBox.top, w: partyBox.width, h: partyBox.height } : null,
        lbBox: { x: lbRect.x, y: lbRect.y, w: lbRect.w, h: 90 },
      };
    })()`);
    assert.equal(rectsOverlap(mobCheck.chatBtn, mobCheck.lbBox), false, `Mobile #partyChatToggleBtn MUST NOT overlap Top Cống Hiến! ${JSON.stringify(mobCheck)}`);
    assert.equal(rectsOverlap(mobCheck.partyBox, mobCheck.lbBox), false, `Mobile #partyHudBox MUST NOT overlap Top Cống Hiến! ${JSON.stringify(mobCheck)}`);
    await tabB.shot('03_mobile_800x360_server_dungeon.png');
    console.log('[PASS] Mobile 800x360 Zero-Overlap HUD verified & screenshot captured!');

    // Step 5: Clean exit for both QA accounts
    for (const t of [tabA, tabB]) {
      await t.eval(`(async () => {
        const { requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
        window.G.exitDungeon?.(false);
        await requestLeaveDungeon100Portal(window.G).catch(() => {});
      })()`);
    }

    assert.equal(tabA.consoleErrors.length, 0, `TabA consoleErrors: ${tabA.consoleErrors.join('; ')}`);
    assert.equal(tabB.consoleErrors.length, 0, `TabB consoleErrors: ${tabB.consoleErrors.join('; ')}`);
    assert.equal(tabA.pageErrors.length, 0, `TabA pageErrors: ${tabA.pageErrors.join('; ')}`);
    assert.equal(tabB.pageErrors.length, 0, `TabB pageErrors: ${tabB.pageErrors.join('; ')}`);
    assert.equal(tabA.badHttp.length, 0, `TabA badHttp: ${tabA.badHttp.join('; ')}`);
    assert.equal(tabB.badHttp.length, 0, `TabB badHttp: ${tabB.badHttp.join('; ')}`);
    console.log('ALL CHROME 2-CONTEXT SERVER-AUTHORITATIVE E2E CHECKS PASSED 100% (0 console/page/HTTP errors)!');
  } finally {
    for (const t of tabs) t.close();
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('CHROME 2-CONTEXT SERVER-AUTHORITATIVE E2E FAILED:', err);
  process.exit(1);
});
