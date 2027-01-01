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
const palaceEscape=[{x:13,y:6},{x:13,y:7}];
const palaceHeroes=["campaign_seda","campaign_deran"];
const palaceHeroCondition=(type,characterId)=>({type,team:"PLAYER",characterId,...(type==="REACH_AREA"?{areaId:"palace_escape"}:{})});
const palaceFormationCells=[3,4,5].map(y=>({x:2,y}));
const palaceBodyguardCells=[3,4,5].map(y=>({x:1,y}));
const palaceCourtCells=[{x:5,y:3},{x:6,y:3},{x:6,y:4},{x:6,y:5},{x:7,y:4},{x:7,y:5}];
const palaceGateCells=[{x:10,y:3},{x:10,y:4},{x:11,y:3},{x:11,y:4},{x:12,y:3},{x:12,y:4},{x:12,y:5}];
const palaceGateAmbush={
  characterId:"imperial_archer",skillId:"imperial_bow_shot",
  enemyCells:[{x:12,y:2},{x:12,y:1},{x:11,y:2},{x:11,y:1},{x:10,y:3},{x:12,y:5}],
  shot:"點剛部署的弓手，選「攻擊」→「帝國弓射」，再點側門的敵方弓手。這回合能原地射一箭。"
};
const palaceTutorial=[
  {id:"inner",title:"內殿・列陣",entryX:0,actors:palaceHeroes,landmark:palaceFormationCells,
   travel:"下回合讓三名槍兵各走一條直線，從門廊並排通過。再把瑟坦或德蘭帶進中庭，按「待機」確認移動。",
   beats:[
    {point:"palace_formation",story:"palace_opening",facing:"E",cards:Array(3).fill("imperial_spearman_card"),
     pick:"選一張帝國槍兵，按「使用」。同高、同向並排三人，正面攻擊與物防各 +50%（剩 {count} 張）。",
     place:"點亮格部署。三名槍兵肩並肩、面朝中庭，正面攻擊與物防各 +50%。"},
    {point:"palace_start",story:"palace_bodyguard",cards:palaceHeroes.map(id=>id+"_card"),facing:"E",
     pick:"瑟坦和德蘭加入手牌。依次選牌並按「使用」（剩 {count} 張）。",
     place:"點槍陣後方亮起的空格，部署這名角色。"}
   ]},
  {id:"court",title:"中庭・接應",entryX:6,actors:palaceHeroes,landmark:[{x:6,y:3}],
   travel:"往側門方向推進。把瑟坦或德蘭帶到東側迴廊，點角色按「待機」，或按「結束回合」確認移動。",
   beats:[{point:"palace_court",story:"palace_court",cards:["imperial_swordsman_card"],optional:true,
           pick:"帝國劍兵加入手牌。選牌並按「使用」，或先保留。",
           place:"點中庭亮起的空格部署劍兵，讓他在槍陣旁掩護側翼。"}]},
  {id:"gate",title:"側門・伏擊",entryX:11,actors:palaceHeroes,landmark:palaceEscape,
   travel:"讓瑟坦走到任一金色側門格，確認移動。德蘭和隊伍留在她身後掩護。",
   beats:[{point:"palace_gate_rally",story:"palace_gate",cards:["imperial_archer_card"],optional:true,rangedArrival:palaceGateAmbush,
           pick:"帝國弓手加入手牌。選牌後按「使用」，部署就能原地射擊；也可以先保留。",
           place:"每個亮格都能射到敵方弓手。選一個部署，金色側門格留給瑟坦。"}]}
];
const canalGate=[{x:13,y:7},{x:13,y:8}];
const canalStart=[3,4,5,6,7].flatMap(y=>[1,2].map(x=>({x,y})));
const canalMeet=[{x:4,y:4},{x:5,y:4},{x:4,y:5},{x:5,y:5},{x:5,y:3},{x:6,y:3},{x:5,y:6},{x:6,y:6},{x:5,y:7},{x:6,y:7}];
const canalRescue={
 characterId:"campaign_captive",captiveHeroId:"campaign_seda",count:3,window:6,areaId:"canal_sluice",
 spawnCells:[{x:8,y:4},{x:8,y:5},{x:8,y:6},{x:9,y:4},{x:9,y:5},{x:9,y:6},{x:7,y:4},{x:7,y:5},{x:7,y:6},{x:8,y:7}]
};
const canalTutorial=[
 {id:"canal_approach",title:"磚窯・救人",actors:["livia"],entryX:0,landmark:[{x:5,y:6}],travel:"讓莉維亞沿磚牆走到前面的標記附近。按「待機」確認移動，打開牢門。",
  beats:[{point:"canal_start",story:"canal_open",cards:["livia_card"],facing:"E",pick:"瑟坦被押在磚窯。選擇莉維亞的牌，按「使用」。",place:"在亮格部署莉維亞；沿磚牆走，先別驚動守衛。"}]},
 {id:"canal_rescue",title:"水閘・撤人",actors:["livia","ophi"],entryX:5,landmark:canalGate,travel:"操控三名俘虜走到金色水閘格並確認移動。通過的人會離場、讓出格子；不用清敵。",
  beats:[{point:"canal_meet",story:"canal_rescue",cards:["ophi_card"],escort:true,facing:"E",pick:"奧菲趕來接應。部署後，帶瑟坦和另外兩名俘虜去水閘。",place:"選亮格部署。往南走可以繞過磚牆，讓俘虜走在有掩護的一側。"}]}
];
// PRIVATE ROUTE TRIAL ONLY. No campaign-world unlock or author confirmation.
const roadTrialExit=[{x:14,y:5},{x:14,y:6},{x:14,y:7},{x:13,y:2},{x:14,y:2}];
const roadTrialHeroes=["campaign_seda","livia","ophi"];
const roadTrialCondition=type=>roadTrialHeroes.map(characterId=>({type,team:"PLAYER",characterId}));
const roadTrialLabels={
 zh:{victory:"第四章完成｜平民已安全撤離",timeout:"撤離失敗｜時間已到",loss:"撤離失敗｜隊伍有人未能生還",progress:"第 {round} 回合｜撤離 {count}/{required}｜限第 {deadline} 回合",approach:"{phase}｜護送平民繞過路障",board:"一名平民已撤離。已撤離 {count}/{required}。",cleared:"平民已安全繞過路障。"},
 en:{victory:"Chapter 4 complete | Civilians evacuated",timeout:"Evacuation failed | Time expired",loss:"Evacuation failed | A member did not survive",progress:"Round {round} | Evacuated {count}/{required} | Deadline {deadline}",approach:"Escort civilians past the barricade",board:"A civilian reached safety. Evacuated {count}/{required}.",cleared:"The civilians safely bypassed the barricade."},
 ja:{victory:"第4章完了｜民間人の避難完了",timeout:"避難失敗｜時間切れ",loss:"避難失敗｜生存できなかった者がいる",progress:"第{round}ターン｜避難 {count}/{required}｜期限 第{deadline}ターン",approach:"民間人を護衛して検問を迂回する",board:"民間人が安全な場所に到達した。避難 {count}/{required}。",cleared:"民間人は安全に検問を迂回した。"}
};
export const STAGES={
  campaign_road_trial:{
    id:"campaign_road_trial",mode:"CAMPAIGN",name:"第四章　不屬於誰的道路",mapId:"campaign_road_trial",
    intelMode:"FULL_VISIBILITY",environment:{timeOfDay:"DAY",weather:"RAIN"},fixedDeck:true,naturalEcology:false,
    playerSpawns:[{characterId:"campaign_seda",x:0,y:6,source:"STAGE"},{characterId:"livia",x:2,y:8,source:"STAGE"},{characterId:"ophi",x:1,y:4,source:"STAGE"},...[5,6,7].map(y=>({characterId:"campaign_road_civilian",x:1,y,source:"STAGE"}))],
    // Existing equipment and models identify weapons, not the pursuers' allegiance.
    enemySpawns:[{characterId:"campaign_road_sword_blocker",x:7,y:8},{characterId:"campaign_road_bow_blocker",x:10,y:4}],
    enemyDeck:[],battleDeck:[],escort:{characterId:"campaign_road_civilian",count:3,window:11,initialRoster:[3,4,5],areaId:"road_safety",labels:roadTrialLabels},
    deploymentPoints:roadTrialExit.map((tile,i)=>({id:"road_escape_"+i,name:"安全出口",owner:"NEUTRAL",capturable:false,marker:"ESCAPE",captureTiles:[tile],area:[]})),
    objectiveAreas:{road_safety:roadTrialExit},victory:{mode:"ALL",conditions:[{type:"ESCORT_COMPLETE"},...roadTrialCondition("PROTECT_TARGET")]},
    defeat:{mode:"ANY",conditions:[{type:"ESCORT_FAILED"},...roadTrialCondition("DEFEAT_TARGET")]},
    briefing:"護送平民繞過路障，三名同行者必須生還。",scriptId:"campaign_road_trial"
  },

  campaign_palace_escape:{
    id:"campaign_palace_escape",mode:"CAMPAIGN",name:"第一章　鐘響之前",
    mapId:"campaign_palace",intelMode:"FULL_VISIBILITY",environment:{timeOfDay:"NIGHT",moonPhase:"FULL"},
    presentationLights:[
      {id:"inner",x:2,y:3,radius:4},{id:"court",x:7,y:3,radius:4},{id:"side_gate",x:12,y:6,radius:4}
    ],
    fixedDeck:true,naturalEcology:false,playerSpawns:[],
    enemySpawns:[
      // The first opponent takes the centre lane of the three-spear tutorial formation.
      {characterId:"imperial_swordsman",x:7,y:4}
    ],
    enemyDeck:[],
    tutorial:palaceTutorial,
    battleDeck:[],
    reserveAfterTutorial:["imperial_heavy_guard_card","imperial_swordsman_card","imperial_archer_card"],
    cardRules:{startingCrystals:21,maxCrystals:21,crystalGrowth:1,handSize:5},
    enemyCardRules:{startingCrystals:15,maxCrystals:15},
    deploymentPoints:[
      {id:"palace_formation",name:"內殿・槍陣",owner:"NEUTRAL",capturable:false,area:palaceFormationCells},
      {id:"palace_start",name:"內殿・後排",owner:"NEUTRAL",capturable:false,area:palaceBodyguardCells},
      {id:"palace_court",name:"中庭・接應",owner:"NEUTRAL",capturable:false,area:palaceCourtCells},
      {id:"palace_gate_rally",name:"側門・掩護",owner:"NEUTRAL",capturable:false,area:palaceGateCells},
      ...palaceEscape.map((tile,i)=>({id:`palace_escape_${i+1}`,name:"側門・撤離",owner:"NEUTRAL",capturable:false,marker:"ESCAPE",captureTiles:[tile],area:[]}))
    ],
    objectiveAreas:{palace_escape:palaceEscape},
    finale:{heroId:"campaign_seda",arrivalArea:"palace_escape",bossId:"campaign_gate_commander",threshold:0.60,
      spawnCells:[{x:12,y:6},{x:12,y:7},{x:12,y:5},{x:11,y:6},{x:11,y:7},{x:11,y:5},{x:12,y:4},{x:11,y:4}],
      intro:"palace_finale_intro",retreat:"palace_finale_retreat"},
    victory:null,
    defeat:{mode:"ANY",conditions:[...palaceHeroes.map(id=>palaceHeroCondition("DEFEAT_TARGET",id)),{type:"PLAYER_WIPED"}]},
    briefing:"跟著德蘭列陣，護送瑟坦抵達側門。戰鬥途中若瑟坦或德蘭陣亡，就無法撤離。",
    scriptId:"campaign_palace_escape"
  },
  campaign_west_canal:{
    id:"campaign_west_canal",mode:"CAMPAIGN",name:"第二章　西渠沒有名冊",mapId:"campaign_west_canal",
    intelMode:"FULL_VISIBILITY",environment:{timeOfDay:"NIGHT",moonPhase:"FULL"},
    presentationLights:[{id:"brick_kiln",x:8,y:4,radius:4},{id:"sluice_lamp",x:13,y:7,radius:4}],
    fixedDeck:true,naturalEcology:false,playerSpawns:[],
    enemySpawns:[{characterId:"imperial_archer",x:10,y:2},{characterId:"imperial_swordsman",x:11,y:6},{characterId:"imperial_heavy_guard",x:11,y:4}],
    enemyDeck:[],battleDeck:[],tutorial:canalTutorial,escort:canalRescue,
    reserveAfterTutorial:[],
    cardRules:{startingCrystals:21,maxCrystals:21,handSize:5},
    deploymentPoints:[
      {id:"canal_start",name:"西渠・入口",owner:"NEUTRAL",capturable:false,area:canalStart},
      {id:"canal_meet",name:"西渠・會合處",owner:"NEUTRAL",capturable:false,area:canalMeet},
      ...canalGate.map((tile,i)=>({id:"canal_gate_"+i,name:"水閘・撤離",owner:"NEUTRAL",capturable:false,marker:"ESCAPE",captureTiles:[tile],area:[]}))
    ],
    objectiveAreas:{canal_sluice:canalGate},victory:{type:"ESCORT_COMPLETE"},
    defeat:{mode:"ANY",conditions:[palaceHeroCondition("DEFEAT_TARGET","campaign_seda"),{type:"ESCORT_FAILED"},{type:"PLAYER_WIPED"}]},
    briefing:"莉維亞一行從磚窯救出瑟坦與另外兩名俘虜。三人必須在水閘落下前撤離，不能落下任何一人。",
    scriptId:"campaign_west_canal"
  },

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
      naturalWindProfile:true,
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
