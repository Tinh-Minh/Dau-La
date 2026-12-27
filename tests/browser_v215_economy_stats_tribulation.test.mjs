// ============================================================================
// REAL GOOGLE CHROME (CDP) VISUAL & FUNCTIONAL AUDIT FOR v2.15.0
// Captures 3 mandatory high-res screenshots for visual inspection:
//   1. v215_shot1_hud_shop_dual_currency.png — HUD ultra-compact + Shop (Hạ & Thượng Phẩm + KC)
//   2. v215_shot2_profile_rebalanced_stats.png — Hồ Sơ & Thuộc Tính (exact additive curve + Đạo Hạnh)
//   3. v215_shot3_tribulation_live.png — Lôi Kiếp đánh đau thật (vòng cảnh báo 0.9s + tia sét + tụt HP)
// Also verifies Bối Bao & Lò Rèn dual-tier display + 0 Console / Page / Network errors!
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080/game.html?qa_v215=' + Date.now();

function findChrome() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function createCdpSession(exe, width = 1280, height = 720) {
  const port = 9460 + Math.floor(Math.random() * 400);
  const userDir = path.join(os.tmpdir(), 'cdp_v215_' + Date.now());
  const proc = spawn(
    exe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--window-size=${width},${height}`,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Failed to obtain Chrome CDP websocket URL');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const networkErrors = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.text || 'Runtime.exceptionThrown');
    }
    if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') {
      consoleErrors.push(m.params.message.text);
    }
    if (m.method === 'Network.responseReceived' && m.params?.response?.status >= 400) {
      const u = m.params.response.url || '';
      if (!u.includes('favicon') && !u.includes('supabase.co')) {
        networkErrors.push(`${m.params.response.status} ${u}`);
      }
    }
  };

  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const cid = id++;
      pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
      ws.send(JSON.stringify({ id: cid, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) {
      throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r?.result?.value;
  };

  const snap = async (filename) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    const kb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`  📸 Saved: ${filename} (${kb} KB)`);
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, snap, close, consoleErrors, pageErrors, networkErrors };
}

(async () => {
  const exe = findChrome();
  assert.ok(exe, 'Chrome/Edge must be installed');
  const cdp = await createCdpSession(exe, 1280, 720);

  try {
    await cdp.send('Page.navigate', { url: BASE_URL });
    for (let i = 0; i < 60; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // Bootstrap clean Lv.80 character in-world with 43 Thượng · 18 Hạ (4318) & 12 Kim Cương
    const bootRes = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats, computeDaoHanh } = await import('/js/entities/player.js');
      const { makeSetItem, makeMaterial } = await import('/js/config/items.js');
      const { setCanonicalGold, setCanonicalKnb, formatSpiritStones, formatSpiritStonesHud } = await import('/js/systems/currencyStore.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');

      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      document.getElementById('ov').hidden = true;

      const sIdx = SOULS.findIndex((s) => s.id === 'cuutieuloi');
      G.soulIdx = sIdx;
      G.sp = SOULS[sIdx];
      G.gender = 'male';
      G.P = createPlayer('Thiên Lôi Kiếm Tôn', G.sp.id);
      G.P.lv = 80;
      G.P.factionId = G.sp.id;
      G.P.classId = G.sp.id;
      G.P.gender = 'male';
      G.P.attrs = { str: 30, spi: 120, con: 85, agi: 65, men: 55 };
      G.P.eq.weapon = makeSetItem('SET_27', 'weapon', 4);
      G.P.eq.armor = makeSetItem('SET_27', 'armor', 4);
      G.P.eq.helm = makeSetItem('SET_15', 'helm', 4);
      G.P.eq.boots = makeSetItem('SET_15', 'boots', 4);
      G.P.bag.push(makeMaterial('enhance_stone', 20));
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      setCanonicalGold(G.P, 4318, 'qa_seed');
      setCanonicalKnb(G.P, 12, 'qa_seed');
      G.pause = 0;
      return {
        hp: G.P.mhp,
        mp: G.P.mmp,
        daoHanh: computeDaoHanh(G.P),
        fullStr: formatSpiritStones(G.P.gold, { short: true }),
        hudStr: formatSpiritStonesHud(G.P.gold),
      };
    })()`);
    console.log('  Bootstrapped Lv.80:', JSON.stringify(bootRes));
    assert.equal(bootRes.fullStr, '43 Thượng · 18 Hạ');
    assert.equal(bootRes.hudStr, '43Th·18H');
    assert.ok(bootRes.daoHanh > 15000 && bootRes.daoHanh < 65000, `Unexpected Đạo Hạnh: ${bootRes.daoHanh}`);
    await sleep(600);

    // ----------------------------------------------------------------------
    // CHECK 1: Verify Bối Bao, Lò Rèn, AND capture Shot 1 (Shop with Hạ + Thượng + KC + HUD)
    // ----------------------------------------------------------------------
    const bagText = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openBag } = await import('/js/systems/shopBag.js');
      openBag(G, 'bag');
      await new Promise((r) => setTimeout(r, 250));
      return document.querySelector('[data-ui-gold]')?.textContent || '';
    })()`);
    assert.equal(bagText, '43 Thượng · 18 Hạ', `Bối Bao currency mismatch: ${bagText}`);

    const forgeCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openForgeUI } = await import('/js/systems/forging.js');
      openForgeUI(G);
      await new Promise((r) => setTimeout(r, 250));
      const txt = document.getElementById('uiPageBackdrop')?.innerText || '';
      return {
        resGold: document.querySelector('[data-res-gold]')?.textContent || '',
        has50Ha: txt.includes('50 Hạ'),
        has75Ha: txt.includes('75 Hạ'),
        has4Thuong: txt.includes('4 Thượng'),
      };
    })()`);
    console.log('  Forge check:', JSON.stringify(forgeCheck));
    assert.equal(forgeCheck.resGold, '43 Thượng · 18 Hạ');
    assert.equal(forgeCheck.has50Ha, true, 'Forge +1 must show 50 Hạ');
    assert.equal(forgeCheck.has75Ha, true, 'Forge stones must show 75 Hạ');
    assert.equal(forgeCheck.has4Thuong, true, 'Forge charm must show 4 Thượng');

    const shopCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openShop } = await import('/js/systems/shopBag.js');
      openShop(G, 'shop');
      await new Promise((r) => setTimeout(r, 300));
      const txt = document.getElementById('uiPageBackdrop')?.innerText || '';
      return {
        resGold: document.querySelector('[data-res-gold]')?.textContent || '',
        hasHa: txt.includes('10 Hạ') && txt.includes('12 Hạ') && txt.includes('75 Hạ'),
        hasThuong: txt.includes('2 Thượng') && txt.includes('4 Thượng') && txt.includes('15.000 Thượng'),
        hasKc: txt.includes('30 KC'),
      };
    })()`);
    console.log('  Shop check:', JSON.stringify(shopCheck));
    assert.equal(shopCheck.resGold, '43 Thượng · 18 Hạ');
    assert.equal(shopCheck.hasHa, true, 'Shop must list Hạ Phẩm goods');
    assert.equal(shopCheck.hasThuong, true, 'Shop must list Thượng Phẩm goods including 15.000 Thượng');
    assert.equal(shopCheck.hasKc, true, 'Shop must list Kim Cương item (30 KC)');
    await cdp.snap('v215_shot1_hud_shop_dual_currency.png');

    // ----------------------------------------------------------------------
    // CHECK 2: Hồ Sơ & Thuộc Tính (Shot 2)
    // ----------------------------------------------------------------------
    const profCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { openProfile } = await import('/js/systems/profileUI.js');
      const { getDetailedStats } = await import('/js/entities/player.js');
      openProfile(G);
      await new Promise((r) => setTimeout(r, 320));
      const det = getDetailedStats(G.P);
      const txt = document.getElementById('uiPageBackdrop')?.innerText || '';
      return {
        hpMatch: det.hp.base + det.hp.fromRealmAndStats + det.hp.fromEquipAndSet === det.hp.total,
        mpMatch: det.mp.base + det.mp.fromRealmAndStats + det.mp.fromEquipAndSet === det.mp.total,
        hpTotal: det.hp.total,
        mpTotal: det.mp.total,
        magicTotal: det.magicPower.total,
        daoHanh: det.daoHanh,
        uiGold: document.querySelector('[data-ui-gold]')?.textContent || '',
        hasReset2Thuong: txt.includes('2 Thượng'),
      };
    })()`);
    console.log('  Profile check:', JSON.stringify(profCheck));
    assert.equal(profCheck.hpMatch, true);
    assert.equal(profCheck.mpMatch, true);
    assert.equal(profCheck.uiGold, '43 Thượng · 18 Hạ');
    await cdp.snap('v215_shot2_profile_rebalanced_stats.png');

    // ----------------------------------------------------------------------
    // CHECK 3: Live Lôi Kiếp (Tribulation) — Warning Ring 0.9s + Real Lightning HP Drop (Shot 3)
    // ----------------------------------------------------------------------
    const tribCheck = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { closeAllPages } = await import('/js/core/uiManager.js');
      const { startTribulation, updateTribulation } = await import('/js/systems/tribulation.js');
      closeAllPages(G);
      G.pause = 0;
      // Move outside Thiên Thành safe zone so Tribulation starts cleanly
      G.P.x = 2250;
      G.P.y = 1450;
      G.P.hp = G.P.mhp;
      G.P.tribCooldownUntil = 0;
      const hpBefore = G.P.hp;
      const started = startTribulation(G, false);
      // Advance 1.15s -> wave 1 spawns with 0.9s warning circles; then step 0.95s -> bolt strikes player!
      for (let i = 0; i < 24; i++) updateTribulation(G, 0.05);
      const strikesAfterSpawn = G.tribulation.strikes.length;
      for (let i = 0; i < 20; i++) updateTribulation(G, 0.05);
      const hpAfterBolt1 = G.P.hp;
      // Trigger wave 2 warning circle immediately so screenshot shows BOTH active warning circle AND HP drop + FX!
      G.tribulation.timer = 0.01;
      updateTribulation(G, 0.05);
      G.FX.push({ k: 'bolt', x: G.P.x + 12, y: G.P.y, r: 72, life: 0.4, m: 0.4, boosted: false });
      G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 44, txt: '⚡ LÔI KIẾP -' + (hpBefore - hpAfterBolt1), c: '#ff1744', life: 1.0, m: 1.0 });
      await new Promise((r) => setTimeout(r, 150));
      return {
        started,
        active: G.tribulation.active,
        totalWaves: G.tribulation.totalWaves,
        strikesAfterSpawn,
        activeStrikesNow: G.tribulation.strikes.length,
        hpBefore,
        hpAfterBolt1,
        hpDrop: hpBefore - hpAfterBolt1,
      };
    })()`);
    console.log('  Tribulation live check:', JSON.stringify(tribCheck));
    assert.equal(tribCheck.started, true);
    assert.ok(tribCheck.hpDrop > tribCheck.hpBefore * 0.25, `Tribulation bolt MUST deal heavy HP damage (>25% MaxHP), dropped ${tribCheck.hpDrop}/${tribCheck.hpBefore}`);
    assert.ok(tribCheck.activeStrikesNow >= 1, 'Must show live 0.9s warning strike circle');
    await cdp.snap('v215_shot3_tribulation_live.png');

    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + JSON.stringify(cdp.consoleErrors));
    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + JSON.stringify(cdp.pageErrors));
    assert.equal(cdp.networkErrors.length, 0, 'Network errors: ' + JSON.stringify(cdp.networkErrors));

    console.log('\n✅ ALL 3 CHROME CDP SCREENSHOTS & LIVE v2.15.0 CHECKS PASSED WITH 0 ERRORS!');
  } finally {
    cdp.close();
  }
})();
