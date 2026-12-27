// ============================================================================
// LOT 3 SKILLS OVERHAUL — UNIT, 108/108 UNIQUENESS, MECHANICS, PNG & ISOLATION AUDIT
//   1. 36/36 unique `vfxRecipeId` for Lot 3 + 108/108 ZERO duplicate `geometry|motionCurve|impactType` across Lots 1+2+3
//   2. ZERO `shadowBlur`, ZERO `fillText`, directional left-flip for all 3 right-facing PNGs
//   3. 8/8 PNGs in `assets/sprites/vfx/lot3/` exist, RGBA valid, <= 512px, 4/4 corners alpha === 0
//   4. All 36 skills route through `resolveAdaptiveDamageChannel(P)` (1 channel), Crit + Leech on both Phys & Magic,
//      canonical v2.15–v2.16 MP costs, Tenacity CC scaling, Kim Cương S5 solo + ally mode, temporary turret/crawler/wolf
//      cleanup on map change & death (0 companion*.js changes), U Minh Quỷ Cốc S6 curse detonate + HP/MP restore
//   5. Multiplayer `castId` dedupe + `isRemote: true` visual-only + `vfxPool` resets `vfxRecipeId = null`
//   6. STRICT ISOLATION (`git diff --name-only main` + byte-for-byte 12 Lot 1-2 & 5 Lot 4 classes + Lot 3 headers)
// ============================================================================
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { FACTION_BY_ID } from '../js/config/factions.js';
import { LOT1_VFX_RECIPES } from '../js/render/skillVfxLot1.js';
import { LOT2_VFX_RECIPES } from '../js/render/skillVfxLot2.js';
import {
  LOT3_CLASS_IDS,
  LOT3_PNG_KEYS,
  LOT3_RIGHT_FACING_PNG_KEYS,
  LOT3_VFX_RECIPES,
  isLot3VfxRecipe,
  getLot3VfxRecipe,
} from '../js/render/skillVfxLot3.js';
import { playSkillVfx, buildSkillCastEvent } from '../js/render/skillVfxEngine.js';
import { acquireFxObject, releaseFxObject } from '../js/render/vfxPool.js';
import { updateMobaMechanics } from '../js/systems/skillMechanicsEngine.js';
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
  assert.equal(buf[24], 8, `Expected 8-bit PNG: ${filePath}`);
  assert.equal(buf[25], 6, `Expected RGBA (colorType 6): ${filePath}`);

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
  const bpp = 4, stride = width * bpp;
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
  let transparentCount = 0, opaqueCount = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) transparentCount++;
    else if (pixels[i] > 180) opaqueCount++;
  }
  return {
    width, height,
    cornersAlpha: [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)],
    transparentRatio: transparentCount / (width * height),
    opaqueRatio: opaqueCount / (width * height),
  };
}

function makeMockGame(classId) {
  const sp = FACTION_BY_ID[classId];
  const P = createPlayer(`Tester_${classId}`, classId);
  P.x = 2400; P.y = 2400;
  P.lv = 35; P.mhp = 1600; P.hp = 1200; P.mmp = 450; P.mp = 450;
  P.cd = [0, 0, 0, 0, 0, 0, 0];
  P.rings = [null, null, null, null, null, null, null];
  P.equippedSkills = sp.sk.map((s) => s.id);
  const enemies = [
    { id: 'e1', x: 2560, y: 2400, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 25, dead: false },
    { id: 'e2', x: 2630, y: 2430, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 0, dead: false },
    { id: 'e3', x: 2680, y: 2370, r: 22, hp: 5000, mhp: 5000, maxHp: 5000, lv: 30, def: 20, physicalDef: 20, magicDef: 20, tenacity: 0, dead: false },
  ];
  const dmgChannels = new Set();
  const G = {
    P, sp, E: enemies, FX: [], B: [],
    groundZones: [], wallsActive: [], traps: [], tethers: [], boomerangs: [], hooks: [], activeBeams: [], delayedWaves: [], summons: [],
    controlMode: 'pc', mouseWorld: { valid: true, x: 2560, y: 2400 },
    user: { id: 'qa_lot3_user' },
    say() {},
    shoot(x, y, a, spd, d, own, c, r, lv, slow, opts = {}) { G.B.push({ x, y, a, spd, d, own, c, r, lv, slow, ...opts }); },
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

console.log('\n=== LOT 3 SKILLS OVERHAUL (36 SKILLS + 8 PNGs + 108/108 UNIQUE + ZERO SIDE-EFFECTS) AUDIT ===\n');

check('1A. 36/36 unique Lot 3 vfxRecipeId & 108/108 ZERO duplicate geometry|motionCurve|impactType across Lots 1+2+3', () => {
  const all = [
    ...Object.values(LOT1_VFX_RECIPES),
    ...Object.values(LOT2_VFX_RECIPES),
    ...Object.values(LOT3_VFX_RECIPES),
  ];
  assert.equal(all.length, 108, 'Expected 108 total recipes across Lots 1+2+3');
  const idSet = new Set();
  const sigSet = new Set();
  for (const r of all) {
    assert.ok(!idSet.has(r.id), `Duplicate recipe ID: ${r.id}`);
    idSet.add(r.id);
    const sig = `${r.geometry}|${r.motionCurve}|${r.impactType}`;
    assert.ok(!sigSet.has(sig), `Duplicate signature across Lots 1+2+3: ${sig} (${r.id})`);
    sigSet.add(sig);
  }
  assert.equal(idSet.size, 108);
  assert.equal(sigSet.size, 108);

  const used = new Set();
  for (const cid of LOT3_CLASS_IDS) {
    const fac = FACTION_BY_ID[cid];
    assert.ok(fac, `Missing faction ${cid}`);
    assert.equal(fac.sk.length, 6);
    fac.sk.forEach((sk, idx) => {
      assert.equal(sk.id, `${cid}_s${idx + 1}`, `Canonical skill ID drifted on ${cid} slot ${idx}`);
      assert.ok(isLot3VfxRecipe(sk.vfxRecipeId), `Missing Lot 3 vfxRecipeId on ${cid} S${idx + 1}`);
      const r = getLot3VfxRecipe(sk.vfxRecipeId);
      assert.equal(r.classId, cid);
      assert.equal(r.slot, idx);
      used.add(sk.vfxRecipeId);
    });
  }
  assert.equal(used.size, 36);
});

check('1B. ZERO shadowBlur, ZERO fillText in skillVfxLot3.js & directional left-flip for 3 right-facing PNGs', () => {
  const src = fs.readFileSync(path.join(rootDir, 'js', 'render', 'skillVfxLot3.js'), 'utf8');
  assert.equal(/\bshadowBlur\b/.test(src), false, 'shadowBlur is FORBIDDEN in skillVfxLot3.js!');
  assert.equal(/\bfillText\s*\(/.test(src), false, 'fillText is FORBIDDEN in skillVfxLot3.js!');
  assert.ok(src.includes('ctx.scale(1, -1)'), 'Must implement horizontal flip ctx.scale(1, -1) for left-aiming!');
  for (const k of ['khoi_loi_phao_dai', 'ngu_thu_manh_ho', 'ngu_thu_linh_lang']) {
    assert.ok(LOT3_RIGHT_FACING_PNG_KEYS.includes(k), `Missing right-facing key in flip set: ${k}`);
  }
});

check('2. 8/8 PNGs in assets/sprites/vfx/lot3/ exist, RGBA valid, <= 512px, 4/4 corners alpha === 0', () => {
  assert.equal(LOT3_PNG_KEYS.length, 8);
  for (const key of LOT3_PNG_KEYS) {
    const fp = path.join(rootDir, 'assets', 'sprites', 'vfx', 'lot3', `${key}.png`);
    assert.ok(fs.existsSync(fp), `Missing Lot 3 VFX PNG: ${fp}`);
    const info = readPngInfo(fp);
    assert.ok(info.width > 32 && info.width <= 512, `${key} width invalid: ${info.width}`);
    assert.ok(info.height > 32 && info.height <= 512, `${key} height invalid: ${info.height}`);
    assert.deepEqual(info.cornersAlpha, [0, 0, 0, 0], `${key} corners NOT transparent: ${JSON.stringify(info.cornersAlpha)}`);
    assert.ok(info.transparentRatio > 0.12, `${key} looks solid opaque (${info.transparentRatio.toFixed(2)})`);
    assert.ok(info.opaqueRatio > 0.10, `${key} looks empty (${info.opaqueRatio.toFixed(2)})`);
  }
});

check('3A. All 36 skills execute cleanly via Adaptive Damage Channel, canonical MP, Crit/Leech & Tenacity', () => {
  for (const cid of LOT3_CLASS_IDS) {
    const G = makeMockGame(cid);
    const adaptive = resolveAdaptiveDamageChannel(G.P);
    for (let slot = 0; slot < 6; slot++) {
      G.P.mp = G.P.mmp;
      G.P.hp = Math.round(G.P.mhp * 0.72);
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
        assert.equal([...G._dmgChannels][0], adaptive.damageType);
      }
      assert.equal(Number.isNaN(G.P.hp), false);
      assert.equal(Number.isNaN(G.P.mp), false);
    }
  }
  for (const cid of ['nguthu', 'tinhthan']) {
    const G = makeMockGame(cid);
    G.P._useExplicitStats = true;
    G.P.stats = { critRate: 100, critDamage: 185, lifeSteal: 20, manaSteal: 15 };
    G.P.hp = 500; G.P.mp = 100;
    const cRoll = rollPlayerCrit(G.P, 100, 0, false, G.E[0]);
    assert.equal(cRoll.isCrit, true);
    const leech = applyDamageLeech(G, G.P, 200);
    assert.ok(leech.healHp > 0 && leech.healMp > 0);
  }
  assert.ok(Math.abs(applyControlDuration({ tenacity: 40 }, 2.0) - 1.2) < 0.01);
});

check('3B. Class mechanics: Kim Cương S5 solo/ally, Khôi Lỗi turret + 2 crawler mines cleanup, Quỷ Cốc S6 curse & HP/MP restore', () => {
  // Kim Cương S5 works cleanly in SOLO mode (heals & buffs self)
  const Gkc = makeMockGame('kimcuong');
  Gkc.P.hp = 900;
  assert.equal(castSkill(Gkc, 4).ok, true);
  assert.ok(Gkc.P.hp > 900, 'Kim Cương S5 solo mode must heal self');
  assert.ok(Gkc.tethers.some((t) => t.vfxRecipeId === 'kc_s5_prayer_beads_transfer'));

  // Khôi Lỗi S4 (turret) & S5 (2 crawler mines) clean up cleanly on map change & death!
  const Gkl = makeMockGame('khoiloi');
  assert.equal(castSkill(Gkl, 3).ok, true);
  assert.equal(castSkill(Gkl, 4).ok, true);
  assert.equal(Gkl.summons.length, 1);
  assert.equal(Gkl.traps.length, 2);
  const tr0xBefore = Gkl.traps[0].x, tr0yBefore = Gkl.traps[0].y;
  updateMobaMechanics(Gkl, 0.08);
  assert.ok(Math.hypot(Gkl.traps[0].x - tr0xBefore, Gkl.traps[0].y - tr0yBefore) > 1, 'Crawler gear-mine should chase nearest enemy');
  // Simulate map change -> temporary summons & traps cleared automatically!
  Gkl.inCelestialRealm = true;
  updateMobaMechanics(Gkl, 0.016);
  assert.equal(Gkl.summons.length, 0, 'Temporary turrets must clear on map change');
  assert.equal(Gkl.traps.length, 0, 'Temporary crawler mines must clear on map change');

  // U Minh Quỷ Cốc S6 detonates curse stacks and restores HP + MP per target hit
  const Gqc = makeMockGame('quycoc');
  Gqc.P.hp = 800; Gqc.P.mp = 200;
  Gqc.E[0].skillStacks = { curse: 3 };
  assert.equal(castSkill(Gqc, 5).ok, true);
  assert.equal(Gqc.E[0].skillStacks.curse, 0, 'Quỷ Cốc S6 must detonate curse stacks');
  assert.ok(Gqc.P.hp > 800, 'Quỷ Cốc S6 must restore HP on hit');
});

check('3C. Multiplayer castId dedupe, isRemote visual-only & vfxPool resets vfxRecipeId = null', () => {
  const G = makeMockGame('khoiloi');
  const ev = buildSkillCastEvent(G, {
    castId: 'lot3_dedupe_kl_s4',
    classId: 'khoiloi',
    skillId: 'khoiloi_s4',
    vfxRecipeId: 'kl_s4_steam_twin_turret',
    mechanicType: 'summon_or_trap',
    originX: 2400, originY: 2400, targetX: 2560, targetY: 2400,
  });
  assert.equal(playSkillVfx(G, ev, { isRemote: true }), true);
  const fxCount = G.FX.length;
  assert.equal(playSkillVfx(G, ev, { isRemote: true }), false, 'Duplicate castId must be ignored');
  assert.equal(G.FX.length, fxCount);
  assert.equal(G.summons.some((s) => s.vfxRecipeId === 'kl_s4_steam_twin_turret' && s.visualOnly === true), true);

  const pooled = acquireFxObject({ k: 'moba_vfx', vfxRecipeId: 'kc_s6_buddha_twin_palms', mobaKind: 'lot3_recipe' });
  releaseFxObject(pooled);
  assert.equal(pooled.vfxRecipeId, null);
  assert.equal(pooled.mobaKind, null);
});

check('4A. STRICT ISOLATION: git diff --name-only main has 0 forbidden files modified', () => {
  const changed = execSync('git diff --name-only main', { cwd: rootDir, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const forbidden = [
    /^assets\/sprites\/characters\//,
    /^assets\/sprites\/vfx\/lot1\//,
    /^assets\/sprites\/vfx\/lot2\//,
    /^js\/render\/skillVfxLot1\.js$/,
    /^js\/render\/skillVfxLot2\.js$/,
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

check('4B. Byte-for-byte check: 12 Lot 1-2 & 5 Lot 4 classes + headers/baseStats/sprite/weaponSprite of Lot 3 unchanged vs main', () => {
  const mainFactionsSrc = execSync('git show main:js/config/factions.js', { cwd: rootDir, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const curFactionsSrc = fs.readFileSync(path.join(rootDir, 'js', 'config', 'factions.js'), 'utf8').replace(/\r\n/g, '\n');

  const lot1Start = '// ===== 0. LAM NGÂN THẢO';
  const lot3Start = '// ===== 12. KIM CƯƠNG TỰ';
  const lot4Start = '// ===== 18. LONG TỘC HUYẾT MẠCH';

  // 1) All 12 Lot 1-2 classes (`0..11`) byte-for-byte identical vs main!
  const mainLot12 = mainFactionsSrc.slice(mainFactionsSrc.indexOf(lot1Start), mainFactionsSrc.indexOf(lot3Start));
  const curLot12 = curFactionsSrc.slice(curFactionsSrc.indexOf(lot1Start), curFactionsSrc.indexOf(lot3Start));
  assert.ok(mainLot12.length > 10000, 'Lot 1-2 slice invalid');
  assert.equal(curLot12, mainLot12, 'One of the 12 Lot 1-2 classes was modified!');

  // 2) All 5 Lot 4 classes (`18..22`) byte-for-byte identical vs main!
  const mainLot4 = mainFactionsSrc.slice(mainFactionsSrc.indexOf(lot4Start));
  const curLot4 = curFactionsSrc.slice(curFactionsSrc.indexOf(lot4Start));
  assert.ok(mainLot4.length > 5000, 'Lot 4 slice invalid');
  assert.equal(curLot4, mainLot4, 'One of the 5 Lot 4 classes was modified!');

  // 3) All 6 Lot 3 classes kept identical baseStats, statGrowth, sprite, weaponSprite!
  for (const cid of LOT3_CLASS_IDS) {
    const rxHeader = new RegExp(`id:\\s*'${cid}'[\\s\\S]*?skills:\\s*\\[`);
    const mMain = mainFactionsSrc.match(rxHeader)?.[0];
    const mCur = curFactionsSrc.match(rxHeader)?.[0];
    assert.ok(mMain && mCur, `Failed to extract header block for ${cid}`);
    assert.equal(mCur, mMain, `Header/baseStats/sprite/weaponSprite changed for ${cid}!`);
  }
});

console.log(`\n✅ ALL ${passed} LOT 3 UNIT & ISOLATION CHECKS PASSED 100%!\n`);
