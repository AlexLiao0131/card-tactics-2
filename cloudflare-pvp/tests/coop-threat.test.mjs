import test from 'node:test';
import assert from 'node:assert/strict';
import {PVP_COMMAND_PROTOCOL as protocol} from '../../shared/pvp-command-contract.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import '../src/pvp-canonical-setup.mjs';
import {cooperativeTacticalCore as core,initializeCooperativeBattle} from '../src/pvp-coop-room-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {BossEncounter} from '../../js/monster-database.js';

const id='threat-fixture-hound';
function fixture({guard=false,enemyX=11}={}){
  const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'XLARGE',partySize:4,humanSeats:2},serverSeed:3060,
    partyCards:['livia_card',guard?'colin_card':'church_saint_card','ophi_card','imperial_swordsman_card']});
  let session=createAuthoritySession({core,initialState:game});
  const send=(seat,action)=>{session=commitAuthorityCommand({session,seat,core,envelope:{protocol,
    baseRevision:session.revision,commandId:'threat-'+session.revision,action}}).nextSession;};
  send(0,{type:'BEGIN_BATTLE'});
  const state=session.state,map=state.battlefield.map,[livia,ally]=state.units;
  function place(unit,x,y){
    const tile=TacticalEngine.tile(map,x,y);assert.equal(tile.terrain,'HIGH_GROUND');
    Object.assign(unit,{x,y});VerticalMobilityEngine.syncUnit(unit,tile,{mode:'GROUND'});
  }
  place(livia,9,3);place(ally,guard?9:8,guard?4:3);
  // Isolate this test's patrol; do not change any production encounter definition.
  state.units=state.units.filter(u=>u.team!=='N');
  withCanonicalEngines(state,({unitRuntime})=>{
    const enemy=unitRuntime.create({id,team:'N',characterId:'demon_hellhound',x:enemyX,y:3,map});
    const encounterId=state.stageState.encounterState.definitions[0].id;
    Object.assign(enemy,{encounterId,monsterId:'wild_hellhound',encounterAI:'TERRITORY'});
    place(enemy,enemyX,3);state.units.push(enemy);state.stageState.encounterState.definitions=[];
    state.stageState.encounterState.spawned=[{encounterId,unitId:id}];
  });
  return {send,place,get state(){return session.state;},get hound(){return session.state.units.find(u=>u.id===id);}};
}
const wall=(map,x,y)=>Object.assign(TacticalEngine.tile(map,x,y),{terrain:'WALL',elevation:3});

for(const hidden of [false,true])test(`authority damage and effective healing, healer hidden=${hidden}`,()=>{
  const f=fixture(),[livia,saint]=f.state.units;
  livia.hp-=10;const hp=livia.hp, enemyHP=f.hound.hp;
  f.send(0,{type:'DECLARE_ATTACK',attackerId:livia.id,targetId:id,skillId:'bow_shot'});
  assert(enemyHP>f.hound.hp);
  assert.equal(BossEncounter.threat(f.hound,livia),enemyHP-f.hound.hp);
  assert.equal(BossEncounter.threat(structuredClone(f.hound),livia),enemyHP-f.hound.hp);
  if(hidden)wall(f.state.battlefield.map,10,3);
  if(core.activeSeat(f.state)===0)f.send(0,{type:'END_TACTICAL_PHASE'});
  assert.equal(TacticalEngine.canSee(f.state.battlefield.map,f.hound,saint,f.state.environmentState),!hidden);
  f.send(1,{type:'CAST_EFFECT_SKILL',unitId:saint.id,targetId:livia.id,skillId:'saint_hero_heal'});
  assert.equal(f.state.units[0].hp-hp,10);
  assert.equal(BossEncounter.threat(f.hound,saint),hidden?0:5);
});

test('periodic source attribution, shield consumption and no threat on grant',()=>{
  const f=fixture(),[livia,saint]=f.state.units;
  withCanonicalEngines(f.state,({effect})=>{
    const hp=f.hound.hp;
    effect.apply({source:livia,target:f.hound,effect:{type:'DAMAGE_OVER_TIME',id:'BLEEDING',
      classification:'NEGATIVE',amount:11,duration:2}});
    effect.tick(f.hound,{units:f.state.units,map:f.state.battlefield.map});
    assert.equal(hp-f.hound.hp,11);
    assert.equal(BossEncounter.threat(f.hound,livia),11);
    effect.apply({source:saint,target:livia,effect:{type:'SHIELD',id:'SHIELD_REGRESSION',
      classification:'POSITIVE',amount:16,duration:2}});
    assert.equal(BossEncounter.threat(f.hound,saint),0);
    const hit=effect.applyDamage(livia,9,{source:f.hound});
    assert.equal(hit.hpLoss,0);assert.equal(hit.absorbed,9);
    assert.deepEqual(BossEncounter.threatEntry(f.hound,saint),{id:saint.id,value:4.5,reason:'SHIELD'});
  });
});

test('canonical ally interception credits the actual guardian once',()=>{
  const f=fixture({guard:true,enemyX:10}),g=f.state,m=g.battlefield.map,[livia,colin]=g.units,hound=f.hound;
  withCanonicalEngines(g,({battleResolution:r,unitRuntime:u})=>{
    const guard=r.guardCandidates({map:m,units:g.units,target:livia}).find(x=>x.guardian===colin);
    assert(guard);
    const hp=colin.hp,protectedHP=livia.hp;
    r.resolve({map:m,units:g.units,environmentState:g.environmentState,initiator:hound,target:livia,
      skill:SkillDatabase.get('demon_hound_bite'),interception:r.createGuardInterception(colin,guard.profiles[0].id)},
      {canUseSkill:(a,s)=>u.canUseSkill(a,s),consumeSkill:(a,s)=>u.consumeSkill(a,s)});
    assert(hp>colin.hp);assert.equal(livia.hp,protectedHP);
    assert.deepEqual(BossEncounter.threatEntry(hound,colin),{id:colin.id,value:(hp-colin.hp)*.5,reason:'GUARD'});
  });
});

for(const mode of ['stable','switch','out-of-reach','hidden','smoke'])test(`authority picks a legal target: ${mode}`,()=>{
  const f=fixture({enemyX:10}),g=f.state,m=g.battlefield.map,[incumbent,challenger]=g.units,hound=f.hound;
  f.place(challenger,11,3);
  withCanonicalEngines(g,({effect})=>{
    effect.applyDamage(hound,50,{source:incumbent});
    effect.applyDamage(hound,mode==='stable'?54:80,{source:challenger});
    hound.currentThreatTargetId=incumbent.id;
    if(mode==='out-of-reach'){
      f.place(challenger,12,3);assert(TacticalEngine.canSee(m,hound,challenger,g.environmentState));
    }
    if(mode==='hidden'){
      f.place(challenger,13,3);wall(m,11,3);assert(!TacticalEngine.canSee(m,hound,challenger,g.environmentState));
    }
    if(mode==='smoke'){
      f.place(challenger,13,3);
      g.environmentState.effects.set('11,3',[{type:'SMOKE',intensity:.9}]);
      assert(!TacticalEngine.canSee(m,hound,challenger,g.environmentState));
    }
  });
  for(let i=0;i<4&&!f.state.pendingAttack;i++)f.send(core.activeSeat(f.state),{type:'END_TACTICAL_PHASE'});
  assert.equal(f.state.pendingAttack?.attackerId,id);
  assert.equal(f.state.pendingAttack?.targetId,mode==='switch'?challenger.id:incumbent.id);
  const notes=core.project(f.state,0).battleLog.filter(e=>e.text.includes('轉向'));
  assert.equal(notes.length,mode==='switch'?1:0);
});
