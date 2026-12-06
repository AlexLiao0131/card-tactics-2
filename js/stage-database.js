// This scenario uses the existing versus battlefield generator as its host,
// while authoring its own route encounters and expedition objectives here.
export const VOLCANIC_EXPEDITION=Object.freeze({
  victory:Object.freeze({type:"DEFEAT_TARGET",encounterId:"volcano_dragon"}),
  defeat:Object.freeze({type:"PLAYER_WIPED"}),
  chamberBosses:Object.freeze([
    Object.freeze({id:"lava_stone_giant",name:"碎岩熔爐",monsterId:"lava_stone_giant",arenaLoot:"angel_feather"}),
    Object.freeze({id:"basalt_warden",name:"玄武岩門廊",monsterId:"basalt_warden",arenaLoot:"mp_potion_medium"}),
    Object.freeze({id:"emberroot_colossus",name:"熔根聖所",monsterId:"emberroot_colossus",arenaLoot:"hp_potion_large"}),
    Object.freeze({id:"volcano_dragon",name:"遠古紅龍巢穴",monsterId:"ancient_red_dragon",arenaLoot:"hp_potion_large"})
  ]),
  briefing:"遠征｜擊退任一條岔道的巡邏、守衛、伏兵與增援，於 B 傳送門集結進王房。前三隻王後開啟下一段，最後挑戰遠古紅龍。",
  // Authored bot pool, not predetermined slots. Cards, traits and actions
  // come from the official databases; pool order breaks equal coverage ties.
  aiTeammates:Object.freeze(["colin_card","church_saint_card","ophi_card","viola_card","imperial_swordsman_card",
    "imperial_heavy_guard_card","church_bishop_card","imperial_archer_card","imperial_mage_card"]),
  aiHealBelowHpRatio:2/3,
  chestLoot:Object.freeze({north:"hp_potion_medium",south:"torch"}),
  residentEncounters:Object.freeze({patrolCount:1,guardCount:1,guardTerritoryRadius:2,firstMazeGuardDrop:"expedition_resource_bottle"}),
  routes:Object.freeze([
    Object.freeze({id:"cinder_shore",name:"北側・灰燼岩道",monsterId:"wild_hellhound",counts:Object.freeze([1,1,2,2]),territoryRadius:5,reinforcement:Object.freeze({id:"cinder_reinforcement",monsterId:"wild_demon_warrior",counts:Object.freeze([1,2,2,2]),territoryRadius:4})}),
    Object.freeze({id:"broken_terrace",name:"南側・碎岩台地",monsterId:"wild_demon_warrior",counts:Object.freeze([1,1,2,2]),territoryRadius:4,reinforcement:Object.freeze({id:"terrace_reinforcement",monsterId:"wild_hellhound",counts:Object.freeze([1,2,2,2]),territoryRadius:5})})
  ])
});
// Exterior competitive volcano only. This value is persisted in the
// StageEngine state and projected to the existing HUD, never client-selected.
export const VOLCANIC_CONTEST="DRAGON_OR_EXHAUSTION";
export const STAGES={
  prototype_battle:{
    id:"prototype_battle",name:"Prototype Battle",intelMode:"FULL_VISIBILITY",mapId:"prototype_field",environment:{timeOfDay:"NIGHT"},
    playerSpawns:[],enemySpawns:[],
    enemyDeck:["imperial_swordsman_card","imperial_spearman_card","imperial_archer_card","imperial_heavy_guard_card","imperial_hammer_card","imperial_mage_card","imperial_cavalry_card"],
    battleDeck:["livia_card","ophi_card","nereia_card","leon_card","kahn_card","cassandra_card","thunderstorm_card","typhoon_card","scorching_sun_card","wildfire_card","tornado_card","whirlpool_card","miracle_card","fog_card","starfall_card","moon_goddess_blessing_card"],
    deploymentPoints:[
      {id:"player_base",name:"我方本陣",owner:"PLAYER",captureTiles:[{x:0,y:2}],area:[{x:0,y:0},{x:0,y:1},{x:0,y:2},{x:0,y:3},{x:0,y:4},{x:1,y:0},{x:1,y:1},{x:1,y:2},{x:1,y:3},{x:1,y:4}]},
      {id:"center_outpost",name:"中央中立據點",owner:"NEUTRAL",captureTiles:[{x:3,y:2}],area:[{x:2,y:2},{x:3,y:2},{x:3,y:1},{x:3,y:3}]},
      {id:"enemy_base",name:"敵方本陣",owner:"ENEMY",captureTiles:[{x:7,y:2}],area:[{x:6,y:0},{x:6,y:1},{x:6,y:2},{x:6,y:3},{x:6,y:4},{x:7,y:0},{x:7,y:1},{x:7,y:2},{x:7,y:3},{x:7,y:4}]}
    ],
    cardRules:{startingCrystals:4,maxCrystals:10,crystalGrowth:1,handSize:5},
    victory:{type:"ENEMY_WIPED"},defeat:{type:"PLAYER_WIPED"},scriptId:"prototype_script"
  },

  versus_core_battle:{
    id:"versus_core_battle",name:"Core Conquest",mode:"VERSUS",ruleset:"CORE_CAPTURE",intelMode:"FULL_VISIBILITY",spellRules:{maxCastDistance:6},intelRules:{coreVisionRange:5,captureVisionRange:3},
    battlefield:{type:"PROCEDURAL",generator:"VERSUS_CORE",defaultSize:"MEDIUM"},
    environment:{
      timeOfDay:"DAY",
      climatePool:{
        precipitation:[
          {type:"NONE",weight:50},
          {type:"RAIN",weight:20,duration:3},
          {type:"HEAVY_RAIN",weight:10,duration:2},
          {type:"HEAVY_RAIN",weight:8,duration:2,thunder:1,windMin:1.85},
          {type:"SNOW",weight:8,duration:3},
          {type:"SNOW",weight:4,duration:2,windMin:2.1}
        ],
        fogChance:.15,
        fogIntensity:1,
        fogDuration:2
      }
    },
    playerSpawns:[],enemySpawns:[],
    enemyDeck:["imperial_swordsman_card","imperial_spearman_card","imperial_archer_card","imperial_heavy_guard_card","imperial_hammer_card","imperial_mage_card","imperial_cavalry_card","leon_card"],
    battleDeck:["livia_card","ophi_card","nereia_card","kahn_card","cassandra_card","thunderstorm_card","typhoon_card","scorching_sun_card","wildfire_card","tornado_card","whirlpool_card","miracle_card","fog_card","starfall_card"],
    coreRules:{hp:600,shield:0,defense:0},
    captureDamage:120,
    cardRules:{startingCrystals:4,maxCrystals:10,crystalGrowth:1,handSize:5},
    enemyCardRules:{startingCrystals:4,maxCrystals:10,crystalGrowth:1,handSize:5},
    victory:{type:"DESTROY_CORE",owner:"ENEMY"},defeat:{type:"DESTROY_CORE",owner:"PLAYER"},scriptId:"prototype_script"
  }
};
export const StageDatabase=(()=>({VOLCANIC_CONTEST,get(id){const stage=STAGES[id];return stage?JSON.parse(JSON.stringify(stage)):null;}}))();
globalThis.STAGES=STAGES;
globalThis.StageDatabase=StageDatabase;
