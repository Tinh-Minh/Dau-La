// Overnight Audit Cluster 1 Unit Test (NEW FILE 100%)
// Verifies: Celestial Realm 4200x2800 decoupling from 50x ZONE_W/ZONE_H,
// PORTALS single source of truth regionId, Wild Vein private-map isolation,
// Dungeon Chest MAX_BAG protection, and Save/Load round-trip!

import assert from 'node:assert/strict';
import { ZONE_W, ZONE_H } from '../js/config/constants.js';
import { PORTALS, REGIONS } from '../js/config/worldData.js';
import { CELESTIAL_W, CELESTIAL_H, CELESTIAL_ISLANDS, isOnCelestialGround } from '../js/systems/celestialRealm.js';
import { updateWildVeins, getPlayerWildVein, initWildVeins } from '../js/systems/spiritVein.js';
import { buildDungeon, updateDungeon } from '../js/systems/dungeon.js';
import { closeAndSchedulePortalRespawn, isPortalClosed, getPortalCoords, updatePortalRespawns } from '../js/systems/portalManager.js';
import { resetMonsterCamps, getRegionMonsterCamps } from '../js/systems/monsterCamps.js';
import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';

// 1. Overworld 50x vs Celestial Realm fixed 4200x2800
assert.equal(ZONE_W, 29700);
assert.equal(ZONE_H, 19800);
assert.equal(CELESTIAL_W, 4200, 'CELESTIAL_W must remain 4200');
assert.equal(CELESTIAL_H, 2800, 'CELESTIAL_H must remain 2800');
for (const isl of CELESTIAL_ISLANDS) {
  assert(isl.x + isl.w <= CELESTIAL_W && isl.y + isl.h <= CELESTIAL_H, `Island ${isl.id} exceeds CELESTIAL bounds`);
  assert(isl.w > 0 && isl.h > 0, `Island ${isl.id} must have w & h`);
}
assert.equal(isOnCelestialGround(2100, 1400), true);

// 2. Every portal in PORTALS has explicit valid regionId
for (const p of PORTALS) {
  assert(Number.isInteger(p.regionId) && p.regionId >= 0 && p.regionId < REGIONS.length, `Portal ${p.id} missing regionId`);
}

// 3. Wild veins must NEVER trigger inside Homestead / Sect / Celestial Realm
const veins = initWildVeins();
const G = {
  user: { id: 'usr_qa_c1', isGuest: false },
  P: { name: 'Tester', x: veins[0].x, y: veins[0].y, hp: 500, mhp: 500, mp: 100, mmp: 100, lv: 20, xp: 0, gold: 100, pot: 2, bag: [], eq: {}, rings: [] },
  E: [], FX: [], wildVeins: veins, portalStates: {},
  inHomestead: true, inSect: false, inCelestialRealm: false, dungeon: null,
  say: () => {},
};
assert.equal(getPlayerWildVein(G), null, 'getPlayerWildVein must return null inside Homestead');
const lifeBefore = veins[0].life;
updateWildVeins(G, 1.0);
assert.equal(veins[0].life, lifeBefore, 'updateWildVeins must not tick inside Homestead');
G.inHomestead = false;
assert.notEqual(getPlayerWildVein(G), null, 'getPlayerWildVein must detect vein on Overworld');

// 4. Dungeon chest must NOT open & lose items when bag is full (125/125)
const dg = buildDungeon('wolf_cave');
const fullBag = Array.from({ length: 125 }, (_, i) => ({ uid: `dummy_${i}`, n: 'Dummy', s: 'material', t: 0 }));
const Gdg = {
  P: { x: dg.chests[0].x, y: dg.chests[0].y, lv: 15, gold: 0, pot: 0, bag: fullBag },
  dungeon: dg, FX: [], say: () => {}, checkQuestProgress: () => {}, hurtPlayer: () => {},
};
updateDungeon(Gdg, 0.1);
assert.equal(dg.chests[0].opened, false, 'Hidden chest must stay closed when bag is full');
assert.equal(Gdg.P.gold, 0, 'No gold awarded when chest cannot open');

// Free 4 slots -> chest opens and awards gold + items
Gdg.P.bag.splice(0, 4);
updateDungeon(Gdg, 0.1);
assert.equal(dg.chests[0].opened, true, 'Chest must open when enough bag space exists');
assert(Gdg.P.gold > 0, 'Chest must award gold once opened');

// 5. Portal respawn + MonsterCamps reset + Save/Load migration compatibility
const now = 5_000_000;
const st = closeAndSchedulePortalRespawn(G, 'tomb', now, () => 0.4);
assert.equal(isPortalClosed(G, 'tomb', now), true);
const payload = buildSavePayload(G);
const restored = migrateLoadedData(JSON.parse(JSON.stringify(payload)));
assert.equal(restored.portalStates.tomb.closed, true, 'portalStates must survive save/load');
const legacyRestored = migrateLoadedData({ v: 15, P: { name: 'Old', x: 460, y: 460, lv: 5, gold: 10, bag: [], eq: {} } });
assert.deepEqual(legacyRestored.portalStates, {}, 'Legacy save must default portalStates to {}');
updatePortalRespawns(G, 1.2, now + (st.waitSec + 2) * 1000);
assert.equal(isPortalClosed(G, 'tomb', now + (st.waitSec + 2) * 1000), false);
const newCoords = getPortalCoords(G, PORTALS[0]);
assert(newCoords.x >= REGIONS[5].x && newCoords.x <= REGIONS[5].x + REGIONS[5].w, 'tomb respawn must stay in region 5');

getRegionMonsterCamps(0)[0].nextRespawnAt = 999999999999;
resetMonsterCamps();
assert.equal(getRegionMonsterCamps(0)[0].nextRespawnAt, 0, 'resetMonsterCamps must clear respawn timestamps');

console.log('CLUSTER1_OVERNIGHT_TEST_OK');
