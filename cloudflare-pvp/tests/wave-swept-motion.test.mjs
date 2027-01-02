import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {createOfficialBattlefield} from '../src/pvp-battlefield.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {HydrologyEngine} from '../../js/hydrology-engine.js';
import '../../js/battle-environment-controller.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
const skill=SkillDatabase.get('sea_cataclysm_tsunami');
const deck=Array(20).fill('sea_tide_mage_card');
function setup(count=5,{xl=false}={}){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 if(xl)g.battlefield.map=createOfficialBattlefield({serverSeed:1234,mapSize:'XLARGE'}).map;
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(id,team,x,y,characterId='sea_tide_mage',facing='E')=>{
  const u=UnitRuntimeEngine.create({id,team,characterId,x,y,map});
  Object.assign(u,{z:0,facing,acted:false,waited:false,moved:false});g.units.push(u);return u;
 };
 const mages=Array.from({length:count},(_,i)=>make('m'+i,'P',3,i+1));
 return {g,map,mages,make};
}
import {pvpAuthoritativeMatchCore as core} from '../src/pvp-authoritative-match-core.mjs';
import {writeFileSync} from 'node:fs';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {WaterRenderer} from '../../js/water-renderer.js';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {GROUND_GAIT,MODEL_ROUTES,isWaveSweep} from '../../js/roster-battle-routes.js';
import {TILE_SIZE,ELEVATION_HEIGHT} from '../../js/coordinate-system.js';
test('real natural cardinal wave preserves identical committed damage and displacement while linking its own actor receipt',async()=>{
 const {g,map,make}=setup(0);
 for(const t of map.tiles)if(t.x>=2&&t.x<=map.width-3&&t.y>=2&&t.y<=map.height-3)Object.assign(t,{terrain:'WATER',waterDepth:1,waterSurfaceZ:1,elevation:0});else t.elevation=2;
 make('one','P',1,4);make('two','E',map.width-2,4);
 let revision=5;
 function act(type,extra={}){core.reduce(g,{type,...extra},{seat:g.activeSeat,revision:revision++})}
 act('END_TACTICAL_PHASE');
 g.cards[1].zones.hand.push('typhoon_card');g.cards[1].crystals=10;
 act('PLAY_INSTANT_CARD',{cardId:'typhoon_card'});
 if(g.phase==='ENEMY_CARD_PHASE')act('END_CARD_PHASE');act('END_TACTICAL_PHASE');
 const waves=g.lastPresentation.events.filter(e=>e.type==='ROGUE_WAVE');

 assert.ok(waves.length);
 // Use a deployed real Imperial swordsman, not a render placeholder. Its test
 // initial location is controlled exactly as the existing committed-movement
 // acceptance fixture; nothing writes its position after the wave begins.
 const deploy=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area.find(p=>!g.units.some(u=>u.x===p.x&&u.y===p.y));
 assert.ok(deploy);g.cards[0].zones.hand.push('imperial_swordsman_card');g.cards[0].crystals=10;
 core.reduce(g,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:deploy.x,y:deploy.y},{seat:0,revision:revision++});
 const actor=g.units.find(u=>u.character.id==='imperial_swordsman');assert.ok(actor,'real card deployed');const id=actor.id;
 // Controlled fixture initial position inside the independently reproduced
 // next receiving-bank band, legal water depth for a ground wading actor.
 const env=g.environmentState;EnvironmentEngine.setWind(env,{direction:'S',strength:5.8});let continuation=[],selected=null,prior=null;
 // Advance the real canonical wind front under its real cardinal direction,
 // then restore the exact pre-contact frontier for the next real turn.
 for(let i=0;i<20;i++){
  const old=structuredClone(env.climate?.waveFronts||{}),events=EnvironmentEngine.windDrivenWaterEvents(map,env,[]);continuation.push(...events);
  for(const e of events){const contact=e.cells.find(c=>c.y===11&&Number(TacticalEngine.tile(map,c.x,c.y+1)?.waterDepth||0)<.05);const hit=contact&&e.cells.find(c=>c.x===contact.x&&c.y===10);if(hit){selected={e,hit,contact};prior=old;break;}}
  if(selected)break;
 }
 assert.ok(selected,'real cardinal wave contains both near shore and upstream water');env.climate.waveFronts=prior;const pos=selected.hit,start=TacticalEngine.tile(map,pos.x,pos.y);assert.ok(start&&HydrologyEngine.isWater(start));Object.assign(actor,{x:pos.x,y:pos.y,z:start.elevation,facing:'S'});
 if(g.phase==='PLAYER_CARD_PHASE')act('END_CARD_PHASE');if(g.phase==='PLAYER_TACTICAL_PHASE')act('END_TACTICAL_PHASE');if(g.phase==='ENEMY_CARD_PHASE')act('END_CARD_PHASE');
 assert.equal(g.phase,'ENEMY_TACTICAL_PHASE');
 const unit0=g.units.find(u=>u.id===id),before={x:unit0.x,y:unit0.y,z:unit0.z,hp:unit0.hp},beforeSnapshot=projectCanonicalRendererSnapshot(g,0,revision);
 act('END_TACTICAL_PHASE');const unit1=g.units.find(u=>u.id===id),after={x:unit1.x,y:unit1.y,z:unit1.z,hp:unit1.hp,alive:unit1.alive};
 const events=g.lastPresentation.events,afterSnapshot=projectCanonicalRendererSnapshot(g,0,revision),hits=events.filter(e=>e.type==='ROGUE_WAVE'&&e.cells.some(c=>c.x===before.x&&c.y===before.y));
 const actorEvents=events.filter(e=>e.unitId===id||e.targetId===id||e.actorId===id);

 assert.ok(hits.length,'real canonical natural wave touches initial actor cell');assert.ok(after.x!==before.x||after.y!==before.y,'real actor is displaced by canonical wave');
 const walk=actorEvents.find(e=>e.kind==='FORCED_MOVE'),hurt=actorEvents.find(e=>e.state==='HURT');
 assert.deepEqual([before.x,before.y,before.hp],[8,10,240]);
 assert.deepEqual([after.x,after.y,after.hp],[8,11,171]);
 assert.equal(walk.duration,360);assert.equal(hurt,undefined,"wave roll is the entire reaction");assert.equal(actorEvents.filter(e=>e.kind==="FORCED_MOVE").length,1);
 assert.equal(walk.waveSweep,true);assert.equal(walk.waveSequence,hits[0].sequence);assert.equal(isWaveSweep(walk),true);
 assert.deepEqual(walk.path.map(p=>[p.x,p.y]),[[8,10],[8,11]]);
 const visible=afterSnapshot.presentation.battleEvents.find(e=>e.sequence===walk.sequence);
 assert.equal(visible.waveSequence,hits[0].sequence);assert.equal(visible.waveContactSequence,hits[0].sequence);
 assert.ok(afterSnapshot.presentation.battleEvents.some(e=>e.type==='ROGUE_WAVE'&&e.sequence===walk.waveSequence));
 // Same receipt without its publicly available front falls back immediately.
 const priorEvents=g.lastPresentation.events;g.lastPresentation.events=priorEvents.filter(e=>e.type!=='ROGUE_WAVE');
 const noFront=projectCanonicalRendererSnapshot(g,0,revision).presentation.battleEvents.find(e=>e.sequence===walk.sequence);
 assert.equal(noFront.waveSweep,true);assert.ok(!('waveSequence' in noFront));assert.ok(!('waveContactSequence' in noFront));g.lastPresentation.events=priorEvents;
 if(process.env.CT2_WAVE_FIXTURE_OUT)writeFileSync(process.env.CT2_WAVE_FIXTURE_OUT,JSON.stringify({seed:1234,deploy,controlledStart:pos,selected,id,before,after,beforeSnapshot,afterSnapshot,events,hits,actorEvents,continuation}));
});


const event={type:'UNIT_ANIMATION',sequence:2,unitId:'u',state:'WALK',kind:'FORCED_MOVE',waveSweep:true,waveSequence:1,waveOriginMode:'WADING',duration:360,facing:'S',path:[{x:8,y:10,z:0},{x:8,y:11,z:0}]};
const vector=()=>({x:0,y:0,z:0,copyFrom(p){this.x=p.x;this.y=p.y;this.z=p.z;}});
test('real front clock gates only linked forced receipt, missing/retired front and timeout fail open',()=>{
 const water=Object.create(WaterRenderer.prototype);
 water.rogueWaves=[{token:'1',tsunami:false,fullMap:false,cellKeys:new Set(['8,10','8,11']),liquidCellKeys:new Set(['8,10','8,11']),surfaceIds:new Set(['pool']),dx:0,dz:1,
  startAlong:8*TILE_SIZE,endAlong:12*TILE_SIZE,duration:2,startedAt:0}];water.waveTime=0;
 assert.equal(water.waveContactReady(1,event.path[0]),false);assert.equal(water.waveContactReady(999,event.path[0]),true);
 const r=Object.create(UnitRenderer.prototype);r.activeAnimations=new Map();r.animationQueues=new Map([['u',[{...event}]]]);
 r.waveContactReady=(seq,p)=>water.waveContactReady(seq,p);
 assert.equal(r.startNext('u',0),null);assert.equal(r.startNext('u',100),null);
 water.waveTime=1;const active=r.startNext('u',1000);assert.equal(active.event.sequence,2);assert.equal(active.duration,360);
 r.activeAnimations.clear();r.animationQueues.set('u',[{...event}]);water.waveTime=0;
 assert.equal(r.startNext('u',0),null);assert.equal(r.startNext('u',2999),null);
 assert.ok(r.startNext('u',3000));
 r.activeAnimations.clear();r.animationQueues.set('u',[{...event,waveSweep:false}]);assert.ok(r.startNext('u',0));
 r.activeAnimations.clear();r.animationQueues.set('u',[{...event,waveSequence:undefined}]);assert.ok(r.startNext('u',0));
});
test('swept actor uses real path, original facing and single passive roll, not cyclic walking or swim',()=>{
 const r=Object.create(UnitRenderer.prototype);r.positionFor=(_,p)=>({x:p.x*TILE_SIZE,y:p.z*ELEVATION_HEIGHT,z:p.y*TILE_SIZE});
 r.markerPositionFor=(p,e)=>r.positionFor(e,p);let facing;r.applyFacing=(_e,_u,_d,f)=>{facing=f};
 r.recordCapsuleWaterPose=()=>{throw Error('must not perform normal swim gait')};
 const parts=()=>({rotation:vector()});
 const e=()=>({kind:'FIGURE',root:{position:vector(),rotation:vector()},facingMarker:{root:{position:vector()}},
  figureParts:{leftArm:parts(),rightArm:parts(),leftLeg:parts(),rightLeg:parts(),head:parts(),body:parts()},rosterPilot:{waterPose:{}}});
 const unit={id:'u',facing:'S',verticalMode:'SWIMMING'};
 const origin=e();r.applyWalk(origin,unit,event,0);assert.equal(origin.root.position.z,10*TILE_SIZE);
 const mid=e();r.applyWalk(mid,unit,event,.5);
 assert.equal(mid.root.position.z,10.5*TILE_SIZE);assert.equal(facing,'S');
 assert.ok(Math.abs(mid.root.rotation.x)>1&&Math.abs(mid.root.rotation.x)<Math.PI/2);
 assert.equal(mid.rosterPilot.waterPose.mode,'WAVE_SWEEP');
 assert.ok(Math.abs(mid.figureParts.leftArm.rotation.z)>.6);
 assert.ok(mid.figureParts.leftLeg.rotation.x>0&&mid.figureParts.rightLeg.rotation.x<0);
 const end=e();r.applyWalk(end,unit,event,1);
 assert.equal(end.root.position.z,11*TILE_SIZE);assert.ok(Math.abs(end.root.rotation.x)<1e-8);
 assert.equal(end.facingMarker.root.position.z,11*TILE_SIZE);
 const side=e();r.applyWalk(side,{...unit,facing:'E'},{...event,facing:'E'},.5);
 assert.equal(facing,'E');assert.ok(Math.abs(side.root.rotation.z)>1);assert.ok(Math.abs(side.root.rotation.x)<1e-8);
 const regular=e();r.applyWalk(regular,unit,{...event,waveSweep:false},.5);assert.ok(Math.abs(regular.root.rotation.x)>.25&&Math.abs(regular.root.rotation.x)<.6);assert.ok(regular.rosterPilot.forcePose);
 assert.notEqual(regular.rosterPilot.waterPose.mode,'WAVE_SWEEP');
});
test('modern loaded actor samples the existing ground ready frame rather than walk even after water landing',()=>{
 const unit={id:'u',characterId:'imperial_swordsman',verticalMode:'SWIMMING'},source=[{isVisible:true,visibility:1}];
 const makeClip=()=>({from:0,to:100,frame:null,start(){},pause(){},stop(){},goToFrame(x){this.frame=x}});
 const vec=()=>({...vector(),set(x,y,z){Object.assign(this,{x,y,z})},setAll(v){this.x=this.y=this.z=v}});
 const gait=GROUND_GAIT.imperial_swordsman,spec=MODEL_ROUTES.imperial_swordsman,slot={position:vec(),rotation:vec(),scaling:vec(),setEnabled(){}};
 const k={status:'loaded',gait,spec,slot,show:false,groups:new Map([[gait.ready,makeClip()],[gait.walk,makeClip()]]),geometry:[{}],source,ground:0,scale:1};
 const e={rosterPilot:k,root:{position:vec(),rotation:vec(),scaling:vec()},facingMarker:{root:{position:vec()}},kind:'FIGURE',height:1.7,baseScale:1};
 const pilot=Object.create(RosterRenderPilot.prototype);pilot.finishDeployRead=()=>{};pilot.bowReleaseRoute=()=>null;
 pilot.tick(e,unit,'WALK',.5,event,{event,startedAt:0,duration:360},180);
 assert.equal(k.clipName,gait.ready);assert.equal(k.lastPhase,0);assert.equal(k.show,true);
 assert.equal(source[0].isVisible,false);
});

test('visible wave body follows actual rendered triangle height, while true submerged and dry actors are never raised',()=>{
 const water=Object.create(WaterRenderer.prototype);
 const key='8,10',eid='liquid',x=8*TILE_SIZE,z=10*TILE_SIZE;
 const entry={positions:new Float32Array([x-1,1.10,z-1,x+1,1.30,z-1,x,1.50,z+1]),
  mesh:{metadata:{tileIndexRanges:new Map([[key,{startIndex:0,indexCount:3}]])},getIndices:()=>[0,1,2]}};
 water.rogueWaves=[{token:'1',surfaceIds:new Set([eid]),liquidCellKeys:new Set([key])}];
 water.surfaceAnimations=new Map([[eid,entry]]);
 assert.ok(Math.abs(water.waveSurfaceY(1,{x:8,y:10})-1.35)<1e-6);
 assert.equal(water.waveSurfaceY(1,{x:8,y:13}),null);assert.equal(water.waveSurfaceY(99,{x:8,y:10}),null);
 const r=Object.create(UnitRenderer.prototype);
 r.positionFor=(_,p)=>({x:p.x*TILE_SIZE,y:p.z*ELEVATION_HEIGHT,z:p.y*TILE_SIZE});
 r.markerPositionFor=(p,e)=>r.positionFor(e,p);r.applyFacing=()=>{};
 r.waveSurfaceY=()=>1.35;
 const make=()=>({kind:'FIGURE',height:1.6,baseScale:1,root:{position:vector(),rotation:vector()},facingMarker:{root:{position:vector()}},rosterPilot:{waterPose:{}}});
 const actor={id:'u',facing:'S',verticalMode:'WADING'};
 const a=make();r.applyWalk(a,actor,event,.5);
 const top=a.root.position.y+1.6*Math.cos(a.root.rotation.x);
 assert.ok(a.root.position.y>0&&a.root.position.y<1.35,'body root must remain below physical water, not levitate');
 assert.ok(top>1.35,'upper body remains visible above real wave');
 assert.equal(a.facingMarker.root.position.y,0,'actual terrain/ground marker unchanged');
 assert.equal(a.root.position.z,10.5*TILE_SIZE);
 const deep=make();r.applyWalk(deep,{...actor,verticalMode:'SINKING'},event,.5);assert.equal(deep.root.position.y,0);
 r.waveSurfaceY=()=>null;
 const dry=make();r.applyWalk(dry,actor,event,.5);assert.equal(dry.root.position.y,0);
 const end=make();r.applyWalk(end,actor,event,1);assert.ok(Math.abs(end.root.position.y)<1e-8);
});

test('same active receipt caches existing geometry bounds once, no lift after crossing the real shoreline or for initially submerged actor',()=>{
 const r=Object.create(UnitRenderer.prototype),unit={id:'u',facing:'S',verticalMode:'WADING'};
 r.positionFor=(_,p)=>({x:p.x*TILE_SIZE,y:p.z*ELEVATION_HEIGHT,z:p.y*TILE_SIZE});
 r.markerPositionFor=(p,e)=>r.positionFor(e,p);r.applyFacing=()=>{};
 let reads=0;r.transportBodyEnvelope=()=>{reads++;return{min:0,max:1.6,source:'roster-bounds'}};
 r.waveSurfaceY=(_,p)=>p.y<=10.6?1.3:null;
 const e={kind:'FIGURE',height:1.6,baseScale:1,root:{position:vector(),rotation:vector()},facingMarker:{root:{position:vector()}},rosterPilot:{waterPose:{}}};
 for(const p of [.1,.25,.5]){
  e.root.rotation=vector();r.applyWalk(e,unit,event,p);
  assert.ok(e.root.position.y>=0&&e.root.position.y<1.3);assert.equal(e.facingMarker.root.position.y,0);
 }
 assert.equal(reads,1,'one bounds measurement, not one per frame');
 e.root.rotation=vector();r.applyWalk(e,unit,event,.8);assert.equal(e.root.position.y,0,'dry boundary does not leave a floating body');
 e.root.rotation=vector();r.applyWalk(e,unit,{...event,waveOriginMode:'DIVING'},.5);assert.equal(e.root.position.y,0);
 e.root.rotation=vector();r.applyWalk(e,unit,event,1);assert.equal(e.root.position.y,0);
 assert.equal(reads,1);
});
