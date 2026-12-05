/* Card Tactics 2.0 — pure lobby state rules (no browser, sockets or Cloudflare API). */
import { VOLCANIC_EXPEDITION } from "../../js/stage-database.js";
import { CardDatabase } from "../../js/card-database.js";
import { LoadoutDatabase } from "../../js/loadout-database.js";
import { SkillDatabase } from "../../js/skill-database.js";
import { MapGenerator } from "../../js/map-generator.js";
import { TacticalEngine } from "../../js/tactical-engine.js";
import { isCanonicalDirectAttackSkill } from "./pvp-headless-engagement.mjs";
import { isCanonicalDirectEffectSkill } from "./pvp-headless-effect-skills.mjs";
export const PROTOCOL = 'ct2-lobby-v1';
export const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
export const isCoopRoom = room => room?.scenario?.mode === 'PVE_COOP';
export const hasRoomSeat = (room,seat) => Number.isInteger(seat) && seat >= 0 && !!room?.seats?.[seat];
export const allReady = room => room.seats.every(s => s?.ready === true &&
  (isCoopRoom(room) ? typeof s.characterCardId === 'string' : s.deckSubmitted === true));
export const ROOM_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export function normalizeCode(input) {
  const result = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return CODE_RE.test(result) ? result : null;
}
export function normalizeName(input) {
  return String(input ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, 24);
}
export function createRoom({ code, name, tokenHash, now, scenario=null }) {
  const validatedScenario=MapGenerator.normalizeRoomScenario(scenario);
  if (!normalizeCode(code) || !normalizeName(name) || !tokenHash) throw Error('INVALID_CREATE');
  const room={
    version: 1, code, createdAt: now, expiresAt: now + ROOM_LIFETIME_MS,
    phase: 'LOBBY',...(validatedScenario?{scenario:validatedScenario}:{}),
    seats: Array.from({length:validatedScenario?.partySize ?? 2},(_,i)=>i===0
      ? { name: normalizeName(name), tokenHash, ready: false, deckSubmitted: false }
      : MapGenerator.isCoopAiSeat(validatedScenario,i) ? {ai:true,ready:true} : null),
  };
  refreshExpeditionAiRoster(room);
  return room;
}
const expeditionRolePriority=['FRONTLINE','SUSTAIN','RANGED','MAGIC','STRIKER'];
function expeditionRoles(card){
  const character=LoadoutDatabase.resolveCharacter(card.characterId,card.loadoutId);
  const skills=SkillDatabase.list(character?.skills||[]);
  // Defensive and healing anchors cover a dedicated job. A side attack on
  // a staff or shield is not a replacement for a damage-oriented teammate.
  if(['DEFENDER','TEMPLAR_HERO','AQUATIC_DEFENDER'].includes(character?.archetype))
    return ['FRONTLINE'];
  if(skills.some(skill=>isCanonicalDirectEffectSkill(skill)&&skill.target==='ALLY'&&
     skill.effects.some(effect=>effect.type==='HEAL')))return ['SUSTAIN'];
  const roles=new Set();
  for(const skill of skills.filter(isCanonicalDirectAttackSkill)){
    const type=TacticalEngine.attackType(character,skill);
    if(type==='MAGIC'){
      // Weapon-anchored casting or the Druid's canonical repeatable spells.
      // A conditional, weaponless forest-soul attack is not a caster slot.
      if((skill.weapon||skill.astralGainTrigger==='HIT')&&!skill.support)
        roles.add('MAGIC');
    }else if(TacticalEngine.attackDelivery(character,skill)==='RANGED'){
      roles.add('RANGED');
    }else if(type){
      roles.add('STRIKER');
    }
  }
  return [...roles];
}
function refreshExpeditionAiRoster(room){
  if(!isCoopRoom(room)||room.phase!=='LOBBY'||!room.seats.some(seat=>seat?.ai===true))return false;
  const chosen=new Set(),covered=new Set();
  const include=(card,roles)=>{
    chosen.add(card.characterId);
    for(const role of roles)covered.add(role);
  };
  for(const seat of room.seats){
    if(!seat||seat.ai===true)continue;
    const card=CardDatabase.partyCharacter(seat.characterCardId);
    if(card)include(card,expeditionRoles(card));
  }
  const pool=VOLCANIC_EXPEDITION.aiTeammates.map(id=>{
    const card=CardDatabase.partyCharacter(id);
    if(!card)throw Error('INVALID_COOP_AI_ROSTER');
    return {card,roles:expeditionRoles(card)};
  });
  let changed=false;
  for(const seat of room.seats){
    if(seat?.ai!==true)continue;
    const unused=pool.filter(({card})=>!chosen.has(card.characterId));
    const missing=expeditionRolePriority.find(role=>!covered.has(role)&&unused.some(entry=>entry.roles.includes(role)));
    const pick=(missing?unused.find(entry=>entry.roles.includes(missing)):unused[0]);
    if(!pick)throw Error('INVALID_COOP_AI_ROSTER');
    const {card,roles}=pick;
    include(card,roles);
    if(seat.characterCardId===card.id)continue;
    seat.characterCardId=card.id;seat.name=card.name;changed=true;
  }
  return changed;
}
export function joinRoom(room, { name, tokenHash }) {
  if (!room || room.phase !== 'LOBBY') throw Error('NOT_JOINABLE');
  const seat=room.seats.indexOf(null);
  if (seat < 0) throw Error('ROOM_FULL');
  if (!normalizeName(name) || !tokenHash) throw Error('INVALID_JOIN');
  room.seats[seat] = { name: normalizeName(name), tokenHash, ready: false, deckSubmitted: false };
  for (const participant of room.seats) if (participant && participant.ai!==true) participant.ready = false;
  room.version++;
  return seat;
}
export function seatForToken(room, tokenHash) {
  if (typeof tokenHash !== 'string' || !tokenHash) return -1;
  return room?.seats?.findIndex(s => !!s && s.ai !== true && s.tokenHash === tokenHash) ?? -1;
}
export function setReady(room, seat, ready) {
  if (!room || room.phase !== 'LOBBY' || !hasRoomSeat(room,seat)) throw Error('BAD_SEAT');
  if (room.seats[seat].ai === true) throw Error('BAD_SEAT');
  if (typeof ready !== 'boolean') throw Error('BAD_READY');
  // A player cannot declare readiness before the same canonical deck validator
  // has accepted and privately persisted their 20-card deck.
  if (ready) {
    if (isCoopRoom(room) && !room.seats[seat].characterCardId) throw Error('CHARACTER_REQUIRED');
    if (!isCoopRoom(room) && room.seats[seat].deckSubmitted !== true) throw Error('DECK_REQUIRED');
  }
  const aiRosterChanged=refreshExpeditionAiRoster(room);
  if (room.seats[seat].ready !== ready || aiRosterChanged) {
    room.seats[seat].ready = ready;
    room.version++;
  }
  return room;
}
/** Only records a public boolean. Never place private card IDs in roomView. */
export function markDeckSubmitted(room, seat) {
  if (!room || room.phase !== 'LOBBY' || !hasRoomSeat(room,seat)) throw Error('BAD_SEAT');
  if (isCoopRoom(room)) throw Error('COOP_CHARACTER_REQUIRED');
  room.seats[seat].deckSubmitted = true;
  // A changed deck invalidates prior ready choices, so neither player can
  // silently switch decks after both have declared ready.
  for (const participant of room.seats) if (participant && participant.ai!==true) participant.ready = false;
  room.version++;
  return room;
}
export function setPartyCharacter(room,seat,cardId) {
  if (!isCoopRoom(room) || room.phase !== 'LOBBY' || !hasRoomSeat(room,seat)) throw Error('BAD_COOP_SEAT');
  if (room.seats[seat].ai === true) throw Error('BAD_COOP_SEAT');
  if (!CardDatabase.partyCharacter(cardId)) throw Error('INVALID_COOP_CHARACTER');
  const participant = room.seats[seat];
  if (participant.characterCardId === cardId) return false;
  participant.characterCardId = cardId;
  participant.ready = false;
  refreshExpeditionAiRoster(room);
  room.version++;
  return true;
}
export function roomView(room, connections = []) {
  return {
    protocol: PROTOCOL, code: room.code, version: room.version, phase: room.phase,...(room.scenario?{scenario:{...room.scenario}}:{}),
    bothReady: allReady(room),
    ...(room.coopAiOrder?{coopAiOrder:room.coopAiOrder}:{}),
    // Strictly public lobby-only data; NEVER send secret hashes, decks or enemy hands.
    seats: room.seats.map((seat, i) => seat && ({
      seat: i, name: seat.name, ready: seat.ready,
      ...(seat.ai === true ? {ai: true} : {}),
      ...(isCoopRoom(room) ? {characterSelected: typeof seat.characterCardId === 'string'} :
      {deckSubmitted: seat.deckSubmitted === true}),
      online: connections.includes(i)
    })),
  };
}
