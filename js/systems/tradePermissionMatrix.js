// ============================================================================
// TRADE PERMISSION MATRIX (`js/systems/tradePermissionMatrix.js`)
// Single Source of Truth for ALL 5 Trade Hub Tabs + Overworld 1-1 Direct Trade:
//   1. Tụ Bảo Các (shop)       -> canBuyFromSystemMall
//   2. Chợ Tự Do (market)      -> fixed-price listings from OTHER players
//   3. Sạp Hàng (stall)        -> canListOnStall (own listings, cancel, claim)
//   4. Đơn Hàng (commissions)  -> canFulfillOrder (orders + delivery)
//   5. Đấu Giá (auction)       -> canCreateAuction (STRICT rare/precious only!)
// ============================================================================

export const TRADE_HUB_TAB_IDS = Object.freeze([
  'shop',
  'market',
  'stall',
  'commissions',
  'auction',
]);

export const TRADE_HUB_TABS_META = Object.freeze([
  {
    id: 'shop',
    icon: '🏮',
    label: 'Tụ Bảo Các',
    tagline: 'Mua vật phẩm trực tiếp từ Hệ Thống (Linh Thạch & Kim Cương) — nhận ngay vào Bối Bao.',
  },
  {
    id: 'market',
    icon: '⚖️',
    label: 'Chợ Tự Do',
    tagline: 'Mua ngay vật phẩm giá cố định do người chơi khác treo bán — lọc theo loại, phẩm chất & bộ trang bị.',
  },
  {
    id: 'stall',
    icon: '🏪',
    label: 'Sạp Hàng',
    tagline: 'Treo bán vật phẩm không khóa của bạn lên sàn giá cố định, gỡ hàng xuống và nhận Linh Thạch đã bán.',
  },
  {
    id: 'commissions',
    icon: '📋',
    label: 'Đơn Hàng',
    tagline: 'Xem đơn thu mua cần giao, kiểm tra sẵn số lượng trong Bối Bao và giao hàng nhận Linh Thạch ngay.',
  },
  {
    id: 'auction',
    icon: '🏛️',
    label: 'Đấu Giá',
    tagline: 'Đấu giá cạnh tranh theo thời gian dành riêng cho trang bị quý hiếm (từ Huyền Phẩm / 40 Bộ Trang Bị / Bí Kíp & Bảo Vật hiếm).',
  },
]);

export const AUCTION_REJECT_COMMON_MSG =
  'Đấu Giá chỉ nhận vật phẩm quý hiếm; vật phẩm thường phẩm vui lòng bán tại Sạp Hàng hoặc giao tại Đơn Hàng.';

function isItemEquippedByPlayer(item, P) {
  if (!item || !P) return false;
  if (item.equipped) return true;
  if (P.eq && typeof P.eq === 'object') {
    for (const eqItem of Object.values(P.eq)) {
      if (eqItem && (eqItem === item || (item.id && eqItem.id === item.id))) return true;
    }
  }
  if (item.kind === 'furnace' && item.furnaceId && P.furnaceId === item.furnaceId) {
    return true;
  }
  return false;
}

/**
 * 1. Tụ Bảo Các (System Mall): only valid system-catalog offerings.
 */
export function canBuyFromSystemMall(item, P = null) {
  if (!item || typeof item !== 'object') {
    return { ok: false, reason: 'Vật phẩm Hệ Thống không hợp lệ.' };
  }
  if (item.sold) {
    return { ok: false, reason: 'Mặt hàng này đã đạt giới hạn mua.' };
  }
  const hasCost = (Number(item.cost) >= 0) || (Number(item.diamondCost) > 0);
  if (!hasCost) {
    return { ok: false, reason: 'Giá niêm yết Tụ Bảo Các không hợp lệ.' };
  }
  if (P && typeof P === 'object') {
    const dCost = Number(item.diamondCost) || 0;
    const gCost = Number(item.cost) || 0;
    if (dCost > 0) {
      const curKnb = Number(P.spiritCrystal ?? P.knb ?? 0) || 0;
      if (curKnb < dCost) {
        return { ok: false, reason: `Không đủ ${dCost.toLocaleString('vi-VN')} Kim Cương.` };
      }
    } else if (gCost > 0) {
      const curGold = Number(P.gold ?? P.linhThach ?? 0) || 0;
      if (curGold < gCost) {
        return { ok: false, reason: 'Không đủ Linh Thạch để mua vật phẩm này.' };
      }
    }
  }
  return { ok: true, reason: '' };
}

/**
 * 2. Sạp Hàng (Fixed-Price Listing): allows unbound, unequipped materials, consumables,
 *    equipment, weapons, manuals, and non-equipped furnaces.
 */
export function canListOnStall(item, P = null) {
  if (!item || typeof item !== 'object') {
    return { ok: false, reason: 'Không tìm thấy vật phẩm trong Bối Bao.' };
  }
  if (item.bound || item.isBound) {
    return { ok: false, reason: 'Vật phẩm đã khóa nhân vật — không thể treo bán tại Sạp Hàng.' };
  }
  if (item.locked) {
    return { ok: false, reason: 'Vật phẩm đang khóa bảo vệ — hãy mở khóa trong Bối Bao trước khi treo bán.' };
  }
  if (item.isDivineUnique) {
    return { ok: false, reason: 'Bảo vật độc nhất gắn liền nhân vật — không thể treo bán tại Sạp Hàng.' };
  }
  if (isItemEquippedByPlayer(item, P)) {
    return { ok: false, reason: 'Vật phẩm đang trang bị — hãy tháo xuống trước khi treo bán tại Sạp Hàng.' };
  }
  const qty = Number(item.stack ?? 1);
  if (!Number.isFinite(qty) || qty < 1) {
    return { ok: false, reason: 'Số lượng vật phẩm không hợp lệ.' };
  }
  return { ok: true, reason: '' };
}

/**
 * 3. Đấu Giá (Competitive Auction): STRICTLY precious/rare items only!
 *    - Rejects bound/locked/equipped items.
 *    - Rejects common/ordinary materials, consumables, fish, seeds, low-tier gear (< Huyền Phẩm).
 *    - Accepts Huyền Phẩm+ (tier >= 2) gear/weapons/talismans/soulbones, 40-Set gear,
 *      rare/epic/divine manuals, rare/divine furnaces, and rare mounts/pets.
 */
export function canCreateAuction(item, P = null) {
  const baseCheck = canListOnStall(item, P);
  if (!baseCheck.ok) {
    return {
      ok: false,
      reason: baseCheck.reason.replace('Sạp Hàng', 'Đấu Giá'),
    };
  }

  const slot = String(item.s || '').toLowerCase();
  const kind = String(item.kind || '').toLowerCase();
  const tier = Number(item.t ?? item.tier ?? 0);
  const rarity = String(item.rarity || '').toLowerCase();
  const nameLower = String(item.n || item.name || '').toLowerCase();

  // Explicitly block ordinary materials, herbs, ores, consumables, seeds, common fish, stones
  const isOrdinaryMaterialOrConsumable =
    kind === 'material' ||
    kind === 'consumable' ||
    kind === 'seed' ||
    kind === 'fish' ||
    kind === 'pill' ||
    slot === 'material' ||
    slot === 'consumable' ||
    slot === 'pill' ||
    nameLower.includes('hạ phẩm') ||
    nameLower.includes('thô');

  const isRareFurnace = kind === 'furnace' && (tier >= 2 || item.isDivineUnique);
  const isRareManual =
    (kind === 'manual' || slot === 'manual') &&
    (tier >= 2 || item.isDivineManual || ['high', 'epic', 'divine', 'dia', 'thien', 'than_thanh'].includes(rarity));
  const isRareSetPiece = Boolean(item.setId) && tier >= 1;
  const isRareEquipOrArtifact =
    ['weapon', 'helm', 'armor', 'pants', 'boots', 'bracer', 'belt', 'ring', 'necklace', 'pendant', 'talisman', 'soulbone'].includes(slot) &&
    tier >= 2;
  const isRareMountOrPet = (kind === 'mount' || kind === 'pet' || kind === 'beast') && tier >= 2;

  if (isOrdinaryMaterialOrConsumable && !isRareFurnace && !isRareManual) {
    return { ok: false, reason: AUCTION_REJECT_COMMON_MSG };
  }

  if (isRareSetPiece || isRareEquipOrArtifact || isRareManual || isRareFurnace || isRareMountOrPet) {
    return { ok: true, reason: '' };
  }

  return { ok: false, reason: AUCTION_REJECT_COMMON_MSG };
}

/**
 * 4. Đơn Hàng (Orders / Commissions): validates unbound, unequipped matching items in bag.
 */
const PILL_QUALITY_RANK = { trash: 0, low: 1, high: 2, top: 3, perfect: 4 };
const PILL_QUALITY_LABEL = { low: 'Đan Hạ Phẩm trở lên', high: 'Đan Thượng Phẩm trở lên', top: 'Đan Cực Phẩm trở lên', perfect: 'Đan Hoàn Mỹ' };

export function canFulfillOrder(order, bagItems = []) {
  if (!order || !order.req) {
    return { ok: false, have: 0, need: 1, progress: '0/1', reason: 'Đơn hàng không hợp lệ.' };
  }
  const eligibleBag = (Array.isArray(bagItems) ? bagItems : []).filter(
    (it) => it && !it.bound && !it.isBound && !it.locked && !it.equipped
  );
  const r = order.req;

  if (r.kind === 'material') {
    let have = 0;
    for (const it of eligibleBag) {
      if ((it.kind === 'material' || it.s === 'material') && (it.matKind === r.matKind || it.id === r.matKind)) {
        have += Math.max(1, Number(it.stack) || 1);
      }
    }
    const need = Math.max(1, Number(r.qty) || 1);
    const ok = have >= need;
    return {
      ok,
      have,
      need,
      progress: `${Math.min(have, need)}/${need}`,
      reason: ok ? '' : `Cần thêm ${need - have} vật phẩm không khóa khớp đơn.`,
    };
  }

  if (r.kind === 'pill_any') {
    const minRank = PILL_QUALITY_RANK[r.minQuality || 'low'] ?? 1;
    let have = 0;
    for (const it of eligibleBag) {
      if (it.kind === 'pill' && !it.isTrash && (PILL_QUALITY_RANK[it.quality] ?? 0) >= minRank) {
        have += Math.max(1, Number(it.stack) || 1);
      }
    }
    const need = Math.max(1, Number(r.qty) || 1);
    const ok = have >= need;
    const qLbl = PILL_QUALITY_LABEL[r.minQuality] || 'Đan thường trở lên';
    return {
      ok,
      have,
      need,
      progress: `${Math.min(have, need)}/${need} (${qLbl})`,
      reason: ok ? '' : `Chưa đủ ${need} viên (${qLbl}) không khóa trong Bối Bao.`,
    };
  }

  if (r.kind === 'equip_enh') {
    const minEnh = Number(r.minEnh) || 1;
    const found = eligibleBag.some(
      (it) => (it.s === r.slot || (r.slot === 'armor' && ['armor', 'helm', 'pants', 'boots'].includes(it.s))) && (Number(it.enh) || 0) >= minEnh
    );
    return {
      ok: found,
      have: found ? 1 : 0,
      need: 1,
      progress: found ? `Đủ 1 món +${minEnh} trở lên` : `Cần trang bị +${minEnh} trở lên không khóa`,
      reason: found ? '' : `Chưa có trang bị không khóa đạt cường hóa +${minEnh} trong Bối Bao.`,
    };
  }

  return { ok: false, have: 0, need: 1, progress: '0/1', reason: 'Không khớp điều kiện đơn hàng.' };
}

/**
 * 5. Shared unbound check for Overworld 1-1 Direct Trade (`directTradeUI.js`).
 */
export function canTradeDirectly1v1(item, P = null) {
  const chk = canListOnStall(item, P);
  if (!chk.ok) {
    return { ok: false, reason: chk.reason.replace('treo bán tại Sạp Hàng', 'giao dịch trực tiếp 1-1') };
  }
  return { ok: true, reason: '' };
}
