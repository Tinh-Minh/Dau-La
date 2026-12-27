import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { selectCharacterSheetFrame } from '../js/render/hero8DirRenderer.js';
import { updateFacingWithHysteresis, stepLocomotion8Dir, createLocomotionState } from '../js/systems/locomotion8Dir.js';
import { computeNameplateZoomScale } from '../js/render/renderer.js';
import { stepSmoothServerMobInterpolation } from '../js/systems/dungeonEngine.js';
import { applyServerDungeonState } from '../js/systems/serverDungeonSync.js';
import { syncServerClock, computeAuthoritativeRemainingSec, _setWorldClockOffsetForTest } from '../js/core/worldClock.js';

const BASE_URL = 'http://127.0.0.1:8080';
const SHOT_DIR = process.env.SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

class TabCdp {
  constructor(wsUrl, label) {
    this.wsUrl = wsUrl;
    this.label = label;
    this.id = 1;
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
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
      } else if (m.method === 'Network.responseReceived') {
        const resp = m.params?.response;
        if (resp && resp.status >= 400 && resp.url && !resp.url.includes('favicon')) {
          this.badHttp.push(`${resp.status} ${resp.url}`);
        }
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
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
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

// ============================================================================
// PART 1: DETERMINISTIC UNIT AUDITS (TESTS #1, #2, #4)
// ============================================================================
async function runDeterministicUnitTests() {
  // TEST #1A: 120-frame walk FSM (must cycle >= 2 unique frames, ZERO Frame 3 Attack leak!)
  const loc = createLocomotionState(2);
  const seenWalkFrames = new Set();
  let frame3Count = 0;
  for (let i = 0; i < 120; i++) {
    stepLocomotion8Dir(loc, { dx: 1, dy: 0, actualSpeed: 210, dt: 1 / 60 });
    const col = selectCharacterSheetFrame({ animState: loc.animState, attacking: false, casting: false, animPhase: loc.animPhase });
    seenWalkFrames.add(col);
    if (col === 3) frame3Count++;
  }
  assert.ok(seenWalkFrames.size >= 2, `Walk MUST animate across multiple frames (anti-static-bandaid): got ${[...seenWalkFrames]}`);
  assert.equal(frame3Count, 0, 'Frame 3 (Attack) MUST NEVER appear during walk!');
  assert.equal(selectCharacterSheetFrame({ animState: 'run', attacking: true, animPhase: 1.5 }), 3, 'Frame 3 MUST appear during active attack!');
  assert.equal(selectCharacterSheetFrame({ animState: 'idle', attacking: false, animPhase: 2.3 }), 0, 'Idle MUST stay fixed on Frame 0!');

  // TEST #1B: 60-frame vertical walking with joystick noise |vx| <= 0.20 * maxSpeed -> 0 facing flips!
  let facing = 1;
  let flips = 0;
  const maxSpd = 210;
  for (let i = 0; i < 60; i++) {
    const noiseVx = Math.sin(i * 1.7) * 0.20 * maxSpd; // oscillates +/- 20% of maxSpeed
    const next = updateFacingWithHysteresis(facing, noiseVx, maxSpd);
    if (next !== facing) flips++;
    facing = next;
  }
  assert.equal(flips, 0, `Vertical movement with <=20% horizontal joystick noise MUST cause 0 facing flips, got ${flips}`);
  assert.equal(updateFacingWithHysteresis(1, -0.35 * maxSpd, maxSpd), -1, 'Explicit left motion (>28%) MUST flip cleanly');

  // TEST #1C: Zoom nameplate scaling clamp
  const z25 = computeNameplateZoomScale(2.5);
  assert.ok(z25 <= 0.6 && z25 >= 0.52, `At 2.5x zoom, nameScale must be clamped <= 0.6 (got ${z25})`);
  assert.equal(computeNameplateZoomScale(1.0), 1.0);
  console.log(`[PASS] Unit #1 (Walk FSM + Hysteresis + Zoom Nameplate): walkFrames=[${[...seenWalkFrames]}], frame3InWalk=0, verticalFlips=0, nameScale@2.5x=${z25}`);

  // TEST #2: 180-frame 60 FPS Mob Interpolation + 380px Player Dash + Stale entitySeq Rollback Guard
  const mobId = 'mob_smooth_test_1';
  const mob = {
    id: mobId,
    serverEntityId: mobId,
    isServerAuthoritative: true,
    x: 400, y: 900,
    homeX: 400, homeY: 900,
    serverX: 400, serverY: 900,
    serverVx: 160, serverVy: 0,
    moveSpeed: 165,
    aiState: 'chase',
    lastEntitySeq: 10,
    lastServerRecvMs: 1000,
    _posInit: true,
    hp: 5000, mhp: 5000, maxHp: 5000, dead: 0,
  };
  const fakeG = {
    dungeon: {
      isDungeon100: true,
      isServerAuthoritative: true,
      serverInstanceId: 'inst_unit_1',
      floor: 1,
      enemies: [mob],
      chests: [],
      contributions: new Map(),
      serverInstance: { id: 'inst_unit_1', current_floor: 1, mobs_alive: 1, boss_alive: false, state_seq: 10 },
    },
    E: [mob],
    FX: [],
  };

  let nowPerf = 1000;
  let srvSeq = 10;
  let roomSeq = 20;
  let srvX = 400;
  let maxFrameJumpPx = 0;
  let rollbackCount = 0;
  let prevX = mob.x;

  // Simulate player dashing 380px ahead (from 460 -> 840) + 180 frames at 60 FPS with 200ms AI ticks
  // and interleaved stale damage_delta + stale room_snapshot packets!
  for (let f = 0; f < 180; f++) {
    const dt = 1 / 60;
    nowPerf += dt * 1000;

    // Every 12 frames (~200ms), Server steps mob forward ~33px with monotonic entitySeq
    if (f % 12 === 0 && f > 0) {
      srvSeq += 1;
      roomSeq += 1;
      srvX += 33;
      applyServerDungeonState(fakeG, {
        instanceId: 'inst_unit_1',
        stateSeq: roomSeq,
        changedEntities: [{
          id: mobId,
          x: srvX,
          y: 900,
          vx: 165,
          vy: 0,
          entitySeq: srvSeq,
          moveSpeed: 165,
          aiState: 'chase',
          facingDir: 1,
          hp: mob.hp,
          status: 'alive',
        }],
      }, { fromBroadcast: false });
      mob.lastServerRecvMs = nowPerf;
    }

    // At frame 45: inject a STALE damage_delta carrying OLD coordinates & OLD entitySeq -> MUST NOT rollback serverX!
    if (f === 45) {
      const beforeSrvX = mob.serverX;
      roomSeq += 1;
      applyServerDungeonState(fakeG, {
        instanceId: 'inst_unit_1',
        stateSeq: roomSeq,
        updatedEntities: [{
          id: mobId,
          x: 410,
          y: 900,
          entitySeq: srvSeq - 2,
          hp: 4600,
          validDamage: 400,
          status: 'alive',
        }],
      }, { fromBroadcast: false });
      if (mob.serverX < beforeSrvX) rollbackCount++;
      assert.equal(mob.hp, 4600, 'HP update MUST still apply even when stale position is rejected!');
    }

    // At frame 90: inject a STALE room_snapshot with OLD entitySeq -> MUST NOT rollback serverX!
    if (f === 90) {
      const beforeSrvX = mob.serverX;
      roomSeq += 1;
      applyServerDungeonState(fakeG, {
        instanceId: 'inst_unit_1',
        stateSeq: roomSeq,
        aliveEntities: [{
          id: mobId,
          x: 420,
          y: 900,
          vx: 0,
          vy: 0,
          entity_seq: srvSeq - 3,
          hp: 4600,
          max_hp: 5000,
          status: 'alive',
        }],
      }, { isFullSnapshot: true });
      if (mob.serverX < beforeSrvX) rollbackCount++;
    }

    stepSmoothServerMobInterpolation(mob, dt, nowPerf);
    const jump = Math.hypot(mob.x - prevX, 0);
    if (jump > maxFrameJumpPx) maxFrameJumpPx = jump;
    if (mob.x + 0.01 < prevX) rollbackCount++;
    prevX = mob.x;
  }

  assert.equal(rollbackCount, 0, `ZERO rollbacks allowed from stale entitySeq/damage_delta/snapshot! got ${rollbackCount}`);
  assert.ok(maxFrameJumpPx <= 12.5, `Max frame displacement MUST be <= 12.5px (ZERO tele!), got ${maxFrameJumpPx.toFixed(2)}`);
  assert.ok(mob.x > 820, `Mob MUST continuously advance toward player (reached x=${mob.x.toFixed(1)})`);
  console.log(`[PASS] Unit #2 (180-Frame Smooth Mob Velocity + Stale entitySeq Guard): maxFrameJumpPx=${maxFrameJumpPx.toFixed(2)}px <= 12.5px, rollbacks=0, finalX=${mob.x.toFixed(1)}`);

  // TEST #4A: 3-Ping NTP Clock Sync with 30,000ms OS Clock Skew!
  const trueServerNow = 1798350000000;
  const expiresAtMs = trueServerNow + 25 * 60 * 1000; // exactly 25:00 remaining
  const origDateNow = Date.now;
  let secMachineA = 0;
  let secMachineB = 0;
  try {
    // Machine A clock is +15,000ms FAST
    Date.now = () => trueServerNow + 15000;
    let pingA = 0;
    await syncServerClock(async () => {
      const rtts = [90, 20, 60];
      const rtt = rtts[pingA++];
      return { server_epoch_ms: trueServerNow + Math.round(rtt / 2) };
    }, 3);
    secMachineA = computeAuthoritativeRemainingSec(expiresAtMs, Date.now());

    // Machine B clock is -15,000ms SLOW (30s total skew vs Machine A!)
    Date.now = () => trueServerNow - 15000;
    let pingB = 0;
    await syncServerClock(async () => {
      const rtts = [110, 80, 18];
      const rtt = rtts[pingB++];
      return { server_epoch_ms: trueServerNow + Math.round(rtt / 2) };
    }, 3);
    secMachineB = computeAuthoritativeRemainingSec(expiresAtMs, Date.now());
  } finally {
    Date.now = origDateNow;
    _setWorldClockOffsetForTest(0, false);
  }
  assert.ok(Math.abs(secMachineA - secMachineB) <= 1, `30s OS clock skew MUST yield <=1s diff: A=${secMachineA}s, B=${secMachineB}s`);
  console.log(`[PASS] Unit #4A (3-Ping NTP Sync under 30s OS Clock Skew): A=${secMachineA}s, B=${secMachineB}s, diff=${Math.abs(secMachineA - secMachineB)}s <= 1s!`);
}

// ============================================================================
// PART 2: DUAL-WINDOW REAL CHROME CDP AUDIT + PIXEL ALIGNMENT + SCREENSHOTS
// ============================================================================
async function waitUntil(tab, expr, timeoutMs = 15000, label = 'cond') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await tab.eval(expr);
    if (v) return v;
    await sleep(160);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function runDualChromeAudit() {
  const chromeExe = findChrome();
  assert.ok(chromeExe, 'Chrome/Edge must be installed');
  const port = 9392;
  const userDir = path.join(os.tmpdir(), `dtdl_4fix_cdp_${Date.now()}`);
  const proc = spawn(chromeExe, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--window-size=1000,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tabA = null;
  let tabB = null;
  const qaPass = 'QaRootFix#2026!';
  const qaUserA = `qarfixA${String(Date.now()).slice(-6)}`;
  const qaUserB = `qarfixB${String(Date.now()).slice(-6)}`;

  try {
    let baseList = null;
    for (let i = 0; i < 45; i++) {
      await sleep(150);
      try {
        baseList = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        if (baseList.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {}
    }
    const pageA = baseList.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    const pageB = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();

    tabA = new TabCdp(pageA.webSocketDebuggerUrl, 'TabA_ThatSatKiem');
    tabB = new TabCdp(pageB.webSocketDebuggerUrl, 'TabB_VanDoc');
    await Promise.all([tabA.connect(), tabB.connect()]);
    await Promise.all([
      tabA.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 720, deviceScaleFactor: 1, mobile: false }),
      tabB.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 720, deviceScaleFactor: 1, mobile: false }),
    ]);
    await Promise.all([
      tabA.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` }),
      tabB.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` }),
    ]);
    await Promise.all([
      waitUntil(tabA, 'Boolean(window.G && window.G.cam)', 15000, 'TabA boot'),
      waitUntil(tabB, 'Boolean(window.G && window.G.cam)', 15000, 'TabB boot'),
    ]);

    // ------------------------------------------------------------------------
    // PIXEL AUDIT ON REAL OffscreenCanvas AFTER spriteNormalizer (thatsatkiem, vandoc, hanbang)
    // ------------------------------------------------------------------------
    const normAudit = await tabA.eval(`(async () => {
      const { getNormalizedSpriteSheet, measureNormalizedSheetMetrics } = await import('/js/render/spriteNormalizer.js');
      const { CHARACTER_SHEET_META } = await import('/js/render/characterAppearanceRegistry.js');
      const paths = [
        '/assets/sprites/characters/thatsatkiem/male_sheet.png',
        '/assets/sprites/characters/vandoc/male_sheet.png',
        '/assets/sprites/characters/hanbang/female_sheet.png',
      ];
      const results = [];
      for (const p of paths) {
        const img = new Image();
        img.src = p;
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
        const norm = getNormalizedSpriteSheet(img, CHARACTER_SHEET_META);
        const metrics = measureNormalizedSheetMetrics(norm);
        const walkM = [metrics[0], metrics[1], metrics[2]];
        const bYs = walkM.map((m) => m.bottomY);
        const cXs = walkM.map((m) => m.torsoCenterX);
        const maxBottomDiff = Math.max(...bYs) - Math.min(...bYs);
        const maxCenterXDiff = Math.max(...cXs) - Math.min(...cXs);
        results.push({
          path: p,
          maxBottomDiff,
          maxCenterXDiff,
          unmirroredFrames: norm.unmirroredFrames || [],
          bYs,
          cXs: cXs.map((v) => +v.toFixed(1)),
        });
      }
      return results;
    })()`);
    for (const r of normAudit) {
      assert.ok(r.maxBottomDiff <= 1, `${r.path} bottomY diff MUST be <= 1px, got ${r.maxBottomDiff} (${JSON.stringify(r)})`);
      assert.ok(r.maxCenterXDiff <= 2.1, `${r.path} torsoCenterX diff MUST be <= 2px, got ${r.maxCenterXDiff} (${JSON.stringify(r)})`);
      if (r.path.includes('/vandoc/')) {
        assert.deepEqual(r.unmirroredFrames, [2], `vandoc/male_sheet.png MUST detect & auto-unmirror Frame 2, got ${JSON.stringify(r)}`);
      }
    }
    console.log(`[PASS] Chrome Pixel Audit (OffscreenCanvas Normalizer): ${JSON.stringify(normAudit.map((r) => ({ s: r.path.split('/')[4], dBottom: r.maxBottomDiff, dCenterX: +r.maxCenterXDiff.toFixed(2), unmirrored: r.unmirroredFrames })))}`);

    // ------------------------------------------------------------------------
    // LOGIN TAB A (Thất Sát Kiếm) & TAB B (Vạn Độc Giáo)
    // ------------------------------------------------------------------------
    const loginHelper = async (tab, username, charName, soulId) => tab.eval(`(async () => {
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { assets } = await import('/js/core/assetLoader.js');
      const { getCharacterVisualBundle } = await import('/js/render/characterAppearanceRegistry.js');

      const reg = await HybridSupabaseAuthAdapter.register({
        username: ${JSON.stringify(username)},
        password: ${JSON.stringify(qaPass)},
        confirmPassword: ${JSON.stringify(qaPass)},
        displayName: ${JSON.stringify(charName)},
      });
      if (!reg || !reg.ok) throw new Error('Register failed: ' + JSON.stringify(reg));
      const G = window.G;
      G.user = reg.user;
      const claim = await claimCloudSessionForUser(G.user);
      if (!claim || !claim.ok) throw new Error('Claim failed');

      const sIdx = SOULS.findIndex((s) => s.id === ${JSON.stringify(soulId)});
      G.activeSlot = 0;
      G.soulIdx = sIdx;
      G.sp = SOULS[sIdx];
      G.gender = 'male';
      G.P = createPlayer(${JSON.stringify(charName)}, G.sp.id);
      G.P.lv = 81;
      G.P.soulIdx = sIdx;
      G.P.factionId = G.sp.id;
      G.P.classId = G.sp.id;
      G.P.originalClassId = G.sp.id;
      G.P.slotIndex = 0;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.P.x = 700; G.P.y = 700;
      G.cam.cx = 700; G.cam.cy = 700;
      document.getElementById('ov').hidden = true;
      const b = getCharacterVisualBundle(G.sp.id, 'male');
      assets.prefetchKeys([b.showcaseKey, b.sheetKey, b.meditateKey]);
      await new Promise((r) => setTimeout(r, 450));
      return { userId: G.user.id, classId: G.sp.id };
    })()`);

    await Promise.all([
      loginHelper(tabA, qaUserA, 'Thiên Kiếm Đế', 'thatsatkiem'),
      loginHelper(tabB, qaUserB, 'Minh', 'vandoc'),
    ]);

    // ------------------------------------------------------------------------
    // CAPTURE ZOOMED 4-FRAME REAL WALK SEQUENCE (120ms apart, holding KeyD via CDP)
    // ON BOTH THẤT SÁT KIẾM & VẠN ĐỘC GIÁO
    // ------------------------------------------------------------------------
    const captureWalkSeq = async (tab, prefix) => {
      await tab.send('Page.bringToFront');
      await tab.eval(`(() => {
        const G = window.G;
        G.cam.zoom = 2.4;
        G.cam.targetZoom = 2.4;
        G.P.facingX = 1;
        G.P.x = 700;
        G.P.y = 700;
        G.cam.cx = 700;
        G.cam.cy = 700;
      })()`);
      await tab.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'd',
        code: 'KeyD',
        windowsVirtualKeyCode: 68,
        nativeVirtualKeyCode: 68,
      });
      const samples = [];
      try {
        await sleep(90);
        for (let i = 0; i < 4; i++) {
          const st = await tab.eval(`(() => {
            const G = window.G;
            return {
              x: Math.round(G.P.x),
              facingX: G.P.facingX,
              animState: G.P.locomotion?.animState || '',
              animPhase: +(G.P.locomotion?.animPhase || 0).toFixed(2),
            };
          })()`);
          samples.push(st);
          await tab.shot(`${prefix}_${i}.png`);
          await sleep(120);
        }
      } finally {
        await tab.send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'd',
          code: 'KeyD',
          windowsVirtualKeyCode: 68,
          nativeVirtualKeyCode: 68,
        });
      }
      await tab.eval(`(() => { window.G.cam.zoom = 1.0; window.G.cam.targetZoom = 1.0; })()`);
      assert.ok(samples.some((s) => s.animState === 'run'), `${prefix} MUST enter real 'run' state when holding KeyD: ${JSON.stringify(samples)}`);
      assert.ok(samples[3].x > samples[0].x + 25, `${prefix} MUST physically walk forward under real input: ${JSON.stringify(samples)}`);
      assert.ok(samples.every((s) => s.facingX === 1), `${prefix} MUST keep steady facingX=1 while walking right: ${JSON.stringify(samples)}`);
      console.log(`[PASS] Real KeyD Walk Capture (${prefix}):`, JSON.stringify(samples));
    };

    await captureWalkSeq(tabA, 'walk_tsk');
    await captureWalkSeq(tabB, 'walk_vd');

    // ------------------------------------------------------------------------
    // ENTER SAME LIVE SERVER-AUTHORITATIVE DUNGEON 3 SECONDS APART -> VERIFY CLOCK <= 1s & SINGLE BANNER!
    // ------------------------------------------------------------------------
    const cycleKey = `qa_rfix_${Date.now()}`;
    const enterDungeon = async (tab) => tab.eval(`(async () => {
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const { syncDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      const def = DUNGEONS_100.find((d) => d.seq === 63) || DUNGEONS_100[0];
      const res = await enterDungeon100Run(window.G, def, { cycleKey: ${JSON.stringify(cycleKey)}, max_players: 25, player_count: 2 });
      if (!res) throw new Error('enterDungeon failed: ' + JSON.stringify(res));
      syncDungeonHudBar(window.G, 1000, 720);
      await new Promise((r) => setTimeout(r, 250));
      return {
        instanceId: window.G.dungeon?.serverInstanceId,
        expiresAtMs: window.G.dungeon?.expiresAtMs,
        hudText: document.getElementById('dungeonHudBar')?.textContent || '',
      };
    })()`);

    const enterA = await enterDungeon(tabA);
    await sleep(3200); // Deliberately enter Tab B >3s later (used to cause 3-5s desync!)
    const enterB = await enterDungeon(tabB);

    assert.equal(enterA.instanceId, enterB.instanceId, 'Both Chrome tabs MUST share the exact same Server Dungeon instance!');
    assert.equal(enterA.expiresAtMs, enterB.expiresAtMs, 'Both Chrome tabs MUST receive the EXACT same authoritative expiresAtMs!');

    // Trigger all 5 Dungeon Notification events on Tab A & verify STRICTLY 1 DOM node (ZERO hidden CSS duplicates!) + ZERO header overlap!
    const bannerAudit = await tabA.eval(`(async () => {
      const { publishGameNotification, getNotificationBusDebugStats } = await import('/js/systems/notificationBus.js');
      const { clearAllToasts } = await import('/js/core/uiManager.js');
      clearAllToasts();
      const G = window.G;
      const events = [
        { eventKey: 'dg_respawn:test', text: '✨ Đã hồi sinh tại Cổng An Toàn Tầng 1/15 (miễn thương 3s · còn 2/3 lượt)!', kind: 'info' },
        { eventKey: 'chest_open:c1', text: '🎁 Mở Rương Báu! +450 LT, 2 Đan, Huyền Thiết Kiếm!', kind: 'success' },
        { eventKey: 'boss_warn:b1:sk1', text: '⚠️ [Cổ Long Thủ Mộ] chuẩn bị tung [Long Viêm Trảm] (1.8s)! Mau né vùng đỏ!', kind: 'warn' },
        { eventKey: 'boss_chest_owner:bc1', text: '🏆 Rương Boss thuộc về [Thiên Kiếm Đế] (Top 3 & Trảm Thủ)!', kind: 'info' },
        { eventKey: 'chest_open:bc1', text: '🎁 Mở Rương Boss! +1800 LT, 5 Đan, Long Hồn Giáp!', kind: 'success' },
      ];
      for (const ev of events) {
        // Fire each event TWICE to verify 3,000ms dedup!
        const r1 = publishGameNotification(G, ev);
        const r2 = publishGameNotification(G, ev);
        if (!r1.ok || r1.deduped || !r2.deduped) {
          throw new Error('Dedup failed for ' + ev.eventKey + ': ' + JSON.stringify({ r1, r2 }));
        }
      }
      const stats = getNotificationBusDebugStats();
      const hdrRect = document.getElementById('dungeonHudBar')?.getBoundingClientRect();
      const banRect = document.getElementById('unifiedEventBanner')?.getBoundingClientRect();
      const totalVisibleOrHiddenBanners = document.querySelectorAll('#unifiedEventBanner, #uiToastLayer .ui-toast').length;
      return {
        stats,
        totalVisibleOrHiddenBanners,
        hdrBottom: hdrRect ? Math.round(hdrRect.bottom) : 0,
        banTop: banRect ? Math.round(banRect.top) : 0,
        gapPx: (hdrRect && banRect) ? Math.round(banRect.top - hdrRect.bottom) : 0,
      };
    })()`);

    assert.equal(bannerAudit.totalVisibleOrHiddenBanners, 1, `MUST have strictly 1 notification DOM node (0 hidden duplicates!), got ${JSON.stringify(bannerAudit)}`);
    assert.equal(bannerAudit.stats.toastNodes, 0, 'ZERO legacy toast duplicates!');
    assert.ok(bannerAudit.gapPx >= 6, `Unified banner MUST sit >=6px below dungeonHudBar, got gap=${bannerAudit.gapPx}px`);
    console.log(`[PASS] Test #3 (Single Unified Banner — 0 Hidden Duplicates): totalNodes=${bannerAudit.totalVisibleOrHiddenBanners}, gapBelowHeader=${bannerAudit.gapPx}px`);

    // Simultaneously read displayed `Còn MM:SS` from BOTH Chrome tabs & capture screenshots!
    const parseClockSec = (txt) => {
      const m = String(txt || '').match(/Còn\s+(\d{1,2}):(\d{2})/);
      return m ? (Number(m[1]) * 60 + Number(m[2])) : -1;
    };
    const [hudA, hudB] = await Promise.all([
      tabA.eval(`(() => { return document.getElementById('dungeonHudBar')?.textContent || ''; })()`),
      tabB.eval(`(() => { return document.getElementById('dungeonHudBar')?.textContent || ''; })()`),
    ]);
    const secA = parseClockSec(hudA);
    const secB = parseClockSec(hudB);
    assert.ok(secA > 0 && secB > 0, `Both HUDs must display 'Còn MM:SS': A="${hudA}" B="${hudB}"`);
    assert.ok(Math.abs(secA - secB) <= 1, `Dual Chrome dungeon countdown MUST match <= 1s (entered 3.2s apart!): A=${secA}s, B=${secB}s`);
    console.log(`[PASS] Test #4B (Dual Chrome Live Dungeon Clock Parity after 3.2s staggered entry): A=${secA}s, B=${secB}s, diff=${Math.abs(secA - secB)}s <= 1s!`);

    await tabA.send('Page.bringToFront');
    await sleep(80);
    await tabA.shot('dual_tabA_banner_clock.png');
    await tabB.send('Page.bringToFront');
    await sleep(80);
    await tabB.shot('dual_tabB_banner_clock.png');

    for (const t of [tabA, tabB]) {
      assert.equal(t.consoleErrors.length, 0, `[${t.label}] Console errors: ${JSON.stringify(t.consoleErrors)}`);
      assert.equal(t.pageErrors.length, 0, `[${t.label}] Page errors: ${JSON.stringify(t.pageErrors)}`);
      assert.equal(t.badHttp.length, 0, `[${t.label}] Bad HTTP: ${JSON.stringify(t.badHttp)}`);
    }

    // Cleanup QA saves
    await Promise.all([tabA, tabB].map((t) => t.eval(`(async () => {
      const { leaveServerDungeonRoom } = await import('/js/systems/serverDungeonSync.js');
      const { clearSave } = await import('/js/core/saveSystem.js');
      leaveServerDungeonRoom();
      if (window.G?.user?.id) await clearSave(window.G.user.id);
    })()`).catch(() => {})));
  } finally {
    try { tabA?.close(); } catch {}
    try { tabB?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  console.log('=== 4-ROOT-CAUSE ANTI-BAND-AID AUDIT (WALK + MOB VELOCITY + 1 BANNER + NTP CLOCK) ===');
  await runDeterministicUnitTests();
  await runDualChromeAudit();
  console.log('ALL 4 ROOT-CAUSE ANTI-BAND-AID TESTS PASSED 100%!');
})().catch((err) => {
  console.error('4-ROOT-CAUSE AUDIT FAILED:', err);
  process.exit(1);
});
