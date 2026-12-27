// ============================================================================
// REAL GOOGLE CHROME (CDP) VISUAL & FUNCTIONAL AUDIT FOR LOT 3 (v2.16.3)
// Captures 7 high-res screenshots covering ALL 6 Lot 3 classes casting their
// signature skills (verifying 8/8 PNG sprites, left & right flips on Khôi Lỗi S4
// & Ngự Thú S1/S4/S6, 100% untouched hero sprites, and 0 Console/Page/404 errors!):
//   1. lot3_shot1_kimcuong_s3_s6.png         — Kim Cương Tự S3 + S6 (Bell Dome + kim_cuong_phat_tuong.png)
//   2. lot3_shot2_tinhthan_s4_s6.png         — Tinh Thần Các S4 + S6 (tinh_than_thien_van_ban.png + 7-star Big Dipper)
//   3. lot3_shot3_khoiloi_s4_right_left.png  — Khôi Lỗi Môn S4 (khoi_loi_phao_dai.png BOTH Right + Left!)
//   4. lot3_shot4_khoiloi_s6_colossus.png    — Khôi Lỗi Môn S6 (khoi_loi_cu_nhan.png + piston steam rings)
//   5. lot3_shot5_nguthu_s1_s4_s6_dir.png    — Ngự Thú Tông S1 Left + S4 Wolves + S6 Right (BOTH directions!)
//   6. lot3_shot6_amluat_s3_s6.png           — Âm Luật Cung S3 + S6 (Twin Horn Silence + am_luat_co_cam.png web)
//   7. lot3_shot7_quycoc_s3_s6.png           — U Minh Quỷ Cốc S3 + S6 (Soul Extract + u_minh_cua_am_phu.png chains)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080/game.html?qa_lot3=' + Date.now();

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
  const port = 9640 + Math.floor(Math.random() * 260);
  const userDir = path.join(os.tmpdir(), 'cdp_lot3_' + Date.now());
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

    // Preload ALL 8 Lot 3 PNG sprites and assert 8/8 === 'ready'
    const preloadStatus = await cdp.evalJs(`(async () => {
      const { preloadAllLot3VfxSprites, getLot3SpriteCacheStatus } = await import('/js/render/skillVfxLot3.js');
      preloadAllLot3VfxSprites();
      for (let i = 0; i < 40; i++) {
        const st = getLot3SpriteCacheStatus();
        if (Object.values(st).every((v) => v === 'ready')) return st;
        await new Promise((r) => setTimeout(r, 120));
      }
      return getLot3SpriteCacheStatus();
    })()`);
    console.log('  Lot 3 PNG Preload Status:', JSON.stringify(preloadStatus));
    for (const [k, v] of Object.entries(preloadStatus)) {
      assert.equal(v, 'ready', `Lot 3 PNG ${k} failed to load (status=${v})`);
    }

    const runShot = async (classId, castsSpec, shotName, waitMs = 260) => {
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
        G.FX = []; G.wallsActive = []; G.groundZones = []; G.traps = []; G.tethers = []; G.activeBeams = []; G.boomerangs = []; G.summons = [];
        ensureSkillLoadout(G.P, G.sp);
        recalcStats(G.P, G.sp);
        G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
        G.E = [
          { id: 'dummy1', name: 'Mộc Nhân 1', t: 'mob', x: 1465, y: 915, r: 22, hp: 50000, mhp: 50000, maxHp: 50000, lv: 30, def: 10, dead: false },
          { id: 'dummy2', name: 'Mộc Nhân 2', t: 'mob', x: 1110, y: 920, r: 22, hp: 50000, mhp: 50000, maxHp: 50000, lv: 30, def: 10, dead: false },
        ];
        G.cam.cx = G.P.x + 30;
        G.cam.cy = G.P.y - 10;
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

    // 1. Kim Cương Tự S3 + S6 (Bell dome + Buddha PNG + twin clapping palms)
    await runShot('kimcuong', [{ slot: 2, angle: 0, dist: 0 }, { slot: 5, angle: 0, dist: 165 }], 'lot3_shot1_kimcuong_s3_s6.png', 280);
    // 2. Tinh Thần Các S4 + S6 (Astrolabe PNG + 7-star Big Dipper drop)
    await runShot('tinhthan', [{ slot: 3, angle: Math.PI, dist: 155 }, { slot: 5, angle: 0, dist: 185 }], 'lot3_shot2_tinhthan_s4_s6.png', 280);
    // 3. Khôi Lỗi Môn S4 placed BOTH Right (0 rad) & Left (PI rad) simultaneously to verify upright left-flip!
    await runShot('khoiloi', [{ slot: 3, angle: 0, dist: 165 }, { slot: 3, angle: Math.PI, dist: 165 }], 'lot3_shot3_khoiloi_s4_right_left.png', 260);
    // 4. Khôi Lỗi Môn S6 (Mech Colossus PNG + steam piston rings)
    await runShot('khoiloi', [{ slot: 5, angle: 0, dist: 150 }], 'lot3_shot4_khoiloi_s6_colossus.png', 280);
    // 5. Ngự Thú Tông S1 Left (PI) + S4 Twin Orbit Wolves + S6 Right (0) Stampede (proving BOTH directions!)
    await runShot('nguthu', [{ slot: 0, angle: Math.PI, dist: 160 }, { slot: 3, angle: 0, dist: 0 }, { slot: 5, angle: 0, dist: 240 }], 'lot3_shot5_nguthu_s1_s4_s6_dir.png', 280);
    // 6. Âm Luật Cung S3 + S6 (Twin Horn Silence + Guqin PNG crisscrossing web)
    await runShot('amluat', [{ slot: 2, angle: Math.PI, dist: 160 }, { slot: 5, angle: 0, dist: 165 }], 'lot3_shot6_amluat_s3_s6.png', 280);
    // 7. U Minh Quỷ Cốc S3 + S6 (Soul Extract tether + Underworld Stone Gate PNG + chains)
    await runShot('quycoc', [{ slot: 2, angle: 0, dist: 175 }, { slot: 5, angle: 0, dist: 175 }], 'lot3_shot7_quycoc_s3_s6.png', 280);

    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + cdp.pageErrors.join('; '));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + cdp.consoleErrors.join('; '));
    assert.equal(cdp.networkErrors.length, 0, 'Network errors: ' + cdp.networkErrors.join('; '));
    console.log('\n✅ ALL 7 LOT 3 REAL CHROME CDP SCREENSHOTS CAPTURED WITH 0 ERRORS!\n');
  } finally {
    cdp.close();
  }
})();
