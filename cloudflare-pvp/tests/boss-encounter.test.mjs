import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {BossEncounter,MonsterDatabase} from '../../js/monster-database.js';
import {NeutralActorEngine as Neutral} from '../../js/neutral-actor-engine.js';
import {BattleSetupEngine} from '../../js/battle-setup-engine.js';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';

const TEAM={PLAYER:'P',ENEMY:'E',NEUTRAL:'N'};
const deck=Array(20).fill('imperial_swordsman_card');
const seed=4451;
const opts={stageId:'versus_core_battle',TEAM};
function fixture(trial=true){return BattleSetupEngine.create({...opts,battleSetup:{seed,mapTheme:'VOLCANO',deck,enemyDeck:deck,bossTrial:trial}});}
function setupGame(trial=true){
  let game=createOpeningGame({decks:[deck,deck],serverSeed:seed});
  game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
  game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
  const world=fixture(trial);
  game.battlefield={...game.battlefield,map:world.map,cores:world.cores,deploymentPoints:world.stage.deploymentPoints,meta:world.stage.generatedBattlefield};
  game.units=world.units;
  game.environmentState=world.environmentState;
  beginCanonicalPlayerCardPhase(game);
  return {game,boss:game.units.find(u=>u.boss)};
}
function add(game,engine,boss,points=[{team:'P',x:boss.x-1,y:boss.y+1},{team:'E',x:boss.x+4,y:boss.y+1}]){
 return points.map(({team,x,y},i)=>{
  const soldier=engine.unitRuntime.create({id:'troop'+i,team,characterId:'imperial_swordsman',x,y,map:game.battlefield.map});
  game.units.push(soldier);return soldier;
 });
}
function plan(game,boss,engine,round){return Neutral.planBossAction({map:game.battlefield.map,units:game.units,
 unit:boss,round,runtime:engine.unitRuntime,environmentState:game.environmentState,random:()=>.5});}

test('4×4 boss only spawns via authored test encounter, and scenario size minimum uses official presets',()=>{
 const normal=fixture(false),world=fixture();
 assert.equal(normal.units.length,0);
 assert.equal(world.units.length,1);
 const [boss]=world.units, cells=TacticalEngine.occupiedCells(boss);
 assert.equal(cells.length,16);
 assert.deepEqual(TacticalEngine.footprintOf(boss),{width:4,height:4});
 assert.ok(cells.every(({x,y})=>TacticalEngine.occupantAt(world.units,x,y)?.id===boss.id));
 assert.equal(EncounterEngine.create().definitions.find(d=>d.monsterId==='boss_trial_treant'),undefined);
 for(const id of ['SMALL','MEDIUM','LARGE','XLARGE']){
  assert.equal(MapGenerator.supportsLargeScenario(MapGenerator.SIZE_PRESETS[id]),['LARGE','XLARGE'].includes(id));
 }
 assert.throws(()=>BattleSetupEngine.create({...opts,battleSetup:{seed,deck,mapSize:'MEDIUM',bossTrial:true}}),/大型火山/);
});

test('boss tracks only real damage; broken part disables official skill and phase keeps its action budget after clone',()=>{
 const {game,boss}=setupGame();
 withCanonicalEngines(game,engine=>{
  const [west,east]=add(game,engine,boss);
  const weakSkill=SkillDatabase.get('treant_root_snare');
  assert.equal(engine.unitRuntime.canUseSkill(boss,weakSkill),true);
  engine.effect.applyDamage(boss,1,{source:east});
  assert.equal(BossEncounter.threat(boss,east),1);
  assert.equal(boss.boss.parts[1].hp,34);
  const change=engine.effect.applyDamage(boss,40,{source:west});
  assert.equal(BossEncounter.threat(boss,west),40);
  assert.equal(change.bossChange.broken,'west_roots');
  assert.equal(engine.unitRuntime.canUseSkill(boss,weakSkill),false);
  const phaseDamage=Math.max(1,Math.ceil(boss.hp-boss.character.combat.hp*.65));
  engine.effect.applyDamage(boss,phaseDamage);
  assert.equal(BossEncounter.phase(boss).id,'FRENZY');
  const queue=[];
  Neutral.finishAction(boss,1,queue);
  assert.deepEqual(queue,[boss]);
  const copy=structuredClone(boss);
  assert.equal(Neutral.availableActors([copy],1).length,1);
  Neutral.finishAction(copy,1,[]);
  assert.equal(copy.neutralActionRound,1);
  assert.equal(Neutral.availableActors([copy],1).length,0);
  assert.equal(Neutral.availableActors([copy],2).length,1);
 });
});

test('warning is a cell, retains no target or threat ID, and consumed slot misses if the target moves',()=>{
 const {game,boss}=setupGame();
 withCanonicalEngines(game,engine=>{
  const [west,east]=add(game,engine,boss);
  engine.effect.applyDamage(boss,4,{source:east});
  const first=plan(game,boss,engine,1);
  assert.equal(first?.type,'WARNING');
  assert.equal(first.warning.x,east.x);
  assert.deepEqual(Object.keys(first.warning).sort(),['resolveRound','skillId','x','y']);
  const fallback=plan(game,boss,engine,1);
  assert.equal(fallback?.type,'ATTACK');
  assert.equal(fallback.skill.id,'treant_smash');
  assert.deepEqual(boss.boss.warning,first.warning);
  east.y-=2;
  assert.equal(plan(game,boss,engine,2)?.type,'MISSED');
  assert.equal(boss.boss.warning,null);
  const renewed=plan(game,boss,engine,3);
  assert.equal(renewed?.type,'WARNING');
  const action=plan(game,boss,engine,4);
  assert.equal(action?.type,'ATTACK');
  assert.ok([west.id,east.id].includes(action.target.id));
 });
});

test('invalid or overlapping authoring geometry is rejected, never silently normalized into another part',()=>{
 const profile=structuredClone(MonsterDatabase.get('boss_trial_treant'));
 profile.id='invalid_fixture';
 profile.boss.parts[1].cells=profile.boss.parts[0].cells;
 assert.throws(()=>MonsterDatabase.register(profile),/INVALID_BOSS_PART_CELL/);
});

test('headless real turn, public warning, and independent private threat',()=>{
  const {game,boss}=setupGame();
  withCanonicalEngines(game,engine=>{
    const [west,east]=add(game,engine,boss);
    engine.effect.applyDamage(boss,1,{source:east});
    engine.effect.applyDamage(boss,2,{source:west});
  });
  for(const [type,seat] of [['END_CARD_PHASE',0],['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1]]){
    assert.ok(resolveCanonicalPlayerCommand(game,{type},seat).accepted,type);
  }
  assert.equal(game.round,2);
  assert.ok(boss.boss.warning);
  const snap=projectCanonicalRendererSnapshot(game,0,10);
  assert.ok(snap.units.find(u=>u.id===boss.id)?.boss);
  assert.equal(JSON.stringify(snap).includes('"threat"'),false);
  assert.ok(snap.map.tiles.some(t=>t.activeFields?.some(f=>f.kind==='boss-warning')));
});

test('red dragon uses all 16 cells, real flight phase, flight shutdown, and skill disable from wing damage',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  assert.equal(boss.character.id,'ancient_red_dragon');
  assert.equal(TacticalEngine.occupiedCells(boss).length,16);
  assert.equal(boss.verticalState.mode,'GROUND');
  const [soldier]=add(game,engine,boss,[{team:'P',x:boss.x-1,y:boss.y+1}]);
  engine.effect.applyDamage(boss,Math.ceil(boss.character.combat.hp*.33));
  assert.equal(BossEncounter.phase(boss).id,'AIRBORNE');
  const map=game.battlefield.map,units=game.units;
  assert.equal(Neutral.syncBossFlight({map,units,unit:boss}),'FLYING');
  assert.ok(boss.z>TacticalEngine.elevation(TacticalEngine.tile(map,boss.x,boss.y)));
  assert.equal(engine.unitRuntime.canUseSkill(boss,SkillDatabase.get('red_dragon_wing')),true);
  TacticalEngine.setFacing(boss,"N");
  engine.effect.applyDamage(boss,boss.boss.parts.find(p=>p.id==='wings').hp,
    {source:soldier,targetCell:{x:boss.x,y:boss.y+1}});
  assert.equal(engine.unitRuntime.canUseSkill(boss,SkillDatabase.get('red_dragon_wing')),false);
  assert.equal(Neutral.syncBossFlight({map,units,unit:boss}),'GROUND');
 });
});

test('headless dragon resolves the same serialized area that was announced, including a different soldier entering it',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 let primed,alternate;
 withCanonicalEngines(game,engine=>{
   [primed,alternate]=add(game,engine,boss,[{team:'P',x:boss.x-1,y:boss.y+1},{team:'E',x:boss.x+4,y:boss.y+2}]);
   engine.effect.applyDamage(boss,1,{source:primed});
 });
 function endRound(){
   for(const [type,seat] of [['END_CARD_PHASE',0],['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1]])
     assert.ok(resolveCanonicalPlayerCommand(game,{type},seat).accepted,type);
 }
 endRound();
 const saved=structuredClone(boss.boss.warning);
 assert.equal(saved?.skillId,'red_dragon_breath');
 assert.ok(saved.cells.length>1);
 const snap=projectCanonicalRendererSnapshot(game,0,10);
 assert.ok(snap.map.tiles.filter(t=>t.activeFields?.some(f=>f.kind==='boss-warning')).length>1);
 const map=game.battlefield.map;
 primed.x=boss.x+4;primed.y=boss.y+1;
 VerticalMobilityEngine.syncUnit(primed,TacticalEngine.tile(map,primed.x,primed.y));
 alternate.x=saved.x;alternate.y=saved.y;
 VerticalMobilityEngine.syncUnit(alternate,TacticalEngine.tile(map,alternate.x,alternate.y));
 const safeHp=primed.hp,hitHp=alternate.hp;
 endRound();
 assert.equal(boss.boss.warning,null);
 assert.equal(primed.hp,safeHp);
 assert.ok(alternate.hp<hitHp);
});

test('dragon phases author distinct fan, wing shock and three-cell tail warnings on the shared geometry',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  add(game,engine,boss,[{team:'P',x:boss.x-1,y:boss.y+1}]);
  const map=game.battlefield.map,units=game.units;
  const breath=plan(game,boss,engine,1);
  assert.equal(breath.warning.skillId,'red_dragon_breath');
  assert.ok(breath.warning.cells.every(cell=>cell.x<boss.x));
  assert.ok(breath.warning.cells.length>5);
  boss.boss.warning=null;
  engine.effect.applyDamage(boss,Math.ceil(boss.character.combat.hp*.33));
  Neutral.syncBossFlight({map,units,unit:boss});
  const wing=plan(game,boss,engine,2);
  assert.equal(wing.warning.skillId,'red_dragon_wing');
  assert.equal(wing.warning.cells.length,5);
  boss.boss.warning=null;
  engine.effect.applyDamage(boss,Math.ceil(boss.character.combat.hp*.36));
  Neutral.syncBossFlight({map,units,unit:boss});
  const tail=plan(game,boss,engine,3);
  assert.equal(tail.warning.skillId,'red_dragon_tail');
  assert.equal(tail.warning.cells.length,3);
  assert.equal(new Set(tail.warning.cells.map(cell=>cell.x)).size,1);
 });
});
