import test from 'node:test';
import assert from 'node:assert/strict';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import '../src/pvp-canonical-setup.mjs';
import {advanceCooperativeAiTurns,cooperativeTacticalCore as core,initializeCooperativeBattle} from '../src/pvp-coop-room-core.mjs';

const make=(partyCards,{ai=false}={})=>createAuthoritySession({core,initialState:initializeCooperativeBattle({
  scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:partyCards.length,...(ai?{partner:'AI'}:{})},
  serverSeed:2112,partyCards
})});
function send(session,seat,action){
  return commitAuthorityCommand({session,seat,core,envelope:{protocol:PVP_COMMAND_PROTOCOL,
    baseRevision:session.revision,commandId:'summon-'+session.revision,action}}).nextSession;
}
const begin=(cards,opts)=>send(make(cards,opts),0,{type:'BEGIN_BATTLE'});
const deploy=(s,seat,cardId,tile=core.project(s.state,seat).deployableTiles[0])=>
  send(s,seat,{type:'DEPLOY_CARD',cardId,...tile});

test('Viola receives two canonical Felguard cards; no extra seat, foreign card, invalid placement or overspending',()=>{
  let session=begin(['viola_card','livia_card']);
  const view=core.project(session.state,0);
  assert.deepEqual(view.own.hand.map(x=>x.id),['felguard_card','felguard_card']);
  assert.equal(view.own.crystals,4);
  assert.ok(view.deployableTiles.length);
  assert.deepEqual(core.project(session.state,1).own.hand,[]);
  assert.throws(()=>deploy(session,0,'ophi_eagle_card'),/COOP_GENERATED_CARD_UNAVAILABLE/);
  assert.throws(()=>deploy(session,0,'felguard_card',{x:-1,y:-1}),/ILLEGAL_DEPLOY_TILE/);
  session=deploy(session,0,'felguard_card');
  let guard=session.state.units.find(u=>u.character.id==='felguard');
  assert.equal(guard.summonerId,'party_0');
  assert.ok(guard.moved&&guard.acted&&guard.waited);
  const resumed=structuredClone(session);
  assert.deepEqual(core.project(resumed.state,0).own.hand.map(c=>c.id),['felguard_card']);
  assert.equal(core.project(resumed.state,0).own.crystals,1);
  assert.throws(()=>deploy(resumed,0,'felguard_card',view.deployableTiles[1]),/COOP_GENERATED_CARD_UNAVAILABLE/);
  assert.equal(core.seatCount(resumed.state),2);
  session=send(send(resumed,0,{type:'END_TACTICAL_PHASE'}),1,{type:'END_TACTICAL_PHASE'});
  // Legal resident contact can interrupt the round handoff before renewal.
  for(let i=0;i<8&&session.state.phase==='PVP_REACTION_PENDING';i++)
    session=send(session,core.activeSeat(session.state),{type:'REACT_ATTACK',reaction:'ACCEPT'});
  assert.equal(session.state.round,2);
  assert.equal(core.project(session.state,0).own.crystals,5);
  assert.ok(core.project(session.state,0).units.find(u=>u.id===guard.id).controlled);
  session=deploy(session,0,'felguard_card');
  assert.equal(session.state.units.filter(u=>u.summonerId==='party_0').length,2);
  assert.deepEqual(core.project(session.state,0).own.hand,[]);
});

test('duplicate Ophis independently deploy and control exactly their authored eagle',()=>{
  let session=begin(['ophi_card','ophi_card']);
  assert.deepEqual(core.project(session.state,0).own.hand.map(c=>c.id),['ophi_eagle_card']);
  assert.deepEqual(core.project(session.state,1).own.hand.map(c=>c.id),['ophi_eagle_card']);
  session=deploy(session,0,'ophi_eagle_card');
  const own=session.state.units.find(u=>u.ownerUnitId==='party_0');
  assert.equal(own.acted,false);assert.equal(own.canAttack,false);
  assert.equal(core.project(session.state,0).own.crystals,0); // empty hand is hidden
  const unit=core.project(session.state,0).units.find(u=>u.id===own.id);
  const step=unit.reachableTiles.find(({x,y})=>x!==own.x||y!==own.y);
  assert.ok(step);
  session=send(session,0,{type:'MOVE_UNIT',unitId:own.id,x:step.x,y:step.y});
  assert.equal(session.state.units.find(u=>u.id===own.id).x,step.x);
  session=send(session,0,{type:'END_TACTICAL_PHASE'});
  session=deploy(session,1,'ophi_eagle_card');
  const other=session.state.units.find(u=>u.ownerUnitId==='party_1');
  assert.ok(other&&other.id!==own.id);
  assert.equal(core.project(session.state,1).units.find(u=>u.id===own.id).controlled,false);
  assert.throws(()=>send(session,1,{type:'WAIT_UNIT',unitId:own.id}),/COOP_WRONG_ACTOR/);
});

test('AI deploys the same owned eagle through the normal command receipt',()=>{
  const session=send(begin(['livia_card','ophi_card'],{ai:true}),0,{type:'END_TACTICAL_PHASE'});
  const steps=advanceCooperativeAiTurns(session,{order:'HOLD'});
  const next=steps.at(-1);
  const eagle=next.state.units.find(u=>u.ownerUnitId==='party_1');
  assert.ok(eagle);
  assert.ok(next.receipts.some(receipt=>receipt.seat===1&&JSON.parse(receipt.fingerprint).action.type==='DEPLOY_CARD'));
  assert.equal(core.seatCount(next.state),2);
});
