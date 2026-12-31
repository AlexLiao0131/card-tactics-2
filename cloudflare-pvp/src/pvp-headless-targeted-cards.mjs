/**
 * PvP targetable card adapter for synchronous canonical CardPhaseController
 * effects. No alternative AoE, healing, buff, hydrology or crystal rules.
 * AREA_DAMAGE uses the original controller's shared, synchronous gameplay
 * reducer; browser animation remains asynchronous and presentation-only.
 */
import {CardDatabase} from '../../js/card-database.js';
import {CardPhaseEngine} from '../../js/card-phase-engine.js';
import {StageDatabase} from '../../js/stage-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import '../../js/card-phase-controller.js';
import {PvpCommandError} from '../../shared/pvp-command-contract.mjs';
import {createCanonicalEnvironmentController} from './pvp-environment-controller.mjs';
import {createCanonicalAreaFields} from './pvp-field-controller.mjs';

const PHASE=['PLAYER_CARD_PHASE','ENEMY_CARD_PHASE'];
const fail=code=>{throw new PvpCommandError(code)};
const exact=(obj,fields)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).sort().join('|')===fields.slice().sort().join('|');
export function isCanonicalSynchronousTargetCard(card){
  return globalThis.CardPhaseController.commandKind(card)==='TARGETED';
}

export function playCanonicalTargetedCard(game,action,seat,engine,hooks,checkMatchEnd,{skipReaction=false}={}){
  if(game.phase!==PHASE[seat]||game.activeSeat!==seat)fail('NOT_CARD_PHASE');
  const hasChoice=CardDatabase.get(action?.cardId)?.effect?.operation==='DISPEL_SELECTED';
  if(!exact(action,['type','cardId','x','y',...(hasChoice?['buffId']:[])])||
     (hasChoice&&(typeof action.buffId!=='string'||!action.buffId))||action.type!=='PLAY_TARGET_CARD'||
     typeof action.cardId!=='string'||!Number.isSafeInteger(action.x)||!Number.isSafeInteger(action.y))
    fail('INVALID_TARGET_CARD_COMMAND');
  const card=CardDatabase.get(action.cardId);
  if(!isCanonicalSynchronousTargetCard(card))fail('FULL_CARD_ORCHESTRATION_REQUIRED');
  const cards=game.cards[seat];
  if(!CardPhaseEngine.canPlay(cards,card))fail('CARD_NOT_PLAYABLE');
  const map=game.battlefield.map,stage=StageDatabase.get(game.stageId);
  stage.cores=game.battlefield.cores;
  stage.deploymentPoints=game.battlefield.deploymentPoints;
  const environment=createCanonicalEnvironmentController(game,hooks);
  if(typeof globalThis.CardPhaseController?.create!=='function')fail('OFFICIAL_CARD_CONTROLLER_REQUIRED');
  let pendingCard=null;
  const state=()=>({stage,map,units:game.units,cores:game.battlefield.cores,
    round:game.round,phase:'PVP_CARD_ACTIVE',cardState:cards,
    enemyCardState:game.cards[1-seat],environmentState:game.environmentState,fieldState:game.fieldState});
  const center=TacticalEngine.tile(map,action.x,action.y);
  if(!center||!globalThis.CardPhaseController.canTargetTile(state(),card,center,seat===0?'P':'E'))fail('OFFICIAL_TARGET_CARD_REJECTED');
  // The durable room keeps the original card declaration. No terrain, damage
  // or resource changes occur before the defender's one reaction is resolved.
  if(!skipReaction){
    const choices=globalThis.CardPhaseController.reactionOptions(state(),card,center,game.cards[1-seat],seat===0?'E':'P');
    if(choices.length){
      game.pendingCardReaction={cardId:card.id,x:action.x,y:action.y,attackingSeat:seat,defendingSeat:1-seat,
        ...(action.buffId?{buffId:action.buffId}:{})};
      return {accepted:true,state:game,cardReactionPending:true};
    }
  }
  const ctrl=globalThis.CardPhaseController.create({
    TEAM:{PLAYER:seat===0?'P':'E',ENEMY:seat===0?'E':'P'},
    PHASE:{CARD:'PVP_CARD_ACTIVE',PLAYER:'PVP_TACTICAL_ACTIVE'},
    state,getPendingCard:()=>pendingCard,setPendingCard:value=>{pendingCard=value;},deferPhaseCompletion:true,random:engine.random,
    pushLog:hooks.pushLog,
    checkMatchEnd:checkMatchEnd||(()=>false),
    render:()=>{},emitState:()=>{},clearSelection:()=>{},
    logEnvironmentEvent:environment.logEnvironmentEvent,
    resolveEnvironmentEvents:environment.resolveEnvironmentEvents,
    applyEnvironmentHazardToUnit:environment.applyEnvironmentHazardToUnit,
    applyForcedMovement:environment.applyForcedMovement,
    activateSmoke:createCanonicalAreaFields(game,engine,hooks).activateSmoke,
    damageUnitFlat:hooks.damageUnitFlat,
    handleDefeated:hooks.handleDefeated,
    unitAt:(x,y)=>TacticalEngine.occupantAt(game.units,x,y),
    aoeTiles:(center,radius)=>TacticalEngine.aoeTiles(map,center,radius),
    resolveAreaDamageSynchronously:true,
    setPhase:()=>fail('UNEXPECTED_TARGET_CARD_PHASE_TRANSITION')
  });
  if(ctrl.select(card.id)!==true)fail('OFFICIAL_TARGET_CARD_SELECT_REJECTED');
  const before=cards.crystals;
  const ok=ctrl.resolveAt(card,{x:action.x,y:action.y},{buffId:action.buffId??null});
  if(ok!==true)fail('OFFICIAL_TARGET_CARD_REJECTED');
  return {accepted:true,state:game,cardId:card.id,x:action.x,y:action.y,
    crystalsBefore:before,crystalsAfter:cards.crystals};
}

function reactionWorld(game){
  const stage=StageDatabase.get(game.stageId);
  return {stage:{...stage,cores:game.battlefield.cores,deploymentPoints:game.battlefield.deploymentPoints},
    map:game.battlefield.map,units:game.units,cores:game.battlefield.cores,round:game.round,
    environmentState:game.environmentState,fieldState:game.fieldState};
}
export function pendingCardReactionView(game,seat){
  const p=game.pendingCardReaction;
  if(!p)return null;
  const info={cardId:p.cardId,x:p.x,y:p.y,attackingSeat:p.attackingSeat,defendingSeat:p.defendingSeat,deadlineAt:p.deadlineAt??null};
  if(seat!==p.defendingSeat)return info;
  const world=reactionWorld(game),card=CardDatabase.get(p.cardId),center={x:p.x,y:p.y},team=seat===0?'P':'E';
  const impact=globalThis.CardPhaseController.reactionImpactTiles(world,card,center)
    .filter(t=>TacticalEngine.teamCanSee(world.map,world.units,team,t,world.environmentState))
    .map(({x,y})=>({x,y}));
  return {...info,impact,options:globalThis.CardPhaseController.reactionOptions(world,card,center,game.cards[seat],team)};
}
export function resolveCanonicalCardReaction(game,action,seat,engine,hooks,checkMatchEnd){
  const p=game.pendingCardReaction;
  if(!p||p.defendingSeat!==seat||game.activeSeat!==p.attackingSeat||game.phase!==PHASE[p.attackingSeat])
    fail('NO_CARD_REACTION_PENDING');
  const pass=action?.type==='REACT_CARD'&&action.pass===true&&exact(action,['type','pass']);
  if(!pass){
    if(action?.type!=='REACT_CARD'||!exact(action,['type','cardId','x','y'])||
      typeof action.cardId!=='string'||!Number.isSafeInteger(action.x)||!Number.isSafeInteger(action.y))
      fail('INVALID_CARD_REACTION');
    if(!globalThis.CardPhaseController.resolveCardReaction({world:reactionWorld(game),incoming:CardDatabase.get(p.cardId),
      center:{x:p.x,y:p.y},defenderCards:game.cards[seat],team:seat===0?'P':'E',
      cardId:action.cardId,x:action.x,y:action.y}))fail('ILLEGAL_CARD_REACTION');
    hooks.pushLog?.(CardDatabase.get(action.cardId).name+' (reaction)','SYSTEM',{viewerTeam:seat===0?'P':'E'});
  }
  game.pendingCardReaction=null;
  return playCanonicalTargetedCard(game,{type:'PLAY_TARGET_CARD',cardId:p.cardId,x:p.x,y:p.y,
    ...(p.buffId?{buffId:p.buffId}:{})},p.attackingSeat,engine,hooks,checkMatchEnd,{skipReaction:true});
}
