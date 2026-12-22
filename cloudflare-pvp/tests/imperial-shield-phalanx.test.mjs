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
 assert.equal(TacticalEngine.formationBonus(w.guard,2),.25);assert.equal(TacticalEngine.formationBonus(w.a,2),.25);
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
 w.enemy.x=3;w.enemy.y=3;const archer=make(w.map,'ranged','E',3,2,'imperial_archer','S');assert.deepEqual(TacticalEngine.formationGuardSupport(w.map,[...w.units,archer],w.guard,archer,SkillDatabase.get('imperial_bow_shot')).map(r=>r.unit.id),['bow']);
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


const ranged=SkillDatabase.get('imperial_bow_shot'),magic=SkillDatabase.get('magic_bolt');
function rangedSetup(map=makeMap()){
 const w=setup(map);w.units=w.units.filter(u=>u.id!==w.enemy.id&&u.id!==w.b.id);
 w.enemy=make(map,'ranged-enemy','E',3,2,'imperial_archer','S');w.enemy.hp=10000;
 const mage=make(map,'mage','P',4,5,'imperial_mage','N');w.mage=mage;w.units.push(mage,w.enemy);return w;
}
test('frontal shield wall adds 25% physical defense per contiguous aligned guard, caps 75%, never boosts attack',()=>{
 const w=setup(),third=make(w.map,'third','P',5,4,'imperial_heavy_guard'),fourth=make(w.map,'fourth','P',6,4,'imperial_heavy_guard'),fifth=make(w.map,'fifth','P',7,4,'imperial_heavy_guard');
 w.units.push(third,fourth,fifth);
 const defense=()=>TacticalEngine.formationCombat(w.map,w.units,w.enemy,w.guard,incoming).defenseBonus;
 assert.equal(defense(),.75);assert.equal(plan(w).atk,null);assert.equal(plan(w).bonus,0);
 third.facing='E';assert.equal(defense(),.25);
 w.other.z=1;assert.equal(defense(),0);w.other.z=0;
 const normal=TacticalEngine.resolve(w.map,w.enemy,w.guard,incoming,{forceHit:true,disableCrit:true}).result.damage;
 const wall=TacticalEngine.resolve(w.map,w.enemy,w.guard,incoming,{forceHit:true,disableCrit:true,formation:TacticalEngine.formationCombat(w.map,w.units,w.enemy,w.guard,incoming)}).result.damage;
 assert.ok(wall<normal);
 w.enemy.x=2;w.enemy.y=4;assert.equal(defense(),0);w.enemy.x=3;w.enemy.y=5;assert.equal(defense(),0);
});
test('ranged block activates reachable third-rank bow and directly rear mage without spear attack, independently pays actions and mana',()=>{
 const w=rangedSetup(),mana=w.mage.mana;w.a.acted=true;w.a.waited=true;
 const p=TacticalEngine.formationGuardSupport(w.map,w.units,w.guard,w.enemy,ranged,{canUseSkill:hooks().canUseSkill});
 assert.deepEqual(p.map(row=>row.unit.id),['mage','bow']);
 const result=resolve(w,{initiator:w.enemy,target:w.guard,skill:ranged,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}});
 assert.equal(result.results[0].resolved.defense.success,true);
 assert.deepEqual(result.results.map(e=>e.skill.id),['imperial_bow_shot','magic_bolt','imperial_bow_shot']);
 assert.equal(w.mage.mana,mana-magic.manaCost);assert.ok(w.mage.acted&&w.bow.acted);
 assert.equal(result.results.some(e=>e.actor.id==='a'),false);
});
test('direct rear archer/mage independently counter magic, while an interrupted formation cannot reach disconnected ranged units',()=>{
 const w=rangedSetup();
 w.a.facing='S';assert.deepEqual(TacticalEngine.formationGuardSupport(w.map,w.units,w.guard,w.enemy,ranged).map(r=>r.unit.id),['mage']);
 w.a.facing='N';w.mage.mana=0;assert.deepEqual(TacticalEngine.formationGuardSupport(w.map,w.units,w.guard,w.enemy,ranged,{canUseSkill:hooks().canUseSkill}).map(r=>r.unit.id),['bow']);
 w.enemy.y=1;assert.equal(TacticalEngine.formationGuardSupport(w.map,w.units,w.guard,w.enemy,ranged).length,0);
 const x=rangedSetup(),caster=make(x.map,'enemy-mage','E',3,2,'imperial_mage','S');caster.hp=10000;x.units=x.units.filter(u=>u.id!==x.enemy.id);x.units.push(caster);
 const result=resolve(x,{initiator:caster,target:x.guard,skill:magic,reaction:{type:'DEFENSE',methodId:'large_shield_guard'}});
 assert.equal(result.results[0].resolved.defense.success,true);assert.ok(x.mage.acted&&x.bow.acted);
});
test('third rank can select same-lane front guard; ordinary adjacent protection remains; gap, slope or rear attack cannot extend guard',()=>{
 const w=rangedSetup(),r=createBattleResolution({random:()=>.01});
 const list=target=>r.guardCandidates({map:w.map,units:w.units,target,attacker:w.enemy,skill:ranged}).map(row=>row.guardian.id);
 assert.ok(list(w.a).includes('guard'));
 assert.ok(list(w.bow).includes('guard'));assert.equal(list(w.bow).includes('other'),false);
 const interception=r.createGuardInterception(w.guard,'large_shield_guard'),before=w.bow.hp,guardBefore=w.guard.hp;
 const settled=resolve(w,{initiator:w.enemy,target:w.bow,skill:ranged,interception});
 assert.equal(settled.context.guardian.id,'guard');assert.equal(w.bow.hp,before);assert.ok(w.guard.hp<guardBefore);
 assert.ok(w.bow.acted&&w.mage.acted);
 w.a.facing='S';assert.equal(list(w.bow).includes('guard'),false);
 w.a.facing='N';w.a.z=1;assert.equal(list(w.bow).includes('guard'),false);
 w.a.z=0;w.enemy.y=7;assert.equal(list(w.bow).includes('guard'),false);
});
test('PvP exposes and authorizes actual third-rank guard, rejects wrong-lane guard, redirects damage and commits ranged response',()=>{
 const deck=Array(20).fill('imperial_spearman_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const w=rangedSetup(map);for(const u of w.units)u.team=u.team==='P'?'E':'P';g.units.push(...w.units);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:w.enemy.id,targetId:w.bow.id,skillId:ranged.id},0).accepted,true);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'GUARD',guardianId:w.other.id,methodId:'large_shield_guard'},1),/ILLEGAL_GUARD_METHOD/);
 const before=w.bow.hp,done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'GUARD',guardianId:w.guard.id,methodId:'large_shield_guard'},1);
 assert.equal(done.accepted,true);assert.equal(w.bow.hp,before);assert.ok(w.bow.acted&&w.mage.acted);
 assert.deepEqual(done.engagement.map(e=>e.skillId),['imperial_bow_shot','magic_bolt','imperial_bow_shot']);
});
