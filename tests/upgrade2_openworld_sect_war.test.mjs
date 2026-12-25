import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

import { makeMaterial } from '../js/config/items.js';
import { REGIONS, snapToSafeInteriorLand } from '../js/config/worldData.js';
import {
  SECT_CLAIM_GOLD_COST,
  SECT_DEFAULT_RADIUS,
  SECT_CAPTURE_DURATION_SEC,
  clearOpenWorldSectsCache,
  setOpenWorldSectTransport,
  validateSectClaimPosition,
  executeSectClaimLand,
  enforceOpenWorldSectBarrier,
  upgradeOpenWorldSectTerritory,
  tryDamageSectGates,
  reportSectDefenderWiped,
  startSectFlagCapture,
  cancelSectFlagCapture,
  resolveSectFlagCapture,
  syncLocalPlayerSectOwnership,
  getAllOpenWorldSects,
  getOpenWorldSectById,
  getSectGateCoords,
  ingestRealtimeSectChange,
} from '../js/systems/openWorldSect.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

function makeMockG(userId, name, x, y, gold = 5000, withFlag = true) {
  const bag = withFlag ? [makeMaterial('sect_claim_flag', 1)] : [];
  return {
    user: { id: userId, displayName: name },
    P: {
      name,
      x,
      y,
      hp: 500,
      mhp: 500,
      gold,
      bag,
      sect: null,
      khinhCongActive: false,
      mounted: false,
    },
    FX: [],
    remotePlayers: new Map(),
    say: () => {},
    autoSave: () => {},
  };
}

console.log('=== Upgrade 2: Open-World Sect Territories, Wall Barriers & 5-Min Siege Warfare Tests ===');

await test('1. SQL Migration 006 contains RLS lockdown, Realtime publication & all 7 server-authoritative RPCs', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database/migration_006_openworld_sect_territories.sql'), 'utf8');
  for (const token of [
    'CREATE TABLE IF NOT EXISTS public.open_world_sects',
    'ENABLE ROW LEVEL SECURITY',
    'REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated',
    'GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated',
    'ALTER PUBLICATION supabase_realtime ADD TABLE public.open_world_sects',
    'public.rpc_sect_claim_land',
    'public.rpc_sect_upgrade_territory',
    'public.rpc_sect_damage_gate',
    'public.rpc_sect_report_defender_wiped',
    'public.rpc_sect_start_capture',
    'public.rpc_sect_cancel_capture',
    'public.rpc_sect_resolve_capture',
    'IF v_elapsed_sec < 300 THEN',
    "IF p_choice = 'occupy' AND v_has_sect THEN",
    'app_private.clear_user_sect_in_save',
    'FOR UPDATE',
  ]) {
    assert.ok(sql.includes(token), `Migration 006 missing critical SQL clause: ${token}`);
  }
});

await test('2. All 7 open-world sect PNG sprites exist, valid PNGs, and registered in SPRITE_KEYS', () => {
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
  const expected = [
    'sect_claim_flag', 'sect_wall_segment', 'sect_main_gate', 'sect_main_gate_broken',
    'sect_hall', 'sect_alchemy_pavilion', 'sect_watchtower',
  ];
  for (const key of expected) {
    assert.ok(loaderSrc.includes(`'${key}'`), `SPRITE_KEYS missing '${key}'`);
    const p = path.join(ROOT, 'assets/sprites', `${key}.png`);
    assert.ok(fs.existsSync(p), `Missing sprite file: ${p}`);
    const buf = fs.readFileSync(p);
    assert.ok(buf.length > 400, `Sprite ${key}.png appears empty`);
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
  }
});

await test('3. Claim Land: deducts 1 Flag + 1,000 LT, blocks city/sea/overlap & blocks owning 2 sects', async () => {
  clearOpenWorldSectsCache();
  setOpenWorldSectTransport(null);

  // Reject inside Thiên Thành city safe zone
  const inCityChk = validateSectClaimPosition(500, 500, SECT_DEFAULT_RADIUS, 'usr_leader_a');
  assert.equal(inCityChk.ok, false);
  assert.equal(inCityChk.code, 'CITY_OVERLAP');

  // Reject in Deep Sea
  const seaChk = validateSectClaimPosition(45000, 55000, SECT_DEFAULT_RADIUS, 'usr_leader_a');
  assert.equal(seaChk.ok, false);
  assert.equal(seaChk.code, 'TOO_CLOSE_TO_SEA');

  // Valid dry interior spot in Thảo Nguyên far from city/rivers/portals
  const spotA = snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
  const gA = makeMockG('usr_leader_a', 'Bang Chủ A', spotA.x, spotA.y, 4000, true);
  const resA = await executeSectClaimLand(gA, 'Thanh Long Giáo', SECT_DEFAULT_RADIUS);
  assert.equal(resA.ok, true, `Claim should succeed: ${resA.error}`);
  assert.equal(gA.P.gold, 4000 - SECT_CLAIM_GOLD_COST);
  assert.equal(gA.P.bag.length, 0, '1 sect_claim_flag must be consumed');
  assert.ok(gA.P.sect && gA.P.sect.territoryId === resA.sect.id);

  // Reject overlapping claim within r1 + r2 + 300px
  const gOverlap = makeMockG('usr_other', 'Địch B', spotA.x + 700, spotA.y, 4000, true);
  const resOverlap = await executeSectClaimLand(gOverlap, 'Bạch Hổ Giáo', SECT_DEFAULT_RADIUS);
  assert.equal(resOverlap.ok, false);
  assert.equal(resOverlap.code, 'LAND_ALREADY_OCCUPIED');

  // Reject same leader trying to claim a 2nd sect far away
  const spotFar = snapToSafeInteriorLand(1, REGIONS[1].safeCenterX + 3500, REGIONS[1].safeCenterY + 3500, 1400, 2000, 800);
  gA.P.x = spotFar.x; gA.P.y = spotFar.y;
  gA.P.bag.push(makeMaterial('sect_claim_flag', 1));
  const resDup = await executeSectClaimLand(gA, 'Sơn Môn Thứ 2', SECT_DEFAULT_RADIUS);
  assert.equal(resDup.ok, false);
  assert.equal(resDup.code, 'ALREADY_IN_SECT');
});

await test('4. Closed Perimeter Wall Barrier: blocks 100% walking & flying over walls, allows ONLY Main Gate entry', () => {
  const sect = getAllOpenWorldSects()[0];
  assert.ok(sect);
  const R = sect.radius;

  // Outsider trying to walk AND fly (Khinh Công active!) across NORTH wall (angle = -PI/2) -> BLOCKED!
  const gOut = makeMockG('usr_attacker', 'Kẻ Công Thành', sect.center_x, sect.center_y - R + 5, 1000, false);
  gOut.P.khinhCongActive = true;
  const blockedNorth = enforceOpenWorldSectBarrier(gOut, sect.center_x, sect.center_y - R - 50);
  assert.equal(blockedNorth, true, 'Flying over North perimeter wall MUST be blocked');
  assert.ok(Math.hypot(gOut.P.x - sect.center_x, gOut.P.y - sect.center_y) > R, 'Pushed strictly back outside wall');

  // Outsider trying to pass through INTACT CLOSED South Main Gate (gate_policy='closed', gate_hp > 0) -> BLOCKED!
  sect.gate_policy = 'closed';
  const gate = getSectGateCoords(sect);
  gOut.P.x = gate.x;
  gOut.P.y = gate.y - 4;
  const blockedIntactGate = enforceOpenWorldSectBarrier(gOut, gate.x, gate.y + 45);
  assert.equal(blockedIntactGate, true, 'Outsider MUST be blocked by intact CLOSED Main Gate doors');

  // Sect Leader passing through South Main Gate -> ALLOWED freely!
  const gLeader = makeMockG('usr_leader_a', 'Bang Chủ A', gate.x, gate.y - 4, 3000, false);
  const blockedLeader = enforceOpenWorldSectBarrier(gLeader, gate.x, gate.y + 45);
  assert.equal(blockedLeader, false, 'Sect member must walk freely through Main Gate');

  // After Gate is breached (gate_hp = 0), Outsider CAN enter ONLY through Main Gate!
  sect.gate_hp = 0;
  gOut.P.x = gate.x;
  gOut.P.y = gate.y - 4;
  const blockedBrokenGate = enforceOpenWorldSectBarrier(gOut, gate.x, gate.y + 45);
  assert.equal(blockedBrokenGate, false, 'Outsider can enter through breached Main Gate');

  // Even when Gate is broken, flying over EAST wall is STILL strictly blocked!
  gOut.P.x = sect.center_x + R - 5;
  gOut.P.y = sect.center_y;
  const blockedEast = enforceOpenWorldSectBarrier(gOut, sect.center_x + R + 50, sect.center_y);
  assert.equal(blockedEast, true, 'East wall must STILL block crossing even when gate is broken');
});

await test('5. Upgrade Territory Walls, Gate Repair & Outdoor Buildings with Linh Thạch', async () => {
  const sect = getAllOpenWorldSects()[0];
  const gLeader = makeMockG('usr_leader_a', 'Bang Chủ A', sect.center_x, sect.center_y, 6000, false);

  const upgWall = await upgradeOpenWorldSectTerritory(gLeader, sect.id, 'wall');
  assert.equal(upgWall.ok, true);
  assert.equal(upgWall.sect.wall_level, 2);
  assert.equal(upgWall.sect.gate_max_hp, 8500);
  assert.equal(gLeader.P.gold, 6000 - 900);

  const upgAlc = await upgradeOpenWorldSectTerritory(gLeader, sect.id, 'alchemy_pavilion');
  assert.equal(upgAlc.ok, true);
  assert.equal(upgAlc.sect.buildings.alchemy_pavilion, 1);

  const repair = await upgradeOpenWorldSectTerritory(gLeader, sect.id, 'gate_repair');
  assert.equal(repair.ok, true);
  assert.equal(repair.sect.gate_hp, repair.sect.gate_max_hp);

  // Outsider forbidden from upgrading enemy territory
  const gEnemy = makeMockG('usr_attacker', 'Địch', sect.center_x, sect.center_y, 9000, false);
  const forbid = await upgradeOpenWorldSectTerritory(gEnemy, sect.id, 'watchtower');
  assert.equal(forbid.ok, false);
  assert.equal(forbid.code, 'FORBIDDEN');
});

await test('6. Siege 5-Min (300s) Capture & Hard Law: No-Sect can occupy/destroy; Already-Has-Sect can ONLY destroy!', async () => {
  const sect = getAllOpenWorldSects()[0];
  // Expire 15-min newbie shield so siege can commence
  const t0 = Date.now();
  sect.shield_until = new Date(t0 - 10000).toISOString();

  const gAttackerNoSect = makeMockG('usr_solo_attacker', 'Tán Tu Chiến Thần', sect.center_x, sect.center_y, 2000, false);
  const gOldLeader = makeMockG('usr_leader_a', 'Bang Chủ A', sect.center_x, sect.center_y, 2000, false);
  syncLocalPlayerSectOwnership(gOldLeader, { silent: true });
  assert.ok(gOldLeader.P.sect && gOldLeader.P.sect.territoryId === sect.id);

  // Cannot start capture while defenders are still alive (siege_vulnerable = false)
  const failBeforeWipe = await startSectFlagCapture(gAttackerNoSect, sect.id, t0);
  assert.equal(failBeforeWipe.ok, false);
  assert.equal(failBeforeWipe.code, 'DEFENDERS_ALIVE');

  // Gate siege damage works once shield expired
  const gate = getSectGateCoords(sect);
  const preHp = sect.gate_hp;
  const hitN = tryDamageSectGates(gAttackerNoSect, gate.x, gate.y, 100, 400);
  assert.equal(hitN, 1);
  assert.ok(sect.gate_hp < preHp);

  // Report leader killed -> unlocks siege_vulnerable = true
  const unlock = await reportSectDefenderWiped(gAttackerNoSect, sect.id, 'leader_killed');
  assert.equal(unlock.ok, true);
  assert.equal(unlock.sect.siege_vulnerable, true);

  // Start 5-minute capture
  const capStart = await startSectFlagCapture(gAttackerNoSect, sect.id, t0);
  assert.equal(capStart.ok, true);
  assert.equal(capStart.sect.capturer_user_id, 'usr_solo_attacker');

  // Reject resolve at 299s (1 second too early!)
  const tooEarly = await resolveSectFlagCapture(gAttackerNoSect, sect.id, 'occupy', t0 + 299 * 1000);
  assert.equal(tooEarly.ok, false);
  assert.equal(tooEarly.code, 'CAPTURE_TOO_EARLY');

  // Resolve at exact 300s -> solo attacker (NO sect) chooses 'occupy' -> succeeds & old leader loses sect!
  const occRes = await resolveSectFlagCapture(gAttackerNoSect, sect.id, 'occupy', t0 + SECT_CAPTURE_DURATION_SEC * 1000);
  assert.equal(occRes.ok, true);
  assert.equal(occRes.action, 'occupy');
  assert.equal(occRes.sect.leader_user_id, 'usr_solo_attacker');
  assert.ok(gAttackerNoSect.P.sect && gAttackerNoSect.P.sect.territoryId === sect.id);

  // Former leader's sect is permanently wiped to null on sync!
  syncLocalPlayerSectOwnership(gOldLeader, { silent: true });
  assert.equal(gOldLeader.P.sect, null, 'Old leader MUST lose sect permanently after occupation');

  // Now create a 2nd sect owned by usr_leader_b, then have usr_leader_b capture usr_solo_attacker's sect!
  const spotB = snapToSafeInteriorLand(1, REGIONS[1].safeCenterX + 3600, REGIONS[1].safeCenterY + 3600, 1400, 2000, 800);
  const gLeaderB = makeMockG('usr_leader_b', 'Bang Chủ B', spotB.x, spotB.y, 4000, true);
  const resB = await executeSectClaimLand(gLeaderB, 'Hắc Phong Phái', SECT_DEFAULT_RADIUS);
  assert.equal(resB.ok, true);

  // Expire new shield & unlock vulnerability on sect 1
  const t1 = t0 + 25 * 60 * 1000;
  const targetSect = getOpenWorldSectById(sect.id);
  targetSect.shield_until = new Date(t1 - 5000).toISOString();
  targetSect.siege_vulnerable = true;

  const capB = await startSectFlagCapture(gLeaderB, targetSect.id, t1);
  assert.equal(capB.ok, true);
  assert.equal(capB.sect.capturer_has_sect, true, 'Must detect capturer ALREADY owns another sect');

  // Cancel test: verify cancel resets capture cleanly, then re-start
  await cancelSectFlagCapture(gLeaderB, targetSect.id);
  assert.equal(targetSect.capturer_user_id, null);
  await startSectFlagCapture(gLeaderB, targetSect.id, t1);

  // HARD LAW: gLeaderB ALREADY has a sect -> 'occupy' MUST be REJECTED!
  const forbidOccupy = await resolveSectFlagCapture(gLeaderB, targetSect.id, 'occupy', t1 + 305 * 1000);
  assert.equal(forbidOccupy.ok, false);
  assert.equal(forbidOccupy.code, 'ALREADY_HAS_SECT');

  // gLeaderB chooses 'destroy' -> wipes sect completely & returns land to unclaimed!
  const destroyRes = await resolveSectFlagCapture(gLeaderB, targetSect.id, 'destroy', t1 + 305 * 1000);
  assert.equal(destroyRes.ok, true);
  assert.equal(destroyRes.action, 'destroy');
  assert.equal(getOpenWorldSectById(targetSect.id), null, 'Destroyed sect must be completely deleted');

  // Previous owner (usr_solo_attacker) loses sect permanently upon Realtime sync!
  ingestRealtimeSectChange(gAttackerNoSect, { eventType: 'DELETE', destroyed_sect_id: targetSect.id });
  syncLocalPlayerSectOwnership(gAttackerNoSect, { silent: true });
  assert.equal(gAttackerNoSect.P.sect, null, 'Owner of destroyed sect MUST return to pristine no-sect state');
});

console.log(`\n🎉 ALL ${passed} UPGRADE 2 OPEN-WORLD SECT WARFARE TESTS PASSED!`);
