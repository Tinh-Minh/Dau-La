import { spawnBeast, spawnBossCoMo, spawnHallGuard, spawnFinalBoss, spawnDungeonBoss } from '../entities/enemy.js';
import { makeItem, makeMaterial, addItemToBag } from '../config/items.js';
import { audio } from '../core/audio.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { grantRandomWorldManualDrop } from './manualDropPool.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { updateDungeon100 } from './dungeonEngine.js';

const HIDDEN_DUNGEON_SPECS = {
  wolf_cave: {
    name: 'Huyệt Động Cổ Lang',
    w: 1680, h: 1160, bg: '#1b2620', floorAccent: '#26362c',
    regionId: 0, trapType: 'spike', chestTier: 2,
    boss: { bossId: 'hidden_wolf_cave', name: 'Cổ Lang Vương Huyết Nguyệt', lv: 15, sprite: 'beast_silver_wolf_king', age: 8800, hpMult: 1.0 },
  },
  poison_maze: {
    name: 'Độc Chướng Mê Cung',
    w: 1760, h: 1220, bg: '#1f1829', floorAccent: '#2d223b',
    regionId: 1, trapType: 'poison', chestTier: 2,
    boss: { bossId: 'hidden_poison_maze', name: 'Độc Mẫu Mãng Xà Cổ', lv: 24, sprite: 'beast_python', age: 15000, hpMult: 1.05 },
  },
  dragon_palace: {
    name: 'Long Cung Thủy Đáy',
    w: 1800, h: 1240, bg: '#0f2836', floorAccent: '#163d52',
    regionId: 2, trapType: 'spike', chestTier: 3,
    boss: { bossId: 'hidden_dragon_palace', name: 'Bích Ngọc Thủy Long Vương', lv: 33, sprite: 'beast_jade_leviathan', age: 25000, hpMult: 1.1 },
  },
  thunder_hall: {
    name: 'Lôi Đế Cổ Điện',
    w: 1840, h: 1240, bg: '#1b1733', floorAccent: '#28224a',
    regionId: 3, trapType: 'thunder', chestTier: 3,
    boss: { bossId: 'hidden_thunder_hall', name: 'Lôi Đế Thái Cổ Thần Thú', lv: 43, sprite: 'beast_thunder_sovereign', age: 42000, hpMult: 1.15 },
  },
  pyramid: {
    name: 'Hoàng Sa Kim Tự Tháp',
    w: 1800, h: 1220, bg: '#302414', floorAccent: '#47361e',
    regionId: 5, trapType: 'fire', chestTier: 3,
    boss: { bossId: 'hidden_pyramid', name: 'Hoàng Sa Pháp Lão Cự Nhân', lv: 44, sprite: 'beast_sand_colossus', age: 45000, hpMult: 1.15 },
  },
  blood_cavern: {
    name: 'Huyết Hải Ma Quật',
    w: 1860, h: 1260, bg: '#2b1016', floorAccent: '#421822',
    regionId: 6, trapType: 'fire', chestTier: 4,
    boss: { bossId: 'hidden_blood_cavern', name: 'Huyết Hải Ma Tôn Thức Tỉnh', lv: 52, sprite: 'beast_blood_fiend', age: 65000, hpMult: 1.2 },
  },
  nether_valley: {
    name: 'U Minh Hoàng Tuyền Cốc',
    w: 1880, h: 1260, bg: '#121226', floorAccent: '#1e1e3d',
    regionId: 7, trapType: 'poison', chestTier: 4,
    boss: { bossId: 'hidden_nether_valley', name: 'U Minh Tử Thần Chí Tôn', lv: 61, sprite: 'beast_nether_reaper', age: 82000, hpMult: 1.25 },
  },
  ice_palace: {
    name: 'Hàn Băng Tuyệt Cung',
    w: 1900, h: 1280, bg: '#132838', floorAccent: '#1d3d54',
    regionId: 8, trapType: 'ice', chestTier: 4,
    boss: { bossId: 'hidden_ice_palace', name: 'Hàn Băng Cự Thần Vương', lv: 70, sprite: 'beast_frost_titan', age: 98000, hpMult: 1.3 },
  },
};

export function buildDungeon(id) {
  if (HIDDEN_DUNGEON_SPECS[id]) {
    const spec = HIDDEN_DUNGEON_SPECS[id];
    const { w, h } = spec;
    const walls = [
      { x: 0, y: 0, w, h: 36 },
      { x: 0, y: h - 36, w, h: 36 },
      { x: 0, y: 0, w: 36, h },
      { x: w - 36, y: 0, w: 36, h },
      // Architectural corridors & boss sanctuary columns (never blocking entry or boss)
      { x: Math.round(w * 0.25), y: 180, w: 54, h: 280 },
      { x: Math.round(w * 0.25), y: h - 460, w: 54, h: 280 },
      { x: Math.round(w * 0.54), y: 150, w: 54, h: 310 },
      { x: Math.round(w * 0.54), y: h - 460, w: 54, h: 310 },
    ];
    const traps = [
      { x: Math.round(w * 0.39), y: Math.round(h * 0.34), r: 46, cd: 0, type: spec.trapType },
      { x: Math.round(w * 0.39), y: Math.round(h * 0.66), r: 46, cd: 0, type: spec.trapType },
      { x: Math.round(w * 0.68), y: Math.round(h * 0.28), r: 48, cd: 0, type: spec.trapType },
      { x: Math.round(w * 0.68), y: Math.round(h * 0.72), r: 48, cd: 0, type: spec.trapType },
    ];
    const chests = [
      { x: Math.round(w * 0.38), y: 140, opened: false, tier: spec.chestTier, hidden: true },
      { x: Math.round(w * 0.68), y: h - 140, opened: false, tier: Math.min(4, spec.chestTier + 1), hidden: true },
      { x: w - 150, y: 160, opened: false, tier: Math.min(4, spec.chestTier + 1), hidden: true },
    ];
    const enemies = [];
    for (let i = 0; i < 6; i++) {
      const b = spawnBeast(spec.regionId, i % 2 === 0);
      b.x = Math.round(w * 0.34) + (i % 3) * 190;
      b.y = 260 + Math.floor(i / 3) * (h - 520);
      b.homeX = b.x;
      b.homeY = b.y;
      b.inDungeon = true;
      enemies.push(b);
    }
    const dgBoss = spawnDungeonBoss({
      ...spec.boss,
      dungeonId: id,
      x: w - 260,
      y: Math.round(h / 2),
    });
    dgBoss.homeX = dgBoss.x; dgBoss.homeY = dgBoss.y; dgBoss.inDungeon = true;
    enemies.push(dgBoss);

    return {
      id,
      name: spec.name,
      isHidden: true,
      w, h,
      bg: spec.bg,
      floorAccent: spec.floorAccent,
      entry: { x: 160, y: Math.round(h / 2) },
      exit: { x: 115, y: Math.round(h / 2) },
      walls,
      traps,
      chests,
      enemies,
    };
  }

  if (id === 'tomb') {
    const w = 1600, h = 1200;
    const walls = [
      { x: 0, y: 0, w, h: 36 },
      { x: 0, y: h - 36, w, h: 36 },
      { x: 0, y: 0, w: 36, h },
      { x: w - 36, y: 0, w: 36, h },
      { x: 380, y: 260, w: 50, h: 340 },
      { x: 380, y: 760, w: 50, h: 200 },
      { x: 860, y: 180, w: 50, h: 280 },
      { x: 860, y: 660, w: 50, h: 340 },
    ];
    const traps = [
      { x: 600, y: 420, r: 44, cd: 0, type: 'spike' },
      { x: 600, y: 780, r: 44, cd: 0, type: 'fire' },
      { x: 1080, y: 340, r: 46, cd: 0, type: 'fire' },
      { x: 1080, y: 840, r: 46, cd: 0, type: 'spike' },
    ];
    const chests = [
      { x: 560, y: 160, opened: false, tier: 2 },
      { x: 1040, y: 1020, opened: false, tier: 3 },
    ];
    const enemies = [];
    for (let i = 0; i < 6; i++) {
      const b = spawnBeast(i < 3 ? 1 : 2, i % 2 === 0);
      b.x = 520 + (i % 3) * 180;
      b.y = 260 + Math.floor(i / 3) * 520;
      b.homeX = b.x;
      b.homeY = b.y;
      b.inDungeon = true;
      enemies.push(b);
    }
    const tombBoss = spawnBossCoMo(1320, 600);
    tombBoss.homeX = tombBoss.x; tombBoss.homeY = tombBoss.y; tombBoss.inDungeon = true;
    enemies.push(tombBoss);

    return {
      id: 'tomb',
      name: 'Cổ Mộ Hồn Thú',
      w, h,
      bg: '#231c30',
      floorAccent: '#332845',
      entry: { x: 160, y: 600 },
      exit: { x: 120, y: 600 },
      walls,
      traps,
      chests,
      enemies,
    };
  }

  // Legacy Bí Cảnh 2: Hồn Điện Tổng Đàn (1800x1200)
  const w = 1800, h = 1200;
  const walls = [
    { x: 0, y: 0, w, h: 36 },
    { x: 0, y: h - 36, w, h: 36 },
    { x: 0, y: 0, w: 36, h },
    { x: w - 36, y: 0, w: 36, h },
    { x: 480, y: 180, w: 60, h: 300 },
    { x: 480, y: 720, w: 60, h: 300 },
    { x: 1080, y: 160, w: 60, h: 300 },
    { x: 1080, y: 740, w: 60, h: 300 },
  ];
  const traps = [
    { x: 760, y: 380, r: 48, cd: 0, type: 'fire' },
    { x: 760, y: 820, r: 48, cd: 0, type: 'fire' },
    { x: 1280, y: 600, r: 52, cd: 0, type: 'spike' },
  ];
  const chests = [
    { x: 760, y: 160, opened: false, tier: 3 },
    { x: 1260, y: 180, opened: false, tier: 4 },
  ];
  const enemies = [
    spawnHallGuard(760, 560, 1),
    spawnHallGuard(920, 680, 2),
    spawnFinalBoss(1480, 600),
  ].map((e) => { e.homeX = e.x; e.homeY = e.y; e.inDungeon = true; return e; });

  return {
    id: 'hall',
    name: 'Hồn Điện Tổng Đàn',
    w, h,
    bg: '#1c1218',
    floorAccent: '#2f1c26',
    entry: { x: 160, y: 600 },
    exit: { x: 120, y: 600 },
    walls,
    traps,
    chests,
    enemies,
  };
}

export function updateDungeon(G, dt) {
  const { dungeon: dg, P, FX } = G;
  if (!dg) return;
  if (dg.isDungeon100) updateDungeon100(G, dt);

  // Traps
  for (const tr of dg.traps) {
    tr.cd = Math.max(0, tr.cd - dt);
    if (Math.hypot(P.x - tr.x, P.y - tr.y) < tr.r && tr.cd <= 0) {
      tr.cd = 1.6;
      const dmg = Math.round(16 + P.lv * 1.6);
      G.hurtPlayer(dmg, P.lv);
      const col = tr.type === 'fire' ? '#ff5722' : tr.type === 'poison' ? '#ab47bc' : tr.type === 'thunder' ? '#7c4dff' : tr.type === 'ice' ? '#40c4ff' : '#e0e0e0';
      FX.push({ k: 'r', x: tr.x, y: tr.y, r: tr.r, c: col, life: 0.4, m: 0.4 });
    }
  }

  // Chests — Hidden Dungeon chests drop Đá Cường Hóa, Bùa Bảo Hộ, Tiên Thảo Vạn Năm & rare gear!
  for (const ch of dg.chests) {
    if (ch._fullWarnCd > 0) ch._fullWarnCd = Math.max(0, ch._fullWarnCd - dt);
    if (!ch.opened && Math.hypot(P.x - ch.x, P.y - ch.y) < 44) {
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
      G.say(`🎁 Mở Rương Báu! +${gold} LT, 2 Đan, ${gearTxt}${extraTxt}!`, 5.5);
      audio.playPickup();
      G.checkQuestProgress('chest');
      const dgLabel = dg.name || 'Phó Bản Ẩn';
      rollDivineManualDrop(G, dgLabel);
      grantRandomWorldManualDrop(G, dgLabel, 0.45);
      rollPillRecipeDrop(G, dgLabel);
      rollDivineFurnaceDiscovery(G, dgLabel);
    }
  }
}
