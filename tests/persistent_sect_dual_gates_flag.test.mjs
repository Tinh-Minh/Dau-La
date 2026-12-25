// Automated Verification Suite for 24/24 Persistent Sect, Dual Gates & Flag Circle (v2.8.0)
// Covers all 6 core scenarios:
//   1. Offline Owner 24/24 Persistence & Auto-Defense NPC Counter-Attack (founder_class_id, 0 NaN)
//   2. Closed Gate Mode (gate_policy='closed'): blocks walk, dash, Khinh Công & Flying Mounts for outsiders; allows members
//   3. Breaking Main Gate (gate_hp=0) NEVER kills Flag (flag_alive=true, leader_user_id unchanged)
//   4. Tier 4 Master Gate ALWAYS LOCKED (even when gate_policy='open'): blocks walk, Khinh Công, Flying Mounts & ranged from Tier 3; ONLY owner passes freely
//   5. Breaking Tier 4 Master Gate (inner_gate_hp=0) + Authoritative Flag Circle (anti-cheat before breach, progress climbs inside circle, decays on leave, falls ONLY at 100% + logs defense report)
//   6. SQL Migration 012 integrity + Offline Leader Defense Report delivery into System Chat

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

import { makeMaterial } from '../js/config/items.js';
import { snapToSafeInteriorLand } from '../js/config/worldData.js';
import {
  SECT_DEFAULT_RADIUS,
  SECT_INNER_GATE_DEFAULT_HP,
  SECT_CAPTURE_CIRCLE_RADIUS,
  clearOpenWorldSectsCache,
  setOpenWorldSectsForTest,
  setOpenWorldSectTransport,
  executeSectClaimLand,
  setSectGatePolicy,
  repairSectGates,
  tryDamageSectGates,
  tickSectFlagCircle,
  decaySectFlagCircle,
  enforceOpenWorldSectBarrier,
  canUserAccessSectTier,
  getAllOpenWorldSects,
  getOpenWorldSectById,
  getSectTierZones,
  getSectGateCoords,
  getSectInnerGateCoords,
  getSectFlagCoords,
  flushOfflineSectDefenseReports,
  resetDeliveredSectDefenseLogs,
} from '../js/systems/openWorldSect.js';
import {
  ensureLivingNpcsForSect,
  getSectAlarmState,
  castDefenderFounderSkill,
  isBlockedBySectBarrier,
  resolveFounderFaction,
  resetLivingSectRuntime,
} from '../js/systems/sectLivingAI.js';
import { chatService, resetPublicChatSession } from '../js/services/chatService.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS ${name}`);
}

function makeMockG(userId, name, x, y, gold = 9000, withFlag = true, classId = 'thanhvankiem') {
  const bag = withFlag ? [makeMaterial('sect_claim_flag', 1)] : [];
  return {
    user: { id: userId, displayName: name },
    sp: { id: classId, n: 'Thanh Vân Kiếm' },
    P: {
      name,
      x,
      y,
      hp: 3000,
      mhp: 3000,
      gold,
      bag,
      sect: null,
      khinhCongActive: false,
      mounted: false,
      ridingMount: false,
      activeMountId: null,
    },
    _isFlyingMount: false,
    FX: [],
    remotePlayers: new Map(),
    worldClock: { hour: 13 },
    say: () => {},
    autoSave: () => {},
    saveNowMilestone: async () => ({ ok: true }),
    hurtPlayer: function (dmg) { this.P.hp = Math.max(0, this.P.hp - dmg); },
  };
}

console.log('=== 24/24 Persistent Sect, Dual Gates & Flag Circle Verification (v2.8.0) ===');

await test('1. SQL Migration 012 contains all columns, RLS lockdown & all 6 authoritative RPCs', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database/migration_012_persistent_sect_gates_and_flag_circle.sql'), 'utf8');
  for (const token of [
    'gate_policy',
    'inner_gate_hp',
    'inner_gate_max_hp',
    'flag_circle_radius',
    'flag_capture_progress',
    'flag_capturing_user_id',
    'flag_last_tick_at',
    'flag_alive',
    'defense_logs',
    'ENABLE ROW LEVEL SECURITY',
    'public.rpc_sect_set_gate_policy',
    'public.rpc_sect_repair_gates',
    'public.rpc_sect_damage_gate',
    'public.rpc_sect_damage_inner_gate',
    'public.rpc_sect_flag_circle_tick',
    'public.rpc_sect_flag_decay_check',
    'INNER_GATE_INTACT',
    'OUTSIDE_FLAG_CIRCLE',
    'app_private.record_leader_offline_defense_log',
    'FOR UPDATE',
  ]) {
    assert.ok(sql.includes(token), `Migration 012 missing token: ${token}`);
  }
  assert.doesNotMatch(sql, /service_role\s*[:=]\s*['"]eyJ/i);
});

await test('2. Owner A offline 24/24 -> Sect A persists & NPC defenders counter-attack B with founder_class_id (0 NaN)', async () => {
  clearOpenWorldSectsCache();
  resetLivingSectRuntime();
  setOpenWorldSectTransport(null);

  const spot = snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
  const gOwnerA = makeMockG('usr_owner_a', 'Tông Chủ A', spot.x, spot.y, 9000, true, 'nhogia');
  const claim = await executeSectClaimLand(gOwnerA, 'Thái Cổ Kiếm Môn', SECT_DEFAULT_RADIUS);
  assert.equal(claim.ok, true);
  const sect = claim.sect;
  assert.equal(sect.gate_policy, 'open');
  assert.equal(sect.inner_gate_hp, SECT_INNER_GATE_DEFAULT_HP);
  assert.equal(sect.flag_alive, true);
  assert.equal(sect.flag_circle_radius, SECT_CAPTURE_CIRCLE_RADIUS);

  // Expire 15-min newbie shield so stranger B can test combat while Owner A is COMPLETELY OFFLINE (not in remotePlayers!)
  const t0 = Date.now();
  sect.shield_until = new Date(t0 - 10_000).toISOString();

  // Stranger B approaches the Main Gate while Owner A is offline (gB.remotePlayers is EMPTY!)
  const gate = getSectGateCoords(sect);
  const gB = makeMockG('usr_stranger_b', 'Khách Lạ B', gate.x, gate.y + 30, 3000, false);
  assert.equal(gB.remotePlayers.size, 0, 'Owner A is 100% offline');
  assert.equal(getAllOpenWorldSects().length, 1, 'Sect A MUST persist 24/24 while owner A is offline');

  // Stranger B attacks Main Gate -> NPC defenders wake up & cast founder_class_id ('nhogia') skills with 0 NaN!
  const hits = tryDamageSectGates(gB, gate.x, gate.y, 80, 420, t0);
  assert.equal(hits, 1);
  assert.ok(sect.gate_hp < sect.gate_max_hp);
  assert.equal(getSectAlarmState(sect.id).active, true, 'Offline sect alarm MUST trigger immediately');

  const npcs = ensureLivingNpcsForSect(sect);
  assert.ok(npcs.length >= 5, 'Living NPC disciples must spawn even when owner is offline');
  const activeDef = npcs.find((n) => n.state === 'defending');
  assert.ok(activeDef, 'Non-core disciples must rush out defending');

  const expectedFac = resolveFounderFaction('nhogia');
  const validIds = new Set(expectedFac.sk.map((s) => s.id));
  const hpBefore = gB.P.hp;
  const castRes = castDefenderFounderSkill(gB, sect, activeDef, gB.P, (dmg) => gB.hurtPlayer(dmg));
  assert.equal(castRes.ok, true);
  assert.ok(Number.isFinite(castRes.dmg) && castRes.dmg >= 1, 'Defender damage must be finite >= 1 (0 NaN)');
  assert.ok(validIds.has(castRes.skillId), `Skill ${castRes.skillId} must come from founder class ${expectedFac.id}`);
  assert.ok(gB.P.hp < hpBefore, 'Stranger B must take real HP damage from offline sect NPC defense');
});

await test('3. Closed Gate Mode (gate_policy=closed): blocks walk, Khinh Công & Flying Mount for outsiders; allows members', async () => {
  const sect = getAllOpenWorldSects()[0];
  const gOwnerA = makeMockG('usr_owner_a', 'Tông Chủ A', sect.center_x, sect.center_y, 9000, false);
  // Restore gate HP to intact first
  sect.gate_hp = sect.gate_max_hp;
  sect.member_ids = ['usr_owner_a', 'usr_member_c'];

  // Non-owner cannot change gate_policy!
  const gB = makeMockG('usr_stranger_b', 'Khách Lạ B', sect.center_x, sect.center_y, 2000, false);
  const forbidPol = await setSectGatePolicy(gB, sect.id, 'closed');
  assert.equal(forbidPol.ok, false);
  assert.equal(forbidPol.code, 'FORBIDDEN');

  // Owner A sets gate_policy = 'closed'
  const polRes = await setSectGatePolicy(gOwnerA, sect.id, 'closed');
  assert.equal(polRes.ok, true);
  assert.equal(polRes.gate_policy, 'closed');

  const gate = getSectGateCoords(sect);
  const z = getSectTierZones(sect);

  // Outsider B walking into Main Gate -> BLOCKED
  gB.P.x = gate.x; gB.P.y = gate.y - 6;
  assert.equal(enforceOpenWorldSectBarrier(gB, gate.x, gate.y + 40), true, 'Walk into closed gate MUST be blocked');

  // Outsider B with Khinh Công flying into Main Gate -> BLOCKED
  gB.P.khinhCongActive = true;
  gB.P.x = gate.x; gB.P.y = gate.y - 6;
  assert.equal(enforceOpenWorldSectBarrier(gB, gate.x, gate.y + 40), true, 'Khinh Công into closed gate MUST be blocked');

  // Outsider B with Flying Mount flying over North wall -> BLOCKED
  gB.P.khinhCongActive = false;
  gB.P.activeMountId = 'mount_phoenix'; gB.P.ridingMount = true; gB._isFlyingMount = true;
  gB.P.x = z.bounds.cx; gB.P.y = z.bounds.top + 8;
  assert.equal(enforceOpenWorldSectBarrier(gB, z.bounds.cx, z.bounds.top - 45), true, 'Flying Mount over closed dome MUST be blocked');

  // Outsider B trapped inside closed sect trying to walk/fly OUT -> ALSO BLOCKED!
  gB.P.x = gate.x; gB.P.y = gate.y + 10;
  assert.equal(enforceOpenWorldSectBarrier(gB, gate.x, gate.y - 35), true, 'Outsider cannot exit closed gate without breaking it');

  // Sect Member C walking in/out through closed Main Gate -> ALLOWED freely!
  const gMemC = makeMockG('usr_member_c', 'Đệ Tử C', gate.x, gate.y - 6, 1000, false);
  assert.equal(enforceOpenWorldSectBarrier(gMemC, gate.x, gate.y + 40), false, 'Sect member MUST enter closed gate freely');
});

await test('4. Breaking Main Gate (gate_hp=0) NEVER kills Flag; Tier 4 Master Gate stays HARD LOCKED even when Open', async () => {
  const sect = getAllOpenWorldSects()[0];
  const gate = getSectGateCoords(sect);
  const z = getSectTierZones(sect);
  const ig = getSectInnerGateCoords(sect);
  const t0 = Date.now();
  const gB = makeMockG('usr_stranger_b', 'Khách Lạ B', gate.x, gate.y + 20, 2000, false);

  // Hammer Main Gate down to 0 HP
  while (sect.gate_hp > 0) {
    tryDamageSectGates(gB, gate.x, gate.y, 90, 900, t0);
  }
  assert.equal(sect.gate_hp, 0, 'Main Gate HP reached 0');
  assert.equal(sect.flag_alive, true, 'HARD LAW: Breaking Main Gate MUST NOT destroy Flag!');
  assert.equal(sect.leader_user_id, 'usr_owner_a', 'HARD LAW: Breaking Main Gate MUST NOT change owner!');
  assert.ok(getOpenWorldSectById(sect.id), 'Sect MUST NOT be deleted when Main Gate breaks');

  // Now B CAN enter through broken Main Gate into Tier 1..3
  gB.P.x = gate.x; gB.P.y = gate.y - 6;
  assert.equal(enforceOpenWorldSectBarrier(gB, gate.x, gate.y + 40), false, 'Outsider can enter after gate_hp = 0');

  // Even when Owner A sets gate_policy = 'open', B can visit Tier 1..3 BUT IS HARD BLOCKED at Tier 4 Master Gate!
  const gOwnerA = makeMockG('usr_owner_a', 'Tông Chủ A', z.bounds.cx, ig.y - 10, 9000, false);
  await setSectGatePolicy(gOwnerA, sect.id, 'open');
  sect.gate_hp = sect.gate_max_hp; // intact & open
  gB.P.x = gate.x; gB.P.y = gate.y - 6;
  assert.equal(enforceOpenWorldSectBarrier(gB, gate.x, gate.y + 40), false, 'Visitor walks freely through OPEN Main Gate into Tier 1-3');

  // Try crossing Tier 3 -> Tier 4 walking -> BLOCKED!
  gB.P.x = ig.x; gB.P.y = ig.y - 8;
  assert.equal(enforceOpenWorldSectBarrier(gB, ig.x, ig.y + ig.stepHeight + 16), true, 'Stranger walking through Tier 4 Master Gate MUST be blocked');
  assert.ok(gB.P.y >= ig.y, 'Stranger pushed back down to Tier 3');

  // Try crossing Tier 3 -> Tier 4 with Khinh Công & Flying Mount -> ALSO BLOCKED!
  gB.P.khinhCongActive = true;
  gB.P.x = ig.x + 250; gB.P.y = ig.y - 12;
  assert.equal(enforceOpenWorldSectBarrier(gB, ig.x + 250, ig.y + ig.stepHeight + 20), true, 'Khinh Công flying into Tier 4 MUST be blocked');

  // Try shooting ranged skill from Tier 3 into Tier 4 while inner_gate_hp > 0 -> BLOCKED!
  const rangedBlocked = isBlockedBySectBarrier(
    { x: ig.x, y: ig.y + 120 },
    { x: ig.x, y: ig.y - 120 },
    sect,
    'usr_stranger_b',
  );
  assert.equal(rangedBlocked, true, 'Ranged attacks from Tier 3 across locked Tier 4 Master Gate MUST be blocked');

  // ONLY Owner A passes Tier 4 Master Gate freely!
  assert.equal(canUserAccessSectTier(sect, 'usr_owner_a', 4).allowed, true, 'Owner A passes Tier 4 freely');
  assert.equal(canUserAccessSectTier(sect, 'usr_member_c', 4).allowed, false, 'Non-owner member is ALSO blocked at Tier 4 while locked');
  gOwnerA.P.x = ig.x; gOwnerA.P.y = ig.y - 10;
  assert.equal(enforceOpenWorldSectBarrier(gOwnerA, ig.x, ig.y + ig.stepHeight + 16), false, 'Owner A walks cleanly into Tier 4');
});

await test('5. Anti-cheat Flag Circle + Breaking Tier 4 Gate + Progress Climbs Inside / Decays Outside / Falls at 100%', async () => {
  const sect = getAllOpenWorldSects()[0];
  const ig = getSectInnerGateCoords(sect);
  const flag = getSectFlagCoords(sect);
  const t0 = Date.now();
  const gB = makeMockG('usr_stranger_b', 'Khách Lạ B', flag.x, flag.y, 2000, false);

  // (a) Anti-cheat: Stranger tries calling tickSectFlagCircle BEFORE breaking Tier 4 Inner Gate -> REJECTED!
  const cheatRes = await tickSectFlagCircle(gB, sect.id, flag.x, flag.y, t0);
  assert.equal(cheatRes.ok, false);
  assert.equal(cheatRes.code, 'INNER_GATE_INTACT', 'Server/Engine MUST reject Flag Circle tick while inner_gate_hp > 0!');
  assert.equal(sect.flag_alive, true);

  // (b) Owner A cannot break their own Tier 4 Inner Gate!
  const gOwnerA = makeMockG('usr_owner_a', 'Tông Chủ A', ig.x, ig.y + 30, 9000, false);
  const selfHits = tryDamageSectGates(gOwnerA, ig.x, ig.y, 120, 900, t0);
  assert.equal(selfHits, 0, 'Owner A MUST NOT damage own Tier 4 Master Gate');
  assert.equal(sect.inner_gate_hp, sect.inner_gate_max_hp);

  // (c) Stranger B breaks Tier 4 Inner Gate down to 0 HP -> Flag STILL ALIVE because nobody is in Flag Circle yet!
  let safety = 0;
  while (sect.inner_gate_hp > 0 && safety++ < 40) {
    tryDamageSectGates(gB, ig.x, ig.y + 20, 120, 900, t0);
  }
  assert.equal(sect.inner_gate_hp, 0, 'Tier 4 Master Gate broken to 0 HP');
  assert.equal(sect.flag_alive, true, 'HARD LAW: Breaking Tier 4 Gate alone MUST NOT drop Flag!');

  // (d) Stranger B standing OUTSIDE Flag Circle -> rejected (`OUTSIDE_FLAG_CIRCLE`), progress stays 0
  const outRes = await tickSectFlagCircle(gB, sect.id, flag.x + sect.flag_circle_radius + 40, flag.y, t0);
  assert.equal(outRes.ok, false);
  assert.equal(outRes.code, 'OUTSIDE_FLAG_CIRCLE');
  assert.equal(sect.flag_capture_progress, 0);

  // (e) Stranger B steps INSIDE Flag Circle -> progress climbs!
  const tick1 = await tickSectFlagCircle(gB, sect.id, flag.x, flag.y, t0);
  assert.equal(tick1.ok, true);
  assert.ok(tick1.flag_capture_progress > 0 && tick1.flag_capture_progress < 100);
  const tick2 = await tickSectFlagCircle(gB, sect.id, flag.x + 15, flag.y - 10, t0 + 2000);
  assert.equal(tick2.ok, true);
  assert.ok(tick2.flag_capture_progress > tick1.flag_capture_progress, 'Progress must increase while staying inside Flag Circle');
  assert.equal(sect.flag_alive, true);

  // (f) Stranger B leaves Flag Circle -> decay resets progress back to 0%, Flag STILL ALIVE!
  const dec1 = await decaySectFlagCircle(gB, sect.id, t0 + 18_000);
  assert.equal(dec1.ok, true);
  assert.equal(sect.flag_capture_progress, 0, 'Progress MUST decay back to 0 when intruder leaves circle');
  assert.equal(sect.flag_alive, true, 'Flag MUST remain intact when intruder leaves circle');

  // (g) Stranger B returns and stands continuously in Flag Circle until 100% -> Flag FINALLY falls!
  let nowT = t0 + 20_000;
  let lastRes = null;
  for (let s = 0; s < 25; s++) {
    lastRes = await tickSectFlagCircle(gB, sect.id, flag.x, flag.y, nowT);
    if (lastRes.flag_fallen) break;
    nowT += 1000;
  }
  assert.equal(lastRes.ok, true);
  assert.equal(lastRes.flag_fallen, true, 'Flag MUST fall when progress reaches 100%');
  assert.equal(sect.flag_alive, false);
  assert.equal(sect.status, 'fallen');
  assert.ok(sect.defense_logs.some((l) => l.event === 'flag_fallen'), 'Defense logs must record flag_fallen event');
});

await test('6. Owner Repair Gates RPC parity & Offline Defense Report delivered to System Chat upon login', async () => {
  // In v2.9.3 conquered sects immediately release land & vanish from active map, so seed an active damaged sect for repair test!
  setOpenWorldSectsForTest([{
    id: 'sect_repair_qa_280',
    sect_name: 'Thanh Vân Kiếm Tông',
    leader_user_id: 'usr_owner_a',
    leader_name: 'Tông Chủ A',
    zone_id: '0',
    center_x: 12000,
    center_y: 10000,
    radius: 1400,
    gate_hp: 1000,
    gate_max_hp: 5000,
    inner_gate_hp: 0,
    inner_gate_max_hp: 15000,
    flag_alive: true,
    status: 'under_siege',
    land_status: 'active',
    defense_logs: [{ ts: new Date().toISOString(), event: 'outer_gate_breached', actor_id: 'usr_attacker_b', actor_name: 'Địch B', detail: 'Trong lúc bạn offline: Địch B đã đánh vỡ Cổng Chính!' }],
  }]);
  const sect = getAllOpenWorldSects()[0];
  const gOwnerA = makeMockG('usr_owner_a', 'Tông Chủ A', sect.center_x, sect.center_y, 9000, false);

  // Repair both outer & inner gates (reset gate_hp to damaged first)
  sect.gate_hp = 1000;
  sect.inner_gate_hp = 0;
  const repRes = await repairSectGates(gOwnerA, sect.id, 'both');
  assert.equal(repRes.ok, true);
  assert.equal(repRes.sect.gate_hp, repRes.sect.gate_max_hp);
  assert.equal(repRes.sect.inner_gate_hp, repRes.sect.inner_gate_max_hp);
  assert.ok(repRes.gold_spent >= 650);
  assert.ok(gOwnerA.P.gold < 9000);

  // Offline Leader logs back in -> Defense reports appear in local System Chat (deduplicated!)
  resetPublicChatSession();
  resetDeliveredSectDefenseLogs();
  const posted1 = flushOfflineSectDefenseReports(gOwnerA, repRes.sect.defense_logs);
  assert.ok(posted1 >= 1, 'Offline defense reports MUST be posted to System Chat on login');
  const sysMsgs = await chatService.getMessages('system');
  assert.ok(sysMsgs.some((m) => m.text.includes('Trong lúc bạn offline')), 'System Chat must show offline battle report');
  const posted2 = flushOfflineSectDefenseReports(gOwnerA, repRes.sect.defense_logs);
  assert.equal(posted2, 0, 'Duplicate call must NOT spam the same defense reports twice');
});

console.log(`\nALL ${passed} PERSISTENT 24/24 SECT DUAL-GATES & FLAG-CIRCLE UNIT TESTS PASSED!`);
