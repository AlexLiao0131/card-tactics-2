import {CardDatabase} from "../../js/card-database.js";
import {CardPhaseEngine} from "../../js/card-phase-engine.js";
import {LoadoutDatabase} from "../../js/loadout-database.js";
import {projectLegalDeploymentTiles,projectCardDeployment} from "./pvp-headless-deployment.mjs";
import {VOLCANIC_EXPEDITION} from "../../js/stage-database.js";
import {canonicalDirectEffectSkillOptions} from "./pvp-headless-effect-skills.mjs";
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
import {BattlefieldFieldEngine} from '../../js/battlefield-field-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {withCanonicalEngines} from './pvp-engine-context.mjs';
import {commitAuthorityCommand} from './battle-authority.mjs';
import {canonicalDirectAttackSkillOptions,isScenarioAutonomousTarget,isCooperativeNeutralReaction} from './pvp-headless-engagement.mjs';
import {canonicalTargetPlan,createCanonicalTargetPlanner} from './pvp-headless-target-plan.mjs';

const fail=code=>{throw new PvpCommandError(code)};
const partyOf=state=>state.stageState?.coopParty;
const teamView=0;
function generatedCardsForActor(actor){
  return LoadoutDatabase.generatedCardsForCard(CardDatabase.get(actor?.cardId)).filter(id=>{
    const card=CardDatabase.get(id);
    return CardDatabase.isCharacter(card)&&card.acquisition==='GENERATED'&&card.availability==='BATTLE_ONLY';
  });
}
function initializeGeneratedCards(state){
  const party=partyOf(state);
  party.generatedCardSeats??=party.unitIds.map(id=>{
    const cardState=CardPhaseEngine.create({deck:[]});
    const owner=state.units.find(unit=>unit.id===id&&unit.alive);
    CardPhaseEngine.grantGeneratedCards(cardState,generatedCardsForActor(owner),owner?.id);
    return cardState;
  });
  return party.generatedCardSeats;
}
function beginGeneratedCardRound(state){
  const party=partyOf(state);
  const cards=initializeGeneratedCards(state);
  if(party.generatedCardRound===state.round)return;
  party.generatedCardRound=state.round;
  for(const hand of cards)CardPhaseEngine.beginRound(hand);
}
function playableGeneratedCards(state,seat){
  const hand=partyOf(state)?.generatedCardSeats?.[seat];
  const owner=state.units.find(unit=>unit.id===partyOf(state)?.unitIds[seat]&&unit.alive&&unit.team==='P');
  if(!hand||!owner)return [];
  const authored=generatedCardsForActor(owner);
  return hand.zones.hand.filter(id=>authored.includes(id)&&hand.generatedCardOwners?.[id]?.[0]===owner.id&&
    CardPhaseEngine.canPlay(hand,CardDatabase.get(id)));
}
const trailKey=({x,y})=>`${x},${y}`;
function appendFormationTrail(state,{unitId,mapId,path}){
  if(mapId!==state.battlefield.map.id||path.length<2)return;
  const party=partyOf(state);
  if(party.formationRoute?.mapId!==mapId)party.formationRoute={mapId,trails:{}};
  const trails=party.formationRoute.trails;
  const trail=trails[unitId]||[];
  const origin=trail.findIndex(point=>trailKey(point)===trailKey(path[0]));
  const next=origin>=0?trail.slice(0,origin+1):[path[0]];
  for(const point of path.slice(1)){
    const i=next.findIndex(previous=>trailKey(previous)===trailKey(point));
    if(i>=0)next.length=i+1;else next.push(point);
  }
  trails[unitId]=next;
}

// Only the trusted built-in roster fills these seats; they have no human
// token. Seat 0 remains the party captain even if their own unit falls.
const aiSeat=(state,seat)=>MapGenerator.isCoopAiSeat(state.scenario,seat);
function owns(state,seat,unit){
  const id=partyOf(state)?.unitIds[seat];
  return !!id&&!!unit?.alive&&unit.team==='P'&&(unit.id===id||unit.ownerUnitId===id||unit.summonerId===id);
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
  const state={stageId:PVP_STAGE_ID,phase:'BATTLEFIELD_READY',round:1,scenario:setting,
    stageState,units:units.map(({_runtimeMap,...unit})=>unit),environmentState,
    activeSeat:null,randomState:serverSeed>>>0,serverMapSeed:serverSeed>>>0,
    cards:[cardState,enemyCardState],preparedItems:[{},{}],battleGroundItems:[],
    nextUnitSerial:0,battlefield:{schema:PVP_BATTLEFIELD_SCHEMA,stageId:PVP_STAGE_ID,map,cores,
      deploymentPoints:stage.deploymentPoints,meta:stage.generatedBattlefield}};
  initializeGeneratedCards(state);
  return state;
}

// Allow only commands whose acting unit identity has been audited. In
// particular do not inherit 1v1 surrender, card deployment, mirror worlds,
// opposing human reaction or moving another seat's actor with ride/transport.
const bridgeActions=new Set([
  'MOVE_UNIT','CANCEL_MOVE','ROTATE_UNIT','WAIT_UNIT','ADJUST_FLIGHT_ALTITUDE','ADJUST_DIVE_MODE',
  'DECLARE_ATTACK','CAST_MAP_SKILL','CAST_AREA_FIELD','CAST_BLOOD_BURST','CAST_ENCHANTMENT',
  'END_ENCHANT_FOLLOWUP','ATTACK_ENCHANTED_TERRAIN','CAST_ENVIRONMENT_CONTACT','CAST_SELF_UTILITY',
  'CAST_EFFECT_SKILL','CAST_BLOOD_SHADOW','CHOOSE_BLOOD_MEMORY','OPEN_EXPEDITION_CHEST','ENTER_EXPEDITION_PORTAL','DROP_BATTLE_ITEM','PICKUP_BATTLE_ITEM','TRANSFER_BATTLE_ITEM','USE_BATTLE_ITEM'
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
      if(action.type==='DEPLOY_CARD'){
        beginGeneratedCardRound(state);
        if(!playableGeneratedCards(state,seat).includes(action.cardId))fail('COOP_GENERATED_CARD_UNAVAILABLE');
      }else{
        if(!bridgeActions.has(action.type))fail('COOP_ACTION_UNAVAILABLE');
        const actorId=action.type==='DECLARE_ATTACK'?action.attackerId:action.unitId;
        if(!owns(state,seat,state.units.find(u=>u.id===actorId)))fail('COOP_WRONG_ACTOR');
      }
    }
    if(!start)beginGeneratedCardRound(state);
    const actingSeat=partyOf(state).activeSeat;
    const coopAutoSeat=!start&&action.type!=='END_TACTICAL_PHASE'&&!aiSeat(state,actingSeat)
      ?actingSeat:null;
    const pendingFormation=state.pendingMove?.formationRoute;
    const mapId=state.battlefield.map.id;
    const {result:next,groundItems}=ItemInventoryEngine.withBattleGroundState(state.battleGroundItems||[],()=>
      experimentalTacticalCore.reduce(state,action,{seat:teamView,revision,coopAutoSeat}));
    if(next?.accepted===true){
      next.state.battleGroundItems=groundItems;
      const resultState=next.state;
      const activeParty=partyOf(resultState);
      if(activeParty.formationRoute&&activeParty.formationRoute.mapId!==resultState.battlefield.map.id)
        delete activeParty.formationRoute;
      if(pendingFormation&&action.type!=='CANCEL_MOVE'&&resultState.pendingMove?.formationRoute!==pendingFormation)
        appendFormationTrail(resultState,pendingFormation);
      const walked=next.movement?.formationPath;
      if(walked){
        delete next.movement.formationPath;
        if(!aiSeat(resultState,seat)&&action.unitId===activeParty.unitIds[seat]){
          const record={unitId:action.unitId,path:walked,mapId};
          if(resultState.pendingMove?.unitId===action.unitId)resultState.pendingMove.formationRoute=record;
          else appendFormationTrail(resultState,record);
        }
      }

      if(state.matchResult==='VICTORY'&&state.matchEndReason==='BOSS_DEFEATED'&&
         state.units.some(u=>u.encounterId===partyOf(state)?.goalEncounter&&u.monsterId==='ancient_red_dragon'&&u.alive===false&&!u.hallucination))
        state.expeditionClearReward??={...REWARD_RULES.volcanicExpedition,clearedRound:state.round};
    }
    if(next?.accepted===true&&!state.matchResult){
      beginGeneratedCardRound(state);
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
    const cardState=partyOf(state)?.generatedCardSeats?.[seat];
    const owner=state.units.find(unit=>unit.id===partyOf(state)?.unitIds[seat]&&unit.alive&&unit.team==='P');
    const hand=aiSeat(state,seat)||!owner?[]:(cardState?.zones.hand||[]).map(id=>({id}));
    const playableCardIds=!aiSeat(state,seat)&&isActive&&!canReact&&state.phase==='PLAYER_TACTICAL_PHASE'&&
      !state.pendingBloodMemoryChoice&&!state.pendingEnchantmentFollowup?playableGeneratedCards(state,seat):[];
    const deployment=playableCardIds.length?projectCardDeployment(state,teamView,playableCardIds):{tiles:[],byCard:{},normal:[]};
    return {...view,stageId:state.stageId,seat,activeSeat:active,coop:true,expedition:{leg:state.stageState.expedition?.leg,section:state.stageState.expedition?.section,
        title:state.stageState.expedition?.title},coopAiActive:aiSeat(state,active),canSurrender:false,
      own:{hand,playableCardIds,deckCount:0,discardCount:0,graveyardCount:0,crystals:hand.length?cardState.crystals:0},
      opponent:{handCount:0,deckCount:0},expeditionClearReward:aiSeat(state,seat)?null:state.expeditionClearReward??null,deployableTiles:deployment.normal,deployableTilesByCard:deployment.byCard,normalDeployableTiles:deployment.normal,reactionOptions:canReact?view.reactionOptions:null,
      pendingAttack:canReact?{...view.pendingAttack,defendingSeat:seat,deadlineAt:state.pendingAttack.deadlineAt??null}:null,bloodMemoryChoice:ownChoice(view.bloodMemoryChoice),
      pendingMoveUnitId:isActive?view.pendingMoveUnitId:null,
      enchantmentFollowup:ownChoice(view.enchantmentFollowup),
      battlefield:{map:{id:state.battlefield.map.id,width:state.battlefield.map.width,height:state.battlefield.map.height},
        meta:state.battlefield.meta,cores:state.battlefield.cores,deploymentPoints:state.battlefield.deploymentPoints},
      units:view.units.map(u=>({...u,controlled:canControl(state.units.find(unit=>unit.id===u.id)),...(isActive?{}:{reachableTiles:[]})}))};
  }
});

// AUTO is a party tactic, not a search-and-destroy order. This is a
// preference envelope, never a new range/visibility or movement rule.
const COOP_AI_SUPPORT_RADIUS=3;

// Choose commands, never roll dice or execute movement/attacks here.
function teammateCommand(state,seat,order){
  const party=partyOf(state);
  const main=state.units.find(other=>owns(state,seat,other)&&other.id===party.unitIds[seat]);
  const deploy=()=>{
    if(!main)return null;
    const [cardId]=playableGeneratedCards(state,seat);
    const tile=cardId&&projectLegalDeploymentTiles(state,teamView,cardId).find(({x,y})=>{
      const t=TacticalEngine.tile(state.battlefield.map,x,y);
      return t&&!(Number(t.lavaDepth)>0)&&!globalThis.EnvironmentEngine.isBurning(state.environmentState,x,y);
    });
    if(tile)return {type:'DEPLOY_CARD',cardId,...tile};
    return null;
  };
  const unit=[main,...state.units.filter(other=>other!==main&&owns(state,seat,other))]
    .find(other=>other&&!other.acted&&!other.waited);
  if(!unit)return deploy()??{type:'END_TACTICAL_PHASE'};
  return withCanonicalEngines(state,engine=>{
    const map=state.battlefield.map,units=state.units,environmentState=state.environmentState;
    const world={map,units,environmentState};
    const autonomous=order!=="HOLD"&&order!=="FOLLOW";
    const humans=party.unitIds.slice(0,MapGenerator.coopHumanSeats(state.scenario))
      .map(id=>units.find(other=>other.id===id&&other.alive&&other.team==='P')).filter(Boolean);
    const captain=humans.find(other=>other.id===party.unitIds[0]);
    const distance=(a,b)=>TacticalEngine.distanceBetween(a,b);
    const followLeader=order==="FOLLOW"?(captain??humans[0]):null;
    const followRoute=party.formationRoute?.mapId===map.id&&followLeader
      ?party.formationRoute.trails[followLeader.id]:null;
    const safeFor=(actor,point)=>TacticalEngine.occupiedCells(actor,point).every(({x,y})=>{
      const tile=TacticalEngine.tile(map,x,y);
      return tile&&!(Number(tile.lavaDepth)>0)&&!globalThis.EnvironmentEngine.isBurning(environmentState,x,y);
    });
    const safeStep=point=>safeFor(unit,point);
    // Only preserve legal first steps. Do not change collision, move a human,
    // or spend a bot's movement outside its own seat. The same test works for
    // a one-tile choke and a retreat with walls/lava on the other sides.
    const exits=(human,roster)=>[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{
      const point={x:human.x+dx,y:human.y+dy};
      return safeFor(human,point)&&TacticalEngine.canActiveMove(map,roster,human,point.x,point.y);
    });
    const withoutBot=units.filter(other=>other!==unit);
    const exitsBefore=new Map();
    const hadExit=human=>{
      if(!exitsBefore.has(human.id))exitsBefore.set(human.id,exits(human,units));
      return exitsBefore.get(human.id);
    };
    const preservesExit=point=>{
      const placed=[...withoutBot,{...unit,x:point.x,y:point.y}];
      return humans.every(human=>distance(human,{...unit,x:point.x,y:point.y})>1||
        !hadExit(human)||exits(human,placed));
    };
    const legal=unit.moved||order==="HOLD"?new Map():TacticalEngine.reachable(map,units,unit);
    const inspected=new Map();
    const routeTo=key=>{
      if(!inspected.has(key)){
        const [x,y]=key.split(',').map(Number);
        const route=TacticalEngine.pathTo(map,units,{...unit},x,y);
        inspected.set(key,route.length&&route.every(p=>safeStep(p)&&
          (!p.shieldTransit?.via||safeStep(p.shieldTransit.via)))?route:null);
      }
      return inspected.get(key);
    };
    const moveTo=point=>({type:'MOVE_UNIT',unitId:unit.id,x:point.x,y:point.y});
    if(legal.size){
      const blocked=humans.filter(human=>distance(unit,human)<=1&&!hadExit(human)&&exits(human,withoutBot));
      // Use the cheapest actual legal side-step that frees the party, without
      // taking somebody else's last exit or moving against an explicit HOLD.
      for(const [key] of blocked.length?[...legal].sort((a,b)=>a[1]-b[1]):[]){
        const point=routeTo(key)?.at(-1);
        if(!point||!preservesExit(point))continue;
        const placed=[...withoutBot,{...unit,x:point.x,y:point.y}];
        if(blocked.every(human=>exits(human,placed)))return moveTo(point);
      }
    }
    const moveToward=goals=>{
      if(!legal.size||!goals.length)return null;
      const landings=new Map([...legal].filter(([key])=>{
        const [x,y]=key.split(',').map(Number);
        return preservesExit({x,y});
      }));
      let step=null;
      if(followRoute?.length>1){
        const indices=new Map(followRoute.map((point,i)=>[trailKey(point),i]));
        const here=indices.get(trailKey(unit));
        const front=indices.get(trailKey(followLeader))??followRoute.length;
        if(here!==undefined){
          // Follow the same bends in sequence. Do not cut across a parallel
          // corridor or pass the leader to improve straight-line distance.
          for(let i=front-1;i>here;i--){
            const point=followRoute[i],key=trailKey(point);
            if(!landings.has(key))continue;
            const route=routeTo(key);
            let index=here;
            if(route&&route.every(p=>(indices.get(trailKey(p))===++index)&&
              (!p.shieldTransit?.via||indices.has(trailKey(p.shieldTransit.via))))){step=point;break;}
          }
        }else{
          // Rejoin the back of the line, not the captain's end of a fork.
          const entry=followRoute.find((point,i)=>i<front&&landings.has(trailKey(point))&&routeTo(trailKey(point)));
          step=entry??TacticalEngine.strategicDestination(map,units,unit,[followRoute[0]],landings,{allowStep:safeStep});
          if(step&&!routeTo(trailKey(step)))step=null;
        }
      }else if(followLeader){
        // No confirmed trail yet (or an old room): keep the original anchor,
        // but reject any command whose actual canonical route crosses a hazard.
        step=TacticalEngine.strategicDestination(map,units,unit,[followLeader],landings,{goalRadius:1,allowStep:safeStep});
        if(step&&!routeTo(trailKey(step)))step=null;
      }else{
        step=TacticalEngine.strategicDestination(map,units,unit,goals,landings,{goalRadius:1,allowStep:safeStep});
        if(step&&!routeTo(trailKey(step)))step=null;
      }
      return step?moveTo(step):null;
    };
    const goalHumans=followLeader?[followLeader]:humans;
    // An isolated teammate should rejoin via a legal route before looking for
    // another fight. If there is no legal route back, let it defend in place.
    if(autonomous&&humans.length&&!humans.some(human=>distance(unit,human)<=COOP_AI_SUPPORT_RADIUS)){
      const regroup=moveToward(goalHumans);
      if(regroup)return regroup;
    }
    const healSkills=canonicalDirectEffectSkillOptions(unit,engine).filter(skill=>
      skill.target==='ALLY'&&skill.effects?.some(effect=>effect.type==='HEAL'));
    const heals=healSkills.filter(skill=>engine.unitRuntime.canUseSkill(unit,skill));
    if(heals.length){
      const patients=party.unitIds.map(id=>units.find(other=>other.id===id&&other.alive&&other.team===unit.team))
        .filter(Boolean).map(target=>({target,ratio:target.hp/Math.max(1,target.character.combat.hp)}))
        .filter(({ratio})=>ratio<VOLCANIC_EXPEDITION.aiHealBelowHpRatio)
        .sort((a,b)=>a.ratio-b.ratio||distance(unit,a.target)-distance(unit,b.target));
      const planner=patients.length?createCanonicalTargetPlanner(state,unit,engine):null;
      for(const {target} of patients)for(const skill of heals){
        const plan=canonicalTargetPlan(state,unit,target,skill,engine,{planner});
        if(!plan)continue;
        const safeApproach=autonomous&&humans.some(human=>distance({...unit,x:plan.x,y:plan.y},human)<=COOP_AI_SUPPORT_RADIUS);
        if(!plan.path.length||safeApproach&&preservesExit({x:plan.x,y:plan.y})&&routeTo(trailKey(plan)))
          return {type:'CAST_EFFECT_SKILL',unitId:unit.id,targetId:target.id,skillId:skill.id,
            ...(skill.variantId?{variantId:skill.variantId}:{})};
      }
    }
    if(autonomous&&legal.size&&!heals.length&&healSkills.some(skill=>
        engine.unitRuntime.skillManaCost(unit,skill)>Number(unit.mana))&&
        BattlefieldFieldEngine.canSenseManaWells(units,unit.team)){
      const wells=(map.manaWells||[]).filter(well=>well.team===unit.team&&
        legal.has(trailKey(well))&&humans.some(human=>distance(well,human)<=COOP_AI_SUPPORT_RADIUS))
        .sort((a,b)=>legal.get(trailKey(a))-legal.get(trailKey(b)));
      const recharge=wells.find(well=>preservesExit(well)&&routeTo(trailKey(well)));
      if(recharge)return moveTo(recharge);
    }
    const threats=units.filter(other=>other.alive&&isScenarioAutonomousTarget(state,other)&&
      TacticalEngine.actorCanTrackTarget(map,units,unit,other,environmentState,world))
      .sort((a,b)=>distance(unit,a)-distance(unit,b)||
        Number(a.hp)-Number(b.hp)||String(a.id).localeCompare(String(b.id)));
    if(threats.length){
      const skills=canonicalDirectAttackSkillOptions(unit);
      const planner=createCanonicalTargetPlanner(state,unit,engine);
      let approach=null;
      for(const target of threats){
        const adjacent=distance(unit,target)<=TacticalEngine.LOCAL_AWARENESS_RANGE;
        // Vision from another bot can expose the other branch of a maze to
        // the entire team. It does not authorize the bot to peel off alone.
        const spotters=autonomous?humans.filter(human=>
          TacticalEngine.occupiedCells(target).some(({x,y})=>
            TacticalEngine.canSee(map,human,{...target,x,y},environmentState))):[];
        const supportedFrom=origin=>spotters.some(human=>
          distance(origin,human)<=COOP_AI_SUPPORT_RADIUS);
        if(autonomous&&humans.length&&!adjacent&&!spotters.length)continue;
        for(const skill of skills){
          const plan=canonicalTargetPlan(state,unit,target,skill,engine,{planner});
          if(!plan)continue;
          const attack={type:'DECLARE_ATTACK',attackerId:unit.id,targetId:target.id,skillId:skill.id};
          if(!plan.path.length){
            if(!autonomous||adjacent||supportedFrom(unit)||
               (!humans.length&&TacticalEngine.canSee(map,unit,target,environmentState)))return attack;
          }else if(autonomous&&supportedFrom({...unit,x:plan.x,y:plan.y})&&
                   preservesExit({x:plan.x,y:plan.y})&&routeTo(trailKey(plan)))approach??=attack;
        }
      }
      if(approach)return approach;
    }
    const move=moveToward(goalHumans);
    if(move)return move;
    if(state.units.some(other=>other!==unit&&owns(state,seat,other)&&!other.acted&&!other.waited))
      return {type:'WAIT_UNIT',unitId:unit.id};
    return deploy()??{type:'END_TACTICAL_PHASE'};
  });
}

// The room calls this inside the same durable transaction as the human
// command. It returns each intermediate revision for the native event stream.
// Every bot gets at most a move, a direct action and a pass; it never starts
// another team round by itself, even if only computer-controlled units live.
export function advanceCooperativeAiTurns(session,{order}={}){
  const steps=[];
  if(!partyOf(session.state))return steps;
  const budget=partyOf(session.state).unitIds.reduce((size,id,seat)=>{
    if(!aiSeat(session.state,seat))return size;
    const owned=session.state.units.filter(unit=>owns(session.state,seat,unit)).length;
    const cards=partyOf(session.state).generatedCardSeats?.[seat]?.zones.hand.length??0;
    return size+Math.max(1,owned+cards)*3+cards;
  },0);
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
