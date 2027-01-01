/**
 * Canonical presentation-only recipe registry. Skill IDs appear here once;
 * dedicated geometry implementations own SHAPES, not hero identities.
 * No gameplay calculations, damage, MP or target validation live here.
 * A new skill can reuse a role without changing BabylonRenderer.
 */
const defs={
  'dance-magic':{
    roles:{SWORD:['safiya_sword_dance','safiya_sword_attack'],CHARM:['safiya_enchantment_dance','sea_siren_lure','demon_seduction'],
      INSPIRE:['safiya_inspiring_dance'],PURIFY:['safiya_purifying_dance'],
      DEATH:['safiya_dance_of_death'],OCEAN:['nereia_ocean_song','sea_siren_song','sea_siren_heal'],HYMN:['angel_hymn']},
    events:[],legacy:'dancerSongVfx'},
  'livia-duality':{roles:{PURIFIED:['livia_purified_nether'],SHADOW_FLURRY:['nether_slash'],BLACK_BLADE:['black_slash']},events:['LIVIA_FLURRY_PATH'],legacy:'liviaDualityVfx'},
  'shield-guard':{roles:{SWAP:['colin_ally_swap'],GUARD:['colin_full_shield_defense'],BASH:['colin_shield_bash']},events:[],status:{GUARD:'FULL_SHIELD_DEFENSE',STUN:'STUN'},legacy:'shieldGuardVfx'},
  'swordsmanship':{
    roles:{CUT:['leon_slash'],GANFAN:['ganfan'],PIERCE:['leon_thrust'],STRIKE:['leon_strike'],FLASH:['lion_flash']},
    events:['UNIT_FLOAT_TEXT','LIVIA_GANFAN_PARRY','LIVIA_GANFAN_BREAK_STANCE'],legacy:'swordsmanshipVfx'},
  'physical-impact':{
    roles:{RAGE_SLASH:['magda_rage_slash'],QUAKE:['magda_leap_quake','red_dragon_wing','lava_giant_quake'],FLAME_STREAM:['red_dragon_breath','red_dragon_aerial_breath'],CLEAVE:['magda_breaking_cleave','felguard_cleave','felguard_armor_break'],EXECUTION:['magda_execution']},
    movementKinds:['BOSS_HEAVY_STEP','BOSS_LAND','BOSS_AERIAL_SWEEP'],events:['UNIT_FLOAT_TEXT'],legacy:'physicalImpactVfx',
    // Contact art is presentation-only. Explicit physiological race data or
    // a neutral spark; unknown races do not receive invented blood.
    contactParticles:{BLOOD:{noFallback:true,atlas:{id:'contact',blend:'alpha',firstFrame:0,frames:12,size:3.1}},
      CHIPS:{noFallback:true,atlas:{id:'contact',blend:'alpha',firstFrame:12,frames:12,size:3.1}},
      GUARD:{noFallback:true,atlas:{id:'contact',blend:'alpha',firstFrame:24,frames:12,size:4.0}}}},
  'holy-blade':{
    roles:{VERDICT:['templar_verdict']},events:['TEMPLAR_VERDICT_IMPACT'],
    legacy:'verdictVfx'},
  'holy-volley':{
    roles:{RAIN:['angel_holy_arrow_rain']},events:[],
    legacy:'holyArrowRainVfx',specializedProjectile:true},
  'projectile':{roles:{},events:['OBJECT_THROW'],legacy:'arrowProjectileVfx',genericProjectile:true},
  'fire-impact':{roles:{},events:['FIRE_BOW_EXPLOSION'],legacy:'fireBowExplosionVfx',
    burst:{noFallback:true,atlas:{id:'fire',frames:35,size:5.0,groundAnchor:.90}}},
  'dimensional':{
    roles:{BOLT:['velsa_arcane_bolt','demon_dark_bolt'],SOUL_DRAIN:['viola_soul_drain'],HELLFIRE:['viola_hellfire'],FIRE_RAIN:['viola_firestorm'],HARVEST:['viola_soul_harvest'],CORRUPTION:['velsa_cognitive_corruption','viola_weakness_curse','viola_blood_curse','viola_slow_curse','demon_imp_hex','demon_enfeeble'],
      FOLD:['velsa_space_fold'],COLLAPSE:['velsa_dimension_collapse'],
      BREAKDOWN:['velsa_existence_breakdown']},events:['VELSA_BACKLASH','SOUL_RETURN'],
    status:{RESOURCE_CHARACTER:'velsa',HELLFIRE:'HELLFIRE_BURN'},legacy:'velsaDimensionalVfx'},
  'arcane':{
    roles:{BOLT:['magic_bolt','demon_ember_bolt'],ANALYZE:['cassandra_magic_bolt'],MANA_BURN:['cassandra_fire_burst'],
      DISPEL:['cassandra_frost','darkelf_unbind'],DISSOLVE:['cassandra_dissolve'],
      ALCHEMY_MANA:['alchemy_mana_stone'],ALCHEMY_HEAL:['alchemy_healing_potion'],
      ALCHEMY_POWER:['alchemy_power_potion'],ALCHEMY_SWIFT:['alchemy_swiftness_potion'],ALCHEMY_POISON:['alchemy_poison_potion'],ALCHEMY_SHELL:['alchemy_hard_shell_potion'],
      ALCHEMY_BLAST:['alchemy_explosion'],ALCHEMY_TERRAIN:['alchemy_world_transmutation']},events:[],
    compactSkills:['darkelf_unbind'],particles:{DISPEL:{rgb:[.47,.27,.92],lift:.35,progress:.43,atlas:{id:"dark",frames:28,size:4.2}}},
    status:{ANALYSIS:'CASSANDRA_ANALYSIS'},legacy:'cassandraArcaneVfx'},
  'shadow-elemental':{
    roles:{STEP:['shadow_step'],SLASH:['nether_slash'],ENCHANT:['elemental_enchant'],
      ELEMENT_CONTACT:['bow_shot','black_slash']},events:[],
    status:{WEAPON_ENCHANT:'WEAPON_ENCHANT'},legacy:'liviaCombatVfx'},
  'nature-growth':{
    roles:{ARC:['ophi_eagle_arc_shot'],BASIC:['ophi_elven_shot'],
      TRIPLE:['ophi_triple_shot'],BACK:['ophi_backstep_shot'],
      WRATH:['ophi_forest_wrath'],SONG:['ophi_healing_song'],ENTANGLE:['ophi_forest_entangle']},
      events:['OPHI_FOREST_SOUL_COLLECT'],
    status:{SONG:'OPHI_HEALING_SONG',ENTANGLE:'FOREST_ENTANGLED'},legacy:'ophiNatureVfx'},
  // Shared effect behaviors, not per-character JS files. Existing canonical
  // tsunami, whirlpool and smoke meshes remain with Water/EnvironmentRenderer.
  'holy-ritual':{
    roles:{JUDGEMENT:['saint_judgement','angel_soulkeeper_bolt','church_holy_bolt'],HEAL:['saint_hero_heal','templar_healing','angel_heal','church_bishop_heal'],
      PURIFY:['saint_hero_dispel','church_bishop_dispel'],BLESS:['saint_hero_blessing'],
      SANCTUARY:['saint_sanctuary'],SLASH:['templar_holy_slash'],
      CHARGE:['templar_charge'],SHIELD:['templar_holy_shield']},events:[],
    compactSkills:['templar_healing','templar_holy_shield','angel_soulkeeper_bolt','church_holy_bolt','angel_heal','church_bishop_heal','church_bishop_dispel','saint_hero_blessing'],
    // Reuse the existing 48x48 snow-star texture as a holy sparkle. Ordinary
    // spell recipes use a single short burst, never a continuous emitter.
    particles:{JUDGEMENT:{rgb:[1,.78,.30],lift:.6,progress:.55,atlas:{id:"holy-bless-v1",retainDecoded:true,firstFrame:22,frames:16,size:4.2}},
      HEAL:{rgb:[.45,1,.72],lift:1.3,progress:.08,atlas:{id:"holy-bless-v1",retainDecoded:true,firstFrame:0,frames:22,size:3.4}},
      PURIFY:{rgb:[.65,.90,1],lift:.9,progress:.12,atlas:{id:"holy-bless-v1",retainDecoded:true,firstFrame:22,frames:16,size:4.2}},
      SHIELD:{rgb:[1,.78,.38],lift:.9,progress:.12,atlas:{id:"holy-bless-v1",retainDecoded:true,firstFrame:38,frames:26,size:3.6}},
      BLESS:{rgb:[1,.78,.38],lift:.9,progress:.12,atlas:{id:"holy-bless-v1",retainDecoded:true,firstFrame:38,frames:26,size:3.6}}},
    status:{OVERHEAL:'SAINT_OVERHEAL_SHIELD',BLESSING:'ROYAL_BLESSING',
      GRACE:'GRACE',HP_LINK:'TEMPLAR_HP_LINK',HOLY_SHIELD:'HOLY_SHIELD'},
    legacy:'holyRitualVfx'},
  'aquatic-magic':{
    roles:{THRUST:['nereia_trident_thrust','sea_trident_thrust'],THROW:['nereia_trident_throw','sea_trident_throw'],
      BULLET:['nereia_water_bullet','sea_water_bolt'],WHIRLPOOL:['nereia_whirlpool','avreshi_whirlpool','sea_tide_whirlpool','sea_tide_pool','sea_tide_gather','sea_tide_guide'],
      TSUNAMI:['nereia_tsunami'],DRAG:['nereia_deep_drag','avreshi_press']},events:[],
    status:{WATER_SHIELD:'NEREIA_TSUNAMI_WATER_SHIELD'},legacy:'aquaticMagicVfx'},
  'blade-stealth':{
    roles:{DOUBLE:['cat_dual_slash'],BACKSTAB:['cat_backstab'],
      POISON_KNIFE:['cat_poison_knife'],SMOKE:['cat_smoke_bomb'],
      STEAL:['cat_pickpocket'],HIDE:['cat_hide']},events:[],
    status:{POISON:'POISON',STEALTH:'STEALTH'},legacy:'bladeStealthVfx'},
  // Unique geometry not provided by existing forest/sea modules. Tornado,
  // lightning and starfall share the already-existing EnvironmentRenderer
  // funnel, lightning bolt and meteor. No duplicate environment meshes here.
  'wild-magic':{
    roles:{MOONBEAM:['avreshi_moonfire'],PRAYER:['beast_moon_prayer'],NATURE_BURST:['avreshi_wrath'],
      TORNADO:['avreshi_tornado'],LIGHTNING:['avreshi_lightning'],
      METEOR:['avreshi_starfall'],REJUVENATION:['avreshi_rejuvenation'],
      SPEAR_THRUST:['avreshi_spear_thrust'],SPEAR_THROW:['avreshi_spear_throw','beast_fox_javelin'],
      COMMAND_PULSE:['lion_command'],FEAR_PULSE:['lion_roar'],
      POUNCE:['avreshi_pounce'],BITE:['avreshi_bite','demon_hound_bite'],
      CLAW:['avreshi_claw'],SHRED:['avreshi_shred','avreshi_swipe'],HIDE:['avreshi_hide']},
    events:['ITEM_TRANSFER'],compactSkills:['beast_moon_prayer'],particles:{PRAYER:{rgb:[.68,.79,1],lift:1.4,progress:.16}},
    status:{REJUVENATION:'AVRESHI_REJUVENATION'},legacy:'wildMagicVfx'},
  'blood-ritual':{
    roles:{RAZOR:['seraphina_rending_claw','vampire_bleeding_slash','vampire_night_blades','gargoyle_rend'],SHADOW:['seraphina_blood_drain'],
      BURST:['seraphina_blood_burst'],REGEN:['seraphina_regeneration'],NEEDLE:['vampire_blood_needle'],OFFERING:['vampire_blood_sacrifice']},events:[],
    compactSkills:['vampire_blood_sacrifice'],particles:{OFFERING:{rgb:[.91,.10,.23],lift:.85,progress:.60}},
    status:{BLEED:'BLEEDING',AWAKENED_CHARACTER:'seraphina'},legacy:'seraphinaBloodVfx'}
};
const freeze=v=>{
  if(v&&typeof v==='object'&&!Object.isFrozen(v)){
    for(const nested of Object.values(v))freeze(nested);
    Object.freeze(v);
  }
  return v;
};
freeze(defs);
const roleIndex=new Map();
const routes=new Map();
for(const [module,definition] of Object.entries(defs)){
  const bySkill=new Map();
  for(const [role,ids] of Object.entries(definition.roles))for(const skillId of ids){
    if(bySkill.has(skillId))throw Error(`VFX_DUPLICATE_ROLE:${module}:${skillId}`);
    bySkill.set(skillId,role);
    const set=routes.get(skillId)||new Set();set.add(module);routes.set(skillId,set);
  }
  roleIndex.set(module,bySkill);
}
export const VfxDatabase=Object.freeze({
  definitions:defs,
  modules:()=>Object.keys(defs),
  explosionRecipe:()=>defs['fire-impact'].burst,
  contactRecipe:(kind,race)=>{
    const map=defs['physical-impact'].contactParticles;
    if(kind==='BLOCK'||kind==='PARRY')return map.GUARD;
    if(kind!=='PHYSICAL_DAMAGE'&&kind!=='PHYSICAL_CRITICAL')return null;
    if(['STONE_CONSTRUCT','PLANT_MONSTER','ELEMENTAL'].includes(race))return map.CHIPS;
    if(['HUMAN','ANCIENT_HUMAN','ELF','DARK_ELF','ANIMAL','VAMPIRE','CENTAUR','FOXKIN','BOARKIN','CATKIN','DEERKIN','WOLFKIN','DRAGON','AQUATIC','AQUATIC_MONSTER'].includes(race))return map.BLOOD;
    return map.GUARD;
  },
  roleFor:(module,skillId)=>roleIndex.get(module)?.get(skillId)||null,
  isCompactSkill:(module,skillId)=>defs[module]?.compactSkills?.includes(skillId)===true,
  particleRecipe:(module,skillId)=>defs[module]?.compactSkills?.includes(skillId)===true?
    defs[module]?.particles?.[roleIndex.get(module)?.get(skillId)]||null:null,
  skillIds:module=>[...(roleIndex.get(module)?.keys()||[])],
  skillId:(module,role)=>defs[module]?.roles?.[role]?.[0]||null,
  statusId:(module,key)=>defs[module]?.status?.[key]||null,
  eventType:(module,index=0)=>defs[module]?.events?.[index]||null,
  specializedProjectileIds:()=>Object.entries(defs).flatMap(([,d])=>d.specializedProjectile?
    Object.values(d.roles).flat():[]),
  // One event can intentionally serve BOTH a generic arrow and the nature wind trail.
  routeMovement:kind=>Object.keys(defs).filter(module=>defs[module].movementKinds?.includes(kind)),
  routeSkill:skillId=>[...(routes.get(skillId)||[])],
  hasEvent:(module,type)=>defs[module]?.events?.includes(type)===true,
  legacyDiagnostics:()=>Object.fromEntries(Object.entries(defs).map(([k,d])=>[k,d.legacy])),
});
