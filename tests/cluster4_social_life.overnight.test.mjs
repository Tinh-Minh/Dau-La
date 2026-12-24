import assert from 'node:assert/strict';

import { createPlayer, recalcStats } from '../js/entities/player.js';
import { MAX_BAG, makeItem, makeMaterial, addItemToBag } from '../js/config/items.js';
import {
  enrollCompanionAlchemy,
  buyFurnaceForPlayer,
  equipCompanionFurnace,
  startCompanionAlchemyJob,
  collectCompanionPillsToBag,
} from '../js/systems/companionAlchemy.js';
import { upgradeCompanionRealm, getDeployableUnits } from '../js/systems/companionTrain.js';
import { cookDish, buyCaravanGood, gatherFromNode, GATHER_NODES } from '../js/systems/lifeSkills.js';
import { giveGiftToNpc } from '../js/systems/relationship.js';
import { foundSect, enterSectMap, exitSectMap } from '../js/systems/sectSystem.js';
import { purchaseLandTier, enterHomestead } from '../js/systems/homestead.js';
import { harvestLivestock, ensureFarmState } from '../js/systems/farming.js';
import { runNpcSparDuel } from '../js/systems/hiddenQuests.js';
import { toggleDeployChild, ensureFamilyState } from '../js/systems/familySystem.js';
import { teachSkillToUnit } from '../js/systems/skillTeaching.js';
import { DIVINE_MANUALS_50 } from '../js/config/divineManuals50.js';
import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';

function makeG(P) {
  return {
    user: { id: 'usr_qa_c4', isGuest: false },
    P,
    sk: 0,
    gender: 'male',
    appearanceIdx: -1,
    worldClock: { totalMinutes: 720, day: 2 },
    FX: [],
    retinue: [],
    say: () => {},
    autoSave: () => {},
  };
}

// 1. companionAlchemy: stack-aware herb consumption + safe collectCompanionPillsToBag when full
{
  const P = createPlayer('CompAlch');
  P.gold = 5000;
  const G = makeG(P);
  const unit = { id: 'disc_1', name: 'Đệ Tử Đan', lv: 15, xp: 0 };
  assert.equal(enrollCompanionAlchemy(G, unit, 1).ok, true);
  assert.equal(buyFurnaceForPlayer(G, 'furnace_01').ok, true);
  assert.equal(equipCompanionFurnace(G, unit, 'furnace_01').ok, true);

  // Add 1 stack of 10 herb_100 (uses .stack, NOT .qty!)
  addItemToBag(P, makeMaterial('herb_100', 10));
  // pillrec_001 requires 2x herb_100 per batch
  const jobRes = startCompanionAlchemyJob(G, unit, 'pillrec_001', { batches: 2, payGoldForMats: false });
  assert.equal(jobRes.ok, true, 'Must recognize 10x herb_100 via .stack for 2 batches (4 needed)');
  assert.equal(P.bag[0].stack, 6, 'Must consume exactly 4 herbs from stack of 10, leaving 6');

  // collectCompanionPillsToBag stops when bag is full without deleting remaining pills
  P.companionPillStorage = [
    { id: 'p1', n: 'Đan 1', s: 'special', kind: 'unique_pill_1' },
    { id: 'p2', n: 'Đan 2', s: 'special', kind: 'unique_pill_2' },
  ];
  while (P.bag.length < MAX_BAG - 1) P.bag.push(makeItem(1, 'weapon'));
  const pulled = collectCompanionPillsToBag(G);
  assert.equal(pulled, 1, 'Should pull exactly 1 pill into the last free slot');
  assert.equal(P.companionPillStorage.length, 1, 'Second pill MUST stay safely in companionPillStorage');
}

// 2. companionTrain: upgradeCompanionRealm decrements .stack instead of deleting entire stack
{
  const P = createPlayer('CompTrain');
  const G = makeG(P);
  const unit = { id: 'disc_2', name: 'Đệ Tử Võ', lv: 10, xp: 9999, quality: 'spirit' };
  P.bag.push({ id: 'bp1', n: 'Phá Cảnh Đan', s: 'consumable', kind: 'breakthrough_pill', stack: 3 });
  const up = upgradeCompanionRealm(G, unit, { usePill: true });
  assert.equal(up.ok, true);
  assert.equal(up.paidWithPill, true);
  assert.equal(P.bag.length, 1, 'Stack of 3 pills must not be deleted after consuming 1');
  assert.equal(P.bag[0].stack, 2);
}

// 3. lifeSkills: cookDish, buyCaravanGood, gatherFromNode guard MAX_BAG before mutating state
{
  const P = createPlayer('LifeGuard');
  P.gold = 500;
  addItemToBag(P, makeMaterial('crop_jade_rice', 2));
  addItemToBag(P, makeMaterial('crop_spirit_cabbage', 2));
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'armor'));

  const cookRes = cookDish(P, 'noodle');
  assert.equal(cookRes.ok, false, 'cookDish must fail when bag is full');
  assert.equal(P.bag[0].stack, 2, 'Rice must NOT be consumed when cookDish fails');
  assert.equal(P.bag[1].stack, 2, 'Cabbage must NOT be consumed when cookDish fails');

  const carRes = buyCaravanGood(P, 'cargo_silk', 1, 0);
  assert.equal(carRes.ok, false, 'buyCaravanGood must fail when bag is full');
  assert.equal(P.gold, 500, 'Gold must NOT be deducted when buyCaravanGood fails');

  const node = { ...GATHER_NODES[0], cooldownMs: 0 };
  const gRes = gatherFromNode(P, node, 100000, () => 0.1);
  assert.equal(gRes.ok, false, 'gatherFromNode must fail when bag is full');
  assert.equal(node.cooldownMs, 0, 'Node cooldown must NOT be triggered when gather fails');
}

// 4. relationship: giveGiftToNpc blocks Divine & equipped furnaces, detaches non-divine on gift
{
  const P = createPlayer('GiftLock');
  const G = makeG(P);
  const divF = { id: 'f_d', n: 'Hỗn Độn Đỉnh', s: 'special', kind: 'furnace', furnaceId: 'furnace_32', isDivineUnique: true, stack: 1 };
  const eqF = { id: 'f_e', n: 'Lò Đồng Thanh', s: 'special', kind: 'furnace', furnaceId: 'furnace_01', isDivineUnique: false, stack: 1 };
  P.ownedFurnaces = ['furnace_bronze', 'furnace_01', 'furnace_32'];
  P.furnaceId = 'furnace_01';
  P.bag.push(divF, eqF);

  assert.equal(giveGiftToNpc(G, 'Mộc Lão', 0).ok, false, 'Must block gifting Divine Furnace');
  assert.equal(giveGiftToNpc(G, 'Mộc Lão', 1).ok, false, 'Must block gifting equipped furnace');

  P.furnaceId = 'furnace_bronze';
  const giftOk = giveGiftToNpc(G, 'Mộc Lão', 1);
  assert.equal(giftOk.ok, true);
  if (!giftOk.rejected) {
    assert.equal(P.ownedFurnaces.includes('furnace_01'), false, 'Detaches ownership when non-divine furnace gifted');
  }
}

// 5. sectSystem & homestead: block dungeon/celestial -> sect; preserve overworld return pos across Homestead -> Sect -> Exit
{
  const P = createPlayer('PrivMap');
  P.lv = 25;
  P.gold = 5000;
  P.x = 1234;
  P.y = 567;
  const G = makeG(P);
  assert.equal(purchaseLandTier(P, 1).ok, true);
  assert.equal(foundSect(P, { name: 'Kiểm Toán Môn' }).ok, true);

  G.dungeon = { id: 'd1' };
  assert.equal(enterSectMap(G), false, 'Cannot enter Sect while inside Dungeon');
  G.dungeon = null;

  assert.equal(enterHomestead(G), true);
  assert.equal(G.inHomestead, true);
  assert.equal(enterSectMap(G), true);
  assert.equal(G.inHomestead, false);
  assert.equal(G.inSect, true);
  exitSectMap(G);
  assert.equal(G.inSect, false);
  assert.equal(P.x, 1234, 'Exiting Sect after Homestead->Sect must return to original overworld X');
  assert.equal(P.y, 567, 'Exiting Sect after Homestead->Sect must return to original overworld Y');
}

// 6. farming: harvestLivestock checks bag capacity BEFORE resetting timer
{
  const P = createPlayer('FarmGuard');
  const hs = ensureFarmState(P);
  hs.houseTier = 2;
  hs.livestock.chickens = 2;
  hs.livestock.chickenFedAt = 1000;
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'boots'));
  const hRes = harvestLivestock(P, 'chicken', 200000);
  assert.equal(hRes.ok, false, 'harvestLivestock must fail when bag is full');
  assert.equal(hs.livestock.chickenFedAt, 1000, 'Timer must NOT reset when harvest fails');
}

// 7. hiddenQuests: runNpcSparDuel uses getDetailedStats (not undefined P.atk/P.def) and logs NPC memory
{
  const P = createPlayer('SparTest');
  P.lv = 20;
  recalcStats(P);
  const G = makeG(P);
  const npc = { id: 'npc_test', nm: 'Hắc Đao Phủ', lv: 10 };
  const spar = runNpcSparDuel(G, npc);
  assert.equal(spar.ok, true);
  assert.equal(spar.won, true, 'Lv 20 player must beat Lv 10 NPC using real computed stats');
  assert.ok(P.npcMemories && Array.isArray(P.npcMemories['Hắc Đao Phủ']) && P.npcMemories['Hắc Đao Phủ'].length > 0);
}

// 8. familySystem & skillTeaching: youth child deploy symmetry + Divine Manual teach block
{
  const P = createPlayer('FamTest');
  const fam = ensureFamilyState(P);
  fam.children.push({ id: 'ch_inf', name: 'Bé 1', stage: 'infant', quality: 'spirit', deployed: false });
  fam.children.push({ id: 'ch_yth', name: 'Bé 2', stage: 'youth', quality: 'spirit', deployed: false, lv: 12 });
  assert.equal(toggleDeployChild(P, 'ch_inf').ok, false, 'Infant cannot deploy');
  assert.equal(toggleDeployChild(P, 'ch_yth').ok, true, 'Youth child can deploy consistently with UI & getDeployableUnits');
  const units = getDeployableUnits(P);
  assert.equal(units.length, 1);
  assert.equal(units[0].id, 'ch_yth');

  const G = makeG(P);
  const teachDiv = teachSkillToUnit(G, fam.children[1], DIVINE_MANUALS_50[0]);
  assert.equal(teachDiv.ok, false);
  assert.equal(teachDiv.blockedDivine, true);
  assert.ok(teachDiv.error.includes('Không đủ tư cách để học'));
}

// 9. Save/Load round-trip + legacy migration
{
  const P = createPlayer('SaveTest4');
  P.lv = 25;
  P.gold = 5000;
  purchaseLandTier(P, 1);
  foundSect(P, { name: 'Lưu Trữ Tông' });
  const G = makeG(P);
  const payload = buildSavePayload(G);
  const loaded = migrateLoadedData(structuredClone(payload));
  assert.equal(loaded.P.sect.name, 'Lưu Trữ Tông');
  assert.equal(loaded.P.homestead.landTier, 1);
}

console.log('CLUSTER4_OVERNIGHT_TEST_OK');
