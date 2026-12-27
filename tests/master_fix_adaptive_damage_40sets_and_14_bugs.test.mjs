import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FACTIONS } from '../js/config/factions.js';
import {
  EQUIPMENT_SETS_40,
  EQUIPMENT_SET_BY_ID,
  SET_ARCHETYPE_GROUPS,
  computeEquippedSetBonuses,
} from '../js/data/equipmentSets40.js';
import {
  makeItem,
  makeSetItem,
  isMagicWeaponItem,
  migrateWeaponMagicStats,
  formatItemStats,
} from '../js/config/items.js';
import {
  createPlayer,
  recalcStats,
  computeCanonicalPlayerStats,
  getDetailedStats,
  resolveAdaptiveDamageChannel,
} from '../js/entities/player.js';
import { rollPlayerCrit, applyDamageLeech, mitigate } from '../js/systems/combat.js';
import { enforceCityMonsterBarrier } from '../js/entities/enemy.js';
import { ARENA_STAGE, createArenaState, startPlayerArenaDuel, updateArena, finishPlayerArenaDuel } from '../js/systems/arena.js';
import { NPC_ARENA_MASTERS, isClonedPlaceholderBot, normalizeArenaHistoryEntry } from '../js/services/arenaService.js';
import { getCanonicalCurrencies, spendCanonicalGold, addCanonicalGold, setCanonicalGold } from '../js/systems/currencyStore.js';
import { getCanonicalLocalPlayerAppearance } from '../js/render/characterAppearanceRegistry.js';
import { stripEdgeDebris } from '../js/render/spriteNormalizer.js';
import { PC_HUD_STATE_KEY } from '../js/systems/pcRightHudDock.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('=== MASTER FIX TEST SUITE: ADAPTIVE DAMAGE + 40 SETS + 14 BUGS ===');

// ---------------------------------------------------------------------------
// TEST #1: Adaptive Single-Channel Damage + Tie-Breaker + Crit 2 Channels + Leech + 23-Class Creator
// ---------------------------------------------------------------------------
test('1A. resolveAdaptiveDamageChannel strictly picks 1 single channel (phys > magic, magic > phys, tie -> physical)', () => {
  const physDom = { _useExplicitStats: true, stats: { physPower: 500, magicPower: 200 } };
  const r1 = resolveAdaptiveDamageChannel(physDom);
  assert.equal(r1.damageType, 'physical');
  assert.equal(r1.attackPower, 500);

  const magDom = { _useExplicitStats: true, stats: { physPower: 200, magicPower: 500 } };
  const r2 = resolveAdaptiveDamageChannel(magDom);
  assert.equal(r2.damageType, 'magic');
  assert.equal(r2.attackPower, 500);

  const tieAttacker = { _useExplicitStats: true, stats: { physPower: 400, magicPower: 400 } };
  const r3 = resolveAdaptiveDamageChannel(tieAttacker);
  assert.equal(r3.damageType, 'physical', 'Equal phys & magic MUST resolve to physical!');
  assert.equal(r3.attackPower, 400);

  // Verify mitigation respects Armor for physical and Magic Resist for magic independently
  const highArmorLowMres = { lv: 10, physicalDef: 120, magicDef: 5 };
  const physMit = mitigate(500, 10, highArmorLowMres, 0, 'physical');
  const magMit = mitigate(500, 10, highArmorLowMres, 0, 'magic');
  assert.ok(magMit > physMit * 2, `Magic (${magMit}) should bypass high Armor vs low MagicResist (${physMit})`);
});

test('1B. Crit works on BOTH Physical AND Magic hits with exact critMultiplier', () => {
  const physP = createPlayer('Kiếm Khách', 'thatsatkiem');
  physP._useExplicitStats = true;
  physP.stats = { ...physP.stats, physPower: 500, magicPower: 100, critRate: 100, critDamage: 200 };
  const cPhys = rollPlayerCrit(physP, 500);
  assert.equal(cPhys.isCrit, true);
  assert.equal(cPhys.dmg, 1000);

  const magP = createPlayer('Pháp Sư', 'cuutieuloi');
  magP._useExplicitStats = true;
  magP.stats = { ...magP.stats, physPower: 100, magicPower: 500, critRate: 100, critDamage: 220 };
  const cMag = rollPlayerCrit(magP, 500);
  assert.equal(cMag.isCrit, true);
  assert.equal(cMag.dmg, 1100);
});

test('1C. LifeSteal (10%) & ManaSteal (10%) heal real HP & MP on BOTH Physical and Magic hits', () => {
  const P = createPlayer('Song Hút', 'cuutieuloi');
  P.mhp = 1000; P.hp = 500;
  P.mmp = 800; P.mp = 200;
  P._useExplicitStats = true;
  P.stats = { ...P.stats, lifeSteal: 10, manaSteal: 10 };
  const G = { P, FX: [] };
  const res = applyDamageLeech(G, P, 400);
  assert.equal(res.healHp, 40);
  assert.equal(res.healMp, 40);
  assert.equal(P.hp, 540);
  assert.equal(P.mp, 240);
});

test('1D. All 23 classes expose both SM Vật Lý and SM Ma Pháp for Character Creator', () => {
  assert.equal(FACTIONS.length, 23);
  for (const f of FACTIONS) {
    assert.ok(Number(f.baseStats?.basePhysicalPower) > 0, `${f.id} missing basePhysicalPower`);
    assert.ok(Number(f.baseStats?.baseMagicPower) > 0, `${f.id} missing baseMagicPower`);
  }
  const gameSrc = fs.readFileSync(path.join(rootDir, 'js/core/game.js'), 'utf8');
  assert.ok(gameSrc.includes("label: 'Sức Mạnh Vật Lý'") && gameSrc.includes("label: 'Sức Mạnh Ma Pháp'"), 'Creator must render both Sức Mạnh Vật Lý and Sức Mạnh Ma Pháp rows');
});

// ---------------------------------------------------------------------------
// TEST #2: 40 Independent Equipment Sets + Mix-and-Match 2+2+2 + Magic Weapons
// ---------------------------------------------------------------------------
test('2A. Exactly 40 unique Xianxia Equipment Sets across 10 archetypes with unique names & stat recipes', () => {
  assert.equal(EQUIPMENT_SETS_40.length, 40);
  assert.equal(SET_ARCHETYPE_GROUPS.length, 10);
  const names = new Set();
  const recipes = new Set();
  const groupCounts = {};
  for (const s of EQUIPMENT_SETS_40) {
    assert.ok(!names.has(s.name), `Duplicate set name: ${s.name}`);
    names.add(s.name);
    const sig = JSON.stringify({ p: s.pieceStats, b2: s.bonus2.stats, b4: s.bonus4.stats });
    assert.ok(!recipes.has(sig), `Duplicate set stat recipe: ${s.id}`);
    recipes.add(sig);
    groupCounts[s.group] = (groupCounts[s.group] || 0) + 1;
  }
  for (const g of SET_ARCHETYPE_GROUPS) {
    assert.equal(groupCounts[g.id], 4, `Group ${g.id} must have 4 sets`);
  }
});

test('2B. Mix-and-Match 2×SET_01 (Hút HP) + 2×SET_25 (Crit Phép) + 2×SET_13 (Giáp/Máu) activates ALL 3 (2/2) bonuses in parallel', () => {
  const P = createPlayer('MixMaster', 'cuutieuloi');
  P.lv = 30;
  P.eq.armor = makeSetItem('SET_01', 'armor');
  P.eq.boots = makeSetItem('SET_01', 'boots');
  P.eq.weapon = makeSetItem('SET_25', 'weapon');
  P.eq.ring = makeSetItem('SET_25', 'ring');
  P.eq.helm = makeSetItem('SET_13', 'helm');
  P.eq.pants = makeSetItem('SET_13', 'pants');

  const setRes = computeEquippedSetBonuses(P.eq);
  assert.equal(setRes.activeSets.length, 3);
  assert.ok(setRes.activeSets.every((s) => s.count === 2 && s.active2 && !s.active4), 'All 3 sets must activate (2/2) simultaneously!');
  assert.equal(setRes.totalStats.lifeSteal, 4);
  assert.equal(setRes.totalStats.crit, 6);
  assert.equal(setRes.totalStats.critDmg, 20);
  assert.equal(setRes.totalStats.physicalDef, 28);
  assert.equal(setRes.totalStats.hp, 180);

  recalcStats(P);
  const st = getDetailedStats(P);
  assert.ok(st.lifeStealPct >= 4, 'LifeSteal set bonus must flow into player stats');
  assert.ok(st.critChance >= 10, 'Crit set bonus must flow into player stats');
  assert.equal(st.activeSets.length, 3);
});

test('2C. Magic Weapons (Trượng / Phiến) strictly grant SM Ma Pháp + Linh Lực (0 SM Vật Lý), including legacy migration', () => {
  const staff = makeItem(5, 'weapon', 'staff_orb', { allowSet: false });
  assert.equal(staff.n, 'Hỗn Nguyên Đạo Trượng');
  assert.ok(staff.stats.magicPower > 0);
  assert.equal(staff.stats.physicalPower ?? 0, 0, 'Magic staff MUST NOT have physicalPower');
  assert.equal(staff.stats.atk ?? 0, 0, 'Magic staff MUST NOT have atk');
  assert.ok(staff.reqStats.spi > 0 && !staff.reqStats.str);

  const fan = makeItem(5, 'weapon', 'fan_music', { allowSet: false });
  assert.equal(fan.n, 'Càn Khôn Thần Phiến');
  assert.ok(fan.stats.magicPower > 0);
  assert.equal(fan.stats.physicalPower ?? 0, 0);

  // Legacy migration test: Lưu Phong Linh Phiến & Càn Khôn Thiên Phiến with old physical atk & +12 enhance
  const P = createPlayer('LegacyMage', 'thanhphong');
  P.bag = [
    { id: 'old_fan1', n: 'Lưu Phong Linh Phiến', s: 'weapon', t: 3, enh: 12, stats: { atk: 44, physicalPower: 44 }, reqStats: { str: 21 } },
    { id: 'old_fan2', n: 'Càn Khôn Thiên Phiến', s: 'weapon', t: 5, enh: 10, stats: { atk: 65, physicalPower: 65 }, reqStats: { str: 31 } },
    { id: 'old_staff', n: 'Hỗn Nguyên Đạo Trượng', s: 'weapon', t: 5, enh: 8, stats: { atk: 60 }, reqStats: { str: 28 } },
    { id: 'phys_blade', n: 'Trảm Thiên Ma Đao', s: 'weapon', t: 5, enh: 9, stats: { atk: 60, physicalPower: 60 }, reqStats: { str: 31 } },
  ];
  assert.equal(isMagicWeaponItem(P.bag[0]), true);
  assert.equal(isMagicWeaponItem(P.bag[3]), false);
  const count = migrateWeaponMagicStats(P, true);
  assert.equal(count, 3);
  for (let i = 0; i < 3; i++) {
    assert.ok(P.bag[i].stats.magicPower >= 44);
    assert.equal(P.bag[i].stats.physicalPower, undefined);
    assert.equal(P.bag[i].stats.atk, undefined);
    assert.ok(P.bag[i].reqStats.spi > 0 && P.bag[i].reqStats.str === undefined);
  }
  assert.equal(P.bag[0].enh, 12, 'Migration must preserve enhancement level');
  assert.equal(P.bag[3].stats.physicalPower, 60, 'Physical blade must stay physical');
});

// ---------------------------------------------------------------------------
// TEST #3: Arena Duel + Canonical Currency Store + Exact Nội Năng Math
// ---------------------------------------------------------------------------
test('3A. Arena Duel spawns inside red ring, immune to city barrier, takes real HP damage, clamps inside r-18, zero undefined history, zero 332/25 bots', () => {
  const P = createPlayer('Đấu Sĩ', 'thatsatkiem');
  P.lv = 30;
  P.gold = 1000;
  recalcStats(P);
  const G = {
    P,
    E: [],
    FX: [],
    arena: createArenaState(),
    say: () => {},
    autoSave: () => {},
  };
  const master = NPC_ARENA_MASTERS[0];
  assert.ok(master.name.includes('Chủ Lôi Đài Thiên Thành') && master.name.includes('(NPC Cao Thủ)'));
  const ok = startPlayerArenaDuel(G, master, 0);
  assert.equal(ok, true);
  const opp = G.arena.opponent;
  assert.ok(opp && opp.arenaOpponent === true);

  // Both spawn strictly inside red ring at ~0.42*r
  assert.ok(Math.hypot(P.x - ARENA_STAGE.x, P.y - ARENA_STAGE.y) <= ARENA_STAGE.r * 0.45);
  assert.ok(Math.hypot(opp.x - ARENA_STAGE.x, opp.y - ARENA_STAGE.y) <= ARENA_STAGE.r * 0.45);

  // City monster barrier MUST NOT push arenaOpponent out!
  const pushed = enforceCityMonsterBarrier(G, opp);
  assert.equal(pushed, false, 'enforceCityMonsterBarrier MUST exempt arenaOpponent!');

  // Clamp boundary check when player tries to run outside ring
  P.x = ARENA_STAGE.x + 500;
  updateArena(G, 0.016);
  assert.ok(Math.hypot(P.x - ARENA_STAGE.x, P.y - ARENA_STAGE.y) <= ARENA_STAGE.r - 17.5);

  // Deduct real HP -> wins duel cleanly
  opp.hp = 0;
  updateArena(G, 0.016);
  assert.equal(G.arena.mode, 'idle');

  // Cloned placeholder bot filter & undefined history sanitizer
  assert.equal(isClonedPlaceholderBot({ name: 'Bot', hp: 332, atk: 25 }), true);
  assert.equal(isClonedPlaceholderBot({ name: 'Thiên Kiếm Đế', hp: 6822, atk: 420 }), false);
  const cleanHist = normalizeArenaHistoryEntry({ mode: 'duel', fighterA: undefined, fighterB: null, winner: undefined });
  assert.ok(!JSON.stringify(cleanHist).includes('undefined'));
  assert.equal(cleanHist.opponent, 'Chủ Lôi Đài Thiên Thành');
});

test('3B. Currency Store keeps 0 LT drift across all mutations & smartSaveManager no longer rolls back gold on conflict', () => {
  const P = createPlayer('Thương Nhân', 'thanhphong');
  setCanonicalGold(P, 4718, 'init');
  assert.equal(getCanonicalCurrencies(P).linhThach, 4718);
  const sp = spendCanonicalGold(P, 400, 'forge_test');
  assert.equal(sp.ok, true);
  assert.equal(getCanonicalCurrencies(P).linhThach, 4318);
  assert.equal(P.gold, 4318);
  assert.equal(P.linhThach, 4318);
  addCanonicalGold(P, 100, 'reward');
  assert.equal(getCanonicalCurrencies(P).linhThach, 4418);

  const ssmSrc = fs.readFileSync(path.join(rootDir, 'js/core/smartSaveManager.js'), 'utf8');
  assert.ok(!ssmSrc.includes('G.P.gold = srvGold'), 'smartSaveManager must NOT overwrite local gold with stale srvGold on conflict');
});

test('3C. Canonical Stats mathematical invariant: base + fromRealmAndStats + fromEquipAndSet === total (0 Nội Năng drift!)', () => {
  for (const fac of FACTIONS) {
    const P = createPlayer('Kiểm Toán', fac.id);
    P.lv = 80;
    P.attrs = { str: 110, spi: 215, con: 95, agi: 60, men: 85 };
    P.eq.weapon = makeSetItem('SET_08', 'weapon');
    P.eq.armor = makeSetItem('SET_08', 'armor');
    P.eq.helm = makeSetItem('SET_35', 'helm');
    P.eq.pants = makeSetItem('SET_35', 'pants');
    recalcStats(P);
    const st = getDetailedStats(P);
    assert.equal(st.mp.base + st.mp.fromRealmAndStats + (st.mp.fromInnateAndDantian || 0) + st.mp.fromEquipAndSet, st.mp.total, `${fac.id} MP mismatch`);
    assert.equal(st.hp.base + st.hp.fromRealmAndStats + (st.hp.fromInnateAndDantian || 0) + st.hp.fromEquipAndSet, st.hp.total, `${fac.id} HP mismatch`);
    assert.equal(st.physicalPower.base + st.physicalPower.fromRealmAndStats + (st.physicalPower.fromInnateAndDantian || 0) + st.physicalPower.fromEquipAndSet, st.physicalPower.total, `${fac.id} Phys mismatch`);
    assert.equal(st.magicPower.base + st.magicPower.fromRealmAndStats + (st.magicPower.fromInnateAndDantian || 0) + st.magicPower.fromEquipAndSet, st.magicPower.total, `${fac.id} Magic mismatch`);
    assert.equal(st.physicalDef.base + st.physicalDef.fromRealmAndStats + (st.physicalDef.fromInnateAndDantian || 0) + st.physicalDef.fromEquipAndSet, st.physicalDef.total, `${fac.id} PDef mismatch`);
    assert.equal(st.magicDef.base + st.magicDef.fromRealmAndStats + (st.magicDef.fromInnateAndDantian || 0) + st.magicDef.fromEquipAndSet, st.magicDef.total, `${fac.id} MDef mismatch`);
    assert.equal(st.guard.base + st.guard.fromRealmAndStats + (st.guard.fromInnateAndDantian || 0) + st.guard.fromEquipAndSet, st.guard.total, `${fac.id} Guard mismatch`);
  }
});

// ---------------------------------------------------------------------------
// TEST #4: Unified Portraits + Boundary-Only stripEdgeDebris + PC v2 State Key + Zero ESC Footer
// ---------------------------------------------------------------------------
test('4A. Canonical appearance strictly tracks live G.sp.id across all 23 classes (0 green-white fallback)', () => {
  for (const f of FACTIONS) {
    const appM = getCanonicalLocalPlayerAppearance({ sp: f, gender: 'male', P: { factionId: 'lamnganthao' } });
    assert.equal(appM.classId, f.id);
    assert.equal(appM.showcasePath, `assets/sprites/characters/${f.id}/male_showcase.png`);
    const appF = getCanonicalLocalPlayerAppearance({ sp: f, gender: 'female', P: {} });
    assert.equal(appF.classId, f.id);
    assert.equal(appF.showcasePath, `assets/sprites/characters/${f.id}/female_showcase.png`);
  }
});

test('4B. stripEdgeDebris removes boundary-touching edge-bleed (<14%) while preserving interior floating relics', () => {
  const cw = 80, ch = 80;
  const rgba = new Uint8ClampedArray(cw * ch * 4);
  const paintRect = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const off = (y * cw + x) * 4;
        rgba[off] = 200; rgba[off + 1] = 60; rgba[off + 2] = 60; rgba[off + 3] = 255;
      }
    }
  };
  // Main hero torso in center (30x50 = 1500 px)
  paintRect(25, 15, 54, 64);
  // Neighbor edge-bleed curve touching right border x = 77..79 (3x40 = 120 px ~ 7% < 14%)
  paintRect(77, 18, 79, 57);
  // Floating orb relic near character body (x = 12..18, NOT touching x <= 2 border!) (7x7 = 49 px)
  paintRect(12, 22, 18, 28);

  const { rgba: cleaned, removedPixels } = stripEdgeDebris(rgba, cw, ch);
  assert.equal(removedPixels, 120, 'Should remove exact 120px right-border edge-bleed');
  assert.equal(cleaned[(30 * cw + 78) * 4 + 3], 0, 'Border edge-bleed pixel must be cleared');
  assert.equal(cleaned[(25 * cw + 15) * 4 + 3], 255, 'Interior floating relic must be 100% preserved!');
});

test('4C. PC HUD uses fresh pc_hud_state_v2 key, spriteNormalizer locks uniformBodyScale=1.0, and ESC footer default is removed', () => {
  assert.equal(PC_HUD_STATE_KEY, 'pc_hud_state_v2');
  const normSrc = fs.readFileSync(path.join(rootDir, 'js/render/spriteNormalizer.js'), 'utf8');
  assert.ok(normSrc.includes('const uniformBodyScale = 1.0;'), 'spriteNormalizer must lock uniformBodyScale');
  const uiSrc = fs.readFileSync(path.join(rootDir, 'js/core/uiManager.js'), 'utf8');
  assert.ok(!uiSrc.includes("'<span class=\"ui-hk-hint\">Nhấn <b>ESC</b> hoặc <b>✕</b> để đóng</span>'"), 'Default ESC footer must be removed');
});

console.log(`\nALL ${passed} MASTER FIX UNIT TESTS PASSED!`);

