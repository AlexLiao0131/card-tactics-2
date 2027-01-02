import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {isCanonicalSynchronousTargetCard} from '../src/pvp-headless-targeted-cards.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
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


test('browser dragon breath uses the same delayed authoritative ground footprint and molten batch as Worker',async t=>{
 const previous=globalThis.UnitAnimationEngine,visuals=[];
 t.after(()=>{if(previous===undefined)delete globalThis.UnitAnimationEngine;else globalThis.UnitAnimationEngine=previous;});
 globalThis.UnitAnimationEngine={...previous,emitPresentation:(type,payload)=>visuals.push({type,...payload})};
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
 const impacts=visuals.filter(e=>e.type==='CARD_EFFECT'&&e.cardId===card.id);
 assert.equal(impacts.length,1);
 assert.deepEqual(impacts[0].cells,TacticalEngine.aoeTiles(map,center,2).filter(tile=>tile!==roof).map(({x,y})=>({x,y})));
 await done;
 assert.deepEqual(primary.filter(([id])=>id===dragon.id),[[dragon.id,100,'FIRE']]);
 assert.deepEqual(primary.filter(([id])=>id===soldier.id),[[soldier.id,100,'FIRE']]);
 assert.equal(events.filter(e=>e.type==='MOLTEN_SPELL_INPUT').length,1);
 assert.equal(roof.lavaDepth,undefined);
 assert.equal(EnvironmentEngine.isBurning(g.environmentState,roof.x,roof.y),false);
});

// The defender retains prior-turn crystals, never starts a second card phase.
function cardReactionFixture({crystals=6,barrier=true}={}){
 const {g,unit,point}=fixture(),map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0});
 map.objects=[];
 // The incoming caster and target must both have a legal own-side cast source.
 const center={x:Math.min(map.width-2,point.x+2),y:point.y};
 const enemy=withCanonicalEngines(g,e=>e.unitRuntime.create({id:'reaction-enemy',team:'E',characterId:'imperial_swordsman',x:center.x,y:center.y,map,cores:g.battlefield.cores}));
 delete enemy._runtimeMap;g.units.push(enemy);
 g.cards[1].active=false;g.cards[1].crystals=crystals;
 if(barrier)g.cards[1].zones.hand.push('magic_field_card');
 supply(g,'starfall_card');
 return {g,unit,enemy,center};
}
test('magic barrier reacts before incoming starfall, preserves phase, pays retained crystals once and protects terrain',()=>{
 const {g,enemy,center}=cardReactionFixture();
 const previousHP=enemy.hp,phase=g.phase,round=g.round;
 const before=structuredClone(g.cards[1]);
 const started=cast(g,'starfall_card',center);
 assert.equal(started.cardReactionPending,true);
 assert.equal(g.phase,phase);assert.equal(g.activeSeat,0);assert.equal(g.round,round);
 assert.equal(g.cards[0].crystals,10);assert.deepEqual(g.cards[1],before);assert.equal(enemy.hp,previousHP);
 assert.ok(structuredClone(g).pendingCardReaction);
 const defender=tacticalDebugProjection(g,1).cardReaction,attacker=tacticalDebugProjection(g,0).cardReaction;
 assert.ok(defender.options.some(o=>o.cardId==='magic_field_card'));
 assert.equal(attacker.options,undefined,'the attacker cannot read the defender hand/coordinates');
 assert.ok(defender.impact.some(t=>t.x===center.x&&t.y===center.y),'defender receives authoritative visible impact warning');
 assert.equal(attacker.impact,undefined,'no defender-specific warning footprint crosses the seat boundary');
 assert.equal(experimentalTacticalCore.canActOutOfTurn(g,{type:'REACT_CARD'},{seat:1}),true);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0),{code:'CARD_REACTION_REQUIRED'});
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'REACT_CARD',cardId:'magic_field_card',x:-1,y:-1},1),{code:'ILLEGAL_CARD_REACTION'});
 assert.deepEqual(g.cards[1],before);
 const tile=defender.options[0].tiles.find(t=>t.x===center.x&&t.y===center.y)||defender.options[0].tiles[0];
 const impactTile=TacticalEngine.tile(g.battlefield.map,center.x,center.y),elevationBefore=impactTile.elevation;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'REACT_CARD',cardId:'magic_field_card',x:tile.x,y:tile.y},1).accepted,true);
 assert.equal(g.pendingCardReaction,null);assert.equal(g.phase,phase);assert.equal(g.round,round);
 assert.equal(g.cards[0].crystals,0);assert.equal(g.cards[1].crystals,0);
 assert.equal(g.cards[1].zones.discard.filter(id=>id==='magic_field_card').length,1);
 assert.equal(g.fieldState.magicBarriers[0].expiresRound,round+3);
 assert.equal(enemy.hp,previousHP);
 assert.equal(impactTile.elevation,elevationBefore);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'REACT_CARD',pass:true},1),{code:'NOT_YOUR_TURN'});
 CardPhaseEngine.begin(g.cards[1]); assert.equal(g.cards[1].crystals,g.cards[1].crystalCapacity,'next normal phase refills');
});
test('decline consumes no defending card, while no retained crystals does not open a reaction',()=>{
 for(const crystals of [6,5]){
   const {g,enemy,center}=cardReactionFixture({crystals});
   const previousHP=enemy.hp;
   const started=cast(g,'starfall_card',center);
   if(crystals===6){
     assert.equal(started.cardReactionPending,true);
     assert.equal(resolveCanonicalPlayerCommand(g,{type:'REACT_CARD',pass:true},1).accepted,true);
   }else assert.equal(started.cardReactionPending,undefined);
   assert.equal(g.cards[1].crystals,crystals);assert.ok(g.cards[1].zones.hand.includes('magic_field_card'));
   assert.ok(enemy.hp<previousHP);assert.equal(g.fieldState.magicBarriers.length,0);
 }
});
test('active magic barrier uses original card phase and blocks a later card only while active',()=>{
 const {g,unit,point}=fixture();
 supply(g,'magic_field_card');
 assert.equal(cast(g,'magic_field_card',point).accepted,true);
 assert.equal(g.cards[0].crystals,4);
 const hp=unit.hp;
 supply(g,'starfall_card');
 assert.equal(cast(g,'starfall_card',point).accepted,true);
 assert.equal(unit.hp,hp);
 g.round+=3;
 supply(g,'starfall_card');
 assert.equal(cast(g,'starfall_card',point).accepted,true);
 assert.ok(unit.hp<hp);
});

test('dome blocks external caster magic only and exposes only seen cells to an opponent',async()=>{
 const {g,unit,point}=fixture();
 supply(g,'magic_field_card');assert.equal(cast(g,'magic_field_card',point).accepted,true);
 const {activeFieldTiles}=await import('../../js/battle-area-field-engine.js');
 const field=g.fieldState.magicBarriers[0],outside={id:'caster-other',team:'E',x:unit.x+4,y:unit.y},
 inside={id:'caster-inside',team:'E',x:unit.x,y:unit.y};
 withCanonicalEngines(g,e=>{
  const hp=unit.hp;
  assert.equal(e.effect.applyDamage(unit,20,{source:outside,damageType:'MAGIC'}).hpLoss,0);
  assert.equal(e.effect.applyDamage(unit,20,{source:inside,damageType:'MAGIC'}).hpLoss,20);
  assert.equal(e.effect.applyDamage(unit,20,{source:outside,damageType:'PHYSICAL'}).hpLoss,20);
  assert.equal(e.effect.applyDamage(unit,20,{source:outside,damageType:'MAGIC',kind:'INTERNAL'}).hpLoss,20);
  assert.equal(e.effect.applyDamage(unit,20,{damageType:'FIRE'}).hpLoss>0,true);
  assert.ok(unit.hp<hp);
 });
 const own=activeFieldTiles({map:g.battlefield.map,fieldState:g.fieldState,round:g.round,viewerTeam:'P'});
 assert.equal([...own.values()].flat().filter(f=>f.visual==='MAGIC_BARRIER').length,field.cells.length);
 const remoteCell=field.cells.find(v=>v!==point.x+','+point.y);
 const remote=activeFieldTiles({map:g.battlefield.map,fieldState:g.fieldState,round:g.round,viewerTeam:'E',canSeeCell:k=>k===remoteCell});
 const visible=remote.get(remoteCell).find(f=>f.visual==='MAGIC_BARRIER');
 assert.equal(visible.complete,false);assert.equal(visible.center,undefined);assert.equal(visible.radius,undefined);
});


test('integrated Dragon Breath reaction blocks the same ground damage, fire, molten batch, and projected receipt footprint',()=>{
 const {g,enemy,center}=cardReactionFixture(),map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'FOREST',dryTerrain:'FOREST',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 g.battlefield.deploymentPoints=[];g.battlefield.cores=[];
 // Allied caster remains a real visible source, defenders can react.
 supply(g,'dragon_breath_card');
 const hp=enemy.hp, before=g.cards[1].crystals;
 assert.equal(cast(g,'dragon_breath_card',center).cardReactionPending,true);
 assert.equal(enemy.hp,hp);assert.equal(map.tiles.some(t=>t.spellMolten),false);
 const options=tacticalDebugProjection(g,1).cardReaction.options;
 const opt=options.find(x=>x.cardId==='magic_field_card');
 assert.ok(opt);
 const target=opt.tiles.find(t=>t.x!==center.x||t.y!==center.y)||opt.tiles[0];
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'REACT_CARD',cardId:'magic_field_card',x:target.x,y:target.y},1).accepted,true);
 const field=g.fieldState.magicBarriers[0],protectedCells=new Set(field.cells),footprint=TacticalEngine.aoeTiles(map,center,2);
 assert.equal(g.cards[1].crystals,before-6);assert.equal(g.cards[0].crystals,0);assert.equal(enemy.hp,hp);
 for(const t of footprint.filter(t=>protectedCells.has(t.x+','+t.y))){
   assert.equal(Number(t.lavaDepth||0),0,'barrier must block molten volume, not merely HP');
   assert.equal(EnvironmentEngine.isBurning(g.environmentState,t.x,t.y),false,'barrier must block this cast ignition');
 }
 assert.ok(footprint.filter(t=>!protectedCells.has(t.x+','+t.y)).some(t=>t.lavaDepth>0));
 assert.equal(g.pendingCardReaction,null);
 assert.doesNotThrow(()=>structuredClone(g));
});

test('continuity barrier across six actual phase transitions',async()=>{
 const {magicBarrierAt}=await import('../../js/battle-area-field-engine.js');
 const {g,point}=fixture(),start=g.round;
 supply(g,'magic_field_card');assert.ok(cast(g,'magic_field_card',point).accepted);
 for(let i=0;i<6;i++){
  assert.ok(magicBarrierAt(g.fieldState,g.round,point));
  for(const type of ['END_CARD_PHASE','END_TACTICAL_PHASE'])resolveCanonicalPlayerCommand(g,{type},i%2);
  assert.deepEqual(g.cards.map(c=>c.crystals),[[4,4],[5,4],[5,5],[6,5],[6,6],[7,6]][i]);
 }
 assert.equal(g.round,start+3);assert.equal(magicBarrierAt(g.fieldState,g.round,point),null);
});

test('continuity translated battle entry retains barrier hooks and skill translations',async()=>{
 const {readFileSync}=await import('node:fs');
 const locale=readFileSync(new URL('../../js/ct2-locale-tactical-game.js',import.meta.url),'utf8');
 for(const hook of ['magicBarrierProtectsUnit(areaFields.state','fieldState:areaFields.state','autoReactToCard:true','requestCardReaction','finishCardReaction(null)','CT2SkillPresentation'])assert.ok(locale.includes(hook),hook);
});

test('browser field success log is exactly once and confined to the actual caster team, including swapped AI seat',async()=>{
 const {BattleLog}=await import('../../js/battle-log.js');
 const card=CardDatabase.get('magic_field_card');
 for(const team of ['P','E']){
  const {g,unit,point}=fixture();
  const opponent=team==='P'?'E':'P';
  unit.team=team;
  const cs=CardPhaseEngine.create({deck:[],startingCrystals:10});
  cs.active=true;cs.crystals=10;cs.crystalCapacity=10;cs.mulliganDone=true;cs.mulliganAvailable=false;cs.zones.hand=[card.id];
  const map=g.battlefield.map;
  const world={stage:StageDatabase.get(g.stageId),map,units:g.units,cores:g.battlefield.cores,round:g.round,
    phase:'CARD',cardState:cs,fieldState:g.fieldState,environmentState:g.environmentState};
  const logs=[];let pending=card;
  const ctrl=globalThis.CardPhaseController.create({
    TEAM:{PLAYER:team,ENEMY:opponent},PHASE:{CARD:'CARD',PLAYER:'TAC'},state:()=>world,
    getPendingCard:()=>pending,setPendingCard:v=>{pending=v;},pushLog:(message,type,scope)=>logs.push({message,type,scope}),
    checkMatchEnd:()=>false,render:()=>{},emitState:()=>{},deferPhaseCompletion:true
  });
  assert.equal(ctrl.resolveAt(card,point),true);
  assert.equal(cs.crystals,4);
  const successes=logs.filter(x=>x.message.includes('施放卡牌魔法'));
  assert.equal(successes.length,1);
  assert.deepEqual(successes[0].scope,{viewerTeam:team});
  assert.equal(BattleLog.mayPublish(world,team,successes[0].scope),true);
  assert.equal(BattleLog.mayPublish(world,opponent,successes[0].scope),false);
  assert.equal(successes[0].scope.public,undefined);
 }
});
test('second-seat Church cards recheck stale dispel and apply both judgement relations once',()=>{
 const {g}=fixture();
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 const map=g.battlefield.map;
 map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const [ally,foe]=withCanonicalEngines(g,e=>['E','P'].map((team,i)=>e.unitRuntime.create({
  id:'area-'+i,team,characterId:'imperial_swordsman',x:3+i,y:3,map
 })));
 g.units.push(ally,foe);
 const hand=g.cards[1],dispel='church_dispel_card',judgement='church_judgement_card';
 hand.crystals=8;hand.zones.hand=[dispel,judgement];
 const target=cardId=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId,x:3,y:3},1);
 const other=structuredClone(g.cards[0]);
 ally.effects=[{type:'BUFF',classification:'NEGATIVE',id:'TEST_SLOW',remaining:1}];
 assert.ok(target(dispel).accepted);
 assert.equal(ally.effects.length,0);
 hand.zones.hand.push(dispel);
 assert.throws(()=>target(dispel),{code:'OFFICIAL_TARGET_CARD_REJECTED'});
 assert.equal(hand.crystals,5);
 ally.hp-=20;
 const hp=foe.hp;
 assert.ok(target(judgement).accepted);
 assert.equal(ally.hp,ally.character.combat.hp);
 assert.ok(foe.hp<hp);
 assert.equal(hand.crystals,0);
 assert.deepEqual(hand.zones.hand,[dispel]);
 assert.deepEqual(g.cards[0],other);
});
