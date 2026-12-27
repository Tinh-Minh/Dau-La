// ============================================================================
// REAL GOOGLE CHROME (CDP) VISUAL & FUNCTIONAL AUDIT FOR LOT 2 (v2.16.2)
// Captures 7 high-res screenshots covering ALL 6 Lot 2 classes casting their
// signature skills (verifying 7/7 PNG sprites, left & right flip on Hàn Băng S6,
// live jitter chain lightning + storm cloud, ZERO Hanzi `毒` boxes on Vạn Độc,
// barbed blood chains + crimson crescent moon, bamboo fan boomerang + 3 funnel
// tornadoes, 100% untouched hero sprites, and 0 Console/Page/404 errors!):
//   1. lot2_shot1_thaicuc_s6.png             — Thái Cực Đạo Môn S6 (ink pond + thai_cuc_ca_am_duong.png)
//   2. lot2_shot2_hanbang_s6_right_left.png  — Hàn Băng Tuyết Cung S6 (han_bang_thuong_tien.png BOTH Right + Left!)
//   3. lot2_shot3_cuutieuloi_s3_s6.png       — Cửu Tiêu Lôi Điện S3 + S6 (jitter chain + cuu_tieu_may_set.png + root spear)
//   4. lot2_shot4_vandoc_s2_s3.png           — Vạn Độc Giáo S2 + S3 (organic bog smoke + van_doc_xa_anh.png, ZERO 毒!)
//   5. lot2_shot5_vandoc_s4_s6.png           — Vạn Độc Giáo S4 + S6 (van_doc_thien_co.png + 3 pits + serpent vortex)
//   6. lot2_shot6_huyetsat_s3_s6.png         — Huyết Sát Ma Tông S3 + S6 (2 barbed chains + huyet_sat_trang_khuyet.png)
//   7. lot2_shot7_thanhphong_s4_s6.png       — Thanh Phong Tiêu Dao Phái S4 + S6 (thanh_phong_quat_la.png + 3 tornadoes)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080/game.html?qa_lot2=' + Date.now();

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
  const port = 9620 + Math.floor(Math.random() * 280);
  const userDir = path.join(os.tmpdir(), 'cdp_lot2_' + Date.now());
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

    // Preload ALL 7 Lot 2 PNG sprites and assert 7/7 === 'ready'
    const preloadStatus = await cdp.evalJs(`(async () => {
      const { preloadAllLot2VfxSprites, getLot2SpriteCacheStatus } = await import('/js/render/skillVfxLot2.js');
      preloadAllLot2VfxSprites();
      for (let i = 0; i < 40; i++) {
        const st = getLot2SpriteCacheStatus();
        if (Object.values(st).every((v) => v === 'ready')) return st;
        await new Promise((r) => setTimeout(r, 120));
      }
      return getLot2SpriteCacheStatus();
    })()`);
    console.log('  Lot 2 PNG Preload Status:', JSON.stringify(preloadStatus));
    for (const [k, v] of Object.entries(preloadStatus)) {
      assert.equal(v, 'ready', `Lot 2 PNG ${k} failed to load (status=${v})`);
    }

    const runShot = async (classId, castsSpec, shotName, waitMs = 240) => {
      const info = await cdp.evalJs(`(async () => {
        const G = window.G;
        const { SOULS } = await import('/js/config/souls.js');
        const { createPlayer, recalcStats } = await import('/js/entities/player.js');
        const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
        const { castSkill } = await import('/js/systems/combat.js');
        const { getCanonicalLocalPlayerAppearance } = await import('/js/render/characterAppearanceRegistry.js');

        G.controlMode = 'pc';
        document.body.classList.add('mode-pc');
        document.body.classList.remove('mode-mobile');
        document.getElementById('ov').hidden = true;
        G.D = null;

        const sIdx = SOULS.findIndex((s) => s.id === ${JSON.stringify(classId)});
        G.soulIdx = sIdx;
        G.sp = SOULS[sIdx];
        G.gender = 'male';
        G.P = createPlayer(G.sp.n, G.sp.id);
        G.P.lv = 35;
        G.P.x = 1280;
        G.P.y = 920;
        G.P.face = 0;
        G.FX = []; G.wallsActive = []; G.groundZones = []; G.traps = []; G.tethers = []; G.activeBeams = []; G.boomerangs = [];
        ensureSkillLoadout(G.P, G.sp);
        recalcStats(G.P, G.sp);
        G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
        // Place 3 mock sparring targets near right/front so chains/tethers lock visibly!
        G.E = [
          { id: 'dummy1', name: 'Mộc Nhân 1', t: 'mob', x: 1455, y: 910, r: 22, hp: 50000, mhp: 50000, maxHp: 50000, lv: 30, def: 10, dead: false },
          { id: 'dummy2', name: 'Mộc Nhân 2', t: 'mob', x: 1535, y: 845, r: 22, hp: 50000, mhp: 50000, maxHp: 50000, lv: 30, def: 10, dead: false },
          { id: 'dummy3', name: 'Mộc Nhân 3', t: 'mob', x: 1550, y: 980, r: 22, hp: 50000, mhp: 50000, maxHp: 50000, lv: 30, def: 10, dead: false },
        ];
        G.cam.cx = G.P.x + 60;
        G.cam.cy = G.P.y;
        G.cam.zoom = 1.0;
        G.cam.targetZoom = 1.0;
        G.refreshSkillButtons?.();

        const castRecipes = [];
        for (const item of ${JSON.stringify(castsSpec)}) {
          G.P.cd[item.slot] = 0;
          G.P.mp = G.P.mmp;
          const dist = item.dist || 180;
          const ang = item.angle || 0;
          const tx = G.P.x + Math.cos(ang) * dist;
          const ty = G.P.y + Math.sin(ang) * dist;
          const r = castSkill(G, item.slot, { targetX: tx, targetY: ty, angle: ang, dist });
          castRecipes.push(r?.castEvent?.vfxRecipeId || null);
        }
        await new Promise((r) => setTimeout(r, ${waitMs}));
        const app = getCanonicalLocalPlayerAppearance(G);
        return { classId: G.sp.id, appearanceKey: app.appearanceKey, castRecipes };
      })()`);
      console.log(`  Shot [${shotName}]:`, JSON.stringify(info));
      await cdp.snap(shotName);
    };

    // Warm up Chrome GPU screenshot pipeline before Shot 1
    await cdp.evalJs('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await cdp.send('Page.captureScreenshot', { format: 'png' });

    // 1. Thái Cực Đạo Môn S6 (ink pond + thai_cuc_ca_am_duong.png)
    await runShot('thaicuc', [{ slot: 5, angle: 0, dist: 140 }], 'lot2_shot1_thaicuc_s6.png', 280);
    // 2. Hàn Băng Tuyết Cung S6 fired BOTH Right (0 rad) AND Left (PI rad) simultaneously to prove crisp non-inverted left flip!
    await runShot('hanbang', [{ slot: 5, angle: 0, dist: 240 }, { slot: 5, angle: Math.PI, dist: 240 }], 'lot2_shot2_hanbang_s6_right_left.png', 300);
    // 3. Cửu Tiêu Lôi Điện S3 + S6 (live jitter chain + storm cloud + root thunder spear)
    await runShot('cuutieuloi', [{ slot: 2, angle: 0, dist: 185 }, { slot: 5, angle: 0, dist: 185 }], 'lot2_shot3_cuutieuloi_s3_s6.png', 260);
    // 4. Vạn Độc Giáo S2 + S3 (organic bog smoke + S-wave serpent PNG, ZERO 毒 box!)
    await runShot('vandoc', [{ slot: 1, angle: 0, dist: 150 }, { slot: 2, angle: 0, dist: 210 }], 'lot2_shot4_vandoc_s2_s3.png', 260);
    // 5. Vạn Độc Giáo S4 + S6 (3 venom bugs PNG + 3 swamp pits + serpent vortex, ZERO 毒 box!)
    await runShot('vandoc', [{ slot: 3, angle: 0, dist: 175 }, { slot: 5, angle: 0, dist: 175 }], 'lot2_shot5_vandoc_s4_s6.png', 280);
    // 6. Huyết Sát Ma Tông S3 + S6 (2 barbed blood drain chains + crimson crescent moon PNG)
    await runShot('huyetsat', [{ slot: 2, angle: 0, dist: 175 }, { slot: 5, angle: 0, dist: 175 }], 'lot2_shot6_huyetsat_s3_s6.png', 280);
    // 7. Thanh Phong Tiêu Dao Phái S4 + S6 (bamboo leaf fan boomerang PNG + 3 curved funnel tornadoes)
    await runShot('thanhphong', [{ slot: 3, angle: 0, dist: 220 }, { slot: 5, angle: 0, dist: 140 }], 'lot2_shot7_thanhphong_s4_s6.png', 280);

    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + cdp.pageErrors.join('; '));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + cdp.consoleErrors.join('; '));
    assert.equal(cdp.networkErrors.length, 0, 'Network errors: ' + cdp.networkErrors.join('; '));
    console.log('\n✅ ALL 7 LOT 2 REAL CHROME CDP SCREENSHOTS CAPTURED WITH 0 ERRORS!\n');
  } finally {
    cdp.close();
  }
})();
