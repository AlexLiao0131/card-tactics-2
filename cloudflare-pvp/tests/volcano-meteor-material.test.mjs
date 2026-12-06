import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {AreaSpellMechanics} from '../../js/area-spell-mechanics.js';
import {ELEVATION_HEIGHT} from '../../js/coordinate-system.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';

const at=(map,p)=>TacticalEngine.tile(map,p.x,p.y);
const pool=(map)=>map.volcano.lake.map(p=>at(map,p));

test('rain and Starfall do not cover liquid lava with boiling water; water removal is accounted',()=>{
 for(const mapSize of ['LARGE','XLARGE']){
  const {map}=MapGenerator.generateVersus({seed:4451,scenario:{mode:'PVPVE',mapSize}});
  const env=EnvironmentEngine.create({weather:'VOLCANIC'});
  HydrologyEngine.initializeMap(map);EnvironmentObjectEngine.initializeMap(map,{seed:4451});
  const rain=EnvironmentEngine.setWeather(env,'HEAVY_RAIN',map,{duration:3,applyPulse:true});
  assert.ok(rain.some(e=>e.type==='WATER_EVAPORATION'&&e.source==='MOLTEN_CONTACT'));
  for(let i=0;i<4;i++){
   const events=EnvironmentEngine.advanceEnvironmentTurn(map,env);EnvironmentEngine.tick(env);
   const balance=events.find(e=>e.type==='HYDROLOGY_CYCLE_BALANCE');
   assert.equal(balance.transportSteps,1);
   assert.ok(Math.abs(balance.unattributedDelta)<.01,JSON.stringify(balance));
   const active=pool(map).filter(t=>t.lavaDepth>0);
   assert.ok(active.length);
   assert.ok(active.every(t=>!HydrologyEngine.isWater(t)));
  }
  const center=map.volcano.vents[0],t=at(map,center);
  // Legacy rejoin fixture: an impact into stale overlapping standing water.
  HydrologyEngine.addWater(t,.2);
  const events=AreaSpellMechanics.applyTerrainImpact({map,environmentState:env,
   affected:TacticalEngine.aoeTiles(map,center,2),forces:CardDatabase.get('starfall_card').effect.forces,logEnvironmentEvent:()=>{}});
  assert.ok(events.some(e=>e.type==='WATER_EVAPORATION'&&e.source==='MOLTEN_CONTACT'));
  assert.ok(!events.some(e=>e.type==='WATER_BOILING'&&at(map,e)?.lavaDepth>0));
  assert.ok(pool(map).every(t=>!t.lavaDepth||!HydrologyEngine.isWater(t)&&!EnvironmentEngine.isBoiling(env,t.x,t.y)));
 }
});

test('official Druid Starfall can impact a molten tile without opening any water effect',()=>{
 const deck=Array(20).fill('imperial_swordsman_card'),scenario={mode:'PVPVE',mapSize:'LARGE'};
 let game=createOpeningGame({serverSeed:4451,mapSize:'LARGE',scenario,decks:[deck,deck]});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=game.battlefield.map,boss=game.units.find(u=>u.boss?.arenaPatrol);
 const actor=withCanonicalEngines(game,e=>e.unitRuntime.create({
  id:'crater-druid',characterId:'avreshi',team:'P',x:boss.x-1,y:boss.y,map,cores:game.battlefield.cores
 }));
 game.units.push(actor);ResourceEngine.change(actor,'astralPower',100);
 beginCanonicalPlayerCardPhase(game);
 resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 const legal=tacticalDebugProjection(game,0).units.find(u=>u.id===actor.id).aimOptions
  .find(a=>a.skillId==='avreshi_starfall').actionableTiles;
 const center=legal.find(p=>at(map,p)?.lavaDepth>0);
 assert.ok(center);
 assert.equal(resolveCanonicalPlayerCommand(game,{type:'CAST_MAP_SKILL',skillId:'avreshi_starfall',unitId:actor.id,x:center.x,y:center.y},0).accepted,true);
 assert.ok(at(map,center).lavaDepth>0);
 assert.ok(pool(map).every(t=>!HydrologyEngine.isWater(t)&&!EnvironmentEngine.isBoiling(game.environmentState,t.x,t.y)));
});

test('real water still boils; meteor height and overlays use the molten surface instead of the bed',()=>{
 const tile={x:0,y:0,elevation:1,waterDepth:.85,waterSurfaceZ:1.85,terrain:'WATER'};
 const map={width:1,height:1,tiles:[tile],objects:[]},env=EnvironmentEngine.create();
 HydrologyEngine.initializeMap(map);
 const events=EnvironmentEngine.apply({map,state:env,x:0,y:0,forces:['HEAVY_FIRE']});
 assert.ok(events.some(e=>e.type==='WATER_BOILING'));
 const renderer=Object.create(EnvironmentRenderer.prototype);
 const state={map:{tiles:[{...tile,lavaDepth:2,effects:['BOILING','STEAM']}]}};
 assert.equal(renderer.meteorTargetY(state,0,0),3*ELEVATION_HEIGHT+.08);
 assert.deepEqual([...renderer.desiredNodeTypes(state.map.tiles[0])],[]);
 assert.deepEqual(renderer.gasTiles(state).map(({type})=>type),['STEAM']);
 assert.ok(renderer.desiredNodeTypes({...tile,effects:['BOILING']}).has('BOILING'));
});
