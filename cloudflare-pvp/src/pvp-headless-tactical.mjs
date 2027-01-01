import {attackWeaponFor,naturalAttackProfile} from '../../js/equipment-database.js';
import {createBattleAreaFieldState} from "../../js/battle-area-field-engine.js";
import {BattleLog} from "../../js/battle-log.js";
import {ColinShieldMobilityEngine} from "../../js/colin-shield-mobility-engine.js";
import {UnitTraitEngine} from '../../js/unit-trait-engine.js';
import {BattlefieldFieldEngine} from '../../js/battlefield-field-engine.js';
import {BattleRoundRuleEngine} from '../../js/battle-round-rule-engine.js';
import {NeutralActorEngine} from '../../js/neutral-actor-engine.js';
import {BossEncounter,MonsterDatabase} from '../../js/monster-database.js';
import {chooseAutonomousBattleReaction} from '../../js/battle-reaction-decision-engine.js';
/**
 * Headless battle command integration under development. NOT DEPLOYED.
 *
 * Every geometry, environment, card and unit rule is delegated to the exact
 * js/ engine. This adapter only verifies player identity/phase and supplies
 * mandatory event callbacks. It must not become a second game ruleset.
 *
 * Basic attack/reactions, capture and Core attacks have integration tests.
 * Advanced skills, spell cards and full environmental event parity remain
 * incomplete, so this may not be activated in production.
 */
import { CardDatabase } from '../../js/card-database.js';
import { SkillDatabase } from '../../js/skill-database.js';
import { StageDatabase, VOLCANIC_CONTEST, VOLCANIC_EXPEDITION } from '../../js/stage-database.js';
import { BattleSetupEngine } from '../../js/battle-setup-engine.js';
import { MapGenerator } from '../../js/map-generator.js';
import { VOLCANO } from '../../js/map-database.js';
import { ItemInventoryEngine } from '../../js/item-inventory-engine.js';
import { StageEngine } from '../../js/stage-engine.js';
import { DeploymentEngine } from '../../js/deployment-engine.js';
import { TacticalEngine } from '../../js/tactical-engine.js';
import { VerticalMobilityEngine } from '../../js/vertical-mobility-engine.js';
import { ItemRuntimeEngine } from '../../js/item-runtime-engine.js';
import { DeathLifecycleEngine } from '../../js/death-lifecycle-engine.js';
import { EncounterRewardEngine } from '../../js/encounter-reward-engine.js';
import '../../js/card-phase-controller.js';
import { BattleCoreCaptureController } from '../../js/battle-core-capture-controller.js';
import { BattleObjectiveController } from '../../js/battle-objective-controller.js';
import '../../js/objective-engine.js';
import { CardPhaseEngine } from '../../js/card-phase-engine.js';
import { PvpCommandError } from '../../shared/pvp-command-contract.mjs';
import { deployCanonicalCard,projectCardDeployment } from './pvp-headless-deployment.mjs';
import { withCanonicalEngines } from './pvp-engine-context.mjs';
import { createCanonicalEnvironmentController } from './pvp-environment-controller.mjs';
import {declareCanonicalAttack,reactCanonicalAttack,pendingReactionOptions,canonicalDirectAttackSkillOptions,commitCanonicalTargetApproach,beginCooperativeNeutralReaction,isCooperativeNeutralReaction} from './pvp-headless-engagement.mjs';
import {applyCanonicalPostEngagementEffect} from './pvp-headless-post-effect.mjs';
import {canonicalTargetPlan} from './pvp-headless-target-plan.mjs';
import {advanceCanonicalRound} from './pvp-headless-turns.mjs';
import {castCanonicalDirectEffectSkill,canonicalDirectEffectSkillOptions} from './pvp-headless-effect-skills.mjs';
import {castCanonicalSelfUtility,canonicalSelfUtilityOptions} from './pvp-headless-self-utility.mjs';
import {castCanonicalEnvironmentContact,canonicalEnvironmentContactOptions} from './pvp-headless-environment-contact.mjs';
import {castCanonicalEnchantment,completeCanonicalEnchantmentFollowup,canonicalEnchantmentOptions,createOfficialEnchantmentController,canonicalEnchantmentImpactHooks} from './pvp-headless-enchantment.mjs';
import {playCanonicalInstantCard} from './pvp-headless-instant-cards.mjs';
import {playCanonicalTargetedCard,resolveCanonicalCardReaction,pendingCardReactionView} from './pvp-headless-targeted-cards.mjs';
import {castCanonicalBloodShadow,chooseCanonicalBloodMemory,canonicalBloodShadowTargets,bloodMemoryOptionsForSeat} from './pvp-headless-blood-shadow.mjs';
import {castCanonicalBloodBurst,canonicalBloodBurstSkills} from './pvp-headless-blood-burst.mjs';
import {castCanonicalAreaField,canonicalAreaFieldSkillOptions,createCanonicalAreaFields} from './pvp-field-controller.mjs';
import {castCanonicalMapSkill,canonicalImmediateMapSkillOptions,resolveCanonicalNeutralMapSkill} from './pvp-headless-map-skills.mjs';
import {castCanonicalTransport,canonicalTransportOptions} from './pvp-headless-transport.mjs';
import {castCanonicalCharge,canonicalChargeOptions} from './pvp-headless-charge.mjs';
import {castCanonicalPickpocket,canonicalPickpocketOptions} from './pvp-headless-pickpocket.mjs';
import {createCanonicalPerception,castCanonicalPerception,canonicalPerceptionOptions,canonicalWorldForViewer} from './pvp-perception-controller.mjs';
import './pvp-canonical-setup.mjs';
import '../../js/unit-animation-engine.js';
import {projectCanonicalAimOptions} from './pvp-headless-aim-projection.mjs';
import '../../js/tactical-action-controller.js';

const OWNER=['PLAYER','ENEMY'];
const UNIT_TEAM=['P','E'];
const CARD_PHASE=['PLAYER_CARD_PHASE','ENEMY_CARD_PHASE'];
const TACTICAL_PHASE=['PLAYER_TACTICAL_PHASE','ENEMY_TACTICAL_PHASE'];
const eventTypes=new Set(['ENTER_TILE','ROUND_START','UNIT_DEFEATED','DEPLOYMENT_POINT_CAPTURED']);
function fail(code){throw new PvpCommandError(code);}
function sameKeys(o, expected) {
  return o && typeof o==='object' && !Array.isArray(o) &&
    Object.keys(o).sort().join('|')===expected.slice().sort().join('|');
}
function requireReady(game){
  if(!game?.battlefield?.map||!game.environmentState||!game.stageState||
     !Array.isArray(game.units)||!Array.isArray(game.cards)||game.cards.length!==2||
     !Number.isSafeInteger(game.round))fail('CANONICAL_WORLD_REQUIRED');
}
function seatOwner(game,seat){
  if(seat!==0&&seat!==1)fail('BAD_SEAT');
  return game.activeSeat===seat;
}
/** Core attacks have a stricter official orchestration contract than a
 * normal direct engagement. This predicate is shared by the command reducer
 * and the seat-private menu projection: the client does not infer eligibility.
 */
export function isCanonicalCoreAttackSkill(unit,skill){
  return !!skill&&skill.category==='ATTACK'&&skill.target==='ENEMY'&&
    (!skill.targetType||skill.targetType==='SINGLE')&&!!skill.weapon&&
    !skill.utilityAction&&!skill.approach&&!skill.bloodShadow&&!skill.channel&&
    !skill.effects&&!skill.relationEffects&&!skill.verdictCross&&
    !skill.affixes?.length;
}
function canonicalCoreAttackSkills(unit,engine,{usableOnly=true}={}){
  return SkillDatabase.list(engine.effect.skillIds(unit)).map(skill=>engine.unitRuntime.skillForUnit(unit,skill)||skill)
    .filter(skill=>isCanonicalCoreAttackSkill(unit,skill)&&(!usableOnly||engine.unitRuntime.canUseSkill(unit,skill)));
}
function officialSkillView(unit,skill,engine){
  const range=TacticalEngine.range(skill),weapon=attackWeaponFor(unit,skill);
  const profile=naturalAttackProfile(weapon,skill.attackType==="INHERIT"?weapon?.attackType:skill.attackType);
  return {id:skill.id,name:skill.name,range:{min:range.min,max:range.max},...(profile?{naturalAttackProfile:profile}:{}),
    ...(skill.variantId?{variantId:skill.variantId}:{}),
    ...(skill._runtimeIconForm?{semanticIconId:SkillDatabase.semanticIconId(skill)}:{}),
    resourceLabel:engine.unitRuntime.resourceLabel(unit,skill)};
}
function snapshotUnit(u){return {
  id:u.id,team:u.team,characterId:u.character?.id,x:u.x,y:u.y,z:u.z,
  shieldPassengerId:u.shieldPassengerId||null,shieldRidingOn:u.shieldRidingOn||null,
  shieldMobilityMode:u.shieldMobilityMode||null,
  hp:u.hp,mana:u.mana,alive:u.alive,moved:u.moved,acted:u.acted,waited:u.waited,
  facing:u.facing,resources:u.resources,...(u.boss?{footprint:TacticalEngine.footprintOf(u)}:{})
};}
function serverCallbacks(game,engine){
  const logs=game.events??=([]);
  const pushLog=(message,type='SYSTEM',scope=null)=>{
    const seats=scope?.viewerTeam!=null?[UNIT_TEAM.indexOf(scope.viewerTeam)]:scope?.combat===true?[0,1]:[game.activeSeat];
    const stage=game.stage||StageDatabase.get(game.stageId);
    const world={map:game.battlefield?.map,units:game.units,cores:game.battlefield?.cores,stage:{...stage,deploymentPoints:game.battlefield?.deploymentPoints},environmentState:game.environmentState};
    for(const seat of seats){
      const team=UNIT_TEAM[seat],session=game.perceptionState?.session;
      if(!team||(session?.active&&session.team!==team)||!BattleLog.mayPublish(world,team,scope,TacticalEngine))continue;
      logs.push({type,text:String(message),seat,visibilityAuthorized:true});
    }
    if(logs.length>160)logs.splice(0,logs.length-160);
  };
  const stageEvent=event=>{
    if(!eventTypes.has(event?.type))fail('CANONICAL_STAGE_EVENT_UNSUPPORTED');
    // Script spawns follow tactical-game.spawnFromScript one-to-one, but the
    // resulting unit is persisted in the authoritative room rather than a
    // browser-local roster. StageEngine is still the only script dispatcher.
    const spawned=action=>{
      const requested=String(action.team||'ENEMY').toUpperCase();
      const team=requested==='PLAYER'?'P':requested==='NEUTRAL'?'N':'E';
      // Unknown neutral units are still forbidden. Registered monsters use
      // the existing NeutralActorEngine and official BattleResolution.
      const monster=MonsterDatabase.forCharacter(action.characterId);
      if(team==='N'&&!monster)fail('CANONICAL_NEUTRAL_ACTOR_TURN_REQUIRED');
      if(TacticalEngine.occupantAt(game.units,action.x,action.y))return null;
      const character=globalThis.CHARACTERS?.[action.characterId];
      if(!character)return null;
      const prefix=team==='P'?'p':team==='N'?'n':'e';
      let n=0,id;
      do{id=`${prefix}s${n++}`;}while(game.units.some(u=>u.id===id));
      const created=engine.unitRuntime.create({id,team,
        characterId:action.characterId,x:action.x,y:action.y,
        map:game.battlefield.map});
      if(!created)return null;
      if(team==='N'){
        created.monsterId=monster.id;
        created.footprint={...monster.footprint};
        const cellOk=TacticalEngine.occupiedCells(created).every(cell=>{
          const tile=TacticalEngine.tile(game.battlefield.map,cell.x,cell.y);
          return tile&&TacticalEngine.canOccupyTerrain(created,tile)&&
            !TacticalEngine.isBlockedByObject(game.battlefield.map,cell.x,cell.y,created)&&
            !TacticalEngine.occupantAt(game.units,cell.x,cell.y);
        });
        if(!cellOk)return null;
      }
      const {_runtimeMap,...unit}=created;
      game.units.push(unit);
      engine.unitRuntime.syncLiveRoster(game.units);
      engine.unitRuntime.syncForestSouls(game.battlefield.map,game.units,game.round);
      engine.effect.syncConditionalPassives([unit],game.environmentState,{map:game.battlefield.map});
      if(game.fieldState?.smokeFields?.length)
        createCanonicalAreaFields(game,engine,{pushLog,handleDefeated}).syncSmokeCover(unit);
      pushLog(`${character.name} 出現在 (${action.x},${action.y})。`);
      return unit;
    };
    StageEngine.runBattleEvent(game.stageState,event,{
      map:game.battlefield.map,units:game.units,round:game.round,random:engine.random,
      unitRuntime:engine.unitRuntime,effectEngine:engine.effect,
      fieldEngine:BattlefieldFieldEngine,shieldEngine:ColinShieldMobilityEngine,
      createEncounterUnit:(id,team,characterId,x,y)=>{
        const created=engine.unitRuntime.create({id,team,characterId,x,y,map:game.battlefield.map,cores:game.battlefield.cores});
        if(!created)return null;
        const {_runtimeMap,...unit}=created;
        return unit;
      },
      onEncounterSpawn:unit=>{
        engine.unitRuntime.syncLiveRoster(game.units);
        engine.effect.syncConditionalPassives([unit],game.environmentState,{map:game.battlefield.map});
        if(game.fieldState?.smokeFields?.length)
          createCanonicalAreaFields(game,engine,{pushLog,handleDefeated}).syncSmokeCover(unit);
        if(game.stageState.coopParty&&game.stageState.expedition?.section==='MAZE'){
          const encounter=game.stageState.encounterState?.definitions.find(d=>d.id===unit.encounterId);
          if(encounter?.announcedAs)
            pushLog(`${encounter.announcedAs}｜${unit.character.name} 現身。`,'BATTLE',
              {viewerTeam:'P',units:[unit]});
        }
      },
      log:pushLog,spawn:spawned,onObjectiveChanged:()=>{}
    });
  };
  const death=DeathLifecycleEngine.create({stageEvent,pushLog,round:()=>game.round,units:()=>game.units,
    cardStateFor:unit=>game.perceptionState?.session?.defeatCards?.[(unit.controlOverride?.originalTeam||unit.team)==='P'?0:1]||
      game.cards[(unit.controlOverride?.originalTeam||unit.team)==='P'?0:1],
    deathScope:()=>game.perceptionState?.session,allowRewards:()=>!game.perceptionState?.session?.active,
    encounterRewardContext:(_unit,source)=>({playerCardState:()=>game.cards[0],enemyCardState:()=>game.cards[1],rng:engine.random,
      pushLog:(message,type)=>pushLog(message,type,{viewerTeam:source?.team})}),
    onDefeated:()=>{},onFinalized:()=>{}});
  const handleDefeated=(unit,source,cause)=>{
    const result=death.finalize(unit,source,cause);
    BattlefieldFieldEngine.pruneManaWells(game.battlefield.map,game.units);
    return result;
  };
  const damageUnitFlat=(unit,rawDamage,name='ENVIRONMENT',defeatCredit=null,{damageType="PHYSICAL"}={})=>{
    if(!unit?.alive)return;
    const actual=engine.effect.applyDamage(unit,rawDamage,{kind:'EXTERNAL',damageType,...(damageType==='FIRE'?{map:game.battlefield.map,environmentState:game.environmentState}:{})});
    if(!actual)fail('CANONICAL_ENVIRONMENT_DAMAGE_FAILED');
    pushLog(`${name} → ${unit.character.name}｜${actual.hpLoss} 傷害｜HP ${unit.hp}。`,'BATTLE',{units:[unit],combat:true});
    if(unit.hp<=0)handleDefeated(unit,defeatCredit?.unit??null,DeathLifecycleEngine.creditedCause(defeatCredit?.cause??{type:'ENVIRONMENT',name},defeatCredit));
  };
  return {damageUnitFlat,handleDefeated,stageEvent,pushLog,random:engine.random};
}
// Official objectives are the sole Core victory authority for all actions.
const PVP_SURRENDER_PHASES=new Set(['BATTLEFIELD_READY',...CARD_PHASE,...TACTICAL_PHASE,'PVP_REACTION_PENDING']);
const canSurrenderBattle=game=>PVP_SURRENDER_PHASES.has(game?.phase)&&!game.matchResult;
function matchObjectiveAuthority(game,hooks){
  const stage=StageDatabase.get(game.stageId);
  stage.cores=game.battlefield.cores;
  stage.deploymentPoints=game.battlefield.deploymentPoints;
  const volcanic=game.stageState?.competitiveObjective===VOLCANIC_CONTEST;
  if(volcanic)stage.captureDamage=0;
  const hasPendingRecovery=owner=>[...(game.fieldState?.persistentAreas||[]),...(game.fieldState?.sanctuaries||[])]
    .some(field=>field.team===UNIT_TEAM[OWNER.indexOf(owner)]);
  const canCheckExhaustion=()=>game.phase!=='BATTLEFIELD_READY'&&!pendingPhaseDecision(game);
  const getState=()=>({stage,stageState:game.stageState,units:game.units,
    cores:game.battlefield.cores,round:game.round,cardState:game.cards[0],
    enemyCardState:game.cards[1],matchResult:game.matchResult});
  const objective=BattleObjectiveController.create({state:getState,hasPendingRecovery,canCheckExhaustion,
    setMatchResult:(result,reason)=>{
      game.matchResult=result;game.matchEndReason=reason||'CORE_DESTROYED';
      game.phase='MATCH_ENDED';game.activeSeat=null;
      game.pendingAttack=null;game.pendingCardReaction=null;game.pendingBloodMemoryChoice=null;
      game.pendingEnchantmentFollowup=null;game.pendingMove=null;
    },
    onMatchEnd:(result,reason)=>{
      const text=reason==='SURRENDER'
        ?(result==='VICTORY'?'右側玩家投降。':'左側玩家投降。')
        :reason==='BOSS_DEFEATED'?'遠古紅龍已遭擊殺，屠龍方獲勝。'
        :reason==='BATTLE_EXHAUSTED'?'可作戰兵力和牌已全部耗盡。':null;
      const label=text?text+' ':'';
      for(const viewerTeam of UNIT_TEAM)hooks.pushLog(`${label}對戰結束。`,'SYSTEM',{viewerTeam});
    }});
  function checkMatchEnd(){
    if(game.perceptionState?.session?.active)return false;
    if(objective.checkMatchEnd())return true;
    if(game.stageState?.coopParty||volcanic||!canCheckExhaustion())return false;
    // Preserve the ordinary competitive mode's stricter card-zone rule.
    const ctx={...objective.objectiveContext(),hasPendingRecovery};
    const left=globalThis.ObjectiveEngine.exhausted(ctx,'PLAYER');
    const right=globalThis.ObjectiveEngine.exhausted(ctx,'ENEMY');
    return (left||right)?objective.finishMatch(left&&right?'DRAW':left?'DEFEAT':'VICTORY','BATTLE_EXHAUSTED'):false;
  }
  return {stage,getState,objective,checkMatchEnd};
}
/** Only a verified authoritative server may start. Never accept seed/maps from clients. */
export function beginCanonicalPlayerCardPhase(game){
  requireReady(game);
  if(game.phase!=='BATTLEFIELD_READY')fail('BATTLE_ALREADY_STARTED');
  if(game.activeSeat!=null)fail('BAD_PREBATTLE_SEAT');
  game.events=[];
  game.fieldState??=createBattleAreaFieldState();
  game.activeSeat=0;
  game.phase=CARD_PHASE[0];
  const stage=StageDatabase.get(game.stageId);
  game.stageState??=StageEngine.create(stage.scriptId,{victory:stage.victory,defeat:stage.defeat});
  return withCanonicalEngines(game,engine=>{
    const hooks=serverCallbacks(game,engine);
    // BattleSetupEngine already created and fired the initial encounter state.
    if(game.stageState.expeditionBriefing&&game.round===1)hooks.pushLog(game.stageState.expeditionBriefing,'SYSTEM',{public:true});
    // BEGIN_BATTLE only starts the round; it must never recreate ecology.
    engine.unitRuntime.syncLiveRoster(game.units);
    hooks.stageEvent({type:'ROUND_START',round:game.round,team:OWNER[0]});
    CardPhaseEngine.beginRound(game.cards[0]);
    return game;
  });
}
function finishNeutralActor(unit,round,queue){
  if(unit.boss)NeutralActorEngine.finishAction(unit,round,queue);
  else NeutralActorEngine.markActed(unit,round);
}
// Original neutral scheduler with a persistable continuation at exactly one
// point: after real approach/selection and before a visible direct strike.
function continueCanonicalNeutralPhase(game,engine,hooks,
  berserkActors=NeutralActorEngine.availableActors(game.units,game.round)){
  for(let index=0;;index++){
    if(index===berserkActors.length){
      // A defender can counter-kill the last patrol and trigger a real
      // reinforcement while the neutral queue is paused. Dispatch new
      // eligible arrivals once; the round validator must not skip them.
      if(game.stageState.coopParty)berserkActors.push(...NeutralActorEngine.availableActors(game.units,game.round));
      if(index===berserkActors.length)break;
    }
    const neutral=berserkActors[index];
    if(!neutral.alive)continue;
    NeutralActorEngine.beginAction(neutral);
    const flyPath=(path,options)=>{
      BattlefieldFieldEngine.beginMove(neutral);
      try{return createCanonicalEnvironmentController(game,hooks).traverseUnitPath(neutral,path,options);}
      finally{BattlefieldFieldEngine.endMove(neutral);}
    };
    const stance=NeutralActorEngine.syncBossFlight({map:game.battlefield.map,units:game.units,unit:neutral,round:game.round,traverse:flyPath});
    if(!neutral.alive)continue;
    if(stance)hooks.pushLog(`${neutral.character.name} ${stance==="FLYING"?"振翼升空":"落回地面"}。`,'BATTLE',{units:[neutral],public:neutral.boss?.profile?.publicTelegraphs===true});
    const finishNeutral=()=>finishNeutralActor(neutral,game.round,berserkActors);
    const bossPlan=()=>NeutralActorEngine.planBossAction({map:game.battlefield.map,units:game.units,
      unit:neutral,round:game.round,runtime:engine.unitRuntime,random:engine.random,environmentState:game.environmentState});
    const waterMode=NeutralActorEngine.chooseAquaticStance?.({
      map:game.battlefield.map,units:game.units,unit:neutral,
      environmentState:game.environmentState});
    if(waterMode)hooks.pushLog(`${neutral.character.name} ${waterMode.to==='DIVING'?'下潛至水中':'上浮露出頭部'}。`,'BATTLE');
    const picked=NeutralActorEngine.tryPickup?.({map:game.battlefield.map,units:game.units,unit:neutral,environmentState:game.environmentState});
    if(picked){hooks.pushLog(`${neutral.character.name} 拾起巨石。`,'BATTLE');finishNeutral();neutral.moved=true;neutral.acted=true;neutral.waited=true;continue;}
    const bossStep=NeutralActorEngine.bossOpeningStep({map:game.battlefield.map,units:game.units,
      unit:neutral,round:game.round,random:engine.random,environmentState:game.environmentState,runtime:engine.unitRuntime});
    if(bossStep.length){
      const sweep=neutral.boss?.arenaLap&&neutral.boss.warning?.cells?.length>0&&
        !BossEncounter.skillDisabled(neutral,neutral.boss.warning.skillId);
      flyPath(bossStep,sweep?{kind:"BOSS_AERIAL_SWEEP"}:undefined);
    }
    let plan=bossPlan();
    let action=neutral.boss?plan:NeutralActorEngine.chooseAttack({map:game.battlefield.map,
      units:game.units,unit:neutral,runtime:engine.unitRuntime,
      random:engine.random,environmentState:game.environmentState});
    if(!action){
      const path=bossStep.length?[]:NeutralActorEngine.chooseMove({map:game.battlefield.map,
        units:game.units,unit:neutral,random:engine.random,
        environmentState:game.environmentState});
      if(path.length){
        BattlefieldFieldEngine.beginMove(neutral);
        const environment=createCanonicalEnvironmentController(game,hooks);
        for(const tile of path){
          neutral._fieldEntryFrom={x:neutral.x,y:neutral.y};
          const movement=environment.traverseUnitPath(neutral,[tile]);
          if(!movement?.completed||!neutral.alive||neutral._fieldMoveInterrupted)break;
        }
        BattlefieldFieldEngine.endMove(neutral);
      }
      if(neutral.alive){
        const afterMove=NeutralActorEngine.chooseAquaticStance?.({
          map:game.battlefield.map,units:game.units,unit:neutral,
          environmentState:game.environmentState});
        if(afterMove)hooks.pushLog(`${neutral.character.name} ${afterMove.to==='DIVING'?'下潛至水中':'上浮露出頭部'}。`,'BATTLE');
        const picked=NeutralActorEngine.tryPickup?.({map:game.battlefield.map,units:game.units,unit:neutral,environmentState:game.environmentState});
        if(picked){hooks.pushLog(`${neutral.character.name} 拾起巨石。`,'BATTLE');finishNeutral();neutral.moved=true;neutral.acted=true;neutral.waited=true;continue;}
        plan=bossPlan();
        action=neutral.boss?plan:NeutralActorEngine.chooseAttack({
          map:game.battlefield.map,units:game.units,unit:neutral,
          runtime:engine.unitRuntime,random:engine.random,
          environmentState:game.environmentState});
      }
    }
    if(plan?.type==="FETCH_BOULDER"||plan?.type==="TERRAIN_BOSS_MOVE"){
      const result=NeutralActorEngine.commitBossPositioning({map:game.battlefield.map,unit:neutral,plan,
        traverse:path=>{
          const environment=createCanonicalEnvironmentController(game,hooks);
          BattlefieldFieldEngine.beginMove(neutral);
          const move=environment.traverseUnitPath(neutral,path);
          BattlefieldFieldEngine.endMove(neutral);
          return move;
        }});
      if(plan.type==="FETCH_BOULDER")hooks.pushLog(result?.object?
        `${neutral.character.name} 撿起巨岩，這回合不攻擊。`:`${neutral.character.name} 正走向巨岩，這回合不攻擊。`,
        'BATTLE',{units:[neutral],public:true});
      finishNeutral();neutral.moved=true;neutral.acted=true;neutral.waited=true;
      if(matchObjectiveAuthority(game,hooks).checkMatchEnd())return{accepted:true,state:game};
      continue;
    }
    if(plan?.type==="AREA"){
      const ended=()=>matchObjectiveAuthority(game,hooks).checkMatchEnd();
      if(!resolveCanonicalNeutralMapSkill(game,neutral,plan,engine,hooks,ended))
        hooks.pushLog(`${neutral.character.name} 的預警攻擊未命中標記格。`,'BATTLE',{units:[neutral],cells:plan.warning.cells,combat:true});
      finishNeutral();
      if(ended())return {accepted:true,state:game};
      continue;
    }
    if(plan&&plan.type!=="ATTACK"){
      if(plan.type==="WARNING"||plan.type==="MISSED")hooks.pushLog(plan.type==="WARNING"?
        `${neutral.character.name} 將在下回合攻擊標記格。`:`${neutral.character.name} 的預警攻擊未命中標記格。`,
        'BATTLE',{units:[neutral],cells:[plan.warning],combat:true,public:neutral.boss?.profile?.publicTelegraphs===true});
      finishNeutral();
      neutral.moved=true;neutral.acted=true;neutral.waited=true;
      continue;
    }
    if(action){
      if(game.stageState?.coopParty&&neutral.monsterId&&!neutral.controlOverride){
        const previous=neutral.currentThreatTargetId;
        neutral.currentThreatTargetId=action.target.id;
        NeutralActorEngine.rememberVisibleTarget(neutral,action.target);
        if(previous!==action.target.id){
          const reason={DAMAGE:'造成傷害',HEAL:'有效治療',GUARD:'護援',SHIELD:'護盾吸收'}[
            BossEncounter.threatEntry(neutral,action.target)?.reason];
          hooks.pushLog(`${neutral.character.name} ${previous?'轉向':'盯上'} ${action.target.character.name}${reason?`｜最近的仇恨：${reason}`:''}。`,
            'BATTLE',{viewerTeam:'P',units:[neutral,action.target]});
        }
      }
      if(game.stageState?.coopParty&&beginCooperativeNeutralReaction(game,neutral,action.target,action.skill)){
        // Persist only the tail after the current action; its movement, RNG
        // and reserved attack already happened. Resume without replanning it.
        game.coopNeutralRemaining=berserkActors.slice(index+1).map(unit=>unit.id);
        return {accepted:true,state:game};
      }
      const terrainBoss=neutral.boss?.profile?.terrainTactics;
      const terrain=terrainBoss?createCanonicalEnvironmentController(game,hooks):null;
      if(terrainBoss)hooks.pushLog(`${neutral.character.name} 點名 ${action.target.character.name}｜${action.skill.name}`,'BATTLE',{units:[neutral,action.target],combat:true});
      // A berserk neutral is autonomous; defend with the same official
      // reaction selector used by other headless AI. No invented PvP
      // chance, damage formula or ad-hoc COUNTER shortcut.
      const defense=chooseAutonomousBattleReaction({map:game.battlefield.map,
        units:game.units,attacker:neutral,defender:action.target,skill:action.skill,
        environmentState:game.environmentState,resolution:engine.battleResolution,
        canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s)});
      engine.battleResolution.resolve({map:game.battlefield.map,units:game.units,
        environmentState:game.environmentState,initiator:neutral,target:action.target,
        skill:action.skill,actions:[],reaction:defense.reaction,
        interception:defense.interception},{
          canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),
          consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
          onDefeated:hooks.handleDefeated,
          ...(terrain?{onPostEffect:entry=>applyCanonicalPostEngagementEffect(entry,terrain,hooks),
            onBackstep:(u)=>terrain.enterTile(u),onObjectFragments:({source,landing,harmed})=>{
              for(const {unit,damage} of harmed)
                hooks.pushLog(`岩石碎片 → ${unit.character.name}｜${damage} HP 損失`,'BATTLE',{units:[source,unit],cells:[landing],combat:true});
            }}:{})});
      hooks.pushLog(neutral.monsterId?`${neutral.character.name} 使用 ${action.skill.name} 發動攻擊。`:`${neutral.character.name} 高維失控，敵我不分地發動攻擊。`,'BATTLE');
    }else hooks.pushLog(neutral.monsterId?`${neutral.character.name} 本回合沒有合法攻擊目標。`:`${neutral.character.name} 高維失控，但沒有合法可攻擊目標。`,'BATTLE');
    finishNeutral();neutral.moved=true;neutral.acted=true;neutral.waited=true;
    if(matchObjectiveAuthority(game,hooks).checkMatchEnd())return{accepted:true,state:game};
  }
  // The PvP coordinator explicitly supports a cross-round berserk Livia.
  // Run polarity recovery DURING round advance (before resetting units)
  // so an actor released at center can act on its restored original team.
  return advanceCanonicalRound(game,engine,hooks,
    matchObjectiveAuthority(game,hooks).checkMatchEnd,{
      onRoundStart:round=>BattleRoundRuleEngine.onRoundStart({
        map:game.battlefield.map,units:game.units,
        round,random:engine.random})
    });
}
function enterExpeditionPortal(game,action,seat,engine,hooks){
  if(game.phase!==TACTICAL_PHASE[seat]||!sameKeys(action,['type','unitId'])||
    typeof action.unitId!=='string'||game.matchResult||game.pendingAttack||
    game.pendingBloodMemoryChoice||game.pendingEnchantmentFollowup)fail('INVALID_EXPEDITION_PORTAL_COMMAND');
  const actor=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
  const portal=BattleSetupEngine.expeditionPortal(game.stageState,game.battlefield.map,game.units,actor);
  if(!actor||actor.waited||actor.acted||!portal?.reachable)fail('EXPEDITION_PORTAL_OUT_OF_REACH');
  if(!portal.ready)fail('EXPEDITION_PORTAL_LOCKED');
  const progress=game.stageState.expedition,nextSection=progress.section==='MAZE'?'ARENA':'MAZE',
    nextLeg=progress.leg+(nextSection==='MAZE'?1:0);
  const boss=VOLCANIC_EXPEDITION.chamberBosses[nextLeg];
  if(!boss)fail('INVALID_EXPEDITION_SEGMENT');
  const {map,cores,deploymentPoints,meta}=MapGenerator.expeditionBattlefield({
    size:game.scenario.mapSize,seed:game.serverMapSeed,leg:nextLeg,section:nextSection,
    bossFootprint:MonsterDatabase.get(boss.monsterId).footprint.width
  });
  const fresh=BattleSetupEngine.expeditionSection(map,game.scenario);
  const party=game.stageState.coopParty;
  // Do not instantiate the players again or run a fake extra turn; preserve
  // their HP, statuses, inventories, RNG and acted flags in the same room.
  const retained=game.units.filter(u=>u.team==='P'||u.controlOverride?.originalTeam==='P'||party.unitIds.includes(u.id));
  const heroes=party.unitIds.map(id=>retained.find(unit=>unit.id===id&&unit.alive)).filter(Boolean);
  const others=retained.filter(unit=>unit.alive&&!heroes.includes(unit))
    .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const arrival=map.dungeon.arrival,placed=[],positions=new Map();
  const planGroup=(units,pads)=>{
    const allowed=new Set(pads.map(({x,y})=>`${x},${y}`));
    for(const unit of units.filter(u=>u.occupiesTile!==false)){
      const pos=pads.find(t=>TacticalEngine.occupiedCells(unit,t).every(({x,y})=>{
        const tile=TacticalEngine.tile(map,x,y);
        return allowed.has(`${x},${y}`)&&tile?.terrain==='HIGH_GROUND'&&!tile.lavaDepth;
      })&&TacticalEngine.canOccupyFootprint(map,placed,unit,t.x,t.y,{ignoreElevation:true}));
      if(!pos)fail('NO_COOP_DEPLOYMENT_CELL');
      positions.set(unit.id,pos);
      placed.push({...unit,x:pos.x,y:pos.y});
    }
  };
  planGroup(heroes,arrival.heroes);
  planGroup(others,arrival.support);
  // Plan before writing positions so a failed formation cannot move part of
  // the roster. Non-blocking companions use their owner's NEW position.
  game.units=retained;
  for(const unit of [...heroes,...others]){
    const pos=positions.get(unit.id)??positions.get(unit.ownerUnitId??unit.summonerId)??map.dungeon.start;
    unit.x=pos.x;unit.y=pos.y;
    unit.shieldPassengerId=null;unit.shieldRidingOn=null;
    delete unit.carriedEnvironmentObjectId;
    for(const key of ['_fieldEntryFrom','_fieldMoveInterrupted','_fieldMoveInteracted','_motionPath','_shieldMoveKind'])delete unit[key];
    VerticalMobilityEngine.syncUnit(unit,TacticalEngine.tile(map,pos.x,pos.y),{mode:"GROUND"});
  }
  game.battlefield={...game.battlefield,map,cores,deploymentPoints,meta};
  const environment=game.environmentState;
  environment.effects.clear();environment.destroyedObjects?.clear();
  map.volcano.nextEruption+=Number(environment.climate?.turn||0);
  globalThis.EnvironmentObjectEngine.initializeMap(map,{seed:map.seed});
  globalThis.HydrologyEngine.initializeMap(map);
  globalThis.EnvironmentEngine.initializeVolcano(map,environment);
  globalThis.ClimateEngine.initializeMap(map,environment);
  game.fieldState=createBattleAreaFieldState();
  ItemInventoryEngine.restoreBattleGroundItems([]);
  game.stageState.expedition=fresh.progress;
  game.stageState.expeditionChests=fresh.chests;
  const encounters=BattleSetupEngine.spawnExpeditionSection(fresh.definitions,{map,units:game.units,
    createUnit:(id,team,characterId,x,y)=>{
      const created=engine.unitRuntime.create({id,team,characterId,x,y,map,cores});
      if(!created)return null;
      const {_runtimeMap,...unit}=created;return unit;
    },
    // Boss-room arrival is authored public information. Maze residents
    // must not announce their unseen names or coordinates on zone load.
    pushLog:nextSection==='ARENA'?(text)=>hooks.pushLog(text,'SYSTEM',{public:true}):undefined});
  game.stageState.encounterState=encounters;
  if(nextSection==='ARENA'&&!encounters.spawned.length)fail('EXPEDITION_BOSS_SPAWN_FAILED');
  engine.unitRuntime.syncLiveRoster(game.units);
  engine.effect.syncConditionalPassives(game.units,environment,{map:game.battlefield.map});
  hooks.pushLog(`傳送｜隊伍進入「${fresh.progress.title}」。`,'SYSTEM',{public:true});
  return {accepted:true,state:game};
}

/** Explicit turn + card-phase validation only; official engines perform action rules. */
export function resolveCanonicalPlayerCommand(game,action,seat){
  requireReady(game);
  if(game.pendingCardReaction){
    if(action?.type!=='REACT_CARD'||game.pendingCardReaction.defendingSeat!==seat)fail('CARD_REACTION_REQUIRED');
  }else if(!seatOwner(game,seat))fail('NOT_YOUR_TURN');
  return withCanonicalEngines(game,engine=>{
    // Viewing/rotating the moved actor is NOT a tactical commitment.
    // Preserve the official pending-move origin until an actual action
    // commits it, or until CANCEL_MOVE explicitly restores it.
    if(game.pendingMove&& !['CANCEL_MOVE','ROTATE_UNIT','ADJUST_FLIGHT_ALTITUDE','ADJUST_DIVE_MODE'].includes(action?.type)){
      globalThis.BattleEnvironmentController.commitAlchemyHarvest(
        game.units.find(unit=>unit.id===game.pendingMove.unitId));
      game.pendingMove=null;
    }
    if(action?.type==='CANCEL_MOVE'){
      if(game.phase!==TACTICAL_PHASE[seat]||
         !sameKeys(action,['type','unitId'])||typeof action.unitId!=='string')
        fail('INVALID_CANCEL_MOVE_COMMAND');
      const origin=game.pendingMove;
      const unit=game.units.find(u=>u.id===action.unitId&&u.team===UNIT_TEAM[seat]&&u.alive);
      if(!unit||origin?.unitId!==unit.id||origin.seat!==seat||unit.acted||!unit.moved)
        fail('NO_CANCELABLE_MOVE');
      if(game.units.some(u=>u.alive&&u.id!==unit.id&&u.x===origin.x&&u.y===origin.y))
        fail('MOVE_ORIGIN_OCCUPIED');
      if(globalThis.TacticalActionController?.restorePendingMove(unit,origin,{units:game.units,map:game.battlefield.map})!==true)
        fail('CANONICAL_MOVE_RESTORE_FAILED');
      game.pendingMove=null;
      return {accepted:true,state:game,unitId:unit.id};
    }
    engine.unitRuntime.syncLiveRoster(game.units);
    const hooks=serverCallbacks(game,engine);
    if(game.pendingCardReaction)return resolveCanonicalCardReaction(game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    // A blood-shadow attack has already committed teleport/drain before the
    // optional memory choice. No later instruction may replay that attack.
    if(game.pendingBloodMemoryChoice&&action?.type!=='CHOOSE_BLOOD_MEMORY')
      fail('BLOOD_MEMORY_CHOICE_REQUIRED');
    if(action?.type==='CHOOSE_BLOOD_MEMORY')return chooseCanonicalBloodMemory(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    // A self-enchantment is one action with one optional weapon attack. The
    // choice is in the room state (not a transient browser/controller closure).
    // No other unit, spell or turn-end can bypass it after the MP has been paid.
    if(game.pendingEnchantmentFollowup){
      const follow=game.pendingEnchantmentFollowup;
      if(['DECLARE_ATTACK','ATTACK_CORE','ATTACK_ENCHANTED_TERRAIN'].includes(action?.type)){
        const actorId=action.type==='DECLARE_ATTACK'?action.attackerId:action.unitId;
        const caster=game.units.find(u=>u.id===actorId&&u.alive);
        const skill=SkillDatabase.list(caster?engine.effect.skillIds(caster):[]).find(s=>s.id===action.skillId);
        if(actorId!==follow.unitId||skill?.weapon!==follow.weaponSlot)
          fail('ENCHANTMENT_FOLLOWUP_WEAPON_REQUIRED');
      }else if(action?.type!=='REACT_ATTACK'&&action?.type!=='END_ENCHANT_FOLLOWUP')
        fail('ENCHANTMENT_FOLLOWUP_REQUIRED');
    }
    if(action?.type==='CAST_PERCEPTION')return castCanonicalPerception(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_PICKPOCKET')return castCanonicalPickpocket(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_CHARGE')return castCanonicalCharge(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_TRANSPORT')return castCanonicalTransport(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_MAP_SKILL')return castCanonicalMapSkill(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_AREA_FIELD')return castCanonicalAreaField(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_BLOOD_BURST')return castCanonicalBloodBurst(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_BLOOD_SHADOW')return castCanonicalBloodShadow(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_ENCHANTMENT')return castCanonicalEnchantment(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='END_ENCHANT_FOLLOWUP')return completeCanonicalEnchantmentFollowup(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='ATTACK_ENCHANTED_TERRAIN'){
      if(game.phase!==TACTICAL_PHASE[seat]||
         !sameKeys(action,['type','unitId','skillId','x','y'])||
         ![action.unitId,action.skillId].every(x=>typeof x==='string'&&x.length>0)||
         !Number.isSafeInteger(action.x)||!Number.isSafeInteger(action.y))
        fail('INVALID_ENCHANTED_TERRAIN_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.waited)fail('UNIT_CANNOT_ATTACK_TERRAIN');
      const skill=canonicalDirectAttackSkillOptions(unit).find(s=>s.id===action.skillId);
      if(!skill)fail('FULL_SKILL_ORCHESTRATION_REQUIRED');
      if(!engine.effect.weaponEnchantment(unit,skill.weapon))fail('ENCHANTMENT_NOT_ACTIVE');
      const aim=TacticalEngine.tile(game.battlefield.map,action.x,action.y);
      if(!aim)fail('ILLEGAL_TERRAIN_TARGET');
      const {checkMatchEnd}=matchObjectiveAuthority(game,hooks);
      const ctrl=createOfficialEnchantmentController(game,engine,hooks,checkMatchEnd,unit);
      if(ctrl.executeMapSkill(unit,aim,{...skill,terrainTargeting:true})!==true)
        fail('OFFICIAL_TERRAIN_ATTACK_REJECTED');
      if(game.pendingEnchantmentFollowup?.unitId===unit.id)
        game.pendingEnchantmentFollowup=null;
      return {accepted:true,state:game,unitId:unit.id,skillId:skill.id,x:aim.x,y:aim.y};
    }
    if(action?.type==='DECLARE_ATTACK')return declareCanonicalAttack(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='PLAY_TARGET_CARD')return playCanonicalTargetedCard(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='PLAY_INSTANT_CARD')return playCanonicalInstantCard(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_ENVIRONMENT_CONTACT')return castCanonicalEnvironmentContact(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_SELF_UTILITY')return castCanonicalSelfUtility(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='CAST_EFFECT_SKILL')return castCanonicalDirectEffectSkill(
      game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd);
    if(action?.type==='REACT_ATTACK'||action?.type==='COOP_AUTO_REACT'){
      const pending=game.pendingAttack,coop=isCooperativeNeutralReaction(pending);
      const outcome=reactCanonicalAttack(game,action,seat,engine,hooks,matchObjectiveAuthority(game,hooks).checkMatchEnd,
        {automatic:action.type==='COOP_AUTO_REACT'});
      if(!coop)return outcome;
      const queue=(game.coopNeutralRemaining||[]).map(id=>game.units.find(u=>u.id===id)).filter(Boolean);
      delete game.coopNeutralRemaining;
      const actor=game.units.find(u=>u.id===pending.attackerId);
      if(actor)finishNeutralActor(actor,game.round,queue);
      if(!game.matchResult)continueCanonicalNeutralPhase(game,engine,hooks,queue);
      return outcome;
    }
    if(action?.type==='DEPLOY_CARD'){
      // Only official card/deployment engine may commit the character and crystal cost.
      const cooperativeCardState=game.stageState?.coopParty?.generatedCardSeats?.[game.stageState.coopParty.activeSeat];
      const result=deployCanonicalCard(game,action,seat,{cooperativeCardState});
      engine.unitRuntime.reconcileCompanions(game.units);
      // Single-player CardPhaseController.deployAt applies environmental entry
      // hazards immediately after deployment. Do not omit this on the server.
      const deployed=game.units.find(u=>u.id===result.unitId);
      if(!deployed)fail('CANONICAL_DEPLOYED_UNIT_MISSING');
      engine.unitRuntime.syncForestSouls(game.battlefield.map,game.units,game.round);
      if(UnitTraitEngine.hasResource(deployed)){
        UnitTraitEngine.initialize(deployed);deployed.resourceMechanicStates[UnitTraitEngine.resourceKey(deployed)].round=game.round;
        BattlefieldFieldEngine.spawnWells(game.battlefield.map,game.units,game.round,engine.random);
      }
      createCanonicalEnvironmentController(game,hooks).applyEnvironmentHazardToUnit(
        deployed,{reason:'部署進入環境',waterTrigger:'ENTER'});
      engine.effect.syncTerrainStealth(deployed,game.battlefield.map,game.units);
      createCanonicalAreaFields(game,engine,hooks).syncSmokeCover(deployed);
      if(!game.perceptionState?.session?.active)EncounterRewardEngine.resolveDominion(deployed,game.units,{
        playerCardState:()=>game.cards[0],enemyCardState:()=>game.cards[1],rng:engine.random,pushLog:(message,type)=>hooks.pushLog(message,type,{viewerTeam:deployed.team})});
      matchObjectiveAuthority(game,hooks).checkMatchEnd();
      return result;
    }
    if(action?.type==='END_CARD_PHASE'){
      if(game.phase!==CARD_PHASE[seat]||!sameKeys(action,['type']))fail('INVALID_END_CARD_PHASE');
      CardPhaseEngine.end(game.cards[seat]);
      game.phase=TACTICAL_PHASE[seat];
      if(seat===1){
        // Single-player enemy phase resets actions only *after* its card phase,
        // and re-locks everything deployed this same round.
        engine.unitRuntime.resetActions(game.units,UNIT_TEAM[seat]);
        engine.unitRuntime.resetActions(game.units,'N');
        engine.effect.syncConditionalPassives(game.units,game.environmentState,{rearmTeam:UNIT_TEAM[seat],map:game.battlefield.map});
        game.units.filter(u=>u.team===UNIT_TEAM[seat]&&u.deployedRound===game.round)
          .forEach(u=>{u.moved=true;u.acted=true;u.waited=true;});
      }
      return {accepted:true,state:game};
    }
    if(action?.type==='ENTER_EXPEDITION_PORTAL')return enterExpeditionPortal(game,action,seat,engine,hooks);
    if(action?.type==='OPEN_EXPEDITION_CHEST'){
      if(game.phase!==TACTICAL_PHASE[seat]||!game.stageState?.coopParty||
         !sameKeys(action,['type','unitId','chestId'])||typeof action.chestId!=='string')
        fail('INVALID_CHEST_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      const chests=game.stageState.expeditionChests||{};
      const chest=Object.hasOwn(chests,action.chestId)?chests[action.chestId]:null;
      const result=ItemRuntimeEngine.openFieldChest(unit,chest,game.battlefield.map);
      if(!result.ok)fail(result.reason);
      hooks.pushLog(`${unit.character.name} 開啟「${chest.name}」｜${globalThis.ItemDatabase.get(result.payload.itemId).name}（限本場）。`,'BATTLE');
      return {accepted:true,state:game};
    }
    if(['DROP_BATTLE_ITEM','PICKUP_BATTLE_ITEM','TRANSFER_BATTLE_ITEM'].includes(action?.type)){
      if(game.phase!==TACTICAL_PHASE[seat]||typeof action.unitId!=='string')
        fail('INVALID_ITEM_INTERACTION');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit)fail('INVALID_ITEM_ACTOR');
      let result;
      if(action.type==='DROP_BATTLE_ITEM'){
        if(!sameKeys(action,['type','unitId','payloadId'])||typeof action.payloadId!=='string')
          fail('INVALID_ITEM_INTERACTION');
        result=ItemRuntimeEngine.drop(unit,action.payloadId);
      }else if(action.type==='PICKUP_BATTLE_ITEM'){
        if(!sameKeys(action,['type','unitId','groundId'])||typeof action.groundId!=='string')
          fail('INVALID_ITEM_INTERACTION');
        result=ItemRuntimeEngine.pickup(unit,action.groundId);
      }else{
        if(!sameKeys(action,['type','unitId','payloadId','targetUnitId'])||
           typeof action.payloadId!=='string'||typeof action.targetUnitId!=='string')
          fail('INVALID_ITEM_INTERACTION');
        const target=game.units.find(u=>u.id===action.targetUnitId&&u.alive&&u.team===UNIT_TEAM[seat]);
        if(!target||target.id===unit.id)fail('INVALID_ITEM_RECIPIENT');
        result=ItemRuntimeEngine.transfer(unit,target,action.payloadId);
      }
      if(!result?.ok)fail(result?.reason||'ITEM_INTERACTION_DENIED');
      hooks.pushLog(`${unit.character.name} 道具操作｜${action.type}`,'BATTLE');
      return{accepted:true,state:game,unitId:unit.id,itemId:result.payload?.itemId};
    }
    if(action?.type==='USE_BATTLE_ITEM'){
      const base=['type','unitId','payloadId'];
      const hasChoice=!!game.stageState?.coopParty&&sameKeys(action,[...base,'effectId'])&&typeof action.effectId==='string';
      if(game.phase!==TACTICAL_PHASE[seat]||
         !(sameKeys(action,base)||hasChoice)||
         typeof action.unitId!=='string'||typeof action.payloadId!=='string')
        fail('INVALID_ITEM_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.waited)fail('UNIT_CANNOT_USE_ITEM');
      const available=ItemRuntimeEngine.list(unit).find(({payload})=>payload.id===action.payloadId);
      if(!available||!ItemRuntimeEngine.canUse(unit,action.payloadId,hasChoice?action.effectId:null))fail('ITEM_NOT_AVAILABLE');
      // Owned player stash is browser-private: this test backend cannot
      // consume its localStorage counter as if it were an authoritative DB.
      if(available.payload.owned===true)fail('PVP_OWNED_INVENTORY_NOT_CONNECTED');
      const result=ItemRuntimeEngine.use(unit,action.payloadId,hasChoice?action.effectId:null);
      if(!result.ok)fail('CANONICAL_ITEM_USE_REJECTED');
      if(result.consumeAction){unit.acted=true;unit.waited=true;unit.moved=true;}
      hooks.pushLog(`${unit.character.name} 使用「${result.item.name}」。`,'BATTLE');
      return {accepted:true,state:game,itemId:result.item.id,unitId:unit.id};
    }
    // Native UnitControlUI input, with no duplicate facing/flight formulas.
    // Official TacticalEngine and VerticalMobilityEngine are the only owners.
    if(['ROTATE_UNIT','ADJUST_FLIGHT_ALTITUDE','ADJUST_DIVE_MODE'].includes(action?.type)){
      if(game.phase!==TACTICAL_PHASE[seat]||
         !sameKeys(action,['type','unitId','steps'])||
         typeof action.unitId!=='string'||!Number.isInteger(action.steps)||
         ![-1,1].includes(action.steps))fail('INVALID_UNIT_CONTROL_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.waited)fail('UNIT_CONTROL_UNAVAILABLE');
      if(action.type==='ROTATE_UNIT'){
        const facing=TacticalEngine.rotateFacing(unit,action.steps);
        if(!facing)fail('INVALID_UNIT_FACING');
        return {accepted:true,state:game,facing};
      }
      const tile=TacticalEngine.tile(game.battlefield.map,unit.x,unit.y);
      if(!tile)fail('INVALID_UNIT_POSITION');
      if(action.type==='ADJUST_DIVE_MODE'){
        const vertical=VerticalMobilityEngine;
        const before=vertical.describe(unit,tile),waterDepth=vertical.waterDepth(tile);
        if(!vertical.capabilities(unit).canDive||waterDepth<=0)
          fail('DIVE_CONTROL_UNAVAILABLE');
        if(action.steps<0
          ?before.mode==='DIVING'||!vertical.canSwimAt(unit,tile)
          :before.mode!=='DIVING')fail('DIVE_MODE_UNAVAILABLE');
        const desired=action.steps<0?'DIVING':'SWIMMING';
        const changed=vertical.setMode(unit,tile,desired);
        if(!changed?.ok||changed.state?.mode!==desired)fail('DIVE_MODE_UNAVAILABLE');
        return {accepted:true,state:game,verticalMode:changed.state.mode,depth:changed.state.depth};
      }
      const before=VerticalMobilityEngine.describe(unit,tile);
      const next=VerticalMobilityEngine.adjustFlightAltitude(unit,tile,action.steps,{map:game.battlefield.map,units:game.units});
      if(!next?.ok||(next.state?.flightAltitude===before.flightAltitude&&next.state?.mode===before.mode))
        fail('FLIGHT_ALTITUDE_UNAVAILABLE');
      return {accepted:true,state:game,flightAltitude:next.state.flightAltitude};
    }
    if(action?.type==='BOARD_SHIELD_PASSENGER'||action?.type==='DISEMBARK_SHIELD_PASSENGER'){
      if(game.phase!==TACTICAL_PHASE[seat]||game.activeSeat!==seat)fail('NOT_TACTICAL_TURN');
      const boarding=action.type==='BOARD_SHIELD_PASSENGER';
      if(!sameKeys(action,boarding?['type','unitId','passengerId']:['type','unitId','x','y']))
        fail('INVALID_SHIELD_PASSENGER_COMMAND');
      const carrier=game.units.find(u=>u.alive&&u.id===action.unitId&&u.team===UNIT_TEAM[seat]);
      if(!carrier||carrier.acted||carrier.waited)fail('SHIELD_CARRIER_UNAVAILABLE');
      const passenger=boarding?game.units.find(u=>u.id===action.passengerId):null;
      const accepted=boarding
        ?ColinShieldMobilityEngine.board(game.battlefield.map,game.units,carrier,passenger)
        :ColinShieldMobilityEngine.dismount(game.battlefield.map,game.units,carrier,action.x,action.y);
      if(!accepted)fail('SHIELD_PASSENGER_NOT_LEGAL');
      ColinShieldMobilityEngine.syncPassenger(game.units,carrier);
      hooks.pushLog(`${carrier.character.name} 完成大盾搭乘操作。`,'SYSTEM');
      return {accepted:true,state:game};
    }
    if(action?.type==='MOVE_UNIT'){
      if(game.phase!==TACTICAL_PHASE[seat]||!sameKeys(action,['type','unitId','x','y'])||
         typeof action.unitId!=='string'||!Number.isSafeInteger(action.x)||!Number.isSafeInteger(action.y))
        fail('INVALID_MOVE_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.moved||unit.waited)fail('UNIT_CANNOT_MOVE');
      const path=TacticalEngine.pathTo(game.battlefield.map,game.units,unit,action.x,action.y);
      if(!path.length||path.at(-1)?.x!==action.x||path.at(-1)?.y!==action.y)
        fail('ILLEGAL_MOVE_PATH');
      const environment=createCanonicalEnvironmentController(game,hooks);
      const passenger=game.units.find(u=>u.id===unit.shieldPassengerId);
      const initial={unitId:unit.id,seat,x:unit.x,y:unit.y,z:unit.z,facing:unit.facing,
        ...(engine.effect.terrainStealthMoveSnapshot(unit)?{terrainStealth:engine.effect.terrainStealthMoveSnapshot(unit)}:{}),
        passengerId:passenger?.id||null,passengerMoved:!!passenger?.moved,
        passengerRideMoved:!!passenger?.shieldRideMoved};
      const encounters=game.stageState?.encounterState?.spawned;
      const encounterCount=encounters?.length;
      let movement={completed:true};
      const formationPath=game.stageState?.coopParty?[{x:initial.x,y:initial.y}]:null;
      let previousTile=TacticalEngine.tile(game.battlefield.map,unit.x,unit.y);
      BattlefieldFieldEngine.beginMove(unit);
      for(const step of path){
        if(ColinShieldMobilityEngine.hasShield(unit))
          unit.shieldMobilityMode=ColinShieldMobilityEngine.modeAt(unit,step,previousTile);
        unit._fieldEntryFrom={x:unit.x,y:unit.y};
        movement=environment.traverseUnitPath(unit,[step]);
        if(unit._fieldMoveInterrupted){
          movement={completed:false,reason:'SPACE_DISTORTION'};break;
        }
        if(!movement.completed)break;
        formationPath?.push({x:step.x,y:step.y});
        if(encounters?.length!==encounterCount){
          movement={completed:false,reason:'ENCOUNTER_DISCOVERED'};break;
        }
        previousTile=step;
      }
      const consumedWell=unit._fieldMoveInteracted===true;
      BattlefieldFieldEngine.endMove(unit);
      if(ColinShieldMobilityEngine.hasShield(unit)){
        let previous=TacticalEngine.tile(game.battlefield.map,initial.x,initial.y);
        let sliding=false;
        for(const step of path){
          if(ColinShieldMobilityEngine.isSnowDescent(unit,previous,step))sliding=true;
          previous=step;
        }
        unit.shieldMobilityMode=ColinShieldMobilityEngine.modeAt(unit,TacticalEngine.tile(game.battlefield.map,unit.x,unit.y));
        unit._shieldMoveKind=sliding?"SNOW_SLED":null;
      }
      ColinShieldMobilityEngine.syncPassenger(game.units,unit,{movement:true});
      // The same shared environment traversal publishes ordinary and shield
      // movement receipts at actual tile entry. Do not duplicate that route.
      delete unit._shieldMoveKind;
      createCanonicalAreaFields(game,engine,hooks).syncSmokeCover(unit);
      if(unit.alive && (unit.x!==initial.x||unit.y!==initial.y))engine.effect.interruptChannel(unit,'MOVE');
      unit.moved=true;
      // As in the local game, an interrupted/forced movement is committed.
      game.pendingMove=unit.alive&&movement?.completed===true&&!consumedWell?initial:null;
      if(!game.pendingMove)globalThis.BattleEnvironmentController.commitAlchemyHarvest(unit);
      // Co-op AI consumes the traversed voluntary prefix, not the planned
      // route or presentation events. Forced displacement never becomes a trail.
      if(formationPath?.length>1)movement={...movement,formationPath};
      return {accepted:true,state:game,movement};
    }
    if(action?.type==='END_TACTICAL_PHASE'){
      if(game.phase!==TACTICAL_PHASE[seat]||!sameKeys(action,['type']))fail('INVALID_END_TACTICAL');
      const party=game.stageState.coopParty;
      if(seat===0&&party&&pendingPhaseDecision(game))fail('COOP_DECISION_PENDING');
      const sulfurUnit=seat===0&&party?party.unitIds[party.activeSeat]:null;
      if(!party||seat!==0||sulfurUnit)EnvironmentEngine.applySulfurEndTurn({map:game.battlefield.map,
        state:game.environmentState,units:game.units,team:UNIT_TEAM[seat],unitId:sulfurUnit,effect:engine.effect,
        onExposure:unit=>hooks.pushLog(`${unit.character.name} 滯留硫霧，陷入中毒。`,'BATTLE',{units:[unit]})});
      if(seat===0&&party){
        const next=party.unitIds.findIndex((id,i)=>i>party.activeSeat&&game.units.some(u=>u.id===id&&u.alive));
        if(next!==-1){
          party.activeSeat=next;
          return {accepted:true,state:game};
        }
      }
      engine.effect.expireTeamEffects(game.units,UNIT_TEAM[seat]);
      if(seat===1){
        createCanonicalPerception(game,engine).end('E');
        return continueCanonicalNeutralPhase(game,engine,hooks);
      }
      // Original tactical-game.endPlayerTurn: real card consumption and
      // turn-end effects happen while the mirror is active; then restore
      // the real world BEFORE enemy field pulses and enemy hallucinations.
      CardPhaseEngine.resolveTurnEndEffects(game.cards[seat],{units:game.units,team:UNIT_TEAM[seat]});
      createCanonicalPerception(game,engine).end(UNIT_TEAM[seat]);
      createCanonicalAreaFields(game,engine,hooks).tickSanctuaries(UNIT_TEAM[1]);
      if(matchObjectiveAuthority(game,hooks).checkMatchEnd())return {accepted:true,state:game};
      createCanonicalPerception(game,engine).begin(UNIT_TEAM[1]);
      game.activeSeat=1;
      game.phase=CARD_PHASE[1];
      const stage=StageDatabase.get(game.stageId);
      CardPhaseEngine.beginRound(game.cards[1],{handSize:stage.enemyCardRules?.handSize||stage.cardRules?.handSize});
      return {accepted:true,state:game};
    }
    if(action?.type==='ATTACK_CORE'){
      if(game.stageState?.competitiveObjective===VOLCANIC_CONTEST)fail('INVALID_CORE_ATTACK_COMMAND');
      if(game.phase!==TACTICAL_PHASE[seat]||
         !sameKeys(action,['type','unitId','skillId','coreOwner'])||
         ![action.unitId,action.skillId,action.coreOwner].every(x=>typeof x==='string'))
        fail('INVALID_CORE_ATTACK_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.waited)fail('UNIT_CANNOT_ATTACK_CORE');
      const {getState,checkMatchEnd}=matchObjectiveAuthority(game,hooks);
      const coreHost=BattleCoreCaptureController.create({TEAM:{PLAYER:'P',ENEMY:'E'},
        state:getState,pushLog:hooks.pushLog,checkMatchEnd,
        commitPendingMove:()=>true});
      const otherOwner=OWNER[1-seat];
      if(action.coreOwner!==otherOwner)fail('CANNOT_ATTACK_FRIENDLY_CORE');
      const enemyCore=coreHost.coreForOwner(otherOwner);
      const target=coreHost.coreCombatTarget(enemyCore,UNIT_TEAM[seat]);
      if(!target)fail('CORE_DESTROYED');
      // UnitRuntimeEngine and TacticalEngine are canonical sources; complex
      // variant/enchantment follow-ups are not yet permitted here.
      const skill=canonicalCoreAttackSkills(unit,engine,{usableOnly:false}).find(x=>x.id===action.skillId);
      if(!isCanonicalCoreAttackSkill(unit,skill))fail('FULL_CORE_SKILL_ORCHESTRATION_REQUIRED');
      if(!engine.unitRuntime.canUseSkill(unit,skill))fail('ATTACK_RESOURCES_UNAVAILABLE');
      const plan=canonicalTargetPlan(game,unit,target,skill,engine,{extraTargets:[target]});
      if(!plan)fail('ILLEGAL_CORE_ATTACK_TARGET');
      const approach=commitCanonicalTargetApproach(game,unit,plan,skill,engine,hooks,checkMatchEnd);
      if(!approach.ready)return {accepted:true,state:game,movement:approach.movement,attackInterrupted:true};
      if(!TacticalEngine.canTarget(game.battlefield.map,unit,target,skill,game.environmentState)||
          !engine.unitRuntime.canUseSkill(unit,skill)){
        hooks.pushLog(`${unit.character.name} 移動後無法完成對 Core 的「${skill.name}」攻擊。`,'SYSTEM');
        return {accepted:true,state:game,movement:approach.movement,attackInterrupted:true};
      }
      const ctx={TEAM:{PLAYER:'P',ENEMY:'E'},
        actionState:()=>({map:game.battlefield.map,units:game.units,environmentState:game.environmentState}),
        canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),
        consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
        effectiveSkill:(u,s)=>engine.unitRuntime.applyResourceScaling(u,s),
        damageCore:coreHost.damageCore,
        clearEngagement:()=>{},setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},
        setMode:()=>{},render:()=>{},maybeAutoEndPlayerTurn:()=>false,
        pushLog:hooks.pushLog,
        ...canonicalEnchantmentImpactHooks(game,hooks)};
      const hpBefore=enemyCore.hp;
      const success=globalThis.TacticalActionController.create(ctx).resolveDirectTargetAttack(unit,target,skill);
      if(success!==true)fail('OFFICIAL_CORE_ATTACK_REJECTED');
      if(game.pendingEnchantmentFollowup?.unitId===unit.id)game.pendingEnchantmentFollowup=null;
      return {accepted:true,state:game,coreHpBefore:hpBefore,coreHpAfter:enemyCore.hp};
    }
    if(action?.type==='CAPTURE_POINT'){
      if(game.phase!==TACTICAL_PHASE[seat]||!sameKeys(action,['type','unitId'])||
        typeof action.unitId!=='string')fail('INVALID_CAPTURE_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted)fail('UNIT_CANNOT_CAPTURE');
      const {getState,checkMatchEnd}=matchObjectiveAuthority(game,hooks);
      const capture=BattleCoreCaptureController.create({TEAM:{PLAYER:'P',ENEMY:'E'},
        state:getState,pushLog:hooks.pushLog,checkMatchEnd,
        stageEvent:hooks.stageEvent,
        commitPendingMove:()=>{
          if(game.pendingMove!=null)fail('UNCOMMITTED_MOVE_NOT_SUPPORTED');
          return true;
        }});
      if(!capture.canUnitCapture(unit)||!capture.executeCapture(unit))fail('ILLEGAL_CAPTURE');
      return {accepted:true,state:game};
    }
    if(action?.type==='WAIT_UNIT'){
      if(game.phase!==TACTICAL_PHASE[seat]||!sameKeys(action,['type','unitId'])||
          typeof action.unitId!=='string')fail('INVALID_WAIT_COMMAND');
      const unit=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===UNIT_TEAM[seat]);
      if(!unit||unit.acted||unit.waited)fail('UNIT_CANNOT_WAIT');
      globalThis.EnvironmentObjectEngine?.supplyOnWait?.(game.battlefield.map,unit,{pushLog:hooks.pushLog});
      unit.moved=true;unit.acted=true;unit.waited=true;
      return {accepted:true,state:game};
    }
    // No fake attack/spell/capture/end-turn transitions before original flows.
    fail('FULL_TACTICAL_ACTION_NOT_CONNECTED');
  });
}
// The shared controller owns card availability. Seat identity only maps its
// world/hand into the original rule contract; never consult the opponent UI.
function cardWorldForSeat(game,seat){
  const stage=StageDatabase.get(game.stageId);
  return {stage:{...stage,cores:game.battlefield.cores,deploymentPoints:game.battlefield.deploymentPoints},
    map:game.battlefield.map,cores:game.battlefield.cores,units:game.units,round:game.round,
    cardState:game.cards[seat],enemyCardState:game.cards[1-seat],environmentState:game.environmentState,fieldState:game.fieldState,matchResult:game.matchResult};
}
function pendingPhaseDecision(game){return !!(game.pendingAttack||game.pendingCardReaction||game.pendingBloodMemoryChoice||game.pendingEnchantmentFollowup||game.pendingMove);}
// Automatic phase transitions use the exact same authoritative manual command
// path. Resolve one complete round at most per accepted command: a board with
// mutually blocked actors must yield to manual input, not spin in a Worker.
export function settleCanonicalPhases(game,{onTransition=()=>{},coopAutoSeat=null}={}){
  const startingRound=game.round;
  const transitions=[];
  for(let count=0;count<CARD_PHASE.length+TACTICAL_PHASE.length;count++){
    const seat=game.activeSeat;
    if(game.matchResult||![0,1].includes(seat)||pendingPhaseDecision(game))break;
    const cooperativeSeat=seat===0?game.stageState?.coopParty:null;
    const type=withCanonicalEngines(game,engine=>{
      if(game.phase===CARD_PHASE[seat]&&(game.stageState?.coopParty||globalThis.CardPhaseController.shouldAutoEnd(cardWorldForSeat(game,seat),{team:UNIT_TEAM[seat]})))return 'END_CARD_PHASE';
      if(game.phase===TACTICAL_PHASE[seat]&&cooperativeSeat&&coopAutoSeat!==null&&
          cooperativeSeat.activeSeat===coopAutoSeat&&game.round===startingRound){
        const id=cooperativeSeat.unitIds[coopAutoSeat];
        const actors=engine.unitRuntime.turnActors(game.units,'P')
          .filter(unit=>unit.id===id||unit.ownerUnitId===id||unit.summonerId===id);
        if(actors.some(unit=>unit.id===id)&&actors.every(unit=>unit.acted))
          return 'END_TACTICAL_PHASE';
      }
      if(game.phase===TACTICAL_PHASE[seat]&&!(seat===0&&game.stageState?.coopParty)&&(engine.unitRuntime.allFinished(game.units,UNIT_TEAM[seat])||
          (seat===1&&game.stageState?.coopParty&&!engine.unitRuntime.turnActors(game.units,UNIT_TEAM[seat]).length)))return 'END_TACTICAL_PHASE';
      return null;
    });
    if(!type)break;
    withCanonicalEngines(game,engine=>serverCallbacks(game,engine).pushLog(type==='END_CARD_PHASE'?`Round ${game.round}｜目前已無可使用卡牌，自動結束卡牌階段。`:cooperativeSeat?'本席已完成行動，自動交棒。':'我方所有存活角色皆已完成行動，自動結束回合。','SYSTEM',{viewerTeam:UNIT_TEAM[seat]}));
    const result=resolveCanonicalPlayerCommand(game,{type},seat);
    if(result?.accepted!==true)fail('CANONICAL_AUTO_PHASE_REJECTED');
    transitions.push({type,seat});onTransition();
  }
  return transitions;
}
export function tacticalDebugProjection(game,seat,{canControl=()=>true,reactionVisible=true,allowsCommand=()=>true,bloodActionsActive=true}={}){
  requireReady(game);if(seat!==0&&seat!==1)fail('BAD_SEAT');
  // A non-affected player must see the authoritative real world, never the
  // isolated perception battle or its fake units. This is a read-only view.
  game=canonicalWorldForViewer(game,seat);
  return withCanonicalEngines(game,engine=>{
    engine.unitRuntime.syncLiveRoster(game.units);
    const stage=StageDatabase.get(game.stageId);
    stage.cores=game.battlefield.cores;
    stage.deploymentPoints=game.battlefield.deploymentPoints;
    globalThis.AngelWingBarrierEngine?.reconcile?.(game.battlefield.map,game.units);
    const world={map:game.battlefield.map,units:game.units,
      cores:game.battlefield.cores,stage,environmentState:game.environmentState};
    const visible=game.units.filter(u=>u.team===UNIT_TEAM[seat]||
      TacticalEngine.teamCanIdentifyUnit(world,UNIT_TEAM[seat],u,game.environmentState));
    // A private command log is never the global authority event stream.
    // Only event-time authorized records can cross the authenticated seat boundary.
    // Legacy records are not retrospectively disclosed, even after a unit dies.
    const battleLog=(game.events||[]).filter(e=>e?.seat===seat&&e.visibilityAuthorized===true&&
      ['BATTLE','SYSTEM','DETAIL'].includes(e.type)&&typeof e.text==='string')
      .slice(-160).map(e=>({type:e.type,text:e.text}));
    // Authenticated MATCH_STATE contract marker: lets mobile clients detect
    // that a deployed Worker is older than the canonical tactical projection.
    const deployments=game.phase===CARD_PHASE[seat]&&game.activeSeat===seat?
      projectCardDeployment(game,seat,game.cards[seat].zones.hand):{tiles:[],byCard:{},normal:[]};
    return {tacticalProjectionContract:'CT2_NATIVE_TACTICAL_V4',
      phase:game.phase,activeSeat:game.activeSeat,round:game.round,battleLog,
      canSurrender:canSurrenderBattle(game),
      matchOutcome:game.matchResult?{
        result:game.matchResult==='DRAW'?'DRAW':((game.matchResult==='VICTORY')===(seat===0)?'VICTORY':'DEFEAT'),
        reason:game.matchEndReason||'CORE_DESTROYED'}:null,
       // Authenticated seat's official current deployable tiles.
       deployableTiles:deployments.normal,deployableTilesByCard:deployments.byCard,normalDeployableTiles:deployments.normal,
      // Only the owning seat receives its unit's battle skill options.
      // The resolved runtime character (loadout + effects) is the authority,
      // not the raw CharacterDatabase template.
      units:visible.map(unit=>({
        ...snapshotUnit(unit),
        // Only already-visible unit effects are exposed; hidden enemies and
        // their buffs never enter this seat-private tactical projection.
        positiveBuffs:engine.effect.positiveBuffChoices(unit),
        ...(unit.team===UNIT_TEAM[seat]&&canControl(unit)?{
          bloodShadowOptions:bloodActionsActive&&allowsCommand("CAST_BLOOD_SHADOW")
            ?canonicalBloodShadowTargets(game,unit,engine):[],
          bloodMemorySkillIds:unit._bloodAwakened?engine.effect.bloodMemorySkills(unit).map(skill=>skill.id):[],
          currentForm:engine.unitRuntime.currentForm(unit),
          areaFieldSkills:canonicalAreaFieldSkillOptions(unit,engine)
            .filter(skill=>engine.unitRuntime.canUseSkill(unit,skill))
            .map(skill=>({id:skill.id,name:skill.name})),
          transportOptions:allowsCommand("CAST_TRANSPORT")&&game.activeSeat===seat&&game.phase===TACTICAL_PHASE[seat]
            ?canonicalTransportOptions(game,unit,engine):[],
          chargeOptions:allowsCommand("CAST_CHARGE")?canonicalChargeOptions(unit,engine):[],
          pickpocketOptions:allowsCommand("CAST_PICKPOCKET")?canonicalPickpocketOptions(game,unit,engine):[],
          perceptionSkills:allowsCommand("CAST_PERCEPTION")?canonicalPerceptionOptions(unit,engine)
            .map(skill=>({id:skill.id,name:skill.name})):[],
          mapSkills:canonicalImmediateMapSkillOptions(unit,engine)
            .filter(skill=>engine.unitRuntime.canUseSkill(unit,skill)&&(!skill.tsunamiWave?.fullMap||TacticalEngine.tsunamiFormationPlan(world.map,game.units,unit,skill,game.environmentState,{canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s)})))
            .map(skill=>({...officialSkillView(unit,skill,engine),category:skill.category})),
          bloodBurstSkills:canonicalBloodBurstSkills(unit,engine,game.units,{map:world.map,environmentState:game.environmentState})
            .map(skill=>({id:skill.id,name:skill.name})),
           // Full official loadout catalog for the same native skill menu as
           // single-player. Capability-specific option lists below remain the
           // only authority for actionable commands and target legality.
           // Never silently make an owned skill disappear merely because
           // a conditional command has no targets this frame.
           aimOptions:(()=>{
             const aims=projectCanonicalAimOptions(game,seat,unit,engine,{
               coreAttackSkillIds:game.stageState?.competitiveObjective!==VOLCANIC_CONTEST&&allowsCommand("ATTACK_CORE")?canonicalCoreAttackSkills(unit,engine)
                 .map(skill=>skill.id):[]
             });
             return aims.map(aim=>{
               const skill=SkillDatabase.get(aim.skillId);
               if(!globalThis.AngelWingBarrierEngine?.isCanonicalSkill?.(skill))return aim;
               const tiles=globalThis.AngelWingBarrierEngine.legalTiles(
                 game.battlefield.map,game.units,unit,{cores:game.battlefield.cores})
                 .map(tile=>({x:tile.x,y:tile.y}));
               return{...aim,tiles,actionableTiles:tiles};
             });
           })(),
           skillCatalog:SkillDatabase.list(engine.effect.skillIds(unit)).map(skill=>{
             const resolved=engine.unitRuntime.skillForUnit(unit,skill)||skill;
             const changed=resolved.name!==skill.name||resolved.target!==skill.target||resolved.description!==skill.description||resolved._bloodMemory;
             return {...officialSkillView(unit,resolved,engine),category:resolved.category,
               usable:engine.unitRuntime.canUseSkill(unit,resolved)&&(!resolved.tsunamiWave?.fullMap||!!TacticalEngine.tsunamiFormationPlan(world.map,game.units,unit,resolved,game.environmentState,{canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s)})),
               ...(changed?{inspection:SkillDatabase.inspect(resolved,{resourceRules:unit.character.resourceRules,actor:unit})}:{})};
           }),
          // The same DeploymentEngine legality drives the offline and online
          // command menu. A capture option is absent until a real point is legal.
          shieldBoardOptions:allowsCommand("BOARD_SHIELD_PASSENGER")&&ColinShieldMobilityEngine.hasShield(unit)&&!unit.shieldPassengerId
            ?game.units.filter(passenger=>ColinShieldMobilityEngine.canBoard(world.map,game.units,unit,passenger))
              .map(passenger=>({passengerId:passenger.id,name:passenger.character.name})):[],
          shieldDismountOptions:allowsCommand("DISEMBARK_SHIELD_PASSENGER")&&ColinShieldMobilityEngine.hasShield(unit)&&unit.shieldPassengerId
            ?ColinShieldMobilityEngine.dismountOptions(world.map,game.units,unit):[],
          itemInteractionAvailable:ItemRuntimeEngine.interactionAvailable(unit),
          expeditionPortal:BattleSetupEngine.expeditionPortal(game.stageState,world.map,game.units,unit),
          chestChoices:allowsCommand("OPEN_EXPEDITION_CHEST")&&game.stageState?.coopParty&&
            ItemRuntimeEngine.interactionAvailable(unit)
            ?Object.values(game.stageState.expeditionChests||{})
              .filter(chest=>ItemRuntimeEngine.canOpenFieldChest(unit,chest,world.map)&&
                ItemRuntimeEngine.canAdd(unit,chest.itemId))
              .map(({id,name})=>({chestId:id,name})):[],
          groundItemChoices:(game.battleGroundItems||[])
            .filter(entry=>entry.x===unit.x&&entry.y===unit.y)
            .map(entry=>({groundId:entry.id,itemId:entry.itemId,
              name:globalThis.ItemDatabase.get(entry.itemId)?.name||entry.itemId,
              usable:ItemRuntimeEngine.canAdd(unit,entry.itemId)})),
          itemTransferTargets:allowsCommand("TRANSFER_BATTLE_ITEM")?game.units.filter(other=>other.id!==unit.id&&other.alive&&
            other.team===unit.team&&
            Math.abs(other.x-unit.x)+Math.abs(other.y-unit.y)<=1&&
            ItemRuntimeEngine.list(other).length<ItemRuntimeEngine.capacity(other))
            .map(other=>({unitId:other.id,name:other.character?.name||other.id})):[],
          itemChoices:ItemRuntimeEngine.list(unit).map(({payload,item})=>{
            const choices=game.stageState?.coopParty?ItemRuntimeEngine.useChoices?.(unit,payload.id):null;
            return {payloadId:payload.id,itemId:item.id,name:item.name,
              ...(Array.isArray(choices)?{choices:choices.map(c=>({...c,usable:payload.owned!==true&&c.usable===true}))}:{}),
              usable:payload.owned!==true&&(Array.isArray(choices)
                ?choices.some(c=>c.usable===true):ItemRuntimeEngine.canUse(unit,payload.id))};
          }),
          capturePoint:allowsCommand("CAPTURE_POINT")?(()=>{
            const point=DeploymentEngine.pointAt(stage,unit.x,unit.y);
            return point&&DeploymentEngine.canCapture({stage,units:game.units,unit,point})
              ?{id:point.id,name:point.name}:null;
          })():null,
          reachableTiles:game.activeSeat===seat&&game.phase===TACTICAL_PHASE[seat]&&
            !unit.acted&&!unit.moved&&!unit.waited
              ?(()=>{
                const legal=TacticalEngine.reachable(world.map,game.units,unit);
                const stride=TacticalEngine.strideLandings(world.map,game.units,unit,legal);
                return [...legal].map(([key,cost])=>{
                  const [x,y]=key.split(',').map(Number);return{x,y,cost,...(stride.has(key)?{stride:true}:{})};
                });
              })():[],
          flightControl:(()=>{
            const range=VerticalMobilityEngine.flightAltitudeRange(unit);
            const tile=TacticalEngine.tile(game.battlefield.map,unit.x,unit.y);
            if(!range||!tile)return null;
            const info=VerticalMobilityEngine.describe(unit,tile);
            return {...range,altitude:info.flightAltitude,mode:info.mode};
          })(),
          diveControl:(()=>{
            const tile=TacticalEngine.tile(game.battlefield.map,unit.x,unit.y);
            const vertical=VerticalMobilityEngine;
            if(!tile||!vertical.capabilities(unit).canDive||vertical.waterDepth(tile)<=0)return null;
            const info=vertical.describe(unit,tile);
            return {mode:info.mode,depth:info.depth,maxDepth:info.waterDepth,
              canDive:info.mode!=='DIVING'&&vertical.canSwimAt(unit,tile),
              canSurface:info.mode==='DIVING'};
          })(),
          // Exactly the same official skill metadata as the offline menu,
          // intersected with actual server-implemented command contracts.
          attackSkills:canonicalDirectAttackSkillOptions(unit)
            .map(skill=>({...officialSkillView(unit,skill,engine),weaponSlot:skill.weapon,
              usable:engine.unitRuntime.canUseSkill(unit,skill)})),
          coreAttackSkillIds:game.stageState?.competitiveObjective!==VOLCANIC_CONTEST&&allowsCommand("ATTACK_CORE")?canonicalCoreAttackSkills(unit,engine)
            .map(skill=>skill.id):[],
          selfUtilitySkills:canonicalSelfUtilityOptions(unit,engine,game.battlefield.map),
          environmentContactSkillIds:canonicalEnvironmentContactOptions(unit,engine)
            .map(skill=>skill.id),
          effectSkills:canonicalDirectEffectSkillOptions(unit,engine)
            .map(skill=>({...officialSkillView(unit,skill,engine),target:skill.target,
              usable:engine.unitRuntime.canUseSkill(unit,skill)})),
          enchantmentOptions:canonicalEnchantmentOptions(game,unit,engine,serverCallbacks(game,engine)),
          enchantedTerrainSkills:canonicalDirectAttackSkillOptions(unit)
            .filter(skill=>engine.effect.weaponEnchantment(unit,skill.weapon))
            .map(skill=>({id:skill.id,name:skill.name,weaponSlot:skill.weapon}))
        }:{})
      })),
      pendingMoveUnitId:game.pendingMove?.seat===seat?game.pendingMove.unitId:null,
      own:{crystals:game.cards[seat].crystals,hand:[...game.cards[seat].zones.hand],
        playableCardIds:!game.pendingCardReaction&&game.phase===CARD_PHASE[seat]&&game.activeSeat===seat
          ?[...new Set(game.cards[seat].zones.hand)].filter(id=>globalThis.CardPhaseController.canResolveInWorld(cardWorldForSeat(game,seat),CardDatabase.get(id),{team:UNIT_TEAM[seat]})):[]},
      opponent:{handCount:game.cards[1-seat].zones.hand.length},
      cardReaction:pendingCardReactionView(game,seat),
      reactionOptions:reactionVisible&&game.pendingAttack?.defendingSeat===seat
        ?pendingReactionOptions(game,seat,engine):null,
      bloodMemoryChoice:allowsCommand("CHOOSE_BLOOD_MEMORY")?bloodMemoryOptionsForSeat(game,seat):null,
      enchantmentFollowup:game.pendingEnchantmentFollowup?.unitId &&
        game.units.some(u=>u.id===game.pendingEnchantmentFollowup.unitId&&u.team===UNIT_TEAM[seat])
          ?{...game.pendingEnchantmentFollowup}:null,
      pendingAttack:game.pendingAttack?{attackerId:game.pendingAttack.attackerId,
        defenderId:game.pendingAttack.targetId,skillId:game.pendingAttack.skillId,
        defendingSeat:game.pendingAttack.defendingSeat}:null};
  });
}

/**
 * Private integration-test GameCore for the existing revisioned command host.
 * NOT referenced by production worker.mjs until full attack/turn/fog systems
 * are connected. It cannot be used as a playable release.
 */
export const experimentalTacticalCore=Object.freeze({
  activeSeat(game) {
    requireReady(game);
    if(game.phase==='BATTLEFIELD_READY')return 0;
    return game.activeSeat===0||game.activeSeat===1?game.activeSeat:null;
  },
  canActOutOfTurn(game,action,{seat}){
    return [0,1].includes(seat)&&((action?.type==='SURRENDER'&&canSurrenderBattle(game))||(action?.type==='REACT_CARD'&&game.pendingCardReaction?.defendingSeat===seat));
  },
  reduce(game,action,{seat,revision,coopAutoSeat=null}) {
    if(action?.type==='SURRENDER'){
      if(![0,1].includes(seat)||!sameKeys(action,['type'])||!canSurrenderBattle(game))
        fail('SURRENDER_NOT_ALLOWED');
      return withCanonicalEngines(game,engine=>{
        if(game.perceptionState?.session?.active)
          createCanonicalPerception(game,engine).end(game.perceptionState.session.team);
        matchObjectiveAuthority(game,serverCallbacks(game,engine)).objective
          .finishMatch(seat===0?'DEFEAT':'VICTORY','SURRENDER');
        game.lastPresentation={revision:Number.isSafeInteger(revision)?revision+1:null,events:[]};
        return {accepted:true,state:game};
      });
    }
    if(game.phase==='BATTLEFIELD_READY'){
      if(seat!==0||!sameKeys(action,['type'])||action.type!=='BEGIN_BATTLE')
        fail('BATTLE_NOT_STARTED');
    }
    // The same UnitAnimationEngine observes both snapshots and receives the
    // true on-hit callbacks from BattleResolution. Clear its process-wide
    // singleton inside this synchronous, isolated transaction; it never owns
    // persistent match state or any authority. Rollback discards the draft.
    const visuals=globalThis.UnitAnimationEngine;
    const toVisual=()=>game.units.map(u=>({id:u.id,team:u.team,x:u.x,y:u.y,z:u.z,
      renderZ:u.renderZ??u.z,hp:u.hp,alive:u.alive,facing:u.facing,
      visualId:u.character?.visualId,characterId:u.character?.id,
      effects:(u.effects||[]).map(effect=>({...effect})),
      waterInteractionState:u.waterInteraction?.state||null}));
    const initialVisibility=[0,1].map(viewer=>{
      const world=canonicalWorldForViewer(game,viewer),viewTeam=UNIT_TEAM[viewer];
      return world.units.filter(u=>u.alive&&
        (u.team===viewTeam||TacticalEngine.teamCanIdentifyUnit({map:world.battlefield.map,
          units:world.units,environmentState:world.environmentState},viewTeam,u,world.environmentState)))
        .map(u=>u.id);
    });
    visuals?.clear?.();
    visuals?.observe?.({units:toVisual()});
    let result;
    try{
      const roundBefore=game.round;
      result=game.phase==='BATTLEFIELD_READY'
        ?{accepted:true,state:beginCanonicalPlayerCardPhase(game)}
        :resolveCanonicalPlayerCommand(game,action,seat);
      visuals?.observe?.({units:toVisual()});
      if(result?.accepted===true){
        // Check even for an action whose original resolver has no terminal
        // hook, then again after end-of-turn events and automatic draws.
        withCanonicalEngines(game,engine=>matchObjectiveAuthority(game,serverCallbacks(game,engine)).checkMatchEnd());
        result.autoTransitions=settleCanonicalPhases(game,{coopAutoSeat:roundBefore===game.round?coopAutoSeat:null,onTransition:()=>visuals?.observe?.({units:toVisual()})});
        withCanonicalEngines(game,engine=>matchObjectiveAuthority(game,serverCallbacks(game,engine)).checkMatchEnd());
      }
      game.lastPresentation={revision:Number.isSafeInteger(revision)?revision+1:null,
        events:visuals?.drain?.()||[],visibleBefore:initialVisibility};
    }finally{visuals?.clear?.();}
    // Any canonical action (knockback, teleport, storm, card, movement) may
    // change a unit's location. Update smoke coverage once from the official
    // persisted fields, never from what the client says it sees.
    if(game.fieldState?.smokeFields?.length){
      withCanonicalEngines(game,engine=>{
        const fields=createCanonicalAreaFields(game,engine,serverCallbacks(game,engine));
        for(const unit of game.units)fields.syncSmokeCover(unit);
      });
    }
    return result;
  },
  project(game,seat){
    // Official battlefield projection already exists and never publishes private
    // hand zones; tactical view below adds only public units and private own hand.
    return tacticalDebugProjection(game,seat);
  }
});
