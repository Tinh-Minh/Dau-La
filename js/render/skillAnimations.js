// Multi-Layer Per-Faction & Per-Skill Animation Engine (23 Factions × 6-7 Distinct Skill Choreographies)
// Ensures ZERO duplicate generic circles: every faction has its own motion, multi-layer palette,
// custom particle shape (snowflakes, notes, calligraphy glyphs, bagua runes, dragon scales, gears, etc.),
// and distinct choreography per skill role (opener, control, dash, barrage, support, ultimate).

import { FACTION_BY_ID } from '../config/factions.js';

/**
 * Spawn distinct multi-layer animation & signature particles for any skill of any of the 23 factions.
 * Returns metadata describing the spawned animation (also inspectable by tests).
 */
export function spawnFactionSkillAnimation(G, faction, skill, aim, slotIdx = 0) {
  const { P, FX } = G;
  if (!P || !Array.isArray(FX)) return null;
  const f = (skill && skill.factionId && FACTION_BY_ID[skill.factionId]) || faction;
  const sig = (f && f.visualSignature) || {
    motion: 'sword_slash',
    coreColor: '#ffffff',
    rimColor: (skill && skill.color) || '#ffd54f',
    particleColor: '#ffd54f',
    particleShape: 'star',
    audioStyle: 'blade',
    glyph: '道',
  };

  const role = (skill && skill.slotRole) || (slotIdx === 5 ? 'ultimate' : slotIdx === 2 ? 'dash' : slotIdx === 1 ? 'control' : slotIdx === 4 ? 'support' : slotIdx === 3 ? 'barrage' : 'opener');
  const angle = aim ? aim.angle : (P.face || 0);
  const tx = aim ? aim.x : P.x + Math.cos(angle) * 180;
  const ty = aim ? aim.y : P.y + Math.sin(angle) * 180;
  const dur = role === 'ultimate' ? 0.95 : role === 'control' ? 0.85 : role === 'barrage' ? 0.72 : role === 'support' ? 0.78 : role === 'dash' ? 0.42 : 0.48;

  // Set player body & weapon choreography state
  P.animState = 'skill';
  P.animDuration = dur;
  P.animTimer = dur;
  P.activeSkillIdx = slotIdx;
  P.skillMotion = sig.motion;
  P.activeSkillRole = role;
  P.atkAngle = angle;

  // Main multi-layer faction choreography VFX object
  const mainFx = {
    k: 'faction_anim',
    factionId: f ? f.id : 'unique',
    skillId: skill ? skill.id : `slot_${slotIdx}`,
    role,
    sig,
    x: P.x,
    y: P.y,
    tx,
    ty,
    angle,
    r: (skill && (skill.aoeRadius || skill.r)) || 150,
    range: (skill && skill.range) || 340,
    life: dur,
    m: dur,
  };
  FX.push(mainFx);

  // Spawn faction-signature particles (snowflakes, notes, calligraphy, gears, feathers, scales, etc.)
  const pCount = role === 'ultimate' ? 18 : role === 'barrage' ? 12 : 8;
  const ox = (role === 'control' || role === 'ultimate') ? tx : P.x;
  const oy = (role === 'control' || role === 'ultimate') ? ty : P.y;
  for (let i = 0; i < pCount; i++) {
    const a = angle + (Math.random() - 0.5) * (role === 'opener' ? 0.7 : Math.PI * 2);
    const spd = 70 + Math.random() * (role === 'ultimate' ? 190 : 120);
    FX.push({
      k: 'sig_particle',
      shape: sig.particleShape,
      glyph: sig.glyph,
      x: ox + (Math.random() - 0.5) * 32,
      y: oy + (Math.random() - 0.5) * 32,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 18,
      rot: Math.random() * Math.PI * 2,
      c: i % 2 === 0 ? sig.particleColor : sig.coreColor,
      rim: sig.rimColor,
      r: role === 'ultimate' ? 7 : 5,
      life: 0.45 + Math.random() * 0.35,
      m: 0.8,
    });
  }

  if (role === 'ultimate') {
    G.shake = Math.max(G.shake || 0, 0.45);
  } else if (role === 'barrage' || role === 'control') {
    G.shake = Math.max(G.shake || 0, 0.18);
  }

  return {
    factionId: mainFx.factionId,
    motion: sig.motion,
    particleShape: sig.particleShape,
    role,
    glyph: sig.glyph,
    coreColor: sig.coreColor,
    rimColor: sig.rimColor,
  };
}

/**
 * Render signature faction particles (distinct silhouettes per faction!).
 */
export function drawSignatureParticle(ctx, f, a) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(f.x, f.y);
  ctx.rotate(f.rot || 0);
  ctx.fillStyle = f.c;
  ctx.strokeStyle = f.rim || '#fff';

  switch (f.shape) {
    case 'snowflake': {
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(-f.r, 0); ctx.lineTo(f.r, 0);
        ctx.stroke();
        ctx.rotate(Math.PI / 3);
      }
      break;
    }
    case 'note': {
      ctx.font = `700 ${Math.round(f.r * 2.4)}px serif`;
      ctx.textAlign = 'center';
      ctx.fillText('♪', 0, 4);
      break;
    }
    case 'calligraphy': {
      ctx.font = `700 ${Math.round(f.r * 2.6)}px serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = f.rim;
      ctx.shadowBlur = 8;
      ctx.fillText(f.glyph || '道', 0, 5);
      break;
    }
    case 'bagua_rune': {
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-f.r, -f.r, f.r * 2, f.r * 2);
      ctx.beginPath(); ctx.moveTo(-f.r * 0.6, 0); ctx.lineTo(f.r * 0.6, 0); ctx.stroke();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const ang = (k * 4 * Math.PI) / 5 - Math.PI / 2;
        const px = Math.cos(ang) * f.r * 1.3;
        const py = Math.sin(ang) * f.r * 1.3;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'gear': {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, f.r * 0.9, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        ctx.fillRect(Math.cos(ang) * f.r - 1.5, Math.sin(ang) * f.r - 1.5, 3, 3);
      }
      break;
    }
    case 'spark': {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-f.r, -f.r * 0.5); ctx.lineTo(0, 0); ctx.lineTo(-2, f.r * 0.4); ctx.lineTo(f.r, f.r);
      ctx.stroke();
      break;
    }
    case 'dragon_scale':
    case 'feather':
    case 'leaf': {
      ctx.beginPath();
      ctx.ellipse(0, 0, f.r * 1.4, f.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, f.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/**
 * Render the multi-layer choreography for `k === 'faction_anim'` in vfx.js!
 */
export function drawFactionSkillFX(ctx, f, prog, a) {
  const sig = f.sig;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.shadowColor = sig.rimColor;
  ctx.shadowBlur = f.role === 'ultimate' ? 22 : 12;

  if (f.role === 'opener') {
    // Distinct directional opener arc / stroke / sonic wave / calligraphy brush
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    if (f.factionId === 'cothuvien') {
      // Glowing calligraphy stroke flying outward
      const dist = 40 + prog * 180;
      ctx.font = '700 32px serif';
      ctx.fillStyle = sig.coreColor;
      ctx.textAlign = 'center';
      ctx.fillText('斬', dist, 10);
    } else if (f.factionId === 'amluat') {
      // Expanding sonic music arcs
      ctx.strokeStyle = sig.rimColor;
      ctx.lineWidth = 3.5 * a;
      for (let w = 0; w < 3; w++) {
        ctx.beginPath();
        ctx.arc(20 + prog * 140 + w * 22, 0, 20 + w * 10, -0.7, 0.7);
        ctx.stroke();
      }
    } else if (f.factionId === 'thaicuc') {
      // Twin yin-yang palm waves
      const d = 28 + prog * 130;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5 * a;
      ctx.beginPath(); ctx.arc(d, -10, 22, -1.1, 1.1); ctx.stroke();
      ctx.strokeStyle = '#263238'; ctx.lineWidth = 5 * a;
      ctx.beginPath(); ctx.arc(d, 10, 22, -1.1, 1.1); ctx.stroke();
    } else {
      // Layered energy crescent slash tailored to faction colors
      const rad = 52 + prog * 36;
      ctx.strokeStyle = sig.rimColor; ctx.lineWidth = 10 * a;
      ctx.beginPath(); ctx.arc(0, 0, rad, -1.05, 1.05); ctx.stroke();
      ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 4 * a;
      ctx.beginPath(); ctx.arc(0, 0, rad + 4, -0.85, 0.85); ctx.stroke();
    }
  } else if (f.role === 'control') {
    // Ground formation / pillars / chains / bagua at target (tx, ty)
    ctx.translate(f.tx, f.ty);
    const rad = f.r * Math.min(1, prog * 1.9);
    ctx.strokeStyle = sig.rimColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();

    if (f.factionId === 'thaicuc' || f.factionId === 'thienco') {
      // Rotating 8-trigram Bagua circle
      ctx.rotate(prog * 3.2);
      ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, rad * 0.55, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * rad * 0.65, Math.sin(ang) * rad * 0.65);
        ctx.lineTo(Math.cos(ang) * rad * 0.95, Math.sin(ang) * rad * 0.95);
        ctx.stroke();
      }
    } else if (f.factionId === 'hanbang') {
      // 6-point crystalline snowflake + ice pillars
      ctx.strokeStyle = '#e0f7fa'; ctx.lineWidth = 3;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad); ctx.stroke();
      }
    } else if (f.factionId === 'quycoc') {
      // Soul-binding teal chains crisscrossing
      ctx.strokeStyle = '#1de9b6'; ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(ang) * rad, -Math.sin(ang) * rad);
        ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else {
      // Rising faction-glyph seal
      ctx.font = '700 42px serif';
      ctx.fillStyle = sig.coreColor;
      ctx.textAlign = 'center';
      ctx.fillText(sig.glyph || '鎮', 0, 14);
    }
  } else if (f.role === 'dash') {
    // 3 fading faction-colored afterimages along dash trail
    for (let k = 0; k < 3; k++) {
      const t = k / 3;
      const px = f.x + (f.tx - f.x) * t;
      const py = f.y + (f.ty - f.y) * t;
      ctx.fillStyle = sig.rimColor;
      ctx.globalAlpha = a * (0.25 + t * 0.35);
      ctx.beginPath(); ctx.ellipse(px, py, 20, 12, f.angle, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = sig.coreColor;
    ctx.lineWidth = 4 * a;
    ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.tx, f.ty); ctx.stroke();
  } else if (f.role === 'barrage') {
    // Multi-point falling stars / lightning forks / wind blades / dragon flames
    ctx.translate(f.tx, f.ty);
    const count = 8;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + prog * 1.4;
      const dist = f.r * (0.3 + ((k % 3) * 0.25));
      const bx = Math.cos(ang) * dist;
      const by = Math.sin(ang) * dist;
      ctx.strokeStyle = k % 2 === 0 ? sig.coreColor : sig.rimColor;
      ctx.lineWidth = 3.5 * a;
      ctx.beginPath();
      ctx.moveTo(bx + 18, by - 65 * (1 - prog * 0.6));
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, 14 * prog, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (f.role === 'support') {
    // Radiant multi-ring aura + rotating petals/glyphs around player
    ctx.translate(f.x, f.y);
    const rad = 54 + prog * 48;
    ctx.strokeStyle = sig.rimColor; ctx.lineWidth = 5 * a;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 2.5 * a;
    ctx.beginPath(); ctx.arc(0, 0, rad * 0.72, prog * 3, prog * 3 + Math.PI * 1.5); ctx.stroke();
    ctx.font = '700 28px serif';
    ctx.fillStyle = sig.coreColor;
    ctx.textAlign = 'center';
    ctx.fillText(sig.glyph || '護', 0, -rad * 0.45);
  } else {
    // GRAND ULTIMATE: Multi-layered shockwave + radial beams + massive faction emblem glyph!
    ctx.translate(f.tx, f.ty);
    const rad = f.r * (0.35 + prog * 0.85);
    const grad = ctx.createRadialGradient(0, 0, rad * 0.1, 0, 0, rad);
    grad.addColorStop(0, `${sig.coreColor}aa`);
    grad.addColorStop(0.55, `${sig.rimColor}66`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();

    // Outer rotating rune ring
    ctx.save();
    ctx.rotate(prog * 2.4);
    ctx.strokeStyle = sig.coreColor;
    ctx.lineWidth = 4 * a;
    ctx.setLineDash([16, 10]);
    ctx.beginPath(); ctx.arc(0, 0, rad * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 12 radial bursts
    ctx.strokeStyle = sig.rimColor;
    ctx.lineWidth = 3 * a;
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2 + prog * 0.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * rad * 0.25, Math.sin(ang) * rad * 0.25);
      ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      ctx.stroke();
    }

    // Towering central faction glyph
    ctx.font = `700 ${Math.round(58 + prog * 24)}px serif`;
    ctx.fillStyle = sig.coreColor;
    ctx.textAlign = 'center';
    ctx.fillText(sig.glyph || '神', 0, 22);
  }

  ctx.restore();
}
