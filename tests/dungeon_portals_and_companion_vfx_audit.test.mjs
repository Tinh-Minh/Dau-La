// ============================================================================
// COMPREHENSIVE LIVE SUPABASE + REAL CHROME CDP E2E TEST (v2.16.12)
// Verifies ALL 4 Requirements:
//   Test #1: Floor 1 has ZERO Overworld Exit Portal (Server + Client + Canvas)
//   Test #2: Zero Forced Auto-Jump after Killing Boss (stays Floor 1 for 5s)
//            + Boss Chest & Next-Floor Gate separated by >= 260px (~405px)
//   Test #3: Manual Floor 1 -> Floor 2 -> Floor 1 preserves Unclaimed Boss Chest
//            AND prevents Boss Respawn (anti-farm) + shows `Cửa Về Tầng 1` on F2
//   Test #4: Companion / Disciple / Child Imparted Skill VFX (Lot 1–4 PNGs +
//            legacy save hydration + exact Companion origin + 0 Player MP/CD leak)
//   + Captures 3 real Chrome CDP screenshots for visual self-audit via read_file
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';

import { computeBossArenaChestAndGateCoords } from '../js/systems/dungeonEngine.js';
import { resolveTaughtSkillVfxMeta } from '../js/systems/skillTeaching.js';

const ROOT = path.resolve(process.cwd());
const TARGET_URL = process.env.TEST_GAME_URL || 'http://localhost:8080/game.html';
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const QA_USER = 'qa_tr_mslot_a1';
const QA_PASS = 'QaTradePass#2026!';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const REPORT = {
  staticIsolation: {},
  test1_floor1NoExit: {},
  test2_noAutoJumpAndSeparation: {},
  test3_twoWayFloorAndAntiFarm: {},
  test4_companionImpartedVfx: {},
  screenshots: [],
};

console.log('=== QA SUITE v2.16.12: MANUAL DUNGEON PORTALS + COMPANION VFX ===');

// ----------------------------------------------------------------------------
// STATIC + ISOLATION + UNIT VERIFICATION
// ----------------------------------------------------------------------------
{
  const sql032 = fs.readFileSync(
    path.join(ROOT, 'database/migration_032_dungeon_manual_floor_and_back_portal.sql'),
    'utf8'
  );
  const sqlNoComments = sql032.replace(/--[^\r\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(sqlNoComments), false, 'migration_032 MUST have ZERO DROP/DELETE/TRUNCATE');
  assert.ok(sql032.includes('CREATE OR REPLACE FUNCTION public.rpc_dungeon_change_floor'), 'migration_032 missing rpc_dungeon_change_floor');
  assert.ok(sql032.includes("'EXIT_PORTAL_DISABLED_ON_FLOOR_1'"), 'migration_032 must block Floor 1 exit portal');
  assert.ok(sql032.includes("'floorAdvanced', false"), 'rpc_dungeon_apply_action must NEVER force floorAdvanced: true');

  const diffFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const forbiddenPatterns = [
    /^assets\/sprites\/characters\//,
    /^assets\/sprites\/vfx\/lot[1-4]\//,
    /^assets\/sprites\/items\/sets\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/render\/hud\.js$/,
    /^js\/systems\/currencyStore\.js$/,
    /^js\/core\/currencyStore\.js$/,
  ];
  for (const f of diffFiles) {
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(f), false, `FORBIDDEN FILE MODIFIED vs main: ${f}`);
    }
  }

  // Unit-check Boss Arena separation math
  const coords = computeBossArenaChestAndGateCoords({ cx: 2980, cy: 900 });
  assert.ok(coords.distancePx >= 260, `Boss Chest vs Next Gate separation must be >= 260px, got ${coords.distancePx}px`);

  // Unit-check legacy taught skill VFX auto-hydration (missing vfxRecipeId!)
  const metaPhx = resolveTaughtSkillVfxMeta({ id: 'soul_hoaphuonghoang_0', name: 'Hỏa Phượng Xuyên Vân', type: 'proj' });
  assert.ok(metaPhx && metaPhx.vfxRecipeId, `Expected Lot 1 vfxRecipeId for Hỏa Phượng Xuyên Vân, got ${JSON.stringify(metaPhx)}`);
  const metaDrg = resolveTaughtSkillVfxMeta({ id: 'legacy_custom', name: 'Chân Long Giáng Thế', type: 'aoe' });
  assert.ok(metaDrg && metaDrg.vfxRecipeId, `Expected Lot 4 vfxRecipeId for Chân Long Giáng Thế, got ${JSON.stringify(metaDrg)}`);

  REPORT.staticIsolation = {
    sql032ZeroDestructive: true,
    forbiddenFilesModified: 0,
    bossChestGateDistancePx: coords.distancePx,
    hydratedPhoenixRecipe: metaPhx.vfxRecipeId,
    hydratedDragonRecipe: metaDrg.vfxRecipeId,
  };
  console.log(`  PASS: Static & Unit — 0 destructive SQL, 0 forbidden edits, BossChest<->Gate=${coords.distancePx}px, Legacy VFX hydrated (${metaPhx.vfxRecipeId}, ${metaDrg.vfxRecipeId})`);
}

// ----------------------------------------------------------------------------
// CHROME CDP HARNESS
// ----------------------------------------------------------------------------
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge executable not found');
}

async function createCdpSession(exe) {
  const port = 9680 + Math.floor(Math.random() * 180);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-v21612-'));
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
  if (!wsUrl) throw new Error('Failed to obtain Chrome CDP wsUrl');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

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

  const capturePng = async (filename) => {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
    REPORT.screenshots.push(outPath);
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, capturePng, close, consoleErrors, pageErrors, badHttp };
}

(async () => {
  const exe = findChrome();
  const cdp = await createCdpSession(exe);
  try {
    console.log(`=== CHROME CDP LIVE VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_v21612=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // Login real Supabase account and enter a fresh unique Dungeon instance for deterministic testing
    const enterTest = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const { changeServerDungeonFloor } = await import('/js/systems/serverDungeonSync.js');

      const auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(QA_USER)}, password: ${JSON.stringify(QA_PASS)} });
      if (!auth || !auth.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
      G.user = auth.user; G.cloudUser = auth.user;
      await claimCloudSessionForUser(G.user, 'chrome_v21612_audit');

      const sIdx = SOULS.findIndex((s) => s.id === 'hoaphuonghoang');
      G.soulIdx = sIdx >= 0 ? sIdx : 0;
      G.sp = SOULS[G.soulIdx];
      G.gender = 'female';
      G.P = createPlayer('QA_PortalsVfx', G.sp.id);
      G.P.lv = 90;
      G.P.factionId = G.sp.id;
      G.P.gold = 50000;
      ensureSkillLoadout(G.P, G.sp);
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
      await requestLeaveDungeon100Portal(G).catch(() => {});

      // Enter Dungeon #1 with a unique QA cycleKey so Floor 1 Boss is 100% fresh & alive!
      const dgDef = DUNGEONS_100[0];
      const uniqueCycle = 'qa_v21612_' + Date.now();
      const fakeOccupancy = {
        cycleKey: uniqueCycle,
        max_players: dgDef.maxPlayers || 30,
        player_count: 1,
        status: 'open_recruiting',
        gate_closes_at_ms: Date.now() + 900_000,
      };
      const ok = await enterDungeon100Run(G, dgDef, fakeOccupancy);
      if (!ok || !G.dungeon) throw new Error('Failed to enter fresh live dungeon');

      // Test #1: Try illegal Floor 0 exit via RPC -> MUST be rejected by Server!
      const floor0Res = await changeServerDungeonFloor(G, 0, null);
      // Also try illegal Floor 2 jump while Boss is still alive -> MUST be rejected by Server!
      const earlyFloor2Res = await changeServerDungeonFloor(G, 2, null);

      const dg = G.dungeon;
      return {
        floor: dg.floor,
        hasExitPortal: Boolean(dg.exit),
        hasPrevGate: Boolean(dg.prevFloorGate),
        nextGateOpenBeforeBoss: Boolean(dg.nextFloorGate?.open),
        floor0RejectedCode: floor0Res?.code || null,
        earlyFloor2RejectedCode: earlyFloor2Res?.code || null,
        hasAliveBoss: dg.enemies.some((e) => e.boss && !e.dead),
        instanceId: dg.serverInstanceId,
      };
    })()`);

    assert.equal(enterTest.floor, 1, 'Must start on Floor 1');
    assert.equal(enterTest.hasExitPortal, false, 'Floor 1 MUST have ZERO overworld exit portal (dg.exit === null)');
    assert.equal(enterTest.hasPrevGate, false, 'Floor 1 MUST have ZERO prevFloorGate');
    assert.equal(enterTest.nextGateOpenBeforeBoss, false, 'Next-Floor Gate MUST stay locked while Floor 1 Boss is alive');
    assert.equal(enterTest.floor0RejectedCode, 'EXIT_PORTAL_DISABLED_ON_FLOOR_1', `Server must reject targetFloor=0, got ${enterTest.floor0RejectedCode}`);
    assert.equal(enterTest.earlyFloor2RejectedCode, 'FLOOR_LOCKED_BOSS_ALIVE', `Server must reject premature Floor 2 jump, got ${enterTest.earlyFloor2RejectedCode}`);
    assert.equal(enterTest.hasAliveBoss, true, 'Fresh Floor 1 must have an alive Boss');
    REPORT.test1_floor1NoExit = enterTest;
    console.log('  PASS: Test #1 (Floor 1 No Exit Portal + Locked Gate) — dg.exit=null, Server rejected Floor 0 & premature Floor 2!');

    // ------------------------------------------------------------------------
    // TEST #2: KILL FLOOR 1 BOSS -> WAIT 5s (ZERO AUTO-JUMP) + CHECK DIST >= 260px
    // ------------------------------------------------------------------------
    const bossKillRes = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { flushServerDungeonActions } = await import('/js/systems/serverDungeonSync.js');
      const dg = G.dungeon;
      const boss = dg.enemies.find((e) => e.boss && !e.dead && e.serverEntityId);
      if (!boss) throw new Error('No alive Floor 1 Boss found');
      const bossId = boss.serverEntityId;

      // Move player safely near boss arena and slay Floor 1 Boss through real server-authoritative hits!
      G.P.x = dg.bossRoom.cx;
      G.P.y = dg.bossRoom.cy;
      G.cam.cx = dg.bossRoom.cx;
      G.cam.cy = dg.bossRoom.cy;

      for (let round = 0; round < 10; round++) {
        const curBoss = G.dungeon.enemies.find((e) => e.serverEntityId === bossId && !e.dead);
        if (!curBoss) break;
        G.hurtEnemy(curBoss, Math.max(5000, Math.ceil(curBoss.mhp * 0.44)), false, true, 'magic');
        await flushServerDungeonActions(G);
        await new Promise((r) => setTimeout(r, 120));
      }

      // MANDATORY 5-SECOND WAIT: prove ZERO forced auto-jump to Floor 2!
      await new Promise((r) => setTimeout(r, 5000));

      const afterDg = G.dungeon;
      const bossChest = (afterDg.chests || []).find((c) => c && (c.chestType === 'boss' || c.chestType === 'main_reward' || c.ownerUserId));
      const nextGate = afterDg.nextFloorGate;
      const dist = (bossChest && nextGate)
        ? Math.round(Math.hypot(bossChest.x - nextGate.x, bossChest.y - nextGate.y))
        : -1;

      // Center player & camera right between Boss Chest & Next-Floor Gate for crystal-clear Screenshot #1!
      G.P.x = afterDg.bossRoom.cx;
      G.P.y = afterDg.bossRoom.cy;
      G.cam.cx = afterDg.bossRoom.cx;
      G.cam.cy = afterDg.bossRoom.cy;
      await new Promise((r) => setTimeout(r, 180));

      return {
        floorAfter5s: afterDg.floor,
        stillHasExit: Boolean(afterDg.exit),
        bossStillAlive: afterDg.enemies.some((e) => e.boss && !e.dead),
        nextGateOpen: Boolean(nextGate?.open),
        nextGateCoords: nextGate ? { x: nextGate.x, y: nextGate.y } : null,
        bossChestId: bossChest ? bossChest.id : null,
        bossChestCoords: bossChest ? { x: bossChest.x, y: bossChest.y } : null,
        separationPx: dist,
      };
    })()`);

    assert.equal(bossKillRes.floorAfter5s, 1, `Player MUST stay on Floor 1 after 5s (ZERO forced auto-jump!), got Floor ${bossKillRes.floorAfter5s}`);
    assert.equal(bossKillRes.stillHasExit, false, 'Floor 1 must still have ZERO overworld exit portal');
    assert.equal(bossKillRes.bossStillAlive, false, 'Floor 1 Boss must be dead');
    assert.equal(bossKillRes.nextGateOpen, true, 'Next-Floor Gate (Cửa Xuống Tầng 2) MUST be unlocked after Floor 1 Boss dies');
    assert.ok(bossKillRes.bossChestId, 'Boss Chest MUST spawn on Floor 1');
    assert.ok(bossKillRes.separationPx >= 260, `Boss Chest <-> Next-Floor Gate distance MUST be >= 260px, got ${bossKillRes.separationPx}px`);
    REPORT.test2_noAutoJumpAndSeparation = bossKillRes;

    // Screenshot #1: Boss Arena Floor 1 showing Boss Chest & Next-Floor Gate separated clearly (>= 260px)!
    await cdp.capturePng('qa_v21612_floor1_boss_chest_and_next_gate.png');
    console.log(`  PASS: Test #2 (No Auto-Jump + Separation) — Still Floor 1 after 5s, BossChest<->Gate=${bossKillRes.separationPx}px (>=260px)!`);

    // ------------------------------------------------------------------------
    // TEST #3: MANUAL FLOOR 1 -> FLOOR 2 -> FLOOR 1 (PRESERVE UNCLAIMED CHEST & 0 BOSS RESPAWN!)
    // ------------------------------------------------------------------------
    const floor2Res = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { tryInteractDungeon100 } = await import('/js/systems/dungeonEngine.js');
      // Deliberately DO NOT open Floor 1 Boss Chest! Walk to Cửa Xuống Tầng 2 and press [E]!
      const ng = G.dungeon.nextFloorGate;
      G.P.x = ng.x;
      G.P.y = ng.y;
      const interacted = tryInteractDungeon100(G);
      // Wait for async rpc_dungeon_change_floor to finish
      for (let i = 0; i < 40; i++) {
        if (G.dungeon && G.dungeon.floor === 2) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const dg2 = G.dungeon;
      // Frame camera cleanly on Cửa Về Tầng 1 for Screenshot #2 (offset player so nametag never overlaps portal label)
      if (dg2?.prevFloorGate) {
        G.P.x = dg2.prevFloorGate.x + 155;
        G.P.y = dg2.prevFloorGate.y + 48;
        G.cam.cx = dg2.prevFloorGate.x + 140;
        G.cam.cy = dg2.prevFloorGate.y + 20;
      }
      await new Promise((r) => setTimeout(r, 200));
      return {
        interacted,
        floor: dg2?.floor,
        hasExitPortal: Boolean(dg2?.exit),
        prevGateOpen: Boolean(dg2?.prevFloorGate?.open),
        prevGateLabel: dg2?.prevFloorGate?.label || '',
        floor2MobsAlive: (dg2?.enemies || []).filter((e) => !e.boss && !e.dead).length,
        floor2HasBoss: (dg2?.enemies || []).some((e) => e.boss && !e.dead),
      };
    })()`);

    assert.equal(floor2Res.interacted, true, 'Interacting with Cửa Xuống Tầng 2 must succeed');
    assert.equal(floor2Res.floor, 2, `Must manually arrive on Floor 2, got ${floor2Res.floor}`);
    assert.equal(floor2Res.hasExitPortal, false, 'Floor 2 start room must have prevFloorGate, NOT overworld exit');
    assert.equal(floor2Res.prevGateOpen, true, 'Floor 2 MUST display open Cửa Về Tầng 1');
    assert.ok(floor2Res.prevGateLabel.includes('Cửa Về Tầng 1'), `Expected "Cửa Về Tầng 1", got "${floor2Res.prevGateLabel}"`);
    assert.equal(floor2Res.floor2HasBoss, true, 'Floor 2 must spawn its own Floor 2 Boss');

    // Screenshot #2: Floor 2 showing `Cửa Về Tầng 1` clearly!
    await cdp.capturePng('qa_v21612_floor2_return_gate.png');

    // Now manually return Floor 2 -> Floor 1 via `Cửa Về Tầng 1`!
    const returnFloor1Res = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { tryInteractDungeon100 } = await import('/js/systems/dungeonEngine.js');
      const pg = G.dungeon.prevFloorGate;
      G.P.x = pg.x;
      G.P.y = pg.y;
      const interacted = tryInteractDungeon100(G);
      for (let i = 0; i < 40; i++) {
        if (G.dungeon && G.dungeon.floor === 1) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const dg1 = G.dungeon;
      const targetChestId = ${JSON.stringify(bossKillRes.bossChestId)};
      const stillHasUnclaimedBossChest = (dg1?.chests || []).some((c) => c && String(c.id) === String(targetChestId) && c.status === 'active');
      const bossRespawned = (dg1?.enemies || []).some((e) => e.boss && !e.dead);
      const distFromNextGate = dg1?.nextFloorGate
        ? Math.round(Math.hypot(G.P.x - dg1.nextFloorGate.x, G.P.y - dg1.nextFloorGate.y))
        : -1;
      return {
        interacted,
        returnedFloor: dg1?.floor,
        stillHasUnclaimedBossChest,
        bossRespawned,
        nextGateStillOpen: Boolean(dg1?.nextFloorGate?.open),
        distFromNextGate,
      };
    })()`);

    assert.equal(returnFloor1Res.interacted, true, 'Interacting with Cửa Về Tầng 1 must succeed');
    assert.equal(returnFloor1Res.returnedFloor, 1, `Must return cleanly to Floor 1, got ${returnFloor1Res.returnedFloor}`);
    assert.equal(returnFloor1Res.stillHasUnclaimedBossChest, true, 'Unclaimed Floor 1 Boss Chest MUST still be waiting intact on Floor 1!');
    assert.equal(returnFloor1Res.bossRespawned, false, 'Floor 1 Boss MUST NOT respawn when returning (anti-farm)!');
    assert.equal(returnFloor1Res.nextGateStillOpen, true, 'Floor 1 Next-Floor Gate must remain unlocked');
    assert.ok(returnFloor1Res.distFromNextGate >= 140, `Return spawn must be safely away from Next-Floor Gate (>=140px), got ${returnFloor1Res.distFromNextGate}px`);

    REPORT.test3_twoWayFloorAndAntiFarm = { floor2: floor2Res, returnFloor1: returnFloor1Res };
    console.log(`  PASS: Test #3 (2-Way Floor Return & Anti-Farm) — F1->F2->F1 OK, Unclaimed Boss Chest preserved, 0 Boss Respawn, safe dist=${returnFloor1Res.distFromNextGate}px!`);

    // ------------------------------------------------------------------------
    // TEST #4: COMPANION / DISCIPLE / CHILD IMPARTED SKILL VFX + 0 PLAYER SIDE-EFFECTS
    // ------------------------------------------------------------------------
    const compVfxRes = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { updateDeployedRetinue } = await import('/js/entities/companion.js');
      const { preloadSkillVfxForClass } = await import('/js/render/skillVfxEngine.js');

      // Exit dungeon to Overworld combat area so we can clearly frame Player + Companion + Enemy + VFX!
      G.exitDungeon(false);
      await new Promise((r) => setTimeout(r, 250));

      // Place Player in open wild grassland well outside Thiên Thành safe zone!
      let baseX = 4800, baseY = 4800;
      G.P.x = baseX; G.P.y = baseY;
      if (G.isSafe()) {
        baseX = 6400; baseY = 6400;
        G.P.x = baseX; G.P.y = baseY;
      }
      G.cam.cx = baseX + 140; G.cam.cy = baseY;
      G.P.mp = 420;
      G.P.mmp = 500;
      G.P.cd = [0, 0, 0, 0, 0, 0, 0];
      G.P.orbitTimer = 0;

      // Preload Lot 1 (hoaphuonghoang) & Lot 4 (longtoc) PNG sprites
      preloadSkillVfxForClass('hoaphuonghoang');
      preloadSkillVfxForClass('longtoc');
      await new Promise((r) => setTimeout(r, 250));

      // Configure 1 deployed Disciple (legacy save WITHOUT vfxRecipeId -> proves auto-hydration!)
      // and 1 deployed Adult Child (Lot 4 Chân Long Giáng Thế!)
      G.P.sect = G.P.sect || {};
      G.P.sect.founded = true;
      G.P.sect.disciples = [{
        id: 'qa_disc_01',
        name: 'Đệ Tử Hỏa Phượng',
        sprite: 'disciple_heaven',
        lv: 60,
        atk: 120,
        hp: 2500,
        mhp: 2500,
        deployed: true,
        isPersonalDisciple: true,
        quality: 'heaven',
        learnedSkills: [
          { id: 'soul_hoaphuonghoang_0', name: 'Hỏa Phượng Xuyên Vân', type: 'proj', dmgMult: 2.2, range: 360, color: '#ff5722', cd: 4.0, masteryXp: 150 },
        ],
      }];
      G.P.family = G.P.family || {};
      G.P.family.children = [{
        id: 'qa_child_01',
        name: 'Long Nhi',
        gender: 'male',
        stage: 'adult',
        lv: 62,
        atk: 140,
        hp: 3000,
        mhp: 3000,
        deployed: true,
        quality: 'saint',
        learnedSkills: [
          { id: 'soul_longtoc_5', name: 'Chân Long Giáng Thế', type: 'aoe', dmgMult: 3.0, range: 320, color: '#f59e0b', cd: 8.0, masteryXp: 350 },
        ],
      }];

      // Spawn a target mob cleanly to the right of Companions (distinct from Player's position!)
      const dummyMob = {
        id: 'qa_vfx_target', nm: 'Hồn Thú Thử Chiêu', x: baseX + 320, y: baseY,
        r: 22, lv: 55, hp: 50000, mhp: 50000, maxHp: 50000,
        def: 20, physicalDef: 20, magicDef: 20, boss: false, dead: 0, t: 'wolf', sprite: 'mon_wolf_dark',
      };
      G.E = [dummyMob];
      G.FX.length = 0;
      G._companionVfxLog = [];

      // Sync retinue & position Disciple at (baseX+115, baseY-38) and Child at (baseX+130, baseY+46) — clearly offset from Player!
      updateDeployedRetinue(G, 0.016);
      const discFighter = G.retinue.find((r) => r.id === 'qa_disc_01');
      const childFighter = G.retinue.find((r) => r.id === 'qa_child_01');
      if (discFighter) { discFighter.x = baseX + 115; discFighter.y = baseY - 38; discFighter.skillCds = {}; }
      if (childFighter) { childFighter.x = baseX + 130; childFighter.y = baseY + 46; childFighter.skillCds = {}; }

      // Clear log & trigger ONE real combat frame so BOTH Companions fire their imparted Lot 1 & Lot 4 skills!
      G._companionVfxLog = [];
      G.FX.length = 0;
      const mpBefore = G.P.mp;
      const cdBefore = [...G.P.cd];
      const orbitBefore = G.P.orbitTimer;

      updateDeployedRetinue(G, 0.016);

      // Snapshot Player state synchronously RIGHT AFTER companion casts (before rAF passive MP regen runs)
      const mpUnchanged = G.P.mp === mpBefore;
      const cdUnchanged = JSON.stringify(G.P.cd) === JSON.stringify(cdBefore);
      const orbitUnchanged = G.P.orbitTimer === orbitBefore;

      const log = [...(G._companionVfxLog || [])];
      const fxCount = G.FX.length;
      const lotFxEntries = G.FX.filter((f) => f && f.vfxRecipeId).map((f) => ({
        vfxRecipeId: f.vfxRecipeId,
        x: Math.round(f.x),
        y: Math.round(f.y),
      }));

      // Let 2 animation frames paint the live VFX on Canvas before Screenshot #3!
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      return {
        isSafe: G.isSafe(),
        log,
        fxCount,
        lotFxEntries,
        playerPos: { x: Math.round(G.P.x), y: Math.round(G.P.y) },
        discPos: discFighter ? { x: Math.round(discFighter.x), y: Math.round(discFighter.y) } : null,
        childPos: childFighter ? { x: Math.round(childFighter.x), y: Math.round(childFighter.y) } : null,
        mpUnchanged,
        cdUnchanged,
        orbitUnchanged,
      };
    })()`);

    assert.equal(compVfxRes.isSafe, false, 'Test combat zone must be outside safe zone');
    assert.ok(compVfxRes.log.length >= 2, `Expected >= 2 companion skill VFX casts, got ${compVfxRes.log.length}`);
    const phxCast = compVfxRes.log.find((c) => c.vfxRecipeId === 'hph_s1_feather_converge');
    const drgCast = compVfxRes.log.find((c) => c.vfxRecipeId === 'lt_s6_oriental_dragon_spiral_dive');
    assert.ok(phxCast, `Expected Lot 1 Hỏa Phượng Xuyên Vân (hph_s1_feather_converge) companion VFX cast, log=${JSON.stringify(compVfxRes.log)}`);
    assert.ok(drgCast, `Expected Lot 4 Chân Long Giáng Thế (lt_s6_oriental_dragon_spiral_dive) companion VFX cast, log=${JSON.stringify(compVfxRes.log)}`);
    assert.equal(phxCast.casterType, 'companion', 'casterType must be companion');
    assert.ok(phxCast.castId.startsWith('compcast_'), `castId must use compcast_ prefix, got ${phxCast.castId}`);
    assert.ok(Math.hypot(phxCast.originX - compVfxRes.discPos.x, phxCast.originY - compVfxRes.discPos.y) <= 20, `VFX origin must match Disciple pos (${compVfxRes.discPos.x},${compVfxRes.discPos.y}), got (${phxCast.originX},${phxCast.originY})`);
    assert.ok(Math.hypot(phxCast.originX - compVfxRes.playerPos.x, phxCast.originY - compVfxRes.playerPos.y) >= 80, 'VFX origin must NOT mistakenly use Player coordinates!');
    assert.ok(compVfxRes.lotFxEntries.length >= 2, `Expected >= 2 bespoke Lot 1–4 VFX objects in G.FX, got ${compVfxRes.lotFxEntries.length}`);
    assert.equal(compVfxRes.mpUnchanged, true, 'Companion casting MUST NOT drain Player MP');
    assert.equal(compVfxRes.cdUnchanged, true, 'Companion casting MUST NOT modify Player skill cooldowns');
    assert.equal(compVfxRes.orbitUnchanged, true, 'Companion casting MUST NOT overwrite Player orbitTimer');

    // Screenshot #3: Companions firing vibrant Lot 1 & Lot 4 Imparted Skill VFX from their own coordinates!
    await cdp.capturePng('qa_v21612_companion_imparted_skill_vfx.png');
    REPORT.test4_companionImpartedVfx = {
      casts: compVfxRes.log.map((c) => ({ casterId: c.casterId, vfxRecipeId: c.vfxRecipeId, originX: c.originX, originY: c.originY, targetX: c.targetX, targetY: c.targetY })),
      lotFxCount: compVfxRes.lotFxEntries.length,
      playerStateUntouched: compVfxRes.mpUnchanged && compVfxRes.cdUnchanged && compVfxRes.orbitUnchanged,
    };
    console.log(`  PASS: Test #4 (Companion Imparted VFX) — ${phxCast.vfxRecipeId} & ${drgCast.vfxRecipeId} cast from exact Companion coords, 0 Player MP/CD side-effects!`);

    // Final Zero-Error Gate
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${JSON.stringify(cdp.pageErrors)}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >=400 errors: ${JSON.stringify(cdp.badHttp)}`);

    console.log('\n=== ALL 4 QA SUITES (v2.16.12) PASSED 100% (0 CONSOLE / 0 PAGE / 0 HTTP 4xx-5xx) ===');
    console.log(JSON.stringify(REPORT, null, 2));
  } finally {
    cdp.close();
  }
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
