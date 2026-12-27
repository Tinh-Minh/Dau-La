import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import { createPlayer, recalcStats, playerSkillAtk, resolveAdaptiveDamageChannel } from '../js/entities/player.js';
import { getCanonicalSkillManaCost } from '../js/config/balanceConstants.js';
import { LOT1_VFX_RECIPES } from '../js/render/skillVfxLot1.js';
import { LOT2_VFX_RECIPES } from '../js/render/skillVfxLot2.js';
import { LOT3_VFX_RECIPES } from '../js/render/skillVfxLot3.js';
import { LOT4_VFX_RECIPES, LOT4_SPRITE_PATHS, LOT4_CLASS_IDS, LOT4_RIGHT_FACING_PNGS } from '../js/render/skillVfxLot4.js';
import { playSkillVfx, buildSkillCastEvent } from '../js/render/skillVfxEngine.js';
import { acquireFxObject, releaseFxObject } from '../js/render/vfxPool.js';
import { executeMobaSkill, updateMobaMechanics } from '../js/systems/skillMechanicsEngine.js';
import { calcSupportPower } from '../js/systems/supportBuffSystem.js';

const ROOT = process.cwd();

function readPngDims(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', `Invalid PNG header: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25]; // 6 = RGBA
  return { width, height, colorType, bytes: buf.length };
}

console.log('=== LOT 4 (FINAL 5 CLASSES) + GRAND 138/138 SKILLS & 29/29 PNGs AUDIT ===');

// 1. Verify ALL 30 Lot 4 recipes & 7 RGBA PNGs
assert.equal(Object.keys(LOT4_VFX_RECIPES).length, 30, 'LOT4_VFX_RECIPES must have exactly 30 entries');
assert.equal(Object.keys(LOT4_SPRITE_PATHS).length, 7, 'LOT4_SPRITE_PATHS must have exactly 7 PNGs');
for (const k of ['long_toc_chan_long', 'thien_co_la_ban', 'duoc_vuong_ho_lo']) {
  assert.ok(LOT4_RIGHT_FACING_PNGS.has(k), `${k} must be registered in LOT4_RIGHT_FACING_PNGS for left-flip`);
}

for (const [key, rel] of Object.entries(LOT4_SPRITE_PATHS)) {
  const abs = path.join(ROOT, rel);
  assert.ok(fs.existsSync(abs), `Missing Lot 4 PNG: ${rel}`);
  const info = readPngDims(abs);
  assert.equal(info.colorType, 6, `${rel} must be RGBA PNG (colorType=6)`);
  assert.ok(info.width <= 512 && info.height <= 512, `${rel} dimensions ${info.width}x${info.height} must be <= 512px`);
}
console.log('1) 30/30 Lot 4 recipes + 7/7 Lot 4 RGBA PNGs (<=512px) + 3 left-flip locks — OK');

// 2. GRAND AUDIT: ALL 23/23 CLASSES · 138/138 UNIQUE RECIPES · 138/138 UNIQUE SIGNATURES · 29/29 PNGs · 0 shadowBlur!
assert.equal(FACTIONS.length, 23, `Expected 23 classes, got ${FACTIONS.length}`);
const ALL_RECIPES = {
  ...LOT1_VFX_RECIPES,
  ...LOT2_VFX_RECIPES,
  ...LOT3_VFX_RECIPES,
  ...LOT4_VFX_RECIPES,
};
assert.equal(Object.keys(ALL_RECIPES).length, 138, `Grand total recipes must be 138, got ${Object.keys(ALL_RECIPES).length}`);

const seenRecipeIds = new Set();
const seenSignatures = new Set();
for (const fac of FACTIONS) {
  assert.equal(fac.sk.length, 6, `${fac.id} must have 6 skills`);
  fac.sk.forEach((sk, idx) => {
    assert.equal(sk.id, `${fac.id}_s${idx + 1}`, `Canonical skill ID preserved: ${sk.id}`);
    assert.ok(sk.vfxRecipeId, `${fac.id} S${idx + 1} missing vfxRecipeId`);
    assert.ok(!seenRecipeIds.has(sk.vfxRecipeId), `Duplicate vfxRecipeId: ${sk.vfxRecipeId}`);
    seenRecipeIds.add(sk.vfxRecipeId);
    const rec = ALL_RECIPES[sk.vfxRecipeId];
    assert.ok(rec, `Recipe missing in registry: ${sk.vfxRecipeId}`);
    assert.equal(rec.classId, fac.id, `Recipe classId mismatch for ${sk.vfxRecipeId}`);
    const sig = `${rec.geometry}|${rec.motionCurve}|${rec.impactType}`;
    assert.ok(!seenSignatures.has(sig), `Duplicate signature across 138 skills: ${sk.vfxRecipeId} -> ${sig}`);
    seenSignatures.add(sig);
  });
}
assert.equal(seenRecipeIds.size, 138, '138/138 unique vfxRecipeId across all 23 classes');
assert.equal(seenSignatures.size, 138, '138/138 unique geometry|motionCurve|impactType across all 23 classes');

// Zero ctx.shadowBlur usage across ALL 4 Lot VFX renderers (strip comments first!)
for (const lotFile of ['js/render/skillVfxLot1.js', 'js/render/skillVfxLot2.js', 'js/render/skillVfxLot3.js', 'js/render/skillVfxLot4.js']) {
  const src = fs.readFileSync(path.join(ROOT, lotFile), 'utf8').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.shadowBlur\b/.test(src), `Forbidden shadowBlur usage found in ${lotFile}`);
  assert.ok(!/\.fillText\s*\(/.test(src), `Forbidden fillText usage found in ${lotFile}`);
}
// All 29/29 VFX PNGs exist & valid RGBA <= 512px (lot1: 7, lot2: 7, lot3: 8, lot4: 7)
const lotPngCounts = { lot1: 7, lot2: 7, lot3: 8, lot4: 7 };
let totalPngs = 0;
for (const [lotDir, expectedCnt] of Object.entries(lotPngCounts)) {
  const dirAbs = path.join(ROOT, 'assets', 'sprites', 'vfx', lotDir);
  const files = fs.readdirSync(dirAbs).filter((fn) => fn.endsWith('.png'));
  assert.equal(files.length, expectedCnt, `Expected ${expectedCnt} PNGs in assets/sprites/vfx/${lotDir}, got ${files.length}`);
  for (const fn of files) {
    const abs = path.join(dirAbs, fn);
    const info = readPngDims(abs);
    assert.equal(info.colorType, 6, `${lotDir}/${fn} must be RGBA`);
    assert.ok(info.width <= 512 && info.height <= 512, `${lotDir}/${fn} must be <= 512px`);
    totalPngs++;
  }
}
assert.equal(totalPngs, 29, `Expected 29 total VFX PNGs (7+7+8+7), got ${totalPngs}`);
console.log('2) GRAND AUDIT PASS: 23/23 classes · 138/138 unique recipes & signatures · 29/29 RGBA PNGs · 0 shadowBlur / 0 fillText — OK');

// 3. Verify vfxPool reset + castId dedupe + Remote visual-only isolation
const pooled = acquireFxObject({ k: 'moba_vfx', vfxRecipeId: 'lt_s6_oriental_dragon_spiral_dive', x: 10, y: 10, _pooled: true });
releaseFxObject(pooled);
const reused = acquireFxObject({ k: 'r', x: 20, y: 20, _pooled: true });
assert.equal(reused.vfxRecipeId ?? null, null, 'vfxPool must reset vfxRecipeId on reuse');

const G_rem = { FX: [], groundZones: [], traps: [], summons: [], tethers: [], wallsActive: [], boomerangs: [], P: { x: 400, y: 400, face: 0 }, sp: FACTION_BY_ID.hondon };
const ev = buildSkillCastEvent(G_rem, { classId: 'hondon', skillId: 'hondon_s4', vfxRecipeId: 'hd_s4_reverse_hourglass_field', mechanicType: 'ground_zone', originX: 400, originY: 400, targetX: 520, targetY: 400, radius: 195 });
assert.equal(playSkillVfx(G_rem, ev, { isRemote: true }), true, 'Remote Lot 4 VFX plays once');
assert.equal(playSkillVfx(G_rem, ev, { isRemote: true }), false, 'Duplicate castId strictly blocked');
assert.equal(G_rem.groundZones.length, 1, 'Remote spawns visualOnly groundZone');
assert.equal(G_rem.groundZones[0].visualOnly, true, 'Remote groundZone strictly visualOnly');
console.log('3) vfxPool reset + castId dedupe + isRemote visualOnly isolation — OK');

// 4. Verify Adaptive 1-Channel Damage (especially hondon!), MP costs, Tenacity, & DuocVuong Solo+Ally
for (const cid of LOT4_CLASS_IDS) {
  const f = FACTION_BY_ID[cid];
  const P = createPlayer(`Tester_${cid}`, cid);
  P.lv = 35;
  recalcStats(P, f);
  P.hp = Math.round(P.mhp * 0.55);
  P.mp = P.mmp;
  P.x = 500; P.y = 500;

  // Verify Adaptive Damage returns STRICTLY 1 channel (physical OR magic, never both)
  const ch = resolveAdaptiveDamageChannel(P);
  assert.ok(ch.damageType === 'physical' || ch.damageType === 'magic', `${cid} adaptive channel must be single physical or magic`);
  assert.ok(Number.isFinite(ch.attackPower) && ch.attackPower > 0, `${cid} adaptive attackPower finite > 0`);

  // Verify v2.15-v2.16 MP cost envelope per slot
  for (let slot = 0; slot < 6; slot++) {
    const mpCost = getCanonicalSkillManaCost(P, slot, f.sk[slot]);
    const pct = mpCost / P.mmp;
    if (slot <= 2) assert.ok(pct >= 0.04 && pct <= 0.09, `${cid} S${slot + 1} MP%=${(pct * 100).toFixed(1)}% expected 5-7%`);
    else if (slot <= 4) assert.ok(pct >= 0.09 && pct <= 0.14, `${cid} S${slot + 1} MP%=${(pct * 100).toFixed(1)}% expected 10-12%`);
    else assert.ok(pct >= 0.17 && pct <= 0.22, `${cid} S6 MP%=${(pct * 100).toFixed(1)}% expected ~19%`);
  }

  // Execute all 6 skills cleanly without crash/NaN
  const enemy = { id: 'mob1', x: 560, y: 500, hp: 50000, mhp: 50000, r: 22, dead: false, tenacity: 40 };
  const G = {
    P, sp: f, E: [enemy], FX: [], groundZones: [], traps: [], summons: [], tethers: [], wallsActive: [], boomerangs: [], hooks: [], activeBeams: [], delayedWaves: [],
    hurtEnemy: (e, dmg) => { assert.ok(Number.isFinite(dmg) && dmg >= 0); e.hp -= dmg; return dmg; },
    shoot: () => {},
  };
  for (let slot = 0; slot < 6; slot++) {
    const sk = f.sk[slot];
    const castEvent = buildSkillCastEvent(G, { classId: cid, skillId: sk.id, vfxRecipeId: sk.vfxRecipeId, mechanicType: sk.mechanic, originX: P.x, originY: P.y, targetX: enemy.x, targetY: enemy.y, range: sk.range || 240, radius: sk.aoeRadius || 160 });
    const ok = executeMobaSkill(G, sk, slot, { x: enemy.x, y: enemy.y, angle: 0 }, {
      E: G.E, A: playerSkillAtk(P), skillPower: sk.d, pMult: 1, supportPower: calcSupportPower(P, f),
      c: f.c, c2: '#ffffff', glyph: f.visualSignature.glyph, skillRange: sk.range || 240,
      castEvent,
      applyHitExtras: (e, dmg) => G.hurtEnemy(e, dmg),
      applyLifeStealTotal: () => {},
      sanitizeDamage: (v, m = 1) => Math.max(m, Math.round(v)),
    });
    assert.equal(ok, true, `${cid} S${slot + 1} (${sk.vfxRecipeId}) must execute cleanly`);
  }

  if (cid === 'cothuvien') {
    assert.ok(enemy.silenced > 0 && enemy.silenced < 2.0, `Cổ Thư Viện silence with 40% tenacity must scale down cleanly (got ${enemy.silenced})`);
  }
  if (cid === 'duocvuong') {
    assert.ok(P.hp > Math.round(P.mhp * 0.55), 'Dược Vương solo heals self cleanly across S2/S3/S4/S6');
    assert.ok(G.groundZones.some((z) => z.vfxRecipeId === 'dv_s4_tripod_furnace_warmth' && z.allyHealPerTick > 0 && z.allyMpPerTick > 0), 'Dược Vương S4 Đan Lư zone restores BOTH HP and MP');
  }

  // Runtime hygiene: map change cleans up all persistent entities!
  updateMobaMechanics(G, 0.05);
  G.dungeon = { id: 'test_dng', w: 1200, h: 900 };
  updateMobaMechanics(G, 0.05);
  assert.equal(G.groundZones.length, 0, `${cid} groundZones cleared on map change`);
  assert.equal(G.traps.length, 0, `${cid} traps cleared on map change`);
  assert.equal(G.tethers.length, 0, `${cid} tethers cleared on map change`);
  assert.equal(G.boomerangs.length, 0, `${cid} boomerangs cleared on map change`);
}
console.log('4) All 5 Lot 4 classes: Adaptive 1-channel damage, MP envelope, Tenacity, DuocVuong solo+furnace HP/MP, map-change cleanup — OK');

// 5. STRICT ISOLATION AUDIT vs `main` (skip only if already merged on main)
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
if (branch !== 'main') {
  const diffFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
  const forbidden = [
    /^assets\/sprites\/characters\//,
    /^assets\/sprites\/vfx\/lot[123]\//,
    /^js\/render\/skillVfxLot[123]\.js$/,
    /^js\/render\/(characterAppearanceRegistry|spriteNormalizer|hero8DirRenderer|unifiedCharacterRenderer|mountAnimator|assetLoader|hud)\.js$/,
    /^js\/config\/(balanceConstants|equipmentSets40|items)\.js$/,
    /^js\/entities\/player\.js$/,
    /^js\/systems\/(cultivation|khinhCong|tribulation|currencyStore|shopBag|forging|alchemy|arena|dungeonEngine|saveSystem|smartSaveManager|companion)/,
    /^js\/services\/supabaseCloud\.js$/,
    /^database\//,
    /^css\//,
  ];
  for (const df of diffFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(df), `FORBIDDEN FILE MODIFIED vs main: ${df}`);
    }
  }
  // Verify 18 Lot 1-3 classes in js/config/factions.js are BYTE-FOR-BYTE identical vs main!
  const mainFac = execSync('git show main:js/config/factions.js', { cwd: ROOT, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const curFac = fs.readFileSync(path.join(ROOT, 'js/config/factions.js'), 'utf8').replace(/\r\n/g, '\n');
  const marker = '// ===== 18. LONG TỘC HUYẾT MẠCH';
  assert.equal(curFac.slice(0, curFac.indexOf(marker)), mainFac.slice(0, mainFac.indexOf(marker)), 'All 18 Lot 1-3 classes in factions.js MUST stay byte-for-byte identical vs main!');
  console.log(`5) Strict isolation verified on branch ${branch} (${diffFiles.length} allowed files, 18 Lot 1-3 classes byte-for-byte identical) — OK`);
} else {
  console.log('5) Running on main (post-merge) — isolation check skipped cleanly');
}

console.log('✅ PASS 100% — LOT 4 + GRAND 23/23 CLASSES · 138/138 UNIQUE SKILLS · 29/29 VFX PNGs VERIFIED!');
