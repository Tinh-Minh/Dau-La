import { audio } from './audio.js';
import { getCanonicalCurrencies, formatCanonicalCurrency, formatSpiritStones, SPIRIT_STONE_TOOLTIP, subscribeCurrencyChanged } from '../systems/currencyStore.js';

/**
 * Centralized Full-Page UI Layer Manager for Đấu Tu Đại Lục.
 * - Strict z-index layering:
 *   1: Canvas | 10-30: HUD | 1000: Full-Page UI | 1200: Sub-overlay/Tooltip | 1400: Toast
 * - Auto-toggles `body.ui-page-open` whenever ANY page or legacy `#ov` is open so HUD never overlaps.
 * - Single active page stack with clean `← Quay lại` (sub-page) and `ESC` / `×` handling.
 */

let backdropEl = null;
let toastEl = null;
let activePage = null; // { id, reopen, onClose, onEsc }
const pageStack = [];  // array of { id, reopen }
let boundG = null;
let initialized = false;
let pageNavToken = 0;

export function isMobilePopupViewport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.__DTDL_SHELL__?.platform === 'android') return true;
  if (document.body?.classList.contains('mode-mobile') || document.body?.classList.contains('is-mobile')) return true;
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  if (w > 0 && w <= 960) return true;
  if (h > 0 && h <= 520) return true;
  return false;
}

export function syncMobileViewportClass() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const byShell = window.__DTDL_SHELL__?.platform === 'android';
  const byMode = !!document.body?.classList.contains('mode-mobile');
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  const bySize = (w > 0 && w <= 960) || (h > 0 && h <= 520);
  const isMob = !!(byShell || byMode || bySize);
  document.documentElement?.classList.toggle('is-mobile', isMob);
  document.body?.classList.toggle('is-mobile', isMob);
  return isMob;
}

export function getPageNavToken() { return pageNavToken; }
export function bumpPageNavToken() { return ++pageNavToken; }

function ensureDom() {
  if (!backdropEl) {
    backdropEl = document.getElementById('uiPageBackdrop');
    if (!backdropEl) {
      backdropEl = document.createElement('div');
      backdropEl.id = 'uiPageBackdrop';
      backdropEl.className = 'ui-page-backdrop';
      backdropEl.hidden = true;
      document.body.appendChild(backdropEl);
    }
  }
  if (!toastEl) {
    toastEl = document.getElementById('uiToastLayer');
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'uiToastLayer';
      toastEl.className = 'ui-toast-layer';
      document.body.appendChild(toastEl);
    }
  }
  return backdropEl;
}

export function syncHudVisibility(G = boundG) {
  const ov = (G && G.ov) || document.getElementById('ov');
  const pageVisible = !!(backdropEl && !backdropEl.hidden);
  const ovVisible = !!(ov && !ov.hidden);
  const isOpen = pageVisible || ovVisible;
  document.body.classList.toggle('ui-page-open', isOpen);
  if (isOpen) {
    const mmd = document.getElementById('mobileMoreDrawer');
    if (mmd) mmd.hidden = true;
    const mtg = document.getElementById('mobileToolsGrid');
    if (mtg) mtg.hidden = true;
    const mtb = document.getElementById('mobileToolsToggleBtn');
    if (mtb) mtb.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('mobile-chat-open', 'mobile-tools-open');
  }
}

export function isAnyPageOpen(G = boundG) {
  const ov = (G && G.ov) || document.getElementById('ov');
  return !!((backdropEl && !backdropEl.hidden) || (ov && !ov.hidden));
}

export function initUIManager(G) {
  boundG = G;
  ensureDom();
  syncMobileViewportClass();
  subscribeCurrencyChanged((cur) => {
    if (!backdropEl) return;
    const gStr = formatSpiritStones(cur.totalHaPham ?? cur.linhThach);
    const cStr = `${formatCanonicalCurrency(cur.knb, false)} Kim Cương`;
    backdropEl.querySelectorAll('[data-res-gold], [data-ui-gold], [data-canonical-gold]').forEach((el) => {
      if (el.textContent !== gStr) el.textContent = gStr;
      const pill = el.closest('.ui-res-pill, .jx-curr-pill') || el;
      if (pill) pill.title = SPIRIT_STONE_TOOLTIP;
    });
    backdropEl.querySelectorAll('[data-res-crys], [data-hub-crystal], [data-canonical-knb]').forEach((el) => {
      if (el.textContent !== cStr) el.textContent = cStr;
    });
  });
  if (initialized) {
    syncHudVisibility(G);
    return;
  }
  initialized = true;
  window.addEventListener('resize', () => syncMobileViewportClass());

  // Observe legacy #ov hidden/attribute mutations so UI-2 modals also auto-hide HUD cleanly
  const ov = (G && G.ov) || document.getElementById('ov');
  if (ov && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(() => syncHudVisibility(boundG));
    mo.observe(ov, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  }

  // Global ESC handler (capture phase so it works reliably across all pages)
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const g = boundG;
    if (!g) return;
    // Do not close auth / character creator when player has not entered the world yet
    if (!g.P) return;

    if (backdropEl && !backdropEl.hidden) {
      e.preventDefault();
      e.stopPropagation();
      audio.playUI();
      if (activePage && typeof activePage.onEsc === 'function') {
        const handled = activePage.onEsc();
        if (handled) return;
      }
      if (pageStack.length > 0) {
        goBackPage(g);
      } else {
        closeAllPages(g);
      }
      return;
    }

    // Also allow ESC to close legacy #ov modals when in-game
    if (g.ov && !g.ov.hidden) {
      e.preventDefault();
      e.stopPropagation();
      audio.playUI();
      g.ov.hidden = true;
      g.ov.classList.remove('xianxia-modal', 'bag-mode');
      g.pause = 0;
      syncHudVisibility(g);
    }
  }, true);

  // Backdrop click outside the page window closes cleanly
  backdropEl.addEventListener('mousedown', (e) => {
    if (e.target === backdropEl && boundG && boundG.P) {
      audio.playUI();
      closeAllPages(boundG);
    }
  });

  syncHudVisibility(G);
}

export function replaceChildrenAtomic(el, html) {
  if (!el) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  el.replaceChildren(tpl.content);
}

const SCROLL_CANDIDATE_SELECTOR = '.ui-scroll, .ui-panel, .jx-grid-scroll, .ui-legacy-scroll, [data-scroll-key]';

/**
 * Capture scrollTop/scrollLeft of `rootEl` and every scrollable container inside it
 * before a DOM update so scrolling lists NEVER jump back to top.
 */
export function captureScrollPositions(rootEl) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return null;
  const byKey = new Map();
  const byIdx = [];
  const nodes = rootEl.querySelectorAll(SCROLL_CANDIDATE_SELECTOR);
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const top = n.scrollTop || 0;
    const left = n.scrollLeft || 0;
    byIdx.push({ top, left });
    const key = n.getAttribute('data-scroll-key') || n.id || '';
    if (key) byKey.set(key, { top, left });
  }
  return {
    rootTop: rootEl.scrollTop || 0,
    rootLeft: rootEl.scrollLeft || 0,
    byKey,
    byIdx,
  };
}

/**
 * Restore scroll positions synchronously right after a DOM update so the browser
 * never paints a single frame at scrollTop=0.
 */
export function restoreScrollPositions(rootEl, saved) {
  if (!rootEl || !saved || typeof rootEl.querySelectorAll !== 'function') return;
  if (saved.rootTop) rootEl.scrollTop = saved.rootTop;
  if (saved.rootLeft) rootEl.scrollLeft = saved.rootLeft;
  const nodes = rootEl.querySelectorAll(SCROLL_CANDIDATE_SELECTOR);
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const key = n.getAttribute('data-scroll-key') || n.id || '';
    const rec = (key && saved.byKey.has(key)) ? saved.byKey.get(key) : saved.byIdx[i];
    if (!rec) continue;
    if (rec.top > 0) n.scrollTop = rec.top;
    if (rec.left > 0) n.scrollLeft = rec.left;
  }
}

function ensurePersistentShell(root) {
  let pageEl = root.querySelector(':scope > .ui-page');
  if (pageEl && pageEl._uiHeader && pageEl._uiBody && pageEl._uiFooter) {
    return pageEl;
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = `
    <div class="ui-page dtdl-modal-shell" role="dialog" aria-modal="true">
      <header class="ui-header dtdl-modal-header">
        <div class="ui-header-left"></div>
        <div class="ui-header-right">
          <div class="ui-res-slot"></div>
          <button type="button" class="ui-close-btn" data-ui-close="1" aria-label="Đóng">✕</button>
        </div>
      </header>
      <main class="ui-body"></main>
      <footer class="ui-footer">
        <div class="ui-footer-left"></div>
        <div class="ui-footer-right"></div>
      </footer>
    </div>
  `;
  root.replaceChildren(tpl.content);
  pageEl = root.querySelector(':scope > .ui-page');
  pageEl._uiHeader = pageEl.querySelector(':scope > .ui-header');
  pageEl._uiHeaderLeft = pageEl._uiHeader.querySelector(':scope > .ui-header-left');
  pageEl._uiHeaderRight = pageEl._uiHeader.querySelector(':scope > .ui-header-right');
  pageEl._uiResSlot = pageEl._uiHeaderRight.querySelector(':scope > .ui-res-slot');
  pageEl._uiCloseBtn = pageEl._uiHeaderRight.querySelector(':scope > [data-ui-close]');
  pageEl._uiBody = pageEl.querySelector(':scope > .ui-body');
  pageEl._uiFooter = pageEl.querySelector(':scope > .ui-footer');
  pageEl._uiFooterLeft = pageEl._uiFooter.querySelector(':scope > .ui-footer-left');
  pageEl._uiFooterRight = pageEl._uiFooter.querySelector(':scope > .ui-footer-right');
  return pageEl;
}

/**
 * Open a full-screen Xianxia UI Page (Zero-Flash Persistent Shell + Atomic DOM Swap).
 * @param {object} G - Game state
 * @param {object} cfg - Page configuration
 */
export function openPage(G, cfg) {
  if (!G) return null;
  pageNavToken++;
  initUIManager(G);
  const root = ensureDom();

  // Cleanup previous active page
  if (activePage) {
    if (cfg.isSubPage && activePage.reopen && activePage.id !== cfg.id) {
      pageStack.push({ id: activePage.id, reopen: activePage.reopen });
    } else if (!cfg.isSubPage && activePage.id !== cfg.id) {
      pageStack.length = 0;
    }
    if (typeof activePage.onClose === 'function') {
      try { activePage.onClose(); } catch { /* ignore cleanup error */ }
    }
  } else if (!cfg.isSubPage) {
    pageStack.length = 0;
  }

  // Hide legacy #ov if open
  if (G.ov && !G.ov.hidden) {
    G.ov.hidden = true;
    G.ov.classList.remove('xianxia-modal', 'bag-mode');
  }

  G.pause = 1;
  const isMob = syncMobileViewportClass();
  const theme = cfg.theme === 'parchment' ? 'ui-theme-parchment' : 'ui-theme-ink';
  const showBack = pageStack.length > 0 || !!cfg.onBack;
  const hasTabs = Array.isArray(cfg.tabs) && cfg.tabs.length > 0;
  const pageId = cfg.id || 'page';
  const showResOnMob = /^(bag|warehouse|commerce_|shop_|sect_|alchemy|forging|stall|auction|commission)/.test(pageId) || !!cfg.showResourcesOnMobile;
  const mobTitle = cfg.mobileTitle || cfg.title || '';

  // Detect same-page re-render so we NEVER flicker or jump scroll back to top!
  const isSamePage = Boolean(activePage && activePage.id === pageId && !root.hidden);

  // Reuse persistent `.ui-page` shell DOM node so backdrop & frame NEVER blink/re-animate!
  const pageEl = ensurePersistentShell(root);
  pageEl.onclick = null;
  pageEl.className = `ui-page dtdl-modal-shell ${theme} ${cfg.pageClass || ''}`.trim();
  pageEl.dataset.pageId = pageId;
  pageEl.dataset.showRes = showResOnMob ? '1' : '0';

  const headerEl = pageEl._uiHeader;
  headerEl.className = `ui-header dtdl-modal-header ${hasTabs ? 'has-tabs' : ''}`.trim();

  // 1) Update Header Left (Back button + Title + Subtitle) atomically
  const headerLeftHtml = `
    ${showBack ? `<button type="button" class="ui-back-btn" data-ui-back="1" title="Quay lại">← ${cfg.backLabel || 'Quay lại'}</button>` : ''}
    <div class="ui-title-block">
      <h2 class="ui-title">${cfg.icon ? `<span class="ui-title-ico">${cfg.icon}</span>` : ''}${isMob ? mobTitle : (cfg.title || '')}</h2>
      ${!isMob && cfg.subtitle ? `<div class="ui-subtitle">${cfg.subtitle}</div>` : ''}
    </div>
  `;
  if (pageEl._lastHeaderLeftHtml !== headerLeftHtml) {
    replaceChildrenAtomic(pageEl._uiHeaderLeft, headerLeftHtml);
    pageEl._lastHeaderLeftHtml = headerLeftHtml;
  }

  // 2) Update Tabs Nav — PRESERVE exact same `.ui-nav-tabs` & button DOM nodes when switching tabs!
  let navEl = headerEl.querySelector(':scope > .ui-nav-tabs');
  if (hasTabs) {
    const tabsSig = cfg.tabs.map((t) => `${t.id}:${t.icon || ''}:${t.label}:${t.badge || ''}`).join('|');
    if (navEl && navEl.dataset.tabsSig === tabsSig) {
      navEl.querySelectorAll('[data-uitab]').forEach((btn) => {
        const isAct = btn.dataset.uitab === cfg.activeTab;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
    } else {
      const tpl = document.createElement('template');
      tpl.innerHTML = `<nav class="ui-nav-tabs" role="tablist" data-tabs-sig="${tabsSig.replace(/"/g, '&quot;')}">
        ${cfg.tabs.map((t) => `
          <button type="button" class="ui-nav-tab ${t.id === cfg.activeTab ? 'active' : ''}" data-uitab="${t.id}" role="tab" aria-selected="${t.id === cfg.activeTab ? 'true' : 'false'}">
            ${t.icon ? `<span class="ui-tab-ico">${t.icon}</span>` : ''}<span>${t.label}</span>${t.badge ? `<span class="ui-tab-badge">${t.badge}</span>` : ''}
          </button>
        `).join('')}
      </nav>`;
      const nextNav = tpl.content.firstElementChild;
      if (navEl) navEl.replaceWith(nextNav);
      else headerEl.insertBefore(nextNav, pageEl._uiHeaderRight);
      navEl = nextNav;
    }
  } else if (navEl) {
    navEl.remove();
  }

  // 3) Update Header Resources — canonical single source from currencyStore.js!
  const resSlot = pageEl._uiResSlot;
  if (cfg.resourcesHtml === undefined) {
    if (G.P) {
      const cur = getCanonicalCurrencies(G.P);
      const existingGold = resSlot.querySelector('[data-res-gold]');
      const existingCrys = resSlot.querySelector('[data-res-crys]');
      const goldStr = formatSpiritStones(cur.totalHaPham ?? cur.linhThach);
      const crysStr = `${formatCanonicalCurrency(cur.knb, false)} Kim Cương`;
      if (existingGold && existingCrys) {
        if (existingGold.textContent !== goldStr) existingGold.textContent = goldStr;
        if (existingCrys.textContent !== crysStr) existingCrys.textContent = crysStr;
      } else {
        replaceChildrenAtomic(resSlot, `<div class="ui-res-pills dtdl-currency-ribbon">
          <span class="ui-res-pill dtdl-currency-pill" title="${SPIRIT_STONE_TOOLTIP}"><img src="assets/sprites/ico_spirit_stone.png" width="16" height="16" alt="Linh Thạch"><span data-res-gold="1">${goldStr}</span></span>
          <span class="ui-res-pill dtdl-currency-pill" title="Kim Cương (Chỉ rơi 20% từ Rương Boss Bí Cảnh hoặc Nạp)"><img src="assets/sprites/ico_soul_crystal.png" width="16" height="16" alt="Kim Cương"><span data-res-crys="1">${crysStr}</span></span>
        </div>`);
      }
      pageEl._lastCustomResHtml = undefined;
    } else if (resSlot.childNodes.length) {
      resSlot.replaceChildren();
    }
  } else if (pageEl._lastCustomResHtml !== cfg.resourcesHtml) {
    replaceChildrenAtomic(resSlot, cfg.resourcesHtml || '');
    pageEl._lastCustomResHtml = cfg.resourcesHtml;
  }

  if (pageEl._uiCloseBtn) {
    pageEl._uiCloseBtn.title = isMob ? 'Đóng' : 'Đóng (ESC)';
  }

  // 4) Update Body atomically with dirty-check + scroll preservation (ZERO jump-to-top, ZERO flicker!)
  const bodyEl = pageEl._uiBody;
  bodyEl.className = `ui-body ${cfg.bodyClass || ''}`.trim();
  if (!cfg.preserveCustomBody) {
    const nextBodyHtml = cfg.bodyHtml || '';
    const keepScroll = isSamePage && !cfg.resetScroll;
    if (keepScroll && bodyEl._lastBodyHtml === nextBodyHtml) {
      // Exact same body markup -> skip DOM replacement completely (0 mutations, 0 flicker!)
    } else {
      const savedScrolls = keepScroll ? captureScrollPositions(bodyEl) : null;
      replaceChildrenAtomic(bodyEl, nextBodyHtml);
      bodyEl._lastBodyHtml = nextBodyHtml;
      if (savedScrolls) {
        restoreScrollPositions(bodyEl, savedScrolls);
      } else {
        bodyEl.scrollTop = 0;
        bodyEl.querySelectorAll('.ui-panel, .ui-scroll').forEach((el) => {
          el.scrollTop = 0;
        });
      }
    }
  }

  // 5) Update Footer atomically (keep hidden on Mobile unless explicit mobileFooterHtml exists)
  const footerEl = pageEl._uiFooter;
  if (isMob) {
    const mobFoot = cfg.mobileFooterHtml || '';
    if (mobFoot) {
      footerEl.hidden = false;
      footerEl.className = 'ui-footer mob-footer-keep';
      pageEl._uiFooterLeft.replaceChildren();
      replaceChildrenAtomic(pageEl._uiFooterRight, mobFoot);
    } else {
      footerEl.hidden = true;
      footerEl.className = 'ui-footer';
    }
  } else {
    const rawLeftHtml = cfg.footerLeftHtml !== undefined ? cfg.footerLeftHtml : '';
    // Strip any stray legacy "Nhấn ESC hoặc X để đóng" footer hint globally
    const leftHtml = /Nhấn\s*(?:<[^>]+>)*\s*ESC\s*(?:<[^>]+>)*\s*hoặc/i.test(rawLeftHtml) ? '' : rawLeftHtml;
    const rightHtml = cfg.footerRightHtml || '';
    const hasFooterContent = Boolean(leftHtml.trim() || rightHtml.trim());
    footerEl.hidden = !hasFooterContent;
    footerEl.className = 'ui-footer';
    if (pageEl._lastFooterLeft !== leftHtml) {
      replaceChildrenAtomic(pageEl._uiFooterLeft, leftHtml);
      pageEl._lastFooterLeft = leftHtml;
    }
    if (pageEl._lastFooterRight !== rightHtml) {
      replaceChildrenAtomic(pageEl._uiFooterRight, rightHtml);
      pageEl._lastFooterRight = rightHtml;
    }
  }

  if (root.hidden) root.hidden = false;
  syncHudVisibility(G);

  activePage = {
    id: pageId,
    reopen: cfg.reopen || null,
    onClose: cfg.onClose || null,
    onEsc: cfg.onEsc || null,
  };

  // Wire header controls
  const closeBtn = pageEl._uiCloseBtn;
  if (closeBtn) {
    closeBtn.onclick = () => {
      audio.playUI();
      closeAllPages(G);
    };
  }
  const backBtn = pageEl.querySelector('[data-ui-back]');
  if (backBtn) {
    backBtn.onclick = () => {
      audio.playUI();
      if (typeof cfg.onBack === 'function') {
        cfg.onBack();
      } else {
        goBackPage(G);
      }
    };
  }
  if (typeof cfg.onTab === 'function') {
    pageEl.querySelectorAll('[data-uitab]').forEach((btn) => {
      btn.onclick = () => {
        audio.playUI();
        cfg.onTab(btn.dataset.uitab);
      };
    });
  }

  // Wire any generic close button inside body/footer
  pageEl.querySelectorAll('[data-page-close]').forEach((btn) => {
    btn.onclick = () => {
      audio.playUI();
      closeAllPages(G);
    };
  });

  if (typeof cfg.onMount === 'function') {
    cfg.onMount(pageEl, {
      close: () => closeAllPages(G),
      goBack: () => goBackPage(G),
    });
  }

  return pageEl;
}

export function goBackPage(G = boundG) {
  if (activePage && typeof activePage.onClose === 'function') {
    try { activePage.onClose(); } catch { /* ignore */ }
  }
  activePage = null;
  const prev = pageStack.pop();
  if (prev && typeof prev.reopen === 'function') {
    prev.reopen();
    return true;
  }
  closeAllPages(G);
  return false;
}

export function closeAllPages(G = boundG) {
  pageNavToken++;
  if (activePage && typeof activePage.onClose === 'function') {
    try { activePage.onClose(); } catch { /* ignore */ }
  }
  activePage = null;
  pageStack.length = 0;
  if (backdropEl) {
    backdropEl.hidden = true;
    const p = backdropEl.querySelector(':scope > .ui-page');
    if (p && p._uiBody) {
      p.onclick = null;
      p._uiBody._lastBodyHtml = null;
      p._uiBody.replaceChildren();
    } else {
      backdropEl.replaceChildren();
    }
  }
  if (G && G.ov) {
    G.ov.hidden = true;
    G.ov.classList.remove('xianxia-modal', 'bag-mode');
  }
  if (G && G.P) {
    G.pause = 0;
  }
  syncHudVisibility(G);
}

/**
 * Compatibility wrapper for `G.showModal(title, html)` used by UI-2 modules
 * (Sect, Family, Homestead, CompanionAlchemy, SkillTeaching, etc.) so every
 * modal immediately renders inside the isolated full-page frame and hides HUD.
 */
export function openLegacyModal(G, title, bodyHtml, opts = {}) {
  return openPage(G, {
    id: opts.id || `legacy_${String(title || '').slice(0, 24)}`,
    title: title || 'Thông Tin',
    theme: opts.theme || 'ink',
    isSubPage: !!opts.isSubPage,
    onBack: opts.onBack || null,
    bodyClass: 'ui-legacy-body',
    bodyHtml: `<div class="ui-legacy-scroll">${bodyHtml}</div>`,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
  });
}

/**
 * Helper to build the shared primary character navigation tabs.
 */
export function getCharacterNavTabs(P) {
  const pts = (P && P.statPts) || 0;
  return [
    { id: 'bag', icon: '🎒', label: 'Bối Bao' },
    { id: 'warehouse', icon: '📦', label: 'Kho Đồ' },
    { id: 'profile', icon: '👤', label: 'Nhân Vật', badge: pts > 0 ? `+${pts}` : '' },
    { id: 'martialArts', icon: '🥋', label: 'Võ Học' },
    { id: 'mounts', icon: '🐎', label: 'Thú Cưỡi' },
    { id: 'forging', icon: '🔨', label: 'Rèn Pháp Bảo' },
    { id: 'alchemy', icon: '🔥', label: 'Đan Lô' },
    { id: 'breakthrough', icon: '⚡', label: 'Đột Phá' },
    { id: 'settings', icon: '⚙️', label: 'Cài Đặt' },
  ];
}

export function handleCharacterNavTab(G, tabId) {
  if (!G) return;
  if (tabId === 'bag') G.openBag?.('bag');
  else if (tabId === 'warehouse') G.openBag?.('warehouse');
  else if (tabId === 'profile') G.openProfile?.();
  else if (tabId === 'martialArts') G.openMartialArts?.();
  else if (tabId === 'mounts') G.openMounts?.();
  else if (tabId === 'forging' || tabId === 'forge') G.openForge?.();
  else if (tabId === 'alchemy') G.openAlchemy?.();
  else if (tabId === 'breakthrough') G.openBreakthrough?.();
  else if (tabId === 'worldMap') G.openWorldMap?.();
  else if (tabId === 'settings') G.openSettings?.();
}

export function getCommerceNavTabs(G) {
  const stallCount = (G && G.stall && G.stall.items) ? G.stall.items.length : 0;
  return [
    { id: 'shop', icon: '🏮', label: 'Tụ Bảo Các' },
    { id: 'market', icon: '⚖️', label: 'Chợ Tự Do' },
    { id: 'stall', icon: '🏪', label: 'Sạp Hàng', badge: stallCount > 0 ? `${stallCount}/8` : '' },
    { id: 'commissions', icon: '📋', label: 'Đơn Hàng' },
    { id: 'auction', icon: '🏛️', label: 'Đấu Giá' },
  ];
}

export function handleCommerceNavTab(G, tabId) {
  if (!G) return;
  const normalized = tabId === 'direct' ? 'market' : tabId;
  if (typeof G.openTradeHub === 'function') {
    G.openTradeHub(normalized || 'shop');
    return;
  }
  if (normalized === 'shop') G.openShop?.('shop');
  else if (normalized === 'stall') G.openStall?.();
  else if (normalized === 'commissions') G.openCommissions?.();
  else if (normalized === 'auction') G.openAuction?.();
  else G.openMarket?.('market');
}

const MAX_VISIBLE_TOASTS = 3;
const TOAST_DEDUP_WINDOW_MS = 2000;
const _recentToasts = new Map(); // normalizedKey -> { el, lastAt, hideTimer, removeTimer }

export function clearAllToasts() {
  for (const entry of _recentToasts.values()) {
    if (entry.hideTimer) clearTimeout(entry.hideTimer);
    if (entry.removeTimer) clearTimeout(entry.removeTimer);
    try { entry.el?.remove(); } catch { /* ignore */ }
  }
  _recentToasts.clear();
  if (toastEl) toastEl.replaceChildren();
}

export function getActiveToastCount() {
  if (typeof document === 'undefined' || !toastEl) return _recentToasts.size;
  return toastEl.querySelectorAll('.ui-toast:not(.ui-toast-out)').length;
}

export function showToast(msg, kind = 'info', durationMs = 2800) {
  if (typeof document === 'undefined') return null;
  ensureDom();
  const cleanText = String(msg || '').trim();
  if (!cleanText) return null;
  const dedupKey = `${kind}|${cleanText.replace(/\s+/g, ' ').toLowerCase()}`;
  const now = Date.now();
  const dur = Math.max(800, Number(durationMs) || 2800);

  // Deduplication: if identical message is visible or appeared within 2s, refresh its lifetime instead of stacking!
  const existing = _recentToasts.get(dedupKey);
  if (existing && (existing.el?.isConnected || (now - existing.lastAt) < TOAST_DEDUP_WINDOW_MS)) {
    if (existing.hideTimer) clearTimeout(existing.hideTimer);
    if (existing.removeTimer) clearTimeout(existing.removeTimer);
    existing.lastAt = now;
    if (existing.el) {
      existing.el.classList.remove('ui-toast-out');
      if (!existing.el.isConnected) toastEl.appendChild(existing.el);
      existing.hideTimer = setTimeout(() => {
        existing.el.classList.add('ui-toast-out');
        existing.removeTimer = setTimeout(() => {
          existing.el.remove();
          if (_recentToasts.get(dedupKey) === existing && Date.now() - existing.lastAt >= TOAST_DEDUP_WINDOW_MS) {
            _recentToasts.delete(dedupKey);
          }
        }, 260);
      }, dur);
    }
    return existing.el || null;
  }

  // Prune stale history entries
  for (const [k, ent] of _recentToasts.entries()) {
    if (!ent.el?.isConnected && (now - ent.lastAt) >= TOAST_DEDUP_WINDOW_MS) {
      _recentToasts.delete(k);
    }
  }

  // Hard cap: at most MAX_VISIBLE_TOASTS (3) visible simultaneously — evict oldest immediately
  const liveNodes = Array.from(toastEl.querySelectorAll('.ui-toast'));
  while (liveNodes.length >= MAX_VISIBLE_TOASTS) {
    const oldest = liveNodes.shift();
    if (!oldest) break;
    const oldKey = oldest.dataset.toastKey;
    const oldEntry = oldKey ? _recentToasts.get(oldKey) : null;
    if (oldEntry) {
      if (oldEntry.hideTimer) clearTimeout(oldEntry.hideTimer);
      if (oldEntry.removeTimer) clearTimeout(oldEntry.removeTimer);
      _recentToasts.delete(oldKey);
    }
    oldest.remove();
  }

  const item = document.createElement('div');
  item.className = `ui-toast ui-toast-${kind}`;
  item.dataset.toastKey = dedupKey;
  item.textContent = cleanText;
  toastEl.appendChild(item);

  const entry = { el: item, lastAt: now, hideTimer: null, removeTimer: null };
  entry.hideTimer = setTimeout(() => {
    item.classList.add('ui-toast-out');
    entry.removeTimer = setTimeout(() => {
      item.remove();
      if (_recentToasts.get(dedupKey) === entry && Date.now() - entry.lastAt >= TOAST_DEDUP_WINDOW_MS) {
        _recentToasts.delete(dedupKey);
      }
    }, 260);
  }, dur);
  _recentToasts.set(dedupKey, entry);
  return item;
}
