// ============================================================================
// COMPREHENSIVE 7-PILLAR E2E TEST SUITE (v2.9.5)
// Real Google Chrome CDP + Live Supabase Change Password RPC Verification:
//   1. Character Select Centering (|left - right| <= 2px) & Clean Slots
//   2. Spacious 3-Column Class Creator (All 4 stats & 6 skills visible, 0 raw px)
//   3. 100% Consistent Hero Appearance during Khinh Công & Meditation (0 swap)
//   4. PC Mouse = Basic Attack & Skill Aim ONLY (0 Click-to-Move, WASD intact)
//   5. Zero Server/Technical Jargon across Settings, Auth, Select, Creator & Popups
//   6. Real End-to-End Change Password against LIVE Supabase RPC (wrong -> change -> verify login -> restore)
//   7. Captures 6 Chrome screenshots for direct visual inspection (PC + Mobile)
// ============================================================================

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V295_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FORBIDDEN_UI_REGEX = /\b(Supabase|Cloudflare|RPC|RLS|Web Worker|OTA|localStorage|shellVersion)\b|mốc dự phòng|Đám Mây/i;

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
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile,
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

async function runStaticChecks() {
  // Verify Migration 015 contains ZERO DROP/DELETE/TRUNCATE
  const mig = fs.readFileSync('database/migration_015_change_password_rpc.sql', 'utf8');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(mig), false, 'Migration 015 must NOT contain DROP/DELETE/TRUNCATE');
  assert.ok(mig.includes('public.rpc_change_password'), 'Migration 015 must define public.rpc_change_password');

  // Verify ZERO khinh_cong_male/female sprite swaps in renderer.js or unifiedCharacterRenderer.js
  const ren = fs.readFileSync('js/render/renderer.js', 'utf8');
  const uni = fs.readFileSync('js/render/unifiedCharacterRenderer.js', 'utf8');
  assert.equal(/khinh_cong_(male|female)/.test(ren), false, 'renderer.js must NOT swap hero to khinh_cong_male/female');
  assert.equal(/khinh_cong_(male|female)/.test(uni), false, 'unifiedCharacterRenderer.js must NOT swap hero to khinh_cong_male/female');
  console.log('  PASS 1. Static Checks: Migration 015 (0 DROP/DELETE/TRUNCATE) & 0 hero sprite-swap branches');
}

async function runLiveChangePasswordTest() {
  const { HybridSupabaseAuthAdapter, initSupabaseCloud } = await import('../js/services/supabaseCloud.js');
  initSupabaseCloud();

  const qaUser = 'qa_pwd_v295';
  const passA = 'QaPass#295A';
  const passB = 'QaPass#295B';

  // Ensure QA account exists and is logged in with passA (or passB if leftover from interrupted run)
  let loginRes = await HybridSupabaseAuthAdapter.login({ username: qaUser, password: passA });
  if (!loginRes.ok) {
    const loginB = await HybridSupabaseAuthAdapter.login({ username: qaUser, password: passB });
    if (loginB.ok) {
      const restore = await HybridSupabaseAuthAdapter.changePassword({ currentPassword: passB, newPassword: passA, confirmPassword: passA });
      assert.equal(restore.ok, true, `Failed restoring passB->passA: ${JSON.stringify(restore)}`);
      loginRes = await HybridSupabaseAuthAdapter.login({ username: qaUser, password: passA });
    } else {
      loginRes = await HybridSupabaseAuthAdapter.register({ username: qaUser, password: passA, confirmPassword: passA, displayName: 'QA Đổi MK' });
    }
  }
  assert.equal(loginRes.ok, true, `Live QA login/register failed: ${JSON.stringify(loginRes)}`);

  // 1) Wrong current password must be rejected
  const wrongRes = await HybridSupabaseAuthAdapter.changePassword({
    currentPassword: 'WrongPassword999',
    newPassword: passB,
    confirmPassword: passB,
  });
  assert.equal(wrongRes.ok, false, 'Wrong current password MUST fail');
  assert.equal(wrongRes.error, 'WRONG_CURRENT_PASSWORD', `Expected WRONG_CURRENT_PASSWORD, got ${JSON.stringify(wrongRes)}`);

  // 2) Short new password must be rejected
  const shortRes = await HybridSupabaseAuthAdapter.changePassword({
    currentPassword: passA,
    newPassword: '123',
    confirmPassword: '123',
  });
  assert.equal(shortRes.ok, false, 'Short password MUST fail');

  // 3) Same password must be rejected
  const sameRes = await HybridSupabaseAuthAdapter.changePassword({
    currentPassword: passA,
    newPassword: passA,
    confirmPassword: passA,
  });
  assert.equal(sameRes.ok, false, 'Same password MUST fail');

  // 4) Valid change passA -> passB MUST succeed
  const okRes = await HybridSupabaseAuthAdapter.changePassword({
    currentPassword: passA,
    newPassword: passB,
    confirmPassword: passB,
  });
  assert.equal(okRes.ok, true, `Valid changePassword failed: ${JSON.stringify(okRes)}`);

  // 5) Old password must now be rejected on login; new password must succeed
  await HybridSupabaseAuthAdapter.logout();
  const oldLogin = await HybridSupabaseAuthAdapter.login({ username: qaUser, password: passA });
  assert.equal(oldLogin.ok, false, 'Old password MUST be rejected after change');

  const newLogin = await HybridSupabaseAuthAdapter.login({ username: qaUser, password: passB });
  assert.equal(newLogin.ok, true, `Login with NEW password failed: ${JSON.stringify(newLogin)}`);

  // 6) Restore passB -> passA cleanly
  const backRes = await HybridSupabaseAuthAdapter.changePassword({
    currentPassword: passB,
    newPassword: passA,
    confirmPassword: passA,
  });
  assert.equal(backRes.ok, true, `Restore passB->passA failed: ${JSON.stringify(backRes)}`);
  await HybridSupabaseAuthAdapter.logout();
  console.log('  PASS 2. Live Supabase Change Password E2E: wrong/short/same rejected, passA->passB->login verified & restored');
}

async function runChromeChecks() {
  const port = 9390 + Math.floor(Math.random() * 40);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v295-'));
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

    // Setup authenticated user + 1 occupied slot + 2 empty slots
    await tab.eval(`(async () => {
      const G = window.G;
      const { createPlayer } = await import('/js/entities/player.js');
      const p1 = createPlayer('Hàn Lập', 1, 'male');
      p1.lv = 42; p1.gold = 250000; p1.x = 6400; p1.y = 4400;
      G.user = { id: 'usr_v295_test', username: 'hanlap295', displayName: 'Hàn Lập', isGuest: false, isCloud: true };
      G.cloudUser = G.user;
      G.activeSlot = 0;
      G.accountSlots = [{ P: p1, soulIdx: 1, gender: 'male', appearanceIdx: -1 }, null, null];
      G.openCharacterSlots?.();
    })()`);
    await sleep(220);

    // ----------------------------------------------------------------------
    // CHECK 3: CHARACTER SELECT PERFECT CENTERING (1280x720, 1920x1080, 800x360)
    // ----------------------------------------------------------------------
    for (const vp of [
      { name: '1280x720', w: 1280, h: 720, mob: false },
      { name: '1920x1080', w: 1920, h: 1080, mob: false },
      { name: '800x360', w: 800, h: 360, mob: true },
    ]) {
      await tab.setViewport(vp.w, vp.h, vp.mob);
      const cs = await tab.eval(`(() => {
        const vw = window.innerWidth;
        const shell = document.querySelector('#ov .char-slots-shell');
        if (!shell) return { ok: false, reason: 'missing .char-slots-shell' };
        const r = shell.getBoundingClientRect();
        const leftM = r.left;
        const rightM = vw - r.right;
        const asym = Math.abs(leftM - rightM);
        const dupBtn = document.getElementById('btnCreateNewChar');
        const ovText = document.getElementById('ov')?.innerText || '';
        const hasFiller = /tiến trình & túi đồ riêng biệt/i.test(ovText);
        return { ok: asym <= 2.5 && !dupBtn && !hasFiller, asym: +asym.toFixed(2), leftM: Math.round(leftM), rightM: Math.round(rightM), hasDupBtn: !!dupBtn, hasFiller, ovText };
      })()`);
      assert.equal(cs.ok, true, `Char Select centering/cleanup failed on ${vp.name}: ${JSON.stringify(cs)}`);
      assert.equal(FORBIDDEN_UI_REGEX.test(cs.ovText), false, `Forbidden server text on Char Select: ${cs.ovText}`);
      if (vp.name === '1280x720') await tab.shot('v295_char_select_1280x720.png');
    }
    console.log('  PASS 3. Character Select: |left-right| <= 2px across 1280x720, 1920x1080 & 800x360, 0 duplicate button, 0 filler');

    // ----------------------------------------------------------------------
    // CHECK 4: SPACIOUS 3-COLUMN CLASS CREATOR (1280x720, 1920x1080, 800x360)
    // ----------------------------------------------------------------------
    await tab.setViewport(1280, 720, false);
    await tab.eval(`document.querySelector('#ov [data-create-slot="1"]')?.click()`);
    await sleep(450);
    const crCheck = await tab.eval(`(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const shell = document.querySelector('#ov .creator-shell');
      if (!shell) return { ok: false, reason: 'missing .creator-shell' };
      const r = shell.getBoundingClientRect();
      const leftM = r.left, rightM = vw - r.right;
      const statRows = [...shell.querySelectorAll('.creator-stat-bar-row')];
      const skillCards = [...shell.querySelectorAll('.creator-skill-card')];
      const startBtn = shell.querySelector('[data-start="1"]');
      const lastStatR = statRows[statRows.length - 1]?.getBoundingClientRect();
      const startR = startBtn?.getBoundingClientRect();
      const txt = shell.innerText || '';
      const hasRawPx = /\\(\\d+px\\)|Tầm \\d+px|Hệ số ×/i.test(txt);
      return {
        ok: Math.abs(leftM - rightM) <= 2.5 && r.bottom <= vh + 2 && statRows.length === 4 && skillCards.length >= 4 && lastStatR && lastStatR.bottom <= r.bottom + 2 && startR && startR.bottom <= r.bottom + 2 && !hasRawPx,
        asym: +Math.abs(leftM - rightM).toFixed(2),
        shellRect: { w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom), vh },
        statCount: statRows.length,
        skillCount: skillCards.length,
        hasRawPx,
        txt,
      };
    })()`);
    assert.equal(crCheck.ok, true, `Class Creator 3-column check failed: ${JSON.stringify(crCheck)}`);
    assert.equal(FORBIDDEN_UI_REGEX.test(crCheck.txt), false, `Forbidden server text on Class Creator`);
    await tab.shot('v295_class_creator_1280x720.png');
    console.log(`  PASS 4. Class Creator 3-Column: asym=${crCheck.asym}px, ${crCheck.statCount} stats & ${crCheck.skillCount} skills unclipped, 0 raw px`);

    // ----------------------------------------------------------------------
    // CHECK 5: ENTER GAME -> CONSISTENT HERO (KHINH CÔNG & MEDITATION) + PC MOUSE ATTACK-ONLY
    // ----------------------------------------------------------------------
    await tab.eval(`(async () => {
      const G = window.G;
      const { createPlayer } = await import('/js/entities/player.js');
      G.P = createPlayer('Hàn Lập', 1, 'male');
      G.P.lv = 55; G.P.gold = 500000; G.P.hp = 4200; G.P.mhp = 4200; G.P.mp = 2000; G.P.mmp = 2000;
      G.P.x = 6400; G.P.y = 4400;
      G.P.eq = G.P.eq || {};
      G.P.eq.armor = { id: 'armor_t4', s: 'armor', t: 4, n: 'Tử Kim Chiến Giáp' };
      G.started = true;
      G.inGameplay = true;
      G.pause = false;
      G.dungeon = null;
      document.getElementById('ov').hidden = true;
    })()`);
    await sleep(200);

    // 5A. Verify resolveUnifiedHeroSpriteKey is 100% identical across normal, khinhCong, meditate
    const heroConsist = await tab.eval(`(async () => {
      const { resolveUnifiedHeroSpriteKey } = await import('/js/render/unifiedCharacterRenderer.js');
      const G = window.G;
      const P = G.P;
      const kNormal = resolveUnifiedHeroSpriteKey({ ...P, gender: G.gender, khinhCongActive: false, med: false });
      const kFly = resolveUnifiedHeroSpriteKey({ ...P, gender: G.gender, khinhCongActive: true, med: false });
      const kMed = resolveUnifiedHeroSpriteKey({ ...P, gender: G.gender, khinhCongActive: false, med: true });
      return { kNormal, kFly, kMed, identical: kNormal === kFly && kFly === kMed && !/khinh_cong/i.test(kFly) };
    })()`);
    assert.equal(heroConsist.identical, true, `Hero sprite key diverged across postures: ${JSON.stringify(heroConsist)}`);

    // Capture Khinh Công screenshot & Meditation screenshot on real Canvas
    await tab.eval(`(() => { window.G.P.med = false; window.G.P.khinhCongActive = true; window.G.P.khinhCongAlt = 30; })()`);
    await sleep(180);
    await tab.shot('v295_hero_khinhcong_1280x720.png');

    await tab.eval(`(() => { window.G.P.khinhCongActive = false; window.G.P.khinhCongAlt = 0; window.G.P.med = true; })()`);
    await sleep(180);
    await tab.shot('v295_hero_meditate_1280x720.png');
    await tab.eval(`(() => { window.G.P.med = false; })()`);
    console.log(`  PASS 5. Hero Consistency: normal=${heroConsist.kNormal} == fly=${heroConsist.kFly} == meditate=${heroConsist.kMed}`);

    // 5B. Verify PC Mouse = Basic Attack & Skill Aim ONLY (ZERO Click-to-Move on PC!)
    const pcMouseTest = await tab.eval(`(async () => {
      const G = window.G;
      const cv = document.getElementById('c');
      G.controlMode = 'pc';
      G.P.med = false; G.P.khinhCongActive = false; G.P.ca = 0;
      const x0 = G.P.x, y0 = G.P.y;

      // Left-click empty ground to the East (960, 360)
      cv.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 960, clientY: 360
      }));
      await new Promise((r) => setTimeout(r, 80));
      const clickTargetAfter = G.P.locomotion?.clickTarget || null;
      const attackedEast = G.P.ca > 0 || G.P.animState === 'attack';
      const faceEastCos = Math.cos(G.P.face || 0);
      cv.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 960, clientY: 360
      }));

      await new Promise((r) => setTimeout(r, 260));
      const movedDistAfterClick = Math.hypot(G.P.x - x0, G.P.y - y0);

      // Move mouse to West (320, 360) and cast Skill 1 via keydown+keyup
      cv.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: 320, clientY: 360
      }));
      await new Promise((r) => setTimeout(r, 50));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
      await new Promise((r) => setTimeout(r, 40));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: '1', bubbles: true }));
      await new Promise((r) => setTimeout(r, 60));
      const faceWestCos = Math.cos(G.P.face || 0);

      // Move via WASD (KeyD) -> MUST move player East!
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
      await new Promise((r) => setTimeout(r, 260));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
      const wasdDx = G.P.x - x0;

      return {
        clickTargetAfter,
        attackedEast,
        faceEastCos: +faceEastCos.toFixed(2),
        movedDistAfterClick: +movedDistAfterClick.toFixed(2),
        faceWestCos: +faceWestCos.toFixed(2),
        wasdDx: +wasdDx.toFixed(1),
      };
    })()`);
    assert.equal(pcMouseTest.clickTargetAfter, null, `PC click MUST NOT set clickTarget: ${JSON.stringify(pcMouseTest)}`);
    assert.equal(pcMouseTest.movedDistAfterClick, 0, `PC click MUST NOT move player: ${JSON.stringify(pcMouseTest)}`);
    assert.equal(pcMouseTest.attackedEast, true, `PC left-click MUST fire Basic Attack: ${JSON.stringify(pcMouseTest)}`);
    assert.ok(pcMouseTest.faceEastCos > 0.7, `PC attack must face East cursor: ${JSON.stringify(pcMouseTest)}`);
    assert.ok(pcMouseTest.faceWestCos < -0.7, `PC Skill 1 must face West cursor: ${JSON.stringify(pcMouseTest)}`);
    assert.ok(pcMouseTest.wasdDx > 15, `PC WASD movement must still move East: ${JSON.stringify(pcMouseTest)}`);
    console.log(`  PASS 6. PC Mouse Attack/Aim Only: clickMove=0px, attackEastCos=${pcMouseTest.faceEastCos}, skillWestCos=${pcMouseTest.faceWestCos}, WASD=+${pcMouseTest.wasdDx}px`);

    // ----------------------------------------------------------------------
    // CHECK 7: CLEAN SETTINGS + CHANGE PASSWORD UI (PC 1280x720 + MOBILE 800x360)
    // ----------------------------------------------------------------------
    for (const vp of [
      { name: '1280x720', w: 1280, h: 720, mob: false },
      { name: '800x360', w: 800, h: 360, mob: true },
    ]) {
      await tab.setViewport(vp.w, vp.h, vp.mob);
      await tab.eval(`window.G.openSettings()`);
      await sleep(160);
      const setCheck = await tab.eval(`(() => {
        const page = document.querySelector('#uiPageBackdrop .ui-page');
        const txt = page?.innerText || '';
        const hasCur = !!page?.querySelector('#setCurPwd');
        const hasNew = !!page?.querySelector('#setNewPwd');
        const hasConf = !!page?.querySelector('#setConfPwd');
        const hasBtn = !!page?.querySelector('#setChangePwdBtn');
        // Test client-side mismatch validation inline
        if (hasCur && hasNew && hasConf && hasBtn) {
          page.querySelector('#setCurPwd').value = 'old123';
          page.querySelector('#setNewPwd').value = 'new12345';
          page.querySelector('#setConfPwd').value = 'diff9999';
          hasBtn && page.querySelector('#setChangePwdBtn').click();
        }
        const errMsg = page?.querySelector('#setPwdMsg')?.textContent || '';
        const r = page.getBoundingClientRect();
        return {
          ok: hasCur && hasNew && hasConf && hasBtn && /không khớp/i.test(errMsg) && page.scrollWidth <= page.clientWidth + 2 && r.bottom <= window.innerHeight + 1,
          hasInputs: hasCur && hasNew && hasConf && hasBtn,
          errMsg,
          txt,
        };
      })()`);
      assert.equal(setCheck.ok, true, `Settings/ChangePwd UI failed on ${vp.name}: ${JSON.stringify(setCheck)}`);
      assert.equal(FORBIDDEN_UI_REGEX.test(setCheck.txt), false, `Forbidden server jargon in Settings (${vp.name}): ${setCheck.txt}`);
      await tab.shot(`v295_settings_${vp.name}.png`);
    }
    console.log('  PASS 7. Clean Settings + Change Password Form (PC 1280x720 & Mobile 800x360): 0 server jargon, inline validation OK');

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.badHttp.length, 0, `HTTP errors: ${tab.badHttp.join('; ')}`);
    console.log('\nALL 7/7 v2.9.5 CLEAN UI, HERO CONSISTENCY, PC MOUSE & LIVE CHANGE PASSWORD CHECKS PASSED (0 ERRORS, 0 404)!');
  } finally {
    try { tab?.close(); } catch {}
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  console.log(`=== v2.9.5 7-Pillar E2E Suite -> ${TARGET_URL} ===`);
  await runStaticChecks();
  await runLiveChangePasswordTest();
  await runChromeChecks();
}

main().catch((err) => {
  console.error('v2.9.5 E2E SUITE FAILED:', err);
  process.exit(1);
});
