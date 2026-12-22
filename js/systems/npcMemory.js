// NPC Memory, Love/Hate Sentiment (-1000..+1000) & NPC<->NPC Social Graph (Batch 2)

import { getWorldClockInfo } from './worldClock.js';

export const SENTIMENT_MIN = -1000;
export const SENTIMENT_MAX = 1000;
const MAX_MEMORIES_PER_NPC = 15;

export const SENTIMENT_TIERS = [
  { min: -1000, max: -600, id: 'nemesis',      label: 'Cừu Địch',         color: '#b71c1c', perk: 'Cực kỳ căm hận! Từ chối giao dịch & dễ rút đao tấn công.' },
  { min: -599,  max: -300, id: 'hatred',       label: 'Oán Ghét',         color: '#e53935', perk: 'Tăng giá mua bán +25%, khó nhận nhiệm vụ ẩn.' },
  { min: -299,  max: -100, id: 'annoyed',      label: 'Khó Chịu',         color: '#ef6c00', perk: 'Thái độ lạnh nhạt, hay mặc cả ép giá khi mua sạp.' },
  { min: -99,   max: 99,   id: 'stranger',     label: 'Xa Lạ',            color: '#78909c', perk: 'Chưa có ưu đãi' },
  { min: 100,   max: 299,  id: 'acquaintance', label: 'Quen Biết',        color: '#0288d1', perk: 'Mở thêm lời thoại thân thiện' },
  { min: 300,   max: 599,  id: 'close',        label: 'Thân Thiết',       color: '#2e7d32', perk: 'Giảm 10% giá mua bán & mở thoại tâm sự' },
  { min: 600,   max: 899,  id: 'confidant',    label: 'Tri Kỷ',           color: '#b8860b', perk: 'Thỉnh thoảng tặng quà đáp lễ & mách mối làm ăn' },
  { min: 900,   max: 1000, id: 'soulmate',     label: 'Tâm Đầu Ý Hợp',    color: '#c2185b', perk: 'Mở khóa quyền Kết Đạo Lữ & tin cậy tuyệt đối!' },
];

// Real NPC <-> NPC Social Network (ripple ±20–30% when sentiment shifts sharply)
export const NPC_SOCIAL_GRAPH = {
  'Tiểu Nguyệt': [
    { target: 'Mộc Lão', relation: 'Sư trưởng', ripple: 0.25 },
    { target: 'Hắc Đao Phủ', relation: 'Cố nhân', ripple: -0.15 },
    { target: 'Chủ Quán Thanh Vân', relation: 'Bằng hữu', ripple: 0.20 },
  ],
  'Mộc Lão': [
    { target: 'Tiểu Nguyệt', relation: 'Đệ tử thân thiết', ripple: 0.28 },
    { target: 'Đan Sư Thanh Hư', relation: 'Tri giao', ripple: 0.20 },
    { target: 'Quan Địa Chính', relation: 'Đồng liêu cũ', ripple: 0.15 },
  ],
  'Hắc Đao Phủ': [
    { target: 'Thợ Rèn Huyền Thiết', relation: 'Bạn rượu', ripple: 0.25 },
    { target: 'Chủ Lôi Đài Thiên Thành', relation: 'Đối thủ kính trọng', ripple: 0.18 },
    { target: 'Tiểu Nguyệt', relation: 'Ân oán cũ', ripple: -0.15 },
  ],
  'Thợ Rèn Huyền Thiết': [
    { target: 'Hắc Đao Phủ', relation: 'Bạn rượu', ripple: 0.25 },
    { target: 'Chưởng Quầy Tụ Bảo Các', relation: 'Đối tác', ripple: 0.20 },
  ],
  'Đan Sư Thanh Hư': [
    { target: 'Bác Nông Dân', relation: 'Nguồn dược liệu', ripple: 0.25 },
    { target: 'Mộc Lão', relation: 'Tri giao', ripple: 0.20 },
  ],
  'Bác Nông Dân': [
    { target: 'Đan Sư Thanh Hư', relation: 'Khách hàng ruột', ripple: 0.25 },
    { target: 'Chủ Quán Thanh Vân', relation: 'Bạn hàng', ripple: 0.22 },
  ],
  'Chưởng Quầy Tụ Bảo Các': [
    { target: 'Thợ Rèn Huyền Thiết', relation: 'Đối tác', ripple: 0.20 },
    { target: 'Chưởng Quầy Giao Dịch', relation: 'Đồng nghiệp thương hội', ripple: 0.25 },
  ],
  'Chủ Quán Thanh Vân': [
    { target: 'Bác Nông Dân', relation: 'Nguồn nông sản', ripple: 0.22 },
    { target: 'Tiểu Nguyệt', relation: 'Bằng hữu', ripple: 0.20 },
    { target: 'Đầu Bếp Quán Trọ', relation: 'Đồng sự quán trọ', ripple: 0.28 },
  ],
  'Đầu Bếp Quán Trọ': [
    { target: 'Chủ Quán Thanh Vân', relation: 'Chủ quán', ripple: 0.28 },
    { target: 'Bác Nông Dân', relation: 'Nguồn nguyên liệu tươi', ripple: 0.22 },
  ],
};

export function clampSentiment(val) {
  return Math.max(SENTIMENT_MIN, Math.min(SENTIMENT_MAX, Math.round(Number(val) || 0)));
}

export function getSentimentTier(score = 0) {
  const s = clampSentiment(score);
  for (const t of SENTIMENT_TIERS) {
    if (s >= t.min && s <= t.max) return t;
  }
  return SENTIMENT_TIERS[3];
}

export function ensureNpcMemories(P) {
  if (!P.npcMemories || typeof P.npcMemories !== 'object') P.npcMemories = {};
  return P.npcMemories;
}

export function recordNpcMemory(P, npcName, eventKey, detail, delta = 0, clock = null) {
  if (!P || !npcName) return null;
  const store = ensureNpcMemories(P);
  if (!Array.isArray(store[npcName])) store[npcName] = [];
  const ci = getWorldClockInfo(clock);
  const entry = {
    eventKey: String(eventKey || 'event'),
    detail: String(detail || '').slice(0, 120),
    delta: Math.round(Number(delta) || 0),
    day: ci.day,
    time: ci.timeText,
    ts: Date.now(),
  };
  store[npcName].unshift(entry);
  if (store[npcName].length > MAX_MEMORIES_PER_NPC) {
    store[npcName].length = MAX_MEMORIES_PER_NPC;
  }
  return entry;
}

export function getNpcMemoryCallbackLine(P, npcName) {
  const list = P && P.npcMemories && P.npcMemories[npcName];
  if (!Array.isArray(list) || list.length === 0) return '';
  const latest = list[0];
  if (latest.delta <= -15) {
    return `<em>"${npcName} vẫn còn nhớ rõ chuyện ngày ${latest.day} (${latest.time}): ${latest.detail}."</em>`;
  }
  if (latest.delta >= 30) {
    return `<em>"${npcName} khẽ mỉm cười nhớ lại chuyện ngày ${latest.day}: ${latest.detail}."</em>`;
  }
  return '';
}

/**
 * Adjust NPC sentiment (-1000..+1000), log event memory, and ripple impact to connected NPCs.
 */
export function adjustNpcSentiment(P, npcName, delta, eventKey = 'interact', detail = '', clock = null, allowRipple = true) {
  if (!P || !npcName) return { newScore: 0, tier: SENTIMENT_TIERS[3], ripples: [] };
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
  const d = Math.round(Number(delta) || 0);
  rec.score = clampSentiment((rec.score || 0) + d);
  if (rec.score >= 900) rec.daoLuReady = true;

  if (detail) {
    recordNpcMemory(P, npcName, eventKey, detail, d, clock);
  }

  const ripples = [];
  if (allowRipple && Math.abs(d) >= 10) {
    const links = NPC_SOCIAL_GRAPH[npcName] || [];
    for (const link of links) {
      const rDelta = Math.round(d * link.ripple);
      if (rDelta === 0) continue;
      if (!P.relationships[link.target]) {
        P.relationships[link.target] = {
          score: 0,
          talks: 0,
          giftsInCycle: 0,
          cycleStartTs: Date.now(),
          lastTalkTs: 0,
          daoLuReady: false,
          returnGiftGivenAt: 0,
        };
      }
      P.relationships[link.target].score = clampSentiment((P.relationships[link.target].score || 0) + rDelta);
      const note = rDelta > 0
        ? `Nghe tin đạo hữu đối xử tốt với ${npcName} (${link.relation})`
        : `Nghe tin đạo hữu làm phật lòng ${npcName} (${link.relation})`;
      recordNpcMemory(P, link.target, 'social_ripple', note, rDelta, clock);
      ripples.push({ target: link.target, relation: link.relation, delta: rDelta });
    }
  }

  return { newScore: rec.score, tier: getSentimentTier(rec.score), ripples };
}

export function formatNpcMemoryHtml(P, npcName) {
  const mems = (P && P.npcMemories && P.npcMemories[npcName]) || [];
  const links = NPC_SOCIAL_GRAPH[npcName] || [];

  const linksHtml = links.length
    ? `<div style="margin-top:8px;font-size:11.5px;color:#524331"><b>Quan hệ liên đới:</b> ${links.map((l) => `${l.target} <i>(${l.relation})</i>`).join(' · ')}</div>`
    : '';

  if (!mems.length) {
    return `${linksHtml}<div style="margin-top:6px;font-size:11.5px;color:#7a6a54"><i>Chưa có ký ức đáng nhớ với ${npcName}.</i></div>`;
  }

  const rows = mems.slice(0, 4).map((m) => {
    const col = m.delta > 0 ? '#1e6b3a' : (m.delta < 0 ? '#a8201a' : '#524331');
    const sign = m.delta > 0 ? `+${m.delta}` : `${m.delta}`;
    return `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px dashed rgba(176,141,79,0.28);font-size:11.5px">
      <span style="color:#2b2116">N${m.day} ${m.time} · ${m.detail}</span>
      <b style="color:${col};white-space:nowrap">${m.delta !== 0 ? sign : '—'}</b>
    </div>`;
  }).join('');

  return `${linksHtml}<div style="margin-top:8px;background:#F6EBD0;border:1px solid rgba(176,141,79,0.38);border-radius:4px;padding:6px 9px">
    <div style="font-size:11.5px;font-weight:700;color:#7c5617;margin-bottom:3px">🧠 Ký Ức Gần Đây (${mems.length})</div>
    ${rows}
  </div>`;
}

