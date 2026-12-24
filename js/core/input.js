import { audio } from './audio.js';

export function bindInput(cv, getSize, handlers) {
  const keys = {};
  const btn = {};
  let joy = null;
  let ps = null;

  // Mouse cursor tracking for PC Mode aiming
  const mouse = { x: 0, y: 0, inside: false };
  // Active aiming state (PC hold-key / hover OR Mobile MOBA drag-to-aim)
  let heldSkillKey = null; // 0..3
  let mobileAim = null; // { skillIdx, ptrId, startX, startY, curX, curY, dragged, cancelled }

  const activePtrs = new Map();
  let lastPinchDist = null;

  let cachedRect = null;
  const refreshRect = () => { cachedRect = cv.getBoundingClientRect(); };
  addEventListener('resize', refreshRect, { passive: true });
  addEventListener('scroll', refreshRect, { passive: true });
  cv.addEventListener('pointerenter', refreshRect, { passive: true });

  const pt = (e) => {
    const r = cachedRect || (cachedRect = cv.getBoundingClientRect());
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const isTypingInForm = () => {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  };

  const getCancelZone = () => document.getElementById('skillCancelZone');

  function setCancelZoneVisible(show, active = false) {
    const cz = getCancelZone();
    if (!cz) return;
    cz.hidden = !show;
    cz.classList.toggle('active', !!active);
  }

  function resetMobileAim() {
    mobileAim = null;
    setCancelZoneVisible(false, false);
    if (handlers.onAimUpdate) handlers.onAimUpdate({ active: false });
  }

  window.addEventListener('blur', resetMobileAim);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetMobileAim();
  });

  function isOverCancelZone(clientX, clientY) {
    const cz = getCancelZone();
    if (!cz || cz.hidden) return false;
    const r = cz.getBoundingClientRect();
    return clientX >= r.left - 14 && clientX <= r.right + 14 && clientY >= r.top - 14 && clientY <= r.bottom + 14;
  }

  // Bind all HUD buttons (Mobile clusters + Top tools + Zoom + PC Hotbar)
  document.querySelectorAll('#ui button').forEach((b) => {
    const k = b.dataset.k;
    if (!k) return;
    const isMobileSkill = b.closest('#R') && /^s[0-6]$/.test(k);
    const isPcSkill = b.closest('#pcHotbar') && /^s[0-6]$/.test(k);

    if (isMobileSkill) {
      const sIdx = +k.slice(1);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        audio.unlock();
        try { b.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        mobileAim = {
          skillIdx: sIdx,
          ptrId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          curX: e.clientX,
          curY: e.clientY,
          dragged: false,
          cancelled: false,
        };
        setCancelZoneVisible(true, false);
        if (handlers.onAimUpdate) handlers.onAimUpdate({ active: true, skillIdx: sIdx, mode: 'mobile', dx: 0, dy: 0, mag: 0, cancelled: false });
      });

      b.addEventListener('pointermove', (e) => {
        if (!mobileAim || e.pointerId !== mobileAim.ptrId) return;
        mobileAim.curX = e.clientX;
        mobileAim.curY = e.clientY;
        const dx = e.clientX - mobileAim.startX;
        const dy = e.clientY - mobileAim.startY;
        const dist = Math.hypot(dx, dy);
        if (dist > 12) mobileAim.dragged = true;
        const cancelled = isOverCancelZone(e.clientX, e.clientY);
        mobileAim.cancelled = cancelled;
        setCancelZoneVisible(true, cancelled);
        const maxDrag = 72;
        const mag = Math.min(1, dist / maxDrag);
        if (handlers.onAimUpdate) {
          handlers.onAimUpdate({
            active: true,
            skillIdx: mobileAim.skillIdx,
            mode: 'mobile',
            dx: dist > 1 ? dx / dist : 0,
            dy: dist > 1 ? dy / dist : 0,
            mag,
            dragged: mobileAim.dragged,
            cancelled,
          });
        }
      });

      const endMobileSkill = (e) => {
        if (!mobileAim || e.pointerId !== mobileAim.ptrId) return;
        const st = mobileAim;
        resetMobileAim();
        if (e.type === 'pointercancel' || e.type === 'lostpointercapture' || st.cancelled) {
          if (st.cancelled && handlers.onCancelSkill) handlers.onCancelSkill();
          return;
        }
        if (st.dragged) {
          const dx = st.curX - st.startX;
          const dy = st.curY - st.startY;
          const dist = Math.hypot(dx, dy);
          const mag = Math.min(1, dist / 72);
          handlers.onAction(k, { angle: Math.atan2(dy, dx), mag });
        } else {
          // Quick tap -> auto-target nearest enemy
          handlers.onAction(k, null);
        }
      };

      b.addEventListener('pointerup', endMobileSkill);
      b.addEventListener('pointercancel', endMobileSkill);
      b.addEventListener('lostpointercapture', endMobileSkill);
      return;
    }

    if (isPcSkill) {
      const sIdx = +k.slice(1);
      b.addEventListener('pointerenter', () => {
        if (handlers.onAimUpdate) handlers.onAimUpdate({ active: true, skillIdx: sIdx, mode: 'pc_hover' });
      });
      b.addEventListener('pointerleave', () => {
        if (heldSkillKey == null && handlers.onAimUpdate) handlers.onAimUpdate({ active: false });
      });
    }

    if (b.closest('#mobileMoreDrawer, #mobileToolsGrid, #zoomTools')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.unlock();
        handlers.onAction(k);
      });
      return;
    }

    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      audio.unlock();
      btn[k] = 1;
      handlers.onAction(k);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => {
      b.addEventListener(ev, () => { btn[k] = 0; });
    });
  });

  // Mouse wheel zoom (PC): 0.10x to 3.0x
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!handlers.onZoomDelta) return;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    handlers.onZoomDelta(factor);
  }, { passive: false });

  // Track mouse movement on canvas for PC cursor aiming
  cv.addEventListener('pointermove', (e) => {
    const q = pt(e);
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      mouse.x = q.x;
      mouse.y = q.y;
      mouse.inside = true;
    }

    if (activePtrs.has(e.pointerId)) activePtrs.set(e.pointerId, q);

    if (activePtrs.size === 2 && handlers.onZoomDelta) {
      const [p1, p2] = [...activePtrs.values()];
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (lastPinchDist && dist > 10) {
        handlers.onZoomDelta(dist / lastPinchDist);
      }
      lastPinchDist = dist;
      return;
    }

    if (!ps || e.pointerId !== ps.id) return;
    const vx = q.x - ps.ox;
    const vy = q.y - ps.oy;
    const h = Math.hypot(vx, vy) || 1;
    const maxR = 44;
    // Fixed stationary joystick: ox/oy NEVER move; clamp thumbstick knob inside maxR
    const clampedR = Math.min(h, maxR);
    ps.x = ps.ox + (vx / h) * clampedR;
    ps.y = ps.oy + (vy / h) * clampedR;
    const mag = clampedR / maxR;
    joy = { x: (vx / h) * mag, y: (vy / h) * mag };
  });

  cv.addEventListener('pointerleave', () => { mouse.inside = false; });

  addEventListener('keydown', (e) => {
    if (isTypingInForm()) return;
    const k = e.key.toLowerCase();
    audio.unlock();
    if (handlers.onDialogKey && handlers.onDialogKey(k)) {
      e.preventDefault();
      return;
    }
    if (k === 'tab') {
      e.preventDefault();
      handlers.onAction('wmap');
      return;
    }
    if (e.key === '+' || e.key === '=' || k === '=') { handlers.onAction('zoomIn'); return; }
    if (e.key === '-' || e.key === '_') { handlers.onAction('zoomOut'); return; }
    if (k === '0') { handlers.onAction('zoomReset'); return; }

    // Hold-to-aim & Release-to-cast on PC for skill keys 1-7 and Q (Slot 7 Tuyệt Kỹ)
    const isSkillKey = (k >= '1' && k <= '7') || k === 'q';
    if (isSkillKey && !e.repeat) {
      const sIdx = k === 'q' ? 6 : (+k - 1);
      if (handlers.getControlMode && handlers.getControlMode() === 'pc') {
        heldSkillKey = sIdx;
        if (handlers.onAimUpdate) handlers.onAimUpdate({ active: true, skillIdx: sIdx, mode: 'pc' });
      } else {
        handlers.onAction(`s${sIdx}`);
      }
      return;
    }

    keys[k] = 1;
    if (k === 'arrowup' || k === 'arrowdown' || k === ' ') e.preventDefault();
    if (k === 'shift' || k === ' ') handlers.onAction('d');
    else if (k === 'e' || k === 'f') handlers.onAction('e');
    else if (k === 'b') handlers.onAction('u');
    else if (k === 'h') handlers.onAction('p');
    else if (k === 'i') handlers.onAction('b');
    else if (k === 'c') handlers.onAction('profile');
    else if (k === 'm') handlers.onAction('m');
    else if (k === 'r') handlers.onAction('mount');
    else if (k === 'v') handlers.onAction('khinhcong');
    else if (k === 'l') handlers.onAction('qlog');
    else if (k === 'k') handlers.onAction('martialArts');
    else if (k === 'f5') { e.preventDefault(); handlers.onAction('save'); }
  });

  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = 0;
    const kuIdx = k === 'q' ? 6 : (k >= '1' && k <= '7' ? +k - 1 : -1);
    if (kuIdx >= 0 && heldSkillKey === kuIdx) {
      const sIdx = heldSkillKey;
      heldSkillKey = null;
      if (handlers.onAimUpdate) handlers.onAimUpdate({ active: false });
      handlers.onAction(`s${sIdx}`);
    }
  });

  cv.addEventListener('pointerdown', (e) => {
    audio.unlock();
    const q = pt(e);
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      mouse.x = q.x;
      mouse.y = q.y;
      mouse.inside = true;
    }
    activePtrs.set(e.pointerId, q);

    if (activePtrs.size === 2) {
      ps = null; joy = null;
      const [p1, p2] = [...activePtrs.values()];
      lastPinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      return;
    }

    if (typeof window !== 'undefined' && window.__DTDL_SESSION_KICKED__) return;
    if (handlers.onCanvasTap && handlers.onCanvasTap(q)) return;

    // PC Mode: Left-click on canvas fires normal attack toward mouse cursor!
    if (handlers.getControlMode && handlers.getControlMode() === 'pc' && e.button === 0 && e.pointerType !== 'touch') {
      btn.a = 1;
      handlers.onAction('a');
      return;
    }

    // Mobile Mode: fixed stationary virtual joystick at bottom-left corner
    const { VW, VH } = getSize();
    const ox = Math.max(74, Math.min(110, Math.round(VW * 0.11)));
    const oy = Math.round(VH - Math.max(66, Math.min(92, VH * 0.18)));
    if (ps || Math.hypot(q.x - ox, q.y - oy) > 88) return;
    cv.setPointerCapture(e.pointerId);
    const vx = q.x - ox;
    const vy = q.y - oy;
    const h = Math.hypot(vx, vy) || 1;
    const maxR = 44;
    const clampedR = Math.min(h, maxR);
    const kx = ox + (vx / h) * clampedR;
    const ky = oy + (vy / h) * clampedR;
    ps = { x: kx, y: ky, ox, oy, id: e.pointerId };
    const mag = clampedR / maxR;
    joy = h > 3 ? { x: (vx / h) * mag, y: (vy / h) * mag } : { x: 0, y: 0 };
  });

  const rel = (e) => {
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) lastPinchDist = null;
    if (e.pointerType !== 'touch') btn.a = 0;
    if (ps && e.pointerId === ps.id) { ps = null; joy = null; }
  };
  cv.addEventListener('pointerup', rel);
  cv.addEventListener('pointercancel', rel);

  return {
    keys,
    btn,
    getJoy: () => joy,
    getJoyAnchor: () => ps,
    getFixedJoyCenter: () => {
      const { VW, VH } = getSize();
      return {
        ox: Math.max(74, Math.min(110, Math.round(VW * 0.11))),
        oy: Math.round(VH - Math.max(66, Math.min(92, VH * 0.18))),
      };
    },
    getMouseScreen: () => mouse,
    getMoveVec: () => {
      if (typeof window !== 'undefined' && window.__DTDL_SESSION_KICKED__) {
        return { dx: 0, dy: 0, mag: 0 };
      }
      let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      let dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
      if (joy) { dx = joy.x; dy = joy.y; }
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      return { dx, dy, mag: Math.min(1, m) };
    },
  };
}
