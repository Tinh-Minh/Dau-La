// ============================================================================
// PC MMORPG RIGHT-SIDE HUD DOCK CONTROLLER (`pcRightHudDock.js` — v2.14.5)
//
// Strictly active on PC Desktop wide screens (`mode === 'pc'` && `VW >= 1024px`).
// Manages:
//   1. `#pcMinimapRail` (vertical utility buttons hugging Minimap left edge)
//   2. `#pcRightActivityBar` (compact collapsible activity row under Minimap)
//   3. `#pcRightDock` (collapsible 2-tab `Theo dõi N.Vụ | Hoạt Động` dock)
//   4. `#pcBottomRightSys` (compact collapsible system icon strip bottom-right)
// Zero impact on Mobile (`800x360`, `390x844`) or Top-Left Blood/Status Bar!
// ============================================================================

import { MAIN_QUESTS } from '../config/quests.js';
import { NPCS } from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { escapeHtml } from '../core/sanitize.js';
import { getAllOpenWorldSects } from './openWorldSect.js';

export const PC_HUD_STATE_KEY = 'pc_hud_state_v2';

function readPcHudStateV2() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(PC_HUD_STATE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function writePcHudStateV2(patch) {
  try {
    if (typeof localStorage === 'undefined') return;
    const cur = readPcHudStateV2();
    localStorage.setItem(PC_HUD_STATE_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch { /* ignore */ }
}

let _activeTab = 'quest'; // 'quest' | 'activity'
let _dockCollapsed = false;
let _dockAlphaMode = 'default'; // 'default' | 'solid' | 'ghost'
let _actCollapsed = false;
let _sysCollapsed = false;
let _lastSig = '';
let _bound = false;

export function getPcRightHudState() {
  return {
    activeTab: _activeTab,
    dockCollapsed: _dockCollapsed,
    dockAlphaMode: _dockAlphaMode,
    actCollapsed: _actCollapsed,
    sysCollapsed: _sysCollapsed,
  };
}

function buildQuestTabHtml(G) {
  const P = G?.P;
  if (!P) return '';
  const q = MAIN_QUESTS[G.qi];
  const mainTitle = G.done
    ? 'Thần Vực Hỗn Nguyên (Tối Thượng)'
    : (q ? q.n : 'Hành Tẩu Giang Hồ');
  const mainDesc = G.done
    ? 'Khám phá Thần Vực & chinh phục 100 Bí Cảnh.'
    : !q
      ? 'Tiếp tục tu luyện và nâng cao cảnh giới.'
      : G.qs === 0
        ? `Gặp ${NPCS[q.g]?.nm || 'NPC'} nhận nhiệm vụ`
        : G.qs === 2
          ? `Quay về gặp ${NPCS[q.g]?.nm || 'NPC'} trả nhiệm vụ`
          : `Tiến độ: ${q.t === 'lv' ? P.lv : (G.pr || 0)} / ${q.k}`;

  const mainDone = G.qs === 2;
  const zoneName = G.inSect
    ? `⛩️ ${P.sect?.name || 'Sơn Môn'}`
    : G.inHomestead
      ? '🏡 Gia Viên Cá Nhân'
      : G.inCelestialRealm
        ? '☁️ Thánh Thiên Giới'
        : G.dungeon
          ? `🌀 ${G.dungeon.baseName || G.dungeon.name} (T${G.dungeon.floor || 1}/${G.dungeon.maxFloors || 8})`
          : `🗺️ ${G.zn || 'Thiên Thành'}`;

  const activeSideQuests = Array.isArray(P.sideQuests) ? P.sideQuests.filter((sq) => sq && !sq.done).slice(0, 2) : [];
  const sideHtml = activeSideQuests.length
    ? activeSideQuests.map((sq) => `
        <div class="prd-card" data-prd-open="qlog" title="Bấm mở Nhật Ký Nhiệm Vụ">
          <div class="prd-title"><span>📌 ${escapeHtml(sq.n || sq.title || 'Nhiệm Vụ Phụ')}</span></div>
          <div class="prd-sub">${escapeHtml(sq.desc || `${sq.pr || 0}/${sq.k || 1}`)}</div>
        </div>`).join('')
    : '';

  return `
    <div class="prd-card" data-prd-open="qlog" title="Bấm mở chi tiết Nhiệm Vụ (L)">
      <div class="prd-title">
        <span>📜 Chính Tuyến</span>
        <span class="${mainDone ? 'prd-badge-ok' : ''}">${mainDone ? 'Hoàn thành' : 'Đang làm'}</span>
      </div>
      <div class="prd-sub"><b>${escapeHtml(mainTitle)}</b></div>
      <div class="prd-meta">${escapeHtml(mainDesc)}</div>
    </div>
    ${sideHtml}
    <div class="prd-card" data-prd-open="wmap" title="Bấm mở Bản Đồ Lớn">
      <div class="prd-title"><span>📍 Khu Vực Hiện Tại</span></div>
      <div class="prd-sub">${escapeHtml(zoneName)}</div>
      <div class="prd-meta">Tọa độ: (${Math.round((P.x || 0) / 10)}, ${Math.round((P.y || 0) / 10)}) · Bấm mở Bản Đồ</div>
    </div>
  `;
}

function buildActivityTabHtml(G) {
  const P = G?.P;
  if (!P) return '';
  const blocks = [];

  // 1. Live Dungeon Progress & Top Cống Hiến
  if (G.dungeon && G.dungeon.isDungeon100) {
    const dg = G.dungeon;
    const aliveMobs = (dg.enemies || []).filter((e) => e && !e.dead && !e.boss).length;
    const boss = (dg.enemies || []).find((e) => e && !e.dead && e.boss);
    const sorted = [...(dg.contributions?.values() || [])]
      .map((c) => ({ name: c.player_name || 'Tu Sĩ', score: Number(c.total_score) || 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const topStr = sorted.length
      ? sorted.map((r, i) => `#${i + 1} ${escapeHtml(r.name.slice(0, 10))} (${r.score.toLocaleString('vi-VN')})`).join(' · ')
      : 'Chưa có cống hiến';
    blocks.push(`
      <div class="prd-card" data-prd-open="dungeons100">
        <div class="prd-title"><span>🌀 ${escapeHtml(dg.baseName || 'Bí Cảnh')}</span><span>T${dg.floor || 1}/${dg.maxFloors || 8}</span></div>
        <div class="prd-sub">Quái còn: <b>${aliveMobs}</b> · Boss: <span class="${boss ? 'prd-badge-warn' : 'prd-badge-ok'}">${boss ? 'Đang trấn giữ' : 'Đã hạ'}</span></div>
        <div class="prd-meta">🏆 ${topStr}</div>
      </div>
    `);
  }

  // 2. Party Status (X/5)
  const members = Array.isArray(G.partyMembers) ? G.partyMembers : [];
  blocks.push(`
    <div class="prd-card" data-prd-open="party">
      <div class="prd-title"><span>👥 Tổ Đội</span><span>${members.length}/5</span></div>
      <div class="prd-sub">${members.length >= 2 ? escapeHtml(members.map((m) => m.name).slice(0, 3).join(', ')) : 'Chưa gia nhập Tổ Đội'}</div>
      <div class="prd-meta">${members.length >= 2 ? 'Đã kích hoạt chia Tu Vi & Chat Nhóm' : 'Bấm người chơi khác để Mời Tổ Đội'}</div>
    </div>
  `);

  // 3. Sect / Flag Status
  const sects = typeof getAllOpenWorldSects === 'function' ? (getAllOpenWorldSects() || []) : [];
  const mySectName = P.sect?.name || '';
  blocks.push(`
    <div class="prd-card" data-prd-open="sect">
      <div class="prd-title"><span>⛩️ Sơn Môn &amp; Cắm Cờ</span><span>${sects.length} phái</span></div>
      <div class="prd-sub">${mySectName ? `Thuộc: <b>${escapeHtml(mySectName)}</b>` : 'Chưa lập / gia nhập Sơn Môn'}</div>
      <div class="prd-meta">Bấm mở quản lý Sơn Môn &amp; Thủ Thành</div>
    </div>
  `);

  // 4. Open Dungeons shortcut
  if (!G.dungeon) {
    blocks.push(`
      <div class="prd-card" data-prd-open="dungeons100">
        <div class="prd-title"><span>🌀 Sảnh 100 Bí Cảnh</span><span class="prd-badge-ok">Mở</span></div>
        <div class="prd-sub">Săn Boss B4–B5 rơi Bí Kíp Triệu Hồi Khô Lâu</div>
        <div class="prd-meta">Bấm xem danh sách cổng đang mở</div>
      </div>
    `);
  }

  // 5. LiveOps Mailbox, Daily Check-In & Global Leaderboard quick access
  blocks.push(`
    <div class="prd-card" data-prd-open="checkin">
      <div class="prd-title"><span>🎁 Điểm Danh &amp; Mã Quà</span><span class="prd-badge-ok">Mỗi ngày</span></div>
      <div class="prd-sub">Chuỗi 7 ngày nhận Trúc Cơ Đan &amp; nhập Giftcode</div>
      <div class="prd-meta">Bấm mở Điểm Danh · Hộp Thư · Bảng Xếp Hạng</div>
    </div>
  `);

  // 6. PK Red Mode, Global Bounty Board & Black Market quick access
  blocks.push(`
    <div class="prd-card" data-prd-open="bounty">
      <div class="prd-title"><span>☠️ Truy Nã &amp; Đồ Sát</span><span>${G.pkMode === 'pk' ? '⚔️ PK Đỏ' : '🕊️ Hòa Bình'}</span></div>
      <div class="prd-sub">Sát Khí: <b>${P.pkKarma || 0}</b> · Huyết Châu: <b>${P.bloodPearls || 0}</b></div>
      <div class="prd-meta">Bấm mở Lệnh Truy Nã · Chợ Đen · Đổi chế độ PK</div>
    </div>
  `);

  return blocks.join('');
}

export function initPcRightHudDock(G, dispatchAction) {
  if (typeof document === 'undefined' || _bound) return;
  _bound = true;

  // Fresh v2 persistence key (`pc_hud_state_v2`) -> GUARANTEED OPEN by default on v2.14.6!
  const saved = readPcHudStateV2();
  _activeTab = saved.activeTab === 'activity' ? 'activity' : 'quest';
  _dockCollapsed = saved.dockCollapsed === true;
  _actCollapsed = saved.actCollapsed === true;
  _sysCollapsed = saved.sysCollapsed === true;
  _dockAlphaMode = ['default', 'solid', 'ghost'].includes(saved.dockAlphaMode) ? saved.dockAlphaMode : 'default';

  const dock = document.getElementById('pcRightDock');
  const actBar = document.getElementById('pcRightActivityBar');
  const sysBar = document.getElementById('pcBottomRightSys');
  const rail = document.getElementById('pcMinimapRail');

  if (actBar) {
    actBar.classList.toggle('is-collapsed', _actCollapsed);
    const ab = actBar.querySelector('#pcActToggleBtn');
    if (ab) ab.textContent = _actCollapsed ? '◀' : '▶';
  }
  if (sysBar) {
    sysBar.classList.toggle('is-collapsed', _sysCollapsed);
    const sb = sysBar.querySelector('#pcSysToggleBtn');
    if (sb) sb.textContent = _sysCollapsed ? '«' : '»';
  }
  if (dock) {
    dock.classList.toggle('is-collapsed', _dockCollapsed);
    dock.classList.toggle('is-solid', _dockAlphaMode === 'solid');
    dock.classList.toggle('is-ghost', _dockAlphaMode === 'ghost');
    const cb = dock.querySelector('#pcDockCollapseBtn');
    if (cb) cb.textContent = _dockCollapsed ? '◀ Nhiệm Vụ' : '—';
    dock.querySelectorAll('[data-prd-tab]').forEach((t) => t.classList.toggle('active', t.dataset.prdTab === _activeTab));
  }

  const wireDataK = (container) => {
    if (!container) return;
    container.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.id === 'pcActToggleBtn') {
        audio.playUI();
        _actCollapsed = !_actCollapsed;
        actBar.classList.toggle('is-collapsed', _actCollapsed);
        b.textContent = _actCollapsed ? '◀' : '▶';
        b.title = _actCollapsed ? 'Mở rộng hàng hoạt động' : 'Thu gọn hàng hoạt động';
        writePcHudStateV2({ actCollapsed: _actCollapsed });
        return;
      }
      if (b.id === 'pcSysToggleBtn') {
        audio.playUI();
        _sysCollapsed = !_sysCollapsed;
        sysBar.classList.toggle('is-collapsed', _sysCollapsed);
        b.textContent = _sysCollapsed ? '«' : '»';
        b.title = _sysCollapsed ? 'Mở rộng nút hệ thống' : 'Thu gọn nút hệ thống';
        writePcHudStateV2({ sysCollapsed: _sysCollapsed });
        return;
      }
      if (b.dataset.k && typeof dispatchAction === 'function') {
        audio.playUI();
        dispatchAction(b.dataset.k);
      }
    });
  };

  wireDataK(rail);
  wireDataK(actBar);
  wireDataK(sysBar);

  if (dock) {
    dock.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (b) {
        if (b.dataset.prdTab) {
          audio.playUI();
          _activeTab = b.dataset.prdTab === 'activity' ? 'activity' : 'quest';
          dock.querySelectorAll('[data-prd-tab]').forEach((t) => {
            t.classList.toggle('active', t.dataset.prdTab === _activeTab);
          });
          writePcHudStateV2({ activeTab: _activeTab });
          _lastSig = '';
          syncPcRightHudDock(G, true);
          return;
        }
        if (b.id === 'pcDockCollapseBtn') {
          audio.playUI();
          _dockCollapsed = !_dockCollapsed;
          dock.classList.toggle('is-collapsed', _dockCollapsed);
          b.textContent = _dockCollapsed ? '◀ Nhiệm Vụ' : '—';
          b.title = _dockCollapsed ? 'Mở lại bảng theo dõi' : 'Thu gọn bảng theo dõi';
          writePcHudStateV2({ dockCollapsed: _dockCollapsed });
          return;
        }
        if (b.id === 'pcDockAlphaBtn') {
          audio.playUI();
          _dockAlphaMode = _dockAlphaMode === 'default' ? 'solid' : _dockAlphaMode === 'solid' ? 'ghost' : 'default';
          dock.classList.toggle('is-solid', _dockAlphaMode === 'solid');
          dock.classList.toggle('is-ghost', _dockAlphaMode === 'ghost');
          writePcHudStateV2({ dockAlphaMode: _dockAlphaMode });
          return;
        }
      }
      const card = ev.target.closest('[data-prd-open]');
      if (card && typeof dispatchAction === 'function') {
        const target = card.dataset.prdOpen;
        audio.playUI();
        if (target === 'qlog' || target === 'wmap' || target === 'dungeons100' || target === 'sect') {
          dispatchAction(target);
        }
      }
    });
  }
}

export function syncPcRightHudDock(G, force = false) {
  if (typeof document === 'undefined' || !G || !G.P) return;
  if (G.controlMode !== 'pc' || (typeof window !== 'undefined' && window.innerWidth < 1024)) return;

  // Sync Zoom label, Mute icon, Mode icon, Profile statPts badge & Comp button
  const zoomLbl = document.getElementById('pcRailZoomLbl');
  if (zoomLbl && G.cam) {
    const zTxt = `${(G.cam.zoom || 1).toFixed(1)}×`;
    if (zoomLbl.textContent !== zTxt) zoomLbl.textContent = zTxt;
  }
  const railMute = document.getElementById('pcRailMuteBtn');
  if (railMute) {
    const mTxt = audio.muted ? '🔇' : '🔊';
    if (railMute.textContent !== mTxt) railMute.textContent = mTxt;
  }
  const sysProfBadge = document.getElementById('pcSysProfBadge');
  if (sysProfBadge) {
    const pts = G.P.statPts || 0;
    sysProfBadge.hidden = pts <= 0;
    if (pts > 0) sysProfBadge.textContent = `+${pts}`;
  }
  const sysCompBtn = document.getElementById('pcSysCompBtn');
  if (sysCompBtn) {
    sysCompBtn.hidden = !G.companions || G.companions.length === 0;
  }

  // Sync Mid-Right Dock body with dirty-flag guard (0 needless DOM churn!)
  const dock = document.getElementById('pcRightDock');
  const body = document.getElementById('pcDockBody');
  if (!dock || !body || _dockCollapsed) return;

  const P = G.P;
  const dg = G.dungeon;
  const dgSig = dg ? `${dg.id}:${dg.floor}:${(dg.enemies || []).filter((e) => e && !e.dead).length}` : 'none';
  const sig = `${_activeTab}|${G.qi}|${G.qs}|${G.pr}|${G.done ? 1 : 0}|${G.zn || ''}|${Math.round((P.x || 0) / 40)}|${Math.round((P.y || 0) / 40)}|${(G.partyMembers || []).length}|${P.sect?.name || ''}|${dgSig}`;
  if (!force && sig === _lastSig) return;
  _lastSig = sig;

  body.innerHTML = _activeTab === 'activity' ? buildActivityTabHtml(G) : buildQuestTabHtml(G);
}
