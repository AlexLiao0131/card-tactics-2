import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {canonicalTransportOptions,isCanonicalTransportSkill} from '../src/pvp-headless-transport.mjs';
import {SkillDatabase} from '../../js/skill-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {UnitRenderer} from '../../js/unit-renderer.js';

const deck=Array(20).fill('imperial_archer_card');
function opening(seed=1144){
 let game=createOpeningGame({decks:[deck,deck],serverSeed:seed});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(game);
 return game;
}
function findTransportGame(skillId,seat=0){
 const skill=SkillDatabase.get(skillId);
 assert.equal(isCanonicalTransportSkill(skill),true);
 const release=SkillDatabase.get(skill.utilityAction.releaseSkillId);
 assert.ok(release);
 const game=opening();
 const map=game.battlefield.map;
 let result=null;
 withCanonicalEngines(game,engine=>{
  const actor=engine.unitRuntime.create({id:'angel',team:'P',characterId:skillId==='avreshi_carry'?'avreshi':'angel_archer_hero',x:1,y:1,map,cores:game.battlefield.cores});
  const passenger=engine.unitRuntime.create({id:'passenger',team:skill.target==='ALLY'?'P':'E',characterId:'imperial_archer',x:1,y:2,map,cores:game.battlefield.cores});
  assert.ok(actor&&passenger);if(skillId==='avreshi_carry')assert.ok(engine.unitRuntime.shiftForm(actor,'SEAL'));delete actor._runtimeMap;delete passenger._runtimeMap;
  game.units.push(actor,passenger);
  for(const tile of map.tiles){
   if(!globalThis.TERRAINS?.[tile.terrain]?.passable||map.objects?.some(o=>o.blocksMovement&&o.x===tile.x&&o.y===tile.y))continue;
   const adjoining=[[1,0],[-1,0],[0,1],[0,-1]]
     .map(([dx,dy])=>TacticalEngine.tile(map,tile.x+dx,tile.y+dy))
     .filter(t=>t&&globalThis.TERRAINS?.[t.terrain]?.passable&&!map.objects?.some(o=>o.blocksMovement&&o.x===t.x&&o.y===t.y));
   for(const neighbor of adjoining){
    actor.x=tile.x;actor.y=tile.y;actor.z=TacticalEngine.elevation(tile);globalThis.VerticalMobilityEngine.syncUnit(actor,tile);
    passenger.x=neighbor.x;passenger.y=neighbor.y;passenger.z=TacticalEngine.elevation(neighbor);
    actor.moved=false;actor.acted=false;actor.waited=false;
    const options=canonicalTransportOptions(game,actor,engine);
    if(!options.some(s=>s.skillId===skillId&&s.targetId===passenger.id))continue;
    let selectedSkill=null;
    const controller=globalThis.TacticalActionController.create({
     TEAM:{PLAYER:actor.team,ENEMY:'E'},
     actionState:()=>({map,units:game.units,environmentState:game.environmentState}),
     combatTargets:()=>game.units.filter(u=>u.alive),
     canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),
     consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
     effectiveSkill:(u,s)=>engine.unitRuntime.applyResourceScaling(u,s),
     targetType:s=>s.targetType||'SINGLE',
     unitAt:(x,y)=>game.units.find(u=>u.alive&&u.x===x&&u.y===y),
     setSelectedSkill:s=>{selectedSkill=s},setSelectedSkillVariant:()=>{},setMode:()=>{},render:()=>{},pushLog:()=>{},checkMatchEnd:()=>false
    });
    controller.prepareAttack(actor,passenger,skill);
    if(selectedSkill?.id!==release.id)continue;
    const tiles=controller.mapTargetTiles(actor,release);
    if(tiles.length){result={game,actor,passenger,skill,release,dest:tiles.find(t=>Math.abs(t.x-tile.x)+Math.abs(t.y-tile.y)>=3)??tiles[0]};break;}
   }
   if(result)break;
  }
 });
 assert.ok(result,`Could not find legal official transport pickup + release for ${skillId}`);
 resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 return result;
}


for(const id of ['angel_carry_ally','angel_lift_drop','avreshi_carry'])test('actual canonical '+id+' emits complete transport receipt and projects only identified whole path',()=>{
 const {game,actor,passenger,dest}=findTransportGame(id),from={x:passenger.x,y:passenger.y,z:passenger.z};
 const beforeHP=passenger.hp;
 const result=experimentalTacticalCore.reduce(game,{type:'CAST_TRANSPORT',unitId:actor.id,skillId:id,targetId:passenger.id,x:dest.x,y:dest.y},{seat:0,revision:8});
 assert.equal(result.accepted,true);
 const events=game.lastPresentation.events.filter(e=>e.kind==='TRANSPORT_PASSENGER');
 assert.ok(events.length>=2,JSON.stringify(game.lastPresentation.events));
 assert.deepEqual(events[0].transportOrigin,from);
 assert.equal(events[0].transportStage,'CARRY');
 assert.equal(events[0].transportMode,id==='avreshi_carry'?'WATER':'AIR');
 assert.equal(events.at(-1).transportStage,'RELEASE');
 assert.equal(events.at(-1).transportDrop,id==='angel_lift_drop');
 assert.deepEqual([events.at(-1).path.at(-1).x,events.at(-1).path.at(-1).y],[dest.x,dest.y]);
 assert.deepEqual([passenger.x,passenger.y],[dest.x,dest.y]);
 assert.equal(actor.carryingUnitId,undefined);assert.equal(passenger.carriedByUnitId,undefined);
 assert.equal(passenger.transportHidden,undefined);
 assert.ok(!game.lastPresentation.events.some(e=>e.unitId===passenger.id&&e.kind==='STATE_DELTA'));
 for(const carry of events.slice(0,-1)){
  const driver=game.lastPresentation.events.find(e=>e.sequence===carry.afterSequence);
  assert.equal(driver.unitId,actor.id);assert.deepEqual(carry.path,driver.path);
  assert.equal(carry.duration,driver.duration);assert.equal(carry.afterProgress,0);
 }
 if(id!=='angel_lift_drop')assert.equal(passenger.hp,beforeHP);
 else assert.ok(passenger.hp<=beforeHP);
 const projected=projectCanonicalRendererSnapshot(game,0,9).presentation.battleEvents.filter(e=>e.kind==='TRANSPORT_PASSENGER');
 assert.equal(projected.length,events.length,'the actual owner can see each identified transport segment');
 game.lastPresentation.visibleBefore[0]=game.lastPresentation.visibleBefore[0].filter(x=>x!==passenger.id);
 assert.equal(projectCanonicalRendererSnapshot(game,0,9).presentation.battleEvents.filter(e=>e.kind==='TRANSPORT_PASSENGER').length,0);
});

test('checkpoint splits carrier approach from loaded path and no phantom landing on rejected transport',()=>{
 UnitAnimationEngine.clear();
 const actor={id:'c',character:{id:'angel_archer_hero'},x:1,y:0,z:3,team:'P'},p={id:'p',character:{id:'imperial_archer'},x:3,y:0,z:0,team:'P'};
 UnitAnimationEngine.emitMove(actor,{from:{x:0,y:0,z:3},path:[actor],traversal:true});
 const checkpoint=UnitAnimationEngine.transportCheckpoint();
 assert.equal(UnitAnimationEngine.drain().length,1,'checkpoint is not a visible event');
 UnitAnimationEngine.clear();
 UnitAnimationEngine.emitMove(actor,{from:{x:0,y:0,z:3},path:[actor],traversal:true});
 const cp=UnitAnimationEngine.transportCheckpoint();actor.x=2;
 UnitAnimationEngine.emitMove(actor,{from:{x:1,y:0,z:3},path:[actor],traversal:true});
 const release=UnitAnimationEngine.emitTransport(actor,p,{checkpoint:cp,origin:{x:1,y:1,z:0},landing:p,mode:'AIR'});
 UnitAnimationEngine.emitDeath(p);UnitAnimationEngine.linkTransportOutcome(p,release);
 const e=UnitAnimationEngine.drain(),carrier=e.filter(x=>x.unitId==='c');
 assert.equal(carrier.length,2);assert.deepEqual(carrier[1].path.map(p=>p.x),[1,2]);
 assert.equal(e.find(x=>x.transportStage==='CARRY').afterSequence,carrier[1].sequence);
 assert.equal(e.at(-1).afterSequence,release.sequence);assert.equal(e.at(-1).afterProgress,1);
 UnitAnimationEngine.clear();
});

test('same passenger entry follows actual carrier coordinates, lifts from original and drops at real destination',()=>{
 class V{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}copyFrom(v){Object.assign(this,v)}static Lerp(a,b,t){return new V(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t)}}
 globalThis.BABYLON={Vector3:V};
 const p={kind:'FIGURE',height:1.6,lift:0,lastUnit:{footprint:{width:1,height:1}},root:{position:new V()},facingMarker:{root:{position:new V()}}},c={height:2};
 const r=Object.create(UnitRenderer.prototype);r.entries=new Map([['p',p],['c',c]]);
 r.activeAnimations=new Map();r.frameNow=0;
 const path=[{x:1,y:1,z:3},{x:2,y:1,z:3},{x:3,y:1,z:3}],origin={x:1,y:2,z:0};
 const e={kind:'TRANSPORT_PASSENGER',transportCarrierId:'c',transportMode:'AIR',transportStage:'CARRY',transportOrigin:origin,path,afterSequence:1};
 r.applyWalk(p,{},e,0,{});assert.deepEqual(p.root.position,r.positionFor(p,origin));
 r.activeAnimations.set('c',{event:{sequence:1},startedAt:0,duration:400});r.frameNow=200;
 r.applyWalk(p,{},e,.3,{});const correct=r.positionFor(p,path[1]);
 assert.equal(p.root.position.x,correct.x);assert.equal(p.root.position.z,correct.z);
 assert.ok(p.root.position.y<correct.y);
 const landing={x:4,y:1,z:0},release={...e,transportStage:'RELEASE',transportDrop:true,path:[path.at(-1),landing]};
 r.applyWalk(p,{},release,1,{});
 assert.deepEqual(p.root.position,r.positionFor(p,landing));assert.equal(r.entries.size,2);
});

test('lethal hostile drop retains only linked visible transport and landing death; no resurrected passenger',()=>{
 const {game,actor,passenger,dest}=findTransportGame('angel_lift_drop');
 passenger.hp=1;
 const result=experimentalTacticalCore.reduce(game,{type:'CAST_TRANSPORT',unitId:actor.id,skillId:'angel_lift_drop',targetId:passenger.id,x:dest.x,y:dest.y},{seat:0,revision:15});
 assert.equal(result.accepted,true);assert.equal(passenger.alive,false);
 const events=game.lastPresentation.events,release=events.find(e=>e.transportStage==='RELEASE');
 const death=events.find(e=>e.unitId===passenger.id&&e.state==='DEATH');
 assert.ok(release&&death);assert.equal(death.afterSequence,release.sequence);assert.equal(death.afterProgress,1);
 const snapshot=projectCanonicalRendererSnapshot(game,0,16),rendered=snapshot.presentation.battleEvents;
 assert.ok(!snapshot.units.some(u=>u.id===passenger.id));
 assert.ok(rendered.some(e=>e.transportStage==='RELEASE'));assert.ok(rendered.some(e=>e.unitId===passenger.id&&e.state==='DEATH'));
 const r=Object.create(UnitRenderer.prototype);r.activeAnimations=new Map();r.animationQueues=new Map();r.stopMotionPreview=()=>{};
 r.enqueueEvents(rendered,new Set(snapshot.units.map(u=>u.id)),new Set([actor.id,passenger.id]));
 assert.ok(r.hasDeathPending(passenger.id));assert.ok(r.animationQueues.get(passenger.id).some(e=>e.transportStage==='RELEASE'));
});

test('transport anchor uses existing visible body bounds, separates air bodies and supports seal back, caches one envelope per action',()=>{
 let reads=0;
 globalThis.BABYLON={Mesh:{MinMax:body=>{reads++;return body[0].bounds;}}};
 const model=(min,max)=>({kind:'FIGURE',height:2,baseScale:1,rosterPilot:{status:'loaded',ground:.1,slot:{position:{y:10}},geometry:[
  {name:'body',isEnabled:()=>true,bounds:{min:{y:min+10.1},max:{y:max+10.1}}},
  {name:'bow',isEnabled:()=>true,bounds:{min:{y:5},max:{y:30}}}
 ]}});
 const r=Object.create(UnitRenderer.prototype),a=model(-.2,1.7),p=model(.05,1.8);
 const air={transportGroup:1,transportCarrierId:'a',transportMode:'AIR'};
 const offset=r.transportAttachmentOffset(p,a,air);
 assert.ok(Math.abs(offset-(-.2-1.8-.025))<1e-10);
 assert.equal(reads,2);assert.equal(r.transportAttachmentOffset(p,a,air),offset);assert.equal(reads,2);
 assert.ok(p.transportVisualAnchor.carrierBounds.source==='roster-bounds');
 const water={transportGroup:2,transportCarrierId:'a',transportMode:'WATER'};
 assert.ok(Math.abs(r.transportAttachmentOffset(p,a,water)-(1.7-.05+.025))<1e-10);
 assert.equal(reads,4);
});
