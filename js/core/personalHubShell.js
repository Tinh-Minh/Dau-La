// ============================================================================
// UNIFIED PERSONAL HUB SHELL (`PersonalHubShell` — v2.6.0)
//
// Single shared visual frame, Header Bar, Live Currencies, and Far-Right
// 7-Tab Vertical Rail across ALL 7 Personal Character Popups:
//   1. bag          (Bối Bao)
//   2. warehouse    (Kho)
//   3. profile      (Nhân Vật)
//   4. martialArts  (Võ Học)
//   5. mounts       (Thú Cưỡi)
//   6. breakthrough (Đột Phá)
//   7. settings     (Cài Đặt)
// ============================================================================

import { realmLabel, xpNeed, MAX_LV } from '../config/constants.js';
import { computeDaoHanh } from '../entities/player.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { audio } from './audio.js';
import { openPage, closeAllPages, isMobilePopupViewport } from './uiManager.js';

export const PERSONAL_HUB_TABS = [
  { id: 'bag',          icon: '🎒', label: 'Bối Bao' },
  { id: 'warehouse',    icon: '📦', label: 'Kho' },
  { id: 'profile',      icon: '👤', label: 'Nhân Vật' },
  { id: 'martialArts',  icon: '🥋', label: 'Võ Học' },
  { id: 'mounts',       icon: '🐎', label: 'Thú Cưỡi' },
  { id: 'breakthrough', icon: '⚡', label: 'Đột Phá' },
  { id: 'settings',     icon: '⚙️', label: 'Cài Đặt' },
];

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
  if (typeof onBeforeLeave === 'function') {
    try { onBeforeLeave(); } catch { /* ignore */ }
  }
  if (tabId === 'bag') G.openBag?.('bag');
  else if (tabId === 'warehouse') G.openBag?.('warehouse');
  else if (tabId === 'profile') G.openProfile?.();
  else if (tabId === 'martialArts') G.openMartialArts?.();
  else if (tabId === 'mounts') G.openMounts?.();
  else if (tabId === 'breakthrough') G.openBreakthrough?.();
  else if (tabId === 'settings') G.openSettings?.();
}

/**
 * Open ANY of the 7 personal popups inside ONE cohesive `PersonalHubShell`
 * matching the visual Bối Bao design system 100% on PC (1280x720) & Mobile (16:9).
 */
export function openPersonalHubPage(G, cfg = {}) {
  const P = G?.P;
  if (!P) return null;

  const activeTab = cfg.activeTab || cfg.id || 'bag';
  const isMob = isMobilePopupViewport();
  const combatPower = Math.max(0, Math.round(computeDaoHanh(P)));
  const statPts = Number(P.statPts || 0);
  const canBreak = (P.lv || 1) < MAX_LV && (P.xp || 0) >= xpNeed(P.lv || 1);

  const railHtml = PERSONAL_HUB_TABS.map((t) => {
    const isAct = t.id === activeTab;
    let badge = '';
    if (t.id === 'profile' && statPts > 0) badge = `<span class="jx-vtab-dot">+${statPts}</span>`;
    else if (t.id === 'breakthrough' && canBreak) badge = `<span class="jx-vtab-dot pulse">!</span>`;
    return `<button type="button" class="jx-vtab ${isAct ? 'active' : ''}" data-hub-tab="${t.id}" aria-selected="${isAct ? 'true' : 'false'}"><span class="vt-ico">${t.icon}</span><span class="vt-lbl">${t.label}</span>${badge}</button>`;
  }).join('');

  const vis = normalizeVisibilityPrefs(P.visibilityPrefs);
  const realmParts = [];
  if (vis.showRealm) realmParts.push(realmLabel(P.lv || 1));
  if (vis.showLevel) realmParts.push(`Lv.${P.lv || 1}`);
  const realmPillHtml = realmParts.length > 0
    ? `<span class="jx-inv-realm-pill">${esc(realmParts.join(' · '))}</span>`
    : `<span class="jx-inv-realm-pill">Ẩn Tu Vi</span>`;

  const contentClass = cfg.contentClass ? ` ${cfg.contentClass}` : '';
  const wrappedBodyHtml = `
    <div class="jx-hub-root jx-inv-root" data-personal-hub="1" data-hub-active="${esc(activeTab)}">
      <header class="jx-inv-header jx-hub-header">
        <div class="jx-inv-title-wrap">
          <span class="jx-inv-title">${cfg.icon ? `${cfg.icon} ` : ''}${esc(isMob && cfg.mobileTitle ? cfg.mobileTitle : (cfg.title || 'Cá Nhân'))}</span>
          ${realmPillHtml}
        </div>
        <div class="jx-inv-currencies">
          <span class="jx-curr-pill" title="Linh Thạch">🪙 <span data-ui-gold="1">${fmtNum(P.gold || 0)}</span> <span class="c-lbl">LT</span></span>
          <span class="jx-curr-pill" title="Tiên Ngọc">💎 <span>${fmtNum(P.spiritCrystal || 0)}</span> <span class="c-lbl">Ngọc</span></span>
          <span class="jx-curr-pill hide-mob" title="Cống Hiến Tông Môn">🏮 <span>${fmtNum(P.sectContrib || P.sect?.contrib || 0)}</span> <span class="c-lbl">C.Hiến</span></span>
          <span class="jx-curr-pill" title="Đạo Hạnh / Lực Chiến">⚡ <span data-hub-cp="1">${fmtNum(combatPower)}</span> <span class="c-lbl">ĐH</span></span>
        </div>
        <button type="button" class="jx-inv-close-btn" data-hub-close="1" aria-label="Đóng">✕</button>
      </header>

      <div class="jx-hub-main">
        <div class="jx-hub-content${contentClass}">
          ${cfg.bodyHtml || ''}
        </div>
        <nav class="jx-vrail jx-hub-vrail" aria-label="Danh mục cá nhân">
          ${railHtml}
        </nav>
        ${cfg.overlayHtml || ''}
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
    footerLeftHtml: cfg.footerLeftHtml || '<span class="ui-hk-hint"><b>I</b> Bối Bao · <b>C</b> Nhân Vật · <b>K</b> Võ Học · <b>R</b> Thú Cưỡi · <b>B</b> Đột Phá · <b>ESC</b> Đóng</span>',
    footerRightHtml: cfg.footerRightHtml || '<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng (ESC)</button>',
    reopen: cfg.reopen,
    onClose: cfg.onClose,
    onEsc: cfg.onEsc,
    onMount: (pageEl, helpers) => {
      // Capture-phase delegation for unified Header Close & 7-Tab Right Vertical Rail
      pageEl.addEventListener('click', (ev) => {
        const closeBtn = ev.target.closest('[data-hub-close]');
        if (closeBtn) {
          ev.stopPropagation();
          audio.playUI();
          closeAllPages(G);
          return;
        }
        const railBtn = ev.target.closest('[data-hub-tab]');
        if (railBtn) {
          ev.stopPropagation();
          audio.playUI();
          const target = railBtn.dataset.hubTab;
          if (typeof cfg.onHubTab === 'function') {
            const handled = cfg.onHubTab(target);
            if (handled === true) return;
          }
          if (target === activeTab) return;
          navigatePersonalHubTab(G, target, cfg.onClose);
        }
      }, true);

      if (typeof cfg.onMount === 'function') {
        cfg.onMount(pageEl, helpers);
      }
    },
  });
}

