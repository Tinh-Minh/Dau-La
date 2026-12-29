import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { markCaravanTeleported } from './lifeSkills.js';
import { REGIONS } from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { openAscensionModal, enterCelestialRealm, exitCelestialRealm } from './celestialRealm.js';
import { resetOverworldMonstersToHome } from '../entities/enemy.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import { checkEscapeBlocked } from './pkKarmaSystem.js';

export function unlockCityAt(G, regionId) {
  if (!G.unlockedCities) G.unlockedCities = [0];
  if (!G.unlockedCities.includes(regionId)) {
    G.unlockedCities.push(regionId);
    const r = REGIONS[regionId];
    if (r) {
      G.say(`✦ Đã mở khóa Truyền Tống Trận: ${r.city} (${r.name})!`, 4);
      audio.playPickup();
      G.autoSave();
    }
  }
}

export function findNearestTeleportArray(P) {
  for (const r of REGIONS) {
    if (Math.hypot(P.x - r.tp.x, P.y - r.tp.y) < r.tp.r + 22) {
      return r;
    }
  }
  return null;
}

export function teleportToRegion(G, regionId) {
  const r = REGIONS[regionId];
  if (!r || !G.P) return false;
  const esc = checkEscapeBlocked(G, 'sử dụng Truyền Tống Trận');
  if (esc.blocked) {
    G.say?.(esc.error, 4.0);
    showToast?.(esc.error, 'error');
    return false;
  }
  if (G.inCelestialRealm) exitCelestialRealm(G, false);
  if (G.dungeon) G.exitDungeon(true);
  if (G.inHomestead) G.inHomestead = false;
  if (G.inSect) G.inSect = false;
  markCaravanTeleported(G.P);
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.P.x = r.tp.x;
  G.P.y = r.tp.y + 42;
  G.P.med = false;
  G.P.absorbing = null;
  G.zn = r.city;
  unlockCityAt(G, regionId);
  resetOverworldMonstersToHome(G.E);
  G.syncCompanions();
  G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 120, c: '#4dd0e1', life: 0.85, m: 0.85 });
  audio.playTeleport();
  G.say(`Đã truyền tống đến ${r.city} (${r.name})!`, 3.5);
  G.saveNowMilestone?.('map_transition');
}

export function openTeleportModal(G) {
  if (!G.P || G.D) return;
  const veinRegions = new Set((G.wildVeins || []).map((v) => v.regionId));
  const unlockedList = G.unlockedCities || [0];

  const celestialCard = G.inCelestialRealm
    ? `<div class="ui-city-item" style="border-left:3px solid #4fc3f7">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:#1B5599">🌍 Giáng Lâm Về Hạ Giới (Thiên Thành)</div>
          <div class="ui-city-sub">Rời Thánh Thiên Giới trở về 10 khu vực Đại Lục</div>
        </div>
        <button type="button" data-celestial="exit" class="ui-btn ui-btn-xs ui-btn-gold">Giáng Lâm</button>
      </div>`
    : G.P.ascended
      ? `<div class="ui-city-item" style="border-left:3px solid #ffd54f">
          <div class="ui-city-info">
            <div class="ui-city-name" style="color:#9A6300">☁️ Truyền Tống Lên Thánh Thiên Giới</div>
            <div class="ui-city-sub">Tiên Giới 4200×2800 · 6 Vị Thần Tiên · Địa Mạch +400% Tu Vi</div>
          </div>
          <button type="button" data-celestial="enter" class="ui-btn ui-btn-xs ui-btn-gold">Lên Tiên Giới</button>
        </div>`
      : `<div class="ui-city-item" style="border-left:3px solid #ce93d8">
          <div class="ui-city-info">
            <div class="ui-city-name" style="color:#6B2FA0">✦ Cổng Phi Thăng — Thánh Thiên Giới</div>
            <div class="ui-city-sub">Yêu cầu Độ Kiếp Kỳ tầng 9 (cấp 81) hoặc Trải Nghiệm Nhanh</div>
          </div>
          <button type="button" data-celestial="modal" class="ui-btn ui-btn-xs ui-btn-sec">Mở Đài Phi Thăng</button>
        </div>`;

  const regionRows = REGIONS.map((r) => {
    const unlocked = unlockedList.includes(r.id);
    const hasVein = veinRegions.has(r.id);
    const veinBadge = hasVein ? ' · 🔥 Địa Mạch Hoang Dã' : '';
    return `<div class="ui-city-item" style="border-left:3px solid ${unlocked ? '#69f0ae' : '#9e9688'}">
      <div class="ui-city-info">
        <div class="ui-city-name">${r.city} — ${r.name}${veinBadge}</div>
        <div class="ui-city-sub">${r.rec} · ${unlocked ? 'Đã mở khóa (Miễn phí)' : 'Chưa mở khóa (30 Linh Thạch Hạ Phẩm mở nhanh)'}</div>
      </div>
      <button type="button" data-rid="${r.id}" class="ui-btn ui-btn-xs ${unlocked ? 'ui-btn-jade' : 'ui-btn-gold'}">${unlocked ? 'Dịch Chuyển' : 'Mở & Đi (30 Linh Thạch Hạ Phẩm)'}</button>
    </div>`;
  }).join('');

  openPage(G, {
    id: 'world_teleport',
    icon: '🌀',
    title: 'Truyền Tống Trận Đại Lục',
    subtitle: `Đã mở khóa: ${unlockedList.length}/${REGIONS.length} Thành · Mở nhanh tốn 30 Linh Thạch`,
    theme: 'ink',
    bodyHtml: `
      <div class="ui-grid-2-wide">
        <section class="ui-panel">
          <div class="ui-panel-title">🏙️ 10 Đại Thành & Khu Vực Đại Lục</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${regionRows}</div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">☁️ Cổng Liên Giới & Quy Tắc</div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${celestialCard}
            <div style="font-size:12.5px;color:#524331;line-height:1.6;padding:10px;border-radius:3px;background:#F3E7C9;border:1px solid rgba(212,175,55,0.2)">
              • Thành đã đặt chân tới sẽ được mở khóa truyền tống <b>miễn phí vĩnh viễn</b>.<br>
              • Thành chưa mở khóa có thể mở nhanh với giá <b>30 Linh Thạch</b>.<br>
              • Lưu ý: Truyền tống khi đang chở hàng Thương Hội sẽ không nhận thưởng +25% tự cưỡi thú.
            </div>
          </div>
        </section>
      </div>
    `,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.uiClose || b.dataset.pageClose) return;
        audio.playUI();
        if (b.dataset.celestial) {
          closeAllPages(G);
          if (b.dataset.celestial === 'enter') enterCelestialRealm(G);
          else if (b.dataset.celestial === 'exit') exitCelestialRealm(G, true);
          else openAscensionModal(G);
          return;
        }
        if (b.dataset.rid != null) {
          const rid = +b.dataset.rid;
          const unlocked = unlockedList.includes(rid);
          if (!unlocked) {
            if (G.P.gold < 30) {
              showToast('⚠ Không đủ 30 Linh Thạch để mở nhanh Truyền Tống Trận!', 'error', 3200);
              return;
            }
            G.P.gold -= 30;
          }
          closeAllPages(G);
          teleportToRegion(G, rid);
        }
      };
    },
  });
}
