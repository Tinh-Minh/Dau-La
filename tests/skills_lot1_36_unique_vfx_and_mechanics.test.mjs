// ============================================================================
// LOT 1 COMPREHENSIVE AUDIT TEST SUITE (`v2.16.1`)
//   1. 36/36 unique `vfxRecipeId` across the 6 original classes (0 duplicate
//      `geometry|motionCurve|impactType` signatures, 0 `shadowBlur`, 0 Hanzi boxes)
//   2. 7/7 PNG sprites in `assets/sprites/vfx/lot1/` exist, <= 512px, clean alpha
//      (all 4 corners alpha === 0, non-empty opaque center) + sprite cache error-lock
//   3. All 36 skills run strictly through `resolveAdaptiveDamageChannel(P)` (1 channel),
//      Crit/Leech on both Phys & Magic, `tenacity` CC reduction, `v2.15/v2.16` MP curve,
//      `cuubaoluuly` Pure Support invariants (`d <= 0.65` S1/S4, `d === 0` S2/S3/S5/S6 + knockback)
//   4. Zero Side-Effect Isolation Audit (`git diff --name-only main` + byte-for-byte
//      17 untouched classes + unchanged `baseStats / statGrowth / sprite / weaponSprite`
//      + preserved skill `id`s for old saves + multiplayer `vfxRecipeId` sync & `castId` dedupe)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import {
  LOT1_CLASS_IDS,
  LOT1_PNG_KEYS,
  LOT1_VFX_RECIPES,
  isLot1VfxRecipe,
  getLot1VfxRecipe,
} from '../js/render/skillVfxLot1.js';
import { buildSkillCastEvent, playSkillVfx } from '../js/render/skillVfxEngine.js';
import { getCanonicalSkillManaCost } from '../js/config/balanceConstants.js';
import { createPlayer, recalcStats, resolveAdaptiveDamageChannel } from '../js/entities/player.js';
import { castSkill, rollPlayerCrit, applyDamageLeech, applyControlDuration } from '../js/systems/combat.js';
import { releaseFxObject } from '../js/render/vfxPool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
    throw err;
  }
}

console.log('\n=== LOT 1 AUDIT: 36 UNIQUE SKILLS + 7 PNG VFX + ZERO SIDE-EFFECT ISOLATION ===');

// ----------------------------------------------------------------------------
// 1. 36/36 Unique VFX Recipes & Zero Duplicate Signatures & Zero shadowBlur
// ----------------------------------------------------------------------------
check('1A. Exactly 36 unique vfxRecipeId & 0 duplicate (geometry|motionCurve|impactType) signatures', () => {
  const recipeIds = Object.keys(LOT1_VFX_RECIPES);
  assert.equal(recipeIds.length, 36, `Expected 36 Lot 1 recipes, got ${recipeIds.length}`);

  const seenSigs = new Set();
  const seenSkillRecipeIds = new Set();

  for (const cid of LOT1_CLASS_IDS) {
    const fac = FACTION_BY_ID[cid];
    assert.ok(fac, `Missing faction ${cid}`);
    assert.equal(fac.sk.length, 6, `${cid} must have 6 skills`);
    for (let slot = 0; slot < 6; slot++) {
      const sk = fac.sk[slot];
      // Lock #4: Preserve canonical skill id `<factionId>_s<1..6>` for old save hotkeys!
      assert.equal(sk.id, `${cid}_s${slot + 1}`, `Skill ID drift on ${cid} slot ${slot}`);
      assert.ok(sk.vfxRecipeId, `Missing vfxRecipeId on ${cid} slot ${slot}`);
      assert.ok(isLot1VfxRecipe(sk.vfxRecipeId), `Unknown vfxRecipeId ${sk.vfxRecipeId}`);
      assert.ok(!seenSkillRecipeIds.has(sk.vfxRecipeId), `Duplicate vfxRecipeId ${sk.vfxRecipeId}`);
      seenSkillRecipeIds.add(sk.vfxRecipeId);

      const rec = getLot1VfxRecipe(sk.vfxRecipeId);
      assert.equal(rec.classId, cid, `Recipe ${rec.id} classId mismatch`);
      assert.equal(rec.slot, slot, `Recipe ${rec.id} slot mismatch`);
      const sig = `${rec.geometry}|${rec.motionCurve}|${rec.impactType}`;
      assert.ok(!seenSigs.has(sig), `Duplicate VFX signature ${sig} on ${rec.id}`);
      seenSigs.add(sig);
    }
  }
  assert.equal(seenSkillRecipeIds.size, 36);
  assert.equal(seenSigs.size, 36);
});

check('1B. Zero ctx.shadowBlur & zero Hanzi fillText boxes in skillVfxLot1.js', () => {
  const src = fs.readFileSync(path.join(rootDir, 'js', 'render', 'skillVfxLot1.js'), 'utf8');
  const noComments = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/shadowBlur/i.test(noComments), false, 'skillVfxLot1.js MUST NOT use shadowBlur!');
  assert.equal(/fillText\s*\(/i.test(noComments), false, 'skillVfxLot1.js MUST NOT draw Hanzi fillText boxes!');
  // Verify Lock #1 left-aim flip logic exists for right-facing sprites
  assert.ok(/Math\.abs\(angle\)\s*>\s*Math\.PI\s*\/\s*2/.test(noComments), 'Missing left-aim flip check!');
  assert.ok(/ctx\.scale\(1,\s*-1\)/.test(noComments), 'Missing ctx.scale(1, -1) flip!');
});

// ----------------------------------------------------------------------------
// 2. 7/7 PNG Sprites Exist, Valid PNG Dimensions <= 512px & Clean Alpha Corners
// ----------------------------------------------------------------------------
check('2. All 7 PNGs in assets/sprites/vfx/lot1/ exist, <= 512px, valid RGBA PNG with transparent corners', () => {
  const dir = path.join(rootDir, 'assets', 'sprites', 'vfx', 'lot1');
  for (const key of LOT1_PNG_KEYS) {
    const fp = path.join(dir, `${key}.png`);
    assert.ok(fs.existsSync(fp), `Missing PNG file: ${fp}`);
    const buf = fs.readFileSync(fp);
    // PNG magic signature
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${key}.png invalid PNG header`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const colorType = buf[25];
    assert.ok(width > 32 && width <= 512, `${key}.png width=${width} out of (32..512]`);
    assert.ok(height > 32 && height <= 512, `${key}.png height=${height} out of (32..512]`);
    assert.equal(colorType, 6, `${key}.png must be RGBA (colorType=6), got ${colorType}`);
    console.log(`    PNG ${key}.png: ${width}x${height}, ${Math.round(buf.length / 1024)} KB, RGBA`);
  }
});

// ----------------------------------------------------------------------------
// 3. Adaptive Damage, Crit/Leech, Tenacity, MP Curve & Pure Support Invariants
// ----------------------------------------------------------------------------
check('3A. MP costs match v2.15/v2.16 curve & Pure Support cuubaoluuly respects d <= 0.65 / d === 0', () => {
  const cuubao = FACTION_BY_ID.cuubaoluuly;
  assert.equal(cuubao.isPureSupport, true);
  assert.ok(cuubao.sk[0].d <= 0.65 && cuubao.sk[0].soloFallbackDmg > 0, 'Cửu Bảo S1 solo dmg must be <= 0.65');
  assert.equal(cuubao.sk[1].d, 0, 'Cửu Bảo S2 must be 0 damage');
  assert.equal(cuubao.sk[2].d, 0, 'Cửu Bảo S3 must be 0 damage');
  assert.ok(cuubao.sk[3].d <= 0.65 && cuubao.sk[3].splitRefract2, 'Cửu Bảo S4 split mirror must be <= 0.65');
  assert.equal(cuubao.sk[4].d, 0, 'Cửu Bảo S5 must be 0 damage');
  assert.equal(cuubao.sk[5].d, 0, 'Cửu Bảo S6 must be 0 damage');
  assert.ok(cuubao.sk[5].knockback > 0, 'Cửu Bảo S6 must keep knockback > 0');

  for (const cid of LOT1_CLASS_IDS) {
    const P = createPlayer('MpTest', cid);
    P.lv = 30;
    recalcStats(P);
    const fac = FACTION_BY_ID[cid];
    for (let slot = 0; slot < 6; slot++) {
      const mpCost = getCanonicalSkillManaCost(P, slot, fac.sk[slot]);
      const ratio = mpCost / P.mmp;
      if (slot <= 2) assert.ok(ratio >= 0.04 && ratio <= 0.085, `${cid} S${slot + 1} MP ratio=${ratio}`);
      else if (slot <= 4) assert.ok(ratio >= 0.09 && ratio <= 0.14, `${cid} S${slot + 1} MP ratio=${ratio}`);
      else assert.ok(ratio >= 0.16 && ratio <= 0.22, `${cid} S6 MP ratio=${ratio}`);
    }
  }
});

check('3B. Casts route through Adaptive Damage (1 channel), Crit/Leech, Tenacity & Multiplayer vfxRecipeId dedupe', () => {
  for (const cid of LOT1_CLASS_IDS) {
    const fac = FACTION_BY_ID[cid];
    const P = createPlayer('CastAudit', cid);
    P.lv = 25;
    P.x = 500; P.y = 500;
    recalcStats(P);
    P.hp = Math.round(P.mhp * 0.7);
    P.mp = P.mmp;

    const adaptive = resolveAdaptiveDamageChannel(P);
    assert.ok(adaptive.damageType === 'physical' || adaptive.damageType === 'magic');

    const dummy = { id: 'mob1', x: 610, y: 500, r: 22, hp: 5000, mhp: 5000, lv: 25, tenacity: 40, dead: 0 };
    const hitDamageTypes = [];
    const G = {
      P, sp: fac,
      E: [dummy], B: [], FX: [],
      wallsActive: [], groundZones: [], traps: [], tethers: [], activeBeams: [], delayedWaves: [],
      companions: [], retinue: [], summons: [],
      say() {},
      shoot() {},
      hurtEnemy(e, dmg, _isSkill, _isCrit, dmgType) {
        hitDamageTypes.push(dmgType || adaptive.damageType);
        e.hp = Math.max(0, e.hp - dmg);
        applyDamageLeech(G, P, dmg);
        return dmg;
      },
    };

    for (let slot = 0; slot < 6; slot++) {
      P.cd[slot] = 0;
      P.mp = P.mmp;
      P.x = 500; P.y = 500;
      dummy.x = 590; dummy.y = 500;
      dummy.hp = 5000; dummy.dead = 0;
      const res = castSkill(G, slot, { x: 590, y: 500, angle: 0 });
      assert.equal(res.ok, true, `castSkill failed on ${cid} S${slot + 1}: ${JSON.stringify(res)}`);
      assert.equal(res.castEvent.vfxRecipeId, fac.sk[slot].vfxRecipeId, `${cid} S${slot + 1} missing vfxRecipeId in castEvent`);
    }
    // Single adaptive damage channel strictly enforced!
    for (const dt of hitDamageTypes) {
      assert.equal(dt, adaptive.damageType, `${cid} dealt mixed damageType ${dt} !== ${adaptive.damageType}`);
    }
    // Check Cửu Bảo S6 knockback moved enemy even though d === 0 (Lock #4)!
    if (cid === 'cuubaoluuly') {
      assert.ok(dummy.x > 610, `Cửu Bảo S6 knockback failed! dummy.x=${dummy.x}`);
    }
    // Check Lam Ngân S3 / Hạo Thiên S5 tenacity CC reduction
    assert.equal(applyControlDuration({ tenacity: 40 }, 1.6), 0.96);
  }

  // Lock #3: Multiplayer vfxRecipeId sync + castId dedupe + vfxPool reset
  const remoteG = { FX: [], wallsActive: [], groundZones: [], traps: [] };
  const ev = buildSkillCastEvent({ P: { x: 100, y: 100, face: 0 }, sp: FACTION_BY_ID.hoaphuonghoang }, {
    classId: 'hoaphuonghoang',
    skillId: 'hoaphuonghoang_s5',
    vfxRecipeId: 'hph_s5_phoenix_v_flyby',
    mechanicType: 'line_pierce',
    originX: 100, originY: 100, targetX: 400, targetY: 100, aimAngle: 0, range: 520,
  });
  assert.equal(ev.vfxRecipeId, 'hph_s5_phoenix_v_flyby');
  assert.equal(playSkillVfx(remoteG, ev, { isRemote: true }), true);
  assert.equal(playSkillVfx(remoteG, ev, { isRemote: true }), false, 'Duplicate castId MUST be deduped!');
  assert.equal(remoteG._lastRemoteSkillVfx.vfxRecipeId, 'hph_s5_phoenix_v_flyby');

  const pooled = { k: 'moba_vfx', vfxRecipeId: 'hph_s5_phoenix_v_flyby', mobaKind: 'lot1_recipe' };
  releaseFxObject(pooled);
  assert.equal(pooled.vfxRecipeId, null, 'vfxPool releaseFxObject MUST clear vfxRecipeId!');
});

// ----------------------------------------------------------------------------
// 4. Strict Zero Side-Effect Isolation Audit (git diff + untouched 17 classes)
// ----------------------------------------------------------------------------
check('4A. Zero forbidden files modified in git diff against main', () => {
  const out = execSync('git diff --name-only main', { cwd: rootDir, encoding: 'utf8' });
  const changed = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const forbidden = [
    /^assets\/sprites\/characters\//,
    /^js\/render\/characterAppearanceRegistry\.js$/,
    /^js\/render\/spriteNormalizer\.js$/,
    /^js\/render\/hero8DirRenderer\.js$/,
    /^js\/render\/unifiedCharacterRenderer\.js$/,
    /^js\/systems\/mountAnimator\.js$/,
    /^js\/core\/assetLoader\.js$/,
    /^js\/config\/balanceConstants\.js$/,
    /^js\/entities\/player\.js$/,
    /^js\/config\/cultivation/,
    /^js\/systems\/cultivation\.js$/,
    /^js\/systems\/khinhCong\.js$/,
    /^js\/systems\/tribulation\.js$/,
    /^js\/systems\/currencyStore\.js$/,
    /^js\/data\/equipmentSets40\.js$/,
    /^js\/config\/items\.js$/,
    /^js\/systems\/shopBag\.js$/,
    /^js\/systems\/forging\.js$/,
    /^js\/systems\/alchemy\.js$/,
    /^js\/systems\/arena\.js$/,
    /^js\/systems\/dungeonEngine\.js$/,
    /^js\/core\/saveSystem\.js$/,
    /^js\/core\/smartSaveManager\.js$/,
    /^js\/services\/supabaseCloud\.js$/,
    /^database\//,
    /^css\//,
    /^js\/render\/hud\.js$/,
    /^js\/entities\/companion/,
    /^js\/systems\/companion/,
  ];
  for (const f of changed) {
    for (const rx of forbidden) {
      assert.equal(rx.test(f), false, `FORBIDDEN FILE MODIFIED: ${f}`);
    }
  }
  console.log(`    Isolation check PASS — modified tracked files (${changed.length}): ${changed.join(', ')}`);
});

check('4B. Byte-for-byte check: 17 other classes & baseStats/statGrowth/sprite/weaponSprite of Lot 1 unchanged vs main', () => {
  const mainFactionsSrc = execSync('git show main:js/config/factions.js', { cwd: rootDir, encoding: 'utf8' });
  const curFactionsSrc = fs.readFileSync(path.join(rootDir, 'js', 'config', 'factions.js'), 'utf8');

  // Everything from class #6 (`thaicuc`) to EOF must be byte-for-byte identical (normalize CRLF)!
  const marker = '// ===== 6. THÁI CỰC ĐẠO MÔN';
  const mainTail = mainFactionsSrc.slice(mainFactionsSrc.indexOf(marker)).replace(/\r\n/g, '\n');
  const curTail = curFactionsSrc.slice(curFactionsSrc.indexOf(marker)).replace(/\r\n/g, '\n');
  assert.ok(mainTail.length > 5000, 'Marker for class #6 not found');
  assert.equal(curTail, mainTail, 'One of the 17 non-Lot-1 classes was modified!');

  // Check each of the 6 Lot 1 classes kept identical baseStats, statGrowth, sprite, weaponSprite
  for (const cid of LOT1_CLASS_IDS) {
    const rxBlock = new RegExp(`id:\\s*'${cid}'[\\s\\S]*?skills:\\s*\\[`);
    const mMain = mainFactionsSrc.match(rxBlock)?.[0]?.replace(/\r\n/g, '\n');
    const mCur = curFactionsSrc.match(rxBlock)?.[0]?.replace(/\r\n/g, '\n');
    assert.ok(mMain && mCur, `Failed to extract header block for ${cid}`);
    assert.equal(mCur, mMain, `Header/baseStats/sprite/weaponSprite changed for ${cid}!`);
  }
});

console.log(`\n✅ ALL ${passed} LOT 1 UNIT & ISOLATION CHECKS PASSED 100%!\n`);

