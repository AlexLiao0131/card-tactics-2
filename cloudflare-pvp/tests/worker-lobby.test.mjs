import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';

const here=path.dirname(fileURLToPath(import.meta.url));
const sourcePath=path.resolve(here,'../src/worker.mjs');
const targetPath=path.resolve(here,'../src/.worker-test-runtime.mjs');
const src=await fs.readFile(sourcePath,'utf-8');
await fs.writeFile(targetPath,src.replace("import { DurableObject } from 'cloudflare:workers';",`class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env;}}`));
let mod;
try {mod=await import(pathToFileURL(targetPath));} finally {await fs.unlink(targetPath).catch(()=>{});}
const {PvpRoom,default:worker}=mod;
const NativeResponse=globalThis.Response;
class Socket {
  constructor(){this.readyState=1;this.sent=[];this.attachment=null;}
  close(code,reason){this.readyState=3;this.code=code;this.reason=reason;}
  send(data){if(this.readyState===1)this.sent.push(JSON.parse(data));}
  serializeAttachment(a){this.attachment=structuredClone(a);}
  deserializeAttachment(){return this.attachment;}
}
globalThis.WebSocketPair=class WebSocketPair {constructor(){this[0]=new Socket;this[1]=new Socket;}};
globalThis.WebSocket={OPEN:1};
globalThis.Response=class Response extends NativeResponse {
  constructor(body,init){
    if(init?.status===101){return {status:101,ok:true,webSocket:init.webSocket};}
    super(body,init);
  }
};
if(!globalThis.crypto)globalThis.crypto=crypto.webcrypto;

class Store {
  data=new Map();alarmAt=0;lock=Promise.resolve();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async delete(k){this.data.delete(k);}
  async deleteAll(){this.data.clear();}
  transaction(fn){
    const operation=this.lock.then(()=>fn(this));
    this.lock=operation.catch(()=>{});
    return operation;
  }
  async setAlarm(t){this.alarmAt=t;}
}
class Ctx {
  constructor(){this.storage=new Store();this.sockets=[];}
  getWebSockets(){return this.sockets.filter(s=>s.readyState===1);}
  acceptWebSocket(ws){this.sockets.push(ws);}
}
function service(){
 const rooms=new Map();
 const ns={idFromName:x=>x,get(key){if(!rooms.has(key)) {const ctx=new Ctx();rooms.set(key,{ctx,do:new PvpRoom(ctx,{})});}const entry=rooms.get(key);return {fetch:(url,options)=>entry.do.fetch(new Request(url,options))};}};
 return {env:{APP_ORIGIN:'https://alexliao0131.github.io',ROOMS:ns},rooms};
}
const origin='https://alexliao0131.github.io';
async function post(env,url,obj={},token='',site=origin){return worker.fetch(new Request('https://worker.example'+url,{method:'POST',headers:{Origin:site,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(obj)}),env)};
async function socket(env,code,ticket){return worker.fetch(new Request(`https://worker.example/v1/rooms/${code}/socket?ticket=${ticket}`,{headers:{Origin:origin,Upgrade:'websocket'}}),env)};

test('HTTP room lifecycle, credentials, tickets and WS readiness',async()=>{
 const {env,rooms}=service();
 const created=await post(env,'/v1/rooms',{name:' Host '});
 assert.equal(created.status,201);
 assert.equal(created.headers.get('Access-Control-Allow-Origin'),origin);
 const host=await created.json();
 assert.match(host.code,/^[A-HJ-NP-Z2-9]{8}$/);
 assert.match(host.token,/^[0-9a-f]{64}$/);
 const room=rooms.get(`ct2:${host.code}`);
 assert.ok(room.ctx.storage.alarmAt>0);
 const a=await post(env,`/v1/rooms/${host.code}/session`,{},host.token);
 assert.equal((await a.json()).seat,0);
 const noAuth=await post(env,`/v1/rooms/${host.code}/session`,{},'f'.repeat(64));
 assert.equal(noAuth.status,401);
 assert.equal(noAuth.headers.get('Access-Control-Allow-Origin'),origin);
 const joined=await post(env,`/v1/rooms/${host.code}/join`,{name:'Guest'});
 assert.equal(joined.status,200);
 const guest=await joined.json();
 const third=await post(env,`/v1/rooms/${host.code}/join`,{name:'Third'});
 assert.equal(third.status,409);
 const ticketA=await (await post(env,`/v1/rooms/${host.code}/ticket`,{},host.token)).json();
 const wsa=await socket(env,host.code,ticketA.ticket);
 assert.equal(wsa.status,101);
 const wsA=room.ctx.getWebSockets()[0];
 assert.equal(wsA.sent[0].type,'WELCOME');
 const replay=await socket(env,host.code,ticketA.ticket);
 assert.equal(replay.status,401);
 const ticketB=await (await post(env,`/v1/rooms/${host.code}/ticket`,{},guest.token)).json();
 assert.equal((await socket(env,host.code,ticketB.ticket)).status,101);
 const wsB=room.ctx.getWebSockets()[1];
 assert.equal(wsA.sent.at(-1).room.seats[1].online,true);
 await room.do.webSocketMessage(wsA,JSON.stringify({type:'SET_READY',ready:true}));
 assert.equal(wsA.sent.at(-1).error,'DECK_REQUIRED');
 const deckA=['livia_card',...Array(19).fill('imperial_swordsman_card')];
 const deckB=['ophi_card',...Array(19).fill('imperial_archer_card')];
 assert.equal((await post(env,`/v1/rooms/${host.code}/deck`,{cards:deckA},host.token)).status,200);
 assert.equal((await post(env,`/v1/rooms/${host.code}/deck`,{cards:deckB},guest.token)).status,200);
 await room.do.webSocketMessage(wsA,JSON.stringify({type:'SET_READY',ready:true}));
 await room.do.webSocketMessage(wsB,JSON.stringify({type:'SET_READY',ready:true}));
 assert.equal(wsB.sent.findLast(msg=>msg.room?.bothReady!==undefined).room.bothReady,true);
 assert.equal(wsA.sent.findLast(msg=>msg.room?.bothReady!==undefined).room.bothReady,true);
 const ver=wsB.sent.findLast(msg=>msg.room?.bothReady!==undefined).room.version;
 await room.do.webSocketMessage(wsA,JSON.stringify({type:'GAME_MOVE',to:{x:0,y:0}}));
 assert.equal(wsA.sent.at(-1).error,'TACTICAL_GAME_CORE_NOT_READY');
 assert.equal((await room.ctx.storage.get('room')).version,ver);
 await room.do.webSocketMessage(wsA,JSON.stringify({type:'SET_READY',ready:'true'}));
 // Once both decks are locked and the match starts, SET_READY is no longer a lobby operation.
 assert.equal(wsA.sent.at(-1).error,'BAD_SEAT');
 // Hibernated DO reconstructs with same persistent storage and socket attachments.
 room.do = new PvpRoom(room.ctx,{});
 const recovered = await post(env,`/v1/rooms/${host.code}/session`,{},host.token);
 assert.equal((await recovered.json()).room.bothReady,true);
 // Duplicate session kicks old socket and keeps seat authoritative.
 const again=await (await post(env,`/v1/rooms/${host.code}/ticket`,{},host.token)).json();
 assert.equal((await socket(env,host.code,again.ticket)).status,101);
 assert.equal(wsA.code,4001);
 assert.equal(room.ctx.getWebSockets().length,2);
});

test('room isolation, origin restriction, 404 and expiry',async()=>{
 const {env,rooms}=service();
 const denied=await post(env,'/v1/rooms',{name:'x'},'','https://evil.example');
 assert.equal(denied.status,403);
 const wrong=await post(env,'/v1/rooms/ABCDEFGH/join',{name:'A'});
 assert.equal(wrong.status,404);
 const first=await(await post(env,'/v1/rooms',{name:'A'})).json();
 const second=await(await post(env,'/v1/rooms',{name:'B'})).json();
 assert.notEqual(first.code,second.code);
 const room=rooms.get(`ct2:${first.code}`);
 const state=await room.ctx.storage.get('room');
 state.expiresAt=0;await room.ctx.storage.put('room',state);
 const gone=await post(env,`/v1/rooms/${first.code}/session`,{},first.token);
 assert.equal(gone.status,410);
 assert.equal(room.ctx.storage.data.size,0);
 const alive=await post(env,`/v1/rooms/${second.code}/session`,{},second.token);
 assert.equal(alive.status,200);
});

test('racing joins never overwrite the one available second seat',async()=>{
 const {env}=service();
 const host=await(await post(env,'/v1/rooms',{name:'Host'})).json();
 const attempts=await Promise.all(Array.from({length:8},(_,i)=>post(env,`/v1/rooms/${host.code}/join`,{name:`Guest${i}`})));
 assert.equal(attempts.filter(x=>x.status===200).length,1);
 assert.equal(attempts.filter(x=>x.status===409).length,7);
 const state=await(await post(env,`/v1/rooms/${host.code}/session`,{},host.token)).json();
 assert.equal(state.room.seats.filter(Boolean).length,2);
});

test('room chat only reaches its two authenticated seats without touching battle/storage',async()=>{
 const {env,rooms}=service();
 const host=await(await post(env,'/v1/rooms',{name:'Host'})).json();
 const guest=await(await post(env,`/v1/rooms/${host.code}/join`,{name:'Guest'})).json();
 const outsider=await(await post(env,'/v1/rooms',{name:'Other room'})).json();
 const connect=async player=>{
   const p=`/v1/rooms/${player.code}/ticket`;
   const t=await(await post(env,p,{},player.token)).json();
   assert.equal((await socket(env,player.code,t.ticket)).status,101);
   return rooms.get(`ct2:${player.code}`).ctx.getWebSockets().at(-1);
 };
 const firstRoom=rooms.get(`ct2:${host.code}`), wsA=await connect(host), third=await connect(outsider);
 const send=(ws,id,text,extra={})=>firstRoom.do.webSocketMessage(ws,
   JSON.stringify({type:'ROOM_CHAT',id,text,...extra}));
 assert.equal(wsA.sent[0].chatVersion,1);
 assert.equal(wsA.sent[0].roomStickers,true);
 await send(wsA,1,'還沒進房');
 assert.deepEqual(wsA.sent.at(-1),{type:'ROOM_CHAT_ERROR',id:1,error:'CHAT_PEER_OFFLINE'});
 const wsB=await connect({...guest,code:host.code});

 // Simulate a hibernation wake before messages: only trusted app attachments remain.
 firstRoom.do=new PvpRoom(firstRoom.ctx,{});
 const saved=firstRoom.ctx.storage;
 const before=structuredClone(saved.data), thirdCount=third.sent.length;
 let reads=0,writes=0;
 const get=saved.get.bind(saved), put=saved.put.bind(saved);
 saved.get=async(...args)=>{reads++;return get(...args);};
 saved.put=async(...args)=>{writes++;return put(...args);};
 await send(wsA,2,'  <b>好棋</b>\n🙂  ',{seat:1,room:outsider.code});
 const frame={type:'ROOM_CHAT',seat:0,text:'<b>好棋</b> 🙂'};
 assert.deepEqual(wsA.sent.at(-1),{...frame,id:2});
 assert.deepEqual(wsB.sent.at(-1),frame);
 assert.equal(third.sent.length,thirdCount);
 const opponentCount=wsB.sent.length;
 await send(wsA,3,'洗版');
 assert.equal(wsA.sent.at(-1).error,'CHAT_RATE_LIMIT');
 await send(wsA,4,'x'.repeat(161));
 assert.equal(wsA.sent.at(-1).error,'CHAT_TEXT_INVALID');
 assert.equal(wsB.sent.length,opponentCount);
 await send(wsB,1,'你也是');
 assert.deepEqual(wsA.sent.at(-1),{type:'ROOM_CHAT',seat:1,text:'你也是'});
 // Sticker IDs share delivery, cooldown and isolation with plain text.
 const sticker=(ws,id,stickerId,extra={})=>firstRoom.do.webSocketMessage(ws,
   JSON.stringify({type:'ROOM_CHAT',id,stickerId,...extra}));
 await sticker(wsB,2,'livia_nice');
 assert.equal(wsB.sent.at(-1).error,'CHAT_RATE_LIMIT');
 firstRoom.do=new PvpRoom(firstRoom.ctx,{});
 for(const invalid of ['https://example.test/a.webp','__proto__','toString',['livia_nice']]){
   await sticker(wsB,3,invalid);
   assert.equal(wsB.sent.at(-1).error,'CHAT_STICKER_INVALID');
 }
 await sticker(wsB,4,'livia_nice',{text:'/ai 守住'});
 assert.equal(wsB.sent.at(-1).error,'CHAT_STICKER_INVALID');
 await sticker(wsB,5,'livia_nice',{seat:0,room:outsider.code});
 const stickerFrame={type:'ROOM_CHAT',seat:1,stickerId:'livia_nice',text:'漂亮！'};
 assert.deepEqual(wsA.sent.at(-1),stickerFrame);
 assert.deepEqual(wsB.sent.at(-1),{...stickerFrame,id:5});
 assert.equal(third.sent.length,thirdCount);
 const expired=new Socket();
 expired.serializeAttachment({seat:0,expiresAt:0});
 await send(expired,5,'不該出現');
 assert.equal(expired.sent.at(-1).error,'CHAT_SESSION_EXPIRED');
 assert.deepEqual(saved.data,before);
 assert.equal(reads,0);assert.equal(writes,0);
});

test('game command errors stay private unless their own seat explicitly enables sanitized sharing',async()=>{
 const {env,rooms}=service();
 const host=await(await post(env,'/v1/rooms',{name:'Host'})).json(), prefix=`/v1/rooms/${host.code}`;
 const guest=await(await post(env,prefix+'/join',{name:'Guest'})).json();
 const entry=rooms.get(`ct2:${host.code}`);
 const connect=async p=>{
  const t=await(await post(env,prefix+'/ticket',{},p.token)).json();
  assert.equal((await socket(env,host.code,t.ticket)).status,101);
  return entry.ctx.getWebSockets().at(-1);
 };
 const a=await connect(host),b=await connect(guest);
 assert.equal(a.sent[0].roomErrorSharing,true);
 const send=(ws,payload)=>entry.do.webSocketMessage(ws,JSON.stringify(payload));
 for(const p of [host,guest])
   assert.equal((await post(env,prefix+'/deck',{cards:Array(20).fill('imperial_swordsman_card')},p.token)).status,200);
 await send(a,{type:'SET_READY',ready:true});await send(b,{type:'SET_READY',ready:true});
 const original=await entry.ctx.storage.get('authoritative-battle-session');
 original.state.round=4;
 await entry.ctx.storage.put('authoritative-battle-session',original);
 const failure=(id)=>({type:'MATCH_COMMAND',envelope:{protocol:'ct2-command-v1',baseRevision:100,commandId:id,
   action:{type:'CAST_MAP_SKILL',skillId:'avreshi_starfall',unitId:'private-actor',x:5,y:6}}});
 await send(a,failure('room-test-01'));
 assert.deepEqual(a.sent.at(-1),{type:'ERROR',error:'STALE_REVISION',matchCommand:true,commandId:'room-test-01'});
 assert.equal(b.sent.some(p=>p.type==='ROOM_COMMAND_ERROR_REPORT'),false);
 await send(a,{type:'SET_ROOM_ERROR_SHARING',enabled:true});
 // Hibernation can rebuild the instance; the explicit opt-in stays on this socket.
 entry.do=new PvpRoom(entry.ctx,{});
 await send(a,failure('room-test-02'));
 assert.deepEqual(b.sent.at(-1),{type:'ROOM_COMMAND_ERROR_REPORT',seat:0,round:4,error:'STALE_REVISION'});
 await send(a,failure('room-test-03'));
 assert.equal(b.sent.filter(p=>p.type==='ROOM_COMMAND_ERROR_REPORT').length,1);
 await send(a,{type:'SET_ROOM_ERROR_SHARING',enabled:false});
 assert.equal(a.deserializeAttachment().shareCommandErrors,false);
 await send(b,failure('room-test-04'));
 assert.equal(a.sent.some(p=>p.type==='ROOM_COMMAND_ERROR_REPORT'),false,'the other seat never opted in');
 assert.deepEqual(await entry.ctx.storage.get('authoritative-battle-session'),original);
});
