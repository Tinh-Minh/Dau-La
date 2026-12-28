import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { addCanonicalGold, formatSpiritStones, formatPriceOrReward, grantSingleStoneReward } from './currencyStore.js';
import {
  ensureDailyAndBountyState,
  acceptBountyQuest,
  claimBountyQuestReward,
  claimDailyQuestReward,
  claimAchievementReward,
  recordDailyActivity,
  BOUNTY_BY_ID,
  DAILY_BY_ID,
  SECT_AND_ACHIEVEMENTS,
} from './dailyAndBountySystem.js';
import { getResetCountdownLabel, mountLiveResetCountdown } from './dailyResetClock.js';
import { escapeHtml } from '../core/sanitize.js';
import { rollNpcQuestReward } from '../config/manuals300.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { grantRandomWorldManualDrop } from './manualDropPool.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { SECT_OVERWORLD_GATE, SECT_LOCS, enterSectMap, interactSectMap, openSectModal } from './sectSystem.js';
import { openNpcInteractionModal, getNpcShopDiscount } from './relationship.js';
import { HOMESTEAD_OVERWORLD_GATE, HS_LOCS, enterHomestead, interactHomestead, openHomesteadManageModal, openLivestockModal } from './homestead.js';
import { tryInteractDungeon100 } from './dungeonEngine.js';
import { openSeedShopUI } from './farming.js';
import { findNearestGatherNode, gatherFromNode, openCookingUI, openCaravanUI, openRodShopUI, rollLifeSkillRareDrops } from './lifeSkills.js';
import { MAIN_QUESTS, SIDE_QUESTS } from '../config/quests.js';
import { NPCS, PORTALS, LINH_MACH, TRIBULATION_GROUND, REGIONS, HD, TN, RUMORS, THUNDER_PILLARS, ASCENSION_ALTAR } from '../config/worldData.js';
import { isPortalClosed, getPortalCoords, getPortalRemainingSec } from './portalManager.js';
import { getVisibleRemotePlayers } from '../services/realtimeMultiplayer.js';
import { openRemotePlayerMenu } from './playerInteractionUI.js';
import { makeItem, makeMaterial, makeConsumable, addItemToBag } from '../config/items.js';
import { spawnHacDaoPhu } from '../entities/enemy.js';
import { findNearestNPC } from '../entities/npc.js';
import { findNearestRing } from '../entities/spiritRing.js';
import { startRingAbsorption } from './cultivation.js';
import { findNearestTeleportArray, openTeleportModal } from './teleport.js';
import { CELESTIAL_DEITIES, CELESTIAL_RETURN_PORTAL, interactCelestialRealm, exitCelestialRealm, openAscensionModal } from './celestialRealm.js';
import { audio } from '../core/audio.js';

export function checkQuestProgress(G, type) {
  if (type === 'vein') recordDailyActivity(G, 'meditate', 1);
  else if (type === 'herb') recordDailyActivity(G, 'gather', 1);
  else if (type === 'chest') recordDailyActivity(G, 'dungeon_chest', 1);
  else if (type === 'ring_abs') recordDailyActivity(G, 'absorb_ring', 1);

  const q = MAIN_QUESTS[G.qi];
  if (!G.done && q && G.qs === 1 && q.t === type) {
    if (type === 'lv') {
      if (G.P.lv >= q.k) markQuestReady(G);
    } else if (++G.pr >= q.k) {
      markQuestReady(G);
    }
  }

  for (const sqState of G.sideActive) {
    if (sqState.done) continue;
    const def = SIDE_QUESTS.find((s) => s.id === sqState.id);
    if (def && def.t === type) {
      sqState.pr = Math.min(def.k, sqState.pr + 1);
      if (sqState.pr >= def.k) {
        sqState.done = true;
        G.say(`Nhiệm vụ phụ "${def.name}" hoàn thành! Về gặp Tiên Nhân Hộ Pháp để nhận thưởng.`, 4.5);
        audio.playPickup();
      }
    }
  }
}

export function markQuestReady(G) {
  G.qs = 2;
  const q = MAIN_QUESTS[G.qi];
  const giverName = q ? NPCS[q.g].nm : 'Mộc Lão';
  G.say(`Nhiệm vụ hoàn thành! Hãy quay về gặp ${giverName}.`, 5);
  G.autoSave();
}

export function getQuestObjective(G) {
  if (G.inCelestialRealm) return null;
  if (G.dungeon) {
    if (G.dungeon.nextFloorGate?.open) return G.dungeon.nextFloorGate;
    if (G.dungeon.finalExitGate?.open) return G.dungeon.finalExitGate;
    return G.dungeon.bossRoom ? { x: G.dungeon.bossRoom.cx, y: G.dungeon.bossRoom.cy } : (G.dungeon.exit || null);
  }
  if (G.done) return null;
  const q = MAIN_QUESTS[G.qi];
  if (!q) return null;
  if (G.qs !== 1) return NPCS[q.g];

  if (q.t === 'boss_como') return PORTALS[0];
  if (q.t === 'hall_guard' || q.t === 'boss_huyen_minh') return PORTALS[1];
  if (q.t === 'vein') return LINH_MACH;
  if (q.t === 'lv') return null; // Tribulation can trigger anywhere outside safe cities

  let best = null;
  let bd = 1e9;
  const list = q.t === 'herb'
    ? G.H.filter((h) => h.t <= 0)
    : G.E.filter((e) => {
        if (q.t === 'wolf') return e.t === 'wolf';
        if (q.t === 'boss') return e.boss && !e.bossId;
        if (q.t === 'rival') return e.t === 'rival';
        if (q.t === 'sat_kill') return e.inSat || e.t === 'rival';
        if (q.t === 'hd' || q.t === 'duel') return e.t === 'hd';
        return false;
      });
  for (const c of list) {
    const d = Math.hypot(c.x - G.P.x, c.y - G.P.y);
    if (d < bd) { bd = d; best = c; }
  }
  return best || { x: REGIONS[1].x + 1200, y: REGIONS[1].y + 1000 };
}

export function interact(G) {
  if (!G.P || G.pause) return;
  if (G.D) { G.advanceDialog(); return; }

  // 0. Private Sect Map interactions
  if (G.inSect) {
    if (!interactSectMap(G)) G.say('Lại gần Đại Điện, Tàng Kinh Các, Dược Viên hoặc Cổng Sơn Môn rồi bấm E.', 2.5);
    return;
  }

  // 0a. Private Homestead interactions
  if (G.inHomestead) {
    if (!interactHomestead(G)) {
      G.say('Lại gần ô đất, Nhà Chính, Bếp, Chuồng Linh Thú, Ao Cá hoặc Cổng Ra rồi bấm E.', 2.5);
    }
    return;
  }

  // 0. Thánh Thiên Giới interactions
  if (G.inCelestialRealm) {
    if (!interactCelestialRealm(G)) {
      G.say('Lại gần 6 Vị Thần Tiên hoặc Cổng Giáng Giới rồi bấm E để tương tác.', 2.5);
    }
    return;
  }

  // 1. Dungeon Chests, Manual Next-Floor Gate, Return-to-Previous-Floor Gate & Final Exit Gate
  if (G.dungeon) {
    if (tryInteractDungeon100(G)) return;
    if (G.dungeon.exit && Math.hypot(G.P.x - G.dungeon.exit.x, G.P.y - G.dungeon.exit.y) < 76) {
      G.exitDungeon();
      return;
    }
  } else {
    // 1a. Sect Overworld Mountain Gate
    if (Math.hypot(G.P.x - SECT_OVERWORLD_GATE.x, G.P.y - SECT_OVERWORLD_GATE.y) < SECT_OVERWORLD_GATE.r) {
      enterSectMap(G);
      return;
    }
    // 1b. Homestead Overworld Gate
    if (Math.hypot(G.P.x - HOMESTEAD_OVERWORLD_GATE.x, G.P.y - HOMESTEAD_OVERWORLD_GATE.y) < HOMESTEAD_OVERWORLD_GATE.r) {
      enterHomestead(G);
      return;
    }

    // 1c. Overworld dungeon portals (prioritized BEFORE gather nodes, generous 120px radius!)
    for (const p of PORTALS) {
      if (isPortalClosed(G, p.id)) continue;
      const pos = getPortalCoords(G, p);
      if (Math.hypot(G.P.x - pos.x, G.P.y - pos.y) < 120) {
        if (p.requiresPillars && (G.thunderPillarsLit || []).length < 3) {
          G.say(`⚡ Lôi Đế Cổ Điện đang bị phong ấn! Hãy kích hoạt đủ 3 Trụ Lôi Cổ xung quanh (${(G.thunderPillarsLit || []).length}/3).`, 4.5);
          return;
        }
        G.enterDungeon(p.id);
        return;
      }
    }

    const gNode = findNearestGatherNode(G.P, 84);
    if (gNode) {
      const gRes = gatherFromNode(G.P, gNode);
      if (gRes.ok) {
        rollLifeSkillRareDrops(G, gNode.kind === 'ore' ? 'Khai Khoáng' : 'Đốn Củi');
        G.FX.push({ k: 't', x: gNode.x, y: gNode.y - 24, txt: `+${gRes.qty} ${gRes.item.n}`, c: '#ffd54f', life: 1.0, m: 1.0 });
        G.say(`${gNode.kind === 'ore' ? '⛏️ Khai thác' : '🪓 Đốn củi'}: +${gRes.qty}× ${gRes.item.n}!${gRes.leveledUp ? ` (⬆ Nghề Thu Thập Cấp ${gRes.lv}!)` : ''}`, 2.8);
        G.autoSave();
      } else {
        G.say(gRes.error, 2.2);
      }
      return;
    }

    // 2. Teleportation Array inside any of the 10 cities
    const tpRegion = findNearestTeleportArray(G.P);
    if (tpRegion) {
      openTeleportModal(G);
      return;
    }

    // 2b. Phi Thăng Đài in Thần Vực Hỗn Nguyên
    if (Math.hypot(G.P.x - ASCENSION_ALTAR.x, G.P.y - ASCENSION_ALTAR.y) < ASCENSION_ALTAR.r + 36) {
      openAscensionModal(G);
      return;
    }

    // 2c. 3 Ancient Thunder Pillars in Lôi Vực
    if (!Array.isArray(G.thunderPillarsLit)) G.thunderPillarsLit = [];
    for (const pil of THUNDER_PILLARS) {
      if (Math.hypot(G.P.x - pil.x, G.P.y - pil.y) < 76) {
        if (!G.thunderPillarsLit.includes(pil.id)) {
          G.thunderPillarsLit.push(pil.id);
          G.FX.push({ k: 'r', x: pil.x, y: pil.y, r: 95, c: '#7c4dff', life: 0.7, m: 0.7 });
          audio.playSkill();
          const cnt = G.thunderPillarsLit.length;
          G.say(cnt >= 3
            ? '⚡ Đã kích hoạt đủ 3 Trụ Lôi Cổ! Cổng Phó Bản Ẩn "Lôi Đế Cổ Điện" đã mở khóa!'
            : `⚡ Đã kích hoạt ${pil.name} (${cnt}/3). Kích hoạt đủ 3 trụ để mở Lôi Đế Cổ Điện!`, 4.5);
          G.autoSave();
        } else {
          G.say(`${pil.name} đã sáng rực (${G.thunderPillarsLit.length}/3 Trụ Lôi Cổ).`, 2.5);
        }
        return;
      }
    }

    // 3. Portals already checked with higher priority above
  }

  // 4. Nearest Spirit Ring drop -> Absorb!
  const ring = findNearestRing(G.P, G.groundRings, 75);
  if (ring) {
    startRingAbsorption(G, ring);
    return;
  }

  if (G.dungeon) {
    G.say('Không có gì để tương tác ở gần.', 2);
    return;
  }

  // 5. Main quest giver
  const q = MAIN_QUESTS[G.qi];
  const giver = !G.done && q ? NPCS[q.g] : NPCS[0];
  if (Math.hypot(G.P.x - giver.x, G.P.y - giver.y) < 95) {
    if (G.done) {
      openNpcInteractionModal(G, giver, null, '');
      return;
    }
    if (G.qs === 0) {
      const lines = typeof q.a === 'function' ? q.a(G) : q.a;
      G.startDialog(lines, () => {
        G.qs = 1;
        G.pr = 0;
        if (q.ch) G.say(q.ch, 4.5);
        if (q.t === 'hd' || q.t === 'duel') {
          G.E = G.E.filter((e) => e.t !== 'hd');
          G.E.push(spawnHacDaoPhu(G.P, q.t === 'duel'));
          G.hdn++;
        }
        if (q.t === 'lv' && G.P.lv >= q.k) markQuestReady(G);
        G.autoSave();
      });
      return;
    }
    if (G.qs === 2) {
      const lines = typeof q.r === 'function' ? q.r(G) : q.r;
      G.startDialog(lines, () => {
        G.gainXP(90);
        if (q.rewardGold) addCanonicalGold(G.P, q.rewardGold, 'quest_main_reward');
        if (q.rewardPot) G.P.pot += q.rewardPot;
        if (q.unlockCompTN && !G.compTNUnlocked) {
          G.compTNUnlocked = true;
          G.syncCompanions();
        }
        if (q.unlockCompHD && G.spared && !G.compHDUnlocked) {
          G.compHDUnlocked = true;
          G.syncCompanions();
        }
        G.qi++;
        G.qs = 0;
        G.pr = 0;
        if (G.qi >= MAIN_QUESTS.length) G.done = 1;
        if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('quest_complete');
        else G.autoSave();
      });
      return;
    }
    openNpcInteractionModal(G, giver, () => G.say(`${giver.nm}: ${q.n} (${q.t === 'lv' ? G.P.lv : G.pr}/${q.k}).`, 3.5), `Nhiệm vụ (${q.t === 'lv' ? G.P.lv : G.pr}/${q.k})`);
    return;
  }

  // 6. All Named NPCs (Deep Talk, Gifting & Affinity + Functional Actions)
  const near = findNearestNPC(G.P, 95);
  if (near) {
    const iv = near.npc;
    const disc = getNpcShopDiscount(G.P, iv.nm);
    let act = null;
    let lbl = '';
    if (iv.board) { act = () => openBountyBoard(G); lbl = 'Bảng Treo Thưởng'; }
    else if (iv.ascension) { act = () => openAscensionModal(G); lbl = 'Cổng Phi Thăng'; }
    else if (iv.arena) { act = () => G.openArena(); lbl = 'Lôi Đài & Đặt Cược'; }
    else if (iv.tradeBroker) { act = () => G.openMarket(); lbl = 'Chợ & Giao Dịch'; }
    else if (iv.landOfficial) { act = () => openHomesteadManageModal(G, disc); lbl = 'Mua Đất & Xây Nhà'; }
    else if (iv.seedShop) { act = () => openSeedShopUI(G, disc); lbl = 'Cửa Hàng Hạt Giống'; }
    else if (iv.innChef) { act = () => openCookingUI(G, true); lbl = 'Nấu Ăn & Bán Món'; }
    else if (iv.caravan) { act = () => openCaravanUI(G); lbl = 'Thương Hội Chạy Hàng'; }
  else if (iv.rodMerchant) { act = () => openRodShopUI(G, disc); lbl = 'Cửa Hàng Cần Câu'; }
    else if (iv.sh === 'forge') { act = () => G.openForge(); lbl = 'Lò Rèn Cường Hóa'; }
    else if (iv.sh === 'alchemy') { act = () => G.openAlchemy(); lbl = 'Lò Luyện Đan'; }
    else if (iv.sh) { act = () => G.openShop(iv.sh); lbl = 'Cửa Hàng'; }
    openNpcInteractionModal(G, iv, act, lbl);
    return;
  }

  // 7. Wandering NPC rumors
  const w = G.E.find((e) => ((e.t === 'npc' && !e.hostile) || e.t === 'guard') && Math.hypot(e.x - G.P.x, e.y - G.P.y) < 82);
  if (w) {
    G.say(`${w.nm}: ${w.t === 'guard' ? 'Thiên Thành cấm động thủ! Hộ Thành Đại Trận bảo vệ cư dân.' : RUMORS[(Math.random() * RUMORS.length) | 0]}`, 5);
    return;
  }
  G.say('Không có ai, Truyền Tống Trận, Cổng Phó Bản hoặc Hồn Hoàn ở gần.', 2);
}

export function triggerDuelChoice(G, e) {
  G.startDialog([
    [HD, 'Dừng... Ta thua rồi. Đao của ta đã chém sai người từ mười năm trước.'],
    [HD, 'Huyền Minh Tử ra lệnh diệt Thanh Vân, rồi diệt luôn gia đình ta để bịt miệng. Ta chỉ là con dao của hắn.'],
    [TN, 'Chính ngươi đã giết cha ta!'],
    [HD, 'Phải. Muốn trả thù thì cứ làm đi.'],
  ], () => {
    openPage(G, {
      id: 'story_duel_choice',
      icon: '⚔️',
      title: 'Số Phận Của Hắc Đao Phủ',
      subtitle: 'Tiểu Nguyệt nhìn bạn chờ đợi — Quyết định ảnh hưởng đồng đội & kết thúc Phần 2',
      theme: 'ink',
      bodyHtml: `
        <div class="ui-grid-2-eq" style="max-width:860px;margin:0 auto">
          <section class="ui-panel" style="border-color:rgba(105,240,174,0.45)">
            <div class="ui-panel-title">🕊️ Tha Mạng — Song Đao Hộ Đạo</div>
            <div style="font-size:13px;color:#524331;line-height:1.55;margin-bottom:14px">
              Tha cho Hắc Đao Phủ một con đường chuộc tội. Hắn sẽ gia nhập làm <b>đồng đội sát thủ</b> ở Chương 9 và mở khóa kết thúc <b>"Song Đao Hộ Đạo"</b>.
            </div>
            <button type="button" data-s="1" class="ui-btn ui-btn-jade" style="width:100%;max-width:none">✓ Chọn Tha Mạng</button>
          </section>
          <section class="ui-panel" style="border-color:rgba(239,83,80,0.5)">
            <div class="ui-panel-title">🗡️ Kết Liễu — Độc Hành Phá Thiên</div>
            <div style="font-size:13px;color:#524331;line-height:1.55;margin-bottom:14px">
              Trả mối thù Thanh Vân năm xưa. Nhận ngay di vật <b>"Hắc Đao Chi Hồn" (+14 Công vĩnh viễn)</b> và mở khóa kết thúc <b>"Độc Hành Phá Thiên"</b>.
            </div>
            <button type="button" data-s="0" class="ui-btn ui-btn-danger" style="width:100%;max-width:none">⚔️ Chọn Kết Liễu</button>
          </section>
        </div>
      `,
      footerLeftHtml: `<span class="ui-hk-hint">Lựa chọn này không thể hoàn tác</span>`,
      onMount: (pageEl) => {
        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button[data-s]');
          if (!b) return;
          audio.playUI();
          G.spared = +b.dataset.s;
          closeAllPages(G);
          if (G.spared) {
            e.flee = 3;
          } else {
            e.dead = 1;
            G.hdDead = 1;
            G.P.relicHD = true;
            G.recalc();
            G.say('Nhận di vật Hắc Đao Chi Hồn (+14 Công vĩnh viễn)!', 4.5);
          }
          checkQuestProgress(G, 'duel');
          G.autoSave();
        };
      },
    });
  });
}

export function openBountyBoard(G) {
  openQuestLogModal(G, 'bounty');
}

let _questCountdownStop = null;
function stopQuestCountdown() {
  if (typeof _questCountdownStop === 'function') {
    try { _questCountdownStop(); } catch { /* ignore */ }
    _questCountdownStop = null;
  }
}

export function openQuestLogModal(G, initialTab = 'bounty') {
  if (!G || !G.P || G.D) return;
  const activeTab = ['bounty', 'daily', 'main', 'achievements'].includes(initialTab) ? initialTab : 'bounty';
  const { bountyState, dailyState, dayKey } = ensureDailyAndBountyState(G);
  const P = G.P;

  const tabs = [
    { id: 'bounty', icon: '📜', label: 'Treo Thưởng' },
    { id: 'daily', icon: '☀️', label: 'Hằng Ngày' },
    { id: 'main', icon: '📖', label: 'Chính & Phụ Tuyến' },
    { id: 'achievements', icon: '🏆', label: 'Sơn Môn & Thành Tựu' },
  ];

  let bodyHtml = '';
  if (activeTab === 'bounty') {
    const items = bountyState ? bountyState.items : [];
    const claimedCnt = items.filter((x) => x.status === 'claimed').length;
    const starColor = (s) => (s >= 5 ? '#A31616' : s === 4 ? '#6A1E9C' : s === 3 ? '#104B8C' : s === 2 ? '#146630' : '#553E24');
    const cardsHtml = items.map((entry) => {
      const def = BOUNTY_BY_ID[entry.id];
      if (!def) return '';
      const starsStr = '★'.repeat(def.stars);
      const col = starColor(def.stars);
      const rewTxt = formatPriceOrReward(def.reward);
      const isClaimed = entry.status === 'claimed';
      const isReady = entry.status === 'ready' || (entry.status === 'active' && entry.progress >= def.target.count);
      const isActive = entry.status === 'active';
      const btnHtml = isClaimed
        ? '<span style="font-size:11.5px;color:#146630;font-weight:800">✓ Đã Hoàn Thành (1/1)</span>'
        : isReady
          ? `<button type="button" data-bq-claim="${escapeHtml(def.id)}" class="ui-btn ui-btn-xs ui-btn-gold">Nhận Thưởng</button>`
          : isActive
            ? `<span style="font-size:11.5px;color:#104B8C;font-weight:800">Đang làm (${entry.progress}/${def.target.count})</span>`
            : `<button type="button" data-bq-acc="${escapeHtml(def.id)}" class="ui-btn ui-btn-xs ui-btn-jade">+ Nhận Hợp Đồng</button>`;
      return `<div class="ui-city-item" style="border-left:4px solid ${col};opacity:${isClaimed ? '0.68' : '1'}">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:${col}">[${starsStr}] ${escapeHtml(def.title)}</div>
          <div class="ui-city-sub">${escapeHtml(def.desc)} · Thưởng: <b style="color:#875000">${rewTxt}</b> · +${def.xp} Tu Vi</div>
        </div>
        <div style="flex-shrink:0">${btnHtml}</div>
      </div>`;
    }).join('');

    bodyHtml = `
      <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
        <div class="ui-panel-title">
          <span>📜 Nhiệm Vụ Treo Thưởng Cá Nhân (${claimedCnt}/5 · Ngày ${dayKey})</span>
          <span data-reset-countdown="1" style="font-size:12px;font-weight:800;color:#875000;font-variant-numeric:tabular-nums">${getResetCountdownLabel()}</span>
        </div>
        <div style="font-size:12px;color:#553E24">Bảng riêng từng nhân vật rút từ bể 50 hợp đồng săn quái (1★ → 5★, không ai tranh ai). Mỗi hợp đồng làm đúng 1 lần, tự làm mới đúng <b>00:00:00</b>.</div>
        <div class="ui-scroll" data-scroll-key="quest_bounty_list" style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">${cardsHtml}</div>
      </section>
    `;
  } else if (activeTab === 'daily') {
    const items = dailyState ? dailyState.items : [];
    const claimedCnt = items.filter((x) => x.status === 'claimed').length;
    const cardsHtml = items.map((entry) => {
      const def = DAILY_BY_ID[entry.id];
      if (!def) return '';
      const rewTxt = formatPriceOrReward(def.reward);
      const isClaimed = entry.status === 'claimed';
      const isReady = entry.status === 'ready' || entry.progress >= def.count;
      const btnHtml = isClaimed
        ? '<span style="font-size:11.5px;color:#146630;font-weight:800">✓ Đã Nhận</span>'
        : isReady
          ? `<button type="button" data-dq-claim="${escapeHtml(def.id)}" class="ui-btn ui-btn-xs ui-btn-gold">Nhận Thưởng</button>`
          : `<span style="font-size:11.5px;color:#104B8C;font-weight:800">Tiến độ: ${entry.progress}/${def.count}</span>`;
      return `<div class="ui-city-item" style="border-left:4px solid ${isClaimed ? '#146630' : isReady ? '#B47717' : '#104B8C'};opacity:${isClaimed ? '0.68' : '1'}">
        <div class="ui-city-info">
          <div class="ui-city-name">☀️ ${escapeHtml(def.title)}</div>
          <div class="ui-city-sub">${escapeHtml(def.desc)} · Thưởng: <b style="color:#875000">${rewTxt}</b> · +${def.xp} Tu Vi</div>
        </div>
        <div style="flex-shrink:0">${btnHtml}</div>
      </div>`;
    }).join('');

    bodyHtml = `
      <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
        <div class="ui-panel-title">
          <span>☀️ Nhiệm Vụ Hằng Ngày (${claimedCnt}/4 · Ngày ${dayKey})</span>
          <span data-reset-countdown="1" style="font-size:12px;font-weight:800;color:#875000;font-variant-numeric:tabular-nums">${getResetCountdownLabel()}</span>
        </div>
        <div style="font-size:12px;color:#553E24">Hoạt động sinh hoạt &amp; tu luyện mỗi ngày (không trùng hợp đồng săn quái Treo Thưởng). Reset cứng đúng <b>00:00:00</b> bất kể đã làm hay chưa.</div>
        <div class="ui-scroll" data-scroll-key="quest_daily_list" style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">${cardsHtml}</div>
      </section>
    `;
  } else if (activeTab === 'main') {
    const q = MAIN_QUESTS[G.qi];
    const mainRewardTxt = q && q.reward ? ` · Thưởng: <b>${formatPriceOrReward(q.reward)}</b>` : '';
    const mainHtml = (!G.done && q)
      ? `<div class="ui-city-item" style="border-left:4px solid #B47717;flex-direction:column;align-items:flex-start;gap:4px">
          <div class="ui-city-name" style="color:#875000">📖 Chính Tuyến · ${escapeHtml(q.n)}</div>
          <div class="ui-city-sub">${G.qs === 0 ? 'Chưa nhận — hãy gặp NPC cốt truyện' : G.qs === 1 ? `Đang làm (${q.t === 'lv' ? G.P.lv : G.pr}/${q.k})` : '✓ Hoàn thành — hãy quay về trả nhiệm vụ'}${mainRewardTxt}</div>
        </div>`
      : `<div class="ui-city-item" style="border-left:4px solid #146630"><div class="ui-city-name" style="color:#146630">✓ Đã hoàn thành toàn bộ cốt truyện Chính Tuyến!</div></div>`;

    const sideHtml = SIDE_QUESTS.map((sq) => {
      const act = (G.sideActive || []).find((a) => a.id === sq.id);
      const done = (G.sideDone || []).includes(sq.id);
      const rewTxt = formatPriceOrReward(sq.reward || sq.gold);
      const actionBtn = done
        ? '<span style="font-size:11.5px;color:#146630;font-weight:800">✓ Đã xong</span>'
        : act && act.done
          ? `<button type="button" data-sq-claim="${escapeHtml(sq.id)}" class="ui-btn ui-btn-xs ui-btn-gold">Trả Nhiệm Vụ</button>`
          : act
            ? `<span style="font-size:11.5px;color:#104B8C;font-weight:800">${act.pr}/${sq.k}</span>`
            : `<button type="button" data-sq-acc="${escapeHtml(sq.id)}" class="ui-btn ui-btn-xs ui-btn-jade">+ Nhận</button>`;
      return `<div class="ui-city-item" style="border-left:3px solid ${done ? '#146630' : '#C59A46'};opacity:${done ? '0.7' : '1'}">
        <div class="ui-city-info">
          <div class="ui-city-name">${escapeHtml(sq.name)}</div>
          <div class="ui-city-sub">${escapeHtml(sq.desc)} · Thưởng: <b style="color:#875000">${rewTxt}</b></div>
        </div>
        <div style="flex-shrink:0">${actionBtn}</div>
      </div>`;
    }).join('');

    const clearedMap = G.hiddenDungeonsCleared || {};
    const hiddenCleared = Object.keys(clearedMap).length;
    const pillars = (G.thunderPillarsLit || []).length;

    bodyHtml = `
      <div class="ui-grid-2-eq" style="height:100%">
        <section class="ui-panel mob-no-scroll" style="display:flex;flex-direction:column;gap:8px">
          <div class="ui-panel-title">🌟 Chính Tuyến &amp; Mốc Cốt Truyện</div>
          ${mainHtml}
          <div class="ui-city-item" style="border-left:3px solid #6A1E9C;flex-direction:column;align-items:flex-start;gap:2px">
            <div class="ui-city-name" style="color:#6A1E9C">🗝️ Phó Bản Ẩn: ${hiddenCleared} / 8</div>
            <div class="ui-city-sub">Hoàn thành mốc cốt truyện lớn thưởng từ 5 đến 10 Linh Thạch Thượng Phẩm.</div>
          </div>
          <div class="ui-city-item" style="border-left:3px solid #104B8C;flex-direction:column;align-items:flex-start;gap:2px">
            <div class="ui-city-name" style="color:#104B8C">⚡ Trụ Lôi Lôi Vực: ${pillars} / 3</div>
            <div class="ui-city-sub">Kích hoạt đủ 3 Trụ Lôi tại Lôi Vực để mở khóa Lôi Đế Cổ Điện.</div>
          </div>
        </section>
        <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
          <div class="ui-panel-title">📌 Nhiệm Vụ Phụ Tuyến (${(G.sideDone || []).length}/${SIDE_QUESTS.length})</div>
          <div class="ui-scroll" data-scroll-key="quest_side_list" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">${sideHtml}</div>
        </section>
      </div>
    `;
  } else {
    const claimed = P.claimedAchievements || [];
    const easyList = SECT_AND_ACHIEVEMENTS.filter((a) => a.difficulty === 'easy');
    const hardList = SECT_AND_ACHIEVEMENTS.filter((a) => a.difficulty === 'hard');
    const renderAch = (a) => {
      const isDone = claimed.includes(a.id);
      const canClaim = !isDone && a.check(G);
      const rewTxt = formatPriceOrReward(a.reward);
      return `<div class="ui-city-item" style="border-left:4px solid ${a.difficulty === 'hard' ? '#A31616' : '#146630'};opacity:${isDone ? '0.68' : '1'}">
        <div class="ui-city-info">
          <div class="ui-city-name">${a.group === 'sect' ? '🏯' : '🏆'} ${escapeHtml(a.title)}</div>
          <div class="ui-city-sub">${escapeHtml(a.desc)} · Thưởng: <b style="color:#875000">${rewTxt}</b></div>
        </div>
        <div style="flex-shrink:0">
          ${isDone
            ? '<span style="font-size:11.5px;color:#146630;font-weight:800">✓ Đã Nhận</span>'
            : canClaim
              ? `<button type="button" data-ach-claim="${escapeHtml(a.id)}" class="ui-btn ui-btn-xs ui-btn-gold">Nhận Thưởng</button>`
              : '<span style="font-size:11px;color:#553E24">Chưa đạt</span>'}
        </div>
      </div>`;
    };

    bodyHtml = `
      <div class="ui-grid-2-eq" style="height:100%">
        <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
          <div class="ui-panel-title">🌱 Mốc Dễ — Sơn Môn &amp; Thành Tựu (10–20 Linh Thạch Hạ Phẩm)</div>
          <div class="ui-scroll" data-scroll-key="quest_ach_easy" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">${easyList.map(renderAch).join('')}</div>
        </section>
        <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
          <div class="ui-panel-title">👑 Mốc Khó — Đỉnh Cao Tu Luyện (5–10 Linh Thạch Thượng Phẩm)</div>
          <div class="ui-scroll" data-scroll-key="quest_ach_hard" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">${hardList.map(renderAch).join('')}</div>
        </section>
      </div>
    `;
  }

  const subTabsBarHtml = `<div class="ui-subtabs" style="margin-bottom:8px;flex-wrap:wrap">
    ${tabs.map((t) => `<button type="button" class="ui-subtab ${t.id === activeTab ? 'active' : ''}" data-qlog-tab="${t.id}">${t.icon} ${t.label}</button>`).join('')}
  </div>`;

  stopQuestCountdown();
  openPage(G, {
    id: 'story_quest_log',
    icon: '📜',
    title: 'Nhật Ký Nhiệm Vụ & Treo Thưởng',
    mobileTitle: 'Nhiệm Vụ',
    subtitle: `Đơn mệnh giá chuẩn · Treo Thưởng (5/ngày) · Hằng Ngày (4/ngày) · Reset 00:00:00`,
    theme: 'ink',
    tabs: [],
    activeTab: '',
    onClose: () => {
      stopQuestCountdown();
    },
    bodyHtml: `<div style="display:flex;flex-direction:column;height:100%;min-height:0">${subTabsBarHtml}<div style="flex:1;min-height:0;overflow:hidden">${bodyHtml}</div></div>`,
    footerLeftHtml: '<span class="ui-hk-hint">Mọi phần thưởng nhiệm vụ dùng đúng 1 loại Linh Thạch · Reset cứng lúc 00:00:00 (UTC+7)</span>',
    footerRightHtml: '<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>',
    onMount: (pageEl) => {
      const cdEl = pageEl.querySelector('[data-reset-countdown="1"]');
      if (cdEl) {
        _questCountdownStop = mountLiveResetCountdown(cdEl, () => {
          ensureDailyAndBountyState(G);
          openQuestLogModal(G, activeTab);
        });
      }
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.uiClose || b.dataset.pageClose || b.dataset.uitab) return;
        audio.playUI();
        if (b.dataset.qlogTab) {
          if (b.dataset.qlogTab !== activeTab) openQuestLogModal(G, b.dataset.qlogTab);
          return;
        }
        if (b.dataset.bqAcc) {
          const r = acceptBountyQuest(G, b.dataset.bqAcc);
          showToast(r.msg, r.ok ? 'success' : 'error');
          openQuestLogModal(G, 'bounty');
        } else if (b.dataset.bqClaim) {
          const r = claimBountyQuestReward(G, b.dataset.bqClaim);
          showToast(r.msg, r.ok ? 'success' : 'error', 4000);
          openQuestLogModal(G, 'bounty');
        } else if (b.dataset.dqClaim) {
          const r = claimDailyQuestReward(G, b.dataset.dqClaim);
          showToast(r.msg, r.ok ? 'success' : 'error', 4000);
          openQuestLogModal(G, 'daily');
        } else if (b.dataset.achClaim) {
          const r = claimAchievementReward(G, b.dataset.achClaim);
          showToast(r.msg, r.ok ? 'success' : 'error', 4000);
          openQuestLogModal(G, 'achievements');
        } else if (b.dataset.sqAcc) {
          if (!Array.isArray(G.sideActive)) G.sideActive = [];
          G.sideActive.push({ id: b.dataset.sqAcc, pr: 0, done: false });
          showToast('Đã nhận nhiệm vụ phụ tuyến!', 'success');
          G.autoSave?.();
          openQuestLogModal(G, 'main');
        } else if (b.dataset.sqClaim) {
          const idx = (G.sideActive || []).findIndex((a) => a.id === b.dataset.sqClaim);
          const def = SIDE_QUESTS.find((s) => s.id === b.dataset.sqClaim);
          if (idx >= 0 && def) {
            G.sideActive.splice(idx, 1);
            if (!Array.isArray(G.sideDone)) G.sideDone = [];
            G.sideDone.push(def.id);
            grantSingleStoneReward(G.P, def.reward || { currency: 'ha_pham', amount: def.gold }, `quest_side_${def.id}`);
            G.gainXP?.(def.xp);
            G.P.pot = (G.P.pot || 0) + (def.pot || 0);
            if (def.itemTier != null && G.P.bag.length < 125) G.P.bag.push(makeItem(def.itemTier));
            const bonus = grantNpcQuestBonusReward(G, G.P.lv);
            const msg = `Hoàn thành "${def.name}"! Nhận ${formatPriceOrReward(def.reward || def.gold)}, ${def.xp} Tu Vi${bonus?.reward?.label ? ` & ${bonus.reward.label}` : ''}`;
            showToast(msg, 'success', 4000);
            G.say?.(msg, 4.5);
            audio.playPickup();
            G.autoSave?.();
            openQuestLogModal(G, 'main');
          }
        }
      };
    },
  });
}

export function grantNpcQuestBonusReward(G, areaLv = 1, rng = Math.random) {
  const { P } = G;
  if (!P) return null;
  const r = rollNpcQuestReward(P, areaLv, rng);
  if (r.type === 'manual' && r.manual) {
    if (!Array.isArray(P.ownedManuals)) P.ownedManuals = [];
    if (!P.ownedManuals.includes(r.manual.id)) P.ownedManuals.push(r.manual.id);
  } else if (r.type === 'currency') {
    if (r.gold) addCanonicalGold(P, r.gold, 'npc_quest_bonus');
  } else if (r.type === 'pill') {
    addItemToBag(P, makeConsumable(r.kind, r.qty || 1));
  } else if (r.type === 'herb' || r.type === 'stone') {
    addItemToBag(P, makeMaterial(r.kind, r.qty || 1));
  } else if (r.type === 'equip') {
    addItemToBag(P, makeItem(r.tier || 0, 'weapon'));
  }
  const divDrop = rollDivineManualDrop(G, 'Nhiệm Vụ NPC', rng);
  grantRandomWorldManualDrop(G, 'Nhiệm Vụ NPC', 0.35, rng);
  const recDrop = rollPillRecipeDrop(G, 'Nhiệm Vụ NPC', rng);
  const furDrop = rollDivineFurnaceDiscovery(G, 'Nhiệm Vụ NPC', rng);
  return { reward: r, divineDrop: divDrop, recipeDrop: recDrop, furnaceDrop: furDrop };
}

export function openNamedNpcInteraction(G, iv) {
  if (!G || !G.P || !iv) return false;
  // Check if this NPC is the active Main Quest giver (ready to accept or turn in)
  const q = !G.done ? MAIN_QUESTS[G.qi] : null;
  if (q && NPCS[q.g] && NPCS[q.g].nm === iv.nm) {
    if (G.qs === 0) {
      const lines = typeof q.a === 'function' ? q.a(G) : q.a;
      G.startDialog(lines, () => {
        G.qs = 1;
        G.pr = 0;
        if (q.ch) G.say(q.ch, 4.5);
        if (q.t === 'hd' || q.t === 'duel') {
          G.E = G.E.filter((e) => e.t !== 'hd');
          G.E.push(spawnHacDaoPhu(G.P, q.t === 'duel'));
          G.hdn++;
        }
        if (q.t === 'lv' && G.P.lv >= q.k) markQuestReady(G);
        G.autoSave();
      });
      return true;
    }
    if (G.qs === 2) {
      const lines = typeof q.r === 'function' ? q.r(G) : q.r;
      G.startDialog(lines, () => {
        G.gainXP(90);
        if (q.rewardGold) addCanonicalGold(G.P, q.rewardGold, 'quest_main_reward');
        if (q.rewardPot) G.P.pot += q.rewardPot;
        if (q.unlockCompTN && !G.compTNUnlocked) {
          G.compTNUnlocked = true;
          G.syncCompanions();
        }
        if (q.unlockCompHD && G.spared && !G.compHDUnlocked) {
          G.compHDUnlocked = true;
          G.syncCompanions();
        }
        G.qi++;
        G.qs = 0;
        G.pr = 0;
        if (G.qi >= MAIN_QUESTS.length) G.done = 1;
        if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('quest_complete');
        else G.autoSave();
      });
      return true;
    }
  }

  const disc = getNpcShopDiscount(G.P, iv.nm);
  let act = null;
  let lbl = '';
  if (iv.board) { act = () => openBountyBoard(G); lbl = 'Bảng Treo Thưởng'; }
  else if (iv.ascension) { act = () => openAscensionModal(G); lbl = 'Cổng Phi Thăng'; }
  else if (iv.arena) { act = () => G.openArena(); lbl = 'Lôi Đài & Đặt Cược'; }
  else if (iv.tradeBroker) { act = () => G.openMarket(); lbl = 'Chợ & Giao Dịch'; }
  else if (iv.landOfficial) { act = () => openHomesteadManageModal(G, disc); lbl = 'Mua Đất & Xây Nhà'; }
  else if (iv.seedShop) { act = () => openSeedShopUI(G, disc); lbl = 'Cửa Hàng Hạt Giống'; }
  else if (iv.innChef) { act = () => openCookingUI(G, true); lbl = 'Nấu Ăn & Bán Món'; }
  else if (iv.caravan) { act = () => openCaravanUI(G); lbl = 'Thương Hội Chạy Hàng'; }
  else if (iv.rodMerchant) { act = () => openRodShopUI(G, disc); lbl = 'Cửa Hàng Cần Câu'; }
  else if (iv.sh === 'forge') { act = () => G.openForge(); lbl = 'Lò Rèn Cường Hóa'; }
  else if (iv.sh === 'alchemy') { act = () => G.openAlchemy(); lbl = 'Lò Luyện Đan'; }
  else if (iv.sh) { act = () => G.openShop(iv.sh); lbl = 'Cửa Hàng'; }
  else if (q && NPCS[q.g] && NPCS[q.g].nm === iv.nm) {
    act = () => G.say(`${iv.nm}: ${q.n} (${q.t === 'lv' ? G.P.lv : G.pr}/${q.k}).`, 3.5);
    lbl = `Nhiệm vụ (${q.t === 'lv' ? G.P.lv : G.pr}/${q.k})`;
  }
  openNpcInteractionModal(G, iv, act, lbl);
  return true;
}

export function findClickableNpcAt(G, wx, wy, zoom = 1) {
  if (!G || !G.P || !Number.isFinite(wx) || !Number.isFinite(wy)) return null;
  const z = Math.max(0.10, zoom || 1);
  const mobilePad = G.controlMode === 'mobile' ? 14 : 0;
  // Generous hitbox that stays accurate at 0.10x zoom-out, 3.0x zoom-in, and touchscreens
  const npcHitR = Math.min(130, Math.max(38, 28 / Math.min(1, z)) + mobilePad);
  const objHitR = Math.min(150, Math.max(54, 38 / Math.min(1, z)) + mobilePad);

  let best = null;
  let bestDist = Infinity;
  const consider = (kind, obj, x, y, hitR, label, radius = 26) => {
    // Check distance to both feet (x, y) and sprite torso (x, y - 16)
    const d = Math.min(Math.hypot(wx - x, wy - y), Math.hypot(wx - x, wy - (y - 16)));
    if (d <= hitR && d < bestDist) {
      bestDist = d;
      best = { kind, obj, x, y, label, radius };
    }
  };

  // 1. Private Sect Map (Applicants, Disciples, Key Buildings)
  if (G.inSect) {
    const sect = G.P.sect;
    if (sect) {
      const apps = sect.applicants || [];
      apps.forEach((app, i) => {
        const ax = (app.x && app.x > 1100 && app.x < 1700) ? app.x : (SECT_LOCS.gate.x - 110 + i * 74);
        const ay = (app.y && app.y > 1650 && app.y < 1940) ? app.y : (SECT_LOCS.gate.y + 92);
        consider('sect_applicant', app, ax, ay, npcHitR, app.name || 'Ứng viên', 24);
      });
      const discs = sect.disciples || [];
      discs.forEach((d, i) => {
        const dx = d.x || (SECT_LOCS.training.x - 110 + (i % 4) * 72);
        const dy = d.y || (SECT_LOCS.training.y - 40 + Math.floor(i / 4) * 58);
        consider('sect_disciple', d, dx, dy, npcHitR, d.name || 'Đệ tử', 24);
      });
    }
    if (!best) {
      consider('sect_loc', 'mainHall', SECT_LOCS.mainHall.x, SECT_LOCS.mainHall.y, objHitR, 'Tông Chủ Đại Điện', 42);
      consider('sect_loc', 'library', SECT_LOCS.library.x, SECT_LOCS.library.y, objHitR, 'Tàng Kinh Các', 38);
      consider('sect_loc', 'garden', SECT_LOCS.garden.x, SECT_LOCS.garden.y, objHitR, 'Dược Viên & Đan Phòng', 38);
      consider('sect_loc', 'gate', SECT_LOCS.gate.x, SECT_LOCS.gate.y, objHitR, 'Sơn Môn Đại Môn', 42);
      if (SECT_LOCS.teleport) consider('sect_loc', 'teleport', SECT_LOCS.teleport.x, SECT_LOCS.teleport.y, objHitR, 'Trận Truyền Tống', 36);
    }
    return best;
  }

  // 2. Private Homestead Map (Spouse, Children, Homestead Buildings)
  if (G.inHomestead) {
    const fam = G.P.family;
    if (fam && fam.spouse) {
      const spX = HS_LOCS.house.x - 86;
      const spY = HS_LOCS.house.y + 88;
      consider('homestead_spouse', fam.spouse, spX, spY, npcHitR, fam.spouse.name || 'Đạo Lữ', 24);
    }
    if (fam && Array.isArray(fam.children)) {
      fam.children.forEach((ch, i) => {
        const cx = HS_LOCS.house.x + 65 + i * 44;
        const cy = HS_LOCS.house.y + 92;
        consider('homestead_child', ch, cx, cy, npcHitR, ch.name || 'Con cái', 22);
      });
    }
    if (!best) {
      const hs = G.P.homestead || {};
      consider('hs_loc', 'house', HS_LOCS.house.x, HS_LOCS.house.y, objHitR, 'Nhà Chính Gia Viên', 42);
      consider('hs_loc', 'gate', HS_LOCS.gate.x, HS_LOCS.gate.y, objHitR, 'Cổng Rời Gia Viên', 38);
      if ((hs.houseTier || 0) >= 2) {
        consider('hs_loc', 'stove', HS_LOCS.stove.x, HS_LOCS.stove.y, objHitR, 'Bếp Gia Đình', 34);
        consider('hs_loc', 'coop', HS_LOCS.coop.x, HS_LOCS.coop.y, objHitR, 'Chuồng Gà Linh', 34);
      }
      if ((hs.houseTier || 0) >= 3) {
        consider('hs_loc', 'forge', HS_LOCS.forge.x, HS_LOCS.forge.y, objHitR, 'Lò Rèn Tại Gia', 34);
        consider('hs_loc', 'alchemy', HS_LOCS.alchemy.x, HS_LOCS.alchemy.y, objHitR, 'Lò Luyện Đan Tại Gia', 34);
      }
    }
    return best;
  }

  // 3. Thánh Thiên Giới (6 Celestial Deities & Return Portal)
  if (G.inCelestialRealm) {
    for (const d of CELESTIAL_DEITIES) {
      consider('celestial_deity', d, d.x, d.y, npcHitR + 10, d.name, 28);
    }
    if (!best && CELESTIAL_RETURN_PORTAL) {
      consider('celestial_return', CELESTIAL_RETURN_PORTAL, CELESTIAL_RETURN_PORTAL.x, CELESTIAL_RETURN_PORTAL.y, objHitR, 'Cổng Giáng Giới', 44);
    }
    return best;
  }

  // 4. Dungeon Interactive Portals & Chests (Floor 1 has ZERO overworld exit portal!)
  if (G.dungeon) {
    for (const ch of (G.dungeon.chests || [])) {
      if (!ch || ch.opened || ch.status === 'claimed') continue;
      consider('dungeon_interact', ch, ch.x, ch.y, objHitR, ch.chestType === 'floor' ? 'Rương Báu' : 'Rương Boss', 52);
    }
    if (G.dungeon.nextFloorGate?.open) {
      const ng = G.dungeon.nextFloorGate;
      consider('dungeon_interact', ng, ng.x, ng.y, objHitR + 12, ng.label || `Cửa Xuống Tầng ${G.dungeon.floor + 1}`, 62);
    }
    if (G.dungeon.floor >= 2 && G.dungeon.prevFloorGate?.open) {
      const pg = G.dungeon.prevFloorGate;
      consider('dungeon_interact', pg, pg.x, pg.y, objHitR + 12, pg.label || `Cửa Về Tầng ${G.dungeon.floor - 1}`, 62);
    }
    if (G.dungeon.isFinalFloor && G.dungeon.finalExitGate?.open) {
      const fg = G.dungeon.finalExitGate;
      consider('dungeon_interact', fg, fg.x, fg.y, objHitR + 12, fg.label || 'Cửa Hoàn Thành Bí Cảnh', 62);
    }
    if (G.dungeon.exit) {
      consider('dungeon_exit', G.dungeon.exit, G.dungeon.exit.x, G.dungeon.exit.y, objHitR, 'Cổng Rời Bí Cảnh', 40);
    }
    return best;
  }

  // 5. Remote Online Players (click/tap to inspect, duel, PK, party, trade, whisper, friend)
  for (const rp of getVisibleRemotePlayers(G)) {
    consider('remote_player', rp, rp.x, rp.y, npcHitR + 6, rp.name || 'Tu Sĩ Online', 32);
  }
  if (best) return best;

  // 5b. Overworld Named City NPCs (highest NPC priority)
  for (const npc of NPCS) {
    consider('city_npc', npc, npc.x, npc.y, npcHitR, npc.nm, 26);
  }
  if (best) return best;

  // 6. Overworld Friendly Wandering NPCs & Guards
  for (const e of (G.E || [])) {
    if (e.dead) continue;
    if ((e.t === 'npc' && !e.hostile) || e.t === 'guard') {
      consider('wander_npc', e, e.x, e.y, npcHitR, e.nm || 'Tu Sĩ', 24);
    }
  }
  if (best) return best;

  // 7. Overworld Portals (Dungeons), Gates, Thunder Pillars, Altar, Rings & Teleport Arrays
  for (const p of PORTALS) {
    if (isPortalClosed(G, p.id)) continue;
    const pos = getPortalCoords(G, p);
    consider('portal', p, pos.x, pos.y, objHitR + 18, p.name || 'Cổng Bí Cảnh', 46);
  }
  consider('sect_gate', SECT_OVERWORLD_GATE, SECT_OVERWORLD_GATE.x, SECT_OVERWORLD_GATE.y, objHitR, 'Sơn Môn', 42);
  consider('hs_gate', HOMESTEAD_OVERWORLD_GATE, HOMESTEAD_OVERWORLD_GATE.x, HOMESTEAD_OVERWORLD_GATE.y, objHitR, 'Gia Viên', 42);
  consider('ascension_altar', ASCENSION_ALTAR, ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, objHitR, 'Phi Thăng Đài', 46);
  for (const pil of THUNDER_PILLARS) {
    consider('thunder_pillar', pil, pil.x, pil.y, objHitR, pil.name || 'Trụ Lôi Cổ', 36);
  }
  for (const r of (G.groundRings || [])) {
    consider('spirit_ring', r, r.x, r.y, npcHitR + 8, 'Hồn Hoàn', 30);
  }
  if (!best) {
    for (const r of REGIONS) {
      if (r.tp) consider('teleport', r, r.tp.x, r.tp.y, objHitR, `Truyền Tống Trận ${r.city}`, 40);
    }
  }
  return best;
}

export function interactWithClickableTarget(G, target) {
  if (!G || !G.P || !target) return false;
  switch (target.kind) {
    case 'remote_player':
      return openRemotePlayerMenu(G, target.obj);
    case 'city_npc':
      return openNamedNpcInteraction(G, target.obj);
    case 'wander_npc': {
      const w = target.obj;
      G.say(`${w.nm}: ${w.t === 'guard' ? 'Thiên Thành cấm động thủ! Hộ Thành Đại Trận bảo vệ cư dân.' : RUMORS[(Math.random() * RUMORS.length) | 0]}`, 5);
      return true;
    }
    case 'sect_applicant':
      openSectModal(G, 'recruit');
      return true;
    case 'sect_disciple':
      openSectModal(G, 'disciples');
      return true;
    case 'sect_loc': {
      const locKey = target.obj;
      if (locKey === 'mainHall') openSectModal(G, 'overview');
      else if (locKey === 'library') openSectModal(G, 'skills');
      else if (locKey === 'garden') openSectModal(G, 'overview');
      else if (locKey === 'gate' || locKey === 'teleport') interactSectMap(G);
      return true;
    }
    case 'homestead_spouse':
    case 'homestead_child':
      if (typeof G.openFamily === 'function') G.openFamily();
      return true;
    case 'hs_loc': {
      const locKey = target.obj;
      if (locKey === 'house') openHomesteadManageModal(G, 1.0);
      else if (locKey === 'stove') openCookingUI(G, false);
      else if (locKey === 'coop') openLivestockModal(G);
      else if (locKey === 'forge') G.openForge();
      else if (locKey === 'alchemy') G.openAlchemy();
      else if (locKey === 'gate') interactHomestead(G);
      return true;
    }
    case 'celestial_deity': {
      const d = target.obj;
      const oldX = G.P.x, oldY = G.P.y;
      // Ensure interactCelestialRealm picks the clicked deity even from medium range
      G.P.x = d.x; G.P.y = d.y;
      const ok = interactCelestialRealm(G);
      G.P.x = oldX; G.P.y = oldY;
      return ok;
    }
    case 'celestial_return':
      exitCelestialRealm(G, false);
      return true;
    case 'dungeon_interact':
      tryInteractDungeon100(G);
      return true;
    case 'dungeon_exit':
      G.exitDungeon();
      return true;
    case 'portal': {
      const p = target.obj;
      if (isPortalClosed(G, p.id)) {
        const sec = getPortalRemainingSec(G, p.id);
        G.say(`🌀 Bí Cảnh [${p.name}] đang tạm đóng, tái xuất sau ${sec}s.`, 3.5);
        return true;
      }
      if (p.requiresPillars && (G.thunderPillarsLit || []).length < 3) {
        G.say(`⚡ Lôi Đế Cổ Điện đang bị phong ấn! Hãy kích hoạt đủ 3 Trụ Lôi Cổ xung quanh (${(G.thunderPillarsLit || []).length}/3).`, 4.5);
        return true;
      }
      G.enterDungeon(p.id);
      return true;
    }
    case 'sect_gate':
      enterSectMap(G);
      return true;
    case 'hs_gate':
      enterHomestead(G);
      return true;
    case 'ascension_altar':
      openAscensionModal(G);
      return true;
    case 'thunder_pillar':
    case 'spirit_ring': {
      const prevX = G.P.x, prevY = G.P.y;
      G.P.x = target.x; G.P.y = target.y;
      interact(G);
      G.P.x = prevX; G.P.y = prevY;
      return true;
    }
    case 'teleport':
      openTeleportModal(G);
      return true;
    default:
      return false;
  }
}
