import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import {createUnitRuntimeEngine} from '../../js/unit-runtime-engine.js';

const deck=Array(20).fill('imperial_swordsman_card');
const config={seed:1234,mapSize:'SMALL',decks:[deck,deck]};

test('Official BattleSetupEngine initializes original hydrology, climate and map in no-window server',()=>{
  assert.equal(typeof globalThis.window,'undefined');
  const w=initializeCanonicalWorld(config);
  assert.equal(w.battlefield.meta.validation,'PASS');
  assert.equal(w.battlefield.map.tiles.length,140);
  assert.equal(w.battlefield.cores.length,2);
  assert.equal(w.battlefield.deploymentPoints.filter(p=>p.owner==='NEUTRAL').length,3);
  assert.equal(w.environmentState.timeOfDay,'DAY');
  assert.ok(w.environmentState.effects instanceof Map);
  assert.ok(w.battlefield.map.hydrologyInitialSourceSettle);
  assert.ok(w.stage.generatedEnvironment.climateSeed>0);
  assert.doesNotThrow(()=>structuredClone(w));
});
test('Full environment and map bootstrap are deterministic for same server seed',()=>{
  const original=Math.random;
  Math.random=()=>{throw Error('forbidden global RNG');};
  try{
    assert.deepEqual(initializeCanonicalWorld(config),initializeCanonicalWorld(config));
  }finally{Math.random=original;}
});
test('different seeds produce distinct canonical world',()=>{
  const a=initializeCanonicalWorld(config),b=initializeCanonicalWorld({...config,seed:1235});
  assert.notEqual(a.battlefield.meta.seed,b.battlefield.meta.seed);
  assert.notDeepEqual(a.stage.generatedEnvironment,b.stage.generatedEnvironment);
});
test('invalid deck/map size never initializes mutable world',()=>{
  assert.throws(()=>initializeCanonicalWorld({...config,mapSize:'GIANT'}),{code:'INVALID_MAP_SIZE'});
  assert.throws(()=>initializeCanonicalWorld({...config,decks:[]}),{code:'TWO_VALID_DECKS_REQUIRED'});
  assert.throws(()=>initializeCanonicalWorld({...config,decks:[['no_card'],deck]}));
});

test('Recorded Medium seed splits neutral encounters without modifying terrain, habitats or solo placement',()=>{
  const seed=4059215390,mapSize='MEDIUM';
  const solo=globalThis.BattleSetupEngine.create({stageId:'versus_core_battle',
    battleSetup:{seed,mapSize,deck,enemyDeck:deck},
    TEAM:{PLAYER:'P',ENEMY:'E'},random:()=>.5,
    unitRuntime:createUnitRuntimeEngine()});
  const pvp=initializeCanonicalWorld({seed,mapSize,decks:[deck,deck]});
  const entries=world=>world.units.filter(u=>u.monsterId).map(({monsterId,x,y})=>[monsterId,x,y]);
  assert.deepEqual(entries(solo),[['ancient_treant',6,12],['water_lurker',6,8]]);
  assert.deepEqual(entries(pvp),[['ancient_treant',18,12],['water_lurker',6,8]]);
  assert.deepEqual(pvp.battlefield.map,solo.map);
  assert.deepEqual(pvp.battlefield.cores,solo.cores);
  assert.deepEqual(pvp.battlefield.deploymentPoints,solo.stage.deploymentPoints);
  const { map }=pvp.battlefield;
  for(const u of pvp.units.filter(u=>u.monsterId)){
    const cells=globalThis.TacticalEngine.occupiedCells(u);
    assert.equal(cells.length,4);
    for(const {x,y} of cells){
      const tile=globalThis.TacticalEngine.tile(map,x,y);
      assert.ok(globalThis.EncounterEngine.habitatAllows(u,tile));
      if(u.monsterId==='water_lurker')assert.ok(globalThis.HydrologyEngine.waterDepth(tile)>=1);
    }
    const record=pvp.stageState.encounterState.spawned.find(r=>r.unitId===u.id);
    assert.deepEqual({x:record.x,y:record.y},{x:u.x,y:u.y});
    if(u.encounterTerritory)assert.deepEqual({x:u.encounterTerritory.x,y:u.encounterTerritory.y},{x:u.x,y:u.y});
  }
});

test('PVP ecology keeps available encounters on a second map and never invents a deep-water habitat',()=>{
  const grouped=seed=>initializeCanonicalWorld({seed,mapSize:'MEDIUM',decks:[deck,deck]}).units;
  const split=grouped(1234);
  assert.equal(split.filter(u=>u.monsterId==='ancient_treant').length,1);
  assert.equal(split.filter(u=>u.monsterId==='water_lurker').length,1);
  const midpoint=(20-1)/2;
  assert.deepEqual(new Set(split.filter(u=>u.monsterId).map(u=>Math.sign(u.x+.5-midpoint))),new Set([-1,1]));
  const restricted=grouped(1235);
  assert.equal(restricted.filter(u=>u.monsterId==='ancient_treant').length,1);
  assert.equal(restricted.filter(u=>u.monsterId==='water_lurker').length,0,
    'the policy must not add or enlarge water just to host a monster');
});
