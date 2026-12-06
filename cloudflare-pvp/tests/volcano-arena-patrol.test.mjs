import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {VOLCANO} from '../../js/map-database.js';

const deck=Array(20).fill('imperial_swordsman_card');
const seed=4451;
function start(size){
 const scenario={mode:'PVPVE',mapSize:size};
 let game=createOpeningGame({serverSeed:seed,mapSize:size,scenario,decks:[deck,deck]});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=game.battlefield.map,boss=game.units.find(u=>u.monsterId==='ancient_red_dragon');
 assert.ok(boss?.boss?.arenaPatrol);
 const units=withCanonicalEngines(game,({unitRuntime})=>['P','E'].map((team,seat)=>unitRuntime.create({
   id:'raid-fixture-'+team,team,characterId:'imperial_swordsman',
   x:seat===0?0:map.width-1,y:map.height/2-1,map})));
 game.units.push(...units);
 beginCanonicalPlayerCardPhase(game);
 return {game,boss,map,units};
}
function step(game){
 for(const [type,seat] of [['END_CARD_PHASE',0],['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1]])
  assert.ok(resolveCanonicalPlayerCommand(game,{type},seat).accepted,`${type} seat ${seat} r${game.round}`);
}
const pos=u=>[u.x,u.y];

test('exterior arena autoroute leaves the lake, warns its flank, and returns; the next pass threatens the other side',()=>{
 for(const size of ['LARGE','XLARGE']){
  const {game,boss,map,units}=start(size),initial=pos(boss);
  step(game);
  assert.deepEqual(pos(boss),initial);
  const lake=new Set(map.volcano.lake.map(t=>`${t.x},${t.y}`));
  step(game);
  assert.equal(boss.verticalState.mode,'FLYING');
  assert.ok(Math.abs(boss.x-initial[0])>=2);
  assert.ok(TacticalEngine.occupiedCells(boss).some(p=>!lake.has(`${p.x},${p.y}`)));
  const first=structuredClone(boss.boss.warning);
  const before=pos(boss),rim=map.volcano.summit;
  assert.ok(first?.skillId==='red_dragon_aerial_breath');
  const left=first.x<rim.x;
  assert.equal(left,before[0]<initial[0]);
  assert.ok(first.cells.every(t=>t.x>=map.volcano.raidBounds.left&&t.x<=map.volcano.raidBounds.right));
  for(const seat of [0,1]){
   const snap=projectCanonicalRendererSnapshot(structuredClone(game),seat,10);
   const warn=snap.map.tiles.filter(t=>t.activeFields?.some(f=>f.kind==='boss-warning'&&f.name==='高空龍焰'));
   assert.deepEqual(warn.map(t=>`${t.x},${t.y}`).sort(),first.cells.map(t=>`${t.x},${t.y}`).sort());
  }
  const targets=first.cells.filter(t=>!TacticalEngine.occupiesCell(boss,t.x,t.y));
  assert.ok(targets.length>=2);
  const hp=units.map(u=>u.hp);
  units.forEach((u,i)=>{Object.assign(u,targets[i]);VerticalMobilityEngine.syncUnit(u,TacticalEngine.tile(map,u.x,u.y));});
  step(game);
  assert.equal(boss.boss.warning,null);
  assert.deepEqual(pos(boss),before);
  assert.ok(units.every((u,i)=>u.hp<hp[i]),'both teams take damage at the same marked target area');
  assert.ok(first.cells.some(p=>TacticalEngine.tile(map,p.x,p.y)?.lavaScorched),
    'the actual neutral cast melts part of the warned rock on the authoritative map');
  for(let i=0;i<units.length;i++){
   const u=units[i];u.alive=true;u.hp=u.character.combat.hp;u.x=i===0?0:map.width-1;u.y=map.height/2-1;
   VerticalMobilityEngine.syncUnit(u,TacticalEngine.tile(map,u.x,u.y));
  }
  step(game);
  assert.equal(boss.verticalState.mode,'GROUND');
  assert.deepEqual(pos(boss),initial);
  step(game);step(game);
  assert.equal(boss.verticalState.mode,'FLYING');
  const second=boss.boss.warning;
  assert.ok(second?.cells.length);
  assert.notEqual(second.x<rim.x,left);
  assert.notEqual(Math.sign(boss.x-initial[0]),Math.sign(before[0]-initial[0]));
 }
});

test('PvPvE still awards the valid finishing team rather than a higher-damage opponent',()=>{
 const {game,boss,units}=start('LARGE');
 withCanonicalEngines(game,engine=>{
  engine.effect.applyDamage(boss,boss.hp-1,{source:units[0]});
  engine.effect.applyDamage(boss,200,{source:units[1]});
 });
 boss.alive=false;boss.boss.defeatedBy='E';
 let result;
 BattleObjectiveController.create({state:()=>({stage:StageDatabase.get(game.stageId),stageState:game.stageState,round:game.round,
  units:game.units,cores:game.battlefield.cores,cardState:game.cards[0],enemyCardState:game.cards[1]}),
  setMatchResult:(value,reason)=>{result=[value,reason];}}).checkMatchEnd();
 assert.deepEqual(result,['DEFEAT','BOSS_DEFEATED']);
});

test('breaking the wings during a sortie cancels the warned raid and returns with a legal traversal',()=>{
 const {game,boss,map}=start('LARGE'),home=pos(boss);
 step(game);step(game);
 const warned=structuredClone(boss.boss.warning);
 assert.notDeepEqual(pos(boss),home);
 assert.equal(warned.skillId,'red_dragon_aerial_breath');
 boss.boss.parts.find(p=>p.id==='wings').hp=0;
 step(game);
 assert.equal(boss.verticalState.mode,'GROUND');
 assert.deepEqual(pos(boss),home);
 assert.equal(boss.boss.warning,null,'aerial warning cannot survive the disabled wings');
 assert.ok(TacticalEngine.canOccupyFootprint(map,game.units,boss,boss.x,boss.y,{ignoreElevation:true}));
 assert.ok(warned.cells.every(p=>!TacticalEngine.tile(map,p.x,p.y).lavaScorched));
});
