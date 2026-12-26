import { audio } from '../core/audio.js';
import { getUiScale, applyUiScale, toggleAppFullscreen } from '../core/otaUpdater.js';
import { saveNowMilestone } from '../core/smartSaveManager.js';
import { authService } from '../services/authService.js';
import { normalizeVisibilityPrefs, areAllVisibilityHidden } from '../render/cultivationAuraSystem.js';
import { escapeHtml } from '../core/sanitize.js';
import { closeAllPages, isMobilePopupViewport } from '../core/uiManager.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';

const KEYBINDING_ROWS = [
  { keys: 'W A S D / Mũi tên', action: 'Di chuyển nhân vật 8 hướng' },
  { keys: 'Click Trái', action: 'Đánh thường theo hướng con trỏ chuột' },
  { keys: '1 – 6', action: 'Định vị & tung Kỹ Năng Ô 1 đến Ô 6 theo chuột' },
  { keys: '7 / Q', action: 'Tung Tuyệt Kỹ / Bí Kíp (Ô 7)' },
  { keys: 'Space / Shift', action: 'Lướt né' },
  { keys: 'V', action: 'Bật / Tắt Khinh Công' },
  { keys: 'E / F', action: 'Tương tác NPC, Nhặt đồ, Hấp thụ Hồn Hoàn' },
  { keys: 'R', action: 'Triệu hồi / Xuống Thú Cưỡi' },
  { keys: 'H', action: 'Dùng Đan Hồi Huyết' },
  { keys: 'M', action: 'Ngồi Thiền tu luyện' },
  { keys: 'B', action: 'Đột phá Cảnh Giới' },
  { keys: 'I', action: 'Bối Bao & Kho' },
  { keys: 'C', action: 'Nhân Vật & Thuộc Tính' },
  { keys: 'K', action: 'Võ Học & Kỹ Năng' },
  { keys: 'Tab', action: 'Bản Đồ Đại Lục' },
  { keys: 'L', action: 'Nhiệm Vụ' },
  { keys: 'Lăn chuột / + / - / 0', action: 'Thu phóng Camera' },
  { keys: 'ESC', action: 'Đóng cửa sổ' },
];

export function openSettingsUI(G) {
  if (!G || !G.P) return;

  const render = () => {
    const isMob = isMobilePopupViewport();
    const isMuted = !!audio.muted;
    const vis = normalizeVisibilityPrefs(G.P.visibilityPrefs);
    G.P.visibilityPrefs = vis;
    const allHidden = areAllVisibilityHidden(vis);
    const scalePct = Math.round(getUiScale() * 100);
    const rowsHtml = KEYBINDING_ROWS.map((r) => `
      <tr>
        <td style="width:42%"><span class="ui-kbd">${r.keys}</span></td>
        <td>${r.action}</td>
      </tr>
    `).join('');

    const bodyHtml = isMob ? `
      <div class="mob-settings-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto 1fr;gap:6px;height:100%">
        <div class="mob-setting-card" style="gap:5px">
          <div class="mob-setting-card-head">Âm Thanh &amp; Hiển Thị</div>
          <div class="mob-setting-card-act" style="gap:4px">
            <button type="button" class="ui-btn ui-btn-gold ui-btn-xs" id="setToggleCtrl" style="flex:1">${G.controlMode === 'pc' ? 'PC' : 'Mobile'}</button>
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setToggleMute" style="flex:1">${isMuted ? 'Âm: Tắt' : 'Âm: Bật'}</button>
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setFullscreenBtn">Toàn MH</button>
          </div>
          <div class="mob-setting-card-act" style="gap:5px;align-items:center">
            <span style="font-size:10px;font-weight:700;color:#3B1E06;white-space:nowrap">Tỉ lệ UI</span>
            <input type="range" id="setUiScaleRange" min="85" max="115" step="5" value="${scalePct}" aria-label="Tỉ lệ giao diện" style="flex:1;min-width:50px;accent-color:#8A4B0E;cursor:pointer">
            <span id="setUiScaleVal" style="font-weight:800;font-size:10.5px;min-width:32px;color:#1D1409;text-align:right">${scalePct}%</span>
          </div>
        </div>

        <div class="mob-setting-card" style="gap:5px">
          <div class="mob-setting-card-head" style="display:flex;justify-content:space-between;align-items:center">
            <span>Ẩn / Hiện Thực Lực</span>
            <button type="button" class="ui-btn ui-btn-xs ${allHidden ? 'ui-btn-gold' : 'ui-btn-sec'}" id="setVisMasterBtn" style="padding:1px 6px;height:20px;font-size:9.5px">${allHidden ? 'Hiện Hết' : 'Ẩn Hết'}</button>
          </div>
          <div class="mob-setting-card-act" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-top:auto">
            <button type="button" class="ui-btn ui-btn-xs ${vis.showRealm ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showRealm" style="height:22px;font-size:9.5px;padding:0 4px">${vis.showRealm ? 'Hiện' : 'Ẩn'} Tu Vi</button>
            <button type="button" class="ui-btn ui-btn-xs ${vis.showSpiritRings ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showSpiritRings" style="height:22px;font-size:9.5px;padding:0 4px">${vis.showSpiritRings ? 'Hiện' : 'Ẩn'} Hồn Hoàn</button>
            <button type="button" class="ui-btn ui-btn-xs ${vis.showAura ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showAura" style="height:22px;font-size:9.5px;padding:0 4px">${vis.showAura ? 'Hiện' : 'Ẩn'} Hào Quang</button>
            <button type="button" class="ui-btn ui-btn-xs ${vis.showLevel ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showLevel" style="height:22px;font-size:9.5px;padding:0 4px">${vis.showLevel ? 'Hiện' : 'Ẩn'} Cấp Độ</button>
          </div>
        </div>

        <div class="mob-setting-card" style="gap:4px">
          <div class="mob-setting-card-head">Đổi Mật Khẩu</div>
          <div style="display:flex;flex-direction:column;gap:4px;flex:1;justify-content:center">
            <div style="display:flex;gap:3px;align-items:center">
              <input id="setCurPwd" type="password" class="ui-input" autocomplete="current-password" placeholder="Mật khẩu hiện tại" style="flex:1;height:24px;min-height:24px;font-size:10.5px;padding:2px 6px">
              <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setCurPwd" style="min-height:24px;height:24px;padding:0 6px" aria-label="Hiện mật khẩu">👁</button>
            </div>
            <div style="display:flex;gap:3px;align-items:center">
              <input id="setNewPwd" type="password" class="ui-input" autocomplete="new-password" placeholder="Mật khẩu mới (>= 6 ký tự)" style="flex:1;height:24px;min-height:24px;font-size:10.5px;padding:2px 6px">
              <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setNewPwd" style="min-height:24px;height:24px;padding:0 6px" aria-label="Hiện mật khẩu mới">👁</button>
            </div>
            <div style="display:flex;gap:3px;align-items:center">
              <input id="setConfPwd" type="password" class="ui-input" autocomplete="new-password" placeholder="Xác nhận mật khẩu mới" style="flex:1;height:24px;min-height:24px;font-size:10.5px;padding:2px 6px">
              <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setConfPwd" style="min-height:24px;height:24px;padding:0 6px" aria-label="Hiện xác nhận">👁</button>
            </div>
          </div>
          <div id="setPwdMsg" style="font-size:9.5px;font-weight:700;min-height:12px;line-height:1.2"></div>
          <button type="button" class="ui-btn ui-btn-gold ui-btn-xs" id="setChangePwdBtn" style="width:100%">Đổi Mật Khẩu</button>
        </div>

        <div class="mob-setting-card" style="gap:5px;border-color:rgba(163,22,22,0.5)">
          <div class="mob-setting-card-head">Tài Khoản</div>
          <div style="font-size:11.5px;font-weight:800;color:#3B1E06">${escapeHtml(G.P.name || 'Tu Sĩ')}</div>
          <div class="mob-setting-card-sub">${G.user ? `@${escapeHtml(G.user.username)}` : ''} · Ô ${(G.activeSlot ?? 0) + 1}/3</div>
          <div id="setStatusMsg" style="font-size:10px;font-weight:700;color:#146630;min-height:13px"></div>
          <div class="mob-setting-card-act" style="margin-top:auto;gap:5px">
            <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setSwitchCharBtn" style="flex:1">Đổi Nhân Vật</button>
            <button type="button" class="ui-btn ui-btn-danger ui-btn-xs" id="setLogoutBtn" style="flex:1">Đăng Xuất</button>
          </div>
        </div>
      </div>
    ` : `
      <div class="ui-cols-2-left">
        <section class="ui-panel">
          <div class="ui-panel-title">Cài Đặt</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:7px">
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px">
              <div class="ui-city-item" style="padding:6px 9px;margin:0">
                <div class="ui-city-info"><div class="ui-city-name">Âm thanh</div></div>
                <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setToggleMute">${isMuted ? 'Tắt' : 'Bật'}</button>
              </div>
              <div class="ui-city-item" style="padding:6px 9px;margin:0">
                <div class="ui-city-info"><div class="ui-city-name">Điều khiển</div></div>
                <button type="button" class="ui-btn ui-btn-gold ui-btn-xs" id="setToggleCtrl">${G.controlMode === 'pc' ? 'PC' : 'Mobile'}</button>
              </div>
              <div class="ui-city-item" style="padding:6px 9px;margin:0">
                <div class="ui-city-info"><div class="ui-city-name">Giảm hiệu ứng</div></div>
                <button type="button" class="ui-btn ${G.reduceFx ? 'ui-btn-gold' : 'ui-btn-sec'} ui-btn-xs" id="setReduceFxBtn">${G.reduceFx ? 'Bật' : 'Tắt'}</button>
              </div>
            </div>

            <div class="ui-city-item" style="padding:6px 10px;margin:0">
              <div class="ui-city-info">
                <div class="ui-city-name">Tỉ lệ giao diện</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <input type="range" id="setUiScaleRange" min="85" max="115" step="5" value="${scalePct}" aria-label="Tỉ lệ giao diện" style="width:110px;accent-color:#8A4B0E;cursor:pointer">
                <span id="setUiScaleVal" style="font-weight:800;min-width:38px;color:#1D1409">${scalePct}%</span>
                <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setFullscreenBtn">Toàn màn hình</button>
              </div>
            </div>

            <div class="ui-city-item" style="flex-direction:column;align-items:stretch;gap:6px;padding:7px 10px;margin:0;background:#FFFDF4;border:1.5px solid #C89B4B">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div class="ui-city-name">Ẩn / Hiện Thực Lực</div>
                <button type="button" class="ui-btn ${allHidden ? 'ui-btn-gold' : 'ui-btn-sec'} ui-btn-xs" id="setVisMasterBtn">${allHidden ? 'Hiện Toàn Bộ' : 'Ẩn Toàn Bộ'}</button>
              </div>
              <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px">
                <button type="button" class="ui-btn ui-btn-xs ${vis.showRealm ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showRealm">${vis.showRealm ? '✓' : '✕'} Tu Vi</button>
                <button type="button" class="ui-btn ui-btn-xs ${vis.showSpiritRings ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showSpiritRings">${vis.showSpiritRings ? '✓' : '✕'} Hồn Hoàn</button>
                <button type="button" class="ui-btn ui-btn-xs ${vis.showAura ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showAura">${vis.showAura ? '✓' : '✕'} Hào Quang</button>
                <button type="button" class="ui-btn ui-btn-xs ${vis.showLevel ? 'ui-btn-gold' : 'ui-btn-sec'}" data-vis-key="showLevel">${vis.showLevel ? '✓' : '✕'} Cấp Độ</button>
              </div>
            </div>

            <div class="ui-city-item" style="flex-direction:column;align-items:stretch;gap:6px;padding:7px 10px;margin:0;background:#FFFDF4;border:1.5px solid #C89B4B">
              <div class="ui-city-name">Đổi Mật Khẩu</div>
              <div style="display:grid;grid-template-columns:1fr;gap:5px">
                <div style="display:flex;gap:5px;align-items:center">
                  <input id="setCurPwd" type="password" class="ui-input" autocomplete="current-password" placeholder="Mật khẩu hiện tại" style="flex:1;height:28px;min-height:28px;padding:3px 8px">
                  <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setCurPwd" title="Hiện / Ẩn">👁</button>
                </div>
                <div style="display:flex;gap:5px;align-items:center">
                  <input id="setNewPwd" type="password" class="ui-input" autocomplete="new-password" placeholder="Mật khẩu mới (tối thiểu 6 ký tự)" style="flex:1;height:28px;min-height:28px;padding:3px 8px">
                  <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setNewPwd" title="Hiện / Ẩn">👁</button>
                </div>
                <div style="display:flex;gap:5px;align-items:center">
                  <input id="setConfPwd" type="password" class="ui-input" autocomplete="new-password" placeholder="Xác nhận mật khẩu mới" style="flex:1;height:28px;min-height:28px;padding:3px 8px">
                  <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-pwd-eye="setConfPwd" title="Hiện / Ẩn">👁</button>
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <span id="setPwdMsg" style="font-size:11.5px;font-weight:700;min-height:15px"></span>
                <button type="button" class="ui-btn ui-btn-gold ui-btn-xs" id="setChangePwdBtn" style="flex-shrink:0;padding:4px 12px">Đổi Mật Khẩu</button>
              </div>
            </div>

            <div class="ui-city-item" style="padding:7px 10px;margin:0;border-color:rgba(163,22,22,0.45)">
              <div class="ui-city-info">
                <div class="ui-city-name">${escapeHtml(G.P.name || 'Tu Sĩ')}</div>
                <div class="ui-city-sub">${G.user ? `@${escapeHtml(G.user.username)}` : ''} · Ô ${(G.activeSlot ?? 0) + 1}/3</div>
              </div>
              <div style="display:flex;gap:6px">
                <button type="button" class="ui-btn ui-btn-sec ui-btn-xs" id="setSwitchCharBtn">Đổi Nhân Vật</button>
                <button type="button" class="ui-btn ui-btn-danger ui-btn-xs" id="setLogoutBtn">Đăng Xuất</button>
              </div>
            </div>

            <div id="setStatusMsg" style="font-size:11.5px;font-weight:700;color:#146630;min-height:14px"></div>
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">Bảng Phím Tắt</div>
          <div class="ui-scroll">
            <table class="ui-kbd-table">
              <thead>
                <tr><th>Phím</th><th>Chức năng</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    openPersonalHubPage(G, {
      id: 'settings',
      activeTab: 'settings',
      icon: '⚙️',
      title: 'Cài Đặt',
      mobileTitle: 'Cài Đặt',
      bodyHtml,
      footerLeftHtml: '',
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>`,
      reopen: () => openSettingsUI(G),
      onMount: (pageEl) => {
        const msgEl = pageEl.querySelector('#setStatusMsg');
        const pwdMsgEl = pageEl.querySelector('#setPwdMsg');

        const applyVisibilityUpdate = (nextPrefs, note) => {
          G.P.visibilityPrefs = normalizeVisibilityPrefs(nextPrefs);
          G.broadcastAppearanceUpdate?.();
          G.scheduleDebouncedSave?.('visibility_prefs', 800);
          if (msgEl && note) msgEl.textContent = note;
          render();
        };

        const visMasterBtn = pageEl.querySelector('#setVisMasterBtn');
        if (visMasterBtn) {
          visMasterBtn.onclick = () => {
            audio.playUI();
            const showNext = areAllVisibilityHidden(G.P.visibilityPrefs);
            applyVisibilityUpdate(
              { showRealm: showNext, showSpiritRings: showNext, showAura: showNext, showLevel: showNext },
              showNext ? 'Đã hiện toàn bộ thực lực.' : 'Đã ẩn toàn bộ thực lực.'
            );
          };
        }

        pageEl.querySelectorAll('[data-vis-key]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const key = btn.dataset.visKey;
            const cur = normalizeVisibilityPrefs(G.P.visibilityPrefs);
            cur[key] = !cur[key];
            applyVisibilityUpdate(cur, 'Đã cập nhật hiển thị.');
          };
        });

        const ctrlBtn = pageEl.querySelector('#setToggleCtrl');
        if (ctrlBtn) {
          ctrlBtn.onclick = () => {
            audio.playUI();
            G.toggleControlMode?.();
            render();
          };
        }

        const reduceFxBtn = pageEl.querySelector('#setReduceFxBtn');
        if (reduceFxBtn) {
          reduceFxBtn.onclick = () => {
            audio.playUI();
            G.reduceFx = !G.reduceFx;
            if (typeof window !== 'undefined') window.dispatchEvent(new Event('resize'));
            G.scheduleDebouncedSave?.('reduce_fx', 800);
            if (msgEl) msgEl.textContent = G.reduceFx ? 'Đã bật Giảm hiệu ứng (ưu tiên 60 FPS).' : 'Đã tắt Giảm hiệu ứng (đồ họa đầy đủ).';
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
            if (msgEl) msgEl.textContent = `Tỉ lệ giao diện: ${pct}%`;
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
                ? (r.fullscreen ? 'Đã bật toàn màn hình.' : 'Đã thoát toàn màn hình.')
                : 'Không thể chuyển toàn màn hình lúc này.';
            }
          };
        }

        // Password show/hide toggles
        pageEl.querySelectorAll('[data-pwd-eye]').forEach((eyeBtn) => {
          eyeBtn.onclick = () => {
            const targetId = eyeBtn.getAttribute('data-pwd-eye');
            const inp = pageEl.querySelector(`#${targetId}`);
            if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
          };
        });

        // Real End-to-End Change Password Form Handler
        const curPwdInp = pageEl.querySelector('#setCurPwd');
        const newPwdInp = pageEl.querySelector('#setNewPwd');
        const confPwdInp = pageEl.querySelector('#setConfPwd');
        const changePwdBtn = pageEl.querySelector('#setChangePwdBtn');
        let pwdBusy = false;

        const setPwdFeedback = (text, isOk = false) => {
          if (!pwdMsgEl) return;
          pwdMsgEl.style.color = isOk ? '#146630' : '#A31616';
          pwdMsgEl.textContent = text;
        };

        const submitChangePassword = async () => {
          if (pwdBusy) return;
          const currentPassword = curPwdInp ? curPwdInp.value : '';
          const newPassword = newPwdInp ? newPwdInp.value : '';
          const confirmPassword = confPwdInp ? confPwdInp.value : '';

          if (!currentPassword) {
            setPwdFeedback('Vui lòng nhập mật khẩu hiện tại.');
            curPwdInp?.focus();
            return;
          }
          if (newPassword.length < 6) {
            setPwdFeedback('Mật khẩu mới cần tối thiểu 6 ký tự.');
            newPwdInp?.focus();
            return;
          }
          if (newPassword !== confirmPassword) {
            setPwdFeedback('Xác nhận mật khẩu mới không khớp.');
            confPwdInp?.focus();
            return;
          }
          if (newPassword === currentPassword) {
            setPwdFeedback('Mật khẩu mới không được trùng mật khẩu hiện tại.');
            newPwdInp?.focus();
            return;
          }

          pwdBusy = true;
          if (changePwdBtn) {
            changePwdBtn.disabled = true;
            changePwdBtn.textContent = 'Đang xử lý...';
          }
          setPwdFeedback('');
          try {
            const res = await authService.changePassword({ currentPassword, newPassword, confirmPassword });
            if (res && res.ok) {
              if (curPwdInp) curPwdInp.value = '';
              if (newPwdInp) newPwdInp.value = '';
              if (confPwdInp) confPwdInp.value = '';
              setPwdFeedback('Đổi mật khẩu thành công.', true);
            } else {
              setPwdFeedback(res?.message || res?.error || 'Đổi mật khẩu thất bại.');
            }
          } finally {
            pwdBusy = false;
            if (changePwdBtn) {
              changePwdBtn.disabled = false;
              changePwdBtn.textContent = 'Đổi Mật Khẩu';
            }
          }
        };

        if (changePwdBtn) {
          changePwdBtn.onclick = () => {
            audio.playUI();
            submitChangePassword();
          };
        }
        [curPwdInp, newPwdInp, confPwdInp].forEach((inp) => {
          inp?.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              submitChangePassword();
            }
          });
        });

        const switchBtn = pageEl.querySelector('#setSwitchCharBtn');
        if (switchBtn) {
          switchBtn.onclick = async () => {
            audio.playUI();
            if (G.P && G.activeSlot != null && !G.P._classIntegrityMismatch) {
              await saveNowMilestone(G, 'switch_slot').catch(() => {});
            }
            closeAllPages(G);
            G.resetAllSlotRuntimeState?.('switch_to_character_select');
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
