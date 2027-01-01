// Authored volcanic battlefield and environmental tuning. Existing map and
// terrain parameters are not overridden. Volume is in tile-height units (milli).
export const VOLCANO=Object.freeze({
  id:"VOLCANO",label:"火山熔岩",size:"LARGE",summitSpan:4,
  openingEnvironment:Object.freeze({weather:"VOLCANIC",climatePool:null}),naturalEcology:false,
  firstEruption:3,period:6,
  exteriorLava:Object.freeze({eruptionTurns:3,restingFill:.25,runoutSubsteps:2,
    roadInterruption:Object.freeze({
      LARGE:Object.freeze({crossingDepth:2,eruptionPulseScale:2.8,substeps:2}),
      XLARGE:Object.freeze({crossingDepth:2.55,eruptionPulseScale:4.4,substeps:5})
    }),
    fallout:Object.freeze({perVent:2,range:4}),
    sulfur:Object.freeze({strongEvery:2,runoutSteps:5,duration:3,density:1.25,
      edgeDensity:.82,maxWindClimb:.3,cloudHeight:.9})}),
  geology:Object.freeze({causewayInset:2,terraceStep:2,channelBankWidth:2,ridgeWidth:3,ridgeInset:3,
    openingChannelDepth:.82,openingBasinDepth:1.28,blockingDepth:.45,
    basinCut:2,basementDepth:4,spireCells:3,gullyDepth:2,groveSize:4}),
  atmosphere:Object.freeze({backgroundAsh:.28,warningAsh:.63,eruptionAsh:1}),
  dungeon:Object.freeze({
    name:"玄武岩裂谷",wallHeight:3,
    stoneGiantArena:Object.freeze({boulders:3,poolDepth:.9}),
    segments:Object.freeze({
      LARGE:Object.freeze({maze:[16,12],arena:[12,10]}),
      XLARGE:Object.freeze({maze:[20,14],arena:[14,12]})
    })
  }),
  // Stable ash glow provides partial-moon-equivalent sight; local molten
  // pools add at most the same two squares as existing fire illumination.
  nightLight:Object.freeze({ambientSight:4,spillRadius:2,maxSightBonus:2}),
  pulseVolume:1200,ambientCrust:100,wetCrust:300,transferNumerator:1,transferDenominator:2,
  ashIntensity:1.1,ashDecay:.72,ashReach:4,
  rockRelease:.6
});
// Volcanic facies are presentation data; movement and material physics still
// use the canonical ROCK profile and actual bed/surface elevations.
export const VOLCANIC_FACIES=Object.freeze({
  BASALT:Object.freeze({top:[.25,.24,.28],cliff:[.32,.30,.35]}),
  SCORIA:Object.freeze({top:[.47,.27,.20],cliff:[.49,.28,.23]}),
  ASH:Object.freeze({top:[.43,.39,.34],cliff:[.43,.35,.29]}),
  GLASS:Object.freeze({top:[.20,.18,.24],cliff:[.23,.21,.29]})
});
// Fire tolerance and locomotion are separate: a fire ward doesn't let troops
// stand on molten ground. Only a profile with explicit lava wading can.
export const canWadeVolcanicLava=character=>character?.verticalMobility?.canWadeLava===true;
export const isDeepVolcanicLava=tile=>Number(tile?.lavaDepth||0)>=VOLCANO.geology.blockingDepth;
// Fixed palace plan. # walls, ^ raised gallery, ~ drainage channel.
const palacePlan=[
  "##############",
  "#....#^^^^^..#",
  "#....#^###...#",
  "#............#",
  "#............#",
  "#.......##...#",
  "######..#~~...",
  "#####...#~~...",
  "##############"
];
const palaceTerrain=palacePlan.flatMap((row,y)=>Array.from(row,(glyph,x)=>({
  x,y,...(glyph==="#"?{terrain:"WALL",elevation:2}:glyph==="^"?{terrain:"HIGH_GROUND",elevation:1}:glyph==="~"?{terrain:"WATER"}:{terrain:"PLAIN",material:"STONE"})
})));
// West Canal: the pens split the upper lane from the lower towpath.
const canalPlan=[
  "################",
  "#......#....#..#",
  "#...#..#..^.#..#",
  "#...#.........~#",
  "#.....#...#...~#",
  "#.....#...#...~#",
  "#.........#...~#",
  "#...#....m....~#",
  "#...#..m......~#",
  "#......~~~~~..~#",
  "################",
];
const canalTerrain=canalPlan.flatMap((row,y)=>Array.from(row,(glyph,x)=>({
 x,y,...(glyph==="#"?{terrain:"WALL",elevation:2}:glyph==="^"?{terrain:"HIGH_GROUND",elevation:1}:glyph==="~"?{terrain:"WATER"}:glyph==="m"?{terrain:"MUD"}:{terrain:"PLAIN",material:"STONE"})
})));
// Private Chapter 4 route proposal. Ordinary terrain and hydrology, not a
// campaign-specific movement exception. Raised road/shoulders tested under rain.
const roadTrialPlan=["FFFFFFFFFFFFFFFF","FFFHHHHHHHHHHFFF","F..HHHHHHHHHH..F","FF.FFHHFFHHFF.FF","FF.FFFFFFFFFF.FF",".....MM..MM.....",".....MM..MM.....",".....MM..MM.....","FFF..MMM..M..FFF","FFFFFFFFFFFFFFFF"];
const roadTrialTerrain=roadTrialPlan.flatMap((row,y)=>Array.from(row,(v,x)=>{
  let elevation=v==="H"?1:0;
  if(y>=5&&y<=7)elevation=1;
  if(y===2&&x>=2&&x<=13)elevation=2;
  if((y===3||y===4)&&(x===2||x===13||x===14))elevation=1;
  if(y===8&&(x===1||x===2))elevation=1;
  return {x,y,terrain:({F:"FOREST",H:"HIGH_GROUND",M:"MUD",".":"PLAIN"})[v],elevation};
}));
export const MAPS={
  campaign_road_trial:{id:"campaign_road_trial",name:"林道與路障",width:16,height:10,terrain:roadTrialTerrain},
  campaign_west_canal:{id:"campaign_west_canal",name:"西渠・磚窯與水閘",width:16,height:11,terrain:canalTerrain},
  campaign_palace:{id:"campaign_palace",name:"皇宮・內殿至側門",width:palacePlan[0].length,height:palacePlan.length,terrain:palaceTerrain},
  prototype_field:{id:"prototype_field",name:"Prototype Field",width:8,height:6,terrain:[{x:2,y:1,terrain:"FOREST"},{x:2,y:2,terrain:"FOREST"},{x:5,y:3,terrain:"FOREST"},{x:3,y:0,terrain:"HIGH_GROUND",elevation:1},{x:4,y:0,terrain:"HIGH_GROUND",elevation:1},{x:3,y:1,terrain:"HIGH_GROUND",elevation:2},{x:4,y:1,terrain:"HIGH_GROUND",elevation:2},{x:3,y:3,terrain:"WATER"},{x:3,y:4,terrain:"WATER"},{x:4,y:4,terrain:"WATER"},{x:4,y:2,terrain:"WALL"},{x:5,y:2,terrain:"WALL"}],objects:[{id:"test_rock_1",x:4,y:2,type:"ROCK",environment:"STONE",destructible:true,blocksMovement:true,breaksIntoTerrain:"PLAIN"},{id:"test_rock_2",x:5,y:2,type:"ROCK",environment:"STONE",destructible:true,blocksMovement:true,breaksIntoTerrain:"PLAIN"}]},
  versus_core_field:{id:"versus_core_field",name:"Three Fronts",width:14,height:9,terrain:[
    {x:3,y:0,terrain:"FOREST"},{x:4,y:0,terrain:"FOREST"},{x:3,y:1,terrain:"FOREST"},{x:4,y:1,terrain:"FOREST"},{x:5,y:1,terrain:"FOREST"},{x:9,y:0,terrain:"FOREST"},{x:10,y:0,terrain:"FOREST"},{x:9,y:1,terrain:"FOREST"},{x:10,y:1,terrain:"FOREST"},
    {x:6,y:2,terrain:"HIGH_GROUND",elevation:1},{x:7,y:2,terrain:"HIGH_GROUND",elevation:1},{x:6,y:3,terrain:"HIGH_GROUND",elevation:2},{x:7,y:3,terrain:"HIGH_GROUND",elevation:2},{x:6,y:4,terrain:"HIGH_GROUND",elevation:1},{x:7,y:4,terrain:"HIGH_GROUND",elevation:1},
    {x:3,y:6,terrain:"WATER"},{x:4,y:6,terrain:"WATER"},{x:5,y:6,terrain:"WATER"},{x:8,y:6,terrain:"WATER"},{x:9,y:6,terrain:"WATER"},{x:10,y:6,terrain:"WATER"},{x:4,y:7,terrain:"WATER"},{x:5,y:7,terrain:"WATER"},{x:8,y:7,terrain:"WATER"},{x:9,y:7,terrain:"WATER"},
    {x:5,y:4,terrain:"WALL"},{x:8,y:4,terrain:"WALL"},{x:5,y:5,terrain:"WALL"},{x:8,y:5,terrain:"WALL"}
  ],objects:[{id:"player_core_object",x:0,y:4,type:"CORE",environment:"STONE",destructible:false,blocksMovement:true},{id:"enemy_core_object",x:13,y:4,type:"CORE",environment:"STONE",destructible:false,blocksMovement:true},{id:"versus_rock_a",x:5,y:4,type:"ROCK",environment:"STONE",destructible:true,blocksMovement:true,breaksIntoTerrain:"PLAIN"},{id:"versus_rock_b",x:8,y:4,type:"ROCK",environment:"STONE",destructible:true,blocksMovement:true,breaksIntoTerrain:"PLAIN"}]}
};
export const MapDatabase=(()=>{function get(id){return MAPS[id]||null;}function createMap(id){const src=get(id);if(!src)throw new Error(`Unknown map: ${id}`);const tiles=[];for(let y=0;y<src.height;y++)for(let x=0;x<src.width;x++)tiles.push({x,y,terrain:"PLAIN",elevation:0});src.terrain.forEach(data=>{const tile=tiles.find(t=>t.x===data.x&&t.y===data.y);if(tile)Object.assign(tile,data);});return{id:src.id,name:src.name,width:src.width,height:src.height,tiles,objects:JSON.parse(JSON.stringify(src.objects||[]))};}return{get,createMap};})();
globalThis.MAPS=MAPS;
globalThis.MapDatabase=MapDatabase;
