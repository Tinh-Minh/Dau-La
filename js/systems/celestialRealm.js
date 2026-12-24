import { openPage, closeAllPages } from '../core/uiManager.js';
import { CELESTIAL_HIDDEN_NPCS } from '../config/hiddenQuests.js';
import { openNpcInteractionModal } from './relationship.js';
import { realmLabel } from '../config/constants.js';
import { assets, shouldFlipSprite } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { startTribulation } from './tribulation.js';
import { recalcStats } from '../entities/player.js';
import { resetOverworldMonstersToHome } from '../entities/enemy.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';

// Thánh Thiên Giới uses its own fixed 4200x2800 floating-island coordinate space (independent of overworld 50x ZONE_W/ZONE_H)
export const CELESTIAL_W = 4200;
export const CELESTIAL_H = 2800;

// Floating Jade Islands in Thánh Thiên Giới (4200 x 2800)
export const CELESTIAL_ISLANDS = [
  // Central Main Island: Lăng Tiêu Bảo Điện & Địa Mạch Tiên Khí
  { id: 'main', name: 'Đảo Trung Tâm Lăng Tiêu', x: 1320, y: 840, w: 1560, h: 1120, color: '#eef7ff', rim: '#ffe082' },
  // West Island: Phi Thăng Đài & Vườn Bàn Đào
  { id: 'west', name: 'Vườn Bàn Đào Tây Thiên', x: 260, y: 1020, w: 820, h: 760, color: '#f3f9f2', rim: '#a5d6a7' },
  // North Island: Lôi Đình & Hỏa Diệm Tiên Đảo
  { id: 'north', name: 'Lôi Hỏa Tiên Đảo', x: 1540, y: 160, w: 1120, h: 520, color: '#fff4e6', rim: '#ffab40' },
  // East Island: Đan Thần & Chiến Thần Đảo
  { id: 'east', name: 'Thần Đan Chiến Đảo', x: 3120, y: 1000, w: 840, h: 780, color: '#f5f0ff', rim: '#ce93d8' },
  // South Island: Hàn Băng Tiên Trì
  { id: 'south', name: 'Hàn Băng Tiên Trì', x: 1540, y: 2120, w: 1120, h: 520, color: '#e8f7ff', rim: '#80deea' },
];

// Rainbow / Jade Bridges connecting the 5 islands
export const CELESTIAL_BRIDGES = [
  { id: 'cb_w', x: 1050, y: 1320, w: 300, h: 160, dir: 'h', label: 'Cầu Cầu Vồng Tây' },
  { id: 'cb_e', x: 2850, y: 1320, w: 300, h: 160, dir: 'h', label: 'Cầu Bạch Ngọc Đông' },
  { id: 'cb_n', x: 2020, y: 650, w: 160, h: 220, dir: 'v', label: 'Cầu Tiên Vân Bắc' },
  { id: 'cb_s', x: 2020, y: 1930, w: 160, h: 220, dir: 'v', label: 'Cầu Băng Ngọc Nam' },
];

export const CELESTIAL_VEIN = {
  x: 2100,
  y: 1480,
  r: 115,
  name: 'Địa Mạch Tiên Khí (+400% Tu Vi)',
};

export const CELESTIAL_RETURN_PORTAL = {
  x: 660,
  y: 1400,
  r: 62,
  name: 'Cổng Giáng Giới (Về Hạ Giới)',
};

export const CELESTIAL_PALACE = {
  x: 1920,
  y: 960,
  w: 360,
  h: 220,
  name: 'Lăng Tiêu Bảo Điện',
  sprite: 'bldg_celestial_palace',
};

export const CELESTIAL_PROPS = [
  // Bàn Đào peach trees
  { x: 440, y: 1140, w: 120, h: 130, sprite: 'prop_peach' },
  { x: 560, y: 1640, w: 120, h: 130, sprite: 'prop_peach' },
  { x: 860, y: 1160, w: 115, h: 125, sprite: 'prop_peach' },
  { x: 1480, y: 1020, w: 120, h: 130, sprite: 'prop_peach' },
  { x: 2720, y: 1020, w: 120, h: 130, sprite: 'prop_peach' },
  { x: 1520, y: 1780, w: 115, h: 125, sprite: 'prop_willow' },
  { x: 2680, y: 1780, w: 115, h: 125, sprite: 'prop_willow' },
  // Spirit waterfalls & pavilions
  { x: 1400, y: 1420, w: 110, h: 120, sprite: 'prop_waterfall' },
  { x: 2800, y: 1420, w: 110, h: 120, sprite: 'prop_waterfall' },
  { x: 1660, y: 2280, w: 110, h: 120, sprite: 'prop_waterfall' },
  { x: 2540, y: 2280, w: 110, h: 120, sprite: 'prop_waterfall' },
  { x: 420, y: 1400, w: 130, h: 110, sprite: 'bldg_pavilion' },
  { x: 3680, y: 1160, w: 130, h: 110, sprite: 'bldg_pavilion' },
  // Stone lanterns lining the palace approach
  { x: 1960, y: 1240, w: 46, h: 64, sprite: 'prop_stone_lantern' },
  { x: 2240, y: 1240, w: 46, h: 64, sprite: 'prop_stone_lantern' },
  { x: 1960, y: 1680, w: 46, h: 64, sprite: 'prop_stone_lantern' },
  { x: 2240, y: 1680, w: 46, h: 64, sprite: 'prop_stone_lantern' },
  { x: 660, y: 1280, w: 54, h: 72, sprite: 'prop_stele' },
];

// 6 Celestial Deities (Chân Tiên -> Đại La Kim Tiên / Thánh Nhân)
export const CELESTIAL_DEITIES = [
  {
    id: 'god_emperor',
    nm: 'Thiên Đế · Ngọc Hoàng (Đại La Kim Tiên)',
    shortName: 'Thiên Đế',
    x: 2100,
    y: 1230,
    lv: 108,
    sprite: 'god_emperor',
    auraColor: '#ffd740',
    blessing: 'atk',
    lines: [
      ['Thiên Đế', 'Hoan nghênh tân Chân Tiên bước vào Lăng Tiêu Bảo Điện của Thánh Thiên Giới!'],
      ['Thiên Đế', 'Địa Mạch Tiên Khí ngay trước điện cho tốc độ tu luyện +400%. Hãy tiếp tục chứng đạo Đại La Kim Tiên!'],
    ],
  },
  {
    id: 'god_thunder',
    nm: 'Lôi Thần · Cửu Thiên Ứng Nguyên (Kim Tiên)',
    shortName: 'Lôi Thần',
    x: 1840,
    y: 420,
    lv: 94,
    sprite: 'god_thunder',
    auraColor: '#82b1ff',
    blessing: 'tribResist',
    lines: [
      ['Lôi Thần', 'Ha ha! Ngươi vượt qua Cửu Trọng Đại Thiên Kiếp mà không hóa tro bụi, quả có cốt cách!'],
      ['Lôi Thần', 'Ta ban cho ngươi Lôi Pháp Hộ Thể — lần độ kiếp sau giảm mạnh thương tổn Thiên Lôi!'],
    ],
  },
  {
    id: 'god_fire',
    nm: 'Hỏa Thần · Chúc Dung Tiên Quân (Kim Tiên)',
    shortName: 'Hỏa Thần',
    x: 2360,
    y: 420,
    lv: 92,
    sprite: 'god_fire',
    auraColor: '#ff7043',
    blessing: 'fire',
    lines: [
      ['Hỏa Thần', 'Chân Hỏa Tam Muội của ta có thể nung chảy cả Tinh Thần!'],
      ['Hỏa Thần', 'Nếu ngươi có Thiên Phú Đan Đế, hãy luyện Thần Đan Cửu Chuyển để tăng vĩnh viễn toàn thuộc tính!'],
    ],
  },
  {
    id: 'god_ice',
    nm: 'Băng Thần · Huyền Minh Tiên Tử (Chân Tiên)',
    shortName: 'Băng Thần',
    x: 2100,
    y: 2360,
    lv: 90,
    sprite: 'god_ice',
    auraColor: '#80deea',
    blessing: 'heal',
    lines: [
      ['Băng Thần', 'Hàn Băng Tiên Trì này tĩnh lặng vạn năm, rất hợp để lắng đọng đạo tâm.'],
      ['Băng Thần', 'Để ta dùng Tiên Tuyền hồi phục trọn vẹn sinh lực và linh lực cho đạo hữu.'],
    ],
  },
  {
    id: 'god_war',
    nm: 'Chiến Thần · Nhị Lang Hiển Thánh (Kim Tiên)',
    shortName: 'Chiến Thần',
    x: 3420,
    y: 1260,
    lv: 98,
    sprite: 'god_war',
    auraColor: '#ff5252',
    blessing: 'spar',
    lines: [
      ['Chiến Thần', 'Đao thương bất nhập, chiến ý phá cửu thiên! Ngươi đã chinh phục đủ 8 Phó Bản Ẩn Hạ Giới chưa?'],
      ['Chiến Thần', 'Ta tặng ngươi một luồng Chiến Ý Thiên Đạo (+500 Tu Vi)!'],
    ],
  },
  {
    id: 'god_alchemy',
    nm: 'Đan Thần · Thái Thượng Lão Quân (Đại La Kim Tiên)',
    shortName: 'Đan Thần',
    x: 3420,
    y: 1540,
    lv: 105,
    sprite: 'god_alchemy',
    auraColor: '#69f0ae',
    blessing: 'alchemy',
    lines: [
      ['Đan Thần', 'Lò Bát Quái của lão phu luyện hóa vạn vật. Đan đạo chú trọng Hỏa Hầu và Thiên Phú!'],
      ['Đan Thần', 'Đạo hữu có muốn mở Đan Đường ngay tại đây để luyện Thần Đan không?'],
    ],
  },
];

// Check if (x, y) is walkable on any island or bridge
export function isOnCelestialGround(x, y, pad = 12) {
  for (const isl of CELESTIAL_ISLANDS) {
    if (x >= isl.x + pad && x <= isl.x + isl.w - pad && y >= isl.y + pad && y <= isl.y + isl.h - pad) {
      return true;
    }
  }
  for (const br of CELESTIAL_BRIDGES) {
    if (x >= br.x - pad && x <= br.x + br.w + pad && y >= br.y - pad && y <= br.y + br.h + pad) {
      return true;
    }
  }
  return false;
}

export function clampToCelestialGround(ent, prevX, prevY) {
  if (isOnCelestialGround(ent.x, ent.y, 10)) return;
  if (isOnCelestialGround(ent.x, prevY, 10)) {
    ent.y = prevY;
    return;
  }
  if (isOnCelestialGround(prevX, ent.y, 10)) {
    ent.x = prevX;
    return;
  }
  ent.x = prevX;
  ent.y = prevY;
}

export function enterCelestialRealm(G) {
  if (!G.P || G.inCelestialRealm) return;
  if (G.dungeon) G.exitDungeon(false);
  G.inHomestead = false;
  G.inSect = false;
  G.lowerWorldCache = {
    x: G.P.x,
    y: G.P.y,
    E: G.E,
    B: G.B,
    rings: G.groundRings,
  };
  G.clearCrimeAndAggro?.();
  G.inCelestialRealm = true;
  assets.prefetchCelestialAssets?.();
  G.E = [];
  G.B = [];
  G.groundRings = [];
  G.P.x = CELESTIAL_RETURN_PORTAL.x + 110;
  G.P.y = CELESTIAL_RETURN_PORTAL.y;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.P.med = false;
  G.P.absorbing = null;
  G.zn = 'Thánh Thiên Giới';
  G.syncCompanions();
  G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 160, c: '#ffd740', life: 1.0, m: 1.0 });
  audio.playTeleport();
  G.say('✦ Chào mừng đến THÁNH THIÊN GIỚI! Địa Mạch Tiên Khí tại Lăng Tiêu Điện cho +400% Tu Vi!', 5.5);
  G.saveNowMilestone?.('map_transition');
}

export function exitCelestialRealm(G, toCity = false) {
  if (!G.inCelestialRealm) return;
  const cache = G.lowerWorldCache;
  G.inCelestialRealm = false;
  G.clearCrimeAndAggro?.();
  G.B = [];
  G.groundRings = cache ? cache.rings : [];
  G.E = cache ? cache.E : [];
  if (toCity) {
    G.P.x = 560;
    G.P.y = 600;
  } else if (cache) {
    G.P.x = cache.x;
    G.P.y = cache.y;
  }
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  resetOverworldMonstersToHome(G.E);
  G.zn = toCity ? 'Thiên Thành' : 'Thần Vực Hỗn Nguyên';
  G.syncCompanions();
  G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 140, c: '#4dd0e1', life: 0.9, m: 0.9 });
  audio.playTeleport();
  G.say('Đã giáng lâm trở về Hạ Giới!', 3.5);
  G.saveNowMilestone?.('map_transition');
}

export function interactCelestialRealm(G) {
  const { P } = G;
  if (!P) return false;

  // 1. Return portal to Lower World
  if (Math.hypot(P.x - CELESTIAL_RETURN_PORTAL.x, P.y - CELESTIAL_RETURN_PORTAL.y) < 88) {
    exitCelestialRealm(G, false);
    return true;
  }

  // 1b. Talk to any of the 8 Celestial Hidden NPCs
  for (const h of CELESTIAL_HIDDEN_NPCS) {
    if (Math.hypot(P.x - h.x, P.y - h.y) < 95) {
      openNpcInteractionModal(G, h, null, '');
      return true;
    }
  }

  // 2. Talk to any of the 6 Celestial Deities
  for (const d of CELESTIAL_DEITIES) {
    if (Math.hypot(P.x - d.x, P.y - d.y) < 95) {
      G.startDialog(d.lines, () => {
        if (d.blessing === 'heal') {
          P.hp = P.mhp;
          P.mp = P.mmp;
          G.say('❄ Băng Thần ban Tiên Tuyền: Hồi phục 100% Sinh Lực & Linh Lực!', 3.5);
        } else if (d.blessing === 'spar') {
          G.gainXP(500);
          G.say('⚔ Chiến Thần ban Chiến Ý Thiên Đạo: +500 Tu Vi!', 3.5);
        } else if (d.blessing === 'alchemy') {
          G.openAlchemy();
        } else if (d.blessing === 'tribResist') {
          if (!P.pillBuffs) P.pillBuffs = {};
          P.pillBuffs.tribResist = { pct: 40, t: 300, maxT: 300, name: 'Lôi Pháp Hộ Thể' };
          G.say('⚡ Lôi Thần ban phúc: +40% Kháng Thiên Kiếp trong 5 phút!', 4);
        } else {
          G.gainXP(250);
          G.say(`✨ ${d.shortName} ban Tiên Phúc (+250 Tu Vi)!`, 3.5);
        }
        audio.playPickup();
      });
      return true;
    }
  }
  return false;
}

export function openAscensionModal(G) {
  if (!G.P || G.D) return;
  const P = G.P;
  const canRealAscend = P.lv >= 81;
  const alreadyAscended = !!P.ascended;

  const statusMsg = alreadyAscended
    ? `Đạo hữu đã chứng đạo <b>${realmLabel(P.lv)}</b> và mở khóa Cổng Thánh Thiên Giới. Có thể tự do đi lại giữa Hạ Giới và Tiên Giới!`
    : canRealAscend
      ? 'Đạo hữu đã đạt <b>Độ Kiếp Kỳ tầng 9</b>! Vượt qua 9 đợt Đại Thiên Kiếp Phi Thăng để bước lên Thánh Thiên Giới (Chân Tiên → Đại La Kim Tiên).'
      : `Yêu cầu đạt <b>Độ Kiếp Kỳ tầng 9 (cấp 81)</b> — hiện tại: cấp ${P.lv} (${realmLabel(P.lv)}) để độ Đại Thiên Kiếp Phi Thăng.`;

  let actionBtn = '';
  if (alreadyAscended) {
    actionBtn = `<button type="button" data-act="enter" class="ui-btn ui-btn-gold" style="width:100%;max-width:none">☁️ Bước Lên Thánh Thiên Giới</button>`;
  } else if (canRealAscend) {
    actionBtn = `<button type="button" data-act="trib" class="ui-btn ui-btn-danger" style="width:100%;max-width:none">⚡ Khởi Động Đại Thiên Kiếp Phi Thăng (9 Đợt)</button>`;
  } else {
    actionBtn = `<button type="button" data-act="quick_test" class="ui-btn ui-btn-gold" style="width:100%;max-width:none">🌟 Trải Nghiệm Nhanh: Phi Thăng Lên Chân Tiên (Cấp 82)</button>`;
  }

  openPage(G, {
    id: 'celestial_ascension',
    icon: '✦',
    title: 'Phi Thăng Đài — Thánh Thiên Giới',
    subtitle: `Cảnh giới hiện tại: ${realmLabel(P.lv)} (Cấp ${P.lv})`,
    theme: 'ink',
    bodyHtml: `
      <div class="ui-grid-2-eq" style="max-width:920px;margin:0 auto">
        <section class="ui-panel" style="border-color:rgba(255,213,79,0.5)">
          <div class="ui-panel-title">☁️ Tiên Giới Kỳ Cảnh</div>
          <div style="font-size:13px;color:#1F1912;line-height:1.6;margin-bottom:10px">${statusMsg}</div>
          <div style="font-size:12.5px;color:#1B5599;line-height:1.6">
            • Bản đồ Tiên Giới rộng <b>4200×2800</b> với 6 Vị Thần Tiên cổ đại.<br>
            • Địa Mạch Tiên Khí ban thưởng <b>+400% tốc độ Tu Vi</b>.<br>
            • Cảnh báo Độ Kiếp: Tuyệt đối không để người thứ 2 (kể cả Đệ Tử/Con xuất chiến) bước vào vòng Lôi Vực 340px (<b>+500% sát thương sét</b>)!
          </div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">⚡ Nghi Thức Phi Thăng</div>
          <div style="font-size:12.5px;color:#524331;margin-bottom:14px">
            ${alreadyAscended
              ? 'Cổng Tiên Giới đã mở vĩnh viễn. Nhấn bên dưới để bước lên Thánh Thiên Giới.'
              : canRealAscend
                ? 'Chuẩn bị Đan kháng kiếp & Hồi Huyết trước khi kích hoạt 9 đợt Thiên Lôi.'
                : 'Chưa đủ cấp 81? Bạn có thể dùng chế độ Trải Nghiệm Nhanh để nâng lên Chân Tiên tầng 1 & khám phá ngay 6 Vị Thần Tiên.'}
          </div>
          ${actionBtn}
        </section>
      </div>
    `,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button[data-act]');
        if (!b) return;
        audio.playUI();
        closeAllPages(G);
        if (b.dataset.act === 'enter') {
          enterCelestialRealm(G);
        } else if (b.dataset.act === 'trib') {
          startTribulation(G, true);
        } else if (b.dataset.act === 'quick_test') {
          if (P.lv < 82) {
            const diff = 82 - P.lv;
            P.lv = 82;
            P.statPts = (P.statPts || 0) + diff * 5 + 60;
            recalcStats(P);
            P.hp = P.mhp;
            P.mp = P.mmp;
          }
          P.ascended = true;
          enterCelestialRealm(G);
        }
      };
    },
  });
}

export function renderCelestialRealm(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, drawAuraFn) {
  // 1. Radiant white-gold celestial cloud sea background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CELESTIAL_H);
  bgGrad.addColorStop(0, '#c7e8ff');
  bgGrad.addColorStop(0.5, '#e8f5ff');
  bgGrad.addColorStop(1, '#fff3d6');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CELESTIAL_W, CELESTIAL_H);

  // Drifting golden-white clouds in the abyss below islands
  ctx.save();
  for (let i = 0; i < 38; i++) {
    const cx = ((i * 397 + now * (12 + (i % 4) * 5)) % (CELESTIAL_W + 400)) - 200;
    const cy = (i * 223) % CELESTIAL_H;
    if (cx < vLeft - 260 || cx > vRight + 260 || cy < vTop - 160 || cy > vBottom + 160) continue;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 248, 220, 0.58)' : 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 150 + (i % 5) * 35, 52 + (i % 3) * 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Rainbow & Jade Bridges
  for (const br of CELESTIAL_BRIDGES) {
    if (br.x + br.w < vLeft || br.x > vRight || br.y + br.h < vTop || br.y > vBottom) continue;
    const grad = br.dir === 'h'
      ? ctx.createLinearGradient(br.x, br.y, br.x, br.y + br.h)
      : ctx.createLinearGradient(br.x, br.y, br.x + br.w, br.y);
    grad.addColorStop(0, 'rgba(255, 213, 74, 0.85)');
    grad.addColorStop(0.25, 'rgba(128, 222, 234, 0.92)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.75, 'rgba(206, 147, 216, 0.92)');
    grad.addColorStop(1, 'rgba(255, 213, 74, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(br.x, br.y, br.w, br.h);
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 4;
    ctx.strokeRect(br.x, br.y, br.w, br.h);
  }

  // 3. Floating Jade Islands with golden rims & under-cliff shadows
  for (const isl of CELESTIAL_ISLANDS) {
    if (isl.x + isl.w < vLeft - 80 || isl.x > vRight + 80 || isl.y + isl.h < vTop - 80 || isl.y > vBottom + 80) continue;
    // Floating rock underside shadow
    ctx.fillStyle = 'rgba(130, 165, 195, 0.45)';
    ctx.beginPath();
    ctx.roundRect(isl.x + 14, isl.y + 24, isl.w, isl.h, 36);
    ctx.fill();

    // Island top jade floor
    ctx.fillStyle = isl.color;
    ctx.beginPath();
    ctx.roundRect(isl.x, isl.y, isl.w, isl.h, 36);
    ctx.fill();

    // Golden immortal border
    ctx.strokeStyle = isl.rim;
    ctx.lineWidth = 6;
    ctx.stroke();

    // Subtle jade tile grid inside island
    ctx.strokeStyle = 'rgba(210, 190, 130, 0.18)';
    ctx.lineWidth = 1.5;
    for (let gx = isl.x + 128; gx < isl.x + isl.w; gx += 128) {
      ctx.beginPath(); ctx.moveTo(gx, isl.y + 12); ctx.lineTo(gx, isl.y + isl.h - 12); ctx.stroke();
    }
    for (let gy = isl.y + 128; gy < isl.y + isl.h; gy += 128) {
      ctx.beginPath(); ctx.moveTo(isl.x + 12, gy); ctx.lineTo(isl.x + isl.w - 12, gy); ctx.stroke();
    }

    // Island name banner
    ctx.fillStyle = '#5d4037';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isl.name, isl.x + isl.w / 2, isl.y + 32);
  }

  // 4. Địa Mạch Tiên Khí (+400% Tu Vi)
  const cv = CELESTIAL_VEIN;
  if (cv.x > vLeft - 160 && cv.x < vRight + 160 && cv.y > vTop - 160 && cv.y < vBottom + 160) {
    ctx.save();
    const grad = ctx.createRadialGradient(cv.x, cv.y, 10, cv.x, cv.y, cv.r);
    grad.addColorStop(0, 'rgba(255, 245, 157, 0.65)');
    grad.addColorStop(0.6, 'rgba(105, 240, 174, 0.32)');
    grad.addColorStop(1, 'rgba(255, 215, 64, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cv.x, cv.y, cv.r, 0, Math.PI * 2); ctx.fill();

    ctx.translate(cv.x, cv.y);
    ctx.rotate(now * 0.55);
    ctx.strokeStyle = '#ffd740';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(0, 0, cv.r * 0.85, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.fillStyle = '#b45309';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`✦ ${cv.name}`, cv.x, cv.y + cv.r + 16);
  }

  // 5. Return Portal to Lower World
  const rp = CELESTIAL_RETURN_PORTAL;
  if (rp.x > vLeft - 120 && rp.x < vRight + 120 && rp.y > vTop - 120 && rp.y < vBottom + 120) {
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(-now * 0.6);
    assets.drawSprite(ctx, 'array_teleport', 0, 0, 124, 124, false, () => {
      ctx.strokeStyle = '#ffd740'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.restore();
    ctx.fillStyle = '#0277bd';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`[E] ${rp.name}`, rp.x, rp.y + 72);
  }

  // 6. Lăng Tiêu Bảo Điện
  const pal = CELESTIAL_PALACE;
  if (pal.x + pal.w > vLeft - 100 && pal.x < vRight + 100 && pal.y + pal.h > vTop - 100 && pal.y < vBottom + 100) {
    renderQueue.push({
      y: pal.y + pal.h,
      draw: () => {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath(); ctx.ellipse(pal.x + pal.w / 2, pal.y + pal.h - 10, pal.w * 0.48, 28, 0, 0, Math.PI * 2); ctx.fill();
        assets.drawSprite(ctx, pal.sprite, pal.x + pal.w / 2, pal.y + pal.h / 2 - 12, pal.w + 40, pal.h + 70, false, () => {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 213, 74, 0.72)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 5]);
          ctx.strokeRect(pal.x, pal.y, pal.w, pal.h);
          ctx.restore();
        });
        ctx.fillStyle = '#b45309';
        ctx.font = '800 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('✦ Lăng Tiêu Bảo Điện ✦', pal.x + pal.w / 2, pal.y - 16);
      },
    });
  }

  // 7. Celestial Props
  for (const pr of CELESTIAL_PROPS) {
    if (pr.x < vLeft - 120 || pr.x > vRight + 120 || pr.y < vTop - 120 || pr.y > vBottom + 120) continue;
    renderQueue.push({
      y: pr.y + pr.h * 0.4,
      draw: () => {
        assets.drawSprite(ctx, pr.sprite, pr.x, pr.y, pr.w, pr.h, false);
      },
    });
  }

  // 8. 6 Celestial Deities (with Golden God Halos!)
  for (const d of CELESTIAL_DEITIES) {
    if (d.x < vLeft - 100 || d.x > vRight + 100 || d.y < vTop - 100 || d.y > vBottom + 100) continue;
    const feetY = d.y + 28;
    renderQueue.push({
      y: feetY,
      draw: () => {
        if (drawAuraFn) drawAuraFn(ctx, d.lv, d.x, d.y, feetY, now, true);
        ctx.fillStyle = 'rgba(255, 215, 64, 0.25)';
        ctx.beginPath(); ctx.ellipse(d.x, feetY, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
        assets.drawAnimatedEntity(ctx, d.sprite, d.x, feetY, 74, 74, {
          flipX: shouldFlipSprite(d.sprite, G.P && G.P.x < d.x ? -1 : 1),
          moving: false,
          now,
          phase: d.x * 0.02,
          fallbackFn: () => {
            ctx.fillStyle = d.auraColor;
            ctx.beginPath(); ctx.arc(d.x, d.y, 20, 0, Math.PI * 2); ctx.fill();
          },
        });
      },
    });
    labels.push({ x: d.x, y: d.y - 46, text: `✦ ${d.nm}`, color: '#ffd740', hpRatio: null, isBoss: true });
  }

  // 9. 8 Celestial Hidden NPCs (Stage 1 v16)
  for (const h of CELESTIAL_HIDDEN_NPCS) {
    if (h.x < vLeft - 100 || h.x > vRight + 100 || h.y < vTop - 100 || h.y > vBottom + 100) continue;
    const feetY = h.y + 24;
    renderQueue.push({
      y: feetY,
      draw: () => {
        ctx.fillStyle = 'rgba(255, 224, 130, 0.22)';
        ctx.beginPath(); ctx.ellipse(h.x, feetY, 20, 7.5, 0, 0, Math.PI * 2); ctx.fill();
        assets.drawAnimatedEntity(ctx, h.sprite, h.x, feetY, 62, 62, {
          flipX: shouldFlipSprite(h.sprite, G.P && G.P.x < h.x ? -1 : 1),
          moving: false, now, phase: h.x * 0.025,
          fallbackFn: () => { ctx.fillStyle = h.c || '#ffe082'; ctx.beginPath(); ctx.arc(h.x, h.y, 17, 0, Math.PI * 2); ctx.fill(); },
        });
      },
    });
    labels.push({ x: h.x, y: h.y - 38, text: `${h.uniqueManual ? '🌟 ' : '📜 '}${h.nm}`, color: '#ffe082', hpRatio: null });
  }
}
