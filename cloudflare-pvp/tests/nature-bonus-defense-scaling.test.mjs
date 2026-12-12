import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand as call} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {BattleEngine} from '../../js/battle-engine.js';
import {EquipmentDatabase} from '../../js/equipment-database.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {officialEngagementForecast as forecast} from '../../js/battle-engagement-forecast.js';
function game(id,target,full=false,d=1,hymn=false){
 const deck=Array(20).fill('imperial_swordsman_card');
 let g=createOpeningGame({decks:[deck,deck],serverSeed:928931});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 map.objects=[];g.units.length=0;
 withCanonicalEngines(g,e=>{
  const a=e.unitRuntime.create({id:'attacker',characterId:id,team:'P',x:5,y:6,map}),
    b=e.unitRuntime.create({id:'defender',characterId:target,team:'E',x:5,y:6-d,map});
  if(full)e.unitRuntime.changeResource(a,'forestSoul',a.resources.forestSoul.max);
  a.facing='N';b.facing='S';delete a._runtimeMap;delete b._runtimeMap;g.units.push(a,b);
  if(hymn){const singer=e.unitRuntime.create({id:'singer',characterId:'angel_archer_hero',team:'P',x:5,y:7,map});delete singer._runtimeMap;g.units.push(singer);}
 });
 assert.equal(call(g,{type:'END_CARD_PHASE'},0).accepted,true);
 if(hymn)assert.equal(call(g,{type:'CAST_EFFECT_SKILL',unitId:'singer',targetId:'singer',skillId:'angel_hymn'},0).accepted,true);
 return g;
}
test('opt-in nature bonus shares proportional defense without touching normal enchantment or immunity bypass',()=>{
 const d={armor:{type:'HEAVY',element:'NONE'},combat:{mdef:90},passives:[]};
 const f=(opts={})=>BattleEngine.elementalEnchantmentDamage({matk:68,bonusPower:.45,element:'NATURE',defender:d,...opts});
 assert.equal(f(),1);assert.equal(f({scaleDefenseWithPower:true}),10);
 assert.equal(f({unresistable:true}),31);assert.equal(f({unresistable:true,scaleDefenseWithPower:true}),31);
 assert.equal(f({critical:true,scaleDefenseWithPower:true}),16);
 d.armor.element='FIRE';assert.equal(f({scaleDefenseWithPower:true}),9);
 const weapon=EquipmentDatabase.get('church_saint_greatsword');
 assert.equal(weapon.inherentMagic.unresistable,true);assert.equal(weapon.inherentMagic.scaleDefenseWithPower,undefined);
});
for(const [actor,sid,full,d,bonus] of [
 ['reina','reina_blessed_slash',false,1,10],
 ['reina','reina_blessed_bow',false,2,10],
 ['avreshi','avreshi_spear_thrust',false,1,26],
 ['ophi','ophi_elven_shot',true,2,19],
 ['ophi','ophi_elven_shot',false,2,0],
 ['angel_archer_hero','angel_holy_shot',false,2,0],
 ['church_templar_hero','templar_holy_slash',false,1,66]
])test(`${sid} forest-full=${full}: PvP preview, HP result and attack use the same bonus`,()=>{
 const g=game(actor,'livia',full,d),[a,b]=g.units;
 const p=withCanonicalEngines(g,e=>{
  const skill=e.unitRuntime.skillForUnit(a,S.get(sid));
  assert.equal(e.battleResolution.previewInherentBonus(a,b,skill),bonus);
  return forecast({map:g.battlefield.map,attacker:a,defender:b,units:g.units,skill,environmentState:g.environmentState,unitRuntime:e.unitRuntime,resolution:e.battleResolution});
 });
 assert.ok(p);const before=b.hp;
 assert.equal(call(g,{type:'DECLARE_ATTACK',attackerId:'attacker',targetId:'defender',skillId:sid},0).accepted,true);
 // State RNG is seeded before the defense command, so select a reproducible
 // seed that yields an ordinary hit; do not force or substitute damage.
 g.randomState=3;
 const r=call(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(r.accepted,true);assert.equal(r.engagement[0].hit,true);assert.equal(r.engagement[0].crit,false);
 assert.equal(before-b.hp,Math.min(before,p.normalDamage));
});


for(const [actor,sid,power] of [['imperial_swordsman','slash',.12],['safiya','safiya_sword_attack',.18]])test(`hymn: ${actor} uses singer MATK in preview and privately credits actual support HP`,()=>{
 const g=structuredClone(game(actor,'livia',false,1,true)),[a,b,singer]=g.units;
 const name=singer.character.name,snapshot=singer.character.combat.matk;
 const granted=a.effects.find(e=>e.id==='ANGEL_HYMN_NEXT_ATTACK');
 assert.equal(granted?.nextAttackInherentMagic.matkSnapshot,snapshot);
 assert.equal(granted.nextAttackInherentMagic.singerId,singer.id);
 if(actor==='safiya')assert.equal(a.effects.find(e=>e.id==='RHYTHM_HOLY').nextDanceInherentMagic.matkSnapshot,snapshot);
 const {p,expected}=withCanonicalEngines(g,e=>{
   const rule={type:'BUFF',id:'test_magic',classification:'POSITIVE',duration:2,modifiers:{matk:40}};
   assert(e.effect.apply({source:singer,target:singer,effect:rule}).applied);
   assert(e.effect.apply({source:a,target:a,effect:rule}).applied);
   assert.notEqual(singer.character.combat.matk,snapshot);
   e.effect.tick(singer,{units:g.units});
   assert.equal(a.effects.find(e=>e.id==='ANGEL_HYMN_NEXT_ATTACK').nextAttackInherentMagic.matkSnapshot,snapshot);
   const skill=S.get(sid), expected=BattleEngine.elementalEnchantmentDamage({matk:snapshot,bonusPower:power,element:'HOLY',defender:b.character,attackClass:'MELEE',scaleDefenseWithPower:true});
   assert.equal(e.battleResolution.previewInherentBonus(a,b,skill),expected);
   assert(a.effects.some(e=>e.id==='ANGEL_HYMN_NEXT_ATTACK'),'preview must not consume');
   return {expected,p:forecast({map:g.battlefield.map,attacker:a,defender:b,units:g.units,skill,environmentState:g.environmentState,unitRuntime:e.unitRuntime,resolution:e.battleResolution})};
 });
 const hp=b.hp;
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:'attacker',targetId:'defender',skillId:sid},0).accepted);
 g.randomState=3;
 const done=call(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert(done.accepted);assert(done.engagement[0].hit);assert.equal(done.engagement[0].crit,false);
 assert.equal(hp-b.hp,Math.min(hp,p.normalDamage));
 assert(!a.effects.some(e=>e.id==='ANGEL_HYMN_NEXT_ATTACK'||e.id==='RHYTHM_HOLY'));
 const log=g.events.filter(o=>o.text?.includes('的聖歌支援'));
 assert.equal(log.length,1);assert.equal(log[0].seat,0);
 assert(log[0].text.includes(`${name} 的聖歌支援 ${expected} HP`),log[0].text);
 console.log(JSON.stringify({actor,snapshot,expected,ownDamage:hp-b.hp-expected,total:hp-b.hp,privateLog:log[0].text}));
});
test('zero shielded HP results in zero support credit without consuming an extra hit',()=>{
 const g=game('imperial_swordsman','livia',false,1,true),[a,b]=g.units;
 withCanonicalEngines(g,e=>assert(e.effect.apply({source:b,target:b,effect:{type:'SHIELD',id:'test_shield',classification:'POSITIVE',duration:2,amount:1000}}).applied));
 const hp=b.hp;
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:'attacker',targetId:'defender',skillId:'slash'},0).accepted);
 g.randomState=3;
 const done=call(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert(done.accepted&&done.engagement[0].hit);assert.equal(b.hp,hp);
 assert(!a.effects.some(e=>e.id==='ANGEL_HYMN_NEXT_ATTACK'));
 assert(!g.events.some(o=>o.text?.includes('的聖歌支援')));
});
test('Safiya sword dance receives the original singer bonus once in its three-contact sequence',()=>{
 const g=game('safiya','livia',false,1,true),[a,b,singer]=g.units;
 // Give the test target enough HP to observe all three contacts, not a
 // different defense. Real damage/critical/RNG remains in the official engine.
 b.hp=2000;
 const snapshot=singer.character.combat.matk;
 const expected=withCanonicalEngines(g,e=>e.battleResolution.previewInherentBonus(a,b,S.get('safiya_sword_dance')));
 assert.equal(expected,Math.round((snapshot-b.character.combat.mdef*.5)*.18));
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:'attacker',targetId:'defender',skillId:'safiya_sword_dance'},0).accepted);
 g.randomState=3;
 const r=call(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(r.engagement.filter(e=>e.skillId==='safiya_sword_dance').length,3);
 assert.equal(g.events.filter(o=>o.text?.includes('的聖歌支援')).length,1);
});
