import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {MapObjectRenderer} from '../../js/map-object-renderer.js';
import {BattleSetupEngine} from '../../js/battle-setup-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {ItemDatabase} from '../../js/item-database.js';
import {VOLCANO} from '../../js/map-database.js';

const deck=['ophi_card',...Array(19).fill('imperial_swordsman_card')];
const teams={PLAYER:'P',ENEMY:'E',NEUTRAL:'N'};
const authoredShrubs=map=>(map.objects||[]).filter(o=>o.id.startsWith('ash_shrub_'));
const key=({x,y})=>`${x},${y}`;
const distance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);

test('living foothill scrub is irregular, equally accessible and outside lava/rockfall at both official sizes',()=>{
 for(const mapSize of ['LARGE','XLARGE'])for(const seed of [2112,4451,19827]){
  const scenario={mode:'PVPVE',mapSize};
  const {map,stage,units,environmentState}=BattleSetupEngine.create({stageId:'versus_core_battle',TEAM:teams,
    battleSetup:{seed,scenario,deck,enemyDeck:deck}});
  const shrubs=authoredShrubs(map);
  assert.equal(shrubs.length,6);
  const west=shrubs.filter(s=>s.x<map.width/2);
  const east=shrubs.filter(s=>s.x>=map.width/2);
  assert.notDeepEqual(west.map(s=>`${map.width-1-s.x},${map.height-1-s.y}`).sort(),east.map(key).sort(),
    'access is mirrored, the vegetation placement is not');
  for(const side of [west,east]){
    assert.equal(side.length,3);
    assert.ok(new Set(side.map(s=>s.x)).size>1&&new Set(side.map(s=>s.y)).size>1);
  }
  for(const shrub of shrubs){
    const t=TacticalEngine.tile(map,shrub.x,shrub.y);
    assert.ok(t.basalt&&t.terrain==='HIGH_GROUND'&&!t.lavaDepth&&!t.volcanic);
    assert.equal(shrub.type,'BUSH');assert.equal(shrub.blocksMovement,false);
    assert.ok(UnitRuntimeEngine.forestSoulPlantAmount(shrub)>0);
    assert.ok(['BASALT','ASH'].includes(t.volcanicFacies));
    assert.equal(shrub.visualStyle,'VOLCANIC_SCRUB');
    assert.equal(map.objects.filter(o=>o.x===shrub.x&&o.y===shrub.y).length,1);
  }
  const deadwood=map.objects.filter(o=>o.charred);
  assert.ok(deadwood.length>0&&deadwood.every(o=>!UnitRuntimeEngine.forestSoulPlantAmount(o)));
  for(const [owner,team] of [['PLAYER','P'],['ENEMY','E']]){
    const half=shrubs.filter(s=>(s.x<map.width/2)===(team==='P'));
    const deployment=stage.deploymentPoints.find(point=>point.owner===owner).area;
    const radius=globalThis.CHARACTERS.ophi.resourceRules.forestSoul.collectionRadius;
    const available=(p)=>half.filter(o=>distance(p,o)<=radius).length;
    assert.equal(Math.max(...deployment.map(available)),2);
    const clusterTiles=map.tiles.filter(s=>available(s)===3);
    const origin=deployment.find(s=>available(s)===2&&!TacticalEngine.occupantAt(units,s.x,s.y)&&
      clusterTiles.some(cluster=>distance(s,cluster)===1&&Math.abs(TacticalEngine.tile(map,s.x,s.y).elevation-cluster.elevation)<=1));
    assert.ok(origin,'front staging placement may collect two plants and then move one tile toward the cluster');
    const actor=UnitRuntimeEngine.create({id:`Forage-${team}`,team,characterId:'ophi',...origin,map});
    const movement=TacticalEngine.movementDistances(map,units,actor,[origin]);
    assert.ok(half.every(s=>movement.has(key(s))));
    const cluster=map.tiles.find(s=>available(s)===3&&movement.has(key(s))&&distance(s,origin)===1);
    assert.ok(cluster,'all shrubs have a shared collection point one step from staging');
    Object.assign(actor,{x:cluster.x,y:cluster.y});
    const official=half.reduce((n,o)=>n+UnitRuntimeEngine.forestSoulPlantAmount(o),0);
    const cycle=actor.character.resourceRules.forestSoul.regenerationRounds;
    assert.equal(UnitRuntimeEngine.syncForestSouls(map,[actor],1,{emit:false}).length,half.length);
    assert.equal(actor.resources.forestSoul.value,official);
    assert.equal(UnitRuntimeEngine.syncForestSouls(map,[actor],cycle,{emit:false}).length,0);
    assert.equal(UnitRuntimeEngine.syncForestSouls(map,[actor],cycle+1,{emit:false}).length,half.length);
    assert.equal(actor.resources.forestSoul.value,official*2);
    assert.equal(actor.resources.forestSoul.value,SkillDatabase.get('ophi_healing_song').forestSoulCast.cost);
  }
  for(let turn=1;turn<=VOLCANO.firstEruption+VOLCANO.period;turn++){
    const events=EnvironmentEngine.advanceEnvironmentTurn(map,environmentState);
    EnvironmentEngine.tick(environmentState);
    const landslip=events.filter(e=>e.type==='MASS_FLOW'&&e.source==='VOLCANIC_ERUPTION').flatMap(e=>e.cells||e.path||[]);
    assert.ok(shrubs.every(s=>!landslip.some(p=>p.x===s.x&&p.y===s.y)&&!TacticalEngine.tile(map,s.x,s.y).lavaDepth));
  }
 }
});

test('authoritative PvPvE deployment collects live shrubs for each seat; underground bottle remains canonical',()=>{
 let state=createOpeningGame({serverSeed:4454,mapSize:'LARGE',scenario:{mode:'PVPVE',mapSize:'LARGE'},decks:[deck,deck]});
 for(const seat of [0,1])state=openingGameCore.reduce(state,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(state);
 const map=state.battlefield.map, shrubs=authoredShrubs(map);
 const cost=CardDatabase.get('ophi_card').cost;
 const advance=()=>{
   const type=state.phase.endsWith('_CARD_PHASE')?'END_CARD_PHASE':'END_TACTICAL_PHASE';
   assert.equal(resolveCanonicalPlayerCommand(state,{type},state.activeSeat).accepted,true);
 };
 for(let steps=0;steps<12&&state.cards[0].crystals<cost;steps++)advance();
 assert.equal(state.phase,'PLAYER_CARD_PHASE');assert.ok(state.cards[0].crystals>=cost);
 for(const [seat,owner] of [[0,'PLAYER'],[1,'ENEMY']]){
   for(let steps=0;steps<4&&state.activeSeat!==seat;steps++)advance();
   assert.equal(state.activeSeat,seat);assert.ok(state.cards[seat].crystals>=cost);
   const area=state.battlefield.deploymentPoints.find(p=>p.owner===owner).area;
   const radius=globalThis.CHARACTERS.ophi.resourceRules.forestSoul.collectionRadius;
   const start=area.find(p=>shrubs.filter(o=>distance(p,o)<=radius).length===2);
   assert.ok(start);
   const collected=shrubs.filter(o=>distance(start,o)<=radius).reduce((n,o)=>n+UnitRuntimeEngine.forestSoulPlantAmount(o),0);
   assert.equal(collected,2);
   const result=resolveCanonicalPlayerCommand(state,{type:'DEPLOY_CARD',cardId:'ophi_card',...start},seat);
   assert.equal(result.accepted,true);
   assert.equal(state.units.find(u=>u.team===(seat===0?'P':'E')).resources.forestSoul.value,collected);
 }
 const projected=projectCanonicalRendererSnapshot(state,0,1),visualShrubs=authoredShrubs(projected.map);
 assert.equal(visualShrubs.length,6);
 assert.ok(visualShrubs.every(o=>MapObjectRenderer.prototype.signature(o)==='BUSH:VOLCANIC_SCRUB'));
 assert.equal(MapObjectRenderer.prototype.signature({type:'BUSH'}),'BUSH');
 const maze=MapGenerator.expeditionBattlefield({size:'LARGE',seed:4451}).map;
 assert.deepEqual(authoredShrubs(maze),[]);
 const bottle=ItemDatabase.get('expedition_resource_bottle');
 assert.equal(bottle.use.choices.CLASS.amounts.forestSoul,SkillDatabase.get('ophi_healing_song').forestSoulCast.cost);
});
