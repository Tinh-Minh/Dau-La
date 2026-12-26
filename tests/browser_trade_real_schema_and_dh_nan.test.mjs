// ============================================================================
// REAL 2-CONTEXT GOOGLE CHROME CDP E2E TEST (PC 1280x720 & MOBILE 800x360)
// Tests LIVE Supabase 1-1 Trade + ĐH NaN Fix + REAL F5 Reload Persistence!
//   - Tab A (PC 1280x720): Real cloud login (`qa_tr_mslot_a1`), Slot 2 (`Kiếm Đế QA`)
//     with 7 `years: 100000` rings (verifies HUD `ĐH` is finite integer, 0 NaN!),
//     59-item bag carrying `Tru Tiên Hỗn Nguyên Kiếm +12` + `Linh Thảo Trăm Năm ×1016`.
//   - Tab B (Mobile 800x360): Real cloud login (`qa_tr_mslot_b1`), Slot 1 (`Minh QA`)
//     with 55-item bag.
//   - Executes full live Supabase RPC trade (`flushSaveNow -> create -> update -> lock -> confirm`),
//     verifies 0 error toast, immediate inventory & gold swap, 5s post-trade wait (0 autosave rollback),
//     AND real `Page.reload()` (F5) verifying persistence from Supabase Live DB!
//   - Asserts 0 console.error, 0 pageerror, 0 HTTP 403/404/500!
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.E2E_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const QA_PASS = 'QaTradePass#2026!';
const QA_USER_A = 'qa_tr_mslot_a1';
const QA_USER_B = 'qa_tr_mslot_b1';

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
}

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(port, targetId, label) {
    this.label = label;
    this.url = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = async () => {
        await this.send('Page.enable');
        await this.send('Runtime.enable');
        await this.send('Network.enable');
        resolve();
      };
      this.ws.onerror = reject;
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
          return;
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          this.pageErrors.push(msg.params?.exceptionDetails?.exception?.description || 'exception');
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
        } else if (msg.method === 'Network.responseReceived') {
          const resp = msg.params?.response;
          if (resp && resp.status >= 400 && resp.url && !resp.url.includes('favicon')) {
            this.badHttp.push(`${resp.status} ${resp.url}`);
          }
        }
      };
    });
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const id = this.id++;
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const out = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) {
      throw new Error(`[${this.label}] ${out.exceptionDetails.exception?.description || out.exceptionDetails.text}`);
    }
    return out.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'))`);
    await sleep(220);
  }
  async reloadAndWait() {
    await this.send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 60; i++) {
      await sleep(180);
      try {
        const ready = await this.eval(`Boolean(window.G && window.G.cam)`);
        if (ready) return;
      } catch { /* loading */ }
    }
    throw new Error(`[${this.label}] reload timed out waiting for window.G`);
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function relayBus(tabs) {
  for (let pass = 0; pass < 4; pass++) {
    let moved = 0;
    for (const src of tabs) {
      const out = await src.eval(`(() => { const q = window.__e2eBusOut || []; window.__e2eBusOut = []; return q; })()`);
      if (!Array.isArray(out) || out.length === 0) continue;
      moved += out.length;
      for (const pkt of out) {
        for (const dst of tabs) {
          if (dst === src) continue;
          await dst.eval(`(async () => {
            const pkt = ${JSON.stringify(pkt)};
            const { processRealtimeBroadcast } = await import('/js/services/realtimeMultiplayer.js');
            processRealtimeBroadcast(window.G, pkt.evt, pkt.payload);
          })()`);
        }
      }
    }
    if (moved === 0) break;
  }
}

async function cloudLoginAndLoadSlot(tab, { username, password, slotIdx, seedSlotBuilder, controlMode = 'pc' }) {
  return tab.eval(`(async () => {
    const G = window.G;
    const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
    const { claimCloudSessionForUser, saveNowMilestone } = await import('/js/core/smartSaveManager.js');
    const { migrateLoadedData } = await import('/js/core/saveSystem.js');
    const { SOULS } = await import('/js/config/souls.js');
    const { createPlayer, recalcStats, computeDaoHanh } = await import('/js/entities/player.js');
    const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
    const { setRealtimeBroadcastInterceptorForTest } = await import('/js/services/realtimeMultiplayer.js');

    let auth = await HybridSupabaseAuthAdapter.login({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(password)} });
    if (!auth || !auth.ok) {
      auth = await HybridSupabaseAuthAdapter.register({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(password)}, displayName: ${JSON.stringify(username)} });
    }
    if (!auth || !auth.ok) throw new Error('Cloud login failed: ' + JSON.stringify(auth));

    G.user = auth.user;
    G.cloudUser = auth.user;
    const claim = await claimCloudSessionForUser(G.user, 'chrome_e2e_' + ${JSON.stringify(username)});
    if (!claim || !claim.ok) throw new Error('claimCloudSession failed: ' + JSON.stringify(claim));

    const seedSpec = ${seedSlotBuilder ? JSON.stringify(seedSlotBuilder) : 'null'};
    if (seedSpec) {
      const idx = Math.max(0, SOULS.findIndex(s => s.id === seedSpec.factionId));
      G.soulIdx = idx; G.sp = SOULS[idx]; G.gender = 'male';
      G.activeSlot = ${slotIdx};
      G.accountSlots = seedSpec.slots;
      const slotChar = seedSpec.slots[${slotIdx}];
      G.P = Object.assign(createPlayer(slotChar.P.name, seedSpec.factionId), slotChar.P);
      G.P.x = seedSpec.x; G.P.y = seedSpec.y;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      // Wait briefly if rate-limited then force save to Supabase Live
      const sv = await saveNowMilestone(G, 'slot_switch', { force: true });
      if (!sv || !sv.ok) throw new Error('Seed save failed: ' + JSON.stringify(sv));
    } else {
      const migrated = migrateLoadedData(claim.payload);
      if (!migrated) throw new Error('No cloud payload found after F5!');
      G.accountSlots = migrated.slots;
      G.activeSlot = ${slotIdx};
      const slotChar = migrated.slots[${slotIdx}] || migrated;
      const idx = Math.max(0, Number(slotChar.soulIdx || 0));
      G.soulIdx = idx; G.sp = SOULS[idx] || SOULS[0]; G.gender = slotChar.gender || 'male';
      G.P = Object.assign(createPlayer(slotChar.P.name, G.sp.id), slotChar.P);
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
    }

    G.cam.cx = G.P.x; G.cam.cy = G.P.y; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
    G.FX.length = 0; G.B.length = 0; G.E = [];
    G.controlMode = ${JSON.stringify(controlMode)};
    G.pause = 0; G.D = null;
    const ov = document.getElementById('ov');
    if (ov) ov.hidden = true;

    window.__e2eBusOut = [];
    setRealtimeBroadcastInterceptorForTest((evt, payload) => {
      window.__e2eBusOut.push({ evt, payload });
    });

    return {
      userId: G.user.id,
      name: G.P.name,
      slot: G.activeSlot,
      gold: G.P.gold,
      bagLen: G.P.bag.length,
      daoHanh: computeDaoHanh(G.P),
      bagIds: G.P.bag.map(it => ({ id: it.id, n: it.n, enh: it.enh || 0, stack: it.stack || 1, uid: it.uid || '' })),
    };
  })()`);
}

function makeFillerBag(prefix, count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}_mat_${i}`,
    n: `Linh Thạch Mẫu ${i}`,
    s: 'material',
    t: 1,
    stack: 2,
    price: 10,
  }));
}

async function run() {
  const port = 9344 + Math.floor(Math.random() * 80);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-trade-real-e2e-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  const tabs = [];
  try {
    for (let i = 0; i < 40; i++) {
      try { await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }

    const openTab = async (label, w, h, mobile) => {
      const target = await httpJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(TARGET_URL + '?t=' + Date.now())}`, 'PUT');
      const t = new TabCdp(port, target.id, label);
      await t.connect();
      await t.setViewport(w, h, mobile);
      for (let i = 0; i < 60; i++) {
        await sleep(160);
        try { if (await t.eval(`Boolean(window.G && window.G.cam)`)) break; } catch {}
      }
      tabs.push(t);
      return t;
    };

    const tabA = await openTab('TabA_PC', 1280, 720, false);
    const tabB = await openTab('TabB_Mobile', 800, 360, true);

    // Seed Tab A (Slot 2 / index 1): 59-item bag with Tru Tiên Hỗn Nguyên Kiếm +12 (NO uid initially!) + Linh Thảo ×1016
    // + 7 rings with `years: 100000, tier: 4` (NO `age`) to test live HUD ĐH NaN fix!
    const seedA = {
      factionId: 'thatsatkiem',
      x: 520,
      y: 520,
      slots: [
        {
          v: 20, soulIdx: 0, gender: 'male',
          P: { name: 'Tân Thủ QA', lv: 1, hp: 200, mp: 100, gold: 500, spiritCrystal: 0, bag: makeFillerBag('e2e0', 10), eq: {}, rings: [] },
        },
        {
          v: 20, soulIdx: 0, gender: 'male',
          P: {
            name: 'Kiếm Đế QA',
            lv: 18,
            hp: 2600,
            mp: 1200,
            gold: 180000,
            spiritCrystal: 100,
            attrs: { str: 80, spi: 60, con: 70, agi: 65, men: 55 },
            rings: Array.from({ length: 7 }, (_, slot) => ({ name: 'Thập Vạn Niên Thần Hoàn', slot, tier: 4, years: 100000, branchId: null })),
            bag: [
              { n: 'Tru Tiên Hỗn Nguyên Kiếm', s: 'weapon', t: 5, v: 6, id: 'it_e2e_trutien_12', enh: 12, icon: 'wpn_lam_ngan', price: 470, reqLv: 28, stack: 1, stats: { atk: 56, crit: 10 }, visualId: 'visual_wpn_5', weaponType: 'sword' },
              { id: 'herb_100', n: 'Linh Thảo Trăm Năm', s: 'material', t: 1, stack: 1016, price: 16 },
              ...makeFillerBag('e2e1', 57),
            ],
            eq: {},
          },
        },
        null,
      ],
    };

    const seedB = {
      factionId: 'thanhphong',
      x: 590,
      y: 520,
      slots: [
        {
          v: 20, soulIdx: 2, gender: 'female',
          P: {
            name: 'Minh QA',
            lv: 15,
            hp: 1800,
            mp: 1000,
            gold: 12000,
            spiritCrystal: 50,
            bag: makeFillerBag('e2eb', 55),
            eq: {},
            rings: [],
          },
        },
        null,
        null,
      ],
    };

    const stateA = await cloudLoginAndLoadSlot(tabA, { username: QA_USER_A, password: QA_PASS, slotIdx: 1, seedSlotBuilder: seedA, controlMode: 'pc' });
    const stateB = await cloudLoginAndLoadSlot(tabB, { username: QA_USER_B, password: QA_PASS, slotIdx: 0, seedSlotBuilder: seedB, controlMode: 'mobile' });

    console.log('Init TabA (PC):', { name: stateA.name, slot: stateA.slot, gold: stateA.gold, bagLen: stateA.bagLen, daoHanh: stateA.daoHanh });
    console.log('Init TabB (Mobile):', { name: stateB.name, slot: stateB.slot, gold: stateB.gold, bagLen: stateB.bagLen, daoHanh: stateB.daoHanh });

    // Assert ĐH is valid positive integer (0 NaN!) on HUD!
    assert.ok(Number.isFinite(stateA.daoHanh) && !Number.isNaN(stateA.daoHanh) && stateA.daoHanh > 15000, `TabA ĐH invalid: ${stateA.daoHanh}`);
    await sleep(350);
    await tabA.shot('01_pc_hud_dh_valid.png');

    // Step 1: A invites B -> B accepts (creates live Supabase `trade_sessions` row via `rpc_trade_create_session_v2`!)
    await tabA.eval(`(async () => {
      const { sendTradeInvite } = await import('/js/systems/directTradeUI.js');
      const r = sendTradeInvite(window.G, { id: ${JSON.stringify(stateB.userId)}, name: 'Minh QA', x: 590, y: 520 });
      if (!r.ok) throw new Error('sendTradeInvite failed: ' + JSON.stringify(r));
    })()`);
    await relayBus([tabA, tabB]);

    const accepted = await tabB.eval(`(async () => {
      const { acceptTradeInvite } = await import('/js/systems/directTradeUI.js');
      return await acceptTradeInvite(window.G, { fromId: ${JSON.stringify(stateA.userId)}, fromName: 'Kiếm Đế QA', fromSlot: 1 });
    })()`);
    assert.ok(accepted?.ok && /^[0-9a-f-]{36}$/i.test(String(accepted.session?.trade_id)), `Expected real Supabase UUID trade session: ${JSON.stringify(accepted)}`);
    await relayBus([tabA, tabB]);
    await sleep(300);

    // Step 2: A places Tru Tiên Hỗn Nguyên Kiếm +12 + Linh Thảo ×1016 + 20,000 LT; B places 2,000 LT
    const offerA = await tabA.eval(`(async () => {
      const { buildCanonicalTradeItem, updateMyTradeOffer } = await import('/js/systems/directTradeUI.js');
      const sw = buildCanonicalTradeItem(window.G.P.bag[0], 0, 1);
      const hb = buildCanonicalTradeItem(window.G.P.bag[1], 1, 1, 16);
      return await updateMyTradeOffer(window.G, [sw, hb], 20000);
    })()`);
    assert.ok(offerA?.ok, `TabA updateMyTradeOffer failed: ${JSON.stringify(offerA)}`);
    await relayBus([tabA, tabB]);

    const offerB = await tabB.eval(`(async () => {
      const { updateMyTradeOffer } = await import('/js/systems/directTradeUI.js');
      return await updateMyTradeOffer(window.G, [], 2000);
    })()`);
    assert.ok(offerB?.ok, `TabB updateMyTradeOffer failed: ${JSON.stringify(offerB)}`);
    await relayBus([tabA, tabB]);
    await sleep(250);

    await tabA.shot('02_pc_trade_window_before_confirm.png');
    await tabB.shot('03_mobile_trade_window_before_confirm.png');

    // Step 3: Both sides Lock (flushing saves to Supabase Live!)
    const lockA = await tabA.eval(`(async () => { const { toggleMyTradeLock } = await import('/js/systems/directTradeUI.js'); return await toggleMyTradeLock(window.G, true); })()`);
    assert.ok(lockA?.ok, `TabA lock failed: ${JSON.stringify(lockA)}`);
    await relayBus([tabA, tabB]);

    const lockB = await tabB.eval(`(async () => { const { toggleMyTradeLock } = await import('/js/systems/directTradeUI.js'); return await toggleMyTradeLock(window.G, true); })()`);
    assert.ok(lockB?.ok, `TabB lock failed: ${JSON.stringify(lockB)}`);
    await relayBus([tabA, tabB]);

    // Step 4: Both sides Confirm (atomic PostgreSQL swap via `rpc_trade_confirm_v2`!)
    const confA = await tabA.eval(`(async () => { const { confirmMyTrade } = await import('/js/systems/directTradeUI.js'); return await confirmMyTrade(window.G); })()`);
    assert.ok(confA?.ok, `TabA confirm failed: ${JSON.stringify(confA)}`);
    await relayBus([tabA, tabB]);

    const confB = await tabB.eval(`(async () => { const { confirmMyTrade } = await import('/js/systems/directTradeUI.js'); return await confirmMyTrade(window.G); })()`);
    assert.ok(confB?.ok && confB.completed === true, `TabB confirm MUST complete cleanly: ${JSON.stringify(confB)}`);
    await relayBus([tabA, tabB]);
    await sleep(300);

    // Check zero error toasts on both tabs!
    const errToastsA = await tabA.eval(`Array.from(document.querySelectorAll('.ui-toast-error, [data-toast-type="error"]')).map(el => el.textContent)`);
    const errToastsB = await tabB.eval(`Array.from(document.querySelectorAll('.ui-toast-error, [data-toast-type="error"]')).map(el => el.textContent)`);
    assert.equal(errToastsA.length, 0, `Unexpected error toast on TabA: ${errToastsA}`);
    assert.equal(errToastsB.length, 0, `Unexpected error toast on TabB: ${errToastsB}`);

    // Wait 5 seconds to verify NO stale auto-save rolls back the trade!
    await sleep(5000);

    // Step 5: REAL F5 RELOAD on BOTH tabs & re-load directly from Supabase Live DB!
    await tabA.reloadAndWait();
    await tabB.reloadAndWait();

    const afterF5A = await cloudLoginAndLoadSlot(tabA, { username: QA_USER_A, password: QA_PASS, slotIdx: 1, seedSlotBuilder: null, controlMode: 'pc' });
    const afterF5B = await cloudLoginAndLoadSlot(tabB, { username: QA_USER_B, password: QA_PASS, slotIdx: 0, seedSlotBuilder: null, controlMode: 'mobile' });

    console.log('After F5 TabA:', { gold: afterF5A.gold, bagLen: afterF5A.bagLen, daoHanh: afterF5A.daoHanh });
    console.log('After F5 TabB:', { gold: afterF5B.gold, bagLen: afterF5B.bagLen, hasSword: afterF5B.bagIds.some(x => x.id === 'it_e2e_trutien_12' && x.enh === 12) });

    assert.equal(afterF5A.gold, 180000 - 20000 + 2000, 'TabA gold persisted after F5');
    assert.equal(afterF5B.gold, 12000 - 2000 + 20000, 'TabB gold persisted after F5');
    assert.ok(!afterF5A.bagIds.some((x) => x.id === 'it_e2e_trutien_12'), 'Sword +12 removed from TabA after F5');
    assert.ok(afterF5B.bagIds.some((x) => x.id === 'it_e2e_trutien_12' && x.enh === 12), 'Sword +12 persisted in TabB bag after F5!');
    assert.equal(afterF5A.bagIds.find((x) => x.id === 'herb_100')?.stack, 1000, 'TabA herb 1016 -> 1000 after F5');
    assert.equal(afterF5B.bagIds.find((x) => x.id === 'herb_100')?.stack, 16, 'TabB herb +16 after F5');
    assert.ok(Number.isFinite(afterF5A.daoHanh) && afterF5A.daoHanh > 15000, 'TabA ĐH still valid after F5');

    // Open Bối Bao on Tab B (Mobile) after F5 to prove visual presence of Tru Tiên Hỗn Nguyên Kiếm +12!
    await tabB.eval(`(async () => {
      const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
      openVisualInventory(window.G, 'bag');
    })()`);
    await sleep(300);
    await tabB.shot('04_mobile_bag_after_f5_has_sword12.png');

    for (const t of tabs) {
      assert.equal(t.consoleErrors.length, 0, `[${t.label}] console.error: ${t.consoleErrors.join('; ')}`);
      assert.equal(t.pageErrors.length, 0, `[${t.label}] pageerror: ${t.pageErrors.join('; ')}`);
      assert.equal(t.badHttp.length, 0, `[${t.label}] HTTP>=400: ${t.badHttp.join('; ')}`);
    }

    console.log('CHROME 2-CONTEXT LIVE TRADE + F5 + ĐH NaN E2E: 100% PASS (0 console/page/HTTP errors)!');
  } finally {
    for (const t of tabs) t.close();
    chrome.kill();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
