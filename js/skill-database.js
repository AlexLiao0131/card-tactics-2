import {attackWeaponFor,naturalAttackProfile} from './equipment-database.js';
import {RESOURCE_PROFILES} from './resource-profile-database.js';
export const SEVER_MARK=Object.freeze({type:"BUFF",id:"DARK_ELF_SEVER_MARK",name:"暗紋",
  classification:"NEGATIVE",visionBonus:-2,untilTeamEnd:true});
const FELINE_MOBILITY=Object.freeze({movementRules:{maxClimb:2},terrainTraits:["UNRESTRICTED_DESCENT"],fallRules:{safeDrop:2,damageMultiplier:0}});
const BLEEDING_STATUS=Object.freeze({type:"DAMAGE_OVER_TIME",id:"BLEEDING",name:"流血",classification:"NEGATIVE",amount:12,duration:3,chance:100});
const POISON_THROW_TOTAL_DAMAGE=18; // Existing poison knife bonus, distributed over its newly specified 3 ticks.
const POISON_THROW_DURATION=3;
export const POISON_STATUS=Object.freeze({type:"DAMAGE_OVER_TIME",id:"POISON",name:"中毒",classification:"NEGATIVE",duration:POISON_THROW_DURATION,amount:POISON_THROW_TOTAL_DAMAGE/POISON_THROW_DURATION,chance:100});
// Only Merlian adds a DEF penalty; keep the canonical POISON ID to prevent stacking.
export const ALCHEMY_POISON_STATUS=Object.freeze({...POISON_STATUS,modifiers:Object.freeze({def:-12})});
export const SKILLS={
  beast_centaur_shot:{id:"beast_centaur_shot",name:"人馬騎射",description:"以戰弓射擊距離2至4格敵軍。",category:"ATTACK",weapon:"bow",power:1,manaCost:0,range:{min:2,max:4},attackType:"SHOT",attackClass:"RANGED",element:"NONE",target:"ENEMY",support:false},
  beast_centaur_cleave:{id:"beast_centaur_cleave",name:"大斧斬擊",description:"以雙手大斧斬擊鄰接敵軍。",category:"ATTACK",weapon:"axe",power:1.1,manaCost:0,range:{min:1,max:1},attackType:"SLASH",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false},
  beast_centaur_charge:{id:"beast_centaur_charge",name:"奔蹄衝鋒",description:"由未移動的人馬單獨朝面向直線衝鋒；地形與助跑影響踐踏威力，耗盡行動，不能集體合擊。",category:"SPECIAL",power:0,range:{min:1,max:8},target:"TILE",targetType:"AOE",radius:0,support:false,requiresVision:false,requirements:{notMoved:true},utilityAction:{type:"FORMATION_CHARGE"}},
  beast_fox_javelin:{id:"beast_fox_javelin",name:"絆足投槍",description:"投槍刺擊距離2至3格敵軍；命中且造成生命傷害時，使其下個完整回合移動力降低1，不疊加。",category:"ATTACK",weapon:"spear",power:1,manaCost:0,range:{min:2,max:3},attackType:"PIERCE",attackClass:"RANGED",element:"NONE",target:"ENEMY",support:false,statusEffects:[{type:"BUFF",id:"FOX_JAVELIN_SLOW",name:"絆足",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",modifiers:{move:-1}}]},
  lion_fist:{id:"lion_fist",presentationDurationMs:720,name:"重拳",description:"拳擊中甲及重甲為115%，依重量及地形擊飛最多兩格。",category:"ATTACK",weapon:"fist",power:1,range:{min:1,max:1},attackType:"STRIKE",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:2,lift:1}]},
  lion_claw:{id:"lion_claw",presentationDurationMs:680,name:"裂爪",description:"利爪造成生命傷害後施加流血。",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"SLASH",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  lion_bite:{id:"lion_bite",presentationDurationMs:720,name:"撕咬",description:"獠牙造成生命傷害後施加流血。",category:"ATTACK",weapon:"bite",power:1,range:{min:1,max:1},attackType:"PIERCE",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  lion_command:{id:"lion_command",presentationDurationMs:920,name:"獅王號令",description:"自身兩格內的友方獸族物攻提高15%、速度提高10，持續兩回合。",category:"MAGIC",soundMagic:true,power:0,manaCost:24,range:{min:0,max:0},target:"TILE",targetType:"AOE",radius:2,support:false,
    relationEffects:[{relation:"ALLY",targetFilter:{faction:"BEAST"},type:"BUFF",id:"PRIDE_COMMAND",name:"獅王號令",classification:"POSITIVE",duration:2,modifiers:{combatStatMultipliers:{atk:1.15},speed:10}}]},
  lion_roar:{id:"lion_roar",presentationDurationMs:920,name:"震天獅吼",description:"自身兩格內的敵軍物攻降低15%、速度降低10，持續兩回合。",category:"MAGIC",soundMagic:true,power:0,manaCost:28,range:{min:0,max:0},target:"TILE",targetType:"AOE",radius:2,support:false,
    relationEffects:[{relation:"ENEMY",type:"BUFF",id:"THUNDER_ROAR",name:"震天獅吼",classification:"NEGATIVE",duration:2,modifiers:{combatStatMultipliers:{atk:.85},speed:-10}}]},
  beast_boar_tusk:{id:"beast_boar_tusk",name:"獠牙猛撞",description:"以獠牙撞擊敵人，依目標體重擊退最多兩格。",category:"ATTACK",weapon:"tusk",power:1,manaCost:0,range:{min:1,max:1},attackType:"STRIKE",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:2}]},
  beast_cat_stab:{id:"beast_cat_stab",name:"短刃突刺",description:"持短刃近身刺擊。",category:"ATTACK",weapon:"dagger",power:1,manaCost:0,range:{min:1,max:1},attackType:"PIERCE",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false},
  beast_wolf_claw:{id:"beast_wolf_claw",name:"撕裂爪擊",description:"爪擊敵人，命中並造成生命傷害時施加流血。",category:"ATTACK",weapon:"claw",power:1,manaCost:0,range:{min:1,max:1},attackType:"SLASH",attackClass:"MELEE",element:"NONE",target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  beast_moon_prayer:{id:"beast_moon_prayer",name:"祈月",description:"夜晚使月相向滿月推進一階。每個自然夜晚全場限一次；不重置月相週期。",category:"MAGIC",power:0,manaCost:24,range:{min:0,max:0},target:"SELF",support:false,moonPrayer:true,effects:[]},
  lava_giant_quake:{id:"lava_giant_quake",name:"熔岩震地",category:"ATTACK",weapon:"branch",power:.75,range:{min:0,max:0},attackType:"STRIKE",element:"NONE",ignoreVision:true,target:"TILE",targetType:"AOE",radius:2,areaOrigin:"FOOTPRINT",areaDamage:{mode:"PHYSICAL_IMPACT",relation:"ENEMY",hitRule:"AREA_CONTACT",groundOnly:true},description:"標記身旁地面一回合，下一回合震擊仍在區內、接地的敵人。"},
  lava_giant_smash:{id:"lava_giant_smash",name:"雙拳重砸",category:"ATTACK",weapon:"branch",power:1.04,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,description:"近身用雙拳重砸；與先預警、波及周身的震地不同。"},
  lava_giant_toss:{id:"lava_giant_toss",name:"抓握拋擲",category:"ATTACK",weapon:"branch",power:.56,range:{min:1,max:2},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:3,lift:2,force:{minHorizontal:2},resistAxes:{horizontal:true,vertical:true}}],description:"隨機抓起可及的角色向外拋，墜地、撞牆和熔岩依實際落點判定。"},
  lava_giant_rock_smash:{id:"lava_giant_rock_smash",name:"持岩猛砸",category:"ATTACK",weapon:"branch",power:1.18,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,carriedObjectType:"BOULDER",carriedObjectImpact:"SMASH",carriedObjectFragments:{radius:1,damage:24},postEffects:[{type:"KNOCKBACK",distance:1}],description:"用手中的岩石近身重砸並碎裂；擊退目標，碎片也波及旁邊的人。"},
  lava_giant_rock:{id:"lava_giant_rock",presentationContactProgress:.9,name:"碎岩投擲",category:"ATTACK",weapon:"branch",power:.90,range:{min:1,max:6},attackType:"STRIKE",attackClass:"RANGED",trajectory:"ARC",element:"NONE",target:"ENEMY",support:false,carriedObjectType:"BOULDER",carriedObjectFragments:{radius:1,damage:24},description:"投出手中真正撿起的岩石；撞擊點周遭一格的其他敵人會受碎片傷害。"},
  treant_pickup:{id:"treant_pickup",name:"拾取巨石",category:"SPECIAL",power:0,manaCost:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"PICKUP_ENV_OBJECT",objectType:"BOULDER",consumeTurn:true},description:"拾起占格相鄰且高差可及的一顆實體巨石，消耗本次行動；已持有巨石時不可使用。"},
  red_dragon_breath:{id:"red_dragon_breath",name:"熔火吐息",category:"ATTACK",weapon:"natural",power:1.10,range:{min:1,max:5},attackType:"MAGIC",element:"FIRE",target:"TILE",targetType:"AOE",radius:2,areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT",fan:{length:5},edgeOrigin:true},description:"預警後向標記方向吐出扇形火焰，最遠波及五格。"},
  red_dragon_aerial_breath:{id:"red_dragon_aerial_breath",name:"高空龍焰",category:"ATTACK",weapon:"natural",power:1.15,range:{min:0,max:8},attackType:"MAGIC",element:"FIRE",ignoreVision:true,trajectory:"ARC",target:"TILE",targetType:"AOE",radius:2,areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT",groundOnly:true},description:"盤旋時隨機預警一片地面，下回合只向該區吐焰。"},
  red_dragon_roar:{id:"red_dragon_roar",name:"狂暴龍吼",category:"SPECIAL",weapon:"natural",power:0,range:{min:0,max:0},attackType:"MAGIC",ignoreVision:true,target:"TILE",targetType:"AOE",radius:2,areaOrigin:"FOOTPRINT",
    relationEffects:[{relation:"ENEMY",type:"BUFF",id:"FEAR",name:"恐懼",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",control:{type:"FEAR"},modifiers:{accuracy:-20,move:-2}}],description:"預警後怒吼；使範圍內敵人恐懼一回合，移動 −2、命中 −20，無法支援。"},
  red_dragon_wing:{id:"red_dragon_wing",name:"龍翼震擊",category:"ATTACK",weapon:"natural",power:.80,range:{min:1,max:3},attackType:"STRIKE",element:"NONE",target:"TILE",targetType:"AOE",radius:1,verticalReach:3,areaDamage:{mode:"PHYSICAL_IMPACT",relation:"ENEMY",hitRule:"AREA_CONTACT",applyPostEffects:true},postEffects:[{type:"KNOCKBACK",distance:2,force:{minHorizontal:1},resistAxes:{horizontal:true,vertical:true}}],description:"雙翼震擊造成傷害，將仍在標記區的敵人向外擊退最多兩格。"},
  red_dragon_tail:{id:"red_dragon_tail",name:"龍尾橫掃",category:"ATTACK",weapon:"natural",power:.70,range:{min:1,max:1},attackType:"SLASH",element:"NONE",target:"TILE",targetType:"AOE",radius:1,areaDamage:{mode:"PHYSICAL_SWEEP",relation:"ENEMY",hitRule:"AREA_CONTACT",footprint:"OPPOSING_EDGES",edgeOrigin:true},description:"轉身前標示前後兩道掃擊線，龍首側與尾側皆會受擊。"},
  red_dragon_claw:{id:"red_dragon_claw",name:"龍爪重抓",category:"ATTACK",weapon:"natural",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,description:"以龍爪抓擊近身目標。"},
  treant_smash:{id:"treant_smash",name:"巨木重擊",category:"ATTACK",weapon:"branch",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:1}],description:"揮動巨木手臂重擊敵人並擊退一格。"},
  treant_boulder_throw:{id:"treant_boulder_throw",presentationContactProgress:.9,name:"巨石投擲",category:"ATTACK",weapon:"branch",power:1.25,range:{min:2,max:5},attackType:"STRIKE",attackClass:"RANGED",trajectory:"ARC",element:"NONE",target:"ENEMY",support:false,carriedObjectType:"BOULDER",postEffects:[{type:"KNOCKBACK",distance:1}],description:"投擲已拾取的實體巨石，造成鈍擊傷害並擊退一格；巨石落地碎裂。"},
  treant_root_snare:{id:"treant_root_snare",name:"根鬚纏繞",category:"ATTACK",weapon:"branch",power:.60,range:{min:1,max:2},attackType:"STRIKE",element:"NATURE",target:"ENEMY",support:false,statusEffects:[{type:"BUFF",id:"TREANT_ROOT_SNARE",name:"根鬚纏繞",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",movementRules:{immobilized:true},chance:100}],description:"以根鬚纏住敵人，命中造成傷害時限制移動一回合。"},
  demon_ember_bolt:{"id":"demon_ember_bolt","name":"火彈","description":"發射火彈，命中並造成傷害時使目標燃燒，每回合8點傷害，持續2回合。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"FIRE","target":"ENEMY","targetType":"SINGLE","range":{"min":2,"max":3},"support":false,"power":0.85,"manaCost":10,"statusEffects":[{"type":"BURN","id":"BURN","amount":8,"duration":2,"chance":100}]},
  demon_imp_hex:{"id":"demon_imp_hex","name":"小惡魔詛咒","description":"詛咒敵人，使其物防與魔防降低6，持續2回合。","category":"MAGIC","power":0,"manaCost":10,"range":{"min":1,"max":3},"target":"ENEMY","targetType":"SINGLE","support":false,"effects":[{"type":"BUFF","id":"CURSE_IMP_HEX","name":"小惡魔詛咒","classification":"NEGATIVE","duration":2,"durationClock":"FULL_FUTURE_ROUNDS","tags":["CURSE"],"modifiers":{"mdef":-6,"def":-6}}]},
  demon_axe_strike:{"id":"demon_axe_strike","name":"戰斧劈斬","description":"以戰斧斬擊敵人。","category":"ATTACK","weapon":"axe","attackType":"SLASH","element":"INHERIT","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":1},"support":false,"power":1,"manaCost":0,"attackClass":"MELEE"},
  demon_hound_bite:{"id":"demon_hound_bite","name":"撕咬","description":"咬傷敵人，命中並造成傷害時使其流血。","category":"ATTACK","weapon":"bite","attackType":"PIERCE","element":"INHERIT","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":1},"support":false,"power":1,"manaCost":0,"attackClass":"MELEE","statusEffects":[{...BLEEDING_STATUS}]},
  demon_dark_bolt:{"id":"demon_dark_bolt","name":"暗影彈","description":"發射暗屬性魔法彈攻擊敵人。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"DARK","target":"ENEMY","targetType":"SINGLE","range":{"min":2,"max":4},"support":false,"power":0.9,"manaCost":10},
  demon_seduction:{"id":"demon_seduction","name":"魅惑","description":"迷惑敵人，使其追逐並優先攻擊魅魔，持續2回合；可被淨化，施術者離場即解除。","category":"MAGIC","power":0,"manaCost":18,"range":{"min":1,"max":3},"target":"ENEMY","targetType":"SINGLE","support":false,"effects":[{"type":"BUFF","id":"DEMON_SEDUCTION","name":"魅惑","classification":"NEGATIVE","duration":2,"durationClock":"FULL_FUTURE_ROUNDS","control":{"type":"PURSUIT_SOURCE"}}]},
  demon_enfeeble:{"id":"demon_enfeeble","name":"衰弱之語","description":"詛咒敵人，使其直接傷害降低20%，持續2回合。","category":"MAGIC","power":0,"manaCost":14,"range":{"min":1,"max":3},"target":"ENEMY","targetType":"SINGLE","support":false,"effects":[{"type":"BUFF","id":"CURSE_DEMON_ENFEEBLE","name":"衰弱之語","classification":"NEGATIVE","duration":2,"durationClock":"FULL_FUTURE_ROUNDS","tags":["CURSE"],"modifiers":{"damageDealtMultiplier":0.8}}]},
  viola_soul_drain:{"id":"viola_soul_drain","name":"靈魂吸取","description":"吸取敵人的生命，回復等量生命並獲得靈魂石。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"DARK","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":4},"support":false,"power":1,"manaCost":18,"damageRecovery":{"healRatio":1,"resource":"soulStone","amount":1}},
  viola_hellfire:{"id":"viola_hellfire","name":"地獄火","description":"以地獄火灼燒敵人。火焰不會被雨水或浸水熄滅，但可被淨化。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"DARK","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":4},"support":false,"power":1.05,"manaCost":0,"resourceCosts":{"soulStone":1},"statusEffects":[{"type":"DAMAGE_OVER_TIME","id":"HELLFIRE_BURN","name":"地獄火","classification":"NEGATIVE","amount":12,"duration":3,"chance":100,"waterproof":true}]},
  viola_firestorm:{"id":"viola_firestorm","name":"火風暴","description":"在指定區域降下火雨，傷害敵軍並點燃地形。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"FIRE","target":"TILE","targetType":"AOE","range":{"min":1,"max":4},"support":false,"power":0.65,"manaCost":0,"resourceCosts":{"soulStone":2},"radius":2,"persistentArea":{"duration":3,"relation":"ENEMY","environmentForces":["FIRE"]}},
  viola_soul_harvest:{"id":"viola_soul_harvest","name":"靈魂收割","description":"收割周圍受詛咒的敵人，造成暗屬性魔法傷害，不解除詛咒。","category":"MAGIC","weapon":"staff","attackType":"MAGIC","element":"DARK","target":"TILE","targetType":"AOE","range":{"min":0,"max":0},"support":false,"power":1.75,"manaCost":0,"resourceCosts":{"soulStone":3},"radius":3,"areaDamage":{"mode":"MAGIC_POWER","relation":"ENEMY","hitRule":"AREA_CONTACT","requiredEffectTag":"CURSE"}},
  viola_weakness_curse:{"id":"viola_weakness_curse","name":"衰弱詛咒","description":"詛咒敵人，降低其防禦。重複施放刷新時間。","category":"MAGIC","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":4},"support":false,"power":0,"manaCost":16,"effects":[{"type":"BUFF","id":"CURSE_WEAKNESS","name":"衰弱詛咒","classification":"NEGATIVE","duration":3,"durationClock":"FULL_FUTURE_ROUNDS","tags":["CURSE"],"modifiers":{"mdef":-12,"def":-12}}]},
  viola_blood_curse:{"id":"viola_blood_curse","name":"鮮血詛咒","description":"詛咒敵人，降低其生命上限；詛咒解除時不回復生命。重複施放刷新時間。","category":"MAGIC","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":4},"support":false,"power":0,"manaCost":16,"effects":[{"type":"BUFF","id":"CURSE_BLOOD","name":"鮮血詛咒","classification":"NEGATIVE","duration":3,"durationClock":"FULL_FUTURE_ROUNDS","tags":["CURSE"],"modifiers":{"maxHpMultiplier":0.75}}]},
  viola_slow_curse:{"id":"viola_slow_curse","name":"遲滯詛咒","description":"詛咒敵人，降低其移動力。重複施放刷新時間。","category":"MAGIC","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":4},"support":false,"power":0,"manaCost":16,"effects":[{"type":"BUFF","id":"CURSE_SLOW","name":"遲滯詛咒","classification":"NEGATIVE","duration":3,"durationClock":"FULL_FUTURE_ROUNDS","tags":["CURSE"],"modifiers":{"move":-2}}]},
  felguard_cleave:{"id":"felguard_cleave","name":"順劈斬","description":"以巨斧橫掃正前方三格的敵人。","category":"ATTACK","weapon":"axe","attackType":"SLASH","element":"NONE","target":"TILE","targetType":"AOE","range":{"min":1,"max":1},"power":1,"manaCost":0,"support":false,"radius":1,"areaDamage":{"mode":"PHYSICAL_SWEEP","relation":"ENEMY","hitRule":"STANDARD","footprint":"FRONT_3"}},
  felguard_armor_break:{"id":"felguard_armor_break","name":"破甲","description":"重擊敵人，命中並造成傷害時破甲。","category":"ATTACK","weapon":"axe","attackType":"SLASH","element":"NONE","target":"ENEMY","targetType":"SINGLE","range":{"min":1,"max":1},"power":1.15,"manaCost":0,"support":false,"statusEffects":[{"type":"DEF_DOWN","id":"FELGUARD_ARMOR_BREAK","value":20,"duration":3}]},
  safiya_sword_attack:{id:"safiya_sword_attack",name:"輕劍斬",category:"ATTACK",weapon:"sword",
    power:1,range:{min:1,max:1},target:"ENEMY",targetType:"SINGLE",attackType:"SLASH",element:"INHERIT",support:false,
    description:"以輕劍斬擊敵人。"},
  safiya_sword_dance:{id:"safiya_sword_dance",name:"劍舞",category:"ATTACK",weapon:"sword",
    power:.65,manaCost:0,range:{min:1,max:1},target:"ENEMY",targetType:"SINGLE",
    attackType:"SLASH",attackClass:"MELEE",element:"INHERIT",support:false,animationState:"ATTACK",danceSequence:true,
    description:"斬擊舞伴；若敵人不能反擊或反擊落空，追加兩次斬擊並換位。從同一舞伴背後再次施放時，改為一次必中斬擊並嘗試移至正面。"},
  safiya_enchantment_dance:{id:"safiya_enchantment_dance",name:"惑心之舞",category:"MAGIC",manaCost:22,
    range:{min:1,max:4},target:"ENEMY",targetType:"SINGLE",support:false,soundMagic:false,
    effects:[{type:"BUFF",id:"DANCE_BEGUILED",name:"惑心・失控",classification:"NEGATIVE",duration:3,
      durationClock:"FULL_FUTURE_ROUNDS",control:{type:"PURSUIT_SOURCE"}}],
    description:"迷惑敵人，使其追逐並優先攻擊薩菲雅。可被淨化，施術者離場即解除。"},
  safiya_inspiring_dance:{id:"safiya_inspiring_dance",name:"振奮之舞",category:"MAGIC",manaCost:24,
    target:"SELF",targetType:"SINGLE",range:{min:0,max:0},support:false,
    danceAura:{kind:"INSPIRE",radiusResource:"reputation",
      effect:{type:"BUFF",id:"SAFIYA_INSPIRED",name:"振奮之舞",classification:"POSITIVE",
        duration:2,durationClock:"FULL_FUTURE_ROUNDS",modifiers:{damageDealtMultiplier:1.15,move:2}}},
    description:"鼓舞周圍友軍，聲望越高，影響範圍越大。"},
  safiya_purifying_dance:{id:"safiya_purifying_dance",name:"淨心之舞",category:"MAGIC",manaCost:20,
    target:"SELF",targetType:"SINGLE",range:{min:0,max:0},support:false,
    danceAura:{kind:"PURIFY",radiusResource:"reputation",
      effect:{type:"DISPEL",classification:"NEGATIVE"}},
    description:"解除周圍友軍的負面狀態。聲望越高，影響範圍越大。"},
  safiya_dance_of_death:{id:"safiya_dance_of_death",name:"死亡之舞",category:"MAGIC",weapon:"sword",animationState:"ATTACK",
    power:1,manaCost:28,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",support:false,
    deathDance:{radiusResource:"reputation",targetOrder:"LOWEST_CURRENT_HP",continueOn:"KILL",
      strike:{attackType:"SLASH",attackClass:"MELEE",element:"INHERIT",power:1}},
    description:"接近並斬擊範圍內生命值最低的敵人；每次擊殺後繼續攻擊下一名敵人，直到未能擊殺或無合法目標。聲望提高影響範圍。"},
  nereia_ocean_song:{id:"nereia_ocean_song",name:"海洋之歌",category:"MAGIC",power:0,manaCost:24,
    range:{min:0,max:0},target:"SELF",targetType:"SINGLE",support:false,soundMagic:true,
    channel:{type:"SONG_CHANNEL",id:"NEREIA_OCEAN_SONG",name:"海洋之歌",duration:3,radius:2,rhythm:{evasionBuff:8},
      allyEffects:[{type:"BUFF",id:"OCEAN_SONG_BLESSING",name:"潮汐庇護",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",
        modifiers:{mdef:10,waterMagicPowerMultiplier:1.10},movementRules:{waterCost:2/3}}],
      enemyEffects:[{type:"BUFF",id:"OCEAN_SONG_DISORIENT",name:"海鳴迷惑",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",
        modifiers:{accuracy:-10,evasion:-10}}],sourceResourceRecovery:{key:"humidity",amount:5}},
    description:"歌唱期間強化附近友軍並削弱敵軍；每次生效回復濕度。移動或交戰會中斷歌唱。"},
  angel_hymn:{id:"angel_hymn",name:"聖歌",category:"MAGIC",power:0,manaCost:24,
    range:{min:0,max:0},target:"SELF",targetType:"SINGLE",support:false,soundMagic:true,
    channel:{type:"SONG_CHANNEL",id:"ANGEL_HYMN",name:"聖歌",duration:3,radius:2,rhythm:{holySwordPower:.18,scaleHolySwordDefenseWithPower:true},
      allyEffects:[{type:"DISPEL",classification:"NEGATIVE"},{type:"BUFF",id:"ANGEL_HYMN_BLESSING",name:"聖歌庇佑",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",
        statusWards:["STUN","FEAR","POISON","BURN"]},
        {type:"BUFF",id:"ANGEL_HYMN_NEXT_ATTACK",name:"聖歌・下一擊",classification:"POSITIVE",
          duration:2,durationClock:"FULL_FUTURE_ROUNDS",nextAttackInherentMagic:{element:"HOLY",power:.12,scaleDefenseWithPower:true}}]},
    description:"歌唱期間淨化附近友軍、提供異常防護，並使下一次攻擊附帶神聖傷害。移動或交戰會中斷歌唱。"},
  alchemist_staff_strike:{id:'alchemist_staff_strike',name:'法杖魔力衝擊',category:'ATTACK',weapon:'staff',power:.85,range:{min:1,max:3},attackType:'MAGIC',element:'NONE',target:'ENEMY',support:false,description:"以法杖發射魔力衝擊，不消耗素材或累積煉成紋路。"},
  alchemy_mana_stone:{"id":"alchemy_mana_stone","name":"煉成魔法石","target":"ALLY","range":{"min":0,"max":4},"effects":[{"type":"RESTORE_MANA","amount":30}],"category":"MAGIC","manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"variants":[{"id":"NORMAL","name":"普通煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"NORMAL","affinity":"NONE","amount":1},"description":"煉成魔法石，回復友軍魔力。"},{"id":"HIGH_NATURE","name":"自然・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"NATURE","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"HEAL","amount":22}]},{"id":"HIGH_WATER","name":"水・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"WATER","amount":1},"description":"煉成魔法石，回復友軍魔力。","alchemySplashMana":12,"effects":[{"type":"RESTORE_MANA","amount":35}]},{"id":"HIGH_ICE","name":"冰・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"ICE","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"SHIELD","id":"ALCH_MANA_ICE","name":"寒晶護盾","classification":"POSITIVE","duration":2,"amount":22}]},{"id":"HIGH_FIRE","name":"火・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"FIRE","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"BUFF","id":"ALCH_MANA_FIRE","name":"熾能","classification":"POSITIVE","duration":2,"modifiers":{"matk":12}}]},{"id":"HIGH_THUNDER","name":"雷・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"THUNDER","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"BUFF","id":"ALCH_MANA_THUNDER","name":"雷鳴感應","classification":"POSITIVE","duration":2,"modifiers":{"accuracy":12}}]},{"id":"HIGH_HOLY","name":"神聖・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"HOLY","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"DISPEL","classification":"NEGATIVE"}]},{"id":"HIGH_DARK","name":"闇・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"DARK","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"BUFF","id":"ALCH_MANA_DARK","name":"幽能護持","classification":"POSITIVE","duration":2,"modifiers":{"mdef":16}}]},{"id":"HIGH_STONE","name":"岩・煉成魔法石","materialCost":{"kind":"CRYSTAL_SAND","quality":"HIGH","affinity":"STONE","amount":1},"description":"煉成魔法石，回復友軍魔力。","effects":[{"type":"RESTORE_MANA","amount":35},{"type":"SHIELD","id":"ALCH_MANA_STONE","name":"晶核護盾","classification":"POSITIVE","duration":2,"amount":32}]}],"description":"煉成魔法石，回復友軍魔力。","power":0},
  alchemy_healing_potion:{"id":"alchemy_healing_potion","name":"煉成治療藥","target":"ALLY","range":{"min":0,"max":4},"effects":[{"type":"HEAL","amount":55}],"category":"MAGIC","manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"variants":[{"id":"NORMAL","name":"普通煉成治療藥","materialCost":{"kind":"HERB","quality":"NORMAL","affinity":"NONE","amount":1},"description":"煉成藥劑，治療友軍。"},{"id":"HIGH_NATURE","name":"回春藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"NATURE","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"HEAL_OVER_TIME","id":"ALCH_REGEN","name":"回春","classification":"POSITIVE","duration":2,"amount":14}]},{"id":"HIGH_WATER","name":"清涼治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"WATER","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"DISPEL","classification":"NEGATIVE","statusIds":["BURN"]}]},{"id":"HIGH_ICE","name":"冰晶治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"ICE","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"SHIELD","id":"ALCH_HEAL_ICE","name":"寒霜保護","classification":"POSITIVE","duration":2,"amount":20},{"type":"BUFF","id":"ALCH_HEAL_ICE_WARD","name":"寒晶緩衝","classification":"POSITIVE","duration":2,"statusWards":["ALCH_ICE_SLOW"]}]},{"id":"HIGH_FIRE","name":"熱血治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"FIRE","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"BUFF","id":"ALCH_HEAL_FIRE","name":"活血","classification":"POSITIVE","duration":2,"modifiers":{"atk":13}},{"type":"DISPEL","classification":"NEGATIVE","statusIds":["BURN"]}]},{"id":"HIGH_THUNDER","name":"醒神治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"THUNDER","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"BUFF","id":"ALCH_HEAL_THUNDER","name":"甦醒專注","classification":"POSITIVE","duration":2,"modifiers":{"evasion":12}},{"type":"DISPEL","classification":"NEGATIVE","statusIds":["STUN"]}]},{"id":"HIGH_HOLY","name":"聖癒藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"HOLY","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"DISPEL","classification":"NEGATIVE"},{"type":"HEAL_OVER_TIME","id":"ALCH_HOLY_REGEN","name":"聖癒","classification":"POSITIVE","duration":2,"amount":10}]},{"id":"HIGH_DARK","name":"幽影治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"DARK","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"BUFF","id":"ALCH_HEAL_DARK","name":"血契護持","classification":"POSITIVE","duration":2,"modifiers":{"matk":10}}]},{"id":"HIGH_STONE","name":"岩晶治療藥劑","materialCost":{"kind":"HERB","quality":"HIGH","affinity":"STONE","amount":1},"description":"煉成藥劑，治療友軍。","effects":[{"type":"HEAL","amount":65},{"type":"SHIELD","id":"ALCH_HEAL_STONE","name":"固身護盾","classification":"POSITIVE","duration":2,"amount":38}]}],"description":"煉成藥劑，治療友軍。","power":0},
  alchemy_power_potion:{"id":"alchemy_power_potion","name":"煉成強化藥","target":"ALLY","range":{"min":0,"max":4},"effects":[{"type":"BUFF","id":"ALCH_POWER","name":"煉成強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":15,"matk":15}}],"category":"MAGIC","manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"variants":[{"id":"NORMAL","name":"普通煉成強化藥","materialCost":{"kind":"WOOD","quality":"NORMAL","affinity":"NONE","amount":1},"description":"煉成藥劑，提高友軍攻擊力。"},{"id":"HIGH_NATURE","name":"森息強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"NATURE","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"HEAL_OVER_TIME","id":"ALCH_POWER_NATURE","name":"森息","classification":"POSITIVE","duration":2,"amount":8}]},{"id":"HIGH_WATER","name":"潮行強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"WATER","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_WATER","name":"潮汐協調","classification":"POSITIVE","duration":2,"modifiers":{"evasion":9},"waterRules":{"waterWalk":true}}]},{"id":"HIGH_ICE","name":"冰刃強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"ICE","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_ICE","name":"冰刃專注","classification":"POSITIVE","duration":2,"modifiers":{"accuracy":12},"statusWards":["ALCH_ICE_SLOW"]}]},{"id":"HIGH_FIRE","name":"熾能強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"FIRE","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_FIRE","name":"熱能強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":8}}]},{"id":"HIGH_THUNDER","name":"雷鳴強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"THUNDER","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_THUNDER","name":"雷霆迅擊","classification":"POSITIVE","duration":2,"modifiers":{"accuracy":16},"elementWards":["THUNDER"]}]},{"id":"HIGH_HOLY","name":"聖耀強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"HOLY","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"SHIELD","id":"ALCH_POWER_HOLY","name":"聖輝力場","classification":"POSITIVE","duration":2,"amount":20}]},{"id":"HIGH_DARK","name":"影襲強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"DARK","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_DARK","name":"影襲專精","classification":"POSITIVE","duration":2,"modifiers":{"crit":12}}]},{"id":"HIGH_STONE","name":"破陣強化藥劑","materialCost":{"kind":"WOOD","quality":"HIGH","affinity":"STONE","amount":1},"description":"煉成藥劑，提高友軍攻擊力。","effects":[{"type":"BUFF","id":"ALCH_POWER","name":"高效強化","classification":"POSITIVE","duration":2,"modifiers":{"atk":20,"matk":20}},{"type":"BUFF","id":"ALCH_POWER_STONE","name":"破陣之力","classification":"POSITIVE","duration":2,"modifiers":{"atk":12}}]}],"description":"煉成藥劑，提高友軍攻擊力。","power":0},
  alchemy_hard_shell_potion:{"id":"alchemy_hard_shell_potion","name":"硬殼藥劑","target":"ALLY","range":{"min":0,"max":4},"effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":18,"mdef":18}}],"category":"MAGIC","manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"variants":[{"id":"NORMAL","name":"普通硬殼藥劑","materialCost":{"kind":"MINERAL","quality":"NORMAL","affinity":"NONE","amount":1},"description":"煉成藥劑，提高友軍防禦力。"},{"id":"HIGH_NATURE","name":"樹皮再生藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"NATURE","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"HEAL_OVER_TIME","id":"ALCH_ARMOR_NATURE","name":"樹皮再生","classification":"POSITIVE","duration":2,"amount":9}]},{"id":"HIGH_WATER","name":"水膜藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"WATER","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24},"waterRules":{"waterWalk":true}},{"type":"SHIELD","id":"ALCH_ARMOR_WATER","name":"水膜","classification":"POSITIVE","duration":2,"amount":25},{"type":"DISPEL","classification":"NEGATIVE","statusIds":["BURN"]}]},{"id":"HIGH_ICE","name":"抗寒藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"ICE","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"BUFF","id":"ALCH_ARMOR_ICE","name":"寒晶硬殼","classification":"POSITIVE","duration":2,"modifiers":{"def":10},"elementWards":["ICE"],"statusWards":["ALCH_ICE_SLOW"]}]},{"id":"HIGH_FIRE","name":"防火藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"FIRE","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"BUFF","id":"ALCH_ARMOR_FIRE","name":"耐火薄膜","classification":"POSITIVE","duration":2,"modifiers":{"mdef":10},"fireWard":true}]},{"id":"HIGH_THUNDER","name":"絕緣藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"THUNDER","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"BUFF","id":"ALCH_ARMOR_THUNDER","name":"雷導抗擊","classification":"POSITIVE","duration":2,"modifiers":{"evasion":9},"elementWards":["THUNDER"],"statusWards":["STUN"]}]},{"id":"HIGH_HOLY","name":"聖輝藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"HOLY","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"SHIELD","id":"ALCH_ARMOR_HOLY","name":"聖輝護盾","classification":"POSITIVE","duration":2,"amount":42},{"type":"DISPEL","classification":"NEGATIVE"}]},{"id":"HIGH_DARK","name":"抗咒藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"DARK","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"BUFF","id":"ALCH_ARMOR_DARK","name":"幽影抵抗","classification":"POSITIVE","duration":2,"modifiers":{"mdef":14},"negativeEffectGuard":{"charges":1}}]},{"id":"HIGH_STONE","name":"重岩藥劑","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"STONE","amount":1},"description":"煉成藥劑，提高友軍防禦力。","effects":[{"type":"BUFF","id":"ALCH_ARMOR","name":"高效硬殼防護","classification":"POSITIVE","duration":2,"modifiers":{"def":24,"mdef":24}},{"type":"BUFF","id":"ALCH_ARMOR_STONE","name":"重岩硬殼","classification":"POSITIVE","duration":2,"modifiers":{"def":18}}]}],"description":"煉成藥劑，提高友軍防禦力。","power":0},
  alchemy_swiftness_potion:{"id":"alchemy_swiftness_potion","name":"神行藥劑","description":"提高友軍移動力，不會重置已使用的移動或行動。","category":"MAGIC","target":"ALLY","range":{"min":0,"max":4},"manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"materialCost":{"kind":"WOOD","quality":"NORMAL","affinity":"NONE","amount":1},"effects":[{"type":"BUFF","id":"ALCH_SWIFTNESS_POTION","name":"神行","classification":"POSITIVE","duration":2,"durationClock":"FULL_FUTURE_ROUNDS","modifiers":{"move":2}}]},
  alchemy_poison_potion:{"id":"alchemy_poison_potion","name":"煉金毒藥","description":"消耗普通草藥，投擲毒藥或替友軍武器上毒。","category":"MAGIC","target":"ALLY","range":{"min":0,"max":4},"manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"materialCost":{"kind":"HERB","quality":"NORMAL","affinity":"NONE","amount":1},"effects":[],"variants":[{"id":"THROW","materialCost":{"kind":"HERB","quality":"NORMAL","affinity":"NONE","amount":1},"name":"投擲毒藥","target":"ENEMY","range":{"min":1,"max":4},"description":"向敵軍投擲毒藥，使目標中毒並降低物理防禦。","effects":[ALCHEMY_POISON_STATUS]},{"id":"COAT","materialCost":{"kind":"HERB","quality":"NORMAL","affinity":"NONE","amount":1},"name":"武器上毒","target":"ALLY","description":"替友軍武器上毒。下一次武器攻擊命中且造成傷害時消耗，並使敵人中毒、降低物理防禦。","effects":[{type:"BUFF",id:"ALCH_POISON_COATING",name:"武器上毒",classification:"POSITIVE",duration:POISON_STATUS.duration,durationClock:"FULL_FUTURE_ROUNDS",nextAttackPoison:true}]}]},
  alchemy_explosion:{"id":"alchemy_explosion","name":"爆炸","target":"TILE","range":{"min":1,"max":4},"power":0.9,"category":"MAGIC","manaCost":0,"alchemyCast":{"mode":"BASIC"},"support":false,"variants":[{"id":"NORMAL","name":"普通爆炸","materialCost":{"kind":"MINERAL","quality":"NORMAL","affinity":"NONE","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。"},{"id":"HIGH_NATURE","name":"自然・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"NATURE","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"NATURE","statusEffects":[{"type":"DAMAGE_OVER_TIME","id":"ALCH_VINE_SPORES","name":"森爆孢子","classification":"NEGATIVE","duration":2,"amount":8,"chance":100}]},{"id":"HIGH_WATER","name":"水・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"WATER","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"WATER","alchemyWaterPulse":true},{"id":"HIGH_ICE","name":"冰・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"ICE","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"WATER","statusEffects":[{"type":"BUFF","id":"ALCH_ICE_SLOW","name":"寒霜遲滯","classification":"NEGATIVE","duration":2,"modifiers":{"evasion":-9},"chance":100}],"alchemyFreezeWater":true},{"id":"HIGH_FIRE","name":"火・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"FIRE","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"FIRE","statusEffects":[{"type":"DAMAGE_OVER_TIME","id":"ALCH_FIRE_BURN","name":"煉成燃燒","classification":"NEGATIVE","duration":2,"amount":11,"chance":100}],"environmentForces":["FIRE","EXPLOSION"]},{"id":"HIGH_THUNDER","name":"雷・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"THUNDER","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"THUNDER","alchemyConductWater":true},{"id":"HIGH_HOLY","name":"神聖・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"HOLY","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.14,"element":"HOLY"},{"id":"HIGH_DARK","name":"闇・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"DARK","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"DARK","statusEffects":[{"type":"BUFF","id":"ALCH_DARK_CORRODE","name":"暗影侵蝕","classification":"NEGATIVE","duration":2,"modifiers":{"def":-12,"mdef":-9},"chance":100}]},{"id":"HIGH_STONE","name":"岩・爆炸","materialCost":{"kind":"MINERAL","quality":"HIGH","affinity":"STONE","amount":1},"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","power":1.08,"element":"NONE","alchemyKnockback":1}],"description":"引爆指定區域，傷害敵軍，並可破壞巨石、樹木及不穩定岩壁。","targetType":"AOE","radius":1,"attackType":"MAGIC","element":"NONE","areaDamage":{"mode":"MAGIC_POWER","relation":"ENEMY","hitRule":"AREA_CONTACT"},"environmentForces":["EXPLOSION"]},
  alchemy_world_transmutation:{"id":"alchemy_world_transmutation","name":"萬象煉成","category":"MAGIC","manaCost":0,"power":0,"alchemyCast":{"mode":"TERRAIN"},"target":"TILE","targetType":"AOE","radius":0,"range":{"min":0,"max":4},"support":false,"description":"選擇一種煉成方式，重塑指定地形。","variants":[{"id":"WATER_TO_LAND","name":"水域煉陸","alchemyTerrain":"WATER_TO_LAND","description":"將非水文源頭的水域煉為陸地，排開原有水量。"},{"id":"FLOOD","name":"注水洪流","alchemyTerrain":"FLOOD","description":"向水域注水，水量依地形流動。"},{"id":"FREEZE","name":"水面結冰","alchemyTerrain":"FREEZE","description":"使指定水域的部分水量結冰。"},{"id":"MUD","name":"土地泥化","alchemyTerrain":"MUD","description":"使合法乾地變為泥地。"},{"id":"SHATTER","name":"崩解巨石","alchemyTerrain":"SHATTER","description":"崩解一件可破壞的巨石。"},{"id":"WALL","name":"煉成石牆","alchemyTerrain":"WALL","description":"將合法空地煉為石牆，阻擋移動。"},{"id":"CLIFF","name":"連排斷崖","alchemyTerrain":"CLIFF","description":"升起連排三格乾地或水底岩盤，排開液態水；不可覆蓋角色、核心、據點、水文源頭及排水出口。"}]},
  avreshi_moonfire:{id:"avreshi_moonfire",name:"月火",description:"以月火灼燒敵人，直接有效命中累積星能。",category:"MAGIC",power:1,manaCost:16,range:{min:2,max:5},attackType:"MAGIC",element:"NATURE",target:"ENEMY",support:false,astralGain:12,astralGainTrigger:"HIT",statusEffects:[{type:"DAMAGE_OVER_TIME",id:"AVRESHI_MOONFIRE_DOT",name:"月火",classification:"NEGATIVE",duration:3,amount:12,chance:100}]},
  avreshi_tornado:{id:"avreshi_tornado",name:"龍捲風",description:"在指定位置召喚龍捲風，捲動角色及環境物件。",category:"MAGIC",power:0,manaCost:24,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:1,element:"WIND",support:false,environmentSpell:"TORNADO"},
  avreshi_lightning:{id:"avreshi_lightning",name:"落雷",description:"召喚落雷攻擊敵人。水域及濕地可傳導雷電，波及敵我；直接有效命中累積星能。",category:"MAGIC",power:1.1,manaCost:22,range:{min:2,max:5},target:"ENEMY",attackType:"MAGIC",element:"THUNDER",support:false,environmentSpell:"LIGHTNING",astralGain:16,astralGainTrigger:"HIT"},
  avreshi_rejuvenation:{id:"avreshi_rejuvenation",name:"回春術",description:"使友軍持續回復生命；首次對受傷友軍施加回春時累積星能，刷新與後續治療不重複累積。",category:"MAGIC",power:0,manaCost:22,range:{min:0,max:4},target:"ALLY",support:false,astralGain:12,astralGainTrigger:"EFFECTIVE_HEAL",effects:[{type:"HEAL_OVER_TIME",id:"AVRESHI_REJUVENATION",name:"回春",classification:"POSITIVE",duration:3,amount:20}]},
  avreshi_starfall:{id:"avreshi_starfall",name:"星隕",description:"召喚星辰撞擊指定地格及四鄰格，傷害敵軍；震波擊退、擊飛外圈單位並衝擊地形。",category:"MAGIC",power:1.6,manaCost:0,resourceCosts:{astralPower:40},range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:1,attackType:"MAGIC",element:"LIGHT",areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT"},support:false},
  avreshi_spear_thrust:{id:"avreshi_spear_thrust",name:"突刺",description:"以長矛突刺敵人，附帶自然魔法傷害。",category:"ATTACK",weapon:"spear",power:1,range:{min:1,max:2},attackType:"PIERCE",element:"INHERIT",target:"ENEMY",support:true,avreshiBasicAttack:true},
  avreshi_spear_throw:{id:"avreshi_spear_throw",presentationContactProgress:.9,name:"躑矛",description:"投擲長矛攻擊遠處敵人，武器無須拾回。",category:"ATTACK",weapon:"spear",power:1,manaCost:10,range:{min:2,max:4},attackClass:"RANGED",attackType:"PIERCE",element:"INHERIT",target:"ENEMY",support:false},
  avreshi_pounce:{id:"avreshi_pounce",name:"撲咬",description:"撲向敵人並咬擊，需有可抵達的相鄰落點。",category:"ATTACK",weapon:"bite",power:1.05,manaCost:12,range:{min:2,max:4},attackType:"PIERCE",target:"ENEMY",support:false,approach:{type:"CHARGE",stopDistance:1},avreshiInfection:true,statusEffects:[{type:"DAMAGE_OVER_TIME",id:"AVRESHI_WOUND_INFECTION",name:"傷口感染",classification:"NEGATIVE",duration:3,amount:10,chance:30}]},
  avreshi_bite:{id:"avreshi_bite",name:"撕咬",description:"撕咬敵人，使其流血並可能感染傷口。",category:"ATTACK",weapon:"bite",power:1,range:{min:1,max:1},attackType:"PIERCE",target:"ENEMY",support:false,avreshiInfection:true,statusEffects:[{type:"DAMAGE_OVER_TIME",id:"BLEEDING",name:"流血",classification:"NEGATIVE",duration:3,amount:12,chance:100},{type:"DAMAGE_OVER_TIME",id:"AVRESHI_WOUND_INFECTION",name:"傷口感染",classification:"NEGATIVE",duration:3,amount:10,chance:30}]},
  avreshi_claw:{id:"avreshi_claw",name:"爪擊",description:"以利爪攻擊敵人，可能感染傷口。",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"SLASH",target:"ENEMY",support:false,avreshiBasicAttack:true,avreshiInfection:true,statusEffects:[{type:"DAMAGE_OVER_TIME",id:"AVRESHI_WOUND_INFECTION",name:"傷口感染",classification:"NEGATIVE",duration:3,amount:10,chance:30}]},
  avreshi_shred:{id:"avreshi_shred",name:"撕碎",description:"猛烈撕裂敵人，可能感染傷口。",category:"ATTACK",weapon:"claw",power:1.45,manaCost:18,range:{min:1,max:1},attackType:"SLASH",target:"ENEMY",support:false,avreshiInfection:true,statusEffects:[{type:"DAMAGE_OVER_TIME",id:"AVRESHI_WOUND_INFECTION",name:"傷口感染",classification:"NEGATIVE",duration:3,amount:10,chance:30}]},
  avreshi_swipe:{id:"avreshi_swipe",name:"揮擊",description:"掃擊周圍八格內的敵人，命中並造成傷害時使其流血。",category:"ATTACK",weapon:"claw",power:1,manaCost:18,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",radius:1,attackType:"SLASH",element:"INHERIT",support:false,areaDamage:{mode:"PHYSICAL_SWEEP",relation:"ENEMY",footprint:"ADJACENT_8",hitRule:"STANDARD"},statusEffects:[{...BLEEDING_STATUS}]},
  avreshi_hide:{id:"avreshi_hide",name:"潛行",description:"進入潛行，消耗本次行動。仍可被近身偵測或範圍攻擊命中。",category:"SPECIAL",power:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"ENTER_STEALTH",consumeTurn:true}},
  avreshi_dive:{id:"avreshi_dive",name:"下潛",description:"在足夠深的水域下潛。搭載友軍時不可使用。",category:"SPECIAL",power:0,range:{min:0,max:0},target:"SELF",support:false,requirements:{water:true,notCarrying:true},utilityAction:{type:"SET_VERTICAL_MODE",mode:"DIVING",consumeTurn:false}},
  avreshi_surface:{id:"avreshi_surface",name:"浮出水面",description:"浮出水面。",category:"SPECIAL",power:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"SET_VERTICAL_MODE",mode:"SWIMMING",consumeTurn:false}},
  avreshi_carry:{id:"avreshi_carry",name:"載運",description:"在水面搭載一名友軍；搭載期間不可下潛或變身。",category:"SPECIAL",power:0,range:{min:1,max:1},target:"ALLY",support:false,requirements:{notCarrying:true},utilityAction:{type:"CARRY_ALLY",releaseSkillId:"avreshi_release",consumeTurn:false}},
  avreshi_release:{id:"avreshi_release",name:"卸下友軍",description:"在合法地格放下搭載的友軍。",category:"SPECIAL",power:0,range:{min:0,max:0},target:"TILE",targetType:"AOE",radius:0,support:false,requirements:{carrying:true},utilityAction:{type:"RELEASE_CARRIED",consumeTurn:true}},
  avreshi_whirlpool:{id:"avreshi_whirlpool",name:"漩渦",description:"在連通水域生成漩渦，牽引敵軍並限制其移動。",category:"MAGIC",power:0,manaCost:20,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,element:"WATER",waterMagic:true,whirlpool:{duration:2,onlyEnemies:true},support:false},
  avreshi_press:{id:"avreshi_press",name:"水下鎮壓",description:"將水域中的敵人壓入水下；溺水傷害於後續環境結算時生效。",category:"ATTACK",power:0,range:{min:1,max:2},target:"ENEMY",support:false,utilityAction:{type:"SEAL_SUBMERGE_PRESS",consumeTurn:true}},
  avreshi_share_vision:{id:"avreshi_share_vision",name:"視野共享",description:"與指定友軍共享高空視野；解除烏鴉形態時失效。",category:"SPECIAL",power:0,manaCost:10,range:{min:0,max:6},target:"ALLY",support:false,utilityAction:{type:"SHARE_VISION",consumeTurn:false}},
  avreshi_item_delivery:{id:"avreshi_item_delivery",name:"道具運輸",description:"將攜帶的一件道具交給相鄰友軍。",category:"SPECIAL",power:0,range:{min:1,max:1},target:"ALLY",support:false,utilityAction:{type:"DELIVER_CARGO",consumeTurn:true}},
  avreshi_to_human:{id:"avreshi_to_human",name:"人型態",description:"變回人型，切換技能及移動能力；不重置生命、魔力或行動。",category:"MAGIC",power:0,manaCost:0,range:{min:0,max:0},target:"SELF",support:false,formChangeMenu:true,utilityAction:{type:"SHAPESHIFT",form:"HUMAN",consumeTurn:false}},
  avreshi_to_cheetah:{id:"avreshi_to_cheetah",name:"獵豹",description:"變成獵豹，切換技能及移動能力；不重置生命、魔力或行動。",category:"MAGIC",power:0,manaCost:12,range:{min:0,max:0},target:"SELF",support:false,formChangeMenu:true,utilityAction:{type:"SHAPESHIFT",form:"CHEETAH",consumeTurn:false}},
  avreshi_to_seal:{id:"avreshi_to_seal",name:"海豹",description:"變成海豹，切換技能及移動能力；不重置生命、魔力或行動。",category:"MAGIC",power:0,manaCost:12,range:{min:0,max:0},target:"SELF",support:false,formChangeMenu:true,utilityAction:{type:"SHAPESHIFT",form:"SEAL",consumeTurn:false}},
  avreshi_to_raven:{id:"avreshi_to_raven",name:"烏鴉",description:"變成烏鴉，切換技能及移動能力；不重置生命、魔力或行動。",category:"MAGIC",power:0,manaCost:12,range:{min:0,max:0},target:"SELF",support:false,formChangeMenu:true,utilityAction:{type:"SHAPESHIFT",form:"RAVEN",consumeTurn:false}},

  magda_rage_slash:{id:'magda_rage_slash',name:'蓄怒斬擊',category:'ATTACK',weapon:'greatsword',power:1,
    rageOnHit:true,
    range:{min:1,max:1},attackType:'SLASH',element:'NONE',speed:0,target:'ENEMY',support:false,
    description:"揮劍斬擊敵人，造成生命傷害時額外累積憤怒。"},
  magda_leap_quake:{id:'magda_leap_quake',name:'跳躍震地',category:'SPECIAL',weapon:'greatsword',power:1.05,
    resourceCosts:{rage:20},range:{min:1,max:3},target:'TILE',targetType:'AOE',radius:1,
    shape:'W_STEP',moveToTarget:true,jumpShockwave:true,attackType:'STRIKE',element:'NONE',support:false,
    areaDamage:{mode:'PHYSICAL_IMPACT',relation:'ENEMY',hitRule:'AREA_CONTACT'},
    description:"躍至空地或指定敵人身旁，震擊落點四鄰格的敵人，將其向外擊退並震飛。碰撞與墜落可造成額外傷害。"},
  magda_breaking_cleave:{id:'magda_breaking_cleave',name:'破陣劈斬',category:'ATTACK',weapon:'greatsword',power:1.25,
    resourceCosts:{rage:25},range:{min:1,max:1},attackType:'STRIKE',element:'NONE',speed:-5,target:'ENEMY',support:false,
    giantUppercut:true,treeFelling:true,environmentTarget:'TREE',
    description:"重擊敵人，使其向後擊退並擊飛，對重甲敵人額外破甲。也可劈倒相鄰樹木。"},
  magda_execution:{id:'magda_execution',name:'斬殺',category:'ATTACK',weapon:'greatsword',power:1.35,
    rageSpendAll:true,range:{min:1,max:1},attackType:'SLASH',element:'NONE',speed:-10,target:'ENEMY',support:false,
    rageExecution:true,description:"消耗全部憤怒斬擊敵人。命中時，若敵人生命比例不高於斬殺線則直接處決；核心及免疫處決的單位除外。"},
  bow_shot:{id:"bow_shot",name:"弓箭射擊",description:"以長弓射擊敵人。",category:"ATTACK",weapon:"kahns_bow",power:1,range:{min:2,max:4},attackType:"SHOT",element:"INHERIT",speed:0,target:"ENEMY",support:true,affixes:[]},
  black_slash:{id:"black_slash",name:"黑劍斬擊",description:"以黑劍斬擊敵人。",category:"ATTACK",weapon:"black_sword",power:1,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  ganfan:{id:"ganfan",name:"雁反",category:"ATTACK",weapon:"black_sword",power:1,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[],
    ganfan:{parryProfileId:"livia_black_sword_parry",followupPower:1.6},
    description:"主動斬擊時，成功招架敵方近戰反擊，或首擊被成功格擋／招架時，追加一次返斬。作為反擊使用時，成功招架近戰攻擊即可返斬。"},
  shadow_step:{id:"shadow_step",name:"幽影步",description:"瞬移至合法空地，無須沿地面路徑移動。施放後結束行動。",category:"SPECIAL",power:0,manaCost:16,range:{min:1,max:4},target:"TILE",targetType:"AOE",shape:"W_STEP",moveToTarget:true,ignorePath:true,support:false,affixes:[]},
  nether_slash:{id:"nether_slash",name:"幽冥斬擊",category:"SPECIAL",weapon:"black_sword",power:1.25,manaCost:20,range:{min:1,max:3},attackType:"SLASH",element:"DARK",speed:5,target:"ENEMY",support:false,affixes:["SPACE_RIFT"],
    description:"以黑劍斬擊已觀測的敵人，可穿越地形阻隔。敵人仍可防禦、迴避或反擊。施放後結束行動。"},
  elemental_enchant:{id:"elemental_enchant",name:"元素附魔",category:"MAGIC",power:1,manaCost:18,range:{min:0,max:4},target:"ALLY",targetType:"SINGLE",support:false,
    description:"為自身或友軍的武器附魔。指定武器下次攻擊時消耗附魔，即使落空也會消耗；為自己附魔後仍可攻擊。",
    utilityAction:{type:"ENCHANT_WEAPON"},enchantment:{power:1,attackTypes:["SLASH","PIERCE","STRIKE","SHOT"],
      onBowImpact:{FIRE:{radius:1,aoeDamage:45,environmentForces:["FIRE","EXPLOSION"]}}},
    variants:[{id:"ENCHANT_FIRE",name:"火元素",element:"FIRE",description:"附加火元素傷害。火箭命中時引爆周圍地格，可能點燃或破壞環境並波及敵我。"},{id:"ENCHANT_THUNDER",name:"雷元素",element:"THUNDER",description:"附加雷元素傷害。雷電可沿連通水域傳導，波及敵我。"}]},
  slash:{description:"以制式武器斬擊敵人。",id:"slash",name:"制式斬擊",category:"ATTACK",weapon:"sword",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  heavy_slash:{description:"以重型武器斬擊敵人。",id:"heavy_slash",name:"重裝斬擊",category:"ATTACK",weapon:"sword",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:-5,target:"ENEMY",support:false,affixes:[]},
  elf_to_bear:{id:"elf_to_bear",name:"熊形態",description:"變成重甲熊，增加生命上限、防禦及攻擊；不回復生命，移動力不變，消耗本次行動。",category:"SPECIAL",power:0,manaCost:20,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"SHAPESHIFT",form:"BEAR",consumeTurn:true}},
  elf_to_elf:{id:"elf_to_elf",name:"精靈形態",description:"恢復精靈形態，保留當前生命及異常狀態，消耗本次行動。",category:"SPECIAL",power:0,manaCost:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"SHAPESHIFT",form:"ELF",consumeTurn:true}},
  elf_bear_maul:{id:"elf_bear_maul",name:"熊掌重擊",description:"以熊掌鈍擊鄰接敵人，命中時嘗試擊退一格；附近待命遊俠可援護射擊。",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",speed:-5,target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:1}]},
  claw:{description:"以利爪攻擊敵人。",id:"claw",name:"利爪攻擊",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:5,target:"ENEMY",support:false,affixes:[]},
  club:{description:"以木棒敲擊敵人。",id:"club",name:"木棒敲擊",category:"ATTACK",weapon:"club",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  blessed_slash:{description:"以祝福長劍斬擊敵人。",id:"blessed_slash",name:"祝福劍斬擊",category:"ATTACK",weapon:"blessed_sword",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:true,affixes:[]},
  thrust:{description:"以長兵器突刺敵人。",id:"thrust",name:"制式突刺",category:"ATTACK",weapon:"spear",power:1,range:{min:1,max:2},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  smash:{description:"以戰錘重擊並擊退敵人。",id:"smash",name:"戰錘重擊",category:"ATTACK",weapon:"hammer",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:-10,target:"ENEMY",support:false,affixes:[],postEffects:[{type:"KNOCKBACK",distance:2}]},
  magic_bolt:{description:"發射魔力彈攻擊敵人。",id:"magic_bolt",name:"魔力彈",category:"MAGIC",weapon:"staff",power:1,manaCost:10,range:{min:2,max:4},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:true,affixes:[]},
  imperial_bow_shot:{description:"以長弓射擊敵人。",id:"imperial_bow_shot",name:"帝國弓射",category:"ATTACK",weapon:"bow",power:1,range:{min:2,max:4},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:true,affixes:[]},
  cavalry_charge:{id:"cavalry_charge",name:"集體衝鋒",description:"朝面向選擇直線終點。同高度橫排相鄰且未移動、未行動的騎兵共同衝鋒，各自移動、踐踏並消耗行動。地形與助跑影響威力。同時傷及同一大型敵軍時合併衝擊力，嘗試擊退；方陣、障礙及擊退免疫仍可阻止突破。",category:"SPECIAL",power:0,range:{min:1,max:7},target:"TILE",targetType:"AOE",radius:0,support:false,requiresVision:false,requirements:{notMoved:true},utilityAction:{type:"FORMATION_CHARGE"}},
  cavalry_trample:{id:"cavalry_trample",name:"踐踏",description:"以戰馬蹄擊打鄰接敵軍，命中後嘗試擊退一格；依敵軍重量抵抗。",category:"ATTACK",weapon:"hoof",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,postEffects:[{type:"KNOCKBACK",distance:1}]},
  cavalry_slash:{description:"騎乘時斬擊敵人。",id:"cavalry_slash",name:"騎兵斬擊",category:"ATTACK",weapon:"sword",power:1.05,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:5,target:"ENEMY",support:false,affixes:[]},
  leon_slash:{id:"leon_slash",description:"以劍刃斬擊敵人。",name:"劍斬",category:"ATTACK",weapon:"star_iron_sword",power:1,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:5,target:"ENEMY",support:false,affixes:[]},
  leon_thrust:{id:"leon_thrust",description:"以劍尖突刺敵人。",name:"精準突刺",category:"ATTACK",weapon:"star_iron_sword",power:1,range:{min:1,max:1},attackType:"PIERCE",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  leon_strike:{id:"leon_strike",description:"以劍身重擊敵人，不降低防禦。",name:"破甲劍擊",category:"ATTACK",weapon:"star_iron_sword",power:1.1,range:{min:1,max:1},attackType:"STRIKE",element:"INHERIT",speed:-10,target:"ENEMY",support:false,affixes:[]},
  lion_flash:{id:"lion_flash",description:"沿直線穿越並斬擊路徑上的敵人，落在敵陣後方的合法空格，結束行動。",name:"奧義・獅子瞬斬",category:"ATTACK",weapon:"star_iron_sword",power:1.4,manaCost:28,range:{min:1,max:4},attackType:"SLASH",element:"INHERIT",speed:10,target:"TILE",targetType:"AOE",shape:"LINE",moveToTarget:true,support:false,affixes:[]},
  kahn_precision:{description:"射擊敵人。",id:"kahn_precision",name:"精準射擊",category:"ATTACK",weapon:"kahn_hunter_bow",power:1.1,range:{min:2,max:5},attackType:"SHOT",element:"INHERIT",speed:0,target:"ENEMY",support:true,affixes:[]},
  kahn_snipe:{description:"狙擊遠處敵人。",id:"kahn_snipe",name:"狙殺",category:"ATTACK",weapon:"kahn_hunter_bow",power:1.4,manaCost:18,range:{min:3,max:6},attackType:"SHOT",element:"INHERIT",speed:-15,target:"ENEMY",support:false,affixes:[]},
  kahn_knife:{description:"以短刀斬擊敵人。",id:"kahn_knife",name:"近身獵殺",category:"ATTACK",weapon:"hunting_knife",power:1,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:5,target:"ENEMY",support:false,affixes:[]},
  cassandra_magic_bolt:{id:"cassandra_magic_bolt",name:"魔紋解析",description:"發射無屬性魔彈，命中並造成生命傷害時留下解析印記。重複命中刷新時間。",category:"MAGIC",weapon:"cassandra_staff",power:1,manaCost:12,range:{min:2,max:4},attackType:"MAGIC",element:"NONE",speed:0,target:"ENEMY",support:true,affixes:[],statusEffects:[{type:"BUFF",id:"CASSANDRA_ANALYSIS",name:"解析印記",classification:"NEGATIVE",duration:3,chance:100}]},
  cassandra_fire_burst:{id:"cassandra_fire_burst",name:"魔力燃燒",description:"以無屬性魔法攻擊敵人，造成生命傷害時燃燒目標魔力；有解析印記時燃燒更多。",category:"MAGIC",weapon:"cassandra_staff",power:1.05,manaCost:22,range:{min:2,max:4},attackType:"MAGIC",element:"NONE",speed:-5,target:"ENEMY",support:false,affixes:[],manaBurn:{normal:16,analyzed:24,analysisId:"CASSANDRA_ANALYSIS"}},
  cassandra_frost:{id:"cassandra_frost",name:"破術",description:"解除敵人身上一項正面狀態，或解除整面聖翼壁障。不造成傷害；無可解除目標時不可施放。",category:"MAGIC",power:0,manaCost:26,range:{min:2,max:4},target:"ENEMY",targetType:"SINGLE",support:false,dispelChoice:"POSITIVE",dispelConstruct:"HOLY_WING_BARRIER",effects:[{type:"DISPEL_POSITIVE"}]},
  cassandra_dissolve:{id:"cassandra_dissolve",name:"異端術式・崩解",description:"以無屬性魔法攻擊敵人。若有解析印記，施放時消耗印記並提高威力，即使落空也會消耗。",category:"MAGIC",weapon:"cassandra_staff",power:1.35,analysisPower:1.8,analysisStatusId:"CASSANDRA_ANALYSIS",manaCost:30,range:{min:2,max:5},attackType:"MAGIC",element:"NONE",speed:-15,target:"ENEMY",support:false,affixes:[]},

  reina_blessed_slash:{id:"reina_blessed_slash",name:"精靈祝福之劍",description:"以精靈長劍斬擊敵人，附帶獨立結算的自然魔法傷害。",category:"ATTACK",weapon:"blessed_sword",power:1.15,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:10,target:"ENEMY",support:false,affixes:[]},
  reina_blessed_bow:{id:"reina_blessed_bow",name:"精靈祝福之弓",description:"以精靈長弓射擊敵人，附帶獨立結算的自然魔法傷害。",category:"ATTACK",weapon:"bow",power:1.10,range:{min:2,max:5},attackType:"SHOT",element:"INHERIT",speed:5,target:"ENEMY",support:true,affixes:[]},
  reina_command_shot:{id:"reina_command_shot",name:"集團齊射",description:"指揮範圍內尚可行動的持弓友軍共同射擊指定區域。合計各人的攻擊力及附魔，每名敵人獨立結算防禦；火附魔在中心引爆一次，波及敵我。參戰者皆消耗攻擊行動。",category:"SPECIAL",weapon:"bow",power:1.10,manaCost:30,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,attackType:"SHOT",element:"INHERIT",speed:5,support:false,rangerVolley:true,affixes:[]},
  reina_rally:{id:"reina_rally",name:"急行軍",description:"率領指揮範圍內尚未移動及行動的友軍保持隊形前進，共享蕾娜的移動能力及地形適性。全員須有合法路徑及落點；移動後仍可攻擊。",category:"SPECIAL",power:0,manaCost:20,range:{min:1,max:5},target:"TILE",targetType:"AOE",radius:0,requiresVision:false,support:false,requirements:{notMoved:true},utilityAction:{type:"RANGER_FORMATION_MARCH"}},
  reina_supply:{id:"reina_supply",name:"戰地補給",description:"為指揮範圍內的友軍及自身回復魔力。",category:"MAGIC",power:0,manaCost:24,range:{min:0,max:0},target:"SELF",commandAura:true,support:false,effects:[{type:"RESTORE_MANA",amount:20}]},
  reina_sentries:{id:"reina_sentries",name:"聯合衛哨",description:"提高指揮範圍內友軍及自身的視野。",category:"MAGIC",power:0,manaCost:18,range:{min:0,max:0},target:"SELF",commandAura:true,support:false,effects:[{type:"BUFF",id:"RANGER_SENTRIES",name:"聯合衛哨",classification:"POSITIVE",duration:2,visionBonus:2}]},

  sea_trident_thrust:{id:"sea_trident_thrust",name:"制式三叉戟突刺",category:"ATTACK",weapon:"trident",power:1,range:{min:1,max:2},attackType:"PIERCE",element:"INHERIT",target:"ENEMY",support:false,description:"以三叉戟突刺射程內的敵人。"},
  sea_trident_throw:{id:"sea_trident_throw",name:"三叉戟投擲",category:"ATTACK",weapon:"trident",power:.75,range:{min:2,max:3},attackType:"PIERCE",attackClass:"RANGED",element:"INHERIT",target:"ENEMY",support:false,description:"向遠處敵人投擲三叉戟；武器無須拾回。"},
  sea_pincer_crush:{id:"sea_pincer_crush",name:"巨螯重擊",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"INHERIT",target:"ENEMY",support:false,statusEffects:[{type:"BUFF",id:"SEA_PINCER_SLOW",name:"水域封鎖",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",requiresSourceLiquidWater:true,modifiers:{move:-1}}],description:"以巨螯重擊相鄰敵人。在有效水域命中且造成傷害時，敵軍下個完整回合移動力降低1。"},
  sea_water_bolt:{id:"sea_water_bolt",name:"水彈",category:"MAGIC",weapon:"staff",power:.90,manaCost:10,range:{min:2,max:4},attackType:"MAGIC",element:"WATER",waterMagic:true,waterContact:"RAIN_EVENT",environmentTarget:"BURNING",target:"ENEMY",support:false,description:"發射水彈攻擊敵人，亦可鎖定可感知火源滅火。"},
  sea_siren_song:{id:"sea_siren_song",name:"潮音",category:"MAGIC",power:0,manaCost:18,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",support:false,soundMagic:true,
    channel:{type:"SONG_CHANNEL",id:"SEA_SIREN_SONG",name:"潮音",duration:2,radius:2,rhythm:{evasionBuff:8},
      allyEffects:[{type:"BUFF",id:"SEA_SIREN_BLESSING",name:"潮音庇護",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",modifiers:{mdef:5}}],
      enemyEffects:[{type:"BUFF",id:"SEA_SIREN_DISORIENT",name:"潮音迷惑",classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",modifiers:{accuracy:-5}}]},
    description:"歌唱期間使附近友軍魔防提高5、敵軍命中降低5；移動或交戰會中斷歌唱。"},
  sea_siren_heal:{id:"sea_siren_heal",name:"潮聲撫慰",category:"MAGIC",power:0,manaCost:18,range:{min:0,max:3},target:"ALLY",support:false,targeting:{faction:"SEA_WORLD",wounded:true,requiresEitherLiquidWater:true},effects:[{type:"HEAL",amount:60}],description:"治療受傷水族友軍60 HP，自身或目標須位於有效液態水域。"},
  sea_siren_lure:{id:"sea_siren_lure",name:"惑心歌聲",category:"MAGIC",power:0,manaCost:16,range:{min:1,max:3},target:"ENEMY",targetType:"SINGLE",support:false,soundMagic:true,
    effects:[{type:"BUFF",id:"SEA_SIREN_LURE",name:"海妖魅惑",classification:"NEGATIVE",duration:2,durationClock:"FULL_FUTURE_ROUNDS",control:{type:"PURSUIT_SOURCE"}}],description:"迷惑一名敵人，使其追逐並優先攻擊海妖；可被淨化，施術者離場即解除。"},
  sea_tide_pool:{id:"sea_tide_pool",name:"湧潮",category:"MAGIC",weapon:"staff",power:.60,manaCost:18,range:{min:2,max:4},target:"TILE",targetType:"AOE",radius:1,attackType:"MAGIC",element:"WATER",waterMagic:true,support:false,requiresVision:true,
    areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT"},hydrologyFlood:{surfaceRise:.5},affixes:["WATER_TERRAIN_CONTROL"],description:"在指定區域注入水量並傷害敵軍。積水依既有水文規則流動，環境影響不分敵我。"},
  sea_tide_gather:{id:"sea_tide_gather",name:"聚潮",category:"MAGIC",power:0,manaCost:18,range:{min:1,max:4},target:"TILE",targetType:"AOE",radius:0,element:"WATER",waterMagic:true,support:false,requiresVision:true,hydrologyTransfer:{mode:"GATHER",volume:2},description:"將相鄰且可供水的水域最多2格體積集中於指定低處，保留原水源、冰層與水域連接；水量依地勢重新分配。"},
  sea_tide_guide:{id:"sea_tide_guide",name:"引流",category:"MAGIC",power:0,manaCost:20,range:{min:1,max:4},target:"TILE",targetType:"AOE",radius:1,element:"WATER",waterMagic:true,support:false,requiresVision:true,hydrologyTransfer:{mode:"GUIDE",volume:3},description:"將相鄰液態水最多3格體積導向指定低地及其低處鄰格，水量守恆並沿既有水文流動。"},
  sea_tide_whirlpool:{id:"sea_tide_whirlpool",name:"小型漩渦",category:"MAGIC",weapon:"staff",power:0,manaCost:16,range:{min:2,max:4},target:"TILE",targetType:"AOE",radius:1,element:"WATER",waterMagic:true,speed:-5,support:false,requiresVision:true,whirlpool:{duration:1,onlyEnemies:true},affixes:["WATER_TERRAIN_CONTROL"],description:"在連通水域生成小型漩渦，牽引敵軍並限制其移動。"},
  nereia_trident_thrust:{description:"以三叉戟突刺敵人。",id:"nereia_trident_thrust",name:"三叉戟突刺",category:"ATTACK",weapon:"trident",power:1.10,range:{min:1,max:2},attackType:"PIERCE",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  nereia_trident_throw:{id:"nereia_trident_throw",name:"三叉戟投擲",description:"投擲三叉戟攻擊遠處敵人，武器無須拾回。",category:"ATTACK",weapon:"trident",power:.8,range:{min:2,max:4},attackType:"PIERCE",attackClass:"RANGED",element:"INHERIT",speed:0,target:"ENEMY",support:false,affixes:[]},
  nereia_water_bullet:{id:"nereia_water_bullet",name:"水彈",description:"發射水彈攻擊敵人，也可鎖定可感知的火源地格滅火。",waterMagic:true,category:"MAGIC",weapon:"trident",power:1.05,manaCost:12,range:{min:2,max:4},attackType:"MAGIC",element:"WATER",speed:0,target:"ENEMY",support:false,affixes:[],waterContact:"RAIN_EVENT",environmentTarget:"BURNING"},
  nereia_whirlpool:{id:"nereia_whirlpool",name:"漩渦",description:"在連通水域生成漩渦，牽引敵軍並限制其移動。",waterMagic:true,category:"MAGIC",weapon:"trident",power:0,manaCost:20,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,speed:-5,support:false,requiresVision:true,element:"WATER",whirlpool:{duration:2,onlyEnemies:true},affixes:["WATER_TERRAIN_CONTROL"]},
  nereia_deep_drag:{id:"nereia_deep_drag",name:"深潛拖拽",description:"下潛時將鄰近敵人拖入足以淹沒其身體的水中；溺水於後續環境結算時生效。",category:"ATTACK",power:0,range:{min:1,max:1},target:"ENEMY",support:false,requirements:{diving:true},utilityAction:{type:"SUBMERGE_ENEMY",consumeTurn:true}},
  sea_cataclysm_tsunami:{id:"sea_cataclysm_tsunami",name:"滅世海嘯",description:"五名同高度、同朝向且相鄰並列的潮汐術士共同施放。每人消耗30 MP及本回合行動，每方每場限一次。巨浪從地圖一端橫掃至另一端，沖退敵軍並注入真實水量，依現有水文退潮。",waterMagic:true,element:"WATER",tsunamiWave:{fullMap:true,formationCount:5,characterId:"sea_tide_mage",crestHeight:2.4,pushDistance:2},category:"MAGIC",power:0,manaCost:30,range:{min:0,max:0},target:"TILE",targetType:"AOE",radius:0,support:false,requiresVision:false,hydrologyFlood:{surfaceRise:1}},
  nereia_tsunami:{id:"nereia_tsunami",name:"海嘯",description:"召喚浪潮沖散敵軍，為被浪潮掃過的友軍提供水盾，並留下真實水量。浪潮受地形阻擋。",waterMagic:true,element:"WATER",tsunamiWave:{width:5},category:"MAGIC",weapon:"trident",power:0,manaCost:28,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,speed:-10,support:false,requiresVision:false,hydrologyFlood:{surfaceRise:1.25},affixes:["WATER_TERRAIN_CONTROL"]},

  cat_dual_slash:{id:"cat_dual_slash",name:"雙匕首連斬",description:"連續斬擊敵人，任一擊造成傷害時施加流血。敵人最多反擊一次。",category:"ATTACK",weapon:"daggers",power:1.0,hitCount:2,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:15,target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}],affixes:[]},
  cat_feral_feast:{id:"cat_feral_feast",name:"獵食狂舞",
    description:"連續攻擊相鄰獵物，流血目標承受額外傷害。獸化滿值才可使用；施放後失去理智，自主行動一次，可能攻擊友軍。",
    category:"ATTACK",weapon:"daggers",power:.72,hitCount:4,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:20,
    target:"ENEMY",support:false,manaCost:0,resourceCosts:{ferality:100},feralUltimate:true,
    requirements:{feralityFull:true},affixes:[]},
  cat_backstab:{description:"突刺敵人，從背後命中時提高傷害。",id:"cat_backstab",name:"背刺",category:"ATTACK",weapon:"daggers",power:1.05,range:{min:1,max:1},attackType:"PIERCE",element:"INHERIT",speed:20,target:"ENEMY",support:false,backstabMultiplier:1.65,affixes:["BACKSTAB"]},
  cat_poison_knife:{description:"投擲淬毒飛刀，使受傷的敵人中毒。",id:"cat_poison_knife",name:"淬毒投擲刀",category:"ATTACK",weapon:"throwing_knife",power:.8,manaCost:12,range:{min:2,max:4},attackType:"PIERCE",attackClass:"RANGED",element:"INHERIT",speed:10,target:"ENEMY",support:false,statusEffects:[{...POISON_STATUS}],affixes:["POISON"]},
  darkelf_smoke:{aiCoverWounded:true,"id":"darkelf_smoke","name":"煙紋法陣","description":"自身周圍一格展開兩回合煙幕。","category":"SPECIAL","power":0,"manaCost":18,"range":{"min":0,"max":0},"target":"SELF","targetType":"SINGLE","radius":1,"support":false,"smokeField":{"duration":2}},
  darkelf_unbind:{"id":"darkelf_unbind","name":"解誓","description":"解除一項敵方增益後施加暗紋。","category":"MAGIC","power":0,"manaCost":26,"range":{"min":2,"max":4},"target":"ENEMY","targetType":"SINGLE","support":false,"dispelChoice":"POSITIVE","effects":[{"type":"DISPEL_POSITIVE",afterDispel:SEVER_MARK}]},
  cat_smoke_bomb:{id:"cat_smoke_bomb",name:"煙霧彈",description:"在自身周圍展開煙幕，掩護範圍內的友軍；離開煙幕或出手會暴露。",category:"SPECIAL",power:0,manaCost:16,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",radius:2,support:false,smokeField:{duration:2}},
  cat_pickpocket:{id:"cat_pickpocket",name:"妙手空空",description:"偷取敵人持有的道具與尚未領取的金幣。每名敵人每場只能成功偷取一次。",category:"SPECIAL",power:0,manaCost:18,range:{min:1,max:1},target:"ENEMY",support:false,utilityAction:{type:"STEAL_LOOT",consumeTurn:true}},
  cat_hide:{description:"進入潛行，消耗本次行動。",id:"cat_hide",name:"潛行",category:"SPECIAL",power:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"ENTER_STEALTH",consumeTurn:true}},

  angel_penitent_slash:{id:"angel_penitent_slash",name:"束罪斬",description:"以雙手巨劍斬擊相鄰敵人。",category:"ATTACK",weapon:"sword",power:1,range:{min:1,max:1},attackType:"SLASH",element:"NONE",target:"ENEMY",support:true},
  angel_redemption:{id:"angel_redemption",name:"赦免",description:"累積三點罪印後展翼。消耗本次行動，保留生命及異常狀態，飛行高度上限一階。",category:"SPECIAL",power:0,manaCost:0,range:{min:0,max:0},target:"SELF",support:false,utilityAction:{type:"SHAPESHIFT",form:"REDEEMED",consumeTurn:true}},
  angel_judicator_thrust:{id:"angel_judicator_thrust",name:"裁翼",description:"長槍擊中飛行敵人並造成生命傷害時，降低其飛行高度一階，不強迫落地。",category:"ATTACK",weapon:"spear",power:1.03,range:{min:1,max:2},attackType:"PIERCE",element:"NONE",verticalReach:2.5,target:"ENEMY",support:false,flightAltitudeReduction:1},
  angel_sentinel_shot:{id:"angel_sentinel_shot",name:"巡天射擊",description:"以長弓射擊敵人。",category:"ATTACK",weapon:"bow",power:1,range:{min:2,max:4},attackType:"SHOT",element:"NONE",target:"ENEMY",support:true},
  angel_soulkeeper_bolt:{id:"angel_soulkeeper_bolt",name:"引魂光",description:"對敵人施放神聖魔法。",category:"MAGIC",weapon:"staff",power:.78,manaCost:0,range:{min:2,max:3},attackType:"MAGIC",element:"HOLY",target:"ENEMY",support:false},
  angel_rescue_wounded:{id:"angel_rescue_wounded",name:"引渡",description:"空運生命不高於一半的相鄰輕裝友軍至合法落點。消耗本次行動，不恢復生命或行動。",category:"SPECIAL",power:0,range:{min:1,max:1},target:"ALLY",support:false,requirements:{notCarrying:true,flying:true},maxTargetHpRatio:.5,utilityAction:{type:"CARRY_ALLY",releaseSkillId:"angel_release_ally",consumeTurn:false}},
  angel_bow_shot:{description:"以長弓射擊敵人。",id:"angel_bow_shot",name:"天使弓射",category:"ATTACK",weapon:"bow",power:1.05,range:{min:2,max:5},attackType:"SHOT",element:"INHERIT",speed:10,target:"ENEMY",support:true,affixes:[]},
  angel_holy_shot:{description:"射出帶有神聖力量的箭矢攻擊敵人。",id:"angel_holy_shot",name:"神聖附魔射擊",category:"MAGIC",weapon:"bow",power:1.15,manaCost:14,range:{min:2,max:5},attackType:"SHOT",attackClass:"RANGED",element:"HOLY",speed:5,target:"ENEMY",support:false,affixes:["HOLY_ENCHANT"]},
  angel_heal:{description:"以神聖魔法治療友軍。",id:"angel_heal",name:"治療魔法",category:"MAGIC",power:0,manaCost:20,range:{min:0,max:4},target:"ALLY",support:false,effects:[{type:"HEAL",amount:80}]},
  angel_lift_drop:{description:"抓起相鄰敵人升空，之後可使用摔落敵人。",id:"angel_lift_drop",name:"升空摔落",category:"ATTACK",power:0,manaCost:20,range:{min:1,max:1},target:"ENEMY",support:false,utilityAction:{type:"CARRY_ENEMY",releaseSkillId:"angel_drop_enemy",consumeTurn:true,minDrop:3}},
  angel_drop_enemy:{description:"將攜帶的敵人摔向合法地格，造成墜落傷害。",id:"angel_drop_enemy",name:"摔落敵人",category:"SPECIAL",power:0,range:{min:0,max:0},displayRangeLabel:"依天使實際飛行範圍",target:"TILE",targetType:"AOE",radius:0,support:false,utilityAction:{type:"RELEASE_CARRIED",mode:"DROP",consumeTurn:true}},
  angel_carry_ally:{description:"搭載一名友軍飛行；搭載後仍可移動。",id:"angel_carry_ally",name:"空運友軍",category:"SPECIAL",power:0,range:{min:1,max:1},displayRangeLabel:"可移動接近／空運依天使移動範圍",target:"ALLY",support:false,requirements:{notCarrying:true},utilityAction:{type:"CARRY_ALLY",releaseSkillId:"angel_release_ally",consumeTurn:false}},
  angel_release_ally:{description:"將搭載的友軍放至合法地格。",id:"angel_release_ally",name:"放下友軍",category:"SPECIAL",power:0,range:{min:0,max:0},displayRangeLabel:"依天使當前可移動範圍",target:"TILE",targetType:"AOE",radius:0,support:false,requirements:{carrying:true},utilityAction:{type:"RELEASE_CARRIED",consumeTurn:true}},
  // This skill owns landing + a temporary, directional four-cell obstruction.
  // The wall is maintained by the grounded angel rather than an invented timer.
  angel_holy_arrow_rain:{id:"angel_holy_arrow_rain",name:"神聖箭雨",
    description:"飛行時射下聖光箭雨，對指定區域敵軍造成純神聖魔法傷害。不消耗武器附魔。",
    category:"MAGIC",power:.95,manaCost:32,range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,
    attackType:"MAGIC",attackClass:"RANGED",offenseStat:"MATK",defenseStat:"MDEF",animationState:"ATTACK",visualAttackType:"SHOT",
    element:"HOLY",requirements:{flying:true},areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT"},
    support:false,affixes:[]},
  angel_holy_wing_barrier:{id:"angel_holy_wing_barrier",name:"聖翼壁障",
    description:"於指定落點展翼，建立前方四格神聖盾牆；阻擋敵軍通行及由牆前射向後方的弓箭與魔法。友軍不受阻擋；離開、起飛或被擊倒時消散。",
    category:"MAGIC",power:0,manaCost:28,range:{min:0,max:5},target:"TILE",targetType:"AOE",radius:0,
    utilityAction:{type:"LAND_WING_BARRIER"},support:false},

  ophi_elven_shot:{id:"ophi_elven_shot",name:"精靈弓射",description:"以精靈長弓射擊敵人。",category:"ATTACK",weapon:"elven_bow",power:1.05,range:{min:2,max:5},attackType:"SHOT",attackClass:"RANGED",element:"INHERIT",speed:5,target:"ENEMY",support:true,affixes:[]},
  ophi_eagle_arc_shot:{id:"ophi_eagle_arc_shot",name:"鷹眼曲射",description:"以曲射攻擊已觀測的敵人；遠距離須由森語植物或老鷹提供視野。",category:"ATTACK",weapon:"elven_bow",power:1.25,manaCost:18,range:{min:2,max:12},attackType:"SHOT",attackClass:"RANGED",element:"INHERIT",speed:-10,target:"ENEMY",support:false,trajectory:"ARC",targeting:{mode:"INDIRECT_OBSERVED",directRange:{min:2,max:6},remoteRange:{min:4,max:12},companionId:"ophi_eagle",observationNetwork:true},affixes:["ARC_SHOT"]},
  ophi_triple_shot:{id:"ophi_triple_shot",name:"疾風三連射",description:"對同一敵人連射，每箭獨立結算命中及傷害。敵人最多反擊一次；目標倒下即停止。",category:"ATTACK",weapon:"elven_bow",power:.66,manaCost:22,range:{min:2,max:5},attackType:"SHOT",attackClass:"RANGED",element:"INHERIT",target:"ENEMY",hitCount:3,speed:0,support:false},
  ophi_backstep_shot:{id:"ophi_backstep_shot",name:"後躍射擊",description:"射擊敵人後向後躍。作為反擊使用時，須完全迴避來襲攻擊才會射擊及後躍。",category:"ATTACK",weapon:"elven_bow",power:.95,manaCost:12,range:{min:1,max:2},attackType:"SHOT",attackClass:"RANGED",element:"INHERIT",target:"ENEMY",backstep:{distance:1},evasiveCounter:true,speed:5,support:false},
  ophi_forest_wrath:{id:"ophi_forest_wrath",name:"森靈之怒",description:"消耗全部森靈之魂，魂量越高威力越強；滿魂時改為範圍魔法，傷害敵軍並治療友軍。",category:"MAGIC",power:1.15,manaCost:24,range:{min:1,max:5},target:"ENEMY",attackType:"MAGIC",element:"NATURE",forestSoulRelease:true,speed:-5,support:false},
  ophi_healing_song:{id:"ophi_healing_song",name:"治癒歌聲",category:"MAGIC",power:0,manaCost:24,forestSoulCast:{cost:6,mpFallback:true},range:{min:0,max:0},target:"SELF",targetType:"SINGLE",speed:-5,support:false,soundMagic:true,tags:["HEALING"],channel:{type:"HEALING_CHANNEL",id:"OPHI_HEALING_SONG",name:"治癒歌聲",duration:3,radius:2,amount:10,rhythm:{manaRestore:5}},description:"歌唱期間持續治療自身及附近友軍。移動、攻擊或進入防禦／迴避／反擊時中斷；待機不會中斷。",affixes:["HEAL_OVER_TIME"]},

  ophi_forest_entangle:{id:"ophi_forest_entangle",name:"森之束縛",description:"束縛存活樹木附近且受到森語觀測的敵人，使其無法移動並持續受傷。",category:"MAGIC",power:0,manaCost:22,forestSoulCast:{cost:6,mpFallback:true},range:{min:1,max:6},target:"ENEMY",targetType:"SINGLE",speed:-5,support:false,targeting:{requiresObservationNetwork:"PLANT",treeProximity:{objectTypes:["TREE"],radius:1,diagonals:true}},effects:[{type:"BUFF",id:"FOREST_ENTANGLED",name:"藤蔓纏繞",classification:"NEGATIVE",duration:2,movementRules:{immobilized:true}},{type:"DAMAGE_OVER_TIME",id:"FOREST_ENTANGLE_DAMAGE",name:"纏繞傷害",classification:"NEGATIVE",amount:18,duration:2}],affixes:["FOREST_CONTROL","DAMAGE_OVER_TIME"]},
  colin_ally_swap:{id:"colin_ally_swap",name:"援護",description:"與相鄰友軍交換位置，雙方均須能站在對方原本的地格。寇林結束行動，友軍行動不變。",category:"SPECIAL",power:0,range:{min:1,max:1},target:"ALLY",support:false,utilityAction:{type:"SWAP_ALLIES",consumeTurn:true}},
  colin_full_shield_defense:{id:"colin_full_shield_defense",name:"大盾防禦",description:"架起大盾，強化格擋與援護能力，阻擋強制位移。維持架勢時無法主動移動，施放後結束行動。",category:"SPECIAL",power:0,range:{min:0,max:0},target:"SELF",speed:-5,support:false,requiresEquipment:"colin_full_body_shield",stance:{type:"FULL_SHIELD_DEFENSE",enhancedGuard:true},effects:[{type:"BUFF",id:"FULL_SHIELD_DEFENSE",name:"大盾防禦",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",movementRules:{immobilized:true},modifiers:{damageTakenMultiplier:.85},collision:{kind:"SHIELD",solid:true,height:3,hardness:4,response:"STOP",impactMultiplier:1.25,priority:90},defenseProfiles:[{id:"full_shield_stance_guard",method:"GUARD",name:"全身大盾架勢",canGuardAlly:true,vs:{SLASH:{damageMultiplier:.25},PIERCE:{damageMultiplier:.30},SHOT:{damageMultiplier:.20},STRIKE:{damageMultiplier:.45},MAGIC:{damageMultiplier:.70}}}]}],affixes:["FULL_SHIELD_DEFENSE"]},
  colin_armor_breaking_strike:{id:"colin_armor_breaking_strike",name:"破甲打擊",description:"以戰錘重擊敵人，破甲並擊退。",category:"ATTACK",weapon:"colin_hammer",power:1.15,range:{min:1,max:1},attackType:"STRIKE",element:"INHERIT",speed:-10,target:"ENEMY",support:false,affixes:["ARMOR_BREAK"],statusEffects:[{type:"DEF_DOWN",value:20,duration:2}],postEffects:[{type:"KNOCKBACK",distance:2}]},
  colin_shield_bash:{id:"colin_shield_bash",name:"盾擊",description:"以大盾撞擊敵人，造成生命傷害時使其暈眩，跳過下一次戰棋行動。",category:"ATTACK",weapon:"colin_hammer",requiresEquipment:"colin_full_body_shield",power:1,range:{min:1,max:1},attackType:"STRIKE",element:"NONE",target:"ENEMY",support:false,statusEffects:[{type:"STUN",id:"STUN",name:"暈眩",classification:"NEGATIVE"}]},

  church_slash:{description:"以騎士長劍斬擊敵人。",id:"church_slash",name:"騎士斬擊",category:"ATTACK",weapon:"sword",power:1,range:{min:1,max:1},attackType:"INHERIT",element:"INHERIT",speed:0,target:"ENEMY",support:false},
  church_heavy_slash:{description:"以重劍斬擊敵人。",id:"church_heavy_slash",name:"重劍斬擊",category:"ATTACK",weapon:"greatsword",power:1.1,range:{min:1,max:1},attackType:"SLASH",element:"INHERIT",speed:-5,target:"ENEMY",support:false},
  church_holy_bolt:{description:"以神聖魔法攻擊敵人。",id:"church_holy_bolt",name:"聖光術",category:"MAGIC",weapon:"staff",power:1,manaCost:12,range:{min:1,max:4},attackType:"MAGIC",element:"HOLY",speed:0,target:"ENEMY",support:true},
  church_bishop_heal:{id:"church_bishop_heal",name:"治癒祈禱",description:"治療友軍。",category:"MAGIC",power:0,manaCost:24,range:{min:0,max:4},target:"ALLY",support:false,effects:[{type:"HEAL",amount:95,aidReceipt:"CHURCH_PRAYER"}]},
  church_bishop_dispel:{id:"church_bishop_dispel",name:"淨化祈禱",description:"淨化友軍的負面狀態。",category:"MAGIC",power:0,manaCost:18,range:{min:0,max:4},target:"ALLY",support:false,effects:[{type:"DISPEL",classification:"NEGATIVE",aidReceipt:"CHURCH_PRAYER"}]},
  templar_holy_slash:{id:"templar_holy_slash",name:"聖劍斬",description:"以聖劍斬擊敵人，附帶無視格擋與抗性的神聖傷害。兩段傷害各自判定暴擊。",category:"ATTACK",weapon:"greatsword",power:1.2,range:{min:1,max:1},attackType:"SLASH",element:"NONE",speed:0,target:"ENEMY",support:false,holyPowerOnHit:1},
  templar_charge:{id:"templar_charge",name:"聖騎衝鋒",description:"選擇突擊敵軍或衝至友軍身旁援護。",category:"ATTACK",weapon:"greatsword",power:1.15,manaCost:16,range:{min:2,max:4},attackType:"SLASH",element:"NONE",speed:5,target:"ENEMY",support:false,approach:{type:"CHARGE",stopDistance:1},holyPowerOnHit:1,postEffects:[{type:"KNOCKBACK",distance:1}],afterUseEffects:[{type:"BUFF",id:"FRONTLINE_STANCE",name:"陣線",classification:"POSITIVE",duration:1,modifiers:{damageTakenMultiplier:.85}}],variants:[{id:"CHARGE_ASSAULT",name:"突擊衝鋒",target:"ENEMY",description:"衝至敵人身旁斬擊，命中時擊退並獲得聖能；施放後獲得陣線防護。",holyPowerOnHit:1,postEffects:[{type:"KNOCKBACK",distance:1}],afterUseEffects:[{type:"BUFF",id:"FRONTLINE_STANCE",name:"陣線",classification:"POSITIVE",duration:1,modifiers:{damageTakenMultiplier:.85}}]},{id:"CHARGE_RESCUE",name:"援護衝鋒",category:"MAGIC",target:"ALLY",attackType:null,element:"NONE",holyPowerOnHit:0,postEffects:[],afterUseEffects:[],description:"衝至友軍身旁並建立生命連結，替其承受攻擊。",effects:[{type:"HP_LINK",id:"TEMPLAR_HP_LINK",name:"生命連結",classification:"POSITIVE",duration:2}]}]},
  templar_holy_shield:{id:"templar_holy_shield",name:"聖盾",description:"立即淨化自身，免疫傷害、負面狀態及強制位移。期間仍可移動、攻擊及援護。",category:"MAGIC",power:0,manaCost:20,range:{min:0,max:0},target:"SELF",support:false,effects:[{type:"BUFF",id:"HOLY_SHIELD",name:"聖盾",classification:"POSITIVE",duration:2,
    durationClock:"FULL_FUTURE_ROUNDS",invulnerable:true,cleanseNegative:true}]},
  templar_healing:{id:"templar_healing",name:"聖光術",description:"治療自身或友軍。",category:"MAGIC",power:0,manaCost:22,range:{min:0,max:3},target:"ALLY",support:false,effects:[{type:"HEAL",amount:65}]},
  templar_verdict:{id:"templar_verdict",name:"裁決",description:"以神聖光刃斬擊敵人；命中時引爆十字聖光，中心敵人承受兩段傷害。",category:"ATTACK",weapon:"greatsword",power:1.2,manaCost:0,resourceCosts:{holyPower:3},range:{min:1,max:3},attackType:"MAGIC",offenseStat:"ATK",element:"HOLY",pureHoly:true,skipInherentMagic:true,speed:0,target:"ENEMY",support:false,verdictCross:{radius:2,blastPower:.8}},
  saint_judgement:{id:"saint_judgement",name:"聖裁",description:"以神聖魔法攻擊敵人，造成生命傷害時消耗信仰。",category:"MAGIC",weapon:"staff",power:1.05,manaCost:12,range:{min:1,max:4},attackType:"MAGIC",element:"HOLY",speed:0,target:"ENEMY",support:true,traitMultipliers:{UNDEAD:2}},
  saint_hero_heal:{id:"saint_hero_heal",name:"治癒祈禱",description:"治療友軍，溢出的治療量轉為等量聖護；聖護破裂時將吸收的傷害轉為信仰。",category:"MAGIC",power:0,manaCost:24,range:{min:0,max:4},target:"ALLY",support:false,tags:["HEALING"],effects:[{type:"HEAL",amount:95,saintHealing:true,overflowShield:{id:"SAINT_OVERHEAL_SHIELD",name:"祈禱聖護"}}]},
  saint_hero_dispel:{id:"saint_hero_dispel",name:"淨化祈禱",description:"淨化並治療友軍；若目標擁有理智，額外恢復理智。",category:"MAGIC",power:0,manaCost:18,range:{min:0,max:4},target:"ALLY",support:false,tags:["PURIFICATION"],effects:[{type:"DISPEL",classification:"NEGATIVE",restoreResource:{key:"sanity",amount:25}},{type:"HEAL",amount:30}]},
  saint_hero_blessing:{id:"saint_hero_blessing",name:"王家祝福",description:"祝福友軍，提高攻擊、魔防及命中。",category:"MAGIC",power:0,manaCost:20,range:{min:0,max:4},target:"ALLY",support:false,tags:["BLESSING"],effects:[{type:"BUFF",id:"ROYAL_BLESSING",name:"王家祝福",classification:"POSITIVE",duration:2,modifiers:{atk:8,matk:8,mdef:10,accuracy:10}}]},
  saint_sanctuary:{id:"saint_sanctuary",name:"聖域",description:"在自身位置建立聖域，僅信仰滿值或歸零時可施放。領域固定於原地，斷崖阻斷蔓延。",category:"MAGIC",power:0,manaCost:32,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",radius:2,speed:-5,support:false,requiresVision:true,sanctuary:{duration:3,healing:{amount:20,purify:true,immuneMagic:true,immuneNegative:true},punishment:{amount:50,element:"HOLY",traitMultipliers:{UNDEAD:2}}}},

  vampire_bleeding_slash:{id:"vampire_bleeding_slash",name:"染血斬",description:"斬擊相鄰敵軍，造成實際生命傷害時施加流血。",category:"ATTACK",weapon:"sword",power:1,range:{min:1,max:1},attackType:"SLASH",element:"NONE",speed:5,target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  vampire_night_blades:{id:"vampire_night_blades",name:"夜影突刺",description:"以雙刃斬擊相鄰敵軍，背襲命中必定暴擊且傷害提高25%；造成生命傷害時施加流血。",category:"ATTACK",weapon:"daggers",power:1,range:{min:1,max:1},attackType:"SLASH",element:"NONE",speed:10,target:"ENEMY",backstabMultiplier:1.25,support:false,statusEffects:[{...BLEEDING_STATUS}]},
  gargoyle_rend:{id:"gargoyle_rend",name:"石爪撕裂",description:"以利爪撕裂相鄰敵軍，可於飛行中攻擊近地目標；造成生命傷害時施加流血。",category:"ATTACK",weapon:"claw",power:1,range:{min:1,max:1},attackType:"SLASH",element:"NONE",verticalReach:2.5,speed:0,target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  vampire_blood_needle:{id:"vampire_blood_needle",name:"血針",description:"以暗屬性魔法攻擊敵軍，造成生命傷害時施加流血。",category:"MAGIC",weapon:"staff",power:.95,manaCost:12,range:{min:2,max:4},attackType:"MAGIC",element:"DARK",speed:-5,target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  vampire_blood_sacrifice:{id:"vampire_blood_sacrifice",name:"血祭",description:"犧牲自身30 HP，為其他受傷血族友軍回復最多60 HP。不可治療自己、石像鬼；自身生命不足以支付時不能施放。",category:"SPECIAL",power:0,range:{min:1,max:3},target:"ALLY",targetType:"SINGLE",support:false,requirements:{minCurrentHp:31},targeting:{faction:"VAMPIRE",trait:"VAMPIRE",notSelf:true,wounded:true},effects:[{type:"HP_TRANSFER",cost:30,amount:60,targetFilter:{relation:"ALLY",faction:"VAMPIRE",trait:"VAMPIRE"}}]},
  seraphina_rending_claw:{id:"seraphina_rending_claw",name:"血刃突刺",description:"以血族細劍突刺敵人，使其流血。",category:"ATTACK",weapon:"rapier",power:1.15,range:{min:1,max:1},attackType:"PIERCE",element:"DARK",speed:15,target:"ENEMY",support:false,statusEffects:[{...BLEEDING_STATUS}]},
  seraphina_blood_drain:{id:"seraphina_blood_drain",name:"血影瞬襲",description:"瞬移至可見敵人背後的合法空格，發動必中攻擊；敵人無法防禦、反擊或由友軍攔截。吸血可回復生命及魔力，並選擇一項合法技能存入血液記憶。",category:"SPECIAL",weapon:"rapier",power:1,manaCost:18,range:{min:1,max:5},target:"ENEMY",attackType:"PIERCE",element:"DARK",speed:15,support:false,bloodShadow:true},
  seraphina_blood_burst:{id:"seraphina_blood_burst",name:"血爆",description:"引爆射程內所有可見的流血敵人，對周圍敵軍造成暗屬性魔法傷害。爆點重疊可多次命中；不移除流血，也不傷害友軍。",category:"SPECIAL",weapon:"rapier",power:1.4,manaCost:0,resourceCosts:{blood:22},range:{min:0,max:1},attackType:"MAGIC",element:"DARK",speed:10,target:"SELF",support:false,bloodBurst:true},
  seraphina_regeneration:{id:"seraphina_regeneration",name:"血之再生",description:"使自身血肉再生，回復生命。",category:"SPECIAL",power:0,manaCost:18,range:{min:0,max:0},target:"SELF",support:false,effects:[{type:"HEAL",amount:80}]},
  water_tentacle:{description:"以觸手攻擊並拖曳敵人。",id:"water_tentacle",name:"觸手拖曳",category:"ATTACK",weapon:"tentacle",power:.95,range:{min:1,max:2},attackType:"STRIKE",element:"WATER",speed:0,target:"ENEMY",support:false,affixes:[],postEffects:[{type:"PULL",distance:2}]},
  tentacle_lash:{description:"以觸手直接打擊敵人。",id:"tentacle_lash",name:"觸手抽擊",category:"ATTACK",weapon:"tentacle",power:.95,range:{min:1,max:2},attackType:"STRIKE",element:"WATER",speed:0,target:"ENEMY",support:false,affixes:[]},
  tentacle_bind:{id:"tentacle_bind",name:"觸手纏繞",category:"ATTACK",weapon:"tentacle",power:.60,range:{min:1,max:2},attackType:"STRIKE",element:"WATER",target:"ENEMY",support:false,statusEffects:[{type:"BUFF",id:"TENTACLE_BIND",name:"觸手纏繞",sourceBound:true,classification:"NEGATIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",movementRules:{immobilized:true},chance:100}],description:"命中後限制移動一回合，巨章死亡時解除。"},
  tentacle_sink:{id:"tentacle_sink",name:"下沉",description:"潛水時將相鄰敵人拖入深水，後續依溺水規則結算。",category:"ATTACK",power:0,range:{min:1,max:1},target:"ENEMY",support:false,requirements:{diving:true},utilityAction:{type:"SUBMERGE_ENEMY",consumeTurn:true}},
  water_ink:{id:"water_ink",name:"噴墨",description:"在相連水域掩護友軍兩回合，不隨風漂移。",category:"SPECIAL",power:0,manaCost:16,range:{min:0,max:0},target:"SELF",targetType:"SINGLE",radius:2,support:false,aiCoverWounded:true,smokeField:{waterOnly:true,duration:2}},

  velsa_arcane_bolt:{id:"velsa_arcane_bolt",description:"發射異界魔彈攻擊敵人。",name:"異界魔彈",category:"MAGIC",weapon:"staff",power:1.05,manaCost:12,range:{min:2,max:4},attackType:"MAGIC",element:"DARK",speed:0,target:"ENEMY",support:true,affixes:["SANITY_SCALING"]},
  velsa_cognitive_corruption:{id:"velsa_cognitive_corruption",description:"使目標陣營的下一個戰棋回合陷入認知幻象，產生已觀測敵人的假象。幻象中的生命傷亡不影響真實戰場，但資源消耗及行動仍有效。",name:"認知污染",category:"MAGIC",weapon:"staff",power:0,manaCost:30,resourceCosts:{sanity:20},range:{min:2,max:4},target:"ENEMY",targetType:"SINGLE",speed:-10,support:false,highDimensional:true,utilityAction:{type:"SCHEDULE_TURN_SIMULATION",mode:"MIRROR_PERCEPTION",durationTurns:1,illusionPool:"OBSERVED_HOSTILES",illusionCount:2},affixes:["HIGH_DIMENSION","COGNITIVE_CORRUPTION"]},
  velsa_space_fold:{id:"velsa_space_fold",description:"傳送至合法空地，無視中途障礙與視線。",name:"空間折疊",category:"SPECIAL",power:0,manaCost:30,resourceCosts:{sanity:10},range:{min:1,max:5},target:"TILE",targetType:"AOE",radius:0,speed:10,support:false,requiresVision:false,highDimensional:true,utilityAction:{type:"WORMHOLE_TRANSIT",entry:"CASTER_TILE",exit:"TARGET_TILE",ignoreIntermediate:true,requireLegalDestination:true,persists:false},affixes:["HIGH_DIMENSION","SPACE_FOLD"]},
  velsa_dimension_collapse:{id:"velsa_dimension_collapse",description:"在指定區域造成暗屬性魔法傷害，中心威力更高。認知失控時可能波及友軍。",name:"維度坍縮",category:"MAGIC",weapon:"staff",power:1.25,manaCost:45,resourceCosts:{sanity:15},range:{min:2,max:5},target:"TILE",targetType:"AOE",radius:2,attackType:"MAGIC",element:"DARK",speed:-15,support:false,highDimensional:true,areaDamage:{mode:"MAGIC_POWER",centerMultiplier:1.35,relation:"ENEMY"},affixes:["HIGH_DIMENSION","SANITY_SCALING","DIMENSION_COLLAPSE"]},
  velsa_existence_breakdown:{id:"velsa_existence_breakdown",description:"以強力暗屬性魔法攻擊敵人。",name:"存在崩解",category:"MAGIC",weapon:"staff",power:1.75,manaCost:55,resourceCosts:{sanity:20},range:{min:2,max:5},attackType:"MAGIC",element:"DARK",speed:-20,target:"ENEMY",support:false,highDimensional:true,affixes:["HIGH_DIMENSION","SANITY_SCALING","EXISTENCE_BREAKDOWN"]}
};
export const PASSIVES={
  WOLFKIN_MOON_FURY:{id:"WOLFKIN_MOON_FURY",name:"月相狂化",category:"PASSIVE",description:"夜晚依月相提高爪擊威力，新月0%、眉月／殘月3%、弦月10%、凸月16%、滿月20%。滿月時移動力+1。",moonPower:{skillId:"beast_wolf_claw",maxRatio:.20},moonMovement:{phase:"FULL",bonus:1,id:"WOLFKIN_FULL_MOON_MOVE"}},
  BOARKIN_MUD_WALK:{id:"BOARKIN_MUD_WALK",name:"踏泥",category:"PASSIVE",description:"泥濘地格基礎移動成本降至1；積雪及其他地形照原規則。"},
  WOLFKIN_PACK_HUNT:{id:"WOLFKIN_PACK_HUNT",name:"群獵",category:"PASSIVE",description:"主動近戰時，若另一名可合法接敵的獸族友軍在目標的不同相鄰方向，命中率增加10點，不疊加。",packHunt:{accuracyBonus:10,faction:"BEAST"}},
  WOLFKIN_BLOOD_TRAIL:{id:"WOLFKIN_BLOOD_TRAIL",name:"血跡追蹤",category:"PASSIVE",description:"只要己方有狼人存活在場，所有流血敵軍皆顯示當前格位血跡；不揭露模型或取得視野，不能直接鎖定攻擊。"},
  CHURCH_BLESSED_BLADE:{id:"CHURCH_BLESSED_BLADE",name:"受祝劍",category:"PASSIVE",description:"主教有效治療或淨化後，下一次斬擊附加18%主教魔攻的聖屬性魔法傷害；未命中亦消耗。祝福不疊加，持續1完整回合。",aidReceiveRules:[{receipt:"CHURCH_PRAYER",types:["HEAL","DISPEL"],sourceCharacterId:"church_bishop",effect:{type:"BUFF",id:"CHURCH_BLESSED_BLADE_READY",name:"受祝劍",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",nextAttackInherentMagic:{element:"HOLY",power:.18,scaleDefenseWithPower:true},nextAttackSkillId:"church_slash"}}]},
  CHURCH_OATH_GUARD:{id:"CHURCH_OATH_GUARD",name:"守誓",category:"PASSIVE",description:"成功援護友軍並實際承受生命傷害時獲得誓印。主教有效治療後消耗誓印並獲得15點護盾，已有守誓護盾或聖女祈禱聖護時不獲得新盾；誓印、護盾各持續1完整回合，不疊加。",guardRules:{afterInterceptEffects:[{type:"BUFF",id:"CHURCH_OATH_MARK",name:"誓印",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",requiresHpLoss:true,onceWhilePresent:true}]},aidReceiveRules:[{receipt:"CHURCH_PRAYER",types:["HEAL"],sourceCharacterId:"church_bishop",requiresEffect:"CHURCH_OATH_MARK",unlessEffects:["CHURCH_OATH_WARD","SAINT_OVERHEAL_SHIELD"],consumeEffect:"CHURCH_OATH_MARK",effect:{type:"SHIELD",id:"CHURCH_OATH_WARD",name:"守誓護盾",classification:"POSITIVE",amount:15,duration:1,durationClock:"FULL_FUTURE_ROUNDS"}}]},
  RED_DRAGON_FIRE_SCALES:{id:"RED_DRAGON_FIRE_SCALES",name:"熔火龍鱗",category:"PASSIVE",description:"免疫火屬性傷害、燃燒與熔岩。物理傷害、流血與中毒仍有效。",damageTakenRules:[{elements:["FIRE"],multiplier:0}],statusWards:["BURN"]},
  ANCIENT_BARK:{id:"ANCIENT_BARK",name:"古樹之軀",category:"PASSIVE",description:"火與雷傷害提高50%，自然傷害減半；穿刺、射擊、鈍擊減傷30%、40%、20%。雷擊有機率引燃樹身，潮濕降低起火機率。",damageTakenRules:[{elements:["FIRE","THUNDER"],multiplier:1.5},{elements:["NATURE"],multiplier:.5},{attackTypes:["PIERCE"],multiplier:.7},{attackTypes:["SHOT"],multiplier:.6},{attackTypes:["STRIKE"],multiplier:.8}],elementIgnition:{FIRE:1,THUNDER:.5,duration:3,amount:12,wetMultiplier:.25},physicalDefenseBonusRatio:.15},
  ANCIENT_ROOTS:{id:"ANCIENT_ROOTS",name:"大地滋養",category:"PASSIVE",description:"在森林中每回合恢復5%最大生命；燃燒時停止恢復。免疫擊退。",terrainRegeneration:{terrains:["FOREST"],maxHpRatio:.05,blockedStatus:"BURN"},immunities:["KNOCKBACK"]},
  DEMON_CURSE_HUNTER:{"id":"DEMON_CURSE_HUNTER","name":"詛咒獵殺","category":"PASSIVE","description":"對帶有詛咒的敵人發動近戰武器攻擊時，直接物理傷害提高25%。","targetDamageRules":[{"skillCategory":"ATTACK","attackClass":"MELEE","requiresEffectTag":"CURSE","multiplier":1.25}]},
  DEMON_CURSE_TRACKER:{id:"DEMON_CURSE_TRACKER",name:"詛咒追蹤",category:"PASSIVE",description:"撕咬帶有有效詛咒的敵人時，命中評值提高10；詛咒解除即失效。",targetAccuracyRules:[{skillId:"demon_hound_bite",skillCategory:"ATTACK",attackClass:"MELEE",requiresEffectTag:"CURSE",accuracyBonus:10}]},
  DEMON_BLOOD_SCENT:{"id":"DEMON_BLOOD_SCENT","name":"血腥追獵","category":"PASSIVE","description":"撕咬生命不高於35%的敵人時，直接物理傷害提高25%。","targetDamageRules":[{"skillCategory":"ATTACK","attackClass":"MELEE","maxTargetHpRatio":0.35,"multiplier":1.25}]},
  DEMON_SUMMON:{id:"DEMON_SUMMON",name:"惡魔召喚",category:"PASSIVE",description:"首次部署後，手牌獲得兩張惡魔衛士卡。"},
  SOUL_RETURN:{id:"SOUL_RETURN",name:"靈魂歸還",category:"PASSIVE",description:"自己召喚的惡魔死亡時回復魔力。",summonDeathMana:24},
  RHYTHM:{id:"RHYTHM",name:"律動",category:"PASSIVE",songResonance:true,
    description:"受到治癒歌聲、海洋之歌或聖歌影響時，分別獲得額外魔力、迴避或下一次劍舞的神聖傷害。"},
  STAGE_FOCUS:{id:"STAGE_FOCUS",name:"舞台焦點",category:"PASSIVE",
    description:"與單一敵人近身交戰時提高迴避；其他敵人貼近時失效。",duelEvasionBonus:10},
  STANDING_OVATION:{id:"STANDING_OVATION",name:"滿堂喝采",category:"PASSIVE",
    description:"完成劍舞、返舞、死亡之舞擊殺或有效鼓舞／淨化時獲得聲望。聲望不會衰退或因舞技消耗。"},
  ALCHEMIST_GATHERING:{id:'ALCHEMIST_GATHERING',name:'行路採集',category:'PASSIVE',
    description:"移動經過素材來源時自動採集，每個來源每場限一次；必得普通素材，另有 30% 機率取得高品質素材。採集不消耗地形或累積紋路。"},
  AVRESHI_NATURE_STRIKE:{id:"AVRESHI_NATURE_STRIKE",name:"自然附擊",category:"PASSIVE",description:"普通攻擊命中時附帶自然魔法傷害。",natureBasicPower:.45},
  AVRESHI_WOUND_INFECTION:{id:"AVRESHI_WOUND_INFECTION",name:"傷口感染",category:"PASSIVE",description:"獵豹撲咬、撕咬、爪擊及撕碎造成生命傷害時，有機率使傷口感染。感染與流血可並存，重複感染刷新時間。",infection:{chance:.3,duration:3,damagePerTurn:10}},

  MAGDA_BATTLE_HUNGER:{id:'MAGDA_BATTLE_HUNGER',name:'嗜戰',category:'PASSIVE',
    description:"擊殺敵人時獲得憤怒；耗怒技能擊殺時，返還該次技能消耗的憤怒，每次施放限返還一次。"},
  MAGDA_GIANT_STRENGTH:{id:'MAGDA_GIANT_STRENGTH',name:'巨人之力',category:'PASSIVE',
    description:"提高對暈眩、恐懼、束縛及定身的抵抗，並降低強制位移的影響。",
    controlResistanceTypes:['STUN','FEAR','ROOT','ENTANGLED','IMMOBILIZE'],
    displacementResistance:true},
  ANGEL_ATONEMENT:{id:"ANGEL_ATONEMENT",name:"代償",category:"PASSIVE",description:"替友軍援護且實際承受敵方生命傷害時獲得一點罪印，每次敵方戰鬥行動至多一次。三點解鎖赦免，不因盾牌吸收、召喚物或反擊重複累積。",interceptionResource:{key:"redemption",amount:1}},
  ANGEL_SKY_WATCH:{id:"ANGEL_SKY_WATCH",name:"巡天",category:"PASSIVE",description:"飛行高度每提高一階，可視距離增加一格。仍受地形、天候與視線限制。"},
  GUARDIAN_INSTINCT:{description:"可為相鄰友軍援護格擋，替其承受攻擊。",id:"GUARDIAN_INSTINCT",name:"守護本能",category:"PASSIVE",defenseProfiles:[{id:"guardian_instinct_guard",method:"GUARD",name:"守護本能",canGuardAlly:true,vs:{SLASH:{damageMultiplier:.70},PIERCE:{damageMultiplier:.75},SHOT:{damageMultiplier:.70},STRIKE:{damageMultiplier:.80},MAGIC:{damageMultiplier:.90}}}]},
  GUARD_ALLY:{description:"可為相鄰友軍援護格擋，替其承受攻擊。",id:"GUARD_ALLY",name:"援護防禦",category:"PASSIVE",defenseProfiles:[{id:"guard_ally",method:"GUARD",name:"援護防禦",canGuardAlly:true,vs:{SLASH:{damageMultiplier:.65},PIERCE:{damageMultiplier:.70},SHOT:{damageMultiplier:.60},STRIKE:{damageMultiplier:.75},MAGIC:{damageMultiplier:.90}}}]},
  DARK_ELF_SEVER:{primaryContact:{weaponKind:"SWORD",flank:true,consumeForRearSuppression:SEVER_MARK.id,aiBonus:.2},"id":"DARK_ELF_SEVER","name":"斷援","description":"側背斬擊消耗暗紋，阻止這次方陣後排援擊。","category":"PASSIVE"},
  DARK_ELF_IMPRINT:{primaryContact:{weaponKind:"KNIFE",flank:true,onHpLoss:SEVER_MARK},"id":"DARK_ELF_IMPRINT","name":"拓印","description":"側背近身獵殺造成生命損失時施加暗紋，視野減少2。","category":"PASSIVE"},
  DARK_ELF_HEX:{primaryContact:{weaponKind:"BOW",onHpLoss:SEVER_MARK},"id":"DARK_ELF_HEX","name":"蝕目箭","description":"弓射造成生命損失時施加暗紋，視野減少2。","category":"PASSIVE"},
  SHIELD_PHALANX:{id:"SHIELD_PHALANX",name:"盾槍聯防",category:"PASSIVE",description:"同高度、同朝向的重甲盾兵橫向相連時，每多一人正面物防提高25%，最多75%，不提高攻擊。可援護同列槍兵及其後方弓手、法師。正面格擋成功時，後排在自身射程內反擊；遠程攻擊可由弓手、法師直接還擊，不要求槍兵出手。近戰合擊、射程、命中、傷害與行動消耗均沿用原技能。",formationRules:{id:"PHALANX_SHIELD",family:"PHALANX",skillId:"heavy_slash",weaponKind:"SWORD",requiredArmorTypes:["HEAVY","SHIELD"],memberBonus:.25,maxBonus:.75,independentRear:true,rearFacingRequired:true,guardSupport:true,rearSkills:[{characterId:"imperial_spearman",skillId:"thrust",weaponKind:"POLEARM"}],rangedRearSkills:[{characterId:"imperial_archer",skillId:"imperial_bow_shot",weaponKind:"BOW"},{characterId:"imperial_mage",skillId:"magic_bolt",weaponKind:"STAFF"}]}},
  SWORDSMAN:{description:"目前無額外戰鬥效果。",id:"SWORDSMAN",name:"劍術",category:"PASSIVE"},
  POLEARM:{id:"POLEARM",name:"方陣",category:"PASSIVE",description:"同高度的同陣營槍兵橫向相連時，正面攻擊及物防每多一人提高25%，最多75%。主動突刺時，符合射程且尚可行動的鄰兵自動轉向並合擊。緊鄰前排正後方的帝國弓手、法師可分別射擊、施法支援；各自判定命中、傷害並消耗行動及資源。正面近戰反擊也可觸發；防禦須保持同面向。",formationRules:{id:"PHALANX",skillId:"thrust",weaponKind:"POLEARM",memberBonus:.25,maxBonus:.75,rearSkills:[{characterId:"imperial_archer",skillId:"imperial_bow_shot",weaponKind:"BOW"},{characterId:"imperial_mage",skillId:"magic_bolt",weaponKind:"STAFF"}]}},
  ARCHERY:{description:"目前無額外戰鬥效果。",id:"ARCHERY",name:"弓術",category:"PASSIVE"},
  HEAVY_STRIKE:{description:"目前無額外戰鬥效果。",id:"HEAVY_STRIKE",name:"重擊",category:"PASSIVE"},
  ARCANE_TRAINING:{description:"目前無額外戰鬥效果。",id:"ARCANE_TRAINING",name:"魔導",category:"PASSIVE"},
  CENTAUR_CHARGE:{id:"CENTAUR_CHARGE",name:"奔蹄",category:"PASSIVE",description:"人馬可獨立衝鋒，依地形與助跑累積衝擊力；不可與其他人馬或帝國騎兵集體合擊。",chargeFormationRules:{id:"CENTAUR_SOLO",skillId:"beast_centaur_charge",impactSkillId:"cavalry_trample",membership:"SINGLE",momentumPower:.1,maxPowerBonus:.5,forcePerMomentum:2,maxForce:3}},
  RIDING:{description:"相鄰同向騎兵可集體衝鋒。每騎依行進與地形阻力累積衝擊；同時傷及同一大型敵軍時合力破陣。單騎無法突破重型敵軍。",id:"RIDING",name:"騎乘",category:"PASSIVE",chargeFormationRules:{id:"CAVALRY_LINE",skillId:"cavalry_charge",impactSkillId:"cavalry_trample",momentumPower:.1,maxPowerBonus:.5,forcePerMomentum:2,maxForce:3}},
  FIRST_SWORD:{id:"FIRST_SWORD",name:"天下第一劍",category:"PASSIVE",description:"與相鄰敵人一對一決鬥時，單體劍技優先出手。雙方均不得有其他敵人相鄰。",duelRules:{attackClass:"MELEE",weaponKind:"SWORD",targetType:"SINGLE",initiative:"FIRST",defenseIgnoreRatio:null}},
  LEON_EXEMPLAR:{id:"LEON_EXEMPLAR",name:"\u6977\u6a21",category:"PASSIVE",description:"\u96f7\u6602\u5728\u5834\u6642\uff0c\u6240\u6709\u53cb\u65b9\u5e1d\u570b\u528d\u5175\u7372\u5f97\u6fc0\u52f5\uff1a\u7269\u7406\u653b\u64ca\u529b+10%\u3001\u62db\u67b6\u7387+10\u500b\u767e\u5206\u9ede\u3002\u4e0d\u9650\u8ddd\u96e2\uff0c\u4e0d\u758a\u52a0\uff0c\u4e0d\u53ef\u9a45\u6563\uff1b\u96f7\u6602\u96e2\u5834\u6216\u9663\u4ea1\u5247\u89e3\u9664\u3002",rosterSourceAura:{recipientCharacterIds:["imperial_swordsman"],effect:{type:"BUFF",id:"LEON_INSPIRED",name:"\u6fc0\u52f5",classification:"POSITIVE",undispellable:true,modifiers:{combatStatMultipliers:{atk:1.10},parryChanceBonus:10}}}},
  OFFENSE_DEFENSE_UNITY:{id:"OFFENSE_DEFENSE_UNITY",name:"攻守一體",category:"PASSIVE",description:"成功招架或完全迴避攻擊後，若敵人在反擊射程內，立即反擊一次。反擊不會再次觸發此效果。",counterOnDefense:{methods:["PARRY","EVADE"],selection:"BEST_ARMOR_MATCH"}},
  HUNTER_OF_THE_EDGE:{id:"HUNTER_OF_THE_EDGE",name:"林邊的獵人",category:"PASSIVE",description:"在森林中提高命中與迴避，並忽略森林移動成本。",terrain:"FOREST",terrainTraits:["FOREST_WALK"],modifiers:{accuracy:10,evasion:10}},
  HERETIC:{id:"HERETIC",name:"魔力回收",description:"破術成功解除敵人增益或聖翼壁障時回復魔力，每次施放限一次。",category:"PASSIVE",dispelManaRefund:6},
  AMBUSH:{description:"在森林中使用弓箭時提高攻擊威力與出手速度。",id:"AMBUSH",name:"伏擊",category:"PASSIVE",terrain:"FOREST",weaponKind:"BOW",powerMultiplier:1.20,speedBonus:20},
  PERFECT_GENOME_5V:{description:"目前無額外戰鬥效果。",id:"PERFECT_GENOME_5V",name:"純種舊人類",category:"PASSIVE"},
  NO_CHANT:{description:"魔法技能的負出手速度修正視為零。",id:"NO_CHANT",name:"無詠唱",category:"PASSIVE",magicNegativeSpeedAsZero:true},
  MANA_SENSE:{id:"MANA_SENSE",name:"魔力感知",category:"PASSIVE",description:"每回合在可抵達處生成隱藏魔力井；友軍進入可回復魔力，敵軍無法感知或吸收。"},
  CAPTAIN_HIGHEST_AUTHORITY:{description:"己方回合結束時額外抽牌。",id:"CAPTAIN_HIGHEST_AUTHORITY",name:"最高艦長權限",category:"PASSIVE",turnEndEffect:{type:"DRAW",count:1}},
  SEA_AMPHIBIOUS:{id:"SEA_AMPHIBIOUS",name:"水域適應",category:"PASSIVE",description:"可在陸地與水域行動，不承受一般游泳溺水懲罰；液態水深至少0.25時，水域移動每格消耗2/3，蟹衛為4/5；實冰不加成。"},
  SEA_WATER_AMBUSH:{id:"SEA_WATER_AMBUSH",name:"水中突襲",category:"PASSIVE",requiresLiquidWater:true,modifiers:{speed:12},description:"在有效液態水域作戰時，戰鬥速度提高12。"},
  SEA_DEEP_MUSTER:{id:"SEA_DEEP_MUSTER",name:"深海集結",category:"PASSIVE",deepWaterDeployment:true,description:"可部署於我方目前可見、符合游泳深度且未被佔據的水域；本回合待命。能潛水者由水下登場。"},
  SEA_SHELL_ARMOR:{id:"SEA_SHELL_ARMOR",name:"堅硬甲殼",category:"PASSIVE",description:"受到斬擊或射擊時減少15%傷害；仍受打擊和穿刺的原有護甲剋制。",damageTakenRules:[{attackTypes:["SLASH","SHOT"],multiplier:.85}]},
  DEEP_SEA_PHYSIQUE:{id:"DEEP_SEA_PHYSIQUE",name:"深海體魄",category:"PASSIVE",description:"降低受到的近戰傷害。",damageTakenRules:[{attackClass:"MELEE",multiplier:.70}]},
  SEA_SOVEREIGN:{id:"SEA_SOVEREIGN",name:"王者",category:"PASSIVE",description:"部署時使中立深潭巨章加入我方，並取得其洪水卡牌。",encounterDominion:{monsterIds:["water_lurker"],fromTeams:["N"],grantEncounterRewards:true}},
  FELINE_NIGHT_VISION:{id:"FELINE_NIGHT_VISION",name:"貓眼夜視",category:"PASSIVE",description:"提高夜間視野，無法穿透遮蔽物。",nightVision:{rangeBonus:2,maxRange:7}},
  ABYSSAL_NIGHT_VISION:{id:"ABYSSAL_NIGHT_VISION",name:"深海夜視",category:"PASSIVE",description:"提高夜間視野，無法穿透遮蔽物。",nightVision:{rangeBonus:3,maxRange:8}},
  WILD_INSTINCT:{id:"WILD_INSTINCT",name:"野性本能",category:"PASSIVE",description:"每損失25%生命，物攻提高10%，最高30%。回復生命時同步回降。",missingHealthAttack:{step:.25,bonus:.1,cap:.3}},
  WILD_CLIMB:{id:"WILD_CLIMB",name:"野性攀躍",category:"PASSIVE",description:"可攀上兩階高差，並跳下任意高度的合法地格，不受墜落傷害。",...FELINE_MOBILITY},
  HUNT_WOUNDS:{id:"HUNT_WOUNDS",name:"追獵",category:"PASSIVE",description:"全圖標記自己造成流血的敵軍位置。流血解除即消失，不提供視野或鎖定。",ownBloodTrail:true},
  POWERFUL_JAWS:{id:"POWERFUL_JAWS",name:"強力下顎",category:"PASSIVE",description:"撕咬對重甲由85%提高至115%，盾牌效果不變。",armorTierOverride:{skillId:"lion_bite",profile:"FANGS",armor:"HEAVY",tier:1}},
  FELINE_BODY:{id:"FELINE_BODY",name:"貓族體態",category:"PASSIVE",description:"可攀上兩階高差，並跳下任意高度的合法地格，不受墜落傷害。",...FELINE_MOBILITY},
  CAT_FERALITY:{id:"CAT_FERALITY",name:"獵食本能",category:"PASSIVE",
    description:"背刺、雙匕首命中、主動迴避及擊殺累積獸化；獸化提高近戰傷害。滿值解鎖獵食狂舞，施放後才會暴走。"},
  CAT_OPENING_STEALTH:{id:"CAT_OPENING_STEALTH",name:"夜行潛伏",category:"PASSIVE",description:"部署時進入潛行。出手或被近距離偵測時暴露，仍會受到範圍攻擊。",openingEffects:[{id:"STEALTH",type:"STEALTH",classification:"POSITIVE",detectionRange:1}]},

  AVRESHI_NATURE_DOMINION:{id:"AVRESHI_NATURE_DOMINION",name:"自然共鳴",category:"PASSIVE",description:"部署時使現存的中立遠古樹人加入我方，並取得古樹之心。不觸發討伐回復。已歸屬的樹人不會被再次招募。",encounterDominion:{monsterIds:["ancient_treant"],fromTeams:["N"],grantEncounterRewards:true}},
  AVRESHI_BARKSKIN:{id:"AVRESHI_BARKSKIN",name:"樹皮術",category:"PASSIVE",description:"所有形態的物理防禦提高。",physicalDefenseBonusRatio:.20},
  ELVEN_PATHFINDER:{id:"ELVEN_PATHFINDER",name:"山林之民",category:"PASSIVE",description:"忽略森林及山地的額外移動成本。",terrainTraits:["FOREST_WALK","MOUNTAIN_WALK"]},
  ELF_HIGH_POINT:{id:"ELF_HIGH_POINT",name:"制高點",category:"PASSIVE",description:"對實際高度較低的敵人以弓直射時，最大射程增加1格；觀測曲射除外。",downhillRange:{attackType:"SHOT",weaponKind:"BOW",bonus:1}},
  ELF_FOREST_AMBUSH:{id:"ELF_FOREST_AMBUSH",name:"林間伏擊",category:"PASSIVE",description:"立足於有活樹的森林格作戰時，戰鬥速度提高12。",terrain:"FOREST",requiresLivingTree:true,requiresGroundContact:true,modifiers:{speed:12}},
  ELF_FOREST_CONCEALMENT:{id:"ELF_FOREST_CONCEALMENT",name:"林間隱蔽",category:"PASSIVE",description:"在有活樹的森林格自動隱蔽，出手或離開後解除；攻擊後下個己方回合才重新隱蔽。",terrainStealth:{id:"ELF_FOREST_STEALTH",terrain:"FOREST",requiresLivingTree:true,detectionRange:1}},
  ELF_BEAR_COORDINATION:{id:"ELF_BEAR_COORDINATION",name:"獸衛協同",category:"PASSIVE",description:"熊掌重擊或反擊時，附近有合法射程且尚未行動的精靈遊俠可消耗自身行動援護。",coordinatedSupport:{skillId:"elf_bear_maul",allyPassive:"ELF_BEAR_ARCHER",allyDistance:2,attackType:"SHOT"}},
  ELF_BEAR_ARCHER:{id:"ELF_BEAR_ARCHER",name:"獸衛援射",category:"PASSIVE",description:"距離熊形幻獸者2格內，可在其重擊時援護射擊。"},
  FOREST_LANGUAGE:{id:"FOREST_LANGUAGE",name:"森語",category:"PASSIVE",description:"存活的樹木與灌木提供周圍視野並揭露潛行敵人，不需連接或靠近奧菲。",observationNetworks:[{tag:"PLANT",objectTypes:["TREE","BUSH"],connectivity:"INDEPENDENT",nodeVisionRange:1,nodeDistance:"CHEBYSHEV",ignoreEnvironmentBlockers:true,revealStealth:true}]},
  FOREST_CHILD:{id:"FOREST_CHILD",name:"森之子",category:"PASSIVE",description:"部署時使現存的中立森林野獸加入我方，不額外取得擊敗獎勵。",encounterDominion:{families:["FOREST_BEAST"],fromTeams:["N"],grantEncounterRewards:false}},
  FOREST_SOUL_RESONANCE:{id:"FOREST_SOUL_RESONANCE",name:"森靈共鳴",category:"PASSIVE",description:"部署後植物孕育森靈之魂，靠近時自動收集。滿魂時弓箭附帶自然魔法傷害；治癒歌聲與森之束縛優先消耗魂量。",forestSoul:{naturePower:.45}},
  EAGLE_SHARED_VISION:{id:"EAGLE_SHARED_VISION",name:"鷹眼共享",category:"PASSIVE",description:"共享在場老鷹的視野，老鷹被擊落後失效。",companionRules:{sharedVision:true}},
  COLIN_LAST_LINE:{id:"COLIN_LAST_LINE",name:"最後防線",category:"PASSIVE",description:"每場一次，援護格擋受到致命傷害時保留 1 HP。後續攻擊仍可能使寇林死亡。"},
  COLIN_SHIELD_MASTERY:{id:"COLIN_SHIELD_MASTERY",name:"大盾活用",category:"PASSIVE",description:"大盾可作為友軍台階（跨越額外一階高差）、盾舟、雪地下坡及冰面滑橇，並搭載一名輕甲友軍。作為舟艇、滑橇或載具時，無法使用盾牌格擋、援護格擋、盾擊、大盾防禦或台階。"},
  STRONG_PHYSIQUE:{id:"STRONG_PHYSIQUE",name:"強健體魄",category:"PASSIVE",description:"免疫擊退。",immunities:["KNOCKBACK"]},
  RANGER_COMMANDER:{id:"RANGER_COMMANDER",name:"遊俠隊長",category:"PASSIVE",description:"可援護附近友軍的攻擊，並提供指揮範圍供指揮技能使用。",supportRules:{allyDistance:2},commandRadius:3},
  RANGER_STEADY:{id:"RANGER_STEADY",name:"臨陣不亂",category:"PASSIVE",description:"提高指揮範圍內友軍及自身抵抗新負面狀態的機率。",commandStatusResistance:25},
  FERVOR:{id:"FERVOR",name:"狂熱",category:"PASSIVE",description:"聖劍斬任一段傷害暴擊時，對存活目標追加一次聖劍斬；追加攻擊不再觸發狂熱或累積聖能。",followupOnCritical:{skillId:"templar_holy_slash"}},
  VENGEANCE:{id:"VENGEANCE",name:"復仇",category:"PASSIVE",description:"自身或受援護的友軍被命中時，標記攻擊者。下一次命中該敵人時提高傷害並消耗標記；重複標記刷新時間。",seal:{id:"VENGEANCE_SEAL",duration:2,damageMultiplier:1.25}},
  STIGMATA:{id:"STIGMATA",name:"聖痕",category:"PASSIVE",description:"治療、淨化及祝福為友軍留下恩寵，抵消下一次可防禦的負面狀態。治癒祈禱或聖裁暴擊時返還部分魔力。",criticalManaRefund:{skillIds:["saint_hero_heal","saint_judgement"],ratio:.5},skillTriggers:[{whenTags:["HEALING","PURIFICATION","BLESSING"],relations:["SELF","ALLY"],effect:{type:"BUFF",id:"GRACE",name:"恩寵",classification:"POSITIVE",duration:2,negativeEffectGuard:{charges:1}}}]},
  BLOOD_PACT:{id:"BLOOD_PACT",name:"血之契約",category:"PASSIVE",description:"己方有存活在場的血族英雄時六維各提高3；不疊加，英雄離場解除，不回復生命。",rosterAura:{requiresHeroFaction:"VAMPIRE",effect:{type:"ATTRIBUTE_MODIFIER",id:"BLOOD_PACT_ACTIVE",name:"血之契約",classification:"POSITIVE",undispellable:true,values:{str:3,agi:3,int:3,wil:3,vit:3,luk:3}}}},
  BLOOD_HUNT:{id:"BLOOD_HUNT",name:"獵食",category:"PASSIVE",description:"夜晚可視距離增加2格、移動力增加1；白天解除。",nightVision:{rangeBonus:2,maxRange:8},timeOfDayEffect:{timeOfDay:"NIGHT",effect:{type:"BUFF",id:"BLOOD_HUNT_ACTIVE",name:"獵食",classification:"POSITIVE",undispellable:true,modifiers:{move:1}}}},
  BLOOD_THIRST:{id:"BLOOD_THIRST",name:"鮮血渴望",category:"PASSIVE",description:"對已流血敵軍造成的直接傷害提高20%，並回復實際生命傷害的25%；不因多重流血疊加。",targetDamageRules:[{requiresEffectId:"BLEEDING",includeMagic:true,multiplier:1.2}],directDamageRecovery:{requiresEffectId:"BLEEDING",healRatio:.25}},
  VAMPIRE_NIGHT_STEALTH:{id:"VAMPIRE_NIGHT_STEALTH",name:"夜影潛行",category:"PASSIVE",description:"入夜自動隱蔽；出手或被鄰近敵軍偵測成功即解除，全隊可依正常射程攻擊。下個己方夜晚回合重新隱蔽。",nightStealth:{id:"VAMPIRE_NIGHT_STEALTH",detectionRange:1,revealOnDetect:true}},
  GARGOYLE_STONE_BODY:{id:"GARGOYLE_STONE_BODY",name:"石像之軀",category:"PASSIVE",description:"石像鬼不會流血或吸血；落地時物防提高25%，起飛時解除。",statusWards:["BLEEDING"],verticalModeEffect:{mode:"GROUND",effect:{type:"BUFF",id:"GARGOYLE_STONE_GUARD",name:"石化防守",classification:"POSITIVE",undispellable:true,modifiers:{combatStatMultipliers:{def:1.25}}}}},
  PATIENT:{id:"PATIENT",name:"病患／血能覺醒",category:"PASSIVE",description:"造成直接生命傷害及自身施加的流血傷害時累積血能。滿值立即覺醒 5V；覺醒攻擊可投入血能增傷，血盾在普通護盾後吸收外部傷害，不抵擋持續傷害、溺水或窒息。血能歸零且行動結束後解除覺醒；血液記憶保留至戰鬥結束。",bloodRestoration:{grade:"5V",values:{str:20,agi:20,int:20,wil:20,vit:20}}},
  NIGHT_VEIL:{id:"NIGHT_VEIL",name:"夜色隱蔽",category:"PASSIVE",description:"入夜時潛行，出手或靠近敵人後暴露；下一個己方回合若仍是夜晚則再次潛行。提高夜視。",nightStealth:{id:"NIGHT_VEIL",detectionRange:1},nightVision:{rangeBonus:4,maxRange:10}},
  INCOMPLETE_HIGH_DIMENSION_CORRUPTION:{id:"INCOMPLETE_HIGH_DIMENSION_CORRUPTION",name:"不完全污染",category:"PASSIVE",description:"理智越低，魔法傷害越高，但也越可能誤傷友軍。單體攻擊可能偏向合法友軍，維度坍縮可能波及範圍內友軍。",sanityMisfire:{maxChance:.25}},
  COGNITIVE_BACKLASH:{id:"COGNITIVE_BACKLASH",name:"認知反噬",category:"PASSIVE",description:"因認知失控造成友軍生命損失時，按傷害回復魔力，不超過本次施放消耗；每次施放限一次。",friendlyFireManaReturn:{hpLossRatio:.25}}
};
export const SkillDatabase=(()=>{
  const SOURCE_ROSTER_AURAS=Object.freeze(Object.values(PASSIVES).filter(p=>p.rosterSourceAura).map(p=>Object.freeze({passiveId:p.id,...p.rosterSourceAura})));
  const rosterSourceAuras=()=>SOURCE_ROSTER_AURAS;
  function get(id){const skill=SKILLS[id];if(!skill)throw new Error("Unknown skill: "+id);return skill}
  function list(ids){return(ids||[]).map(get)}
  // Both the browser's variant selection and authoritative network commands
  // use the SAME skill merge semantics. A variant's values override its parent,
  // without changing the canonical skill ID or inventing a second skill entry.
  function resolveVariant(skill,variantId){
    const base=typeof skill==='string'?get(skill):skill;
    if(!base)return null;
    if(variantId==null)return base;
    const variant=Array.isArray(base.variants)?base.variants.find(v=>v.id===variantId):null;
    if(!variant)return null;
    return {...base,...variant,id:base.id,name:variant.name||base.name,
      baseSkillId:base.id,variantId:variant.id,variants:undefined};
  }
  // Presentation identity only: authoritative explicit variants and resource forms.
  // Never infer a visual from translated names or attack/weapon category.
  function semanticIconId(skill){
    const id=typeof skill==='string'?skill:skill?.baseSkillId||skill?.id;
    if(typeof id!=='string'||!(Object.hasOwn(SKILLS,id)||Object.hasOwn(PASSIVES,id)))return null;
    if(typeof skill==='string')return id;
    const variants=SKILLS[id]?.variants||[],forms=RESOURCE_PROFILES.duality.spellForms[id]||{};
    if(skill.variantId!=null)return variants.some(v=>v.id===skill.variantId)?`${id}:${skill.variantId}`:null;
    if(!skill._bloodMemory){
      const form=skill._runtimeIconForm;
      if(form!=null)return Object.hasOwn(forms,form)?`${id}:${form}`:null;
      const projected=skill._inspection?.semanticIconId||skill.semanticIconId;
      if(typeof projected==='string'&&projected!==id){
        const prefix=id+':';
        if(projected.startsWith(prefix)&&Object.hasOwn(forms,projected.slice(prefix.length)))return projected;
        return null;
      }
    }
    return id;
  }
  function getPassive(id){return PASSIVES[id]||null}
  function passiveList(ids){return [...new Set(ids||[])].map(getPassive).filter(Boolean)}
  function passiveDefenseProfiles(ids){const profiles=[];for(const passive of passiveList(ids))for(const profile of passive.defenseProfiles||[])profiles.push({...profile,sourceId:passive.id,sourceName:passive.name,sourceType:"PASSIVE"});return profiles}
  // Read-only player-facing text. The official resolved skill/effect remains
  // the only numeric authority; neither the card nor the hold menu formats it again.
  const fmt=n=>String(Math.round(Number(n)*1000)/1000);
  const pct=n=>`${fmt(Number(n)*100)}%`;
  const elements={FIRE:'火',THUNDER:'雷',DARK:'暗',WATER:'水',LIGHT:'光',HOLY:'神聖',NATURE:'自然',ICE:'冰',STONE:'岩',WIND:'風',NONE:'無屬性'};
  const statLabels={atk:'物理攻擊',matk:'魔法攻擊',def:'物理防禦',mdef:'魔法防禦',move:'移動力',accuracy:'命中',evasion:'迴避',crit:'暴擊',speed:'出手速度',maxHp:'生命上限'};
  const multiplierLabels={damageDealtMultiplier:'直接傷害',damageTakenMultiplier:'受到的傷害',maxHpMultiplier:'生命上限',waterMagicPowerMultiplier:'水魔法威力',physicalDefenseMultiplier:'物理防禦',magicDefenseMultiplier:'魔法防禦'};
  const statusLabels={BURN:'燃燒',STUN:'暈眩',FEAR:'恐懼',POISON:'中毒',BLEEDING:'流血',ROOT:'束縛',ENTANGLED:'纏繞',IMMOBILIZE:'定身',ALCH_ICE_SLOW:'寒霜遲滯'};
  const resourceLabels={soulStone:'靈魂石',holyPower:'聖能',faith:'信仰',blood:'血能',sanity:'理智',astralPower:'星能',reputation:'聲望',ferality:'獸化程度',rage:'憤怒',duality:RESOURCE_PROFILES.duality.label,humidity:'濕度',forestSoul:'森靈之魂',alchemy:'煉成紋路',alchemyRune:'煉成紋路'};
  const label=(key,context)=>resourceLabels[key]||context?.resourceRules?.[key]?.label||'特殊資源';
  const time=e=>Number(e?.duration)>0?`，持續 ${fmt(e.duration)} 回合`:'';
  const signed=n=>`${Number(n)>=0?'+':'−'}${fmt(Math.abs(n))}`;
  const sentence=t=>t?String(t).replace(/[。；]+$/u,'')+'。':'';
  const relationLabel={ALLY:'友軍',ENEMY:'敵軍',SELF:'自身',TILE:'地格',CORE:'核心'};
  const categoryLabel={ATTACK:'攻擊',MAGIC:'魔法',SPECIAL:'特殊技能',PASSIVE:'被動'};
  function modifiersText(modifiers={}){
    return Object.entries(modifiers).flatMap(([key,value])=>{
      if(!Number.isFinite(Number(value)))return[];
      if(statLabels[key])return [`${statLabels[key]} ${signed(value)}`];
      if(multiplierLabels[key])return [`${multiplierLabels[key]} ${signed((Number(value)-1)*100)}%`];
      return [];
    });
  }
  function effectText(e){
    if(!e||typeof e!=='object')return'';
    const duration=time(e),amount=e.amount,parts=[];
    switch(e.type){
      case 'HEAL':return `回復 ${fmt(amount)} HP`;
      case 'RESTORE_MANA':return `回復 ${fmt(amount)} MP`;
      case 'HEAL_OVER_TIME':return `每回合回復 ${fmt(amount)} HP${duration}`;
      case 'DAMAGE_OVER_TIME':{
        const modifiers=modifiersText(e.modifiers);
        return `${e.name||'持續傷害'}：每回合造成 ${fmt(amount)} 點傷害${modifiers.length?'、'+modifiers.join('、'):''}${duration}`;
      }
      case 'SHIELD':return `獲得吸收 ${fmt(amount)} 點傷害的護盾${duration}`;
      case 'DISPEL':return (e.statusIds?.length?`解除${e.statusIds.map(x=>statusLabels[x]||'指定異常').join('、')}`:'解除可淨化的負面狀態')+(e.restoreResource?`，回復 ${fmt(e.restoreResource.amount)} 點${label(e.restoreResource.key)}`:'');
      case 'DISPEL_POSITIVE':return ''; // selected buff/construct semantics in authored text
      case 'DEF_DOWN':return `物理防禦 −${fmt(Math.abs(e.value))}${duration}`;
      case 'KNOCKBACK':return `擊退 ${fmt(e.distance)} 格`;
      case 'PULL':return `拉近 ${fmt(e.distance)} 格`;
      case 'STUN':return '暈眩，跳過下一次戰棋行動';
      case 'HP_LINK':return `生命連結${duration}`;
      case 'BUFF':{
        parts.push(...modifiersText(e.modifiers));
        if(Number(e.visionBonus)>0)parts.push(`視野 +${fmt(e.visionBonus)} 格`);
        if(e.movementRules?.immobilized)parts.push('無法移動');
        if(e.movementRules?.waterCost!=null)parts.push(`水域移動成本降至原本的 ${pct(e.movementRules.waterCost)}`);
        if(e.waterRules?.waterWalk)parts.push('可在水面行走');
        if(e.waterRules?.breathing)parts.push('水下呼吸');
        if(e.fireWard)parts.push('熄滅燃燒、免受燃燒地面傷害及燃燒狀態');
        if(e.elementWards?.length)parts.push(`免疫${e.elementWards.map(x=>elements[x]||'指定').join('、')}元素的外部傷害`);
        if(e.statusWards?.length)parts.push(`免疫${e.statusWards.map(x=>statusLabels[x]||'指定異常').join('、')}`);
        if(Number(e.negativeEffectGuard?.charges)>0)parts.push(`抵消 ${fmt(e.negativeEffectGuard.charges)} 次負面狀態`);
        if(e.nextAttackPoison)parts.push('下一次武器攻擊命中並造成傷害時使敵軍中毒，'+effectText(ALCHEMY_POISON_STATUS));
        if(e.nextAttackInherentMagic)parts.push(`下一次攻擊附加 ${pct(e.nextAttackInherentMagic.power)} 威力的${elements[e.nextAttackInherentMagic.element]||''}魔法傷害`);
        if(e.invulnerable)parts.push('免疫傷害');
        if(!parts.length&&e.name&&!e.control)parts.push(`施加${e.name}`);
        if(!parts.length)return duration?`效果持續 ${fmt(e.duration)} 回合`:'';
        return parts.join('、')+duration;
      }
      default:return'';
    }
  }
  function passiveInspection(p,{resourceRules={}}={}){
    let body=p.description||'目前無額外戰鬥效果。';const extra=[],profiles=RESOURCE_PROFILES;
    const add=t=>{if(t)extra.push(sentence(t));};
    if(p.summonDeathMana!=null)body=`自己召喚的惡魔死亡時回復 ${fmt(p.summonDeathMana)} MP。`;
    if(p.duelEvasionBonus!=null)body=`與單一敵人近身交戰時，迴避 +${fmt(p.duelEvasionBonus)}；其他敵人貼近時失效。`;
    if(p.natureBasicPower!=null)body=`普通攻擊命中時附帶 ${pct(p.natureBasicPower)} 威力的自然魔法傷害。`;
    if(p.infection)body=`獵豹撲咬、撕咬、爪擊及撕碎造成生命傷害時，有 ${pct(p.infection.chance)} 機率使傷口感染，每回合造成 ${fmt(p.infection.damagePerTurn)} 點傷害，持續 ${fmt(p.infection.duration)} 回合。可與流血並存，重複感染刷新時間。`;
    if(p.id==='STANDING_OVATION'){
      const r=profiles.reputation;body=`完成劍舞或返舞獲得 ${fmt(r.swordComboGain)}／${fmt(r.returnGain)} 聲望，死亡之舞每次擊殺獲得 ${fmt(r.deathKillGain)}，有效鼓舞或淨化獲得 ${fmt(r.supportGain)}。聲望不衰退、不消耗。`;
      add(`聲望 ${r.rangeThresholds.join('／')} 時，舞技範圍為 ${r.rangeRadii.join('／')} 格`);
    }
    if(p.id==='RHYTHM'){
      const heal=SKILLS.ophi_healing_song.channel.rhythm,sea=SKILLS.nereia_ocean_song.channel.rhythm,hymn=SKILLS.angel_hymn.channel.rhythm;
      body=`受到治癒歌聲時額外回復 ${heal.manaRestore} MP；海洋之歌額外提高迴避 ${sea.evasionBuff}；聖歌使下一次劍舞附帶 ${pct(hymn.holySwordPower)} 威力的神聖傷害。`;
    }
    if(p.id==='MAGDA_BATTLE_HUNGER')add(`每次擊殺獲得 ${profiles.rage.killBonus} 憤怒`);
    if(p.id==='MAGDA_GIANT_STRENGTH')add(`控制抵抗 +${profiles.rage.controlResistance} 個百分點`);
    if(p.defenseProfiles?.length){
      const names={SLASH:'斬擊',PIERCE:'穿刺',SHOT:'射擊',STRIKE:'打擊',MAGIC:'魔法'};
      const rates=Object.entries(p.defenseProfiles[0].vs||{}).map(([k,v])=>`${names[k]||'其他'} ${pct(1-v.damageMultiplier)}`);
      if(rates.length)add(`成功格擋時減傷：${rates.join('、')}`);
    }
    if(p.modifiers)add(modifiersText(p.modifiers).join('、'));
    if(p.dispelManaRefund!=null)body=`破術成功解除敵人增益或聖翼壁障時回復 ${p.dispelManaRefund} MP，每次施放限一次。`;
    if(p.id==='AMBUSH')body=`在森林中使用弓箭時，攻擊威力 +${pct(p.powerMultiplier-1)}、出手速度 +${p.speedBonus}。`;
    if(p.id==='MANA_SENSE'){const w=profiles.duality.manaWells;body=`每回合在可抵達處生成 ${w.perRound} 個隱藏魔力井，最多 ${w.maxPerTeam} 個。友軍進入回復 ${w.recovery} MP，敵軍無法感知或吸收。`;}
    if(p.turnEndEffect?.type==='DRAW')body=`己方回合結束時額外抽 ${p.turnEndEffect.count} 張牌。`;
    if(p.damageTakenRules?.[0]?.attackClass==='MELEE')body=`受到的近戰傷害降低 ${pct(1-p.damageTakenRules[0].multiplier)}。`;
    if(p.nightVision)add(`夜間視野 +${p.nightVision.rangeBonus} 格，夜視上限 ${p.nightVision.maxRange} 格`);
    if(p.id==='CAT_FERALITY'){
      const r=profiles.ferality;body=`背刺、雙匕首每次命中、主動迴避及擊殺分別獲得 ${r.gains.backstab}／${r.gains.dualContact}／${r.gains.evade}／${r.gains.kill} 獸化。獸化 ${r.thresholds.slice(1).join('／')} 時，近戰傷害提高 ${r.meleeDamageBonus.slice(1).map(pct).join('／')}。滿值解鎖獵食狂舞，施放後才暴走。`;
    }
    if(p.physicalDefenseBonusRatio!=null)body=`所有形態的物理防禦提高 ${pct(p.physicalDefenseBonusRatio)}。`;
    if(p.observationNetworks?.length)add(`觀測範圍：每株植物周圍 ${p.observationNetworks[0].nodeVisionRange} 格（含斜角）`);
    if(p.forestSoul){
      const r=resourceRules.forestSoul||globalThis.CHARACTERS?.ophi?.resourceRules?.forestSoul;
      body=`靠近樹木或灌木時自動收集森靈之魂，完整樹木提供 3 魂、灌木 1 魂，受損植物依耐久減少。滿魂時弓箭附帶 ${pct(p.forestSoul.naturePower)} 威力的自然魔法傷害。`;
      if(r)add(`收集距離 ${r.collectionRadius} 格，${r.regenerationRounds} 回合後再生，最多 ${r.max} 魂`);
    }
    if(p.supportRules?.allyDistance!=null&&p.commandRadius!=null)body=`可援護 ${p.supportRules.allyDistance} 格內友軍的攻擊；指揮技能影響 ${p.commandRadius} 格內友軍。`;
    if(p.commandStatusResistance!=null){const radius=PASSIVES.RANGER_COMMANDER.commandRadius;body=`使 ${radius} 格內的友軍及自身抵抗新負面狀態的機率提高 ${p.commandStatusResistance} 個百分點。`;}
    if(p.seal)add(`標記持續 ${p.seal.duration} 回合；命中時傷害 +${pct(p.seal.damageMultiplier-1)}`);
    if(p.criticalManaRefund){const guard=p.skillTriggers?.[0]?.effect;body=`治療、淨化及祝福使目標獲得恩寵，抵消下一次可防禦的負面狀態${time(guard)}。治癒祈禱或聖裁暴擊時返還 ${pct(p.criticalManaRefund.ratio)} 的魔力消耗。`;}
    if(p.bloodRestoration){const r=profiles.blood;body=`直接生命傷害的 ${pct(r.damageCreditMultiplier)}、自身流血傷害的 ${pct(r.damageCreditMultiplier/2)} 轉為血能，每次技能最多 ${r.skillGainCap}。滿血能覺醒 5V；每次攻擊最多投入 15 血能，每點提高 1% 傷害。血盾每點血能吸收 1 點外部傷害，不抵擋持續傷害、溺水或窒息。血能歸零且行動結束後解除覺醒。血液記憶保留至戰鬥結束。`;}
    if(p.sanityMisfire){const scale=resourceRules.sanity?.magicScaling?.maxBonus??globalThis.CHARACTERS?.velsa?.resourceRules?.sanity?.magicScaling?.maxBonus;body=`理智越低，魔法傷害越高，誤傷友軍的機率也越高。理智歸零時誤傷機率達 ${pct(p.sanityMisfire.maxChance)}${scale!=null?`，魔法傷害最多提高 ${pct(scale)}`:''}。單體魔法可能偏向友軍，維度坍縮可能波及友軍。`;}
    if(p.friendlyFireManaReturn)body=`認知失控造成友軍生命損失時，回復相當於傷害 ${pct(p.friendlyFireManaReturn.hpLossRatio)} 的魔力，不超過本次技能消耗；每次施放限一次。`;
    return{title:p.name,category:'被動',description:[body,...extra].join(''),mechanics:[],semanticIconId:semanticIconId(p)};
  }
  function inspect(skill,context={}){
    if(!skill)return null;
    if(typeof skill==='string')skill=SKILLS[skill]||PASSIVES[skill];
    if(!skill)return null;
    if(skill.category==='PASSIVE')return passiveInspection(skill,context);
    const base=SKILLS[skill.baseSkillId]||SKILLS[skill.id]||skill;
    const s={...base,...skill},range=s.range,mechanics=[],details=[];
    const add=t=>{if(t)details.push(sentence(t));};
    const category=categoryLabel[s.category]||'技能';
    const variantParent=Array.isArray(s.variants)&&s.variants.length&&!s.variantId;
    const rp=RESOURCE_PROFILES;
    const costs=[];
    if(s.sanctuary)costs.push(`滿信仰免費／零信仰 ${s.manaCost} MP`);
    else if(s.forestSoulCast&&!s._bloodMemory){costs.push(`${s.forestSoulCast.cost} 森靈之魂${s.forestSoulCast.mpFallback?`（不足時 ${s.manaCost} MP）`:''}`);}
    else if(Number(s.manaCost)>0)costs.push(`${fmt(s.manaCost)} MP${s.waterMagic&&!s.tsunamiWave?.fullMap?'（濕度可降低消耗）':''}`);
    for(const effect of s.effects||[])if(effect.type==='HP_TRANSFER'&&Number(effect.cost)>0)costs.push(`${fmt(effect.cost)} HP`);
    if(s.rageSpendAll)costs.push('全部憤怒');
    if(s.forestSoulRelease&&!s._bloodMemory)costs.push('全部森靈之魂');
    for(const [key,value] of Object.entries(s.resourceCosts||{}))if(Number(value)>0)costs.push(`${fmt(value)} ${label(key,context)}`);
    if(s.alchemyCast?.mode==='TERRAIN')costs.push('全部煉成紋路（3/3）');
    if(s.materialCost){const c=s.materialCost,material={HERB:'草本',WOOD:'木質',MINERAL:'礦質',CRYSTAL_SAND:'晶砂'}[c.kind]||'素材';costs.push(`${c.quality==='HIGH'?`高品質・${elements[c.affinity]||'元素'}`:'普通'}${material} ×${fmt(c.amount)}`);}
    else if(s.alchemyCast?.mode==='BASIC'&&variantParent)costs.push('依所選配方消耗素材');
    // Online callers may pass the already authorized price label only when
    // it is a formatted player-facing string; never derive PVP legality here.
    if(costs.length)mechanics.push(`消耗 ${costs.join('、')}`);else mechanics.push('無資源消耗');
    if(s.displayRangeLabel)mechanics.push(s.displayRangeLabel);
    else if(s.bloodShadow)mechanics.push('射程：依可移動範圍與合法背後落點');
    else if(s.bloodBurst)mechanics.push(`爆點距離 ${fmt(range?.max||0)} 格`);
    else if(s.targeting?.directRange&&s.targeting?.remoteRange)mechanics.push(`自身觀測 ${s.targeting.directRange.min}–${s.targeting.directRange.max} 格／共享視野 ${s.targeting.remoteRange.min}–${s.targeting.remoteRange.max} 格`);
    else if(range&&!(Number(range.max)===0&&s.target==='SELF'))mechanics.push(`射程 ${range.min===range.max?fmt(range.min):`${fmt(range.min)}–${fmt(range.max)}`} 格`);
    else if(s.target==='SELF')mechanics.push('自身');
    if(variantParent&&!s.alchemyCast){/* parent offers modes; children report actual target and power */}
    else if(relationLabel[s.target]&&s.target!=='SELF')mechanics.push(`目標：${relationLabel[s.target]}`);
    const attacking=Number(s.power)>0&&(!!s.attackType||s.areaDamage||s.persistentArea||s.deathDance||s.bloodBurst)&&!s.enchantment&&!(s.variantId==='CHARGE_RESCUE');
    if(attacking&&!(variantParent&&s.id==='templar_charge')){
      const power=s.purifiedSlash?.powerMultiplier&&!s._counterPowerApplied?Number(s.power)*s.purifiedSlash.powerMultiplier:Number(s.power);
      const weapon=attackWeaponFor(context.actor,s),delivery=s.attackType==="INHERIT"?weapon?.attackType:s.attackType;
      const profile=naturalAttackProfile(weapon,delivery)||s._naturalAttackProfile;
      const naturalLabel={FIST:"拳擊",CLAW:"爪擊",FANGS:"撕咬"}[profile];
      const type=naturalLabel||(s.attackType==='MAGIC'?`${s.element&&elements[s.element]?(s.element==='NONE'?'無屬性':elements[s.element]+'屬性'):''}魔法`:s.attackType==='SHOT'?'射擊':s.attackType==='SLASH'?'斬擊':s.attackType==='PIERCE'?'穿刺':s.attackType==='STRIKE'?'打擊':'攻擊');
      mechanics.push(`${type}威力 ${pct(power)}${Number(s.hitCount)>1?` × ${s.hitCount} 次`:''}`);
    }
    if(s.support===true)mechanics.push('可支援攻擊');
    let body=String(s.description||'');
    if(s._reactionCounter&&s.purifiedSlash)body="以淨界斬反擊攻擊者，不展開扇形範圍。";
    if(s._bloodMemory){body=body.replace(/^【血術重現】[^\n]*\n/u,'');add('血液記憶：僅覺醒 5V 時可施放；攻擊另可消耗血能增傷');}
    if(s.alchemyCast?.mode==='BASIC'){
      if(!variantParent){
        // The variant's resolved effects override its parent's effects.
        if(!s.areaDamage&&!['alchemy_swiftness_potion','alchemy_poison_potion'].includes(s.id))body='';
      }
      add('成功煉成充能 1/3');
    }
    if(s.id==='elemental_enchant'&&s.variantId){body=base.description+body;add(`附魔威力 ${pct(s.enchantment.power)}`);if(s.element==='FIRE'){const fire=s.enchantment?.onBowImpact?.FIRE;if(fire)add(`火箭爆炸半徑 ${fire.radius} 格，爆炸傷害 ${fire.aoeDamage}`);}}
    if(s.id==='elemental_enchant'&&variantParent) add('選擇火或雷元素');
    if(!s._reactionCounter&&rp.duality.polarity.skillDeltas[s.id]&&!s.purifiedSlash&&s.name===base.name)add(`${rp.duality.label}向紫色偏移 ${rp.duality.polarity.skillDeltas[s.id]} 點`);
    if(s.id==='templar_charge'&&variantParent){body='選擇突擊或援護衝鋒。';}
    const radius=s.areaDamage?.footprint==='ADJACENT_8'||s.areaDamage?.footprint==='FRONT_3'||s.jumpShockwave||s.id==='avreshi_starfall'?null:s.radius;
    if(Number(radius)>0&&!s.channel&&!s.danceAura&&!s.deathDance&&!s.sanctuary&&!s.tsunamiWave)add(`影響範圍：半徑 ${fmt(radius)} 格`);
    if(s.persistentArea)add(`持續 ${s.persistentArea.duration} 回合，施放時立即生效一次`);
    if(s.damageRecovery)add(`造成生命傷害時獲得 ${s.damageRecovery.amount} ${label(s.damageRecovery.resource,context)}`);
    if(s.ganfan)add(`返斬威力 ${pct(s.ganfan.followupPower)}，不會再次觸發雁反`);
    if(s.danceAura||s.deathDance){const r=rp.reputation;add(`聲望 ${r.rangeThresholds.join('／')} 時，影響範圍 ${r.rangeRadii.join('／')} 格`);if(s.danceAura?.kind==='INSPIRE')add(effectText(s.danceAura.effect));}
    if(s.channel){const c=s.channel;add(`持續 ${c.duration} 回合，影響 ${c.radius} 格內單位`);
      if(c.amount!=null)add(`每回合回復 ${c.amount} HP`);
      const a=(c.allyEffects||[]).map(effectText).filter(Boolean),e=(c.enemyEffects||[]).map(effectText).filter(Boolean);
      if(a.length)add(`友軍：${a.join('；')}`);if(e.length)add(`敵軍：${e.join('；')}`);if(c.sourceResourceRecovery)add(`每次回復 ${c.sourceResourceRecovery.amount} 點${label(c.sourceResourceRecovery.key,context)}`);
    }
    if(s.astralGain!=null)add(`基礎星能 +${s.astralGain}，月光可提高累積量`);
    if(s.rageOnHit)add(`額外憤怒 +${rp.rage.slashBonus}`);
    if(s.jumpShockwave)add(`擊退 ${rp.rage.shockwavePushDistance} 格`);
    if(s.giantUppercut)add(`擊退 ${rp.rage.shockwavePushDistance} 格；重甲物理防禦 −20，持續 2 回合`);
    if(s.rageExecution)add(`斬殺線隨憤怒提高，滿怒時為生命上限的 ${pct(rp.rage.executeMaxHpRatio)}`);
    if(s.manaBurn)add(`燃燒 ${s.manaBurn.normal} MP；自身解析印記存在時為 ${s.manaBurn.analyzed} MP`);
    if(s.analysisPower)add(`消耗印記後威力 ${pct(s.analysisPower)}`);
    if(s.backstabMultiplier)add(`背後命中傷害 ×${fmt(s.backstabMultiplier)}`);
    if(s.backstep)add(`後躍 ${s.backstep.distance} 格`);
    if(s.whirlpool)add(`持續 ${s.whirlpool.duration} 回合`);
    if(s.smokeField)add(`持續 ${s.smokeField.duration} 回合`);
    if(s.tsunamiWave&&!s.tsunamiWave.fullMap)add(`浪潮寬 ${s.tsunamiWave.width} 格，水盾吸收相當於施放時魔法攻擊的傷害，持續 2 回合`);
    if(s.feralUltimate)add(`流血目標受到的傷害 +${pct(rp.ferality.ultimateBleedingMultiplier-1)}`);
    if(s.holyPowerOnHit&&!variantParent)add(`命中獲得 ${s.holyPowerOnHit} 聖能`);
    if(s.verdictCross)add(`聖光向四方延伸 ${s.verdictCross.radius} 格，爆炸威力 ${pct(s.verdictCross.blastPower)}`);
    if(s.traitMultipliers?.UNDEAD)add(`對不死族傷害 ×${fmt(s.traitMultipliers.UNDEAD)}`);
    if(s.sanctuary){const a=s.sanctuary;add(`半徑 ${s.radius} 格，立即生效並於後續回合再次生效，共 ${a.duration} 次`);add(`滿信仰：每次治療友軍 ${a.healing.amount} HP、淨化並提供魔法及負面狀態防護，施放後信仰回到一半`);add(`零信仰：每次造成敵軍 ${a.punishment.amount} 點神聖傷害，對不死族傷害 ×${a.punishment.traitMultipliers.UNDEAD}`);}
    if(s.bloodShadow)add('對流血目標傷害 ×1.5；回復等同實際生命傷害的 HP 及其 50% MP');
    if(s.bloodBurst)add(`每個爆點影響半徑 ${s.range.max} 格；覺醒時另可投入最多 15 血能增傷`);
    if(s.utilityAction?.illusionCount!=null)add(`最多產生 ${s.utilityAction.illusionCount} 名敵影`);
    if(s.areaDamage?.centerMultiplier)add(`中心威力 ×${fmt(s.areaDamage.centerMultiplier)}`);
    if(s.purifiedSlash&&typeof s.purifiedSlash==='object'){const d=rp.duality.spatialDistortion;add(`留下 ${d.durationFutureRounds} 回合的空間扭曲，敵軍進入時有 ${pct(d.displaceChance)} 機率偏移落點`);}
    if(s.forestSoulRelease&&!s._bloodMemory&&!s.areaDamage&&!s._reactionCounter){const r=context.resourceRules?.forestSoul||globalThis.CHARACTERS?.ophi?.resourceRules?.forestSoul;add(`滿 ${r?.max??30} 魂：半徑 2 格，友軍回復 60 HP`);}
    if(s.requirements?.flying)add('僅飛行時可施放');
    if(s.requirements?.diving&&!body.includes('下潛'))add('僅下潛時可施放');
    if(s.utilityAction?.minDrop!=null)add(`最低摔落高度 ${s.utilityAction.minDrop}`);
    if(s.utilityAction?.consumeTurn===false&&!body.includes('不重置')&&!body.includes('消耗本次行動'))add('不結束本次行動');
    if(s.id==='ophi_forest_entangle'){const t=s.targeting?.treeProximity;if(t)add(`目標須在存活樹木 ${t.radius} 格內（含斜角）`);}
    if(!variantParent){
      const effects=(s.effects||[]).map(effectText).filter(Boolean);
      if(effects.length&&s.id!=='cassandra_frost')add(effects.join('；'));
      for(const e of s.relationEffects||[]){const t=effectText(e);if(t)add(`${relationLabel[e.relation]||'目標'}：${t}`);}
      for(const e of s.statusEffects||[]){
        // Statuses are applied on successful damaging contacts by the engine.
        if(e.type==='STUN'&&s.id==='colin_shield_bash')continue;
        const t=effectText(e);if(t)add(`${e.requiresSourceLiquidWater?"在有效液態水域":""}命中造成傷害時，${Number(e.chance??100)<100?`${fmt(e.chance)}% 機率` :''}${t}`);
      }
      for(const e of s.postEffects||[]){const t=effectText(e);if(t)add(`命中時${t}`);}
      for(const e of s.afterUseEffects||[]){const t=effectText(e);if(t)add(`施放後${t}`);}
    }
    if(s.alchemySplashMana)add(`附近友軍額外回復 ${s.alchemySplashMana} MP`);
    if(s.alchemyWaterPulse)add('向爆炸區域注水');
    if(s.alchemyFreezeWater)add('使爆炸區域水面結冰');
    if(s.alchemyConductWater)add('可沿水域傳導雷電');
    if(s.alchemyKnockback)add(`擊退 ${s.alchemyKnockback} 格`);
    if(s.alchemyCast?.mode==='BASIC'&&s.environmentForces?.includes('FIRE'))add('點燃地形');
    if(!body&&!details.length)body='此技能目前沒有額外效果說明。';
    return {title:s.name||base.name||'技能',category,description:[body,...details].filter(Boolean).join(''),mechanics,semanticIconId:semanticIconId(s)};
  }
  function inspectVariants(skill,context={}){
    if(typeof skill==='string')skill=SKILLS[skill];
    if(!skill||skill.variantId)return[];
    const variants=(skill.variants||[]).map(v=>inspect(resolveVariant(skill,v.id),context));
    if(context.resourceRules?.duality&&!skill._bloodMemory){
      for(const [form,override] of Object.entries(RESOURCE_PROFILES.duality.spellForms[skill.id]||{})){
        variants.push({...inspect({...skill,...override,_runtimeIconForm:form},context),title:`${form==='blue'?'藍色滿值':'紫色滿值'}・${override.name||skill.name}`});
      }
    }
    return variants;
  }
  function inspectResource(id,declared={}){
    const rule={...RESOURCE_PROFILES[id],...declared};
    const max=Number(rule.max??100),initial=Number(rule.initial??max),naturalRecovery=Number(rule.naturalRecovery??0);
    const notes=[`初始 ${initial}／上限 ${max}`];
    if(id==='duality')notes.push(`自然向藍色回復 ${rule.polarity.roundRecovery} 點；藍色滿值能力 +${pct(rule.polarity.fullFormStatBonusRatio)}`);
    else if(naturalRecovery)notes.push(`每回合回復 ${naturalRecovery}`);
    else notes.push('不自然恢復');
    if(rule.magicScaling?.maxBonus)notes.push(`低理智魔法威力最多 +${pct(rule.magicScaling.maxBonus)}`);
    if(rule.allowOverdraft)notes.push('不足時仍可依技能規則施放');
    return {id,label:rule.shortLabel||rule.label||label(id),initial,max,naturalRecovery,description:notes.join('；')+'。'};
  }
  return{get,list,resolveVariant,semanticIconId,getPassive,passiveList,rosterSourceAuras,passiveDefenseProfiles,inspect,inspectVariants,inspectResource}
})();
globalThis.SKILLS=SKILLS;
globalThis.PASSIVES=PASSIVES;
globalThis.SkillDatabase=SkillDatabase;
