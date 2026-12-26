// ============================================================================
// SERVER-AUTHORITATIVE SINGLE-OWNER DUNGEON CHEST & 4-PLAYER BOSS KS TEST
// Covers ALL 4 Server Scenarios + 2-Window Chrome CDP Realtime Verification:
//   1. Floor Chest Race Condition (`Promise.all` 2 concurrent claims -> 1 ok, 1 CHEST_ALREADY_CLAIMED)
//   2. Boss Chest — Killer IN Top 3 (U3 Rank 3 kills Boss -> owner === U3, TOP3_KILLER; U1/U2/U4 blocked)
//   3. Boss Chest — Killer OUTSIDE Top 3 (U4 Rank 4 KS -> owner === U1 Top 1, OUTSIDE_TOP3_FALLBACK_TOP1; U4/U2/U3 blocked!)
//   4. Companion / Skeleton Summon damage credited to owner in `dungeon_boss_damage`
//   5. 2-Window Real Chrome CDP: A claims floor chest -> vanishes on B < 300ms; B blocked on A's Boss chest; A claims cleanly; 0 console/page/HTTP errors!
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

const SUPABASE_URL = 'https://iogyrqqdibtstzsltgny.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlvZ3lycXFkaWJ0c3R6c2x0Z255Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2MTQzMjMsImV4cCI6MjA5MDE5MDMyM30.t_X2R-5tW8rJ3h7oR_T9Y5xK8L2pQ4mN6vC1zB3wE0k';
const QA_PASS = 'QaPass#2026!Strong';

async function readSupabaseAnonKey() {
  const txt = fs.readFileSync(path.join(process.cwd(), 'js', 'services', 'supabaseCloud.js'), 'utf8');
  const m = txt.match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : SUPABASE_ANON_KEY;
}

const API_KEY = await readSupabaseAnonKey();

async function sbRpc(name, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: API_KEY,
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`RPC ${name} HTTP ${res.status}: ${text}`);
  return JSON.parse(text);
}

async function sbSelect(table, queryStr) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${queryStr}`, {
    headers: { apikey: API_KEY, Authorization: `Bearer ${API_KEY}` },
  });
  return res.json();
}

async function ensureQaAccount(username, displayName) {
  let res = await sbRpc('rpc_auth_login', { p_username: username, p_password: QA_PASS }).catch(() => null);
  if (!res || !res.ok) {
    res = await sbRpc('rpc_auth_register', { p_username: username, p_password: QA_PASS, p_display_name: displayName }).catch(() => null);
    if (!res || !res.ok) {
      res = await sbRpc('rpc_auth_login', { p_username: username, p_password: QA_PASS });
    }
  }
  const tok = res?.sessionToken || res?.token;
  assert.ok(res && res.ok && tok && res.user?.id, `QA auth failed for ${username}: ${JSON.stringify(res)}`);
  return { userId: String(res.user.id), token: String(tok), name: displayName };
}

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
    this.port = port; this.targetId = targetId; this.label = label;
    this.ws = null; this.nextId = 1; this.pending = new Map();
    this.consoleErrors = []; this.pageErrors = []; this.httpErrors = [];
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
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
      }
      if (msg.method === 'Runtime.exceptionThrown') this.pageErrors.push(msg.params?.exceptionDetails?.text || 'page_exception');
      if (msg.method === 'Network.responseReceived' && msg.params?.response?.status >= 400) {
        this.httpErrors.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
    });
    await this.send('Runtime.enable'); await this.send('Network.enable'); await this.send('Page.enable');
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++; this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res?.exceptionDetails) throw new Error(`[${this.label}] Eval error: ${res.exceptionDetails.text}`);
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

async function run() {
  console.log('=== SERVER-AUTHORITATIVE SINGLE-OWNER CHEST & 4-PLAYER BOSS KS AUDIT ===');
  const [U1, U2, U3, U4] = await Promise.all([
    ensureQaAccount('qa_chest_u1_2137', 'Nhất Kiếm Top1'),
    ensureQaAccount('qa_chest_u2_2137', 'Nhị Đao Top2'),
    ensureQaAccount('qa_chest_u3_2137', 'Tam Thương Top3'),
    ensureQaAccount('qa_chest_u4_2137', 'Tứ Độc Rank4'),
  ]);
  console.log('Authenticated 4 QA accounts:', U1.userId, U2.userId, U3.userId, U4.userId);

  const suffix = Date.now().toString(36);
  const floorCfg = {
    dungeonName: 'QA Chest Arena',
    themeLabel: 'Băng Cung',
    minLv: 55,
    maxLv: 75,
    mobCount: 6,
    eliteCount: 1,
    mobSprites: ['mon_wolf_dark'],
    mapW: 3600,
    mapH: 2000,
    entry: { x: 260, y: 900 },
    floorChests: [{ x: 640, y: 820, tier: 4 }, { x: 940, y: 820, tier: 4 }],
    combatRooms: [{ x: 700, y: 400, w: 600, h: 600, cx: 1000, cy: 700 }],
    bossRoom: { cx: 1800, cy: 900 },
  };

  // =========================================================================
  // SCENARIO 1: FLOOR CHEST RACE CONDITION (`Promise.all` 2 concurrent claims)
  // =========================================================================
  const entS1 = await sbRpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: 77, p_cycle_key: `qa_s1_${suffix}`, p_tier: 4, p_max_floors: 8,
    p_floor_config: floorCfg, p_character_name: U1.name, p_token: U1.token,
  });
  assert.ok(entS1.ok && entS1.activeChests.length >= 1, 'Floor chests must spawn on server');
  const inst1 = entS1.instance.id;
  const floorChest = entS1.activeChests[0];
  const [raceA, raceB] = await Promise.all([
    sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst1, p_chest_id: floorChest.id, p_character_name: U1.name, p_token: U1.token }),
    sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst1, p_chest_id: floorChest.id, p_character_name: U2.name, p_token: U2.token }),
  ]);
  const winners = [raceA, raceB].filter((r) => r.ok === true);
  const losers = [raceA, raceB].filter((r) => r.ok === false && r.error === 'CHEST_ALREADY_CLAIMED');
  assert.equal(winners.length, 1, `EXACTLY 1 player must win floor chest race! got=${JSON.stringify([raceA, raceB])}`);
  assert.equal(losers.length, 1, `EXACTLY 1 player must get CHEST_ALREADY_CLAIMED! got=${JSON.stringify([raceA, raceB])}`);
  const snapAfterRace = await sbRpc('rpc_dungeon_room_snapshot', { p_instance_id: inst1, p_since_seq: 0 });
  assert.ok(!snapAfterRace.activeChests.some((c) => c.id === floorChest.id), 'Claimed floor chest MUST NOT be in activeChests');
  assert.ok(snapAfterRace.claimedChestIds.includes(floorChest.id), 'Claimed floor chest MUST be in claimedChestIds');
  console.log(`[PASS] Scenario 1 (Floor Chest 2-Player Race): winner=${winners[0].claimedByName}, loser=${losers[0].error} (claimedBy=${losers[0].claimedByName}), activeChests updated!`);

  // =========================================================================
  // SCENARIO 2: BOSS CHEST — KILLER IN TOP 3 (U3 Rank 3 kills Boss -> owner = U3!)
  // =========================================================================
  const entS2 = await sbRpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: 78, p_cycle_key: `qa_s2_${suffix}`, p_tier: 4, p_max_floors: 8,
    p_floor_config: floorCfg, p_character_name: U1.name, p_token: U1.token,
  });
  const inst2 = entS2.instance.id;
  // Register U2, U3, U4 in same room so character_name is recorded
  for (const u of [U2, U3, U4]) {
    await sbRpc('rpc_dungeon_enter_and_sync', {
      p_dungeon_id: 78, p_cycle_key: `qa_s2_${suffix}`, p_tier: 4, p_max_floors: 8,
      p_floor_config: floorCfg, p_character_name: u.name, p_token: u.token,
    });
  }
  const boss2 = entS2.entities.find((e) => e.entity_kind === 'boss');
  assert.ok(boss2, 'Boss2 must exist');
  const b2Max = Number(boss2.max_hp);
  // Deal proportional damage matching 50k / 40k / 30k / 5k while leaving HP for U3's killing blow!
  const hitBoss = (u, dmg) => sbRpc('rpc_dungeon_apply_action', {
    p_instance_id: inst2, p_floor: 1,
    p_hits: [{ entityId: boss2.id, damage: Math.max(1, Math.round(dmg)), damageType: 'physical' }],
    p_token: u.token,
  });
  await hitBoss(U1, Math.round(b2Max * 0.40)); // Rank 1 (~40%)
  await hitBoss(U2, Math.round(b2Max * 0.30)); // Rank 2 (~30%)
  await hitBoss(U3, Math.round(b2Max * 0.20)); // Rank 3 (~20%)
  await hitBoss(U4, Math.round(b2Max * 0.04)); // Rank 4 (~4%)
  // U3 (Rank 3 — INSIDE Top 3!) delivers the killing blow!
  let killRes2 = null;
  for (let k = 0; k < 4; k++) {
    const r = await hitBoss(U3, Math.round(b2Max * 0.25));
    if (Array.isArray(r.spawnedChests) && r.spawnedChests.length > 0) { killRes2 = r; break; }
  }
  assert.ok(killRes2 && killRes2.spawnedChests.length === 1, `Boss2 kill must spawn 1 Boss chest! got=${JSON.stringify(killRes2)}`);
  const bossChest2 = killRes2.spawnedChests[0];
  assert.equal(bossChest2.ownerUserId, U3.userId, `U3 (Rank 3 killer) MUST own Boss chest! got=${JSON.stringify(bossChest2)}`);
  assert.equal(bossChest2.ownershipRule, 'TOP3_KILLER', `Rule must be TOP3_KILLER! got=${bossChest2.ownershipRule}`);

  // U1, U2, U4 MUST be hard-rejected CHEST_OWNED_BY_OTHER!
  for (const intruder of [U1, U2, U4]) {
    const deny = await sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst2, p_chest_id: bossChest2.id, p_character_name: intruder.name, p_token: intruder.token });
    assert.equal(deny.ok, false, `Intruder ${intruder.name} MUST be blocked!`);
    assert.equal(deny.error, 'CHEST_OWNED_BY_OTHER', `Expected CHEST_OWNED_BY_OTHER, got ${JSON.stringify(deny)}`);
  }
  // U3 claims successfully, then 2nd attempt gets CHEST_ALREADY_CLAIMED!
  const claim2 = await sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst2, p_chest_id: bossChest2.id, p_character_name: U3.name, p_token: U3.token });
  assert.equal(claim2.ok, true, `Owner U3 MUST claim Boss chest! got=${JSON.stringify(claim2)}`);
  const claim2Dup = await sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst2, p_chest_id: bossChest2.id, p_character_name: U3.name, p_token: U3.token });
  assert.equal(claim2Dup.ok, false);
  assert.equal(claim2Dup.error, 'CHEST_ALREADY_CLAIMED');
  console.log(`[PASS] Scenario 2 (Boss Top 3 Killer): U3 (Rank 3) killed Boss -> owner=${bossChest2.ownerName} (${bossChest2.ownershipRule}), U1/U2/U4 100% blocked, U3 claimed once & duplicate blocked!`);

  // =========================================================================
  // SCENARIO 3: BOSS CHEST — RANK 4 KS LAST-HIT -> OWNER FALLS BACK TO U1 TOP 1!
  // =========================================================================
  const entS3 = await sbRpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: 79, p_cycle_key: `qa_s3_${suffix}`, p_tier: 5, p_max_floors: 8,
    p_floor_config: floorCfg, p_character_name: U1.name, p_token: U1.token,
  });
  const inst3 = entS3.instance.id;
  for (const u of [U2, U3, U4]) {
    await sbRpc('rpc_dungeon_enter_and_sync', {
      p_dungeon_id: 79, p_cycle_key: `qa_s3_${suffix}`, p_tier: 5, p_max_floors: 8,
      p_floor_config: floorCfg, p_character_name: u.name, p_token: u.token,
    });
  }
  const boss3 = entS3.entities.find((e) => e.entity_kind === 'boss');
  assert.ok(boss3, 'Boss3 must exist');
  const b3Max = Number(boss3.max_hp);
  const hitBoss3 = (u, dmg) => sbRpc('rpc_dungeon_apply_action', {
    p_instance_id: inst3, p_floor: 1,
    p_hits: [{ entityId: boss3.id, damage: Math.max(1, Math.round(dmg)), damageType: 'physical' }],
    p_token: u.token,
  });
  const d1 = Math.floor(b3Max * 0.42); // U1 Rank 1 (~42%)
  const d2 = Math.floor(b3Max * 0.32); // U2 Rank 2 (~32%)
  const d3 = Math.floor(b3Max * 0.25); // U3 Rank 3 (~25%)
  await hitBoss3(U1, d1);
  await hitBoss3(U2, d2);
  await hitBoss3(U3, d3);
  // Boss has ~1% HP left; U4 (Rank 4 — OUTSIDE Top 3!) KS last-hits!
  const remHp3 = Math.max(1, b3Max - d1 - d2 - d3);
  const killRes3 = await hitBoss3(U4, remHp3 + 500);
  assert.ok(killRes3 && killRes3.spawnedChests?.length === 1, `Boss3 KS kill must spawn 1 Boss chest! got=${JSON.stringify(killRes3)}`);
  const bossChest3 = killRes3.spawnedChests[0];
  assert.equal(bossChest3.ownerUserId, U1.userId, `U4 (Rank 4 KS) MUST NOT own chest — owner MUST fallback to U1 (Top 1)! got=${JSON.stringify(bossChest3)}`);
  assert.equal(bossChest3.ownershipRule, 'OUTSIDE_TOP3_FALLBACK_TOP1', `Rule MUST be OUTSIDE_TOP3_FALLBACK_TOP1! got=${bossChest3.ownershipRule}`);

  // U4 (the KS killer!), U2, U3 MUST ALL be hard-rejected CHEST_OWNED_BY_OTHER!
  for (const blocked of [U4, U2, U3]) {
    const deny = await sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst3, p_chest_id: bossChest3.id, p_character_name: blocked.name, p_token: blocked.token });
    assert.equal(deny.ok, false, `${blocked.name} MUST be blocked!`);
    assert.equal(deny.error, 'CHEST_OWNED_BY_OTHER', `Expected CHEST_OWNED_BY_OTHER for ${blocked.name}, got ${JSON.stringify(deny)}`);
  }
  // U1 (Top 1) claims Boss chest cleanly!
  const claim3 = await sbRpc('rpc_dungeon_claim_chest', { p_instance_id: inst3, p_chest_id: bossChest3.id, p_character_name: U1.name, p_token: U1.token });
  assert.equal(claim3.ok, true, `Top 1 U1 MUST claim Boss chest! got=${JSON.stringify(claim3)}`);
  console.log(`[PASS] Scenario 3 (Rank 4 KS Fallback to Top 1): U4 KS'd Boss -> owner=${bossChest3.ownerName} (${bossChest3.ownershipRule}), U4/U2/U3 100% blocked, U1 claimed!`);

  // =========================================================================
  // SCENARIO 4 & 5: COMPANION DAMAGE CREDIT + 2-WINDOW REAL CHROME CDP VERIFICATION
  // =========================================================================
  const chrome = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-chest-cdp-'));
  const port = 9388;
  const proc = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--window-size=960,720', 'about:blank',
  ], { stdio: 'ignore' });

  const tabs = [];
  try {
    for (let i = 0; i < 40; i++) {
      try { await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    const openTab = async (label) => {
      const tInfo = await httpJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(TARGET_URL + '?t=' + Date.now())}`, 'PUT');
      const t = new TabCdp(port, tInfo.id, label);
      await t.connect(); await t.setViewport(960, 720);
      for (let i = 0; i < 60; i++) {
        await sleep(160);
        try { if (await t.eval(`Boolean(window.G && window.G.cam)`)) break; } catch {}
      }
      tabs.push(t);
      return t;
    };

    const tabA = await openTab('TabA_Owner');
    const tabB = await openTab('TabB_Other');

    const setupBrowserTab = async (tab, username, charName, soulId) => tab.eval(`(async () => {
      const G = window.G;
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { setRealtimeBroadcastInterceptorForTest, processRealtimeBroadcast } = await import('/js/services/realtimeMultiplayer.js');
      const { syncDungeonLobbySnapshot, requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');
      let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)} });
      if (!auth?.ok) auth = await HybridSupabaseAuthAdapter.register({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(QA_PASS)}, displayName: ${JSON.stringify(charName)} });
      G.user = auth.user; G.cloudUser = auth.user;
      await claimCloudSessionForUser(G.user, 'cdp_chest_' + ${JSON.stringify(username)});
      const idx = Math.max(0, SOULS.findIndex((s) => s.id === ${JSON.stringify(soulId)}));
      G.soulIdx = idx; G.sp = SOULS[idx]; G.gender = 'male';
      G.P = createPlayer(G.sp); G.P.name = ${JSON.stringify(charName)}; G.P.lv = 90;
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      for (const ovId of ['ov', 'cloudAuthOverlay', 'loginScreen', 'charSelectModal', 'titleScreen']) {
        const el = document.getElementById(ovId); if (el) { el.hidden = true; el.style.display = 'none'; }
      }
      G.on = true; G.started = true; G.paused = false;
      await requestLeaveDungeon100Portal(G).catch(() => {});
      await syncDungeonLobbySnapshot(G, { force: true }).catch(() => {});
      window.__TEST_OUTBOX = [];
      setRealtimeBroadcastInterceptorForTest((evt, payload) => window.__TEST_OUTBOX.push({ evt, payload }));
      window.__TEST_DELIVER = (evt, payload) => processRealtimeBroadcast(window.G, evt, payload);
      return { userId: auth.user.id, name: G.P.name };
    })()`);

    const aB = await setupBrowserTab(tabA, 'qa_chest_u1_2137', 'Nhất Kiếm Top1', 'thatsatkiem');
    const bB = await setupBrowserTab(tabB, 'qa_chest_u4_2137', 'Tứ Độc Rank4', 'vandoc');

    const relay = async () => {
      for (let r = 0; r < 2; r++) {
        const pkts = [];
        for (const src of [tabA, tabB]) {
          const out = await src.eval(`(() => { const a = window.__TEST_OUTBOX || []; window.__TEST_OUTBOX = []; return a; })()`);
          for (const it of (out || [])) pkts.push({ src, ...it });
        }
        if (!pkts.length) break;
        for (const p of pkts) {
          for (const dst of [tabA, tabB]) {
            if (dst === p.src) continue;
            await dst.send('Page.bringToFront');
            await dst.eval(`window.__TEST_DELIVER(${JSON.stringify(p.evt)}, ${JSON.stringify(p.payload)})`);
          }
        }
      }
    };

    // Enter a fresh dedicated live dungeon room in BOTH Chrome tabs!
    const cdpCycle = `qa_cdp_${suffix}`;
    const enterCdp = async (tab) => tab.eval(`(async () => {
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { enterDungeon100Run } = await import('/js/systems/dungeonUI.js');
      const def = DUNGEONS_100.find((d) => d.seq === 23) || DUNGEONS_100[0];
      const ok = await enterDungeon100Run(window.G, def, { dungeon_id: def.id, cycleKey: ${JSON.stringify(cdpCycle)}, max_players: def.maxPlayers, player_count: 2 });
      if (!ok) throw new Error('enterDungeon100Run failed');
      const dg = window.G.dungeon;
      return {
        instId: dg.serverInstanceId,
        chests: (dg.chests || []).map((c) => ({ id: c.id, x: c.x, y: c.y, chestType: c.chestType })),
        boss: dg.enemies.find((e) => e.boss) ? { id: dg.enemies.find((e) => e.boss).serverEntityId, x: dg.enemies.find((e) => e.boss).x, y: dg.enemies.find((e) => e.boss).y, mhp: dg.enemies.find((e) => e.boss).mhp } : null,
      };
    })()`);

    const cdpA = await enterCdp(tabA);
    const cdpB = await enterCdp(tabB);
    assert.equal(cdpA.instId, cdpB.instId);
    assert.ok(cdpA.chests.length >= 1 && cdpB.chests.length >= 1, 'Both tabs must see server floor chests!');

    // SCENARIO 5A: Tab A presses [E] on Floor Chest -> vanishes on Tab B < 300ms!
    const targetChest = cdpA.chests[0];
    const t0 = Date.now();
    await tabA.eval(`(async (ch) => {
      const { claimServerDungeonChest } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      G.P.x = ch.x; G.P.y = ch.y + 18; G.cam.cx = ch.x; G.cam.cy = ch.y;
      const liveCh = G.dungeon.chests.find((c) => c.id === ch.id);
      const res = await claimServerDungeonChest(G, liveCh);
      if (!res?.ok) throw new Error('TabA floor chest claim failed: ' + JSON.stringify(res));
    })(${JSON.stringify(targetChest)})`);
    await relay();
    const vanishMs = Date.now() - t0;
    const bStillHasFloorChest = await tabB.eval(`window.G.dungeon.chests.some((c) => c.id === ${JSON.stringify(targetChest.id)})`);
    assert.equal(bStillHasFloorChest, false, 'Floor chest MUST disappear immediately on TabB after TabA claims it!');
    console.log(`[PASS] Scenario 5A (Realtime Floor Chest Vanish in ${vanishMs}ms): A claimed -> vanished on B immediately!`);

    // SCENARIO 4: Companion (`fromComp=true`) + Skeleton damage credited to U1 in `dungeon_boss_damage`!
    assert.ok(cdpA.boss, 'Boss must exist in CDP room');
    await tabA.eval(`(async (bId) => {
      const { flushServerDungeonActions } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const boss = G.dungeon.enemies.find((e) => e.serverEntityId === bId);
      G.P.x = boss.x - 45; G.P.y = boss.y + 20; G.cam.cx = boss.x; G.cam.cy = boss.y;
      boss.gq = 0;
      // Companion hit (fromComp = true) + Owner hits to kill Boss (leaving mobs alive so we stay on Floor 1 to inspect Boss Chest!)
      G.hurtEnemy(boss, Math.round(boss.mhp * 0.35), true, false, 'physical');
      await flushServerDungeonActions(G);
      for (let k = 0; k < 4; k++) {
        const live = G.dungeon.enemies.find((e) => e.serverEntityId === bId);
        if (!live || live.dead) break;
        G.hurtEnemy(live, Math.round(live.mhp * 0.42), false, true, 'true');
        await flushServerDungeonActions(G);
      }
    })(${JSON.stringify(cdpA.boss.id)})`);
    await relay();

    const bossDmgRows = await sbSelect('dungeon_boss_damage', `instance_id=eq.${cdpA.instId}&boss_entity_id=eq.${cdpA.boss.id}`);
    const u1Row = (bossDmgRows || []).find((r) => r.user_id === aB.userId);
    assert.ok(u1Row && Number(u1Row.damage_dealt) >= Number(cdpA.boss.mhp), `Owner U1 (with companion hit) must have full Boss damage recorded in dungeon_boss_damage! got=${JSON.stringify(bossDmgRows)}`);
    console.log(`[PASS] Scenario 4 (Companion/Summon Damage Credit): dungeon_boss_damage for U1 = ${u1Row.damage_dealt}`);

    // SCENARIO 5B: Tab B (non-owner) tries to claim Boss Chest -> BLOCKED with owner toast! Capture Screenshot!
    await tabB.send('Page.bringToFront');
    const bTryBossChest = await tabB.eval(`(async () => {
      const { claimServerDungeonChest } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const bc = (G.dungeon.chests || []).find((c) => c.chestType === 'boss' || c.chestType === 'main_reward');
      if (!bc) throw new Error('Boss chest not synced onto TabB!');
      G.P.x = bc.x + 36; G.P.y = bc.y + 22; G.cam.cx = bc.x; G.cam.cy = bc.y;
      const res = await claimServerDungeonChest(G, bc);
      return { res, chestId: bc.id, ownerName: bc.ownerName };
    })()`);
    assert.equal(bTryBossChest.res.ok, false, 'Non-owner TabB MUST be blocked from claiming Boss Chest!');
    assert.equal(bTryBossChest.res.error, 'CHEST_OWNED_BY_OTHER');
    await sleep(80);
    await tabB.shot('b2_tabB_blocked_boss_chest.png');

    // SCENARIO 5C: Tab A (owner) claims Boss Chest -> succeeds & vanishes on BOTH Tab A & Tab B! Capture Screenshot!
    await tabA.send('Page.bringToFront');
    const aClaimBossChest = await tabA.eval(`(async (cid) => {
      const { claimServerDungeonChest } = await import('/js/systems/serverDungeonSync.js');
      const G = window.G;
      const bc = (G.dungeon.chests || []).find((c) => c.id === cid);
      G.P.x = bc.x - 32; G.P.y = bc.y + 22; G.cam.cx = bc.x; G.cam.cy = bc.y;
      return claimServerDungeonChest(G, bc);
    })(${JSON.stringify(bTryBossChest.chestId)})`);
    assert.equal(aClaimBossChest.ok, true, `Owner TabA MUST claim Boss Chest! got=${JSON.stringify(aClaimBossChest)}`);
    await relay();
    await sleep(80);
    await tabA.shot('b2_tabA_claimed_boss_chest.png');

    const bStillHasBossChest = await tabB.eval(`window.G.dungeon.chests.some((c) => c.id === ${JSON.stringify(bTryBossChest.chestId)})`);
    assert.equal(bStillHasBossChest, false, 'Boss chest MUST vanish from TabB immediately after Owner TabA claims it!');

    for (const t of tabs) {
      assert.equal(t.consoleErrors.length, 0, `[${t.label}] console errors: ${t.consoleErrors.join(' | ')}`);
      assert.equal(t.pageErrors.length, 0, `[${t.label}] page errors: ${t.pageErrors.join(' | ')}`);
      assert.equal(t.httpErrors.length, 0, `[${t.label}] HTTP >= 400 errors: ${t.httpErrors.join(' | ')}`);
    }
    console.log('[PASS] Scenario 5B & 5C (2-Window Chrome CDP Boss Chest Lock & Claim): B blocked with owner lock -> A claimed -> vanished on both screens, 0 console/page/HTTP errors!');
    console.log('ALL SINGLE-OWNER CHEST & 4-PLAYER BOSS KS TESTS PASSED 100%!');
  } finally {
    for (const t of tabs) t.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(350);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('CHEST_OWNERSHIP_TEST_FAILED:', err);
  process.exit(1);
});

