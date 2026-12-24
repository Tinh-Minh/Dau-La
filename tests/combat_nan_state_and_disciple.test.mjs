import assert from 'node:assert/strict';

import { createPlayer, recalcStats, guardMax, playerAtk, playerSkillAtk } from '../js/entities/player.js';
import { safeNum, sanitizeDamage, mitigate, absorbGuard, rollPlayerCrit } from '../js/systems/combat.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';
import { buildDungeon100Floor } from '../js/systems/dungeonEngine.js';
import { castLearnedSkillInCombat } from '../js/systems/skillTeaching.js';
import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';
import {
  getDeployableUnits,
  syncActiveTrainRetinue,
  setCompanionMode,
  updateCompanionAutoTrain,
} from '../js/systems/companionTrain.js';
import {
  foundSect,
  dissolveSect,
  spawnApplicants,
  recruitApplicant,
  toggleDeployDisciple,
  upgradeSectLevel,
} from '../js/systems/sectSystem.js';
import {
  FOLLOW_LOCK_MSG,
  getMaxPersonalDisciples,
  getMinPersonalDiscipleLv,
  promoteToInnerDisciple,
  evaluatePersonalDiscipleEligibility,
  promoteToPersonalDisciple,
  purgeAllSectDisciplesOnSectLost,
  sanitizeFollowingCompanionsOnLoad,
} from '../js/systems/discipleMastery.js';
import { ensureFamilyState, toggleDeployChild } from '../js/systems/familySystem.js';
import { syncLocalPlayerSectOwnership } from '../js/systems/openWorldSect.js';

function makeMockG(P) {
  const G = {
    user: { id: 'usr_nan_disciple_qa', displayName: P.name, isGuest: false },
    P,
    soulIdx: 0,
    gender: 'male',
    appearanceIdx: -1,
    cam: { cx: P.x, cy: P.y, zoom: 1.0, targetZoom: 1.0 },
    FX: [],
    B: [],
    E: [],
    retinue: [],
    companions: [],
    compactAllyFx: false,
    pkMode: 'peace',
    worldClock: { totalMinutes: 720, day: 1 },
    say: () => {},
    autoSave: () => {},
    saveNowMilestone: () => {},
    scheduleDebouncedSave: () => {},
    getUiScale: () => P._uiScale || 1.0,
    syncCompanions() {
      syncActiveTrainRetinue(G);
    },
    shoot(x, y, a, v, d, own, c, r = 6, lv = 1) {
      G.B.push({ x, y, d: Number.isFinite(Number(d)) ? Math.max(1, Math.round(Number(d))) : 1, own, c, r, lv });
    },
    hurtEnemy(e, rawDmg, fromComp = false, isCrit = false) {
      if (!e || e.dead) return 0;
      if (!Number.isFinite(e.hp)) { e.hp = 0; e.dead = 1; return 1; }
      const mit = mitigate(rawDmg, P.lv || 1, e);
      const afterGuard = absorbGuard(e, mit);
      const d = Number.isFinite(afterGuard) ? Math.max(1, Math.round(afterGuard)) : 1;
      e.hp = Math.max(0, e.hp - d);
      G.FX.push({ k: 't', x: e.x, y: e.y - 20, txt: isCrit ? `💥${d}!` : `${d}`, c: '#fff', life: 0.7, m: 0.7 });
      if (!Number.isFinite(e.hp) || e.hp <= 0) {
        e.hp = 0;
        e.dead = 1;
      }
      return d;
    },
  };
  return G;
}

// ============================================================================
// PILLAR 1: NaN / -0 SHIELD & 100 DUNGEON MOB/BOSS STANDARDIZATION
// ============================================================================
{
  // 1a. Verify EVERY mob & boss across multiple tiers including Lôi Trì has 100% finite stats
  const thunderDungeon = DUNGEONS_100.find((d) => d.themeKey === 'thunder_pool') || DUNGEONS_100[0];
  const sampled = [
    thunderDungeon,
    DUNGEONS_100[0],
    DUNGEONS_100[24],
    DUNGEONS_100[49],
    DUNGEONS_100[74],
    DUNGEONS_100[99],
  ];
  const requiredFiniteFields = [
    'hp', 'mhp', 'maxHp', 'atk', 'def', 'defense', 'ar', 'ae',
    'sp', 'spd', 'lv', 'level', 'crit', 'res', 'elemRes', 'xp', 'exp', 'gold', 'r', 'radius', 'gq',
  ];
  for (const def of sampled) {
    const floor = buildDungeon100Floor(def, 1, { id: 'inst_test', player_count: 1 });
    assert.ok(floor.enemies.length >= 41, `Dungeon ${def.name} must spawn >=40 mobs + 1 boss`);
    for (const e of floor.enemies) {
      for (const field of requiredFiniteFields) {
        assert.equal(Number.isFinite(e[field]), true, `${def.id} enemy ${e.nm} missing finite field "${field}" (got ${e[field]})`);
      }
      assert.ok(e.hp > 0 && e.mhp === e.hp && e.maxHp === e.hp, `${e.nm} HP must be positive finite`);
      assert.ok(e.atk > 0 && e.lv >= 1 && e.r > 0, `${e.nm} core stats must be positive`);
      assert.equal(e.dead, 0);
    }
  }

  // 1b. Poisoned / NaN / undefined combat math MUST ALWAYS return finite >= 1, never NaN or -0
  assert.equal(safeNum(NaN, 5), 5);
  assert.equal(safeNum(undefined, 7), 7);
  assert.equal(sanitizeDamage(NaN), 1);
  assert.equal(sanitizeDamage(Infinity), 1);
  assert.equal(sanitizeDamage(-50, 1), 1);

  const brokenMob = { id: 'broken_1', nm: 'Quái Lỗi', x: 100, y: 100, hp: 50, mhp: 50, dead: 0 }; // missing lv, def, gq, r
  assert.equal(Number.isFinite(guardMax(brokenMob)), true);
  for (const badInput of [NaN, undefined, null, Infinity, -Infinity, 'abc', 0, -10]) {
    const m = mitigate(badInput, undefined, brokenMob);
    assert.equal(Number.isFinite(m) && m >= 1, true, `mitigate(${String(badInput)}) must be finite >= 1, got ${m}`);
    const g = absorbGuard({ ...brokenMob, gq: NaN }, m);
    assert.equal(Number.isFinite(g) && g >= 0, true, `absorbGuard must be finite >= 0, got ${g}`);
  }

  // 1c. Attacking a real Lôi Trì mob with normal attacks, skills & companion skills deals finite damage & kills cleanly!
  const P = createPlayer('Kiếm Tiên Test');
  P.lv = 40;
  recalcStats(P);
  const G = makeMockG(P);
  const thunderFloor = buildDungeon100Floor(thunderDungeon, 1, { id: 'inst_thunder', player_count: 1 });
  const targetMob = thunderFloor.enemies[0];
  G.E = [targetMob];
  const initialHp = targetMob.hp;

  // Test companion learned skill with undefined dmgMult -> still deals finite damage!
  const fakeFighter = { x: targetMob.x - 30, y: targetMob.y, lv: 30, atk: NaN, sourceUnit: { learnedSkills: [] } };
  const castOk = castLearnedSkillInCombat(G, fakeFighter, targetMob, { id: 'sk_nan', name: 'Kiếm Khí', type: 'aoe', dmgMult: undefined, range: 160 });
  assert.equal(castOk, true);
  assert.ok(targetMob.hp < initialHp, 'Lôi Trì mob HP must drop from finite companion skill damage');
  assert.equal(Number.isFinite(targetMob.hp), true);

  // Deal lethal hits until dead -> must die cleanly (NEVER immortal!)
  let hits = 0;
  while (!targetMob.dead && hits < 100) {
    G.hurtEnemy(targetMob, playerAtk(P) * 4, false, hits % 2 === 0);
    hits++;
  }
  assert.equal(targetMob.dead, 1, 'Dungeon mob must die cleanly when HP reaches 0');
  assert.equal(targetMob.hp, 0);
  for (const fx of G.FX) {
    if (fx.k === 't') {
      assert.equal(/\bNaN\b/.test(String(fx.txt)), false, `Floating text must NEVER contain NaN: ${fx.txt}`);
      assert.notEqual(String(fx.txt), '-0', 'Floating text must NEVER be "-0"');
    }
  }
}

// ============================================================================
// PILLAR 2: 100% FULL playerRuntimeState PERSISTENCE & RE-HYDRATION
// ============================================================================
{
  const P = createPlayer('StateSaveTester');
  P.lv = 35;
  P.gold = 20000;
  P.x = 2480;
  P.y = 1640;
  P.hp = 420;
  P.mp = 185;
  P.xp = 910;
  P.pot = 14;
  P.mounted = true;
  P.activeMountId = 'jade_qilin';
  P.khinhCong = 77.5;
  P.khinhCongActive = true;
  P.med = true;
  P.autoCombat = true;
  P.pillBuffs = { atk: { mult: 1.35, t: 45 } };
  P.quickSlots = [{ kind: 'fishing_rod', rodId: 'rod_jade', fullName: 'Cần Ngọc' }, null, null, null];
  P._uiScale = 1.1;
  recalcStats(P);

  const G = makeMockG(P);
  G.cam.targetZoom = 1.45;
  G.compactAllyFx = true;
  G.pkMode = 'pk';
  setCompanionMode(G, 'autogrind', { silent: true, skipSave: true });

  const fam = ensureFamilyState(P);
  fam.children.push({ id: 'child_keep_1', name: 'Tiểu Bảo', stage: 'youth', quality: 'heaven', lv: 18, deployed: true });
  G.syncCompanions();
  assert.equal(G.retinue.length, 1);

  const rawPayload = JSON.parse(JSON.stringify(buildSavePayload(G)));
  const rt = rawPayload.playerRuntimeState;
  assert.ok(rt, 'buildSavePayload must include playerRuntimeState');
  assert.equal(rt.companionMode, 'autogrind');
  assert.deepEqual(rt.activeFollowingIds, ['child_keep_1']);
  assert.equal(rt.isMounted, true);
  assert.equal(rt.activeMountId, 'jade_qilin');
  assert.equal(rt.khinhCongActive, true);
  assert.equal(rt.khinhCong, 77.5);
  assert.equal(rt.meditating, true);
  assert.equal(rt.autoCombat, true);
  assert.equal(rt.cameraZoom, 1.45);
  assert.equal(rt.uiScale, 1.1);
  assert.equal(rt.hudFlags.compactAllyFx, true);
  assert.equal(rt.hudFlags.pkMode, 'pk');
  assert.equal(rt.pot, 14);
  assert.equal(rt.pillBuffsRemaining.atk.remainingMs, 45000);
  assert.equal(rt.quickSlots[0].rodId, 'rod_jade');

  const migrated = migrateLoadedData(rawPayload);
  assert.equal(migrated.P.companionMode, 'autogrind');
  assert.equal(migrated.playerRuntimeState.cameraZoom, 1.45);
  assert.equal(migrated.playerRuntimeState.uiScale, 1.1);
  assert.deepEqual(migrated.P.activeFollowingIds, ['child_keep_1']);
  assert.equal(migrated.P.mounted, true);
  assert.equal(migrated.P.khinhCongActive, true);
  assert.equal(migrated.P.med, true);
}

// ============================================================================
// PILLAR 3 & 4: PERSONAL DISCIPLE 4-CONDITION LOCK, CAP & ZERO GHOST PURGE
// ============================================================================
{
  const P = createPlayer('Chưởng Môn QA');
  P.lv = 65; // Master Lv.65 -> requires Disciple >= Lv.30 for Personal Disciple
  P.gold = 40000;
  recalcStats(P);
  const G = makeMockG(P);

  // Add a Youth Child (independent from Sect!)
  const fam = ensureFamilyState(P);
  fam.children.push({ id: 'child_independent', name: 'Tiểu Linh Nhi', stage: 'youth', quality: 'heaven', lv: 25, deployed: false });
  assert.equal(toggleDeployChild(P, 'child_independent').ok, true);

  // Found Sect A
  assert.equal(foundSect(P, { name: 'Thanh Vân Cổ Tông' }).ok, true);
  const sectAId = P.sect.id;
  assert.ok(sectAId, 'New Sect must have a unique sect.id');
  assert.equal(getMinPersonalDiscipleLv(P.lv), 30);
  assert.equal(getMaxPersonalDisciples(1), 2);
  assert.equal(getMaxPersonalDisciples(2), 2);
  assert.equal(getMaxPersonalDisciples(3), 3);
  assert.equal(getMaxPersonalDisciples(5), 5);

  // Recruit 3 Spirit/Earth/Heaven disciples (all start as 'outer')
  spawnApplicants(P.sect, 3, Math.random, ['spirit', 'earth', 'heaven']);
  const appIds = P.sect.applicants.map((a) => a.id);
  const d1 = recruitApplicant(P, appIds[0], 'outer').disciple;
  const d2 = recruitApplicant(P, appIds[1], 'outer').disciple;
  const d3 = recruitApplicant(P, appIds[2], 'outer').disciple;

  assert.equal(d1.rank, 'outer');
  assert.equal(d1.sectId, sectAId);

  // Outer disciple MUST NOT be allowed to follow!
  const depOuter = toggleDeployDisciple(P, d1.id);
  assert.equal(depOuter.ok, false);
  assert.equal(depOuter.locked, true);
  assert.equal(depOuter.error, FOLLOW_LOCK_MSG);

  // Promote outer -> inner: fails below Lv.12, passes at Lv.12
  d1.lv = 8;
  assert.equal(promoteToInnerDisciple(G, d1.id).ok, false);
  d1.lv = 12;
  assert.equal(promoteToInnerDisciple(G, d1.id).ok, true);
  assert.equal(d1.rank, 'inner');

  // Inner disciple MUST STILL NOT be allowed to follow!
  const depInner = toggleDeployDisciple(P, d1.id);
  assert.equal(depInner.ok, false);
  assert.equal(depInner.locked, true);
  assert.equal(depInner.error, FOLLOW_LOCK_MSG);

  // Test 4-condition Personal Disciple promotion gates individually:
  // Missing Lv (12 < 30), Loyalty (<80), Contribution (<1000)
  let ev = evaluatePersonalDiscipleEligibility(P, d1);
  assert.equal(ev.ok, false);
  assert.equal(ev.checks[0].ok, true, 'Cond 1 (Inner + active Sect) met');
  assert.equal(ev.checks[1].ok, false, 'Cond 2 (Lv 12 < 30) not met');
  assert.equal(ev.checks[2].ok, false, 'Cond 3 (Loyalty < 80) not met');
  assert.equal(ev.checks[3].ok, false, 'Cond 4 (Contribution < 1000) not met');

  // Mortal quality MUST FAIL Cond 2 even at Lv.40!
  d1.quality = 'mortal';
  d1.lv = 35;
  d1.loyalty = 90;
  d1.contribution = 1500;
  assert.equal(promoteToPersonalDisciple(G, d1.id).ok, false, 'Mortal quality cannot become Personal Disciple');

  // Restore spirit quality + meet all 4 conditions, but test insufficient gold
  d1.quality = 'spirit';
  const savedGold = P.gold;
  P.gold = 1000;
  assert.equal(promoteToPersonalDisciple(G, d1.id).ok, false, 'Must fail when Master has < 5,000 LT');
  P.gold = savedGold;

  // All 4 conditions met -> PROMOTE TO PERSONAL DISCIPLE SUCCEEDS!
  const goldBefore = P.gold;
  const promo1 = promoteToPersonalDisciple(G, d1.id);
  assert.equal(promo1.ok, true);
  assert.equal(d1.rank, 'personal');
  assert.equal(P.gold, goldBefore - 5000, 'Must deduct exactly 5,000 LT');

  // NOW Personal Disciple CAN deploy & follow alongside Child!
  const depPersonal = toggleDeployDisciple(P, d1.id);
  assert.equal(depPersonal.ok, true);
  assert.equal(depPersonal.deployed, true);
  G.syncCompanions();
  assert.equal(G.retinue.length, 2, 'Retinue should have 1 Personal Disciple + 1 Child');
  assert.ok(G.retinue.some((r) => r.id === d1.id && r.kind === 'disciple'));
  assert.ok(G.retinue.some((r) => r.id === 'child_independent' && r.kind === 'child'));

  // Test Sect Level Personal Disciple Cap (Lv.1 -> max 2): promote d2 OK, d3 BLOCKED until Sect Lv.3!
  for (const d of [d2, d3]) {
    d.lv = 32;
    d.loyalty = 85;
    d.contribution = 1200;
    assert.equal(promoteToInnerDisciple(G, d.id).ok, true);
  }
  assert.equal(promoteToPersonalDisciple(G, d2.id).ok, true, '2nd Personal Disciple allowed at Sect Lv.1');
  const capFail = promoteToPersonalDisciple(G, d3.id);
  assert.equal(capFail.ok, false, '3rd Personal Disciple MUST be blocked at Sect Lv.1 (max 2)');
  assert.ok(capFail.error.includes('2'));

  assert.equal(upgradeSectLevel(P).ok, true); // Lv 2
  assert.equal(upgradeSectLevel(P).ok, true); // Lv 3 -> max 3 Personal Disciples
  assert.equal(promoteToPersonalDisciple(G, d3.id).ok, true, '3rd Personal Disciple allowed at Sect Lv.3');

  // DISSOLVE SECT -> 100% PURGE ALL OLD DISCIPLES, KEEP CHILD INTACT!
  const disRes = await dissolveSect(G);
  assert.equal(disRes.ok, true);
  assert.equal(P.sect, null, 'P.sect must be cleared after dissolution');
  assert.equal(G.retinue.length, 1, 'Only Child must remain in retinue after Sect dissolution');
  assert.equal(G.retinue[0].id, 'child_independent');
  assert.equal(G.retinue[0].kind, 'child');
  assert.deepEqual(P.activeFollowingIds, ['child_independent']);

  // FOUND NEW SECT B -> ZERO GHOST DISCIPLES FROM SECT A!
  assert.equal(foundSect(P, { name: 'Huyền Kiếm Tân Phái' }).ok, true);
  assert.notEqual(P.sect.id, sectAId, 'New Sect B must have a brand-new unique sect.id');
  assert.equal(P.sect.disciples.length, 0);
  G.syncCompanions();
  assert.equal(G.retinue.filter((r) => r.kind === 'disciple').length, 0);

  // SELF-HEALING ON LOGIN: inject tampered/ghost/non-personal disciples -> sanitizeFollowingCompanionsOnLoad strips them!
  const activeSid = P.sect.id;
  P.sect.disciples.push(
    { id: 'ghost_old', name: 'Ma Đệ Tử Cũ', sectId: sectAId, rank: 'personal', quality: 'heaven', lv: 40, deployed: true },
    { id: 'tampered_outer', name: 'Ngoại Môn Gian Lận', sectId: activeSid, rank: 'outer', quality: 'spirit', lv: 10, deployed: true },
    { id: 'tampered_inner', name: 'Nội Môn Gian Lận', sectId: activeSid, rank: 'inner', quality: 'earth', lv: 25, deployed: true },
    { id: 'legit_personal', name: 'Thân Truyền Hợp Lệ', sectId: activeSid, rank: 'personal', quality: 'heaven', lv: 35, deployed: true },
  );
  P.activeFollowingIds = ['ghost_old', 'tampered_outer', 'tampered_inner', 'legit_personal', 'child_independent'];
  const healed = sanitizeFollowingCompanionsOnLoad(G);
  assert.ok(healed.strippedDisciples >= 3, 'Must strip ghost + tampered outer/inner disciples');
  assert.deepEqual(healed.validFollowingIds, ['legit_personal', 'child_independent']);
  assert.equal(P.sect.disciples.some((d) => d.id === 'ghost_old'), false, 'Ghost disciple from old Sect must be removed');
  assert.equal(P.sect.disciples.find((d) => d.id === 'tampered_outer').deployed, false);
  assert.equal(P.sect.disciples.find((d) => d.id === 'tampered_inner').deployed, false);

  // OPEN-WORLD SECT DESTRUCTION / CAPTURE -> ALSO PURGES ALL DISCIPLES & KEEPS CHILD!
  P.sect.territoryId = 'ow_sect_captured_99';
  syncLocalPlayerSectOwnership(G, { confirmedByServer: true, silent: true });
  assert.equal(P.sect, null, 'Lost Open-World Sect must clear P.sect');
  assert.equal(G.retinue.filter((r) => r.kind === 'disciple').length, 0, 'Zero disciples left after Open-World Sect loss');
  assert.equal(G.retinue.filter((r) => r.kind === 'child').length, 1, 'Child still preserved after Open-World Sect loss');
}

console.log('PASS: combat_nan_state_and_disciple.test.mjs (NaN shield, 100-dungeon stats, full playerRuntimeState, ghost purge & 4-cond Personal Disciple)');
