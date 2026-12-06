import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore as core} from '../src/pvp-coop-room-core.mjs';
import {projectLegalDeploymentTiles} from '../src/pvp-headless-deployment.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';

const seed=3760788781; // production layout where the boxed-in Livia used Shadow Step
const cards=['livia_card','colin_card','viola_card','church_saint_card'];
const at=(a,b)=>a.x===b.x&&a.y===b.y;
const act=(state,seat,action)=>core.reduce(state,action,{seat,revision:0,serverOwned:true});
function openGate(state){
 const branch=state.stageState.expedition.branchClearIds[0];
 for(const unit of state.units)if(branch.includes(unit.encounterId))unit.alive=false;
 for(const encounterId of branch)state.stageState.encounterState.spawned.push({encounterId,unitId:`fixture-${encounterId}`});
}
function assertArrival(state){
 const {map,deploymentPoints}=state.battlefield;
 const {heroes,support,lane}=map.dungeon.arrival;
 const party=state.stageState.coopParty.unitIds.map(id=>state.units.find(u=>u.id===id));
 const guards=state.units.filter(u=>u.alive&&u.summonerId==='party_2');
 assert.equal(guards.length,2);
 assert.ok(party.every((unit,seat)=>at(unit,heroes[seat])));
 assert.ok(guards.every(unit=>support.some(pad=>at(unit,pad))));
 assert.ok(lane.every(tile=>!TacticalEngine.occupantAt(state.units,tile.x,tile.y)));
 assert.deepEqual(deploymentPoints[0].area,support);
 for(const unit of party){
   const exit=lane.find(tile=>tile.x===unit.x+1&&tile.y===unit.y);
   assert.ok(TacticalEngine.canActiveMove(map,state.units,unit,exit.x,exit.y));
   assert.ok(TacticalEngine.pathTo(map,state.units,unit,exit.x,exit.y).length);
 }
 const cells=state.units.filter(u=>u.alive&&u.occupiesTile!==false).flatMap(u=>TacticalEngine.occupiedCells(u));
 assert.equal(new Set(cells.map(p=>`${p.x},${p.y}`)).size,cells.length);
}
for(const mapSize of ['LARGE','XLARGE'])test(`co-op ${mapSize}: 2+2 with both Felguards can leave the landing without a skill`,()=>{
 const state=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize,partySize:4,humanSeats:2},serverSeed:seed,partyCards:cards});
 act(state,0,{type:'BEGIN_BATTLE'});
 act(state,0,{type:'END_TACTICAL_PHASE'});
 act(state,1,{type:'END_TACTICAL_PHASE'});
 const opening=state.battlefield.map.dungeon.start;
 Object.assign(state.units.find(u=>u.id==="party_0"),{x:opening.x+1,y:opening.y-1});
 Object.assign(state.units.find(u=>u.id==="party_1"),{x:opening.x+1,y:opening.y+1});
 state.stageState.coopParty.generatedCardSeats[2].crystals=6; // earned crystal budget fixture
 for(let i=0;i<2;i++){
   const tile=projectLegalDeploymentTiles(state,0)[0];
   assert.ok(tile);
   act(state,2,{type:'DEPLOY_CARD',cardId:'felguard_card',x:tile.x,y:tile.y});
 }
 state.stageState.coopParty.activeSeat=0; // preceding fight/round omitted in this arrival fixture
 openGate(state);
 const lead=state.units.find(u=>u.id==='party_0');
 Object.assign(lead,state.battlefield.map.dungeon.exit);
 const mana=lead.mana,hp=lead.hp;
 act(state,0,{type:'ENTER_EXPEDITION_PORTAL',unitId:lead.id});
 assert.equal(state.stageState.expedition.section,'ARENA');
 assertArrival(state);
 assert.equal(lead.hp,hp);assert.equal(lead.mana,mana);
 const forward=state.battlefield.map.dungeon.arrival.lane.find(tile=>tile.x===lead.x+1&&tile.y===lead.y);
 assert.ok(core.project(state,0).units.find(u=>u.id===lead.id).reachableTiles.some(tile=>at(tile,forward)));
 act(state,0,{type:'MOVE_UNIT',unitId:lead.id,x:forward.x,y:forward.y});
 assert.ok(at(lead,forward));
 assert.equal(lead.mana,mana);
 if(mapSize==='LARGE'){
   // This was the live slot geometry before the new arrival layout. With
   // those positions, the real movement rule (not a mock) finds zero tiles.
   const squad=state.units.filter(u=>u.alive&&u.team==='P');
   const legacy=[[1,4],[1,5],[1,6],[1,3],[2,4],[2,5]];
   const blocked=squad.map((u,i)=>({...u,x:legacy[i][0],y:legacy[i][1],
     moved:false,acted:false,waited:false}));
   assert.equal(TacticalEngine.reachable(state.battlefield.map,blocked,blocked[0]).size,0);
 }
 // After the boss, re-use the same separated arrival policy in the next maze.
 for(const unit of state.units)if(unit.boss)unit.alive=false;
 Object.assign(lead,state.battlefield.map.dungeon.exit);
 act(state,0,{type:'ENTER_EXPEDITION_PORTAL',unitId:lead.id});
 assert.equal(state.stageState.expedition.section,'MAZE');
 assert.equal(state.stageState.expedition.leg,1);
 assertArrival(state);
});

test('the four-seat landing has room for the currently authored maximum of eight blocking summons',()=>{
 const state=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:4},serverSeed:seed,partyCards:Array(4).fill('viola_card')});
 act(state,0,{type:'BEGIN_BATTLE'});
 const {map}=state.battlefield, source=state.units[0];
 for(let seat=0;seat<4;seat++){
   const cards=globalThis.LoadoutDatabase.generatedCardsForCard(globalThis.CardDatabase.get('viola_card'));
   for(const [i,cardId] of cards.entries()){
     const card=globalThis.CardDatabase.get(cardId);
     const summon={...source,id:`arrival-${seat}-${i}`,summonerId:`party_${seat}`,cardId,
       character:globalThis.CharacterDatabase.get(card.characterId),x:map.dungeon.start.x,y:map.dungeon.start.y};
     state.units.push(summon);
   }
 }
 openGate(state);Object.assign(source,map.dungeon.exit);
 act(state,0,{type:'ENTER_EXPEDITION_PORTAL',unitId:source.id});
 const {arrival}=state.battlefield.map.dungeon;
 assert.equal(state.units.filter(u=>u.summonerId).length,8);
 assert.ok(arrival.lane.every(t=>!TacticalEngine.occupantAt(state.units,t.x,t.y)));
 assert.ok(arrival.support.every(t=>TacticalEngine.occupantAt(state.units,t.x,t.y)?.summonerId));
});
