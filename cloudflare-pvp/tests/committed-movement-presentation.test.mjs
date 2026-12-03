import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {createCanonicalEnvironmentController} from '../src/pvp-environment-controller.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {UnitAnimationEngine as animation} from '../../js/unit-animation-engine.js';

const deck=Array(20).fill('imperial_swordsman_card');
function fixture(){
 let game=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(game);
 const p=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:deck[0],x:p.x,y:p.y},0);
 resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 const unit=game.units.find(u=>u.team==='P');
 game.units=[unit];
 const map=game.battlefield.map;
 // Controlled flat 3x3 corridor fixture, not production terrain/character changes.
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:0,snowDepth:0,iceThickness:0});
 map.objects=[{id:'test-rock',type:'ROCK',x:3,y:3,blocksMovement:true}];
 Object.assign(unit,{x:2,y:3,z:0,acted:false,moved:false,waited:false});
 game.environmentState=EnvironmentEngine.create({weather:'CLEAR'});
 animation.clear();
 return {game,unit,map};
}
const xy=points=>points.map(({x,y})=>[x,y]);
const walks=(events,id)=>events.filter(e=>e.state==='WALK'&&e.unitId===id);
function stitch(events){return events.flatMap((e,i)=>i?e.path.slice(1):e.path);}
function callbacks(stageEvent=()=>{}){return {stageEvent,damageUnitFlat:()=>{throw Error('unexpected damage')},handleDefeated:()=>{throw Error('unexpected death')},pushLog:()=>{}};}

test('server MOVE_UNIT publishes exact TacticalEngine detour to the owning browser, with no STATE_DELTA shortcut',()=>{
 const {game,unit,map}=fixture();
 const path=TacticalEngine.pathTo(map,game.units,unit,4,3);
 assert.equal(path.length,4);assert.ok(path.every(p=>p.x!==3||p.y!==3));
 const expected=[[2,3],...xy(path)];
 const result=experimentalTacticalCore.reduce(game,{type:'MOVE_UNIT',unitId:unit.id,x:4,y:3},{seat:0,revision:41});
 assert.equal(result.movement.completed,true);
 const events=walks(game.lastPresentation.events,unit.id);
 assert.ok(events.length);assert.ok(events.every(e=>e.kind==='UNIT'));
 assert.deepEqual(xy(stitch(events)),expected);
 const rendered=projectCanonicalRendererSnapshot(game,0,42);
 assert.deepEqual(xy(stitch(walks(rendered.presentation.battleEvents,unit.id))),expected);
});

test('shared traversal publishes only reached tiles before a forced relocation, in chronological order',()=>{
 const {game,unit,map}=fixture();
 const path=TacticalEngine.pathTo(map,game.units,unit,4,3);
 const first=path[0];
 const ctrl=createCanonicalEnvironmentController(game,callbacks(event=>{
   if(event.type!=='ENTER_TILE')return;
   const from={x:unit.x,y:unit.y,z:unit.z};
   unit.x=1;unit.y=3;
   animation.emitMove(unit,{from,kind:'TELEPORT'});
 }));
 const result=ctrl.traverseUnitPath(unit,path);
 assert.equal(result.completed,false);
 const events=walks(animation.drain(),unit.id);
 assert.deepEqual(events.map(e=>e.kind),['UNIT','TELEPORT']);
 assert.deepEqual(xy(events[0].path),[[2,3],[first.x,first.y]]);
 assert.deepEqual(xy(events[1].path),[[first.x,first.y],[1,3]]);
});

test('shared traversal does not emit movement for immobilized unit',()=>{
 const {game,unit,map}=fixture();const path=TacticalEngine.pathTo(map,game.units,unit,4,3);
 unit.burial={immobilized:true};
 const ctrl=createCanonicalEnvironmentController(game,callbacks());
 const result=ctrl.traverseUnitPath(unit,path);
 assert.equal(result.reason,'BURIED');assert.equal(walks(animation.drain(),unit.id).length,0);
});

test('route receipts preserve per-step height and only merge contiguous ordinary travel',()=>{
 animation.clear();const unit={id:'route',team:'P',x:0,y:0,z:0};
 animation.emitMove({...unit,x:1,z:1},{from:unit,path:[{x:1,y:0,z:1}],traversal:true});
 animation.emitMove({...unit,x:1,y:1,z:2},{from:{x:1,y:0,z:1},path:[{x:1,y:1,z:2}],traversal:true});
 animation.emitMove({...unit,x:3,y:1,z:2},{from:{x:1,y:1,z:2},kind:'TELEPORT'});
 animation.emitMove({...unit,x:3,y:2,z:1},{from:{x:3,y:1,z:2},traversal:true});
 const events=animation.drain();assert.deepEqual(events.map(e=>e.kind),['UNIT','TELEPORT','UNIT']);
 assert.deepEqual(events[0].path,[{x:0,y:0,z:0},{x:1,y:0,z:1},{x:1,y:1,z:2}]);
});
