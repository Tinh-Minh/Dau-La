// Unified Dungeon Adapter (v1.8.10):
// Routes 100% of all dungeon entries (Overworld Portals like Huyệt Động Cổ Lang, Cổ Mộ,
// Hồn Điện, and all 100 Timed-Portal Dungeons) through the single Multi-Floor Engine (8–20 floors).
// Zero 1-floor legacy boxes remain anywhere in the codebase!

import { makeItem, makeMaterial, addItemToBag } from '../config/items.js';
import { audio } from '../core/audio.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { grantRandomWorldManualDrop } from './manualDropPool.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { buildUnifiedMultiFloorDungeon, updateDungeon100 } from './dungeonEngine.js';

export function buildDungeon(id, G = null) {
  return buildUnifiedMultiFloorDungeon(id, 1, null, G);
}

export function updateDungeon(G, dt) {
  const { dungeon: dg, P, FX } = G;
  if (!dg) return;
  if (dg.isDungeon100) updateDungeon100(G, dt);

  // Traps
  for (const tr of (dg.traps || [])) {
    tr.cd = Math.max(0, tr.cd - dt);
    if (Math.hypot(P.x - tr.x, P.y - tr.y) < tr.r && tr.cd <= 0) {
      tr.cd = 1.6;
      const dmg = Math.round(16 + P.lv * 1.6);
      G.hurtPlayer(dmg, P.lv);
      const col = tr.type === 'fire' ? '#ff5722' : tr.type === 'poison' ? '#ab47bc' : tr.type === 'thunder' ? '#7c4dff' : tr.type === 'ice' ? '#40c4ff' : '#e0e0e0';
      FX.push({ k: 'r', x: tr.x, y: tr.y, r: tr.r, c: col, life: 0.4, m: 0.4 });
    }
  }

  // Chests — Server-authoritative dungeons claim strictly via [E] -> `rpc_dungeon_claim_chest` (NEVER local walk-over!)
  if (dg.isServerAuthoritative) return;

  for (const ch of (dg.chests || [])) {
    if (ch._fullWarnCd > 0) ch._fullWarnCd = Math.max(0, ch._fullWarnCd - dt);
    if (!ch.opened && Math.hypot(P.x - ch.x, P.y - ch.y) < 48) {
      const neededSlots = ch.hidden ? 4 : 1;
      if ((P.bag || []).length + neededSlots > 125) {
        if ((ch._fullWarnCd || 0) <= 0) {
          ch._fullWarnCd = 3.0;
          G.say(`🎒 Túi đồ gần đầy! Cần trống ít nhất ${neededSlots} ô để mở Rương Báu không mất đồ.`, 3.5);
        }
        continue;
      }
      ch.opened = true;
      const gold = 160 + ch.tier * 90;
      P.gold += gold;
      P.pot += 2;
      const extras = [];
      if (ch.hidden) {
        const stoneQty = 2 + ch.tier;
        addItemToBag(P, makeMaterial('enhance_stone', stoneQty));
        extras.push(`${stoneQty} Đá Cường Hóa`);
        if (ch.tier >= 3) {
          addItemToBag(P, makeMaterial('protect_charm', 1));
          extras.push('1 Bùa Bảo Hộ');
        }
        addItemToBag(P, makeMaterial(ch.tier >= 4 ? 'herb_10000' : 'herb_1000', 2));
        extras.push(ch.tier >= 4 ? '2 Tiên Thảo Vạn Năm' : '2 Linh Thảo Ngàn Năm');
      }
      const it = makeItem(ch.tier);
      const addedGear = addItemToBag(P, it);
      const gearTxt = addedGear ? `${it.n}` : 'Túi trang bị đầy';
      const extraTxt = extras.length ? ` · ${extras.join(', ')}` : '';
      G.say(`🎁 Mở Rương Báu! +${gold} Linh Thạch Hạ Phẩm, 2 Đan, ${gearTxt}${extraTxt}!`, 5.5);
      audio.playPickup();
      G.checkQuestProgress('chest');
      const dgLabel = dg.name || 'Bí Cảnh';
      rollDivineManualDrop(G, dgLabel);
      grantRandomWorldManualDrop(G, dgLabel, 0.45);
      rollPillRecipeDrop(G, dgLabel);
      rollDivineFurnaceDiscovery(G, dgLabel);
    }
  }
}
