import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {officialEngagementForecast as F} from '../../js/battle-engagement-forecast.js';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase,isCanonicalCoreAttackSkill} from '../src/pvp-headless-tactical.mjs';
const world=()=>({id:'ambush-parity',width:10,height:7,objects:[],tiles:Array.from({length:70},(_,i)=>({x:i%10,y:Math.floor(i/10),terrain:'PLAIN',elevation:0,waterDepth:0}))});
const make=(m,id,characterId,x,y,team='P')=>U.create({id,team,characterId,x,y,map:m});
const hooks={canUseSkill:(u,s)=>U.canUseSkill(u,s),consumeSkill:(u,s)=>U.consumeSkill(u,s),onDefeated:u=>{u.alive=false}};
const bow=S.get('bow_shot');
function pair(terrain){
 const m=world();T.tile(m,2,3).terrain=terrain;
 const a=make(m,'a','livia',2,3),b=make(m,'b','imperial_swordsman',5,3,'E');
 a.facing='E';b.facing='W';b.hp=10000;return{m,a,b};
}
test('authored forest bow forecast, initiative and actual damage match flat baseline and original +20/+20% rule',()=>{
 for(const [terrain,damage,speed] of [['PLAIN',60,80],['FOREST',79,100]]){
  const {m,a,b}=pair(terrain);const r=createBattleResolution({random:()=>.5});
  const forecast=F({map:m,attacker:a,defender:b,skill:bow,units:[a,b]});
  assert.equal(forecast.normalDamage??forecast.damage,damage);
  assert.equal(r.actionSpeed({actor:a,target:b,skill:bow},m),speed);
  assert.equal(T.resolve(m,a,b,bow,{forceHit:true,disableCrit:true}).result.damage,damage);
  const outcome=r.resolve({map:m,units:[a,b],initiator:a,target:b,skill:bow,actions:[]},hooks);
  assert.equal(outcome.results[0].result.damage,damage);
  assert.equal(outcome.queue[0].spd,speed);
  assert.equal(outcome.results[0].skill.power,terrain==='FOREST'?1.2:1);
  assert.equal(10000-b.hp,damage);
 }
});
test('single-player pre-resolved skill can be passed through shared engine repeatedly without applying ambush twice',()=>{
 const {m,a,b}=pair('FOREST'),raw=structuredClone(bow),r=createBattleResolution({random:()=>.5});
 const one=U.applyResourceScaling(a,bow),two=T.applyTerrainSkillModifiers(m,a,one),three=U.applyResourceScaling(a,two);
 assert.equal(one.power,1.2);assert.equal(one.speed,20);assert.equal(one.ambushActive,true);
 assert.equal(two.power,1.2);assert.equal(three.speed,20);
 assert.deepEqual(bow,raw);assert.equal(r.actionSpeed({actor:a,target:b,skill:three},m),100);
 const result=r.resolve({map:m,units:[a,b],initiator:a,target:b,skill:three,actions:[]},hooks);
 assert.equal(result.results[0].result.damage,79);
});
test('only the actual equipped bow on forest qualifies; black sword and non-forest do not gain the bonus',()=>{
 const {m,a,b}=pair('FOREST'),sword=S.get('black_slash'),s=T.applyTerrainSkillModifiers(m,a,sword);
 assert.equal(s.power,sword.power);assert.equal(s.speed,sword.speed);
 assert.equal(T.applyTerrainSkillModifiers(m,b,bow).ambushActive,undefined);
 T.tile(m,a.x,a.y).terrain='PLAIN';
 assert.equal(T.applyTerrainSkillModifiers(m,a,bow).power,bow.power);
});
function room(seat=0,terrain='PLAIN'){
 const deck=Array(20).fill('imperial_archer_card');let g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const k of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:k}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 if(seat===1){g.phase='ENEMY_TACTICAL_PHASE';g.activeSeat=1;}
 const m=g.battlefield.map;g.environmentState=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});m.objects=[];g.units.length=0;
 for(const t of m.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 T.tile(m,2,3).terrain=terrain;
 const a=make(m,'a','livia',2,3,seat===0?'P':'E'),b=make(m,'b','imperial_swordsman',5,3,seat===0?'E':'P');
 a.facing='E';b.facing='W';g.units.push(a,b);a.moved=true;g.randomState=123456789;return{g,m,a,b};
}
test('authoritative Worker both seats use same 60/79 HP loss for accepted reaction',()=>{
 for(const seat of [0,1])for(const [terrain,damage] of [['PLAIN',60],['FOREST',79]]){
  const {g,a,b}=room(seat,terrain);const hp=b.hp;
  assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:bow.id},seat).accepted,true);
  const r=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1-seat);
  assert.equal(r.accepted,true);assert.equal(r.engagement[0].damage,damage,seat+terrain);
  assert.equal(r.engagement[0].hit,true);assert.equal(r.engagement[0].crit,false);
  assert.equal(hp-b.hp,damage);
 }
});
test('simple core bow attack no longer blocked solely by ambush; same official core route consumes once',()=>{
 const damages=[];
 for(const terrain of ['PLAIN','FOREST']){
  const {g,m,a,b}=room(0,'PLAIN');b.alive=false;
  const core=g.battlefield.cores.find(c=>c.owner==='ENEMY'),target={kind:'CORE',id:'CORE:ENEMY',x:core.x,y:core.y,team:'E',alive:true,core};
  assert.equal(isCanonicalCoreAttackSkill(a,bow),true);
  let legal=null;
  for(const t of m.tiles){
   if(t.x===core.x&&t.y===core.y)continue;
   a.x=t.x;a.y=t.y;a.z=t.elevation;
   if(T.canTarget(m,a,target,bow,g.environmentState)){legal=t;break;}
  }
  assert.ok(legal);legal.terrain=terrain;a.moved=false;a.acted=false;a.waited=false;
  const before=core.hp,r=resolveCanonicalPlayerCommand(g,{type:'ATTACK_CORE',unitId:a.id,skillId:bow.id,coreOwner:'ENEMY'},0);
  assert.equal(r.accepted,true);assert.ok(a.acted);assert.ok(core.hp<before);damages.push(before-core.hp);
  assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'ATTACK_CORE',unitId:a.id,skillId:bow.id,coreOwner:'ENEMY'},0));
 }
 assert.ok(damages[1]>damages[0],JSON.stringify(damages));
});

