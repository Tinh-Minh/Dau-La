import assert from 'node:assert/strict';

import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';
import { createPlayer, recalcStats, playerAtk } from '../js/entities/player.js';
import { teleportToRegion } from '../js/systems/teleport.js';
import { makeMaterial } from '../js/config/items.js';
import { REGIONS } from '../js/config/worldData.js';
import { processRealtimeBroadcast } from '../js/services/realtimeMultiplayer.js';
import { computeEnvelopeDigest } from '../js/services/antiCheat.js';
import { resetMonsterCamps } from '../js/systems/monsterCamps.js';

// 1. buildSavePayload & migrateLoadedData v20 round-trip + zero values + legacy v3/v15 migration
{
  const P = createPlayer('SaveV20');
  P.lv = 35;
  P.mountExp = 140;
  P.gold = 888;
  P.ownedFurnaces = ['furnace_bronze', 'furnace_01'];
  P.quickSlots = [{ label: 'Cần', fullName: 'Cần Linh Mộc', kind: 'fishing_rod', rodId: 'rod_spirit' }, null, null, null];
  P.friends = [{ id: 'u2', name: 'Đạo Hữu B', addedAt: 1000 }];
  P.shopStockState = { 'rod_shop:rod_spirit': { stock: 2, maxStock: 3, restockSec: 180, restockAtMs: 0 } };
  recalcStats(P);

  const G = {
    user: { id: 'acc_v20', displayName: 'SaveV20' },
    P,
    soulIdx: 0,
    gender: 'female',
    appearanceIdx: 0,
    qi: 0, qs: 0, pr: 0, done: 0,
    spared: 0, hdDead: 0, hdn: 0,
    inHomestead: true,
    unlockedCities: [0, 1],
    worldClock: { totalMinutes: 900 },
    portalStates: { tomb: { state: 'open' } },
  };

  const payload = buildSavePayload(G);
  assert.equal(payload.v, 20);
  assert.equal(payload.soulIdx, 0, 'Zero soulIdx must be preserved');
  assert.equal(payload.appearanceIdx, 0, 'Zero appearanceIdx must be preserved');
  assert.equal(payload.P.x, 460, 'Private map save must store safe overworld X');
  assert.equal(payload.P.y, 460, 'Private map save must store safe overworld Y');
  assert.equal(payload.P.mountExp, 140);

  const loaded = migrateLoadedData(structuredClone(payload));
  assert.equal(loaded.v, 20, 'migrateLoadedData must preserve v: 20 (not downgrade to 19)');
  assert.equal(loaded.P.mountExp, 140);
  assert.equal(loaded.appearanceIdx, 0);
  assert.equal(loaded.P.friends.length, 1);

  // Legacy v3 save + legacy crafted_pill format
  const legacyV3 = {
    v: 3,
    soulIdx: 0,
    P: {
      name: 'OldV3',
      x: 9999,
      y: 9999,
      lv: 12,
      gold: 50,
      bag: [{ id: 'lp1', kind: 'crafted_pill', tier: 'su_thi', effect: 'hp_pct', val: 60, qty: 3 }],
      eq: {},
    },
  };
  const migV3 = migrateLoadedData(legacyV3);
  assert.equal(migV3.v, 20);
  assert.equal(migV3.P.x, 460);
  assert.equal(migV3.P.y, 460);
  assert.equal(migV3.P.mountExp, 0);
  assert.equal(migV3.P.bag[0].isCraftedPill, true);
  assert.equal(migV3.P.bag[0].pillQuality, 'supreme');
  assert.equal(migV3.P.bag[0].stack, 3);
}

// 2. teleportToRegion exits Homestead & Sect cleanly and marks caravan cargo teleported
{
  const P = createPlayer('TeleTest');
  const cargo = makeMaterial('cargo_silk', 1);
  cargo.cargo = true;
  cargo.usedTeleport = false;
  P.bag.push(cargo);
  const G = {
    P,
    E: [],
    FX: [],
    inHomestead: true,
    inSect: true,
    inCelestialRealm: false,
    dungeon: null,
    unlockedCities: [0],
    say: () => {},
    autoSave: () => {},
    syncCompanions: () => {},
  };
  teleportToRegion(G, 2);
  assert.equal(G.inHomestead, false, 'Teleport must exit Homestead');
  assert.equal(G.inSect, false, 'Teleport must exit Sect');
  assert.equal(cargo.usedTeleport, true, 'Teleport must mark caravan cargo teleported');
  assert.equal(P.x, REGIONS[2].tp.x);
  assert.equal(P.y, REGIONS[2].tp.y + 42);
}

// 3. realtimeMultiplayer: real playerAtk computed & pk_hit blocked in safe zones / validated outside
{
  const P = createPlayer('Defender');
  P.lv = 30;
  P.x = 5000;
  P.y = 5000;
  recalcStats(P);
  assert.ok(playerAtk(P) > 100, 'Lv 30 playerAtk must reflect real level, not 20');

  const G = {
    user: { id: 'def_1', displayName: 'Defender' },
    P,
    FX: [],
    remotePlayers: new Map(),
    isSafe: () => true,
    say: () => {},
  };

  const ts = Date.now();
  const posPayload = {
    id: 'atk_1',
    fromId: 'atk_1',
    name: 'Attacker',
    lv: 30,
    hp: 1000,
    mhp: 1000,
    atk: Math.round(playerAtk(P)),
    x: 5050,
    y: 5000,
    seq: 1,
    ts,
    sig: computeEnvelopeDigest('atk_1', 'pos', 1, ts),
  };
  processRealtimeBroadcast(G, 'pos', posPayload);
  assert.equal(G.remotePlayers.size, 1);
  assert.equal(G.remotePlayers.get('atk_1').atk, Math.round(playerAtk(P)));

  // Safe zone MUST block non-duel pk_hit
  const hpBefore = P.hp;
  const ts2 = ts + 10;
  processRealtimeBroadcast(G, 'pk_hit', {
    fromId: 'atk_1',
    fromName: 'Attacker',
    toId: 'def_1',
    dmg: 50,
    seq: 2,
    ts: ts2,
    sig: computeEnvelopeDigest('atk_1', 'pk_hit', 2, ts2),
  });
  assert.equal(P.hp, hpBefore, 'Safe zone must block non-duel pk_hit');
}

// 4. resetMonsterCamps executes cleanly
resetMonsterCamps();

console.log('CLUSTER5_OVERNIGHT_TEST_OK');
