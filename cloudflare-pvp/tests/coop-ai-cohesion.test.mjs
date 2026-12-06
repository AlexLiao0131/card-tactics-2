import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore as core,advanceCooperativeAiTurns} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';

// Start the actual mixed-player authority session; the specific encounter
// positions are isolated fixtures, but attacks, paths and turns are canonical.
function mixedField({leader=[7,3],partner=[8,3],bot=[10,10],enemy=[12,10],fallen=false}={}){
  const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'XLARGE',partySize:4,humanSeats:2},
    serverSeed:3060,partyCards:['livia_card','colin_card','ophi_card','imperial_swordsman_card']});
  const envelope={protocol:PVP_COMMAND_PROTOCOL,baseRevision:0,commandId:'cohesion-begin',action:{type:'BEGIN_BATTLE'}};
  const session=commitAuthorityCommand({session:createAuthoritySession({initialState:game,core}),
    seat:0,core,envelope}).nextSession;
  const state=session.state,map=state.battlefield.map;
  // This isolates the selected test patrol and intentionally boxed-in route
  // from the separately tested authored residents on both active branches.
  const units=state.units=state.units.filter(unit=>!unit.encounterRoute);
  const activeIds=new Set(units.map(unit=>unit.id));
  state.stageState.encounterState.spawned=state.stageState.encounterState.spawned
    .filter(entry=>activeIds.has(entry.unitId));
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

function dryFork(){
  const fixture=mixedField({enemy:null});
  const {session,map,units,captain,front,swordsman}=fixture;
  const archer=units[2];
  for(let y=4;y<=9;y++)for(let x=6;x<=14;x++){
    const tile=TacticalEngine.tile(map,x,y);
    const dry=x>=7&&x<=13&&y>=5&&y<=8&&(y===5||y===8||x===7||x===13);
    Object.assign(tile,{terrain:dry?'HIGH_GROUND':'WALL',elevation:dry?0:2,lavaDepth:0,waterDepth:0});
  }
  map.objects=map.objects.filter(o=>!(o.x>=6&&o.x<=14&&o.y>=4&&o.y<=9));
  const put=(unit,x,y)=>{
    Object.assign(unit,{x,y});VerticalMobilityEngine.syncUnit(unit,TacticalEngine.tile(map,x,y),{mode:'GROUND'});
  };
  put(captain,13,7);put(front,10,5);put(archer,9,5);put(swordsman,7,7);
  session.state.stageState.encounterState.definitions=[];
  const route=[[7,7],[7,6],[7,5],[8,5],[9,5],[10,5],[11,5],[12,5],[13,5],[13,6],[13,7]]
    .map(([x,y])=>({x,y}));
  return {...fixture,route,put};
}

test('captain walks upper fork, swordsman follows that route rather than shorter parallel dry fork',()=>{
  const {session,map,captain,route}=dryFork();
  session.state.stageState.coopParty.formationRoute={mapId:map.id,trails:{[captain.id]:route}};
  const [first]=act(structuredClone(session),{order:'FOLLOW'});
  assert.deepEqual(first,{type:'MOVE_UNIT',unitId:'party_3',x:8,y:5});
});

test('blocked trail and burning trail both stop FOLLOW before the first unsafe or occupied step',()=>{
  for(const block of ['UNIT','LAVA']){
    const {session,map,route,captain,front,put}=dryFork();
    session.state.stageState.coopParty.formationRoute={mapId:map.id,trails:{[captain.id]:route}};
    if(block==='UNIT')put(front,7,6);
    else TacticalEngine.tile(map,7,6).lavaDepth=.2;
    assert.deepEqual(act(session,{order:'FOLLOW'}).map(a=>a.type),['END_TACTICAL_PHASE']);
  }
});

test('room records the real movement route when committed, not when previewed or cancelled',()=>{
  const {session,map,captain,front,units,swordsman,put}=dryFork();
  put(captain,7,7);put(front,13,7);put(units[2],10,5);put(swordsman,8,8);
  session.state.stageState.coopParty.activeSeat=0;
  function send(room,action){
    const result=commitAuthorityCommand({session:room,core,seat:0,envelope:{protocol:PVP_COMMAND_PROTOCOL,
      baseRevision:room.revision,commandId:'formation-route-'+room.revision,action}});
    assert.equal(result.ack.acceptedRevision,room.revision+1);
    return result.nextSession;
  }
  const command={type:'MOVE_UNIT',unitId:captain.id,x:8,y:5};
  let next=send(session,command);
  assert.equal(next.state.stageState.coopParty.formationRoute,undefined);
  next=send(next,{type:'CANCEL_MOVE',unitId:captain.id});
  assert.equal(next.state.stageState.coopParty.formationRoute,undefined);
  next=send(next,command);
  next=send(next,{type:'END_TACTICAL_PHASE'});
  assert.deepEqual(next.state.stageState.coopParty.formationRoute,{mapId:map.id,trails:{
    [captain.id]:[{x:7,y:7},{x:7,y:6},{x:7,y:5},{x:8,y:5}]
  }});
  assert.equal(core.project(next.state,1).formationRoute,undefined,'AI coordination metadata stays on the Worker');
});

function corridor({blocked,lava=false}){
  const fixture=dryFork(),{session,map,units,captain,front,swordsman,put}=fixture;
  const safe=new Set(['7,6','8,6','9,6','10,6','9,5','12,8','13,8']);
  for(let y=4;y<=9;y++)for(let x=6;x<=14;x++){
    const dry=safe.has(`${x},${y}`);
    Object.assign(TacticalEngine.tile(map,x,y),{terrain:dry?'HIGH_GROUND':'WALL',elevation:dry?0:2,
      lavaDepth:lava&&x===9&&y===5?.2:0,waterDepth:0});
  }
  put(captain,7,6);put(front,12,8);put(units[2],13,8);
  put(swordsman,blocked?8:10,6);
  session.state.stageState.coopParty.formationRoute={mapId:map.id,trails:{
    [captain.id]:[{x:10,y:6},{x:9,y:6},{x:8,y:6},{x:7,y:6}]
  }};
  return fixture;
}

test('co-op bots clear the boxed-in human’s only dry exit on their own turn',()=>{
  const {session,map,units,captain}=corridor({blocked:true});
  assert.equal(TacticalEngine.canActiveMove(map,units,captain,8,6),false);
  const steps=advanceCooperativeAiTurns(session,{order:'FOLLOW'});
  const first=steps[0];
  assert.equal(first.state.round,session.state.round);
  const after=first.state.units.find(u=>u.id===captain.id);
  assert.deepEqual([after.x,after.y],[captain.x,captain.y]);
  assert.equal(TacticalEngine.canActiveMove(map,first.state.units,after,8,6),true);
});

test('FOLLOW will not end on the last exit, or override HOLD to clear a blocked square',()=>{
  const {session}=corridor({blocked:false});
  const [first]=act(session,{order:'FOLLOW'});
  assert.equal(first.type,'MOVE_UNIT');
  assert.notDeepEqual([first.x,first.y],[8,6]);
  assert.deepEqual(act(corridor({blocked:true,lava:true}).session,{order:'HOLD'}),[{type:'END_TACTICAL_PHASE'}]);
});

test('out-of-mana healer in AUTO takes a safe allied well and actually recovers MP',()=>{
  const {session,map,captain,front,swordsman,units}=mixedField({bot:[9,3],enemy:null});
  withCanonicalEngines(session.state,engine=>{
    const healer=engine.unitRuntime.create({id:swordsman.id,team:'P',characterId:'church_saint',x:swordsman.x,y:swordsman.y,map});
    assert.ok(healer?.maxMana>0);
    healer.mana=0;
    units.splice(units.indexOf(swordsman),1,healer);
  });
  map.manaWells=[{x:9,y:4,team:'P',amount:24},{x:10,y:3,team:'E',amount:24}];
  const first=advanceCooperativeAiTurns(session,{order:'AUTO'})[0];
  const healer=first.state.units.find(u=>u.id===swordsman.id);
  assert.deepEqual([healer.x,healer.y,healer.mana],[9,4,24]);
  assert.deepEqual(first.state.battlefield.map.manaWells.map(w=>w.team),['E']);
  assert.equal(first.state.pendingMove,null,'canonical well entry commits the move');
});
