import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import '../../js/environment-contact-engine.js';
import {VOLCANO} from '../../js/map-database.js';
import '../../js/battle-environment-controller.js';

const seed=4451;
const make=()=>MapGenerator.generateVersus({seed,theme:VOLCANO.id});
const team={PLAYER:'P',ENEMY:'E',NEUTRAL:'N'};
const deck=Array(20).fill('imperial_swordsman_card');
const normalize=t=>[t.elevation,t.terrain,t.lavaDepth??0];
const at=(m,{x,y})=>TacticalEngine.tile(m,x,y);
function clearEnv(){
  const s=EnvironmentEngine.create({timeOfDay:"DAY",wind:{x:1,y:0,strength:1}});
  EnvironmentEngine.setWeather(s,"CLEAR",null,{duration:20,applyPulse:false});
  return s;
}
function init(){
  const {map}=make();EnvironmentObjectEngine.initializeMap(map,{seed});HydrologyEngine.initializeMap(map);
  return {map,environment:clearEnv()};
}
function step(map,environment){
  const events=EnvironmentEngine.advanceEnvironmentTurn(map,environment);
  EnvironmentEngine.tick(environment);
  return events;
}

test('volcano is opt-in, deterministic, symmetric and preserves official objective parameters',()=>{
  const a=make(),b=make(),norm=MapGenerator.generateVersus({seed});
  assert.deepEqual(a,b);
  assert.equal(a.meta.validation,'PASS');assert.equal(a.meta.theme,VOLCANO.id);
  assert.equal(norm.map.volcano,undefined);
  assert.throws(()=>MapGenerator.generateVersus({seed,theme:'UNKNOWN'}),/Unknown battlefield theme/);
  assert.deepEqual(a.cores.map(c=>c.hp),norm.cores.map(c=>c.hp));
  const summit=a.map.volcano.summit;
  const caldera=a.map.tiles.filter(t=>t.x>=summit.x&&t.x<summit.x+summit.width&&
    t.y>=summit.y&&t.y<summit.y+summit.height);
  assert.equal(caldera.length,VOLCANO.summitSpan**2);
  assert.equal(new Set(caldera.map(t=>t.elevation)).size,1);
  assert.ok(caldera.every(t=>t.volcanic&&t.lavaDepth>=VOLCANO.geology.blockingDepth));
  assert.ok(Math.max(...a.map.tiles.map(t=>t.elevation))-caldera[0].elevation>=VOLCANO.geology.terraceStep);
  assert.ok(a.map.tiles.every(t=>t.elevation===at(a.map,{x:a.map.width-1-t.x,y:a.map.height-1-t.y}).elevation));
  assert.ok(a.deploymentPoints.every(p=>[...p.area,...p.captureTiles].every(position=>!at(a.map,position).volcanic)));
  assert.ok(a.cores.every(c=>!at(a.map,c).volcanic));
});

test('normal browser and current official online setup remain on original natural map',()=>{
  const local=BattleSetupEngine.create({stageId:'versus_core_battle',battleSetup:{seed,mapSize:'MEDIUM',deck,enemyDeck:deck},TEAM:team});
  const volcano=BattleSetupEngine.create({stageId:'versus_core_battle',battleSetup:{seed,mapTheme:VOLCANO.id,deck,enemyDeck:deck},TEAM:team});
  const pvp=initializeCanonicalWorld({seed,mapSize:'MEDIUM',decks:[deck,deck]});
  assert.equal(local.map.id,'generated_versus_medium_'+seed);
  assert.equal(volcano.map.id,'generated_volcano_'+seed);
  assert.equal(pvp.battlefield.map.id,local.map.id);
  assert.equal(pvp.battlefield.map.volcano,undefined);
  assert.equal(volcano.stage.coreRules.hp,local.stage.coreRules.hp);
  assert.equal(volcano.environmentState.weather,"VOLCANIC");
  assert.equal(volcano.units.length,0);
});

test('canonical environment clock warns, erupts and drifts LOS-blocking ash without transporting water twice',()=>{
  const {map,environment}=init();
  const outside=map.tiles.filter(t=>!t.volcanic&&!t.surfaceDisruption?.lavaCrossing).map(t=>[t,normalize(t)]);
  let warning,eruption;
  for(let t=1;t<=VOLCANO.firstEruption;t++){
    const events=step(map,environment);
    if(t===VOLCANO.firstEruption-1)warning=events;
    if(t===VOLCANO.firstEruption)eruption=events;
    assert.equal(events.find(e=>e.type==="HYDROLOGY_CYCLE_BALANCE").transportSteps,1);
  }
  assert.equal(warning.filter(e=>e.type==='VOLCANIC_ERUPTION_WARNING').length,1);
  assert.equal(warning.filter(e=>e.type==='VOLCANIC_ERUPTION').length,0);
  assert.equal(eruption.filter(e=>e.type==='VOLCANIC_ERUPTION').length,1);
  assert.ok(eruption.some(e=>e.type==='MASS_FLOW'&&e.source==='VOLCANIC_ERUPTION'));
  assert.ok(!eruption.some(e=>e.type==='ELEVATION_CHANGED'&&e.source==='VOLCANIC_LAVA'));
  assert.ok(map.tiles.some(t=>t.lavaDepth>0));
  const first=eruption.find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
  assert.ok(first.transferred>0&&first.solidified===0&&first.after>0);
  assert.equal(first.residual,0);
  assert.ok(first.injected>0);
  const lake=map.volcano.lake.map(p=>at(map,p));
  // Actual lava spill removes exact volume from the supplied lake.
  assert.equal(lake.reduce((v,t)=>v+Math.round(t.lavaDepth*1000),0),
    Math.round(1000*(first.before+first.injected-first.returned-first.spilled)));
  assert.ok(map.volcano.vents.every(v=>EnvironmentEngine.visionModifier(environment,v.x,v.y).blocked));
  const copy=structuredClone({map,environment});
  const events=step(map,environment);
  assert.deepEqual(step(copy.map,copy.environment),events);
  assert.deepEqual(copy.map,map);
  assert.equal(events.find(e=>e.type==='VOLCANIC_LAVA_BALANCE').residual,0);
  assert.ok(map.tiles.some(t=>EnvironmentEngine.effectAt(environment,t.x,t.y).some(e=>e.source==='VOLCANIC_ASH')));
  for(const [t,prior] of outside)assert.deepEqual(normalize(t),prior);
});


test('an expired saved volcano timer recovers on its original cadence without replaying an old eruption',()=>{
 const {map,environment}=init(),due=VOLCANO.firstEruption+VOLCANO.period;
 environment.climate.turn=due-2;
 map.volcano.nextEruption=VOLCANO.firstEruption;
 const warning=step(map,environment);
 assert.equal(warning.find(e=>e.type==='VOLCANIC_ERUPTION_WARNING')?.eruptionTurn,due);
 assert.ok(!warning.some(e=>e.type==='VOLCANIC_ERUPTION'));
 const eruption=step(map,environment).filter(e=>e.type==='VOLCANIC_ERUPTION');
 assert.equal(eruption.length,1);
 assert.equal(eruption[0].turn,due);
 assert.equal(map.volcano.nextEruption,due+VOLCANO.period);
});

test('water increases cooling but does not invent or consume water during lava transport',()=>{
  const {map}=make();
  const precise=structuredClone(map),wet=structuredClone(map);
  const first=m=>MassFlowEngine.advanceMolten(m,VOLCANO,{inflow:VOLCANO.pulseVolume,wet:m===wet}).find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
  const dry=first(precise),rain=first(wet);
  assert.equal(dry.residual,0);assert.equal(rain.residual,0);
  assert.ok(rain.solidified>dry.solidified);
  assert.ok(preservesZeroWater(precise)&&preservesZeroWater(wet));
});
function preservesZeroWater(map){return map.tiles.every(t=>HydrologyEngine.waterDepth(t)===0);}

test('existing battle hazard controller applies lava fire only to physically intersecting units',()=>{
  const {map,environmentState}= {map:make().map,environmentState:clearEnv()};
  const tile=at(map,map.volcano.vents[0]);tile.lavaDepth=.4;
  const log=[],defeated=[];
  const unit={id:'test',alive:true,hp:100,team:'P',x:tile.x,y:tile.y,z:tile.elevation,character:{name:'測試步兵',collision:{height:1},combat:{hp:100},passives:[]},effects:[]};
  const previous=globalThis.EffectEngine;
  globalThis.EffectEngine={hasEffect:()=>false,applyDamage:(u,n,details)=>{assert.equal(details.damageType,'FIRE');u.hp-=n;return{hpLoss:n};}};
  try{
    const battle=BattleEnvironmentController.create({TEAM:team,state:()=>({map,environmentState,units:[unit]}),
      stageEvent:()=>{},pushLog:(...entry)=>log.push(entry),handleDefeated:(...args)=>defeated.push(args)});
    assert.equal(battle.applyEnvironmentHazardToUnit(unit),EnvironmentEngine.HAZARD.BURNING_DAMAGE);
    assert.ok(log.some(([line])=>line.includes('熔岩傷害')));
    unit.character.verticalMobility={canFly:true};
    assert.equal(VerticalMobilityEngine.setMode(unit,tile,"FLYING",{altitude:2}).ok,true);
    assert.equal(battle.applyEnvironmentHazardToUnit(unit),0);
    assert.equal(defeated.length,0);
  }finally{globalThis.EffectEngine=previous;}
});

test('basalt caldera opens with stationary lava at the mouths and two dry protected approaches at both sizes',()=>{
  for(const mapSize of ['LARGE','XLARGE'])for(const s of [0,1,seed,19827]){
    const {map,cores,deploymentPoints}=MapGenerator.generateVersus({seed:s,scenario:{mode:'PVPVE',mapSize}});
    assert.ok(map.tiles.every(t=>t.basalt&&TerrainMaterial.isRock(t)&&t.terrain!=='FOREST'));
    assert.ok(map.tiles.every(t=>t.lavaDepth===at(map,{x:map.width-1-t.x,y:map.height-1-t.y}).lavaDepth));
    const lake=map.volcano.lake.map(p=>at(map,p));
    const connected=new Set([lake[0]]);
    for(const cell of connected)for(const next of lake)
      if(Math.abs(cell.x-next.x)+Math.abs(cell.y-next.y)===1)connected.add(next);
    assert.equal(connected.size,lake.length);
    assert.equal(lake.length,48);
    assert.ok(lake.every(t=>t.lavaDepth>=VOLCANO.geology.blockingDepth&&t.lavaDepth===lake[0].lavaDepth&&!t.lavaOutflows));
    assert.ok(map.volcano.outlets.every(p=>!at(map,p).lavaDepth&&at(map,p).elevation>lake[0].elevation+lake[0].lavaDepth));
    assert.ok(map.tiles.some(t=>TerrainMaterial.exposedCliffFace(map,t)));
    const unit=UnitRuntimeEngine.create({id:'walker',team:'P',characterId:'imperial_swordsman',...cores[0],map});
    const reachable=TacticalEngine.movementDistances(map,[unit],unit,[{x:1,y:cores[0].y}]);
    for(const p of deploymentPoints.filter(p=>p.capturable)){
      assert.ok(p.area.every(c=>!at(map,c).lavaDepth));
      assert.ok(p.captureTiles.some(c=>reachable.has(`${c.x},${c.y}`)));
    }
    const summit=map.volcano.summit;
    assert.ok(reachable.has(`${summit.x-1},${summit.y+1}`));
    assert.ok(map.tiles.filter(t=>t.lavaDepth>=VOLCANO.geology.blockingDepth)
      .every(t=>!reachable.has(`${t.x},${t.y}`)));
  }
});

test('lava movement blockage follows actual changing depth; shallow flow and cooled basalt are not walls',()=>{
  const {map,environment}=init(),vent=at(map,map.volcano.vents[0]);
  const pawn=UnitRuntimeEngine.create({id:'walker',team:'P',characterId:'imperial_swordsman',x:vent.x,y:vent.y,map});
  assert.equal(TacticalEngine.canOccupyTerrain(pawn,vent),false);
  for(const depth of [VOLCANO.geology.blockingDepth-.01,0]){
    assert.equal(TacticalEngine.canOccupyTerrain(pawn,{...vent,lavaDepth:depth}),true);
  }
  const initial=map.tiles.map(t=>t.lavaDepth||0);
  const events=step(map,environment);
  const balance=events.find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
  assert.ok(balance.before>0&&balance.transferred===0&&balance.solidified===0);
  assert.equal(balance.residual,0);
  assert.notDeepEqual(map.tiles.map(t=>t.lavaDepth||0),initial);
  const flying={...pawn,character:{...pawn.character,verticalMobility:{canFly:true}}};
  const hot={...vent,lavaDepth:.82};
  // A verified flying unit uses actual clearance, not a fire-immunity label.
  assert.equal(VerticalMobilityEngine.setMode(flying,hot,'FLYING',{altitude:2}).ok,true);
  assert.equal(VerticalMobilityEngine.canOccupyTerrain(flying,hot),true);
  assert.equal(VerticalMobilityEngine.setMode(flying,hot,'GROUND').reason,'DEEP_LAVA');
});

test('caldera waterline counts down, spills over real lips, then sets as conserved ground before the next cycle',()=>{
 for(const mapSize of ['LARGE','XLARGE']) for(const currentSeed of [seed,19827]){
  const {map}=MapGenerator.generateVersus({seed:currentSeed,scenario:{mode:'PVPVE',mapSize}});
  EnvironmentObjectEngine.initializeMap(map,{seed:currentSeed});HydrologyEngine.initializeMap(map);
  const env=clearEnv();
  const mouths=map.volcano.vents.map(v=>at(map,v));
  const outlets=map.volcano.outlets.map(v=>at(map,v));
  const lake=map.volcano.lake.map(t=>at(map,t));
  const slopes=map.tiles.filter(t=>!lake.includes(t));
  const levels=()=>mouths.map(t=>t.elevation+t.lavaDepth);
  const initial=levels();let prior=initial,depositHeight=0,runoffDuringCooling=0;
  const eruptionTurns=[];
  assert.equal(map.tiles.filter(t=>t.lavaDepth>0).length,lake.length);
  assert.ok(map.tiles.some(t=>t.volcanic&&t.elevation<0&&!t.lavaDepth));
  assert.deepEqual(new Set(map.tiles.map(t=>t.volcanicFacies)),new Set(['ASH','BASALT','GLASS','SCORIA']));
  for(let turn=1;turn<=VOLCANO.firstEruption+2*VOLCANO.period;turn++){
   const events=step(map,env),balance=events.find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
   const erupted=events.some(e=>e.type==='VOLCANIC_ERUPTION');
   if(erupted)eruptionTurns.push(turn);
   assert.equal(balance.residual,0);
   assert.ok(lake.every(t=>Math.abs(t.elevation+t.lavaDepth-levels()[0])<=.00101));
   let moved=0;
   for(const t of map.tiles)for(const edge of t.lavaOutflows||[]){
    assert.equal(Math.abs(t.x-edge.x)+Math.abs(t.y-edge.y),1);
    assert.ok(at(map,edge).volcanic||at(map,edge).surfaceDisruption?.lavaCrossing);
    if(lake.includes(t))assert.equal(at(map,edge),outlets[mouths.indexOf(t)]);
    moved+=Math.round(edge.volume*1000);
   }
   assert.equal(moved,Math.round(balance.transferred*1000));
   if(turn<VOLCANO.firstEruption){
    assert.ok(levels().every((h,i)=>h>prior[i]&&h<outlets[i].elevation));
    assert.ok(slopes.every(t=>!t.lavaDepth));assert.equal(moved,0);prior=levels();
   }else if((turn-VOLCANO.firstEruption)%VOLCANO.period<VOLCANO.exteriorLava.eruptionTurns){
    assert.ok(moved>0);assert.equal(balance.solidified,0);
    assert.ok(levels().every((h,i)=>h>=outlets[i].elevation));
    assert.ok(slopes.some(t=>t.lavaDepth>0));
    if(turn===VOLCANO.firstEruption)assert.ok(outlets.every(t=>t.lavaDepth>0));
   }else{
    assert.ok(lake.every(t=>!t.lavaOutflows),'recession closes only the crater supply');
    if(moved>0)runoffDuringCooling++;
    const changes=events.filter(e=>e.type==='ELEVATION_CHANGED'&&e.source==='VOLCANIC_LAVA');
    for(const e of changes){
     const t=at(map,e);assert.ok(!lake.includes(t)&&TerrainMaterial.isRock(t));
     assert.ok(e.to>e.from);depositHeight+=e.to-e.from;
    }
    if((turn+1-VOLCANO.firstEruption)%VOLCANO.period===0)assert.ok(slopes.every(t=>!t.lavaDepth));
   }
  }
  assert.ok(depositHeight>0&&runoffDuringCooling>=2);
  assert.deepEqual(eruptionTurns,[0,1,2].map(i=>VOLCANO.firstEruption+i*VOLCANO.period));
 }
 assert.equal(MapGenerator.generateVersus({seed}).map.tiles.some(t=>t.volcanicFacies||t.lavaOutflows),false);
});

test('lava surface is clipped at its real free height and a curtain requires directed flow',async()=>{
  const {VisualSurfaceResolver}=await import('../../js/visual-surface-resolver.js');
  const {ELEVATION_HEIGHT}=await import('../../js/coordinate-system.js');
  const resolver=new VisualSurfaceResolver();
  const a={x:0,y:0,elevation:2,lavaDepth:1},b={x:1,y:0,elevation:0,lavaDepth:.5};
  const p=(x,y,z)=>({x,y:y*ELEVATION_HEIGHT,z});
  const la=p(1,2,-1),lb=p(1,2,1),fa=p(1,0,-1),fb=p(1,0,1);
  // A raised rock corner must cut the molten plane, not get covered by it.
  resolver.registerRenderedSurfaceGeometry(a,{triangles:[[p(-1,4,-1),la,lb]]});
  resolver.registerRenderedSurfaceGeometry(b,{triangles:[[fa,fb,p(3,0,1)]]});
  resolver.registerRenderedCliffGeometry(a,{dx:1,dy:0},{lip:[la,lb],foot:[fa,fb],
    segments:[{topA:la,topB:lb,bottomA:fa,bottomB:fb,normal:{x:1,z:0}}],drop:2});
  const before=resolver.moltenSurfaceGeometry([a,b]);
  assert.ok(before.polygons.find(f=>f.tile===a).points.some(p=>p.clipped));
  assert.ok(before.polygons.find(f=>f.tile===a).points.every(p=>Math.abs(p.waterY-3*ELEVATION_HEIGHT)<1e-8));
  assert.equal(before.falls.length,0);
  a.lavaOutflows=[{x:1,y:0,volume:.3}];
  const molten=resolver.moltenSurfaceGeometry([a,b]);
  assert.equal(molten.falls.length,1);
  assert.ok(molten.falls[0].points.some(p=>p.waterY===.5*ELEVATION_HEIGHT));
  assert.equal(a.waterDepth,undefined);
  a.lavaDepth=0;
  const cooled=resolver.moltenSurfaceGeometry([a,b]);
  assert.equal(cooled.falls.length,0);
  assert.ok(cooled.polygons.every(p=>p.tile===b));
});

test('volcanic weather, real vent smoke and smouldering wood exist on entry and follow eruption clock',()=>{
  const setup=BattleSetupEngine.create({stageId:'versus_core_battle',battleSetup:{seed,mapTheme:VOLCANO.id,deck,enemyDeck:deck},TEAM:team});
  const {map,environmentState:env}=setup;
  const sky=()=>EnvironmentEngine.climateSnapshot(env);
  assert.equal(sky().legacyWeather,'VOLCANIC');
  assert.equal(sky().volcanicAtmosphere.phase,'ACTIVE');
  assert.ok(map.volcano.vents.every(t=>EnvironmentEngine.effectAt(env,t.x,t.y).some(e=>e.source==='VOLCANIC_ASH')));
  assert.ok(map.objects.some(o=>o.charred&&o.type==='DEAD_TREE'&&!o.blocksMovement));
  assert.ok(map.objects.some(o=>o.charred&&o.smoldering&&EnvironmentEngine.isBurning(env,o.x,o.y)));
  for(let t=1;t<=VOLCANO.firstEruption+1;t++){
    step(map,env);
    if(t===VOLCANO.firstEruption-1)assert.equal(sky().volcanicAtmosphere.phase,'WARNING');
    if(t===VOLCANO.firstEruption)assert.equal(sky().volcanicAtmosphere.phase,'ERUPTING');
    if(t===VOLCANO.firstEruption+1)assert.equal(sky().volcanicAtmosphere.phase,'ERUPTING');
  }
  EnvRain();
  function EnvRain(){
    EnvironmentEngine.setWeather(env,'RAIN',map,{duration:1,applyPulse:false});
    assert.equal(sky().legacyWeather,'RAIN');
    assert.ok(sky().volcanicAtmosphere.ash>0);
    assert.equal(EnvironmentEngine.precipitationAt(env).type,'RAIN');
    step(map,env);step(map,env);
    assert.equal(sky().legacyWeather,'VOLCANIC');
  }
  assert.equal(EnvironmentEngine.climateSnapshot(clearEnv()).volcanicAtmosphere,undefined);
});

test('rock towers and gullies preserve both shore routes and both summit climbs through two eruptions',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const currentSeed of [seed,19827]){
  const {map,cores,deploymentPoints}=MapGenerator.generateVersus({seed:currentSeed,scenario:{mode:'PVPVE',mapSize}});
  EnvironmentObjectEngine.initializeMap(map,{seed:currentSeed});
  HydrologyEngine.initializeMap(map);
  const env=EnvironmentEngine.create(VOLCANO.openingEnvironment);
  EnvironmentEngine.initializeVolcano(map,env);
  const z0=map.tiles.map(t=>t.elevation);
  assert.ok(map.tiles.filter(t=>t.elevation<=-VOLCANO.geology.gullyDepth&&!t.lavaDepth).length>=2);
  for(let turn=0;turn<=VOLCANO.firstEruption+VOLCANO.period;turn++){
   if(turn)step(map,env);
   for(const core of cores){
    const from={x:core.owner==='PLAYER'?1:map.width-2,y:core.y};
    const unit=UnitRuntimeEngine.create({id:'route_probe',team:'P',characterId:'imperial_swordsman',...from,map});
    const reachable=TacticalEngine.movementDistances(map,[unit],unit,[from]);
    const shore=VOLCANO.geology.causewayInset;
    assert.ok([shore,map.height-1-shore].every(y=>reachable.has(`${from.x},${y}`)),`shore ${mapSize}/${currentSeed}/${turn}`);
    const summit=map.volcano.summit;
    const bankX=core.owner==='PLAYER'?summit.x-1:summit.x+summit.width;
    assert.ok(reachable.has(`${bankX},${summit.y+1}`),`bank ${mapSize}/${currentSeed}/${turn}`);
    for(const point of deploymentPoints.filter(p=>p.capturable))assert.ok(point.captureTiles.some(p=>reachable.has(`${p.x},${p.y}`)));
   }
  }
  assert.notDeepEqual(map.tiles.map(t=>t.elevation),z0);
 }
});

test('red dragon occupies and lands in the continuous lake; ordinary melee still connects from both dry banks',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const s of [4451,19827,4059215390]){
  const scenario={mode:'PVPVE',mapSize};
  const {map,units}=BattleSetupEngine.create({stageId:'versus_core_battle',TEAM:team,
    battleSetup:{seed:s,scenario,deck,enemyDeck:deck}});
  const {x,y,width,height}=map.volcano.summit;
  const boss=units.find(u=>u.monsterId==='ancient_red_dragon');
  assert.ok(boss,`boss: ${mapSize}/${s}`);
  assert.deepEqual([boss.x,boss.y],[x,y]);
  const pad=TacticalEngine.occupiedCells(boss).map(t=>at(map,t)),z=pad[0].elevation;
  assert.equal(pad.length,width*height);
  assert.ok(pad.every(t=>t.elevation===z&&t.lavaDepth>=VOLCANO.geology.blockingDepth&&TacticalEngine.canOccupyTerrain(boss,t)));
  assert.equal(VerticalMobilityEngine.setMode(boss,pad[0],'FLYING',{altitude:4}).ok,true);
  assert.equal(VerticalMobilityEngine.setMode(boss,pad[0],'GROUND').ok,true);
  for(const [ventY,crestY] of [[y-1,y-4],[y+height,y+height+3]]){
   const edge=map.tiles.filter(t=>t.y===ventY&&t.x>=x&&t.x<x+width);
   assert.ok(edge.some(t=>t.elevation===z&&t.lavaDepth>=VOLCANO.geology.blockingDepth));
   const crest=map.tiles.filter(t=>t.y===crestY&&t.x>=x&&t.x<x+width);
   assert.ok(crest.some(t=>t.elevation>=z+VOLCANO.geology.terraceStep&&t.volcanicFacies==='SCORIA'));
  }
  for(const sideX of [x-1,x+width]){
    const shelf=at(map,{x:sideX,y:y+1});
    const pawn=UnitRuntimeEngine.create({id:'melee',team:'P',characterId:'imperial_swordsman',x:sideX,y:y+1,map});
    assert.ok(!shelf.lavaDepth);
    assert.equal(TacticalEngine.canOccupyTerrain(pawn,pad[0]),false);
    const logs=[];
    assert.ok(TacticalEngine.canTarget(map,pawn,boss,SkillDatabase.get('slash'),null,(r,d)=>logs.push([r,d])),JSON.stringify(logs));
  }
 }
});

test('rain on the caldera cannot make molten-capable ground stance or landing illegal',()=>{
 const scenario={mode:'PVPVE',mapSize:'LARGE'};
 const {map,units,environmentState}=BattleSetupEngine.create({stageId:'versus_core_battle',TEAM:team,
   battleSetup:{seed,scenario,deck,enemyDeck:deck}});
 const boss=units.find(u=>u.monsterId==='ancient_red_dragon'),origin=at(map,boss);
 EnvironmentEngine.setWeather(environmentState,'HEAVY_RAIN',map,{duration:8,applyPulse:false});
 for(let i=0;i<VOLCANO.firstEruption+1;i++)step(map,environmentState);
 assert.ok(origin.lavaDepth>=VOLCANO.geology.blockingDepth);
 assert.ok(!HydrologyEngine.isWater(origin),'contacting rain vaporizes rather than covering the crater');
 // A pre-update in-flight room may still restore layered water. Legacy
 // collision stays compatible until the first canonical contact step clears it.
 HydrologyEngine.addWater(origin,.2);
 assert.ok(HydrologyEngine.isWater(origin));
 assert.equal(VerticalMobilityEngine.describe(boss,origin).mode,'GROUND');
 assert.ok(TacticalEngine.canOccupyFootprint(map,units,boss,boss.x,boss.y,{ignoreElevation:true}));
 assert.equal(VerticalMobilityEngine.setMode(boss,origin,'FLYING',{altitude:4}).ok,true);
 const result=VerticalMobilityEngine.setMode(boss,origin,'GROUND');
 assert.equal(result.ok,true);assert.equal(result.state.mode,'GROUND');
 EnvironmentEngine.resolveMoltenWaterContact(map,environmentState);
 assert.ok(!HydrologyEngine.isWater(origin));
});

test('the same crater overflow actually reaches both lower foothills over successive eruptions',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const currentSeed of [7,42,4451,123456]){
  const {map,deploymentPoints}=MapGenerator.generateVersus({seed:currentSeed,scenario:{mode:'PVPVE',mapSize}});
  EnvironmentObjectEngine.initializeMap(map,{seed:currentSeed});HydrologyEngine.initializeMap(map);
  const state=clearEnv(),basins=map.volcano.runout.basins,lips=map.volcano.outlets;
  const edgeKey=({x,y})=>`${x},${y}`;
  const first=VOLCANO.firstEruption,period=VOLCANO.period;
  let fronts=[],basinPeaks=[];
  for(let t=1;t<=first+3*period-1;t++){
   const ev=step(map,state),balance=ev.find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
   assert.equal(balance.residual,0);
   if(t<first)continue;
   if((t-first)%period===0){
    fronts=lips.map(lip=>new Set([edgeKey(lip)]));basinPeaks=[0,0];
    assert.ok(balance.spilled>0);
   }
   for(const front of fronts){
    let changed;
    do{
     changed=false;
     for(const tile of map.tiles){
      if(!front.has(edgeKey(tile)))continue;
      for(const edge of tile.lavaOutflows||[]){
       const dest=edgeKey(edge);
       if(!front.has(dest)){front.add(dest);changed=true;}
      }
     }
    }while(changed);
   }
   basins.forEach((p,i)=>{
    if(fronts[i].has(edgeKey(p)))basinPeaks[i]=Math.max(basinPeaks[i],at(map,p).lavaDepth||0);
   });
   if((t+1-first)%period===0){
    assert.ok(basinPeaks.every(depth=>depth>0),JSON.stringify({mapSize,currentSeed,t,basinPeaks}));
    assert.ok(basins.every(p=>!at(map,p).lavaDepth),'the foothill pool cools, not a permanent fake river');
   }
   for(const point of deploymentPoints)for(const pos of [...point.area,...point.captureTiles])
    assert.equal(at(map,pos).lavaDepth,undefined,'no direct flooding on the protected routes and objectives');
  }
 }
});


test('ordinary spell lava delivers the same existing contact hazard and airborne immunity',()=>{
 const map={width:1,height:1,objects:[],tiles:[{x:0,y:0,elevation:0,terrain:'PLAIN',waterDepth:0}]};
 HydrologyEngine.initializeMap(map);const env=EnvironmentEngine.create({weather:'CLEAR'}),tile=map.tiles[0];
 MassFlowEngine.addSpellMolten(map,[tile],{depth:.35});
 const unit={id:'spell-ground',alive:true,hp:100,team:'P',x:0,y:0,z:0,character:{name:'spell-ground',collision:{height:1},combat:{hp:100},passives:[]},effects:[]};
 const previous=globalThis.EffectEngine;globalThis.EffectEngine={hasEffect:()=>false,applyDamage:(u,n,details)=>{assert.equal(details.damageType,'FIRE');u.hp-=n;return{hpLoss:n};}};
 try{
   const battle=BattleEnvironmentController.create({TEAM:team,state:()=>({map,environmentState:env,units:[unit]}),
     stageEvent:()=>{},pushLog:()=>{},handleDefeated:()=>assert.fail('unexpected death')});
   assert.equal(battle.applyEnvironmentHazardToUnit(unit),EnvironmentEngine.HAZARD.BURNING_DAMAGE);
   assert.equal(map.volcano,undefined);
   unit.character.verticalMobility={canFly:true};assert.ok(VerticalMobilityEngine.setMode(unit,tile,'FLYING',{altitude:2}).ok);
   assert.equal(battle.applyEnvironmentHazardToUnit(unit),0);
 }finally{globalThis.EffectEngine=previous;}
});
