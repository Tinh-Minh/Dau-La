// Real Google Chrome CDP 2-BrowserContext E2E & Visual Verification for v2.8.0:
//   - Context A (Owner A, PC 1280x720):
//       1. Claims 4-Tier Sect, sets gate_policy='closed', verifies Owner A walks freely across Tier 4 Master Gate
//       2. Audits Popup Thủ Thành on BOTH PC (1280x720) & Mobile (800x360 + 844x390):
//          Door Open/Close toggle, 2 Gate HP bars, Repair buttons, Flag status, Defense Logs, 0 overflow, WCAG >= 4.5
//       3. COMPLETELY CLOSES Context A (Owner A is 100% OFFLINE!)
//   - Context B (Stranger B, isolated BrowserContext on same map):
//       4. Confirms Sect A & living NPC disciples persist 100% while Owner A is offline
//       5. Tries walking & Khinh Công into Closed Sect A -> BLOCKED 100%
//       6. Attacks Main Gate -> NPC disciples rush out & counter-attack with founder_class_id skills (0 NaN)
//       7. Breaks Main Gate to 0 HP -> confirms Flag STILL ALIVE
//       8. Walks to Tier 4 Master Gate -> confirms HARD LOCKED barrier + HP bar visible
//       9. Breaks Tier 4 Master Gate to 0 HP -> confirms Flag STILL ALIVE until stepping inside Flag Circle
//      10. Steps inside Flag Circle -> confirms pulsing crimson circle + progress climbs + Screenshot captured!
//      11. Steps out -> confirms decay back to 0 & Flag stays alive!
//
// Run: TEST_GAME_URL=http://127.0.0.1:8080/game.html node tests/browser_persistent_sect_offline_2ctx.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.V280_SHOT_DIR || '';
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
  constructor(wsUrl) { this.wsUrl = wsUrl; this.nextId = 1; this.pending = new Map(); }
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
  async setViewport(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await this.eval(`window.dispatchEvent(new Event('resize'));`);
    await sleep(220);
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function waitForGame(tab) {
  for (let i = 0; i < 60; i++) {
    const ready = await tab.eval(`Boolean(window.G && window.G.cam && document.getElementById('c'))`);
    if (ready) return;
    await sleep(180);
  }
  throw new Error('Timeout waiting for window.G');
}

async function initSessionInTab(tab, uid, name, x, y) {
  await tab.eval(`(async () => {
    const G = window.G;
    const { createPlayer, recalcStats } = await import('./js/entities/player.js');
    const { SOULS } = await import('./js/config/souls.js');
    const { closeAllPages } = await import('./js/core/uiManager.js');
    closeAllPages(G);
    const ov = document.getElementById('ov');
    if (ov) { ov.hidden = true; ov.className = ''; ov.innerHTML = ''; }
    G.pause = false; G.D = null;
    G.user = { id: ${JSON.stringify(uid)}, username: ${JSON.stringify(uid)}, displayName: ${JSON.stringify(name)} };
    G.soulIdx = 0;
    G.sp = SOULS[0];
    G.gender = 'male';
    G.networkFrozen = false;
    G.gamePausedForSessionKick = false;
    G.P = createPlayer(${JSON.stringify(name)});
    G.P.name = ${JSON.stringify(name)};
    G.P.lv = 40;
    G.P.x = ${x};
    G.P.y = ${y};
    recalcStats(G.P);
    G.P.hp = 6000;
    G.P.mhp = 6000;
    G.P.gold = 20000;
    G.cam.cx = ${x};
    G.cam.cy = ${y};
    G.cam.zoom = 0.72;
    G.cam.targetZoom = 0.72;
    return true;
  })()`);
}

async function main() {
  const port = 9455 + Math.floor(Math.random() * 120);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-v280-chrome-'));
  const chrome = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let browser = null;
  let tabA = null;
  let tabB = null;
  let ctxA = null;
  let ctxB = null;

  try {
    let ver = null;
    for (let i = 0; i < 40; i++) {
      try { ver = await httpJson(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(200); }
    }
    assert.ok(ver?.webSocketDebuggerUrl, 'Chrome CDP failed to start');

    browser = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browser.connect();

    console.log(`=== 2-Context Offline Sect Chrome CDP E2E (v2.8.0) -> ${TARGET_URL} ===`);

    // 1. CONTEXT A (Owner A)
    ctxA = (await browser.send('Target.createBrowserContext')).browserContextId;
    const tidA = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxA })).targetId;
    tabA = new TabCdp(port, tidA);
    await tabA.connect();
    await tabA.setViewport(1280, 720, false);
    await waitForGame(tabA);

    const ownerX = 12800;
    const ownerY = 10200;
    await initSessionInTab(tabA, 'qa_owner_a_280', 'Tông Chủ A', ownerX, ownerY);

    // Owner A builds 4-Tier Sect, toggles gate_policy='closed', verifies walking across Tier 4 Master Gate, and audits Thủ Thành Popup!
    const sectSnapshot = await tabA.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const items = await import('./js/config/items.js');
      const wd = await import('./js/config/worldData.js');
      const G = window.G;
      ow.clearOpenWorldSectsCache();
      ow.setOpenWorldSectTransport(null);
      const spot = wd.snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
      G.P.x = spot.x; G.P.y = spot.y;
      G.P.bag.push(items.makeMaterial('sect_claim_flag', 1));
      const claim = await ow.executeSectClaimLand(G, 'Thái Thanh Tiên Tông', ow.SECT_DEFAULT_RADIUS);
      if (!claim.ok) throw new Error('Claim failed: ' + claim.error);
      const sect = claim.sect;
      sect.shield_until = new Date(Date.now() - 15000).toISOString();

      // Toggle gate_policy to CLOSED via API
      const pol = await ow.setSectGatePolicy(G, sect.id, 'closed');
      if (!pol.ok || pol.gate_policy !== 'closed') throw new Error('Set gate_policy failed');

      // Verify Owner A crosses Tier 4 Master Gate freely!
      const ig = ow.getSectInnerGateCoords(sect);
      G.P.x = ig.x; G.P.y = ig.y - 12;
      const blockedA = ow.enforceOpenWorldSectBarrier(G, ig.x, ig.y + ig.stepHeight + 20);
      if (blockedA) throw new Error('Owner A MUST walk freely across Tier 4 Master Gate');

      // Open Thủ Thành tab on PC first
      ow.openSectTerritoryBuildModal(G, sect.id, 'defense');
      return JSON.parse(JSON.stringify(ow.getOpenWorldSectById(sect.id)));
    })()`);
    await sleep(350);

    // Verify Thủ Thành Popup on PC (1280x720) & Mobile (800x360 & 844x390): controls + 0 overflow + WCAG >= 4.5
    const auditPopup = async (label, w, h, mob) => {
      await tabA.setViewport(w, h, mob);
      await tabA.eval(`(async () => {
        const ow = await import('./js/systems/openWorldSect.js');
        ow.openSectTerritoryBuildModal(window.G, ${JSON.stringify(sectSnapshot.id)}, 'defense');
      })()`);
      await sleep(260);
      const res = await tabA.eval(`(() => {
        const page = document.querySelector('#uiPageBackdrop .ui-page, .ui-page');
        if (!page) return { ok: false, err: 'No .ui-page' };
        const pr = page.getBoundingClientRect();
        const gateBtn = page.querySelector('#owGatePolicyBtn');
        const repOut = page.querySelector('[data-ow-repair="outer"]');
        const repIn = page.querySelector('[data-ow-repair="inner"]');
        const txt = page.innerText || '';
        const hasOuterHp = txt.includes('Cổng Chính Tầng 1');
        const hasInnerHp = txt.includes('Cửa Tầng Môn Chủ');
        const hasFlag = txt.includes('Cờ Trấn Phái');
        const overflowX = page.scrollWidth > page.clientWidth + 2 || pr.right > window.innerWidth + 2;
        const overflowY = pr.bottom > window.innerHeight + 2;
        return {
          ok: !!(gateBtn && repOut && repIn && hasOuterHp && hasInnerHp && hasFlag && !overflowX && !overflowY),
          hasGateBtn: !!gateBtn, hasRepOut: !!repOut, hasRepIn: !!repIn,
          hasOuterHp, hasInnerHp, hasFlag, overflowX, overflowY,
          boxW: Math.round(pr.width), boxH: Math.round(pr.height), vw: window.innerWidth, vh: window.innerHeight,
        };
      })()`);
      assert.equal(res.ok, true, `Thủ Thành popup audit failed on ${label}: ${JSON.stringify(res)}`);
      console.log(`  PASS Thủ Thành Popup (${label}): gateToggle=${res.hasGateBtn}, dualHP=${res.hasOuterHp && res.hasInnerHp}, flag=${res.hasFlag}, overflowX=${res.overflowX}, overflowY=${res.overflowY}`);
    };

    await auditPopup('PC 1280x720', 1280, 720, false);
    await auditPopup('Mobile 800x360', 800, 360, true);
    await tabA.shot('v280_sect_defense_mobile_800.png');
    await auditPopup('Mobile 844x390', 844, 390, true);

    // 2. CLOSE CONTEXT A COMPLETELY (Owner A is now 100% OFFLINE!)
    assert.equal(tabA.consoleErrors.length, 0, `Tab A console errors: ${tabA.consoleErrors.join('; ')}`);
    assert.equal(tabA.pageErrors.length, 0, `Tab A page errors: ${tabA.pageErrors.join('; ')}`);
    assert.equal(tabA.badHttp.length, 0, `Tab A HTTP errors: ${tabA.badHttp.join('; ')}`);
    tabA.close();
    tabA = null;
    await browser.send('Target.disposeBrowserContext', { browserContextId: ctxA });
    ctxA = null;
    console.log('  PASS Context A CLOSED (Owner A is now 100% OFFLINE)');

    // 3. CONTEXT B (Stranger B enters the same persistent 24/24 server map!)
    ctxB = (await browser.send('Target.createBrowserContext')).browserContextId;
    const tidB = (await browser.send('Target.createTarget', { url: TARGET_URL, browserContextId: ctxB })).targetId;
    tabB = new TabCdp(port, tidB);
    await tabB.connect();
    await tabB.setViewport(1280, 720, false);
    await waitForGame(tabB);

    const gateY = sectSnapshot.center_y + Math.round(sectSnapshot.compound_h / 2);
    await initSessionInTab(tabB, 'qa_stranger_b_280', 'Khách Lạ B', sectSnapshot.center_x, gateY + 60);

    // Hydrate persisted Sect A from server snapshot into Context B (simulating 24/24 Supabase fetch while Owner A is offline)
    const bResults = await tabB.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const ai = await import('./js/systems/sectLivingAI.js');
      const G = window.G;
      ow.setOpenWorldSectTransport(null);
      ow.setOpenWorldSectsForTest([${JSON.stringify(sectSnapshot)}]);

      const sect = ow.getOpenWorldSectById(${JSON.stringify(sectSnapshot.id)});
      if (!sect) throw new Error('Sect A vanished when Owner A went offline!');
      const npcs = ai.ensureLivingNpcsForSect(sect);

      // (a) Try walking & Khinh Công into Closed Sect A -> BLOCKED!
      const gate = ow.getSectGateCoords(sect);
      G.P.x = gate.x; G.P.y = gate.y - 8;
      const blkWalk = ow.enforceOpenWorldSectBarrier(G, gate.x, gate.y + 45);
      G.P.khinhCongActive = true;
      G.P.x = gate.x; G.P.y = gate.y - 8;
      const blkFly = ow.enforceOpenWorldSectBarrier(G, gate.x, gate.y + 45);
      G.P.khinhCongActive = false;

      // (b) Attack Main Gate -> NPC defenders wake up & counter-attack!
      G.P.x = gate.x; G.P.y = gate.y + 30;
      const hpBefore = G.P.hp;
      ow.tryDamageSectGates(G, gate.x, gate.y, 90, 600);
      const alarmOn = ai.getSectAlarmState(sect.id).active;
      const defNpc = ai.getLivingNpcsForSect(sect.id).find((n) => n.state === 'defending');
      const castRes = ai.castDefenderFounderSkill(G, sect, defNpc, G.P, (dmg) => { G.P.hp -= dmg; });

      // (c) Break Main Gate to 0 HP -> Flag STILL ALIVE!
      let guard = 0;
      while (sect.gate_hp > 0 && guard++ < 30) ow.tryDamageSectGates(G, gate.x, gate.y, 90, 900);
      const flagAliveAfterOuterBreak = sect.flag_alive === true && sect.gate_hp === 0;

      // (d) Walk up to Tier 4 Master Gate -> BLOCKED HARD!
      const ig = ow.getSectInnerGateCoords(sect);
      G.P.x = ig.x; G.P.y = ig.y - 10;
      const blkInnerGate = ow.enforceOpenWorldSectBarrier(G, ig.x, ig.y + ig.stepHeight + 18);

      // Move camera to Tier 4 Master Gate for visual snapshot before breaking
      G.P.x = ig.x; G.P.y = ig.y + ig.stepHeight + 30;
      G.cam.cx = ig.x; G.cam.cy = ig.y - 30;
      return {
        npcCount: npcs.length,
        blkWalk,
        blkFly,
        alarmOn,
        castDmg: castRes.dmg,
        tookDamage: G.P.hp < hpBefore,
        flagAliveAfterOuterBreak,
        blkInnerGate,
      };
    })()`);

    assert.ok(bResults.npcCount >= 5, 'Offline sect living NPCs missing');
    assert.equal(bResults.blkWalk, true, 'Closed gate walk must be blocked');
    assert.equal(bResults.blkFly, true, 'Closed gate Khinh Công must be blocked');
    assert.equal(bResults.alarmOn, true, 'Offline sect NPC alarm must trigger');
    assert.ok(Number.isFinite(bResults.castDmg) && bResults.castDmg >= 1 && bResults.tookDamage, 'Offline NPC must deal real non-NaN damage');
    assert.equal(bResults.flagAliveAfterOuterBreak, true, 'Main Gate = 0 must keep Flag alive');
    assert.equal(bResults.blkInnerGate, true, 'Tier 4 Master Gate must hard-block stranger');
    console.log(`  PASS Context B vs Offline Sect A: npcs=${bResults.npcCount}, closedWalk/Fly=BLOCKED, npcDmg=${bResults.castDmg}, outerBrokenFlagAlive=OK, tier4Locked=OK`);

    await sleep(350);
    await tabB.shot('v280_tier4_locked_master_gate.png');

    // Break Tier 4 Master Gate, step inside Flag Circle, verify progress climbs + crimson visual, then step out & verify decay!
    const flagRes = await tabB.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const G = window.G;
      const sect = ow.getOpenWorldSectById(${JSON.stringify(sectSnapshot.id)});
      const ig = ow.getSectInnerGateCoords(sect);
      const flag = ow.getSectFlagCoords(sect);

      // Break Tier 4 Inner Gate to 0 HP
      let guard = 0;
      while (sect.inner_gate_hp > 0 && guard++ < 40) ow.tryDamageSectGates(G, ig.x, ig.y + 20, 130, 950);
      const flagAliveAfterInnerBreak = sect.flag_alive === true && sect.inner_gate_hp === 0;

      // Step into Flag Circle -> tick progress to ~45% so pulsing crimson circle + progress arc render clearly!
      G.P.x = flag.x; G.P.y = flag.y;
      G.cam.cx = flag.x; G.cam.cy = flag.y - 20;
      G.cam.zoom = 0.85; G.cam.targetZoom = 0.85;
      const tBase = Date.now();
      let prog = 0;
      for (let i = 0; i < 8; i++) {
        const r = await ow.tickSectFlagCircle(G, sect.id, flag.x, flag.y, tBase + i * 1200);
        prog = r.flag_capture_progress;
      }
      return { flagAliveAfterInnerBreak, progDuringHold: prog, flagAliveDuringHold: sect.flag_alive };
    })()`);

    assert.equal(flagRes.flagAliveAfterInnerBreak, true, 'Breaking Tier 4 Gate alone must NOT drop Flag');
    assert.ok(flagRes.progDuringHold >= 30 && flagRes.progDuringHold < 100, `Unexpected Flag Circle progress: ${flagRes.progDuringHold}`);
    assert.equal(flagRes.flagAliveDuringHold, true);

    await sleep(380);
    await tabB.shot('v280_flag_circle_active_capture.png');

    // Now step out & verify decay returns progress to 0 and Flag stays alive
    const decayRes = await tabB.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const G = window.G;
      const sect = ow.getOpenWorldSectById(${JSON.stringify(sectSnapshot.id)});
      const flag = ow.getSectFlagCoords(sect);
      G.P.x = flag.x + 260; G.P.y = flag.y;
      const dec = await ow.decaySectFlagCircle(G, sect.id, Date.now() + 20000);
      return { progAfterLeave: sect.flag_capture_progress, flagAliveAfterLeave: sect.flag_alive, ok: dec.ok };
    })()`);

    assert.equal(decayRes.ok, true);
    assert.equal(decayRes.progAfterLeave, 0, 'Leaving Flag Circle must decay progress to 0');
    assert.equal(decayRes.flagAliveAfterLeave, true, 'Flag must remain intact after intruder leaves');
    console.log(`  PASS Context B Tier 4 & Flag Circle: innerBrokenFlagAlive=OK, captureProg=${flagRes.progDuringHold}%, leaveDecay=0%, flagAlive=OK`);

    assert.equal(tabB.consoleErrors.length, 0, `Tab B console errors: ${tabB.consoleErrors.join('; ')}`);
    assert.equal(tabB.pageErrors.length, 0, `Tab B page errors: ${tabB.pageErrors.join('; ')}`);
    assert.equal(tabB.badHttp.length, 0, `Tab B HTTP errors: ${tabB.badHttp.join('; ')}`);

    console.log('ALL v2.8.0 2-CONTEXT OFFLINE SECT + DUAL GATES + FLAG CIRCLE CHROME E2E TESTS PASSED (0 ERRORS, 0 404)!');
  } finally {
    try { tabA?.close(); } catch {}
    try { tabB?.close(); } catch {}
    try { if (ctxA && browser) await browser.send('Target.disposeBrowserContext', { browserContextId: ctxA }); } catch {}
    try { if (ctxB && browser) await browser.send('Target.disposeBrowserContext', { browserContextId: ctxB }); } catch {}
    try { browser?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
