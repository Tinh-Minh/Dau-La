import { ringTierFromAge, TIER_NAMES } from '../config/constants.js';

export function spawnSpiritRingDrop(x, y, age, sourceName = 'Hồn Thú') {
  const tier = ringTierFromAge(age);
  return {
    x,
    y,
    age: Math.max(10, Math.round(age)),
    tier,
    sourceName,
    label: `${age.toLocaleString('vi-VN')} năm`,
    tierName: TIER_NAMES[tier],
    life: 45, // lasts 45 seconds on ground
    maxLife: 45,
  };
}

export function findNearestRing(P, ringsOnGround, maxDist = 70) {
  let best = null;
  let bd = maxDist;
  for (let i = 0; i < ringsOnGround.length; i++) {
    const r = ringsOnGround[i];
    const d = Math.hypot(r.x - P.x, r.y - P.y);
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  return best;
}
