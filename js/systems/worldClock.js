// World Clock & Day/Night Cycle + NPC Daily Schedule Engine (Batch 2)
// 1 in-game day = 24 real minutes (1 real minute = 1 in-game hour).

export const GAME_MINUTES_PER_REAL_SEC = 1.0; // 1 real sec = 1 game min -> 24 min = 1 full day

export function createWorldClockState(saved = null) {
  if (saved && typeof saved.totalMinutes === 'number' && Number.isFinite(saved.totalMinutes)) {
    return { totalMinutes: Math.max(0, saved.totalMinutes) };
  }
  // Start at pleasant morning 08:30, Day 1
  return { totalMinutes: 8 * 60 + 30 };
}

export function updateWorldClock(clock, dt) {
  if (!clock || !Number.isFinite(dt) || dt <= 0) return;
  clock.totalMinutes += dt * GAME_MINUTES_PER_REAL_SEC;
}

export function getWorldClockInfo(clock) {
  const total = clock && Number.isFinite(clock.totalMinutes) ? Math.max(0, clock.totalMinutes) : (8 * 60 + 30);
  const day = Math.floor(total / 1440) + 1;
  const minInDay = total % 1440;
  const hour = Math.floor(minInDay / 60);
  const minute = Math.floor(minInDay % 60);
  const pad = (n) => String(n).padStart(2, '0');
  const timeText = `${pad(hour)}:${pad(minute)}`;

  let phase = 'day';
  let label = 'Ban Ngày';
  let icon = '☀️';
  let tintColor = null;
  let tintAlpha = 0;

  if (hour >= 5 && hour < 8) {
    phase = 'dawn';
    label = 'Bình Minh';
    icon = '🌅';
    tintColor = '255, 183, 108';
    tintAlpha = 0.08 * (1 - (hour - 5 + minute / 60) / 3);
  } else if (hour >= 8 && hour < 17) {
    phase = 'day';
    label = 'Ban Ngày';
    icon = '☀️';
    tintAlpha = 0;
  } else if (hour >= 17 && hour < 20) {
    phase = 'dusk';
    label = 'Hoàng Hôn';
    icon = '🌇';
    tintColor = '235, 120, 62';
    tintAlpha = 0.11 * Math.sin(((hour - 17 + minute / 60) / 3) * Math.PI);
  } else {
    phase = 'night';
    label = 'Đêm Khuya';
    icon = '🌙';
    tintColor = '14, 22, 52';
    tintAlpha = 0.20;
  }

  return { day, hour, minute, timeText, phase, label, icon, tintColor, tintAlpha };
}

export function drawDayNightTint(ctx, VW, VH, clock) {
  const info = getWorldClockInfo(clock);
  if (!info.tintColor || info.tintAlpha <= 0.002) return;
  ctx.save();
  ctx.fillStyle = `rgba(${info.tintColor}, ${info.tintAlpha.toFixed(3)})`;
  ctx.fillRect(0, 0, VW, VH);
  ctx.restore();
}

export function getNpcScheduleActivity(npcName = '', clock = null) {
  const info = getWorldClockInfo(clock);
  const h = info.hour;
  const lower = String(npcName).toLowerCase();

  if (h >= 22 || h < 5) {
    if (lower.includes('đan') || lower.includes('bói') || lower.includes('lão')) {
      return { text: 'Tĩnh tọa thiền định đêm khuya', icon: '🧘' };
    }
    return { text: 'Nghỉ ngơi tại quán trọ / tư gia', icon: '😴' };
  }
  if (h >= 5 && h < 8) {
    return { text: 'Chuẩn bị mở sạp / luyện khí buổi sớm', icon: '🌅' };
  }
  if (h >= 12 && h < 13) {
    return { text: 'Dùng bữa trưa tại Quán Thanh Vân', icon: '🍜' };
  }
  if (h >= 19 && h < 22) {
    if (lower.includes('thương') || lower.includes('đấu giá') || lower.includes('giao dịch') || lower.includes('tụ bảo')) {
      return { text: 'Đang trông phiên Chợ Đêm Thiên Thành', icon: '🏮' };
    }
    return { text: 'Đàm đạo uống trà tối cùng bằng hữu', icon: '🍵' };
  }
  if (lower.includes('rèn')) return { text: 'Đang quai búa giữ lửa lò rèn', icon: '⚒️' };
  if (lower.includes('đan')) return { text: 'Đang khống hỏa luyện đan dược', icon: '🔥' };
  if (lower.includes('nông')) return { text: 'Đang tưới nước chăm vườn linh thảo', icon: '🌱' };
  if (lower.includes('lôi đài')) return { text: 'Đang quan sát tỷ thí trên Lôi Đài', icon: '⚔️' };
  return { text: 'Đang sinh hoạt & giao thương ban ngày', icon: '🏮' };
}

