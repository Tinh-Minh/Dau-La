// ============================================================================
// BLIND FULL UI, RESPONSIVE (5 VIEWPORTS), LANGUAGE, FLICKER & SCROLL AUDIT
// (`scripts/blind_full_ui_audit.mjs` — ZERO PRODUCT EDITS!)
// Covers Fronts B (5 viewports × 28 screens), C (live innerText), E (scroll/UX), G (flicker/DOM churn)
// ============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const SHOT_DIR = path.join(ROOT, 'tmp_audit_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const BASE_URL = `http://localhost:8080/game.html?blind_audit=${Date.now()}`;

const VIEWPORTS = [
  { id: 'pc_1280x720', width: 1280, height: 720, mobile: false },
  { id: 'pc_1366x768', width: 1366, height: 768, mobile: false },
  { id: 'mob_844x390', width: 844, height: 390, mobile: true },
  { id: 'mob_800x360', width: 800, height: 360, mobile: true },
  { id: 'mob_390x844', width: 390, height: 844, mobile: true },
];

function findChrome() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function createCdp(exe) {
  const port = 9610 + Math.floor(Math.random() * 250);
  const userDir = path.join(os.tmpdir(), 'cdp_blind_audit_' + Date.now());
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

  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Could not connect to Chrome CDP');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 1;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push({
        text: m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception',
      });
    }
    if (m.method === 'Console.messageAdded' && m.params?.message?.level === 'error') {
      consoleErrors.push(m.params.message.text);
    }
    if (m.method === 'Network.responseReceived' && m.params?.response?.status >= 400) {
      const u = m.params.response.url || '';
      if (!u.includes('favicon')) {
        httpErrors.push({ status: m.params.response.status, url: u });
      }
    }
  };

  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const cid = seq++;
      pending.set(cid, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
      ws.send(JSON.stringify({ id: cid, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');
  await send('Network.enable');

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'EvalError');
    }
    return r?.result?.value;
  };

  const setViewport = async (vp) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: vp.mobile,
      screenWidth: vp.width,
      screenHeight: vp.height,
    });
    await evalJs(`(() => {
      const isMob = ${vp.mobile ? 'true' : 'false'};
      if (window.G) window.G.controlMode = isMob ? 'mobile' : 'pc';
      document.body.classList.toggle('mode-mobile', isMob);
      document.body.classList.toggle('mode-pc', !isMob);
      document.body.classList.toggle('platform-mobile', isMob);
      document.body.classList.toggle('platform-pc', !isMob);
      window.dispatchEvent(new Event('resize'));
    })()`);
    await sleep(180);
  };

  const snap = async (filename) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SHOT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    return filename;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, setViewport, snap, close, consoleErrors, pageErrors, httpErrors };
}

// ============================================================================
// DOM INSPECTOR FUNCTION (runs inside Chrome page)
// ============================================================================
const INSPECT_FN_SRC = `((screenId, vpId, isMob) => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pageEl = document.querySelector('.ui-page:not([hidden]), .ui-modal-box:not([hidden]), #ov:not([hidden])');
  const root = screenId === 'overworld_hud' ? document.body : (pageEl || document.body);

  const isVisible = (el) => {
    if (!el || el.hidden) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };

  const findings = {
    rootFound: Boolean(pageEl) || screenId === 'overworld_hud',
    docOverflowX: document.documentElement.scrollWidth > vw + 2,
    overflowsX: [],
    clippedBottom: [],
    closeBtnIssue: null,
    overlaps: [],
    verticalSquish: [],
    tabWraps: [],
    tinyTouchTargets: [],
    langIssues: [],
    brokenImgs: [],
  };

  // 1. Check horizontal overflow & clipped unscrollable boxes
  const containers = [root, ...root.querySelectorAll('.ui-page, .ui-page-head, .ui-page-body, .dtdl-hub-main, .dtdl-nav-rail, .jx-hub-root, .jx-hub-header, .jx-hub-content, .jx-hub-vrail, .dtdl-trade-hub, .forge-layout, .alch-layout, .ui-card, .ui-tabs, .ov-card, .creator-shell')];
  const seenBox = new Set();
  for (const el of containers) {
    if (!el || seenBox.has(el) || !isVisible(el)) continue;
    seenBox.add(el);
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cls = (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
    if (el.scrollWidth > el.clientWidth + 4 && st.overflowX !== 'auto' && st.overflowX !== 'scroll') {
      findings.overflowsX.push({ el: cls, scrollW: Math.round(el.scrollWidth), clientW: Math.round(el.clientWidth), diff: Math.round(el.scrollWidth - el.clientWidth) });
    }
    if (r.right > vw + 3 && el !== document.body) {
      findings.overflowsX.push({ el: cls, rectRight: Math.round(r.right), vw });
    }
    if (r.bottom > vh + 4 && st.position === 'fixed' && st.overflowY === 'hidden') {
      findings.clippedBottom.push({ el: cls, rectBottom: Math.round(r.bottom), vh });
    }
  }

  // 2. Check close button (for popups)
  if (screenId !== 'overworld_hud' && screenId !== 'login' && screenId !== 'creator' && pageEl) {
    const closeBtn = pageEl.querySelector('.ui-page-close, .jx-hub-close, .ui-close, [data-close], button[aria-label*="Đóng"]');
    if (!closeBtn || !isVisible(closeBtn)) {
      findings.closeBtnIssue = 'MISSING_OR_HIDDEN';
    } else {
      const cr = closeBtn.getBoundingClientRect();
      if (cr.right > vw + 2 || cr.left < -2 || cr.top < -2 || cr.bottom > vh + 2) {
        findings.closeBtnIssue = 'OUT_OF_VIEWPORT:' + JSON.stringify({ l: Math.round(cr.left), t: Math.round(cr.top), r: Math.round(cr.right), b: Math.round(cr.bottom) });
      } else {
        const cx = Math.min(vw - 1, Math.max(0, cr.left + cr.width / 2));
        const cy = Math.min(vh - 1, Math.max(0, cr.top + cr.height / 2));
        const hit = document.elementFromPoint(cx, cy);
        if (hit && !closeBtn.contains(hit) && !hit.contains(closeBtn)) {
          findings.closeBtnIssue = 'OCCLUDED_BY:' + (hit.tagName + (hit.className ? '.' + String(hit.className).slice(0, 30) : ''));
        }
      }
    }
  }

  // 3. Check visible interactive buttons/tabs for overlap, vertical squish, wrap & mobile touch size
  const btns = [...root.querySelectorAll('button, [role="tab"], .dtdl-nav-item, .jx-hub-vtab, .ui-tab')].filter(isVisible);
  const rects = [];
  for (const b of btns) {
    const r = b.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const txt = (b.innerText || '').trim().replace(/\\s+/g, ' ');
    rects.push({ el: b, r, txt: txt.slice(0, 35) });

    // Vertical text squishing (narrow width, tall height for short label)
    if (txt.length >= 4 && r.width < 52 && r.height > r.width * 1.9 && !b.classList.contains('jx-hub-vtab')) {
      findings.verticalSquish.push({ txt: txt.slice(0, 35), w: Math.round(r.width), h: Math.round(r.height) });
    }
    // Tab wrapping (horizontal tab button > 48px tall)
    if ((b.classList.contains('ui-tab') || b.classList.contains('dtdl-nav-item') || b.getAttribute('role') === 'tab') && r.height > 54 && r.width < 220) {
      findings.tabWraps.push({ txt: txt.slice(0, 35), w: Math.round(r.width), h: Math.round(r.height) });
    }
    // Mobile touch target < 32px
    if (isMob && (r.width < 32 || r.height < 30) && txt.length > 0 && !b.classList.contains('ui-btn-xs')) {
      findings.tinyTouchTargets.push({ txt: txt.slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }
  for (let i = 0; i < rects.length && findings.overlaps.length < 8; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ix > 4 && iy > 4) {
        findings.overlaps.push({ a: a.txt, b: b.txt, area: Math.round(ix * iy) });
      }
    }
  }

  // 4. Broken images inside visible root
  for (const img of root.querySelectorAll('img')) {
    if (!isVisible(img)) continue;
    if (!img.complete || img.naturalWidth === 0) {
      findings.brokenImgs.push(img.getAttribute('src') || 'no-src');
    }
  }

  // 5. Front C: Live innerText language / abbreviation / mixed-currency / raw-key audit
  const rawText = (root.innerText || '').replace(/\\s+/g, ' ');
  const patterns = [
    { kind: 'RAW_NAN_OR_UNDEF', rx: /\\b(?:NaN|undefined|\\[object Object\\])\\b/g },
    { kind: 'ABBREV_KNB_OR_STONE', rx: /\\b(?:KNB|LTHP|LTTP|Hạ\\/viên|Th·\\d|C\\.Hóa|N\\.Vụ)\\b/g },
    { kind: 'ABBREV_LV', rx: /\\bLv\\.\\s*\\d+/g },
    { kind: 'ABBREV_HP_MP_EN', rx: /\\b(?:HP|MP|ATK|DEF|CDR|CRIT|DPS)\\b/g },
    { kind: 'MIXED_STONE_DENOM', rx: /Linh Thạch Thượng Phẩm\\s*[·,+]\\s*\\d+\\s*Linh Thạch Hạ Phẩm|\\d+\\s*Thượng\\s*·\\s*\\d+\\s*Hạ/g },
    { kind: 'RAW_DEV_PX', rx: /\\d+\\s*px\\b/gi },
    { kind: 'RAW_ENGLISH_KEY', rx: /\\b(?:physicalPower|magicPower|physicalDef|magicDef|critChance|lifeSteal|manaSteal|attackSpeed|moveSpeed)\\b/g },
  ];
  for (const p of patterns) {
    const matches = [...rawText.matchAll(p.rx)].slice(0, 4).map((m) => {
      const idx = Math.max(0, m.index - 22);
      return rawText.slice(idx, Math.min(rawText.length, m.index + m[0].length + 28)).trim();
    });
    if (matches.length) findings.langIssues.push({ kind: p.kind, count: [...rawText.matchAll(p.rx)].length, samples: matches });
  }

  // Trim lists for compact report
  findings.overflowsX = findings.overflowsX.slice(0, 6);
  findings.clippedBottom = findings.clippedBottom.slice(0, 6);
  findings.verticalSquish = findings.verticalSquish.slice(0, 6);
  findings.tabWraps = findings.tabWraps.slice(0, 6);
  findings.tinyTouchTargets = findings.tinyTouchTargets.slice(0, 8);
  return findings;
})`;

async function main() {
  const exe = findChrome();
  if (!exe) throw new Error('Chrome/Edge executable not found');

  const cdp = await createCdp(exe);
  const fullReport = {
    viewports: {},
    flickerChecks: {},
    scrollResetChecks: {},
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
    screenshots: [],
  };

  try {
    await cdp.send('Page.navigate', { url: BASE_URL });
    for (let i = 0; i < 60; i++) {
      const ready = await cdp.evalJs('Boolean(window.G && window.G.cam)');
      if (ready) break;
      await sleep(180);
    }

    // 1. Audit Login screen on PC 1280x720 + Mobile 800x360 + Mobile 390x844
    for (const vp of [VIEWPORTS[0], VIEWPORTS[3], VIEWPORTS[4]]) {
      await cdp.setViewport(vp);
      const res = await cdp.evalJs(`(${INSPECT_FN_SRC})('login', '${vp.id}', ${vp.mobile})`);
      if (!fullReport.viewports[vp.id]) fullReport.viewports[vp.id] = {};
      fullReport.viewports[vp.id].login = res;
      const shot = await cdp.snap(`audit_${vp.id}_login.png`);
      fullReport.screenshots.push(shot);
    }

    // 2. Bootstrap rich high-level player state for full popup crawling (NO cloud login needed)
    await cdp.evalJs(`(async () => {
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { ensureSkillLoadout } = await import('/js/systems/skillLoadout.js');
      const { makeItem, makeMaterial, makeConsumable } = await import('/js/config/items.js');

      const sIdx = SOULS.findIndex((s) => s.id === 'thatsatkiem');
      G.soulIdx = sIdx >= 0 ? sIdx : 0;
      G.sp = SOULS[G.soulIdx];
      G.gender = 'male';
      G.user = { id: 'audit_user_local', username: 'auditor', displayName: 'Kiểm Toán Đế' };
      G.P = createPlayer('Kiểm Toán Đế', G.sp.id);
      G.P.lv = 68;
      G.P.gold = 250000;
      G.P.spiritCrystal = 120;
      G.P.knb = 120;
      G.P.innateTalent = {
        physiqueId: 'tien_thien_dao_the',
        physiqueTier: 'saint',
        spiritRootElement: 'kim',
        spiritRootGrade: 'song_linh',
        source: 'server',
      };
      // Populate rich bag + warehouse for Forge / Alchemy / Bag / Stall / Auction scroll tests
      G.P.bag = [];
      for (let i = 0; i < 24; i++) {
        const it = makeItem((i % 5), i % 3 === 0 ? 'weapon' : 'armor', i % 2 === 0 ? 'sword' : 'staff');
        it.enh = i % 9;
        G.P.bag.push(it);
      }
      G.P.bag.push(makeMaterial('enhance_stone', 60));
      G.P.bag.push(makeMaterial('protect_charm', 12));
      G.P.bag.push(makeMaterial('herb_100', 40));
      G.P.bag.push(makeMaterial('herb_1000', 25));
      G.P.bag.push(makeMaterial('raw_linh_grass', 30));
      G.P.bag.push(makeConsumable('hp_pill', 15));
      G.P.warehouse = G.P.bag.slice(0, 12);
      ensureSkillLoadout(G.P, G.sp);
      recalcStats(G.P, G.sp);
      G.P.hp = G.P.mhp;
      G.P.mp = G.P.mmp;
      G.cam.cx = G.P.x;
      G.cam.cy = G.P.y;

      const ov = document.getElementById('ov');
      if (ov) ov.hidden = true;
      return true;
    })()`);

    // 3. Screen definitions to crawl
    const SCREENS = [
      { id: 'overworld_hud', open: `const { closeAllPages } = await import('/js/core/uiManager.js'); closeAllPages(G);` },
      { id: 'hub_bag', open: `G.openPersonalHub('bag');` },
      { id: 'hub_warehouse', open: `G.openPersonalHub('warehouse');` },
      { id: 'hub_profile', open: `G.openPersonalHub('profile');` },
      { id: 'hub_martialArts', open: `G.openPersonalHub('martialArts');` },
      { id: 'hub_mounts', open: `G.openPersonalHub('mounts');` },
      { id: 'hub_forging', open: `G.openPersonalHub('forging');` },
      { id: 'hub_alchemy', open: `G.openPersonalHub('alchemy');` },
      { id: 'hub_breakthrough', open: `G.openPersonalHub('breakthrough');` },
      { id: 'hub_settings', open: `G.openPersonalHub('settings');` },
      { id: 'trade_shop', open: `G.openTradeHub('shop');` },
      { id: 'trade_market', open: `G.openTradeHub('market');` },
      { id: 'trade_stall', open: `G.openTradeHub('stall');` },
      { id: 'trade_commissions', open: `G.openTradeHub('commissions');` },
      { id: 'trade_auction', open: `G.openTradeHub('auction');` },
      { id: 'quest_bounty', open: `G.openQuestLog('bounty');` },
      { id: 'quest_daily', open: `G.openQuestLog('daily');` },
      { id: 'quest_main', open: `G.openQuestLog('main');` },
      { id: 'dungeon100', open: `G.openDungeons100('open');` },
      { id: 'world_map', open: `G.openWorldMap();` },
      { id: 'arena', open: `G.openArena();` },
      { id: 'sect', open: `G.openSect();` },
      { id: 'homestead', open: `G.openHomestead();` },
      { id: 'family', open: `G.openFamily();` },
      { id: 'full_chat', open: `G.openFullChat && G.openFullChat('world');` },
      {
        id: 'player_interact',
        open: `const { openRemotePlayerMenu } = await import('/js/systems/playerInteractionUI.js');
          openRemotePlayerMenu(G, {
            id: 'mock_other_1', name: 'Ẩn Thế Cao Nhân', lv: 85, hp: 5000, mhp: 5200, daoHanh: 45000,
            factionId: 'hanbang', gender: 'female',
            visibilityPrefs: { hideRealm: true, hideLevel: true, hideAura: true, hideTitle: true }
          });`,
      },
    ];

    const KEY_SHOTS = new Set([
      'pc_1280x720:overworld_hud',
      'pc_1280x720:hub_bag',
      'pc_1280x720:hub_forging',
      'pc_1280x720:hub_alchemy',
      'pc_1280x720:trade_shop',
      'pc_1280x720:quest_bounty',
      'pc_1280x720:dungeon100',
      'pc_1280x720:player_interact',
      'mob_800x360:overworld_hud',
      'mob_800x360:hub_bag',
      'mob_800x360:hub_forging',
      'mob_800x360:trade_shop',
      'mob_800x360:dungeon100',
      'mob_390x844:overworld_hud',
      'mob_390x844:hub_bag',
      'mob_390x844:hub_forging',
      'mob_390x844:trade_shop',
      'mob_390x844:quest_bounty',
    ]);

    for (const vp of VIEWPORTS) {
      await cdp.setViewport(vp);
      if (!fullReport.viewports[vp.id]) fullReport.viewports[vp.id] = {};
      for (const sc of SCREENS) {
        try {
          await cdp.evalJs(`(async () => { const G = window.G; ${sc.open} })()`);
          await sleep(240);
          const metrics = await cdp.evalJs(`(${INSPECT_FN_SRC})('${sc.id}', '${vp.id}', ${vp.mobile})`);
          fullReport.viewports[vp.id][sc.id] = metrics;

          const hasLayoutDefect = (
            metrics.docOverflowX ||
            metrics.overflowsX.length > 0 ||
            metrics.clippedBottom.length > 0 ||
            Boolean(metrics.closeBtnIssue) ||
            metrics.overlaps.length > 0 ||
            metrics.verticalSquish.length > 0 ||
            metrics.brokenImgs.length > 0
          );
          if (KEY_SHOTS.has(`${vp.id}:${sc.id}`) || (hasLayoutDefect && fullReport.screenshots.length < 40)) {
            const shot = await cdp.snap(`audit_${vp.id}_${sc.id}.png`);
            fullReport.screenshots.push(shot);
          }
        } catch (err) {
          fullReport.viewports[vp.id][sc.id] = { crash: String(err.message || err) };
        }
      }
    }

    // 4. Flicker (3-second MutationObserver) & ScrollTop preservation on PC 1280x720
    await cdp.setViewport(VIEWPORTS[0]);
    const FLICKER_TARGETS = [
      { id: 'hub_bag', open: `G.openPersonalHub('bag');` },
      { id: 'hub_forging', open: `G.openPersonalHub('forging');` },
      { id: 'hub_alchemy', open: `G.openPersonalHub('alchemy');` },
      { id: 'trade_shop', open: `G.openTradeHub('shop');` },
      { id: 'quest_bounty', open: `G.openQuestLog('bounty');` },
      { id: 'dungeon100', open: `G.openDungeons100('open');` },
    ];
    for (const ft of FLICKER_TARGETS) {
      await cdp.evalJs(`(async () => { const G = window.G; ${ft.open} })()`);
      await sleep(300);
      const res = await cdp.evalJs(`(async () => {
        const page = document.querySelector('.ui-page:not([hidden])');
        if (!page) return { found: false };
        // Find primary scrollable child and scroll it down 180px
        const scrollables = [...page.querySelectorAll('*')].filter((el) => {
          const st = getComputedStyle(el);
          return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40;
        });
        const targetScroll = scrollables[0] || null;
        let scrollBefore = 0;
        if (targetScroll) {
          targetScroll.scrollTop = 180;
          scrollBefore = targetScroll.scrollTop;
        }
        let childListMutations = 0;
        let attrMutations = 0;
        const obs = new MutationObserver((list) => {
          for (const m of list) {
            if (m.type === 'childList') childListMutations++;
            else attrMutations++;
          }
        });
        obs.observe(page, { childList: true, subtree: true, attributes: true });
        await new Promise((r) => setTimeout(r, 2800));
        obs.disconnect();
        const scrollAfter = targetScroll ? targetScroll.scrollTop : 0;
        return {
          found: true,
          childListMutations,
          attrMutations,
          scrollBefore,
          scrollAfter,
          scrollJumpedToTop: scrollBefore > 60 && scrollAfter < 10,
        };
      })()`);
      fullReport.flickerChecks[ft.id] = res;
    }

    fullReport.consoleErrors = cdp.consoleErrors;
    fullReport.pageErrors = cdp.pageErrors;
    fullReport.httpErrors = cdp.httpErrors;
  } finally {
    cdp.close();
  }

  fs.writeFileSync(path.join(SHOT_DIR, 'full_ui_audit.json'), JSON.stringify(fullReport, null, 2));

  // Print concise defect summary
  const summary = {
    consoleErrors: fullReport.consoleErrors.length,
    pageErrors: fullReport.pageErrors.length,
    httpErrors: fullReport.httpErrors.length,
    screenshots: fullReport.screenshots.length,
    flickerChecks: fullReport.flickerChecks,
    defectCountsByViewport: {},
  };
  for (const [vpId, screens] of Object.entries(fullReport.viewports)) {
    const vpSum = { screensChecked: 0, crashes: 0, overflowX: 0, clippedBottom: 0, closeBtn: 0, overlaps: 0, verticalSquish: 0, tabWraps: 0, tinyTouch: 0, brokenImgs: 0, langIssues: 0 };
    for (const [scId, m] of Object.entries(screens)) {
      vpSum.screensChecked++;
      if (m.crash) { vpSum.crashes++; continue; }
      if (m.docOverflowX || m.overflowsX?.length) vpSum.overflowX++;
      if (m.clippedBottom?.length) vpSum.clippedBottom++;
      if (m.closeBtnIssue) vpSum.closeBtn++;
      if (m.overlaps?.length) vpSum.overlaps++;
      if (m.verticalSquish?.length) vpSum.verticalSquish++;
      if (m.tabWraps?.length) vpSum.tabWraps++;
      if (m.tinyTouchTargets?.length) vpSum.tinyTouch++;
      if (m.brokenImgs?.length) vpSum.brokenImgs++;
      if (m.langIssues?.length) vpSum.langIssues++;
    }
    summary.defectCountsByViewport[vpId] = vpSum;
  }
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error('AUDIT_FATAL:', err);
  process.exit(1);
});
