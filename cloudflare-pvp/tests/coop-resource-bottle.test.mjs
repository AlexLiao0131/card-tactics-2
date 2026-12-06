import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {cooperativeTacticalCore as core,initializeCooperativeBattle} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {rendererEnvelopeForSeat} from '../src/pvp-render-snapshot-transport.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {ItemInventoryEngine} from '../../js/item-inventory-engine.js';
import {ItemRuntimeEngine} from '../../js/item-runtime-engine.js';
import {ItemDatabase} from '../../js/item-database.js';
import {ResourceEngine} from '../../js/resource-engine.js';

const itemId='expedition_resource_bottle', source='EXPEDITION_DEFEAT';
function fixture(partyCards=['leon_card','ophi_card']){
  const state=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'XLARGE',partySize:2},
    serverSeed:1288947316,partyCards});
  let session=createAuthoritySession({core,initialState:state}),serial=0;
  const act=(seat,action)=>{
    const receipt=commitAuthorityCommand({session,core,seat,envelope:{protocol:PVP_COMMAND_PROTOCOL,
      baseRevision:session.revision,commandId:`resource-bottle-${++serial}`,action}});
    session=receipt.nextSession;
    return receipt;
  };
  act(0,{type:'BEGIN_BATTLE'});
  const finish=(seat)=>{
    act(seat,{type:'END_TACTICAL_PHASE'});
    let count=0;
    while(session.state.pendingAttack?.coopDefenderSeat!=null){
      assert.ok(++count<12,'neutral reaction terminates');
      act(core.activeSeat(session.state),{type:'REACT_ATTACK',reaction:'ACCEPT'});
    }
  };
  return{act,finish,state:()=>session.state,unit:i=>session.state.units.find(u=>u.id===`party_${i}`),
    marker:id=>rendererEnvelopeForSeat({session,seat:0,matchId:'ABCDEFGH'}).snapshot.map.objects.find(o=>o.id===`ground_${id}`)};
}

for(const [branch,choice] of [['cinder_shore','CLASS'],['broken_terrace','MP']])test(`${branch}: authored guard drops a bottle through command defeat, pickup, transfer and ${choice} use`,()=>{
  const f=fixture(),game=f.state();
  const carriers=game.units.filter(u=>u.encounterDefeatItemId===itemId);
  assert.equal(carriers.length,2);
  const guard=carriers.find(u=>u.encounterId===`leg_0_${branch}_guard`);
  assert.ok(guard);
  assert.ok(guard.alive);
  // Use deterministic test positions and low remaining HP, not a synthetic death event.
  const map=game.battlefield.map;
  const tile=TacticalEngine.tile(map,guard.x,guard.y);
  const neighbor=map.tiles.find(t=>Math.abs(t.x-tile.x)+Math.abs(t.y-tile.y)===1&&
    t.elevation===tile.elevation&&t.terrain!=='WALL'&&!t.lavaDepth&&!TacticalEngine.occupantAt(game.units,t.x,t.y));
  assert.ok(neighbor);
  Object.assign(f.unit(0),{x:neighbor.x,y:neighbor.y,facing:TacticalEngine.facingToward(neighbor,tile)});
  Object.assign(guard,{hp:1,effects:[]});
  f.act(0,{type:'DECLARE_ATTACK',attackerId:f.unit(0).id,targetId:guard.id,skillId:'leon_slash'});
  assert.equal(f.state().units.find(u=>u.id===guard.id).alive,false);
  const drops=f.state().battleGroundItems.filter(i=>i.itemId===itemId);
  assert.equal(drops.length,1);
  const [drop]=drops;
  assert.deepEqual([drop.x,drop.y,drop.source,drop.owned],[tile.x,tile.y,source,false]);
  assert.equal(f.marker(drop.id)?.type,'EXPEDITION_GROUND_ITEM');
  // Pass Ophi's first turn so Leon can pick it up, and take the second
  // interaction on his next turn, just as with existing ground items.
  f.finish(1);
  f.act(0,{type:'MOVE_UNIT',unitId:f.unit(0).id,x:tile.x,y:tile.y});
  f.act(0,{type:'PICKUP_BATTLE_ITEM',unitId:f.unit(0).id,groundId:drop.id});
  assert.ok(!f.state().battleGroundItems.some(i=>i.id===drop.id));
  assert.ok(!f.marker(drop.id));
  assert.ok(f.unit(0).inventory.some(i=>i.id===drop.id&&i.owned===false));
  f.finish(0);
  f.finish(1);
  Object.assign(f.unit(1),{x:neighbor.x,y:neighbor.y});
  if(choice==='MP')ResourceEngine.changeMana(f.unit(1),-40);
  const beforeMana=f.unit(1).mana;
  ResourceEngine.set(f.unit(1),'forestSoul',0);
  f.act(0,{type:'TRANSFER_BATTLE_ITEM',unitId:f.unit(0).id,targetUnitId:f.unit(1).id,payloadId:drop.id});
  f.finish(0);
  const actor=f.unit(1),command={type:'USE_BATTLE_ITEM',unitId:actor.id,payloadId:drop.id};
  assert.equal(ItemRuntimeEngine.useChoices(actor,drop.id).find(c=>c.id===choice).usable,true);
  assert.throws(()=>f.act(1,command));
  assert.throws(()=>f.act(1,{...command,effectId:'forestSoul'}));
  assert.ok(f.unit(1).inventory.some(i=>i.id===drop.id));
  f.act(1,{...command,effectId:choice});
  const options=ItemDatabase.get(itemId).use.choices;
  assert.equal(f.unit(1).resources.forestSoul.value,choice==='CLASS'?options.CLASS.amounts.forestSoul:0);
  assert.equal(f.unit(1).mana,beforeMana+(choice==='MP'?options.MP.amount:0));
  assert.throws(()=>f.act(1,{...command,effectId:choice}));
  assert.ok(!f.unit(1).inventory.some(i=>i.id===drop.id));
  assert.equal(ItemInventoryEngine.stashCount(itemId),0);
});

test('an already claimed cave map cannot pay a second resource bottle even with both guards eligible',()=>{
  const {state,unit}=fixture(),g=state();
  const guards=g.units.filter(u=>u.encounterDefeatItemId===itemId);
  assert.equal(guards.length,2);
  const {groundItems}=ItemInventoryEngine.withBattleGroundState([],()=>withCanonicalEngines(g,()=>{
    for(const guard of guards)RewardEngine.resolveDefeat(guard,unit(0));
  }));
  assert.equal(groundItems.filter(i=>i.itemId===itemId).length,1);
});

test('bottle excludes unsupported resources, caps declared meters, and cannot be bought or prepared',()=>{
  assert.deepEqual(ItemInventoryEngine.buy(itemId),{ok:false,reason:'ITEM_NOT_FOR_SALE'});
  assert.equal(ItemInventoryEngine.grant(itemId,1),0);
  assert.equal(ItemInventoryEngine.makePayload(itemId,{owned:true,source}),null);
  assert.equal(ItemInventoryEngine.validateMatchPreparation([],{stash:{[itemId]:1},loadouts:{}}).reason,'INVALID_ITEM_STASH');
  const f=fixture(['ophi_card','magda_card']);
  withCanonicalEngines(f.state(),()=>{
    const ophi=f.unit(0),magda=f.unit(1);
    const bottle=ItemRuntimeEngine.addItem(ophi,itemId,{source});
    assert.ok(bottle);
    assert.equal(ItemRuntimeEngine.canUse(ophi,bottle.id,'MP'),false);
    assert.equal(ItemRuntimeEngine.use(ophi,bottle.id,'MP').ok,false);
    ResourceEngine.set(ophi,'forestSoul',ophi.resources.forestSoul.max-1);
    assert.equal(ItemRuntimeEngine.use(ophi,bottle.id,'CLASS').results[0].amount,1);
    assert.equal(ophi.resources.forestSoul.value,ophi.resources.forestSoul.max);
    const magdaBottle=ItemRuntimeEngine.addItem(magda,itemId,{source});
    const before=magda.resources.rage.value;
    assert.equal(ItemRuntimeEngine.canUse(magda,magdaBottle.id,'MP'),false);
    assert.equal(ItemRuntimeEngine.use(magda,magdaBottle.id,'CLASS').ok,true);
    assert.equal(magda.resources.rage.value,before+ItemDatabase.get(itemId).use.choices.CLASS.amounts.rage);
    assert.equal('forestSoul' in magda.resources,false);
    assert.equal(ItemInventoryEngine.stashCount(itemId),0);
  });
});
