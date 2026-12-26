import '../src/pvp-match-core.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {EffectEngine} from '../../js/effect-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
const map={id:'church-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))};
const u=(characterId,team,x,y)=>UnitRuntimeEngine.create({id:characterId,characterId,team,x,y,map});
function fixture(rng,marked){
 const a=u('church_templar_hero','P',3,3),d=u('imperial_swordsman','E',3,2);
 a.facing='N';d.facing='S';EffectEngine.apply({source:d,target:d,effect:{type:'SHIELD',id:'FIXTURE_SHIELD',amount:1000,classification:'POSITIVE',duration:1}});
 if(marked)assert(EffectEngine.markVengeance(a,d));
 const result=createBattleResolution({random:()=>rng}).resolve({map,units:[a,d],initiator:a,target:d,skill:SkillDatabase.get('templar_holy_slash')},{canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false}});
 return {a,d,result};
}
test('Fervor critical followup is a separate strike, no double revenge and no extra holy power',()=>{
 const base=fixture(0,false),marked=fixture(0,true);
 const entries=marked.result.results;
 assert.equal(entries.length,2);assert.equal(entries[0].result.crit,true);assert.equal(entries[1].role,'FERVOR_FOLLOWUP');
 assert.equal(entries[0].vengeanceMultiplier,1.25);assert.equal(entries[1].vengeanceMultiplier,1);
 assert.equal(entries[1].result.shieldAbsorbed,base.result.results[1].result.shieldAbsorbed);
 assert.equal(marked.a.resources.holyPower.value,1);assert.equal(EffectEngine.vengeanceMultiplier(marked.a,marked.d),1);
});

import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand as call} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
function worker(marked){
 const deck=Array(20).fill('imperial_swordsman_card');
 let g=createOpeningGame({decks:[deck,deck],serverSeed:928931});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 for(const t of g.battlefield.map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 g.battlefield.map.objects=[];g.units.length=0;
 withCanonicalEngines(g,e=>{
  const a=e.unitRuntime.create({id:'attacker',characterId:'church_templar_hero',team:'P',x:5,y:6,map:g.battlefield.map});
  const d=e.unitRuntime.create({id:'defender',characterId:'imperial_swordsman',team:'E',x:5,y:5,map:g.battlefield.map});
  a.facing='N';d.facing='S';delete a._runtimeMap;delete d._runtimeMap;g.units.push(a,d);
  e.effect.apply({source:d,target:d,effect:{type:'SHIELD',id:'FIXTURE_SHIELD',amount:1000,classification:'POSITIVE',duration:1}});
  if(marked)assert(e.effect.markVengeance(a,d));
 });
 assert(call(g,{type:'END_CARD_PHASE'},0).accepted);
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:'attacker',targetId:'defender',skillId:'templar_holy_slash'},0).accepted);
 g.randomState=8;
 const result=call(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 return {g,result};
}
test('real Worker DECLARE_ATTACK / REACT_ATTACK also consumes Vengeance once and grants one Holy Power',()=>{
 const a=worker(false),b=worker(true);
 assert(a.result.accepted&&b.result.accepted);
 assert.equal(b.result.engagement.length,2);assert.equal(b.result.engagement[0].crit,true);
 assert.equal(b.g.units[0].resources.holyPower.value,1);
 assert(!b.g.units[1].effects.some(e=>e.type==='VENGEANCE_SEAL'));
 const shield=w=>w.g.units[1].effects.find(e=>e.id==='FIXTURE_SHIELD').shieldHp;
 // Seed 8: the first contact crits; followup hits normally. The 25% mark
 // adds exactly 61 shield loss to the first contact alone in this fixture.
 assert.deepEqual(a.result.engagement.map(e=>[e.hit,e.crit]),[[true,true],[true,false]]);
 assert.deepEqual(b.result.engagement.map(e=>[e.hit,e.crit]),[[true,true],[true,false]]);
 assert.equal(shield(a),565);assert.equal(shield(b),504);
});