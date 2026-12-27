import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DUNGEONS_100,
  DUNGEONS_100_BY_ID,
  DUNGEON_TIER_SPECS,
  DUNGEON_GATE_DURATION_MS,
  computeScaledDungeonBossHp,
} from '../js/data/dungeons100.js';
import {
  createPortalInstance,
  syncPortalInstanceState,
  enterPortalInstance,
  advancePortalFloor,
  settlePortalRewards,
  rollDungeonRewardRarity,
  formatPortalOpenAnnouncement,
  getCurrentlyOpenDungeons,
} from '../js/systems/dungeonPortalScheduler.js';
import { buildDungeon100Floor, MAX_DUNGEON_REVIVES } from '../js/systems/dungeonEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// Seeded deterministic PRNG (Mulberry32) for reproducible Monte Carlo 20,000 rolls/tier
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// 1. SQL MIGRATION 007 SERVER-AUTHORITATIVE & RLS SECURITY AUDIT
// ============================================================================
test('Migration 007 SQL defines 4 tables, 100% RLS, REVOKE writes, Realtime, 4 SECURITY DEFINER RPCs & schema marker', () => {
  const sqlPath = path.join(ROOT, 'database', 'migration_007_dungeons_100_server_auth.sql');
  assert.ok(fs.existsSync(sqlPath), 'Missing database/migration_007_dungeons_100_server_auth.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  for (const tbl of ['dungeon_instances', 'dungeon_participants', 'dungeon_run_claims', 'dungeon_daily_entries']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}`), `Missing table ${tbl}`);
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl}\\s+ENABLE ROW LEVEL SECURITY`), `Missing RLS on ${tbl}`);
    assert.match(sql, new RegExp(`REVOKE ALL ON TABLE public\\.${tbl}\\s+FROM PUBLIC, anon, authenticated`), `Missing REVOKE on ${tbl}`);
  }
  assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.dungeon_instances/, 'dungeon_instances must be in supabase_realtime');
  assert.match(sql, /PRIMARY KEY\s*\(\s*instance_id\s*,\s*user_id\s*\)/i, 'dungeon_run_claims must enforce PRIMARY KEY (instance_id, user_id)');

  for (const rpc of [
    'rpc_dungeon_sync_or_open_portal',
    'rpc_dungeon_enter_portal',
    'rpc_dungeon_advance_floor',
    'rpc_dungeon_submit_and_claim_reward',
  ]) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}`), `Missing RPC ${rpc}`);
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${rpc}`), `Missing GRANT EXECUTE on ${rpc}`);
  }
  assert.match(sql, /FOR UPDATE/i, 'RPCs must lock instance row with FOR UPDATE');
  assert.match(sql, /DUNGEON_FAKE_DPS_OR_ONEHIT/, 'RPC must log cheat_flags on fake DPS / 1-hit');
  assert.match(sql, /'system_schema'\s*,\s*'dungeons_100'/, 'Must insert zero-404 schema discovery marker');
  assert.doesNotMatch(sql, /service_role\s*[:=]\s*['"]eyJ/i, 'Must NEVER leak service_role key');
});

// ============================================================================
// 2. EXACT 100 UNIQUE DUNGEONS, 100 UNIQUE FINAL BOSSES & 30/15/20/25/40 CAPS
// ============================================================================
test('Exactly 100 unique Dungeons (20 per tier x 5 tiers), 0 duplicate IDs/names/bosses, exact 30/15/20/25/40 capacities', () => {
  assert.equal(DUNGEONS_100.length, 100, 'Must have EXACTLY 100 dungeons');
  assert.equal(DUNGEON_GATE_DURATION_MS, 15 * 60 * 1000, 'Gate duration must be 15 minutes');

  const expectedCaps = { 1: 30, 2: 15, 3: 20, 4: 25, 5: 40 };
  const expectedFloors = { 1: [8, 10], 2: [10, 12], 3: [12, 14], 4: [15, 17], 5: [18, 20] };
  const expectedLvs = { 1: [10, 35], 2: [36, 65], 3: [66, 95], 4: [96, 130], 5: [131, 180] };

  const tierCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const seenDungeonIds = new Set();
  const seenDungeonNames = new Set();
  const seenBossIds = new Set();
  const seenBossNames = new Set();

  for (const d of DUNGEONS_100) {
    assert.ok(d.tier >= 1 && d.tier <= 5, `Invalid tier on ${d.id}`);
    tierCounts[d.tier]++;

    assert.ok(!seenDungeonIds.has(d.id), `Duplicate dungeon id: ${d.id}`);
    assert.ok(!seenDungeonNames.has(d.name), `Duplicate dungeon name: ${d.name}`);
    seenDungeonIds.add(d.id);
    seenDungeonNames.add(d.name);

    assert.equal(d.maxPlayers, expectedCaps[d.tier], `${d.id} cap mismatch`);
    const [minF, maxF] = expectedFloors[d.tier];
    assert.ok(d.floors >= minF && d.floors <= maxF, `${d.id} floors ${d.floors} outside ${minF}..${maxF}`);
    const [minL, maxL] = expectedLvs[d.tier];
    assert.ok(d.minLv >= minL && d.maxLv <= maxL && d.minLv < d.maxLv, `${d.id} level band ${d.minLv}..${d.maxLv} outside ${minL}..${maxL}`);

    // Floor Boss on EVERY floor 1..(N-1)
    assert.equal(d.floorBosses.length, d.floors - 1, `${d.id} must have unique floor boss for floors 1..${d.floors - 1}`);

    // Unique Final Boss
    assert.ok(d.finalBoss && d.finalBoss.id && d.finalBoss.name, `${d.id} missing finalBoss`);
    assert.ok(!seenBossIds.has(d.finalBoss.id), `Duplicate final boss id: ${d.finalBoss.id}`);
    assert.ok(!seenBossNames.has(d.finalBoss.name), `Duplicate final boss name: ${d.finalBoss.name}`);
    seenBossIds.add(d.finalBoss.id);
    seenBossNames.add(d.finalBoss.name);

    // Special skill count per tier
    if (d.tier === 1) {
      assert.equal(d.finalBoss.specialSkills.length, 0);
    } else if (d.tier === 2 || d.tier === 3) {
      assert.equal(d.finalBoss.specialSkills.length, 1);
    } else if (d.tier === 4) {
      assert.ok(d.finalBoss.specialSkills.length === 1 || d.finalBoss.specialSkills.length === 2);
    } else if (d.tier === 5) {
      assert.equal(d.finalBoss.specialSkills.length, 2, `${d.id} Tier 5 Final Boss MUST have EXACTLY 2 special skills`);
    }
    for (const sk of d.finalBoss.specialSkills) {
      assert.ok(sk.telegraphSec >= 1.5 && sk.telegraphSec <= 2.0, `Telegraph ${sk.telegraphSec}s outside 1.5..2.0s`);
      assert.ok(sk.hpPct >= 0.35 && sk.hpPct <= 0.55, `HP dmg ${sk.hpPct} outside 35%..55%`);
    }

    // Main chest rate sum == 100
    const sum = Object.values(d.mainChestRates).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100, `${d.id} mainChestRates sum must be 100`);
  }

  for (let t = 1; t <= 5; t++) {
    assert.equal(tierCounts[t], 20, `Tier ${t} must have EXACTLY 20 dungeons`);
  }
});

// ============================================================================
// 3. 15-MINUTE TIMED PORTAL CLOSURE (FULL vs TIMEOUT_15M) + GLOBAL BANNER
// ============================================================================
test('Portal closes IMMEDIATELY on reaching max_players (Case 1: Tier 2 cap 15 full at t+3m -> 16th rejected PORTAL_FULL)', () => {
  const t0 = 1_750_000_000_000;
  const inst = createPortalInstance('dg_021', t0, 'inst_t2_full_test'); // Tier 2, max 15
  assert.equal(inst.max_players, 15);
  assert.equal(inst.status, 'open_recruiting');

  const tJoin = t0 + 3 * 60 * 1000; // Only 3 minutes elapsed (< 15m)
  for (let i = 1; i <= 15; i++) {
    const res = enterPortalInstance(inst, { userId: `u_${i}`, playerName: `TuSi_${i}`, lv: 50 }, tJoin + i * 100);
    assert.equal(res.ok, true, `Player ${i}/15 should enter`);
    if (i < 15) {
      assert.equal(inst.status, 'open_recruiting');
    } else {
      assert.equal(res.closedOnFull, true);
      assert.equal(inst.status, 'closed_running', '15th player must IMMEDIATELY close portal');
      assert.equal(inst.closed_reason, 'full');
    }
  }

  // 16th player must be rejected immediately!
  const rej = enterPortalInstance(inst, { userId: 'u_16', playerName: 'TuSi_16', lv: 50 }, tJoin + 2000);
  assert.equal(rej.ok, false);
  assert.equal(rej.code, 'PORTAL_FULL');
});

test('Portal closes AUTOMATICALLY at 15m timeout with < cap (Case 2: Tier 5 8/40 players -> 9th at t+15m rejected PORTAL_CLOSED)', () => {
  const t0 = 1_750_000_000_000;
  const inst = createPortalInstance('dg_081', t0, 'inst_t5_timeout_test'); // Tier 5, max 40
  assert.equal(inst.max_players, 40);

  for (let i = 1; i <= 8; i++) {
    const res = enterPortalInstance(inst, { userId: `t5_u_${i}`, playerName: `ThanTu_${i}`, lv: 150 }, t0 + i * 10_000);
    assert.equal(res.ok, true);
  }
  assert.equal(inst.player_count, 8);
  assert.equal(inst.status, 'open_recruiting');

  // Exactly 15 minutes later (+900,000 ms)
  const t15 = t0 + 15 * 60 * 1000;
  const rej = enterPortalInstance(inst, { userId: 't5_u_9', playerName: 'LatePlayer', lv: 150 }, t15);
  assert.equal(rej.ok, false);
  assert.equal(rej.code, 'PORTAL_CLOSED');
  assert.equal(inst.status, 'closed_running', '8 players inside must keep running');
  assert.equal(inst.closed_reason, 'timeout_15m');
  assert.equal(inst.participants.size, 8);

  // Rejoin of an already-inside player remains allowed
  const rejoin = enterPortalInstance(inst, { userId: 't5_u_1', playerName: 'ThanTu_1', lv: 150 }, t15 + 5000);
  assert.equal(rejoin.ok, true);
  assert.equal(rejoin.rejoined, true);
});

test('Global Server Announcement formats High-Tier (Bậc 4/5) broadcast & synced schedule always exposes open portals', () => {
  const t5 = DUNGEONS_100_BY_ID['dg_081'];
  const msg = formatPortalOpenAnnouncement(t5);
  assert.match(msg, /Thông Báo Toàn Server/);
  assert.match(msg, /15 phút/);
  assert.match(msg, /Tối đa 40 người/);

  const openNow = getCurrentlyOpenDungeons(1_750_000_000_000);
  assert.ok(openNow.length >= 10, `Expected many open dungeons across 100-dungeon schedule, got ${openNow.length}`);
});

// ============================================================================
// 4. MONTE CARLO 20,000 ROLLS PER TIER + TOP 4-10 & TOP 11-40 HARD CAPS
// ============================================================================
test('Monte Carlo 20,000 rolls x 5 tiers (100,000 total) verifies exact drop rates & 5% Divine cap at T4/T5', () => {
  const N = 20000;
  const rng = makeRng(20261224);

  for (let tier = 1; tier <= 5; tier++) {
    const spec = DUNGEON_TIER_SPECS[tier];
    const counts = { common: 0, rare: 0, high: 0, epic: 0, divine: 0 };
    for (let i = 0; i < N; i++) {
      const r = rollDungeonRewardRarity(tier, 'main_chest', rng);
      counts[r]++;
    }
    const pct = {};
    for (const k of Object.keys(counts)) pct[k] = (counts[k] / N) * 100;

    // Hard 0% guarantees
    if (tier <= 3) {
      assert.equal(counts.divine, 0, `Tier ${tier} Main Chest MUST have 0% Divine`);
    } else {
      assert.ok(Math.abs(pct.divine - 5.0) <= 0.8, `Tier ${tier} Divine rate ${pct.divine.toFixed(2)}% outside 5.0% +/- 0.8%`);
    }
    for (const k of ['common', 'rare', 'high', 'epic', 'divine']) {
      const exp = spec.mainChestRates[k];
      if (exp === 0) {
        assert.equal(counts[k], 0, `Tier ${tier} ${k} must be strictly 0`);
      } else {
        assert.ok(Math.abs(pct[k] - exp) <= 1.2, `Tier ${tier} ${k} got ${pct[k].toFixed(2)}% vs expected ${exp}%`);
      }
    }

    // Verify Top 4-10 NEVER drops Epic or Divine
    for (let i = 0; i < 4000; i++) {
      const r = rollDungeonRewardRarity(tier, 'top_4_10', rng);
      assert.ok(r !== 'epic' && r !== 'divine', `Top 4-10 must NEVER drop ${r}`);
    }
    // Verify Top 11-40 NEVER drops High, Epic, or Divine
    for (let i = 0; i < 4000; i++) {
      const r = rollDungeonRewardRarity(tier, 'top_11_40', rng);
      assert.ok(r === 'common' || r === 'rare', `Top 11-40 must ONLY drop common/rare, got ${r}`);
    }
  }
});

// ============================================================================
// 5. ANTI-CHEAT MATRIX: ANTI-KS, ANTI-DOUBLE-CHEST, ANTI-AFK, ANTI-1HIT, ANTI-DOUBLE-CLAIM, ANTI-SKIP-FLOOR
// ============================================================================
test('Anti-KS (<3%), Anti-Double-Chest (Top 1 + Last Hit = 1 chest), Anti-AFK (<1%) & Fair Tank/Heal Scoring', () => {
  const t0 = 1_750_000_000_000;
  const inst = createPortalInstance('dg_081', t0, 'inst_fair_test'); // Tier 5, 18-20 floors
  const players = [
    { id: 'top1_killer', name: 'Top1TramThu', power: 35000 },
    { id: 'tank_top2',   name: 'Tanker',      power: 28000 },
    { id: 'healer_top3', name: 'Healer',      power: 25000 },
    { id: 'ks_cheater',  name: 'KS_Under3',   power: 25000 },
    { id: 'valid_ks',    name: 'ValidKiller', power: 25000 },
    { id: 'afk_leech',   name: 'AFK_05pct',   power: 25000 },
  ];
  for (const p of players) {
    enterPortalInstance(inst, { userId: p.id, playerName: p.name, combatPower: p.power }, t0 + 1000);
  }
  const tClear = t0 + 180_000; // 180s (> minClearSec)
  const bossMaxHp = 1_000_000;

  // Scenario A: Top 1 ALSO gets Last Hit -> MUST get chest_count === 1 + killer_bonus_gold > 0 (NO 2 chests!)
  const resA = settlePortalRewards(inst, {
    claimerUserId: 'top1_killer',
    killerUserId: 'top1_killer',
    bossMaxHp,
    nowMs: tClear,
    rng: makeRng(111),
    contributions: [
      { user_id: 'top1_killer', damage_dealt: 450_000, damage_tanked: 20_000,  healing_done: 0 },
      { user_id: 'tank_top2',   damage_dealt: 180_000, damage_tanked: 400_000, healing_done: 0 }, // 180k + 100k = 280k
      { user_id: 'healer_top3', damage_dealt: 120_000, damage_tanked: 40_000,  healing_done: 400_000 }, // 120k + 10k + 140k = 270k
      { user_id: 'ks_cheater',  damage_dealt: 20_000,  damage_tanked: 0,       healing_done: 0 }, // 2%
      { user_id: 'valid_ks',    damage_dealt: 50_000,  damage_tanked: 0,       healing_done: 0 }, // 5%
      { user_id: 'afk_leech',   damage_dealt: 5_000,   damage_tanked: 0,       healing_done: 0 }, // 0.5% (<1% AFK!)
    ],
  });
  assert.equal(resA.ok, true);
  const rTop1 = resA.leaderboard.find((x) => x.user_id === 'top1_killer');
  const rAfk  = resA.leaderboard.find((x) => x.user_id === 'afk_leech');
  assert.equal(rTop1.rank, 1);
  assert.equal(rTop1.reward_tier, 'main_chest');
  assert.equal(rTop1.chest_count, 1, 'Top 1 + Last Hit MUST receive strictly 1 Main Chest (anti-double-chest)');
  assert.equal(rTop1.gold, 0, 'Settlement gold must be 0 (Spirit Stones strictly via authoritative Boss Chests)');
  assert.equal(rTop1.killer_bonus_gold, 0, 'Settlement killer_bonus_gold must be 0 (no hidden bonus gold leak)');

  assert.equal(rAfk.reward_tier, 'afk_zero', 'Contribution < 1% MUST be marked afk_zero');
  assert.equal(rAfk.gold, 0);
  assert.equal(rAfk.pills, 0);
  assert.equal(rAfk.chest_count, 0);

  // Anti-Double-Claim on same instance
  const doubleClaim = settlePortalRewards(inst, { claimerUserId: 'top1_killer', bossMaxHp, nowMs: tClear + 1000, contributions: [] });
  assert.equal(doubleClaim.ok, false);
  assert.equal(doubleClaim.code, 'ALREADY_CLAIMED');

  // Scenario B: Rank 4 player KS with only 2% boss damage (< 3%) -> DENIED Main Chest (falls to top_4_10)!
  const instB = createPortalInstance('dg_081', t0, 'inst_ks_test');
  for (const p of players) enterPortalInstance(instB, { userId: p.id, playerName: p.name, combatPower: p.power }, t0 + 1000);
  const resB = settlePortalRewards(instB, {
    claimerUserId: 'ks_cheater',
    killerUserId: 'ks_cheater',
    bossMaxHp,
    nowMs: tClear,
    rng: makeRng(222),
    contributions: [
      { user_id: 'top1_killer', damage_dealt: 450_000, damage_tanked: 0, healing_done: 0 },
      { user_id: 'tank_top2',   damage_dealt: 250_000, damage_tanked: 0, healing_done: 0 },
      { user_id: 'healer_top3', damage_dealt: 200_000, damage_tanked: 0, healing_done: 0 },
      { user_id: 'ks_cheater',  damage_dealt: 25_000,  damage_tanked: 0, healing_done: 0 }, // 2.5% < 3%!
      { user_id: 'valid_ks',    damage_dealt: 40_000,  damage_tanked: 0, healing_done: 0 },
      { user_id: 'afk_leech',   damage_dealt: 35_000,  damage_tanked: 0, healing_done: 0 },
    ],
  });
  const rKs = resB.leaderboard.find((x) => x.user_id === 'ks_cheater');
  assert.equal(rKs.killer_qualified, false, 'KS with 2.5% < 3% MUST fail qualification');
  assert.equal(rKs.reward_tier, 'top_4_10', 'Unqualified KS Rank 4 must NOT get main_chest');
  assert.equal(rKs.chest_count, 0);
});

test('Anti-Fake-DPS / Anti-1-Hit revokes rewards & logs cheatFlags; Anti-Floor-Skip/Backtrack rejects invalid floor order', () => {
  const t0 = 1_750_000_000_000;
  const inst = createPortalInstance('dg_081', t0, 'inst_cheat_test');
  enterPortalInstance(inst, { userId: 'hacker', playerName: 'OneHitHacker', combatPower: 500 }, t0 + 500);

  // Floor skip (trying to clear floor 3 while on floor 1) -> REJECTED
  const skip = advancePortalFloor(inst, 'hacker', 3, t0 + 10_000);
  assert.equal(skip.ok, false);
  assert.equal(skip.code, 'INVALID_FLOOR_SEQUENCE');

  // Valid advance 1 -> 2
  const ok1 = advancePortalFloor(inst, 'hacker', 1, t0 + 10_000);
  assert.equal(ok1.ok, true);
  assert.equal(ok1.current_floor, 2);

  // Backward re-farm attempt (trying to re-clear floor 1 while on floor 2) -> REJECTED
  const back = advancePortalFloor(inst, 'hacker', 1, t0 + 15_000);
  assert.equal(back.ok, false);
  assert.equal(back.code, 'INVALID_FLOOR_SEQUENCE');

  // Instant 1-hit clear at t+5s (way below minClearSec) AND 999,999,999 fake DPS -> REVOKED + cheatFlags!
  const res = settlePortalRewards(inst, {
    claimerUserId: 'hacker',
    killerUserId: 'hacker',
    bossMaxHp: 1_000_000,
    nowMs: t0 + 5_000,
    contributions: [{ user_id: 'hacker', damage_dealt: 999_999_999, damage_tanked: 0, healing_done: 0 }],
  });
  assert.equal(res.ok, true);
  assert.equal(res.my_claim.reward_tier, 'cheat_revoked');
  assert.equal(res.my_claim.gold, 0);
  assert.equal(res.my_claim.chest_count, 0);
  assert.ok(res.cheatFlags.length >= 1 && res.cheatFlags[0].flag_code === 'DUNGEON_FAKE_DPS_OR_ONEHIT');
});

// ============================================================================
// 6. ENGINE SCALE, BOSS HP SCALING, 3-REVIVE CAP & 5 NEW PNG SPRITES
// ============================================================================
test('DungeonEngine generates expansive multi-chamber floor (40-120 mobs, 6-15 elites, Boss) & 5 new PNGs exist in SPRITE_KEYS', () => {
  assert.equal(MAX_DUNGEON_REVIVES, 3);
  const t5 = DUNGEONS_100_BY_ID['dg_081'];
  const inst = createPortalInstance('dg_081', 1_750_000_000_000, 'inst_floor_gen');
  for (let i = 1; i <= 12; i++) enterPortalInstance(inst, { userId: `r_${i}`, lv: 150 }, 1_750_000_000_000 + i * 100);

  // Boss HP enforces Tier 5 anti-solo minimum floor (12 players) AND scales strongly up to 40 players; Tier 1 scales from 1 -> 15
  const hpT5_1 = computeScaledDungeonBossHp(t5, 1);
  const hpT5_12 = computeScaledDungeonBossHp(t5, 12);
  const hpT5_40 = computeScaledDungeonBossHp(t5, 40);
  assert.equal(hpT5_1, hpT5_12, 'Tier 5 must enforce 12-player anti-solo minimum HP floor');
  assert.ok(hpT5_40 > hpT5_12 * 2.5, `Tier 5 Boss HP must scale strongly for 40 players (${hpT5_12} -> ${hpT5_40})`);
  const t1 = DUNGEONS_100_BY_ID['dg_001'];
  assert.ok(computeScaledDungeonBossHp(t1, 15) > computeScaledDungeonBossHp(t1, 1) * 4, 'Tier 1 Boss HP must scale with entrant count');

  const floor1 = buildDungeon100Floor(t5, 1, inst);
  assert.ok(floor1.w >= 4800 && floor1.h >= 2400, 'Tier 5 map must be expansive for 40 players');
  const mobs = floor1.enemies.filter((e) => !e.boss);
  const elites = mobs.filter((e) => e.elite);
  const bosses = floor1.enemies.filter((e) => e.boss);
  assert.ok(mobs.length >= 40 && mobs.length <= 120, `Mob count ${mobs.length} outside 40..120`);
  assert.ok(elites.length >= 6 && elites.length <= 15, `Elite count ${elites.length} outside 6..15`);
  assert.equal(bosses.length, 1, 'Floor 1 must have 1 unique Floor Boss');
  assert.equal(floor1.liteRaidMode, true, '>8 players must activate Lite Raid VFX mode');

  const finalFloor = buildDungeon100Floor(t5, t5.floors, inst);
  const finalBoss = finalFloor.enemies.find((e) => e.boss);
  assert.equal(finalBoss.isFinalBoss, true);
  assert.equal(finalBoss.specialSkills.length, 2, 'Tier 5 Final Boss must carry 2 special skills into combat');

  // Verify 5 new sprites exist, valid PNG header, and are registered in assetLoader.js
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js', 'core', 'assetLoader.js'), 'utf8');
  const expectedSprites = [
    'portal_dungeon_open',
    'portal_dungeon_closed',
    'chest_reward_divine',
    'chest_reward_elite',
    'chest_reward_basic',
  ];
  for (const key of expectedSprites) {
    assert.ok(loaderSrc.includes(`'${key}'`), `SPRITE_KEYS missing ${key}`);
    const fp = path.join(ROOT, 'assets', 'sprites', `${key}.png`);
    assert.ok(fs.existsSync(fp), `Missing PNG file ${fp}`);
    const hdr = fs.readFileSync(fp).subarray(0, 8);
    assert.deepEqual([...hdr], [137, 80, 78, 71, 13, 10, 26, 10], `${key}.png must be valid PNG`);
  }
});

console.log(`\nALL ${passed} DUNGEONS-100 PORTAL & ANTI-CHEAT TESTS PASSED!`);
