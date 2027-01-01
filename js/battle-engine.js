import {attackWeaponFor,naturalAttackProfile} from './equipment-database.js';
export const BATTLE_RULES={mult:{[-2]:.70,[-1]:.85,0:1,1:1.15,2:1.30},physical:{SLASH:{NONE:1,LIGHT:1,MEDIUM:0,HEAVY:-1,SHIELD:-1},PIERCE:{NONE:1,LIGHT:0,MEDIUM:1,HEAVY:1,SHIELD:-1},STRIKE:{NONE:0,LIGHT:0,MEDIUM:1,HEAVY:1,SHIELD:1},SHOT:{NONE:1,LIGHT:1,MEDIUM:0,HEAVY:-1,SHIELD:-2},FIST:{NONE:0,LIGHT:0,MEDIUM:1,HEAVY:1,SHIELD:0},CLAW:{NONE:2,LIGHT:1,MEDIUM:-1,HEAVY:-2,SHIELD:-1},FANGS:{NONE:1,LIGHT:1,MEDIUM:0,HEAVY:-1,SHIELD:-2},MAGIC:{NONE:0,LIGHT:0,MEDIUM:0,HEAVY:0,SHIELD:0}},elemental:{FIRE:{NATURE:1,WATER:-1},NATURE:{THUNDER:1,FIRE:-1},THUNDER:{WATER:1,NATURE:-1},WATER:{FIRE:1,THUNDER:-1},LIGHT:{DARK:1},HOLY:{DARK:1},DARK:{LIGHT:1,HOLY:-1},NONE:{}},combatParams:{baseHit:85,agiHitStep:2,minHit:15,maxHit:99,baseCrit:5,lukCritStep:.5,agiSpeedStep:4}};
export const BattleEngine=(()=>{
  const R=BATTLE_RULES,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),match=(t,a,b)=>t[a]?.[b]??0,aff=(o,a)=>o?.affixes?.includes(a)??false;
  const MELEE_WEAPON_KINDS=new Set(["SWORD","RAPIER","POLEARM","TRIDENT","HAMMER","KNIFE","CLAW","FIST","FANGS","GREATSWORD","AXE","MACE"]);
  /**
   * One canonical base-stat formula (not a reconstruction of historical
   * approved coefficients): ordinary least squares calibrated on the 37
   * independent characters in main as of 2026-11-20. This module owns both
   * class conversion and runtime 6D adjustment. Base numbers are deterministic.
   * Character statAdjustments are one-time deviations from existing roster
   * values, needed to migrate without changing any existing combat baseline.
   * New units require archetype or explicit statProfile; adjustments optional.
   */
  const STAT_PRIMARY=Object.freeze({"hp":"vit","atk":"str","matk":"int","def":"vit","mdef":"wil"});
  const STAT_SLOPES=Object.freeze({"hp":5.328984,"atk":3.744007,"matk":4.776911,"def":2.683319,"mdef":4.060483});
  const STAT_PROFILES=Object.freeze({
    BOSS:Object.freeze({"hp":269.407265,"atk":31.839892,"matk":3.784712,"def":20.383584,"mdef":15.2742}),
    CASTER:Object.freeze({"hp":147.055449,"atk":15.678935,"matk":11.83483,"def":13.787688,"mdef":17.29386}),
    MELEE:Object.freeze({"hp":177.351464,"atk":31.147898,"matk":-3.00858,"def":29.229369,"mdef":5.872485}),
    RANGED:Object.freeze({"hp":144.209955,"atk":26.674163,"matk":-3.955871,"def":18.743085,"mdef":6.257497}),
    SCOUT:Object.freeze({"hp":47.368125,"atk":-22.464043,"matk":-19.107644,"def":6.533451,"mdef":4.395166}),
    SKIRMISHER:Object.freeze({"hp":160.558711,"atk":30.863864,"matk":-2.099843,"def":22.775199,"mdef":7.183475}),
    TANK:Object.freeze({"hp":199.334945,"atk":27.063095,"matk":3.920126,"def":40.071898,"mdef":13.335088})
  });
  const ARCHETYPE_STAT_PROFILES=Object.freeze({GLADIATOR:"MELEE",RANGED:"RANGED",MELEE:"MELEE",MAGE:"CASTER",DEFENDER:"TANK",MOBILE:"MELEE",DRUID_SHAPESHIFTER:"CASTER",RANGER_CAPTAIN:"RANGED",SHAPESHIFTER:"CASTER",HEALER:"CASTER",COMPANION_SCOUT:"SCOUT",TEMPLAR_HERO:"TANK",SAINT:"CASTER",BLOOD_DUELIST_EVASION_TANK:"SKIRMISHER",AQUATIC_DEFENDER:"TANK",STEALTH_THIEF:"SKIRMISHER",FLYING_ARCHER_SUPPORT:"RANGED",DIMENSION_MAGE:"CASTER"});
  function resolveStatProfile(character={}){
    if(character?.statProfile!=null){
      if(!STAT_PROFILES[character.statProfile])throw new Error('UNKNOWN_STAT_PROFILE:'+character.statProfile);
      return character.statProfile;
    }
    const id=String(character?.archetype||'').toUpperCase();
    if(id&&!ARCHETYPE_STAT_PROFILES[id])throw new Error('UNMAPPED_STAT_ARCHETYPE:'+id);
    return ARCHETYPE_STAT_PROFILES[id]||'MELEE';
  }
  function deriveCombatFromAttributes(baseCombat={},baseAttributes={},attributes={},character={}){
    const profile=STAT_PROFILES[resolveStatProfile(character)];
    const result={...baseCombat};
    for(const [stat,primary] of Object.entries(STAT_PRIMARY)){
      const value=Number(attributes?.[primary]??baseAttributes?.[primary]);
      if(!Number.isFinite(value)||value<0)throw new Error('INVALID_SIXDIM:'+primary);
      const extra=Number(character?.statAdjustments?.[stat]??0);
      if(!Number.isFinite(extra))throw new Error('INVALID_STAT_ADJUSTMENT:'+stat);
      const base=Math.round(profile[stat]+STAT_SLOPES[stat]*value);
      const multiplier=Number(character?.statMultipliers?.[stat]??1);
      if(!Number.isFinite(multiplier)||multiplier<=0)throw new Error('INVALID_STAT_MULTIPLIER:'+stat);
      result[stat]=Math.max(stat==='hp'?1:0,Math.round((base+extra)*multiplier));
    }
    return result;
  }
  function getSkill(c,id){if(!c.skills.includes(id))return null;return SkillDatabase.get(id)}
  function armorTypes(d){return Array.isArray(d?.armor?.types)&&d.armor.types.length?d.armor.types:[d?.armor?.type??"NONE"]}
  // Physical defense still receives STRIKE/SLASH. Only a canonical, opted-in
  // weapon matching its original delivery selects the new armor row.
  function physicalMatch(type,d,weapon=null,attacker=null,skill=null){
    const profile=naturalAttackProfile(weapon,type),row=profile||type;
    const override=attacker&&skill&&profile&&passives(attacker).map(p=>p.armorTierOverride)
      .find(rule=>rule&&rule.skillId===skill.id&&rule.profile===row);
    return armorTypes(d).map(x=>override&&x===override.armor?override.tier:match(R.physical,row,x)).reduce((a,b)=>a+b,0);
  }
  function hasDefenderAffix(d,n){if(aff(d?.guard,n)||aff(d?.armor,n))return true;return Array.isArray(d?.equipment)&&d.equipment.some(x=>aff(x,n))}
  function sumMod(c,k){let n=Number(c?.modifiers?.[k]??0);if(Array.isArray(c?.equipment))for(const e of c.equipment)n+=Number(e?.modifiers?.[k]??0);return n}
  function skillMod(s,k){return Number(s?.modifiers?.[k]??0)}
  function accuracy(c,s){return sumMod(c,"accuracy")+skillMod(s,"accuracy")}
  function evasion(c){return sumMod(c,"evasion")}
  // Explicit relative-AGI ratings. Keep accuracy/evasion as modifier-only APIs
  // for existing inspector/HUD consumers; combat odds do not change.
  function attackAccuracyRating(c,s){return R.combatParams.baseHit+Number(c.attributes.agi)*R.combatParams.agiHitStep+accuracy(c,s)}
  function defenseEvasionRating(c){return Number(c.attributes.agi)*R.combatParams.agiHitStep+evasion(c)}
  function hitChance(a,d,s){const q=R.combatParams;return clamp(attackAccuracyRating(a,s)-defenseEvasionRating(d),q.minHit,q.maxHit)}
  function critChance(a,s){const q=R.combatParams;return clamp(q.baseCrit+a.attributes.luk*q.lukCritStep+sumMod(a,"crit")+skillMod(s,"crit"),0,100)}
  function passives(c){return globalThis.SkillDatabase?.passiveList?.(c?.passives)||[]}
  function hasWeaponKind(c,kind){const wanted=String(kind||"").toUpperCase();return !!wanted&&Object.values(c?.weapons||{}).some(w=>String(w?.weaponKind||"").toUpperCase()===wanted)}
  function actionSpeed(a,s,d=null){
    let skillSpeed=Number(s?.speed??0);
    if(s?.category==="MAGIC"&&skillSpeed<0&&passives(a).some(p=>p.magicNegativeSpeedAsZero===true))skillSpeed=0;
    let passiveBonus=0;
    if(d)for(const passive of passives(a))if(passive.vsWeaponKind&&hasWeaponKind(d,passive.vsWeaponKind))passiveBonus+=Number(passive.speedBonus||0);
    return a.attributes.agi*R.combatParams.agiSpeedStep+sumMod(a,"speed")+skillSpeed+skillMod(s,"speed")+passiveBonus;
  }
  function hasTrait(c,trait){return c?.race===trait||(c?.traits||[]).includes(trait)}
  function traitMultiplier(d,s){let m=1;for(const [trait,value] of Object.entries(s?.traitMultipliers||{}))if(hasTrait(d,trait))m*=Number(value||1);return m}
  function attackClass(w,s,type,opt={}){
    const explicit=String(s?.attackClass||s?.engagement||"").toUpperCase();
    if(explicit==="MELEE"||explicit==="RANGED")return explicit;
    const kind=String(w?.weaponKind||"").toUpperCase(),distance=Number(opt?.distance);
    if(s?.approach||s?.moveToTarget)return"MELEE";
    if(type==="SHOT")return"RANGED";
    if(type==="MAGIC"){
      if(Number.isFinite(distance))return distance<=1&&MELEE_WEAPON_KINDS.has(kind)?"MELEE":"RANGED";
      const maxRange=Number(s?.range?.max);
      return MELEE_WEAPON_KINDS.has(kind)&&Number.isFinite(maxRange)&&maxRange<=1?"MELEE":"RANGED";
    }
    if(MELEE_WEAPON_KINDS.has(kind))return"MELEE";
    if(Number.isFinite(distance)&&distance<=1)return"MELEE";
    return"RANGED";
  }
  function passiveDamageTakenMultiplier(d,w,s,type,opt={}){
    const cls=attackClass(w,s,type,opt),applied=[];let multiplier=1;
    const passives=globalThis.SkillDatabase?.passiveList?.(d?.passives)||[];
    for(const passive of passives){
      for(const rule of passive?.damageTakenRules||[]){
        const wanted=String(rule?.attackClass||"ANY").toUpperCase();
        if(wanted!=="ANY"&&wanted!==cls)continue;
        if(Array.isArray(rule?.attackTypes)&&!rule.attackTypes.includes(type))continue;
        const element=s?.element==="INHERIT"?w?.element:s?.element;
        if(Array.isArray(rule?.elements)&&!rule.elements.includes(element))continue;
        const value=Number(rule?.multiplier??1);if(!Number.isFinite(value)||value<0)continue;
        multiplier*=value;applied.push({passiveId:passive.id,rule:{...rule},multiplier:value});
      }
    }
    return{attackClass:cls,multiplier,applied};
  }
  // Pure elemental component of a weapon enchantment. It has no hit/critical
  // RNG and does not modify HP: the owning attack resolves those once.
  // Damage uses the existing MAGIC armor/element affinity table and damage
  // mitigation; the spell source MATK is captured when enchantment is cast.
  function elementalEnchantmentDamage({matk,bonusPower,element,defender,critical=false,attackClass:originAttackClass,unresistable=false,scaleDefenseWithPower=false}={}){
    if(!defender||!Number.isFinite(Number(matk))||!Number.isFinite(Number(bonusPower)))return 0;
    const et=unresistable?0:match(R.elemental,element,defender?.armor?.element),pt=unresistable?0:physicalMatch("MAGIC",defender);
    // Opted-in inherent bonuses are a fraction of a normal magic hit:
    // apply that fraction to the defense deduction too. Spell enchantments
    // and non-opted-in effects retain the full base deduction.
    const power=Number(bonusPower), defense=unresistable?0:Number(defender.combat?.mdef||0)*.5;
    const tier=clamp(pt+et,-2,2);
    const raw=Math.max(1,Number(matk)*power-defense*(scaleDefenseWithPower===true?power:1));
    const sourceSkill={attackType:"MAGIC",attackClass:originAttackClass,element};
    const passiveTaken=passiveDamageTakenMultiplier(defender,null,sourceSkill,"MAGIC");
    const taken=unresistable?1:Number(defender?.modifiers?.damageTakenMultiplier??1)*passiveTaken.multiplier;
    return Math.round(raw*R.mult[tier]*taken*(critical?1.5:1));
  }
  function calculate(a,d,s,opt={}){
    const w=attackWeaponFor(a,s),type=s.attackType==="INHERIT"?w?.attackType:s.attackType,el=s.element==="INHERIT"?w?.element:s.element,basePt=physicalMatch(type,d,w,a,s),rawEt=match(R.elemental,el,d.armor.element),ignoreElementResistance=rawEt<0&&passives(a).some(p=>p.ignoreElementResistance===true),et=ignoreElementResistance?0:rawEt,aid=aff(w,"PHYSICAL_DEFENSE_IGNORE"),aia=aff(w,"IGNORE_ARMOR_DISADVANTAGE"),parry=hasDefenderAffix(d,"ARTIFACT_PARRY")&&(aid||aia);let ignore=aid&&!parry,armorDisadvIgnored=aia&&!parry,pt=basePt;if(armorDisadvIgnored&&pt<0)pt=0;const tierRaw=pt+et,tier=s?.pureHoly?0:clamp(tierRaw,-2,2),m=R.mult[tier],magic=type==="MAGIC",offenseStat=String(s?.offenseStat||(magic?"MATK":"ATK")).toUpperCase(),defenseStat=String(s?.defenseStat||(magic?"MDEF":"DEF")).toUpperCase(),off=Number(a.combat[offenseStat.toLowerCase()]??(magic?a.combat.matk:a.combat.atk)),defBase=Number(d.combat[defenseStat.toLowerCase()]??(magic?d.combat.mdef:d.combat.def)),def=s?.pureHoly?0:(defenseStat==="DEF"&&ignore?0:defBase),raw=Math.max(1,off*s.power*Number(a?.modifiers?.powerMultiplier??1)-def*.5),hc=hitChance(a,d,s),cc=critChance(a,s),spd=actionSpeed(a,s,d),traitM=traitMultiplier(d,s),passiveTaken=passiveDamageTakenMultiplier(d,w,s,type,opt);
    const guaranteed=aff(w,"GUARANTEED_HIT")||aff(s,"GUARANTEED_HIT"),hitRoll=opt.forceMiss||opt.forceHit||guaranteed?null:(typeof opt.random==="function"?opt.random():Math.random())*100;
    let hit=opt.forceMiss?false:opt.forceHit?true:(guaranteed?true:hitRoll<hc);
    const critRoll=hit&&!opt.forceCrit&&!opt.disableCrit?(typeof opt.random==="function"?opt.random():Math.random())*100:null,crit=hit&&(opt.forceCrit?true:(!opt.disableCrit&&critRoll<cc)),damageTakenM=s?.pureHoly?1:Number(d?.modifiers?.damageTakenMultiplier??1)*passiveTaken.multiplier,damage=hit?Math.round(raw*m*traitM*damageTakenM*(crit?1.5:1)*Number(a?.modifiers?.damageDealtMultiplier??1)*
      (s.waterMagic===true?Number(a?.modifiers?.waterMagicPowerMultiplier??1):1)):0;
    return{weapon:w,type,el,basePt,pt,rawEt,et,ignoreElementResistance,tierRaw,tier,m,ignore,armorDisadvIgnored,artifactParry:parry,offenseStat,defenseStat,off,def,raw,hc,cc,spd,traitMultiplier:traitM,attackClass:passiveTaken.attackClass,passiveDamageTakenMultiplier:passiveTaken.multiplier,passiveDamageTakenRules:passiveTaken.applied,damageTakenMultiplier:damageTakenM,accuracy:accuracy(a,s),evasion:evasion(d),hitRoll,critRoll,guaranteedHit:guaranteed,hit,crit,damage,hpAfter:Math.max(0,d.combat.hp-damage)}
  }
  return{getSkill,calculate,elementalEnchantmentDamage,deriveCombatFromAttributes,resolveStatProfile,STAT_PROFILES,STAT_SLOPES,armorTypes,physicalMatch,hitChance,critChance,actionSpeed,accuracy,evasion,attackAccuracyRating,defenseEvasionRating,traitMultiplier,attackClass,passiveDamageTakenMultiplier}
})();
globalThis.BATTLE_RULES=BATTLE_RULES;
globalThis.BattleEngine=BattleEngine;
