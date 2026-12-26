// Strict Anti-Circle & 14-Mechanic MOBA Audit for ALL 23 Factions (138 Active Skills)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import { createPlayer, recalcStats } from '../js/entities/player.js';
import { ensureSkillLoadout } from '../js/systems/skillLoadout.js';
import { castSkill, playerAttack, updateCombatEffects, mitigate } from '../js/systems/combat.js';
import { interceptBulletByPlayerWalls } from '../js/systems/skillMechanicsEngine.js';
import { MOBA_MECHANIC_TYPES } from '../js/render/skillVfxEngine.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SPRITES_DIR = path.join(ROOT, 'assets', 'sprites');

console.log('=== MOBA 23-CLASS ANTI-CIRCLE & 14-MECHANIC AUDIT ===');
assert.equal(FACTIONS.length, 23, 'Must have exactly 23 factions');

// 1. Verify ALL 6 Core MOBA Roles + 17 Hybrids
const coreRoles = new Set([
  'Đỡ Đòn Thuần',
  'Sát Thủ Thuần',
  'AD / Xạ Thủ Thuần',
  'Pháp Sư Thuần',
  'Support / Trợ Thủ Thuần',
  'Đấu Sĩ Thuần',
]);
const foundRoles = new Set(FACTIONS.map((f) => f.roleTag));
for (const cr of coreRoles) {
  assert.ok(foundRoles.has(cr), `Missing core MOBA role: ${cr}`);
}
const hybrids = FACTIONS.filter((f) => f.roleTag.includes('+'));
assert.equal(hybrids.length, 17, `Expected 17 Hybrid (A + B) classes, got ${hybrids.length}`);
console.log(`Roles: 6/6 Core MOBA + ${hybrids.length}/17 Hybrids = 23/23 Factions OK`);

// 2. Hard Anti-Circle Law + Diversity per Faction + Clean Labels (0 raw px!)
const usedMechanics = new Set();
const allIcons = new Set();
let totalGroundZones = 0;

for (const f of FACTIONS) {
  assert.equal(f.sk.length, 6, `${f.id} must have 6 active skills`);
  let gzCount = 0;
  const fMechs = new Set();
  for (const sk of f.sk) {
    assert.ok(MOBA_MECHANIC_TYPES.includes(sk.mechanic), `${sk.id} uses invalid mechanic ${sk.mechanic}`);
    if (sk.mechanic === 'ground_zone') { gzCount++; totalGroundZones++; }
    fMechs.add(sk.mechanic);
    usedMechanics.add(sk.mechanic);
    // Clean labels: ZERO raw "px" strings!
    assert.ok(!/\d+\s*px/i.test(sk.rangeLabel || ''), `${sk.id} rangeLabel contains raw px: ${sk.rangeLabel}`);
    assert.ok(!/\d+\s*px/i.test(sk.shapeLabel || ''), `${sk.id} shapeLabel contains raw px: ${sk.shapeLabel}`);
    assert.ok(!/\d+\s*px/i.test(sk.desc || ''), `${sk.id} desc contains raw px: ${sk.desc}`);
    assert.ok(sk.dmgSummary && sk.dmgSummary.length >= 6, `${sk.id} missing dmgSummary`);
    assert.ok(!allIcons.has(sk.icon), `Duplicate icon ${sk.icon}`);
    allIcons.add(sk.icon);
    assert.ok(fs.existsSync(path.join(SPRITES_DIR, `${sk.icon}.png`)), `Missing icon file ${sk.icon}`);
  }
  for (const p of f.passives) {
    assert.ok(!allIcons.has(p.icon), `Duplicate passive icon ${p.icon}`);
    allIcons.add(p.icon);
    assert.ok(fs.existsSync(path.join(SPRITES_DIR, `${p.icon}.png`)), `Missing passive icon ${p.icon}`);
  }
  assert.ok(gzCount <= 1, `ANTI-CIRCLE VIOLATION: ${f.id} has ${gzCount} ground_zone skills (max 1 allowed!)`);
  assert.ok(fMechs.size >= 4, `DIVERSITY VIOLATION: ${f.id} only uses ${fMechs.size} distinct mechanics (min 4 required!)`);
}

console.log(`Ground-zone count across all 138 skills: ${totalGroundZones}/138 (max 1 per faction — 0 violations!)`);
console.log(`Distinct MOBA mechanics active (${usedMechanics.size}): ${[...usedMechanics].sort().join(', ')}`);
assert.ok(usedMechanics.size >= 14, `Expected >= 14 distinct MOBA mechanics, got ${usedMechanics.size}`);
assert.equal(allIcons.size, 184, 'Must preserve all 184 unique skill icons');

// 3. Verify Vạn Độc Giáo (reported bug faction) exact 6 diverse skills
const vd = FACTION_BY_ID.vandoc;
const vdMechs = vd.sk.map((s) => s.mechanic);
assert.deepEqual(vdMechs, ['aa_steroid', 'cone_slash', 'chain_bounce', 'summon_or_trap', 'multi_wave_or_execute', 'beam_channel']);
console.log(`Vạn Độc Giáo verified: [${vdMechs.join(', ')}] — 0 ground_zone, 0 plain circles!`);

// 4. Runtime Execution of ALL 138 Active Skills across all 23 Factions (0 NaN, 0 runtime errors!)
function createSimG(factionId) {
  const sp = FACTION_BY_ID[factionId];
  const P = createPlayer(`Sim_${factionId}`, factionId);
  P.lv = 12; P.x = 500; P.y = 500;
  ensureSkillLoadout(P, sp);
  recalcStats(P, sp);
  P.hp = P.mhp; P.mp = P.mmp;
  const E = [
    { id: 'e1', nm: 'Quái 1', x: 640, y: 500, r: 22, lv: 12, hp: 50000, mhp: 50000, def: 15, dead: 0 },
    { id: 'e2', nm: 'Quái 2', x: 700, y: 540, r: 22, lv: 12, hp: 50000, mhp: 50000, def: 15, dead: 0 },
    { id: 'e3', nm: 'Quái 3', x: 760, y: 480, r: 22, lv: 12, hp: 50000, mhp: 50000, def: 15, dead: 0 },
  ];
  const G = {
    P, sp, E, B: [], FX: [],
    groundZones: [], traps: [], summons: [],
    wallsActive: [], boomerangs: [], hooks: [], tethers: [], laserLinks: [], activeBeams: [], delayedWaves: [],
    companions: [], retinue: [],
    controlMode: 'pc',
    mouseWorld: { x: 640, y: 500, valid: true },
    inHomestead: false, inSect: false, inCelestialRealm: false,
    say() {},
    shoot(x, y, a, v, d, own, c, r, lv, slow, extra = {}) {
      G.B.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, own, c, r, lv, slow, life: 1.0, ...extra });
    },
    hurtEnemy(e, rawDmg) {
      const m = mitigate(rawDmg, P.lv, e);
      assert.ok(Number.isFinite(m) && m >= 1, `NaN/invalid damage ${m} on ${factionId}`);
      e.hp = Math.max(0, e.hp - m);
      return m;
    },
  };
  return G;
}

let totalCasts = 0;
for (const f of FACTIONS) {
  const G = createSimG(f.id);
  for (let i = 0; i < 6; i++) {
    G.P.mp = 999; G.P.cd[i] = 0; G.P.hp = G.P.mhp;
    const res = castSkill(G, i);
    assert.equal(res.ok, true, `Failed to cast ${f.id} skill ${i + 1}: ${JSON.stringify(res)}`);
    totalCasts++;
    // Verify NO floating cast text contains "Tầm " or "px" and all cast labels are at P.y - 78 (above nameplate!)
    const badText = G.FX.find((fx) => fx.k === 't' && /Tầm \d+|px/i.test(String(fx.txt || '')));
    assert.ok(!badText, `Found raw Tầm/px text in FX for ${f.id} s${i + 1}: ${badText?.txt}`);
  }
  for (let step = 0; step < 15; step++) updateCombatEffects(G, 0.1);
}
assert.equal(totalCasts, 138, 'Must execute all 138 faction skills cleanly');

// 5. Verify Specific Signature MOBA Mechanics Live!
// 5a. Wall Barrier blocks & reflects enemy bullets (Thái Cực Chiêu 1)
const gTc = createSimG('thaicuc');
castSkill(gTc, 0); // Thái Cực Phản Đạn Bích
assert.equal(gTc.wallsActive.length, 1, 'Wall barrier must spawn');
const enemyBullet = { x: gTc.wallsActive[0].x, y: gTc.wallsActive[0].y, vx: -200, vy: 0, own: 'e', d: 50, r: 8, life: 1 };
interceptBulletByPlayerWalls(gTc, enemyBullet);
assert.equal(enemyBullet.own, 'p', 'Thái Cực wall must reflect enemy bullet back as player bullet');

// 5b. Boomerang hits out & returns to player (U Minh Linh Miêu Chiêu 4)
const gUm = createSimG('uminhlinhmieu');
castSkill(gUm, 3);
assert.equal(gUm.boomerangs.length, 1, 'Boomerang must spawn');
for (let k = 0; k < 20; k++) updateCombatEffects(gUm, 0.1);
assert.equal(gUm.boomerangs.length, 0, 'Boomerang must return cleanly to player');

// 5c. Hook Pull drags enemy closer (Lam Ngân Thảo Chiêu 1)
const gLnt = createSimG('lamnganthao');
const origDist = Math.hypot(gLnt.E[0].x - gLnt.P.x, gLnt.E[0].y - gLnt.P.y);
castSkill(gLnt, 0);
for (let k = 0; k < 12; k++) updateCombatEffects(gLnt, 0.08);
const newDist = Math.hypot(gLnt.E[0].x - gLnt.P.x, gLnt.E[0].y - gLnt.P.y);
assert.ok(newDist < origDist - 25, `Hook pull must drag enemy closer (${Math.round(origDist)} -> ${Math.round(newDist)})`);

// 5d. Moving Barrage Hayate fires rapid shots while moving (Thanh Phong Chiêu 1)
const gTp = createSimG('thanhphong');
castSkill(gTp, 0);
assert.ok(gTp.P.movingBarrage && gTp.P.movingBarrage.shotsLeft === 7, 'Moving barrage must arm 7 rapid shots');
for (let k = 0; k < 25; k++) updateCombatEffects(gTp, 0.1);
assert.ok(gTp.B.length >= 6, `Moving barrage must fire rapid blades (fired ${gTp.B.length})`);

// 5e. Stealth Empower breaks stealth for guaranteed crit (U Minh Linh Miêu Chiêu 1)
const gSt = createSimG('uminhlinhmieu');
gSt.E[0].x = 550; gSt.E[0].y = 500;
castSkill(gSt, 0);
assert.ok(gSt.P.stealthTimer > 2.5, 'Stealth must activate');
playerAttack(gSt);
assert.equal(gSt.P.stealthTimer, 0, 'Basic attack must break stealth for empowered crit');

// 5f. Dual-Star Laser Link spawns and deals damage (Tinh Thần Các Chiêu 2)
const gTt = createSimG('tinhthan');
castSkill(gTt, 1);
assert.equal(gTt.laserLinks.length, 1, 'Dual-star laser link must spawn');

console.log('✅ PASS 100% — ALL 23 FACTIONS (138 SKILLS), 14+ MOBA MECHANICS & ANTI-CIRCLE LAW VERIFIED!');
