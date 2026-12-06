import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {isDeepVolcanicLava} from '../../js/map-database.js';

test('volcano release admits only an in-range empty deep-lava tile for a hostile drop',()=>{
 const deck=Array(20).fill('imperial_archer_card');
 const scenario={mode:'PVPVE',mapSize:'LARGE'};
 let game=createOpeningGame({decks:[deck,deck],serverSeed:4451,mapSize:'LARGE',scenario});
 for(let s=0;s<2;s++)game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:s}).state;
 const map=game.battlefield.map;
 const boss=game.units.find(u=>u.monsterId==='ancient_red_dragon');
 let actor,passenger;
 withCanonicalEngines(game,({unitRuntime})=>{
  actor=unitRuntime.create({id:'angel',team:'P',characterId:'angel_archer_hero',x:9,y:11,map});
  passenger=unitRuntime.create({id:'archer',team:'E',characterId:'imperial_archer',x:9,y:12,map});
  for(const u of [actor,passenger]){assert.ok(u);delete u._runtimeMap;game.units.push(u);}
 });
 beginCanonicalPlayerCardPhase(game);
 assert.ok(resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0).accepted);
 const getOptions=()=>tacticalDebugProjection(game,0).units.find(u=>u.id===actor.id).transportOptions||[];
 const options=getOptions().find(o=>o.skillId==='angel_lift_drop'&&o.targetId===passenger.id);
 assert.ok(options);
 const destination=options.landingTiles.find(t=>isDeepVolcanicLava(TacticalEngine.tile(map,t.x,t.y)));
 assert.ok(destination,'the existing volcano generated a legal empty lava target');
 const key=t=>t.x+','+t.y;
 const lavaKeys=new Set(options.landingTiles.map(key));
 assert.ok(TacticalEngine.occupiedCells(boss).every(cell=>!lavaKeys.has(key(cell))),'cannot release on any boss body cell');
 assert.equal(TacticalEngine.canOccupyFootprint(map,game.units,passenger,destination.x,destination.y,{ignoreElevation:true}),false,
   'walking or ordinary placement is still forbidden');
 const action={type:'CAST_TRANSPORT',unitId:actor.id,skillId:'angel_lift_drop',targetId:passenger.id,x:destination.x,y:destination.y};
 passenger.team='P';
 const ally=getOptions().find(o=>o.skillId==='angel_carry_ally'&&o.targetId===passenger.id);
 assert.ok(ally?.landingTiles.length);
 assert.ok(ally.landingTiles.every(t=>key(t)!==key(destination)));
 passenger.team='E';
 const hp=passenger.hp;
 const outcome=resolveCanonicalPlayerCommand(game,action,0);
 assert.equal(outcome.accepted,true);
 assert.equal(passenger.x,destination.x);
 assert.equal(passenger.y,destination.y);
 assert.ok(hp-passenger.hp>FallEngine.fallDamage(3),'the existing lava hazard also damages the dropped unit');
 assert.ok(game.events.some(e=>e.text.includes('空運摔落至')));
 assert.ok(game.events.some(e=>e.text.includes('熔岩傷害')));
 assert.equal(VerticalMobilityEngine.isAirborne(actor),true);
 assert.notDeepEqual({x:actor.x,y:actor.y},destination);
});
