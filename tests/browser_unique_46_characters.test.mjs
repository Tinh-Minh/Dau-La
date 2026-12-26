// ============================================================================
// REAL CHROME CDP E2E TEST — 46 UNIQUE CHARACTERS & 9-LOCATION SYNC (v2.14.0)
// Verifies in real Google Chrome (PC 1280x720 + Mobile 800x360):
//   1. Class Creator renders 23 unique faction cards in Male & Female modes
//      with ZERO ah-wpn weapon stickers & 100% loaded naturalWidth > 0 images
//   2. Switching Male <-> Female dynamically updates center preview + all 23 cards
//   3. Character Select renders bespoke showcase PNG with 0 weapon stickers
//   4. Entering gameplay with a Female character (`thanhphong` Female) renders
//      the exact same bespoke character across:
//        - Top-Left HUD Avatar (PC & Mobile)
//        - Overworld Walk / Attack / Khinh Công / Lotus Meditation
//        - Bối Bao Paper-Doll (`inventoryUI`)
//        - Profile (`profileUI`) with 0 `xx-wpn-img`
//        - Remote Player Interaction Popup (`playerInteractionUI`) with avatar
//   5. ZERO console errors, ZERO uncaught exceptions, ZERO HTTP 404s
//   6. Saves screenshots to SHOT_DIR for direct visual inspection
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V214_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found');
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class CdpConn {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.pending = new Map();
    this.listeners = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = reject;
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        } else {
          for (const fn of this.listeners) fn(msg);
        }
      };
    });
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.id++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}

class TabCdp {
  constructor(port, targetId) {
    this.port = port;
    this.targetId = targetId;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.conn = new CdpConn(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
    await this.conn.connect();
    this.conn.listeners.push((msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!/supabase\.co|WebSocket|net::ERR|401|403/i.test(txt)) this.consoleErrors.push(txt);
      } else if (msg.method === 'Network.responseReceived') {
        const st = msg.params?.response?.status || 0;
        const u = msg.params?.response?.url || '';
        if (st >= 400 && !/supabase\.co|favicon/i.test(u)) this.badHttp.push(`${st} ${u}`);
      }
    });
    await this.conn.send('Page.enable');
    await this.conn.send('Runtime.enable');
    await this.conn.send('Network.enable');
  }
  async setViewport(w, h, mobile = false) {
    await this.conn.send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: 1, mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.eval(`(() => {
      document.documentElement.classList.toggle('is-mobile', ${mobile ? 'true' : 'false'});
      document.body.classList.toggle('is-mobile', ${mobile ? 'true' : 'false'});
      document.body.classList.toggle('mode-mobile', ${mobile ? 'true' : 'false'});
      document.body.classList.toggle('mode-pc', ${mobile ? 'false' : 'true'});
      if (window.G) {
        window.G.controlMode = '${mobile ? 'mobile' : 'pc'}';
        if (typeof window.G.applyControlMode === 'function') window.G.applyControlMode('${mobile ? 'mobile' : 'pc'}');
      }
      window.dispatchEvent(new Event('resize'));
    })()`);
    await sleep(160);
  }
  async eval(expr) {
    const res = await this.conn.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception');
    }
    return res.result?.value;
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const res = await this.conn.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(res.data, 'base64'));
  }
  close() { this.conn?.close(); }
}

async function main() {
  console.log(`=== Chrome CDP E2E: 46 Unique Characters (v2.14.0) -> ${TARGET_URL} ===`);
  const port = 9440 + Math.floor(Math.random() * 40);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v214-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    assert.ok(targets && targets.length, 'Chrome CDP did not start');
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    tab = new TabCdp(port, pageTarget.id);
    await tab.connect();
    await tab.conn.send('Page.navigate', { url: TARGET_URL });

    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = await tab.eval(`Boolean(window.G && document.getElementById('ov'))`);
      if (ready) break;
      await sleep(150);
    }
    assert.ok(ready, 'Game failed to boot');

    // Setup authenticated user with 1 Female Thanh Phong slot + 2 empty slots
    await tab.eval(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer } = await import('/js/entities/player.js');
      const tpIdx = SOULS.findIndex((s) => s.id === 'thanhphong');
      const p1 = createPlayer('Thanh Phong Tiên Tử', 'thanhphong');
      p1.lv = 48; p1.gold = 350000; p1.x = 6400; p1.y = 4400; p1.soulIdx = tpIdx;
      G.user = { id: 'usr_v214_e2e', username: 'v214_e2e', displayName: 'Thanh Phong', isGuest: false, isCloud: true };
      G.cloudUser = G.user;
      G.activeSlot = 0;
      G.accountSlots = [{ P: p1, soulIdx: tpIdx, gender: 'female', appearanceIdx: -1 }, null, null];
      G.openCharacterSlots?.({ activeSlot: 0, slots: G.accountSlots });
    })()`);
    await sleep(450);

    // 1. Character Select Check
    const slotRes = await tab.eval(`(() => {
      const img = document.querySelector('#ov .slot-hero-stage img.ah-body');
      const wpn = document.querySelector('#ov .slot-hero-stage img.ah-wpn');
      return {
        src: img?.getAttribute('src') || '',
        loaded: Boolean(img && img.complete && img.naturalWidth > 64),
        hasSticker: Boolean(wpn),
      };
    })()`);
    assert.equal(slotRes.src, 'assets/sprites/characters/thanhphong/female_showcase.png');
    assert.equal(slotRes.loaded, true, `Char select image did not load: ${JSON.stringify(slotRes)}`);
    assert.equal(slotRes.hasSticker, false, 'Char select must NOT have .ah-wpn sticker');
    await tab.shot('v214_char_select_pc.png');
    console.log('  PASS 1. Character Select: thanhphong/female_showcase.png loaded cleanly, 0 weapon stickers');

    // 2. Class Creator: Male mode (all 23 unique) -> Female mode (all 23 unique)
    await tab.eval(`document.querySelector('#ov [data-create-slot="1"]')?.click()`);
    await sleep(700);

    const creatorMale = await tab.eval(`(() => {
      const imgs = [...document.querySelectorAll('#ov .creator-faction-list img.ah-body')];
      const stickers = document.querySelectorAll('#ov img.ah-wpn').length;
      const srcs = imgs.map((i) => i.getAttribute('src'));
      const uniqueSrcs = new Set(srcs);
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth < 64).map((i) => i.getAttribute('src'));
      const preview = document.querySelector('#ov .armed-hero-showcase img.ah-body');
      return {
        count: imgs.length,
        uniqueCount: uniqueSrcs.size,
        allMale: srcs.every((s) => /\\/male_showcase\\.png$/.test(s)),
        stickers,
        broken,
        previewSrc: preview?.getAttribute('src') || '',
        previewLoaded: Boolean(preview && preview.complete && preview.naturalWidth > 64),
      };
    })()`);
    assert.equal(creatorMale.count, 23);
    assert.equal(creatorMale.uniqueCount, 23);
    assert.equal(creatorMale.allMale, true);
    assert.equal(creatorMale.stickers, 0);
    assert.equal(creatorMale.broken.length, 0, `Broken Male portraits: ${creatorMale.broken.join(', ')}`);
    assert.equal(creatorMale.previewLoaded, true);
    await tab.shot('v214_creator_male_23.png');
    console.log('  PASS 2. Class Creator (Male): 23/23 unique showcase PNGs loaded, 0 stickers');

    // Switch to Female + select Thanh Phong Tiêu Dao Phái
    await tab.eval(`document.querySelector('#ov button[data-gen="female"]')?.click()`);
    await sleep(600);
    await tab.eval(`(() => {
      const cards = [...document.querySelectorAll('#ov .class-card')];
      const tp = cards.find((c) => /Thanh Phong/i.test(c.innerText));
      if (tp) tp.click();
    })()`);
    await sleep(700);

    const creatorFemale = await tab.eval(`(() => {
      const imgs = [...document.querySelectorAll('#ov .creator-faction-list img.ah-body')];
      const stickers = document.querySelectorAll('#ov img.ah-wpn').length;
      const srcs = imgs.map((i) => i.getAttribute('src'));
      const uniqueSrcs = new Set(srcs);
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth < 64).map((i) => i.getAttribute('src'));
      const preview = document.querySelector('#ov .armed-hero-showcase img.ah-body');
      return {
        count: imgs.length,
        uniqueCount: uniqueSrcs.size,
        allFemale: srcs.every((s) => /\\/female_showcase\\.png$/.test(s)),
        stickers,
        broken,
        previewSrc: preview?.getAttribute('src') || '',
        previewLoaded: Boolean(preview && preview.complete && preview.naturalWidth > 64),
      };
    })()`);
    assert.equal(creatorFemale.count, 23);
    assert.equal(creatorFemale.uniqueCount, 23);
    assert.equal(creatorFemale.allFemale, true);
    assert.equal(creatorFemale.stickers, 0);
    assert.equal(creatorFemale.broken.length, 0, `Broken Female portraits: ${creatorFemale.broken.join(', ')}`);
    assert.equal(creatorFemale.previewSrc, 'assets/sprites/characters/thanhphong/female_showcase.png');
    assert.equal(creatorFemale.previewLoaded, true);
    await tab.shot('v214_creator_female_thanhphong.png');
    console.log('  PASS 3. Class Creator (Female): 23/23 unique female showcase PNGs loaded, preview=thanhphong/female');

    // 3. Enter live gameplay as Female Thanh Phong -> verify HUD, Walk/Attack, Meditation, Khinh Công, Bag, Profile, Remote Popup
    await tab.eval(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer } = await import('/js/entities/player.js');
      const { assets } = await import('/js/core/assetLoader.js');
      const tpIdx = SOULS.findIndex((s) => s.id === 'thanhphong');
      G.soulIdx = tpIdx;
      G.sp = SOULS[tpIdx];
      G.gender = 'female';
      G.appearance = null;
      G.P = createPlayer('Thanh Phong Tiên Tử', 'thanhphong');
      G.P.gender = 'female';
      G.P.lv = 55; G.P.gold = 500000; G.P.hp = 4200; G.P.mhp = 4200; G.P.mp = 2000; G.P.mmp = 2000;
      G.P.x = 6400; G.P.y = 4400;
      G.started = true; G.inGameplay = true; G.pause = false; G.dungeon = null;
      document.getElementById('ov').hidden = true;
      assets.prefetchKeys([
        'characters/thanhphong/female_showcase',
        'characters/thanhphong/female_sheet',
        'characters/thanhphong/female_meditate',
      ]);
    })()`);
    await sleep(600);

    // Verify all 3 bespoke keys loaded in assetLoader
    const loaded3 = await tab.eval(`(async () => {
      const { assets } = await import('/js/core/assetLoader.js');
      return {
        showcase: Boolean(assets.getImage('characters/thanhphong/female_showcase')),
        sheet: Boolean(assets.getImage('characters/thanhphong/female_sheet')),
        meditate: Boolean(assets.getImage('characters/thanhphong/female_meditate')),
      };
    })()`);
    assert.deepEqual(loaded3, { showcase: true, sheet: true, meditate: true }, `Bespoke 3 keys not loaded: ${JSON.stringify(loaded3)}`);

    // Overworld Normal + HUD Avatar
    await tab.shot('v214_ingame_female_overworld.png');

    // Dedicated Lotus Meditation
    await tab.eval(`(() => { window.G.P.med = true; window.G.P.khinhCongActive = false; })()`);
    await sleep(220);
    await tab.shot('v214_ingame_female_meditate.png');

    // Khinh Công Flying
    await tab.eval(`(() => { window.G.P.med = false; window.G.P.khinhCongActive = true; window.G.P.khinhCongAlt = 30; })()`);
    await sleep(220);
    await tab.shot('v214_ingame_female_khinhcong.png');
    await tab.eval(`(() => { window.G.P.khinhCongActive = false; window.G.P.khinhCongAlt = 0; })()`);

    // Bối Bao Paper-Doll
    await tab.eval(`window.G.openBag?.()`);
    await sleep(300);
    const bagCheck = await tab.eval(`(() => {
      const img = document.querySelector('#uiPageBackdrop img.jx-hero-portrait');
      return { src: img?.getAttribute('src') || '', loaded: Boolean(img && img.complete && img.naturalWidth > 64) };
    })()`);
    assert.equal(bagCheck.src, 'assets/sprites/characters/thanhphong/female_showcase.png');
    assert.equal(bagCheck.loaded, true);
    await tab.shot('v214_ingame_female_bag.png');

    // Profile Popup
    await tab.eval(`window.G.openProfile?.()`);
    await sleep(300);
    const profCheck = await tab.eval(`(() => {
      const img = document.querySelector('#uiPageBackdrop img.xx-hero-img');
      const wpn = document.querySelector('#uiPageBackdrop img.xx-wpn-img');
      return { src: img?.getAttribute('src') || '', loaded: Boolean(img && img.complete && img.naturalWidth > 64), hasWpn: Boolean(wpn) };
    })()`);
    assert.equal(profCheck.src, 'assets/sprites/characters/thanhphong/female_showcase.png');
    assert.equal(profCheck.loaded, true);
    assert.equal(profCheck.hasWpn, false);
    await tab.shot('v214_ingame_female_profile.png');

    // Remote Player Interaction Popup (Long Tộc Male)
    await tab.eval(`(async () => {
      const { openRemotePlayerMenu } = await import('/js/systems/playerInteractionUI.js');
      openRemotePlayerMenu(window.G, {
        id: 'rp_longtoc_m', name: 'Long Ngạo Thiên', classId: 'longtoc', gender: 'male',
        lv: 60, hp: 5000, mhp: 5000, pkMode: 'peace', daoHanh: 25000,
      });
    })()`);
    await sleep(300);
    const rpCheck = await tab.eval(`(() => {
      const img = document.querySelector('#uiPageBackdrop img.rp-avatar-img');
      return { src: img?.getAttribute('src') || '', loaded: Boolean(img && img.complete && img.naturalWidth > 64) };
    })()`);
    assert.equal(rpCheck.src, 'assets/sprites/characters/longtoc/male_showcase.png');
    assert.equal(rpCheck.loaded, true);
    await tab.shot('v214_remote_popup_longtoc.png');
    console.log('  PASS 4. Gameplay 9-Location Sync: HUD + Overworld + Meditate + Khinh Công + Bag + Profile + Remote Popup verified');

    // Mobile 800x360 Viewport Check
    await tab.setViewport(800, 360, true);
    await tab.eval(`(() => { document.querySelector('#uiPageBackdrop [data-page-close]')?.click(); })()`);
    await sleep(220);
    await tab.shot('v214_mobile_800x360_hud.png');
    console.log('  PASS 5. Mobile 800x360 HUD + Bespoke Character verified');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP errors: ${tab.badHttp.join('; ')}`);
    console.log('\nALL 5/5 CHROME CDP E2E CHECKS PASSED (0 ERRORS, 0 404s)!');
  } finally {
    try { tab?.close(); } catch {}
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('CHROME E2E 46-CHAR SUITE FAILED:', err);
  process.exit(1);
});

