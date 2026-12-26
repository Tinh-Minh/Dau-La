// ============================================================================
// E2E LIVE SUPABASE TEST: 100% SERVER-AUTHORITATIVE DUNGEON & WORLD SYNC
// Verifies Migration 020 against LIVE Supabase (`iogyrqqdibtstzsltgny`):
//   1. Staggered Entry Parity (Nick A enters Tầng 1, Nick B enters 2s later -> 100% identical entity UUIDs, coords, HP, mobs_alive)
//   2. Real-Time Combat & Contribution Sync (Nick A kills mob_1 -> Nick B sees identical mobs_alive-1 & Top Contributions)
//   3. Zero Chrome-Host Dependence (Nick A opens room & disconnects -> Nick B clears Floor 1 -> PostgreSQL auto-advances to Floor 2 -> Nick A reconnects & gets Floor 2!)
//   4. Shared Overworld World Boss HP + Server Auto-Respawn + Static Zero-Local-Spawn Audit
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DUNGEONS_100_BY_ID } from '../js/data/dungeons100.js';
import { buildDungeon100FloorLayout } from '../js/systems/dungeonEngine.js';
import { buildServerFloorConfigFromLayout, hydrateServerEntityToRenderMob } from '../js/systems/serverDungeonSync.js';

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/supabaseCloud.js';

const ROOT = process.cwd();

const sb = {
  async rpc(fnName, body = {}) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) return { data: null, error: { status: res.status, message: data?.message || text, details: data } };
    return { data, error: null };
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loginAccount(username, password) {
  let { data, error } = await sb.rpc('rpc_auth_login', {
    p_username: username,
    p_password: password,
  });
  if (error || !data?.ok || !data?.sessionToken) {
    const reg = await sb.rpc('rpc_auth_register', {
      p_username: username,
      p_password: password,
      p_display_name: username,
    });
    data = reg.data;
    error = reg.error;
  }
  if (error || !data?.ok || !data?.sessionToken) {
    throw new Error(`Login failed for ${username}: ${JSON.stringify(error || data)}`);
  }
  return { userId: String(data.user.id), token: data.sessionToken, username };
}

async function main() {
  console.log('=== SERVER-AUTHORITATIVE DUNGEON & WORLD SYNC LIVE E2E ===');
  const acctA = await loginAccount('qa_tr_mslot_a1', 'QaTradePass#2026!');
  const acctB = await loginAccount('qa_tr_mslot_b1', 'QaTradePass#2026!');
  console.log('Logged in QA accounts:', acctA.userId, '&', acctB.userId);

  const dg64 = DUNGEONS_100_BY_ID['dg_064'];
  assert.ok(dg64, 'dg_064 (Vạn Ma Hỏa Quật) must exist');
  const layout64 = buildDungeon100FloorLayout(dg64, 1);
  const floorCfg64 = buildServerFloorConfigFromLayout(dg64, layout64);
  assert.ok(floorCfg64.combatRooms.length >= 3, 'Combat rooms must be extracted cleanly');

  const runSuffix = `qa_${Date.now().toString(36)}`;

  // -------------------------------------------------------------------------
  // SCENARIO 1: Staggered Entry Parity (#64 Vạn Ma Hỏa Quật — 90 mobs + Boss)
  // -------------------------------------------------------------------------
  const cycle1 = `qa_s1_${runSuffix}`;
  const enter1A = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle1,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: floorCfg64,
    p_character_name: 'NickA_QA',
    p_token: acctA.token,
  });
  assert.ok(!enter1A.error && enter1A.data?.ok, `S1 Nick A enter failed: ${JSON.stringify(enter1A.error || enter1A.data)}`);
  assert.equal(enter1A.data.created, true, 'First entrant must create server instance');
  const instA = enter1A.data.instance;
  const entsA = enter1A.data.entities;
  assert.ok(entsA.length >= 60, `Expected dense floor roster on #64, got ${entsA.length}`);
  assert.equal(instA.current_floor, 1);
  assert.equal(instA.boss_alive, true);

  // Wait 2 seconds, then Nick B enters fresh
  await sleep(2000);
  const enter1B = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle1,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: floorCfg64,
    p_character_name: 'NickB_QA',
    p_token: acctB.token,
  });
  assert.ok(!enter1B.error && enter1B.data?.ok, `S1 Nick B enter failed: ${JSON.stringify(enter1B.error || enter1B.data)}`);
  assert.equal(enter1B.data.created, false, 'Second entrant MUST join existing server instance');
  assert.equal(enter1B.data.instance.id, instA.id, 'Instance UUID must match 100%');
  assert.equal(enter1B.data.entities.length, entsA.length, 'Entity count must match 100%');
  assert.equal(enter1B.data.instance.mobs_alive, instA.mobs_alive, 'mobs_alive must match 100%');
  assert.equal(enter1B.data.instance.boss_alive, instA.boss_alive, 'boss_alive must match 100%');

  const idsA = entsA.map((e) => `${e.id}:${e.x}:${e.y}:${e.hp}`).sort();
  const idsB = enter1B.data.entities.map((e) => `${e.id}:${e.x}:${e.y}:${e.hp}`).sort();
  assert.deepEqual(idsB, idsA, '100% of entity UUIDs, coords & HP must be identical between Nick A and Nick B');

  // Verify hydration produces valid render mobs with zero NaN
  const hydA = entsA.map((r) => hydrateServerEntityToRenderMob(r, dg64));
  assert.ok(hydA.every((m) => m.isServerAuthoritative && m.serverEntityId && Number.isFinite(m.hp) && m.hp > 0));
  console.log(`[PASS] Scenario 1: Staggered entry parity verified (${entsA.length} entities, mobs_alive=${instA.mobs_alive}, 100% UUID/coord/HP match)`);

  // -------------------------------------------------------------------------
  // SCENARIO 2: Real-Time Combat, Kill & Contribution Sync
  // -------------------------------------------------------------------------
  const targetMob = entsA.find((e) => e.entity_kind === 'mob');
  assert.ok(targetMob, 'Must find a regular mob to attack');
  const startAlive = instA.mobs_alive;
  const hit1 = await sb.rpc('rpc_dungeon_apply_action', {
    p_instance_id: instA.id,
    p_floor: 1,
    p_hits: [{ entityId: targetMob.id, damage: 1500, damageType: 'physical', isCrit: false }],
    p_support_score: 250,
    p_token: acctA.token,
  });
  assert.ok(!hit1.error && hit1.data?.ok, `S2 hit1 failed: ${JSON.stringify(hit1.error || hit1.data)}`);
  assert.equal(hit1.data.updatedEntities.length, 1);
  assert.ok(hit1.data.updatedEntities[0].hp < targetMob.max_hp, 'Server must deduct HP');

  // Finish killing targetMob (using valid non-cheat chunks <= max_hp * 0.45 per hit)
  const killChunk = Math.max(500, Math.floor(targetMob.max_hp * 0.4));
  const killRes = await sb.rpc('rpc_dungeon_apply_action', {
    p_instance_id: instA.id,
    p_floor: 1,
    p_hits: [
      { entityId: targetMob.id, damage: killChunk, damageType: 'physical', isCrit: true },
      { entityId: targetMob.id, damage: killChunk, damageType: 'physical', isCrit: true },
      { entityId: targetMob.id, damage: killChunk, damageType: 'physical', isCrit: true },
    ],
    p_support_score: 0,
    p_token: acctA.token,
  });
  assert.ok(!killRes.error && killRes.data?.ok, `S2 kill failed: ${JSON.stringify(killRes.error || killRes.data)}`);
  assert.equal(killRes.data.instance.mobs_alive, startAlive - 1, 'mobs_alive must decrement by exactly 1');
  assert.ok(killRes.data.topContributions.some((c) => c.user_id === acctA.userId && c.total_score > 0), 'Nick A contribution must be tallied on server');

  // Nick B queries server state -> sees exact same decremented mobs_alive & targetMob removed
  const sync2B = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle1,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: floorCfg64,
    p_character_name: 'NickB_QA',
    p_token: acctB.token,
  });
  assert.ok(!sync2B.error && sync2B.data?.ok);
  assert.equal(sync2B.data.instance.mobs_alive, startAlive - 1, 'Nick B must see exact mobs_alive - 1');
  assert.ok(!sync2B.data.entities.some((e) => e.id === targetMob.id), 'Dead mob must no longer be in alive list for Nick B');
  assert.ok(sync2B.data.contributions.some((c) => c.user_id === acctA.userId && c.total_score > 0), 'Nick B must see Nick A on server Top Contributions');
  console.log(`[PASS] Scenario 2: Combat kill & contribution sync verified (mobs_alive ${startAlive} -> ${sync2B.data.instance.mobs_alive})`);

  // -------------------------------------------------------------------------
  // SCENARIO 3: ZERO Chrome-Host Dependence (Tab A killed -> Tab B clears Floor 1 -> Server spawns Floor 2!)
  // -------------------------------------------------------------------------
  const cycle3 = `qa_s3_nohost_${runSuffix}`;
  const miniCfg = { ...floorCfg64, mobCount: 4, eliteCount: 1 };
  const enter3A = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle3,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: miniCfg,
    p_character_name: 'NickA_ClosedTab',
    p_token: acctA.token,
  });
  assert.ok(!enter3A.error && enter3A.data?.ok);
  const inst3Id = enter3A.data.instance.id;
  // Simulate Tab A closing completely — Nick A sends ZERO further requests!

  // Nick B joins and clears EVERY entity on Floor 1 (4 mobs + 1 Floor Boss) completely solo
  const enter3B = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle3,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: miniCfg,
    p_character_name: 'NickB_SoloClear',
    p_token: acctB.token,
  });
  assert.ok(!enter3B.error && enter3B.data?.ok);
  assert.equal(enter3B.data.instance.id, inst3Id);

  const floor1Ents = enter3B.data.entities;
  assert.equal(floor1Ents.length, 5, `Expected 4 mobs + 1 Floor Boss, got ${floor1Ents.length}`);

  let advancedRes = null;
  for (const ent of floor1Ents) {
    const chunk = Math.max(1000, Math.floor(ent.max_hp * 0.42));
    const hits = [
      { entityId: ent.id, damage: chunk, damageType: 'physical', isCrit: true },
      { entityId: ent.id, damage: chunk, damageType: 'physical', isCrit: true },
      { entityId: ent.id, damage: chunk, damageType: 'physical', isCrit: true },
    ];
    const r = await sb.rpc('rpc_dungeon_apply_action', {
      p_instance_id: inst3Id,
      p_floor: 1,
      p_hits: hits,
      p_support_score: 0,
      p_token: acctB.token,
    });
    assert.ok(!r.error && r.data?.ok, `S3 clear hit failed: ${JSON.stringify(r.error || r.data)}`);
    if (r.data.floorAdvanced) advancedRes = r.data;
  }
  assert.ok(advancedRes && advancedRes.floorAdvanced === true, 'PostgreSQL MUST auto-advance to Floor 2 even with Nick A completely offline!');
  assert.equal(advancedRes.newFloor, 2);
  assert.ok(Array.isArray(advancedRes.newFloorEntities) && advancedRes.newFloorEntities.length === 5, 'Server must spawn Floor 2 entities automatically');

  // Nick A reconnects fresh -> immediately lands on Floor 2 with Floor 2 entities!
  const reconn3A = await sb.rpc('rpc_dungeon_enter_and_sync', {
    p_dungeon_id: dg64.seq,
    p_cycle_key: cycle3,
    p_tier: dg64.tier,
    p_max_floors: dg64.floors,
    p_floor_config: miniCfg,
    p_character_name: 'NickA_Reconnected',
    p_token: acctA.token,
  });
  assert.ok(!reconn3A.error && reconn3A.data?.ok);
  assert.equal(reconn3A.data.instance.current_floor, 2, 'Reconnected Nick A must immediately receive Floor 2 from PostgreSQL!');
  assert.equal(reconn3A.data.entities.length, 5, 'Reconnected Nick A must receive all 5 Floor 2 entities');
  console.log('[PASS] Scenario 3: Zero Chrome-Host Dependence verified (Nick A offline -> Nick B clears Floor 1 -> PostgreSQL auto-spawns Floor 2 -> Nick A reconnects straight into Floor 2!)');

  // -------------------------------------------------------------------------
  // SCENARIO 4: Shared World Boss Auto-Respawn + Static Zero-Local-Spawn Audit
  // -------------------------------------------------------------------------
  const qaZone = `qa_zone_${runSuffix}`;
  const syncW1 = await sb.rpc('rpc_world_sync_zone', {
    p_zone_id: qaZone,
    p_zone_spawns: [{
      spawnKey: 'qa_boss_1',
      entityKind: 'world_boss',
      name: 'Hắc Y QA World Boss',
      level: 30,
      maxHp: 1000,
      x: 1500,
      y: 1200,
      respawnSec: 15,
    }],
  });
  assert.ok(!syncW1.error && syncW1.data?.ok && syncW1.data.entities.length === 1);
  const wBoss = syncW1.data.entities[0];
  assert.equal(wBoss.status, 'alive');

  // Nick A deals partial hit -> Nick B sees exact same reduced HP!
  const wh1 = await sb.rpc('rpc_world_apply_hit', { p_entity_id: wBoss.id, p_damage: 400, p_token: acctA.token });
  assert.ok(!wh1.error && wh1.data?.ok && wh1.data.entity.hp === 600);
  const syncWMidB = await sb.rpc('rpc_world_sync_zone', { p_zone_id: qaZone, p_zone_spawns: [] });
  assert.equal(syncWMidB.data.entities[0].hp, 600, 'Nick B must see exact 600/1000 shared World Boss HP');

  // Finish killing world boss -> server sets status=dead + 15s respawn_at
  const wh2 = await sb.rpc('rpc_world_apply_hit', { p_entity_id: wBoss.id, p_damage: 400, p_token: acctB.token });
  const wh3 = await sb.rpc('rpc_world_apply_hit', { p_entity_id: wBoss.id, p_damage: 400, p_token: acctB.token });
  assert.ok(!wh2.error && !wh3.error && wh3.data?.killed === true);
  const syncWDead = await sb.rpc('rpc_world_sync_zone', { p_zone_id: qaZone, p_zone_spawns: [] });
  assert.equal(syncWDead.data.entities[0].status, 'dead', 'World Boss must be dead on server');
  assert.ok(syncWDead.data.entities[0].respawn_at, 'Server must schedule respawn_at');
  console.log('  Waiting 15.5s to verify real PostgreSQL World Boss auto-respawn...');
  await sleep(15500);
  const syncWRespawn = await sb.rpc('rpc_world_sync_zone', { p_zone_id: qaZone, p_zone_spawns: [] });
  assert.equal(syncWRespawn.data.entities[0].status, 'alive', 'World Boss MUST auto-respawn on server after respawn_sec');
  assert.equal(syncWRespawn.data.entities[0].hp, 1000, 'Respawned World Boss must have full HP');

  // Static Zero-Local-Spawn Audit
  const uiSrc = fs.readFileSync(path.join(ROOT, 'js/systems/dungeonUI.js'), 'utf8');
  assert.ok(!uiSrc.includes('buildDungeon100Floor('), 'dungeonUI.js MUST NOT call legacy local buildDungeon100Floor()!');
  assert.ok(uiSrc.includes('syncServerDungeonOnEnter(') && uiSrc.includes('buildDungeon100FloorFromServer('));
  const gameSrc = fs.readFileSync(path.join(ROOT, 'js/core/game.js'), 'utf8');
  assert.ok(gameSrc.includes('queueServerDungeonHit(') && gameSrc.includes('e.isServerAuthoritative && e.serverEntityId'));
  const agentsSrc = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
  assert.ok(agentsSrc.includes('100% SERVER-AUTHORITATIVE'));
  console.log('[PASS] Scenario 4: Shared World Boss auto-respawn + Static Zero-Local-Spawn audit verified!');
  console.log('ALL 4 SERVER-AUTHORITATIVE E2E SCENARIOS PASSED 100%!');
}

main().catch((err) => {
  console.error('SERVER-AUTHORITATIVE E2E FAILED:', err);
  process.exit(1);
});
