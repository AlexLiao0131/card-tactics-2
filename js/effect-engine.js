import {BossEncounter,MonsterDatabase} from "./monster-database.js";
// Support raises less threat than the same confirmed HP damage.
const COOP_SUPPORT_THREAT_WEIGHT=.5;
// Execution capability is declared by the owning effect engine, not separately
// in the PVP adapter. This subset is safe for single-target synchronous casts;
// new effect types must first have a real EffectEngine.apply handler.
const STANDALONE_DIRECT_EFFECT_TYPES=new Set([
  'HEAL','HP_TRANSFER','SHIELD','RESTORE_MANA','HEAL_OVER_TIME','DISPEL','DISPEL_POSITIVE',
  'BUFF','ATTRIBUTE_OVERRIDE','ATTRIBUTE_MODIFIER',
  'DAMAGE_OVER_TIME' // EffectEngine.apply and tick both own this status lifecycle.
]);
export function isStandaloneDirectEffectType(type){
  return typeof type==='string'&&STANDALONE_DIRECT_EFFECT_TYPES.has(type);
}
// Channel capability is owned by the canonical effect engine, not by a PvP
// skill-ID list. A new channel type is enabled only after EffectEngine.apply()
// and tick() both support it with an explicit validated contract.
export function isSupportedChannelRule(rule){
  if(!rule||!['HEALING_CHANNEL','SONG_CHANNEL'].includes(rule.type)||
    typeof rule.id!=='string'||!rule.id.length||
    !Number.isFinite(Number(rule.radius))||!Number.isFinite(Number(rule.duration))||
    Number(rule.duration)<1)return false;
  if(rule.type==='HEALING_CHANNEL')return Number.isFinite(Number(rule.amount));
  return Array.isArray(rule.allyEffects)&&rule.allyEffects.length>0&&
    (!rule.enemyEffects||Array.isArray(rule.enemyEffects));
}

export function createEffectEngine({random=()=>Math.random(),sanctuaryProtects=null,magicBarrierProtects=null,cooperativeThreat=null}={}) {
  // Browser defaults to its current battle field; the Worker supplies the
  // room-owned field state instead of reading an unrelated browser runtime.
  const underSanctuary=unit=>typeof sanctuaryProtects==='function'
    ?sanctuaryProtects(unit):!!globalThis.CardTacticsRuntime?.sanctuaryProtects?.(unit);
  const underMagicBarrier=(unit,source,targetCell)=>typeof magicBarrierProtects==='function'
    ?magicBarrierProtects(unit,source,targetCell):!!globalThis.CardTacticsRuntime?.magicBarrierProtects?.(unit,source,targetCell);
  function threatMonster(unit){return !!(unit?.alive&&unit.team==='N'&&!unit.controlOverride&&!unit.hallucination&&
    (unit.boss||MonsterDatabase.get(unit.monsterId)));}
  const clone=v=>JSON.parse(JSON.stringify(v));
  const relation=(source,target)=>source?.id===target?.id?"SELF":source?.team===target?.team?"ALLY":"ENEMY";
  const traits=unit=>new Set([...(unit?.character?.traits||[]),...(unit?.character?.race?[unit.character.race]:[])]);
  const hasTrait=(unit,trait)=>traits(unit).has(trait);
  function state(unit){
    if(!unit.effects)unit.effects=[];
    if(!unit.grantedSkills)unit.grantedSkills=[];
    return unit.effects;
  }
  // Fire potion is a normal, dispellable two-turn alchemy BUFF; it never
  // creates a second defense meter or bypasses the authoritative effect list.
  function activeFirePotion(unit){return state(unit).some(e=>e?.type==='BUFF'&&
    e?.id==='ALCH_ARMOR_FIRE'&&e.fireWard===true&&
    (e.remaining==null||Number(e.remaining)>0));}
  function isBurnStatus(e){
    if(e?.type!=='DAMAGE_OVER_TIME')return false;
    const id=String(e.id||'').toUpperCase();
    return id==='BURN'||id.endsWith('_BURN')||e.element==='FIRE';
  }
  // Alchemical elemental wards are ordinary dispellable BUFF effects. They do
  // not create parallel resistance meters or apply to untyped magic attacks.
  function activeAlchemyBuffs(target){return state(target).filter(e=>e?.type==='BUFF'&&
    e.classification==='POSITIVE'&&(e.remaining==null||Number(e.remaining)>0));}
  function matchesNamedStatus(effect,id){
    const name=String(id||'').toUpperCase(),eid=String(effect?.id||'').toUpperCase(),
      type=String(effect?.type||'').toUpperCase();
    return name==='BURN'?isBurnStatus(effect):name===eid||name===type;
  }
  function elementalWard(target,damageType){
    const kind=String(damageType||'').toUpperCase();
    return activeAlchemyBuffs(target).find(e=>Array.isArray(e.elementWards)&&
      e.elementWards.includes(kind))||null;
  }
  function negativeStatusWard(target,effect){
    if(effect?.classification!=='NEGATIVE')return null;
    return activeAlchemyBuffs(target).find(e=>Array.isArray(e.statusWards)&&
      e.statusWards.some(id=>matchesNamedStatus(effect,id)))||null;
  }
  function maxHp(unit){return Math.max(1,Number(unit?.character?.combat?.hp||unit?.hp||1));}
  // Aid is awarded only by successful authoritative healing/dispel receipts.
  // Card spells, periodic ticks and unrelated heals never carry this authored receipt.
  function rewardResolvedAid(source,target,effect,amount){
    if(!source?.alive||!target?.alive||source.team!==target.team||!effect?.aidReceipt||!(amount>0))return;
    for(const passive of globalThis.SkillDatabase?.passiveList?.(target.character?.passives||[])||[]){
      for(const rule of passive.aidReceiveRules||[]){
        if(rule.receipt!==effect.aidReceipt||!rule.types?.includes(effect.type)||
           rule.sourceCharacterId!==source.character?.id||
           rule.requiresEffect&&!hasEffect(target,rule.requiresEffect)||
           rule.unlessEffects?.some(id=>hasEffect(target,id)))continue;
        const granted={...rule.effect};
        if(granted.nextAttackInherentMagic)granted.nextAttackInherentMagic={...granted.nextAttackInherentMagic,matkSnapshot:Number(source.character.combat?.matk||0)};
        const result=apply({source,target,effect:granted});
        if(result?.applied&&rule.consumeEffect)removeEffectById(target,rule.consumeEffect);
      }
    }
  }
  function heal(unit,amount,source=null){
    const before=unit.hp;
    unit.hp=Math.min(maxHp(unit),unit.hp+Math.max(0,Math.round(Number(amount||0))));
    const restored=unit.hp-before;
    if(cooperativeThreat&&restored>0&&source?.alive&&source.team==='P'&&unit.team==='P'){
      const {map,units,environmentState}=cooperativeThreat(), tactical=globalThis.TacticalEngine;
      if(map&&tactical)for(const enemy of units||[]){
        if(!threatMonster(enemy)||!(enemy.currentThreatTargetId===unit.id||BossEncounter.threat(enemy,unit)>0)||
           !tactical.canSee(map,enemy,source,environmentState)||
           !tactical.actorCanTrackTarget(map,units,enemy,source,environmentState,{map,units,environmentState}))continue;
        BossEncounter.recordThreat(enemy,source,restored*COOP_SUPPORT_THREAT_WEIGHT,'HEAL');
      }
    }
    return restored;
  }
  function recordAllyInterception(monster,guardian,redirectedHp){
    if(cooperativeThreat&&threatMonster(monster)&&guardian?.team==='P')
      BossEncounter.recordThreat(monster,guardian,redirectedHp*COOP_SUPPORT_THREAT_WEIGHT,'GUARD');
  }
  function saintHealing({source,target,amount,overflowShield=null,skill=null,critical=false}={}){
    const requested=Math.max(0,Math.round(Number(amount||0)*(critical?1.5:1)));
    const restored=heal(target,requested,source),overheal=Math.max(0,requested-restored);
    if(restored&&source?.alive)globalThis.UnitRuntimeEngine?.changeFaith?.(source,restored);
    let shieldGranted=0;
    if(overheal&&overflowShield){
      const existing=state(target).find(e=>e.type==="SHIELD"&&e.id===overflowShield.id);
      if(existing){if(overheal>Number(existing.shieldHp||0)){existing.shieldHp=overheal;existing.maxShieldHp=Math.max(Number(existing.maxShieldHp||0),overheal);shieldGranted=overheal;} }
      else {addEffect(target,{type:"SHIELD",id:overflowShield.id,name:overflowShield.name,classification:"POSITIVE",shieldHp:overheal,maxShieldHp:overheal,overhealSourceId:source?.id||null,overhealAbsorbed:0,overhealShield:true},source);shieldGranted=overheal;}
    }
    if(restored)globalThis.UnitAnimationEngine?.emitHealingOverTime?.(target,restored,{critical,skillId:skill?.id||"saint_hero_heal"});
    return{applied:true,type:"HEAL",amount:restored,requested,overheal,shieldGranted,critical};
  }
  function hasEffect(unit,id){return state(unit).some(effect=>effect.id===id||effect.type===id)}
  function isInvulnerable(unit){return !!unit?.alive&&state(unit).some(effect=>effect.invulnerable===true);}
  function linkedGuardian(target,units=[]){
    const link=state(target).find(e=>e.type==="HP_LINK"&&e.sourceUnitId);
    if(!link)return null;
    const guardian=(units||[]).find(u=>u.id===link.sourceUnitId)||globalThis.UnitRuntimeEngine?.getLiveUnit?.(link.sourceUnitId);
    return guardian?.alive&&guardian.team===target.team?guardian:null;
  }
  function vengeanceRule(unit){return globalThis.SkillDatabase?.passiveList?.(unit?.character?.passives||[]).find(p=>p?.seal)?.seal||null;}
  function markVengeance(protectedUnit,attacker,interceptor=null){
    if(!attacker?.alive)return false;
    const candidates=[protectedUnit,interceptor,linkedGuardian(protectedUnit)].filter(Boolean);
    const owner=candidates.find(u=>u.alive&&u.team!==attacker.team&&vengeanceRule(u));
    if(!owner)return false;
    const rule=vengeanceRule(owner),id=`${rule.id}:${owner.id}`;
    const result=apply({source:owner,target:attacker,effect:{type:"VENGEANCE_SEAL",id,name:"復仇聖印",classification:"NEGATIVE",duration:rule.duration,ownerId:owner.id}});
    return result?.applied===true;
  }
  function vengeanceMultiplier(attacker,target){
    if(!attacker?.alive||!target?.alive)return 1;
    const rule=vengeanceRule(attacker);
    return rule&&state(target).some(e=>e.type==="VENGEANCE_SEAL"&&e.ownerId===attacker.id)?Number(rule.damageMultiplier||1):1;
  }
  function consumeVengeance(attacker,target){
    const rule=vengeanceRule(attacker);
    if(!rule)return false;
    const before=state(target).length;
    target.effects=state(target).filter(e=>!(e.type==="VENGEANCE_SEAL"&&e.ownerId===attacker.id));
    if(before!==target.effects.length)syncModifiers(target);
    return before!==target.effects.length;
  }
  function shieldHp(unit){return state(unit).filter(effect=>effect.type==="SHIELD").reduce((sum,effect)=>sum+Math.max(0,Number(effect.shieldHp||0)),0)}
  // The single HP-loss result owns shield absorption and blood gain. Presentation must never create damage twice.
  function resolveIncomingDamage(unit,amount,{kind="EXTERNAL",source=null}={}){
    let remaining=Math.max(0,Math.round(Number(amount||0))),absorbed=0,bloodAbsorbed=0;
    if(!unit||remaining<=0)return{damage:remaining,absorbed,bloodAbsorbed,shieldHp:shieldHp(unit)};
    for(const effect of state(unit)){
      if(effect.type!=="SHIELD"||remaining<=0||(kind==="INTERNAL"&&effect.overhealShield))continue;
      const available=Math.max(0,Number(effect.shieldHp||0));if(available<=0)continue;
      const blocked=Math.min(available,remaining);effect.shieldHp=available-blocked;remaining-=blocked;absorbed+=blocked;
      if(blocked>0&&cooperativeThreat&&threatMonster(source)&&unit.team==='P'){
        const sourceId=effect.overhealSourceId||effect.sourceUnitId;
        const caster=sourceId&&cooperativeThreat().units?.find(actor=>actor.id===sourceId);
        if(caster?.team==='P')BossEncounter.recordThreat(source,caster,blocked*COOP_SUPPORT_THREAT_WEIGHT,'SHIELD');
      }
      if(effect.overhealShield){
        effect.overhealAbsorbed=Number(effect.overhealAbsorbed||0)+blocked;
        if(effect.shieldHp<=0){
          const caster=globalThis.UnitRuntimeEngine?.getLiveUnit?.(effect.overhealSourceId||effect.sourceUnitId);
          if(caster)UnitRuntimeEngine.changeFaith(caster,effect.overhealAbsorbed);
        }
      }
    }
    unit.effects=state(unit).filter(effect=>effect.type!=="SHIELD"||Number(effect.shieldHp||0)>0);
    const runtime=globalThis.UnitRuntimeEngine;
    if(kind!=="INTERNAL"&&remaining>0&&unit._bloodAwakened&&runtime?.bloodUser?.(unit)){
      bloodAbsorbed=Math.min(remaining,runtime.bloodValue(unit));
      runtime.changeBlood(unit,-bloodAbsorbed);remaining-=bloodAbsorbed;absorbed+=bloodAbsorbed;
    }
    return{damage:remaining,absorbed,bloodAbsorbed,shieldHp:shieldHp(unit)};
  }
  function elementalContact(target,{element,source=null,map=null,environmentState=null,random:roll=random}={}){
    if(!target?.alive||Number(target.hp)<=0||!element||state(target).some(isBurnStatus))return null;
    const rules=(globalThis.SkillDatabase?.passiveList?.(target.character?.passives)||[]).map(p=>p.elementIgnition).filter(Boolean);
    for(const rule of rules){
      let chance=Number(rule[element]||0);if(chance<=0)continue;
      const worldMap=map||target._runtimeMap,tiles=globalThis.TacticalEngine?.occupiedCells?.(target)||[target];
      const wet=globalThis.EnvironmentEngine?.isRain?.(environmentState)||tiles.some(p=>{const t=worldMap?.tiles?.find(t=>t.x===p.x&&t.y===p.y);const hydrology=globalThis.HydrologyEngine,capacity=hydrology?.soilCapacity?.(t)||0;return Number(t?.waterDepth||0)>0||capacity>0&&(hydrology.soilMoisture(t)/capacity)>.5;});
      if(wet)chance*=Number(rule.wetMultiplier??1);
      if(chance<1&&roll()>=chance)continue;
      const result=apply({source:source||target,target,effect:{type:"DAMAGE_OVER_TIME",id:"BURN",name:"燃燒",classification:"NEGATIVE",element:"FIRE",amount:Number(rule.amount),duration:Number(rule.duration)}});
      if(result?.applied)return result;
    }
    return null;
  }
  function applyDamage(target,amount,{source=null,kind="EXTERNAL",charge="DIRECT",damageType="PHYSICAL",unresistable=false,map=null,environmentState=null,targetCell=null}={}){
    const hpBefore=Math.max(0,Number(target?.hp||0));
    if(!target||!target.alive)return{damage:0,absorbed:0,bloodAbsorbed:0,hpLoss:0};
    if(isInvulnerable(target))return{damage:0,absorbed:Math.max(0,Math.round(Number(amount||0))),bloodAbsorbed:0,hpLoss:0,shieldHp:shieldHp(target),invulnerable:true};
    // Environmental fire uses an explicit FIRE damage type. The potion blocks
    // fire contact without affecting unrelated physical, ice or thunder hits.
    if(damageType==='FIRE'&&kind!=='INTERNAL'&&activeFirePotion(target))
      return{damage:0,absorbed:Math.max(0,Math.round(Number(amount||0))),bloodAbsorbed:0,hpLoss:0,shieldHp:shieldHp(target),fireWard:true};
    const elementalProtection=kind!=='INTERNAL'?elementalWard(target,damageType):null;
    if(elementalProtection)return{damage:0,absorbed:Math.max(0,Math.round(Number(amount||0))),
      bloodAbsorbed:0,hpLoss:0,shieldHp:shieldHp(target),elementWard:elementalProtection.id};
    if(damageType==="MAGIC"&&kind!=="INTERNAL"&&underMagicBarrier(target,source,targetCell))
      return{damage:0,absorbed:Math.max(0,Math.round(Number(amount||0))),bloodAbsorbed:0,hpLoss:0,shieldHp:shieldHp(target),magicBarrierImmune:true};
    if(damageType==="MAGIC"&&kind!=="INTERNAL"&&underSanctuary(target))
      return{damage:0,absorbed:Math.max(0,Math.round(Number(amount||0))),bloodAbsorbed:0,hpLoss:0,shieldHp:shieldHp(target),sanctuaryImmune:true};
    // Direct combat has already applied the element rule in BattleEngine.
    // Explicit environmental FIRE/THUNDER is raw and must apply it once here.
    if(kind!=="INTERNAL"&&!unresistable&&["FIRE","THUNDER"].includes(damageType)){
      const rules=(globalThis.SkillDatabase?.passiveList?.(target.character?.passives)||[]).flatMap(p=>p.damageTakenRules||[]);
      for(const rule of rules)if(rule.elements?.includes(damageType)&&!rule.attackTypes&&!rule.attackClass)amount*=Number(rule.multiplier??1);
    }
    const cloak=damageType==="MAGIC"&&kind!=="INTERNAL"
      ?globalThis.UnitTraitEngine?.resistMagic?.(target,amount,{random,unresistable})
      :null;
    const shield=resolveIncomingDamage(target,cloak?cloak.damage:amount,{kind,source});
    if(cloak?.blocked)shield.absorbed+=cloak.blocked;
    target.hp=Math.max(Math.min(hpBefore,Number(target.campaignHpFloor)||0),hpBefore-shield.damage);
    const hpLoss=hpBefore-target.hp;
    // Humidity responds to real HP loss from magic, after all shields and immunity.
    if(hpLoss>0&&damageType==="MAGIC"&&kind!=="INTERNAL")
      globalThis.UnitRuntimeEngine?.changeHumidity?.(target,-Math.min(15,Math.round(hpLoss*.10)));
    if(hpLoss&&source?.alive&&source.team!==target.team)globalThis.UnitRuntimeEngine?.changeFaith?.(source,-hpLoss);
    if(source?.alive&&source.team!==target.team&&globalThis.UnitRuntimeEngine?.bloodUser?.(source)&&hpLoss>0){
      const credit=charge==="BLEED"?hpLoss/2:charge==="DIRECT"?hpLoss:0;
      if(credit>0)UnitRuntimeEngine.changeBlood(source,credit);
    }
    if(hpLoss>0)globalThis.UnitRuntimeEngine?.onRageDamage?.(source,target,hpLoss,{charge,kind});
    if(hpLoss>0&&kind!=="INTERNAL"&&["FIRE","THUNDER"].includes(damageType))elementalContact(target,{element:damageType,source,map,environmentState});
    const bossChange=target.boss&&hpLoss>0?BossEncounter.recordHit(target,source,hpLoss,{targetCell,direct:kind!=="INTERNAL"&&charge==="DIRECT",countThreat:!cooperativeThreat}):null;
    if(cooperativeThreat&&threatMonster(target)&&source?.team==='P')BossEncounter.recordThreat(target,source,hpLoss,'DAMAGE');
    return{...shield,hpLoss,damage:hpLoss,...(bossChange&&(bossChange.broken||bossChange.phase)?{bossChange}:{})};
  }
  function damage(unit,amount,options){const result=applyDamage(unit,amount,options);if(unit?.hp<=0)unit.alive=false;return result.hpLoss;}
  function bloodBurstCenters(source,units,skill=globalThis.SkillDatabase?.get?.("seraphina_blood_burst"),world=null){
    // The caller may supply the authoritative map and climate explicitly.
    // Durable Objects do not persist unit._runtimeMap, and its absence must
    // never silently reveal concealed units to a player.
    const map=world?.map??source?._runtimeMap??globalThis.CardTacticsRuntime?.getBattleMap?.()??null;
    const environmentState=world?.environmentState??globalThis.CardTacticsRuntime?.getEnvironmentState?.()??null;
    const max=Math.max(0,Number(skill?.range?.max||0));
    return(units||[]).filter(target=>target?.alive&&target.team!==source?.team&&
      Math.abs(target.x-source.x)+Math.abs(target.y-source.y)<=max&&hasEffect(target,"BLEEDING")&&
      (!map||!globalThis.TacticalEngine?.teamCanSee||
        TacticalEngine.teamCanSee(map,units,source.team,target,environmentState)));
  }
  function targetMatches(source,target,filter={}){
    if(filter.relation&&filter.relation!==relation(source,target))return false;
    if(filter.faction&&target?.character?.faction!==filter.faction)return false;
    if(filter.trait&&!hasTrait(target,filter.trait))return false;
    if(filter.notTrait&&hasTrait(target,filter.notTrait))return false;
    return true;
  }
  // Positive buffs are real EffectEngine instances. Enumerate only identities
  // which can be selected exactly and revalidated on the authoritative state.
  function positiveBuffChoices(target){
    const seen=new Set(),out=[];
    for(const entry of state(target)){
      if(entry.classification!=="POSITIVE"||entry.undispellable===true||typeof entry.id!=="string"||!entry.id||seen.has(entry.id))continue;
      seen.add(entry.id);out.push({id:entry.id,name:entry.name||entry.id,type:entry.type});
    }
    return out;
  }
  function rewardDispel(source){
    if(!source?.character)return 0;
    const refund=SkillDatabase.passiveList(source.character.passives||[])
      .reduce((sum,passive)=>Math.max(sum,Math.max(0,Number(passive.dispelManaRefund||0))),0);
    return refund>0?(globalThis.UnitRuntimeEngine?.restoreMana?.(source,refund)||0):0;
  }
  function dispelPositive(source,target,id,team=source?.team){
    if(team==null||!target?.alive||team===target.team||typeof id!=="string"||!id)
      return{applied:false,reason:"INVALID_POSITIVE_DISPEL_TARGET"};
    const candidates=state(target).filter(e=>e.classification==="POSITIVE"&&e.undispellable!==true&&e.id===id);
    // An explicit instance key is required. Never guess the first buff.
    if(candidates.length!==1)return{applied:false,reason:"POSITIVE_BUFF_NOT_FOUND"};
    const entry=candidates[0];
    target.effects=state(target).filter(e=>e!==entry);
    syncModifiers(target);
    return{applied:true,type:"DISPEL_POSITIVE",removed:1,removedId:entry.id,
      removedName:entry.name||entry.id,refundedMana:rewardDispel(source)};
  }
  // Once-per-action crowd control. Do not decrement at global round ticks:
  // a unit hit after acting must still forfeit its next legal action only.
  function consumeActionSkip(unit){
    const pending=state(unit).find(effect=>effect.type==="STUN"&&effect.classification==="NEGATIVE");
    if(!pending)return false;
    removeEffectById(unit,pending.id,{type:"STUN"});
    return true;
  }
  // Pursuit is a source-bound control, not a lasting debuff when its lure is gone.
  // Run on the authoritative roster (not filtered visibility projections).
  const isPursuit=effect=>effect?.classification==="NEGATIVE"&&effect.control?.type==="PURSUIT_SOURCE";
  function releasePursuitSource(units,sourceId){
    let removed=0;
    for(const unit of units||[]){
      if(!unit?.effects?.some(e=>(isPursuit(e)||e.sourceBound===true)&&e.sourceUnitId===sourceId))continue;
      const before=unit.effects.length;
      unit.effects=unit.effects.filter(e=>!((isPursuit(e)||e.sourceBound===true)&&e.sourceUnitId===sourceId));
      removed+=before-unit.effects.length;syncModifiers(unit);
    }
    return removed;
  }
  function reconcilePursuitSources(units){
    const roster=units||[],liveIds=new Set(roster.filter(u=>u?.alive).map(u=>u.id));
    let removed=0;
    for(const unit of roster){
      if(!unit?.effects?.some(e=>(isPursuit(e)||e.sourceBound===true)&&!liveIds.has(e.sourceUnitId)))continue;
      const before=unit.effects.length;
      unit.effects=unit.effects.filter(e=>!(isPursuit(e)||e.sourceBound===true)||liveIds.has(e.sourceUnitId));
      removed+=before-unit.effects.length;syncModifiers(unit);
    }
    return removed;
  }
  function activePursuit(unit,units=null,map=unit?._runtimeMap){
    return (unit?.effects||[]).find(e=>isPursuit(e)&&(e.remaining==null||Number(e.remaining)>0)&&
      (units?units.some(source=>source?.alive&&source.id===e.sourceUnitId):
        // Read-only projected combat: keep unknown sources unless authority reconciled them;
        // a known dead source can never constrain targeting.
        (()=>{
          const source=globalThis.UnitRuntimeEngine?.getLiveUnit?.(e.sourceUnitId);
          return !(source?.alive===false&&(!map||source._runtimeMap===map));
        })()))||null;
  }
  // Exact status removal: water cannot dispel unrelated negative effects.
  function removeEffectById(target,id,{type=null}={}){
    if(!target?.effects?.length)return 0;
    const before=target.effects.length;
    target.effects=target.effects.filter(effect=>!(effect.id===id&&(type===null||effect.type===type)));
    const removed=before-target.effects.length;
    if(removed)syncModifiers(target);
    return removed;
  }
  // BURN remains a normal EffectEngine DOT. The shared EnvironmentEngine
  // fire-heat budget is authoritative for both unit and terrain fires; no
  // separate burning temperature or duplicate per-unit heat system.
  function exchangeWaterBurn(target,volume,{source=null,pulseKey=null}={}){
    const incoming=Math.max(0,Number(volume||0));
    if(!target?.alive||incoming<=0)return{incomingWater:incoming,evaporatedWater:0,remainingWater:incoming,extinguished:0};
    let remaining=incoming,evaporated=0,extinguished=0;
    for(const effect of [...state(target)]){
      if(remaining<=0)break;
      if(effect.id!=="BURN"||effect.type!=="DAMAGE_OVER_TIME")continue;
      // One ambient water exposure per actual climate pulse and source.
      // Distinct direct skill hits have no pulse key and remain independently real.
      if(source&&pulseKey!=null&&effect.wetExposureStamps?.[source]===pulseKey)continue;
      const heat=globalThis.EnvironmentEngine?.fireHeatReserve?.(effect);
      if(!Number.isFinite(heat))continue;
      const vaporized=Math.min(heat,remaining);
      effect.thermalWaterReserve=Math.max(0,heat-vaporized);
      if(source&&pulseKey!=null){effect.wetExposureStamps??={};effect.wetExposureStamps[source]=pulseKey;}
      evaporated+=vaporized;remaining-=vaporized;
      if(effect.thermalWaterReserve<=(globalThis.HydrologyEngine?.EPSILON??0))
        extinguished+=removeEffectById(target,effect.id,{type:effect.type});
    }
    return{incomingWater:incoming,evaporatedWater:evaporated,remainingWater:remaining,extinguished};
  }
  function removeNegative(target,statusIds=null){
    const before=state(target).length;
    const filtered=Array.isArray(statusIds)?statusIds.map(id=>String(id).toUpperCase()):null;
    target.effects=target.effects.filter(e=>e.classification!=="NEGATIVE"||
      (filtered&&!filtered.some(id=>matchesNamedStatus(e,id))));
    return before-target.effects.length;
  }
  function consumeNegativeEffectGuard(target,effect){
    if(effect?.classification!=="NEGATIVE"||["DAMAGE","MAGIC_DAMAGE","DRAIN"].includes(effect?.type))return null;
    if(isInvulnerable(target))return{id:"HOLY_SHIELD",name:"聖盾"};
    if(underSanctuary(target))return{id:"SAINT_SANCTUARY_WARD",name:"聖域・庇護"};
    const guard=state(target).find(e=>e.classification==="POSITIVE"&&Number(e?.negativeEffectGuard?.charges||0)>0);
    if(!guard)return null;
    guard.negativeEffectGuard.charges=Math.max(0,Number(guard.negativeEffectGuard.charges||0)-1);
    if(guard.negativeEffectGuard.charges<=0)target.effects=state(target).filter(e=>e!==guard);
    syncModifiers(target);
    return guard;
  }
  function syncModifiers(unit){
    if(!unit?.character)return;
    if(!unit._effectBaseCombat)unit._effectBaseCombat=clone(unit.character.combat||{});
    if(!unit._effectBaseAttributes)unit._effectBaseAttributes=clone(unit.character.attributes||{});
    if(!unit._effectBaseModifiers)unit._effectBaseModifiers=clone(unit.character.modifiers||{});
    unit.character.combat=clone(unit._effectBaseCombat);
    unit.character.attributes=clone(unit._effectBaseAttributes);
    unit.character.modifiers=clone(unit._effectBaseModifiers);
    let damageTakenMultiplier=1,damageDealtMultiplier=1,guardMultiplier=1,moveEffectDelta=0;
    let powerMultiplier=Number(unit.character.modifiers.powerMultiplier??1),hasPowerMultiplier=unit.character.modifiers.powerMultiplier!=null;
    let waterMagicPowerMultiplier=1,maxHpMultiplier=unit.boss?.healthScale??1;const combatStatMultipliers={atk:1,matk:1,def:1,mdef:1};
    for(const e of state(unit)){
      // Once the physical shield becomes a boat/sled/passenger platform it
      // cannot simultaneously provide the full-shield defensive stance buff.
      if(e.id==="FULL_SHIELD_DEFENSE"&&
        globalThis.ColinShieldMobilityEngine?.shieldOccupied?.(unit))continue;
      if(e.type==="ATTRIBUTE_OVERRIDE")Object.assign(unit.character.attributes,e.values||{});
      if(e.type==="ATTRIBUTE_MODIFIER")for(const [k,v] of Object.entries(e.values||{}))unit.character.attributes[k]=Number(unit.character.attributes[k]||0)+Number(v||0);
      const m=e.modifiers||{};
      if(Number.isFinite(m.maxHpMultiplier))maxHpMultiplier*=Math.max(0,m.maxHpMultiplier);
      for(const key of Object.keys(combatStatMultipliers)){const value=m.combatStatMultipliers?.[key];if(Number.isFinite(value)&&value>=0)combatStatMultipliers[key]*=value;}
      for(const key of ["atk","matk","def","mdef","move"])if(m[key]!=null){
        unit.character.combat[key]=Number(unit.character.combat[key]||0)+Number(m[key]);
        if(key==="move")moveEffectDelta+=Number(m[key]);
      }
      for(const key of ["accuracy","evasion","crit","speed","parryChanceBonus"])if(m[key]!=null)unit.character.modifiers[key]=Number(unit.character.modifiers[key]||0)+Number(m[key]);
      if(m.powerMultiplier!=null){powerMultiplier*=Number(m.powerMultiplier);hasPowerMultiplier=true;}
      if(m.damageTakenMultiplier!=null)damageTakenMultiplier*=Number(m.damageTakenMultiplier);
      if(m.damageDealtMultiplier!=null)damageDealtMultiplier*=Number(m.damageDealtMultiplier);
      if(m.waterMagicPowerMultiplier!=null)waterMagicPowerMultiplier*=Number(m.waterMagicPowerMultiplier);
      if(m.guardMultiplier!=null)guardMultiplier*=Number(m.guardMultiplier);
    }
    if(unit._bloodAwakened){
      const restored=SkillDatabase.getPassive("PATIENT")?.bloodRestoration?.values||{};
      for(const [key,value] of Object.entries(restored))unit.character.attributes[key]=Number(value);
    }
    // Project an attribute change ONCE from the immutable base. The flat
    // combat modifiers already applied above remain additive, never compounded.
    const baseline=globalThis.BattleEngine?.deriveCombatFromAttributes?.(
      unit._effectBaseCombat,unit._effectBaseAttributes,unit._effectBaseAttributes,unit.character);
    const projected=globalThis.BattleEngine?.deriveCombatFromAttributes?.(
      unit._effectBaseCombat,unit._effectBaseAttributes,unit.character.attributes,unit.character);
    if(projected&&baseline){
      // UnitRuntimeEngine applies permanent physical-defense passives exactly
      // once before _effectBaseCombat is captured. On a VIT change, recalculate
      // the resulting passive DEF from the new base instead of only adding
      // an unscaled VIT delta to the already-boosted defense.
      const initialPassives=unit.character.forms?.[unit.character.forms.default]?.passives
        ||unit.character.passives||[];
      const permanentDefenseRatio=(globalThis.SkillDatabase?.passiveList?.(initialPassives)||[])
        .reduce((ratio,passive)=>ratio*(1+Math.max(0,Number(passive.physicalDefenseBonusRatio||0))),1);
      const baseDefense=Number(unit._effectBaseCombat.def||0);
      const ratioApplied=permanentDefenseRatio!==1
        &&baseDefense===Math.round(Number(baseline.def)*permanentDefenseRatio);
      for(const key of ["atk","matk","def","mdef"]){
        let increase=Number(projected[key])-Number(baseline[key]);
        if(key==='def'&&ratioApplied)increase=
          Math.round(Number(projected.def)*permanentDefenseRatio)
          -Math.round(Number(baseline.def)*permanentDefenseRatio);
        unit.character.combat[key]+=increase;
      }
      const nextMaxHp=Math.max(1,Number(unit._effectBaseCombat.hp||1)
        +Number(projected.hp)-Number(baseline.hp));
      unit.character.combat.hp=nextMaxHp;

    }
    const formCombat=unit.character?.forms?.[unit.currentForm]?.combatModifiers||{};
    for(const key of ["hp","atk","matk","def","mdef"])if(Number.isFinite(formCombat[key]))unit.character.combat[key]=Number(unit.character.combat[key]||0)+formCombat[key];
    unit.character.combat.hp=Math.max(1,Math.round(Number(unit.character.combat.hp||1)*maxHpMultiplier));
    if(Number.isFinite(Number(unit.hp)))unit.hp=Math.min(Math.max(0,Number(unit.hp)),unit.character.combat.hp);
    unit.character.combat.move=Math.max(0,Number(unit.character.combat.move||0));
    // Shape-changing characters use their original walk range plus only the
    // active form's declared modifier, even after a buff/dispelling refresh.
    const form=unit.character?.forms?.[unit.currentForm];
    if(form&&Number.isFinite(Number(unit._originalFormProfile?.move)))
      unit.character.combat.move=Number(unit._originalFormProfile.move)+Number(form.movementModifier||0)+moveEffectDelta;
    unit.character.combat.mdef+=Number(globalThis.UnitRuntimeEngine?.humidityMdefBonus?.(unit)||0);
    const completeBonus=globalThis.UnitTraitEngine?.statBonus?.(unit)||0;
    if(completeBonus>0)for(const key of ["atk","matk","def","mdef"])
      unit.character.combat[key]=Math.round(Number(unit.character.combat[key]||0)*(1+completeBonus));
    for(const [key,multiplier] of Object.entries(combatStatMultipliers))if(multiplier!==1)unit.character.combat[key]=Math.round(Number(unit.character.combat[key]||0)*multiplier);
    if(hasPowerMultiplier)unit.character.modifiers.powerMultiplier=powerMultiplier;
    unit.character.modifiers.damageTakenMultiplier=damageTakenMultiplier;
    unit.character.modifiers.damageDealtMultiplier=damageDealtMultiplier;
    unit.character.modifiers.waterMagicPowerMultiplier=waterMagicPowerMultiplier;
    unit.character.modifiers.guardMultiplier=guardMultiplier;
    globalThis.UnitRuntimeEngine?.syncMana?.(unit);
  }
  function blocksControl(target,effect){
    if(target?.character?.controlImmunity!==true||!effect||effect.classification==="POSITIVE")return false;
    const tags=new Set([effect.type,effect.id,effect.control?.type].map(x=>String(x||"").toUpperCase()));
    return !!effect.control||effect.movementRules?.immobilized===true||
      ["STUN","STUNNED","FEAR","TERROR","CHARM","PARALYSIS","SILENCE","FREEZE","FROZEN","ROOT","ENTANGLED","IMMOBILIZE","BERSERK"].some(x=>tags.has(x));
  }
  function addEffect(target,effect,source){
    if(blocksControl(target,effect))return null;
    const entry={...clone(effect),sourceUnitId:source?.id||null,remaining:Number(effect.duration||0)||null};
    // Most effects count the casting round as their first turn. Skills that
    // explicitly promise full *future* rounds instead begin expiring AFTER the
    // first subsequent round boundary. No global duration/balance adjustment.
    if(entry.remaining!=null&&entry.durationClock==="FULL_FUTURE_ROUNDS")
      entry.pendingFirstRoundTick=true;
    if(effect.stack!==true&&effect.id)target.effects=state(target).filter(e=>e.id!==effect.id);
    state(target).push(entry);syncModifiers(target);return entry;
  }
  function attributeView(unit){
    const base={...(unit?.character?.attributes||{})};
    for(const e of state(unit)){
      // Once the physical shield becomes a boat/sled/passenger platform it
      // cannot simultaneously provide the full-shield defensive stance buff.
      if(e.id==="FULL_SHIELD_DEFENSE"&&
        globalThis.ColinShieldMobilityEngine?.shieldOccupied?.(unit))continue;
      if(e.type==="ATTRIBUTE_OVERRIDE")Object.assign(base,e.values||{});
      if(e.type==="ATTRIBUTE_MODIFIER")for(const [k,v] of Object.entries(e.values||{}))base[k]=Number(base[k]||0)+Number(v||0);
    }
    return base;
  }
  function grantSkill(target,skillId,{source=null,duration=null,replaceGroup=null}={}){
    if(!skillId||!SkillDatabase.get(skillId))return null;
    if(replaceGroup)target.grantedSkills=(target.grantedSkills||[]).filter(g=>g.replaceGroup!==replaceGroup);
    const grant={skillId,sourceUnitId:source?.id||null,remaining:duration==null?null:Number(duration),replaceGroup};
    (target.grantedSkills||(target.grantedSkills=[])).push(grant);return grant;
  }
  // Weapon enchantments belong to the unit's regular effect state, keyed by
  // the equipped weapon SLOT (not the global equipment template or card).
  function weaponEnchantment(unit,weaponSlot){
    return state(unit).find(effect=>effect.type==="WEAPON_ENCHANT"&&effect.weaponSlot===weaponSlot)||null;
  }
  function consumeWeaponEnchantment(unit,weaponSlot){
    const effect=weaponEnchantment(unit,weaponSlot);
    if(!effect)return null;
    unit.effects=state(unit).filter(entry=>entry!==effect);
    return{...effect};
  }
  function interruptChannel(unit,reason="ACTION"){
    if(!unit?.effects)return[];
    const removed=unit.effects.filter(e=>e.type==="HEALING_CHANNEL"||e.type==="SONG_CHANNEL");
    if(removed.length)unit.effects=unit.effects.filter(e=>!['HEALING_CHANNEL','SONG_CHANNEL'].includes(e.type));
    return removed.map(effect=>({id:effect.id,reason}));
  }
  function copyableSkills(target,source=null){
    const known=new Set((source?.grantedSkills||[]).filter(g=>g.bloodMemory).map(g=>g.skillId));
    const excludes=new Set(["CARRY_ALLY","CARRY_ENEMY","RELEASE_CARRIED","SET_VERTICAL_MODE","STEAL_CARD","ENCHANT_WEAPON"]);
    return SkillDatabase.list(target?.character?.skills||[]).filter(skill=>{
      if(skill.copyable===false||skill.category==="PASSIVE"||known.has(skill.id))return false;
      if(skill.id?.startsWith("seraphina_")||skill.bloodShadow||skill.bloodBurst)return false;
      if((skill.variants||[]).some(v=>excludes.has(v.utilityAction?.type)))return false;
      if(excludes.has(skill.utilityAction?.type))return false;
      if(globalThis.UnitRuntimeEngine?.bloodMemoryCost?.(skill)>100)return false;
      if(skill.targeting?.requiresObservationNetwork){
        const networks=SkillDatabase.passiveList(source?.character?.passives||[]).flatMap(passive=>passive.observationNetworks||[]);
        if(!networks.some(network=>network.tag===skill.targeting.requiresObservationNetwork))return false;
      }
      return true;
    });
  }
  function rememberBloodSkill(unit,skillId,source){
    if(!unit||!SkillDatabase.get(skillId)||(unit.grantedSkills||[]).some(g=>g.bloodMemory&&g.skillId===skillId))return null;
    const skill=SkillDatabase.get(skillId),weaponMemory={};
    // Remember the actual delivery, not a slot name masquerading as weaponKind.
    // Variants may use a different slot; capture all source slots used by this skill.
    for(const form of [skill,...(skill.variants||[]).map(v=>({...skill,...v}))]){
      const slot=form.weapon,weapon=source?.character?.weapons?.[slot];
      if(slot&&weapon)weaponMemory[slot]={sourceWeaponId:weapon.id||null,
        weaponKind:weapon.weaponKind||null,attackType:weapon.attackType||null,
        ...(weapon.armorMatchupProfile?{armorMatchupProfile:weapon.armorMatchupProfile}:{}),
        ...(Number.isFinite(weapon.verticalReach)?{verticalReach:weapon.verticalReach}:{})};
    }
    const grant={skillId,sourceUnitId:source?.id||null,remaining:null,bloodMemory:true,weaponMemory};
    (unit.grantedSkills||(unit.grantedSkills=[])).push(grant);return grant;
  }
  function commandStatusResistance(target,effect){
    if(!target?.alive||effect?.classification!=="NEGATIVE"||
       ["DAMAGE","MAGIC_DAMAGE","DRAIN"].includes(effect.type))return 0;
    const roster=globalThis.UnitRuntimeEngine?.knownUnits?.()||[];
    let best=0;
    for(const commander of roster){
      if(!commander?.alive||commander.team!==target.team)continue;
      const passives=SkillDatabase.passiveList(commander.character?.passives||[]);
      const radius=Math.max(0,...passives.map(passive=>Number(passive.commandRadius||0)));
      const distance=Math.abs(commander.x-target.x)+Math.abs(commander.y-target.y);
      if(distance>radius)continue;
      for(const passive of passives){
        const chance=Number(passive.commandStatusResistance||0);
        if(Number.isFinite(chance))best=Math.max(best,chance);
      }
    }
    for(const passive of SkillDatabase.passiveList(target.character?.passives||[])){
      const relevant=passive.controlResistanceTypes||[];
      if(!relevant.length)continue;
      const identity=String(effect.id||effect.type||'').toUpperCase();
      if(relevant.some(type=>identity.includes(type)))
        best=Math.max(best,Number(globalThis.ResourceEngine?.RESOURCE_PROFILES?.rage?.controlResistance||0));
    }
    return Math.min(100,Math.max(0,best));
  }
  function extendableBleed(target,round){
    if(!target?.alive||target.lastBleedExtension===round||!Number.isFinite(round))return null;
    const dot=state(target).find(e=>e.id==="BLEEDING"&&e.type==="DAMAGE_OVER_TIME"&&e.remaining>0&&e.remaining<3);
    if(!dot||negativeStatusWard(target,dot))return null;
    return (globalThis.SkillDatabase?.passiveList?.(target.character?.passives)||[])
      .some(p=>p.statusWards?.some(id=>matchesNamedStatus(dot,id)))?null:dot;
  }
  function expireTeamEffects(units,team){
    for(const u of units)if(u.team===team&&u.effects?.some(e=>e.untilTeamEnd)){
      u.effects=u.effects.filter(e=>!e.untilTeamEnd);
      syncModifiers(u);
    }
  }
  function apply({source,target,effect,chooseSkill}={}){
    if(!target||!effect)return{applied:false,reason:"INVALID_TARGET"};
    if(effect.targetFilter&&!targetMatches(source,target,effect.targetFilter))return{applied:false,reason:"TARGET_FILTER"};
    if(blocksControl(target,effect))return{applied:false,reason:"CONTROL_IMMUNE"};
    // Must precede command resistance / consumable Grace so warded ignition
    // cannot burn a charge of another ally's protection.
    if(isBurnStatus(effect)&&activeFirePotion(target))return{applied:false,reason:'FIRE_WARD'};
    const passiveWard=(globalThis.SkillDatabase?.passiveList?.(target.character?.passives)||[])
      .find(p=>p.statusWards?.some(id=>matchesNamedStatus(effect,id)));
    if(passiveWard)return{applied:false,reason:'PASSIVE_STATUS_WARD',blockedBy:passiveWard.id};
    const statusWard=negativeStatusWard(target,effect);
    if(statusWard)return{applied:false,reason:'ALCHEMY_STATUS_WARD',blockedBy:statusWard.id};
    // One roll per incoming effect, never once per damage component or tick.
    // Resistance is checked before consumable status wards so a successful
    // commander save does not waste a Saint's GRACE charge.
    // A purification is a beneficial cast even when it carries a NEGATIVE
    // classification for the kind of statuses it removes. Ally resistance and
    // one-use debuff wards must never reject or consume a friendly DISPEL.
    const resistance=effect.type==="DISPEL"?0:commandStatusResistance(target,effect);
    if(resistance>0&&random()*100<resistance)return{applied:false,reason:"STATUS_RESISTED",chance:resistance};
    const guardedBy=effect.type==="DISPEL"?null:consumeNegativeEffectGuard(target,effect);
    if(guardedBy)return{applied:false,reason:"NEGATIVE_EFFECT_GUARD",blockedBy:guardedBy.id||guardedBy.name||"GUARD"};
    if(effect.type==="EXTEND_BLEED"){
      const dot=extendableBleed(target,effect.round);
      if(!dot)return {applied:false};
      dot.remaining++;
      target.lastBleedExtension=effect.round;
      return {applied:true};
    }
    if(effect.type==="WEAPON_ENCHANT"){
      if(!effect.weaponSlot||!["FIRE","THUNDER"].includes(effect.element)||!Number.isFinite(effect.matkSnapshot)||!Number.isFinite(effect.bonusPower))return{applied:false,reason:"INVALID_WEAPON_ENCHANT"};
      return{applied:true,type:effect.type,effect:addEffect(target,effect,source)};
    }
    if(effect.type==="HP_TRANSFER"){
      const cost=Math.max(0,Math.round(Number(effect.cost||0))),amount=Math.max(0,Math.round(Number(effect.amount||0)));
      if(!source?.alive||source.id===target.id||!target.alive||source.team!==target.team||
         !cost||!amount||Number(source.hp)<=cost||Number(target.hp)>=maxHp(target))
        return{applied:false,reason:"INVALID_HP_TRANSFER"};
      // Life cost bypasses shields and damage bonuses; it is payment, not an
      // enemy attack or blood/rage credit. Existing heal owns the recovery cap.
      source.hp-=cost;
      const restored=heal(target,amount,source);
      globalThis.UnitAnimationEngine?.emitResolvedHit?.(source,{damage:cost,components:{physical:cost},source:"HP_COST"});
      globalThis.UnitAnimationEngine?.emitHealingOverTime?.(target,restored);
      return{applied:true,type:effect.type,paid:cost,amount:restored};
    }
    if(effect.type==="HEAL"){
      if(effect.saintHealing){
        const critical=!!source?.character?.passives?.includes("STIGMATA")&&
          random()*100<BattleEngine.critChance(source.character,SkillDatabase.get("saint_hero_heal"));
        return saintHealing({source,target,amount:effect.amount,overflowShield:effect.overflowShield,critical});
      }
      const amount=heal(target,effect.amount,source);rewardResolvedAid(source,target,effect,amount);
      return{applied:true,type:effect.type,amount};
    }
    if(effect.type==="STUN"){
      return {applied:true,type:"STUN",effect:addEffect(target,{
        ...effect,id:effect.id||"STUN",name:effect.name||"暈眩",
        classification:"NEGATIVE",duration:0
      },source)};
    }
    if(effect.type==="HEALING_CHANNEL"||effect.type==="SONG_CHANNEL"){
      if(!isSupportedChannelRule(effect))return{applied:false,reason:"INVALID_CHANNEL"};
      // Read the singer at cast time, not the ally receiving the pulse.
      // Persist only scalar data so server save/reconnect can replay later pulses.
      const attachmentSource=effect.type==="SONG_CHANNEL"&&(effect.allyEffects?.some(rule=>rule.nextAttackInherentMagic)||Number(effect.rhythm?.holySwordPower)>0)
        ?songAttachmentSource(source||target):null;
      return{applied:true,type:effect.type,effect:addEffect(target,{...effect,classification:"POSITIVE",...(attachmentSource?{attachmentSource}:{})},source)};
    }
    if(effect.type==="HEAL_OVER_TIME"||effect.type==="DAMAGE_OVER_TIME")return{applied:true,type:effect.type,effect:addEffect(target,effect,source)};
    if(effect.type==="SHIELD"){
      const amount=Math.max(0,Math.round(Number(effect.amount||0))),entry=addEffect(target,{...effect,shieldHp:amount,maxShieldHp:amount},source);
      return{applied:true,type:effect.type,amount,shieldHp:shieldHp(target),effect:entry};
    }
    if(effect.type==="RESTORE_MANA"){const amount=globalThis.UnitRuntimeEngine?.restoreMana?.(target,effect.amount)||0;return{applied:true,type:effect.type,amount,mana:target.mana,maxMana:target.maxMana};}
    if(effect.type==="MAGIC_DAMAGE"||effect.type==="DAMAGE"){let m=1;for(const [trait,value] of Object.entries(effect.traitMultipliers||{}))if(hasTrait(target,trait))m*=Number(value||1);const amount=damage(target,Number(effect.amount||0)*m,{source,charge:"DIRECT",damageType:effect.type==="MAGIC_DAMAGE"?"MAGIC":"PHYSICAL"});if(amount>0)globalThis.UnitAnimationEngine?.emitResolvedHit?.(target,{damage:amount,components:{physical:effect.type==="MAGIC_DAMAGE"?0:amount},element:effect.element||null});return{applied:true,type:effect.type,amount,multiplier:m};}
    if(effect.type==="DISPEL_POSITIVE"){
      const result=dispelPositive(source,target,effect.buffId);
      if(result.applied&&effect.afterDispel)result.followup=apply({source,target,effect:effect.afterDispel});
      return result;
    }
    if(effect.type==="DISPEL"){
      const removed=removeNegative(target,effect.statusIds);
      if(removed)syncModifiers(target);
      const recovery=effect.restoreResource;
      const restoredResource=recovery?.key?
        {key:recovery.key,amount:globalThis.UnitRuntimeEngine?.changeResource?.(
          target,recovery.key,Number(recovery.amount||0))||0}:null;
      rewardResolvedAid(source,target,effect,removed);
      return{applied:true,type:effect.type,removed,restoredResource};
    }
    if(effect.type==="HP_LINK")return{applied:true,type:effect.type,effect:addEffect(target,effect,source)};
    if(effect.type==="VENGEANCE_SEAL")return{applied:true,type:effect.type,effect:addEffect(target,effect,source)};
    if(effect.type==="BUFF"||effect.type==="ATTRIBUTE_OVERRIDE"||effect.type==="ATTRIBUTE_MODIFIER"){
      if(effect.cleanseNegative)removeNegative(target);
      // Applying fireward extinguishes existing burning; poison/bleeding are not
      // affected. Use the same authoritative DOT list and modifier refresh.
      if(effect.fireWard===true){
        target.effects=state(target).filter(existing=>!isBurnStatus(existing));
        syncModifiers(target);
      }
      return{applied:true,type:effect.type,effect:addEffect(target,effect,source)};
    }
    if(effect.type==="DRAIN"){
      const dealt=damage(target,effect.amount,{source,charge:"DIRECT"}),restored=heal(source,dealt*Number(effect.healRatio??1));
      return{applied:true,type:effect.type,damage:dealt,healed:restored};
    }
    if(effect.type==="COPY_SKILL"){
      const options=copyableSkills(target),skill=chooseSkill?.(options)||options[0];
      if(!skill)return{applied:false,reason:"NO_COPYABLE_SKILL"};
      return{applied:true,type:effect.type,skillId:skill.id,grant:grantSkill(source,skill.id,{source:target,duration:effect.duration,replaceGroup:effect.replaceGroup||"COPIED_SKILL"})};
    }
    return{applied:false,reason:"UNSUPPORTED_EFFECT"};
  }
  function resolveRelationEffects({source,target,effects=[]}={}){
    const rel=relation(source,target),selected=effects.filter(e=>!e.relation||e.relation===rel);
    return selected.map(effect=>apply({source,target,effect}));
  }
  // Rhythm is granted only when an authoritative song pulse actually reaches
  // this listener, whether it is the first cast pulse or a later round pulse.
  function songAttachmentSource(singer){
    const matk=Number(singer?.character?.combat?.matk);
    if(!singer?.id||!Number.isFinite(matk))return null;
    return {matkSnapshot:matk,singerId:singer.id,singerName:singer.character?.name||singer.id,singerTeam:singer.team};
  }
  function resonateWithSong(target,rule,singer=null,attachmentSource=null){
    if(!target?.alive||!rule||!SkillDatabase.passiveList(target.character?.passives||[])
      .some(p=>p.songResonance===true))return false;
    if(Number(rule.manaRestore)>0)globalThis.UnitRuntimeEngine?.restoreMana?.(target,Number(rule.manaRestore));
    if(Number(rule.evasionBuff)>0)apply({source:target,target,effect:{type:"BUFF",id:"RHYTHM_OCEAN",
      name:"律動・海潮",classification:"POSITIVE",duration:1,durationClock:"FULL_FUTURE_ROUNDS",modifiers:{evasion:Number(rule.evasionBuff)}}});
    if(Number(rule.holySwordPower)>0)apply({source:singer||target,target,effect:{type:"BUFF",id:"RHYTHM_HOLY",
      name:"律動・聖歌",classification:"POSITIVE",duration:2,durationClock:"FULL_FUTURE_ROUNDS",
      nextDanceInherentMagic:{element:"HOLY",power:Number(rule.holySwordPower),scaleDefenseWithPower:rule.scaleHolySwordDefenseWithPower===true,...attachmentSource}}});
    return true;
  }
  // One canonical song pulse for both the initial cast and future round ticks.
  // The HUD sees only these real EffectEngine entries, never synthetic aura icons.
  function pulseSongChannel(unit,effect,{units=[]}={}){
    const radius=Math.max(0,Number(effect.radius||0)),affected=[];
    for(const listener of units){
      if(!listener?.alive||Math.abs(listener.x-unit.x)+Math.abs(listener.y-unit.y)>radius)continue;
      const friend=listener.team===unit.team;
      const rules=friend?effect.allyEffects||[]:effect.enemyEffects||[];
      let appliedToListener=false;
      for(const rule of rules){
        const grant=rule.nextAttackInherentMagic&&effect.attachmentSource
          ?{...rule,nextAttackInherentMagic:{...rule.nextAttackInherentMagic,...effect.attachmentSource}}:rule;
        const outcome=apply({source:unit,target:listener,effect:grant});
        if(outcome?.applied)appliedToListener=true;
      }
      // RHYTHM fires only for a listener reached by a successfully applied song.
      if(appliedToListener){
        resonateWithSong(listener,effect.rhythm,unit,effect.attachmentSource);
        affected.push(listener.id);
      }
    }
    const recovery=effect.sourceResourceRecovery;
    if(recovery?.key)globalThis.UnitRuntimeEngine?.changeResource?.(unit,recovery.key,Number(recovery.amount||0));
    return{type:"SONG_CHANNEL",effectId:effect.id,affected};
  }
  function pulseSongOnCast(unit,rule,{units=[]}={}){
    if(!unit?.alive||rule?.type!=="SONG_CHANNEL")return null;
    const channel=state(unit).find(e=>e.type==="SONG_CHANNEL"&&e.id===rule.id);
    if(!channel)return null;
    const pulse=pulseSongChannel(unit,channel,{units});
    // The cast itself is pulse one of the declared channel duration; two
    // future round ticks complete a three-round song. Do not grant a fourth
    // pulse or alter the HEALING_CHANNEL timeline.
    if(channel.remaining!=null){
      channel.remaining--;
      if(channel.remaining<=0)unit.effects=state(unit).filter(e=>e!==channel);
    }
    return pulse;
  }
  function tick(unit,{units=[],map=unit?._runtimeMap}={}){
    const events=[];
    if(unit?.alive)for(const passive of globalThis.SkillDatabase?.passiveList?.(unit.character?.passives)||[]){
      const rule=passive.terrainRegeneration;if(!rule||rule.blockedStatus&&state(unit).some(e=>matchesNamedStatus(e,rule.blockedStatus)))continue;
      const cells=globalThis.TacticalEngine?.occupiedCells?.(unit)||[unit];
      if(cells.some(p=>rule.terrains?.includes(map?.tiles?.find(t=>t.x===p.x&&t.y===p.y)?.terrain))){
        const amount=heal(unit,Math.round(maxHp(unit)*Number(rule.maxHpRatio||0)));if(amount>0){globalThis.UnitAnimationEngine?.emitHealingOverTime?.(unit,amount);events.push({type:"HEAL_OVER_TIME",effectId:passive.id,amount});}
      }
    }
    for(const effect of [...state(unit)]){
      if(effect.type==="HEALING_CHANNEL"){
        const radius=Math.max(0,Number(effect.radius||0));
        const healed=[];
        for(const ally of units){
          if(!ally?.alive||ally.team!==unit.team)continue;
          if(Math.abs(ally.x-unit.x)+Math.abs(ally.y-unit.y)>radius)continue;
          const amount=heal(ally,effect.amount,unit);
          if(amount>0)globalThis.UnitAnimationEngine?.emitHealingOverTime?.(ally,amount);
          healed.push({unitId:ally.id,amount});
        }
        for(const item of healed){const listener=units.find(u=>u.id===item.unitId);
          if(listener)resonateWithSong(listener,effect.rhythm);}
        events.push({type:"HEALING_CHANNEL",effectId:effect.id,healed});
      }
      if(effect.type==="SONG_CHANNEL")events.push(pulseSongChannel(unit,effect,{units}));
      if(effect.type==="HEAL_OVER_TIME"){const amount=heal(unit,effect.amount,units.find(u=>u.id===effect.sourceUnitId));globalThis.UnitAnimationEngine?.emitHealingOverTime?.(unit,amount);events.push({type:"HEAL_OVER_TIME",effectId:effect.id,amount});}
      if(effect.type==="DAMAGE_OVER_TIME"){const source=units.find(u=>u.id===effect.sourceUnitId)||null;const internal=effect.id==="BLEEDING"||/POISON|TOXIN|SUFFOCAT|DROWN/.test(String(effect.id||""));const amount=damage(unit,effect.amount,{source,kind:internal?"INTERNAL":"EXTERNAL",charge:effect.id==="BLEEDING"?"BLEED":"NONE"});globalThis.UnitAnimationEngine?.emitDamageOverTime?.(unit,amount,effect);events.push({type:"DAMAGE_OVER_TIME",effectId:effect.id,amount});}
      if(effect.remaining!=null){
        if(effect.pendingFirstRoundTick===true)effect.pendingFirstRoundTick=false;
        else effect.remaining--;
      }
    }
    unit.effects=unit.effects.filter(e=>e.remaining==null||e.remaining>0);
    syncModifiers(unit);
    (unit.grantedSkills||[]).forEach(g=>{if(g.remaining!=null)g.remaining--;});
    unit.grantedSkills=(unit.grantedSkills||[]).filter(g=>g.remaining==null||g.remaining>0);
    return events;
  }
  // Synchronize time-conditional passive statuses through the normal effect list.
  // _nightStealthArmed only tracks whether this night has already granted its
  // one automatic activation; breaking stealth never instantly re-applies it.
  // Persistent passive conditions are derived, never a new resource store.
  // Reconcile only transitions; repeated snapshots never stack or heal.
  function syncDerivedEffect(unit,effect,active){
    if(!unit?.alive||!effect?.id)return false;
    const exists=state(unit).some(e=>e.id===effect.id);
    if(active&&!exists){addEffect(unit,effect,null);return true;}
    if(!active&&exists){removeEffectById(unit,effect.id);return true;}
    return false;
  }
  function syncRosterPassives(units=[]){
    const recipients=units.filter(u=>u?.alive&&u.character?.passives?.some(id=>SkillDatabase.getPassive(id)?.rosterAura));
    const grants=SkillDatabase.rosterSourceAuras?.()||[];
    // Source-authored auras use exact roster targets, never duplicate
    // recipient passives. Include already active status IDs for removal.
    const grantedRecipients=grants.length?units.filter(u=>u?.alive&&grants.some(a=>
      a.recipientCharacterIds?.includes(u.character?.id)||u.effects?.some(e=>e.id===a.effect?.id))):[];
    if(!recipients.length&&!grantedRecipients.length)return 0;
    const teams=new Set(),sourceTeams=new Set();
    const naturalAllegiance=u=>!u.hallucination&&!(u.controlOverride?.originalTeam&&u.controlOverride.originalTeam!==u.team);
    const definition=u=>globalThis.CardDatabase?.get?.(u.cardId||u.character?.id+"_card");
    for(const u of units){
      if(!u?.alive||!naturalAllegiance(u))continue;
      const card=definition(u);
      if(card?.unitType==="HERO"&&card.characterId===u.character?.id){
        teams.add(u.team+":"+card.faction);
        if(u.hp==null||Number(u.hp)>0)for(const a of grants)if(u.character.passives?.includes(a.passiveId))sourceTeams.add(u.team+":"+a.passiveId);
      }
    }
    let changed=0;
    for(const unit of recipients)for(const p of SkillDatabase.passiveList(unit.character?.passives||[])){
      const a=p.rosterAura;if(a)changed+=syncDerivedEffect(unit,a.effect,teams.has(unit.team+":"+a.requiresHeroFaction))?1:0;
    }
    for(const unit of grantedRecipients){
      const card=definition(unit);
      for(const a of grants){
        const eligible=naturalAllegiance(unit)&&card?.unitType==="UNIT"&&card.characterId===unit.character?.id&&
          a.recipientCharacterIds?.includes(unit.character?.id);
        changed+=syncDerivedEffect(unit,a.effect,eligible&&sourceTeams.has(unit.team+":"+a.passiveId))?1:0;
      }
    }
    return changed;
  }
  function syncVerticalPassives(unit){
    let changed=0;
    for(const p of SkillDatabase.passiveList(unit?.character?.passives||[])){
      const r=p.verticalModeEffect;if(r)changed+=syncDerivedEffect(unit,r.effect,unit.verticalState?.mode===r.mode)?1:0;
    }return changed;
  }
  function syncConditionalPassives(units,environmentState,{rearmTeam=null,map=null}={}){
    const night=environmentState?.timeOfDay==="NIGHT";
    let changed=0;
    for(const unit of units||[]){
      if(!unit?.alive)continue;
      const expired=state(unit).filter(e=>e.expiresAtTimeOfDay&&e.expiresAtTimeOfDay===environmentState?.timeOfDay);
      if(expired.length){unit.effects=state(unit).filter(e=>!expired.includes(e));syncModifiers(unit);changed+=expired.length;}
      changed+=syncTerrainStealth(unit,map||unit._runtimeMap,units,{rearm:rearmTeam!=null&&unit.team===rearmTeam})?1:0;
      for(const passive of SkillDatabase.passiveList(unit.character?.passives||[])){
        const lunar=passive?.moonMovement;
        if(lunar){
          const active=night&&environmentState?.moonPhase===lunar.phase;
          const present=state(unit).some(e=>e.id===lunar.id);
          if(active&&!present){addEffect(unit,{id:lunar.id,type:"BUFF",classification:"PASSIVE",name:passive.name,modifiers:{move:Number(lunar.bonus)||0}},unit);changed++;}
          else if(!active&&present){removeEffectById(unit,lunar.id);changed++;}
        }
        const timed=passive?.timeOfDayEffect;
        if(timed)changed+=syncDerivedEffect(unit,timed.effect,environmentState?.timeOfDay===timed.timeOfDay)?1:0;
        const rule=passive?.nightStealth;if(!rule)continue;
        const statusId=rule.id||passive.id;
        if(!night){
          unit._nightStealthArmed=false;
          if(state(unit).some(effect=>effect.id===statusId&&effect.type==="STEALTH")){
            unit.effects=state(unit).filter(effect=>effect.id!==statusId||effect.type!=="STEALTH");
            syncModifiers(unit);changed++;
          }
          continue;
        }
        const existing=state(unit).find(e=>e.id===statusId&&e.type==="STEALTH");
        // Migrate a previously observed nightshade effect loaded from an older
        // match. A confirmed spot already occurred; do not reroll or re-arm it.
        if(rule.revealOnDetect===true&&existing&&existing.revealOnDetect!==true){
          existing.revealOnDetect=true;
          unit._nightStealthArmed=true;
          if(existing.detectedBy?.length)removeEffectById(unit,statusId);
          else resolveProximityReveal(unit,units);
          changed++;continue;
        }
        const rearm=rearmTeam!=null&&unit.team===rearmTeam;
        if(!unit._nightStealthArmed||rearm){
          unit._nightStealthArmed=true;
          // Do not stack with a pre-existing stealth status.
          if(!state(unit).some(effect=>effect.type==="STEALTH")){
            applyStealth(unit,{id:statusId,detectionRange:Math.max(0,Number(rule.detectionRange??1)),revealOnDetect:rule.revealOnDetect===true});
            // An enemy already standing adjacent when night begins or stealth
            // re-arms gets the same once-per-contact check as movement.
            resolveProximityReveal(unit,units);
            changed++;
          }
        }
      }
    }
    return changed;
  }
  function syncTerrainStealth(unit,map,units=[],{rearm=false}={}){
    const rule=SkillDatabase.passiveList(unit?.character?.passives||[]).find(p=>p.terrainStealth)?.terrainStealth;
    if(!rule||!map||!unit?.alive)return false;
    if(rearm)unit._terrainStealthSpent=false;
    const tile=globalThis.TacticalEngine?.tile(map,unit.x,unit.y);
    const valid=tile?.terrain===rule.terrain&&(!rule.requiresLivingTree||globalThis.TacticalEngine?.livingForest(map,tile));
    const existing=state(unit).some(e=>e.id===rule.id&&e.type==="STEALTH");
    if(!valid&&existing){removeEffectById(unit,rule.id);return true;}
    if(valid&&!existing&&!unit._terrainStealthSpent&&!isStealthed(unit)){
      applyStealth(unit,{id:rule.id,detectionRange:rule.detectionRange,source:unit});
      resolveProximityReveal(unit,units);return true;
    }
    return false;
  }
  function terrainStealthMoveSnapshot(unit){
    const rule=SkillDatabase.passiveList(unit?.character?.passives||[]).find(p=>p.terrainStealth)?.terrainStealth;
    if(!rule)return null;
    const effect=state(unit).find(e=>e.id===rule.id&&e.type==="STEALTH");
    return {id:rule.id,spent:unit._terrainStealthSpent===true,effect:effect?clone(effect):null};
  }
  function restoreTerrainStealthMove(unit,snapshot,map,units){
    if(!snapshot)return false;
    removeEffectById(unit,snapshot.id);
    unit._terrainStealthSpent=snapshot.spent;
    if(snapshot.effect&&globalThis.TacticalEngine?.livingForest(map,globalThis.TacticalEngine?.tile(map,unit.x,unit.y))){
      unit.effects.push(clone(snapshot.effect));syncModifiers(unit);return true;
    }
    return syncTerrainStealth(unit,map,units);
  }
  function isStealthed(unit){return state(unit).some(e=>e.type==="STEALTH");}
  function applyStealth(unit,{id="STEALTH",detectionRange=1,source=null,revealOnDetect=false}={}){return addEffect(unit,{id,type:"STEALTH",classification:"POSITIVE",detectionRange,...(revealOnDetect?{revealOnDetect:true}:{})},source);}
  function breakStealth(unit,reason="ACTION"){
    if(!unit?.effects)return false;if(reason==="ACTION"&&SkillDatabase.passiveList(unit.character?.passives||[]).some(p=>p.terrainStealth))unit._terrainStealthSpent=true;const before=unit.effects.length;unit.effects=unit.effects.filter(e=>e.type!=="STEALTH");if(before!==unit.effects.length){syncModifiers(unit);return true}return false;
  }
  // Ordinary stealth is observer-scoped. An explicitly authored revealOnDetect
  // effect instead ends after a successful contact. The same existing effect
  // list owns both policies: no separate targeting or faction engine.
  function stealthDistance(a,b){return Math.abs(Number(a?.x)-Number(b?.x))+Math.abs(Number(a?.y)-Number(b?.y));}
  function detectionRange(observer,stealth){
    const senseRange=state(observer).reduce((n,e)=>Math.max(n,Math.max(0,Number(e?.revealStealthRange||0))),0);
    return Math.max(Math.max(0,Number(stealth?.detectionRange??1)),senseRange);
  }
  function stealthDetectionChance(observer,target,stealth){
    const see=observer?.character?.attributes||{},hide=target?.character?.attributes||{};
    // Tuneable per STEALTH effect; perception (WIL/LUK) versus agility (AGI/LUK).
    const base=Number(stealth?.detectionChance??30);
    const chance=base+(Number(see.wil||0)-Number(hide.agi||0))*1.5+(Number(see.luk||0)-Number(hide.luk||0))*.5;
    return Math.max(5,Math.min(85,Number.isFinite(chance)?chance:30));
  }
  function directTargetAllowed(observer,target){
    if(!isStealthed(target)||observer?.team===target?.team)return true;
    if(!observer?.id||!observer.alive||!target?.alive)return false;
    const stealth=state(target).find(e=>e.type==="STEALTH");
    if(stealthDistance(observer,target)>detectionRange(observer,stealth))return false;
    return (stealth?.detectedBy||[]).includes(observer.id);
  }
  function checkStealthContact(observer,target){
    if(!observer?.alive||!target?.alive||observer.id===target.id||observer.team===target.team||!isStealthed(target))return false;
    const stealth=state(target).find(e=>e.type==="STEALTH"),id=observer.id;
    stealth.checkedBy??=[];stealth.detectedBy??=[];
    if(stealthDistance(observer,target)>detectionRange(observer,stealth)){
      stealth.checkedBy=stealth.checkedBy.filter(value=>value!==id);
      stealth.detectedBy=stealth.detectedBy.filter(value=>value!==id);
      return false;
    }
    // Roll once upon first contact, not every frame / UI render / attack query.
    if(stealth.checkedBy.includes(id))return false;
    stealth.checkedBy.push(id);
    if(random()*100>=stealthDetectionChance(observer,target,stealth))return false;
    if(stealth.revealOnDetect===true){
      // An authored reveal-on-detection effect ends on successful contact.
      // Subsequent attacks still pass standard range, vertical and LOS gates.
      removeEffectById(target,stealth.id);
    }else stealth.detectedBy.push(id);
    return true;
  }
  function resolveProximityReveal(mover,units=[]){
    if(!mover?.alive)return[];
    const discovered=[];
    for(const observer of units||[]){
      if(!observer?.alive||observer.id===mover.id||observer.team===mover.team)continue;
      if(checkStealthContact(observer,mover))discovered.push({observer,target:mover});
      if(checkStealthContact(mover,observer))discovered.push({observer:mover,target:observer});
    }
    return discovered;
  }
  function skillIds(unit){return [...(unit?.character?.skills||[]),...(unit?.grantedSkills||[]).filter(g=>!g.bloodMemory||unit?._bloodAwakened).map(g=>g.skillId)];}
  function bloodMemorySkills(unit){return (unit?.grantedSkills||[]).filter(g=>g.bloodMemory).map(g=>SkillDatabase.get(g.skillId));}
  return{extendableBleed,expireTeamEffects,cooperativeThreat:!!cooperativeThreat,recordAllyInterception,commandStatusResistance,isStandaloneDirectEffectType,isSupportedChannelRule,isInvulnerable,linkedGuardian,markVengeance,vengeanceMultiplier,consumeVengeance,saintHealing,applyDamage,elementalContact,bloodBurstCenters,rememberBloodSkill,bloodMemorySkills,interruptChannel,weaponEnchantment,consumeWeaponEnchantment,relation,traits,hasTrait,state,targetMatches,heal,damage,hasEffect,shieldHp,positiveBuffChoices,dispelPositive,rewardDispel,resolveIncomingDamage,consumeActionSkip,releasePursuitSource,reconcilePursuitSources,activePursuit,removeEffectById,exchangeWaterBurn,removeNegative,consumeNegativeEffectGuard,addEffect,syncModifiers,attributeView,grantSkill,copyableSkills,apply,resolveRelationEffects,pulseSongOnCast,tick,syncConditionalPassives,syncRosterPassives,syncVerticalPassives,syncTerrainStealth,terrainStealthMoveSnapshot,restoreTerrainStealthMove,isStealthed,applyStealth,breakStealth,directTargetAllowed,resolveProximityReveal,skillIds};
}
export const EffectEngine=createEffectEngine();
globalThis.EffectEngine=EffectEngine;
