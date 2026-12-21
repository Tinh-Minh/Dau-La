-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — FULL DATABASE SCHEMA (STAGES 1 TO 5, v15)
-- Ready for PostgreSQL / MySQL migration from localStorage adapters
-- ============================================================================

CREATE TABLE users (
  id              VARCHAR(64) PRIMARY KEY,
  username        VARCHAR(64) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  display_name    VARCHAR(80) NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at   TIMESTAMP
);

CREATE TABLE characters (
  id                VARCHAR(64) PRIMARY KEY,
  user_id           VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name              VARCHAR(80) NOT NULL,
  soul_idx          INT NOT NULL DEFAULT 0,
  gender            VARCHAR(16) NOT NULL DEFAULT 'male',
  appearance_idx    INT NOT NULL DEFAULT -1,
  level             INT NOT NULL DEFAULT 1,
  xp                BIGINT NOT NULL DEFAULT 0,
  ascended          BOOLEAN NOT NULL DEFAULT FALSE,
  pos_x             INT NOT NULL DEFAULT 460,
  pos_y             INT NOT NULL DEFAULT 460,
  gold              BIGINT NOT NULL DEFAULT 0,
  spirit_crystal    BIGINT NOT NULL DEFAULT 0,
  active_mount_id   VARCHAR(64) DEFAULT 'wind_wolf',
  mounted           BOOLEAN NOT NULL DEFAULT FALSE,
  save_version      INT NOT NULL DEFAULT 15,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE character_stats (
  character_id      VARCHAR(64) PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  hp                INT NOT NULL,
  max_hp            INT NOT NULL,
  mp                INT NOT NULL,
  max_mp            INT NOT NULL,
  str_stat          INT NOT NULL DEFAULT 5,
  spi_stat          INT NOT NULL DEFAULT 5,
  con_stat          INT NOT NULL DEFAULT 5,
  agi_stat          INT NOT NULL DEFAULT 5,
  men_stat          INT NOT NULL DEFAULT 5,
  stat_pts          INT NOT NULL DEFAULT 0,
  spent_pts         INT NOT NULL DEFAULT 0,
  marrow_used       INT NOT NULL DEFAULT 0,
  divine_bonus_cnt  INT NOT NULL DEFAULT 0,
  life_skills_json  TEXT -- JSON: fishing, cooking, gathering, trading lv/xp
);

CREATE TABLE inventory_items (
  id                VARCHAR(64) PRIMARY KEY,
  character_id      VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  location          VARCHAR(24) NOT NULL DEFAULT 'bag', -- bag | warehouse | equipped
  equip_slot        VARCHAR(24),
  item_kind         VARCHAR(64),
  name              VARCHAR(120) NOT NULL,
  tier              INT NOT NULL DEFAULT 0,
  stack_qty         INT NOT NULL DEFAULT 1,
  quality           VARCHAR(24),
  payload_json      TEXT NOT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE equipment_enhancements (
  item_id           VARCHAR(64) PRIMARY KEY REFERENCES inventory_items(id) ON DELETE CASCADE,
  character_id      VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  enhance_level     INT NOT NULL DEFAULT 0, -- +0 to +15
  pity_count        INT NOT NULL DEFAULT 0,
  aura_tier         VARCHAR(32),
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE alchemy_talents (
  character_id      VARCHAR(64) PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  talent_tier       VARCHAR(32), -- null | dan_de
  talent_checked    BOOLEAN NOT NULL DEFAULT FALSE,
  active_furnace_id VARCHAR(64) NOT NULL DEFAULT 'furnace_bronze',
  owned_furnaces    TEXT NOT NULL DEFAULT '["furnace_bronze"]'
);

-- Stage 3: Cross-account Market, World Chat & Arena
CREATE TABLE market_listings (
  id                VARCHAR(64) PRIMARY KEY,
  seller_user_id    VARCHAR(64) NOT NULL REFERENCES users(id),
  seller_name       VARCHAR(80) NOT NULL,
  buyer_user_id     VARCHAR(64) REFERENCES users(id),
  item_json         TEXT NOT NULL,
  price_gold        BIGINT NOT NULL,
  market_ref_gold   BIGINT NOT NULL,
  fee_gold          BIGINT NOT NULL DEFAULT 0,
  status            VARCHAR(24) NOT NULL DEFAULT 'active', -- active | sold | cancelled
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sold_at           TIMESTAMP
);

CREATE TABLE world_chat_messages (
  id                VARCHAR(64) PRIMARY KEY,
  channel           VARCHAR(24) NOT NULL DEFAULT 'world', -- world | trade | system
  sender_user_id    VARCHAR(64),
  sender_name       VARCHAR(80) NOT NULL,
  body              TEXT NOT NULL,
  item_card_json    TEXT,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE arena_matches (
  id                VARCHAR(64) PRIMARY KEY,
  mode              VARCHAR(24) NOT NULL, -- duel | spectator_bet
  fighter_a_name    VARCHAR(80) NOT NULL,
  fighter_b_name    VARCHAR(80) NOT NULL,
  winner_name       VARCHAR(80) NOT NULL,
  wager_gold        BIGINT NOT NULL DEFAULT 0,
  payout_gold       BIGINT NOT NULL DEFAULT 0,
  odds_a            DECIMAL(5,2),
  odds_b            DECIMAL(5,2),
  played_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Stage 4: NPC Relationships, Homesteads & Farming
CREATE TABLE npc_relationships (
  character_id      VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  npc_name          VARCHAR(80) NOT NULL,
  affinity_score    INT NOT NULL DEFAULT 0, -- 0..1000
  talks_count       INT NOT NULL DEFAULT 0,
  gifts_in_cycle    INT NOT NULL DEFAULT 0,
  cycle_start_ms    BIGINT NOT NULL DEFAULT 0,
  dao_lu_ready      BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (character_id, npc_name)
);

CREATE TABLE homesteads (
  character_id      VARCHAR(64) PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  land_tier         INT NOT NULL DEFAULT 0, -- 0..3
  house_tier        INT NOT NULL DEFAULT 0, -- 0..4
  seeds_json        TEXT NOT NULL DEFAULT '{}',
  livestock_json    TEXT NOT NULL DEFAULT '{}',
  decor_json        TEXT NOT NULL DEFAULT '[]',
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE farm_plots (
  character_id      VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  plot_index        INT NOT NULL, -- 0..23
  state             VARCHAR(24) NOT NULL DEFAULT 'empty', -- empty | tilled | planted
  crop_id           VARCHAR(64),
  planted_at_ms     BIGINT NOT NULL DEFAULT 0,
  grow_sec          INT NOT NULL DEFAULT 60,
  watered           BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (character_id, plot_index)
);

-- Stage 5: Sects, Disciples, Family Children & Learned Skills
CREATE TABLE sects (
  id                VARCHAR(64) PRIMARY KEY,
  founder_char_id   VARCHAR(64) NOT NULL UNIQUE REFERENCES characters(id) ON DELETE CASCADE,
  name              VARCHAR(64) NOT NULL,
  slogan            VARCHAR(120),
  uniform_color     VARCHAR(24) DEFAULT '#4fc3f7',
  sect_level        INT NOT NULL DEFAULT 1, -- 1..5
  treasury_gold     BIGINT NOT NULL DEFAULT 0,
  deputy_child_id   VARCHAR(64),
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sect_disciples (
  id                VARCHAR(64) PRIMARY KEY,
  sect_id           VARCHAR(64) NOT NULL REFERENCES sects(id) ON DELETE CASCADE,
  name              VARCHAR(80) NOT NULL,
  age               INT NOT NULL DEFAULT 16,
  quality           VARCHAR(24) NOT NULL, -- mortal | spirit | earth | heaven | saint
  talent            VARCHAR(80),
  role              VARCHAR(24) NOT NULL DEFAULT 'outer', -- outer | inner | core
  task              VARCHAR(24) NOT NULL DEFAULT 'train', -- train | garden | guard | expedition
  level             INT NOT NULL DEFAULT 5,
  xp                INT NOT NULL DEFAULT 0,
  atk               INT NOT NULL DEFAULT 30,
  max_hp            INT NOT NULL DEFAULT 220,
  deployed          BOOLEAN NOT NULL DEFAULT FALSE,
  sprite_key        VARCHAR(64) NOT NULL
);

CREATE TABLE family_children (
  id                VARCHAR(64) PRIMARY KEY,
  character_id      VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  spouse_name       VARCHAR(80) NOT NULL,
  name              VARCHAR(80) NOT NULL,
  gender            VARCHAR(16) NOT NULL, -- male | female
  stage             VARCHAR(24) NOT NULL DEFAULT 'infant', -- infant | youth | adult
  growth_xp         INT NOT NULL DEFAULT 0,
  quality           VARCHAR(24) NOT NULL,
  bloodline         VARCHAR(120),
  level             INT NOT NULL DEFAULT 5,
  atk               INT NOT NULL DEFAULT 35,
  max_hp            INT NOT NULL DEFAULT 240,
  deployed          BOOLEAN NOT NULL DEFAULT FALSE,
  is_deputy         BOOLEAN NOT NULL DEFAULT FALSE,
  born_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE learned_skills (
  id                VARCHAR(64) PRIMARY KEY,
  owner_type        VARCHAR(24) NOT NULL, -- disciple | child
  owner_id          VARCHAR(64) NOT NULL,
  skill_id          VARCHAR(64) NOT NULL,
  skill_name        VARCHAR(80) NOT NULL,
  skill_type        VARCHAR(24) NOT NULL, -- proj | aoe | heal
  dmg_mult          DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  mastery_xp        INT NOT NULL DEFAULT 0, -- 0..1000 (Sơ Nhập -> Viên Mãn)
  learned_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- EXPANSION STAGE 1 (v16): WORLD GLOBAL REGISTRY & NPC HIDDEN QUESTS
-- ============================================================================

CREATE TABLE world_global_registry (
  registry_key        VARCHAR(120) PRIMARY KEY, -- e.g. divine_lock:<itemId> | npc_manual:<npcId> | pool:<poolId>:<itemId>
  category            VARCHAR(32) NOT NULL,     -- divine_lock | npc_unique_manual | divine_pool
  item_or_manual_id   VARCHAR(80) NOT NULL,
  owner_account_id    VARCHAR(64) REFERENCES users(id),
  owner_display_name  VARCHAR(80),
  last_claimed_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unlock_at           TIMESTAMP,                -- NULL for permanent 1-time NPC manuals; random +22h..+44h for Divine items
  permanently_locked  BOOLEAN NOT NULL DEFAULT FALSE,
  metadata_json       TEXT
);

CREATE TABLE npc_hidden_quests (
  id                  VARCHAR(64) PRIMARY KEY,
  character_id        VARCHAR(64) NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  npc_id              VARCHAR(64) NOT NULL,
  quest_id            VARCHAR(64) NOT NULL,
  status              VARCHAR(24) NOT NULL DEFAULT 'available', -- available | active | completed
  progress            INT NOT NULL DEFAULT 0,
  primary_personality VARCHAR(32) NOT NULL,
  secondary_trait     VARCHAR(32) NOT NULL,
  manual_won          BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at        TIMESTAMP
);

-- =========================================================================
-- GIAI ĐOẠN 1–4 MỞ RỘNG (v16–v19): 24 Tính Cách NPC, 23 Phái, 15 Kỹ Năng / 7 Ô,
-- 350 Công Pháp, 32 Đan Lô (5 Cấp Thần Duy Nhất), 108 Công Thức Đan & Đệ Tử Luyện Đan
-- =========================================================================

CREATE TABLE IF NOT EXISTS npc_personalities (
  npc_id TEXT PRIMARY KEY,
  npc_name TEXT NOT NULL,
  personality_id TEXT NOT NULL,
  personality_label TEXT NOT NULL,
  dialogue_tone TEXT NOT NULL,
  trade_multiplier REAL NOT NULL DEFAULT 1.0,
  affinity_multiplier REAL NOT NULL DEFAULT 1.0,
  haggle_style TEXT NOT NULL DEFAULT 'balanced',
  revealed_by_default INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS factions_master (
  faction_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  element TEXT NOT NULL,
  weapon_type TEXT NOT NULL,
  archetype TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  palette_hex TEXT NOT NULL,
  base_skills_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS character_learned_skills (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  skill_name TEXT NOT NULL,
  source_type TEXT NOT NULL,
  rarity TEXT NOT NULL DEFAULT 'thuong',
  mastery_xp INTEGER NOT NULL DEFAULT 0,
  learned_at BIGINT NOT NULL,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
  UNIQUE (character_id, skill_id)
);
CREATE INDEX IF NOT EXISTS idx_char_learned_skills ON character_learned_skills(character_id);

CREATE TABLE IF NOT EXISTS character_equipped_skills (
  character_id TEXT NOT NULL,
  slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index <= 6),
  skill_id TEXT,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (character_id, slot_index),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS manuals_catalog (
  manual_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  rarity TEXT NOT NULL,
  is_divine_exclusive INTEGER NOT NULL DEFAULT 0,
  can_teach_companion INTEGER NOT NULL DEFAULT 1,
  drop_rate REAL NOT NULL,
  source_pool TEXT NOT NULL,
  skill_payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_manuals_rarity ON manuals_catalog(rarity, is_divine_exclusive);

CREATE TABLE IF NOT EXISTS pill_furnaces (
  furnace_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('thuong','cap_cao','su_thi','cap_than')),
  is_divine_unique INTEGER NOT NULL DEFAULT 0,
  fail_reduce REAL NOT NULL DEFAULT 0.05,
  stat_bonus REAL NOT NULL DEFAULT 0.08,
  temp_buff_chance REAL NOT NULL DEFAULT 0.10,
  temp_buff_dur_sec INTEGER NOT NULL DEFAULT 30,
  temp_buff_type TEXT NOT NULL DEFAULT 'atk',
  temp_buff_val REAL NOT NULL DEFAULT 0.05,
  base_price INTEGER NOT NULL DEFAULT 300,
  current_owner_id TEXT,
  last_traded_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_furnaces_divine_owner ON pill_furnaces(is_divine_unique, current_owner_id);

CREATE TABLE IF NOT EXISTS pill_recipes (
  recipe_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('thuong','cap_cao','su_thi','cap_than')),
  drop_rate REAL NOT NULL,
  min_cert_level INTEGER NOT NULL DEFAULT 1,
  effect_type TEXT NOT NULL,
  base_value INTEGER NOT NULL,
  mat_cost_gold INTEGER NOT NULL DEFAULT 40,
  brew_sec INTEGER NOT NULL DEFAULT 12,
  materials_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pill_recipes_tier ON pill_recipes(tier, drop_rate);

CREATE TABLE IF NOT EXISTS companion_alchemy_jobs (
  job_id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  unit_kind TEXT NOT NULL CHECK (unit_kind IN ('disciple','child')),
  cert_level INTEGER NOT NULL CHECK (cert_level BETWEEN 1 AND 4),
  furnace_id TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  batches_total INTEGER NOT NULL DEFAULT 1,
  batches_done INTEGER NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('bag_materials','gold_market_mats')),
  gold_spent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('brewing','completed','cancelled')),
  started_at BIGINT NOT NULL,
  completed_at BIGINT,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
  FOREIGN KEY (furnace_id) REFERENCES pill_furnaces(furnace_id),
  FOREIGN KEY (recipe_id) REFERENCES pill_recipes(recipe_id)
);
CREATE INDEX IF NOT EXISTS idx_companion_alchemy_active ON companion_alchemy_jobs(character_id, status);
