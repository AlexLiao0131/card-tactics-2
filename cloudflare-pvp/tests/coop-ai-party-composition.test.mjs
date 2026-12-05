import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createRoom,joinRoom,setPartyCharacter,setReady,allReady,roomView,seatForToken} from '../src/room-model.mjs';
import {cooperativeTacticalCore as core,initializeCooperativeBattle,advanceCooperativeAiTurns} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';

function lobby(partySize=4,humanSeats=2){
 const scenario={mode:'PVE_COOP',mapSize:'LARGE',partySize,...(humanSeats===1?{partner:'AI'}:humanSeats===partySize?{}:{humanSeats})};
 const room=createRoom({code:'ABCDEFGH',name:'host',tokenHash:'owner',now:1,scenario});
 for(let i=1;i<humanSeats;i++)joinRoom(room,{name:'human'+i,tokenHash:'human-token-'+i});
 return room;
}
const aiCards=room=>room.seats.filter(s=>s?.ai).map(s=>s.characterCardId);
test('mixed party fills defense and sustain first, then recomputes when a human changes class',()=>{
 const room=lobby();
 setPartyCharacter(room,0,'livia_card');setPartyCharacter(room,1,'leon_card');
 assert.deepEqual(aiCards(room),['colin_card','church_saint_card']);
 setPartyCharacter(room,1,'colin_card');
 assert.deepEqual(aiCards(room),['church_saint_card','imperial_swordsman_card']);
 setPartyCharacter(room,0,'church_saint_card');
 assert.deepEqual(aiCards(room),['ophi_card','imperial_swordsman_card']);
 assert.equal(room.seats[1].characterCardId,'colin_card');
 const publicRoom=roomView(room,[0,1]);
 assert.ok(publicRoom.seats[2].name.includes('奧菲'));
 assert.equal(publicRoom.seats[2].characterCardId,undefined);
 assert.equal(seatForToken(room,'human-token-1'),1);
 setReady(room,0,true);setReady(room,1,true);
 assert.equal(allReady(room),true);
 room.phase='PLAYER_TACTICAL_PHASE';
 assert.throws(()=>setPartyCharacter(room,0,'livia_card'),/BAD_COOP_SEAT/);
 assert.deepEqual(aiCards(room),['ophi_card','imperial_swordsman_card']);
});
test('solo tank gets healing and two distinct damage roles; all-human rooms stay untouched',()=>{
 const room=lobby(4,1);
 setPartyCharacter(room,0,'colin_card');
 assert.deepEqual(aiCards(room),['church_saint_card','ophi_card','imperial_swordsman_card']);
 assert.equal(new Set(room.seats.map(seat=>seat.characterCardId)).size,4);
 const human=lobby(2,2);
 setPartyCharacter(human,0,'livia_card');setPartyCharacter(human,1,'livia_card');
 assert.deepEqual(aiCards(human),[]);
 assert.deepEqual(human.seats.map(seat=>seat.characterCardId),['livia_card','livia_card']);
});
function partyTurn({injured,order}){
 const room=lobby(2,1);setPartyCharacter(room,0,'colin_card');setReady(room,0,true);
 assert.deepEqual(aiCards(room),['church_saint_card']);
 const state=initializeCooperativeBattle({scenario:room.scenario,serverSeed:2112,partyCards:room.seats.map(s=>s.characterCardId)});
 const initial=createAuthoritySession({core,initialState:state});
 function send(session,action){
   return commitAuthorityCommand({session,core,seat:0,envelope:{protocol:PVP_COMMAND_PROTOCOL,
     baseRevision:session.revision,commandId:'role-test-'+session.revision,action}}).nextSession;
 }
 const session=send(initial,{type:'BEGIN_BATTLE'});
 const [tank,healer]=session.state.units;
 if(injured)tank.hp=Math.floor(tank.character.combat.hp/3);
 const hpBefore=tank.hp,mpBefore=healer.mana;
 const afterHuman=send(session,{type:'END_TACTICAL_PHASE'});
 const steps=advanceCooperativeAiTurns(afterHuman,{order});
 assert.ok(steps.length);
 const actions=steps.at(-1).receipts.filter(r=>r.seat===1).map(r=>JSON.parse(r.fingerprint).action);
 return {actions,steps,hpBefore,mpBefore,tankId:tank.id,healerId:healer.id};
}
test('the drafted healer actually heals the wounded teammate through the native authority command',()=>{
 const {actions,steps,hpBefore,mpBefore,tankId,healerId}=partyTurn({injured:true,order:'HOLD'});
 assert.deepEqual(actions[0],{type:'CAST_EFFECT_SKILL',unitId:healerId,targetId:tankId,skillId:'saint_hero_heal'});
 const committed=steps[0].state;
 assert.ok(committed.units.find(u=>u.id===tankId).hp>hpBefore);
 assert.ok(committed.units.find(u=>u.id===healerId).mana<mpBefore);
 assert.ok(!actions.some(a=>a.type==='MOVE_UNIT'));
});
test('the drafted healer does not waste a cast when the party is healthy',()=>{
 const {actions}=partyTurn({injured:false,order:'HOLD'});
 assert.ok(!actions.some(a=>a.type==='CAST_EFFECT_SKILL'));
});
