import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

import {
  TRADE_HUB_TAB_IDS,
  TRADE_HUB_TABS_META,
  AUCTION_REJECT_COMMON_MSG,
  canBuyFromSystemMall,
  canListOnStall,
  canCreateAuction,
  canFulfillOrder,
  canTradeDirectly1v1,
} from '../js/systems/tradePermissionMatrix.js';

const ROOT = process.cwd();
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080';

// ============================================================================
// PART 1: STATIC ISOLATION + PERMISSION MATRIX UNIT TESTS
// ============================================================================
function runStaticAndMatrixTests() {
  const changedFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const forbidden = [
    /^assets\/sprites\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/render\/skillVfxEngine\.js$/,
    /^js\/render\/skillVfxNonClass\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/data\/equipmentSets40\.js$/,
    /^js\/systems\/combat\.js$/,
    /^js\/systems\/skillMechanicsEngine\.js$/,
    /^js\/systems\/serverDungeonSync\.js$/,
    /^js\/systems\/dungeonEngine\.js$/,
    /^js\/render\/hud\.js$/,
    /^js\/entities\/companion\.js$/,
    /^js\/systems\/companion/,
  ];
  for (const f of changedFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(f), `FORBIDDEN file modified: ${f}`);
    }
  }

  // Strictly 5 tabs, NO 'direct'
  assert.deepEqual(TRADE_HUB_TAB_IDS, ['shop', 'market', 'stall', 'commissions', 'auction']);
  assert.equal(TRADE_HUB_TABS_META.length, 5);
  assert.ok(!TRADE_HUB_TABS_META.some((t) => /giao dịch/i.test(t.label)), 'Trade Hub must NOT contain Giao Dịch tab');

  // Permission matrix: System Mall
  assert.equal(canBuyFromSystemMall({ cost: 50, diamondCost: 0 }, { gold: 100 }).ok, true);
  assert.equal(canBuyFromSystemMall({ cost: 500, diamondCost: 0 }, { gold: 100 }).ok, false);
  assert.equal(canBuyFromSystemMall({ cost: 0, diamondCost: 10 }, { spiritCrystal: 20 }).ok, true);
  assert.equal(canBuyFromSystemMall({ cost: 0, diamondCost: 50 }, { spiritCrystal: 10 }).ok, false);

  // Permission matrix: Stall (allows unbound materials & gear, blocks bound/locked/equipped/divine)
  const commonHerb = { id: 'raw_linh_grass', n: 'Cỏ Linh Khí Hạ Phẩm', s: 'material', kind: 'material', matKind: 'raw_linh_grass', t: 0, stack: 5 };
  const commonOre = { id: 'raw_iron_ore', n: 'Quặng Sắt Thô', s: 'material', kind: 'material', matKind: 'raw_iron_ore', t: 0, stack: 3 };
  const enhanceStone = { id: 'enhance_stone', n: 'Đá Cường Hóa', s: 'material', kind: 'material', matKind: 'enhance_stone', t: 1, stack: 10 };
  const boundGear = { id: 'b1', n: 'Thanh Phong Kiếm', s: 'weapon', t: 3, bound: true };
  const lockedGear = { id: 'b2', n: 'Huyền Thiết Giáp', s: 'armor', t: 3, locked: true };
  const rareSetSword = { id: 'r1', n: 'Kiếm Hỏa Vân Chiếu Diệu', s: 'weapon', t: 4, setId: 'SET_05', setName: 'Hỏa Vân Chiếu Diệu', enh: 6 };
  const rareManual = { id: 'm1', n: 'Bí Kíp Thái Cổ Kiếm Quyết', s: 'manual', k: 'manual', t: 3 };
  const divineFurnace = { id: 'f1', n: 'Cửu Long Thần Đỉnh', kind: 'furnace', isDivineUnique: true, t: 5 };

  assert.equal(canListOnStall(commonHerb).ok, true, 'Common herb must be listable on Stall');
  assert.equal(canListOnStall(enhanceStone).ok, true, 'Enhance stone must be listable on Stall');
  assert.equal(canListOnStall(rareSetSword).ok, true, 'Rare unbound gear must be listable on Stall');
  assert.equal(canListOnStall(boundGear).ok, false, 'Bound gear must be blocked on Stall');
  assert.equal(canListOnStall(lockedGear).ok, false, 'Locked gear must be blocked on Stall');
  assert.equal(canListOnStall(divineFurnace).ok, false, 'Divine furnace must be blocked on Stall');

  // Permission matrix: Auction (STRICTLY blocks common materials/trash with exact Vietnamese message!)
  for (const commonItem of [commonHerb, commonOre, enhanceStone, { id: 'g0', n: 'Kiếm Sắt Phàm', s: 'weapon', t: 0 }]) {
    const res = canCreateAuction(commonItem);
    assert.equal(res.ok, false, `Auction MUST reject common item: ${commonItem.n}`);
    assert.equal(res.reason, AUCTION_REJECT_COMMON_MSG, `Wrong rejection message for ${commonItem.n}`);
  }
  assert.equal(canCreateAuction(boundGear).ok, false, 'Auction must reject bound gear');
  assert.equal(canCreateAuction(rareSetSword).ok, true, 'Auction must allow 40-Set rare gear');
  assert.equal(canCreateAuction(rareManual).ok, true, 'Auction must allow rare manual');

  // Permission matrix: Order fulfillment
  const ord = { req: { kind: 'material', matKind: 'enhance_stone', qty: 3 } };
  assert.equal(canFulfillOrder(ord, [enhanceStone]).ok, true);
  assert.equal(canFulfillOrder(ord, [commonHerb]).ok, false);

  // Permission matrix: Overworld 1-1 Direct Trade
  assert.equal(canTradeDirectly1v1(rareSetSword).ok, true);
  assert.equal(canTradeDirectly1v1(commonHerb).ok, true);
  assert.equal(canTradeDirectly1v1(boundGear).ok, false);
  assert.equal(canTradeDirectly1v1(divineFurnace).ok, false);

  console.log('  PASS [Part 1]: 0 forbidden files touched · 5-tab contract & Permission Matrix 100% verified!');
}

// ============================================================================
// CHROME CDP DRIVER (Native Node 24 WebSocket)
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

async function startCdp(port = 9286) {
  const userDataDir = path.join(ARTIFACT_DIR, 'scratch', `chrome_v21615_${Date.now()}`);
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
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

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

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  const setViewport = async (width, height, mobile = false) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await evalJs(`(() => {
      document.body.classList.toggle('is-mobile', ${mobile});
      document.documentElement.classList.toggle('is-mobile', ${mobile});
      document.body.classList.toggle('mode-mobile', ${mobile});
      document.body.classList.toggle('mode-pc', ${!mobile});
      window.dispatchEvent(new Event('resize'));
    })()`);
    await new Promise((r) => setTimeout(r, 150));
  };

  const capturePng = async (fileName) => {
    const outPath = path.join(ARTIFACT_DIR, fileName);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };

  return { send, setViewport, evalJs, capturePng, close, consoleErrors, pageErrors, badHttp };
}

(async () => {
  console.log('=== QA SUITE v2.16.15: TRADE HUB 5 TABS STRICT BOUNDARIES (PC + MOBILE) ===');
  runStaticAndMatrixTests();

  const cdp = await startCdp(9286);
  try {
    await cdp.setViewport(1280, 720, false);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/game.html?qa_v21615=${Date.now()}` });
    await new Promise((r) => setTimeout(r, 1400));

    // Boot rich realistic test character + mock market listings (both OTHER player & MY listings)
    const booted = await cdp.evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.G && window.G.cam && typeof window.G.openTradeHub === 'function') break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { EQUIPMENT_SETS_40, buildSetPieceStats, buildSetPieceName } = await import('/js/data/equipmentSets40.js');
      const { makeMaterial } = await import('/js/config/items.js');
      const { marketService } = await import('/js/services/marketService.js');

      G.user = { id: 'qa_user_self', displayName: 'Thiên Kiếm Đế', isGuest: true };
      G.soulIdx = 3;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.gender = 'male';
      G.P = createPlayer('Thiên Kiếm Đế', G.sp.id);
      G.P.lv = 92;
      G.P.factionId = G.sp.id;
      G.P.gold = 3580; // 35 Linh Thạch Thượng Phẩm · 80 Linh Thạch Hạ Phẩm
      G.P.spiritCrystal = 24;
      G.P.bag = [];

      const mkPiece = (setDef, slot, enh, id, extra = {}) => {
        const stats = buildSetPieceStats(setDef, slot);
        return {
          id,
          n: buildSetPieceName(setDef, slot),
          s: slot,
          t: Math.min(5, Math.max(2, setDef.tier || 3)),
          lv: setDef.minLv || 50,
          setId: setDef.setId,
          setName: setDef.setName,
          weaponType: slot === 'weapon' ? 'sword' : undefined,
          enh,
          st: stats,
          ...stats,
          price: 450,
          ...extra,
        };
      };

      // Bag with mix of: common materials, bound item, and rare 40-set items (18 items for scroll test!)
      G.P.bag.push({ id: 'raw_linh_grass', n: 'Cỏ Linh Khí Hạ Phẩm', s: 'material', kind: 'material', matKind: 'raw_linh_grass', t: 0, stack: 12, price: 8 });
      G.P.bag.push(makeMaterial('enhance_stone', 15));
      G.P.bag.push(makeMaterial('herb_100', 8));
      G.P.bag.push(mkPiece(EQUIPMENT_SETS_40[4], 'weapon', 8, 'qa_bound_wep', { bound: true }));
      for (let i = 0; i < 14; i++) {
        const sDef = EQUIPMENT_SETS_40[(i * 2) % EQUIPMENT_SETS_40.length];
        const slots = ['weapon', 'armor', 'helm', 'boots', 'ring', 'belt'];
        G.P.bag.push(mkPiece(sDef, slots[i % slots.length], (i % 6) + 2, 'qa_rare_' + i));
      }

      // Seed local market listings: 3 from OTHER sellers + 1 from MYSELF (to prove strict Market vs Stall separation!)
      const other1 = mkPiece(EQUIPMENT_SETS_40[7], 'weapon', 9, 'mkt_other_1');
      const other2 = mkPiece(EQUIPMENT_SETS_40[12], 'armor', 6, 'mkt_other_2');
      const other3 = makeMaterial('enhance_stone', 10);
      const mine1 = mkPiece(EQUIPMENT_SETS_40[9], 'ring', 5, 'mkt_mine_1');

      const seedListings = [
        { id: 'lst_other_1', sellerId: 'qa_other_seller_a', sellerName: 'Lãnh Nguyệt Kiếm', item: other1, price: 850, marketRef: 780, createdAt: Date.now() - 120000 },
        { id: 'lst_other_2', sellerId: 'qa_other_seller_b', sellerName: 'Huyền Minh Đạo Nhân', item: other2, price: 620, marketRef: 590, createdAt: Date.now() - 60000 },
        { id: 'lst_other_3', sellerId: 'qa_other_seller_a', sellerName: 'Lãnh Nguyệt Kiếm', item: other3, price: 140, marketRef: 150, createdAt: Date.now() - 30000 },
        { id: 'lst_mine_1', sellerId: 'qa_user_self', sellerName: 'Thiên Kiếm Đế', item: mine1, price: 540, marketRef: 500, createdAt: Date.now() - 10000 },
      ];
      marketService.listListings = async ({ slot = 'all', search = '' } = {}) => {
        // Add tiny realistic async latency (45ms) to test anti-race-condition token!
        await new Promise((r) => setTimeout(r, 45));
        const q = String(search || '').trim().toLowerCase();
        return seedListings.filter((l) => {
          if (slot && slot !== 'all' && l.item?.s !== slot) return false;
          if (q && !(l.item?.n || '').toLowerCase().includes(q) && !(l.sellerName || '').toLowerCase().includes(q)) return false;
          return true;
        });
      };
      marketService.getPendingPayoutCount = async () => {
        await new Promise((r) => setTimeout(r, 30));
        return 1;
      };

      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      return Boolean(G.P && typeof G.openTradeHub === 'function');
    })()`);
    assert.equal(booted, true, 'Game failed to boot with openTradeHub');

    const auditHubLayout = async (tabLabel) => {
      const m = await cdp.evalJs(`(() => {
        const hub = document.querySelector('[data-trade-hub="1"]');
        const page = document.querySelector('.ui-page');
        const railBtns = [...document.querySelectorAll('[data-trade-tab]')].map((b) => ({
          id: b.dataset.tradeTab,
          text: b.textContent.trim().replace(/\\s+/g, ' '),
          active: b.classList.contains('active'),
          rect: b.getBoundingClientRect().toJSON(),
        }));
        const closeBtn = hub?.querySelector('[data-hub-close]');
        const closeRect = closeBtn ? closeBtn.getBoundingClientRect().toJSON() : null;
        const pageRect = page ? page.getBoundingClientRect().toJSON() : null;
        const bodyText = hub ? hub.innerText : '';
        const hasShortAbbrev = /\\b(KNB|KC|Hạ\\/viên|Th·)\\b/.test(bodyText);
        return {
          exists: Boolean(hub),
          activeTab: hub?.dataset.tradeActive || null,
          renderedTab: hub?.querySelector('[data-trade-body]')?.dataset.renderedTab || null,
          railCount: railBtns.length,
          railIds: railBtns.map((r) => r.id),
          railLabels: railBtns.map((r) => r.text),
          hasGiaoDichTab: railBtns.some((r) => /giao dịch/i.test(r.text)),
          overflowX: page ? Math.round(page.scrollWidth - page.clientWidth) : 999,
          hubOverflowX: hub ? Math.round(hub.scrollWidth - hub.clientWidth) : 999,
          closeVisible: Boolean(closeRect && closeRect.width >= 30 && closeRect.right <= window.innerWidth + 2),
          fitsViewport: Boolean(pageRect && pageRect.right <= window.innerWidth + 2 && pageRect.bottom <= window.innerHeight + 2),
          hasShortAbbrev,
          ruleText: hub?.querySelector('[data-trade-rule]')?.textContent?.trim() || '',
        };
      })()`);
      assert.equal(m.exists, true, `[${tabLabel}] Trade Hub missing`);
      assert.equal(m.railCount, 5, `[${tabLabel}] Must have strictly 5 tabs, got ${m.railCount}`);
      assert.deepEqual(m.railIds, ['shop', 'market', 'stall', 'commissions', 'auction']);
      assert.equal(m.hasGiaoDichTab, false, `[${tabLabel}] MUST NOT have Giao Dịch tab in Trade Hub`);
      assert.ok(m.overflowX <= 2 && m.hubOverflowX <= 2, `[${tabLabel}] Horizontal overflow detected: page=${m.overflowX}, hub=${m.hubOverflowX}`);
      assert.equal(m.closeVisible, true, `[${tabLabel}] Close button not visible`);
      assert.equal(m.fitsViewport, true, `[${tabLabel}] Popup exceeds viewport`);
      assert.equal(m.hasShortAbbrev, false, `[${tabLabel}] Found forbidden short abbreviation in Trade Hub`);
      return m;
    };

    // ------------------------------------------------------------------------
    // TAB 1: TỤ BẢO CÁC (PC 1280×720)
    // ------------------------------------------------------------------------
    await cdp.evalJs(`window.G.openTradeHub('shop')`);
    await new Promise((r) => setTimeout(r, 250));
    const mShop = await auditHubLayout('PC:Tụ Bảo Các');
    assert.equal(mShop.activeTab, 'shop');
    await cdp.capturePng('qa_v21615_1_trade_shop_pc.png');
    console.log('  PASS [Tab 1 PC]: Tụ Bảo Các — 5 tabs verified, 0 overflow, 0 abbreviations, screenshot captured.');

    // ------------------------------------------------------------------------
    // TAB 2: CHỢ TỰ DO (PC 1280×720) — strictly OTHER players' listings, NO sell form!
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-trade-tab="market"]').click()`);
    await new Promise((r) => setTimeout(r, 260));
    const mMarket = await auditHubLayout('PC:Chợ Tự Do');
    assert.equal(mMarket.activeTab, 'market');
    const marketCheck = await cdp.evalJs(`(() => {
      const body = document.querySelector('[data-trade-body]');
      const rows = [...body.querySelectorAll('[data-mkt-sel]')].map((b) => b.dataset.mktSel);
      const hasListForm = Boolean(body.querySelector('[data-stall-list]'));
      return { rows, hasMine: rows.includes('lst_mine_1'), hasListForm };
    })()`);
    assert.equal(marketCheck.rows.length, 3, `Chợ Tự Do must show ONLY 3 other-player listings, got ${marketCheck.rows.length}`);
    assert.equal(marketCheck.hasMine, false, 'Chợ Tự Do MUST NOT show my own listing!');
    assert.equal(marketCheck.hasListForm, false, 'Chợ Tự Do MUST NOT contain Stall listing form!');
    await cdp.capturePng('qa_v21615_2_trade_market_pc.png');
    console.log('  PASS [Tab 2 PC]: Chợ Tự Do — strictly 3 other-player listings (own listing excluded), 0 sell form, screenshot captured.');

    // ------------------------------------------------------------------------
    // TAB 3: SẠP HÀNG (PC 1280×720) — my listings, bag selector, bound lock, scroll preservation!
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-trade-tab="stall"]').click()`);
    await new Promise((r) => setTimeout(r, 260));
    const mStall = await auditHubLayout('PC:Sạp Hàng');
    assert.equal(mStall.activeTab, 'stall');
    const stallCheck = await cdp.evalJs(`(async () => {
      const body = document.querySelector('[data-trade-body]');
      const myCancelBtns = [...body.querySelectorAll('[data-stall-cancel]')].map((b) => b.dataset.stallCancel);
      const claimBtn = body.querySelector('[data-stall-claim]');
      const scroller = body.querySelector('[data-scroll-key="trade_stall_bag"]');
      scroller.scrollTop = 180;
      const beforeScroll = scroller.scrollTop;
      // Click an unbound bag item down the list and verify scrollTop stays preserved!
      const targetBtn = body.querySelector('[data-stall-bag="5"]');
      targetBtn.click();
      await new Promise((r) => setTimeout(r, 150));
      const afterScroller = document.querySelector('[data-scroll-key="trade_stall_bag"]');
      const afterScroll = afterScroller ? afterScroller.scrollTop : -1;
      const hasListBtn = Boolean(document.querySelector('[data-stall-list]'));
      // Also verify clicking bound item (idx 3) blocks listing
      document.querySelector('[data-stall-bag="3"]').click();
      await new Promise((r) => setTimeout(r, 150));
      const boundBlocked = !document.querySelector('[data-stall-list]') && /khóa/i.test(document.querySelector('[data-trade-body]').innerText);
      // Select unbound item back for crisp screenshot
      document.querySelector('[data-stall-bag="4"]').click();
      await new Promise((r) => setTimeout(r, 150));
      return { myCancelBtns, hasClaim: Boolean(claimBtn), beforeScroll, afterScroll, hasListBtn, boundBlocked };
    })()`);
    assert.deepEqual(stallCheck.myCancelBtns, ['lst_mine_1'], 'Sạp Hàng must show ONLY my own listings');
    assert.equal(stallCheck.hasClaim, true, 'Sạp Hàng must have Claim Payouts button');
    assert.equal(stallCheck.hasListBtn, true, 'Unbound item must enable Stall list button');
    assert.equal(stallCheck.boundBlocked, true, 'Bound item must be blocked from Stall listing');
    assert.ok(stallCheck.beforeScroll > 0 && Math.abs(stallCheck.afterScroll - stallCheck.beforeScroll) <= 6, `ScrollTop jumped on Stall select: before=${stallCheck.beforeScroll}, after=${stallCheck.afterScroll}`);
    await cdp.capturePng('qa_v21615_3_trade_stall_pc.png');
    console.log('  PASS [Tab 3 PC]: Sạp Hàng — own listings, bound lock, scroll preserved, screenshot captured.');

    // ------------------------------------------------------------------------
    // TAB 4: ĐƠN HÀNG (PC 1280×720) — bag counts + escrowed own buy order!
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-trade-tab="commissions"]').click()`);
    await new Promise((r) => setTimeout(r, 220));
    const mOrders = await auditHubLayout('PC:Đơn Hàng');
    assert.equal(mOrders.activeTab, 'commissions');
    const ordersCheck = await cdp.evalJs(`(async () => {
      const goldStart = window.G.P.gold;
      document.querySelector('[data-ord-create-my]').click();
      await new Promise((r) => setTimeout(r, 80));
      const goldAfterCreate = window.G.P.gold;
      const cancelBtn = document.querySelector('[data-ord-cancel-my]');
      const hasProgress = /Trong Bối Bao:/i.test(document.querySelector('[data-trade-body]').innerText);
      return { goldStart, goldAfterCreate, deducted: goldStart - goldAfterCreate, hasCancel: Boolean(cancelBtn), hasProgress };
    })()`);
    assert.equal(ordersCheck.hasProgress, true, 'Đơn Hàng must show bag progress count');
    assert.equal(ordersCheck.deducted, 90, `Creating buy order must escrow 90 Linh Thạch Hạ Phẩm, deducted=${ordersCheck.deducted}`);
    assert.equal(ordersCheck.hasCancel, true, 'Escrowed order must have Cancel & Refund button');
    await cdp.capturePng('qa_v21615_4_trade_orders_pc.png');
    console.log('  PASS [Tab 4 PC]: Đơn Hàng — bag counts & escrowed buy order verified, screenshot captured.');

    // ------------------------------------------------------------------------
    // TAB 5: ĐẤU GIÁ (PC 1280×720) — rare-only lots, live countdown, common material blocked!
    // ------------------------------------------------------------------------
    await cdp.evalJs(`document.querySelector('[data-trade-tab="auction"]').click()`);
    await new Promise((r) => setTimeout(r, 220));
    const mAuc = await auditHubLayout('PC:Đấu Giá');
    assert.equal(mAuc.activeTab, 'auction');
    await cdp.capturePng('qa_v21615_5_trade_auction_pc.png');

    const aucCheck = await cdp.evalJs(`(async () => {
      const cdEls = [...document.querySelectorAll('[data-auc-cd]')].map((el) => el.textContent.trim());
      // Switch to Create Auction subtab
      document.querySelector('[data-auc-sub="create"]').click();
      await new Promise((r) => setTimeout(r, 100));
      // Click common material (idx 0: Cỏ Linh Khí Hạ Phẩm) -> MUST be blocked with exact Vietnamese reason!
      document.querySelector('[data-auc-bag="0"]').click();
      await new Promise((r) => setTimeout(r, 80));
      const bodyCommonText = document.querySelector('[data-trade-body]').innerText;
      const commonBlocked = !document.querySelector('[data-auc-create]')
        && bodyCommonText.includes(${JSON.stringify(AUCTION_REJECT_COMMON_MSG)});
      // Click rare 40-Set gear (idx 4) -> MUST allow creating auction!
      document.querySelector('[data-auc-bag="4"]').click();
      await new Promise((r) => setTimeout(r, 80));
      const rareAllowed = Boolean(document.querySelector('[data-auc-create]'));
      return { cdCount: cdEls.length, cdSample: cdEls[0] || '', commonBlocked, rareAllowed };
    })()`);
    assert.ok(aucCheck.cdCount >= 3 && /^\d{2}:\d{2}$/.test(aucCheck.cdSample), `Auction must have live MM:SS countdown, got ${JSON.stringify(aucCheck)}`);
    assert.equal(aucCheck.commonBlocked, true, 'Auction UI must block common material with exact Vietnamese message!');
    assert.equal(aucCheck.rareAllowed, true, 'Auction UI must allow rare 40-set gear!');
    console.log('  PASS [Tab 5 PC]: Đấu Giá — rare-only lots, live MM:SS timer, common material rejected, rare gear allowed, screenshot captured.');

    // ------------------------------------------------------------------------
    // TEST #3: RAPID CLICK ANTI-TAB-JUMP & ASYNC RACE CONDITION STRESS TEST
    // ------------------------------------------------------------------------
    const raceResult = await cdp.evalJs(`(async () => {
      const seq = ['shop', 'market', 'stall', 'commissions', 'auction', 'market', 'stall'];
      for (const id of seq) {
        const btn = document.querySelector('[data-trade-tab="' + id + '"]');
        if (btn) btn.click();
        await new Promise((r) => setTimeout(r, 15));
      }
      // Wait 550ms for ALL earlier in-flight async listListings / payout fetches to resolve!
      await new Promise((r) => setTimeout(r, 550));
      const { getActiveTradeHubState } = await import('/js/systems/tradeHubShell.js');
      const hub = document.querySelector('[data-trade-hub="1"]');
      const st = getActiveTradeHubState();
      return {
        stateTab: st.activeTabId,
        domActiveTab: hub?.dataset.tradeActive,
        domRenderedTab: hub?.querySelector('[data-trade-body]')?.dataset.renderedTab,
      };
    })()`);
    assert.equal(raceResult.stateTab, 'stall', `Tab jumped! Expected stall, got ${raceResult.stateTab}`);
    assert.equal(raceResult.domActiveTab, 'stall', `DOM activeTab jumped! Got ${raceResult.domActiveTab}`);
    assert.equal(raceResult.domRenderedTab, 'stall', `DOM renderedTab hijacked by late async! Got ${raceResult.domRenderedTab}`);
    console.log('  PASS [Stress Test]: Rapid 7-click async race -> stayed locked on "stall" with 0 tab-jumps!');

    // ------------------------------------------------------------------------
    // TEST #4: LEGACY CALLER REDIRECT + INDEPENDENT OVERWORLD 1-1 DIRECT TRADE
    // ------------------------------------------------------------------------
    const directIndependence = await cdp.evalJs(`(async () => {
      window.G.openMarket('direct');
      await new Promise((r) => setTimeout(r, 160));
      const afterLegacyDirect = document.querySelector('[data-trade-hub="1"]')?.dataset.tradeActive;

      // Now verify overworld 1-1 Direct Trade (directTradeUI.js) works completely independently!
      const { isItemTradable, getTradableBagItems, buildCanonicalTradeItem } = await import('/js/systems/directTradeUI.js');
      const tradable = getTradableBagItems(window.G.P);
      const boundBlockedInDirect = !isItemTradable(window.G.P.bag[3]);
      const samplePayload = buildCanonicalTradeItem(window.G.P.bag[4], 4, 0);
      return {
        afterLegacyDirect,
        tradableCount: tradable.length,
        boundBlockedInDirect,
        hasCanonicalName: Boolean(samplePayload && samplePayload.name),
      };
    })()`);
    assert.equal(directIndependence.afterLegacyDirect, 'market', 'Legacy openMarket("direct") must redirect cleanly to Chợ Tự Do');
    assert.ok(directIndependence.tradableCount >= 14, 'Overworld 1-1 Direct Trade must still enumerate tradable items');
    assert.equal(directIndependence.boundBlockedInDirect, true, 'Overworld 1-1 Direct Trade must block bound items via central matrix');
    assert.equal(directIndependence.hasCanonicalName, true, 'Overworld 1-1 Direct Trade payload intact');
    console.log('  PASS [Overworld 1-1 Trade]: Completely independent from Trade Hub & bound-check synchronized!');

    // ------------------------------------------------------------------------
    // TEST #5: MOBILE LANDSCAPE 800×360 — ALL 5 TABS HORIZONTAL RAIL + 0 OVERFLOW
    // ------------------------------------------------------------------------
    await cdp.setViewport(800, 360, true);
    for (const tabId of ['shop', 'market', 'stall', 'commissions', 'auction']) {
      await cdp.evalJs(`window.G.openTradeHub('${tabId}')`);
      await new Promise((r) => setTimeout(r, 180));
      const mm = await auditHubLayout(`Mobile 800x360:${tabId}`);
      assert.equal(mm.activeTab, tabId);
      if (tabId === 'market') {
        await cdp.capturePng('qa_v21615_6_trade_mobile_800x360.png');
      }
    }
    console.log('  PASS [Mobile 800x360]: All 5 tabs horizontal rail, 0 overflow, screenshot captured.');

    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join(' | ')}`);
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join(' | ')}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >= 400 errors: ${JSON.stringify(cdp.badHttp)}`);
    console.log('=== ALL v2.16.15 TRADE HUB E2E TESTS PASSED (0 ERRORS · 6 SCREENSHOTS SAVED) ===');
  } finally {
    cdp.close();
  }
})();
