import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore} from '../src/pvp-coop-room-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {NeutralActorEngine as AI} from '../../js/neutral-actor-engine.js';
import {BossEncounter} from '../../js/monster-database.js';
import {createEffectEngine} from '../../js/effect-engine.js';
import {createCanonicalEnvironmentController} from '../src/pvp-environment-controller.mjs';
import {applyCanonicalPostEngagementEffect} from '../src/pvp-headless-post-effect.mjs';

function arena(partyCards=['imperial_swordsman_card','imperial_swordsman_card'],leg=0){
 const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:partyCards.length},serverSeed:2112,partyCards});
 cooperativeTacticalCore.reduce(game,{type:'BEGIN_BATTLE'},{seat:0,revision:0});
 const map=game.battlefield.map;
 game.stageState.expedition.leg=leg; // Prior legs are outside this tuning fixture.
 Object.assign(game.units[0],map.dungeon.exit);
 // The preceding room integration test fights the patrols. Here the
 // gate-clear fixture leaves the actual portal and boss creation untouched.
 const cleared=game.stageState.expedition.branchClearIds[0];
 for(const u of game.units)if(cleared.includes(u.encounterId))u.alive=false;
 for(const encounterId of cleared)
   game.stageState.encounterState.spawned.push({encounterId,unitId:`finished-fixture-${encounterId}`});
 cooperativeTacticalCore.reduce(game,{type:'ENTER_EXPEDITION_PORTAL',unitId:'party_0'},{seat:0,revision:1});
 const [p1,p2]=game.units,boss=game.units.find(u=>u.id.startsWith('n_')&&u.boss),map2=game.battlefield.map;
 const put=(u,x,y)=>{
   const tile=TacticalEngine.tile(map2,x,y);
   assert.equal(tile.terrain,'HIGH_GROUND');
   Object.assign(u,{x,y,moved:false,acted:false,waited:false});
   VerticalMobilityEngine.syncUnit(u,tile,{mode:'GROUND'});
 };
 return {game,map:map2,p1,p2,boss,put};
}
function plan(f,engine,round,n=0){
 return AI.planBossAction({map:f.map,units:f.game.units,unit:f.boss,round,runtime:engine.unitRuntime,
   random:typeof n==="function"?n:()=>n,environmentState:f.game.environmentState});
}

test('first boss cave has real giant, real boulders and molten landing cells',()=>{
 const f=arena();
 assert.equal(f.boss.monsterId,'lava_stone_giant');
 assert.equal(TacticalEngine.occupiedCells(f.boss).length,4);
 assert.equal(f.map.objects.filter(o=>EnvironmentObjectEngine.normalizeType(o.type)==='BOULDER').length,3);
 assert.ok(TacticalEngine.tile(f.map,4,1).lavaDepth>0);
 assert.equal(f.boss.character.visualId,'lava_stone_giant_default');
});

test('fetching a rock spends the actual neutral turn without any other attack',()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,2,4);
 const hp=[f.p1.hp,f.p2.hp];
 cooperativeTacticalCore.reduce(f.game,{type:'END_TACTICAL_PHASE'},{seat:0,revision:2});
 const result=cooperativeTacticalCore.reduce(f.game,{type:'END_TACTICAL_PHASE'},{seat:1,revision:3});
 assert.equal(result.state.round,2);
 assert.deepEqual([f.p1.hp,f.p2.hp],hp);
 assert.equal(EnvironmentObjectEngine.carriedObjects(f.map,f.boss.id).length,1);
 assert.ok(f.game.events.some(e=>e.text.includes('這回合不攻擊')));
 assert.ok(!f.game.pendingAttack);
});

test('quaking is warned one full round before resolving the same marked cells',()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,5,4);
 withCanonicalEngines(f.game,engine=>{
   f.boss.boss.firstTurn=1;
   const before=plan(f,engine,2);
   assert.equal(before.type,'WARNING');assert.equal(before.warning.skillId,'lava_giant_quake');
   assert.ok(before.warning.cells.length>4);
   assert.equal(before.warning.resolveRound,3);
   f.put(f.p1,2,5);
   const after=plan(f,engine,3);
   assert.equal(after.type,'AREA');
   assert.deepEqual(after.warning.cells,before.warning.cells);
   assert.equal(f.boss.boss.warning,null);
 });
});

for(const [expected,roll] of [['lava_giant_rock',0],['lava_giant_rock_smash',.99]])
test(`held rock picks ${expected} only at attack time, shatters once and spreads fragments`,()=>{
 const f=arena();f.put(f.boss,3,3);f.put(f.p1,5,3);f.put(f.p2,5,4);
 const rock=EnvironmentObjectEngine.pickupAdjacentObject(f.map,f.boss,'BOULDER');
 assert.ok(rock);
 withCanonicalEngines(f.game,engine=>{
   const choice=plan(f,engine,1,roll);
   assert.equal(choice.type,'ATTACK');assert.equal(choice.skill.id,expected);
   const bystander=choice.target.id===f.p1.id?f.p2:f.p1,before=bystander.hp;
   const observed=[];
   globalThis.UnitAnimationEngine.clear();
   engine.battleResolution.resolve({map:f.map,units:f.game.units,environmentState:f.game.environmentState,
     initiator:f.boss,target:choice.target,skill:choice.skill,actions:[]},{
       canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
       onObjectFragments:x=>observed.push(x)});
   assert.equal(EnvironmentObjectEngine.carriedObjects(f.map,f.boss.id).length,0);
   assert.equal(rock.destroyed,true);
   assert.equal(before-bystander.hp,choice.skill.carriedObjectFragments.damage);
   assert.equal(observed.length,1);
   const receipts=globalThis.UnitAnimationEngine.drain(),action=receipts.find(x=>x.type==='UNIT_ANIMATION'&&x.skillId===expected&&x.unitId===f.boss.id),flights=receipts.filter(x=>x.type==='OBJECT_THROW');
   const smash=expected.endsWith('_smash');
   assert.deepEqual(action.presentationObject,{id:rock.id,type:'BOULDER',impact:smash?'SMASH':'THROW'});
   assert.equal(flights.length,smash?0:1);
   if(!smash){assert.equal(flights[0].objectId,rock.id);assert.equal(flights[0].actionSequence,action.sequence);assert.equal(flights[0].skillId,expected);assert.equal(action.presentationContactProgress,.9);}

 });
});

test('random grab sends the selected role through the official trajectory and applies lava on the real landing',()=>{
 const f=arena();f.put(f.boss,4,3);f.put(f.p1,4,2);f.put(f.p2,6,3);
 for(const o of f.map.objects)o.destroyed=true;
 const logs=[];
 withCanonicalEngines(f.game,engine=>{
   const choice=plan(f,engine,1,0),rolls=[0,.99],alternate=plan(f,engine,1,()=>rolls.shift());
   assert.equal(plan(f,engine,1,.99).skill.id,'lava_giant_smash');
   assert.equal(choice.skill?.id,'lava_giant_toss');assert.equal(choice.target?.id,f.p1.id);
   assert.equal(alternate.skill?.id,'lava_giant_toss');assert.equal(alternate.target?.id,f.p2.id);
   f.game.randomState=1972;
   const hooks={pushLog:text=>logs.push(text),handleDefeated:(u)=>{u.alive=false;},stageEvent:()=>{},damageUnitFlat:()=>{}};
   const environment=createCanonicalEnvironmentController(f.game,hooks);
   const combat=engine.battleResolution.resolve({map:f.map,units:f.game.units,environmentState:f.game.environmentState,
     initiator:f.boss,target:f.p1,skill:choice.skill,actions:[]},{
     canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
     onDefeated:hooks.handleDefeated,onPostEffect:e=>applyCanonicalPostEngagementEffect(e,environment,hooks)});
   assert.ok(combat.results.some(r=>r.result.hit&&!r.result.evaded));
   assert.equal(f.p1.y,1);
   assert.ok(TacticalEngine.tile(f.map,f.p1.x,f.p1.y).lavaDepth>0);
   assert.ok(logs.some(s=>/熔岩/.test(s)),JSON.stringify(logs));
 });
});

test('arena scales the real boss and projected parts by seat count, not by reconnect or effect refresh',()=>{
 const cards=['livia_card','colin_card','ophi_card','imperial_swordsman_card'];
 const bosses=cards.map((_,i)=>arena(cards.slice(0,i+1)).boss);
 const solo=bosses[0],partsScale=[1,1.5,2,2.5];
 bosses.forEach((boss,i)=>{
   assert.equal(boss.hp,Math.round(solo.hp*(i+1)));
   assert.equal(boss.character.combat.hp,boss.hp);
   const base=BossEncounter.snapshot(solo).parts;
   const parts=BossEncounter.snapshot(boss).parts;
   assert.deepEqual(parts.map(p=>p.maxHp),base.map(p=>Math.round(p.maxHp*partsScale[i])));
   assert.deepEqual(parts.map(p=>p.hp),parts.map(p=>p.maxHp));
   const reloaded=JSON.parse(JSON.stringify(boss));
   const effects=createEffectEngine();
   reloaded.hp-=37;effects.syncModifiers(reloaded);effects.syncModifiers(reloaded);
   assert.equal(reloaded.character.combat.hp,boss.character.combat.hp);
   assert.equal(reloaded.hp,boss.hp-37);
   assert.deepEqual(BossEncounter.snapshot(reloaded),BossEncounter.snapshot(boss));
 });
});

test('the first boss survives a real 400-plus four-person opening without suppressing damage',()=>{
 const f=arena(['livia_card','colin_card','ophi_card','leon_card']);
 const skills=['nether_slash','colin_armor_breaking_strike','ophi_triple_shot','leon_slash'];
 const max=f.boss.character.combat.hp;
 let rev=2;
 for(const [seat,skillId] of skills.entries()){
   const u=f.game.units.find(u=>u.id===`party_${seat}`);
   const drop=TacticalEngine.occupiedCells(f.boss).flatMap(({x,y})=>
     [[0,1],[0,-1],[-1,0],[1,0]].map(([dx,dy])=>TacticalEngine.tile(f.map,x+dx,y+dy)))
     .find(tile=>tile?.terrain==='HIGH_GROUND'&&!tile.lavaDepth&&!TacticalEngine.occupantAt(f.game.units,tile.x,tile.y));
   assert.ok(drop,'legal adjacent position for seat '+seat);
   f.put(u,drop.x,drop.y);u.facing='E';u.moved=true;
   assert.equal(cooperativeTacticalCore.reduce(f.game,{type:'DECLARE_ATTACK',attackerId:u.id,
     targetId:f.boss.id,skillId},{seat,revision:rev++}).accepted,true);
   assert.notEqual(cooperativeTacticalCore.activeSeat(f.game),seat,'a completed attack automatically hands off the seat');
 }
 assert.equal(f.game.round,2);
 assert.ok(f.boss.hp>max/2);
 assert.equal(max-f.boss.hp,419,'the authoritative attacks still inflict their full damage');
 assert.ok(f.boss.hp>=4*400,'four substantial follow-up rounds of health remain');
 assert.equal(BossEncounter.snapshot(f.boss).parts.filter(p=>p.broken).length,1,
   'focused attacks can still disable one limb without killing the boss');
});

test('half-health phase calls a readable off-cycle quake without skipping the dodge round or repeating forever',()=>{
 const f=arena();
 f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,5,4);
 withCanonicalEngines(f.game,engine=>{
   f.boss.boss.firstTurn=1;
   const loss=Math.ceil(f.boss.hp/2);
   const damage=engine.effect.applyDamage(f.boss,loss,{source:f.p1,kind:'INTERNAL'});
   assert.equal(damage.hpLoss,loss);
   assert.equal(BossEncounter.phase(f.boss).id,'FRACTURED_CORE');
   const before=plan(f,engine,3);
   assert.equal(before.type,'WARNING');
   assert.equal(before.warning.resolveRound,4);
   assert.ok(before.warning.cells.some(cell=>cell.x===2&&cell.y===3));
   f.put(f.p1,2,6);
   assert.ok(!before.warning.cells.some(cell=>cell.x===f.p1.x&&cell.y===f.p1.y));
   const after=plan(f,engine,4);
   assert.equal(after.type,'AREA');
   assert.deepEqual(after.warning.cells,before.warning.cells);
   assert.notEqual(plan(f,engine,5).type,'WARNING');
 });
});

test('the four-seat final arena dragon has a longer damage budget without weakening its normal flight or parts',()=>{
 const cards=['livia_card','colin_card','ophi_card','leon_card'];
 const solo=arena(cards.slice(0,1),3),full=arena(cards,3);
 assert.equal(full.boss.monsterId,'ancient_red_dragon');
 assert.equal(full.game.stageState.expedition.finalArena,true);
 assert.equal(solo.boss.hp,826);
 assert.equal(full.boss.hp,3304);
 const wings=BossEncounter.snapshot(full.boss).parts.find(p=>p.id==='wings');
 assert.equal(wings.maxHp,300);
 withCanonicalEngines(full.game,engine=>{
   for(let n=0;n<5;n++)assert.equal(engine.effect.applyDamage(full.boss,419,
     {source:full.p1,kind:'INTERNAL'}).hpLoss,419);
   assert.ok(full.boss.hp>=3*400);
   assert.equal(BossEncounter.phase(full.boss).id,'FRENZY');
   assert.deepEqual(full.boss.boss.profile.flightCycle,solo.boss.boss.profile.flightCycle);
   assert.equal(BossEncounter.skillDisabled(full.boss,'red_dragon_aerial_breath'),false);
 });
});

test('half-health and scheduled quakes leave a real rock-pickup turn between warnings, even across persistence',()=>{
 const f=arena(['livia_card','colin_card','church_saint_card','viola_card']);
 f.put(f.boss,3,3); f.put(f.p1,2,4); f.put(f.p2,5,4);
 withCanonicalEngines(f.game,engine=>{
   f.boss.boss.firstTurn=9;
   engine.effect.applyDamage(f.boss,Math.ceil(f.boss.hp/2),{source:f.p1,kind:'INTERNAL'});
   const pickable=EnvironmentObjectEngine.adjacentCarryCandidate(f.map,f.boss,'BOULDER');
   assert.ok(pickable);
   const warning=plan(f,engine,12);
   assert.equal(warning.type,'WARNING');
   const area=plan(f,engine,13);
   assert.equal(area.type,'AREA');
   assert.deepEqual(area.warning.cells,warning.warning.cells);
   const recovery=plan(f,engine,14);
   assert.equal(recovery.type,'FETCH_BOULDER');
   const carried=AI.commitBossPositioning({map:f.map,unit:f.boss,plan:recovery});
   assert.equal(carried.object.id,pickable.id);
   f.boss.boss=JSON.parse(JSON.stringify(f.boss.boss));
   const deferred=plan(f,engine,15);
   assert.equal(deferred.type,'WARNING');
   assert.equal(deferred.warning.resolveRound,16);
   assert.equal(plan(f,engine,16).type,'AREA');
   assert.equal(plan(f,engine,17).type,'ATTACK');
 });
});

for(const stay of [true,false])test(`co-op turn loop settles the marked quake once (${stay?'hit':'evacuated'}) then permits a pickup`,()=>{
 const f=arena();
 f.put(f.boss,3,3);f.put(f.p1,2,3);f.put(f.p2,2,6);
 f.game.round=12;f.game.stageState.coopParty.lastRound=12;f.boss.boss.firstTurn=9;
 withCanonicalEngines(f.game,engine=>engine.effect.applyDamage(f.boss,Math.ceil(f.boss.hp/2),{source:f.p1,kind:'INTERNAL'}));
 let revision=2;
 const endRound=n=>{
   for(let seat=0;seat<2;seat++)
     assert.equal(cooperativeTacticalCore.reduce(f.game,{type:'END_TACTICAL_PHASE'},{seat,revision:revision++}).accepted,true);
   assert.equal(f.game.round,n+1);
 };
 endRound(12);
 const warning=f.boss.boss.warning;
 assert.equal(warning.resolveRound,13);
 assert.ok(warning.cells.some(c=>c.x===2&&c.y===3));
 if(!stay)f.put(f.p1,1,6);
 const hp=f.p1.hp;
 endRound(13);
 assert.equal(f.boss.boss.warning,null);
 assert.ok(stay?f.p1.hp<hp:f.p1.hp===hp);
 const pickable=EnvironmentObjectEngine.adjacentCarryCandidate(f.map,f.boss,'BOULDER');
 assert.ok(pickable);
 endRound(14);
 assert.equal(EnvironmentObjectEngine.carriedObjects(f.map,f.boss.id)[0]?.id,pickable.id);
 assert.equal(f.boss.boss.warning,null);
});
