import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {isCanonicalSelfUtilitySkill} from '../src/pvp-headless-self-utility.mjs';
const w=()=>({id:'elf-test',width:10,height:7,objects:[],tiles:Array.from({length:70},(_,i)=>({x:i%10,y:Math.floor(i/10),terrain:'PLAIN',elevation:0,waterDepth:0}))});
const make=(m,id,characterId,x,y,team='P')=>U.create({id,team,characterId,x,y,map:m});
const forest=(m,x,y)=>{T.tile(m,x,y).terrain='FOREST';m.objects.push({id:'tree-'+x+'-'+y,type:'TREE',x,y,destructible:true});m.plantObservationRevision=(m.plantObservationRevision||0)+1;};
const bow=S.get('imperial_bow_shot'),maul=S.get('elf_bear_maul');
const hooks={canUseSkill:(u,s)=>U.canUseSkill(u,s),consumeSkill:(u,s)=>U.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}};
test('制高點 only actual downhill elf bow, no bonus flat or imperial',()=>{
 const m=w();T.tile(m,1,2).elevation=2;
 const a=make(m,'a','elf_ranger',1,2),b=make(m,'b','imperial_swordsman',6,2,'E'),c=make(m,'c','imperial_archer',1,2);
 assert.equal(T.rangeForTarget(m,a,b,bow).max,5);
 assert.equal(T.canTarget(m,a,b,bow),true);
 assert.equal(T.canTarget(m,c,b,bow),false);
 T.tile(m,1,2).elevation=0;
 assert.equal(T.canTarget(m,a,b,bow),false);
});
test('live forest speed changes real queue, stump does not; ordinary actor unchanged',()=>{
 const m=w();forest(m,2,2);const a=make(m,'a','elf_ranger',2,2),b=make(m,'b','imperial_archer',4,2,'E');
 const r=createBattleResolution();const action={actor:a,target:b,skill:bow};
 assert.equal(r.actionSpeed(action,m),80);
 m.objects[0].type='STUMP';assert.equal(r.actionSpeed(action,m),68);
});
test('automatic forest concealment, action break and own turn rearm, Mori speech reveals without removal',()=>{
 const m=w();forest(m,2,2);const a=make(m,'a','elf_ranger',2,2),o=make(m,'o','ophi',8,3,'E'),b=make(m,'b','imperial_archer',5,2,'E');
 const E=globalThis.EffectEngine;
 assert.equal(E.syncTerrainStealth(a,m,[a,o,b]),true);
 assert.equal(E.isStealthed(a),true);assert.equal(T.canSee(m,b,a),false);assert.equal(T.canSee(m,o,a),true);
 E.breakStealth(a,'ACTION');assert.equal(E.syncTerrainStealth(a,m,[a,o,b]),false);
 E.syncTerrainStealth(a,m,[a,o,b],{rearm:true});assert.equal(E.isStealthed(a),true);
 m.objects[0].type='STUMP';m.plantObservationRevision++;
 assert.equal(E.syncTerrainStealth(a,m,[a,o,b]),true);assert.equal(E.isStealthed(a),false);
});
test('bear uses actual heavy armor, base stat changes never stack or heal, preserves move and traits',()=>{
 const m=w(),a=make(m,'a','elf_shapeshifter',2,2);const base={...a.character.combat};a.hp=150;
 assert.equal(U.currentForm(a),'ELF');assert.equal(isCanonicalSelfUtilitySkill(S.get('elf_to_bear')),true);
 assert.equal(U.shiftForm(a,'BEAR'),true);assert.equal(a.hp,150);
 assert.equal(a.character.combat.hp,base.hp+70);assert.equal(a.character.combat.def,base.def+35);assert.equal(a.character.combat.atk,base.atk+18);assert.equal(a.character.combat.move,5);assert.ok(a.character.armor.types.includes('HEAVY'));assert.ok(a.character.terrainTraits.includes('FOREST_WALK'));
 globalThis.EffectEngine.syncModifiers(a);assert.equal(a.character.combat.hp,base.hp+70);
 a.hp=280;assert.equal(U.shiftForm(a,'ELF'),true);assert.equal(a.hp,base.hp);assert.equal(a.character.combat.def,base.def);assert.equal(U.shiftForm(a,'BEAR'),true);assert.equal(a.character.combat.hp,base.hp+70);assert.equal(a.hp,base.hp);
});
test('bear and ready ranger use independent legal shared contact and consume support once',()=>{
 const m=w(),a=make(m,'a','elf_shapeshifter',3,3),b=make(m,'b','elf_ranger',2,2),e=make(m,'e','imperial_heavy_guard',4,3,'E');U.shiftForm(a,'BEAR');e.hp=10000;
 const plan=T.formationStrike(m,[a,b,e],a,e,maul,{canUseSkill:hooks.canUseSkill});
 assert.deepEqual(plan.rear.map(x=>x.unit.id),['b']);assert.equal(plan.atk,null);
 b.effects=[{id:'FEAR',type:'FEAR',classification:'NEGATIVE'}];assert.equal(T.formationStrike(m,[a,b,e],a,e,maul,{canUseSkill:hooks.canUseSkill}).rear.length,0);b.effects=[];
 const result=createBattleResolution({random:()=>.01}).resolve({map:m,units:[a,b,e],initiator:a,target:e,skill:maul},hooks);
 assert.equal(b.acted,true);assert.deepEqual(result.results.map(x=>x.actor.id),['a','b']);
 assert.equal(T.formationStrike(m,[a,b,e],a,e,maul,{canUseSkill:hooks.canUseSkill}).rear.length,0);
});

import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
function room(){
 const deck=Array(20).fill('imperial_archer_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 g.environmentState=globalThis.EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});g.units.length=0;g.battlefield.map.objects=[];for(const t of g.battlefield.map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});return g;
}
test('actual Worker ranged aim exposes fifth downhill cell and accepts attack, rejects same range from flat',()=>{
 const g=room(),m=g.battlefield.map;T.tile(m,2,3).elevation=2;
 const a=make(m,'elf','elf_ranger',2,3),b=make(m,'enemy','imperial_swordsman',7,3,'E');g.units.push(a,b);a.moved=true;
 const data=tacticalDebugProjection(g,0).units.find(u=>u.id===a.id);
 const aim=data.aimOptions.find(o=>o.skillId===bow.id&&o.type==='DECLARE_ATTACK');
 assert.ok(aim.actionableTiles.some(t=>t.x===7&&t.y===3));
 T.tile(m,2,3).elevation=0;a.z=0;
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:bow.id},0));
 T.tile(m,2,3).elevation=2;a.z=2;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:bow.id},0).accepted,true);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1).accepted,true);
});
test('bear counter coordinates actual legal archer once, unavailable ally does not join',()=>{
 const m=w(),a=make(m,'bear','elf_shapeshifter',3,3),b=make(m,'ranger','elf_ranger',2,2),e=make(m,'enemy','imperial_swordsman',4,3,'E');U.shiftForm(a,'BEAR');e.hp=a.hp=10000;
 const counter={type:'COUNTER',skill:maul};
 const result=createBattleResolution({random:()=>.01}).resolve({map:m,units:[a,b,e],initiator:e,target:a,skill:S.get('slash'),reaction:counter},hooks);
 assert.ok(result.results.some(r=>r.actor.id===a.id&&r.skill.id===maul.id));
 assert.ok(result.results.some(r=>r.actor.id===b.id));assert.equal(b.acted,true);
});
test('movement cancellation restores prior forest stealth receipt without rerolling',()=>{
 const m=w();forest(m,2,2);const a=make(m,'a','elf_ranger',2,2),b=make(m,'b','imperial_swordsman',3,2,'E');const E=globalThis.EffectEngine;
 E.syncTerrainStealth(a,m,[a,b]);const original=E.terrainStealthMoveSnapshot(a);
 a.x=4;a.moved=true;E.syncTerrainStealth(a,m,[a,b]);assert.equal(E.isStealthed(a),false);
 assert.equal(globalThis.TacticalActionController.restorePendingMove(a,{unitId:a.id,x:2,y:2,z:0,terrainStealth:original},{units:[a,b],map:m}),true);
 assert.deepEqual(E.terrainStealthMoveSnapshot(a),original);
});

test('authoritative PvP bear attack settles real ranger support, spent ranger cannot replay',()=>{
 const g=room(),m=g.battlefield.map;
 const a=make(m,'bear','elf_shapeshifter',3,3),b=make(m,'ranger','elf_ranger',2,2),e=make(m,'enemy','imperial_heavy_guard',4,3,'E');
 U.shiftForm(a,'BEAR');e.hp=10000;g.units.push(a,b,e);
 const declared=resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:e.id,skillId:maul.id},0);assert.equal(declared.accepted,true);
 const result=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);assert.equal(result.accepted,true);
 assert.deepEqual(result.engagement.map(r=>r.skillId),[maul.id,bow.id]);
 assert.equal(b.acted,true);assert.equal(b.waited,true);assert.equal(a.acted,true);
 assert.doesNotThrow(()=>structuredClone(g));
});
