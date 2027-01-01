import vm from 'node:vm';import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
const id='beast_lion_king',deck=DeckEngine.autoBuild('BEAST_SUPPLEMENT');
function board(){
 const map={width:10,height:10,objects:[],tiles:Array.from({length:100},(_,i)=>({x:i%10,y:Math.floor(i/10),terrain:'PLAIN',elevation:0,waterDepth:0}))};
 const make=(characterId,team,x,y,uid=characterId)=>Object.assign(U.create({id:uid,characterId,team,x,y,map}),{facing:'N',acted:false,moved:false,waited:false,z:0});
 const lion=make(id,'P',2,3),enemy=make('imperial_heavy_guard','E',3,3);
 return {map,stage:{mode:"VERSUS",intelMode:"DYNAMIC_INTEL"},make,lion,enemy,units:[lion,enemy]};
}
test('4V, medium, movement, beast HERO and official deck',()=>{
 const {lion}=board(),c=lion.character;
 assert.deepEqual(['str','agi','vit','wil'].map(k=>c.attributes[k]),[20,20,20,20]);
 assert.equal(c.genetics.grade,'4V');assert.equal(c.armor.type,'MEDIUM');
 assert.equal(deck.filter(k=>k===id+'_card').length,1);
 assert.equal(deck[0],id+'_card');assert.ok(validateOfficialDeck(deck).valid);
 for(const key of ['movementRules','terrainTraits','fallRules'])
   assert.deepEqual(S.getPassive('WILD_CLIMB')[key],S.getPassive('FELINE_BODY')[key]);
});
test('attack projections scale from live health, including healing; jaws affect heavy only',()=>{
 const {map,lion,enemy}=board(),c=lion.character,t=enemy.character;
 const bite=S.get('lion_bite'),atk=c.combat.atk;
 for(const [ratio,mul] of [[1,1],[.76,1],[.75,1.1],[.5,1.2],[.25,1.3],[.01,1.3]]){
  lion.hp=Math.ceil(c.combat.hp*ratio);
  assert.equal(T.combatTerrain(map,lion,enemy,bite).ac.combat.atk,atk*mul);
 }
 EffectEngine.apply({source:lion,target:lion,effect:{type:'HEAL',amount:c.combat.hp}});
 assert.equal(T.combatTerrain(map,lion,enemy,bite).ac.combat.atk,atk);
 const score=(attacker,skill,types)=>BattleEngine.calculate(attacker,{...t,armor:{...t.armor,types}},skill,{forceHit:true,disableCrit:true}).basePt;
 for(const [skill,tiers] of [['lion_bite',[1,1,0,1,-2]],['lion_fist',[0,0,1,1,0]],['lion_claw',[2,1,-1,-2,-1]]])
  assert.deepEqual(['NONE','LIGHT','MEDIUM','HEAVY','SHIELD'].map(type=>score(c,S.get(skill),[type])),tiers);
 assert.equal(score(c,bite,['HEAVY','SHIELD']),-1);
 assert.equal(score({...c,passives:[]},bite,['HEAVY']),-1);
 assert.equal(score(c,{...bite,id:'another'},['HEAVY']),-1);
});
for(const attack of ['lion_claw','lion_bite','lion_fist'])test(attack+' canonical contact and trail',()=>{
 const w=board(),{lion,map,make}=w;let enemy=w.enemy;
 if(attack==='lion_fist'){enemy=make('imperial_archer','E',3,3);w.units=[lion,enemy];}const units=w.units;
 createBattleResolution({random:()=>.01}).resolve({map,units,initiator:lion,target:enemy,skill:S.get(attack)},
 {canUseSkill:U.canUseSkill,consumeSkill:U.consumeSkill,onDefeated:u=>u.alive=false});
 if(attack==='lion_fist'){
   assert.ok(enemy.x>3);assert.ok(!enemy.effects.some(e=>e.id==='BLEEDING'));
   const heavy=board(),hp=heavy.enemy.hp;createBattleResolution({random:()=>.01}).resolve({map:heavy.map,units:heavy.units,initiator:heavy.lion,target:heavy.enemy,skill:S.get(attack)},{canUseSkill:U.canUseSkill,consumeSkill:U.consumeSkill,onDefeated:u=>u.alive=false});assert.ok(heavy.enemy.hp<hp);assert.equal(heavy.enemy.x,3,'Heavy armor resists two-cell shove; still takes real HP damage');return;
 }
 assert.equal(enemy.effects.find(e=>e.id==='BLEEDING')?.sourceUnitId,lion.id);
 enemy.x=9;enemy.y=9;
 assert.equal(T.teamCanIdentifyUnit(w,'P',enemy),false);
 assert.equal(T.canTarget(map,lion,enemy,S.get(attack)),false);
 assert.deepEqual(T.bloodTrailMarkers(w,'P').map(m=>[m.x,m.y]),[[9,9]]);
 const second=make(id,'P',1,1,'other');
 assert.deepEqual(T.bloodTrailMarkers({...w,units:[second,enemy]},'P'),[]);
 EffectEngine.apply({source:enemy,target:enemy,effect:{type:'DISPEL'}});
 assert.deepEqual(T.bloodTrailMarkers(w,'P'),[]);
});
function match(){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:987234});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;
 const positions=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area.filter(p=>globalThis.TERRAINS[T.tile(map,p.x,p.y)?.terrain]?.passable);
 const near=p=>positions.filter(q=>q!==p&&Math.abs(q.x-p.x)+Math.abs(q.y-p.y)<=2);
 const first=positions.find(p=>near(p).length>=3);
 const pts=[first,...near(first)];
 withCanonicalEngines(g,e=>[id,'beast_foxkin','imperial_archer','imperial_swordsman'].forEach((characterId,i)=>{
  const u=e.unitRuntime.create({id:characterId,characterId,team:i===3?'E':'P',x:pts[i].x,y:pts[i].y,map,cores:g.battlefield.cores});
  delete u._runtimeMap;g.units.push(u);
 }));
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);return g;
}
for(const skillId of ['lion_command','lion_roar'])test('Worker shared map action '+skillId,()=>{
 const g=match(),[lion,beast,human,foe]=[id,"beast_foxkin","imperial_archer","imperial_swordsman"].map(uid=>g.units.find(u=>u.id===uid)),mp=lion.mana,command=skillId==='lion_command';
 const target=command?beast:foe,atk=target.character.combat.atk,spd=target.character.modifiers?.speed||0;
 const action={type:'CAST_MAP_SKILL',unitId:id,skillId,x:lion.x,y:lion.y};
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{...action,x:lion.x+1},0));
 assert.equal(lion.mana,mp);
 assert.ok(resolveCanonicalPlayerCommand(g,action,0).accepted);
 assert.equal(lion.mana,mp-(command?24:28));assert.ok(lion.acted);
 const key=command?'PRIDE_COMMAND':'THUNDER_ROAR';
 assert.deepEqual([lion,beast,human,foe].map(u=>u.effects.some(e=>e.id===key)),command?[true,true,false,false]:[false,false,false,true]);
 assert.equal(target.character.combat.atk,Math.round(atk*(command?1.15:.85)));
 assert.equal(target.character.modifiers.speed,spd+(command?10:-10));
 EffectEngine.tick(target);assert.ok(target.effects.some(e=>e.id===key));
 EffectEngine.tick(target);assert.equal(target.character.combat.atk,atk);
});

test('natural weapon categories and nine lion explanations use the canonical zh/en/ja inspection path',()=>{
 const {lion}=board(),actor=lion.character;const ids=['lion_fist','lion_claw','lion_bite','lion_command','lion_roar','WILD_INSTINCT','WILD_CLIMB','HUNT_WOUNDS','POWERFUL_JAWS'];
 const base=ids.map(id=>S.inspect(id,{actor}));
 assert.deepEqual(base.slice(0,3).map(d=>d.mechanics.at(-1)),['拳擊威力 100%','爪擊威力 100%','撕咬威力 100%']);
 const source=readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8');
 for(const [lang,natural] of [['en',['Fist power: 100%','Claw power: 100%','Bite power: 100%']],['ja',['拳撃威力：100%','爪撃威力：100%','噛みつき威力：100%']]]){
  const ctx={document:{documentElement:{lang}},globalThis:null};ctx.globalThis=ctx;
  vm.runInNewContext(source,ctx);
  const views=base.map(d=>ctx.CT2SkillPresentation.inspectView(d));assert.deepEqual(views.slice(0,3).map(d=>d.mechanics.at(-1)),natural);
  for(let i=0;i<ids.length;i++)assert.notEqual(views[i].description,base[i].description,ids[i]+' '+lang);
 }
 const old=LoadoutDatabase.resolveCharacter('beast_wolfkin');
 assert.match(S.inspect('beast_wolf_claw',{actor:old}).mechanics.at(-1),/爪擊威力/);
});

import {readFileSync as readLionModel} from 'node:fs';
import {MODEL_ROUTES as lionRoutes,selectMotion as selectLionMotion} from '../../js/roster-battle-routes.js';
import {VisualDatabase as lionVisuals} from '../../js/visual-database.js';
import {UnitAnimationEngine as lionAnimation} from '../../js/unit-animation-engine.js';
test('lion model uses actual authored fist claw bite and instant roar, both variants preserve all clips',()=>{
 const spec=lionRoutes.beast_lion_king,unit={id:'lion',characterId:'beast_lion_king',character:{id:'beast_lion_king',visualId:'beast_lion_king_default'},verticalMode:'GROUND',x:1,y:1};
 assert.equal(lionVisuals.characterBattle('beast_lion_king_default').height,2.18);
 for(const [skillId,clip] of Object.entries({lion_fist:'Punch',lion_claw:'Claw Strike',lion_bite:'Bite',lion_command:'Roar',lion_roar:'Roar'})){
  const ev=lionAnimation.emitAction(unit,{id:'target',x:2,y:1},SkillDatabase.get(skillId));
  assert.equal(selectLionMotion(spec,unit,ev.state,ev),clip);
  if(clip==='Roar'){assert.equal(ev.motion,'AREA_CAST');assert.equal(ev.duration,920);}
 }
 lionAnimation.clear();
 for(const name of ['beast_lion_king','beast_lion_king-mobile512-rgba']){
  const bin=readLionModel(new URL('../../assets/actors/pilot/'+name+'.glb',import.meta.url));
  assert.equal(bin.readUInt32LE(8),bin.length);const j=JSON.parse(bin.toString('utf8',20,20+bin.readUInt32LE(12)));
  assert.equal(j.meshes.length,1);assert.equal(j.meshes[0].primitives.length,1);assert.equal(j.materials.length,1);assert.equal(j.skins[0].joints.length,41);assert.equal(j.textures?.length??0,0);assert.ok(j.accessors[j.meshes[0].primitives[0].indices].count/3<6500);
  for(const clip of ['Idle','Walk','Claw Strike','Punch','Bite','Roar','Hit','Death']){const a=j.animations.find(x=>x.name===clip);assert.ok(a,clip);assert.ok(a.channels.length>30,clip);}
 }
});