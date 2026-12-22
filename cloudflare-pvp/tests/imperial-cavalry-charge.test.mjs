import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const charge=SkillDatabase.get('cavalry_charge'),trample=SkillDatabase.get('cavalry_trample');
function setup(){
 const deck=Array(20).fill('imperial_cavalry_card'),game=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(game);resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 const map=game.battlefield.map;map.objects=[];game.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(id,team,x,y,characterId='imperial_cavalry',facing='N')=>{
  const u=UnitRuntimeEngine.create({id,team,characterId,x,y,map});Object.assign(u,{x,y,z:0,facing,acted:false,waited:false,moved:false});
  game.units.push(u);return u;
 };
 const a=make('a','P',4,6),b=make('b','P',5,6);
 return {game,map,a,b,make,units:game.units};
}
const cast=(w,x=4,y=2)=>resolveCanonicalPlayerCommand(w.game,{type:'CAST_MAP_SKILL',unitId:w.a.id,skillId:charge.id,x,y},0);
const plan=(w,x=4,y=2)=>TacticalEngine.chargeFormationPlan(w.map,w.units,w.a,{x,y},charge);
test('live card loadout exposes charge and trample via canonical PvP routes',()=>{
 const w=setup();assert.ok(w.a.character.skills.includes(charge.id)&&w.a.character.skills.includes(trample.id));
 assert.equal(isCanonicalImmediateMapSkill(charge),true);assert.equal(isCanonicalDirectAttackSkill(trample),true);
 assert.equal(w.a.character.weapons.hoof.attackType,'STRIKE');assert.equal(w.a.character.displacement.weightClass,'HEAVY');
});
test('rank requires contiguous ready friendly riders on same elevation and facing',()=>{
 const w=setup();const c=w.make('c','P',6,6),d=w.make('d','P',8,6);
 assert.deepEqual(plan(w).members.map(u=>u.id),['a','b','c']);
 w.b.facing='E';assert.deepEqual(plan(w).members.map(u=>u.id),['a']);
 w.b.facing='N';w.b.moved=true;assert.deepEqual(plan(w).members.map(u=>u.id),['a']);
 w.b.moved=false;w.b.z=1;assert.deepEqual(plan(w).members.map(u=>u.id),['a']);
 w.b.z=0;w.b.team='E';assert.deepEqual(plan(w).members.map(u=>u.id),['a']);
 assert.equal(plan(w,7,3),null);assert.equal(plan(w,4,7),null);
});
test('server commits two independent lanes, movement and action costs, no duplicate action',()=>{
 const w=setup();const e=w.make('e','E',4,3,'imperial_archer','S'),f=w.make('f','E',5,3,'imperial_archer','S');
 const eHP=e.hp,fHP=f.hp;UnitAnimationEngine.clear();
 const r=cast(w);assert.equal(r.accepted,true);assert.ok(w.a.acted&&w.a.moved&&w.a.waited&&w.b.acted&&w.b.moved&&w.b.waited);
 assert.ok(e.hp<eHP||f.hp<fHP,JSON.stringify([e.hp,f.hp]));
 assert.ok(w.a.y>=3&&w.b.y>=3);assert.ok(w.a.x===4&&w.b.x===5);
 assert.notEqual(w.a.y,e.y);assert.notEqual(w.b.y,f.y);
 assert.throws(()=>cast(w));
});
test('front spear rank and heavy unit stop charge, separate lanes continue',()=>{
 const w=setup();const e=w.make('e','E',4,3,'imperial_spearman','S'),f=w.make('f','E',3,3,'imperial_spearman','S');
 const heavy=w.make('heavy','E',5,4,'imperial_heavy_guard','S');
 assert.equal(cast(w).accepted,true);
 assert.equal(e.y,3);assert.equal(f.y,3);assert.equal(heavy.y,4);
 assert.equal(w.a.y,4);assert.equal(w.b.y,5);
});
test('a wall and different movement budget stop individual lanes without overlap',()=>{
 const w=setup();TacticalEngine.tile(w.map,4,5).terrain='WALL';w.b.character.combat.move=2;
 assert.equal(cast(w).accepted,true);assert.equal(w.a.y,6);assert.equal(w.b.y,4);
 assert.ok(w.a.acted&&w.b.acted);
});
test('invalid direction is rejected before action spend',()=>{
 const w=setup();assert.throws(()=>cast(w,6,3));assert.equal(w.a.acted,false);assert.equal(w.b.acted,false);
});
test('lane forecast is pure, uses distinct visible contacts and actual terrain cost',()=>{
 const w=setup();const a=w.make('e','E',4,3,'imperial_archer','S'),b=w.make('f','E',5,3,'imperial_archer','S');
 const before=w.units.map(u=>[u.id,u.x,u.y,u.facing,u.acted,u.hp]);
 const clear=TacticalEngine.chargeLaneContacts(w.map,w.units,plan(w));
 assert.deepEqual(clear.map(r=>[r.source.id,r.target.id]),[['a','e'],['b','f']]);
 TacticalEngine.tile(w.map,4,5).terrain='FOREST';
 const forest=TacticalEngine.chargeLaneContacts(w.map,w.units,plan(w));
 assert.ok(forest[0].powerMultiplier<clear[0].powerMultiplier);
 assert.equal(forest[1].powerMultiplier,clear[1].powerMultiplier);
 assert.deepEqual(w.units.map(u=>[u.id,u.x,u.y,u.facing,u.acted,u.hp]),before);
 const known=w.units.filter(u=>u!==a);
 assert.deepEqual(TacticalEngine.chargeLaneContacts(w.map,known,plan(w)).map(r=>r.target.id),[b.id]);
});
test('same controller is available to offline autonomous and PvP map action; no alternative skill math',()=>{
 const w=setup();const e=w.make('e','E',4,3,'imperial_archer','S');
 const controller=globalThis.TacticalActionController.create({
 actionState:()=>({map:w.map,units:w.units,environmentState:w.game.environmentState}),TEAM:{PLAYER:'P',ENEMY:'E'},
 canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),
 unitAt:(x,y)=>TacticalEngine.occupantAt(w.units,x,y),
 pushLog:()=>{},render:()=>{},setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},setMode:()=>{},checkMatchEnd:()=>false,
 traverseUnitPath:(u,path)=>{for(const t of path){assert.ok(TacticalEngine.canActiveMove(w.map,w.units,u,t.x,t.y));u.x=t.x;u.y=t.y;u.z=t.elevation;}return {completed:true}},
 applyForcedMovement:(source,target,force)=>{const resist=globalThis.DisplacementEngine.resolve({type:'KNOCKBACK',distance:force},target);if(resist.distance&&TacticalEngine.canActiveMove(w.map,w.units,target,target.x,target.y-1))target.y--;},
 random:()=>.01,handleDefeated:u=>u.alive=false});
 const options=controller.mapTargetTiles(w.a,charge);
 assert.ok(options.some(t=>t.x===4&&t.y===2));const hp=e.hp;
 assert.equal(controller.executeAutonomousSkill({attacker:w.a,skill:charge,center:{x:4,y:2}}),true);
 assert.ok(w.a.acted&&w.b.acted);assert.ok(e.hp<hp);
});
test('standalone Trample uses normal declare/reaction, damage and one spent action',()=>{
 const w=setup();const e=w.make('enemy','E',4,5,'imperial_archer','S'),hp=e.hp;
 const declare=resolveCanonicalPlayerCommand(w.game,{type:'DECLARE_ATTACK',attackerId:w.a.id,targetId:e.id,skillId:trample.id},0);
 assert.equal(declare.accepted,true);
 const result=resolveCanonicalPlayerCommand(w.game,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(result.accepted,true);assert.equal(w.a.acted,true);assert.equal(w.b.acted,false);
 assert.ok(result.engagement.some(row=>row.skillId===trample.id));assert.ok(e.hp<=hp);
 assert.ok(e.y===5||e.y===4);
});

function largeTarget(w,{anchored=false,immune=false}={}){
 const t=w.make('large','E',4,2,'imperial_heavy_guard','S');
 t.footprint={width:2,height:2};
 t.character.displacement={weightClass:'HEAVY',...(anchored?{anchored:true}:{})};
 if(immune)t.character.passives=[...t.character.passives,'ANCIENT_ROOTS'];
 t.hp=1000;t.character.combat.hp=1000;
 return t;
}
test('two riders simultaneously contact a two-cell front: damage both, merge force once, preserve direction',()=>{
 const w=setup(),t=largeTarget(w);
 assert.deepEqual(TacticalEngine.chargeLaneContacts(w.map,w.units,plan(w)).map(v=>v.target.id),['large','large']);
 const r=cast(w);assert.equal(r.accepted,true);
 // two 2-point impacts, minus heavy resistance 2, push north 2 cells once
 assert.equal(t.y,0);assert.equal(t.x,4);assert.ok(t.hp<1000);
 assert.equal(w.a.y,3);assert.equal(w.b.y,3);
 assert.ok(w.a.acted&&w.b.acted);
});
test('single rider cannot break large target; both riders still damage anchored target without movement',()=>{
 const one=setup(),single=largeTarget(one);one.b.facing='E';
 assert.equal(cast(one).accepted,true);assert.equal(single.y,2);assert.ok(single.hp<1000);
 const two=setup(),fixed=largeTarget(two,{anchored:true});
 assert.equal(cast(two).accepted,true);assert.equal(fixed.y,2);
 assert.ok(fixed.hp<single.hp);assert.equal(two.a.y,4);assert.equal(two.b.y,4);
 const rooted=setup(),immune=largeTarget(rooted,{immune:true});assert.equal(cast(rooted).accepted,true);
 assert.equal(immune.y,2);assert.ok(immune.hp<1000);
});
test('noncontiguous riders and blocked lanes contribute no force',()=>{
 const w=setup(),t=largeTarget(w);w.b.y=7;
 // not contiguous: no second participant
 assert.equal(cast(w).accepted,true);assert.equal(t.y,2);
 const blocked=setup(),q=largeTarget(blocked);
 TacticalEngine.tile(blocked.map,5,5).terrain='WALL';
 assert.equal(cast(blocked).accepted,true);assert.equal(q.y,2);assert.equal(blocked.b.y,6);
});
test('combined knockback obeys whole footprint occupancy at the destination',()=>{
 const w=setup(),t=largeTarget(w);TacticalEngine.tile(w.map,5,1).terrain='WALL';
 assert.equal(cast(w).accepted,true);assert.equal(t.y,2);assert.equal(t.x,4);
 assert.equal(w.a.y,4);assert.equal(w.b.y,4);
});
test('fully absorbed hits contribute no force',()=>{
 const w=setup(),t=largeTarget(w);t.effects=[{id:'test_shield',type:'SHIELD',shieldHp:1000,maxShieldHp:1000}];
 assert.equal(cast(w).accepted,true);assert.equal(t.y,2);assert.equal(t.hp,1000);
 assert.ok(globalThis.EffectEngine.shieldHp(t)<1000);
});
test('wide target is pushed in actual charge direction rather than toward its center',()=>{
 const w=setup(),t=largeTarget(w);t.y=4;t.footprint={width:4,height:1};
 t.character.displacement={weightClass:'LIGHT'};
 assert.equal(cast(w).accepted,true);assert.equal(t.x,4);assert.equal(t.y,2);
});
