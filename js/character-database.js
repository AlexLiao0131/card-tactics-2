import {BattleEngine} from "./battle-engine.js";
import {CARDS} from "./card-database.js";
import {RESOURCE_PROFILES} from "./resource-profile-database.js";
export const CHARACTERS={
  beast_centaur_archer:{id:"beast_centaur_archer",name:"人馬弓手",race:"CENTAUR",faction:"BEAST",visualId:"beast_centaur_archer_default",archetype:"RANGED",attributes:{str:12,agi:15,int:6,wil:10,vit:10,luk:10},combat:{move:8},resourceRules:{mana:false},displacement:{weightClass:"MEDIUM"},passives:[]},
  beast_centaur_axe:{id:"beast_centaur_axe",name:"人馬斧手",race:"CENTAUR",faction:"BEAST",visualId:"beast_centaur_axe_default",archetype:"MOBILE",attributes:{str:14,agi:15,int:6,wil:10,vit:12,luk:9},combat:{move:8},resourceRules:{mana:false},displacement:{weightClass:"MEDIUM"},passives:["CENTAUR_CHARGE"]},
  beast_foxkin:{id:"beast_foxkin",name:"狐人投槍兵",race:"FOXKIN",faction:"BEAST",visualId:"beast_foxkin_default",archetype:"RANGED",attributes:{str:11,agi:15,int:7,wil:9,vit:9,luk:11},combat:{move:5},resourceRules:{mana:false},passives:[]},
  beast_boarkin:{id:"beast_boarkin",name:"野豬人破陣兵",race:"BOARKIN",faction:"BEAST",visualId:"beast_boarkin_default",archetype:"DEFENDER",attributes:{str:14,agi:8,int:5,wil:10,vit:15,luk:6},combat:{move:4},resourceRules:{mana:false},movementProfile:{terrainCosts:{MUD:1}},displacement:{weightClass:"HEAVY"},passives:["BOARKIN_MUD_WALK"]},
  beast_catkin:{id:"beast_catkin",name:"貓人斥候",race:"CATKIN",faction:"BEAST",visualId:"beast_catkin_default",archetype:"MOBILE",statProfile:"SKIRMISHER",attributes:{str:9,agi:15,int:6,wil:9,vit:8,luk:10},combat:{move:6},resourceRules:{mana:false},passives:["FELINE_BODY","FELINE_NIGHT_VISION"]},
  beast_moon_priest:{id:"beast_moon_priest",name:"月之祭司",race:"DEERKIN",faction:"BEAST",visualId:"beast_moon_priest_default",archetype:"MAGE",attributes:{str:6,agi:10,int:15,wil:17,vit:10,luk:9},combat:{move:4},resourceRules:{mana:true},passives:[]},
  beast_lion_king:{id:"beast_lion_king",name:"獅王",race:"LIONKIN",faction:"BEAST",visualId:"beast_lion_king_default",archetype:"MELEE",
    genetics:{grade:"4V"},attributes:{str:20,agi:20,int:9,wil:20,vit:20,luk:10},combat:{move:5},resourceRules:{mana:true},
    passives:["WILD_INSTINCT","WILD_CLIMB","HUNT_WOUNDS","POWERFUL_JAWS"],
    lore:{genetics:"4V",introduction:"獅王以重拳破陣，以爪牙留下血跡，並用吼聲指揮獸族。"}},
  beast_wolfkin:{id:"beast_wolfkin",name:"狼人獵兵",race:"WOLFKIN",faction:"BEAST",visualId:"beast_wolfkin_default",archetype:"MELEE",attributes:{str:15,agi:13,int:5,wil:9,vit:11,luk:8},combat:{move:5},resourceRules:{mana:false},passives:["WOLFKIN_MOON_FURY","WOLFKIN_PACK_HUNT","WOLFKIN_BLOOD_TRAIL"]},
  campaign_gate_commander:{id:"campaign_gate_commander",name:"禁衛長",title:"御前禁衛",visualId:"campaign_gate_commander_default",faction:"IMPERIAL",archetype:"DEFENDER",attributes:{str:18,agi:12,int:8,wil:15,vit:16,luk:9},combat:{move:4},statAdjustments:{hp:95},passives:["SWORDSMAN"]},
  campaign_captive:{id:"campaign_captive",name:"西渠俘虜",title:"等待撤離",visualId:"campaign_captive_default",race:"HUMAN",faction:"IMPERIAL",archetype:"MELEE",attributes:{str:6,agi:9,int:8,wil:12,vit:10,luk:8},combat:{move:4},resourceRules:{mana:false},canCapture:false,canAttack:false,passives:[]},
  campaign_road_civilian:{id:"campaign_road_civilian",name:"平民",title:"等待撤離",visualId:"campaign_captive_default",race:"HUMAN",faction:"NEUTRAL",archetype:"MELEE",attributes:{str:6,agi:9,int:8,wil:12,vit:10,luk:8},combat:{move:4},resourceRules:{mana:false},canCapture:false,canAttack:false,passives:[]},
  campaign_seda:{id:"campaign_seda",name:"瑟坦",title:"帝國皇女",visualId:"campaign_seda_default",race:"HUMAN",faction:"IMPERIAL",archetype:"MELEE",attributes:{str:12,agi:15,int:9,wil:13,vit:12,luk:10},combat:{move:4},resourceRules:{mana:false},passives:["SWORDSMAN"]},
  campaign_deran:{id:"campaign_deran",name:"德蘭",title:"皇女親衛",visualId:"campaign_deran_default",race:"HUMAN",faction:"IMPERIAL",archetype:"DEFENDER",attributes:{str:14,agi:10,int:6,wil:12,vit:15,luk:8},combat:{move:4},resourceRules:{mana:false},passives:["GUARD_ALLY"]},
  demon_imp:{"id":"demon_imp","name":"小惡魔","visualId":"demon_imp_default","race":"DEMON","faction":"DEMON","archetype":"MAGE","attributes":{"str":5,"agi":13,"int":11,"wil":8,"vit":6,"luk":9},"combat":{"move":5},"resourceRules":{"mana":true},"passives":[],"lore":{"role":"廉價火術與詛咒支援"}},
  demon_warrior:{"id":"demon_warrior","name":"惡魔戰士","visualId":"demon_warrior_default","race":"DEMON","faction":"DEMON","archetype":"MELEE","attributes":{"str":14,"agi":10,"int":5,"wil":10,"vit":13,"luk":7},"combat":{"move":4},"resourceRules":{"mana":false},"passives":["DEMON_CURSE_HUNTER"],"lore":{"role":"詛咒協同前線步兵"}},
  demon_hellhound:{"id":"demon_hellhound","name":"地獄犬","visualId":"demon_hellhound_default","race":"DEMON","faction":"DEMON","archetype":"MOBILE","statProfile":"SKIRMISHER","attributes":{"str":11,"agi":15,"int":4,"wil":8,"vit":9,"luk":8},"combat":{"move":6},"resourceRules":{"mana":false},"passives":["DEMON_BLOOD_SCENT","DEMON_CURSE_TRACKER"],"lore":{"role":"高速側襲、流血與殘血追擊"}},
  demon_succubus:{"id":"demon_succubus","name":"魅魔","visualId":"demon_succubus_default","race":"DEMON","faction":"DEMON","archetype":"MAGE","attributes":{"str":6,"agi":13,"int":14,"wil":13,"vit":8,"luk":11},"combat":{"move":4},"resourceRules":{"mana":true},"passives":[],"lore":{"role":"暗魔法、魅惑、降低敵軍傷害"}},
viola:{"id":"viola","name":"薇奧菈・月蝕","title":"黑暗精靈術士","visualId":"viola_default","race":"DARK_ELF","faction":"DEMON","archetype":"MAGE","statProfile":"CASTER","genetics":{"grade":"4V","values":["AGI","INT","WIL","LUK"]},"attributes":{"str":8,"agi":20,"int":20,"wil":20,"vit":12,"luk":20},"combat":{"move":4},"resourceRules":{"mana":true,"soulStone":{}},"passives":["DEMON_SUMMON","SOUL_RETURN"]},
felguard:{"id":"felguard","name":"惡魔衛士","visualId":"felguard_default","race":"DEMON","faction":"DEMON","archetype":"MELEE","attributes":{"str":18,"agi":9,"int":6,"wil":12,"vit":18,"luk":8},"combat":{"move":3},"resourceRules":{"mana":false},"displacement":{"weightClass":"HEAVY","resistance":2},"passives":[]},
// 3V = AGI / INT / WIL. All combat figures derive from the canonical CASTER six-stat profile.
alchemist:{id:'alchemist',name:'梅莉安・羅森菲爾',title:'旅行煉金術士・萬象的採集者',visualId:'alchemist_default',
  race:'HUMAN',faction:"WANDERERS",archetype:'MAGE',genetics:{grade:'3V',values:['AGI','INT','WIL']},
  attributes:{str:8,agi:20,int:20,wil:20,vit:12,luk:14},
  combat:{move:5},resourceRules:{mana:false,alchemyRune:{label:'煉成紋路',max:3,initial:0,naturalRecovery:0}},
  alchemyHarvest:true,passives:['ALCHEMIST_GATHERING'],
  lore:{role:'透過無損採集戰場素材施展五種煉成術，三次有效煉成後能重塑真實地形',
    introduction:"旅行煉金術士梅莉安就地採集材料，調製能救急或改變戰局的藥劑。她的煉成術甚至能重塑地形。", notes:'3V 為 AGI、INT、WIL。沒有 MP。普通素材與帶元素高品質素材二擇一；高品質本身自帶元素。單一腹部煉成符文由左到右逐漸發光。'}},
safiya:{id:"safiya",name:"薩菲雅・夜紗",title:"紫晶劍舞姬",visualId:"safiya_default",
  race:"HUMAN",faction:"WANDERERS",archetype:"SWORD_DANCER",statProfile:"SKIRMISHER",
  genetics:{grade:"3V",values:["AGI","WIL","LUK"]},
  // Non-V dimensions use the SKIRMISHER calibration, no direct HP/ATK overrides.
  attributes:{str:14,agi:20,int:10,wil:20,vit:12,luk:20},combat:{move:5},
  resourceRules:{mana:true,reputation:{}},passives:["RHYTHM","STAGE_FOCUS","STANDING_OVATION"],
  lore:{role:"單手劍刺客舞者／近身決舞與聲望範圍輔助",
    introduction:"紫晶劍舞姬薩菲雅以舞步引敵出招，再趁隙逼近。聲望越高，她的舞步就能影響越廣的戰場。", notes:"3V 為 AGI／WIL／LUK。劍舞誘敵反擊並在合法舞位連擊；聲望只累積不衰退，提升振奮、淨心及死亡之舞的作用半徑。"}},
magda:{id:'magda',name:'瑪格妲・瓦爾加',title:'競技場的戰獅',visualId:'magda_default',
  race:'GIANT_BLOODLINE',faction:'ARENA',archetype:'GLADIATOR',genetics:{grade:'3V',values:['STR','AGI','VIT']},
  attributes:{str:20,agi:20,int:8,wil:14,vit:20,luk:12},
  combat:{move:5},statAdjustments:{hp:1,atk:2,matk:-15,def:-9,mdef:-4},
  resourceRules:{mana:false,rage:RESOURCE_PROFILES.rage},displacement:{weightClass:'HEAVY',resistance:2},
  passives:['MAGDA_BATTLE_HUNGER','MAGDA_GIANT_STRENGTH'],
  lore:{role:'豪放的女競技場鬥士／巨人後裔',daughter:'蘿莎・瓦爾加',
    introduction:"豪放坦率的瑪格妲繼承了巨人血統。在競技場上，人稱她為戰獅；離開擂台，她是疼愛女兒的母親。", notes:'豪放坦率，繼承巨人血統；競技場外是疼愛女兒的母親。'}} ,
livia:{id:"livia",race:"ANCIENT_HUMAN",name:"莉維亞",visualId:"livia_default",archetype:"RANGED",resourceRules:{mana:true,duality:{}},attributes:{str:20,agi:20,int:20,wil:20,vit:20,luk:16},combat:{move:5},statAdjustments:{hp:-41,atk:-8,matk:-2,def:-17,mdef:3},passives:["CAPTAIN_HIGHEST_AUTHORITY","MANA_SENSE","AMBUSH"]},
leon:{id:"leon",race:"HUMAN",name:"第一劍士・雷昂",visualId:"leon_default",archetype:"MELEE",attributes:{str:20,agi:18,int:8,wil:14,vit:17,luk:12},combat:{move:4},statAdjustments:{hp:-8,atk:-6,matk:0,def:0,mdef:-5},passives:["FIRST_SWORD","OFFENSE_DEFENSE_UNITY","LEON_EXEMPLAR"]},
kahn:{id:"kahn",name:"卡恩",archetype:"RANGED",attributes:{str:17,agi:20,int:10,wil:17,vit:15,luk:18},combat:{move:5},statAdjustments:{hp:1,atk:6,matk:-2,def:-1,mdef:-10},passives:["HUNTER_OF_THE_EDGE"]},
cassandra:{id:"cassandra",race:"HUMAN",name:"卡珊多拉",visualId:"cassandra_default",archetype:"MAGE",attributes:{str:6,agi:11,int:20,wil:19,vit:10,luk:13},combat:{move:4},statAdjustments:{hp:-5,atk:0,matk:-2,def:-1,mdef:1},passives:["HERETIC"]},
darkelf_oathblade:{visualId:"darkelf_oathblade_default",id:"darkelf_oathblade",name:"離誓刃兵",race:"DARK_ELF",faction:"DARK_ELF",archetype:"MELEE",attributes:{str:12,agi:10,int:6,wil:9,vit:12,luk:8},statAdjustments:{hp:-1,atk:2,matk:2,def:7,mdef:2},combat:{move:5},passives:["DARK_ELF_SEVER"]},
darkelf_wayfarer:{visualId:"darkelf_wayfarer_default",id:"darkelf_wayfarer",name:"灰徑斥候",race:"DARK_ELF",faction:"DARK_ELF",archetype:"MELEE",attributes:{str:10,agi:12,int:6,wil:9,vit:9,luk:9},statAdjustments:{hp:13,atk:8,matk:3,def:5,mdef:2},combat:{move:6},passives:["DARK_ELF_IMPRINT"]},
darkelf_hexarcher:{visualId:"darkelf_hexarcher_default",id:"darkelf_hexarcher",name:"蝕紋弓手",race:"DARK_ELF",faction:"DARK_ELF",archetype:"RANGED",attributes:{str:10,agi:12,int:6,wil:9,vit:9,luk:9},statAdjustments:{hp:13,atk:8,matk:3,def:5,mdef:2},combat:{move:5},passives:["DARK_ELF_HEX"]},
darkelf_veilweaver:{visualId:"darkelf_veilweaver_default",id:"darkelf_veilweaver",name:"織幕術士",race:"DARK_ELF",faction:"DARK_ELF",archetype:"MAGE",attributes:{str:5,agi:8,int:14,wil:12,vit:8,luk:9},statAdjustments:{hp:0,atk:1,matk:9,def:3,mdef:2},combat:{move:4},passives:[]},
darkelf_bondbreaker:{visualId:"darkelf_bondbreaker_default",id:"darkelf_bondbreaker",name:"解契司",race:"DARK_ELF",faction:"DARK_ELF",archetype:"MAGE",attributes:{str:8,agi:13,int:17,wil:18,vit:12,luk:13},statAdjustments:{hp:-6,atk:-4,matk:-1,def:0,mdef:-2},combat:{move:4},passives:[]},
imperial_swordsman:{id:"imperial_swordsman",race:"HUMAN",name:"帝國劍兵",visualId:"imperial_swordsman_default",archetype:"MELEE",attributes:{str:12,agi:10,int:6,wil:9,vit:12,luk:8},combat:{move:4},statAdjustments:{hp:-1,atk:2,matk:2,def:7,mdef:2},passives:["SWORDSMAN"]},
campaign_road_sword_blocker:{id:"campaign_road_sword_blocker",race:"HUMAN",name:"持劍追兵",faction:"NEUTRAL",visualId:"imperial_swordsman_default",archetype:"MELEE",attributes:{str:12,agi:10,int:6,wil:9,vit:12,luk:8},combat:{move:4},statAdjustments:{hp:-1,atk:2,matk:2,def:7,mdef:2},passives:["SWORDSMAN"]},
imperial_spearman:{id:"imperial_spearman",race:"HUMAN",visualId:"imperial_spearman_default",name:"帝國槍兵",archetype:"MELEE",attributes:{str:12,agi:10,int:5,wil:9,vit:12,luk:7},combat:{move:4},statAdjustments:{hp:-6,atk:0,matk:3,def:1,mdef:0},passives:["POLEARM"]},
imperial_archer:{id:"imperial_archer",race:"HUMAN",name:"帝國弓手",visualId:"imperial_archer_default",archetype:"RANGED",attributes:{str:10,agi:12,int:6,wil:9,vit:9,luk:9},combat:{move:4},statAdjustments:{hp:13,atk:8,matk:3,def:5,mdef:2},passives:["ARCHERY"]},
campaign_road_bow_blocker:{id:"campaign_road_bow_blocker",race:"HUMAN",name:"持弓追兵",faction:"NEUTRAL",visualId:"imperial_archer_default",archetype:"RANGED",attributes:{str:10,agi:12,int:6,wil:9,vit:9,luk:9},combat:{move:4},statAdjustments:{hp:13,atk:8,matk:3,def:5,mdef:2},passives:["ARCHERY"]},
imperial_heavy_guard:{id:"imperial_heavy_guard",race:"HUMAN",name:"帝國重甲兵",archetype:"DEFENDER",attributes:{str:13,agi:7,int:5,wil:10,vit:15,luk:7},combat:{move:3},statAdjustments:{hp:21,atk:4,matk:-4,def:15,mdef:-2},passives:["GUARD_ALLY","SHIELD_PHALANX"]},
imperial_hammer:{id:"imperial_hammer",race:"HUMAN",name:"帝國錘兵",archetype:"MELEE",attributes:{str:14,agi:7,int:5,wil:9,vit:14,luk:6},combat:{move:3},statAdjustments:{hp:8,atk:0,matk:3,def:3,mdef:2},passives:["HEAVY_STRIKE"]},
imperial_mage:{id:"imperial_mage",race:"HUMAN",visualId:"imperial_mage_default",name:"帝國法師",archetype:"MAGE",attributes:{str:5,agi:8,int:14,wil:12,vit:8,luk:9},combat:{move:4},statAdjustments:{hp:0,atk:1,matk:9,def:3,mdef:2},passives:["ARCANE_TRAINING"]},
imperial_cavalry:{id:"imperial_cavalry",visualId:"imperial_cavalry_default",race:"HUMAN",name:"帝國騎兵",archetype:"MOBILE",attributes:{str:14,agi:14,int:5,wil:10,vit:13,luk:8},combat:{move:7},statAdjustments:{hp:8,atk:2,matk:3,def:4,mdef:-1},displacement:{weightClass:"HEAVY"},passives:["RIDING"]},
forest_beast:{id:"forest_beast",faction:"MONSTER",name:"森林魔物",archetype:"MELEE",attributes:{str:11,agi:11,int:5,wil:8,vit:11,luk:7},combat:{move:4},statAdjustments:{hp:4,atk:-2,matk:-1,def:-9,mdef:2}},
unarmored_dummy:{id:"unarmored_dummy",name:"無甲訓練假人（測試）",archetype:"DEFENDER",attributes:{str:5,agi:5,int:5,wil:5,vit:10,luk:5},combat:{move:0},statAdjustments:{hp:-33,atk:-6,matk:-8,def:-37,mdef:-4}},
water_guard_test:{id:"water_guard_test",name:"水屬性護甲兵（測試）",archetype:"DEFENDER",attributes:{str:10,agi:8,int:8,wil:12,vit:12,luk:7},combat:{move:4},statAdjustments:{hp:-13,atk:0,matk:3,def:-7,mdef:8}},
elf_guard_test:{id:"elf_guard_test",name:"精靈護衛（神器招架測試）",archetype:"DEFENDER",attributes:{str:13,agi:15,int:12,wil:15,vit:12,luk:12},combat:{move:5},statAdjustments:{hp:-13,atk:0,matk:1,def:0,mdef:4}},

avreshi:{id:"avreshi",name:"艾芙蕾希・月痕",title:"月林祭司",race:"ELF",faction:"ELVEN",
  visualId:"avreshi_human",archetype:"DRUID_SHAPESHIFTER",
  attributes:{str:13,agi:18,int:20,wil:20,vit:14,luk:16},
  combat:{move:5},statAdjustments:{hp:13,atk:14,matk:-5,def:6,mdef:-5},
  resourceRules:{mana:true,astralPower:{}},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],
  passives:["ELVEN_PATHFINDER","AVRESHI_NATURE_STRIKE","AVRESHI_BARKSKIN","AVRESHI_NATURE_DOMINION"],
  forms:{default:"HUMAN",available:["HUMAN","CHEETAH","SEAL","RAVEN"],
    HUMAN:{name:"人形態",visualId:"avreshi_human",skillIds:['avreshi_moonfire', 'avreshi_tornado', 'avreshi_lightning', 'avreshi_rejuvenation', 'avreshi_starfall', 'avreshi_spear_throw', 'avreshi_spear_thrust', 'avreshi_to_human', 'avreshi_to_cheetah', 'avreshi_to_seal', 'avreshi_to_raven'],
      terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],passives:["ELVEN_PATHFINDER","AVRESHI_NATURE_STRIKE","AVRESHI_BARKSKIN","AVRESHI_NATURE_DOMINION"],movementMode:"GROUND"},
    CHEETAH:{name:"獵豹形態",visualId:"avreshi_cheetah",skillIds:['avreshi_pounce', 'avreshi_bite', 'avreshi_claw', 'avreshi_shred', 'avreshi_swipe', 'avreshi_hide', 'avreshi_to_human', 'avreshi_to_cheetah', 'avreshi_to_seal', 'avreshi_to_raven'],
      terrainTraits:["FOREST_WALK"],passives:["AVRESHI_NATURE_STRIKE","FELINE_NIGHT_VISION","AVRESHI_WOUND_INFECTION","AVRESHI_BARKSKIN","AVRESHI_NATURE_DOMINION"],
      movementMode:"GROUND",movementModifier:1,autostealth:true},
    SEAL:{name:"海豹形態",visualId:"avreshi_seal",skillIds:['avreshi_dive', 'avreshi_surface', 'avreshi_carry', 'avreshi_release', 'avreshi_whirlpool', 'avreshi_press', 'avreshi_to_human', 'avreshi_to_cheetah', 'avreshi_to_seal', 'avreshi_to_raven'],
      terrainTraits:["AQUATIC","AMPHIBIOUS","DIVING"],passives:["AVRESHI_NATURE_STRIKE","AVRESHI_BARKSKIN","AVRESHI_NATURE_DOMINION"],
      movementMode:"SWIMMING",movementModifier:-2,
      verticalMobility:{modes:["SWIMMING","DIVING"],canDive:true,surfaceImmersion:.65,diveDepth:1.5,maxDiveDepth:6},
      transport:{capacityClass:"MEDIUM"}},
    RAVEN:{name:"烏鴉形態",visualId:"avreshi_raven",skillIds:['avreshi_share_vision', 'avreshi_item_delivery', 'avreshi_to_human', 'avreshi_to_cheetah', 'avreshi_to_seal', 'avreshi_to_raven'],
      terrainTraits:["FLYING"],passives:["AVRESHI_NATURE_STRIKE","AVRESHI_BARKSKIN","AVRESHI_NATURE_DOMINION"],
      movementMode:"FLYING",movementModifier:2,
      verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:3,maxFlightAltitude:6,visionRangePerAltitude:1},
      cargo:{capacity:1,payloadTypes:["ITEM"]},inventorySlots:1}
  },
  lore:{role:"侍奉月神的精靈德魯伊／四形態戰場支援",introduction:"侍奉月神的精靈德魯伊。艾芙蕾希能在精靈、獵豹、海豹和烏鴉之間變換形態，借不同地勢支援同伴。", notes:"使用月林儀式長矛，世界八階段月相與月光影響星能累積；月火、回春術、落雷產生星能，星隕消耗40星能且不額外消耗MP；四形態共享生命、法力、星能、行動與異常狀態。"}},
reina:{id:"reina",name:"蕾娜",visualId:"reina_default",race:"ELF",faction:"ELF_EMPIRE",archetype:"RANGER_CAPTAIN",attributes:{str:18,agi:20,int:16,wil:19,vit:18,luk:15},combat:{move:5},statAdjustments:{hp:15,atk:2,matk:-4,def:11,mdef:-1},passives:["RANGER_COMMANDER","RANGER_STEADY"],terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],lore:{role:"精靈帝國遊俠隊長／中距離指揮支援",introduction:"蕾娜是精靈帝國的遊俠隊長，能在弓與劍之間切換，也能從較遠的隊形位置支援同伴。", notes:"能以弓劍切換作戰，並從較寬的隊形距離參與支援攻擊。"}},
elf_shapeshifter:{id:"elf_shapeshifter",name:"精靈幻獸者",race:"ELF",faction:"ELF_EMPIRE",archetype:"SHAPESHIFTER",attributes:{str:14,agi:15,int:14,wil:16,vit:14,luk:10},combat:{move:5},statAdjustments:{hp:8,atk:8,matk:-9,def:1,mdef:-12},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],passives:[],forms:{default:"ELF",available:["ELF","BEAR"],ELF:{name:"精靈形態",visualId:"elf_shapeshifter",skillIds:["claw","elf_to_bear"],passives:[],terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"]},BEAR:{name:"熊形態",visualId:"elf_shapeshifter_bear",skillIds:["elf_bear_maul","elf_to_elf"],passives:["ELF_BEAR_COORDINATION"],terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],armorId:"elf_bear_hide",combatModifiers:{hp:70,atk:18,def:35},movementModifier:0,attackType:"STRIKE",displacement:{weightClass:"HEAVY"}}}},
elf_ranger:{id:"elf_ranger",name:"精靈遊俠",race:"ELF",faction:"ELF_EMPIRE",archetype:"RANGED",attributes:{str:15,agi:17,int:12,wil:14,vit:14,luk:12},combat:{move:5},statAdjustments:{hp:6,atk:-1,matk:-1,def:8,mdef:2},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],passives:["ARCHERY","ELF_FOREST_CONCEALMENT","ELF_BEAR_ARCHER"]},
elf_guard:{id:"elf_guard",name:"精靈衛士",race:"ELF",faction:"ELF_EMPIRE",archetype:"DEFENDER",attributes:{str:16,agi:11,int:10,wil:16,vit:18,luk:9},combat:{move:4},statAdjustments:{hp:0,atk:-5,matk:-7,def:8,mdef:-2},passives:["GUARD_ALLY"],terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"]},
elf_priest:{id:"elf_priest",name:"精靈祭司",race:"ELF",faction:"ELF_EMPIRE",archetype:"HEALER",attributes:{str:8,agi:13,int:17,wil:18,vit:12,luk:13},combat:{move:5},statAdjustments:{hp:-6,atk:-4,matk:-1,def:0,mdef:-2},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],passives:["ARCANE_TRAINING"]},

ophi:{id:"ophi",name:"奧菲",race:"ELF",faction:"ELVEN",visualId:"ophi_default",archetype:"RANGED",attributes:{str:20,agi:20,int:20,wil:20,vit:18,luk:18},combat:{move:5},statAdjustments:{hp:-15,atk:-4,matk:-4,def:-7,mdef:1},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],resourceRules:{mana:true,forestSoul:{label:"森靈之魂",max:30,initial:0,naturalRecovery:0,collectionRadius:2,regenerationRounds:3}},passives:["ELVEN_PATHFINDER","FOREST_LANGUAGE","EAGLE_SHARED_VISION","FOREST_CHILD","FOREST_SOUL_RESONANCE"],lore:{role:"莉維亞第一位夥伴",genetics:"4V",introduction:"奧菲是精靈遊俠，習慣與老鷹一同巡守。她的箭術能牽制敵人，森林也能為她和同伴提供支援。", notes:"精靈由遠古人類基因改造而來，為適應現今環境而分化。"}},
ophi_eagle:{id:"ophi_eagle",name:"奧菲的老鷹",race:"ANIMAL",faction:"ELVEN",visualId:"ophi_eagle",archetype:"COMPANION_SCOUT",unitRole:"COMPANION",companionId:"ophi_eagle",ownerCharacterId:"ophi",participatesInTurn:true,occupiesTile:true,canAttack:false,canCapture:false,countsForObjectives:false,attributes:{str:6,agi:20,int:4,wil:10,vit:8,luk:16},combat:{move:7},statAdjustments:{hp:0,atk:0,matk:0,def:0,mdef:0},terrainTraits:["FLYING"],verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,minFlightAltitude:1,flightAltitude:4,maxFlightAltitude:8,flightAltitudeStep:1,visionRangePerAltitude:1},cargo:{capacity:1,payloadTypes:["ITEM"]},displacement:{weightClass:"LIGHT"},collision:{height:.7},visionRange:5,resourceRules:{mana:false},lore:{role:"奧菲的高空偵察／後勤夥伴",introduction:"奧菲的老鷹負責高空偵察，也能替同伴攜帶道具。牠不直接參與攻擊。", notes:"由奧菲部署後生成的戰鬥限定夥伴卡。可自由調整飛行高度、共享高空視野並攜帶一件 ITEM 類道具；不能攻擊或佔領據點。"}},
colin:{id:"colin",name:"寇林",race:"ELF",faction:"ELVEN",visualId:"colin_default",archetype:"DEFENDER",attributes:{str:20,agi:20,int:13,wil:17,vit:18,luk:14},combat:{move:4},statAdjustments:{hp:15,atk:-4,matk:-6,def:4,mdef:-2},terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"],passives:["ELVEN_PATHFINDER","STRONG_PHYSIQUE","COLIN_LAST_LINE","COLIN_SHIELD_MASTERY"],lore:{role:"專職坦克",genetics:"2V",introduction:"寇林舉起足以遮住全身的大盾，替身後的同伴守住戰線；需要破開敵陣時，他便揮動戰錘。", notes:"STR、AGI為V。以足以遮蔽全身的大盾守住戰線，戰錘負責破甲與擊退。"}},

church_apprentice:{id:"church_apprentice",name:"騎士學徒",faction:"CHURCH",archetype:"MELEE",attributes:{str:11,agi:10,int:7,wil:10,vit:11,luk:8},combat:{move:4},statAdjustments:{hp:-6,atk:2,matk:5,def:3,mdef:6},passives:["CHURCH_BLESSED_BLADE"]},
church_heavy_knight:{id:"church_heavy_knight",visualId:"church_heavy_knight_default",name:"重裝騎士",faction:"CHURCH",archetype:"DEFENDER",attributes:{str:14,agi:7,int:7,wil:12,vit:15,luk:8},combat:{move:6},statAdjustments:{hp:21,atk:3,matk:1,def:16,mdef:0},passives:["CHURCH_OATH_GUARD"]},
church_templar:{id:"church_templar",name:"聖殿騎士",faction:"CHURCH",archetype:"DEFENDER",attributes:{str:16,agi:10,int:10,wil:16,vit:17,luk:9},combat:{move:4},statAdjustments:{hp:-5,atk:3,matk:8,def:4,mdef:0},passives:[]},
church_bishop:{id:"church_bishop",name:"主教",faction:"CHURCH",archetype:"HEALER",attributes:{str:7,agi:9,int:17,wil:18,vit:11,luk:12},combat:{move:4},statAdjustments:{hp:-1,atk:-2,matk:1,def:2,mdef:2}},
church_templar_hero:{id:"church_templar_hero",name:"艾莉西亞・羅恩菲爾",title:"女聖殿騎士",faction:"CHURCH",race:"ANCIENT_HUMAN",visualId:"church_templar_hero_default",archetype:"TEMPLAR_HERO",genetics:{grade:"3V"},attributes:{str:20,agi:16,int:14,wil:20,vit:20,luk:13},combat:{move:4},statAdjustments:{hp:14,atk:6,matk:11,def:10,mdef:-3},resourceRules:{mana:true,holyPower:{label:"聖能",max:3,initial:0,naturalRecovery:0}},passives:["FERVOR","VENGEANCE"],lore:{fullName:"Alicia Rohenfeld",relation:"伊莉絲・羅恩菲爾之姊",genetics:"3V",role:"亡國第一王女／前線守護型聖殿騎士",introduction:"逃亡途中，妹妹覺醒的力量讓艾莉西亞的雙手劍染上聖光。她總是先一步衝到陣前，替同伴擋下攻擊。", notes:"逃亡時妹妹覺醒，雙手劍自此維持常駐神聖附魔。擅長衝鋒建立戰線、援護友軍與固守陣地。"}},
church_saint:{id:"church_saint",visualId:"church_saint_default",name:"伊莉絲・羅恩菲爾",title:"聖女",faction:"CHURCH",race:"ANCIENT_HUMAN",archetype:"SAINT",genetics:{grade:"3V"},attributes:{str:9,agi:14,int:20,wil:20,vit:13,luk:20},combat:{move:4},statAdjustments:{hp:-1,atk:-7,matk:3,def:-1,mdef:9},resourceRules:{mana:true,faith:{label:"信仰",max:100,initial:50,naturalRecovery:0}},passives:["STIGMATA"],lore:{fullName:"Elise Rohenfeld",relation:"艾莉西亞・羅恩菲爾之妹",genetics:"3V",role:"亡國第二王女／聖女／神聖領域支援",introduction:"伊莉絲是亡國的第二王女，也是以祝禱守護同伴的聖女。她能治療傷勢、祛除異常，並以聖域保護戰線。", notes:"以聖裁、治療、淨化、祝福與聖域支援戰線。聖痕能令她的主要祝禱為目標留下恩寵，抵消下一次可防禦的負面狀態。"}},

vampire_swordsman:{id:"vampire_swordsman",name:"血族劍士",race:"VAMPIRE",faction:"VAMPIRE",visualId:"vampire_swordsman_default",archetype:"MELEE",attributes:{str:13,agi:12,int:6,wil:10,vit:11,luk:9},combat:{move:4},resourceRules:{mana:false},passives:["BLOOD_PACT","BLOOD_HUNT","BLOOD_THIRST"]},
vampire_assassin:{id:"vampire_assassin",name:"夜影刺客",race:"VAMPIRE",faction:"VAMPIRE",visualId:"vampire_assassin_default",archetype:"STEALTH_THIEF",attributes:{str:12,agi:16,int:6,wil:9,vit:9,luk:12},combat:{move:5},resourceRules:{mana:false},passives:["BLOOD_PACT","BLOOD_HUNT","BLOOD_THIRST","VAMPIRE_NIGHT_STEALTH"]},
vampire_gargoyle:{id:"vampire_gargoyle",name:"石像鬼",race:"STONE_CONSTRUCT",faction:"VAMPIRE",visualId:"vampire_gargoyle_default",archetype:"DEFENDER",attributes:{str:13,agi:9,int:7,wil:11,vit:16,luk:8},combat:{move:3},resourceRules:{mana:false},displacement:{weightClass:"HEAVY"},verticalMobility:{defaultMode:"GROUND",modes:["GROUND","FLYING"],canFly:true,flightAltitude:2,maxFlightAltitude:4},passives:["BLOOD_PACT","BLOOD_HUNT","GARGOYLE_STONE_BODY"]},
vampire_blood_mage:{id:"vampire_blood_mage",name:"血術師",race:"VAMPIRE",faction:"VAMPIRE",visualId:"vampire_blood_mage_default",archetype:"MAGE",attributes:{str:6,agi:10,int:16,wil:15,vit:10,luk:10},combat:{move:4},resourceRules:{mana:true},passives:["BLOOD_PACT","BLOOD_HUNT","BLOOD_THIRST"]},
seraphina:{id:"seraphina",name:"瑟拉菲娜",race:"ANCIENT_HUMAN",traits:["VAMPIRE"],faction:"VAMPIRE",visualId:"seraphina_default",archetype:"BLOOD_DUELIST_EVASION_TANK",genetics:{grade:"IMPERFECT_ANCIENT_HUMAN",restoredGrade:"5V",trigger:"BLOOD"},attributes:{str:18,agi:19,int:17,wil:16,vit:15,luk:14},combat:{move:5},statAdjustments:{hp:5,atk:6,matk:-1,def:1,mdef:0},modifiers:{evasion:20,crit:5,speed:10},resourceRules:{mana:true,blood:{label:"血能",max:100,initial:0,naturalRecovery:0}},passives:["PATIENT","NIGHT_VEIL"],lore:{genetics:"IMPERFECT_ANCIENT_HUMAN",role:"細劍閃避坦／血術決鬥者",introduction:"曾是遠古人類病患的瑟拉菲娜，如今用細劍和血術決鬥。她靠閃避周旋，累積血能施展更強的血術。", notes:"遠古人類病患。直接HP傷害的30%及流血DOT實際HP傷害的15%轉換血能；每次技能最多獲得35點，滿100點覺醒5V；攻擊、血盾及血液記憶共用血能。"}},

ancient_red_dragon:{id:"ancient_red_dragon",name:"遠古紅龍",visualId:"ancient_red_dragon_default",race:"DRAGON",faction:"MONSTER",archetype:"MELEE",footprint:{width:4,height:4},collision:{height:3},attributes:{str:23,agi:12,int:21,wil:18,vit:27,luk:10},combat:{move:3},statProfile:"BOSS",statMultipliers:{hp:2},statAdjustments:{def:12,mdef:8},controlImmunity:true,displacement:{weightClass:"HEAVY",anchored:true},verticalMobility:{defaultMode:"GROUND",modes:["GROUND","FLYING"],canFly:true,canWadeLava:true,flightAltitude:2,maxFlightAltitude:4},terrainTraits:["MOUNTAIN_WALK"],passives:["RED_DRAGON_FIRE_SCALES"]},
lava_stone_giant:{id:"lava_stone_giant",name:"熔岩石巨人",visualId:"lava_stone_giant_default",race:"ELEMENTAL",faction:"MONSTER",archetype:"DEFENDER",footprint:{width:2,height:2},collision:{height:2.5},attributes:{str:19,agi:8,int:11,wil:13,vit:19,luk:7},combat:{move:3},statProfile:"BOSS",statMultipliers:{hp:1.4},displacement:{weightClass:"HEAVY",anchored:true},terrainTraits:["MOUNTAIN_WALK"]},
ancient_treant:{id:"ancient_treant",name:"遠古樹人",visualId:"ancient_treant_default",race:"PLANT_MONSTER",faction:"MONSTER",archetype:"DEFENDER",footprint:{width:2,height:2},collision:{height:2},attributes:{str:18,agi:6,int:8,wil:15,vit:19,luk:8},combat:{move:2},statProfile:"BOSS",displacement:{weightClass:"HEAVY"},passives:["ANCIENT_BARK","ANCIENT_ROOTS"],terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"]},
water_lurker:{id:"water_lurker",name:"深潭巨章",visualId:"water_lurker_default",footprint:{width:2,height:2},collision:{height:1},race:"AQUATIC_MONSTER",faction:"MONSTER",archetype:"MELEE",attributes:{str:15,agi:10,int:8,wil:12,vit:17,luk:8},combat:{move:3},statAdjustments:{hp:0,atk:0,matk:0,def:0,mdef:0},statProfile:'BOSS',displacement:{weightClass:"HEAVY"},terrainTraits:["AQUATIC"],verticalMobility:{defaultMode:"SWIMMING",modes:["SWIMMING","DIVING"],surfaceImmersion:1,diveDepth:1.5,maxDiveDepth:4}},

sea_merfolk_spearman:{id:"sea_merfolk_spearman",name:"魚人槍兵",visualId:"sea_merfolk_spearman_default",race:"AQUATIC",faction:"SEA_WORLD",archetype:"MELEE",attributes:{str:12,agi:10,int:5,wil:9,vit:12,luk:7},combat:{move:4},terrainTraits:["AQUATIC","AMPHIBIOUS","DIVING"],movementProfile:{waterCost:2/3,minimumLiquidDepth:.25},verticalMobility:{modes:["SWIMMING","DIVING"],canDive:true,surfaceImmersion:.7,diveDepth:1.5,maxDiveDepth:4},resourceRules:{mana:false},passives:["ABYSSAL_NIGHT_VISION"],lore:{role:"兩棲前線槍兵",introduction:"魚人槍兵能在陸地迎戰，也能潛入水中迂迴敵人。", notes:"可在陸地作戰，深入水中迂迴敵人。"}},
sea_crab_guard:{id:"sea_crab_guard",name:"深海蟹衛",visualId:"sea_crab_guard_default",race:"AQUATIC",faction:"SEA_WORLD",archetype:"DEFENDER",attributes:{str:13,agi:7,int:5,wil:10,vit:15,luk:7},combat:{move:4},terrainTraits:["AQUATIC","AMPHIBIOUS"],movementProfile:{waterCost:4/5,minimumLiquidDepth:.25},displacement:{weightClass:"HEAVY"},resourceRules:{mana:false},passives:["SEA_SHELL_ARMOR","GUARD_ALLY"],lore:{role:"重甲蟹族衛士",introduction:"深海蟹衛用堅硬的甲殼與巨螯守住岸邊，掩護身旁的同伴。", notes:"以堅硬甲殼與巨螯守住岸邊，為相鄰友軍援護。"}},
sea_siren:{id:"sea_siren",name:"海妖",visualId:"sea_siren_default",race:"AQUATIC",faction:"SEA_WORLD",archetype:"HEALER",attributes:{str:7,agi:9,int:17,wil:18,vit:11,luk:12},combat:{move:4},terrainTraits:["AQUATIC","AMPHIBIOUS"],movementProfile:{waterCost:2/3,minimumLiquidDepth:.25},resourceRules:{mana:true},passives:[],lore:{role:"歌聲支援／精神干擾",introduction:"海妖用歌聲支援同伴，也能迷惑敵人，讓對方向她靠近。", notes:"以潮音支援友軍，迷惑敵人使其接近自己。"}},
sea_tide_mage:{id:"sea_tide_mage",name:"潮汐術士",visualId:"sea_tide_mage_default",race:"AQUATIC",faction:"SEA_WORLD",archetype:"MAGE",attributes:{str:5,agi:8,int:14,wil:12,vit:8,luk:9},combat:{move:4},terrainTraits:["AQUATIC","AMPHIBIOUS"],movementProfile:{waterCost:2/3,minimumLiquidDepth:.25},resourceRules:{mana:true},passives:[],lore:{role:"水域創造／控場",introduction:"潮汐術士能讓陸地積水，再以漩渦阻擋敵人的進路。", notes:"把陸地化為積水，再借水域漩渦阻礙敵軍。"}},
nereia:{id:"nereia",name:"涅瑞雅",title:"深海女王",race:"AQUATIC",faction:"SEA_WORLD",visualId:"nereia_default",archetype:"AQUATIC_DEFENDER",genetics:{grade:"4V"},resourceRules:{mana:true,humidity:{label:"濕度",max:100,initial:100,naturalRecovery:0,magicDefenseMaxBonus:.30,waterManaDiscountMax:.30}},attributes:{str:20,agi:14,int:20,wil:20,vit:20,luk:12},combat:{move:4},statAdjustments:{hp:-6,atk:-2,matk:1,def:-12,mdef:1},terrainTraits:["AQUATIC","AMPHIBIOUS","DIVING"],movementProfile:{waterCost:2/3,minimumLiquidDepth:.25},verticalMobility:{modes:["SWIMMING","DIVING"],canDive:true,surfaceImmersion:.7,diveDepth:1.5,maxDiveDepth:6},passives:["DEEP_SEA_PHYSIQUE","SEA_SOVEREIGN","ABYSSAL_NIGHT_VISION"],lore:{genetics:"4V",role:"海世界女王／水域坦克",introduction:"深海女王涅瑞雅能承受深海水壓，在水裡遠比在陸地靈活。", notes:"STR、INT、WIL、VIT 為 V。能承受深海水壓，在水域擁有遠高於陸地的機動力。"}},
cat_thief_hero:{id:"cat_thief_hero",name:"米菈",title:"貓女盜賊",race:"CATKIN",faction:"WANDERERS",visualId:"cat_thief_default",archetype:"STEALTH_THIEF",genetics:{grade:"3V"},attributes:{str:20,agi:20,int:9,wil:11,vit:12,luk:20},combat:{move:6},statAdjustments:{hp:-5,atk:-6,matk:1,def:-1,mdef:0},modifiers:{evasion:15,crit:5},resourceRules:{mana:true,ferality:{}},passives:["FELINE_BODY","CAT_OPENING_STEALTH","FELINE_NIGHT_VISION","CAT_FERALITY"],lore:{genetics:"3V",role:"高速潛行盜賊",introduction:"貓女盜賊米菈擅長借煙霧接近敵人，從背後出手後迅速脫身。", notes:"STR、AGI、LUK 為 V。擅長背刺、奪取敵方財物、煙霧掩護、毒投擲與高低差機動。"}},
angel_penitent:{id:"angel_penitent",name:"折翼贖罪者",race:"ANGEL",faction:"ANGEL",visualId:"angel_penitent_default",archetype:"DEFENDER",attributes:{str:15,agi:8,int:6,wil:14,vit:16,luk:8},combat:{move:4},displacement:{weightClass:"HEAVY"},resourceRules:{mana:false,redemption:{}},passives:["ANGEL_ATONEMENT"],forms:{default:"PENITENT",available:["PENITENT","REDEEMED"],PENITENT:{name:"折翼",visualId:"angel_penitent_default",skillIds:["angel_penitent_slash","angel_redemption"],passives:["ANGEL_ATONEMENT"],terrainTraits:[]},REDEEMED:{name:"赦免",visualId:"angel_penitent_redeemed",skillIds:["angel_penitent_slash"],passives:[],terrainTraits:["FLYING"],requiresResource:{key:"redemption",minimum:3},allowedFrom:["PENITENT"],startMode:"FLYING",verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:1,maxFlightAltitude:1}}},lore:{role:"放逐的地面護衛",introduction:"因違戒拯救凡人而被折翼放逐。她在地面為同伴承受攻擊，以代償換取重新展翼的資格。"}},
angel_judicator:{id:"angel_judicator",name:"天槍裁決者",race:"ANGEL",faction:"ANGEL",visualId:"angel_judicator_default",archetype:"MELEE",attributes:{str:15,agi:14,int:7,wil:12,vit:12,luk:9},combat:{move:5},resourceRules:{mana:false},terrainTraits:["FLYING"],verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:2,maxFlightAltitude:3},displacement:{weightClass:"MEDIUM"},lore:{role:"天界裁決／空域牽制",introduction:"持儀式長槍追捕越過天界禁令的有翼者，迫使敵人降低飛行高度。"}},
angel_sentinel:{id:"angel_sentinel",name:"巡天弓衛",race:"ANGEL",faction:"ANGEL",visualId:"angel_sentinel_default",archetype:"RANGED",attributes:{str:12,agi:16,int:7,wil:10,vit:9,luk:10},combat:{move:5},resourceRules:{mana:false},passives:["ANGEL_SKY_WATCH"],terrainTraits:["FLYING"],verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:2,maxFlightAltitude:3,visionRangePerAltitude:1},displacement:{weightClass:"LIGHT"},lore:{role:"高空監視／遠程火力",introduction:"天界邊境的見證者，從雲端觀察凡間戰亂。當必須出手時，她的長弓為同伴指出敵軍位置。"}},
angel_soulkeeper:{id:"angel_soulkeeper",name:"引魂使者",race:"ANGEL",faction:"ANGEL",visualId:"angel_soulkeeper_default",archetype:"MAGE",attributes:{str:8,agi:12,int:13,wil:15,vit:9,luk:10},combat:{move:5},resourceRules:{mana:true},terrainTraits:["FLYING"],verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:1,maxFlightAltitude:2},displacement:{weightClass:"LIGHT"},transport:{capacityClass:"MEDIUM"},lore:{role:"傷員撤離／靈魂接引",introduction:"她們遵命接引生命，卻也不願放棄尚可挽救的傷者。她以自己的羽翼將瀕危同伴帶離危險。"}},
angel_archer_hero:{id:"angel_archer_hero",name:"艾蕾希雅",race:"ANGEL",faction:"ANGEL",visualId:"angel_archer_default",archetype:"FLYING_ARCHER_SUPPORT",genetics:{grade:"4V"},attributes:{str:20,agi:20,int:16,wil:20,vit:14,luk:20},combat:{move:5},statAdjustments:{hp:21,atk:-4,matk:10,def:2,mdef:5},terrainTraits:["FLYING"],verticalMobility:{defaultMode:"FLYING",modes:["FLYING"],canFly:true,flightAltitude:2,maxFlightAltitude:4},displacement:{weightClass:"MEDIUM"},transport:{capacityClass:"MEDIUM"},lore:{genetics:"4V",role:"空中長射程／神聖支援",introduction:"艾蕾希雅從空中提供遠程火力與神聖支援，也能把輕裝同伴帶過地面障礙。", notes:"STR、AGI、WIL、LUK 為 V。可主動降落、搬運輕型友軍，或將較輕敵人升空摔落。"}},

velsa:{id:"velsa",name:"薇爾莎・奈赫爾",race:"DEMON",traits:["HIGH_DIMENSION_CORRUPTED"],faction:"DEMON",visualId:"velsa_default",archetype:"DIMENSION_MAGE",genetics:{grade:"4V",origin:"ANCIENT_PERFECT_HUMAN"},attributes:{str:10,agi:20,int:20,wil:20,vit:20,luk:8},combat:{move:4},statAdjustments:{hp:-9,atk:-9,matk:5,def:-9,mdef:5},resourceRules:{mana:true,sanity:{label:"Sanity",max:100,initial:100,naturalRecovery:0,costMode:"DRAIN",allowOverdraft:true,magicScaling:{maxBonus:.5}}},passives:["INCOMPLETE_HIGH_DIMENSION_CORRUPTION","COGNITIVE_BACKLASH"],lore:{genetics:"4V",role:"高維污染法師／空間術式",introduction:"薇爾莎在高維污染中保住了自己的意識。她能扭曲空間，但越接近失控，魔法也越危險。", notes:"遠古高科技完美人類在探索中接觸高維存在，污染先侵入伺服器、AI與腦機網路，再如病毒般改寫使用者的認知與肉體。多數受污染者逐漸失去三維人類的自我；薇爾莎卻因污染不完整而保留人格與溝通能力。Sanity 越低，她越接近完整魔族狀態，魔法也越強。"}},

imperial_spearman_test:null,imperial_hammer_test:null,imperial_mage_test:null
};
CHARACTERS.imperial_spearman_test=CHARACTERS.imperial_spearman;
CHARACTERS.imperial_hammer_test=CHARACTERS.imperial_hammer;
CHARACTERS.imperial_mage_test=CHARACTERS.imperial_mage;

// Base combat is derived once from the shared six-attribute + class template.
// Calibration offsets are fixed differences from the pre-migration main roster,
// not a second attack/defense formula. New characters need no offsets.
// Biological race and deck affiliation are independent. Race traits are inherited
// once by the base character and eligible forms, not copied into each roster entry.
const RACE_PASSIVES=Object.freeze({
  ELF:Object.freeze({ground:Object.freeze(["ELF_FOREST_AMBUSH"]),bow:Object.freeze(["ELF_HIGH_POINT"])}),
  AQUATIC:Object.freeze({always:Object.freeze(["SEA_WATER_AMBUSH"]),amphibious:Object.freeze(["SEA_AMPHIBIOUS"])})
});
// An aquatic race is not automatically a Sea World card. Deployment privileges
// belong to the faction; ordinary water adaptation belongs to the species.
const FACTION_PASSIVES=Object.freeze({
  SEA_WORLD:Object.freeze({requiredRace:"AQUATIC",ids:Object.freeze(["SEA_DEEP_MUSTER"])})
});
function inheritedPassives(character,profile=character,{bow=false}={}){
  const race=RACE_PASSIVES[character?.race], faction=FACTION_PASSIVES[character?.faction];
  const ids=[...(profile?.passives||[]),...(race?.always||[])];
  if(!profile?.movementMode||profile.movementMode==="GROUND"){
    ids.push(...(race?.ground||[]));
    if(bow)ids.push(...(race?.bow||[]));
  }
  if(profile?.terrainTraits?.includes("AMPHIBIOUS"))ids.push(...(race?.amphibious||[]));
  if(faction&&character.race===faction.requiredRace)ids.push(...faction.ids);
  return [...new Set(ids)];
}
// Cards are the existing authority for deck affiliation. Only fill an absent
// character faction when all formal cards for its character agree; never infer race.
const cardFactions=new Map();
for(const card of Object.values(CARDS)){
  if(card?.type!=="CHARACTER"||!card.characterId||!card.faction)continue;
  const id=CHARACTERS[card.characterId]?.id||card.characterId;
  if(!cardFactions.has(id))cardFactions.set(id,new Set());
  cardFactions.get(id).add(card.faction);
}
const initializedCharacters=new WeakSet();
for(const character of Object.values(CHARACTERS)){
  if(!character?.attributes||!character?.combat||initializedCharacters.has(character))continue;
  initializedCharacters.add(character);
  const affiliations=cardFactions.get(character.id);
  if(!character.faction&&affiliations?.size===1)character.faction=[...affiliations][0];
  character.passives=inheritedPassives(character);
  for(const id of character.forms?.available||[]){
    const form=character.forms[id];
    if(form)form.passives=inheritedPassives(character,form);
  }
  character.combat=BattleEngine.deriveCombatFromAttributes(
    character.combat,character.attributes,character.attributes,character);
}

export const CharacterDatabase=(()=>{
  function get(id){return CHARACTERS[id]||null}
  function list(ids=[]){return(ids||[]).map(get).filter(Boolean)}
  return Object.freeze({get,list,inheritedPassives});
})();

globalThis.CHARACTERS=CHARACTERS;
globalThis.CharacterDatabase=CharacterDatabase;
