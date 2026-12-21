// Hệ Thống Thương Tổn Căn Cốt (Tẩu Hỏa Nhập Ma) & Phế Bỏ Công Pháp Học Lại Từ Đầu — Giai đoạn 3 (v18)
import { realmLabel } from '../config/constants.js';
import { MANUALS_300_BY_ID } from '../config/manuals300.js';
import { DIVINE_MANUALS_BY_ID } from '../config/divineManuals50.js';

// Xung khắc ngũ hành & bản mệnh
export const ELEMENT_CONFLICTS = {
  Băng: ['Hỏa', 'Huyết'],
  Hỏa: ['Băng', 'Thủy'],
  Thủy: ['Hỏa', 'Thổ'],
  Thổ: ['Mộc', 'Thủy'],
  Mộc: ['Kim', 'Thổ'],
  Kim: ['Hỏa', 'Mộc'],
  Quang: ['Ám', 'Độc', 'Huyết'],
  Ám: ['Quang'],
  Độc: ['Quang'],
  Huyết: ['Quang', 'Băng'],
};

const FACTION_ELEMENT_MAP = {
  lamnganthao: 'Mộc',
  haothienchuy: 'Thổ',
  hoaphuonghoang: 'Hỏa',
  thatsatkiem: 'Kim',
  uminhlinhmieu: 'Ám',
  cuubaoluuly: 'Quang',
  thaicuc: 'Hỗn Nguyên',
  hanbang: 'Băng',
  cuutieuloi: 'Lôi',
  vandoc: 'Độc',
  huyetsat: 'Huyết',
  thanhphong: 'Phong',
  kimcuong: 'Quang',
  tinhthan: 'Hồn',
  khoiloi: 'Kim',
  nguthu: 'Mộc',
  amluat: 'Hồn',
  quycoc: 'Ám',
  longtoc: 'Hỏa',
  thienco: 'Quang',
  cothuvien: 'Quang',
  hondon: 'Hỗn Nguyên',
  duocvuong: 'Mộc',
};

const RIGHTEOUS_FACTIONS = new Set(['kimcuong', 'cuubaoluuly', 'cothuvien', 'thienco', 'duocvuong']);

export function getFactionInnateElement(faction) {
  if (!faction) return 'Hỗn Nguyên';
  return FACTION_ELEMENT_MAP[faction.id] || 'Hỗn Nguyên';
}

export function hasHonNguyenHarmonizer(P) {
  if (!P || !Array.isArray(P.learnedSkills)) return false;
  return P.learnedSkills.some((id) => {
    const m = MANUALS_300_BY_ID[id] || DIVINE_MANUALS_BY_ID[id];
    return m && m.element === 'Hỗn Nguyên' && m.kind === 'passive';
  });
}

/**
 * Kiểm tra rủi ro Thương Tổn Căn Cốt khi học một công pháp bất kỳ.
 */
export function evaluateManualRisk(P, faction, manual) {
  const reasons = [];
  if (!manual) return { risky: false, reasons, warningText: '' };

  const facElem = getFactionInnateElement(faction);
  const manElem = manual.element || 'Hỗn Nguyên';

  // 1. Xung khắc hệ / bản mệnh
  const conflicts = ELEMENT_CONFLICTS[facElem] || [];
  if (manElem !== 'Hỗn Nguyên' && facElem !== 'Hỗn Nguyên') {
    if (conflicts.includes(manElem)) {
      reasons.push(`Xung khắc bản mệnh: Phái hệ ${facElem} cố tu luyện công pháp hệ ${manElem}.`);
    }
  }
  if (faction && RIGHTEOUS_FACTIONS.has(faction.id) && (manual.alignment === 'cam' || manElem === 'Độc' || manElem === 'Huyết')) {
    reasons.push(`Tương khắc chính-tà: Chính đạo (${faction.n}) tu luyện tà/cấm công (${manual.n}).`);
  }

  // 2. Cấm thuật gây tổn hại cơ thể
  if (manual.alignment === 'cam' || (manual.bodyHarm && manual.bodyHarm > 0)) {
    reasons.push(`Cấm Thuật phản phệ: [${manual.n}] mang nhãn Tổn Hại Căn Cốt.`);
  }

  // 3. Học hỗn tạp >= 4 hệ nguyên tố xung khắc nhau mà không có Tâm Pháp Hỗn Nguyên điều hòa
  if (!hasHonNguyenHarmonizer(P)) {
    const elemSet = new Set();
    if (facElem !== 'Hỗn Nguyên') elemSet.add(facElem);
    if (manElem !== 'Hỗn Nguyên') elemSet.add(manElem);
    for (const id of (P?.learnedSkills || [])) {
      const m = MANUALS_300_BY_ID[id] || DIVINE_MANUALS_BY_ID[id];
      if (m && m.element && m.element !== 'Hỗn Nguyên') elemSet.add(m.element);
    }
    if (elemSet.size >= 4) {
      reasons.push(`Kinh mạch hỗn loạn: Tích tụ ${elemSet.size} hệ nguyên tố khác nhau (${[...elemSet].join(', ')}) mà không có Tâm Pháp Hỗn Nguyên điều hòa.`);
    }
  }

  return {
    risky: reasons.length > 0,
    reasons,
    warningText: reasons.length
      ? `⚠ CẢNH BÁO TẨU HỎA NHẬP MA:\n- ${reasons.join('\n- ')}\nNếu cố chấp học sẽ bị Thương Tổn Căn Cốt (-30% HP, -25% Công, -50% tốc độ thiền, phản phệ 5% máu khi tung chiêu) và CHỈ Đan SỬ THI hoặc CẤP THẦN mới chữa được!`
      : '',
  };
}

export function hasRootBoneInjury(P) {
  return Boolean(P && P.rootBoneInjury && P.rootBoneInjury.active);
}

export function applyRootBoneInjury(P, reasons = []) {
  if (!P) return null;
  const prevReasons = (P.rootBoneInjury && Array.isArray(P.rootBoneInjury.reasons)) ? P.rootBoneInjury.reasons : [];
  const merged = [...new Set([...prevReasons, ...reasons])];
  P.rootBoneInjury = {
    active: true,
    since: (P.rootBoneInjury && P.rootBoneInjury.since) || Date.now(),
    reasons: merged.length ? merged : ['Tẩu hỏa nhập ma do học công pháp xung khắc'],
    severity: Math.min(3, (P.rootBoneInjury?.severity || 0) + 1),
  };
  return P.rootBoneInjury;
}

export function getRootBonePenalties(P) {
  if (!hasRootBoneInjury(P)) {
    return { active: false, hpMult: 1, atkMult: 1, meditationMult: 1, backlashChance: 0, backlashHpPct: 0 };
  }
  return {
    active: true,
    hpMult: 0.70,          // -30% HP tối đa
    atkMult: 0.75,         // -25% Công Kích & Pháp Công
    meditationMult: 0.50,  // -50% tốc độ hấp thụ Tu Vi khi thiền
    backlashChance: 0.18,  // Thỉnh thoảng phản phệ khi tung chiêu
    backlashHpPct: 0.05,   // Mất 5% máu tối đa khi phản phệ
  };
}

/**
 * CHỈ Đan Dược phẩm chất SỬ THI (epic / supreme, tier >= 4) hoặc CẤP THẦN (divine, tier >= 5)
 * mới có thể chữa khỏi Thương Tổn Căn Cốt. Đan Thường / Cấp Cao (waste, low, mid, high) TUYỆT ĐỐI KHÔNG chữa được!
 */
export function isEpicOrDivinePill(pillOrQuality) {
  if (!pillOrQuality) return false;
  if (typeof pillOrQuality === 'string') {
    const q = pillOrQuality.toLowerCase();
    return q === 'epic' || q === 'supreme' || q === 'divine' || q === 'su_thi' || q === 'cap_than';
  }
  const qId = String(pillOrQuality.qualityId || pillOrQuality.quality || pillOrQuality.rarity || '').toLowerCase();
  const tier = Number(pillOrQuality.qualityTier ?? pillOrQuality.tier ?? -1);
  if (tier >= 4) return true;
  return qId === 'epic' || qId === 'supreme' || qId === 'divine' || qId === 'su_thi' || qId === 'cap_than';
}

export function tryCureRootBoneWithPill(P, pillOrQuality) {
  if (!P) return { cured: false, error: 'Không tìm thấy nhân vật.' };
  if (!hasRootBoneInjury(P)) {
    return { cured: false, notInjured: true, message: 'Căn cốt hiện đang khỏe mạnh, không bị thương tổn.' };
  }
  if (!isEpicOrDivinePill(pillOrQuality)) {
    return {
      cured: false,
      insufficientQuality: true,
      error: 'Đan dược phẩm chất quá thấp! Thương Tổn Căn Cốt CHỈ có thể chữa bằng Đan chữa thương / Tẩy Tủy phẩm SỬ THI (Cực Phẩm) hoặc CẤP THẦN trở lên!',
    };
  }
  P.rootBoneInjury = null;
  return {
    cured: true,
    message: '✨ Linh lực Đan Sử Thi / Cấp Thần đã hàn gắn hoàn toàn vết nứt kinh mạch! Trạng thái Thương Tổn Căn Cốt đã được hóa giải!',
  };
}

/**
 * Phế Bỏ Công Pháp — Học Lại Từ Đầu:
 * - Xóa sạch toàn bộ công pháp học thêm/chéo, trả về đúng bộ chiêu mặc định cơ bản của Phái (giải phóng kho 15 ô).
 * - PHẠT BẮT BUỘC: Tụt thẳng 1 Đại Cảnh Giới (-9 tầng; nếu đang ở Luyện Khí tầng 1–9 thì tụt về Luyện Khí tầng 1).
 * - Giữ nguyên túi đồ, trang bị, linh thạch, gia viên, sơn môn, đệ tử, gia đình, thú cưỡi.
 * - KHÔNG tự xóa debuff Thương Tổn Căn Cốt (vẫn phải uống Đan Sử Thi/Thần).
 */
export function abolishSkillsAndRelearn(G, recalcFn = null) {
  const P = G && G.P;
  const sp = G && G.sp;
  if (!P) return { ok: false, error: 'Không tìm thấy nhân vật.' };

  const oldLv = P.lv || 1;
  const oldRealm = realmLabel(oldLv);
  const newLv = oldLv > 9 ? Math.max(1, oldLv - 9) : 1;
  const newRealm = realmLabel(newLv);

  // Drop 1 full Major Realm
  P.lv = newLv;
  P.xp = 0;

  // Wipe learned skills back to clean starter faction basics (first 3 active skills of current faction)
  const starterSkills = (sp && Array.isArray(sp.sk)) ? sp.sk.slice(0, 3).map((s) => s.id) : [];
  P.learnedSkills = [...starterSkills];
  P.equippedSkills = [
    starterSkills[0] || null,
    starterSkills[1] || null,
    starterSkills[2] || null,
    null, null, null, null,
  ];
  P.cd = [0, 0, 0, 0, 0, 0, 0];

  if (typeof recalcFn === 'function') recalcFn(P);
  P.hp = Math.min(P.hp, P.mhp || P.hp);
  P.mp = Math.min(P.mp, P.mmp || P.mp);

  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: P.x, y: P.y, r: 160, c: '#ef4444', life: 0.9, m: 0.9 });
    G.FX.push({ k: 't', x: P.x, y: P.y - 44, txt: `💥 Phế Bỏ Công Pháp · Tụt về ${newRealm}!`, c: '#ff5252', life: 2.2, m: 2.2 });
  }
  const msg = `Đã Phế Bỏ toàn bộ công pháp để học lại từ đầu! Cảnh giới tụt 1 Đại Cảnh Giới: ${oldRealm} → ${newRealm}.` +
    (hasRootBoneInjury(P) ? ' (Lưu ý: Vết thương Căn Cốt vẫn cần Đan Sử Thi / Cấp Thần để chữa dứt điểm!)' : '');
  if (typeof G.say === 'function') G.say(msg, 5.0);
  if (typeof G.autoSave === 'function') G.autoSave();

  return {
    ok: true,
    oldLv,
    newLv,
    oldRealm,
    newRealm,
    learnedCount: P.learnedSkills.length,
    rootBoneStillInjured: hasRootBoneInjury(P),
    message: msg,
  };
}
