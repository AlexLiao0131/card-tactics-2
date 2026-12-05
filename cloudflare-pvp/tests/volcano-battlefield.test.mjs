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
  const h=Math.max(...a.map.tiles.map(t=>t.elevation));
  const summit=a.map.tiles.filter(t=>t.elevation===h);
  assert.equal(summit.length,VOLCANO.summitSpan**2);
  assert.ok(summit.every(t=>!t.volcanic));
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
  assert.equal(volcano.environmentState.weather,"CLEAR");
  assert.equal(volcano.units.length,0);
});

test('canonical environment clock warns, erupts, deposits conserved basalt and drifts LOS-blocking ash',()=>{
  const {map,environment}=init();
  const outside=map.tiles.filter(t=>!t.volcanic).map(t=>[t,normalize(t)]);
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
  assert.ok(eruption.some(e=>e.type==='ELEVATION_CHANGED'&&e.source==='VOLCANIC_LAVA'));
  assert.ok(map.tiles.some(t=>t.lavaDepth>0));
  const first=eruption.find(e=>e.type==='VOLCANIC_LAVA_BALANCE');
  assert.ok(first.transferred>0&&first.solidified>0&&first.after>0);
  assert.equal(first.residual,0);
  assert.equal(first.injected,VOLCANO.pulseVolume*map.volcano.vents.length/1000);
  assert.ok(map.volcano.vents.every(v=>EnvironmentEngine.visionModifier(environment,v.x,v.y).blocked));
  const copy=structuredClone({map,environment});
  const events=step(map,environment);
  assert.deepEqual(step(copy.map,copy.environment),events);
  assert.deepEqual(copy.map,map);
  assert.equal(events.find(e=>e.type==='VOLCANIC_LAVA_BALANCE').residual,0);
  assert.ok(map.tiles.some(t=>EnvironmentEngine.effectAt(environment,t.x,t.y).some(e=>e.source==='VOLCANIC_ASH')));
  for(const [t,prior] of outside)assert.deepEqual(normalize(t),prior);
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

test('basalt caldera opens with real continuous lava, actual cliffs and two dry protected approaches at both sizes',()=>{
  for(const mapSize of ['LARGE','XLARGE'])for(const s of [0,1,seed,19827]){
    const {map,cores,deploymentPoints}=MapGenerator.generateVersus({seed:s,scenario:{mode:'PVPVE',mapSize}});
    assert.ok(map.tiles.every(t=>t.basalt&&TerrainMaterial.isRock(t)&&t.terrain!=='FOREST'));
    assert.ok(map.tiles.every(t=>t.lavaDepth===at(map,{x:map.width-1-t.x,y:map.height-1-t.y}).lavaDepth));
    for(const vent of map.volcano.vents){
      const t=at(map,vent);assert.ok(t.lavaDepth>=VOLCANO.geology.blockingDepth);
      const direction=vent.y<map.height/2?-1:1;
      assert.ok(at(map,{x:t.x,y:t.y+direction}).lavaDepth>0);
    }
    assert.ok(map.tiles.some(t=>TerrainMaterial.exposedCliffFace(map,t)));
    const unit=UnitRuntimeEngine.create({id:'walker',team:'P',characterId:'imperial_swordsman',...cores[0],map});
    const reachable=TacticalEngine.movementDistances(map,[unit],unit,[{x:1,y:cores[0].y}]);
    for(const p of deploymentPoints.filter(p=>p.capturable)){
      assert.ok(p.area.every(c=>!at(map,c).lavaDepth));
      assert.ok(p.captureTiles.some(c=>reachable.has(`${c.x},${c.y}`)));
    }
    const summit=map.volcano.summit;
    assert.ok(map.tiles.filter(t=>t.y>=summit.y&&t.y<summit.y+summit.height&&t.x>=summit.x&&t.x<summit.x+summit.width)
      .every(t=>reachable.has(`${t.x},${t.y}`)));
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
  assert.ok(balance.before>0&&balance.transferred>0&&balance.solidified>0);
  assert.equal(balance.residual,0);
  assert.notDeepEqual(map.tiles.map(t=>t.lavaDepth||0),initial);
  const flying={...pawn,character:{...pawn.character,verticalMobility:{canFly:true}}};
  const hot={...vent,lavaDepth:.82};
  // A verified flying unit uses actual clearance, not a fire-immunity label.
  assert.equal(VerticalMobilityEngine.setMode(flying,hot,'FLYING',{altitude:2}).ok,true);
  assert.equal(VerticalMobilityEngine.canOccupyTerrain(flying,hot),true);
  assert.equal(VerticalMobilityEngine.setMode(flying,hot,'GROUND').reason,'DEEP_LAVA');
});
