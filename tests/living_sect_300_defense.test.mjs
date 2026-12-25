// Automated Verification Suite for Living Open-World Sect (v2.3.0):
//  1. Exactly 300 unique disciple templates (0 dup id, 0 dup name, 0 dup visualSignature, all 9 specialties)
//  2. 6+ production facilities & 9 Elder/Instructor offices + +50% specialty match bonus on harvest
//  3. Hộ Sơn Trận 100% ranged projectile / AoE / targeted attack blocking from outside -> inside
//  4. Main Gate alarm -> Founder Class skill counter-attack (0 NaN) -> Core Disciple Hidden Sanctum hiding
//  5. Anti-exploit guards: 650px leash from Gate, 0 EXP/Gold/Loot on kill, 8 new PNG sprites verified

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SECT_DISCIPLES_300,
  SECT_SPECIALTY_KEYS,
  SECT_FACILITIES,
  SECT_OFFICE_ROLES,
  pickUnusedDiscipleTemplate,
} from '../js/data/sectDisciples300.js';
import {
  SECT_DEFENSE_LEASH_RADIUS,
  isBlockedBySectBarrier,
  interceptProjectileBySectBarriers,
  computeFacilityProduction,
  triggerSectDefenseAlarm,
  ensureLivingNpcsForSect,
  getLivingNpcsForSect,
  getSectAlarmState,
  castDefenderFounderSkill,
  damageLivingSectNpc,
  updateSectLivingAI,
  resolveFounderFaction,
  resetLivingSectRuntime,
} from '../js/systems/sectLivingAI.js';
import {
  setOpenWorldSectsForTest,
  clearOpenWorldSectsCache,
  tryDamageSectGates,
  getOpenWorldSectById,
} from '../js/systems/openWorldSect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function test300UniqueTemplates() {
  assert.equal(SECT_DISCIPLES_300.length, 300, 'Must have exactly 300 disciple templates');
  const ids = new Set();
  const names = new Set();
  const sigs = new Set();
  const specCounts = Object.fromEntries(SECT_SPECIALTY_KEYS.map((k) => [k, 0]));

  for (let i = 0; i < SECT_DISCIPLES_300.length; i++) {
    const t = SECT_DISCIPLES_300[i];
    assert.equal(t.id, `disciple_tpl_${String(i + 1).padStart(3, '0')}`);
    assert(!ids.has(t.id), `Duplicate id: ${t.id}`);
    assert(!names.has(t.name), `Duplicate name: ${t.name}`);
    assert(!sigs.has(t.visualSignature), `Duplicate visualSignature: ${t.visualSignature}`);
    ids.add(t.id);
    names.add(t.name);
    sigs.add(t.visualSignature);
    assert(t.specialty in specCounts, `Invalid specialty: ${t.specialty}`);
    specCounts[t.specialty]++;
    assert(Array.isArray(t.ambientLines) && t.ambientLines.length >= 2, `Missing ambient lines on ${t.id}`);
  }
  for (const k of SECT_SPECIALTY_KEYS) {
    assert(specCounts[k] >= 30, `Specialty ${k} has too few templates: ${specCounts[k]}`);
  }

  // Test unique picking never duplicates existing templates
  const picked = [];
  for (let i = 0; i < 40; i++) {
    const tpl = pickUnusedDiscipleTemplate(picked.map((p) => ({ templateId: p.id })));
    assert(!picked.some((p) => p.id === tpl.id), 'pickUnusedDiscipleTemplate returned duplicate!');
    picked.push(tpl);
  }
}

function testFacilitiesAnd9Offices() {
  const requiredFacs = ['herb_garden', 'alchemy_furnace', 'blacksmith_forge', 'fishing_pond', 'beast_ranch', 'training_ground'];
  for (const fk of requiredFacs) {
    assert(SECT_FACILITIES.some((f) => f.key === fk), `Missing required facility: ${fk}`);
  }
  assert(SECT_FACILITIES.length >= 9, 'Expected 9 sect facilities');
  assert.equal(SECT_OFFICE_ROLES.length, 9, 'Expected exactly 9 Elder/Instructor office roles');
  const inst = SECT_OFFICE_ROLES.find((r) => r.id === 'instructor');
  assert.equal(inst.maxSlots, 3, 'Instructor office must allow 3 slots');

  // Verify +50% specialty match bonus on Server Clock harvest
  const nowMs = Date.now();
  const oneHourAgo = new Date(nowMs - 3600_000).toISOString();
  const baseSect = {
    id: 'sect_prod_test',
    facilities: { herb_garden: { level: 2, last_harvest_at: oneHourAgo } },
    npc_disciples: [
      { id: 'd1', templateId: 'disciple_tpl_001', name: 'A', rank: 'elder', officeRole: 'elder_herb', specialty: 'forge' },
    ],
  };
  const unmatched = computeFacilityProduction(baseSect, 'herb_garden', nowMs);
  assert.equal(unmatched.specialtyMatched, false);

  baseSect.npc_disciples[0].specialty = 'herb';
  const matched = computeFacilityProduction(baseSect, 'herb_garden', nowMs);
  assert.equal(matched.specialtyMatched, true);
  assert(matched.mult >= unmatched.mult * 1.49, `Expected +50% specialty bonus (${unmatched.mult} -> ${matched.mult})`);
  assert(matched.amount > unmatched.amount, 'Matched specialty Elder must yield strictly more harvest');
}

function testHoSonTranBlocks100PercentRanged() {
  const sect = {
    id: 'sect_barrier_1',
    sect_name: 'Thanh Vân Sơn Môn',
    leader_user_id: 'leader_1',
    center_x: 6000,
    center_y: 6000,
    radius: 1400,
    compound_w: 2800,
    compound_h: 2800,
    gate_hp: 5000,
    gate_max_hp: 5000,
    member_ids: ['leader_1'],
  };
  // Outside attacker (South of gate: y = 7520) -> Inside target (center: y = 6000)
  const outAttacker = { x: 6000, y: 7520 };
  const inTarget = { x: 6000, y: 6000 };
  assert.equal(isBlockedBySectBarrier(outAttacker, inTarget, sect), true, 'Intact barrier must block outside->inside AoE/targeted attack');

  // Projectile crossing from outside into inside -> 100% destroyed!
  const G = { FX: [] };
  const proj = { x: 6000, y: 7350, originX: 6000, originY: 7550, life: 1.5, d: 200 };
  const intercepted = interceptProjectileBySectBarriers(G, proj, 6000, 7450, [sect]);
  assert.equal(intercepted, true, 'Projectile crossing barrier must be intercepted');
  assert.equal(proj.life, 0, 'Intercepted projectile must have life = 0');

  // Even when gate_hp === 0, shooting diagonally through intact West wall is STILL blocked!
  const brokenGateSect = { ...sect, gate_hp: 0 };
  assert.equal(isBlockedBySectBarrier({ x: 4400, y: 6000 }, { x: 5200, y: 6000 }, brokenGateSect), true, 'Intact West wall must still block diagonal/wall shots');
  // Walking inside through broken gate -> Inside attacker vs Inside target is ALLOWED!
  assert.equal(isBlockedBySectBarrier({ x: 6000, y: 7100 }, { x: 6000, y: 6600 }, brokenGateSect), false, 'Inside->Inside fight must be allowed');
}

function testGateAlarmFounderClassSkillsAndCoreHiding() {
  clearOpenWorldSectsCache();
  resetLivingSectRuntime();

  const sect = {
    id: 'sect_def_1',
    sect_name: 'Nho Gia Thư Viện',
    leader_user_id: 'leader_nho',
    leader_name: 'Khổng Phu Tử',
    zone_id: '0',
    center_x: 8000,
    center_y: 8000,
    radius: 1400,
    compound_w: 2800,
    compound_h: 2800,
    gate_hp: 5000,
    gate_max_hp: 5000,
    founder_class_id: 'nhogia',
    member_ids: ['leader_nho'],
    shield_until: null, // shield expired -> attackable
    npc_disciples: [
      { id: 'd_outer', templateId: 'disciple_tpl_001', name: 'Ngoại Môn A', rank: 'outer', officeRole: null, specialty: 'herb', level: 15, loyalty: 70, contribution: 100, assignedZone: 'herb_garden' },
      { id: 'd_elder', templateId: 'disciple_tpl_010', name: 'Trưởng Lão Hộ Pháp', rank: 'elder', officeRole: 'elder_guardian', specialty: 'combat', level: 30, loyalty: 95, contribution: 900, assignedZone: 'guardian_tower' },
      { id: 'd_core',  templateId: 'disciple_tpl_020', name: 'Nòng Cốt Tinh Hoa', rank: 'core', officeRole: null, specialty: 'alchemy', level: 28, loyalty: 90, contribution: 1200, assignedZone: 'alchemy_furnace' },
    ],
  };
  setOpenWorldSectsForTest([sect]);
  const liveSect = getOpenWorldSectById('sect_def_1');
  const gateY = liveSect.center_y + liveSect.compound_h / 2;

  const G = {
    user: { id: 'attacker_99' },
    P: { name: 'Kẻ Công Thành', x: 8000, y: gateY + 30, hp: 5000, mhp: 5000 },
    FX: [],
    worldClock: { hour: 12 },
    say: () => {},
    hurtPlayer: (dmg) => { G.P.hp -= dmg; },
  };

  // 1. Outsider attacking Core Disciple from outside -> BLOCKED by Hộ Sơn Trận!
  const npcsBefore = ensureLivingNpcsForSect(liveSect);
  const coreNpc = npcsBefore.find((n) => n.id === 'd_core');
  const outerNpc = npcsBefore.find((n) => n.id === 'd_outer');
  const elderNpc = npcsBefore.find((n) => n.id === 'd_elder');
  const blockedRes = damageLivingSectNpc(G, liveSect, outerNpc, 300, { x: 8000, y: gateY + 180 });
  assert.equal(blockedRes.hit, false);
  assert.equal(blockedRes.dmg, 0);
  assert.equal(blockedRes.reason, 'BLOCKED_BY_BARRIER');

  // 2. Hit Main Gate -> HP drops + Alarm activates!
  const hits = tryDamageSectGates(G, 8000, gateY, 80, 400);
  assert.equal(hits, 1, 'Main Gate must take damage from outsider at gate');
  assert(liveSect.gate_hp < 5000, 'Gate HP must decrease');
  const alarm = getSectAlarmState(liveSect.id);
  assert.equal(alarm.active, true, 'Defense alarm must activate immediately');

  // 3. Core Disciple automatically hides (`state === 'hidden'`) & is 100% immune to damage!
  assert.equal(coreNpc.state, 'hidden', 'Core Disciple must switch to hidden state on alarm');
  const hidDmg = damageLivingSectNpc(G, liveSect, coreNpc, 500, { x: coreNpc.x, y: coreNpc.y });
  assert.equal(hidDmg.hit, false);
  assert.equal(hidDmg.reason, 'HIDDEN_IN_SANCTUM');

  // 4. Outer & Elder mobilize (`defending`) & cast skills matching founder_class_id (`nhogia`) with 0 NaN!
  assert.equal(outerNpc.state, 'defending');
  assert.equal(elderNpc.state, 'defending');
  const expectedFac = resolveFounderFaction('nhogia');
  const validIds = new Set(expectedFac.sk.map((s) => s.id));
  for (let i = 0; i < 15; i++) {
    const c1 = castDefenderFounderSkill(G, liveSect, outerNpc, G.P);
    const c2 = castDefenderFounderSkill(G, liveSect, elderNpc, G.P);
    assert(Number.isFinite(c1.dmg) && c1.dmg >= 1, 'Outer cast damage must be finite >= 1 (0 NaN)');
    assert(Number.isFinite(c2.dmg) && c2.dmg >= 1, 'Elder cast damage must be finite >= 1 (0 NaN)');
    assert(validIds.has(c1.skillId), `Outer skill ${c1.skillId} must belong to founder class ${expectedFac.id}`);
    assert(validIds.has(c2.skillId), `Elder skill ${c2.skillId} must belong to founder class ${expectedFac.id}`);
  }

  // 5. Anti-kite leash check: move enemy 1300px away from gate -> defenders NEVER pass 650px leash!
  G.P.y = gateY + 1300;
  outerNpc.x = 8000;
  outerNpc.y = gateY + 600;
  for (let step = 0; step < 30; step++) {
    updateSectLivingAI(G, 0.1, [liveSect], () => false);
  }
  const distFromGate = Math.hypot(outerNpc.x - 8000, outerNpc.y - (gateY - 18));
  assert(distFromGate <= SECT_DEFENSE_LEASH_RADIUS + 5, `Defender broke 650px leash: ${distFromGate}`);

  // 6. Anti-farm check: defeating a defending NPC drops strictly 0 EXP / 0 Gold / 0 Loot!
  outerNpc.hp = 10;
  const killRes = damageLivingSectNpc(G, liveSect, outerNpc, 999, { x: outerNpc.x, y: outerNpc.y });
  assert.equal(killRes.defeated, true);
  assert.equal(killRes.expDropped, 0);
  assert.equal(killRes.goldDropped, 0);
  assert.deepEqual(killRes.lootDropped, []);
}

function test8NewSpritesRegisteredAndExist() {
  const newKeys = [
    'sect_herb_garden', 'sect_alchemy_furnace', 'sect_blacksmith_forge', 'sect_fishing_pond',
    'sect_beast_ranch', 'sect_training_ground', 'sect_enforcement_hall', 'sect_hidden_sanctum',
  ];
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js', 'core', 'assetLoader.js'), 'utf8');
  for (const k of newKeys) {
    assert(loaderSrc.includes(`'${k}'`), `Missing ${k} in js/core/assetLoader.js`);
    const abs = path.join(ROOT, 'assets', 'sprites', `${k}.png`);
    assert(fs.existsSync(abs), `Missing PNG file: ${abs}`);
    assert(fs.statSync(abs).size > 500, `PNG too small / corrupt: ${abs}`);
  }
}

test300UniqueTemplates();
testFacilitiesAnd9Offices();
testHoSonTranBlocks100PercentRanged();
testGateAlarmFounderClassSkillsAndCoreHiding();
test8NewSpritesRegisteredAndExist();

console.log(JSON.stringify({
  ok: true,
  templates: SECT_DISCIPLES_300.length,
  facilities: SECT_FACILITIES.length,
  offices: SECT_OFFICE_ROLES.length,
  barrierBlocked100Pct: true,
  founderClassDefenseVerified: true,
  coreHidingVerified: true,
  spritesVerified: 8,
}));
