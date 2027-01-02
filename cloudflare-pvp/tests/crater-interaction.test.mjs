import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {homeQuarterTurnForState} from '../../js/battle-camera.js';
import {GridPicker} from '../../js/grid-picker.js';
import {VOLCANO} from '../../js/map-database.js';

const deck=Array(20).fill('imperial_swordsman_card');
function match(scenario){
 let game=createOpeningGame({decks:[deck,deck],serverSeed:42,scenario});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 return game;
}

test('Classic PvP and Core-less PvPvE share the original near-right opening for each seat',()=>{
 for(const scenario of [null,{mode:'PVPVE',mapSize:'LARGE'}]){
  const game=match(scenario);
  const a=projectCanonicalRendererSnapshot(game,0),b=projectCanonicalRendererSnapshot(game,1);
  assert.equal(a.presentation.viewerOwner,'PLAYER');
  assert.equal(b.presentation.viewerOwner,'ENEMY');
  assert.equal(homeQuarterTurnForState(a),2,'the original Classic opening camera');
  assert.equal(homeQuarterTurnForState(b),0,'the opposite seat is exactly half a turn away');
  // Core removal, procedural relief and captured outposts must not enter
  // the camera-facing calculation. Restore-home uses the same stored view.
  a.cores=[];a.presentation.deploymentPoints.reverse();
  for(const point of a.presentation.deploymentPoints)if(point.capturable)point.owner='PLAYER';
  assert.equal(homeQuarterTurnForState(a),2);
 }
 assert.equal(homeQuarterTurnForState({map:{width:8,height:6}}),2,'scripted campaign keeps its default');
});

test('shared picking prefers the touched molten triangle without overriding closer units',()=>{
 const molten={metadata:{faceCells:[{x:3,y:4},null]}};
 const ground={metadata:{kind:'tile-hit',x:2,y:4}};
 const unit={metadata:{kind:'unit-hit',x:5,y:3}};
 let hits=[{pickedMesh:ground,distance:20},{pickedMesh:molten,distance:11,faceId:0}];
 const scene={pick:(_x,_y,filter)=>{const h=hits.find(h=>filter(h.pickedMesh));return h?{hit:true,...h}:{hit:false};}};
 const picker=new GridPicker(scene,null,{getMoltenMesh:()=>molten});
 assert.deepEqual(picker.pickCurrent(30,40),{x:3,y:4});
 hits[0]={pickedMesh:unit,distance:6};
 assert.deepEqual(picker.pickCurrent(30,40),{x:5,y:3});
 hits[0]={pickedMesh:ground,distance:7};
 assert.deepEqual(picker.pickCurrent(30,40),{x:2,y:4});
 hits[0].distance=20;
 hits[1].faceId=1; // Falling spray has no selectable ground cell.
 assert.deepEqual(picker.pickCurrent(30,40),{x:2,y:4});
});

test('a grounded flyer can take off from deep molten rock only if its actual flight ceiling clears it',()=>{
 const {map}=match({mode:'PVPVE',mapSize:'LARGE'}).battlefield;
 const center=TacticalEngine.tile(map,11,7);
 center.lavaDepth=VOLCANO.geology.openingBasinDepth;
 const spawn=(characterId)=>UnitRuntimeEngine.create({id:characterId,characterId,team:'P',x:11,y:7,map});
 const angel=spawn('angel_archer_hero');
 angel.verticalState={mode:'GROUND',requestedMode:'GROUND'};
 const initial=VerticalMobilityEngine.flightAltitudeRange(angel);
 assert.equal(VerticalMobilityEngine.setMode(angel,center,'FLYING',{altitude:initial.step}).reason,'DEEP_LAVA');
 const takeoff=VerticalMobilityEngine.adjustFlightAltitude(angel,center,1);
 assert.ok(takeoff.ok);assert.ok(takeoff.state.physicalZ>center.elevation+center.lavaDepth);
 assert.equal(VerticalMobilityEngine.setMode(angel,center,'GROUND').reason,'DEEP_LAVA');
 const vampire=spawn('seraphina');
 assert.equal(VerticalMobilityEngine.adjustFlightAltitude(vampire,center,1).reason,'MODE_NOT_AVAILABLE');
 center.lavaDepth=initial.max+1;
 angel.verticalState={mode:'GROUND',requestedMode:'GROUND'};
 assert.equal(VerticalMobilityEngine.adjustFlightAltitude(angel,center,1).reason,'DEEP_LAVA');
});

test('a crater-floor pawn publishes a selection anchor only to its own team',()=>{
 const game=match({mode:'PVPVE',mapSize:'LARGE'}),{map}=game.battlefield;
 const boss=game.units.find(u=>u.character.id==='ancient_red_dragon');
 const {x,y}=map.volcano.lake.find(t=>!TacticalEngine.occupiesCell(boss,t.x,t.y));
 const tile=TacticalEngine.tile(map,x,y);
 const spawn=(id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map});
 const trapped=spawn('trapped-pawn','P','seraphina',x,y);
 const enemy=spawn('watcher','E','imperial_swordsman',x,y);
 game.units=[boss,trapped,enemy];
 const own=projectCanonicalRendererSnapshot(game,0).units.find(u=>u.id===trapped.id);
 assert.ok(own.craterPickZ>=tile.elevation+tile.lavaDepth);
 const other=projectCanonicalRendererSnapshot(game,1).units.find(u=>u.id===trapped.id);
 assert.ok(other,'the opposing adjacent observer can actually see the pawn');
 assert.equal(other.craterPickZ,undefined);
 tile.lavaDepth=0; // A cooled crater is still physically below the rim.
 assert.equal(projectCanonicalRendererSnapshot(game,0).units.find(u=>u.id===trapped.id).craterPickZ,tile.elevation);
});

test('the real volcanic rim exposes a non-interactive winged contour after stepping into ash, not a target ID',()=>{
 const game=match({mode:'PVPVE',mapSize:'LARGE'}),{map}=game.battlefield,env=game.environmentState;
 const boss=game.units.find(u=>u.character.id==='ancient_red_dragon');
 const x=boss.x-2,y=boss.y;
 const actor=UnitRuntimeEngine.create({id:'scout-crater',team:'P',characterId:'seraphina',x,y,map});
 game.units=[actor,boss];
 const world={map,units:game.units,stage:{mode:'VERSUS'},environmentState:env};
 const find=()=>projectCanonicalRendererSnapshot(game,0);
 assert.ok(find().units.some(u=>u.id===boss.id));
 const ash=point=>env.effects.set(point.x+','+point.y,[{type:'SMOKE',intensity:1,source:'VOLCANIC_ASH',remaining:2}]);
 ash(actor);for(const cell of TacticalEngine.occupiedCells(boss))ash(cell);
 const hidden=find(), outline=hidden.presentation.opticalSilhouettes?.find(o=>o.contour==='WINGED_BOSS');
 assert.ok(outline);assert.equal(hidden.units.some(u=>u.id===boss.id),false);
 assert.equal(outline.id,undefined);assert.equal(outline.hp,undefined);
 assert.equal(TacticalEngine.teamCanSee(map,world.units,'P',boss,env,world),false);
 const band=map.tiles.filter(t=>t.x===x+1);
 for(const t of band){t.terrain='WALL';t.elevation=100;}
 assert.equal(find().presentation.opticalSilhouettes,undefined,'opaque rock still blocks the visual cue');
});

test('online click through the existing selection path uses the explicit friendly pawn ID without sending an action',async()=>{
 const {PvpTacticalUI}=await import('../../js/pvp-tactical-ui.js');
 let submitted=0;
 const ui=new PvpTacticalUI({root:{id:'skillBar',appendChild(){}},canvas:{},seat:0,
   sendCommand:()=>{submitted++;},createBridge(){},ensureBabylon(){},isConnected:()=>true});
 const neutral={id:'dragon',x:6,y:5,team:'N'},ally={id:'trapped',x:6,y:5,team:'P'};
 ui.match={revision:1,view:{phase:'PLAYER_TACTICAL_PHASE',activeSeat:0,units:[neutral,ally]}};
 ui.update=()=>{};ui.publishSelection=()=>{};ui.refreshNativePresentation=()=>true;ui.verifyTacticalProjection=()=>{};
 assert.equal(ui.tilePicked({seat:0,x:6,y:5,friendlyUnitId:'trapped'}),true);
 assert.equal(ui.selectedUnitId,'trapped');assert.equal(submitted,0);
 assert.equal(ui.tilePicked({seat:0,x:6,y:5,friendlyUnitId:'dragon'}),false);
 ui.mode='DECLARE_ATTACK';
 assert.equal(ui.tilePicked({seat:0,x:6,y:5,friendlyUnitId:'trapped'}),false);
});

test('the original engagement focus still centers on the actors at their real elevations',async()=>{
 const {BattleCamera}=await import('../../js/battle-camera.js');
 const previous=globalThis.BABYLON;
 function vec(x,y,z){return {x,y,z,clone:()=>vec(x,y,z)};}
 globalThis.BABYLON={Vector2:vec,Vector3:vec};
 try{
  const cam=Object.create(BattleCamera.prototype);
  Object.assign(cam,{canvas:{getBoundingClientRect:()=>({width:390,height:844})},zoom:1,
    baseTarget:vec(0,0,0),panPixels:vec(0,0,0)});
  assert.equal(cam.focusEngagement([{x:1,y:3,renderZ:2},{x:5,y:3,renderZ:4}],'focus'),true);
  const {x,y,z}=cam.focusMotion.toTarget;
  assert.deepEqual([x,+y.toFixed(5),z],[6,2.4,6]);
 }finally{globalThis.BABYLON=previous;}
});

test('continuous camera rotation preserves original camera owner and fractional angle',async()=>{
 const {BattleCamera}=await import('../../js/battle-camera.js');
 const cam=Object.assign(Object.create(BattleCamera.prototype),{quarterTurns:2,camera:{alpha:3*Math.PI/4},emitView(){}});
 assert.equal(cam.rotateByRadians(Math.PI/6),true);
 assert.ok(Math.abs(cam.camera.alpha-11*Math.PI/12)<1e-10);
 assert.ok(Math.abs(cam.getViewState().rotation-7/3)<1e-10);
 cam.rotate(-1);assert.ok(Math.abs(cam.camera.alpha-5*Math.PI/12)<1e-10);
});
