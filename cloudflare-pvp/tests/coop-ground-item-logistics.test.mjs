import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {cooperativeTacticalCore as core, initializeCooperativeBattle} from '../src/pvp-coop-room-core.mjs';
import {rendererEnvelopeForSeat} from '../src/pvp-render-snapshot-transport.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {ItemRuntimeEngine} from '../../js/item-runtime-engine.js';

const seed=1288947316;
function fixture(){
  const state=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'XLARGE',partySize:2},
    serverSeed:seed,partyCards:['livia_card','colin_card']});
  let session=createAuthoritySession({core,initialState:state});
  let serial=0;
  const apply=(seat,action)=>{
    const receipt=commitAuthorityCommand({session,core,seat,envelope:{protocol:PVP_COMMAND_PROTOCOL,
      baseRevision:session.revision,commandId:`item-logistics-${++serial}`,action}});
    session=receipt.nextSession;
    return receipt;
  };
  const go=(seat,action)=>{
    const result=apply(seat,action);
    assert.equal(result.duplicate,false,JSON.stringify(action));
  };
  const deny=(seat,action,reason)=>assert.throws(()=>apply(seat,action),{code:reason});
  const unit=i=>session.state.units.find(u=>u.id===`party_${i}`);
  const projection=i=>core.project(session.state,i).units.find(u=>u.id===unit(i).id);
  const markers=seat=>rendererEnvelopeForSeat({session,seat,matchId:'ABCDEFGH'}).snapshot.map.objects;
  go(0,{type:'BEGIN_BATTLE'});
  return {state:()=>session.state,go,deny,unit,projection,markers};
}
const coordinates=k=>k.split(',').map(Number);
function adjacent(state,actor,{exclude=[]}={}){
  const map=state.battlefield.map;
  return map.tiles.find(t=>Math.abs(t.x-actor.x)+Math.abs(t.y-actor.y)===1&&
    t.terrain!=='WALL'&&!t.lavaDepth&&!exclude.some(a=>a.x===t.x&&a.y===t.y));
}
const at=(u,t)=>{u.x=t.x;u.y=t.y;};

test('co-op chest potion drop persists, both team views see only visible piles, other player picks up on exact tile',()=>{
  const f=fixture(),chest=Object.values(f.state().stageState.expeditionChests)
    .find(c=>c.itemId==='hp_potion_medium');
  assert.ok(chest,'first authored floor has a health potion chest');
  at(f.unit(0),chest);
  const neighbor=adjacent(f.state(),f.unit(0));assert.ok(neighbor);
  at(f.unit(1),neighbor);
  assert.ok(f.projection(0).chestChoices.some(c=>c.chestId===chest.id));
  f.go(0,{type:'OPEN_EXPEDITION_CHEST',unitId:f.unit(0).id,chestId:chest.id});
  assert.ok(!f.projection(0).chestChoices.some(c=>c.chestId===chest.id));
  const potion=f.unit(0).inventory.find(i=>i.itemId==='hp_potion_medium');
  assert.equal(potion.source,'EXPEDITION_CHEST');assert.equal(potion.owned,false);
  const drop={type:'DROP_BATTLE_ITEM',unitId:f.unit(0).id,payloadId:potion.id};
  f.deny(0,drop,'NO_INTERACTION');
  f.go(0,{type:'END_TACTICAL_PHASE'});
  f.go(1,{type:'END_TACTICAL_PHASE'});
  // Residents may legally attack near the chest before the new round.
  // Settle authoritative defender prompts rather than bypassing neutral turns.
  for(let i=0;i<f.state().units.length&&f.state().phase==='PVP_REACTION_PENDING';i++)
    f.go(core.activeSeat(f.state()),{type:'REACT_ATTACK',reaction:'ACCEPT'});
  assert.equal(f.state().phase,'PLAYER_TACTICAL_PHASE');
  assert.equal(core.activeSeat(f.state()),0);
  f.go(0,drop);
  assert.deepEqual(f.state().battleGroundItems.map(i=>[i.id,i.x,i.y]),[[potion.id,chest.x,chest.y]]);
  const map=f.state().battlefield.map;
  const hidden=map.tiles.find(t=>!TacticalEngine.teamCanSee(map,f.state().units,'P',t,f.state().environmentState));
  assert.ok(hidden,'fixture has terrain outside the shared team view');
  f.state().battleGroundItems.push({...potion,id:'hidden-potion',x:hidden.x,y:hidden.y});
  for(const seat of [0,1]){
    const objects=f.markers(seat);
    assert.deepEqual(objects.find(o=>o.id===`ground_${potion.id}`),
      {id:`ground_${potion.id}`,type:'EXPEDITION_GROUND_ITEM',x:chest.x,y:chest.y,name:'中型生命藥水',blocksMovement:false});
    assert.ok(!objects.some(o=>o.id==='ground_hidden-potion'));
  }
  const pickup={type:'PICKUP_BATTLE_ITEM',unitId:f.unit(1).id,groundId:potion.id};
  f.deny(0,pickup,'COOP_WRONG_ACTOR');
  const reachable=TacticalEngine.reachable(map,f.state().units,f.unit(0));
  const away=[...reachable.keys()].map(coordinates)
    .find(([x,y])=>Math.abs(x-chest.x)+Math.abs(y-chest.y)===1&&!TacticalEngine.tile(map,x,y)?.lavaDepth);
  assert.ok(away);
  f.go(0,{type:'MOVE_UNIT',unitId:f.unit(0).id,x:away[0],y:away[1]});
  f.go(0,{type:'END_TACTICAL_PHASE'});
  assert.deepEqual(f.projection(1).groundItemChoices,[]);
  f.deny(1,pickup,'NOT_FOUND');
  f.go(1,{type:'MOVE_UNIT',unitId:f.unit(1).id,x:chest.x,y:chest.y});
  assert.ok(f.projection(1).groundItemChoices.some(i=>i.groundId===potion.id));
  f.go(1,pickup);
  assert.ok(f.unit(1).inventory.some(i=>i.id===potion.id&&i.owned===false));
  assert.ok(!f.unit(0).inventory.some(i=>i.id===potion.id));
  assert.ok(!f.state().battleGroundItems.some(i=>i.id===potion.id));
  assert.ok(!f.markers(0).some(o=>o.id===`ground_${potion.id}`));
});

test('co-op direct transfer validates acting seat, capacity, adjacency and once-per-turn budget',()=>{
  const f=fixture(),donor=f.unit(0),recipient=f.unit(1);
  const near=adjacent(f.state(),donor);assert.ok(near);
  const potion=ItemRuntimeEngine.addItem(donor,'hp_potion_small',{source:'EXPEDITION_CHEST'});
  const command={type:'TRANSFER_BATTLE_ITEM',unitId:donor.id,payloadId:potion.id,targetUnitId:recipient.id};
  f.deny(1,command,'NOT_YOUR_TURN');
  f.deny(0,{...command,unitId:recipient.id},'COOP_WRONG_ACTOR');
  f.deny(0,{...command,targetUnitId:donor.id},'INVALID_ITEM_RECIPIENT');
  recipient.x=donor.x+2;recipient.y=donor.y;
  assert.deepEqual(f.projection(0).itemTransferTargets,[]);
  f.deny(0,command,'INVALID_TRANSFER');
  at(recipient,near);
  const prior=recipient.inventory;
  recipient.inventory=Array.from({length:ItemRuntimeEngine.capacity(recipient)},(_,i)=>
    ({id:`full-${i}`,itemId:'hp_potion_small'}));
  assert.deepEqual(f.projection(0).itemTransferTargets,[]);
  f.deny(0,command,'NO_CAPACITY');
  recipient.inventory=prior;
  assert.ok(f.projection(0).itemTransferTargets.some(i=>i.unitId===recipient.id));
  f.go(0,command);
  const transfer=f.state().lastPresentation.events.filter(e=>e.type==="ITEM_TRANSFER");
  assert.equal(transfer.length,1);assert.equal(transfer[0].unitId,donor.id);assert.equal(transfer[0].targetId,recipient.id);
  assert.equal(transfer[0].itemId,undefined);assert.equal(transfer[0].payloadId,undefined);
  assert.ok(f.unit(1).inventory.some(i=>i.id===potion.id&&i.owned===false));
  assert.ok(!f.unit(0).inventory.some(i=>i.id===potion.id));
  assert.deepEqual(f.state().battleGroundItems,[]);
  f.deny(0,command,'INVALID_TRANSFER');
});
