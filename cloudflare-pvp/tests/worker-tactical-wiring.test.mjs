import {createUnitRuntimeEngine} from "../../js/unit-runtime-engine.js";
import test from 'node:test';
import {addReserve} from './fixtures/reserve-actor.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {SkillDatabase} from '../../js/skill-database.js';
const dir=path.dirname(fileURLToPath(import.meta.url));
const runtimePath=path.resolve(dir,'../src/.worker-tactical-test.mjs');
const source=await fs.readFile(path.resolve(dir,'../src/worker.mjs'),'utf8');
await fs.writeFile(runtimePath,source.replace("import { DurableObject } from 'cloudflare:workers';",
  `class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env;}}`));
let entry;try {entry=await import(pathToFileURL(runtimePath));}finally {await fs.rm(runtimePath,{force:true});}
const {PvpRoom,default:worker}=entry;
const NativeResponse=globalThis.Response;
class Socket{
  sent=[];readyState=1;
  send(msg){if(this.readyState===1)this.sent.push(JSON.parse(msg));}
  close(code,reason){this.readyState=3;this.code=code;this.reason=reason;}
  serializeAttachment(x){this.attachment=structuredClone(x);}
  deserializeAttachment(){return this.attachment;}
}
globalThis.WebSocket={OPEN:1};
globalThis.WebSocketPair=class {constructor(){this[0]=new Socket();this[1]=new Socket();}};
globalThis.Response=class Response extends NativeResponse{
  constructor(body,init){if(init?.status===101)return {ok:true,status:101,webSocket:init.webSocket};super(body,init);}
};
globalThis.crypto??=crypto.webcrypto;
class Storage{
  db=new Map();lock=Promise.resolve();
  async get(k){return structuredClone(this.db.get(k));}
  async put(k,v){this.db.set(k,structuredClone(v));}
  async delete(k){this.db.delete(k);}
  async deleteAll(){this.db.clear();}
  async setAlarm(when){this.alarmTime=when;}
  transaction(callback){const x=this.lock.then(()=>callback(this));this.lock=x.catch(()=>{});return x;}
}
class Context{
  storage=new Storage();sockets=[];
  getWebSockets(){return this.sockets.filter(x=>x.readyState===1);}
  acceptWebSocket(ws){this.sockets.push(ws);}
}
const origin='https://alexliao0131.github.io';
function createService(flag=true){
  const rooms=new Map(),pvpEnv={APP_ORIGIN:origin,PVP_INTERNAL_TACTICAL_TEST:flag?'true':'false'};
  pvpEnv.ROOMS={idFromName:n=>n,get(id){
    if(!rooms.has(id)){const ctx=new Context();rooms.set(id,{ctx,do:new PvpRoom(ctx,pvpEnv)});}
    const r=rooms.get(id);return {fetch:(url,options)=>r.do.fetch(new Request(url,options))};
  }};
  return {rooms,env:pvpEnv};
}
async function post(env,path,data={},token=''){
 const result=await worker.fetch(new Request('https://worker.test'+path,{method:'POST',
 headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},
 body:JSON.stringify(data)}),env);
 return {status:result.status,data:await result.json()};
}
async function openSocket(service,code,token){
 const ticket=await post(service.env,`/v1/rooms/${code}/ticket`,{},token);
 const result=await worker.fetch(new Request(`https://worker.test/v1/rooms/${code}/socket?ticket=${ticket.data.ticket}`,{
  headers:{Origin:origin,Upgrade:'websocket'}}),service.env);
 assert.equal(result.status,101);return result.webSocket;
}
async function createReadyRoom(flag=true,scenario=null,serverSeedForTest=null){
 const service=createService(flag),a=(await post(service.env,'/v1/rooms',{name:'Player A',...(scenario?{scenario}:{})})).data;
 const b=(await post(service.env,`/v1/rooms/${a.code}/join`,{name:'Player B'})).data;
 const deck=Array(20).fill('imperial_swordsman_card');
 assert.equal((await post(service.env,`/v1/rooms/${a.code}/deck`,{cards:deck},a.token)).status,200);
 assert.equal((await post(service.env,`/v1/rooms/${a.code}/deck`,{cards:deck},b.token)).status,200);
 await openSocket(service,a.code,a.token);await openSocket(service,a.code,b.token);
 const room=service.rooms.get(`ct2:${a.code}`),[wsA,wsB]=room.ctx.getWebSockets();
 await room.do.webSocketMessage(wsA,JSON.stringify({type:'SET_READY',ready:true}));
 if(serverSeedForTest===null){
   await room.do.webSocketMessage(wsB,JSON.stringify({type:'SET_READY',ready:true}));
 }else{
   // Test-only deterministic server map seed, not a client-provided setting.
   // Preserve all other secure RNG calls (tokens, tickets, room IDs).
   const crypt=globalThis.crypto,original=crypt.getRandomValues;
   const own=Object.getOwnPropertyDescriptor(crypt,'getRandomValues');
   let supplied=0;
   Object.defineProperty(crypt,'getRandomValues',{configurable:true,writable:true,value(array){
     if(array instanceof Uint32Array&&array.length===1){array[0]=serverSeedForTest;supplied++;return array;}
     return original.call(this,array);
   }});
   try{await room.do.webSocketMessage(wsB,JSON.stringify({type:'SET_READY',ready:true}));}
   finally{if(own)Object.defineProperty(crypt,'getRandomValues',own);else delete crypt.getRandomValues;}
   assert.equal(supplied,1,'test must seed precisely the actual server map initialization');
 }
 return {service,room,ws:[wsA,wsB],players:[a,b]};
}
let serial=0;
async function send(room,socket,action,revision=null,commandId=null){
 const state=await room.ctx.storage.get('authoritative-battle-session');
 const envelope={protocol:PVP_COMMAND_PROTOCOL,baseRevision:revision??state.revision,
 commandId:commandId||`worker-tactical-${String(++serial).padStart(8,'0')}`,action};
 await room.do.webSocketMessage(socket,JSON.stringify({type:'MATCH_COMMAND',envelope}));
 return {messages:socket.sent.slice(-3),state:await room.ctx.storage.get('authoritative-battle-session'),envelope};
}
async function prepare(pair){
 let x=await send(pair.room,pair.ws[0],{type:'KEEP_OPENING_HAND'});
 assert.equal(x.state.state.phase,'OPENING_HAND');
 x=await send(pair.room,pair.ws[1],{type:'KEEP_OPENING_HAND'});
 assert.equal(x.state.state.phase,'BATTLEFIELD_READY');
 return x;
}

test('explicit test mode advances across opening -> start -> deploy -> next seat with real DO storage',async()=>{
 const room=await createReadyRoom(true);
 await prepare(room);
 const begin=await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 assert.equal(begin.state.state.phase,'PLAYER_CARD_PHASE');
 assert.equal(begin.state.state.activeSeat,0);
 const base=begin.state.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const deployed=await send(room.room,room.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:base.x,y:base.y});
 assert.equal(deployed.state.state.units.filter(u=>u.team!=='N').length,1);
 assert.equal(deployed.state.state.units.find(u=>u.team!=='N').team,'P');
 const duplicate=await send(room.room,room.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:base.x,y:base.y},
   deployed.envelope.baseRevision,deployed.envelope.commandId);
 assert.equal(duplicate.state.revision,deployed.state.revision);
 assert.equal(duplicate.state.state.units.filter(u=>u.team!=='N').length,1);
 assert.equal(room.ws[0].sent.at(-1).duplicate,true);
 const turn=deployed;
 assert.equal(turn.state.state.activeSeat,1);
 assert.equal(turn.state.state.phase,'ENEMY_CARD_PHASE');
 const wrong=await send(room.room,room.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:base.x,y:base.y});
 assert.equal(wrong.state.revision,turn.state.revision);
 assert.equal(room.ws[0].sent.at(-1).error,'NOT_YOUR_TURN');
 const own=await post(room.service.env,`/v1/rooms/${room.players[0].code}/opening`,{},room.players[0].token);
 assert.equal(own.data.match.view.own.hand.length,4);
 assert.equal(own.data.match.view.opponent.handCount,5);
 assert.equal(own.data.match.view.units.filter(u=>u.team!=='N').length,1);
 assert.ok(room.ws[0].sent.some(m=>m.type==='PVP_RENDER_SNAPSHOT'));
 assert.equal(room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.tacticalEnabled,true);
 assert.equal(room.ws[0].sent.findLast(m=>m.type==='PVP_RENDER_SNAPSHOT').seat,0);
 assert.equal(room.ws[0].sent.findLast(m=>m.type==='PVP_RENDER_SNAPSHOT').matchId,room.players[0].code);
 assert.equal(room.ws[1].sent.findLast(m=>m.type==='PVP_RENDER_SNAPSHOT').seat,1);
});

test('without explicit test flag production Worker still rejects new tactical commands, but supports opening retries',async()=>{
 const room=await createReadyRoom(false);
 const before=await prepare(room);
 const denied=await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 assert.equal(room.ws[0].sent.at(-1).error,'TACTICAL_GAME_CORE_NOT_READY');
 assert.equal(denied.state.revision,before.state.revision);
 assert.ok(!room.ws[0].sent.some(m=>m.type==='PVP_RENDER_SNAPSHOT'));
 assert.equal(room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.tacticalEnabled,false);
});


test('WebSocket round-trip attack -> opponent reaction -> official damage, no duplicate / forged reactions',async()=>{
 const room=await createReadyRoom(true);await prepare(room);
 await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 const draft=await room.room.ctx.storage.get('authoritative-battle-session');
 const place0=draft.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const place1=draft.state.battlefield.deploymentPoints.find(p=>p.owner==='ENEMY').area[0];
 await send(room.room,room.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:place0.x,y:place0.y});
 await send(room.room,room.ws[1],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:place1.x,y:place1.y});
 await send(room.room,room.ws[0],{type:'END_CARD_PHASE'});
 await send(room.room,room.ws[0],{type:'END_TACTICAL_PHASE'});
 await send(room.room,room.ws[1],{type:'END_CARD_PHASE'});
 const setup=await room.room.ctx.storage.get('authoritative-battle-session');
 const defender=setup.state.units.find(u=>u.team==='P'),attacker=setup.state.units.find(u=>u.team==='E');
 const map=setup.state.battlefield.map;
 const skill=SkillDatabase.get('slash');
 let legal=false;
 for(const tile of map.tiles){
   const next=TacticalEngine.tile(map,tile.x+1,tile.y);
   if(!next||!globalThis.TERRAINS[tile.terrain]?.passable||
      !globalThis.TERRAINS[next.terrain]?.passable)continue;
   defender.x=tile.x;defender.y=tile.y;attacker.x=next.x;attacker.y=next.y;
   if(TacticalEngine.canTarget(map,attacker,defender,skill,setup.state.environmentState)){
     legal=true;break;
   }
 }
 assert.ok(legal,'test fixture arranges official targetable positions');
 attacker.acted=false;attacker.waited=false;attacker.moved=false;
 addReserve(setup.state,'E');
 await room.room.ctx.storage.put('authoritative-battle-session',setup);
 const declare=await send(room.room,room.ws[1],{type:'DECLARE_ATTACK',
   attackerId:attacker.id,targetId:defender.id,skillId:'slash'});
 assert.equal(declare.state.state.phase,'PVP_REACTION_PENDING');
 assert.equal(declare.state.state.activeSeat,0);
 const view0=room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 const view1=room.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 assert.ok(view0.reactionOptions?.defenses?.some(m=>m.id==='sword_parry'));
 assert.equal(view1.reactionOptions,null,'attacker does not receive private defender choices');
 assert.ok(view0.units.find(u=>u.id===defender.id)?.attackSkills?.some(s=>s.id==='slash'));
 assert.ok(view1.units.find(u=>u.id===attacker.id)?.attackSkills?.some(s=>s.id==='slash'));
 assert.equal(view0.units.find(u=>u.id===attacker.id)?.attackSkills,undefined,
   'opponent unit loadout skill list must not leak');
 assert.equal(view1.units.find(u=>u.id===defender.id)?.attackSkills,undefined,
   'opponent unit loadout skill list must not leak');
 const forged=await send(room.room,room.ws[1],{type:'REACT_ATTACK',reaction:'ACCEPT'});
 assert.equal(forged.state.revision,declare.state.revision);
 assert.equal(room.ws[1].sent.at(-1).error,'NOT_YOUR_TURN');
 const react=await send(room.room,room.ws[0],{type:'REACT_ATTACK',reaction:'EVADE'});
 assert.equal(react.state.state.phase,'ENEMY_TACTICAL_PHASE');
 assert.equal(react.state.state.activeSeat,1);
 assert.equal(react.state.state.pendingAttack,null);
 assert.equal(react.state.state.units.find(u=>u.id===attacker.id).acted,true);
 assert.equal(room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view.phase,'ENEMY_TACTICAL_PHASE');
 const duplicate=await send(room.room,room.ws[0],{type:'REACT_ATTACK',reaction:'EVADE'},
   react.envelope.baseRevision,react.envelope.commandId);
 assert.equal(duplicate.state.revision,react.state.revision);
 assert.equal(room.ws[0].sent.at(-1).duplicate,true);
});

test('Durable Object weather card command uses official card controller and persists climate once',async()=>{
 const room=await createReadyRoom(true);await prepare(room);
 await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 const data=await room.room.ctx.storage.get('authoritative-battle-session');
 data.state.cards[0].zones.hand.push('fog_card');
 data.state.cards[0].crystals=10;
 await room.room.ctx.storage.put('authoritative-battle-session',data);
 const result=await send(room.room,room.ws[0],{type:'PLAY_INSTANT_CARD',cardId:'fog_card'});
 assert.equal(result.state.revision,data.revision+1);
 assert.equal(result.state.state.cards[0].crystals,7);
 assert.equal(result.state.state.cards[0].zones.discard.includes('fog_card'),true);
 assert.equal(result.state.state.environmentState.weather,'FOG');
 const identical=await send(room.room,room.ws[0],{type:'PLAY_INSTANT_CARD',cardId:'fog_card'},
   result.envelope.baseRevision,result.envelope.commandId);
 assert.equal(identical.state.revision,result.state.revision);
 assert.equal(room.ws[0].sent.at(-1).duplicate,true);
 const hacker=await send(room.room,room.ws[1],{type:'PLAY_INSTANT_CARD',cardId:'fog_card'});
 assert.equal(hacker.state.revision,result.state.revision);
 assert.equal(room.ws[1].sent.at(-1).error,'NOT_YOUR_TURN');
});

test('Durable Object effect skill cast accepts same official resources and rejects repeated heal',async()=>{
 const room=await createReadyRoom(true);await prepare(room);
 await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 await send(room.room,room.ws[0],{type:'END_CARD_PHASE'});
 const draft=await room.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const points=draft.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 withCanonicalEngines(draft.state,e=>{
   for(const [id,characterId,point] of [
     ['caster','church_saint',points[0]],['friend','church_templar_hero',points[1]]]){
     const unit=e.unitRuntime.create({id,team:'P',characterId,x:point.x,y:point.y,
       map:draft.state.battlefield.map,cores:draft.state.battlefield.cores});
     delete unit._runtimeMap;
     unit.acted=false;unit.waited=false;unit.moved=false;
     if(id==='friend')unit.hp-=50;
     draft.state.units.push(unit);
   }
 });
 await room.room.ctx.storage.put('authoritative-battle-session',draft);
 const cast=await send(room.room,room.ws[0],{type:'CAST_EFFECT_SKILL',unitId:'caster',targetId:'friend',skillId:'saint_hero_heal'});
 assert.equal(cast.state.revision,draft.revision+1);
 const caster=cast.state.state.units.find(u=>u.id==='caster');
 const friend=cast.state.state.units.find(u=>u.id==='friend');
 assert.equal(caster.acted,true);assert.ok(friend.hp>friend.character.combat.hp-50);
 assert.ok(room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view.units.find(u=>u.id==='caster')
    .effectSkills.some(x=>x.id==='saint_hero_heal'));
 const repeated=await send(room.room,room.ws[0],{type:'CAST_EFFECT_SKILL',unitId:'caster',targetId:'friend',skillId:'saint_hero_heal'});
 assert.equal(repeated.state.revision,cast.state.revision);
 assert.equal(room.ws[0].sent.at(-1).error,'CASTER_NOT_AVAILABLE');
});

test('Durable Object steal-hand command preserves opponent privacy and commits only once',async()=>{
 const room=await createReadyRoom(true);await prepare(room);
 await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 const before=await room.room.ctx.storage.get('authoritative-battle-session');
 before.state.cards[0].zones.hand.push('steal_hand_card');
 before.state.cards[0].crystals=10;
 await room.room.ctx.storage.put('authoritative-battle-session',before);
 const opponentCount=before.state.cards[1].zones.hand.length;
 const action={type:'PLAY_INSTANT_CARD',cardId:'steal_hand_card'};
 const sent=await send(room.room,room.ws[0],action);
 assert.equal(sent.state.revision,before.revision+1);
 assert.equal(sent.state.state.cards[1].zones.hand.length,opponentCount-1);
 assert.equal(sent.state.state.cards[0].crystals,5);
 assert.ok(sent.state.state.cards[0].zones.discard.includes('steal_hand_card'));
 const last1=room.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 assert.equal(last1.opponent.handCount,sent.state.state.cards[0].zones.hand.length);
 assert.ok(!('hand' in last1.opponent),'opponent may see hand count but not stolen hand contents');
 const duplicate=await send(room.room,room.ws[0],action,sent.envelope.baseRevision,sent.envelope.commandId);
 assert.equal(duplicate.state.revision,sent.state.revision);
 assert.equal(room.ws[0].sent.at(-1).duplicate,true);
});

test('production test flag off still denies effect and instant spell commands through WebSocket',async()=>{
 const room=await createReadyRoom(false);const opened=await prepare(room);
 for(const action of [{type:'PLAY_INSTANT_CARD',cardId:'fog_card'},
   {type:'CAST_EFFECT_SKILL',unitId:'x',targetId:'y',skillId:'saint_hero_heal'}]){
   const denied=await send(room.room,room.ws[0],action);
   assert.equal(denied.state.revision,opened.state.revision);
   assert.equal(room.ws[0].sent.at(-1).error,'TACTICAL_GAME_CORE_NOT_READY');
 }
});

test('Durable Object meteor uses official synchronous impact, charges once, and resists client damage override',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 const base=(await pair.room.ctx.storage.get('authoritative-battle-session')).state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const draft=await pair.room.ctx.storage.get('authoritative-battle-session');
 draft.state.cards[0].zones.hand.push('starfall_card');draft.state.cards[0].crystals=13;
 await pair.room.ctx.storage.put('authoritative-battle-session',draft);
 await send(pair.room,pair.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:base.x,y:base.y});
 const before=await pair.room.ctx.storage.get('authoritative-battle-session');
 const unitBefore=before.state.units.find(u=>u.team==='P').hp;
 await pair.room.ctx.storage.put('authoritative-battle-session',before);
 const cmd={type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:base.x,y:base.y};
 const result=await send(pair.room,pair.ws[0],cmd);
 assert.equal(result.state.revision,before.revision+1);
 assert.equal(result.state.state.cards[0].crystals,0);
 assert.equal(result.state.state.cards[0].zones.discard.includes('starfall_card'),true);
 assert.ok(result.state.state.units.find(u=>u.team==='P').hp<unitBefore,'HP damage must be in committed DO state, not later animation');
 const old=await send(pair.room,pair.ws[0],cmd,result.envelope.baseRevision,result.envelope.commandId);
 assert.equal(old.state.revision,result.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).duplicate,true);
 const forged=await send(pair.room,pair.ws[0],{...cmd,damage:999999});
 assert.equal(forged.state.revision,result.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).error,'CLIENT_RESULT_FORBIDDEN');
});

test('Durable Object WebSocket self-enchantment survives serialized restart; private followup and duplicate commit remain correct',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 await send(pair.room,pair.ws[0],{type:'END_CARD_PHASE'});
 const saved=await pair.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const points=saved.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 withCanonicalEngines(saved.state,e=>{
  const pos=points.find(p=>globalThis.TERRAINS[TacticalEngine.tile(saved.state.battlefield.map,p.x,p.y)?.terrain]?.passable);
  const unit=e.unitRuntime.create({id:'owner_livia',team:'P',characterId:'livia',x:pos.x,y:pos.y,
    map:saved.state.battlefield.map,cores:saved.state.battlefield.cores});
  assert.ok(unit);delete unit._runtimeMap;saved.state.units.push(unit);
 });
 await pair.room.ctx.storage.put('authoritative-battle-session',saved);
 // Projections are server-issued. The client is forbidden to invent candidates.
 const {tacticalDebugProjection}=await import('../src/pvp-headless-tactical.mjs');
 const option=tacticalDebugProjection(saved.state,0).units.find(u=>u.id==='owner_livia')
   .enchantmentOptions.find(o=>o.targetId==='owner_livia'&&o.variantId==='ENCHANT_FIRE');
 assert.ok(option,'official controller must issue the available weapon/variant');
 const spell={type:'CAST_ENCHANTMENT',unitId:'owner_livia',targetId:'owner_livia',
   skillId:option.skillId,variantId:option.variantId,weaponSlot:option.weaponSlot};
 const one=await send(pair.room,pair.ws[0],spell);
 assert.equal(one.state.revision,saved.revision+1);
 assert.deepEqual(one.state.state.pendingEnchantmentFollowup,
   {unitId:'owner_livia',weaponSlot:option.weaponSlot});
 assert.ok(one.state.state.units.find(u=>u.id==='owner_livia').effects.some(e=>e.type==='WEAPON_ENCHANT'&&e.weaponSlot===option.weaponSlot));
 const selfView=pair.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 const otherView=pair.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 assert.equal(selfView.enchantmentFollowup.unitId,'owner_livia');
 assert.equal(otherView.enchantmentFollowup,null);
 assert.equal(otherView.units.find(u=>u.id==='owner_livia')?.enchantmentOptions,undefined);
 const twice=await send(pair.room,pair.ws[0],spell,one.envelope.baseRevision,one.envelope.commandId);
 assert.equal(twice.state.revision,one.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).duplicate,true);
 const forbidden=await send(pair.room,pair.ws[0],{type:'END_TACTICAL_PHASE'});
 assert.equal(forbidden.state.revision,one.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).error,'ENCHANTMENT_FOLLOWUP_REQUIRED');
 // Simulate a process restart by replacing the DO with a new instance holding its persisted storage.
 const context=pair.room.ctx;pair.room.do=new PvpRoom(context,pair.service.env);
 const end=await send(pair.room,pair.ws[0],{type:'END_ENCHANT_FOLLOWUP',unitId:'owner_livia'});
 assert.equal(end.state.revision,one.state.revision+1);
 assert.equal(end.state.state.pendingEnchantmentFollowup,null);
 assert.equal(end.state.state.units.find(u=>u.id==='owner_livia').acted,true);
 assert.ok(end.state.state.units.find(u=>u.id==='owner_livia').effects.some(e=>e.type==='WEAPON_ENCHANT'),
   'ending the optional attack keeps enchantment for its next attack');
});

async function channelRound(serverSeed){
 const pair=await createReadyRoom(true,null,serverSeed);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 await send(pair.room,pair.ws[0],{type:'END_CARD_PHASE'});
 const saved=await pair.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const points=saved.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 withCanonicalEngines(saved.state,e=>{
   const loc=points.find(p=>globalThis.TERRAINS[TacticalEngine.tile(saved.state.battlefield.map,p.x,p.y)?.terrain]?.passable);
   const u=e.unitRuntime.create({id:'pvp_ophi',team:'P',characterId:'ophi',x:loc.x,y:loc.y,
      map:saved.state.battlefield.map,cores:saved.state.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;u.hp-=30;saved.state.units.push(u);
 });
 await pair.room.ctx.storage.put('authoritative-battle-session',saved);
 const illegal=await send(pair.room,pair.ws[0],{type:'CAST_EFFECT_SKILL',unitId:'pvp_ophi',
   targetId:'pvp_ophi',skillId:'ophi_healing_song',healing:99999});
 assert.equal(illegal.state.revision,saved.revision);
 assert.equal(pair.ws[0].sent.at(-1).error,'INVALID_EFFECT_SKILL_COMMAND');
 const spell=await send(pair.room,pair.ws[0],{type:'CAST_EFFECT_SKILL',unitId:'pvp_ophi',
   targetId:'pvp_ophi',skillId:'ophi_healing_song'});
 assert.equal(spell.state.revision,saved.revision+1);
 const startHp=spell.state.state.units.find(u=>u.id==='pvp_ophi').hp;
 assert.equal(spell.state.state.units.find(u=>u.id==='pvp_ophi').effects.some(e=>e.type==='HEALING_CHANNEL'),true);
 await send(pair.room,pair.ws[0],{type:'END_TACTICAL_PHASE'});
 await send(pair.room,pair.ws[1],{type:'END_CARD_PHASE'});
 // A random real map/weather may injure a channeling unit during the same
 // round. Compare the canonical turn with an otherwise identical control
 // room minus the healing channel instead of assuming no environmental harm.
 const baseline=structuredClone(await pair.room.ctx.storage.get('authoritative-battle-session'));
 const noChannel=structuredClone(baseline.state);
 const controlSinger=noChannel.units.find(u=>u.id==='pvp_ophi');
 controlSinger.effects=controlSinger.effects.filter(e=>e.type!=='HEALING_CHANNEL');
 const {resolveCanonicalPlayerCommand}=await import('../src/pvp-headless-tactical.mjs');
 resolveCanonicalPlayerCommand(noChannel,{type:'END_TACTICAL_PHASE'},1);
 const controlHp=noChannel.units.find(u=>u.id==='pvp_ophi').hp;
 const advanced=await send(pair.room,pair.ws[1],{type:'END_TACTICAL_PHASE'});
 assert.equal(advanced.state.state.round,2);
 assert.equal(baseline.state.units.find(u=>u.id==='pvp_ophi').hp,startHp);
 assert.equal(baseline.state.units.find(u=>u.id==='pvp_ophi').effects.some(e=>e.type==='HEALING_CHANNEL'),true);
 return {advanced,controlHp,baseline,noChannel};
}

test('Durable Object channel spell ticks at next round; cannot choose client-defined healing amount',async()=>{
 const {advanced,controlHp}=await channelRound(1);
 assert.equal(advanced.state.state.units.find(u=>u.id==='pvp_ophi').hp,controlHp+10);
 assert.equal(advanced.state.state.units.find(u=>u.id==='pvp_ophi').effects.some(e=>e.type==='HEALING_CHANNEL'),true);
});

test('Durable Object channel spell interrupted by neutral engagement before the round tick',async()=>{
 const {advanced,controlHp,baseline,noChannel}=await channelRound(31);
 const singer=g=>g.units.find(u=>u.id==='pvp_ophi');
 const before=singer(baseline.state),after=singer(advanced.state.state);
 assert.ok(baseline.state.units.some(u=>u.id==='n_ecology_ancient_treant_0'));
 assert.deepEqual([before.x,before.y],[0,5]);
 assert.deepEqual([after.x,after.y],[0,6]);
 assert.deepEqual([singer(noChannel).x,singer(noChannel).y],[0,6]);
 assert.equal(after.alive,true);
 assert.equal(after.hp,controlHp);
 assert.equal(after.effects.some(e=>e.type==='HEALING_CHANNEL'),false);
});

test('Durable Object blood-shadow attack and private memory selection survive retry and storage restart',async()=>{
 const room=await createReadyRoom(true);await prepare(room);
 await send(room.room,room.ws[0],{type:'BEGIN_BATTLE'});
 await send(room.room,room.ws[0],{type:'END_CARD_PHASE'});
 const session=await room.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const map=session.state.battlefield.map;
 withCanonicalEngines(session.state,e=>{
  for(const [id,team,characterId] of [['vampire','P','seraphina'],['victim','E','imperial_swordsman']]){
   const u=e.unitRuntime.create({id,team,characterId,x:1,y:1,map,cores:session.state.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;u.moved=false;u.acted=false;u.waited=false;
   session.state.units.push(u);
  }
 });
 const actor=session.state.units.find(u=>u.id==='vampire'),victim=session.state.units.find(u=>u.id==='victim');
 const controller=globalThis.TacticalActionController.create({actionState:()=>({map,
  units:session.state.units,environmentState:session.state.environmentState})});
 const legal=tile=>globalThis.TERRAINS[tile.terrain]?.passable&&
   !map.objects.some(o=>o.blocksMovement&&o.x===tile.x&&o.y===tile.y);
 let found=false;
 for(const tile of map.tiles){
  if(!legal(tile))continue;
  const back=TacticalEngine.tile(map,tile.x-1,tile.y);
  if(!back||!legal(back))continue;
  victim.x=tile.x;victim.y=tile.y;victim.facing='E';
  for(const pos of map.tiles){
   if(!legal(pos)||pos.x===victim.x&&pos.y===victim.y||
      Math.abs(pos.x-back.x)+Math.abs(pos.y-back.y)>actor.character.combat.move)continue;
   actor.x=pos.x;actor.y=pos.y;
   if(controller.bloodShadowLanding(actor,victim)){
    actor.z=TacticalEngine.elevation(pos);victim.z=TacticalEngine.elevation(tile);
    found=true;break;
   }
  }
  if(found)break;
 }
 assert.ok(found,'official landing has a valid path and visibility');
 await room.room.ctx.storage.put('authoritative-battle-session',session);
 const action={type:'CAST_BLOOD_SHADOW',unitId:'vampire',targetId:'victim',skillId:'seraphina_blood_drain'};
 const cast=await send(room.room,room.ws[0],action);
 assert.equal(cast.state.revision,session.revision+1);
 assert.ok(cast.state.state.pendingBloodMemoryChoice?.skillIds.length>0);
 assert.ok(cast.state.state.units.find(u=>u.id==='victim').hp<victim.hp);
 const private0=room.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 const private1=room.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 assert.ok(private0.bloodMemoryChoice?.options.length>0);
 assert.equal(private1.bloodMemoryChoice,null);
 assert.equal(private1.units.find(u=>u.id==='vampire')?.bloodShadowOptions,undefined);
 const retry=await send(room.room,room.ws[0],action,cast.envelope.baseRevision,cast.envelope.commandId);
 assert.equal(retry.state.revision,cast.state.revision);
 assert.equal(room.ws[0].sent.at(-1).duplicate,true);
 const denied=await send(room.room,room.ws[1],{type:'CHOOSE_BLOOD_MEMORY',unitId:'vampire',skillId:null});
 assert.equal(denied.state.revision,cast.state.revision);
 assert.equal(room.ws[1].sent.at(-1).error,'NOT_YOUR_TURN');
 // An instance restart may rehydrate from the same DO storage. Pending choice
 // is data, not a browser closure or an ephemeral JS object.
 const {ctx}=room.room;room.room.do=new PvpRoom(ctx,room.service.env);
 const choiceId=private0.bloodMemoryChoice.options[0].id;
 const accepted=await send(room.room,room.ws[0],{type:'CHOOSE_BLOOD_MEMORY',unitId:'vampire',skillId:choiceId});
 assert.equal(accepted.state.revision,cast.state.revision+1);
 assert.equal(accepted.state.state.pendingBloodMemoryChoice,null);
 assert.ok(accepted.state.state.units.find(u=>u.id==='vampire').grantedSkills.some(g=>g.bloodMemory&&g.skillId===choiceId));
 assert.equal(accepted.state.state.units.find(u=>u.id==='vampire').acted,true);
 const another=await send(room.room,room.ws[0],{type:'CHOOSE_BLOOD_MEMORY',unitId:'vampire',skillId:choiceId});
 assert.equal(another.state.revision,accepted.state.revision);
 assert.equal(room.ws[0].sent.at(-1).error,'NOT_YOUR_TURN');
});

test('Durable Object blood burst is server calculated, seat-private, idempotent and restart-safe',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 await send(pair.room,pair.ws[0],{type:'END_CARD_PHASE'});
 const initial=await pair.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const map=initial.state.battlefield.map;
 const lookup=new Map(map.tiles.map(t=>[`${t.x},${t.y}`,t]));
 const good=t=>t&&globalThis.TERRAINS[t.terrain]?.passable&&
   !(map.objects||[]).some(o=>o.blocksMovement&&o.x===t.x&&o.y===t.y);
 const tile=map.tiles.find(t=>good(t)&&good(lookup.get(`${t.x+1},${t.y}`)));
 assert.ok(tile);
 withCanonicalEngines(initial.state,e=>{
   for(const item of [
     {id:'vampire',team:'P',characterId:'seraphina',x:tile.x,y:tile.y},
     {id:'bleeding_target',team:'E',characterId:'imperial_swordsman',x:tile.x+1,y:tile.y}
   ]){
     const u=e.unitRuntime.create({...item,map,cores:initial.state.battlefield.cores});
     assert.ok(u);delete u._runtimeMap;u.acted=false;u.waited=false;u.moved=false;
     initial.state.units.push(u);
   }
   const vampire=initial.state.units.find(u=>u.id==='vampire');
   vampire.resources.blood.value=SkillDatabase.get('seraphina_blood_burst').resourceCosts.blood;
   e.effect.apply({source:vampire,target:initial.state.units.find(u=>u.id==='bleeding_target'),
     effect:SkillDatabase.get('seraphina_rending_claw').statusEffects[0]});
 });
 await pair.room.ctx.storage.put('authoritative-battle-session',initial);
 const ours=await post(pair.service.env,`/v1/rooms/${pair.players[0].code}/opening`,{},pair.players[0].token);
 assert.ok(ours.data.match.view.units.find(u=>u.id==='vampire').bloodBurstSkills.some(s=>s.id==='seraphina_blood_burst'));
 const theirs=await post(pair.service.env,`/v1/rooms/${pair.players[0].code}/opening`,{},pair.players[1].token);
 assert.equal(theirs.data.match.view.units.find(u=>u.id==='vampire')?.bloodBurstSkills,undefined);
 const illegal=await send(pair.room,pair.ws[0],{type:'CAST_BLOOD_BURST',unitId:'vampire',skillId:'seraphina_blood_burst',damage:99999});
 assert.equal(pair.ws[0].sent.at(-1).error,'CLIENT_RESULT_FORBIDDEN');
 assert.equal(illegal.state.revision,initial.revision);
 const action={type:'CAST_BLOOD_BURST',unitId:'vampire',skillId:'seraphina_blood_burst'};
 const first=await send(pair.room,pair.ws[0],action);
 assert.equal(first.state.revision,initial.revision+1);
 assert.ok(first.state.state.units.find(u=>u.id==='bleeding_target').hp<initial.state.units.find(u=>u.id==='bleeding_target').hp);
 assert.equal(first.state.state.units.find(u=>u.id==='bleeding_target').effects.some(e=>e.id==='BLEEDING'),true);
 const context=pair.room.ctx;pair.room.do=new PvpRoom(context,pair.service.env);
 const replay=await send(pair.room,pair.ws[0],action,first.envelope.baseRevision,first.envelope.commandId);
 assert.equal(replay.state.revision,first.state.revision);
 assert.deepEqual(replay.state.state.units,first.state.state.units);
 assert.equal(pair.ws[0].sent.at(-1).duplicate,true);
});

test('Durable Object shared smoke field commits once, stays seat-private and survives restart through round expiry',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 await send(pair.room,pair.ws[0],{type:'END_CARD_PHASE'});
 const saved=await pair.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const map=saved.state.battlefield.map;
 withCanonicalEngines(saved.state,e=>{
   // This fixture tests persistence until expiry, not wind carrying smoke off-board.
   // Keep the radius-2 cloud and up to 2 cells of real wind drift inside the map.
   const margin=SkillDatabase.get('cat_smoke_bomb').radius+2;
   const loc=map.tiles.find(t=>t.x>=margin&&t.y>=margin&&t.x<map.width-margin&&t.y<map.height-margin&&
     globalThis.TERRAINS[t.terrain]?.passable&&!(map.objects||[]).some(o=>o.blocksMovement&&o.x===t.x&&o.y===t.y));
   assert.ok(loc,'real passable interior tile for smoke persistence');
   const cat=e.unitRuntime.create({id:'pvp_cat_field',team:'P',characterId:'cat_thief_hero',x:loc.x,y:loc.y,
     map:saved.state.battlefield.map,cores:saved.state.battlefield.cores});
   assert.ok(cat);delete cat._runtimeMap;saved.state.units.push(cat);
 });
 await pair.room.ctx.storage.put('authoritative-battle-session',saved);
 const spell={type:'CAST_AREA_FIELD',unitId:'pvp_cat_field',skillId:'cat_smoke_bomb'};
 const cast=await send(pair.room,pair.ws[0],spell);
 assert.equal(cast.state.revision,saved.revision+1);
 const caster=cast.state.state.units.find(u=>u.id==='pvp_cat_field');
 assert.ok(caster.effects.some(e=>e.id==='SMOKE_COVER'));
 assert.equal(cast.state.state.fieldState.smokeFields.length,1);
 const privateOwn=pair.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view.units.find(u=>u.id===caster.id);
 const privateOpponent=pair.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view.units.find(u=>u.id===caster.id);
 assert.ok(privateOwn.areaFieldSkills.some(s=>s.id==='cat_smoke_bomb'));
 assert.equal(privateOpponent?.areaFieldSkills,undefined);
 const ignored=await send(pair.room,pair.ws[0],{...spell,damage:99999});
 assert.equal(ignored.state.revision,cast.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).error,'CLIENT_RESULT_FORBIDDEN');
 const duplicated=await send(pair.room,pair.ws[0],spell,cast.envelope.baseRevision,cast.envelope.commandId);
 assert.equal(duplicated.state.revision,cast.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).duplicate,true);
 pair.room.do=new PvpRoom(pair.room.ctx,pair.service.env);
 const recovered=await pair.room.ctx.storage.get('authoritative-battle-session');
 assert.equal(recovered.state.fieldState.smokeFields.length,1);
 const ended=await send(pair.room,pair.ws[0],{type:'END_TACTICAL_PHASE'});
 assert.equal(ended.state.state.activeSeat,1);
 await send(pair.room,pair.ws[1],{type:'END_CARD_PHASE'});
 const next=await send(pair.room,pair.ws[1],{type:'END_TACTICAL_PHASE'});
 assert.equal(next.state.state.round,2);
 assert.equal(next.state.state.fieldState.smokeFields.length,1);
 assert.equal(next.state.state.fieldState.smokeFields[0].id,recovered.state.fieldState.smokeFields[0].id);
 assert.equal(next.state.state.fieldState.smokeFields[0].expiresRound,3);
});

test('Durable Object WebSocket map-target skill delegates to original hydrology engine, hides private choices and deduplicates',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 await send(pair.room,pair.ws[0],{type:'END_CARD_PHASE'});
 const saved=await pair.room.ctx.storage.get('authoritative-battle-session');
 const {withCanonicalEngines}=await import('../src/pvp-engine-context.mjs');
 const positions=saved.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 withCanonicalEngines(saved.state,e=>{
  const p=positions.find(p=>globalThis.TERRAINS[TacticalEngine.tile(saved.state.battlefield.map,p.x,p.y)?.terrain]?.passable);
  assert.ok(p);
  const unit=e.unitRuntime.create({id:'pvp_nereia',team:'P',characterId:'nereia',
    x:p.x,y:p.y,map:saved.state.battlefield.map,cores:saved.state.battlefield.cores});
  assert.ok(unit);delete unit._runtimeMap;saved.state.units.push(unit);
 });
 await pair.room.ctx.storage.put('authoritative-battle-session',saved);
 const {tacticalDebugProjection}=await import('../src/pvp-headless-tactical.mjs');
 const own=tacticalDebugProjection(saved.state,0).units.find(u=>u.id==='pvp_nereia');
 assert.ok(own.mapSkills.some(s=>s.id==='nereia_tsunami'));
 assert.ok(tacticalDebugProjection(saved.state,1).units.every(u=>u.mapSkills===undefined));
 const actor=saved.state.units.find(u=>u.id==='pvp_nereia');
 const ctrl=globalThis.TacticalActionController.create({
  actionState:()=>({map:saved.state.battlefield.map,units:saved.state.units,
    environmentState:saved.state.environmentState}),
  unitAt:(x,y)=>saved.state.units.find(u=>u.alive&&u.x===x&&u.y===y)||null
 });
 const tile=ctrl.mapTargetTiles(actor,SkillDatabase.get('nereia_tsunami'))[0];assert.ok(tile);
 const action={type:'CAST_MAP_SKILL',unitId:'pvp_nereia',skillId:'nereia_tsunami',x:tile.x,y:tile.y};
 const waterBefore=saved.state.battlefield.map.tiles.reduce((sum,tile)=>sum+Number(tile.waterDepth||0),0);
 const expectedMpCost=withCanonicalEngines(saved.state,e=>e.unitRuntime.skillManaCost(actor,SkillDatabase.get('nereia_tsunami')));
 const first=await send(pair.room,pair.ws[0],action);
 assert.equal(first.state.revision,saved.revision+1);
 assert.equal(first.state.state.units.find(u=>u.id==='pvp_nereia').mana,
   actor.mana-expectedMpCost);
 assert.ok(first.state.state.battlefield.map.tiles.reduce((sum,tile)=>sum+Number(tile.waterDepth||0),0)>waterBefore,'tsunami must deposit actual water');
 const otherView=pair.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
 assert.ok(otherView.units.every(u=>u.mapSkills===undefined));
 const retry=await send(pair.room,pair.ws[0],action,first.envelope.baseRevision,first.envelope.commandId);
 assert.equal(retry.state.revision,first.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).duplicate,true);
 const injected=await send(pair.room,pair.ws[0],{...action,damage:999999});
 assert.equal(injected.state.revision,first.state.revision);
 assert.equal(pair.ws[0].sent.at(-1).error,'CLIENT_RESULT_FORBIDDEN');
 pair.room.do=new PvpRoom(pair.room.ctx,pair.service.env);
 const opened=await post(pair.service.env,`/v1/rooms/${pair.players[0].code}/opening`,{},pair.players[0].token);
 assert.equal(opened.status,200);assert.equal(opened.data.match.revision,first.state.revision);
});

test('two seats reconnect after Durable Object instance reconstruction; revision, private views and command receipts survive',async()=>{
 const match=await createReadyRoom(true);
 await prepare(match);
 const first=await send(match.room,match.ws[0],{type:'BEGIN_BATTLE'});
 const stored=structuredClone(first.state);
 assert.equal(stored.state.phase,'PLAYER_CARD_PHASE');
 const oldA=match.ws[0],oldB=match.ws[1];
 // Simulate a hibernated/new Durable Object JS instance using the SAME storage
 // and hibernated socket handles; not a live Cloudflare network deployment.
 match.room.do=new PvpRoom(match.room.ctx,match.service.env);
 await openSocket(match.service,match.players[0].code,match.players[0].token);
 const newA=match.room.ctx.getWebSockets().find(ws=>ws.deserializeAttachment()?.seat===0);
 assert.ok(newA&&newA!==oldA);
 assert.equal(oldA.code,4001);
 assert.equal(oldB.readyState,1,'reconnecting A must not kick opponent B');
 await openSocket(match.service,match.players[1].code,match.players[1].token);
 const newB=match.room.ctx.getWebSockets().find(ws=>ws.deserializeAttachment()?.seat===1);
 assert.ok(newB&&newB!==oldB);
 assert.equal(oldB.code,4001);
 const db=await match.room.ctx.storage.get('authoritative-battle-session');
 assert.deepEqual(db,stored,'a new JS instance must not change persisted world or revision');
 for(const [seat,socket] of [[0,newA],[1,newB]]){
   const packet=socket.sent.findLast(x=>x.type==='MATCH_STATE');
   const render=socket.sent.findLast(x=>x.type==='PVP_RENDER_SNAPSHOT');
   assert.equal(packet.match.revision,stored.revision);
   assert.equal(packet.match.view.seat,seat);
   assert.equal(packet.match.view.own.hand.length,5);
   assert.equal(packet.match.view.opponent.handCount,5);
   assert.equal(packet.match.view.opponent.hand,undefined,'reconnect must not reveal enemy hand');
   assert.equal(render.seat,seat);
   assert.equal(render.revision,stored.revision);
 }
 const repeated=await send(match.room,newA,{type:'BEGIN_BATTLE'},
   first.envelope.baseRevision,first.envelope.commandId);
 assert.equal(repeated.state.revision,stored.revision);
 assert.equal(newA.sent.at(-1).type,'MATCH_ACK');
 assert.equal(newA.sent.at(-1).duplicate,true,'restart must preserve idempotence receipts');
 const advanced=await send(match.room,newA,{type:'END_CARD_PHASE'});
 assert.equal(advanced.state.revision,stored.revision+1);
 assert.equal(advanced.state.state.phase,'PLAYER_TACTICAL_PHASE');
 assert.equal(newB.sent.findLast(x=>x.type==='MATCH_STATE').match.revision,advanced.state.revision,
   'remaining seat receives committed state after reconnect');
});

test('queued command from superseded WebSocket cannot commit after seat reconnect',async()=>{
 const match=await createReadyRoom(true);
 const old=match.ws[0];
 const before=await match.room.ctx.storage.get('authoritative-battle-session');
 await openSocket(match.service,match.players[0].code,match.players[0].token);
 const replacement=match.room.ctx.getWebSockets().find(ws=>ws.deserializeAttachment()?.seat===0);
 assert.ok(replacement&&replacement!==old);
 assert.equal(old.readyState,3);
 const staleCommand={type:'MATCH_COMMAND',envelope:{protocol:PVP_COMMAND_PROTOCOL,
   baseRevision:before.revision,commandId:'superseded-queued-command-0001',
   action:{type:'KEEP_OPENING_HAND'}}};
 await match.room.do.webSocketMessage(old,JSON.stringify(staleCommand));
 const ignored=await match.room.ctx.storage.get('authoritative-battle-session');
 assert.equal(ignored.revision,before.revision,'closed socket must never advance the authoritative revision');
 const accepted=await send(match.room,replacement,{type:'KEEP_OPENING_HAND'});
 assert.equal(accepted.state.revision,before.revision+1,'replacement socket retains command authority');
 assert.equal(match.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.revision,accepted.state.revision);
});

test('malformed JSON primitives are rejected without crashing the room or changing revision',async()=>{
 const match=await createReadyRoom(true);
 const before=await match.room.ctx.storage.get('authoritative-battle-session');
 const live=match.ws[0];
 for(const payload of ['null','false','42','"oops"','[]']){
   await assert.doesNotReject(match.room.do.webSocketMessage(live,payload));
   assert.deepEqual(live.sent.at(-1),{type:'ERROR',error:'BAD_MESSAGE'});
 }
 const unchanged=await match.room.ctx.storage.get('authoritative-battle-session');
 assert.equal(unchanged.revision,before.revision);
 const x=await send(match.room,live,{type:'KEEP_OPENING_HAND'});
 assert.equal(x.state.revision,before.revision+1);
});

test('failed delivery to one WebSocket cannot block opponent committed snapshot or corrupt receipts',async()=>{
 const match=await createReadyRoom(true);
 const first=await send(match.room,match.ws[0],{type:'KEEP_OPENING_HAND'});
 const broken=match.ws[0],receiver=match.ws[1];
 broken.send=()=>{throw Error('SIMULATED_DELIVERY_FAILURE');};
 const second=await send(match.room,receiver,{type:'KEEP_OPENING_HAND'});
 assert.equal(second.state.revision,first.state.revision+1);
 assert.equal(receiver.sent.findLast(m=>m.type==='MATCH_STATE').match.revision,second.state.revision,
   'healthy opponent must receive the new committed revision');
 assert.equal(broken.readyState,3,'unusable socket should close, not poison other seat broadcasts');
 const retry=await send(match.room,receiver,{type:'KEEP_OPENING_HAND'},
   second.envelope.baseRevision,second.envelope.commandId);
 assert.equal(retry.state.revision,second.state.revision);
 assert.equal(receiver.sent.at(-1).duplicate,true);
});

test('canonical PVP inventory: two private player loadouts persist, equip the correct occurrence, consume once and survive DO reconnect',async()=>{
 const {ItemInventoryEngine}=await import('../../js/item-inventory-engine.js');
 const cards=Array(20).fill('imperial_swordsman_card');
 function preparation(first){
   const loadouts={imperial_swordsman_card:ItemInventoryEngine.deckEntries(cards).map((entry,i)=>
     ({key:entry.key,items:i===0?first:[]}))};
   const stash=Object.fromEntries(first.map(id=>[id,first.filter(k=>k===id).length]));
   return {stash,loadouts};
 }
 const aItems=preparation(['torch','hp_potion_small']);
 const bItems=preparation(['mp_potion_small']);
 const service=createService(true),a=(await post(service.env,'/v1/rooms',{name:'Inventory A'})).data;
 const b=(await post(service.env,`/v1/rooms/${a.code}/join`,{name:'Inventory B'})).data;
 assert.equal((await post(service.env,`/v1/rooms/${a.code}/deck`,{cards,inventory:aItems},a.token)).status,200);
 assert.equal((await post(service.env,`/v1/rooms/${a.code}/deck`,{cards,inventory:bItems},b.token)).status,200);
 await openSocket(service,a.code,a.token);await openSocket(service,a.code,b.token);
 const room=service.rooms.get(`ct2:${a.code}`),ws=room.ctx.getWebSockets();
 await room.do.webSocketMessage(ws[0],JSON.stringify({type:'SET_READY',ready:true}));
 await room.do.webSocketMessage(ws[1],JSON.stringify({type:'SET_READY',ready:true}));
 let authority=await room.ctx.storage.get('authoritative-battle-session');
 assert.deepEqual(authority.state.preparedItems[0].imperial_swordsman_card[0].items,aItems.loadouts.imperial_swordsman_card[0].items);
 assert.deepEqual(authority.state.preparedItems[1].imperial_swordsman_card[0].items,bItems.loadouts.imperial_swordsman_card[0].items);
 assert.equal(ws[1].sent.findLast(x=>x.type==='MATCH_STATE').match.view.own.itemConsumptions,undefined);
 await send(room,ws[0],{type:'KEEP_OPENING_HAND'});
 await send(room,ws[1],{type:'KEEP_OPENING_HAND'});
 await send(room,ws[0],{type:'BEGIN_BATTLE'});
 authority=await room.ctx.storage.get('authoritative-battle-session');
 const base=authority.state.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const deployed=await send(room,ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:base.x,y:base.y});
 const soldier=deployed.state.state.units.find(u=>u.team==='P'&&u.character.id==='imperial_swordsman');
 assert.deepEqual(soldier.inventory.map(p=>p.itemId),['torch','hp_potion_small']);
 assert.ok(soldier.inventory.every(p=>p.owned===false&&p.source==='PVP_PREPARATION'));
 assert.equal(deployed.state.state.preparedItems[0].imperial_swordsman_card.length,19);
 assert.equal(deployed.state.state.preparedItems[1].imperial_swordsman_card.length,20);
 assert.equal(ws[1].sent.findLast(x=>x.type==='MATCH_STATE').match.view.opponent.itemConsumptions,undefined);
 await send(room,ws[1],{type:'END_CARD_PHASE'});
 await send(room,ws[1],{type:'END_TACTICAL_PHASE'});
 await send(room,ws[0],{type:'END_CARD_PHASE'});
 // Injure fixture only; actual item use goes through official ItemRuntimeEngine.
 authority=await room.ctx.storage.get('authoritative-battle-session');
 authority.state.units.find(u=>u.id===soldier.id).hp-=60;
 authority.state.units.find(u=>u.id===soldier.id).acted=false;authority.state.units.find(u=>u.id===soldier.id).waited=false;
 await room.ctx.storage.put('authoritative-battle-session',authority);
 const potion=soldier.inventory.find(p=>p.itemId==='hp_potion_small');
 const consumed=await send(room,ws[0],{type:'USE_BATTLE_ITEM',unitId:soldier.id,payloadId:potion.id});
 const after=consumed.state.state.units.find(u=>u.id===soldier.id);
 assert.equal(after.hp,authority.state.units.find(u=>u.id===soldier.id).hp+50);
 assert.deepEqual(after.inventory.map(p=>p.itemId),['torch']);
 assert.deepEqual(after.itemConsumptions,{hp_potion_small:1});
 assert.deepEqual(ws[0].sent.findLast(x=>x.type==='MATCH_STATE').match.view.own.itemConsumptions,{hp_potion_small:1});
 assert.equal(ws[1].sent.findLast(x=>x.type==='MATCH_STATE').match.view.own.itemConsumptions?.hp_potion_small,undefined);
 const retry=await send(room,ws[0],{type:'USE_BATTLE_ITEM',unitId:soldier.id,payloadId:potion.id},consumed.envelope.baseRevision,consumed.envelope.commandId);
 assert.equal(retry.state.revision,consumed.state.revision);
 assert.deepEqual(retry.state.state.units.find(u=>u.id===soldier.id).itemConsumptions,{hp_potion_small:1});
 room.do=new PvpRoom(room.ctx,service.env);
 await openSocket(service,a.code,a.token);
 const returned=room.ctx.getWebSockets().find(s=>s.deserializeAttachment()?.seat===0);
 assert.deepEqual(returned.sent.findLast(x=>x.type==='MATCH_STATE').match.view.own.itemConsumptions,{hp_potion_small:1});
});

test('inventory claims fail closed outside gated PvP test rooms',async()=>{
 const {ItemInventoryEngine}=await import('../../js/item-inventory-engine.js');
 const service=createService(false),a=(await post(service.env,'/v1/rooms',{name:'Restricted'})).data;
 const cards=Array(20).fill('imperial_swordsman_card');
 const loadouts={imperial_swordsman_card:ItemInventoryEngine.deckEntries(cards).map((e,i)=>({key:e.key,items:i===0?['torch']:[]}))};
 const forbidden=await post(service.env,`/v1/rooms/${a.code}/deck`,{cards,inventory:{stash:{torch:1},loadouts}},a.token);
 assert.equal(forbidden.status,403);
 assert.equal(forbidden.data.error,'PVP_ITEMS_REQUIRE_TEST_ROOM');
 const unknown=await post(service.env,`/v1/rooms/${a.code}/deck`,{cards,inventory:{stash:{bad_item:1},loadouts}},a.token);
 assert.equal(unknown.status,400);assert.equal(unknown.data.error,'INVALID_ITEM_STASH');
 const allowed=await post(service.env,`/v1/rooms/${a.code}/deck`,{cards},a.token);
 assert.equal(allowed.status,200);
});

test('authenticated player can surrender off-turn; both seats see their outcome and retries never settle twice',async()=>{
 const game=await createReadyRoom(true);
 const {room,ws}=game;
 await prepare(game);
 const initial=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 assert.equal(initial.state.activeSeat,0);
 const forged=await send(room,ws[1],{type:'SURRENDER',winner:'ENEMY'});
 assert.equal(forged.state.revision,initial.revision);
 assert.equal(ws[1].sent.at(-1).error,'SURRENDER_NOT_ALLOWED');
 const stale=await send(room,ws[1],{type:'SURRENDER'},initial.revision-1);
 assert.equal(stale.state.revision,initial.revision);
 assert.equal(ws[1].sent.at(-1).error,'STALE_REVISION');
 const result=await send(room,ws[1],{type:'SURRENDER'});
 assert.equal(result.state.state.phase,'MATCH_ENDED');
 assert.equal(result.state.state.activeSeat,null);
 assert.equal(result.state.state.matchEndReason,'SURRENDER');
 assert.equal((await room.ctx.storage.get('room')).phase,'MATCH_ENDED');
 assert.deepEqual(ws[0].sent.findLast(x=>x.type==='MATCH_STATE').match.view.matchOutcome,{result:'VICTORY',reason:'SURRENDER'});
 assert.deepEqual(ws[1].sent.findLast(x=>x.type==='MATCH_STATE').match.view.matchOutcome,{result:'DEFEAT',reason:'SURRENDER'});
 const replay=await send(room,ws[1],{type:'SURRENDER'},initial.revision,result.envelope.commandId);
 assert.equal(replay.state.revision,result.state.revision);
 assert.equal(ws[1].sent.at(-1).duplicate,true);
 const replacement=await send(room,ws[0],{type:'SURRENDER'});
 assert.equal(replacement.state.revision,result.state.revision);
});

test('no army is not a loss if hand or deck remains; fully exhausted side loses on canonical phase boundary',async()=>{
 const game=await createReadyRoom(true),{room,ws}=game;
 await prepare(game);
 const begin=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 const key='authoritative-battle-session';
 // Neither side starts with a unit; keep a revival card in hand. Even if it
 // cannot be used on this board at this moment it is not treated as empty.
 begin.state.cards[0].zones.deck=[];
 begin.state.cards[0].zones.hand=['resurrection_card'];
 await room.ctx.storage.put(key,begin);
 const continuing=(await send(room,ws[0],{type:'END_CARD_PHASE'})).state;
 assert.notEqual(continuing.state.phase,'MATCH_ENDED');
 continuing.state.phase='PLAYER_CARD_PHASE';
 continuing.state.activeSeat=0;
 continuing.state.cards[0].zones.hand=[];
 continuing.state.cards[0].active=true;
 await room.ctx.storage.put(key,continuing);
 const exhausted=(await send(room,ws[0],{type:'END_CARD_PHASE'})).state;
 assert.equal(exhausted.state.phase,'MATCH_ENDED');
 assert.deepEqual(ws[0].sent.findLast(x=>x.type==='MATCH_STATE').match.view.matchOutcome,
   {result:'DEFEAT',reason:'BATTLE_EXHAUSTED'});
 assert.deepEqual(ws[1].sent.findLast(x=>x.type==='MATCH_STATE').match.view.matchOutcome,
   {result:'VICTORY',reason:'BATTLE_EXHAUSTED'});
});

const volcanoScenario=(mapSize)=>({mode:'PVPVE',mapSize});

test('volcano scenario HTTP accepts only authored large maps and requires the live tactical capability',async()=>{
 const open=createService(true), closed=createService(false);
 for(const invalid of [volcanoScenario('SMALL'),volcanoScenario('MEDIUM'),volcanoScenario('toString'),
   {...volcanoScenario('LARGE'),bossHp:1},{mode:'PVE',mapSize:'XLARGE'}]){
   const denied=await post(open.env,'/v1/rooms',{name:'A',scenario:invalid});
   assert.equal(denied.status,400);
   assert.equal(denied.data.error,'INVALID_VOLCANO_MATCH');
 }
 const gated=await post(closed.env,'/v1/rooms',{name:'A',scenario:volcanoScenario('LARGE')});
 assert.equal(gated.data.error,'VOLCANO_MATCH_UNAVAILABLE');
 assert.equal(open.rooms.size,0);
});

async function volcanoFixture(size){
 const match=await createReadyRoom(true,volcanoScenario(size));
 assert.deepEqual(match.players[0].scenario,volcanoScenario(size));
 let draft=await match.room.ctx.storage.get('authoritative-battle-session');
 // Fixed geometry/climate for the exact attack-cell assertions below;
 // room creation still uses real server entropy outside this fixture.
 draft.state.serverMapSeed=2112;
 await match.room.ctx.storage.put('authoritative-battle-session',draft);
 await prepare(match);
 await send(match.room,match.ws[0],{type:'BEGIN_BATTLE'});
 draft=await match.room.ctx.storage.get('authoritative-battle-session');
 const game=draft.state,config=globalThis.MapGenerator.SIZE_PRESETS[size];
 assert.equal(game.battlefield.map.seed,2112);
 assert.equal(game.battlefield.map.width,config.width);
 assert.equal(game.battlefield.map.height,config.height);
 const boss=game.units.find(u=>u.monsterId==='ancient_red_dragon');
 assert.ok(boss&&TacticalEngine.occupiedCells(boss).length===16);
 const place0=game.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 const place1=game.battlefield.deploymentPoints.find(p=>p.owner==='ENEMY').area[0];
 await send(match.room,match.ws[0],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:place0.x,y:place0.y});
 await send(match.room,match.ws[1],{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:place1.x,y:place1.y});
 await send(match.room,match.ws[0],{type:'END_CARD_PHASE'});
 await send(match.room,match.ws[0],{type:'END_TACTICAL_PHASE'});
 draft=await match.room.ctx.storage.get('authoritative-battle-session');
 return {draft,match,boss:draft.state.units.find(u=>u.monsterId==='ancient_red_dragon'),
   soldier:draft.state.units.find(u=>u.team==='E')};
}

test('volcano XLARGE settles a dragon kill over existing authenticated sockets, and reconnect preserves both results',async()=>{
 const {draft,match,boss,soldier}=await volcanoFixture('XLARGE');
 const game=draft.state,map=game.battlefield.map;
 boss.hp=1;
 soldier.x=boss.x+4;soldier.y=boss.y+1;
 VerticalMobilityEngine.syncUnit(soldier,TacticalEngine.tile(map,soldier.x,soldier.y));
 soldier.acted=false;soldier.moved=true;soldier.waited=false;
 // Server-only fixture chooses a deterministic existing roll. No client is
 // allowed to send a seed, damage or target status in the command.
 game.randomState=1972;
 await match.room.ctx.storage.put('authoritative-battle-session',draft);
 await send(match.room,match.ws[1],{type:'END_CARD_PHASE'});
 const projected=match.ws[1].sent.findLast(packet=>packet.type==='MATCH_STATE').match.view;
 const aim=projected.units.find(u=>u.id===soldier.id).aimOptions.find(a=>a.type==='DECLARE_ATTACK'&&a.skillId==='slash');
 assert.ok(aim.actionableTiles.some(t=>t.x===boss.x+3&&t.y===soldier.y));
 const attack=await send(match.room,match.ws[1],{type:'DECLARE_ATTACK',attackerId:soldier.id,targetId:boss.id,skillId:'slash'});
 assert.equal(attack.state.state.pendingAttack,null,JSON.stringify(attack.messages.slice(-2)));
 assert.equal(attack.state.state.phase,'MATCH_ENDED',JSON.stringify(attack.messages.slice(-2)));
 assert.equal(attack.state.state.matchEndReason,'BOSS_DEFEATED');
 assert.equal(attack.state.state.units.find(u=>u.id===boss.id).boss.defeatedBy,'E');
 for(const [seat,expected] of [[0,'DEFEAT'],[1,'VICTORY']]){
   await openSocket(match.service,match.players[seat].code,match.players[seat].token);
   const ws=match.room.ctx.getWebSockets().find(ws=>ws.deserializeAttachment()?.seat===seat);
   assert.deepEqual(ws.sent.findLast(packet=>packet.type==='MATCH_STATE').match.view.matchOutcome,
     {result:expected,reason:'BOSS_DEFEATED'});
 }
});

test('volcano LARGE has no Core target and its mid-field capture still opens deployment',async()=>{
 const {draft,match,boss,soldier}=await volcanoFixture('LARGE');
 const game=draft.state,map=game.battlefield.map;
 assert.deepEqual(game.battlefield.cores,[]);
 assert.equal(map.objects.some(object=>object.type==='CORE'),false);
 assert.equal(game.battlefield.meta.competitiveObjective,'DRAGON_OR_EXHAUSTION');
 const point=game.battlefield.deploymentPoints.find(p=>p.capturable&&p.owner==='NEUTRAL');
 Object.assign(soldier,point.captureTiles[0]);
 VerticalMobilityEngine.syncUnit(soldier,TacticalEngine.tile(map,soldier.x,soldier.y));
 soldier.acted=false;soldier.moved=true;soldier.waited=false;
 await match.room.ctx.storage.put('authoritative-battle-session',draft);
 await send(match.room,match.ws[1],{type:'END_CARD_PHASE'});
 const attack=await send(match.room,match.ws[1],{type:'ATTACK_CORE',unitId:soldier.id,skillId:'slash',coreOwner:'PLAYER'});
 assert.notEqual(attack.state.state.phase,'MATCH_ENDED');
 assert.ok(JSON.stringify(attack.messages).includes('INVALID_CORE_ATTACK_COMMAND'));
 const capture=await send(match.room,match.ws[1],{type:'CAPTURE_POINT',unitId:soldier.id});
 const captured=capture.state.state.battlefield.deploymentPoints.find(p=>p.id===point.id);
 assert.equal(captured.owner,'ENEMY');
 assert.ok(captured.area.some(pos=>DeploymentEngine.canDeploy({stage:{deploymentPoints:[captured]},
   map,units:capture.state.state.units,owner:'ENEMY',...pos})));
 assert.equal(capture.state.state.units.find(u=>u.id===boss.id).alive,true);
});

test('volcano sees reserve characters, not leftovers that cannot redeploy a fighting unit',async()=>{
 const {draft,match}=await volcanoFixture('LARGE');
 const game=draft.state;
 for(const unit of game.units.filter(u=>u.team==='E')){unit.alive=false;unit.hp=0;}
 game.cards[1].zones.hand=['fog_card'];
 game.cards[1].zones.deck=['imperial_swordsman_card'];
 await match.room.ctx.storage.put('authoritative-battle-session',draft);
 const keepingReserve=(await send(match.room,match.ws[1],{type:'END_CARD_PHASE'})).state;
 assert.notEqual(keepingReserve.state.phase,'MATCH_ENDED');
 const next=keepingReserve.state;
 next.cards[1].zones.deck=[];next.cards[1].zones.hand=['fog_card'];
 next.phase='ENEMY_TACTICAL_PHASE';next.activeSeat=1;
 await match.room.ctx.storage.put('authoritative-battle-session',keepingReserve);
 const final=await send(match.room,match.ws[1],{type:'END_TACTICAL_PHASE'});
 assert.equal(final.state.state.phase,'MATCH_ENDED');
 assert.equal(final.state.state.matchEndReason,'BATTLE_EXHAUSTED');
 assert.equal(final.state.state.matchResult,'VICTORY');
});

test('volcano does not credit environmental or neutral dragon deaths to either side',async()=>{
 const {draft,match,boss,soldier}=await volcanoFixture('LARGE');
 const game=draft.state;
 const death=DeathLifecycleEngine.create({stageEvent:()=>{},cardStateFor:()=>null,pushLog:()=>{}});
 boss.hp=0;
 assert.equal(death.finalize(boss,null,{type:'ENVIRONMENT'}),true);
 const replay=DeathLifecycleEngine.create({stageEvent:()=>{},cardStateFor:()=>null,pushLog:()=>{}});
 replay.finalize(boss,soldier,{type:'OLD_CALLBACK'});
 assert.equal(boss.boss.defeatedBy,null,'late direct damage must not change an environment death');
 await match.room.ctx.storage.put('authoritative-battle-session',draft);
 const next=await send(match.room,match.ws[1],{type:'END_CARD_PHASE'});
 assert.notEqual(next.state.state.phase,'MATCH_ENDED');
 assert.equal(next.state.state.matchResult??null,null);
});

for(const partySize of [1,2,3,4])test(`co-op checkpoint: ${partySize} private selections, readiness and authenticated rejoin`,async()=>{
 const service=createService(true);service.env.PVE_COOP_LOBBY_TEST='true';
 const create=await post(service.env,'/v1/rooms',{name:'Host',scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize}});
 assert.equal(create.status,201);
 const {code}=create.data,root=`/v1/rooms/${code}`,players=[create.data];
 const cards=['livia_card','ophi_card','colin_card','seraphina_card'];
 for(let i=1;i<partySize;i++){
   const join=await post(service.env,root+'/join',{name:'Guest '+i});
   assert.equal(join.status,200);assert.equal(join.data.seat,i);players.push(join.data);
 }
 assert.equal((await post(service.env,root+'/join',{name:'Extra'})).data.error,'ROOM_FULL');
 for(const player of players)await openSocket(service,code,player.token);
 const room=service.rooms.get(`ct2:${code}`),serverSockets=room.ctx.getWebSockets();
 const ready=(i,enabled=true)=>room.do.webSocketMessage(serverSockets[i],JSON.stringify({type:'SET_READY',ready:enabled}));
 await ready(0);
 assert.equal(serverSockets[0].sent.at(-1).error,'CHARACTER_REQUIRED');
 assert.equal((await post(service.env,root+'/character',{cardId:'ophi_eagle_card'},players[0].token)).data.error,'INVALID_COOP_CHARACTER');
 assert.equal((await post(service.env,root+'/character',{cardId:'livia_card'},'a'.repeat(64))).status,401);
 assert.equal((await post(service.env,root+'/deck',{cards:Array(20).fill('imperial_swordsman_card')},players[0].token)).data.error,'COOP_CHARACTER_REQUIRED');
 for(let i=0;i<players.length;i++){
   const selected=await post(service.env,root+'/character',{seat:(i+1)%partySize,cardId:cards[i]},players[i].token);
   assert.equal(selected.status,200);assert.equal(selected.data.seat,i);assert.equal(selected.data.ownCharacterCardId,cards[i]);
   await ready(i);
 }
 const session=await post(service.env,root+'/session',{},players.at(-1).token);
 assert.equal(session.data.ownCharacterCardId,cards[partySize-1]);
 assert.equal(session.data.room.bothReady,true);
 assert.equal(session.data.room.phase,'LOBBY');
 assert.deepEqual(session.data.room.seats.map(s=>s.online),Array(partySize).fill(true));
 assert.ok(!JSON.stringify(session.data.room).includes('_card'));
 assert.ok(!JSON.stringify(session.data.room).includes('tokenHash'));
 assert.equal(await room.ctx.storage.get('authoritative-battle-session'),undefined);
 await openSocket(service,code,players.at(-1).token);
 assert.equal(serverSockets.at(-1).reason,'RECONNECTED');
 const rejoined=room.ctx.getWebSockets().at(-1);
 const hello=rejoined.sent.find(m=>m.type==='WELCOME');
 assert.equal(hello.ownCharacterCardId,cards[partySize-1]);assert.equal(hello.seat,partySize-1);
 await room.do.webSocketMessage(rejoined,JSON.stringify({type:'MATCH_COMMAND',envelope:{action:{type:'BEGIN_BATTLE'}}}));
 assert.equal(rejoined.sent.at(-1).error,'COOP_BATTLE_NOT_AVAILABLE');
 const changed=await post(service.env,root+'/character',{cardId:'imperial_mage_card'},players.at(-1).token);
 assert.equal(changed.status,200);
 const latest=await post(service.env,root+'/session',{},players[0].token);
 assert.equal(latest.data.room.bothReady,false);
 assert.ok(latest.data.room.seats.slice(0,-1).every(s=>s.ready===true));
 assert.equal((await post(service.env,root+'/opening',{},players[0].token)).data.error,'OPENING_NOT_STARTED');
});

test('co-op checkpoint does not change production features, off switch or size/seat bounds',async()=>{
 const service=createService(true),create=scenario=>post(service.env,'/v1/rooms',{name:'Host',scenario});
 const scenario={mode:'PVE_COOP',mapSize:'XLARGE',partySize:4};
 assert.equal((await create(scenario)).data.error,'COOP_MATCH_UNAVAILABLE');
 service.env.PVE_COOP_LOBBY_TEST='true';
 for(const invalid of [{mapSize:'SMALL'},{mapSize:'MEDIUM'},{partySize:0},{partySize:5},{partySize:2.5},{seed:1},{partner:'PLAYER'},{partySize:1,partner:'AI'},{aiSeats:2},{humanSeats:0},{humanSeats:1},{humanSeats:4},{humanSeats:2.5},{humanSeats:2,partner:"AI"}]){
   assert.equal((await create({...scenario,...invalid})).data.error,'INVALID_COOP_MATCH');
 }
 assert.equal((await create(scenario)).status,201);
 service.env.PVP_INTERNAL_TACTICAL_TEST='false';
 assert.equal((await create(scenario)).data.error,'COOP_MATCH_UNAVAILABLE');
 const health=await worker.fetch(new Request('https://worker.test/health'),service.env);
 assert.equal((await health.json()).coopMatch,undefined);
});

async function readyCoopBattle(partySize, size='LARGE',partner=null,humanSeats=null,
  cards=['imperial_swordsman_card','ophi_card','colin_card','seraphina_card']){
 const service=createService(true);
 service.env.PVE_COOP_LOBBY_TEST='true';service.env.PVE_COOP_BATTLE_TEST='true';
 const created=await post(service.env,'/v1/rooms',{name:'Host',scenario:{mode:'PVE_COOP',mapSize:size,partySize,...(partner?{partner}:humanSeats?{humanSeats}:{})}});
 assert.equal(created.status,201);
 const root='/v1/rooms/'+created.data.code,players=[created.data];
 for(let seat=1;seat<(humanSeats??(partner==='AI'?1:partySize));seat++)players.push((await post(service.env,root+'/join',{name:'Guest '+seat})).data);
 for(const [seat,player] of players.entries()){
  assert.equal((await post(service.env,root+'/character',{cardId:cards[seat]},player.token)).status,200);
  await openSocket(service,created.data.code,player.token);
 }
 const room=service.rooms.get('ct2:'+created.data.code),ws=room.ctx.getWebSockets();
 for(const socket of ws)await room.do.webSocketMessage(socket,JSON.stringify({type:'SET_READY',ready:true}));
 return {room,ws,players,service,root};
}
for(const count of [1,2,3,4])test(`co-op battle draft runs ${count} authenticated seats through real moves and neutral round`,async()=>{
 const {room,ws,players,service,root}=await readyCoopBattle(count,count>2?'XLARGE':'LARGE');
 const start=await room.ctx.storage.get('authoritative-battle-session');
 assert.ok(start,JSON.stringify(ws.at(-1).sent.slice(-2)));
 assert.equal(start.seatCount,count);assert.equal(start.state.phase,'BATTLEFIELD_READY');
 for(let i=0;i<count;i++){
  const packet=ws[i].sent.findLast(m=>m.type==='PVP_RENDER_SNAPSHOT');
  assert.equal(packet?.seat,i);
 }
 let match=await send(room,ws[0],{type:'BEGIN_BATTLE'});
 assert.equal(match.state.state.phase,'PLAYER_TACTICAL_PHASE');
 for(let i=0;i<count;i++){
  const view=ws[i].sent.findLast(m=>m.type==='MATCH_STATE').match.view;
  assert.equal(view.activeSeat,i);assert.equal(view.seat,i);
  assert.deepEqual(view.units.filter(u=>u.controlled).map(u=>u.id),['party_'+i]);
  assert.equal(view.units.find(u=>u.id==='party_'+((i+1)%count))?.skillCatalog!=null,count===1);
  const actor=view.units.find(u=>u.controlled);
  if(count>1){
   const failed=await send(room,ws[i],{type:'WAIT_UNIT',unitId:'party_'+((i+1)%count)});
   assert.equal(failed.state.revision,match.state.revision);
   assert.equal(ws[i].sent.at(-1).error,'COOP_WRONG_ACTOR');
   const wrong=await send(room,ws[(i+1)%count],{type:'END_TACTICAL_PHASE'});
   assert.equal(wrong.state.revision,match.state.revision);
   assert.equal(ws[(i+1)%count].sent.at(-1).error,'NOT_YOUR_TURN');
  }
  const to=actor.reachableTiles.find(p=>p.x!==actor.x||p.y!==actor.y);
  assert.ok(to);
  match=await send(room,ws[i],{type:'MOVE_UNIT',unitId:actor.id,x:to.x,y:to.y});
  assert.equal(match.state.state.units.find(u=>u.id===actor.id).x,to.x);
  assert.equal(match.state.state.units.find(u=>u.id===actor.id).y,to.y);
  const outcome=await send(room,ws[i],{type:'END_TACTICAL_PHASE'});
  assert.equal(outcome.state.revision,match.state.revision+1,JSON.stringify(ws[i].sent.at(-1)));
  match=outcome;
 }
 // Resident scouts may make first-round contact. Resolve each actual
 // private reaction through its own authenticated seat before asserting the handoff.
 for(let n=0;n<8&&match.state.state.phase==='PVP_REACTION_PENDING';n++){
   const defenderSeat=match.state.state.pendingAttack.coopDefenderSeat;
   const oldRevision=match.state.revision;
   match=await send(room,ws[defenderSeat],{type:'REACT_ATTACK',reaction:'ACCEPT'});
   assert.equal(match.state.revision,oldRevision+1);
 }
 assert.equal(match.state.state.round,2);assert.equal(match.state.state.phase,'PLAYER_TACTICAL_PHASE');
 assert.equal(match.state.state.stageState.coopParty.activeSeat,0);
 const last=players.at(-1);
 await openSocket(service,last.code,last.token);
 assert.equal(ws.at(-1).reason,'RECONNECTED');
 const packet=room.ctx.getWebSockets().at(-1).sent.findLast(m=>m.type==='MATCH_STATE');
 assert.equal(packet.match.revision,match.state.revision);
 assert.deepEqual(packet.match.view.units.filter(u=>u.controlled).map(u=>u.id),['party_'+last.seat]);
 const reconnect=await post(service.env,root+'/opening',{},last.token);
 assert.equal(reconnect.data.match.view.seat,last.seat);
});

function putUnitAt(map,unit,tile){
 assert.ok(tile&&tile.terrain==='HIGH_GROUND'&&!tile.lavaDepth);
 Object.assign(unit,{x:tile.x,y:tile.y,moved:false,acted:false,waited:false});
 VerticalMobilityEngine.syncUnit(unit,tile,{mode:'GROUND'});
}
async function enterMazeBranch(room,ws,session,branch=0){
 const {state}=session,map=state.battlefield.map,actor=state.units.find(u=>u.id==='party_0');
 const wave=state.stageState.encounterState.definitions.filter(d=>d.trigger.type==='TILE_ENTER')[branch];
 const trigger=wave.trigger.tiles;
 const pair=trigger.flatMap(t=>[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>
    ({tile:TacticalEngine.tile(map,t.x+dx,t.y+dy),to:t}))).find(({tile,to})=>
  tile?.terrain==='HIGH_GROUND'&&!tile.lavaDepth&&!trigger.some(p=>p.x===tile.x&&p.y===tile.y)&&
  !TacticalEngine.occupantAt(state.units,tile.x,tile.y)&&!TacticalEngine.occupantAt(state.units,to.x,to.y));
 assert.ok(pair);
 putUnitAt(map,actor,pair.tile);
 await room.ctx.storage.put('authoritative-battle-session',session);
 const moved=(await send(room,ws,{type:'MOVE_UNIT',unitId:actor.id,x:pair.to.x,y:pair.to.y})).state;
 assert.equal(moved.revision,session.revision+1,JSON.stringify(ws.sent.at(-1)));
 assert.ok(moved.state.units.some(u=>u.encounterId===wave.id&&u.alive));
 return moved;
}
async function defeatPortalMob(room,ws,session,targetId,attempt=0){
 const {state}=session,actor=state.units.find(u=>u.id==='party_0');
 const target=state.units.find(u=>u.id===targetId);
 assert.ok(target?.alive);
 const map=state.battlefield.map,options=TacticalEngine.occupiedCells(target)
   .flatMap(({x,y})=>[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>TacticalEngine.tile(map,x+dx,y+dy))).filter(Boolean);
 const place=options.find(t=>{
  if(t.terrain!=='HIGH_GROUND'||t.lavaDepth||TacticalEngine.occupantAt(state.units,t.x,t.y))return false;
  const probe=structuredClone(actor);putUnitAt(map,probe,t);probe.moved=true;
  return TacticalEngine.canTarget(map,probe,target,SkillDatabase.get('slash'),state.environmentState);
 });
 assert.ok(place,target.monsterId);
 putUnitAt(map,actor,place);actor.moved=true;
 // This is a progression fixture, not a solo sword survival benchmark.
 // Preserve real defensive rolls and neutral reactions after giving the
 // runner the same full-health starting condition for each attempt.
 actor.hp=actor.character.combat.hp;
 target.hp=1;state.randomState=1972+attempt*104729;state.pendingMove=null;
 await room.ctx.storage.put('authoritative-battle-session',session);
 const next=(await send(room,ws,{type:'DECLARE_ATTACK',attackerId:actor.id,targetId,skillId:'slash'})).state;
 assert.equal(next.revision,session.revision+1,JSON.stringify(ws.sent.at(-1)));
 // A completed attack now hands off even with only one human. Process
 // each real neutral reaction over the socket before interacting again.
 let settled=next;
 for(let i=0;i<8&&settled.state.phase==='PVP_REACTION_PENDING';i++){
  const prior=settled.revision;
  settled=(await send(room,ws,{type:'REACT_ATTACK',reaction:'ACCEPT'})).state;
  assert.equal(settled.revision,prior+1,JSON.stringify(ws.sent.at(-1)));
 }
 assert.ok(settled.state.matchResult||settled.state.phase==='PLAYER_TACTICAL_PHASE');
 // Real defensive reactions may now change the target's next-round stance.
 // Retry through the same attack command; never force its death.
 if(settled.state.units.find(u=>u.id===targetId)?.alive){
  assert.ok(attempt<5&&!settled.state.matchResult,JSON.stringify({round:settled.state.round,
   monster:target.monsterId,targetHp:settled.state.units.find(u=>u.id===targetId)?.hp,
   events:settled.state.events.slice(-10)}));
  return defeatPortalMob(room,ws,settled,targetId,attempt+1);
 }
 return settled;
}
for(const [branch,size,capacity] of [[0,'LARGE',1],[1,'XLARGE',4]])
test(`co-op maze opens branch ${branch} in a compact ${size} room and rejoins without resetting patrol`,async()=>{
 const {room,ws,players,service,root}=await readyCoopBattle(capacity,size);
 let result=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 const m=result.state.battlefield.map;
 assert.equal(m.width,size==='LARGE'?16:20);
 assert.deepEqual(result.state.battlefield.cores,[]);
 const state=result.state,groups=state.stageState.expedition.branchClearIds;
 const residents=state.units.filter(u=>u.team==='N');
 assert.equal(residents.length,4);
 assert.equal(residents.filter(u=>u.encounterRoute?.kind==='PATROL').length,2);
 assert.equal(residents.filter(u=>u.encounterRoute?.kind==='GUARD').length,2);
 assert.ok(groups.every(group=>!residents.some(u=>u.encounterId===group[2])));
 result=await enterMazeBranch(room,ws[0],result,branch);
 const mobs=result.state.units.filter(u=>u.encounterId===groups[branch][2]);
 assert.equal(mobs.length,capacity>=3?2:1);
 assert.ok(!result.state.units.some(u=>u.encounterId===groups[1-branch][2]));
 assert.equal(result.state.pendingMove,null);
 const player=players.at(-1);
 const opening=await post(service.env,root+'/opening',{},player.token);
 assert.equal(opening.data.match.revision,result.revision);
 assert.equal(opening.data.match.view.expedition.section,'MAZE');
});

test('co-op eight real section commits preserve field gear and pay the red dragon reward once',async()=>{
 const {room,ws}=await readyCoopBattle(1);
 const sock=ws[0],portal={type:'ENTER_EXPEDITION_PORTAL',unitId:'party_0'};
 let cur=(await send(room,sock,{type:'BEGIN_BATTLE'})).state;
 const floorIds=new Set();
 const bossOrder=['lava_stone_giant','basalt_warden','emberroot_colossus','ancient_red_dragon'];
 for(let leg=0;leg<bossOrder.length;leg++){
  const maze=cur.state.battlefield.map,unit=cur.state.units.find(u=>u.id==='party_0');
  assert.equal(cur.state.stageState.expedition.leg,leg);assert.equal(cur.state.stageState.expedition.section,'MAZE');
  floorIds.add(maze.id);
  if(leg===0){
    putUnitAt(maze,unit,TacticalEngine.tile(maze,maze.dungeon.exit.x,maze.dungeon.exit.y));
    await room.ctx.storage.put('authoritative-battle-session',cur);
    const blocked=await send(room,sock,portal);
    assert.equal(blocked.state.revision,cur.revision);assert.equal(sock.sent.at(-1).error,'EXPEDITION_PORTAL_LOCKED');
    const chest=Object.values(cur.state.stageState.expeditionChests).find(c=>c.itemId==='torch');
    putUnitAt(maze,unit,TacticalEngine.tile(maze,chest.x,chest.y));
    // Return to the normal maze entrance after testing the one-use site.
    await room.ctx.storage.put('authoritative-battle-session',cur);
    const open={type:'OPEN_EXPEDITION_CHEST',unitId:unit.id,chestId:chest.id};
    cur=(await send(room,sock,open)).state;
    assert.equal(cur.state.stageState.expeditionChests[chest.id].opened,true);
    assert.ok(cur.state.units[0].inventory.some(p=>p.itemId==='torch'&&!p.owned));
    const repeated=await send(room,sock,open);assert.equal(repeated.state.revision,cur.revision);
  }
  cur=await enterMazeBranch(room,sock,cur,0);
  const [branch,untouched]=cur.state.stageState.expedition.branchClearIds;
  for(let remaining=0;remaining<6;remaining++){
   const target=cur.state.units.find(u=>branch.includes(u.encounterId)&&u.alive);
   if(!target)break;
   cur=await defeatPortalMob(room,sock,cur,target.id);
  }
  assert.ok(cur.state.units.some(u=>untouched.includes(u.encounterId)&&u.alive));
  const runner=cur.state.units.find(u=>u.id==='party_0');
  runner.hp-=5;
  putUnitAt(maze,runner,TacticalEngine.tile(maze,maze.dungeon.exit.x,maze.dungeon.exit.y));
  runner.moved=true;
  await room.ctx.storage.put('authoritative-battle-session',cur);
  const change=await send(room,sock,portal);
  assert.equal(change.state.revision,cur.revision+1,JSON.stringify(sock.sent.at(-1)));
  cur=change.state;
  const arena=cur.state.battlefield.map,chamberUnit=cur.state.units.find(u=>u.id==='party_0');
  const boss=cur.state.units.find(u=>u.boss&&u.alive);
  floorIds.add(arena.id);
  assert.equal(cur.state.stageState.expedition.leg,leg);assert.equal(cur.state.stageState.expedition.section,'ARENA');
  assert.equal(boss.monsterId,bossOrder[leg]);assert.equal(chamberUnit.hp,runner.hp);
  assert.ok(chamberUnit.inventory.some(p=>p.itemId==='torch'&&!p.owned));
  assert.equal(chamberUnit.moved,true);
  assert.equal(cur.state.units.filter(u=>u.team==='N').length,1);
  assert.equal(cur.state.expeditionClearReward,undefined);
  const retry=await send(room,sock,portal,change.envelope.baseRevision,change.envelope.commandId);
  assert.equal(retry.state.revision,cur.revision);assert.equal(sock.sent.at(-1).duplicate,true);
  cur=await defeatPortalMob(room,sock,cur,boss.id);
  if(leg<bossOrder.length-1){
    assert.ok(!cur.state.matchResult);assert.equal(cur.state.expeditionClearReward,undefined);
    putUnitAt(arena,cur.state.units.find(u=>u.id==='party_0'),TacticalEngine.tile(arena,arena.dungeon.exit.x,arena.dungeon.exit.y));
    await room.ctx.storage.put('authoritative-battle-session',cur);
    cur=(await send(room,sock,portal)).state;
  }
 }
 assert.equal(floorIds.size,8);
 assert.equal(cur.state.matchResult,'VICTORY');assert.equal(cur.state.expeditionClearReward.id,'DRAGON_CRYSTAL');
 assert.deepEqual(sock.sent.findLast(f=>f.type==='MATCH_STATE').match.view.expeditionClearReward,cur.state.expeditionClearReward);
});

for(const count of [2,4])test(`co-op AI roster runs ${count-1} server-controlled seats with one real captain and reconnects`,async()=>{
 const {room,ws,players,service,root}=await readyCoopBattle(count,count===4?'XLARGE':'LARGE','AI');
 assert.equal(ws.length,1);
 const {data:view}=await post(service.env,root+'/join',{name:'Guest'});
 assert.equal(view.error,'NOT_JOINABLE');
 const lobby=ws[0].sent.findLast(m=>m.type==='ROOM_STATE').room;
 assert.ok(lobby.bothReady);
 assert.equal(lobby.seats.filter(s=>s?.ai).length,count-1);
 assert.ok(lobby.seats.slice(1).every(s=>s.ready&&s.characterSelected&&!s.online));
 let session=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 assert.equal(session.seatCount,count);
 assert.equal(session.state.units.filter(u=>u.team==='P').length,count);
 const human=()=>session.state.units.find(u=>u.id==='party_0');
 const beforeAi=new Map(session.state.units.filter(u=>u.id!=='party_0').map(u=>[u.id,[u.x,u.y].join(',')]));
 const blocked=await send(room,ws[0],{type:'WAIT_UNIT',unitId:'party_1'});
 assert.equal(blocked.state.revision,session.revision);
 assert.equal(ws[0].sent.at(-1).error,'COOP_WRONG_ACTOR');
 // Start in a genuine camp and use the ordinary legal tactical click route.
 const map=session.state.battlefield.map,units=session.state.units,entry=map.dungeon.chambers[0];
 const best=[...TacticalEngine.reachable(map,units,human())].map(([key])=>{
   const [x,y]=key.split(',').map(Number);return{x,y};
 }).sort((a,b)=>Math.abs(a.x-entry.x)+Math.abs(a.y-entry.y)-Math.abs(b.x-entry.x)-Math.abs(b.y-entry.y)).find(p=>{
   const moved={...human(),...p},roster=units.map(u=>u.id==='party_0'?moved:u);
   return units.some(bot=>bot.id.startsWith('party_')&&bot.id!=='party_0'&&
     TacticalEngine.strategicDestination(map,roster,bot,[moved],TacticalEngine.reachable(map,roster,bot),{goalRadius:1}));
 });
 assert.ok(best);
 session=(await send(room,ws[0],{type:'MOVE_UNIT',unitId:human().id,...best})).state;
 const startRev=session.revision,packetStart=ws[0].sent.length;
 const turn=await send(room,ws[0],{type:'END_TACTICAL_PHASE'});
 session=turn.state;
 // Depending on the generated maze, the legitimately moving captain may
 // bring a patrol into reach. Settle each real prompt before asserting the
 // next round; this test must not assume that guards never get close.
 for(let n=0;n<8&&session.state.phase==='PVP_REACTION_PENDING';n++)
   session=(await send(room,ws[0],{type:'REACT_ATTACK',reaction:'ACCEPT'})).state;
 assert.equal(session.state.round,2,JSON.stringify(ws[0].sent.at(-1)));
 assert.equal(session.state.stageState.coopParty.activeSeat,0);
 const bots=session.receipts.filter(r=>r.seat>0);
 assert.equal(new Set(bots.map(r=>r.seat)).size,count-1);
 assert.ok(bots.some(r=>['MOVE_UNIT','DECLARE_ATTACK'].includes(JSON.parse(r.fingerprint).action.type)));
 assert.ok(session.state.units.some(u=>beforeAi.has(u.id)&&beforeAi.get(u.id)!==[u.x,u.y].join(',')));
 const revisions=ws[0].sent.slice(packetStart).filter(f=>f.type==='MATCH_STATE').map(f=>f.match.revision);
 assert.deepEqual(revisions,Array.from({length:session.revision-startRev},(_,i)=>startRev+i+1));
 assert.equal(ws[0].sent.slice(packetStart).some(f=>f.type==='PVP_RENDER_ERROR'),false);
 const replay=await send(room,ws[0],{type:'END_TACTICAL_PHASE'},turn.envelope.baseRevision,turn.envelope.commandId);
 assert.equal(replay.state.revision,session.revision);
 assert.equal(ws[0].sent.at(-1).duplicate,true);
 await openSocket(service,players[0].code,players[0].token);
 const again=room.ctx.getWebSockets()[0].sent.findLast(f=>f.type==='MATCH_STATE');
 assert.equal(again.match.revision,session.revision);
 assert.deepEqual(again.match.view.units.filter(u=>u.controlled).map(u=>u.id),['party_0']);
});

test('co-op AI waits for the fallen captain between rounds instead of looping or giving away bot control',async()=>{
 const {room,ws}=await readyCoopBattle(2,'LARGE','AI');
 const start=await send(room,ws[0],{type:'BEGIN_BATTLE'});
 const fixture=start.state;
 const fallen=fixture.state.units.find(u=>u.id==='party_0');
 fallen.hp=0;fallen.alive=false;
 await room.ctx.storage.put('authoritative-battle-session',fixture);
 const after=(await send(room,ws[0],{type:'END_TACTICAL_PHASE'})).state;
 assert.equal(after.state.round,fixture.state.round+1);
 assert.equal(after.state.stageState.coopParty.activeSeat,0);
 assert.ok(!after.state.matchResult);
 assert.ok(after.state.units.find(u=>u.id==='party_1').alive);
 const client=ws[0].sent.findLast(f=>f.type==='MATCH_STATE').match;
 assert.equal(client.view.activeSeat,0);
 assert.equal(client.view.coopAiActive,false);
 assert.ok(!client.view.units.some(u=>u.controlled));
});


async function cooperativeContactFixture(){
 const match=await readyCoopBattle(2);
 const {room,ws}=match;
 let session=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 session=await enterMazeBranch(room,ws[0],session);
 const {state}=session,map=state.battlefield.map;
 const scout=state.units.find(u=>u.encounterId==='leg_0_cinder_shore'&&u.alive);
 for(const u of state.units)if(u.team==='N'&&u!==scout)u.alive=false;
 const captain=state.units.find(u=>u.id==='party_0');
 const guard=state.units.find(u=>u.id==='party_1');
 assert.ok(scout);
 // Set up a clean, legitimate contact after a truly triggered encounter.
 // No fake attack or pending record; the neutral turn chooses and reserves it.
 const opposite=TacticalEngine.tile(map,map.dungeon.exit.x,map.dungeon.exit.y);
 Object.assign(captain,{x:opposite.x,y:opposite.y});
 VerticalMobilityEngine.syncUnit(captain,opposite);
 const skill=scout.character.skills.map(id=>SkillDatabase.get(id)).find(s=>s.target==='ENEMY'&&s.weapon);
 const landing=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>TacticalEngine.tile(map,scout.x+dx,scout.y+dy)).find(tile=>{
   if(!tile||!TacticalEngine.canOccupyTerrain(guard,tile)||TacticalEngine.occupantAt(state.units,tile.x,tile.y))return false;
   const probe=structuredClone(guard);Object.assign(probe,{x:tile.x,y:tile.y});
   VerticalMobilityEngine.syncUnit(probe,tile);
   return TacticalEngine.canTarget(map,scout,probe,skill,state.environmentState)&&
      TacticalEngine.canSee(map,probe,scout,state.environmentState);
 });
 assert.ok(landing);
 Object.assign(guard,{x:landing.x,y:landing.y});
 VerticalMobilityEngine.syncUnit(guard,landing);
 state.pendingMove=null;
 await room.ctx.storage.put('authoritative-battle-session',session);
 await send(room,ws[0],{type:'END_TACTICAL_PHASE'});
 const paused=(await send(room,ws[1],{type:'END_TACTICAL_PHASE'})).state;
 assert.equal(paused.state.phase,'PVP_REACTION_PENDING',JSON.stringify(ws[1].sent.at(-1)));
 assert.equal(paused.state.pendingAttack.coopDefenderSeat,1);
 assert.equal(paused.state.pendingAttack.attackerId,scout.id);
 assert.equal(paused.state.units.find(u=>u.id===guard.id).hp,guard.hp);
 assert.equal(room.ctx.storage.alarmTime,paused.state.pendingAttack.deadlineAt);
 return {...match,paused,guard,scout};
}

test('co-op neutral contact pauses for just the attacked human and resumes exactly once after rejoin',async()=>{
 const {room,ws,players,service,root,paused,guard,scout}=await cooperativeContactFixture();
 const original=ws[0].sent.findLast(f=>f.type==='MATCH_STATE').match.view;
 assert.equal(original.activeSeat,1);
 assert.equal(original.reactionOptions,null);assert.equal(original.pendingAttack,null);
 const wrong=await send(room,ws[0],{type:'REACT_ATTACK',reaction:'ACCEPT'});
 assert.equal(wrong.state.revision,paused.revision);
 const internal=await send(room,ws[1],{type:'COOP_AUTO_REACT'});
 assert.equal(internal.state.revision,paused.revision);
 const http=await post(service.env,root+'/opening',{},players[1].token);
 assert.equal(http.data.match.view.reactionOptions.targetId,guard.id);
 await openSocket(service,players[1].code,players[1].token);
 const active=room.ctx.getWebSockets().find(s=>s.deserializeAttachment().seat===1);
 const view=active.sent.findLast(f=>f.type==='MATCH_STATE').match.view;
 assert.equal(view.pendingAttack.attackerId,scout.id);
 assert.equal(view.pendingAttack.deadlineAt,paused.state.pendingAttack.deadlineAt);
 const reaction=view.reactionOptions.defenses.length?
   {type:'REACT_ATTACK',reaction:'DEFENSE',methodId:view.reactionOptions.defenses[0].id}:{type:'REACT_ATTACK',reaction:'ACCEPT'};
 const result=await send(room,active,reaction);
 assert.equal(result.state.state.round,paused.state.round+1,JSON.stringify(active.sent.at(-1)));
 assert.equal(result.state.state.pendingAttack,null);
 assert.equal(result.state.state.coopNeutralRemaining,undefined);
 const repeated=await send(room,active,reaction,result.envelope.baseRevision,result.envelope.commandId);
 assert.deepEqual(repeated.state,result.state);
 assert.equal(active.sent.at(-1).duplicate,true);
});

test('co-op expired neutral reaction uses one canonical automatic response, even if the player is offline',async()=>{
 const {room,ws,paused}=await cooperativeContactFixture();
 paused.state.pendingAttack.deadlineAt=Date.now()-1;
 await room.ctx.storage.put('authoritative-battle-session',paused);
 ws[1].close(1000,'OFFLINE');
 await room.do.alarm();
 const final=await room.ctx.storage.get('authoritative-battle-session');
 assert.equal(final.revision,paused.revision+1);
 assert.equal(final.state.pendingAttack,null);
 assert.equal(final.state.round,paused.state.round+1);
 assert.equal(final.receipts.filter(r=>r.commandId===`coop-timeout-${paused.revision}`).length,1);
 const live=ws[0].sent.findLast(f=>f.type==='MATCH_STATE').match;
 assert.equal(live.revision,final.revision);
 assert.ok(live.view.battleLog.some(e=>e.text.includes('採用自動應對')));
 await room.do.alarm();
 assert.deepEqual(await room.ctx.storage.get('authoritative-battle-session'),final);
});

for(const [partySize,humanSeats] of [[3,2],[4,2],[4,3]])test(`mixed co-op ${humanSeats} humans plus ${partySize-humanSeats} built-in AI`,async()=>{
 const {room,ws,players,root,service}=await readyCoopBattle(partySize,'LARGE',null,humanSeats);
 const health=await worker.fetch(new Request('https://worker.test/health'),service.env);
 assert.equal((await health.json()).coopMixedParty,true);
 let session=await room.ctx.storage.get('authoritative-battle-session');
 assert.ok(session);
 assert.equal(session.seatCount,partySize);
 const lobby=ws[0].sent.filter(f=>f.room).at(-1).room;
 assert.ok(lobby.seats.slice(humanSeats).every(s=>s.ai&&s.ready&&!s.online));
 assert.equal((await post(service.env,root+'/join',{name:'Extra'})).status,409);
 session=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 for(let seat=0;seat<humanSeats;seat++){
   const client=ws[seat].sent.findLast(f=>f.type==='MATCH_STATE');
   assert.equal(client.match.view.activeSeat,seat);
   assert.deepEqual(client.match.view.units.filter(u=>u.controlled).map(u=>u.id),[`party_${seat}`]);
   const rejected=await send(room,ws[seat],{type:'WAIT_UNIT',unitId:`party_${humanSeats}`});
   assert.equal(rejected.state.revision,session.revision);
   assert.equal(ws[seat].sent.at(-1).error,'COOP_WRONG_ACTOR');
   session=(await send(room,ws[seat],{type:'END_TACTICAL_PHASE'})).state;
 }
 for(let i=0;i<8&&session.state.phase==='PVP_REACTION_PENDING';i++){
   const seat=session.state.pendingAttack.coopDefenderSeat;
   assert.ok(seat<humanSeats);
   session=(await send(room,ws[seat],{type:'REACT_ATTACK',reaction:'ACCEPT'})).state;
 }
 assert.equal(session.state.round,2);
 assert.equal(session.state.stageState.coopParty.activeSeat,0);
 assert.deepEqual([...new Set(session.receipts.filter(x=>x.commandId.startsWith('coop-ai-')).map(x=>x.seat))],
   Array.from({length:partySize-humanSeats},(_,i)=>humanSeats+i));
 await openSocket(service,players[1].code,players[1].token);
 const view=room.ctx.getWebSockets().at(-1).sent.findLast(f=>f.type==='MATCH_STATE').match;
 assert.equal(view.revision,session.revision);
 assert.deepEqual(view.view.units.filter(u=>u.controlled).map(u=>u.id),['party_1']);
});

test('co-op room chat broadcasts to players and only explicit captain orders change built-in AI tactics',async()=>{
 const {room,ws,players,service}=await readyCoopBattle(4,'LARGE',null,3);
 const say=(seat,text,id)=>room.do.webSocketMessage(ws[seat],JSON.stringify({type:'ROOM_CHAT',id,text}));
 const storage=room.ctx.storage;
 await say(2,'我們一起守住',1);
 for(const socket of ws)assert.ok(socket.sent.some(f=>f.type==='ROOM_CHAT'&&f.seat===2&&f.text==='我們一起守住'));
 assert.equal((await storage.get('room')).coopAiOrder,undefined);
 await say(1,'/ai 守住',2);
 assert.equal(ws[1].sent.at(-1).error,'COOP_AI_ORDER_CAPTAIN_ONLY');
 assert.equal((await storage.get('room')).coopAiOrder,undefined);
 await say(0,'/ai constructor',3);
 assert.equal(ws[0].sent.at(-1).error,'COOP_AI_ORDER_UNKNOWN');
 let session=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 const before=session.state.units.find(u=>u.id==='party_3'),beforeRevision=session.revision;
 await say(0,'/ai 守住',4);
 assert.equal((await storage.get('room')).coopAiOrder,'HOLD');
 assert.equal((await storage.get('authoritative-battle-session')).revision,beforeRevision);
 assert.ok(ws[2].sent.some(f=>f.type==='ROOM_CHAT'&&f.text==='/ai 守住'));
 for(let seat=0;seat<3;seat++)session=(await send(room,ws[seat],{type:'END_TACTICAL_PHASE'})).state;
 const after=session.state.units.find(u=>u.id==='party_3');
 assert.deepEqual([after.x,after.y],[before.x,before.y]);
 assert.ok(session.receipts.some(r=>r.seat===3&&r.commandId.startsWith('coop-ai-')));
 await openSocket(service,players[1].code,players[1].token);
 const welcome=room.ctx.getWebSockets().at(-1).sent.find(f=>f.type==='WELCOME');
 assert.equal(welcome.room.coopAiOrder,'HOLD');
 assert.equal(welcome.coopAiChatOrders,true);
});

test('captain can send an explicit order with no other human online',async()=>{
 const {room,ws}=await readyCoopBattle(2,'LARGE','AI');
 const say=text=>room.do.webSocketMessage(ws[0],JSON.stringify({type:'ROOM_CHAT',id:1,text}));
 await say('普通聊天');
 assert.equal(ws[0].sent.at(-1).error,'CHAT_PEER_OFFLINE');
 await say('/ai 跟我');
 assert.equal((await room.ctx.storage.get('room')).coopAiOrder,'FOLLOW');
 assert.equal(ws[0].sent.at(-1).type,'ROOM_CHAT');
});

test('co-op Blood Shadow attacks real patrol and Blood Memory opens only for the acting seat',async()=>{
 const {room,ws,players,service}=await readyCoopBattle(2,'LARGE',null,null,['seraphina_card','colin_card']);
 const initial=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 const session=await enterMazeBranch(room,ws[0],initial);
 const {state}=session,map=state.battlefield.map,actor=state.units.find(u=>u.id==='party_0');
 const target=state.units.find(u=>u.team==='N'&&u.alive);
 const controller=TacticalActionController.create({actionState:()=>({map,units:state.units,environmentState:state.environmentState})});
 const pos=map.tiles.find(tile=>{
   if(tile.terrain!=='HIGH_GROUND'||tile.lavaDepth||TacticalEngine.occupantAt(state.units,tile.x,tile.y,actor.id))return false;
   putUnitAt(map,actor,tile);
   for(const facing of ['E','W','N','S']){
     target.facing=facing;
     const landing=controller.bloodShadowLanding(actor,target);
     if(landing&&!landing.lavaDepth&&(landing.x!==actor.x||landing.y!==actor.y))return true;
   }
   return false;
 });
 assert.ok(pos,'find real maze LOS and a different legal rear cell');
 putUnitAt(map,actor,pos);
 const rear=controller.bloodShadowLanding(actor,target);
 assert.ok(rear);
 const targetBefore=target.hp;
 state.pendingMove=null;
 await room.ctx.storage.put('authoritative-battle-session',session);
 await openSocket(service,players[0].code,players[0].token);
 const [host]=room.ctx.getWebSockets().filter(s=>s.deserializeAttachment().seat===0);
 const view=(socket)=>socket.sent.findLast(f=>f.type==='MATCH_STATE').match.view;
 assert.ok(view(host).units.find(u=>u.id===actor.id).bloodShadowOptions.some(o=>o.targetId===target.id));
 assert.equal(view(ws[1]).units.find(u=>u.id===actor.id).bloodShadowOptions,undefined);
 const action={type:'CAST_BLOOD_SHADOW',unitId:actor.id,targetId:target.id,skillId:'seraphina_blood_drain'};
 const cast=await send(room,host,action);
 assert.equal(cast.state.revision,session.revision+1,JSON.stringify(cast.messages.at(-1)));
 const newActor=cast.state.state.units.find(u=>u.id===actor.id);
 assert.deepEqual([newActor.x,newActor.y],[rear.x,rear.y]);
 assert.ok(cast.state.state.units.find(u=>u.id===target.id).hp<targetBefore);
 assert.ok(view(host).battleLog.some(row=>row.text.includes('血影瞬襲')));
 const memory=view(host).bloodMemoryChoice;
 assert.ok(memory?.options.length>0);
 assert.equal(view(ws[1]).bloodMemoryChoice,null);
 const replay=await send(room,host,action,cast.envelope.baseRevision,cast.envelope.commandId);
 assert.equal(replay.state.revision,cast.state.revision);
 assert.equal(host.sent.at(-1).duplicate,true);
 const forged=await send(room,ws[1],{type:'CHOOSE_BLOOD_MEMORY',unitId:actor.id,skillId:null});
 assert.equal(forged.state.revision,cast.state.revision);
 assert.equal(ws[1].sent.at(-1).error,'NOT_YOUR_TURN');
 const early=await send(room,host,{type:'END_TACTICAL_PHASE'});
 assert.equal(early.state.revision,cast.state.revision);
 const reopened=await post(service.env,'/v1/rooms/'+players[0].code+'/opening',{},players[0].token);
 assert.deepEqual(reopened.data.match.view.bloodMemoryChoice,memory);
 const selected=await send(room,host,{type:'CHOOSE_BLOOD_MEMORY',unitId:actor.id,skillId:memory.options[0].id});
 assert.equal(selected.state.revision,cast.state.revision+1,JSON.stringify(selected.messages.at(-1)));
 assert.equal(selected.state.state.pendingBloodMemoryChoice,null);
 assert.ok(selected.state.state.units.find(u=>u.id===actor.id).grantedSkills.some(g=>g.skillId===memory.options[0].id));
 const guestColin=view(ws[1]).units.find(u=>u.id==='party_1');
 assert.deepEqual(guestColin.shieldBoardOptions,[]);
 assert.deepEqual(guestColin.transportOptions,[]);
 assert.deepEqual(guestColin.itemTransferTargets,[]);
});

test('co-op generated companion hand is private and deploys over authenticated WebSocket after reconnect',async()=>{
 const {room,ws,players,service}=await readyCoopBattle(2,'LARGE',null,null,['viola_card','ophi_card']);
 let current=(await send(room,ws[0],{type:'BEGIN_BATTLE'})).state;
 const view=socket=>socket.sent.findLast(packet=>packet.type==='MATCH_STATE').match.view;
 assert.deepEqual(view(ws[0]).own.hand,[{id:'felguard_card'},{id:'felguard_card'}]);
 assert.deepEqual(view(ws[1]).own.hand,[{id:'ophi_eagle_card'}]);
 assert.equal(view(ws[1]).deployableTiles.length,0);
 const tile=view(ws[0]).deployableTiles[0];
 assert.ok(tile);
 current=(await send(room,ws[0],{type:'DEPLOY_CARD',cardId:'felguard_card',...tile})).state;
 assert.deepEqual(view(ws[0]).own.hand,[{id:'felguard_card'}]);
 assert.equal(view(ws[0]).own.crystals,1);
 const felguard=current.state.units.find(unit=>unit.character.id==='felguard');
 assert.ok(felguard&&felguard.summonerId==='party_0');
 await openSocket(service,players[0].code,players[0].token);
 const rejoined=room.ctx.getWebSockets().find(s=>s.deserializeAttachment().seat===0);
 assert.notEqual(rejoined,ws[0]);
 assert.deepEqual(view(rejoined).own.hand,[{id:'felguard_card'}]);
 assert.ok(view(rejoined).units.find(unit=>unit.id===felguard.id)?.controlled);
 await send(room,rejoined,{type:'END_TACTICAL_PHASE'});
 const eagleTile=view(ws[1]).deployableTiles[0];
 assert.ok(eagleTile);
 current=(await send(room,ws[1],{type:'DEPLOY_CARD',cardId:'ophi_eagle_card',...eagleTile})).state;
 const eagle=current.state.units.find(unit=>unit.character.id==='ophi_eagle');
 assert.ok(eagle&&eagle.ownerUnitId==='party_1');
 assert.equal(view(ws[1]).units.find(unit=>unit.id===eagle.id)?.controlled,true);
 assert.equal(view(rejoined).units.find(unit=>unit.id===eagle.id)?.controlled,false);
 assert.equal(current.seatCount,2);
});

test('Durable Object retains card reaction on restart, defends once or passes on alarm, then continues original phase',async()=>{
 const pair=await createReadyRoom(true);await prepare(pair);
 await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
 const key='authoritative-battle-session',draft=await pair.room.ctx.storage.get(key),g=draft.state;
 const map=g.battlefield.map,point=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0});map.objects=[];
 const center={x:Math.min(map.width-2,point.x+2),y:point.y};
 withCanonicalEngines(g,e=>{
  for(const [id,team,tile] of [['caster','P',point],['target','E',center]]){
    const unit=e.unitRuntime.create({id,team,characterId:'imperial_swordsman',...tile,map,cores:g.battlefield.cores});
    delete unit._runtimeMap; g.units.push(unit);
  }
 });
 g.cards[0].zones.hand.push('starfall_card','starfall_card');g.cards[0].crystals=20;
 g.cards[1].active=false;g.cards[1].crystals=6;g.cards[1].zones.hand.push('magic_field_card','magic_field_card');
 await pair.room.ctx.storage.put(key,draft);
 const action={type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:center.x,y:center.y};
 const pending=await send(pair.room,pair.ws[0],action);
 assert.ok(pending.state.state.pendingCardReaction.deadlineAt>Date.now());
 assert.equal(pair.room.ctx.storage.alarmTime,pending.state.state.pendingCardReaction.deadlineAt);
 assert.equal(pending.state.state.phase,draft.state.phase);
 assert.equal(pending.state.state.activeSeat,0);
 const snapshot=pair.ws[1].sent.findLast(m=>m.type==='MATCH_STATE').match.view.cardReaction;
 assert.equal(snapshot.options[0].cardId,'magic_field_card');
 const attacker=pair.ws[0].sent.findLast(m=>m.type==='MATCH_STATE').match.view.cardReaction;
 assert.equal(attacker.options,undefined);
 const repeat=await send(pair.room,pair.ws[0],action,pending.envelope.baseRevision,pending.envelope.commandId);
 assert.equal(repeat.state.revision,pending.state.revision);
 const wrong=await send(pair.room,pair.ws[0],{type:'REACT_CARD',pass:true});assert.equal(wrong.state.revision,pending.state.revision);
 const restart=new PvpRoom(pair.room.ctx,pair.service.env);
 pair.room.do=restart;
 const tile=snapshot.options[0].tiles.find(t=>t.x===center.x&&t.y===center.y)||snapshot.options[0].tiles[0];
 const react={type:'REACT_CARD',cardId:'magic_field_card',x:tile.x,y:tile.y};
 const done=await send(pair.room,pair.ws[1],react);
 assert.equal(done.state.state.pendingCardReaction,null);assert.equal(done.state.state.cards[1].crystals,0);
 assert.equal(done.state.state.cards[1].zones.discard.filter(id=>id==='magic_field_card').length,1);
 const dup=await send(pair.room,pair.ws[1],react,done.envelope.baseRevision,done.envelope.commandId);
 assert.equal(dup.state.revision,done.state.revision);
 // With a second copy but no saved crystals, the next hostile card cannot offer a second reaction.
 const later=await pair.room.ctx.storage.get(key);
 later.state.round+=3; // expiry removes shield coverage; keep the attacker card phase for this isolated fixture
 await pair.room.ctx.storage.put(key,later);
 const second=await send(pair.room,pair.ws[0],action);
 assert.equal(second.state.state.pendingCardReaction,null);
 assert.equal(second.state.revision,later.revision+1);
 // Use a pristine second room so the previous meteor's terrain and HP effects
 // cannot influence formation of the timeout window.
 const timeoutPair=await createReadyRoom(true);await prepare(timeoutPair);
 await send(timeoutPair.room,timeoutPair.ws[0],{type:'BEGIN_BATTLE'});
 const next=await timeoutPair.room.ctx.storage.get(key),world=next.state,newMap=world.battlefield.map;
 const newPoint=world.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 for(const t of newMap.tiles)Object.assign(t,{terrain:'PLAIN',elevation:0});newMap.objects=[];
 const newCenter={x:Math.min(newMap.width-2,newPoint.x+2),y:newPoint.y};
 withCanonicalEngines(world,e=>{
  for(const [id,team,tile] of [['timeout-caster','P',newPoint],['timeout-target','E',newCenter]]){
    const unit=e.unitRuntime.create({id,team,characterId:'imperial_swordsman',...tile,map:newMap,cores:world.battlefield.cores});
    delete unit._runtimeMap;world.units.push(unit);
  }
 });
 world.cards[0].zones.hand.push('starfall_card');world.cards[0].crystals=10;
 world.cards[1].active=false;world.cards[1].crystals=6;world.cards[1].zones.hand.push('magic_field_card');
 await timeoutPair.room.ctx.storage.put(key,next);
 const waiting=await send(timeoutPair.room,timeoutPair.ws[0],{type:'PLAY_TARGET_CARD',cardId:'starfall_card',...newCenter});
 assert.ok(waiting.state.state.pendingCardReaction);
 waiting.state.state.pendingCardReaction.deadlineAt=Date.now()-1;
 await timeoutPair.room.ctx.storage.put(key,waiting.state);
 const timerRoom=new PvpRoom(timeoutPair.room.ctx,timeoutPair.service.env);
 await timerRoom.alarm();
 const timed=await timeoutPair.room.ctx.storage.get(key);
 assert.equal(timed.state.pendingCardReaction,null);assert.equal(timed.revision,waiting.state.revision+1);
 assert.equal(timed.state.cards[1].crystals,6,'timeout did not charge reaction');
 assert.ok(timed.state.cards[1].zones.hand.includes('magic_field_card'));
});

for(const serverSeed of [3931485688,2527141997]){
 test('formerly rejected shared-route seed '+serverSeed+' finishes both Worker opening decisions',async()=>{
   const pair=await createReadyRoom(true,null,serverSeed);
   const initial=await pair.room.ctx.storage.get('authoritative-battle-session');
   assert.equal(initial.state.serverMapSeed,serverSeed);
   const first=await send(pair.room,pair.ws[0],{type:'KEEP_OPENING_HAND'});
   assert.equal(first.state.revision,1);assert.deepEqual(first.state.state.pendingSeats,[1]);
   const second=await send(pair.room,pair.ws[1],{type:'KEEP_OPENING_HAND'});
   assert.equal(second.state.revision,2,JSON.stringify(second.messages.filter(m=>m.type==='ERROR')));
   assert.equal(second.state.state.phase,'BATTLEFIELD_READY');
   assert.equal(second.state.state.battlefield.meta.seed,serverSeed);
   assert.equal(second.state.state.battlefield.meta.validation,'PASS');
   assert.ok(pair.ws[1].sent.some(m=>m.type==='MATCH_ACK'&&m.commandId===second.envelope.commandId));
   const begin=await send(pair.room,pair.ws[0],{type:'BEGIN_BATTLE'});
   assert.equal(begin.state.state.phase,'PLAYER_CARD_PHASE');
   assert.equal(begin.state.revision,3);
 });
}