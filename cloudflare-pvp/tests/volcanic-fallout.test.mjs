import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {VOLCANO} from '../../js/map-database.js';
import '../../js/battle-environment-controller.js';
import '../../js/environment-contact-engine.js';
import '../../js/unit-animation-engine.js';

const TEAM={PLAYER:'P',ENEMY:'E',NEUTRAL:'N'};
const deck=Array(20).fill('imperial_swordsman_card');
const seed=4451;
const step=(map,environment)=>{
  const list=EnvironmentEngine.advanceEnvironmentTurn(map,environment);
  EnvironmentEngine.tick(environment);
  return list;
};
const prepare=(map,environment)=>{
  for(let i=1;i<VOLCANO.firstEruption;i++)step(map,environment);
  return map.volcano.fallout;
};
const marks=snapshot=>snapshot.map.tiles.filter(t=>t.activeFields?.some(f=>f.name==='火山碎石落點'))
  .map(({x,y})=>`${x},${y}`).sort();
const keys=shots=>shots.map(({x,y})=>`${x},${y}`).sort();

test('exterior fallout has mirrored fixed landing warnings, then launches once from those saved cells',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const s of [1,seed,19827]){
  const world=BattleSetupEngine.create({TEAM,stageId:'versus_core_battle',battleSetup:{seed:s,scenario:{mode:'PVPVE',mapSize},deck,enemyDeck:deck}});
  const {map,environmentState:environment}=world;
  const warning=prepare(map,environment);
  assert.ok(warning?.shots.length>=2);
  assert.equal(warning.turn,VOLCANO.firstEruption);
  const shotKeys=new Set(keys(warning.shots)),border=VOLCANO.geology.causewayInset;
  const protectedKeys=new Set(keys(world.stage.deploymentPoints.flatMap(p=>[...p.area,...p.captureTiles])));
  for(const p of warning.shots){
    assert.ok(!protectedKeys.has(`${p.x},${p.y}`));
    assert.ok(p.y>border&&p.y<map.height-1-border);
    assert.ok(shotKeys.has(`${map.width-1-p.x},${map.height-1-p.y}`));
    assert.ok(map.volcano.vents.some(v=>v.x===p.fromX&&v.y===p.fromY));
    assert.ok(Math.abs(p.x-p.fromX)+Math.abs(p.y-p.fromY)>1);
  }
  const copy=structuredClone({map,environment});
  const e=step(map,environment).find(v=>v.type==='VOLCANIC_FALLOUT');
  assert.deepEqual(e.shots,warning.shots);
  assert.deepEqual(step(copy.map,copy.environment).find(v=>v.type==='VOLCANIC_FALLOUT'),e);
  assert.equal(e.damage,Math.round(MassFlowEngine.rockfallDamage(VOLCANO.rockRelease)));
  assert.equal(map.volcano.fallout,undefined);
  assert.ok(!step(map,environment).some(e=>e.type==='VOLCANIC_FALLOUT'));
 }
 const cave=MapGenerator.generateExpeditionSegment({size:'LARGE',seed});
 const env=EnvironmentEngine.create(VOLCANO.openingEnvironment);
 assert.equal(prepare(cave,env),undefined);
 assert.ok(!step(cave,env).some(e=>e.type==='VOLCANIC_FALLOUT'));
});

test('Worker reconnect keeps public fall markers, fixed projectile endpoints, and actual physical footprint hits',()=>{
 const scenario={mode:'PVPVE',mapSize:'LARGE'};
 let game=createOpeningGame({decks:[deck,deck],scenario,mapSize:scenario.mapSize,serverSeed:seed});
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 const {map}=game.battlefield,env=game.environmentState,warning=prepare(map,env);
 assert.deepEqual(marks(projectCanonicalRendererSnapshot(game,0,6)),keys(warning.shots));
 assert.deepEqual(marks(projectCanonicalRendererSnapshot(structuredClone(game),1,6)),keys(warning.shots));
 const logs=[];
 withCanonicalEngines(game,engine=>{
  const events=step(map,env),shots=events.find(e=>e.type==='VOLCANIC_FALLOUT');
  const lead=shots.shots[0],alt=shots.shots[1];
  const ground=engine.unitRuntime.create({id:'test_blast_ground',team:'P',characterId:'imperial_swordsman',x:lead.x,y:lead.y,map});
  const high=engine.unitRuntime.create({id:'test_blast_high',team:'E',characterId:'ophi_eagle',x:alt.x,y:alt.y,map});
  VerticalMobilityEngine.setMode(high,TacticalEngine.tile(map,high.x,high.y),'FLYING',{altitude:8});
  const spared=engine.unitRuntime.create({id:'test_blast_elsewhere',team:'E',characterId:'imperial_swordsman',x:1,y:map.height/2,map});
  const units=[ground,high,spared],hp=units.map(u=>u.hp);
  const ctx=BattleEnvironmentController.create({TEAM,state:()=>({map,environmentState:env,units}),pushLog:(...args)=>logs.push(args),
    stageEvent:()=>{},handleDefeated:()=>assert.fail('test target must survive')});
  globalThis.UnitAnimationEngine.clear();
  // Duplicate coordinates must not double-hit a body.
  ctx.resolveEnvironmentEvents([{...shots,shots:[...shots.shots,lead]},events.find(e=>e.type==="VOLCANIC_ERUPTION")]);
  assert.ok(ground.hp<hp[0]);assert.equal(high.hp,hp[1]);assert.equal(spared.hp,hp[2]);
  assert.equal(logs.filter(([l])=>l.includes('火山碎石砸中')).length,1);
  const playback=globalThis.UnitAnimationEngine.drain(),event=playback.find(e=>e.type==='VOLCANIC_FALLOUT');
  const eruption=playback.find(e=>e.type==='VOLCANIC_ERUPTION');
  assert.ok(eruption?.vents.length);
  assert.ok(event);
  game.lastPresentation={revision:7,events:[{...event,shots:event.shots.map(p=>({...p,hidden:'never'}))},{...eruption,unitId:'private',vents:[...eruption.vents,{x:0,y:0}]}],visibleBefore:[[],[]]};
 });
 for(const seat of [0,1]){
  const snapshot=projectCanonicalRendererSnapshot(game,seat,7);
  assert.deepEqual(marks(snapshot),[]);
  const event=snapshot.presentation.battleEvents.find(e=>e.type==='VOLCANIC_FALLOUT');
  assert.ok(event?.shots.length>0);
  const eruption=snapshot.presentation.battleEvents.find(e=>e.type==='VOLCANIC_ERUPTION');
  assert.deepEqual(eruption?.vents,map.volcano.vents.map(({x,y})=>({x,y})));
  assert.equal(eruption.unitId,undefined);
  assert.ok(event.shots.every(p=>Object.keys(p).sort().join(',')==='fromX,fromY,height,x,y'));
 }
});


test('normal Worker turn commands project each eruption anew and cool the previous downhill spill on both seats',()=>{
 for(const mapSize of ['LARGE','XLARGE']){
  const scenario={mode:'PVPVE',mapSize};
  let game=createOpeningGame({decks:[deck,deck],scenario,mapSize,serverSeed:seed});
  for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
  const {map}=game.battlefield;
  withCanonicalEngines(game,({unitRuntime})=>{
   for(const [seat,team] of ['P','E'].entries())game.units.push(unitRuntime.create({
    id:'test_lava_spectator_'+team,team,characterId:'imperial_swordsman',
    x:seat===0?0:map.width-1,y:Math.floor(map.height/2)-1,map}));
  });
  let revision=0;
  const reduce=(type,seat)=>{
   const result=experimentalTacticalCore.reduce(game,{type},{seat,revision});
   assert.equal(result.accepted,true,type);
   game=result.state;revision++;
  };
  reduce('BEGIN_BATTLE',0);
  const bursts=[],sweeps=[],phases=new Map();
  const deadline=VOLCANO.firstEruption+VOLCANO.period;
  for(let actions=0;game.environmentState.climate.turn<deadline;actions++){
   assert.ok(actions<deadline*4,'official Worker must reach the next eruption');
   const before=game.environmentState.climate.turn;
   reduce(game.phase.endsWith('CARD_PHASE')?'END_CARD_PHASE':'END_TACTICAL_PHASE',game.activeSeat);
   const turn=game.environmentState.climate.turn;
   if(turn===before)continue;
   const snapshot0=projectCanonicalRendererSnapshot(game,0,revision);
   const snapshot1=projectCanonicalRendererSnapshot(structuredClone(game),1,revision);
   const events=snapshot=>snapshot.presentation.battleEvents.filter(event=>event.type==='VOLCANIC_ERUPTION');
   assert.deepEqual(events(snapshot0),events(snapshot1));
   for(const event of events(snapshot0))bursts.push(event.turn);
   const raid=snap=>snap.presentation.battleEvents.filter(e=>e.kind==='BOSS_AERIAL_SWEEP');
   assert.deepEqual(raid(snapshot0),raid(snapshot1));
   for(const event of raid(snapshot0)){
    assert.ok(event.path.length>1);
    assert.ok(event.path.every(p=>Object.keys(p).sort().join(',')==='x,y,z'));
    assert.ok(!('targetId' in event),'public flight does not publish participants beneath it');
    sweeps.push(event.path);
   }
   assert.equal(snapshot0.presentation.environment.volcanicAtmosphere.phase,snapshot1.presentation.environment.volcanicAtmosphere.phase);
   phases.set(turn,snapshot0.presentation.environment.volcanicAtmosphere.phase);
  }
  assert.deepEqual(bursts,[VOLCANO.firstEruption,deadline]);
  assert.ok(sweeps.length>=6,'both seats must see the neutral flight even when terrain itself is hidden');
  const path=sweeps.flat();
  assert.ok(Math.max(...path.map(p=>p.y))-Math.min(...path.map(p=>p.y))>=map.height-4);
  assert.equal(phases.get(VOLCANO.firstEruption+VOLCANO.exteriorLava.eruptionTurns),'AFTERMATH');
  assert.equal(phases.get(deadline-1),'WARNING');
  assert.equal(phases.get(deadline),'ERUPTING');
 }
});
