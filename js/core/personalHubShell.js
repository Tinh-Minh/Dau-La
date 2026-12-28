// ============================================================================
// UNIFIED PERSONAL HUB SHELL (`PersonalHubShell` — v2.9.2 Zero-Flash Persistent)
//
// Single persistent DOM frame, Header Bar, Live Currencies, and Far-Right
// 7-Tab Vertical Rail shared across ALL 7 Personal Character Popups:
//   1. bag          (Bối Bao)
//   2. warehouse    (Kho)
//   3. profile      (Nhân Vật)
//   4. martialArts  (Võ Học)
//   5. mounts       (Thú Cưỡi)
//   6. breakthrough (Đột Phá)
//   7. settings     (Cài Đặt)
//
// ZERO-FLASH GUARANTEE:
//   - Switching between ANY of the 7 tabs reuses the EXACT SAME `.ui-page`,
//     `.jx-hub-root`, `.jx-hub-header`, `.jx-inv-currencies`, `.jx-hub-vrail`,
//     and already-decoded `.jx-hero-portrait` <img> DOM nodes!
//   - Only `.jx-hub-content` & `.jx-hub-overlay-slot` are swapped atomically
//     in 1 synchronous tick via `replaceChildrenAtomic()`.
// ============================================================================

import { realmLabel, xpNeed, MAX_LV } from '../config/constants.js';
import { computeDaoHanh } from '../entities/player.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { audio } from './audio.js';
import { openPage, closeAllPages, isMobilePopupViewport, replaceChildrenAtomic, captureScrollPositions, restoreScrollPositions } from './uiManager.js';
import { getCanonicalCurrencies, formatCanonicalCurrency, formatSpiritStones, SPIRIT_STONE_TOOLTIP } from '../systems/currencyStore.js';

export const PERSONAL_HUB_TABS = [
  { id: 'bag',          icon: '🎒', label: 'Bối Bao' },
  { id: 'warehouse',    icon: '📦', label: 'Kho Đồ' },
  { id: 'profile',      icon: '👤', label: 'Nhân Vật' },
  { id: 'martialArts',  icon: '🥋', label: 'Võ Học' },
  { id: 'mounts',       icon: '🐎', label: 'Thú Cưỡi' },
  { id: 'forging',      icon: '🔨', label: 'Rèn Pháp Bảo' },
  { id: 'alchemy',      icon: '🔥', label: 'Đan Lô' },
  { id: 'breakthrough', icon: '⚡', label: 'Đột Phá' },
  { id: 'settings',     icon: '⚙️', label: 'Cài Đặt' },
];

let _activeHubTabToken = 0;

export function getActivePersonalHubToken() {
  return _activeHubTabToken;
}

function fmtNum(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  return v.toLocaleString('vi-VN');
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function navigatePersonalHubTab(G, tabId, onBeforeLeave = null) {
  if (!G) return;
  _activeHubTabToken += 1;
  if (typeof onBeforeLeave === 'function') {
    try { onBeforeLeave(); } catch { /* ignore */ }
  }
  const normalized = tabId === 'forge' ? 'forging' : tabId;
  if (normalized === 'bag') G.openBag?.('bag');
  else if (normalized === 'warehouse') G.openBag?.('warehouse');
  else if (normalized === 'profile') G.openProfile?.();
  else if (normalized === 'martialArts') G.openMartialArts?.();
  else if (normalized === 'mounts') G.openMounts?.();
  else if (normalized === 'forging') G.openForge?.();
  else if (normalized === 'alchemy') G.openAlchemy?.();
  else if (normalized === 'breakthrough') G.openBreakthrough?.();
  else if (normalized === 'settings') G.openSettings?.();
}

export function openPersonalHub(G, tabId = 'bag') {
  navigatePersonalHubTab(G, tabId || 'bag');
}

function bindPersistentHubDelegation(hubRoot) {
  if (!hubRoot || hubRoot._hubDelegationBound) return;
  hubRoot._hubDelegationBound = true;
  hubRoot.addEventListener('click', (ev) => {
    const ctx = hubRoot._hubCtx;
    if (!ctx || !ctx.G) return;
    const closeBtn = ev.target.closest('[data-hub-close]');
    if (closeBtn) {
      ev.stopPropagation();
      audio.playUI();
      closeAllPages(ctx.G);
      return;
    }
    const railBtn = ev.target.closest('[data-hub-tab]');
    if (railBtn) {
      ev.stopPropagation();
      audio.playUI();
      const target = railBtn.dataset.hubTab;
      if (typeof ctx.onHubTab === 'function') {
        const handled = ctx.onHubTab(target);
        if (handled === true) return;
      }
      if (target === ctx.activeTab) return;
      navigatePersonalHubTab(ctx.G, target, ctx.onClose);
    }
  }, true);
}

/**
 * Open ANY of the 7 personal popups inside ONE persistent `PersonalHubShell`
 * with ZERO close-then-open flicker, ZERO header/rail rebuild, and decoded hero portrait reuse.
 */
export function openPersonalHubPage(G, cfg = {}) {
  const P = G?.P;
  if (!P) return null;

  const activeTab = cfg.activeTab || cfg.id || 'bag';
  const isMob = isMobilePopupViewport();
  const combatPower = Math.max(0, Math.round(computeDaoHanh(P)));
  const statPts = Number(P.statPts || 0);
  const canBreak = (P.lv || 1) < MAX_LV && (P.xp || 0) >= xpNeed(P.lv || 1, P);

  const vis = normalizeVisibilityPrefs(P.visibilityPrefs);
  const realmParts = [];
  if (vis.showRealm) realmParts.push(realmLabel(P.lv || 1));
  if (vis.showLevel) realmParts.push(`Cấp ${P.lv || 1}`);
  const realmText = realmParts.length > 0 ? realmParts.join(' · ') : 'Ẩn Tu Vi';
  const titleText = `${cfg.icon ? `${cfg.icon} ` : ''}${isMob && cfg.mobileTitle ? cfg.mobileTitle : (cfg.title || 'Cá Nhân')}`;
  const contentClass = cfg.contentClass ? ` ${cfg.contentClass}` : '';

  const backdrop = typeof document !== 'undefined' ? document.getElementById('uiPageBackdrop') : null;
  const existingHub = backdrop && !backdrop.hidden ? backdrop.querySelector('[data-personal-hub="1"]') : null;

  if (existingHub) {
    // FAST PERSISTENT PATH: Keep .ui-page, .jx-hub-root, .jx-hub-header, .jx-inv-currencies & .jx-hub-vrail intact!
    const isSameHubTab = existingHub.dataset.hubActive === activeTab;
    existingHub.dataset.hubActive = activeTab;
    const titleEl = existingHub.querySelector('.jx-inv-title');
    if (titleEl && titleEl.textContent !== titleText) titleEl.textContent = titleText;
    const realmEl = existingHub.querySelector('.jx-inv-realm-pill');
    if (realmEl && realmEl.textContent !== realmText) realmEl.textContent = realmText;

    const curMoney = getCanonicalCurrencies(P);
    const goldEl = existingHub.querySelector('[data-ui-gold]');
    if (goldEl) goldEl.textContent = formatSpiritStones(curMoney.totalHaPham);
    const crysEl = existingHub.querySelector('[data-hub-crystal]');
    if (crysEl) crysEl.textContent = `${formatCanonicalCurrency(curMoney.knb, false)} Kim Cương`;
    const contribEl = existingHub.querySelector('[data-hub-contrib]');
    if (contribEl) contribEl.textContent = fmtNum(P.sectContrib || P.sect?.contrib || 0);
    const cpEl = existingHub.querySelector('[data-hub-cp]');
    if (cpEl) cpEl.textContent = fmtNum(combatPower);

    // Update active state & badges in-place on the persistent 7-tab rail
    existingHub.querySelectorAll('.jx-hub-vrail [data-hub-tab]').forEach((btn) => {
      const tid = btn.dataset.hubTab;
      const isAct = tid === activeTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      let dot = btn.querySelector('.jx-vtab-dot');
      if (tid === 'profile' && statPts > 0) {
        if (!dot) { dot = document.createElement('span'); dot.className = 'jx-vtab-dot'; btn.appendChild(dot); }
        dot.textContent = `+${statPts}`;
      } else if (tid === 'breakthrough' && canBreak) {
        if (!dot) { dot = document.createElement('span'); dot.className = 'jx-vtab-dot'; btn.appendChild(dot); }
        dot.textContent = '!';
      } else if (dot) {
        dot.remove();
      }
    });

    // Preserve already-decoded full-body hero portrait node ONLY when BOTH src AND appearanceKey match!
    const contentEl = existingHub.querySelector('.jx-hub-content');
    const prevPortrait = contentEl ? contentEl.querySelector('img.jx-hero-portrait') : null;
    const prevPortraitSrc = prevPortrait ? prevPortrait.getAttribute('src') : null;
    const prevAppKey = prevPortrait ? prevPortrait.getAttribute('data-appearance-key') : null;

    if (contentEl) {
      const nextBodyHtml = cfg.bodyHtml || '';
      const keepScroll = isSameHubTab && !cfg.resetScroll;
      contentEl.className = `jx-hub-content${contentClass}`;
      if (keepScroll && contentEl._lastBodyHtml === nextBodyHtml) {
        // Exact same hub body markup -> skip full list redraw (0 mutations, 0 scroll jump, 0 flicker!)
      } else {
        const savedScrolls = keepScroll ? captureScrollPositions(contentEl) : null;
        replaceChildrenAtomic(contentEl, nextBodyHtml);
        contentEl._lastBodyHtml = nextBodyHtml;
        if (prevPortrait && prevPortraitSrc && prevAppKey) {
          const nextPortrait = contentEl.querySelector('img.jx-hero-portrait');
          if (nextPortrait && nextPortrait.getAttribute('src') === prevPortraitSrc && nextPortrait.getAttribute('data-appearance-key') === prevAppKey) {
            prevPortrait.className = nextPortrait.className;
            prevPortrait.alt = nextPortrait.alt;
            nextPortrait.replaceWith(prevPortrait);
          }
        }
        if (savedScrolls) {
          restoreScrollPositions(contentEl, savedScrolls);
        } else {
          contentEl.scrollTop = 0;
        }
      }
    }

    const overlaySlot = existingHub.querySelector('.jx-hub-overlay-slot');
    if (overlaySlot) {
      const nextOverlayHtml = cfg.overlayHtml || '';
      if (overlaySlot._lastOverlayHtml !== nextOverlayHtml) {
        replaceChildrenAtomic(overlaySlot, nextOverlayHtml);
        overlaySlot._lastOverlayHtml = nextOverlayHtml;
      }
    }

    existingHub._hubCtx = { G, activeTab, onHubTab: cfg.onHubTab, onClose: cfg.onClose };
    bindPersistentHubDelegation(existingHub);

    return openPage(G, {
      id: cfg.id || activeTab,
      pageClass: `jx-hub-page jx-inv-page ${cfg.pageClass || ''}`.trim(),
      icon: cfg.icon || '🎒',
      title: cfg.title || 'Cá Nhân',
      mobileTitle: cfg.mobileTitle || cfg.title || 'Cá Nhân',
      theme: 'parchment',
      preserveCustomBody: true,
      footerLeftHtml: cfg.footerLeftHtml || '',
      footerRightHtml: cfg.footerRightHtml || '<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>',
      reopen: cfg.reopen,
      onClose: cfg.onClose,
      onEsc: cfg.onEsc,
      onMount: (pageEl, helpers) => {
        if (typeof cfg.onMount === 'function') cfg.onMount(pageEl, helpers);
      },
    });
  }

  // FIRST MOUNT PATH: Build full PersonalHubShell once inside persistent `.ui-page`
  const railHtml = PERSONAL_HUB_TABS.map((t) => {
    const isAct = t.id === activeTab;
    let badge = '';
    if (t.id === 'profile' && statPts > 0) badge = `<span class="jx-vtab-dot">+${statPts}</span>`;
    else if (t.id === 'breakthrough' && canBreak) badge = `<span class="jx-vtab-dot">!</span>`;
    return `<button type="button" class="jx-vtab ${isAct ? 'active' : ''}" data-hub-tab="${t.id}" aria-selected="${isAct ? 'true' : 'false'}"><span class="vt-ico">${t.icon}</span><span class="vt-lbl">${t.label}</span>${badge}</button>`;
  }).join('');

  const curMoneyInit = getCanonicalCurrencies(P);
  const wrappedBodyHtml = `
    <div class="jx-hub-root jx-inv-root" data-personal-hub="1" data-hub-active="${esc(activeTab)}">
      <header class="jx-inv-header jx-hub-header dtdl-modal-header">
        <div class="jx-inv-title-wrap">
          <span class="jx-inv-title">${esc(titleText)}</span>
          <span class="jx-inv-realm-pill">${esc(realmText)}</span>
        </div>
        <div class="jx-inv-currencies dtdl-currency-ribbon">
          <span class="jx-curr-pill dtdl-currency-pill" title="${SPIRIT_STONE_TOOLTIP}">🪙 <span data-ui-gold="1">${formatSpiritStones(curMoneyInit.totalHaPham)}</span></span>
          <span class="jx-curr-pill dtdl-currency-pill" title="Kim Cương (Chỉ rơi 20% từ Rương Boss Bí Cảnh hoặc Nạp)">💎 <span data-hub-crystal="1">${formatCanonicalCurrency(curMoneyInit.knb, false)} Kim Cương</span></span>
          <span class="jx-curr-pill dtdl-currency-pill hide-mob" title="Cống Hiến Tông Môn">🏮 <span data-hub-contrib="1">${fmtNum(P.sectContrib || P.sect?.contrib || 0)}</span> <span class="c-lbl">Cống Hiến</span></span>
          <span class="jx-curr-pill dtdl-currency-pill" title="Đạo Hạnh / Lực Chiến">⚡ <span data-hub-cp="1">${fmtNum(combatPower)}</span> <span class="c-lbl">Đạo Hạnh</span></span>
        </div>
        <button type="button" class="jx-inv-close-btn" data-hub-close="1" aria-label="Đóng">✕</button>
      </header>

      <div class="jx-hub-main dtdl-nav-rail-layout">
        <div class="jx-hub-content${contentClass}">
          ${cfg.bodyHtml || ''}
        </div>
        <nav class="jx-vrail jx-hub-vrail dtdl-nav-rail" aria-label="Danh mục cá nhân">
          ${railHtml}
        </nav>
        <div class="jx-hub-overlay-slot" style="display:contents">${cfg.overlayHtml || ''}</div>
      </div>
    </div>
  `;

  return openPage(G, {
    id: cfg.id || activeTab,
    pageClass: `jx-hub-page jx-inv-page ${cfg.pageClass || ''}`.trim(),
    icon: cfg.icon || '🎒',
    title: cfg.title || 'Cá Nhân',
    mobileTitle: cfg.mobileTitle || cfg.title || 'Cá Nhân',
    theme: 'parchment',
    bodyHtml: wrappedBodyHtml,
    footerLeftHtml: cfg.footerLeftHtml || '',
    footerRightHtml: cfg.footerRightHtml || '<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>',
    reopen: cfg.reopen,
    onClose: cfg.onClose,
    onEsc: cfg.onEsc,
    onMount: (pageEl, helpers) => {
      const hubRoot = pageEl.querySelector('[data-personal-hub="1"]');
      if (hubRoot) {
        hubRoot._hubCtx = { G, activeTab, onHubTab: cfg.onHubTab, onClose: cfg.onClose };
        bindPersistentHubDelegation(hubRoot);
        const initContent = hubRoot.querySelector('.jx-hub-content');
        if (initContent) initContent._lastBodyHtml = cfg.bodyHtml || '';
        const initOverlay = hubRoot.querySelector('.jx-hub-overlay-slot');
        if (initOverlay) initOverlay._lastOverlayHtml = cfg.overlayHtml || '';
      }
      if (typeof cfg.onMount === 'function') {
        cfg.onMount(pageEl, helpers);
      }
    },
  });
}
