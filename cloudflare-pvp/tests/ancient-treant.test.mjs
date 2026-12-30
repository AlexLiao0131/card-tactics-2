import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {createEffectEngine} from '../../js/effect-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {MonsterDatabase,EncounterEngine} from '../../js/monster-database.js';
import {NeutralActorEngine} from '../../js/neutral-actor-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {EnvironmentObjectEngine} from '../../js/environment-object-engine.js';
import {EncounterRewardEngine} from '../../js/encounter-reward-engine.js';
import {BattleEngine} from '../../js/battle-engine.js';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
const flat=()=>({id:'tree-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null}))});
const add=(map,id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map});
const tree=(m)=>{const u=add(m,'tree','N','ancient_treant',2,2);Object.assign(u,{monsterId:'ancient_treant',encounterTerritory:{x:2,y:2,radius:5},facing:'E'});return u};
const patch=(m,attr)=>{for(const t of m.tiles)if(t.x>=2&&t.x<=3&&t.y>=2&&t.y<=3)Object.assign(t,attr);return m};
const spawn=m=>EncounterEngine.spawnInitial(EncounterEngine.create(),{map:m,units:[]}).filter(u=>u.monsterId==='ancient_treant');
test('encounter is a real noncollectible 2x2 summit or forest creature',()=>{
 assert.equal(LoadoutDatabase.validate(),true);assert.equal(MonsterDatabase.get('ancient_treant').footprint.width,2);
 assert.equal(spawn(flat()).length,0);assert.equal(spawn(patch(flat(),{elevation:3})).length,1);
 const f=spawn(patch(flat(),{terrain:'FOREST',dryTerrain:'FOREST'}));assert.equal(f.length,1);assert.equal(TacticalEngine.occupiedCells(f[0]).length,4);
 assert.equal(CardDatabase.canPersist(CardDatabase.get('ancient_tree_heart_card')),false);
});
test('fire/lightning weakness and dry vs wet ignition use common damage/status system',()=>{
 const m=flat(),t=tree(m),e=createEffectEngine({random:()=>.2}),hp=t.hp;
 const d=e.applyDamage(t,10,{damageType:'THUNDER',map:m});assert.equal(d.hpLoss,15);assert.equal(t.hp,hp-15);assert.ok(t.effects.some(x=>x.id==='BURN'));
 const m2=patch(flat(),{waterDepth:1}),w=tree(m2);assert.equal(e.applyDamage(w,10,{damageType:'THUNDER',map:m2}).hpLoss,15);assert.ok(!w.effects.some(x=>x.id==='BURN'));
 const f=tree(flat());assert.equal(e.applyDamage(f,10,{damageType:'FIRE'}).hpLoss,15);assert.ok(f.effects.some(x=>x.id==='BURN'));
 const a=add(m,'mage','P','imperial_mage',4,2),s=SkillDatabase.get('magic_bolt');
 for(const el of ['FIRE','THUNDER','NATURE'])assert.equal(BattleEngine.calculate(a.character,t.character,{...s,element:el},{forceHit:true,disableCrit:true}).passiveDamageTakenMultiplier,el==='NATURE'?.5:1.5);
});
test('neutral picks up actual stone, spends it on real engagement, cannot throw another',()=>{
 const m=flat(),t=tree(m),e=add(m,'enemy','P','imperial_swordsman',5,2),units=[t,e];const s=SkillDatabase.get('treant_boulder_throw');
 assert.equal(UnitRuntimeEngine.canUseSkill(t,s),false);
 const rock=EnvironmentObjectEngine.spawn(m,{id:'real_rock',type:'BOULDER',x:4,y:2});
 const got=NeutralActorEngine.tryPickup({map:m,units,unit:t});assert.ok(got,'pickup');assert.equal(got.id,rock.id);assert.equal(rock.carriedBy,t.id);assert.equal(rock.blocksMovement,false);assert.ok(UnitRuntimeEngine.canUseSkill(t,s));
 const choice=NeutralActorEngine.chooseAttack({map:m,units,unit:t,runtime:UnitRuntimeEngine,random:()=>.1});assert.equal(choice?.skill.id,s.id);
 globalThis.UnitAnimationEngine.clear();
 createBattleResolution({random:()=>.1}).resolve({map:m,units,initiator:t,target:e,skill:s},{canUseSkill:UnitRuntimeEngine.canUseSkill,consumeSkill:UnitRuntimeEngine.consumeSkill,onDefeated:u=>u.alive=false});
 const receipts=globalThis.UnitAnimationEngine.drain(),action=receipts.find(x=>x.type==='UNIT_ANIMATION'&&x.skillId===s.id&&x.unitId===t.id),flight=receipts.filter(x=>x.type==='OBJECT_THROW');
 assert.deepEqual(action.presentationObject,{id:rock.id,type:'BOULDER',impact:'THROW'});
 assert.equal(action.presentationContactProgress,.9);assert.equal(flight.length,1);assert.equal(flight[0].objectId,rock.id);assert.equal(flight[0].actionSequence,action.sequence);assert.equal(flight[0].skillId,s.id);

 assert.equal(rock.destroyed,true);assert.equal(rock.carriedBy,undefined);assert.equal(m.objects.filter(o=>o.id===rock.id).length,1);assert.equal(UnitRuntimeEngine.canUseSkill(t,s),false);
});
test('kill reward heals only winning team once, grants 0-cost real global combat buff',()=>{
 const m=flat(),t=tree(m),a=add(m,'a','P','imperial_swordsman',5,2),b=add(m,'b','E','imperial_swordsman',5,3),units=[a,b,t];const p=CardPhaseEngine.create(),q=CardPhaseEngine.create();p.active=true;
 a.hp=Math.floor(a.character.combat.hp/2);b.hp=Math.floor(b.character.combat.hp/2);const old=a.hp,other=b.hp,atk=a.character.combat.atk;
 t.hp=0;t.alive=false;const opt={playerCardState:()=>p,enemyCardState:()=>q,units};
 EncounterRewardEngine.resolveDefeat(t,a,'ATTACK',opt);assert.ok(a.hp>old);assert.equal(b.hp,other);assert.equal(p.zones.hand.filter(id=>id==='ancient_tree_heart_card').length,1);assert.equal(q.zones.hand.length,0);
 EncounterRewardEngine.resolveDefeat(t,a,'ATTACK',opt);assert.equal(p.zones.hand.filter(id=>id==='ancient_tree_heart_card').length,1);
 assert.ok(CardPhaseController.applyTeamBuff({card:CardDatabase.get('ancient_tree_heart_card'),cardState:p,units,team:'P'}));assert.equal(a.character.combat.atk,Math.round(atk*1.2));assert.equal(b.effects.some(x=>x.id==='ANCIENT_TREE_BLESSING'),false);assert.equal(p.zones.hand.length,0);
});
test('Worker accepts and spends actual encounter reward card',()=>{
 const deck=Array(20).fill('imperial_swordsman_card');let g=createOpeningGame({decks:[deck,deck],serverSeed:123});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;beginCanonicalPlayerCardPhase(g);
 const m=g.battlefield.map;g.units.length=0;
 withCanonicalEngines(g,e=>{const u=e.unitRuntime.create({id:'ally',team:'P',characterId:'imperial_swordsman',x:3,y:3,map:m});delete u._runtimeMap;g.units.push(u);});
 EncounterRewardEngine.grantCardToState(g.cards[0],'ancient_tree_heart_card',1);const old=g.units[0].character.combat.atk,c=g.cards[0].crystals;
 const result=resolveCanonicalPlayerCommand(g,{type:'PLAY_INSTANT_CARD',cardId:'ancient_tree_heart_card'},0);assert.equal(result.accepted,true);assert.equal(g.cards[0].crystals,c);assert.equal(g.units[0].character.combat.atk,Math.round(old*1.2));assert.ok(!g.cards[0].zones.hand.includes('ancient_tree_heart_card'));
});

test('Druid natural dominion preserves state, grants only card once, survives shapeshift/death',()=>{
 const m=flat(),t=tree(m),a=add(m,'druid','P','avreshi',6,6),b=add(m,'rival','E','avreshi',7,7),ally=add(m,'ally','P','imperial_swordsman',0,0);
 const p=CardPhaseEngine.create(),q=CardPhaseEngine.create();const opt={playerCardState:()=>p,enemyCardState:()=>q,units:[a,b,t,ally]};
 for(const form of ['HUMAN','CHEETAH','SEAL','RAVEN']){if(UnitRuntimeEngine.currentForm(a)!==form)assert.ok(UnitRuntimeEngine.shiftForm(a,form));assert.ok(a.character.passives.includes('AVRESHI_NATURE_DOMINION'));}
 const rock=EnvironmentObjectEngine.spawn(m,{id:'preserved_rock',type:'BOULDER',x:4,y:2});EnvironmentObjectEngine.carryObject(m,rock,t.id);
 t.hp-=23;ally.hp-=20;a.mana=Math.max(0,a.mana-10);t.effects.push({id:'BURN',type:'DAMAGE_OVER_TIME',remaining:2,amount:12});const hp=t.hp,allyHp=ally.hp,mp=a.mana,effects=structuredClone(t.effects);
 const result=EncounterRewardEngine.resolveDominion(a,opt.units,opt);assert.equal(result.length,1);assert.equal(t.team,'P');assert.equal(t.hp,hp);assert.equal(ally.hp,allyHp);assert.equal(a.mana,mp);assert.deepEqual(t.effects,effects);assert.equal(rock.carriedBy,t.id);assert.equal(t.encounterTerritory,undefined);assert.equal(t.encounterAI,'CONTROLLED');assert.ok(p.zones.hand.includes('ancient_tree_heart_card'));assert.equal(NeutralActorEngine.isAutonomousNeutral(t),false);
 assert.equal(EncounterRewardEngine.resolveDominion(b,opt.units,opt).length,0);assert.equal(EncounterRewardEngine.resolveDominion(a,opt.units,opt).length,0);assert.equal(p.zones.hand.filter(id=>id==='ancient_tree_heart_card').length,1);assert.equal(q.zones.hand.length,0);
 a.alive=false;assert.equal(t.team,'P');t.alive=false;assert.deepEqual(EncounterRewardEngine.resolveDefeat(t,b,'ATTACK',opt),[]);
});

for(const seat of [0,1])test(`Worker actual Druid deployment recruits treant to seat ${seat}, controlled pickup uses official command`,()=>{
 const deck=['avreshi_card',...Array(19).fill('imperial_swordsman_card')];let g=createOpeningGame({decks:[deck,deck],serverSeed:123});for(const s of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:s}).state;beginCanonicalPlayerCardPhase(g);
 const m=g.battlefield.map;g.units.length=0;
 // Controlled flat test location; keep the real map, deployment and command authority.
 for(const t of m.tiles)if(t.x>=5&&t.x<=7&&t.y>=4&&t.y<=5){Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});}
 m.objects=m.objects.filter(o=>!(o.x>=5&&o.x<=7&&o.y>=4&&o.y<=5));
 let t;withCanonicalEngines(g,e=>{t=e.unitRuntime.create({id:'captured_tree',team:'N',characterId:'ancient_treant',x:5,y:4,map:m});delete t._runtimeMap;Object.assign(t,{monsterId:'ancient_treant',encounterAI:'TERRITORY',encounterTerritory:{x:5,y:4,radius:5},moved:false,acted:false,waited:false});g.units.push(t)});
 g.activeSeat=seat;g.phase=seat===0?'PLAYER_CARD_PHASE':'ENEMY_CARD_PHASE';g.cards[seat].active=true;g.cards[seat].crystals=6;if(!g.cards[seat].zones.hand.includes('avreshi_card'))g.cards[seat].zones.hand.push('avreshi_card');
 const p=g.battlefield.deploymentPoints.find(p=>p.owner===(seat===0?'PLAYER':'ENEMY')).area.find(p=>DeploymentEngine.canDeploy({stage:{deploymentPoints:g.battlefield.deploymentPoints},map:m,units:g.units,owner:seat===0?'PLAYER':'ENEMY',x:p.x,y:p.y}));assert.ok(p);
 const result=resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:'avreshi_card',x:p.x,y:p.y},seat);assert.ok(result.accepted);assert.equal(t.team,seat===0?'P':'E');assert.equal(g.cards[seat].zones.hand.filter(id=>id==='ancient_tree_heart_card').length,1);assert.equal(g.cards[1-seat].zones.hand.includes('ancient_tree_heart_card'),false);assert.equal(t._encounterRewardResolved,true);
 g.phase=seat===0?'PLAYER_TACTICAL_PHASE':'ENEMY_TACTICAL_PHASE';
 const rock=EnvironmentObjectEngine.spawn(m,{id:'recruit_rock',type:'BOULDER',x:7,y:4});
 const pickup=resolveCanonicalPlayerCommand(g,{type:'CAST_SELF_UTILITY',unitId:t.id,skillId:'treant_pickup',variantId:null},seat);assert.ok(pickup.accepted);assert.equal(rock.carriedBy,t.id);assert.deepEqual([t.moved,t.acted,t.waited],[true,true,true]);assert.equal(rock.blocksMovement,false);
 const own=projectCanonicalRendererSnapshot(g,seat);assert.equal(own.units.find(u=>u.id===t.id)?.heldObjectType,'BOULDER');
 const rival=projectCanonicalRendererSnapshot(g,1-seat);if(rival.units.some(u=>u.id===t.id))assert.equal(rival.units.find(u=>u.id===t.id).heldObjectType,'BOULDER');else assert.ok(!rival.map.objects.some(o=>o.carriedBy===t.id));
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'CAST_SELF_UTILITY',unitId:t.id,skillId:'treant_pickup',variantId:null},seat),{code:'SELF_UTILITY_ACTOR_UNAVAILABLE'});assert.doesNotThrow(()=>structuredClone(g));
});

test('offline player deployment triggers the same natural dominion',()=>{
 const m=flat(),t=tree(m),card=CardDatabase.get('avreshi_card'),cards=CardPhaseEngine.create({startingCrystals:6});CardPhaseEngine.begin(cards);cards.zones.hand=[card.id];CardPhaseEngine.keepOpeningHand(cards);
 const world={map:m,units:[t],stage:{deploymentPoints:[{owner:'PLAYER',area:[{x:0,y:0}]}]},round:1,phase:'CARD',cardState:cards};let pending=card;
 const controller=CardPhaseController.create({TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{CARD:'CARD'},state:()=>world,getPendingCard:()=>pending,setPendingCard:v=>{pending=v},nextUnitId:()=> 'player_druid',pushLog:()=>{},applyEnvironmentHazardToUnit:()=>{},checkMatchEnd:()=>false,render:()=>{},emitState:()=>{}});
 assert.ok(controller.deployAt({x:0,y:0}));assert.equal(t.team,'P');assert.equal(t.controlledBy,'player_druid');assert.ok(cards.zones.hand.includes('ancient_tree_heart_card'));
});

test('ordinary enemy card phase deploys druid and recruits with its own hand',async()=>{
 const fs=await import('node:fs'),vm=await import('node:vm');const m=flat(),t=tree(m),cards=CardPhaseEngine.create({startingCrystals:6});cards.zones.hand=['avreshi_card'];cards.mulliganAvailable=false;cards.mulliganDone=true;
 const world={map:m,units:[t],round:1,phase:'P',stage:{ruleset:'VERSUS',deploymentPoints:[{owner:'ENEMY',area:[{x:7,y:7}]}]},enemyCardState:cards,environmentState:null};
 let serial=0;const timers=new Map(),logs=[];const browser={EncounterEngine};const context={window:browser,globalThis:{EncounterRewardEngine,UnitRuntimeEngine,LoadoutDatabase,DeckEngine,SkillDatabase,CardPhaseController},TacticalEngine,DeploymentEngine,CardPhaseEngine,CardDatabase,performance:{now:()=>0},setTimeout:fn=>{timers.set(++serial,fn);return serial},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8'),context);
 const controller=browser.TacticalEnemyController.create({TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{ENEMY:'E'},state:()=>world,setPhase:v=>world.phase=v,clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:m=>logs.push(m),setEnemyView:()=>{},render:()=>{},emitState:()=>{},geminiEnabled:()=>false,coreForOwner:()=>null,skillList:u=>SkillDatabase.list(u.character.skills),aiExecuteSkill:()=>false,createEnemyCardUnit:(card,tile)=>UnitRuntimeEngine.createFromCard({id:'enemy_druid',team:'E',card,x:tile.x,y:tile.y,map:m}),applyEnvironmentHazardToUnit:()=>{},pendingEnemyAttack:()=>null});controller.runPhase();
 for(let i=0;i<20&&t.team==='N';i++){const row=timers.entries().next();if(row.done)break;const [id,fn]=row.value;timers.delete(id);fn();for(let j=0;j<5;j++)await Promise.resolve();}
 assert.equal(t.team,'E',logs.join('\n'));assert.equal(t.controlledBy,'enemy_druid');assert.ok(cards.zones.hand.includes('ancient_tree_heart_card'));controller.reset();
});

test('team blessing cannot consume the reward without a living friendly unit',()=>{
 const state=CardPhaseEngine.create();state.active=true;state.zones.hand=['ancient_tree_heart_card'];
 const card=CardDatabase.get('ancient_tree_heart_card');
 const units=[{alive:true,team:'E'},{alive:false,team:'P'}];
 const before=structuredClone(state);
 assert.equal(CardPhaseController.canResolveInWorld({cardState:state,units},card,{team:'P'}),false);
 assert.equal(CardPhaseController.applyTeamBuff({card,cardState:state,units,team:'P'}),false);
 assert.deepEqual(state,before);
});
