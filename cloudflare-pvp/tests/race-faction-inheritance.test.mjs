import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {CHARACTERS,CharacterDatabase as C} from '../../js/character-database.js';
import {CARDS} from '../../js/card-database.js';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
const A='ELF_FOREST_AMBUSH', H='ELF_HIGH_POINT';
const world=()=>({id:'race-test',width:20,height:12,objects:[],tiles:Array.from({length:240},(_,i)=>({x:i%20,y:Math.floor(i/20),terrain:'PLAIN',elevation:0,waterDepth:0}))});
const make=(m,id,characterId,x,y,team='P')=>U.create({id,team,characterId,x,y,map:m});
function forest(m,x,y){
 const t=T.tile(m,x,y);t.terrain='FOREST';
 m.objects.push({id:'tree-'+x+'-'+y,type:'TREE',x,y,destructible:true,durability:72,maxDurability:72});m.plantObservationRevision=(m.plantObservationRevision||0)+1;
 return t;
}
const mod=(m,u)=>T.terrainPassiveModifiers(u.character,T.tile(m,u.x,u.y),m,u).speed;
const hooks={canUseSkill:(u,s)=>U.canUseSkill(u,s),consumeSkill:(u,s)=>U.consumeSkill(u,s),onDefeated:u=>{u.alive=false}};
test('all eight real ELF profiles inherit once; other races including companion and DARK_ELF do not',()=>{
 const m=world();forest(m,2,3);
 const ids=[...new Set(Object.values(CHARACTERS))].filter(c=>c.race==='ELF').map(c=>c.id);
 assert.deepEqual(ids.sort(),['avreshi','colin','elf_guard','elf_priest','elf_ranger','elf_shapeshifter','ophi','reina']);
 for(const id of ids){
  const u=make(m,id,id,2,3);
  assert.equal(u.character.passives.filter(p=>p===A).length,1,id);
  assert.equal(mod(m,u),12,id);
  assert.equal(u.character.passives.includes(H),['ophi','reina','elf_ranger'].includes(id),id);
  assert.equal(u.character.passives.includes('ELF_FOREST_CONCEALMENT'),id==='elf_ranger',id);
  u.character.passives.push(A);assert.equal(mod(m,u),12,id);
 }
 for(const id of ['ophi_eagle','viola','imperial_swordsman','livia','church_heavy_knight']){
  const u=make(m,id,id,2,3);assert.equal(u.character.passives.includes(A),false,id);
  assert.equal(u.character.passives.includes(H),false,id);
 }
});
test('card affiliations reconcile uniquely, races and factions are never conflated',()=>{
 for(const card of Object.values(CARDS).filter(c=>c.type==='CHARACTER'&&c.characterId&&c.faction)){
  const c=C.get(card.characterId);assert.ok(c,card.id);
  assert.equal(c.faction,card.faction,card.id);
 }
 assert.equal(C.get('ophi').faction,'ELVEN');assert.equal(C.get('reina').faction,'ELF_EMPIRE');
 assert.equal(C.get('livia').faction,'HUNTER');assert.equal(C.get('livia').race,'ANCIENT_HUMAN');
 assert.equal(C.get('ophi_eagle').race,'ANIMAL');
 assert.equal(C.get('imperial_mage_test'),C.get('imperial_mage'));
 assert.equal(C.get('forest_beast').faction,'MONSTER');
});
test('transformations preserve appropriate perks and never accumulate them, live tree and contact required',()=>{
 const m=world();forest(m,2,3);
 const d=make(m,'d','avreshi',2,3), b=make(m,'b','elf_shapeshifter',2,3);
 for(const [form,expected] of [['CHEETAH',12],['RAVEN',0],['SEAL',0],['HUMAN',12],['CHEETAH',12],['HUMAN',12]]){
  assert.equal(U.shiftForm(d,form),true,form);assert.equal(mod(m,d),expected,form);
  assert.equal(d.character.passives.filter(p=>p===A).length,expected?1:0,form);
 }
 assert.equal(U.shiftForm(b,'BEAR'),true);assert.equal(mod(m,b),12);
 assert.ok(b.character.passives.includes('ELF_BEAR_COORDINATION'));
 const o=make(m,'o','ophi',2,3);o.carriedByUnitId='carrier';assert.equal(mod(m,o),0);delete o.carriedByUnitId;
 o.shieldRidingOn='colin';assert.equal(mod(m,o),0);delete o.shieldRidingOn;
 m.objects[0].type='STUMP';assert.equal(mod(m,o),0);assert.equal(mod(m,b),0);
});
test('forest gives speed once to actor and defender; no ability for dead trees or non-ELF',()=>{
 const m=world();forest(m,2,3);forest(m,5,3);
 const a=make(m,'a','ophi',2,3),b=make(m,'b','colin',5,3,'E');
 const s=S.get('ophi_triple_shot'),r=createBattleResolution();
 const t=T.combatTerrain(m,a,b,s);
 assert.equal(t.am.speed,12);assert.equal(t.dm.speed,12);
 const speed=r.actionSpeed({actor:a,target:b,skill:s},m);
 m.objects[0].type='STUMP';assert.equal(r.actionSpeed({actor:a,target:b,skill:s},m),speed-12);
});
test('ordinary bow +1 downhill only, arc observation max 12 and wrath unchanged',()=>{
 const m=world();T.tile(m,2,3).elevation=2;
 const a=make(m,'a','ophi',2,3),b=make(m,'b','imperial_swordsman',8,3,'E');
 const triple=S.get('ophi_triple_shot'),arc=S.get('ophi_eagle_arc_shot'),wrath=S.get('ophi_forest_wrath');
 assert.equal(T.rangeForTarget(m,a,b,triple).max,6);assert.equal(T.rangeForTarget(m,a,b,wrath).max,5);assert.equal(T.canTarget(m,a,b,triple),true);
 b.x=9;assert.equal(T.canTarget(m,a,b,triple),false);
 assert.equal(T.rangeForTarget(m,a,b,arc).max,12);assert.equal(T.canTarget(m,a,b,arc),false);
 forest(m,14,3);b.x=14;assert.equal(T.rangeForTarget(m,a,b,arc).max,12);assert.equal(T.canTarget(m,a,b,arc),true);
 b.x=15;assert.equal(T.rangeForTarget(m,a,b,arc).max,12);assert.equal(T.canTarget(m,a,b,arc),false);
 b.x=8;T.tile(m,2,3).elevation=0;assert.equal(T.rangeForTarget(m,a,b,triple).max,5);
 T.tile(m,2,3).elevation=2;T.tile(m,8,3).elevation=2;assert.equal(T.rangeForTarget(m,a,b,triple).max,5);
});
test('real three-arrow HP loss unchanged for both targets at 0/30 souls across four terrain layouts',()=>{
 for(const [enemy,empty,full] of [['imperial_swordsman',93,183],['imperial_heavy_guard',36,120]]){
  for(const terrain of ['PLAIN','FOREST'])for(const height of [0,2])for(const soul of [0,30]){
   const m=world();if(terrain==='FOREST')forest(m,2,3);T.tile(m,2,3).elevation=height;
   const a=make(m,'a','ophi',2,3),d=make(m,'d',enemy,5,3,'E');a.z=height;a.facing='E';d.facing='W';d.hp=10000;
   U.changeResource(a,'forestSoul',soul);
   const r=createBattleResolution({random:()=>.5}).resolve({map:m,units:[a,d],initiator:a,target:d,skill:S.get('ophi_triple_shot'),actions:[]},hooks);
   assert.equal(r.results.length,3);assert.equal(10000-d.hp,soul?full:empty,enemy+terrain+height+soul);
   assert.equal(U.forestSoulValue(a),soul);
  }
 }
});
function room(){
 const deck=Array(20).fill('imperial_archer_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 g.environmentState=globalThis.EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});
 g.units.length=0;g.battlefield.map.objects=[];for(const t of g.battlefield.map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});return g;
}
test('actual authoritative Worker aim and declare/react use same inherited Ophi range',()=>{
 const g=room(),m=g.battlefield.map;T.tile(m,2,3).elevation=2;
 const a=make(m,'ophi','ophi',2,3),b=make(m,'enemy','imperial_swordsman',8,3,'E');g.units.push(a,b);a.moved=true;
 const s=S.get('ophi_triple_shot');
 const data=tacticalDebugProjection(g,0).units.find(u=>u.id===a.id),aim=data.aimOptions.find(o=>o.skillId===s.id&&o.type==='DECLARE_ATTACK');
 assert.ok(aim.actionableTiles.some(t=>t.x===8&&t.y===3));
 T.tile(m,2,3).elevation=0;a.z=0;
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:s.id},0));
 T.tile(m,2,3).elevation=2;a.z=2;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:s.id},0).accepted,true);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1).accepted,true);
});


test('three UI languages include exact inherited-passive descriptions, including inspected speed',()=>{
 const line=fs.readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8').split(/\r?\n/)[0];
 const catalog=JSON.parse(line.slice(line.indexOf('=')+1).replace(/;$/,''));
 for(const id of [A,H]){
  const description=S.inspect(S.getPassive(id)).description;
  for(const lang of ['en','ja'])assert.ok(catalog[lang].descriptions[description],lang+id);
 }
});
test('actual browser card detail exposes inherited Ophi passives in all supported languages',async()=>{
 const originalDocument=globalThis.document,originalPresentation=globalThis.CT2SkillPresentation;
 try{
  await import('../../js/card-hand-ui.js');
  const card=CARDS.ophi_card;
  const zh=globalThis.CardTacticsHeroCard.detail(card);
  assert.ok(zh.includes('林間伏擊')&&zh.includes('制高點')&&zh.includes('觀測曲射除外'));
  await import('../../js/ct2-locale-card-hand-ui.js');
  for(const [lang,ambush,point] of [['en','Forest Ambush','High Ground'],['ja','森林伏撃','制高点']]){
   globalThis.document={documentElement:{lang}};
   vm.runInThisContext(fs.readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8'));
   const html=globalThis.CardTacticsHeroCard.detail(card);
   assert.ok(html.includes(ambush)&&html.includes(point),lang);
   assert.ok(html.includes(globalThis.CT2SkillLocaleCatalog[lang].descriptions[S.inspect(S.getPassive(H)).description]),lang);
  }
 }finally{
  globalThis.document=originalDocument;globalThis.CT2SkillPresentation=originalPresentation;
 }
});


test('lore-confirmed identities stay independent of faction, aliases and unverified entries',()=>{
 assert.equal(C.get('livia').race,'ANCIENT_HUMAN');
 assert.equal(C.get('livia').faction,'HUNTER');
 assert.equal(C.get('leon').race,'HUMAN');
 assert.equal(C.get('cassandra').race,'HUMAN');
 for(const kind of ['swordsman','spearman','archer','heavy_guard','hammer','mage','cavalry']){
  const c=C.get('imperial_'+kind);assert.equal(c.race,'HUMAN');assert.equal(c.faction,'IMPERIAL');
 }
 assert.equal(C.get('forest_beast').faction,'MONSTER');
 assert.equal(C.get('forest_beast').race,undefined);
 for(const id of ['kahn','church_apprentice','church_heavy_knight','church_templar','church_bishop','campaign_gate_commander']){
  assert.equal(C.get(id).race,undefined,id);
 }
 assert.equal(C.get('seraphina').race,'ANCIENT_HUMAN');assert.equal(C.get('seraphina').faction,'VAMPIRE');
});
test('five sea characters inherit water adaptation and faction deployment exactly once',()=>{
 const ids=['sea_merfolk_spearman','sea_crab_guard','sea_siren','sea_tide_mage','nereia'];
 const waterPassives=['SEA_WATER_AMBUSH','SEA_AMPHIBIOUS','SEA_DEEP_MUSTER'];
 const m=world();const t=T.tile(m,2,3);
 Object.assign(t,{terrain:'WATER',dryTerrain:'PLAIN',waterDepth:3,waterSurfaceZ:3});
 for(const id of ids){
  const u=make(m,id,id,2,3);
  for(const p of waterPassives)assert.equal(u.character.passives.filter(v=>v===p).length,1,id+p);
  assert.equal(mod(m,u),12,id);
  u.character.passives.push('SEA_WATER_AMBUSH');assert.equal(mod(m,u),12);
  u.carriedByUnitId='carrier';assert.equal(mod(m,u),0);delete u.carriedByUnitId;
  u.shieldRidingOn='carrier';assert.equal(mod(m,u),0);delete u.shieldRidingOn;
  assert.equal(mod(m,u),12,id);
 }
 const octopus=make(m,'o','water_lurker',2,3),elf=make(m,'e','avreshi',2,3);
 for(const u of [octopus,elf])for(const p of waterPassives)assert.ok(!u.character.passives.includes(p),u.character.id+p);
});
test('future aquatic race and Sea World affiliation independently control inherited privileges',()=>{
 const nonFactionAquatic={race:'AQUATIC',faction:'HUNTER',terrainTraits:['AQUATIC','AMPHIBIOUS'],passives:[]};
 assert.deepEqual(C.inheritedPassives(nonFactionAquatic),['SEA_WATER_AMBUSH','SEA_AMPHIBIOUS']);
 const pureAquatic={race:'AQUATIC',faction:'SEA_WORLD',terrainTraits:['AQUATIC'],passives:[]};
 assert.deepEqual(C.inheritedPassives(pureAquatic),['SEA_WATER_AMBUSH','SEA_DEEP_MUSTER']);
 const humanMember={race:'HUMAN',faction:'SEA_WORLD',terrainTraits:['AMPHIBIOUS'],passives:[]};
 assert.deepEqual(C.inheritedPassives(humanMember),[]);
 assert.deepEqual(C.inheritedPassives({race:'AQUATIC_MONSTER',faction:'MONSTER',terrainTraits:['AQUATIC'],passives:[]}),[]);
});
