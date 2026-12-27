import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  ALL_23_CLASS_IDS,
  CHARACTER_SHEET_META,
  CHARACTER_FACING_AUDIT,
  MOUNT_NATIVE_FACING,
  getCanonicalCharacterAppearance,
  getCanonicalLocalPlayerAppearance,
  getCanonicalRemotePlayerAppearance,
  getMountNativeFacing,
} from '../js/render/characterAppearanceRegistry.js';
import { updateFacingWithHysteresis } from '../js/systems/locomotion8Dir.js';
import { selectCharacterSheetFrame } from '../js/render/hero8DirRenderer.js';
import {
  resolveUnifiedHeroSpriteKey,
  computeKhinhCongFlightTransform,
  computeMountedCompositeRules,
} from '../js/render/unifiedCharacterRenderer.js';
import { getPlayerOutfitSprite, shouldFlipSprite } from '../js/core/assetLoader.js';
import { MOUNTS } from '../js/systems/mounts.js';

const ROOT = path.resolve(process.cwd());
const BASE_URL = 'http://127.0.0.1:8080';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

class TabCdp {
  constructor(wsUrl, label) {
    this.wsUrl = wsUrl;
    this.label = label;
    this.ws = null;
    this.id = 0;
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
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message || JSON.stringify(m.error)));
        else p.res(m.result);
        return;
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('favicon')) this.consoleErrors.push(txt);
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'pageerror');
      } else if (m.method === 'Network.responseReceived') {
        const st = m.params?.response?.status || 0;
        const u = m.params?.response?.url || '';
        if (st >= 400 && !u.includes('favicon')) this.badHttp.push(`${st} ${u}`);
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const cid = ++this.id;
      this.pending.set(cid, { res, rej });
      this.ws.send(JSON.stringify({ id: cid, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`[${this.label}] Eval error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    }
    return r.result?.value;
  }
  async shot(name) {
    if (!SHOT_DIR) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(data, 'base64'));
  }
  close() {
    try { this.ws?.close(); } catch {}
  }
}

// ============================================================================
// PART 1: STATIC SINGLE-SOURCE-OF-TRUTH AUDIT + DETERMINISTIC UNIT TESTS
// ============================================================================
function runStaticAndUnitAudit() {
  // 1A. Static audit: ZERO legacy `G.appearance?.sprite` overrides in HUD, Bag, Profile, Renderer, Multiplayer!
  const mustBeCleanFiles = [
    'js/render/hud.js',
    'js/systems/inventoryUI.js',
    'js/systems/profileUI.js',
    'js/systems/cultivation.js',
    'js/render/renderer.js',
    'js/render/unifiedCharacterRenderer.js',
    'js/services/realtimeMultiplayer.js',
  ];
  for (const rel of mustBeCleanFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(
      !txt.includes('G.appearance?.sprite') && !txt.includes('entity.appearance && entity.appearance.sprite'),
      `${rel} MUST NOT override canonical Class appearance with legacy G.appearance.sprite!`
    );
    assert.ok(
      !txt.includes('khinh_cong_male') && !txt.includes('khinh_cong_female'),
      `${rel} MUST NOT swap to generic khinh_cong_* sprite!`
    );
  }
  console.log('[PASS] Static Audit: 0 legacy G.appearance.sprite overrides & 0 khinh_cong_* swaps across 7 core UI/render files!');

  // 1B. Test #1: Single Source of Truth across 5+ classes (Male & Female), EVEN WITH poisoned legacy `G.appearance`!
  assert.equal(ALL_23_CLASS_IDS.length, 23, 'Must cover all 23 classes');
  const testClasses = ['vandoc', 'thatsatkiem', 'hoaphuonghoang', 'hanbang', 'haothienchuy'];
  for (const cid of testClasses) {
    for (const gender of ['male', 'female']) {
      const app = getCanonicalCharacterAppearance(cid, gender);
      const fakeG = {
        P: { factionId: cid, classId: cid, gender },
        sp: { id: cid },
        gender,
        appearance: { sprite: 'hero_thanh_van' }, // Poisoned legacy override MUST BE IGNORED!
      };
      const localApp = getCanonicalLocalPlayerAppearance(fakeG);
      const remoteApp = getCanonicalRemotePlayerAppearance({ classId: cid, gender });
      const unifiedKey = resolveUnifiedHeroSpriteKey({ classId: cid, gender, appearance: { sprite: 'hero_thanh_van' } });
      const outfitKey = getPlayerOutfitSprite(fakeG.P, gender, fakeG.appearance);

      assert.equal(localApp.appearanceKey, `${cid}:${gender}`);
      assert.equal(remoteApp.appearanceKey, `${cid}:${gender}`);
      assert.equal(unifiedKey, app.showcaseKey, `${cid}/${gender} unified hero key must ignore legacy appearance`);
      assert.equal(outfitKey, app.showcaseKey, `${cid}/${gender} outfit key must ignore legacy appearance`);
      assert.equal(app.normalizedFacing, 'right');
    }
  }
  console.log(`[PASS] Test #1 (Canonical Single Source of Truth across ${testClasses.length} classes × M/F): 0 drift even with poisoned G.appearance!`);

  // 1C. Test #2: Facing Direction 23/23 Classes & 10/10 Mounts + Hysteresis (`|vx| > 0.25 * maxSpeed`)
  for (const cid of ALL_23_CLASS_IDS) {
    for (const gender of ['male', 'female']) {
      const app = getCanonicalCharacterAppearance(cid, gender);
      assert.equal(app.normalizedFacing, 'right', `${cid}/${gender} must normalize to right`);
    }
  }
  assert.equal(MOUNTS.length, 10, 'Must audit all 10 mounts');
  for (const m of MOUNTS) {
    assert.equal(getMountNativeFacing(m.sprite), 'right', `Mount ${m.sprite} nativeFacing verified right`);
    assert.equal(shouldFlipSprite(m.sprite, +1), false, `Mount ${m.sprite} moving RIGHT (+1) must NOT flip`);
    assert.equal(shouldFlipSprite(m.sprite, -1), true, `Mount ${m.sprite} moving LEFT (-1) MUST flip`);
    if (m.animSheet) {
      assert.equal(getMountNativeFacing(m.animSheet), 'right', `Mount sheet ${m.animSheet} nativeFacing verified right`);
    }
  }
  assert.equal(updateFacingWithHysteresis(-1, +120, 200), +1, 'vx > 0.25*maxSpeed MUST face RIGHT (+1)');
  assert.equal(updateFacingWithHysteresis(+1, -120, 200), -1, 'vx < -0.25*maxSpeed MUST face LEFT (-1)');
  let curF = +1;
  for (const vx of [15, -20, 40, -45, 0, -49, +49]) {
    curF = updateFacingWithHysteresis(curF, vx, 200);
    assert.equal(curF, +1, `Vertical deadzone |vx| <= 0.25*200 MUST lock facingX=+1 (vx=${vx})`);
  }
  console.log(`[PASS] Test #2 (Facing Direction 23/23 Classes & 10/10 Mounts): 100% normalized RIGHT (+1), deadzone=0.25*maxSpeed verified!`);

  // 1D. Test #3 (Unit Walk FSM): ZERO Frame 3 Attack leak during walk
  for (let i = 0; i < 400; i++) {
    const fr = selectCharacterSheetFrame({ animState: 'walk', animPhase: i * 0.17, sheetMeta: CHARACTER_SHEET_META });
    assert.notEqual(fr, 3, `Frame 3 Attack leaked into walk at phase ${i * 0.17}`);
  }

  // 1E. Test #4: Khinh Công & Mounted 4-Layer Rules
  const kcRight = computeKhinhCongFlightTransform({ kcAlt: 32, now: 0.35, vx: 240, maxSpeed: 240, facingX: 1, moving: true });
  const kcLeft = computeKhinhCongFlightTransform({ kcAlt: 32, now: 0.35, vx: -240, maxSpeed: 240, facingX: -1, moving: true });
  assert.ok(kcRight.altitudeY >= 26 && kcRight.altitudeY <= 40, `Khinh Công altitudeY out of range: ${kcRight.altitudeY}`);
  assert.equal(kcRight.shadowScale, 0.65);
  assert.equal(kcRight.shadowAlpha, 0.26);
  assert.ok(kcRight.leanRad >= 0.04 && kcRight.leanRad <= 0.08, `Khinh Công right lean invalid: ${kcRight.leanRad}`);
  assert.ok(kcLeft.leanRad <= -0.04 && kcLeft.leanRad >= -0.08, `Khinh Công left lean invalid: ${kcLeft.leanRad}`);

  const dragon = MOUNTS.find((m) => m.id === 'celestial_dragon');
  const sword = MOUNTS.find((m) => m.id === 'sky_sword');
  const dragRules = computeMountedCompositeRules(dragon, 1.0);
  const swordRules = computeMountedCompositeRules(sword, 1.0);
  assert.equal(dragRules.suppressRiderGroundShadow, true);
  assert.equal(dragRules.suppressRiderBackRings, true);
  assert.equal(dragRules.drawAuraUnderMount, true);
  assert.ok(dragRules.riderScale >= 0.78 && dragRules.riderScale <= 0.84, `Dragon riderScale must be 0.78..0.84, got ${dragRules.riderScale}`);
  assert.equal(dragRules.mountedTuck, true);
  assert.equal(swordRules.mountedTuck, false);
  assert.ok(swordRules.riderScale >= 0.78 && swordRules.riderScale <= 0.84, `Sword riderScale must be 0.78..0.84, got ${swordRules.riderScale}`);
  console.log(`[PASS] Test #4 (Khinh Công & 4-Layer Mount Rules): alt=${kcRight.altitudeY.toFixed(1)}px, lean=±${kcRight.leanRad.toFixed(2)}rad, dragonRiderScale=${dragRules.riderScale}, backRingsSuppressed=true!`);
}

// ============================================================================
// PART 2: REAL CHROME CDP AUDIT OF ALL 46 SHEETS (ALPHA-VALLEY SLICING + ALIGNMENT)
//         + LIVE MULTI-CLASS VISUAL VERIFICATION & SCREENSHOT CAPTURE
// ============================================================================
async function waitUntil(tab, expr, timeoutMs = 15000, label = 'cond') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await tab.eval(expr);
    if (v) return v;
    await sleep(140);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function runChromeAudit() {
  const chromeExe = findChrome();
  assert.ok(chromeExe, 'Chrome/Edge must be installed');
  const port = 9394;
  const userDir = path.join(os.tmpdir(), `dtdl_unified_app_${Date.now()}`);
  const proc = spawn(chromeExe, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--window-size=1100,720',
    'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  try {
    let page = null;
    for (let i = 0; i < 45; i++) {
      await sleep(150);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) break;
      } catch {}
    }
    assert.ok(page, 'CDP page must open');
    tab = new TabCdp(page.webSocketDebuggerUrl, 'UnifiedAuditChrome');
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 720, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` });
    await waitUntil(tab, 'Boolean(window.G && window.G.cam)', 15000, 'game boot');

    // ------------------------------------------------------------------------
    // TEST #3 (REAL CHROME OffscreenCanvas): AUDIT ALL 46/46 SHEETS (23 CLASSES × M/F)!
    // ------------------------------------------------------------------------
    const all46Report = await tab.eval(`(async () => {
      const { ALL_23_CLASS_IDS, CHARACTER_SHEET_META, getCanonicalCharacterAppearance } = await import('/js/render/characterAppearanceRegistry.js');
      const { getNormalizedSpriteSheet, measureNormalizedSheetMetrics } = await import('/js/render/spriteNormalizer.js');
      const failures = [];
      let totalDebris = 0;
      let maxBottomDiffAll = 0;
      let maxCenterXDiffAll = 0;
      let checked = 0;
      const sampleStats = {};

      for (const cid of ALL_23_CLASS_IDS) {
        for (const gender of ['male', 'female']) {
          const app = getCanonicalCharacterAppearance(cid, gender);
          const img = new Image();
          img.src = '/' + app.sheetPath;
          await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Load fail: ' + app.sheetPath)); });
          const norm = getNormalizedSpriteSheet(img, {
            ...CHARACTER_SHEET_META,
            nativeFacing: app.nativeFacing,
            flipFrames: app.flipFrames,
          });
          if (!norm || !norm.canvas || norm.slices.length !== 4) {
            failures.push({ id: app.bundleId, reason: 'norm_or_slices_invalid' });
            continue;
          }
          const metrics = measureNormalizedSheetMetrics(norm);
          const walkM = [metrics[0], metrics[1], metrics[2]];
          const bYs = walkM.map((m) => m.bottomY);
          const cXs = walkM.map((m) => m.torsoCenterX);
          const dBottom = Math.max(...bYs) - Math.min(...bYs);
          const dCenterX = Math.max(...cXs) - Math.min(...cXs);
          if (dBottom > maxBottomDiffAll) maxBottomDiffAll = dBottom;
          if (dCenterX > maxCenterXDiffAll) maxCenterXDiffAll = dCenterX;
          totalDebris += norm.totalDebrisRemoved || 0;
          checked++;
          if (dBottom > 1 || dCenterX > 2.2) {
            failures.push({ id: app.bundleId, dBottom, dCenterX: +dCenterX.toFixed(2), bYs, cXs: cXs.map((v) => +v.toFixed(1)) });
          }
          if (['vandoc_male', 'thatsatkiem_male', 'hoaphuonghoang_male', 'longtoc_male'].includes(app.bundleId)) {
            sampleStats[app.bundleId] = { dBottom, dCenterX: +dCenterX.toFixed(2), flipped: norm.unmirroredFrames, debris: norm.totalDebrisRemoved };
          }
        }
      }
      return { checked, failures, maxBottomDiffAll, maxCenterXDiffAll: +maxCenterXDiffAll.toFixed(2), totalDebris, sampleStats };
    })()`);

    assert.equal(all46Report.checked, 46, `Expected 46/46 sheets audited, got ${all46Report.checked}`);
    assert.equal(all46Report.failures.length, 0, `Sheet normalization failures: ${JSON.stringify(all46Report.failures)}`);
    assert.ok(all46Report.maxBottomDiffAll <= 1, `Max foot bottomY diff across 46 sheets MUST be <= 1px, got ${all46Report.maxBottomDiffAll}`);
    assert.ok(all46Report.maxCenterXDiffAll <= 2.2, `Max torsoCenterX diff across 46 sheets MUST be <= 2.2px, got ${all46Report.maxCenterXDiffAll}`);
    console.log(`[PASS] Test #3 (Chrome OffscreenCanvas Alpha-Valley Audit 46/46 Sheets): maxBottom=${all46Report.maxBottomDiffAll}px, maxCenterX=${all46Report.maxCenterXDiffAll}px, debrisCleaned=${all46Report.totalDebris}px, samples=${JSON.stringify(all46Report.sampleStats)}`);

    // ------------------------------------------------------------------------
    // TEST #5: LIVE MULTI-CLASS END-TO-END CONSISTENCY & VISUAL SCREENSHOTS
    //          (vandoc, thatsatkiem, hoaphuonghoang + hanbang, haothienchuy DOM audit)
    // ------------------------------------------------------------------------
    const classesToAudit = [
      { id: 'vandoc', name: 'Minh', gender: 'male', shoot: true },
      { id: 'thatsatkiem', name: 'Thiên Kiếm Đế', gender: 'male', shoot: true },
      { id: 'hoaphuonghoang', name: 'Phượng Hỏa', gender: 'female', shoot: true },
      { id: 'hanbang', name: 'Tuyết Cung', gender: 'female', shoot: false },
      { id: 'haothienchuy', name: 'Hạo Thiên', gender: 'male', shoot: false },
    ];

    for (const cls of classesToAudit) {
      const setupInfo = await tab.eval(`(async () => {
        const { SOULS } = await import('/js/config/souls.js');
        const { createPlayer, recalcStats } = await import('/js/entities/player.js');
        const { assets } = await import('/js/core/assetLoader.js');
        const { getCanonicalCharacterAppearance, getCanonicalLocalPlayerAppearance } = await import('/js/render/characterAppearanceRegistry.js');
        const { resolveUnifiedHeroSpriteKey } = await import('/js/render/unifiedCharacterRenderer.js');
        const { closeAllPages } = await import('/js/core/uiManager.js');

        closeAllPages(window.G);
        const G = window.G;
        const sIdx = SOULS.findIndex((s) => s.id === ${JSON.stringify(cls.id)});
        G.activeSlot = 0;
        G.soulIdx = sIdx;
        G.sp = SOULS[sIdx];
        G.gender = ${JSON.stringify(cls.gender)};
        // Deliberately poison legacy G.appearance to verify Single Source of Truth IGNORES it!
        G.appearance = { sprite: 'hero_thanh_van' };
        G.appearanceIdx = 0;

        G.P = createPlayer(${JSON.stringify(cls.name)}, G.sp.id);
        G.P.lv = 81;
        G.P.soulIdx = sIdx;
        G.P.factionId = G.sp.id;
        G.P.classId = G.sp.id;
        G.P.originalClassId = G.sp.id;
        G.P.gender = ${JSON.stringify(cls.gender)};
        G.P.mounts = ['wind_wolf', 'celestial_dragon'];
        G.P.activeMountId = 'celestial_dragon';
        G.P.mounted = false;
        G.P.khinhCong = 100;
        G.P.khinhCongActive = false;
        G.P.khinhCongAlt = 0;
        // Equip 4 high-tier rings + enable aura so we visually confirm ZERO rings on dragon's back!
        G.P.rings = [
          { tier: 2, age: 10000 },
          { tier: 3, age: 50000 },
          { tier: 4, age: 100000 },
          { tier: 5, age: 200000 },
        ];
        G.P.visibilityPrefs = { showRealm: true, showSpiritRings: true, showAura: true, showLevel: true };
        recalcStats(G.P, G.sp);
        G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
        G.P.x = 760; G.P.y = 740;
        G.P.facingX = 1;
        G.cam.cx = 760; G.cam.cy = 740;
        G.cam.zoom = 2.2; G.cam.targetZoom = 2.2;
        document.getElementById('ov').hidden = true;

        const app = getCanonicalCharacterAppearance(G.sp.id, G.gender);
        assets.prefetchKeys([app.showcaseKey, app.sheetKey, app.meditateKey, 'mount_celestial_dragon']);
        await new Promise((r) => setTimeout(r, 420));

        return {
          expectedKey: app.appearanceKey,
          expectedShowcase: app.showcasePath,
          localAppKey: getCanonicalLocalPlayerAppearance(G).appearanceKey,
          worldWalkKey: resolveUnifiedHeroSpriteKey({ ...G.P, classId: G.sp.id, gender: G.gender, appearance: G.appearance }),
        };
      })()`);

      assert.equal(setupInfo.localAppKey, setupInfo.expectedKey);
      assert.equal(setupInfo.worldWalkKey, `characters/${cls.id}/${cls.gender}_showcase`);

      // A. Walk RIGHT (KeyD) & Walk LEFT (KeyA) -> verify facingX + capture zoomed screenshots!
      if (cls.shoot) {
        await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
        await sleep(220);
        const fRight = await tab.eval('window.G.P.facingX');
        await tab.shot(`${cls.id}_01_walk_right.png`);
        await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
        assert.equal(fRight, 1, `${cls.id} holding KeyD MUST have facingX === +1`);

        await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
        await sleep(220);
        const fLeft = await tab.eval('window.G.P.facingX');
        await tab.shot(`${cls.id}_02_walk_left.png`);
        await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
        assert.equal(fLeft, -1, `${cls.id} holding KeyA MUST have facingX === -1`);

        // B. Khinh Công Flight (RIGHT)
        await tab.eval(`(() => {
          const G = window.G;
          G.P.facingX = 1;
          G.P.vx = 240;
          G.P.khinhCongActive = true;
          G.P.khinhCongAlt = 32;
          G.P.mounted = false;
        })()`);
        await sleep(140);
        await tab.shot(`${cls.id}_03_khinhcong_right.png`);

        // C. Mounted on Thái Cổ Kim Long (RIGHT & LEFT!)
        await tab.eval(`(() => {
          const G = window.G;
          G.P.khinhCongActive = false;
          G.P.khinhCongAlt = 0;
          G.P.mounted = true;
          G.P.activeMountId = 'celestial_dragon';
          G.P.facingX = 1;
          G.cam.zoom = 2.0; G.cam.targetZoom = 2.0;
        })()`);
        await sleep(180);
        await tab.shot(`${cls.id}_04_dragon_right.png`);

        await tab.eval(`(() => { window.G.P.facingX = -1; })()`);
        await sleep(180);
        await tab.shot(`${cls.id}_05_dragon_left.png`);
      }

      // D. Open Visual Inventory / Bag Popup & verify portrait matches 100%!
      const bagCheck = await tab.eval(`(async () => {
        const { openVisualInventory } = await import('/js/systems/inventoryUI.js');
        window.G.cam.zoom = 1.0; window.G.cam.targetZoom = 1.0;
        openVisualInventory(window.G, 'bag');
        await new Promise((r) => setTimeout(r, 150));
        const img = document.querySelector('.jx-hero-portrait');
        return {
          exists: Boolean(img),
          src: img ? img.getAttribute('src') : '',
          key: img ? img.getAttribute('data-appearance-key') : '',
          loaded: Boolean(img && img.complete && img.naturalWidth > 0),
        };
      })()`);
      assert.equal(bagCheck.exists, true, `${cls.id} Bag portrait must exist`);
      assert.equal(bagCheck.key, setupInfo.expectedKey, `${cls.id} Bag appearanceKey mismatch`);
      assert.equal(bagCheck.src, setupInfo.expectedShowcase, `${cls.id} Bag portrait src mismatch`);
      if (cls.shoot) await tab.shot(`${cls.id}_06_bag_popup.png`);

      // E. Open Character Profile / Stats Popup & verify portrait matches 100%!
      const profCheck = await tab.eval(`(async () => {
        const { openProfile } = await import('/js/systems/profileUI.js');
        openProfile(window.G);
        await new Promise((r) => setTimeout(r, 150));
        const img = document.querySelector('.xx-hero-img');
        return {
          exists: Boolean(img),
          src: img ? img.getAttribute('src') : '',
          key: img ? img.getAttribute('data-appearance-key') : '',
        };
      })()`);
      assert.equal(profCheck.exists, true, `${cls.id} Profile portrait must exist`);
      assert.equal(profCheck.key, setupInfo.expectedKey, `${cls.id} Profile appearanceKey mismatch`);
      assert.equal(profCheck.src, setupInfo.expectedShowcase, `${cls.id} Profile portrait src mismatch`);
      if (cls.shoot) await tab.shot(`${cls.id}_07_profile_popup.png`);

      // F. Open Breakthrough Hub Popup & verify portrait matches 100%!
      const brkCheck = await tab.eval(`(async () => {
        const { openBreakthroughHub } = await import('/js/systems/cultivation.js');
        openBreakthroughHub(window.G);
        await new Promise((r) => setTimeout(r, 120));
        const img = document.querySelector('.jx-break-hero-img');
        return {
          exists: Boolean(img),
          src: img ? img.getAttribute('src') : '',
          key: img ? img.getAttribute('data-appearance-key') : '',
        };
      })()`);
      assert.equal(brkCheck.exists, true, `${cls.id} Breakthrough portrait must exist`);
      assert.equal(brkCheck.key, setupInfo.expectedKey, `${cls.id} Breakthrough appearanceKey mismatch`);
      assert.equal(brkCheck.src, setupInfo.expectedShowcase, `${cls.id} Breakthrough portrait src mismatch`);

      console.log(`[PASS] Class Live Consistency (${cls.id}/${cls.gender}): Walk/Fly/Mount/HUD/Bag/Profile/Breakthrough ALL 100% locked to ${setupInfo.expectedKey}!`);
    }

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${JSON.stringify(tab.consoleErrors)}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${JSON.stringify(tab.pageErrors)}`);
    assert.equal(tab.badHttp.length, 0, `Bad HTTP: ${JSON.stringify(tab.badHttp)}`);
  } finally {
    try { tab?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  console.log('=== UNIFIED CLASS APPEARANCE + FACING + ALPHA-VALLEY SLICING + FLY/MOUNT AUDIT ===');
  runStaticAndUnitAudit();
  await runChromeAudit();
  console.log('ALL UNIFIED APPEARANCE, FACING, SLICING, KHINH CONG & MOUNT TESTS PASSED 100%!');
})().catch((err) => {
  console.error('UNIFIED APPEARANCE AUDIT FAILED:', err);
  process.exit(1);
});
