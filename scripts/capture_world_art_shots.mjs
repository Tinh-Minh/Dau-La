// Reusable BEFORE/AFTER Chrome CDP Screenshot Capturer for World Scenery Art Pass
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const mode = process.argv.includes('--after') ? 'after' : 'before';
const outDir = path.join(process.cwd(), `tmp_art_${mode}`);
fs.mkdirSync(outDir, { recursive: true });

const exe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
if (!exe) throw new Error('Chrome/Edge not found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const port = 9682 + Math.floor(Math.random() * 120);
  const userDir = path.join(os.tmpdir(), `cdp_art_${mode}_${Date.now()}`);
  const proc = spawn(
    exe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1280,720',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let wsUrl;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Failed to obtain CDP URL');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
    if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') consoleErrors.push(m.params.message.text);
    if (m.method === 'Network.responseReceived' && m.params?.response?.status >= 400) {
      const u = m.params.response.url || '';
      if (!u.includes('favicon') && !u.includes('supabase.co')) httpErrors.push(`${m.params.response.status} ${u}`);
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const cid = id++;
    pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id: cid, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r?.result?.value;
  };
  const setVp = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await evalJs(`(() => {
      if (window.G) window.G.controlMode = ${mobile ? "'mobile'" : "'pc'"};
      document.body.classList.toggle('mode-mobile', ${mobile});
      document.body.classList.toggle('mode-pc', ${!mobile});
      document.body.classList.toggle('platform-mobile', ${mobile});
      document.body.classList.toggle('platform-pc', ${!mobile});
      window.dispatchEvent(new Event('resize'));
    })()`);
    await sleep(220);
  };
  const snap = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(outDir, `${mode}_${name}.png`);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log('Saved:', outPath);
  };

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Console.enable');
    await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://localhost:8080/game.html?art_${mode}=${Date.now()}` });

    for (let i = 0; i < 60; i++) {
      if (await evalJs('Boolean(window.G && window.G.cam)')) break;
      await sleep(180);
    }

    await evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc', 'platform-pc');
      const ov = document.getElementById('ov');
      if (ov) ov.hidden = true;
      G.soulIdx = 3; G.sp = SOULS[3]; G.gender = 'male';
      G.P = createPlayer('Kiếm Khách Tiên Cảnh', G.sp.id);
      G.P.lv = 45;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.P.x = 760; G.P.y = 580; G.cam.cx = 760; G.cam.cy = 580;
      const b = document.getElementById('dgGlobalBanner');
      if (b) b.style.display = 'none';
      // Wait for all 36 new environment sprites to finish decoding cleanly
      const { assets, ALL_ENVIRONMENT_SPRITE_KEYS } = await import('/js/core/assetLoader.js');
      assets.prefetchKeys(ALL_ENVIRONMENT_SPRITE_KEYS);
      for (let w = 0; w < 35; w++) {
        if (ALL_ENVIRONMENT_SPRITE_KEYS.every((k) => assets.getImage(k))) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      return true;
    })()`);

    // 1. Thiên Thành
    await sleep(950);
    await snap('1_thien_thanh');

    // 2. Thảo Nguyên (outside city near river & road)
    await evalJs(`(async () => {
      const { RIVERS, ROADS } = await import('/js/config/worldData.js');
      const riv = (RIVERS || []).find(rv => rv.regionId === 0);
      const pt = riv ? riv.pts[Math.floor(riv.pts.length * 0.45)] : [2900, 2200];
      const G = window.G;
      G.inHomestead = false; G.inSect = false; G.dungeon = null;
      G.P.x = pt[0] - 90; G.P.y = pt[1] + 40;
      G.cam.cx = G.P.x; G.cam.cy = G.P.y;
    })()`);
    await sleep(950);
    await snap('2_thao_nguyen');

    // 3. Bờ Biển (shoreline of Continent 0)
    await evalJs(`(async () => {
      const { REGIONS } = await import('/js/config/worldData.js');
      const poly = REGIONS[0].landPoly;
      const pt = poly[Math.floor(poly.length * 0.25)];
      const G = window.G;
      G.P.x = pt[0]; G.P.y = pt[1];
      G.cam.cx = pt[0]; G.cam.cy = pt[1];
    })()`);
    await sleep(950);
    await snap('3_bo_bien');

    // 4. Gia Viên
    await evalJs(`(() => {
      const G = window.G;
      G.inHomestead = true; G.inSect = false; G.dungeon = null;
      G.P.homestead = { landTier: 3, houseTier: 4, plots: [], decor: [] };
      G.P.x = 1220; G.P.y = 780; G.cam.cx = 1220; G.cam.cy = 780;
    })()`);
    await sleep(750);
    await snap('4_gia_vien');

    // 5. Sơn Môn
    await evalJs(`(() => {
      const G = window.G;
      G.inHomestead = false; G.inSect = true; G.dungeon = null;
      G.P.sect = { founded: true, name: 'Thanh Vân Tiên Môn', level: 3, treasury: 500, disciples: [], applicants: [] };
      G.P.x = 1480; G.P.y = 1220; G.cam.cx = 1480; G.cam.cy = 1220;
    })()`);
    await sleep(750);
    await snap('5_son_mon');

    // 6. Bí Cảnh (Floor 1 Boss Room)
    await evalJs(`(async () => {
      const G = window.G;
      G.inHomestead = false; G.inSect = false;
      const { DUNGEONS_100 } = await import('/js/data/dungeons100.js');
      const { buildDungeon100Floor } = await import('/js/systems/dungeonEngine.js');
      const def = DUNGEONS_100.find(d => d.tier === 3) || DUNGEONS_100[0];
      const dg = buildDungeon100Floor(def, 1, {
        id: 'art-preview-instance',
        player_count: 1,
        max_players: def.maxPlayers || 25,
        status: 'in_progress',
      });
      G.dungeon = dg;
      const bx = dg.bossRoom ? dg.bossRoom.x + dg.bossRoom.w * 0.5 : (dg.mapW * 0.72);
      const by = dg.bossRoom ? dg.bossRoom.y + dg.bossRoom.h * 0.5 : (dg.mapH * 0.5);
      G.P.x = bx - 120; G.P.y = by;
      G.cam.cx = bx - 40; G.cam.cy = by;
    })()`);
    await sleep(750);
    await snap('6_bi_canh');

    // 7. Mobile Landscape 844x390 (Thiên Thành / Thảo Nguyên)
    await setVp(844, 390, true);
    await evalJs(`(() => {
      const G = window.G;
      G.dungeon = null; G.inHomestead = false; G.inSect = false;
      G.P.x = 760; G.P.y = 580; G.cam.cx = 760; G.cam.cy = 580;
    })()`);
    await sleep(800);
    await snap('7_mobile_844x390');

    // Measure frame time (ms) on 30 rAF frames
    const perf = await evalJs(`(async () => {
      const times = [];
      let prev = performance.now();
      for (let i = 0; i < 24; i++) {
        await new Promise(r => requestAnimationFrame(r));
        const now = performance.now();
        times.push(now - prev);
        prev = now;
      }
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      return { avgFrameMs: +avg.toFixed(2), estFps: +(1000 / Math.max(1, avg)).toFixed(1) };
    })()`);

    console.log(JSON.stringify({ mode, consoleErrors, pageErrors, httpErrors, perf }, null, 2));
  } finally {
    ws.close();
    proc.kill();
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => { console.error(err); process.exit(1); });

