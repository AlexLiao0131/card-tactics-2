import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {experimentalTacticalCore,settleCanonicalPhases,beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {createAuthoritySession,commitAuthorityCommand,projectAuthoritySession} from '../src/battle-authority.mjs';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {addReserve} from './fixtures/reserve-actor.mjs';
const deck=Array(20).fill('imperial_swordsman_card');
function ready(){let g=createOpeningGame({decks:[deck,deck],serverSeed:99348});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;return g;}
function act(s,seat,action){return commitAuthorityCommand({session:s,seat,core:experimentalTacticalCore,envelope:{protocol:PVP_COMMAND_PROTOCOL,baseRevision:s.revision,commandId:`auto_phase_${s.revision+1}_0001`,action}});}
test('empty deck uses official skip crystal rule without defeating a side that still has a living troop',()=>{
 const g=ready();g.cards[0].zones.hand=[];g.cards[0].zones.deck=[];
 addReserve(g,'P');
 const n=g.cards[0].turnsStarted;
 const s=act(createAuthoritySession({initialState:g,core:experimentalTacticalCore}),0,{type:'BEGIN_BATTLE'}).nextSession;
 assert.equal(s.state.phase,'PLAYER_TACTICAL_PHASE');assert.equal(s.state.round,1);assert.equal(s.state.activeSeat,0);
 assert.equal(s.state.cards[0].turnsStarted,n);assert.equal(s.state.cards[0].crystals,s.state.cards[0].startingCrystals);assert.equal(s.state.cards[0].active,false);
 const next=act(s,0,{type:'END_TACTICAL_PHASE'}).nextSession;
 assert.equal(next.state.phase,'ENEMY_CARD_PHASE');
});
test('both completely exhausted sides settle once as a draw, not an automatic turn loop',()=>{
 const g=ready();for(const side of g.cards){side.zones.hand=[];side.zones.deck=[];}
 const s=act(createAuthoritySession({initialState:g,core:experimentalTacticalCore}),0,{type:'BEGIN_BATTLE'}).nextSession;
 assert.equal(s.state.phase,'MATCH_ENDED');assert.equal(s.state.activeSeat,null);
 for(const seat of [0,1])assert.deepEqual(projectAuthoritySession(s,seat,experimentalTacticalCore).view.matchOutcome,
   {result:'DRAW',reason:'BATTLE_EXHAUSTED'});
 assert.deepEqual(settleCanonicalPhases(s.state),[]);
});
test('auto progression waits for unresolved choice and moves only after every real actor finishes',()=>{
 const g=ready();beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const u=addReserve(g,'P');u.acted=true;u.waited=true;u.moved=true;
 for(const field of ['pendingAttack','pendingBloodMemoryChoice','pendingEnchantmentFollowup','pendingMove']){
   g[field]={};assert.deepEqual(settleCanonicalPhases(g),[]);assert.equal(g.activeSeat,0);g[field]=null;
 }
 const steps=settleCanonicalPhases(g);assert.deepEqual(steps,[{type:'END_TACTICAL_PHASE',seat:0}]);assert.equal(g.phase,'ENEMY_CARD_PHASE');
});
test('both seat card availability is authoritative, and only own available ids cross the private projection',()=>{
 const g=ready();beginCanonicalPlayerCardPhase(g);
 const s=createAuthoritySession({initialState:g,core:experimentalTacticalCore});
 const a=projectAuthoritySession(s,0,experimentalTacticalCore).view,b=projectAuthoritySession(s,1,experimentalTacticalCore).view;
 assert.deepEqual(a.own.playableCardIds,['imperial_swordsman_card']);assert.deepEqual(b.own.playableCardIds,[]);
 assert.equal('playableCardIds' in b.opponent,false);
 const e=act(act(s,0,{type:'END_CARD_PHASE'}).nextSession,0,{type:'END_TACTICAL_PHASE'}).nextSession;
 assert.equal(e.state.phase,'ENEMY_CARD_PHASE');assert.deepEqual(projectAuthoritySession(e,1,experimentalTacticalCore).view.own.playableCardIds,['imperial_swordsman_card']);
});
test('official sea sovereign deployment captures neutral encounter and awards flood card privately for either seat',()=>{
 for(const seat of [0,1]){
  const g=ready();beginCanonicalPlayerCardPhase(g);
  if(seat===1){resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);}
  const team=seat===0?'P':'E';
  if(!g.units.some(u=>u.team==='N'&&u.monsterId==='water_lurker'))withCanonicalEngines(g,e=>{
   const tile=g.battlefield.map.tiles.find(t=>globalThis.HydrologyEngine.isWater(t));assert.ok(tile);
   const unit=e.unitRuntime.create({id:'fixture_encounter',team:'N',characterId:'water_lurker',x:tile.x,y:tile.y,map:g.battlefield.map,cores:g.battlefield.cores});assert.ok(unit);delete unit._runtimeMap;unit.monsterId='water_lurker';g.units.push(unit);
  });
  g.cards[seat].zones.hand.push('nereia_card');g.cards[seat].crystals=CardDatabase.get('nereia_card').cost;
  const base=g.battlefield.deploymentPoints.find(p=>p.owner===(seat===0?'PLAYER':'ENEMY')).area[0];
  const r=resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:'nereia_card',x:base.x,y:base.y},seat);
  assert.equal(r.accepted,true);assert.ok(g.units.some(u=>u.monsterId==='water_lurker'&&u.team===team));
  assert.equal(g.cards[seat].zones.hand.filter(id=>id==='flood_card').length,1);assert.equal(g.cards[1-seat].zones.hand.includes('flood_card'),false);
  assert.ok(g.events.some(e=>e.seat===seat&&e.text.includes('遭遇獎勵')));assert.equal(g.events.some(e=>e.seat===1-seat&&e.text.includes('遭遇獎勵')),false);
 }
});
