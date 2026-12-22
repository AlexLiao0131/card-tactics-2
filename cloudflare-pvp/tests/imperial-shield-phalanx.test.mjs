import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {officialEngagementForecast} from '../../js/battle-engagement-forecast.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const slash=SkillDatabase.get('heavy_slash'),incoming=SkillDatabase.get('slash'),spear=SkillDatabase.get('thrust');
const makeMap=()=>({id:'shield-phalanx',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))});
function make(map,id,team,x,y,characterId,facing='N'){
 const unit=UnitRuntimeEngine.create({id,team,characterId,x,y,map});assert.ok(unit);
 Object.assign(unit,{x,y,z:0,facing,acted:false,waited:false,moved:false});return unit;
}
function setup(map=makeMap()){
 const guard=make(map,'guard','P',3,4,'imperial_heavy_guard'),other=make(map,'other','P',4,4,'imperial_heavy_guard'),
       a=make(map,'a','P',3,5,'imperial_spearman'),b=make(map,'b','P',4,5,'imperial_spearman'),
       bow=make(map,'bow','P',3,6,'imperial_archer'),enemy=make(map,'enemy','E',3,3,'imperial_swordsman','S');
 enemy.hp=guard.hp=10000;
 return {map,guard,other,a,b,bow,enemy,units:[guard,other,a,b,bow,enemy]};
}
const hooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}});
const plan=w=>TacticalEngine.formationStrike(w.map,w.units,w.guard,w.enemy,slash,{canUseSkill:hooks().canUseSkill});
const defend=w=>TacticalEngine.formationGuardSupport(w.map,w.units,w.guard,w.enemy,incoming,{canUseSkill:hooks().canUseSkill});
const resolve=(w,extra)=>createBattleResolution({random:()=>.01}).resolve({map:w.map,units:w.units,...extra},hooks());
test('actual guard gear and separate rear contacts preserve spear attack/defense and do not give sword infantry new rules',()=>{
 const w=setup(),p=plan(w);
 assert.equal(TacticalEngine.formationRule(w.guard).id,'PHALANX_SHIELD');
 assert.equal(TacticalEngine.formationRule(w.enemy),null);
 assert.equal(p.atk,null);assert.equal(p.bonus,0);assert.deepEqual(p.contributors.map(u=>u.id),['guard']);
 assert.deepEqual(p.rear.map(r=>[r.unit.id,r.skill.id]),[['a','thrust'],['bow','imperial_bow_shot']]);
 assert.equal(TacticalEngine.formationBonus(w.guard,2),0);assert.equal(TacticalEngine.formationBonus(w.a,2),.25);
 assert.equal(TacticalEngine.formationBraced(w.map,w.units,w.guard),true);
 w.b.facing='E';assert.equal(TacticalEngine.formationBraced(w.map,w.units,w.guard),false);
});
test('shield rank requires actual rear location, same facing and height, alive ready allies and legal targets',()=>{
 const w=setup();assert.equal(defend(w).length,2);
 w.a.facing='S';assert.equal(defend(w).length,0);
 w.a.facing='N';w.a.acted=true;assert.equal(defend(w).length,0);
 w.a.acted=false;w.a.z=1;assert.equal(defend(w).length,0);
 w.a.z=0;w.a.x=2;assert.equal(defend(w).length,0);
 w.a.x=3;w.enemy.x=2;w.enemy.y=4;assert.equal(defend(w).length,0);
 w.enemy.x=3;w.enemy.y=3;const archer=make(w.map,'ranged','E',3,2,'imperial_archer','S');assert.equal(TacticalEngine.formationGuardSupport(w.map,[...w.units,archer],w.guard,archer,SkillDatabase.get('imperial_bow_shot')).length,0);
 w.a.effects=[{id:'STUN',type:'STUN',classification:'NEGATIVE'}];assert.equal(defend(w).length,0);
});
test('active heavy slash uses single sword attack plus actual spear and arrow, paid only once',()=>{
 const w=setup(),f=officialEngagementForecast({map:w.map,units:w.units,attacker:w.guard,defender:w.enemy,skill:slash});
 assert.equal(f.formationCount,3);assert.deepEqual(f.formationRear.map(r=>r.type),['PIERCE','SHOT']);
 UnitAnimationEngine.clear();const r=resolve(w,{initiator:w.guard,target:w.enemy,skill:slash});
 assert.deepEqual(r.results.map(e=>[e.actor.id,e.skill.id]),[['guard','heavy_slash'],['a','thrust'],['bow','imperial_bow_shot']]);
 assert.ok(w.a.acted&&w.bow.acted);assert.equal(w.other.acted,false);assert.equal(w.b.acted,false);
 assert.ok(UnitAnimationEngine.drain().some(e=>e.unitId==='a'&&e.skillId==='thrust'));
});
test('guard reaction gives legal rear counter without a free sword attack, and cannot repeat when spent',()=>{
 const w=setup(),r=resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}});
 assert.equal(r.results[0].resolved.defense.success,true);
 assert.deepEqual(r.results.map(e=>[e.actor.id,e.skill.id]),[['enemy','slash'],['a','thrust'],['bow','imperial_bow_shot']]);
 assert.equal(w.a.acted,true);assert.equal(w.bow.acted,true);
 const second=resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}});
 assert.equal(second.results.length,1);
});
test('accepting without a shield block does not automatically counter; side attack and spent spear do not trigger',()=>{
 const w=setup();assert.equal(resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming}).results.length,1);
 w.enemy.x=2;w.enemy.y=4;
 assert.equal(resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}}).results.length,1);
});
test('frontal selected counter joins rear attacks; changing armor or losing shield front breaks the mixed formation',()=>{
 const w=setup();
 const r=resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming,reaction:{type:'COUNTER',skill:slash}});
 assert.ok(r.results.some(e=>e.actor.id==='guard'&&e.skill.id==='heavy_slash'));
 assert.ok(r.results.some(e=>e.actor.id==='a'&&e.skill.id==='thrust'));
 const noShield=setup();noShield.guard.character={...noShield.guard.character,armor:{...noShield.guard.character.armor,types:['HEAVY']}};
 assert.equal(TacticalEngine.formationRule(noShield.guard),null);assert.equal(plan(noShield).rear.length,0);
 const killed=setup();killed.guard.hp=1;
 const death=resolve(killed,{initiator:killed.enemy,target:killed.guard,skill:incoming,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}});
 assert.equal(killed.guard.alive,false);assert.equal(death.results.length,1);assert.equal(killed.a.acted,false);
});
test('autonomous heavy guard selects an actual shield block and rear counter, not a free sword action',()=>{
 const w=setup();w.guard.acted=true;w.guard.waited=true;
 const r=resolve(w,{initiator:w.enemy,target:w.guard,skill:incoming,autonomousReaction:true});
 assert.equal(r.context.reaction.type,'DEFENSE');
 assert.equal(r.results[0].resolved.defense.method.method,'GUARD');
 assert.deepEqual(r.results.map(e=>e.actor.id),['enemy','a','bow']);
 assert.deepEqual(r.results[1].formationParticipantIds,['a','bow']);
});
test('canonical PvP declare/react uses the same shield-front guard support settlement',()=>{
 const deck=Array(20).fill('imperial_spearman_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const w=setup(map);for(const u of w.units)u.team=u.team==='P'?'E':'P';g.units.push(...w.units);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:w.enemy.id,targetId:w.guard.id,skillId:incoming.id},0).accepted,true);
 const done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'DEFENSE',methodId:'large_shield_guard'},1);
 assert.equal(done.accepted,true);assert.doesNotThrow(()=>structuredClone(g));
 // Weapon accuracy is server-seeded. The deterministic battle fixture above
 // proves the successful-block path; if the real contact misses, no free support.
 assert.equal(w.a.acted,done.engagement.some(e=>e.skillId==='thrust'));
 assert.ok(w.a.acted,'server-seeded shield guard must actually commit the spear response');assert.deepEqual(done.engagement.map(e=>e.skillId),['slash','thrust','imperial_bow_shot']);
});
