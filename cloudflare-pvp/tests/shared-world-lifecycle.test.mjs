import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {StageEngine} from '../../js/stage-engine.js';

test('opening hand initializes ecology once; room reload preserves the encounter record',()=>{
  const deck=Array(20).fill('imperial_swordsman_card');
  let game=createOpeningGame({decks:[deck,deck],serverSeed:1234});
  game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
  game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
  const before=structuredClone(game.stageState.encounterState);
  assert.ok(before);assert.ok(before.spawned.length>0);
  const ids=game.units.map(u=>u.id);
  game=structuredClone(game);
  beginCanonicalPlayerCardPhase(game);
  assert.deepEqual(game.stageState.encounterState,before);
  assert.deepEqual(game.units.map(u=>u.id),ids);
  assert.doesNotThrow(()=>structuredClone(game));
});
test('shared world event processes entry, shield state and forest collection in order',()=>{
  const calls=[],u={id:'a',alive:true,x:0,y:0,shieldPassengerId:'b'};
  StageEngine.runBattleEvent(null,{type:'ENTER_TILE',unitId:'a',round:1},{map:{},units:[u],round:1,
    fieldEngine:{handleEntry(_world,actor){calls.push('entry');actor.x=1;}},
    shieldEngine:{syncPassenger(){calls.push('passenger');},shieldOccupied(){return true;}},
    effectEngine:{removeEffectById(){calls.push('remove');}},
    unitRuntime:{syncForestSouls(_map,units){assert.equal(units[0].x,1);calls.push('forest');}}
  });
  assert.deepEqual(calls,['entry','passenger','remove','forest']);
});
