// ============================================================================
// SINGLE UNIFIED EVENT NOTIFICATION BUS (`notificationBus.js` — v2.14.3)
//
// Guarantees:
//   1. ONE canonical notification channel for Dungeon & World gameplay events
//      (Respawn, Floor Chest, Boss Warning, Boss Chest Owner, Boss Chest Open,
//      Floor Advance, Clear) — eliminates duplicate `G.say + showToast` banners!
//   2. Deduplicates strictly by `(eventKey || normalizedText)` within 3,000ms.
//   3. Renders into ONE single DOM host (`#unifiedEventBanner`) dynamically
//      anchored >= 8px below `#dungeonHudBar` (ZERO header overlap, ZERO hidden
//      duplicate DOM nodes!).
// ============================================================================

export const NOTIFICATION_DEDUP_MS = 3000;

const _recentEvents = new Map(); // key -> timestampMs
let _hostEl = null;
let _hideTimer = null;
let _activeKey = '';
let _activeText = '';
let _publishedCount = 0;

function normalizeTextKey(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function computeNotificationBannerTopPx() {
  if (typeof document === 'undefined') return 14;
  const dgBar = document.getElementById('dungeonHudBar');
  if (dgBar && !dgBar.hidden) {
    const rect = dgBar.getBoundingClientRect();
    if (rect && rect.height > 0) {
      return Math.max(14, Math.ceil(rect.bottom) + 8);
    }
  }
  return 16;
}

function ensureBannerHost() {
  if (typeof document === 'undefined') return null;
  if (_hostEl && _hostEl.isConnected) return _hostEl;
  let el = document.getElementById('unifiedEventBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'unifiedEventBanner';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = [
      'position:fixed',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:1380',
      'pointer-events:none',
      'max-width:min(92vw,540px)',
      'padding:7px 14px',
      'border-radius:9px',
      'font:800 12.5px/1.35 system-ui,-apple-system,sans-serif',
      'text-align:center',
      'box-shadow:0 6px 20px rgba(20,12,4,0.34)',
      'white-space:normal',
      'word-break:break-word',
      'display:none',
    ].join(';');
    document.body.appendChild(el);
  }
  _hostEl = el;
  return el;
}

function applyBannerPalette(el, kind) {
  if (!el) return;
  if (kind === 'warn' || kind === 'danger') {
    el.style.background = 'linear-gradient(135deg,#FFF3E0 0%,#FFE0B2 100%)';
    el.style.border = '1.8px solid #B7410E';
    el.style.color = '#7C1D12';
  } else if (kind === 'success') {
    el.style.background = 'linear-gradient(135deg,#F0FDF4 0%,#DCFCE7 100%)';
    el.style.border = '1.8px solid #15803D';
    el.style.color = '#14532D';
  } else {
    el.style.background = 'linear-gradient(135deg,#FFFCE0 0%,#FFF5C0 100%)';
    el.style.border = '1.8px solid #9A6E1C';
    el.style.color = '#3B1E06';
  }
}

export function clearGameNotifications() {
  if (_hideTimer) {
    clearTimeout(_hideTimer);
    _hideTimer = null;
  }
  _recentEvents.clear();
  _activeKey = '';
  _activeText = '';
  if (_hostEl) {
    _hostEl.style.display = 'none';
    _hostEl.textContent = '';
    _hostEl.dataset.eventKey = '';
  }
}

/**
 * Publishes a single deduplicated game event notification (ZERO duplicate banner/toast!).
 * Also clears any stale canvas `G.msg` carrying the same text so ONLY 1 banner ever renders.
 */
export function publishGameNotification(G, {
  eventKey = '',
  text = '',
  kind = 'info',
  durationMs = 4000,
  nowMs = Date.now(),
} = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { ok: false, skipped: 'empty' };

  const normText = normalizeTextKey(cleanText);
  const key = String(eventKey || '').trim() || normText;

  // Prune expired dedup entries
  for (const [k, ts] of _recentEvents.entries()) {
    if (nowMs - ts >= NOTIFICATION_DEDUP_MS) _recentEvents.delete(k);
  }

  // Hard 3,000ms deduplication on BOTH explicit eventKey AND normalized message text!
  const prevByKey = _recentEvents.get(key);
  const prevByText = _recentEvents.get(`txt:${normText}`);
  if ((prevByKey != null && (nowMs - prevByKey) < NOTIFICATION_DEDUP_MS)
      || (prevByText != null && (nowMs - prevByText) < NOTIFICATION_DEDUP_MS)) {
    return { ok: true, deduped: true, eventKey: key, text: cleanText };
  }

  _recentEvents.set(key, nowMs);
  _recentEvents.set(`txt:${normText}`, nowMs);
  _activeKey = key;
  _activeText = cleanText;
  _publishedCount += 1;

  // Ensure canvas `G.msg` never duplicates this notification simultaneously
  if (G && typeof G === 'object' && normalizeTextKey(G.msg) === normText) {
    G.msg = '';
    G.mt = 0;
  }

  const dur = Math.max(1200, Math.min(8000, Number(durationMs) || 4000));
  const host = ensureBannerHost();
  if (host) {
    applyBannerPalette(host, kind);
    host.style.top = `${computeNotificationBannerTopPx()}px`;
    host.dataset.eventKey = key;
    host.textContent = cleanText;
    host.style.display = 'block';
    if (_hideTimer) clearTimeout(_hideTimer);
    _hideTimer = setTimeout(() => {
      _hideTimer = null;
      if (_hostEl) {
        _hostEl.style.display = 'none';
        _hostEl.dataset.eventKey = '';
      }
      _activeKey = '';
      _activeText = '';
    }, dur);
  }

  return { ok: true, deduped: false, eventKey: key, text: cleanText, publishedCount: _publishedCount };
}

export function getNotificationBusDebugStats() {
  const bannerNodes = typeof document !== 'undefined'
    ? document.querySelectorAll('#unifiedEventBanner').length
    : 0;
  const toastNodes = typeof document !== 'undefined'
    ? document.querySelectorAll('#uiToastLayer .ui-toast').length
    : 0;
  return {
    bannerNodes,
    toastNodes,
    activeKey: _activeKey,
    activeText: _activeText,
    publishedCount: _publishedCount,
    dedupMapSize: _recentEvents.size,
  };
}
