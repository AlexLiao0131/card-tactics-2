import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {StageDatabase} from '../../js/stage-database.js';
import '../../js/battle-environment-controller.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
const deck=Array(20).fill('sea_tide_mage_card');
import {EnvironmentEngine} from '../../js/environment-engine.js';
function setup(){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(id,team,x,y,characterId='sea_tide_mage',facing='E')=>{
  const u=UnitRuntimeEngine.create({id,team,characterId,x,y,map});
  Object.assign(u,{z:0,facing,acted:false,waited:false,moved:false});g.units.push(u);return u;
 };
 return {g,map,make};
}
import {pvpAuthoritativeMatchCore as core} from '../src/pvp-authoritative-match-core.mjs';
import {PvpBattleRenderBridge} from '../../js/pvp-battle-render-bridge.js';
import {PvpTacticalUI} from '../../js/pvp-tactical-ui.js';
import {BATTLE_AUTHORITY_SCHEMA} from '../src/battle-authority.mjs';
import fs from 'node:fs/promises';
const url=new URL(`../src/.wave-worker-regression-${process.pid}.mjs`,import.meta.url);
const source=await fs.readFile(new URL('../src/worker.mjs',import.meta.url),'utf8');
await fs.writeFile(url,source.replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}"));
let PvpRoom;
try{({PvpRoom}=await import(url.href))}finally{await fs.unlink(url)}
globalThis.WebSocket={OPEN:1};
function frame(state,seat,revision){
 let packet;
 const room=Object.assign(Object.create(PvpRoom.prototype),{tacticalTestEnabled:()=>true,renderBaselines:new WeakMap(),sendSocketFrame:(_,p)=>{packet=JSON.parse(JSON.stringify(p));return true}});
 room.sendMatchRender({readyState:1},{schema:BATTLE_AUTHORITY_SCHEMA,state,revision},seat,'WAVE1234');
 assert.equal(packet.type,'PVP_RENDER_SNAPSHOT');
 return packet;
}
test('Worker typhoon wave respects public water, dynamic LOS, reconnect and duplicate revisions',async()=>{
 const {g,map,make}=setup();
 for(const t of map.tiles)if(t.x>=2&&t.x<=map.width-3&&t.y>=2&&t.y<=map.height-3)Object.assign(t,{terrain:'WATER',waterDepth:1,waterSurfaceZ:1,elevation:0});else t.elevation=2;
 make('one','P',1,4);make('two','E',map.width-2,4);
 let revision=5;
 function act(type,extra={}){core.reduce(g,{type,...extra},{seat:g.activeSeat,revision:revision++})}
 act('END_TACTICAL_PHASE');
 g.cards[1].zones.hand.push('typhoon_card');g.cards[1].crystals=10;
 act('PLAY_INSTANT_CARD',{cardId:'typhoon_card'});
 if(g.phase==='ENEMY_CARD_PHASE')act('END_CARD_PHASE');act('END_TACTICAL_PHASE');
 const waves=g.lastPresentation.events.filter(e=>e.type==='ROGUE_WAVE');

 assert.equal(waves.length,1);
 const wave=waves[0],stage=StageDatabase.get(g.stageId);
 assert.equal(wave.cells.length,5);
 assert.equal(wave.waveHeight,.82);assert.equal(wave.durationMs,2600);
 assert.equal(TacticalEngine.battlefieldIntelMode({map,stage}),'FULL_VISIBILITY');
 const project=seat=>frame(g,seat,revision).snapshot.presentation.battleEvents.filter(e=>e.type==='ROGUE_WAVE');
 const safe={type:'ROGUE_WAVE',sequence:wave.sequence,source:'TYPHOON',fullMap:false,dx:1,dy:1,cells:wave.cells};
 for(const seat of [0,1])assert.deepEqual(project(seat),[{...safe,waveHeight:wave.waveHeight,durationMs:wave.durationMs}]);
 const original=g.lastPresentation.events;
 function modified(patch){g.lastPresentation.events=[{...wave,...patch}];return project(0)}
 for(const bad of [{dx:2},{dy:0,dx:0},{sequence:-1},{sequence:0},{sequence:1.5},{sequence:Infinity},{sequence:NaN},{source:'TYPHOON'},{source:'TSUNAMI'},{fullMap:true},{derivedFromWind:false},{cells:[]},{cells:null}])assert.deepEqual(modified(bad),[]);
 for(const bad of [{durationMs:2601},{durationMs:1199},{durationMs:Infinity},{waveHeight:NaN},{waveHeight:.83},{waveHeight:.37}])assert.deepEqual(modified(bad),[safe]);
 assert.deepEqual(modified({cells:[...wave.cells,{...wave.cells[0],unitId:'secret'},null,{x:-1,y:7},{x:1.5,y:0}]}),[safe]);
 assert.deepEqual(modified({cells:[null,{x:map.width,y:0},{x:0,y:map.height},{x:NaN,y:0}]}),[]);
 const tsunami=modified({source:'TSUNAMI',fullMap:true,dx:1,dy:0});
 assert.deepEqual(tsunami,[{type:'ROGUE_WAVE',sequence:wave.sequence,source:'TSUNAMI',fullMap:true,dx:1,dy:0,waveHeight:wave.waveHeight,durationMs:wave.durationMs,cells:map.tiles.map(({x,y})=>({x,y}))}]);
 g.lastPresentation.events=original;
 const fog=structuredClone(g);
 EnvironmentEngine.setWeather(fog.environmentState,'FOG',fog.battlefield.map,{applyPulse:false});
 assert.ok(TacticalEngine.environmentSightLimited(fog.environmentState));
 const fogFrame=frame(fog,0,revision).snapshot;
 assert.ok(fogFrame.map.tiles.some(t=>!t.atmosphericVisible));
 for(const e of fogFrame.presentation.battleEvents.filter(e=>e.type==='ROGUE_WAVE')){
  assert.ok(!('durationMs' in e)&&!('waveHeight' in e));
  for(const p of e.cells)assert.ok(fogFrame.map.tiles.some(t=>t.x===p.x&&t.y===p.y&&t.atmosphericVisible));
 }
 map.dungeon={...map.dungeon,intelMode:'DYNAMIC_INTEL'};
 assert.equal(TacticalEngine.battlefieldIntelMode({map,stage}),'DYNAMIC_INTEL');
 for(const seat of [0,1]){
 const packet=frame(g,seat,revision),snapshot=packet.snapshot;
 const delivered=snapshot.presentation.battleEvents.filter(e=>e.type==='ROGUE_WAVE');

 assert.equal(delivered.length,seat===0?1:0);
 if(!seat)assert.deepEqual(delivered[0],{type:'ROGUE_WAVE',sequence:waves[0].sequence,source:'TYPHOON',fullMap:false,dx:1,dy:1,cells:waves[0].cells});
 const calls=[];
 const bridge=new PvpBattleRenderBridge({canvas:{parentElement:{classList:{contains:()=>true}}},seat,createRenderer:()=>({sync:(_,events)=>calls.push(events.filter(e=>e.type==='ROGUE_WAVE'))})});
 const ui=Object.assign(Object.create(PvpTacticalUI.prototype),{seat,bridge,renderToken:0,match:{revision},ensureBabylon:async()=>{},refreshNativePresentation(){},publishSelection(){}});

 snapshot.presentation.battleEvents.push(...delivered);
 assert.equal(await ui.receiveRender(packet),true);
 assert.deepEqual(calls,[delivered]);
 assert.equal(await ui.receiveRender(packet),false);
 const next=frame(g,seat,revision+1).snapshot;
 assert.equal(await ui.receiveRender({...packet,revision:revision+1,snapshot:next}),true);
 assert.deepEqual(calls,[delivered,[]]);
 const reconnect=[];
 const fresh=new PvpBattleRenderBridge({canvas:bridge.canvas,seat,createRenderer:()=>({sync:(_,events)=>reconnect.push(events)})});
 assert.equal(fresh.accept({...packet,revision:revision+1,snapshot:next,presentationEvents:next.presentation.battleEvents}),true);
 assert.deepEqual(reconnect,[[]]);
 }
 const unit=g.units.find(u=>u.id==='one');
 unit.y=5;
 const partial=project(0);
 assert.deepEqual(partial,[{...safe,cells:wave.cells.filter(p=>p.x!==5)}]);
 assert.equal(partial[0].cells.length,4);
});
