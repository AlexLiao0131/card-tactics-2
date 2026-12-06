import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {VOLCANO} from '../../js/map-database.js';
import {MassFlowEngine} from '../../js/mass-flow-engine.js';

const pos=(x,y=1)=>({x,y});
const at=(m,x,y=1)=>TacticalEngine.tile(m,x,y);
const cycle={flow:false,charging:false,erupting:false,receding:false,coolingTurns:3};
const act=(map,mode)=>MassFlowEngine.advanceMolten(map,VOLCANO,{cycle:{...cycle,...mode}})
  .find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
const levels=map=>map.volcano.lake.map(({x,y})=>at(map,x,y).elevation+at(map,x,y).lavaDepth);

function setup({lip=.75,wall=false}={}){
 const map={width:7,height:3,tiles:[],objects:[],volcano:{
  lake:[pos(2),pos(3),pos(4)],vents:[pos(2),pos(4)],outlets:[pos(1),pos(5)],raidBounds:{left:1,right:5}
 }};
 for(let y=0;y<3;y++)for(let x=0;x<7;x++){
  const pool=y===1&&x>=2&&x<=4,outlet=y===1&&(x===1||x===5);
  map.tiles.push({x,y,basalt:true,terrain:x===5&&y===1&&wall?'WALL':'HIGH_GROUND',
    elevation:outlet?lip:pool?0:1,volcanic:pool||outlet,...(pool?{lavaDepth:.4}:{}),waterDepth:0});
 }
 HydrologyEngine.initializeMap(map);
 return map;
}

test('live magma storage rises by injected volume, and real spill lips or walls govern discharge',()=>{
 const low=setup(),high=setup({lip:2}),closed=setup({wall:true});
 for(const map of [low,high,closed]){
  const fill=act(map,{charging:true});
  assert.ok(fill.injected>0);assert.equal(fill.residual,0);
  assert.equal(fill.transferred,0);
 }
 assert.deepEqual(levels(low),levels(high),'changing outlet height cannot fabricate pre-eruption storage');
 assert.deepEqual(levels(low),levels(closed));
 const flow=map=>act(map,{flow:true,erupting:true});
 const a=flow(low),b=flow(high),c=flow(closed);
 assert.equal(a.residual,0);assert.equal(b.residual,0);assert.equal(c.residual,0);
 assert.ok(a.transferred>c.transferred&&c.transferred>0);
 assert.equal(b.transferred,0);
 assert.ok(levels(high)[0]>levels(low)[0]);
 assert.equal(at(closed,5).lavaDepth,undefined);
 assert.ok(at(closed,2).lavaOutflows.some(e=>e.x===1));
 assert.equal(at(closed,4).lavaOutflows,undefined);
 at(closed,5).terrain='HIGH_GROUND';
 assert.ok(act(closed,{flow:true}).transferred>0);
 assert.ok(at(closed,4).lavaOutflows.some(e=>e.x===5));
 const recession=act(low,{receding:true});
 assert.ok(recession.returned>0);assert.equal(recession.residual,0);
 assert.ok(low.tiles.every(t=>!t.lavaOutflows));
});

test('certified melting converts real bed volume and drains down a non-authored slope without adding water',()=>{
 const map=setup(),source=at(map,3,0),receiver=at(map,2,0);
 receiver.elevation=-1;
 const elevation=source.elevation,stock=MassFlowEngine.rockMass(source,map);
 const events=MassFlowEngine.meltRock(map,[source,source],{energy:.4});
 assert.equal(events.filter(e=>e.type==='VOLCANIC_ROCK_MELTED').length,1);
 assert.equal(source.elevation,elevation-.4);
 assert.ok(Math.abs(source.rockMass-(stock-.4))<1e-9);
 assert.equal(source.lavaDepth,.4);
 const result=act(map,{});
 assert.ok(result.transferred>0&&result.solidified>0);
 assert.equal(result.residual,0);
 assert.ok(source.lavaOutflows.some(edge=>edge.x===receiver.x&&edge.y===receiver.y));
 assert.ok(receiver.lavaDepth>0);
 assert.ok(map.tiles.every(t=>HydrologyEngine.waterDepth(t)===0));
});

test('closed crater outlets do not freeze existing downhill runoff; it flows and builds solid rock',()=>{
 const map=setup({lip:.1}),outlet=at(map,1),wet=at(map,1,0),quieter=at(map,0,0);
 wet.volcanic=quieter.volcanic=true;
 wet.elevation=-1;quieter.elevation=-2;
 outlet.lavaDepth=.8;
 const first=act(map,{receding:true,coolingTurns:2});
 assert.ok(first.transferred>0&&first.solidified>0);
 assert.equal(first.residual,0);
 assert.ok(outlet.lavaOutflows.some(e=>e.x===wet.x&&e.y===wet.y));
 assert.ok(map.volcano.vents.every(p=>!at(map,p.x,p.y).lavaOutflows));
 const lastElevation=wet.elevation;
 const second=act(map,{charging:true,coolingTurns:1});
 assert.ok(second.transferred>0&&second.solidified>0);
 assert.equal(second.residual,0);
 assert.ok(wet.lavaOutflows.some(e=>e.x===quieter.x&&e.y===quieter.y));
 assert.ok(wet.elevation>lastElevation);
 assert.ok(!map.tiles.some(t=>t.lavaDepth>0&&!map.volcano.lake.some(p=>p.x===t.x&&p.y===t.y)));
});

test('recession cannot spend the resting reservoir on previously spilled magma',()=>{
 const map=setup({lip:.3});
 for(const p of map.volcano.lake)at(map,p.x,p.y).lavaDepth=.51;
 const cooling=act(map,{receding:true,coolingTurns:2});
 assert.equal(cooling.residual,0);
 assert.deepEqual(levels(map),[.5,.5,.5]);
 assert.equal(cooling.returned,.03);
 // A lower volume from an old state is not refilled during recession.
 for(const p of map.volcano.lake)at(map,p.x,p.y).lavaDepth=.4;
 const alreadyLow=act(map,{receding:true});
 assert.equal(alreadyLow.residual,0);
 assert.equal(alreadyLow.returned,0);
 assert.equal(alreadyLow.injected,0);
 assert.deepEqual(levels(map),[.4,.4,.4]);
});

test('a solidified bank or changed slope can divert the same spilled magma to another legal low tile',()=>{
 const map=setup({lip:.1}),source=at(map,1),north=at(map,1,0),south=at(map,1,2);
 north.volcanic=south.volcanic=true;
 HydrologyEngine.deformTerrainBatch(map,[{x:1,y:0,setElevation:-1},{x:1,y:2,setElevation:2}]);
 source.lavaDepth=.8;
 assert.equal(act(map,{coolingTurns:3}).residual,0);
 assert.ok(source.lavaOutflows.some(e=>e.y===0));
 assert.ok(!source.lavaOutflows.some(e=>e.y===2));
 source.lavaDepth=.8;
 HydrologyEngine.deformTerrainBatch(map,[{x:1,y:0,setElevation:2},{x:1,y:2,setElevation:-1}]);
 assert.equal(act(map,{coolingTurns:3}).residual,0);
 assert.ok(source.lavaOutflows.some(e=>e.y===2));
 assert.ok(!source.lavaOutflows.some(e=>e.y===0));
});
