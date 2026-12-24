import assert from 'node:assert/strict';

import {
  MAX_BAG,
  canAddItemToBag,
  addItemToBag,
  syncFurnaceOwnershipOnReceive,
  getMarketPrice,
  makeItem,
  makeConsumable,
} from '../js/config/items.js';
import {
  MAX_BAG as SHOP_MAX_BAG,
  addItemToBag as shopAddItemToBag,
  maybeDropLoot,
} from '../js/systems/shopBag.js';
import {
  pinBagItemToQuickSlot,
  triggerQuickSlot,
} from '../js/systems/quickUse.js';
import {
  ensureAuctionState,
  placeAuctionBid,
  pawnBagItem,
  redeemPawnedItem,
} from '../js/systems/auctionHouse.js';
import {
  createStallState,
  closePlayerStall,
} from '../js/systems/stallSystem.js';
import {
  ensureCommissions,
  canFulfillCommission,
  turnInCommission,
} from '../js/systems/commissionBoard.js';
import {
  buildSavePayload,
  migrateLoadedData,
} from '../js/core/saveSystem.js';

function makeMockPlayer() {
  return {
    name: 'KiemToanTuSi',
    lv: 20,
    xp: 0,
    gold: 10000,
    hp: 500,
    mhp: 500,
    mp: 300,
    mmp: 300,
    pot: 2,
    wp: 1,
    ar: 1,
    x: 1100,
    y: 350,
    bag: [],
    warehouse: [],
    eq: {},
    furnaceId: 'furnace_bronze',
    ownedFurnaces: ['furnace_bronze'],
    companions: [],
    children: [],
    quickSlots: [null, null, null, null],
  };
}

function makeMockG(P) {
  let xpGained = 0;
  return {
    user: { id: 'usr_qa_c2', isGuest: false },
    P,
    sk: 0,
    gender: 'male',
    appearanceIdx: -1,
    worldClock: { totalMinutes: 600, day: 1 },
    FX: [],
    stall: createStallState(),
    say: () => {},
    autoSave: () => {},
    gainXP: (n) => { xpGained += n; P.xp += n; },
    getXpGained: () => xpGained,
  };
}

// 1. Single source of truth for MAX_BAG & addItemToBag
assert.equal(MAX_BAG, 125);
assert.equal(SHOP_MAX_BAG, MAX_BAG);
assert.equal(shopAddItemToBag, addItemToBag);

// 2. getMarketPrice handles supreme pills properly (2.60x > high 1.85x > mid 1.25x > waste 0.30x)
const pWaste = { price: 100, quality: 'waste' };
const pMid = { price: 100, quality: 'mid' };
const pHigh = { price: 100, quality: 'high' };
const pSupreme = { price: 100, quality: 'supreme' };
const pDivine = { price: 100, quality: 'divine' };
assert.ok(getMarketPrice(pWaste) < getMarketPrice(pMid));
assert.ok(getMarketPrice(pMid) < getMarketPrice(pHigh));
assert.equal(getMarketPrice(pSupreme), 260);
assert.ok(getMarketPrice(pSupreme) > getMarketPrice(pHigh));
assert.equal(getMarketPrice(pDivine), 500);

// 3. maybeDropLoot drops beast_core from enemy.t === 'wolf'
{
  const P = makeMockPlayer();
  const G = makeMockG(P);
  const origRand = Math.random;
  Math.random = () => 0.05;
  try {
    maybeDropLoot(G, { t: 'wolf', lv: 12, elite: true, boss: false });
  } finally {
    Math.random = origRand;
  }
  const hasCore = P.bag.some((it) => it && it.s === 'material' && it.kind === 'beast_core');
  assert.equal(hasCore, true, 'Wolf beast should drop beast_core');
}

// 4. quickUse.js: furnace ownership + divine holder lock + tuvi_pill & xp_scroll support
{
  const P = makeMockPlayer();
  const G = makeMockG(P);
  const divineF = {
    id: 'f_div_test',
    n: 'Hỗn Độn Thần Lô',
    s: 'consumable',
    kind: 'furnace',
    furnaceId: 'furnace_hon_don',
    isDivineUnique: true,
    price: 5000,
    stack: 1,
  };
  P.bag.push(divineF);
  P.ownedFurnaces.push('furnace_hon_don');
  const pinRes = pinBagItemToQuickSlot(P, 0, 0);
  assert.equal(pinRes.ok, true);

  // Give divine furnace to a disciple -> player quick-equip MUST fail
  P.companions.push({ id: 'c1', name: 'Đệ Tử A', furnaceId: 'furnace_hon_don' });
  const equipBlocked = triggerQuickSlot(G, 0);
  assert.equal(equipBlocked, false, 'Quick-equip must block Divine Furnace worn by disciple');
  assert.equal(P.furnaceId, 'furnace_bronze');

  // Remove furnace ownership completely -> quick-equip MUST fail
  P.companions = [];
  P.bag = [];
  P.ownedFurnaces = ['furnace_bronze'];
  const equipNotOwned = triggerQuickSlot(G, 0);
  assert.equal(equipNotOwned, false, 'Quick-equip must block furnace no longer owned');
  assert.equal(P.furnaceId, 'furnace_bronze');

  // tuvi_pill & xp_scroll quick-use
  const tuvi = makeConsumable('tuvi_pill', 2);
  const scroll = makeConsumable('xp_scroll', 1);
  P.bag.push(tuvi, scroll);
  assert.equal(pinBagItemToQuickSlot(P, 0, 1).ok, true);
  assert.equal(pinBagItemToQuickSlot(P, 1, 2).ok, true);
  assert.equal(triggerQuickSlot(G, 1), true);
  assert.equal(triggerQuickSlot(G, 2), true);
  assert.equal(G.getXpGained(), 160);
  assert.equal(P.bag.length, 1);
  assert.equal(P.bag[0].stack, 1);
}

// 5. auctionHouse.js: equipped furnace pawn lock, ownership detach/re-attach, full bag bid guard
{
  const P = makeMockPlayer();
  const G = makeMockG(P);
  const ironF = {
    id: 'f_iron_1',
    n: 'Huyền Thiết Đan Lô',
    s: 'consumable',
    kind: 'furnace',
    furnaceId: 'furnace_iron',
    isDivineUnique: false,
    price: 300,
    stack: 1,
  };
  P.bag.push(ironF);
  syncFurnaceOwnershipOnReceive(P, ironF);
  P.furnaceId = 'furnace_iron';

  // Equipped by player -> pawn MUST fail
  const pawnEquipped = pawnBagItem(G, 0);
  assert.equal(pawnEquipped.ok, false, 'Equipped furnace cannot be pawned');

  // Unequip -> pawn succeeds & detaches ownedFurnaces
  P.furnaceId = 'furnace_bronze';
  const pawnOk = pawnBagItem(G, 0);
  assert.equal(pawnOk.ok, true);
  assert.equal(P.ownedFurnaces.includes('furnace_iron'), false);

  // Redeem -> restores item and ownedFurnaces
  const pawnId = P.pawnedItems[0].id;
  const redeemOk = redeemPawnedItem(G, pawnId);
  assert.equal(redeemOk.ok, true);
  assert.equal(P.ownedFurnaces.includes('furnace_iron'), true);

  // Full bag on final auction round MUST NOT mutate lot or gold
  const st = ensureAuctionState(P, G.worldClock);
  const lot = st.lots[0];
  lot.roundsLeft = 1;
  const bidBefore = lot.currentBid;
  const goldBefore = P.gold;
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'weapon'));
  assert.equal(canAddItemToBag(P, lot.item), false);
  const bidRes = placeAuctionBid(G, lot.id, () => 0.99);
  assert.equal(bidRes.ok, false);
  assert.equal(lot.roundsLeft, 1, 'Lot roundsLeft must remain unchanged when bag is full');
  assert.equal(lot.currentBid, bidBefore, 'Lot currentBid must remain unchanged when bag is full');
  assert.equal(P.gold, goldBefore, 'Gold must remain unchanged when bag is full');
}

// 6. stallSystem.js: closePlayerStall never drops unsold items even when bag is full
{
  const P = makeMockPlayer();
  const G = makeMockG(P);
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'armor'));
  const stallFurnace = {
    id: 'f_stall_1',
    n: 'Huyền Thiết Đan Lô',
    s: 'consumable',
    kind: 'furnace',
    furnaceId: 'furnace_iron',
    price: 300,
    stack: 1,
  };
  G.stall.active = true;
  G.stall.items = [{ id: 'sl1', item: stallFurnace, price: 350, marketRef: 300 }];
  closePlayerStall(G, true);
  assert.equal(P.bag.length, MAX_BAG + 1, 'Unsold stall item must be reclaimed even if bag is full');
  assert.equal(P.ownedFurnaces.includes('furnace_iron'), true);
}

// 7. commissionBoard.js: xp_scroll & market low pill do NOT satisfy mid+ pill commission
{
  const P = makeMockPlayer();
  const G = makeMockG(P);
  const st = ensureCommissions(P, G.worldClock);
  const midPillCom = {
    id: 'test_mid_pill',
    type: 'alchemy',
    title: 'Đơn Đặt Đan Trung Phẩm+',
    npc: 'Mộc Lão',
    req: { kind: 'pill_any', qty: 1, minQuality: 'mid' },
    rewardGold: 240,
    deposit: 60,
    repKey: 'alchemy',
    repGain: 25,
    daysLimit: 2,
    status: 'open',
    dueDay: 3,
  };
  st.list.unshift(midPillCom);
  P.bag.push(makeConsumable('xp_scroll', 2), makeConsumable('hp_pill', 2));
  assert.equal(canFulfillCommission(P, midPillCom).ok, false, 'xp_scroll and market Hạ Phẩm pill must NOT fulfill mid pill commission');

  P.bag.push({
    id: 'crafted_sup_1',
    n: 'Tụ Linh Đan (Cực Phẩm)',
    s: 'consumable',
    kind: 'crafted_pill',
    isCraftedPill: true,
    quality: 'supreme',
    stack: 1,
    price: 120,
  });
  assert.equal(canFulfillCommission(P, midPillCom).ok, true);
  const turnRes = turnInCommission(G, midPillCom.id);
  assert.equal(turnRes.ok, true);
  assert.equal(P.bag.some((x) => x.id === 'crafted_sup_1'), false, 'Only the valid crafted pill should be consumed');
  assert.equal(P.bag.length, 2, 'xp_scroll and market pill must remain untouched');
}

// 8. Save/Load roundtrip + legacy v15 save migration compatibility
{
  const P = makeMockPlayer();
  P.ownedFurnaces.push('furnace_iron');
  P.quickSlots = [{ label: 'Đan', fullName: 'Hồi Huyết Đan', kind: 'hp_pill', itemName: 'Hồi Huyết Đan' }, null, null, null];
  const G = makeMockG(P);
  ensureAuctionState(P, G.worldClock);
  ensureCommissions(P, G.worldClock);

  const payload = buildSavePayload(G);
  const migrated = migrateLoadedData(structuredClone(payload));
  assert.ok(migrated && migrated.P);
  assert.deepEqual(migrated.P.ownedFurnaces, P.ownedFurnaces);
  assert.equal(migrated.P.quickSlots.length, 4);
  assert.equal(migrated.P.quickSlots[0].kind, 'hp_pill');

  // Legacy v15 save without quickSlots / ownedFurnaces / auctionState / commissions
  const legacy = {
    v: 15,
    sk: 0,
    P: { name: 'CuSave', lv: 8, gold: 250, bag: [makeItem(1, 'weapon')], eq: {} },
  };
  const migLegacy = migrateLoadedData(legacy);
  assert.ok(migLegacy && migLegacy.P);
  assert.equal(migLegacy.P.lv, 8);
  assert.ok(Array.isArray(migLegacy.P.ownedFurnaces));
}

console.log('CLUSTER2_OVERNIGHT_TEST_OK');
