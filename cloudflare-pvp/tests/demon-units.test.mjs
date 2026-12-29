import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
import {isCanonicalDirectEffectSkill} from '../src/pvp-headless-effect-skills.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {BattleEngine} from '../../js/battle-engine.js';
import {VisualDatabase} from '../../js/visual-database.js';
import {VfxDatabase} from '../../js/vfx-database.js';
import {PackEngine} from '../../js/pack-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {officialEngagementForecast} from '../../js/battle-engagement-forecast.js';
const ids=['demon_imp','demon_warrior','demon_hellhound','demon_succubus'];
const cards=ids.map(id=>id+'_card');const deck=cards.flatMap(id=>Array(5).fill(id));
const flat=()=>({id:'demon-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null}))});
const add=(map,id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map});
const skill=id=>SkillDatabase.get(id);
const hit=(map,a,b,s)=>TacticalEngine.resolve(map,a,b,s,{forceHit:true,disableCrit:true}).result;
const hooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}});
function game(characterId,enemyX=4){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:123});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 withCanonicalEngines(g,e=>{
  const u=(id,team,c,x,y)=>{const a=e.unitRuntime.create({id,team,characterId:c,x,y,map,cores:g.battlefield.cores});delete a._runtimeMap;Object.assign(a,{moved:false,acted:false,waited:false});g.units.push(a);return a;};
  u('actor','P',characterId,3,4);u('enemy','E','imperial_swordsman',enemyX,4);
 });
 g.randomState=1;return g;
}
const who=(g,id)=>g.units.find(u=>u.id===id);
const cast=(g,id)=>resolveCanonicalPlayerCommand(g,{type:'CAST_EFFECT_SKILL',unitId:'actor',skillId:id,targetId:'enemy'},0);
const strike=(g,id)=>{assert.equal(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:'actor',targetId:'enemy',skillId:id},0).accepted,true);return resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);};

test('four collectible units, valid twenty-card faction deck, no summon-card leakage',()=>{
 assert.equal(LoadoutDatabase.validate(),true);assert.equal(validateOfficialDeck(deck).valid,true);
 const group=PackDatabase.cards('DEMON_SUPPLEMENT');assert.deepEqual(group.map(c=>c.id),['velsa_card',...cards,'spell_demon_doom_mark','spell_demon_contract_call']);assert.deepEqual(PackEngine.open('DEMON_FIXED').cards,group.map(c=>c.id));
 const auto=DeckEngine.autoBuild('DEMON_SUPPLEMENT');assert.ok(DeckEngine.validate(auto).valid);assert.ok(auto.every(id=>group.some(c=>c.id===id)));
 assert.equal(CardDatabase.canPersist(CardDatabase.get('felguard_card')),false);assert.deepEqual(PackDatabase.cards('WARLOCK_SUPPLEMENT').map(c=>c.id),['viola_card']);
 for(const [i,id] of ids.entries()){
  const c=LoadoutDatabase.resolveCharacter(id),card=CardDatabase.get(cards[i]);assert.equal(card.unitType,'UNIT');assert.equal(card.cost,[2,3,3,4][i]);assert.ok(CardDatabase.canPersist(card));assert.ok(DeckEngine.opponentCardPool().some(x=>x.id===card.id));assert.equal(c.faction,'DEMON');assert.ok(c.skills.every(id=>SkillDatabase.get(id)));assert.ok(c.passives.every(id=>SkillDatabase.getPassive(id)));assert.equal(VisualDatabase.characterBattle(c.visualId).kind,i===2?'QUADRUPED':'FIGURE');
  const map=flat(),u=add(map,id,'P',id,3,4);assert.ok(u.hp>0);assert.equal(Object.keys(u.resources||{}).filter(key=>key!=='mana').length,0);
 }
});

test('warrior damage bonus is conditional, not a persistent stat change; real Viola curse and dispel',()=>{
 const map=flat(),a=add(map,'war','P',ids[1],3,4),d=add(map,'target','E','imperial_swordsman',4,4),v=add(map,'viola','P','viola',3,5),s=skill('demon_axe_strike');const atk=a.character.combat.atk;
 const normal=hit(map,a,d,s);assert.equal(normal.targetDamageMultiplier,undefined);
 EffectEngine.apply({source:v,target:d,effect:skill('viola_weakness_curse').effects[0]});const result=hit(map,a,d,s);assert.equal(result.targetDamageMultiplier,1.25);assert.ok(result.damage>normal.damage);assert.equal(a.character.combat.atk,atk);
 const forecast=officialEngagementForecast({map,units:[a,d,v],attacker:a,defender:d,skill:s});assert.equal(forecast.normalDamage,result.damage);
 const before=d.hp,actual=createBattleResolution({random:()=>.4}).resolve({map,units:[a,d,v],initiator:a,target:d,skill:s},hooks());assert.equal(actual.results[0].result.targetDamageMultiplier,1.25);assert.equal(before-d.hp,actual.results[0].result.damage);
 EffectEngine.apply({source:v,target:d,effect:{type:'DISPEL',classification:'NEGATIVE'}});assert.equal(hit(map,a,d,s).targetDamageMultiplier,undefined);
 d.effects.push({classification:'NEGATIVE',tags:['CURSE'],remaining:0});assert.equal(hit(map,a,d,s).targetDamageMultiplier,undefined);
});

test('hellhound threshold uses current HP and current maximum; common bite causes actual bleeding',()=>{
 const map=flat(),a=add(map,'dog','P',ids[2],3,4),d=add(map,'target','E','imperial_swordsman',4,4),s=skill('demon_hound_bite');
 d.hp=Math.floor(d.character.combat.hp*.35)+1;assert.equal(hit(map,a,d,s).targetDamageMultiplier,undefined);
 d.hp--;assert.equal(hit(map,a,d,s).targetDamageMultiplier,1.25);d.hp=d.character.combat.hp;
 const out=createBattleResolution({random:()=>.4}).resolve({map,units:[a,d],initiator:a,target:d,skill:s},hooks());assert.ok(out.results[0].result.hit);assert.ok(d.effects.some(e=>e.id==='BLEEDING'));const before=d.hp;EffectEngine.tick(d,{units:[a,d]});assert.ok(d.hp<before);
 assert.ok(TacticalEngine.reachable(map,[a,d],a).size>TacticalEngine.reachable(map,[a,d],d).size);assert.equal(VisualDatabase.characterBattle(a.character.visualId).quadruped.species,'HOUND');
});

test('new effect and damage spells are supported by native Worker contracts and reuse VFX routes',()=>{
 for(const id of ['demon_imp_hex','demon_seduction','demon_enfeeble']){assert.ok(isCanonicalDirectEffectSkill(skill(id)));assert.ok(VfxDatabase.routeSkill(id).length);}
 for(const id of ['demon_ember_bolt','demon_dark_bolt','demon_axe_strike','demon_hound_bite'])assert.ok(isCanonicalDirectAttackSkill(skill(id)),id);
 for(const id of ['demon_ember_bolt','demon_dark_bolt','demon_hound_bite'])assert.ok(VfxDatabase.routeSkill(id).length,id);
});

test('PVP imp curse commits standard debuff and costs mana/action; no repeat action',()=>{
 const g=game(ids[0],5),a=who(g,'actor'),d=who(g,'enemy'),mana=a.mana,def=d.character.combat.def;
 assert.ok(cast(g,'demon_imp_hex').accepted);assert.equal(a.mana,mana-10);assert.equal(a.acted,true);assert.equal(d.character.combat.def,def-6);assert.ok(d.effects.some(e=>e.tags?.includes('CURSE')));assert.throws(()=>cast(g,'demon_imp_hex'));
});

test('PVP succubus charm commits the standard pursuit rule, not a team switch',()=>{
 const g=game(ids[3],5),a=who(g,'actor'),d=who(g,'enemy'),mana=a.mana;assert.ok(cast(g,'demon_seduction').accepted);assert.equal(a.mana,mana-18);assert.equal(a.acted,true);const e=d.effects.find(x=>x.id==='DEMON_SEDUCTION');assert.ok(e);assert.equal(e.control.type,'PURSUIT_SOURCE');assert.equal(e.sourceUnitId,a.id);assert.equal(d.team,'E');
});

test('PVP succubus weakening curse reduces real attack damage',()=>{
 const g=game(ids[3],4),map=g.battlefield.map,a=who(g,'actor'),d=who(g,'enemy'),s=skill('slash');const before=hit(map,d,a,s).damage;
 assert.ok(cast(g,'demon_enfeeble').accepted);assert.equal(d.character.modifiers.damageDealtMultiplier,.8);assert.ok(hit(map,d,a,s).damage<before);assert.equal(a.acted,true);
});

test('PVP warrior and dog run canonical attack/reaction, conditional damage and bleed',()=>{
 let g=game(ids[1]),a=who(g,'actor'),d=who(g,'enemy');withCanonicalEngines(g,e=>e.effect.apply({source:a,target:d,effect:skill('demon_imp_hex').effects[0]}));let before=d.hp;const expected=hit(g.battlefield.map,a,d,skill('demon_axe_strike')).damage;let out=strike(g,'demon_axe_strike');assert.ok(out.accepted);assert.equal(a.acted,true);assert.ok(before-d.hp>=expected);
 g=game(ids[2]);a=who(g,'actor');d=who(g,'enemy');out=strike(g,'demon_hound_bite');assert.ok(out.accepted);assert.ok(d.effects.some(e=>e.id==='BLEEDING'));assert.equal(a.acted,true);
});

test('PVP fire bolt burns using ordinary water-extinguishable status, not hero hellfire',()=>{
 const g=game(ids[0],5),a=who(g,'actor'),d=who(g,'enemy'),mana=a.mana;assert.ok(strike(g,'demon_ember_bolt').accepted);assert.equal(a.mana,mana-10);assert.ok(d.effects.some(e=>e.id==='BURN'));withCanonicalEngines(g,e=>e.effect.exchangeWaterBurn(d,9999));assert.ok(!d.effects.some(e=>e.id==='BURN'));assert.ok(!d.effects.some(e=>e.id==='HELLFIRE_BURN'));
});

test('PVP can deploy a collectible demon from real hand and pay crystal cost',()=>{
 const d=Array(20).fill(cards[0]);let g=createOpeningGame({decks:[d,d],serverSeed:123});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;beginCanonicalPlayerCardPhase(g);
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0],crystals=g.cards[0].crystals;
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:d[0],x:p.x,y:p.y},0).accepted);assert.equal(g.cards[0].crystals,crystals-2);assert.ok(g.units.some(u=>u.character.id===ids[0]));
});

for(const [hunterId,targetId,attackId,field,expected] of [
 ['demon_warrior','imperial_swordsman','demon_axe_strike','targetDamageMultiplier',1.25],
 ['demon_hellhound','livia','demon_hound_bite','targetAccuracyBonus',10],
])test('ordinary AI reorders a useful curse caster before an already-in-range '+hunterId+' and selects the curse',async()=>{
 const map=flat(),war=add(map,'war','E',hunterId,3,4),imp=add(map,'imp','E',ids[0],4,3),enemy=add(map,'target','P',targetId,4,4);const units=[war,imp,enemy],world={map,units,round:3,phase:'P',stage:{ruleset:'VERSUS'},environmentState:null,enemyCardState:null,matchResult:null};
 const logs=[],casts=[],timers=new Map();let seq=0,pending=null;const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
 const source=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
 const sandbox={window:browser,globalThis:{UnitRuntimeEngine,SkillDatabase,BattleResolution:globalThis.BattleResolution},TacticalEngine,DeploymentEngine:globalThis.DeploymentEngine,BattleResolution:globalThis.BattleResolution,performance:{now:()=>0},setTimeout:fn=>{timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)};vm.runInNewContext(source,sandbox);
 const ctx={TEAM:{ENEMY:'E',PLAYER:'P'},PHASE:{ENEMY:'E'},state:()=>world,map:()=>map,actionState:()=>world,geminiEnabled:()=>false,skillList:u=>SkillDatabase.list(u.character.skills),targetType:s=>s.targetType||'SINGLE',canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),canUnitCapture:()=>false,turnActors:t=>units.filter(u=>u.alive&&u.team===t),living:t=>units.filter(u=>u.alive&&u.team===t),resetActions:()=>{},setPhase:p=>{world.phase=p;},clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:()=>{},render:()=>{},emitState:()=>{},checkMatchEnd:()=>false,pendingEnemyAttack:()=>pending,setPendingEnemyAttack:p=>{pending=p},setMode:()=>{},beginPlayerTurn:()=>{world.phase='P'},coreForOwner:()=>null,
 aiExecuteSkill:attack=>{const {attacker,defender,skill}=attack;casts.push([attacker.id,skill.id]);assert.ok(UnitRuntimeEngine.consumeSkill(attacker,skill));for(const effect of skill.effects||[])EffectEngine.apply({source:attacker,target:defender,effect});attacker.acted=true;attacker.waited=true;return true;},aiForecast:(u,t,s)=>officialEngagementForecast({map,units,attacker:u,defender:t,skill:s}),combatTargets:u=>units.filter(v=>v.team!==u.team),traverseUnitPath:(u,[dest])=>{u.x=dest.x;u.y=dest.y;VerticalMobilityEngine.syncUnit(u,dest);return{completed:true};}};
 const controller=browser.TacticalEnemyController.create(ctx);controller.runPhase();
 for(let i=0;i<100&&!pending;i++){const next=timers.entries().next();if(next.done)break;const [id,fn]=next.value;timers.delete(id);fn();for(let j=0;j<10;j++)await Promise.resolve();}
 assert.deepEqual(casts,[['imp','demon_imp_hex']],logs.join('\n'));assert.ok(pending,logs.join('\n'));assert.equal(pending.attacker.id,war.id);assert.equal(pending.skill.id,attackId);assert.equal(hit(map,war,enemy,pending.skill)[field],expected);
});

test('actual shared quadruped renderer builds canine geometry and articulates the bite jaw',async()=>{
 const {UnitRenderer}=await import('../../js/unit-renderer.js');
 const old=globalThis.BABYLON;
 class Vec{constructor(x=0,y=0,z=0){this.set(x,y,z)}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}clone(){return new Vec(this.x,this.y,this.z)}}
 class Node{constructor(name){this.name=name;this.position=new Vec();this.rotation=new Vec();this.scaling=new Vec(1,1,1)}}
 globalThis.BABYLON={TransformNode:Node,MeshBuilder:{CreateSphere:name=>new Node(name)}};
 try{
  const renderer=Object.create(UnitRenderer.prototype);renderer.scene={};renderer.figureMaterial=(id,c)=>({id,c});
  const def=VisualDatabase.characterBattle('demon_hellhound_default'),entry=renderer.createQuadruped({id:'hound'},def);entry.definition=def;
  assert.equal(entry.kind,'QUADRUPED');assert.ok(entry.meshes.some(m=>m.name.startsWith('hound-ridge-')));assert.ok(!entry.meshes.some(m=>m.name.startsWith('cat-spot-')));
  const muzzle=entry.meshes.find(m=>m.name.startsWith('cat-muzzle-'));assert.ok(muzzle.position.z>.39);assert.ok(entry.quadParts.jaw);assert.ok(entry.quadParts['front-l-paw']);
  const before=entry.quadParts.jaw.rotation.x;renderer.applyQuadrupedAttack(entry,{facing:'E',skillId:'demon_hound_bite',audio:{weaponKind:'FANGS'}},.2);assert.notEqual(entry.quadParts.jaw.rotation.x,before);
 }finally{if(old===undefined)delete globalThis.BABYLON;else globalThis.BABYLON=old;}
});

test('curse tracker adds exactly ten accuracy rating, never extra HP damage or blood mechanics',()=>{
 const map=flat(),dog=add(map,'tracker','P','demon_hellhound',3,4),d=add(map,'prey','E','livia',4,4),i=add(map,'imp','P','demon_imp',3,5),succubus=add(map,'succubus','P','demon_succubus',3,6),s=skill('demon_hound_bite');
 const stat=dog.character.modifiers?.accuracy??0,normal=hit(map,dog,d,s),baseline=officialEngagementForecast({map,units:[dog,d,i,succubus],attacker:dog,defender:d,skill:s});
 EffectEngine.apply({source:i,target:d,effect:skill('demon_imp_hex').effects[0]});
 const cursed=hit(map,dog,d,s);assert.equal(cursed.targetAccuracyBonus,10);assert.equal(cursed.targetDamageMultiplier,undefined);assert.equal(cursed.accuracy-normal.accuracy,10);
 assert.equal(officialEngagementForecast({map,units:[dog,d,i,succubus],attacker:dog,defender:d,skill:s}).hit,Math.min(99,baseline.hit+10));
 EffectEngine.apply({source:succubus,target:d,effect:skill('demon_enfeeble').effects[0]});
 const both=hit(map,dog,d,s);assert.equal(both.targetAccuracyBonus,10);assert.equal(both.damage,cursed.damage);assert.equal(dog.character.modifiers?.accuracy??0,stat);
 EffectEngine.apply({source:i,target:d,effect:{type:'DISPEL',classification:'NEGATIVE'}});
 assert.equal(hit(map,dog,d,s).targetAccuracyBonus,undefined);assert.equal(hit(map,dog,d,s).hc,normal.hc);
 d.effects.push({classification:'NEGATIVE',id:'fake-expired-curse',tags:['CURSE'],remaining:0});
 assert.equal(hit(map,dog,d,s).targetAccuracyBonus,undefined);
 d.hp=Math.floor(d.character.combat.hp*.35);
 assert.equal(hit(map,dog,d,s).targetDamageMultiplier,1.25);
});

test('all pursuit skills release only source-bound control on death, leave curses intact and do not revive old charm',()=>{
 for(const [casterId,skillId] of [['demon_succubus','demon_seduction'],['sea_siren','sea_siren_lure'],['safiya','safiya_enchantment_dance']]){
  const map=flat(),caster=add(map,'lure-'+casterId,'P',casterId,3,4),target=add(map,'victim-'+casterId,'E','imperial_swordsman',4,4),other=add(map,'other-'+casterId,'P','demon_warrior',4,5),viola=add(map,'viola-'+casterId,'P','viola',3,6),units=[caster,target,other,viola];
  const charm=skill(skillId).effects[0];EffectEngine.apply({source:caster,target,effect:charm});EffectEngine.apply({source:viola,target,effect:skill('viola_weakness_curse').effects[0]});
  assert.equal(TacticalEngine.canTarget(map,target,other,skill('slash')),false,skillId);assert.equal(TacticalEngine.actorCanTrackTarget(map,units,target,other),false);
  caster.hp=0;
  const death=DeathLifecycleEngine.create({stageEvent:()=>{},cardStateFor:()=>null,pushLog:()=>{},units:()=>units,allowRewards:()=>false});
  assert.equal(death.finalize(caster),true);assert.ok(!target.effects.some(e=>e.id===charm.id));assert.ok(target.effects.some(e=>e.id==='CURSE_WEAKNESS'));
  assert.equal(TacticalEngine.canTarget(map,target,other,skill('slash')),true);assert.ok(TacticalEngine.reachable(map,units,target).size>0);
  caster.hp=1;caster.alive=true;assert.equal(TacticalEngine.canTarget(map,target,other,skill('slash')),true);
 }
});

test('canonical roster rebind removes orphaned pursuit, preserves live source and unrelated control',()=>{
 const map=flat(),c=add(map,'legacy-lure','P','demon_succubus',3,4),d=add(map,'legacy-victim','E','imperial_swordsman',4,4),v=add(map,'legacy-viola','P','viola',3,5);
 EffectEngine.apply({source:c,target:d,effect:skill('demon_seduction').effects[0]});
 EffectEngine.apply({source:v,target:d,effect:skill('viola_slow_curse').effects[0]});
 UnitRuntimeEngine.syncLiveRoster([c,d,v],map);assert.ok(d.effects.some(e=>e.id==='DEMON_SEDUCTION'));
 UnitRuntimeEngine.syncLiveRoster([d,v],map);assert.ok(!d.effects.some(e=>e.id==='DEMON_SEDUCTION'));assert.ok(d.effects.some(e=>e.id==='CURSE_SLOW'));
});

test('PVP curse tracker settles ordinary bite once and uses same forecast, no extra action',()=>{
 const g=game('demon_hellhound'),a=who(g,'actor'),d=who(g,'enemy');
 withCanonicalEngines(g,e=>{const imp=e.unitRuntime.create({id:'curse-pvp-imp',team:'P',characterId:'demon_imp',x:3,y:5,map:g.battlefield.map});g.units.push(imp);e.effect.apply({source:imp,target:d,effect:skill('demon_imp_hex').effects[0]});});
 const expected=hit(g.battlefield.map,a,d,skill('demon_hound_bite'));assert.equal(expected.targetAccuracyBonus,10);
 const before=d.hp;assert.ok(strike(g,'demon_hound_bite').accepted);assert.ok(a.acted);assert.ok(d.hp<=before);assert.ok(d.effects.some(e=>e.id==='BLEEDING'));
 assert.throws(()=>strike(g,'demon_hound_bite'));assert.equal(d.effects.filter(e=>e.id==='BLEEDING').length,1);
});

test('PVP attacker kills lure and freed ally can target another opponent through same command path',()=>{
 const g=game('demon_warrior'),actor=who(g,'actor'),caster=who(g,'enemy'),map=g.battlefield.map;
 withCanonicalEngines(g,e=>{
   const lure=e.unitRuntime.create({id:'lure-pvp',team:'E',characterId:'demon_succubus',x:4,y:4,map});lure.hp=1;g.units.splice(g.units.indexOf(caster),1,lure);
   const freed=e.unitRuntime.create({id:'freed-pvp',team:'P',characterId:'imperial_swordsman',x:3,y:5,map}),next=e.unitRuntime.create({id:'next-pvp',team:'E',characterId:'imperial_swordsman',x:4,y:5,map});g.units.push(freed,next);
   for(const u of [lure,freed,next])Object.assign(u,{moved:false,acted:false,waited:false});
   e.effect.apply({source:lure,target:freed,effect:skill('demon_seduction').effects[0]});
 });
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:'freed-pvp',targetId:'next-pvp',skillId:'slash'},0));
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:actor.id,targetId:'lure-pvp',skillId:'demon_axe_strike'},0).accepted);
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1).accepted);
 assert.equal(who(g,'lure-pvp').alive,false);assert.ok(!who(g,'freed-pvp').effects.some(e=>e.id==='DEMON_SEDUCTION'));
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'DECLARE_ATTACK',attackerId:'freed-pvp',targetId:'next-pvp',skillId:'slash'},0).accepted);
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1).accepted);
});

test('same PvP RNG contact misses without curse and hits with tracking; dispel removes benefit',()=>{
 const run=(mode)=>{
   const g=game('demon_hellhound'),map=g.battlefield.map,old=who(g,'enemy');
   withCanonicalEngines(g,e=>{
     const target=e.unitRuntime.create({id:'enemy',team:'E',characterId:'livia',x:4,y:4,map});
     Object.assign(target,{moved:false,acted:false,waited:false});g.units.splice(g.units.indexOf(old),1,target);
     const imp=e.unitRuntime.create({id:'tracker-imp',team:'P',characterId:'demon_imp',x:3,y:5,map});g.units.push(imp);
     if(mode!=='plain')e.effect.apply({source:imp,target,effect:skill('demon_imp_hex').effects[0]});
     if(mode==='dispel')e.effect.apply({source:imp,target,effect:{type:'DISPEL',classification:'NEGATIVE'}});
   });
   g.randomState=1430; // first canonical contact roll 79.03%, between 75% and 85%
   const out=strike(g,'demon_hound_bite');
   return out.engagement.find(e=>e.actorId==='actor').hit;
 };
 assert.equal(run('plain'),false);assert.equal(run('curse'),true);assert.equal(run('dispel'),false);
});

test('new passive and source-bound pursuit tooltip descriptions have exact English and Japanese locale entries',()=>{
 const localeSource=fs.readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8');
 const localeContext=vm.createContext({document:{documentElement:{lang:'en'}}});
 vm.runInContext(localeSource,localeContext);
 const catalog=localeContext.CT2SkillLocaleCatalog;
 for(const id of ['DEMON_CURSE_TRACKER','demon_seduction','safiya_enchantment_dance','sea_siren_lure','angel_bow_shot','angel_holy_shot','angel_heal','angel_lift_drop','angel_carry_ally','angel_holy_arrow_rain','angel_holy_wing_barrier','angel_hymn','angel_drop_enemy','angel_release_ally']){
   const shown=SkillDatabase.inspect(id);
   for(const language of ['en','ja']){
     assert.ok(catalog[language].titles[shown.title],id+':'+language+':title');
     assert.ok(catalog[language].descriptions[shown.description],id+':'+language+':description');
   }
 }
});

test('AI uses real Holy Hymn to cleanse full-health nearby cursed allies without a nearby enemy, but never pre-buffs an empty healthy squad',async()=>{
 await import('../../js/tactical-action-controller.js');
 const run=async cursed=>{
  const map=flat(),angel=add(map,'singer','E','angel_archer_hero',2,2),ally=add(map,'ally','E','imperial_swordsman',2,3),foe=add(map,'imp','P','demon_imp',6,6);
  angel.moved=true;ally.acted=true;
  const units=[angel,ally,foe],world={map,units,round:3,phase:'P',stage:{ruleset:'VERSUS'},environmentState:null,enemyCardState:null,matchResult:null};
  if(cursed)assert.ok(EffectEngine.apply({source:foe,target:ally,effect:skill('demon_imp_hex').effects[0]}).applied);
  const mana=angel.mana,calls=[],logs=[],timers=new Map();let seq=0,pending=null;
  const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
  const source=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
  vm.runInNewContext(source,{window:browser,globalThis:{UnitRuntimeEngine,SkillDatabase,BattleResolution:globalThis.BattleResolution,EffectEngine},TacticalEngine,DeploymentEngine:globalThis.DeploymentEngine,BattleResolution:globalThis.BattleResolution,performance:{now:()=>0},setTimeout:fn=>{timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)});
  const action=globalThis.TacticalActionController.create({
   TEAM:{PLAYER:'P',ENEMY:'E'},actionState:()=>world,canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),effectiveSkill:(u,s)=>UnitRuntimeEngine.applyResourceScaling(u,s),
   setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},setMode:()=>{},checkMatchEnd:()=>false,maybeAutoEndPlayerTurn:()=>false,render:()=>{},pushLog:m=>logs.push(m)
  });
  const ctx={TEAM:{ENEMY:'E',PLAYER:'P'},PHASE:{ENEMY:'E'},state:()=>world,map:()=>map,actionState:()=>world,geminiEnabled:()=>false,skillList:u=>SkillDatabase.list(u.character.skills),targetType:s=>s.targetType||'SINGLE',canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),canUnitCapture:()=>false,turnActors:t=>units.filter(u=>u.alive&&u.team===t),living:t=>units.filter(u=>u.alive&&u.team===t),resetActions:()=>{},setPhase:p=>{world.phase=p;},clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:()=>{},render:()=>{},emitState:()=>{},checkMatchEnd:()=>false,pendingEnemyAttack:()=>pending,setPendingEnemyAttack:p=>{pending=p},setMode:()=>{},beginPlayerTurn:()=>{world.phase='P'},coreForOwner:()=>null,aiPreviewArea:(u,s)=>action.previewSkillArea(u,s),
   aiExecuteSkill:attack=>{calls.push(attack.skill.id);return action.executeAutonomousSkill(attack);},
   aiForecast:(u,t,s)=>officialEngagementForecast({map,units,attacker:u,defender:t,skill:s}),combatTargets:u=>units.filter(v=>v.team!==u.team),traverseUnitPath:()=>{throw Error('already moved')}}
  browser.TacticalEnemyController.create(ctx).runPhase();
  for(let i=0;i<100&&!angel.acted&&!pending;i++){const next=timers.entries().next();if(next.done)break;const [id,fn]=next.value;timers.delete(id);fn();for(let j=0;j<10;j++)await Promise.resolve();}
  assert.equal(pending,null);
  return {calls,angel,ally,mana};
 };
 const cursed=await run(true);
 assert.deepEqual(cursed.calls,['angel_hymn']);
 assert.equal(cursed.angel.mana,cursed.mana-skill('angel_hymn').manaCost);
 assert.equal(cursed.angel.acted,true);
 assert.ok(!cursed.ally.effects.some(e=>e.tags?.includes('CURSE')));
 assert.ok(cursed.ally.effects.some(e=>e.id==='ANGEL_HYMN_BLESSING'));
 const clean=await run(false);
 assert.deepEqual(clean.calls,[]);
 assert.equal(clean.angel.mana,clean.mana);
});

test('PvP canonical Holy Hymn cleanses demon curses immediately, keeps outside ally cursed, prevents second action',()=>{
 const g=game('angel_archer_hero',7),a=who(g,'actor'),d=who(g,'enemy'),map=g.battlefield.map;
 withCanonicalEngines(g,e=>{
  for(const [id,x,y] of [['near',3,5],['far',3,7]]){
   const u=e.unitRuntime.create({id,team:'P',characterId:'imperial_swordsman',x,y,map,cores:g.battlefield.cores});
   delete u._runtimeMap;g.units.push(u);
   assert.ok(e.effect.apply({source:d,target:u,effect:skill('demon_imp_hex').effects[0]}).applied);
  }
 });
 const initial=a.mana;
 const command={type:'CAST_EFFECT_SKILL',unitId:a.id,targetId:a.id,skillId:'angel_hymn'};
 assert.ok(resolveCanonicalPlayerCommand(g,command,0).accepted);
 assert.equal(a.mana,initial-skill('angel_hymn').manaCost);
 assert.equal(a.acted,true);
 assert.ok(!who(g,'near').effects.some(e=>e.tags?.includes('CURSE')));
 assert.ok(who(g,'near').effects.some(e=>e.id==='ANGEL_HYMN_BLESSING'));
 assert.ok(who(g,'far').effects.some(e=>e.tags?.includes('CURSE')));
 assert.throws(()=>resolveCanonicalPlayerCommand(g,command,0));
 assert.equal(a.mana,initial-skill('angel_hymn').manaCost);
});
