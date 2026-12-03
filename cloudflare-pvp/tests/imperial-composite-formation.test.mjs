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
import {createBattleEngagementPlayback} from '../../js/battle-engagement-playback.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
import vm from 'node:vm';
import fs from 'node:fs';
const spear=SkillDatabase.get('thrust'),slash=SkillDatabase.get('slash'),magic=SkillDatabase.get('magic_bolt');
const makeMap=()=>({id:'composite',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))});
function make(map,id,team,x,y,characterId='imperial_spearman',facing='N'){
 const unit=UnitRuntimeEngine.create({id,team,characterId,x,y,map});assert.ok(unit);
 Object.assign(unit,{x,y,z:0,facing,acted:false,waited:false,moved:false});return unit;
}
function setup(map=makeMap()){
 const a=make(map,'a','P',3,4),b=make(map,'b','P',4,4,'imperial_spearman','E'),bow=make(map,'bow','P',3,5,'imperial_archer','W'),mage=make(map,'mage','P',4,5,'imperial_mage','S'),enemy=make(map,'enemy','E',3,3,'imperial_swordsman','S');
 enemy.hp=10000;return {map,a,b,bow,mage,enemy,units:[a,b,bow,mage,enemy]};
}
const hooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}});
function resolve(w,extra={},callbacks={}){return createBattleResolution({random:()=>.01}).resolve({map:w.map,units:w.units,initiator:w.a,target:w.enemy,skill:spear,...extra},{...hooks(),...callbacks});}
const plan=w=>TacticalEngine.formationStrike(w.map,w.units,w.a,w.enemy,spear,{canUseSkill:hooks().canUseSkill});
const attackEvents=()=>UnitAnimationEngine.drain().filter(e=>e.type==='UNIT_ANIMATION'&&['ATTACK','CAST'].includes(e.state));
test('ready lateral spear aligns on attack; two directly adjacent rear soldiers join with their own skills',()=>{
 const w=setup(),before=w.b.facing,p=plan(w);
 assert.equal(TacticalEngine.formationMembers(w.map,w.units,w.a).length,1);
 assert.equal(p.participantCount,4);assert.equal(p.bonus,.25);assert.equal(p.contributors.length,2);
 assert.deepEqual(p.rear.map(row=>[row.unit.id,row.skill.id]),[['bow','imperial_bow_shot'],['mage','magic_bolt']]);
 assert.equal(w.b.facing,before,'preview does not rotate a live unit');
 assert.equal(p.atk,(w.a.character.combat.atk+w.b.character.combat.atk)*1.25);
});
test('rear support needs direct behind adjacency, same elevation, legal range, readiness and real mana',()=>{
 const w=setup();w.b.acted=true;w.b.facing='N';w.bow.x=2;assert.deepEqual(plan(w).rear.map(row=>row.unit.id),['mage']);
 w.mage.mana=0;assert.equal(plan(w).rear.length,0);
 w.mage.mana=w.mage.maxMana;w.mage.z=1;assert.equal(plan(w).rear.length,0);
 w.mage.z=0;w.mage.waited=true;assert.equal(plan(w).rear.length,0);
 w.mage.waited=false;w.mage.team='E';assert.equal(plan(w).rear.length,0);
});
test('single front spear can activate a bow immediately behind, without phantom attack/defense bonus',()=>{
 const w=setup();w.units=[w.a,w.bow,w.enemy];const p=plan(w);
 assert.equal(p.participantCount,2);assert.equal(p.bonus,0);assert.equal(p.atk,w.a.character.combat.atk);
});
test('mixed strike commits costs once and uses native spear, arrow and magic damage and animation events',()=>{
 const w=setup();UnitAnimationEngine.clear();const mana=w.mage.mana,paid=[],hp=w.enemy.hp;
 const f=officialEngagementForecast({map:w.map,units:w.units,attacker:w.a,defender:w.enemy,skill:spear});
 assert.equal(f.formationCount,4);assert.deepEqual(f.formationRear.map(row=>row.type),['SHOT','MAGIC']);assert.ok(f.formationExpectedDamage>0);
 const r=resolve(w,{}, {consumeSkill:(u,s)=>{paid.push([u.id,s.id]);return UnitRuntimeEngine.consumeSkill(u,s);}});
 assert.deepEqual(r.results.map(row=>[row.actor.id,row.skill.id,row.result.type]),[['a','thrust','PIERCE'],['bow','imperial_bow_shot','SHOT'],['mage','magic_bolt','MAGIC']]);
 assert.equal(r.results[0].formationCount,2);assert.equal(r.results[0].formationRearCount,2);
 assert.deepEqual(new Set(r.results[0].formationParticipantIds),new Set(['b','bow','mage']));
 assert.equal(w.b.facing,'N');assert.equal(w.mage.mana,mana-magic.manaCost);
 assert.ok(w.b.acted&&w.bow.acted&&w.mage.acted);assert.equal(paid.length,4);
 assert.equal(hp-w.enemy.hp,r.results.reduce((sum,row)=>sum+row.result.damage,0));
 assert.ok(r.results[2].result.magicHpDamage>0);assert.equal(r.results[2].result.physicalHpDamage,0);
 assert.deepEqual(new Set(attackEvents().map(e=>`${e.unitId}:${e.skillId}:${e.state}`)),new Set(['a:thrust:ATTACK','b:thrust:ATTACK','bow:imperial_bow_shot:ATTACK','mage:magic_bolt:CAST']));
});
test('lethal front hit still commits and animates all participants without duplicate damage',()=>{
 const w=setup();w.enemy.hp=1;UnitAnimationEngine.clear();const mana=w.mage.mana;
 const r=resolve(w);assert.equal(w.enemy.alive,false);assert.equal(r.results.length,1);
 assert.ok(w.b.acted&&w.bow.acted&&w.mage.acted);assert.equal(w.mage.mana,mana-magic.manaCost);
 assert.equal(attackEvents().length,4);
});
test('a spent helper or already explicitly committed support cannot be recruited twice',()=>{
 const w=setup();w.bow.acted=true;w.bow.waited=true;
 const r=resolve(w);assert.ok(!r.results.some(e=>e.actor===w.bow));assert.ok(r.results.some(e=>e.actor===w.mage));
});
test('a frontal counter can activate mixed rank, but a ranged incoming attack or rear contact cannot',()=>{
 const w=setup();w.b.facing='N';const p=TacticalEngine.formationStrike(w.map,w.units,w.a,w.enemy,spear,{role:'COUNTER',incomingSkill:slash});assert.equal(p.participantCount,4);
 const ranged=make(w.map,'ranged','E',3,3,'imperial_archer','S');
 assert.equal(TacticalEngine.formationStrike(w.map,[...w.units,ranged],w.a,ranged,spear,{role:'COUNTER',incomingSkill:SkillDatabase.get('imperial_bow_shot')}).participantCount,0);
 w.enemy.y=6;assert.equal(TacticalEngine.formationStrike(w.map,w.units,w.a,w.enemy,spear,{role:'COUNTER',incomingSkill:slash}).participantCount,0);
});
test('playback waits on dynamically committed formation helpers rather than just the original engagement pair',()=>{
 const callbacks=[],completed=[];let pending=true;const observed=[];
 const playback=createBattleEngagementPlayback({afterFrame:fn=>callbacks.push(fn),hasPendingVisuals:ids=>{observed.push([...ids]);return pending&&ids.has('bow');}});
 assert.ok(playback.begin({participants:['a','enemy'],close(){},commit(){playback.addParticipants(['b','bow','mage']);return true;},complete:ok=>completed.push(ok)}));
 callbacks.shift()();callbacks.shift()();assert.equal(completed.length,0);assert.ok(observed[0].includes('mage'));
 pending=false;callbacks.shift()();assert.deepEqual(completed,[true]);
});
test('PVP real declare/react applies independently typed rear contacts, consumes MP and all actions',()=>{
 const deck=Array(20).fill('imperial_spearman_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const w=setup(map);g.units.push(...w.units);const mana=w.mage.mana;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:w.a.id,targetId:w.enemy.id,skillId:spear.id},0).accepted,true);
 const done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);assert.equal(done.accepted,true);
 assert.ok(w.a.acted&&w.b.acted&&w.bow.acted&&w.mage.acted);assert.equal(w.mage.mana,mana-magic.manaCost);
 assert.deepEqual(done.engagement.map(e=>e.skillId),['thrust','imperial_bow_shot','magic_bolt']);assert.doesNotThrow(()=>structuredClone(g));
});

test('actual AI prioritizes a spear ahead of rear soldiers and moves into a mixed formation',async()=>{
 const map=makeMap(),a=make(map,'ai-a','E',2,4),b=make(map,'ai-bow','E',3,5,'imperial_archer'),enemy=make(map,'player','P',3,3,'imperial_swordsman','S');
 const units=[b,a,enemy],world={map,units,round:3,phase:'P',stage:{ruleset:'VERSUS'},environmentState:null,enemyCardState:null,matchResult:null};
 const logs=[],moves=[],timers=new Map();let seq=0,pending=null;
 const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
 const source=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
 const sandbox={window:browser,globalThis:{UnitRuntimeEngine,SkillDatabase,BattleResolution:globalThis.BattleResolution},TacticalEngine,DeploymentEngine:globalThis.DeploymentEngine,BattleResolution:globalThis.BattleResolution,performance:{now:()=>0},setTimeout:fn=>{timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source,sandbox);
 const ctx={TEAM:{ENEMY:'E',PLAYER:'P'},PHASE:{ENEMY:'E'},state:()=>world,map:()=>map,actionState:()=>world,geminiEnabled:()=>false,
  skillList:u=>SkillDatabase.list(u.character.skills),targetType:()=> 'SINGLE',canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),canUnitCapture:()=>false,
  turnActors:t=>units.filter(u=>u.alive&&u.team===t),living:t=>units.filter(u=>u.alive&&u.team===t),resetActions:()=>{},setPhase:p=>{world.phase=p;},clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:()=>{},render:()=>{},emitState:()=>{},checkMatchEnd:()=>false,
  pendingEnemyAttack:()=>pending,setPendingEnemyAttack:p=>{pending=p},setMode:()=>{},beginPlayerTurn:()=>{world.phase='P'},coreForOwner:()=>null,aiExecuteSkill:()=>false,aiForecast:(u,t,s)=>officialEngagementForecast({map,units,attacker:u,defender:t,skill:s}),combatTargets:u=>units.filter(v=>v.team!==u.team),
  traverseUnitPath:(u,[dest])=>{assert.ok(TacticalEngine.canActiveMove(map,units,u,dest.x,dest.y));u.x=dest.x;u.y=dest.y;VerticalMobilityEngine.syncUnit(u,dest);moves.push([u.id,u.x,u.y]);return{completed:true};}};
 const controller=browser.TacticalEnemyController.create(ctx);controller.runPhase();
 for(let i=0;i<100&&!pending;i++){const next=timers.entries().next();if(next.done)break;const [id,fn]=next.value;timers.delete(id);fn();for(let j=0;j<10;j++)await Promise.resolve();}
 assert.ok(pending,logs.join('\n'));assert.equal(pending.attacker.id,a.id);assert.ok(moves.length>0);assert.equal(a.facing,'N');assert.equal(a.x,3);assert.equal(a.y,4);
 const p=TacticalEngine.formationStrike(map,units,a,enemy,pending.skill);assert.equal(p.rear[0]?.unit.id,b.id);
 const result=createBattleResolution({random:()=>.01}).resolve({map,units,initiator:a,target:enemy,skill:pending.skill},hooks());
 assert.equal(result.results[0].formationRearCount,1);assert.equal(b.acted,true);assert.equal(b.waited,true);
});

