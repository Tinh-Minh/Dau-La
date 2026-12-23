// Kho 108 Bộ Công Thức Đan Dược (48 Thường 10%, 32 Cấp Cao 5%, 18 Sử Thi 2%, 10 Cấp Thần 1%) — Giai đoạn 4 (v19)
import { canDropDivineItem, lockDivineItem } from '../services/worldGlobalRegistry.js';
import { MAX_BAG } from './items.js';

export const RECIPE_DROP_RATES = {
  thuong: 0.10,
  cap_cao: 0.05,
  su_thi: 0.02,
  cap_than: 0.01,
};

export const PILL_RECIPES_108 = [
  {
    "id": "pillrec_001",
    "name": "Hồi Huyết Đan",
    "n": "Hồi Huyết Đan",
    "icon": "pillrec_001",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 28,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Huyết Đan."
  },
  {
    "id": "pillrec_002",
    "name": "Tụ Khí Đan",
    "n": "Tụ Khí Đan",
    "icon": "pillrec_002",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 30,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Khí Đan."
  },
  {
    "id": "pillrec_003",
    "name": "Tụ Linh Đan Sơ Cấp",
    "n": "Tụ Linh Đan Sơ Cấp",
    "icon": "pillrec_003",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 45,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Linh Đan Sơ Cấp."
  },
  {
    "id": "pillrec_004",
    "name": "Hồi Thể Lực Đan",
    "n": "Hồi Thể Lực Đan",
    "icon": "pillrec_004",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "stamina",
    "baseVal": 50,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 1
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Thể Lực Đan."
  },
  {
    "id": "pillrec_005",
    "name": "Thanh Tâm Giải Độc Đan",
    "n": "Thanh Tâm Giải Độc Đan",
    "icon": "pillrec_005",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "antidote",
    "baseVal": 25,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tâm Giải Độc Đan."
  },
  {
    "id": "pillrec_006",
    "name": "Tật Phong Bộ Đan",
    "n": "Tật Phong Bộ Đan",
    "icon": "pillrec_006",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 15,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tật Phong Bộ Đan."
  },
  {
    "id": "pillrec_007",
    "name": "Sinh Huyết Hoàn",
    "n": "Sinh Huyết Hoàn",
    "icon": "pillrec_007",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 34,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Sinh Huyết Hoàn."
  },
  {
    "id": "pillrec_008",
    "name": "Ngưng Khí Hoàn",
    "n": "Ngưng Khí Hoàn",
    "icon": "pillrec_008",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 35,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Ngưng Khí Hoàn."
  },
  {
    "id": "pillrec_009",
    "name": "Dưỡng Nguyên Đan",
    "n": "Dưỡng Nguyên Đan",
    "icon": "pillrec_009",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 55,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 3
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Dưỡng Nguyên Đan."
  },
  {
    "id": "pillrec_010",
    "name": "Bạch Thảo Lộ",
    "n": "Bạch Thảo Lộ",
    "icon": "pillrec_010",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 32,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Bạch Thảo Lộ."
  },
  {
    "id": "pillrec_011",
    "name": "Thanh Tuyền Hoàn",
    "n": "Thanh Tuyền Hoàn",
    "icon": "pillrec_011",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 34,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tuyền Hoàn."
  },
  {
    "id": "pillrec_012",
    "name": "Khinh Thân Đan",
    "n": "Khinh Thân Đan",
    "icon": "pillrec_012",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 18,
    "matCostGold": 40,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Khinh Thân Đan."
  },
  {
    "id": "pillrec_013",
    "name": "Hồi Huyết Đan (Nhị Phẩm)",
    "n": "Hồi Huyết Đan (Nhị Phẩm)",
    "icon": "pillrec_013",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 32,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Huyết Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_014",
    "name": "Tụ Khí Đan (Nhị Phẩm)",
    "n": "Tụ Khí Đan (Nhị Phẩm)",
    "icon": "pillrec_014",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 34,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Khí Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_015",
    "name": "Tụ Linh Đan Sơ Cấp (Nhị Phẩm)",
    "n": "Tụ Linh Đan Sơ Cấp (Nhị Phẩm)",
    "icon": "pillrec_015",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 51,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Linh Đan Sơ Cấp (Nhị Phẩm)."
  },
  {
    "id": "pillrec_016",
    "name": "Hồi Thể Lực Đan (Nhị Phẩm)",
    "n": "Hồi Thể Lực Đan (Nhị Phẩm)",
    "icon": "pillrec_016",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "stamina",
    "baseVal": 57,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 1
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Thể Lực Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_017",
    "name": "Thanh Tâm Giải Độc Đan (Nhị Phẩm)",
    "n": "Thanh Tâm Giải Độc Đan (Nhị Phẩm)",
    "icon": "pillrec_017",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "antidote",
    "baseVal": 28,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tâm Giải Độc Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_018",
    "name": "Tật Phong Bộ Đan (Nhị Phẩm)",
    "n": "Tật Phong Bộ Đan (Nhị Phẩm)",
    "icon": "pillrec_018",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 17,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tật Phong Bộ Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_019",
    "name": "Sinh Huyết Hoàn (Nhị Phẩm)",
    "n": "Sinh Huyết Hoàn (Nhị Phẩm)",
    "icon": "pillrec_019",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 39,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Sinh Huyết Hoàn (Nhị Phẩm)."
  },
  {
    "id": "pillrec_020",
    "name": "Ngưng Khí Hoàn (Nhị Phẩm)",
    "n": "Ngưng Khí Hoàn (Nhị Phẩm)",
    "icon": "pillrec_020",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 40,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Ngưng Khí Hoàn (Nhị Phẩm)."
  },
  {
    "id": "pillrec_021",
    "name": "Dưỡng Nguyên Đan (Nhị Phẩm)",
    "n": "Dưỡng Nguyên Đan (Nhị Phẩm)",
    "icon": "pillrec_021",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 63,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 3
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Dưỡng Nguyên Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_022",
    "name": "Bạch Thảo Lộ (Nhị Phẩm)",
    "n": "Bạch Thảo Lộ (Nhị Phẩm)",
    "icon": "pillrec_022",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 36,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Bạch Thảo Lộ (Nhị Phẩm)."
  },
  {
    "id": "pillrec_023",
    "name": "Thanh Tuyền Hoàn (Nhị Phẩm)",
    "n": "Thanh Tuyền Hoàn (Nhị Phẩm)",
    "icon": "pillrec_023",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 39,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tuyền Hoàn (Nhị Phẩm)."
  },
  {
    "id": "pillrec_024",
    "name": "Khinh Thân Đan (Nhị Phẩm)",
    "n": "Khinh Thân Đan (Nhị Phẩm)",
    "icon": "pillrec_024",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 20,
    "matCostGold": 55,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Khinh Thân Đan (Nhị Phẩm)."
  },
  {
    "id": "pillrec_025",
    "name": "Hồi Huyết Đan (Tam Phẩm)",
    "n": "Hồi Huyết Đan (Tam Phẩm)",
    "icon": "pillrec_025",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 36,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Huyết Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_026",
    "name": "Tụ Khí Đan (Tam Phẩm)",
    "n": "Tụ Khí Đan (Tam Phẩm)",
    "icon": "pillrec_026",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 39,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Khí Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_027",
    "name": "Tụ Linh Đan Sơ Cấp (Tam Phẩm)",
    "n": "Tụ Linh Đan Sơ Cấp (Tam Phẩm)",
    "icon": "pillrec_027",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 58,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Linh Đan Sơ Cấp (Tam Phẩm)."
  },
  {
    "id": "pillrec_028",
    "name": "Hồi Thể Lực Đan (Tam Phẩm)",
    "n": "Hồi Thể Lực Đan (Tam Phẩm)",
    "icon": "pillrec_028",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "stamina",
    "baseVal": 65,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 1
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Thể Lực Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_029",
    "name": "Thanh Tâm Giải Độc Đan (Tam Phẩm)",
    "n": "Thanh Tâm Giải Độc Đan (Tam Phẩm)",
    "icon": "pillrec_029",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "antidote",
    "baseVal": 32,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tâm Giải Độc Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_030",
    "name": "Tật Phong Bộ Đan (Tam Phẩm)",
    "n": "Tật Phong Bộ Đan (Tam Phẩm)",
    "icon": "pillrec_030",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 19,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tật Phong Bộ Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_031",
    "name": "Sinh Huyết Hoàn (Tam Phẩm)",
    "n": "Sinh Huyết Hoàn (Tam Phẩm)",
    "icon": "pillrec_031",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 44,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Sinh Huyết Hoàn (Tam Phẩm)."
  },
  {
    "id": "pillrec_032",
    "name": "Ngưng Khí Hoàn (Tam Phẩm)",
    "n": "Ngưng Khí Hoàn (Tam Phẩm)",
    "icon": "pillrec_032",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 45,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Ngưng Khí Hoàn (Tam Phẩm)."
  },
  {
    "id": "pillrec_033",
    "name": "Dưỡng Nguyên Đan (Tam Phẩm)",
    "n": "Dưỡng Nguyên Đan (Tam Phẩm)",
    "icon": "pillrec_033",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 71,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 3
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Dưỡng Nguyên Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_034",
    "name": "Bạch Thảo Lộ (Tam Phẩm)",
    "n": "Bạch Thảo Lộ (Tam Phẩm)",
    "icon": "pillrec_034",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 41,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Bạch Thảo Lộ (Tam Phẩm)."
  },
  {
    "id": "pillrec_035",
    "name": "Thanh Tuyền Hoàn (Tam Phẩm)",
    "n": "Thanh Tuyền Hoàn (Tam Phẩm)",
    "icon": "pillrec_035",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 44,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tuyền Hoàn (Tam Phẩm)."
  },
  {
    "id": "pillrec_036",
    "name": "Khinh Thân Đan (Tam Phẩm)",
    "n": "Khinh Thân Đan (Tam Phẩm)",
    "icon": "pillrec_036",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 23,
    "matCostGold": 70,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Khinh Thân Đan (Tam Phẩm)."
  },
  {
    "id": "pillrec_037",
    "name": "Hồi Huyết Đan (Tinh Luyện)",
    "n": "Hồi Huyết Đan (Tinh Luyện)",
    "icon": "pillrec_037",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 40,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Huyết Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_038",
    "name": "Tụ Khí Đan (Tinh Luyện)",
    "n": "Tụ Khí Đan (Tinh Luyện)",
    "icon": "pillrec_038",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 43,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Khí Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_039",
    "name": "Tụ Linh Đan Sơ Cấp (Tinh Luyện)",
    "n": "Tụ Linh Đan Sơ Cấp (Tinh Luyện)",
    "icon": "pillrec_039",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 65,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tụ Linh Đan Sơ Cấp (Tinh Luyện)."
  },
  {
    "id": "pillrec_040",
    "name": "Hồi Thể Lực Đan (Tinh Luyện)",
    "n": "Hồi Thể Lực Đan (Tinh Luyện)",
    "icon": "pillrec_040",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "stamina",
    "baseVal": 72,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 1
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Hồi Thể Lực Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_041",
    "name": "Thanh Tâm Giải Độc Đan (Tinh Luyện)",
    "n": "Thanh Tâm Giải Độc Đan (Tinh Luyện)",
    "icon": "pillrec_041",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "antidote",
    "baseVal": 36,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tâm Giải Độc Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_042",
    "name": "Tật Phong Bộ Đan (Tinh Luyện)",
    "n": "Tật Phong Bộ Đan (Tinh Luyện)",
    "icon": "pillrec_042",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 21,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Tật Phong Bộ Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_043",
    "name": "Sinh Huyết Hoàn (Tinh Luyện)",
    "n": "Sinh Huyết Hoàn (Tinh Luyện)",
    "icon": "pillrec_043",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 49,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Sinh Huyết Hoàn (Tinh Luyện)."
  },
  {
    "id": "pillrec_044",
    "name": "Ngưng Khí Hoàn (Tinh Luyện)",
    "n": "Ngưng Khí Hoàn (Tinh Luyện)",
    "icon": "pillrec_044",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 50,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Ngưng Khí Hoàn (Tinh Luyện)."
  },
  {
    "id": "pillrec_045",
    "name": "Dưỡng Nguyên Đan (Tinh Luyện)",
    "n": "Dưỡng Nguyên Đan (Tinh Luyện)",
    "icon": "pillrec_045",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "xp_flat",
    "baseVal": 79,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 3
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Dưỡng Nguyên Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_046",
    "name": "Bạch Thảo Lộ (Tinh Luyện)",
    "n": "Bạch Thảo Lộ (Tinh Luyện)",
    "icon": "pillrec_046",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "hp_pct",
    "baseVal": 46,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Bạch Thảo Lộ (Tinh Luyện)."
  },
  {
    "id": "pillrec_047",
    "name": "Thanh Tuyền Hoàn (Tinh Luyện)",
    "n": "Thanh Tuyền Hoàn (Tinh Luyện)",
    "icon": "pillrec_047",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "mp_pct",
    "baseVal": 49,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Thanh Tuyền Hoàn (Tinh Luyện)."
  },
  {
    "id": "pillrec_048",
    "name": "Khinh Thân Đan (Tinh Luyện)",
    "n": "Khinh Thân Đan (Tinh Luyện)",
    "icon": "pillrec_048",
    "tier": "thuong",
    "tierLabel": "Thường",
    "color": "#3B3328",
    "dropRate": 0.1,
    "minCertLevel": 1,
    "effect": "buff_spd",
    "baseVal": 26,
    "matCostGold": 85,
    "mats": [
      {
        "kind": "herb_100",
        "qty": 2
      }
    ],
    "brewSec": 12,
    "desc": "Công thức Đan Cấp Thường (tỷ lệ rơi 10%) — Khinh Thân Đan (Tinh Luyện)."
  },
  {
    "id": "pillrec_049",
    "name": "Bạo Hỏa Công Kích Đan",
    "n": "Bạo Hỏa Công Kích Đan",
    "icon": "pillrec_049",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_atk",
    "baseVal": 20,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Bạo Hỏa Công Kích Đan."
  },
  {
    "id": "pillrec_050",
    "name": "Thiết Bì Hộ Thể Đan",
    "n": "Thiết Bì Hộ Thể Đan",
    "icon": "pillrec_050",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_def",
    "baseVal": 20,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Thiết Bì Hộ Thể Đan."
  },
  {
    "id": "pillrec_051",
    "name": "Lăng Ba Thân Pháp Đan",
    "n": "Lăng Ba Thân Pháp Đan",
    "icon": "pillrec_051",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_spd",
    "baseVal": 25,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Lăng Ba Thân Pháp Đan."
  },
  {
    "id": "pillrec_052",
    "name": "Trung Cấp Tụ Linh Đan",
    "n": "Trung Cấp Tụ Linh Đan",
    "icon": "pillrec_052",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "xp_flat",
    "baseVal": 140,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trung Cấp Tụ Linh Đan."
  },
  {
    "id": "pillrec_053",
    "name": "Trúc Cơ Phá Cảnh Đan",
    "n": "Trúc Cơ Phá Cảnh Đan",
    "icon": "pillrec_053",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 22,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trúc Cơ Phá Cảnh Đan."
  },
  {
    "id": "pillrec_054",
    "name": "Kim Đan Ngưng Kết Đan",
    "n": "Kim Đan Ngưng Kết Đan",
    "icon": "pillrec_054",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 26,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Kim Đan Ngưng Kết Đan."
  },
  {
    "id": "pillrec_055",
    "name": "Dưỡng Linh Thú Cưỡi Đan",
    "n": "Dưỡng Linh Thú Cưỡi Đan",
    "icon": "pillrec_055",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "mount_exp",
    "baseVal": 120,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Dưỡng Linh Thú Cưỡi Đan."
  },
  {
    "id": "pillrec_056",
    "name": "Cố Nguyên Đệ Tử Đan",
    "n": "Cố Nguyên Đệ Tử Đan",
    "icon": "pillrec_056",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "disciple_xp",
    "baseVal": 150,
    "matCostGold": 140,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Cố Nguyên Đệ Tử Đan."
  },
  {
    "id": "pillrec_057",
    "name": "Bạo Hỏa Công Kích Đan · Trung Chuyển",
    "n": "Bạo Hỏa Công Kích Đan · Trung Chuyển",
    "icon": "pillrec_057",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_atk",
    "baseVal": 23,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Bạo Hỏa Công Kích Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_058",
    "name": "Thiết Bì Hộ Thể Đan · Trung Chuyển",
    "n": "Thiết Bì Hộ Thể Đan · Trung Chuyển",
    "icon": "pillrec_058",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_def",
    "baseVal": 23,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Thiết Bì Hộ Thể Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_059",
    "name": "Lăng Ba Thân Pháp Đan · Trung Chuyển",
    "n": "Lăng Ba Thân Pháp Đan · Trung Chuyển",
    "icon": "pillrec_059",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_spd",
    "baseVal": 28,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Lăng Ba Thân Pháp Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_060",
    "name": "Trung Cấp Tụ Linh Đan · Trung Chuyển",
    "n": "Trung Cấp Tụ Linh Đan · Trung Chuyển",
    "icon": "pillrec_060",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "xp_flat",
    "baseVal": 161,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trung Cấp Tụ Linh Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_061",
    "name": "Trúc Cơ Phá Cảnh Đan · Trung Chuyển",
    "n": "Trúc Cơ Phá Cảnh Đan · Trung Chuyển",
    "icon": "pillrec_061",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 25,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trúc Cơ Phá Cảnh Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_062",
    "name": "Kim Đan Ngưng Kết Đan · Trung Chuyển",
    "n": "Kim Đan Ngưng Kết Đan · Trung Chuyển",
    "icon": "pillrec_062",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 29,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Kim Đan Ngưng Kết Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_063",
    "name": "Dưỡng Linh Thú Cưỡi Đan · Trung Chuyển",
    "n": "Dưỡng Linh Thú Cưỡi Đan · Trung Chuyển",
    "icon": "pillrec_063",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "mount_exp",
    "baseVal": 138,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Dưỡng Linh Thú Cưỡi Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_064",
    "name": "Cố Nguyên Đệ Tử Đan · Trung Chuyển",
    "n": "Cố Nguyên Đệ Tử Đan · Trung Chuyển",
    "icon": "pillrec_064",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "disciple_xp",
    "baseVal": 172,
    "matCostGold": 180,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Cố Nguyên Đệ Tử Đan · Trung Chuyển."
  },
  {
    "id": "pillrec_065",
    "name": "Bạo Hỏa Công Kích Đan · Cao Chuyển",
    "n": "Bạo Hỏa Công Kích Đan · Cao Chuyển",
    "icon": "pillrec_065",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_atk",
    "baseVal": 26,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Bạo Hỏa Công Kích Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_066",
    "name": "Thiết Bì Hộ Thể Đan · Cao Chuyển",
    "n": "Thiết Bì Hộ Thể Đan · Cao Chuyển",
    "icon": "pillrec_066",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_def",
    "baseVal": 26,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Thiết Bì Hộ Thể Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_067",
    "name": "Lăng Ba Thân Pháp Đan · Cao Chuyển",
    "n": "Lăng Ba Thân Pháp Đan · Cao Chuyển",
    "icon": "pillrec_067",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_spd",
    "baseVal": 32,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Lăng Ba Thân Pháp Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_068",
    "name": "Trung Cấp Tụ Linh Đan · Cao Chuyển",
    "n": "Trung Cấp Tụ Linh Đan · Cao Chuyển",
    "icon": "pillrec_068",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "xp_flat",
    "baseVal": 182,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trung Cấp Tụ Linh Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_069",
    "name": "Trúc Cơ Phá Cảnh Đan · Cao Chuyển",
    "n": "Trúc Cơ Phá Cảnh Đan · Cao Chuyển",
    "icon": "pillrec_069",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 28,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trúc Cơ Phá Cảnh Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_070",
    "name": "Kim Đan Ngưng Kết Đan · Cao Chuyển",
    "n": "Kim Đan Ngưng Kết Đan · Cao Chuyển",
    "icon": "pillrec_070",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 33,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Kim Đan Ngưng Kết Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_071",
    "name": "Dưỡng Linh Thú Cưỡi Đan · Cao Chuyển",
    "n": "Dưỡng Linh Thú Cưỡi Đan · Cao Chuyển",
    "icon": "pillrec_071",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "mount_exp",
    "baseVal": 156,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Dưỡng Linh Thú Cưỡi Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_072",
    "name": "Cố Nguyên Đệ Tử Đan · Cao Chuyển",
    "n": "Cố Nguyên Đệ Tử Đan · Cao Chuyển",
    "icon": "pillrec_072",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "disciple_xp",
    "baseVal": 195,
    "matCostGold": 220,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Cố Nguyên Đệ Tử Đan · Cao Chuyển."
  },
  {
    "id": "pillrec_073",
    "name": "Bạo Hỏa Công Kích Đan · Chân Truyền",
    "n": "Bạo Hỏa Công Kích Đan · Chân Truyền",
    "icon": "pillrec_073",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_atk",
    "baseVal": 29,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Bạo Hỏa Công Kích Đan · Chân Truyền."
  },
  {
    "id": "pillrec_074",
    "name": "Thiết Bì Hộ Thể Đan · Chân Truyền",
    "n": "Thiết Bì Hộ Thể Đan · Chân Truyền",
    "icon": "pillrec_074",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_def",
    "baseVal": 29,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Thiết Bì Hộ Thể Đan · Chân Truyền."
  },
  {
    "id": "pillrec_075",
    "name": "Lăng Ba Thân Pháp Đan · Chân Truyền",
    "n": "Lăng Ba Thân Pháp Đan · Chân Truyền",
    "icon": "pillrec_075",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "buff_spd",
    "baseVal": 36,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Lăng Ba Thân Pháp Đan · Chân Truyền."
  },
  {
    "id": "pillrec_076",
    "name": "Trung Cấp Tụ Linh Đan · Chân Truyền",
    "n": "Trung Cấp Tụ Linh Đan · Chân Truyền",
    "icon": "pillrec_076",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "xp_flat",
    "baseVal": 203,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trung Cấp Tụ Linh Đan · Chân Truyền."
  },
  {
    "id": "pillrec_077",
    "name": "Trúc Cơ Phá Cảnh Đan · Chân Truyền",
    "n": "Trúc Cơ Phá Cảnh Đan · Chân Truyền",
    "icon": "pillrec_077",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 31,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Trúc Cơ Phá Cảnh Đan · Chân Truyền."
  },
  {
    "id": "pillrec_078",
    "name": "Kim Đan Ngưng Kết Đan · Chân Truyền",
    "n": "Kim Đan Ngưng Kết Đan · Chân Truyền",
    "icon": "pillrec_078",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "breakthrough",
    "baseVal": 37,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Kim Đan Ngưng Kết Đan · Chân Truyền."
  },
  {
    "id": "pillrec_079",
    "name": "Dưỡng Linh Thú Cưỡi Đan · Chân Truyền",
    "n": "Dưỡng Linh Thú Cưỡi Đan · Chân Truyền",
    "icon": "pillrec_079",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "mount_exp",
    "baseVal": 174,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Dưỡng Linh Thú Cưỡi Đan · Chân Truyền."
  },
  {
    "id": "pillrec_080",
    "name": "Cố Nguyên Đệ Tử Đan · Chân Truyền",
    "n": "Cố Nguyên Đệ Tử Đan · Chân Truyền",
    "icon": "pillrec_080",
    "tier": "cap_cao",
    "tierLabel": "Cấp Cao",
    "color": "#146630",
    "dropRate": 0.05,
    "minCertLevel": 2,
    "effect": "disciple_xp",
    "baseVal": 217,
    "matCostGold": 260,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 2
      }
    ],
    "brewSec": 22,
    "desc": "Công thức Đan Cấp Cao (tỷ lệ rơi 5%) — Cố Nguyên Đệ Tử Đan · Chân Truyền."
  },
  {
    "id": "pillrec_081",
    "name": "Hóa Giải Thương Tổn Căn Cốt Đan",
    "n": "Hóa Giải Thương Tổn Căn Cốt Đan",
    "icon": "pillrec_081",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "rootbone_cure",
    "baseVal": 100,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Hóa Giải Thương Tổn Căn Cốt Đan. ✨ Có thể hóa giải Thương Tổn Căn Cốt!"
  },
  {
    "id": "pillrec_082",
    "name": "Thanh Liên Tẩy Tủy Đan",
    "n": "Thanh Liên Tẩy Tủy Đan",
    "icon": "pillrec_082",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "marrow",
    "baseVal": 2,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Thanh Liên Tẩy Tủy Đan."
  },
  {
    "id": "pillrec_083",
    "name": "Lôi Giáp Hộ Kiếp Đan",
    "n": "Lôi Giáp Hộ Kiếp Đan",
    "icon": "pillrec_083",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "buff_trib",
    "baseVal": 35,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Lôi Giáp Hộ Kiếp Đan."
  },
  {
    "id": "pillrec_084",
    "name": "Thiên Lôi Tị Kiếp Đan",
    "n": "Thiên Lôi Tị Kiếp Đan",
    "icon": "pillrec_084",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "buff_trib",
    "baseVal": 40,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Thiên Lôi Tị Kiếp Đan."
  },
  {
    "id": "pillrec_085",
    "name": "Cương Khí Bất Diệt Đan",
    "n": "Cương Khí Bất Diệt Đan",
    "icon": "pillrec_085",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "full_guard",
    "baseVal": 100,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Cương Khí Bất Diệt Đan."
  },
  {
    "id": "pillrec_086",
    "name": "Tụ Linh Đại Đan Sử Thi",
    "n": "Tụ Linh Đại Đan Sử Thi",
    "icon": "pillrec_086",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "xp_flat",
    "baseVal": 380,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Tụ Linh Đại Đan Sử Thi."
  },
  {
    "id": "pillrec_087",
    "name": "Bách Thảo Tái Sinh Đan",
    "n": "Bách Thảo Tái Sinh Đan",
    "icon": "pillrec_087",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "rootbone_cure",
    "baseVal": 100,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Bách Thảo Tái Sinh Đan. ✨ Có thể hóa giải Thương Tổn Căn Cốt!"
  },
  {
    "id": "pillrec_088",
    "name": "Huyền Băng Ngưng Hồn Đan",
    "n": "Huyền Băng Ngưng Hồn Đan",
    "icon": "pillrec_088",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "mp_pct",
    "baseVal": 85,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Huyền Băng Ngưng Hồn Đan."
  },
  {
    "id": "pillrec_089",
    "name": "Phượng Huyết Tái Tạo Đan",
    "n": "Phượng Huyết Tái Tạo Đan",
    "icon": "pillrec_089",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "hp_pct",
    "baseVal": 85,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Phượng Huyết Tái Tạo Đan."
  },
  {
    "id": "pillrec_090",
    "name": "Long Lực Bạo Phát Đan",
    "n": "Long Lực Bạo Phát Đan",
    "icon": "pillrec_090",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "buff_atk",
    "baseVal": 35,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Long Lực Bạo Phát Đan."
  },
  {
    "id": "pillrec_091",
    "name": "Kim Cang Bất Hoại Đan",
    "n": "Kim Cang Bất Hoại Đan",
    "icon": "pillrec_091",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "buff_def",
    "baseVal": 35,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Kim Cang Bất Hoại Đan."
  },
  {
    "id": "pillrec_092",
    "name": "Tinh Thần Minh Tâm Đan",
    "n": "Tinh Thần Minh Tâm Đan",
    "icon": "pillrec_092",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "xp_flat",
    "baseVal": 420,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Tinh Thần Minh Tâm Đan."
  },
  {
    "id": "pillrec_093",
    "name": "Nguyên Anh Phá Cảnh Đan",
    "n": "Nguyên Anh Phá Cảnh Đan",
    "icon": "pillrec_093",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "breakthrough",
    "baseVal": 38,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Nguyên Anh Phá Cảnh Đan."
  },
  {
    "id": "pillrec_094",
    "name": "Hóa Thần Ngộ Đạo Đan",
    "n": "Hóa Thần Ngộ Đạo Đan",
    "icon": "pillrec_094",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "breakthrough",
    "baseVal": 42,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Hóa Thần Ngộ Đạo Đan."
  },
  {
    "id": "pillrec_095",
    "name": "Tẩy Cốt Phạt Tủy Bảo Đan",
    "n": "Tẩy Cốt Phạt Tủy Bảo Đan",
    "icon": "pillrec_095",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "rootbone_cure",
    "baseVal": 100,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Tẩy Cốt Phạt Tủy Bảo Đan. ✨ Có thể hóa giải Thương Tổn Căn Cốt!"
  },
  {
    "id": "pillrec_096",
    "name": "Thiên Địa Hồi Xuân Đan",
    "n": "Thiên Địa Hồi Xuân Đan",
    "icon": "pillrec_096",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "hp_pct",
    "baseVal": 90,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": true,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Thiên Địa Hồi Xuân Đan."
  },
  {
    "id": "pillrec_097",
    "name": "Cửu Chuyển Hộ Mệnh Đan",
    "n": "Cửu Chuyển Hộ Mệnh Đan",
    "icon": "pillrec_097",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "full_guard",
    "baseVal": 100,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Cửu Chuyển Hộ Mệnh Đan."
  },
  {
    "id": "pillrec_098",
    "name": "Vạn Thú Tiến Hóa Đan",
    "n": "Vạn Thú Tiến Hóa Đan",
    "icon": "pillrec_098",
    "tier": "su_thi",
    "tierLabel": "Sử Thi",
    "color": "#6A1E9C",
    "dropRate": 0.02,
    "minCertLevel": 3,
    "effect": "disciple_xp",
    "baseVal": 450,
    "matCostGold": 520,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 3
      },
      {
        "kind": "beast_core",
        "qty": 2
      }
    ],
    "brewSec": 35,
    "curesRootBone": false,
    "desc": "Công thức Đan Sử Thi (tỷ lệ rơi 2%) — Vạn Thú Tiến Hóa Đan."
  },
  {
    "id": "pillrec_099",
    "name": "Thần Đan Tái Tạo Căn Cốt",
    "n": "Thần Đan Tái Tạo Căn Cốt",
    "icon": "pillrec_099",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "rootbone_divine",
    "baseVal": 100,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Thần Đan Tái Tạo Căn Cốt."
  },
  {
    "id": "pillrec_100",
    "name": "Cửu Chuyển Hoàn Hồn Đan",
    "n": "Cửu Chuyển Hoàn Hồn Đan",
    "icon": "pillrec_100",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "revive_full",
    "baseVal": 100,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Cửu Chuyển Hoàn Hồn Đan."
  },
  {
    "id": "pillrec_101",
    "name": "Đại La Kim Đan",
    "n": "Đại La Kim Đan",
    "icon": "pillrec_101",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "xp_flat",
    "baseVal": 1800,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Đại La Kim Đan."
  },
  {
    "id": "pillrec_102",
    "name": "Vĩnh Hằng Chiến Thần Đan",
    "n": "Vĩnh Hằng Chiến Thần Đan",
    "icon": "pillrec_102",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "buff_atk",
    "baseVal": 60,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Vĩnh Hằng Chiến Thần Đan."
  },
  {
    "id": "pillrec_103",
    "name": "Hỗn Độn Tạo Hóa Thần Đan",
    "n": "Hỗn Độn Tạo Hóa Thần Đan",
    "icon": "pillrec_103",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "marrow",
    "baseVal": 5,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Hỗn Độn Tạo Hóa Thần Đan."
  },
  {
    "id": "pillrec_104",
    "name": "Thái Cổ Độ Kiếp Thánh Đan",
    "n": "Thái Cổ Độ Kiếp Thánh Đan",
    "icon": "pillrec_104",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "buff_trib",
    "baseVal": 65,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Thái Cổ Độ Kiếp Thánh Đan."
  },
  {
    "id": "pillrec_105",
    "name": "Niết Bàn Bất Tử Thần Đan",
    "n": "Niết Bàn Bất Tử Thần Đan",
    "icon": "pillrec_105",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "rootbone_divine",
    "baseVal": 100,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Niết Bàn Bất Tử Thần Đan."
  },
  {
    "id": "pillrec_106",
    "name": "Tiên Đế Ngộ Đạo Kim Đan",
    "n": "Tiên Đế Ngộ Đạo Kim Đan",
    "icon": "pillrec_106",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "xp_flat",
    "baseVal": 2200,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Tiên Đế Ngộ Đạo Kim Đan."
  },
  {
    "id": "pillrec_107",
    "name": "Bàn Cổ Luyện Thể Thần Đan",
    "n": "Bàn Cổ Luyện Thể Thần Đan",
    "icon": "pillrec_107",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "buff_def",
    "baseVal": 55,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Bàn Cổ Luyện Thể Thần Đan."
  },
  {
    "id": "pillrec_108",
    "name": "Thiên Đạo Luân Hồi Đan",
    "n": "Thiên Đạo Luân Hồi Đan",
    "icon": "pillrec_108",
    "tier": "cap_than",
    "tierLabel": "Cấp Thần",
    "color": "#A31616",
    "dropRate": 0.01,
    "minCertLevel": 4,
    "effect": "breakthrough",
    "baseVal": 75,
    "matCostGold": 2200,
    "mats": [
      {
        "kind": "herb_1000",
        "qty": 5
      },
      {
        "kind": "beast_core",
        "qty": 4
      }
    ],
    "brewSec": 55,
    "isDivineRecipe": true,
    "curesRootBone": true,
    "desc": "Công thức THẦN ĐAN (tỷ lệ rơi 1% · khóa 22–44h) — Thiên Đạo Luân Hồi Đan."
  }
];

export const PILL_RECIPES_108_BY_ID = Object.fromEntries(PILL_RECIPES_108.map((r) => [r.id, r]));

export const RECIPES_BY_TIER = {
  thuong: PILL_RECIPES_108.filter((r) => r.tier === 'thuong'),
  cap_cao: PILL_RECIPES_108.filter((r) => r.tier === 'cap_cao'),
  su_thi: PILL_RECIPES_108.filter((r) => r.tier === 'su_thi'),
  cap_than: PILL_RECIPES_108.filter((r) => r.tier === 'cap_than'),
};

export function learnPillRecipe(P, recipeId) {
  if (!P || !PILL_RECIPES_108_BY_ID[recipeId]) return { ok: false, error: 'Công thức không tồn tại.' };
  if (!Array.isArray(P.learnedPillRecipes)) P.learnedPillRecipes = [];
  if (P.learnedPillRecipes.includes(recipeId)) {
    return { ok: false, alreadyLearned: true, error: 'Bạn đã học công thức đan này rồi — có thể mang ra Chợ bán!' };
  }
  P.learnedPillRecipes.push(recipeId);
  return { ok: true, recipe: PILL_RECIPES_108_BY_ID[recipeId] };
}

export function makeRecipeTradeItem(recipeId) {
  const r = PILL_RECIPES_108_BY_ID[recipeId];
  if (!r) return null;
  const priceMap = { thuong: 120, cap_cao: 480, su_thi: 2400, cap_than: 18000 };
  return {
    uid: `rec_${r.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    id: r.id,
    recipeId: r.id,
    s: 'special',
    t: ({ thuong: 1, cap_cao: 2, su_thi: 4, cap_than: 5 })[r.tier] || 1,
    kind: 'pill_recipe',
    slot: 'recipe',
    n: `Đan Phương: ${r.name}`,
    name: `Đan Phương: ${r.name}`,
    icon: r.icon,
    rarity: r.tier,
    rarityLabel: r.tierLabel,
    color: r.color,
    price: priceMap[r.tier] || 150,
    desc: r.desc,
  };
}

/**
 * Quay rơi Công Thức Đan theo đúng tỷ lệ: Cấp Thần 1% (khóa 22–44h), Sử Thi 2%, Cấp Cao 5%, Thường 10%.
 */
export function rollPillRecipeDrop(G, activityLabel = 'Hoạt Động', rng = Math.random, nowMs = Date.now()) {
  const accId = (G && G.user && G.user.id) || (G && G.P && G.P.name) || 'guest_offline';
  // Check from rarest to common: 1% Divine, 2% Epic, 5% High, 10% Common
  let chosen = null;
  let lock = null;
  const rRoll = rng();
  const c1 = RECIPE_DROP_RATES.cap_than;                  // 0.01 (1%)
  const c2 = c1 + RECIPE_DROP_RATES.su_thi;               // 0.03 (2%)
  const c3 = c2 + RECIPE_DROP_RATES.cap_cao;              // 0.08 (5%)
  const c4 = c3 + RECIPE_DROP_RATES.thuong;               // 0.18 (10%)
  if (rRoll < c1) {
    const avail = RECIPES_BY_TIER.cap_than.filter((r) => canDropDivineItem(r.id, nowMs));
    if (avail.length) {
      chosen = avail[Math.floor(rng() * avail.length)];
      lock = lockDivineItem(chosen.id, accId, nowMs, rng);
    }
  } else if (rRoll < c2) {
    chosen = RECIPES_BY_TIER.su_thi[Math.floor(rng() * RECIPES_BY_TIER.su_thi.length)];
  } else if (rRoll < c3) {
    chosen = RECIPES_BY_TIER.cap_cao[Math.floor(rng() * RECIPES_BY_TIER.cap_cao.length)];
  } else if (rRoll < c4) {
    chosen = RECIPES_BY_TIER.thuong[Math.floor(rng() * RECIPES_BY_TIER.thuong.length)];
  }
  if (!chosen) return null;

  const item = makeRecipeTradeItem(chosen.id);
  let storedIn = 'bag';
  if (G && G.P) {
    if (!Array.isArray(G.P.bag)) G.P.bag = [];
    if (G.P.bag.length < MAX_BAG) {
      G.P.bag.push(item);
    } else {
      if (!Array.isArray(G.P.warehouse)) G.P.warehouse = [];
      G.P.warehouse.push(item);
      storedIn = 'warehouse';
    }
    if (chosen.tier === 'cap_than') {
      const msg = `🌟 Đan Đạo hiển linh! [${G.P.name || G.P.nm || 'Tu Sĩ'}] vừa hữu duyên đoạt được Đan Phương Cấp Thần [${chosen.name}]!`;
      if (typeof G.say === 'function') G.say(msg, 5.2);
      if (typeof G.broadcastSystem === 'function') G.broadcastSystem(msg);
      if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('divine_drop');
    } else if (typeof G.say === 'function') {
      G.say(`📜 Nhặt được Đan Phương [${chosen.tierLabel}]: ${chosen.name}!`, 3.6);
      if (chosen.tier === 'su_thi' && typeof G.saveNowMilestone === 'function') G.saveNowMilestone('divine_drop');
    }
  }
  return { recipe: chosen, item, lock, activityLabel, storedIn };
}
