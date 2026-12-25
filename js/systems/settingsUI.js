import { audio } from '../core/audio.js';
import { getAppVersionInfo, checkForGameUpdate, promptInstallMobileApp } from '../core/autoUpdater.js';
import { getOtaStatus, checkAndApplyOtaUpdate, getUiScale, applyUiScale, toggleAppFullscreen } from '../core/otaUpdater.js';
import { getCloudStatus } from '../services/supabaseCloud.js';
import { getSmartSaveStatus, saveNowMilestone } from '../core/smartSaveManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab, isMobilePopupViewport } from '../core/uiManager.js';

const KEYBINDING_ROWS = [
  { keys: 'W A S D / Mũi tên', action: 'Di chuyển nhân vật' },
  { keys: 'Click Trái', action: 'Đánh thường theo hướng con trỏ chuột (PC)' },
  { keys: 'Giữ 1 – 6', action: 'Định vị & tung Kỹ Năng Ô 1 đến Ô 6' },
  { keys: 'Giữ 7 hoặc Q', action: 'Định vị & tung Tuyệt Kỹ / Bí Kíp (Ô 7)' },
  { keys: 'Space / Shift', action: 'Lướt né nhanh' },
  { keys: 'V', action: 'Bật / Tắt Khinh Công Ngự Phong vượt Biển Lớn' },
  { keys: 'E / F', action: 'Tương tác NPC, Nhặt vật phẩm, Hấp thụ Hồn Hoàn' },
  { keys: 'R', action: 'Triệu hồi / Xuống Thú Cưỡi' },
  { keys: 'H', action: 'Dùng nhanh Đan Hồi Huyết' },
  { keys: 'M', action: 'Ngồi Thiền tu luyện tăng Tu Vi' },
  { keys: 'B', action: 'Đột phá Cảnh Giới khi đủ Tu Vi' },
  { keys: 'I', action: 'Mở Túi Đồ & Kho Đồ Cá Nhân' },
  { keys: 'C', action: 'Mở Hồ Sơ & Thuộc Tính Nhân Vật' },
  { keys: 'K', action: 'Mở Võ Học (23 Phái · 15/15 Kỹ Năng · 7 Ô)' },
  { keys: 'Tab', action: 'Mở Bản Đồ Đại Lục & Thánh Thiên Giới' },
  { keys: 'L', action: 'Mở Nhật Ký Nhiệm Vụ & Bí Cảnh' },
  { keys: 'Lăn chuột / + / - / 0', action: 'Thu phóng Camera (0.10× – 3.0×) & về mặc định' },
  { keys: 'Tự động lưu ngầm', action: 'Hệ thống tự đồng bộ ngầm lên máy chủ theo mốc quan trọng & định kỳ 50 giây' },
  { keys: 'ESC', action: 'Quay lại trang trước / Đóng giao diện hiện tại' },
];

export function openSettingsUI(G) {
  if (!G || !G.P) return;

  const render = () => {
    const isMob = isMobilePopupViewport();
    const isMuted = !!audio.muted;
    const ota = getOtaStatus();
    const appV = getAppVersionInfo();
    const ver = ota.version || appV.version;
    const cs = getCloudStatus();
    const ss = getSmartSaveStatus();
    const rowsHtml = KEYBINDING_ROWS.map((r) => `
      <tr>
        <td style="width:42%"><span class="ui-kbd">${r.keys}</span></td>
        <td>${r.action}</td>
      </tr>
    `).join('');

    const bodyHtml = isMob ? `
      <div class="mob-settings-grid">
        <div class="mob-setting-card">
          <div class="mob-setting-card-head">🎮 Chế Độ Điều Khiển</div>
          <div class="mob-setting-card-sub">${G.controlMode === 'pc' ? 'PC (Chuột & Phím)' : 'Mobile (Joystick & Kéo chiêu)'}</div>
          <div class="mob-setting-card-act">
            <button type="button" class="ui-btn ui-btn-gold ui-btn-sm" id="setToggleCtrl" style="flex:1">${G.controlMode === 'pc' ? '🖥 PC' : '📱 Mobile'}</button>
          </div>
        </div>

        <div class="mob-setting-card">
          <div class="mob-setting-card-head">🔊 Âm Thanh &amp; Hiệu Ứng</div>
          <div class="mob-setting-card-sub">${isMuted ? 'Đang tắt tiếng' : 'Đang bật âm thanh'}</div>
          <div class="mob-setting-card-act">
            <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setToggleMute" style="flex:1">${isMuted ? '🔇 Đang tắt' : '🔊 Đang bật'}</button>
          </div>
        </div>

        <div class="mob-setting-card">
          <div class="mob-setting-card-head">🔍 Tỷ Lệ UI &amp; Toàn Màn Hình</div>
          <div class="mob-setting-card-act" style="margin-top:auto">
            <input type="range" id="setUiScaleRange" min="85" max="115" step="5" value="${Math.round(getUiScale() * 100)}" aria-label="Tỷ lệ giao diện" style="flex:1;min-width:60px;accent-color:#8A4B0E;cursor:pointer">
            <span id="setUiScaleVal" style="font-weight:800;font-size:11px;min-width:34px;color:#1D1409">${Math.round(getUiScale() * 100)}%</span>
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setFullscreenBtn">🖥️ Full</button>
          </div>
        </div>

        <div class="mob-setting-card">
          <div class="mob-setting-card-head">🔄 Cập Nhật OTA · v${escapeHtml(ver)}</div>
          <div class="mob-setting-card-sub" id="setStatusMsg">${escapeHtml(ota.shell.label)}</div>
          <div class="mob-setting-card-act">
            <button type="button" class="ui-btn ui-btn-gold ui-btn-xs" id="setCheckUpdBtn" style="flex:1">🔄 Kiểm tra</button>
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setInstallPwaBtn">📲 App</button>
          </div>
        </div>

        <div class="mob-setting-card">
          <div class="mob-setting-card-head">☁️ Máy Chủ Trực Tuyến</div>
          <div class="mob-setting-card-sub">${ss.syncStatus === 'disconnected' ? '🔴 Mất kết nối' : `🟢 Đã kết nối · #${ss.saveRevision} · Tự lưu ngầm`}</div>
          <div class="mob-setting-card-act">
            <span class="ui-page-pill active" style="width:auto;padding:2px 8px;height:24px;font-size:10.5px;display:inline-flex;align-items:center">${escapeHtml(ss.label)}</span>
          </div>
        </div>

        <div class="mob-setting-card" style="border-color:rgba(163,22,22,0.55)">
          <div class="mob-setting-card-head">👤 ${escapeHtml(G.P.name || 'Tu Sĩ')} (Slot ${(G.activeSlot ?? 0) + 1}/3)</div>
          <div class="mob-setting-card-sub">${G.user ? `@${escapeHtml(G.user.username)}` : 'Tài khoản'}</div>
          <div class="mob-setting-card-act">
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setSwitchCharBtn" style="flex:1">🔄 Đổi NV</button>
            <button type="button" class="ui-btn ui-btn-danger ui-btn-xs" id="setLogoutBtn" style="flex:1">🚪 Thoát</button>
          </div>
        </div>
      </div>
    ` : `
      <div class="ui-cols-2-left">
        <section class="ui-panel">
          <div class="ui-panel-title">⚙️ Tùy Chỉnh & Hệ Thống</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">
            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">Chế độ điều khiển</div>
                <div class="ui-city-sub">${G.controlMode === 'pc' ? 'Máy tính (PC): WASD + Chuột nhắm + Hotbar 7 chiêu' : 'Điện thoại (Mobile): Joystick ảo + Kéo thả định vị chiêu'}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-gold ui-btn-sm" id="setToggleCtrl">${G.controlMode === 'pc' ? '🖥 PC' : '📱 Mobile'}</button>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">Âm thanh & Hiệu ứng</div>
                <div class="ui-city-sub">${isMuted ? 'Đang tắt tiếng toàn bộ hiệu ứng âm thanh' : 'Đang bật hiệu ứng chiến đấu & giao diện'}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setToggleMute">${isMuted ? '🔇 Đang tắt' : '🔊 Đang bật'}</button>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">🔍 Tỷ Lệ Giao Diện (UI Scale) &amp; Toàn Màn Hình</div>
                <div class="ui-city-sub">Điều chỉnh cỡ chữ &amp; khung bảng từ 85% đến 115% (giữ nguyên tâm ngắm bản đồ)</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <input type="range" id="setUiScaleRange" min="85" max="115" step="5" value="${Math.round(getUiScale() * 100)}" aria-label="Tỷ lệ giao diện" style="width:110px;accent-color:#8A4B0E;cursor:pointer">
                <span id="setUiScaleVal" style="font-weight:700;min-width:42px;color:#1D1409">${Math.round(getUiScale() * 100)}%</span>
                <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setFullscreenBtn">🖥️ Toàn màn hình</button>
              </div>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">Bản Cập Nhật Nóng OTA &amp; Nền Tảng</div>
                <div class="ui-city-sub" id="setVerLbl">${(() => {
                  const ota = getOtaStatus();
                  const appV = getAppVersionInfo();
                  const ver = ota.version || appV.version;
                  const bld = ota.build || appV.build;
                  return `Phiên bản v${escapeHtml(ver)}${bld ? ` (${escapeHtml(bld)})` : ''} · Nền tảng & Vỏ: <b>${escapeHtml(ota.shell.label)}</b> · Kiểm tra OTA tự động mỗi 10 phút`;
                })()}</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="ui-btn ui-btn-gold ui-btn-sm" id="setCheckUpdBtn">🔄 Kiểm tra cập nhật ngay</button>
                <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setInstallPwaBtn">📲 Cài App</button>
              </div>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">☁️ Máy Chủ Đấu Tu Đại Lục (100% Online)</div>
                <div class="ui-city-sub">${(() => {
                  const cs = getCloudStatus();
                  const ss = getSmartSaveStatus();
                  if (ss.syncStatus === 'session_replaced') return '🔴 Tài khoản đã được đăng nhập ở nơi khác — Phiên hiện tại đã ngắt kết nối.';
                  if (ss.syncStatus === 'disconnected') return '🔴 Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng.';
                  return `🟢 Đang kết nối máy chủ (${cs.projectRef} · #${ss.saveRevision}) · Tự động lưu ngầm theo mốc & định kỳ`;
                })()}</div>
              </div>
              <span class="ui-page-pill active" style="width:auto;min-width:max-content;padding:5px 12px;font-size:11.5px;white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;gap:4px">${escapeHtml(getSmartSaveStatus().label)}</span>
            </div>

            <div class="ui-city-item" style="margin-top:8px;border-color:rgba(163,22,22,0.45)">
              <div class="ui-city-info">
                <div class="ui-city-name">Tài khoản hiện tại</div>
                <div class="ui-city-sub">${G.user ? `👤 ${escapeHtml(G.user.displayName)} (@${escapeHtml(G.user.username)})` : 'Chưa đăng nhập'} · Nhân vật: <b>${escapeHtml(G.P.name || 'Tu Sĩ')}</b> (Slot ${(G.activeSlot ?? 0) + 1}/3)</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setSwitchCharBtn">🔄 Đổi Nhân Vật (3 Slot)</button>
                <button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="setLogoutBtn">🚪 Đăng Xuất</button>
              </div>
            </div>

            <div id="setStatusMsg" style="font-size:12px;color:#1E6B3A;min-height:18px"></div>
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">⌨️ Bảng Phím Tắt Chuẩn (Đồng Bộ 100% Thực Tế)</div>
          <div class="ui-scroll">
            <table class="ui-kbd-table">
              <thead>
                <tr><th>Phím / Thao tác</th><th>Chức năng</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'settings',
      icon: '⚙️',
      title: 'Cài Đặt & Hệ Thống',
      mobileTitle: 'Cài Đặt',
      subtitle: 'Điều khiển PC / Mobile, Âm thanh, Cập nhật OTA & Bảng Phím Tắt',
      theme: 'ink',
      tabs: getCharacterNavTabs(G.P),
      activeTab: 'settings',
      onTab: (tabId) => {
        if (tabId === 'settings') return;
        handleCharacterNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Tiến trình nhân vật được tự động đồng bộ ngầm lên máy chủ.</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      reopen: () => openSettingsUI(G),
      onMount: (pageEl) => {
        const msgEl = pageEl.querySelector('#setStatusMsg');
        const ctrlBtn = pageEl.querySelector('#setToggleCtrl');
        if (ctrlBtn) {
          ctrlBtn.onclick = () => {
            audio.playUI();
            G.toggleControlMode?.();
            render();
          };
        }
        const muteBtn = pageEl.querySelector('#setToggleMute');
        if (muteBtn) {
          muteBtn.onclick = () => {
            const muted = audio.toggleMute();
            if (typeof G.refreshSkillButtons === 'function') {
              G.refreshSkillButtons();
            } else {
              document.querySelectorAll('[data-k="mute"]').forEach((el) => {
                const lblEl = el.querySelector('.btn-lbl');
                if (lblEl) lblEl.textContent = muted ? 'Âm: Tắt' : 'Âm: Bật';
                else if (el.classList.contains('pc-only') || el.closest('#topTools')) el.textContent = muted ? '🔇' : '🔊';
              });
            }
            render();
          };
        }
        const scaleRange = pageEl.querySelector('#setUiScaleRange');
        const scaleValEl = pageEl.querySelector('#setUiScaleVal');
        if (scaleRange) {
          scaleRange.oninput = () => {
            const pct = Math.round(applyUiScale(Number(scaleRange.value)) * 100);
            if (scaleValEl) scaleValEl.textContent = `${pct}%`;
            if (msgEl) msgEl.textContent = `✓ Đã đặt tỷ lệ giao diện ${pct}% (tự lưu).`;
            G.scheduleDebouncedSave?.('ui_scale', 1500);
          };
        }
        const fsBtn = pageEl.querySelector('#setFullscreenBtn');
        if (fsBtn) {
          fsBtn.onclick = async () => {
            audio.playUI();
            const r = await toggleAppFullscreen();
            if (msgEl) {
              msgEl.textContent = r.ok
                ? (r.fullscreen ? '✓ Đã bật chế độ Toàn màn hình.' : '✓ Đã thoát chế độ Toàn màn hình.')
                : '⚠️ Trình duyệt không cho phép chuyển toàn màn hình lúc này.';
            }
          };
        }

        const updBtn = pageEl.querySelector('#setCheckUpdBtn');
        if (updBtn) {
          updBtn.onclick = async () => {
            audio.playUI();
            if (msgEl) msgEl.textContent = 'Đang kiểm tra phiên bản mới (OTA)...';
            const otaRes = await checkAndApplyOtaUpdate(G, { manual: true });
            if (otaRes && otaRes.ok && (otaRes.status === 'update_ready_nonblocking' || otaRes.status === 'updating_and_reloading' || otaRes.status === 'reload_guarded')) {
              if (msgEl) msgEl.textContent = `✨ Đã có bản cập nhật mới v${otaRes.remote?.version} — tải lại trang để áp dụng!`;
              return;
            }
            if (otaRes && otaRes.status === 'shell_upgrade_required') {
              if (msgEl) msgEl.textContent = `⚠️ Cần nâng cấp vỏ ứng dụng tối thiểu v${otaRes.minShellVersion}.`;
              return;
            }
            const r = await checkForGameUpdate(G, { manual: true });
            if (msgEl) {
              if (r.ok && r.hasUpdate) msgEl.textContent = `✨ Đã tìm thấy bản mới v${r.version.version}! Nhấn "Cập nhật ngay" ở thanh trên.`;
              else if (otaRes && otaRes.ok) msgEl.textContent = `✓ Đang ở bản mới nhất v${otaRes.remote?.version || getOtaStatus().version}.`;
              else if (r.ok) msgEl.textContent = `✓ Đang ở bản mới nhất v${r.version.version} (${r.version.build}).`;
              else msgEl.textContent = '⚠️ Chưa kiểm tra được bản cập nhật lúc này (offline).';
            }
          };
        }
        const instBtn = pageEl.querySelector('#setInstallPwaBtn');
        if (instBtn) {
          instBtn.onclick = async () => {
            audio.playUI();
            const r = await promptInstallMobileApp(G);
            if (msgEl && r.reason === 'manual_install_hint') {
              msgEl.textContent = '📲 Trên điện thoại: mở menu trình duyệt (⋮ hoặc Chia sẻ) → "Thêm vào màn hình chính".';
            } else if (msgEl && r.alreadyInstalled) {
              msgEl.textContent = '✓ Bạn đang chơi bản App toàn màn hình rồi!';
            }
          };
        }
        const switchBtn = pageEl.querySelector('#setSwitchCharBtn');
        if (switchBtn) {
          switchBtn.onclick = async () => {
            audio.playUI();
            await saveNowMilestone(G, 'switch_slot').catch(() => {});
            closeAllPages(G);
            G.openCharacterSlots?.();
          };
        }
        const logoutBtn = pageEl.querySelector('#setLogoutBtn');
        if (logoutBtn) {
          logoutBtn.onclick = () => {
            audio.playUI();
            closeAllPages(G);
            G.logoutAccount?.();
          };
        }
      },
    });
  };

  render();
}
