// ============================================================================
// 100-DUNGEON TIMED PORTAL LOBBY, GLOBAL BANNER & SERVER-AUTH REWARD UI (v1.8.8)
//
// Cream-Gold WCAG AAA Theme (`>= 4.5:1` contrast on PC 1280x720 & Mobile 844x390):
//   - Filter by 5 Tiers (Phàm 30ng / Linh 15ng / Huyền 20ng / Địa 25ng / Thần 40ng)
//   - Quick filter "🔥 Đang Mở Cổng (15p)" + Search input
//   - Live 15:00 countdown + player_count/max_players + Final Boss & 2 Special Skills
//   - Exact Main Chest drop rates (5% Divine at Tier 4 & Tier 5)
//   - Post-Clear Reward & Chest Opening Screen (Killer Trảm Thủ, Top 1–3, Top 4–10, Top 11–40, AFK)
// ============================================================================

import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { DUNGEONS_100, DUNGEON_TIER_SPECS } from '../data/dungeons100.js';
import {
  getPortalStatusForDungeon,
  requestEnterDungeon100Portal,
  requestLeaveDungeon100Portal,
  getDungeonCycleKey,
  formatCountdownMMSS,
  syncDungeonLobbySnapshot,
  registerDungeonLobbyUiRefresh,
  getSyncedServerNow,
} from './dungeonPortalScheduler.js';
import {
  buildDungeon100FloorLayout,
  buildDungeon100FloorFromServer,
  syncDungeonHudBar,
} from './dungeonEngine.js';
import { broadcastForcePosSync } from '../services/realtimeMultiplayer.js';
import {
  syncServerDungeonOnEnter,
  hasServerDungeonTransport,
  startServerDungeonAiLoop,
} from './serverDungeonSync.js';
import { makeItem, addItemToBag } from '../config/items.js';
import { rollRandomWorldManual } from './manualDropPool.js';
import { audio } from '../core/audio.js';

const RARITY_LABELS = {
  common: { label: 'Cấp Thường', col: '#3B3328', bg: '#F3ECD8' },
  rare:   { label: 'Cấp Hiếm',   col: '#104B8C', bg: '#E3EFFC' },
  high:   { label: 'Cấp Cao',    col: '#146630', bg: '#E3F6EA' },
  epic:   { label: 'Cấp Sử Thi', col: '#6A1E9C', bg: '#F2E6FA' },
  divine: { label: 'Cấp Thần',   col: '#A31616', bg: '#FDE8E8' },
  none:   { label: 'Không có',   col: '#4D391F', bg: '#EDE0B0' },
};

const RARITY_TO_ITEM_TIER = { common: 1, rare: 2, high: 3, epic: 4, divine: 5 };

let _tierFilter = 'open'; // 'open' | 'all' | 1 | 2 | 3 | 4 | 5
let _searchQuery = '';
let _mobPage = 0;
let _mobSelectedId = null;
let _lobbyLiveTimer = null;
const MOB_DUNGEONS_PER_PAGE = 6;

function stopLobbyLiveTimer() {
  if (_lobbyLiveTimer) {
    clearInterval(_lobbyLiveTimer);
    _lobbyLiveTimer = null;
  }
  registerDungeonLobbyUiRefresh(null);
}

function formatRateSummary(rates) {
  const parts = [];
  if (rates.common) parts.push(`<span style="color:#3B3328;font-weight:700">${rates.common}% Thường</span>`);
  if (rates.rare)   parts.push(`<span style="color:#104B8C;font-weight:700">${rates.rare}% Hiếm</span>`);
  if (rates.high)   parts.push(`<span style="color:#146630;font-weight:700">${rates.high}% Cao</span>`);
  if (rates.epic)   parts.push(`<span style="color:#6A1E9C;font-weight:700">${rates.epic}% Sử Thi</span>`);
  if (rates.divine) parts.push(`<span style="color:#A31616;font-weight:800">${rates.divine}% Thần</span>`);
  return parts.join(' · ');
}

export function openDungeon100Lobby(G, initialFilter = null, focusDungeonId = null) {
  if (!G || !G.P) return;
  if (initialFilter != null) { _tierFilter = initialFilter; _mobPage = 0; }
  if (focusDungeonId) { _searchQuery = ''; _mobSelectedId = focusDungeonId; _mobPage = 0; }

  // Trigger authoritative Server Clock + Occupancy snapshot immediately when opening Lobby
  syncDungeonLobbySnapshot(G, { force: true }).catch(() => {});

  const updateLobbyLiveDomInPlace = () => {
    if (typeof document === 'undefined') return;
    const pageEl = document.querySelector('[data-page-id="dungeons100"]');
    if (!pageEl) {
      stopLobbyLiveTimer();
      return;
    }
    const nowMs = getSyncedServerNow();
    for (let i = 0; i < DUNGEONS_100.length; i++) {
      const d = DUNGEONS_100[i];
      const badgeEl = pageEl.querySelector(`[data-d100-badge="${d.seq}"]`);
      const mobSubEl = pageEl.querySelector(`[data-d100-mob-sub="${d.seq}"]`);
      const detCountEl = pageEl.querySelector(`[data-d100-detail-count="${d.seq}"]`);
      const detTimeEl = pageEl.querySelector(`[data-d100-detail-time="${d.seq}"]`);
      const enterBtn = pageEl.querySelector(`[data-d100-enter="${d.id}"]`);
      if (!badgeEl && !mobSubEl && !detCountEl && !detTimeEl && !enterBtn) continue;

      const st = getPortalStatusForDungeon(d, nowMs);
      const timeTxt = st.isOpen ? formatCountdownMMSS(st.remainingMs) : formatCountdownMMSS(st.untilNextOpenMs);
      if (badgeEl) {
        const nextTxt = st.isOpen
          ? `🟢 ĐANG MỞ · Còn ${timeTxt} · ${st.playerCount}/${st.maxPlayers} người`
          : st.status === 'closed_running'
            ? `🔒 ĐÃ ĐÓNG (${st.closedReason === 'full' ? 'Đủ người' : 'Hết 15 phút'}) · ${st.playerCount}/${st.maxPlayers}`
            : `⏳ Sắp mở sau ${timeTxt}`;
        if (badgeEl.textContent !== nextTxt) badgeEl.textContent = nextTxt;
      }
      if (mobSubEl) {
        const nextSub = `Bậc ${d.tier} · ${st.playerCount}/${st.maxPlayers} người · ${st.isOpen ? `🟢 ${timeTxt}` : `⏳ ${timeTxt}`}`;
        if (mobSubEl.textContent !== nextSub) mobSubEl.textContent = nextSub;
      }
      if (detCountEl) {
        const nextCnt = `${st.playerCount}/${st.maxPlayers}`;
        if (detCountEl.textContent !== nextCnt) detCountEl.textContent = nextCnt;
      }
      if (detTimeEl) {
        const nextDt = `${d.tierBadge} · ${st.isOpen ? `🟢 Mở ${timeTxt}` : `⏳ Mở sau ${timeTxt}`}`;
        if (detTimeEl.textContent !== nextDt) detTimeEl.textContent = nextDt;
      }
      if (enterBtn) {
        const canEnter = st.isOpen && st.playerCount < st.maxPlayers && !G.dungeon;
        enterBtn.disabled = !canEnter;
      }
    }
  };

  const render = () => {
    const isMob = isMobilePopupViewport();
    const nowMs = getSyncedServerNow();
    const q = _searchQuery.trim().toLowerCase();

    const enriched = DUNGEONS_100.map((d) => ({ d, st: getPortalStatusForDungeon(d, nowMs) }));
    const openCount = enriched.filter((x) => x.st.isOpen).length;

    const filtered = enriched.filter(({ d, st }) => {
      if (focusDungeonId && d.id === focusDungeonId) return true;
      if (_tierFilter === 'open' && !st.isOpen) return false;
      if (typeof _tierFilter === 'number' && d.tier !== _tierFilter) return false;
      if (q && !d.name.toLowerCase().includes(q) && !d.finalBoss.name.toLowerCase().includes(q) && !d.themeLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (focusDungeonId) {
      filtered.sort((a, b) => (a.d.id === focusDungeonId ? -1 : b.d.id === focusDungeonId ? 1 : 0));
    }

    let bodyHtml = '';
    const mobTabs = [
      { id: 'open', label: `Đang Mở (${openCount})` },
      { id: '1', label: 'Bậc 1' },
      { id: '2', label: 'Bậc 2' },
      { id: '3', label: 'Bậc 3' },
      { id: '4', label: 'Bậc 4' },
      { id: '5', label: 'Bậc 5' },
    ];

    if (isMob) {
      const totalPages = Math.max(1, Math.ceil(Math.max(1, filtered.length) / MOB_DUNGEONS_PER_PAGE));
      _mobPage = Math.max(0, Math.min(_mobPage, totalPages - 1));
      const slice = filtered.slice(_mobPage * MOB_DUNGEONS_PER_PAGE, (_mobPage + 1) * MOB_DUNGEONS_PER_PAGE);
      let selItem = filtered.find((x) => x.d.id === _mobSelectedId) || slice[0] || filtered[0] || null;
      if (selItem) _mobSelectedId = selItem.d.id;

      const listRows = slice.length
        ? slice.map(({ d, st }) => {
            const isSel = selItem && selItem.d.id === d.id;
            const timeTxt = st.isOpen ? formatCountdownMMSS(st.remainingMs) : formatCountdownMMSS(st.untilNextOpenMs);
            return `<button type="button" class="mob-md-row ${isSel ? 'selected' : ''}" data-d100-sel="${d.id}">
              <div class="mob-md-row-main">
                <div class="mob-md-row-title">#${d.seq} ${escapeHtml(d.name)}</div>
                <div class="mob-md-row-sub" data-d100-mob-sub="${d.seq}">Bậc ${d.tier} · ${st.playerCount}/${st.maxPlayers} người · ${st.isOpen ? `🟢 ${timeTxt}` : `⏳ ${timeTxt}`}</div>
              </div>
              <span style="padding:2px 6px;border-radius:4px;font-size:10px;font-weight:800;background:${d.tierBg};color:${d.tierColor};border:1px solid ${d.tierColor};flex-shrink:0">B${d.tier}</span>
            </button>`;
          }).join('')
        : `<div style="padding:14px;text-align:center;color:#4D391F;font-size:11.5px">Không có Bí Cảnh nào đang mở ở mục này.</div>`;

      const detailHtml = selItem ? (() => {
        const { d, st } = selItem;
        const canEnter = st.isOpen && st.playerCount < st.maxPlayers && !G.dungeon;
        const skillsTxt = d.finalBoss.specialSkills.length
          ? d.finalBoss.specialSkills.map((s) => escapeHtml(s.name)).join(' · ')
          : 'Đòn chuẩn';
        return `<div class="mob-detail-box">
          <div style="display:flex;align-items:center;gap:7px;flex-shrink:0">
            <img src="assets/sprites/${st.isOpen ? 'portal_dungeon_open' : 'portal_dungeon_closed'}.png" alt="${escapeHtml(d.name)}" style="width:36px;height:36px;image-rendering:pixelated;border-radius:5px;background:#2A2016;border:1px solid #A88032;flex-shrink:0">
            <div style="min-width:0;flex:1">
              <div style="font-size:12.5px;font-weight:800;color:#7C1D12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(d.name)}</div>
              <div data-d100-detail-time="${d.seq}" style="font-size:10.5px;color:#4D391F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(d.tierBadge)} · ${st.isOpen ? `🟢 Mở ${formatCountdownMMSS(st.remainingMs)}` : `⏳ Mở sau ${formatCountdownMMSS(st.untilNextOpenMs)}`}</div>
            </div>
          </div>
          <div class="mob-detail-kv">
            <div>Tầng: <b>${d.floors} tầng</b></div>
            <div>Quái: <b>Lv.${d.minLv}–${d.maxLv}</b></div>
            <div>Sĩ số: <b data-d100-detail-count="${d.seq}">${st.playerCount}/${st.maxPlayers}</b></div>
            <div>Lượt: <b>${d.dailyLimit}/ngày</b></div>
          </div>
          <div style="font-size:11px;color:#1D1409;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">👑 <b>${escapeHtml(d.finalBoss.name)}</b> (Lv.${d.finalBoss.lv}) · ⚡ ${skillsTxt}</div>
          <div style="font-size:10.5px;color:#4D391F;line-height:1.3">🎁 Rương Chính: ${formatRateSummary(d.mainChestRates)}</div>
          <div style="margin-top:auto;padding-top:4px;border-top:1px solid #C29F52">
            <button type="button" class="ui-btn ${canEnter ? 'ui-btn-jade' : 'ui-btn-sec'}" data-d100-enter="${d.id}" style="width:100%;max-width:none;min-height:34px" ${canEnter ? '' : 'disabled'}>
              ${G.dungeon ? 'Đang trong Bí Cảnh' : st.isOpen ? '🌀 Vào Cổng Ngay' : `🔒 Chờ mở (${formatCountdownMMSS(st.untilNextOpenMs)})`}
            </button>
          </div>
        </div>`;
      })() : `<div style="padding:12px;color:#4D391F;font-size:11.5px">Chọn 1 Bí Cảnh để xem chi tiết.</div>`;

      bodyHtml = `
        <div class="mob-md-split">
          <section class="ui-panel mob-no-scroll">
            <div class="mob-md-list">${listRows}</div>
            <div class="mob-pager">
              <div class="mob-pager-nav">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-d100-prev="1" ${_mobPage <= 0 ? 'disabled' : ''}>◀</button>
                <span class="mob-pager-lbl">${_mobPage + 1}/${totalPages}</span>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-d100-next="1" ${_mobPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
              </div>
              <span style="font-size:10.5px;color:#4D391F;font-weight:700">${filtered.length} bí cảnh</span>
            </div>
          </section>
          <aside class="ui-panel mob-no-scroll">${detailHtml}</aside>
        </div>
      `;
    } else {
    const filterBtns = [
      ['open', `🔥 Đang Mở Cổng 15 Phút (${openCount})`],
      ['all',  'Tất Cả (100)'],
      [1, 'Bí Cảnh Bậc 1 · Phàm (30 người)'],
      [2, 'Bí Cảnh Bậc 2 · Linh (15 người)'],
      [3, 'Bí Cảnh Bậc 3 · Huyền (20 người)'],
      [4, 'Bí Cảnh Bậc 4 · Địa (25 người)'],
      [5, 'Bí Cảnh Bậc 5 · Thần (40 người)'],
    ].map(([k, lbl]) => {
      const act = _tierFilter === k;
      return `<button type="button" class="ui-btn ui-btn-xs ${act ? 'ui-btn-gold' : 'ui-btn-sec'}" data-d100-filter="${k}">${lbl}</button>`;
    }).join('');

    const cardsHtml = filtered.length
      ? filtered.map(({ d, st }) => {
          const isOpen = st.isOpen;
          const portalImg = isOpen ? 'portal_dungeon_open' : 'portal_dungeon_closed';
          const statusBadge = isOpen
            ? `<span data-d100-badge="${d.seq}" style="padding:2px 7px;border-radius:4px;font-size:10.5px;font-weight:800;background:#146630;color:#FFFFFF">🟢 ĐANG MỞ · Còn ${formatCountdownMMSS(st.remainingMs)} · ${st.playerCount}/${st.maxPlayers} người</span>`
            : st.status === 'closed_running'
              ? `<span data-d100-badge="${d.seq}" style="padding:2px 7px;border-radius:4px;font-size:10.5px;font-weight:800;background:#A31616;color:#FFFFFF">🔒 ĐÃ ĐÓNG (${st.closedReason === 'full' ? 'Đủ người' : 'Hết 15 phút'}) · ${st.playerCount}/${st.maxPlayers}</span>`
              : `<span data-d100-badge="${d.seq}" style="padding:2px 7px;border-radius:4px;font-size:10.5px;font-weight:800;background:#EDE0B0;color:#4D391F;border:1px solid #C29F52">⏳ Sắp mở sau ${formatCountdownMMSS(st.untilNextOpenMs)}</span>`;

          const skillsHtml = d.finalBoss.specialSkills.length
            ? d.finalBoss.specialSkills.map((sk) =>
                `<span style="display:inline-block;padding:1px 6px;border-radius:3px;font-size:10px;font-weight:700;background:#FDE8E8;color:#7C1D12;border:1px solid #D99090">⚡ ${escapeHtml(sk.name)} (${sk.telegraphSec} giây)</span>`
              ).join(' ')
            : `<span style="font-size:10.5px;color:#4D391F">Boss Phàm Vực — đòn đánh chuẩn</span>`;

          const canEnter = isOpen && st.playerCount < st.maxPlayers && !G.dungeon;

          return `<article style="display:flex;gap:10px;padding:9px 11px;border-radius:8px;background:#FFFDF4;border:1.5px solid ${isOpen ? '#146630' : '#C29F52'};align-items:flex-start">
            <img src="assets/sprites/${portalImg}.png" alt="${escapeHtml(d.name)}" style="width:46px;height:46px;image-rendering:pixelated;border-radius:6px;background:#2A2016;border:1px solid #A88032;flex-shrink:0">
            <div style="flex:1;min-width:0">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <strong style="font-size:13.5px;color:#3B1E06">#${d.seq} ${escapeHtml(d.name)}</strong>
                <span style="padding:1px 6px;border-radius:3px;font-size:10.5px;font-weight:800;background:${d.tierBg};color:${d.tierColor};border:1px solid ${d.tierColor}">${escapeHtml(d.tierBadge)}</span>
                ${statusBadge}
              </div>
              <div style="font-size:11.5px;color:#1D1409;margin-top:3px">
                <b>${d.floors} Tầng</b> · Quái Cấp ${d.minLv}–${d.maxLv} · Tối đa <b>${d.maxPlayers} người</b> · Chủ đề: ${escapeHtml(d.themeLabel)} (${escapeHtml(d.element)})
              </div>
              <div style="font-size:11px;color:#4D391F;margin-top:2px">
                👑 Boss Cuối: <b style="color:#7C1D12">${escapeHtml(d.finalBoss.name)}</b> (Cấp ${d.finalBoss.lv}) · ${skillsHtml}
              </div>
              <div style="font-size:11px;color:#4D391F;margin-top:3px">
                🎁 Rương Chính (Top 1–3 &amp; Trảm Thủ ≥3%): ${formatRateSummary(d.mainChestRates)}
              </div>
            </div>
            <div style="flex-shrink:0;display:flex;flex-direction:column;gap:4px;align-items:flex-end">
              <button type="button" class="ui-btn ui-btn-xs ${canEnter ? 'ui-btn-jade' : 'ui-btn-sec'}" data-d100-enter="${d.id}" ${canEnter ? '' : 'disabled'}>
                ${G.dungeon ? 'Đang trong Bí Cảnh' : (isOpen ? '⚔️ Vào Ngay' : 'Đã Đóng')}
              </button>
              <span style="font-size:10px;color:#4D391F">Lượt ngày: ${d.dailyLimit}/ngày</span>
            </div>
          </article>`;
        }).join('')
      : `<div style="padding:18px;text-align:center;color:#4D391F;font-size:13px">Không tìm thấy Bí Cảnh khớp bộ lọc.</div>`;

    bodyHtml = `
      <div style="display:flex;flex-direction:column;gap:8px;height:100%">
        <div style="padding:8px 10px;border-radius:6px;background:#FFFDF4;border:1px solid #C29F52;font-size:11.5px;color:#1D1409;line-height:1.45">
          <b>🌀 Quy Tắc Cổng Mở 15 Phút &amp; Chia Quà Công Bằng:</b>
          Mọi Bí Cảnh mở cổng đúng <b>15 phút</b> theo giờ server — <b>đủ người (30/15/20/25/40) hoặc hết 15 phút lập tức đóng cổng</b>.
          Điểm cống hiến = <code>Sát Thương gây ra + 25% Chống chịu + 35% Hồi máu</code> · AFK &lt;1% = 0 quà · Trảm Thủ cần ≥3% máu Boss · Top 1–3 + Trảm Thủ nhận tối đa 1 Rương Chính (<b>Cấp Thần khóa cứng 5% ở Bậc 4–5</b>).
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">
          ${filterBtns}
          <input id="d100SearchInp" type="text" value="${escapeHtml(_searchQuery)}" placeholder="Tìm tên Bí Cảnh / Boss..." style="margin-left:auto;padding:4px 8px;border-radius:5px;border:1px solid #A88032;background:#FFFDF4;color:#1D1409;font-size:12px;min-width:160px">
        </div>
        <div class="ui-scroll" style="flex:1;display:flex;flex-direction:column;gap:7px;padding-right:2px">
          ${cardsHtml}
        </div>
      </div>
    `;
    }

    openPage(G, {
      id: 'dungeons100',
      title: '🌀 Sảnh 100 Bí Cảnh — Cổng Mở 15 Phút',
      mobileTitle: '100 Bí Cảnh',
      subtitle: `Đồng bộ giờ Server · 5 Bậc (30/15/20/25/40 người) · Hiện có ${openCount} cổng đang mở`,
      tabs: isMob ? mobTabs : [],
      activeTab: String(_tierFilter === 'all' ? '1' : _tierFilter),
      onTab: isMob ? (tabId) => {
        _tierFilter = tabId === 'open' ? 'open' : Number(tabId);
        _mobPage = 0;
        _mobSelectedId = null;
        render();
      } : null,
      bodyHtml,
      footerLeftHtml: '',
      footerRightHtml: '',
      onClose: () => {
        stopLobbyLiveTimer();
      },
      onMount(root) {
        registerDungeonLobbyUiRefresh(updateLobbyLiveDomInPlace);
        if (_lobbyLiveTimer) clearInterval(_lobbyLiveTimer);
        if (typeof setInterval === 'function') {
          _lobbyLiveTimer = setInterval(updateLobbyLiveDomInPlace, 1000);
        }
        const inp = root.querySelector('#d100SearchInp');
        if (inp) {
          inp.addEventListener('input', () => {
            _searchQuery = inp.value || '';
            render();
          });
        }
        root.querySelectorAll('[data-d100-sel]').forEach((btn) => {
          btn.addEventListener('click', () => {
            audio.playUI?.();
            _mobSelectedId = btn.dataset.d100Sel;
            render();
          });
        });
        root.querySelector('[data-d100-prev]')?.addEventListener('click', () => {
          audio.playUI?.();
          _mobPage = Math.max(0, _mobPage - 1);
          render();
        });
        root.querySelector('[data-d100-next]')?.addEventListener('click', () => {
          audio.playUI?.();
          _mobPage += 1;
          render();
        });
        root.querySelectorAll('[data-d100-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            audio.playUI?.();
            const val = btn.dataset.d100Filter;
            _tierFilter = (val === 'open' || val === 'all') ? val : Number(val);
            render();
          });
        });
        root.querySelectorAll('[data-d100-enter]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (btn.disabled) return;
            const dId = btn.dataset.d100Enter;
            audio.playUI?.();
            const res = await requestEnterDungeon100Portal(G, dId);
            if (!res || !res.ok) {
              showToast(res?.error || 'Không thể vào cổng Bí Cảnh lúc này.', 'warn');
              render();
              return;
            }
            closeAllPages(G);
            await enterDungeon100Run(G, res.dungeonDef, res.instance);
          });
        });
      },
    });
  };

  render();
}

export async function enterDungeon100Run(G, dungeonDef, instance) {
  if (!G || !G.P || !dungeonDef || G.dungeon) return false;
  const nowMs = getSyncedServerNow();
  const cycleKey = String(instance?.cycleKey || getDungeonCycleKey(dungeonDef, nowMs));
  const layout = buildDungeon100FloorLayout(dungeonDef, 1);

  // HARD ARCHITECTURAL LAW (ZERO CHROME/CLIENT-HOST DEPENDENCE):
  // NEVER spawn fake local mobs/bosses — ALWAYS sync authoritative entities from PostgreSQL!
  if (!hasServerDungeonTransport()) {
    showToast('⚠️ Chưa kết nối máy chủ phó bản — không thể vào Bí Cảnh.', 'warn');
    return false;
  }
  const serverState = await syncServerDungeonOnEnter(G, dungeonDef, cycleKey, layout);
  if (!serverState || !serverState.ok || !serverState.instance) {
    showToast(`⚠️ Không đồng bộ được Bí Cảnh từ máy chủ: ${serverState?.error || 'Lỗi mạng'}`, 'warn');
    requestLeaveDungeon100Portal(G).catch(() => {});
    return false;
  }

  G.clearCrimeAndAggro?.();
  G.overworldCache = { x: G.P.x, y: G.P.y, E: G.E, B: G.B, rings: G.groundRings };
  const dg = buildDungeon100FloorFromServer(dungeonDef, serverState, instance);
  G.dungeon = dg;
  G.E = dg.enemies;
  G.B = [];
  G.groundRings = [];
  G.pendingNpcInteract = null;
  if (G.P.mounted) G.P.mounted = false;
  G.P.x = dg.spawnX ?? dg.entry.x;
  G.P.y = dg.spawnY ?? dg.entry.y;
  if (dg.ghostMode) {
    G.P.isSpectating = true;
    G.P.hp = 0;
    G.P.inv = 9999;
  } else {
    G.P.isSpectating = false;
  }
  G.syncCompanions?.();
  startServerDungeonAiLoop(G);
  broadcastForcePosSync(G, 'enter_dungeon');
  if (typeof window !== 'undefined') {
    syncDungeonHudBar(G, window.innerWidth || 1280, window.innerHeight || 720);
  }
  G.say(`🌀 Đã vào [${dungeonDef.name}] (Tầng ${dg.floor}/${dg.maxFloors} · Đồng bộ Server · Tối đa ${dungeonDef.maxPlayers} người)!`, 4.5);
  audio.playSkill?.();
  return true;
}

/**
 * Post-Clear Reward & Server-Auth Chest Opening Screen!
 */
export function openDungeon100RewardModal(G, settlement, dungeonDef) {
  if (!G || !G.P || !settlement) return;
  const P = G.P;
  const mine = settlement.my_claim;
  const board = Array.isArray(settlement.leaderboard) ? settlement.leaderboard : [];

  // Apply granted reward directly once
  let grantedItemName = '';
  if (mine && !mine._appliedToPlayer && mine.reward_tier !== 'afk_zero' && mine.reward_tier !== 'cheat_revoked') {
    mine._appliedToPlayer = true;
    // STRICT SPIRIT STONE CAP: No hidden settlement gold bonus; all Dungeon Spirit Stones come strictly from Server mob drops & Boss Chests!
    P.pot = (P.pot || 0) + (mine.pills || 0);
    if (mine.item_rarity && mine.item_rarity !== 'none') {
      const itTier = RARITY_TO_ITEM_TIER[mine.item_rarity] || 1;
      const it = makeItem(itTier);
      if (addItemToBag(P, it)) grantedItemName = it.n;
      // Bonus chance for a World Manual matching reward tier
      if (mine.reward_tier === 'main_chest' && dungeonDef?.tier >= 3) {
        const rolled = rollRandomWorldManual({ pool: 'new300' });
        if (rolled && rolled.manual && Array.isArray(P.ownedManuals) && !P.ownedManuals.includes(rolled.manual.id)) {
          P.ownedManuals.push(rolled.manual.id);
          grantedItemName += ` + Bí Kíp [${rolled.manual.n}]`;
        }
      }
    }
    G.autoSave?.('dungeon_clear');
    audio.playLevelUp?.();
  }

  const chestImg = mine?.reward_tier === 'main_chest'
    ? 'chest_reward_divine'
    : mine?.reward_tier === 'top_4_10'
      ? 'chest_reward_elite'
      : 'chest_reward_basic';
  const rarInfo = RARITY_LABELS[mine?.item_rarity || 'none'] || RARITY_LABELS.none;
  const tierHeadline = mine?.reward_tier === 'main_chest'
    ? '👑 RƯƠNG CHÍNH (Top 1–3 / Trảm Thủ Hợp Lệ)'
    : mine?.reward_tier === 'top_4_10'
      ? '🏅 THƯỞNG TOP 4 – TOP 10 (Tối đa Cấp Cao)'
      : mine?.reward_tier === 'top_11_40'
        ? '🎁 QUÀ THAM CHIẾN TOP 11 – 40 (Tối đa Cấp Hiếm)'
        : mine?.reward_tier === 'afk_zero'
          ? '⚠️ CỐNG HIẾN DƯỚI 1% (AFK) — 0 PHẦN THƯỞNG'
          : '🚫 PHÁT HIỆN BẤT THƯỜNG — HỦY THƯỞNG';

  const rowsHtml = board.slice(0, 20).map((r) => {
    const tag = r.reward_tier === 'main_chest'
      ? `<span style="color:#A31616;font-weight:800">Rương Chính${r.killer_qualified ? ' · ⚔️Trảm Thủ' : ''}</span>`
      : r.reward_tier === 'top_4_10'
        ? '<span style="color:#146630;font-weight:700">Top 4–10</span>'
        : r.reward_tier === 'top_11_40'
          ? '<span style="color:#104B8C;font-weight:700">Tham Chiến</span>'
          : '<span style="color:#5C4728;font-weight:700">AFK (0 quà)</span>';
    return `<tr style="border-bottom:1px solid #E2CE94">
      <td style="padding:5px 6px;font-weight:800;color:#3B1E06">#${r.rank}</td>
      <td style="padding:5px 6px;color:#1D1409;font-weight:700">${escapeHtml(r.player_name)}</td>
      <td style="padding:5px 6px;text-align:right;color:#1D1409">${(r.contribution_score || 0).toLocaleString('vi-VN')}</td>
      <td style="padding:5px 6px">${tag}</td>
      <td style="padding:5px 6px;text-align:right;color:#875000;font-weight:700">+${(r.gold || 0).toLocaleString('vi-VN')} LT</td>
    </tr>`;
  }).join('');

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:10px;height:100%">
      <div style="display:flex;gap:12px;align-items:center;padding:10px 12px;border-radius:8px;background:#FFFDF4;border:2px solid #A88032">
        <img src="assets/sprites/${chestImg}.png" alt="Rương thưởng" style="width:60px;height:60px;image-rendering:pixelated;flex-shrink:0">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:800;color:#7C1D12">${tierHeadline}</div>
          <div style="font-size:12px;color:#1D1409;margin-top:3px">
            Hạng: <b>#${mine?.rank || 1}</b> · Cống hiến: <b>${(mine?.contribution_score || 0).toLocaleString('vi-VN')}</b> ·
            Phẩm vật phẩm: <span style="padding:1px 6px;border-radius:4px;font-weight:800;background:${rarInfo.bg};color:${rarInfo.col}">${rarInfo.label}</span>
          </div>
          <div style="font-size:12px;color:#146630;font-weight:700;margin-top:3px">
            Nhận: +${(mine?.gold || 0).toLocaleString('vi-VN')} Linh Thạch · +${mine?.pills || 0} Đan Dược${grantedItemName ? ` · ${escapeHtml(grantedItemName)}` : ''}
          </div>
        </div>
        <button type="button" class="ui-btn ui-btn-gold" id="d100ExitBtn">🚪 Rời Bí Cảnh</button>
      </div>
      <div class="ui-scroll" style="flex:1;background:#FFFDF4;border:1px solid #C29F52;border-radius:6px;padding:6px">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#F5E5A4;color:#3B1E06;text-align:left">
              <th style="padding:6px">Hạng</th>
              <th style="padding:6px">Tu Sĩ</th>
              <th style="padding:6px;text-align:right">Cống Hiến</th>
              <th style="padding:6px">Suất Quà</th>
              <th style="padding:6px;text-align:right">Linh Thạch</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  openPage(G, {
    id: 'dungeon100_reward',
    title: `🏆 Tổng Kết — ${dungeonDef ? dungeonDef.name : 'Bí Cảnh'}`,
    subtitle: 'Kết quả & roll rương xác thực chuẩn server (chống đúp rương, chống AFK & chống KS)',
    bodyHtml,
    onMount(root) {
      root.querySelector('#d100ExitBtn')?.addEventListener('click', () => {
        closeAllPages(G);
        G.exitDungeon?.(false);
      });
    },
  });
}

