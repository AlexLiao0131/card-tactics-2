import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore} from '../src/pvp-coop-room-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {NeutralActorEngine as AI} from '../../js/neutral-actor-engine.js';
import {createCanonicalEnvironmentController} from '../src/pvp-environment-controller.mjs';
import {applyCanonicalPostEngagementEffect} from '../src/pvp-headless-post-effect.mjs';

function arena(){
 const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:2},serverSeed:2112,
   partyCards:['imperial_swordsman_card','imperial_swordsman_card']});
 cooperativeTacticalCore.reduce(game,{type:'BEGIN_BATTLE'},{seat:0,revision:0});
 const map=game.battlefield.map;
 Object.assign(game.units[0],map.dungeon.exit);
 // The preceding room integration test fights the patrols. Here the
 // gate-clear fixture leaves the actual portal and boss creation untouched.
 game.stageState.encounterState.spawned.push({encounterId:game.stageState.expedition.clearIds[0],unitId:'finished-patrol-fixture'});
 cooperativeTacticalCore.reduce(game,{type:'ENTER_EXPEDITION_PORTAL',unitId:'party_0'},{seat:0,revision:1});
 const [p1,p2,boss]=game.units,map2=game.battlefield.map;
 const put=(u,x,y)=>{
   const tile=TacticalEngine.tile(map2,x,y);
   assert.equal(tile.terrain,'HIGH_GROUND');
   Object.assign(u,{x,y,moved:false,acted:false,waited:false});
   VerticalMobilityEngine.syncUnit(u,tile,{mode:'GROUND'});
 };
 return {game,map:map2,p1,p2,boss,put};
}
function plan(f,engine,round,n=0){
 return AI.planBossAction({map:f.map,units:f.game.units,unit:f.boss,round,runtime:engine.unitRuntime,
   random:typeof n==="function"?n:()=>n,environmentState:f.game.environmentState});
}

test('first boss cave has real giant, real boulders and molten landing cells',()=>{
 const f=arena();
 assert.equal(f.boss.monsterId,'lava_stone_giant');
 assert.equal(TacticalEngine.occupiedCells(f.boss).length,4);
 assert.equal(f.map.objects.filter(o=>EnvironmentObjectEngine.normalizeType(o.type)==='BOULDER').length,3);
 assert.ok(TacticalEngine.tile(f.map,4,1).lavaDepth>0);
 assert.equal(f.boss.character.visualId,'lava_stone_giant_default');
});

test('fetching a rock spends the actual neutral turn without any other attack',()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,2,4);
 const hp=[f.p1.hp,f.p2.hp];
 cooperativeTacticalCore.reduce(f.game,{type:'END_TACTICAL_PHASE'},{seat:0,revision:2});
 const result=cooperativeTacticalCore.reduce(f.game,{type:'END_TACTICAL_PHASE'},{seat:1,revision:3});
 assert.equal(result.state.round,2);
 assert.deepEqual([f.p1.hp,f.p2.hp],hp);
 assert.equal(EnvironmentObjectEngine.carriedObjects(f.map,f.boss.id).length,1);
 assert.ok(f.game.events.some(e=>e.text.includes('這回合不攻擊')));
 assert.ok(!f.game.pendingAttack);
});

test('quaking is warned one full round before resolving the same marked cells',()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,5,4);
 withCanonicalEngines(f.game,engine=>{
   f.boss.boss.firstTurn=1;
   const before=plan(f,engine,2);
   assert.equal(before.type,'WARNING');assert.equal(before.warning.skillId,'lava_giant_quake');
   assert.ok(before.warning.cells.length>4);
   assert.equal(before.warning.resolveRound,3);
   f.put(f.p1,2,5);
   const after=plan(f,engine,3);
   assert.equal(after.type,'AREA');
   assert.deepEqual(after.warning.cells,before.warning.cells);
   assert.equal(f.boss.boss.warning,null);
 });
});

for(const [expected,roll] of [['lava_giant_rock',0],['lava_giant_rock_smash',.99]])
test(`held rock picks ${expected} only at attack time, shatters once and spreads fragments`,()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,5,3);f.put(f.p2,5,4);
 const rock=EnvironmentObjectEngine.pickupAdjacentObject(f.map,f.boss,'BOULDER');
 assert.ok(rock);
 withCanonicalEngines(f.game,engine=>{
   const choice=plan(f,engine,1,roll);
   assert.equal(choice.type,'ATTACK');assert.equal(choice.skill.id,expected);
   const bystander=choice.target.id===f.p1.id?f.p2:f.p1,before=bystander.hp;
   const observed=[];
   engine.battleResolution.resolve({map:f.map,units:f.game.units,environmentState:f.game.environmentState,
     initiator:f.boss,target:choice.target,skill:choice.skill,actions:[]},{
       canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
       onObjectFragments:x=>observed.push(x)});
   assert.equal(EnvironmentObjectEngine.carriedObjects(f.map,f.boss.id).length,0);
   assert.equal(rock.destroyed,true);
   assert.equal(before-bystander.hp,choice.skill.carriedObjectFragments.damage);
   assert.equal(observed.length,1);
 });
});

test('random grab sends the selected role through the official trajectory and applies lava on the real landing',()=>{
 const f=arena();f.put(f.boss,4,3);f.put(f.p1,4,2);f.put(f.p2,6,3);
 for(const o of f.map.objects)o.destroyed=true;
 const logs=[];
 withCanonicalEngines(f.game,engine=>{
   const choice=plan(f,engine,1,0),rolls=[0,.99],alternate=plan(f,engine,1,()=>rolls.shift());
   assert.equal(plan(f,engine,1,.99).skill.id,'lava_giant_smash');
   assert.equal(choice.skill?.id,'lava_giant_toss');assert.equal(choice.target?.id,f.p1.id);
   assert.equal(alternate.skill?.id,'lava_giant_toss');assert.equal(alternate.target?.id,f.p2.id);
   f.game.randomState=1972;
   const hooks={pushLog:text=>logs.push(text),handleDefeated:(u)=>{u.alive=false;},stageEvent:()=>{},damageUnitFlat:()=>{}};
   const environment=createCanonicalEnvironmentController(f.game,hooks);
   const combat=engine.battleResolution.resolve({map:f.map,units:f.game.units,environmentState:f.game.environmentState,
     initiator:f.boss,target:f.p1,skill:choice.skill,actions:[]},{
     canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
     onDefeated:hooks.handleDefeated,onPostEffect:e=>applyCanonicalPostEngagementEffect(e,environment,hooks)});
   assert.ok(combat.results.some(r=>r.result.hit&&!r.result.evaded));
   assert.equal(f.p1.y,1);
   assert.ok(TacticalEngine.tile(f.map,f.p1.x,f.p1.y).lavaDepth>0);
   assert.ok(logs.some(s=>/熔岩/.test(s)),JSON.stringify(logs));
 });
});
