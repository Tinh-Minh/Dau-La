// Automated verification for Phase 1–4:
// (a) Private map isolation (Homestead/Sect combat NEVER triggers City Guards; death/transition clears wanted/aggro)
// (b) Ground Mount & Walking strictly blocked at Deep Sea shoreline
// (c) Flying Mount (canFly=true) & Khinh Công (>=22% energy) cross Deep Sea; mid-sea exhaustion rescues safely to beach
// (d) Map dimensions >= previous size (ZONE_W=29700, ZONE_H=19800, WORLD_W>=149780, WORLD_H>=39920) & all POIs on dry land

import assert from 'node:assert/strict';
import { ZONE_W, ZONE_H, WORLD_W, WORLD_H } from '../js/config/constants.js';
import { REGIONS, NPCS, PORTALS, ASCENSION_ALTAR, THUNDER_PILLARS, SEA_ISLETS, isPointInDeepSea, findNearestSafeShore } from '../js/config/worldData.js';
import { getRegionMonsterCamps } from '../js/systems/monsterCamps.js';
import { createPlayer } from '../js/entities/player.js';
import { MOUNTS, isFlyingMounted, canLandHere } from '../js/systems/mounts.js';
import {
  KHINH_CONG_MIN_ACTIVATE,
  toggleKhinhCong,
  updateKhinhCong,
  canCrossDeepSea,
  enforceDeepSeaShorelineBlock,
} from '../js/systems/khinhCong.js';
import { playerAttack } from '../js/systems/combat.js';
import { migrateLoadedData, buildSavePayload } from '../js/core/saveSystem.js';

// --- (d) Map Size >= Previous + All POIs & 480 Camps on Dry Land ---
assert.equal(ZONE_W, 29700, 'ZONE_W must stay 29700');
assert.equal(ZONE_H, 19800, 'ZONE_H must stay 19800');
assert.ok(WORLD_W >= 149780, `WORLD_W shrunk! ${WORLD_W}`);
assert.ok(WORLD_H >= 39920, `WORLD_H shrunk! ${WORLD_H}`);
assert.ok(SEA_ISLETS.length >= 20, `Expected scenic ocean islets, got ${SEA_ISLETS.length}`);

for (const r of REGIONS) {
  assert.ok(Array.isArray(r.landPoly) && r.landPoly.length >= 40, `Missing organic landPoly for ${r.name}`);
  assert.ok(!isPointInDeepSea(r.tp.x, r.tp.y, 0), `City TP in deep sea: ${r.name}`);
  assert.ok(!isPointInDeepSea(r.cityVein.x, r.cityVein.y, 0), `City Vein in deep sea: ${r.name}`);
  const camps = getRegionMonsterCamps(r.id);
  assert.equal(camps.length, 48, `Expected 48 camps in ${r.name}`);
  for (const c of camps) {
    assert.ok(!isPointInDeepSea(c.x, c.y, 0), `Monster camp ${c.id} in deep sea!`);
  }
}
for (const n of NPCS) assert.ok(!isPointInDeepSea(n.x, n.y, 0), `NPC ${n.nm} in deep sea!`);
for (const p of PORTALS) assert.ok(!isPointInDeepSea(p.x, p.y, 0), `Portal ${p.id} in deep sea!`);
for (const tp of THUNDER_PILLARS) assert.ok(!isPointInDeepSea(tp.x, tp.y, 0), `Thunder pillar ${tp.id} in deep sea!`);
assert.ok(!isPointInDeepSea(ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, 0), 'Ascension altar in deep sea!');

// Legacy save in mid-sea (vast open Great Ocean between Continent 0 and Continent 1) auto-rescued to nearest shore/islet
const midSeaX = REGIONS[0].x + REGIONS[0].w + 2600;
const midSeaY = REGIONS[0].y + 8500;
assert.ok(isPointInDeepSea(midSeaX, midSeaY, 0), 'Strait midpoint must be deep sea');
const migrated = migrateLoadedData({ v: 19, P: { x: midSeaX, y: midSeaY, lv: 10, bag: [], khinhCong: 0 } });
assert.ok(!isPointInDeepSea(migrated.P.x, migrated.P.y, 0), 'Migrated save must land on dry beach');
assert.equal(migrated.P.khinhCong, 0, 'Falsy 0 khinhCong must be preserved via ??');

// --- (a) Private Map Combat Isolation (Homestead/Sect NEVER hits City Guards) ---
const P = createPlayer('TestTuSi');
P.x = 640;
P.y = 580;
let hurtCalls = 0;
const fakeGuard = { t: 'guard', x: 642, y: 580, r: 17, hp: 500, mhp: 500, lv: 40, dead: 0 };
const mockG = {
  P,
  sp: { id: 'lamnganthao', n: 'Lam Ngân Thảo', c: '#69f0ae', basicRange: 140 },
  E: [fakeGuard],
  B: [],
  FX: [],
  wanted: 0,
  inHomestead: true,
  inSect: false,
  inCelestialRealm: false,
  dungeon: null,
  controlMode: 'pc',
  mouseWorld: { x: 650, y: 580, valid: true },
  say: () => {},
  shoot: () => {},
  hurtEnemy: () => { hurtCalls++; return 10; },
};
playerAttack(mockG);
assert.equal(hurtCalls, 0, 'Attacking inside Homestead MUST NOT hit overworld guards!');
assert.equal(mockG.wanted, 0, 'Attacking inside Homestead MUST NOT trigger wanted!');

mockG.inHomestead = false;
mockG.inSect = true;
P.ca = 0;
playerAttack(mockG);
assert.equal(hurtCalls, 0, 'Attacking inside Sect MUST NOT hit overworld guards!');

// --- (b) Ground Mount & Walking Strictly Blocked at Deep Sea ---
mockG.inSect = false;
const shorePt = findNearestSafeShore(midSeaX, midSeaY);
assert.ok(!isPointInDeepSea(shorePt.x, shorePt.y, 0), 'Shore point must be walkable');

// Walking into deep sea -> blocked back to shore
P.mounted = false;
P.khinhCongActive = false;
P.x = midSeaX;
P.y = midSeaY;
const blockedWalk = enforceDeepSeaShorelineBlock(mockG, shorePt.x, shorePt.y);
assert.equal(blockedWalk, true, 'Walking into Deep Sea must be blocked');
assert.ok(!isPointInDeepSea(P.x, P.y, 0), 'Blocked walker must remain outside Deep Sea');

// Ground Mount (canFly === false) -> blocked back to shore
const groundMount = MOUNTS.find((m) => m.type === 'ground');
assert.equal(groundMount.canFly, false, 'Ground mount must have canFly === false');
P.ownedMounts = MOUNTS.map((m) => m.id);
P.activeMountId = groundMount.id;
P.mounted = true;
assert.equal(canCrossDeepSea(P), false, 'Ground mount must NOT be able to cross Deep Sea');
P.x = midSeaX;
P.y = midSeaY;
const blockedGroundMount = enforceDeepSeaShorelineBlock(mockG, shorePt.x, shorePt.y);
assert.equal(blockedGroundMount, true, 'Ground mount into Deep Sea must be blocked');
assert.ok(!isPointInDeepSea(P.x, P.y, 0), 'Ground mount must remain on dry shore');

// --- (c) Flying Mount (canFly === true) & Khinh Công Sea Crossing + Rescue ---
const flyMount = MOUNTS.find((m) => m.type === 'flying');
assert.equal(flyMount.canFly, true, 'Flying mount must have canFly === true');
P.activeMountId = flyMount.id;
P.mounted = true;
assert.equal(isFlyingMounted(P), true);
assert.equal(canCrossDeepSea(P), true, 'Flying mount MUST be allowed to cross Deep Sea');
P.x = midSeaX;
P.y = midSeaY;
assert.equal(enforceDeepSeaShorelineBlock(mockG, shorePt.x, shorePt.y), false, 'Flying mount must NOT be blocked in Deep Sea');
assert.equal(canLandHere(mockG, midSeaX, midSeaY), false, 'Flying mount MUST NOT dismount over Deep Sea');

// Khinh Công: fails below minimum energy, succeeds at >= 22%, drains over sea, rescues safely when exhausted!
P.mounted = false;
P.x = shorePt.x;
P.y = shorePt.y;
P.khinhCong = KHINH_CONG_MIN_ACTIVATE - 5;
assert.equal(toggleKhinhCong(mockG), false, 'Khinh Công must reject activation when energy < 22');
P.khinhCong = 60;
assert.equal(toggleKhinhCong(mockG), true, 'Khinh Công must activate when energy >= 22');
assert.equal(canCrossDeepSea(P), true, 'Active Khinh Công must allow crossing Deep Sea');

// Fly to mid-sea: cannot turn off Khinh Công mid-sea!
P.x = midSeaX;
P.y = midSeaY;
assert.equal(toggleKhinhCong(mockG), false, 'Cannot toggle off Khinh Công mid-sea');
assert.equal(P.khinhCongActive, true);

// Drain until exhausted over deep sea -> rescued safely to shore with HP >= 1!
const hpBeforeRescue = P.hp;
for (let step = 0; step < 80 && P.khinhCongActive; step++) {
  updateKhinhCong(mockG, 0.25);
}
assert.equal(P.khinhCongActive, false, 'Khinh Công must stop when energy reaches 0');
assert.ok(!isPointInDeepSea(P.x, P.y, 0), 'Exhausted Khinh Công mid-sea must rescue player to safe beach!');
assert.ok(P.hp >= 1 && P.hp < hpBeforeRescue, `Rescue applies light non-lethal HP penalty (${hpBeforeRescue} -> ${P.hp})`);

// Verify Save Payload preserves khinhCong
mockG.user = { id: 'usr_qa_sea', isGuest: false };
P.khinhCong = 73;
const payload = buildSavePayload(mockG);
assert.equal(payload.P.khinhCong, 73, 'buildSavePayload must persist khinhCong');

console.log('MAP_SEA_ANIM_OVERNIGHT_TEST_OK');

