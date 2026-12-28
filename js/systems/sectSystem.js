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
import { findUserOpenWorldSect, openUnifiedSectUI, openSectTerritoryBuildModal, openSectClaimPreview, syncLocalPlayerSectOwnership, dissolveLocalOpenWorldSect } from './openWorldSect.js';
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
      G.say(`🏪 Cửa Hàng ${sect.name}: khách qua đường mua ${res.qty}× ${res.itemName} (+${res.earned} Linh Thạch Hạ Phẩm vào quỹ phái)!`, 3);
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

/**
 * Unified Sect Entry Point (HUD Toolbar -> delegates 100% directly to openUnifiedSectUI).
 * Zero duplicate Sect popup HTML exists anywhere in the codebase!
 */
export function openSectModal(G, initialTab = 'overview') {
  if (!G || !G.P) return;
  syncLocalPlayerSectOwnership(G, { silent: true });
  const selfId = getSelfPlayerId(G);
  const mine = findUserOpenWorldSect(selfId);
  return openUnifiedSectUI(G, {
    sectId: mine?.id || G.P.sect?.territoryId || null,
    defaultTab: initialTab || 'overview',
    source: 'hud',
  });
}
