import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {CardDatabase as C} from '../../js/card-database.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {DeploymentEngine as D} from '../../js/deployment-engine.js';
import {EnvironmentObjectEngine as O} from '../../js/environment-object-engine.js';
import {createCanonicalEnvironmentController} from '../src/pvp-environment-controller.mjs';
import {projectCardDeployment} from '../src/pvp-headless-deployment.mjs';

const camp='field_camp_card',barrier='cheval_de_frise_card';
const E=()=>globalThis.EnvironmentEngine;
const supply=(g,seat,id,budget=10)=>{g.cards[seat].zones.hand.push(id);g.cards[seat].crystals=budget;};
const cast=(g,id,p,seat=0)=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:id,x:p.x,y:p.y},seat);
const attach=(g,id,c,x,y,team)=>{const u=U.create({id,team,characterId:c,x,y,map:g.battlefield.map});g.units.push(u);return u};
const at=(m,x,y)=>T.tile(m,x,y);
const obj=(m,type)=>m.objects.find(o=>o.type===type&&!o.destroyed);
function fixture(){
 const deck=Array(20).fill('imperial_swordsman_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);
 const m=g.battlefield.map;m.objects=[];g.units.length=0;
 g.battlefield.deploymentPoints=[];
 g.environmentState=E().create({weather:'CLEAR',timeOfDay:'DAY'});
 for(const t of m.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0,river:false,lavaDepth:0,coveredPassage:false,captureZone:false});
 const p=attach(g,'p','kahn',2,3,'P'),e=attach(g,'e','imperial_swordsman',6,3,'E');
 return {g,m,p,e,center:at(m,3,3),front:at(m,4,3)};
}
test('both cards share targeted authority and create owned environment objects, not objective points',()=>{
 for(const [id,type,cost] of [[camp,'FIELD_CAMP',4],[barrier,'CHEVAL_DE_FRISE',3]]){
  const {g,m,center}=fixture();supply(g,0,id);
  const points=structuredClone(g.battlefield.deploymentPoints),cores=structuredClone(g.battlefield.cores);
  assert.equal(cast(g,id,center).accepted,true);
  assert.equal(g.cards[0].crystals,10-cost);
  assert.equal(obj(m,type).ownerTeam,'P');assert.equal(obj(m,type).blocksMovement,true);
  assert.deepEqual(g.battlefield.deploymentPoints,points);assert.deepEqual(g.battlefield.cores,cores);
  assert.doesNotThrow(()=>structuredClone(g));
 }
});
test('illegal facility targets reject without payment or creation',()=>{
 for(const kind of ['water','occupied','object','snow','wall','capture','duplicate','outside']){
  const {g,m,p,center}=fixture();supply(g,0,camp);
  let target=center;
  if(kind==='water')Object.assign(center,{terrain:'WATER',waterDepth:1});
  if(kind==='occupied')target=at(m,p.x,p.y);
  if(kind==='object')O.spawn(m,{type:'TREE',x:center.x,y:center.y});
  if(kind==='snow')center.snowDepth=1;
  if(kind==='wall')center.terrain='WALL';
  if(kind==='capture')center.captureZone=true;
  if(kind==='duplicate')O.spawn(m,{type:'FIELD_CAMP',x:center.x,y:center.y,ownerTeam:'P'});
  if(kind==='outside')target={x:999,y:999};
  const before=structuredClone(g.cards[0]),objects=structuredClone(m.objects);
  assert.throws(()=>cast(g,camp,target),{code:'OFFICIAL_TARGET_CARD_REJECTED'},kind);
  assert.deepEqual(g.cards[0],before);assert.deepEqual(m.objects,objects);
 }
});
test('camp grants only adjacent ordinary card deployment using projected legal tiles and normal cost',()=>{
 const {g,m,center,front}=fixture();supply(g,0,camp);cast(g,camp,center);
 const soldier='imperial_swordsman_card',hero='leon_card';
 const before=g.cards[0].crystals;g.cards[0].zones.hand.push(soldier,hero);
 const projection=projectCardDeployment(g,0,[soldier,hero]);
 assert.ok(projection.byCard[soldier].some(t=>t.x===front.x&&t.y===front.y));
 assert.ok(!projection.normal.some(t=>t.x===front.x&&t.y===front.y));
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:hero,x:front.x,y:front.y},0),{code:'ILLEGAL_DEPLOY_TILE'});
 assert.equal(g.cards[0].crystals,before);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:soldier,x:front.x,y:front.y},0).accepted,true);
 const deployed=g.units.find(u=>u.cardId===soldier&&u.x===front.x&&u.y===front.y);
 assert.ok(deployed?.moved&&deployed?.acted&&deployed?.waited);
 assert.equal(g.cards[0].crystals,before-C.get(soldier).cost);
 assert.equal(D.canDeploy({stage:{deploymentPoints:[]},map:m,units:g.units,owner:'ENEMY',card:C.get(soldier),x:center.x,y:center.y-1}),false);
 O.destroy(m,obj(m,'FIELD_CAMP'));
 assert.ok(!projectCardDeployment(g,0,[soldier]).byCard[soldier]);
 assert.ok(deployed.alive);
});
test('camp only rewards actual waiting once even with two adjacent camps, own team only',()=>{
 const {g,m,p,center}=fixture();supply(g,0,camp);cast(g,camp,center);
 O.spawn(m,{type:'FIELD_CAMP',x:p.x,y:p.y-1,ownerTeam:'P'});
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 p.hp-=50;p.mana=Math.max(0,p.maxMana-25);p.moved=false;p.acted=false;p.waited=false;
 const hp=p.hp,mp=p.mana;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'WAIT_UNIT',unitId:p.id},0).accepted,true);
 assert.equal(p.hp-hp,20);assert.equal(p.mana-mp,10);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'WAIT_UNIT',unitId:p.id},0),{code:'UNIT_CANNOT_WAIT'});
 assert.equal(p.hp-hp,20);assert.equal(p.mana-mp,10);
 const enemy=attach(g,'enemy-near','kahn',center.x,center.y+1,'E');enemy.hp-=40;
 assert.equal(O.supplyOnWait(m,enemy),null);
});
test('barricade blocks shared path/charge and explosion, fire and flood destroy it',()=>{
 for(const hazard of ['explosion','fire','flood']){
  const {g,m,p,center}=fixture();supply(g,0,barrier);cast(g,barrier,center);
  const obstacle=obj(m,'CHEVAL_DE_FRISE');
  assert.equal(T.isBlockedByObject(m,center.x,center.y,p),true);
  assert.equal(T.chargeStep(m,g.units,p,1,0),null);
  if(hazard==='explosion'){
   const result=E().apply({map:m,state:g.environmentState,x:center.x,y:center.y,forces:['EXPLOSION']});
   assert.ok(result.some(e=>e.type==='ENV_OBJECT_DESTROYED'&&e.objectId===obstacle.id));
  }
  if(hazard==='fire'){
   E().apply({map:m,state:g.environmentState,x:center.x,y:center.y,forces:['FIRE']});
   assert.ok(obstacle.durability<obstacle.maxDurability);
   O.tickBurning(m,g.environmentState,[]);O.tickBurning(m,g.environmentState,[]);
  }
  if(hazard==='flood'){
   const result=globalThis.HydrologyEngine.floodArea(m,[center],{surfaceRise:3,source:'TEST_FLOOD'});
   assert.ok(result.some(e=>e.type==='ENV_OBJECT_DESTROYED'&&e.objectId===obstacle.id));
  }
  assert.equal(obstacle.destroyed,true,hazard);
  assert.equal(T.isBlockedByObject(m,center.x,center.y,p),false);
 }
});
test('seat 1 uses its own camp and preserves the other hand',()=>{
 const {g,m,e}=fixture();
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 supply(g,1,camp);
 const p=at(m,e.x,e.y+1),before=g.cards[0].crystals;
 assert.equal(cast(g,camp,p,1).accepted,true);
 assert.equal(obj(m,'FIELD_CAMP').ownerTeam,'E');assert.equal(g.cards[0].crystals,before);
});


test('actual PVP Starfall, Wildfire and Flood cards destroy existing barricades with authoritative receipts',()=>{
 for(const id of ['starfall_card','wildfire_card','flood_card']){
  const {g,m,center}=fixture();supply(g,0,barrier);assert.equal(cast(g,barrier,center).accepted,true);
  const obstacle=obj(m,'CHEVAL_DE_FRISE');supply(g,0,id);assert.equal(cast(g,id,center).accepted,true);
  if(id==='wildfire_card'){O.tickBurning(m,g.environmentState,[]);O.tickBurning(m,g.environmentState,[]);}
  assert.equal(obstacle.destroyed,true,id);
  assert.ok(id==='wildfire_card'||g.environmentState.destroyedObjects.has(obstacle.id),id);
 }
});
test('camp operations survive light snow and shallow moisture but not flooding, cliff or passage separation',()=>{
 const {g,m,p,center,front}=fixture();supply(g,0,camp);cast(g,camp,center);
 p.hp-=100;p.mana=Math.max(0,p.maxMana-25);
 center.snowDepth=.10;center.terrain='MUD';
 assert.ok(O.activeCamps(m,'P').length);
 const supplied=O.supplyOnWait(m,p);assert.ok(supplied?.hp>0);
 assert.ok(D.campCells({map:m,owner:'PLAYER',card:C.get('imperial_swordsman_card')}).some(t=>t.x===front.x&&t.y===front.y));
 const unitTile=at(m,p.x,p.y);unitTile.elevation=3;
 assert.equal(O.supplyOnWait(m,p),null);unitTile.elevation=0;
 unitTile.coveredPassage={id:'test-roof'};assert.equal(O.supplyOnWait(m,p),null);unitTile.coveredPassage=false;
 center.waterDepth=.45;assert.equal(O.supplyOnWait(m,p),null);
 assert.equal(D.campCells({map:m,owner:'PLAYER',card:C.get('imperial_swordsman_card')}).length,0);
 assert.equal(obj(m,'FIELD_CAMP').destroyed,undefined);
});
test('real shared wave handling removes only contacted barricades once, no weather-wide destruction',()=>{
 const {g,m,center,front}=fixture();supply(g,0,barrier);cast(g,barrier,center);
 const target=obj(m,'CHEVAL_DE_FRISE'),untouched=O.spawn(m,{type:'CHEVAL_DE_FRISE',x:front.x,y:front.y,ownerTeam:'P'});
 const ctrl=createCanonicalEnvironmentController(g,{damageUnitFlat:()=>{},handleDefeated:()=>{},stageEvent:()=>{},pushLog:()=>{},random:()=>0.5});
 const wave={type:'ROGUE_WAVE',cells:[{x:center.x,y:center.y}],dx:1,dy:0,waveHeight:.8};
 ctrl.resolveEnvironmentEvents([wave,wave]);
 assert.equal(target.destroyed,true);assert.ok(g.environmentState.destroyedObjects.has(target.id));
 assert.ok(!untouched.destroyed);
});

test('continuity destroyed camp revokes projected and stale deployment without payment',()=>{
 const {g,m,center,front}=fixture();supply(g,0,camp);cast(g,camp,center);
 const soldier='imperial_swordsman_card';g.cards[0].zones.hand.push(soldier);
 const allowed=()=>projectCardDeployment(g,0,[soldier]).byCard[soldier]?.some(t=>t.x===front.x&&t.y===front.y);
 assert.ok(allowed());
 E().apply({map:m,state:g.environmentState,x:center.x,y:center.y,forces:['EXPLOSION']});
 assert.ok(!obj(m,'FIELD_CAMP'));assert.ok(!allowed());
 const before=structuredClone(g.cards[0]);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:soldier,x:front.x,y:front.y},0),{code:'ILLEGAL_DEPLOY_TILE'});
 assert.deepEqual(g.cards[0],before);
});
