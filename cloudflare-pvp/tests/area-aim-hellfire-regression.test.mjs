import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-match-core.mjs';
import '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {createOfficialBattlefield} from '../src/pvp-battlefield.mjs';
import {createBattleAreaFieldEngine,createBattleAreaFieldState,activeFieldTiles} from '../../js/battle-area-field-engine.js';
import {tickRoundStatusEffects} from '../../js/battle-round-sequence.js';
import {BattleInputController} from '../../js/battle-input-controller.js';
import {DimensionalRiftVfx} from '../../js/dimensional-rift-vfx.js';
import {projectCanonicalAimOptions} from "../src/pvp-headless-aim-projection.mjs";
const skill=id=>SkillDatabase.get(id);
const fixture=fn=>{
 const world=createOfficialBattlefield({serverSeed:1234,mapSize:'SMALL'});
 const state={randomState:1,fieldState:createBattleAreaFieldState(),units:[]};
 return withCanonicalEngines(state,e=>{
  const spawn=(id,characterId,team,x,y)=>{const u=e.unitRuntime.create({id,characterId,team,x,y,map:world.map,cores:world.cores});state.units.push(u);return u};
  return fn({e,world,state,spawn,v:spawn('viola','viola','P',3,3),f:spawn('enemy','imperial_heavy_guard','E',3,4)});
 });
};
test('actual Hellfire combat applies status immediately and ticks exactly three future rounds with logs',()=>fixture(({e,world,state,v,f})=>{
 e.unitRuntime.changeResource(v,'soulStone',1);
 const log=[],hp=f.hp;
 const res=BattleResolution.resolve({map:world.map,units:state.units,initiator:v,target:f,skill:{...skill('viola_hellfire'),accuracy:100,forceHit:true},actions:[]},{consumeSkill:(u,s)=>e.unitRuntime.consumeSkill(u,s)});
 assert.ok(res.results.length);assert.ok(f.hp<hp);assert.equal(v.resources.soulStone.value,0);
 for(const entry of res.results)BattleResolution.logStatusResults(entry,msg=>log.push(msg));
 assert.equal(f.effects.find(x=>x.id==='HELLFIRE_BURN')?.remaining,3);
 assert.ok(log.some(s=>s.includes('附加 地獄火')));const after=f.hp;
 e.effect.exchangeWaterBurn(f,9999);assert.equal(f.hp,after);
 for(let i=1;i<=3;i++){
  tickRoundStatusEffects({units:state.units,effectEngine:e.effect,onDefeated:u=>{u.alive=false},pushLog:msg=>log.push(msg)});
  assert.equal(f.hp,after-i*12);assert.equal(f.effects.find(x=>x.id==='HELLFIRE_BURN')?.remaining,i===3?undefined:3-i);
 }
 assert.equal(log.filter(x=>x.includes('DOT 12 HP')).length,3);
 tickRoundStatusEffects({units:state.units,effectEngine:e.effect});assert.equal(f.hp,after-36);
}));
test('persistent firestorm projection uses actual stored cells and expires on final pulse',()=>fixture(({e,world,state,v,f})=>{
 let round=1;const field=()=>createBattleAreaFieldEngine({state:state.fieldState,map:()=>world.map,units:()=>state.units,round:()=>round,effect:()=>e.effect,pushLog(){},handleDefeated(u){u.alive=false},random:()=>.5});
 field().activatePersistentArea(v,{x:3,y:4},skill('viola_firestorm'));
 const view=()=>activeFieldTiles({map:world.map,units:state.units,fieldState:state.fieldState,round,viewerTeam:'P'});
 const stored=state.fieldState.persistentAreas[0];assert.deepEqual([...view().keys()].sort(),[...stored.cells].sort());assert.equal(view().get('3,4')[0].remaining,2);
 round++;field().tickSanctuaries('P');assert.equal(view().get('3,4')[0].remaining,1);
 round++;field().tickSanctuaries('P');assert.equal(view().size,0);
}));
test('healing song projection follows actual effect radius, visibility and interruption',()=>fixture(({e,world,state,spawn})=>{
 const o=spawn('song','ophi','P',4,3);const channel=skill('ophi_healing_song').channel;
 e.effect.apply({source:o,target:o,effect:{...channel,classification:'POSITIVE'}});
 const view=(viewerTeam,canSeeUnit=()=>false)=>activeFieldTiles({map:world.map,units:state.units,fieldState:state.fieldState,round:1,viewerTeam,canSeeUnit});
 assert.deepEqual([...view('P').keys()].sort(),TacticalEngine.aoeTiles(world.map,o,channel.radius).map(t=>`${t.x},${t.y}`).sort());
 assert.equal(view('E').size,0);
 e.effect.interruptChannel(o,'MOVE');assert.equal(view('P').size,0);
}));
test('shared area geometry matches existing actual fan, tsunami and circle calculations',()=>fixture(({world,v})=>{
 const center={x:3,y:6};const fan={fanShot:{length:3,width:3}},wave={tsunamiWave:{width:5},hydrologyFlood:{surfaceRise:1.25}};
 assert.deepEqual(TacticalEngine.areaImpactTiles(world.map,v,center,fan),TacticalEngine.fanTiles(world.map,v,center,fan.fanShot));
 assert.deepEqual(TacticalEngine.areaImpactTiles(world.map,v,center,wave),EnvironmentEngine.planTsunami(world.map,v,center,{width:5,surfaceRise:1.25}).cells);
 assert.deepEqual(TacticalEngine.areaImpactTiles(world.map,v,center,skill('viola_firestorm')),TacticalEngine.aoeTiles(world.map,center,2));
}));
test('aim drag only owns gestures started inside footprint, retains offset, outside pans, taps are read-only',()=>{
 const save={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent};
 const events=[];const node={addEventListener(){},removeEventListener(){},dispatchEvent(e){events.push(e.type)}};globalThis.window=node;globalThis.document=node;globalThis.CustomEvent=class{constructor(type){this.type=type}};
 const canvas={...node,style:{},getBoundingClientRect:()=>({left:10,top:20}),setPointerCapture(){},releasePointerCapture(){}};
 const picks=[];let pans=0,active=true,center={x:2,y:2};
 const ctl=new BattleInputController(canvas,{camera:{panByPixels(){pans++},getViewState:()=>({zoom:1}),setZoom(){},rotate(){}},picker:{pickCurrent:(x,y)=>({x:Math.round(x/10),y:Math.round(y/10)})},onTilePicked:(x,y,opts)=>{picks.push({x,y,opts});if(opts?.aimOnly)center={x,y}},getAreaAim:()=>active?{center,contains:(x,y)=>Math.abs(center.x-x)+Math.abs(center.y-y)<=1}:null});
 const ev=(x,y,id=1)=>({clientX:x,clientY:y,pointerId:id,pointerType:'touch',isPrimary:id===1,button:0,preventDefault(){}});
 try{
  // Finger begins on the left edge, not on the center. No HUD timer is armed.
  ctl.onPointerDown(ev(20,40));assert.equal(ctl.gesture.type,'AIM');assert.equal(ctl.holdTimer,null);
  ctl.onPointerMove(ev(50,70));ctl.onPointerMove(ev(50,70));ctl.onPointerUp(ev(50,70));
  assert.deepEqual(picks,[{x:5,y:5,opts:{aimOnly:true}}]);assert.equal(pans,0);
  // A new gesture outside the orange area pans; dragging across it must not steal ownership.
  ctl.onPointerDown(ev(20,30));assert.equal(ctl.gesture.type,'PAN');assert.notEqual(ctl.holdTimer,null);
  ctl.onPointerMove(ev(60,70));ctl.onPointerUp(ev(60,70));assert.equal(pans,1);assert.equal(picks.length,1);
  // Tap outside relocates (authority still validates); releasing on orange is not a cast.
  ctl.onPointerDown(ev(30,40));ctl.onPointerUp(ev(30,40));assert.deepEqual(picks.at(-1),{x:2,y:2,opts:{aimOnly:true}});
  ctl.onPointerDown(ev(30,40));ctl.onPointerUp(ev(30,40));assert.equal(picks.length,2);
  // A second finger is always a camera gesture; cancelling is safe.
  ctl.onPointerDown(ev(30,40));ctl.onPointerDown(ev(60,70,2));assert.equal(ctl.gesture.type,'MULTI_PENDING');
  ctl.onPointerMove(ev(90,90,2));ctl.onPointerUp(ev(90,90,2));ctl.onPointerUp(ev(30,40));assert.equal(picks.length,2);
  ctl.onPointerDown(ev(30,40));active=false;ctl.onPointerUp(ev(30,40));assert.equal(picks.length,2);
  ctl.onPointerDown(ev(30,40));assert.equal(ctl.gesture.type,'PAN');assert.notEqual(ctl.holdTimer,null);ctl.onPointerCancel(ev(30,40));assert.equal(ctl.pointers.size,0);
 }finally{ctl.dispose();Object.assign(globalThis,save);}
});
test('initial aim is deterministic, forward-nearest, read only, falls back to legal nonempty footprint',()=>{
 const actor={x:3,y:3,facing:'E',team:'P'},legal=[{x:3,y:2},{x:2,y:3},{x:5,y:3},{x:4,y:3},{x:4,y:4}];
 const old=JSON.stringify({actor,legal});assert.deepEqual(TacticalEngine.defaultAreaAim(actor,legal),{x:4,y:3});
 assert.deepEqual(TacticalEngine.defaultAreaAim(actor,legal,t=>t.x!==4),{x:5,y:3});
 assert.deepEqual(TacticalEngine.defaultAreaAim(actor,legal.slice(0,2)),{x:3,y:2});
 assert.equal(TacticalEngine.defaultAreaAim(actor,legal,()=>false),null);assert.equal(JSON.stringify({actor,legal}),old);
});
test('persistent hellfire meshes follow visible effect and dispose on cleanse, expiry or concealment',()=>{
 const original=globalThis.BABYLON;class Vec{set(x,y,z){Object.assign(this,{x,y,z})}}class Node{constructor(){this.position=new Vec();this.scaling=new Vec();this.rotation=new Vec();}dispose(){this.disposed=true;}}
 globalThis.BABYLON={Vector3:Vec,Color3:Vec,StandardMaterial:Node,TransformNode:Node,MeshBuilder:{CreateSphere:()=>new Node()},Engine:{ALPHA_ADD:1}};
 try{const vfx=new DimensionalRiftVfx({});const unit={id:'burned',x:2,y:2,alive:true,effects:[{id:'HELLFIRE_BURN',remaining:3}]};const snapshot={map:{id:'test'},round:1,units:[unit]};
 vfx.sync(snapshot);assert.equal(vfx.hellfireAuras.size,1);const root=vfx.hellfireAuras.get('burned').root;unit.x=4;vfx.sync(snapshot);assert.equal(vfx.hellfireAuras.get('burned').root,root);vfx.updateFrame(500);assert.ok(root.position.x>0);
 unit.effects=[];vfx.sync(snapshot);assert.equal(root.disposed,true);assert.equal(vfx.hellfireAuras.size,0);
 unit.effects=[{id:'HELLFIRE_BURN',remaining:1}];vfx.sync(snapshot);snapshot.units=[];vfx.sync(snapshot);assert.equal(vfx.hellfireAuras.size,0);
 }finally{globalThis.BABYLON=original;}
});

test('Worker aim projection sends firestorm footprint without spending a soul stone',()=>fixture(({e,world,state,v})=>{
 e.unitRuntime.changeResource(v,'soulStone',3);
 const game={...state,battlefield:world,environmentState:null,phase:'PLAYER_TACTICAL_PHASE',activeSeat:0};
 const option=projectCanonicalAimOptions(game,0,v,e).find(o=>o.skillId==='viola_firestorm');
 assert.ok(option?.actionableTiles.length);assert.ok(option.areaFootprints);
 const center=option.actionableTiles[0];
 assert.deepEqual(option.areaFootprints[`${center.x},${center.y}`],TacticalEngine.aoeTiles(world.map,center,2).map(t=>({x:t.x,y:t.y})));
 assert.equal(v.resources.soulStone.value,3);assert.equal(v.acted,false);
}));

test('center crosshair and legal blue tiles are separate existing highlights and clear when aim ends',async()=>{
 const {HighlightRenderer}=await import('../../js/highlight-renderer.js');
 const r=Object.create(HighlightRenderer.prototype);r.terrain={};r.environment={publishedCoverGeometry:()=>[]};r.dynamic=new Map();r.fields=new Map();r.areas=new Map();r.materials={aimPreview:{},aimLegal:{},aimCenter:{}};
 r.indicatorGeometry=()=>({positions:[0,1,0,1,1,0,0,1,1],indices:[0,1,2]});r.syncMesh=(prev,name,parts,material,order)=>({name,parts,order,dispose(){this.disposed=true}});
 const tiles=[{x:1,y:1,aimPreview:true,aimCenter:true,aimLegal:true},{x:2,y:1,aimLegal:true,attackable:true}];r.sync({map:{tiles}});
 assert.ok(r.dynamic.has('aimPreview'));assert.ok(r.dynamic.has('aimLegal'));const center=r.dynamic.get('aimCenter');assert.ok(center);assert.equal(center.parts.length,2);assert.ok(center.order>r.dynamic.get('aimPreview').order);assert.equal(center.renderingGroupId,1);
 r.sync({map:{tiles:[{x:1,y:1},{x:2,y:1}]}});assert.equal(r.dynamic.size,0);assert.equal(center.disposed,true);
});

test('moving aim never rebuilds blue range, deployment or persistent field meshes; surface geometry memoizes revisits',async()=>{
 const {HighlightRenderer}=await import('../../js/highlight-renderer.js');
 const r=Object.create(HighlightRenderer.prototype);r.terrain={surfaceResolver:{renderedSurfaceGeometryRevision:1}};r.environment={publishedCoverGeometry:()=>[],publishedCoverRevision:1};r.dynamic=new Map();r.fields=new Map();r.areas=new Map();r.materials={aimPreview:{},aimLegal:{},aimCenter:{},PLAYER:{},damage:{}};
 let geometryCalls=0;const updates=[];r.indicatorGeometry=()=>{geometryCalls++;return{positions:[0,1,0,1,1,0,0,1,1],indices:[0,1,2]}};
 r.syncMesh=(prev,name,parts,material,order)=>{updates.push(name);return Object.assign(prev||{dispose(){this.disposed=true}},{name,parts,order});};
 const view=x=>({map:{id:'map',tiles:[{x:0,y:0,deploymentAreaOwner:'PLAYER',activeFields:[{kind:'damage'}]},{x:1,y:0,aimLegal:true,aimPreview:x===1,aimCenter:x===1},{x:2,y:0,aimLegal:true,aimPreview:x===2,aimCenter:x===2}]}});
 r.sync(view(1));const blue=r.dynamic.get('aimLegal'),deploy=r.areas.get('PLAYER'),field=r.fields.get('damage');updates.length=0;
 r.syncAim(view(2));const afterFirstMove=geometryCalls;r.syncAim(view(1));r.syncAim(view(2));
 assert.deepEqual(new Set(updates),new Set(['hl-aimPreview','hl-aimCenter']));assert.equal(geometryCalls,afterFirstMove);
 assert.equal(r.dynamic.get('aimLegal'),blue);assert.equal(r.areas.get('PLAYER'),deploy);assert.equal(r.fields.get('damage'),field);
 r.environment.publishedCoverRevision++;r.sync(view(2));assert.ok(geometryCalls>afterFirstMove);
 r.sync({map:{id:'map',tiles:[]}});assert.equal(r.dynamic.size,0);assert.equal(r.fields.size,0);assert.equal(r.areas.size,0);
});

test('render frame consumes only the newest aim and never republishes world or HUD',async()=>{
 const {BabylonRenderer}=await import('../../js/babylon-renderer.js');
 const frames=[],r=Object.create(BabylonRenderer.prototype);r.highlights={syncAim:view=>frames.push(view)};
 const tile={x:0,y:0,activeFields:[{kind:'heal'}]},units=[{id:'u'}];
 const state={revision:4,map:{id:'map',tiles:[tile,{x:1,y:0,aimCenter:true,aimPreview:true,aimLegal:true},{x:2,y:0,aimLegal:true},{x:3,y:0,aimLegal:true}]},presentation:{areaAimActive:true,aimCenter:{x:1,y:0}},units};r.lastState=state;
 for(const x of [2,1,3])assert.equal(r.queueAreaAim({mapId:'map',revision:4,center:{x,y:0},cells:[{x,y:0}]}),true);
 assert.equal(frames.length,0);assert.equal(r.flushAreaAim(),true);assert.equal(frames.length,1);assert.equal(r.lastState.presentation.aimCenter.x,3);
 assert.equal(r.lastState.units,units);assert.equal(r.lastState.map.tiles[0],tile);assert.equal(r.lastState.map.tiles[1].aimPreview,false);assert.equal(r.lastState.map.tiles[1].aimLegal,true);assert.equal(r.flushAreaAim(),false);
 assert.equal(r.queueAreaAim({mapId:'map',revision:4,center:{x:2,y:0},cells:[{x:2,y:0}]}),true);r.lastState={...state,revision:5};assert.equal(r.flushAreaAim(),false);assert.equal(frames.length,1);
});

test('pointer burst defers ray picking until render frame and releases the actual final coordinate',()=>{
 const save={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent};const node={addEventListener(){},removeEventListener(){},dispatchEvent(){}};globalThis.window=node;globalThis.document=node;globalThis.CustomEvent=class{};
 const canvas={...node,style:{},getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){},releasePointerCapture(){}};
 let raycasts=0;const picks=[],ctl=new BattleInputController(canvas,{camera:{getViewState:()=>({zoom:1})},picker:{pickCurrent:(x,y)=>{raycasts++;return{x:Math.round(x/10),y:Math.round(y/10)}}},onTilePicked:(x,y)=>picks.push([x,y]),getAreaAim:()=>({center:{x:2,y:2},contains:()=>true})});
 const ev=(x,y)=>({clientX:x,clientY:y,pointerId:1,pointerType:'touch',isPrimary:true,button:0,preventDefault(){}});
 try{ctl.onPointerDown(ev(20,20));for(let x=40;x<=70;x++)ctl.onPointerMove(ev(x,20));assert.equal(raycasts,1);assert.equal(picks.length,0);
 ctl.flushAimDrag();assert.equal(raycasts,2);assert.deepEqual(picks,[[7,2]]);ctl.onPointerMove(ev(80,20));ctl.onPointerUp(ev(90,20));assert.equal(raycasts,3);assert.deepEqual(picks,[[7,2],[9,2]]);assert.equal(ctl.flushAimDrag(),false);
 }finally{ctl.dispose();Object.assign(globalThis,save);}
});

// Native browser trace: canvas top=-49, clientY=612.228; Babylon's cached pointer
// changed from 661.228 to 612.228 on release, selecting another tile. Always
// query the existing GridPicker with the actual canvas-local CSS event point.
test('ordinary mouse/touch taps select canvas-local CSS coordinates at negative, zero and positive offsets',()=>{
 const save={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent};
 const node={addEventListener(){},removeEventListener(){},dispatchEvent(){}};globalThis.window=node;globalThis.document=node;globalThis.CustomEvent=class{constructor(type,opts){this.type=type;this.detail=opts?.detail}};
 let rect={left:0,top:0,width:1280,height:900};const calls=[],picks=[];let pan=0;
 const canvas={...node,style:{},getBoundingClientRect:()=>rect,setPointerCapture(){},releasePointerCapture(){}};
 const ctl=new BattleInputController(canvas,{camera:{panByPixels(){pan++},getViewState:()=>({zoom:1}),setZoom(){},rotate(){}},picker:{pickCurrent:(x,y)=>{calls.push([x,y]);return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null}},onTilePicked:(x,y,o)=>picks.push({x,y,o})});
 const e=(x,y,kind,id)=>({clientX:x,clientY:y,pointerId:id,pointerType:kind,isPrimary:true,button:0,preventDefault(){}});
 try{
  for(const [i,[left,top,width,height]] of [[0,-49,1280,900],[0,0,1280,900],[48,72,844,390],[-35,19,390,844]].entries()){
   rect={left,top,width,height};
   for(const [n,kind] of ['mouse','touch','pen'].entries()){
    const ev=e(left+302,top+110,kind,10+i*3+n);ctl.onPointerDown(ev);ctl.onPointerUp(ev);
    assert.deepEqual(calls.at(-1),[302,110]);assert.deepEqual(picks.at(-1),{x:302,y:110,o:undefined});
   }
  }
  // The point is calculated from current viewport bounds; scrolling/resizing
  // between down/up is not a reason to reuse obsolete scene coordinates.
  const ev=e(100,100,'mouse',33);rect={left:0,top:20};ctl.onPointerDown(ev);rect={left:40,top:-49};ctl.onPointerUp(ev);assert.deepEqual(calls.at(-1),[60,149]);
  const before=picks.length;ctl.onPointerDown(e(100,100,'mouse',40));ctl.onPointerMove(e(130,140,'mouse',40));ctl.onPointerUp(e(130,140,'mouse',40));assert.equal(picks.length,before);assert.equal(pan,1);
  ctl.onPointerDown(e(100,100,'touch',41));ctl.onPointerCancel(e(100,100,'touch',41));ctl.onPointerUp(e(100,100,'touch',41));assert.equal(picks.length,before);
  assert.equal(ctl.pointers.size,0);assert.equal(ctl.holdTimer,null);assert.equal(picks.length,13);
 }finally{ctl.dispose();Object.assign(globalThis,save)}
});

test('read-only long press uses stored canvas-local client point and never commits a tactical action',async()=>{
 const save={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent};
 const events=[];const node={addEventListener(){},removeEventListener(){},dispatchEvent(e){events.push([e.type,e.detail])}};globalThis.window=node;globalThis.document=node;globalThis.CustomEvent=class{constructor(type,opts){this.type=type;this.detail=opts?.detail}};
 const calls=[],commits=[];const canvas={...node,style:{},getBoundingClientRect:()=>({left:30,top:-49}),setPointerCapture(){},releasePointerCapture(){}};
 const ctl=new BattleInputController(canvas,{camera:{},picker:{pickCurrent:(x,y)=>{calls.push([x,y]);return {x:3,y:7}}},onTilePicked:(...args)=>commits.push(args)});
 try{const e={clientX:120,clientY:230,pointerId:1,pointerType:'touch',isPrimary:true,button:0,preventDefault(){}};ctl.onPointerDown(e);await new Promise(resolve=>setTimeout(resolve,460));assert.deepEqual(calls,[[90,279]]);assert.deepEqual(events.at(-1),['cardtactics:battle-inspect-hold',{x:3,y:7}]);ctl.onPointerUp(e);assert.equal(commits.length,0);assert.equal(ctl.pointers.size,0)}finally{ctl.dispose();Object.assign(globalThis,save)}
});
