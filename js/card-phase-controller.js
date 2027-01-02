import {AreaSpellMechanics} from "./area-spell-mechanics.js";
import {sanctuaryFootprint,magicBarrierFootprint,magicBarrierBlocks,activateMagicBarrier} from './battle-area-field-engine.js';
(()=>{
"use strict";
  const TARGETED_SPELL_EFFECTS=new Set(["AREA_FIRE","AREA_PUSH","AREA_HEAL","AREA_DAMAGE","AREA_RELATION","AREA_BUFF","DISPEL","HYDROLOGY_FLOOD","WHIRLPOOL","TRAP","FIELD_SPELL"]);
  // Public gameplay capability contract. The browser and authoritative server
  // read this one classification; adding another card with an existing effect
  // automatically uses its official execution path. Unsupported new effects
  // fail closed until their canonical reducer is implemented.
  function commandKind(card){
    if(!CardDatabase.isSpell(card))return null;
    if(card.effect?.type==="REVIVE"&&card.effect.zone==="GRAVEYARD")return "GRAVEYARD";
    if(["WEATHER","STEAL_HAND","TEAM_BUFF","RACE_NIGHT_BUFF"].includes(card.effect?.type))return "INSTANT";
    if(TARGETED_SPELL_EFFECTS.has(card.effect?.type))return "TARGETED";
    return null;
  }
  function cardWorld(s){return {...s,cores:s.cores||s.stage?.cores||[]};}
  function trapPlacementTile(s,tile){
    const effects=s?.environmentState?.effects;
    return !!tile&&effects instanceof Map&&!!globalThis.EnvironmentEngine?.createTrap&&
      globalThis.TERRAINS?.[tile.terrain]?.passable===true&&
      TacticalEngine.canOccupyTerrain({character:{traits:[]}},tile)&&
      !globalThis.HydrologyEngine?.isWater?.(tile)&&
      !TacticalEngine.occupantAt(s.units,tile.x,tile.y)&&
      !(s.cores||s.stage?.cores||[]).some(c=>c.alive!==false&&Number(c.hp??1)>0&&c.x===tile.x&&c.y===tile.y)&&
      !TacticalEngine.isBlockedByObject(s.map,tile.x,tile.y)&&
      !EnvironmentEngine.effectAt(s.environmentState,tile.x,tile.y).some(e=>e.type===EnvironmentEngine.EFFECT.TRAP);
  }
  function identifiedEnemy(s,tile,team){
    const u=TacticalEngine.occupantAt(s.units,tile.x,tile.y);
    return u?.alive&&u.team!==team&&TacticalEngine.teamCanIdentifyUnit(cardWorld(s),team,u,s.environmentState)&&TacticalEngine.teamCanSee(s.map,s.units,team,u,s.environmentState,cardWorld(s))?u:null;
  }
  // Static requirements are shared by deck planning and live casts.
  function matchesRoster(card,filter,def,c){
    if(!filter||!c)return false;
    const armor=filter.armor;
    return (!filter.characterId||c.id===filter.characterId)&&
      (!filter.race||c.race===filter.race)&&
      (!filter.sameFaction||(def?.faction??c.faction)===card.faction)&&
      (!filter.unitType||def?.unitType===filter.unitType)&&
      (!filter.excludeRole||c.archetype!==filter.excludeRole)&&
      (!filter.formation||TacticalEngine.formationRule({character:c})?.id===filter.formation)&&
      (!armor||c.armor?.type===armor||c.armorType===armor||c.armorTypes?.includes(armor)||
        globalThis.EquipmentDatabase?.get?.(c.armorId)?.type===armor);
  }
  function matchesFieldUnit(s,card,team,tile,filter,owner){
    const u=TacticalEngine.occupantAt(s.units,tile.x,tile.y);
    if(!u?.alive||!filter||(filter.excludeCenter&&u===owner))return null;
    const friendly=u.team===team;
    if(filter.side!=="ANY"&&filter.side!==(friendly?"ALLY":"ENEMY"))return null;
    if(!friendly&&identifiedEnemy(s,tile,team)!==u)return null;
    const c=u.character,status=card.effect.status;
    if(!c||!matchesRoster(card,filter,CardDatabase.get(u.cardId||c.id+"_card"),c))return null;
    if(filter.unmounted&&(u.transportHidden||u.carriedByUnitId||u.shieldRidingOn))return null;
    if(filter.terrain&&tile.terrain!==filter.terrain)return null;
    if(filter.livingForest&&!TacticalEngine.livingForest(s.map,tile))return null;
    if(filter.grounded&&(globalThis.VerticalMobilityEngine?.effectiveMode?.(u,tile)||u.verticalState?.mode||"GROUND")!=="GROUND")return null;
    if(filter.maxHpRatio!=null&&!(u.hp>0&&u.hp<=c.combat.hp*filter.maxHpRatio))return null;
    if(filter.airborne&&!globalThis.VerticalMobilityEngine?.isAirborne(u))return null;
    if(filter.controlSusceptible&&c.controlImmunity)return null;
    if(filter.braced&&!TacticalEngine.formationBraced(s.map,s.units,u))return null;
    if(filter.extendableBleed&&!EffectEngine.extendableBleed(u,s.round))return null;
    if(filter.skipExisting&&u.effects?.some(e=>e.id===status.id))return null;
    if(filter.skipFullShield&&u.effects?.some(e=>e.id===status.id&&e.shieldHp>=status.amount))return null;
    return u;
  }
  function planField(s,card,tile,team){
    const e=card.effect;
    if(e.operation==="MAGIC_BARRIER")return s.fieldState&&magicBarrierFootprint(s.map,tile,e.radius).some(t=>!magicBarrierBlocks(s.fieldState,s.round,t))?{center:tile}:null;
    if(e.operation==="WATER")return globalThis.HydrologyEngine?.planLocalWater(s.map,tile,e);
    if(e.operation==="PLACE_OBJECT"){
      const objects=globalThis.EnvironmentObjectEngine,world=cardWorld(s);
      if(!objects?.profile?.(e.objectType)?.facility||!objects.facilityTerrain(tile)||
        !trapPlacementTile(s,tile)||tile.captureZone||globalThis.EnvironmentEngine?.isBurning?.(s.environmentState,tile.x,tile.y)||objects.activeObjectsAt(s.map,tile.x,tile.y).length||
        (world.stage?.deploymentPoints||[]).some(p=>(p.captureTiles||[]).some(t=>t.x===tile.x&&t.y===tile.y)))return null;
      return {objectType:e.objectType};
    }
    const owner=e.center?matchesFieldUnit(s,card,team,tile,e.center):null;
    if(e.center&&!owner||e.hpCost&&!(owner?.hp>e.hpCost))return null;
    if(e.operation==="SMOKE")return owner&&sanctuaryFootprint(s.map,owner,e.radius).length?{owner}:null;
    if(e.operation==="DISPEL_SELECTED"){
      if(!owner||!EffectEngine.hasEffect(owner,e.requiredStatus))return null;
      const choices=EffectEngine.positiveBuffChoices(owner).filter(buff=>owner.effects.filter(x=>x.id===buff.id&&x.classification==="POSITIVE"&&!x.undispellable).length===1);
      return choices.length?{owner,choices}:null;
    }
    if(e.operation==="GRANT"){
      const hand=s.castHand??s.cardState;
      if(!owner||owner.contractGrant||!CardDatabase.get(e.grant)||hand?.contractHeroes?.includes(owner.character.id)||
        s.units.some(u=>u.team===team&&u.character?.id===owner.character.id&&u.contractGrant))return null;
      return {owner};
    }
    if(e.operation!=="STATUS"||!e.status||(!owner&&!e.targets))return null;
    if(!e.targets)return {owner,targets:[owner]};
    const targets=new Set();
    for(const t of TacticalEngine.aoeTiles(s.map,tile,e.radius)){
      if(TacticalEngine.passageContact?.(s.map,tile,t)===false)continue;
      const u=matchesFieldUnit(s,card,team,t,e.targets,owner);
      if(u)targets.add(u);
      if(targets.size>=e.limit)break;
    }
    return targets.size?{owner,targets:[...targets]}:null;
  }
  function castWater(world,card,tile,plan,ctx){
    const {map,environmentState:env}=world,source=card.id,clusterKeys=EnvironmentEngine.largeFireKeys(env);
    const intercept=(t,v,events)=>EnvironmentEngine.exchangeWaterFire(map,env,t,v,events,{source,clusterKeys});
    const events=HydrologyEngine.applyLocalWater(map,tile,card.effect,plan,{source,intercept});
    EnvironmentEngine.resolveStandingWaterFire(map,env,events,{source});
    for(const event of events)ctx.logEnvironmentEvent?.(event);
    ctx.resolveEnvironmentEvents?.(events,{reason:card.name});
  }
  function applyFieldSpell({world,card,team,tile,ctx,cardState=world.cardState,buffId=null}){
    const e=card.effect;
    if(e?.type!=="FIELD_SPELL"||!legalCenter(world,card,tile,team)||!CardPhaseEngine.canPlay(cardState,card))return false;
    const plan=planField({...world,castHand:cardState},card,tile,team);
    if(!plan||((e.operation==="SMOKE")&&typeof ctx.activateSmoke!=="function")||
       (e.operation==="DISPEL_SELECTED"&&!plan.choices.some(c=>c.id===buffId))||
       (e.operation!=="DISPEL_SELECTED"&&buffId!==null)||!CardPhaseEngine.commit(cardState,card))return false;
    if(e.operation==="MAGIC_BARRIER")return !!activateMagicBarrier(world.fieldState,world.map,world.round,team,tile,e);
    if(e.operation==="WATER"){
      castWater(world,card,tile,plan,ctx);
      return true;
    }
    if(e.operation==="PLACE_OBJECT"){
      return !!globalThis.EnvironmentObjectEngine.spawn(world.map,{type:plan.objectType,x:tile.x,y:tile.y,ownerTeam:team});
    }
    const {owner,targets}=plan;
    if(e.operation==="SMOKE"){
      return !!ctx.activateSmoke(owner,{name:card.name,radius:e.radius,smokeField:{duration:e.duration}});
    }
    if(e.operation==="DISPEL_SELECTED"){
      const result=EffectEngine.dispelPositive(null,owner,buffId,team);
      if(!result.applied)throw Error("FIELD_DISPEL_COMMIT_REJECTED");
      EffectEngine.removeEffectById(owner,e.requiredStatus);return true;
    }
    if(e.hpCost)owner.hp-=e.hpCost;
    if(e.operation==="GRANT"){
      (cardState.contractHeroes??=[]).push(owner.character.id);
      owner.contractGrant=e.grant;
      CardPhaseEngine.grantGeneratedCards(cardState,[e.grant],owner.id,{ownerLimited:true});
      return true;
    }
    const source=e.status.requiresOwner?owner:{team};
    const effect=e.status.type==="EXTEND_BLEED"?{...e.status,round:world.round}:e.status;
    for(const target of targets)EffectEngine.apply({source,target,effect});
    return true;
  }
  function fieldSpellChoices(world,card,team,tile){
    if(card?.effect?.operation!=="DISPEL_SELECTED"||!legalCenter(world,card,tile,team))return [];
    return planField(world,card,tile,team)?.choices||[];
  }
  function fieldSpellTiles(world,card,team,known){
    world={...world,castHand:world.enemyCardState};
    const e=card.effect;
    const candidates=new Set();
    const allies=world.units.filter(u=>u.alive&&u.team===team);
    if(e.operation==="MAGIC_BARRIER"){
      // Keep this costly reserve in hand unless a concentrated threat is known.
      if(!known.length)return [];
      const threats=allies.filter(u=>known.some(v=>Math.abs(u.x-v.x)+Math.abs(u.y-v.y)<=4));
      const tiles=new Set();
      for(const u of threats){
        for(const t of TacticalEngine.aoeTiles(world.map,u,e.radius))tiles.add(t);
        if(tiles.size>=64)break;
      }
      return [...tiles].filter(t=>canTargetTile(world,card,t,team)).map(tile=>{
        const footprint=magicBarrierFootprint(world.map,tile,e.radius);
        return {tile,score:threats.filter(u=>footprint.some(t=>TacticalEngine.occupiesCell(u,t.x,t.y))).length};
      }).filter(r=>r.score>=2).sort((a,b)=>b.score-a.score||a.tile.y-b.tile.y||a.tile.x-b.tile.x).map(r=>r.tile);
    }
    if(e.operation==="PLACE_OBJECT"){
      // Prefer a forward camp beside friendly bodies; barriers approach known
      // threats without blocking an occupied or non-castable cell.
      const anchors=e.objectType==="FIELD_CAMP"?allies:[...known,...allies];
      for(const u of anchors){
        for(const t of TacticalEngine.aoeTiles(world.map,u,1))if(t)candidates.add(t);
        if(candidates.size>=64)break;
      }
      return [...candidates].filter(t=>canTargetTile(world,card,t,team))
        .sort((a,b)=>{
          const score=t=>allies.reduce((v,u)=>v+(Math.abs(u.x-t.x)+Math.abs(u.y-t.y)===1?1:0),0)+
            known.reduce((v,u)=>v+1/(1+Math.abs(u.x-t.x)+Math.abs(u.y-t.y)),0);
          return score(b)-score(a)||a.y-b.y||a.x-b.x;
        });
    }
    const anchors=e.center?.side==="ALLY"?allies:known;
    for(const u of anchors){
      if(e.targets?.airborne&&!globalThis.VerticalMobilityEngine?.isAirborne(u))continue;
      if(e.operation==="WATER"){
        for(const t of TacticalEngine.aoeTiles(world.map,u,e.radius))candidates.add(t);
        if(candidates.size>=64)break;
      }else candidates.add(TacticalEngine.tile(world.map,u.x,u.y));
    }
    return [...candidates].filter(t=>canTargetTile(world,card,t,team));
  }
  // Preflight uses the identical footprint, unit contact and terrain planner
  // as resolution. Do not spend crystals for a card with no legal effect.
  function canAffectTile(s,card,tile,team){
    const e=card.effect;
    if(e.type==="FIELD_SPELL")return !!planField(s,card,tile,team);
    if(e.moltenDepth){
      const mass=globalThis.MassFlowEngine,protectedCells=AreaSpellMechanics.spellTerrainProtection(s);
      return !!mass&&AreaSpellMechanics.damageFootprint(s.map,tile,e).some(t=>
        mass.spellMoltenAllowed(s.map,t,protectedCells)||AreaSpellMechanics.canDirectDamage(TacticalEngine.occupantAt(s.units,t.x,t.y),e));
    }
    if(e.forces?.includes("AVALANCHE_TRIGGER"))return !!globalThis.ClimateEngine?.planAvalanche(s.map,tile.x,tile.y,{strength:1.6});
    if(e.type==="DISPEL"){
      const u=TacticalEngine.occupantAt(s.units,tile.x,tile.y);
      return !!(u?.alive&&u.team===team&&u.effects?.some(x=>x.classification==="NEGATIVE"));
    }
    if(!["AREA_HEAL","AREA_BUFF","AREA_RELATION"].includes(e.type))return true;
    const source={id:"CARD_SOURCE",team};
    const cells=TacticalEngine.aoeTiles(s.map,tile,Number(e.radius||0)).filter(t=>TacticalEngine.passageContact?.(s.map,tile,t)!==false);
    const wounded=u=>u.team===team&&u.hp<u.character.combat.hp;
    for(const t of cells){
      const u=TacticalEngine.occupantAt(s.units,t.x,t.y);
      if(!u?.alive)continue;
      if(e.type==="AREA_HEAL"&&wounded(u))return true;
      if(e.type==="AREA_BUFF"&&EffectEngine.targetMatches(source,u,e.targetFilter||{})&&(u.team===team||identifiedEnemy(s,t,team)===u))return true;
      if(e.type==="AREA_RELATION"&&(e.effects||[]).some(rule=>rule.relation===EffectEngine.relation(source,u)&&
        (rule.type==="HEAL"?wounded(u):u.team===team||TacticalEngine.teamCanIdentifyUnit(cardWorld(s),team,u,s.environmentState))))return true;
    }
    return false;
  }
  // A reaction is offered only for actual unprotected defending-team bodies in
  // the declared impact footprint. The candidate selection never exposes enemies.
  const reactionTrigger=card=>card?.effect?.type==="AREA_DAMAGE"&&Number(card.effect.damage)>0&&Number(card.effect.radius)>0?"AREA_DAMAGE":null;
  // One authoritative incoming footprint for threatened bodies and the
  // defender-only preview; current shielded cells never advertise as danger.
  function reactionImpactTiles(world,incoming,center){
    if(!reactionTrigger(incoming)||!world?.fieldState||!center)return [];
    const effect=incoming.effect,inner=AreaSpellMechanics.damageFootprint(world.map,center,effect);
    const r=Number(effect.radius),outer=Number(effect.shockwave?.outerRadius||0);
    const cells=outer>0?[...inner,...TacticalEngine.aoeTiles(world.map,center,r+outer)
      .filter(t=>Math.abs(t.x-center.x)+Math.abs(t.y-center.y)>r&&TacticalEngine.passageContact?.(world.map,center,t)!==false)]:inner;
    return cells.filter(t=>!magicBarrierBlocks(world.fieldState,world.round,t));
  }
  function reactionOptions(world,incoming,center,defenderCards,team){
    const trigger=reactionTrigger(incoming);
    if(!trigger||!world?.fieldState||!center)return [];
    const impact=reactionImpactTiles(world,incoming,center);
    const threatened=impact.filter(t=>world.units.some(u=>u.alive&&u.team===team&&TacticalEngine.occupiesCell(u,t.x,t.y)&&
      (!incoming.effect.groundOnly||!globalThis.VerticalMobilityEngine?.isAirborne?.(u))));
    if(!threatened.length)return [];
    const result=[];
    for(const id of new Set(defenderCards?.zones?.hand||[])){
      const card=CardDatabase.get(id);
      if(!CardPhaseEngine.canReact(defenderCards,card,trigger)||card.effect?.operation!=="MAGIC_BARRIER")continue;
      const candidates=new Set(threatened.flatMap(t=>TacticalEngine.aoeTiles(world.map,t,card.effect.radius)));
      const tiles=[...candidates].filter(t=>legalCenter(world,card,t,team)&&planField(world,card,t,team))
        .map(t=>{const footprint=new Set(magicBarrierFootprint(world.map,t,card.effect.radius));return {x:t.x,y:t.y,score:threatened.filter(p=>footprint.has(p)).length};})
        .filter(t=>t.score>0).sort((a,b)=>b.score-a.score||a.y-b.y||a.x-b.x);
      if(tiles.length)result.push({cardId:id,cost:card.cost,tiles:tiles.map(({x,y})=>({x,y}))});
    }
    return result;
  }
  function resolveCardReaction({world,incoming,center,defenderCards,team,cardId,x,y}){
    const allowed=reactionOptions(world,incoming,center,defenderCards,team);
    const option=allowed.find(o=>o.cardId===cardId&&o.tiles.some(t=>t.x===x&&t.y===y));
    if(!option)return false;
    const card=CardDatabase.get(cardId);
    if(!CardPhaseEngine.commitReaction(defenderCards,card,reactionTrigger(incoming)))return false;
    const field=activateMagicBarrier(world.fieldState,world.map,world.round,team,{x,y},card.effect);
    if(!field)throw Error("MAGIC_BARRIER_COMMIT_REJECTED");
    emitCardEffect(card,team,{x,y});
    return true;
  }
  function canTargetTile(s,card,tile,team){
    return commandKind(card)==="TARGETED"&&legalCenter(s,card,tile,team)&&canAffectTile(s,card,tile,team);
  }
  function legalCenter(s,card,tile,team){
    return !!tile&&!(tile.coveredPassage&&(card?.effect?.presentation?.type==="METEOR_STRIKE"||card?.effect?.protectedTerrain))&&
      !(card?.effect?.protectedTerrain&&tile.terrain==="WALL")&&
      (card?.effect?.type!=="TRAP"||trapPlacementTile(s,tile))&&TacticalEngine.teamCanCastSpell(s.map,s.units,team,tile,s.environmentState,cardWorld(s),card)&&
      (String(card.effect?.targetEnvironment||"").toUpperCase()!=="WATER"||!!globalThis.HydrologyEngine?.isWater?.(tile));
  }
  // Both the human card controller and autonomous opponents use the same
  // validated card payment/placement. Physical contact is owned exclusively
  // by EnvironmentEngine and BattleEnvironmentController.
  function emitCardEffect(card,team,tile,affected=null,forceCheckpoint=null){
    const receipt=globalThis.UnitAnimationEngine?.emitPresentation?.("CARD_EFFECT",{cardId:card.id,team,...(tile?{x:tile.x,y:tile.y}:{}),
      ...(card.effect?.moltenDepth&&affected?{cells:affected.map(({x,y})=>({x,y}))}:{})});
    globalThis.UnitAnimationEngine?.bindForcedImpact?.(forceCheckpoint,receipt);return receipt;
  }
  function applyTrapCard({world,card,cardState=world?.cardState,team,pushLog}){
    if(card?.effect?.type!=="TRAP"||!world||!CardPhaseEngine.canPlay(cardState,card))return false;
    const tile=world.trapTile;
    if(!canTargetTile(world,card,tile,team)||!CardPhaseEngine.commit(cardState,card))return false;
    EnvironmentEngine.createTrap(world.environmentState,tile.x,tile.y,{duration:Number(card.effect.durationTurns||4),damage:Number(card.effect.damage||25),sourceTeam:team,name:card.name});
    emitCardEffect(card,team,tile);
    pushLog?.(`施放「${card.name}」｜消耗 ${card.cost} 水晶｜設置於 (${tile.x},${tile.y})。`,"SYSTEM",{viewerTeam:team,cells:[tile]});
    return true;
  }
  function trapCandidateTiles(world,card,team,knownEnemies){
    const tiles=new Map();
    for(const enemy of knownEnemies||[])for(const tile of TacticalEngine.aoeTiles(world.map,enemy,1))
      if(canTargetTile(world,card,tile,team))tiles.set(`${tile.x},${tile.y}`,tile);
    return [...tiles.values()].sort((a,b)=>a.y-b.y||a.x-b.x);
  }
  function raceNightBuffTargets(s,card,team){
    const e=card.effect;
    if(e?.type!=="RACE_NIGHT_BUFF"||e.scope!=="ALL_FRIENDLY_ON_FIELD"||s.environmentState?.timeOfDay!==e.requiresTimeOfDay)return [];
    return (s.units||[]).filter(u=>u?.alive&&u.team===team&&u.character?.race===e.race&&!u.effects?.some(state=>state.id===e.statusId));
  }
  function applyRaceNightBuff({world,card,cardState=world.cardState,team}){
    const e=card.effect,targets=raceNightBuffTargets(world,card,team);
    if(!targets.length||!CardPhaseEngine.commit(cardState,card))return false;
    for(const target of targets)EffectEngine.apply({source:{team},target,effect:{type:"BUFF",id:e.statusId,name:card.name,classification:"POSITIVE",expiresAtTimeOfDay:e.expiresAtTimeOfDay,modifiers:e.modifiers}});
    return true;
  }
  function canResolveInWorld(s,card,{team="P"}={}){
    if(!s?.cardState||!CardPhaseEngine.canPlay(s.cardState,card))return false;
    const owner=team==="P"||team==="PLAYER"?"PLAYER":team==="E"||team==="ENEMY"?"ENEMY":null;
    if(!owner)return false;
    if(CardDatabase.isCharacter(card))return DeploymentEngine.hasLegalTile({stage:s.stage,map:s.map,units:s.units,owner,card,cores:s.cores||s.stage?.cores||[],environmentState:s.environmentState});
    if(commandKind(card)==="GRAVEYARD")return CardPhaseEngine.reviveChoices(s.cardState).length>0;
    if(card.effect?.type==="RACE_NIGHT_BUFF")return raceNightBuffTargets(s,card,team).length>0;
    if(card.effect?.type==="TEAM_BUFF")return (s.units||[]).some(u=>u?.alive&&u.team===team);
    if(commandKind(card)==="INSTANT")return card.effect?.type!=="STEAL_HAND"||(s.enemyCardState?.zones?.hand?.length||0)>0;
    return commandKind(card)==="TARGETED"&&(s.map?.tiles||[]).some(tile=>canTargetTile(s,card,tile,team));
  }
  function shouldAutoEnd(s,options){
    const c=s?.cardState;if(!c||s.matchResult||(c.mulliganAvailable&&!c.mulliganDone))return false;
    return !c.zones.hand.some(id=>canResolveInWorld(s,CardDatabase.get(id),options));
  }
 function applyTeamBuff({card,cardState,units,team,pushLog}){
    if(card?.effect?.type!=="TEAM_BUFF"||!(units||[]).some(u=>u?.alive&&u.team===team)||!CardPhaseEngine.commit(cardState,card))return false;
    const source={id:"CARD_SOURCE",team};
    for(const target of units||[])if(target.alive&&target.team===team)EffectEngine.apply({source,target,effect:{type:"BUFF",...card.effect.buff}});
    pushLog?.(`施放「${card.name}」｜全軍獲得 ${card.effect.buff.name}。`,"SYSTEM");return true;
 }
 function create(ctx){
  function cardFailure(card,reason,position=null){
    globalThis.CardTacticsDiagnostics?.gameAction?.("CARD_FAILURE",{
      cardId:card?.id,card:card?.name,reason,x:position?.x,y:position?.y
    });
    return false;
  }
  // Rejected commands must not mutate a server receipt or battle log. Browser
  // feedback is local; the remote authority reports its structured error.
  function localCardFeedback(message){
    if(ctx.deferPhaseCompletion!==true)ctx.pushLog?.(message,"SYSTEM",{viewerTeam:TEAM.PLAYER});
  }
  const {TEAM,PHASE}=ctx;const state=()=>ctx.state();
  let resolvingPresentation=false,presentationGeneration=0;
  function waterRecheckUnits(units,reason){(units||[]).filter(unit=>unit?.alive).forEach(unit=>ctx.applyEnvironmentHazardToUnit(unit,{reason,waterTrigger:"CHANGE",includeElectric:false,includeBoiling:false,includeFire:false}));}
  function weatherName(weather){return weather==="TYPHOON"?"颱風":weather==="SCORCHING_SUN"?"烈日":weather==="THUNDERSTORM"?"雷雨":weather==="HEAVY_RAIN"?"豪大雨":weather==="FOG"?"迷霧":weather==="SNOW"?"降雪":weather==="BLIZZARD"?"暴風雪":weather==="RAIN"?"雨":weather;}
  function climateSummary(environmentState){
    const c=EnvironmentEngine.climateSnapshot?.(environmentState);if(!c)return weatherName(environmentState?.weather||"CLEAR");if(c.legacyWeather==="TYPHOON")return"颱風";const parts=[];
    if(c.precipitation?.type==="RAIN")parts.push("雨");else if(c.precipitation?.type==="HEAVY_RAIN")parts.push("豪大雨");else if(c.precipitation?.type==="SNOW")parts.push(EnvironmentEngine.isBlizzard?.(environmentState)?"暴風雪":"降雪");
    if(Number(c.fog?.intensity||0)>0)parts.push("迷霧");if(Number(c.thunder?.intensity||0)>0)parts.push("雷暴");return parts.length?parts.join("＋"):"晴朗";
  }
  function canResolve(card){
    const s=state();
    return !resolvingPresentation&&s.phase===PHASE.CARD&&ctx.allowCard?.(card)!==false&&canResolveInWorld(s,card,{team:TEAM.PLAYER});
  }
  function hasPlayableCard(){return (state().cardState?.zones?.hand||[]).some(id=>canResolve(CardDatabase.get(id)));}
  function maybeAutoEnd(){
    const s=state();
    if(ctx.canEndPhase?.()===false||ctx.deferPhaseCompletion===true||resolvingPresentation||s.phase!==PHASE.CARD||ctx.getPendingCard()||s.matchResult)return false;
    if(!shouldAutoEnd(s,{team:TEAM.PLAYER}))return false;
    ctx.pushLog(`Round ${s.round}｜目前已無可使用卡牌，自動結束卡牌階段。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});
    return end({automatic:true});
  }
  function begin({initial=false}={}){
    resolvingPresentation=false;presentationGeneration++;
    const s=state(),cardState=s.cardState;
    const {skipped,drawn}=CardPhaseEngine.beginRound(cardState,{handSize:Number(s.stage.cardRules?.handSize||5)});
    if(skipped){ctx.setPendingCard(null);ctx.pushLog(`Round ${s.round}｜牌庫已抽完，跳過卡牌階段，直接進入戰棋階段。`,"SYSTEM");ctx.setPhase(PHASE.CARD);return end({automatic:true});}
    ctx.setPhase(PHASE.CARD);ctx.clearSelection();ctx.pushLog(`Round ${s.round}｜卡牌階段開始｜💎 ${cardState.crystals}。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});
    if(cardState.lastExpiredTurnCards?.length)ctx.pushLog(`TURN 卡到期｜${cardState.lastExpiredTurnCards.length} 張離開本回合卡區。`,"DETAIL");if(drawn.length)ctx.pushLog(`抽牌 ${drawn.length} 張。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});ctx.setPendingCard(null);
    if(!maybeAutoEnd()){ctx.render();ctx.emitState();}
  }
  function end({automatic=false}={}){const s=state();if(ctx.canEndPhase?.()===false||resolvingPresentation||s.phase!==PHASE.CARD)return false;ctx.setPendingCard(null);CardPhaseEngine.end(s.cardState);ctx.setPhase(PHASE.PLAYER);ctx.clearSelection();ctx.pushLog(`Round ${s.round}｜${automatic?"自動進入":"進入"}戰棋階段。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});if(ctx.maybeAutoEndPlayerTurn?.())return true;ctx.render();ctx.emitState();return true;}
  function select(cardId,graveyardCardId=null){
    const s=state();if(resolvingPresentation||s.phase!==PHASE.CARD)return cardFailure(CardDatabase.get(cardId),"NOT_CARD_PHASE");const card=CardDatabase.get(cardId);if(!canResolve(card))return cardFailure(card,"CARD_NOT_PLAYABLE_RESOURCE_OR_TARGET");
    if(CardDatabase.isCharacter(card)){ctx.setPendingCard(card);localCardFeedback(`選擇 ${card.name}，請在亮起的我方部署區手動選擇出生格。`);ctx.render();return true;}
    if(!CardDatabase.isSpell(card))return false;
    if(commandKind(card)==="GRAVEYARD"){
      if(graveyardCardId===null){ctx.setPendingCard(card);ctx.render();return true;}
      if(!CardPhaseEngine.playRevive(s.cardState,card,graveyardCardId)){localCardFeedback("墓地目標無效，未消耗水晶。");return cardFailure(card,"INVALID_GRAVEYARD_TARGET");}
      ctx.pushLog?.(`${card.name}｜${CardDatabase.get(graveyardCardId)?.name||graveyardCardId}返回手牌。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});
      emitCardEffect(card,TEAM.PLAYER);ctx.setPendingCard(null);ctx.checkMatchEnd();if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;
    }
    if(card.effect?.type==="RACE_NIGHT_BUFF"){
      if(!applyRaceNightBuff({world:s,card,team:TEAM.PLAYER}))return false;
      emitCardEffect(card,TEAM.PLAYER);ctx.setPendingCard(null);ctx.checkMatchEnd();if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;
    }
    if(card.effect?.type==="TEAM_BUFF"){
      if(!applyTeamBuff({card,cardState:s.cardState,units:s.units,team:TEAM.PLAYER,pushLog:ctx.pushLog}))return false;
      emitCardEffect(card,TEAM.PLAYER);ctx.setPendingCard(null);ctx.checkMatchEnd();if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;
    }
    if(card.effect?.type==="STEAL_HAND"){
      const opponent=s.enemyCardState?.zones?.hand;
      if(!Array.isArray(opponent)||opponent.length===0)return cardFailure(card,"ENEMY_HAND_EMPTY");
      if(!CardPhaseEngine.commit(s.cardState,card))return cardFailure(card,"CARD_NOT_PAYABLE");
      const random=typeof ctx.random==="function"?ctx.random():Math.random();
      const cardId=opponent.splice(Math.floor(random*opponent.length),1)[0];
      const owners=s.enemyCardState.generatedCardOwners?.[cardId];
      if(owners?.length){owners.shift();s.cardState.generatedCardOwners??={};(s.cardState.generatedCardOwners[cardId]??=[]).push(null);}
      s.cardState.zones.hand.push(cardId);
      emitCardEffect(card,TEAM.PLAYER);
      ctx.pushLog(`施放「${card.name}」｜消耗 ${card.cost} 水晶，取得敵方手牌「${CardDatabase.get(cardId)?.name||cardId}」｜僅本場戰鬥可用。`,"BATTLE",{viewerTeam:TEAM.PLAYER});
      ctx.setPendingCard(null);ctx.checkMatchEnd();
      if(!maybeAutoEnd()){ctx.render();ctx.emitState();}
      return true;
    }
    if(card.effect?.type==="WEATHER"){
      if(!CardPhaseEngine.commit(s.cardState,card))return false;const weather=card.effect.weather==="RAIN"?"HEAVY_RAIN":card.effect.weather,duration=Math.max(1,Number(card.effect.durationTurns||EnvironmentEngine.WEATHER_TURNS?.[weather]||1)),events=s.environmentState?EnvironmentEngine.setWeather(s.environmentState,weather,s.map,{duration,applyPulse:false,source:"CARD"}):[];ctx.pushLog(`施放卡牌魔法「${card.name}」｜消耗 ${card.cost} 水晶。`,"SYSTEM");emitCardEffect(card,TEAM.PLAYER);events.forEach(ctx.logEnvironmentEvent);ctx.resolveEnvironmentEvents?.(events,{reason:"氣候造成水位／地表狀態變化"});ctx.pushLog(`氣候調整：${weatherName(weather)}｜${duration} 回合｜目前 ${climateSummary(s.environmentState)}。`,"SYSTEM");ctx.setPendingCard(null);ctx.checkMatchEnd();if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;
    }
    if(commandKind(card)==="TARGETED"){ctx.setPendingCard(card);localCardFeedback(`選擇卡牌魔法「${card.name}」｜請點選戰場上的施放中心。`);ctx.render();return true;}
    return false;
  }
  function nextPresentationFrame(){
    return new Promise(resolve=>{
      if(globalThis.requestAnimationFrame)requestAnimationFrame(()=>setTimeout(resolve,0));
      else setTimeout(resolve,0);
    });
  }

  // A footprint contributes at most one unit contact per effect component.
  // The same cells still participate independently in terrain simulation.
  function unitContact(tile,seen){
    const unit=ctx.unitAt(tile.x,tile.y);
    if(!unit?.alive||seen.has(unit.id))return null;
    seen.add(unit.id);
    return unit;
  }
  // One official gameplay implementation for browser (paced by animation) and
  // authoritative server (one synchronous transaction). Animation has no right
  // to determine damage, force ordering, or the committed battlefield state.
  const defeatCreditFor=(card,s)=>globalThis.DeathLifecycleEngine?.redDragonCredit(TEAM.PLAYER,s.round,card);
  function resolveAreaDamageTile(card,effect,tile,s,environmentEvents,contacted){
    if(magicBarrierBlocks(s.fieldState,s.round,tile))return;
    const u=unitContact(tile,contacted);
    if(AreaSpellMechanics.canDirectDamage(u,effect)&&Number(effect.damage||0)>0)ctx.damageUnitFlat(u,effect.damage||0,card.name,defeatCreditFor(card,s),effect.damageType?{damageType:effect.damageType}:undefined);
    if(effect.moltenDepth)return;
    const events=AreaSpellMechanics.applyTerrainImpact({map:s.map,environmentState:s.environmentState,
      affected:[tile],forces:effect.forces||[],logEnvironmentEvent:ctx.logEnvironmentEvent});
    environmentEvents.push(...events);
  }
  function finishAreaDamage(card,center,effect,environmentEvents,s,affected){
    const defeatCredit=defeatCreditFor(card,s);
    if(effect.moltenDepth)environmentEvents.push(...AreaSpellMechanics.applyAreaMoltenImpact({world:s,affected,effect,source:card.id,logEnvironmentEvent:ctx.logEnvironmentEvent}));
    AreaSpellMechanics.resolveShockwave({center,innerRadius:Number(effect.radius||0),
      shockwave:effect.shockwave||null,aoeTiles:(p,r)=>ctx.aoeTiles(p,r).filter(t=>TacticalEngine.passageContact?.(s.map,center,t)!==false&&!magicBarrierBlocks(s.fieldState,s.round,t)),unitAt:ctx.unitAt,
      applyForcedMovement:ctx.applyForcedMovement,name:card.name,pushLog:ctx.pushLog,defeatCredit});
    ctx.resolveEnvironmentEvents?.(environmentEvents,{reason:`${card.name} 引發環境連鎖`,defeatCredit});
  }
  // Server-only synchronous path: same tile and shockwave reducers, no frames,
  // timers, or uncommitted async gameplay mutations in Durable Object storage.
  function resolveAreaDamageImmediate(card,center,effect,affected,s){
    const environmentEvents=[],contacted=new Set();
    for(const tile of affected)resolveAreaDamageTile(card,effect,tile,s,environmentEvents,contacted);
    finishAreaDamage(card,center,effect,environmentEvents,s,affected);
    return true;
  }
  async function resolveAreaDamage(card,center,effect,affected,s,generation){
    const environmentEvents=[],contacted=new Set();
    let sliceStarted=performance.now();
    for(const tile of affected){
      if(state().map!==s.map||generation!==presentationGeneration)return false;
      resolveAreaDamageTile(card,effect,tile,s,environmentEvents,contacted);
      // Original browser yield budget remains unchanged. Only visual pacing
      // differs; the gameplay reducer above is shared with the server.
      if(performance.now()-sliceStarted>=8){await nextPresentationFrame();sliceStarted=performance.now();}
    }
    if(state().map!==s.map||generation!==presentationGeneration)return false;
    finishAreaDamage(card,center,effect,environmentEvents,s,affected);
    return true;
  }

  function finishResolvedCard(){
    ctx.setPendingCard(null);ctx.checkMatchEnd();if(!maybeAutoEnd()){ctx.render();ctx.emitState();}
  }

  function resolveAt(card,center,{buffId=null}={}){
    const s=state();if(resolvingPresentation||!card||s.phase!==PHASE.CARD||ctx.getPendingCard()!==card)return false;const effect=card.effect||{},centerTile=TacticalEngine.tile(s.map,center.x,center.y);
    // Authority belongs at commit, never the highlight or terrain intel mode.
    // Resolve positional cards from a real allied source with LOS + cast distance.
    if(!centerTile||!TacticalEngine.teamCanCastSpell(s.map,s.units,TEAM.PLAYER,centerTile,s.environmentState,cardWorld(s),card)){
      cardFailure(card,"OUT_OF_RANGE_OR_VISION",center);
      localCardFeedback(`${card.name} 無法施放：需要己方據點／角色的有效視線，且不得超出施法距離。`);return false;
    }
    if(!canTargetTile(s,card,centerTile,TEAM.PLAYER)){
      localCardFeedback(`${card.name}：此處沒有符合條件的施放目標，未消耗水晶。`);
      return cardFailure(card,"NO_LEGAL_CARD_EFFECT",center);
    }
    if(effect.type==="FIELD_SPELL"){
      if(!applyFieldSpell({world:s,ctx,card,team:TEAM.PLAYER,tile:centerTile,buffId}))return false;
      emitCardEffect(card,TEAM.PLAYER,centerTile);
      ctx.pushLog(`施放卡牌魔法「${card.name}」｜消耗 ${card.cost} 水晶。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});
      finishResolvedCard();return true;
    }
    if(effect.type==="TRAP"){
      if(!applyTrapCard({world:{...s,trapTile:centerTile},card,team:TEAM.PLAYER,pushLog:ctx.pushLog})){
        cardFailure(card,"TRAP_TILE_INVALID",center);
        localCardFeedback("捕熊陷阱需要合法、未佔用且沒有陷阱的空地。");return false;
      }
      finishResolvedCard();return true;
    }
    if(String(effect.targetEnvironment||"").toUpperCase()==="WATER"&&!globalThis.HydrologyEngine?.isWater?.(centerTile)){cardFailure(card,"REQUIRES_WATER_TILE",center);localCardFeedback(`${card.name} 只能施放在實際水域。`);return false;}
    if(!CardPhaseEngine.canPlay(s.cardState,card))return false;
    if(ctx.autoReactToCard===true){
      const options=reactionOptions(s,card,centerTile,s.enemyCardState,TEAM.ENEMY),choice=options[0],tile=choice?.tiles[0];
      if(tile)resolveCardReaction({world:s,incoming:card,center:centerTile,defenderCards:s.enemyCardState,team:TEAM.ENEMY,cardId:choice.cardId,x:tile.x,y:tile.y});
    }
    // The same shield-filtered footprint owns direct damage, terrain batch and VFX receipt.
    const affected=AreaSpellMechanics.damageFootprint(s.map,center,effect,ctx.aoeTiles).filter(t=>effect.type!=="AREA_DAMAGE"||!magicBarrierBlocks(s.fieldState,s.round,t));
    if(!CardPhaseEngine.commit(s.cardState,card))return false;ctx.pushLog(`施放卡牌魔法「${card.name}」｜中心 (${center.x},${center.y})｜消耗 ${card.cost} 水晶。`,"SYSTEM");
    const defeatCredit=defeatCreditFor(card,s),presentation=effect.presentation||null;
    const forceCheckpoint=globalThis.UnitAnimationEngine?.forceImpactCheckpoint?.();
    if(effect.type==="AREA_DAMAGE"){
      if(ctx.resolveAreaDamageSynchronously===true){
        const completed=resolveAreaDamageImmediate(card,center,effect,affected,s);
        if(completed){emitCardEffect(card,TEAM.PLAYER,centerTile,affected,forceCheckpoint);finishResolvedCard();}
        return completed;
      }
      const generation=++presentationGeneration;
      resolvingPresentation=true;ctx.setPendingCard(null);
      const meteor=String(presentation?.type||"").toUpperCase()==="METEOR_STRIKE";
      const fallDuration=meteor?Math.max(200,Number(presentation.fallDuration||650)):0,impactDuration=Math.max(250,Number(presentation?.impactDuration||700));
      const startedAt=globalThis.performance?.now?.()??Date.now();
      if(!meteor)emitCardEffect(card,TEAM.PLAYER,centerTile,affected);
      if(meteor)globalThis.UnitAnimationEngine?.emitPresentation?.("METEOR_STRIKE",{x:Number(center.x),y:Number(center.y),innerRadius:Math.max(0,Number(effect.radius||0)),shockwaveRadius:Math.max(0,Number(effect.radius||0))+Math.max(0,Number(effect.shockwave?.outerRadius||0)),fallDuration,impactDuration,startedAt});
      ctx.render();ctx.emitState();
      const mapRef=s.map,elapsed=Math.max(0,(globalThis.performance?.now?.()??Date.now())-startedAt),remaining=Math.max(0,fallDuration-elapsed);
      setTimeout(async()=>{
        try{
          // Give the impact deadline's frame a chance to paint before resolving
          // hydrology and terrain forces. Renderer never decides game results.
          if(meteor)await nextPresentationFrame();
          if(state().map===mapRef&&generation===presentationGeneration)await resolveAreaDamage(card,center,effect,affected,s,generation);
        }finally{
          if(generation===presentationGeneration){
            resolvingPresentation=false;
            if(state().map===mapRef)finishResolvedCard();
          }
        }
      },remaining);
      return true;
    }
    if(effect.type==="AREA_FIRE"){
      const environmentEvents=[];affected.forEach(tile=>{const events=EnvironmentEngine.apply({map:s.map,state:s.environmentState,x:tile.x,y:tile.y,forces:effect.forces||["FIRE"]})||[];environmentEvents.push(...events);events.forEach(ctx.logEnvironmentEvent);});ctx.resolveEnvironmentEvents?.(environmentEvents,{reason:`${card.name} 引發環境連鎖`,defeatCredit});for(const u of AreaSpellMechanics.distinctLivingOccupants(affected,ctx.unitAt))ctx.applyEnvironmentHazardToUnit(u,{reason:"遭野火波及",defeatCredit,waterTrigger:"CHECK",includeElectric:false,includeBoiling:false,includeFire:true});
    }else if(effect.type==="AREA_PUSH"){
      AreaSpellMechanics.resolveAreaPush({map:s.map,environmentState:s.environmentState,
        center,affected,effect,name:card.name,unitAt:ctx.unitAt,
        applyForcedMovement:ctx.applyForcedMovement,logEnvironmentEvent:ctx.logEnvironmentEvent,
        resolveEnvironmentEvents:ctx.resolveEnvironmentEvents,pushLog:ctx.pushLog,defeatCredit});
    }else if(effect.type==="AREA_HEAL"){
      for(const u of AreaSpellMechanics.distinctLivingOccupants(affected,ctx.unitAt)){
        if(u.team!==TEAM.PLAYER)continue;
        const before=u.hp;u.hp=Math.min(u.character.combat.hp,u.hp+Number(effect.heal||0));
        ctx.pushLog(`${card.name} → ${u.character.name}｜回復 ${u.hp-before} HP｜HP ${u.hp}。`,"BATTLE");
      }

    }else if(effect.type==="AREA_RELATION"){
      const source={id:"CARD_SOURCE",team:TEAM.PLAYER};
      for(const u of AreaSpellMechanics.distinctLivingOccupants(affected,ctx.unitAt))for(const e of effect.effects||[]){
        if(e.relation!==EffectEngine.relation(source,u))continue;
        const r=EffectEngine.apply({source,target:u,effect:e});
        if(e.type==="HEAL")ctx.pushLog(`${card.name} → ${u.character.name}｜回復 ${r.amount||0} HP｜HP ${u.hp}。`,"BATTLE");
        else if(e.type==="MAGIC_DAMAGE"){
          ctx.pushLog(`${card.name} → ${u.character.name}｜${r.amount||0} 神聖傷害｜HP ${u.hp}。`,"BATTLE");
          if(!u.alive)ctx.handleDefeated(u,null,globalThis.DeathLifecycleEngine?.creditedCause(card,defeatCredit)??card);
        }
      }
    }else if(effect.type==="AREA_BUFF"){
      const source={id:"CARD_SOURCE",team:TEAM.PLAYER};
      for(const u of AreaSpellMechanics.distinctLivingOccupants(affected,ctx.unitAt)){
        if(!EffectEngine.targetMatches(source,u,effect.targetFilter||{}))continue;
        EffectEngine.apply({source,target:u,effect:{type:"BUFF",duration:effect.duration,...(effect.buff||{})}});
        ctx.pushLog(`${card.name} → ${u.character.name}｜獲得陣地強化。`,"BATTLE");
      }
    }else if(effect.type==="DISPEL"){
      const u=ctx.unitAt(center.x,center.y);if(u?.alive&&u.team===TEAM.PLAYER){const r=EffectEngine.apply({source:{id:"CARD_SOURCE",team:TEAM.PLAYER},target:u,effect:{type:"DISPEL",classification:effect.classification||"NEGATIVE"}});ctx.pushLog(`${card.name} → ${u.character.name}｜移除 ${r.removed||0} 個負面效果。`,"BATTLE");}
    }else if(effect.type==="HYDROLOGY_FLOOD"){
      if(!globalThis.HydrologyEngine?.floodArea)ctx.pushLog(`${card.name} 失敗：HydrologyEngine.floodArea 尚未載入。`,"SYSTEM");else{const clusterKeys=EnvironmentEngine.largeFireKeys(s.environmentState);
        const events=HydrologyEngine.floodArea(s.map,affected,{surfaceRise:Number(effect.surfaceRise||1),source:card.id,
          intercept:(tile,volume,events)=>EnvironmentEngine.exchangeWaterFire(s.map,s.environmentState,tile,volume,events,{source:card.id,clusterKeys})});
        EnvironmentEngine.resolveStandingWaterFire(s.map,s.environmentState,events,{source:card.id});
        const resolved=events.find(event=>event.type==="FLOOD_AREA_RESOLVED"),wetCount=resolved?.tiles?.filter(tile=>Number(tile.waterDepth||0)>0).length||0;ctx.pushLog(`${card.name}｜注入 Water Volume ${Number(resolved?.injectedVolume||0).toFixed(2)}｜目標水面 H${resolved?.targetSurface??"?"}｜${wetCount} 格形成／加深水域。`,"SYSTEM");events.forEach(ctx.logEnvironmentEvent);ctx.resolveEnvironmentEvents?.(events,{reason:`${card.name} 造成水位重新分配`,defeatCredit});}
    }else if(effect.type==="WHIRLPOOL"){
      const events=EnvironmentEngine.createWhirlpool?.(s.environmentState,s.map,center.x,center.y,{duration:Number(effect.durationTurns||2),radius:Number(effect.radius||2),strength:Number(effect.strength||2.4),pullDistance:Number(effect.pullDistance||1),submergeTurns:Number(effect.submergeTurns||1),damage:Number(effect.damage||0)})||[];events.forEach(ctx.logEnvironmentEvent);ctx.resolveEnvironmentEvents?.(events,{reason:`${card.name} 水流牽引`});
    }
    emitCardEffect(card,TEAM.PLAYER,centerTile,null,forceCheckpoint);
    finishResolvedCard();return true;
  }
  function deployAt(tile){
    const s=state(),card=ctx.getPendingCard();if(resolvingPresentation||!card||s.phase!==PHASE.CARD)return false;
    if(!DeploymentEngine.canDeploy({stage:s.stage,map:s.map,units:s.units,owner:"PLAYER",card,cores:s.cores||s.stage?.cores||[],environmentState:s.environmentState,x:tile.x,y:tile.y}))return cardFailure(card,"DEPLOY_TILE_INVALID",tile);
    const unit=UnitRuntimeEngine.createFromCard({id:ctx.nextUnitId(),team:TEAM.PLAYER,card,x:tile.x,y:tile.y,map:s.map});if(!unit)return false;
    DeploymentEngine.applyCardDeploymentMobility(unit,s.map,card);
    unit.cardId=card.id;unit.deployedRound=s.round;unit.moved=true;unit.acted=true;unit.waited=true;
    if(!CardPhaseEngine.commit(s.cardState,card,unit))return false;
    const itemIds=globalThis.ItemInventoryEngine?.claimBattleLoadout?.(card.id)||[];
    globalThis.ItemRuntimeEngine?.initializeUnitInventory?.(unit,itemIds,{owned:true,source:"PREPARATION"});
    s.units.push(unit);ctx.onUnitCreated?.(unit);UnitRuntimeEngine.reconcileCompanions(s.units);
    ctx.pushLog(`${card.name} 部署至 (${tile.x},${tile.y})｜本回合待命｜消耗 ${card.cost} 水晶${itemIds.length?`｜攜帶道具 ${itemIds.length} 件`:""}。`,"SYSTEM",{units:[unit]});
    ctx.applyEnvironmentHazardToUnit(unit,{reason:"部署進入環境",waterTrigger:"ENTER"});globalThis.EncounterRewardEngine?.resolveDominion?.(unit,s.units,{playerCardState:()=>s.cardState,pushLog:ctx.pushLog});ctx.setPendingCard(null);ctx.checkMatchEnd();if(ctx.afterDeployment?.(unit))return true;if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;
  }
  function cancel(){if(resolvingPresentation||!ctx.getPendingCard())return false;ctx.setPendingCard(null);if(!maybeAutoEnd()){ctx.render();ctx.emitState();}return true;}
  return{begin,end,select,resolveAt,deployAt,cancel,canResolve,hasPlayableCard,maybeAutoEnd};
}
globalThis.CardPhaseController=Object.freeze({create,matchesRoster,applyFieldSpell,fieldSpellTiles,fieldSpellChoices,applyTeamBuff,applyRaceNightBuff,raceNightBuffTargets,applyTrapCard,trapCandidateTiles,commandKind,canResolveInWorld,canTargetTile,shouldAutoEnd,reactionOptions,resolveCardReaction,reactionTrigger,reactionImpactTiles});
})();
