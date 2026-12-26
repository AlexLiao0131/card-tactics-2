import '../../js/tactical-action-controller.js';
import {createOpeningGame} from '../src/pvp-match-core.mjs';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';

import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';

const bleed={id:'BLEEDING',type:'DAMAGE_OVER_TIME',remaining:3,amount:12};
const phases=EnvironmentEngine.MOON_PHASES.map(p=>p.id);
for(const [idx,phase] of phases.entries()){
 test('moon prayer '+phase,()=>{
  const s=EnvironmentEngine.create({timeOfDay:'NIGHT',moonPhase:phase,weather:'RAIN'});
  const before=structuredClone(s),r=EnvironmentEngine.prayMoon(s);
  if(idx===4){assert.equal(r.ok,false);assert.deepEqual(s,before);return;}
  assert.equal(r.ok,true);assert.equal(s.moonPhase,phases[idx+Math.sign(4-idx)]);
  assert.deepEqual(s.climate,before.climate);assert.equal(s.weather,before.weather);
  const after=structuredClone(s);
  assert.equal(EnvironmentEngine.prayMoon(s).ok,false);assert.deepEqual(s,after);
  s.climate.turn+=8;
  if(s.moonPhase!=='FULL')assert.equal(EnvironmentEngine.prayMoon(s).ok,true);
 });
}
test('daytime prayer cannot mutate natural clock',()=>{
 const s=EnvironmentEngine.create({timeOfDay:'DAY',moonPhase:'NEW'});
 const before=structuredClone(s);
 assert.equal(EnvironmentEngine.prayMoon(s).reason,'DAYLIGHT');assert.deepEqual(s,before);
});
const deck=Array(20).fill('imperial_swordsman_card');
function fixture(run){
 const game=initializeCanonicalWorld({seed:952,mapSize:'XLARGE',decks:[deck,deck]});
 const opening=createOpeningGame({decks:[deck,deck],serverSeed:952});game.cards=opening.cards;game.randomState=5;game.round=20;game.phase='PLAYER_TACTICAL_PHASE';game.activeSeat=0;
 game.stageId=game.battlefield.stageId;const map=game.battlefield.map;map.objects=[];game.battlefield.cores=[];game.battlefield.deploymentPoints=[];
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 game.environmentState=EnvironmentEngine.create({timeOfDay:'NIGHT',moonPhase:'NEW'});
 return withCanonicalEngines(game,engine=>{
  const spawn=(id,team,x,y)=>engine.unitRuntime.create({id,characterId:'imperial_swordsman',team,x,y,map});
  const wolf=engine.unitRuntime.create({id:'wolf-fixture',characterId:'beast_wolfkin',team:'P',x:0,y:0,map});assert.equal(wolf.character.race,'WOLFKIN');
  const enemy=spawn('secret-enemy-id','E',map.width-1,map.height-1);
  const other=spawn('other-enemy','E',map.width-2,map.height-1);
  game.units=[wolf,enemy,other];enemy.effects=[{...bleed}];
  const world={map,units:game.units,environmentState:game.environmentState,stage:{mode:'VERSUS',intelMode:'DYNAMIC_INTEL'}};
  run({game,map,wolf,enemy,other,world,engine,spawn});
 });
}
test('XL opposite corner: anonymous scent remains distinct from visibility',()=>fixture(({world,enemy})=>{
 const marks=TacticalEngine.bloodTrailMarkers(world,'P');
 assert.deepEqual(marks.map(({x,y})=>({x,y})),[{x:enemy.x,y:enemy.y}]);
 assert.deepEqual(Object.keys(marks[0]).sort(),['layer','x','y','z']);
 assert.equal(TacticalEngine.teamCanIdentifyUnit(world,'P',enemy),false);
 assert.deepEqual(TacticalEngine.bloodTrailMarkers(world,'E'),[]);
}));
test('markers follow motion and disappear when bleeding ends',()=>fixture(({world,enemy})=>{
 enemy.x--;assert.equal(TacticalEngine.bloodTrailMarkers(world,'P')[0].x,enemy.x);
 enemy.effects[0].remaining=0;assert.deepEqual(TacticalEngine.bloodTrailMarkers(world,'P'),[]);
 enemy.effects=[];assert.deepEqual(TacticalEngine.bloodTrailMarkers(world,'P'),[]);
}));
test('duplicate trackers/cells collapse; last tracker death clears',()=>fixture(({world,wolf,enemy,other,spawn})=>{
 const wolf2=spawn('wolf2','P',1,0);wolf2.character={...wolf2.character,race:'WOLFKIN'};world.units.push(wolf2);
 other.x=enemy.x;other.y=enemy.y;other.effects=[{...bleed}];
 assert.equal(TacticalEngine.bloodTrailMarkers(world,'P').length,1);
 wolf.alive=false;assert.equal(TacticalEngine.bloodTrailMarkers(world,'P').length,1);
 wolf2.alive=false;assert.deepEqual(TacticalEngine.bloodTrailMarkers(world,'P'),[]);
}));
test('dead, hallucinated and allied contacts never expose a mark',()=>fixture(({world,wolf,enemy,other})=>{
 wolf.effects=[{...bleed}];enemy.alive=false;other.hallucination=true;other.effects=[{...bleed}];
 assert.deepEqual(TacticalEngine.bloodTrailMarkers(world,'P'),[]);
}));
test('official PvP seat snapshot excludes hidden enemy identity and other seat scent',()=>fixture(({game,enemy})=>{
 const own=projectCanonicalRendererSnapshot(game,0,19),opponent=projectCanonicalRendererSnapshot(game,1,19);
 assert.equal(own.units.some(x=>x.id===enemy.id),false);
 assert.deepEqual(own.presentation.bloodTrailMarkers.map(({x,y})=>[x,y]),[[enemy.x,enemy.y]]);
 assert.equal(JSON.stringify(own.presentation.bloodTrailMarkers).includes(enemy.id),false);
 assert.equal(opponent.presentation.bloodTrailMarkers,undefined);
}));

test('priest action uses existing cost and turn commit, and rejects another priest that night',()=>fixture(({game,world,map,engine,spawn})=>{
 const skill=globalThis.SkillDatabase.get('beast_moon_prayer');
 const priest=engine.unitRuntime.create({id:'priest-fixture',characterId:'church_bishop',team:'P',x:2,y:1,map});
 priest.character={...priest.character,race:'DEERKIN'};
 const opponent=engine.unitRuntime.create({id:'opposing-priest-fixture',characterId:'church_bishop',team:'E',x:3,y:1,map});
 opponent.character={...opponent.character,race:'DEERKIN'};
 priest.moved=priest.acted=priest.waited=false;opponent.moved=opponent.acted=opponent.waited=false;
 world.units.push(priest,opponent);
 const rt=engine.unitRuntime;
 const ctrl=globalThis.TacticalActionController.create({actionState:()=>world,
   canUseSkill:(u,s)=>rt.canUseSkill(u,s,world),consumeSkill:(u,s)=>rt.consumeSkill(u,s,world),
   effectiveSkill:(u,s)=>s,random:()=>.9,setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},
   setMode:()=>{},checkMatchEnd:()=>false,render:()=>{},pushLog:()=>{}});
 const before=priest.mana,otherMana=opponent.mana;
 assert.ok(rt.canUseSkill(priest,skill,world));
 assert.equal(ctrl.executeAutonomousSkill({attacker:priest,target:priest,skill}),true);
 assert.equal(priest.mana,before-24);assert.ok(priest.acted&&priest.moved&&priest.waited);
 assert.equal(game.environmentState.moonPhase,'WAXING_CRESCENT');
 assert.equal(ctrl.executeAutonomousSkill({attacker:opponent,target:opponent,skill}),false);
 assert.equal(opponent.mana,otherMana);assert.equal(opponent.acted,false);
}));
