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

test('red dragon doubles HP, gains defense, resists control and never loses its voluntary footing',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  assert.equal(boss.hp,826);
  assert.equal(boss.character.combat.hp,826);
  assert.equal(boss.character.combat.def,105);
  assert.equal(boss.character.combat.mdef,96);
  assert.equal(TacticalEngine.occupiedCells(boss).length,16);
  const [soldier]=add(game,engine,boss);
  for(const type of ["STUN","FEAR","CHARM"]){
   assert.equal(engine.effect.apply({source:soldier,target:boss,effect:{type,id:type,classification:"NEGATIVE",duration:1}}).reason,"CONTROL_IMMUNE");
  }
  const charm=SkillDatabase.get("demon_seduction").effects[0];
  assert.equal(engine.effect.apply({source:soldier,target:boss,effect:charm}).reason,"CONTROL_IMMUNE");
  for(const id of ["BLEEDING","POISON"]){
   assert.equal(engine.effect.apply({source:soldier,target:boss,effect:{type:"DAMAGE_OVER_TIME",id,classification:"NEGATIVE",duration:2,amount:10}}).applied,true);
  }
  const position=[boss.x,boss.y,boss.z];
  const force=PostEngagementEngine.forcedMove({map:game.battlefield.map,units:game.units,source:soldier,target:boss,
    effect:{type:"KNOCKBACK",distance:8,lift:7,resistAxes:{horizontal:false,vertical:false}}});
  assert.equal(force.reason,"DISPLACEMENT_IMMUNE");
  assert.deepEqual([boss.x,boss.y,boss.z],position);
 });
});

test('flight clock is independent of health and a wing break removes both flight and aerial breath',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  const [soldier]=add(game,engine,boss);
  const map=game.battlefield.map,units=game.units,stance=round=>Neutral.syncBossFlight({map,units,unit:boss,round});
  assert.equal(stance(1),null);
  assert.equal(stance(3),null);
  assert.equal(boss.hp,boss.character.combat.hp);
  assert.equal(stance(4),'FLYING');
  assert.equal(boss.verticalState.flightAltitude,4);
  const warning=plan(game,boss,engine,4);
  assert.equal(warning.warning.skillId,'red_dragon_aerial_breath');
  assert.equal(warning.warning.resolveRound,5);
  assert.ok(warning.warning.cells.length>1);
  assert.equal(plan(game,boss,engine,4).type,'WAITING');
  assert.equal(stance(5),null);
  const aerial=plan(game,boss,engine,5);
  assert.deepEqual(aerial.warning,warning.warning);
  assert.equal(aerial.type,'AREA');
  assert.equal(stance(6),'GROUND');
  assert.equal(stance(8),'FLYING');
  TacticalEngine.setFacing(boss,"N");
  engine.effect.applyDamage(boss,boss.boss.parts.find(p=>p.id==='wings').hp,
    {source:soldier,targetCell:{x:boss.x,y:boss.y+1}});
  assert.equal(engine.unitRuntime.canUseSkill(boss,SkillDatabase.get('red_dragon_wing')),false);
  assert.equal(engine.unitRuntime.canUseSkill(boss,SkillDatabase.get('red_dragon_aerial_breath')),false);
  assert.equal(stance(8),'GROUND');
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

test('second phase has a fear opener and tail sweeps both opposite edges',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  add(game,engine,boss,[{team:'P',x:boss.x-1,y:boss.y+1}]);
  const map=game.battlefield.map,units=game.units;
  Neutral.syncBossFlight({map,units,unit:boss,round:1});
  const breath=plan(game,boss,engine,1);
  assert.equal(breath.warning.skillId,'red_dragon_breath');
  assert.ok(breath.warning.cells.every(cell=>cell.x<boss.x));
  boss.boss.warning=null;
  engine.effect.applyDamage(boss,Math.ceil(boss.character.combat.hp*.50));
  assert.equal(BossEncounter.phase(boss).id,'FRENZY');
  assert.equal(BossEncounter.phase(boss).actions,2);
  const roar=plan(game,boss,engine,2);
  assert.equal(roar.warning.skillId,'red_dragon_roar');
  assert.ok(roar.warning.cells.some(c=>c.x===boss.x+4&&c.y===boss.y));
  assert.equal(plan(game,boss,engine,3).type,'AREA');
  const tail=plan(game,boss,engine,3);
  assert.equal(tail.warning.skillId,'red_dragon_tail');
  assert.equal(tail.warning.cells.length,8);
  assert.deepEqual([...new Set(tail.warning.cells.map(cell=>cell.x))].sort((a,b)=>a-b),[boss.x-1,boss.x+4]);
  assert.equal(DisplacementEngine.resolve(SkillDatabase.get("red_dragon_wing").postEffects[0],units[1]).distance,1);
 });
});

test('dragon can legally patrol using its full footprint and emit a committed heavy step',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
  const map=game.battlefield.map,units=game.units;
  add(game,engine,boss,[{team:'P',x:boss.x-2,y:boss.y-2}]);
  const path=Neutral.bossOpeningStep({map,units,unit:boss,round:1,random:()=>.5,environmentState:game.environmentState});
  assert.equal(path.length,1);
  assert.ok(TacticalEngine.canOccupyFootprint(map,units,boss,path[0].x,path[0].y));
  const env=BattleEnvironmentController.create({TEAM,state:()=>({map,units,environmentState:game.environmentState,round:1}),stageEvent(){},pushLog(){},handleDefeated(){},damageUnitFlat(){}});
  const old=boss.y;
  assert.equal(env.traverseUnitPath(boss,path).completed,true);
  assert.notEqual(boss.y,old);
  assert.ok(UnitAnimationEngine.drain().some(e=>e.unitId===boss.id&&e.kind==="BOSS_HEAVY_STEP"));
 });
});

test('authority resolves roar without damage and wing strike displaces a survivor on actual terrain',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 const soldier=withCanonicalEngines(game,engine=>add(game,engine,boss,[
  {team:'P',x:boss.x-1,y:boss.y+1}
 ])[0]);
 const cycleEnd=()=>{
  for(const [type,seat] of [['END_CARD_PHASE',0],['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1]])
   assert.ok(resolveCanonicalPlayerCommand(game,{type},seat).accepted,type);
 };
 const arm=(id,x,y)=>{
  const skill=SkillDatabase.get(id),center=TacticalEngine.tile(game.battlefield.map,x,y);
  boss.boss.warning={x,y,cells:TacticalEngine.areaImpactTiles(game.battlefield.map,boss,center,skill).map(p=>({x:p.x,y:p.y})),skillId:id,resolveRound:game.round};
 };
 const hp=soldier.hp,x=soldier.x;
 arm('red_dragon_roar',boss.x,boss.y);
 cycleEnd();
 assert.ok(soldier.effects.some(e=>e.id==='FEAR'&&e.control?.type==='FEAR'));
 assert.equal(soldier.hp,hp);
 arm('red_dragon_wing',soldier.x,soldier.y);
 cycleEnd();
 assert.ok(soldier.hp<hp);
 assert.ok(soldier.x<x);
});

test('authoritative fourth turn warns a known ground zone; fifth turn burns it and sixth turn lands',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 const [first,second]=withCanonicalEngines(game,engine=>add(game,engine,boss,[
   {team:'P',x:boss.x-2,y:boss.y+1},{team:'E',x:boss.x+5,y:boss.y+1}
 ]));
 const step=()=>{
  for(const [type,seat] of [['END_CARD_PHASE',0],['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1]])
   assert.ok(resolveCanonicalPlayerCommand(game,{type},seat).accepted,type);
 };
 // Keep actual distinct actors alive until the new raid mechanic; no synthetic
 // weather or command is allowed to declare the flight string itself.
 for(let turn=1;turn<=4;turn++){
  first.hp=first.character.combat.hp;second.hp=second.character.combat.hp;
  step();
 }
 assert.equal(boss.verticalState.mode,"FLYING");
 const warning=structuredClone(boss.boss.warning);
 assert.equal(warning.skillId,"red_dragon_aerial_breath");
 const map=game.battlefield.map,target=warning.cells.map(p=>TacticalEngine.tile(map,p.x,p.y))
   .find(t=>t&&!TacticalEngine.occupiesCell(boss,t.x,t.y)&&!t.lavaDepth);
 assert.ok(target);
 Object.assign(first,{x:target.x,y:target.y,hp:first.character.combat.hp});
 VerticalMobilityEngine.syncUnit(first,target);
 const fromHp=first.hp;
 step();
 assert.ok(first.hp<fromHp,'committed ground impact reduces real HP');
 assert.equal(boss.verticalState.mode,"FLYING");
 step();
 assert.equal(boss.verticalState.mode,"GROUND");
});

test('a public airborne raid marker is readable at night without exposing target or private actors',()=>{
 const {game,boss}=setupGame('ancient_red_dragon');
 const {map}=game.battlefield;
 withCanonicalEngines(game,engine=>{
  add(game,engine,boss,[{team:"P",x:1,y:2}]);
  EnvironmentEngine.setTimeOfDay(game.environmentState,"NIGHT");
  Neutral.syncBossFlight({map,units:game.units,unit:boss,round:1});
  assert.equal(Neutral.syncBossFlight({map,units:game.units,unit:boss,round:4}),"FLYING");
  const p=plan(game,boss,engine,4);
  assert.ok(p.warning?.cells.length>0);
 });
 const snap=projectCanonicalRendererSnapshot(game,0,9);
 assert.ok(snap.units.some(u=>u.id===boss.id&&u.verticalMode==="FLYING"));
 assert.ok(snap.map.tiles.some(t=>t.activeFields?.some(f=>f.kind==="boss-warning"&&f.name==="高空龍焰")));
 assert.ok(snap.map.tiles.flatMap(t=>t.activeFields||[]).every(f=>f.kind!=="boss-warning"||(!f.targetId&&!f.unitId)));
});

test('red dragon breath resolves one damage roll per body even when the fan hits several occupied cells',async()=>{
 const {resolveCanonicalNeutralMapSkill}=await import('../src/pvp-headless-map-skills.mjs');
 const {game,boss}=setupGame('ancient_red_dragon');
 withCanonicalEngines(game,engine=>{
   const map=game.battlefield.map;
   const [large,small]=add(game,engine,boss,[
     {team:'P',x:boss.x-3,y:boss.y+1},
     {team:'P',x:boss.x-4,y:boss.y+1}
   ]);
   large.footprint={width:2,height:2};
   large.character.name='雙格測試';small.character.name='單格測試';
   const zone=map.tiles.filter(t=>t.x>=boss.x-5&&t.x<=boss.x+3&&t.y>=boss.y&&t.y<=boss.y+3);
   for(const tile of zone)Object.assign(tile,{terrain:'PLAIN',elevation:0,lavaDepth:0,waterDepth:0});
   map.objects=[];
   for(const u of [large,small,boss])VerticalMobilityEngine.syncUnit(u,TacticalEngine.tile(map,u.x,u.y),{mode:'GROUND'});
   TacticalEngine.faceToward(boss,large);
   const skill=SkillDatabase.get('red_dragon_breath');
   const center=TacticalEngine.tile(map,boss.x-2,boss.y+1);
   const cells=TacticalEngine.areaImpactTiles(map,boss,center,skill).map(({x,y})=>({x,y}));
   assert.ok(cells.filter(t=>TacticalEngine.occupantAt(game.units,t.x,t.y)?.id===large.id).length>=2);
   assert.ok(cells.some(t=>TacticalEngine.occupantAt(game.units,t.x,t.y)?.id===small.id));
   const log=[],before=[large.hp,small.hp];
   const hooks={pushLog:text=>log.push(text),handleDefeated:u=>{u.alive=false;},stageEvent(){},damageUnitFlat(){}};
   assert.ok(resolveCanonicalNeutralMapSkill(game,boss,{type:'AREA',center,skill,warning:{cells}},engine,hooks));
   for(const [i,target] of [large,small].entries()){
     assert.ok(target.hp<before[i]);
     const matches=log.filter(text=>text.includes(target.character.name)&&text.includes('HP 傷害'));
     assert.equal(matches.length,1,JSON.stringify(log));
   }
 });
});

test('red dragon uses the shared fire and burn rules in forecasts, combat, hazards and restored state',()=>{
 const setup=setupGame('ancient_red_dragon');
 const game=structuredClone(setup.game);
 const boss=game.units.find(unit=>unit.id===setup.boss.id);
 const map=game.battlefield.map;
 withCanonicalEngines(game,engine=>{
  const [soldier]=add(game,engine,boss);
  const hp=boss.hp,parts=boss.boss.parts.map(p=>p.hp);
  const fire={...SkillDatabase.get('slash'),element:'FIRE'};
  const physical={...fire,element:'NEUTRAL'};
  assert.equal(BattleEngine.calculate(soldier.character,boss.character,fire,{forceHit:true,disableCrit:true}).damage,0);
  assert.ok(BattleEngine.calculate(soldier.character,boss.character,physical,{forceHit:true,disableCrit:true}).damage>0);
  assert.equal(BattleEngine.elementalEnchantmentDamage({matk:80,bonusPower:1,element:'FIRE',defender:boss.character}),0);
  assert.equal(engine.effect.applyDamage(boss,50,{source:soldier,damageType:'FIRE'}).hpLoss,0);
  for(const status of [{id:'BURN'},{id:'ALCH_FIRE_BURN'},{id:'TEST_CONTACT_DOT',element:'FIRE'}]){
   const effect={type:'DAMAGE_OVER_TIME',classification:'NEGATIVE',duration:2,amount:12,...status};
   assert.equal(engine.effect.apply({source:soldier,target:boss,effect}).blockedBy,'RED_DRAGON_FIRE_SCALES');
   assert.equal(engine.effect.apply({source:soldier,target:soldier,effect}).applied,true);
  }
  const logs=[];
  const controller=BattleEnvironmentController.create({TEAM,state:()=>({map,environmentState:game.environmentState,units:game.units}),
   stageEvent:()=>{},pushLog:text=>logs.push(text),handleDefeated:()=>assert.fail('unexpected defeat')});
  const lake=TacticalEngine.occupiedCells(boss).map(p=>TacticalEngine.tile(map,p.x,p.y));
  const prior=lake.map(t=>t.lavaDepth);
  for(const t of lake)delete t.lavaDepth;
  game.environmentState.effects.set(`${boss.x},${boss.y}`,[{type:EnvironmentEngine.EFFECT.BURNING,x:boss.x,y:boss.y,damage:25,duration:2}]);
  assert.equal(controller.applyEnvironmentHazardToUnit(boss),0);
  assert.ok(logs.some(line=>line.includes('燃燒傷害 0')));
  lake.forEach((t,i)=>t.lavaDepth=prior[i]);
  assert.equal(controller.applyEnvironmentHazardToUnit(boss),0);
  assert.ok(logs.some(line=>line.includes('熔岩傷害 0')));
  assert.equal(boss.hp,hp);
  assert.deepEqual(boss.boss.parts.map(part=>part.hp),parts);
  assert.equal(BossEncounter.threat(boss,soldier),0);
  assert.equal(engine.effect.applyDamage(boss,17,{source:soldier,damageType:'PHYSICAL'}).hpLoss,17);
  assert.equal(engine.effect.applyDamage(boss,10,{source:soldier,damageType:'THUNDER'}).hpLoss,10);
  for(const id of ['BLEEDING','POISON'])
   assert.equal(engine.effect.apply({source:soldier,target:boss,effect:{type:'DAMAGE_OVER_TIME',id,classification:'NEGATIVE',duration:2,amount:7}}).applied,true);
 });
});
