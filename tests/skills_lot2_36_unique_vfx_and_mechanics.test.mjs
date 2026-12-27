// ============================================================================
// LOT 2 SKILLS OVERHAUL — UNIT, 72/72 UNIQUENESS, MECHANICS, PNG & ISOLATION AUDIT
//   1. 36/36 unique `vfxRecipeId` for Lot 2 + 72/72 ZERO duplicate `geometry|motionCurve|impactType` across Lot 1 + Lot 2
//   2. ZERO `ctx.shadowBlur`, ZERO `fillText`, ZERO Hanzi `毒` boxes in `skillVfxLot2.js`
//   3. 7/7 PNGs in `assets/sprites/vfx/lot2/` exist, RGBA valid, <= 512px, 4/4 corners alpha === 0, non-solid
//   4. All 36 skills use `resolveAdaptiveDamageChannel(P)` (1 single channel), Crit + Leech on both Phys & Magic,
//      canonical v2.15–v2.16 MP costs, Tenacity CC scaling, Huyết Sát S4 never drops HP below 15% mhp,
//      Thanh Phong S6 deflects enemy bullets, Vạn Độc S6 detonates poison stacks
//   5. Multiplayer `castId` dedupe + `isRemote: true` visual-only + `vfxPool` resets `vfxRecipeId = null`
//   6. STRICT ZERO SIDE-EFFECT ISOLATION (`git diff --name-only main` + byte-for-byte 17 untouched classes + headers)
// ============================================================================
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import { LOT1_VFX_RECIPES } from '../js/render/skillVfxLot1.js';
import {
  LOT2_CLASS_IDS,
  LOT2_PNG_KEYS,
  LOT2_RIGHT_FACING_PNG_KEYS,
  LOT2_VFX_RECIPES,
  isLot2VfxRecipe,
  getLot2VfxRecipe,
} from '../js/render/skillVfxLot2.js';
import { playSkillVfx, buildSkillCastEvent } from '../js/render/skillVfxEngine.js';
import { acquireFxObject, releaseFxObject } from '../js/render/vfxPool.js';
import { createPlayer, resolveAdaptiveDamageChannel } from '../js/entities/player.js';
import { castSkill, mitigate, rollPlayerCrit, applyDamageLeech, applyControlDuration } from '../js/systems/combat.js';
import { getCanonicalSkillManaCost } from '../js/config/balanceConstants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function readPngInfo(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not valid PNG: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25]; // 6 = RGBA
  assert.equal(colorType, 6, `Expected RGBA (colorType 6) for ${filePath}, got ${colorType}`);
  assert.equal(bitDepth, 8, `Expected 8-bit PNG for ${filePath}`);

  const idatChunks = [];
  let pos = 8;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (type === 'IDAT') idatChunks.push(buf.subarray(pos + 8, pos + 8 + len));
    if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const b = y > 0 ? pixels[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? pixels[rowOut - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
      pixels[rowOut + x] = recon;
    }
  }
  const alphaAt = (x, y) => pixels[(y * width + x) * 4 + 3];
  let transparentCount = 0;
  let opaqueCount = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) transparentCount++;
    else if (pixels[i] > 180) opaqueCount++;
  }
  return {
    width,
    height,
    cornersAlpha: [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)],
    transparentRatio: transparentCount / (width * height),
    opaqueRatio: opaqueCount / (width * height),
  };
}

function makeMockGame(classId) {
  const sp = FACTION_BY_ID[classId];
  const P = createPlayer(`Tester_${classId}`, classId);
  P.x = 2400; P.y = 2400;
  P.lv = 35; P.mhp = 1400; P.hp = 1200; P.mmp = 450; P.mp = 450;
  P.cd = [0, 0, 0, 0, 0, 0, 0];
  P.rings = [null, null, null, null, null, null, null];
  P.equippedSkills = sp.sk.map((s) => s.id);
  const enemies = [
    { id: 'e1', x: 2560, y: 2400, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 25, dead: false },
    { id: 'e2', x: 2640, y: 2430, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 0, dead: false },
    { id: 'e3', x: 2700, y: 2370, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 0, dead: false },
  ];
  const dmgChannels = new Set();
  const G = {
    P, sp, E: enemies, FX: [], B: [],
    groundZones: [], wallsActive: [], traps: [], tethers: [], boomerangs: [], hooks: [], activeBeams: [], delayedWaves: [],
    controlMode: 'pc', mouseWorld: { valid: true, x: 2560, y: 2400 },
    user: { id: 'qa_lot2_user' },
    say() {},
    shoot(x, y, a, spd, d, own, c, r, lv, slow, opts = {}) {
      G.B.push({ x, y, a, spd, d, own, c, r, lv, slow, ...opts });
    },
    hurtEnemy(e, rawDmg, isDot, isCrit, damageType) {
      if (damageType) dmgChannels.add(damageType);
      const dealt = mitigate(rawDmg, P.lv, e, 0, damageType || 'physical');
      e.hp = Math.max(1, e.hp - dealt);
      applyDamageLeech(G, P, dealt);
      return dealt;
    },
    _dmgChannels: dmgChannels,
  };
  return G;
}

console.log('\n=== LOT 2 SKILLS OVERHAUL (36 SKILLS + 7 PNGs + ZERO SIDE-EFFECTS) AUDIT ===\n');

check('1A. 36/36 unique Lot 2 vfxRecipeId & 72/72 ZERO duplicate geometry|motionCurve|impactType across Lot 1 + Lot 2', () => {
  const lot1Entries = Object.values(LOT1_VFX_RECIPES);
  const lot2Entries = Object.values(LOT2_VFX_RECIPES);
  assert.equal(lot1Entries.length, 36, 'Expected 36 Lot 1 recipes');
  assert.equal(lot2Entries.length, 36, 'Expected 36 Lot 2 recipes');

  const sigSet = new Set();
  const idSet = new Set();
  for (const r of [...lot1Entries, ...lot2Entries]) {
    assert.ok(!idSet.has(r.id), `Duplicate recipe ID: ${r.id}`);
    idSet.add(r.id);
    const sig = `${r.geometry}|${r.motionCurve}|${r.impactType}`;
    assert.ok(!sigSet.has(sig), `Duplicate VFX signature across Lots 1+2: ${sig} (${r.id})`);
    sigSet.add(sig);
  }
  assert.equal(idSet.size, 72);
  assert.equal(sigSet.size, 72);

  // Verify every single Lot 2 faction skill S1..S6 maps 1-to-1 to a Lot 2 recipe & preserves canonical skill ID
  const usedIds = new Set();
  for (const cid of LOT2_CLASS_IDS) {
    const fac = FACTION_BY_ID[cid];
    assert.ok(fac, `Missing faction ${cid}`);
    assert.equal(fac.sk.length, 6, `${cid} must have 6 skills`);
    fac.sk.forEach((sk, idx) => {
      assert.equal(sk.id, `${cid}_s${idx + 1}`, `Canonical skill ID drifted on ${cid} slot ${idx}`);
      assert.ok(isLot2VfxRecipe(sk.vfxRecipeId), `Missing/invalid Lot 2 vfxRecipeId on ${cid} S${idx + 1}: ${sk.vfxRecipeId}`);
      const r = getLot2VfxRecipe(sk.vfxRecipeId);
      assert.equal(r.classId, cid, `Recipe ${r.id} bound to wrong class ${r.classId} !== ${cid}`);
      assert.equal(r.slot, idx, `Recipe ${r.id} slot mismatch ${r.slot} !== ${idx}`);
      usedIds.add(sk.vfxRecipeId);
    });
  }
  assert.equal(usedIds.size, 36);
});

check('1B. ZERO ctx.shadowBlur, ZERO fillText, ZERO Hanzi boxes in skillVfxLot2.js & directional left-flip present', () => {
  const src = fs.readFileSync(path.join(rootDir, 'js', 'render', 'skillVfxLot2.js'), 'utf8');
  assert.equal(/\bshadowBlur\b/.test(src), false, 'shadowBlur is FORBIDDEN in skillVfxLot2.js!');
  assert.equal(/\bfillText\s*\(/.test(src), false, 'fillText / Hanzi boxes are FORBIDDEN in skillVfxLot2.js!');
  assert.ok(src.includes('ctx.scale(1, -1)'), 'Must implement horizontal flip ctx.scale(1, -1) for left-aiming!');
  for (const k of ['han_bang_thuong_tien', 'van_doc_xa_anh', 'van_doc_thien_co', 'thanh_phong_quat_la']) {
    assert.ok(LOT2_RIGHT_FACING_PNG_KEYS.includes(k), `Missing right-facing key in flip set: ${k}`);
  }
});

check('2. 7/7 PNGs in assets/sprites/vfx/lot2/ exist, RGBA valid, <= 512px, 4/4 corners alpha === 0', () => {
  assert.equal(LOT2_PNG_KEYS.length, 7);
  for (const key of LOT2_PNG_KEYS) {
    const fp = path.join(rootDir, 'assets', 'sprites', 'vfx', 'lot2', `${key}.png`);
    assert.ok(fs.existsSync(fp), `Missing Lot 2 VFX PNG: ${fp}`);
    const info = readPngInfo(fp);
    assert.ok(info.width > 32 && info.width <= 512, `${key} width out of bounds: ${info.width}`);
    assert.ok(info.height > 32 && info.height <= 512, `${key} height out of bounds: ${info.height}`);
    assert.deepEqual(info.cornersAlpha, [0, 0, 0, 0], `${key} corners NOT transparent: ${JSON.stringify(info.cornersAlpha)}`);
    assert.ok(info.transparentRatio > 0.15, `${key} looks solid opaque (transparentRatio=${info.transparentRatio.toFixed(2)})`);
    assert.ok(info.opaqueRatio > 0.08, `${key} looks empty (opaqueRatio=${info.opaqueRatio.toFixed(2)})`);
  }
});

check('3A. All 36 skills execute cleanly via Adaptive Damage Channel, canonical MP, Crit/Leech & Tenacity', () => {
  for (const cid of LOT2_CLASS_IDS) {
    const G = makeMockGame(cid);
    const adaptive = resolveAdaptiveDamageChannel(G.P);
    assert.ok(adaptive.damageType === 'physical' || adaptive.damageType === 'magic');

    for (let slot = 0; slot < 6; slot++) {
      G.P.mp = G.P.mmp;
      G.P.hp = Math.round(G.P.mhp * 0.7);
      G.P.cd = [0, 0, 0, 0, 0, 0, 0];
      G._dmgChannels.clear();
      const expectedMp = getCanonicalSkillManaCost(G.P, slot, G.sp.sk[slot]);
      const mpPct = expectedMp / G.P.mmp;
      if (slot <= 2) assert.ok(mpPct >= 0.045 && mpPct <= 0.085, `${cid} S${slot + 1} MP%=${mpPct}`);
      else if (slot <= 4) assert.ok(mpPct >= 0.095 && mpPct <= 0.135, `${cid} S${slot + 1} MP%=${mpPct}`);
      else assert.ok(mpPct >= 0.175 && mpPct <= 0.21, `${cid} S6 MP%=${mpPct}`);

      const res = castSkill(G, slot);
      assert.equal(res.ok, true, `${cid} S${slot + 1} cast failed: ${JSON.stringify(res)}`);
      assert.ok(G._dmgChannels.size <= 1, `${cid} S${slot + 1} dealt mixed channels: ${[...G._dmgChannels]}`);
      if (G._dmgChannels.size === 1) {
        assert.equal([...G._dmgChannels][0], adaptive.damageType, `${cid} S${slot + 1} wrong adaptive channel`);
      }
      assert.equal(Number.isNaN(G.P.hp), false);
      assert.equal(Number.isNaN(G.P.mp), false);
    }
  }
  // Crit + Leech check for BOTH Physical & Magic channels + Tenacity CC scaling
  for (const cid of ['huyetsat', 'cuutieuloi']) {
    const G = makeMockGame(cid);
    G.P._useExplicitStats = true;
    G.P.stats = { critRate: 100, critDamage: 185, lifeSteal: 20, manaSteal: 15 };
    G.P.hp = 500; G.P.mp = 100;
    const cRoll = rollPlayerCrit(G.P, 100, 0, false, G.E[0]);
    assert.equal(cRoll.isCrit, true);
    assert.ok(cRoll.dmg >= 180);
    const leech = applyDamageLeech(G, G.P, 200);
    assert.ok(leech.healHp > 0 && leech.healMp > 0, `Leech failed for ${cid}`);
  }
  const cc0 = applyControlDuration({ tenacity: 0 }, 2.0);
  const cc40 = applyControlDuration({ tenacity: 40 }, 2.0);
  assert.ok(cc40 < cc0 && Math.abs(cc40 - 1.2) < 0.01, `Tenacity scaling mismatch: ${cc40}`);
});

check('3B. Class-specific mechanics: Huyết Sát S4 >= 15% HP safety, Thanh Phong S6 bullet deflect, Vạn Độc S6 poison detonate', () => {
  // Huyết Sát S4 MUST NEVER drop HP below 15% of mhp even when cast at low HP!
  const Ghs = makeMockGame('huyetsat');
  Ghs.P.mhp = 1000;
  Ghs.P.hp = 160; // Just above 15% (150)
  let res = castSkill(Ghs, 3);
  assert.equal(res.ok, true);
  assert.ok(Ghs.P.hp >= 150, `Huyết Sát S4 dropped HP below 15%: ${Ghs.P.hp}`);
  // Even at 100 HP (< 15%), casting S4 must NOT subtract any more HP!
  Ghs.P.cd = [0, 0, 0, 0, 0, 0, 0];
  Ghs.P.hp = 100;
  res = castSkill(Ghs, 3);
  assert.equal(res.ok, true);
  assert.equal(Ghs.P.hp, 100, `Huyết Sát S4 drained HP below 15% floor: ${Ghs.P.hp}`);

  // Thanh Phong S6 deflects enemy projectiles inside radius
  const Gtp = makeMockGame('thanhphong');
  Gtp.B.push({ x: 2540, y: 2400, r: 8, own: 'e' }, { x: 3500, y: 3500, r: 8, own: 'e' });
  castSkill(Gtp, 5);
  assert.equal(Gtp.B.length, 1, 'Thanh Phong S6 must destroy/deflect enemy bullet inside tornado radius');

  // Vạn Độc S6 detonates existing poison stacks & leaves persistent 3-pit zone
  const Gvd = makeMockGame('vandoc');
  Gvd.E[0].skillStacks = { poison: 4 };
  castSkill(Gvd, 5);
  assert.equal(Gvd.E[0].skillStacks.poison, 0, 'Vạn Độc S6 must detonate poison stacks');
  assert.ok(Gvd.groundZones.some((z) => z.vfxRecipeId === 'vd_s6_3_swamp_pits_serpent_vortex'), 'Vạn Độc S6 must spawn 3-pit zone');
});

check('3C. Multiplayer castId dedupe, isRemote visual-only & vfxPool resets vfxRecipeId = null', () => {
  const G = makeMockGame('thaicuc');
  const ev = buildSkillCastEvent(G, {
    castId: 'lot2_dedupe_tc_s6',
    classId: 'thaicuc',
    skillId: 'thaicuc_s6',
    vfxRecipeId: 'tc_s6_ink_pond_twin_fish',
    mechanicType: 'ground_zone',
    originX: 2400, originY: 2400, targetX: 2560, targetY: 2400,
  });
  const first = playSkillVfx(G, ev, { isRemote: true });
  const fxCountAfterFirst = G.FX.length;
  const second = playSkillVfx(G, ev, { isRemote: true });
  assert.equal(first, true);
  assert.equal(second, false, 'Duplicate castId must be ignored!');
  assert.equal(G.FX.length, fxCountAfterFirst);
  assert.equal(G.groundZones.some((z) => z.vfxRecipeId === 'tc_s6_ink_pond_twin_fish' && z.visualOnly === true), true);

  const pooled = acquireFxObject({ k: 'moba_vfx', vfxRecipeId: 'hb_s6_glacial_lance_diamond_burst', mobaKind: 'lot2_recipe' });
  releaseFxObject(pooled);
  assert.equal(pooled.vfxRecipeId, null, 'releaseFxObject MUST reset vfxRecipeId = null');
  assert.equal(pooled.mobaKind, null, 'releaseFxObject MUST reset mobaKind = null');
});

check('4A. STRICT ISOLATION: git diff --name-only main has 0 forbidden files modified', () => {
  const changed = execSync('git diff --name-only main', { cwd: rootDir, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const forbidden = [
    /^assets\/sprites\/characters\//,
    /^assets\/sprites\/vfx\/lot1\//,
    /^js\/render\/skillVfxLot1\.js$/,
    /^js\/render\/characterAppearanceRegistry\.js$/,
    /^js\/render\/spriteNormalizer\.js$/,
    /^js\/render\/hero8DirRenderer\.js$/,
    /^js\/render\/unifiedCharacterRenderer\.js$/,
    /^js\/render\/mountAnimator\.js$/,
    /^js\/render\/assetLoader\.js$/,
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
  console.log(`    Isolation PASS — modified tracked files (${changed.length}): ${changed.join(', ')}`);
});

check('4B. Byte-for-byte check: 6 Lot 1 + 11 Lot 3-4 classes & headers/baseStats/sprite/weaponSprite of Lot 2 unchanged vs main', () => {
  const mainFactionsSrc = execSync('git show main:js/config/factions.js', { cwd: rootDir, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const curFactionsSrc = fs.readFileSync(path.join(rootDir, 'js', 'config', 'factions.js'), 'utf8').replace(/\r\n/g, '\n');

  const lot1Start = '// ===== 0. LAM NGÂN THẢO';
  const lot2Start = '// ===== 6. THÁI CỰC ĐẠO MÔN';
  const lot3Start = '// ===== 12. KIM CƯƠNG TỰ';

  // 1) All 6 Lot 1 classes (`0..5`) byte-for-byte identical vs main!
  const mainLot1 = mainFactionsSrc.slice(mainFactionsSrc.indexOf(lot1Start), mainFactionsSrc.indexOf(lot2Start));
  const curLot1 = curFactionsSrc.slice(curFactionsSrc.indexOf(lot1Start), curFactionsSrc.indexOf(lot2Start));
  assert.ok(mainLot1.length > 5000, 'Lot 1 slice invalid');
  assert.equal(curLot1, mainLot1, 'One of the 6 Lot 1 classes was modified!');

  // 2) All 11 Lot 3-4 classes (`12..22`) byte-for-byte identical vs main!
  const mainLot34 = mainFactionsSrc.slice(mainFactionsSrc.indexOf(lot3Start));
  const curLot34 = curFactionsSrc.slice(curFactionsSrc.indexOf(lot3Start));
  assert.ok(mainLot34.length > 5000, 'Lot 3-4 slice invalid');
  assert.equal(curLot34, mainLot34, 'One of the 11 Lot 3-4 classes was modified!');

  // 3) All 6 Lot 2 classes kept identical baseStats, statGrowth, sprite, weaponSprite, passives!
  for (const cid of LOT2_CLASS_IDS) {
    const rxHeader = new RegExp(`id:\\s*'${cid}'[\\s\\S]*?skills:\\s*\\[`);
    const mMain = mainFactionsSrc.match(rxHeader)?.[0];
    const mCur = curFactionsSrc.match(rxHeader)?.[0];
    assert.ok(mMain && mCur, `Failed to extract header block for ${cid}`);
    assert.equal(mCur, mMain, `Header/baseStats/sprite/weaponSprite changed for ${cid}!`);
  }
});

console.log(`\n✅ ALL ${passed} LOT 2 UNIT & ISOLATION CHECKS PASSED 100%!\n`);
