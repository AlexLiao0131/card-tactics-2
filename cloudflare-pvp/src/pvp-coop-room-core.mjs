import {REWARD_RULES} from "../../js/reward-database.js";
import {ItemInventoryEngine} from "../../js/item-inventory-engine.js";
/* Team-to-room seat adapter. Movement, hit resolution, passive reactions,
   neutral turns, climate, and Phase 5 objectives stay in canonical engines. */
import {PVP_COMMAND_PROTOCOL,PvpCommandError} from '../../shared/pvp-command-contract.mjs';
import {BattleSetupEngine} from '../../js/battle-setup-engine.js';
import {MapGenerator} from '../../js/map-generator.js';
import {createUnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {PVP_STAGE_ID,PVP_BATTLEFIELD_SCHEMA} from './pvp-battlefield.mjs';
import {experimentalTacticalCore,tacticalDebugProjection} from './pvp-headless-tactical.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {withCanonicalEngines} from './pvp-engine-context.mjs';
import {commitAuthorityCommand} from './battle-authority.mjs';
import {canonicalDirectAttackSkillOptions,isScenarioAutonomousTarget,isCooperativeNeutralReaction} from './pvp-headless-engagement.mjs';
import {canonicalTargetPlan,createCanonicalTargetPlanner} from './pvp-headless-target-plan.mjs';

const fail=code=>{throw new PvpCommandError(code)};
const partyOf=state=>state.stageState?.coopParty;
const teamView=0;
// Only the trusted built-in roster fills these seats; they have no human
// token. Seat 0 remains the party captain even if their own unit falls.
const aiSeat=(state,seat)=>MapGenerator.isCoopAiSeat(state.scenario,seat);
function owns(state,seat,unit){
  const id=partyOf(state)?.unitIds[seat];
  return !!id&&!!unit?.alive&&unit.team==='P'&&(unit.id===id||unit.ownerUnitId===id);
}
function firstLiving(state,seat=-1){
  return partyOf(state).unitIds.findIndex((id,i)=>i>seat&&state.units.some(u=>u.id===id&&u.alive));
}

export function initializeCooperativeBattle({scenario,serverSeed,partyCards}){
  const setting=MapGenerator.normalizeRoomScenario(scenario);
  if(setting?.mode!=='PVE_COOP')fail('INVALID_COOP_MATCH');
  if(!Number.isSafeInteger(serverSeed)||serverSeed<0||serverSeed>0xffffffff)fail('SERVER_SEED_REQUIRED');
  const setup=BattleSetupEngine.create({stageId:PVP_STAGE_ID,TEAM:{PLAYER:'P',ENEMY:'E'},
    battleSetup:{scenario:setting,seed:serverSeed,partyCards},unitRuntime:createUnitRuntimeEngine()});
  if(!setup?.encounterState?.definitions.length||setup.stageState?.expedition?.section!=='MAZE')
    fail('CANONICAL_WORLD_REQUIRED');
  const {map,cores,stage,stageState,environmentState,units,cardState,enemyCardState}=setup;
  stageState.coopParty.activeSeat=0;
  return {stageId:PVP_STAGE_ID,phase:'BATTLEFIELD_READY',round:1,scenario:setting,
    stageState,units:units.map(({_runtimeMap,...unit})=>unit),environmentState,
    activeSeat:null,randomState:serverSeed>>>0,serverMapSeed:serverSeed>>>0,
    cards:[cardState,enemyCardState],preparedItems:[{},{}],battleGroundItems:[],
    nextUnitSerial:0,battlefield:{schema:PVP_BATTLEFIELD_SCHEMA,stageId:PVP_STAGE_ID,map,cores,
      deploymentPoints:stage.deploymentPoints,meta:stage.generatedBattlefield}};
}

// Allow only commands whose acting unit identity has been audited. In
// particular do not inherit 1v1 surrender, card deployment, mirror worlds,
// opposing human reaction or moving another seat's actor with ride/transport.
const bridgeActions=new Set([
  'MOVE_UNIT','CANCEL_MOVE','ROTATE_UNIT','WAIT_UNIT','ADJUST_FLIGHT_ALTITUDE','ADJUST_DIVE_MODE',
  'DECLARE_ATTACK','CAST_MAP_SKILL','CAST_AREA_FIELD','CAST_BLOOD_BURST','CAST_ENCHANTMENT',
  'END_ENCHANT_FOLLOWUP','ATTACK_ENCHANTED_TERRAIN','CAST_ENVIRONMENT_CONTACT','CAST_SELF_UTILITY',
  'CAST_EFFECT_SKILL','CAST_BLOOD_SHADOW','CHOOSE_BLOOD_MEMORY','OPEN_EXPEDITION_CHEST','ENTER_EXPEDITION_PORTAL','DROP_BATTLE_ITEM','PICKUP_BATTLE_ITEM','USE_BATTLE_ITEM'
]);
function activeRoomSeat(state){
  if(state.matchResult)return null;
  const party=partyOf(state);
  if(!party)fail('CANONICAL_WORLD_REQUIRED');
  if(isCooperativeNeutralReaction(state.pendingAttack))return state.pendingAttack.coopDefenderSeat;
  return state.phase==='BATTLEFIELD_READY'?0:party.activeSeat;
}
export const cooperativeTacticalCore=Object.freeze({
  seatCount(state){return partyOf(state)?.unitIds.length;},
  activeSeat:activeRoomSeat,
  reduce(state,action,{seat,revision,serverOwned=false}){
    if(activeRoomSeat(state)!==seat)fail('NOT_YOUR_TURN');
    const start=state.phase==='BATTLEFIELD_READY';
    if(start&&action.type!=='BEGIN_BATTLE')fail('BATTLE_NOT_STARTED');
    const pending=isCooperativeNeutralReaction(state.pendingAttack);
    if(pending){
      if(action.type==='COOP_AUTO_REACT'){
        if(!serverOwned||Object.keys(action).length!==1)fail('COOP_ACTION_UNAVAILABLE');
      }else if(action.type!=='REACT_ATTACK')fail('COOP_DECISION_PENDING');
    }else if(!start&&action.type!=='END_TACTICAL_PHASE'){
      if(!bridgeActions.has(action.type))fail('COOP_ACTION_UNAVAILABLE');
      const actorId=action.type==='DECLARE_ATTACK'?action.attackerId:action.unitId;
      if(!owns(state,seat,state.units.find(u=>u.id===actorId)))fail('COOP_WRONG_ACTOR');
    }
    const {result:next,groundItems}=ItemInventoryEngine.withBattleGroundState(state.battleGroundItems||[],()=>
      experimentalTacticalCore.reduce(state,action,{seat:teamView,revision}));
    if(next?.accepted===true){
      next.state.battleGroundItems=groundItems;
      if(state.matchResult==='VICTORY'&&state.matchEndReason==='BOSS_DEFEATED'&&
         state.units.some(u=>u.encounterId===partyOf(state)?.goalEncounter&&u.monsterId==='ancient_red_dragon'&&u.alive===false&&!u.hallucination))
        state.expeditionClearReward??={...REWARD_RULES.volcanicExpedition,clearedRound:state.round};
    }
    if(next?.accepted===true&&!state.matchResult){
      const party=partyOf(state),sameRound=state.round===party.lastRound;
      if(!sameRound){
        party.lastRound=state.round;
        const first=firstLiving(state);
        party.activeSeat=aiSeat(state,first)?0:first;
      }else if(!state.units.some(u=>u.id===party.unitIds[party.activeSeat]&&u.alive)){
        const remaining=firstLiving(state,party.activeSeat);
        // If an actor dies mid-command, leave the same seat only when it needs
        // to close the team round. No action on a dead unit is authorized.
        if(remaining>=0)party.activeSeat=remaining;
      }
    }
    return next;
  },
  project(state,seat){
    const active=activeRoomSeat(state);
    const canControl=unit=>owns(state,seat,unit);
    const isActive=active===seat,canReact=isActive&&isCooperativeNeutralReaction(state.pendingAttack);
    const view=tacticalDebugProjection(state,teamView,{canControl,reactionVisible:canReact,
      allowsCommand:type=>bridgeActions.has(type),bloodActionsActive:isActive&&!canReact});
    const ownChoice=choice=>isActive&&choice&&canControl(state.units.find(u=>u.id===choice.unitId))?choice:null;
    return {...view,stageId:state.stageId,seat,activeSeat:active,coop:true,expedition:{leg:state.stageState.expedition?.leg,section:state.stageState.expedition?.section,
        title:state.stageState.expedition?.title},coopAiActive:aiSeat(state,active),canSurrender:false,
      own:{hand:[],playableCardIds:[],deckCount:0,discardCount:0,graveyardCount:0,crystals:0},
      opponent:{handCount:0,deckCount:0},expeditionClearReward:aiSeat(state,seat)?null:state.expeditionClearReward??null,deployableTiles:[],reactionOptions:canReact?view.reactionOptions:null,
      pendingAttack:canReact?{...view.pendingAttack,defendingSeat:seat,deadlineAt:state.pendingAttack.deadlineAt??null}:null,bloodMemoryChoice:ownChoice(view.bloodMemoryChoice),
      pendingMoveUnitId:isActive?view.pendingMoveUnitId:null,
      enchantmentFollowup:ownChoice(view.enchantmentFollowup),
      battlefield:{map:{id:state.battlefield.map.id,width:state.battlefield.map.width,height:state.battlefield.map.height},
        meta:state.battlefield.meta,cores:state.battlefield.cores,deploymentPoints:state.battlefield.deploymentPoints},
      units:view.units.map(u=>({...u,controlled:canControl(u),...(isActive?{}:{reachableTiles:[]})}))};
  }
});

// Choose commands, never roll dice or execute movement/attacks here. Enemy
// selection uses the official role, fog and skills; the native pathfinder
// follows the captain or closes on an already-observed expedition monster.
function teammateCommand(state,seat,order){
  const unit=state.units.find(other=>owns(state,seat,other)&&other.id===partyOf(state).unitIds[seat]);
  if(!unit||unit.acted||unit.waited)return {type:'END_TACTICAL_PHASE'};
  return withCanonicalEngines(state,engine=>{
    const map=state.battlefield.map,units=state.units,environmentState=state.environmentState;
    const world={map,units,environmentState};
    const threats=units.filter(other=>other.alive&&isScenarioAutonomousTarget(state,other)&&
      TacticalEngine.actorCanTrackTarget(map,units,unit,other,environmentState,world))
      .sort((a,b)=>TacticalEngine.distanceBetween(unit,a)-TacticalEngine.distanceBetween(unit,b)||
        Number(a.hp)-Number(b.hp)||String(a.id).localeCompare(String(b.id)));
    if(threats.length){
      const skills=canonicalDirectAttackSkillOptions(unit);
      const planner=createCanonicalTargetPlanner(state,unit,engine);
      // If it can attack from here, keep its position. Otherwise use the
      // exact same move-to-attack plan as a human choosing a legal target.
      let approach=null;
      for(const target of threats)for(const skill of skills){
        const plan=canonicalTargetPlan(state,unit,target,skill,engine,{planner});
        if(!plan)continue;
        const attack={type:'DECLARE_ATTACK',attackerId:unit.id,targetId:target.id,skillId:skill.id};
        if(!plan.path.length)return attack;
        approach??=attack;
      }
      if(approach&&order!=="HOLD"&&order!=="FOLLOW")return approach;
    }
    if(!unit.moved&&order!=="HOLD"){
      const captain=state.units.find(other=>other.id===partyOf(state).unitIds[0]&&other.alive);
      const goals=order!=="FOLLOW"&&threats.length?TacticalEngine.occupiedCells(threats[0]):captain?[captain]:[];
      const step=goals.length?TacticalEngine.strategicDestination(map,units,unit,goals,
        TacticalEngine.reachable(map,units,unit),{goalRadius:1}):null;
      if(step)return {type:'MOVE_UNIT',unitId:unit.id,x:step.x,y:step.y};
    }
    return {type:'END_TACTICAL_PHASE'};
  });
}

// The room calls this inside the same durable transaction as the human
// command. It returns each intermediate revision for the native event stream.
// Every bot gets at most a move, a direct action and a pass; it never starts
// another team round by itself, even if only computer-controlled units live.
export function advanceCooperativeAiTurns(session,{order}={}){
  const steps=[];
  if(!partyOf(session.state))return steps;
  const budget=(session.seatCount-MapGenerator.coopHumanSeats(session.state.scenario))*3;
  if(budget<=0)return steps;
  let next=session;
  for(let count=0;count<budget;count++){
    const seat=cooperativeTacticalCore.activeSeat(next.state);
    if(!aiSeat(next.state,seat))break;
    const action=teammateCommand(structuredClone(next.state),seat,order);
    const result=commitAuthorityCommand({session:next,seat,core:cooperativeTacticalCore,envelope:{
      protocol:PVP_COMMAND_PROTOCOL,baseRevision:next.revision,
      commandId:`coop-ai-${next.revision}-${seat}`,action}});
    next=result.nextSession;
    steps.push(next);
  }
  if(aiSeat(next.state,cooperativeTacticalCore.activeSeat(next.state)))fail('COOP_AI_TURN_BUDGET');
  return steps;
}


// The timeout host uses the same cloned authority reducer/receipt history.
// Its action is not authorized through the normal WebSocket core.
export function commitCooperativeReactionTimeout(session,now){
  const pending=session?.state?.pendingAttack;
  if(!isCooperativeNeutralReaction(pending)||!Number.isFinite(pending.deadlineAt)||pending.deadlineAt>now)return null;
  const core={...cooperativeTacticalCore,reduce:(state,action,ctx)=>
    cooperativeTacticalCore.reduce(state,action,{...ctx,serverOwned:true})};
  return commitAuthorityCommand({session,core,seat:pending.coopDefenderSeat,envelope:{
    protocol:PVP_COMMAND_PROTOCOL,baseRevision:session.revision,
    commandId:`coop-timeout-${session.revision}`,action:{type:'COOP_AUTO_REACT'}}}).nextSession;
}
