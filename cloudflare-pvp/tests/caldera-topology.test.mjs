import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {VOLCANO} from '../../js/map-database.js';
const key=({x,y})=>`${x},${y}`;
const at=(map,p)=>TacticalEngine.tile(map,p.x,p.y);
const avg=(arr)=>arr.reduce((a,b)=>a+b,0)/arr.length;
const stepLength=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
function bowlRadius(map,t){
 const x=(map.width-1)/2,y=(map.height-1)/2;
 return Math.hypot((t.x-x)/x,(t.y-y)/y);
}
function routeShape(map,path,unit){
 assert.ok(path.length>5);
 assert.ok(new Set(path.map(p=>p.y)).size>=3,'an authored route must actually bend on the tactical grid');
 path.forEach((p,i)=>{
  const t=at(map,p);
  assert.ok(t?.volcanicRidge&&!t.volcanic&&!t.coveredPassage&&!t.lavaDepth,'the upper branch is open terrain, not a roof or hidden corridor');
  if(i){
   assert.equal(stepLength(p,path[i-1]),1);
   assert.ok(TacticalEngine.canTraverseElevation(at(map,path[i-1]),t,unit));
  }
 });
}
test('volcano relief rises across the field, preserves a connected caldera and offers small mid-slope staging ledges and real switchbacks',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const seed of [1,2,7,11,42,4451,54321,123456]){
  const {map,cores,deploymentPoints}=MapGenerator.generateVersus({seed,scenario:{mode:'PVPVE',mapSize}});
  const {routes,lake,summitSwitchbacks,walkableSummitApproaches}=map.volcano;
  const pool=new Set(lake.map(key));
  const dry=map.tiles.filter(t=>!pool.has(key(t)));
  const ring=(lo,hi)=>dry.filter(t=>bowlRadius(map,t)>=lo&&bowlRadius(map,t)<hi).map(t=>t.elevation);
  const [outside,middle,inside]=[ring(.83,1.15),ring(.57,.83),ring(.17,.49)];
  assert.ok(avg(outside)<avg(middle)&&avg(middle)<avg(inside),`${mapSize} ${seed}: ${[outside,middle,inside].map(avg)}`);
  assert.ok(new Set(middle).size>=8,'middle flank relief cannot be a broad flat shelf');
  assert.equal(lake.length,48);
  const connected=new Set([key(lake[0])]);
  for(let i=0;i<lake.length;i++)for(const tile of lake)
   if(lake.some(from=>connected.has(key(from))&&stepLength(tile,from)===1))connected.add(key(tile));
  assert.equal(connected.size,lake.length);
  assert.ok(!map.tiles.some(t=>t.coveredPassage||t.passageMouth));
  const label=`${mapSize} ${seed}`;
  for(const core of cores){
   const start={x:core.owner==='PLAYER'?1:map.width-2,y:core.y};
   const u=UnitRuntimeEngine.create({id:`test-${core.owner}`,team:core.owner[0],characterId:'imperial_swordsman',...start,map});
   const reachable=TacticalEngine.movementDistances(map,[u],u,[start]);
   for(const {ridge,meeting,lavaCrossing,rockCatchment} of routes){
    routeShape(map,ridge,u);
    assert.ok(reachable.has(key(meeting))&&ridge.every(p=>reachable.has(key(p))),label);
    assert.ok(!ridge.some(p=>[key(lavaCrossing),key(rockCatchment)].includes(key(p))));
    assert.ok(at(map,meeting).elevation>at(map,start).elevation&&
      at(map,meeting).elevation<Math.max(...dry.map(t=>t.elevation)),label);
   }
   for(const path of summitSwitchbacks)routeShape(map,path,u);
   assert.ok(walkableSummitApproaches.every(p=>reachable.has(key(p))),label);
   assert.ok(walkableSummitApproaches.every(p=>TacticalEngine.distanceBetween(p,{...map.volcano.summit,footprint:{width:4,height:4}})===1));
  }
  const outposts=deploymentPoints.filter(p=>p.capturable);
  assert.equal(outposts.length,2);
  for(const [i,outpost] of outposts.entries()){
   assert.ok(outpost.area.length>=2&&outpost.area.length<=5);
   assert.ok(outpost.captureTiles.some(p=>key(p)===key(routes[i].meeting)));
   assert.ok(outpost.area.every(p=>!at(map,p).lavaDepth&&at(map,p).volcanicRidge));
  }
 }
});

test('moving onto high ground remains possible under a physical lava closure from either army, not merely in static generation',()=>{
 const seed=123456,mapSize='XLARGE';
 const {map,cores,deploymentPoints}=MapGenerator.generateVersus({seed,scenario:{mode:'PVPVE',mapSize}});
 HydrologyEngine.initializeMap(map);EnvironmentObjectEngine.initializeMap(map,{seed});
 const s=EnvironmentEngine.create({timeOfDay:'DAY'});
 const hazard=map.volcano.routes[0];
 EnvironmentResolver.resolve(map,s);
 const failures=EnvironmentEngine.apply({map,state:s,...hazard.rockShoulder,forces:['EXPLOSION']});
 assert.ok(failures.some(e=>e.type==='MASS_FLOW_TERRAIN_CHANGED'&&e.cells.some(p=>key(p)===key(hazard.rockCatchment)&&p.deposit>1)));
 for(let i=0;i<6;i++)EnvironmentEngine.advanceEnvironmentTurn(map,s);
 assert.ok(map.volcano.routes.every(r=>(at(map,r.lavaCrossing).lavaDepth??0)>=VOLCANO.geology.blockingDepth));
 for(const core of cores){
  const start={x:core.owner==='PLAYER'?1:map.width-2,y:core.y};
  const u=UnitRuntimeEngine.create({id:`test-${core.owner}`,team:core.owner[0],characterId:'imperial_swordsman',...start,map});
  const reachable=TacticalEngine.movementDistances(map,[u],u,[start]);
  assert.ok(deploymentPoints.filter(p=>p.capturable).every(p=>p.captureTiles.some(t=>reachable.has(key(t)))));
  assert.ok(map.volcano.walkableSummitApproaches.every(p=>reachable.has(key(p))));
  assert.ok(map.volcano.routes.every(r=>r.ridge.every(p=>!at(map,p).lavaDepth&&reachable.has(key(p)))));
 }
});
