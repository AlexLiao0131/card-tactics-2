import test from 'node:test';
import assert from 'node:assert/strict';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {mobilityMotion,selectMotion} from '../../js/roster-battle-routes.js';

const colin=NATIVE_ROUTES.colin;
test('authoritative shield movement has its own native poses and never borrows normal gait',()=>{
 for(const [kind,clip] of Object.entries(colin.mobility.travel)){
  assert.equal(selectMotion(colin,{shieldPassengerId:'rider'},'WALK',{kind},colin.gait),clip);
  assert.equal(selectMotion(colin,{},'WALK',{kind,preview:true},colin.gait),null);
 }
 assert.equal(selectMotion(colin,{},'WALK',{kind:'STATE_DELTA'},colin.gait),'Walk');
});
test('support is a read-only presentation of another actor moving through the shield',()=>{
 assert.equal(mobilityMotion(colin,{},'IDLE',{},true),'ShieldStepAssist');
 assert.equal(mobilityMotion(colin,{},'ATTACK',{},true),null);
 assert.equal(mobilityMotion(NATIVE_ROUTES.livia,{},'IDLE',{},true),null);
 assert.equal(mobilityMotion(colin,{shieldMobilityMode:'BOARD_READY'},'IDLE',{},false),'ShieldBoardReady');
});
