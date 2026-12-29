// Registers every single pixel-art sprite, seamless ground tile, class x gender hero, weapon & walk sheet
import { ALL_CHARACTER_SPRITE_KEYS, getCanonicalCharacterAppearance, getMountNativeFacing } from '../render/characterAppearanceRegistry.js';

const SPRITE_KEYS = [
  // 46 Unique Class × Gender Characters (v2.14.0 — 138 PNGs: 23 Factions × Male/Female × showcase/sheet/meditate)
  ...ALL_CHARACTER_SPRITE_KEYS,
  // 6 Class x Gender Hero Sprites + 3 Handheld Class Weapons (v6)
  'hero_lnt_male', 'hero_lnt_female',
  'hero_htc_male', 'hero_htc_female',
  'hero_hph_male', 'hero_hph_female',
  'wpn_lam_ngan', 'wpn_hao_thien', 'wpn_phuong_hoang',
  // 13 Seamless Ground Tiles (v5)
  'tile_grass_1', 'tile_grass_2', 'tile_road_cobble',
  'tile_forest', 'tile_water_cave', 'tile_lightning',
  'tile_desert', 'tile_demon', 'tile_snow',
  'tile_immortal', 'tile_abyss', 'tile_divine', 'tile_city_stone',
  // 6 Four-Frame Walk Cycle Strips (v5) + 2 Main Outfit Walk Strips & 2 Khinh Công Flight Sprites (Nano Banana v1.7)
  'walk_hero_thanh_van', 'walk_hero_linh_dao', 'walk_hero_xich_diem', 'walk_hero_phuong_vu',
  'walk_beast_green_wolf', 'walk_beast_spirit_deer',
  'walk_outfit_male', 'walk_outfit_female',
  'walk_outfit_male_tier1', 'walk_outfit_male_tier2', 'walk_outfit_male_tier3', 'walk_outfit_male_tier4', 'walk_outfit_male_tier5', 'walk_outfit_male_tier6',
  'walk_outfit_female_tier1', 'walk_outfit_female_tier2', 'walk_outfit_female_tier3', 'walk_outfit_female_tier4', 'walk_outfit_female_tier5', 'walk_outfit_female_tier6',
  'khinh_cong_male', 'khinh_cong_female',
  // 14 Ground Clutter, Lakeside Props, Diverse Trees & Mountains (v5)
  'prop_grass_tuft', 'prop_bush_green', 'prop_flowers', 'prop_rock_cluster',
  'prop_fallen_log', 'prop_reeds', 'prop_lotus', 'prop_wood_dock',
  'prop_tree_ancient', 'prop_tree_pine', 'prop_tree_bamboo',
  'prop_mountain_peak', 'prop_mountain_ridge', 'prop_cliff_rock',
  // 8 Extra Playable Hero Appearances (Inn wardrobe)
  'hero_thanh_van', 'hero_linh_dao', 'hero_xich_diem', 'hero_phuong_vu',
  'hero_huyen_anh', 'hero_u_lan', 'hero_co_phong', 'hero_bang_tuyet',
  // Classic 3 soul sprites (fallback/legacy)
  'hero_lamnganthao', 'hero_haothienchuy', 'hero_hoaphuonghoang',
  // 9 Story NPCs / Bosses (exact unique names)
  'npc_moc_lao', 'npc_tieu_nguyet', 'npc_thanh_chu', 'npc_ho_phap',
  'npc_tu_bao_cac', 'npc_quan_tro', 'npc_luc_uyen', 'npc_hac_y', 'npc_huyen_minh',
  'npc_tieunguyet', 'npc_lucuyen',
  // 6 Regional Merchants
  'npc_merchant_forest', 'npc_merchant_desert', 'npc_merchant_ice',
  'npc_merchant_demon', 'npc_merchant_water', 'npc_merchant_immortal',
  // 8 Righteous / Civilian Wanderers
  'wander_sword_m', 'wander_sword_f', 'wander_alchemist', 'wander_monk',
  'wander_ronin', 'wander_elder', 'wander_noble_f', 'wander_villager',
  // 4 Evil Cultivators + 3 City Guards
  'evil_blade', 'evil_mage', 'evil_assassin', 'evil_brute',
  'guard_spear', 'guard_blade', 'guard_captain',
  // 30 Unique Region Spirit Beasts & Bosses
  'beast_green_wolf', 'beast_spirit_deer', 'beast_silver_wolf_king',
  'beast_poison_spider', 'beast_python', 'beast_treant',
  'beast_water_dragon', 'beast_jade_tortoise', 'beast_crystal_fish',
  'beast_thunder_eagle', 'beast_thunder_panther', 'beast_thunder_elephant',
  'beast_white_tiger', 'beast_spirit_crane', 'beast_qilin',
  'beast_scorpion', 'beast_sand_worm', 'beast_sphinx',
  'beast_demon_imp', 'beast_hellhound', 'beast_lava_general',
  'beast_shadow_wraith', 'beast_skeleton', 'beast_abyss_dragon',
  'beast_snowwolf', 'beast_frost_bear', 'beast_ice_phoenix',
  'beast_chaos_beast', 'beast_stone_angel', 'beast_ancient_dragon',
  'boss_como',
  // Classic Props, Bridges, Buildings, Arrays & Veins
  'prop_tree_green', 'prop_tree_snow', 'prop_cactus', 'prop_rock_volcano',
  'prop_palm', 'prop_lightning', 'prop_abyss_crystal', 'prop_peach',
  'prop_divine_pillar', 'prop_moss_rock', 'prop_bone_totem', 'prop_lava_rock',
  'bldg_shop', 'bldg_inn', 'bldg_tent', 'prop_portal',
  'bridge_wood', 'bridge_desert', 'bridge_iron', 'bridge_ice', 'bridge_jade',
  'array_teleport', 'vein_city', 'vein_wild',
  // v7 Xianxia RPG equipment & item icons
  'ico_talisman', 'ico_helm', 'ico_armor', 'ico_bracer', 'ico_boots', 'ico_ring', 'ico_necklace', 'ico_pendant', 'ico_soulbone', 'ico_belt', 'ico_hp_pill', 'ico_mp_pill', 'ico_spirit_stone', 'ico_soul_crystal', 'ico_chest', 'ico_scroll',
  // v8 10 Mounts
  'mount_wind_wolf', 'mount_jade_deer', 'mount_flame_lion', 'mount_thunder_tiger', 'mount_chaos_qilin',
  'mount_spirit_crane', 'mount_sky_sword', 'mount_ice_phoenix', 'mount_flame_phoenix', 'mount_celestial_dragon',
  // v10 8 Animated 4-Frame Mount Sprite Sheets (5 Ground + 3 Flying Birds)
  'anim_mount_wind_wolf', 'anim_mount_jade_deer', 'anim_mount_flame_lion', 'anim_mount_thunder_tiger', 'anim_mount_chaos_qilin',
  'anim_mount_spirit_crane', 'anim_mount_ice_phoenix', 'anim_mount_flame_phoenix',
  // v11 Forging & Alchemy (16 Nano Banana Pixel-Art Sprites)
  'npc_blacksmith', 'npc_alchemist', 'bldg_forge', 'bldg_alchemy',
  'furnace_bronze', 'furnace_iron', 'furnace_purple', 'furnace_dragon',
  'ico_enhance_stone', 'ico_protect_charm', 'ico_herb_100', 'ico_herb_1000', 'ico_herb_10000',
  'ico_beast_core', 'ico_pill_waste', 'ico_pill_divine',
  // v12 City Architecture & Scenic Props (12)
  'bldg_palace', 'bldg_library', 'bldg_tavern', 'bldg_teahouse',
  'bldg_auction', 'bldg_market_gate', 'bldg_bell_tower', 'bldg_pavilion',
  'prop_stone_lantern', 'prop_stele', 'prop_willow', 'prop_waterfall',
  // v12 High-Realm Spirit Beasts & Demon Bosses (12)
  'beast_void_kirin', 'beast_thunder_sovereign', 'beast_blood_fiend', 'beast_abyss_hydra',
  'beast_frost_titan', 'beast_chaos_phoenix', 'beast_nether_reaper', 'beast_sand_colossus',
  'beast_jade_leviathan', 'beast_bone_emperor', 'beast_celestial_ape', 'beast_star_dragon',
  // v12 Bustling City Townfolk NPCs (10)
  'npc_scholar', 'npc_daoist_f', 'npc_fortuneteller', 'npc_farmer', 'npc_fisherman',
  'npc_musician', 'npc_apprentice_smith', 'npc_pill_boy', 'npc_knight', 'npc_immortal_envoy',
  // v12 8 Hidden Dungeon Portals
  'portal_wolf_cave', 'portal_poison_maze', 'portal_dragon_palace', 'portal_thunder_hall',
  'portal_pyramid', 'portal_blood_cavern', 'portal_nether_valley', 'portal_ice_palace',
  // v12 Celestial Realm (6 Deities + Lingxiao Palace + Ascension Altar)
  'god_emperor', 'god_thunder', 'god_fire', 'god_ice', 'god_war', 'god_alchemy',
  'bldg_celestial_palace', 'prop_ascension_altar',
  // v13: Giai doan 3 Market Stall, Arena Stage & NPCs
  'prop_market_stall', 'prop_arena_stage', 'npc_arena_master', 'npc_trade_broker',
  // Stage 4: Homestead, Farming, Life Skills & NPCs
  'house_tier_1', 'house_tier_2', 'house_tier_3', 'house_tier_4', 'prop_homestead_gate', 'prop_cooking_stove', 'prop_spirit_coop', 'prop_garden_decor', 'crop_stage_0', 'crop_stage_1', 'crop_stage_2', 'crop_stage_3', 'pet_spirit_chicken', 'pet_spirit_koi', 'node_ore_vein', 'node_spirit_timber', 'npc_land_official', 'npc_seed_farmer', 'npc_inn_chef', 'npc_caravan_master', 'npc_rod_merchant', 'ico_fishing_rod', 'ico_dish_feast', 'ico_gift_box', 'ico_caravan_crate',
  // Stage 5: Sect Buildings, Disciples (5 tiers) & Children (3 stages x 2 genders)
  'sect_gate', 'sect_main_hall', 'sect_library', 'sect_training_ground', 'sect_herb_garden', 'disciple_mortal', 'disciple_spirit', 'disciple_earth', 'disciple_heaven', 'disciple_saint', 'child_boy_infant', 'child_girl_infant', 'child_boy_youth', 'child_girl_youth', 'child_boy_adult', 'child_girl_adult',
  'npc_hermit_fisher', 'npc_broken_blade', 'npc_tipsy_daoist', 'npc_exiled_elder', 'npc_lost_noblewoman', 'npc_mad_smith', 'npc_runaway_alchemist', 'npc_mystery_beggar', 'npc_blind_seer', 'npc_retired_general', 'npc_flute_scholar', 'npc_night_assassin', 'npc_jade_merchant', 'npc_spirit_woodcutter', 'npc_teahouse_maiden', 'npc_iron_constable', 'npc_ice_swordswoman', 'npc_desert_trader', 'npc_shaolin_monk', 'npc_fox_tamer', 'npc_bone_hermit', 'npc_royal_physician', 'npc_zither_courtesan', 'npc_tavern_brawler', 'npc_prodigy_swordsman', 'npc_antique_appraiser', 'npc_poison_master', 'npc_furnace_keeper', 'npc_snow_hunter', 'npc_storyteller', 'npc_stone_artisan', 'npc_blind_swordsaint', 'npc_crane_immortal', 'npc_thunder_warden', 'npc_star_astronomer', 'npc_lotus_fairy', 'npc_heaven_gatekeeper', 'npc_jade_chronicler', 'npc_phoenix_matriarch', 'npc_silver_bounty', 'npc_dragon_boatman', 'npc_bamboo_painter', 'npc_chess_master', 'npc_spear_veteran', 'npc_mine_foreman', 'npc_autumn_monk', 'npc_celestial_envoy', 'npc_sword_emperor',
  // v9 Full-body weapon-free Outfit sprites (7 Male + 7 Female, tiers 0..6) & 6 tiered Weapons
  'outfit_male_tier0', 'outfit_male_tier1', 'outfit_male_tier2', 'outfit_male_tier3', 'outfit_male_tier4', 'outfit_male_tier5', 'outfit_male_tier6',
  'outfit_female_tier0', 'outfit_female_tier1', 'outfit_female_tier2', 'outfit_female_tier3', 'outfit_female_tier4', 'outfit_female_tier5', 'outfit_female_tier6',
  'visual_wpn_0', 'visual_wpn_1', 'visual_wpn_2', 'visual_wpn_3', 'visual_wpn_4', 'visual_wpn_5',
  // Stage 2 (v17): 23 Faction Emblems, 17 New Faction Weapons & 8 Skill Category Icons (48 Nano Banana sprites)
  'faction_lamnganthao', 'faction_haothienchuy', 'faction_hoaphuonghoang', 'faction_thatsatkiem',
  'faction_uminhlinhmieu', 'faction_cuubaoluuly', 'faction_thaicuc', 'faction_hanbang',
  'faction_cuutieuloi', 'faction_vandoc', 'faction_huyetsat', 'faction_thanhphong',
  'faction_kimcuong', 'faction_tinhthan', 'faction_khoiloi', 'faction_nguthu',
  'faction_amluat', 'faction_quycoc', 'faction_longtoc', 'faction_thienco',
  'faction_cothuvien', 'faction_hondon', 'faction_duocvuong',
  'weapon_thaicuc', 'weapon_hanbang', 'weapon_cuutieuloi', 'weapon_vandoc',
  'weapon_huyetsat', 'weapon_thanhphong', 'weapon_kimcuong', 'weapon_tinhthan',
  'weapon_khoiloi', 'weapon_nguthu', 'weapon_amluat', 'weapon_quycoc',
  'weapon_longtoc', 'weapon_thienco', 'weapon_cothuvien', 'weapon_hondon',
  'weapon_duocvuong',
  'skicon_slash', 'skicon_bind', 'skicon_dash', 'skicon_barrage',
  'skicon_shield', 'skicon_ultimate', 'skicon_manual', 'skicon_passive',
  // Stage 3 (v18): 350 Unique Manual Cover/Jade Slip Nano Banana PNGs (300 Regular/High + 50 Divine)
  'manual_001', 'manual_002', 'manual_003', 'manual_004', 'manual_005', 'manual_006', 'manual_007', 'manual_008', 'manual_009', 'manual_010',
  'manual_011', 'manual_012', 'manual_013', 'manual_014', 'manual_015', 'manual_016', 'manual_017', 'manual_018', 'manual_019', 'manual_020',
  'manual_021', 'manual_022', 'manual_023', 'manual_024', 'manual_025', 'manual_026', 'manual_027', 'manual_028', 'manual_029', 'manual_030',
  'manual_031', 'manual_032', 'manual_033', 'manual_034', 'manual_035', 'manual_036', 'manual_037', 'manual_038', 'manual_039', 'manual_040',
  'manual_041', 'manual_042', 'manual_043', 'manual_044', 'manual_045', 'manual_046', 'manual_047', 'manual_048', 'manual_049', 'manual_050',
  'manual_051', 'manual_052', 'manual_053', 'manual_054', 'manual_055', 'manual_056', 'manual_057', 'manual_058', 'manual_059', 'manual_060',
  'manual_061', 'manual_062', 'manual_063', 'manual_064', 'manual_065', 'manual_066', 'manual_067', 'manual_068', 'manual_069', 'manual_070',
  'manual_071', 'manual_072', 'manual_073', 'manual_074', 'manual_075', 'manual_076', 'manual_077', 'manual_078', 'manual_079', 'manual_080',
  'manual_081', 'manual_082', 'manual_083', 'manual_084', 'manual_085', 'manual_086', 'manual_087', 'manual_088', 'manual_089', 'manual_090',
  'manual_091', 'manual_092', 'manual_093', 'manual_094', 'manual_095', 'manual_096', 'manual_097', 'manual_098', 'manual_099', 'manual_100',
  'manual_101', 'manual_102', 'manual_103', 'manual_104', 'manual_105', 'manual_106', 'manual_107', 'manual_108', 'manual_109', 'manual_110',
  'manual_111', 'manual_112', 'manual_113', 'manual_114', 'manual_115', 'manual_116', 'manual_117', 'manual_118', 'manual_119', 'manual_120',
  'manual_121', 'manual_122', 'manual_123', 'manual_124', 'manual_125', 'manual_126', 'manual_127', 'manual_128', 'manual_129', 'manual_130',
  'manual_131', 'manual_132', 'manual_133', 'manual_134', 'manual_135', 'manual_136', 'manual_137', 'manual_138', 'manual_139', 'manual_140',
  'manual_141', 'manual_142', 'manual_143', 'manual_144', 'manual_145', 'manual_146', 'manual_147', 'manual_148', 'manual_149', 'manual_150',
  'manual_151', 'manual_152', 'manual_153', 'manual_154', 'manual_155', 'manual_156', 'manual_157', 'manual_158', 'manual_159', 'manual_160',
  'manual_161', 'manual_162', 'manual_163', 'manual_164', 'manual_165', 'manual_166', 'manual_167', 'manual_168', 'manual_169', 'manual_170',
  'manual_171', 'manual_172', 'manual_173', 'manual_174', 'manual_175', 'manual_176', 'manual_177', 'manual_178', 'manual_179', 'manual_180',
  'manual_181', 'manual_182', 'manual_183', 'manual_184', 'manual_185', 'manual_186', 'manual_187', 'manual_188', 'manual_189', 'manual_190',
  'manual_191', 'manual_192', 'manual_193', 'manual_194', 'manual_195', 'manual_196', 'manual_197', 'manual_198', 'manual_199', 'manual_200',
  'manual_201', 'manual_202', 'manual_203', 'manual_204', 'manual_205', 'manual_206', 'manual_207', 'manual_208', 'manual_209', 'manual_210',
  'manual_211', 'manual_212', 'manual_213', 'manual_214', 'manual_215', 'manual_216', 'manual_217', 'manual_218', 'manual_219', 'manual_220',
  'manual_221', 'manual_222', 'manual_223', 'manual_224', 'manual_225', 'manual_226', 'manual_227', 'manual_228', 'manual_229', 'manual_230',
  'manual_231', 'manual_232', 'manual_233', 'manual_234', 'manual_235', 'manual_236', 'manual_237', 'manual_238', 'manual_239', 'manual_240',
  'manual_241', 'manual_242', 'manual_243', 'manual_244', 'manual_245', 'manual_246', 'manual_247', 'manual_248', 'manual_249', 'manual_250',
  'manual_251', 'manual_252', 'manual_253', 'manual_254', 'manual_255', 'manual_256', 'manual_257', 'manual_258', 'manual_259', 'manual_260',
  'manual_261', 'manual_262', 'manual_263', 'manual_264', 'manual_265', 'manual_266', 'manual_267', 'manual_268', 'manual_269', 'manual_270',
  'manual_271', 'manual_272', 'manual_273', 'manual_274', 'manual_275', 'manual_276', 'manual_277', 'manual_278', 'manual_279', 'manual_280',
  'manual_281', 'manual_282', 'manual_283', 'manual_284', 'manual_285', 'manual_286', 'manual_287', 'manual_288', 'manual_289', 'manual_290',
  'manual_291', 'manual_292', 'manual_293', 'manual_294', 'manual_295', 'manual_296', 'manual_297', 'manual_298', 'manual_299', 'manual_300',
  'manual_301', 'manual_302', 'manual_303', 'manual_304', 'manual_305', 'manual_306', 'manual_307', 'manual_308', 'manual_309', 'manual_310',
  'manual_311', 'manual_312', 'manual_313', 'manual_314', 'manual_315', 'manual_316', 'manual_317', 'manual_318', 'manual_319', 'manual_320',
  'manual_321', 'manual_322', 'manual_323', 'manual_324', 'manual_325', 'manual_326', 'manual_327', 'manual_328', 'manual_329', 'manual_330',
  'manual_331', 'manual_332', 'manual_333', 'manual_334', 'manual_335', 'manual_336', 'manual_337', 'manual_338', 'manual_339', 'manual_340',
  'manual_341', 'manual_342', 'manual_343', 'manual_344', 'manual_345', 'manual_346', 'manual_347', 'manual_348', 'manual_349', 'manual_350',
  // Stage 4 (v19): 32 Pill Furnaces + 108 Pill Recipes
  'furnace_01', 'furnace_02', 'furnace_03', 'furnace_04', 'furnace_05', 'furnace_06', 'furnace_07', 'furnace_08', 'furnace_09', 'furnace_10', 'furnace_11', 'furnace_12', 'furnace_13', 'furnace_14', 'furnace_15', 'furnace_16', 'furnace_17', 'furnace_18', 'furnace_19', 'furnace_20', 'furnace_21', 'furnace_22', 'furnace_23', 'furnace_24', 'furnace_25', 'furnace_26', 'furnace_27', 'furnace_28', 'furnace_29', 'furnace_30', 'furnace_31', 'furnace_32',
  'pillrec_001', 'pillrec_002', 'pillrec_003', 'pillrec_004', 'pillrec_005', 'pillrec_006', 'pillrec_007', 'pillrec_008', 'pillrec_009', 'pillrec_010', 'pillrec_011', 'pillrec_012', 'pillrec_013', 'pillrec_014', 'pillrec_015', 'pillrec_016', 'pillrec_017', 'pillrec_018', 'pillrec_019', 'pillrec_020', 'pillrec_021', 'pillrec_022', 'pillrec_023', 'pillrec_024', 'pillrec_025', 'pillrec_026', 'pillrec_027', 'pillrec_028', 'pillrec_029', 'pillrec_030', 'pillrec_031', 'pillrec_032', 'pillrec_033', 'pillrec_034', 'pillrec_035', 'pillrec_036', 'pillrec_037', 'pillrec_038', 'pillrec_039', 'pillrec_040', 'pillrec_041', 'pillrec_042', 'pillrec_043', 'pillrec_044', 'pillrec_045', 'pillrec_046', 'pillrec_047', 'pillrec_048', 'pillrec_049', 'pillrec_050', 'pillrec_051', 'pillrec_052', 'pillrec_053', 'pillrec_054', 'pillrec_055', 'pillrec_056', 'pillrec_057', 'pillrec_058', 'pillrec_059', 'pillrec_060', 'pillrec_061', 'pillrec_062', 'pillrec_063', 'pillrec_064', 'pillrec_065', 'pillrec_066', 'pillrec_067', 'pillrec_068', 'pillrec_069', 'pillrec_070', 'pillrec_071', 'pillrec_072', 'pillrec_073', 'pillrec_074', 'pillrec_075', 'pillrec_076', 'pillrec_077', 'pillrec_078', 'pillrec_079', 'pillrec_080', 'pillrec_081', 'pillrec_082', 'pillrec_083', 'pillrec_084', 'pillrec_085', 'pillrec_086', 'pillrec_087', 'pillrec_088', 'pillrec_089', 'pillrec_090', 'pillrec_091', 'pillrec_092', 'pillrec_093', 'pillrec_094', 'pillrec_095', 'pillrec_096', 'pillrec_097', 'pillrec_098', 'pillrec_099', 'pillrec_100', 'pillrec_101', 'pillrec_102', 'pillrec_103', 'pillrec_104', 'pillrec_105', 'pillrec_106', 'pillrec_107', 'pillrec_108',
  // Sơn Môn & Gia Viên scenic props (Nano Banana)
  'prop_incense_burner', 'prop_sect_banner', 'prop_sword_rack', 'prop_training_dummy', 'prop_stone_railing', 'prop_cloud_cliff', 'prop_pill_cauldron_outdoor', 'prop_stone_steps', 'prop_bamboo_fence_h', 'prop_bamboo_fence_v', 'prop_farm_soil_empty', 'prop_farm_soil_watered', 'prop_tea_table', 'prop_rockery_bonsai', 'prop_fishing_pier', 'prop_spirit_vein_lotus',
  // Upgrade 1 (v1.8.4): Living Biomes, Sub-Biomes & World Landmarks Sprites
  'bldg_village_cottage', 'bldg_ancient_shrine', 'bldg_watchtower', 'bldg_ancient_ruins', 'bldg_bandit_camp',
  'prop_boat_pier', 'prop_flower_meadow', 'prop_swamp_tree', 'prop_spirit_crystal', 'prop_ancient_bones',
  // Upgrade 2 (v1.8.5): Open-World Sect Territories & Siege Warfare Sprites
  'sect_claim_flag', 'sect_wall_segment', 'sect_main_gate', 'sect_main_gate_broken',
  'sect_hall', 'sect_alchemy_pavilion', 'sect_watchtower',
  // World Craft Overhaul (v1.8.7): Giant Flora, Diorama Village Props, Boats, Traps, Cliffs & Ambient Life (16 PNGs)
  'prop_peach_giant', 'prop_banyan_giant', 'prop_snow_pine_giant', 'prop_firewood_shed',
  'prop_veggie_garden', 'prop_village_well', 'prop_road_signpost', 'prop_wooden_boat',
  'prop_fish_trap', 'prop_mossy_bank_rock', 'prop_mountain_cliff_tier', 'prop_ruin_stone_arch',
  'prop_mountain_pavilion', 'prop_snow_cabin', 'ambient_yellow_dog', 'ambient_chicken_flock',
  // 100 Timed-Portal Dungeons & 3-Tier Reward Chests (v1.8.8 — 5 PNGs)
  'portal_dungeon_open', 'portal_dungeon_closed', 'chest_reward_divine', 'chest_reward_elite', 'chest_reward_basic',
  // 4-Tier Open-World Sect Compound Architecture (v1.8.9 — 6 PNGs)
  'sect_grand_gate', 'sect_disciple_dorm', 'sect_elder_pavilion',
  'sect_master_palace', 'sect_library_pavilion', 'sect_stone_stairs',
  // Living Sect 6+ Facilities & Hidden Sanctum (v2.3.0 — 8 PNGs)
  'sect_herb_garden', 'sect_alchemy_furnace', 'sect_blacksmith_forge', 'sect_fishing_pond',
  'sect_beast_ranch', 'sect_training_ground', 'sect_enforcement_hall', 'sect_hidden_sanctum',
  // Real-World Landmark Geography Pack (v2.4.0 — 9 Nano Banana PNGs)
  'landmark_bangioc_cliff', 'landmark_halong_karst_1', 'landmark_halong_karst_2',
  'landmark_trangan_arch', 'landmark_fansipan_ridge', 'landmark_huangshan_peak',
  'landmark_zhangjiajie_pillars', 'landmark_guilin_bank', 'landmark_jiuzhaigou_terrace',
  // JX 2.5D Realistic 8-Direction Hero Sprites & Full-Body Paper-Doll Portraits (v2.5.0 — 10 PNGs)
  'hero_showcase_kiem', 'hero_showcase_nho', 'hero_showcase_dao', 'hero_showcase_thuong', 'hero_showcase_phap',
  'hero_8dir_kiem', 'hero_8dir_nho', 'hero_8dir_dao', 'hero_8dir_thuong', 'hero_8dir_phap',
  // Rare Skill: Triệu Hồi Khô Lâu (v2.13.0 — Nano Banana Icon + 4-Frame Animated Sheet)
  'skill_summon_skeleton', 'summon_skeleton_sheet',
  // Unique 23-Faction Skill Icons (v2.10.0 — 184 PNGs: 23 factions x (6 Active + 2 Passive))
  ...['lamnganthao', 'haothienchuy', 'hoaphuonghoang', 'thatsatkiem', 'uminhlinhmieu', 'cuubaoluuly',
    'thaicuc', 'hanbang', 'cuutieuloi', 'vandoc', 'huyetsat', 'thanhphong',
    'kimcuong', 'tinhthan', 'khoiloi', 'nguthu', 'amluat', 'quycoc',
    'longtoc', 'thienco', 'cothuvien', 'hondon', 'duocvuong'].flatMap((fid) => [
    `skills/sk_${fid}_1`, `skills/sk_${fid}_2`, `skills/sk_${fid}_3`,
    `skills/sk_${fid}_4`, `skills/sk_${fid}_5`, `skills/sk_${fid}_6`,
    `skills/sk_${fid}_p1`, `skills/sk_${fid}_p2`,
  ]),
  // Environment Scenery Paradise Art Pass (36 PNGs in assets/sprites/environment/)
  'env_tree_ancient_pine', 'env_tree_weeping_willow', 'env_tree_bamboo_grove', 'env_tree_spirit_luminous',
  'env_tree_peach_blossom', 'env_tree_ginkgo_gold', 'env_tree_maple_crimson', 'env_wisteria_trellis',
  'env_bush_ferns', 'env_reeds_tall', 'env_lotus_cluster', 'env_wildflower_patch',
  'env_petal_carpet_pink', 'env_moss_mushrooms',
  'env_rock_taihu_moss', 'env_rock_coastal_coral', 'env_sea_islet_rock',
  'env_meditation_flat_stone', 'env_bridge_stone_arch', 'env_waterfall_mist_rock',
  'env_octagonal_pavilion', 'env_silk_market_canopy', 'env_wooden_pier_boat',
  'env_bronze_incense_burner', 'env_stone_lantern_warm', 'env_tea_table_stone',
  'env_ancient_sword_stone', 'env_guardian_lion_statue', 'env_prayer_banners',
  'env_dungeon_ruin_pillar', 'env_spirit_crystal_glow', 'env_coastal_shells_fire',
  'env_ground_meadow_rich', 'env_ground_city_flagstone', 'env_ground_beach_sand', 'env_ground_dungeon_rune',
  // Lot 1A — Thiên Thành Ecosystem Assets (7 Artist PNGs + 49 256×256 Ground Chunks)
  'map_thien_thanh_ground_1600',
  'tt_city_wall_gate_ew', 'tt_city_wall_gate_side', 'tt_arena_stage_grand', 'tt_market_street_cluster',
  'tt_blacksmith_yard_cluster', 'tt_spirit_vein_fountain',
  ...Array.from({ length: 7 }, (_, cy) => Array.from({ length: 7 }, (_, cx) => `tt_chunk_${cx}_${cy}`)).flat(),
  // Lot 1B — Thảo Nguyên Macro Dioramas (5 Artist PNGs)
  'macro_r0_terrace_village', 'macro_r0_flower_meadow_hill', 'macro_r0_bangioc_waterfall',
  'macro_r0_dark_forest_grove', 'macro_r0_fishing_cove',
  // Lot 2A — Gia Viên Cá Nhân Ecosystem Assets (1 Ground 2200×1600 + 63 Chunks 256×256 + 3 Y-Sort Props)
  'map_homestead_ground_2200x1600',
  'hs_bamboo_courtyard_fence', 'hs_koi_pond_rockery', 'hs_tea_wisteria_arbor',
  ...Array.from({ length: 7 }, (_, cy) => Array.from({ length: 9 }, (_, cx) => `hs_chunk_${cx}_${cy}`)).flat(),
  // Lot 2B — Sơn Môn Bản Môn Ecosystem Assets (1 Ground 2800×2000 + 88 Chunks 256×256 + 3 Bespoke Props)
  'map_sect_ground_2800x2000',
  'sect_cloud_cliff_rim', 'sect_martial_weapon_rack_banner', 'sect_jade_arch_bridge_grand',
  ...Array.from({ length: 8 }, (_, cy) => Array.from({ length: 11 }, (_, cx) => `sm_chunk_${cx}_${cy}`)).flat(),
  // Lot 3A — Bí Cảnh Băng Cung (`ice_palace`) & Hỏa Quật (`fire_cavern`) Modular Dungeon Theme Packs (12 PNGs)
  'dg_ice_palace_floor_tile_256', 'dg_ice_palace_boss_arena_1024',
  'dg_ice_palace_pillar', 'dg_ice_palace_archway', 'dg_ice_palace_trap', 'dg_ice_palace_rubble_altar',
  'dg_fire_cavern_floor_tile_256', 'dg_fire_cavern_boss_arena_1024',
  'dg_fire_cavern_pillar', 'dg_fire_cavern_archway', 'dg_fire_cavern_trap', 'dg_fire_cavern_rubble_altar',
  // Lot 3B — Bí Cảnh Cổ Mộ (`ancient_tomb`), Hải Đế Long Cung (`dragon_abyss`) & Độc Cốc (`poison_valley`) (18 PNGs)
  'dg_ancient_tomb_floor_tile_256', 'dg_ancient_tomb_boss_arena_1024',
  'dg_ancient_tomb_pillar', 'dg_ancient_tomb_archway', 'dg_ancient_tomb_trap', 'dg_ancient_tomb_rubble_altar',
  'dg_dragon_abyss_floor_tile_256', 'dg_dragon_abyss_boss_arena_1024',
  'dg_dragon_abyss_pillar', 'dg_dragon_abyss_archway', 'dg_dragon_abyss_trap', 'dg_dragon_abyss_rubble_altar',
  'dg_poison_valley_floor_tile_256', 'dg_poison_valley_boss_arena_1024',
  'dg_poison_valley_pillar', 'dg_poison_valley_archway', 'dg_poison_valley_trap', 'dg_poison_valley_rubble_altar',
  // Lot 4A — Bí Cảnh Lôi Trì (`thunder_pool`), Kiếm Trủng (`sword_grave`) & Thiên Không Phế Tích (`sky_ruins`) (18 PNGs)
  'dg_thunder_pool_floor_tile_256', 'dg_thunder_pool_boss_arena_1024',
  'dg_thunder_pool_pillar', 'dg_thunder_pool_archway', 'dg_thunder_pool_trap', 'dg_thunder_pool_rubble_altar',
  'dg_sword_grave_floor_tile_256', 'dg_sword_grave_boss_arena_1024',
  'dg_sword_grave_pillar', 'dg_sword_grave_archway', 'dg_sword_grave_trap', 'dg_sword_grave_rubble_altar',
  'dg_sky_ruins_floor_tile_256', 'dg_sky_ruins_boss_arena_1024',
  'dg_sky_ruins_pillar', 'dg_sky_ruins_archway', 'dg_sky_ruins_trap', 'dg_sky_ruins_rubble_altar',
  // Lot 4B — 2 Chủ Đề Bí Cảnh Cuối: Rừng Yêu Thú (`beast_forest`) & Ma Giới Khe Nứt (`demon_rift`) (12 PNGs — 10/10 = 100%!)
  'dg_beast_forest_floor_tile_256', 'dg_beast_forest_boss_arena_1024',
  'dg_beast_forest_pillar', 'dg_beast_forest_archway', 'dg_beast_forest_trap', 'dg_beast_forest_rubble_altar',
  'dg_demon_rift_floor_tile_256', 'dg_demon_rift_boss_arena_1024',
  'dg_demon_rift_pillar', 'dg_demon_rift_archway', 'dg_demon_rift_trap', 'dg_demon_rift_rubble_altar',
];

export const THIEN_THANH_PROP_KEYS = [
  'tt_city_wall_gate_ew',
  'tt_city_wall_gate_side',
  'tt_arena_stage_grand',
  'tt_market_street_cluster',
  'tt_blacksmith_yard_cluster',
  'tt_spirit_vein_fountain',
];

export const THIEN_THANH_CHUNK_KEYS = Array.from({ length: 7 }, (_, cy) =>
  Array.from({ length: 7 }, (_, cx) => `tt_chunk_${cx}_${cy}`)
).flat();

export const THAO_NGUYEN_MACRO_KEYS = [
  'macro_r0_terrace_village',
  'macro_r0_flower_meadow_hill',
  'macro_r0_bangioc_waterfall',
  'macro_r0_dark_forest_grove',
  'macro_r0_fishing_cove',
];

export const HOMESTEAD_ECOSYSTEM_PROP_KEYS = [
  'hs_bamboo_courtyard_fence',
  'hs_koi_pond_rockery',
  'hs_tea_wisteria_arbor',
];

export const HOMESTEAD_CHUNK_KEYS = Array.from({ length: 7 }, (_, cy) =>
  Array.from({ length: 9 }, (_, cx) => `hs_chunk_${cx}_${cy}`)
).flat();

export const SECT_ECOSYSTEM_PROP_KEYS = [
  'sect_cloud_cliff_rim',
  'sect_martial_weapon_rack_banner',
  'sect_jade_arch_bridge_grand',
];

export const SECT_CHUNK_KEYS = Array.from({ length: 8 }, (_, cy) =>
  Array.from({ length: 11 }, (_, cx) => `sm_chunk_${cx}_${cy}`)
).flat();

export const DUNGEON_THEME_SPRITE_KEYS = [
  'dg_ice_palace_floor_tile_256', 'dg_ice_palace_boss_arena_1024',
  'dg_ice_palace_pillar', 'dg_ice_palace_archway', 'dg_ice_palace_trap', 'dg_ice_palace_rubble_altar',
  'dg_fire_cavern_floor_tile_256', 'dg_fire_cavern_boss_arena_1024',
  'dg_fire_cavern_pillar', 'dg_fire_cavern_archway', 'dg_fire_cavern_trap', 'dg_fire_cavern_rubble_altar',
  'dg_ancient_tomb_floor_tile_256', 'dg_ancient_tomb_boss_arena_1024',
  'dg_ancient_tomb_pillar', 'dg_ancient_tomb_archway', 'dg_ancient_tomb_trap', 'dg_ancient_tomb_rubble_altar',
  'dg_dragon_abyss_floor_tile_256', 'dg_dragon_abyss_boss_arena_1024',
  'dg_dragon_abyss_pillar', 'dg_dragon_abyss_archway', 'dg_dragon_abyss_trap', 'dg_dragon_abyss_rubble_altar',
  'dg_poison_valley_floor_tile_256', 'dg_poison_valley_boss_arena_1024',
  'dg_poison_valley_pillar', 'dg_poison_valley_archway', 'dg_poison_valley_trap', 'dg_poison_valley_rubble_altar',
  'dg_thunder_pool_floor_tile_256', 'dg_thunder_pool_boss_arena_1024',
  'dg_thunder_pool_pillar', 'dg_thunder_pool_archway', 'dg_thunder_pool_trap', 'dg_thunder_pool_rubble_altar',
  'dg_sword_grave_floor_tile_256', 'dg_sword_grave_boss_arena_1024',
  'dg_sword_grave_pillar', 'dg_sword_grave_archway', 'dg_sword_grave_trap', 'dg_sword_grave_rubble_altar',
  'dg_sky_ruins_floor_tile_256', 'dg_sky_ruins_boss_arena_1024',
  'dg_sky_ruins_pillar', 'dg_sky_ruins_archway', 'dg_sky_ruins_trap', 'dg_sky_ruins_rubble_altar',
  'dg_beast_forest_floor_tile_256', 'dg_beast_forest_boss_arena_1024',
  'dg_beast_forest_pillar', 'dg_beast_forest_archway', 'dg_beast_forest_trap', 'dg_beast_forest_rubble_altar',
  'dg_demon_rift_floor_tile_256', 'dg_demon_rift_boss_arena_1024',
  'dg_demon_rift_pillar', 'dg_demon_rift_archway', 'dg_demon_rift_trap', 'dg_demon_rift_rubble_altar',
];

export const ECOSYSTEM_SPRITE_PATHS = {
  map_thien_thanh_ground_1600: 'ecosystems/thien_thanh/map_thien_thanh_ground_1600',
  tt_city_wall_gate_ew: 'ecosystems/thien_thanh/tt_city_wall_gate_ew',
  tt_city_wall_gate_side: 'ecosystems/thien_thanh/tt_city_wall_gate_side',
  tt_arena_stage_grand: 'ecosystems/thien_thanh/tt_arena_stage_grand',
  tt_market_street_cluster: 'ecosystems/thien_thanh/tt_market_street_cluster',
  tt_blacksmith_yard_cluster: 'ecosystems/thien_thanh/tt_blacksmith_yard_cluster',
  tt_spirit_vein_fountain: 'ecosystems/thien_thanh/tt_spirit_vein_fountain',
  ...Object.fromEntries(
    THIEN_THANH_CHUNK_KEYS.map((k) => {
      const [, , cx, cy] = k.split('_');
      return [k, `ecosystems/thien_thanh/chunks/chunk_${cx}_${cy}`];
    })
  ),
  macro_r0_terrace_village: 'ecosystems/thao_nguyen/macro_r0_terrace_village',
  macro_r0_flower_meadow_hill: 'ecosystems/thao_nguyen/macro_r0_flower_meadow_hill',
  macro_r0_bangioc_waterfall: 'ecosystems/thao_nguyen/macro_r0_bangioc_waterfall',
  macro_r0_dark_forest_grove: 'ecosystems/thao_nguyen/macro_r0_dark_forest_grove',
  macro_r0_fishing_cove: 'ecosystems/thao_nguyen/macro_r0_fishing_cove',
  map_homestead_ground_2200x1600: 'ecosystems/gia_vien/map_homestead_ground_2200x1600',
  hs_bamboo_courtyard_fence: 'ecosystems/gia_vien/hs_bamboo_courtyard_fence',
  hs_koi_pond_rockery: 'ecosystems/gia_vien/hs_koi_pond_rockery',
  hs_tea_wisteria_arbor: 'ecosystems/gia_vien/hs_tea_wisteria_arbor',
  ...Object.fromEntries(
    HOMESTEAD_CHUNK_KEYS.map((k) => {
      const [, , cx, cy] = k.split('_');
      return [k, `ecosystems/gia_vien/chunks/chunk_${cx}_${cy}`];
    })
  ),
  map_sect_ground_2800x2000: 'ecosystems/son_mon/map_sect_ground_2800x2000',
  sect_cloud_cliff_rim: 'ecosystems/son_mon/sect_cloud_cliff_rim',
  sect_martial_weapon_rack_banner: 'ecosystems/son_mon/sect_martial_weapon_rack_banner',
  sect_jade_arch_bridge_grand: 'ecosystems/son_mon/sect_jade_arch_bridge_grand',
  ...Object.fromEntries(
    SECT_CHUNK_KEYS.map((k) => {
      const [, , cx, cy] = k.split('_');
      return [k, `ecosystems/son_mon/chunks/chunk_${cx}_${cy}`];
    })
  ),
  dg_ice_palace_floor_tile_256: 'ecosystems/bi_canh/ice_palace/dg_ice_palace_floor_tile_256',
  dg_ice_palace_boss_arena_1024: 'ecosystems/bi_canh/ice_palace/dg_ice_palace_boss_arena_1024',
  dg_ice_palace_pillar: 'ecosystems/bi_canh/ice_palace/prop_pillar',
  dg_ice_palace_archway: 'ecosystems/bi_canh/ice_palace/prop_archway',
  dg_ice_palace_trap: 'ecosystems/bi_canh/ice_palace/prop_trap',
  dg_ice_palace_rubble_altar: 'ecosystems/bi_canh/ice_palace/prop_rubble_altar',
  dg_fire_cavern_floor_tile_256: 'ecosystems/bi_canh/fire_cavern/dg_fire_cavern_floor_tile_256',
  dg_fire_cavern_boss_arena_1024: 'ecosystems/bi_canh/fire_cavern/dg_fire_cavern_boss_arena_1024',
  dg_fire_cavern_pillar: 'ecosystems/bi_canh/fire_cavern/prop_pillar',
  dg_fire_cavern_archway: 'ecosystems/bi_canh/fire_cavern/prop_archway',
  dg_fire_cavern_trap: 'ecosystems/bi_canh/fire_cavern/prop_trap',
  dg_fire_cavern_rubble_altar: 'ecosystems/bi_canh/fire_cavern/prop_rubble_altar',
  dg_ancient_tomb_floor_tile_256: 'ecosystems/bi_canh/ancient_tomb/dg_ancient_tomb_floor_tile_256',
  dg_ancient_tomb_boss_arena_1024: 'ecosystems/bi_canh/ancient_tomb/dg_ancient_tomb_boss_arena_1024',
  dg_ancient_tomb_pillar: 'ecosystems/bi_canh/ancient_tomb/prop_pillar',
  dg_ancient_tomb_archway: 'ecosystems/bi_canh/ancient_tomb/prop_archway',
  dg_ancient_tomb_trap: 'ecosystems/bi_canh/ancient_tomb/prop_trap',
  dg_ancient_tomb_rubble_altar: 'ecosystems/bi_canh/ancient_tomb/prop_rubble_altar',
  dg_dragon_abyss_floor_tile_256: 'ecosystems/bi_canh/dragon_abyss/dg_dragon_abyss_floor_tile_256',
  dg_dragon_abyss_boss_arena_1024: 'ecosystems/bi_canh/dragon_abyss/dg_dragon_abyss_boss_arena_1024',
  dg_dragon_abyss_pillar: 'ecosystems/bi_canh/dragon_abyss/prop_pillar',
  dg_dragon_abyss_archway: 'ecosystems/bi_canh/dragon_abyss/prop_archway',
  dg_dragon_abyss_trap: 'ecosystems/bi_canh/dragon_abyss/prop_trap',
  dg_dragon_abyss_rubble_altar: 'ecosystems/bi_canh/dragon_abyss/prop_rubble_altar',
  dg_poison_valley_floor_tile_256: 'ecosystems/bi_canh/poison_valley/dg_poison_valley_floor_tile_256',
  dg_poison_valley_boss_arena_1024: 'ecosystems/bi_canh/poison_valley/dg_poison_valley_boss_arena_1024',
  dg_poison_valley_pillar: 'ecosystems/bi_canh/poison_valley/prop_pillar',
  dg_poison_valley_archway: 'ecosystems/bi_canh/poison_valley/prop_archway',
  dg_poison_valley_trap: 'ecosystems/bi_canh/poison_valley/prop_trap',
  dg_poison_valley_rubble_altar: 'ecosystems/bi_canh/poison_valley/prop_rubble_altar',
  dg_thunder_pool_floor_tile_256: 'ecosystems/bi_canh/thunder_pool/dg_thunder_pool_floor_tile_256',
  dg_thunder_pool_boss_arena_1024: 'ecosystems/bi_canh/thunder_pool/dg_thunder_pool_boss_arena_1024',
  dg_thunder_pool_pillar: 'ecosystems/bi_canh/thunder_pool/prop_pillar',
  dg_thunder_pool_archway: 'ecosystems/bi_canh/thunder_pool/prop_archway',
  dg_thunder_pool_trap: 'ecosystems/bi_canh/thunder_pool/prop_trap',
  dg_thunder_pool_rubble_altar: 'ecosystems/bi_canh/thunder_pool/prop_rubble_altar',
  dg_sword_grave_floor_tile_256: 'ecosystems/bi_canh/sword_grave/dg_sword_grave_floor_tile_256',
  dg_sword_grave_boss_arena_1024: 'ecosystems/bi_canh/sword_grave/dg_sword_grave_boss_arena_1024',
  dg_sword_grave_pillar: 'ecosystems/bi_canh/sword_grave/prop_pillar',
  dg_sword_grave_archway: 'ecosystems/bi_canh/sword_grave/prop_archway',
  dg_sword_grave_trap: 'ecosystems/bi_canh/sword_grave/prop_trap',
  dg_sword_grave_rubble_altar: 'ecosystems/bi_canh/sword_grave/prop_rubble_altar',
  dg_sky_ruins_floor_tile_256: 'ecosystems/bi_canh/sky_ruins/dg_sky_ruins_floor_tile_256',
  dg_sky_ruins_boss_arena_1024: 'ecosystems/bi_canh/sky_ruins/dg_sky_ruins_boss_arena_1024',
  dg_sky_ruins_pillar: 'ecosystems/bi_canh/sky_ruins/prop_pillar',
  dg_sky_ruins_archway: 'ecosystems/bi_canh/sky_ruins/prop_archway',
  dg_sky_ruins_trap: 'ecosystems/bi_canh/sky_ruins/prop_trap',
  dg_sky_ruins_rubble_altar: 'ecosystems/bi_canh/sky_ruins/prop_rubble_altar',
  dg_beast_forest_floor_tile_256: 'ecosystems/bi_canh/beast_forest/dg_beast_forest_floor_tile_256',
  dg_beast_forest_boss_arena_1024: 'ecosystems/bi_canh/beast_forest/dg_beast_forest_boss_arena_1024',
  dg_beast_forest_pillar: 'ecosystems/bi_canh/beast_forest/prop_pillar',
  dg_beast_forest_archway: 'ecosystems/bi_canh/beast_forest/prop_archway',
  dg_beast_forest_trap: 'ecosystems/bi_canh/beast_forest/prop_trap',
  dg_beast_forest_rubble_altar: 'ecosystems/bi_canh/beast_forest/prop_rubble_altar',
  dg_demon_rift_floor_tile_256: 'ecosystems/bi_canh/demon_rift/dg_demon_rift_floor_tile_256',
  dg_demon_rift_boss_arena_1024: 'ecosystems/bi_canh/demon_rift/dg_demon_rift_boss_arena_1024',
  dg_demon_rift_pillar: 'ecosystems/bi_canh/demon_rift/prop_pillar',
  dg_demon_rift_archway: 'ecosystems/bi_canh/demon_rift/prop_archway',
  dg_demon_rift_trap: 'ecosystems/bi_canh/demon_rift/prop_trap',
  dg_demon_rift_rubble_altar: 'ecosystems/bi_canh/demon_rift/prop_rubble_altar',
};

export const ENVIRONMENT_SPRITE_PATHS = {
  env_tree_ancient_pine: 'environment/foliage/env_tree_ancient_pine',
  env_tree_weeping_willow: 'environment/foliage/env_tree_weeping_willow',
  env_tree_bamboo_grove: 'environment/foliage/env_tree_bamboo_grove',
  env_tree_spirit_luminous: 'environment/foliage/env_tree_spirit_luminous',
  env_tree_peach_blossom: 'environment/foliage/env_tree_peach_blossom',
  env_tree_ginkgo_gold: 'environment/foliage/env_tree_ginkgo_gold',
  env_tree_maple_crimson: 'environment/foliage/env_tree_maple_crimson',
  env_wisteria_trellis: 'environment/foliage/env_wisteria_trellis',
  env_bush_ferns: 'environment/foliage/env_bush_ferns',
  env_reeds_tall: 'environment/foliage/env_reeds_tall',
  env_lotus_cluster: 'environment/foliage/env_lotus_cluster',
  env_wildflower_patch: 'environment/foliage/env_wildflower_patch',
  env_petal_carpet_pink: 'environment/foliage/env_petal_carpet_pink',
  env_moss_mushrooms: 'environment/foliage/env_moss_mushrooms',
  env_rock_taihu_moss: 'environment/terrain_water/env_rock_taihu_moss',
  env_rock_coastal_coral: 'environment/terrain_water/env_rock_coastal_coral',
  env_sea_islet_rock: 'environment/terrain_water/env_sea_islet_rock',
  env_meditation_flat_stone: 'environment/terrain_water/env_meditation_flat_stone',
  env_bridge_stone_arch: 'environment/terrain_water/env_bridge_stone_arch',
  env_waterfall_mist_rock: 'environment/terrain_water/env_waterfall_mist_rock',
  env_octagonal_pavilion: 'environment/architecture/env_octagonal_pavilion',
  env_silk_market_canopy: 'environment/architecture/env_silk_market_canopy',
  env_wooden_pier_boat: 'environment/architecture/env_wooden_pier_boat',
  env_bronze_incense_burner: 'environment/props/env_bronze_incense_burner',
  env_stone_lantern_warm: 'environment/props/env_stone_lantern_warm',
  env_tea_table_stone: 'environment/props/env_tea_table_stone',
  env_ancient_sword_stone: 'environment/props/env_ancient_sword_stone',
  env_guardian_lion_statue: 'environment/props/env_guardian_lion_statue',
  env_prayer_banners: 'environment/props/env_prayer_banners',
  env_dungeon_ruin_pillar: 'environment/props/env_dungeon_ruin_pillar',
  env_spirit_crystal_glow: 'environment/props/env_spirit_crystal_glow',
  env_coastal_shells_fire: 'environment/props/env_coastal_shells_fire',
  env_ground_meadow_rich: 'environment/ground/env_ground_meadow_rich',
  env_ground_city_flagstone: 'environment/ground/env_ground_city_flagstone',
  env_ground_beach_sand: 'environment/ground/env_ground_beach_sand',
  env_ground_dungeon_rune: 'environment/ground/env_ground_dungeon_rune',
};

export const ALL_ENVIRONMENT_SPRITE_KEYS = Object.keys(ENVIRONMENT_SPRITE_PATHS);

export const WALK_SHEET_MAP = {
  hero_thanh_van: 'walk_hero_thanh_van',
  hero_linh_dao: 'walk_hero_linh_dao',
  hero_xich_diem: 'walk_hero_xich_diem',
  hero_phuong_vu: 'walk_hero_phuong_vu',
  hero_huyen_anh: 'walk_outfit_male_tier4',
  hero_u_lan: 'walk_outfit_female_tier4',
  hero_co_phong: 'walk_outfit_male_tier3',
  hero_bang_tuyet: 'walk_outfit_female_tier2',
  outfit_male_tier0: 'walk_outfit_male',
  outfit_male_tier1: 'walk_outfit_male_tier1',
  outfit_male_tier2: 'walk_outfit_male_tier2',
  outfit_male_tier3: 'walk_outfit_male_tier3',
  outfit_male_tier4: 'walk_outfit_male_tier4',
  outfit_male_tier5: 'walk_outfit_male_tier5',
  outfit_male_tier6: 'walk_outfit_male_tier6',
  outfit_female_tier0: 'walk_outfit_female',
  outfit_female_tier1: 'walk_outfit_female_tier1',
  outfit_female_tier2: 'walk_outfit_female_tier2',
  outfit_female_tier3: 'walk_outfit_female_tier3',
  outfit_female_tier4: 'walk_outfit_female_tier4',
  outfit_female_tier5: 'walk_outfit_female_tier5',
  outfit_female_tier6: 'walk_outfit_female_tier6',
  hero_lnt_male: 'walk_outfit_male_tier1',
  hero_lnt_female: 'walk_outfit_female_tier1',
  hero_htc_male: 'walk_outfit_male_tier4',
  hero_htc_female: 'walk_outfit_female_tier4',
  hero_hph_male: 'walk_outfit_male_tier5',
  hero_hph_female: 'walk_outfit_female_tier5',
  hero_lamnganthao: 'walk_outfit_male_tier1',
  hero_haothienchuy: 'walk_outfit_male_tier4',
  hero_hoaphuonghoang: 'walk_outfit_female_tier5',
  beast_green_wolf: 'walk_beast_green_wolf',
  beast_spirit_deer: 'walk_beast_spirit_deer',
};

export function getClassHeroSprite(soulId, gender = 'male') {
  return getCanonicalCharacterAppearance(soulId, gender).showcaseKey;
}

const FACTION_WEAPON_MAP = {
  lamnganthao: 'wpn_lam_ngan',
  haothienchuy: 'wpn_hao_thien',
  hoaphuonghoang: 'wpn_phuong_hoang',
  thatsatkiem: 'visual_wpn_1',
  uminhlinhmieu: 'visual_wpn_2',
  cuubaoluuly: 'visual_wpn_3',
  cuubaoluulythap: 'visual_wpn_3',
  thaicuc: 'weapon_thaicuc',
  hanbang: 'weapon_hanbang',
  cuutieuloi: 'weapon_cuutieuloi',
  vandoc: 'weapon_vandoc',
  huyetsat: 'weapon_huyetsat',
  thanhphong: 'weapon_thanhphong',
  kimcuong: 'weapon_kimcuong',
  tinhthan: 'weapon_tinhthan',
  khoiloi: 'weapon_khoiloi',
  nguthu: 'weapon_nguthu',
  amluat: 'weapon_amluat',
  quycoc: 'weapon_quycoc',
  longtoc: 'weapon_longtoc',
  duocvuong: 'weapon_duocvuong',
  cothuvien: 'weapon_cothuvien',
  hondon: 'weapon_hondon',
  thienco: 'weapon_thienco',
};

export function getClassWeaponSprite(soulId) {
  return FACTION_WEAPON_MAP[soulId] || 'wpn_lam_ngan';
}

const CORE_PREFIXES = [
  'env_', 'tt_', 'macro_', 'hs_', 'dg_',
  'hero_lnt_', 'hero_htc_', 'hero_hph_', 'hero_8dir_', 'hero_showcase_', 'wpn_',
  'guard_', 'wander_', 'evil_',
  'bldg_', 'ico_', 'skicon_',
  'bridge_', 'array_', 'vein_',
  'sect_', 'house_tier_', 'portal_', 'ambient_',
  'walk_hero_', 'walk_outfit_', 'khinh_cong_', 'walk_beast_green_wolf', 'walk_beast_spirit_deer',
];

const SECT_ASSET_KEYS = [
  ...SECT_ECOSYSTEM_PROP_KEYS,
  ...SECT_CHUNK_KEYS,
  'sect_gate', 'sect_main_hall', 'sect_library', 'sect_training_ground', 'sect_herb_garden',
  'prop_incense_burner', 'prop_sect_banner', 'prop_sword_rack', 'prop_training_dummy',
  'prop_stone_railing', 'prop_cloud_cliff', 'prop_pill_cauldron_outdoor', 'prop_stone_steps',
  'prop_willow', 'prop_peach', 'prop_lotus', 'prop_stone_lantern', 'prop_stele',
  'tile_forest', 'tile_city_stone', 'tile_road_cobble', 'tile_grass_1', 'tile_grass_2',
  'bridge_jade', 'bridge_wood', 'array_teleport',
  'disciple_mortal', 'disciple_spirit', 'disciple_earth', 'disciple_heaven', 'disciple_saint',
];

const HOMESTEAD_ASSET_KEYS = [
  ...HOMESTEAD_ECOSYSTEM_PROP_KEYS,
  ...HOMESTEAD_CHUNK_KEYS,
  'house_tier_1', 'house_tier_2', 'house_tier_3', 'house_tier_4',
  'prop_homestead_gate', 'prop_cooking_stove', 'prop_spirit_coop', 'prop_garden_decor',
  'prop_bamboo_fence_h', 'prop_bamboo_fence_v', 'prop_farm_soil_empty', 'prop_farm_soil_watered',
  'prop_tea_table', 'prop_rockery_bonsai', 'prop_fishing_pier', 'prop_spirit_vein_lotus',
  'prop_pill_cauldron_outdoor', 'prop_stone_lantern', 'prop_peach', 'prop_willow', 'prop_lotus',
  'bldg_forge', 'crop_stage_0', 'crop_stage_1', 'crop_stage_2', 'crop_stage_3',
  'pet_spirit_chicken', 'pet_spirit_koi',
  'tile_grass_1', 'tile_grass_2', 'tile_forest', 'tile_road_cobble', 'tile_city_stone',
  'child_boy_infant', 'child_girl_infant', 'child_boy_youth', 'child_girl_youth', 'child_boy_adult', 'child_girl_adult',
];

const CELESTIAL_ASSET_KEYS = [
  'bldg_celestial_palace', 'prop_ascension_altar', 'prop_divine_pillar', 'prop_cloud_cliff',
  'tile_immortal', 'tile_divine', 'tile_city_stone',
  'god_emperor', 'god_thunder', 'god_fire', 'god_ice', 'god_war', 'god_alchemy',
  'npc_immortal_envoy', 'npc_celestial_envoy', 'npc_crane_immortal', 'npc_lotus_fairy',
  'npc_heaven_gatekeeper', 'npc_star_astronomer', 'npc_sword_emperor', 'npc_phoenix_matriarch',
];

const DUNGEON_ASSET_KEYS = [
  ...DUNGEON_THEME_SPRITE_KEYS,
  'ico_chest', 'prop_portal', 'tile_water_cave', 'tile_demon', 'tile_abyss', 'tile_snow',
  'tile_lightning', 'tile_desert', 'tile_forest',
];

const CORE_EXACT = new Set([
  'outfit_male_tier0', 'outfit_female_tier0', 'outfit_male_tier1', 'outfit_female_tier1',
  'visual_wpn_0', 'visual_wpn_1',
  'mount_wind_wolf', 'anim_mount_wind_wolf',
  'npc_moc_lao', 'npc_tieu_nguyet', 'npc_thanh_chu', 'npc_ho_phap',
  'npc_tu_bao_cac', 'npc_quan_tro', 'npc_luc_uyen', 'npc_blacksmith',
  'npc_alchemist', 'npc_immortal_envoy', 'npc_arena_master', 'npc_trade_broker',
  'npc_scholar', 'npc_fortuneteller', 'npc_land_official', 'npc_seed_farmer',
  'npc_inn_chef', 'npc_caravan_master', 'npc_rod_merchant',
  'tile_grass_1', 'tile_grass_2', 'tile_city_stone', 'tile_road_cobble',
  'prop_homestead_gate', 'sect_gate', 'prop_portal', 'prop_market_stall', 'prop_arena_stage',
  'node_ore_vein', 'node_spirit_timber',
  'prop_tree_green', 'prop_tree_ancient', 'prop_tree_pine', 'prop_tree_bamboo',
  'prop_grass_tuft', 'prop_bush_green', 'prop_flowers', 'prop_rock_cluster',
  'prop_boat_pier', 'prop_flower_meadow', 'prop_swamp_tree', 'prop_spirit_crystal', 'prop_ancient_bones',
  'prop_peach_giant', 'prop_banyan_giant', 'prop_snow_pine_giant', 'prop_firewood_shed',
  'prop_veggie_garden', 'prop_village_well', 'prop_road_signpost', 'prop_wooden_boat',
  'prop_fish_trap', 'prop_mossy_bank_rock', 'prop_mountain_cliff_tier', 'prop_ruin_stone_arch',
  'prop_mountain_pavilion', 'prop_snow_cabin', 'ambient_yellow_dog', 'ambient_chicken_flock',
  'portal_dungeon_open', 'portal_dungeon_closed', 'chest_reward_divine', 'chest_reward_elite', 'chest_reward_basic',
  'sect_grand_gate', 'sect_disciple_dorm', 'sect_elder_pavilion',
  'sect_master_palace', 'sect_library_pavilion', 'sect_stone_stairs',
  'sect_herb_garden', 'sect_alchemy_furnace', 'sect_blacksmith_forge', 'sect_fishing_pond',
  'sect_beast_ranch', 'sect_training_ground', 'sect_enforcement_hall', 'sect_hidden_sanctum',
  'landmark_bangioc_cliff', 'landmark_halong_karst_1', 'landmark_halong_karst_2',
  'landmark_trangan_arch', 'landmark_fansipan_ridge', 'landmark_huangshan_peak',
  'landmark_zhangjiajie_pillars', 'landmark_guilin_bank', 'landmark_jiuzhaigou_terrace',
  'hero_showcase_kiem', 'hero_showcase_nho', 'hero_showcase_dao', 'hero_showcase_thuong', 'hero_showcase_phap',
  'hero_8dir_kiem', 'hero_8dir_nho', 'hero_8dir_dao', 'hero_8dir_thuong', 'hero_8dir_phap',
  'beast_green_wolf', 'beast_spirit_deer', 'beast_silver_wolf_king',
  'boss_como',
  'npc_tieunguyet', 'npc_lucuyen',
  'disciple_mortal', 'disciple_spirit', 'disciple_earth', 'disciple_heaven', 'disciple_saint',
  'child_boy_infant', 'child_girl_infant', 'child_boy_youth', 'child_girl_youth', 'child_boy_adult', 'child_girl_adult',
]);

function isCoreSprite(key) {
  if (!key) return false;
  if (CORE_EXACT.has(key)) return true;
  for (let i = 0; i < CORE_PREFIXES.length; i++) {
    if (key.startsWith(CORE_PREFIXES[i])) return true;
  }
  return false;
}

class AssetLoader {
  constructor() {
    this.images = {};
    this.loaded = {};
    this.retryCount = {};
    this.retryTimers = {};
    this.tileVersion = 0;
    this._keySet = new Set(SPRITE_KEYS);
    this._tileBumpScheduled = false;
  }

  _scheduleTileVersionBump() {
    if (this._tileBumpScheduled) return;
    this._tileBumpScheduled = true;
    const bump = () => {
      this._tileBumpScheduled = false;
      this.tileVersion++;
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(bump);
    else setTimeout(bump, 16);
  }

  _ensureRequested(key, attempt = 0) {
    if (!key || typeof Image === 'undefined') return;
    if (!this._keySet.has(key)) return;
    if (this.images[key] && this.loaded[key] !== false) return;
    if (attempt === 0 && this.retryTimers[key]) return;

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.loaded[key] = true;
      this.retryCount[key] = 0;
      if (this.retryTimers[key]) {
        clearTimeout(this.retryTimers[key]);
        delete this.retryTimers[key];
      }
      if (
        key.startsWith('tile_') ||
        key.startsWith('env_ground_') ||
        key.startsWith('tt_chunk_') ||
        key.startsWith('hs_chunk_') ||
        key.startsWith('sm_chunk_') ||
        key.startsWith('dg_') ||
        key === 'map_thien_thanh_ground_1600' ||
        key === 'map_homestead_ground_2200x1600' ||
        key === 'map_sect_ground_2800x2000'
      ) {
        this._scheduleTileVersionBump();
      }
    };
    img.onerror = () => {
      this.loaded[key] = false;
      const tries = (this.retryCount[key] || 0) + 1;
      this.retryCount[key] = tries;
      if (tries <= 3 && typeof setTimeout === 'function') {
        const delay = tries === 1 ? 750 : tries === 2 ? 1800 : 3500;
        this.retryTimers[key] = setTimeout(() => {
          delete this.retryTimers[key];
          delete this.images[key];
          this._ensureRequested(key, tries);
        }, delay);
      }
    };
    const relPath = ECOSYSTEM_SPRITE_PATHS[key] || ENVIRONMENT_SPRITE_PATHS[key] || key;
    img.src = attempt > 0 ? `assets/sprites/${relPath}.png?r=${attempt}` : `assets/sprites/${relPath}.png`;
    this.images[key] = img;
    this.loaded[key] = undefined;
  }

  prefetchSectAssets() {
    this.prefetchKeys(SECT_ASSET_KEYS);
  }

  prefetchHomesteadAssets() {
    this.prefetchKeys(HOMESTEAD_ASSET_KEYS);
  }

  prefetchCelestialAssets() {
    this.prefetchKeys(CELESTIAL_ASSET_KEYS);
  }

  prefetchDungeonAssets() {
    this.prefetchKeys(DUNGEON_ASSET_KEYS);
  }

  loadAll() {
    // GTA VI-style streaming: only load core sprites eagerly at startup;
    // region tiles/beasts, 350 manual icons, 108 pill icons, etc. stream lazily on demand!
    for (const key of SPRITE_KEYS) {
      if (isCoreSprite(key)) this._ensureRequested(key);
    }
  }

  prefetchKeys(keys) {
    if (!Array.isArray(keys)) return;
    for (let i = 0; i < keys.length; i++) {
      this._ensureRequested(keys[i]);
    }
  }

  releaseKeys(keys) {
    if (!Array.isArray(keys)) return;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!k || isCoreSprite(k)) continue;
      if (this.images[k]) {
        try { this.images[k].src = ''; } catch { /* ignore */ }
        delete this.images[k];
        delete this.loaded[k];
      }
    }
  }

  getStats() {
    let loaded = 0;
    for (const k in this.loaded) {
      if (this.loaded[k]) loaded++;
    }
    return {
      requested: Object.keys(this.images).length,
      loaded,
      total: SPRITE_KEYS.length,
    };
  }

  getImage(key) {
    if (!key) return null;
    if (!this.images[key] || (this.loaded[key] === false && !this.retryTimers[key] && (this.retryCount[key] || 0) <= 3)) {
      this._ensureRequested(key, this.retryCount[key] || 0);
    }
    const img = this.images[key];
    return img && this.loaded[key] && img.naturalWidth > 0 ? img : null;
  }

  get(key) {
    return this.getImage(key);
  }

  getSprite(key) {
    return this.getImage(key);
  }

  drawSprite(ctx, key, x, y, w, h, flipX = false, fallbackFn = null) {
    const img = this.getImage(key);
    if (img) {
      ctx.save();
      ctx.translate(x, y);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
      return true;
    }
    if (fallbackFn) fallbackFn();
    return false;
  }

  drawSwayingSprite(ctx, key, x, baseY, w, h, flipX = false, swayShear = 0, fallbackFn = null) {
    const img = this.getImage(key);
    if (img) {
      ctx.save();
      ctx.translate(x, baseY);
      if (swayShear) ctx.transform(1, 0, swayShear, 1, 0, 0);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h, w, h);
      ctx.restore();
      return true;
    }
    if (fallbackFn) fallbackFn();
    return false;
  }

  drawAnimatedEntity(ctx, key, x, feetY, w, h, opts = {}) {
    const {
      flipX = false,
      moving = false,
      now = 0,
      animTime = null,
      phase = 0,
      meditating = false,
      khinhCong = false,
      speedScale = 1,
      lungeX = 0,
      lungeY = 0,
      extraRot = 0,
      extraLift = 0,
      hitFlash = false,
      fallbackFn = null,
    } = opts;

    const walkKey = WALK_SHEET_MAP[key];
    const walkImg = walkKey ? this.getImage(walkKey) : null;
    const staticImg = this.getImage(key);

    if (!walkImg && !staticImg) {
      if (fallbackFn) fallbackFn();
      return false;
    }

    let scaleX = 1;
    let scaleY = 1;
    let offsetY = -extraLift;
    let rot = extraRot;
    const tRun = Number.isFinite(animTime) ? animTime : now;

    if (khinhCong) {
      // Smooth wind-gliding hover in Khinh Công (no bouncing!)
      offsetY += Math.sin(now * 4.4 + phase) * 2.6;
      rot += Math.sin(now * 3.2 + phase) * 0.025;
    } else if (meditating) {
      offsetY += -6 + Math.sin(now * 3.0 + phase) * 3.2;
      scaleY = 1 + Math.sin(now * 3.0 + phase) * 0.02;
    } else if (moving) {
      const wt = tRun * (10.5 * Math.max(0.65, Math.min(1.7, speedScale))) + phase;
      if (walkImg) {
        // Natural grounded 4-frame walk-cycle stride
        offsetY += -Math.abs(Math.sin(wt * 0.8)) * 1.4;
      } else {
        // Lively running gallop/stride cadence for single-frame monster/beast sprites (NEVER stiff sliding!)
        const stride = Math.abs(Math.sin(wt));
        offsetY += -stride * 5.2;
        scaleY = 0.94 + stride * 0.11;
        scaleX = 1.05 - stride * 0.08;
        rot += (flipX ? -1 : 1) * (0.045 + Math.sin(wt) * 0.065);
      }
    } else {
      const breath = Math.sin(now * 2.8 + phase);
      scaleY = 1 + breath * 0.018;
      scaleX = 1 - breath * 0.012;
    }

    ctx.save();
    ctx.translate(x + lungeX, feetY + offsetY + lungeY);
    if (rot) ctx.rotate(rot);
    ctx.scale(flipX ? -scaleX : scaleX, scaleY);
    if (hitFlash) ctx.filter = 'brightness(2.1)';

    if (walkImg && !khinhCong && !meditating && walkImg.naturalWidth >= 4 && walkImg.naturalHeight > 0) {
      // Pixel-exact 4-frame whole-body walk-cycle strip (Frame 0: Left Stride, 1: Passing/Stand, 2: Right Stride, 3: Passing)
      const rate = 7.6 * Math.max(0.65, Math.min(1.65, speedScale));
      const frame = moving ? (Math.floor(now * rate + phase) % 4) : 1;
      const fw = Math.floor(walkImg.naturalWidth / 4);
      const fh = walkImg.naturalHeight;
      ctx.drawImage(walkImg, frame * fw, 0, fw, fh, -w / 2, -h, w, h);
    } else if (staticImg) {
      // Intact whole original sprite — ZERO leg-slicing / shearing hacks!
      ctx.drawImage(staticImg, -w / 2, -h, w, h);
    } else if (walkImg) {
      const fw = Math.floor(walkImg.naturalWidth / 4);
      ctx.drawImage(walkImg, fw, 0, fw, walkImg.naturalHeight, -w / 2, -h, w, h);
    }

    ctx.restore();
    return true;
  }
}

export const assets = new AssetLoader();


// Calibrated default horizontal facing of each sprite (+1 = faces RIGHT by default, -1 = faces LEFT)
// Verified visually & in-game: Hero sprites, all 10 Mount sprites, and Paperdoll overlays face RIGHT (+1).
// Beasts and most NPCs face LEFT (-1) except npc_quan_tro & npc_merchant_imperial (+1).
export const SPRITE_DEFAULT_FACING = {
  npc_quan_tro: 1,
  npc_merchant_imperial: 1,
  npc_blacksmith: 1,
  npc_alchemist: 1,
  npc_scholar: 1, npc_daoist_f: 1, npc_fortuneteller: 1, npc_farmer: 1, npc_fisherman: 1,
  npc_musician: 1, npc_apprentice_smith: 1, npc_pill_boy: 1, npc_knight: 1, npc_immortal_envoy: 1,
  god_emperor: 1, god_thunder: 1, god_fire: 1, god_ice: 1, god_war: 1, god_alchemy: 1, npc_arena_master: 1, npc_trade_broker: 1,
  npc_land_official: 1,
  npc_seed_farmer: 1,
  npc_inn_chef: 1,
  npc_caravan_master: 1,
  npc_rod_merchant: 1,
  disciple_mortal: 1, disciple_spirit: 1, disciple_earth: 1, disciple_heaven: 1, disciple_saint: 1, child_boy_infant: 1, child_girl_infant: 1, child_boy_youth: 1, child_girl_youth: 1, child_boy_adult: 1, child_girl_adult: 1,
};

export function getSpriteDefaultFacing(spriteKey) {
  if (!spriteKey) return 1;
  if (spriteKey in SPRITE_DEFAULT_FACING) return SPRITE_DEFAULT_FACING[spriteKey];
  if (spriteKey.startsWith('mount_') || spriteKey.startsWith('anim_mount_')) {
    return getMountNativeFacing(spriteKey) === 'left' ? -1 : 1;
  }
  if (
    spriteKey.startsWith('characters/') ||
    spriteKey.startsWith('outfit_') ||
    spriteKey.startsWith('hero_') ||
    spriteKey.startsWith('walk_hero_') ||
    spriteKey.startsWith('walk_outfit_') ||
    spriteKey.startsWith('khinh_cong_') ||
    spriteKey.startsWith('visual_')
  ) {
    return 1;
  }
  return -1;
}

export function shouldFlipSprite(spriteKey, desiredFacingX) {
  const want = desiredFacingX < 0 ? -1 : 1;
  return want !== getSpriteDefaultFacing(spriteKey);
}

// Single Source of Truth: ALWAYS returns the canonical `(classId, gender)` visual pack!
// Legacy generic `appearance` overrides are intentionally ignored so class appearance NEVER drifts!
export function getPlayerOutfitSprite(P, gender = 'male', _appearance = null, soulIdOverride = null) {
  const classId = soulIdOverride || P?.factionId || P?.classId || P?.originalClassId || null;
  if (classId) {
    return getCanonicalCharacterAppearance(classId, gender).showcaseKey;
  }
  return getCanonicalCharacterAppearance('lamnganthao', gender).showcaseKey;
}

export function getPlayerWeaponSprite(P, soulId) {
  const eqW = P && P.eq ? (P.eq.weapon || P.eq.w) : null;
  if (eqW && eqW.visualId) return eqW.visualId;
  return getClassWeaponSprite(soulId);
}
