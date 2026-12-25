import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {EffectEngine} from '../../js/effect-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
const map={id:'church-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))};
const unit=(characterId,team='P',x=3,y=3)=>Object.assign(UnitRuntimeEngine.create({id:characterId,characterId,team,x,y,map}),{x,y,z:0,facing:team==='P'?'N':'S',acted:false,moved:false,waited:false});
const skill=id=>SkillDatabase.get(id);
const heal=(source,target)=>EffectEngine.apply({source,target,effect:skill('church_bishop_heal').effects[0]});
const dispel=(source,target)=>EffectEngine.apply({source,target,effect:skill('church_bishop_dispel').effects[0]});
const bless='CHURCH_BLESSED_BLADE_READY',mark='CHURCH_OATH_MARK',ward='CHURCH_OATH_WARD';
const has=(u,id)=>EffectEngine.hasEffect(u,id);
const hooks={canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}};
test('Bishop healing and purification require actual results; no free blessing from unrelated source or full HP',()=>{
 const a=unit('church_apprentice'),b=unit('church_bishop'),s=unit('church_saint');
 heal(b,a);dispel(b,a);assert.equal(has(a,bless),false);
 a.hp-=20;heal(s,a);assert.equal(has(a,bless),false);
 a.hp-=20;heal(b,a);assert.ok(has(a,bless));
 assert.equal(a.effects.find(e=>e.id===bless).nextAttackInherentMagic.matkSnapshot,b.character.combat.matk);
 EffectEngine.removeEffectById(a,bless);EffectEngine.apply({source:b,target:a,effect:{type:'BUFF',id:'TEST_DEBUFF',classification:'NEGATIVE',duration:2,modifiers:{def:-5}}});
 assert.ok(dispel(b,a).removed>0);assert.ok(has(a,bless));assert.equal(has(a,'TEST_DEBUFF'),false);
});
test('one canonical attack commits the bonus once, including a miss; normal weapon and HP path preserved',()=>{
 const b=unit('church_bishop'),a=unit('church_apprentice'),d=unit('imperial_swordsman','E',3,2);
 function attack(random){return createBattleResolution({random:()=>random}).resolve({map,units:[a,d,b],initiator:a,target:d,skill:skill('church_slash')},hooks).results[0].result;}
 const base=attack(.5).damage;a.hp-=20;heal(b,a);d.hp=d.character.combat.hp;a.acted=a.waited=false;
 const enhanced=attack(.5);assert.ok(enhanced.damage>base);assert.equal(has(a,bless),false);
 a.hp-=20;heal(b,a);d.hp=d.character.combat.hp;a.acted=a.waited=false;
 assert.equal(attack(.999).hit,false);assert.equal(has(a,bless),false);
});
test('actual successful interception earns one mark; Bishop heals into ward only once, no free shield',()=>{
 const r=createBattleResolution({random:()=>.5}),a=unit('imperial_swordsman','E',3,2),g=unit('church_heavy_knight','P',3,3),t=unit('church_apprentice','P',3,4),b=unit('church_bishop','P',2,4);
 const before=g.hp;
 r.resolve({map,units:[a,g,t,b],initiator:a,target:t,skill:skill('slash'),interception:r.createGuardInterception(g,'church_guard_ally')},hooks);
 assert.ok(g.hp<before);assert.equal(t.hp,t.character.combat.hp);assert.ok(has(g,mark));
 const old=g.effects.find(e=>e.id===mark);
 r.resolve({map,units:[a,g,t,b],initiator:a,target:t,skill:skill('slash'),interception:r.createGuardInterception(g,'church_guard_ally')},hooks);
 assert.equal(g.effects.find(e=>e.id===mark),old);
 assert.ok(heal(b,g).amount>0);assert.equal(has(g,mark),false);assert.equal(g.effects.find(e=>e.id===ward).shieldHp,15);
 heal(b,g);assert.equal(g.effects.filter(e=>e.id===ward).length,1);
});
test('no oath for ordinary self-defense or fully absorbed ally interception',()=>{
 const r=createBattleResolution({random:()=>.5}),a=unit('imperial_swordsman','E',3,2),g=unit('church_heavy_knight','P',3,3),t=unit('church_apprentice','P',3,4);
 r.resolve({map,units:[a,g,t],initiator:a,target:g,skill:skill('slash'),reaction:{type:'DEFENSE',methodId:'church_guard_ally'}},hooks);
 assert.equal(has(g,mark),false);
 EffectEngine.apply({source:g,target:g,effect:{type:'SHIELD',id:'TEST_SHIELD',amount:200,classification:'POSITIVE',duration:1}});
 r.resolve({map,units:[a,g,t],initiator:a,target:t,skill:skill('slash'),interception:r.createGuardInterception(g,'church_guard_ally')},hooks);
 assert.equal(has(g,mark),false);
});
test('real PVP canonical CAST_EFFECT_SKILL pays MP, consumes action, persists blessing across structured clone',()=>{
 let g=createOpeningGame({decks:[Array(20).fill('imperial_archer_card'),Array(20).fill('imperial_swordsman_card')],serverSeed:777});
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 const spawn=(id,characterId,index)=>withCanonicalEngines(g,e=>{
  const u=e.unitRuntime.create({id,team:'P',characterId,x:p[index].x,y:p[index].y,map:g.battlefield.map,cores:g.battlefield.cores});
  const {_runtimeMap,...stored}=u;stored.acted=stored.moved=stored.waited=false;g.units.push(stored);return stored;
 });
 const b=spawn('bishop','church_bishop',0),a=spawn('apprentice','church_apprentice',1);
 a.hp-=40;const mana=b.mana,request={type:'CAST_EFFECT_SKILL',unitId:b.id,targetId:a.id,skillId:'church_bishop_heal'};
 assert.equal(resolveCanonicalPlayerCommand(g,request,0).accepted,true);
 assert.equal(mana-b.mana,24);assert.ok(b.acted&&b.waited);assert.ok(has(a,bless));
 assert.ok(has(structuredClone(g).units.find(u=>u.id===a.id),bless));
 assert.throws(()=>resolveCanonicalPlayerCommand(g,request,0),{code:'CASTER_NOT_AVAILABLE'});
});
test('blessing expires after a full future round and ongoing healing cannot grant it',()=>{
 const b=unit('church_bishop'),a=unit('church_apprentice');
 a.hp-=20;EffectEngine.apply({source:b,target:a,effect:{type:'HEAL_OVER_TIME',id:'TEST_HOT',amount:10,duration:2,classification:'POSITIVE'}});
 EffectEngine.tick(a,{units:[a,b],map});assert.equal(has(a,bless),false);
 heal(b,a);assert.ok(has(a,bless));
 EffectEngine.tick(a,{units:[a,b],map});assert.ok(has(a,bless));
 EffectEngine.tick(a,{units:[a,b],map});assert.equal(has(a,bless),false);
});
test('existing Saint oath shield remains independent: priest does not consume mark or add duplicate shield',()=>{
 const b=unit('church_bishop'),g=unit('church_heavy_knight');g.hp-=20;
 EffectEngine.apply({source:g,target:g,effect:{type:'BUFF',id:mark,classification:'POSITIVE',duration:1}});
 EffectEngine.apply({source:g,target:g,effect:{type:'SHIELD',id:'SAINT_OVERHEAL_SHIELD',amount:40,classification:'POSITIVE'}});
 heal(b,g);assert.ok(has(g,mark));assert.equal(has(g,ward),false);assert.equal(g.effects.find(e=>e.id==='SAINT_OVERHEAL_SHIELD').shieldHp,40);
});
