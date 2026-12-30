import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection,
  experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {isCanonicalImmediateMapSkill,isCanonicalSpatialTransitSkill,isCanonicalLineTransitSkill,canonicalImmediateMapSkillOptions}
  from '../src/pvp-headless-map-skills.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase,SKILLS} from '../../js/skill-database.js';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';

const deck=Array(20).fill('imperial_swordsman_card');
const ph='PLAYER_TACTICAL_PHASE';
function make({characterId='nereia',enemy=false}={}){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:123});
 for(let seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 withCanonicalEngines(g,e=>{
   const u=e.unitRuntime.create({id:'caster',team:'P',characterId,
     x:0,y:5,map:g.battlefield.map,cores:g.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;g.units.push(u);
   if(enemy){const foe=e.unitRuntime.create({id:'enemy',team:'E',characterId:'imperial_swordsman',
     x:2,y:5,map:g.battlefield.map,cores:g.battlefield.cores});
     assert.ok(foe);delete foe._runtimeMap;g.units.push(foe);}
 });
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 assert.equal(g.phase,ph);
 return g;
}
function tiles(game,skillId){
 const actor=game.units.find(u=>u.id==='caster');
 const c=globalThis.TacticalActionController.create({
   actionState:()=>({map:game.battlefield.map,units:game.units,environmentState:game.environmentState}),
   unitAt:(x,y)=>game.units.find(u=>u.alive&&u.x===x&&u.y===y)||null
 });
 return c.mapTargetTiles(actor,SkillDatabase.get(skillId));
}
const command=(skillId,tile)=>({type:'CAST_MAP_SKILL',unitId:'caster',skillId,x:tile.x,y:tile.y});

test('one official capability contract covers future map spells; unknown / multi-stage mechanics stay blocked',()=>{
 const tsunami=SkillDatabase.get('nereia_tsunami');
 const collapse=SkillDatabase.get('velsa_dimension_collapse');
 assert.equal(isCanonicalImmediateMapSkill(tsunami),true);
 assert.equal(isCanonicalImmediateMapSkill(collapse),true);
 for(const id of ['angel_drop_enemy'])
   assert.equal(isCanonicalImmediateMapSkill(SkillDatabase.get(id)),false,id);
 assert.equal(isCanonicalImmediateMapSkill({...tsunami,id:'unknown',hydrologyFlood:null}),false);
 assert.equal(isCanonicalImmediateMapSkill({...tsunami,id:'unknown',utilityAction:{type:'UNKNOWN'}}),false);
 assert.equal(isCanonicalImmediateMapSkill({...tsunami,id:'unknown',statusEffects:[{type:'BURN'}]}),false);
 assert.equal(isCanonicalImmediateMapSkill({...tsunami,id:'unknown',areaDamage:{mode:'UNIMPLEMENTED'}}),false);
 assert.equal(isCanonicalImmediateMapSkill({...tsunami,id:'unknown',environmentForces:['UNKNOWN_ELEMENT']}),false);
 const fresh={...tsunami,id:'qa_future_flood_spell',name:'new spell by metadata'};
 SKILLS[fresh.id]=fresh;
 try{
  const g=make();g.units.find(u=>u.id==='caster').grantedSkills.push({skillId:fresh.id,remaining:null});
  const own=tacticalDebugProjection(g,0).units.find(u=>u.id==='caster');
  assert.ok(own.mapSkills.some(s=>s.id===fresh.id));
  const target=tiles(g,fresh.id)[0];
  assert.ok(target);
  const mp=g.units.find(u=>u.id==='caster').mana;
  assert.equal(resolveCanonicalPlayerCommand(g,command(fresh.id,target),0).accepted,true);
  assert.equal(g.units.find(u=>u.id==='caster').mana,mp-withCanonicalEngines(g,e=>e.unitRuntime.skillManaCost(g.units.find(u=>u.id==='caster'),fresh)));
 }finally{delete SKILLS[fresh.id];}
});

test('spatial-transit capability uses existing synchronous controller and closes unsafe metadata',()=>{
 const shadow=SkillDatabase.get('shadow_step');
 const wormhole=SkillDatabase.get('velsa_space_fold');
 assert.equal(isCanonicalSpatialTransitSkill(shadow),true);
 assert.equal(isCanonicalSpatialTransitSkill(wormhole),true);
 assert.equal(isCanonicalImmediateMapSkill(shadow),true);
 assert.equal(isCanonicalImmediateMapSkill(wormhole),true);
 const unsafe=[
   {...shadow,moveToTarget:false},
   {...shadow,ignorePath:false},
   {...shadow,areaDamage:{mode:'MAGIC_POWER'}},
   {...shadow,postEffects:[{type:'KNOCKBACK'}]},
   {...shadow,environmentForces:['FIRE']},
   {...wormhole,utilityAction:{type:'WORMHOLE_TRANSIT',persists:true}},
   {...wormhole,utilityAction:{...wormhole.utilityAction,damage:999}},
   {...wormhole,utilityAction:{type:'CARRY_ALLY'}},
   {...wormhole,moveToTarget:true},
   {...wormhole,channel:{duration:2}},
   {...wormhole,effects:{type:'UNKNOWN'}},
   {...wormhole,shape:'LINE'}
 ];
 for(const skill of unsafe)assert.equal(isCanonicalSpatialTransitSkill(skill),false,JSON.stringify(skill));
});

test('W_STEP and wormhole spend original resources and enter the actual destination without replaying movement',()=>{
 for(const skillId of ['shadow_step','velsa_space_fold']){
   const g=make({characterId:skillId==='shadow_step'?'nereia':'velsa'});
   if(skillId==='shadow_step')g.units.find(u=>u.id==='caster').grantedSkills.push({skillId,remaining:null});
   const actor=g.units.find(u=>u.id==='caster'),skill=SkillDatabase.get(skillId);
   const before={x:actor.x,y:actor.y,mana:actor.mana,
     sanity:actor.resources?.sanity?.value,randomState:g.randomState};
   const legal=tiles(g,skillId).filter(t=>t.x!==actor.x||t.y!==actor.y);
   assert.ok(legal.length>0,`canonical source must expose landing for ${skillId}`);
   const target=legal[0];
   const result=resolveCanonicalPlayerCommand(g,command(skillId,target),0);
   assert.equal(result.accepted,true);
   assert.deepEqual({x:actor.x,y:actor.y},{x:target.x,y:target.y});
   assert.equal(actor.mana,before.mana-(skill.manaCost||0));
   if(skill.resourceCosts?.sanity)
     assert.equal(actor.resources.sanity.value,before.sanity-skill.resourceCosts.sanity);
   assert.equal(actor.acted,true);assert.equal(actor.waited,true);
   assert.equal(g.randomState,before.randomState,'transit does not invent a hit or crit roll');
   assert.throws(()=>resolveCanonicalPlayerCommand(g,command(skillId,target),0),
     {code:'MAP_SKILL_ACTOR_UNAVAILABLE'});
 }
});

test('spatial transit rejects injected destination, cost and illegitimate seating without state change',()=>{
 const g=make({characterId:'velsa'}),t=tiles(g,'velsa_space_fold')[0];
 const initial=structuredClone(g);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{...command('velsa_space_fold',t),manaCost:0},0),
   {code:'INVALID_MAP_SKILL_COMMAND'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command('velsa_space_fold',{x:9999,y:9999}),0),
   {code:'ILLEGAL_MAP_SKILL_TARGET'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command('velsa_space_fold',t),1),
   {code:'NOT_YOUR_TURN'});
 assert.deepEqual(g,initial);
});

test('Nereia tsunami commits real flood, mana and turn via original MapSkill + Hydrology engines',()=>{
 const g=make();
 const legal=tiles(g,'nereia_tsunami');assert.ok(legal.length>0);
 const t=legal[0];const beforeMana=g.units.find(u=>u.id==='caster').mana,random=g.randomState,waterBefore=g.battlefield.map.tiles.reduce((sum,tile)=>sum+Number(tile.waterDepth||0),0);
 const out=resolveCanonicalPlayerCommand(g,command('nereia_tsunami',t),0);
 assert.equal(out.accepted,true);assert.equal(g.units.find(u=>u.id==='caster').mana,beforeMana-withCanonicalEngines(g,e=>e.unitRuntime.skillManaCost(g.units.find(u=>u.id==='caster'),SkillDatabase.get('nereia_tsunami'))));
 assert.equal(g.units.find(u=>u.id==='caster').acted,true);assert.equal(g.units.find(u=>u.id==='caster').waited,true);
 assert.ok(g.battlefield.map.tiles.reduce((sum,tile)=>sum+Number(tile.waterDepth||0),0)>waterBefore,'the directed tsunami deposits real water');
 assert.equal(g.randomState,random,'a deterministic flood need not invent hit/crit draws');
});

test('Velsa dimension collapse uses canonical mana, sanity, hit and crit RNG; no global Math.random',()=>{
 const start=make({characterId:'velsa',enemy:true});
 const legal=tiles(start,'velsa_dimension_collapse');
 const target=legal.find(t=>Math.abs(t.x-2)+Math.abs(t.y-5)<=2);
 assert.ok(target);
 const initial=structuredClone(start);
 const before=Object.fromEntries(initial.units.map(u=>[u.id,{hp:u.hp,mana:u.mana,sanity:u.resources?.sanity?.value}]));
 const originalRandom=Math.random;
 try{
  Math.random=()=>{throw Error('FORBIDDEN_GLOBAL_RANDOM_IN_AUTHORITATIVE_MAP_ATTACK')};
  const a=structuredClone(initial),b=structuredClone(initial);
  assert.equal(resolveCanonicalPlayerCommand(a,command('velsa_dimension_collapse',target),0).accepted,true);
  assert.equal(resolveCanonicalPlayerCommand(b,command('velsa_dimension_collapse',target),0).accepted,true);
  assert.deepEqual(a,b,'same state and server seed must have identical damage, RNG and events');
  assert.ok(a.units.find(u=>u.id==='enemy').hp<before.enemy.hp);
  assert.equal(a.units.find(u=>u.id==='caster').mana,before.caster.mana-SkillDatabase.get('velsa_dimension_collapse').manaCost);
  assert.equal(a.units.find(u=>u.id==='caster').resources.sanity.value,before.caster.sanity-15);
 }finally{Math.random=originalRandom}
});

test('map spell rejects client-forged damage, illegal targets, other seat, and multi-step skills without committing',()=>{
 const g=make(),t=tiles(g,'nereia_tsunami')[0];const before=structuredClone(g);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{...command('nereia_tsunami',t),damage:999999},0),
   {code:'INVALID_MAP_SKILL_COMMAND'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command('nereia_tsunami',{x:999,y:999}),0),
   {code:'ILLEGAL_MAP_SKILL_TARGET'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command('nereia_tsunami',t),1),
   {code:'NOT_YOUR_TURN'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command('shadow_step',t),0),
   {code:'FULL_SKILL_ORCHESTRATION_REQUIRED'});
 assert.deepEqual(g,before);
});

test('authoritative receipt and copy protect one-commit AOE spells against replays',()=>{
 const game=make(),t=tiles(game,'nereia_tsunami')[0];
 const initial=createAuthoritySession({initialState:game,core:experimentalTacticalCore});
 const envelope={protocol:PVP_COMMAND_PROTOCOL,commandId:'canonical-map-skill-0001',
   baseRevision:initial.revision,action:command('nereia_tsunami',t)};
 const {nextSession,duplicate}=commitAuthorityCommand({session:initial,seat:0,envelope,core:experimentalTacticalCore});
 assert.equal(duplicate,false);assert.equal(initial.revision,0);assert.equal(nextSession.revision,1);
 const mp=nextSession.state.units.find(u=>u.id==='caster').mana;
 const repeat=commitAuthorityCommand({session:nextSession,seat:0,envelope,core:experimentalTacticalCore});
 assert.equal(repeat.duplicate,true);assert.equal(repeat.nextSession.state.units.find(u=>u.id==='caster').mana,mp);
 assert.throws(()=>commitAuthorityCommand({session:nextSession,seat:0,
   envelope:{...envelope,commandId:'canonical-map-skill-0002'},core:experimentalTacticalCore}),
   {code:'STALE_REVISION'});
 const other=tacticalDebugProjection(nextSession.state,1);
 assert.ok(other.units.every(u=>u.team!=='P'||u.mapSkills===undefined),
   'an enemy cannot inspect our private attack choices');
});

test('Druid Starfall commits a Worker-certified aim and its original outer shockwave atomically',()=>{
 const g=make({characterId:'avreshi'});
 const caster=g.units.find(u=>u.id==='caster');
 globalThis.ResourceEngine.change(caster,'astralPower',60);
 const skill=SkillDatabase.get('avreshi_starfall');
 const aimed=tacticalDebugProjection(g,0).units.find(u=>u.id==='caster').aimOptions
   .find(a=>a.type==='CAST_MAP_SKILL'&&a.skillId===skill.id);
 assert.ok(aimed?.actionableTiles.length);
 const target=aimed.actionableTiles.find(t=>g.battlefield.map.tiles.some(r=>
   Math.abs(r.x-t.x)+Math.abs(r.y-t.y)===2&&!TacticalEngine.isBlockedByObject(g.battlefield.map,r.x,r.y)));
 assert.ok(target);
 const outer=g.battlefield.map.tiles.find(r=>
   Math.abs(r.x-target.x)+Math.abs(r.y-target.y)===2&&!TacticalEngine.isBlockedByObject(g.battlefield.map,r.x,r.y)&&
   (r.x!==caster.x||r.y!==caster.y));
 assert.ok(outer);
 let enemy;
 withCanonicalEngines(g,e=>{
   enemy=e.unitRuntime.create({id:'starfall-outer-enemy',team:'E',characterId:'imperial_swordsman',
     x:outer.x,y:outer.y,map:g.battlefield.map,cores:g.battlefield.cores});
   assert.ok(enemy);delete enemy._runtimeMap;g.units.push(enemy);
 });
 const before={mana:caster.mana,astral:caster.resources.astralPower.value,hp:enemy.hp};
 const out=resolveCanonicalPlayerCommand(g,command(skill.id,target),0);
 assert.equal(out.accepted,true);
 assert.equal(caster.mana,before.mana);
 assert.equal(caster.resources.astralPower.value,before.astral-skill.resourceCosts.astralPower);
 assert.equal(caster.acted,true);
 assert.ok(enemy.hp<before.hp||enemy.x!==outer.x||enemy.y!==outer.y,'official outer shockwave must not be bypassed');
});

test('real spatial fold across a blocking object commits one CAST receipt, no WALK through terrain',async()=>{
 const {projectCanonicalRendererSnapshot}=await import('../src/pvp-headless-presentation.mjs');
 const g=make({characterId:'velsa'}),actor=g.units.find(u=>u.id==='caster'),map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:0,snowDepth:0,iceThickness:0});
 Object.assign(actor,{x:2,y:3,z:0,acted:false,moved:false,waited:false});
 map.objects=[{id:'fold-block',type:'ROCK',x:3,y:3,blocksMovement:true}];
 const target=tiles(g,'velsa_space_fold').find(t=>t.x===4&&t.y===3);
 assert.ok(target);const mana=actor.mana,sanity=actor.resources.sanity.value;
 const result=experimentalTacticalCore.reduce(g,command('velsa_space_fold',target),{seat:0,revision:70});
 assert.equal(result.accepted,true);
 const projected=projectCanonicalRendererSnapshot(result.state,0,71).presentation.battleEvents;
 const clips=projected.filter(e=>e.unitId===actor.id&&e.type==='UNIT_ANIMATION');
 assert.equal(clips.length,1);const e=clips[0];
 assert.equal(e.state,'CAST');assert.equal(e.kind,'TELEPORT');assert.equal(e.transitCommitted,true);
 assert.equal(e.transitAt,.5);assert.deepEqual(e.path.map(({x,y})=>[x,y]),[[2,3],[4,3]]);
 assert.equal(actor.mana,mana-30);assert.equal(actor.resources.sanity.value,sanity-10);
 assert.equal(projectCanonicalRendererSnapshot(result.state,1,71).presentation.battleEvents.some(e=>e.skillId==='velsa_space_fold'),false);
});

test('real raven delivery keeps native flight without duplicate CAST while consuming the original action',async()=>{
 const {ItemRuntimeEngine}=await import('../../js/item-runtime-engine.js');
 const {UnitAnimationEngine}=await import('../../js/unit-animation-engine.js');
 const {MODEL_ROUTES,selectMotion,sampleMotionPhase}=await import('../../js/roster-battle-routes.js');
 const g=make({characterId:'avreshi'}),a=g.units.find(u=>u.id==='caster'),map=g.battlefield.map;
 let b;
 withCanonicalEngines(g,e=>{
   assert.ok(e.unitRuntime.shiftForm(a,'RAVEN',{emit:false}));
   b=e.unitRuntime.create({id:'recipient',team:'P',characterId:'imperial_swordsman',x:a.x+1,y:a.y,map,cores:g.battlefield.cores});
   assert.ok(b);delete b._runtimeMap;g.units.push(b);
   assert.ok(ItemRuntimeEngine.addItem(a,'hp_potion_small',{source:'DEBUG'}));
   UnitAnimationEngine.clear();UnitAnimationEngine.observe({units:g.units});
   const ctrl=globalThis.TacticalActionController.create({
     TEAM:{PLAYER:'P',ENEMY:'E'},actionState:()=>({map,units:g.units,environmentState:g.environmentState}),
     canUseSkill:(u,s)=>e.unitRuntime.canUseSkill(u,s),consumeSkill:(u,s)=>e.unitRuntime.consumeSkill(u,s),
     unitAt:(x,y)=>g.units.find(u=>u.alive&&u.x===x&&u.y===y),
     setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},setMode:()=>{},render:()=>{},pushLog:()=>{},checkMatchEnd:()=>false
   });
   assert.equal(ctrl.executeUtilitySkill(a,b,SkillDatabase.get('avreshi_item_delivery')),true);
   const events=UnitAnimationEngine.drain();assert.equal(events.filter(e=>e.type==='ITEM_TRANSFER').length,1);
   assert.equal(events.some(e=>e.type==='UNIT_ANIMATION'&&e.unitId===a.id),false);
   assert.equal(a.acted,true);assert.equal(a.waited,true);
   assert.equal(ItemRuntimeEngine.list(a).length,0);assert.equal(ItemRuntimeEngine.list(b).length,1);
   assert.equal(selectMotion(MODEL_ROUTES.avreshi_raven,{verticalMode:'FLYING'},'IDLE',{}),'Fly');
   assert.deepEqual([.1,.5,.8].map(p=>sampleMotionPhase(MODEL_ROUTES.avreshi_raven,'IDLE',{},p,{verticalMode:'FLYING'})),[.1,.5,.8]);
   assert.equal(selectMotion(MODEL_ROUTES.avreshi_raven,{verticalMode:'FLYING'},'CAST',{skillId:'avreshi_share_vision'}),'CT2_Raven_VisionCall');
 });
});
