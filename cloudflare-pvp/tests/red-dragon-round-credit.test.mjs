import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {createCanonicalEnvironmentController} from '../src/pvp-environment-controller.mjs';

const deck=Array(20).fill('imperial_swordsman_card');
function setup(seat=0){
 const scenario={mode:'PVPVE',mapSize:'LARGE'};
 let g=createOpeningGame({serverSeed:4451,mapSize:'LARGE',scenario,decks:[deck,deck]});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=g.battlefield.map,dragon=g.units.find(u=>u.monsterId==='ancient_red_dragon');
 withCanonicalEngines(g,e=>{
  for(const [id,team,x] of [['left','P',dragon.x-3],['right','E',dragon.x+6]]){
   const u=e.unitRuntime.create({id,team,characterId:'avreshi',x,y:dragon.y+1,map});
   delete u._runtimeMap;g.units.push(u);
  }
 });
 beginCanonicalPlayerCardPhase(g);
 if(seat===1){
  for(const type of ['END_CARD_PHASE','END_TACTICAL_PHASE'])assert.ok(resolveCanonicalPlayerCommand(g,{type},0).accepted);
 }
 dragon.hp=1;
 return {g,map,dragon};
}
for(const [cardId,radius] of [['starfall_card',2],['starfall_card',3],['tornado_card',1],['church_judgement_card',1]]){
 for(const seat of [0,1])test(`${cardId} at distance ${radius}: only the actual playing seat wins (${seat})`,()=>{
  const {g,dragon}=setup(seat);
  g.cards[seat].zones.hand.push(cardId);g.cards[seat].crystals=30;
  const x=seat===0?dragon.x-radius:dragon.x+dragon.footprint.width-1+radius,y=dragon.y+1;
  const r=resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId,x,y},seat);
  assert.equal(r.accepted,true);assert.equal(dragon.hp,0);
  assert.equal(dragon.boss.defeatedBy,seat===0?'P':'E');
  assert.equal(g.matchResult,seat===0?'VICTORY':'DEFEAT');
  assert.equal(g.matchEndReason,'BOSS_DEFEATED');
 });
}
for(const mode of ['immediate','same-round','next-round','natural'])test(`conductive hazard ownership: ${mode}`,()=>{
 const {g,map,dragon}=setup();
 withCanonicalEngines(g,engine=>{
  const {x,y}=dragon,t=TacticalEngine.tile(map,x,y),e=g.environmentState,notices=[];
  const life=DeathLifecycleEngine.create({stageEvent:()=>{},cardStateFor:()=>null,round:()=>g.round,
    pushLog:()=>{},onFinalized:(unit)=>notices.push(unit.id),allowRewards:()=>false});
  const env=createCanonicalEnvironmentController(g,{
    damageUnitFlat:()=>assert.fail('electric contact uses explicit electric damage'),
    handleDefeated:life.finalize,stageEvent:()=>{},pushLog:()=>{}
  });
  t.terrain='PLAIN';delete t.lavaDepth;t.waterDepth=1.1;
  VerticalMobilityEngine.syncUnit(dragon,t);
  const conduction=[];
  EnvironmentEngine.conductThunder(map,e,x,y,conduction,{
    damagedUnitIds:mode==='immediate'||mode==='natural'?[]:[dragon.id]
  });
  assert.ok(conduction[0]?.tiles.some(p=>p.x===x&&p.y===y),'target cell conducts');
  const cast=SkillDatabase.get('avreshi_lightning');
  const defeatCredit=mode==='natural'?null:DeathLifecycleEngine.redDragonCredit('P',g.round,cast);
  env.resolveEnvironmentEvents(conduction,{defeatCredit});
  if(mode==='same-round'||mode==='next-round'){
   assert.equal(dragon.hp,1);
   if(mode==='next-round')g.round++;
   // A second target entering the same field is eligible; remove the test's
   // initial exclusion to exercise the actual stored-field contact path.
   const electric=EnvironmentEngine.effectAt(e,x,y).find(f=>f.type==='ELECTRIFIED');
   electric.damagedUnitIds=[];
   env.applyEnvironmentHazardToUnit(dragon,{includeElectric:true});
  }
  assert.equal(dragon.hp,0);
  assert.equal(dragon.boss.defeatedBy,['immediate','same-round'].includes(mode)?'P':null);
  assert.deepEqual(notices,[dragon.id]);
 });
});
