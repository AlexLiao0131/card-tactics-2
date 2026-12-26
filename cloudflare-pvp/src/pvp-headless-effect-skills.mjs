/**
 * Server-owned targetable effect-skill command.
 * This adapter has NO healing, buff, resource or status math. All such rules are
 * executed by the original TacticalActionController -> EffectEngine pipeline.
 * Deliberately excludes actions whose extra world/target/choice orchestration
 * has not yet been connected to the canonical headless battle coordinator.
 */
import {SkillDatabase} from '../../js/skill-database.js';
import {EffectEngine} from '../../js/effect-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import '../../js/tactical-action-controller.js';
import {PvpCommandError} from '../../shared/pvp-command-contract.mjs';
import {canonicalTargetPlan} from './pvp-headless-target-plan.mjs';
import {createCanonicalEnvironmentController} from './pvp-environment-controller.mjs';
import {commitCanonicalTargetApproach} from './pvp-headless-engagement.mjs';

const fail=code=>{throw new PvpCommandError(code)};
const TEAM=['P','E'];
const PHASE=['PLAYER_TACTICAL_PHASE','ENEMY_TACTICAL_PHASE'];
const exact=(obj,fields)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).sort().join('|')===fields.slice().sort().join('|');

/** A stance can travel through the existing effect pipeline only when its
 * physical collision and defense profiles are carried by its applied BUFF.
 * This is a structural contract, not an ID or character whitelist. */
function isCanonicalAppliedStance(skill){
  if(!skill?.stance)return false;
  const rule=skill.stance;
  if(typeof rule.type!=='string'||!rule.type||
     !Array.isArray(skill.effects)||skill.effects.length!==1)return false;
  const effect=skill.effects[0];
  return skill.target==='SELF'&&effect?.type==='BUFF'&&
    effect.id===rule.type&&Number.isInteger(effect.duration)&&effect.duration>0&&
    effect.collision?.solid===true&&Array.isArray(effect.defenseProfiles)&&
    effect.defenseProfiles.length>0&&
    Object.keys(rule).every(k=>['type','protectsBehind','blocksEnemyRoute','enhancedGuard'].includes(k))&&
    Object.values(rule).slice(1).every(value=>typeof value==='boolean');
}
export function isCanonicalDirectEffectSkill(skill){
  const stance=isCanonicalAppliedStance(skill);
  const moonPrayer=skill?.moonPrayer===true&&skill.target==='SELF'&&
    skill.range?.min===0&&skill.range?.max===0&&Array.isArray(skill.effects)&&skill.effects.length===0;
  if(skill?.moonPrayer&&!moonPrayer)return false;
  if(!skill||!['MAGIC','SPECIAL'].includes(skill.category)||
      !['SELF','ALLY','ENEMY'].includes(skill.target)||
      (skill.targetType&&skill.targetType!=='SINGLE')||
      !Array.isArray(skill.effects)||(!skill.effects.length&&!moonPrayer)||
      !skill.effects.every(e=>EffectEngine.isStandaloneDirectEffectType(e?.type))||
      Number(skill.power||0)!==0||skill.weapon||skill.attackType||
      skill.utilityAction||skill.channel||skill.sanctuary||skill.smokeField||
      skill.bloodBurst||skill.bloodShadow||skill.moveToTarget||skill.approach||
      (skill.stance&&!stance)||skill.areaDamage||skill.terrainTargeting||skill.highDimensional||
      skill.hydrologyFlood||skill.hydrologyTransfer||skill.waterContact||skill.relationEffects||
      skill.postEffects?.length||skill.afterUseEffects?.length||
      skill.statusEffects?.length||(skill.variants?.length&&skill.alchemyCast?.mode!=='BASIC')||
      (skill.affixes?.length&&!skill.targeting?.requiresObservationNetwork&&!stance))
    return false;
  return true;
}

/** Self-channel spells delegate both start and subsequent round ticks to the
 * official TacticalActionController / EffectEngine. No channel numbers live here.
 */
export function isCanonicalSelfChannelSkill(skill){
  return !!skill && ['MAGIC','SPECIAL'].includes(skill.category) &&
    skill.target==='SELF' && (!skill.targetType||skill.targetType==='SINGLE') &&
    !skill.effects && !skill.weapon && !skill.attackType &&
    Number(skill.power||0)===0 && EffectEngine.isSupportedChannelRule(skill.channel) &&
    !skill.utilityAction && !skill.sanctuary && !skill.smokeField &&
    !skill.bloodBurst && !skill.bloodShadow && !skill.moveToTarget &&
    !skill.approach && !skill.stance && !skill.areaDamage &&
    !skill.terrainTargeting && !skill.highDimensional &&
    !skill.hydrologyFlood&&!skill.hydrologyTransfer && !skill.waterContact && !skill.relationEffects &&
    !skill.postEffects?.length && !skill.afterUseEffects?.length &&
    !skill.statusEffects?.length && !skill.variants?.length;
}

/** Shared self-centered dance skills use the same TacticalActionController as
 * the browser. PvP owns no alternative aura radius, pursuit or killing rules.
 * The shape whitelist is structural, not a character-ID bypass. */
export function isCanonicalSelfDanceSkill(skill){
  if(!skill||skill.category!=='MAGIC'||skill.target!=='SELF'||
     (skill.targetType&&skill.targetType!=='SINGLE')||
     Number(skill.range?.min)!==0||Number(skill.range?.max)!==0||
     skill.channel||skill.effects||skill.relationEffects||skill.utilityAction||
     skill.sanctuary||skill.smokeField||skill.areaDamage||skill.bloodBurst||
     skill.bloodShadow||skill.approach||skill.moveToTarget||skill.terrainTargeting||
     skill.postEffects?.length||skill.afterUseEffects?.length||
     skill.statusEffects?.length||skill.variants?.length)return false;
  const aura=skill.danceAura,death=skill.deathDance;
  if(!!aura===!!death)return false;
  if(aura)return !skill.weapon&&!skill.attackType&&Number(skill.power||0)===0&&
    ['INSPIRE','PURIFY'].includes(aura.kind)&&aura.radiusResource==='reputation'&&
    ((aura.kind==='INSPIRE'&&aura.effect?.type==='BUFF'&&
      aura.effect?.classification==='POSITIVE')||
     (aura.kind==='PURIFY'&&aura.effect?.type==='DISPEL'));
  return !!skill.weapon&&Number(skill.power)>0&&death.radiusResource==='reputation'&&
    death.targetOrder==='LOWEST_CURRENT_HP'&&death.continueOn==='KILL'&&
    death.strike?.attackType==='SLASH'&&Number(death.strike?.power)>0;
}

export function isCanonicalSubmergeSkill(skill){
  return !!skill&&skill.category==='ATTACK'&&skill.target==='ENEMY'&&
    (!skill.targetType||skill.targetType==='SINGLE')&&skill.power===0&&
    skill.requirements?.diving===true&&skill.utilityAction?.type==='SUBMERGE_ENEMY'&&
    skill.utilityAction.consumeTurn===true&&
    !skill.effects&&!skill.relationEffects&&!skill.approach&&!skill.bloodShadow&&
    !skill.channel&&!skill.postEffects?.length&&!skill.afterUseEffects?.length;
}
export function isCanonicalAllySwapSkill(skill){
  return !!skill&&skill.category==='SPECIAL'&&skill.target==='ALLY'&&
    (!skill.targetType||skill.targetType==='SINGLE')&&
    Number(skill.power)===0&&skill.utilityAction?.type==='SWAP_ALLIES'&&
    skill.utilityAction.consumeTurn===true&&
    Number(skill.range?.min)===1&&Number(skill.range?.max)===1&&
    !skill.effects&&!skill.relationEffects&&!skill.weapon&&!skill.attackType&&
    !skill.channel&&!skill.approach&&!skill.stance&&!skill.bloodBurst&&
    !skill.bloodShadow&&!skill.postEffects?.length&&!skill.statusEffects?.length&&
    !skill.variants?.length;
}
/** Expand only recipes this actor knows using the same per-unit variant
 * filtering and merge that the single-player skills menu uses. */
export function canonicalAlchemyVariants(unit,engine,base){
  const live=engine.unitRuntime.skillForUnit(unit,base);
  if(!Array.isArray(base.variants))return [live];
  return (live?.variants||[]).map(v=>engine.unitRuntime.skillForUnit(
    unit,SkillDatabase.resolveVariant(live,v.id)));
}

export function canonicalDirectEffectSkillOptions(unit,engine){
  if(!unit?.alive)return[];
  const ids=engine.effect.skillIds?.(unit)||unit.character?.skills||[];
  return SkillDatabase.list(ids).flatMap(skill=>skill.alchemyCast?.mode==='BASIC'&&Array.isArray(skill.variants)
    ?canonicalAlchemyVariants(unit,engine,skill).filter(isCanonicalDirectEffectSkill):[skill]
  ).filter(skill=>isCanonicalDirectEffectSkill(skill)||isCanonicalSelfChannelSkill(skill)||isCanonicalSelfDanceSkill(skill)||isCanonicalSubmergeSkill(skill)||isCanonicalAllySwapSkill(skill));
}

export function castCanonicalDirectEffectSkill(game,action,seat,engine,hooks,checkMatchEnd){
  if(game.phase!==PHASE[seat]||game.activeSeat!==seat)fail('NOT_TACTICAL_TURN');
  const baseKeys=['type','unitId','targetId','skillId'];
  const variantKeys=[...baseKeys,'variantId'];
  if(!(exact(action,baseKeys)||exact(action,[...baseKeys,'buffId'])||
       (exact(action,variantKeys)&&typeof action.variantId==='string'&&action.variantId.length>0))||
      action.type!=='CAST_EFFECT_SKILL'||
      ![action.unitId,action.targetId,action.skillId].every(s=>typeof s==='string'&&s.length>0))
    fail('INVALID_EFFECT_SKILL_COMMAND');
  const caster=game.units.find(u=>u.id===action.unitId&&u.alive&&u.team===TEAM[seat]);
  const target=game.units.find(u=>u.id===action.targetId&&u.alive);
  if(!caster||caster.acted||caster.waited)fail('CASTER_NOT_AVAILABLE');
  if(!target)fail('EFFECT_TARGET_NOT_AVAILABLE');
  const skill=canonicalDirectEffectSkillOptions(caster,engine).find(s=>s.id===action.skillId&&s.variantId===action.variantId);
  if(!skill)fail('FULL_SKILL_ORCHESTRATION_REQUIRED');
  const selfDance=isCanonicalSelfDanceSkill(skill);
  // Reject foreign target IDs BEFORE automatic approach commits any movement.
  if(selfDance&&caster.id!==target.id)fail('SELF_DANCE_TARGET_REQUIRED');
  if(skill.moonPrayer&&caster.id!==target.id)fail('ILLEGAL_EFFECT_TARGET');
  if(skill.dispelChoice==='POSITIVE'){
    if(!exact(action,['type','unitId','targetId','skillId','buffId'])||
       typeof action.buffId!=='string'||!action.buffId||
       !engine.effect.positiveBuffChoices(target).some(buff=>buff.id===action.buffId))
      fail('INVALID_POSITIVE_BUFF_CHOICE');
  }else if(!exact(action,skill.variantId?variantKeys:baseKeys))fail('EXTRA_EFFECT_SKILL_FIELDS');
  // Target relationship, height, line of sight, range and special visibility
  // are evaluated by the same TacticalEngine as the browser game.
  if(!engine.unitRuntime.canUseSkill(caster,skill))fail('SKILL_RESOURCES_UNAVAILABLE');
  const plan=canonicalTargetPlan(game,caster,target,skill,engine);
  if(!plan)fail('ILLEGAL_EFFECT_TARGET');
  const approach=commitCanonicalTargetApproach(game,caster,plan,skill,engine,hooks,checkMatchEnd);
  if(!approach.ready)return {accepted:true,state:game,movement:approach.movement,castInterrupted:true};
  if(!TacticalEngine.canTarget(game.battlefield.map,caster,target,skill,game.environmentState)||
      !engine.unitRuntime.canUseSkill(caster,skill)){
    hooks.pushLog(`${caster.character.name} 移動後無法完成「${skill.name}」施放。`,'SYSTEM');
    return {accepted:true,state:game,movement:approach.movement,castInterrupted:true};
  }
  const hpBefore=target.hp,manaBefore=caster.mana;
  const environment=(isCanonicalSubmergeSkill(skill)||isCanonicalAllySwapSkill(skill)||selfDance)?
    createCanonicalEnvironmentController(game,hooks):null;
  const actionController=globalThis.TacticalActionController.create({
    TEAM:{PLAYER:'P',ENEMY:'E'},
    actionState:()=>({map:game.battlefield.map,units:game.units,
      environmentState:game.environmentState}),
    canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),
    consumeSkill:(u,s)=>engine.unitRuntime.consumeSkill(u,s),
    effectiveSkill:(u,s)=>engine.unitRuntime.applyResourceScaling(u,s),
    checkMatchEnd:checkMatchEnd||(()=>false),
    maybeAutoEndPlayerTurn:()=>false,
    applyForcedMovement:environment?.applyForcedMovement,
    traverseUnitPath:environment?.traverseUnitPath,
    enterTile:environment?.enterTile,
    handleDefeated:hooks.handleDefeated,
    logBattleAction:hooks.logBattleAction,
    logPostEffect:hooks.logPostEffect,
    clearEngagement:()=>{},setSelectedSkill:()=>{},
    setSelectedSkillVariant:()=>{},setMode:()=>{},render:()=>{},
    pushLog:hooks.pushLog
  });
  const rejection=actionController.alchemyEffectRejection(skill,target);
  if(rejection)fail(rejection);
  if((isCanonicalSubmergeSkill(skill)||isCanonicalAllySwapSkill(skill)
        ?actionController.executeUtilitySkill(caster,target,skill)
        :isCanonicalSelfChannelSkill(skill)
          ?(caster.id===target.id&&actionController.executeChannelSkill(caster,skill))
          :selfDance
          ?actionController.prepareAttack(caster,caster,skill)
          :actionController.executeEffectSkill(caster,target,skill,
              skill.dispelChoice==='POSITIVE'?{buffId:action.buffId}:{}))!==true)
    fail('OFFICIAL_EFFECT_SKILL_REJECTED');
  return {accepted:true,state:game,casterId:caster.id,targetId:target.id,
    skillId:skill.id,targetHpBefore:hpBefore,targetHpAfter:target.hp,
    casterManaBefore:manaBefore,casterManaAfter:caster.mana};
}
