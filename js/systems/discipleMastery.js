// Hệ Thống Bậc Đệ Tử Sơn Môn (Ngoại Môn -> Nội Môn -> ★ Thân Truyền),
// Khóa Đi Theo (Chỉ Thân Truyền & Con Cái), Thanh Trừng Đệ Tử Ma Khi Mất/Giải Tán Sơn Môn
// & Tự Chữa Lành (Self-Healing) Khi Tải Dữ Liệu Đăng Nhập.

import { audio } from '../core/audio.js';

export const DISCIPLE_RANKS = {
  outer: {
    id: 'outer',
    label: 'Ngoại Môn',
    badge: 'Ngoại Môn',
    color: '#4A3B28',
    bg: '#EFE6CC',
    border: '#B9A478',
    canFollow: false,
  },
  inner: {
    id: 'inner',
    label: 'Nội Môn',
    badge: 'Nội Môn',
    color: '#104B8C',
    bg: '#E3EEF9',
    border: '#5B8DC4',
    canFollow: false,
  },
  personal: {
    id: 'personal',
    label: '★ Thân Truyền',
    badge: '★ Thân Truyền',
    color: '#7A2E05',
    bg: '#FDE8B0',
    border: '#B87414',
    canFollow: true,
  },
};

export const PERSONAL_DISCIPLE_RULES = {
  minLoyalty: 80,
  minContribution: 1000,
  goldCost: 5000,
  innerPromoteMinLv: 12,
  innerPromoteGoldCost: 300,
  allowedQualities: ['spirit', 'earth', 'heaven', 'saint'],
};

export const FOLLOW_LOCK_MSG = 'Chỉ Đệ Tử Thân Truyền hoặc Con Cái mới có thể đi theo ra ngoài lịch luyện.';

export function generateSectId() {
  return `sect_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getActiveSectId(P) {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return null;
  if (!sect.id) {
    sect.id = sect.territoryId ? String(sect.territoryId) : generateSectId();
  }
  return String(sect.id);
}

export function getDiscipleRankDef(rankId) {
  return DISCIPLE_RANKS[rankId] || DISCIPLE_RANKS.outer;
}

export function getMaxPersonalDisciples(sectLv = 1) {
  const lv = Math.max(1, Math.min(5, Math.floor(Number(sectLv) || 1)));
  if (lv >= 5) return 5;
  if (lv >= 3) return 3;
  return 2;
}

export function getMinPersonalDiscipleLv(masterLv = 1) {
  const mLv = Math.max(1, Math.floor(Number(masterLv) || 1));
  if (mLv >= 60) return 30;
  return Math.max(15, Math.min(30, Math.ceil(mLv * 0.5)));
}

export function normalizeDiscipleRecord(d, sectId = null) {
  if (!d || typeof d !== 'object') return null;
  if (!d.rank || !DISCIPLE_RANKS[d.rank]) {
    if (d.role === 'personal') d.rank = 'personal';
    else if (d.role === 'inner') d.rank = 'inner';
    else d.rank = 'outer';
  }
  d.role = d.rank;
  if (!d.sectId && sectId) d.sectId = String(sectId);
  const rawLoy = Number(d.loyalty);
  d.loyalty = Number.isFinite(rawLoy) ? Math.max(0, Math.min(100, Math.round(rawLoy))) : 45;
  const rawContrib = Number(d.contribution);
  d.contribution = Number.isFinite(rawContrib) ? Math.max(0, Math.round(rawContrib)) : 0;
  const rawLv = Number(d.lv);
  d.lv = Number.isFinite(rawLv) && rawLv >= 1 ? Math.floor(rawLv) : 5;
  if (!Array.isArray(d.learnedSkills)) d.learnedSkills = [];
  if (d.rank !== 'personal') d.deployed = false;
  return d;
}

export function ensureSectIdentityAndDisciples(P) {
  const sect = P && P.sect;
  if (!sect || !sect.founded) return null;
  const sid = getActiveSectId(P);
  if (!Array.isArray(sect.disciples)) sect.disciples = [];
  for (const d of sect.disciples) {
    normalizeDiscipleRecord(d, sid);
  }
  return sid;
}

export function canUnitFollowPlayer(P, unit, kind = 'disciple') {
  if (!P || !unit) return { ok: false, reason: FOLLOW_LOCK_MSG };
  if (kind === 'child') {
    if (!unit.stage || unit.stage === 'infant') {
      return { ok: false, reason: 'Hài nhi đang ở giai đoạn Ấu Thơ — chưa thể theo ra ngoài chiến đấu!' };
    }
    return { ok: true };
  }

  // Disciple rules: MUST belong to an active Sect with matching sectId AND hold rank === 'personal'
  if (!P.sect || !P.sect.founded) {
    return { ok: false, reason: 'Bạn hiện không có Sơn Môn — đệ tử cũ không thể tiếp tục đi theo.' };
  }
  const activeSid = getActiveSectId(P);
  if (!unit.sectId || String(unit.sectId) !== String(activeSid)) {
    return { ok: false, reason: 'Đệ tử này không thuộc Sơn Môn hiện tại của bạn.' };
  }
  const inRoster = Array.isArray(P.sect.disciples) && P.sect.disciples.some((x) => x && x.id === unit.id);
  if (!inRoster) {
    return { ok: false, reason: 'Đệ tử không còn trong danh sách Sơn Môn hiện tại.' };
  }
  if (unit.rank !== 'personal') {
    return { ok: false, reason: FOLLOW_LOCK_MSG };
  }
  return { ok: true };
}

export function canPromoteToInnerDisciple(P, d) {
  if (!P || !P.sect || !P.sect.founded || !d) return { ok: false, reason: 'Không tìm thấy đệ tử.' };
  const sid = ensureSectIdentityAndDisciples(P);
  if (d.rank !== 'outer') return { ok: false, reason: 'Đệ tử này đã từ bậc Nội Môn trở lên.' };
  if (String(d.sectId) !== String(sid)) return { ok: false, reason: 'Đệ tử không thuộc Sơn Môn hiện tại.' };
  const needLv = PERSONAL_DISCIPLE_RULES.innerPromoteMinLv;
  const cost = PERSONAL_DISCIPLE_RULES.innerPromoteGoldCost;
  if ((d.lv || 1) < needLv) {
    return { ok: false, reason: `Cần đệ tử đạt tối thiểu Cấp ${needLv} (hiện Lv.${d.lv || 1}) để thăng bậc Nội Môn.` };
  }
  if ((P.gold || 0) < cost) {
    return { ok: false, reason: `Cần ${cost.toLocaleString('vi-VN')} Linh Thạch lễ phong bậc Nội Môn.` };
  }
  return { ok: true, needLv, cost };
}

export function promoteToInnerDisciple(G, discipleId) {
  const P = G && G.P ? G.P : G;
  if (!P || !P.sect || !P.sect.founded) return { ok: false, error: 'Chưa lập Sơn Môn.' };
  const d = (P.sect.disciples || []).find((x) => x.id === discipleId);
  if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
  const chk = canPromoteToInnerDisciple(P, d);
  if (!chk.ok) return { ok: false, error: chk.reason };

  P.gold -= chk.cost;
  d.rank = 'inner';
  d.role = 'inner';
  d.loyalty = Math.min(100, (d.loyalty || 45) + 10);
  d.atk = Math.round((d.atk || 30) * 1.12);
  d.hp = Math.round((d.hp || 200) * 1.12);
  d.mhp = d.hp;
  audio.playLevelUp?.();
  if (G && G.P) {
    G.scheduleDebouncedSave?.('promote_inner_disciple', 1500) || G.autoSave?.();
  }
  return { ok: true, disciple: d };
}

export function evaluatePersonalDiscipleEligibility(P, d) {
  const sect = P && P.sect;
  const activeSid = sect && sect.founded ? ensureSectIdentityAndDisciples(P) : null;
  const minLv = getMinPersonalDiscipleLv(P?.lv || 1);
  const maxPersonal = getMaxPersonalDisciples(sect?.level || 1);
  const currentPersonal = Array.isArray(sect?.disciples)
    ? sect.disciples.filter((x) => x && x.rank === 'personal' && String(x.sectId) === String(activeSid)).length
    : 0;

  if (!d || !sect || !sect.founded) {
    return {
      ok: false,
      alreadyPersonal: false,
      minLv,
      currentPersonal,
      maxPersonal,
      underCap: currentPersonal < maxPersonal,
      checks: [],
      error: 'Không có Sơn Môn hoặc đệ tử hợp lệ.',
    };
  }

  normalizeDiscipleRecord(d, activeSid);
  const alreadyPersonal = d.rank === 'personal';

  const cond1Ok = d.rank === 'inner' && String(d.sectId) === String(activeSid);
  const cond1Detail = alreadyPersonal
    ? 'Đã là Đệ Tử Thân Truyền'
    : (d.rank === 'outer' ? 'Hiện là Ngoại Môn — cần thăng lên Nội Môn trước' : (String(d.sectId) !== String(activeSid) ? 'Không thuộc Sơn Môn hiện tại' : 'Đạt bậc Nội Môn'));

  const qualOk = PERSONAL_DISCIPLE_RULES.allowedQualities.includes(d.quality);
  const lvOk = (d.lv || 1) >= minLv;
  const cond2Ok = qualOk && lvOk;
  const qualText = qualOk ? 'Phẩm chất đạt' : 'Phẩm Phàm (cần từ Linh Phẩm trở lên)';
  const lvText = lvOk ? `Lv.${d.lv}/${minLv}` : `Lv.${d.lv}/${minLv} (thiếu ${minLv - d.lv} cấp)`;
  const cond2Detail = `${qualText} · ${lvText}`;

  const loy = d.loyalty || 0;
  const cond3Ok = loy >= PERSONAL_DISCIPLE_RULES.minLoyalty;
  const cond3Detail = cond3Ok
    ? `${loy}/${PERSONAL_DISCIPLE_RULES.minLoyalty} (Đạt)`
    : `${loy}/${PERSONAL_DISCIPLE_RULES.minLoyalty} (thiếu ${PERSONAL_DISCIPLE_RULES.minLoyalty - loy})`;

  const contrib = d.contribution || 0;
  const gold = Math.floor(P.gold || 0);
  const contribOk = contrib >= PERSONAL_DISCIPLE_RULES.minContribution;
  const goldOk = gold >= PERSONAL_DISCIPLE_RULES.goldCost;
  const cond4Ok = contribOk && goldOk;
  const cond4Detail = `Cống hiến ${contrib.toLocaleString('vi-VN')}/${PERSONAL_DISCIPLE_RULES.minContribution.toLocaleString('vi-VN')} · Lễ phẩm ${gold.toLocaleString('vi-VN')}/${PERSONAL_DISCIPLE_RULES.goldCost.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm`;

  const underCap = currentPersonal < maxPersonal;

  const checks = [
    { key: 'rank', label: '1. Bậc Nội Môn & thuộc Sơn Môn', ok: cond1Ok, detail: cond1Detail },
    { key: 'quality_lv', label: `2. Phẩm ≥ Linh Phẩm & Cấp ≥ ${minLv}`, ok: cond2Ok, detail: cond2Detail },
    { key: 'loyalty', label: `3. Độ Trung Thành ≥ ${PERSONAL_DISCIPLE_RULES.minLoyalty}/100`, ok: cond3Ok, detail: cond3Detail },
    { key: 'contrib_gold', label: `4. Cống hiến ≥ 1.000 & 5.000 Linh Thạch Hạ Phẩm`, ok: cond4Ok, detail: cond4Detail },
  ];

  const allMet = !alreadyPersonal && cond1Ok && cond2Ok && cond3Ok && cond4Ok && underCap;
  let error = null;
  if (alreadyPersonal) error = 'Đệ tử này đã là Đệ Tử Thân Truyền!';
  else if (!underCap) error = `Sơn Môn Cấp ${sect.level} chỉ được phong tối đa ${maxPersonal} Đệ Tử Thân Truyền (hiện ${currentPersonal}/${maxPersonal}). Hãy nâng cấp Đại Điện!`;
  else if (!cond1Ok) error = `Chưa đạt điều kiện 1: ${cond1Detail}.`;
  else if (!cond2Ok) error = `Chưa đạt điều kiện 2: ${cond2Detail}.`;
  else if (!cond3Ok) error = `Chưa đạt điều kiện 3: Trung thành ${cond3Detail}.`;
  else if (!cond4Ok) error = `Chưa đạt điều kiện 4: ${cond4Detail}.`;

  return {
    ok: allMet,
    alreadyPersonal,
    minLv,
    currentPersonal,
    maxPersonal,
    underCap,
    metCount: checks.filter((c) => c.ok).length,
    checks,
    error,
  };
}

export function promoteToPersonalDisciple(G, discipleId) {
  const P = G && G.P ? G.P : G;
  if (!P || !P.sect || !P.sect.founded) return { ok: false, error: 'Chưa lập Sơn Môn.' };
  const d = (P.sect.disciples || []).find((x) => x.id === discipleId);
  if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };

  const ev = evaluatePersonalDiscipleEligibility(P, d);
  if (!ev.ok) return { ok: false, error: ev.error, eligibility: ev };

  P.gold -= PERSONAL_DISCIPLE_RULES.goldCost;
  d.rank = 'personal';
  d.role = 'personal';
  d.promotedPersonalAt = Date.now();
  d.atk = Math.round((d.atk || 40) * 1.18);
  d.hp = Math.round((d.hp || 260) * 1.18);
  d.mhp = d.hp;

  if (G && Array.isArray(G.FX) && G.P) {
    G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 120, c: '#ffd54f', life: 0.9, m: 0.9 });
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 42, txt: `★ Truyền Y Bát: ${d.name} thành Đệ Tử Thân Truyền!`, c: '#ffd54f', life: 1.8, m: 1.8 });
  }
  audio.playLevelUp?.();
  if (G && G.P) {
    G.say?.(`★ Đã truyền Y Bát! ${d.name} chính thức trở thành Đệ Tử Thân Truyền và có thể theo bạn ra ngoài lịch luyện!`, 5);
    G.saveNowMilestone?.('promote_personal_disciple') || G.autoSave?.();
  }
  return { ok: true, disciple: d, currentPersonal: ev.currentPersonal + 1, maxPersonal: ev.maxPersonal };
}

/**
 * Centralized cleanup when a player dissolves their Sect OR loses their Open-World Sect
 * via capture/destruction. IMMEDIATELY removes all old Sect disciples from following/retinue/HUD
 * while preserving Family Children 100% intact!
 */
export function purgeAllSectDisciplesOnSectLost(G, reason = 'sect_lost') {
  if (!G || !G.P) return { purgedCount: 0, keptChildrenCount: 0, reason };
  const P = G.P;
  const oldDiscipleIds = new Set();

  if (P.sect && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.id) oldDiscipleIds.add(d.id);
      if (d) d.deployed = false;
    }
    P.sect.disciples = [];
  }

  let purgedRetinue = 0;
  if (Array.isArray(G.retinue)) {
    const kept = [];
    for (const r of G.retinue) {
      if (!r) continue;
      if (r.kind === 'disciple' || oldDiscipleIds.has(r.id)) {
        purgedRetinue++;
      } else {
        kept.push(r);
      }
    }
    G.retinue = kept;
  }

  const validChildIds = new Set(
    (P.family && Array.isArray(P.family.children) ? P.family.children : [])
      .filter((ch) => ch && ch.stage && ch.stage !== 'infant' && ch.deployed)
      .map((ch) => ch.id),
  );

  if (Array.isArray(P.activeFollowingIds)) {
    P.activeFollowingIds = P.activeFollowingIds.filter((id) => validChildIds.has(id));
  } else {
    P.activeFollowingIds = [...validChildIds];
  }

  P.sect = null;
  if (G.inSect) {
    G.inSect = false;
    if (G._sectReturnPos) {
      P.x = G._sectReturnPos.x;
      P.y = G._sectReturnPos.y;
    } else {
      P.x = 560;
      P.y = 560;
    }
  }

  if (typeof G.syncCompanions === 'function') {
    G.syncCompanions();
  }

  return {
    purgedCount: Math.max(oldDiscipleIds.size, purgedRetinue),
    keptChildrenCount: validChildIds.size,
    reason,
  };
}

/**
 * Self-Healing Validation run automatically on EVERY Login / Save Load BEFORE first gameplay frame:
 * - Strips any ghost disciples if player has no active Sect, mismatched sectId, missing from roster, or rank !== 'personal'.
 * - Preserves valid deployed Family Children (never tied to Sect).
 * - Syncs P.activeFollowingIds cleanly to match actual valid deployed companions.
 */
export function sanitizeFollowingCompanionsOnLoad(G) {
  if (!G || !G.P) return { strippedDisciples: 0, validFollowingIds: [] };
  const P = G.P;
  let strippedDisciples = 0;

  if (!P.sect || !P.sect.founded) {
    if (P.sect && Array.isArray(P.sect.disciples)) {
      strippedDisciples += P.sect.disciples.filter((d) => d && d.deployed).length;
      P.sect.disciples.forEach((d) => { if (d) d.deployed = false; });
    }
    if (Array.isArray(G.retinue)) {
      const before = G.retinue.length;
      G.retinue = G.retinue.filter((r) => r && r.kind !== 'disciple');
      strippedDisciples += Math.max(0, before - G.retinue.length);
    }
  } else {
    const activeSid = getActiveSectId(P);
    if (!Array.isArray(P.sect.disciples)) P.sect.disciples = [];
    const cleanDisciples = [];
    for (const d of P.sect.disciples) {
      if (!d) continue;
      const wasDeployed = !!d.deployed;
      if (d.sectId && String(d.sectId) !== String(activeSid)) {
        strippedDisciples++;
        continue; // Ghost disciple from a previous/other Sect!
      }
      normalizeDiscipleRecord(d, activeSid);
      d.sectId = activeSid;
      if (wasDeployed && d.rank !== 'personal') {
        d.deployed = false;
        strippedDisciples++;
      }
      cleanDisciples.push(d);
    }
    P.sect.disciples = cleanDisciples;
  }

  // Re-apply saved activeFollowingIds ONLY for units that pass strict eligibility
  const savedIds = Array.isArray(P.activeFollowingIds) ? new Set(P.activeFollowingIds) : null;
  if (savedIds && savedIds.size > 0) {
    if (P.sect && P.sect.founded && Array.isArray(P.sect.disciples)) {
      for (const d of P.sect.disciples) {
        if (savedIds.has(d.id) && canUnitFollowPlayer(P, d, 'disciple').ok) {
          d.deployed = true;
        }
      }
    }
    if (P.family && Array.isArray(P.family.children)) {
      for (const ch of P.family.children) {
        if (savedIds.has(ch.id) && canUnitFollowPlayer(P, ch, 'child').ok) {
          ch.deployed = true;
        }
      }
    }
  }

  // Build authoritative activeFollowingIds list (Personal Disciples + valid Children, max 3)
  const validIds = [];
  if (P.sect && P.sect.founded && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d.deployed && canUnitFollowPlayer(P, d, 'disciple').ok) {
        if (validIds.length < 3) validIds.push(d.id);
        else d.deployed = false;
      } else if (d.deployed) {
        d.deployed = false;
        strippedDisciples++;
      }
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch.deployed && canUnitFollowPlayer(P, ch, 'child').ok) {
        if (validIds.length < 3) validIds.push(ch.id);
        else ch.deployed = false;
      } else if (ch.deployed) {
        ch.deployed = false;
      }
    }
  }

  P.activeFollowingIds = validIds;
  return { strippedDisciples, validFollowingIds: validIds };
}
