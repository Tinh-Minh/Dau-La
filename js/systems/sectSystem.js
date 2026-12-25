import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { escapeHtml, sanitizeEntityName } from '../core/sanitize.js';
import { upgradeCompanionRealm, getCompanionRealmUpgradeCost, MAX_DEPLOYED_COMPANIONS, getDeployableUnits } from './companionTrain.js';
import {
  DISCIPLE_RANKS,
  PERSONAL_DISCIPLE_RULES,
  FOLLOW_LOCK_MSG,
  generateSectId,
  getActiveSectId,
  getDiscipleRankDef,
  getMaxPersonalDisciples,
  ensureSectIdentityAndDisciples,
  canUnitFollowPlayer,
  canPromoteToInnerDisciple,
  promoteToInnerDisciple,
  evaluatePersonalDiscipleEligibility,
  promoteToPersonalDisciple,
  purgeAllSectDisciplesOnSectLost,
} from './discipleMastery.js';
import { openCompanionAlchemyModal, collectCompanionPillsToBag } from './companionAlchemy.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { makeMaterial, addItemToBag } from '../config/items.js';
import { getMaxSkillsForQuality, gainSkillMastery, openSkillTeachingModal } from './skillTeaching.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import { SECT_W, SECT_H, SECT_LOCS, getSectColliders, renderSectWorldRich } from '../render/privateMaps.js';
import { findUserOpenWorldSect, openSectTerritoryBuildModal, openSectClaimPreview, syncLocalPlayerSectOwnership, dissolveLocalOpenWorldSect } from './openWorldSect.js';
export { SECT_W, SECT_H, SECT_LOCS, getSectColliders };

// SECT_W (2800) & SECT_H (2000) re-exported from ../render/privateMaps.js

// Scenic mountain entrance on the Overworld (north-east of Thiên Thành)
export const SECT_OVERWORLD_GATE = { x: 1740, y: 520, r: 82, name: 'Sơn Môn Đỉnh Linh Sơn' };

export const DISCIPLE_QUALITIES = [
  { id: 'mortal', label: 'Phàm Phẩm', color: '#3B3328', weight: 45, trainMult: 1.0, sprite: 'disciple_mortal', talent: 'Cần Cù Tạp Dịch' },
  { id: 'spirit', label: 'Linh Phẩm', color: '#146630', weight: 30, trainMult: 1.4, sprite: 'disciple_spirit', talent: 'Linh Căn Thanh Thuần' },
  { id: 'earth', label: 'Địa Phẩm', color: '#104B8C', weight: 16, trainMult: 1.8, sprite: 'disciple_earth', talent: 'Địa Mạch Kiếm Cốt' },
  { id: 'heaven', label: 'Thiên Phẩm', color: '#6A1E9C', weight: 7, trainMult: 2.3, sprite: 'disciple_heaven', talent: 'Kiếm Tâm Thông Minh' },
  { id: 'saint', label: 'Thánh Phẩm', color: '#A31616', weight: 2, trainMult: 3.0, sprite: 'disciple_saint', talent: 'Tuyệt Thế Thiên Kiêu' },
];

export const SECT_ROLES = [
  { id: 'outer', label: 'Đệ Tử Ngoại Môn' },
  { id: 'inner', label: 'Đệ Tử Nội Môn' },
  { id: 'core', label: 'Đệ Tử Chân Truyền' },
];

export const SECT_TASKS = [
  { id: 'train', label: '⚔️ Luyện Võ (Tăng Cấp & Thông Thạo)' },
  { id: 'garden', label: '🌿 Trồng Linh Thảo & Luyện Đan (+Linh Thạch)' },
  { id: 'guard', label: '🛡️ Canh Gác Sơn Môn' },
  { id: 'expedition', label: '🗺️ Đi Lịch Luyện (Mang về Đá Cường Hóa)' },
];

// SECT_LOCS re-exported from ../render/privateMaps.js

const SURNAMES = ['Lý', 'Trần', 'Tô', 'Bạch', 'Hàn', 'Diệp', 'Lâm', 'Mộ', 'Thẩm', 'Vân'];
const NAMES = ['Thanh Phong', 'Vân Nhi', 'Hạo Thiên', 'Nhược Thủy', 'Kiếm Tâm', 'Minh Nguyệt', 'Lăng Tiêu', 'Tử Hiên', 'Băng Tâm', 'Trường An'];
const STORIES = [
  'Vượt vạn dặm tầm sư học đạo, nguyện dốc lòng cống hiến cho Tông Môn.',
  'Gia tộc gặp biến cố, nghe danh Tông Chủ uy chấn đại lục nên tìm tới bái sư.',
  'Từ nhỏ yêu thích kiếm đạo và đan thuật, khát khao đột phá cảnh giới.',
  'Ẩn tu sơn dã nhiều năm, cảm ứng linh khí đỉnh sơn nên hạ sơn cầu đạo.',
];
const HEAVEN_TALENTS = ['Kiếm Tâm Thông Minh', 'Hỏa Linh Đan Đồng', 'Bất Bại Chiến Thể', 'Thiên Lôi Linh Căn'];

export function getQualityDef(qId) {
  return DISCIPLE_QUALITIES.find((q) => q.id === qId) || DISCIPLE_QUALITIES[0];
}

export function getMaxDisciples(sectLv = 1) {
  return Math.min(25, 5 * Math.max(1, Math.min(5, sectLv | 0)));
}

export function canFoundSect(P) {
  if (!P) return { ok: false, reason: 'Chưa có nhân vật.' };
  const byRealm = (P.lv || 1) >= 19; // Kim Đan Kỳ (Lv 19+)
  const byWealth = (P.gold || 0) >= 1500 || ((P.lifeSkills?.trading?.lv || 1) >= 3);
  if (byRealm || byWealth) return { ok: true, cost: 800 };
  return {
    ok: false,
    reason: 'Cần đạt tối thiểu Kim Đan Kỳ (Cấp 19) HOẶC tích lũy 1.500 Linh Thạch / Thương Nhân Cấp 3 để Khai Sơn Lập Phái!',
  };
}

export function foundSect(P, { name, slogan, color = '#4fc3f7' }) {
  const check = canFoundSect(P);
  if (!check.ok) return { ok: false, error: check.reason };
  if (P.sect && P.sect.founded) return { ok: false, error: 'Bạn đã thành lập Sơn Môn rồi!' };
  const cost = check.cost || 800;
  if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost} Linh Thạch làm quỹ Khai Sơn.` };
  P.gold -= cost;
  const freshSectId = generateSectId();
  P.sect = {
    id: freshSectId,
    founded: true,
    name: sanitizeEntityName(name, 'Thanh Vân Môn', 24),
    slogan: sanitizeEntityName(slogan, 'Đạo Tâm Bất Diệt · Kiếm Chỉ Thương Khung', 48),
    color,
    level: 1,
    treasury: 200,
    disciples: [],
    applicants: [],
    lastRecruitTs: Date.now(),
    lastTickTs: Date.now(),
    deputyChildId: null,
  };
  spawnApplicants(P.sect, 3);
  audio.playLevelUp?.();
  return { ok: true, sect: P.sect };
}

export async function dissolveSect(G) {
  if (!G || !G.P) return { ok: false, error: 'Chưa có nhân vật.' };
  const P = G.P;
  if (!P.sect || !P.sect.founded) return { ok: false, error: 'Bạn hiện chưa có Sơn Môn để giải tán.' };
  const oldName = P.sect.name || 'Sơn Môn';
  await dissolveLocalOpenWorldSect(G).catch(() => {});
  const purged = purgeAllSectDisciplesOnSectLost(G, 'dissolved');
  audio.playUI?.();
  G.say?.(`💥 Đã giải tán Sơn Môn [${oldName}]! Toàn bộ đệ tử môn phái cũ đã rời đi (${purged.keptChildrenCount > 0 ? `giữ nguyên ${purged.keptChildrenCount} Con Cái` : 'không còn đệ tử đi theo'}).`, 5);
  G.saveNowMilestone?.('sect_dissolved') || G.autoSave?.();
  return { ok: true, oldName, ...purged };
}

export function rollDiscipleQuality(rng = Math.random, forcedQuality = null) {
  if (forcedQuality) return getQualityDef(forcedQuality);
  const r = rng() * 100;
  let acc = 0;
  for (const q of DISCIPLE_QUALITIES) {
    acc += q.weight;
    if (r < acc) return q;
  }
  return DISCIPLE_QUALITIES[0];
}

export function spawnApplicants(sect, count = 3, rng = Math.random, guaranteedQualities = null) {
  if (!sect) return [];
  sect.applicants = [];
  for (let i = 0; i < count; i++) {
    const q = rollDiscipleQuality(rng, guaranteedQualities && guaranteedQualities[i] ? guaranteedQualities[i] : null);
    const fullName = `${SURNAMES[(rng() * SURNAMES.length) | 0]} ${NAMES[(rng() * NAMES.length) | 0]}`;
    const talent = q.id === 'heaven'
      ? HEAVEN_TALENTS[(rng() * HEAVEN_TALENTS.length) | 0]
      : q.talent;
    sect.applicants.push({
      id: `app_${Date.now().toString(36)}_${i}_${Math.floor(rng() * 999)}`,
      name: fullName,
      age: 14 + Math.floor(rng() * 12),
      quality: q.id,
      sprite: q.sprite,
      talent,
      story: STORIES[(rng() * STORIES.length) | 0],
      lv: Math.max(3, Math.floor(4 + q.trainMult * 4)),
      x: SECT_LOCS.gate.x - 95 + i * 65,
      y: SECT_LOCS.gate.y + 82,
    });
  }
  sect.lastRecruitTs = Date.now();
  return sect.applicants;
}

export function recruitApplicant(P, applicantId, role = 'outer') {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return { ok: false, error: 'Chưa lập Sơn Môn.' };
  const activeSid = ensureSectIdentityAndDisciples(P);
  const maxD = getMaxDisciples(sect.level);
  if (sect.disciples.length >= maxD) {
    return { ok: false, error: `Sơn Môn Cấp ${sect.level} đã đạt tối đa ${maxD} đệ tử! Hãy nâng cấp Đại Điện.` };
  }
  const idx = (sect.applicants || []).findIndex((a) => a.id === applicantId);
  if (idx < 0) return { ok: false, error: 'Ứng viên không còn đứng trước cổng.' };
  const app = sect.applicants.splice(idx, 1)[0];
  const q = getQualityDef(app.quality);
  const safeRank = role === 'inner' ? 'inner' : 'outer';
  const baseHp = Math.round(180 + app.lv * 26 * q.trainMult);
  const disciple = {
    id: `disc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    sectId: activeSid,
    name: app.name,
    age: app.age,
    quality: app.quality,
    sprite: app.sprite,
    talent: app.talent,
    rank: safeRank,
    role: safeRank,
    loyalty: 45,
    contribution: 0,
    task: 'train',
    lv: app.lv,
    xp: 0,
    atk: Math.round(24 + app.lv * 4 * q.trainMult),
    hp: baseHp,
    mhp: baseHp,
    deployed: false,
    learnedSkills: [],
    expeditionEndAt: 0,
    x: SECT_LOCS.training.x + (Math.random() - 0.5) * 140,
    y: SECT_LOCS.training.y + (Math.random() - 0.5) * 90,
    swingTimer: Math.random() * 2,
  };
  sect.disciples.push(disciple);
  audio.playLevelUp?.();
  return { ok: true, disciple };
}

export function rejectApplicant(P, applicantId) {
  const sect = P && P.sect;
  if (!sect || !Array.isArray(sect.applicants)) return false;
  const idx = sect.applicants.findIndex((a) => a.id === applicantId);
  if (idx >= 0) { sect.applicants.splice(idx, 1); return true; }
  return false;
}

export function ensureSectShopState(sect) {
  if (!sect || typeof sect !== 'object') return null;
  if (!Array.isArray(sect.shopStock)) sect.shopStock = [];
  if (typeof sect.shopRevenue !== 'number') sect.shopRevenue = 0;
  if (!Array.isArray(sect.shopLog)) sect.shopLog = [];
  if (!sect.lastShopSaleAt) sect.lastShopSaleAt = Date.now();
  return sect;
}

export function depositItemToSectShop(sect, kind, name, qty = 1, unitPrice = 24) {
  ensureSectShopState(sect);
  if (!sect || qty <= 0) return false;
  const existing = sect.shopStock.find((x) => x.kind === kind);
  if (existing) {
    existing.qty = Math.min(99, existing.qty + qty);
    existing.unitPrice = Math.max(existing.unitPrice || 1, unitPrice);
  } else {
    sect.shopStock.push({ kind, name, qty: Math.min(99, qty), unitPrice: Math.max(10, unitPrice) });
  }
  return true;
}

export function processSectShopSales(sect, rng = Math.random) {
  ensureSectShopState(sect);
  if (!sect || sect.shopStock.length === 0) return { sold: false, earned: 0 };
  const idx = Math.floor(rng() * sect.shopStock.length);
  const slot = sect.shopStock[idx];
  const soldQty = Math.min(slot.qty, Math.max(1, rng() < 0.35 ? 2 : 1));
  const earned = Math.round(slot.unitPrice * soldQty * (1 + (sect.level - 1) * 0.1));
  slot.qty -= soldQty;
  if (slot.qty <= 0) sect.shopStock.splice(idx, 1);
  sect.treasury = (sect.treasury || 0) + earned;
  sect.shopRevenue = (sect.shopRevenue || 0) + earned;
  sect.shopLog.unshift({ itemName: slot.name, qty: soldQty, earned, ts: Date.now() });
  if (sect.shopLog.length > 20) sect.shopLog.length = 20;
  sect.lastShopSaleAt = Date.now();
  return { sold: true, itemName: slot.name, qty: soldQty, earned };
}

export function rewardDisciple(P, discipleId, goldCost = 30) {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return { ok: false, error: 'Chưa lập Sơn Môn.' };
  ensureSectIdentityAndDisciples(P);
  const d = sect.disciples.find((x) => x.id === discipleId);
  if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
  if ((P.gold || 0) < goldCost) return { ok: false, error: `Cần ${goldCost} Linh Thạch để khao thưởng đệ tử.` };
  P.gold -= goldCost;
  d.loyalty = Math.min(100, (d.loyalty ?? 45) + 18);
  d.contribution = (d.contribution || 0) + 80;
  d.xp = (d.xp || 0) + 45;
  return { ok: true, disciple: d, loyalty: d.loyalty, contribution: d.contribution };
}

export function upgradeSectLevel(P) {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return { ok: false, error: 'Chưa lập Sơn Môn.' };
  if (sect.level >= 5) return { ok: false, error: 'Sơn Môn đã đạt quy mô tối đa Cấp 5!' };
  const cost = sect.level * 1200;
  if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost} Linh Thạch để nâng cấp Sơn Môn lên Cấp ${sect.level + 1}.` };
  P.gold -= cost;
  sect.level += 1;
  audio.playLevelUp?.();
  return { ok: true, level: sect.level, maxDisciples: getMaxDisciples(sect.level) };
}

export function toggleDeployDisciple(P, discipleId) {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return { ok: false, error: 'Chưa có Sơn Môn.' };
  ensureSectIdentityAndDisciples(P);
  const d = sect.disciples.find((x) => x.id === discipleId);
  if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
  if (d.deployed) {
    d.deployed = false;
    P.activeFollowingIds = getDeployableUnits(P).map((u) => u.id);
    return { ok: true, deployed: false };
  }
  const chk = canUnitFollowPlayer(P, d, 'disciple');
  if (!chk.ok) {
    return { ok: false, locked: true, error: chk.reason || FOLLOW_LOCK_MSG };
  }
  const totalActive = getDeployableUnits(P).length;
  if (totalActive >= MAX_DEPLOYED_COMPANIONS) {
    return { ok: false, error: `Chỉ có thể dẫn tối đa ${MAX_DEPLOYED_COMPANIONS} đồng hành (Đệ Tử Thân Truyền + Con Cái) ra ngoài cùng lúc!` };
  }
  d.deployed = true;
  P.activeFollowingIds = getDeployableUnits(P).map((u) => u.id);
  return { ok: true, deployed: true };
}

export function updateSectSystem(G, dt) {
  const P = G && G.P;
  const sect = P && P.sect;
  if (!sect || !sect.founded) return;

  const now = Date.now();
  ensureSectShopState(sect);
  // Auto-spawn applicants every 2.5 minutes if queue is empty
  if ((!sect.applicants || sect.applicants.length === 0) && now - (sect.lastRecruitTs || 0) >= 150000) {
    spawnApplicants(sect, 3);
  }
  // Passing NPCs buy goods from Sect Shop every ~45s
  if (sect.shopStock.length > 0 && now - (sect.lastShopSaleAt || 0) >= 45000) {
    const res = processSectShopSales(sect);
    if (res.sold && G.say) {
      G.say(`🏪 Cửa Hàng ${sect.name}: khách qua đường mua ${res.qty}× ${res.itemName} (+${res.earned} LT vào quỹ phái)!`, 3);
    }
  }

  // Living disciples simulation & passive growth
  ensureSectIdentityAndDisciples(P);
  for (let i = 0; i < sect.disciples.length; i++) {
    const d = sect.disciples[i];
    const q = getQualityDef(d.quality);
    const maxLv = d.quality === 'saint' ? 99 : d.quality === 'heaven' ? 81 : d.quality === 'earth' ? 63 : 45;

    // Training XP, Sect Contribution & skill mastery gain
    const xpRate = (d.task === 'train' ? 14 : 6) * q.trainMult * (1 + (sect.level - 1) * 0.15);
    d.xp = (d.xp || 0) + xpRate * dt;
    const contribRate = d.task === 'garden' ? 3.2 : d.task === 'guard' ? 2.6 : d.task === 'expedition' ? 3.8 : 2.0;
    d._contribAcc = (d._contribAcc || 0) + contribRate * q.trainMult * dt;
    if (d._contribAcc >= 1) {
      const addC = Math.floor(d._contribAcc);
      d._contribAcc -= addC;
      d.contribution = (d.contribution || 0) + addC;
    }
    while (d.lv < maxLv && d.xp >= d.lv * 45) {
      d.xp -= d.lv * 45;
      d.lv += 1;
      d.atk = Math.round(24 + d.lv * 4.2 * q.trainMult);
      d.hp = Math.round(180 + d.lv * 28 * q.trainMult);
      d.mhp = d.hp;
    }

    // Visual movement & training animation inside Sect map
    if (d.task === 'train') {
      const tx = SECT_LOCS.training.x - 85 + (i % 4) * 55;
      const ty = SECT_LOCS.training.y - 45 + Math.floor(i / 4) * 50;
      d.x = (d.x || tx) + (tx - (d.x || tx)) * Math.min(1, dt * 2);
      d.y = (d.y || ty) + (ty - (d.y || ty)) * Math.min(1, dt * 2);
      d.swingTimer = (d.swingTimer || 0) - dt;
      if (d.swingTimer <= 0) {
        d.swingTimer = 2.2 + Math.random() * 1.4;
        if (G.inSect && Array.isArray(G.FX)) {
          G.FX.push({ k: 'a', x: d.x, y: d.y, a: Math.random() * Math.PI * 2, life: 0.2, m: 0.2, c: q.color });
        }
        if (d.learnedSkills && d.learnedSkills.length) {
          const sk = d.learnedSkills[(Math.random() * d.learnedSkills.length) | 0];
          gainSkillMastery(d, sk.id, 6);
        }
      }
    } else if (d.task === 'garden') {
      const gx = SECT_LOCS.garden.x - 50 + (i % 3) * 48;
      const gy = SECT_LOCS.garden.y + 40 + Math.floor(i / 3) * 36;
      d.x = (d.x || gx) + (gx - (d.x || gx)) * Math.min(1, dt * 1.8);
      d.y = (d.y || gy) + (gy - (d.y || gy)) * Math.min(1, dt * 1.8);
      sect.treasury = (sect.treasury || 0) + 1.4 * q.trainMult * dt;
      d._gardenStockT = (d._gardenStockT || 0) + dt;
      if (d._gardenStockT >= 50) {
        d._gardenStockT = 0;
        depositItemToSectShop(sect, 'herb_100', 'Linh Thảo Trăm Năm', 1, Math.round(22 * q.trainMult));
      }
    } else if (d.task === 'guard') {
      const gx = SECT_LOCS.gate.x + (i % 2 === 0 ? -95 : 95);
      const gy = SECT_LOCS.gate.y - 20;
      d.x = (d.x || gx) + (gx - (d.x || gx)) * Math.min(1, dt * 2);
      d.y = (d.y || gy) + (gy - (d.y || gy)) * Math.min(1, dt * 2);
    } else if (d.task === 'expedition') {
      if (!d.expeditionEndAt) d.expeditionEndAt = now + 90000;
      if (now >= d.expeditionEndAt) {
        d.expeditionEndAt = now + 90000;
        const rewardKind = Math.random() < 0.5 ? 'enhance_stone' : 'herb_1000';
        const mat = makeMaterial(rewardKind, 1);
        const added = addItemToBag(P, mat);
        if (!added) {
          depositItemToSectShop(sect, rewardKind, mat.n, 1, rewardKind === 'enhance_stone' ? 35 : 55);
        }
        sect.treasury = (sect.treasury || 0) + Math.round(45 * q.trainMult);
        d.contribution = (d.contribution || 0) + Math.round(120 * q.trainMult);
        d.loyalty = Math.min(100, (d.loyalty ?? 45) + 4);
        G.say(`🗺️ Đệ tử ${d.name} lịch luyện trở về${added ? ' mang nguyên liệu vào túi' : ' nhập kho Cửa Hàng Sơn Môn'} (+${Math.round(120 * q.trainMult)} Cống Hiến)!`, 3);
      }
    }
    if (d.loyalty == null) d.loyalty = 45;
  }
}

export function enterSectMap(G) {
  if (!G || !G.P) return false;
  if (!G.P.sect || !G.P.sect.founded) {
    openSectModal(G);
    return false;
  }
  if (G.dungeon || G.inCelestialRealm) {
    G.say('Hãy rời Phó Bản / Thánh Thiên Giới trước khi hồi Sơn Môn.', 2.5);
    return false;
  }
  if (G.inSect) return true;
  if (G.inHomestead) {
    G.inHomestead = false;
    G._sectReturnPos = G._homesteadReturnPos || { x: SECT_OVERWORLD_GATE.x, y: SECT_OVERWORLD_GATE.y + 80 };
  } else {
    G._sectReturnPos = { x: G.P.x, y: G.P.y };
  }
  G.clearCrimeAndAggro?.();
  G.inSect = true;
  assets.prefetchSectAssets?.();
  G.P.x = SECT_LOCS.gate.x;
  G.P.y = SECT_LOCS.gate.y - 115;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  if (Array.isArray(G.retinue)) {
    G.retinue.forEach((f, idx) => { f.x = G.P.x + (idx % 2 === 0 ? -48 : 48); f.y = G.P.y + 26 + idx * 14; });
  }
  audio.playLevelUp?.();
  G.say(`⛩️ Chào mừng Tông Chủ hồi sơn — ${G.P.sect.name}!`, 3.5);
  G.saveNowMilestone?.('map_transition');
  return true;
}

export function exitSectMap(G) {
  if (!G || !G.inSect) return;
  G.inSect = false;
  G.clearCrimeAndAggro?.();
  const ret = G._sectReturnPos || { x: SECT_OVERWORLD_GATE.x, y: SECT_OVERWORLD_GATE.y + 80 };
  G.P.x = ret.x;
  G.P.y = ret.y;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  if (Array.isArray(G.retinue)) {
    G.retinue.forEach((f, idx) => { f.x = G.P.x + (idx % 2 === 0 ? -48 : 48); f.y = G.P.y + 26 + idx * 14; });
  }
  G.say('Đã hạ sơn trở về Đại Lục.', 2.2);
  G.saveNowMilestone?.('map_transition');
}

export function interactSectMap(G) {
  if (!G || !G.inSect || !G.P) return false;
  const P = G.P;
  if (Math.hypot(P.x - SECT_LOCS.gate.x, P.y - SECT_LOCS.gate.y) < 115
      || (SECT_LOCS.teleport && Math.hypot(P.x - SECT_LOCS.teleport.x, P.y - SECT_LOCS.teleport.y) < 96)) {
    exitSectMap(G);
    return true;
  }
  if (Math.hypot(P.x - SECT_LOCS.mainHall.x, P.y - SECT_LOCS.mainHall.y) < 140) {
    openSectModal(G, 'overview');
    return true;
  }
  if (Math.hypot(P.x - SECT_LOCS.library.x, P.y - SECT_LOCS.library.y) < 120) {
    openSectModal(G, 'disciples');
    return true;
  }
  if (Math.hypot(P.x - SECT_LOCS.garden.x, P.y - SECT_LOCS.garden.y) < 120) {
    const gain = Math.floor(P.sect.treasury || 0);
    if (gain > 0) {
      P.gold += gain;
      P.sect.treasury = 0;
      addItemToBag(P, makeMaterial('herb_100', 2));
      G.say(`🌿 Thu hoạch Dược Viên & Quỹ Sơn Môn: +${gain} Linh Thạch & 2× Linh Thảo Trăm Năm!`, 3.5);
      G.autoSave();
    } else {
      G.say('🌿 Dược Viên đang sản xuất linh thảo & Linh Thạch thụ động cho Sơn Môn.', 2.5);
    }
    return true;
  }
  openSectModal(G, 'recruit');
  return true;
}

export function renderSectWorld(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels) {
  // Support legacy 3-arg signature (ctx, G, now) as well as full Y-sorted signature
  if (typeof vRight === 'undefined') {
    const legacyNow = vLeft || 0;
    return renderSectWorldRich(ctx, G, 0, SECT_W, 0, SECT_H, legacyNow, null, null, getQualityDef);
  }
  return renderSectWorldRich(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, getQualityDef);
}

export function openSectModal(G, initialTab = 'overview') {
  const P = G.P;
  if (!P) return;
  assets.prefetchSectAssets?.();
  syncLocalPlayerSectOwnership(G, { silent: true });

  if (!P.sect || !P.sect.founded) {
    const check = canFoundSect(P);
    const bodyHtml = `
      <section class="ui-panel" style="max-width:640px;margin:0 auto">
        <div class="ui-panel-title">⛩️ Khai Sơn Lập Phái & Cắm Cờ Chiếm Đất Lộ Thiên</div>
        <div style="font-size:13px;color:#524331;line-height:1.5;margin-bottom:10px">
          Tự đặt tên Tông Môn, chiêu mộ đệ tử từ Phàm Phẩm đến Thánh Phẩm, hoặc mua <b>🚩 Lá Cờ Chiếm Đất (500 LT tại Tụ Bảo Các)</b> để khoanh vùng dựng tường rào Sơn Môn lộ thiên ngay ngoài Đại Lục!
        </div>
        <div style="font-size:13px;font-weight:700;color:${check.ok ? '#146630' : '#A31616'};margin-bottom:12px">
          ${check.ok ? '✅ Đủ điều kiện Khai Sơn! (Phí lập phái: 800 Linh Thạch)' : `⚠️ ${check.reason}`}
        </div>
        <div style="display:grid;gap:10px;margin-bottom:14px">
          <input id="sectNameInp" class="ui-input" type="text" value="Thanh Vân Môn" maxlength="24" placeholder="Tên Sơn Môn...">
          <input id="sectSloganInp" class="ui-input" type="text" value="Đạo Tâm Bất Diệt · Kiếm Chỉ Thương Khung" maxlength="48" placeholder="Khẩu hiệu Sơn Môn...">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="foundSectBtn" class="ui-btn ui-btn-gold" style="flex:1;max-width:none">⛩️ Khai Sơn Đỉnh Linh Sơn (800 LT)</button>
          <button type="button" id="claimFlagGuideBtn" class="ui-btn ui-btn-jade" style="flex:1;max-width:none">🚩 Cắm Cờ Chiếm Đất Lộ Thiên</button>
        </div>
      </section>
    `;
    openPage(G, {
      id: 'sect_found',
      icon: '⛩️',
      title: 'Khai Sơn Lập Phái',
      subtitle: 'Lập tông môn tự chủ — cắm cờ chiếm đất ngoài Đại Lục',
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const btn = pageEl.querySelector('#foundSectBtn');
        if (btn) btn.onclick = () => {
          const res = foundSect(P, {
            name: pageEl.querySelector('#sectNameInp').value,
            slogan: pageEl.querySelector('#sectSloganInp').value,
          });
          if (!res.ok) { showToast(res.error, 'error', 3500); return; }
          showToast(`🎉 Khai Sơn Thành Công: ${res.sect.name}!`, 'success', 4000);
          G.autoSave();
          openSectModal(G, 'overview');
        };
        const flagBtn = pageEl.querySelector('#claimFlagGuideBtn');
        if (flagBtn) flagBtn.onclick = () => {
          closeAllPages(G);
          openSectClaimPreview(G);
        };
      },
    });
    return;
  }

  let tab = initialTab;
  let confirmDissolve = false;
  let selectedDiscipleId = null;
  let discPage = 0;
  const MOB_DISC_PER_PAGE = 5;
  const render = () => {
    const isMob = isMobilePopupViewport();
    const sect = P.sect;
    if (!sect || !sect.founded) {
      closeAllPages(G);
      return;
    }
    ensureSectIdentityAndDisciples(P);
    ensureSectShopState(sect);
    const maxD = getMaxDisciples(sect.level);
    const maxPersonal = getMaxPersonalDisciples(sect.level);
    const personalCount = sect.disciples.filter((x) => x.rank === 'personal').length;
    const tabs = [
      { id: 'overview', icon: '🏯', label: 'Tổng Quan' },
      { id: 'recruit', icon: '🙋', label: 'Chiêu Sinh', badge: (sect.applicants || []).length > 0 ? `${sect.applicants.length}` : '' },
      { id: 'disciples', icon: '⚔️', label: 'Đệ Tử', badge: `${sect.disciples.length}/${maxD}` },
      { id: 'shop', icon: '🏪', label: 'Cửa Hàng', badge: sect.shopStock.length > 0 ? `${sect.shopStock.length}` : '' },
    ];

    let bodyHtml = '';
    if (tab === 'overview') {
      const upgCost = sect.level * 1200;
      const myTerritory = findUserOpenWorldSect(getSelfPlayerId(G));
      bodyHtml = `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div class="ui-panel-title">⛩️ Thông Tin Tông Môn</div>
            <div style="font-size:18px;font-weight:800;color:#7A4E12">${escapeHtml(sect.name)} — Cấp ${sect.level}/5</div>
            <div style="font-size:13px;color:#1B4D89;font-style:italic;margin:6px 0">"${escapeHtml(sect.slogan)}"</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:10px">
              <div class="ui-city-item" style="flex-direction:column;align-items:flex-start">
                <span style="font-size:11.5px;color:#524331">Tổng Đệ Tử</span>
                <b style="font-size:15px;color:#1F1912">${sect.disciples.length} / ${maxD}</b>
              </div>
              <div class="ui-city-item" style="flex-direction:column;align-items:flex-start">
                <span style="font-size:11.5px;color:#524331">★ Thân Truyền</span>
                <b style="font-size:15px;color:#7A2E05">${personalCount} / ${maxPersonal}</b>
              </div>
              <div class="ui-city-item" style="flex-direction:column;align-items:flex-start">
                <span style="font-size:11.5px;color:#524331">Quỹ Tông Môn</span>
                <b style="font-size:15px;color:#7A4E12">${Math.floor(sect.treasury || 0).toLocaleString('vi-VN')} LT</b>
              </div>
            </div>
            ${myTerritory ? `<div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#FFFDF4;border:1px solid #C29F52;font-size:12px;color:#3B1E06">
              🚩 <b>Địa Phận Lộ Thiên:</b> Tọa độ (${Math.round(myTerritory.center_x)}, ${Math.round(myTerritory.center_y)}) · Cổng ${myTerritory.gate_hp}/${myTerritory.gate_max_hp} HP · Tường Cấp ${myTerritory.wall_level}/5
            </div>` : ''}
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">⚙️ Điều Hành Sơn Môn</div>
            <div style="display:flex;flex-direction:column;gap:10px">
              <button type="button" id="sectClaimTreasury" class="ui-btn ui-btn-jade" style="max-width:none;width:100%">💰 Rút Quỹ Sơn Môn (${Math.floor(sect.treasury || 0)} LT)</button>
              ${myTerritory
                ? '<button type="button" id="sectTerritoryBuildBtn" class="ui-btn ui-btn-gold" style="max-width:none;width:100%">🏗️ Xây Dựng & Nâng Cấp Địa Phận Lộ Thiên</button>'
                : '<button type="button" id="sectOpenClaimFlagBtn" class="ui-btn ui-btn-gold" style="max-width:none;width:100%">🚩 Cắm Cờ Chiếm Đất Ngoài Đại Lục</button>'}
              ${sect.level < 5
                ? `<button type="button" id="sectUpgBtn" class="ui-btn ui-btn-gold" style="max-width:none;width:100%">⬆ Nâng Cấp Đại Điện (${upgCost.toLocaleString('vi-VN')} LT)</button>`
                : '<div style="color:#7A4E12;font-weight:700;padding:8px">✨ Đại Điện đã đạt Cấp Tối Đa (5/5 · Tối đa 5 Đệ Tử Thân Truyền)!</div>'}
              ${!G.inSect
                ? '<button type="button" id="sectGoBtn" class="ui-btn ui-btn-sec" style="max-width:none;width:100%">⛩️ Dịch Chuyển Về Sơn Môn</button>'
                : '<button type="button" id="sectExitBtn" class="ui-btn ui-btn-sec" style="max-width:none;width:100%">🚪 Hạ Sơn Trở Về Đại Lục</button>'}
              ${!confirmDissolve
                ? '<button type="button" id="sectDissolveAskBtn" class="ui-btn ui-btn-danger" style="max-width:none;width:100%">💥 Giải Tán Sơn Môn</button>'
                : `<div style="padding:10px 12px;border-radius:10px;background:#FFF4F0;border:1.5px solid #B52A1C;color:#4B150E;font-size:12.5px;display:flex;flex-direction:column;gap:8px">
                    <div><b>⚠️ Xác nhận giải tán [${escapeHtml(sect.name)}]?</b> Toàn bộ đệ tử môn phái cũ sẽ lập tức bị gỡ khỏi đội hình đi theo (Con Cái vẫn được giữ nguyên).</div>
                    <div style="display:flex;gap:8px;justify-content:flex-end">
                      <button type="button" id="sectDissolveCancelBtn" class="ui-btn ui-btn-xs ui-btn-sec">Hủy bỏ</button>
                      <button type="button" id="sectDissolveConfirmBtn" class="ui-btn ui-btn-xs ui-btn-danger">💥 Xác Nhận Giải Tán</button>
                    </div>
                  </div>`}
            </div>
          </section>
        </div>
      `;
    } else if (tab === 'recruit') {
      const apps = sect.applicants || [];
      const rows = apps.length
        ? apps.map((a) => {
            const q = getQualityDef(a.quality);
            return `<div class="ui-city-item" style="border-left:3px solid ${q.color}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${q.color}">${a.name} · ${q.label} <span style="font-size:11.5px;color:#524331">(${a.age} tuổi · Lv.${a.lv})</span></div>
                <div class="ui-city-sub" style="color:#9A6300">Thiên phú: ${a.talent} (Tốc độ ×${q.trainMult} · Tối đa ${getMaxSkillsForQuality(a.quality)} chiêu)</div>
                <div class="ui-city-sub">${a.story}</div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-jade app-acc" data-id="${a.id}">Thu Nhận</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec app-rej" data-id="${a.id}">Từ Chối</button>
              </div>
            </div>`;
          }).join('')
        : '<div class="ui-inspector-empty">Chưa có ứng viên trước cổng. Bấm "Mở Hội Chiêu Sinh" bên trên!</div>';
      bodyHtml = `
        <section class="ui-panel" style="height:100%">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <div class="ui-panel-title" style="margin:0;border:none;padding:0">🙋 Ứng Viên Trước Sơn Môn (${apps.length})</div>
            <button type="button" id="sectRecruitNow" class="ui-btn ui-btn-gold">📣 Mở Hội Chiêu Sinh (Mời 3 ứng viên)</button>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${rows}</div>
        </section>
      `;
    } else if (tab === 'shop') {
      const stockRows = sect.shopStock.length
        ? sect.shopStock.map((it) => `
          <div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name">${it.name} ×${it.qty}</div>
              <div class="ui-city-sub">Giá niêm yết: ${it.unitPrice} LT/món (bonus cấp phái +${(sect.level - 1) * 10}%)</div>
            </div>
            <b style="color:#9A6300;white-space:nowrap">${Math.round(it.unitPrice * it.qty * (1 + (sect.level - 1) * 0.1))} LT</b>
          </div>
        `).join('')
        : '<div class="ui-inspector-empty">Kho cửa hàng đang trống. Phân công đệ tử vào <b>Dược Viên</b> hoặc <b>Đi Lịch Luyện</b> để tự động nhập hàng!</div>';
      const logRows = sect.shopLog.length
        ? sect.shopLog.slice(0, 6).map((lg) => `<div style="font-size:12px;color:#524331;padding:3px 0;border-bottom:1px dashed rgba(176,141,79,0.28)">Khách NPC mua <b>${lg.qty}× ${lg.itemName}</b> · <b style="color:#1e6b3a">+${lg.earned} LT</b></div>`).join('')
        : '<div style="font-size:12px;color:#7a6a54"><i>Chưa có giao dịch gần đây.</i></div>';
      bodyHtml = `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <div class="ui-panel-title" style="margin:0;border:none;padding:0">🏪 Kho Hàng Sơn Môn (${sect.shopStock.length})</div>
              <button type="button" id="sectSellNowBtn" class="ui-btn ui-btn-xs ui-btn-gold">⚡ Bán nhanh 1 lô</button>
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${stockRows}</div>
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">📈 Doanh Thu & Nhật Ký</div>
            <div class="ui-city-item" style="margin-bottom:8px;justify-content:space-between">
              <span style="font-size:12.5px;color:#524331">Tổng doanh thu cửa hàng</span>
              <b style="color:#9A6300;font-size:15px">${Math.floor(sect.shopRevenue || 0).toLocaleString('vi-VN')} LT</b>
            </div>
            <div class="ui-scroll">${logRows}</div>
          </section>
        </div>
      `;
    } else {
      if (isMob) {
        const list = sect.disciples || [];
        const totalPages = Math.max(1, Math.ceil(Math.max(1, list.length) / MOB_DISC_PER_PAGE));
        discPage = Math.max(0, Math.min(discPage, totalPages - 1));
        const pageSlice = list.slice(discPage * MOB_DISC_PER_PAGE, (discPage + 1) * MOB_DISC_PER_PAGE);
        let selD = list.find((x) => x.id === selectedDiscipleId) || pageSlice[0] || list[0] || null;
        if (selD) selectedDiscipleId = selD.id;

        const leftRows = pageSlice.length
          ? pageSlice.map((d) => {
              const q = getQualityDef(d.quality);
              const rankDef = getDiscipleRankDef(d.rank);
              const isPersonal = d.rank === 'personal';
              const isSel = selD && selD.id === d.id;
              return `<div class="mob-md-row ${isSel ? 'selected' : ''}" data-disc-sel="${d.id}">
                <div class="mob-md-row-main">
                  <div class="mob-md-row-title" style="color:${q.color}">${escapeHtml(d.name)} · Lv.${d.lv}</div>
                  <div class="mob-md-row-sub">${rankDef.badge} · ${q.label} · TT ${d.loyalty ?? 45}</div>
                </div>
                ${isPersonal
                  ? `<button type="button" class="ui-btn ui-btn-xs ${d.deployed ? 'ui-btn-danger' : 'ui-btn-jade'} disc-deploy" data-id="${d.id}">${d.deployed ? 'Thu' : 'Đi Theo'}</button>`
                  : `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-deploy-locked" data-id="${d.id}" title="${escapeHtml(FOLLOW_LOCK_MSG)}">🔒</button>`}
              </div>`;
            }).join('')
          : `<div style="padding:12px;text-align:center;color:#4D391F;font-size:11.5px">Chưa có đệ tử — sang tab Chiêu Sinh.</div>`;

        const rightDetail = selD ? (() => {
          const d = selD;
          const q = getQualityDef(d.quality);
          const rankDef = getDiscipleRankDef(d.rank);
          const upCost = getCompanionRealmUpgradeCost(d);
          const ev = evaluatePersonalDiscipleEligibility(P, d);
          const isPersonal = d.rank === 'personal';
          const taskOpts = SECT_TASKS.map((t) => `<option value="${t.id}" ${d.task === t.id ? 'selected' : ''}>${t.label}</option>`).join('');
          return `<div class="mob-detail-box">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-shrink:0">
              <span style="font-size:12px;font-weight:800;color:${q.color};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(d.name)} (Lv.${d.lv})</span>
              <span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:${rankDef.bg};color:${rankDef.color};border:1px solid ${rankDef.border};flex-shrink:0">${rankDef.badge}</span>
            </div>
            ${!isPersonal ? `
              <div class="mob-check-grid">
                ${ev.checks.map((c, ci) => {
                  const shortLbl = ci === 0
                    ? `Bậc Nội Môn (${d.rank === 'inner' ? 'Đạt' : 'Ngoại Môn'})`
                    : ci === 1
                      ? `Phẩm ≥ Linh & Lv.${d.lv}/18 (${q.label})`
                      : ci === 2
                        ? `Trung Thành ${d.loyalty ?? 45}/80`
                        : `Cống Hiến ${(d.contribution || 0).toLocaleString('vi-VN')}/1.000 · 5k LT`;
                  return `<div class="mob-check-row" style="color:${c.ok ? '#146630' : '#A31616'}">
                    ${c.ok ? '✓' : '✗'} ${escapeHtml(shortLbl)}
                  </div>`;
                }).join('')}
              </div>
            ` : `<div style="padding:5px 7px;border-radius:4px;background:#FFF6D6;border:1px solid #B87414;font-size:11px;font-weight:800;color:#5D2804">★ Thân Truyền (${personalCount}/${maxPersonal}) — Được đi theo chiến đấu &amp; Bí Cảnh!</div>`}
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0">
              <span style="font-size:10.5px;font-weight:700;color:#4D391F;white-space:nowrap">Việc:</span>
              <select class="ui-select disc-task" data-id="${d.id}" style="flex:1;height:24px;min-height:24px;font-size:10.5px;padding:1px 5px">${taskOpts}</select>
            </div>
            <div style="margin-top:auto;display:flex;flex-direction:column;gap:4px;padding-top:4px;border-top:1px solid #C29F52">
              ${!isPersonal ? `
                <div style="display:flex;gap:4px">
                  ${d.rank === 'outer' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold disc-inner" data-id="${d.id}" style="flex:1">⬆ Nội Môn (${PERSONAL_DISCIPLE_RULES.innerPromoteGoldCost})</button>` : ''}
                  <button type="button" class="ui-btn ui-btn-xs ${ev.ok ? 'ui-btn-gold' : 'ui-btn-sec'} disc-promote-personal" data-id="${d.id}" style="flex:1">⚡ Phong Thân Truyền</button>
                </div>
              ` : ''}
              <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-reward" data-id="${d.id}" style="padding:2px 3px">🎁 Khao</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-gold disc-uprealm" data-id="${d.id}" style="padding:2px 3px">🌟 Up</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-jade disc-alchemy" data-id="${d.id}" style="padding:2px 3px">🔥 Đan</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-teach" data-id="${d.id}" style="padding:2px 3px">📜 Công</button>
              </div>
            </div>
          </div>`;
        })() : `<div style="padding:12px;color:#4D391F;font-size:11.5px">Chọn 1 đệ tử bên trái.</div>`;

        bodyHtml = `
          <div class="mob-md-split">
            <section class="ui-panel mob-no-scroll">
              <div class="mob-md-list">${leftRows}</div>
              <div class="mob-pager">
                <div class="mob-pager-nav">
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-disc-prev="1" ${discPage <= 0 ? 'disabled' : ''}>◀</button>
                  <span class="mob-pager-lbl">${discPage + 1}/${totalPages}</span>
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-disc-next="1" ${discPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
                </div>
                <span style="font-size:10.5px;font-weight:800;color:#7A2E05">★ ${personalCount}/${maxPersonal}</span>
              </div>
            </section>
            <aside class="ui-panel mob-no-scroll">${rightDetail}</aside>
          </div>
        `;
      } else {
      const rows = sect.disciples.length
        ? sect.disciples.map((d) => {
            const q = getQualityDef(d.quality);
            const rankDef = getDiscipleRankDef(d.rank);
            const upCost = getCompanionRealmUpgradeCost(d);
            const loy = d.loyalty ?? 45;
            const contrib = d.contribution || 0;
            const loyCol = loy >= 80 ? '#146630' : (loy >= 45 ? '#875000' : '#9B1C1C');
            const ev = evaluatePersonalDiscipleEligibility(P, d);
            const innerChk = d.rank === 'outer' ? canPromoteToInnerDisciple(P, d) : null;
            const taskOpts = SECT_TASKS.map((t) => `<option value="${t.id}" ${d.task===t.id?'selected':''}>${t.label}</option>`).join('');
            const isPersonal = d.rank === 'personal';

            const checklistHtml = !isPersonal ? `
              <div style="background:#FFFDF4;border:1px solid #C8AA62;border-radius:8px;padding:7px 10px;display:flex;flex-direction:column;gap:4px">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#4D3208">
                  <span>📜 Tiến Độ Phong Đệ Tử Thân Truyền (${ev.metCount}/4 điều kiện)</span>
                  <span style="color:#7A4E12">Hạn mức phái: ${ev.currentPersonal}/${ev.maxPersonal}</span>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:4px 10px;font-size:11.5px">
                  ${ev.checks.map((c) => `
                    <div style="color:${c.ok ? '#146630' : '#7C2D12'};font-weight:${c.ok ? '700' : '600'}">
                      ${c.ok ? '✅' : '⬜'} ${escapeHtml(c.label)} <span style="color:#524331;font-weight:500">(${escapeHtml(c.detail)})</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : `<div style="background:#FFF6D6;border:1px solid #B87414;border-radius:8px;padding:5px 10px;font-size:12px;color:#5D2804;font-weight:700">
              ★ Đã kế thừa Y Bát Tông Chủ — Được phép đồng hành chiến đấu ngoài Đại Lục &amp; trong 100 Bí Cảnh!
            </div>`;

            return `<div class="ui-city-item" style="border-left:4px solid ${isPersonal ? '#B87414' : q.color};flex-direction:column;align-items:stretch;gap:8px;background:#FFFDF6">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span style="font-size:14.5px;font-weight:800;color:${q.color}">${escapeHtml(d.name)}</span>
                    <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:${rankDef.bg};color:${rankDef.color};border:1px solid ${rankDef.border}">${rankDef.badge}</span>
                    <span style="font-size:12px;font-weight:700;color:#2E2111">[${q.label}] · Lv.${d.lv}</span>
                  </div>
                  <div style="font-size:12px;color:#4D3B24;margin-top:3px">
                    EXP: <b>${Math.floor(d.xp||0)}/${upCost.xpNeed}</b> · Võ công: <b>${(d.learnedSkills||[]).length}/${getMaxSkillsForQuality(d.quality)}</b> · Trung thành: <b style="color:${loyCol}">${loy}/100</b> · Cống hiến: <b style="color:#104B8C">${contrib.toLocaleString('vi-VN')}</b>
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-reward" data-id="${d.id}">🎁 Khao Thưởng (30 LT)</button>
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-gold disc-uprealm" data-id="${d.id}">🌟 Up Cảnh Giới (${upCost.goldCost} LT)</button>
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-jade disc-alchemy" data-id="${d.id}">🔥 Luyện Đan</button>
                  <button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-teach" data-id="${d.id}">📜 Truyền Công</button>
                  ${d.rank === 'outer'
                    ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold disc-inner" data-id="${d.id}" title="${escapeHtml(innerChk.ok ? 'Thăng bậc Nội Môn (300 LT)' : innerChk.reason)}">⬆ Lên Nội Môn (${PERSONAL_DISCIPLE_RULES.innerPromoteGoldCost} LT)</button>`
                    : ''}
                  ${!isPersonal
                    ? `<button type="button" class="ui-btn ui-btn-xs ${ev.ok ? 'ui-btn-gold' : 'ui-btn-sec'} disc-promote-personal" data-id="${d.id}" ${ev.ok ? '' : 'data-locked="1"'} title="${escapeHtml(ev.ok ? 'Truyền Y Bát — Phong Đệ Tử Thân Truyền (5.000 LT)' : ev.error)}">⚡ Phong Thân Truyền</button>`
                    : ''}
                  ${isPersonal
                    ? `<button type="button" class="ui-btn ui-btn-xs ${d.deployed ? 'ui-btn-danger' : 'ui-btn-jade'} disc-deploy" data-id="${d.id}">${d.deployed ? '↩ Thu Hồi' : '⚔️ Cho Đi Theo'}</button>`
                    : `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec disc-deploy-locked" data-id="${d.id}" title="${escapeHtml(FOLLOW_LOCK_MSG)}" style="opacity:0.72">🔒 Chỉ Thân Truyền</button>`}
                </div>
              </div>
              ${checklistHtml}
              <div style="display:flex;align-items:center;gap:8px">
                <span style="font-size:12px;color:#4D3B24;font-weight:700">Phân công trong Sơn Môn:</span>
                <select class="ui-select disc-task" data-id="${d.id}" style="flex:1">${taskOpts}</select>
              </div>
            </div>`;
          }).join('')
        : '<div class="ui-inspector-empty">Chưa có đệ tử nào. Hãy sang tab Chiêu Sinh để thu nhận!</div>';
      bodyHtml = `
        <section class="ui-panel" style="height:100%">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
            <div class="ui-panel-title" style="margin:0;border:none;padding:0">⚔️ Danh Sách Đệ Tử (${sect.disciples.length}/${maxD})</div>
            <div style="font-size:12px;font-weight:700;color:#7A2E05;background:#FDE8B0;border:1px solid #B87414;padding:3px 10px;border-radius:999px">★ Đệ Tử Thân Truyền: ${personalCount}/${maxPersonal} · Chỉ Thân Truyền &amp; Con Cái mới được đi theo!</div>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">${rows}</div>
        </section>
      `;
      }
    }

    openPage(G, {
      id: `sect_${tab}`,
      icon: '⛩️',
      title: `Quản Lý Sơn Môn — ${escapeHtml(sect.name)}`,
      mobileTitle: 'Sơn Môn',
      subtitle: `Cấp ${sect.level}/5 · Đệ tử: ${sect.disciples.length}/${maxD} · Quỹ: ${Math.floor(sect.treasury || 0)} LT`,
      theme: 'ink',
      tabs,
      activeTab: tab,
      onTab: (t) => { tab = t; render(); },
      bodyHtml,
      footerRightHtml: `${!G.inSect ? '<button type="button" id="sectGoFootBtn" class="ui-btn ui-btn-jade">⛩️ Về Sơn Môn</button>' : '<button type="button" id="sectExitFootBtn" class="ui-btn ui-btn-sec">🚪 Hạ Sơn</button>'}<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('[data-disc-sel]').forEach((row) => {
          row.onclick = (ev) => {
            if (ev.target.closest('button')) return;
            audio.playUI();
            selectedDiscipleId = row.dataset.discSel;
            render();
          };
        });
        pageEl.querySelector('[data-disc-prev]')?.addEventListener('click', () => { audio.playUI(); discPage = Math.max(0, discPage - 1); render(); });
        pageEl.querySelector('[data-disc-next]')?.addEventListener('click', () => { audio.playUI(); discPage += 1; render(); });
        const goAction = () => { closeAllPages(G); enterSectMap(G); };
        const exitAction = () => { closeAllPages(G); exitSectMap(G); };
        const goBtn = pageEl.querySelector('#sectGoBtn');
        if (goBtn) goBtn.onclick = goAction;
        const goFoot = pageEl.querySelector('#sectGoFootBtn');
        if (goFoot) goFoot.onclick = goAction;
        const exBtn = pageEl.querySelector('#sectExitBtn');
        if (exBtn) exBtn.onclick = exitAction;
        const exFoot = pageEl.querySelector('#sectExitFootBtn');
        if (exFoot) exFoot.onclick = exitAction;

        const claimBtn = pageEl.querySelector('#sectClaimTreasury');
        if (claimBtn) claimBtn.onclick = () => {
          const g = Math.floor(sect.treasury || 0);
          if (g > 0) { P.gold += g; sect.treasury = 0; showToast(`💰 Đã rút +${g} Linh Thạch từ Quỹ Sơn Môn!`, 'success'); G.autoSave(); render(); }
        };
        const terrBuildBtn = pageEl.querySelector('#sectTerritoryBuildBtn');
        if (terrBuildBtn) terrBuildBtn.onclick = () => {
          const mt = findUserOpenWorldSect(getSelfPlayerId(G));
          if (mt) openSectTerritoryBuildModal(G, mt.id);
        };
        const claimFlagBtn = pageEl.querySelector('#sectOpenClaimFlagBtn');
        if (claimFlagBtn) claimFlagBtn.onclick = () => {
          closeAllPages(G);
          openSectClaimPreview(G);
        };
        const dissolveAskBtn = pageEl.querySelector('#sectDissolveAskBtn');
        if (dissolveAskBtn) dissolveAskBtn.onclick = () => { confirmDissolve = true; render(); };
        const dissolveCancelBtn = pageEl.querySelector('#sectDissolveCancelBtn');
        if (dissolveCancelBtn) dissolveCancelBtn.onclick = () => { confirmDissolve = false; render(); };
        const dissolveConfirmBtn = pageEl.querySelector('#sectDissolveConfirmBtn');
        if (dissolveConfirmBtn) dissolveConfirmBtn.onclick = async () => {
          dissolveConfirmBtn.disabled = true;
          const res = await dissolveSect(G);
          if (res.ok) {
            showToast(`💥 Đã giải tán Sơn Môn [${res.oldName}]! Đệ tử cũ đã rời đi hoàn toàn.`, 'info', 4500);
            closeAllPages(G);
          } else {
            showToast(`⚠ ${res.error}`, 'error');
            confirmDissolve = false;
            render();
          }
        };
        const upgBtn = pageEl.querySelector('#sectUpgBtn');
        if (upgBtn) upgBtn.onclick = () => {
          const r = upgradeSectLevel(P);
          showToast(r.ok ? `🏯 Nâng cấp Sơn Môn lên Cấp ${r.level} (Tối đa ${r.maxDisciples} đệ tử · ${getMaxPersonalDisciples(r.level)} Thân Truyền)!` : r.error, r.ok ? 'success' : 'error');
          G.scheduleDebouncedSave?.('sect_upgrade', 1500) || G.autoSave(); render();
        };
        const recBtn = pageEl.querySelector('#sectRecruitNow');
        if (recBtn) recBtn.onclick = () => {
          spawnApplicants(sect, 3);
          showToast('📣 Đã mở Hội Chiêu Sinh! 3 ứng viên đang chờ trước Cổng Sơn Môn.', 'success');
          G.autoSave(); render();
        };
        pageEl.querySelectorAll('.app-acc').forEach((b) => {
          b.onclick = () => {
            const r = recruitApplicant(P, b.dataset.id, 'outer');
            showToast(r.ok ? `🎉 Đã thu nhận ${r.disciple.name} làm Đệ Tử Ngoại Môn!` : r.error, r.ok ? 'success' : 'error');
            G.scheduleDebouncedSave?.('sect_recruit', 1500) || G.autoSave(); render();
          };
        });
        pageEl.querySelectorAll('.app-rej').forEach((b) => {
          b.onclick = () => { rejectApplicant(P, b.dataset.id); G.autoSave(); render(); };
        });
        const sellNowBtn = pageEl.querySelector('#sectSellNowBtn');
        if (sellNowBtn) sellNowBtn.onclick = () => {
          const res = processSectShopSales(sect);
          if (res.sold) {
            showToast(`💰 Đã bán ${res.qty}× ${res.itemName} (+${res.earned} LT vào Quỹ Sơn Môn)!`, 'success');
            G.autoSave(); render();
          } else {
            showToast('Kho hàng cửa hàng hiện đang trống!', 'info');
          }
        };
        pageEl.querySelectorAll('.disc-reward').forEach((b) => {
          b.onclick = () => {
            const r = rewardDisciple(P, b.dataset.id, 30);
            showToast(r.ok ? `🎁 Đã khao thưởng ${r.disciple.name} (Trung thành: ${r.loyalty}/100, +80 Cống Hiến, +45 EXP)!` : r.error, r.ok ? 'success' : 'error');
            G.scheduleDebouncedSave?.('disciple_reward', 1500) || G.autoSave(); render();
          };
        });
        pageEl.querySelectorAll('.disc-inner').forEach((b) => {
          b.onclick = () => {
            const r = promoteToInnerDisciple(G, b.dataset.id);
            showToast(r.ok ? `⬆ ${r.disciple.name} đã thăng bậc lên Đệ Tử Nội Môn!` : r.error, r.ok ? 'success' : 'error', 3600);
            render();
          };
        });
        pageEl.querySelectorAll('.disc-promote-personal').forEach((b) => {
          b.onclick = () => {
            const r = promoteToPersonalDisciple(G, b.dataset.id);
            showToast(r.ok ? `★ Đã truyền Y Bát — ${r.disciple.name} trở thành Đệ Tử Thân Truyền (${r.currentPersonal}/${r.maxPersonal})!` : r.error, r.ok ? 'success' : 'error', 4200);
            render();
          };
        });
        pageEl.querySelectorAll('.disc-uprealm').forEach((b) => {
          b.onclick = () => {
            const d = sect.disciples.find((x) => x.id === b.dataset.id);
            if (!d) return;
            const r = upgradeCompanionRealm(G, d, { usePill: true });
            if (!r.ok) showToast(`⚠ ${r.error}`, 'error', 3500);
            render();
          };
        });
        pageEl.querySelectorAll('.disc-alchemy').forEach((b) => {
          b.onclick = () => {
            const d = sect.disciples.find((x) => x.id === b.dataset.id);
            if (d) openCompanionAlchemyModal(G, d, () => openSectModal(G, 'disciples'), 'Quay lại Đệ Tử');
          };
        });
        pageEl.querySelectorAll('.disc-teach').forEach((b) => {
          b.onclick = () => {
            const d = sect.disciples.find((x) => x.id === b.dataset.id);
            if (d) openSkillTeachingModal(G, d, 'Truyền Công Đệ Tử', () => openSectModal(G, 'disciples'), 'Quay lại Đệ Tử');
          };
        });
        pageEl.querySelectorAll('.disc-deploy-locked').forEach((b) => {
          b.onclick = () => {
            showToast(`🔒 ${FOLLOW_LOCK_MSG}`, 'info', 4000);
          };
        });
        pageEl.querySelectorAll('.disc-deploy').forEach((b) => {
          b.onclick = () => {
            const r = toggleDeployDisciple(P, b.dataset.id);
            showToast(r.ok ? (r.deployed ? '⚔️ Đệ Tử Thân Truyền đã theo bạn ra ngoài lịch luyện!' : '↩ Đã thu hồi đệ tử về Sơn Môn.') : r.error, r.ok ? 'success' : 'error');
            G.syncCompanions?.();
            G.scheduleDebouncedSave?.('disciple_deploy', 1500) || G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.disc-task').forEach((sel) => {
          sel.onchange = () => {
            const d = sect.disciples.find((x) => x.id === sel.dataset.id);
            if (d) { d.task = sel.value; G.autoSave(); }
          };
        });
      },
    });
  };
  render();
}
