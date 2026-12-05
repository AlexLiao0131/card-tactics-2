import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore as core,advanceCooperativeAiTurns} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';

// Start the actual mixed-player authority session. Only positions and the
// already-present patrol are fixtures; attacks, paths and turn recipes are not.
function mixedField({leader=[7,3],partner=[8,3],bot=[10,10],enemy=[12,10],fallen=false}={}){
  const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'XLARGE',partySize:4,humanSeats:2},
    serverSeed:3060,partyCards:['livia_card','colin_card','ophi_card','imperial_swordsman_card']});
  const envelope={protocol:PVP_COMMAND_PROTOCOL,baseRevision:0,commandId:'cohesion-begin',action:{type:'BEGIN_BATTLE'}};
  const session=commitAuthorityCommand({session:createAuthoritySession({initialState:game,core}),
    seat:0,core,envelope}).nextSession;
  const state=session.state,map=state.battlefield.map;
  const units=state.units;
  const place=(u,[x,y])=>{
    const t=TacticalEngine.tile(map,x,y);
    assert.equal(t.terrain,'HIGH_GROUND');
    assert.ok(!t.lavaDepth);
    assert.ok(!TacticalEngine.occupantAt(units,x,y,u.id));
    Object.assign(u,{x,y});VerticalMobilityEngine.syncUnit(u,t,{mode:'GROUND'});
  };
  const [captain,front,archer,swordsman]=units;
  place(captain,leader);place(front,partner);place(swordsman,bot);
  archer.waited=true; // Examine the swordsman's turn, not the archer's tactic.
  if(fallen){captain.alive=false;captain.hp=0;}
  if(enemy)withCanonicalEngines(state,engine=>{
    const [x,y]=enemy;
    const encounterId=state.stageState.encounterState.definitions[0].id;
    const patrol=engine.unitRuntime.create({id:'patrol',team:'N',characterId:'demon_hellhound',x,y,map});
    Object.assign(patrol,{encounterId,monsterId:'wild_hellhound',encounterAI:'TERRITORY'});
    place(patrol,enemy);
    units.push(patrol);state.stageState.encounterState.spawned.push({encounterId,unitId:patrol.id});
  });
  state.stageState.coopParty.activeSeat=3;
  return{session,map,captain,front,swordsman,units};
}
function act(session,options){
  const steps=advanceCooperativeAiTurns(session,options);
  assert.ok(steps.length);
  const final=steps.at(-1);
  const actions=final.receipts.filter(r=>r.seat===3)
    .map(r=>JSON.parse(r.fingerprint).action);
  assert.ok(actions.length<=3);
  assert.equal(actions.at(-1)?.type,'END_TACTICAL_PHASE');
  return actions;
}

test('isolated sword AI rejoins humans in the north instead of opening a fight in the south',()=>{
  const {session,map,units,captain,front,swordsman}=mixedField();
  const enemy=units.find(u=>u.id==='patrol');
  assert.equal(TacticalEngine.canSee(map,swordsman,enemy,session.state.environmentState),true);
  const step=TacticalEngine.strategicDestination(map,units,swordsman,[captain,front],
    TacticalEngine.reachable(map,units,swordsman),{goalRadius:1});
  assert.ok(step);
  const [first,...rest]=act(session);
  assert.deepEqual(first,{type:'MOVE_UNIT',unitId:swordsman.id,...step});
  assert.ok(!rest.some(a=>a.type==='DECLARE_ATTACK'));
});

test('sword AI still closes for a nearby enemy that the human party actually sees',()=>{
  const {session}=mixedField({bot:[9,3],enemy:[11,3]});
  const [first]=act(session,{order:'AUTO'});
  assert.equal(first.type,'DECLARE_ATTACK');
  assert.equal(first.targetId,'patrol');
});

test('seeing a distant target does not make a long solo advance a supported strike',()=>{
  const {session,map,units,front,swordsman}=mixedField({bot:[10,3],enemy:[13,3]});
  const target=units.find(u=>u.id==='patrol');
  assert.equal(TacticalEngine.canSee(map,front,target,session.state.environmentState),true);
  assert.equal(TacticalEngine.distanceBetween(swordsman,front),2);
  const actions=act(session,{order:'AUTO'});
  assert.ok(!actions.some(a=>a.type==='DECLARE_ATTACK'&&a.targetId===target.id),JSON.stringify(actions));
  assert.equal(actions[0].type,'MOVE_UNIT');
  assert.ok(TacticalEngine.distanceBetween(actions[0],front)<2);
});

test('HOLD does not chase, but can attack an adjacent opponent before passing',()=>{
  const {session}=mixedField({bot:[10,10],enemy:[11,10]});
  const actions=act(session,{order:'HOLD'});
  assert.deepEqual(actions.map(a=>a.type),['DECLARE_ATTACK','END_TACTICAL_PHASE']);
  assert.equal(actions[0].targetId,'patrol');
  const outside=mixedField();
  assert.deepEqual(act(outside.session,{order:'HOLD'}).map(a=>a.type),['END_TACTICAL_PHASE']);
});

test('FOLLOW keeps the captain as anchor; if fallen, regroup at the surviving human',()=>{
  for(const fallen of [false,true]){
    const {session,map,units,captain,front,swordsman}=mixedField({fallen,enemy:null,partner:[10,8]});
    const step=TacticalEngine.strategicDestination(map,units,swordsman,[fallen?front:captain],
      TacticalEngine.reachable(map,units,swordsman),{goalRadius:1});
    assert.ok(step);
    const [first]=act(session,{order:'FOLLOW'});
    assert.deepEqual(first,{type:'MOVE_UNIT',unitId:swordsman.id,...step});
  }
});
