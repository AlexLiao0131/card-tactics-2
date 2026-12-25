import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {VerticalMobilityEngine as V} from '../../js/vertical-mobility-engine.js';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';

const makeMap=()=>({id:'landing-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))});
function fixture(){
 const map=makeMap(),units=[],rt=createUnitRuntimeEngine({getWorld:()=>({map,units})});
 const spawn=(id,characterId,x=3,y=3)=>{
  const u=rt.create({id,team:'P',characterId,x,y,map});assert.ok(u);u.acted=u.waited=u.moved=false;units.push(u);return u;
 };
 const angel=spawn('angel','angel_archer_hero'),tile=T.tile(map,angel.x,angel.y);
 assert.ok(V.setFlightAltitude(angel,tile,1).ok);
 return {rt,map,units,angel,tile,spawn};
}
function rejectLanding(f,expected){
 const {rt,map,units,angel,tile}=f;
 const before=structuredClone(angel.verticalState),z=angel.z;
 assert.equal(V.adjustFlightAltitude(angel,tile,-1,{map,units}).reason,expected);
 assert.deepEqual(angel.verticalState,before);assert.equal(angel.z,z);
 assert.equal(rt.adjustFlightAltitude(angel.id,-1),null);
 assert.deepEqual(angel.verticalState,before);assert.equal(angel.z,z);
}
test('SP Runtime altitude 1 to 0 remains flying; empty plain touchdown remains free and in place',()=>{
 const {rt,angel}=fixture(),x=angel.x,y=angel.y,mana=angel.mana;
 assert.equal(rt.adjustFlightAltitude(angel.id,-1).mode,'FLYING');assert.equal(angel.verticalState.flightAltitude,0);
 assert.equal(rt.adjustFlightAltitude(angel.id,-1).mode,'GROUND');
 assert.deepEqual([angel.acted,angel.waited,angel.moved,angel.x,angel.y,angel.mana],[false,false,false,x,y,mana]);
 assert.equal(rt.adjustFlightAltitude(angel.id,1).mode,'FLYING');
});
test('SP wall and blocking map object stop only touchdown, never low air altitude',()=>{
 for(const obstacle of ['wall','object']){
  const f=fixture(),{rt,angel,map,tile}=f;
  if(obstacle==='wall')tile.terrain='WALL';else map.objects.push({id:'rock',x:angel.x,y:angel.y,type:'ROCK',blocksMovement:true,collisionHeight:2});
  assert.equal(rt.adjustFlightAltitude(angel.id,-1).mode,'FLYING');assert.equal(angel.verticalState.flightAltitude,0);
  rejectLanding(f,'LANDING_BLOCKED');
  tile.terrain='PLAIN';map.objects.length=0;
  assert.equal(rt.adjustFlightAltitude(angel.id,-1).mode,'GROUND');
 }
});
test('SP occupied ground and second footprint cell stop touchdown; dead unit no longer blocks',()=>{
 const f=fixture(),{rt,angel,spawn,map}=f;
 const occupant=spawn('guard','imperial_swordsman',3,3);
 rt.adjustFlightAltitude(angel.id,-1);rejectLanding(f,'LANDING_BLOCKED');
 occupant.alive=false;angel.footprint={width:2,height:1};
 T.tile(map,4,3).terrain='WALL';rejectLanding(f,'LANDING_BLOCKED');
 T.tile(map,4,3).terrain='PLAIN';
 assert.equal(rt.adjustFlightAltitude(angel.id,-1).mode,'GROUND');
});
test('manual landing cannot proceed without authoritative context; deep lava rule unchanged',()=>{
 const f=fixture(),{rt,angel,tile,map,units}=f;rt.adjustFlightAltitude(angel.id,-1);
 const before=structuredClone(angel.verticalState);
 assert.equal(V.adjustFlightAltitude(angel,tile,-1).reason,'LANDING_CONTEXT_UNAVAILABLE');
 assert.deepEqual(angel.verticalState,before);
 tile.lavaDepth=99;assert.equal(V.adjustFlightAltitude(angel,tile,-1,{map,units}).reason,'DEEP_LAVA');
 assert.deepEqual(angel.verticalState,before);
});
function workerFixture(){
 const deck=Array(20).fill('imperial_archer_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:18371});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 g.units.length=0;
 const spawn=(id,characterId)=>withCanonicalEngines(g,e=>{
  const u=e.unitRuntime.create({id,team:'P',characterId,x:3,y:3,map,cores:g.battlefield.cores});
  const {_runtimeMap,...persist}=u;persist.acted=persist.waited=persist.moved=false;g.units.push(persist);return persist;
 });
 const angel=spawn('angel','angel_archer_hero'),tile=T.tile(map,3,3);
 V.setFlightAltitude(angel,tile,1);
 const command=()=>resolveCanonicalPlayerCommand(g,{type:'ADJUST_FLIGHT_ALTITUDE',unitId:angel.id,steps:-1},0);
 return {g,map,angel,tile,spawn,command};
}
test('Worker command rejects wall, object and overlapping live ground unit without mutating vertical state; plain touchdown stays free',()=>{
 const {angel,map,tile,spawn,command}=workerFixture();
 assert.ok(command().accepted);assert.equal(angel.verticalState.flightAltitude,0);assert.equal(angel.verticalState.mode,'FLYING');
 const before=structuredClone(angel.verticalState),z=angel.z;
 const reject=()=>{assert.throws(command,{code:'FLIGHT_ALTITUDE_UNAVAILABLE'});assert.deepEqual(angel.verticalState,before);assert.equal(angel.z,z);};
 tile.terrain='WALL';reject();
 tile.terrain='PLAIN';map.objects.push({id:'rock',x:3,y:3,type:'ROCK',blocksMovement:true,collisionHeight:2});reject();
 map.objects.length=0;const occupant=spawn('guard','imperial_swordsman');reject();occupant.alive=false;
 assert.ok(command().accepted);assert.equal(angel.verticalState.mode,'GROUND');assert.deepEqual([angel.acted,angel.waited,angel.moved,angel.x,angel.y],[false,false,false,3,3]);
});
