/** Declarative resource profiles. Character identity never owns an executor.
 * These values are the existing authored balance and skill variants, not logic. */
const LIVIA_RESOURCE_LABEL="水晶掛墜";

export const RESOURCE_PROFILES=Object.freeze({
  // Presentation colors use the historical authored palette, independently of resource math.
  redemption:Object.freeze({label:"罪印",max:3,initial:0,naturalRecovery:0,color:"#b3a3d9"}),
  sanity:Object.freeze({color:"#8D5BD6"}),
  faith:Object.freeze({color:"#E4B448",cardColor:"#B78318"}),
  humidity:Object.freeze({color:"#14B8E6"}),
  forestSoul:Object.freeze({color:"#38AD78"}),
  holyPower:Object.freeze({color:"#F4CE63"}),
  soulStone:Object.freeze({label:"靈魂石",max:3,initial:0,naturalRecovery:0,color:"#9A6CE8"}),
  reputation:Object.freeze({label:"聲望",max:100,initial:0,naturalRecovery:0,
    // Permanent within one match; each effective performance is counted once.
    rangeThresholds:[0,35,70],rangeRadii:[1,2,3],
    swordComboGain:10,returnGain:10,deathKillGain:15,supportGain:5,
    // Canonical stylistic contract: never fall back to the default purple meter.
    color:"#EC4899",glow:true}),
  ferality:Object.freeze({label:"獸化程度",max:100,initial:0,naturalRecovery:0,
    color:"#D97726",berserkColor:"#C53A30",
    thresholds:[0,50,80,100],meleeDamageBonus:[0,.05,.10,.15],
    gains:{backstab:20,dualContact:8,evade:6,kill:15},
    ultimateBleedingMultiplier:1.20}),
  astralPower:Object.freeze({label:"星能",max:100,initial:0,naturalRecovery:0,
    color:"#8A9CDB",moonlightResonanceMaxRatio:.5}),
  // EffectEngine awards damage credits (DIRECT = actual HP loss, BLEED = HP loss / 2).
  // Convert those credits once, here, to 30% direct / 15% bleed,
  // with a shared 35-point cap across one committed multi-target skill.
  blood:Object.freeze({label:"血能",color:"#C32D48",damageCreditMultiplier:.30,skillGainCap:35}),
  rage:Object.freeze({label:'憤怒',max:100,initial:0,naturalRecovery:0,color:'#C53838',
    // First-playtest values live HERE; no hero-specific second resource store.
    damagePerPoint:8,slashBonus:8,killBonus:15,controlResistance:40,
    // Maximum bonus to ordinary attack skill power at full Rage (+30%).
    attackPowerBonusMaxRatio:.30,
    // Horizontal impulse = the existing Starfall shockwave's authored 2 tiles.
    // Both Magda strikes reuse Starfall's horizontal-unresisted displacement
    // semantics; armor-specific immunity still belongs to BattleResolution.
    uppercutLift:4,shockwaveLift:3,shockwavePushDistance:2,executeMaxHpRatio:.50}),
  duality:Object.freeze({
    label:LIVIA_RESOURCE_LABEL,max:100,initial:50,naturalRecovery:0,color:'#8429C8',trackColor:'#2459DF',
    polarity:{center:50,blueFull:0,purpleFull:100,roundRecovery:10,holdFullFutureRounds:1,
      skillDeltas:{shadow_step:18,nether_slash:22},fullFormStatBonusRatio:.15,
      corruptionRiskIncreasePerRound:.1},
    berserk:{type:'BERSERK',damageMultiplier:1.25,releaseAt:50},
    manaWells:{recovery:24,perRound:1,maxPerTeam:3},
    spatialDistortion:{durationFutureRounds:2,displaceChance:.35},
    spellForms:{
      nether_slash:{
        blue:{name:'奧義・淨界斬',category:'SPECIAL',target:'TILE',targetType:'AOE',
          range:{min:1,max:4},shape:'FAN',radius:0,
          purifiedSlash:{length:4,powerMultiplier:2.0},support:false,
          description:`向前方扇形斬擊敵軍。施放後${LIVIA_RESOURCE_LABEL}回到中央。`},
        purple:{name:'奧義・幽影連斬',hitCount:4,
          description:'連續斬擊敵人。維持紫色滿值，逐回合提高失控風險。'}},
      shadow_step:{purple:{name:'幽影步・高維解放',
        description:'瞬移至合法空地，結束本次行動。延長紫色滿值的恢復停頓並提高失控風險。'}}},
    magicResist:{affix:'MAGIC_RESIST',procChance:.3,damageMultiplier:.5}
  })
});

// A pure presentation query. Unknown keys never inherit Sanity's color.
// Card faith retains the original darker gold on its light plate.
export function resourceAppearance(key){
  const profile=Object.hasOwn(RESOURCE_PROFILES,key)?RESOURCE_PROFILES[key]:null;
  return {color:profile?.color||"#8B98A7",
    cardColor:profile?.cardColor||profile?.color||"#AEB8C4",
    trackColor:profile?.trackColor||null,glow:profile?.glow===true};
}

// Older live rooms may still carry a previous display label. The UI uses
// the current profile for this resource without changing the received state.
export function resourceDisplayLabel(key,label){
  return key==="duality"?RESOURCE_PROFILES.duality.label:(label||key.toUpperCase());
}
