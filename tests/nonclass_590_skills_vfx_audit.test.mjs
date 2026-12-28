import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync, spawn } from 'node:child_process';

import {
  NONCLASS_PNG_KEYS,
  resolveNonClassVfxRecipe,
  isNonClassVfxRecipe,
} from '../js/render/skillVfxNonClass.js';
import { FACTIONS } from '../js/config/factions.js';
import { HIDDEN_NPCS } from '../js/config/hiddenQuests.js';
import { DIVINE_MANUALS_50 } from '../js/config/divineManuals50.js';
import { MANUALS_300 } from '../js/config/manuals300.js';
import { WORLD_MANUALS_300 } from '../js/data/worldManuals300.js';

const ROOT = process.cwd();
const NONCLASS_DIR = path.join(ROOT, 'assets', 'sprites', 'vfx', 'nonclass');
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080';

const REPORT = {
  staticCoverage: {},
  chromeLive: {},
  screenshots: [],
};

// ============================================================================
// PART 1: STATIC 60-PNG + 590/590 NON-CLASS COVERAGE + ZERO SIDE-EFFECT AUDIT
// ============================================================================
function runStaticAudit() {
  assert.equal(NONCLASS_PNG_KEYS.length, 60, `Expected 60 non-class PNG keys, got ${NONCLASS_PNG_KEYS.length}`);
  const hashes = new Set();
  for (const key of NONCLASS_PNG_KEYS) {
    const fp = path.join(NONCLASS_DIR, `${key}.png`);
    assert.ok(fs.existsSync(fp), `Missing PNG: ${fp}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 2000, `Suspiciously tiny PNG: ${key}.png (${buf.length} bytes)`);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    assert.ok(!hashes.has(sha), `Duplicate SHA-256 detected for ${key}.png`);
    hashes.add(sha);
  }

  // Isolation gate: ZERO forbidden paths touched!
  const changedFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const forbidden = [
    /^assets\/sprites\/characters\//,
    /^assets\/sprites\/vfx\/lot[1-4]\//,
    /^assets\/sprites\/items\/sets\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/render\/hud\.js$/,
    /^js\/systems\/currencyStore\.js$/,
    /^database\//,
  ];
  for (const f of changedFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(f), `FORBIDDEN file modified: ${f}`);
    }
  }

  // 1) 5 SECRET_MANUALS
  const secretIds = ['man_sword_qi', 'man_flame_palm', 'man_thunder_drop', 'man_jade_heal', 'man_immortal_slash'];
  let secretCovered = 0;
  for (const id of secretIds) {
    const rec = resolveNonClassVfxRecipe({ id });
    assert.ok(isNonClassVfxRecipe(rec), `SECRET_MANUAL ${id} failed to resolve: ${rec}`);
    secretCovered++;
  }

  // 2) 35 Hidden-NPC Unique Manuals
  const uniqueManuals = HIDDEN_NPCS.filter((n) => n && n.uniqueManual).map((n) => n.uniqueManual);
  let uniqueCovered = 0;
  for (const um of uniqueManuals) {
    const rec = resolveNonClassVfxRecipe(um);
    assert.ok(isNonClassVfxRecipe(rec), `UniqueManual ${um.id} failed to resolve: ${rec}`);
    uniqueCovered++;
  }

  // 3) 40 Active DIVINE_MANUALS_50
  const divineActive = DIVINE_MANUALS_50.filter((m) => m && m.kind !== 'passive');
  let divineCovered = 0;
  for (const m of divineActive) {
    const rec = resolveNonClassVfxRecipe(m);
    assert.ok(isNonClassVfxRecipe(rec), `DivineManual ${m.id} failed to resolve: ${rec}`);
    divineCovered++;
  }

  // 4) 300 Active WORLD_MANUALS_300
  let worldCovered = 0;
  for (const m of WORLD_MANUALS_300) {
    const rec = resolveNonClassVfxRecipe(m);
    assert.ok(isNonClassVfxRecipe(rec), `WorldManual ${m.id} failed to resolve: ${rec}`);
    worldCovered++;
  }

  // 5) 210 Active MANUALS_300
  const legacyActive = MANUALS_300.filter((m) => m && m.kind !== 'passive');
  let legacyCovered = 0;
  for (const m of legacyActive) {
    const rec = resolveNonClassVfxRecipe(m);
    assert.ok(isNonClassVfxRecipe(rec), `LegacyManual ${m.id} failed to resolve: ${rec}`);
    legacyCovered++;
  }

  // 6) Verify ZERO override on all 138 base 23-class skills!
  let baseClassProtected = 0;
  for (const fac of FACTIONS) {
    for (const sk of (fac.sk || [])) {
      const rec = resolveNonClassVfxRecipe(sk);
      assert.equal(rec, null, `Base class skill ${fac.id}/${sk.id} MUST NOT be overridden by non-class VFX, got ${rec}`);
      baseClassProtected++;
    }
  }

  const totalNonClassCovered = secretCovered + uniqueCovered + divineCovered + worldCovered + legacyCovered;
  assert.equal(totalNonClassCovered, 590, `Expected 590/590 active non-class skills covered, got ${totalNonClassCovered}`);
  assert.equal(baseClassProtected, 138, `Expected 138/138 base class skills protected, got ${baseClassProtected}`);

  REPORT.staticCoverage = {
    pngCount: NONCLASS_PNG_KEYS.length,
    uniqueShaCount: hashes.size,
    forbiddenModified: 0,
    secretManuals: secretCovered,
    uniqueManuals: uniqueCovered,
    divineActive: divineCovered,
    worldManuals: worldCovered,
    legacyActive: legacyCovered,
    totalNonClassCovered,
    baseClassProtected,
  };
  console.log(`  PASS: Static Audit — 60/60 unique PNGs, 590/590 active non-class skills mapped (5+35+40+300+210), 138/138 base class skills untouched, 0 forbidden edits!`);
}

// ============================================================================
// CHROME CDP DRIVER
// ============================================================================
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge executable not found');
}

async function startCdp(port = 9277) {
  const userDataDir = path.join(ARTIFACT_DIR, 'scratch', `chrome_v21613_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--window-size=1280,720',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!wsUrl) { proc.kill(); throw new Error('Chrome CDP failed to start'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

  let seq = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Network.responseReceived') {
      const status = msg.params?.response?.status || 0;
      const url = msg.params?.response?.url || '';
      if (status >= 400 && !url.includes('favicon')) badHttp.push({ status, url });
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  const capturePng = async (fileName) => {
    const outPath = path.join(ARTIFACT_DIR, fileName);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    REPORT.screenshots.push(outPath);
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, capturePng, close, consoleErrors, pageErrors, badHttp };
}

(async () => {
  console.log('=== QA SUITE v2.16.13: 60 BESPOKE PNG VFX FOR 590 NON-CLASS SKILLS ===');
  runStaticAudit();

  console.log(`=== CHROME CDP LIVE VERIFICATION (${BASE_URL}/game.html) ===`);
  const cdp = await startCdp(9277);
  try {
    await cdp.send('Page.navigate', { url: `${BASE_URL}/game.html` });
    await new Promise((r) => setTimeout(r, 1400));

    // Boot clean game session in open wild grassland
    const bootOk = await cdp.evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.G && window.G.cam) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      G.soulIdx = 2;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.gender = 'female';
      G.P = createPlayer('QA_NonClassVfx', G.sp.id);
      G.P.lv = 90; G.P.factionId = G.sp.id;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = 9999; G.P.mmp = 9999;
      G.P.x = 4800; G.P.y = 4800;
      G.cam.cx = 4800; G.cam.cy = 4800;
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      await new Promise((r) => setTimeout(r, 350));
      return Boolean(G.st === 'play' && G.P);
    })()`);
    assert.equal(bootOk, true, 'Game failed to start');

    // 1. Preload ALL 60 non-class PNGs in real Chrome & confirm 60/60 ready!
    const preloadRes = await cdp.evalJs(`(async () => {
      const mod = await import('/js/render/skillVfxNonClass.js');
      mod.preloadAllNonClassVfxSprites();
      for (let i = 0; i < 50; i++) {
        const st = mod.getNonClassSpriteCacheStatus();
        const vals = Object.values(st);
        if (vals.every((v) => v === 'ready' || v === 'error')) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const st = mod.getNonClassSpriteCacheStatus();
      const ready = Object.entries(st).filter(([, v]) => v === 'ready').map(([k]) => k);
      const failed = Object.entries(st).filter(([, v]) => v !== 'ready').map(([k, v]) => k + ':' + v);
      return { total: Object.keys(st).length, readyCount: ready.length, failed };
    })()`);
    assert.equal(preloadRes.total, 60, 'Must track 60 PNGs');
    assert.equal(preloadRes.readyCount, 60, `All 60 non-class VFX PNGs MUST load ready in Chrome! Failed: ${JSON.stringify(preloadRes.failed)}`);
    console.log(`  PASS: Test #1 (60/60 PNG Preload in Chrome) — 60/60 loaded cleanly with 0 404 errors!`);

    // 2. Live Showcase #1: Cast real DIVINE + UNIQUE manuals via real `castSkill` + `playSkillVfx`
    const shot1Res = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { castSkill } = await import('/js/systems/combat.js');
      const { playSkillVfx, buildSkillCastEvent } = await import('/js/render/skillVfxEngine.js');
      const { resolveNonClassVfxRecipe } = await import('/js/render/skillVfxNonClass.js');

      G.P.x = 4800; G.P.y = 4800;
      G.cam.cx = 4800; G.cam.cy = 4800;
      G.FX.length = 0;
      G.E = [
        { id: 't1', nm: 'Hồn Thú Thử Chiêu', x: 4580, y: 4720, r: 22, lv: 60, hp: 99999, mhp: 99999, maxHp: 99999, def: 10, dead: 0, t: 'wolf', sprite: 'mon_wolf_dark' },
        { id: 't2', nm: 'Hồn Thú Thử Chiêu', x: 5040, y: 4720, r: 22, lv: 60, hp: 99999, mhp: 99999, maxHp: 99999, def: 10, dead: 0, t: 'wolf', sprite: 'mon_wolf_dark' },
      ];

      const { resolveSkillDef } = await import('/js/systems/skillLoadout.js');
      const div3Def = resolveSkillDef(G.P, 'divine_03');
      G.P.eq = G.P.eq || {};
      G.P.eq.weapon = { id: 'qa_test_wep', n: 'Thiên Binh', slot: 'weapon', weaponType: (div3Def && div3Def.weaponType) || 'sword', physicalPower: 120, magicPower: 120 };
      G.P.learnedSkills = [...new Set([...(G.P.learnedSkills || []), 'divine_03', 'divine_14', 'divine_11', 'um_bagua_heaven_seal', 'wm300_287', 'manual_002'])].slice(0, 15);
      G.P.equippedSkills = ['divine_03', 'divine_14', 'divine_11', 'um_bagua_heaven_seal', 'wm300_287', 'manual_002', null];
      G.P.uniqueManuals = [{ id: 'um_bagua_heaven_seal', name: 'Bát Quái Thiên Cơ Trận', type: 'aoe', dmgMult: 3.0, range: 260, color: '#facc15', cd: 5 }];
      G.P.cd = [0, 0, 0, 0, 0, 0, 0];
      G.P.mp = 9999;

      const rCast = castSkill(G, 0, { x: 4800, y: 4800, angle: 0 });
      // Also showcase 4 iconic non-class VFX around the arena in the same live frame so visual inspection verifies multiple archetypes simultaneously!
      const extraShows = [
        { skillId: 'divine_14', recipe: resolveNonClassVfxRecipe({ id: 'divine_14' }), ox: 4540, oy: 4700, tx: 4540, ty: 4700, ang: 0 },
        { skillId: 'divine_11', recipe: resolveNonClassVfxRecipe({ id: 'divine_11' }), ox: 4760, oy: 4760, tx: 5080, ty: 4720, ang: -0.1 },
        { skillId: 'um_bagua_heaven_seal', recipe: resolveNonClassVfxRecipe({ id: 'um_bagua_heaven_seal' }), ox: 4580, oy: 4930, tx: 4580, ty: 4930, ang: 0 },
        { skillId: 'divine_13', recipe: resolveNonClassVfxRecipe({ id: 'divine_13' }), ox: 4920, oy: 4920, tx: 4680, ty: 4920, ang: Math.PI }, // LEFT-AIM FLIP CHECK!
      ];
      for (const sh of extraShows) {
        const ev = buildSkillCastEvent(G, {
          skillId: sh.skillId, vfxRecipeId: sh.recipe, mechanicType: 'aoe_detonate_burst',
          originX: sh.ox, originY: sh.oy, targetX: sh.tx, targetY: sh.ty, aimAngle: sh.ang, range: 320, radius: 180,
        });
        playSkillVfx(G, ev, { isRemote: false });
      }
      const ncFx = G.FX.filter((f) => f && f.vfxRecipeId && f.vfxRecipeId.startsWith('nc_')).map((f) => f.vfxRecipeId);
      await new Promise((r) => setTimeout(r, 140));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { castOk: Boolean(rCast && rCast.ok), ncFx };
    })()`);
    assert.equal(shot1Res.castOk, true, 'Real castSkill on Divine Manual divine_03 must succeed');
    assert.ok(shot1Res.ncFx.includes('nc_div_tru_tien_4swords'), `Expected nc_div_tru_tien_4swords in G.FX, got ${JSON.stringify(shot1Res.ncFx)}`);
    assert.ok(shot1Res.ncFx.length >= 5, `Expected >= 5 nc_* VFX objects active, got ${shot1Res.ncFx.length}`);
    await cdp.capturePng('qa_v21613_nonclass_divine_and_unique_live.png');
    console.log(`  PASS: Test #2 (Divine + Unique Manual Live Cast) — ${shot1Res.ncFx.join(', ')} rendered live!`);

    // 3. Live Showcase #2: Companion casting taught SECRET_MANUALS + Remote Multiplayer Sync (`isRemote: true`) + World/Elemental Manuals!
    const shot2Res = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { updateDeployedRetinue } = await import('/js/entities/companion.js');
      const { playSkillVfx, buildSkillCastEvent } = await import('/js/render/skillVfxEngine.js');
      const { resolveNonClassVfxRecipe } = await import('/js/render/skillVfxNonClass.js');

      G.P.x = 4800; G.P.y = 4800;
      G.cam.cx = 4860; G.cam.cy = 4800;
      G.FX.length = 0;
      G._companionVfxLog = [];
      G._remoteVfxLog = [];

      // Legacy Disciple & Child taught SECRET_MANUALS WITHOUT vfxRecipeId (proves auto-hydration to nc_*!)
      G.P.sect = G.P.sect || {};
      G.P.sect.founded = true;
      G.P.sect.disciples = [{
        id: 'qa_nc_disc', name: 'Đệ Tử Hỏa Chưởng', sprite: 'disciple_heaven',
        lv: 60, atk: 120, hp: 2500, mhp: 2500, deployed: true, quality: 'heaven',
        learnedSkills: [
          { id: 'man_flame_palm', name: 'Phần Thiên Hỏa Chưởng', type: 'aoe', dmgMult: 2.4, range: 280, color: '#ff5722', cd: 6, masteryXp: 200 },
        ],
      }];
      G.P.family = G.P.family || {};
      G.P.family.children = [{
        id: 'qa_nc_child', name: 'Kiếm Nhi', gender: 'male', stage: 'adult',
        lv: 60, atk: 125, hp: 2600, mhp: 2600, deployed: true, quality: 'saint',
        learnedSkills: [
          { id: 'man_thunder_drop', name: 'Cửu Tiêu Lôi Đình', type: 'aoe', dmgMult: 2.8, range: 280, color: '#a855f7', cd: 8, masteryXp: 300 },
        ],
      }];
      G.E = [{
        id: 'qa_nc_mob', nm: 'Hồn Thú Thử Chiêu', x: 5060, y: 4800,
        r: 22, lv: 55, hp: 50000, mhp: 50000, maxHp: 50000, def: 15, dead: 0, t: 'wolf', sprite: 'mon_wolf_dark',
      }];

      updateDeployedRetinue(G, 0.016);
      const dF = G.retinue.find((r) => r.id === 'qa_nc_disc');
      const cF = G.retinue.find((r) => r.id === 'qa_nc_child');
      if (dF) { dF.x = 4910; dF.y = 4750; dF.skillCds = {}; }
      if (cF) { cF.x = 4910; cF.y = 4860; cF.skillCds = {}; }

      G._companionVfxLog = [];
      G.FX.length = 0;
      updateDeployedRetinue(G, 0.016);

      // Remote player casting WORLD_MANUALS_300 spear + MANUALS_300 ice via isRemote: true
      const remoteSpear = buildSkillCastEvent(G, {
        casterUserId: 'remote_peer_01', skillId: 'wm300_010',
        vfxRecipeId: resolveNonClassVfxRecipe({ id: 'wm300_010', isWorldManual: true, weaponType: 'spear', rarity: 'high' }),
        originX: 4620, originY: 4720, targetX: 4880, targetY: 4720, aimAngle: 0, range: 280,
      });
      const remoteIce = buildSkillCastEvent(G, {
        casterUserId: 'remote_peer_02', skillId: 'manual_006',
        vfxRecipeId: resolveNonClassVfxRecipe({ id: 'manual_006', element: 'Băng' }),
        originX: 4650, originY: 4930, targetX: 4650, targetY: 4930, aimAngle: 0, range: 240,
      });
      playSkillVfx(G, remoteSpear, { isRemote: true });
      playSkillVfx(G, remoteIce, { isRemote: true });

      const compRecipes = (G._companionVfxLog || []).map((c) => c.vfxRecipeId);
      const remoteRecipes = (G._remoteVfxLog || []).map((c) => c.vfxRecipeId);
      await new Promise((r) => setTimeout(r, 150));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { compRecipes, remoteRecipes };
    })()`);

    assert.ok(shot2Res.compRecipes.includes('nc_man_flame_palm'), `Companion must hydrate & fire nc_man_flame_palm, got ${JSON.stringify(shot2Res.compRecipes)}`);
    assert.ok(shot2Res.compRecipes.includes('nc_man_thunder_drop'), `Companion must hydrate & fire nc_man_thunder_drop, got ${JSON.stringify(shot2Res.compRecipes)}`);
    assert.ok(shot2Res.remoteRecipes.includes('nc_wep_spear_thrust'), `Remote peer must render nc_wep_spear_thrust, got ${JSON.stringify(shot2Res.remoteRecipes)}`);
    assert.ok(shot2Res.remoteRecipes.includes('nc_elem_ice'), `Remote peer must render nc_elem_ice, got ${JSON.stringify(shot2Res.remoteRecipes)}`);

    await cdp.capturePng('qa_v21613_companion_and_weapon_elemental_live.png');
    console.log(`  PASS: Test #3 (Companion + Remote World/Elemental VFX) — Companion=${shot2Res.compRecipes.join(',')}, Remote=${shot2Res.remoteRecipes.join(',')}!`);

    // Zero-error gate
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${JSON.stringify(cdp.pageErrors)}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >=400 errors: ${JSON.stringify(cdp.badHttp)}`);

    REPORT.chromeLive = {
      pngsLoadedReady: preloadRes.readyCount,
      shot1Recipes: shot1Res.ncFx,
      shot2CompRecipes: shot2Res.compRecipes,
      shot2RemoteRecipes: shot2Res.remoteRecipes,
      consoleErrors: 0,
      pageErrors: 0,
      badHttp: 0,
    };

    console.log('\n=== ALL NON-CLASS 590-SKILL VFX QA CHECKS PASSED 100% (0 ERRORS) ===');
    console.log(JSON.stringify(REPORT, null, 2));
  } finally {
    cdp.close();
  }
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
