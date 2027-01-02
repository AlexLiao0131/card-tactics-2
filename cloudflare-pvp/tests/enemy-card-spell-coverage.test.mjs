import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
const E=globalThis.EnvironmentEngine, ctrl=globalThis.CardPhaseController;
const src=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
const attach=(w,id,c,x,y,team)=>{const u=U.create({id,team,characterId:c,x,y,map:w.map});w.units.push(u);return u;};
function fixture(){
 const deck=Array(20).fill('imperial_swordsman_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);
 const m=g.battlefield.map;m.objects=[];g.units.length=0;
 for(const t of m.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const w={map:m,units:g.units,cores:[],stage:{ruleset:'VERSUS'},phase:'PLAYER',round:2,matchResult:null,
   cardState:g.cards[0],environmentState:E.create({weather:'CLEAR',timeOfDay:'DAY'})};
 const p=attach(w,'p','kahn',2,3,'P'),e=attach(w,'e','imperial_swordsman',5,3,'E');
 return {w,m,p,e};
}
async function run(w,cardId,{expectCast=true,budget=null,graveyard=[],playerHand=null,random=()=>0,skills=()=>[],afterDecision=null}={}){
 const card=CardDatabase.get(cardId),cp=CardPhaseEngine.create({deck:[],startingCrystals:budget??card.cost});
 cp.zones.hand=[cardId];cp.zones.graveyard=[...graveyard];cp.mulliganDone=true;cp.mulliganAvailable=false;
 w.enemyCardState=cp;if(playerHand)w.cardState.zones.hand=[...playerHand];
 const timers=new Map();let serial=0;const logs=[],views=[],forces=[],hazards=[],events=[],defeated=[];
 const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
 const env={window:browser,globalThis:{...globalThis,CardPhaseController:ctrl,EffectEngine:globalThis.EffectEngine,ClimateEngine:globalThis.ClimateEngine,HydrologyEngine:globalThis.HydrologyEngine,CardTacticsDiagnostics:{isEnabled:()=>false}},
 TacticalEngine:T,CardPhaseEngine,CardDatabase,DeploymentEngine:globalThis.DeploymentEngine,EnvironmentEngine:E,performance:{now:()=>0},
 setTimeout:f=>{timers.set(++serial,f);return serial;},clearTimeout:id=>timers.delete(id)};
 // Schedule the mutation after the current synchronous tile scan and
 // before the asynchronous selection resumes. No change to engine behavior.
 if(afterDecision)env.globalThis.CardPhaseController={...ctrl,canTargetTile(...args){
  const legal=ctrl.canTargetTile(...args);
  if(legal&&afterDecision){queueMicrotask(afterDecision);afterDecision=null;}
  return legal;
 }};
 vm.runInNewContext(src,env);
 const ctx={TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{ENEMY:'ENEMY'},state:()=>w,setPhase:p=>w.phase=p,
 clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:v=>views.push(v),render:()=>{},emitState:()=>{},
 geminiEnabled:()=>false,coreForOwner:()=>null,skillList:skills,pendingEnemyAttack:()=>null,checkMatchEnd:()=>false,random,
 unitAt:(x,y)=>T.occupantAt(w.units,x,y),aoeTiles:(p,r)=>T.aoeTiles(w.map,p,r),
 damageUnitFlat:(u,n)=>{u.hp=Math.max(0,u.hp-n);if(!u.hp){u.alive=false;defeated.push(u.id);}},
 applyForcedMovement:(...args)=>{forces.push(args);return {moved:0,damage:0};},
 applyEnvironmentHazardToUnit:(u,o)=>hazards.push([u.id,o]),
 resolveEnvironmentEvents:ev=>events.push(...ev),
 logEnvironmentEvent:()=>{},handleDefeated:u=>defeated.push(u.id)};
 const enemy=browser.TacticalEnemyController.create(ctx);enemy.runPhase();
 for(let i=0;i<50&&timers.size&&!cp.zones.discard.includes(card.id)&&!views.some(v=>v.kind==='CARD_END');i++){
  const [id,f]=timers.entries().next().value;timers.delete(id);f();for(let j=0;j<8;j++)await Promise.resolve();
 }
 assert.equal(cp.zones.discard.includes(card.id),expectCast,card.id+' '+logs.join('\n'));
 assert.equal(cp.crystals,(budget??card.cost)-(expectCast?card.cost:0),card.id);
 assert.equal(views.filter(v=>v.kind==='SPELL').length,Number(expectCast));
 if(!expectCast){assert.ok(cp.zones.hand.includes(card.id));assert.ok(views.some(v=>v.kind==='CARD_END'));}
 enemy.reset();return {cp,logs,views,forces,hazards,events,defeated};
}
test('AI deck pool offers every executable spell under canonical classification',()=>{
 const spells=Object.values(globalThis.CARDS).filter(c=>CardDatabase.isSpell(c)&&CardDatabase.canPersist(c));
 const pool=new Set(globalThis.DeckEngine.opponentCardPool().map(c=>c.id));
 for(const card of spells)assert.equal(pool.has(card.id),!!ctrl.commandKind(card),card.id);
 assert.ok(pool.has('cassandra_blessing_card'));assert.ok(pool.has('moon_goddess_blessing_card'));
});
test('miracle heals a visible injured ally and is not wasted on full health',async()=>{
 const {w,e}=fixture(),before=e.hp;
 await run(w,'miracle_card',{expectCast:false});e.hp-=40;
 await run(w,'miracle_card');assert.equal(e.hp,before);
});
test('dispel chooses the ally with more genuine negative effects',async()=>{
 const {w,e,p}=fixture(),friend=attach(w,'f','imperial_swordsman',5,4,'E'),bad=id=>({id,type:'BUFF',classification:'NEGATIVE',remaining:2});
 e.effects=[bad('E')];friend.effects=[bad('A'),bad('B'),{id:'C',type:'BUFF',classification:'POSITIVE'}];p.effects=[bad('P')];
 await run(w,'church_dispel_card');assert.equal(e.effects.length,1);assert.deepEqual(friend.effects.map(f=>f.id),['C']);assert.equal(p.effects.length,1);
});
test('entrenchment targets Church ally only and does not repeat the same buff',async()=>{
 const {w,e}=fixture();await run(w,'church_entrenchment_card',{expectCast:false});
 const friend=attach(w,'f','church_bishop',5,4,'E');await run(w,'church_entrenchment_card');
 assert.ok(friend.effects.some(f=>f.id==='CHURCH_ENTRENCHMENT'));assert.ok(!e.effects.some(f=>f.id==='CHURCH_ENTRENCHMENT'));
 await run(w,'church_entrenchment_card',{expectCast:false});
});
test('judgement ignores hidden enemies and uses the same effect reducer to heal',async()=>{
 const {w,e,p}=fixture();p.effects=[{type:'STEALTH',id:'STEALTH',classification:'POSITIVE',detectionRange:1}];const hp=p.hp;
 await run(w,'church_judgement_card',{expectCast:false});assert.equal(p.hp,hp);
 p.effects=[];e.hp-=35;await run(w,'church_judgement_card');assert.ok(e.hp>e.character.combat.hp-35||p.hp<hp);
});
test('starfall plays once against known foes, avoids making friendly units the targets',async()=>{
 const {w,p,e}=fixture();const hp=p.hp,own=e.hp;
 await run(w,'starfall_card');assert.ok(p.hp<hp);assert.equal(e.hp,own);
});
test('tornado calls existing forced movement and avoids hidden-only targeting',async()=>{
 const {w,p}=fixture();p.effects=[{type:'STEALTH',id:'STEALTH',classification:'POSITIVE',detectionRange:1}];
 await run(w,'tornado_card',{expectCast:false});p.effects=[];
 const r=await run(w,'tornado_card');assert.ok(r.forces.length);
});
test('wildfire uses existing terrain ignition and hazard contacts only when useful',async()=>{
 const {w,m,p}=fixture();Object.assign(T.tile(m,p.x,p.y),{terrain:'FOREST',dryTerrain:'FOREST'});
 const r=await run(w,'wildfire_card');assert.ok(E.isBurning(w.environmentState,p.x,p.y));assert.ok(r.hazards.some(([id])=>id===p.id));
 await run(w,'wildfire_card',{expectCast:false});
});
test('whirlpool requires wet visible enemy and creates the shared environment field',async()=>{
 const {w,m,p}=fixture();await run(w,'whirlpool_card',{expectCast:false});
 for(const t of T.aoeTiles(m,p,1))Object.assign(t,{terrain:'WATER',dryTerrain:'PLAIN',waterDepth:2,waterSurfaceZ:2});
 const r=await run(w,'whirlpool_card');assert.ok(r.events.some(e=>String(e.type).includes('WHIRLPOOL'))||E.effectAt(w.environmentState,p.x,p.y).some(e=>String(e.type).includes('WHIRLPOOL')));
});
test('flood uses the connected shared hydrology implementation and pays only once',async()=>{
 const {w}=fixture();const r=await run(w,'flood_card');assert.ok(r.events.some(e=>e.type==='FLOOD_AREA_RESOLVED'));
});
test('avalanche casts only when a visible opponent lies on a true snow flow',async()=>{
 const {w,m,p,e}=fixture();await run(w,'avalanche_card',{expectCast:false});
 const start=T.tile(m,p.x,p.y);Object.assign(start,{terrain:'HIGH_GROUND',elevation:4,snowDepth:2});
 Object.assign(T.tile(m,p.x+1,p.y),{elevation:1,snowDepth:0});
 const plan=globalThis.ClimateEngine.planAvalanche(m,start.x,start.y,{strength:1.6});assert.ok(plan);
 const victim=plan.path[1];p.x=victim.x;p.y=victim.y;
 const flow=plan.cells||plan.path,card=CardDatabase.get('avalanche_card');
 const station=m.tiles.find(t=>{
   if(Math.abs(t.x-p.x)+Math.abs(t.y-p.y)>3||flow.some(v=>v.x===t.x&&v.y===t.y))return false;
   e.x=t.x;e.y=t.y;
   return T.actorCanTrackTarget(m,w.units,e,p,w.environmentState,w)&&T.teamCanCastSpell(m,w.units,'E',start,w.environmentState,w,card);
 });
 assert.ok(station,'fixture requires an identified victim and legal cast source outside snow flow');
 await run(w,'avalanche_card');assert.ok(start.snowDepth<2);
});
test('revival uses own graveyard and hand, both spell aliases',async()=>{
 const {w}=fixture();
 for(const id of ['resurrection_card','church_redemption_card']){
  await run(w,id,{expectCast:false,graveyard:[]});
  const r=await run(w,id,{graveyard:['imperial_swordsman_card']});
  assert.deepEqual(r.cp.zones.graveyard,[]);assert.ok(r.cp.zones.hand.includes('imperial_swordsman_card'));
 }
});
test('steal uses only opposing hand and exact once seeded random choice',async()=>{
 const {w}=fixture();await run(w,'steal_hand_card',{expectCast:false,playerHand:[]});
 const r=await run(w,'steal_hand_card',{playerHand:['imperial_swordsman_card','imperial_archer_card'],random:()=>0});
 assert.ok(r.cp.zones.hand.includes('imperial_swordsman_card'));assert.deepEqual(w.cardState.zones.hand,['imperial_archer_card']);
});
test('weather cards use the canonical weather reducer only when the known roster offers an advantage',async()=>{
 const {w,p,e,m}=fixture();
 const choose=(id,skills)=>run(w,id,{skills});
 await run(w,'rain_card',{expectCast:false});
 await choose('rain_card',u=>u===e?[{waterMagic:true}]:[]);assert.equal(E.legacyWeather(w.environmentState),'HEAVY_RAIN');
 await choose('scorching_sun_card',u=>u===p?[{waterMagic:true}]:[]);assert.equal(E.legacyWeather(w.environmentState),'SCORCHING_SUN');
 const ranged=u=>u===p?[{target:'ENEMY',range:{max:4}}]:[];
 await choose('fog_card',ranged);assert.equal(E.legacyWeather(w.environmentState),'FOG');
 await choose('blizzard_card',ranged);assert.equal(E.legacyWeather(w.environmentState),'BLIZZARD');
 const cavalry=attach(w,'c','imperial_cavalry',5,4,'E');assert.ok(cavalry.character.combat.move>=5);
 // Opponent Kahn also moves 5, so put a second mobile ally in the roster.
 attach(w,'c2','imperial_cavalry',5,5,'E');
 await choose('snow_card',()=>[]);assert.equal(E.legacyWeather(w.environmentState),'SNOW');
 // Concentrate lightning exposure on the known opponent and remove our
 // other units from the encounter so actual shared lightningRisk drives choice.
 w.units.splice(w.units.indexOf(cavalry),1);w.units.splice(w.units.findIndex(u=>u.id==='c2'),1);
 Object.assign(T.tile(m,p.x,p.y),{terrain:'WATER',dryTerrain:'PLAIN',waterDepth:2,waterSurfaceZ:2});
 p.character={...p.character,armorId:'imperial_heavy_armor',armor:{type:'HEAVY',material:'METAL'}};
 if(E.lightningRisk(m,p,E.WEATHER_RULES.THUNDERSTORM,w.environmentState).weight<=E.lightningRisk(m,e,E.WEATHER_RULES.THUNDERSTORM,w.environmentState).weight*1.5){
  Object.assign(T.tile(m,e.x,e.y),{terrain:'PLAIN',waterDepth:0});e.character={...e.character,armorId:null,armor:{type:'LIGHT',material:'CLOTH'},weapons:{}};
 }
 assert.ok(E.lightningRisk(m,p,E.WEATHER_RULES.THUNDERSTORM,w.environmentState).weight>E.lightningRisk(m,e,E.WEATHER_RULES.THUNDERSTORM,w.environmentState).weight*1.5);
 await choose('thunderstorm_card',()=>[]);assert.equal(E.legacyWeather(w.environmentState),'THUNDERSTORM');
 await choose('typhoon_card',()=>[]);assert.equal(E.legacyWeather(w.environmentState),'TYPHOON');
});

test('Cassandra wards a useful eligible ally, then avoids wasting another cast on the same sole warded ally',async()=>{
 const {w,e,p}=fixture();const friend=attach(w,'f','imperial_swordsman',4,3,'E');
 await run(w,'cassandra_blessing_card');
 assert.ok(friend.effects.some(f=>f.id==='CASSANDRA_BLESSING_WARD'));assert.ok(!e.effects.some(f=>f.id==='CASSANDRA_BLESSING_WARD'));
 e.alive=false;e.hp=0;
 await run(w,'cassandra_blessing_card',{expectCast:false});
});
test('Moon Goddess AI uses legal night-only ELF team eligibility',async()=>{
 const {w,e,p}=fixture();const elf=attach(w,'f','elf_ranger',5,4,'E');
 await run(w,'moon_goddess_blessing_card',{expectCast:false});
 E.setTimeOfDay(w.environmentState,'NIGHT');
 await run(w,'moon_goddess_blessing_card');
 const effect=elf.effects.find(f=>f.id==='MOON_GODDESS_BLESSING');
 assert.ok(effect||elf.effects.some(f=>f.id?.includes('MOON')));assert.ok(!e.effects.some(f=>f.id?.includes('MOON')));assert.ok(!p.effects.some(f=>f.id?.includes('MOON')));
 await run(w,'moon_goddess_blessing_card',{expectCast:false});
});

test('AI uses shared empty-cell planner for both battlefield facilities',async()=>{
 for(const [id,type] of [['field_camp_card','FIELD_CAMP'],['cheval_de_frise_card','CHEVAL_DE_FRISE']]){
  const {w,m}=fixture();
  await run(w,id);
  const actual=m.objects.find(o=>o.type===type&&!o.destroyed);
  assert.ok(actual,id);assert.equal(actual.ownerTeam,'E');
  assert.ok(!T.occupantAt(w.units,actual.x,actual.y));
 }
});


test('dragon breath AI ranks the common ground footprint, pays ten once, and avoids friendly burn',async()=>{
 const {w,p,e,m}=fixture();const hp=p.hp,own=e.hp;
 Object.assign(T.tile(m,p.x,p.y),{terrain:'FOREST',dryTerrain:'FOREST'});
 const result=await run(w,'dragon_breath_card');
 assert.equal(result.cp.crystals,0);assert.equal(hp-p.hp,100);assert.equal(e.hp,own);
 assert.ok(result.events.some(event=>event.type==='MOLTEN_SPELL_INPUT'&&event.injected>0));
 assert.ok(E.isBurning(w.environmentState,p.x,p.y));
});
test('dragon breath AI does not use the expensive spell for an airborne-only foe',async()=>{
 const {w,p}=fixture();p.character={...p.character,verticalMobility:{defaultMode:'FLYING',modes:['GROUND','FLYING'],canFly:true,flightAltitude:2,maxFlightAltitude:4}};p.verticalMode='FLYING';p.verticalState={mode:'FLYING',requestedMode:'FLYING',altitude:2};
 assert.equal(VerticalMobilityEngine.isAirborne(p),true);
 await run(w,'dragon_breath_card',{expectCast:false});
});

test('continuity AI reserves barrier then protects two threatened allies',async()=>{
 const {w}=fixture();
 w.fieldState=(await import('../../js/battle-area-field-engine.js')).createBattleAreaFieldState();
 await run(w,'magic_field_card',{expectCast:false});
 attach(w,'second','imperial_swordsman',5,4,'E');
 await run(w,'magic_field_card');
 assert.equal(w.fieldState.magicBarriers.length,1);
 assert.equal(w.fieldState.magicBarriers[0].team,'E');
});
test('AI rechecks dispel targets and judgement visibility before paying for a queued choice',async()=>{
 const {w,e,p,m}=fixture();
 e.effects=[{id:'SNARE',type:'BUFF',classification:'NEGATIVE',remaining:2}];
 await run(w,'church_dispel_card',{budget:2,expectCast:false});
 assert.equal(e.effects.length,1);
 let changes=0;
 await run(w,'church_dispel_card',{expectCast:false,afterDecision:()=>{changes++;e.effects=[];}});
 assert.equal(changes,1);
 await run(w,'church_judgement_card',{expectCast:false,afterDecision:()=>{
   changes++;p.effects=[{id:'STEALTH',type:'STEALTH',detectionRange:1}];
 }});
 assert.equal(changes,2);
 p.effects=[];
 for(const t of m.tiles)if(t.x===3){t.terrain='WALL';t.elevation=10;}
 await run(w,'church_judgement_card',{expectCast:false});
});
test('AI judgement resolves both relations once and reports a lethal contact',async()=>{
 const {w,e,p}=fixture();p.x=4;p.hp=1;e.hp-=30;
 const {defeated}=await run(w,'church_judgement_card');
 assert.equal(e.hp,e.character.combat.hp);
 assert.equal(p.alive,false);
 assert.deepEqual(defeated,[p.id]);
});
test('AI hand theft transfers one generated card without inheriting its summoner',async()=>{
 const {w}=fixture();
 w.cardState.generatedCardOwners={felguard_card:['ownerA','ownerB']};
 const {cp}=await run(w,'steal_hand_card',{playerHand:['felguard_card','felguard_card'],random:()=>0});
 assert.deepEqual(w.cardState.generatedCardOwners.felguard_card,['ownerB']);
 assert.deepEqual(cp.generatedCardOwners.felguard_card,[null]);
 assert.deepEqual(w.cardState.zones.hand,['felguard_card']);
 assert.deepEqual(cp.zones.hand,['felguard_card']);
});
