import test from 'node:test';
import assert from 'node:assert/strict';
import {CardHandUI} from '../../js/card-hand-ui.js';
function fixture(t){
 const before=globalThis.CardTacticsRenderer;
 const renderer={engine:{_gl:{isContextLost:()=>false}},units:{rosterPilot:{holdingNewModelLoads:false}},lastCompletedDrawAt:200};
 globalThis.CardTacticsRenderer=renderer;t.after(()=>{globalThis.CardTacticsRenderer=before;});
 const hand=Object.create(CardHandUI.prototype);hand.contextRecoveryAt=100;
 return {renderer,hand};
}
test('first recovered frame cannot release card actions during texture recovery',t=>{
 const {renderer,hand}=fixture(t);renderer.units.rosterPilot.holdingNewModelLoads=true;
 assert.equal(hand.cardRecoveryPending(),true);assert.equal(hand.contextRecoveryAt,100);
 renderer.units.rosterPilot.holdingNewModelLoads=false;
 assert.equal(hand.cardRecoveryPending(),false);assert.equal(hand.contextRecoveryAt,null);
});
test('loss, unfinished first frame, and barrier without a DOM timestamp all block cards',t=>{
 const {renderer,hand}=fixture(t);renderer.engine._gl.isContextLost=()=>true;assert.equal(hand.cardRecoveryPending(),true);
 renderer.engine._gl.isContextLost=()=>false;renderer.lastCompletedDrawAt=99;assert.equal(hand.cardRecoveryPending(),true);
 hand.contextRecoveryAt=null;renderer.units.rosterPilot.holdingNewModelLoads=true;assert.equal(hand.cardRecoveryPending(),true);
 renderer.units.rosterPilot.holdingNewModelLoads=false;assert.equal(hand.cardRecoveryPending(),false);
});
