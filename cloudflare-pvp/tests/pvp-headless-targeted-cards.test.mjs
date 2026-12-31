import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {isCanonicalSynchronousTargetCard} from '../src/pvp-headless-targeted-cards.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {StageDatabase} from '../../js/stage-database.js';
const deck0=Array(20).fill('imperial_archer_card'),deck1=Array(20).fill('imperial_swordsman_card');
function fixture(){
 let g=createOpeningGame({decks:[deck0,deck1],serverSeed:20261103});
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(g);
 const point=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const unit=withCanonicalEngines(g,e=>e.unitRuntime.create({id:'templar',team:'P',characterId:'church_templar_hero',
   x:point.x,y:point.y,map:g.battlefield.map,cores:g.battlefield.cores}));
 delete unit._runtimeMap;
 g.units.push(unit);
 return {g,unit,point};
}
const cast=(g,cardId,center)=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId,x:center.x,y:center.y},0);
function supply(g,cardId){g.cards[0].zones.hand.push(cardId);g.cards[0].crystals=10;}

test('AoE footprint was moved intact from tactical-game into official TacticalEngine',()=>{
 const {g}=fixture();
 for(const tile of g.battlefield.map.tiles.filter((_,i)=>i%13===0))for(const radius of [0,1,2,3]){
   const original=g.battlefield.map.tiles.filter(t=>Math.abs(t.x-tile.x)+Math.abs(t.y-tile.y)<=radius);
   assert.deepEqual(TacticalEngine.aoeTiles(g.battlefield.map,tile,radius),original);
 }
});
test('official targeted-card adapter accepts meteor via shared synchronous damage reducer',()=>{
 for(const id of ['miracle_card','church_dispel_card','church_entrenchment_card','church_judgement_card','flood_card','wildfire_card','tornado_card','whirlpool_card','starfall_card'])
   assert.equal(isCanonicalSynchronousTargetCard(CardDatabase.get(id)),true,id);

});
test('official AREA_HEAL target card restores player HP, pays crystals, and uses canonical line-of-sight',()=>{
 const {g,unit,point}=fixture();supply(g,'miracle_card');
 unit.footprint={width:2,height:2};
 unit.hp-=170;
 const before=unit.hp,crystals=g.cards[0].crystals;
 const r=cast(g,'miracle_card',point);
 assert.equal(r.accepted,true);
 assert.equal(crystals-g.cards[0].crystals,CardDatabase.get('miracle_card').cost);
 assert.equal(unit.hp-before,80,'every allied body receives one heal despite covering multiple healed tiles');
 assert.equal(g.cards[0].zones.discard.includes('miracle_card'),true);
 assert.doesNotThrow(()=>structuredClone(g));
});
test('official AREA_BUFF target card grants faction-restricted battlefield effect, not invented buff stats',()=>{
 const {g,unit,point}=fixture();supply(g,'church_entrenchment_card');
 unit.footprint={width:2,height:2};
 const r=cast(g,'church_entrenchment_card',point);
 assert.equal(r.accepted,true);
 assert.equal(unit.effects.filter(e=>e.id==='CHURCH_ENTRENCHMENT').length,1);
});
test('targeted card cannot forge radius/damage or spend crystals when center is illegal',()=>{
 const {g,unit,point}=fixture();unit.hp-=50;supply(g,'miracle_card');
 const before=structuredClone(g.cards[0]);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'miracle_card',x:point.x,y:point.y,heal:99999},0),
   {code:'INVALID_TARGET_CARD_COMMAND'});
 assert.throws(()=>cast(g,'miracle_card',{x:9999,y:9999}),{code:'OFFICIAL_TARGET_CARD_REJECTED'});
 assert.deepEqual(g.cards[0],before);

});

test('additional synchronous official cards resolve through shared effects and environment handlers',()=>{
 for(const id of ['church_dispel_card','church_judgement_card','flood_card','wildfire_card','tornado_card']){
   const {g,unit,point}=fixture();supply(g,id);
   // Give heal/dispel an actual legal effect instead of paying for empty casts.
   if(id==='church_judgement_card')unit.hp-=60;
   if(id==='church_dispel_card')withCanonicalEngines(g,()=>globalThis.EffectEngine.apply({source:{team:'E'},target:unit,effect:{type:'BUFF',id:'TARGET_TEST_NEGATIVE',classification:'NEGATIVE',duration:2,modifiers:{speed:-1}}}));
   const r=cast(g,id,point);
   assert.equal(r.accepted,true,id);
   assert.equal(g.cards[0].zones.discard.includes(id),true,id);
   assert.doesNotThrow(()=>structuredClone(g),id);
 }
});

test('official per-seat opponent target card treats ENEMY seat as own allied team',()=>{
 const {g}=fixture();
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 const point=g.battlefield.deploymentPoints.find(p=>p.owner==='ENEMY').area[0];
 const enemy=withCanonicalEngines(g,e=>e.unitRuntime.create({id:'enemy-caster',team:'E',characterId:'church_templar_hero',
    x:point.x,y:point.y,map:g.battlefield.map,cores:g.battlefield.cores}));
 delete enemy._runtimeMap;
 enemy.hp-=60;g.units.push(enemy);
 g.cards[1].zones.hand.push('miracle_card');g.cards[1].crystals=10;
 const old=enemy.hp;
 const r=resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'miracle_card',x:point.x,y:point.y},1);
 assert.equal(r.accepted,true);
 assert.ok(enemy.hp>old,'the card must heal its issuing side, not permanently P team');
});


test('official starfall commits immediate damage + fire/impact on server, and has no deferred UI timer',()=>{
 const {g,unit,point}=fixture();supply(g,'starfall_card');
 const before=unit.hp,health=structuredClone(g.cards[0]);
 const result=cast(g,'starfall_card',point);
 assert.equal(result.accepted,true);
 assert.ok(unit.hp<before,'impact must commit unit damage immediately inside the authoritative command');
 assert.equal(health.crystals-g.cards[0].crystals,CardDatabase.get('starfall_card').cost);
 assert.ok(g.cards[0].zones.discard.includes('starfall_card'));
 assert.doesNotThrow(()=>structuredClone(g));
});

function footprintImpact() {
 const {g,unit}=fixture();
 const map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0});
 map.objects=[];
 const center={x:4,y:5};
 Object.assign(unit,{x:4,y:4,z:0});
 const make=(id,x,y,characterId)=>withCanonicalEngines(g,e=>e.unitRuntime.create({
   id,team:'E',characterId,x,y,map,cores:g.battlefield.cores
 }));
 const dragon=make('dragon',0,2,'ancient_red_dragon');
 dragon.footprint={width:4,height:4};
 const soldier=make('soldier',5,5,'imperial_swordsman');
 g.units.push(dragon,soldier);
 supply(g,'starfall_card');
 const impact=TacticalEngine.aoeTiles(map,center,2);
 assert.ok(!impact.some(t=>t.x===dragon.x&&t.y===dragon.y),'dragon anchor is outside primary blast');
 assert.ok(impact.filter(t=>TacticalEngine.occupiesCell(dragon,t.x,t.y)).length>1,'blast clips multiple dragon body tiles');
 return {g,unit,center,dragon,soldier,map};
}

test('official Worker starfall deals one primary hit to an anchor-outside 4×4 dragon and to a distinct soldier',()=>{
 const {g,center,dragon,soldier}=footprintImpact();
 const before=[dragon.hp,soldier.hp];
 const result=cast(g,'starfall_card',center);
 assert.equal(result.accepted,true);
 const direct=g.events.filter(e=>e.seat===0&&e.text.startsWith('星隕 → '));
 assert.ok(direct.some(e=>e.text.includes(dragon.character.name)),JSON.stringify(g.events));
 assert.ok(direct.some(e=>e.text.includes(soldier.character.name)),JSON.stringify(g.events));
 assert.equal(direct.filter(e=>e.text.includes(dragon.character.name)).length,1,JSON.stringify(direct));
 assert.equal(direct.filter(e=>e.text.includes(soldier.character.name)).length,1);
 assert.ok(dragon.hp<=before[0]-100);
 assert.ok(soldier.hp<=before[1]-100);
});

test('browser card impact paces terrain but hits every unit once, with the outer shockwave retained',async()=>{
 const {g,center,dragon,soldier,map}=footprintImpact();
 const authored=CardDatabase.get('starfall_card');
 const card={...authored,effect:{...authored.effect,presentation:null}};
 const primary=[],wave=[];
 let pending=card;
 let completed;
 const done=new Promise(r=>{completed=r;});
 const state=()=>({stage:StageDatabase.get(g.stageId),map,units:g.units,cores:g.battlefield.cores,round:g.round,
   phase:'CARD',cardState:g.cards[0],environmentState:g.environmentState});
 const ctrl=globalThis.CardPhaseController.create({
   TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{CARD:'CARD',PLAYER:'TAC'},state,
   getPendingCard:()=>pending,setPendingCard:v=>{pending=v;},
   damageUnitFlat:(u,d)=>primary.push([u.id,d]),
   applyForcedMovement:(_,u,dist,opts)=>wave.push([u.id,dist,opts.damage]),
   aoeTiles:(tile,r)=>TacticalEngine.aoeTiles(map,tile,r),
   unitAt:(x,y)=>TacticalEngine.occupantAt(g.units,x,y),
   logEnvironmentEvent:()=>{},resolveEnvironmentEvents:()=>{},
   pushLog:()=>{},checkMatchEnd:completed,render:()=>{},emitState:()=>{},deferPhaseCompletion:true
 });
 assert.equal(ctrl.resolveAt(card,center),true);
 assert.deepEqual(primary,[],'browser still defers resolution until presentation callback');
 await done;
 assert.deepEqual(primary.filter(([id])=>id===dragon.id),[[dragon.id,100]]);
 assert.deepEqual(primary.filter(([id])=>id===soldier.id),[[soldier.id,100]]);
 assert.deepEqual(wave.filter(([id])=>id===dragon.id),[[dragon.id,2,35]],
   'a distinct outer-ring shockwave component remains even if another part of the footprint was in the inner impact');
});

test('Cassandra blessing targets only allied unwarded unit and consumes one actual negative effect guard',()=>{
 const {g,unit,point}=fixture(),id='cassandra_blessing_card';
 supply(g,id);g.cards[0].zones.hand.push(id);
 const before=g.cards[0].crystals;
 assert.equal(cast(g,id,point).accepted,true);
 assert.equal(g.cards[0].crystals,before-4);
 const ward='CASSANDRA_BLESSING_WARD';
 assert.equal(unit.effects.find(e=>e.id===ward).negativeEffectGuard.charges,1);
 assert.throws(()=>cast(g,id,point));assert.equal(g.cards[0].crystals,before-4);
 const negative={type:'BUFF',id:'QA_NEGATIVE',classification:'NEGATIVE',duration:2,modifiers:{def:-1}};
 const result=globalThis.EffectEngine.apply({source:{team:'E'},target:unit,effect:negative});
 assert.equal(result.reason,'NEGATIVE_EFFECT_GUARD');
 assert.ok(!unit.effects.some(e=>e.id===ward||e.id===negative.id));
 const next=globalThis.EffectEngine.apply({source:{team:'E'},target:unit,effect:negative});
 assert.equal(next.applied,true);
 assert.ok(unit.effects.some(e=>e.id===negative.id));
});


test('dragon breath authoritative PVP cast uses 13 cells, damages both grounded teams once, and batch-adds real lava',()=>{
 const {g,unit}=fixture(),map=g.battlefield.map;
 const center={x:4,y:5};
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 map.objects=[];
 g.battlefield.deploymentPoints=[];g.battlefield.cores=[];
 Object.assign(unit,{x:4,y:5,z:0});unit.footprint={width:2,height:1};
 const make=(id,x,y,characterId)=>withCanonicalEngines(g,e=>e.unitRuntime.create({id,team:'E',characterId,x,y,map,cores:g.battlefield.cores}));
 const soldier=make('ground-foe',3,5,'imperial_swordsman'),airborne=make('air-foe',4,4,'angel_sentinel');
 airborne.verticalMode='FLYING';airborne.verticalState={requestedMode:'FLYING',mode:'FLYING',altitude:2};
 g.units.push(soldier,airborne);
 const protectedTile=TacticalEngine.tile(map,4,6);protectedTile.captureZone=true;
 const forest=TacticalEngine.tile(map,3,5);forest.terrain='FOREST';forest.dryTerrain='FOREST';
 const hp=[unit.hp,soldier.hp,airborne.hp],footprint=TacticalEngine.aoeTiles(map,center,2);assert.equal(footprint.length,13);
 supply(g,'dragon_breath_card');
 let before=structuredClone(g.cards[0]);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId:'dragon_breath_card',x:4,y:5,damage:999},0),{code:'INVALID_TARGET_CARD_COMMAND'});
 assert.deepEqual(g.cards[0],before);
 const result=cast(g,'dragon_breath_card',center);
 assert.ok(result.accepted);assert.equal(g.cards[0].crystals,0);
 assert.equal(g.cards[0].zones.discard.filter(id=>id==='dragon_breath_card').length,1);
 assert.equal(hp[0]-unit.hp,100);assert.equal(hp[1]-soldier.hp,100);assert.equal(airborne.hp,hp[2]);
 assert.equal(protectedTile.lavaDepth,undefined);
 assert.ok(forest.lavaDepth>.0);assert.ok(EnvironmentEngine.isBurning(g.environmentState,forest.x,forest.y));
 assert.ok(map.tiles.filter(t=>t.spellMolten).every(t=>footprint.includes(t)&&t.lavaDepth<=.35));
 assert.equal(map.volcano,undefined);assert.doesNotThrow(()=>structuredClone(g));
});


test('browser dragon breath uses the same delayed authoritative ground footprint and molten batch as Worker',async()=>{
 const {g,center,dragon,soldier,map}=footprintImpact(),card=CardDatabase.get('dragon_breath_card');
 g.battlefield.deploymentPoints=[];g.battlefield.cores=[];
 const roof=TacticalEngine.tile(map,center.x+1,center.y+1);roof.coveredPassage={id:'qa-roof',axis:'X'};roof.terrain='PLAIN';
 const primary=[],events=[];let pending=card,completed;
 const done=new Promise(r=>{completed=r;});supply(g,card.id);
 const state=()=>({stage:{...StageDatabase.get(g.stageId),deploymentPoints:[]},map,units:g.units,cores:[],round:g.round,
   phase:'CARD',cardState:g.cards[0],environmentState:g.environmentState});
 const ctrl=globalThis.CardPhaseController.create({
   TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{CARD:'CARD',PLAYER:'TAC'},state,
   getPendingCard:()=>pending,setPendingCard:v=>{pending=v;},
   damageUnitFlat:(u,d,_name,_credit,options)=>primary.push([u.id,d,options.damageType]),
   applyForcedMovement:()=>assert.fail('dragonfire does not apply meteor shockwave'),
   aoeTiles:(tile,r)=>TacticalEngine.aoeTiles(map,tile,r),
   unitAt:(x,y)=>TacticalEngine.occupantAt(g.units,x,y),
   logEnvironmentEvent:()=>{},resolveEnvironmentEvents:ev=>events.push(...ev),
   pushLog:()=>{},checkMatchEnd:completed,render:()=>{},emitState:()=>{},deferPhaseCompletion:true
 });
 assert.equal(ctrl.resolveAt(card,center),true);
 assert.deepEqual(primary,[]);assert.equal(g.cards[0].crystals,0);
 await done;
 assert.deepEqual(primary.filter(([id])=>id===dragon.id),[[dragon.id,100,'FIRE']]);
 assert.deepEqual(primary.filter(([id])=>id===soldier.id),[[soldier.id,100,'FIRE']]);
 assert.equal(events.filter(e=>e.type==='MOLTEN_SPELL_INPUT').length,1);
 assert.equal(roof.lavaDepth,undefined);
 assert.equal(EnvironmentEngine.isBurning(g.environmentState,roof.x,roof.y),false);
});
