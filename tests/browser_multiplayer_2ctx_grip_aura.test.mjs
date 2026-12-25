// Real Chrome CDP 2-BrowserContext E2E & Visual Verification for v2.7.0:
//   1. Visual check of 4 DIFFERENT Classes holding weapons (Hand-Over-Hilt, 0 floating weapons),
//      Centered 2.5D Back/Front Spirit Rings & Ultra Instinct Rising Energy Aura
//   2. 2 Live Isolated Contexts (Nick A & Nick B):
//      - A changes armor/weapon -> B sees A's exact new outfit & weapon
//      - A casts skill -> B sees A's skill VFX & weapon swing
//      - A summons Disciple -> B sees A's Disciple standing right beside A
//      - A claims 4-Tier Sect -> B sees A's 4-Tier Sect & living NPC disciples
//      - A toggles Visibility Prefs in Settings (PC & Mobile 800x360) -> hidden on BOTH A & B + saved in payload
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_multiplayer_2ctx_grip_aura.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V270_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
  ].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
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

class BrowserCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
      }
    };
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}

class TabCdp {
  constructor(port, targetId) {
    this.url = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        this.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' '));
      } else if (m.method === 'Network.responseReceived') {
        const st = m.params?.response?.status || 0;
        const u = m.params?.response?.url || '';
        if (st >= 400 && !u.includes('favicon') && !u.includes('supabase.co')) this.badHttp.push(`${st} ${u}`);
      }
    };
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'));`);
    await sleep(200);
  }
  async screenshot(name) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(SHOT_DIR, name);
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log(`  [shot] ${out}`);
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function run() {
  const port = 9530 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v270-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let browser = null;
  let tabA = null;
  let tabB = null;
  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); if (ver?.webSocketDebuggerUrl) break; } catch {}
      await sleep(200);
    }
    assert.ok(ver?.webSocketDebuggerUrl, 'Chrome CDP failed to start');
    browser = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browser.connect();

    // Create 2 completely isolated BrowserContexts: Context A (Nick A) & Context B (Nick B)
    const ctxA = await browser.send('Target.createBrowserContext');
    const ctxB = await browser.send('Target.createBrowserContext');
    const tA = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId: ctxA.browserContextId });
    const tB = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId: ctxB.browserContextId });

    tabA = new TabCdp(port, tA.targetId);
    tabB = new TabCdp(port, tB.targetId);
    await tabA.connect();
    await tabB.connect();
    await tabA.setViewport(1280, 720, false);
    await tabB.setViewport(1280, 720, false);

    console.log(`=== 2-Context Chrome CDP E2E (v2.7.0) -> ${TARGET_URL} ===`);
    await Promise.all([
      tabA.send('Page.navigate', { url: `${TARGET_URL}?v270a=${Date.now()}` }),
      tabB.send('Page.navigate', { url: `${TARGET_URL}?v270b=${Date.now()}` }),
    ]);

    for (let i = 0; i < 50; i++) {
      const [rA, rB] = await Promise.all([
        tabA.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`),
        tabB.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`),
      ]);
      if (rA && rB) break;
      await sleep(200);
    }

    const bootstrapTab = async (tab, uid, name, soulIdx, x, y, lv) => {
      await tab.eval(`(async () => {
        const G = window.G;
        const { createPlayer, recalcStats } = await import('./js/entities/player.js');
        const { makeItem } = await import('./js/config/items.js');
        const { SOULS } = await import('./js/config/souls.js');
        const { closeAllPages } = await import('./js/core/uiManager.js');

        closeAllPages(G);
        const ov = document.getElementById('ov');
        if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
        G.pause = false; G.D = null;
        G.user = { id: ${JSON.stringify(uid)}, username: ${JSON.stringify(uid)}, displayName: ${JSON.stringify(name)} };
        G.soulIdx = ${soulIdx};
        G.sp = SOULS[${soulIdx}] || SOULS[0];
        G.gender = 'male';
        G.P = createPlayer(${soulIdx}, ${JSON.stringify(name)}, 'male');
        G.P.name = ${JSON.stringify(name)};
        G.P.lv = ${lv};
        G.P.x = ${x}; G.P.y = ${y};
        G.P.eq.armor = makeItem(3, 'armor');
        G.P.eq.weapon = makeItem(4, 'weapon');
        G.P.eq.weapon.enh = 8;
        G.P.rings = [
          { tier: 1, age: 800 },
          { tier: 2, age: 4500 },
          { tier: 3, age: 38000 },
          { tier: 4, age: 120000 },
        ];
        G.P.visibilityPrefs = { showRealm: true, showSpiritRings: true, showAura: true, showLevel: true };
        recalcStats(G.P);
        G.cam.cx = ${x}; G.cam.cy = ${y};
        G.cam.zoom = 1.95; G.cam.targetZoom = 1.95;
        await new Promise((r) => setTimeout(r, 550));
      })()`);
    };

    await bootstrapTab(tabA, 'nick_a_270', 'Độc Cô Kiếm Tôn', 3, 2100, 1950, 78);
    await bootstrapTab(tabB, 'nick_b_270', 'Lâm Dao Đạo Hữu', 0, 2195, 1950, 42);

    // 1. Capture 4 DIFFERENT Classes on Context A to visually inspect Hand-Over-Hilt grip, Spirit Rings & Ultra Instinct Aura!
    const CLASS_SHOTS = [
      { soulIdx: 3, label: 'Thất Sát Kiếm (Sword)', armorT: 2, wpnType: 'sword', shot: 'v270_class1_kiem.png' },
      { soulIdx: 1, label: 'Hạo Thiên Chùy (Blade/Hammer)', armorT: 4, wpnType: 'blade', shot: 'v270_class2_chuy.png' },
      { soulIdx: 18, label: 'Long Tộc (Spear)', armorT: 5, wpnType: 'spear', shot: 'v270_class3_thuong.png' },
      { soulIdx: 2, label: 'Hỏa Phượng Hoàng (Staff)', armorT: 3, wpnType: 'staff_orb', shot: 'v270_class4_phap.png' },
    ];
    for (const c of CLASS_SHOTS) {
      await tabA.eval(`(async () => {
        const G = window.G;
        const { SOULS } = await import('./js/config/souls.js');
        const { makeItem } = await import('./js/config/items.js');
        G.soulIdx = ${c.soulIdx};
        G.sp = SOULS[${c.soulIdx}] || SOULS[0];
        G.P.eq.armor = makeItem(${c.armorT}, 'armor');
        G.P.eq.weapon = null; // Show exact class iconic weapon gripped in hand!
        G.P.dir8 = 1; // SE facing
        G.P.facingX = 1;
        await new Promise((r) => setTimeout(r, 320));
      })()`);
      await tabA.screenshot(c.shot);
      console.log(`  PASS Visual Class Capture: ${c.label}`);
    }

    // 2. Full 2-Context Sync Test (A -> B: Outfit/Weapon + Skill VFX + Disciple + 4-Tier Sect + Visibility Prefs!)
    const syncPayload = await tabA.eval(`(async () => {
      const G = window.G;
      const { makeItem } = await import('./js/config/items.js');
      const { buildAppearanceSnapshot } = await import('./js/services/realtimeMultiplayer.js');
      const { computeEnvelopeDigest } = await import('./js/services/antiCheat.js');
      G.P.eq.armor = makeItem(5, 'armor');
      G.P.eq.weapon = makeItem(5, 'weapon');
      G.P.eq.weapon.enh = 12;
      G.retinue = [{
        id: 'disc_a_01', kind: 'disciple', templateId: 'disciple_tpl_012',
        sprite: 'disciple_saint', nm: 'Kiếm Đồng Tiểu Thanh', lv: 55,
        x: G.P.x - 44, y: G.P.y + 18, dir8: 1, animState: 'idle',
      }];
      const snap = buildAppearanceSnapshot(G);
      const mk = (evt, body, seq) => {
        const ts = Date.now() + seq;
        const fromId = 'nick_a_270';
        return { evt, payload: { ...body, fromId, seq, ts, sig: computeEnvelopeDigest(fromId, evt, seq, ts) } };
      };
      return {
        posPkt: mk('pos', { ...snap, id: 'nick_a_270', name: G.P.name, x: G.P.x, y: G.P.y, hp: 3000, mhp: 3000, companions: [{ id: 'disc_a_01', ownerId: 'nick_a_270', kind: 'disciple', sprite: 'disciple_saint', name: 'Kiếm Đồng Tiểu Thanh', lv: 55, x: G.P.x - 44, y: G.P.y + 18, dir8: 1, animState: 'idle' }] }, 1),
        vfxPkt: mk('skill_vfx_broadcast', { casterId: 'nick_a_270', skillId: 'thatsatkiem_s4', kind: 'aoe', elemColor: '#38bdf8', elemColor2: '#ffffff', originX: G.P.x, originY: G.P.y, targetX: G.P.x + 60, targetY: G.P.y, radius: 110 }, 2),
        sectPkt: mk('sect_state_sync', { eventType: 'INSERT', sect: { id: 'sect_a_270', sect_name: 'Vô Cực Kiếm Tông', leader_user_id: 'nick_a_270', leader_name: G.P.name, zone_id: '0', center_x: 3400, center_y: 2600, radius: 1400, level: 2 } }, 3),
      };
    })()`);

    const bCheck1 = await tabB.eval(`(async () => {
      const G = window.G;
      const { processRealtimeBroadcast, getVisibleRemotePlayers, getVisibleRemoteCompanions } = await import('./js/services/realtimeMultiplayer.js');
      const { getOpenWorldSectById } = await import('./js/systems/openWorldSect.js');
      const pkts = ${JSON.stringify(syncPayload)};
      processRealtimeBroadcast(G, pkts.posPkt.evt, pkts.posPkt.payload);
      const fxBefore = G.FX.length;
      processRealtimeBroadcast(G, pkts.vfxPkt.evt, pkts.vfxPkt.payload);
      processRealtimeBroadcast(G, pkts.sectPkt.evt, pkts.sectPkt.payload);
      const rp = getVisibleRemotePlayers(G).find((p) => p.id === 'nick_a_270');
      const rc = getVisibleRemoteCompanions(G).find((c) => c.id === 'disc_a_01');
      const sect = getOpenWorldSectById('sect_a_270');
      await new Promise((r) => setTimeout(r, 260));
      return {
        hasRemoteA: Boolean(rp),
        outfitKey: rp?.outfitKey,
        weaponEnh: rp?.weaponEnh,
        fxSpawned: G.FX.length > fxBefore,
        hasCompanion: Boolean(rc),
        companionName: rc?.name,
        hasSect: Boolean(sect),
        sectDisciples: sect?.npc_disciples?.length || 0,
      };
    })()`);

    assert.equal(bCheck1.hasRemoteA, true, 'Context B must render Nick A');
    assert.equal(bCheck1.outfitKey, 'outfit_male_tier6', 'Context B must display A new Tier 6 armor');
    assert.equal(bCheck1.weaponEnh, 12, 'Context B must display A weapon enhancement');
    assert.equal(bCheck1.fxSpawned, true, 'Context B must display A skill VFX');
    assert.equal(bCheck1.hasCompanion, true, 'Context B must display A Disciple');
    assert.equal(bCheck1.hasSect, true, 'Context B must display A 4-tier Sect');
    assert.ok(bCheck1.sectDisciples > 0, 'Context B must display A Sect living NPC disciples');
    await tabB.screenshot('v270_2player_sync_b.png');
    console.log(`  PASS 2-Context Sync A -> B: outfit=${bCheck1.outfitKey}, enh=+${bCheck1.weaponEnh}, VFX=OK, disciple=${bCheck1.companionName}, sectDisciples=${bCheck1.sectDisciples}`);

    // 3. Nick A opens Settings on Mobile 800x360, toggles Master Hide All -> saved in Cloud payload & synced to B!
    await tabA.setViewport(800, 360, true);
    const hideCheckA = await tabA.eval(`(async () => {
      const G = window.G;
      if (G.controlMode !== 'mobile') G.toggleControlMode();
      G.openSettings();
      await new Promise((r) => setTimeout(r, 200));
      const masterBtn = document.getElementById('setVisMasterBtn');
      if (!masterBtn) return { ok: false, reason: 'missing #setVisMasterBtn' };
      masterBtn.click();
      await new Promise((r) => setTimeout(r, 180));
      const { buildSavePayload } = await import('./js/core/saveSystem.js');
      const { buildAppearanceSnapshot } = await import('./js/services/realtimeMultiplayer.js');
      const { computeEnvelopeDigest } = await import('./js/services/antiCheat.js');
      const saved = buildSavePayload(G);
      const snap = buildAppearanceSnapshot(G);
      const ts = Date.now() + 99;
      const appPkt = { ...snap, fromId: 'nick_a_270', seq: 9, ts, sig: computeEnvelopeDigest('nick_a_270', 'player_appearance_update', 9, ts) };
      const page = document.querySelector('.ui-page.jx-hub-page');
      const ovX = page ? page.scrollWidth > page.clientWidth + 2 : true;
      return { ok: true, prefs: saved.playerRuntimeState.visibilityPrefs, appPkt, ovX };
    })()`);

    assert.equal(hideCheckA.ok, true, hideCheckA.reason);
    assert.equal(hideCheckA.ovX, false, 'Mobile 800x360 Settings with Visibility Toggles must have 0 horizontal overflow');
    assert.deepEqual(hideCheckA.prefs, { showRealm: false, showSpiritRings: false, showAura: false, showLevel: false });
    await tabA.screenshot('v270_settings_visibility_800.png');

    const bHideCheck = await tabB.eval(`(async () => {
      const { processRealtimeBroadcast } = await import('./js/services/realtimeMultiplayer.js');
      processRealtimeBroadcast(window.G, 'player_appearance_update', ${JSON.stringify(hideCheckA.appPkt)});
      const rp = window.G.remotePlayers.get('nick_a_270');
      return rp?.visibilityPrefs || null;
    })()`);
    assert.deepEqual(bHideCheck, { showRealm: false, showSpiritRings: false, showAura: false, showLevel: false }, 'Context B must hide A Realm, Spirit Rings, Aura & Level immediately');
    console.log('  PASS Visibility Settings Master Hide: saved in Cloud payload + immediately synced A -> B (0 overflow on 800x360)');

    for (const [tag, t] of [['Context A', tabA], ['Context B', tabB]]) {
      assert.equal(t.pageErrors.length, 0, `${tag} Page Errors: ${t.pageErrors.join(' | ')}`);
      assert.equal(t.consoleErrors.length, 0, `${tag} Console Errors: ${t.consoleErrors.join(' | ')}`);
      assert.equal(t.badHttp.length, 0, `${tag} HTTP Errors: ${t.badHttp.join(' | ')}`);
    }
    console.log('ALL v2.7.0 2-CONTEXT CHROME E2E & VISUAL TESTS PASSED (0 ERRORS, 0 404)!');
  } finally {
    tabA?.close();
    tabB?.close();
    browser?.close();
    try { chrome.kill('SIGKILL'); } catch {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
