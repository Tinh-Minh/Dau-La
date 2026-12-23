// Hệ Thống 32 Loại Đan Lô (12 Thường, 10 Cấp Cao, 5 Sử Thi, CHỈ 5 Cấp Thần Duy Nhất Toàn Game) — Giai đoạn 4 (v19)
import { canDropDivineItem, lockDivineItem, syncGlobalDivinePoolOwner, transferGlobalDivinePoolOwner } from '../services/worldGlobalRegistry.js';
import { MAX_BAG } from './items.js';

const FURNACE_OWNERS_KEY = 'dtdl_divine_furnace_owners_v19';
let memoryOwners = {};

function readOwners() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      const raw = localStorage.getItem(FURNACE_OWNERS_KEY);
      if (raw) {
        memoryOwners = JSON.parse(raw);
        return memoryOwners;
      }
    }
  } catch (_) {}
  return memoryOwners;
}

function writeOwners(obj) {
  memoryOwners = obj;
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(FURNACE_OWNERS_KEY, JSON.stringify(obj));
    }
  } catch (_) {}
  return obj;
}

export const FURNACES_32 = [
  {
    "id": "furnace_01",
    "name": "Lò Đồng Thanh",
    "n": "Lò Đồng Thanh",
    "icon": "furnace_01",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "hp",
    "tempBuffType": "atk",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 280,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_02",
    "name": "Lò Thiết Hỏa",
    "n": "Lò Thiết Hỏa",
    "icon": "furnace_02",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "xp",
    "tempBuffType": "atk",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 320,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_03",
    "name": "Lò Bạch Ngọc Sơ Cấp",
    "n": "Lò Bạch Ngọc Sơ Cấp",
    "icon": "furnace_03",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "mp",
    "tempBuffType": "def",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 350,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_04",
    "name": "Lò Gốm Linh Thổ",
    "n": "Lò Gốm Linh Thổ",
    "icon": "furnace_04",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "hp",
    "tempBuffType": "def",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 260,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_05",
    "name": "Lò Thanh Thạch Đỉnh",
    "n": "Lò Thanh Thạch Đỉnh",
    "icon": "furnace_05",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "def",
    "tempBuffType": "def",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 300,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_06",
    "name": "Lò Hắc Thiết Luyện Đan",
    "n": "Lò Hắc Thiết Luyện Đan",
    "icon": "furnace_06",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "atk",
    "tempBuffType": "atk",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 340,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_07",
    "name": "Lò Hoàng Đồng Cổ",
    "n": "Lò Hoàng Đồng Cổ",
    "icon": "furnace_07",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "xp",
    "tempBuffType": "spd",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 360,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_08",
    "name": "Lò Chu Sa Đan Lô",
    "n": "Lò Chu Sa Đan Lô",
    "icon": "furnace_08",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "hp",
    "tempBuffType": "crit",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 380,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_09",
    "name": "Lò Lam Điền Ngọc Lô",
    "n": "Lò Lam Điền Ngọc Lô",
    "icon": "furnace_09",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "mp",
    "tempBuffType": "spd",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 390,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_10",
    "name": "Lò Mộc Linh Dược Đỉnh",
    "n": "Lò Mộc Linh Dược Đỉnh",
    "icon": "furnace_10",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "antidote",
    "tempBuffType": "def",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 310,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_11",
    "name": "Lò Ngân Ti Tiểu Lô",
    "n": "Lò Ngân Ti Tiểu Lô",
    "icon": "furnace_11",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "spd",
    "tempBuffType": "spd",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 400,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_12",
    "name": "Lò Phong Hỏa Đồng Lô",
    "n": "Lò Phong Hỏa Đồng Lô",
    "icon": "furnace_12",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "specialty": "atk",
    "tempBuffType": "atk",
    "failReduce": 0.05,
    "statBonus": 0.08,
    "tempBuffChance": 0.1,
    "tempBuffDur": 30,
    "tempBuffVal": 0.05,
    "basePrice": 420,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Thường · Giảm -5% hư đan · +8% dược lực · 10% gắn Buff 30s."
  },
  {
    "id": "furnace_13",
    "name": "Tử Tinh Lôi Đỉnh",
    "n": "Tử Tinh Lôi Đỉnh",
    "icon": "furnace_13",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "atk",
    "tempBuffType": "crit",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1400,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_14",
    "name": "Huyền Băng Hàn Ngọc Lô",
    "n": "Huyền Băng Hàn Ngọc Lô",
    "icon": "furnace_14",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "mp",
    "tempBuffType": "def",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1500,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_15",
    "name": "Xích Viêm Hỏa Linh Đỉnh",
    "n": "Xích Viêm Hỏa Linh Đỉnh",
    "icon": "furnace_15",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "xp",
    "tempBuffType": "atk",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1650,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_16",
    "name": "Thanh Mộc Bách Thảo Đỉnh",
    "n": "Thanh Mộc Bách Thảo Đỉnh",
    "icon": "furnace_16",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "hp",
    "tempBuffType": "def",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1550,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_17",
    "name": "Huyền Vũ Trấn Hải Lô",
    "n": "Huyền Vũ Trấn Hải Lô",
    "icon": "furnace_17",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "def",
    "tempBuffType": "def",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1700,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_18",
    "name": "Kim Cang Phục Ma Đỉnh",
    "n": "Kim Cang Phục Ma Đỉnh",
    "icon": "furnace_18",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "atk",
    "tempBuffType": "atk",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1800,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_19",
    "name": "Nguyệt Hoa Lưu Ly Lô",
    "n": "Nguyệt Hoa Lưu Ly Lô",
    "icon": "furnace_19",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "mp",
    "tempBuffType": "spd",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1600,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_20",
    "name": "Tinh Thần Ngưng Quang Đỉnh",
    "n": "Tinh Thần Ngưng Quang Đỉnh",
    "icon": "furnace_20",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "xp",
    "tempBuffType": "crit",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1900,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_21",
    "name": "Bích Lân Dược Vương Lô",
    "n": "Bích Lân Dược Vương Lô",
    "icon": "furnace_21",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "antidote",
    "tempBuffType": "def",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1750,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_22",
    "name": "Thanh Phong Tụ Linh Đỉnh",
    "n": "Thanh Phong Tụ Linh Đỉnh",
    "icon": "furnace_22",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "specialty": "spd",
    "tempBuffType": "spd",
    "failReduce": 0.15,
    "statBonus": 0.18,
    "tempBuffChance": 0.25,
    "tempBuffDur": 60,
    "tempBuffVal": 0.12,
    "basePrice": 1850,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Cao · Giảm -15% hư đan · +18% dược lực · 25% gắn Buff 60s."
  },
  {
    "id": "furnace_23",
    "name": "Cửu U Ma Hỏa Thần Lô",
    "n": "Cửu U Ma Hỏa Thần Lô",
    "icon": "furnace_23",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "specialty": "atk",
    "tempBuffType": "crit",
    "failReduce": 0.3,
    "statBonus": 0.35,
    "tempBuffChance": 0.5,
    "tempBuffDur": 120,
    "tempBuffVal": 0.22,
    "basePrice": 8500,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Sử Thi · Giảm -30% hư đan · +35% dược lực · 50% gắn Buff 120s."
  },
  {
    "id": "furnace_24",
    "name": "Thái Dương Chân Hỏa Đỉnh",
    "n": "Thái Dương Chân Hỏa Đỉnh",
    "icon": "furnace_24",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "specialty": "xp",
    "tempBuffType": "atk",
    "failReduce": 0.3,
    "statBonus": 0.35,
    "tempBuffChance": 0.5,
    "tempBuffDur": 120,
    "tempBuffVal": 0.22,
    "basePrice": 9200,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Sử Thi · Giảm -30% hư đan · +35% dược lực · 50% gắn Buff 120s."
  },
  {
    "id": "furnace_25",
    "name": "Băng Hoàng Tuyết Liên Đỉnh",
    "n": "Băng Hoàng Tuyết Liên Đỉnh",
    "icon": "furnace_25",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "specialty": "hp",
    "tempBuffType": "def",
    "failReduce": 0.3,
    "statBonus": 0.35,
    "tempBuffChance": 0.5,
    "tempBuffDur": 120,
    "tempBuffVal": 0.22,
    "basePrice": 8800,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Sử Thi · Giảm -30% hư đan · +35% dược lực · 50% gắn Buff 120s."
  },
  {
    "id": "furnace_26",
    "name": "Thiên Cơ Ngũ Hành Đỉnh",
    "n": "Thiên Cơ Ngũ Hành Đỉnh",
    "icon": "furnace_26",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "specialty": "trib",
    "tempBuffType": "trib",
    "failReduce": 0.3,
    "statBonus": 0.35,
    "tempBuffChance": 0.5,
    "tempBuffDur": 120,
    "tempBuffVal": 0.22,
    "basePrice": 9800,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Sử Thi · Giảm -30% hư đan · +35% dược lực · 50% gắn Buff 120s."
  },
  {
    "id": "furnace_27",
    "name": "Vạn Cổ Dược Tôn Bảo Đỉnh",
    "n": "Vạn Cổ Dược Tôn Bảo Đỉnh",
    "icon": "furnace_27",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "specialty": "rootbone",
    "tempBuffType": "def",
    "failReduce": 0.3,
    "statBonus": 0.35,
    "tempBuffChance": 0.5,
    "tempBuffDur": 120,
    "tempBuffVal": 0.22,
    "basePrice": 10500,
    "isDivineUnique": false,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Sử Thi · Giảm -30% hư đan · +35% dược lực · 50% gắn Buff 120s."
  },
  {
    "id": "furnace_28",
    "name": "Cửu Long Thần Nông Đỉnh",
    "n": "Cửu Long Thần Nông Đỉnh",
    "icon": "furnace_28",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "specialty": "hp",
    "tempBuffType": "immortal_regen",
    "failReduce": 0.5,
    "statBonus": 0.6,
    "tempBuffChance": 0.85,
    "tempBuffDur": 240,
    "tempBuffVal": 0.4,
    "basePrice": 120000,
    "isDivineUnique": true,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Thần · Giảm -50% hư đan · +60% dược lực · 85% gắn Buff 240s. 🌟 DUY NHẤT TOÀN GAME (Giao dịch Chợ được!)"
  },
  {
    "id": "furnace_29",
    "name": "Thái Thượng Bát Quái Lô",
    "n": "Thái Thượng Bát Quái Lô",
    "icon": "furnace_29",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "specialty": "xp",
    "tempBuffType": "qi_speed_40",
    "failReduce": 0.5,
    "statBonus": 0.6,
    "tempBuffChance": 0.85,
    "tempBuffDur": 240,
    "tempBuffVal": 0.4,
    "basePrice": 135000,
    "isDivineUnique": true,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Thần · Giảm -50% hư đan · +60% dược lực · 85% gắn Buff 240s. 🌟 DUY NHẤT TOÀN GAME (Giao dịch Chợ được!)"
  },
  {
    "id": "furnace_30",
    "name": "Hỗn Độn Càn Khôn Đỉnh",
    "n": "Hỗn Độn Càn Khôn Đỉnh",
    "icon": "furnace_30",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "specialty": "all",
    "tempBuffType": "crit_atk_35",
    "failReduce": 0.5,
    "statBonus": 0.6,
    "tempBuffChance": 0.85,
    "tempBuffDur": 240,
    "tempBuffVal": 0.4,
    "basePrice": 150000,
    "isDivineUnique": true,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Thần · Giảm -50% hư đan · +60% dược lực · 85% gắn Buff 240s. 🌟 DUY NHẤT TOÀN GAME (Giao dịch Chợ được!)"
  },
  {
    "id": "furnace_31",
    "name": "Phượng Hoàng Niết Bàn Lô",
    "n": "Phượng Hoàng Niết Bàn Lô",
    "icon": "furnace_31",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "specialty": "revive",
    "tempBuffType": "guard_50",
    "failReduce": 0.5,
    "statBonus": 0.6,
    "tempBuffChance": 0.85,
    "tempBuffDur": 240,
    "tempBuffVal": 0.4,
    "basePrice": 140000,
    "isDivineUnique": true,
    "doubleYieldChance": 0,
    "desc": "Đan Lô phẩm Cấp Thần · Giảm -50% hư đan · +60% dược lực · 85% gắn Buff 240s. 🌟 DUY NHẤT TOÀN GAME (Giao dịch Chợ được!)"
  },
  {
    "id": "furnace_32",
    "name": "Tạo Hóa Thanh Liên Đỉnh",
    "n": "Tạo Hóa Thanh Liên Đỉnh",
    "icon": "furnace_32",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "specialty": "rootbone_double",
    "tempBuffType": "double_yield",
    "failReduce": 0.5,
    "statBonus": 0.6,
    "tempBuffChance": 0.85,
    "tempBuffDur": 240,
    "tempBuffVal": 0.4,
    "basePrice": 160000,
    "isDivineUnique": true,
    "doubleYieldChance": 0.35,
    "desc": "Đan Lô phẩm Cấp Thần · Giảm -50% hư đan · +60% dược lực · 85% gắn Buff 240s. 🌟 DUY NHẤT TOÀN GAME (Giao dịch Chợ được!)"
  }
];

export const FURNACES_32_BY_ID = Object.fromEntries(FURNACES_32.map((f) => [f.id, f]));
export const DIVINE_FURNACES_5 = FURNACES_32.filter((f) => f.isDivineUnique);

export function getDivineFurnaceOwners() {
  return { ...readOwners() };
}

export function getUnclaimedDivineFurnaces() {
  const owners = readOwners();
  return DIVINE_FURNACES_5.filter((f) => !owners[f.id]);
}

/**
 * Xác nhận sở hữu 1 trong 5 Đan Lô Cấp Thần duy nhất toàn thế giới.
 * Khi cả 5 đã có chủ, KHÔNG BAO GIỜ spawn chiếc thứ 6!
 */
export function claimDivineFurnace(furnaceId, ownerId, nowMs = Date.now(), rng = Math.random) {
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f || !f.isDivineUnique) return { ok: false, error: 'Không phải Đan Lô Cấp Thần.' };
  const owners = readOwners();
  if (owners[furnaceId]) {
    return { ok: false, alreadyOwned: true, ownerId: owners[furnaceId].ownerId, error: 'Đan Lô Cấp Thần này đã có chủ sở hữu trong thế giới!' };
  }
  owners[furnaceId] = { ownerId, claimedAt: nowMs, lastTransferredAt: nowMs };
  writeOwners(owners);
  syncGlobalDivinePoolOwner('divine_furnaces', furnaceId, ownerId, ownerId, nowMs);
  // Lock next divine furnace search globally for 22-44h
  const lock = lockDivineItem('divine_furnace_global_search', ownerId, nowMs, rng);
  return { ok: true, furnace: f, ownerId, lock };
}

/**
 * Chuyển quyền sở hữu Đan Lô Cấp Thần khi giao dịch trên Chợ / Sạp / NPC (tổng số luôn là 5).
 */
export function transferDivineFurnaceOwnership(furnaceId, newOwnerId, nowMs = Date.now()) {
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f || !f.isDivineUnique) return { ok: true, nonDivine: true };
  const owners = readOwners();
  owners[furnaceId] = {
    ownerId: newOwnerId,
    claimedAt: owners[furnaceId]?.claimedAt || nowMs,
    lastTransferredAt: nowMs,
  };
  writeOwners(owners);
  transferGlobalDivinePoolOwner('divine_furnaces', furnaceId, newOwnerId, newOwnerId, nowMs);
  return { ok: true, furnaceId, newOwnerId };
}

export function rollDivineFurnaceDiscovery(G, activityLabel = 'Boss Tối Thượng', rng = Math.random, nowMs = Date.now()) {
  const unclaimed = getUnclaimedDivineFurnaces();
  if (!unclaimed.length) return null; // Đã đủ 5/5 chủ sở hữu -> KHÔNG BAO GIỜ spawn chiếc thứ 6!
  if (!canDropDivineItem('divine_furnace_global_search', nowMs)) return null;
  if (rng() >= 0.01) return null;

  const chosen = unclaimed[Math.floor(rng() * unclaimed.length)];
  const accId = (G && G.user && G.user.id) || (G && G.P && G.P.name) || 'guest_offline';
  const res = claimDivineFurnace(chosen.id, accId, nowMs, rng);
  if (!res.ok) return null;

  const tradeItem = makeFurnaceTradeItem(chosen.id);
  let storedIn = 'bag';
  if (G && G.P) {
    if (!Array.isArray(G.P.ownedFurnaces)) G.P.ownedFurnaces = [];
    if (!G.P.ownedFurnaces.includes(chosen.id)) G.P.ownedFurnaces.push(chosen.id);
    if (!Array.isArray(G.P.bag)) G.P.bag = [];
    if (tradeItem) {
      if (G.P.bag.length < MAX_BAG) {
        G.P.bag.push(tradeItem);
      } else {
        if (!Array.isArray(G.P.warehouse)) G.P.warehouse = [];
        G.P.warehouse.push(tradeItem);
        storedIn = 'warehouse';
      }
    }
    const msg = `🔥 Thiên địa hiển linh! [${G.P.name || G.P.nm || 'Tu Sĩ'}] vừa khai quật được Đan Lô Cấp Thần duy nhất [${chosen.name}]!`;
    const extra = storedIn === 'warehouse' ? ' (📦 Túi đầy — đã tự động cất an toàn vào Kho Đồ Cá Nhân!)' : '';
    if (typeof G.say === 'function') G.say(msg + extra, 5.5);
    if (typeof G.broadcastSystem === 'function') G.broadcastSystem(msg);
    if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('divine_drop');
  }
  return { ...res, item: tradeItem, storedIn };
}

/**
 * Tạo vật phẩm Đan Lô để bỏ vào Túi / Bày Sạp Chợ / Giao Dịch Liên Tài Khoản / Bán cho NPC.
 */
export function makeFurnaceTradeItem(furnaceId) {
  const f = FURNACES_32_BY_ID[furnaceId];
  if (!f) return null;
  return {
    uid: `furn_${f.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    id: f.id,
    furnaceId: f.id,
    s: 'special',
    t: ({ thuong: 1, cap_cao: 2, su_thi: 4, cap_than: 5 })[f.tier] || 1,
    kind: 'furnace',
    slot: 'furnace',
    n: f.name,
    name: f.name,
    icon: f.icon,
    rarity: f.tier,
    rarityLabel: f.tierLabel,
    color: f.color,
    price: f.basePrice,
    isDivineUnique: f.isDivineUnique,
    desc: f.desc,
  };
}

export function resetDivineFurnaceRegistryForTests() {
  writeOwners({});
}
