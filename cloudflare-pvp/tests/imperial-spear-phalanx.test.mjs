import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {officialEngagementForecast} from '../../js/battle-engagement-forecast.js';
import {chooseAutonomousBattleReaction} from '../../js/battle-reaction-decision-engine.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
const spear=SkillDatabase.get('thrust'), slash=SkillDatabase.get('slash');
const tileMap=()=>({id:'phalanx',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))});
function unit(map,id,team,x,y,characterId='imperial_spearman',facing='N'){
 const u=UnitRuntimeEngine.create({id,team,characterId,x,y,map});
 assert.ok(u);Object.assign(u,{x,y,z:0,facing,acted:false,waited:false,moved:false});return u;
}
function setup(){
 const map=tileMap(),a=unit(map,'a','P',3,4),b=unit(map,'b','P',4,4),c=unit(map,'c','P',2,4),enemy=unit(map,'enemy','E',3,3,'imperial_swordsman','S');
 const units=[a,b,c,enemy];return {map,a,b,c,enemy,units};
}
const skillHooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}});
test('formation is straight, contiguous, same heading and elevation; authored 25/50/75 bonuses',()=>{
 const {map,a,b,c,enemy,units}=setup();
 const plan=TacticalEngine.formationStrike(map,units,a,enemy,spear);
 assert.equal(plan.members.length,3);assert.equal(plan.contributors.length,3);assert.equal(plan.bonus,.5);
 assert.equal(plan.atk,(a.character.combat.atk+b.character.combat.atk+c.character.combat.atk)*1.5);
 b.facing='S';assert.equal(TacticalEngine.formationMembers(map,units,a).length,2);
 c.x=1;assert.equal(TacticalEngine.formationMembers(map,units,a).length,1);
 b.facing='N';b.z=1;assert.equal(TacticalEngine.formationMembers(map,units,a).length,1);
 b.z=0;b.effects=[{id:'STUN',type:'STUN',classification:'NEGATIVE'}];assert.equal(TacticalEngine.formationMembers(map,units,a).length,1);
 assert.equal(TacticalEngine.formationBonus(a,9),.75);
});
test('spent members retain structural defense but cannot contribute a second attack; lateral and rear contact do not gain defense',()=>{
 const {map,a,b,c,enemy,units}=setup();b.acted=true;c.waited=true;
 const p=TacticalEngine.formationStrike(map,units,a,enemy,spear);assert.equal(p.contributors.length,1);assert.equal(p.atk,a.character.combat.atk*1.5);
 const d=TacticalEngine.formationCombat(map,units,enemy,a,slash);assert.equal(d.defenseBonus,.5);
 enemy.x=2;enemy.y=4;assert.equal(TacticalEngine.formationCombat(map,units,enemy,a,slash).defenseBonus,0);
 enemy.x=3;enemy.y=5;assert.equal(TacticalEngine.formationCombat(map,units,enemy,a,slash).defenseBonus,0);
});
test('canonical resolver pools ATK into one contact, uses one primary attack, and consumes assisting attacks with presentation events',()=>{
 const {map,a,b,c,enemy,units}=setup();UnitAnimationEngine.clear();
 const commits=[];const resolution=createBattleResolution({random:()=>0.01});
 const forecast=officialEngagementForecast({map,units,attacker:a,defender:enemy,skill:spear});assert.equal(forecast.formationCount,3);
 const out=resolution.resolve({map,units,initiator:a,target:enemy,skill:spear},{...skillHooks(),consumeSkill:(u,s)=>{commits.push(u.id);return UnitRuntimeEngine.consumeSkill(u,s)}});
 assert.equal(out.results.length,1);assert.equal(out.results[0].formationCount,3);
 assert.equal(out.results[0].result.off,(a.character.combat.atk+b.character.combat.atk+c.character.combat.atk)*1.5);
 assert.deepEqual(new Set(commits),new Set(['a','b','c']));assert.ok(b.acted&&b.moved&&b.waited&&c.acted&&c.moved&&c.waited);
 assert.equal(UnitAnimationEngine.drain().filter(e=>e.type==='UNIT_ANIMATION'&&e.skillId==='thrust'&&e.state==='ATTACK').length,3);
});
test('frontal near-melee formation counter is a real canonical reaction and AI selects it; ranged attacks cannot trigger grouped counter',()=>{
 const {map,a,b,c,enemy,units}=setup();const resolution=createBattleResolution({random:()=>.01});
 const reaction=chooseAutonomousBattleReaction({map,units,attacker:enemy,defender:a,skill:slash,resolution,canUseSkill:()=>true});
 assert.equal(reaction.kind,'COUNTER');assert.equal(reaction.reaction.skill.id,'thrust');
 const p=TacticalEngine.formationStrike(map,units,a,enemy,spear,{role:'COUNTER',incomingSkill:{attackType:'SHOT'}});assert.equal(p.contributors.length,0);
 // The first contact may kill the enemy, but all actual contributors must commit together.
 enemy.hp=10000;a.hp=10000;
 const out=resolution.resolve({map,units,initiator:enemy,target:a,skill:slash,reaction:reaction.reaction},skillHooks());
 assert.ok(out.results.some(e=>e.role==='COUNTER'&&e.formationCount===3));assert.ok(a.acted&&b.acted&&c.acted);
});
test('two-seat PVP DECLARE/REACT consumes allied spearmen via canonical resolver',()=>{
 const deck=Array(20).fill('imperial_spearman_card');const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const a=unit(map,'phalanx-a','P',3,4),b=unit(map,'phalanx-b','P',4,4),e=unit(map,'phalanx-enemy','E',3,3,'imperial_swordsman','S');
 g.units.push(a,b,e);assert.ok(TacticalEngine.canTarget(map,a,e,spear,g.environmentState));
 const begin=resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:e.id,skillId:'thrust'},0);assert.equal(begin.accepted,true);
 const done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);assert.equal(done.accepted,true);
 assert.equal(a.acted,true);assert.equal(b.acted,true);assert.equal(b.waited,true);
 assert.doesNotThrow(()=>structuredClone(g));
});

import vm from 'node:vm';
import fs from 'node:fs';
test('actual enemy controller moves to a legal side-by-side cell, turns toward the target and commits the shared attack',async()=>{
 const map=tileMap(),a=unit(map,'ai-a','E',2,5),b=unit(map,'ai-b','E',3,4),enemy=unit(map,'player','P',3,3,'imperial_swordsman','S');
 const units=[a,b,enemy],world={map,units,round:3,phase:'P',stage:{ruleset:'VERSUS'},environmentState:null,enemyCardState:null,matchResult:null};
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
 assert.ok(pending,logs.join('\n'));assert.equal(pending.attacker.id,a.id);assert.ok(moves.length>0);assert.equal(a.facing,'N');assert.equal(TacticalEngine.formationMembers(map,units,a).length,2);
 const p=TacticalEngine.formationStrike(map,units,a,enemy,pending.skill);assert.equal(p.contributors.length,2);
 const result=createBattleResolution({random:()=>.01}).resolve({map,units,initiator:a,target:enemy,skill:pending.skill},skillHooks());
 assert.equal(result.results[0].formationCount,2);assert.equal(b.acted,true);assert.equal(b.waited,true);
});

test('official physical damage formula reads the frontal defense bonus, not a permanent rewritten DEF',()=>{
 const {map,a,b,c,enemy,units}=setup();const def=a.character.combat.def;
 const resolution=createBattleResolution({random:()=>.01});
 a.hp=10000;enemy.hp=10000;
 const front=resolution.resolve({map,units,initiator:enemy,target:a,skill:slash},skillHooks());
 assert.equal(front.results[0].result.def,def*1.5);
 assert.equal(a.character.combat.def,def);
 enemy.x=3;enemy.y=5;enemy.z=0;
 const rear=resolution.resolve({map,units,initiator:enemy,target:a,skill:slash},skillHooks());
 assert.equal(rear.results[0].result.def,def);
 assert.equal(a.character.combat.def,def);
});
