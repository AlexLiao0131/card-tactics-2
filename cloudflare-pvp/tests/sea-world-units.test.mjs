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
 const group=PackDatabase.cards('SEA_WORLD_SUPPLEMENT');assert.equal(group.length,7);assert.deepEqual(group.filter(c=>c.type==='SPELL').map(c=>c.id),['spell_sea_floodbank','spell_sea_redirect']);
 assert.deepEqual(PackEngine.open('SEA_WORLD_FIXED').cards,group.map(c=>c.id));
 const auto=DeckEngine.autoBuild('SEA_WORLD_SUPPLEMENT');assert.equal(DeckEngine.validate(auto).valid,true);assert.ok(auto.every(id=>group.some(c=>c.id===id)));
 for(const id of ids){const card=CardDatabase.get(id+'_card'),c=LoadoutDatabase.resolveCharacter(id);assert.equal(card.unitType,'UNIT');assert.equal(CardDatabase.canPersist(card),true);assert.equal(c.faction,'SEA_WORLD');assert.ok(DeckEngine.opponentCardPool().some(c=>c.id===card.id));assert.ok(c.skills.every(id=>SkillDatabase.get(id)));assert.ok(c.passives.every(id=>SkillDatabase.getPassive(id)));assert.equal(VisualDatabase.characterBattle(c.visualId).kind,'FIGURE');}
});

test('all four units can occupy dry and water, swim safely and pay their authored liquid-water cost',()=>{
 const map=flat();const wet=water(TacticalEngine.tile(map,4,4));
 for(const id of ids){const u=add(map,id,'P',id,3,4);assert.ok(TacticalEngine.canOccupyTerrain(u,TacticalEngine.tile(map,3,4)));assert.ok(TacticalEngine.canOccupyTerrain(u,wet));assert.equal(TacticalEngine.reachable(map,[u],u).get('4,4'),id===ids[1]?4/5:2/3);for(let i=0;i<8;i++){const r=WaterInteractionEngine.resolve(u,wet,{trigger:'TICK'});assert.equal(r.state,'AQUATIC');assert.equal(r.damage,0);}assert.equal(VerticalMobilityEngine.capabilities(u).canDive,id===ids[0]);}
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

import {HydrologyEngine as H} from '../../js/hydrology-engine.js';
import {DeploymentEngine as D} from '../../js/deployment-engine.js';
import {projectCardDeployment, projectLegalDeploymentTiles} from '../src/pvp-headless-deployment.mjs';
test('water adaptation obeys real liquid depth; dry land, film, wading, deep water and solid ice across all five',()=>{
 const names=[...ids,'nereia'];
 const m=()=>({id:'shoreline',width:10,height:1,objects:[],tiles:Array.from({length:10},(_,x)=>({x,y:0,terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0}))});
 for(const id of names)for(const [depth,ice,expected] of [[0,0,4],[.01,0,4],[.35,0,id===ids[1]?5:6],[3,0,id===ids[1]?5:6],[3,3,4]]){
  const map=m();for(const t of map.tiles)if(depth)Object.assign(water(t,depth),{iceThickness:ice});const u=add(map,id,'P',id,0,0);
  const reach=TacticalEngine.reachable(map,[u],u);
  assert.equal(Math.max(...[...reach.keys()].map(k=>Number(k.split(',')[0]))),expected,id+':'+depth+':'+ice);
  assert.equal(TacticalEngine.terrainPassiveModifiers(u.character,map.tiles[0],map).speed,depth>=.25&&!ice?12:0);
 }
 const map=m();for(const x of [1,3,4])water(map.tiles[x],.35);
 const u=add(map,'fish','P',ids[0],0,0),r=TacticalEngine.reachable(map,[u],u);
 assert.equal(Math.max(...[...r.keys()].map(k=>Number(k.split(',')[0]))),5);
 assert.ok(Math.abs(r.get('5,0')-4)<1e-8);
});

test('shoreline first-strike uses both actual bonuses, not faction priority; submerged target remains hidden',()=>{
 const map=flat(),fish=add(map,'f','P',ids[0],3,4),elf=add(map,'e','E','elf_ranger',4,4);
 water(TacticalEngine.tile(map,3,4),.5);TacticalEngine.tile(map,4,4).terrain='FOREST';map.objects.push({id:'tree',x:4,y:4,type:'TREE'});
 const R=createBattleResolution(),a={actor:fish,target:elf,skill:SkillDatabase.get('sea_trident_thrust')},b={actor:elf,target:fish,skill:SkillDatabase.get('blessed_slash')};
 assert.equal(R.actionSpeed(a,map),52);assert.equal(TacticalEngine.terrainPassiveModifiers(elf.character,TacticalEngine.tile(map,4,4),map).speed,12);
 assert.ok(R.actionSpeed(b,map)>R.actionSpeed(a,map));
 water(TacticalEngine.tile(map,3,4),4);VerticalMobilityEngine.setMode(fish,TacticalEngine.tile(map,3,4),'DIVING');
 assert.equal(TacticalEngine.canTarget(map,elf,fish,b.skill),false);
});

test('deep-water deployment is per card, visible, unoccupied, liquid and authoritative in both seats',()=>{
 for(const seat of [0,1]){
  const d=Array(20).fill(ids[0]+'_card');let g=createOpeningGame({decks:[d,d],serverSeed:123});
  for(const k of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:k}).state;
  beginCanonicalPlayerCardPhase(g);
  if(seat===1){g.phase='ENEMY_CARD_PHASE';g.activeSeat=1;CardPhaseEngine.begin(g.cards[1]);}
  const map=g.battlefield.map;map.objects=[];g.units.length=0;
  g.environmentState=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});
  for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,iceThickness:0});
  const stage={deploymentPoints:g.battlefield.deploymentPoints},owner=seat===0?'PLAYER':'ENEMY',team=seat===0?'P':'E';
  const home=new Set(D.area(stage,owner).map(t=>t.x+','+t.y)),cores=new Set(g.battlefield.cores.map(t=>t.x+','+t.y));
  const dest=map.tiles.find(t=>t.x===Math.floor(map.width/2)&&t.y===Math.floor(map.height/2)&&!home.has(t.x+','+t.y)&&!cores.has(t.x+','+t.y));
  assert.ok(dest);
  const support=add(map,'vision',team,ids[0],dest.x-1,dest.y);g.units.push(support);
  const c=CardDatabase.get(d[0]),other=CardDatabase.get('imperial_archer_card'),opts={stage,map,units:g.units,owner,cores:g.battlefield.cores,environmentState:g.environmentState,x:dest.x,y:dest.y};
  water(dest,.35);assert.equal(D.canDeploy({...opts,card:c}),false);
  water(dest,3);assert.equal(D.canDeploy({...opts,card:c}),true);assert.equal(D.canDeploy({...opts,card:other}),false);
  dest.iceThickness=3;assert.equal(D.canDeploy({...opts,card:c}),false);dest.iceThickness=0;
  const proj=projectCardDeployment(g,seat,[d[0],'imperial_archer_card']);
  const includes=tiles=>tiles.some(t=>t.x===dest.x&&t.y===dest.y);
  assert.ok(includes(proj.byCard[d[0]]));assert.equal(includes(proj.normal),false);
  assert.equal(includes(projectLegalDeploymentTiles(g,seat)),false);
  const view=tacticalDebugProjection(g,seat);
  assert.ok(includes(view.deployableTilesByCard[d[0]]));
  const crystals=g.cards[seat].crystals;
  const result=resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:d[0],x:dest.x,y:dest.y},seat);
  assert.equal(result.accepted,true);
  const created=g.units.find(u=>u.cardId===d[0]);assert.equal(created.verticalState.mode,'DIVING');
  assert.ok(created.moved&&created.acted&&created.waited);assert.equal(g.cards[seat].crystals,crystals-3);
  assert.equal(D.canDeploy({...opts,card:c}),false);
 }
});

test('all five Sea World cards can enter deep water in their actual vertical mode; hidden/occupied/ice rejected',()=>{
 const map=flat(),dest=water(TacticalEngine.tile(map,3,4),3),obs=add(map,'vision','P',ids[0],2,4);
 const stage={deploymentPoints:[]},opts={map,stage,units:[obs],owner:'PLAYER',x:3,y:4,environmentState:EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'})};
 for(const id of [...ids,'nereia']){
  const card=CardDatabase.get(id+'_card');assert.equal(D.canDeploy({...opts,card}),true,id);
  const u=add(map,id,'P',id,3,4);D.applyCardDeploymentMobility(u,map,card);
  assert.equal(u.verticalState.mode,[ids[0],'nereia'].includes(id)?'DIVING':'SWIMMING');
 }
 assert.equal(D.canDeploy({...opts,units:[],card:CardDatabase.get(ids[0]+'_card')}),false);
 const fish=add(map,'deep','P',ids[0],3,4);VerticalMobilityEngine.setMode(fish,dest,'DIVING');dest.iceThickness=2;
 assert.equal(VerticalMobilityEngine.canSwimAt(fish,dest),false);
 assert.notEqual(VerticalMobilityEngine.describe(fish,dest).mode,'DIVING');
});

test('flood references adjacent actual water, fills 2x2 liquid footing; partial depth blocks octopus',()=>{
 const map=flat();for(const t of map.tiles){t.terrain=t.dryTerrain='WALL';t.elevation=5;}
 // a bounded 3x2 rock basin, touching existing 2x2 water; no artificial passage.
 for(let x=1;x<=4;x++)for(let y=2;y<=3;y++){const t=TacticalEngine.tile(map,x,y);Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',material:'ROCK',elevation:0,waterDepth:0});if(x<=2)water(t,3);}
 const oct=add(map,'oct','P','water_lurker',1,2);
 const cells=[TacticalEngine.tile(map,3,2),TacticalEngine.tile(map,3,3),TacticalEngine.tile(map,4,2),TacticalEngine.tile(map,4,3)];
 assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,3,2,{ignoreElevation:true}),false);
 const before=H.totalWater(map),events=H.floodArea(map,cells,{surfaceRise:1,source:'flood_card'});
 const recap=events.find(e=>e.type==='FLOOD_AREA_RESOLVED');assert.equal(recap.targetSurface,4);
 assert.ok(H.totalWater(map)>=before+recap.injectedVolume-.05);
 assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,3,2,{ignoreElevation:true}),true);
 assert.ok(TacticalEngine.pathTo(map,[oct],oct,3,2).length>0);
 cells[3].waterDepth=.2;assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,3,2,{ignoreElevation:true}),false);
});

test('gather/guide move real connected water without creating water or draining ice, then settle',()=>{
 for(const mode of ['GATHER','GUIDE']){
  const map=flat();const target=TacticalEngine.tile(map,3,4),source=water(TacticalEngine.tile(map,2,4),4);source.iceThickness=.2;source.soilMoisture=.45;source.suspendedSediment=.3;
  const before=H.totalWater(map),rule={mode,volume:2};
  assert.equal(H.planWaterTransfer(map,target,rule).volume>0,true);
  const events=H.transferWater(map,target,rule);
  const resolved=events.find(e=>e.type==='WATER_TRANSFER_RESOLVED');
  assert.ok(resolved.transferredVolume>0);assert.equal(resolved.interceptedVolume,0);
  assert.ok(Math.abs(H.totalWater(map)-before)<.05);
  assert.ok(target.waterDepth>0);assert.equal(source.iceThickness,.2);
 }
 const dry=flat();assert.equal(H.planWaterTransfer(dry,TacticalEngine.tile(dry,2,2),{mode:'GATHER',volume:2}),null);
});

test('new tide skills execute through Worker, reject dry illegal target before consuming; siren heal is water-only',()=>{
 for(const id of ['sea_tide_gather','sea_tide_guide']){
  assert.equal(isCanonicalImmediateMapSkill(SkillDatabase.get(id)),true,id);assert.ok(VfxDatabase.routeSkill(id).length);
  const g=game(ids[3],{enemy:false,ally:false}),m=g.battlefield.map,u=who(g,'actor'),mana=u.mana;
  assert.throws(()=>mapCast(g,id,5,4),{code:'ILLEGAL_MAP_SKILL_TARGET'});
  assert.equal(u.mana,mana);assert.equal(u.acted,false);
  water(TacticalEngine.tile(m,6,4),4);water(TacticalEngine.tile(m,5,3),4);
  const before=H.totalWater(m);
  assert.equal(mapCast(g,id,5,4).accepted,true);assert.ok(u.acted);
  assert.equal(u.mana,mana-SkillDatabase.get(id).manaCost);
  assert.ok(Math.abs(H.totalWater(m)-before)<.1,'conserved');
 }
 const g=game(ids[2],{enemy:false}),u=who(g,'actor'),ally=who(g,'ally');ally.hp-=80;
 assert.equal(isCanonicalDirectEffectSkill(SkillDatabase.get('sea_siren_heal')),true);
 assert.equal(TacticalEngine.canTarget(g.battlefield.map,u,ally,SkillDatabase.get('sea_siren_heal')),false);
 water(TacticalEngine.tile(g.battlefield.map,u.x,u.y),.5);const hp=ally.hp,mana=u.mana;
 assert.equal(cast(g,'sea_siren_heal','ally').accepted,true);assert.equal(ally.hp,hp+60);assert.equal(u.mana,mana-18);
});

test('crab slow only follows real damaging hit from qualifying water, refreshes original movement effect',()=>{
 for(const depth of [0,.01,.35]){
  const map=flat(),a=add(map,'crab','P',ids[1],3,4),b=add(map,'enemy','E','imperial_swordsman',4,4);
  if(depth)water(TacticalEngine.tile(map,3,4),depth);
  const start=b.character.combat.move,R=createBattleResolution({random:()=>.01});
  const result=R.resolve({map,units:[a,b],initiator:a,target:b,skill:SkillDatabase.get('sea_pincer_crush')},{canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s)});
  assert.ok(result.results[0].result.damage>0);assert.equal(b.effects.some(e=>e.id==='SEA_PINCER_SLOW'),depth>=.25);
  assert.equal(b.character.combat.move,start-(depth>=.25?1:0));
 }
});

test('actual heavy rain and thaw become effective water only after liquid accumulation; recession removes bonus',()=>{
 const map=flat();for(const tile of map.tiles)tile.soilMoisture=.45;
 const t=TacticalEngine.tile(map,3,4);
 H.applyRain(map,{heavy:true});assert.ok(H.liquidDepth(t)<.25);assert.equal(TacticalEngine.effectiveLiquidWater(t),false);
 H.applyRain(map,{heavy:true});H.applyRain(map,{heavy:true});assert.ok(H.liquidDepth(t)>=.25);assert.equal(TacticalEngine.effectiveLiquidWater(t),true);
 const melt=flat(),a=TacticalEngine.tile(melt,3,4);
 for(const tile of melt.tiles){tile.terrain='WALL';tile.elevation=5;}Object.assign(a,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,soilMoisture:.45,snowDepth:2,snowWaterEquivalent:.36});
 const env=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});
 const events=ClimateEngine.applyHeat(melt,env,3,4,{heavy:true});
 assert.ok(events.some(e=>e.type==='SNOWMELT_WATER'));assert.ok(H.liquidDepth(a)>=.25);assert.equal(TacticalEngine.effectiveLiquidWater(a),true);
 H.removeWater(a,H.liquidDepth(a));assert.equal(TacticalEngine.effectiveLiquidWater(a),false);
});

test('a real flood-card command raises the adjacent basin and grants a new deepwater deployment in the same card phase',()=>{
 const d=Array(20).fill(ids[0]+'_card');let g=createOpeningGame({decks:[d,d],serverSeed:123});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);const m=g.battlefield.map;m.objects=[];g.units.length=0;g.environmentState=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});
 for(const tile of m.tiles)Object.assign(tile,{terrain:'WALL',elevation:5,waterDepth:0,iceThickness:0,river:false,hydrologySource:false,hydrologyDrain:false});
 for(let y=3;y<=5;y++)for(let x=4;x<=7;x++){const tile=TacticalEngine.tile(m,x,y);Object.assign(tile,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,soilMoisture:.45});if(x<=5)water(tile,3);}
 const observer=add(m,'vision','P',ids[0],5,4);g.units.push(observer);
 const dest=TacticalEngine.tile(m,7,4),target=TacticalEngine.tile(m,6,4);
 const includes=tiles=>tiles.some(t=>t.x===dest.x&&t.y===dest.y);
 assert.equal(includes(projectLegalDeploymentTiles(g,0,d[0])),false);
 CardPhaseEngine.grantGeneratedCards(g.cards[0],['flood_card'],'encounter');g.cards[0].crystals=10;
 const result=resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'flood_card',x:target.x,y:target.y},0);
 assert.equal(result.accepted,true);assert.ok(H.liquidDepth(dest)>=2);
 assert.ok(includes(projectLegalDeploymentTiles(g,0,d[0])));
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:d[0],x:dest.x,y:dest.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,3);
});
