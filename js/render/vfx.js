import { drawFactionSkillFX, drawSignatureParticle } from './skillAnimations.js';
import { drawMobaSkillFx } from './skillVfxEngine.js';
import { TIER_COLORS, TIER_STROKE } from '../config/constants.js';
import { isTabHidden, enforceFxHardCaps } from '../core/tabLifecycleManager.js';

export function spawnFxSafe(FX, entry) {
  if (!Array.isArray(FX) || !entry || isTabHidden()) return false;
  FX.push(entry);
  if (!FX.__dtdlGuardedFx) enforceFxHardCaps(FX);
  return true;
}

export function updateFX(FX, dt) {
  if (!Array.isArray(FX)) return;
  if (isTabHidden()) {
    FX.length = 0;
    return;
  }
  const safeDt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
  for (let i = FX.length - 1; i >= 0; i--) {
    const f = FX[i];
    f.life -= safeDt;
    if (f.k === 'p' || f.k === 'dust' || f.k === 'leaf' || f.k === 'sig_particle') {
      f.x += (f.vx || 0) * safeDt;
      f.y += (f.vy || 0) * safeDt;
      if (f.k === 'leaf' || f.k === 'sig_particle') f.rot = (f.rot || 0) + safeDt * 7;
    }
    if (f.life <= 0) FX.splice(i, 1);
  }
  enforceFxHardCaps(FX);
}

export function drawRootedVines(ctx, e, now) {
  if (!e.rooted || e.rooted <= 0) return;
  ctx.save();
  ctx.strokeStyle = '#2e7d32';
  ctx.lineWidth = 3.5;
  for (let k = 0; k < 3; k++) {
    const oy = e.y + 10 - k * 9;
    ctx.beginPath();
    ctx.ellipse(e.x, oy, e.r + 3, 6, Math.sin(now * 4 + k) * 0.15, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#69f0ae';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 4, e.r + 4, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawFX(ctx, FX, cam, VW, VH, zoom = 1) {
  const halfW = VW / (2 * zoom) + 320;
  const halfH = VH / (2 * zoom) + 320;
  for (const f of FX) {
    if (Math.abs(f.x - cam.cx) > halfW || Math.abs(f.y - cam.cy) > halfH) continue;
    const a = Math.max(0, f.life / f.m);
    const prog = 1 - a;
    ctx.save();
    ctx.globalAlpha = a;

    if (f.k === 'moba_vfx') {
      drawMobaSkillFx(ctx, f, prog, a);
    } else if (f.k === 'faction_anim') {
      drawFactionSkillFX(ctx, f, prog, a);
    } else if (f.k === 'sig_particle') {
      drawSignatureParticle(ctx, f, a);
    } else if (f.k === 't') {
      const txtStr = f.txt == null ? '' : String(f.txt);
      if (!txtStr || /\bNaN\b/.test(txtStr) || txtStr === '-0') {
        ctx.restore();
        continue;
      }
      ctx.fillStyle = f.c;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.78)';
      ctx.lineWidth = 3;
      const py = f.y - prog * 28;
      ctx.strokeText(txtStr, f.x, py);
      ctx.fillText(txtStr, f.x, py);
    } else if (f.k === 'r') {
      ctx.strokeStyle = f.c;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (0.45 + prog * 0.65), 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.k === 'chain_arc') {
      const x1 = f.x, y1 = f.y, x2 = f.x2 ?? f.x, y2 = f.y2 ?? f.y;
      const segs = 6;
      ctx.strokeStyle = f.c || '#b388ff';
      ctx.shadowColor = f.c || '#b388ff';
      ctx.shadowBlur = 16;
      ctx.lineWidth = 4.2 * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        const jx = (Math.sin(t * 17 + prog * 28) * 14);
        const jy = (Math.cos(t * 23 + prog * 31) * 14);
        ctx.lineTo(x1 + (x2 - x1) * t + jx, y1 + (y2 - y1) * t + jy);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = f.c2 || '#ffffff';
      ctx.lineWidth = 1.8 * a;
      ctx.stroke();
    } else if (f.k === 'pierce_beam') {
      const x1 = f.x, y1 = f.y, x2 = f.x2 ?? f.x, y2 = f.y2 ?? f.y;
      ctx.strokeStyle = f.c || '#80deea';
      ctx.shadowColor = f.c || '#80deea';
      ctx.shadowBlur = 18;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(5, (f.w || 28) * 0.48 * a);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = f.c2 || '#ffffff';
      ctx.lineWidth = Math.max(2, (f.w || 28) * 0.18 * a);
      ctx.stroke();
    } else if (f.k === 'wind_ring') {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(1, 0.42);
      ctx.strokeStyle = f.c || '#e0f7fa';
      ctx.globalAlpha = a * 0.68;
      ctx.lineWidth = Math.max(1.2, 3.2 * a);
      ctx.beginPath();
      ctx.arc(0, 0, (f.r || 32) * (0.35 + prog * 0.95), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (f.k === 'dust') {
      const rad = (f.r || 4) * (1.35 - a * 0.5);
      ctx.fillStyle = f.c || 'rgba(215, 205, 175, 0.72)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'leaf') {
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot || 0);
      ctx.fillStyle = f.c || '#69f0ae';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'p') {
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r || 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'sword_slash') {
      const dir = f.step === 1 ? -1 : 1;
      const rad = (f.range || 64) * (0.78 + prog * 0.32);
      const span = f.step === 2 ? 1.45 : 1.05;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = f.c || '#80deea';
      ctx.shadowColor = f.c || '#80deea';
      ctx.shadowBlur = 14;
      ctx.lineWidth = (f.step === 2 ? 9 : 6.5) * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(6, 0, rad, -span * 0.55 * dir, span * 0.55 * dir, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = f.c2 || '#ffffff';
      ctx.lineWidth = 2.6 * a;
      ctx.beginPath();
      ctx.arc(9, 0, rad * 0.94, -span * 0.45 * dir, span * 0.45 * dir, dir < 0);
      ctx.stroke();
    } else if (f.k === 'blade_cleave') {
      const dir = f.step === 1 ? -1 : 1;
      const rad = (f.range || 86) * (0.72 + prog * 0.36);
      const span = f.step === 2 ? 1.85 : 1.4;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = f.c || '#ff1744';
      ctx.shadowColor = f.c || '#ff1744';
      ctx.shadowBlur = 18;
      ctx.lineWidth = (f.step === 2 ? 18 : 13) * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(4, 0, rad, -span * 0.55 * dir, span * 0.55 * dir, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = f.c2 || '#ff8a80';
      ctx.lineWidth = 4.5 * a;
      ctx.beginPath();
      ctx.arc(8, 0, rad * 0.88, -span * 0.46 * dir, span * 0.46 * dir, dir < 0);
      ctx.stroke();
    } else if (f.k === 'spear_thrust') {
      const len = (f.range || 105) * Math.min(1, 0.35 + prog * 0.95);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = f.c || '#ff9100';
      ctx.shadowColor = f.c || '#ff9100';
      ctx.shadowBlur = 16;
      ctx.lineWidth = (f.step === 2 ? 7 : 5) * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      // Piercing arrowhead shock cone
      ctx.fillStyle = f.c2 || '#ffe082';
      ctx.beginPath();
      ctx.moveTo(len + 16, 0);
      ctx.lineTo(len - 18, -11 * a);
      ctx.lineTo(len - 9, 0);
      ctx.lineTo(len - 18, 11 * a);
      ctx.closePath();
      ctx.fill();
      // Shockwave rings along thrust axis
      ctx.strokeStyle = f.c2 || '#ffe082';
      ctx.lineWidth = 2.2 * a;
      ctx.beginPath();
      ctx.ellipse(len * 0.62, 0, 6, 16 * (0.6 + prog * 0.5), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.k === 'palm_shockwave') {
      const dist = 20 + prog * ((f.range || 78) - 18);
      const sideOff = (f.step % 2 === 1 ? -1 : 1) * 7;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = f.c || '#ffca28';
      ctx.shadowColor = f.c || '#ffca28';
      ctx.shadowBlur = 16;
      ctx.lineWidth = (f.step === 2 ? 7 : 5) * a;
      ctx.beginPath();
      ctx.arc(dist, sideOff, 14 + prog * 18, -1.05, 1.05);
      ctx.stroke();
      ctx.fillStyle = f.c2 || '#fff9c4';
      ctx.globalAlpha = a * 0.55;
      ctx.beginPath();
      ctx.arc(dist - 4, sideOff, 10 + prog * 10, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.k === 'claw_slash') {
      const dir = f.step % 2 === 1 ? -1 : 1;
      const rad = (f.range || 72) * (0.75 + prog * 0.3);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.shadowColor = f.c || '#ba68c8';
      ctx.shadowBlur = 12;
      ctx.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        ctx.strokeStyle = k === 0 ? (f.c2 || '#ea80fc') : (f.c || '#ba68c8');
        ctx.lineWidth = (k === 0 ? 4.2 : 2.8) * a;
        ctx.beginPath();
        ctx.arc(4, k * 8 * dir, rad - Math.abs(k) * 6, -0.75 * dir, 0.75 * dir, dir < 0);
        ctx.stroke();
      }
    } else if (f.k === 'fan_sweep') {
      const dir = f.step === 1 ? -1 : 1;
      const rad = (f.range || 68) * (0.7 + prog * 0.45);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = f.c || '#64ffda';
      ctx.shadowColor = f.c || '#64ffda';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 4.5 * a;
      ctx.beginPath();
      ctx.arc(8, 0, rad, -0.95 * dir, 0.95 * dir, dir < 0);
      ctx.stroke();
      // Drifting petals / notes along fan arc
      ctx.fillStyle = f.c2 || '#ffffff';
      for (let k = -2; k <= 2; k++) {
        const pa = k * 0.34;
        const px = Math.cos(pa) * (rad + 6);
        const py = Math.sin(pa) * (rad + 6);
        ctx.beginPath();
        ctx.ellipse(px, py, 4.5, 2.2, pa + prog * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (f.k === 'cast_sigil') {
      const r = (f.r || 18) * (0.65 + prog * 0.6);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a + prog * 2.4);
      ctx.strokeStyle = f.c || '#4dd0e1';
      ctx.shadowColor = f.c || '#4dd0e1';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.2 * a;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = f.c2 || '#ffffff';
      ctx.lineWidth = 1.4 * a;
      ctx.strokeRect(-r * 0.55, -r * 0.55, r * 1.1, r * 1.1);
    } else if (f.k === 'vine_whip') {
      // Lam Ngân Thảo 3-hit vine whip lash
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = '#69f0ae';
      ctx.shadowColor = '#00e676';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 5 * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (f.step === 2) {
        // Straight spear thrust
        const len = 88 * Math.min(1, prog * 2.4);
        ctx.moveTo(14, 0);
        ctx.quadraticCurveTo(len * 0.5, Math.sin(prog * 18) * 9, len, 0);
      } else {
        // Curving left/right lash
        const dir = f.step === 0 ? 1 : -1;
        ctx.moveTo(10, -28 * dir);
        ctx.bezierCurveTo(65, -24 * dir, 78, 12 * dir, 28, 42 * dir);
      }
      ctx.stroke();
    } else if (f.k === 'hammer_smash') {
      // Hạo Thiên Chùy heavy smash arc
      const sweep = f.enraged ? 1.5 : 1.2;
      const rad = (f.enraged ? 78 : 62) + prog * 12;
      ctx.strokeStyle = f.c || '#ffd54a';
      ctx.shadowColor = f.enraged ? '#ff5722' : '#ffab40';
      ctx.shadowBlur = 14;
      ctx.lineWidth = (f.step === 2 ? 14 : 10) * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(f.x, f.y, rad, f.a - sweep, f.a + sweep);
      ctx.stroke();
    } else if (f.k === 'fissure') {
      // Cracked ground fissure lines
      ctx.strokeStyle = '#3e2723';
      ctx.lineWidth = 3.5;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + 0.3;
        const len = f.r * (0.55 + (k % 2) * 0.35);
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.x + Math.cos(ang) * len * 0.5 + 5, f.y + Math.sin(ang) * len * 0.5 - 4);
        ctx.lineTo(f.x + Math.cos(ang) * len, f.y + Math.sin(ang) * len);
        ctx.stroke();
      }
      ctx.strokeStyle = f.c || '#ffd54a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * prog, 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.k === 'vine_bind') {
      // Lam Ngân Thảo S1: Green rune circle + erupting thorny vines
      ctx.strokeStyle = '#69f0ae';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * Math.min(1, prog * 2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2;
        const dist = f.r * (0.35 + (k % 3) * 0.22);
        const vx = f.x + Math.cos(ang) * dist;
        const vy = f.y + Math.sin(ang) * dist;
        const h = 36 * Math.min(1, prog * 2.5);
        ctx.strokeStyle = '#1b5e20';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(vx, vy + 8); ctx.quadraticCurveTo(vx + 8, vy - h * 0.5, vx - 4, vy - h); ctx.stroke();
        ctx.strokeStyle = '#69f0ae';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(vx, vy + 8); ctx.quadraticCurveTo(vx + 8, vy - h * 0.5, vx - 4, vy - h); ctx.stroke();
      }
    } else if (f.k === 'vine_storm') {
      // Lam Ngân Thảo S2: Whirling ring of dark-jade vine spears
      const rot = prog * Math.PI * 3.5;
      for (let k = 0; k < 12; k++) {
        const ang = rot + (k / 12) * Math.PI * 2;
        const dist = f.r * (0.25 + prog * 0.75);
        ctx.strokeStyle = k % 2 === 0 ? '#00e676' : '#1b5e20';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(f.x + Math.cos(ang) * (dist * 0.45), f.y + Math.sin(ang) * (dist * 0.45));
        ctx.lineTo(f.x + Math.cos(ang) * dist, f.y + Math.sin(ang) * dist);
        ctx.stroke();
      }
    } else if (f.k === 'life_pillar') {
      // Lam Ngân Thảo S3: Emerald light pillar + rotating lotus halo
      const grad = ctx.createLinearGradient(f.x, f.y - 140, f.x, f.y + 20);
      grad.addColorStop(0, 'rgba(105, 240, 174, 0)');
      grad.addColorStop(0.5, 'rgba(105, 240, 174, 0.35)');
      grad.addColorStop(1, 'rgba(0, 230, 118, 0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(f.x - 32, f.y - 140, 64, 160);
      ctx.strokeStyle = '#b9f6ca';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 14, 42 + prog * 18, 16 + prog * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.k === 'vine_forest') {
      // Lam Ngân Thảo S4: Massive dark-emerald thorny vine forest eruption
      ctx.fillStyle = 'rgba(0, 120, 60, 0.22)';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      for (let k = 0; k < 18; k++) {
        const ang = (k / 18) * Math.PI * 2;
        const dist = f.r * (0.25 + (k % 4) * 0.2);
        const vx = f.x + Math.cos(ang) * dist;
        const vy = f.y + Math.sin(ang) * dist;
        const h = 58 * Math.min(1, prog * 2.5);
        ctx.strokeStyle = '#0d3b1e';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(vx, vy + 10); ctx.lineTo(vx + Math.sin(k) * 10, vy - h); ctx.stroke();
        ctx.strokeStyle = '#69f0ae';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(vx, vy + 10); ctx.lineTo(vx + Math.sin(k) * 10, vy - h); ctx.stroke();
      }
    } else if (f.k === 'hammer_cone') {
      // Hạo Thiên Chùy S1: Golden directional shockwave fan + ground crack
      ctx.fillStyle = 'rgba(255, 213, 74, 0.26)';
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.arc(f.x, f.y, f.r * Math.min(1, prog * 2.2), f.a - 0.85, f.a + 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * Math.min(1, prog * 2.2), f.a - 0.85, f.a + 0.85);
      ctx.stroke();
    } else if (f.k === 'sky_hammer') {
      // Hạo Thiên Chùy S2: Colossal phantom hammer slamming down + 2 seismic rings
      const dropY = f.y - (1 - Math.min(1, prog * 3)) * 180;
      ctx.fillStyle = 'rgba(30, 26, 40, 0.8)';
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 3;
      ctx.fillRect(f.x - 42, dropY - 58, 84, 46);
      ctx.strokeRect(f.x - 42, dropY - 58, 84, 46);
      ctx.fillRect(f.x - 7, dropY - 12, 14, 52);
      ctx.strokeStyle = '#ffab40';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * prog, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * prog * 0.65, 0, Math.PI * 2); ctx.stroke();
    } else if (f.k === 'rage_pillar') {
      // Hạo Thiên Chùy S3: Crimson-gold rage pillar eruption
      const grad = ctx.createLinearGradient(f.x, f.y - 160, f.x, f.y + 20);
      grad.addColorStop(0, 'rgba(255, 61, 0, 0)');
      grad.addColorStop(0.5, 'rgba(255, 111, 0, 0.42)');
      grad.addColorStop(1, 'rgba(255, 213, 74, 0.65)');
      ctx.fillStyle = grad;
      ctx.fillRect(f.x - 40, f.y - 160, 80, 180);
      ctx.strokeStyle = '#ff6d00';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * prog, 0, Math.PI * 2); ctx.stroke();
    } else if (f.k === 'hammer_cyclone') {
      // Hạo Thiên Chùy S4: Black-gold whirlwind hammer cyclone
      const rot = prog * Math.PI * 5;
      for (let k = 0; k < 4; k++) {
        const ang = rot + (k * Math.PI) / 2;
        ctx.strokeStyle = k % 2 === 0 ? '#ffd54a' : '#263238';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (0.35 + prog * 0.6), ang, ang + 1.1);
        ctx.stroke();
      }
    } else if (f.k === 'phoenix_wings') {
      // Hỏa Phượng Hoàng S2: Blazing twin phoenix wings behind player
      ctx.translate(f.x, f.y - 8);
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(255, 112, 67, 0.72)';
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * 42, -38 - prog * 14, side * 74, -14);
        ctx.quadraticCurveTo(side * 48, 12, 0, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (f.k === 'phoenix_cocoon') {
      // Hỏa Phượng Hoàng S3: Blazing flame cocoon + orbiting wing barrier
      const grad = ctx.createRadialGradient(f.x, f.y - 6, 8, f.x, f.y - 6, 52);
      grad.addColorStop(0, 'rgba(255, 241, 118, 0.65)');
      grad.addColorStop(0.6, 'rgba(255, 112, 67, 0.45)');
      grad.addColorStop(1, 'rgba(255, 61, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(f.x, f.y - 6, 52 + prog * 22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y - 6, 36 + prog * 18, prog * 6, prog * 6 + Math.PI * 1.4);
      ctx.stroke();
    } else if (f.k === 'phoenix_swoop') {
      // Hỏa Phượng Hoàng S4: Colossal blazing Phoenix silhouette swooping across the field!
      const sx = f.x + Math.cos(f.a) * (-110 + prog * 240);
      const sy = f.y + Math.sin(f.a) * (-110 + prog * 240);
      ctx.translate(sx, sy);
      ctx.rotate(f.a);
      ctx.fillStyle = 'rgba(255, 87, 34, 0.78)';
      ctx.strokeStyle = '#fff176';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(58, 0);
      ctx.lineTo(-10, -78);
      ctx.lineTo(-42, -22);
      ctx.lineTo(-64, 0);
      ctx.lineTo(-42, 22);
      ctx.lineTo(-10, 78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (f.k === 'bolt') {
      ctx.strokeStyle = '#e0f7fa';
      ctx.lineWidth = 8 * a;
      ctx.beginPath();
      ctx.moveTo(f.x + (Math.random() - 0.5) * 18, f.y - 360);
      ctx.lineTo(f.x - 16, f.y - 210);
      ctx.lineTo(f.x + 14, f.y - 90);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(165, 243, 252, 0.35)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sweep = 1.25;
      const rOuter = 54 + prog * 10;
      ctx.strokeStyle = f.c || '#e0f7fa';
      ctx.shadowColor = f.c || '#80deea';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 8 * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(f.x, f.y, rOuter, f.a - sweep, f.a + sweep);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, rOuter - 3, f.a - sweep * 0.8, f.a + sweep * 0.8);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function drawPlayerSpiritRings(ctx, P, now) {
  for (let i = 0; i < 4; i++) {
    const r = P.rings[i];
    if (r == null) continue;
    const col = TIER_COLORS[r.tier] || '#fff';
    const str = TIER_STROKE[r.tier] || col;
    const rx = 24 + i * 3;
    const ry = 9 + i * 1.5;
    const py = P.y + 16 - i * 8;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = r.tier === 3 ? 4 : 3;
    ctx.shadowColor = str;
    ctx.shadowBlur = r.tier >= 2 ? 12 : 6;
    ctx.beginPath();
    ctx.ellipse(P.x, py, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ang = now * (1.8 + i * 0.45) + i * 1.5;
    ctx.fillStyle = str;
    ctx.beginPath();
    ctx.arc(P.x + Math.cos(ang) * rx, py + Math.sin(ang) * ry, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawGroundRing(ctx, r, now) {
  const pulse = Math.sin(now * 5 + r.x) * 3;
  const col = TIER_COLORS[r.tier] || '#fff';
  const str = TIER_STROKE[r.tier] || col;
  ctx.save();
  ctx.shadowColor = str;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = col;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(r.x, r.y, 18 + pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = str;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(r.x, r.y, 11 - pulse * 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Hồn Hoàn ${r.label}`, r.x, r.y - 26);
  ctx.fillStyle = '#ffe082';
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`[E] Hấp thụ (${Math.ceil(r.life)}s)`, r.x, r.y + 34);
}
