import {attackWeaponFor} from './equipment-database.js';
/**
 * The original tactical-game.js engagementForecast presentation model,
 * using TacticalEngine/BattleResolution exact official formulas.
 * No RNG, HP, action flags or combat authority is changed by a preview.
 */
import {TacticalEngine} from './tactical-engine.js';
import {BattleResolution} from './battle-resolution.js';
import {SkillDatabase} from './skill-database.js';
import {WeaponMaterialEngine} from './weapon-material-engine.js';
import {CombatContactRules} from './combat-contact-rules.js';

export function officialEngagementForecast({map,attacker,defender,skill,units=[],environmentState=null,
  unitRuntime=globalThis.UnitRuntimeEngine,
  resolution=globalThis.BattleResolution}={}){
  if(!map||!attacker?.alive||!defender?.alive||
    !attacker.character||!defender.character||!skill)return null;
  // Identical effectiveSkill passive logic as the local engagement preview.
  let effective=unitRuntime?.applyResourceScaling?.(attacker,skill)||skill;
  const passives=SkillDatabase.passiveList(attacker.character?.passives);
  const tile=TacticalEngine.tile(map,attacker.x,attacker.y);
  const weapon=attackWeaponFor(attacker,effective);
  const ambush=passives.find(p=>p.id==='AMBUSH');
  if(ambush&&tile?.terrain===ambush.terrain&&weapon?.weaponKind===ambush.weaponKind){
    effective={...effective,power:Number(effective.power||0)*Number(ambush.powerMultiplier||1),
      speed:Number(effective.speed||0)+Number(ambush.speedBonus||0),
      modifiers:{...(effective.modifiers||{})},ambushActive:true};
  }
  const facing=TacticalEngine.facingToward(attacker,defender,attacker.facing);
  const formation=TacticalEngine.formationCombat?.(map,units,attacker,defender,effective,{facing,environmentState,canUseSkill:(u,s)=>unitRuntime?.canUseSkill?.(u,s)??true});
  const helpers=(formation?.contributors||[]).filter(u=>u.id!==attacker.id);
  const helperMagic=opts=>helpers.reduce((sum,u)=>sum+resolution.previewEnchantmentBonus(u,defender,effective,opts),0);
  const estimate=options=>{
    const a={...attacker},d={...defender};
    TacticalEngine.faceToward(a,d);
    return TacticalEngine.resolve(map,a,d,effective,{...options,environmentState,formation}).result;
  };
  const normal=estimate({forceHit:true,disableCrit:true});
  const critical=estimate({forceHit:true,forceCrit:true});
  const hp=Math.max(0,Number(defender.hp||0));
  const maxHp=Math.max(1,Number(defender.character.combat?.hp||hp||1));
  const pct=n=>Math.max(0,Math.min(100,Math.round(n)));
  const guaranteed=normal.guaranteedHit===true;
  const hit=guaranteed?100:pct(normal.hc),crit=pct(normal.cc);
  const type=normal.type;
  const extraNormal=resolution.previewEnchantmentBonus(attacker,defender,effective)+
    resolution.previewInherentBonus(attacker,defender,effective)+helperMagic({});
  const extraCrit=resolution.previewEnchantmentBonus(attacker,defender,effective,{critical:true})+
    resolution.previewInherentBonus(attacker,defender,effective,{critical:true})+helperMagic({critical:true});
  // The rear rank does not inherit the front rank's physical roll. Each
  // participant forecasts its own attack type, terrain, hit and crit.
  const formationRear=(formation?.rear||[]).map(({unit,skill:rearSkill})=>{
    const projected={...unit},target={...defender};TacticalEngine.faceToward(projected,target);
    const effectiveRear=unitRuntime?.applyResourceScaling?.(unit,rearSkill)||rearSkill;
    const defFormation=TacticalEngine.formationCombat?.(map,units,projected,target,effectiveRear,{environmentState,role:'FORMATION_SUPPORT'});
    const roll=options=>TacticalEngine.resolve(map,projected,target,effectiveRear,{...options,environmentState,formation:defFormation}).result;
    const n=roll({forceHit:true,disableCrit:true}),c=roll({forceHit:true,forceCrit:true});
    const bonus=options=>resolution.previewEnchantmentBonus(unit,defender,effectiveRear,options)+resolution.previewInherentBonus(unit,defender,effectiveRear,options);
    return {unitId:unit.id,skillId:rearSkill.id,type:n.type,hit:n.guaranteedHit?100:pct(n.hc),crit:pct(n.cc),normalDamage:Number(n.damage||0)+bonus({}),criticalDamage:Number(c.damage||0)+bonus({critical:true})};
  });
  const rearNormal=formationRear.reduce((sum,row)=>sum+row.normalDamage,0),rearCrit=formationRear.reduce((sum,row)=>sum+row.criticalDamage,0);
  const primaryNormal=Math.max(0,Number(normal.damage||0)+extraNormal),primaryCritical=Math.max(0,Number(critical.damage||0)+extraCrit);
  // Expected HP loss and kill chance use the distribution of separate hit
  // and crit outcomes, capped at current HP (no gameplay RNG or fake multiplier).
  let formationExpectedDamage=null,formationKillChance=null;
  if(formationRear.length){
    let states=new Map([[0,1]]);
    for(const row of [{hit,crit,normalDamage:primaryNormal,criticalDamage:primaryCritical},...formationRear]){
      const next=new Map(),h=row.hit/100,c=row.crit/100;
      for(const [damage,probability] of states)for(const [amount,p] of [[0,1-h],[row.normalDamage,h*(1-c)],[row.criticalDamage,h*c]]){
        if(p<=0)continue;
        const total=Math.min(hp,damage+amount);next.set(total,(next.get(total)||0)+probability*p);
      }
      states=next;
    }
    formationExpectedDamage=[...states].reduce((sum,[damage,probability])=>sum+damage*probability,0);
    formationKillChance=states.get(hp)||0;
  }
  const baseDamage=primaryNormal+rearNormal;
  const physicalCriticalDamage=Math.max(0,Number(critical.damage||0)+extraNormal)+rearNormal;
  const magicCriticalDamage=Math.max(0,Number(normal.damage||0)+extraCrit)+rearNormal;
  const critDamage=primaryCritical+rearCrit;
  const methodOptions=resolution.defenseMethods(defender).map(method=>{
    const rule=method.vs?.[type];
    if(!rule)return{id:method.id,label:method.name,valid:false};
    const blocked=method.method==='GUARD'&&effective?.weapon&&
      attackWeaponFor(attacker,effective)?.affixes?.includes('PHYSICAL_DEFENSE_IGNORE')&&
      method.artifact!==true;
    if(blocked)return{id:method.id,label:method.name,valid:false,bypassed:true};
    const material=WeaponMaterialEngine.defenseMatchup({attacker,defender,skill:effective,method,attackType:type});
    const successRate=material.chance===null?100:pct(material.chance);
    const reduction=method.method==='PARRY'?0:
      Number.isFinite(Number(rule.damageMultiplier))?Number(rule.damageMultiplier):1;
    const guardMultiplier=method.method==='GUARD'?
      Number(defender.character.modifiers?.guardMultiplier??1):1;
    const holyInherent=attackWeaponFor(attacker,effective)?.inherentMagic?.unblockable===true;
    const unblockedExtra=holyInherent?resolution.previewInherentBonus(attacker,defender,effective):0;
    const reducedBase=primaryNormal-unblockedExtra;
    // Material-based STRIKE deflection redirects physical force only; it does
    // not reduce the independent enchantment or inherent magic component.
    const damageIfBlocked=method.physicalOnly===true?
      Math.max(0,Math.round(Number(normal.damage||0)*(effective?.pureHoly?1:reduction))+extraNormal):
      Math.max(0,Math.round(reducedBase*(effective?.pureHoly?1:reduction*guardMultiplier)+unblockedExtra));
    return{id:method.id,label:method.name,valid:true,successRate,damageIfBlocked:damageIfBlocked+rearNormal,
      materialPressure:material.pressure,materialAdvantage:material.materialAdvantage,
      damageIfFailed:baseDamage,hpAfterBlocked:Math.max(0,hp-damageIfBlocked-rearNormal)};
  });
  const evadeFull=pct(Math.max(0,normal.hc-20));
  const evadeGraze=pct(Math.max(0,normal.hc)-evadeFull);
  const evadeMiss=pct(100-evadeFull-evadeGraze);
  return{attackerId:attacker.id,defenderId:defender.id,hp,maxHp,hit,crit,
    formationCount:formation?.participantCount>1?formation.participantCount:0,formationRear,formationExpectedDamage,formationKillChance,primaryNormalDamage:primaryNormal,primaryCriticalDamage:primaryCritical,normalDamage:baseDamage,physicalCriticalDamage,magicCriticalDamage,
    criticalDamage:critDamage,hpAfterNormal:Math.max(0,hp-baseDamage),
    hpAfterCritical:Math.max(0,hp-critDamage),attackType:type,guaranteed,
    evade:{full:evadeFull,graze:evadeGraze,miss:evadeMiss,
      grazeDamage:Math.round(Number(normal.damage||0)*.5)+
        resolution.previewEnchantmentBonus(attacker,defender,effective,{grazeMultiplier:.5})+
        resolution.previewInherentBonus(attacker,defender,effective,{grazeMultiplier:.5})+helperMagic({grazeMultiplier:.5})+rearNormal},
    defenseMethods:methodOptions,
    note:formationRear.length?'前排合擊與後排射擊／魔法各自判定；總傷害為全員命中時預估，命中率為主攻。後排已預先消耗行動，目標陣亡後不再結算剩餘接觸。':'主攻一次命中；物理／附魔各自爆擊。正常／物理爆擊／附魔爆擊／雙爆預測由正式公式計算；護盾、後續連鎖依實際結算。'};
}
