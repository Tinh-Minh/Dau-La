// Rumor Engine (Hệ Thống Tin Đồn Toàn Đại Lục) — Batch 4
// Tracks player deeds (good & bad) and spreads rumors across cities, affecting NPC attitude & reputation.

import { getWorldClockInfo } from './worldClock.js';
import { ensureEconomyState } from './economyEngine.js';

const MAX_RUMORS = 25;

export function ensureRumors(P) {
  if (!P) return [];
  if (!Array.isArray(P.rumors)) P.rumors = [];
  return P.rumors;
}

/**
 * Push a new rumor about the player.
 * @param {'positive'|'negative'|'legend'|'warning'} tone
 */
export function spreadRumor(P, text, tone = 'positive', repDelta = null, clock = null) {
  if (!P || !text) return null;
  const list = ensureRumors(P);
  const ci = getWorldClockInfo(clock);
  const entry = {
    id: `rum_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    text: String(text).slice(0, 160),
    tone,
    day: ci.day,
    time: ci.timeText,
    ts: Date.now(),
  };
  list.unshift(entry);
  if (list.length > MAX_RUMORS) list.length = MAX_RUMORS;

  if (repDelta && typeof repDelta === 'object') {
    ensureEconomyState(P);
    for (const [k, d] of Object.entries(repDelta)) {
      const cur = P.reputation[k] || 0;
      const min = (k === 'infamy' || k === 'wanted') ? 0 : -500;
      P.reputation[k] = Math.max(min, Math.min(1000, cur + Math.round(Number(d) || 0)));
    }
  }
  return entry;
}

export function getLatestRumorLine(P) {
  const list = ensureRumors(P);
  if (!list.length) return '';
  return list[0].text;
}

export function getRecentRumors(P, limit = 8) {
  return ensureRumors(P).slice(0, limit);
}

/**
 * Computes player's public Jianghu / Wanted status from reputation counters.
 */
export function getReputationStatus(P) {
  ensureEconomyState(P);
  const r = (P && P.reputation) || {};
  const wanted = r.wanted || 0;
  const infamy = r.infamy || 0;
  const righteous = r.righteous || 0;

  if (wanted >= 100 || infamy >= 300) {
    return { id: 'wanted_high', label: 'Truy Nã Trọng Phạm', color: '#b71c1c', icon: '🚨', desc: 'Lính gác các thành đề phòng nghiêm ngặt, thương nhân tăng giá +25%.' };
  }
  if (wanted >= 40 || infamy >= 120) {
    return { id: 'wanted_low', label: 'Tai Tiếng Gian Thương', color: '#e65100', icon: '⚠️', desc: 'Dân chúng xì xào cảnh giác, NPC dễ mặc cả ép giá khi mua sạp.' };
  }
  if (righteous >= 200 || (r.alchemy || 0) >= 200 || (r.forging || 0) >= 200) {
    return { id: 'renowned', label: 'Danh Chấn Nhất Phương', color: '#1b873f', icon: '🌟', desc: 'Uy tín vang xa! Khách hàng tin tưởng & ít mặc cả hơn.' };
  }
  if ((r.merchant || 0) >= 100) {
    return { id: 'trusted_merchant', label: 'Thương Gia Uy Tín', color: '#0288d1', icon: '💎', desc: 'Được thương hội Thiên Thành ưu ái.' };
  }
  return { id: 'ordinary', label: 'Tu Sĩ Bình Thường', color: '#5d4037', icon: '📜', desc: 'Chưa có tai tiếng hay danh vọng nổi bật.' };
}
