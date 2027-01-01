import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {StageDatabase} from '../../js/stage-database.js';
import {isCanonicalSynchronousTargetCard} from '../src/pvp-headless-targeted-cards.mjs';

const C=()=>CardDatabase.get('spell_demon_doom_mark');
const E=()=>globalThis.EnvironmentEngine;
const cardCtrl=()=>globalThis.CardPhaseController;
const cast=(g,p,seat=0)=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:C().id,x:p.x,y:p.y},seat);
const cardSupply=(g,seat)=>{g.cards[seat].zones.hand.push(C().id);g.cards[seat].crystals=10;};
const attach=(g,id,characterId,x,y,team)=>{const u=U.create({id,team,characterId,x,y,map:g.battlefield.map});g.units.push(u);return u;};
function fixture(){
 const deck=Array(20).fill('imperial_swordsman_card');
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});
 beginCanonicalPlayerCardPhase(g);
 const m=g.battlefield.map; m.objects=[]; g.units.length=0;
 g.environmentState=E().create({weather:'CLEAR',timeOfDay:'DAY'});
 for(const t of m.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const p=attach(g,'caster','kahn',2,3,'P'),e=attach(g,'enemy','imperial_swordsman',4,3,'E');
 cardSupply(g,0);
 return {g,m,p,e,center:T.tile(m,3,3)};
}

test('Doom Mark only charges on a legal enemy and refreshes without stacking',()=>{
 const {g,p,e,center}=fixture();
 for(const point of [p,center])assert.throws(()=>cast(g,point),/OFFICIAL_TARGET_CARD_REJECTED/);
 assert.equal(g.cards[0].crystals,10);
 for(let i=0;i<2;i++){
   if(i)cardSupply(g,0);
   assert.equal(cast(g,e).accepted,true);
   assert.equal(g.cards[0].crystals,7);
   const marks=g.units.find(u=>u.id===e.id).effects.filter(x=>x.id==='DOOM_MARK');
   assert.equal(marks.length,1);
   assert.deepEqual(marks[0].tags,['CURSE']);
   assert.equal(marks[0].remaining,2);
   assert.equal(marks[0].pendingFirstRoundTick,true);
   assert.equal(marks[0].sourceUnitId,null);
 }
});

test('seat 1 pays from its own hand',()=>{
 const {g,p}=fixture();
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 cardSupply(g,1);const before=g.cards[0].crystals;
 assert.equal(cast(g,p,1).accepted,true);
 assert.equal(g.cards[0].crystals,before);
 assert.equal(g.cards[1].crystals,7);
 assert.ok(g.units.find(u=>u.id===p.id).effects.some(x=>x.id==='DOOM_MARK'));
});
import fs from 'node:fs';
import vm from 'node:vm';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
async function runEnemySpell(g,card){
 const cp=CardPhaseEngine.create({deck:[]});cp.zones.hand=[card.id];cp.mulliganDone=true;cp.mulliganAvailable=false;
 const w={...world(g,1),phase:'PLAYER',round:2,enemyCardState:cp,stage:{ruleset:'VERSUS'},matchResult:null};
 const seq=new Map();let n=0;const logs=[];const views=[];const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
 const source=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
 vm.runInNewContext(source,{window:browser,globalThis:{CardPhaseController:cardCtrl(),CardTacticsDiagnostics:{isEnabled:()=>false}},TacticalEngine:T,CardPhaseEngine,CardDatabase,DeploymentEngine:globalThis.DeploymentEngine,EnvironmentEngine:E(),performance:{now:()=>0},setTimeout:f=>{seq.set(++n,f);return n;},clearTimeout:id=>seq.delete(id)});
 const ctx={TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{ENEMY:'ENEMY'},state:()=>w,setPhase:p=>w.phase=p,
   clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:v=>views.push(v),render:()=>{},emitState:()=>{},geminiEnabled:()=>false,coreForOwner:()=>null,skillList:()=>[],pendingEnemyAttack:()=>null};
 const controller=browser.TacticalEnemyController.create(ctx);controller.runPhase();
 for(let i=0;i<15&&seq.size&&!cp.zones.discard.includes(card.id);i++){const [id,f]=seq.entries().next().value;seq.delete(id);f();await Promise.resolve();}
 assert.ok(cp.zones.discard.includes(card.id),logs.join('\n'));assert.equal(cp.crystals,4-card.cost);assert.equal(views.filter(v=>v.kind==='SPELL').length,1);
 controller.reset();
}
test('actual autonomous single-player card controller uses Doom Mark and spends exactly 3 crystals',async()=>{
 const {g}=fixture();await runEnemySpell(g,C());
 assert.ok(g.units.find(u=>u.team==='P').effects.some(x=>x.id==='DOOM_MARK'));

});
const world=(g,seat=0)=>({map:g.battlefield.map,units:g.units,stage:StageDatabase.get(g.stageId),cores:g.battlefield.cores,environmentState:g.environmentState,cardState:g.cards[seat]});
test('player selection, cancellation, insufficient crystals and cast',()=>{
 const {g,p,e}=fixture(), w={...world(g),phase:'CARD'};
 let pending=null;
 const controller=cardCtrl().create({TEAM:{PLAYER:'P'},PHASE:{CARD:'CARD'},state:()=>w,
   getPendingCard:()=>pending,setPendingCard:c=>pending=c,deferPhaseCompletion:true,
   render(){},emitState(){},pushLog(){},checkMatchEnd(){}});
 w.cardState.crystals=2;
 assert.equal(controller.select(C().id),false);
 w.cardState.crystals=3;
 assert.ok(controller.select(C().id));
 assert.ok(controller.cancel());
 assert.equal(w.cardState.crystals,3);
 assert.ok(controller.select(C().id));
 assert.equal(controller.resolveAt(pending,p),false);
 assert.equal(w.cardState.crystals,3);
 assert.ok(controller.resolveAt(pending,e));
 assert.equal(w.cardState.crystals,0);
 assert.equal(pending,null);
 assert.ok(e.effects.some(x=>x.id==='DOOM_MARK'));
});

function play(g,id,t){
 return resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:id,x:t.x,y:t.y},0);
}
test('Mercy requires an unmounted wounded light ally and expires after tactical phase',()=>{
 const {g,p}=fixture(),id='spell_angel_last_mercy';
 g.cards[0].zones.hand=[id];
 p.character={...p.character,armor:{type:'LIGHT'}};
 assert.throws(()=>play(g,id,p));
 p.hp=Math.floor(p.character.combat.hp/2);
 const hp=p.hp;
 p.carriedByUnitId='boat';
 assert.throws(()=>play(g,id,p));
 delete p.carriedByUnitId;
 assert.equal(g.cards[0].crystals,10);
 assert.ok(play(g,id,p).accepted);
 assert.equal(g.cards[0].crystals,7);
 assert.equal(p.hp,hp);
 assert.equal(globalThis.EffectEngine.shieldHp(p),40);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 assert.equal(globalThis.EffectEngine.shieldHp(p),0);
});
test('Trace extends a nearby DOT once without ticking or replacing its source',()=>{
 const {g,p,e}=fixture(),id='spell_vampire_blood_trace';
 g.cards[0].zones.hand=[id,id];
 assert.throws(()=>play(g,id,e));
 const a=attach(g,'a','imperial_swordsman',4,4,'E'),hp=a.hp;
 const dot={type:'DAMAGE_OVER_TIME',id:'BLEEDING',remaining:1,amount:12,sourceUnitId:p.id};
 a.effects=[dot];
 assert.ok(play(g,id,e).accepted);
 assert.equal(a.hp,hp);
 assert.deepEqual(a.effects.filter(x=>x.id==='BLEEDING'),[{...dot,remaining:2}]);
 assert.throws(()=>play(g,id,e));
 assert.equal(g.cards[0].crystals,7);
 const stone=attach(g,'stone','vampire_gargoyle',5,3,'E');
 stone.effects=[{...dot}];
 assert.ok(!globalThis.EffectEngine.extendableBleed(stone,g.round));
});

test('A visible tile does not authorize a submerged target',()=>{
 const {g,e,m}=fixture();
 e.verticalState={mode:'DIVING'};
 const w=world(g),tile=T.tile(m,e.x,e.y);
 assert.ok(T.teamCanCastSpell(m,g.units,'P',tile,w.environmentState,w,C()));
 assert.equal(T.teamCanIdentifyUnit(w,'P',e),false);
 assert.throws(()=>cast(g,e));
 assert.equal(g.cards[0].crystals,10);
});
for(const [id,cost] of [['spell_sea_floodbank',5],['spell_sea_redirect',4]])test(id+' validates before charging and conserves water',()=>{
 const {g,m,center}=fixture(),h=globalThis.HydrologyEngine;
 g.cards[0].zones.hand=[id];
 assert.throws(()=>play(g,id,center));
 assert.equal(g.cards[0].crystals,10);
 const neighbor=T.tile(m,3,4);
 Object.assign(neighbor,{terrain:'WATER',waterDepth:3,waterSurfaceZ:3});
 const before=h.totalWater(m);
 assert.ok(play(g,id,center).accepted);
 const delta=h.totalWater(m)-before;
 assert.equal(g.cards[0].crystals,10-cost);
 assert.ok(cost===5?delta>0&&delta<=8.00001:Math.abs(delta)<0.00001,String(delta));
});
function defeat(g,u){
 u.hp=0;
 globalThis.DeathLifecycleEngine.create({stageEvent(){},pushLog(){},units:()=>g.units,
   cardStateFor:v=>g.cards[v.team==='P'?0:1]}).finalize(u);
}
test('Pact Ward pays HP directly and expires on death',()=>{
 const {g}=fixture(),id='spell_vampire_pact_ward';
 const hero=attach(g,'hero','seraphina',2,4,'P');
 g.cards[0].zones.hand=[id,id];
 assert.throws(()=>play(g,id,hero));
 const guard=attach(g,'guard','vampire_gargoyle',2,5,'P');
 hero.hp=15;
 assert.throws(()=>play(g,id,hero));
 hero.hp=16;
 assert.ok(play(g,id,hero).accepted);
 assert.equal(hero.hp,1);
 assert.equal(globalThis.EffectEngine.shieldHp(guard),25);
 defeat(g,hero);
 assert.equal(globalThis.EffectEngine.shieldHp(guard),0);
});
test('Contract Call does not consume Viola grants and cleans up on owner death',()=>{
 const {g}=fixture(),id='spell_demon_contract_call';
 const hero=attach(g,'hero','velsa',2,4,'P'),c=g.cards[0];
 c.zones.hand=[id,id];
 CardPhaseEngine.grantGeneratedCards(c,['felguard_card','felguard_card'],'viola');
 assert.ok(play(g,id,hero).accepted);
 assert.throws(()=>play(g,id,hero));
 assert.deepEqual(c.generatedCardOwners.felguard_card,['viola','viola','hero']);
 defeat(g,hero);
 assert.deepEqual(c.generatedCardOwners.felguard_card,['viola','viola']);
 assert.equal(c.zones.hand.filter(x=>x==='felguard_card').length,2);
});
test('Edict stops climbing on airborne units only',()=>{
 const {g,m,p}=fixture(),id='spell_angel_sky_edict',v=globalThis.VerticalMobilityEngine;
 g.cards[0].zones.hand=[id];
 assert.throws(()=>play(g,id,p));
 const u=attach(g,'flyer','vampire_gargoyle',2,4,'P'),t=T.tile(m,2,4);
 assert.ok(v.setFlightAltitude(u,t,2).ok);
 assert.ok(play(g,id,p).accepted);
 assert.equal(v.adjustFlightAltitude(u,t,1).reason,'CLIMB_BLOCKED');
 assert.ok(v.adjustFlightAltitude(u,t,-1).ok);
 assert.ok(!p.effects?.some(e=>e.preventClimb));
});
import {DeckEngine} from '../../js/deck-engine.js';
import '../../js/pack-database.js';
test('mixed recommendations keep 16 characters and four spells',()=>{
 for(const group of ['IMPERIAL','ANGEL_SUPPLEMENT','SEA_WORLD_SUPPLEMENT','DEMON_SUPPLEMENT','VAMPIRE_SUPPLEMENT']){
  const cards=DeckEngine.autoBuild(group);
  assert.equal(cards.length,20,group);
  assert.equal(cards.filter(id=>CardDatabase.isSpell(CardDatabase.get(id))).length,4,group);
  assert.ok(DeckEngine.validate(cards).valid);
 }
});
test('Hold Line requires formation and consumes on first knockback',()=>{
 const {g,m}=fixture(),id='spell_imperial_hold_line';
 g.cards[0].zones.hand=[id];
 const u=attach(g,'spear','imperial_spearman',3,5,'P');
 u.facing='N';
 assert.throws(()=>play(g,id,u));
 const v=attach(g,'spear2','imperial_spearman',4,5,'P');
 v.facing='N';
 assert.ok(T.formationBraced(m,g.units,u));
 assert.ok(play(g,id,u).accepted);
 const push=()=>globalThis.PostEngagementEngine.forcedMove({map:m,units:g.units,source:{x:3,y:4},target:u,effect:{type:'KNOCKBACK',distance:1,resistAxes:{horizontal:false},force:{horizontal:1,vertical:0}}});
 push();
 assert.equal(u.y,5);
 assert.ok(!u.effects.some(x=>x.bracedReduction));
 push();
 assert.equal(u.y,6);
});
test('Flank Order excludes mages and consumes on rear weapon contact',()=>{
 const {g,m,e}=fixture(),id='spell_imperial_flank_order';
 g.cards[0].zones.hand=[id];
 const u=attach(g,'sword','imperial_swordsman',3,3,'P');
 const mage=attach(g,'mage','imperial_mage',3,4,'P');
 e.facing='E';
 assert.ok(play(g,id,u).accepted);
 assert.ok(!mage.effects?.some(x=>x.flankAccuracy));
 assert.equal(u.effects.find(x=>x.flankAccuracy).flankAccuracy,10);
 const skill=globalThis.SkillDatabase.get('slash');
 const result=globalThis.BattleResolution.resolve({map:m,units:g.units,initiator:u,target:e,skill,actions:[]},{
  canUseSkill:()=>true,consumeSkill:()=>true,onDefeated(){},onAction(){}});
 assert.ok(result.results.length);
 assert.ok(!u.effects.some(x=>x.flankAccuracy));
});
test('Stealth cannot be bypassed by aiming at an otherwise visible tile',()=>{
 const {g,e,m}=fixture(),w=world(g);
 e.effects=[{id:'STEALTH',type:'STEALTH',classification:'POSITIVE',detectionRange:1}];
 assert.ok(T.teamCanCastSpell(m,g.units,'P',T.tile(m,e.x,e.y),g.environmentState,w,C()));
 assert.equal(T.teamCanIdentifyUnit(w,'P',e),false);
 assert.throws(()=>cast(g,e));
 assert.equal(g.cards[0].crystals,10);
});
test('Automated roster can draw a field spell while preserving the opening budget',()=>{
 // Pool expansion changes the random tie stream. Validate a fixed seed set,
 // rather than demand a particular randomly retained spell at a single seed.
 const fieldIds=new Set();let withField=0;
 for(let initial=1;initial<=64;initial++){
   let seed=initial;
   const deck=DeckEngine.buildOpponentDeck({random:()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32});
   assert.equal(deck.length,20);
   assert.ok(DeckEngine.validate(deck).valid,initial);
   assert.ok(deck.filter(id=>CardDatabase.isCharacter(CardDatabase.get(id))&&CardDatabase.get(id).cost<=4).length>=10,initial);
   const fields=deck.map(CardDatabase.get).filter(c=>c.effect?.type==='FIELD_SPELL');
   if(fields.length)withField++;
   const members=deck.slice(0,-2).map(CardDatabase.get).filter(CardDatabase.isCharacter).map(def=>({def,character:LoadoutDatabase.resolveCharacter(def.characterId,def.loadoutId)}));
   for(const card of fields){
     fieldIds.add(card.id);
     assert.ok(card.effect.recommend!==false,card.id);
     assert.ok(!card.effect.race||members.some(({character})=>character.race===card.effect.race),card.id);
     assert.ok(!card.effect.targetFilter?.faction||members.some(({def})=>def.faction===card.effect.targetFilter.faction),card.id);
     for(const filter of card.effect.roster||[])assert.ok(members.filter(({def,character})=>cardCtrl().matchesRoster(card,filter,def,character)).length>=(filter.count??1),card.id);
   }
 }
 assert.ok(withField>=32,'at least half of the fixed roster samples can draw a legal field spell');
 assert.ok(fieldIds.size>=10,'field spell variety survives pool expansion');
 assert.ok(fieldIds.has('spell_demon_doom_mark'),'Doom Mark is still selected for a compatible roster');
});

test('Formation eligibility follows loadout capabilities independent of unit identity',()=>{
 const {g}=fixture();
 const unit=attach(g,'line','imperial_spearman',3,5,'P'),card=CardDatabase.get('spell_imperial_hold_line');
 const def={unitType:'UNIT',faction:card.faction},filter=card.effect.roster[0];
 assert.ok(cardCtrl().matchesRoster(card,filter,def,{...unit.character,id:'different'}));
 assert.equal(cardCtrl().matchesRoster(card,filter,def,{...unit.character,passives:[]}),false);
});
test('Composed filters reject invalid operations and require every condition',()=>{
 const {g,p,m}=fixture(),s=world(g),t=T.tile(m,p.x,p.y);
 const e={...C().effect,center:{side:'ALLY',maxHpRatio:.5,characterId:p.character.id}};
 const allowed=()=>cardCtrl().canTargetTile(s,{...C(),effect:e},t,'P');
 assert.equal(allowed(),false);
 p.hp=1;
 assert.ok(allowed());
 e.center.characterId='other';
 assert.equal(allowed(),false);
 e.center.characterId=p.character.id;
 e.operation='UNSUPPORTED';
 assert.equal(allowed(),false);
});
test('Hydrology preflight excludes disconnected cells and leaves water mass untouched',()=>{
 const {m,center}=fixture(),h=globalThis.HydrologyEngine;
 const rule=CardDatabase.get('spell_sea_floodbank').effect;
 const donor=T.tile(m,3,4),barrier=T.tile(m,4,3),behind=T.tile(m,5,3);
 Object.assign(donor,{terrain:'WATER',waterDepth:2,waterSurfaceZ:2});
 barrier.terrain='WALL';
 const before=h.totalWater(m);
 const plan=h.planLocalWater(m,center,rule);
 assert.ok(plan.area.includes(center));
 assert.ok(!plan.area.includes(barrier)&&!plan.area.includes(behind));
 assert.equal(h.totalWater(m),before);
 assert.equal(h.planLocalWater(m,center,{...rule,volume:0}),null);
});


test('function cards refuse empty effects without burning crystals or discarding',()=>{
 for(const id of ['miracle_card','church_dispel_card','church_entrenchment_card','avalanche_card','church_judgement_card']){
  const {g,p}=fixture();g.cards[0].zones.hand=[id];g.cards[0].crystals=12;
  const hand=[...g.cards[0].zones.hand],discard=[...g.cards[0].zones.discard],before=structuredClone(g);
  const point=id==='church_judgement_card'?{x:2,y:0}:p;
  assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:id,x:point.x,y:point.y},0),/OFFICIAL_TARGET_CARD_(SELECT_)?REJECTED/,id);
  assert.equal(g.cards[0].crystals,12,id);assert.deepEqual(g.cards[0].zones.hand,hand,id);assert.deepEqual(g.cards[0].zones.discard,discard,id);assert.deepEqual(g,before,id+' rejected without any authority mutation');
 }
});
test('wounded ally can cast miracle; successful payment and healing occur once',()=>{
 const {g,p}=fixture();g.cards[0].zones.hand=['miracle_card'];g.cards[0].crystals=12;
 p.hp-=100;const hp=p.hp;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'miracle_card',x:p.x,y:p.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,6);assert.equal(g.units.find(u=>u.id===p.id).hp,hp+80);
});
test('dispel removes a genuine negative status and charges once',()=>{
 const {g,p}=fixture();g.cards[0].zones.hand=['church_dispel_card'];g.cards[0].crystals=12;
 globalThis.EffectEngine.apply({source:{team:'E'},target:p,effect:{type:'BUFF',id:'TEST_NEGATIVE',classification:'NEGATIVE',duration:2,modifiers:{speed:-1}}});
 assert.ok(p.effects.some(e=>e.id==='TEST_NEGATIVE'));
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'church_dispel_card',x:p.x,y:p.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,9);assert.ok(!g.units.find(u=>u.id===p.id).effects.some(e=>e.id==='TEST_NEGATIVE'));
});
test('judgement with identified enemy applies shared damage and charges only once',()=>{
 const {g,e}=fixture();g.cards[0].zones.hand=['church_judgement_card'];g.cards[0].crystals=12;const hp=e.hp;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'church_judgement_card',x:e.x,y:e.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,7);assert.ok(g.units.find(u=>u.id===e.id).hp<hp);
});

test('entrenchment accepts an actual Church ally and gives its declared buff',()=>{
 const {g}=fixture();const knight=attach(g,'knight','church_heavy_knight',3,3,'P');
 g.cards[0].zones.hand=['church_entrenchment_card'];g.cards[0].crystals=12;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'church_entrenchment_card',x:knight.x,y:knight.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,8);
 assert.ok(g.units.find(u=>u.id===knight.id).effects.some(e=>e.id==='CHURCH_ENTRENCHMENT'));
});
test('avalanche planner is pure and actual downhill snow cast consumes the card',()=>{
 const {g,m,p}=fixture();const start=T.tile(m,p.x,p.y),down=T.tile(m,p.x+1,p.y);
 Object.assign(start,{terrain:'HIGH_GROUND',elevation:4,snowDepth:2});Object.assign(down,{elevation:1,snowDepth:0});
 const before=JSON.stringify(m.tiles);
 assert.ok(globalThis.ClimateEngine.planAvalanche(m,start.x,start.y,{strength:1.6}));
 assert.equal(JSON.stringify(m.tiles),before);
 g.cards[0].zones.hand=['avalanche_card'];g.cards[0].crystals=12;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'avalanche_card',x:start.x,y:start.y},0).accepted,true);
 assert.equal(g.cards[0].crystals,6);
 assert.ok(T.tile(m,start.x,start.y).snowDepth<2);
});
for(const roots of [true,false])test('Elf Empire '+(roots?'living forest':'high ground'),()=>{
 const {g,m,e}=fixture(),u=attach(g,'elf','ophi',3,3,'P'),tile=T.tile(m,3,3);
 const card=CardDatabase.get(roots?'spell_elf_roots':'spell_elf_beacon');
 const hand=g.cards[0];
 hand.zones.hand.push(card.id);
 const play=()=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:card.id,x:3,y:3},0);
 assert.throws(play,/OFFICIAL_TARGET_CARD_REJECTED/);
 assert.equal(hand.crystals,10);
 assert.ok(hand.zones.hand.includes(card.id));
 tile.terrain=roots?'FOREST':'HIGH_GROUND';
 if(roots){
   m.objects.push({type:'TREE',x:3,y:3,destroyed:true});
   assert.equal(cardCtrl().canTargetTile(world(g),card,tile,'P'),false);
   m.objects.at(-1).destroyed=false;
 }
 assert.ok(cardCtrl().fieldSpellTiles(world(g),card,'P',[]).includes(tile));
 const saved=u.character;
 u.character=e.character;
 assert.equal(cardCtrl().canTargetTile(world(g),card,tile,'P'),false);
 u.character=saved;
 const before=T.effectiveVisionRange(u);
 assert.equal(play().accepted,true);
 assert.equal(g.cards[0].crystals,10-card.cost);
 const target=g.units.find(x=>x.id===(roots?e:u).id);
 assert.ok(target.effects.some(x=>x.id===card.effect.status.id));
 if(roots)assert.equal(T.canActiveMove(m,g.units,target,5,3),false);
 else assert.equal(T.effectiveVisionRange(target),before+2);
 assert.equal(cardCtrl().canTargetTile(world(g),card,tile,'P'),false);
 globalThis.EffectEngine.expireTeamEffects(g.units,target.team);
 assert.ok(!target.effects.some(x=>x.id===card.effect.status.id));
});
for(const roots of [true,false]){
 const card=CardDatabase.get(roots?'spell_elf_roots':'spell_elf_beacon');
 test('Elf Empire autonomous enemy '+card.id,async()=>{
  const {g,m,p}=fixture(),caster=attach(g,'watch','reina',3,3,'E');
  T.tile(m,3,3).terrain=roots?'FOREST':'HIGH_GROUND';
  m.objects.push({type:'TREE',x:3,y:3});
  await runEnemySpell(g,card);
  assert.ok((roots?p:caster).effects.some(x=>x.id===card.effect.status.id));
 });
 test('Elf Empire weather and invalid commands '+card.id,()=>{
  const {g,m,e}=fixture(),tile=T.tile(m,3,3),h=g.cards[0];
  const caster=attach(g,'watch','colin',3,3,'P');
  tile.terrain=roots?'FOREST':'HIGH_GROUND';
  const tree={type:'TREE',x:3,y:3};m.objects.push(tree);
  g.environmentState=E().create({weather:'BLIZZARD',timeOfDay:'NIGHT'});
  const valid=()=>cardCtrl().canTargetTile(world(g),card,tile,'P');
  const play=(x=3)=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:card.id,x,y:3},0);
  assert.throws(()=>play());
  h.zones.hand.push(card.id,card.id);
  assert.throws(()=>play(4));
  assert.throws(()=>play(-1));
  assert.equal(h.crystals,10);
  assert.ok(valid());
  caster.carriedByUnitId='carrier';assert.ok(!valid());delete caster.carriedByUnitId;
  if(roots){
   e.x=5;assert.ok(!valid());
   e.x=4;e.y=4;assert.ok(!valid());e.y=3;
   tree.destroyed=true;assert.ok(!valid());tree.destroyed=false;
   const enemyTile=T.tile(m,4,3);
   enemyTile.coveredPassage={id:'roof'};assert.ok(!valid());delete enemyTile.coveredPassage;
   e.character.controlImmunity=true;assert.ok(!valid());delete e.character.controlImmunity;
   e.alive=false;assert.ok(!valid());e.alive=true;
   e.carriedByUnitId='carrier';assert.ok(!valid());delete e.carriedByUnitId;
   e.x=5;const bird=attach(g,'bird','ophi_eagle',4,3,'E');
   assert.ok(!valid());bird.alive=false;e.x=4;
  }else{e.alive=false;assert.ok(valid());}
  const initial=h.crystals;
  h.crystals=card.cost-1;assert.throws(()=>play());assert.equal(h.crystals,card.cost-1);
  h.crystals=initial;
  assert.ok(play().accepted);
  assert.throws(()=>play());
  assert.equal(g.cards[0].crystals,10-card.cost);
  T.tile(g.battlefield.map,3,3).terrain='PLAIN';
  const target=g.units.find(u=>u.id===(roots?e:caster).id);
  if(!roots){
   const env=E().create({weather:'CLEAR',timeOfDay:'DAY'});
   const far=T.tile(m,6,3);
   assert.ok(T.canSee(m,target,far,env));
   env.effects.set('5,3',[{type:E().EFFECT.SULFUR_GAS}]);
   assert.equal(T.canSee(m,target,far,env),false);
  }
  target.x++;
  assert.equal(target.effects.filter(x=>x.id===card.effect.status.id).length,1);
 });
}
