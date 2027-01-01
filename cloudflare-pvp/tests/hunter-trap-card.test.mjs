import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine as T} from '../../js/tactical-engine.js';
import {CardDatabase} from '../../js/card-database.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {StageDatabase} from '../../js/stage-database.js';
import {isCanonicalSynchronousTargetCard} from '../src/pvp-headless-targeted-cards.mjs';

const C=()=>CardDatabase.get('bear_trap_card');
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
const trap=(g,t)=>E().effectAt(g.environmentState,t.x,t.y).find(x=>x.type==='TRAP');
const world=(g,seat=0)=>({map:g.battlefield.map,units:g.units,stage:StageDatabase.get(g.stageId),cores:g.battlefield.cores,environmentState:g.environmentState,cardState:g.cards[seat]});
test('card is recognized and authoritative cast uses stored terrain effect, not new renderer state',()=>{
 const {g,center}=fixture();
 assert.ok(isCanonicalSynchronousTargetCard(C()));
 assert.equal(cardCtrl().canResolveInWorld(world(g),C(),{team:'P'}),true);
 const r=cast(g,center);assert.equal(r.accepted,true);
 assert.equal(g.cards[0].crystals,8);assert.ok(g.cards[0].zones.discard.includes(C().id));
 assert.deepEqual([trap(g,center).damage,trap(g,center).duration,trap(g,center).sourceTeam,trap(g,center).contactProfile],[25,4,'P','SURFACE']);
 assert.doesNotThrow(()=>structuredClone(g));
});
test('watering, wall, blocked object, occupied footprint, duplicate and out-of-board cannot consume card',()=>{
 for(const type of ['occupied','water','wall','object','duplicate','outside']){
   const {g,m,p,center}=fixture();let target=center;
   if(type==='occupied')target=T.tile(m,p.x,p.y);
   if(type==='water')Object.assign(center,{terrain:'WATER',waterDepth:1,waterSurfaceZ:1});
   if(type==='wall')center.terrain='WALL';
   if(type==='object')m.objects.push({id:'stone',type:'ROCK',x:center.x,y:center.y,blocksMovement:true});
   if(type==='duplicate')E().createTrap(g.environmentState,center.x,center.y,{sourceTeam:'P'});
   if(type==='outside')target={x:9999,y:9999};
   const before=structuredClone(g.cards[0]);
   assert.throws(()=>cast(g,target),{code:'OFFICIAL_TARGET_CARD_REJECTED'},type);
   assert.deepEqual(g.cards[0],before,type);
 }
});
test('seat 1 issues trap with its own team and only that hand pays',()=>{
 const {g,center}=fixture();
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 cardSupply(g,1);const before=g.cards[0].crystals;
 assert.equal(cast(g,center,1).accepted,true);
 assert.equal(trap(g,center).sourceTeam,'E');
 assert.equal(g.cards[0].crystals,before);assert.equal(g.cards[1].crystals,8);
});
test('actual MOVE_UNIT authority lets friendly traverse and enemy hit once',()=>{
 const {g,p,e,center}=fixture();cast(g,center);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const initial=p.hp;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:p.id,x:3,y:3},0).accepted,true);
 assert.equal(p.hp,initial);assert.ok(trap(g,center));
 // Move the already moved friendly off the cell in the test fixture only;
 // the next seat tests the real normal command, not an invented trap trigger.
 Object.assign(p,{x:2,y:3});
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},1);
 const hp=e.hp;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:e.id,x:3,y:3},1).accepted,true);
 assert.equal(e.hp,hp-25);assert.equal(trap(g,center),undefined);
});
test('actual airborne MOVE_UNIT skips surface contact; existing trap persists',()=>{
 const {g,e,center}=fixture();g.units.splice(g.units.indexOf(e),1);
 const angel=attach(g,'air','angel_archer_hero',4,3,'E');
 cast(g,center);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},1);
 const hp=angel.hp;
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:angel.id,x:3,y:3},1).accepted,true);
 assert.equal(angel.hp,hp);assert.ok(trap(g,center));
});
test('existing terrain lifetime ticks exactly four times; no hidden or new parallel duration authority',()=>{
 const {g,center}=fixture();cast(g,center);
 for(let expected=3;expected>0;expected--){E().tick(g.environmentState);assert.equal(trap(g,center).duration,expected);}
 E().tick(g.environmentState);assert.equal(trap(g,center),undefined);
});
test('AI picks only tiles bordering recognized enemies and uses shared exact once payment',()=>{
 const {g,e}=fixture();const w=world(g);
 assert.deepEqual(cardCtrl().trapCandidateTiles(w,C(),'P',[]),[]);
 const candidates=cardCtrl().trapCandidateTiles(w,C(),'P',[e]);assert.ok(candidates.length);
 assert.ok(candidates.every(t=>Math.abs(t.x-e.x)+Math.abs(t.y-e.y)===1));
 const chosen=candidates[0];
 assert.equal(cardCtrl().applyTrapCard({world:{...w,trapTile:chosen},card:C(),team:'P'}),true);
 assert.equal(g.cards[0].crystals,8);
 assert.equal(cardCtrl().applyTrapCard({world:{...w,trapTile:chosen},card:C(),team:'P'}),false);
 assert.equal(g.cards[0].crystals,8);
});

test('single-player CardPhaseController selects and resolves the same trap rules without a server adapter',()=>{
 const {g,center}=fixture();let pending=null;
 const w={...world(g),phase:'CARD',round:1};
 const ctrl=cardCtrl().create({TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{CARD:'CARD',PLAYER:'TACTICAL'},state:()=>w,
   getPendingCard:()=>pending,setPendingCard:value=>{pending=value;},pushLog:()=>{},render:()=>{},emitState:()=>{},checkMatchEnd:()=>false,deferPhaseCompletion:true});
 assert.equal(ctrl.select(C().id),true);assert.equal(pending,C());
 assert.equal(ctrl.resolveAt(C(),center),true);assert.equal(pending,null);
 assert.equal(g.cards[0].crystals,8);assert.equal(trap(g,center).sourceTeam,'P');
});

import fs from 'node:fs';
import vm from 'node:vm';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
test('actual autonomous single-player card controller uses a useful legal trap and spends exactly 2 crystals',async()=>{
 const {g}=fixture();const cp=CardPhaseEngine.create({deck:[]});cp.zones.hand=[C().id];cp.mulliganDone=true;cp.mulliganAvailable=false;
 const w={...world(g,1),phase:'PLAYER',round:2,enemyCardState:cp,stage:{ruleset:'VERSUS'},matchResult:null};
 const seq=new Map();let n=0;const logs=[];const views=[];const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}};
 const source=fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8');
 vm.runInNewContext(source,{window:browser,globalThis:{CardPhaseController:cardCtrl(),CardTacticsDiagnostics:{isEnabled:()=>false}},TacticalEngine:T,CardPhaseEngine,CardDatabase,DeploymentEngine:globalThis.DeploymentEngine,EnvironmentEngine:E(),performance:{now:()=>0},setTimeout:f=>{seq.set(++n,f);return n;},clearTimeout:id=>seq.delete(id)});
 const ctx={TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{ENEMY:'ENEMY'},state:()=>w,setPhase:p=>w.phase=p,
   clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:v=>views.push(v),render:()=>{},emitState:()=>{},geminiEnabled:()=>false,coreForOwner:()=>null,skillList:()=>[],pendingEnemyAttack:()=>null};
 const controller=browser.TacticalEnemyController.create(ctx);controller.runPhase();
 for(let i=0;i<15&&seq.size&&!cp.zones.discard.includes(C().id);i++){const [id,f]=seq.entries().next().value;seq.delete(id);f();await Promise.resolve();}
 assert.ok(cp.zones.discard.includes(C().id),logs.join('\n'));assert.equal(cp.crystals,2);assert.equal(views.filter(v=>v.kind==='SPELL').length,1);
 assert.equal([...g.environmentState.effects.values()].flat().filter(e=>e.type==='TRAP'&&e.sourceTeam==='E').length,1);
 controller.reset();
});
test('surface trap contacts the non-anchor edge of a grounded 2x2 footprint on an authoritative move',()=>{
 const {g,m,e}=fixture();g.units.splice(g.units.indexOf(e),1);
 const giant=attach(g,'giant','lava_stone_giant',4,3,'E');
 const cell=T.tile(m,3,4);
 assert.equal(T.occupiesCell(giant,cell.x,cell.y),false);
 assert.equal(cast(g,cell).accepted,true);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},1);
 const hp=giant.hp;
 assert.ok(trap(g,cell));
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:giant.id,x:3,y:3},1).accepted,true);
 assert.equal(T.occupiesCell(giant,cell.x,cell.y),true);
 assert.equal(trap(g,cell),undefined);
 assert.equal(giant.hp,hp-25);
});

