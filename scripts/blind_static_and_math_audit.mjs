// ============================================================================
// BLIND STATIC, ASSET, LANGUAGE, MATH, MONTE CARLO & LEAK AUDIT
// (`scripts/blind_static_and_math_audit.mjs` — ZERO PRODUCT EDITS!)
// Covers Fronts A, C (static), D (math + 10k Monte Carlo), F (XSS/RPC static), G (leaks)
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git' || entry.name === 'tmp_audit_shots') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, exts));
    else if (!exts || exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p).replace(/\\/g, '/');
}

const jsFiles = walk(path.join(ROOT, 'js'), ['.js']);
const cssFiles = walk(path.join(ROOT, 'css'), ['.css']);
const sqlFiles = walk(path.join(ROOT, 'database'), ['.sql']);
const htmlFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => path.join(ROOT, f));
const scriptFiles = walk(path.join(ROOT, 'scripts'), ['.mjs', '.js']);

const REPORT = {
  counts: {
    html: htmlFiles.length,
    js: jsFiles.length,
    css: cssFiles.length,
    sql: sqlFiles.length,
    scripts: scriptFiles.length,
  },
  frontA: {
    syntaxErrors: [],
    missingImports: [],
    missingNamedExports: [],
    missingAssetPaths: [],
    unimportedJsFiles: [],
    swPrecacheMissing: [],
    duplicateFunctionNames: [],
  },
  frontC: {
    abbrevHits: [],
    mixedCurrencyTemplates: [],
    rawDevUnitsInUi: [],
  },
  frontD: {
    classStatChecks: [],
    monteCarlo: {},
    edgeCaseIssues: [],
  },
  frontFStatic: {
    xssRiskHits: [],
    secretHits: [],
  },
  frontG: {
    setIntervalWithoutClear: [],
    shadowBlurInRender: [],
    unboundedArraysHint: [],
    newImageInRender: [],
  },
};

// ============================================================================
// FRONT A1: SYNTAX CHECK 100% JS / SW / SCRIPTS
// ============================================================================
for (const f of [...jsFiles, path.join(ROOT, 'sw.js'), ...scriptFiles]) {
  if (!fs.existsSync(f)) continue;
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    REPORT.frontA.syntaxErrors.push({ file: rel(f), error: String(err.stderr || err.message).slice(0, 300) });
  }
}

// ============================================================================
// FRONT A2: STATIC ESM IMPORT / EXPORT + UNIMPORTED MODULE GRAPH
// ============================================================================
const exportsByFile = new Map();
const importedTargets = new Set();

function extractExports(code) {
  const names = new Set();
  const rxDecl = /export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = rxDecl.exec(code))) names.add(m[1]);
  const rxList = /export\s*\{([^}]+)\}/g;
  while ((m = rxList.exec(code))) {
    for (const part of m[1].split(',')) {
      const clean = part.trim();
      if (!clean) continue;
      const asMatch = clean.match(/\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
      names.add(asMatch ? asMatch[1] : clean.split(/\s+/)[0]);
    }
  }
  if (/export\s+default\b/.test(code)) names.add('default');
  if (/export\s+\*\s+from\b/.test(code)) names.add('*reexport*');
  return names;
}

for (const f of jsFiles) {
  const code = fs.readFileSync(f, 'utf8');
  exportsByFile.set(rel(f), extractExports(code));
}

// Seed HTML entrypoints
for (const hf of htmlFiles) {
  const txt = fs.readFileSync(hf, 'utf8');
  const rxSrc = /(?:src|href)=["']([^"']+\.js)(?:\?[^"']*)?["']/g;
  let m;
  while ((m = rxSrc.exec(txt))) {
    const clean = m[1].replace(/^\.\//, '').replace(/^\//, '');
    importedTargets.add(clean);
  }
}

for (const f of jsFiles) {
  const code = fs.readFileSync(f, 'utf8');
  const dir = path.dirname(f);
  // Static imports (including multiline `import {\n...\n} from '...'`)
  const rxImp = /import\s+(?:([\s\S]*?)\s+from\s+)?['"](\.[^'"]+)['"]/g;
  let m;
  while ((m = rxImp.exec(code))) {
    const spec = m[1] || '';
    if (spec.includes(';')) continue;
    const rawTarget = m[2];
    const resolved = path.resolve(dir, rawTarget);
    const relTarget = rel(resolved);
    importedTargets.add(relTarget);
    if (!fs.existsSync(resolved)) {
      REPORT.frontA.missingImports.push({ file: rel(f), target: rawTarget, resolved: relTarget });
      continue;
    }
    const namedBlock = spec.match(/\{([^}]+)\}/);
    if (namedBlock) {
      const targetExports = exportsByFile.get(relTarget);
      if (targetExports && !targetExports.has('*reexport*')) {
        for (const item of namedBlock[1].split(',')) {
          const clean = item.trim();
          if (!clean) continue;
          const origName = clean.split(/\s+as\s+/)[0].trim();
          if (origName && !targetExports.has(origName)) {
            REPORT.frontA.missingNamedExports.push({ file: rel(f), symbol: origName, from: relTarget });
          }
        }
      }
    }
  }
  // Dynamic imports
  const rxDyn = /import\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  while ((m = rxDyn.exec(code))) {
    const resolved = path.resolve(dir, m[1]);
    importedTargets.add(rel(resolved));
    if (!fs.existsSync(resolved)) {
      REPORT.frontA.missingImports.push({ file: rel(f), target: m[1], resolved: rel(resolved), dynamic: true });
    }
  }
  // Worker scripts
  const rxWorker = /new\s+Worker\(\s*['"]([^'"]+)['"]/g;
  while ((m = rxWorker.exec(code))) {
    const clean = m[1].replace(/^\.\//, '').replace(/^\//, '');
    importedTargets.add(clean);
  }
}

for (const f of jsFiles) {
  const rf = rel(f);
  if (!importedTargets.has(rf)) {
    REPORT.frontA.unimportedJsFiles.push(rf);
  }
}

// ============================================================================
// FRONT A3: ASSET 404 SCANNER & SW.JS PRECACHE CHECK
// ============================================================================
const assetRx = /['"`](assets\/(?:sprites|audio|icons|images)\/[A-Za-z0-9_./-]+\.(?:png|jpg|jpeg|webp|svg|mp3|wav|ogg|json))['"`]/g;
const checkedAssets = new Set();
for (const f of [...jsFiles, ...cssFiles, ...htmlFiles]) {
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = assetRx.exec(txt))) {
    const p = m[1];
    if (p.includes('${')) continue;
    const key = `${rel(f)}|${p}`;
    if (checkedAssets.has(key)) continue;
    checkedAssets.add(key);
    if (!fs.existsSync(path.join(ROOT, p))) {
      REPORT.frontA.missingAssetPaths.push({ file: rel(f), asset: p });
    }
  }
}

const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const swUrlRx = /['"]([A-Za-z0-9_./-]+\.(?:css|js|html|json))['"]/g;
let sm;
while ((sm = swUrlRx.exec(swText))) {
  const p = sm[1];
  if (p.startsWith('dtdl-') || p.includes('supabase') || p === 'version.json' || p === 'sw.js' || p === 'live-release.json') continue;
  if (p.includes('/') && !fs.existsSync(path.join(ROOT, p))) {
    REPORT.frontA.swPrecacheMissing.push(p);
  }
}

// ============================================================================
// FRONT C (STATIC): ABBREVIATIONS, MIXED CURRENCY & RAW DEV UNITS IN UI
// ============================================================================
const uiScanFiles = jsFiles.filter((f) => {
  const r = rel(f);
  return r.startsWith('js/systems/') || r.startsWith('js/core/') || r.startsWith('js/render/');
});
for (const f of uiScanFiles) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const ln = idx + 1;
    // Skip pure comments
    if (/^\s*\/\//.test(line)) return;
    // Check visible string literals for raw abbreviations like "KNB", "Hạ/viên", "Th·", "ĐH:", "Tầm 420px"
    if (/[`'"][^`'"]*\b(KNB|Hạ\/viên|Th·|LTHP|LTTP)\b[^`'"]*[`'"]/.test(line)) {
      REPORT.frontC.abbrevHits.push({ file: rel(f), line: ln, text: line.trim().slice(0, 140) });
    }
    // Check raw px inside Vietnamese visible strings (excluding CSS style/px props)
    if (/[`'"][^`'"]*(?:Tầm|cách|khoảng|xa quá|bán kính)\s+[^`'"]*\d+\s*px[^`'"]*[`'"]/i.test(line)) {
      REPORT.frontC.rawDevUnitsInUi.push({ file: rel(f), line: ln, text: line.trim().slice(0, 140) });
    }
  });
}

// ============================================================================
// FRONT F (STATIC): XSS RISK (UNESCAPED INTERPOLATION INTO HTML) & SECRETS
// ============================================================================
for (const f of uiScanFiles) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (/^\s*\/\//.test(line)) return;
    // Look for direct unescaped player/sect/chat/item names inside HTML templates
    if (/<[^>]+>.*\$\{(?:P\.name|G\.P\.name|sect\.name|msg\.sender|msg\.text|m\.sender|m\.text|rp\.name|partnerName|sellerName|buyerName)\}/.test(line)) {
      REPORT.frontFStatic.xssRiskHits.push({ file: rel(f), line: idx + 1, text: line.trim().slice(0, 140) });
    }
  });
}
const secretRx = /(service_role|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{30,}|postgres:\/\/[^'"\s]+|sk-[A-Za-z0-9]{24,})/;
for (const f of [...jsFiles, ...sqlFiles, ...htmlFiles]) {
  const txt = fs.readFileSync(f, 'utf8');
  if (secretRx.test(txt)) {
    // Allow public Supabase anon key only in supabaseCloud.js
    const isAnonOnly = rel(f) === 'js/services/supabaseCloud.js' && !/service_role/.test(txt);
    if (!isAnonOnly) REPORT.frontFStatic.secretHits.push({ file: rel(f) });
  }
}

// ============================================================================
// FRONT G: RESOURCE LEAKS & PERFORMANCE ANTI-PATTERNS
// ============================================================================
for (const f of jsFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  const setIv = (txt.match(/\bsetInterval\s*\(/g) || []).length;
  const clrIv = (txt.match(/\bclearInterval\s*\(/g) || []).length;
  if (setIv > 0 && clrIv === 0) {
    REPORT.frontG.setIntervalWithoutClear.push({ file: rel(f), setIntervalCount: setIv });
  }
  if (rel(f).startsWith('js/render/')) {
    const blurHits = (txt.match(/shadowBlur\s*=/g) || []).length;
    if (blurHits > 0) REPORT.frontG.shadowBlurInRender.push({ file: rel(f), count: blurHits });
    const imgHits = (txt.match(/new\s+Image\s*\(/g) || []).length;
    if (imgHits > 0) REPORT.frontG.newImageInRender.push({ file: rel(f), count: imgHits });
  }
}

// ============================================================================
// FRONT D: RUNTIME MATH, 23-CLASS STAT AUDIT & 10,000-TRIAL MONTE CARLO
// ============================================================================
const { FACTIONS } = await import('../js/config/factions.js');
const { createPlayer, recalcStats, computeDaoHanh, resolveAdaptiveDamageChannel } = await import('../js/entities/player.js');
const { rollMobItemDrop, makeItem, makeMaterial, isMagicWeaponItem } = await import('../js/config/items.js');
const { FURNACES_32 } = await import('../js/config/furnaces.js');
const {
  rollMobLinhThachHaPhamDrop,
  rollOreLinhThachHaPhamDrop,
  rollBossChestDiamondDrop,
} = await import('../js/config/balanceConstants.js');
const { attemptEnhance, ENHANCE_TABLE } = await import('../js/systems/forging.js');
const { resolveAlchemyBrew, PILL_RECIPES } = await import('../js/systems/alchemy.js');
const { BOUNTY_QUESTS_50, rollDailyBountiesForPlayer } = await import('../js/data/bountyQuests50.js');
const { rollDailyQuestsForPlayer } = await import('../js/systems/dailyAndBountySystem.js');
const { MAIN_QUESTS, SIDE_QUESTS } = await import('../js/config/quests.js');
const { LAND_TIERS, HOUSE_TIERS, DECOR_CATALOG } = await import('../js/systems/homestead.js');
const { CROP_DEFS } = await import('../js/systems/farming.js');
const isSingleDenominationGold = (n) => {
  const v = Math.round(Number(n) || 0);
  return v <= 0 || v < 100 || v % 100 === 0;
};

// Single-denomination price/reward audit across configs
REPORT.frontD.mixedDenomConfigs = {
  furnaces: FURNACES_32.filter((f) => !isSingleDenominationGold(f.basePrice)).map((f) => ({ id: f.id, name: f.name, basePrice: f.basePrice })),
  mainQuests: (MAIN_QUESTS || []).filter((q) => (q.rw?.gold || 0) > 0 && !isSingleDenominationGold(q.rw.gold)).map((q) => ({ id: q.id, n: q.n, gold: q.rw.gold })),
  sideQuests: (SIDE_QUESTS || []).filter((q) => (q.rw?.gold || 0) > 0 && !isSingleDenominationGold(q.rw.gold)).map((q) => ({ id: q.id, n: q.n, gold: q.rw.gold })),
  bounties: BOUNTY_QUESTS_50.filter((b) => (b.rewardGold || 0) > 0 && !isSingleDenominationGold(b.rewardGold)).map((b) => ({ id: b.id, title: b.title, rewardGold: b.rewardGold })),
  homesteadLand: LAND_TIERS.filter((l) => !isSingleDenominationGold(l.cost)).map((l) => ({ tier: l.tier, name: l.name, cost: l.cost })),
  homesteadHouse: HOUSE_TIERS.filter((h) => !isSingleDenominationGold(h.gold)).map((h) => ({ tier: h.tier, name: h.name, gold: h.gold })),
  homesteadDecor: DECOR_CATALOG.filter((d) => !isSingleDenominationGold(d.price)).map((d) => ({ kind: d.kind, name: d.name, price: d.price })),
  crops: Object.values(CROP_DEFS || {}).filter((c) => (c.seedPrice > 0 && !isSingleDenominationGold(c.seedPrice)) || (c.sellPrice > 0 && !isSingleDenominationGold(c.sellPrice))).map((c) => ({ id: c.id, name: c.name, seedPrice: c.seedPrice, sellPrice: c.sellPrice })),
};

// Check all 23 classes across key levels [1, 8, 63, 64, 112]
for (const fac of FACTIONS) {
  for (const lv of [1, 8, 63, 64, 112]) {
    const P = createPlayer('AuditHero', fac.id);
    P.lv = lv;
    P.factionId = fac.id;
    recalcStats(P, fac);
    const snap1 = { mhp: P.mhp, mmp: P.mmp, pp: P.physicalPower, mp: P.magicPower, pd: P.physicalDef, md: P.magicDef };
    recalcStats(P, fac); // idempotency check
    const dh = computeDaoHanh(P);
    const ch = resolveAdaptiveDamageChannel(P);
    const bad = [];
    for (const k of ['mhp', 'mmp', 'physicalPower', 'magicPower', 'physicalDef', 'magicDef']) {
      if (!Number.isFinite(P[k]) || P[k] <= 0) bad.push(`${k}=${P[k]}`);
    }
    if (P.mhp !== snap1.mhp || P.physicalPower !== snap1.pp || P.magicPower !== snap1.mp) bad.push('recalcStats_not_idempotent');
    if (!Number.isFinite(dh) || dh <= 0) bad.push(`daoHanh=${dh}`);
    if (!ch || !['physical', 'magic'].includes(ch.damageType)) bad.push(`channel=${JSON.stringify(ch)}`);
    if (lv === 1 && fac.id === 'cuubaoluuly' && ch.damageType !== 'magic') {
      bad.push(`lv1_tie_breaker_picked_${ch.damageType}_for_magic_class(phys=${ch.physPower},mag=${ch.magicPower})`);
    }
    if (bad.length) REPORT.frontD.classStatChecks.push({ classId: fac.id, lv, issues: bad });
  }
}

// Monte Carlo 10,000 trials
const N = 10000;
{
  let drops = 0, raw = 0, gear = 0, wep = 0, man = 0, pills = 0, magicPhysLeaks = 0;
  for (let i = 0; i < N; i++) {
    const it = rollMobItemDrop(45);
    if (!it) continue;
    drops++;
    if (it.dropCategory === 'raw_material') raw++;
    else if (it.dropCategory === 'low_gear') gear++;
    else if (it.dropCategory === 'low_weapon') {
      wep++;
      if (isMagicWeaponItem(it) && ((it.stats?.physicalPower || 0) > 0 || (it.stats?.atk || 0) > 0)) magicPhysLeaks++;
    } else if (it.dropCategory === 'low_manual') man++;
    if (it.isCraftedPill || it.kind === 'hp_pill' || it.kind === 'mp_pill') pills++;
  }
  REPORT.frontD.monteCarlo.mobItemDrop = {
    trials: N, dropPct: +(drops / N * 100).toFixed(2),
    rawSharePct: +(raw / Math.max(1, drops) * 100).toFixed(2),
    gear, wep, man, pills, magicPhysLeaks,
  };
}
{
  let hits = 0, badAmt = 0;
  for (let i = 0; i < N; i++) {
    const g = rollMobLinhThachHaPhamDrop();
    if (g > 0) { hits++; if (g !== 1) badAmt++; }
  }
  REPORT.frontD.monteCarlo.mobStoneDrop = { trials: N, hitPct: +(hits / N * 100).toFixed(2), badAmt };
}
{
  let lowBand = 0, highBand = 0, over10 = 0;
  for (let i = 0; i < N; i++) {
    const g = rollOreLinhThachHaPhamDrop();
    if (g >= 2 && g <= 3) lowBand++;
    if (g > 3 && g <= 10) highBand++;
    if (g > 10 || g < 2) over10++;
  }
  REPORT.frontD.monteCarlo.oreDrop = { trials: N, band2to3Pct: +(lowBand / N * 100).toFixed(2), band4to10Pct: +(highBand / N * 100).toFixed(2), outOfRange: over10 };
}
{
  let bossHits = 0, floorHits = 0;
  for (let i = 0; i < N; i++) {
    if (rollBossChestDiamondDrop(5, 'boss') > 0) bossHits++;
    if (rollBossChestDiamondDrop(5, 'floor') > 0) floorHits++;
  }
  REPORT.frontD.monteCarlo.bossDiamond = { trials: N, bossPct: +(bossHits / N * 100).toFixed(2), floorPct: +(floorHits / N * 100).toFixed(2) };
}
{
  // Forge +6 -> +7 (40% expected, drop1 on fail without charm)
  let ok7 = 0, drop7 = 0, badState = 0;
  for (let i = 0; i < N; i++) {
    const P = createPlayer('ForgeTest', 'thatsatkiem');
    P.gold = 999999;
    P.bag = [makeMaterial('enhance_stone', 99)];
    const sw = makeItem(3, 'weapon', 'sword');
    sw.enh = 6;
    const res = attemptEnhance(P, sw, false);
    if (res.success) { ok7++; if (sw.enh !== 7) badState++; }
    else { if (sw.enh === 5) drop7++; else badState++; }
  }
  REPORT.frontD.monteCarlo.forgePlus7 = {
    trials: N,
    expectedPct: ENHANCE_TABLE[7].rate,
    actualSuccessPct: +(ok7 / N * 100).toFixed(2),
    failDropTo5Pct: +(drop7 / N * 100).toFixed(2),
    badState,
  };
}
{
  // Alchemy brew (Alchemist vs Warrior)
  const rec = PILL_RECIPES[0];
  let alchWaste = 0, warWaste = 0, nanCount = 0;
  for (let i = 0; i < 2000; i++) {
    const pAlch = createPlayer('Alch', 'duocvuong');
    pAlch.attrs = { str: 5, spi: 30, con: 5, agi: 8, men: 30 };
    pAlch.gold = 9999;
    pAlch.bag = [makeMaterial('herb_100', 99), makeMaterial('herb_1000', 99), makeMaterial('raw_linh_grass', 99)];
    const rA = resolveAlchemyBrew(pAlch, rec, 0.85);
    if (rA.qualityKey === 'waste') alchWaste++;
    if (!rA.ok) nanCount++;

    const pWar = createPlayer('War', 'haothienchuy');
    pWar.attrs = { str: 40, spi: 5, con: 40, agi: 8, men: 5 };
    pWar.gold = 9999;
    pWar.bag = [makeMaterial('herb_100', 99), makeMaterial('herb_1000', 99), makeMaterial('raw_linh_grass', 99)];
    const rW = resolveAlchemyBrew(pWar, rec, 0.50);
    if (rW.qualityKey === 'waste') warWaste++;
  }
  REPORT.frontD.monteCarlo.alchemyBrew = {
    trialsPerRole: 2000,
    alchemistWastePct: +(alchWaste / 2000 * 100).toFixed(2),
    warriorWastePct: +(warWaste / 2000 * 100).toFixed(2),
    errors: nanCount,
  };
}
{
  // Bounty50 + Daily4 across 5,000 player/day seeds
  let bountyDup = 0, dailyDup = 0, over5Star = 0;
  for (let i = 0; i < 5000; i++) {
    const b = rollDailyBountiesForPlayer(`u_${i}`, `2026-12-${(i % 28) + 1}`);
    if (b.length !== 5 || new Set(b.map((x) => x.id)).size !== 5) bountyDup++;
    if (b.filter((x) => x.stars === 5).length > 1) over5Star++;
    const d = rollDailyQuestsForPlayer(`u_${i}`, `2026-12-${(i % 28) + 1}`);
    if (d.length !== 4 || new Set(d.map((x) => x.id)).size !== 4) dailyDup++;
  }
  REPORT.frontD.monteCarlo.bountyAndDaily = { trials: 5000, bountyDup, over5Star, dailyDup, poolSize: BOUNTY_QUESTS_50.length };
}

fs.mkdirSync(path.join(ROOT, 'tmp_audit_shots'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'tmp_audit_shots', 'static_and_math_audit.json'), JSON.stringify(REPORT, null, 2));
console.log(JSON.stringify({
  counts: REPORT.counts,
  syntaxErrors: REPORT.frontA.syntaxErrors.length,
  missingImports: REPORT.frontA.missingImports.length,
  missingNamedExports: REPORT.frontA.missingNamedExports.length,
  missingAssetPaths: REPORT.frontA.missingAssetPaths.length,
  unimportedJsFiles: REPORT.frontA.unimportedJsFiles,
  swPrecacheMissing: REPORT.frontA.swPrecacheMissing,
  abbrevHits: REPORT.frontC.abbrevHits.length,
  rawDevUnitsInUi: REPORT.frontC.rawDevUnitsInUi.length,
  classStatIssues: REPORT.frontD.classStatChecks,
  mixedDenomConfigs: REPORT.frontD.mixedDenomConfigs,
  xssRiskHits: REPORT.frontFStatic.xssRiskHits.length,
  secretHits: REPORT.frontFStatic.secretHits.length,
  setIntervalWithoutClear: REPORT.frontG.setIntervalWithoutClear,
  shadowBlurInRender: REPORT.frontG.shadowBlurInRender.length,
  monteCarlo: REPORT.frontD.monteCarlo,
}, null, 2));
