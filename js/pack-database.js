export const CARD_GROUPS={
  WANDERERS_SUPPLEMENT:{id:"WANDERERS_SUPPLEMENT",name:"行商浪人",cards:["cat_thief_hero_card","alchemist_card","safiya_card","steal_hand_card"]},
  DANCER_SUPPLEMENT:{id:"DANCER_SUPPLEMENT",collectionHidden:true,name:"劍舞姬補充包",cards:["safiya_card"]},
  ALCHEMY_SUPPLEMENT:{id:'ALCHEMY_SUPPLEMENT',collectionHidden:true,name:'煉金術士補充包',cards:['alchemist_card']},
  LIVIA_SUPPLEMENT:{id:"LIVIA_SUPPLEMENT",name:"莉維亞補充包",cards:["livia_card","kahn_card","cassandra_card","bear_trap_card","avalanche_card","cassandra_blessing_card"]},
  IMPERIAL:{id:"IMPERIAL",name:"帝國",cards:["leon_card","imperial_swordsman_card","imperial_spearman_card","imperial_archer_card","imperial_heavy_guard_card","imperial_hammer_card","imperial_mage_card","imperial_cavalry_card","spell_imperial_hold_line","spell_imperial_flank_order"]},
  ARENA:{id:"ARENA",name:"鬥技場",cards:["magda_card"]},
  MAGIC:{id:"MAGIC",name:"魔法",cards:["thunderstorm_card","typhoon_card","wildfire_card","tornado_card","whirlpool_card","miracle_card","fog_card","starfall_card","dragon_breath_card","magic_field_card","rain_card","resurrection_card","snow_card","blizzard_card","scorching_sun_card","field_camp_card","cheval_de_frise_card"]},
  ELF_EMPIRE:{id:"ELF_EMPIRE",name:"精靈帝國",cards:["reina_card","elf_shapeshifter_card","elf_ranger_card","elf_guard_card","elf_priest_card"]},
  MOON_FOREST:{id:"MOON_FOREST",name:"月林祭司",cards:["avreshi_card"]},
  OPHI_SUPPLEMENT:{id:"OPHI_SUPPLEMENT",name:"奧菲補充包",cards:["ophi_card","colin_card","moon_goddess_blessing_card"]},
  CHURCH:{id:"CHURCH",name:"教會",cards:["church_templar_hero_card","church_apprentice_card","church_heavy_knight_card","church_templar_card","church_bishop_card","church_redemption_card","church_dispel_card","church_judgement_card","church_entrenchment_card"]},
  SAINT_SUPPLEMENT:{id:"SAINT_SUPPLEMENT",name:"聖女補充包",cards:["church_saint_card"]},
  VAMPIRE_SUPPLEMENT:{id:"VAMPIRE_SUPPLEMENT",name:"血族",cards:["seraphina_card","vampire_swordsman_card","vampire_assassin_card","vampire_gargoyle_card","vampire_blood_mage_card","spell_vampire_blood_trace","spell_vampire_pact_ward"]},
  SERAPHINA_SUPPLEMENT:{id:"SERAPHINA_SUPPLEMENT",collectionHidden:true,name:"Seraphina 補充包",cards:["seraphina_card"]},
  SEA_WORLD_SUPPLEMENT:{id:"SEA_WORLD_SUPPLEMENT",name:"海世界補充包",cards:["nereia_card","sea_merfolk_spearman_card","sea_crab_guard_card","sea_siren_card","sea_tide_mage_card","spell_sea_floodbank","spell_sea_redirect"]},
  BEAST_SUPPLEMENT:{id:"BEAST_SUPPLEMENT",name:"獸族補充包",cards:["beast_wolfkin_card","beast_moon_priest_card","beast_boarkin_card","beast_catkin_card","beast_foxkin_card","beast_centaur_archer_card","beast_centaur_axe_card"]},
  ANGEL_SUPPLEMENT:{id:"ANGEL_SUPPLEMENT",name:"天使族補充包",cards:["angel_archer_hero_card","angel_penitent_card","angel_judicator_card","angel_sentinel_card","angel_soulkeeper_card","spell_angel_last_mercy","spell_angel_sky_edict"]},
  DEMON_SUPPLEMENT:{id:"DEMON_SUPPLEMENT",name:"魔族補充包",cards:["velsa_card","demon_imp_card","demon_warrior_card","demon_hellhound_card","demon_succubus_card","spell_demon_doom_mark","spell_demon_contract_call"]},
  WARLOCK_SUPPLEMENT:{id:"WARLOCK_SUPPLEMENT",name:"黑暗精靈",collectionHidden:true,cards:["viola_card"]},
  DARK_ELF:{recommendedCopies:[1,3,4,4,2,2,2,2],"id":"DARK_ELF","name":"黑暗精靈","cards":["viola_card","darkelf_oathblade_card","darkelf_wayfarer_card","darkelf_hexarcher_card","darkelf_veilweaver_card","darkelf_bondbreaker_card","darkelf_veil_card","darkelf_sever_card"]},
  OTHER:{id:"OTHER",collectionHidden:true,name:"其他／測試",cards:["rain_card","resurrection_card"]}
};
export const PACK_PRODUCTS={
  DEMON_FIXED:{id:"DEMON_FIXED",name:"魔族補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容｜薇爾莎 HERO＋小惡魔、惡魔戰士、地獄犬、魅魔、厄運契印、深淵徵召。",cards:["velsa_card","demon_imp_card","demon_warrior_card","demon_hellhound_card","demon_succubus_card","spell_demon_doom_mark","spell_demon_contract_call"]},
  WARLOCK_FIXED:{id:"WARLOCK_FIXED",name:"黑暗精靈術士補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容：薇奧菈・月蝕，4V 術士。",cards:["viola_card"]},
  DANCER_FIXED:{id:"DANCER_FIXED",name:"紫晶劍舞姬補充包",kind:"SUPPLEMENT",season:"PERMANENT",
    description:"固定內容：薩菲雅・夜紗，3V 劍舞／歌聲共鳴 HERO。",cards:["safiya_card"]},
  ALCHEMY_FIXED:{id:'ALCHEMY_FIXED',name:'煉金術士補充包',kind:'SUPPLEMENT',season:'PERMANENT',
    description:'固定內容：梅莉安・羅森菲爾，3V 旅行煉金術士 HERO。',cards:['alchemist_card']},
  IMPERIAL_SEASON_TEST:{id:"IMPERIAL_SEASON_TEST",name:"帝國陣營包",kind:"FACTION",season:"TEST_SEASON",description:"15 張測試包｜7 基礎士兵・3 中階士兵・3 陣營戰術／魔法・2 高階抽選｜HERO Bonus 0.5%",slots:{basic:7,mid:3,factionSpell:3,advancedRolls:2},advancedChance:.25,heroBonusChance:.005,pools:{basic:["imperial_swordsman_card","imperial_spearman_card","imperial_archer_card"],mid:["imperial_heavy_guard_card","imperial_hammer_card","imperial_mage_card"],advanced:["imperial_cavalry_card"],factionSpell:["spell_imperial_hold_line","spell_imperial_flank_order"],hero:["leon_card"]},fallback:["imperial_swordsman_card","imperial_spearman_card","imperial_archer_card","imperial_heavy_guard_card","imperial_hammer_card","imperial_mage_card"]},
  ELF_EMPIRE_SEASON_TEST:{id:"ELF_EMPIRE_SEASON_TEST",name:"精靈帝國陣營包",kind:"FACTION",season:"TEST_SEASON",description:"15 張測試包｜精靈帝國普通部隊為主｜HERO Bonus 0.5%｜陣營魔法牌待正式內容加入後自動進入對應池。",slots:{basic:7,mid:3,factionSpell:3,advancedRolls:2},advancedChance:.25,heroBonusChance:.005,pools:{basic:["elf_ranger_card","elf_guard_card"],mid:["elf_priest_card","elf_shapeshifter_card","elf_guard_card"],advanced:["elf_shapeshifter_card"],factionSpell:[],hero:["reina_card"]},fallback:["elf_ranger_card","elf_guard_card","elf_priest_card","elf_shapeshifter_card"]},
  CHURCH_SEASON_TEST:{id:"CHURCH_SEASON_TEST",name:"教會陣營包",kind:"FACTION",season:"TEST_SEASON",description:"15 張測試包｜騎士學徒・重裝騎士・聖殿騎士・主教＋教會專屬魔法｜HERO Bonus 0.5%",slots:{basic:7,mid:3,factionSpell:3,advancedRolls:2},advancedChance:.25,heroBonusChance:.005,pools:{basic:["church_apprentice_card"],mid:["church_heavy_knight_card","church_bishop_card"],advanced:["church_templar_card"],factionSpell:["church_redemption_card","church_dispel_card","church_judgement_card","church_entrenchment_card"],hero:["church_templar_hero_card"]},fallback:["church_apprentice_card","church_heavy_knight_card","church_bishop_card","church_templar_card","church_dispel_card","church_judgement_card","church_entrenchment_card"]},
  MAGIC_SEASON_TEST:{id:"MAGIC_SEASON_TEST",name:"魔法卡包",kind:"MAGIC",season:"TEST_SEASON",description:"15 張測試包｜泛用魔法＋天候牌。",count:15,pool:["thunderstorm_card","typhoon_card","wildfire_card","tornado_card","whirlpool_card","miracle_card","fog_card","starfall_card","dragon_breath_card","magic_field_card","rain_card","resurrection_card","snow_card","blizzard_card","scorching_sun_card","field_camp_card","cheval_de_frise_card"]},
  LIVIA_FIXED:{id:"LIVIA_FIXED",name:"莉維亞補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容測試｜買斷型補充包，不進行隨機抽取。",cards:["livia_card","kahn_card","cassandra_card","bear_trap_card","avalanche_card","cassandra_blessing_card"]},
  OPHI_FIXED:{id:"OPHI_FIXED",name:"奧菲補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容測試｜買斷型補充包，不進行隨機抽取。",cards:["ophi_card","colin_card","moon_goddess_blessing_card"]},
  SAINT_FIXED:{id:"SAINT_FIXED",name:"聖女補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容開發版｜目前先收錄聖女 HERO，其餘固定內容待故事卡設計完成後加入。",cards:["church_saint_card"]},
  VAMPIRE_FIXED:{id:"VAMPIRE_FIXED",name:"血族部隊補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容｜血族劍士、夜影刺客、石像鬼、血術師、血痕延續、血契庇護。",cards:["vampire_swordsman_card","vampire_assassin_card","vampire_gargoyle_card","vampire_blood_mage_card","spell_vampire_blood_trace","spell_vampire_pact_ward"]},
  SERAPHINA_FIXED:{id:"SERAPHINA_FIXED",name:"Seraphina 補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容開發版｜目前先收錄 Seraphina HERO，其餘固定內容待後續設計。",cards:["seraphina_card"]},
  SEA_WORLD_FIXED:{id:"SEA_WORLD_FIXED",name:"海世界補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容｜深海女王・涅瑞雅 HERO＋魚人槍兵、深海蟹衛、海妖、潮汐術士、潮水漫堤、水脈改道。",cards:["nereia_card","sea_merfolk_spearman_card","sea_crab_guard_card","sea_siren_card","sea_tide_mage_card","spell_sea_floodbank","spell_sea_redirect"]},
  BEAST_FIXED:{id:"BEAST_FIXED",name:"獸族補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容開發版｜收錄米菈、狼人獵兵、月之祭司、野豬人破陣兵、貓人斥候、狐人投槍兵、人馬弓手、人馬斧手與偷竊戰術卡。",cards:["cat_thief_hero_card","beast_wolfkin_card","beast_moon_priest_card","beast_boarkin_card","beast_catkin_card","beast_foxkin_card","beast_centaur_archer_card","beast_centaur_axe_card","steal_hand_card"]},
  ANGEL_FIXED:{id:"ANGEL_FIXED",name:"天使族補充包",kind:"SUPPLEMENT",season:"PERMANENT",description:"固定內容｜艾蕾希雅、折翼贖罪者、天槍裁決者、巡天弓衛、引魂使者、最後慈悲、天界禁令。",cards:["angel_archer_hero_card","angel_penitent_card","angel_judicator_card","angel_sentinel_card","angel_soulkeeper_card","spell_angel_last_mercy","spell_angel_sky_edict"]}
};
export const PackDatabase=(()=>({get:id=>CARD_GROUPS[id]||null,list:()=>Object.values(CARD_GROUPS).filter(group=>!group.collectionHidden),cards:id=>(CARD_GROUPS[id]?.cards||[]).map(cardId=>CardDatabase.get(cardId)).filter(Boolean),product:id=>PACK_PRODUCTS[id]||null,products:({season}={})=>Object.values(PACK_PRODUCTS).filter(p=>!season||p.season===season||p.season==="PERMANENT")}))();
globalThis.CARD_GROUPS=CARD_GROUPS;
globalThis.PACK_PRODUCTS=PACK_PRODUCTS;
globalThis.PackDatabase=PackDatabase;
