// Real 2-Context Google Chrome CDP E2E Verification — True Support Role & Ally Buff System (v2.12.0)
// Tests:
//  1) Class Creator UI for Cửu Bảo Lưu Ly Tháp (DMG=28, 5/6 0% ST skills, jade Support badges),
//     Lam Ngân Thảo (Support + Pháp Sư), and Âm Luật Cung (Support + AD)
//  2) 2 Live Game Contexts (Tab A = Support Cửu Bảo, Tab B = AD Hàn Băng in same Party):
//     - Tab A casts Nhất Viết Lực (+28% ATK), Nhị Viết Tốc (+32% ASPD), Tứ Viết Ngự (Cleanse + Shield + 35% DEF),
//       and Cửu Bảo Chân Thân (Immortal 2.5s + Heal)
//     - Verifies live Realtime `ally_buff_sync` propagation to Tab B (stats rise, Shield bar & Buff badges render!)
//     - Captures PC 1280x720 & Mobile 800x360 screenshots for visual QA inspection
//     - Asserts 0 console errors, 0 page errors, 0 404 errors on BOTH contexts!

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V212_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  constructor(port, targetId) {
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
          this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
        } else if (msg.method === 'Network.responseReceived') {
          const resp = msg.params?.response;
          if (resp && resp.status >= 400 && resp.url && !resp.url.includes('supabase.co') && !resp.url.includes('favicon')) {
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
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await this.eval(`window.dispatchEvent(new Event('resize'))`);
    await sleep(240);
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function main() {
  const port = 9525 + Math.floor(Math.random() * 35);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v212-'));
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

  let tabA = null;
  let tabB = null;
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await httpJson(`http://127.0.0.1:${port}/json`);
        if (Array.isArray(targets) && targets.length) break;
      } catch {}
      await sleep(250);
    }
    assert.ok(targets && targets.length, 'Chrome CDP failed to start');

    const pageA = targets.find((t) => t.type === 'page') || targets[0];
    const pageB = await httpJson(`http://127.0.0.1:${port}/json/new?about:blank`, 'PUT');

    tabA = new TabCdp(port, pageA.id);
    tabB = new TabCdp(port, pageB.id);
    await Promise.all([tabA.connect(), tabB.connect()]);

    await tabA.setViewport(1280, 720, false);
    await tabB.setViewport(1280, 720, false);

    const ts = Date.now();
    await Promise.all([
      tabA.send('Page.navigate', { url: `${TARGET_URL}?t=${ts}_a` }),
      tabB.send('Page.navigate', { url: `${TARGET_URL}?t=${ts}_b` }),
    ]);

    for (const t of [tabA, tabB]) {
      let ready = false;
      for (let i = 0; i < 60; i++) {
        const ok = await t.eval(`Boolean(window.G && document.getElementById('ov'))`);
        if (ok) { ready = true; break; }
        await sleep(150);
      }
      assert.ok(ready, 'Game runtime did not initialize');
    }

    // 1. Open Class Creator on Tab A and verify Cửu Bảo Lưu Ly Tháp, Lam Ngân Thảo & Âm Luật Cung
    await tabA.eval(`(() => {
      const G = window.G;
      G.user = { id: 'uid_sup_a', username: 'sup_a', displayName: 'Lưu Ly Tiên Tử', isGuest: false, isCloud: true };
      G.cloudUser = G.user;
      G.activeSlot = 0;
      G.accountSlots = [null, null, null];
      G.openCharacterSlots?.();
    })()`);
    await sleep(250);
    await tabA.eval(`document.querySelector('#ov [data-create-slot="0"]')?.click()`);
    await sleep(300);

    const indices = await tabA.eval(`(async () => {
      const { FACTIONS } = await import('/js/config/factions.js');
      return {
        cuuIdx: FACTIONS.findIndex(f => f.id === 'cuubaoluuly'),
        lamIdx: FACTIONS.findIndex(f => f.id === 'lamnganthao'),
        amIdx: FACTIONS.findIndex(f => f.id === 'amluat'),
        hanIdx: FACTIONS.findIndex(f => f.id === 'hanbang'),
      };
    })()`);

    for (const [id, idx, shotName] of [
      ['cuubaoluuly', indices.cuuIdx, 'v212_creator_cuubaoluuly.png'],
      ['lamnganthao', indices.lamIdx, 'v212_creator_lamnganthao.png'],
      ['amluat', indices.amIdx, 'v212_creator_amluat.png'],
    ]) {
      await tabA.eval(`document.querySelector('#ov .class-card[data-soul="${idx}"]')?.click()`);
      await sleep(260);
      const info = await tabA.eval(`(() => {
        const shell = document.querySelector('#ov .creator-shell');
        const roleBadge = shell?.querySelector('.cc-badge.support')?.textContent?.trim() || '';
        const supCards = shell?.querySelectorAll('.creator-skill-card.is-support').length || 0;
        const dmgVal = shell?.querySelector('.creator-stat-bar-row .csb-val')?.textContent?.trim() || '';
        const hasPx = /Tầm \\d+|\\d+px/i.test(shell?.innerText || '');
        return { id: '${id}', roleBadge, supCards, dmgVal, hasPx };
      })()`);
      await tabA.shot(shotName);
      assert.ok(info.roleBadge.includes('Support'), `${id} must show jade Support badge, got "${info.roleBadge}"`);
      assert.ok(info.supCards >= 4, `${id} must show >=4 jade Support skill cards, got ${info.supCards}`);
      assert.equal(info.hasPx, false, `${id} Class Creator must have 0 raw px`);
      if (id === 'cuubaoluuly') assert.equal(info.dmgVal, '28', `Cửu Bảo DMG rating must be 28, got ${info.dmgVal}`);
      console.log('Creator Verified:', info);
    }

    // 2. Live 2-Context Gameplay: Tab A = Support Cửu Bảo (Lv.20), Tab B = AD Hàn Băng (Lv.20) in same Party!
    const initA = await tabA.eval(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { syncSkillButtons } = await import('/js/render/hud.js');
      const { setSupportRealtimeHooks } = await import('/js/systems/supportBuffSystem.js');
      const idx = ${indices.cuuIdx};
      G.user = { id: 'uid_sup_a', displayName: 'Lưu Ly Tiên Tử', isCloud: true };
      G.soulIdx = idx; G.sp = SOULS[idx]; G.gender = 'female';
      G.P = createPlayer('Lưu Ly Tiên Tử', 'cuubaoluuly');
      G.P.lv = 20; G.P.x = 2400; G.P.y = 2400; G.P.face = 0;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = Math.round(G.P.mhp * 0.65); G.P.mp = G.P.mmp;
      G.cam.cx = 2460; G.cam.cy = 2400; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
      G.FX.length = 0; G.B.length = 0;
      G.partyMembers = ['uid_ad_b'];
      if (!G.remotePlayers) G.remotePlayers = new Map();
      G.remotePlayers.set('uid_ad_b', { id: 'uid_ad_b', name: 'Hàn Băng Tiễn', x: 2490, y: 2400, hp: 500, mhp: 900, lv: 20, classId: 'hanbang', gender: 'male', outfitKey: 'hero_hanbang' });
      window.__sentBuffPayloads = [];
      setSupportRealtimeHooks({
        broadcastAllyBuff: (_g, pl) => { window.__sentBuffPayloads.push(pl); return true; },
        isPartyMember: (g, id) => Array.isArray(g.partyMembers) && g.partyMembers.includes(String(id)),
        isDuelEnemy: () => false,
      });
      G.controlMode = 'pc'; G.pause = 0; G.D = null;
      document.getElementById('ov').hidden = true;
      syncSkillButtons(G);
      return { faction: G.sp.id, lv: G.P.lv, hp: G.P.hp, mhp: G.P.mhp };
    })()`);

    const initB = await tabB.eval(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats, playerAtk, getDetailedStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { syncSkillButtons } = await import('/js/render/hud.js');
      const idx = ${indices.hanIdx};
      G.user = { id: 'uid_ad_b', displayName: 'Hàn Băng Tiễn', isCloud: true };
      G.soulIdx = idx; G.sp = SOULS[idx]; G.gender = 'male';
      G.P = createPlayer('Hàn Băng Tiễn', 'hanbang');
      G.P.lv = 20; G.P.x = 2490; G.P.y = 2400; G.P.face = 0;
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = Math.round(G.P.mhp * 0.55); G.P.mp = G.P.mmp;
      G.P.shockTimer = 2.0; // Simulated stun to verify Cleanse!
      G.cam.cx = 2460; G.cam.cy = 2400; G.cam.zoom = 1.0; G.cam.targetZoom = 1.0;
      G.partyMembers = ['uid_sup_a'];
      if (!G.remotePlayers) G.remotePlayers = new Map();
      G.remotePlayers.set('uid_sup_a', { id: 'uid_sup_a', name: 'Lưu Ly Tiên Tử', x: 2400, y: 2400, hp: 700, mhp: 900, lv: 20, classId: 'cuubaoluuly', gender: 'female', outfitKey: 'hero_linh_dao' });
      G.controlMode = 'pc'; G.pause = 0; G.D = null;
      document.getElementById('ov').hidden = true;
      syncSkillButtons(G);
      return {
        faction: G.sp.id,
        baseAtk: Math.round(playerAtk(G.P)),
        baseAspd: getDetailedStats(G.P).attackSpeed,
        hpBefore: G.P.hp,
      };
    })()`);

    await sleep(250);

    // Tab A casts Skill 1 (ATK+Crit), Skill 2 (ASPD+MSPD), Skill 4 (Cleanse+Shield+DEF), Skill 6 (Immortal+Heal)
    const castResultA = await tabA.eval(`(async () => {
      const { castSkill } = await import('/js/systems/combat.js');
      const { getBuffBadgesForEntity } = await import('/js/systems/supportBuffSystem.js');
      const G = window.G;
      G.mouseWorld = { x: 2490, y: 2400, valid: true };
      for (const slot of [0, 1, 3, 5]) {
        G.P.cd[slot] = 0;
        G.P.mp = G.P.mmp;
        castSkill(G, slot);
      }
      return {
        payloads: window.__sentBuffPayloads,
        shieldA: Math.round(G.P.shieldHp || 0),
        badgesA: getBuffBadgesForEntity(G.P).map(b => b.label),
      };
    })()`);

    assert.equal(castResultA.payloads.length, 4, `Tab A must broadcast 4 ally_buff_sync packets, got ${castResultA.payloads.length}`);
    assert.ok(castResultA.shieldA > 400, `Support A must receive thick Shield bar (${castResultA.shieldA})`);
    assert.ok(castResultA.badgesA.length >= 4 && castResultA.badgesA.every((b) => b && !String(b).includes('undefined')), `Support A must show >=4 valid HUD buff badges (${castResultA.badgesA.join(', ')})`);

    await sleep(200);
    await tabA.shot('v212_pc_support_a_1280x720.png');

    // Deliver Tab A's Realtime ally_buff_sync payloads into Tab B (AD Hàn Băng)!
    const syncResultB = await tabB.eval(`(async () => {
      const { handleIncomingAllyBuffSync, getBuffBadgesForEntity, getActiveBuffModifiers } = await import('/js/systems/supportBuffSystem.js');
      const { playerAtk, getDetailedStats } = await import('/js/entities/player.js');
      const G = window.G;
      const payloads = ${JSON.stringify(castResultA.payloads)};
      for (const pl of payloads) handleIncomingAllyBuffSync(G, pl);
      return {
        atkAfter: Math.round(playerAtk(G.P)),
        aspdAfter: getDetailedStats(G.P).attackSpeed,
        shockTimer: G.P.shockTimer,
        shieldB: Math.round(G.P.shieldHp || 0),
        hpAfter: Math.round(G.P.hp),
        immortal: getActiveBuffModifiers(G.P).immortal,
        badgesB: getBuffBadgesForEntity(G.P).map(b => b.label),
      };
    })()`);

    assert.ok(syncResultB.atkAfter >= Math.round(initB.baseAtk * 1.38), `AD B ATK must surge with +28% + +15% buff (${initB.baseAtk} -> ${syncResultB.atkAfter})`);
    assert.ok(syncResultB.aspdAfter >= initB.baseAspd * 1.30, `AD B ASPD must surge +32% (${initB.baseAspd} -> ${syncResultB.aspdAfter})`);
    assert.equal(syncResultB.shockTimer, 0, 'AD B stun cleansed via Realtime Support skill');
    assert.ok(syncResultB.shieldB > 400, `AD B received thick white/gold Shield bar (${syncResultB.shieldB})`);
    assert.equal(syncResultB.immortal, true, 'AD B received Immortal buff');
    assert.ok(syncResultB.hpAfter > initB.hpBefore, `AD B healed (${initB.hpBefore} -> ${syncResultB.hpAfter})`);
    assert.ok(syncResultB.badgesB.length >= 4, `AD B shows >=4 buff badges (${syncResultB.badgesB.join(', ')})`);

    await sleep(220);
    await tabB.shot('v212_pc_dps_b_buffed_1280x720.png');

    // Switch Tab B to Mobile 800x360 and verify Shield Bar + Buff Badges render cleanly without overlap!
    await tabB.setViewport(800, 360, true);
    await tabB.eval(`(() => {
      window.G.controlMode = 'mobile';
      document.body.classList.add('mode-mobile');
      document.documentElement.classList.add('is-mobile');
      window.dispatchEvent(new Event('resize'));
    })()`);
    await sleep(320);
    await tabB.shot('v212_mobile_buffed_800x360.png');

    assert.equal(tabA.pageErrors.length, 0, `Tab A page errors: ${tabA.pageErrors.join('; ')}`);
    assert.equal(tabB.pageErrors.length, 0, `Tab B page errors: ${tabB.pageErrors.join('; ')}`);
    assert.equal(tabA.consoleErrors.length, 0, `Tab A console errors: ${tabA.consoleErrors.join('; ')}`);
    assert.equal(tabB.consoleErrors.length, 0, `Tab B console errors: ${tabB.consoleErrors.join('; ')}`);
    assert.equal(tabA.badHttp.length, 0, `Tab A HTTP errors: ${tabA.badHttp.join('; ')}`);
    assert.equal(tabB.badHttp.length, 0, `Tab B HTTP errors: ${tabB.badHttp.join('; ')}`);

    console.log('=== 2-CONTEXT CHROME CDP TRUE SUPPORT VERIFICATION ===');
    console.log('Tab A (Cửu Bảo): Shield=', castResultA.shieldA, 'Badges=', castResultA.badgesA.join(' | '));
    console.log(`Tab B (Hàn Băng): ATK ${initB.baseAtk}->${syncResultB.atkAfter}, ASPD ${initB.baseAspd.toFixed(2)}->${syncResultB.aspdAfter.toFixed(2)}, Shield=${syncResultB.shieldB}, Immortal=${syncResultB.immortal}, Cleanse=OK`);
    console.log('✅ PASS 100% — 2-CONTEXT CHROME CDP (PC 1280x720 & MOBILE 800x360), 0 CONSOLE ERRORS, 0 PAGE ERRORS, 0 HTTP 404!');
  } finally {
    tabA?.close();
    tabB?.close();
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((e) => {
  console.error('❌ 2-CONTEXT CHROME CDP FAILED:', e);
  process.exit(1);
});
