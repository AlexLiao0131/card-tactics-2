export const DeathLifecycleEngine=(()=>{
  // A card is owned by a seat, not a fictitious combat unit. Credit is
  // carried separately from the damage source and expires at the round boundary.
  function redDragonCredit(team,round,cause){
    if(!["P","E"].includes(team)||!Number.isSafeInteger(round)||!cause?.id)return null;
    return {bossCredit:{team,round},cause};
  }
  function creditedCause(cause,credit){
    return credit?.bossCredit?{...cause,bossCredit:credit.bossCredit}:cause;
  }
  function create(ctx){
    if(!ctx?.stageEvent||!ctx?.cardStateFor||!ctx?.pushLog)throw new Error("DeathLifecycleEngine requires stage/card/log callbacks.");
    const finalized=new Set(),mirrorFinalized=new WeakMap();
    function finalizationScope(){
      const mirror=ctx.deathScope?.();
      if(!mirror||typeof mirror!=="object")return finalized;
      if(!mirrorFinalized.has(mirror))mirrorFinalized.set(mirror,new Set());
      return mirrorFinalized.get(mirror);
    }

    function finalize(unit,source=null,cause=null){
      if(!unit||Number(unit.hp)>0)return false;
      unit.hp=0;
      unit.alive=false;
      globalThis.EffectEngine?.releasePursuitSource?.(ctx.units?.()||globalThis.UnitRuntimeEngine?.knownUnits?.()||[],unit.id);
      const scope=finalizationScope();
      if(scope.has(unit.id))return false;
      scope.add(unit.id);
      for(const ally of ctx.units?.()||[])for(const e of ally.effects||[])
        if(e.requiresOwner&&e.sourceUnitId===unit.id)globalThis.EffectEngine.removeEffectById(ally,e.id);
      if(unit.contractGrant){
        for(const team of ["P","E"]){
          const state=ctx.cardStateFor({team}),owners=state?.generatedCardOwners?.[unit.contractGrant];
          const index=owners?.indexOf(unit.id)??-1;
          if(index<0)continue;
          const hand=state.zones.hand,slot=hand.indexOf(unit.contractGrant);
          if(slot>=0)hand.splice(slot,1);
          owners.splice(index,1);
        }
      }
      const map=unit._runtimeMap,objects=globalThis.EnvironmentObjectEngine;
      if(map&&objects)for(const object of objects.carriedObjects(map,unit.id)){
        objects.releaseObject(map,object,unit.x,unit.y,{reason:"CARRIER_DEFEATED"});
      }
      // Serialized guard: worker contexts are recreated for each command.
      if(unit.summonerId&&!unit.summonerDeathReturned){
        unit.summonerDeathReturned=true;
        const owner=(ctx.units?.()||globalThis.UnitRuntimeEngine?.knownUnits?.()||[]).find(u=>u.id===unit.summonerId&&u.alive);
        const ratio=(globalThis.SkillDatabase?.passiveList?.(owner?.character?.passives||[])||[]).reduce((n,p)=>n+Number(p.summonDeathMana||0),0);
        if(owner&&ratio>0){const restored=globalThis.UnitRuntimeEngine?.restoreMana?.(owner,ratio)||0;
          globalThis.UnitAnimationEngine?.emitPresentation?.("SOUL_RETURN",{unitId:owner.id,x:owner.x,y:owner.y,targetX:unit.x,targetY:unit.y});
          ctx.pushLog(`${unit.character.name} 靈魂歸還 → ${owner.character.name}｜MP +${restored}。`,"BATTLE",{units:[unit,owner]});}
      }

      // A defeated unit is counted once across reaction chains, DOT and VFX.
      // The canonical runtime records Rage spending; neither a UI nor PvP may
      // invent a second kill credit or repay the same cast more than once.
      if(source?.alive&&source.team!==unit.team)
        globalThis.UnitRuntimeEngine?.onRageDefeat?.(source,cause);

      globalThis.UnitAnimationEngine?.emitDeath?.(unit,{
        sourceId:source?.id||null,
        causeType:cause?.type||cause?.id||null,
        causeName:cause?.name||null
      });

      // Immutable, authoritative kill credit. Environmental or neutral
      // deaths cannot award a team victory, even if it had highest threat.
      if(unit.boss&&!Object.hasOwn(unit.boss,"defeatedBy"))
        unit.boss.defeatedBy=!unit.hallucination&&!source?.hallucination&&source?.id&&
          ["P","E"].includes(source.team)&&source.id!==unit.id?source.team:
          (!unit.hallucination&&!source?.hallucination&&
            (unit.monsterId==="ancient_red_dragon"||unit.character?.id==="ancient_red_dragon")&&
            ["P","E"].includes(cause?.bossCredit?.team)&&cause.bossCredit.round===ctx.round?.()
            ?cause.bossCredit.team:null);

      ctx.stageEvent({type:"UNIT_DEFEATED",unitId:unit.id,characterId:unit.character.id,team:unit.team});

      const cards=ctx.cardStateFor(unit);
      if(unit.cardId&&cards){
        CardPhaseEngine.characterDefeated(cards,unit.cardId);
        ctx.pushLog(`${unit.character.name} 戰敗，角色卡進入墓地。`,"SYSTEM",{units:[unit]});
      }

      if(ctx.allowRewards?.()!==false&&globalThis.EncounterRewardEngine?.resolveDefeat){
        EncounterRewardEngine.resolveDefeat(unit,source,cause,{units:ctx.units?.()||[],pushLog:ctx.pushLog,...ctx.encounterRewardContext?.(unit,source,cause)});
      }

      if(ctx.allowRewards?.()!==false&&globalThis.RewardEngine?.resolveDefeat){
        const reward=RewardEngine.resolveDefeat(unit,source,cause);
        if(reward?.ok)ctx.pushLog(`擊破獎勵｜${unit.character.name}｜Gold +${reward.amount}｜目前 ${reward.total} G。`,"SYSTEM",{units:[unit]});
      }

      const companions=globalThis.UnitRuntimeEngine?.despawnCompanionsForOwner?.(unit)||[];
      for(const companion of companions){
        globalThis.EffectEngine?.releasePursuitSource?.(ctx.units?.()||globalThis.UnitRuntimeEngine?.knownUnits?.()||[],companion.id);
        ctx.pushLog(`${companion.character?.name||"伴隨單位"} 因 ${unit.character.name} 離場而撤出戰場。`,"SYSTEM",{units:[unit,companion]});
      }

      globalThis.EffectEngine?.syncRosterPassives?.(ctx.units?.()||[]);
      ctx.onDefeated?.(unit,source,cause);
      ctx.onFinalized?.(unit,source,cause);
      return true;
    }

    function reset(){finalized.clear()}
    return Object.freeze({finalize,reset});
  }
  return Object.freeze({create,redDragonCredit,creditedCause});
})();
globalThis.DeathLifecycleEngine=DeathLifecycleEngine;
