import { audio } from '../core/audio.js';
import { saveGameState } from '../core/saveSystem.js';
import { getAppVersionInfo, checkForGameUpdate, promptInstallMobileApp } from '../core/autoUpdater.js';
import { getCloudStatus } from '../services/supabaseCloud.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab } from '../core/uiManager.js';

const KEYBINDING_ROWS = [
  { keys: 'W A S D / Mũi tên', action: 'Di chuyển nhân vật' },
  { keys: 'Click Trái', action: 'Đánh thường theo hướng con trỏ chuột (PC)' },
  { keys: 'Giữ 1 – 6', action: 'Định vị & tung Kỹ Năng Ô 1 đến Ô 6' },
  { keys: 'Giữ 7 hoặc Q', action: 'Định vị & tung Tuyệt Kỹ / Bí Kíp (Ô 7)' },
  { keys: 'Space / Shift', action: 'Lướt né nhanh' },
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
  { keys: 'Nút 💾 (HUD)', action: 'Lưu tiến trình tài khoản thủ công (F5 của trình duyệt sẽ tải lại trang)' },
  { keys: 'ESC', action: 'Quay lại trang trước / Đóng giao diện hiện tại' },
];

export function openSettingsUI(G) {
  if (!G || !G.P) return;

  const render = () => {
    const isMuted = !!audio.muted;
    const rowsHtml = KEYBINDING_ROWS.map((r) => `
      <tr>
        <td style="width:42%"><span class="ui-kbd">${r.keys}</span></td>
        <td>${r.action}</td>
      </tr>
    `).join('');

    const bodyHtml = `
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
                <div class="ui-city-name">Lưu trữ tiến trình</div>
                <div class="ui-city-sub">Tự động lưu định kỳ hoặc nhấn nút Lưu Ngay / nút 💾 trên HUD</div>
              </div>
              <button type="button" class="ui-btn ui-btn-jade ui-btn-sm" id="setSaveNow">💾 Lưu Ngay</button>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">Bản Điện Thoại & Tự Động Cập Nhật</div>
                <div class="ui-city-sub" id="setVerLbl">Phiên bản v${getAppVersionInfo().version} (${getAppVersionInfo().build}) · Tự kiểm tra bản mới mỗi 2 phút</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="ui-btn ui-btn-sec ui-btn-sm" id="setCheckUpdBtn">🔄 Cập nhật</button>
                <button type="button" class="ui-btn ui-btn-gold ui-btn-sm" id="setInstallPwaBtn">📲 Cài App</button>
              </div>
            </div>

            <div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">☁️ Máy Chủ Đám Mây Supabase</div>
                <div class="ui-city-sub">${(() => {
                  const cs = getCloudStatus();
                  if (G.user?.isGuest) return 'Đang ở chế độ Khách (lưu trên trình duyệt · đăng nhập tài khoản để đồng bộ Cloud)';
                  if (cs.hasToken) return `Đã kết nối Cloud (${cs.projectRef}) · Tự đồng bộ Nhân Vật, Chợ, Chat & Lôi Đài`;
                  return 'Chế độ Offline dự phòng · Sẽ tự đồng bộ lên Cloud khi đăng nhập lại';
                })()}</div>
              </div>
              <span class="ui-page-pill active" style="width:auto;min-width:max-content;padding:5px 12px;font-size:11.5px;white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;gap:4px">${getCloudStatus().hasToken ? '🟢 Cloud Online' : '🟡 Local'}</span>
            </div>

            <div class="ui-city-item" style="margin-top:8px;border-color:rgba(255,120,120,0.35)">
              <div class="ui-city-info">
                <div class="ui-city-name">Tài khoản hiện tại</div>
                <div class="ui-city-sub">${G.user ? `👤 ${G.user.displayName} (@${G.user.username})` : 'Chế độ Khách'} · Nhân vật: <b>${G.P.name || 'Tu Sĩ'}</b></div>
              </div>
              <button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="setLogoutBtn">🚪 Đăng Xuất</button>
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
      subtitle: 'Điều khiển PC / Mobile, Âm thanh, Lưu Game & Bảng Phím Tắt',
      theme: 'ink',
      tabs: getCharacterNavTabs(G.P),
      activeTab: 'settings',
      onTab: (tabId) => {
        if (tabId === 'settings') return;
        handleCharacterNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Mọi thay đổi được lưu tự động vào trình duyệt.</span>`,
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
        const saveBtn = pageEl.querySelector('#setSaveNow');
        if (saveBtn) {
          saveBtn.onclick = async () => {
            audio.playUI();
            const ok = await saveGameState(G);
            if (msgEl) msgEl.textContent = ok ? '✓ Đã lưu toàn bộ tiến trình nhân vật & tài khoản!' : '⚠️ Không thể lưu game lúc này.';
          };
        }
        const updBtn = pageEl.querySelector('#setCheckUpdBtn');
        if (updBtn) {
          updBtn.onclick = async () => {
            audio.playUI();
            if (msgEl) msgEl.textContent = 'Đang kiểm tra phiên bản mới...';
            const r = await checkForGameUpdate(G, { manual: true });
            if (msgEl) {
              if (r.ok && r.hasUpdate) msgEl.textContent = `✨ Đã tìm thấy bản mới v${r.version.version}! Nhấn "Cập nhật ngay" ở thanh trên.`;
              else if (r.ok) msgEl.textContent = `✓ Đang ở bản mới nhất v${r.version.version} (${r.version.build}).`;
              else msgEl.textContent = '⚠️ Chưa kiểm tra được bản cập nhật lúc này.';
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
