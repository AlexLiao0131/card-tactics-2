import {attackWeaponFor} from './equipment-database.js';
export const UnitAnimationEngine=(()=>{
  "use strict";

  const STATE=Object.freeze({
    IDLE:"IDLE",
    WALK:"WALK",
    ATTACK:"ATTACK",
    CAST:"CAST",
    HURT:"HURT",
    DODGE:"DODGE",PARRY:"PARRY",BLOCK:"BLOCK",
    DEATH:"DEATH"
  });

  const DEFAULTS=Object.freeze({
    IDLE:Object.freeze({duration:1200,loop:true,procedural:"BREATHE"}),
    WALK:Object.freeze({duration:180,loop:true,procedural:"STEP"}),
    ATTACK:Object.freeze({duration:320,loop:false,procedural:"LUNGE"}),
    CAST:Object.freeze({duration:480,loop:false,procedural:"CAST"}),
    HURT:Object.freeze({duration:240,loop:false,procedural:"RECOIL"}),
    DODGE:Object.freeze({duration:320,loop:false,procedural:"DODGE"}),
    PARRY:Object.freeze({duration:300,loop:false,procedural:"PARRY"}),
    BLOCK:Object.freeze({duration:300,loop:false,procedural:"BLOCK"}),
    DEATH:Object.freeze({duration:700,loop:false,procedural:"FALL"})
  });

  const FACINGS=new Set(["N","E","S","W"]);
  const queue=[];
  const previousUnits=new Map();
  // Damage resolved by BattleResolution is recorded once at the real result
  // site; the next published HP delta only emits remaining environmental damage.
  const resolvedDamage=new Map();
  const resolvedHealing=new Map();
  let sequence=0;
  const NEGATIVE_STATUS_TYPES=new Set(["DAMAGE_OVER_TIME","STUN","STUNNED","FREEZE","FROZEN","POISON","BURN","BURNING","PARALYSIS","SILENCE","SLOW","BLIND","BLEED","CURSE","FEAR"]);
  const STATUS_NAMES=Object.freeze({DAMAGE_OVER_TIME:"持續傷害",STUN:"暈眩",STUNNED:"暈眩",FREEZE:"凍結",FROZEN:"凍結",POISON:"中毒",BURN:"燃燒",BURNING:"燃燒",PARALYSIS:"麻痺",SILENCE:"沉默",SLOW:"緩速",BLIND:"目盲",BLEED:"流血",CURSE:"詛咒",FEAR:"恐懼"});
  const statusId=effect=>String(effect?.id||effect?.type||"");
  const abnormal=effect=>effect?.classification==="NEGATIVE"||NEGATIVE_STATUS_TYPES.has(String(effect?.id||"").toUpperCase())||NEGATIVE_STATUS_TYPES.has(String(effect?.type||"").toUpperCase());
  const statusLabel=effect=>String(effect?.name||STATUS_NAMES[String(effect?.id||"").toUpperCase()]||STATUS_NAMES[String(effect?.type||"").toUpperCase()]||effect?.id||effect?.type||"異常狀態");
  function abnormalStatuses(unit){
    const statuses=[],seen=new Set();
    for(const effect of unit?.effects||[]){
      if(!abnormal(effect))continue;
      const id=statusId(effect),name=statusLabel(effect);
      if(!id||seen.has(id))continue;
      seen.add(id);
      statuses.push({id,type:effect.type||null,name,remaining:effect.remaining??null});
    }
    // Sinking without aquatic/breathing protection is the existing gameplay
    // condition that inflicts drowning damage, not a synthetic EffectEngine BUFF.
    if(unit?.waterInteractionState==="SINKING"&&unit?.waterBreathing!==true)
      statuses.push({id:"WATER_DROWNING",type:"WATER_DROWNING",name:"溺水",remaining:null});
    return statuses;
  }
  // The active EffectEngine entries are the sole source for HUD buffs and
  // debuffs. Drowning is already derived by abnormalStatuses() from the
  // published WaterInteraction state; do not create another status store.
  function statusIndicators(unit){
    const negative=abnormalStatuses(unit).map(effect=>({...effect,classification:"NEGATIVE"}));
    const seen=new Set(negative.map(effect=>effect.id));
    const positive=[];
    for(const effect of unit?.effects||[]){
      const type=String(effect?.type||"").toUpperCase();
      if(effect?.classification!=="POSITIVE"&&
        !["BUFF","SHIELD","HEAL_OVER_TIME","STEALTH"].includes(type))continue;
      const id=statusId(effect);
      if(!id||seen.has(id))continue;
      seen.add(id);
      positive.push({id,type:effect.type||null,
        name:String(effect?.name||id),remaining:effect.remaining??null,
        classification:"POSITIVE"});
    }
    return[...positive,...negative];
  }
  const floatPosition=unit=>({unitId:unit.id,x:Number(unit.x||0),y:Number(unit.y||0),renderZ:Number(unit.renderZ??unit.z??0)});
  function emitFloat(unit,kind,value,{afterDeath=false,element=null,skillId=null}={}){
    if(!unit?.id||!Number.isFinite(Number(value))&&kind!=="STATUS")return null;
    if(kind!=="STATUS"&&Number(value)<=0)return null;
    return emitPresentation("UNIT_FLOAT_TEXT",{...floatPosition(unit),kind,value,afterDeath,element,skillId});
  }

  function normalizeState(value){
    const state=String(value||STATE.IDLE).toUpperCase();
    return STATE[state]||STATE.IDLE;
  }

  function normalizeFacing(value){
    const facing=String(value||"S").toUpperCase();
    return FACINGS.has(facing)?facing:"S";
  }

  function visualDefinition(visualId,state){
    const resolvedState=normalizeState(state);
    const battle=globalThis.VisualDatabase?.characterBattle?.(visualId)||{};
    const raw=battle?.animations?.[resolvedState];
    let definition=null;
    if(typeof raw==="string")definition=globalThis.VisualDatabase?.animation?.(raw)||null;
    else if(raw&&typeof raw==="object")definition=raw;
    return{...DEFAULTS[resolvedState],...(definition||{})};
  }

  function durationFor(unit,state,detail={}){
    if(Number.isFinite(Number(detail.duration)))return Math.max(1,Number(detail.duration));
    const def=visualDefinition(unit?.visualId||unit?.character?.visualId,state);
    return Math.max(1,Number(def?.duration||DEFAULTS[normalizeState(state)]?.duration||300));
  }

  function skillState(skill){
    if(skill?.animationState)return normalizeState(skill.animationState);
    const type=String(skill?.attackType||"").toUpperCase();
    const category=String(skill?.category||"").toUpperCase();
    if(type==="MAGIC"||category==="MAGIC"||category==="BUFF"||category==="HEAL"||category==="SPECIAL")return STATE.CAST;
    return STATE.ATTACK;
  }

  function unitSnapshot(unit){
    return{
      unitId:unit?.id||null,
      visualId:unit?.visualId||unit?.character?.visualId||null,
      characterId:unit?.character?.id||null,
      team:unit?.team||null,
      facing:normalizeFacing(unit?.facing),
      x:Number(unit?.x||0),
      y:Number(unit?.y||0),
      z:Number(unit?.z||0)
    };
  }

  function emit(unit,state,detail={}){
    if(!unit?.id)return null;
    const resolvedState=normalizeState(state);
    const event={
      type:"UNIT_ANIMATION",
      sequence:++sequence,
      state:resolvedState,
      duration:durationFor(unit,resolvedState,detail),
      ...unitSnapshot(unit),
      ...detail
    };
    event.state=resolvedState;
    event.unitId=unit.id;
    event.facing=normalizeFacing(detail.facing??unit.facing);
    queue.push(event);
    if(queue.length>256)queue.splice(0,queue.length-256);
    return event;
  }

  function emitPresentation(type,detail={}){
    const event={type:String(type||"PRESENTATION_EVENT").toUpperCase(),sequence:++sequence,...detail};
    event.type=String(type||event.type||"PRESENTATION_EVENT").toUpperCase();
    queue.push(event);
    if(queue.length>256)queue.splice(0,queue.length-256);
    return event;
  }

  function motionForSkill(skill,detail={}){
    if(skill?.id==='colin_shield_bash')return 'SHIELD_BASH';
    if(skill?.id==='magda_leap_quake'||skill?.jumpShockwave)return 'GROUND_SMASH';
    if(skill?.id==='magda_execution'||skill?.rageExecution)return 'EXECUTION';
    if(skill?.ganfanFollowup||detail.role==='GANFAN_FOLLOWUP')return 'RIPOSTE';
    if(skill?.danceSequence||detail.danceStep!=null||skill?.deathDance||detail.deathDanceStep!=null)return 'DANCE_CUT';
    if(skill?.danceAura||skill?.id==='safiya_enchantment_dance')return 'DANCE_CAST';
    if(skill?.soundMagic&&skill.target==='TILE'&&skill.targetType==='AOE'&&Number(skill.range?.max)===0&&skill.relationEffects?.length&&!skill.channel)return 'AREA_CAST';
    if(skill?.channel||skill?.soundMagic)return 'CHANNEL';
    if(skill?.effects?.some(e=>e.type==='HEAL'))return 'HEAL';
    if(skill?.utilityAction?.type==='ENCHANT_WEAPON'||skill?.enchantment)return 'ENCHANT';
    if(skill?.areaDamage?.mode==='PHYSICAL_SWEEP')return 'SWEEP';
    if(skill?.areaDamage?.mode==='PHYSICAL_IMPACT')return 'GROUND_SMASH';
    if(skill?.targetType==='AOE'||skill?.persistentArea||skill?.sanctuary)return 'AREA_CAST';
    return null;
  }
  function describeAction(actor,target,skill,detail={}){
    if(!actor)return null;
    const weapon=attackWeaponFor(actor,skill);
    const attackType=skill?.attackType==="INHERIT"?weapon?.attackType:skill?.attackType;
    const element=skill?.element==="INHERIT"?weapon?.element:skill?.element;
    const state=skillState(skill),hitCount=Math.max(1,Math.floor(Number(detail.hitCount??skill?.hitCount)||1));
    const authoredMs=Number(skill?.presentationDurationMs),hasAuthoredTime=Number.isFinite(authoredMs)&&authoredMs>=100&&authoredMs<=3000;
    // Give every authored contact its own complete wind-up and recovery, using
    // the character's existing one-action timing; no gameplay timer changes.
    const payload={
      motion:motionForSkill(skill,detail),hitCount,
      ...((hasAuthoredTime||hitCount>1)&&detail.duration==null?{duration:(hasAuthoredTime?authoredMs:durationFor(actor,state))*hitCount}:{}),
      audio:{attackType:attackType||null,element:element||null,weaponKind:weapon?.weaponKind||null,heavy:skill?.areaDamage?.mode==="PHYSICAL_IMPACT",special:skill?.environmentSpell||(skill?.tsunamiWave?"TSUNAMI":skill?.jumpShockwave?"STARFALL":null)},
      skillId:skill?.id||null,
      ...(skill?.presentationObject?.id!=null&&skill.presentationObject.type===skill.carriedObjectType?{presentationObject:{...skill.presentationObject}}:{}),
      ...(Number.isFinite(skill?.presentationContactProgress)&&skill.presentationContactProgress>=0&&skill.presentationContactProgress<=1?{presentationContactProgress:skill.presentationContactProgress}:{}),
      targetId:target?.id||null,
      targetX:Number(target?.x??actor.x??0),
      targetY:Number(target?.y??actor.y??0),
      ...detail
    };
    return {type:"UNIT_ANIMATION",...unitSnapshot(actor),state,duration:durationFor(actor,state,payload),...payload};
  }
  function emitAction(actor,target,skill,detail={}){
    const event=describeAction(actor,target,skill,detail);
    const action=event?emit(actor,event.state,event):null;
    // Dispatchers route OBJECT_THROW without the UNIT_ANIMATION payload.
    // Link the original already-emitted object receipt to its real committed
    // action before the shared queue is drained; no guessed sequence or replay.
    if(action?.presentationObject?.impact==="THROW"){
      for(let i=queue.length-2;i>=0;i--){
        const flight=queue[i];
        if(flight.type==="OBJECT_THROW"&&flight.unitId===action.unitId&&String(flight.objectId)===String(action.presentationObject.id)&&flight.actionSequence==null){
          flight.actionSequence=action.sequence;flight.skillId=action.skillId;flight.presentationContactProgress=action.presentationContactProgress;break;
        }
      }
    }
    return action;
  }

  function emitHit(target,detail={}){
    if(!target?.id||target?.alive===false)return null;
    return emit(target,STATE.HURT,detail);
  }

  function emitResolvedHit(target,{damage=0,critical=false,components=null,criticalComponents=null,element=null,componentElements=null,skillId=null}={}){
    if(!target?.id)return null;
    const actual=Math.max(0,Math.round(Number(damage)||0));
    if(!actual)return null;
    const id=String(target.id);
    // The initial published snapshot can be missing when a battle-test unit
    // is spawned and hit in one update. Use only the authoritative target of
    // this actual resolved damage; no guessed HP or duplicate damage floats.
    const previouslyVisible=previousUnits.get(id)||target;
    resolvedDamage.set(id,(resolvedDamage.get(id)||0)+actual);
    if(!components)return emitFloat(previouslyVisible,critical?"CRITICAL":"DAMAGE",actual,{afterDeath:true,element,skillId});
    const physical=Math.max(0,Math.round(Number(components.physical||0)));
    const magic=Math.max(0,actual-physical);
    const out=[];
    if(physical)out.push(emitFloat(previouslyVisible,(criticalComponents?.physical??critical)?"PHYSICAL_CRITICAL":"PHYSICAL_DAMAGE",physical,{afterDeath:true,element:componentElements?.physical??element,skillId}));
    if(magic)out.push(emitFloat(previouslyVisible,(criticalComponents?.magic??critical)?"MAGIC_CRITICAL":"MAGIC_DAMAGE",magic,{afterDeath:true,element:componentElements?.magic??element,skillId}));
    return out;
  }

  // Combat outcomes are reported by BattleResolution, never guessed from HP.
  // Only visible, previously-published units can receive a floating result.
  // Presentation links use receipt sequences, not inferred combat outcomes.
  // A hidden or expired dependency must never prevent visible playback.
  function contactLink(action,index=0,count=1){
    if(!Number.isSafeInteger(action?.sequence))return {};
    const n=Math.max(1,Number(count)||1),i=Math.max(0,Math.min(n-1,Number(index)||0));
    return {afterSequence:action.sequence,afterProgress:n===1&&Number.isFinite(action.presentationContactProgress)?Math.max(0,Math.min(1,action.presentationContactProgress)):(i+.5)/n};
  }
  function markDeathContact(unit,action,index=0,count=1){
    const link=contactLink(action,index,count);
    if(!unit?.id||!Number.isSafeInteger(link.afterSequence))return;
    for(let i=queue.length-1;i>=0;i--){
      const event=queue[i];
      if(event.state===STATE.DEATH&&String(event.unitId)===String(unit.id)&&event.sequence>link.afterSequence){
        Object.assign(event,link);return event;
      }
    }
  }
  function emitOutcome(unit,kind,{action=null,index=0,count=1,defenseMethod=null,skillId=null}={}){
    const previous=previousUnits.get(String(unit?.id||""))||unit;
    if(!previous||!["MISS","DODGE","BLOCK","PARRY","GRAZE"].includes(kind))return null;
    const reaction=defenseMethod==="PARRY"?"PARRY":kind;
    if(["DODGE","PARRY","BLOCK"].includes(reaction)&&unit?.alive!==false)
      emit(unit,STATE[reaction],{...contactLink(action,index,count),defenseMethod,skillId});
    return emitPresentation("UNIT_FLOAT_TEXT",{...floatPosition(previous),kind,value:kind,
      ...(Number.isSafeInteger(action?.sequence)?{actionSequence:action.sequence,contactIndex:index,contactCount:count}:{})});
  }
  // EffectEngine is authoritative for individual DOT ticks. Claim the actual
  // HP loss here so the generic snapshot observer cannot duplicate its number.
  function emitDamageOverTime(unit,amount,effect={}){
    const actual=Math.max(0,Math.round(Number(amount)||0));
    if(!actual||!unit?.id)return null;
    const id=String(unit.id),prior=previousUnits.get(id);
    if(!prior)return null;
    resolvedDamage.set(id,(resolvedDamage.get(id)||0)+actual);
    const name=String(effect.name||(/POISON|VENOM|TOXIN/i.test(String(effect.id))?"中毒":/BURN|FIRE/i.test(String(effect.id))?"燃燒":/BLEED|BLOOD/i.test(String(effect.id))?"流血":"持續傷害"));
    return emitPresentation("UNIT_FLOAT_TEXT",{...floatPosition(prior),kind:"DOT",value:actual,label:name,afterDeath:true});
  }

  function emitHealingOverTime(unit,amount,{critical=false,skillId=null}={}){
    const actual=Math.max(0,Math.round(Number(amount)||0));
    if(!actual||!unit?.id)return null;
    const id=String(unit.id),prior=previousUnits.get(id);
    if(!prior)return null;
    resolvedHealing.set(id,(resolvedHealing.get(id)||0)+actual);
    return emitFloat(prior,critical?"HEAL_CRITICAL":"HEAL",actual,{skillId});
  }

  function emitDeath(unit,detail={}){
    if(!unit?.id)return null;
    const previous=previousUnits.get(String(unit.id));
    // Any combat hit already has its own result-derived floating number.
    // Only residual, non-combat damage is still represented by the death delta.
    if(previous&&Number(previous.hp)>0){
      const residual=Math.max(0,Number(previous.hp)-Number(unit.hp||0)-
        Number(resolvedDamage.get(String(unit.id))||0)+Number(resolvedHealing.get(String(unit.id))||0));
      if(residual>0)emitFloat(previous,"DAMAGE",Math.round(residual),{afterDeath:true});
    }
    // A fatal fall/collision still owns its already committed flight path.
    // Link death only to the exact last matching displacement receipt.
    const move=[...queue].reverse().find(e=>e.unitId===unit.id&&e.state===STATE.WALK&&
      ['FORCED_MOVE','AIRBORNE_FORCE','FALL'].includes(e.kind)&&e.path?.length>1&&
      e.path.at(-1).x===Number(unit.x)&&e.path.at(-1).y===Number(unit.y)&&e.path.at(-1).z===Number(unit.z));
    return emit(unit,STATE.DEATH,{duration:durationFor(unit,STATE.DEATH,detail),
      ...(move?{afterSequence:move.sequence,afterProgress:1}:{}),...detail});
  }

  const forceImpactCheckpoint=()=>sequence;
  function bindForcedImpact(checkpoint,impact){
    if(!Number.isSafeInteger(checkpoint)||impact?.type!=="CARD_EFFECT"||
       !Number.isSafeInteger(impact.sequence)||impact.sequence<=checkpoint)return 0;
    const forces=new Map();
    for(const e of queue)if(e.sequence>checkpoint&&e.sequence<impact.sequence&&e.type==="UNIT_ANIMATION"&&
      e.state===STATE.WALK&&["FORCED_MOVE","AIRBORNE_FORCE","FALL"].includes(e.kind)&&e.path?.length>1&&
      e.forceImpactSequence==null){
      e.forceImpactSequence=impact.sequence;forces.set(e.unitId,e);
    }
    for(const e of queue)if(e.sequence>checkpoint&&e.sequence<impact.sequence&&forces.has(e.unitId)&&
      (e.type==="UNIT_FLOAT_TEXT"&&e.kind==="DAMAGE"||e.state===STATE.DEATH&&
       e.afterSequence===forces.get(e.unitId).sequence))e.forceImpactSequence=impact.sequence;
    return forces.size;
  }
  function emitMove(unit,{from=null,path=[],kind="UNIT",duration=null,shieldSupportId=null,shieldSupportFacing=null,arcHeight=null,traversal=false,waveSweep=false,waveSequence=null,waveOriginMode=null,waveContactSequence=null,afterSequence=null,afterProgress=null}={}){
    if(!unit?.id)return null;
    const points=[];
    const push=point=>{
      if(!point)return;
      const next={x:Number(point.x||0),y:Number(point.y||0),z:Number(point.z??point.elevation??0)};
      const last=points[points.length-1];
      if(last&&last.x===next.x&&last.y===next.y&&last.z===next.z)return;
      points.push(next);
    };
    push(from);
    for(const point of path||[])push(point);
    if(String(kind).startsWith("SHIELD_")&&points.length&&
      Number(points.at(-1).x)===Number(unit.x)&&Number(points.at(-1).y)===Number(unit.y)){
      // Preserve authoritative water-surface / shield-step endpoint elevation.
    }else push(unit);
    if(points.length<2)return null;
    const steps=Math.max(1,points.length-1);
    // Only successive committed ordinary steps may share a WALK. Never merge
    // across a hazard, teleport, forced move, attack, other actor or drain.
    const previous=queue.at(-1),last=previous?.path?.at(-1),first=points[0];
    if(traversal&&(kind==="UNIT"||kind==="BOSS_AERIAL_SWEEP")&&duration==null&&previous?.traversal===true&&
       previous.kind===kind&&previous.state===STATE.WALK&&
       String(previous.unitId)===String(unit.id)&&last&&
       last.x===first.x&&last.y===first.y&&last.z===first.z){
      previous.path.push(...points.slice(1));
      previous.duration=Math.max(180,(previous.path.length-1)*160);
      Object.assign(previous,unitSnapshot(unit));
      return previous;
    }
    return emit(unit,STATE.WALK,{
      kind,shieldSupportId,shieldSupportFacing,
      ...(Number.isSafeInteger(afterSequence)?{afterSequence,afterProgress:Math.max(0,Math.min(1,Number(afterProgress??.5)))}:{}),
      ...(Number.isSafeInteger(waveContactSequence)&&waveContactSequence>0?{waveContactSequence}:{}),
      ...(waveSweep===true&&kind==="FORCED_MOVE"&&Number.isSafeInteger(waveSequence)&&waveSequence>0?
        {waveSweep:true,waveSequence,waveOriginMode}:{}),
      ...(traversal?{traversal:true}:{}),
      ...(arcHeight==null?{}:{arcHeight:Math.max(0,Number(arcHeight)||0)}),
      path:points,
      duration:duration==null?(kind==="BOSS_HEAVY_STEP"?310:Math.max(180,steps*160)):duration
    });
  }


  // Presentation only: attach the already-existing passenger entry to the exact
  // committed carrier movement receipts, never recompute a tactical path.
  const transportCheckpoint=()=>{
    // Approach and loaded travel must not merge into a single receipt.
    const previous=queue.at(-1);
    if(previous?.traversal===true)delete previous.traversal;
    return sequence;
  };
  function emitTransport(carrier,passenger,{checkpoint,origin,landing,mode,drop=false,fromZ=null}={}){
    if(!carrier?.id||!passenger?.id||!origin||!landing||!Number.isSafeInteger(checkpoint))return null;
    const point=p=>({x:Number(p.x),y:Number(p.y),z:Number(p.renderZ??p.z??0)});
    const valid=p=>[p.x,p.y,p.z].every(Number.isFinite);
    origin=point(origin);landing=point(landing);
    if(!valid(origin)||!valid(landing))return null;
    const travel=queue.filter(e=>e.sequence>checkpoint&&e.unitId===carrier.id&&e.state===STATE.WALK&&
      e.kind==='UNIT'&&Array.isArray(e.path)&&e.path.length>=2);
    if(!travel.length){
      const at=point(carrier);
      if(!valid(at))return null;
      // Adjacent pickup/release can require no carrier displacement. The
      // stationary existing fly/swim pose provides the genuine time window.
      travel.push(emit(carrier,STATE.WALK,{kind:'UNIT',path:[at,at],duration:300}));
    }
    const transportGroup=travel[0].sequence;
    travel.forEach((e,i)=>{
      const path=e.path.map(point);
      emit(passenger,STATE.WALK,{kind:'TRANSPORT_PASSENGER',transportGroup,transportCarrierId:carrier.id,
        transportMode:mode,transportStage:'CARRY',...(i===0?{transportOrigin:origin}:{}),
        path,duration:e.duration,afterSequence:e.sequence,afterProgress:0});
    });
    const last=travel.at(-1),end=point(last.path.at(-1));
    return emit(passenger,STATE.WALK,{kind:'TRANSPORT_PASSENGER',transportGroup,transportCarrierId:carrier.id,
      transportMode:mode,transportStage:'RELEASE',transportDrop:drop===true,
      ...(Number.isFinite(fromZ)?{transportFallFromZ:fromZ}:{}),
      path:[end,landing],duration:drop?420:300,afterSequence:last.sequence,afterProgress:1});
  }
  function linkTransportOutcome(unit,release){
    if(!unit?.id||!Number.isSafeInteger(release?.sequence))return;
    for(const e of queue){
      if(e.unitId!==unit.id||e.sequence<=release.sequence)continue;
      if(e.state===STATE.DEATH||e.state===STATE.HURT||e.type==='UNIT_FLOAT_TEXT'){
        e.afterSequence=release.sequence;e.afterProgress=1;
      }
    }
  }

  function queued(unitId,...states){
    const wanted=new Set(states.map(normalizeState));
    return queue.some(event=>String(event.unitId)===String(unitId)&&wanted.has(event.state));
  }

  function observe(snapshot){
    const current=new Map();
    for(const unit of snapshot?.units||[]){
      current.set(String(unit.id),{...unit});
      const previous=previousUnits.get(String(unit.id));
      if(previous){
        const moved=Number(previous.x)!==Number(unit.x)||Number(previous.y)!==Number(unit.y)||Number(previous.z)!==Number(unit.z);
        const committedTransit=queue.some(e=>String(e.unitId)===String(unit.id)&&e.transitCommitted===true&&
          Number(e.path?.at(-1)?.x)===Number(unit.x)&&Number(e.path?.at(-1)?.y)===Number(unit.y)&&Number(e.path?.at(-1)?.z)===Number(unit.z));
        if(moved&&!unit.shieldRidingOn&&!queued(unit.id,STATE.WALK)&&!committedTransit){
          const moveEvent=emitMove(unit,{from:previous,path:[unit],kind:"STATE_DELTA"});
          if(moveEvent){
            const tail=queue.pop(),before=queue.findIndex(event=>String(event.unitId)===String(unit.id)&&(event.state===STATE.ATTACK||event.state===STATE.CAST));
            if(before>=0)queue.splice(before,0,tail);else queue.push(tail);
          }
        }
        const hpDelta=Number(unit.hp||0)-Number(previous.hp||0);
        const markedDamage=Number(resolvedDamage.get(String(unit.id))||0);
        const markedHealing=Number(resolvedHealing.get(String(unit.id))||0);
        // Per-event DoT/healing can cancel in net HP; preserve both floats.
        const unknownDelta=hpDelta+markedDamage-markedHealing;
        if(unknownDelta<0){
          const f=emitFloat(unit,"DAMAGE",Math.round(-unknownDelta));
          const force=queue.findLast(e=>String(e.unitId)===String(unit.id)&&e.state===STATE.WALK&&
            ["FORCED_MOVE","AIRBORNE_FORCE","FALL"].includes(e.kind)&&Number.isSafeInteger(e.forceImpactSequence));
          if(f&&force)f.forceImpactSequence=force.forceImpactSequence;
        }
        else if(unknownDelta>0)emitFloat(unit,"HEAL",Math.round(unknownDelta));
        if(hpDelta<0||markedDamage>0){
          if(!queued(unit.id,STATE.HURT,STATE.DEATH)&&!queue.some(e=>String(e.unitId)===String(unit.id)&&e.state===STATE.WALK&&['FORCED_MOVE','AIRBORNE_FORCE','FALL'].includes(e.kind)))emitHit(unit,{damage:Math.max(0,-hpDelta),source:"STATE_DELTA"});
        }
        const former=new Set(abnormalStatuses(previous).map(effect=>effect.id));
        for(const effect of abnormalStatuses(unit)){
          if(former.has(effect.id))continue;
          emitFloat(unit,"STATUS",effect.name);
          former.add(effect.id);
        }
      }
    }
    previousUnits.clear();
    for(const[id,unit]of current)previousUnits.set(id,unit);
    resolvedDamage.clear();
    resolvedHealing.clear();
    return snapshot;
  }

  function drain(){
    if(!queue.length)return[];
    return queue.splice(0,queue.length);
  }

  function clear(){queue.length=0;previousUnits.clear();resolvedDamage.clear();resolvedHealing.clear();}

  return Object.freeze({
    STATE,DEFAULTS,normalizeState,normalizeFacing,visualDefinition,skillState,
    emit,emitPresentation,emitAction,describeAction,motionForSkill,emitHit,emitResolvedHit,emitOutcome,contactLink,markDeathContact,emitDamageOverTime,emitHealingOverTime,emitDeath,emitMove,forceImpactCheckpoint,bindForcedImpact,transportCheckpoint,emitTransport,linkTransportOutcome,abnormalStatuses,statusIndicators,observe,drain,clear
  });
})();

globalThis.UnitAnimationEngine=UnitAnimationEngine;
