import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { getSentimentTier, adjustNpcSentiment, getNpcMemoryCallbackLine, formatNpcMemoryHtml } from './npcMemory.js';
import { getNpcScheduleActivity } from './worldClock.js';
import {
  formatPersonalityBadgesHtml,
  evaluatePersonalityTalk,
  applyPersonalityToGiftReaction,
} from './npcPersonality.js';
import {
  getHiddenNpcByName,
  getHiddenQuestProgress,
  acceptHiddenQuest,
  notifyHiddenQuestGiftGiven,
  runNpcSparDuel,
  answerHiddenQuestRiddle,
  isHiddenQuestReadyToClaim,
  completeHiddenQuest,
} from './hiddenQuests.js';
import { worldGlobalRegistry } from '../services/worldGlobalRegistry.js';
import { canMarryNpc, marryNpc } from './familySystem.js';
import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { getGiftTag, makeMaterial, addItemToBag } from '../config/items.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';

export const GIFT_LIMIT_PER_CYCLE = 5;
export const GIFT_CYCLE_MS = 5 * 60 * 1000; // 5 minutes real-time cycle

export const AFFINITY_TIERS = [
  { min: 0, max: 99, id: 'stranger', label: 'Người Lạ', color: '#4D391F', perk: 'Chưa có ưu đãi' },
  { min: 100, max: 299, id: 'acquaintance', label: 'Quen Biết', color: '#104B8C', perk: 'Mở thêm lời thoại thân thiện' },
  { min: 300, max: 599, id: 'close', label: 'Thân Thiết', color: '#146630', perk: 'Giảm 10% giá mua bán & mở thoại tâm sự' },
  { min: 600, max: 899, id: 'confidant', label: 'Tri Kỷ', color: '#875000', perk: 'Thỉnh thoảng tặng quà đáp lễ & bí kíp nhỏ' },
  { min: 900, max: 1000, id: 'soulmate', label: 'Tâm Đầu Ý Hợp', color: '#A31616', perk: 'Mở khóa quyền Kết Đạo Lữ (Giai đoạn 5)!' },
];

export const NPC_PROFILES = {
  'Tiểu Nguyệt': {
    role: 'Đồng hành Thanh Vân',
    likes: ['flower', 'sweet', 'herb'],
    likeDesc: 'Hoa Linh, Bánh Ngọt, Trà Hoa Đào, Đào Ngọt & Linh Thảo',
    dislikes: ['waste', 'ore'],
    talks: {
      stranger: 'Đạo hữu vừa tới Thiên Thành sao? Nếu cần đồng hành rèn luyện, cứ gọi muội nhé.',
      acquaintance: 'Hôm nay gió trên đồi Thanh Vân mát lắm, đi cùng huynh/tỷ muội thấy rất yên tâm.',
      close: 'Thật ra từ ngày sư môn gặp nạn, chỉ khi ở bên huynh/tỷ muội mới thấy lòng nhẹ nhõm như thế này...',
      confidant: 'Muội giữ sẵn một ít linh thảo và tâm đắc kiếm pháp, bất cứ lúc nào huynh/tỷ cần muội đều dốc lòng giúp!',
      soulmate: 'Trăm năm tu tiên đường dài mịt mù, chỉ mong có thể cùng người kết duyên Đạo Lữ, sớm tối kề bên.',
    },
    returnGifts: ['gift_spirit_flower', 'crop_sweet_peach', 'herb_1000'],
  },
  'Mộc Lão': {
    role: 'Trưởng lão dẫn đường',
    likes: ['wine', 'flower', 'dish'],
    likeDesc: 'Rượu Thanh Vân, Trà Long Tỉnh, Mì Trường Thọ',
    dislikes: ['waste'],
    talks: {
      stranger: 'Tu tiên không chỉ có đánh đấm, tĩnh tâm trồng trọt hay câu cá cũng là một kiểu ngộ đạo.',
      acquaintance: 'Khí tức của ngươi vững vàng hơn trước nhiều rồi đấy.',
      close: 'Lão phu năm xưa cũng từng dựng một căn thảo lư ven sông, ngày uống trà, tối ngắm trăng.',
      confidant: 'Ngươi có cốt cách phi phàm, lão phu còn vài món đồ cũ cất giữ nay tặng lại ngươi.',
      soulmate: 'Có được người tri kỷ như ngươi, lão phu xem như không uổng một đời hành tẩu giang hồ!',
    },
    returnGifts: ['herb_1000', 'enhance_stone', 'gift_fine_wine'],
  },
  'Hắc Đao Phủ': {
    role: 'Lục Uyên — Kiếm Khách',
    likes: ['wine', 'blade', 'dish'],
    likeDesc: 'Rượu Ngon, Đá Mài Đao Cổ, Huyền Thiết, Cá Hấp',
    dislikes: ['waste', 'flower'],
    talks: {
      stranger: 'Hừm, có chuyện gì nói nhanh.',
      acquaintance: 'Đao của ngươi có lực đấy. Khi nào rảnh làm vài chén.',
      close: 'Quá khứ đẫm máu của ta ít ai hiểu... cảm ơn ngươi không nhìn ta bằng ánh mắt sợ hãi.',
      confidant: 'Mạng này của Lục Uyên, từ nay giao lưng cho ngươi giữ!',
      soulmate: 'Thiên địa rộng lớn, có được một người hiểu thấu lòng đao như ngươi — đời này đáng sống.',
    },
    returnGifts: ['gift_whetstone', 'black_iron', 'enhance_stone'],
  },
  'Chưởng Quầy Tụ Bảo Các': {
    role: 'Thương Hội Thiên Thành',
    likes: ['antique', 'wine'],
    likeDesc: 'Ngọc Bội Cổ, Ngọc Trai Linh Thủy, Tinh Thạch',
    dislikes: ['waste'],
    talks: {
      stranger: 'Khách quan cứ tự nhiên xem hàng!',
      acquaintance: 'Khách quen ghé tiệm, ta để ý mấy món ngon rồi đấy.',
      close: 'Chỗ thân thiết, từ nay khách quan mua đồ tại Tụ Bảo Các được giảm ngay 10%!',
      confidant: 'Có lô hàng hiếm ta giữ riêng cho tri kỷ, đừng nói ai biết nhé.',
      soulmate: 'Bằng hữu chí cốt! Tụ Bảo Các này lúc nào cũng rộng cửa đón ngài.',
    },
    returnGifts: ['gift_antique_jade', 'enhance_stone', 'protect_charm'],
  },
  'Đan Sư Thanh Hư': {
    role: 'Đan Đường Thiên Thành',
    likes: ['herb', 'flower'],
    likeDesc: 'Bạch Linh Thảo, Huyết Sâm, Băng Tâm Liên, Phượng Vĩ Thảo',
    dislikes: ['waste', 'ore'],
    talks: {
      stranger: 'Luyện đan cốt ở tâm tĩnh, hỏa hầu chuẩn xác.',
      acquaintance: 'Dược liệu ngươi trồng ở Gia Viên có linh khí rất thuần đấy.',
      close: 'Đạo hữu thật có duyên với Đan Đạo! Ta chia sẻ thêm vài bí quyết điều hỏa nhé.',
      confidant: 'Tri kỷ khó tìm, ta tặng ngươi ít tiên thảo dự phòng lúc đột phá.',
      soulmate: 'Nếu có thể cùng đạo hữu đồng tu Đan Đạo suốt đời, quả là mỹ sự nhân gian.',
    },
    returnGifts: ['herb_1000', 'herb_10000', 'crop_white_herb'],
  },
  'Thợ Rèn Huyền Thiết': {
    role: 'Lò Rèn Thần Binh',
    likes: ['blade', 'ore', 'wine'],
    likeDesc: 'Huyền Thiết, Quặng Đồng, Đá Mài Đao, Rượu Thanh Vân',
    dislikes: ['waste'],
    talks: {
      stranger: 'Búa còn nóng, có đồ gì muốn đập cứ đưa đây!',
      acquaintance: 'Khoáng thạch ngươi đào chất lượng khá lắm!',
      close: 'Ha ha, huynh đệ thân thiết! Ghé lò ta lúc nào cũng tiếp đãi rượu ngon.',
      confidant: 'Cầm lấy ít Đá Cường Hóa này, rèn cho ra một thanh Thần Binh chấn động đại lục!',
      soulmate: 'Cả đời ta chỉ nể vài người, ngươi đứng đầu danh sách đấy!',
    },
    returnGifts: ['enhance_stone', 'black_iron', 'protect_charm'],
  },
  'Chủ Quán Thanh Vân': {
    role: 'Quán Trọ & Bếp Thanh Vân',
    likes: ['dish', 'sweet', 'wine'],
    likeDesc: 'Mì Trường Thọ, Cá Hấp, Bánh Trung Thu, Rượu Ngon',
    dislikes: ['waste', 'ore'],
    talks: {
      stranger: 'Chào khách quan, mời vào quán dùng chén trà nóng!',
      acquaintance: 'Tay nghề nấu nướng của ngươi ngày càng lên tay đấy!',
      close: 'Quán ta lúc nào cũng thu mua món ngon do ngươi nấu với giá hậu hĩnh!',
      confidant: 'Tri kỷ ghé quán, ta biếu thêm nguyên liệu đặc biệt để ngươi trổ tài.',
      soulmate: 'Quán Thanh Vân mãi là chốn dừng chân bình yên nhất của ngươi.',
    },
    returnGifts: ['dish_longevity_noodle', 'gift_fine_wine', 'spirit_egg'],
  },
  'Quan Địa Chính': {
    role: 'Phủ Địa Chính Thiên Thành',
    likes: ['antique', 'flower', 'dish'],
    likeDesc: 'Ngọc Bội Cổ, Trà Hoa Đào, Trà Long Tỉnh',
    dislikes: ['waste'],
    talks: {
      stranger: 'Đất ngoại ô ven sông Thiên Thành phong thủy cực thịnh, mua sớm kẻo hết!',
      acquaintance: 'Gia Viên của ngươi dạo này khang trang lên nhiều rồi.',
      close: 'Thấy ngươi chăm chút nhà cửa đàng hoàng, bản quan cũng vui lây.',
      confidant: 'Tặng ngươi ít gỗ quý hỗ trợ tu sửa biệt phủ!',
      soulmate: 'Bản quan chứng giám: Tiên Phủ của ngươi là đệ nhất danh viên Thiên Thành!',
    },
    returnGifts: ['spirit_wood', 'spirit_crystal_ore', 'gift_antique_jade'],
  },
  'Bác Nông Dân': {
    role: 'Cửa Hàng Hạt Giống',
    likes: ['sweet', 'dish', 'herb'],
    likeDesc: 'Đào Ngọt, Dưa Hấu Linh, Mì Trường Thọ, Linh Thảo',
    dislikes: ['waste'],
    talks: {
      stranger: 'Nhớ tưới nước sau khi gieo hạt, cây lớn nhanh hơn hẳn 30% đấy cháu!',
      acquaintance: 'Vụ mùa vừa rồi bội thu chứ?',
      close: 'Cháu mát tay trồng trọt lắm, mấy gốc dược liệu lên xanh mơn mởn!',
      confidant: 'Bác để dành ít phân linh và thảo dược quý tặng cháu nè.',
      soulmate: 'Cả vùng này không ai chăm vườn khéo bằng cháu đâu!',
    },
    returnGifts: ['crop_sweet_peach', 'crop_white_herb', 'spirit_egg'],
  },
};

export function getNpcProfile(npcName) {
  if (NPC_PROFILES[npcName]) return NPC_PROFILES[npcName];
  // Smart default profile for other named/regional NPCs
  const lower = (npcName || '').toLowerCase();
  let likes = ['dish', 'antique'];
  let likeDesc = 'Món Ăn Ngon, Ngọc Bội Cổ, Trà Hoa Đào';
  if (lower.includes('đan') || lower.includes('dược')) {
    likes = ['herb', 'flower']; likeDesc = 'Dược Liệu Hiếm, Hoa Linh';
  } else if (lower.includes('rèn') || lower.includes('lôi đài') || lower.includes('hộ pháp')) {
    likes = ['wine', 'blade']; likeDesc = 'Rượu Ngon, Đá Mài Đao, Huyền Thiết';
  } else if (lower.includes('thương') || lower.includes('đấu giá') || lower.includes('giao dịch') || lower.includes('lữ hành')) {
    likes = ['antique', 'sweet']; likeDesc = 'Ngọc Bội Cổ, Ngọc Trai, Bánh Ngọt';
  } else if (lower.includes('tiên') || lower.includes('thành chủ') || lower.includes('bói')) {
    likes = ['flower', 'antique']; likeDesc = 'Trà Hoa Đào, Băng Tâm Liên, Ngọc Bội Cổ';
  }
  return {
    role: 'Cư dân Đại Lục',
    likes,
    likeDesc,
    dislikes: ['waste'],
    talks: {
      stranger: 'Chào đạo hữu, hôm nay thiên khí thật tốt.',
      acquaintance: 'Gặp lại đạo hữu rồi! Hành trình gần đây thuận lợi chứ?',
      close: 'Thân thiết như vậy, sau này có việc cứ tìm ta giúp một tay.',
      confidant: 'Tri kỷ khó gặp, ta có chút lễ mọn gửi tặng đạo hữu!',
      soulmate: 'Tâm đầu ý hợp — mong tình nghĩa giữa chúng ta bền lâu cùng tuế nguyệt!',
    },
    returnGifts: ['gift_spirit_flower', 'dish_longevity_noodle', 'enhance_stone'],
  };
}

export function getAffinityTier(score = 0) {
  return getSentimentTier(score);
}

export function ensureRelationshipRecord(P, npcName) {
  if (!P.relationships || typeof P.relationships !== 'object') P.relationships = {};
  if (!P.relationships[npcName]) {
    P.relationships[npcName] = {
      score: 0,
      talks: 0,
      giftsInCycle: 0,
      cycleStartTs: Date.now(),
      lastTalkTs: 0,
      daoLuReady: false,
      returnGiftGivenAt: 0,
    };
  }
  const rec = P.relationships[npcName];
  if (Date.now() - (rec.cycleStartTs || 0) >= GIFT_CYCLE_MS) {
    rec.giftsInCycle = 0;
    rec.cycleStartTs = Date.now();
  }
  return rec;
}

export function getNpcShopDiscount(P, npcName) {
  if (!P || !npcName) return 1.0;
  const rec = P.relationships && P.relationships[npcName];
  const sc = rec ? (rec.score || 0) : 0;
  if (sc >= 300) return 0.90;
  if (sc <= -300) return 1.25; // Oán ghét / Cừu địch tăng giá bán +25%
  return 1.0;
}

export function evaluateGiftReaction(npcName, item) {
  const prof = getNpcProfile(npcName);
  const tag = getGiftTag(item);
  const tierBonus = Math.min(20, (item.t || 0) * 5);

  if (tag === 'waste' || (prof.dislikes && prof.dislikes.includes(tag))) {
    return {
      kind: 'dislike',
      delta: -10,
      reply: `(${npcName} khẽ lắc đầu): "Đa tạ ý tốt, nhưng món này ta thực sự không quen dùng..."`,
    };
  }
  if (prof.likes.includes(tag)) {
    const delta = Math.min(80, 45 + tierBonus + (item.edible ? 10 : 0));
    return {
      kind: 'love',
      delta,
      reply: `(${npcName} ánh mắt rạng rỡ): "Ôi! Đúng món ta thích nhất! Đa tạ đạo hữu đã nhớ tới sở thích của ta!"`,
    };
  }
  const delta = Math.min(20, 12 + Math.floor((item.t || 0) * 2));
  return {
    kind: 'normal',
    delta,
    reply: `(${npcName} mỉm cười nhận lấy): "Cảm ơn món quà của đạo hữu, ta rất trân trọng."`,
  };
}

export function talkToNpcDeep(G, npcOrName) {
  const P = G.P;
  const npcObj = typeof npcOrName === 'object' ? npcOrName : (getHiddenNpcByName(npcOrName) || { nm: npcOrName, lv: 12 });
  const npcName = npcObj.nm || 'Cư Dân';
  const rec = ensureRelationshipRecord(P, npcName);
  const prof = getNpcProfile(npcName);
  const pReact = evaluatePersonalityTalk(G, npcObj, rec);
  const now = Date.now();
  let gained = 0;
  if (!pReact.refused && now - (rec.lastTalkTs || 0) >= 45000) {
    gained = Math.max(1, Math.round(8 * (pReact.deltaMod || 1.0)));
    adjustNpcSentiment(P, npcName, gained, 'talk', 'Trò chuyện đàm đạo hợp ý', G.worldClock, false);
    rec.lastTalkTs = now;
  }
  rec.talks = (rec.talks || 0) + 1;
  const tier = getAffinityTier(rec.score);
  if (rec.score >= 900) rec.daoLuReady = true;

  let bonusGift = pReact.giftGiven || null;
  if (!pReact.refused && rec.score >= 600 && now - (rec.returnGiftGivenAt || 0) >= GIFT_CYCLE_MS) {
    const list = prof.returnGifts || ['enhance_stone'];
    const kind = list[(Math.random() * list.length) | 0];
    const mat = makeMaterial(kind, 1);
    if (addItemToBag(P, mat)) {
      rec.returnGiftGivenAt = now;
      bonusGift = mat.n;
    }
  }
  const memLine = getNpcMemoryCallbackLine(P, npcName);
  const baseLine = pReact.refused ? pReact.extraText : `${prof.talks[tier.id] || prof.talks.stranger}${memLine ? `<br>${memLine}` : ''}`;
  if (G.autoSave) G.autoSave();
  return {
    line: baseLine,
    personalityNote: pReact.refused ? '' : (pReact.extraText || ''),
    refused: !!pReact.refused,
    healed: pReact.healed || 0,
    provokeDuel: !!pReact.provokeDuel,
    tier,
    score: rec.score,
    gained,
    bonusGift,
  };
}

export function giveGiftToNpc(G, npcName, bagIndex) {
  const P = G.P;
  if (!P || !Array.isArray(P.bag)) return { ok: false, error: 'Túi đồ trống.' };
  const item = P.bag[bagIndex];
  if (!item) return { ok: false, error: 'Không tìm thấy vật phẩm.' };
  if (item.kind === 'furnace' && item.isDivineUnique) {
    return { ok: false, error: `🔒 Không thể đem tặng Đan Lô Cấp Thần duy nhất [${item.n}]!` };
  }
  if (item.kind === 'furnace' && item.furnaceId) {
    const holder = findAnyFurnaceHolder(P, item.furnaceId);
    if (holder) {
      return { ok: false, error: `🔒 Đan Lô [${item.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi tặng.` };
    }
  }

  const rec = ensureRelationshipRecord(P, npcName);
  if (rec.giftsInCycle >= GIFT_LIMIT_PER_CYCLE) {
    const waitSec = Math.max(1, Math.ceil((GIFT_CYCLE_MS - (Date.now() - rec.cycleStartTs)) / 1000));
    return { ok: false, error: `Đã tặng tối đa ${GIFT_LIMIT_PER_CYCLE} món trong chu kỳ này! Chờ ${waitSec}s để tặng tiếp.` };
  }

  const npcObj = getHiddenNpcByName(npcName) || { nm: npcName, lv: 12 };
  const baseReaction = evaluateGiftReaction(npcName, item);
  const reaction = applyPersonalityToGiftReaction(G, npcObj, item, baseReaction, rec);
  const oldTier = getAffinityTier(rec.score);

  if (!reaction.rejected) {
    if ((item.stack || 1) > 1) item.stack -= 1;
    else {
      P.bag.splice(bagIndex, 1);
      if (item.kind === 'furnace' && item.furnaceId) detachFurnaceOwnership(P, item.furnaceId);
    }
    rec.giftsInCycle += 1;
    notifyHiddenQuestGiftGiven(G, npcName, item);
  }

  const memDetail = reaction.delta >= 30
    ? `Tặng món yêu thích [${item.n}]`
    : (reaction.delta < 0 ? `Tặng món bị ghét [${item.n}]` : `Tặng [${item.n}]`);
  const sentRes = adjustNpcSentiment(P, npcName, reaction.delta, reaction.delta < 0 ? 'gift_hated' : 'gift_loved', memDetail, G.worldClock, true);
  const newTier = sentRes.tier;
  if (rec.score >= 900) rec.daoLuReady = true;

  if (reaction.delta > 0) audio.playLevelUp?.();
  else audio.playHit?.();

  if (G.autoSave) G.autoSave();
  return {
    ok: true,
    itemName: item.n,
    delta: reaction.delta,
    kind: reaction.kind,
    reply: reaction.reply,
    rejected: !!reaction.rejected,
    provokeDuel: !!reaction.provokeDuel,
    personalityId: reaction.personalityId,
    score: rec.score,
    oldTier,
    newTier,
    tierUp: newTier.id !== oldTier.id && reaction.delta > 0,
    remainingGifts: GIFT_LIMIT_PER_CYCLE - rec.giftsInCycle,
  };
}

export function openNpcInteractionModal(G, npc, primaryAction = null, primaryLabel = '') {
  if (!G || !G.P || !npc) return;
  const npcName = npc.nm || 'Cư Dân';
  const prof = getNpcProfile(npcName);
  let activeTab = 'menu';
  let feedbackHtml = '';

  const render = () => {
    const rec = ensureRelationshipRecord(G.P, npcName);
    const tier = getAffinityTier(rec.score);
    const sched = getNpcScheduleActivity(npcName, G.worldClock);
    const isNeg = (rec.score || 0) < 0;
    const pct = Math.min(100, Math.round((Math.abs(rec.score || 0) / 1000) * 100));
    const remGifts = Math.max(0, GIFT_LIMIT_PER_CYCLE - rec.giftsInCycle);
    const portraitKey = npc.sprite || 'npc_scholar';
    const portraitSrc = `assets/sprites/${portraitKey}.png`;

    const tabs = [
      { id: 'menu', icon: '🤝', label: 'Giao Tiếp' },
      { id: 'gift', icon: '🎁', label: `Tặng Quà (${remGifts}/${GIFT_LIMIT_PER_CYCLE})` },
    ];
    if (npc.quest) {
      tabs.push({ id: 'hidden_quest', icon: npc.uniqueManual ? '🌟' : '📜', label: 'Nhiệm Vụ Ẩn' });
    }

    const leftProfile = `
      <section class="ui-panel">
        <div class="ui-panel-title">👤 Hồ Sơ Nhân Vật</div>
        <div style="display:flex;gap:14px;align-items:center">
          ${portraitSrc ? `<img src="${portraitSrc}" style="width:72px;height:88px;object-fit:contain;background:#F3E7C9;border:1px solid rgba(212,175,55,0.45);border-radius:3px;padding:4px">` : ''}
          <div style="flex:1;min-width:0">
            <div style="font-size:17px;font-weight:800;color:#9A6300">${npcName}</div>
            <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <span style="font-size:11.5px;color:${tier.color};border:1px solid ${tier.color};padding:2px 8px;border-radius:3px;font-weight:700">${tier.label}</span>
              ${formatPersonalityBadgesHtml(G.P, npc, rec)}
            </div>
            <div style="font-size:12px;color:#524331;margin-top:6px">${npc.title || prof.role}</div>
            <div style="font-size:11.5px;color:#1b5599;margin-top:2px">${sched.icon} ${sched.text}</div>
            <div style="font-size:12px;color:#9A6300;margin-top:2px">Sở thích: ${prof.likeDesc}</div>
          </div>
        </div>
        <div style="margin-top:10px">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
            <span style="color:#524331">${isNeg ? 'Mức Độ Oán Ghét / Thù Hận' : 'Mức Độ Hảo Cảm / Yêu Thích'}</span>
            <b style="color:${isNeg ? '#a8201a' : '#9A6300'}">${rec.score} / ${isNeg ? '-1000' : '+1000'}</b>
          </div>
          <div style="background:#F3E7C9;border:1px solid rgba(212,175,55,0.35);border-radius:3px;height:14px;overflow:hidden">
            <div style="width:${pct}%;height:100%;background:${isNeg ? 'linear-gradient(90deg,#b71c1c,#ff7043)' : 'linear-gradient(90deg,#ff80ab,#ffd54f)'};transition:width .25s"></div>
          </div>
          <div style="font-size:12px;color:#1B5599;margin-top:6px">Đặc quyền: ${tier.perk}${rec.daoLuReady ? ' · 💖 Đã mở khóa Kết Đạo Lữ!' : ''}</div>
          ${formatNpcMemoryHtml(G.P, npcName)}
        </div>
        ${feedbackHtml ? `<div style="margin-top:10px;background:#F3E7C9;border-left:3px solid #ffd54f;padding:10px 12px;border-radius:3px;font-size:12.5px;line-height:1.5;color:#1F1912">${feedbackHtml}</div>` : ''}
      </section>
    `;

    let rightPanel = '';
    if (activeTab === 'menu') {
      rightPanel = `
        <section class="ui-panel">
          <div class="ui-panel-title">💬 Tương Tác Trực Tiếp</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:4px">
            <button type="button" id="relTalkBtn" class="ui-btn ui-btn-gold">💬 Trò chuyện</button>
            <button type="button" id="relGiftTabBtn" class="ui-btn ui-btn-sec">🎁 Tặng quà (${remGifts}/${GIFT_LIMIT_PER_CYCLE})</button>
            <button type="button" id="relSparBtn" class="ui-btn ui-btn-danger">⚔️ Tỉ thí võ nghệ</button>
            ${npc.quest ? `<button type="button" id="relHiddenQuestBtn" class="ui-btn ui-btn-jade">${npc.uniqueManual ? '🌟' : '📜'} Nhiệm Vụ Ẩn</button>` : ''}
            ${canMarryNpc(G.P, npcName).ok ? `<button type="button" id="relMarryBtn" class="ui-btn ui-btn-gold" style="background:linear-gradient(180deg,#d81b60,#880e4f);color:#fff8e1;border-color:#ff80ab">💖 Cầu Duyên / Kết Đạo Lữ</button>` : ''}
            ${primaryAction ? `<button type="button" id="relPrimaryBtn" class="ui-btn ui-btn-jade">🏛️ ${primaryLabel || 'Giao dịch / Chức năng'}</button>` : ''}
          </div>
        </section>
      `;
    } else if (activeTab === 'hidden_quest' && npc.quest) {
      const hq = npc.quest;
      const st = getHiddenQuestProgress(G.P, npc.id);
      const ready = isHiddenQuestReadyToClaim(G.P, npc);
      const manualClaimedGlobally = npc.uniqueManual ? worldGlobalRegistry.hasNpcGivenUniqueManual(npc.id) : false;
      const manualRec = manualClaimedGlobally ? worldGlobalRegistry.getNpcUniqueManualRecord(npc.id) : null;
      const manualBadge = npc.uniqueManual
        ? (manualClaimedGlobally
          ? `<div style="font-size:12px;color:#A8201A;margin-top:8px">🔒 Công Pháp Độc Nhất [${npc.uniqueManual.name}] đã được truyền cho <b>${manualRec?.recipientName || 'Cao Thủ'}</b> — vĩnh viễn không tặng lần 2.</div>`
          : `<div style="font-size:12px;color:#9A6300;margin-top:8px">🌟 Cao Nhân Ẩn Thế: Có <b>10%</b> cơ hội truyền thụ Công Pháp Độc Nhất <b>[${npc.uniqueManual.name}]</b> (Duy nhất 1 lần toàn đại lục)!</div>`)
        : '';
      const riddleHtml = (hq.trigger === 'riddle' && st.status !== 'completed' && !ready && hq.riddle)
        ? `<div style="margin-top:10px;padding:10px;background:#F3E7C9;border:1px solid rgba(92,107,192,0.6);border-radius:3px">
            <div style="font-size:12.5px;color:#1B5599;margin-bottom:8px">❓ ${hq.riddle.q}</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px">${hq.riddle.options.map((opt, idx2) => `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec hq-riddle-opt" data-opt="${idx2}">${opt}</button>`).join('')}</div>
          </div>`
        : '';
      rightPanel = `
        <section class="ui-panel">
          <div class="ui-panel-title">📜 ${hq.name}</div>
          <div style="font-size:12.5px;color:#524331;font-style:italic;margin-bottom:8px">"${hq.intro}"</div>
          <div style="font-size:12.5px;color:#1B5599">Điều kiện: <b>${hq.reqDesc}</b></div>
          <div style="font-size:12px;color:#1E6B3A;margin-top:4px">Phần thưởng: ${hq.reward.gold} Linh Thạch Hạ Phẩm · ${hq.reward.xp} Tu Vi${hq.reward.title ? ` · Danh hiệu [${hq.reward.title}]` : ''}</div>
          ${manualBadge}
          ${riddleHtml}
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
            ${st.status === 'completed'
              ? '<div style="color:#1E6B3A;font-weight:700;font-size:13px">✓ Đã hoàn thành nhiệm vụ ẩn này!</div>'
              : ready
                ? '<button type="button" id="hqClaimBtn" class="ui-btn ui-btn-gold">🎁 Hoàn Thành & Nhận Thưởng</button>'
                : st.status === 'available'
                  ? '<button type="button" id="hqAcceptBtn" class="ui-btn ui-btn-jade">📜 Tiếp Nhận Nhiệm Vụ Ẩn</button>'
                  : '<div style="color:#9A6300;font-size:12.5px">⏳ Đang thực hiện nhiệm vụ ẩn...</div>'}
          </div>
        </section>
      `;
    } else {
      const giftable = G.P.bag
        .map((it, idx2) => ({ it, idx: idx2 }))
        .filter(({ it }) => it && !it.cargo);
      const rows = giftable.length
        ? giftable.map(({ it, idx: idx2 }) => {
            const ev = evaluateGiftReaction(npcName, it);
            const hint = ev.kind === 'love' ? '<span style="color:#6B2FA0">❤️ Rất thích</span>' : ev.kind === 'dislike' ? '<span style="color:#A8201A">💢 Không thích</span>' : '<span style="color:#524331">🙂 Bình thường</span>';
            return `<div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name">${it.n}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
                <div class="ui-city-sub">${hint}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-gold rel-give-btn" data-idx="${idx2}">Tặng</button>
            </div>`;
          }).join('')
        : '<div class="ui-inspector-empty">Túi đồ chưa có vật phẩm để tặng. Hãy trồng trọt, nấu ăn hoặc mua hoa/rượu tại Quán Trọ!</div>';

      rightPanel = `
        <section class="ui-panel">
          <div class="ui-panel-title">🎁 Chọn Quà Tặng ${npcName} (Còn ${remGifts}/${GIFT_LIMIT_PER_CYCLE} lượt)</div>
          <div style="font-size:12px;color:#1B5599;margin-bottom:4px">Sở thích: ${prof.likeDesc}</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${rows}</div>
        </section>
      `;
    }

    openPage(G, {
      id: `npc_rel_${npc.id || npcName}`,
      icon: '🤝',
      title: `Giao Tiếp — ${npcName}`,
      subtitle: `${npc.title || prof.role} · Hảo cảm: ${rec.score}/1000 (${tier.label})`,
      theme: 'ink',
      tabs,
      activeTab,
      onTab: (t) => { activeTab = t; feedbackHtml = ''; render(); },
      bodyHtml: `<div class="ui-grid-2-eq">${leftProfile}${rightPanel}</div>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const talkBtn = pageEl.querySelector('#relTalkBtn');
        if (talkBtn) {
          talkBtn.onclick = () => {
            const res = talkToNpcDeep(G, npc);
            feedbackHtml = `"${res.line}"${res.gained ? ` <b style="color:#1E6B3A">(+${res.gained} Hảo Cảm)</b>` : ''}${res.personalityNote ? `<br><small style="color:#524331">${res.personalityNote}</small>` : ''}${res.bonusGift ? `<br><span style="color:#9A6300">🎁 Đáp lễ: Nhận 1× ${res.bonusGift}!</span>` : ''}`;
            render();
          };
        }
        const sparBtn = pageEl.querySelector('#relSparBtn');
        if (sparBtn) {
          sparBtn.onclick = () => {
            const sRes = runNpcSparDuel(G, npc);
            feedbackHtml = sRes.text || sRes.error;
            render();
          };
        }
        const hqTabBtn = pageEl.querySelector('#relHiddenQuestBtn');
        if (hqTabBtn) hqTabBtn.onclick = () => { activeTab = 'hidden_quest'; feedbackHtml = ''; render(); };
        const hqAcceptBtn = pageEl.querySelector('#hqAcceptBtn');
        if (hqAcceptBtn) {
          hqAcceptBtn.onclick = () => {
            const aRes = acceptHiddenQuest(G, npc);
            feedbackHtml = aRes.ok ? '📜 Đã tiếp nhận nhiệm vụ ẩn!' : aRes.error;
            render();
          };
        }
        pageEl.querySelectorAll('.hq-riddle-opt').forEach((btn) => {
          btn.onclick = () => {
            const rRes = answerHiddenQuestRiddle(G, npc, +btn.dataset.opt);
            feedbackHtml = rRes.text || rRes.error;
            render();
          };
        });
        const hqClaimBtn = pageEl.querySelector('#hqClaimBtn');
        if (hqClaimBtn) {
          hqClaimBtn.onclick = () => {
            const cRes = completeHiddenQuest(G, npc);
            if (!cRes.ok) {
              feedbackHtml = `<span style="color:#A8201A">⚠️ ${cRes.error}</span>`;
            } else {
              let mTxt = '';
              if (cRes.manualResult?.granted) {
                mTxt = `<br><b style="color:#9A6300">🌟 ĐỘC QUYỀN 10%: Nhận Công Pháp Hiếm [${cRes.manualResult.manual.name}] (Khóa vĩnh viễn toàn đại lục)!</b>`;
              } else if (cRes.manualResult?.reason === 'already_claimed_globally') {
                mTxt = `<br><span style="color:#A8201A">🔒 Công pháp độc nhất của vị này đã thuộc về ${cRes.manualResult.holder}.</span>`;
              }
              feedbackHtml = `<b style="color:#1E6B3A">✓ Hoàn thành "${cRes.questName}"! +${cRes.gold} Linh Thạch Hạ Phẩm · +${cRes.xp} Tu Vi${cRes.title ? ` · Danh hiệu [${cRes.title}]` : ''}${cRes.itemAdded ? ` · ${cRes.itemAdded}` : ''}</b>${mTxt}`;
            }
            render();
          };
        }
        const giftTabBtn = pageEl.querySelector('#relGiftTabBtn');
        if (giftTabBtn) giftTabBtn.onclick = () => { activeTab = 'gift'; render(); };
        const marryBtn = pageEl.querySelector('#relMarryBtn');
        if (marryBtn) {
          marryBtn.onclick = () => {
            const mRes = marryNpc(G, npcName, npc.sprite);
            feedbackHtml = mRes.ok ? `<b style="color:#6B2FA0">💖 Chúc mừng! Bạn và ${npcName} đã chính thức Kết Đạo Lữ! Hãy về Gia Viên mở mục Gia Đình để sinh con.</b>` : `<span style="color:#A8201A">${mRes.error}</span>`;
            render();
          };
        }
        const primaryBtn = pageEl.querySelector('#relPrimaryBtn');
        if (primaryBtn && primaryAction) {
          primaryBtn.onclick = () => { closeAllPages(G); primaryAction(); };
        }
        pageEl.querySelectorAll('.rel-give-btn').forEach((btn) => {
          btn.onclick = () => {
            const idx2 = +btn.dataset.idx;
            const res = giveGiftToNpc(G, npcName, idx2);
            if (!res.ok) {
              feedbackHtml = `<span style="color:#A8201A">⚠️ ${res.error}</span>`;
            } else {
              const sign = res.delta >= 0 ? `+${res.delta}` : `${res.delta}`;
              const col = res.delta >= 0 ? '#69f0ae' : '#ef9a9a';
              feedbackHtml = `${res.reply}<br><b style="color:${col}">Tặng ${res.itemName}: ${sign} Hảo Cảm (${res.score}/1000 — ${res.newTier.label})</b>${res.tierUp ? `<br><span style="color:#9A6300">✨ Thăng bậc quan hệ lên ${res.newTier.label}!</span>` : ''}`;
            }
            render();
          };
        });
      },
    });
  };

  render();
}
