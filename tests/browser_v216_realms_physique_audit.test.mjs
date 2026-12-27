// ============================================================================
// REAL GOOGLE CHROME (CDP) VISUAL & FUNCTIONAL AUDIT FOR v2.16.0
// Captures 3 mandatory high-res screenshots for visual inspection:
//   1. v216_shot1_awakening_card_lv1.png — New character Awakening Card (Thể Chất Ưu/Nhược + Linh Căn + Đan Điền) + Lv.1 35/35 Khinh Khí
//   2. v216_shot2_profile_3blocks_5stats.png — Profile UI showing 3 decoupled blocks + 7-layer realm + 5 new stats + 4-part exact additive formula
//   3. v216_shot3_hud_7layers_clean.png — Top-Left Blood Plate (336×118) untouched, clean 7-layer realm + dual-tier currency + Khinh Khí bar
// Also verifies 0 Console / Page / Network errors!
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080/game.html?qa_v216=' + Date.now();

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
  const port = 9520 + Math.floor(Math.random() * 350);
  const userDir = path.join(os.tmpdir(), 'cdp_v216_' + Date.now());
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

    // SHOT 1: Fresh Lv.1 character with Awakening Card (Hỗn Độn Thể + Hỏa Thiên Linh Căn + Sơ Khai Khí Hải) & 35/35 Khinh Khí
    const shot1Check = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { realmLabel } = await import('/js/config/constants.js');

      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      document.getElementById('ov').hidden = true;

      const sIdx = SOULS.findIndex((s) => s.id === 'thatsatkiem');
      G.soulIdx = sIdx;
      G.sp = SOULS[sIdx];
      G.gender = 'male';
      G.P = createPlayer('Lâm Phong', G.sp.id);
      G.P.lv = 1;
      G.P.innateTalent = {
        physiqueId: 'hon_don_the',
        physiqueTier: 'supreme',
        spiritRootElement: 'hoa',
        spiritRootGrade: 'thien_linh_can',
        source: 'server',
        rolledAt: new Date().toISOString(),
      };
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.cam.cx = G.P.x;
      G.cam.cy = G.P.y;
      G.showInnateTalentAwakeningCard();
      await new Promise((r) => setTimeout(r, 320));

      return {
        realm: realmLabel(G.P.lv),
        khinhCong: G.P.khinhCong,
        khinhCongMax: G.P.khinhCongMax,
        physiqueTitle: document.getElementById('awakeningPhysiqueName')?.textContent || '',
        rootTitle: document.getElementById('awakeningRootName')?.textContent || '',
        dantianTitle: document.getElementById('awakeningDantianName')?.textContent || '',
      };
    })()`);
    console.log('  Shot 1 Check:', JSON.stringify(shot1Check));
    assert.equal(shot1Check.realm, 'Luyện Khí Tầng 1');
    assert.equal(shot1Check.khinhCong, 35);
    assert.equal(shot1Check.khinhCongMax, 35);
    assert.ok(shot1Check.physiqueTitle.includes('Hỗn Độn Thể'));
    assert.ok(shot1Check.rootTitle.includes('Thiên Linh Căn'));
    assert.ok(shot1Check.dantianTitle.includes('Sơ Khai Khí Hải'));
    await cdp.snap('v216_shot1_awakening_card_lv1.png');

    // SHOT 2: Profile UI at Kết Đan Tầng 7 (Lv.21 Bottleneck) showing 3 separate blocks + 5 new stats + 4-part additive formula
    const shot2Check = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { closeAllPages } = await import('/js/core/uiManager.js');
      const { openProfile } = await import('/js/systems/profileUI.js');
      const { recalcStats, getDetailedStats } = await import('/js/entities/player.js');
      const { makeSetItem } = await import('/js/config/items.js');
      const { setCanonicalGold, setCanonicalKnb } = await import('/js/systems/currencyStore.js');
      const { xpNeed } = await import('/js/config/constants.js');

      closeAllPages(G);
      G.P.lv = 21; // Kết Đan Tầng 7 (Bình Cảnh!)
      G.P.attrs = { str: 38, spi: 18, con: 30, agi: 22, men: 26 };
      G.P.innateTalent = {
        physiqueId: 'hoang_co_thanh_the',
        physiqueTier: 'saint',
        spiritRootElement: 'loi',
        spiritRootGrade: 'song_linh',
        source: 'server',
      };
      G.P.pillToxicity = 24;
      G.P.pillToxicityUpdatedAt = Date.now();
      G.P.eq.weapon = makeSetItem('SET_01', 'weapon', 2);
      G.P.eq.armor = makeSetItem('SET_01', 'armor', 2);
      setCanonicalGold(G.P, 4318, 'qa_v216');
      setCanonicalKnb(G.P, 12, 'qa_v216');
      recalcStats(G.P, G.sp);
      G.P.xp = xpNeed(21, G.P);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.P.khinhCong = G.P.khinhCongMax;

      openProfile(G);
      await new Promise((r) => setTimeout(r, 350));
      // Scroll left & right panels slightly so all 3 decoupled blocks (Thể Chất / Linh Căn / Đan Điền) & all 5 new stats are visible in frame!
      const scrollers = document.querySelectorAll('#profRootGrid .ui-scroll');
      if (scrollers[0]) scrollers[0].scrollTop = 260;
      if (scrollers[1]) scrollers[1].scrollTop = 290;
      await new Promise((r) => setTimeout(r, 120));

      const st = getDetailedStats(G.P);
      return {
        hasBlockPhysique: Boolean(document.getElementById('profBlockPhysique')),
        hasBlockSpiritRoot: Boolean(document.getElementById('profBlockSpiritRoot')),
        hasBlockDantian: Boolean(document.getElementById('profBlockDantian')),
        hpHtml: document.getElementById('profStatHp')?.textContent || '',
        senseHtml: document.getElementById('profStatSense')?.textContent || '',
        daoHeartHtml: document.getElementById('profStatDaoHeart')?.textContent || '',
        critResHtml: document.getElementById('profStatCritRes')?.textContent || '',
        tenacityHtml: document.getElementById('profStatTenacity')?.textContent || '',
        purityHtml: document.getElementById('profStatPurity')?.textContent || '',
        hpSumOk: (st.hp.base + st.hp.fromRealmAndStats + st.hp.fromInnateAndDantian + st.hp.fromEquipAndSet) === st.hp.total,
        mpSumOk: (st.mp.base + st.mp.fromRealmAndStats + st.mp.fromInnateAndDantian + st.mp.fromEquipAndSet) === st.mp.total,
      };
    })()`);
    console.log('  Shot 2 Check:', JSON.stringify(shot2Check));
    assert.equal(shot2Check.hasBlockPhysique, true);
    assert.equal(shot2Check.hasBlockSpiritRoot, true);
    assert.equal(shot2Check.hasBlockDantian, true);
    assert.equal(shot2Check.hpSumOk, true);
    assert.equal(shot2Check.mpSumOk, true);
    assert.ok(shot2Check.senseHtml.length > 0 && shot2Check.daoHeartHtml.length > 0);
    assert.ok(shot2Check.critResHtml.includes('%') && shot2Check.tenacityHtml.includes('%'));
    await cdp.snap('v216_shot2_profile_3blocks_5stats.png');

    // SHOT 3: Overworld HUD with Top-Left Blood Plate (336×118) untouched, clean 7-layer realm & dual-tier currency
    const shot3Check = await cdp.evalJs(`(async () => {
      const G = window.G;
      const { closeAllPages } = await import('/js/core/uiManager.js');
      const { realmLabel } = await import('/js/config/constants.js');
      closeAllPages(G);
      G.D = null;
      await new Promise((r) => setTimeout(r, 450));
      return {
        realm: realmLabel(G.P.lv),
        khinhCong: Math.floor(G.P.khinhCong),
        khinhCongMax: Math.floor(G.P.khinhCongMax),
      };
    })()`);
    console.log('  Shot 3 Check:', JSON.stringify(shot3Check));
    assert.equal(shot3Check.realm, 'Kết Đan Tầng 7');
    await cdp.snap('v216_shot3_hud_7layers_clean.png');

    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + cdp.pageErrors.join('; '));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + cdp.consoleErrors.join('; '));
    assert.equal(cdp.networkErrors.length, 0, 'Network errors: ' + cdp.networkErrors.join('; '));
    console.log('\n✅ ALL 3 REAL CHROME CDP SCREENSHOTS & v2.16.0 ASSERTIONS PASSED (0 ERRORS)!\n');
  } finally {
    cdp.close();
  }
})();
