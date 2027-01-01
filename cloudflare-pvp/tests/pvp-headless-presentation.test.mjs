import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';

const deck=Array(20).fill('imperial_swordsman_card');
function gameAtMap(seed=4451){
 let game=createOpeningGame({decks:[deck,deck],serverSeed:seed});
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 return game;
}
test('official BattlePresentationController creates BabylonRenderer snapshots without browser objects',()=>{
 assert.equal(typeof globalThis.window,'undefined');
 const game=gameAtMap();
 const s=projectCanonicalRendererSnapshot(game,0,34);
 assert.equal(s.revision,34);
 assert.equal(s.map.tiles.length,game.battlefield.map.tiles.length);
 assert.equal(s.cores.length,2);
 assert.equal(s.presentation.deploymentPoints.length,5);
 assert.equal(s.map.width,game.battlefield.map.width);
 assert.equal(s.presentation.enemyHandCount,5);
 assert.ok(s.map.tiles.every(t=>Number.isFinite(t.elevation)));
 assert.ok(s.presentation.environment.weather);
 assert.doesNotThrow(()=>structuredClone(s));
 assert.equal('zones' in s,false);
 assert.equal('randomState' in s,false);
 assert.equal('serverMapSeed' in s,false);
});
test('seat-specific official renderer snapshot shares authoritative map but not opponent private deck',()=>{
 const game=gameAtMap();
 const a=projectCanonicalRendererSnapshot(game,0,1),b=projectCanonicalRendererSnapshot(game,1,1);
 assert.deepEqual(a.map.tiles.map(t=>[t.x,t.y,t.terrain,t.elevation]),
   b.map.tiles.map(t=>[t.x,t.y,t.terrain,t.elevation]));
 assert.equal(JSON.stringify(a).includes('imperial_swordsman_card'),false);
 assert.equal(JSON.stringify(b).includes('imperial_swordsman_card'),false);
 assert.equal(a.presentation.enemyHandCount,5);
 assert.equal(b.presentation.enemyHandCount,5);
});
test('official viewer-specific presentation hides distant stealthed enemies from Babylon unit meshes',()=>{
 const game=gameAtMap();beginCanonicalPlayerCardPhase(game);
 const player=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...player},0);
 resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(game,{type:'END_TACTICAL_PHASE'},0);
 const enemy=game.battlefield.deploymentPoints.find(p=>p.owner==='ENEMY').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...enemy},1);
 const left=game.units.find(u=>u.team==='P'),right=game.units.find(u=>u.team==='E');
 assert.ok(left&&right,'both deployed soldiers exist');
 withCanonicalEngines(game,engine=>engine.effect.applyStealth(left,{detectionRange:1,source:left}));
 const own=projectCanonicalRendererSnapshot(game,0);
 const hostile=projectCanonicalRendererSnapshot(game,1);
 assert.ok(own.units.some(u=>u.id===left.id));
 assert.ok(hostile.units.some(u=>u.id===right.id));
 assert.equal(hostile.units.some(u=>u.id===left.id),false);
});

test('outpost turnover changes only its own light, never either home core footprint',()=>{
 const game=gameAtMap();
 const point=game.battlefield.deploymentPoints.find(p=>p.capturable!==false&&p.captureTiles.length>0);
 assert.ok(point);
 const snapshot=owner=>{
   point.owner=owner;
   const lights=projectCanonicalRendererSnapshot(game,0).presentation.environment.lightSources;
   return {
     cores:lights.filter(l=>l.source==='CORE_LIGHT').map(({transmission,...stable})=>stable),
     outpost:lights.find(l=>l.source==='CAPTURE_LIGHT'&&l.sourceId===point.id)
   };
 };
 const neutral=snapshot('NEUTRAL'),enemy=snapshot('ENEMY'),player=snapshot('PLAYER');
 assert.equal(neutral.cores.length,2);
 assert.equal(neutral.outpost,undefined);
 assert.deepEqual(enemy.cores,neutral.cores);
 assert.deepEqual(player.cores,neutral.cores);
 assert.deepEqual(player.outpost.cells,enemy.outpost.cells);
 assert.equal(player.outpost.radius,enemy.outpost.radius);
 assert.notDeepEqual(player.outpost.color,enemy.outpost.color);
});

test('card cast presentation redacts all enemy traps and unknown/private fields, including seat-one ownership',()=>{
 const game=gameAtMap(),tile=game.battlefield.map.tiles[0];
 const event={type:'CARD_EFFECT',cardId:'bear_trap_card',team:'E',sequence:1,x:tile.x,y:tile.y,targetId:'hidden-unit',secret:'secret-hand'};
 game.lastPresentation={revision:12,visibleBefore:[[],[]],events:[event]};
 const hidden=projectCanonicalRendererSnapshot(game,0,12).presentation.battleEvents;
 const own=projectCanonicalRendererSnapshot(game,1,12).presentation.battleEvents;
 assert.deepEqual(hidden,[]);
 assert.deepEqual(own,[{type:'CARD_EFFECT',cardId:'bear_trap_card',team:'E',sequence:1,x:tile.x,y:tile.y}]);
});

test('real synchronous PVP starfall publishes one actorless card-effect through canonical seat snapshot',()=>{
 const game=gameAtMap();beginCanonicalPlayerCardPhase(game);
 const point=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...point},0);
 game.cards[0].zones.hand.push('starfall_card');game.cards[0].crystals=10;
 const result=experimentalTacticalCore.reduce(game,{type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:point.x,y:point.y},{seat:0,revision:25});
 assert.equal(result.accepted,true);
 const snapshot=projectCanonicalRendererSnapshot(result.state,0,26);
 const receipts=snapshot.presentation.battleEvents.filter(e=>e.type==='CARD_EFFECT'&&e.cardId==='starfall_card');
 assert.equal(receipts.length,1);assert.equal(receipts[0].team,'P');
 assert.deepEqual([receipts[0].x,receipts[0].y],[point.x,point.y]);
 assert.equal(snapshot.presentation.battleEvents.some(e=>e.type==='METEOR_STRIKE'),false);
});

test('instant-card receipt stays own-only, never includes revived/stolen card or candidate coordinate',()=>{
 const game=gameAtMap(),event={type:'CARD_EFFECT',cardId:'steal_hand_card',team:'E',sequence:9,stolenId:'secret_hand',revivedId:'secret_graveyard'};
 game.lastPresentation={revision:31,visibleBefore:[[],[]],events:[event]};
 assert.deepEqual(projectCanonicalRendererSnapshot(game,0,31).presentation.battleEvents,[]);
 assert.deepEqual(projectCanonicalRendererSnapshot(game,1,31).presentation.battleEvents,
  [{type:'CARD_EFFECT',cardId:'steal_hand_card',team:'E',sequence:9}]);
});

test('Ganfan defense VFX never exposes hidden source identity or coordinates; break requires previously and currently visible target',()=>{
 const game=gameAtMap();beginCanonicalPlayerCardPhase(game);
 const point=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...point},0);
 const a=game.units.find(u=>u.team==='P');
 const point2=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area.find(p=>p.x!==point.x||p.y!==point.y);
 assert.ok(point2);
 game.cards[0].crystals=10;
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...point2},0);
 const b=game.units.find(u=>u.team==='P'&&u.id!==a.id);assert.ok(b);
 const P={type:'LIVIA_GANFAN_PARRY',sequence:1,unitId:a.id,x:a.x,y:a.y,sourceId:'hidden',targetX:999,targetY:999,secret:'no'};
 const B={type:'LIVIA_GANFAN_BREAK_STANCE',sequence:2,unitId:a.id,x:a.x,y:a.y,targetId:b.id,targetX:b.x,targetY:b.y,secret:'no'};
 game.lastPresentation={revision:40,visibleBefore:[[a.id,b.id],[]],events:[P,B,{...B,sequence:3,targetId:'hidden'},{...P,sequence:4,unitId:'hidden'}]};
 const got=projectCanonicalRendererSnapshot(game,0,40).presentation.battleEvents;
 assert.deepEqual(got,[{type:P.type,sequence:1,unitId:a.id,x:a.x,y:a.y,skillId:'ganfan'},
  {type:B.type,sequence:2,unitId:a.id,x:a.x,y:a.y,skillId:'ganfan',targetId:b.id}]);
 assert.deepEqual(projectCanonicalRendererSnapshot(game,1,40).presentation.battleEvents,[]);
 game.lastPresentation.visibleBefore[0]=[a.id];
 assert.deepEqual(projectCanonicalRendererSnapshot(game,0,40).presentation.battleEvents,[got[0]]);
});

test('cargo receipt requires both identified visible endpoints and excludes inventory',()=>{
 const game=gameAtMap();beginCanonicalPlayerCardPhase(game);
 const area=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 game.cards[0].crystals=10;
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...area[0]},0);
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...area[1]},0);
 const [a,b]=game.units.filter(u=>u.team==='P');
 const e={type:'ITEM_TRANSFER',sequence:1,unitId:a.id,team:'P',x:a.x,y:a.y,z:a.z,targetId:b.id,targetX:b.x,targetY:b.y,payloadId:'private',itemId:'private'};
 game.lastPresentation={revision:43,visibleBefore:[[a.id,b.id],[]],events:[e]};
 const got=projectCanonicalRendererSnapshot(game,0,43).presentation.battleEvents;
 assert.equal(got.length,1);assert.equal(got[0].targetId,b.id);assert.equal(got[0].itemId,undefined);assert.equal(got[0].payloadId,undefined);
 assert.deepEqual(projectCanonicalRendererSnapshot(game,1,43).presentation.battleEvents,[]);
 game.lastPresentation.visibleBefore[0]=[a.id];assert.deepEqual(projectCanonicalRendererSnapshot(game,0,43).presentation.battleEvents,[]);
});

test('fire-arrow blast keeps visible contact but redacts unseen shooter and hidden centers',()=>{
 const game=gameAtMap();beginCanonicalPlayerCardPhase(game);
 const point=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(game,{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',...point},0);
 const actor=game.units.find(u=>u.team==='P');assert.ok(actor);
 const hidden=withCanonicalEngines(game,()=>game.battlefield.map.tiles.find(t=>!TacticalEngine.teamCanSee(game.battlefield.map,game.units,'P',t,game.environmentState)));assert.ok(hidden);
 const event={type:'FIRE_BOW_EXPLOSION',sequence:50,x:point.x,y:point.y,radius:1,sourceId:actor.id,skillId:'bow_shot',volley:false,secret:'fog'};
 game.lastPresentation={revision:32,visibleBefore:[[actor.id],[]],events:[event,{...event,sequence:51,sourceId:'hidden-shooter',volley:true},{...event,sequence:52,x:hidden.x,y:hidden.y}]};
 const safe=projectCanonicalRendererSnapshot(game,0,32).presentation.battleEvents;
 assert.deepEqual(safe,[{type:event.type,sequence:50,x:point.x,y:point.y,radius:1,sourceId:actor.id,skillId:'bow_shot',volley:false},{type:event.type,sequence:51,x:point.x,y:point.y,radius:1}]);
});
