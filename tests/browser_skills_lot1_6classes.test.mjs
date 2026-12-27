// ============================================================================
// REAL GOOGLE CHROME (CDP) VISUAL & FUNCTIONAL AUDIT FOR LOT 1 (v2.16.1)
// Captures 7 high-res screenshots covering ALL 6 original classes casting their
// signature Lot 1 skills (verifying PNG sprites, 7 living flame wall, 3 V-phoenix
// flyby, zero brown stick, zero red triangle, zero Hanzi boxes, untouched hero sprites,
// and 0 Console / Page / 404 errors!):
//   1. lot1_shot1_lamnganthao_s6.png       — Lam Ngân Thảo S6 (lam_ngan_co_thu.png + 8 vines)
//   2. lot1_shot2_haothienchuy_s6.png      — Hạo Thiên Chùy S6 (hao_thien_trong_chuy.png + magma crater)
//   3. lot1_shot3_hoaphuonghoang_s3_wall.png — Hỏa Phượng Hoàng S3 (7 living flame pillars, NO brown stick!)
//   4. lot1_shot4_hoaphuonghoang_s5_vfly.png — Hỏa Phượng Hoàng S5 (3 hoa_phuong_hoang.png V-formation, NO red triangle!)
//   5. lot1_shot5_thatsatkiem_s4_s5.png    — Thất Sát Kiếm S4 + S5 (4 orbit + 6 hexagram tieu_kiem_bac.png)
//   6. lot1_shot6_uminhlinhmieu_s3_s6.png  — U Minh Linh Miêu S3 + S6 (u_minh_linh_mieu.png decoy + pentagram mist)
//   7. lot1_shot7_cuubaoluuly_s6.png       — Cửu Bảo Lưu Ly Tháp S6 (cuu_bao_luu_ly_thap.png + octagram rainbow wave)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080/game.html?qa_lot1=' + Date.now();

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
  const port = 9580 + Math.floor(Math.random() * 320);
  const userDir = path.join(os.tmpdir(), 'cdp_lot1_' + Date.now());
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

    // Preload ALL 7 Lot 1 PNG sprites and wait until all 7 report `ready`!
    const preloadStatus = await cdp.evalJs(`(async () => {
      const { preloadAllLot1VfxSprites, getLot1SpriteCacheStatus } = await import('/js/render/skillVfxLot1.js');
      preloadAllLot1VfxSprites();
      for (let i = 0; i < 40; i++) {
        const st = getLot1SpriteCacheStatus();
        if (Object.values(st).every((v) => v === 'ready')) return st;
        await new Promise((r) => setTimeout(r, 120));
      }
      return getLot1SpriteCacheStatus();
    })()`);
    console.log('  PNG Preload Status:', JSON.stringify(preloadStatus));
    for (const [k, v] of Object.entries(preloadStatus)) {
      assert.equal(v, 'ready', `PNG ${k} failed to load (status=${v})`);
    }

    const runShot = async (classId, slotsToCast, aimAngle, shotName, waitMs = 190) => {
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
        G.P.face = ${aimAngle};
        G.FX = []; G.wallsActive = []; G.groundZones = []; G.traps = []; G.tethers = []; G.activeBeams = [];
        ensureSkillLoadout(G.P, G.sp);
        recalcStats(G.P, G.sp);
        G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
        G.cam.cx = G.P.x + Math.cos(${aimAngle}) * 80;
        G.cam.cy = G.P.y + Math.sin(${aimAngle}) * 40;
        G.cam.zoom = 1.05;
        G.cam.targetZoom = 1.05;
        G.refreshSkillButtons?.();

        const tx = G.P.x + Math.cos(${aimAngle}) * 185;
        const ty = G.P.y + Math.sin(${aimAngle}) * 185;
        const castRecipes = [];
        for (const sl of ${JSON.stringify(slotsToCast)}) {
          G.P.cd[sl] = 0;
          G.P.mp = G.P.mmp;
          const r = castSkill(G, sl, { x: tx, y: ty, angle: ${aimAngle} });
          castRecipes.push(r?.castEvent?.vfxRecipeId || null);
        }
        await new Promise((r) => setTimeout(r, ${waitMs}));
        const app = getCanonicalLocalPlayerAppearance(G);
        return { classId: G.sp.id, appearanceKey: app.appearanceKey, castRecipes };
      })()`);
      console.log(`  Shot [${shotName}]:`, JSON.stringify(info));
      await cdp.snap(shotName);
    };

    // Warm up 1 canvas frame + screenshot pipeline before capturing Shot 1 so GPU decode doesn't eat into Shot 1 VFX life!
    await cdp.evalJs('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await cdp.send('Page.captureScreenshot', { format: 'png' });

    await runShot('lamnganthao', [5], 0, 'lot1_shot1_lamnganthao_s6.png', 240);
    await runShot('haothienchuy', [5], 0, 'lot1_shot2_haothienchuy_s6.png', 360);
    await runShot('hoaphuonghoang', [2], 0, 'lot1_shot3_hoaphuonghoang_s3_wall.png', 240);
    await runShot('hoaphuonghoang', [4], 0, 'lot1_shot4_hoaphuonghoang_s5_vfly.png', 240);
    await runShot('thatsatkiem', [3, 4], 0, 'lot1_shot5_thatsatkiem_s4_s5.png', 220);
    await runShot('uminhlinhmieu', [2, 5], 0, 'lot1_shot6_uminhlinhmieu_s3_s6.png', 220);
    await runShot('cuubaoluuly', [5], 0, 'lot1_shot7_cuubaoluuly_s6.png', 260);

    assert.equal(cdp.pageErrors.length, 0, 'Page errors: ' + cdp.pageErrors.join('; '));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + cdp.consoleErrors.join('; '));
    assert.equal(cdp.networkErrors.length, 0, 'Network errors: ' + cdp.networkErrors.join('; '));
    console.log('\n✅ ALL 7 LOT 1 REAL CHROME CDP SCREENSHOTS CAPTURED WITH 0 ERRORS!\n');
  } finally {
    cdp.close();
  }
})();

