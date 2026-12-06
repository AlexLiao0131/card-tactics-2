import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore as core} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {rendererEnvelopeForSeat} from '../src/pvp-render-snapshot-transport.mjs';

test('co-op maze uses the same existing LOS for authenticated enemy identities and the 3D scene',()=>{
 const game=initializeCooperativeBattle({
   scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:1},
   serverSeed:2112,partyCards:['colin_card']
 });
 const initial=createAuthoritySession({initialState:game,core});
 const session=commitAuthorityCommand({session:initial,seat:0,core,envelope:{
   protocol:PVP_COMMAND_PROTOCOL,baseRevision:0,commandId:'maze-intel',
   action:{type:'BEGIN_BATTLE'}
 }}).nextSession;
 const view=core.project(session.state,0);
 const {snapshot}=rendererEnvelopeForSeat({session,seat:0,matchId:'ABCDEFGH'});
 const residents=session.state.units.filter(u=>u.team==='N');
 assert.equal(residents.length,4);
 const known=new Set(view.units.map(u=>u.id));
 assert.deepEqual(snapshot.units.map(u=>u.id).sort(),view.units.map(u=>u.id).sort());
 assert.ok(residents.some(u=>known.has(u.id)&&u.encounterRoute.kind==='PATROL'),'a nearby patrol remains visible');
 assert.ok(residents.some(u=>!known.has(u.id)&&u.encounterRoute.kind==='GUARD'),'a guard behind the wall is not leaked');
 assert.ok(snapshot.map.tiles.some(tile=>!tile.atmosphericVisible));
 assert.ok(snapshot.map.tiles.some(tile=>tile.atmosphericVisible));
 assert.ok(!view.units.some(u=>u.id.match(/n_leg_0_(cinder_shore|broken_terrace)_\d+$/)),'not-yet-triggered foes have no public identity');
});
