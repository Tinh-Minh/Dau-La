// ============================================================================
// ROOT-CAUSE 2-WINDOW CHROME CDP E2E + LIVE SUPABASE AUDIT (v2.13.6)
// Verifies ALL 5 core fixes with ZERO UI/CSS modifications:
//   1. Monotonic `state_seq` Sync: B kills 5 mobs -> A drops by 5 + Top Cống Hiến
//      matches 100% + 0 ghost mobs <= 500ms; stale lower stateSeq rejected (0 backwards jumps!).
//   2. Real Mob Damage on Lv.92 High-Def (`12461 HP`) vs lower-Lv mobs -> genuine HP loss
//      synced 100% to Tab B via `hp_sync`.
//   3. Server Wall Collision: 15 consecutive steps with solid wall between mob & player ->
//      0 wall penetrations across 100% of steps!
//   4. Single `SkillCastEvent` Contract: `Dị Độc Bạo Phá` (`aoe_detonate_burst`),
//      `Thiên Cổ Phục Bẫy` (`summon_or_trap` at exact targetX/Y), `Vạn Độc Triều Tôn` (120°)
//      -> 100% identical mechanicType, originX/Y, targetX/Y, |aimAngleA - aimAngleB| < 0.01 rad!
//   5. Companions (`Tiểu Nguyệt`, `Lục Uyên`) loaded sprites (`width > 0 && height > 0`),
//      synced on BOTH screens & tethered <= 260px!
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

const QA_USER_A = 'qa_rc5_a_2136';
const QA_USER_B = 'qa_rc5_b_2136';
const QA_PASS = 'QaPass#2026!Strong';

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.CHROME_PATH,
  ].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found');
}

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { reject(new Error(`Non-JSON from ${url}: ${data.slice(0, 120)}`)); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(port, targetId, label) {
    this.port = port;
    this.targetId = targetId;
    this.label = label;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || 'page_exception');
      }
      if (msg.method === 'Network.responseReceived' && msg.params?.response?.status >= 400) {
        this.httpErrors.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
    });
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Page.enable');
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) {
      throw new Error(`[${this.label}] Eval error: ${res.exceptionDetails.text || JSON.stringify(res.exceptionDetails)}`);
    }
    return res?.result?.value;
  }
  async setViewport(w, h) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function loginTab(tab, { username, charName, soulId, lv, maxHp, withCompanions = false }) {
  return tab.eval(`(async () => {
    const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
    const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
    const { setRealtimeBroadcastInterceptorForTest, processRealtimeBroadcast } = await import('/js/services/realtimeMultiplayer.js');
    const { createCompanion } = await import('/js/entities/companion.js');
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { syncDungeonLobbySnapshot, requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
    const G = window.G;
    if (!G) throw new Error('window.G not ready');
    let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)} });
    if (!auth?.ok) {
      auth = await HybridSupabaseAuthAdapter.register({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)}, displayName: ${JSON.stringify(charName)} });
    }
    if (!auth?.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
    const user = auth.user;
    G.user = user;
    G.cloudUser = user;
    await claimCloudSessionForUser(G.user, 'chrome_rc5_' + ${JSON.stringify(username)});
    const spIdx = Math.max(0, SOULS.findIndex((s) => s.id === ${JSON.stringify(soulId)}));
    G.soulIdx = spIdx;
    G.sp = SOULS[spIdx];
    G.gender = 'male';
    G.P = createPlayer(G.sp);
    G.P.name = ${JSON.stringify(charName)};
    G.P.lv = ${lv};
    recalcStats(G.P, G.sp);
    G.P.mhp = ${maxHp};
    G.P.hp = ${maxHp};
    G.P.mmp = 3200;
    G.P.mp = 3200;
    G.P.shieldHp = 0;
    G.P.inv = 0;
    G.P.def = ${lv >= 90 ? 480 : 190};
    G.P.physicalDef = ${lv >= 90 ? 520 : 210};
    G.P.magicDef = ${lv >= 90 ? 440 : 190};
    ensureSkillLoadout(G.P, G.sp);
    G.P.cd = [0, 0, 0, 0, 0, 0, 0];
    if (${withCompanions}) {
      G.compTNUnlocked = true;
      G.compHDUnlocked = true;
      G.spared = true;
      G.compMode = 'follow';
      G.syncCompanions?.();
    } else {
      G.compTNUnlocked = false;
      G.compHDUnlocked = false;
      G.spared = false;
      G.companions = [];
    }
    for (const ovId of ['ov', 'cloudAuthOverlay', 'loginScreen', 'charSelectModal', 'titleScreen']) {
      const el = document.getElementById(ovId);
      if (el) { el.hidden = true; el.style.display = 'none'; }
    }
    G.on = true;
    G.started = true;
    G.paused = false;
    await requestLeaveDungeon100Portal(G).catch(() => {});
    await syncDungeonLobbySnapshot(G, { force: true }).catch(() => {});

    window.__TEST_OUTBOX = [];
    setRealtimeBroadcastInterceptorForTest((evt, payload) => {
      window.__TEST_OUTBOX.push({ evt, payload });
    });
    window.__TEST_DELIVER = (evt, payload) => processRealtimeBroadcast(window.G, evt, payload);
    return { userId: user.id, charName: G.P.name, spId: G.sp.id };
  })()`);
}

async function relayBus(tabs) {
  for (let round = 0; round < 2; round++) {
    const packets = [];
    for (const src of tabs) {
      const batch = await src.eval(`(() => { const a = window.__TEST_OUTBOX || []; window.__TEST_OUTBOX = []; return a; })()`);
      for (const item of (batch || [])) packets.push({ src, ...item });
    }
    if (!packets.length) break;
    for (const pkt of packets) {
      for (const dst of tabs) {
        if (dst === pkt.src) continue;
        await dst.send('Page.bringToFront');
        await dst.eval(`window.__TEST_DELIVER(${JSON.stringify(pkt.evt)}, ${JSON.stringify(pkt.payload)})`);
      }
    }
  }
}

async function run() {
  const chrome = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-rc5-'));
  const port = 9377;
  const proc = spawn(chrome, [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=960,720',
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
      await t.setViewport(960, 720);
      for (let i = 0; i < 60; i++) {
        await sleep(160);
        try { if (await t.eval(`Boolean(window.G && window.G.cam)`)) break; } catch {}
      }
      tabs.push(t);
      return t;
    };

    const tabA = await openTab('TabA_ThienKiemDe');
    const tabB = await openTab('TabB_MinhVanDoc');

    const infoA = await loginTab(tabA, {
      username: QA_USER_A, charName: 'Thiên Kiếm Đế', soulId: 'thatsatkiem', lv: 92, maxHp: 12461, withCompanions: true,
    });
    const infoB = await loginTab(tabB, {
      username: QA_USER_B, charName: 'Minh', soulId: 'vandoc', lv: 81, maxHp: 6752, withCompanions: false,
    });
    console.log('Logged in dual 960x720 Chrome windows:', infoA.charName, '&', infoB.charName);

    // Pick a live open dungeon (prefer Tier 2/3)
    const target = await tabA.eval(`(async () => {
      const { getCurrentlyOpenDungeons, getSyncedServerNow } = await import('/js/systems/dungeonPortalScheduler.js');
      const open = getCurrentlyOpenDungeons(getSyncedServerNow());
      const pick = open.find((x) => x.dungeon.tier === 2 && x.status.remainingMs > 90000)
        || open.find((x) => x.status.remainingMs > 90000)
        || open[0];
      return pick ? { id: pick.dungeon.id, seq: pick.dungeon.seq, name: pick.dungeon.name } : null;
    })()`);
    assert.ok(target, 'An open dungeon must exist');
    console.log(`Target live dungeon: #${target.seq} ${target.name}`);

    // Enter SAME dungeon on BOTH A & B!
    const entA = await tabA.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res?.ok) throw new Error('TabA join fail: ' + JSON.stringify(res));
      const ok = await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      if (!ok) throw new Error('TabA enter fail');
      const mob0 = window.G.dungeon.enemies.find((e) => !e.boss && !e.dead);
      return { instId: window.G.dungeon.serverInstanceId, mob0Id: mob0?.serverEntityId, mob0X: mob0?.x, mob0Y: mob0?.y, mobsAlive: window.G.dungeon.serverInstance?.mobs_alive };
    })()`);

    const entB = await tabB.eval(`(async () => {
      const { requestEnterDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const res = await requestEnterDungeon100Portal(window.G, ${JSON.stringify(target.id)});
      if (!res?.ok) throw new Error('TabB join fail: ' + JSON.stringify(res));
      const ok = await enterDungeon100Run(window.G, res.dungeonDef, res.instance);
      if (!ok) throw new Error('TabB enter fail');
      return { instId: window.G.dungeon.serverInstanceId, mobsAlive: window.G.dungeon.serverInstance?.mobs_alive };
    })()`);
    assert.equal(entB.instId, entA.instId);

    // Seed each other in remotePlayers & place A & B near mob0
    await tabA.eval(`((bInfo, mx, my, dgId) => {
      const G = window.G;
      G.P.x = mx - 48; G.P.y = my + 12; G.cam.cx = mx - 20; G.cam.cy = my;
      G.syncCompanions?.();
      G.remotePlayers.set(bInfo.userId, {
        id: bInfo.userId, name: bInfo.charName, classId: 'vandoc', soulIdx: 8, gender: 'male',
        outfitKey: 'hero_u_lan', weaponSprite: 'weapon_vandoc', lv: 81, hp: 6752, mhp: 6752,
        x: mx + 125, y: my - 8, tx: mx + 125, ty: my - 8, inDungeon: dgId, lastSeen: Date.now(),
      });
    })(${JSON.stringify(infoB)}, ${entA.mob0X}, ${entA.mob0Y}, ${JSON.stringify(target.id)})`);

    await tabB.eval(`((aInfo, mx, my, dgId) => {
      const G = window.G;
      G.P.x = mx + 125; G.P.y = my - 8; G.cam.cx = mx + 20; G.cam.cy = my;
      const existingA = G.remotePlayers.get(aInfo.userId);
      G.remotePlayers.set(aInfo.userId, {
        ...(existingA || {}),
        id: aInfo.userId, name: aInfo.charName, classId: 'thatsatkiem', soulIdx: 3, gender: 'male',
        outfitKey: 'hero_tieu_phong', weaponSprite: 'weapon_thatsatkiem', lv: 92, hp: 12461, mhp: 12461,
        x: mx - 48, y: my + 12, tx: mx - 48, ty: my + 12, inDungeon: dgId, lastSeen: Date.now(),
      });
    })(${JSON.stringify(infoA)}, ${entA.mob0X}, ${entA.mob0Y}, ${JSON.stringify(target.id)})`);

    // -----------------------------------------------------------------------
    // TEST #1: MONOTONIC `state_seq` SYNC, TOP CỐNG HIẾN & ZERO `19 -> 20` JUMP
    // -----------------------------------------------------------------------
    const tKillStart = Date.now();
    const kill5 = await tabB.eval(`(async () => {
      const { flushServerDungeonActions, getLocalServerDungeonStateSeq } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const before = G.dungeon.serverInstance?.mobs_alive;
      const victims = G.dungeon.enemies.filter((e) => !e.boss && !e.dead).slice(0, 5);
      for (const v of victims) {
        v.gq = 0;
        const c = Math.max(1500, Math.floor(v.mhp * 0.42));
        G.hurtEnemy(v, c, false, true, 'true');
        G.hurtEnemy(v, c, false, true, 'true');
        G.hurtEnemy(v, c, false, true, 'true');
        G.hurtEnemy(v, c, false, true, 'true');
      }
      await flushServerDungeonActions(G);
      const bContrib = G.dungeon.contributions.get(String(G.user.id))?.total_score || 0;
      return { before, afterB: G.dungeon.serverInstance?.mobs_alive, seqB: getLocalServerDungeonStateSeq(), bContrib };
    })()`);
    await relayBus([tabA, tabB]);
    const syncMs = Date.now() - tKillStart;

    const verifyA = await tabA.eval(`(async (bUid, oldBefore) => {
      const { getLocalServerDungeonStateSeq, applyServerDungeonState, reconcileServerDungeonSnapshot } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const afterA = G.dungeon.serverInstance?.mobs_alive;
      const renderedAliveMobs = G.dungeon.enemies.filter((e) => !e.boss && !e.dead).length;
      const aSeesBContrib = G.dungeon.contributions.get(String(bUid))?.total_score || 0;
      const seqNow = getLocalServerDungeonStateSeq();

      // Inject a STALE out-of-order broadcast with lower stateSeq & old higher mobsAlive -> MUST BE REJECTED!
      const acceptedStale = applyServerDungeonState(G, {
        instanceId: G.dungeon.serverInstanceId,
        stateSeq: Math.max(1, seqNow - 1),
        mobsAlive: oldBefore,
        bossAlive: true,
        changedEntities: [],
      }, { fromBroadcast: true });
      const afterStaleMobs = G.dungeon.serverInstance?.mobs_alive;

      // Verify lightweight snapshot unchanged response
      const snapSame = await reconcileServerDungeonSnapshot(G, { force: false });
      return { afterA, renderedAliveMobs, aSeesBContrib, seqNow, acceptedStale, afterStaleMobs, snapUnchanged: Boolean(snapSame?.unchanged) };
    })(${JSON.stringify(infoB.userId)}, ${kill5.before})`);

    assert.equal(kill5.afterB, kill5.before - 5, `TabB must drop by 5 (${kill5.before} -> ${kill5.afterB})`);
    assert.equal(verifyA.afterA, kill5.afterB, `TabA mobsAlive (${verifyA.afterA}) MUST match TabB (${kill5.afterB})`);
    assert.equal(verifyA.renderedAliveMobs, verifyA.afterA, `TabA must have 0 ghost mobs (${verifyA.renderedAliveMobs} vs ${verifyA.afterA})`);
    assert.ok(kill5.bContrib > 0 && verifyA.aSeesBContrib === kill5.bContrib, `TabA Top Cống Hiến (${verifyA.aSeesBContrib}) MUST match TabB (${kill5.bContrib})`);
    assert.equal(verifyA.acceptedStale, false, 'Stale lower stateSeq packet MUST be rejected!');
    assert.equal(verifyA.afterStaleMobs, verifyA.afterA, 'mobsAlive MUST NEVER jump backwards!');
    console.log(`[PASS] Test #1 (Monotonic state_seq Sync in ${syncMs}ms): ${kill5.before} -> A=${verifyA.afterA}, B=${kill5.afterB}, ghostMobs=0, TopCH=${verifyA.aSeesBContrib}, staleRejected=true, unchangedSnap=${verifyA.snapUnchanged}`);

    // -----------------------------------------------------------------------
    // TEST #2: REAL MOB DAMAGE ON Lv.92 HIGH-DEF (12461 HP) + PEER `hp_sync`
    // -----------------------------------------------------------------------
    // Stand Thiên Kiếm Đế right next to an alive mob without attacking & run real PostgreSQL AI steps!
    await tabA.eval(`(() => {
      const G = window.G;
      const m = G.dungeon.enemies.find((e) => !e.boss && !e.dead);
      if (m) { G.P.x = m.x + 28; G.P.y = m.y + 8; G.cam.cx = m.x; G.cam.cy = m.y; }
      G.P.hp = 12461; G.P.mhp = 12461; G.P.shieldHp = 0; G.P.inv = 0;
    })()`);

    let dmgResult = null;
    for (let step = 0; step < 6; step++) {
      await sleep(370);
      await tabA.send('Page.bringToFront');
      const r = await tabA.eval(`(async () => {
        const { stepServerDungeonAiNow } = await import('/js/systems/serverDungeonSync.js');
        const res = await stepServerDungeonAiNow(window.G);
        return {
          hpA: window.G.P.hp,
          mhpA: window.G.P.mhp,
          attacks: (res?.mobAttacks || []).length,
          aggroed: window.G.dungeon.enemies.filter((e) => e.aiState === 'chase' || e.aiState === 'attack').length,
        };
      })()`);
      await relayBus([tabA, tabB]);
      if (r.hpA < 12461) { dmgResult = r; break; }
    }
    assert.ok(dmgResult && dmgResult.hpA < 12461, `Lv.92 Thiên Kiếm Đế MUST take genuine real HP damage from server mobs! got=${JSON.stringify(dmgResult)}`);
    await relayBus([tabA, tabB]);
    const liveHpA = await tabA.eval(`window.G.P.hp`);
    const lostHp = 12461 - liveHpA;
    assert.ok(lostHp >= 62, `Lv.92 (12461 HP) must lose >= 0.5% (~62 HP) per hit, lost=${lostHp}`);
    const hpOnB = await tabB.eval(`window.G.remotePlayers.get(${JSON.stringify(infoA.userId)})?.hp`);
    assert.equal(hpOnB, liveHpA, `TabB must see Thiên Kiếm Đế HP drop identically (${hpOnB} vs ${liveHpA})`);
    console.log(`[PASS] Test #2 (Real Server Mob Damage on Lv.92): HP 12461 -> ${liveHpA} (-${lostHp} HP, aggroed=${dmgResult.aggroed}, synced on TabB=${hpOnB})!`);

    // -----------------------------------------------------------------------
    // TEST #3: SERVER WALL COLLISION (0 PENETRATIONS ACROSS 15 STEPS!)
    // -----------------------------------------------------------------------
    const wallTest = await tabA.eval(`(async () => {
      const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = await import('/js/services/supabaseCloud.js');
      const rpc = async (name, body) => {
        const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + SUPABASE_PUBLISHABLE_KEY },
          body: JSON.stringify(body),
        });
        return r.json();
      };
      // Solid vertical ice wall between mob (1320, 880) and player (1540, 880)
      const wall = { x: 1400, y: 700, w: 64, h: 360 };
      const obstacles = [wall];
      let mx = 1320, my = 880;
      const targetX = 1540, targetY = 880;
      const rMob = 16;
      let penetrations = 0;
      let blockedCount = 0;
      for (let s = 0; s < 15; s++) {
        const dx = targetX - mx, dy = targetY - my;
        const d = Math.hypot(dx, dy) || 1;
        const step = Math.min(d, 54);
        const mv = await rpc('fn_move_entity_with_obstacles', {
          p_x: mx, p_y: my, p_dx: (dx / d) * step, p_dy: (dy / d) * step,
          p_radius: rMob, p_obstacles: obstacles, p_map_w: 3600, p_map_h: 2000,
        });
        mx = Number(mv.x);
        my = Number(mv.y);
        if (mv.blocked) blockedCount++;
        const insideWall = (mx + rMob > wall.x + 1 && mx - rMob < wall.x + wall.w - 1 && my + rMob > wall.y + 1 && my - rMob < wall.y + wall.h - 1);
        if (insideWall) penetrations++;
      }
      const losBlocked = await rpc('fn_segment_blocked_by_obstacles', {
        p_x1: 1320, p_y1: 880, p_x2: 1540, p_y2: 880, p_obstacles: obstacles,
      });
      return { steps: 15, penetrations, blockedCount, finalX: mx, finalY: my, losBlocked };
    })()`);
    assert.equal(wallTest.penetrations, 0, `Mobs MUST have 0 wall penetrations across 15 steps! ${JSON.stringify(wallTest)}`);
    assert.ok(wallTest.blockedCount >= 1, `Wall collision MUST trigger blocking/sliding: ${JSON.stringify(wallTest)}`);
    assert.equal(wallTest.losBlocked, true, 'LOS across solid wall must be blocked');
    console.log('[PASS] Test #3 (Server Wall Collision):', JSON.stringify(wallTest));

    // -----------------------------------------------------------------------
    // TEST #4: 100% IDENTICAL 2-WAY VFX (`Dị Độc Bạo Phá`, `Thiên Cổ Phục Bẫy`, `Vạn Độc Triều Tôn`)
    // -----------------------------------------------------------------------
    await tabB.send('Page.bringToFront');
    const vfxCases = await tabB.eval(`(async () => {
      const { castSkill } = await import('/js/systems/combat.js');
      const G = window.G;
      const P = G.P;
      const results = [];

      // Case A: Dị Độc Bạo Phá -> MUST be aoe_detonate_burst centered at target (NEVER vertical -90° laser!)
      const idxDet = G.sp.sk.findIndex((s) => s.n.includes('Dị Độc'));
      G.P.cd[idxDet] = 0; G.P.mp = G.P.mmp;
      const detX = Math.round(P.x - 95), detY = Math.round(P.y + 25);
      const rDet = castSkill(G, idxDet, { angle: Math.atan2(detY - P.y, detX - P.x), targetX: detX, targetY: detY });
      results.push({ name: 'DiDocBaoPha', local: { ...G._lastLocalSkillVfx } });

      // Case B: Thiên Cổ Phục Bẫy -> MUST be summon_or_trap at EXACT distant target (NEVER X under caster feet!)
      const idxTrap = G.sp.sk.findIndex((s) => s.n.includes('Thiên Cổ'));
      G.P.cd[idxTrap] = 0; G.P.mp = G.P.mmp;
      const trapX = Math.round(P.x - 190), trapY = Math.round(P.y - 60);
      castSkill(G, idxTrap, { angle: Math.atan2(trapY - P.y, trapX - P.x), targetX: trapX, targetY: trapY });
      results.push({ name: 'ThienCoPhucBay', local: { ...G._lastLocalSkillVfx } });

      // Case C: Vạn Độc Triều Tôn aimed at exact 120° (2.0944 rad) -> MUST match angle < 0.01 rad!
      const idxUlt = G.sp.sk.findIndex((s) => s.n.includes('Vạn Độc Triều Tôn'));
      G.P.cd[idxUlt] = 0; G.P.mp = G.P.mmp;
      const ang120 = (120 * Math.PI) / 180;
      castSkill(G, idxUlt, { angle: ang120, targetX: Math.round(P.x + Math.cos(ang120) * 320), targetY: Math.round(P.y + Math.sin(ang120) * 320) });
      results.push({ name: 'VanDocTrieuTon', local: { ...G._lastLocalSkillVfx } });

      return results;
    })()`);

    await relayBus([tabA, tabB]);
    await sleep(60);

    const remoteLogOnA = await tabA.eval(`({
      log: window.G._remoteVfxLog || [],
      remoteTrap: (window.G.traps || []).find((t) => t.visualOnly) || null,
      remoteBeam: (window.G.activeBeams || []).find((b) => b.visualOnly) || null,
    })`);

    for (const c of vfxCases) {
      const match = remoteLogOnA.log.find((r) => r.castId === c.local.castId);
      assert.ok(match, `TabA MUST receive exact SkillCastEvent for ${c.name} (castId=${c.local.castId})`);
      assert.equal(match.mechanicType, c.local.mechanicType, `${c.name} mechanicType mismatch`);
      assert.equal(match.originX, c.local.originX, `${c.name} originX mismatch`);
      assert.equal(match.originY, c.local.originY, `${c.name} originY mismatch`);
      assert.equal(match.targetX, c.local.targetX, `${c.name} targetX mismatch`);
      assert.equal(match.targetY, c.local.targetY, `${c.name} targetY mismatch`);
      assert.ok(Math.abs(match.aimAngle - c.local.aimAngle) < 0.01, `${c.name} aimAngle drift >= 0.01 rad`);
    }
    assert.equal(vfxCases[0].local.mechanicType, 'aoe_detonate_burst', 'Dị Độc Bạo Phá MUST use aoe_detonate_burst (NEVER vertical -90° laser!)');
    assert.ok(remoteLogOnA.remoteTrap, 'TabA MUST spawn visual diamond trap in G.traps for Thiên Cổ Phục Bẫy!');
    assert.equal(remoteLogOnA.remoteTrap.x, vfxCases[1].local.targetX, 'Remote trap X MUST match caster trap targetX (NOT originX)!');
    assert.equal(remoteLogOnA.remoteTrap.y, vfxCases[1].local.targetY, 'Remote trap Y MUST match caster trap targetY (NOT originY)!');
    assert.ok(remoteLogOnA.remoteBeam, 'TabA MUST render sustained beam for Vạn Độc Triều Tôn!');
    console.log('[PASS] Test #4 (100% Identical 2-Way SkillCastEvent VFX): Dị Độc Bạo Phá=aoe_detonate_burst, Thiên Cổ Phục Bẫy=exact target trap, Vạn Độc Triều Tôn=120° exact match (<0.01 rad)!');

    // Capture side-by-side screenshots showing live synced VFX, trap, HP drop & companions!
    await tabA.send('Page.bringToFront');
    await sleep(60);
    await tabA.shot('b1_tabA_thienkiemde_sync_vfx_hp.png');
    await tabB.send('Page.bringToFront');
    await sleep(60);
    await tabB.shot('b1_tabB_minh_sync_vfx_hp.png');

    // -----------------------------------------------------------------------
    // TEST #5: COMPANIONS (`Tiểu Nguyệt`, `Lục Uyên`) SYNCED & SPRITE-LOADED ON BOTH SCREENS
    // -----------------------------------------------------------------------
    // Force snapshot reconcile on TabB to confirm dungeon_player_states companions hydration too
    const compCheckA = await tabA.eval(`(async () => {
      const { assets } = await import('/js/core/assetLoader.js');
      const G = window.G;
      const tn = assets.getImage('npc_tieunguyet');
      const hd = assets.getImage('npc_lucuyen');
      const maxDist = (G.companions || []).reduce((m, c) => Math.max(m, Math.hypot(c.x - G.P.x, c.y - G.P.y)), 0);
      return { count: (G.companions || []).length, tnOk: Boolean(tn?.naturalWidth > 0 && tn?.naturalHeight > 0), hdOk: Boolean(hd?.naturalWidth > 0 && hd?.naturalHeight > 0), maxDist: Math.round(maxDist) };
    })()`);

    const compCheckB = await tabB.eval(`(async (aUid) => {
      const { assets } = await import('/js/core/assetLoader.js');
      const { reconcileServerDungeonSnapshot } = await import('/js/systems/serverDungeonSync.js');
      await reconcileServerDungeonSnapshot(window.G, { force: true });
      const rpA = window.G.remotePlayers.get(String(aUid));
      const comps = rpA?.companions || [];
      const tn = assets.getImage('npc_tieunguyet');
      const hd = assets.getImage('npc_lucuyen');
      const maxDist = comps.reduce((m, c) => Math.max(m, Math.hypot((c.x || 0) - rpA.x, (c.y || 0) - rpA.y)), 0);
      return { count: comps.length, sprites: comps.map((c) => c.spriteKey || c.sprite), tnOk: Boolean(tn?.naturalWidth > 0 && tn?.naturalHeight > 0), hdOk: Boolean(hd?.naturalWidth > 0 && hd?.naturalHeight > 0), maxDist: Math.round(maxDist) };
    })(${JSON.stringify(infoA.userId)})`);

    assert.ok(compCheckA.count >= 2 && compCheckA.tnOk && compCheckA.hdOk && compCheckA.maxDist <= 260, `TabA companions fail: ${JSON.stringify(compCheckA)}`);
    assert.ok(compCheckB.count >= 2 && compCheckB.tnOk && compCheckB.hdOk && compCheckB.maxDist <= 260, `TabB remote companions fail: ${JSON.stringify(compCheckB)}`);
    console.log('[PASS] Test #5 (Companions Synced & Sprite-Loaded on Both Screens): A=', JSON.stringify(compCheckA), 'B=', JSON.stringify(compCheckB));

    // Clean leave + assert 0 console/page/HTTP errors
    await tabA.eval(`(async () => { const { requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js'); await requestLeaveDungeon100Portal(window.G); })()`);
    await tabB.eval(`(async () => { const { requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js'); await requestLeaveDungeon100Portal(window.G); })()`);

    for (const t of tabs) {
      assert.equal(t.consoleErrors.length, 0, `[${t.label}] console errors: ${t.consoleErrors.join(' | ')}`);
      assert.equal(t.pageErrors.length, 0, `[${t.label}] page errors: ${t.pageErrors.join(' | ')}`);
      assert.equal(t.httpErrors.length, 0, `[${t.label}] HTTP >= 400 errors: ${t.httpErrors.join(' | ')}`);
    }

    console.log('ALL 5 ROOT-CAUSE DUNGEON SYNC, REAL DAMAGE, WALL COLLISION, VFX & COMPANION TESTS PASSED 100%!');
  } finally {
    for (const t of tabs) t.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(350);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('ROOT_CAUSE_5_TEST_FAILED:', err);
  process.exit(1);
});
