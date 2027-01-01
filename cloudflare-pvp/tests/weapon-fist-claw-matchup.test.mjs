import test from "node:test";
import assert from "node:assert/strict";
import {BattleEngine,BATTLE_RULES} from "../../js/battle-engine.js";
import {EquipmentDatabase} from "../../js/equipment-database.js";
import {LOADOUTS} from "../../js/loadout-database.js";
const armors=["NONE","LIGHT","MEDIUM","HEAVY","SHIELD"];
const fists=EquipmentDatabase.get("natural_fist"),claws=EquipmentDatabase.get("beast_wolf_claws");
const target=types=>({armor:{type:types[0],types,element:"NONE"},combat:{hp:200,def:0,mdef:0},attributes:{agi:10,luk:10}});
const attacker=weapon=>({weapons:{main:weapon},combat:{atk:100,matk:100},attributes:{agi:10,luk:10}});
const skill={category:"ATTACK",weapon:"main",power:1,attackType:"INHERIT",element:"INHERIT"};
test("approved fist and claw matchup use real existing damage tiers",()=>{
 assert.deepEqual(armors.map(a=>BattleEngine.physicalMatch("STRIKE",target([a]),fists)),[0,0,1,1,0]);
 assert.deepEqual(armors.map(a=>BattleEngine.physicalMatch("SLASH",target([a]),claws)),[2,1,-1,-2,-1]);
 assert.deepEqual(armors.map(a=>BattleEngine.calculate(attacker(fists),target([a]),skill,{forceHit:true,disableCrit:true}).damage),[100,100,115,115,100]);
 assert.deepEqual(armors.map(a=>BattleEngine.calculate(attacker(claws),target([a]),skill,{forceHit:true,disableCrit:true}).damage),[130,115,85,70,85]);
 assert.equal(BattleEngine.calculate(attacker(claws),target(["HEAVY","SHIELD"]),skill,{forceHit:true,disableCrit:true}).damage,70);
 assert.equal(BattleEngine.calculate(attacker(fists),target(["HEAVY","SHIELD"]),skill,{forceHit:true,disableCrit:true}).damage,115);
 assert.equal(BattleEngine.calculate(attacker(fists),target(["HEAVY"]),skill,{forceHit:true,disableCrit:true}).type,"STRIKE");
 assert.equal(BattleEngine.calculate(attacker(claws),target(["LIGHT"]),skill,{forceHit:true,disableCrit:true}).type,"SLASH");
});
test("all natural claws and fangs share the new profile, unrelated hammer or explicit delivery remains unchanged",()=>{
 assert.equal(BattleEngine.physicalMatch("SLASH",target(["HEAVY"]),EquipmentDatabase.get("beast_wolf_claws")),-2);
 assert.equal(BattleEngine.physicalMatch("SLASH",target(["NONE"]),EquipmentDatabase.get("gargoyle_claws")),2);
 assert.equal(BattleEngine.physicalMatch("STRIKE",target(["SHIELD"]),EquipmentDatabase.get("imperial_hammer")),1);
 assert.equal(BattleEngine.physicalMatch("MAGIC",target(["HEAVY"]),claws),0);
 assert.equal(BattleEngine.physicalMatch("SLASH",target(["HEAVY"]),fists),-1);
 assert.equal(BattleEngine.attackClass(fists,skill,"STRIKE"),"MELEE");
 for(const id of ["beast_wolf_claws","avreshi_claws","gargoyle_claws","forest_claw"]){const w=EquipmentDatabase.get(id);assert.equal(w.weaponKind,"CLAW");assert.deepEqual(armors.map(a=>BattleEngine.physicalMatch("SLASH",target([a]),w)),[2,1,-1,-2,-1]);}
 for(const id of ["demon_hound_fangs","avreshi_fangs"]){const w=EquipmentDatabase.get(id);assert.equal(w.weaponKind,"FANGS");assert.deepEqual(armors.map(a=>BattleEngine.physicalMatch("PIERCE",target([a]),w)),[1,1,0,-1,-2]);}
 assert.equal(BattleEngine.physicalMatch("STRIKE",target(["HEAVY"]),EquipmentDatabase.get("forest_claw")),1);
 assert.equal(EquipmentDatabase.canEnchantWeapon(EquipmentDatabase.get("forest_claw")),false);
 assert.equal(EquipmentDatabase.get("avreshi_claws").inherentMagic.power,.45);
 assert.equal(EquipmentDatabase.get("avreshi_fangs").inherentMagic.power,.45);
});
test("octopus no longer has generic claw while tentacle drag remains",()=>{
 assert.deepEqual(LOADOUTS.water_lurker_default.skillIds,["tentacle_lash","water_tentacle","tentacle_bind","tentacle_sink","water_ink","avreshi_dive","avreshi_surface"]);assert.deepEqual(LOADOUTS.water_lurker_default.weaponIds,{tentacle:"water_lurker_tentacles"});
});

import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {LoadoutDatabase} from '../../js/loadout-database.js';
const fangs=EquipmentDatabase.get('demon_hound_fangs');
test('ZH EN JA shared natural labels in actor inspection and live projection',()=>{
 const base=[fists,claws,fangs].map(w=>{
  const move={...skill,id:'probe',name:'probe',attackType:w.attackType};
  const view=S.inspect(move,{actor:attacker(w)});
  assert.deepEqual(S.inspect({...move,_naturalAttackProfile:w.armorMatchupProfile}).mechanics,view.mechanics);
  return view;
 });
 assert.deepEqual(base.slice(0,3).map(d=>d.mechanics.at(-1)),['拳擊威力 100%','爪擊威力 100%','撕咬威力 100%']);
 const source=readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8');
 for(const [lang,natural] of [['en',['Fist power: 100%','Claw power: 100%','Bite power: 100%']],['ja',['拳撃威力：100%','爪撃威力：100%','噛みつき威力：100%']]]){
  const ctx={document:{documentElement:{lang}},globalThis:null};ctx.globalThis=ctx;
  vm.runInNewContext(source,ctx);
  const views=base.map(d=>ctx.CT2SkillPresentation.inspectView(d));assert.deepEqual(views.slice(0,3).map(d=>d.mechanics.at(-1)),natural);
 }
 const old=LoadoutDatabase.resolveCharacter('beast_wolfkin');
 assert.match(S.inspect('beast_wolf_claw',{actor:old}).mechanics.at(-1),/爪擊威力/);
});
test("45 delivery checks and 48 damage pairs use the same combat table",()=>{
 const deliveries=["STRIKE","SLASH","PIERCE"];
 const rows=[[0,0,1,1,0],[2,1,-1,-2,-1],[1,1,0,-1,-2]];
 const regular=[[0,0,1,1,1],[1,1,0,-1,-1],[1,0,1,1,-1]];
 const cases=armors.map(a=>[a]).concat(armors.flatMap((a,i)=>armors.slice(i+1).map(b=>[a,b])),[["LIGHT","MEDIUM","SHIELD"]]);
 let checks=0,pairs=0;
 for(const [i,w] of [fists,claws,fangs].entries()){
  for(const [j,type] of deliveries.entries())for(const [k,a] of armors.entries()){
   assert.equal(BattleEngine.physicalMatch(type,target([a]),w),(i===j?rows[i]:regular[j])[k]);checks++;
  }
  for(const types of cases){
   const tier=types.reduce((n,t)=>n+rows[i][armors.indexOf(t)],0);
   const hit=BattleEngine.calculate(attacker(w),target(types),skill,{forceHit:true,disableCrit:true});
   assert.equal(hit.damage,[70,85,100,115,130][Math.max(0,Math.min(4,tier+2))],w.id+" "+types);
   pairs++;
  }
 }
 assert.equal(checks,45);assert.equal(pairs,48);
});
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {attackWeaponFor,naturalAttackProfile} from '../../js/equipment-database.js';
import {EffectEngine as E} from '../../js/effect-engine.js';
test('Worker skill catalog and Blood Memory preserve real wolf claws without replacing equipment',()=>{
 const deck=Array(20).fill('imperial_swordsman_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;
 const wolf=U.create({id:'wolf',characterId:'beast_wolfkin',team:'P',x:2,y:3,map});
 const v=U.create({id:'v',characterId:'seraphina',team:'P',x:3,y:3,map});
 g.units=[wolf,v];
 const raw=S.get('beast_wolf_claw'),before=structuredClone(v.character.weapons);
 assert.ok(E.rememberBloodSkill(v,raw.id,wolf));
 for(let i=0;i<4;i++)U.changeBlood(v,1000);
 const copied=U.skillForUnit(v,raw),weapon=attackWeaponFor(v,copied);
 assert.equal(naturalAttackProfile(weapon,'SLASH'),'CLAW');
 assert.equal(BattleEngine.physicalMatch('SLASH',target(['HEAVY']),weapon),-2);
 assert.deepEqual(v.character.weapons,before);
 const view=tacticalDebugProjection(g,0);
 assert.match(JSON.stringify(view),/"naturalAttackProfile":"CLAW"/);
});
