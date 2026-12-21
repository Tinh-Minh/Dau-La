import { NPCS } from '../config/worldData.js';
import { LOWER_REALM_HIDDEN_NPCS } from '../config/hiddenQuests.js';

export function getAllOverworldNpcs() {
  return [...NPCS, ...LOWER_REALM_HIDDEN_NPCS];
}

export function getQuestGiver(qi, done) {
  if (done) return NPCS[0];
  return NPCS[0];
}

export function findNearestNPC(P, maxDist = 100) {
  const all = getAllOverworldNpcs();
  let best = null;
  let bd = maxDist;
  for (let i = 0; i < all.length; i++) {
    const d = Math.hypot(all[i].x - P.x, all[i].y - P.y);
    if (d < bd) {
      bd = d;
      best = { npc: all[i], idx: i, dist: d };
    }
  }
  return best;
}
