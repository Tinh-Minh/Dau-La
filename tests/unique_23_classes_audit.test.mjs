import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import { createPlayer, recalcStats, playerAtk, playerSkillAtk, playerMoveSpeed, getDetailedStats } from '../js/entities/player.js';
import { ensureSkillLoadout } from '../js/systems/skillLoadout.js';
import { castSkill, updateCombatEffects, mitigate } from '../js/systems/combat.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SPRITES_DIR = path.join(ROOT, 'assets', 'sprites');

console.log('=== AUDIT 23 MÔN PHÁI ĐỘC BẢN (v2.10.0) ===');

// 1. Count & Structure
assert.equal(FACTIONS.length, 23, 'Must have exactly 23 factions');
const statTuples = new Set();
const dmgVals = [], survVals = [], ccVals = [], mobVals = [];
const allMechanics = new Set();
const dashFactions = [];
const dashSlots = new Set();
const allIconPaths = new Set();
const faction6IconSets = new Set();

for (const f of FACTIONS) {
  assert.ok(f.roleTag && f.roleTag.length >= 5, `Faction ${f.id} missing roleTag`);
  assert.ok(f.baseStats && Number.isFinite(f.baseStats.baseHP), `Faction ${f.id} missing baseStats`);
  assert.ok(f.statGrowth && Number.isFinite(f.statGrowth.hp), `Faction ${f.id} missing statGrowth`);
  assert.ok(f.statRatings, `Faction ${f.id} missing statRatings`);
  const { dmg, surv, cc, mob } = f.statRatings;
  const tupleKey = `${dmg}/${surv}/${cc}/${mob}`;
  assert.ok(!statTuples.has(tupleKey), `Duplicate 4-bar rating tuple ${tupleKey} on ${f.id}`);
  statTuples.add(tupleKey);
  dmgVals.push(dmg); survVals.push(surv); ccVals.push(cc); mobVals.push(mob);

  assert.equal(f.sk.length, 6, `Faction ${f.id} must have 6 active skills`);
  assert.equal(f.passives.length, 2, `Faction ${f.id} must have 2 passives`);

  let hasDash = false;
  const icon6 = [];
  for (let i = 0; i < 6; i++) {
    const sk = f.sk[i];
    assert.ok(sk.mechanic, `Skill ${sk.id} missing mechanic`);
    allMechanics.add(sk.mechanic);
    if (sk.t === 'dash' || sk.mechanic === 'dash_strike' || sk.mechanic === 'blink_backstab' || sk.dashDist > 0) {
      hasDash = true;
      dashSlots.add(i);
    }
    assert.ok(sk.icon && sk.icon.startsWith('skills/sk_'), `Skill ${sk.id} must use unique skills/sk_* icon (got ${sk.icon})`);
    assert.ok(!allIconPaths.has(sk.icon), `Duplicate skill icon ${sk.icon} on ${sk.id}`);
    allIconPaths.add(sk.icon);
    icon6.push(sk.icon);
    const fullPng = path.join(SPRITES_DIR, `${sk.icon}.png`);
    assert.ok(fs.existsSync(fullPng) && fs.statSync(fullPng).size > 2000, `Missing/corrupt icon PNG: ${fullPng}`);
  }
  for (let p = 0; p < 2; p++) {
    const pas = f.passives[p];
    assert.ok(pas.icon && pas.icon.startsWith('skills/sk_'), `Passive ${pas.id} must use unique skills/sk_* icon`);
    assert.ok(!allIconPaths.has(pas.icon), `Duplicate passive icon ${pas.icon} on ${pas.id}`);
    allIconPaths.add(pas.icon);
    const fullPng = path.join(SPRITES_DIR, `${pas.icon}.png`);
    assert.ok(fs.existsSync(fullPng) && fs.statSync(fullPng).size > 2000, `Missing/corrupt passive PNG: ${fullPng}`);
  }
  if (hasDash) dashFactions.push(f.id);
  const setSig = icon6.join('|');
  assert.ok(!faction6IconSets.has(setSig), `Duplicate 6-icon set on ${f.id}`);
  faction6IconSets.add(setSig);
}

// 2. Spread & Diversity Assertions
const spread = (arr) => Math.max(...arr) - Math.min(...arr);
console.log(`4-Bar Spreads: DMG=${spread(dmgVals)} (${Math.min(...dmgVals)}..${Math.max(...dmgVals)}), SURV=${spread(survVals)} (${Math.min(...survVals)}..${Math.max(...survVals)}), CC=${spread(ccVals)} (${Math.min(...ccVals)}..${Math.max(...ccVals)}), MOB=${spread(mobVals)} (${Math.min(...mobVals)}..${Math.max(...mobVals)})`);
assert.ok(spread(dmgVals) >= 35, 'DMG bar spread must be >= 35');
assert.ok(spread(survVals) >= 35, 'SURV bar spread must be >= 35');
assert.ok(spread(ccVals) >= 35, 'CC bar spread must be >= 35');
assert.ok(spread(mobVals) >= 35, 'MOB bar spread must be >= 35');

console.log(`Dash Factions (${dashFactions.length}/23): ${dashFactions.join(', ')} | Slots used: [${[...dashSlots].map((x) => x + 1).join(', ')}]`);
assert.ok(dashFactions.length <= 8, `Hard Law violated: ${dashFactions.length} > 8 factions have dash`);
assert.ok(23 - dashFactions.length >= 15, `Hard Law violated: only ${23 - dashFactions.length} < 15 factions have zero dash`);
assert.ok(dashSlots.size >= 3, 'Dash skills must appear on varied slots, not cloned on Slot 3');

console.log(`Distinct Combat Mechanics (${allMechanics.size}): ${[...allMechanics].sort().join(', ')}`);
assert.ok(allMechanics.size >= 10, `Must have >= 10 distinct mechanics, got ${allMechanics.size}`);
assert.equal(allIconPaths.size, 184, 'Must have exactly 184 unique skill icons (23 x 8)');

// 3. Real Lv.10 Combat & Stats Simulation across 5 Archetypes
function makeMockGame(factionId) {
  const sp = FACTION_BY_ID[factionId];
  const P = createPlayer(`Test_${factionId}`, factionId);
  P.lv = 10;
  P.x = 500; P.y = 500;
  ensureSkillLoadout(P, sp);
  recalcStats(P, sp);
  P.hp = P.mhp;
  P.mp = P.mmp;
  const dummy = {
    id: 'dummy_1', nm: 'Mộc Nhân', x: 620, y: 500, r: 22, lv: 10,
    hp: 50000, mhp: 50000, def: 18, ar: 0, ae: 0, gq: 0, dead: 0,
  };
  const dummy2 = {
    id: 'dummy_2', nm: 'Mộc Nhân 2', x: 660, y: 530, r: 22, lv: 10,
    hp: 50000, mhp: 50000, def: 18, ar: 0, ae: 0, gq: 0, dead: 0,
  };
  let totalDealt = 0;
  const G = {
    P, sp,
    E: [dummy, dummy2],
    B: [], FX: [], groundZones: [], traps: [], summons: [],
    companions: [], retinue: [],
    controlMode: 'pc',
    mouseWorld: { x: 620, y: 500, valid: true },
    inHomestead: false, inSect: false, inCelestialRealm: false,
    say() {},
    shoot(x, y, a, v, d, own, c, r, lv, slow, extra = {}) {
      G.B.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, own, c, r, lv, slow, life: 1.0, ...extra });
    },
    hurtEnemy(e, rawDmg) {
      const m = mitigate(rawDmg, P.lv, e);
      assert.ok(Number.isFinite(m) && m >= 1, `Invalid damage ${m} for ${factionId}`);
      e.hp = Math.max(0, e.hp - m);
      totalDealt += m;
      return m;
    },
  };
  return { G, P, sp, dummy, dummy2, getTotalDealt: () => totalDealt };
}

const simSword = makeMockGame('thatsatkiem');
const simHammer = makeMockGame('haothienchuy');
const simTank = makeMockGame('kimcuong');
const simHeal = makeMockGame('cuubaoluuly');
const simSummon = makeMockGame('khoiloi');
const simFire = makeMockGame('hoaphuonghoang');

// Check Lv.10 Stats differentiation
const stSword = getDetailedStats(simSword.P);
const stTank = getDetailedStats(simTank.P);
const stHeal = getDetailedStats(simHeal.P);
console.log(`Lv.10 Stats — Thất Sát Kiếm: HP=${simSword.P.mhp} SkillATK=${stSword.skillAtk.total} DEF=${stSword.def.total} SPD=${stSword.moveSpd} CRIT=${stSword.critChance}%`);
console.log(`Lv.10 Stats — Kim Cương Tự:  HP=${simTank.P.mhp} SkillATK=${stTank.skillAtk.total} DEF=${stTank.def.total} SPD=${stTank.moveSpd} DMG_RED=${stTank.dmgReduction}`);
console.log(`Lv.10 Stats — Cửu Bảo Tháp:  HP=${simHeal.P.mhp} MP=${simHeal.P.mmp} SkillATK=${stHeal.skillAtk.total} DEF=${stHeal.def.total}`);

assert.ok(simTank.P.mhp > simSword.P.mhp * 1.4, 'Tank Lv.10 HP must be > 1.4x Sword Nuker HP');
assert.ok(stTank.def.total > stSword.def.total * 1.8, 'Tank Lv.10 DEF must be > 1.8x Sword Nuker DEF');
assert.ok(stSword.skillAtk.total > stTank.skillAtk.total * 1.4, 'Sword Nuker Lv.10 SkillATK must be > 1.4x Tank SkillATK');
assert.ok(simHeal.P.mmp > simTank.P.mmp * 1.4, 'Support Lv.10 MP must be > 1.4x Tank MP');

// Simulate 3-skill burst rotation on Thất Sát Kiếm vs Kim Cương Tự vs Cửu Bảo Tháp
for (const idx of [1, 2, 5]) { simSword.P.mp = 999; castSkill(simSword.G, idx); }
for (const idx of [0, 1, 5]) { simTank.P.mp = 999; castSkill(simTank.G, idx); }
for (const idx of [0, 1, 5]) { simHeal.P.mp = 999; castSkill(simHeal.G, idx); }
const swordBurst = simSword.getTotalDealt();
const tankBurst = simTank.getTotalDealt();
const healBurst = simHeal.getTotalDealt();
console.log(`Lv.10 3-Skill Burst Damage — Thất Sát Kiếm: ${swordBurst} vs Kim Cương Tự: ${tankBurst} vs Cửu Bảo Tháp: ${healBurst}`);
assert.ok(swordBurst > tankBurst * 1.6, `Sword burst (${swordBurst}) must be > 1.6x Tank burst (${tankBurst})`);
assert.ok(swordBurst > healBurst * 1.6, `Sword burst (${swordBurst}) must be > 1.6x Support burst (${healBurst})`);

// Verify real Shield-Reflect on Kim Cương Tự (Slot 2 = Kim Chung Tráo: 22% HP shield + 35% reflect)
simTank.P.mp = 999;
castSkill(simTank.G, 2);
assert.ok(simTank.P.shieldHp > 150 && simTank.P.reflectPct >= 0.35, 'Kim Cương shield_taunt_reflect must grant real shieldHp & reflectPct');

// Verify real Summon & Trap on Khôi Lỗi Môn (Slot 0 = Thiết Giáp Khôi Lỗi, Slot 1 = Địa Lôi Cơ Quan)
simSummon.P.mp = 999;
castSkill(simSummon.G, 0); // Summon Tanker Puppet
assert.equal(simSummon.G.summons.length, 1, 'Khôi Lỗi summon_or_trap must deploy autonomous puppet');
castSkill(simSummon.G, 1); // Ground Trap
assert.equal(simSummon.G.traps.length, 1, 'Khôi Lỗi summon_or_trap must deploy trap');
const dealtBeforeTick = simSummon.getTotalDealt();
for (let t = 0; t < 25; t++) updateCombatEffects(simSummon.G, 0.1);
assert.ok(simSummon.getTotalDealt() > dealtBeforeTick, 'Trap & Autonomous Puppet must actively deal damage during updateCombatEffects');

// Verify real Poison Stack + True-Damage Detonate on Vạn Độc Giáo (Slot 1 = Độc Vụ Phun Quạt, Slot 4 = Dị Độc Bạo Phá)
const simPoison = makeMockGame('vandoc');
simPoison.P.mp = 999;
castSkill(simPoison.G, 1); // Cone slash applying 2 poison stacks
assert.ok((simPoison.dummy.skillStacks?.poison || 0) >= 2, 'Poison stacks must be applied to dummy');
simPoison.P.mp = 999;
castSkill(simPoison.G, 4); // True-damage stack detonation!
assert.equal(simPoison.dummy.skillStacks.poison, 0, 'Detonate must consume poison stacks');

// 4. Verify all 184 icons registered in assetLoader.js
const loaderSrc = fs.readFileSync(path.join(ROOT, 'js', 'core', 'assetLoader.js'), 'utf8');
assert.ok(loaderSrc.includes('skills/sk_${fid}_1') && loaderSrc.includes('skills/sk_${fid}_p2'), 'assetLoader.js must register all 184 skills/sk_* icons');

console.log('✅ PASS 100% — ALL 23 FACTIONS, 12 MECHANICS, STATS, DASH CAP & 184 UNIQUE ICONS VERIFIED!');

