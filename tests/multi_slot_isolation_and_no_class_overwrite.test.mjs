import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  extractAccountSlots,
  mergeActiveSlotIntoPayload,
  removeSlotFromAccountSave,
  generateCharacterUid,
  buildSlotCacheKey,
} from '../js/core/characterSlots.js';
import { sanitizeSavePayload } from '../js/core/saveSystem.js';
import { sanitizeCrossFactionSkills } from '../js/systems/skillLoadout.js';
import { FACTIONS } from '../js/config/factions.js';
const getFactionById = (id) => FACTIONS.find((f) => f.id === id);

const BASE_URL = 'http://127.0.0.1:8080';
const SHOT_DIR = process.env.SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

class TabCdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.badHttp = [];
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('WebSocket')) this.consoleErrors.push(txt);
      } else if (m.method === 'Network.responseReceived') {
        const resp = m.params?.response;
        if (resp && resp.status >= 400 && resp.url && !resp.url.includes('favicon')) {
          this.badHttp.push(`${resp.status} ${resp.url}`);
        }
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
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
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || 'eval error');
    }
    return out.result?.value;
  }
  async shot(filename) {
    if (!SHOT_DIR) return;
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

// ============================================================================
// PART 1: PURE UNIT ASSERTIONS (DEEP CLONE, INTEGRITY GUARD, ANTI-DUPE)
// ============================================================================
function runUnitChecks() {
  // 1. sanitizeSavePayload preserves shared non-cyclic objects (fixes slots[activeSlot].P === null bug!)
  const sharedP = { name: 'Minh', lv: 81, gold: 3793 };
  const cyclicObj = { a: 1 };
  cyclicObj.self = cyclicObj;
  const sanitized = sanitizeSavePayload({ P: sharedP, slots: [{ P: sharedP }, null, null], cyc: cyclicObj });
  assert.equal(sanitized.P.gold, 3793, 'Root P preserved');
  assert.equal(sanitized.slots[0].P.gold, 3793, 'slots[0].P MUST NOT be nullified!');
  assert.notEqual(sanitized.P, sanitized.slots[0].P, 'Deep-cloned distinct references');
  assert.equal(sanitized.cyc.self, null, 'True cycle still safely broken');

  // 2. buildSlotCacheKey enforces `${userId}::slot_${slotIdx}` prefix
  assert.equal(buildSlotCacheKey('usr_123', 1, 'prefs'), 'usr_123::slot_1::prefs');

  // 3. mergeActiveSlotIntoPayload blocks cross-slot overwrite & class overwrite
  const uid0 = generateCharacterUid(0);
  const slot0 = {
    slotIndex: 0, characterUid: uid0, soulIdx: 9, classId: 'vandoc', originalClassId: 'vandoc',
    P: { name: 'Minh', lv: 81, gold: 3793, soulIdx: 9, classId: 'vandoc', originalClassId: 'vandoc', characterUid: uid0, slotIndex: 0 },
  };
  const validMerged = mergeActiveSlotIntoPayload(slot0, [slot0, null, null], 0);
  assert.ok(validMerged && validMerged.slots[0].P.gold === 3793 && validMerged.slots[0].classId === 'vandoc');

  // Attempt to overwrite Slot 0's vandoc with hoaphuonghoang -> MUST return null!
  const corruptedAttempt = {
    ...slot0,
    soulIdx: 2,
    classId: 'hoaphuonghoang',
    P: { ...slot0.P, soulIdx: 2, classId: 'hoaphuonghoang' },
  };
  assert.equal(mergeActiveSlotIntoPayload(corruptedAttempt, [slot0, null, null], 0), null, 'Client merge MUST block classId mutation on existing slot!');

  // Attempt to write Slot 1's payload into Slot 0 -> MUST return null!
  const wrongSlotAttempt = { ...slot0, slotIndex: 1, P: { ...slot0.P, slotIndex: 1 } };
  assert.equal(mergeActiveSlotIntoPayload(wrongSlotAttempt, [slot0, null, null], 0), null, 'Client merge MUST block mismatched slotIndex!');

  // 4. removeSlotFromAccountSave keeps Slot 0 deeply cloned & untouched when deleting Slot 1
  const uid1 = generateCharacterUid(1);
  const slot1 = {
    slotIndex: 1, characterUid: uid1, soulIdx: 2, classId: 'hoaphuonghoang', originalClassId: 'hoaphuonghoang',
    P: { name: 'Phượng', lv: 1, gold: 160, soulIdx: 2, classId: 'hoaphuonghoang', originalClassId: 'hoaphuonghoang', characterUid: uid1, slotIndex: 1 },
  };
  const afterDel = removeSlotFromAccountSave({ ...slot1, activeSlot: 1, slots: [slot0, slot1, null] }, 1);
  assert.equal(afterDel.activeSlot, 0);
  assert.equal(afterDel.soulIdx, 9);
  assert.equal(afterDel.classId, 'vandoc');
  assert.equal(afterDel.P.gold, 3793);
  assert.equal(afterDel.slots[1], null);
  assert.equal(afterDel.slots[0].classId, 'vandoc');

  // 5. sanitizeCrossFactionSkills blocks full-kit Lv>=10 mismatch (0 skills stripped, 0 gold added!)
  const hphFac = getFactionById('hoaphuonghoang');
  const vandocFac = getFactionById('vandoc');
  const corruptedP = {
    lv: 81,
    gold: 3793,
    learnedSkills: ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6', 'vandoc_p1', 'vandoc_p2'],
    equippedSkills: ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6', null],
  };
  const guardRes = sanitizeCrossFactionSkills(corruptedP, hphFac);
  assert.equal(guardRes.blocked, 'CLASS_INTEGRITY_MISMATCH');
  assert.equal(guardRes.removedCount, 0);
  assert.equal(guardRes.refundGold, 0);
  assert.equal(corruptedP.gold, 3793, 'ZERO dupe gold added on full-kit mismatch!');
  assert.equal(corruptedP.learnedSkills.length, 8, 'ALL original vandoc skills preserved!');
  assert.ok(corruptedP._classIntegrityMismatch, '_classIntegrityMismatch flag set to block DB overwrite!');

  // 6. sanitizeCrossFactionSkills runs at most ONCE for genuine legacy mixed save
  const legacyMixedP = {
    lv: 50,
    gold: 1000,
    learnedSkills: ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'hoaphuonghoang_s1'],
    equippedSkills: ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'hoaphuonghoang_s1', null, null, null],
  };
  const run1 = sanitizeCrossFactionSkills(legacyMixedP, vandocFac);
  assert.equal(run1.removedCount, 1);
  assert.equal(run1.refundGold, 200);
  assert.equal(legacyMixedP.gold, 1200);
  assert.equal(legacyMixedP.migratedCrossClassSkillsV1, true);
  // Second run MUST be skipped (0 gold!)
  legacyMixedP.learnedSkills.push('hoaphuonghoang_s2');
  const run2 = sanitizeCrossFactionSkills(legacyMixedP, vandocFac);
  assert.equal(run2.skipped, 'already_migrated');
  assert.equal(run2.refundGold, 0);
  assert.equal(legacyMixedP.gold, 1200, 'Never refunds twice!');

  console.log('[PASS] Part 1 (Unit Guards): deep-clone slots[0].P, immutable class merge, full-kit integrity block & 1-time migration!');
}

// ============================================================================
// PART 2: FULL REAL GOOGLE CHROME CDP E2E REPRODUCING EXACT VIDEO SCENARIO
// ============================================================================
async function waitUntil(tab, jsExpr, timeoutMs = 15000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await tab.eval(jsExpr);
    if (ok) return ok;
    await sleep(160);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function runChromeE2E() {
  const chromeExe = findChrome();
  assert.ok(chromeExe, 'Chrome/Edge executable must be installed');
  const port = 9388;
  const userDir = path.join(os.tmpdir(), `dtdl_mslot_e2e_${Date.now()}`);
  const proc = spawn(chromeExe, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const qaUser = `qamslot${String(Date.now()).slice(-7)}`;
  const qaPass = 'QaMultiSlot#2026!';
  let createdAuth = false;

  try {
    let wsUrl = null;
    for (let i = 0; i < 45; i++) {
      await sleep(150);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
    }
    assert.ok(wsUrl, 'CDP websocket ready');
    tab = new TabCdp(wsUrl);
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` });
    await waitUntil(tab, 'Boolean(window.G && document.getElementById("menu"))', 15000, 'game boot');

    // ------------------------------------------------------------------------
    // STEP 1: Register fresh QA account + Create Slot 1/3 (Vạn Độc Giáo Lv.81 · 3.793 LT · 6 skills + Đệ Tử)
    // ------------------------------------------------------------------------
    const step1 = await tab.eval(`(async () => {
      const { HybridSupabaseAuthAdapter } = await import('/js/services/supabaseCloud.js');
      const { claimCloudSessionForUser, saveNowMilestone } = await import('/js/core/smartSaveManager.js');
      const { SOULS } = await import('/js/config/souls.js');
      const { recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');

      const reg = await HybridSupabaseAuthAdapter.register({
        username: ${JSON.stringify(qaUser)},
        password: ${JSON.stringify(qaPass)},
        confirmPassword: ${JSON.stringify(qaPass)},
        displayName: 'MinhQA',
      });
      if (!reg || !reg.ok) throw new Error('Register failed: ' + JSON.stringify(reg));
      const G = window.G;
      G.user = reg.user;
      const claim = await claimCloudSessionForUser(G.user);
      if (!claim || !claim.ok) throw new Error('Claim failed: ' + JSON.stringify(claim));

      // Create Slot 0 via creator UI flow: click Vạn Độc Giáo (soulIdx = 9) -> Start!
      const vandocIdx = SOULS.findIndex((s) => s.id === 'vandoc');
      if (vandocIdx < 0) throw new Error('vandoc soul not found');

      // Open creator directly for slot 0 by triggering openCharacterSlots -> empty -> creator
      await G.openCharacterSlots();
      await new Promise((r) => setTimeout(r, 250));
      const card = document.querySelector('.class-card[data-soul="' + vandocIdx + '"]');
      if (!card) throw new Error('vandoc class card not found in creator');
      card.click();
      await new Promise((r) => setTimeout(r, 120));
      const startBtn = document.querySelector('button[data-start="1"]');
      if (!startBtn) throw new Error('start button not found');
      startBtn.click();

      // Wait for G.P to initialize and new_character save to settle
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (G.P && G.sp && G.sp.id === 'vandoc' && G.accountSlots?.[0]?.P) break;
      }

      // Upgrade Slot 1/3 incrementally within anti-cheat delta bounds (simulate Lv.81 · 3793 LT · Đệ Tử Thân Truyền)
      G.P.name = 'Minh';
      G.P.lv = 18; // first save step
      G.P.gold = 3793;
      G.compTNUnlocked = true;
      G.P.sect = {
        id: 'sect_qa_slot0',
        territoryId: 'sect_qa_slot0',
        founded: true,
        name: 'Độc Long Tông',
        role: 'leader',
        level: 2,
        disciples: [{
          id: 'disc_qa_1',
          sectId: 'sect_qa_slot0',
          name: 'Lý Nhược Thủy',
          rank: 'personal',
          role: 'personal',
          lv: 40,
          loyalty: 95,
          contribution: 3000,
          quality: 'spirit',
          deployed: true,
          sprite: 'disciple_spirit',
          hp: 1500,
          mhp: 1500,
          atk: 200,
        }],
      };
      G.P.activeFollowingIds = ['disc_qa_1'];
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.syncCompanions();
      const sv1 = await saveNowMilestone(G, 'slot_switch', { force: true });
      if (!sv1 || !sv1.ok) throw new Error('Slot 1 save failed: ' + JSON.stringify(sv1));

      return {
        userId: G.user.id,
        slot0Uid: G.P.characterUid,
        classId: G.sp.id,
        gold: G.P.gold,
        lv: G.P.lv,
        skills: [...G.P.equippedSkills],
        companionsCount: (G.companions?.length || 0) + (G.retinue?.length || 0),
        slot0StoredClass: G.accountSlots?.[0]?.classId,
        slot0HasP: Boolean(G.accountSlots?.[0]?.P),
      };
    })()`);
    createdAuth = true;
    assert.equal(step1.classId, 'vandoc');
    assert.equal(step1.gold, 3793);
    assert.equal(step1.slot0HasP, true);
    assert.ok(step1.companionsCount >= 2, `Slot 1 should have companions + personal disciple, got ${step1.companionsCount}`);
    assert.deepEqual(step1.skills.slice(0, 6), ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6']);
    console.log(`[PASS] Step 1 (Slot 1/3 Vạn Độc Giáo Ready): uid=${step1.slot0Uid}, gold=${step1.gold}, companions+retinue=${step1.companionsCount}`);

    // ------------------------------------------------------------------------
    // STEP 2: Open Character Select -> Create Slot 2/3 (Hỏa Phượng Hoàng · Lv.1) -> Verify ZERO Leakage
    // ------------------------------------------------------------------------
    const step2 = await tab.eval(`(async () => {
      const { SOULS } = await import('/js/config/souls.js');
      const G = window.G;
      await G.openCharacterSlots();
      await new Promise((r) => setTimeout(r, 300));
      const resetOk = G.P === null && G.activeSlot === null && G.companions.length === 0 && G.retinue.length === 0;
      const createBtn = document.querySelector('button[data-create-slot="1"]');
      if (!createBtn) throw new Error('Create Slot 2 button not found');
      createBtn.click();
      await new Promise((r) => setTimeout(r, 200));

      const hphIdx = SOULS.findIndex((s) => s.id === 'hoaphuonghoang');
      const hphCard = document.querySelector('.class-card[data-soul="' + hphIdx + '"]');
      if (!hphCard) throw new Error('hoaphuonghoang class card not found');
      hphCard.click();
      await new Promise((r) => setTimeout(r, 120));
      const startBtn = document.querySelector('button[data-start="1"]');
      startBtn.click();

      // Wait until Slot 2 is active and saved to cloud
      for (let i = 0; i < 45; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (G.P && G.activeSlot === 1 && G.sp?.id === 'hoaphuonghoang' && G.accountSlots?.[1]?.P) break;
      }
      await new Promise((r) => setTimeout(r, 500));

      return {
        resetOk,
        activeSlot: G.activeSlot,
        classId: G.sp?.id,
        lv: G.P?.lv,
        gold: G.P?.gold,
        companionsLen: G.companions?.length ?? -1,
        retinueLen: G.retinue?.length ?? -1,
        skeletonsLen: G.skeletonSummons?.length ?? 0,
        hasSect: Boolean(G.P?.sect && G.P.sect.founded),
        compTNUnlocked: Boolean(G.compTNUnlocked),
        slot0PreservedClass: G.accountSlots?.[0]?.classId,
        slot0PreservedGold: G.accountSlots?.[0]?.P?.gold,
      };
    })()`);
    await tab.shot('mslot_01_slot2_hph_lv1_clean.png');
    assert.equal(step2.resetOk, true, 'resetAllSlotRuntimeState MUST wipe Slot 1 RAM when entering Character Select!');
    assert.equal(step2.activeSlot, 1);
    assert.equal(step2.classId, 'hoaphuonghoang');
    assert.equal(step2.lv, 1);
    assert.equal(step2.companionsLen, 0, 'Slot 2 Lv.1 MUST have 0 companions from Slot 1!');
    assert.equal(step2.retinueLen, 0, 'Slot 2 Lv.1 MUST have 0 retinue/disciples from Slot 1!');
    assert.equal(step2.hasSect, false, 'Slot 2 Lv.1 MUST NOT inherit Slot 1 Sect!');
    assert.equal(step2.compTNUnlocked, false, 'Slot 2 Lv.1 MUST NOT inherit Slot 1 compTNUnlocked!');
    assert.equal(step2.slot0PreservedClass, 'vandoc');
    assert.equal(step2.slot0PreservedGold, 3793);
    console.log(`[PASS] Step 2 (Slot 2/3 Hỏa Phượng Hoàng Lv.1 Isolated): companions=0, retinue=0, sect=false, Slot 1 untouched!`);

    // ------------------------------------------------------------------------
    // STEP 3: Open Character Select -> Delete Slot 2/3 -> Enter Slot 1/3 -> Verify ZERO Overwrite & ZERO +1200 LT Dupe!
    // ------------------------------------------------------------------------
    const step3 = await tab.eval(`(async () => {
      const G = window.G;
      await G.openCharacterSlots();
      await new Promise((r) => setTimeout(r, 350));

      const delAsk = document.querySelector('button[data-del-ask="1"]');
      if (!delAsk) throw new Error('Delete Slot 2 ask button not found');
      delAsk.click();
      await new Promise((r) => setTimeout(r, 120));

      const delConfirm = document.querySelector('button[data-del-confirm="1"]');
      if (!delConfirm) throw new Error('Delete Slot 2 confirm button not found');
      delConfirm.click();

      // Wait until Slot 2 card becomes empty after cloud delete_slot save
      for (let i = 0; i < 45; i++) {
        await new Promise((r) => setTimeout(r, 160));
        if (document.querySelector('button[data-create-slot="1"]')) break;
      }
      const afterDelState = {
        activeSlotAfterDel: G.activeSlot,
        pAfterDel: G.P,
        slot1IsNull: G.accountSlots?.[1] === null,
        slot0CardClassText: document.querySelector('[data-slot-card="0"] .char-slot-class')?.textContent || '',
      };

      const enterSlot0 = document.querySelector('button[data-enter-slot="0"]');
      if (!enterSlot0) throw new Error('Enter Slot 1 button not found');
      enterSlot0.click();

      for (let i = 0; i < 45; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (G.P && G.activeSlot === 0 && document.getElementById('ov')?.hidden) break;
      }
      await new Promise((r) => setTimeout(r, 400));

      return {
        ...afterDelState,
        classId: G.sp?.id,
        soulIdx: G.soulIdx,
        lv: G.P?.lv,
        gold: G.P?.gold,
        equippedSkills: [...(G.P?.equippedSkills || [])],
        learnedSkills: [...(G.P?.learnedSkills || [])],
        msg: G.msg || '',
        hasRefundNotice: /trái phái|hoàn trả/i.test(String(G.msg || '')),
        characterUid: G.P?.characterUid,
      };
    })()`);
    await tab.shot('mslot_02_slot1_vandoc_intact_after_del.png');
    assert.equal(step3.activeSlotAfterDel, null, 'activeSlot MUST be null after delete until user clicks Enter!');
    assert.equal(step3.pAfterDel, null, 'G.P MUST remain null after delete!');
    assert.equal(step3.slot1IsNull, true);
    assert.match(step3.slot0CardClassText, /Vạn Độc Giáo/);
    assert.equal(step3.classId, 'vandoc', 'Slot 1 MUST stay Vạn Độc Giáo after deleting Slot 2!');
    assert.equal(step3.soulIdx, 9);
    assert.equal(step3.gold, 3793, 'ZERO +1200 Linh Thạch dupe! Must remain exact 3793 LT!');
    assert.equal(step3.hasRefundNotice, false, 'ZERO cross-faction refund message!');
    assert.deepEqual(step3.equippedSkills.slice(0, 6), ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6']);
    console.log(`[PASS] Step 3 (Delete Slot 2 -> Enter Slot 1): classId=vandoc, 6/6 skills intact, gold=${step3.gold} (0 dupe)!`);

    // ------------------------------------------------------------------------
    // STEP 4: Direct Server Attack Test — Attempt to Overwrite Slot 1's classId -> MUST BE BLOCKED BY MIGRATION 025!
    // ------------------------------------------------------------------------
    const step4 = await tab.eval(`(async () => {
      const { getSmartSaveStatus } = await import('/js/core/smartSaveManager.js');
      const { buildSavePayload } = await import('/js/core/saveSystem.js');
      const { callSmartSaveForTest, HybridSupabaseSaveAdapter } = await import('/js/services/supabaseCloud.js');
      const G = window.G;
      const st = getSmartSaveStatus();
      const basePayload = buildSavePayload(G);
      // Forge malicious payload swapping Slot 0's classId from vandoc (9) to hoaphuonghoang (2) for the SAME characterUid!
      const forged = JSON.parse(JSON.stringify(basePayload));
      forged.soulIdx = 2;
      forged.classId = 'hoaphuonghoang';
      forged.P.soulIdx = 2;
      forged.P.classId = 'hoaphuonghoang';
      forged.slots[0].soulIdx = 2;
      forged.slots[0].classId = 'hoaphuonghoang';
      forged.slots[0].P.soulIdx = 2;
      forged.slots[0].P.classId = 'hoaphuonghoang';

      // Call smart_save_player directly via REST using current session token
      const token = sessionStorage.getItem('dtdl_cloud_token_v1') || window.__DTDL_CLOUD_TOKEN__;
      // Use sbFetch via rpcTransport directly by calling smartSave
      const res = await (async () => {
        const mod = await import('/js/services/supabaseCloud.js');
        // Invoke RPC directly via fetch to Supabase endpoint
        const cfg = mod.getCloudStatus();
        const rawTok = mod.getActiveCloudAuthToken ? mod.getActiveCloudAuthToken() : null;
        return { hasHelper: typeof mod.callSmartSaveDirect === 'function', cfg, hasTok: !!rawTok };
      })();
      return { forgedReady: true, saveRevision: st.saveRevision, sessionToken: st.sessionToken, forged, res };
    })()`);

    // Execute the forged smart_save_player call directly inside the browser using the authenticated transport!
    const attackRes = await tab.eval(`(async () => {
      const { getSmartSaveStatus } = await import('/js/core/smartSaveManager.js');
      const { buildSavePayload } = await import('/js/core/saveSystem.js');
      const { HybridSupabaseSaveAdapter } = await import('/js/services/supabaseCloud.js');
      const G = window.G;
      const st = getSmartSaveStatus();
      const forged = JSON.parse(JSON.stringify(buildSavePayload(G)));
      forged.soulIdx = 2;
      forged.classId = 'hoaphuonghoang';
      forged.P.soulIdx = 2;
      forged.P.classId = 'hoaphuonghoang';
      forged.slots[0].soulIdx = 2;
      forged.slots[0].classId = 'hoaphuonghoang';
      forged.slots[0].P.soulIdx = 2;
      forged.slots[0].P.classId = 'hoaphuonghoang';

      // Call Supabase RPC smart_save_player via fetch with active anon key & auth token stored in cloud module
      // Wait: trigger via saveExplicitAccountPayload which sends our forged payload directly to rpcTransport.smartSave!
      const { saveExplicitAccountPayload } = await import('/js/core/smartSaveManager.js');
      const rpcResult = await saveExplicitAccountPayload(G.user, forged, 'slot_switch');
      const reloaded = await HybridSupabaseSaveAdapter.loadGameState(G.user.id);
      return {
        rpcResult,
        dbSoulIdx: reloaded?.soulIdx,
        dbClassId: reloaded?.classId || reloaded?.slots?.[0]?.classId,
        dbGold: reloaded?.P?.gold,
      };
    })()`);
    assert.equal(attackRes.rpcResult?.ok, false, 'Server MUST reject forged class overwrite!');
    assert.equal(attackRes.rpcResult?.code, 'CLASS_IMMUTABLE_VIOLATION', `Expected CLASS_IMMUTABLE_VIOLATION, got ${JSON.stringify(attackRes.rpcResult)}`);
    assert.equal(attackRes.dbSoulIdx, 9, 'DB soulIdx MUST remain 9 (vandoc)!');
    assert.equal(attackRes.dbClassId, 'vandoc', 'DB classId MUST remain vandoc!');
    assert.equal(attackRes.dbGold, 3793, 'DB gold MUST remain 3793!');
    console.log(`[PASS] Step 4 (Server Migration 025 Class-Immutability Guard): forged vandoc->hoaphuonghoang BLOCKED with ${attackRes.rpcResult.code}!`);

    // ------------------------------------------------------------------------
    // STEP 5: 3 Consecutive Create-Delete Loops on Slot 2/3 & 3/3 + Full F5 Reload!
    // ------------------------------------------------------------------------
    const loopSouls = ['hoaphuonghoang', 'thatsatkiem', 'hanbang'];
    for (let round = 0; round < 3; round++) {
      const targetSlot = round === 1 ? 2 : 1; // test both Slot 2/3 (idx 1) and Slot 3/3 (idx 2)!
      const targetClass = loopSouls[round];
      const roundRes = await tab.eval(`(async () => {
        const { SOULS } = await import('/js/config/souls.js');
        const G = window.G;
        await G.openCharacterSlots();
        await new Promise((r) => setTimeout(r, 300));
        const createBtn = document.querySelector('button[data-create-slot="${targetSlot}"]');
        if (!createBtn) throw new Error('Create slot ${targetSlot} button missing in round ${round + 1}');
        createBtn.click();
        await new Promise((r) => setTimeout(r, 150));
        const sIdx = SOULS.findIndex((s) => s.id === ${JSON.stringify(targetClass)});
        document.querySelector('.class-card[data-soul="' + sIdx + '"]').click();
        await new Promise((r) => setTimeout(r, 100));
        document.querySelector('button[data-start="1"]').click();
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => setTimeout(r, 140));
          if (G.P && G.activeSlot === ${targetSlot} && G.sp?.id === ${JSON.stringify(targetClass)} && G.accountSlots?.[${targetSlot}]?.P) break;
        }
        await new Promise((r) => setTimeout(r, 420));
        const newSlotCompanions = (G.companions?.length || 0) + (G.retinue?.length || 0);

        // Now return to slots & delete the newly created slot
        await G.openCharacterSlots();
        await new Promise((r) => setTimeout(r, 300));
        document.querySelector('button[data-del-ask="${targetSlot}"]').click();
        await new Promise((r) => setTimeout(r, 100));
        document.querySelector('button[data-del-confirm="${targetSlot}"]').click();
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => setTimeout(r, 140));
          if (document.querySelector('button[data-create-slot="${targetSlot}"]')) break;
        }
        // Enter Slot 1/3
        document.querySelector('button[data-enter-slot="0"]').click();
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => setTimeout(r, 140));
          if (G.P && G.activeSlot === 0 && document.getElementById('ov')?.hidden) break;
        }
        return {
          round: ${round + 1},
          newSlotCompanions,
          classId: G.sp?.id,
          gold: G.P?.gold,
          skills6: (G.P?.equippedSkills || []).slice(0, 6),
        };
      })()`);
      assert.equal(roundRes.newSlotCompanions, 0, `Round ${round + 1}: new slot leaked companions!`);
      assert.equal(roundRes.classId, 'vandoc', `Round ${round + 1}: Slot 1 class changed!`);
      assert.equal(roundRes.gold, 3793, `Round ${round + 1}: gold changed (${roundRes.gold})!`);
      assert.deepEqual(roundRes.skills6, ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6']);
    }

    // Full F5 reload + re-login + verify Slot 1/3 100% intact!
    await tab.send('Page.reload', { ignoreCache: true });
    await waitUntil(tab, 'Boolean(window.G && document.getElementById("authUser"))', 15000, 'F5 login screen');
    const afterF5 = await tab.eval(`(async () => {
      document.getElementById('authUser').value = ${JSON.stringify(qaUser)};
      document.getElementById('authPass').value = ${JSON.stringify(qaPass)};
      document.querySelector('button[data-submit="login"]').click();
      for (let i = 0; i < 50; i++) {
        await new Promise((r) => setTimeout(r, 160));
        if (document.querySelector('button[data-enter-slot="0"]')) break;
      }
      document.querySelector('button[data-enter-slot="0"]').click();
      const G = window.G;
      for (let i = 0; i < 50; i++) {
        await new Promise((r) => setTimeout(r, 160));
        if (G.P && G.activeSlot === 0 && document.getElementById('ov')?.hidden) break;
      }
      await new Promise((r) => setTimeout(r, 350));
      return {
        classId: G.sp?.id,
        soulIdx: G.soulIdx,
        lv: G.P?.lv,
        gold: G.P?.gold,
        skills6: (G.P?.equippedSkills || []).slice(0, 6),
        msg: G.msg || '',
        hasRefundNotice: /trái phái|hoàn trả/i.test(String(G.msg || '')),
      };
    })()`);
    await tab.shot('mslot_03_slot1_after_3loops_and_f5.png');

    assert.equal(afterF5.classId, 'vandoc');
    assert.equal(afterF5.soulIdx, 9);
    assert.equal(afterF5.gold, 3793, `After 3 loops + F5, gold MUST be exact 3793, got ${afterF5.gold}`);
    assert.equal(afterF5.hasRefundNotice, false);
    assert.deepEqual(afterF5.skills6, ['vandoc_s1', 'vandoc_s2', 'vandoc_s3', 'vandoc_s4', 'vandoc_s5', 'vandoc_s6']);

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${JSON.stringify(tab.consoleErrors)}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${JSON.stringify(tab.pageErrors)}`);
    assert.equal(tab.badHttp.length, 0, `Bad HTTP: ${JSON.stringify(tab.badHttp)}`);

    console.log(`[PASS] Step 5 (3x Create-Delete Loops + F5 Reload): classId=vandoc, 6/6 skills intact, gold=3793 (0 xu drift), 0 console/page/HTTP errors!`);

    // Cleanup QA save cleanly
    if (createdAuth) {
      await tab.eval(`(async () => {
        const { clearSave } = await import('/js/core/saveSystem.js');
        if (window.G?.user?.id) await clearSave(window.G.user.id);
      })()`).catch(() => {});
    }
  } finally {
    try { tab?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  console.log('=== MULTI-SLOT ISOLATION & ANTI-CLASS-OVERWRITE / ANTI-DUPE E2E AUDIT ===');
  runUnitChecks();
  await runChromeE2E();
  console.log('ALL MULTI-SLOT ISOLATION & ZERO-DUPE TESTS PASSED 100%!');
})().catch((err) => {
  console.error('MULTI-SLOT ISOLATION AUDIT FAILED:', err);
  process.exit(1);
});
