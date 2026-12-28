import { ITEM_COLORS, RARITY_NAMES } from '../config/items.js';
import { isPointInWater, isPointInAnyWater } from '../config/worldData.js';
import { pointInRect } from '../core/collision.js';
import { audio } from '../core/audio.js';
import { createMountAnimState, stepMountAnim, drawAnimatedMount } from './mountAnimator.js';
import { emitMountSummonAura } from './locomotion8Dir.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab, isMobilePopupViewport } from '../core/uiManager.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';
import { canAffordSpiritStones, spendSpiritStones, spendCanonicalKnb, getCanonicalCurrencies, formatSpiritStones } from './currencyStore.js';
import { THUONG, DIAMOND_SHOP_PRICES } from '../config/balanceConstants.js';

export const MOUNTS = [
  // 5 Ground Mounts (Dưới Đất) — Group 1: 4-frame gallop sheet + bounce + pitch + squash/stretch + hoof FX
  {
    id: 'wind_wolf',
    name: 'Thanh Phong Linh Lang',
    type: 'ground',
    canFly: false,
    animGroup: 'ground',
    animSheet: 'anim_mount_wind_wolf',
    tier: 1,
    speedBonus: 0.35,
    price: 0, // Starter gift mount!
    sprite: 'mount_wind_wolf',
    drawW: 88, drawH: 70,
    seatOffsetX: -2, seatOffsetY: -22,
    altitude: 0,
    trailKind: 'wind',
    trailColor: '#69f0ae',
    trailColor2: '#b9f6ca',
    desc: 'Sói linh màu xanh ngọc, phi nước đại để lại vệt gió thanh phong lướt theo chân.',
  },
  {
    id: 'jade_deer',
    name: 'Bích Ngọc Tiên Lộc',
    type: 'ground',
    canFly: false,
    animGroup: 'ground',
    animSheet: 'anim_mount_jade_deer',
    tier: 2,
    speedBonus: 0.45,
    price: 80 * THUONG, // 80 Thượng Phẩm
    diamondPrice: 110,
    sprite: 'mount_jade_deer',
    drawW: 90, drawH: 76,
    seatOffsetX: -4, seatOffsetY: -25,
    altitude: 0,
    trailKind: 'blossom',
    trailColor: '#4dd0e1',
    trailColor2: '#a7ffeb',
    desc: 'Hươu sừng ngọc phát sáng, bước nhảy nở đốm hoa sáng & ánh lam ngọc.',
  },
  {
    id: 'flame_lion',
    name: 'Xích Diễm Hỏa Sư',
    type: 'ground',
    canFly: false,
    animGroup: 'ground',
    animSheet: 'anim_mount_flame_lion',
    tier: 3,
    speedBonus: 0.55,
    price: 260 * THUONG, // 260 Thượng Phẩm
    diamondPrice: 180,
    sprite: 'mount_flame_lion',
    drawW: 94, drawH: 74,
    seatOffsetX: -4, seatOffsetY: -24,
    altitude: 0,
    trailKind: 'fire',
    trailColor: '#ff5722',
    trailColor2: '#ffd54a',
    desc: 'Sư tử bờm lửa rực đỏ cam, mỗi cú tiếp đất tóe tàn lửa & tia sáng rực cháy.',
  },
  {
    id: 'thunder_tiger',
    name: 'Lôi Đình Bạch Hổ',
    type: 'ground',
    canFly: false,
    animGroup: 'ground',
    animSheet: 'anim_mount_thunder_tiger',
    tier: 4,
    speedBonus: 0.65,
    price: 950 * THUONG, // 950 Thượng Phẩm
    diamondPrice: 360,
    sprite: 'mount_thunder_tiger',
    drawW: 96, drawH: 72,
    seatOffsetX: -3, seatOffsetY: -23,
    altitude: 0,
    trailKind: 'lightning',
    trailColor: '#7c4dff',
    trailColor2: '#80d8ff',
    desc: 'Bạch hổ vằn tím xanh, tia hồ quang điện xanh-tím lóe quanh móng khi chạy.',
  },
  {
    id: 'chaos_qilin',
    name: 'Hỗn Nguyên Kỳ Lân',
    type: 'ground',
    canFly: false,
    animGroup: 'ground',
    animSheet: 'anim_mount_chaos_qilin',
    tier: 5,
    speedBonus: 0.80,
    price: 3800 * THUONG, // 3.800 Thượng Phẩm
    diamondPrice: DIAMOND_SHOP_PRICES.mountHigh,
    sprite: 'mount_chaos_qilin',
    drawW: 98, drawH: 78,
    seatOffsetX: -4, seatOffsetY: -26,
    altitude: 0,
    trailKind: 'rainbow',
    trailColor: '#ffca28',
    trailColor2: '#e040fb',
    desc: 'Kỳ lân vảy vàng-tím huyền ảo, hào quang ngũ sắc & vân mây lửa dưới bốn móng.',
  },

  // 5 Flying Mounts (Trên Trời) — Group 2 (Birds), Group 3 (Dragon), Group 4 (Sword)
  {
    id: 'spirit_crane',
    name: 'Bạch Vũ Tiên Hạc',
    type: 'flying',
    canFly: true,
    animGroup: 'bird',
    animSheet: 'anim_mount_spirit_crane',
    tier: 2,
    speedBonus: 0.50,
    price: 180 * THUONG, // 180 Thượng Phẩm
    diamondPrice: DIAMOND_SHOP_PRICES.mountMid,
    sprite: 'mount_spirit_crane',
    drawW: 100, drawH: 76,
    seatOffsetX: -2, seatOffsetY: -20,
    altitude: 24,
    trailKind: 'feather',
    trailColor: '#e0f7fa',
    trailColor2: '#80deea',
    desc: 'Hạc tiên trắng ánh lam, vỗ cánh tạo sóng gió nâng thân kèm lông vũ phát sáng.',
  },
  {
    id: 'sky_sword',
    name: 'Thanh Liên Phi Kiếm',
    type: 'flying',
    canFly: true,
    animGroup: 'sword',
    tier: 3,
    speedBonus: 0.65,
    price: 550 * THUONG, // 550 Thượng Phẩm
    diamondPrice: 220,
    sprite: 'mount_sky_sword',
    drawW: 98, drawH: 48,
    seatOffsetX: 0, seatOffsetY: -12,
    standOn: true,
    altitude: 26,
    trailKind: 'sword_beam',
    trailColor: '#26c6da',
    trailColor2: '#ffd54a',
    desc: 'Đại phi kiếm ngọc xanh xoay Trận Pháp — ngự kiếm kéo dải kiếm quang lam-vàng.',
  },
  {
    id: 'ice_phoenix',
    name: 'Băng Tinh Phượng Hoàng',
    type: 'flying',
    canFly: true,
    animGroup: 'bird',
    animSheet: 'anim_mount_ice_phoenix',
    tier: 4,
    speedBonus: 0.75,
    price: 2200 * THUONG, // 2.200 Thượng Phẩm
    diamondPrice: 520,
    sprite: 'mount_ice_phoenix',
    drawW: 108, drawH: 84,
    seatOffsetX: -2, seatOffsetY: -22,
    altitude: 28,
    trailKind: 'snow',
    trailColor: '#81d4fa',
    trailColor2: '#ffffff',
    desc: 'Phượng hoàng băng cánh xanh trắng vỗ nhịp mạnh mẽ, rải bông tuyết & lông băng.',
  },
  {
    id: 'flame_phoenix',
    name: 'Cửu Thiên Hỏa Phượng',
    type: 'flying',
    canFly: true,
    animGroup: 'bird',
    animSheet: 'anim_mount_flame_phoenix',
    tier: 4,
    speedBonus: 0.85,
    price: 4800 * THUONG, // 4.800 Thượng Phẩm
    diamondPrice: 680,
    sprite: 'mount_flame_phoenix',
    drawW: 110, drawH: 84,
    seatOffsetX: -2, seatOffsetY: -22,
    altitude: 30,
    trailKind: 'phoenix_fire',
    trailColor: '#ff6d00',
    trailColor2: '#ffd740',
    desc: 'Phượng hoàng lửa vàng-đỏ vỗ cánh rực rỡ, kéo sóng lửa & lông phượng phát sáng.',
  },
  {
    id: 'celestial_dragon',
    name: 'Thái Cổ Kim Long',
    type: 'flying',
    canFly: true,
    animGroup: 'dragon',
    tier: 5,
    speedBonus: 1.00,
    price: 8500 * THUONG, // 8.500 Thượng Phẩm (Thần Thú cao cấp)
    diamondPrice: DIAMOND_SHOP_PRICES.mountDragon,
    sprite: 'mount_celestial_dragon',
    drawW: 124, drawH: 88,
    seatOffsetX: 2, seatOffsetY: -18,
    altitude: 32,
    trailKind: 'dragon_gold',
    trailColor: '#ffd740',
    trailColor2: '#fff9c4',
    desc: 'Thần long vàng kim uốn lượn sóng mềm mại giữa mây tiên, hào quang & kim phấn rực rỡ.',
  },
];

export function getMountById(id) {
  return MOUNTS.find((m) => m.id === id) || null;
}

export function getActiveMount(P) {
  if (!P || !P.mounted || !P.activeMountId) return null;
  return getMountById(P.activeMountId);
}

export function isFlyingMounted(P) {
  const m = getActiveMount(P);
  return !!(m && (m.canFly === true || m.type === 'flying'));
}

export function canLandHere(G, x, y) {
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return true;
  if (isPointInAnyWater(x, y, 16)) return false;
  for (const r of (G.overworldLandingBlockers || [])) {
    if (pointInRect(x, y, 14, r)) return false;
  }
  for (const p of (G.props || [])) {
    if (Math.hypot(x - p.x, y - p.y) < (p.r || 16) + 14) return false;
  }
  return true;
}

export function toggleMount(G, forceDismount = false) {
  const { P } = G;
  if (!P) return;
  if (!P.ownedMounts || P.ownedMounts.length === 0) {
    P.ownedMounts = ['wind_wolf'];
    P.activeMountId = 'wind_wolf';
  }

  if (P.mounted) {
    const cur = getActiveMount(P);
    if (!forceDismount && cur && cur.type === 'flying' && !canLandHere(G, P.x, P.y)) {
      G.say('Không thể hạ cánh tại đây, hãy bay vào đất liền!', 2.6);
      audio.playUI();
      return;
    }
    P.mounted = false;
    emitMountSummonAura(G, P.x, P.y, false);
    if (!forceDismount) {
      G.say(`Đã xuống thú cưỡi ${cur ? cur.name : ''}.`, 1.8);
      audio.playUI();
      G.broadcastAppearanceUpdate?.();
      G.scheduleDebouncedSave?.('mount_toggle', 1500);
    }
    return;
  }

  if (forceDismount) return;
  if (G.dungeon) {
    G.say('Không thể triệu hồi thú cưỡi trong Bí Cảnh chật hẹp!', 2.4);
    return;
  }
  if ((P.mountCombatLock || 0) > 0) {
    G.say(`Đang giao chiến! Chờ ${P.mountCombatLock.toFixed(1)}s để lên thú lại.`, 1.8);
    return;
  }
  const m = getMountById(P.activeMountId) || getMountById(P.ownedMounts[0]);
  if (!m) return;
  P.activeMountId = m.id;
  P.mounted = true;
  P.med = false;
  P.absorbing = null;
  audio.playSkill();
  emitMountSummonAura(G, P.x, P.y, true);
  G.FX.push({ k: 'r', x: P.x, y: P.y, r: 64, c: m.trailColor, life: 0.45, m: 0.45 });
  G.say(`Triệu hồi ${m.name} (+${Math.round(m.speedBonus * 100)}% tốc độ${m.type === 'flying' ? ' · Bay vượt sông hồ' : ''})!`, 2.8);
  G.broadcastAppearanceUpdate?.();
  G.scheduleDebouncedSave?.('mount_toggle', 1500);
}

export function updateMountTrail(G, dt, moving) {
  const { P, FX } = G;
  if (!P || !P.mounted) return;
  const m = getActiveMount(P);
  if (!m) return;

  // Groups with dedicated biological FX (dragon tail & sword ribbon) emit gentler ambient particles
  P._mountFxTimer = (P._mountFxTimer || 0) - dt;
  const interval = moving ? 0.095 : 0.22;
  if (P._mountFxTimer > 0) return;
  P._mountFxTimer = interval;

  const alt = m.type === 'flying' ? (m.altitude || 26) : 0;
  const side = P.facingX || 1;
  const bx = P.x - side * 22 + (Math.random() - 0.5) * 14;
  const by = P.y + (m.type === 'flying' ? -alt + 8 : 14) + (Math.random() - 0.5) * 10;

  let col = Math.random() < 0.5 ? m.trailColor : m.trailColor2;
  if (m.trailKind === 'rainbow') {
    const pal = ['#ff5252', '#ffca28', '#69f0ae', '#40c4ff', '#e040fb'];
    col = pal[(Math.random() * pal.length) | 0];
  }

  FX.push({
    k: 'p',
    x: bx,
    y: by,
    vx: -side * (moving ? 55 : 14) + (Math.random() - 0.5) * 24,
    vy: (m.type === 'flying' ? 12 : -18) + (Math.random() - 0.5) * 18,
    c: col,
    r: m.trailKind === 'sword_beam' || m.trailKind === 'dragon_gold' ? 4.4 : 3.2,
    life: 0.44,
    m: 0.44,
  });
}

let selectedMountId = 'wind_wolf';
let previewMoveMode = true; // Default to live Run/Fly demo so players immediately see the v10 animation!
let previewRafId = 0;

export function stopMountPreview() {
  if (previewRafId) {
    cancelAnimationFrame(previewRafId);
    previewRafId = 0;
  }
}

function drawPreviewParticles(ctx, list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    f.life -= dt;
    if (f.life <= 0) { list.splice(i, 1); continue; }
    if (f.k === 'p' || f.k === 'dust' || f.k === 'leaf') {
      f.x += (f.vx || 0) * dt;
      f.y += (f.vy || 0) * dt;
      if (f.k === 'leaf') f.rot = (f.rot || 0) + dt * 7;
    }
    const a = Math.max(0, f.life / f.m);
    const prog = 1 - a;
    ctx.save();
    ctx.globalAlpha = a;
    if (f.k === 'wind_ring') {
      ctx.translate(f.x, f.y);
      ctx.scale(1, 0.42);
      ctx.strokeStyle = f.c || '#e0f7fa';
      ctx.globalAlpha = a * 0.72;
      ctx.lineWidth = Math.max(1.2, 3 * a);
      ctx.beginPath();
      ctx.arc(0, 0, (f.r || 32) * (0.35 + prog * 0.95), 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.k === 'dust') {
      ctx.fillStyle = f.c || 'rgba(215, 205, 175, 0.72)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, (f.r || 4) * (1.3 - a * 0.45), 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'leaf') {
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot || 0);
      ctx.fillStyle = f.c || '#e0f7fa';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'p') {
      ctx.fillStyle = f.c || '#ffd54a';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r || 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function startMountPreviewLoop(canvas, mount, ov) {
  stopMountPreview();
  if (!canvas || !mount) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const previewMount = {
    ...mount,
    drawW: Math.round(mount.drawW * 1.24),
    drawH: Math.round(mount.drawH * 1.24),
  };
  const animState = createMountAnimState();
  const previewFX = [];
  let lastTs = performance.now();

  const tick = (ts) => {
    if (!canvas.isConnected) {
      previewRafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.008, (ts - lastTs) / 1000));
    lastTs = ts;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.52;
    const feetY = previewMount.type === 'flying' ? h * 0.84 : h * 0.82;
    const isMoving = previewMoveMode;

    // For flying sword preview in move mode, drift past trail points leftward so curved ribbon flows visibly!
    if (previewMount.animGroup === 'sword' && isMoving) {
      for (const pt of animState.trailHistory) {
        pt.x -= dt * 135;
        pt.y += Math.sin(animState.time * 6) * dt * 14;
      }
    }

    stepMountAnim(animState, previewMount, {
      dt,
      moving: isMoving,
      speedRatio: isMoving ? (0.95 + (previewMount.speedBonus || 0.35) * 0.55) : 0,
      facingX: 1,
      moveDx: isMoving ? 1 : 0,
      moveDy: isMoving ? Math.sin(animState.time * 2.4) * 0.2 : 0,
      x: cx,
      feetY,
      FX: previewFX,
    });

    // Keep preview ground particles scrolling backward slightly when running
    if (isMoving) {
      for (const f of previewFX) {
        if (f.k === 'wind_ring') f.x -= dt * 60;
      }
    }

    drawPreviewParticles(ctx, previewFX, dt);
    drawAnimatedMount(ctx, previewMount, animState, cx, feetY, 1, isMoving);

    previewRafId = requestAnimationFrame(tick);
  };

  previewRafId = requestAnimationFrame(tick);
}

let mountFilterTab = 'ground'; // 'ground' | 'flying'

export function openMountsUI(G) {
  const { P } = G;
  if (!P) return;
  stopMountPreview();

  if (!P.ownedMounts || P.ownedMounts.length === 0) P.ownedMounts = ['wind_wolf'];
  if (!P.activeMountId) P.activeMountId = P.ownedMounts[0];
  if (!getMountById(selectedMountId)) selectedMountId = P.activeMountId;

  const render = () => {
    stopMountPreview();
    let curSel = getMountById(selectedMountId) || MOUNTS[0];
    const filtered = MOUNTS.filter((m) => m.type === mountFilterTab);
    if (!filtered.some((m) => m.id === curSel.id) && filtered.length > 0) {
      curSel = filtered[0];
      selectedMountId = curSel.id;
    }

    const owned = P.ownedMounts.includes(curSel.id);
    const isActive = P.activeMountId === curSel.id;
    const col = ITEM_COLORS[curSel.tier] || '#43a047';
    const groundCount = MOUNTS.filter((m) => m.type === 'ground').length;
    const flyingCount = MOUNTS.filter((m) => m.type === 'flying').length;

    const isMob = isMobilePopupViewport();
    const listHtml = filtered.map((m) => {
      const isOwn = P.ownedMounts.includes(m.id);
      const isAct = P.activeMountId === m.id;
      const mCol = ITEM_COLORS[m.tier] || '#43a047';
      return `<button type="button" class="ui-mount-card ${m.id === curSel.id ? 'selected' : ''}" data-msel="${m.id}">
        <img src="assets/sprites/${m.sprite}.png" alt="${m.name}">
        <div style="min-width:0;flex:1">
          <div style="font-size:${isMob ? '11.5px' : '13.5px'};font-weight:800;color:${mCol};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.name}</div>
          <div style="font-size:${isMob ? '10.5px' : '11.5px'};color:#6e4e2e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            <b>${RARITY_NAMES[m.tier]}</b> · +${Math.round(m.speedBonus * 100)}%${isMob ? (isAct ? ' · ★' : isOwn ? ' · ✓' : ` · ${formatSpiritStones(m.price)}`) : ''}
          </div>
          ${!isMob ? `<div style="font-size:11.5px;margin-top:3px;font-weight:700;color:${isAct ? '#b45309' : isOwn ? '#1b873f' : '#7c5e3c'}">
            ${isAct ? '★ Đang chọn làm thú cưỡi chính' : isOwn ? '✓ Đã sở hữu' : `🔒 Giá: ${formatSpiritStones(m.price)}`}
          </div>` : ''}
        </div>
      </button>`;
    }).join('');

    const bodyHtml = isMob ? `
      <div class="mob-md-split">
        <section class="ui-panel mob-no-scroll">
          <div class="ui-subtabs">
            <button type="button" class="ui-subtab ${mountFilterTab === 'ground' ? 'active' : ''}" data-mtab="ground">🐾 Dưới Đất (${groundCount})</button>
            <button type="button" class="ui-subtab ${mountFilterTab === 'flying' ? 'active' : ''}" data-mtab="flying">☁️ Trên Trời (${flyingCount})</button>
          </div>
          <div class="mob-mount-list">${listHtml}</div>
        </section>

        <section class="ui-panel mob-no-scroll">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-shrink:0">
            <span style="font-size:12px;font-weight:800;color:${col};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${curSel.name}</span>
            <span style="font-size:11px;font-weight:800;color:#3B1E06;white-space:nowrap">+${Math.round(curSel.speedBonus * 100)}% Tốc</span>
          </div>
          <div class="ui-mount-stage" style="min-height:0 !important;flex:1 1 0;--mcol:${curSel.trailColor};--mcol2:${curSel.trailColor2}">
            <div class="mt-mode-bar" style="position:absolute;top:5px;right:6px;z-index:4;display:flex;gap:4px">
              <button type="button" class="ui-btn ui-btn-xs ${!previewMoveMode ? 'ui-btn-gold' : 'ui-btn-sec'}" data-pmode="idle">Đứng</button>
              <button type="button" class="ui-btn ui-btn-xs ${previewMoveMode ? 'ui-btn-gold' : 'ui-btn-sec'}" data-pmode="move">${curSel.type === 'flying' ? 'Bay' : 'Chạy'}</button>
            </div>
            <canvas id="mtPreviewCanvas" width="380" height="190" style="max-height:100% !important"></canvas>
          </div>
          <div style="font-size:10.5px;color:#4D391F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0">
            ${curSel.type === 'flying' ? '☁️ Bay vượt sông hồ, núi non &amp; biển cả' : '🐾 Phi nước đại tốc độ cao kèm hào quang'}
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0">
            ${owned
              ? `<button type="button" class="ui-btn ui-btn-gold" data-mact="equip" style="flex:1;max-width:none">${isActive && P.mounted ? 'Xuống Thú' : 'Cưỡi Ngay'}</button>`
              : `<button type="button" class="ui-btn ui-btn-gold" data-mact="buy" style="flex:1;max-width:none">Mua (${formatSpiritStones(curSel.price)})</button>`}
          </div>
        </section>
      </div>
    ` : `
      <div class="ui-cols-2-left">
        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>🐎 Kho Thú Cưỡi (${P.ownedMounts.length}/${MOUNTS.length})</span>
            <div class="ui-subtabs">
              <button type="button" class="ui-subtab ${mountFilterTab === 'ground' ? 'active' : ''}" data-mtab="ground">🐾 Dưới Đất (${groundCount})</button>
              <button type="button" class="ui-subtab ${mountFilterTab === 'flying' ? 'active' : ''}" data-mtab="flying">☁️ Trên Trời (${flyingCount})</button>
            </div>
          </div>
          <div class="ui-scroll">${listHtml}</div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">
            <span style="color:${col}">${curSel.type === 'flying' ? '☁️' : '🐾'} ${curSel.name}</span>
            <span style="font-size:12px;color:#5c3718">Tốc độ: <b>+${Math.round(curSel.speedBonus * 100)}%</b> · ${RARITY_NAMES[curSel.tier]}</span>
          </div>

          <div class="ui-mount-stage" style="--mcol:${curSel.trailColor};--mcol2:${curSel.trailColor2}">
            <div class="mt-mode-bar" style="position:absolute;top:10px;right:12px;z-index:4;display:flex;gap:6px">
              <button type="button" class="ui-btn ui-btn-xs ${!previewMoveMode ? 'ui-btn-gold' : 'ui-btn-sec'}" data-pmode="idle">Đứng yên</button>
              <button type="button" class="ui-btn ui-btn-xs ${previewMoveMode ? 'ui-btn-gold' : 'ui-btn-sec'}" data-pmode="move">${curSel.type === 'flying' ? 'Bay thử' : 'Chạy thử'}</button>
            </div>
            <canvas id="mtPreviewCanvas" width="460" height="270"></canvas>
          </div>

          <div class="mt-detail-box" style="margin:0;padding:10px 12px;border-radius:4px;background:var(--popup-card,#FFFDF4);border:1px solid var(--popup-border,#C29F52);color:var(--popup-text,#1D1409);font-size:12.5px;line-height:1.5">
            <div><b>Phân loại:</b> ${curSel.type === 'flying' ? 'Thú Trên Trời — Bay vượt sông suối, hồ nước, cây cối & bụi rậm!' : 'Thú Dưới Đất — Phi nước đại kèm hào quang nguyên tố rực rỡ.'}</div>
            <div style="margin-top:4px;color:var(--popup-sub,#4D391F)">${curSel.desc}</div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto">
            ${owned
              ? `<button type="button" class="ui-btn ui-btn-gold" data-mact="equip">${isActive && P.mounted ? 'Xuống Thú Cưỡi (R)' : 'Chọn & Cưỡi Ngay (R)'}</button>`
              : `<button type="button" class="ui-btn ui-btn-gold" data-mact="buy">Mua (${formatSpiritStones(curSel.price)})</button>${curSel.diamondPrice ? `<button type="button" class="ui-btn ui-btn-jade" data-mact="buy_kc">💎 Mua (${curSel.diamondPrice.toLocaleString('vi-VN')} Kim Cương)</button>` : ''}`
            }
            <button type="button" class="ui-btn ui-btn-sec" data-mact="unlock_all" title="Mở khóa thử nghiệm cả 10 thú cưỡi">✨ Mở thử 10 thú</button>
          </div>
        </section>
      </div>
    `;

    openPersonalHubPage(G, {
      id: 'mounts',
      activeTab: 'mounts',
      icon: '🐎',
      title: 'Tọa Kỵ & Thú Cưỡi',
      mobileTitle: 'Thú Cưỡi',
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Nhấn <b>R</b> khi đang ngoài thế giới để lên/xuống thú cưỡi nhanh · <b>ESC</b> Đóng</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng (ESC)</button>`,
      reopen: () => openMountsUI(G),
      onClose: () => stopMountPreview(),
      onMount: (pageEl) => {
        const previewCanvas = pageEl.querySelector('#mtPreviewCanvas');
        startMountPreviewLoop(previewCanvas, curSel, null);

        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.hubTab || b.dataset.hubClose || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
          audio.playUI();

          if (b.dataset.mtab) {
            mountFilterTab = b.dataset.mtab;
            render();
            return;
          }
          if (b.dataset.pmode) {
            previewMoveMode = b.dataset.pmode === 'move';
            render();
            return;
          }
          if (b.dataset.msel) {
            selectedMountId = b.dataset.msel;
            render();
            return;
          }
          if (b.dataset.mact === 'buy') {
            if (!canAffordSpiritStones(P, curSel.price)) {
              G.say(`Không đủ Linh Thạch! Cần ${formatSpiritStones(curSel.price)} (hiện có ${formatSpiritStones(P.gold || 0)}).`, 2.8);
              return;
            }
            spendSpiritStones(P, curSel.price, 'buy_mount');
            if (!P.ownedMounts.includes(curSel.id)) P.ownedMounts.push(curSel.id);
            P.activeMountId = curSel.id;
            audio.playBreakthrough();
            G.say(`Đã sở hữu thú cưỡi ${curSel.name}!`, 3);
            G.autoSave();
            render();
            return;
          }
          if (b.dataset.mact === 'buy_kc' && curSel.diamondPrice > 0) {
            if (getCanonicalCurrencies(P).knb < curSel.diamondPrice) {
              G.say(`Không đủ ${curSel.diamondPrice} Kim Cương!`, 2.5);
              return;
            }
            spendCanonicalKnb(P, curSel.diamondPrice, 'buy_mount_diamond');
            if (!P.ownedMounts.includes(curSel.id)) P.ownedMounts.push(curSel.id);
            P.activeMountId = curSel.id;
            audio.playBreakthrough();
            G.say(`💎 Đã sở hữu thú cưỡi ${curSel.name}!`, 3);
            G.autoSave();
            render();
            return;
          }
          if (b.dataset.mact === 'equip') {
            if (P.activeMountId === curSel.id && P.mounted) {
              toggleMount(G);
              render();
            } else {
              stopMountPreview();
              P.activeMountId = curSel.id;
              P.mounted = false;
              P.mountCombatLock = 0;
              closeAllPages(G);
              toggleMount(G);
            }
            G.autoSave();
            return;
          }
          if (b.dataset.mact === 'unlock_all') {
            P.ownedMounts = MOUNTS.map((m) => m.id);
            audio.playBreakthrough();
            G.say('Đã mở khóa trải nghiệm toàn bộ 10 Thú Cưỡi (5 Đất & 5 Trời)!', 3.5);
            G.autoSave();
            render();
          }
        };
      },
    });
  };

  render();
}
