// Hidden Quest Runtime & 10% One-Time Unique Rare Manual System
// Backed by WorldGlobalRegistry so each Hermit/Master NPC can bestow their Unique Rare Manual ONLY ONCE across all accounts.

import { HIDDEN_NPCS, HIDDEN_NPC_BY_NAME, HIDDEN_NPC_BY_ID } from '../config/hiddenQuests.js';
import { getGiftTag, makeMaterial, addItemToBag } from '../config/items.js';
import { worldGlobalRegistry } from '../services/worldGlobalRegistry.js';
import { getPersonalityRewardMultiplier } from './npcPersonality.js';
import { ensureRelationshipRecord } from './relationship.js';
import { adjustNpcSentiment } from './npcMemory.js';
import { getDetailedStats } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { grantSingleStoneReward } from './currencyStore.js';

export function ensureHiddenQuestState(P) {
  if (!P) return {};
  if (!P.hiddenQuests || typeof P.hiddenQuests !== 'object') P.hiddenQuests = {};
  if (!Array.isArray(P.uniqueManuals)) P.uniqueManuals = [];
  if (!Array.isArray(P.titles)) P.titles = [];
  return P.hiddenQuests;
}

export function getHiddenNpcByName(name) {
  return HIDDEN_NPC_BY_NAME[name] || null;
}

export function getHiddenQuestProgress(P, npcId) {
  const map = ensureHiddenQuestState(P);
  if (!map[npcId]) {
    map[npcId] = { status: 'available', progress: 0, completedAt: 0, manualRolled: false };
  }
  return map[npcId];
}

export function acceptHiddenQuest(G, npc) {
  if (!G || !G.P || !npc || !npc.quest) return { ok: false, error: 'NPC không có nhiệm vụ ẩn.' };
  const st = getHiddenQuestProgress(G.P, npc.id);
  if (st.status === 'completed') return { ok: false, error: 'Bạn đã hoàn thành nhiệm vụ ẩn này rồi.' };
  if (st.status === 'active') return { ok: true, alreadyActive: true, st };
  st.status = 'active';
  st.progress = 0;
  // Auto-check affinity trigger if already met
  if (npc.quest.trigger === 'affinity') {
    const rec = ensureRelationshipRecord(G.P, npc.nm);
    st.progress = rec.score || 0;
  }
  if (G.autoSave) G.autoSave();
  return { ok: true, st };
}

/**
 * Advance slay-type hidden quests whenever an enemy is killed in the matching region.
 */
export function notifyHiddenQuestEnemyKilled(G, enemy) {
  if (!G || !G.P || !enemy) return;
  const map = ensureHiddenQuestState(G.P);
  for (const npc of HIDDEN_NPCS) {
    const st = map[npc.id];
    if (!st || st.status !== 'active' || npc.quest.trigger !== 'slay') continue;
    const req = npc.quest.reqCount || 3;
    if (st.progress < req) {
      st.progress += 1;
      if (st.progress >= req && G.say) {
        G.say(`📜 Nhiệm vụ ẩn "${npc.quest.name}" đã đủ điều kiện! Quay lại gặp ${npc.nm} để nhận thưởng.`, 4.5);
      }
    }
  }
}

/**
 * Advance gift-type hidden quests when player gifts an item to the NPC.
 */
export function notifyHiddenQuestGiftGiven(G, npcName, item) {
  if (!G || !G.P || !item) return false;
  const npc = HIDDEN_NPC_BY_NAME[npcName];
  if (!npc || !npc.quest || npc.quest.trigger !== 'gift') return false;
  const st = getHiddenQuestProgress(G.P, npc.id);
  if (st.status === 'completed') return false;
  const tag = getGiftTag(item);
  if (tag === npc.quest.reqTag) {
    st.status = 'active';
    st.progress = 1;
    return true;
  }
  return false;
}

/**
 * Run a fast, authentic spar/duel with an NPC (scales with player stats & level).
 */
export function runNpcSparDuel(G, npc) {
  if (!G || !G.P || !npc) return { ok: false, error: 'Không thể tỉ thí.' };
  const P = G.P;
  const npcLv = npc.lv || 15;
  const st = getDetailedStats(P);
  const playerPower = st.atk.total * 2.2 + st.def.total * 1.4 + (P.lv || 1) * 14 + ((P.eq?.weapon?.enh || 0) * 18);
  const npcPower = npcLv * 16 + 45;
  const won = playerPower >= npcPower * 0.82;

  if (won) {
    adjustNpcSentiment(P, npc.nm, 35, 'spar_win', `Thắng tỉ thí giao hữu với ${npc.nm}`, G.worldClock, true);
    const st = getHiddenQuestProgress(P, npc.id);
    if (npc.quest && npc.quest.trigger === 'duel' && st.status !== 'completed') {
      st.status = 'active';
      st.progress = 1;
    }
    if (Array.isArray(G.FX)) G.FX.push({ k: 'r', x: P.x, y: P.y, r: 85, c: '#ffd54f', life: 0.65, m: 0.65 });
    audio.playLevelUp?.();
    if (G.autoSave) G.autoSave();
    return {
      ok: true,
      won: true,
      text: `⚔️ Bạn đã đánh bại ${npc.nm} (Lv ${npcLv}) trong trận tỉ thí! (+35 Hảo Cảm)`,
    };
  }
  const hpLoss = Math.min(Math.max(1, P.hp - 1), Math.round(P.mhp * 0.15));
  P.hp = Math.max(1, P.hp - hpLoss);
  audio.playHit?.();
  return {
    ok: true,
    won: false,
    text: `⚔️ Bạn chưa thắng được ${npc.nm} (Lv ${npcLv}, mất ${hpLoss} HP). Hãy cường hóa vũ khí hoặc đột phá thêm!`,
  };
}

/**
 * Solve riddle for riddle-type hidden quests.
 */
export function answerHiddenQuestRiddle(G, npc, optionIdx) {
  if (!G || !G.P || !npc || !npc.quest || npc.quest.trigger !== 'riddle') {
    return { ok: false, error: 'NPC không có câu đố.' };
  }
  const st = getHiddenQuestProgress(G.P, npc.id);
  if (st.status === 'completed') return { ok: false, error: 'Đã hoàn thành nhiệm vụ này.' };
  const correct = optionIdx === npc.quest.riddle.answerIdx;
  if (correct) {
    st.status = 'active';
    st.progress = 1;
    if (G.autoSave) G.autoSave();
    return { ok: true, correct: true, text: '✨ Chính xác! Bạn đã giải được câu đố, có thể nhận thưởng ngay!' };
  }
  return { ok: true, correct: false, text: 'Chưa đúng rồi đạo hữu, suy ngẫm lại nhé!' };
}

export function isHiddenQuestReadyToClaim(P, npc) {
  if (!P || !npc || !npc.quest) return false;
  const st = getHiddenQuestProgress(P, npc.id);
  if (st.status === 'completed') return false;
  if (npc.quest.trigger === 'affinity') {
    const rec = ensureRelationshipRecord(P, npc.nm);
    return (rec.score || 0) >= (npc.quest.reqAffinity || 100);
  }
  if (st.status !== 'active') return false;
  if (npc.quest.trigger === 'slay') return (st.progress || 0) >= (npc.quest.reqCount || 3);
  return (st.progress || 0) >= 1;
}

/**
 * 10% One-Time Unique Rare Manual Roll (permanently locked in WorldGlobalRegistry upon grant!).
 * - Base chance: 10% (0.10), slight bonus up to +3% at max affinity (max 13%).
 * - If NPC has ALREADY granted their unique manual to ANY account, ALWAYS returns already_claimed_globally.
 */
export function tryClaimNpcUniqueManual(G, npc, rngFn = Math.random) {
  if (!G || !G.P || !npc || !npc.uniqueManual) {
    return { granted: false, reason: 'no_unique_manual' };
  }
  if (worldGlobalRegistry.hasNpcGivenUniqueManual(npc.id)) {
    const rec = worldGlobalRegistry.getNpcUniqueManualRecord(npc.id);
    return {
      granted: false,
      reason: 'already_claimed_globally',
      holder: rec ? rec.recipientName : 'Cao Thủ Ẩn Danh',
      record: rec,
    };
  }
  const rel = ensureRelationshipRecord(G.P, npc.nm);
  const affinityBonus = (rel.score || 0) >= 900 ? 0.03 : (rel.score || 0) >= 600 ? 0.015 : 0;
  const chance = 0.10 + affinityBonus;
  const roll = rngFn();
  if (roll >= chance) {
    return { granted: false, reason: 'missed_roll', chance, roll };
  }

  const accountId = (G.user && G.user.id) || 'guest_offline';
  const playerName = (G.P && G.P.name) || 'Tu Sĩ';
  const claim = worldGlobalRegistry.claimNpcUniqueManual(
    npc.id,
    npc.uniqueManual.id,
    accountId,
    playerName,
    npc.uniqueManual.name,
  );
  if (!claim.ok) {
    return { granted: false, reason: 'already_claimed_globally', record: claim.record };
  }

  ensureHiddenQuestState(G.P);
  if (!G.P.uniqueManuals.some((m) => m.id === npc.uniqueManual.id)) {
    G.P.uniqueManuals.push({ ...npc.uniqueManual, fromNpc: npc.nm, claimedAt: Date.now() });
  }
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 120, c: '#ffd740', life: 0.9, m: 0.9 });
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 44, txt: `🌟 ĐỘC QUYỀN: ${npc.uniqueManual.name}!`, c: '#ffd740', life: 2.0, m: 2.0 });
  }
  if (G.say) {
    G.say(`🌟 THIÊN CƠ ĐỘC NHẤT! ${npc.nm} đã truyền thụ Công Pháp Hiếm Duy Nhất [${npc.uniqueManual.name}] cho bạn (Khóa vĩnh viễn toàn đại lục)!`, 6.5);
  }
  audio.playLevelUp?.();
  return { granted: true, manual: npc.uniqueManual, record: claim.record, chance };
}

/**
 * Complete Hidden Quest: grants unique quest rewards (scaled by NPC personality),
 * and runs the 10% one-time Unique Rare Manual roll if this NPC is a Hermit/Master.
 */
export function completeHiddenQuest(G, npc, rngFn = Math.random) {
  if (!G || !G.P || !npc || !npc.quest) return { ok: false, error: 'Nhiệm vụ không hợp lệ.' };
  const P = G.P;
  const st = getHiddenQuestProgress(P, npc.id);
  if (st.status === 'completed') return { ok: false, error: 'Bạn đã hoàn thành nhiệm vụ ẩn này rồi.' };
  if (!isHiddenQuestReadyToClaim(P, npc)) {
    return { ok: false, error: `Chưa đủ điều kiện: ${npc.quest.reqDesc}` };
  }

  st.status = 'completed';
  st.completedAt = Date.now();
  const mult = getPersonalityRewardMultiplier(npc);
  const rew = npc.quest.reward || {};
  // Strictly single-denomination balanced side/hidden quest reward:
  // Normal hidden quests: 10–20 Linh Thạch Hạ Phẩm; High-tier Hermit/Celestial quests (lv >= 60): 5 Linh Thạch Thượng Phẩm!
  const isMajorHidden = (Number(npc.lv) || 1) >= 60 && Boolean(npc.uniqueManual);
  const rewardSpec = isMajorHidden
    ? { currency: 'thuong_pham', amount: 5 }
    : { currency: 'ha_pham', amount: Math.max(10, Math.min(20, Math.round(14 * mult))) };
  const granted = grantSingleStoneReward(P, rewardSpec, `hidden_quest_${npc.id}`);
  const gold = granted.totalHaPham;
  const xp = Math.round((rew.xp || 300) * mult);

  if (G.gainXP) G.gainXP(xp);
  else P.xp = (P.xp || 0) + xp;

  let itemAdded = null;
  if (rew.itemKind) {
    const it = makeMaterial(rew.itemKind, rew.itemQty || 1);
    if (addItemToBag(P, it)) itemAdded = `${rew.itemQty || 1}× ${it.n}`;
  }
  if (rew.title && !P.titles.includes(rew.title)) {
    P.titles.push(rew.title);
  }

  // Affinity boost on completion (logged into NPC Memory & Social Graph!)
  adjustNpcSentiment(P, npc.nm, 50, 'hidden_quest_done', `Hoàn thành nhiệm vụ ẩn [${npc.quest.name}]`, G.worldClock, true);

  // Attempt 10% Unique Rare Manual grant (permanently locked in WorldGlobalRegistry if won!)
  const manualResult = npc.uniqueManual ? tryClaimNpcUniqueManual(G, npc, rngFn) : { granted: false, reason: 'no_unique_manual' };
  st.manualRolled = true;

  audio.playPickup?.();
  if (G.autoSave) G.autoSave();

  return {
    ok: true,
    questName: npc.quest.name,
    gold,
    xp,
    title: rew.title || null,
    itemAdded,
    manualResult,
  };
}
