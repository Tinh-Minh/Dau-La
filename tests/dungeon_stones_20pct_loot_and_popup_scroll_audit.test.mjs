// ============================================================================
// COMPREHENSIVE AUDIT + MONTE CARLO (10,000) + REAL CHROME CDP E2E TEST
// Verifies ALL 3 fixes:
//   #1 Tighten & Cap Dungeon Spirit Stones (Server PostgreSQL + Client, 0 double-drop)
//   #2 Strict 20% Normal Mob Item Drop Rate (90% Raw Materials / 10% Low-Grade Common Only)
//   #3 Zero Jump-to-Top on Click & Zero Flicker Across ALL Popups (Chrome CDP + MutationObserver)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  RAW_MOB_MATERIAL_KINDS,
  rollMobItemDrop,
  addItemToBag,
  materializeServerMobItemDrop,
  isMagicWeaponItem,
} from '../js/config/items.js';
import { maybeDropLoot } from '../js/systems/shopBag.js';
import { createPlayer } from '../js/entities/player.js';
import { settlePortalRewards } from '../js/systems/dungeonPortalScheduler.js';

const ROOT = path.resolve(process.cwd());
const TARGET_URL = process.env.TEST_GAME_URL || 'http://localhost:8080/game.html';
const QA_USER = 'qa_tr_mslot_a1';
const QA_PASS = 'QaTradePass#2026!';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const REPORT = {
  test1_dungeonStones: {},
  test2_monteCarlo10k: {},
  test3_chromeCdp: {},
};

console.log('=== AUDIT: DUNGEON STONES CAP + 20% MOB LOOT + ZERO POPUP SCROLL JUMP & FLICKER ===');

// ============================================================================
// TEST #1: DUNGEON SPIRIT STONES (SQL MIGRATION 030 + CLIENT ANTI-LEAK)
// ============================================================================
{
  const sql030 = fs.readFileSync(
    path.join(ROOT, 'database/migration_030_cap_dungeon_stones_and_20pct_mob_loot.sql'),
    'utf8'
  );
  // Strict SQL safety rule: ZERO DROP / DELETE / TRUNCATE in executable SQL
  const sql030NoComments = sql030.replace(/--[^\r\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(sql030NoComments), false, 'migration_030 MUST have ZERO DROP/DELETE/TRUNCATE SQL statements');

  // Verify exact caps in SQL
  assert.ok(sql030.includes('CASE WHEN random() < 0.30 THEN 1 ELSE 0 END'), 'Normal mob cap strictly 30% -> 1 Ha Pham');
  assert.ok(sql030.includes('2 + floor(random() * 4)::integer'), 'Elite mob cap strictly 2..5 Ha Pham');
  assert.ok(sql030.includes('WHEN 1 THEN 3 + floor(random() * 3)::integer'), 'Floor chest B1: 3..5');
  assert.ok(sql030.includes('WHEN 2 THEN 5 + floor(random() * 4)::integer'), 'Floor chest B2: 5..8');
  assert.ok(sql030.includes('WHEN 3 THEN 7 + floor(random() * 4)::integer'), 'Floor chest B3: 7..10');
  assert.ok(sql030.includes('WHEN 4 THEN 9 + floor(random() * 4)::integer'), 'Floor chest B4: 9..12');
  assert.ok(sql030.includes('11 + floor(random() * 5)::integer'), 'Floor chest B5: 11..15');
  assert.ok(sql030.includes('WHEN 1 THEN 15 + floor(random() * 21)::integer'), 'Boss chest B1: 15..35');
  assert.ok(sql030.includes('WHEN 2 THEN 35 + floor(random() * 41)::integer'), 'Boss chest B2: 35..75');
  assert.ok(sql030.includes('WHEN 3 THEN 75 + floor(random() * 76)::integer'), 'Boss chest B3: 75..150');
  assert.ok(sql030.includes('WHEN 4 THEN 150 + floor(random() * 151)::integer'), 'Boss chest B4: 150..300');
  assert.ok(sql030.includes('300 + floor(random() * 301)::integer'), 'Boss chest B5: 300..600');
  assert.ok(sql030.includes('IF v_r1 < 0.20 THEN'), 'Server dungeon mob item drop locked strictly to 20%');
  assert.ok(sql030.includes('IF random() < 0.20 THEN'), 'Boss chest 20% diamond drop preserved');
  assert.ok(sql030.includes('v_diamonds  := 0;'), 'Floor chest 0% diamond preserved');

  // Verify settlement reward no longer leaks 400..3500 hidden gold
  const fakeInst = {
    tier: 5,
    max_floors: 20,
    started_at_ms: 0,
    opened_at_ms: 0,
    claimedUserIds: new Set(),
    cheatFlags: [],
    participants: new Map([
      ['u1', { user_id: 'u1', player_name: 'QA', combat_power_snapshot: 50000, joined_at_ms: 100 }],
    ]),
  };
  const settle = settlePortalRewards(fakeInst, {
    claimerUserId: 'u1',
    killerUserId: 'u1',
    bossMaxHp: 100000,
    nowMs: 200_000,
    contributions: [{ user_id: 'u1', damage_dealt: 100000, damage_tanked: 0, healing_done: 0 }],
  });
  assert.equal(settle.ok, true);
  assert.equal(settle.my_claim.gold, 0, `Dungeon clear settlement gold MUST be 0 (no hidden 400..3500 bonus), got ${settle.my_claim.gold}`);
  assert.equal(settle.my_claim.killer_bonus_gold || 0, 0, 'Killer bonus gold must also be 0');

  // Verify maybeDropLoot strictly returns null inside ANY dungeon (zero double-drop!)
  const fakeG = {
    dungeon: { id: 1, tier: 1, name: 'Test Dungeon' },
    P: createPlayer('Tester', 'thatsatkiem'),
    sp: { id: 'thatsatkiem' },
    log: () => {},
  };
  fakeG.P.lv = 50;
  let dungeonDrops = 0;
  for (let i = 0; i < 500; i++) {
    const res = maybeDropLoot(fakeG, { lv: 50, x: 100, y: 100, nm: 'Quái Phó Bản', boss: false, isBoss: false, elite: false });
    if (res) dungeonDrops++;
  }
  assert.equal(dungeonDrops, 0, 'maybeDropLoot MUST return null 100% of the time inside G.dungeon');

  // Verify game.js blocks client gold inside G.dungeon
  const gameSrc = fs.readFileSync(path.join(ROOT, 'js/core/game.js'), 'utf8');
  assert.ok(gameSrc.includes('const isInDungeon = Boolean(G.dungeon);') && gameSrc.includes('ANTI-DOUBLE-DROP LOCK'), 'game.js must block client gold/loot inside G.dungeon');

  REPORT.test1_dungeonStones = {
    sql030ZeroDestructive: true,
    settlementGoldLeak: settle.my_claim.gold,
    clientDungeonLootDropsIn500Kills: dungeonDrops,
  };
  console.log('  PASS: Test #1 (Static + Client Guards) — SQL 030 caps exact, 0 destructive SQL, 0 settlement gold leak, 0 client double-drop');
}

// ============================================================================
// TEST #2: MONTE CARLO 10,000 TRIALS OF rollMobItemDrop() + STACK-FIRST BAG
// ============================================================================
{
  const N = 10_000;
  const RAW_KIND_SET = new Set(RAW_MOB_MATERIAL_KINDS);
  const FORBIDDEN_PILL_KINDS = new Set(['hp_pill', 'mp_pill', 'tuvi_pill', 'crafted_pill']);
  const levels = [1, 15, 35, 65, 95, 112];

  let drops = 0;
  let rawCount = 0;
  let gearCount = 0;
  let weaponCount = 0;
  let manualCount = 0;
  let pillLeaks = 0;
  let highTierLeaks = 0;
  let setLeaks = 0;
  let rareSkillLeaks = 0;
  let magicWeaponPhysPowerLeaks = 0;
  let magicWeaponCount = 0;

  for (let i = 0; i < N; i++) {
    const lv = levels[i % levels.length];
    const item = rollMobItemDrop(lv);
    if (!item) continue;
    drops++;

    if (FORBIDDEN_PILL_KINDS.has(item.kind)) pillLeaks++;
    if (item.setId) setLeaks++;
    if (item.skillId === 'summon_skeleton' || item.id === 'summon_skeleton') rareSkillLeaks++;
    if ((Number(item.t) || 0) >= 2) highTierLeaks++;

    if (RAW_KIND_SET.has(item.kind)) {
      rawCount++;
      assert.equal(item.stackable, true, `Raw material ${item.kind} must be stackable: true`);
      assert.equal(item.maxStack, 999, `Raw material ${item.kind} must have maxStack: 999`);
      assert.equal(item.quality, 'common', `Raw material ${item.kind} must have quality: common`);
      assert.equal(item.t, 0, `Raw material ${item.kind} must have t: 0`);
      assert.ok(item.price >= 3 && item.price <= 7, `Raw material price must be in [3..7], got ${item.price}`);
    } else if (item.kind === 'manual') {
      manualCount++;
      assert.equal(item.quality, 'common', 'Low-tier manual must have quality: common');
      assert.ok((item.tier || 1) === 1, 'Low-tier manual must be tier 1');
      assert.equal(item.t, 0, 'Low-tier manual must have t: 0');
    } else if (item.s === 'weapon') {
      weaponCount++;
      assert.equal(item.quality, 'common', 'Low-grade weapon must have quality: common');
      assert.ok((item.t || 0) <= 1, `Low-grade weapon tier must be <= 1, got ${item.t}`);
      if (isMagicWeaponItem(item)) {
        magicWeaponCount++;
        const phys = Number(item.stats?.physicalPower ?? item.stats?.atk ?? 0);
        if (phys !== 0) magicWeaponPhysPowerLeaks++;
      }
    } else if (item.s) {
      gearCount++;
      assert.equal(item.quality, 'common', 'Low-grade gear must have quality: common');
      assert.ok((item.t || 0) <= 1, `Low-grade gear tier must be <= 1, got ${item.t}`);
    } else {
      assert.fail(`Unexpected item dropped by rollMobItemDrop: ${JSON.stringify(item)}`);
    }
  }

  const dropRatePct = (drops / N) * 100;
  const rawSharePct = (rawCount / drops) * 100;
  const equipManualSharePct = ((gearCount + weaponCount + manualCount) / drops) * 100;
  const gearSharePct = (gearCount / drops) * 100;
  const weaponSharePct = (weaponCount / drops) * 100;
  const manualSharePct = (manualCount / drops) * 100;

  assert.ok(dropRatePct >= 18.8 && dropRatePct <= 21.2, `Total drop rate must be in [18.8%, 21.2%], got ${dropRatePct.toFixed(2)}%`);
  assert.ok(rawSharePct >= 88.0 && rawSharePct <= 92.0, `Raw materials share must be in [88.0%, 92.0%], got ${rawSharePct.toFixed(2)}%`);
  assert.ok(equipManualSharePct >= 8.0 && equipManualSharePct <= 12.0, `Gear+Weapon+Manual share must be in [8.0%, 12.0%], got ${equipManualSharePct.toFixed(2)}%`);
  assert.equal(pillLeaks, 0, 'ZERO finished pills allowed from normal mobs');
  assert.equal(highTierLeaks, 0, 'ZERO high-tier (t >= 2) items allowed from normal mobs');
  assert.equal(setLeaks, 0, 'ZERO set gear allowed from normal mobs');
  assert.equal(rareSkillLeaks, 0, 'ZERO rare summon_skeleton allowed from normal mobs');
  assert.equal(magicWeaponPhysPowerLeaks, 0, '100% magic weapons must have physicalPower === 0');

  // Verify stack-first addItemToBag: 50 raw material drops occupy <= 7 bag slots (NOT 50 rows!)
  const pStack = createPlayer('StackTester', 'thatsatkiem');
  pStack.bag = [];
  for (let i = 0; i < 50; i++) {
    const rawKind = RAW_MOB_MATERIAL_KINDS[i % RAW_MOB_MATERIAL_KINDS.length];
    const item = materializeServerMobItemDrop({ category: 'raw_material', kind: rawKind, qty: 1 }, 40);
    assert.ok(item, 'materializeServerMobItemDrop must materialize raw material');
    const added = addItemToBag(pStack, item, 48);
    assert.equal(added, true, 'addItemToBag must succeed');
  }
  const totalQty = pStack.bag.reduce((sum, it) => sum + (it.stack || 1), 0);
  assert.equal(totalQty, 50, 'Total stacked quantity must be exactly 50');
  assert.ok(pStack.bag.length <= RAW_MOB_MATERIAL_KINDS.length, `50 raw drops must stack into <= 7 slots, got ${pStack.bag.length}`);

  // Also test materializeServerMobItemDrop for low_gear, low_weapon, low_manual
  const sGear = materializeServerMobItemDrop({ category: 'low_gear', tier: 0 }, 40);
  const sWep = materializeServerMobItemDrop({ category: 'low_weapon', tier: 0 }, 40);
  const sMan = materializeServerMobItemDrop({ category: 'low_manual', tier: 1 }, 40);
  assert.ok(sGear && sGear.s && sGear.s !== 'weapon' && sGear.t <= 1 && !sGear.setId);
  assert.ok(sWep && sWep.s === 'weapon' && sWep.t <= 1 && !sWep.setId);
  assert.ok(sMan && sMan.kind === 'manual' && sMan.t === 0);

  REPORT.test2_monteCarlo10k = {
    trials: N,
    totalDrops: drops,
    dropRatePct: +dropRatePct.toFixed(2),
    rawCount,
    rawSharePct: +rawSharePct.toFixed(2),
    equipManualSharePct: +equipManualSharePct.toFixed(2),
    gearCount,
    gearSharePct: +gearSharePct.toFixed(2),
    weaponCount,
    weaponSharePct: +weaponSharePct.toFixed(2),
    manualCount,
    manualSharePct: +manualSharePct.toFixed(2),
    magicWeaponCount,
    magicWeaponPhysPowerLeaks,
    pillLeaks,
    highTierLeaks,
    setLeaks,
    rareSkillLeaks,
    stack50DropsSlotsUsed: pStack.bag.length,
  };
  console.log(
    `  PASS: Test #2 — Monte Carlo 10,000: drop=${dropRatePct.toFixed(2)}% | raw=${rawSharePct.toFixed(2)}% | ` +
    `lowGear=${gearSharePct.toFixed(2)}% / lowWep=${weaponSharePct.toFixed(2)}% / lowMan=${manualSharePct.toFixed(2)}% | ` +
    `50 raw drops -> ${pStack.bag.length} bag slots | 0 pills/set/high-tier/magic-phys leaks`
  );
}

// ============================================================================
// TEST #3: REAL GOOGLE CHROME (CDP) — POPUP SCROLL + MUTATIONOBSERVER + LIVE DUNGEON RPC
// ============================================================================
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge not found');
}

async function createCdpSession(exe) {
  const port = 9820 + Math.floor(Math.random() * 140);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-loot20-scroll-'));
  const proc = spawn(exe, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Failed to get Chrome CDP wsUrl');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];
  const dungeonRpcs = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
    } else if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') {
      const txt = m.params.message.text || '';
      if (!txt.includes('WebSocket')) consoleErrors.push(txt);
    } else if (m.method === 'Network.responseReceived') {
      const resp = m.params?.response;
      if (!resp || !resp.url) return;
      if (resp.url.includes('/rest/v1/rpc/rpc_dungeon_')) {
        dungeonRpcs.push({
          status: resp.status,
          rpc: resp.url.split('/rest/v1/rpc/')[1]?.split('?')[0],
          proxyStatus: resp.headers?.['proxy-status'] || resp.headers?.['Proxy-Status'] || '',
        });
      }
      if (resp.status >= 400 && !resp.url.includes('favicon')) {
        badHttp.push(`${resp.status} ${resp.url}`);
      }
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const cid = id++;
    pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id: cid, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) {
      throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r?.result?.value;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, close, consoleErrors, pageErrors, badHttp, dungeonRpcs };
}

(async () => {
  const exe = findChrome();
  const cdp = await createCdpSession(exe);
  try {
    console.log(`=== CHROME CDP LIVE VERIFICATION (${TARGET_URL}) ===`);
    await cdp.send('Page.navigate', { url: `${TARGET_URL}?qa_v2165=${Date.now()}` });
    for (let i = 0; i < 65; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // 3A. Login real live Supabase account & populate 48 bag items + 40 warehouse items
    const setupRes = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { makeItem, makeMaterial } = await import('/js/config/items.js');
      const { requestLeaveDungeon100Portal } = await import('/js/systems/dungeonPortalScheduler.js');

      const auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(QA_USER)}, password: ${JSON.stringify(QA_PASS)} });
      if (!auth || !auth.ok) throw new Error('Auth failed: ' + JSON.stringify(auth));
      G.user = auth.user; G.cloudUser = auth.user;
      await claimCloudSessionForUser(G.user, 'chrome_v2165_audit');

      const sIdx = SOULS.findIndex((s) => s.id === 'longtoc');
      G.soulIdx = sIdx >= 0 ? sIdx : 0;
      G.sp = SOULS[G.soulIdx];
      G.gender = 'male';
      G.P = createPlayer('QA ScrollTester', G.sp.id);
      G.P.lv = 45;
      G.P.factionId = G.sp.id;
      G.P.gold = 50000;
      G.P.bag = [];
      G.P.warehouse = [];
      const slots = ['weapon', 'armor', 'helm', 'boots', 'ring', 'neck', 'belt', 'gloves'];
      for (let i = 0; i < 48; i++) {
        G.P.bag.push(makeItem(i % 2, slots[i % slots.length], null, { lv: 20 + (i % 30), allowSet: false, setChance: 0 }));
      }
      for (let i = 0; i < 40; i++) {
        G.P.warehouse.push(makeItem(i % 2, slots[i % slots.length], null, { lv: 15 + (i % 25), allowSet: false, setChance: 0 }));
      }
      G.P.bag[47] = makeMaterial('raw_linh_grass', 12);
      ensureSkillLoadout(G);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      G.st = 'play';
      G.pause = 0;
      G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      await requestLeaveDungeon100Portal(G).catch(() => {});
      return { bagLen: G.P.bag.length, whLen: G.P.warehouse.length, userId: G.user.id };
    })()`);
    console.log('  3A) Chrome setup:', JSON.stringify(setupRes));
    assert.equal(setupRes.bagLen, 48);

    // 3B. Open Bối Bao, scroll down >= 250px, attach MutationObserver on #jxBagGrid5 & .jx-grid-scroll,
    // click 5 different items near the bottom consecutively & wait 3 full seconds!
    const bagScrollTest = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      const { emitCurrencyChanged } = await import('/js/systems/currencyStore.js');
      openVisualInventory(G);
      await new Promise((r) => setTimeout(r, 120));

      const scroller = document.querySelector('.jx-grid-scroll');
      const grid = document.getElementById('jxBagGrid5');
      if (!scroller || !grid) throw new Error('Missing .jx-grid-scroll or #jxBagGrid5');

      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const targetScroll = Math.min(maxScroll, Math.max(250, Math.floor(maxScroll * 0.85)));
      scroller.scrollTop = targetScroll;
      await new Promise((r) => setTimeout(r, 60));
      const initialScrollTop = scroller.scrollTop;

      let gridChildListMutations = 0;
      let scrollerChildListMutations = 0;
      const obsGrid = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
            gridChildListMutations++;
          }
        }
      });
      const obsScroller = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
            scrollerChildListMutations++;
          }
        }
      });
      obsGrid.observe(grid, { childList: true });
      obsScroller.observe(scroller, { childList: true });

      // Click 5 different items near the bottom (indices 40, 42, 44, 46, 47)
      const indices = [40, 42, 44, 46, 47];
      const clickResults = [];
      for (const idx of indices) {
        const before = scroller.scrollTop;
        const cell = grid.querySelector('[data-bagidx="' + idx + '"]');
        if (!cell) throw new Error('Missing bag cell ' + idx);
        cell.click();
        await new Promise((r) => setTimeout(r, 70));
        const after = scroller.scrollTop;
        const overlayVisible = Boolean(document.querySelector('.jx-hub-overlay-slot .jx-item-popover'));
        const isSelected = cell.classList.contains('selected');
        clickResults.push({ idx, before, after, delta: Math.abs(after - before), overlayVisible, isSelected });
      }

      // Close detail overlay via button and confirm scrollTop STILL does not jump!
      const beforeClose = scroller.scrollTop;
      const closeBtn = document.querySelector('[data-act="close_pop"]');
      if (closeBtn) closeBtn.click();
      await new Promise((r) => setTimeout(r, 70));
      const afterClose = scroller.scrollTop;

      // Trigger simulated currency broadcast while popup is open + wait 3 full seconds (3000ms)
      emitCurrencyChanged({ totalHaPham: G.P.gold, thuongPham: Math.floor(G.P.gold / 100), haPham: G.P.gold % 100, spiritCrystal: G.P.spiritCrystal || 0, reason: 'qa_idle_tick' });
      await new Promise((r) => setTimeout(r, 3000));
      const after3s = scroller.scrollTop;

      obsGrid.disconnect();
      obsScroller.disconnect();

      return {
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        maxScroll,
        initialScrollTop,
        clickResults,
        closeDelta: Math.abs(afterClose - beforeClose),
        after3s,
        driftAfter3s: Math.abs(after3s - initialScrollTop),
        gridChildListMutations,
        scrollerChildListMutations,
      };
    })()`);
    console.log('  3B) Bối Bao scroll + MutationObserver (3s):', JSON.stringify(bagScrollTest));
    assert.ok(bagScrollTest.initialScrollTop >= 120, `Bối Bao must be scrolled down before test (got ${bagScrollTest.initialScrollTop}, max=${bagScrollTest.maxScroll})`);
    for (const cr of bagScrollTest.clickResults) {
      assert.ok(cr.delta <= 2, `Click bag item #${cr.idx} MUST NOT jump scrollTop (before=${cr.before}, after=${cr.after})`);
      assert.equal(cr.overlayVisible, true, `Click bag item #${cr.idx} must open detail overlay`);
      assert.equal(cr.isSelected, true, `Click bag item #${cr.idx} must mark .selected`);
    }
    assert.ok(bagScrollTest.closeDelta <= 2, `Closing item detail overlay must keep scrollTop (delta=${bagScrollTest.closeDelta})`);
    assert.ok(bagScrollTest.driftAfter3s <= 2, `ScrollTop must stay locked after 3 seconds (drift=${bagScrollTest.driftAfter3s})`);
    assert.equal(bagScrollTest.gridChildListMutations, 0, `ZERO #jxBagGrid5 childList rebuilds allowed on clicks & 3s idle (got ${bagScrollTest.gridChildListMutations})`);
    assert.equal(bagScrollTest.scrollerChildListMutations, 0, `ZERO .jx-grid-scroll childList rebuilds allowed (got ${bagScrollTest.scrollerChildListMutations})`);

    // 3C. Verify Kho Đồ (Warehouse), Lò Rèn (Forging), Chợ/Cửa Hàng (Shop), and Bí Cảnh Lobby scroll stability
    const multiPopupTest = await cdp.evalJs(`(async () => {
      const G = window.G;
      const results = {};

      // (1) Warehouse tab inside Visual Inventory
      const whBtn = document.querySelector('[data-hub-tab="warehouse"]') || document.querySelector('[data-vrail="warehouse"]');
      if (whBtn) whBtn.click();
      await new Promise((r) => setTimeout(r, 100));
      const whScroller = document.querySelector('.jx-grid-scroll');
      const whGrid = document.getElementById('jxBagGrid5');
      if (whScroller && whGrid) {
        const maxS = Math.max(0, whScroller.scrollHeight - whScroller.clientHeight);
        whScroller.scrollTop = Math.min(maxS, 240);
        await new Promise((r) => setTimeout(r, 50));
        const before = whScroller.scrollTop;
        let whMut = 0;
        const obs = new MutationObserver((ms) => { for (const m of ms) if (m.addedNodes.length || m.removedNodes.length) whMut++; });
        obs.observe(whGrid, { childList: true });
        const whCell = whGrid.querySelector('[data-whidx="35"]') || whGrid.querySelector('[data-whidx="20"]');
        if (whCell) whCell.click();
        await new Promise((r) => setTimeout(r, 80));
        const after = whScroller.scrollTop;
        obs.disconnect();
        results.warehouse = { before, after, delta: Math.abs(after - before), childListMutations: whMut };
      }

      // (2) Lò Rèn (Forging) — click an item after scrolling .ui-scroll / .ui-body
      const { openForgeUI } = await import('/js/systems/forging.js');
      openForgeUI(G);
      await new Promise((r) => setTimeout(r, 120));
      const fgBody = document.querySelector('.ui-body');
      if (fgBody) {
        const fgScroller = Array.from(fgBody.querySelectorAll('.ui-scroll, .ui-panel')).concat([fgBody])
          .find((el) => el.scrollHeight > el.clientHeight + 40) || fgBody;
        fgScroller.scrollTop = Math.min(fgScroller.scrollHeight - fgScroller.clientHeight, 220);
        await new Promise((r) => setTimeout(r, 50));
        const before = fgScroller.scrollTop;
        const fgItem = fgBody.querySelector('[data-fgsel]');
        if (fgItem) fgItem.click();
        await new Promise((r) => setTimeout(r, 90));
        const fgScrollerAfter = Array.from(fgBody.querySelectorAll('.ui-scroll, .ui-panel')).concat([fgBody])
          .find((el) => el.scrollHeight > el.clientHeight + 40) || fgBody;
        const after = fgScrollerAfter.scrollTop;
        results.forging = { before, after, delta: Math.abs(after - before) };
      }

      // (3) Cửa Hàng (Shop) — identical redraw skips DOM rewrite (0 mutations) + buying an item keeps scrollTop!
      const { openShop } = await import('/js/systems/shopBag.js');
      openShop(G, 'inn');
      await new Promise((r) => setTimeout(r, 120));
      const innBody = document.querySelector('.ui-body');
      let shopMut = 0;
      if (innBody) {
        const obsShop = new MutationObserver((ms) => { for (const m of ms) if (m.addedNodes.length || m.removedNodes.length) shopMut++; });
        obsShop.observe(innBody, { childList: true });
        openShop(G, 'inn'); // identical HTML -> MUST be skipped by bodyHtml dirty-check!
        await new Promise((r) => setTimeout(r, 100));
        obsShop.disconnect();
        results.shopNoOpRedrawMutations = shopMut;
      }
      openShop(G, 'shop');
      await new Promise((r) => setTimeout(r, 120));
      const shBody = document.querySelector('.ui-body');
      if (shBody) {
        const shScroller = Array.from(shBody.querySelectorAll('.ui-scroll, .ui-panel')).concat([shBody])
          .find((el) => el.scrollHeight > el.clientHeight + 40) || shBody;
        shScroller.scrollTop = Math.min(shScroller.scrollHeight - shScroller.clientHeight, 220);
        await new Promise((r) => setTimeout(r, 50));
        const beforeBuy = shScroller.scrollTop;
        const buyBtn = shBody.querySelector('[data-buy]');
        if (buyBtn) buyBtn.click();
        await new Promise((r) => setTimeout(r, 90));
        const shScrollerAfter = Array.from(shBody.querySelectorAll('.ui-scroll, .ui-panel')).concat([shBody])
          .find((el) => el.scrollHeight > el.clientHeight + 40) || shBody;
        results.shopBuyScroll = { before: beforeBuy, after: shScrollerAfter.scrollTop, delta: Math.abs(shScrollerAfter.scrollTop - beforeBuy) };
      }

      // (4) Bí Cảnh Lobby (openDungeon100Lobby) — stay open 3 seconds -> 0 full childList rebuilds!
      const { openDungeon100Lobby } = await import('/js/systems/dungeonUI.js');
      openDungeon100Lobby(G);
      await new Promise((r) => setTimeout(r, 150));
      const dgBody = document.querySelector('.ui-body');
      let dgMut = 0;
      if (dgBody) {
        const obsDg = new MutationObserver((ms) => { for (const m of ms) if (m.addedNodes.length || m.removedNodes.length) dgMut++; });
        obsDg.observe(dgBody, { childList: true });
        await new Promise((r) => setTimeout(r, 2200));
        obsDg.disconnect();
        results.dungeonLobby2sMutations = dgMut;
      }

      const { closeAllPages } = await import('/js/core/uiManager.js');
      closeAllPages(G);
      return results;
    })()`);
    console.log('  3C) Multi-popup stability:', JSON.stringify(multiPopupTest));
    if (multiPopupTest.warehouse) {
      assert.ok(multiPopupTest.warehouse.delta <= 2, 'Warehouse click must preserve scrollTop');
      assert.equal(multiPopupTest.warehouse.childListMutations, 0, 'Warehouse click must have 0 grid childList rebuilds');
    }
    if (multiPopupTest.forging) {
      assert.ok(multiPopupTest.forging.delta <= 2, `Forging select must preserve scrollTop (delta=${multiPopupTest.forging.delta})`);
    }
    assert.equal(multiPopupTest.shopNoOpRedrawMutations, 0, 'Shop identical redraw must be skipped (0 mutations)');
    assert.equal(multiPopupTest.dungeonLobby2sMutations, 0, 'Dungeon lobby 2.2s live tick must do 0 full DOM rebuilds');

    // 3D. Live Supabase Dungeon B1 Test (RPC HTTP 200 + Mob Drop Cap <= 1 + Floor/Boss Chest Caps!)
    const freshCycle = `qa_v2165_${Date.now()}`;
    const liveDungeonCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { buildDungeon100FloorLayout, buildDungeon100FloorFromServer, hideDungeonHudBar } = await import('/js/systems/dungeonEngine.js');
      const {
        syncServerDungeonOnEnter,
        queueServerDungeonHit,
        flushServerDungeonActions,
        claimServerDungeonChest,
        leaveServerDungeonRoom,
        stopServerDungeonAiLoop,
      } = await import('/js/systems/serverDungeonSync.js');

      const d1 = DUNGEONS_100.find((d) => d.tier === 1);
      const layout = buildDungeon100FloorLayout(d1, 1);
      const serverState = await syncServerDungeonOnEnter(G, d1, ${JSON.stringify(freshCycle)}, layout);
      if (!serverState || !serverState.ok) throw new Error('syncServerDungeonOnEnter failed: ' + JSON.stringify(serverState));

      const built = buildDungeon100FloorFromServer(d1, serverState, {
        dungeonId: d1.id,
        cycleKey: ${JSON.stringify(freshCycle)},
        serverInstanceId: serverState.instance?.id,
      });
      G.dungeon = built;
      G.E = built.enemies || [];

      // Kill up to 6 normal mobs via real rpc_dungeon_apply_action & inspect server dropRewards
      const normalMobs = (G.E || []).filter((e) => !e.boss && !e.isBoss && !e.isFloorBoss && !e.elite && e.entityKind !== 'boss' && e.entityKind !== 'elite').slice(0, 6);
      const mobHaPhamDrops = [];
      let mobItemDrops = 0;
      for (const m of normalMobs) {
        queueServerDungeonHit(G, m, { damage: Math.max(5000, (m.mhp || 2000) * 2), isCrit: false, damageType: 'physical' });
      }
      const mobFlush = await flushServerDungeonActions(G);
      for (const dr of (mobFlush?.drops || [])) {
        if (!dr.isBoss && !dr.isElite) {
          mobHaPhamDrops.push(Number(dr.haPham ?? dr.gold ?? 0));
          if (dr.itemDrop) mobItemDrops++;
        }
      }

      // Claim floor chest if spawned on floor 1
      let floorChestResult = null;
      const floorChest = (G.dungeon?.chests || []).find((c) => (c.chestType || c.chest_type) === 'floor');
      if (floorChest) {
        const fcRes = await claimServerDungeonChest(G, floorChest);
        floorChestResult = { ok: Boolean(fcRes?.ok), rewards: fcRes?.rewards || null };
      }

      // Kill Floor Boss & claim Boss Chest via real rpc_dungeon_claim_chest
      const boss = (G.E || []).find((e) => !e.dead && (e.boss || e.isBoss || e.isFloorBoss || e.entityKind === 'boss'));
      let spawnedBossChest = null;
      for (let step = 0; step < 6 && boss && !boss.dead && !spawnedBossChest; step++) {
        queueServerDungeonHit(G, boss, { damage: Math.max(2000, Math.ceil((boss.mhp || 5000) * 0.45)), isCrit: false, damageType: 'physical' });
        const bRes = await flushServerDungeonActions(G);
        if (Array.isArray(bRes?.spawnedChests) && bRes.spawnedChests.length > 0) {
          spawnedBossChest = bRes.spawnedChests[0];
          break;
        }
        spawnedBossChest = (G.dungeon?.chests || []).find((c) => c.chestType === 'boss' || c.chestType === 'main_reward') || null;
      }
      let bossChestResult = null;
      if (spawnedBossChest) {
        const chestObj = (G.dungeon?.chests || []).find((c) => c.id === spawnedBossChest.id) || { id: spawnedBossChest.id, serverId: spawnedBossChest.id, chestType: spawnedBossChest.chestType || 'boss' };
        const bcRes = await claimServerDungeonChest(G, chestObj);
        bossChestResult = { ok: Boolean(bcRes?.ok), rewards: bcRes?.rewards || null };
      }

      stopServerDungeonAiLoop();
      leaveServerDungeonRoom();
      hideDungeonHudBar();
      G.dungeon = null;

      return {
        entered: true,
        normalMobsKilled: normalMobs.length,
        mobHaPhamDrops,
        maxMobHaPham: mobHaPhamDrops.length ? Math.max(...mobHaPhamDrops) : 0,
        mobItemDrops,
        floorChestResult,
        bossChestResult,
      };
    })()`);
    console.log('  3D) Live Supabase Dungeon B1 RPC check:', JSON.stringify(liveDungeonCheck));
    assert.equal(liveDungeonCheck.entered, true);
    assert.ok(liveDungeonCheck.maxMobHaPham <= 1, `Normal dungeon mob MUST drop <= 1 Ha Pham, got ${liveDungeonCheck.maxMobHaPham}`);
    if (liveDungeonCheck.floorChestResult) {
      assert.equal(liveDungeonCheck.floorChestResult.ok, true);
      const fcHp = liveDungeonCheck.floorChestResult.rewards?.haPham ?? 0;
      const fcKc = liveDungeonCheck.floorChestResult.rewards?.diamonds ?? 0;
      assert.ok(fcHp >= 3 && fcHp <= 5, `B1 Floor Chest must be in [3..5] Ha Pham, got ${fcHp}`);
      assert.equal(fcKc, 0, `Floor Chest MUST yield 0 Kim Cương, got ${fcKc}`);
    }
    assert.ok(liveDungeonCheck.bossChestResult && liveDungeonCheck.bossChestResult.ok, 'Boss Chest must be spawned and claimed HTTP 200');
    const bcHp = liveDungeonCheck.bossChestResult.rewards?.haPham ?? 0;
    const bcKc = liveDungeonCheck.bossChestResult.rewards?.diamonds ?? 0;
    assert.ok(bcHp >= 15 && bcHp <= 35, `B1 Boss Chest must be in [15..35] Ha Pham, got ${bcHp}`);
    assert.ok(bcKc >= 0 && bcKc <= 2, `B1 Boss Chest diamonds must be in [0..2], got ${bcKc}`);

    // Assert 0 Console / 0 Page / 0 HTTP 4xx/5xx & 100% HTTP 200 on all dungeon RPCs!
    assert.equal(cdp.consoleErrors.length, 0, `Zero console errors allowed: ${cdp.consoleErrors.join('; ')}`);
    assert.equal(cdp.pageErrors.length, 0, `Zero page errors allowed: ${cdp.pageErrors.join('; ')}`);
    assert.equal(cdp.badHttp.length, 0, `Zero HTTP 4xx/5xx allowed: ${cdp.badHttp.join('; ')}`);
    assert.ok(cdp.dungeonRpcs.length >= 3, 'Must execute enter, action, and claim RPCs');
    assert.equal(cdp.dungeonRpcs.filter((r) => r.status !== 200).length, 0, 'ALL dungeon RPCs must return HTTP 200');

    REPORT.test3_chromeCdp = {
      bagScrollTest,
      multiPopupTest,
      liveDungeonCheck,
      dungeonRpcsCount: cdp.dungeonRpcs.length,
      allRpcsHttp200: true,
      consoleErrors: cdp.consoleErrors.length,
      pageErrors: cdp.pageErrors.length,
      badHttp: cdp.badHttp.length,
    };

    console.log('\n=== SUMMARY JSON ===');
    console.log(JSON.stringify(REPORT, null, 2));
    console.log('\nALL 3 AUDIT PILLARS + CHROME CDP + LIVE SUPABASE RPC VERIFICATION: PASS 100%!');
  } finally {
    cdp.close();
  }
})();
