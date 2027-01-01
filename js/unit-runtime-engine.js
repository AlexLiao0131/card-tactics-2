import {BossEncounter} from "./monster-database.js";
import {resourceAppearance,resourceDisplayLabel} from "./resource-profile-database.js";
import {ResourceEngine} from "./resource-engine.js";
import {ColinShieldMobilityEngine} from "./colin-shield-mobility-engine.js";
import {UnitTraitEngine} from "./unit-trait-engine.js";
export function createUnitRuntimeEngine({getWorld=null}={}){
  // Runtime context is supplied by the owning battle, never serialized into a unit.
  const currentWorld=()=>getWorld?.()??null;
  const {base:MANA_BASE,intFactor:MANA_INT_FACTOR,wilFactor:MANA_WIL_FACTOR}=ResourceEngine.RESOURCE_MANA;
  const liveUnits=new Map();
  const clone=value=>JSON.parse(JSON.stringify(value));
  const maxManaFromAttributes=ResourceEngine.manaMaxFromAttributes;
  const maxMana=ResourceEngine.manaMax;
  const syncMana=ResourceEngine.syncMana;
  function restoreMana(unit,amount){return ResourceEngine.changeMana(unit,Math.max(0,Math.round(Number(amount||0))));}
  function drainMana(unit,amount){return -ResourceEngine.changeMana(unit,-Math.max(0,Math.round(Number(amount||0))));}
  function manaCost(skill){return Math.max(0,Math.round(Number(skill?.manaCost||0)))}
  const extraResourceRules=ResourceEngine.resourceRules;
  const rageUser=u=>u?.character?.resourceRules?.rage!=null;
  const rageRules=u=>extraResourceRules(u).rage||null;
  function rageValue(u){return rageUser(u)?Number(ResourceEngine.value(u,'rage')||0):0;}
  function changeRage(u,delta){return rageUser(u)?ResourceEngine.change(u,'rage',delta):0;}
  function onRageDamage(source,target,actualHpLoss,{charge='DIRECT',kind='EXTERNAL'}={}){
    if(actualHpLoss<=0||kind==='INTERNAL')return;
    const gain=u=>Math.max(1,Math.ceil(actualHpLoss/Math.max(1,Number(rageRules(u)?.damagePerPoint||1))));
    if(rageUser(target))changeRage(target,gain(target));
    if(source&&source!==target&&source.team!==target?.team&&rageUser(source))changeRage(source,gain(source));
  }
  // Existing falling engine applies the HP loss without an attack source.
  // The falling unit already gains Rage through EffectEngine.applyDamage.
  // Credit ONLY the originating attacker here, once per resolved landing.
  function onRageForcedLanding(source,target,result){
    const loss=Math.max(0,Number(result?.fallDamage||0));
    if(!loss||!source?.alive||source.team===target?.team||!rageUser(source))return 0;
    return changeRage(source,Math.max(1,Math.ceil(loss/Math.max(1,Number(rageRules(source)?.damagePerPoint||1)))));
  }
  function onRageDefeat(source,skill){
    if(!rageUser(source)||!source.character?.passives?.includes('MAGDA_BATTLE_HUNGER'))return 0;
    const before=rageValue(source),rule=rageRules(source),spent=source._rageLastSkillSpend;
    changeRage(source,Number(rule.killBonus||0));
    if(spent&&spent.skillId===skill?.id&&!spent.refunded&&spent.amount>0){
      spent.refunded=true;
      changeRage(source,spent.amount);
    }
    return rageValue(source)-before;
  }
  const resourceLabelFor=ResourceEngine.resourceLabel;
  const syncResources=ResourceEngine.sync;
  // One resource storage owner. Side effects remain at the owning battle rule.
  function changeResource(unit,key,delta){
    if(!extraResourceRules(unit)[key])return 0;
    const moved=ResourceEngine.change(unit,key,delta);
    if(moved!==0)globalThis.EffectEngine?.syncModifiers?.(unit);
    return moved;
  }
  // Catkin Ferality: one canonical scalar, one committed-hit credit path.
  // It never alters team ownership until the completed ultimate exchanges control.
  const feralityUser=u=>u?.character?.id==='cat_thief_hero'&&!!extraResourceRules(u).ferality;
  const feralityProfile=u=>extraResourceRules(u).ferality||{};
  function feralityValue(unit){return feralityUser(unit)?Number(ResourceEngine.value(unit,'ferality')||0):0;}
  function changeFerality(unit,amount){
    if(!feralityUser(unit)||unit?.controlOverride?.behavior==='PREDATOR'||!Number.isFinite(Number(amount)))return 0;
    return changeResource(unit,'ferality',amount);
  }
  function feralityBonus(unit,skill){
    if(!feralityUser(unit)||unit?.controlOverride?.behavior==='PREDATOR'||
       !skill?.attackType||skill.attackType==='MAGIC'||
       skill?.attackClass==='RANGED'||Number(skill?.range?.max||0)>1)return 0;
    const rule=feralityProfile(unit),thresholds=rule.thresholds||[],bonuses=rule.meleeDamageBonus||[];
    const value=feralityValue(unit);let result=0;
    for(let i=0;i<thresholds.length;i++)if(value>=Number(thresholds[i]))result=Number(bonuses[i]||0);
    return result;
  }
  function onFeralityContact(actor,skill,target,{hpLoss=0,backstab=false}={}){
    if(!feralityUser(actor)||actor?.controlOverride?.behavior==='PREDATOR'||
       Number(hpLoss)<=0||!target||target.team===actor.team)return 0;
    const gains=feralityProfile(actor).gains||{};
    return skill?.id==='cat_dual_slash'?changeFerality(actor,Number(gains.dualContact||0)):
      skill?.id==='cat_backstab'&&backstab?changeFerality(actor,Number(gains.backstab||0)):0;
  }
  function onFeralityEvade(unit){
    return feralityUser(unit)?changeFerality(unit,Number(feralityProfile(unit).gains?.evade||0)):0;
  }
  function onFeralityKill(actor,target){
    return feralityUser(actor)&&target?.team!==actor.team&&target?.kind!=='CORE'?
      changeFerality(actor,Number(feralityProfile(actor).gains?.kill||0)):0;
  }
  function startFeralRampage(actor){
    if(!feralityUser(actor)||!actor._feralUltimatePaid||!actor.alive||actor.controlOverride)return false;
    delete actor._feralUltimatePaid;
    // The completing slash may also kill its prey; kill credits cannot refill
    // the just-spent 100 before the penalty is committed.
    ResourceEngine.set(actor,'ferality',0);
    actor.controlOverride={type:'BERSERK',sourceResource:'ferality',behavior:'PREDATOR',
      startedRound:0,actionDoneRound:null,originalTeam:actor.team,
      originalParticipation:actor.participatesInTurn!==false,damageMultiplier:1};
    actor.team='N';actor.participatesInTurn=false;
    globalThis.EffectEngine?.breakStealth?.(actor,'ACTION');
    return true;
  }
  function onFeralityRoundStart({units=[],round}={}){
    if(!Number.isSafeInteger(round))return [];
    const restored=[];
    for(const unit of units){const override=unit?.controlOverride;
      if(override?.type!=='BERSERK'||override.behavior!=='PREDATOR'||
         override.sourceResource!=='ferality'||override.actionDoneRound==null||
         override.actionDoneRound>=round)continue;
      unit.team=override.originalTeam;
      unit.participatesInTurn=override.originalParticipation!==false;
      delete unit.controlOverride;
      restored.push(unit.id);
    }
    return restored;
  }
  // Forest Soul uses the canonical per-unit resource and persistent real plant
  // objects. No synthetic plants, per-render mutation, or independent PvP cache.
  const forestSoulUser=u=>u?.alive===true&&u.character?.id==="ophi"&&
    !!u.character?.resourceRules?.forestSoul;
  const soulRound=v=>Math.max(1,Math.floor(Number(v||1)));
  const soulClean=v=>Math.round(Math.max(0,Number(v||0))*100)/100;
  function forestSoulValue(unit){
    if(!forestSoulUser(unit))return 0;
    syncResources(unit);return Number(unit.resources.forestSoul.value||0);
  }
  function forestSoulFull(unit){
    return forestSoulUser(unit)&&forestSoulValue(unit)>=Number(unit.resources.forestSoul.max||0)&&
      Number(unit.resources.forestSoul.max||0)>0;
  }
  function forestSoulMagicPower(unit,skill){
    if(!forestSoulFull(unit)||!skill||skill.attackType!=="SHOT"||skill.weapon!=="elven_bow")return 0;
    return Math.max(0,Number(globalThis.SkillDatabase?.passiveList?.(unit.character.passives||[])?.find(p=>p.id==="FOREST_SOUL_RESONANCE")?.forestSoul?.naturePower??0));
  }
  function forestSoulPlantAmount(plant){
    if(!plant||plant.destroyed||plant.carriedBy)return 0;
    const type=String(plant.type||"").toUpperCase();
    if(type!=="TREE"&&type!=="BUSH")return 0;
    const base=type==="TREE"?3:1;
    const maximum=Math.max(1,Number(plant.maxDurability??(type==="TREE"?72:24)));
    const remaining=Math.max(0,Math.min(maximum,Number(plant.durability??maximum)));
    return soulClean(base*remaining/maximum);
  }
  function syncForestSouls(map,roster,round,{emit=true}={}){
    if(!map||!Array.isArray(map.objects)||!Array.isArray(roster))return[];
    const r=soulRound(round),collectors=roster.filter(forestSoulUser)
      .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    if(!collectors.length)return[];
    const events=[];
    const plants=map.objects.filter(p=>forestSoulPlantAmount(p)>0)
      .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    for(const plant of plants){
      const amount=forestSoulPlantAmount(plant);
      const source=plant.ophiForestSoul;
      if(!source){plant.ophiForestSoul={amount,respawnRound:null};}
      else if(source.respawnRound!=null&&r>=source.respawnRound){
        source.amount=amount;source.respawnRound=null;
      }else if(source.respawnRound==null){source.amount=Math.min(amount,Number(source.amount||0));}
    }
    for(const unit of collectors){
      syncResources(unit);const resource=unit.resources.forestSoul;
      const rule=unit.character.resourceRules.forestSoul;
      const radius=Math.max(0,Number(rule.collectionRadius||0));
      const interval=Math.max(1,Math.floor(Number(rule.regenerationRounds||1)));
      const nearby=plants.filter(plant=>Math.abs(unit.x-plant.x)+Math.abs(unit.y-plant.y)<=radius)
        .sort((a,b)=>Math.abs(unit.x-a.x)+Math.abs(unit.y-a.y)-
          (Math.abs(unit.x-b.x)+Math.abs(unit.y-b.y))||String(a.id).localeCompare(String(b.id)));
      for(const plant of nearby){
        const source=plant.ophiForestSoul;
        if(!source||source.respawnRound!=null||source.amount<=0)continue;
        const capacity=Math.max(0,Number(resource.max||0)-Number(resource.value||0));
        const received=soulClean(Math.min(capacity,source.amount));
        if(received<=0)break;
        ResourceEngine.set(unit,"forestSoul",soulClean(Number(resource.value||0)+received));
        source.amount=soulClean(source.amount-received);
        if(source.amount<=0)source.respawnRound=r+interval;
        const ev={type:"OPHI_FOREST_SOUL_COLLECT",unitId:unit.id,plantId:plant.id,
          x:plant.x,y:plant.y,unitX:unit.x,unitY:unit.y,amount:received,
          value:resource.value,max:resource.max,round:r};
        events.push(ev);
        if(emit)globalThis.UnitAnimationEngine?.emitPresentation?.(ev.type,ev);
      }
    }
    return events;
  }
  // All battle modes read these same passive balance values and the same real Sanity resource.
  function sanityMisfireChance(unit,skill){
    if(!unit?.alive||!(Number(skill?.power||0)>0)||
       !(skill.attackType==="MAGIC"||skill.areaDamage?.mode==="MAGIC_POWER"))return 0;
    const rule=globalThis.SkillDatabase?.passiveList?.(unit.character?.passives||[])
      .find(passive=>passive.sanityMisfire)?.sanityMisfire;
    if(!rule||!extraResourceRules(unit).sanity)return 0;
    syncResources(unit);
    const state=unit.resources.sanity,max=Math.max(1,Number(state.max||0));
    const depleted=1-Math.max(0,Math.min(1,Number(state.value||0)/max));
    return Math.max(0,Math.min(1,depleted*Number(rule.maxChance||0)));
  }
  function rollSanityMisfire(unit,skill,random=Math.random){
    const chance=sanityMisfireChance(unit,skill);
    return chance>0&&random()<chance;
  }
  function sanityBacklashRefund(unit,spent,friendlyHpLoss){
    const rule=globalThis.SkillDatabase?.passiveList?.(unit?.character?.passives||[])
      .find(passive=>passive.friendlyFireManaReturn)?.friendlyFireManaReturn;
    if(!rule||!(friendlyHpLoss>0)||!spent)return 0;
    const amount=Math.min(Math.max(0,Number(spent.cost||0)),
      Math.floor(Math.max(0,Number(friendlyHpLoss))*Math.max(0,Number(rule.hpLossRatio||0))));
    return amount>0?restoreMana(unit,amount):0;
  }
  function humidityValue(unit){
    if(!unit?.character?.resourceRules?.humidity)return null;
    syncResources(unit);
    return Number(unit.resources.humidity.value||0);
  }
  function changeHumidity(unit,delta){
    if(!unit?.character?.resourceRules?.humidity)return 0;
    return changeResource(unit,'humidity',delta);
  }
  function humidityMdefBonus(unit){
    const humidity=humidityValue(unit),rule=unit?.character?.resourceRules?.humidity;
    if(humidity===null||!rule)return 0;
    const base=Number(unit._effectBaseCombat?.mdef??unit.character?.combat?.mdef??0);
    return Math.round(base*Math.max(0,Number(rule.magicDefenseMaxBonus||0))*humidity/Math.max(1,Number(rule.max||100)));
  }
  function advanceHumidity(unit,tile,environmentState){
    if(!unit?.alive||!unit?.character?.resourceRules?.humidity||!environmentState)return 0;
    const weather=globalThis.EnvironmentEngine?.legacyWeather?.(environmentState)||"CLEAR";
    const weatherDelta={CLEAR:0,FOG:3,RAIN:5,HEAVY_RAIN:10,THUNDERSTORM:10,TYPHOON:12,SNOW:3,BLIZZARD:5,SCORCHING_SUN:-8};
    const depth=Math.max(0,Number(globalThis.HydrologyEngine?.waterDepth?.(tile)||0));
    return changeHumidity(unit,Number(weatherDelta[weather]||0)+(depth>=2?10:depth>0?5:0));
  }
  // Resource choice is resolved from the SAME live value for preview,
  // action validation and execution. This is a single cast, never a mixed
  // partial soul+MP transaction.
  function forestSoulCastChoice(unit,skill){
    if(!skill?.forestSoulCast||!forestSoulUser(unit))return null;
    syncResources(unit);
    const cost=Math.max(1,Number(skill.forestSoulCast.cost||0));
    const available=Number(unit.resources.forestSoul.value||0);
    if(available>=cost)return{mode:"SOUL",cost};
    return skill.forestSoulCast.mpFallback===true?{mode:"MANA",cost:0}:null;
  }
  function skillManaCost(unit,skill){
    if(forestSoulCastChoice(unit,skill)?.mode==="SOUL")return 0;
    const base=manaCost(skill),rule=unit?.character?.resourceRules?.humidity;
    if(!base||!skill?.waterMagic||!rule)return base;
    const humidity=humidityValue(unit);
    return Math.max(1,Math.ceil(base*(1-Math.max(0,Number(rule.waterManaDiscountMax||0))*humidity/Math.max(1,Number(rule.max||100)))));
  }
  function resourceSnapshot(unit){
    syncResources(unit);UnitTraitEngine.initialize(unit);
    return Object.fromEntries(Object.entries(ResourceEngine.snapshot(unit)).map(([key,state])=>[key,{...state,color:resourceAppearance(key).color,label:resourceDisplayLabel(key,state.label),
      ...(key==="blood"?{awakened:unit._bloodAwakened===true}:key==="forestSoul"?{resonance:forestSoulFull(unit)}:key==="ferality"?{berserk:unit?.controlOverride?.behavior==="PREDATOR"}:key===UnitTraitEngine.resourceKey(unit)?{berserk:UnitTraitEngine.status(unit)?.berserk===true}:{})}]));
  }
  function resourceCosts(skill){
    const out={};
    for(const[key,value]of Object.entries(skill?.resourceCosts||{})){const cost=Math.max(0,Number(value||0));if(cost>0)out[key]=cost;}
    return out;
  }
  // Blood is an ordinary extra resource; a 5V awakening is a state transition, not a timed buff.
  const bloodUser=u=>!!u?.character?.resourceRules?.blood;
  function bloodValue(unit){syncResources(unit);return Math.max(0,Number(unit?.resources?.blood?.value||0))}
  function reconcileBlood(unit){
    if(!bloodUser(unit))return;
    const amount=bloodValue(unit),was=!!unit._bloodAwakened;
    if(amount>=Number(unit.resources.blood.max))unit._bloodAwakened=true;
    else if(amount<=0&&!(unit._bloodTransactionDepth>0))unit._bloodAwakened=false;
    if(was!==!!unit._bloodAwakened)globalThis.EffectEngine?.syncModifiers?.(unit);
  }
  // Positive blood credits come from the single EffectEngine.applyDamage owner:
  // direct HP loss is credited 1:1; bleeding HP loss is already halved there.
  // Scale exactly once here (30% direct, 15% bleeding) and cap ALL contacts of
  // one official skill transaction together. Negative costs/shield spends pass
  // through unchanged. No per-target or client-side blood accounting is added.
  function changeBlood(unit,delta){
    if(!bloodUser(unit)||!Number.isFinite(Number(delta)))return 0;
    const value=Number(delta);
    let adjusted=value;
    if(value>0){
      const rules=extraResourceRules(unit).blood||{};
      const ratio=Math.max(0,Number(rules.damageCreditMultiplier||0));
      const limit=Math.max(0,Math.floor(Number(rules.skillGainCap||0)));
      const credited=Math.max(0,Math.round(value*ratio));
      const earned=unit._bloodTransactionDepth>0?Math.max(0,Number(unit._bloodTransactionEarned||0)):0;
      adjusted=Math.min(credited,Math.max(0,limit-earned));
    }
    const changed=ResourceEngine.change(unit,'blood',adjusted);
    if(changed>0&&unit._bloodTransactionDepth>0)
      unit._bloodTransactionEarned=Math.max(0,Number(unit._bloodTransactionEarned||0))+changed;
    reconcileBlood(unit);
    return changed;
  }
  function beginBloodTransaction(unit){
    if(!bloodUser(unit))return;
    if(!(unit._bloodTransactionDepth>0))unit._bloodTransactionEarned=0;
    unit._bloodTransactionDepth=(unit._bloodTransactionDepth||0)+1;
  }
  function endBloodTransaction(unit){
    if(!bloodUser(unit))return;
    unit._bloodTransactionDepth=Math.max(0,(unit._bloodTransactionDepth||0)-1);
    if(unit._bloodTransactionDepth===0)delete unit._bloodTransactionEarned;
    reconcileBlood(unit);
  }
  function attackEnhancement(unit,skill){
    if(!bloodUser(unit)||!unit._bloodAwakened||!skill||!(skill.attackType||skill.category==="ATTACK"))return 1;
    const spent=Math.min(15,bloodValue(unit));changeBlood(unit,-spent);
    return 1+spent/100;
  }
  function isBloodMemory(unit,skill){return bloodUser(unit)&&!!skill?.id&&(unit.grantedSkills||[]).some(g=>g.skillId===skill.id&&g.bloodMemory===true)}
  function bloodMemoryCost(skill){return manaCost(skill)+Object.values(resourceCosts(skill)).reduce((sum,v)=>sum+v,0)}
  function astralPowerUser(unit){return !!unit?.character?.resourceRules?.astralPower;}
  function astralPowerValue(unit){return astralPowerUser(unit)?ResourceEngine.value(unit,"astralPower"):null;}
  function gainAstralPower(unit,skill,environmentState=null){
    if(!astralPowerUser(unit)||!unit?.alive||Number(skill?.astralGain||0)<=0)return 0;
    const environment=environmentState??currentWorld()?.environmentState??unit?._runtimeEnvironmentState??
      globalThis.CardTacticsRuntime?.getEnvironmentState?.()??null;
    const exposure=Number(globalThis.EnvironmentEngine?.moonExposure?.(environment)||0);
    const ratio=Number(ResourceEngine.RESOURCE_PROFILES?.astralPower?.moonlightResonanceMaxRatio||0);
    const raw=Math.max(0,Number(skill.astralGain||0));
    const gained=Math.round(raw*(1+Math.max(0,Math.min(1,exposure))*ratio));
    return ResourceEngine.change(unit,"astralPower",gained);
  }
  function skillForUnit(unit,skill){
    const reactionCounter=skill?._reactionCounter===true;
    const source=skill;
    skill=UnitTraitEngine.transformedSkill(unit,skill);
    // The live battle menu must list only the specific alchemy recipes that
    // this unit actually owns. The canonical SkillDatabase remains complete;
    // the authority still validates material costs again at commit time.
    if(skill?.alchemyCast?.mode==='BASIC'&&!skill.variantId&&Array.isArray(skill.variants)){
      skill={...skill,variants:skill.variants.filter(variant=>
        variant.materialCost&&ResourceEngine.hasMaterial(unit,variant.materialCost))};
    }
    // Reaction selection is anchored to the attacker, not a free-aim tile.
    // Keep the official transformed name and power while adapting the form to
    // the single attacker that can legally be countered.
    if(reactionCounter&&source?.id==="nether_slash"){
      const purified=skill?.purifiedSlash;
      if(purified){
        const power=source._counterPowerApplied?Number(source.power||0):
          Number(source.power||0)*Number(purified.powerMultiplier||1);
        return {...source,name:skill.name,description:skill.description,power,
          purifiedSlash:true,_counterPowerApplied:true,_reactionCounter:true,_runtimeIconForm:skill._runtimeIconForm,
          target:"ENEMY",targetType:"SINGLE",shape:undefined,range:source.range};
      }
      return {...source,name:skill?.name||source.name,description:skill?.description||source.description,
        hitCount:Math.max(1,Number(skill?.hitCount||source.hitCount||1)),
        _runtimeIconForm:skill?._runtimeIconForm,_reactionCounter:true,target:"ENEMY",targetType:"SINGLE",shape:undefined,range:source.range};
    }
    if(skill?.id==="ophi_forest_wrath"&&forestSoulFull(unit)){
      const area={...skill,target:"TILE",targetType:"AOE",radius:2,attackClass:"RANGED",
        areaDamage:{mode:"MAGIC_POWER",relation:"ENEMY",hitRule:"AREA_CONTACT"},
        relationEffects:[{relation:"ALLY",type:"HEAL",amount:60}],
        description:"消耗全部森靈之魂，對範圍內敵軍造成自然魔法傷害。"};
      if(reactionCounter)return {...area,target:"ENEMY",targetType:"SINGLE",radius:undefined,
        areaDamage:undefined,relationEffects:undefined,_reactionCounter:true,
        description:"反擊攻擊者，消耗全部森靈之魂，不展開範圍治療。"};
      return area;
    }
    if(reactionCounter&&source?.id==="ophi_forest_wrath")
      return {...skill,target:"ENEMY",targetType:"SINGLE",radius:undefined,
        areaDamage:undefined,relationEffects:undefined,_reactionCounter:true};
    if(!skill||!isBloodMemory(unit,skill))return skill;
    const grant=(unit.grantedSkills||[]).find(g=>g.bloodMemory&&g.skillId===skill.id);
    const slot=skill.weapon,real=unit.character.weapons?.[slot];
    // Old in-flight grants can recover from the same authoritative live source;
    // new grants retain delivery metadata even after that source disappears.
    const sourceWeapon=grant?.weaponMemory?.[slot]||getLiveUnit(grant?.sourceUnitId)?.character?.weapons?.[slot];
    const reference=unit.character.weapons?.rapier;
    const { _bloodMemoryWeapon:oldWeapon,_bloodMemoryUnavailable:oldUnavailable,...base }=skill;
    // Keep the previous blood weapon's element and absence of item bonuses.
    // The original attack delivery comes from the remembered actual weapon.
    const projected=slot&&!real&&sourceWeapon?{
      slot,id:`blood-memory:${skill.id}:${slot}`,kind:"WEAPON",weaponKind:sourceWeapon.weaponKind||null,
      attackType:sourceWeapon.attackType||null,element:reference?.element,
      ...(sourceWeapon.armorMatchupProfile?{armorMatchupProfile:sourceWeapon.armorMatchupProfile}:{}),
      affixes:[],...(Number.isFinite(sourceWeapon.verticalReach)?{verticalReach:sourceWeapon.verticalReach}:{})
    }:null;
    const unavailable=!!slot&&!real&&!projected&&(skill.attackType==="INHERIT"||skill.element==="INHERIT");
    // Variant resolution can change the original costs after a parent skill
    // has been projected. Re-read that exact authored variant, not a copied
    // parent's already-converted blood cost.
    const authoredVariant=skill._bloodMemory&&skill.variantId?SkillDatabase.resolveVariant(skill.id,skill.variantId):null;
    const cost=authoredVariant?bloodMemoryCost(authoredVariant):skill._bloodMemory?Number(skill.resourceCosts?.blood||0):bloodMemoryCost(skill);
    return {...base,manaCost:0,resourceCosts:{blood:cost},_bloodMemory:true,
      ...(projected?{_bloodMemoryWeapon:projected}:{}),...(unavailable?{_bloodMemoryUnavailable:true}:{}),
      description:skill._bloodMemory?skill.description:`【血術重現】原技能消耗合計 ${cost} 點，改由血能支付。\n${skill.description||"依照原技能的合法目標、範圍與效果重現。"}`};
  }
  function changeHolyPower(unit,delta){
    if(!unit?.character?.resourceRules?.holyPower)return 0;
    return ResourceEngine.change(unit,'holyPower',delta);
  }
  const faithUser=unit=>!!unit?.character?.resourceRules?.faith;
  function faithValue(unit){return faithUser(unit)?ResourceEngine.value(unit,'faith'):null;}
  function changeFaith(unit,delta){
    return faithUser(unit)?ResourceEngine.change(unit,'faith',delta):0;
  }
  function criticalManaRefund(unit,skill,spent,critical){
    if(!critical||!spent||!unit?.alive)return 0;
    const rule=SkillDatabase.passiveList(unit.character?.passives||[]).map(p=>p.criticalManaRefund)
      .find(r=>r?.skillIds?.includes(skill?.id));
    if(!rule)return 0;
    return restoreMana(unit,Number(spent.cost||0)*Number(rule.ratio||0));
  }
  function createSkillResources(){return{}}
  // Initial deployment uses the stage's actual opposing Core, not a fixed
  // compass direction. The tactical facing state remains the sole authority:
  // movement, attacks and player rotations can change it after spawn.
  function initialFacingTarget(team,cores){
    const opponent=team==="P"||team==="PLAYER"?"ENEMY":
      team==="E"||team==="ENEMY"?"PLAYER":null;
    if(!opponent)return null;
    return(cores||[]).find(core=>core?.owner===opponent&&
      Number.isFinite(Number(core.x))&&Number.isFinite(Number(core.y)))||null;
  }
  // One canonical form state on the same live unit. No extra form runtime or
  // hero-local write path. All game modes, AI and menu validation use this owner.
  const currentForm=unit=>unit?.character?.forms?.[unit?.character?.forms?.default]?.skillIds?(unit.currentForm||unit.character.forms.default):null;
  const formSpec=(unit,id=currentForm(unit))=>unit?.character?.forms?.[id]||null;
  function skillIdsForUnit(unit){return [...(unit?.character?.skills||[])];}
  function canShiftForm(unit,form){
    const target=formSpec(unit,form);
    if(!unit?.alive||!target||unit.acted||currentForm(unit)===form)return false;
    if(unit.carryingUnitId||unit.shieldRidingOn||unit.carriedByUnitId||unit.transportHidden)return false;
    if(target.allowedFrom&&!target.allowedFrom.includes(currentForm(unit)))return false;
    if(target.requiresResource&&Number(ResourceEngine.value(unit,target.requiresResource.key)||0)<Number(target.requiresResource.minimum||0))return false;
    // A loaded raven cannot discard its cargo by leaving its carrying body.
    if(unit?.cargo?.length&&form!=='RAVEN')return false;
    if(form==='RAVEN'&&unit?.inventory?.length>1)return false;
    const mode=String(unit.verticalState?.mode||'GROUND').toUpperCase();
    if(mode==='DIVING'&&form!=='SEAL')return false;
    // Direct raven -> ground/water forms is legal. Form adoption resolves the
    // new traversal mode at the SAME tile and keeps prior action expenditure.
    const map=unit._runtimeMap, tile=map?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y);
    if(!tile)return false;
    if(form==='SEAL'&&mode==='DIVING'&&Number(globalThis.HydrologyEngine?.waterDepth?.(tile)||0)<=0)return false;
    if(target.startMode==='FLYING'){
      if(mode!=='GROUND'||unit.waited||unit.character?.traits?.includes('NO_FLIGHT'))return false;
      const probe={...unit,character:{...unit.character,terrainTraits:[...target.terrainTraits],verticalMobility:clone(target.verticalMobility)},verticalState:{...unit.verticalState}};
      const vertical=globalThis.VerticalMobilityEngine;
      if(!vertical?.setMode(probe,tile,'FLYING',{altitude:target.verticalMobility?.flightAltitude}).ok||
         !TacticalEngine.canOccupyFootprint(map,knownUnits(),probe,unit.x,unit.y))return false;
    }
    return true;
  }
  function shiftForm(unit,form,{emit=true}={}){
    if(!canShiftForm(unit,form))return false;
    const next=formSpec(unit,form),original=unit._originalFormProfile||{};
    const before=currentForm(unit),char=unit.character;
    char.skills=[...next.skillIds];
    char.passives=[...next.passives];
    char.terrainTraits=[...next.terrainTraits];
    char.visualId=next.visualId;
    if(next.armorId||char.forms?.[before]?.armorId){
      char.armorId=next.armorId||original.armorId;
      char.armor=clone(globalThis.EquipmentDatabase?.get?.(char.armorId)||original.armor);
    }
    if(next.displacement||original.displacement)char.displacement=clone(next.displacement||original.displacement||{});
    else if(before&&char.forms?.[before]?.displacement)delete char.displacement;
    char.combat.move=Number(original.move??char.combat.move)+Number(next.movementModifier||0);
    char.verticalMobility=next.verticalMobility?clone(next.verticalMobility):(original.verticalMobility?clone(original.verticalMobility):null);
    char.cargo=next.cargo?clone(next.cargo):(original.cargo?clone(original.cargo):null);
    char.transport=next.transport?clone(next.transport):(original.transport?clone(original.transport):null);
    char.inventorySlots=next.inventorySlots??original.inventorySlots;
    unit.currentForm=form;
    if(next.combatModifiers||char.forms?.[before]?.combatModifiers)globalThis.EffectEngine?.syncModifiers?.(unit);
    const tile=unit._runtimeMap?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y);
    const vertical=globalThis.VerticalMobilityEngine;
    if(tile&&vertical?.setMode){
      const mode=next.startMode||(form==='RAVEN'?'FLYING':form==='SEAL'&&Number(globalThis.HydrologyEngine?.waterDepth?.(tile)||0)>0?'SWIMMING':'GROUND');
      vertical.setMode(unit,tile,mode,next.startMode==='FLYING'?{altitude:next.verticalMobility?.flightAltitude}:{});
    }
    if(form==='CHEETAH'){
      if(unit._autoStealthEpoch!==(unit._formActionEpoch||0)){
        unit._autoStealthEpoch=unit._formActionEpoch||0;
        globalThis.EffectEngine?.applyStealth?.(unit,{detectionRange:1,source:unit});
        globalThis.EffectEngine?.resolveProximityReveal?.(unit,knownUnits());
      }
    }else if(before==='CHEETAH')globalThis.EffectEngine?.breakStealth?.(unit,'FORM_CHANGE');
    if(before==='RAVEN'&&form!=='RAVEN')delete unit.sharedVisionAllyId;
    if(emit)globalThis.UnitAnimationEngine?.emitPresentation?.('UNIT_FORM_CHANGED',{
      unitId:unit.id,characterId:unit.character.id,from:before,to:form,x:unit.x,y:unit.y});
    return true;
  }
  function createFromResolvedCharacter({id,team,character,x,y,map,cores=null}){
    if(!character)return null;
    const runtimeCharacter=clone(character);
    // Declarative permanent passive, applied to runtime base combat ONCE.
    // All forms share the same combat; EffectEngine later snapshots this base.
    // Never multiply after an EffectEngine.syncModifiers refresh, or DEF stacks.
    const defenseRatio=SkillDatabase.passiveList(runtimeCharacter.forms?.[runtimeCharacter.forms.default]?.passives
      ||runtimeCharacter.passives||[]).reduce((ratio,passive)=>
      ratio*(1+Math.max(0,Number(passive.physicalDefenseBonusRatio||0))),1);
    if(defenseRatio!==1)runtimeCharacter.combat.def=Math.round(Number(runtimeCharacter.combat.def||0)*defenseRatio);
    const unit={id,team,character:runtimeCharacter,x,y,z:Number(TacticalEngine.elevation(TacticalEngine.tile(map,x,y))||0),
      hp:runtimeCharacter.combat.hp,alive:true,moved:false,acted:false,waited:false,
      unitRole:runtimeCharacter.unitRole||"UNIT",
      participatesInTurn:runtimeCharacter.participatesInTurn!==false,
      occupiesTile:runtimeCharacter.occupiesTile!==false,
      canAttack:runtimeCharacter.canAttack!==false,
      canCapture:runtimeCharacter.canCapture!==false,
      countsForObjectives:runtimeCharacter.countsForObjectives!==false,
      companionId:runtimeCharacter.companionId||null,
      ownerCharacterId:runtimeCharacter.ownerCharacterId||null,
      cargo:[],inventory:[],itemInteractionUsed:0,
      resources:{},skillResources:createSkillResources(),effects:[],grantedSkills:[]};
    bindRuntimeMap(unit,map);
    if(runtimeCharacter.forms?.[runtimeCharacter.forms.default]?.skillIds){
      const active=runtimeCharacter.forms[runtimeCharacter.forms.default];
      unit._originalFormProfile={move:runtimeCharacter.combat.move,armorId:runtimeCharacter.armorId,armor:runtimeCharacter.armor?clone(runtimeCharacter.armor):null,displacement:runtimeCharacter.displacement?clone(runtimeCharacter.displacement):null,
        verticalMobility:runtimeCharacter.verticalMobility?clone(runtimeCharacter.verticalMobility):null,
        cargo:runtimeCharacter.cargo?clone(runtimeCharacter.cargo):null,transport:runtimeCharacter.transport?clone(runtimeCharacter.transport):null,
        inventorySlots:runtimeCharacter.inventorySlots};
      unit.currentForm=runtimeCharacter.forms.default;
      unit._formActionEpoch=0;
      runtimeCharacter.skills=[...active.skillIds];
      runtimeCharacter.passives=[...active.passives];
      runtimeCharacter.terrainTraits=[...active.terrainTraits];
      runtimeCharacter.visualId=active.visualId;
    }
    for(const passive of SkillDatabase.passiveList(runtimeCharacter?.passives||[])){
      for(const effect of passive.openingEffects||[])unit.effects.push(clone(effect));
    }
    globalThis.VerticalMobilityEngine?.initialize?.(unit,map);
    syncMana(unit,{initialize:true});syncResources(unit,{initialize:true});UnitTraitEngine.initialize(unit);if(unit.character.resourceRules?.humidity)globalThis.EffectEngine?.syncModifiers?.(unit);reconcileBlood(unit);
    const target=initialFacingTarget(team,cores??globalThis.CardTacticsRuntime?.getCores?.());
    if(target)TacticalEngine.faceToward(unit,target);
    else TacticalEngine.ensureFacing(unit);
    liveUnits.set(unit.id,unit);
    return unit;
  }
  function resolveCharacter(characterId,loadoutId=null){return LoadoutDatabase.resolveCharacter(characterId,loadoutId)}
  function create({id,team,characterId,loadoutId=null,x,y,map,cores=null}){
    const character=resolveCharacter(characterId,loadoutId);if(!character)return null;
    return createFromResolvedCharacter({id,team,character,x,y,map,cores});
  }
  function createFromCard({id,team,card,x,y,map,itemIds=[],cores=null}){
    if(!CardDatabase.isCharacter(card))return null;
    const unit=create({id,team,characterId:card.characterId,loadoutId:card.loadoutId,x,y,map,cores});
    if(unit&&globalThis.ItemRuntimeEngine)ItemRuntimeEngine.initializeUnitInventory(unit,itemIds,{owned:true,source:"PREPARATION"});
    return unit;
  }
  // The canonical map is an execution dependency, not a unit-state field.
  // Nonenumerable references are excluded from spread, JSON and structuredClone.
  function bindRuntimeMap(unit,map){
    if(unit&&map)Object.defineProperty(unit,"_runtimeMap",{value:map,writable:true,configurable:true,enumerable:false});
    return unit;
  }
  function syncLiveRoster(units=[],map=null){
    const roster=units||[],ids=new Set(roster.map(unit=>unit?.id).filter(Boolean));
    for(const id of [...liveUnits.keys()])if(!ids.has(id))liveUnits.delete(id);
    for(const unit of roster)if(unit?.id){if(map)bindRuntimeMap(unit,map);liveUnits.set(unit.id,unit);}
    if(roster.some(unit=>unit?.effects?.some(e=>e.control?.type==="PURSUIT_SOURCE")))
      globalThis.EffectEngine?.reconcilePursuitSources?.(roster);
    globalThis.EffectEngine?.syncRosterPassives?.(roster);
    return roster;
  }
  function reconcileCompanions(units){const roster=syncLiveRoster(units||[]);if(!globalThis.CompanionDatabase?.reconcileUnits)return[];return CompanionDatabase.reconcileUnits(roster)}
  function despawnCompanionsForOwner(owner){if(!owner?.id||!globalThis.CompanionDatabase?.despawnForOwner)return[];return CompanionDatabase.despawnForOwner(owner,[...liveUnits.values()])}
  function living(units,team){reconcileCompanions(units);return (units||[]).filter(u=>u.alive&&u.team===team)}
  function turnActors(units,team){return living(units,team).filter(u=>u.participatesInTurn!==false)}
  function resetActions(units,team){reconcileCompanions(units);turnActors(units,team).forEach(u=>{
    u.moved=false;u.acted=false;u.waited=false;u.itemInteractionUsed=0;
    if(currentForm(u))u._formActionEpoch=(u._formActionEpoch||0)+1;
    syncMana(u);syncResources(u,{applyRecovery:true});reconcileBlood(u);
    // Applied after this unit's previous action forfeits exactly ONE new
    // action opportunity, regardless of which team's round applied the stun.
    if(globalThis.EffectEngine?.consumeActionSkip?.(u)){
      u.moved=true;u.acted=true;u.waited=true;
    }
  })}
  function allFinished(units,team){reconcileCompanions(units);const actors=turnActors(units,team);return actors.length>0&&actors.every(u=>u.acted)}
  // A BASIC alchemy skill chooses precisely one inventory item. The item is
  // either NORMAL/NONE or HIGH with a single already-attached affinity.
  // No source can demand an additional, independent elemental ingredient.
  function alchemyRecipe(unit,skill){
    const mode=skill?.alchemyCast?.mode;
    if(!mode)return null;
    if(unit?.character?.alchemyHarvest!==true||!extraResourceRules(unit).alchemyRune)
      return {valid:false,mode};
    // The ultimate only pays the single rune; no material or MP is legal.
    const extras=Object.keys(resourceCosts(skill));
    if(Number(skill.manaCost||0)!==0||extras.length)return {valid:false,mode};
    if(mode==='TERRAIN')return {valid:!skill.materialCost,mode,runeCost:3};
    if(mode!=='BASIC'||!skill.materialCost)return {valid:false,mode};
    const cost=skill.materialCost;
    const quantity=Number(cost.amount);
    if(!Number.isSafeInteger(quantity)||quantity<1||!ResourceEngine.materialKey(cost.kind,cost.quality,cost.affinity))
      return {valid:false,mode};
    return{valid:true,mode,material:{kind:cost.kind,quality:cost.quality,affinity:cost.affinity,amount:quantity}};
  }
  function alchemyAffordable(unit,skill){
    if(!skill?.alchemyCast)return true;
    const recipe=alchemyRecipe(unit,skill);
    if(!recipe?.valid)return false;
    if(recipe.mode==='TERRAIN')return Number(ResourceEngine.value(unit,'alchemyRune')||0)>=recipe.runeCost;
    return ResourceEngine.hasMaterial(unit,recipe.material);
  }
  function resourceFor(unit,skill){
    skill=skillForUnit(unit,skill);
    if(skill?.sanctuary&&faithValue(unit)===unit?.resources?.faith?.max)skill={...skill,manaCost:0};
    syncMana(unit);syncResources(unit);
    const extras={...resourceCosts(skill)};
    if(skill?.rageSpendAll&&rageUser(unit))extras.rage=rageValue(unit);
    const soulCast=forestSoulCastChoice(unit,skill);
    if(soulCast?.mode==="SOUL")extras.forestSoul=soulCast.cost;
    const recipe=alchemyRecipe(unit,skill);
    if(recipe?.valid&&recipe.mode==='TERRAIN')extras.alchemyRune=3;
    return{type:Object.keys(extras).length||recipe?.material?'MULTI':'MANA',cost:skillManaCost(unit,skill),remaining:Math.max(0,Number(unit?.mana||0)),max:Number(unit?.maxMana||0),resources:Object.fromEntries(Object.entries(extras).map(([key,cost])=>[key,{cost,remaining:Number(unit.resources?.[key]?.value||0),max:Number(unit.resources?.[key]?.max||0)}])),
      ...(recipe?.material?{material:{...recipe.material,remaining:ResourceEngine.materialCount(unit,recipe.material.kind,recipe.material.quality,recipe.material.affinity)}}:{})};
  }
  function canUseSkill(unit,skill,world=currentWorld()){
    if(unit?.boss&&BossEncounter.skillDisabled(unit,skill?.id))return false;
    // The parent menu item is available when ANY explicitly selected material
    // variant is payable. The parent itself is not a free, castable variant.
    if(skill?.alchemyCast?.mode==='BASIC'&&Array.isArray(skill.variants)&&
       !skill.variantId&&skill.variants.length){
      return skill.variants.some(variant=>canUseSkill(unit,
        {...skill,...variant,id:skill.id,variants:undefined,variantId:variant.id},world));
    }
    if(currentForm(unit)&&skill?.id&&!skillIdsForUnit(unit).includes(skill.id))return false;
    if(skill?.utilityAction?.type==='SHAPESHIFT'&&
       !canShiftForm(unit,skill.utilityAction.form))return false;
    if(unit?.character?.forms&&skill?.utilityAction?.type==='SET_VERTICAL_MODE'&&
       skill.utilityAction.mode==='DIVING'&&unit.carryingUnitId)return false;
    if(unit?.shieldRidingOn&&skill?.utilityAction?.type==="SWAP_ALLIES")return false;
    if(ColinShieldMobilityEngine.shieldOccupied(unit)&&skill?.requiresEquipment==="colin_full_body_shield")return false;
    if(skill?.sanctuary){
      const value=faithValue(unit),maximum=unit?.resources?.faith?.max;
      if(value===null||(value!==0&&value!==maximum))return false;
    }
    if(isBloodMemory(unit,skill)&&!unit._bloodAwakened)return false;
    if(skill?.rageSpendAll&&rageValue(unit)<=0)return false;
    if(skill?.requirements?.feralityFull===true&&
       (!feralityUser(unit)||feralityValue(unit)<Number(feralityProfile(unit).max||100)||
        unit?.controlOverride?.behavior==='PREDATOR'))return false;
    skill=skillForUnit(unit,skill);
    if(skill?._bloodMemoryUnavailable)return false;
    if(skill?.moonPrayer&&(!unit?.alive||unit.character?.race!=="DEERKIN"||
      !globalThis.EnvironmentEngine?.moonPrayerPreview?.(world?.environmentState)?.ok))return false;
    if(skill?.areaDamage?.requiredEffectTag&&!knownUnits().some(target=>target.alive&&target.team!==unit.team&&
      Math.abs(target.x-unit.x)+Math.abs(target.y-unit.y)<=Number(skill.radius||0)&&
      target.effects?.some(e=>e.tags?.includes(skill.areaDamage.requiredEffectTag))))return false;
    if(skill?.bloodBurst&&!globalThis.EffectEngine?.bloodBurstCenters?.(unit,knownUnits(),skill,world).length)return false;
    if(skill?.approach&&unit?.moved)return false;
    if(skill?.sanctuary&&faithValue(unit)===unit?.resources?.faith?.max)skill={...skill,manaCost:0};
    const req=skill?.requirements||{};
    if(Number.isFinite(req.minCurrentHp)&&Number(unit?.hp||0)<req.minCurrentHp)return false;
    if(skill?.utilityAction?.type==="PICKUP_ENV_OBJECT"&&!globalThis.EnvironmentObjectEngine?.adjacentCarryCandidate?.(world?.map||unit?._runtimeMap,unit,skill.utilityAction.objectType))return false;
    if(skill?.carriedObjectType&&!globalThis.EnvironmentObjectEngine?.carriedObjects?.(world?.map||unit?._runtimeMap,unit.id)?.some(o=>EnvironmentObjectEngine.normalizeType(o.type)===skill.carriedObjectType))return false;
    if(req.carrying===true&&!unit?.carryingUnitId)return false;
    if(req.notCarrying===true&&!!unit?.carryingUnitId)return false;
    if(req.notMoved===true&&!!unit?.moved)return false;
    if(req.diving===true&&String(unit?.verticalState?.mode||"")!=="DIVING")return false;
    if(req.flying===true&&String(unit?.verticalState?.mode||"")!=="FLYING")return false;
    if(req.water===true){const runtimeMap=world?.map||unit?._runtimeMap||globalThis.CardTacticsRuntime?.getBattleMap?.(),tile=runtimeMap?.tiles?.find(t=>t.x===unit?.x&&t.y===unit?.y);if(!tile||Number(globalThis.HydrologyEngine?.waterDepth?.(tile)||0)<=0)return false;}
    syncMana(unit);syncResources(unit);
    if(skill?.forestSoulCast&&forestSoulUser(unit)&&!forestSoulCastChoice(unit,skill))return false;
    if(!alchemyAffordable(unit,skill))return false;
    if(unit.mana<skillManaCost(unit,skill))return false;
    for(const[key,cost]of Object.entries(resourceCosts(skill))){const rule=extraResourceRules(unit)[key];if(!rule)return false;if(rule.allowOverdraft!==true&&Number(unit.resources?.[key]?.value||0)<cost)return false;}
    return true;
  }
  function consumeSkill(unit,skill,world=currentWorld()){
    // Never auto-select the ordinary variant or silently use a rare material.
    if(skill?.alchemyCast?.mode==='BASIC'&&Array.isArray(skill.variants)&&!skill.variantId)return null;
    if(!canUseSkill(unit,skill,world))return null;
    skill=skillForUnit(unit,skill);
    if(skill?.sanctuary&&faithValue(unit)===unit?.resources?.faith?.max)skill={...skill,manaCost:0};
    const soulCast=forestSoulCastChoice(unit,skill);
    const rageBefore=rageValue(unit);
    const recipe=alchemyRecipe(unit,skill);
    // Spend material before all scalar resources. canUseSkill prevalidated
    // the whole transaction, and no renderer or skill preview can spend it.
    if(recipe?.valid&&recipe.mode==='BASIC'&&
       !ResourceEngine.changeMaterial(unit,{...recipe.material,amount:-recipe.material.amount}))return null;
    if(recipe?.valid&&recipe.mode==='TERRAIN'&&
       ResourceEngine.change(unit,'alchemyRune',-recipe.runeCost)!==-recipe.runeCost)return null;
    const mana=skillManaCost(unit,skill);ResourceEngine.changeMana(unit,-mana);
    const spent={};
    if(soulCast?.mode==="SOUL"){
      changeResource(unit,"forestSoul",-soulCast.cost);
      spent.forestSoul={cost:soulCast.cost,remaining:forestSoulValue(unit),max:unit.resources.forestSoul.max};
    }for(const[key,cost]of Object.entries(resourceCosts(skill))){const state=unit.resources[key];if(!state)continue;ResourceEngine.change(unit,key,-cost);if(key==="blood")reconcileBlood(unit);spent[key]={cost,remaining:state.value,max:state.max};}
    if(rageUser(unit)){
      const amount=skill?.rageSpendAll?rageBefore:Number(resourceCosts(skill).rage||0);
      unit._rageLastSkillSpend={skillId:skill?.id,amount,refunded:false};
      if(skill.rageSpendAll&&amount>0){
        changeRage(unit,-amount);
        spent.rage={cost:amount,remaining:rageValue(unit),max:unit.resources.rage.max};
      }
    }
    if(skill?.forestSoulRelease===true&&forestSoulUser(unit)){
      const value=forestSoulValue(unit);
      if(value>0){changeResource(unit,"forestSoul",-value);spent.forestSoul={cost:value,remaining:0,max:unit.resources.forestSoul.max};}
    }
    // This is one committed cast, not one charge per target, damage tick or
    // presentation callback. The single rune is a 0/3..3/3 scalar resource;
    // its HUD mask travels from left to right instead of showing three runes.
    if(recipe?.valid&&recipe.mode==='BASIC')changeResource(unit,'alchemyRune',1);
    if(recipe?.valid&&recipe.mode==='TERRAIN')spent.alchemyRune={cost:3,remaining:ResourceEngine.value(unit,'alchemyRune'),max:3};
    UnitTraitEngine.afterCommittedSkill(unit,skill);
    if(skill?.feralUltimate===true)unit._feralUltimatePaid=true;
    return{type:Object.keys(spent).length||recipe?.material?'MULTI':'MANA',cost:mana,remaining:unit.mana,max:unit.maxMana,resources:spent,
      ...(recipe?.material?{material:{...recipe.material,spent:recipe.material.amount}}:{})};
  }
  function resourceLabel(unit,skill){
    if(skill?.alchemyCast?.mode==='BASIC'&&Array.isArray(skill.variants)&&!skill.variantId)
      return skillForUnit(unit,skill).variants.length?'從庫存選擇素材':'缺少對應採集素材';
    skill=skillForUnit(unit,skill);
    if(skill?.sanctuary&&faithValue(unit)===unit?.resources?.faith?.max)skill={...skill,manaCost:0};
    syncMana(unit);syncResources(unit);const labels=[],mana=skillManaCost(unit,skill);
    const soulCast=forestSoulCastChoice(unit,skill);
    if(soulCast?.mode==="SOUL")labels.push(`森靈之魂 ${soulCast.cost}`);
    if(mana>0)labels.push(`MP ${mana}`);
    if(skill?.rageSpendAll)labels.push(`全部憤怒 ${rageValue(unit)}`);
    for(const[key,cost]of Object.entries(resourceCosts(skill))){const rule=extraResourceRules(unit)[key]||{},prefix=String(rule.costMode||"").toUpperCase()==="DRAIN"?"-":"";labels.push(`${resourceLabelFor(key,rule)} ${prefix}${cost}`);}
    const recipe=alchemyRecipe(unit,skill);
    if(recipe?.valid&&recipe.mode==='TERRAIN')labels.push('煉成紋路 3/3');
    if(recipe?.material){
      const item=recipe.material,quality=item.quality==='HIGH'?'高品質':'普通';
      const name={HERB:'草本',WOOD:'木質',MINERAL:'礦質',CRYSTAL_SAND:'晶砂'}[item.kind]||item.kind;
      labels.push(`${quality}${name}${item.quality==='HIGH'?`・${item.affinity}`:''} ×${item.amount}`);
    }
    return labels.length?labels.join(" / "):"無消耗";
  }
  function applyResourceScaling(unit,skill,environmentState=null){
    // Month phase is ENVIRONMENT DATA, never a consumable resource.
    // Preserve all existing resource-scaling logic below this phase multiplier.
    skill=skillForUnit(unit,skill);
    // Worker binds a fresh map for each room command; local play binds the
    // unit to its map at creation. Terrain modifiers are shared with initiative.
    skill=globalThis.TacticalEngine?.applyTerrainSkillModifiers?.(unit?._runtimeMap??currentWorld()?.map,unit,skill)||skill;
    if(!skill||skill._resourceScaled)return skill;
    const moon=environmentState??currentWorld()?.environmentState??unit?._runtimeEnvironmentState??
      globalThis.CardTacticsRuntime?.getEnvironmentState?.()??null;
    if(skill.moonPhaseBonus&&moon?.timeOfDay==='NIGHT'&&moon?.moonlight===skill.moonPhaseBonus){
      const bonus=Number(skill.moonPhaseMultiplier||1.25);
      skill={...skill,power:Number(skill.power||0)*bonus};
    }
    let multiplier=1;
    if(moon?.timeOfDay==="NIGHT"&&Number(skill.power)>0){
      const illumination=Number(globalThis.EnvironmentEngine?.moonPhaseState?.(moon)?.illumination||0);
      for(const passive of globalThis.SkillDatabase?.passiveList?.(unit.character?.passives||[])||[]){
        const rule=passive.moonPower;
        if(rule&&(!rule.skillId||skill.id===rule.skillId))multiplier*=1+Math.max(0,Number(rule.maxRatio)||0)*illumination;
      }
    }
    const feralBonus=feralityBonus(unit,skill);
    if(feralBonus>0)multiplier*=1+feralBonus;
    const rageSnapshot=rageUser(unit)?rageValue(unit):null;
    if(rageSnapshot!==null&&skill?.attackType&&Number(skill.power||0)>0){
      const maximum=Math.max(1,Number(unit.resources?.rage?.max||100));
      // Rage increases skill power by at most the canonical profile's bonus.
      // This also applies to basic attacks; execution threshold is unchanged.
      const maxBonus=Number(rageRules(unit)?.attackPowerBonusMaxRatio??0);
      multiplier*=1+Math.max(0,maxBonus)*(Math.max(0,Math.min(maximum,rageSnapshot))/maximum);
      skill={...skill,rageSnapshot};
    }
    if(skill.category==="MAGIC"||skill.attackType==="MAGIC"){
      syncResources(unit);
      for(const[key,rule]of Object.entries(extraResourceRules(unit))){
        const scaling=rule?.magicScaling;if(!scaling)continue;const state=unit.resources?.[key],max=Math.max(0,Number(state?.max||0));if(max<=0)continue;
        const depleted=1-Math.max(0,Math.min(1,Number(state.value||0)/max));multiplier*=1+depleted*Math.max(0,Number(scaling.maxBonus||0));
      }
    }
    if(skill.forestSoulRelease===true&&forestSoulUser(unit)){
      const soul=forestSoulValue(unit);
      // The approved diminishing formula operates on accumulated soul, not
      // live plant count at the target. Captured BEFORE consumeSkill.
      multiplier*=1+soul/(soul+3);
      return{...skill,power:Number(skill.power||0)*multiplier,
        _resourceScaled:true,forestSoulSpent:soul,resourcePowerMultiplier:multiplier};
    }
    if(multiplier===1)return{...skill,_resourceScaled:true,resourcePowerMultiplier:1};
    return{...skill,power:Number(skill.power||0)*multiplier,_resourceScaled:true,resourcePowerMultiplier:multiplier};
  }
  function targetType(skill){return skill?.targetType||"SINGLE"}
  function getLiveUnit(id){return liveUnits.get(id)||null}
  function knownUnits(){return [...liveUnits.values()]}
  function rotateFacing(id,steps=1){const unit=getLiveUnit(id);if(!unit?.alive)return null;return TacticalEngine.rotateFacing(unit,steps)}
  function setFacing(id,facing){const unit=getLiveUnit(id);if(!unit?.alive)return null;return TacticalEngine.setFacing(unit,facing)}
  function flightControl(id){
    const unit=getLiveUnit(id);if(!unit?.alive||!globalThis.VerticalMobilityEngine?.flightAltitudeRange)return null;
    const tile=unit._runtimeMap?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y)||null,range=VerticalMobilityEngine.flightAltitudeRange(unit);
    if(!tile||!range)return null;const state=VerticalMobilityEngine.describe(unit,tile);return{...range,altitude:Number(state.flightAltitude||0),mode:state.mode};
  }
  function adjustFlightAltitude(id,steps=1){
    const unit=getLiveUnit(id);if(!unit?.alive||!globalThis.VerticalMobilityEngine?.adjustFlightAltitude)return null;
    const world=currentWorld(),map=world?.map||unit._runtimeMap;
    const tile=globalThis.TacticalEngine?.tile?.(map,unit.x,unit.y)||null;if(!tile)return null;
    const units=Array.isArray(world?.units)?world.units:knownUnits();
    const result=VerticalMobilityEngine.adjustFlightAltitude(unit,tile,steps,{map,units});return result?.ok?result.state:null;
  }
  function diveControl(id){
    const unit=getLiveUnit(id),vertical=globalThis.VerticalMobilityEngine;
    if(!unit?.alive||!vertical?.capabilities?.(unit)?.canDive)return null;
    const tile=unit._runtimeMap?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y)||null;
    if(!tile||vertical.waterDepth(tile)<=0)return null;
    const state=vertical.describe(unit,tile);
    return {mode:state.mode,depth:state.depth,maxDepth:state.waterDepth,
      canDive:state.mode!=="DIVING"&&vertical.canSwimAt(unit,tile),
      canSurface:state.mode==="DIVING"};
  }
  function adjustDiveMode(id,steps){
    if(![-1,1].includes(steps))return null;
    const unit=getLiveUnit(id),control=diveControl(id),vertical=globalThis.VerticalMobilityEngine;
    if(!unit||!control||(steps<0?!control.canDive:!control.canSurface))return null;
    const tile=unit._runtimeMap?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y)||null;
    const desired=steps<0?"DIVING":"SWIMMING";
    const result=vertical.setMode(unit,tile,desired);
    return result?.ok&&result.state?.mode===desired?result.state:null;
  }
  function cargoProfile(unit){return unit?.character?.cargo||null}
  function cargoList(unit){return[...(unit?.cargo||[])]}
  function canLoadCargo(unit,payload){
    const profile=cargoProfile(unit);if(!profile||!payload)return false;
    const capacity=Math.max(0,Number(profile.capacity||0));if((unit.cargo||[]).length>=capacity)return false;
    const type=String(payload.type||payload.kind||"").toUpperCase(),allowed=(profile.payloadTypes||[]).map(value=>String(value).toUpperCase());
    return !allowed.length||allowed.includes(type);
  }
  function loadCargo(unit,payload){if(!canLoadCargo(unit,payload))return false;unit.cargo??=[];unit.cargo.push(payload);return true}
  function unloadCargo(unit,payloadId=null){if(!unit?.cargo?.length)return null;const index=payloadId==null?0:unit.cargo.findIndex(payload=>payload?.id===payloadId);if(index<0)return null;return unit.cargo.splice(index,1)[0]||null}
  function transferCargo(from,to,payloadId=null){
    if(!from?.alive||!to?.alive)return false;const index=payloadId==null?0:(from.cargo||[]).findIndex(payload=>payload?.id===payloadId);
    if(index<0||!from?.cargo?.[index]||!canLoadCargo(to,from.cargo[index]))return false;
    const payload=from.cargo.splice(index,1)[0];to.cargo??=[];to.cargo.push(payload);return true;
  }
  return Object.freeze({currentForm,formSpec,skillIdsForUnit,canShiftForm,shiftForm,alchemyRecipe,alchemyAffordable,astralPowerUser,astralPowerValue,gainAstralPower,rageUser,rageValue,changeRage,onRageDamage,onRageForcedLanding,onRageDefeat,feralityUser,feralityValue,changeFerality,feralityBonus,onFeralityContact,onFeralityEvade,onFeralityKill,startFeralRampage,onFeralityRoundStart,forestSoulValue,forestSoulFull,forestSoulMagicPower,forestSoulPlantAmount,syncForestSouls,drainMana,knownUnits,changeHolyPower,faithUser,faithValue,changeFaith,criticalManaRefund,bloodUser,bloodValue,changeBlood,reconcileBlood,beginBloodTransaction,endBloodTransaction,attackEnhancement,isBloodMemory,bloodMemoryCost,skillForUnit,MANA_BASE,MANA_INT_FACTOR,MANA_WIL_FACTOR,changeResource,sanityMisfireChance,rollSanityMisfire,sanityBacklashRefund,humidityValue,changeHumidity,advanceHumidity,humidityMdefBonus,skillManaCost,maxManaFromAttributes,maxMana,syncMana,restoreMana,manaCost,extraResourceRules,syncResources,resourceSnapshot,resourceCosts,createSkillResources,resolveCharacter,create,createFromCard,syncLiveRoster,reconcileCompanions,despawnCompanionsForOwner,living,turnActors,resetActions,allFinished,resourceFor,canUseSkill,consumeSkill,resourceLabel,applyResourceScaling,targetType,getLiveUnit,rotateFacing,setFacing,flightControl,adjustFlightAltitude,diveControl,adjustDiveMode,cargoProfile,cargoList,canLoadCargo,loadCargo,unloadCargo,transferCargo});
}
export const UnitRuntimeEngine=createUnitRuntimeEngine();
globalThis.UnitRuntimeEngine=UnitRuntimeEngine;
