// Authored volcanic battlefield and environmental tuning. Existing map and
// terrain parameters are not overridden. Volume is in tile-height units (milli).
export const VOLCANO=Object.freeze({
  id:"VOLCANO",label:"火山熔岩",size:"LARGE",summitSpan:4,
  openingEnvironment:Object.freeze({weather:"CLEAR",climatePool:null}),naturalEcology:false,
  firstEruption:3,period:6,
  geology:Object.freeze({causewayInset:2,terraceStep:2,channelBankWidth:2,ridgeWidth:3,ridgeInset:3,
    openingChannelDepth:.82,openingBasinDepth:1.28,blockingDepth:.45}),
  pulseVolume:1200,ambientCrust:100,wetCrust:300,transferNumerator:1,transferDenominator:2,
  ashIntensity:1.1,ashDecay:.72,ashReach:4,
  rockRelease:.6
});
export const isDeepVolcanicLava=tile=>Number(tile?.lavaDepth||0)>=VOLCANO.geology.blockingDepth;
export const MAPS={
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
