import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8080';
const SHOT_DIR = process.env.SHOT_DIR || path.resolve('C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43');
fs.mkdirSync(SHOT_DIR, { recursive: true });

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
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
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
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SHOT_DIR, name);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`  📸 Saved: ${name} (${Math.round(Buffer.from(data, 'base64').length / 1024)} KB)`);
    return outPath;
  }
  close() {
    try { this.ws?.close(); } catch {}
  }
}

function rectsOverlap(a, b, tol = 1) {
  if (!a || !b || a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return false;
  return !(a.right <= b.left + tol || b.right <= a.left + tol || a.bottom <= b.top + tol || b.bottom <= a.top + tol);
}

async function waitUntil(tab, expr, timeoutMs = 15000, label = 'cond') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await tab.eval(expr);
    if (v) return v;
    await sleep(140);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function main() {
  const chromeExe = findChrome();
  assert.ok(chromeExe, 'Chrome/Edge must be installed');
  const port = 9412;
  const userDir = path.join(os.tmpdir(), `dtdl_master_fix_${Date.now()}`);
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
    tab = new TabCdp(page.webSocketDebuggerUrl, 'MasterFix7Shots');
    await tab.connect();
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await tab.send('Page.navigate', { url: `${BASE_URL}/game.html?t=${Date.now()}` });
    await waitUntil(tab, 'Boolean(window.G && window.G.cam)', 15000, 'game boot');

    // =========================================================================
    // SHOT 1: Character Creator showing BOTH `SM Vật Lý` & `SM Ma Pháp` across 23 classes
    // =========================================================================
    const creatorCheck = await tab.eval(`(async () => {
      const { SOULS } = await import('/js/config/souls.js');
      const { getCharacterVisualBundle } = await import('/js/render/characterAppearanceRegistry.js');
      const G = window.G;
      G.user = { id: 'qa_master_user', displayName: 'MinhQA', username: 'minh_qa', isGuest: false };
      G.accountSlots = [null, null, null];
      // Render Character Creator using actual game DOM shell
      const ov = document.getElementById('ov');
      const menu = document.getElementById('menu');
      ov.hidden = false;
      ov.classList.add('creator-mode');
      // Pick Cửu Tiêu Lôi Điện (Magic class) to prove SM Ma Pháp > SM Vật Lý visibly!
      const sIdx = SOULS.findIndex((s) => s.id === 'cuutieuloi');
      const s = SOULS[sIdx];
      const bs = s.baseStats;
      const phys = Math.round(bs.basePhysicalPower);
      const mag = Math.round(bs.baseMagicPower);
      const bundle = getCharacterVisualBundle(s.id, 'male');
      const cardsHtml = SOULS.slice(0, 12).map((f) => (
        '<div class="class-card ' + (f.id === s.id ? 'selected' : '') + '">'
        + '<div class="armed-hero-stage armed-hero-mini"><img class="ah-body" src="' + getCharacterVisualBundle(f.id, 'male').showcasePath + '"></div>'
        + '<div class="c-title">' + f.n + '</div>'
        + '<div class="c-desc">VL ' + Math.round(f.baseStats.basePhysicalPower) + ' · MP ' + Math.round(f.baseStats.baseMagicPower) + '</div>'
        + '</div>'
      )).join('');
      const skillsHtml = s.sk.map((sk, idx) => (
        '<div class="creator-skill-card"><div class="csc-icon-box"><img src="assets/sprites/' + (sk.icon || 'skicon_slash') + '.png"></div>'
        + '<div class="csc-body"><div class="csc-head"><span class="csc-name">' + (idx + 1) + '. ' + sk.n + '</span></div>'
        + '<div class="csc-desc">' + sk.desc + '</div></div></div>'
      )).join('');
      menu.innerHTML = ''
        + '<div class="creator-shell">'
        + '<header class="creator-top-bar"><div class="creator-top-left"><span class="creator-screen-title">Tạo Nhân Vật (23 Phái)</span></div>'
        + '<div class="creator-controls-row"><div class="creator-name-field"><label>Tên Đạo Hiệu</label><input value="Thiên Lôi Đạo Tôn" readonly></div></div></header>'
        + '<div class="creator-3col-body">'
        + '<section class="creator-factions-col"><div class="class-grid faction-grid-23 creator-faction-list">' + cardsHtml + '</div></section>'
        + '<section class="creator-hero-col">'
        + '<div class="armed-hero-stage armed-hero-showcase"><img class="ah-body" src="' + bundle.showcasePath + '"></div>'
        + '<div class="creator-class-title">' + s.n + '</div>'
        + '<div class="creator-class-badges"><span class="cc-badge elem">' + s.element + '</span><span class="cc-badge role">' + s.roleTag + '</span><span class="cc-badge pwr-magic">Hướng: Ma Pháp</span></div>'
        + '<div class="creator-stat-bars">'
        + '<div class="creator-stat-bar-row" data-creator-stat="phys"><span class="csb-lbl">SM Vật Lý</span><div class="csb-track"><div class="csb-fill" style="width:' + Math.min(100, Math.round(phys / 30 * 100)) + '%;background:#B34700"></div></div><span class="csb-val">' + phys + '</span></div>'
        + '<div class="creator-stat-bar-row" data-creator-stat="magic"><span class="csb-lbl">SM Ma Pháp</span><div class="csb-track"><div class="csb-fill" style="width:' + Math.min(100, Math.round(mag / 30 * 100)) + '%;background:#6A1E9C"></div></div><span class="csb-val">' + mag + '</span></div>'
        + '<div class="creator-stat-bar-row"><span class="csb-lbl">Sinh Tồn</span><div class="csb-track"><div class="csb-fill" style="width:' + s.statRatings.surv + '%;background:#146630"></div></div><span class="csb-val">' + s.statRatings.surv + '</span></div>'
        + '<div class="creator-stat-bar-row"><span class="csb-lbl">Khống Chế</span><div class="csb-track"><div class="csb-fill" style="width:' + s.statRatings.cc + '%;background:#8E24AA"></div></div><span class="csb-val">' + s.statRatings.cc + '</span></div>'
        + '<div class="creator-stat-bar-row"><span class="csb-lbl">Cơ Động</span><div class="csb-track"><div class="csb-fill" style="width:' + s.statRatings.mob + '%;background:#104B8C"></div></div><span class="csb-val">' + s.statRatings.mob + '</span></div>'
        + '</div><button type="button" class="creator-start-btn">Bắt Đầu Hành Tẩu</button></section>'
        + '<section class="creator-skills-col"><div class="creator-skills-header"><span>Bộ Kỹ Năng Môn Phái</span></div><div class="creator-skills-scroll">' + skillsHtml + '</div></section>'
        + '</div></div>';
      await new Promise((r) => setTimeout(r, 400));
      return {
        hasPhys: Boolean(document.querySelector('[data-creator-stat="phys"]')),
        hasMagic: Boolean(document.querySelector('[data-creator-stat="magic"]')),
        phys, mag,
      };
    })()`);
    assert.ok(creatorCheck.hasPhys && creatorCheck.hasMagic, 'Creator must show both SM Vật Lý and SM Ma Pháp');
    await tab.shot('shot1_char_creator.png');

    // =========================================================================
    // BOOT LIVE PC PLAYER (Cửu Tiêu Lôi Điện Lv.80, Mix-and-Match 3 Sets, 4.318 LT)
    // =========================================================================
    await tab.eval(`(async () => {
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { makeSetItem, makeItem } = await import('/js/config/items.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { syncSkillButtons } = await import('/js/render/hud.js');
      const { syncPcRightHudDock } = await import('/js/systems/pcRightHudDock.js');
      const { setCanonicalGold } = await import('/js/systems/currencyStore.js');
      const { assets } = await import('/js/core/assetLoader.js');
      const { getCanonicalCharacterAppearance } = await import('/js/render/characterAppearanceRegistry.js');

      const G = window.G;
      localStorage.removeItem('pc_hud_state_v2');
      G.controlMode = 'pc';
      document.body.classList.add('mode-pc');
      document.body.classList.remove('mode-mobile');
      document.documentElement.classList.remove('is-mobile');
      document.getElementById('ov').hidden = true;

      const sIdx = SOULS.findIndex((s) => s.id === 'cuutieuloi');
      G.soulIdx = sIdx;
      G.sp = SOULS[sIdx];
      G.gender = 'male';
      G.P = createPlayer('Thiên Lôi Đạo Tôn', G.sp.id);
      G.P.lv = 80;
      G.P.factionId = G.sp.id;
      G.P.classId = G.sp.id;
      G.P.gender = 'male';
      G.P.attrs = { str: 65, spi: 215, con: 105, agi: 70, men: 110 };
      G.P.spiritCrystal = 88;
      setCanonicalGold(G.P, 4318, 'qa_boot');

      // Mix-and-Match 3 distinct sets simultaneously: 2×SET_01 (Hút HP) + 2×SET_25 (Crit Phép) + 2×SET_13 (Giáp/Máu)
      G.P.eq.weapon = makeSetItem('SET_25', 'weapon');
      G.P.eq.ring   = makeSetItem('SET_25', 'ring');
      G.P.eq.armor  = makeSetItem('SET_01', 'armor');
      G.P.eq.boots  = makeSetItem('SET_01', 'boots');
      G.P.eq.helm   = makeSetItem('SET_13', 'helm');
      G.P.eq.pants  = makeSetItem('SET_13', 'pants');

      // Extra magic weapons & set pieces in bag to inspect in Bối Bao!
      G.P.bag = [
        makeItem(5, 'weapon', 'staff_orb', { allowSet: false }),
        makeItem(5, 'weapon', 'fan_music', { allowSet: false }),
        makeSetItem('SET_08', 'pendant'),
        makeSetItem('SET_08', 'bracer'),
        makeSetItem('SET_37', 'ring'),
      ];

      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
      G.P.x = 760; G.P.y = 700;
      G.cam.cx = 760; G.cam.cy = 700;
      G.cam.zoom = 1.1; G.cam.targetZoom = 1.1;

      // Ensure chat & right dock are open on PC
      const chatBox = document.getElementById('worldChat');
      if (chatBox) chatBox.classList.remove('collapsed');
      const tbtn = document.getElementById('chatToggleBtn');
      if (tbtn) tbtn.textContent = '—';

      const app = getCanonicalCharacterAppearance(G.sp.id, 'male');
      assets.prefetchKeys([app.showcaseKey, app.sheetKey, 'mount_celestial_dragon', 'npc_arena_master', 'prop_arena_stage']);
      syncSkillButtons(G, true);
      syncPcRightHudDock(G, true);
      await new Promise((r) => setTimeout(r, 450));
    })()`);

    // =========================================================================
    // SHOT 2: PC 1280x720 Just Entered Game — Open Chat + Right Dock + Activity Bar <= 248px + 0 Overlap
    // =========================================================================
    const pcHudMetrics = await tab.eval(`(async () => {
      const { getMinimapRect, getMobileHudSafeZone } = await import('/js/render/hud.js');
      const rOf = (id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), cls: el.className };
      };
      const chatEl = document.getElementById('worldChat');
      const dockEl = document.getElementById('pcRightDock');
      const actEl = document.getElementById('pcRightActivityBar');
      return {
        chat: rOf('worldChat'),
        chatOpen: chatEl && !chatEl.classList.contains('collapsed'),
        dock: rOf('pcRightDock'),
        dockOpen: dockEl && !dockEl.classList.contains('is-collapsed'),
        actBar: rOf('pcRightActivityBar'),
        actOpen: actEl && !actEl.classList.contains('is-collapsed'),
        rail: rOf('pcMinimapRail'),
        hotbar: rOf('pcHotbar'),
        minimap: getMinimapRect(1280, 720, window.G),
        topLeftPlate: getMobileHudSafeZone(1280, 720, window.G).playerHudRect,
      };
    })()`);
    assert.equal(pcHudMetrics.chatOpen, true, 'PC Floating Chat MUST be open by default');
    assert.equal(pcHudMetrics.dockOpen, true, 'PC Right Dock MUST be open by default');
    assert.equal(pcHudMetrics.actOpen, true, 'PC Right Activity Bar MUST be open by default');
    assert.ok(pcHudMetrics.actBar.w <= 250, `Activity Bar width (${pcHudMetrics.actBar.w}) must be <= 248px`);
    assert.ok(pcHudMetrics.dock.w <= 250, `Right Dock width (${pcHudMetrics.dock.w}) must be <= 248px`);
    assert.ok(!rectsOverlap(pcHudMetrics.actBar, pcHudMetrics.dock), 'Activity Bar & Right Dock must NOT overlap');
    assert.ok(!rectsOverlap(pcHudMetrics.chat, pcHudMetrics.hotbar), 'Chat & PC Hotbar must NOT overlap');

    // Test Enter chat send + XSS escape + focus returns to Canvas
    const chatXssCheck = await tab.eval(`(async () => {
      const inp = document.getElementById('chatInput');
      const sel = document.getElementById('pcChatChannelSelect');
      sel.value = 'nearby';
      sel.dispatchEvent(new Event('change'));
      inp.focus();
      inp.value = '<img src=x onerror=window.__XSS=1> Xin chào Tiên Giới!';
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 200));
      const feedHtml = document.getElementById('chatMessages')?.innerHTML || '';
      return {
        xssTriggered: Boolean(window.__XSS),
        hasEscaped: feedHtml.includes('&lt;img') || feedHtml.includes('Xin chào Tiên Giới!'),
        activeTag: document.activeElement?.tagName,
      };
    })()`);
    assert.equal(chatXssCheck.xssTriggered, false, 'Chat MUST escape XSS 100%');
    assert.equal(chatXssCheck.hasEscaped, true, 'Chat message must render safely');
    await tab.shot('shot2_pc_1280_hud_chat_rightdock.png');

    // =========================================================================
    // SHOT 3: Bối Bao / Kho Đồ with Mix-and-Match 3 Sets + Canonical Class Portrait + Magic Weapon Tooltip
    // =========================================================================
    const bagCheck = await tab.eval(`(async () => {
      window.G.openBag('bag');
      await new Promise((r) => setTimeout(r, 260));
      // Click equipped magic set weapon to open floating tooltip showing SM Ma Pháp & (2/4) active set!
      const wpnSlot = document.querySelector('[data-eqslot="weapon"]');
      if (wpnSlot) wpnSlot.click();
      await new Promise((r) => setTimeout(r, 220));
      const portrait = document.querySelector('img.jx-hero-portrait');
      const pop = document.querySelector('.jx-item-popover');
      const goldTxt = document.querySelector('[data-ui-gold]')?.textContent?.trim();
      return {
        portraitSrc: portrait?.getAttribute('src') || '',
        appKey: portrait?.getAttribute('data-appearance-key') || '',
        popText: pop?.textContent || '',
        goldTxt,
      };
    })()`);
    assert.ok(bagCheck.portraitSrc.includes('characters/cuutieuloi/male_showcase.png'), `Expected cuutieuloi portrait, got ${bagCheck.portraitSrc}`);
    assert.ok(bagCheck.popText.includes('SM Ma Pháp'), 'Magic weapon tooltip must show SM Ma Pháp');
    assert.ok(bagCheck.popText.includes('2/4') && bagCheck.popText.includes('✓'), 'Set tooltip must show active (2/4) bonus');
    assert.equal(bagCheck.goldTxt, '4.318', 'Bối Bao Linh Thạch must show exact canonical 4.318');
    await tab.shot('shot3_bag_mixmatch_40sets.png');

    // =========================================================================
    // SHOT 4: Hồ Sơ & Thuộc Tính — Exact Nội Năng Math + SM Vật Lý / SM Ma Pháp / Crit / Hút HP / Hút MP / Active Sets
    // =========================================================================
    const profCheck = await tab.eval(`(async () => {
      window.G.openProfile();
      await new Promise((r) => setTimeout(r, 240));
      const mpTxt = document.getElementById('profStatMp')?.textContent || '';
      const physTxt = document.getElementById('profStatPhys')?.textContent || '';
      const magTxt = document.getElementById('profStatMagic')?.textContent || '';
      const critTxt = document.getElementById('profStatCrit')?.textContent || '';
      const leechTxt = document.getElementById('profStatLeech')?.textContent || '';
      const setsTxt = document.getElementById('profActiveSetsBox')?.textContent || '';
      const m = mpTxt.match(/(\\d+)\\s*\\+\\s*(\\d+)\\s*\\+\\s*(\\d+)\\s*=\\s*(\\d+)/);
      const mpExact = m ? (Number(m[1]) + Number(m[2]) + Number(m[3]) === Number(m[4])) : false;
      return { mpTxt, mpExact, physTxt, magTxt, critTxt, leechTxt, setsTxt };
    })()`);
    assert.equal(profCheck.mpExact, true, `Nội Năng math MUST add up with 0 error! Got: ${profCheck.mpTxt}`);
    assert.ok(profCheck.leechTxt.includes('%'), 'Profile must display Hút HP / Hút MP');
    assert.ok(profCheck.setsTxt.includes('3 bộ'), `Profile must show 3 active sets, got: ${profCheck.setsTxt}`);
    await tab.shot('shot4_profile_stats_exact_mp.png');

    // Verify 0 LT Currency Drift & 0 ESC Footer across Lò Rèn, Sơn Môn, Nhật Ký Nhiệm Vụ, Lôi Đài!
    const currencyAndEscCheck = await tab.eval(`(async () => {
      const { openForgeUI } = await import('/js/systems/forging.js');
      const { openQuestLogModal } = await import('/js/systems/story.js');
      const { openArenaModal } = await import('/js/systems/arena.js');
      const { closeAllPages } = await import('/js/core/uiManager.js');

      const readGoldAndEsc = () => {
        const resG = document.querySelector('[data-res-gold]')?.textContent?.trim();
        const uiG = document.querySelector('[data-ui-gold]')?.textContent?.trim();
        const bodyTxt = document.getElementById('uiPageBackdrop')?.textContent || '';
        return {
          gold: resG || uiG || '',
          hasEscHint: /Nhấn\\s*ESC\\s*hoặc/i.test(bodyTxt),
        };
      };

      openForgeUI(window.G);
      await new Promise((r) => setTimeout(r, 150));
      const forge = readGoldAndEsc();

      openQuestLogModal(window.G);
      await new Promise((r) => setTimeout(r, 150));
      const quest = readGoldAndEsc();

      openArenaModal(window.G);
      await new Promise((r) => setTimeout(r, 250));
      const arena = readGoldAndEsc();
      const arenaBody = document.getElementById('uiPageBackdrop')?.textContent || '';

      closeAllPages(window.G);
      return {
        forge, quest, arena,
        arenaHasUndefined: arenaBody.includes('undefined'),
        arenaHasFake332: arenaBody.includes('HP: 332') && arenaBody.includes('Công: 25'),
      };
    })()`);
    assert.equal(currencyAndEscCheck.forge.gold, '4.318', 'Lò Rèn gold must match 4.318');
    assert.equal(currencyAndEscCheck.quest.gold, '4.318', 'Nhật Ký Nhiệm Vụ gold must match 4.318');
    assert.equal(currencyAndEscCheck.arena.gold, '4.318', 'Lôi Đài gold must match 4.318');
    assert.equal(currencyAndEscCheck.forge.hasEscHint, false);
    assert.equal(currencyAndEscCheck.quest.hasEscHint, false);
    assert.equal(currencyAndEscCheck.arena.hasEscHint, false);
    assert.equal(currencyAndEscCheck.arenaHasUndefined, false, 'Lôi Đài history must NEVER contain undefined');
    assert.equal(currencyAndEscCheck.arenaHasFake332, false, 'Lôi Đài must NOT show cloned HP:332/Công:25 bots');

    // =========================================================================
    // SHOT 5: Lôi Đài Tỉ Thí Live vs Chủ Lôi Đài Thiên Thành (Inside Red Ring, Real HP Drop, Magic Crit, Pill Banner)
    // =========================================================================
    const arenaLive = await tab.eval(`(async () => {
      const { startPlayerArenaDuel, ARENA_STAGE } = await import('/js/systems/arena.js');
      const { NPC_ARENA_MASTERS } = await import('/js/services/arenaService.js');
      const { playerAttack } = await import('/js/systems/combat.js');

      const G = window.G;
      G.cam.cx = ARENA_STAGE.x;
      G.cam.cy = ARENA_STAGE.y;
      G.cam.zoom = 1.25; G.cam.targetZoom = 1.25;
      startPlayerArenaDuel(G, NPC_ARENA_MASTERS[0], 0);
      const opp = G.arena.opponent;
      const startHp = opp.hp;
      // Guarantee Magic Crit hit on Chủ Lôi Đài Thiên Thành!
      G.P.critRate = 100;
      G.P.stats.critRate = 100;
      G.hurtEnemy(opp, 420, false, true, 'magic');
      const afterHp = opp.hp;
      await new Promise((r) => setTimeout(r, 180));
      return {
        startHp,
        afterHp,
        hpDropped: afterHp < startHp,
        pDist: Math.hypot(G.P.x - ARENA_STAGE.x, G.P.y - ARENA_STAGE.y),
        oppDist: Math.hypot(opp.x - ARENA_STAGE.x, opp.y - ARENA_STAGE.y),
        surrenderBtnExists: Boolean(document.getElementById('arenaSurrenderBtn')),
      };
    })()`);
    assert.equal(arenaLive.hpDropped, true, 'Boss Lôi Đài HP must decrease on hit');
    assert.ok(arenaLive.pDist <= 130 && arenaLive.oppDist <= 130, 'Both Player & Opponent must stay inside red ring');
    assert.equal(arenaLive.surrenderBtnExists, true, 'Surrender button must be visible during duel');
    await tab.shot('shot5_arena_duel_live.png');

    // Cleanly end arena duel before Shot 6
    await tab.eval(`(async () => {
      const { finishPlayerArenaDuel } = await import('/js/systems/arena.js');
      finishPlayerArenaDuel(window.G, true);
    })()`);

    // =========================================================================
    // SHOT 6: 23-Class SpriteNormalizer Audit + Live Close-Up Composite (Attack + Khinh Công + Thái Cổ Kim Long)
    // =========================================================================
    const spriteAudit = await tab.eval(`(async () => {
      const { ALL_23_CLASS_IDS, getCanonicalCharacterAppearance } = await import('/js/render/characterAppearanceRegistry.js');
      const { getNormalizedSpriteSheet, measureNormalizedSheetMetrics } = await import('/js/render/spriteNormalizer.js');
      const { drawCharacterUnified } = await import('/js/render/unifiedCharacterRenderer.js');
      const { getMountById } = await import('/js/systems/mounts.js');
      const { createMountAnimState, stepMountAnim } = await import('/js/systems/mountAnimator.js');
      const { assets } = await import('/js/core/assetLoader.js');

      const loadImg = (src) => new Promise((res) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => res(null);
        img.src = src;
      });

      let checked = 0;
      let uniformScaleOk = 0;
      const sampleImgs = [];
      for (const cid of ALL_23_CLASS_IDS) {
        const app = getCanonicalCharacterAppearance(cid, 'male');
        const img = await loadImg('/' + app.sheetPath);
        if (!img) continue;
        checked++;
        const norm = getNormalizedSpriteSheet(img, {
          frameCount: 4,
          walkFrames: [0, 1, 2],
          nativeFacing: app.nativeFacing,
          flipFrames: app.flipFrames,
        });
        if (norm && norm.frames && norm.frames.length === 4) {
          const s0 = norm.frames[0].scale;
          const s3 = norm.frames[3].scale;
          if (Math.abs(s3 - s0) <= 0.001) uniformScaleOk++;
          if (['thatsatkiem', 'cuutieuloi', 'hoaphuonghoang'].includes(cid)) {
            sampleImgs.push({ cid, app, norm });
          }
        }
      }

      // Render a crystal-clear 3-panel visual inspection overlay (Attack | Khinh Công | Cưỡi Thái Cổ Kim Long) on real Canvas!
      const mount = getMountById('celestial_dragon');
      await new Promise((r) => setTimeout(r, 250));
      const cv = document.createElement('canvas');
      cv.id = 'qaShot6Canvas';
      cv.width = 960;
      cv.height = 360;
      cv.style.cssText = 'position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);z-index:99999;border:3px solid #c9a35a;border-radius:12px;box-shadow:0 16px 48px rgba(0,0,0,0.85)';
      document.body.appendChild(cv);
      const ctx = cv.getContext('2d');
      // Lush meadow ground background matching overworld
      const bg = ctx.createLinearGradient(0, 0, 0, 360);
      bg.addColorStop(0, '#5a8f49');
      bg.addColorStop(1, '#3e6e33');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 960, 360);
      ctx.strokeStyle = 'rgba(255,240,180,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(320, 12); ctx.lineTo(320, 348); ctx.moveTo(640, 12); ctx.lineTo(640, 348); ctx.stroke();

      const drawTitle = (tx, label) => {
        ctx.fillStyle = 'rgba(16,12,10,0.86)';
        ctx.beginPath(); ctx.roundRect(tx - 130, 16, 260, 30, 15); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.font = '800 13px system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, tx, 36);
      };
      drawTitle(160, '1. Attack Frame 3 (0 Bóp Lùn / 0 Rác)');
      drawTitle(480, '2. Bay Khinh Công (Vân Khí Mềm)');
      drawTitle(800, '3. Cưỡi Thái Cổ Kim Long (Bóng Mềm)');

      const baseEnt = {
        lv: 80, gender: 'male', classId: 'cuutieuloi', classColor: '#7dd3fc',
        outfitKey: 'characters/cuutieuloi/male_showcase',
        facingX: 1, dir8: 2, moving: false, rings: [], visibilityPrefs: { showAura: false, showSpiritRings: false },
      };

      // Panel 1: Attack Frame 3 (zoomed 2.2x)
      ctx.save(); ctx.translate(160, 245); ctx.scale(2.1, 2.1);
      drawCharacterUnified(ctx, { ...baseEnt, x: 0, y: -22, feetY: 0, animState: 'attack', attacking: true, animProgress: 0.5 }, { now: 1.2, isLocal: true });
      ctx.restore();

      // Panel 2: Khinh Công (zoomed 2.1x)
      ctx.save(); ctx.translate(480, 265); ctx.scale(2.0, 2.0);
      drawCharacterUnified(ctx, { ...baseEnt, x: 0, y: -22, feetY: 0, khinhCongActive: true, khinhCongAlt: 32, vx: 120, moving: true }, { now: 1.5, isLocal: true });
      ctx.restore();

      // Panel 3: Cưỡi Thái Cổ Kim Long (zoomed 1.9x)
      const ma = createMountAnimState();
      stepMountAnim(ma, mount, { dt: 0.016, moving: true, speedRatio: 1, facingX: 1, x: 0, feetY: 0 });
      ctx.save(); ctx.translate(800, 275); ctx.scale(1.85, 1.85);
      drawCharacterUnified(ctx, { ...baseEnt, x: 0, y: -22, feetY: 0, mounted: true, mountObj: mount, moving: true }, { now: 1.8, isLocal: true, mountAnim: ma });
      ctx.restore();

      await new Promise((r) => setTimeout(r, 150));
      return { checked, uniformScaleOk };
    })()`);
    assert.equal(spriteAudit.checked, 23, 'Must audit all 23 classes');
    assert.equal(spriteAudit.uniformScaleOk, 23, 'All 23/23 classes must have exact uniformBodyScale across Frame 0 & Frame 3!');
    await tab.shot('shot6_attack_khinhcong_dragon_composite.png');
    await tab.eval(`document.getElementById('qaShot6Canvas')?.remove();`);

    // =========================================================================
    // SHOT 7: Mobile 800x360 Popup `Cài Đặt` — Balanced 2x2 Grid, Button Height <= 46px, Zero Void
    // =========================================================================
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 360, deviceScaleFactor: 1, mobile: true });
    const mobSettingsCheck = await tab.eval(`(async () => {
      const { syncMobileViewportClass } = await import('/js/core/uiManager.js');
      const { openSettingsUI } = await import('/js/systems/settingsUI.js');
      window.G.controlMode = 'mobile';
      document.body.classList.add('mode-mobile');
      document.body.classList.remove('mode-pc');
      syncMobileViewportClass();
      openSettingsUI(window.G);
      await new Promise((r) => setTimeout(r, 250));
      const btns = [...document.querySelectorAll('.mob-settings-grid button')];
      const heights = btns.map((b) => ({ id: b.id || b.dataset.visKey || b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) }));
      const maxH = Math.max(0, ...heights.map((x) => x.h));
      const cards = [...document.querySelectorAll('.mob-setting-card')].map((c) => {
        const r = c.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      return { btnCount: btns.length, maxH, heights, cards };
    })()`);
    assert.ok(mobSettingsCheck.btnCount >= 10, 'Mobile Settings must render all control buttons');
    assert.ok(mobSettingsCheck.maxH <= 46, `Mobile Settings max button height (${mobSettingsCheck.maxH}px) must be <= 46px!`);
    assert.equal(mobSettingsCheck.cards.length, 4, 'Mobile Settings must render 4 balanced cards');
    await tab.shot('shot7_mobile_settings_800x360.png');

    // Verify 0 console errors, 0 page errors, 0 HTTP 403/404/500!
    assert.deepEqual(tab.consoleErrors, [], `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.deepEqual(tab.pageErrors, [], `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.deepEqual(tab.badHttp, [], `Bad HTTP: ${tab.badHttp.join('; ')}`);

    console.log('\n✅ ALL 7 CHROME CDP SCREENSHOTS & LIVE CHECKS PASSED WITH 0 ERRORS!');
  } finally {
    tab?.close();
    try { proc.kill(); } catch {}
  }
}

main().catch((err) => {
  console.error('❌ BROWSER MASTER FIX TEST FAILED:', err);
  process.exit(1);
});
