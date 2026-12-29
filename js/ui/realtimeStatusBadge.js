// Compact Realtime Connection & Same-Region Presence Indicator Pill
// Strictly non-intrusive: positioned near top-right minimap, ZERO impact on top-left 336x118 HUD.

import { getRealtimePresenceSummary, reconnectRealtimeIfNeeded, logRealtimeDebug } from '../services/realtimeMultiplayer.js';

const BADGE_ID = 'dtdlRealtimeStatusBadge';
const STYLE_ID = 'dtdlRealtimeStatusBadgeStyle';

let _lastRenderedKey = '';
let _lastCheckAt = 0;

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    #${BADGE_ID} {
      position: fixed;
      top: 10px;
      right: 178px;
      z-index: 42;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(18, 15, 12, 0.84);
      border: 1px solid rgba(201, 163, 90, 0.55);
      color: #f5efe0;
      font: 600 11px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
      letter-spacing: 0.1px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.42);
      backdrop-filter: blur(4px);
      pointer-events: auto;
      user-select: none;
      cursor: pointer;
      transition: border-color 0.2s ease, opacity 0.2s ease;
    }
    #${BADGE_ID}[data-status="CHANNEL_ERROR"],
    #${BADGE_ID}[data-status="TIMED_OUT"] {
      border-color: rgba(239, 68, 68, 0.85);
      cursor: pointer;
    }
    #${BADGE_ID} .rt-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: 0 0 8px;
    }
    #${BADGE_ID} .rt-dot.green {
      background: #22c55e;
      box-shadow: 0 0 6px rgba(34, 197, 94, 0.85);
    }
    #${BADGE_ID} .rt-dot.yellow {
      background: #facc15;
      box-shadow: 0 0 6px rgba(250, 204, 21, 0.85);
    }
    #${BADGE_ID} .rt-dot.red {
      background: #ef4444;
      box-shadow: 0 0 6px rgba(239, 68, 68, 0.9);
    }
    @media (max-width: 1023px) {
      #${BADGE_ID} {
        top: 6px;
        right: auto;
        left: 50%;
        transform: translateX(-50%);
        padding: 3px 8px;
        font-size: 10px;
      }
    }
  `;
  document.head?.appendChild(st);
}

function ensureElement(G) {
  if (typeof document === 'undefined') return null;
  ensureStyle();
  let el = document.getElementById(BADGE_ID);
  if (!el) {
    el = document.createElement('button');
    el.type = 'button';
    el.id = BADGE_ID;
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="rt-dot yellow"></span><span class="rt-txt">Đang kết nối lại...</span>';
    el.addEventListener('click', () => {
      logRealtimeDebug(G);
      if (el.dataset.status === 'CHANNEL_ERROR' || el.dataset.status === 'TIMED_OUT') {
        reconnectRealtimeIfNeeded(G);
      }
    });
    document.body?.appendChild(el);
    if (typeof window !== 'undefined') {
      window.debugRealtime = () => logRealtimeDebug(G);
    }
  }
  return el;
}

export function hideRealtimeStatusBadge() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(BADGE_ID);
  if (el) el.style.display = 'none';
}

export function updateRealtimeStatusBadge(G, { force = false } = {}) {
  if (typeof document === 'undefined') return null;
  if (!G || !G.P) {
    hideRealtimeStatusBadge();
    return null;
  }
  const now = Date.now();
  if (!force && (now - _lastCheckAt) < 400) return null;
  _lastCheckAt = now;

  const summary = getRealtimePresenceSummary(G);
  const el = ensureElement(G);
  if (!el) return summary;
  el.style.display = 'inline-flex';

  const key = `${summary.status}|${summary.dot}|${summary.label}|${summary.channelName}`;
  if (key === _lastRenderedKey) return summary;
  _lastRenderedKey = key;

  el.dataset.status = summary.status;
  el.title = `Kênh vùng: ${summary.channelName} • Tổng online: ${summary.totalOnlineCount} (Bấm để in [RT-DEBUG]${summary.dot === 'red' ? ' & kết nối lại ngay' : ''})`;
  const dotEl = el.querySelector('.rt-dot');
  const txtEl = el.querySelector('.rt-txt');
  if (dotEl) dotEl.className = `rt-dot ${summary.dot}`;
  if (txtEl) txtEl.textContent = summary.label;
  return summary;
}

