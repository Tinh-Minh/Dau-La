// Arena Duel (Mode 1: Friendly / Wagered PK) & Live Spectator Betting (Mode 2: 15s Odds + Real-Time Fight on Stage)
import { arenaService, computeArenaOdds, maxBetForLevel, NPC_ARENA_MASTERS, normalizeArenaHistoryEntry } from '../services/arenaService.js';
import { chatService } from '../services/chatService.js';
import { realmLabel } from '../config/constants.js';
import { assets, shouldFlipSprite } from '../core/assetLoader.js';
import { drawGroundedTransformedSprite } from '../data/mapLayoutOverrides.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages } from '../core/uiManager.js';
import { getCanonicalCurrencies, spendCanonicalGold, addCanonicalGold, formatCanonicalCurrency } from './currencyStore.js';

export const ARENA_STAGE = { id: 'arena_stage_thien_thanh', _editorType: 'ARENA', sprite: 'tt_arena_stage_grand', renderLayer: 'ground', x: 780, y: 740, r: 148, name: 'Lôi Đài Tỉ Thí Thiên Thành' };
export const ARENA_FEE_RATE = 0.05; // 5% arena fee

export function createArenaState() {
  return {
    mode: 'idle', // 'idle' | 'duel' | 'bet_open' | 'spectate'
    timer: 0,
    betTimer: 0,
    // Mode 1: Player Duel
    wager: 0,
    opponent: null, // runtime enemy object on stage
    savedPos: null,
    // Mode 2: Spectator Match & Betting
    specA: null,
    specB: null,
    odds: null,
    bet: null, // { side: 'A'|'B', amount, odds }
    fame: 0,
  };
}

function makeRuntimeFighter(def, x, y, side) {
  return {
    ...def,
    side,
    x,
    y,
    hp: def.hp || (260 + (def.lv || 10) * 32),
    mhp: def.hp || (260 + (def.lv || 10) * 32),
    atk: def.atk || (24 + (def.lv || 10) * 3.2),
    cd: 0.4,
    skillCd: 2.0,
    hit: 0,
    facingLeft: side === 'B',
    moving: false,
    animPhase: side === 'A' ? 0 : 2.1,
  };
}

function syncArenaSurrenderButton(G, active) {
  if (typeof document === 'undefined') return;
  let btn = document.getElementById('arenaSurrenderBtn');
  if (!active) {
    if (btn) btn.remove();
    return;
  }
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'arenaSurrenderBtn';
    btn.type = 'button';
    btn.textContent = '🏳️ Đầu Hàng / Rời Lôi Đài';
    btn.style.cssText = 'position:fixed;top:114px;left:50%;transform:translateX(-50%);z-index:48;padding:6px 14px;border-radius:999px;background:rgba(16,12,10,0.92);border:1.5px solid #ef4444;color:#fef3c7;font:800 12px/1.2 system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.6)';
    btn.onclick = () => {
      audio.playUI();
      finishPlayerArenaDuel(G, false, true);
    };
    document.body.appendChild(btn);
  }
}

export function startPlayerArenaDuel(G, fighterDef, wager = 0) {
  const A = G.arena;
  const P = G.P;
  if (!A || !P) return false;
  const targetDef = fighterDef || NPC_ARENA_MASTERS[0];
  if (A.mode !== 'idle') {
    G.say('⚠ Lôi Đài đang có trận đấu khác diễn ra!', 3);
    return false;
  }
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) {
    G.say('⚠ Hãy trở về Đại Lục (Thiên Thành) trước khi lên Lôi Đài Tỉ Thí!', 3.5);
    return false;
  }
  const cap = maxBetForLevel(P.lv);
  wager = Math.max(0, Math.round(wager || 0));
  if (wager > cap) {
    G.say(`⚠ Mức cược tối đa theo cảnh giới hiện tại là ${cap} Linh Thạch Hạ Phẩm!`, 3.5);
    return false;
  }
  const curGold = getCanonicalCurrencies(P).linhThach;
  if (wager > 0 && curGold < wager) {
    G.say(`⚠ Không đủ ${wager} Linh Thạch để đặt cược Lôi Đài!`, 3.5);
    return false;
  }
  if (wager > 0) spendCanonicalGold(P, wager, 'arena_duel_wager');

  A.mode = 'duel';
  A.wager = wager;
  A.timer = 90;
  A.savedPos = { x: P.x, y: P.y };
  G.wasSafe = true; // Suppress any false "Vào khu an toàn" alert during duel!

  const spawnOffset = Math.round(ARENA_STAGE.r * 0.42);
  P.x = ARENA_STAGE.x - spawnOffset;
  P.y = ARENA_STAGE.y;
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.med = false;
  P.mounted = false;
  P.khinhCongActive = false;

  const oppLv = Math.max(1, Number(targetDef.lv) || 10);
  const oppHp = Math.max(260, Number(targetDef.hp) || (280 + oppLv * 36));
  const oppBaseName = String(targetDef.name || 'Chủ Lôi Đài Thiên Thành').trim() || 'Chủ Lôi Đài Thiên Thành';
  const opp = {
    t: 'rival',
    boss: 1,
    arenaOpponent: true,
    baseName: oppBaseName,
    x: ARENA_STAGE.x + spawnOffset,
    y: ARENA_STAGE.y,
    homeX: ARENA_STAGE.x + spawnOffset,
    homeY: ARENA_STAGE.y,
    hp: oppHp,
    mhp: oppHp,
    maxHp: oppHp,
    lv: oppLv,
    atk: Math.max(20, Number(targetDef.atk) || (24 + oppLv * 3.5)),
    physicalDef: Number(targetDef.physicalDef) || Math.round(8 + oppLv * 0.8),
    magicDef: Number(targetDef.magicDef) || Math.round(8 + oppLv * 0.8),
    sp: 94,
    cd: 0.8,
    cm: 0,
    slow: 0,
    hit: 0,
    xp: 0,
    r: 20,
    ar: Math.floor(oppLv / 8),
    dir: 1,
    moving: false,
    facingLeft: true,
    animPhase: 0,
    guardFlash: 0,
    sprite: targetDef.sprite || 'npc_arena_master',
    nm: `⚔ ${oppBaseName} (${realmLabel(oppLv)})`,
    dead: 0,
    gq: null,
    gt: 0,
  };
  A.opponent = opp;
  G.E.push(opp);
  syncArenaSurrenderButton(G, true);
  G.say(`⚔ Lôi Đài Khai Chiến! ${P.name} vs ${oppBaseName}${wager > 0 ? ` (Cược ${wager} Linh Thạch Hạ Phẩm)` : ' (Giao hữu)'}!`, 4.5);
  audio.playSkill();
  return true;
}

export function finishPlayerArenaDuel(G, playerWon, surrendered = false) {
  const A = G.arena;
  const P = G.P;
  if (!A || A.mode !== 'duel') return;
  syncArenaSurrenderButton(G, false);
  const oppName = (A.opponent && (A.opponent.baseName || A.opponent.nm)) || 'Chủ Lôi Đài Thiên Thành';
  if (A.opponent) A.opponent.dead = 1;
  A.opponent = null;

  let payout = 0;
  if (playerWon) {
    A.fame = (A.fame || 0) + 15;
    if (A.wager > 0) {
      payout = Math.round(A.wager * 2 * (1 - ARENA_FEE_RATE));
      addCanonicalGold(P, payout, 'arena_duel_win');
      G.say(`🏆 CHIẾN THẮNG LÔI ĐÀI trước ${oppName}! Nhận ${payout} Linh Thạch Hạ Phẩm (đã trừ 5% phí) & +15 Danh Vọng!`, 5.5);
    } else {
      payout = 35 + P.lv * 3;
      addCanonicalGold(P, payout, 'arena_duel_friendly');
      G.say(`🏆 CHIẾN THẮNG Giao Hữu trước ${oppName}! Thưởng ${payout} Linh Thạch Hạ Phẩm & +15 Danh Vọng!`, 5);
    }
    chatService.postSystemNotice(`🏆 ${P.name} đã đánh bại ${oppName} trên Lôi Đài Thiên Thành!`);
    audio.playPickup();
  } else {
    G.say(surrendered
      ? `🏳️ Bạn đã đầu hàng và rời khỏi Lôi Đài Thiên Thành trước ${oppName}.`
      : `Bạn thất bại trước ${oppName}. Hồi phục đầy máu bước xuống đài (không mất tu vi).`, 4.5);
  }

  arenaService.recordMatchResult({
    type: 'duel',
    mode: 'duel',
    player: P.name || 'Tu Sĩ',
    opponent: oppName,
    fighterA: P.name || 'Tu Sĩ',
    fighterB: oppName,
    winner: playerWon ? (P.name || 'Tu Sĩ') : oppName,
    won: playerWon,
    wager: A.wager,
    payout,
  });

  // Restore full HP/MP and step off stage safely
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.inv = 1.5;
  P.x = ARENA_STAGE.x;
  P.y = ARENA_STAGE.y + ARENA_STAGE.r + 36;
  A.mode = 'idle';
  A.wager = 0;
  G.wasSafe = true;
  G.autoSave();
}

// Mode 2: Start 15s Betting Window for Live AI/Snapshot Exhibition Match
export async function startSpectatorBettingMatch(G) {
  const A = G.arena;
  if (!A || A.mode !== 'idle') return false;
  const fighters = await arenaService.listFighters(null);
  if (fighters.length < 2) return false;

  const idxA = (Math.random() * fighters.length) | 0;
  let idxB = (idxA + 1 + ((Math.random() * (fighters.length - 1)) | 0)) % fighters.length;
  const fA = fighters[idxA];
  const fB = fighters[idxB];

  A.specA = makeRuntimeFighter(fA, ARENA_STAGE.x - 82, ARENA_STAGE.y, 'A');
  A.specB = makeRuntimeFighter(fB, ARENA_STAGE.x + 82, ARENA_STAGE.y, 'B');
  A.odds = computeArenaOdds(fA, fB);
  A.bet = null;
  A.betTimer = 15.0;
  A.mode = 'bet_open';
  G.say(`📣 Lôi Đài mở kèo 15s: ${fA.name} (${A.odds.oddsA}×) vs ${fB.name} (${A.odds.oddsB}×)!`, 5);
  return true;
}

export function placeSpectatorBet(G, side, amount) {
  const A = G.arena;
  const P = G.P;
  if (!A || A.mode !== 'bet_open' || !P) return { ok: false, error: 'Kèo đặt cược đã đóng.' };
  const cap = maxBetForLevel(P.lv);
  const amt = Math.round(amount);
  if (amt < 10 || amt > cap) return { ok: false, error: `Mức cược hợp lệ: 10 – ${cap} Linh Thạch Hạ Phẩm (theo cảnh giới).` };
  const curGold = getCanonicalCurrencies(P).linhThach;
  if (curGold < amt) return { ok: false, error: `Không đủ ${amt} Linh Thạch.` };
  if (A.bet) return { ok: false, error: 'Bạn đã đặt cược trận này rồi.' };

  spendCanonicalGold(P, amt, 'arena_spectator_bet');
  const odds = side === 'A' ? A.odds.oddsA : A.odds.oddsB;
  A.bet = { side, amount: amt, odds };
  audio.playPickup();
  G.say(`🎲 Đã cược ${amt} Linh Thạch Hạ Phẩm vào cửa ${side === 'A' ? A.specA.name : A.specB.name} (tỷ lệ ${odds}×)!`, 4);
  G.autoSave();
  return { ok: true };
}

export function updateArena(G, dt) {
  const A = G.arena;
  if (!A || A.mode === 'idle' || G.dungeon || G.inCelestialRealm) return;

  // Mode 1: Player Duel
  if (A.mode === 'duel') {
    const P = G.P;
    const opp = A.opponent;
    A.timer -= dt;

    // Keep both player and opponent STRICTLY inside the Lôi Đài red ring barrier (dist <= r - 18px)!
    const clampToStage = (ent) => {
      const dx = ent.x - ARENA_STAGE.x;
      const dy = ent.y - ARENA_STAGE.y;
      const d = Math.hypot(dx, dy);
      const maxR = ARENA_STAGE.r - 18;
      if (d > maxR) {
        ent.x = ARENA_STAGE.x + (dx / d) * maxR;
        ent.y = ARENA_STAGE.y + (dy / d) * maxR;
      }
    };
    clampToStage(P);
    if (opp && !opp.dead) clampToStage(opp);

    if (!opp || opp.dead || opp.hp <= 0) {
      finishPlayerArenaDuel(G, true);
      return;
    }
    if (P.hp <= 1) {
      finishPlayerArenaDuel(G, false);
      return;
    }
    if (A.timer <= 0) {
      finishPlayerArenaDuel(G, (P.hp / P.mhp) >= (opp.hp / opp.mhp));
    }
    return;
  }

  // Mode 2a: 15s Betting Countdown
  if (A.mode === 'bet_open') {
    A.betTimer -= dt;
    if (A.betTimer <= 0) {
      A.mode = 'spectate';
      A.timer = 45;
      G.say(`🔔 Hết giờ đặt cược! ${A.specA.name} vs ${A.specB.name} KHAI CHIẾN trên Lôi Đài!`, 4);
      audio.playSkill();
    }
    return;
  }

  // Mode 2b: Live Real-Time Spectator Duel on the Lôi Đài Stage!
  if (A.mode === 'spectate' && A.specA && A.specB) {
    A.timer -= dt;
    const fA = A.specA;
    const fB = A.specB;

    const stepFighter = (me, foe, col) => {
      me.cd -= dt;
      me.skillCd -= dt;
      if (me.hit > 0) me.hit = Math.max(0, me.hit - dt);
      const dx = foe.x - me.x;
      const dy = foe.y - me.y;
      const d = Math.hypot(dx, dy) || 1;
      me.facingLeft = dx < 0;

      // Dynamic martial-arts footwork (advance, circle-strafe, dash)
      const dir = d > 68 ? 1 : d < 42 ? -0.6 : 0;
      const strafe = Math.sin(A.timer * 2.4 + (me.side === 'A' ? 0 : 2)) * 0.75;
      me.x += ((dx / d) * dir - (dy / d) * strafe) * 95 * dt;
      me.y += ((dy / d) * dir + (dx / d) * strafe) * 95 * dt;
      me.moving = true;

      // Clamp inside stage
      const sdx = me.x - ARENA_STAGE.x;
      const sdy = me.y - ARENA_STAGE.y;
      const sd = Math.hypot(sdx, sdy);
      if (sd > ARENA_STAGE.r - 24) {
        me.x = ARENA_STAGE.x + (sdx / sd) * (ARENA_STAGE.r - 24);
        me.y = ARENA_STAGE.y + (sdy / sd) * (ARENA_STAGE.r - 24);
      }

      if (me.cd <= 0 && d < 92) {
        me.cd = 0.72 + Math.random() * 0.25;
        const dmg = Math.round(me.atk * (0.85 + Math.random() * 0.35));
        foe.hp = Math.max(0, foe.hp - dmg);
        foe.hit = 0.14;
        if (G.FX) {
          G.FX.push({ k: 't', x: foe.x, y: foe.y - 24, txt: `-${dmg}`, c: col, life: 0.65, m: 0.65 });
          G.FX.push({ k: 'r', x: foe.x, y: foe.y, r: 28, c: col, life: 0.25, m: 0.25 });
        }
      } else if (me.skillCd <= 0) {
        me.skillCd = 2.6 + Math.random() * 0.8;
        const dmg = Math.round(me.atk * 1.55);
        foe.hp = Math.max(0, foe.hp - dmg);
        foe.hit = 0.2;
        if (G.FX) {
          G.FX.push({ k: 'r', x: foe.x, y: foe.y, r: 58, c: col, life: 0.4, m: 0.4 });
          G.FX.push({ k: 't', x: foe.x, y: foe.y - 34, txt: `💥${dmg}!`, c: '#ffd740', life: 0.85, m: 0.85 });
        }
      }
    };

    stepFighter(fA, fB, '#4dd0e1');
    if (fB.hp > 0) stepFighter(fB, fA, '#ff7043');

    if (fA.hp <= 0 || fB.hp <= 0 || A.timer <= 0) {
      const winnerSide = (fA.hp / fA.mhp) >= (fB.hp / fB.mhp) ? 'A' : 'B';
      const winner = winnerSide === 'A' ? fA : fB;
      let winGold = 0;
      if (A.bet) {
        if (A.bet.side === winnerSide) {
          winGold = Math.round(A.bet.amount * A.bet.odds);
          addCanonicalGold(G.P, winGold, 'arena_bet_win');
          G.say(`🎉 THẮNG CƯỢC! ${winner.name} thắng Lôi Đài — bạn nhận ${winGold} Linh Thạch!`, 6);
          audio.playPickup();
        } else {
          G.say(`💸 Trận đấu kết thúc: ${winner.name} thắng! Rất tiếc bạn đoán sai kèo (-${A.bet.amount} Linh Thạch Hạ Phẩm).`, 5);
        }
      } else {
        G.say(`⚔ Trận biểu diễn kết thúc: ${winner.name} giành chiến thắng!`, 4);
      }

      arenaService.recordMatchResult({
        type: 'bet',
        mode: 'bet',
        fighterA: fA.name,
        fighterB: fB.name,
        match: `${fA.name} vs ${fB.name}`,
        winner: winner.name,
        betSide: A.bet ? A.bet.side : null,
        betAmt: A.bet ? A.bet.amount : 0,
        wager: A.bet ? A.bet.amount : 0,
        payout: winGold,
      });

      A.mode = 'idle';
      A.specA = null;
      A.specB = null;
      A.bet = null;
      G.autoSave();
    }
  }
}

export function renderArenaStageAndFighters(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  const s = ARENA_STAGE;
  if (s.hidden) return;
  if (s.x < vLeft - 240 || s.x > vRight + 240 || s.y < vTop - 240 || s.y > vBottom + 240) return;

  // Lot 1A — Grand Octagonal Bagua Arena Stage (`tt_arena_stage_grand`) strictly on ground layer (hero ALWAYS on top!)
  const sc = Number.isFinite(s.scale) && s.scale > 0 ? s.scale : 1;
  const aw = Math.round(344 * sc);
  const ah = Math.round(344 * sc);
  const grandArena = assets.getImage('tt_arena_stage_grand');
  if (grandArena) {
    drawGroundedTransformedSprite(ctx, grandArena, s.x, s.y + ah * 0.5 + (s.footOffsetY || 0), aw, ah, {
      rotation: s.rotation || 0,
      flipX: Boolean(s.flipX),
      flipY: Boolean(s.flipY),
    });
  } else {
    assets.drawSprite(ctx, 'prop_arena_stage', s.x, s.y, Math.round(320 * sc), Math.round(268 * sc), Boolean(s.flipX), () => {
      ctx.fillStyle = '#d7ccc8';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    });
  }

  const A = G.arena;
  // Active ring boundary glow when duel or spectator fight is running
  if (A && A.mode !== 'idle') {
    ctx.save();
    ctx.strokeStyle = A.mode === 'duel' ? '#ff5252' : '#ffd740';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 10, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // High-contrast WCAG >= 7:1 pill banner above Lôi Đài Stage
  const statusTxt = !A || A.mode === 'idle'
    ? '⚔️ Lôi Đài Tỉ Thí (Gặp Chủ Lôi Đài)'
    : A.mode === 'duel'
      ? `⚔️ ĐANG TỈ THÍ · Còn ${Math.ceil(A.timer)}s`
      : A.mode === 'bet_open'
        ? `🎲 MỞ KÈO ĐẶT CƯỢC · Còn ${Math.ceil(A.betTimer)}s`
        : `🔥 ĐANG THI ĐẤU TRỰC TIẾP · ${Math.ceil(A.timer)}s`;
  ctx.save();
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = Math.ceil(ctx.measureText(statusTxt).width);
  const pillW = tw + 26;
  const pillH = 26;
  const pillX = s.x - pillW / 2;
  const pillY = s.y - 152;
  ctx.fillStyle = 'rgba(16, 12, 10, 0.88)';
  ctx.strokeStyle = A && A.mode === 'duel' ? '#f59e0b' : '#c9a35a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 13);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = A && A.mode === 'duel' ? '#fef08a' : '#fff7e0';
  ctx.fillText(statusTxt, s.x, pillY + pillH / 2 + 0.5);
  ctx.restore();

  // Draw live spectator fighters on stage!
  if (A && (A.mode === 'bet_open' || A.mode === 'spectate') && A.specA && A.specB) {
    for (const f of [A.specA, A.specB]) {
      const feetY = f.y + 24;
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath(); ctx.ellipse(f.x, feetY, 17, 6.5, 0, 0, Math.PI * 2); ctx.fill();
      assets.drawAnimatedEntity(ctx, f.sprite, f.x, feetY, 60, 60, {
        flipX: shouldFlipSprite(f.sprite, f.facingLeft ? -1 : 1),
        moving: f.moving,
        now,
        phase: f.animPhase,
        hitFlash: f.hit > 0,
      });
      // Fighter HP bar & label
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(f.x - 28, f.y - 38, 56, 5);
      ctx.fillStyle = f.side === 'A' ? '#4dd0e1' : '#ff7043';
      ctx.fillRect(f.x - 28, f.y - 38, 56 * Math.max(0, f.hp / f.mhp), 5);
      ctx.fillStyle = f.side === 'A' ? '#80deea' : '#ffab91';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(f.name, f.x, f.y - 44);
    }
  }
}

export function openArenaModal(G) {
  if (!G.P || G.D) return;
  const uid = G.user ? G.user.id : 'guest_offline';

  const render = async () => {
    const A = G.arena;
    const fighters = await arenaService.listFighters(uid);
    const hist = (await arenaService.getMatchHistory()).map(normalizeArenaHistoryEntry).filter(Boolean);
    const betCap = maxBetForLevel(G.P.lv);
    const myGold = getCanonicalCurrencies(G.P).linhThach;

    const fightersHtml = fighters.map((f) => `
      <div class="ui-city-item">
        <div class="ui-city-info">
          <div class="ui-city-name">${f.name} ${f.isPlayerSnapshot ? '<span style="font-size:10px;color:#146630;font-weight:800">[Người Chơi]</span>' : ''}</div>
          <div class="ui-city-sub">${realmLabel(f.lv)} · ${f.soulName} · Đạo Hạnh <b>${(f.daoHanh || 0).toLocaleString('vi-VN')}</b></div>
          <div class="ui-city-sub">HP: ${(f.hp || 0).toLocaleString('vi-VN')} · Công: ${(f.atk || 0).toLocaleString('vi-VN')}</div>
        </div>
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-fight="${f.id}">Thách Đấu</button>
      </div>
    `).join('') || '<div style="font-size:12px;color:#1B5599">Chưa có cao thủ nào đăng ký.</div>';

    let stageHtml = '';
    if (A.mode === 'idle') {
      stageHtml = `
        <div style="padding:16px;border-radius:3px;background:#F3E7C9;border:1px solid rgba(255,217,125,0.28);text-align:center;line-height:1.6;font-size:13px">
          <div style="font-size:32px;margin-bottom:6px">⚔️</div>
          Chưa có trận biểu diễn nào đang mở kèo.<br>
          Triệu tập 2 Cao Thủ lên Lôi Đài Thiên Thành để mở <b>15 giây đặt cược</b> rồi xem giao chiến trực tiếp!
          <div style="margin-top:12px">
            <button type="button" class="ui-btn ui-btn-gold" data-act="open_bet" style="white-space:normal;max-width:100%;line-height:1.25">📣 Mở Trận &amp; Kèo Mới (15s)</button>
          </div>
        </div>`;
    } else if (A.mode === 'bet_open' && A.specA && A.specB) {
      stageHtml = `
        <div class="ui-cols-2-even" style="height:auto;margin-bottom:10px">
          <div style="padding:12px;border-radius:3px;background:#F3E7C9;border:1.5px solid #4dd0e1">
            <div style="font-size:14px;font-weight:800;color:#1B5599">Cửa A: ${A.specA.name}</div>
            <div style="font-size:12px;color:#524331;margin-top:4px">${realmLabel(A.specA.lv)} · ${A.specA.soulName}</div>
            <div style="font-size:12px;margin-top:4px">Đạo Hạnh: <b>${A.specA.daoHanh}</b> · Tỷ lệ: <b style="color:#9A6300">${A.odds.oddsA}×</b></div>
          </div>
          <div style="padding:12px;border-radius:3px;background:#F3E7C9;border:1.5px solid #ff7043">
            <div style="font-size:14px;font-weight:800;color:#9A6300">Cửa B: ${A.specB.name}</div>
            <div style="font-size:12px;color:#524331;margin-top:4px">${realmLabel(A.specB.lv)} · ${A.specB.soulName}</div>
            <div style="font-size:12px;margin-top:4px">Đạo Hạnh: <b>${A.specB.daoHanh}</b> · Tỷ lệ: <b style="color:#9A6300">${A.odds.oddsB}×</b></div>
          </div>
        </div>
        ${A.bet
          ? `<div class="ui-status-banner ui-status-ok">✅ Bạn đã cược <b>${A.bet.amount} Linh Thạch Hạ Phẩm</b> vào cửa <b>${A.bet.side}</b> (ăn ${A.bet.odds}×). Đóng trang để xem trận đấu trực tiếp trên Lôi Đài!</div>`
          : `<div style="padding:12px;border-radius:3px;background:#F3E7C9;border:1px solid rgba(255,217,125,0.3);display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px">
                <label for="betAmt">Tiền cược (10 – ${betCap} Linh Thạch Hạ Phẩm):</label>
                <input type="number" id="betAmt" class="ui-input" min="10" max="${Math.min(myGold, betCap)}" value="${Math.min(50, myGold)}" style="width:120px"> Linh Thạch Hạ Phẩm
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="ui-btn ui-btn-gold" data-bet="A">🎲 Cược Cửa A (${A.odds.oddsA}×)</button>
                <button type="button" class="ui-btn ui-btn-danger" data-bet="B">🎲 Cược Cửa B (${A.odds.oddsB}×)</button>
              </div>
            </div>`}`;
    } else {
      stageHtml = `<div style="padding:16px;border-radius:3px;background:#F3E7C9;border:1.5px solid #ffd97d;text-align:center;font-size:13px">
        🔥 Trận đấu đang diễn ra trực tiếp trên Lôi Đài Thiên Thành! Đóng trang này để theo dõi hai cao thủ tỉ thí.
      </div>`;
    }

    const histHtml = hist.length
      ? hist.slice(0, 18).map((h) => {
          const tStr = new Date(h.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
          if (h.type === 'duel') {
            return `<div class="ui-city-item">
              <div class="ui-city-info">
                <div class="ui-city-name" style="font-size:12px">[${tStr}] ⚔ PK: ${h.player} vs ${h.opponent}</div>
                <div class="ui-city-sub">${h.won ? `<span style="color:#1E6B3A">Thắng (+${h.payout} Linh Thạch Hạ Phẩm)</span>` : '<span style="color:#A8201A">Thua</span>'}</div>
              </div>
            </div>`;
          }
          return `<div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name" style="font-size:12px">[${tStr}] 🎲 ${h.match}</div>
              <div class="ui-city-sub"><b>${h.winner}</b> thắng${h.betAmt ? (h.payout > 0 ? ` · <span style="color:#9A6300">Ăn +${h.payout} Linh Thạch Hạ Phẩm</span>` : ` · Thua -${h.betAmt} Linh Thạch Hạ Phẩm`) : ''}</div>
            </div>
          </div>`;
        }).join('')
      : '<div style="font-size:12px;color:#1B5599;padding:8px">Chưa có lịch sử Lôi Đài.</div>';

    const bodyHtml = `
      <div class="ui-cols-3">
        <section class="ui-panel">
          <div class="ui-panel-title">🏆 Bảng Cao Thủ &amp; Thách Đấu PK</div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;padding:6px 8px;border-radius:3px;background:rgba(255,255,255,0.05)">
            <label for="duelWager">Cược PK (0 = Giao hữu):</label>
            <input type="number" id="duelWager" class="ui-input" min="0" max="${Math.min(myGold, betCap)}" value="0" style="width:92px"> Linh Thạch Hạ Phẩm
          </div>
          <div class="ui-scroll">${fightersHtml}</div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>🎲 Sàn Đấu &amp; Kèo Đặt Cược Trực Tiếp</span>
            <span style="font-size:12px;color:#9A6300">Danh Vọng: <b>${A.fame || 0}</b></span>
          </div>
          <div class="ui-scroll">${stageHtml}</div>
        </section>

        <aside class="ui-panel">
          <div class="ui-panel-title">📜 Lịch Sử Thắng Thua (${hist.length})</div>
          <div class="ui-scroll">${histHtml}</div>
        </aside>
      </div>
    `;

    openPage(G, {
      id: 'arena',
      icon: '⚔️',
      title: 'Lôi Đài Tỉ Thí & Đặt Cược Thiên Thành',
      subtitle: `Danh Vọng: ${A.fame || 0} · Giới hạn cược cảnh giới: ${betCap} Linh Thạch Hạ Phẩm · Phí sàn 5%`,
      theme: 'ink',
      bodyHtml,
      footerLeftHtml: '',
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      reopen: () => openArenaModal(G),
      onMount: (pageEl) => {
        pageEl.onclick = async (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
          audio.playUI();

          if (b.dataset.fight) {
            const f = fighters.find((x) => x.id === b.dataset.fight);
            if (!f) return;
            const wager = Math.max(0, parseInt(pageEl.querySelector('#duelWager')?.value, 10) || 0);
            closeAllPages(G);
            startPlayerArenaDuel(G, f, wager);
            return;
          }
          if (b.dataset.act === 'open_bet') {
            await startSpectatorBettingMatch(G);
            render();
            return;
          }
          if (b.dataset.bet) {
            const amt = parseInt(pageEl.querySelector('#betAmt')?.value, 10) || 0;
            const res = placeSpectatorBet(G, b.dataset.bet, amt);
            if (!res.ok) { G.say(`⚠ ${res.error}`, 3.5); return; }
            closeAllPages(G);
          }
        };
      },
    });
  };

  render();
}
