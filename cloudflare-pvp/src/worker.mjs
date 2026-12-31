/* Cloudflare Workers + SQLite Durable Objects: authenticated lobby, private
 * decks, canonical opening hands, and server-generated battlefield. Tactical
 * commands remain DISABLED by default. PVP_INTERNAL_TACTICAL_TEST is an
 * isolated test switch, not a production-ready 1v1 release.
 */
import { MapGenerator } from '../../js/map-generator.js';
import { DurableObject } from 'cloudflare:workers';
import {
  PROTOCOL, normalizeCode, normalizeName, createRoom,
  joinRoom, seatForToken, setReady, markDeckSubmitted, roomView,
  isCoopRoom, hasRoomSeat, allReady, setPartyCharacter
} from './room-model.mjs';
import { validateOfficialDeck } from './canonical-deck-rules.mjs';
import { CardDatabase } from '../../js/card-database.js';
import { ItemInventoryEngine } from '../../js/item-inventory-engine.js';
import { createOpeningGame, openingGameCore } from './pvp-match-core.mjs';
import { pvpAuthoritativeMatchCore } from './pvp-authoritative-match-core.mjs';
import { cooperativeTacticalCore,initializeCooperativeBattle,advanceCooperativeAiTurns,commitCooperativeReactionTimeout } from './pvp-coop-room-core.mjs';
import { rendererEnvelopeForSeat } from './pvp-render-snapshot-transport.mjs';
import { createRenderUpdate } from '../../js/pvp-render-delta.js';
import { createAuthoritySession, commitAuthorityCommand, projectAuthoritySession }
  from './battle-authority.mjs';
import { BATTLE_STORAGE_KEY } from './battle-store.mjs';
import { PvpCommandError, PVP_COMMAND_PROTOCOL } from '../../shared/pvp-command-contract.mjs';

import { analyticsRoute, isAnalyticsPath, isAnalyticsObject, analyticsObjectRequest, analyticsObjectAlarm, createRoomActivityPublisher, analyticsEnabled, soloUsageRoute, SOLO_USAGE_PATH } from './player-analytics.mjs';

import { PVP_ROOM_CHAT_VERSION, normalizePvpRoomChat, pvpRoomStickerLabel, readCoopChatOrder, roomCommandErrorCode } from '../../shared/pvp-room-chat.mjs';

// One short frame per seat per second; no background timers or database writes.
const ROOM_CHAT_INTERVAL_MS = 1000;
const COOP_REACTION_WINDOW_MS = 45_000;
const coopReaction=state=>state?.pendingAttack?.kind==='COOP_NEUTRAL'&&state.pendingAttack;
const cardReaction=state=>state?.pendingCardReaction;
const CARD_REACTION_WINDOW_MS=45000;
export function commitCardReactionTimeout(session,now){
  const pending=cardReaction(session?.state);
  if(!pending||!Number.isFinite(pending.deadlineAt)||pending.deadlineAt>now)return null;
  return commitAuthorityCommand({session,core:pvpAuthoritativeMatchCore,seat:pending.defendingSeat,envelope:{
    protocol:PVP_COMMAND_PROTOCOL,baseRevision:session.revision,commandId:`card-timeout-${session.revision}`,
    action:{type:'REACT_CARD',pass:true}}}).nextSession;
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HEX_SIZE = 32;
// Item submission contains a whole official 20-card deck and its prepared slots.
const MAX_BODY_BYTES = 16384;
const TICKET_MS = 45_000;
const textEncoder = new TextEncoder();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
});
const failure = (code, status = 400, headers = {}) => json({ ok: false, error: code }, status, headers);
function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(HEX_SIZE)), b => b.toString(16).padStart(2, '0')).join('');
}
function roomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}
async function sha256(raw) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(raw));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
async function bodyJson(request) {
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) throw Error('BODY_TOO_LARGE');
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) throw Error('BODY_TOO_LARGE');
  try { return JSON.parse(body); } catch { throw Error('BAD_JSON'); }
}
// Private checkpoint only. Never advertise a playable co-op match through /health.
const coopLobbyEnabled=env=>env?.PVE_COOP_LOBBY_TEST==='true' && env?.PVP_INTERNAL_TACTICAL_TEST==='true';
const coopBattleEnabled=env=>coopLobbyEnabled(env)&&env?.PVE_COOP_BATTLE_TEST==='true';
function bearer(request) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  return match?.[1] || null;
}
function originHeaders(origin, allowed) {
  return origin && origin === allowed ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin'
  } : { 'Vary': 'Origin' };
}

export default {
  async fetch(request, env) {
    if(isAnalyticsPath(new URL(request.url).pathname))return analyticsRoute(request,env);
    const origin = request.headers.get('Origin');
    const allowed = env.APP_ORIGIN || 'https://alexliao0131.github.io';
    const headers = originHeaders(origin, allowed);
    const reject = (code, status=400) => failure(code, status, headers);
    // No CORS wildcard and no cross-site room operation from unknown browser origins.
    if (origin && origin !== allowed) return reject('ORIGIN_FORBIDDEN', 403);
    if (new URL(request.url).pathname===SOLO_USAGE_PATH)return soloUsageRoute(request,env,allowed,headers);
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'GET' && path === '/health') return json({ok: true, protocol: PROTOCOL,cardCatalogVersion:CardDatabase.catalogVersion(),...(env.PVP_INTERNAL_TACTICAL_TEST==='true'?{volcanoMatch:true}:{}),...(analyticsEnabled(env)?{soloUsageAnalytics:true}:{}),...(coopBattleEnabled(env)?{coopBattleTest:true,coopMixedParty:true,coopAiChatOrders:true}:{})}, 200, headers);
    if (!path.startsWith('/v1/rooms')) return reject('NOT_FOUND', 404);
    try {
      if (request.method === 'POST' && path === '/v1/rooms') {
        const input = await bodyJson(request);
        let scenario;
        try{scenario=MapGenerator.normalizeRoomScenario(input.scenario);}
        catch(error){return reject(error.message==='INVALID_COOP_MATCH'?'INVALID_COOP_MATCH':'INVALID_VOLCANO_MATCH',400);}
        // Scenario rooms require the existing authoritative tactical path.
        if(scenario?.mode==='PVE_COOP'&&!coopLobbyEnabled(env))return reject('COOP_MATCH_UNAVAILABLE',409);
        if(scenario&&env.PVP_INTERNAL_TACTICAL_TEST!=='true')return reject('VOLCANO_MATCH_UNAVAILABLE',409);
        const name = normalizeName(input.name);
        if (!name) return reject('NAME_REQUIRED');
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = roomCode(), secret = token(), tokenHash = await sha256(secret);
          const stub = env.ROOMS.get(env.ROOMS.idFromName(`ct2:${code}`));
          const response = await stub.fetch('https://room.internal/create', {
            method: 'POST', body: JSON.stringify({code, name, tokenHash, scenario})
          });
          if (response.status === 409) continue;
          if (!response.ok) return reject('CREATE_FAILED', 503);
          return json({ok:true, code, token:secret, seat:0, protocol:PROTOCOL,...(scenario?{scenario}:{})}, 201, headers);
        }
        return reject('ROOM_CODE_EXHAUSTED',503);
      }
      const match = /^\/v1\/rooms\/([A-HJ-NP-Z2-9]{8})\/(join|session|ticket|socket|deck|opening|character)$/.exec(path);
      if (!match) return reject('BAD_ROOM_PATH',404);
      const [, code, operation] = match;
      if (!normalizeCode(code)) return reject('BAD_ROOM_CODE');
      const stub = env.ROOMS.get(env.ROOMS.idFromName(`ct2:${code}`));
      if (operation === 'socket') {
        if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return reject('WEBSOCKET_REQUIRED',426);
        const ticket = url.searchParams.get('ticket');
        if (!ticket || !/^[a-f0-9]{64}$/.test(ticket)) return reject('BAD_TICKET',401);
        return stub.fetch(`https://room.internal/socket?ticket=${ticket}`, { headers: { Upgrade: 'websocket' } });
      }
      if (request.method !== 'POST') return reject('METHOD_NOT_ALLOWED',405);
      if (operation === 'join') {
        const input = await bodyJson(request);
        const name = normalizeName(input.name);
        if (!name) return reject('NAME_REQUIRED');
        const secret = token();
        const response = await stub.fetch('https://room.internal/join', {
          method:'POST', body:JSON.stringify({name,tokenHash:await sha256(secret)})
        });
        const result = await response.json();
        if (!response.ok) return json(result, response.status, headers);
        return json({ok:true,code,seat:result.seat,token:secret,protocol:PROTOCOL},200,headers);
      }
      const secret = bearer(request);
      if (!secret) return reject('AUTH_REQUIRED',401);
      const tokenHash = await sha256(secret);
      if (operation === 'session') {
        const response = await stub.fetch('https://room.internal/session',{
          method:'POST',body:JSON.stringify({tokenHash})
        });
        return json(await response.json(),response.status,headers);
      }
      if (operation === 'ticket') {
        const oneTime = token();
        const response = await stub.fetch('https://room.internal/ticket', {
          method:'POST', body:JSON.stringify({tokenHash,ticketHash:await sha256(oneTime)})
        });
        if (!response.ok) return json(await response.json(),response.status,headers);
        return json({ok:true,ticket:oneTime,expiresInMs:TICKET_MS},200,headers);
      }
      if (operation === 'opening') {
        const response = await stub.fetch('https://room.internal/opening', {
          method:'POST',body:JSON.stringify({tokenHash})
        });
        return json(await response.json(),response.status,headers);
      }
      if (operation === 'character') {
        if(!coopLobbyEnabled(env))return reject('COOP_MATCH_UNAVAILABLE',409);
        const input=await bodyJson(request);
        if(input?.cardCatalogVersion!=null&&input.cardCatalogVersion!==CardDatabase.catalogVersion())
          return json({ok:false,error:'CARD_CATALOG_VERSION_MISMATCH',serverVersion:CardDatabase.catalogVersion()},409,headers);
        const response=await stub.fetch('https://room.internal/character',{
          method:'POST',body:JSON.stringify({tokenHash,cardId:input?.cardId})
        });
        return json(await response.json(),response.status,headers);
      }
      if (operation === 'deck') {
        const input = await bodyJson(request);
        if(input?.cardCatalogVersion!=null&&input.cardCatalogVersion!==CardDatabase.catalogVersion())return json({ok:false,error:'CARD_CATALOG_VERSION_MISMATCH',serverVersion:CardDatabase.catalogVersion()},409,headers);
        const result = validateOfficialDeck(input?.cards);
        if (!result.valid) return json({ok:false,error:result.error,reason:result.reason,index:result.index,cardId:result.cardId,required:result.required},400,headers);
        const prepared = ItemInventoryEngine.validateMatchPreparation(result.cards,input?.inventory);
        if (!prepared.valid) return reject(prepared.reason,400);
        const response = await stub.fetch('https://room.internal/deck', {
          method:'POST',body:JSON.stringify({tokenHash,cards:result.cards,inventory:prepared.preparation})
        });
        return json(await response.json(), response.status, headers);
      }
      return reject('NOT_FOUND',404);
    } catch (err) {
      if (['BAD_JSON','BODY_TOO_LARGE'].includes(err?.message)) return reject(err.message,400);
      return reject('SERVICE_UNAVAILABLE',503);
    }
  }
};

export class PvpRoom extends DurableObject {
  // Ephemeral per-socket baselines: after DO hibernation/reconnect, send FULL again.
  renderBaselines=new WeakMap();
  lastChatBySeat=new Map();
  lastSharedErrorBySeat=new Map();
  publishRoomActivity=createRoomActivityPublisher();
  // One delivery boundary for every room socket. A broken connection must
  // never roll back an already-committed battle or prevent delivery to the
  // other authenticated seat. The closed seat can rejoin with a fresh ticket.
  sendSocketFrame(ws, frame) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
      return true;
    } catch {
      try { ws.close(1011, 'SOCKET_DELIVERY_FAILED'); } catch {}
      return false;
    }
  }
  // Explicit opt-in for isolated development tests. Never enable in production
  // before full skill parity and browser/iPhone tests pass.
  tacticalTestEnabled() { return this.env?.PVP_INTERNAL_TACTICAL_TEST === 'true'; }
  authorityCore(state=null) {
    if(state?.scenario?.mode==='PVE_COOP'){
      if(!coopBattleEnabled(this.env))throw new PvpCommandError('COOP_BATTLE_NOT_AVAILABLE');
      return cooperativeTacticalCore;
    }
    return this.tacticalTestEnabled() ? pvpAuthoritativeMatchCore : openingGameCore;
  }
  async fetch(request) {
    const url = new URL(request.url), path = url.pathname;
    if(path==='/record'||path==='/statistics'||path==='/record-solo')return isAnalyticsObject(this.ctx,this.env)
      ?analyticsObjectRequest(request,this.ctx.storage,this.env):failure('NOT_FOUND',404);
    const now = Date.now();
    const current = await this.ctx.storage.get('room');
    if (current && current.expiresAt <= now) {
      await this.ctx.storage.deleteAll();
      return failure('ROOM_EXPIRED',410);
    }
    if (path === '/create' && request.method === 'POST') {
      const { code, name, tokenHash, scenario } = await request.json();
      if(scenario?.mode==='PVE_COOP'&&!coopLobbyEnabled(this.env))return failure('COOP_MATCH_UNAVAILABLE',409);
      let created = null;
      await this.ctx.storage.transaction(async txn => {
        if (await txn.get('room')) return;
        created = createRoom({ code, name, tokenHash, now, scenario });
        await txn.put('room', created);
      });
      if (!created) return failure('ROOM_EXISTS',409);
      await this.ctx.storage.setAlarm(created.expiresAt);
      return json({ok:true});
    }
    if (!current) return failure('ROOM_NOT_FOUND',404);
    if (isCoopRoom(current) && !coopLobbyEnabled(this.env)) return failure('COOP_MATCH_UNAVAILABLE',409);
    if (path === '/join' && request.method === 'POST') {
      const {name, tokenHash} = await request.json();
      let latest,seat;
      try {
        await this.ctx.storage.transaction(async txn => {
          latest = await txn.get('room');
          seat=joinRoom(latest,{name,tokenHash});
          await txn.put('room',latest);
        });
      } catch (err) { return failure(err?.message||'JOIN_FAILED',409); }
      this.broadcast(latest);
      return json({ok:true,seat});
    }
    if (path === '/session' && request.method === 'POST') {
      const {tokenHash} = await request.json();
      const seat = seatForToken(current,tokenHash);
      return seat < 0 ? failure('UNAUTHORIZED',401) : json({ok:true, seat, room:this.snapshot(current),
        ...(isCoopRoom(current)?{ownCharacterCardId:current.seats[seat].characterCardId??null}:{})});
    }
    if (path === '/opening' && request.method === 'POST') {
      const { tokenHash }=await request.json();
      const seat=seatForToken(current,tokenHash);
      if (seat<0) return failure('UNAUTHORIZED',401);
      const session=await this.ctx.storage.get(BATTLE_STORAGE_KEY);
      if (!session) return failure('OPENING_NOT_STARTED',409);
      if(isCoopRoom(current)&&!coopBattleEnabled(this.env))return failure('COOP_BATTLE_NOT_AVAILABLE',409);
      return json({ok:true,match:{...projectAuthoritySession(session,seat,this.authorityCore(session.state)),
        tacticalEnabled:this.tacticalTestEnabled()}});
    }
    if (path === '/character' && request.method === 'POST') {
      if(!isCoopRoom(current))return failure('BAD_COOP_SEAT',409);
      const {tokenHash,cardId}=await request.json();
      const seat=seatForToken(current,tokenHash);
      if(seat<0)return failure('UNAUTHORIZED',401);
      if(!CardDatabase.partyCharacter(cardId))return failure('INVALID_COOP_CHARACTER',400);
      let latest,changed=false;
      try {
        await this.ctx.storage.transaction(async txn=>{
          latest=await txn.get('room');
          if(!latest||latest.expiresAt<=Date.now())throw Error('ROOM_EXPIRED');
          if(seatForToken(latest,tokenHash)!==seat)throw Error('UNAUTHORIZED');
          changed=setPartyCharacter(latest,seat,cardId);
          if(changed)await txn.put('room',latest);
        });
      } catch(error){return failure(error.message,409);}
      if(changed)this.broadcast(latest);
      return json({ok:true,seat,ownCharacterCardId:cardId,version:latest.version});
    }
    if (path === '/deck' && request.method === 'POST') {
      if(isCoopRoom(current))return failure('COOP_CHARACTER_REQUIRED',409);
      const {tokenHash,cards,inventory} = await request.json();
      const seat = seatForToken(current,tokenHash);
      if (seat < 0) return failure('UNAUTHORIZED',401);
      // Validate at the Durable Object boundary too, rather than trusting
      // the outer Worker to have performed validation correctly.
      const valid = validateOfficialDeck(cards);
      if (!valid.valid) return failure(valid.error,400);
      const prepared=ItemInventoryEngine.validateMatchPreparation(valid.cards,inventory);
      if(!prepared.valid)return failure(prepared.reason,400);
      // LocalStorage ownership is NOT server-authenticated. Only the explicitly
      // gated private test room may accept prepared local items as match inputs.
      const hasItems=Object.values(prepared.preparation.loadouts).some(entries=>
        entries.some(entry=>entry.items.length>0));
      if(hasItems&&!this.tacticalTestEnabled())return failure('PVP_ITEMS_REQUIRE_TEST_ROOM',403);
      let latest, changed=false;
      try {
        await this.ctx.storage.transaction(async txn => {
          latest = await txn.get('room');
          if (!latest || latest.phase !== 'LOBBY' || latest.expiresAt <= Date.now()) throw Error('ROOM_NOT_JOINABLE');
          if (seatForToken(latest,tokenHash) !== seat) throw Error('UNAUTHORIZED');
          const previous = await txn.get(`deck:${seat}`);
          const previousItems = await txn.get(`inventory:${seat}`);
          if(Array.isArray(previous)&&previous.length===valid.cards.length&&
             previous.every((id,i)=>id===valid.cards[i])&&
             JSON.stringify(previousItems||{stash:{},loadouts:{}})===
             JSON.stringify(prepared.preparation))return;
          await txn.put(`deck:${seat}`,valid.cards);
          await txn.put(`inventory:${seat}`,prepared.preparation);
          markDeckSubmitted(latest,seat);
          await txn.put('room',latest);
          changed=true;
        });
      } catch (err) { return failure(err?.message||'DECK_SUBMIT_FAILED',409); }
      if (changed) this.broadcast(latest);
      return json({ok:true,seat,deckSubmitted:true,version:latest.version});
    }
    if (path === '/ticket' && request.method === 'POST') {
      const {tokenHash,ticketHash} = await request.json();
      const seat = seatForToken(current,tokenHash);
      if (seat < 0 || !/^[a-f0-9]{64}$/.test(ticketHash||'')) return failure('UNAUTHORIZED',401);
      await this.ctx.storage.put(`ticket:${seat}`, { ticketHash, expires:now+TICKET_MS });
      return json({ok:true});
    }
    if (path === '/socket' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const ticket = url.searchParams.get('ticket');
      const hash = await sha256(ticket||'');
      let seat = -1;
      for (let i=0;i<current.seats.length;i++) {
        const t = await this.ctx.storage.get(`ticket:${i}`);
        if (t?.expires > now && t.ticketHash===hash) { seat=i;break; }
      }
      if (seat < 0) return failure('TICKET_INVALID_OR_EXPIRED',401);
      await this.ctx.storage.delete(`ticket:${seat}`);
      for (const prior of this.ctx.getWebSockets()) {
        if (prior.deserializeAttachment()?.seat === seat) prior.close(4001,'RECONNECTED');
      }
      const pair=new WebSocketPair();
      const [client,server]=Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({seat, protocol:PROTOCOL, expiresAt:current.expiresAt,
        ...(isCoopRoom(current)?{coopLobby:true}:{})});
      this.sendSocketFrame(server,{type:'WELCOME',seat,room:this.snapshot(current),
        ...(isCoopRoom(current)?{ownCharacterCardId:current.seats[seat].characterCardId??null,
          ...(coopBattleEnabled(this.env)?{chatVersion:PVP_ROOM_CHAT_VERSION,roomStickers:true,coopAiChatOrders:true}:{})}:
          {chatVersion:PVP_ROOM_CHAT_VERSION,roomStickers:true,roomErrorSharing:true})});
      const opening=await this.ctx.storage.get(BATTLE_STORAGE_KEY);
      if (opening&&(!isCoopRoom(current)||coopBattleEnabled(this.env))) this.sendMatchState(server,opening,seat,current.code);
      this.broadcast(current);
      return new Response(null,{status:101,webSocket:client});
    }
    return failure('NOT_FOUND',404);
  }
  snapshot(room) {
    const online = this.ctx.getWebSockets().map(ws=>ws.deserializeAttachment()?.seat).filter(s=>hasRoomSeat(room,s));
    return roomView(room,online);
  }
  broadcast(room) {
    const data=JSON.stringify({type:'ROOM_STATE',room:this.snapshot(room)});
    for (const socket of this.ctx.getWebSockets()) this.sendSocketFrame(socket,data);
  }
  sendMatchState(ws, session, seat, roomCode, {stateOnly=false}={}) {
    if (ws.readyState!==WebSocket.OPEN || !Number.isInteger(seat) || seat<0 || seat>=(session.seatCount??2)) return;
    if (!this.sendSocketFrame(ws,{type:'MATCH_STATE',
      match:{...projectAuthoritySession(session,seat,this.authorityCore(session.state)),
        tacticalEnabled:this.tacticalTestEnabled()}})) return;
    if (!stateOnly) this.sendMatchRender(ws,session,seat,roomCode);
  }
  sendMatchRender(ws,session,seat,roomCode){
    if(ws.readyState!==WebSocket.OPEN || !Number.isInteger(seat) || seat<0 || seat>=(session.seatCount??2))return;
    if (this.tacticalTestEnabled() && session.state?.battlefield?.map) {
      // A generated map ID is not a room identity. Only the authenticated
      // Durable Object's own room code may label the render stream.
      if (typeof roomCode !== 'string' || roomCode.length !== 8) return;
      try {
        const full=rendererEnvelopeForSeat({session,seat,matchId:roomCode});
        const previous=this.renderBaselines.get(ws);
        const frame=createRenderUpdate(previous,full);
        if(this.sendSocketFrame(ws,frame))this.renderBaselines.set(ws,full);
      } catch (error) {
        // A presentation failure must not undo an already committed game
        // command or corrupt its revision; the client may reconnect/retry.
        this.sendSocketFrame(ws,{type:'PVP_RENDER_ERROR',error:'RENDER_SNAPSHOT_UNAVAILABLE'});
      }
    }
  }
  broadcastMatchState(session, roomCode) {
    const sockets=this.ctx.getWebSockets();
    // Publish state to both seats before synchronous, costly 3D projections.
    for(const ws of sockets)
      this.sendMatchState(ws,session,ws.deserializeAttachment()?.seat,roomCode,{stateOnly:true});
    for(const ws of sockets)
      this.sendMatchRender(ws,session,ws.deserializeAttachment()?.seat,roomCode);
  }
  async deliverRoomChat(ws, {seat, expiresAt, coopLobby}, action) {
    const id = Number.isSafeInteger(action.id) && action.id > 0 ? action.id : null;
    const reject = error => this.sendSocketFrame(ws,{type:'ROOM_CHAT_ERROR',id,error});
    const now = Date.now();
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return reject('CHAT_SESSION_EXPIRED');
    const hasSticker = Object.hasOwn(action,'stickerId');
    const stickerText = hasSticker ? pvpRoomStickerLabel(action.stickerId) : null;
    if (hasSticker && (!stickerText || Object.hasOwn(action,'text'))) return reject('CHAT_STICKER_INVALID');
    const text = hasSticker ? stickerText : normalizePvpRoomChat(action.text);
    if (!text || id === null) return reject('CHAT_TEXT_INVALID');
    if (now - (this.lastChatBySeat.get(seat) ?? -Infinity) < ROOM_CHAT_INTERVAL_MS)
      return reject('CHAT_RATE_LIMIT');
    const sockets = this.ctx.getWebSockets();
    if (!sockets.includes(ws)) return reject('CHAT_SESSION_EXPIRED');
    const peers=sockets.filter(socket=>socket.readyState===WebSocket.OPEN&&
      (coopLobby?socket!==ws:socket.deserializeAttachment()?.seat===1-seat));
    const order=coopLobby&&!hasSticker?readCoopChatOrder(text):undefined;
    if(order===null)return reject('COOP_AI_ORDER_UNKNOWN');
    if(order===undefined&&!peers.length)return reject('CHAT_PEER_OFFLINE');
    this.lastChatBySeat.set(seat,now);
    if(order!==undefined){
      if(seat!==0)return reject('COOP_AI_ORDER_CAPTAIN_ONLY');
      try{
        const room=await this.ctx.storage.transaction(async txn=>{
          const room=await txn.get('room');
          if(!isCoopRoom(room)||room.expiresAt<=Date.now()||!this.ctx.getWebSockets().includes(ws))
            throw Error('CHAT_SESSION_EXPIRED');
          if(!room.seats.some(participant=>participant?.ai===true))throw Error('COOP_AI_ORDER_NO_TEAMMATE');
          if(!['BATTLEFIELD_READY','PLAYER_TACTICAL_PHASE','PVP_REACTION_PENDING'].includes(room.phase))
            throw Error('COOP_AI_ORDER_BATTLE_ONLY');
          if(room.coopAiOrder!==order){
            room.coopAiOrder=order;room.version++;
            await txn.put('room',room);
          }
          return room;
        });
        this.broadcast(room);
      }catch(error){return reject(['CHAT_SESSION_EXPIRED','COOP_AI_ORDER_NO_TEAMMATE','COOP_AI_ORDER_BATTLE_ONLY'].includes(error?.message)?error.message:'COOP_AI_ORDER_NOT_SAVED');}
    }
    const frame={type:'ROOM_CHAT',seat,text,...(hasSticker?{stickerId:action.stickerId}:{})};
    const delivered=peers.map(peer=>this.sendSocketFrame(peer,frame)).some(Boolean);
    if(order===undefined&&!delivered)return reject('CHAT_PEER_OFFLINE');
    this.sendSocketFrame(ws,{...frame,id});
  }
  shareRoomCommandError(ws, attachment, error, round) {
    if (attachment?.shareCommandErrors!==true || !Number.isSafeInteger(round) || round<1) return;
    const {seat,expiresAt}=attachment, now=Date.now();
    if (!Number.isFinite(expiresAt)||expiresAt<=now||
      now-(this.lastSharedErrorBySeat.get(seat)??-Infinity)<ROOM_CHAT_INTERVAL_MS) return;
    const sockets=this.ctx.getWebSockets();
    if (!sockets.includes(ws)) return;
    const opponent=sockets.find(socket=>socket.readyState===WebSocket.OPEN&&
      socket.deserializeAttachment()?.seat===1-seat);
    if (!opponent) return;
    // Strictly transport/reporting data, never pass the command envelope.
    this.lastSharedErrorBySeat.set(seat,now);
    this.sendSocketFrame(opponent,{type:'ROOM_COMMAND_ERROR_REPORT',seat,round,error});
  }
  async persistCooperativeTurn(txn,room,session,now){
    const pending=coopReaction(session.state);
    if(pending)pending.deadlineAt??=now+COOP_REACTION_WINDOW_MS;
    const phase=session.state.phase;
    await txn.put(BATTLE_STORAGE_KEY,session);
    if(phase!==room.phase){room.phase=phase;room.version++;await txn.put('room',room);}
    await txn.setAlarm(Math.min(room.expiresAt,pending?.deadlineAt??Infinity));
  }
  async webSocketMessage(ws, input) {
    // Closing/replaced sockets must not commit queued events after rejoin.
    // A fresh ticket + socket is the only route back into the room.
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (typeof input !== 'string' || input.length > MAX_BODY_BYTES) {
      this.sendSocketFrame(ws,{type:'ERROR',error:'BAD_MESSAGE'});return;
    }
    let action;
    try { action=JSON.parse(input); } catch {
      this.sendSocketFrame(ws,{type:'ERROR',error:'BAD_JSON'});return;
    }
    if (!action || typeof action !== 'object' || Array.isArray(action)) {
      this.sendSocketFrame(ws,{type:'ERROR',error:'BAD_MESSAGE'});return;
    }
    if (action.type==='PING') {
      this.sendSocketFrame(ws,{type:'PONG'});return;
    }
    const attachment=ws.deserializeAttachment();
    const seat=attachment?.seat;
    const coopLobby=attachment?.coopLobby===true;
    if (!Number.isInteger(seat) || seat<0 || seat>=(coopLobby?4:2)) {
      this.sendSocketFrame(ws,{type:'ERROR',error:'UNAUTHORIZED'});return;
    }
    // No co-op action is forwarded to the two-team battle command router.
    const coopAction=['SET_READY','MATCH_COMMAND','REQUEST_RENDER_SNAPSHOT','ROOM_CHAT'].includes(action.type);
    if (coopLobby && (!coopLobbyEnabled(this.env) || !coopAction ||
         (action.type!=='SET_READY'&&!coopBattleEnabled(this.env)))) {
      this.sendSocketFrame(ws,{type:'ERROR',error:'COOP_BATTLE_NOT_AVAILABLE'});return;
    }
    if (action.type==='ROOM_CHAT') {
      await this.deliverRoomChat(ws,attachment,action);return;
    }
    if (action.type==='SET_ROOM_ERROR_SHARING') {
      if (typeof action.enabled==='boolean' && this.ctx.getWebSockets().includes(ws))
        ws.serializeAttachment({...attachment,shareCommandErrors:action.enabled});
      return;
    }
    // Idempotent recovery path for a missed, incompatible or discarded delta.
    // Never alter the authoritative battle or trust client-supplied revisions.
    if (action.type==='REQUEST_RENDER_SNAPSHOT') {
      const room=await this.ctx.storage.get('room');
      const session=await this.ctx.storage.get(BATTLE_STORAGE_KEY);
      if(!room||!session||!this.tacticalTestEnabled()) {
        this.sendSocketFrame(ws,{type:'ERROR',error:'RENDER_UNAVAILABLE'});return;
      }
      this.renderBaselines.delete(ws);
      this.sendMatchState(ws,session,seat,room.code);
      return;
    }
    if (action.type==='MATCH_COMMAND') {
      let result,latest,round,aiSteps;
      try {
        await this.ctx.storage.transaction(async txn => {
          latest=await txn.get('room');
          if (!latest || latest.expiresAt <= Date.now()) throw new PvpCommandError('ROOM_EXPIRED');
          if (latest.phase !== 'OPENING_HAND' && !this.tacticalTestEnabled() &&
              !['KEEP_OPENING_HAND','MULLIGAN'].includes(action?.envelope?.action?.type))
            throw new PvpCommandError('TACTICAL_GAME_CORE_NOT_READY');
          const session=await txn.get(BATTLE_STORAGE_KEY);
          if (!session) throw new PvpCommandError('OPENING_NOT_STARTED');
          round=session.state?.round;
          const now=Date.now(),reaction=coopReaction(session.state),pendingCard=cardReaction(session.state);
          const retry=session.receipts.some(r=>r.seat===seat&&r.commandId===action.envelope?.commandId);
          if(!retry&&reaction&&reaction.deadlineAt<=now)throw new PvpCommandError('COOP_REACTION_EXPIRED');
          if(!retry&&pendingCard&&pendingCard.deadlineAt<=now&&action.envelope?.action?.type!=='SURRENDER')throw new PvpCommandError('CARD_REACTION_EXPIRED');
          result=commitAuthorityCommand({session,seat,envelope:action.envelope,core:this.authorityCore(session.state)});
          aiSteps=[];
          if (!result.duplicate) {
            aiSteps=advanceCooperativeAiTurns(result.nextSession,{order:latest.coopAiOrder});
            const final=aiSteps.at(-1)||result.nextSession;
            if(isCoopRoom(latest)&&(reaction||coopReaction(final.state))){
              await this.persistCooperativeTurn(txn,latest,final,now);
            }else{
              const cardPending=cardReaction(final.state);
              if(cardPending)cardPending.deadlineAt??=now+CARD_REACTION_WINDOW_MS;
              await txn.put(BATTLE_STORAGE_KEY,final);
              if(pendingCard||cardPending)await txn.setAlarm(Math.min(latest.expiresAt,cardPending?.deadlineAt??Infinity));
              const phase=final.state.phase;
              if(phase!==latest.phase){latest.phase=phase;latest.version++;await txn.put('room',latest);}
            }
          }
        });
      } catch(err) {
        const error=roomCommandErrorCode(err instanceof PvpCommandError?err.code:null);
        const id=action.envelope?.commandId;
        const commandId=typeof id==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(id)?id:null;
        this.sendSocketFrame(ws,{type:'ERROR',error,matchCommand:true,commandId});
        this.shareRoomCommandError(ws,ws.deserializeAttachment(),error,round);
        return;
      }
      this.sendSocketFrame(ws,{type:'MATCH_ACK',...result.ack,duplicate:result.duplicate,
        ...(aiSteps.length?{currentRevision:aiSteps.at(-1).revision}:{})});
      if (!result.duplicate) {
        this.broadcastMatchState(result.nextSession,latest.code);
        for(const step of aiSteps)this.broadcastMatchState(step,latest.code);
        if (latest.phase!=='OPENING_HAND') this.broadcast(latest);
        if(this.tacticalTestEnabled())this.publishRoomActivity(this.ctx,this.env,{room:latest,
          state:(aiSteps.at(-1)||result.nextSession).state,seat,action:action.envelope.action,now:Date.now()});
      }
      return;
    }
    if (action.type!=='SET_READY') {
      this.sendSocketFrame(ws,{type:'ERROR',error:'TACTICAL_GAME_CORE_NOT_READY'});return;
    }
    let latest,opening=null;
    try {
      await this.ctx.storage.transaction(async txn => {
        latest=await txn.get('room');
        if (!latest || latest.expiresAt <= Date.now()) throw Error('ROOM_EXPIRED');
        setReady(latest,seat,action.ready);
        if (isCoopRoom(latest) && allReady(latest) && coopBattleEnabled(this.env)) {
          if(await txn.get(BATTLE_STORAGE_KEY))throw Error('BATTLE_ALREADY_INITIALIZED');
          const state=initializeCooperativeBattle({scenario:latest.scenario,
            partyCards:latest.seats.map(participant=>participant.characterCardId),
            serverSeed:crypto.getRandomValues(new Uint32Array(1))[0]});
          opening=createAuthoritySession({initialState:state,core:this.authorityCore(state)});
          await txn.put(BATTLE_STORAGE_KEY,opening);
          latest.phase=state.phase;latest.version++;
        } else if (!isCoopRoom(latest) && allReady(latest)) {
          const decks=[await txn.get('deck:0'),await txn.get('deck:1')];
          if (!decks.every(Array.isArray)) throw Error('TWO_VALID_DECKS_REQUIRED');
          const inventories=[await txn.get('inventory:0'),await txn.get('inventory:1')];
          const preparedInventories=decks.map((deck,i)=>{
            const verified=ItemInventoryEngine.validateMatchPreparation(deck,inventories[i]);
            if(!verified.valid)throw Error(verified.reason);
            return verified.preparation;
          });
          if (await txn.get(BATTLE_STORAGE_KEY)) throw Error('BATTLE_ALREADY_INITIALIZED');
          const seed=crypto.getRandomValues(new Uint32Array(1))[0];
          opening=createAuthoritySession({
            initialState:createOpeningGame({decks,serverSeed:seed,preparedInventories,scenario:latest.scenario}), core:this.authorityCore()
          });
          await txn.put(BATTLE_STORAGE_KEY,opening);
          latest.phase='OPENING_HAND';latest.version++;
        }
        await txn.put('room',latest);
      });
    } catch(err) {
      if (err.message==='ROOM_EXPIRED') { ws.close(4002,'ROOM_EXPIRED');return; }
      this.sendSocketFrame(ws,{type:'ERROR',error:err?.message||'READY_FAILED'});return;
    }
    this.broadcast(latest);
    if (opening) this.broadcastMatchState(opening,latest.code);
  }
  async webSocketClose(ws, code, reason) {
    try { ws.close(code,reason); } catch {}
    const room=await this.ctx.storage.get('room');
    if (room) this.broadcast(room);
  }
  async webSocketError(ws) {
    try { ws.close(1011,'SOCKET_ERROR'); } catch {}
    const room=await this.ctx.storage.get('room');
    if (room) this.broadcast(room);
  }
  async alarm() {
    if(isAnalyticsObject(this.ctx,this.env))return analyticsObjectAlarm(this.ctx.storage);
    let room,session,expired=false;
    await this.ctx.storage.transaction(async txn=>{
      room=await txn.get('room');
      const now=Date.now();
      if(!room||room.expiresAt<=now){expired=true;return;}
      if(!isCoopRoom(room)){
        const current=await txn.get(BATTLE_STORAGE_KEY),pending=cardReaction(current?.state);
        if(pending){
          session=commitCardReactionTimeout(current,now);
          if(session){
            await txn.put(BATTLE_STORAGE_KEY,session);
            if(session.state.phase!==room.phase){room.phase=session.state.phase;room.version++;await txn.put('room',room);}
          }
          await txn.setAlarm(Math.min(room.expiresAt,session?Infinity:pending.deadlineAt??Infinity));
          return;
        }
      }
      if(isCoopRoom(room)&&coopBattleEnabled(this.env)){
        const current=await txn.get(BATTLE_STORAGE_KEY);
        const pending=coopReaction(current?.state);
        if(pending){
          session=commitCooperativeReactionTimeout(current,now);
          if(session)await this.persistCooperativeTurn(txn,room,session,now);
          else await txn.setAlarm(Math.min(room.expiresAt,pending.deadlineAt??room.expiresAt));
          return;
        }
      }
      await txn.setAlarm(room.expiresAt);
    });
    if(expired){
      for(const socket of this.ctx.getWebSockets())socket.close(4002,'ROOM_EXPIRED');
      await this.ctx.storage.deleteAll();
    }else if(session){this.broadcastMatchState(session,room.code);this.broadcast(room);}
  }
}
