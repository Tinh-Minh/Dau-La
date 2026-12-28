import { openPage, showToast } from '../core/uiManager.js';
import { upgradeCompanionRealm, getCompanionRealmUpgradeCost } from './companionTrain.js';
import { openCompanionAlchemyModal } from './companionAlchemy.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { getQualityDef } from './sectSystem.js';
import { getMaxSkillsForQuality, openSkillTeachingModal } from './skillTeaching.js';
import { adjustNpcSentiment } from './npcMemory.js';

export const FAMILY_WISHES = [
  { id: 'tea', label: 'Muốn cùng uống trà ngắm trăng sân Gia Viên', cost: 25, moodGain: 22, xpGain: 30 },
  { id: 'arena', label: 'Muốn đi xem cao thủ tỉ thí trên Lôi Đài', cost: 35, moodGain: 26, xpGain: 40 },
  { id: 'noodle', label: 'Thèm Mì Trường Thọ nóng hổi ở Quán Thanh Vân', cost: 30, moodGain: 24, xpGain: 35 },
  { id: 'river', label: 'Muốn ra bờ sông câu cá thư giãn cùng gia đình', cost: 20, moodGain: 20, xpGain: 30 },
];

function rollFamilyWish(rng = Math.random) {
  return FAMILY_WISHES[Math.floor(rng() * FAMILY_WISHES.length)];
}

export const MAX_CHILDREN = 3;

export const CHILD_STAGES = {
  infant: { label: 'Ấu Thơ (Giai đoạn 1)', nextStage: 'youth', xpNeeded: 100 },
  youth: { label: 'Thiếu Niên (Giai đoạn 2)', nextStage: 'adult', xpNeeded: 200 },
  adult: { label: 'Trưởng Thành (Giai đoạn 3)', nextStage: null, xpNeeded: 0 },
};

export function getChildSprite(child) {
  const g = child.gender === 'female' ? 'girl' : 'boy';
  const st = child.stage || 'infant';
  return `child_${g}_${st}`;
}

export function ensureFamilyState(P) {
  if (!P.family || typeof P.family !== 'object') {
    P.family = {
      spouse: null, // { name, sprite, marriedAt }
      children: [],
    };
  }
  if (!Array.isArray(P.family.children)) P.family.children = [];
  if (P.family.spouse) {
    if (P.family.spouse.mood == null) P.family.spouse.mood = 80;
    if (!P.family.spouse.wish) P.family.spouse.wish = rollFamilyWish();
  }
  P.family.children.forEach((c) => {
    if (c.mood == null) c.mood = 85;
    if (!c.wish) c.wish = rollFamilyWish();
  });
  return P.family;
}

export function careForSpouse(G, goldCost = 35) {
  const P = G && G.P;
  const fam = ensureFamilyState(P);
  if (!fam.spouse) return { ok: false, error: 'Chưa kết Đạo Lữ.' };
  if ((P.gold || 0) < goldCost) return { ok: false, error: `Cần ${goldCost} Linh Thạch chuẩn bị quà/món ngon cho Đạo Lữ.` };
  P.gold -= goldCost;
  const w = fam.spouse.wish || rollFamilyWish();
  fam.spouse.mood = Math.min(100, (fam.spouse.mood ?? 80) + w.moodGain);
  fam.spouse.lastCareTs = Date.now();
  adjustNpcSentiment(P, fam.spouse.name, 25, 'family_care', `Thực hiện tâm nguyện: ${w.label}`, G.worldClock, true);
  fam.spouse.wish = rollFamilyWish();
  audio.playLevelUp?.();
  if (G.autoSave) G.autoSave();
  return { ok: true, mood: fam.spouse.mood, fulfilled: w.label, nextWish: fam.spouse.wish };
}

export function fulfillChildWish(G, childId) {
  const P = G && G.P;
  const fam = ensureFamilyState(P);
  const child = fam.children.find((c) => c.id === childId);
  if (!child) return { ok: false, error: 'Không tìm thấy con.' };
  const w = child.wish || rollFamilyWish();
  if ((P.gold || 0) < w.cost) return { ok: false, error: `Cần ${w.cost} Linh Thạch để hoàn thành mong ước của ${child.name}.` };
  P.gold -= w.cost;
  child.mood = Math.min(100, (child.mood ?? 85) + w.moodGain);
  child.xp = (child.xp || 0) + w.xpGain;
  child.wish = rollFamilyWish();
  audio.playPickup?.();
  if (G.autoSave) G.autoSave();
  return { ok: true, child, fulfilled: w.label, mood: child.mood, xpGain: w.xpGain };
}

export function canMarryNpc(P, npcName) {
  const fam = ensureFamilyState(P);
  if (fam.spouse) return { ok: false, error: `Bạn đã kết Đạo Lữ với ${fam.spouse.name} rồi.` };
  const rec = P.relationships && P.relationships[npcName];
  if (!rec || (rec.score || 0) < 900) {
    return { ok: false, error: `Cần Hảo Cảm với ${npcName} đạt mốc Tâm Đầu Ý Hợp (≥ 900/1000).` };
  }
  if (!P.homestead || (P.homestead.houseTier || 0) < 2) {
    return { ok: false, error: 'Cần sở hữu Gia Viên Nhà Cấp 2 (Thanh Trúc Mộc Ốc) trở lên mới có thể rước Đạo Lữ!' };
  }
  return { ok: true };
}

export function marryNpc(G, npcName, npcSprite = 'npc_tieu_nguyet') {
  const P = G && G.P;
  const check = canMarryNpc(P, npcName);
  if (!check.ok) return check;
  const fam = ensureFamilyState(P);
  fam.spouse = { name: npcName, sprite: npcSprite, marriedAt: Date.now(), mood: 95, wish: rollFamilyWish() };
  // Wedding fireworks VFX!
  if (Array.isArray(G.FX)) {
    for (let i = 0; i < 6; i++) {
      G.FX.push({
        k: 'r',
        x: P.x + (Math.random() - 0.5) * 140,
        y: P.y + (Math.random() - 0.5) * 100,
        r: 75 + Math.random() * 45,
        c: i % 2 === 0 ? '#ff5252' : '#ffd54f',
        life: 0.9, m: 0.9,
      });
    }
    G.FX.push({ k: 't', x: P.x, y: P.y - 38, txt: `💖 Lễ Thành Thân: ${P.name} ❤ ${npcName}!`, c: '#ff80ab', life: 2.0, m: 2.0 });
  }
  audio.playLevelUp?.();
  if (G.autoSave) G.autoSave();
  return { ok: true, spouse: fam.spouse };
}

export function haveChild(G, childName, forcedGender = null, rng = Math.random) {
  const P = G && G.P;
  const fam = ensureFamilyState(P);
  if (!fam.spouse) return { ok: false, error: 'Hãy Kết Đạo Lữ trước khi sinh con!' };
  if (fam.children.length >= MAX_CHILDREN) {
    return { ok: false, error: `Gia đình đã có tối đa ${MAX_CHILDREN} người con!` };
  }

  const gender = forcedGender || (rng() < 0.5 ? 'male' : 'female');
  // Bloodline inheritance & mutation based on parent level!
  const mutationRoll = rng() + Math.min(0.25, (P.lv || 1) * 0.004);
  let quality = 'spirit';
  let bloodline = 'Huyết Mạch Tu Tiên';
  if (mutationRoll >= 0.95) { quality = 'saint'; bloodline = 'Đột Biến: Song Sinh Võ Hồn Thánh Thể!'; }
  else if (mutationRoll >= 0.78) { quality = 'heaven'; bloodline = 'Đột Biến: Thiên Phẩm Đan Võ Song Tuyệt!'; }
  else if (mutationRoll >= 0.48) { quality = 'earth'; bloodline = 'Kế Thừa Địa Phẩm Linh Căn'; }

  const qDef = getQualityDef(quality);
  const child = {
    id: `child_${Date.now().toString(36)}_${fam.children.length + 1}`,
    name: (childName || (gender === 'male' ? 'Tiểu Phong' : 'Tiểu Dao')).trim().slice(0, 20),
    gender,
    stage: 'infant', // infant -> youth -> adult
    growthXp: 0,
    quality,
    bloodline,
    lv: Math.max(5, Math.floor((P.lv || 10) * 0.45)),
    atk: Math.round(30 + (P.lv || 10) * 3.5 * qDef.trainMult),
    hp: Math.round(220 + (P.lv || 10) * 24 * qDef.trainMult),
    learnedSkills: [],
    deployed: false,
    isDeputy: false,
    bornAt: Date.now(),
  };

  fam.children.push(child);
  audio.playLevelUp?.();
  if (G.autoSave) G.autoSave();
  return { ok: true, child };
}

export function nurtureChild(G, childId, boostXp = 60, goldCost = 40) {
  const P = G && G.P;
  const fam = ensureFamilyState(P);
  const child = fam.children.find((c) => c.id === childId);
  if (!child) return { ok: false, error: 'Không tìm thấy con.' };
  const st = CHILD_STAGES[child.stage];
  if (!st || !st.nextStage) return { ok: false, error: `${child.name} đã trưởng thành hoàn toàn!` };
  if ((P.gold || 0) < goldCost) return { ok: false, error: `Cần ${goldCost} Linh Thạch mua Linh Nhũ / Đan Bồi Dưỡng.` };

  P.gold -= goldCost;
  child.growthXp = (child.growthXp || 0) + boostXp;
  let grewUp = false;
  if (child.growthXp >= st.xpNeeded) {
    child.growthXp = 0;
    child.stage = st.nextStage;
    child.lv += 10;
    const qDef = getQualityDef(child.quality);
    child.atk = Math.round(child.atk + 38 * qDef.trainMult);
    child.hp = Math.round(child.hp + 260 * qDef.trainMult);
    grewUp = true;
    audio.playLevelUp?.();
  } else {
    audio.playPickup?.();
  }
  if (G.autoSave) G.autoSave();
  return { ok: true, child, grewUp, newStage: child.stage };
}

export function toggleDeployChild(P, childId) {
  const fam = ensureFamilyState(P);
  const child = fam.children.find((c) => c.id === childId);
  if (!child) return { ok: false, error: 'Không tìm thấy con.' };
  if (child.stage === 'infant') return { ok: false, error: `${child.name} đang ở giai đoạn Ấu Thơ, hãy nuôi tới Thiếu Niên mới có thể xuất chiến!` };
  if (!child.deployed) {
    const curDeployed = (fam.children || []).filter((c) => c && c.stage !== 'infant' && c.deployed).length
      + (P.sect && P.sect.founded && Array.isArray(P.sect.disciples)
        ? P.sect.disciples.filter((d) => d && d.deployed && d.rank === 'personal').length
        : 0);
    if (curDeployed >= 3) {
      return { ok: false, error: 'Chỉ có thể dẫn tối đa 3 đồng hành (Đệ Tử Thân Truyền + Con Cái) ra ngoài cùng lúc!' };
    }
  }
  child.deployed = !child.deployed;
  const activeIds = [];
  if (P.sect && P.sect.founded && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.deployed && d.rank === 'personal') activeIds.push(d.id);
    }
  }
  for (const c of fam.children) {
    if (c && c.stage !== 'infant' && c.deployed) activeIds.push(c.id);
  }
  P.activeFollowingIds = activeIds.slice(0, 3);
  return { ok: true, deployed: child.deployed };
}

export function appointChildAsDeputy(P, childId) {
  const fam = ensureFamilyState(P);
  const child = fam.children.find((c) => c.id === childId);
  if (!child || child.stage !== 'adult') return { ok: false, error: 'Con cần Trưởng Thành để nhậm chức Phó Tông Chủ!' };
  if (!P.sect || !P.sect.founded) return { ok: false, error: 'Cần lập Sơn Môn trước!' };
  fam.children.forEach((c) => { c.isDeputy = false; });
  child.isDeputy = true;
  P.sect.deputyChildId = child.id;
  return { ok: true, child };
}

export function renderFamilyInHomestead(ctx, G, now) {
  const fam = G.P && G.P.family;
  if (!fam) return;
  // Render Spouse at courtyard
  if (fam.spouse) {
    const img = assets.get(fam.spouse.sprite || 'npc_tieu_nguyet');
    const sx = 610, sy = 360 + Math.sin(now * 0.003) * 2;
    if (img) ctx.drawImage(img, sx - 24, sy - 54, 48, 60);
    ctx.fillStyle = '#ff80ab';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`💖 Đạo Lữ: ${fam.spouse.name}`, sx, sy - 58);
  }
  // Render Children playing in Homestead courtyard with 3-stage Nano Banana sprites!
  fam.children.forEach((ch, idx) => {
    const sp = getChildSprite(ch);
    const img = assets.get(sp);
    const cx = 770 + idx * 72 + Math.sin(now * 0.0025 + idx) * 16;
    const cy = 375 + Math.cos(now * 0.002 + idx) * 10;
    const size = ch.stage === 'infant' ? 42 : ch.stage === 'youth' ? 50 : 58;
    if (img) ctx.drawImage(img, cx - size / 2, cy - size, size, size);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${ch.name} (${ch.stage === 'infant' ? 'Ấu Thơ' : ch.stage === 'youth' ? 'Thiếu Niên' : 'Trưởng Thành'})`, cx, cy - size - 4);
  });
}

export function openFamilyModal(G) {
  const render = () => {
    const P = G.P;
    if (!P) return;
    const fam = ensureFamilyState(P);
    const spousePanel = `
      <section class="ui-panel">
        <div class="ui-panel-title">💖 Đạo Lữ & Tương Phùng</div>
        ${fam.spouse
          ? `<div style="background:#F3E7C9;border:1px solid rgba(255,128,171,0.55);border-radius:3px;padding:12px">
              <div style="font-size:16px;font-weight:800;color:#6B2FA0">💖 Đạo Lữ: ${fam.spouse.name}</div>
              <div style="font-size:12.5px;color:#524331;margin-top:4px">Đang chung sống hòa thuận tại Gia Viên. Số con hiện tại: <b style="color:#9A6300">${fam.children.length}/${MAX_CHILDREN}</b></div>
              <div style="margin-top:8px">
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px"><span>Tâm trạng Đạo Lữ</span><b style="color:#c2185b">${fam.spouse.mood ?? 80}/100</b></div>
                <div style="height:10px;background:#e6d5b2;border-radius:4px;overflow:hidden"><div style="width:${Math.min(100, fam.spouse.mood ?? 80)}%;height:100%;background:linear-gradient(90deg,#ec407a,#ffd54f)"></div></div>
                <div style="font-size:12px;color:#1b5599;margin-top:6px">💭 Tâm nguyện: <i>"${fam.spouse.wish?.label || 'Cùng uống trà ngắm trăng'}"</i></div>
                <button type="button" id="careSpouseBtn" class="ui-btn ui-btn-xs ui-btn-gold" style="margin-top:6px">🍵 Chiều Lòng Đạo Lữ (35 Linh Thạch Hạ Phẩm · +Tâm trạng & Hảo cảm)</button>
              </div>
              ${fam.children.length < MAX_CHILDREN ? `
                <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                  <input id="childNameInp" class="ui-input" type="text" placeholder="Đặt tên cho con..." maxlength="20" style="flex:1;min-width:140px">
                  <button type="button" id="haveChildBtn" class="ui-btn ui-btn-gold" style="background:linear-gradient(180deg,#d81b60,#880e4f);color:#fff8e1;border-color:#ff80ab">👶 Chào Đón Hài Nhi</button>
                </div>` : '<div style="margin-top:8px;font-size:12px;color:#1E6B3A">✨ Gia đình đã đủ số con tối đa!</div>'}
            </div>`
          : `<div class="ui-inspector-empty">
              Chưa kết Đạo Lữ.<br><span style="font-size:12px">Nâng Hảo Cảm với một NPC đạt <b>Tâm Đầu Ý Hợp (≥ 900)</b> và nâng cấp Gia Viên lên <b>Nhà Cấp 2</b>, sau đó bấm <b>Cầu Duyên</b> khi trò chuyện với NPC đó!</span>
            </div>`}
      </section>
    `;

    const childrenList = fam.children.length
      ? fam.children.map((ch) => {
          const q = getQualityDef(ch.quality);
          const st = CHILD_STAGES[ch.stage];
          const childSpriteKey = getChildSprite(ch) || 'child_boy_infant';
          const upCost = getCompanionRealmUpgradeCost(ch);
          return `<div class="ui-city-item" style="border-left:3px solid ${q.color};align-items:flex-start;gap:12px">
            <img src="assets/sprites/${childSpriteKey}.png" alt="${ch.name}" style="width:52px;height:64px;object-fit:contain;image-rendering:pixelated;background:#F3E7C9;border-radius:3px;padding:3px;flex-shrink:0">
            <div style="flex:1;min-width:0">
              <div style="font-size:14px;font-weight:800;color:${q.color}">${ch.name} (${ch.gender === 'male' ? 'Bé Trai' : 'Bé Gái'}) · ${q.label}</div>
              <div style="font-size:12px;color:#1B5599;margin-top:2px">${st.label} · Lv.${ch.lv} · ${ch.bloodline}</div>
              <div style="font-size:12px;color:#9A6300;margin-top:2px">Võ công: ${(ch.learnedSkills || []).length}/${getMaxSkillsForQuality(ch.quality)} · Tâm trạng: <b>${ch.mood ?? 85}/100</b>${ch.isDeputy ? ' · ⛩️ Phó Tông Chủ' : ''}</div>
              <div style="font-size:11.5px;color:#524331;margin-top:2px">💭 Mong ước: <i>"${ch.wish?.label || 'Muốn đi chơi cùng cha mẹ'}"</i></div>
              <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec ch-wish" data-id="${ch.id}">🎁 Thực Hiện Mong Ước (${ch.wish?.cost || 25} Linh Thạch Hạ Phẩm)</button>
                ${st.nextStage ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec ch-nurture" data-id="${ch.id}">🍼 Bồi Dưỡng (${ch.growthXp}/${st.xpNeeded} · 40 Linh Thạch Hạ Phẩm)</button>` : ''}
                ${ch.stage !== 'infant' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold ch-uprealm" data-id="${ch.id}">🌟 Up Cảnh Giới (${Math.floor(ch.xp||0)}/${upCost.xpNeed})</button>` : ''}
                ${ch.stage !== 'infant' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade ch-alchemy" data-id="${ch.id}">🔥 Luyện Đan</button>` : ''}
                ${ch.stage !== 'infant' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec ch-teach" data-id="${ch.id}">📜 Truyền Công</button>` : ''}
                ${ch.stage !== 'infant' ? `<button type="button" class="ui-btn ui-btn-xs ${ch.deployed ? 'ui-btn-danger' : 'ui-btn-jade'} ch-deploy" data-id="${ch.id}">${ch.deployed ? 'Về Nhà' : '⚔️ Xuất Chiến'}</button>` : ''}
                ${ch.stage === 'adult' && P.sect?.founded ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold ch-deputy" data-id="${ch.id}">⛩️ Phó Tông Chủ</button>` : ''}
              </div>
            </div>
          </div>`;
        }).join('')
      : '<div class="ui-inspector-empty">Chưa có con cái.</div>';

    const childrenPanel = `
      <section class="ui-panel">
        <div class="ui-panel-title">👶 Danh Sách Con Cái (${fam.children.length}/${MAX_CHILDREN})</div>
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${childrenList}</div>
      </section>
    `;

    openPage(G, {
      id: 'family_main',
      icon: '💖',
      title: 'Đạo Lữ & Gia Đình Tiên Gia',
      subtitle: fam.spouse ? `Đạo Lữ: ${fam.spouse.name} · Con cái: ${fam.children.length}/${MAX_CHILDREN}` : 'Kết duyên đạo lữ, bồi dưỡng con cái xuất chiến & luyện đan',
      theme: 'ink',
      bodyHtml: `<div class="ui-grid-2-eq">${spousePanel}${childrenPanel}</div>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const careBtn = pageEl.querySelector('#careSpouseBtn');
        if (careBtn) {
          careBtn.onclick = () => {
            const r = careForSpouse(G, 35);
            showToast(r.ok ? `💖 Đã cùng ${fam.spouse.name} "${r.fulfilled}" (Tâm trạng ${r.mood}/100, +25 Hảo cảm)!` : r.error, r.ok ? 'success' : 'error');
            render();
          };
        }
        pageEl.querySelectorAll('.ch-wish').forEach((b) => {
          b.onclick = () => {
            const r = fulfillChildWish(G, b.dataset.id);
            showToast(r.ok ? `🎁 ${r.child.name} rất vui vì "${r.fulfilled}" (+${r.xpGain} EXP, Tâm trạng ${r.mood}/100)!` : r.error, r.ok ? 'success' : 'error');
            render();
          };
        });
        const bornBtn = pageEl.querySelector('#haveChildBtn');
        if (bornBtn) {
          bornBtn.onclick = () => {
            const nm = pageEl.querySelector('#childNameInp')?.value;
            const r = haveChild(G, nm);
            showToast(r.ok ? `🎉 Chào đón ${r.child.name} (${getQualityDef(r.child.quality).label})!` : r.error, r.ok ? 'success' : 'error');
            render();
          };
        }
        pageEl.querySelectorAll('.ch-nurture').forEach((b) => {
          b.onclick = () => {
            const r = nurtureChild(G, b.dataset.id, 60, 40);
            showToast(r.ok ? (r.grewUp ? `✨ ${r.child.name} đã lớn lên giai đoạn ${CHILD_STAGES[r.newStage].label}!` : `🍼 Đã bồi dưỡng ${r.child.name}!`) : r.error, r.ok ? 'success' : 'error');
            render();
          };
        });
        pageEl.querySelectorAll('.ch-uprealm').forEach((b) => {
          b.onclick = () => {
            const ch = fam.children.find((x) => x.id === b.dataset.id);
            if (!ch) return;
            const r = upgradeCompanionRealm(G, ch, { usePill: true });
            if (!r.ok) showToast(`⚠ ${r.error}`, 'error', 3500);
            render();
          };
        });
        pageEl.querySelectorAll('.ch-alchemy').forEach((b) => {
          b.onclick = () => {
            const ch = fam.children.find((x) => x.id === b.dataset.id);
            if (ch) openCompanionAlchemyModal(G, ch, () => openFamilyModal(G), 'Quay lại Con Cái');
          };
        });
        pageEl.querySelectorAll('.ch-teach').forEach((b) => {
          b.onclick = () => {
            const ch = fam.children.find((x) => x.id === b.dataset.id);
            if (ch) openSkillTeachingModal(G, ch, 'Truyền Công Cho Con', () => openFamilyModal(G), 'Quay lại Con Cái');
          };
        });
        pageEl.querySelectorAll('.ch-deploy').forEach((b) => {
          b.onclick = () => {
            const r = toggleDeployChild(P, b.dataset.id);
            showToast(r.ok ? (r.deployed ? '⚔️ Con đã cùng cha mẹ xuất chiến!' : 'Con đã trở về Gia Viên.') : r.error, r.ok ? 'success' : 'error');
            G.syncCompanions?.();
            G.scheduleDebouncedSave?.('child_deploy', 1500) || G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.ch-deputy').forEach((b) => {
          b.onclick = () => {
            const r = appointChildAsDeputy(P, b.dataset.id);
            showToast(r.ok ? `⛩️ Đã phong ${r.child.name} làm Phó Tông Chủ ${P.sect.name}!` : r.error, r.ok ? 'success' : 'error');
            G.autoSave(); render();
          };
        });
      },
    });
  };
  render();
}
