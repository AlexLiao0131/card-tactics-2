import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {MassFlowEngine} from '../../js/mass-flow-engine.js';
import {VOLCANO} from '../../js/map-database.js';

function field(){
 const map={id:'test_crossing',width:7,height:6,objects:[],tiles:[]};
 for(let y=0;y<6;y++)for(let x=0;x<7;x++)
  map.tiles.push({x,y,elevation:0,terrain:'WALL',waterDepth:0,basalt:true});
 return map;
}
const at=(m,x,y)=>TacticalEngine.tile(m,x,y);
function open(m,x,y,elevation=0,props={}){
 const t=at(m,x,y);Object.assign(t,{terrain:'HIGH_GROUND',elevation},props);return t;
}
function pawn(map,x,y){
 return UnitRuntimeEngine.create({id:'test-sword',team:'P',characterId:'imperial_swordsman',x,y,map});
}
const move=(m,u,x,y)=>TacticalEngine.canActiveMove(m,[u],u,x,y);

test('natural lava blocks an opted-in road through its existing depth rule, then crust allows passage again',()=>{
 const m=field();
 m.volcano={vents:[],raidBounds:{left:1,right:5}};
 const crossing=open(m,2,2,-1,{surfaceDisruption:{lavaCrossing:true}});
 const source=open(m,2,1,0,{volcanic:true,lavaDepth:1.5});
 const covered=open(m,2,3,-3,{coveredPassage:{id:'quiet'},surfaceDisruption:{lavaCrossing:true}});
 open(m,1,2,0);open(m,3,2,0);open(m,1,4,0);open(m,2,4,0);open(m,3,4,0);
 const u=pawn(m,1,2),alternate=pawn(m,1,4);
 const advance=flow=>MassFlowEngine.advanceMolten(m,VOLCANO,{cycle:{flow,coolingTurns:1}})
   .find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
 assert.ok(move(m,u,2,2));
 const swell=advance(true);
 assert.equal(swell.residual,0);
 assert.equal(swell.injected,0,'the road never creates lava');
 assert.ok(source.lavaOutflows.some(edge=>edge.x===2&&edge.y===2));
 assert.ok(crossing.lavaDepth>=VOLCANO.geology.blockingDepth);
 assert.ok(!move(m,u,2,2),'lava blocks the same surface a ground unit previously crossed');
 assert.ok(move(m,alternate,2,4),'separate route stays traversable');
 assert.equal(covered.lavaDepth,undefined,'an interior floor is not a lava sink from the surface');
 const crust=advance(false);
 assert.equal(crust.residual,0);
 assert.equal(crossing.lavaDepth,undefined);
 assert.ok(crossing.elevation>-1&&move(m,u,2,2),'the resulting real rock supports traversal');
});

test('an existing player explosion drops conserved real rock into a choke while a covered bypass stays walkable',()=>{
 const m=field(),source=open(m,2,1,4,{rockMass:5.5,rockCohesion:.6});
 const choke=open(m,2,2,-.6,{surfaceDisruption:{rockCatchment:true}});
 const covered=open(m,2,3,-3,{coveredPassage:{id:'quiet'}});
 open(m,1,2);open(m,3,2);open(m,1,4);open(m,2,4);open(m,3,4);
 const state=EnvironmentEngine.create({timeOfDay:'DAY'});
 HydrologyEngine.initializeMap(m);EnvironmentResolver.resolve(m,state);
 const u=pawn(m,1,2),alternate=pawn(m,1,4);
 assert.ok(move(m,u,2,2));
 const initial=structuredClone(m);
 const trace=MassFlowEngine.trace(m,source,'ROCK',5.5*(.35+1.25*.18));
 const forecast=MassFlowEngine.previewGround(m,trace).find(p=>p.x===2&&p.y===2);
 assert.ok(forecast?.deposit>2);
 assert.deepEqual(m,initial,'preview is read only');
 const events=EnvironmentEngine.apply({map:m,state,x:2,y:1,forces:['EXPLOSION']});
 const e=events.find(e=>e.type==='MASS_FLOW_TERRAIN_CHANGED'&&e.material==='ROCK');
 assert.ok(e&&e.changed);
 assert.ok(Math.abs(e.totalErosion-e.totalDeposit-e.totalSuspended)<1e-9);
 assert.equal(choke.elevation,forecast.elevationAfter);
 assert.ok(choke.debrisMass>2&&source.rockMass<5.5);
 assert.ok(!move(m,u,2,2),'the elevation itself blocks the move; no extra closed-route flag');
 assert.equal(covered.elevation,-3);
 assert.ok(move(m,alternate,2,4));
});

test('authored volcano roads really close, harden, and let ground troops detour despite a player-triggered rockfall',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const seed of [7,123456]){
  const {map,deploymentPoints}=MapGenerator.generateVersus({seed,scenario:{mode:'PVPVE',mapSize}});
  HydrologyEngine.initializeMap(map);EnvironmentObjectEngine.initializeMap(map,{seed});
  const state=EnvironmentEngine.create({timeOfDay:'DAY'});
  EnvironmentResolver.resolve(map,state);
  const [first,other]=map.volcano.routes;
  assert.ok(first&&other);
  const shoulder=first.rockShoulder,catchment=first.rockCatchment;
  const foot=at(map,catchment.x,catchment.y);
  const rockScout=pawn(map,catchment.x-1,catchment.y);
  assert.ok(move(map,rockScout,foot.x,foot.y));
  const impact=EnvironmentEngine.apply({map,state,x:shoulder.x,y:shoulder.y,forces:['EXPLOSION']});
  assert.ok(impact.some(e=>e.type==='MASS_FLOW_TERRAIN_CHANGED'&&e.cells.some(p=>p.x===foot.x&&p.y===foot.y&&p.deposit>1)));
  assert.equal(move(map,rockScout,foot.x,foot.y),false);
  const crosses=[first,other].map(({lavaCrossing})=>({tile:at(map,lavaCrossing.x,lavaCrossing.y),
    unit:pawn(map,lavaCrossing.x-1,lavaCrossing.y),closed:false}));
  assert.ok(crosses.every(({tile,unit})=>move(map,unit,tile.x,tile.y)));
  let overlapped=false;
  for(let i=0;i<VOLCANO.firstEruption+VOLCANO.period-1;i++){
   const e=EnvironmentEngine.advanceEnvironmentTurn(map,state);
   EnvironmentEngine.tick(state);
   assert.equal(e.find(e=>e.type==='VOLCANIC_LAVA_BALANCE').residual,0);
   for(const {area,captureTiles} of deploymentPoints)
    for(const p of [...area,...captureTiles])assert.ok(!(at(map,p.x,p.y).lavaDepth>0),'protected staging remains dry');
   for(const crossing of crosses){
    const {tile,unit}=crossing;
    if(tile.lavaDepth>=VOLCANO.geology.blockingDepth){
     crossing.closed=true;
     assert.ok(!move(map,unit,tile.x,tile.y));
    }
   }
   if(crosses.every(({tile})=>tile.lavaDepth>=VOLCANO.geology.blockingDepth)){
    const enter=other.ridge[0],exit=other.ridge.at(-1),u=pawn(map,enter.x,enter.y);
    const d=TacticalEngine.movementDistances(map,[u],u,[u]);
    assert.ok(d.has(`${exit.x},${exit.y}`),'elevated open ridge moves across active lava');
    for(const t of map.tiles.filter(t=>t.volcanicRidge))assert.ok(!(t.lavaDepth>0),'the physically separated ridge stays dry');
    overlapped=true;
   }
  }
  assert.ok(overlapped&&crosses.every(({tile,unit,closed})=>closed&&!tile.lavaDepth&&move(map,unit,tile.x,tile.y)),
    `first cooling reopens both real split tracks: ${mapSize} ${seed}`);
 }
});
