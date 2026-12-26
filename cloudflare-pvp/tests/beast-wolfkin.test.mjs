import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {selectMotion,MODEL_ROUTES} from '../../js/roster-battle-routes.js';
import {readFileSync} from 'node:fs';
const deck=Array(20).fill('beast_wolfkin_card');
const map={width:5,height:5,objects:[],tiles:Array.from({length:25},(_,i)=>({x:i%5,y:Math.floor(i/5),terrain:'PLAIN',elevation:0}))};
function fixture(run){
 const game={randomState:5,environmentState:EnvironmentEngine.create({timeOfDay:'NIGHT',moonPhase:'NEW'}),battlefield:{map},units:[]};
 return withCanonicalEngines(game,engine=>{
  const wolf=engine.unitRuntime.create({id:'wolf',characterId:'beast_wolfkin',loadoutId:'beast_wolfkin_default',team:'P',x:1,y:2,map});
  const target=engine.unitRuntime.create({id:'target',characterId:'imperial_swordsman',team:'E',x:2,y:2,map});
  const ally=engine.unitRuntime.create({id:'ally',characterId:'beast_wolfkin',team:'P',x:2,y:1,map});
  assert.ok(wolf&&target&&ally);
  game.units=[wolf,target,ally];
  const skill=SkillDatabase.get('beast_wolf_claw');
  run({game,engine,wolf,target,ally,skill});
 });
}
test('formal wolf card and loadout actually deploy in authoritative versus',()=>{
 let game=createOpeningGame({decks:[deck,deck],serverSeed:8172});
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(game);
 const point=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const result=resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'beast_wolfkin_card',...point},0);
 const wolf=game.units.find(u=>u.character.id==='beast_wolfkin');
 assert.ok(wolf);assert.equal(wolf.character.race,'WOLFKIN');
 assert.equal(wolf.character.faction,'BEAST');assert.ok(wolf.acted&&wolf.moved&&wolf.waited);
 assert.ok(wolf.character.passives.includes('WOLFKIN_BLOOD_TRAIL'));
});
test('moon fury power uses actual eight phases, no weather dependence and no doubling',()=>fixture(({game,engine,wolf,skill})=>{
 for(const phase of EnvironmentEngine.MOON_PHASES){
  EnvironmentEngine.setMoonPhase(game.environmentState,phase.id);
  const effective=engine.unitRuntime.applyResourceScaling(wolf,skill,game.environmentState);
  assert.ok(Math.abs(effective.power-(1+phase.illumination*.2))<1e-9,phase.id);
  assert.equal(engine.unitRuntime.applyResourceScaling(wolf,effective,game.environmentState).power,effective.power);
 }
 EnvironmentEngine.setTimeOfDay(game.environmentState,'DAY');
 assert.equal(engine.unitRuntime.applyResourceScaling(wolf,skill,game.environmentState).power,1);
}));
test('full moon movement passives update once, end when phase changes and cannot be dispelled',()=>fixture(({game,engine,wolf})=>{
 const e=game.environmentState,base=wolf.character.combat.move;
 EnvironmentEngine.setMoonPhase(e,'FULL');
 engine.effect.syncConditionalPassives([wolf],e,{map});
 assert.equal(wolf.character.combat.move,base+1);
 engine.effect.syncConditionalPassives([wolf],e,{map});
 assert.equal(wolf.character.combat.move,base+1);
 assert.ok(!engine.effect.positiveBuffChoices(wolf).some(x=>x.id==='WOLFKIN_FULL_MOON_MOVE'));
 EnvironmentEngine.setTimeOfDay(e,'DAY');engine.effect.syncConditionalPassives([wolf],e,{map});
 assert.equal(wolf.character.combat.move,base);
}));
test('pack hunt is an accuracy bonus only, legal flanking ally, no stack or counter',()=>fixture(({game,wolf,target,ally,skill})=>{
 const e=game.environmentState;EnvironmentEngine.setTimeOfDay(e,'DAY');
 const solve=(units,role='INITIATOR')=>TacticalEngine.resolve(map,wolf,target,skill,{environmentState:e,units,role,forceHit:true,disableCrit:true}).result;
 const baseline=solve([wolf,target]),group=solve(game.units);
 assert.equal(group.targetAccuracyBonus,10);
 assert.equal(group.damage,baseline.damage);
 assert.equal(group.hc,Math.min(99,baseline.hc+10));
 assert.equal(solve(game.units,'COUNTER').targetAccuracyBonus,undefined);
 ally.x=1;ally.y=2;assert.equal(solve(game.units).targetAccuracyBonus,undefined);
 ally.x=2;ally.y=1;ally.alive=false;assert.equal(solve(game.units).targetAccuracyBonus,undefined);
}));
test('desktop and mobile model files contain every routed canonical motion and correct budgets',()=>{
 const read=(name)=>{const b=readFileSync(new URL('../../assets/actors/pilot/'+name,import.meta.url));return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));};
 const desktop=read('beast_wolfkin.glb'),mobile=read('beast_wolfkin-mobile512-rgba.glb');
 for(const j of [desktop,mobile]){
  const clips=new Set(j.animations.map(a=>a.name)),spec=MODEL_ROUTES.beast_wolfkin;
  for(const [state,event] of [['IDLE',{}],['WALK',{}],['ATTACK',{skillId:'beast_wolf_claw'}],['HURT',{}],['DEATH',{}]]){
   const clip=selectMotion(spec,{},state,event);assert.ok(clips.has(clip),state+': '+clip);
  }
  assert.match(j.asset.copyright,/CC BY 4.0/);assert.equal(j.skins[0].joints.length,41);
 }
 const tris=j=>j.meshes.flatMap(x=>x.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);
 assert.equal(tris(mobile),19593);assert.ok(tris(desktop)>tris(mobile));
});
