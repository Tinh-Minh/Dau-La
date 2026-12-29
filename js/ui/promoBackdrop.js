// Smooth 5-Second Cross-Fade Promo Backdrop for Login / Auth Screen (`#ov`)
// Renders cover_do_kiep_phi_thang.jpg first, cycling smoothly across all 7 promo images in js/config/promoMedia.js
// with crisp Vietnamese feature captions and automatic cleanup when gameplay begins.

import { PROMO_MEDIA_LIST, PROMO_SLIDESHOW_INTERVAL_MS } from '../config/promoMedia.js';
import { escapeHtml } from '../core/sanitize.js';

let _slideTimer = null;
let _slideIdx = 0;

function ensurePromoBackdropStyles(doc) {
  if (!doc || doc.getElementById('dtdlPromoAuthStyles')) return;
  const st = doc.createElement('style');
  st.id = 'dtdlPromoAuthStyles';
  st.textContent = `
    #ov.auth-promo-mode {
      background: #0b0806 !important;
      overflow-y: auto !important;
      padding: 16px 14px 56px !important;
      justify-content: center !important;
      align-items: center !important;
    }
    #ov.auth-promo-mode > *:not(#authPromoBackdrop):not(#authPromoCaption) {
      position: relative;
      z-index: 3;
    }
    #ov.auth-promo-mode > h1 {
      color: #ffe293 !important;
      text-shadow: 0 3px 16px rgba(0, 0, 0, 0.92), 0 0 22px rgba(212, 166, 74, 0.45) !important;
      font-family: "Times New Roman", Georgia, serif !important;
      letter-spacing: 0.8px;
      margin-bottom: 4px !important;
    }
    #ov.auth-promo-mode > p {
      color: #f8eed6 !important;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95) !important;
      max-width: 560px;
      margin-bottom: 12px !important;
    }
    #ov.auth-promo-mode .auth-card {
      background: rgba(20, 15, 10, 0.80) !important;
      backdrop-filter: blur(12px) !important;
      -webkit-backdrop-filter: blur(12px) !important;
      border: 1.5px solid rgba(216, 170, 82, 0.72) !important;
      color: #fdf6e3 !important;
      box-shadow: 0 20px 54px rgba(0, 0, 0, 0.68) !important;
      border-radius: 14px !important;
    }
    #ov.auth-promo-mode .auth-card label {
      color: #f6e6c2 !important;
    }
    #ov.auth-promo-mode .auth-card input {
      background: rgba(12, 9, 6, 0.84) !important;
      color: #fff8e7 !important;
      border: 1.5px solid rgba(212, 166, 74, 0.58) !important;
    }
    #ov.auth-promo-mode .auth-card input::placeholder {
      color: rgba(242, 224, 184, 0.58) !important;
    }
    #ov.auth-promo-mode .auth-err {
      color: #fca5a5 !important;
    }
    #authPromoBackdrop {
      position: fixed;
      inset: 0;
      z-index: 1;
      overflow: hidden;
      pointer-events: none;
      background: #0b0806;
    }
    #authPromoBackdrop .apb-slide {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center center;
      opacity: 0;
      transform: scale(1.03);
      transition: opacity 1.15s ease, transform 6s ease;
    }
    #authPromoBackdrop .apb-slide.active {
      opacity: 1;
      transform: scale(1.0);
    }
    #authPromoBackdrop .apb-scrim {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at 50% 44%, rgba(12, 9, 6, 0.36) 0%, rgba(10, 7, 4, 0.76) 72%, rgba(8, 5, 3, 0.90) 100%);
    }
    #authPromoCaption {
      position: fixed;
      left: 50%;
      bottom: 12px;
      transform: translateX(-50%);
      z-index: 4;
      display: flex;
      align-items: center;
      gap: 10px;
      max-width: min(92vw, 700px);
      padding: 7px 14px;
      border-radius: 999px;
      background: rgba(16, 12, 8, 0.82);
      border: 1px solid rgba(212, 166, 74, 0.55);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: #f7ebd0;
      font-size: 12.5px;
      line-height: 1.35;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
      pointer-events: auto;
    }
    #authPromoCaption .apc-title {
      color: #ffd875;
      font-weight: 800;
      white-space: nowrap;
    }
    #authPromoCaption .apc-sub {
      color: #efe2c4;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #authPromoCaption .apc-dots {
      display: flex;
      gap: 5px;
      flex-shrink: 0;
    }
    #authPromoCaption .apc-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      border: 0;
      padding: 0;
      background: rgba(255, 224, 150, 0.32);
      cursor: pointer;
    }
    #authPromoCaption .apc-dot.active {
      background: #ffd875;
      width: 18px;
      border-radius: 999px;
    }
    @media (max-width: 760px), (max-height: 460px) {
      #ov.auth-promo-mode {
        padding: 8px 10px 44px !important;
      }
      #ov.auth-promo-mode > h1 {
        font-size: 20px !important;
      }
      #ov.auth-promo-mode > p {
        font-size: 12px !important;
        margin-bottom: 6px !important;
      }
      #authPromoCaption {
        bottom: 6px;
        padding: 5px 10px;
        font-size: 11px;
      }
      #authPromoCaption .apc-sub {
        display: none;
      }
    }
  `;
  doc.head.appendChild(st);
}

export function mountAuthPromoBackdrop(ovEl, doc = typeof document !== 'undefined' ? document : null) {
  if (!ovEl || !doc) return;
  ensurePromoBackdropStyles(doc);
  ovEl.classList.add('auth-promo-mode');

  let bg = doc.getElementById('authPromoBackdrop');
  if (!bg) {
    bg = doc.createElement('div');
    bg.id = 'authPromoBackdrop';
    bg.setAttribute('aria-hidden', 'true');
    bg.innerHTML = PROMO_MEDIA_LIST.map((m, idx) => (
      `<div class="apb-slide${idx === 0 ? ' active' : ''}" data-pidx="${idx}" style="background-image:url('./${m.path}')"></div>`
    )).join('') + '<div class="apb-scrim"></div>';
    ovEl.insertBefore(bg, ovEl.firstChild);
  }

  let cap = doc.getElementById('authPromoCaption');
  if (!cap) {
    cap = doc.createElement('div');
    cap.id = 'authPromoCaption';
    const first = PROMO_MEDIA_LIST[0];
    cap.innerHTML = `
      <span class="apc-title">${escapeHtml(first.title)}</span>
      <span class="apc-sub">${escapeHtml(first.subtitle)}</span>
      <div class="apc-dots">${PROMO_MEDIA_LIST.map((m, idx) => (
        `<button type="button" class="apc-dot${idx === 0 ? ' active' : ''}" data-dot="${idx}" aria-label="${escapeHtml(m.title)}"></button>`
      )).join('')}</div>
    `;
    ovEl.appendChild(cap);
    cap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dot]');
      if (!btn) return;
      const idx = Number(btn.dataset.dot);
      if (Number.isInteger(idx) && idx >= 0 && idx < PROMO_MEDIA_LIST.length) {
        setAuthPromoSlide(idx, doc);
      }
    });
  }

  _slideIdx = 0;
  setAuthPromoSlide(0, doc);
  if (_slideTimer) clearInterval(_slideTimer);
  _slideTimer = setInterval(() => {
    if (!ovEl || ovEl.hidden || !ovEl.classList.contains('auth-promo-mode')) {
      unmountAuthPromoBackdrop(ovEl, doc);
      return;
    }
    _slideIdx = (_slideIdx + 1) % PROMO_MEDIA_LIST.length;
    setAuthPromoSlide(_slideIdx, doc);
  }, PROMO_SLIDESHOW_INTERVAL_MS);
}

export function setAuthPromoSlide(idx, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  const safeIdx = ((Number(idx) || 0) % PROMO_MEDIA_LIST.length + PROMO_MEDIA_LIST.length) % PROMO_MEDIA_LIST.length;
  _slideIdx = safeIdx;
  const media = PROMO_MEDIA_LIST[safeIdx];
  const bg = doc.getElementById('authPromoBackdrop');
  if (bg) {
    bg.querySelectorAll('.apb-slide').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.pidx) === safeIdx);
    });
  }
  const cap = doc.getElementById('authPromoCaption');
  if (cap && media) {
    const t = cap.querySelector('.apc-title');
    const s = cap.querySelector('.apc-sub');
    if (t) t.textContent = media.title;
    if (s) s.textContent = media.subtitle;
    cap.querySelectorAll('.apc-dot').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.dot) === safeIdx);
    });
  }
}

export function unmountAuthPromoBackdrop(ovEl, doc = typeof document !== 'undefined' ? document : null) {
  if (_slideTimer) {
    clearInterval(_slideTimer);
    _slideTimer = null;
  }
  if (ovEl) ovEl.classList.remove('auth-promo-mode');
  const bg = doc?.getElementById?.('authPromoBackdrop');
  if (bg) bg.remove();
  const cap = doc?.getElementById?.('authPromoCaption');
  if (cap) cap.remove();
}
