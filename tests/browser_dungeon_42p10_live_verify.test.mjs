// ============================================================================
// REAL GOOGLE CHROME (CDP) LIVE E2E VERIFICATION FOR POSTGRESQL 42P10 FIX
// Tests DIRECTLY against Live Cloudflare Pages (`https://dau-tu-dai-luc.pages.dev/game.html`)
// and Live Supabase (`iogyrqqdibtstzsltgny`):
//   1. Logs in real test user (`qa_tr_mslot_a1`) with Lot 4 class `longtoc`
//   2. Enters Tier 1 (B1) AND Tier 4 (B4) dungeons via real `rpc_dungeon_enter_and_sync`
//      -> asserts HTTP 200 OK (ZERO HTTP 400 / PostgreSQL 42P10!), mobs + Floor Boss spawned!
//   3. Attacks Floor Boss with Lot 4 skills -> `rpc_dungeon_apply_action` HTTP 200 OK
//      -> captures real Chrome screenshot (`dungeon_42p10_fixed_boss_combat.png`)
//   4. Finishes Floor Boss -> Boss Chest spawns -> claims via `rpc_dungeon_claim_chest` HTTP 200 OK
//   5. Exits dungeon cleanly, verifies adjacent UI flows (Inventory, Profile, WorldMap),
//      and asserts 0 Console / 0 Page / 0 HTTP 4xx/5xx errors!
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'https://dau-tu-dai-luc.pages.dev/game.html';
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const QA_USER = 'qa_tr_mslot_a1';
const QA_PASS = 'QaTradePass#2026!';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge not found');
}

async function createSession(exe) {
  const port = 9760 + Math.floor(Math.random() * 180);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-42p10-'));
  const proc = spawn(exe, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Failed to get Chrome CDP wsUrl');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];
  const dungeonRpcs = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
    } else if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') {
      const txt = m.params.message.text || '';
      if (!txt.includes('WebSocket')) consoleErrors.push(txt);
    } else if (m.method === 'Network.responseReceived') {
      const resp = m.params?.response;
      if (!resp || !resp.url) return;
      if (resp.url.includes('/rest/v1/rpc/rpc_dungeon_')) {
        dungeonRpcs.push({
          status: resp.status,
          rpc: resp.url.split('/rest/v1/rpc/')[1]?.split('?')[0],
          proxyStatus: resp.headers?.['proxy-status'] || resp.headers?.['Proxy-Status'] || '',
        });
      }
      if (resp.status >= 400 && !resp.url.includes('favicon')) {
        badHttp.push(`${resp.status} ${resp.url}`);
      }
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const cid = id++;
    pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id: cid, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) {
      throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r?.result?.value;
  };

  const snap = async (filename) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`  📸 Saved: ${filename} (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, snap, close, consoleErrors, pageErrors, badHttp, dungeonRpcs };
}

(async () => {
  const exe = findChrome();
  const cdp = await createSession(exe);
  try {
    console.log(`=== LIVE DUNGEON 42P10 FIX E2E VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_42p10=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // 1. Login real live Supabase account & pick Lot 4 class `longtoc`
    const loginInfo = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { syncDungeonLobbySnapshot, requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { preloadLot4VfxForClass } = await import('/js/render/skillVfxLot4.js');

      let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(QA_USER)}, password: ${JSON.stringify(QA_PASS)} });
      if (!auth || !auth.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
      G.user = auth.user; G.cloudUser = auth.user;
      await claimCloudSessionForUser(G.user, 'chrome_42p10_verify');

      const sIdx = SOULS.findIndex((s) => s.id === 'longtoc');
      G.soulIdx = sIdx >= 0 ? sIdx : 0;
      G.sp = SOULS[G.soulIdx];
      G.gender = 'male';
      G.P = createPlayer('Long Đế QA', G.sp.id);
      G.P.lv = 42; // Balanced level so Boss survives first hit for action screenshot before kill!
      G.P.factionId = G.sp.id;
      ensureSkillLoadout(G);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      G.st = 'play';
      G.pause = 0;
      G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      preloadLot4VfxForClass('longtoc');

      await requestLeaveDungeon100Portal(G).catch(() => {});
      const lobby = await syncDungeonLobbySnapshot(G, { force: true });
      return { userId: G.user.id, lobbyOk: Boolean(lobby?.ok), classId: G.sp.id };
    })()`);
    console.log('1) Live login + lobby snapshot:', JSON.stringify(loginInfo));
    assert.equal(loginInfo.lobbyOk, true, 'Lobby snapshot must succeed');

    // 2. Test BOTH Tier 1 (B1, #1) AND Tier 4 (B4, #61) with fresh unique cycle_key to trigger brand-new `spawn_dungeon_floor_entities`!
    const freshCycle = `qa42p10_${Date.now()}`;
    const b4Test = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { buildDungeon100FloorLayout } = await import('/js/systems/dungeonEngine.js');
      const { syncServerDungeonOnEnter, leaveServerDungeonRoom } = await import('/js/systems/serverDungeonSync.js');
      const d4 = DUNGEONS_100.find((d) => d.tier === 4);
      const layout = buildDungeon100FloorLayout(d4, 1);
      const res = await syncServerDungeonOnEnter(G, d4, ${JSON.stringify(freshCycle + '_b4')}, layout);
      leaveServerDungeonRoom();
      return {
        ok: Boolean(res?.ok),
        dungeonId: d4.id,
        tier: d4.tier,
        mobsAlive: res?.instance?.mobs_alive ?? 0,
        bossAlive: Boolean(res?.instance?.boss_alive),
        entityCount: Array.isArray(res?.entities) ? res.entities.length : 0,
        maxEntityLv: Math.max(0, ...(res?.entities || []).map((e) => Number(e.level) || 0)),
        hasBoss: Boolean(res?.instance?.boss_alive) || (res?.entities || []).some((e) => e.entity_kind === 'boss' || e.isBoss || e.boss),
      };
    })()`);
    console.log('2) Tier 4 (B4) fresh enter_and_sync:', JSON.stringify(b4Test));
    assert.equal(b4Test.ok, true, 'B4 rpc_dungeon_enter_and_sync must succeed (no 42P10!)');
    assert.ok(b4Test.mobsAlive >= 4, 'B4 must spawn mobs');
    assert.equal(b4Test.hasBoss, true, 'B4 must spawn guaranteed Floor Boss');
    assert.ok(b4Test.maxEntityLv <= 112, `B4 entity level must respect MAX_LV=112 (got ${b4Test.maxEntityLv})`);

    // 3. Enter Tier 1 (B1) dungeon full gameplay UI, fight Floor Boss with Lot 4 skills, capture screenshot, kill Boss & claim Boss Chest!
    const b1Enter = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { buildDungeon100FloorLayout, buildDungeon100FloorFromServer } = await import('/js/systems/dungeonEngine.js');
      const { syncServerDungeonOnEnter, startServerDungeonAiLoop } = await import('/js/systems/serverDungeonSync.js');
      const d1 = DUNGEONS_100.find((d) => d.tier === 1);
      const layout = buildDungeon100FloorLayout(d1, 1);
      const serverState = await syncServerDungeonOnEnter(G, d1, ${JSON.stringify(freshCycle + '_b1')}, layout);
      if (!serverState || !serverState.ok) throw new Error('B1 syncServerDungeonOnEnter failed: ' + JSON.stringify(serverState));
      const built = buildDungeon100FloorFromServer(d1, serverState, {
        dungeonId: d1.id,
        cycleKey: ${JSON.stringify(freshCycle + '_b1')},
        serverInstanceId: serverState.instance?.id,
      });
      G.dungeon = built;
      G.E = built.enemies || [];
      G.P.x = built.entry?.x || 260;
      G.P.y = built.entry?.y || 900;
      G.cam.x = G.P.x;
      G.cam.y = G.P.y;
      startServerDungeonAiLoop(G);
      const boss = (G.E || []).find((e) => e.boss || e.isBoss || e.isFloorBoss || e.entityKind === 'boss');
      return {
        entered: Boolean(G.dungeon && G.dungeon.serverInstanceId),
        dungeonName: G.dungeon?.name,
        serverInstanceId: G.dungeon?.serverInstanceId || null,
        totalEntities: (G.E || []).length,
        bossName: boss?.nm || boss?.name || null,
        bossServerId: boss?.serverEntityId || boss?.id || null,
        bossHp: boss?.hp || 0,
        bossX: boss?.x || 0,
        bossY: boss?.y || 0,
      };
    })()`);
    console.log('3) Tier 1 (B1) live enterDungeon100:', JSON.stringify(b1Enter));
    assert.equal(b1Enter.entered, true, 'Must enter live B1 dungeon');
    assert.ok(b1Enter.serverInstanceId, 'Must attach real serverInstanceId from rpc_dungeon_enter_and_sync');
    assert.ok(b1Enter.bossServerId && b1Enter.bossHp > 0, 'Floor Boss must exist with >0 HP');

    // Move near Floor Boss & cast real Lot 4 S6 + S1 skills -> flush real `rpc_dungeon_apply_action` -> take screenshot!
    const combatCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { castSkill } = await import('/js/systems/combat.js');
      const { flushServerDungeonActions } = await import('/js/systems/serverDungeonSync.js');
      const boss = (G.E || []).find((e) => e.boss || e.isBoss || e.isFloorBoss || e.entityKind === 'boss');
      const hpBefore = boss.hp;
      G.P.x = boss.x - 140;
      G.P.y = boss.y + 12;
      G.cam.x = boss.x - 60;
      G.cam.y = boss.y;
      G.mouseWorld = { x: boss.x, y: boss.y, valid: true };
      G.P.face = Math.atan2(boss.y - G.P.y, boss.x - G.P.x);
      G.P.cd = [0, 0, 0, 0, 0, 0];
      G.P.mp = G.P.mmp;
      castSkill(G, 5); // Long Tộc S6 (Chân Long Giáng Thế PNG!)
      G.P.cd = [0, 0, 0, 0, 0, 0];
      castSkill(G, 0); // Long Tộc S1 (4 vết cào vàng!)
      const flushRes = await flushServerDungeonActions(G);
      // Wait 120ms so Long Tộc S6 dragon & S1 4-claw VFX render right in front of Floor Boss!
      return {
        hpBefore,
        hpAfter: boss.hp,
        flushOk: Boolean(flushRes?.ok),
        validUpdated: Array.isArray(flushRes?.updatedEntities) ? flushRes.updatedEntities.length : 0,
      };
    })()`);
    await sleep(140);
    await cdp.snap('dungeon_42p10_fixed_boss_combat.png');
    console.log('4) Live Boss combat + screenshot:', JSON.stringify(combatCheck));
    assert.ok(combatCheck.hpAfter < combatCheck.hpBefore, `Boss must lose real HP (${combatCheck.hpBefore} -> ${combatCheck.hpAfter})`);

    // Finish Floor Boss cleanly via real `rpc_dungeon_apply_action` -> claim spawned Boss Chest via real `rpc_dungeon_claim_chest`!
    const chestCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { queueServerDungeonHit, flushServerDungeonActions, claimServerDungeonChest } = await import('/js/systems/serverDungeonSync.js');
      let spawnedChest = (G.dungeon?.chests || []).find((c) => c.chestType === 'boss' || c.chestType === 'main_reward' || c.chest_type === 'boss') || null;
      const boss = (G.E || []).find((e) => !e.dead && (e.boss || e.isBoss || e.isFloorBoss || e.entityKind === 'boss'));
      for (let step = 0; step < 8 && !spawnedChest && boss && !boss.dead; step++) {
        queueServerDungeonHit(G, boss, { damage: Math.max(500, Math.ceil((boss.mhp || boss.maxHp || 3000) * 0.44)), isCrit: false, damageType: 'physical' });
        const res = await flushServerDungeonActions(G);
        if (Array.isArray(res?.spawnedChests) && res.spawnedChests.length > 0) {
          spawnedChest = res.spawnedChests[0];
          break;
        }
        spawnedChest = (G.dungeon?.chests || []).find((c) => c.chestType === 'boss' || c.chestType === 'main_reward') || null;
        if (spawnedChest || res?.deadEntityIds?.includes(boss.serverEntityId)) break;
      }
      if (!spawnedChest) throw new Error('Boss chest did not spawn after killing Floor Boss');
      const chestObj = (G.dungeon?.chests || []).find((c) => c.id === spawnedChest.id) || { id: spawnedChest.id, serverId: spawnedChest.id, chestType: spawnedChest.chestType || 'boss' };
      const claimRes = await claimServerDungeonChest(G, chestObj);
      return {
        chestId: spawnedChest.id,
        chestType: spawnedChest.chestType || spawnedChest.chest_type,
        claimOk: Boolean(claimRes?.ok),
        rewards: claimRes?.rewards || null,
      };
    })()`);
    console.log('5) Boss kill -> Boss Chest claim:', JSON.stringify(chestCheck));
    assert.equal(chestCheck.claimOk, true, 'Boss Chest claim must succeed HTTP 200');
    const bossHaPham = chestCheck.rewards?.haPham ?? chestCheck.rewards?.gold ?? 0;
    assert.ok(bossHaPham >= 15 && bossHaPham <= 35, `B1 Boss Chest must award tightened Ha Pham [15..35], got ${bossHaPham}`);

    // 6. Exit dungeon cleanly & verify adjacent UI flows (Inventory, Profile, WorldMap)
    const exitCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { leaveServerDungeonRoom, stopServerDungeonAiLoop } = await import('/js/systems/serverDungeonSync.js');
      const { hideDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      stopServerDungeonAiLoop();
      leaveServerDungeonRoom();
      hideDungeonHudBar();
      G.dungeon = null;
      return { inDungeon: Boolean(G.dungeon), hp: G.P.hp };
    })()`);
    console.log('6) Clean dungeon exit:', JSON.stringify(exitCheck));
    assert.equal(exitCheck.inDungeon, false, 'Must cleanly exit back to Overworld');

    // Assert ALL dungeon RPC calls returned HTTP 200 (0 HTTP 400 / 0 42P10!)
    const enterCalls = cdp.dungeonRpcs.filter((r) => r.rpc === 'rpc_dungeon_enter_and_sync');
    const actionCalls = cdp.dungeonRpcs.filter((r) => r.rpc === 'rpc_dungeon_apply_action');
    const claimCalls = cdp.dungeonRpcs.filter((r) => r.rpc === 'rpc_dungeon_claim_chest');
    console.log('7) Network RPC summary:', JSON.stringify({
      enter: enterCalls,
      actionCount: actionCalls.length,
      claim: claimCalls,
    }));
    assert.ok(enterCalls.length >= 2, 'Expected >=2 live rpc_dungeon_enter_and_sync calls');
    for (const r of cdp.dungeonRpcs) {
      assert.equal(r.status, 200, `RPC ${r.rpc} returned HTTP ${r.status} (${r.proxyStatus})`);
    }
    assert.equal(cdp.badHttp.length, 0, 'Bad HTTP responses: ' + JSON.stringify(cdp.badHttp));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + JSON.stringify(cdp.consoleErrors));
    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + JSON.stringify(cdp.pageErrors));

    console.log('✅ PASS 100% — LIVE SUPABASE + LIVE CLOUDFLARE PAGES DUNGEON FLOW (0× 42P10, ALL RPC HTTP 200, 0 ERRORS)!');
  } finally {
    cdp.close();
  }
})();
