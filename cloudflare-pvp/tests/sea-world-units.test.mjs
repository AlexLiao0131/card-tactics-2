import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {WaterInteractionEngine} from '../../js/battle-environment-controller.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {BattleEngine} from '../../js/battle-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {VisualDatabase} from '../../js/visual-database.js';
import {VfxDatabase} from '../../js/vfx-database.js';
import {PackEngine} from '../../js/pack-engine.js';
import {isCanonicalEnvironmentContactSkill} from '../src/pvp-headless-environment-contact.mjs';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
import {isCanonicalDirectEffectSkill,isCanonicalSelfChannelSkill} from '../src/pvp-headless-effect-skills.mjs';
import {DisplacementEngine} from '../../js/displacement-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
const ids=['sea_merfolk_spearman','sea_crab_guard','sea_siren','sea_tide_mage'];
const deck=ids.flatMap(id=>Array(5).fill(id+'_card'));
const flat=()=>({id:'sea-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null}))});
const water=(t,d=4)=>Object.assign(t,{terrain:'WATER',dryTerrain:'PLAIN',waterDepth:d,waterSurfaceZ:Number(t.elevation||0)+d});
const add=(map,id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map});
function game(characterId,{enemy=true,ally=true,wet=false}={}){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:123});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 if(wet)for(const t of map.tiles)if(t.x>=3&&t.x<=6&&t.y>=2&&t.y<=6)water(t,3);
 withCanonicalEngines(g,e=>{
  const u=(id,team,c,x,y)=>{const a=e.unitRuntime.create({id,team,characterId:c,x,y,map,cores:g.battlefield.cores});delete a._runtimeMap;Object.assign(a,{moved:false,acted:false,waited:false});g.units.push(a);return a;};
  u('actor','P',characterId,3,4);
  if(enemy)u('enemy','E','imperial_swordsman',5,4);
  if(ally)u('ally','P','sea_crab_guard',4,5);
 });
 return g;
}
const cast=(g,id,target)=>resolveCanonicalPlayerCommand(g,{type:'CAST_EFFECT_SKILL',unitId:'actor',skillId:id,targetId:target},0);
const mapCast=(g,id,x,y)=>resolveCanonicalPlayerCommand(g,{type:'CAST_MAP_SKILL',unitId:'actor',skillId:id,x,y},0);
const who=(g,id)=>g.units.find(u=>u.id===id);
const volume=g=>g.battlefield.map.tiles.reduce((n,t)=>n+Number(t.waterDepth||0),0);

test('four collectible cards are valid in the browser and Worker, one sea-only 20 card deck, full fixed pack',()=>{
 assert.equal(LoadoutDatabase.validate(),true);
 assert.equal(validateOfficialDeck(deck).valid,true);
 const group=PackDatabase.cards('SEA_WORLD_SUPPLEMENT');assert.equal(group.length,5);
 assert.deepEqual(PackEngine.open('SEA_WORLD_FIXED').cards,group.map(c=>c.id));
 const auto=DeckEngine.autoBuild('SEA_WORLD_SUPPLEMENT');assert.equal(DeckEngine.validate(auto).valid,true);assert.ok(auto.every(id=>group.some(c=>c.id===id)));
 for(const id of ids){const card=CardDatabase.get(id+'_card'),c=LoadoutDatabase.resolveCharacter(id);assert.equal(card.unitType,'UNIT');assert.equal(CardDatabase.canPersist(card),true);assert.equal(c.faction,'SEA_WORLD');assert.ok(DeckEngine.opponentCardPool().some(c=>c.id===card.id));assert.ok(c.skills.every(id=>SkillDatabase.get(id)));assert.ok(c.passives.every(id=>SkillDatabase.getPassive(id)));assert.equal(VisualDatabase.characterBattle(c.visualId).kind,'FIGURE');}
});

test('all four units can occupy dry and water, swim safely and pay ordinary water cost',()=>{
 const map=flat();const wet=water(TacticalEngine.tile(map,4,4));
 for(const id of ids){const u=add(map,id,'P',id,3,4);assert.ok(TacticalEngine.canOccupyTerrain(u,TacticalEngine.tile(map,3,4)));assert.ok(TacticalEngine.canOccupyTerrain(u,wet));assert.equal(TacticalEngine.reachable(map,[u],u).get('4,4'),1);for(let i=0;i<8;i++){const r=WaterInteractionEngine.resolve(u,wet,{trigger:'TICK'});assert.equal(r.state,'AQUATIC');assert.equal(r.damage,0);}assert.equal(VerticalMobilityEngine.capabilities(u).canDive,id===ids[0]);}
});

test('fishman can dive and surface and has two legal trident attacks',()=>{
 const map=flat();const w=water(TacticalEngine.tile(map,3,4));const u=add(map,'fish','P',ids[0],3,4);
 assert.equal(VerticalMobilityEngine.setMode(u,w,'DIVING').ok,true);
 assert.equal(VerticalMobilityEngine.describe(u,w).mode,'DIVING');assert.equal(VerticalMobilityEngine.setMode(u,w,'SWIMMING').ok,true);
 const enemy=add(map,'e','E','imperial_swordsman',5,4);
 assert.ok(TacticalEngine.canTarget(map,u,enemy,SkillDatabase.get('sea_trident_thrust')));
 assert.ok(TacticalEngine.canTarget(map,u,enemy,SkillDatabase.get('sea_trident_throw')));
});

test('crab armor uses real physical damage reduction and standard heavy displacement; guards allies',()=>{
 const map=flat(),u=add(map,'crab','P',ids[1],3,4),e=add(map,'e','E','imperial_swordsman',4,4),a=add(map,'friend','P',ids[0],3,5);
 const s=SkillDatabase.get('slash'),hit=BattleEngine.calculate(e.character,u.character,s,{forceHit:true,disableCrit:true});assert.equal(hit.passiveDamageTakenMultiplier,.85);
 const hammer=add(map,'hammer','E','imperial_hammer',5,4);assert.equal(BattleEngine.calculate(hammer.character,u.character,SkillDatabase.get('smash'),{forceHit:true,disableCrit:true}).passiveDamageTakenMultiplier,1);
 assert.equal(DisplacementEngine.weightClass(u),'HEAVY');assert.ok(createBattleResolution().guardCandidates({map,units:[u,e,a],target:a}).some(row=>row.guardian.id===u.id));
});

test('new skills use native server capability contract and reusable VFX recipes',()=>{
 for(const [id,valid] of [['sea_water_bolt',isCanonicalEnvironmentContactSkill],['sea_tide_pool',isCanonicalImmediateMapSkill],['sea_tide_whirlpool',isCanonicalImmediateMapSkill],['sea_siren_lure',isCanonicalDirectEffectSkill],['sea_siren_song',isCanonicalSelfChannelSkill]]){assert.equal(valid(SkillDatabase.get(id)),true,id);assert.ok(VfxDatabase.routeSkill(id).length,id);}
 assert.ok(VfxDatabase.routeSkill('sea_trident_thrust').includes('aquatic-magic'));assert.ok(VfxDatabase.routeSkill('sea_trident_throw').includes('aquatic-magic'));
});

test('PVP sea tide mage creates real water and damage and consumes action/MP',()=>{
 const g=game(ids[3]);const u=who(g,'actor'),enemy=who(g,'enemy');const hp=enemy.hp,mana=u.mana,before=volume(g);
 assert.equal(mapCast(g,'sea_tide_pool',5,4).accepted,true);assert.ok(volume(g)>before);assert.ok(enemy.hp<hp);assert.equal(u.mana,mana-18);assert.equal(u.acted,true);assert.equal(u.waited,true);
});

test('PVP siren song commits immediate real friendly and enemy effects, MP and turn',()=>{
 const g=game(ids[2]);const u=who(g,'actor'),ally=who(g,'ally'),enemy=who(g,'enemy');const mana=u.mana;
 // both recipients are exactly two tiles away
 assert.equal(cast(g,'sea_siren_song','actor').accepted,true);
 assert.ok(u.effects.some(e=>e.id==='SEA_SIREN_SONG'));assert.ok(ally.effects.some(e=>e.id==='SEA_SIREN_BLESSING'));assert.ok(enemy.effects.some(e=>e.id==='SEA_SIREN_DISORIENT'));assert.equal(u.mana,mana-18);assert.equal(u.acted,true);
});

test('PVP siren pursuit spell uses standard status pipeline and cannot be cast twice',()=>{
 const g=game(ids[2]);const u=who(g,'actor'),enemy=who(g,'enemy');const mana=u.mana;
 assert.equal(cast(g,'sea_siren_lure','enemy').accepted,true);assert.equal(u.mana,mana-16);assert.equal(u.acted,true);
 const effect=enemy.effects.find(e=>e.id==='SEA_SIREN_LURE');assert.ok(effect);assert.equal(effect.control.type,'PURSUIT_SOURCE');assert.equal(effect.sourceUnitId,'actor');
 assert.throws(()=>cast(g,'sea_siren_lure','enemy'),{code:'CASTER_NOT_AVAILABLE'});
});

test('PVP tide whirlpool is a real canonical water effect',()=>{
 const g=game(ids[3],{wet:true});const u=who(g,'actor'),before=u.mana;
 assert.equal(mapCast(g,'sea_tide_whirlpool',5,4).accepted,true);assert.equal(u.mana,before-16);assert.equal(u.acted,true);
 assert.ok(EnvironmentEngine.effectAt(g.environmentState,5,4).some(e=>e.type===EnvironmentEngine.EFFECT.WHIRLPOOL));
});

test('PVP new spearman deploys from real hand and spends three crystals',()=>{
 const d=Array(20).fill(ids[0]+'_card');let g=createOpeningGame({decks:[d,d],serverSeed:123});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;beginCanonicalPlayerCardPhase(g);
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];const crystals=g.cards[0].crystals;
 const out=resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:d[0],x:p.x,y:p.y},0);assert.ok(out.accepted);assert.equal(g.cards[0].crystals,crystals-3);assert.ok(g.units.some(u=>u.character.id===ids[0]));
});

 test('amphibious shoreline correction preserves real cliffs and ordinary land-unit restrictions',()=>{
 const map=flat(),bank=TacticalEngine.tile(map,3,4),wet=water(TacticalEngine.tile(map,4,4));
 const fish=add(map,'fish','P',ids[0],3,4),land=add(map,'land','P','imperial_swordsman',3,3);
 assert.equal(TacticalEngine.canTraverseElevation(bank,wet,fish),true);
 assert.equal(TacticalEngine.canTraverseElevation(wet,bank,fish),true);
 assert.equal(TacticalEngine.canTraverseElevation(bank,wet,land),false);
 bank.elevation=8;assert.equal(TacticalEngine.canTraverseElevation(bank,wet,fish),false);assert.equal(TacticalEngine.canTraverseElevation(wet,bank,fish),false);
 });
