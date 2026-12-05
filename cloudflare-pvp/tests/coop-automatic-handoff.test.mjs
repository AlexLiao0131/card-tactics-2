import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {settleCanonicalPhases,beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {addReserve} from './fixtures/reserve-actor.mjs';
const deck=Array(20).fill('imperial_swordsman_card');
for(const mode of ['PVP','PVPVE'])test(mode+' automatically hands off only after all usable actors finish',()=>{
 let g=createOpeningGame({decks:[deck,deck],serverSeed:99348,scenario:mode==='PVPVE'?{mode,mapSize:'LARGE'}:null});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const u=addReserve(g,'P');u.acted=true;u.waited=true;u.moved=true;
 g.pendingMove={};assert.deepEqual(settleCanonicalPhases(g),[]);g.pendingMove=null;
 assert.deepEqual(settleCanonicalPhases(g),[{type:'END_TACTICAL_PHASE',seat:0}]);
 assert.equal(g.phase,'ENEMY_CARD_PHASE');
});
test('co-op hands off one completed human seat after WAIT_UNIT',()=>{
 const core=cooperativeTacticalCore;
 const start=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:2},serverSeed:99348,partyCards:['livia_card','colin_card']});
 let s=createAuthoritySession({initialState:start,core});
 const send=action=>s=commitAuthorityCommand({session:s,core,seat:0,envelope:{protocol:PVP_COMMAND_PROTOCOL,baseRevision:s.revision,commandId:'xjluc-check-'+s.revision,action}}).nextSession;
 send({type:'BEGIN_BATTLE'});send({type:'WAIT_UNIT',unitId:'party_0'});
 assert.equal(s.state.units.find(u=>u.id==='party_0').waited,true);
 assert.throws(()=>send({type:'END_TACTICAL_PHASE'}),{code:'NOT_YOUR_TURN'});
 assert.equal(core.activeSeat(s.state),1);assert.equal(s.state.round,1);
});

test('unfinished move stays cancellable and pending decisions cannot hand off a completed seat',()=>{
 const core=cooperativeTacticalCore;
 const start=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:2},serverSeed:99348,partyCards:['livia_card','colin_card']});
 let s=createAuthoritySession({initialState:start,core});
 const send=action=>s=commitAuthorityCommand({session:s,core,seat:0,envelope:{protocol:PVP_COMMAND_PROTOCOL,
   baseRevision:s.revision,commandId:'pending-check-'+s.revision,action}}).nextSession;
 send({type:'BEGIN_BATTLE'});
 const actor=core.project(s.state,0).units.find(u=>u.id==='party_0');
 const step=actor.reachableTiles[0];
 assert.ok(step);
 send({type:'MOVE_UNIT',unitId:actor.id,x:step.x,y:step.y});
 assert.equal(core.activeSeat(s.state),0);
 assert.equal(s.state.pendingMove?.unitId,actor.id);
 send({type:'CANCEL_MOVE',unitId:actor.id});
 assert.equal(s.state.pendingMove,null);
 assert.equal(core.activeSeat(s.state),0);
 const state=structuredClone(s.state);
 state.units.find(u=>u.id==='party_0').acted=true;
 for(const key of ['pendingMove','pendingAttack','pendingBloodMemoryChoice','pendingEnchantmentFollowup']){
   state[key]={unitId:actor.id};
   assert.deepEqual(settleCanonicalPhases(state,{coopAutoSeat:0}),[],key);
   assert.equal(core.activeSeat(state),0);
   state[key]=null;
 }
 assert.deepEqual(settleCanonicalPhases(state,{coopAutoSeat:0}),[{type:'END_TACTICAL_PHASE',seat:0}]);
 assert.equal(core.activeSeat(state),1);
});
