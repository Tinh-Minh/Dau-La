// ============================================================================
// MULTI-LAYER 2D PIXEL-ART DISCIPLE SPRITE RENDERER & OFFSCREEN CACHE (v2.3.0)
//
// Renders every one of the 300 unique disciple templates (`sectDisciples300.js`)
// onto cached Offscreen Canvas layers (body, robe, trim, hair, face, headgear,
// back accessory, subtle rank/specialty aura) so all 300 look visually distinct
// on the Overworld & Sect Compound while holding rock-solid 60 FPS!
// ============================================================================

import { getDiscipleTemplate, SECT_OFFICE_BY_ID } from '../data/sectDisciples300.js';

const _spriteCache = new Map(); // key: `${templateId}_${dir}_${frame}` -> HTMLCanvasElement
const MAX_CACHE_ENTRIES = 1200;

function createCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return cv;
  }
  return null;
}

function drawBackAccessory(ctx, acc, cx, cy) {
  if (!acc || acc === 'none') return;
  ctx.save();
  if (acc === 'cloth_sword') {
    ctx.strokeStyle = '#3B2818';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - 10, cy - 12); ctx.lineTo(cx + 11, cy + 8); ctx.stroke();
    ctx.strokeStyle = '#E5D5B5';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 9, cy - 11); ctx.lineTo(cx + 9, cy + 7); ctx.stroke();
    ctx.fillStyle = '#F5C451';
    ctx.fillRect(cx - 12, cy - 14, 4, 4);
  } else if (acc === 'wine_gourd') {
    ctx.fillStyle = '#C98A32';
    ctx.strokeStyle = '#3B1E06';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx + 9, cy + 3, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 10, cy - 2, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (acc === 'herb_basket') {
    ctx.fillStyle = '#A67C52';
    ctx.strokeStyle = '#3B2512';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 11, cy - 5, 8, 11);
    ctx.strokeRect(cx - 11, cy - 5, 8, 11);
    ctx.fillStyle = '#4ADE80';
    ctx.beginPath(); ctx.arc(cx - 7, cy - 6, 4, 0, Math.PI * 2); ctx.fill();
  } else if (acc === 'folding_fan') {
    ctx.fillStyle = '#FFFCE0';
    ctx.strokeStyle = '#8C5B16';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx + 6, cy + 2); ctx.arc(cx + 6, cy + 2, 8, -1.2, 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (acc === 'bamboo_scroll') {
    ctx.fillStyle = '#D9B97A';
    ctx.strokeStyle = '#4A3114';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 11, cy - 6, 5, 13);
    ctx.strokeRect(cx - 11, cy - 6, 5, 13);
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(cx - 11, cy - 1, 5, 2);
  } else if (acc === 'law_tablet') {
    ctx.fillStyle = '#2B2118';
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 1.3;
    ctx.fillRect(cx + 7, cy - 8, 6, 12);
    ctx.strokeRect(cx + 7, cy - 8, 6, 12);
  } else if (acc === 'smith_hammer') {
    ctx.strokeStyle = '#6B4226';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx + 9, cy + 8); ctx.lineTo(cx + 9, cy - 9); ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.fillRect(cx + 5, cy - 11, 8, 5);
  } else if (acc === 'fishing_rod') {
    ctx.strokeStyle = '#9A6B32';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx + 8, cy + 8); ctx.lineTo(cx + 15, cy - 14); ctx.stroke();
  }
  ctx.restore();
}

function drawHeadgear(ctx, gear, cx, headY, trimCol) {
  if (!gear || gear === 'none') return;
  ctx.save();
  if (gear === 'straw_hat') {
    ctx.fillStyle = '#E6C27A';
    ctx.strokeStyle = '#6E4B1E';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(cx, headY - 5, 14, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, headY - 6, 6.5, Math.PI, 0); ctx.fill(); ctx.stroke();
  } else if (gear === 'taoist_crown') {
    ctx.fillStyle = '#2A221B';
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 4, headY - 12, 8, 6);
    ctx.strokeRect(cx - 4, headY - 12, 8, 6);
  } else if (gear === 'forehead_band') {
    ctx.fillStyle = trimCol || '#F5C451';
    ctx.fillRect(cx - 7, headY - 4, 14, 2.5);
  } else if (gear === 'law_cap') {
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 7, headY - 11, 14, 5);
    ctx.strokeRect(cx - 7, headY - 11, 14, 5);
  } else if (gear === 'jade_hairpin' || gear === 'wood_pin') {
    ctx.strokeStyle = gear === 'jade_hairpin' ? '#34D399' : '#8C5B16';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 9, headY - 8); ctx.lineTo(cx + 9, headY - 8); ctx.stroke();
  } else if (gear === 'cloth_tie') {
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(cx - 6, headY - 5, 12, 2.5);
  }
  ctx.restore();
}

function bakeDiscipleSprite(tpl, facingLeft = false, stepPhase = 0) {
  const cv = createCanvas(48, 56);
  if (!cv) return null;
  const ctx = cv.getContext('2d');
  const app = tpl.appearance;
  const cx = 24;
  const bodyY = 34;
  const headY = 17;

  ctx.save();
  if (facingLeft) {
    ctx.translate(48, 0);
    ctx.scale(-1, 1);
  }

  // Back accessory behind torso
  drawBackAccessory(ctx, app.backAccessory, cx, bodyY - 2);

  // Legs (animated walk step offset)
  const legOff = stepPhase === 1 ? 2.5 : stepPhase === 2 ? -2.5 : 0;
  ctx.fillStyle = '#2B2118';
  ctx.fillRect(cx - 5 + legOff, bodyY + 11, 4, 7);
  ctx.fillRect(cx + 1 - legOff, bodyY + 11, 4, 7);

  // Robe / Torso silhouette (varies by robeStyle!)
  ctx.fillStyle = app.robePrimaryColor;
  ctx.strokeStyle = '#1E140A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (app.robeStyle === 'guard_armor' || app.robeStyle === 'smith_vest') {
    ctx.roundRect(cx - 9, bodyY - 9, 18, 21, 3);
  } else if (app.robeStyle === 'scholar_wide' || app.robeStyle === 'cloud_sash') {
    ctx.moveTo(cx - 8, bodyY - 9);
    ctx.lineTo(cx + 8, bodyY - 9);
    ctx.lineTo(cx + 12, bodyY + 13);
    ctx.lineTo(cx - 12, bodyY + 13);
    ctx.closePath();
  } else {
    ctx.moveTo(cx - 8, bodyY - 9);
    ctx.lineTo(cx + 8, bodyY - 9);
    ctx.lineTo(cx + 10, bodyY + 12);
    ctx.lineTo(cx - 10, bodyY + 12);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Cross-collar Xianxia lapel & belt trim
  ctx.strokeStyle = app.robeTrimColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 5, bodyY - 8);
  ctx.lineTo(cx + 2, bodyY);
  ctx.lineTo(cx + 5, bodyY - 8);
  ctx.stroke();
  ctx.fillStyle = app.robeTrimColor;
  ctx.fillRect(cx - 8, bodyY + 1, 16, 3);

  // Sleeves / Hands
  ctx.fillStyle = app.robePrimaryColor;
  ctx.strokeStyle = '#1E140A';
  ctx.lineWidth = 1.2;
  ctx.fillRect(cx - 12, bodyY - 7, 4, 11);
  ctx.strokeRect(cx - 12, bodyY - 7, 4, 11);
  ctx.fillRect(cx + 8, bodyY - 7, 4, 11);
  ctx.strokeRect(cx + 8, bodyY - 7, 4, 11);

  // Head + Skin
  ctx.fillStyle = app.skinTone;
  ctx.strokeStyle = '#2B1B0E';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, headY, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair silhouette (12 distinct styles!)
  ctx.fillStyle = app.hairColor;
  ctx.beginPath();
  ctx.arc(cx, headY - 1.5, 8, Math.PI, 0);
  ctx.fill();
  if (app.hairStyle === 'topknot' || app.hairStyle === 'crown_knot' || app.hairStyle === 'scholar_bun') {
    ctx.beginPath(); ctx.arc(cx, headY - 9, 3.6, 0, Math.PI * 2); ctx.fill();
  } else if (app.hairStyle === 'twin_buns') {
    ctx.beginPath(); ctx.arc(cx - 6, headY - 8, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 6, headY - 8, 3, 0, Math.PI * 2); ctx.fill();
  } else if (app.hairStyle === 'long_loose' || app.hairStyle === 'ribbon_flow') {
    ctx.fillRect(cx - 8, headY - 1, 3, 14);
    ctx.fillRect(cx + 5, headY - 1, 3, 14);
  } else if (app.hairStyle === 'ponytail' || app.hairStyle === 'braid_side') {
    ctx.fillRect(cx - 9, headY, 3, 12);
  } else if (app.hairStyle === 'warrior_spike') {
    ctx.beginPath();
    ctx.moveTo(cx - 7, headY - 6); ctx.lineTo(cx, headY - 13); ctx.lineTo(cx + 7, headY - 6);
    ctx.fill();
  }

  // Eyes & Expression
  ctx.fillStyle = '#1D1409';
  ctx.fillRect(cx - 3.5, headY - 0.5, 2, 2.2);
  ctx.fillRect(cx + 1.5, headY - 0.5, 2, 2.2);
  if (app.faceExpr === 'cheerful') {
    ctx.strokeStyle = '#7C2D12';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, headY + 2.2, 2.2, 0.1, Math.PI - 0.1); ctx.stroke();
  } else if (app.faceExpr === 'fierce' || app.faceExpr === 'determined') {
    ctx.strokeStyle = '#1D1409';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, headY - 2.5); ctx.lineTo(cx - 1, headY - 1.5);
    ctx.moveTo(cx + 4.5, headY - 2.5); ctx.lineTo(cx + 1, headY - 1.5);
    ctx.stroke();
  }

  // Headgear
  drawHeadgear(ctx, app.headgear, cx, headY, app.robeTrimColor);

  ctx.restore();
  return cv;
}

export function getCachedDiscipleSprite(templateId, facingLeft = false, stepPhase = 0) {
  const key = `${templateId}_${facingLeft ? 1 : 0}_${stepPhase}`;
  if (_spriteCache.has(key)) return _spriteCache.get(key);
  const tpl = getDiscipleTemplate(templateId);
  const cv = bakeDiscipleSprite(tpl, facingLeft, stepPhase);
  if (cv) {
    if (_spriteCache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = _spriteCache.keys().next().value;
      _spriteCache.delete(firstKey);
    }
    _spriteCache.set(key, cv);
  }
  return cv;
}

/**
 * Draws a live animated Sect Disciple NPC on the world canvas with:
 * - Soft contact shadow
 * - Subtle rank/office aura ring
 * - Multi-layer unique cached sprite + walk/work/combat bob
 * - Action tool FX (watering droplet, anvil spark, fishing line, sword flash)
 * - Clean name + office badge + HP bar (during alarm) + ambient speech bubble
 */
export function drawLivingSectDisciple(ctx, npc, now) {
  if (!npc) return;
  const tpl = getDiscipleTemplate(npc.templateId);
  const isHidden = npc.state === 'hidden';
  const stepPhase = npc.moving ? (Math.floor(now * 7 + (npc.animOffset || 0)) % 2 === 0 ? 1 : 2) : 0;
  const bob = npc.moving
    ? Math.abs(Math.sin(now * 10 + (npc.animOffset || 0))) * 3.5
    : npc.state === 'working'
      ? Math.sin(now * 5 + (npc.animOffset || 0)) * 1.8
      : Math.sin(now * 2.2 + (npc.animOffset || 0)) * 0.8;

  const stairLift = npc.onSectStairs ? Math.min(14, Math.round((npc.zVisualLiftPx || 0) * 0.4)) : 0;
  ctx.save();
  if (isHidden) ctx.globalAlpha = 0.34;

  // Ground shadow anchored right onto the stone step/terrace
  ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
  ctx.beginPath();
  ctx.ellipse(npc.x, npc.y + 18 - stairLift, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rank / Office subtle ring underfoot
  if (npc.officeRole || npc.rank === 'elder' || npc.rank === 'core' || npc.rank === 'personal') {
    ctx.strokeStyle = npc.officeRole
      ? '#F5C451'
      : (npc.rank === 'core' || npc.rank === 'personal')
        ? '#38BDF8'
        : tpl.appearance.auraTint;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y + 17 - stairLift, 15, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const cv = getCachedDiscipleSprite(npc.templateId, !!npc.facingLeft, stepPhase);
  if (cv) {
    ctx.drawImage(cv, Math.round(npc.x - 24), Math.round(npc.y - 36 - bob - stairLift));
  }

  // Work / Combat tiny tool FX
  if (npc.state === 'working' && !isHidden) {
    const pulse = Math.sin(now * 6 + (npc.animOffset || 0));
    if (npc.assignedZone === 'blacksmith_forge' && pulse > 0.5) {
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath(); ctx.arc(npc.x + (npc.facingLeft ? -14 : 14), npc.y - 8, 3, 0, Math.PI * 2); ctx.fill();
    } else if (npc.assignedZone === 'herb_garden' && pulse > 0.3) {
      ctx.fillStyle = '#60A5FA';
      ctx.beginPath(); ctx.arc(npc.x + (npc.facingLeft ? -12 : 12), npc.y + 4, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (npc.assignedZone === 'fishing_pond') {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(npc.x + 12, npc.y - 16);
      ctx.lineTo(npc.x + 26, npc.y + 8);
      ctx.stroke();
    }
  } else if (npc.state === 'defending' && npc.attackFlash > 0) {
    ctx.strokeStyle = tpl.appearance.auraTint || '#F5C451';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(npc.x, npc.y - 6, 22, -0.7, 0.9);
    ctx.stroke();
  }

  // Office Badge + Nameplate
  const officeDef = npc.officeRole ? SECT_OFFICE_BY_ID[npc.officeRole] : null;
  const rankTag = officeDef
    ? `${officeDef.icon} ${officeDef.shortName}`
    : isHidden
      ? '🫥 Ẩn Náu'
      : (npc.rank === 'core' || npc.rank === 'personal')
        ? '★ Nòng Cốt'
        : npc.rank === 'instructor'
          ? '🥋 Giáo Tập'
          : npc.rank === 'inner'
            ? 'Nội Môn'
            : 'Ngoại Môn';

  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = `[${rankTag}] ${npc.name}`;
  const tw = Math.ceil(ctx.measureText(label).width) + 10;
  ctx.fillStyle = 'rgba(20, 14, 8, 0.78)';
  ctx.beginPath();
  ctx.roundRect(npc.x - tw / 2, npc.y - 50 - bob, tw, 15, 4);
  ctx.fill();
  ctx.fillStyle = officeDef ? '#FDE68A' : isHidden ? '#93C5FD' : '#FFFDF4';
  ctx.fillText(label, npc.x, npc.y - 39 - bob);

  // HP bar during defense or when damaged
  if (npc.state === 'defending' || (npc.hp < npc.maxHp && !isHidden)) {
    const bw = 34;
    const ratio = Math.max(0, Math.min(1, npc.hp / Math.max(1, npc.maxHp)));
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(npc.x - bw / 2, npc.y - 55 - bob, bw, 4);
    ctx.fillStyle = ratio > 0.35 ? '#4ADE80' : '#EF4444';
    ctx.fillRect(npc.x - bw / 2, npc.y - 55 - bob, bw * ratio, 4);
  }

  // Ambient speech bubble when working/patrolling
  if (npc.speechText && npc.speechTimer > 0 && !isHidden) {
    ctx.font = '700 10px system-ui, sans-serif';
    const sw = Math.min(200, Math.ceil(ctx.measureText(npc.speechText).width) + 14);
    ctx.fillStyle = 'rgba(255, 252, 224, 0.94)';
    ctx.strokeStyle = '#A88032';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(npc.x - sw / 2, npc.y - 72 - bob, sw, 18, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3B1E06';
    ctx.fillText(npc.speechText, npc.x, npc.y - 60 - bob, sw - 8);
  }

  ctx.restore();
}
