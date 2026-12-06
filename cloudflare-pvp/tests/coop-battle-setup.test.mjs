import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import "../../js/objective-engine.js";
import {BattleSetupEngine} from '../../js/battle-setup-engine.js';
import {createUnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {PVP_STAGE_ID} from '../src/pvp-battlefield.mjs';
import {DeploymentEngine} from '../../js/deployment-engine.js';
import {NeutralActorEngine} from '../../js/neutral-actor-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';

const ids=['livia_card','ophi_card','colin_card','seraphina_card'];
function setup(partySize,partyCards=ids.slice(0,partySize),mapSize='LARGE'){
 return BattleSetupEngine.create({stageId:PVP_STAGE_ID,TEAM:{PLAYER:'P',ENEMY:'E'},
   battleSetup:{scenario:{mode:'PVE_COOP',mapSize,partySize},seed:85122,partyCards},
   unitRuntime:createUnitRuntimeEngine()});
}
for(const partySize of [1,2,3,4])test(`co-op shared setup for ${partySize} with canonical cards and encounter`,()=>{
 const world=setup(partySize),loaded=structuredClone(world);
 const roster=loaded.units.filter(u=>u.team==='P');
 assert.deepEqual(roster.map(u=>u.id),loaded.stageState.coopParty.unitIds);
 assert.deepEqual(roster.map(u=>u.cardId),ids.slice(0,partySize));
 assert.equal(new Set(roster.map(u=>`${u.x},${u.y}`)).size,partySize);
 assert.ok(roster.every(u=>DeploymentEngine.area(loaded.stage,'PLAYER').some(cell=>cell.x===u.x&&cell.y===u.y)));
 assert.equal(loaded.stageState.expedition.section,'MAZE');
 assert.equal(loaded.stageState.expedition.clearIds.length,2);
 assert.ok(loaded.encounterState.definitions.every(d=>d.monsterId!=='ancient_red_dragon'));
 assert.equal(loaded.units.some(u=>u.boss),false);
 assert.equal(loaded.map.width,16);assert.equal(loaded.map.height,12);
 assert.equal(loaded.map.dungeon.interior,true);
 assert.ok(loaded.map.tiles.filter(t=>t.terrain==="WALL").length>loaded.map.width);
 assert.equal(loaded.cardState.zones.deck.length,0);assert.equal(loaded.enemyCardState.zones.hand.length,0);
 assert.equal(loaded.units.some(u=>u.team==='E'),false);
 assert.equal(loaded.stageState.bossVictoryEncounter,undefined);
 assert.deepEqual(setup(partySize).stageState.coopParty,loaded.stageState.coopParty);
});
test('co-op shared setup rejects illegitimate roster/size and uses canonical XLARGE',()=>{
 assert.throws(()=>setup(2,['livia_card']),/INVALID_COOP_ROSTER/);
 assert.throws(()=>setup(2,['livia_card','ophi_eagle_card']),/INVALID_COOP_ROSTER/);
 assert.throws(()=>setup(1,ids.slice(0,1),'MEDIUM'),/INVALID_COOP_MATCH/);
 const {map}=setup(4,ids,'XLARGE');
 assert.equal(map.width,20);assert.equal(map.height,14);
});

test('one cleared branch opens the portal only after patrol, guard, ambush and reinforcement',()=>{
 const {map,units,stageState}=setup(4);
 const context={map,units,createUnit:(id,team,characterId,x,y)=>createUnitRuntimeEngine().create({id,team,characterId,x,y,map})};
 const wave=stageState.encounterState.definitions.find(d=>d.trigger.type==='TILE_ENTER');
 const enter=()=>EncounterEngine.trigger(stageState.encounterState,{type:'TILE_ENTER',team:'PLAYER',...wave.trigger.tiles[0]},context);
 const advance=()=>EncounterEngine.trigger(stageState.encounterState,{type:'ENCOUNTER_PROGRESS'},context);
 const ready=()=>BattleSetupEngine.expeditionPortal(stageState,map,units)?.ready;
 assert.equal(ready(),false);
 const branch=stageState.expedition.branchClearIds[0];
 assert.ok(units.some(u=>u.encounterId===branch[0]&&u.encounterRoute?.kind==='PATROL'));
 assert.ok(units.some(u=>u.encounterId===branch[1]&&u.encounterRoute?.kind==='GUARD'));
 assert.equal(units.some(u=>u.encounterId===wave.id),false);
 const first=enter();assert.equal(first.length,2);
 first[0].alive=false;assert.deepEqual(advance(),[]);assert.equal(ready(),false);
 first[1].alive=false;
 const second=advance();assert.equal(second.length,2);
 assert.equal(ready(),false);
 for(const u of second)u.alive=false;
 assert.equal(ready(),false);
 for(const id of branch.slice(0,2))units.find(u=>u.encounterId===id).alive=false;
 assert.equal(ready(),true);
 assert.ok(units.some(u=>u.alive&&stageState.expedition.branchClearIds[1].includes(u.encounterId)));
 assert.ok(units.every(u=>!u.boss));
 assert.deepEqual(enter(),[]);
});

test('four compact maze/arena pairs are deterministic, isolated grids with reachable portal and legal boss footprint',()=>{
 for(const seed of [0,12,447,85122])for(const size of ['LARGE','XLARGE'])for(let leg=0;leg<4;leg++){
  const opts={seed,size,leg,bossFootprint:leg>=2?4:2};
  const maze=MapGenerator.generateExpeditionSegment({...opts,section:'MAZE'});
  const arena=MapGenerator.generateExpeditionSegment({...opts,section:'ARENA'});
  assert.notEqual(maze.id,arena.id);
  assert.deepEqual(maze,MapGenerator.generateExpeditionSegment({...opts,section:'MAZE'}));
  assert.ok(maze.width<=20&&maze.height<=14&&arena.width<maze.width);
  assert.ok(maze.tiles.some(t=>t.lavaDepth>0)&&maze.tiles.some(t=>t.terrain==='WALL'));
  assert.equal(maze.dungeon.bossAnchor,null);
  assert.ok(maze.dungeon.chests.length>1);
  for(const map of [maze,arena]){
   assert.equal(TacticalEngine.tile(map,map.dungeon.start.x,map.dungeon.start.y).terrain,'HIGH_GROUND');
   assert.equal(TacticalEngine.tile(map,map.dungeon.exit.x,map.dungeon.exit.y).terrain,'HIGH_GROUND');
   assert.equal(map.dungeon.roster.length,4);
  }
  const {x,y}=arena.dungeon.bossAnchor;
  for(let dy=0;dy<opts.bossFootprint;dy++)for(let dx=0;dx<opts.bossFootprint;dx++){
   const tile=TacticalEngine.tile(arena,x+dx,y+dy);
   assert.equal(tile.terrain,'HIGH_GROUND');assert.equal(tile.lavaDepth,undefined);
  }
 }
});

test('resident patrol follows its authored dry loop and guard does not leave its anchor',()=>{
 const {map,units,environmentState}=setup(1);
 const residents=units.filter(u=>u.team==='N');
 const patrol=residents.find(u=>u.encounterRoute.kind==='PATROL');
 const guard=residents.find(u=>u.encounterRoute.kind==='GUARD');
 const initial={x:patrol.x,y:patrol.y};
 assert.equal(patrol.encounterRoute.index,0);
 const steps=NeutralActorEngine.chooseMove({map,units:residents,unit:patrol,environmentState});
 assert.ok(steps.length);
 assert.equal(patrol.encounterRoute.index,1);
 assert.deepEqual({x:steps.at(-1).x,y:steps.at(-1).y},patrol.encounterRoute.points[1]);
 assert.ok(steps.every(p=>!TacticalEngine.tile(map,p.x,p.y).lavaDepth));
 const copy=structuredClone(patrol);
 Object.assign(copy,patrol.encounterRoute.points[1]);
 const afterReconnect=NeutralActorEngine.chooseMove({map,units:[copy,...residents.filter(u=>u!==patrol)],unit:copy,environmentState});
 assert.ok(afterReconnect.length);
 assert.equal(copy.encounterRoute.index,2);
 assert.notDeepEqual({x:afterReconnect.at(-1).x,y:afterReconnect.at(-1).y},initial);
 const [human]=units;
 const adjacent=[[1,0],[-1,0],[0,1],[0,-1]]
   .map(([x,y])=>TacticalEngine.tile(map,guard.x+x,guard.y+y))
   .find(tile=>tile?.terrain==='HIGH_GROUND'&&!tile.lavaDepth&&!TacticalEngine.occupantAt(residents,tile.x,tile.y));
 assert.ok(adjacent);
 const intruder={...human,x:adjacent.x,y:adjacent.y};
 assert.deepEqual(NeutralActorEngine.chooseMove({map,units:[...residents,intruder],unit:guard,environmentState}),[]);
});
