/**
 * Pure presentation of the server's ORIGINAL TacticalActionController aiming.
 * Does not issue or authorize any command, move units, charge resources or
 * reveal a target whose identity the official perception engine conceals.
 */
import {TacticalEngine} from '../../js/tactical-engine.js';
import {officialEngagementForecast} from '../../js/battle-engagement-forecast.js';
import {BattleCoreCaptureController} from '../../js/battle-core-capture-controller.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {StageDatabase} from '../../js/stage-database.js';
import {sanctuaryFootprint} from '../../js/battle-area-field-engine.js';
import {canonicalAreaFieldSkillOptions} from './pvp-field-controller.mjs';
import {canonicalDirectAttackSkillOptions,isScenarioAutonomousTarget} from './pvp-headless-engagement.mjs';
import {canonicalTargetPlan} from './pvp-headless-target-plan.mjs';
import {canonicalDirectEffectSkillOptions} from './pvp-headless-effect-skills.mjs';
import {canonicalImmediateMapSkillOptions} from './pvp-headless-map-skills.mjs';
import {canonicalEnvironmentContactOptions} from './pvp-headless-environment-contact.mjs';
import '../../js/tactical-action-controller.js';

const TEAM=['P','E'];
const coordinates=tiles=>(tiles||[]).map(tile=>({x:tile.x,y:tile.y}));
export function projectCanonicalAimOptions(game,seat,unit,engine,{coreAttackSkillIds=[]}={}){
  if(!game?.battlefield?.map||!unit?.alive||unit.acted||unit.waited||
      unit.team!==TEAM[seat]||game.phase!==['PLAYER_TACTICAL_PHASE','ENEMY_TACTICAL_PHASE'][seat]||
      game.activeSeat!==seat)return[];
  const map=game.battlefield.map,units=game.units,environmentState=game.environmentState;
  const unitAt=(x,y)=>units.find(other=>other.alive&&other.occupiesTile!==false&&other.x===x&&other.y===y)||null;
  const coreAt=(x,y)=>game.battlefield.cores.find(core=>core.hp>0&&core.x===x&&core.y===y)||null;
  const stage=StageDatabase.get(game.stageId);
  if(stage){stage.cores=game.battlefield.cores;stage.deploymentPoints=game.battlefield.deploymentPoints;}
  const world={map,units,environmentState,cores:game.battlefield.cores,stage};
  const visible=units.filter(other=>other.alive&&
    (other.team===unit.team||TacticalEngine.teamCanIdentifyUnit(world,unit.team,other,environmentState)));
  // Only already-authorized contacts can appear in the aiming mask.
  const opticalCandidates=TacticalEngine.aimOpticallyHiddenIds(map,unit,visible,[],environmentState);
  // Use official CoreCombatTarget rather than a browser-owned fake unit.
  // The read-only methods never invoke the log/victory callbacks.
  const coreHost=BattleCoreCaptureController.create({TEAM:{PLAYER:'P',ENEMY:'E'},
    state:()=>({cores:game.battlefield.cores}),pushLog:()=>{},checkMatchEnd:()=>false});
  const enemyCore=coreHost.coreForOwner(seat===0?'ENEMY':'PLAYER');
  const coreTarget=coreHost.coreCombatTarget(enemyCore,unit.team);
  const coreSkills=new Set(coreAttackSkillIds);
  const controller=globalThis.TacticalActionController.create({
    TEAM:{PLAYER:unit.team,ENEMY:TEAM[1-seat]},
    actionState:()=>({map,units,environmentState}),
    combatTargets:()=>units.filter(other=>other.alive),
    targetType:skill=>engine.unitRuntime.targetType(skill),
    canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),
    unitAt,coreAt,sanctuaryTiles:(center,radius)=>sanctuaryFootprint(map,center,radius),
    canTraverseMoveLine:(u,tile)=>TacticalEngine.canTraverseMoveLine(map,u,tile),
    lineTiles:(u,tile)=>TacticalEngine.lineTiles(map,u,tile)
  });
  const options=[];
  const push=(type,skill,tiles,{targetUnits=false,tileAction=false,planned=false,includeCore=false,forecast=false}={})=>{
    if(!skill||!engine.unitRuntime.canUseSkill(unit,skill))return;
    const ranged=coordinates(tiles),inside=new Set(ranged.map(t=>`${t.x},${t.y}`));
    const records=[];
    for(const other of targetUnits?visible:[]){
      const bossContact=type==='DECLARE_ATTACK'&&isScenarioAutonomousTarget(game,other);
      const contacts=(bossContact?TacticalEngine.occupiedCells(other):[other]).filter(tile=>inside.has(`${tile.x},${tile.y}`));
      if(!contacts.length)continue;
      const plan=planned?canonicalTargetPlan(game,unit,other,skill,engine,{planner:controller}):null;
      if(planned?!plan:!TacticalEngine.canTarget(map,unit,other,skill,environmentState))continue;
      records.push({other,plan,contacts});
    }
    const legalUnits=records.map(record=>record.other);
    const legal=tileAction?ranged:coordinates(records.flatMap(record=>record.contacts));
    if(includeCore&&coreTarget&&inside.has(`${coreTarget.x},${coreTarget.y}`)&&
        canonicalTargetPlan(game,unit,coreTarget,skill,engine,{extraTargets:[coreTarget]}))
      legal.push({x:coreTarget.x,y:coreTarget.y});
    const aim={type,skillId:skill.id,...(skill.variantId?{variantId:skill.variantId}:{}),tiles:ranged,actionableTiles:legal};
    if(targetUnits&&opticalCandidates.length){
      const legalIds=new Set(legalUnits.map(other=>other.id));
      aim.opticallyHiddenUnitIds=opticalCandidates.filter(id=>!legalIds.has(id));
    }
    if(forecast){
      // Export only values rendered by the active-attack card. Defense methods
      // are the defending seat's choices and are not needed by this presenter.
      aim.attackForecasts=Object.fromEntries(records.filter(({other})=>other.team===TEAM[1-seat]||isScenarioAutonomousTarget(game,other))
        .flatMap(({other,plan})=>{
          const attacker=plan?.path?.length?{...unit,x:plan.x,y:plan.y,moved:true}:unit;
          const row=officialEngagementForecast({map,attacker,defender:other,skill,units:visible,
            environmentState,unitRuntime:engine.unitRuntime,resolution:engine.battleResolution});
          if(!row)return [];
          const {hit,crit,hp,maxHp,hpAfterNormal,normalDamage,criticalDamage,formationCount,note}=row;
          return [[other.id,{hit,crit,hp,maxHp,hpAfterNormal,normalDamage,criticalDamage,
            formationCount,formationRear:row.formationRear.map(()=>true),note}]];
        }));
    }
    options.push(aim);return aim;
  };
  // Same candidate origins as solo; the Worker performs the actual planned
  // movement before creating any defender reaction. A future origin is never
  // blindly considered legal unless the original planner can reach it.
  const currentOrigin={...unit,moved:true};
  for(const skill of canonicalDirectAttackSkillOptions(unit))
    push('DECLARE_ATTACK',skill,controller.targetRangeTiles(unit,skill),
      {targetUnits:true,planned:true,includeCore:coreSkills.has(skill.id),forecast:true});
  for(const skill of canonicalDirectEffectSkillOptions(unit,engine)){
    if(skill.target==='SELF'){if(TacticalEngine.isFixedAreaSkill(skill)){const p=controller.previewSkillArea(unit,skill);const aim=push('CAST_EFFECT_SKILL',skill,p?.tiles||[]);if(aim)aim.fixedArea=coordinates(p?.tiles);}continue;}
    const aim=push('CAST_EFFECT_SKILL',skill,controller.targetRangeTiles(unit,skill),
      {targetUnits:true,planned:true});
    if(!aim)continue;
    if(skill.alchemyCast?.mode==='BASIC'){
      const legalTargets=new Set(visible.filter(other=>!controller.alchemyEffectRejection(skill,other))
        .map(other=>`${other.x},${other.y}`));
      aim.actionableTiles=aim.actionableTiles.filter(t=>legalTargets.has(`${t.x},${t.y}`));
    }
    // The same counterspell can target a visible enemy Buff or an existing
    // Holy Wing Wall without manufacturing a parallel damage rule.
    if(skill.dispelChoice==='POSITIVE'){
      aim.actionableTiles=aim.actionableTiles.filter(tile=>{
        const target=visible.find(other=>other.x===tile.x&&other.y===tile.y);
        return target&&engine.effect.positiveBuffChoices(target).length>0;
      });
    }
    if(skill.dispelConstruct){
      const walls=coordinates(controller.mapTargetTiles(unit,skill));
      const key=t=>`${t.x},${t.y}`;
      aim.tiles=[...new Map([...aim.tiles,...walls].map(t=>[key(t),t])).values()];
      aim.actionableTiles=[...new Map([...aim.actionableTiles,...walls].map(t=>[key(t),t])).values()];
    }
  }
  // A terrain recipe may only use visible occupancy for its mask; otherwise a
  // blocked hole in the preview reveals an unidentified enemy. Commit still
  // validates the true map and actual occupants before consuming the rune.
  const visibleTerrainController=unit.character?.alchemyHarvest===true?
    globalThis.TacticalActionController.create({
      actionState:()=>({map,units:visible,environmentState}),
      unitAt:(x,y)=>visible.find(other=>other.occupiesTile!==false&&other.x===x&&other.y===y)||null,
    }):null;
  for(const skill of canonicalImmediateMapSkillOptions(unit,engine)){
    const planner=skill.alchemyCast?.mode==='TERRAIN'&&visibleTerrainController||controller;
    const aim=push('CAST_MAP_SKILL',skill,planner.mapTargetTiles(unit,skill),{tileAction:true});
    if(aim&&TacticalEngine.isAreaAimSkill(skill)){
      aim.areaFootprints=Object.fromEntries(aim.actionableTiles.map(t=>[`${t.x},${t.y}`,coordinates(controller.aimedAreaTiles(unit,skill,t,{legalTiles:aim.actionableTiles}))]));
    }else if(aim&&TacticalEngine.isFixedAreaSkill(skill))aim.fixedArea=coordinates(controller.previewSkillArea(unit,skill)?.tiles);
  }
  for(const skill of canonicalAreaFieldSkillOptions(unit,engine)){
    const cells=controller.previewSkillArea(unit,skill)?.tiles||[];
    const aim=push('CAST_AREA_FIELD',skill,cells);if(aim)aim.fixedArea=coordinates(cells);
  }
  for(const skill of canonicalEnvironmentContactOptions(unit,engine))
    push('CAST_ENVIRONMENT_CONTACT',skill,controller.environmentTargetTiles(unit,skill),{tileAction:true});
  for(const skill of canonicalDirectAttackSkillOptions(unit)){
    if(!engine.effect.weaponEnchantment(unit,skill.weapon))continue;
    push('ATTACK_ENCHANTED_TERRAIN',skill,
      controller.enchantedTerrainTargetTiles(unit,skill),{tileAction:true});
  }
  return options;
}
