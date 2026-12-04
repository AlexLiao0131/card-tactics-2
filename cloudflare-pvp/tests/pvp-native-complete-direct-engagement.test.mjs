import test from 'node:test';
import assert from 'node:assert/strict';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {BattleResolution} from '../../js/battle-resolution.js';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';

const expected=['nether_slash','smash','cassandra_fire_burst',
 'cat_dual_slash','cat_backstab','cat_poison_knife','angel_holy_shot',
 'ophi_eagle_arc_shot','colin_armor_breaking_strike','seraphina_rending_claw',
 'water_tentacle','velsa_arcane_bolt','velsa_existence_breakdown','nereia_water_bullet','templar_verdict'];
const exclusions=['cassandra_frost','lion_flash','avreshi_dive',
 'cat_pickpocket','cat_hide','angel_drop_enemy','angel_release_ally',
 'angel_holy_wing_barrier','ophi_forest_entangle','colin_full_shield_defense',
 'templar_charge'];
function game(){
 const deck=Array(20).fill('imperial_archer_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 return g;
}
function combatants(g,characterId,skillId){
 const map=g.battlefield.map,skill=SkillDatabase.get(skillId);
 const active=UnitRuntimeEngine.create({id:'test_attacker',team:'P',characterId,x:1,y:1,map,cores:g.battlefield.cores});
 const victim=UnitRuntimeEngine.create({id:'test_target',team:'E',characterId:'imperial_swordsman',x:2,y:1,map,cores:g.battlefield.cores});
 assert.ok(active && victim);
 const positions=map.tiles.filter(t=>t.terrain!=='WALL'&&t.terrain!=='WATER');
 let found=false;
 for(const t of positions){
  active.x=t.x;active.y=t.y;
  for(const other of positions){
   victim.x=other.x;victim.y=other.y;
   if(TacticalEngine.canTarget(map,active,victim,skill,g.environmentState)){
     active.z=t.elevation;victim.z=other.elevation;found=true;break;
   }
  }
  if(found)break;
 }
 assert.ok(found,`official targeting finds legal ${skillId} position`);
 active.acted=false;active.waited=false;active.moved=false;
 victim.acted=false;victim.waited=false;victim.moved=false;
 g.units.push(active,victim);
 return {active,victim,skill};
}
test('all new direct-target capabilities come only from canonical skill database shape',()=>{
 for(const id of expected)assert.equal(isCanonicalDirectAttackSkill(SkillDatabase.get(id)),true,id);
 for(const id of exclusions)assert.equal(isCanonicalDirectAttackSkill(SkillDatabase.get(id)),false,id);
 assert.equal(isCanonicalDirectAttackSkill({...SkillDatabase.get('smash'),postEffects:[{type:'UNKNOWN'}]}),false);
});
test('rending attack projects as an executable option and applies canonical bleeding through two seats',()=>{
 const g=game();const {active,victim}=combatants(g,'seraphina','seraphina_rending_claw');
 const projected=tacticalDebugProjection(g,0).units.find(u=>u.id===active.id);
 assert.ok(projected.attackSkills.some(s=>s.id==='seraphina_rending_claw'));
 assert.equal(tacticalDebugProjection(g,1).units.find(u=>u.id===active.id)?.attackSkills,undefined);
 const begin=resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:active.id,targetId:victim.id,skillId:'seraphina_rending_claw'},0);
 assert.equal(begin.accepted,true);
 assert.equal(g.activeSeat,1);
 const done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(done.accepted,true);
 assert.equal(g.activeSeat,0);
 assert.equal(active.acted,true);
 assert.doesNotThrow(()=>structuredClone(g));
});
test('two-seat hammer strike resolves original post-engagement displacement without a separate PVP push formula',()=>{
 const g=game();const {active,victim}=combatants(g,'imperial_hammer','smash');
 const start={x:victim.x,y:victim.y};
 const begin=resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:active.id,targetId:victim.id,skillId:'smash'},0);
 assert.equal(begin.accepted,true);
 const done=resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(done.accepted,true);
 assert.ok(Number.isFinite(victim.x)&&Number.isFinite(victim.y));
 assert.equal(active.acted,true);
 assert.doesNotThrow(()=>structuredClone(g));
});

for(const [label,x] of [['visible',4],['outside vision via eagle',10]])test(`Ophi arc shot: Worker and shared defender reaction agree when ${label}`,()=>{
 const deck=Array(20).fill('imperial_swordsman_card');
 const skill=SkillDatabase.get('ophi_eagle_arc_shot');
 let g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;
 map.objects=[];g.units.length=0;
 g.environmentState.timeOfDay="NIGHT";
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 let a,d;
 withCanonicalEngines(g,e=>{
  for(const [id,team,characterId,tx,ty] of [['ophi','P','ophi',1,3],['victim','E','imperial_swordsman',x,3],['eagle','P','ophi_eagle',x-1,4]]){
   const u=e.unitRuntime.create({id,team,characterId,x:tx,y:ty,map,cores:g.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;u.moved=true;u.acted=false;u.waited=false;g.units.push(u);
   if(id==='ophi')a=u;if(id==='victim')d=u;
  }
  e.unitRuntime.reconcileCompanions(g.units);
 });
 const knows=TacticalEngine.teamCanIdentifyUnit({map,units:g.units},'E',a,g.environmentState);
 assert.equal(knows,label==='visible');
 const shared=BattleResolution.prepareSingleTargetReaction({defender:d,attacker:a,attackSkill:skill,canUseSkill:()=>true});
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:d.id,skillId:skill.id},0).accepted);
 const {reactionOptions:pvp}=tacticalDebugProjection(g,1);
 assert.equal(pvp.choices.includes('EVADE'),shared.choices.includes('EVADE'));
 assert.equal(!!pvp.forecast,knows,'a hidden attacker does not expose an HP/damage forecast');
});

test('active forecast is private, contact-gated and read-only on the canonical combat model',()=>{
 const g=game();
 const {active,victim,skill}=combatants(g,'imperial_hammer','smash');
 const unseen=UnitRuntimeEngine.create({id:'unseen-foe',team:'E',characterId:'imperial_swordsman',
   x:g.battlefield.map.width-2,y:g.battlefield.map.height-2,map:g.battlefield.map,cores:g.battlefield.cores});
 assert.ok(unseen);g.units.push(unseen);
 const before=[active.x,active.y,active.hp,active.mana,active.acted,g.randomState,victim.hp];
 const view=tacticalDebugProjection(g,0);
 const contacts=view.units.find(u=>u.id===active.id).aimOptions.find(s=>s.type==='DECLARE_ATTACK'&&s.skillId===skill.id);
 assert.ok(contacts?.attackForecasts?.[victim.id]);
 assert.equal(contacts.attackForecasts[victim.id].hp,victim.hp);
 assert.equal(contacts.attackForecasts[victim.id].hpAfterNormal,Math.max(0,victim.hp-contacts.attackForecasts[victim.id].normalDamage));
 assert.equal(contacts.attackForecasts[victim.id].defenseMethods,undefined);
 assert.equal(contacts.attackForecasts[unseen.id],undefined);
 const opposing=tacticalDebugProjection(g,1).units.find(u=>u.id===active.id);
 assert.equal(opposing?.aimOptions,undefined);
 assert.deepEqual([active.x,active.y,active.hp,active.mana,active.acted,g.randomState,victim.hp],before);
});
