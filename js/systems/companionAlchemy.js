import { openPage, showToast } from '../core/uiManager.js';
// Hệ Thống Cho Đệ Tử & Con Cái Học Luyện Đan (3 Khoản Đầu Tư Bắt Buộc) — Giai đoạn 4 (v19)
import { FURNACES_32, FURNACES_32_BY_ID } from '../config/furnaces.js';
import { PILL_RECIPES_108_BY_ID } from '../config/pillRecipes100.js';
import { addItemToBag, canAddItemToBag, countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { audio } from '../core/audio.js';

export const COMPANION_ALCHEMY_TIERS = [
  { level: 1, id: 'novice', name: 'Sơ Cấp Đan Đồng', tuition: 500, maxTier: 'thuong', desc: 'Luyện đan phẩm Thường.' },
  { level: 2, id: 'adept', name: 'Trung Cấp Đan Sư', tuition: 2500, maxTier: 'cap_cao', desc: 'Luyện đan phẩm Cấp Cao.' },
  { level: 3, id: 'master', name: 'Cao Cấp Đan Tông', tuition: 12000, maxTier: 'su_thi', desc: 'Luyện đan phẩm Sử Thi.' },
  { level: 4, id: 'emperor', name: 'Thánh Cấp Đan Đế', tuition: 50000, maxTier: 'cap_than', desc: 'Luyện đan phẩm Cấp Thần.' },
];

const TIER_BASE_FAIL = {
  thuong: 0.24,
  cap_cao: 0.34,
  su_thi: 0.46,
  cap_than: 0.60,
};

export function getCertDef(level = 0) {
  return COMPANION_ALCHEMY_TIERS.find((t) => t.level === level) || null;
}

export function ensureCompanionAlchemyState(P) {
  if (!P) return;
  if (!Array.isArray(P.ownedFurnaces)) P.ownedFurnaces = ['furnace_bronze'];
  if (!Array.isArray(P.learnedPillRecipes)) P.learnedPillRecipes = ['pillrec_001', 'pillrec_002', 'pillrec_003'];
  if (!Array.isArray(P.companionPillStorage)) P.companionPillStorage = [];
  if (!Array.isArray(P.companionAlchemyJobs)) P.companionAlchemyJobs = [];
}

// 1. ĐÓNG HỌC PHÍ CHO ĐỆ TỬ / CON CÁI HỌC LUYỆN ĐAN
export function enrollCompanionAlchemy(G, unit, targetLevel) {
  if (!G || !G.P || !unit) return { ok: false, error: 'Không tìm thấy Đệ Tử / Con Cái.' };
  const P = G.P;
  ensureCompanionAlchemyState(P);
  const tierDef = getCertDef(targetLevel);
  if (!tierDef) return { ok: false, error: 'Cấp học luyện đan không hợp lệ (1–4).' };

  const curLevel = unit.alchemyCertLevel || 0;
  if (curLevel >= targetLevel) {
    return { ok: false, error: `${unit.name} đã đạt chứng chỉ [${getCertDef(curLevel)?.name}] rồi.` };
  }
  if ((P.gold || 0) < tierDef.tuition) {
    return {
      ok: false,
      missingStep: 'tuition',
      error: `Không đủ Học Phí! Cần ${tierDef.tuition.toLocaleString('vi-VN')} Linh Thạch để đăng ký [${tierDef.name}] cho ${unit.name}.`,
    };
  }

  P.gold -= tierDef.tuition;
  unit.alchemyCertLevel = targetLevel;
  unit.alchemyCertName = tierDef.name;
  audio.playLevelUp?.();
  if (typeof G.say === 'function') {
    G.say(`🎓 Đã đóng ${tierDef.tuition.toLocaleString('vi-VN')} LT học phí! ${unit.name} trở thành [${tierDef.name}]!`, 4);
  }
  if (typeof G.autoSave === 'function') G.autoSave();
  return { ok: true, certLevel: targetLevel, certName: tierDef.name, tuitionPaid: tierDef.tuition };
}

// Mua Đan Lô thường / cấp cao / sử thi (5 Đan Lô Cấp Thần KHÔNG bán shop, chỉ rơi/chợ)
export function buyFurnaceForPlayer(G, furnaceId) {
  if (!G || !G.P) return { ok: false, error: 'Chưa có nhân vật.' };
  const P = G.P;
  ensureCompanionAlchemyState(P);
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f) return { ok: false, error: 'Không tìm thấy Đan Lô.' };
  if (f.isDivineUnique) {
    return { ok: false, error: '5 Đan Lô Cấp Thần là bảo vật duy nhất toàn game, chỉ có thể săn kỳ ngộ hoặc mua lại trên Chợ!' };
  }
  if ((P.gold || 0) < f.basePrice) {
    return { ok: false, error: `Cần ${f.basePrice.toLocaleString('vi-VN')} Linh Thạch để mua [${f.name}].` };
  }
  P.gold -= f.basePrice;
  if (!P.ownedFurnaces.includes(f.id)) P.ownedFurnaces.push(f.id);
  audio.playPickup?.();
  if (typeof G.autoSave === 'function') G.autoSave();
  return { ok: true, furnace: f, pricePaid: f.basePrice };
}

// Kiểm tra BẤT KỲ Đan Lô nào có đang được nhân vật chính, đệ tử hoặc con cái trang bị không (chống bán "lò ma")
export function findAnyFurnaceHolder(P, furnaceId) {
  if (!P || !furnaceId) return null;
  if (P.furnaceId === furnaceId) {
    return { kind: 'player', id: 'player', name: P.nm || P.name || 'Nhân vật chính' };
  }
  if (P.sect && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.equippedFurnaceId === furnaceId) {
        return { kind: 'disciple', id: d.id, name: `Đệ tử ${d.name}` };
      }
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch && ch.equippedFurnaceId === furnaceId) {
        return { kind: 'child', id: ch.id, name: `Con ${ch.name}` };
      }
    }
  }
  return null;
}

// Gỡ bỏ quyền sở hữu & tháo mọi tham chiếu trang bị khi chuyển nhượng/bán Đan Lô (chống "lò ma")
export function detachFurnaceOwnership(P, furnaceId) {
  if (!P || !furnaceId) return;
  if (Array.isArray(P.ownedFurnaces)) {
    P.ownedFurnaces = P.ownedFurnaces.filter((fid) => fid !== furnaceId);
  }
  if (P.furnaceId === furnaceId) {
    P.furnaceId = (P.ownedFurnaces && P.ownedFurnaces[0]) || 'furnace_bronze';
  }
  if (P.sect && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.equippedFurnaceId === furnaceId) d.equippedFurnaceId = null;
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch && ch.equippedFurnaceId === furnaceId) ch.equippedFurnaceId = null;
    }
  }
}

// Kiểm tra Đan Lô Cấp Thần (duy nhất) có đang được trang bị bởi nhân vật chính, đệ tử hoặc con cái khác không
export function findDivineFurnaceHolder(P, furnaceId, excludeId = null) {
  if (!P || !furnaceId) return null;
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f || !f.isDivineUnique) return null;
  if (excludeId !== 'player' && P.furnaceId === furnaceId) {
    return { kind: 'player', id: 'player', name: P.nm || P.name || 'Nhân vật chính' };
  }
  if (P.sect && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.id !== excludeId && d.equippedFurnaceId === furnaceId) {
        return { kind: 'disciple', id: d.id, name: `Đệ tử ${d.name}` };
      }
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch && ch.id !== excludeId && ch.equippedFurnaceId === furnaceId) {
        return { kind: 'child', id: ch.id, name: `Con ${ch.name}` };
      }
    }
  }
  return null;
}

// 3. TRANG BỊ ĐAN LÔ RIÊNG CHO ĐỆ TỬ / CON CÁI
export function equipCompanionFurnace(G, unit, furnaceId) {
  if (!G || !G.P || !unit) return { ok: false, error: 'Dữ liệu không hợp lệ.' };
  const P = G.P;
  ensureCompanionAlchemyState(P);
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f) return { ok: false, error: 'Đan Lô không tồn tại trong hệ thống 32 Đan Lô.' };
  if (!P.ownedFurnaces.includes(f.id)) {
    return { ok: false, missingStep: 'furnace', error: `Bạn chưa sở hữu [${f.name}]! Hãy mua hoặc săn Đan Lô trước.` };
  }
  const holder = findDivineFurnaceHolder(P, f.id, unit.id);
  if (holder) {
    return {
      ok: false,
      conflictHolder: holder,
      error: `Đan Lô Cấp Thần [${f.name}] là bảo vật duy nhất và đang được ${holder.name} trang bị! Hãy đổi lò khác cho ${holder.name} trước.`,
    };
  }
  unit.equippedFurnaceId = f.id;
  if (typeof G.say === 'function') {
    G.say(`🔥 Đã trang bị Đan Lô [${f.name}] (${f.tierLabel}) cho ${unit.name}!`, 3.5);
  }
  if (typeof G.autoSave === 'function') G.autoSave();
  return { ok: true, furnace: f };
}

function hasBagMaterials(P, recipe, batches) {
  if (!P || !Array.isArray(P.bag) || !Array.isArray(recipe.mats)) return false;
  for (const req of recipe.mats) {
    const need = (req.qty || 1) * batches;
    if (countMaterialInBag(P, req.kind) < need) return false;
  }
  return true;
}

function consumeBagMaterials(P, recipe, batches) {
  for (const req of recipe.mats) {
    consumeMaterialFromBag(P, req.kind, (req.qty || 1) * batches);
  }
}

// BẮT ĐẦU MẺ LUYỆN ĐAN — KIỂM TRA CHẶT ĐỦ 3 KHOẢN ĐẦU TƯ + CÔNG THỨC
export function startCompanionAlchemyJob(G, unit, recipeId, { batches = 1, payGoldForMats = true } = {}) {
  if (!G || !G.P || !unit) return { ok: false, error: 'Không tìm thấy Đệ Tử / Con Cái.' };
  const P = G.P;
  ensureCompanionAlchemyState(P);
  const count = Math.max(1, Math.min(20, Math.floor(batches || 1)));
  const recipe = PILL_RECIPES_108_BY_ID[recipeId];
  if (!recipe) return { ok: false, error: 'Công thức Đan không tồn tại.' };

  // Kiểm tra Công Thức đã học
  if (!P.learnedPillRecipes.includes(recipe.id)) {
    return {
      ok: false,
      missingStep: 'recipe',
      error: `Chưa học Công Thức Đan [${recipe.name}]! Hãy nhặt hoặc mua công thức trước.`,
    };
  }

  // Kiểm tra Khoản 1: Học phí & Chứng chỉ Luyện Đan
  const certLevel = unit.alchemyCertLevel || 0;
  if (certLevel < recipe.minCertLevel) {
    const reqDef = getCertDef(recipe.minCertLevel);
    return {
      ok: false,
      missingStep: 'tuition',
      error: `Chưa đủ Học Phí / Chứng Chỉ! ${unit.name} cần học [${reqDef?.name}] (${reqDef?.tuition.toLocaleString('vi-VN')} LT) mới luyện được đan phẩm ${recipe.tierLabel}.`,
    };
  }

  // Kiểm tra Khoản 3: Đan Lô riêng đã trang bị
  const furnace = unit.equippedFurnaceId ? FURNACES_32_BY_ID[unit.equippedFurnaceId] : null;
  if (!furnace) {
    return {
      ok: false,
      missingStep: 'furnace',
      error: `${unit.name} chưa có Đan Lô riêng! Hãy mua và trang bị 1 trong 32 Đan Lô trước khi luyện đan.`,
    };
  }

  // Kiểm tra Khoản 2: Nguyên liệu từ túi HOẶC Tiền mua nguyên liệu
  const totalMatGold = (recipe.matCostGold || 40) * count;
  let paymentMode = 'bag_materials';
  if (payGoldForMats) {
    if ((P.gold || 0) < totalMatGold) {
      return {
        ok: false,
        missingStep: 'materials',
        invoice: { totalMatGold, batches: count, unitCost: recipe.matCostGold },
        error: `Thiếu Tiền Nguyên Liệu! Cần ${totalMatGold.toLocaleString('vi-VN')} Linh Thạch để ${unit.name} tự mua dược liệu luyện ${count} mẻ [${recipe.name}].`,
      };
    }
    P.gold -= totalMatGold;
    paymentMode = 'gold_market_mats';
  } else {
    if (!hasBagMaterials(P, recipe, count)) {
      return {
        ok: false,
        missingStep: 'materials',
        invoice: { totalMatGold, batches: count, requiredMats: recipe.mats },
        error: `Thiếu dược liệu trong túi! Hãy chuẩn bị đủ linh thảo hoặc chọn trả ${totalMatGold.toLocaleString('vi-VN')} LT để ${unit.name} tự đi chợ mua.`,
      };
    }
    consumeBagMaterials(P, recipe, count);
  }

  const job = {
    id: `cjob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    unitId: unit.id,
    unitName: unit.name,
    recipeId: recipe.id,
    recipeName: recipe.name,
    furnaceId: furnace.id,
    furnaceName: furnace.name,
    batchesTotal: count,
    batchesDone: 0,
    brewSecPerBatch: recipe.brewSec || 15,
    elapsed: 0,
    paymentMode,
    goldSpent: paymentMode === 'gold_market_mats' ? totalMatGold : 0,
    status: 'brewing',
    results: [],
    startedAt: Date.now(),
  };

  P.companionAlchemyJobs.push(job);
  if (typeof G.say === 'function') {
    G.say(`🔥 ${unit.name} bắt đầu luyện ${count} mẻ [${recipe.name}] bằng [${furnace.name}]!`, 4);
  }
  if (typeof G.autoSave === 'function') G.autoSave();
  return {
    ok: true,
    job,
    invoice: {
      tuitionCert: unit.alchemyCertName,
      furnace: furnace.name,
      paymentMode,
      goldSpent: job.goldSpent,
      batches: count,
    },
  };
}

// CHẠY THỜI GIAN THỰC NGAY CẢ KHI CHỦ NHÂN ĐI ĐÁNH QUÁI MAP KHÁC
export function tickCompanionAlchemyJobs(G, dt, rng = Math.random) {
  if (!G || !G.P) return [];
  const P = G.P;
  ensureCompanionAlchemyState(P);
  const completedPills = [];

  for (let i = P.companionAlchemyJobs.length - 1; i >= 0; i--) {
    const job = P.companionAlchemyJobs[i];
    if (job.status !== 'brewing') continue;
    job.elapsed = (job.elapsed || 0) + dt;

    while (job.elapsed >= job.brewSecPerBatch && job.batchesDone < job.batchesTotal) {
      job.elapsed -= job.brewSecPerBatch;
      job.batchesDone += 1;

      const recipe = PILL_RECIPES_108_BY_ID[job.recipeId];
      const furnace = FURNACES_32_BY_ID[job.furnaceId] || FURNACES_32[0];
      if (!recipe) continue;

      const baseFail = TIER_BASE_FAIL[recipe.tier] || 0.25;
      const failChance = Math.max(0.02, baseFail - (furnace.failReduce || 0));
      const failed = rng() < failChance;

      if (failed) {
        job.results.push({ ok: false, label: 'Phế Đan (Cháy Lò)' });
        continue;
      }

      const potency = Math.round((recipe.baseVal || 25) * (1 + (furnace.statBonus || 0)));
      const gotTempBuff = rng() < (furnace.tempBuffChance || 0);
      const tempBuff = gotTempBuff ? {
        type: furnace.tempBuffType || 'atk',
        val: furnace.tempBuffVal || 0.08,
        dur: furnace.tempBuffDur || 30,
        furnaceId: furnace.id,
        furnaceName: furnace.name,
      } : null;

      const yieldCount = (furnace.doubleYieldChance && rng() < furnace.doubleYieldChance) ? 2 : 1;
      for (let y = 0; y < yieldCount; y++) {
        const tierToQuality = { thuong: 'mid', cap_cao: 'high', su_thi: 'supreme', cap_than: 'divine' };
        const tierToRarity = { thuong: 1, cap_cao: 2, su_thi: 4, cap_than: 5 };
        const pillQuality = tierToQuality[recipe.tier] || 'mid';
        const rarityIdx = tierToRarity[recipe.tier] || 1;
        const pill = {
          id: `cpill_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          s: 'consumable',
          kind: 'crafted_pill',
          isCraftedPill: true,
          recipeId: recipe.id,
          n: tempBuff ? `${recipe.name} ✦` : recipe.name,
          name: recipe.name,
          icon: recipe.icon,
          tier: recipe.tier,
          tierLabel: recipe.tierLabel,
          t: rarityIdx,
          v: rarityIdx + 1,
          effect: recipe.effect,
          pillEffect: recipe.effect,
          val: potency,
          pillVal: potency,
          pillQuality,
          pillDur: 60,
          craftedBy: job.unitName,
          furnaceId: furnace.id,
          furnaceName: furnace.name,
          tempBuff,
          qty: 1,
          stack: 1,
          price: Math.round((recipe.matCostGold || 40) * 1.6 * (1 + (furnace.statBonus || 0))),
          desc: `${recipe.name} (+${potency}) luyện bởi ${job.unitName} với ${furnace.name}${tempBuff ? ` · Buff tạm +${Math.round(tempBuff.val * 100)}% ${tempBuff.type.toUpperCase()} (${tempBuff.dur}s)` : ''}.`,
        };
        P.companionPillStorage.push(pill);
        completedPills.push(pill);
        job.results.push({ ok: true, pillId: pill.id, name: pill.n, tempBuff });
      }
    }

    if (job.batchesDone >= job.batchesTotal) {
      job.status = 'completed';
      job.completedAt = Date.now();
      if (typeof G.say === 'function') {
        const okCount = job.results.filter((r) => r.ok).length;
        G.say(`✨ ${job.unitName} đã luyện xong ${okCount}/${job.batchesTotal} mẻ [${job.recipeName}] và cất vào Kho Đan!`, 4.5);
      }
      P.companionAlchemyJobs.splice(i, 1);
    }
  }
  return completedPills;
}

export function collectCompanionPillsToBag(G) {
  if (!G || !G.P) return 0;
  const P = G.P;
  ensureCompanionAlchemyState(P);
  let collected = 0;
  while (P.companionPillStorage.length > 0) {
    const nextPill = P.companionPillStorage[0];
    if (!canAddItemToBag(P, nextPill)) break;
    P.companionPillStorage.shift();
    addItemToBag(P, nextPill);
    collected += 1;
  }
  if (typeof G.say === 'function') {
    if (collected > 0 && P.companionPillStorage.length > 0) {
      G.say(`🎒 Đã rút ${collected} viên Đan vào Hành Trang (túi đã đầy, còn lại ${P.companionPillStorage.length} viên trong Kho Đan Đệ Tử).`, 4);
    } else if (collected > 0) {
      G.say(`🎒 Đã rút ${collected} viên Đan Dược từ Kho Đan Đệ Tử vào Hành Trang!`, 3.5);
    } else if (P.companionPillStorage.length > 0) {
      G.say('⚠ Túi đồ đã đầy! Hãy dọn bớt ô trước khi rút đan từ Kho Đan Đệ Tử.', 3.5);
    }
  }
  if (collected > 0 && typeof G.autoSave === 'function') G.autoSave();
  return collected;
}

// GIAO DIỆN 3 BƯỚC BẮT BUỘC CHO ĐỆ TỬ / CON CÁI HỌC & LUYỆN ĐAN (PC + MOBILE)
export function openCompanionAlchemyModal(G, unit, onBack = null, backLabel = 'Quay lại') {
  if (!G || !G.P || !unit) return;
  let selRecipeId = null;
  let selBatches = 1;
  let payGoldMode = true;
  let lastMsg = '';

  const render = () => {
    const P = G.P;
    ensureCompanionAlchemyState(P);
    const certLv = unit.alchemyCertLevel || 0;
    const certDef = getCertDef(certLv);
    const eqFurn = unit.equippedFurnaceId ? FURNACES_32_BY_ID[unit.equippedFurnaceId] : null;
    const learned = (P.learnedPillRecipes || []).map((id) => PILL_RECIPES_108_BY_ID[id]).filter(Boolean);
    if (!selRecipeId || !learned.some((r) => r.id === selRecipeId)) {
      selRecipeId = learned[0] ? learned[0].id : null;
    }
    const curRec = selRecipeId ? PILL_RECIPES_108_BY_ID[selRecipeId] : null;
    const unitJobs = (P.companionAlchemyJobs || []).filter((j) => j.unitId === unit.id && j.status === 'brewing');
    const storedCount = (P.companionPillStorage || []).length;

    const tuitionBtns = COMPANION_ALCHEMY_TIERS.map((t) => {
      const done = certLv >= t.level;
      return `<button type="button" class="ui-btn ui-btn-xs ${done ? 'ui-btn-sec' : 'ui-btn-gold'} ca-enroll" data-lv="${t.level}" ${done ? 'disabled' : ''} style="width:100%;max-width:none;justify-content:space-between">
        <span>${done ? '✓' : '🎓'} ${t.name}</span>
        <span>${t.tuition.toLocaleString('vi-VN')} LT</span>
      </button>`;
    }).join('');

    const owned32 = (P.ownedFurnaces || []).map((fid) => FURNACES_32_BY_ID[fid]).filter(Boolean);
    const ownedOpts = owned32.length
      ? owned32.map((f) => {
          const holder = findDivineFurnaceHolder(P, f.id, unit.id);
          const tag = holder ? ` · 🔒 Đang dùng: ${holder.name}` : '';
          return `<option value="${f.id}" ${unit.equippedFurnaceId === f.id ? 'selected' : ''}>${f.name} [${f.tierLabel}] (-${Math.round(f.failReduce*100)}% hư · +${Math.round(f.statBonus*100)}% lực)${tag}</option>`;
        }).join('')
      : '<option value="">-- Chưa sở hữu Đan Lô trong 32 lò --</option>';

    const quickBuyFurnaces = FURNACES_32.filter((f) => !f.isDivineUnique && !(P.ownedFurnaces || []).includes(f.id)).slice(0, 6);
    const buyBtns = quickBuyFurnaces.map((f) =>
      `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec ca-buy-furn" data-fid="${f.id}" style="width:100%;max-width:none;justify-content:space-between">
        <span>🛒 ${f.name} [${f.tierLabel}]</span>
        <span style="color:#9A6300">${f.basePrice.toLocaleString('vi-VN')} LT</span>
      </button>`
    ).join('');

    const recOpts = learned.length
      ? learned.map((r) => `<option value="${r.id}" ${r.id === selRecipeId ? 'selected' : ''}>${r.name} [${r.tierLabel}] · Cần Cấp ${r.minCertLevel} · ${r.matCostGold} LT/mẻ</option>`).join('')
      : '<option value="">-- Chưa học công thức đan nào --</option>';
    const invoiceGold = curRec ? (curRec.matCostGold || 40) * selBatches : 0;

    const jobsHtml = unitJobs.length
      ? unitJobs.map((j) => `<div class="ui-city-item" style="border-left:3px solid #69f0ae;flex-direction:column;align-items:flex-start;gap:2px">
          <div style="font-size:12.5px;font-weight:700;color:#1B5599">⏳ Đang luyện ${j.recipeName} (${j.batchesDone}/${j.batchesTotal} mẻ)</div>
          <div style="font-size:11.5px;color:#524331">Lò: ${j.furnaceName}</div>
        </div>`).join('')
      : '<div style="font-size:12px;color:#524331;margin-top:6px">Chưa có mẻ đan nào đang chạy.</div>';

    const bodyHtml = `
      ${lastMsg ? `<div style="padding:8px 12px;border-radius:3px;background:#F3E7C9;border-left:3px solid #ffd54f;color:#1F1912;font-size:12.5px;margin-bottom:10px">${lastMsg}</div>` : ''}
      <div class="ui-grid-3" style="flex:1;min-height:0">
        <section class="ui-panel">
          <div class="ui-panel-title">🎓 Bước 1: Đóng Học Phí</div>
          <div style="font-size:12px;color:#524331;margin-bottom:6px">Chứng chỉ hiện tại: <b style="color:#9A6300">${certDef ? certDef.name : 'Chưa học'}</b></div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${tuitionBtns}</div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">🔥 Bước 2: Trang Bị Đan Lô Riêng</div>
          <div style="font-size:12px;color:#524331;margin-bottom:6px">Đang dùng: <b style="color:#9A6300">${eqFurn ? eqFurn.name : 'Chưa trang bị'}</b></div>
          <div style="display:flex;gap:6px;margin-bottom:8px">
            <select id="caFurnSel" class="ui-select" style="flex:1;min-width:0">${ownedOpts}</select>
            <button type="button" id="caEquipFurn" class="ui-btn ui-btn-xs ui-btn-jade">Trang Bị</button>
          </div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:4px">Mua nhanh Đan Lô (5 Đan Lô Cấp Thần chỉ săn Kỳ Ngộ / Chợ):</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">${buyBtns || '<div style="font-size:12px;color:#1E6B3A">Đã sở hữu toàn bộ Đan Lô mua nhanh!</div>'}</div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">📜 Bước 3: Công Thức & Mở Lò</div>
          <select id="caRecSel" class="ui-select" style="width:100%;margin-bottom:8px">${recOpts}</select>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px;font-size:12px">
            <span>Số mẻ:</span>
            ${[1, 3, 5].map((n) => `<button type="button" class="ui-btn ui-btn-xs ${selBatches===n ? 'ui-btn-gold' : 'ui-btn-sec'} ca-batch" data-n="${n}">${n} mẻ</button>`).join('')}
          </div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#524331;cursor:pointer;margin-bottom:10px">
            <input id="caPayGold" type="checkbox" ${payGoldMode ? 'checked' : ''}> Trả ${invoiceGold.toLocaleString('vi-VN')} LT tự mua dược liệu chợ
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <button type="button" id="caStartBrew" class="ui-btn ui-btn-jade" style="flex:1">🔥 Bắt Đầu Luyện</button>
            <button type="button" id="caCollectPills" class="ui-btn ui-btn-gold">🎒 Rút Kho (${storedCount})</button>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">${jobsHtml}</div>
        </section>
      </div>
    `;

    openPage(G, {
      id: `companion_alchemy_${unit.id}`,
      icon: '🔥',
      title: `Luyện Đan 3 Bước — ${unit.name}`,
      subtitle: `Chứng chỉ: ${certDef ? certDef.name : 'Chưa học'} · Đan Lô: ${eqFurn ? eqFurn.name : 'Chưa có'}`,
      theme: 'ink',
      isSubPage: !!onBack,
      backLabel: backLabel || 'Quay lại',
      onBack: onBack || null,
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Lò vẫn tự luyện ngầm ngay cả khi bạn đi đánh quái map khác</span>`,
      footerRightHtml: `${onBack ? `<button type="button" id="caBackBtn" class="ui-btn ui-btn-sec">← ${backLabel || 'Quay lại'}</button>` : ''}<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.ca-enroll').forEach((b) => {
          b.onclick = () => {
            const res = enrollCompanionAlchemy(G, unit, +b.dataset.lv);
            lastMsg = res.ok ? `✅ Đã đóng ${res.tuitionPaid.toLocaleString('vi-VN')} LT học phí — đạt [${res.certName}]!` : `⚠ ${res.error}`;
            render();
          };
        });
        pageEl.querySelectorAll('.ca-buy-furn').forEach((b) => {
          b.onclick = () => {
            const res = buyFurnaceForPlayer(G, b.dataset.fid);
            if (res.ok) equipCompanionFurnace(G, unit, b.dataset.fid);
            lastMsg = res.ok ? `✅ Đã mua & trang bị [${res.furnace.name}] cho ${unit.name}!` : `⚠ ${res.error}`;
            render();
          };
        });
        const eqBtn = pageEl.querySelector('#caEquipFurn');
        if (eqBtn) eqBtn.onclick = () => {
          const fid = pageEl.querySelector('#caFurnSel')?.value;
          const res = equipCompanionFurnace(G, unit, fid);
          lastMsg = res.ok ? `✅ Đã trang bị [${res.furnace.name}] cho ${unit.name}!` : `⚠ ${res.error}`;
          render();
        };
        const recSel = pageEl.querySelector('#caRecSel');
        if (recSel) recSel.onchange = () => { selRecipeId = recSel.value; render(); };
        pageEl.querySelectorAll('.ca-batch').forEach((b) => {
          b.onclick = () => { selBatches = +b.dataset.n; render(); };
        });
        const payChk = pageEl.querySelector('#caPayGold');
        if (payChk) payChk.onchange = () => { payGoldMode = !!payChk.checked; render(); };
        const startBtn = pageEl.querySelector('#caStartBrew');
        if (startBtn) startBtn.onclick = () => {
          const res = startCompanionAlchemyJob(G, unit, selRecipeId, { batches: selBatches, payGoldForMats: payGoldMode });
          lastMsg = res.ok
            ? `🔥 Đã mở lò luyện ${selBatches} mẻ [${res.job.recipeName}]! Lò vẫn chạy ngay cả khi bạn đi đánh quái map khác.`
            : `⚠ ${res.error}`;
          render();
        };
        const colBtn = pageEl.querySelector('#caCollectPills');
        if (colBtn) colBtn.onclick = () => {
          const n = collectCompanionPillsToBag(G);
          lastMsg = n > 0 ? `🎒 Đã rút ${n} viên Đan Dược vào Hành Trang!` : 'Kho Đan Đệ Tử đang trống.';
          render();
        };
        const backBtn = pageEl.querySelector('#caBackBtn');
        if (backBtn && onBack) backBtn.onclick = () => onBack();
      },
    });
  };
  render();
}
