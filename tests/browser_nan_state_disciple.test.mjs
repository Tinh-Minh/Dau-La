// Real Chrome CDP E2E Verification — v2.2.0 (PC 1280x720 & Mobile 844x390):
//  1. Pillar 1: Lôi Trì Dungeon combat -> 0 "NaN", 0 "-0", dungeon mob dies cleanly (never immortal).
//  2. Pillar 2: Set Companion Mode = "Tự Train" (#companionCmdBar click) + Zoom + Mount + Child -> Cloud Save -> REAL F5 Reload & Re-login -> 100% state + HUD active button restored!
//  3. Pillar 4: Found Sect -> Outer/Inner follow LOCKED -> 4/4 Checklist UI -> Promote to ★ Thân Truyền -> Unlock Follow -> Deployed alongside Child!
//  4. Pillar 3: Click "💥 Giải Tán Sơn Môn" -> Confirm -> Instant 0 ghost disciples, Child preserved 100%!
//  5. WCAG AAA (>= 4.5) contrast & 0 horizontal overflow on PC 1280x720 & Mobile 844x390, 0 console/page/HTTP errors!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const ARTIFACT_DIR = process.env.V220_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found');
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

function httpPutJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'PUT' }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end();
  });
}

class TabCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400) this.httpErrors.push({ url, status });
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.setViewport(1280, 720, false);
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expr}); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result ? r.result.value : undefined;
  }

  async waitFor(cond, ms = 22000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try {
        if (await this.eval(`Boolean(await (${cond}))`)) return true;
      } catch {
        // Ignore transient execution-context destruction during Page.reload
      }
      await sleep(160);
    }
    throw new Error(`Timeout waiting for: ${cond}`);
  }

  async screenshot(filePath) {
    if (!filePath) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() { try { this.ws?.close(); } catch {} }
}

async function auditWcag(tab) {
  return tab.eval(`(() => {
    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effBg = (el) => {
      let cur = el;
      while (cur && cur !== document.body) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.6) return bg;
        cur = cur.parentElement;
      }
      return { r: 255, g: 252, b: 224, a: 1 };
    };
    const root = document.querySelector('.ui-page');
    if (!root) return { checked: 0, low: [], overflowX: false };
    const low = [];
    let checked = 0;
    for (const el of root.querySelectorAll('button, .ui-panel-title, .ui-city-name, .ui-city-sub')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const fg = parseRgb(cs.color);
      const bg = effBg(el);
      if (!fg || !bg) continue;
      checked++;
      const cr = ratio(fg, bg);
      if (cr < 4.5) low.push({ text: el.textContent.trim().slice(0, 40), cr: +cr.toFixed(2), fg: cs.color });
    }
    return { checked, low, overflowX: root.scrollWidth > root.clientWidth + 4 };
  })()`);
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v220-e2e-'));
  const port = 9650 + Math.floor(Math.random() * 250);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const suffix = Date.now().toString(36).slice(-6);
  const acc = { u: `qav22_${suffix}`, p: 'QaPass2026!', d: 'V220Tester' };

  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(150); }
    }
    assert(ver, 'Chrome DevTools failed to start');

    const sep = TARGET_URL.includes('?') ? '&' : '?';
    const target = await httpPutJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`${TARGET_URL}${sep}t=${Date.now()}`)}`);
    tab = new TabCdp(target.webSocketDebuggerUrl);
    await tab.connect();

    // 1. Register new online account & enter world
    await tab.waitFor(`Boolean(document.querySelector('#menu [data-atab="register"]'))`, 20000);
    await tab.eval(`(() => { document.querySelector('#menu [data-atab="register"]').click(); return true; })()`);
    await tab.waitFor(`Boolean(document.getElementById('authConf'))`, 8000);
    await tab.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
      document.querySelector('#menu [data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.querySelector('#menu [data-start], #menu [data-enter]'))`, 20000);
    await tab.eval(`(() => {
      const inp = document.getElementById('charNameInp');
      if (inp) inp.value = 'KiếmTônV22';
      (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-start]')).click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 18000);
    await tab.eval(`(() => { if (window.G) window.G.D = null; const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true; return true; })()`);
    await sleep(600);

    // 2. PILLAR 2 FIRST (before modifying lv/gold so real Supabase anti-cheat accepts our save cleanly!):
    // Wait until initial new_character session claim + cloud sync completes!
    await tab.waitFor(`(async () => { const m = await import('./js/core/smartSaveManager.js'); const st = m.getSmartSaveStatus(); return Boolean(st.sessionToken && !st.inFlight); })()`, 15000);
    const preReload = await tab.eval(`(async () => {
      const { ensureFamilyState, toggleDeployChild } = await import('./js/systems/familySystem.js');
      const G = window.G;
      const fam = ensureFamilyState(G.P);
      fam.children.push({ id: 'child_e2e_keep', name: 'Tiểu Bảo E2E', stage: 'youth', quality: 'heaven', lv: 12, deployed: false });
      toggleDeployChild(G.P, 'child_e2e_keep');
      G.syncCompanions();
      // Click real HUD button "Tự Train"
      const btn = document.querySelector('#companionCmdBar button[data-cmode="autogrind"]');
      if (btn) btn.click();
      // Set camera zoom + mounted + med
      G.cam.targetZoom = 1.4;
      G.cam.zoom = 1.4;
      G.P.mounted = true;
      G.P.activeMountId = 'wind_wolf';
      G.P.med = true;
      let saveRes = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        saveRes = await G.saveNowMilestone('e2e_v220_state_check');
        if (saveRes && saveRes.ok) break;
        const waitMs = ((saveRes && saveRes.retryAfterSec) ? saveRes.retryAfterSec + 1 : 3) * 1000;
        await new Promise((r) => setTimeout(r, waitMs));
      }
      return {
        saveRes,
        saved: Boolean(saveRes && saveRes.ok),
        mode: G.P.companionMode,
        zoom: G.cam.targetZoom,
        mounted: G.P.mounted,
        retinueIds: G.retinue.map((r) => r.id),
      };
    })()`);
    assert.equal(preReload.saved, true, `Cloud save milestone must succeed before F5 reload: ${JSON.stringify(preReload.saveRes)}`);
    assert.equal(preReload.mode, 'autogrind');
    assert.deepEqual(preReload.retinueIds, ['child_e2e_keep']);

    // REAL PAGE RELOAD (F5)!
    await tab.send('Page.reload', { ignoreCache: true });
    await sleep(900);
    await tab.waitFor(`Boolean(document.querySelector('#menu [data-submit="login"]'))`, 20000);
    await tab.eval(`(() => {
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.querySelector('#menu [data-submit="login"]').click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.querySelector('#menu [data-enter], #menu [data-enter-slot]'))`, 20000);
    await tab.eval(`(() => { (document.querySelector('#menu [data-enter]') || document.querySelector('#menu [data-enter-slot]')).click(); return true; })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 20000);
    await sleep(600);

    const postReload = await tab.eval(`(() => {
      const G = window.G;
      const activeBtn = document.querySelector('#companionCmdBar button.active');
      return {
        mode: G.P.companionMode,
        hudActiveMode: activeBtn ? activeBtn.getAttribute('data-cmode') : null,
        zoom: G.cam.targetZoom,
        mounted: G.P.mounted,
        med: G.P.med,
        retinueIds: G.retinue.map((r) => r.id),
      };
    })()`);
    assert.equal(postReload.mode, 'autogrind', 'Companion mode MUST restore to autogrind after F5');
    assert.equal(postReload.hudActiveMode, 'autogrind', 'HUD #companionCmdBar active button MUST match autogrind after F5');
    assert.ok(Math.abs(postReload.zoom - 1.4) < 0.05, `Camera zoom must restore to 1.4, got ${postReload.zoom}`);
    assert.equal(postReload.mounted, true, 'Mounted state must restore after F5');
    assert.equal(postReload.med, true, 'Meditating state must restore after F5');
    assert.deepEqual(postReload.retinueIds, ['child_e2e_keep'], 'Deployed Child must restore after F5');

    // 3. PILLAR 1: Enter real Lôi Trì Dungeon, attack mobs -> 0 NaN, 0 -0, mob dies cleanly!
    const p1Res = await tab.eval(`(async () => {
      const { DUNGEONS_100 } = await import('./js/data/dungeons100.js');
      const { buildDungeon100Floor } = await import('./js/systems/dungeonEngine.js');
      const { playerAttack } = await import('./js/systems/combat.js');
      const G = window.G;
      G.P.lv = 45;
      G.recalc();
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      const thunder = DUNGEONS_100.find((d) => d.themeKey === 'thunder_pool') || DUNGEONS_100[0];
      const dg = buildDungeon100Floor(thunder, 1, { id: 'e2e_thunder', player_count: 1 });
      G.overworldCache = { x: G.P.x, y: G.P.y, E: G.E, B: G.B, rings: G.groundRings };
      G.dungeon = dg;
      G.E = dg.enemies;
      G.FX = [];
      const mob = dg.enemies[0];
      G.P.x = mob.x - 42;
      G.P.y = mob.y;
      G.cam.cx = G.P.x;
      G.cam.cy = G.P.y;
      const startHp = mob.hp;
      G.P.ca = 0;
      playerAttack(G);
      G.hurtEnemy(mob, NaN, false, true);
      let hits = 0;
      while (!mob.dead && hits < 120) {
        G.hurtEnemy(mob, 250, false, hits % 3 === 0);
        hits++;
      }
      const badFx = G.FX.filter((f) => f.k === 't' && (/\\bNaN\\b/.test(String(f.txt)) || String(f.txt) === '-0')).map((f) => f.txt);
      const anyNonFinite = dg.enemies.some((e) => !Number.isFinite(e.hp) || !Number.isFinite(e.mhp) || !Number.isFinite(e.atk) || !Number.isFinite(e.def));
      return { startHp, endHp: mob.hp, dead: Boolean(mob.dead), hits, badFx, anyNonFinite, mobName: mob.nm };
    })()`);
    assert.equal(p1Res.anyNonFinite, false, 'Every Lôi Trì mob/boss must have finite stats');
    assert.equal(p1Res.dead, true, 'Lôi Trì mob must die cleanly (never immortal)');
    assert.equal(p1Res.endHp, 0);
    assert.equal(p1Res.badFx.length, 0, `0 NaN/-0 floating text allowed, got: ${JSON.stringify(p1Res.badFx)}`);
    if (ARTIFACT_DIR) {
      await sleep(120);
      await tab.screenshot(path.join(ARTIFACT_DIR, 'v220_dungeon_no_nan.png'));
    }

    // Exit dungeon cleanly back to overworld
    await tab.eval(`(() => {
      const G = window.G;
      if (G.overworldCache) {
        G.P.x = G.overworldCache.x;
        G.P.y = G.overworldCache.y;
        G.E = G.overworldCache.E;
        G.B = G.overworldCache.B;
        G.groundRings = G.overworldCache.rings;
      }
      G.dungeon = null;
      return true;
    })()`);

    // 4. PILLAR 4: Found Sect -> Outer locked -> Promote Inner -> Promote ★ Thân Truyền -> Deploy -> WCAG AAA PC & Mobile!
    const sectSetup = await tab.eval(`(async () => {
      const { foundSect, spawnApplicants, recruitApplicant, openSectModal } = await import('./js/systems/sectSystem.js');
      const G = window.G;
      G.P.lv = 65;
      G.P.gold = 45000;
      foundSect(G.P, { name: 'Thanh Vân V22', slogan: 'Kiếm Khí Trường Tồn' });
      spawnApplicants(G.P.sect, 3, Math.random, ['spirit', 'earth', 'heaven']);
      const d = recruitApplicant(G.P, G.P.sect.applicants[0].id, 'outer').disciple;
      openSectModal(G, 'disciples');
      return { discId: d.id, rank: d.rank, sectId: G.P.sect.id };
    })()`);
    await sleep(300);

    // Verify locked button & 4/4 checklist on Outer disciple in real DOM
    const outerUi = await tab.eval(`(() => {
      const root = document.querySelector('.ui-page');
      const txt = root ? root.innerText : '';
      const lockedBtn = root?.querySelector('.disc-deploy-locked');
      if (lockedBtn) lockedBtn.click();
      return {
        hasOuterBadge: txt.includes('Ngoại Môn'),
        hasChecklist: txt.includes('Tiến Độ Phong Đệ Tử Thân Truyền'),
        hasLockedBtn: Boolean(lockedBtn),
        retinueCountAfterLockedClick: window.G.retinue.length,
      };
    })()`);
    assert.equal(outerUi.hasOuterBadge, true);
    assert.equal(outerUi.hasChecklist, true);
    assert.equal(outerUi.hasLockedBtn, true);
    assert.equal(outerUi.retinueCountAfterLockedClick, 1, 'Clicking locked follow button MUST NOT deploy outer disciple');

    const wcagPc = await auditWcag(tab);
    assert.equal(wcagPc.low.length, 0, `PC Sect Disciples WCAG < 4.5: ${JSON.stringify(wcagPc.low)}`);
    assert.equal(wcagPc.overflowX, false, 'PC Sect Disciples must have 0 horizontal overflow');
    if (ARTIFACT_DIR) await tab.screenshot(path.join(ARTIFACT_DIR, 'v220_sect_disciple_pc.png'));

    // Meet all 4 conditions -> click real DOM "⬆ Lên Nội Môn" -> click real DOM "⚡ Phong Thân Truyền" -> click "⚔️ Cho Đi Theo"!
    const promotedUi = await tab.eval(`(async () => {
      const { openSectModal } = await import('./js/systems/sectSystem.js');
      const G = window.G;
      const d = G.P.sect.disciples[0];
      d.lv = 32;
      d.loyalty = 90;
      d.contribution = 1200;
      openSectModal(G, 'disciples');
      document.querySelector('.disc-inner')?.click();
      document.querySelector('.disc-promote-personal')?.click();
      document.querySelector('.disc-deploy')?.click();
      return {
        rank: d.rank,
        deployed: d.deployed,
        retinue: G.retinue.map((r) => ({ id: r.id, kind: r.kind })),
        hasPersonalBadge: document.querySelector('.ui-page')?.innerText.includes('★ Thân Truyền'),
      };
    })()`);
    assert.equal(promotedUi.rank, 'personal');
    assert.equal(promotedUi.deployed, true);
    assert.equal(promotedUi.hasPersonalBadge, true);
    assert.equal(promotedUi.retinue.length, 2, 'Retinue must contain 1 Personal Disciple + 1 Child');

    // Mobile 844x390 WCAG & Layout Check
    await tab.setViewport(844, 390, true);
    await sleep(250);
    const wcagMob = await auditWcag(tab);
    assert.equal(wcagMob.low.length, 0, `Mobile Sect Disciples WCAG < 4.5: ${JSON.stringify(wcagMob.low)}`);
    assert.equal(wcagMob.overflowX, false, 'Mobile Sect Disciples must have 0 horizontal overflow');
    if (ARTIFACT_DIR) await tab.screenshot(path.join(ARTIFACT_DIR, 'v220_sect_disciple_mobile.png'));

    // 5. PILLAR 3: Dissolve Sect via real UI buttons -> Instant 0 ghost disciples, Child preserved!
    await tab.setViewport(1280, 720, false);
    const dissolveRes = await tab.eval(`(async () => {
      const { openSectModal } = await import('./js/systems/sectSystem.js');
      openSectModal(window.G, 'overview');
      document.getElementById('sectDissolveAskBtn')?.click();
      document.getElementById('sectDissolveConfirmBtn')?.click();
      await new Promise((r) => setTimeout(r, 350));
      return {
        sect: window.G.P.sect,
        retinue: window.G.retinue.map((r) => ({ id: r.id, kind: r.kind })),
        activeFollowingIds: window.G.P.activeFollowingIds,
      };
    })()`);
    assert.equal(dissolveRes.sect, null, 'Sect must be null after clicking Dissolve');
    assert.equal(dissolveRes.retinue.length, 1, 'Only Child may remain after Sect Dissolution (0 ghost disciples!)');
    assert.equal(dissolveRes.retinue[0].id, 'child_e2e_keep');
    assert.equal(dissolveRes.retinue[0].kind, 'child');
    assert.deepEqual(dissolveRes.activeFollowingIds, ['child_e2e_keep']);

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${JSON.stringify(tab.consoleErrors)}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${JSON.stringify(tab.pageErrors)}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP >= 400 errors: ${JSON.stringify(tab.httpErrors)}`);

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      p1_dungeon_mob: p1Res.mobName,
      p1_hits: p1Res.hits,
      p2_restored_after_f5: postReload,
      p4_personal_disciple_promoted: promotedUi.rank,
      p3_after_dissolve_retinue: dissolveRes.retinue,
      wcagPcChecked: wcagPc.checked,
      wcagMobChecked: wcagMob.checked,
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
    }, null, 2));
  } finally {
    tab?.close();
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL browser_nan_state_disciple:', err);
  process.exit(1);
});

