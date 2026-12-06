import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {resolveCanonicalNeutralMapSkill} from '../src/pvp-headless-map-skills.mjs';
const deck=Array(20).fill('imperial_swordsman_card');
const terrain=(map,p)=>TacticalEngine.tile(map,p.x,p.y);
function start(size,seed=4451){
 const scenario={mode:'PVPVE',mapSize:size};
 let game=createOpeningGame({serverSeed:seed,mapSize:size,scenario,decks:[deck,deck]});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=game.battlefield.map,{mouths}=map.volcano.passages[0];
 const inner={x:mouths[0].x+Math.sign(mouths[1].x-mouths[0].x),y:mouths[0].y};
 const other={x:mouths[1].x-Math.sign(mouths[1].x-mouths[0].x),y:mouths[1].y};
 const actor=(team,where)=>withCanonicalEngines(game,({unitRuntime})=>unitRuntime.create({
  id:'passage-'+team,team,characterId:'imperial_swordsman',...where,map
 }));
 return {game,map,mouths,inner,other,actor};
}
test('a revealed map still hides an occupied passage until a living observer walks in',()=>{
 for(const size of ['LARGE','XLARGE']){
  const {game,map,mouths,inner,other,actor}=start(size);
  const intruder=actor('P',mouths[0]),guard=actor('E',mouths[1]);
  game.units.push(intruder,guard);
  beginCanonicalPlayerCardPhase(game);
  assert.equal(resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0).accepted,true);
  assert.equal(resolveCanonicalPlayerCommand(game,{type:'MOVE_UNIT',unitId:intruder.id,...inner},0).accepted,true);
  assert.deepEqual([intruder.x,intruder.y],[inner.x,inner.y]);
  const south={x:inner.x,y:inner.y+1},north={x:inner.x,y:inner.y-1};
  assert.equal(TacticalEngine.canOccupyFootprint(map,game.units,intruder,south.x,south.y,{ignoreElevation:true}),false);
  assert.equal(TacticalEngine.canOccupyFootprint(map,game.units,intruder,north.x,north.y,{ignoreElevation:true}),false);
  assert.ok(!TacticalEngine.canSee(map,guard,intruder,game.environmentState));
  assert.ok(projectCanonicalRendererSnapshot(game,0).units.some(u=>u.id===intruder.id));
  assert.ok(!projectCanonicalRendererSnapshot(structuredClone(game),1).units.some(u=>u.id===intruder.id));
  assert.ok(terrain(map,inner).coveredPassage);
  const near={x:(mouths[0].x+mouths[1].x)/2,y:inner.y};
  const world={map,units:game.units,environmentState:game.environmentState,stage:{intelMode:'FULL_VISIBILITY'}};
  Object.assign(guard,near);VerticalMobilityEngine.syncUnit(guard,terrain(map,near));
  assert.ok(TacticalEngine.canSee(map,guard,intruder,game.environmentState));
  assert.ok(TacticalEngine.teamCanIdentifyUnit(world,'E',intruder));
  assert.ok(projectCanonicalRendererSnapshot(structuredClone(game),1).units.some(u=>u.id===intruder.id));
  assert.ok(terrain(map,other).coveredPassage);
 }
});
test('the same map-skill reducer hits an outdoors target but not a covered unit in the warned area',()=>{
 const {game,map,inner,mouths,actor}=start('LARGE');
 const covered=actor('P',inner),open=actor('E',mouths[0]);
 game.units.push(covered,open);
 const boss=game.units.find(u=>u.boss?.arenaPatrol);
 const skill={...SkillDatabase.get('red_dragon_aerial_breath'),arenaSweep:true};
 assert.ok(!TacticalEngine.hasLineOfSight(map,boss,covered,skill,game.environmentState));
 assert.ok(!TacticalEngine.areaImpactTiles(map,boss,terrain(map,open),skill).some(t=>t.coveredPassage));
 const hp=[covered.hp,open.hp];
 withCanonicalEngines(game,(engine)=>{
  const hooks={pushLog:()=>{},handleDefeated:()=>{},damageUnitFlat:()=>{},stageEvent:()=>{},random:()=>.5};
  assert.equal(resolveCanonicalNeutralMapSkill(game,boss,{type:'AREA',skill,center:terrain(map,open),warning:{cells:[inner,mouths[0]]}},engine,hooks,()=>false),true);
 });
 assert.equal(covered.hp,hp[0]);
 assert.ok(open.hp<hp[1]);
});

test('a volcano match can still issue movement into the cave when both geology hazards are real',()=>{
 for(const size of ['LARGE','XLARGE']){
  const {game,map,mouths,inner,actor}=start(size);
  const {rockShoulder,rockCatchment,lavaCrossing}=map.volcano.passages[0];
  const env=game.environmentState;
  const ground=actor('P',mouths[0]),enemy=actor('E',mouths[1]);game.units.push(ground,enemy);
  const slide=EnvironmentEngine.apply({map,state:env,...rockShoulder,forces:['EXPLOSION']});
  assert.ok(slide.some(e=>e.type==='MASS_FLOW_TERRAIN_CHANGED'&&
    e.cells.some(p=>p.x===rockCatchment.x&&p.y===rockCatchment.y&&p.deposit>1)),
    JSON.stringify({size,rockShoulder,rockCatchment,slide:slide.filter(e=>e.type==='MASS_FLOW_TERRAIN_CHANGED')}));
  let wet=false;
  for(let i=0;i<8;i++){
   EnvironmentEngine.advanceEnvironmentTurn(map,env);EnvironmentEngine.tick(env);
   if((terrain(map,lavaCrossing).lavaDepth??0)>=.45){wet=true;break;}
  }
  assert.ok(wet,`${size} lava must actually block the surface`);
  assert.ok(!terrain(map,inner).lavaDepth);
  beginCanonicalPlayerCardPhase(game);
  assert.equal(resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0).accepted,true);
  assert.equal(resolveCanonicalPlayerCommand(game,{type:'MOVE_UNIT',unitId:ground.id,...inner},0).accepted,true);
  const clone=structuredClone(game);
  assert.ok(projectCanonicalRendererSnapshot(clone,0).units.some(u=>u.id===ground.id));
  assert.ok(!projectCanonicalRendererSnapshot(clone,1).units.some(u=>u.id===ground.id));
 }
});
