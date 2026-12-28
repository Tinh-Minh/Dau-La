// 24 Real-Life Autonomous NPC Personalities & Decision Engine
// Drives Stall Market behavior, Dialogue, Gifting, Quest Rewards, World AI, and Sect Loyalty.

import { getMarketPrice, makeMaterial, addItemToBag } from '../config/items.js';
import { HIDDEN_DUNGEONS, RUMORS } from '../config/worldData.js';

export const PERSONALITIES = [
  {
    id: 'generous',
    name: 'Hào Phóng',
    sub: 'Rộng Lượng',
    icon: '🪙',
    color: '#ffd54f',
    desc: 'Dễ nhận lời giúp, mua đồ ngoài chợ không mặc cả, thưởng nhiệm vụ hậu hĩnh +20%.',
    stallMaxBuyRatio: 1.15,
    stallHaggleChance: 0.0,
    stallHaggleFactor: 1.0,
    affinityMult: 1.2,
    rewardMult: 1.2,
    duelChance: 0.02,
    healChance: 0.15,
    helpFightChance: 0.25,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
  {
    id: 'stingy',
    name: 'Keo Kiệt',
    sub: 'Bủn Xỉn',
    icon: '🧮',
    color: '#a1887f',
    desc: 'Luôn ép giá mạnh ngoài sạp chợ, hay mặc cả dù giá đã rẻ, thưởng tiền ít nhưng hiếm đánh vô cớ.',
    stallMaxBuyRatio: 0.80,
    stallHaggleChance: 0.95,
    stallHaggleFactor: 0.72,
    affinityMult: 0.9,
    rewardMult: 0.75,
    duelChance: 0.01,
    healChance: 0.0,
    helpFightChance: 0.0,
    ambushChance: 0.0,
    fleeChance: 0.15,
    betrayChance: 0.08,
  },
  {
    id: 'hot_tempered',
    name: 'Nóng Nảy',
    sub: 'Bộc Trực',
    icon: '🔥',
    color: '#ff7043',
    desc: 'Nói sai lời hoặc tặng đồ không thích là rút vũ khí thách đấu ngay; thắng hoặc hợp ý lại rất dễ nể phục.',
    stallMaxBuyRatio: 1.02,
    stallHaggleChance: 0.25,
    stallHaggleFactor: 0.92,
    affinityMult: 1.1,
    rewardMult: 1.05,
    duelChance: 0.85,
    healChance: 0.0,
    helpFightChance: 0.35,
    ambushChance: 0.05,
    fleeChance: 0.0,
    betrayChance: 0.02,
  },
  {
    id: 'calm',
    name: 'Điềm Đạm',
    sub: 'Trầm Tĩnh',
    icon: '🍵',
    color: '#80cbc4',
    desc: 'Ít biểu lộ cảm xúc, khó kích động PK, chỉ đánh khi bị tấn công trước, ưu tiên trao đổi công bằng.',
    stallMaxBuyRatio: 1.04,
    stallHaggleChance: 0.35,
    stallHaggleFactor: 0.96,
    affinityMult: 1.0,
    rewardMult: 1.0,
    duelChance: 0.0,
    healChance: 0.1,
    helpFightChance: 0.1,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.01,
  },
  {
    id: 'suspicious',
    name: 'Đa Nghi',
    sub: 'Cẩn Trọng',
    icon: '👁️',
    color: '#9575cd',
    desc: 'Khó tăng Hảo Cảm giai đoạn đầu, hay từ chối đồ lạ vì sợ hàng giả; đã tin tưởng sẽ tiết lộ nhiệm vụ ẩn quý.',
    stallMaxBuyRatio: 0.90,
    stallHaggleChance: 0.30,
    stallHaggleFactor: 0.88,
    stallRejectStrange: true,
    affinityMult: 0.6,
    rewardMult: 1.15,
    duelChance: 0.1,
    healChance: 0.0,
    helpFightChance: 0.05,
    ambushChance: 0.05,
    fleeChance: 0.1,
    betrayChance: 0.05,
  },
  {
    id: 'naive',
    name: 'Ngây Thơ',
    sub: 'Thật Thà',
    icon: '🌼',
    color: '#aed581',
    desc: 'Dễ tin người, dễ chấp nhận mua hàng cao hơn thị trường +15%, dễ kết bạn và hay vô tình tiết lộ bí mật.',
    stallMaxBuyRatio: 1.18,
    stallHaggleChance: 0.05,
    stallHaggleFactor: 1.0,
    affinityMult: 1.35,
    rewardMult: 1.05,
    duelChance: 0.0,
    healChance: 0.2,
    helpFightChance: 0.1,
    ambushChance: 0.0,
    fleeChance: 0.35,
    betrayChance: 0.0,
  },
  {
    id: 'arrogant',
    name: 'Kiêu Ngạo',
    sub: 'Tự Phụ',
    icon: '👑',
    color: '#ffb74d',
    desc: 'Coi thường người tu vi thấp hơn (từ chối giao dịch/nói chuyện nếu yếu hơn), chỉ kính nể kẻ cảnh giới cao.',
    stallMaxBuyRatio: 1.05,
    stallHaggleChance: 0.1,
    stallHaggleFactor: 0.95,
    requiresHigherRealm: true,
    affinityMult: 0.8,
    rewardMult: 1.15,
    duelChance: 0.45,
    healChance: 0.0,
    helpFightChance: 0.05,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.06,
  },
  {
    id: 'humble',
    name: 'Khiêm Tốn',
    sub: 'Nhã Nhặn',
    icon: '🎋',
    color: '#81c784',
    desc: 'Luôn lịch sự với cả tân thủ lẫn cao thủ, thích đàm đạo, dễ trao đổi công pháp cơ bản.',
    stallMaxBuyRatio: 1.05,
    stallHaggleChance: 0.2,
    stallHaggleFactor: 0.96,
    affinityMult: 1.2,
    rewardMult: 1.05,
    duelChance: 0.0,
    healChance: 0.15,
    helpFightChance: 0.2,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
  {
    id: 'greedy',
    name: 'Tham Lam',
    sub: 'Hám Lợi',
    icon: '💎',
    color: '#f06292',
    desc: 'Săn đồ hiếm giá rẻ; có thể bất ngờ tấn công cướp đồ ngoài khu an toàn nếu thấy người chơi suy yếu.',
    stallMaxBuyRatio: 0.88,
    stallHaggleChance: 0.75,
    stallHaggleFactor: 0.76,
    affinityMult: 0.85,
    rewardMult: 0.85,
    duelChance: 0.25,
    healChance: 0.0,
    helpFightChance: 0.0,
    ambushChance: 0.45,
    fleeChance: 0.1,
    betrayChance: 0.28,
  },
  {
    id: 'righteous',
    name: 'Chính Nghĩa',
    sub: 'Hiệp Nghĩa',
    icon: '⚖️',
    color: '#4fc3f7',
    desc: 'Tự động lao vào giúp đánh Tà Tu và quái hung gần đó, ghét kẻ bị truy nã, thưởng hậu cho việc thiện.',
    stallMaxBuyRatio: 1.06,
    stallHaggleChance: 0.15,
    stallHaggleFactor: 0.98,
    affinityMult: 1.15,
    rewardMult: 1.15,
    duelChance: 0.15,
    healChance: 0.2,
    helpFightChance: 0.92,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
  {
    id: 'scheming',
    name: 'Âm Hiểm',
    sub: 'Thâm Sâu',
    icon: '🐍',
    color: '#ba68c8',
    desc: 'Ngoài mặt ngọt ngào nhưng có tỷ lệ phản bội, dẫn vào ổ quái hoặc đột kích sau lưng ngoài thành.',
    stallMaxBuyRatio: 0.92,
    stallHaggleChance: 0.65,
    stallHaggleFactor: 0.80,
    affinityMult: 0.9,
    rewardMult: 0.95,
    duelChance: 0.1,
    healChance: 0.0,
    helpFightChance: 0.0,
    ambushChance: 0.55,
    fleeChance: 0.15,
    betrayChance: 0.42,
  },
  {
    id: 'aloof',
    name: 'Lạnh Lùng',
    sub: 'Cô Độc',
    icon: '❄️',
    color: '#b3e5fc',
    desc: 'Nói chuyện cực ngắn gọn, hiếm nhận quà thường, chỉ để mắt người có thực lực hoặc mang món cực hiếm.',
    stallMaxBuyRatio: 1.0,
    stallHaggleChance: 0.05,
    stallHaggleFactor: 0.95,
    rejectCommonGifts: true,
    affinityMult: 0.75,
    rewardMult: 1.1,
    duelChance: 0.15,
    healChance: 0.0,
    helpFightChance: 0.1,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.02,
  },
  {
    id: 'humorous',
    name: 'Hài Hước',
    sub: 'Lạc Quan',
    icon: '🎭',
    color: '#fff176',
    desc: 'Lời thoại dí dỏm, thích kết giao, hay bày trò cá cược nhỏ hoặc thách đố vui mở nhiệm vụ ẩn.',
    stallMaxBuyRatio: 1.08,
    stallHaggleChance: 0.35,
    stallHaggleFactor: 0.93,
    affinityMult: 1.25,
    rewardMult: 1.05,
    duelChance: 0.05,
    healChance: 0.1,
    helpFightChance: 0.15,
    ambushChance: 0.0,
    fleeChance: 0.05,
    betrayChance: 0.02,
  },
  {
    id: 'pessimistic',
    name: 'Bi Quan',
    sub: 'Sầu Muộn',
    icon: '🌧️',
    color: '#90a4ae',
    desc: 'Hay kể chuyện quá khứ đau buồn, dễ mở chuỗi nhiệm vụ ẩn tìm di vật hoặc báo thù.',
    stallMaxBuyRatio: 0.98,
    stallHaggleChance: 0.25,
    stallHaggleFactor: 0.90,
    affinityMult: 0.95,
    rewardMult: 1.1,
    duelChance: 0.02,
    healChance: 0.05,
    helpFightChance: 0.05,
    ambushChance: 0.0,
    fleeChance: 0.25,
    betrayChance: 0.04,
  },
  {
    id: 'battle_maniac',
    name: 'Cuồng Võ',
    sub: 'Hiếu Chiến',
    icon: '⚔️',
    color: '#ef5350',
    desc: 'Gặp người mạnh là đòi lên Lôi Đài hoặc tỉ thí tại chỗ; đánh thắng sẽ tăng cực mạnh Hảo Cảm.',
    stallMaxBuyRatio: 1.05,
    stallHaggleChance: 0.1,
    stallHaggleFactor: 0.95,
    affinityMult: 1.0,
    rewardMult: 1.1,
    duelChance: 0.90,
    healChance: 0.0,
    helpFightChance: 0.55,
    ambushChance: 0.05,
    fleeChance: 0.0,
    betrayChance: 0.02,
  },
  {
    id: 'timid',
    name: 'Sợ Sệt',
    sub: 'Nhút Nhát',
    icon: '🐇',
    color: '#cfd8dc',
    desc: 'Thấy quái hoặc đánh nhau là bỏ chạy ngay, dễ hoảng khi bị dọa, hay nhờ hộ tống hoặc dẹp quái hộ.',
    stallMaxBuyRatio: 1.08,
    stallHaggleChance: 0.15,
    stallHaggleFactor: 0.95,
    affinityMult: 1.15,
    rewardMult: 1.1,
    duelChance: 0.0,
    healChance: 0.1,
    helpFightChance: 0.0,
    ambushChance: 0.0,
    fleeChance: 0.95,
    betrayChance: 0.05,
  },
  {
    id: 'loyal',
    name: 'Trung Thành',
    sub: 'Trọng Nghĩa',
    icon: '🛡️',
    color: '#4db6ac',
    desc: 'Đã kết giao hoặc vào Sơn Môn tuyệt đối không phản bội, sẵn sàng đỡ đòn cho người chơi.',
    stallMaxBuyRatio: 1.05,
    stallHaggleChance: 0.15,
    stallHaggleFactor: 0.96,
    affinityMult: 1.15,
    rewardMult: 1.1,
    duelChance: 0.05,
    healChance: 0.2,
    helpFightChance: 0.75,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
  {
    id: 'fickle',
    name: 'Phản Trắc',
    sub: 'Thay Lòng',
    icon: '🌪️',
    color: '#ce93d8',
    desc: 'Nếu Hảo Cảm tụt hoặc thấy bên khác mạnh/giàu hơn có thể tự ý bỏ đi hoặc đổi phe.',
    stallMaxBuyRatio: 0.95,
    stallHaggleChance: 0.55,
    stallHaggleFactor: 0.85,
    affinityMult: 0.9,
    rewardMult: 0.9,
    duelChance: 0.15,
    healChance: 0.0,
    helpFightChance: 0.1,
    ambushChance: 0.2,
    fleeChance: 0.3,
    betrayChance: 0.65,
  },
  {
    id: 'romantic',
    name: 'Lãng Mạn',
    sub: 'Đa Tình',
    icon: '🌸',
    color: '#ff80ab',
    desc: 'Rất thích hoa, thơ, trà, nhạc cụ và món ngon; tăng Hảo Cảm cực nhanh với quà tinh tế, dễ Kết Đạo Lữ.',
    stallMaxBuyRatio: 1.10,
    stallHaggleChance: 0.1,
    stallHaggleFactor: 0.98,
    affinityMult: 1.3,
    rewardMult: 1.05,
    duelChance: 0.0,
    healChance: 0.15,
    helpFightChance: 0.1,
    ambushChance: 0.0,
    fleeChance: 0.1,
    betrayChance: 0.02,
  },
  {
    id: 'pragmatic',
    name: 'Thực Dụng',
    sub: 'Toan Tính',
    icon: '📊',
    color: '#64b5f6',
    desc: 'Mọi quyết định đều cân đo lợi ích; chỉ giao nhiệm vụ hoặc tặng đồ khi thấy giá trị tương xứng.',
    stallMaxBuyRatio: 1.00,
    stallHaggleChance: 0.60,
    stallHaggleFactor: 0.88,
    affinityMult: 0.95,
    rewardMult: 1.0,
    duelChance: 0.05,
    healChance: 0.0,
    helpFightChance: 0.1,
    ambushChance: 0.05,
    fleeChance: 0.2,
    betrayChance: 0.15,
  },
  {
    id: 'conservative',
    name: 'Cổ Hủ',
    sub: 'Bảo Thủ',
    icon: '📜',
    color: '#bcaaa4',
    desc: 'Ghét Tà Tu và công pháp dị đoan, chỉ tôn trọng lễ nghi và tu luyện chính thống.',
    stallMaxBuyRatio: 1.02,
    stallHaggleChance: 0.25,
    stallHaggleFactor: 0.94,
    affinityMult: 0.9,
    rewardMult: 1.05,
    duelChance: 0.15,
    healChance: 0.05,
    helpFightChance: 0.35,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
  {
    id: 'free_spirited',
    name: 'Phóng Khoáng',
    sub: 'Tự Do',
    icon: '🍶',
    color: '#4dd0e1',
    desc: 'Thích du ngoạn khắp 10 khu vực, yêu rượu ngon, hay có tin đồn chính xác về 8 Phó Bản Ẩn & Địa Mạch.',
    stallMaxBuyRatio: 1.12,
    stallHaggleChance: 0.1,
    stallHaggleFactor: 0.97,
    affinityMult: 1.2,
    rewardMult: 1.1,
    duelChance: 0.1,
    healChance: 0.1,
    helpFightChance: 0.25,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.02,
  },
  {
    id: 'envious',
    name: 'Ganh Tỵ',
    sub: 'Đố Kỵ',
    icon: '💚',
    color: '#9ccc65',
    desc: 'Thấy người chơi đột phá nhanh hoặc vũ khí hào quang chói lọi sẽ mỉa mai, dễ phá đám hoặc thách đấu.',
    stallMaxBuyRatio: 0.92,
    stallHaggleChance: 0.50,
    stallHaggleFactor: 0.84,
    affinityMult: 0.75,
    rewardMult: 0.9,
    duelChance: 0.55,
    healChance: 0.0,
    helpFightChance: 0.0,
    ambushChance: 0.25,
    fleeChance: 0.05,
    betrayChance: 0.30,
  },
  {
    id: 'compassionate',
    name: 'Từ Bi',
    sub: 'Nhân Hậu',
    icon: '🪷',
    color: '#69f0ae',
    desc: 'Hay chữa thương miễn phí cho người chơi thấp máu gần đó, tặng thảo dược nhỏ và không bao giờ sát hại vô cớ.',
    stallMaxBuyRatio: 1.12,
    stallHaggleChance: 0.0,
    stallHaggleFactor: 1.0,
    affinityMult: 1.3,
    rewardMult: 1.1,
    duelChance: 0.0,
    healChance: 0.95,
    helpFightChance: 0.2,
    ambushChance: 0.0,
    fleeChance: 0.0,
    betrayChance: 0.0,
  },
];

export const PERSONALITY_MAP = Object.fromEntries(PERSONALITIES.map((p) => [p.id, p]));

// Fixed primary personalities for core story NPCs
const FIXED_STORY_PERSONALITIES = {
  'Mộc Lão': { primary: 'calm', secondary: 'compassionate' },
  'Tiểu Nguyệt': { primary: 'loyal', secondary: 'romantic' },
  'Hắc Đao Phủ': { primary: 'aloof', secondary: 'righteous' },
  'Thành Chủ Tiên Nhân': { primary: 'righteous', secondary: 'calm' },
  'Tiên Nhân Hộ Pháp': { primary: 'conservative', secondary: 'righteous' },
  'Chưởng Quầy Tụ Bảo Các': { primary: 'pragmatic', secondary: 'generous' },
  'Thợ Rèn Huyền Thiết': { primary: 'hot_tempered', secondary: 'loyal' },
  'Đan Sư Thanh Hư': { primary: 'calm', secondary: 'humble' },
  'Chủ Quán Thanh Vân': { primary: 'generous', secondary: 'humorous' },
  'Bác Nông Dân': { primary: 'humble', secondary: 'compassionate' },
  'Quan Địa Chính': { primary: 'pragmatic', secondary: 'conservative' },
  'Thầy Bói Thiên Cơ': { primary: 'suspicious', secondary: 'free_spirited' },
  'Chủ Lôi Đài Thiên Thành': { primary: 'battle_maniac', secondary: 'generous' },
  'Chưởng Quầy Giao Dịch': { primary: 'pragmatic', secondary: 'stingy' },
};

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Resolve an NPC's { primary, secondary } personality objects (guaranteed 2 distinct traits from 24).
 */
export function getNpcPersonality(npcOrName) {
  if (npcOrName && typeof npcOrName === 'object' && npcOrName.personality) {
    const p1 = PERSONALITY_MAP[npcOrName.personality.primary] || PERSONALITIES[0];
    const p2 = PERSONALITY_MAP[npcOrName.personality.secondary] || PERSONALITIES[1];
    return { primary: p1, secondary: p2 };
  }
  const name = typeof npcOrName === 'string' ? npcOrName : (npcOrName?.nm || npcOrName?.name || 'Cư Dân');
  if (FIXED_STORY_PERSONALITIES[name]) {
    const f = FIXED_STORY_PERSONALITIES[name];
    return { primary: PERSONALITY_MAP[f.primary], secondary: PERSONALITY_MAP[f.secondary] };
  }
  const h = hashStr(name);
  const idx1 = h % PERSONALITIES.length;
  let idx2 = (Math.floor(h / 29) % (PERSONALITIES.length - 1));
  if (idx2 >= idx1) idx2 += 1;
  return { primary: PERSONALITIES[idx1], secondary: PERSONALITIES[idx2] };
}

/**
 * Pick random 1 Primary + 1 Secondary personality for dynamically spawned visitors/disciples.
 */
export function rollRandomPersonality(rng = Math.random) {
  const idx1 = Math.floor(rng() * PERSONALITIES.length);
  let idx2 = Math.floor(rng() * (PERSONALITIES.length - 1));
  if (idx2 >= idx1) idx2 += 1;
  return { primary: PERSONALITIES[idx1], secondary: PERSONALITIES[idx2] };
}

/**
 * Personality visibility rule:
 * - High Spirit stat (attrs.men >= 18) immediately perceives BOTH Primary & Secondary!
 * - Otherwise hidden initially and revealed through talks/gifts/affinity.
 */
export function getPersonalityRevealState(P, npcName, rec = null) {
  const men = (P && P.attrs && P.attrs.men) || 5;
  const rev = (P && P.revealedPersonalities && P.revealedPersonalities[npcName]) || 0;
  if (men >= 18 || rev >= 2) return { showPrimary: true, showSecondary: true, viaSpirit: men >= 18 };
  const talks = rec ? (rec.talks || 0) : 0;
  const score = rec ? (rec.score || 0) : 0;
  const showPrimary = rev >= 1 || talks >= 1 || score >= 40;
  const showSecondary = talks >= 3 || score >= 150;
  return { showPrimary, showSecondary, viaSpirit: false };
}

export function formatPersonalityBadgesHtml(P, npc, rec = null) {
  const name = npc.nm || npc.name || 'NPC';
  const { primary, secondary } = getNpcPersonality(npc);
  const vis = getPersonalityRevealState(P, name, rec);
  if (!vis.showPrimary) {
    return `<span style="font-size:10px;color:#4D391F;border:1px dashed #8F6B29;padding:1px 6px;border-radius:3px;background:#FFF9DC" title="Tăng Tinh Thần >= 18 hoặc trò chuyện để nhìn thấu tính khí">❓ Tính khí chưa rõ</span>`;
  }
  const p1 = `<span style="font-size:10px;font-weight:700;color:#1D1409;border:1px solid #9E7B34;border-left:3px solid ${primary.color};padding:1px 6px;border-radius:3px;background:#FFF9DC" title="${primary.desc}">${primary.icon} ${primary.name}</span>`;
  const p2 = vis.showSecondary
    ? ` <span style="font-size:10px;font-weight:700;color:#4D391F;border:1px solid #C29F52;border-left:3px solid ${secondary.color};padding:1px 6px;border-radius:3px;background:#FFFDF4" title="${secondary.desc}">${secondary.icon} ${secondary.name}</span>`
    : ` <span style="font-size:10px;color:#4D391F;border:1px dashed #8F6B29;padding:1px 5px;border-radius:3px;background:#FFF9DC">❓ Khí phụ</span>`;
  return p1 + p2;
}

/**
 * Autonomous Stall Decision driven by visitor's personality!
 */
export function decideStallAction(visitor, entry, sellerPlayer = null, rng = Math.random) {
  const it = entry.item;
  const marketRef = Math.max(5, entry.marketRef || (getMarketPrice(it) * (it.stack || 1)));
  const ratio = entry.price / marketRef;
  const isWaste = !!(it.isWaste || it.quality === 'waste' || it.pillQuality === 'waste');
  const { primary } = visitor?.personality?.primary?.id
    ? visitor.personality
    : getNpcPersonality(visitor || 'Khách');
  const p = primary;

  if (isWaste && ratio > 0.9) {
    return { decision: 'reject', ratio, personalityId: p.id, line: `[${p.name}] Đan này khét lẹt, cho không ta cũng chẳng lấy!` };
  }

  // Arrogant refuses lower-realm seller
  if (p.id === 'arrogant' && sellerPlayer && (sellerPlayer.lv || 1) < (visitor.lv || 12)) {
    return {
      decision: 'reject',
      ratio,
      personalityId: p.id,
      line: `[Kiêu Ngạo] Tu vi tiểu bối như ngươi có món gì đáng để bản tọa để mắt?`,
    };
  }

  // Suspicious rejects unfamiliar/rare items at normal/high prices
  if (p.id === 'suspicious' && (ratio > 0.92 || (it.t || 0) >= 2)) {
    return {
      decision: 'reject',
      ratio,
      personalityId: p.id,
      line: `[Đa Nghi] Món [${it.n}] này nhìn khả nghi lắm, e là hàng giả, ta không mua!`,
    };
  }

  // Generous buys readily without haggling
  if (p.id === 'generous') {
    if (ratio <= 1.20) {
      return { decision: 'buy', ratio, personalityId: p.id, line: `[Hào Phóng] Đồ tốt, khỏi cần mặc cả, ta lấy ngay!` };
    }
    return { decision: 'reject', ratio, personalityId: p.id, line: `[Hào Phóng] Ta rộng lượng nhưng giá này hơi quá tay rồi.` };
  }

  // Naive buys even +15% overpriced items!
  if (p.id === 'naive') {
    if (ratio <= 1.18) {
      return { decision: 'buy', ratio, personalityId: p.id, line: `[Ngây Thơ] Ôi món này đẹp quá, giá ${entry.price} Linh Thạch Hạ Phẩm chắc là rẻ rồi, ta mua!` };
    }
    return { decision: 'reject', ratio, personalityId: p.id, line: `[Ngây Thơ] Ơ, túi ta không đủ Linh Thạch rồi...` };
  }

  // Stingy ALWAYS haggles sharply even when price is already fair/cheap!
  if (p.id === 'stingy') {
    if (ratio <= 0.72) {
      return { decision: 'buy', ratio, personalityId: p.id, line: `[Keo Kiệt] Rẻ như cho thế này thì ta hốt nhanh!` };
    }
    if (ratio <= 1.35) {
      const offerPrice = Math.max(5, Math.min(entry.price - 1, Math.round(marketRef * (0.68 + rng() * 0.10))));
      return {
        decision: 'haggle',
        ratio,
        offerPrice,
        personalityId: p.id,
        line: `[Keo Kiệt] Đắt cắt cổ! Bớt xuống ${offerPrice} Linh Thạch Hạ Phẩm thì ta mới cân nhắc!`,
      };
    }
    return { decision: 'reject', ratio, personalityId: p.id, line: `[Keo Kiệt] Hét giá thế này ai thèm mua, phí thời gian!` };
  }

  // Greedy snaps up bargains, aggressively lowballs normal prices
  if (p.id === 'greedy') {
    if (ratio <= 0.88) {
      return { decision: 'buy', ratio, personalityId: p.id, line: `[Tham Lam] Món hời hiếm có, ta gom ngay!` };
    }
    if (ratio <= 1.25) {
      const offerPrice = Math.max(5, Math.min(entry.price - 1, Math.round(marketRef * 0.78)));
      return { decision: 'haggle', ratio, offerPrice, personalityId: p.id, line: `[Tham Lam] ${offerPrice} Linh Thạch Hạ Phẩm bán gấp đi, không ai trả cao hơn ta đâu.` };
    }
    return { decision: 'reject', ratio, personalityId: p.id, line: `[Tham Lam] Không có lời, bỏ qua!` };
  }

  // General personality-parameterized rule for all remaining 18 personalities
  if (ratio <= p.stallMaxBuyRatio) {
    return { decision: 'buy', ratio, personalityId: p.id, line: `[${p.name}] Giá hợp lý đấy, ta lấy món này!` };
  }
  if (ratio <= p.stallMaxBuyRatio + 0.30 && rng() < Math.max(0.2, p.stallHaggleChance)) {
    const offerPrice = Math.max(5, Math.min(entry.price - 1, Math.round(marketRef * (p.stallHaggleFactor + (rng() - 0.5) * 0.06))));
    return {
      decision: 'haggle',
      ratio,
      offerPrice,
      personalityId: p.id,
      line: `[${p.name}] Món này hơi cao, ${offerPrice} Linh Thạch Hạ Phẩm được không?`,
    };
  }
  return { decision: 'reject', ratio, personalityId: p.id, line: `[${p.name}] Giá này không hợp ý ta, hẹn dịp khác!` };
}

/**
 * Autonomous Dialogue & Immediate Reaction based on NPC's Primary Personality.
 */
export function evaluatePersonalityTalk(G, npc, rec) {
  const P = G.P;
  const { primary, secondary } = getNpcPersonality(npc);
  const npcLv = npc.lv || 12;
  const eqW = P.eq && (P.eq.weapon || P.eq.w);
  const enh = eqW ? (eqW.enh || 0) : 0;

  // Record reveal progress
  if (!P.revealedPersonalities) P.revealedPersonalities = {};
  P.revealedPersonalities[npc.nm] = Math.max(P.revealedPersonalities[npc.nm] || 0, 1);

  if (primary.id === 'arrogant' && (P.lv || 1) < npcLv && (rec.score || 0) < 300) {
    return {
      refused: true,
      deltaMod: 0,
      extraText: `(${npc.nm} [Kiêu Ngạo] liếc nhìn khinh khỉnh): "Tu vi mới cấp ${P.lv}, chưa đủ tư cách đàm đạo với bản tọa (Lv ${npcLv})! Đột phá cao hơn rồi quay lại."`,
    };
  }
  if (primary.id === 'compassionate' && P.hp < P.mhp * 0.85) {
    const healAmt = Math.max(25, Math.round(P.mhp * 0.30));
    P.hp = Math.min(P.mhp, P.hp + healAmt);
    const herb = makeMaterial('herb_100', 1);
    addItemToBag(P, herb);
    if (Array.isArray(G.FX)) G.FX.push({ k: 'r', x: P.x, y: P.y, r: 60, c: '#69f0ae', life: 0.6, m: 0.6 });
    return {
      healed: healAmt,
      giftGiven: herb.n,
      deltaMod: 1.3,
      extraText: `🪷 [Từ Bi] ${npc.nm} thấy bạn bị thương liền vận công chữa lành +${healAmt} HP và tặng miễn phí 1× ${herb.n}!`,
    };
  }
  if (primary.id === 'envious' && (enh >= 8 || (P.lv || 1) >= npcLv + 10)) {
    return {
      deltaMod: 0.5,
      provokeDuel: enh >= 10,
      extraText: `💚 [Ganh Tỵ] ${npc.nm} nheo mắt nhìn vũ khí +${enh} phát sáng của bạn: "Hừ, chẳng qua gặp may nhặt được đồ tốt thôi, có giỏi đấu với ta một trận!"`,
    };
  }
  if (primary.id === 'hot_tempered') {
    return {
      deltaMod: 1.0,
      extraText: `🔥 [Nóng Nảy] ${npc.nm} vỗ chuôi vũ khí: "Nói chuyện cho gọn gàng vào! Hợp tính ta kết huynh đệ, trái tai ta rút đao ngay!"`,
    };
  }
  if (primary.id === 'free_spirited') {
    const hd = HIDDEN_DUNGEONS[(Math.random() * HIDDEN_DUNGEONS.length) | 0];
    return {
      deltaMod: 1.2,
      extraText: `🍶 [Phóng Khoáng] ${npc.nm} tu một ngụm rượu rồi chỉ tay: "Ta vừa ngang qua ${hd ? hd.name : 'Bí Cảnh Cổ'} — linh khí chỗ đó cực vượng, đạo hữu nhớ ghé thăm!"`,
    };
  }
  if (primary.id === 'aloof' && (rec.score || 0) < 300) {
    return {
      deltaMod: 0.7,
      extraText: `❄️ [Lạnh Lùng] ${npc.nm} chỉ gật đầu khẽ: "...Có việc gì?"`,
    };
  }
  if (primary.id === 'battle_maniac') {
    return {
      deltaMod: 1.0,
      suggestSpar: true,
      extraText: `⚔️ [Cuồng Võ] ${npc.nm} ánh mắt rực lửa chiến ý: "Khí tức không tệ! Bấm [Tỉ Thí] đánh một trận ra trò đi, thắng ta sẽ cực kỳ nể phục!"`,
    };
  }
  if (primary.id === 'naive') {
    const rumor = RUMORS[(Math.random() * RUMORS.length) | 0];
    return {
      deltaMod: 1.35,
      extraText: `🌼 [Ngây Thơ] ${npc.nm} cười hồn nhiên: "À này, ta lỡ nghe lỏm được bí mật: ${rumor}"`,
    };
  }
  return {
    deltaMod: primary.affinityMult || 1.0,
    extraText: `${primary.icon} [${primary.name} · ${secondary.name}] ${primary.desc}`,
  };
}

/**
 * Modify Gift Reaction by NPC Personality (Nóng Nảy provokes duel on dislike, Lãng Mạn loves flowers/tea, Lạnh Lùng refuses common gifts, Đa Nghi slow early trust).
 */
export function applyPersonalityToGiftReaction(G, npc, item, baseReaction, rec) {
  const { primary } = getNpcPersonality(npc);
  const out = { ...baseReaction, personalityId: primary.id, provokeDuel: false };

  if (primary.id === 'hot_tempered' && baseReaction.kind === 'dislike') {
    out.delta = -20;
    out.provokeDuel = true;
    out.reply = `🔥 [Nóng Nảy] ${npc.nm} ném món đồ xuống đất, rút vũ khí: "Ngươi mang thứ rác rưởi này sỉ nhục ta sao?! Rút kiếm tỉ thí ngay!"`;
    return out;
  }
  if (primary.id === 'aloof' && baseReaction.kind === 'normal' && (item.t || 0) < 2) {
    out.delta = 0;
    out.rejected = true;
    out.reply = `❄️ [Lạnh Lùng] ${npc.nm} quay mặt đi: "Thứ tầm thường này ta không cần."`;
    return out;
  }
  if (primary.id === 'romantic' && baseReaction.kind === 'love') {
    out.delta = Math.round(out.delta * 1.5);
    out.reply = `🌸 [Lãng Mạn] ${npc.nm} nâng niu món quà đầy xúc động: "Tinh tế quá... lòng ta thật sự rung động rồi!"`;
    return out;
  }
  if (primary.id === 'suspicious') {
    if ((rec.score || 0) < 200) {
      out.delta = Math.round(out.delta * 0.6);
      out.reply = `👁️ [Đa Nghi] ${npc.nm} soi xét kỹ lưỡng: "Ngươi tặng đồ cho ta có mưu đồ gì đây? Tạm nhận vậy..."`;
    } else {
      out.delta = Math.round(out.delta * 1.3);
      out.reply = `👁️ [Đa Nghi] ${npc.nm} gật đầu tin tưởng: "Ta đã kiểm chứng tấm lòng của ngươi, món này ta nhận!"`;
    }
    return out;
  }
  if (primary.id === 'compassionate' && baseReaction.kind === 'dislike') {
    out.delta = 5;
    out.reply = `🪷 [Từ Bi] ${npc.nm} mỉm cười hiền hòa: "Dù không hợp dùng nhưng tấm lòng đạo hữu thật đáng quý."`;
    return out;
  }
  if (primary.id === 'pragmatic') {
    const val = getMarketPrice(item);
    out.delta = Math.max(4, Math.min(85, Math.round(out.delta * (val >= 120 ? 1.35 : 0.85))));
    return out;
  }

  out.delta = Math.round(out.delta * (primary.affinityMult || 1.0));
  return out;
}

export function getPersonalityRewardMultiplier(npc) {
  const { primary } = getNpcPersonality(npc);
  return primary.rewardMult || 1.0;
}

/**
 * Ambient World Autonomous AI tick for nearby NPCs (called periodically in game.js).
 * - Từ Bi: heals injured player nearby
 * - Chính Nghĩa: strikes nearby hostile beasts/rivals
 * - Sợ Sệt: flinches / calls out when monsters are nearby
 * - Tham Lam / Âm Hiểm: warns or ambushes weak player outside safe zone
 */
let _aiTickAcc = 0;
export function updateNpcAutonomousAI(G, dt, npcsList) {
  if (!G || !G.P || G.dungeon || G.inHomestead || G.inSect || !Array.isArray(npcsList)) return;
  _aiTickAcc += dt;
  if (_aiTickAcc < 3.5) return;
  _aiTickAcc = 0;

  const P = G.P;
  for (const npc of npcsList) {
    const dPlayer = Math.hypot(npc.x - P.x, npc.y - P.y);
    if (dPlayer > 280) continue;
    const { primary } = getNpcPersonality(npc);

    // 1. Compassionate auto-heal low HP player
    if (primary.id === 'compassionate' && P.hp < P.mhp * 0.55 && (!npc._healCd || Date.now() - npc._healCd > 25000)) {
      npc._healCd = Date.now();
      const heal = Math.round(P.mhp * 0.22);
      P.hp = Math.min(P.mhp, P.hp + heal);
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: P.x, y: P.y, r: 58, c: '#69f0ae', life: 0.6, m: 0.6 });
        G.FX.push({ k: 't', x: npc.x, y: npc.y - 34, txt: `🪷 Từ Bi trị thương +${heal}`, c: '#69f0ae', life: 1.4, m: 1.4 });
      }
      if (G.say) G.say(`🪷 ${npc.nm} [Từ Bi] thấy bạn trọng thương liền ra tay chữa lành +${heal} HP!`, 3.5);
      continue;
    }

    // 2. Righteous auto-helps fight nearby hostile enemies
    if (primary.id === 'righteous' && Array.isArray(G.E) && (!npc._helpCd || Date.now() - npc._helpCd > 4500)) {
      const threat = G.E.find((e) => !e.dead && (e.t === 'wolf' || e.t === 'rival') && Math.hypot(e.x - npc.x, e.y - npc.y) < 220);
      if (threat && G.hurtEnemy) {
        npc._helpCd = Date.now();
        const dmg = Math.max(25, (npc.lv || 15) * 4);
        G.hurtEnemy(threat, dmg, true, false);
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 'r', x: threat.x, y: threat.y, r: 44, c: '#4fc3f7', life: 0.45, m: 0.45 });
          G.FX.push({ k: 't', x: npc.x, y: npc.y - 34, txt: `⚖️ Hành Hiệp Trượng Nghĩa!`, c: '#4fc3f7', life: 1.2, m: 1.2 });
        }
      }
      continue;
    }

    // 3. Greedy / Scheming outside safe zone may ambush weak player carrying gold
    if ((primary.id === 'greedy' || primary.id === 'scheming') && G.isSafe && !G.isSafe() && P.hp < P.mhp * 0.45 && P.gold >= 100 && (!npc._ambushCd || Date.now() - npc._ambushCd > 45000)) {
      npc._ambushCd = Date.now();
      const steal = Math.min(35, Math.floor(P.gold * 0.08));
      const dmg = Math.max(10, Math.round(P.mhp * 0.08));
      P.hp = Math.max(1, P.hp - dmg);
      P.gold = Math.max(0, P.gold - steal);
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: npc.x, y: npc.y - 34, txt: `${primary.icon} Đánh úp -${steal} Linh Thạch Hạ Phẩm!`, c: '#ef5350', life: 1.5, m: 1.5 });
      }
      if (G.say) G.say(`${primary.icon} ${npc.nm} [${primary.name}] thấy bạn suy yếu ngoài thành liền đánh lén lấy mất ${steal} Linh Thạch Hạ Phẩm!`, 4);
    }
  }
}
