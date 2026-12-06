import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import { VOLCANO } from '../../js/map-database.js';
import { POISON_STATUS } from '../../js/skill-database.js';
import { EnvironmentRenderer } from '../../js/environment-renderer.js';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';

const gas=EnvironmentEngine;
const kind=gas.EFFECT.SULFUR_GAS;
const gasCells=state=>[...state.effects].filter(([,effects])=>effects.some(e=>e.type===kind)).map(([k])=>k).sort();
const mark=(state,x,y)=>state.effects.set(`${x},${y}`,[...gas.effectAt(state,x,y),{type:kind,x,y,duration:3,intensity:1.25,visionBlock:true}]);
const fixture=()=>{
 const plain=Array.from({length:40},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0}));
 return {map:{width:8,height:5,tiles:plain,objects:[],volcano:{outlets:[{x:0,y:0}]}},state:gas.create()};
};
test('only strongest repeatable exterior eruptions seed low terrain, before wind transport',()=>{
 const {map}=MapGenerator.generateVersus({seed:4451,scenario:{mode:'PVPVE',mapSize:'LARGE'}});
 const state=gas.create({weather:'VOLCANIC'});
 HydrologyEngine.initializeMap(map);
 let strong=false;
 for(let turn=1;turn<=12;turn++){
  const events=gas.advanceEnvironmentTurn(map,state);
  if(turn===VOLCANO.firstEruption)assert.equal(gasCells(state).length,0);
  if(turn===VOLCANO.firstEruption+VOLCANO.period){
   assert.ok(events.some(e=>e.type==='SULFUR_GAS_RELEASED'&&e.cells>2));strong=true;
   assert.ok(gasCells(state).length>2);
   const starts=map.volcano.outlets.map(p=>TacticalEngine.tile(map,p.x,p.y));
   const minimum=Math.min(...starts.map(p=>p.elevation));
   assert.ok(gasCells(state).some(k=>{const p=TacticalEngine.tile(map,...k.split(',').map(Number));return p.elevation<minimum&&!p.coveredPassage;}));
  }
  gas.tick(state);
 }
 assert.ok(strong);assert.equal(gasCells(state).length,0);
});

test('sulfur drifts with real wind but stops before high ridge or a covered corridor',()=>{
 const {map,state}=fixture();
 TacticalEngine.tile(map,3,2).elevation=2;
 TacticalEngine.tile(map,3,3).coveredPassage={};
 mark(state,2,1);mark(state,2,2);mark(state,2,3);
 gas.setWind(state,{direction:'E',strength:1});gas.advanceSmoke(map,state);
 assert.deepEqual(gasCells(state),['2,2','2,3','3,1']);
 assert.deepEqual(gas.pathInteraction({state,x:3,y:1}),{interrupted:false,effects:[]});
 assert.equal(gas.visionModifier(state,3,1).reason,kind);
 assert.equal(gas.visionModifier(state,2,1).blocked,false);
 const r=Object.create(EnvironmentRenderer.prototype);
 const snapshot={map:{tiles:[{x:3,y:1,effects:[kind],effectDetails:[{type:kind,intensity:1.25}]},{x:2,y:1,effects:[]}]}};
 assert.deepEqual(r.gasTiles(snapshot).map(({type,tile})=>[type,tile.x,tile.y]),[[kind,3,1]]);
 assert.equal(r.desiredNodeTypes(snapshot.map.tiles[0]).size,0);
});

test('actual POISON is applied only for an affected team unit who ends their turn on the cloud',()=>{
 const {map,state}=fixture();
 const unit=(id,team,x)=>UnitRuntimeEngine.create({id,team,x,y:2,map,characterId:"imperial_swordsman"});
 const inside=unit('stay','P',3),exited=unit('left','P',4),enemy=unit('foe','E',3);
 mark(state,3,2);
 // Crossing the output can be legal and cannot itself add a condition.
 assert.equal(gas.pathInteraction({state,x:3,y:2}).interrupted,false);
 assert.ok([inside,exited,enemy].every(u=>u.effects.length===0));
 const hp=inside.hp;
 const affected=gas.applySulfurEndTurn({map,state,units:[inside,exited,enemy],team:'P'});
 assert.deepEqual(affected,[inside]);
 assert.equal(inside.hp,hp);
 assert.equal(inside.effects[0].id,POISON_STATUS.id);
 assert.equal(inside.effects[0].remaining,POISON_STATUS.duration);
 assert.equal(inside.effects[0].amount,POISON_STATUS.amount);
 assert.equal(exited.effects.length,0);
 assert.equal(enemy.effects.length,0);
 EffectEngine.tick(inside,{units:[inside,exited,enemy]});
 assert.equal(inside.hp,hp-POISON_STATUS.amount);
 assert.equal(gas.applySulfurEndTurn({map,state,units:[inside],team:'P'}).length,0,'lingering does not duplicate or reset original poison');
 assert.equal(inside.effects[0].remaining,POISON_STATUS.duration-1);
});

test('native Worker ends tactical phase through canonical sulfur exposure with no instant HP loss',()=>{
 const deck=Array(20).fill('imperial_swordsman_card'),scenario={mode:'PVPVE',mapSize:'LARGE'};
 let game=createOpeningGame({serverSeed:4451,mapSize:'LARGE',scenario,decks:[deck,deck]});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=game.battlefield.map,tile=map.tiles.find(t=>t.terrain!=='WALL'&&!t.lavaDepth&&!t.waterDepth&&t.x>3&&t.y>3&&!t.coveredPassage);
 const actor=withCanonicalEngines(game,e=>e.unitRuntime.create({id:'sulfur-player',team:'P',characterId:'imperial_swordsman',x:tile.x,y:tile.y,map}));
 game.units.push(actor);mark(game.environmentState,tile.x,tile.y);
 game.phase='PLAYER_TACTICAL_PHASE';game.activeSeat=0;
 const hp=actor.hp,result=resolveCanonicalPlayerCommand(game,{type:'END_TACTICAL_PHASE'},0);
 assert.equal(result.accepted,true);
 assert.equal(actor.hp,hp);
 assert.equal(actor.effects.find(e=>e.id==='POISON')?.remaining,POISON_STATUS.duration);
});

test('shared tactical visibility substitutes an anonymous optical contact and rejects ordinary ranged lock',()=>{
 const {map,state}=fixture();
 const watcher=UnitRuntimeEngine.create({id:'watcher',characterId:'nereia',team:'P',x:1,y:2,map});
 const enemy=UnitRuntimeEngine.create({id:'unknown',characterId:'imperial_swordsman',team:'E',x:4,y:2,map});
 const skill=SkillDatabase.get('nereia_water_bullet');
 assert.equal(TacticalEngine.canTarget(map,watcher,enemy,skill,state),true);
 mark(state,enemy.x,enemy.y);
 assert.equal(TacticalEngine.canTarget(map,watcher,enemy,skill,state),false);
 const contacts=TacticalEngine.opticalSilhouetteContacts({map,units:[watcher,enemy],environmentState:state},'P');
 assert.equal(contacts.length,1);
 assert.deepEqual(Object.keys(TacticalEngine.opticalOutlineDescriptor(contacts[0])).sort(),['height','width','x','y','z']);
 TacticalEngine.tile(map,3,2).terrain='WALL';
 assert.deepEqual(TacticalEngine.opticalSilhouetteContacts({map,units:[watcher,enemy],environmentState:state},'P'),[]);
});
