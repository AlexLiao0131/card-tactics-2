import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-match-core.mjs';
import '../src/pvp-headless-tactical.mjs';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
const map={width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',elevation:0,waterDepth:0}))};
function make(id,team,x,y,facing='N'){
 const u=U.create({id,characterId:id,team,x,y,map});
 return Object.assign(u,{x,y,z:0,facing,acted:false,moved:false,waited:false});
}
const mark='DARK_ELF_SEVER_MARK';
const count=t=>t.effects.filter(e=>e.id===mark).length;
function hit(initiator,target,id){
 const skill=S.get(id);
 assert.ok(U.canUseSkill(initiator,skill));
 return createBattleResolution({random:()=>.01}).resolve({map,units:[initiator,target],initiator,target,skill},
 {canUseSkill:(u,s)=>U.canUseSkill(u,s),consumeSkill:(u,s)=>U.consumeSkill(u,s),onDefeated:u=>{u.alive=false;}});
}
test('normal hit, refresh, flank and team end',()=>{
 const t=make('imperial_heavy_guard','E',3,3);
 const vision=TacticalEngine.effectiveVisionRange(t);
 hit(make('darkelf_hexarcher','P',3,1),t,'imperial_bow_shot');
 assert.equal(count(t),1);
 assert.equal(TacticalEngine.effectiveVisionRange(t),vision-2);
 hit(make('darkelf_wayfarer','P',2,3),t,'kahn_knife');
 assert.equal(count(t),1);
 assert.equal(t.effects.find(e=>e.id===mark).visionBonus,-2);
 t.facing='N';
 hit(make('darkelf_oathblade','P',3,2),t,'slash');
 assert.equal(count(t),1);
 t.facing='N';
 hit(make('darkelf_oathblade','P',4,3),t,'slash');
 assert.equal(count(t),0);
 EffectEngine.apply({source:make('darkelf_wayfarer','P',2,3),target:t,effect:SEVER_MARK});
 for(const team of ['P','E']){
   EffectEngine.expireTeamEffects([t],team);
   assert.equal(count(t),team==='P'?1:0);
 }
});
test('only successful unbind marks',()=>{
 const source=make('darkelf_bondbreaker','P',1,1),target=make('imperial_archer','E',1,4);
 const cast=()=>EffectEngine.apply({source,target,effect:{...S.get('darkelf_unbind').effects[0],buffId:'test'}});
 assert.equal(cast().applied,false);
 assert.equal(count(target),0);
 EffectEngine.apply({source:target,target,effect:{type:'BUFF',classification:'POSITIVE',id:'test'}});
 assert.ok(cast().applied);
 assert.equal(count(target),1);
 EffectEngine.apply({source:target,target,effect:{type:'DISPEL'}});
 assert.equal(count(target),0);
});
test('pure and mixed decks, command gating, legacy identity',()=>{
 const collection=PackDatabase.cards('DARK_ELF').map(c=>c.id);
 assert.equal(collection.length,8);
 assert.equal(collection.filter(id=>id==='viola_card').length,1);
 const ids=collection.filter(id=>id!=='viola_card');
 assert.equal(ids.length,7);
 const pure=ids.flatMap((id,i)=>Array(i<3?4:2).fill(id));
 assert.ok(DeckEngine.validate(pure).valid);
 assert.ok(DeckEngine.validate(['viola_card',...pure.slice(1)]).valid);
 assert.equal(CardDatabase.get('viola_card').faction,'DEMON');
 assert.deepEqual(PackDatabase.get('WARLOCK_SUPPLEMENT').cards,['viola_card']);
 assert.ok(PackDatabase.product('WARLOCK_FIXED'));
 const prev=globalThis.CardPhaseController;
 try{
   for(const ready of [false,true]){
     globalThis.CardPhaseController={commandKind:()=>ready?'TARGETED':null};
     const deck=DeckEngine.autoBuild('DARK_ELF');
     assert.ok(DeckEngine.validate(deck).valid);
     assert.equal(deck.filter(id=>id==='viola_card').length,1);
     assert.equal(deck.filter(id=>ids.slice(5).includes(id)).length,ready?4:0);
     assert.equal(new Set(deck.filter(id=>ids.slice(0,5).includes(id))).size,5);
   }
 }finally{globalThis.CardPhaseController=prev;}
});

import {SEVER_MARK} from '../../js/skill-database.js';
test('canonical card commands share smoke lifecycle, selected dispel and atomic costs',()=>{
 const deck=DeckEngine.autoBuild('DARK_ELF');
 assert.equal(deck.filter(id=>CardDatabase.isSpell(CardDatabase.get(id))).length,4);
 let g=createOpeningGame({decks:[deck,deck],serverSeed:77611});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;map.objects=[];
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const [a,b]=withCanonicalEngines(g,e=>[['darkelf_veilweaver','P',3,3],['imperial_archer','E',4,3]].map(([characterId,team,x,y])=>{
   const u=e.unitRuntime.create({id:characterId,characterId,team,x,y,map,cores:g.battlefield.cores});delete u._runtimeMap;g.units.push(u);return u;
 }));
 g.cards[0].zones.hand.push('darkelf_veil_card','darkelf_sever_card');g.cards[0].crystals=20;
 const cast=(cardId,x,y,extra={})=>resolveCanonicalPlayerCommand(g,{type:'PLAY_TARGET_CARD',cardId,x,y,...extra},0);
 const mp=a.mana,acted=a.acted;
 const before=structuredClone(g.cards[0]);assert.throws(()=>cast('darkelf_veil_card',b.x,b.y));assert.deepEqual(g.cards[0],before);
 EffectEngine.apply({source:a,target:b,effect:SEVER_MARK});
 for(const id of ['one','two'])EffectEngine.apply({source:b,target:b,effect:{type:'BUFF',classification:'POSITIVE',id}});
 assert.throws(()=>cast('darkelf_sever_card',b.x,b.y,{buffId:'gone'}));
 assert.throws(()=>cast('darkelf_sever_card',b.x,b.y));
 assert.deepEqual(g.cards[0],before);assert.equal(count(b),1);
 assert.ok(cast('darkelf_sever_card',b.x,b.y,{buffId:'two'}).accepted);
 assert.equal(count(b),0);assert.deepEqual(EffectEngine.positiveBuffChoices(b).map(e=>e.id),['one']);
 assert.ok(cast('darkelf_veil_card',a.x,a.y).accepted);
 assert.equal(g.cards[0].crystals,13);
 assert.ok(g.fieldState.smokeFields.some(f=>f.casterId===a.id&&f.cells.length===5&&f.expiresRound===g.round+1));
 assert.equal(a.mana,mp);assert.equal(a.acted,acted);
});

test('scout requires flank and actual HP loss, no inherited racial powers',()=>{
 const t=make('imperial_heavy_guard','E',3,3);
 hit(make('darkelf_wayfarer','P',3,2),t,'kahn_knife');
 assert.equal(count(t),0);
 t.facing='N';
 hit(make('darkelf_wayfarer','P',2,3),t,'kahn_knife');
 assert.equal(count(t),1);
 assert.ok(!t.effects.some(e=>e.id==='BLEEDING'||e.tags?.includes('CURSE')));
 assert.equal(S.get('darkelf_smoke').manaCost,18);
 assert.equal(S.get('darkelf_smoke').radius,1);
 assert.equal(S.get('darkelf_smoke').smokeField.duration,2);
});
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
test('canonical PvP consumes mana and action only for legal casts',()=>{
 const deck=DeckEngine.autoBuild('DARK_ELF');
 let g=createOpeningGame({decks:[deck,deck],serverSeed:987234});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;
 const positions=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area.filter(p=>globalThis.TERRAINS[TacticalEngine.tile(map,p.x,p.y)?.terrain]?.passable);
 const first=positions.find(p=>positions.some(q=>Math.abs(p.x-q.x)+Math.abs(p.y-q.y)===2));
 const last=positions.find(p=>Math.abs(p.x-first.x)+Math.abs(p.y-first.y)===2);
 const other=positions.find(p=>p!==first&&p!==last);
 const [caster,enemy,smoker]=withCanonicalEngines(g,e=>[
   ['darkelf_bondbreaker','P',first],['imperial_archer','E',last],['darkelf_veilweaver','P',other]
 ].map(([characterId,team,pos])=>{
    const u=e.unitRuntime.create({id:characterId,characterId,team,x:pos.x,y:pos.y,map,cores:g.battlefield.cores});
    delete u._runtimeMap;g.units.push(u);return u;
 }));
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const mana=caster.mana;
 const action={type:'CAST_EFFECT_SKILL',unitId:caster.id,targetId:enemy.id,skillId:'darkelf_unbind',buffId:'ward'};
 assert.throws(()=>resolveCanonicalPlayerCommand(g,action,0));
 assert.equal(caster.mana,mana);
 EffectEngine.apply({source:enemy,target:enemy,effect:{type:'BUFF',id:'ward',classification:'POSITIVE'}});
 assert.ok(resolveCanonicalPlayerCommand(g,action,0).accepted);
 assert.equal(caster.mana,mana-26);
 assert.equal(count(enemy),1);
 const mp=smoker.mana;
 assert.ok(tacticalDebugProjection(g,0).units.find(u=>u.id===smoker.id).areaFieldSkills.some(s=>s.id==='darkelf_smoke'));
 assert.ok(resolveCanonicalPlayerCommand(g,{type:'CAST_AREA_FIELD',unitId:smoker.id,skillId:'darkelf_smoke'},0).accepted);
 assert.ok(smoker.acted);
 assert.equal(smoker.mana,mp-18);
});
