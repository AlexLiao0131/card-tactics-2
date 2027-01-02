// Exact matches against the authored model clips and the canonical loadout skill IDs.
// Omitted states/skills deliberately retain the established game renderer.
const slice='Melee_1H_Attack_Slice_Diagonal', stab='Melee_2H_Attack_Stab',
 bow='Ranged_Bow_Release', aim='Ranged_Bow_Aiming_Idle',
 cast='Ranged_Magic_Spellcasting', shoot='Ranged_Magic_Shoot',
 raise='Ranged_Magic_Raise', twoSlice='Melee_2H_Attack_Slice',
 chop='Melee_2H_Attack_Chop', si='Idle_Loop', sw='Walk_Loop';
const safiyaSwordDance='CT2_Safiya_SwordDance_ThreeBeat';
// The exported sword's edge checkpoint sweeps forward in these windows:
// diagonal (0-.35), horizontal (.35-.725), then chop (.725-1).
// The middle value is the forward contact, matched to each receipt's midpoint.
const safiyaBeats=Object.freeze([[0,.193,.35],[.35,.512,.725],[.725,.928,1]].map(Object.freeze));
// Merlian's 65-frame track has two guard frames between three gestures.
// Contact is the middle of each authored range, independent of action duration.
const merlianCast='CT2_Merlian_CastAndThrow';
const directedCast={ranges:[[0,10/64,20/64]]};
const areaCast={ranges:[[22/64,32/64,42/64]]};
const flaskRelease={ranges:[[44/64,54/64,1]]};
const gesture=contact=>({ranges:[[0,contact,1]]});
export const MODEL_ROUTES=Object.freeze({
 darkelf_oathblade:{mobileRgba:true,proceduralHumanoidWater:true,hurt:'CT2_Common_Hurt',block:'CT2_Common_Block',dodge:'CT2_Common_Dodge',death:'CT2_Common_Death',keepModelOnUnsupportedCombat:true,skills:{slash:slice}},
 darkelf_wayfarer:{mobileRgba:true,proceduralHumanoidWater:true,hurt:'CT2_Common_Hurt',block:'CT2_Common_Block',dodge:'CT2_Common_Dodge',death:'CT2_Common_Death',keepModelOnUnsupportedCombat:true,skills:{kahn_knife:slice}},
 darkelf_hexarcher:{mobileRgba:true,proceduralHumanoidWater:true,hurt:'CT2_Common_Hurt',block:'CT2_Common_Block',dodge:'CT2_Common_Dodge',death:'CT2_Common_Death',keepModelOnUnsupportedCombat:true,idle:aim,skills:{imperial_bow_shot:bow,reina_command_shot:bow}},
 darkelf_veilweaver:{mobileRgba:true,proceduralHumanoidWater:true,hurt:'CT2_Common_Hurt',block:'CT2_Common_Block',dodge:'CT2_Common_Dodge',death:'CT2_Common_Death',keepModelOnUnsupportedCombat:true,skills:{magic_bolt:shoot,darkelf_smoke:cast}},
 darkelf_bondbreaker:{mobileRgba:true,proceduralHumanoidWater:true,hurt:'CT2_Common_Hurt',block:'CT2_Common_Block',dodge:'CT2_Common_Dodge',death:'CT2_Common_Death',keepModelOnUnsupportedCombat:true,skills:{magic_bolt:shoot,darkelf_unbind:cast}},
 beast_centaur_archer:{assetId:'beast_centaur_shared',hiddenMeshPrefixes:['Centaur_axe_weapon'],idle:'CT2_Centaur_BOW_Ready',walk:'CT2_Centaur_BOW_Gallop',attack:'CT2_Centaur_BOW_Attack',hurt:'CT2_Centaur_BOW_Hurt',death:'CT2_Centaur_BOW_Death',keepModelOnUnsupportedCombat:true,skills:{beast_centaur_shot:'CT2_Centaur_BOW_Attack',reina_command_shot:'CT2_Centaur_BOW_Attack'},contact:.55,bowRelease:{skillId:'beast_centaur_shot',skillIds:['reina_command_shot'],clip:'CT2_Centaur_BOW_Attack',phase:.55,socketBone:'CentaurBowArrow'}},
 beast_centaur_axe:{assetId:'beast_centaur_shared',hiddenMeshPrefixes:['Centaur_bow_weapon'],idle:'CT2_Centaur_AXE_Ready',walk:'CT2_Centaur_AXE_Gallop',attack:'CT2_Centaur_AXE_Attack',hurt:'CT2_Centaur_AXE_Hurt',death:'CT2_Centaur_AXE_Death',keepModelOnUnsupportedCombat:true,skills:{beast_centaur_cleave:'CT2_Centaur_AXE_Attack',beast_centaur_charge:'CT2_Centaur_AXE_Gallop',cavalry_trample:'CT2_Centaur_AXE_Trample'},contact:.55},
 beast_foxkin:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:'CT2_Fox_JavelinThrow',hurt:'CT2_Fox_Hurt',death:'CT2_Fox_Death',keepModelOnUnsupportedCombat:true,skills:{beast_fox_javelin:'CT2_Fox_JavelinThrow'},contact:.50},
 beast_boarkin:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:'CT2_Boar_TuskImpact',hurt:'CT2_Boar_Hurt',death:'CT2_Boar_Death',keepModelOnUnsupportedCombat:true,skills:{beast_boar_tusk:'CT2_Boar_TuskImpact'}},
 beast_catkin:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:'Melee_1H_Attack_Stab',hurt:'CT2_Cat_Hurt',death:'CT2_Cat_Death',keepModelOnUnsupportedCombat:true,skills:{beast_cat_stab:'Melee_1H_Attack_Stab'}},
 beast_moon_priest:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:'Ranged_Magic_Spellcasting',hurt:'CT2_Deer_Hurt',death:'CT2_Deer_Death',keepModelOnUnsupportedCombat:true,skills:{magic_bolt:'Ranged_Magic_Spellcasting',beast_moon_prayer:'Ranged_Magic_Raise'}},
 beast_lion_king:{idle:'Idle',walk:'Walk',attack:'Claw Strike',hurt:'Hit',death:'Death',mobileRgba:true,keepModelOnUnsupportedCombat:true,skills:{lion_fist:'Punch',lion_claw:'Claw Strike',lion_bite:'Bite',lion_command:'Roar',lion_roar:'Roar'}},
 beast_wolfkin:{idle:'Idle',walk:'Walk',attack:'Claw Strike',hurt:'Hit',death:'Death',keepModelOnUnsupportedCombat:true,skills:{beast_wolf_claw:'Claw Strike'}},
 vampire_swordsman:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:slice,skills:{vampire_bleeding_slash:slice},keepModelOnUnsupportedCombat:true},
 vampire_assassin:{idle:si,walk:sw,attack:'CT2_Mila_DualDagger_CrossCut',skills:{vampire_night_blades:'CT2_Mila_DualDagger_CrossCut'},keepModelOnUnsupportedCombat:true},
 vampire_gargoyle:{idle:'Idle',walk:'Walk',fly:'Fly',flightCycleMs:1200,attack:'Attack',death:'Die',skills:{gargoyle_rend:'Attack'},keepModelOnUnsupportedCombat:true},
 vampire_blood_mage:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',skills:{vampire_blood_needle:shoot,vampire_blood_sacrifice:cast},keepModelOnUnsupportedCombat:true},
 demon_imp:{idle:'Idle',walk:'Walk',death:'Die',skills:{demon_ember_bolt:'Attack',demon_imp_hex:'Roar'},
  skillSegments:{demon_ember_bolt:gesture(.52),demon_imp_hex:gesture(.71)}},
 demon_warrior:{proceduralHumanoidWater:true,attack:slice,skills:{demon_axe_strike:slice},contact:.57},
 demon_hellhound:{quadrupedWater:'hound',idle:'Idle',walk:'Gallop',attack:'Attack',skills:{demon_hound_bite:'Attack'}},
 demon_succubus:{proceduralHumanoidWater:true,skills:{demon_dark_bolt:cast,demon_seduction:raise,demon_enfeeble:raise}},
 viola:{idle:'combat_idle_01',walk:'combat_floating_move_01',death:'combat_defeat_01',skills:{viola_soul_drain:'CT2_Viola_SoulDrain_SharedSpellSimpleShoot',viola_hellfire:'combat_attack_04',
  viola_firestorm:'combat_attack_03',viola_soul_harvest:'combat_attack_02',
  viola_weakness_curse:'CT2_Viola_SoulDrain_SharedSpellSimpleShoot',viola_blood_curse:'CT2_Viola_SoulDrain_SharedSpellSimpleShoot',viola_slow_curse:'CT2_Viola_SoulDrain_SharedSpellSimpleShoot'},
  skillSegments:{viola_firestorm:gesture(.41),viola_soul_harvest:gesture(.4),
   viola_weakness_curse:gesture(.33),viola_blood_curse:gesture(.33),viola_slow_curse:gesture(.33)}},
 felguard:{proceduralHumanoidWater:true,idle:'Axe_Idle_Ready',attack:twoSlice,skills:{felguard_cleave:twoSlice,felguard_armor_break:chop},contact:.57},
 alchemist:{proceduralHumanoidWater:true,idle:si,walk:sw,skills:{alchemy_healing_potion:'CT2_Merlian_PrepareFlask',alchemy_power_potion:'CT2_Merlian_PrepareFlask',alchemy_swiftness_potion:'CT2_Merlian_PrepareFlask',alchemy_hard_shell_potion:'CT2_Merlian_PrepareFlask',
   alchemist_staff_strike:merlianCast,alchemy_mana_stone:merlianCast,alchemy_poison_potion:'CT2_Merlian_PrepareFlask',
   alchemy_explosion:merlianCast,alchemy_world_transmutation:merlianCast},
  // The canonical ALCH BASIC receipt already carries alchemyVariant: coating
  // prepares the vial beside an ally; only enemy THROW releases it.
  skillVariantMotions:{alchemy_poison_potion:{THROW:{clip:merlianCast,segment:flaskRelease}}},
  skillSegments:{alchemist_staff_strike:directedCast,alchemy_mana_stone:directedCast,alchemy_poison_potion:gesture(.5),
   alchemy_explosion:areaCast,alchemy_world_transmutation:areaCast}},
 safiya:{proceduralHumanoidWater:true,idle:si,walk:sw,walkKinds:['DANCE_STEP'],skills:{safiya_sword_attack:safiyaSwordDance,safiya_sword_dance:safiyaSwordDance,
  safiya_dance_of_death:safiyaSwordDance,safiya_enchantment_dance:'VeilFlourish',
  safiya_inspiring_dance:'VeilFlourish',safiya_purifying_dance:'VeilFlourish'},
  skillSegments:{safiya_sword_attack:{ranges:[safiyaBeats[0]]},safiya_sword_dance:{ordinal:'danceStep',ranges:safiyaBeats},
   safiya_dance_of_death:{ordinal:'deathDanceStep',cycle:true,ranges:safiyaBeats}}},
 magda:{proceduralHumanoidWater:true,idle:si,walk:sw,travelClips:{LEAP:'GroundSmash'},travelPhase:{LEAP:[0,.34]},skills:{
  magda_breaking_cleave:'CT2_Magda_BreakingCleave_FirstPass',magda_rage_slash:'CT2_Magda_BreakingCleave_FirstPass',
  magda_execution:'CT2_Magda_BreakingCleave_FirstPass',magda_leap_quake:'GroundSmash'},
  skillSegments:{magda_leap_quake:{ranges:[[.34,.5,1]]},magda_rage_slash:{ranges:[[0,.535,1]]},magda_execution:{ranges:[[.14,.535,.94]]}}},
 cassandra:{proceduralHumanoidWater:true,idle:si,walk:sw,skills:{cassandra_magic_bolt:'CT2_Cassandra_MagicBolt',cassandra_fire_burst:'CT2_Cassandra_MagicBolt',cassandra_dissolve:'CT2_Cassandra_MagicBolt',cassandra_frost:'CT2_Cassandra_MagicBolt'},
  skillSegments:{cassandra_frost:gesture(.48)}},
 imperial_swordsman:{proceduralHumanoidWater:true,attack:slice,skills:{slash:slice}},
 imperial_spearman:{proceduralHumanoidWater:true,attack:stab,skills:{thrust:stab}},
 imperial_archer:{proceduralHumanoidWater:true,idle:aim,skills:{imperial_bow_shot:bow,reina_command_shot:bow}},
 imperial_heavy_guard:{proceduralHumanoidWater:true,attack:slice,skills:{heavy_slash:slice}},
 imperial_hammer:{proceduralHumanoidWater:true,attack:'Imperial_Hammer_TwoHandHorizontal',skills:{smash:'Imperial_Hammer_TwoHandHorizontal'},contact:.57},
 imperial_mage:{proceduralHumanoidWater:true,skills:{magic_bolt:shoot}},
 imperial_cavalry:{quadrupedWater:'mount',idle:'Idle',walk:'Gallop',skills:{cavalry_trample:'Gallop',cavalry_slash:'MountedCut'}},
 forest_beast:{idle:'Idle',walk:'Walk',skills:{claw:'Attack'},death:'Die'},
 avreshi:{proceduralHumanoidWater:true,idle:si,walk:sw,throwRelease:{skillId:'avreshi_spear_throw',clip:'CT2_Avreshi_SpearThrow',phase:.5,hand:'hand_r',mesh:'avreshi_moon_spear_flint_feathers',socket:'avreshi_moon_spear_grip'},skills:{avreshi_spear_throw:'CT2_Avreshi_SpearThrow',avreshi_spear_thrust:'CT2_Avreshi_MoonSpear_Thrust',avreshi_moonfire:'CT2_Avreshi_Moonfire_Cast',avreshi_tornado:'CT2_Avreshi_Moonfire_Cast',avreshi_lightning:'CT2_Avreshi_Moonfire_Cast',avreshi_rejuvenation:'CT2_Avreshi_Moonfire_Cast',avreshi_starfall:'CT2_Avreshi_Moonfire_Cast'}},
 avreshi_cheetah:{quadrupedWater:'cheetah',idle:'idle',walk:'walk',skills:{avreshi_pounce:'PouncePass',avreshi_bite:'CT2_Cheetah_Bite',avreshi_claw:'CT2_Cheetah_Claw',avreshi_shred:'CT2_Cheetah_Shred',avreshi_swipe:'CT2_Cheetah_Swipe'}},
 avreshi_seal:{idle:'Idle',walk:'Crawl',swim:'Swim',skills:{avreshi_press:'CT2_Seal_Press',avreshi_whirlpool:'CT2_Seal_Whirlpool'},skillVerticalModes:{avreshi_press:['SWIMMING','DIVING'],avreshi_whirlpool:['SWIMMING','DIVING']}},
 avreshi_raven:{idle:'Idle',walk:'Walk',fly:'Fly',skills:{avreshi_share_vision:'CT2_Raven_VisionCall'},skillVerticalModes:{avreshi_share_vision:['FLYING']}},
 elf_shapeshifter:{proceduralHumanoidWater:true,idle:'Melee_Unarmed_Idle',attack:'CT2_Elf_HumanClaw',contact:.54,keepModelOnUnsupportedCombat:true,skills:{claw:'CT2_Elf_HumanClaw'}},
 elf_shapeshifter_bear:{quadrupedWater:'bear',idle:'Idle',walk:'Walk',attack:'CT2_Bear_Maul',contact:.56,keepModelOnUnsupportedCombat:true,skills:{elf_bear_maul:'CT2_Bear_Maul'}},
 elf_ranger:{proceduralHumanoidWater:true,idle:aim,contact:4/41,bowRelease:{skillId:'imperial_bow_shot',skillIds:['reina_command_shot'],clip:bow,phase:4/41,socketBone:'imperial-bow'},skills:{blessed_slash:slice,imperial_bow_shot:bow,reina_command_shot:bow},keepModelOnUnsupportedCombat:true},
 elf_guard:{proceduralHumanoidWater:true,attack:slice,skills:{blessed_slash:slice}},
 elf_priest:{proceduralHumanoidWater:true,skills:{magic_bolt:cast}},
 ophi_eagle:{idle:'Idle',walk:'Walk',fly:'Fly'},
 church_apprentice:{proceduralHumanoidWater:true,attack:slice,skills:{church_slash:slice}},
 church_heavy_knight:{quadrupedWater:'mount',idle:'Idle',walk:'Gallop',attack:'MountedGreatsword',block:'MountedGuard',parry:'MountedGuard',keepModelOnUnsupportedCombat:true,skills:{church_heavy_slash:'MountedGreatsword'}},
 church_templar:{proceduralHumanoidWater:true,attack:twoSlice,skillContacts:{church_holy_bolt:.54},skills:{church_heavy_slash:twoSlice,church_holy_bolt:'CT2_Templar_HolyBolt'}},
 church_bishop:{proceduralHumanoidWater:true,skills:{church_holy_bolt:cast,church_bishop_heal:raise,church_bishop_dispel:raise}},
 church_templar_hero:{proceduralHumanoidWater:true,idle:'Melee_2H_Idle',skillContacts:{templar_charge:{CAST:.54},templar_holy_shield:.54,templar_healing:.54},skillStateClips:{templar_charge:{ATTACK:twoSlice,CAST:'CT2_Templar_HolyGuard'}},skills:{templar_holy_slash:twoSlice,templar_charge:twoSlice,templar_verdict:twoSlice,templar_holy_shield:'CT2_Templar_HolyGuard',templar_healing:'CT2_Templar_Blessing'}},
 church_saint:{proceduralHumanoidWater:true,idle:si,walk:sw,skillContacts:{saint_judgement:.54,saint_sanctuary:.56},skills:{saint_hero_heal:'CT2_Elise_SaintHeroHeal',saint_hero_dispel:'CT2_Elise_SaintHeroHeal',saint_hero_blessing:'CT2_Elise_SaintHeroHeal',saint_judgement:'CT2_Saint_Judgement',saint_sanctuary:'CT2_Saint_Sanctuary'}},
 seraphina:{proceduralHumanoidWater:true,idle:si,walk:sw,skills:{seraphina_rending_claw:'CT2_Seraphina_BloodRendingThrust',seraphina_blood_drain:'CT2_Seraphina_BloodRendingThrust',seraphina_blood_burst:'CT2_BloodBurst_Cast',seraphina_regeneration:'CT2_BloodRegen_Raise'}},
 ancient_red_dragon:{idle:'Idle',walk:'Walk',fly:'Fly',skills:{red_dragon_roar:'Roar',red_dragon_breath:'CT2_Dragon_Breath',red_dragon_aerial_breath:'CT2_Dragon_AerialBreath',red_dragon_wing:'CT2_Dragon_WingBlast',red_dragon_tail:'CT2_Dragon_TailSweep',red_dragon_claw:'CT2_Dragon_Claw'},skillVerticalModes:{red_dragon_aerial_breath:['FLYING'],red_dragon_breath:['GROUND','GROUNDED','LAND',null,undefined],red_dragon_wing:['GROUND','GROUNDED','LAND',null,undefined],red_dragon_tail:['GROUND','GROUNDED','LAND',null,undefined],red_dragon_claw:['GROUND','GROUNDED','LAND',null,undefined]}},
 lava_stone_giant:{idle:'Idle',walk:'Walk',heldObject:{type:'BOULDER',socket:'Hand_R',offset:[0,-.65,.44],idle:'CT2_Giant_RockCarry',walk:'CT2_Giant_RockCarryWalk',skills:{lava_giant_rock:'CT2_Giant_RockThrow',lava_giant_rock_smash:'CT2_Giant_RockSmash'},releasePhase:.5},skills:{lava_giant_smash:'Attack',lava_giant_quake:'CT2_Giant_Quake',lava_giant_toss:'CT2_Giant_Toss'},death:'Die'},
 ancient_treant:{idle:'idle',walk:'move',heldObject:{type:'BOULDER',socket:'hand_r',offset:[0,-.58,.60],idle:'CT2_Treant_RockCarry',walk:'CT2_Treant_RockCarryWalk',skills:{treant_boulder_throw:'CT2_Treant_RockThrow'},releasePhase:.5},skills:{treant_smash:'attack',treant_root_snare:'CT2_Treant_RootSnare'}},
 water_lurker:{idle:'Idle',swim:'Swim',hurt:'Swim',stranded:'Idle',waterlineMesh:'Octopus mesh',skills:{water_tentacle:'TentacleReachCurl',tentacle_lash:'TentacleLash',tentacle_bind:'TentacleBind',tentacle_sink:'TentacleSink',water_ink:'InkExpel'}},
 sea_merfolk_spearman:{proceduralHumanoidWater:true,attack:stab,throwRelease:{skillId:'sea_trident_throw',clip:'CT2_Trident_Throw',phase:.5,hand:'hand_r',mesh:'trident-Trident'},skills:{sea_trident_thrust:stab,sea_trident_throw:'CT2_Trident_Throw'}},
 sea_crab_guard:{proceduralHumanoidWater:true,attack:'Melee_1H_Attack_Chop',skills:{sea_pincer_crush:'Melee_1H_Attack_Chop'}},
 sea_siren:{proceduralHumanoidWater:true,skills:{sea_water_bolt:cast,sea_siren_song:raise,sea_siren_heal:raise,sea_siren_lure:raise}},
 sea_tide_mage:{proceduralHumanoidWater:true,skills:{sea_water_bolt:cast,sea_tide_pool:cast,sea_tide_whirlpool:cast,sea_tide_gather:cast,sea_tide_guide:cast,sea_cataclysm_tsunami:cast}},
 nereia:{proceduralHumanoidWater:true,throwRelease:{skillId:'nereia_trident_throw',clip:'CT2_Trident_Throw',phase:.5,hand:'hand_l',mesh:'nereia_royal_trident'},skills:{nereia_trident_thrust:'CT2_Trident_Thrust',nereia_trident_throw:'CT2_Trident_Throw',nereia_deep_drag:'CT2_Nereia_Whirlpool_Raise_Release',nereia_ocean_song:raise,nereia_whirlpool:'CT2_Nereia_Whirlpool_Raise_Release',nereia_water_bullet:cast,nereia_tsunami:cast}},
 cat_thief_hero:{proceduralHumanoidWater:true,idle:si,walk:sw,skills:{
   cat_dual_slash:'CT2_Mila_DualDagger_CrossCut',cat_feral_feast:'CT2_Mila_DualDagger_CrossCut',
   cat_backstab:'KnifeThrustAndDrop',cat_smoke_bomb:'SmokeRelease',cat_poison_knife:'KnifeRelease'},
  wholeSequence:['cat_dual_slash'],repeatSkills:['cat_feral_feast'],
  skillSegments:{cat_backstab:{ranges:[[0,.5,1]]},cat_smoke_bomb:{ranges:[[0,.5,1]]},
   cat_feral_feast:{perBeat:true,ranges:[[0,.20,.35],[.35,.54,1],[0,.20,.35],[.35,.54,1]]}}},
 angel_penitent:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',attack:twoSlice,hurt:'CT2_Angel_Hurt',dodge:'CT2_Angel_Dodge',block:'CT2_Angel_Block',parry:'CT2_Angel_Block',death:'CT2_Angel_Death',keepModelOnUnsupportedCombat:true,skills:{angel_penitent_slash:twoSlice,angel_redemption:'CT2_ReadyGround'}},
 angel_penitent_redeemed:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',fly:'CT2_Angel_Airborne',flightCycleMs:900,attack:twoSlice,hurt:'CT2_Angel_Hurt',dodge:'CT2_Angel_Dodge',block:'CT2_Angel_Block',parry:'CT2_Angel_Block',death:'CT2_Angel_Death',keepModelOnUnsupportedCombat:true,skills:{angel_penitent_slash:twoSlice,angel_redemption:'CT2_Angel_Airborne'}},
 angel_judicator:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',fly:'CT2_Angel_Airborne',flightCycleMs:900,attack:stab,hurt:'CT2_Angel_Hurt',dodge:'CT2_Angel_Dodge',block:'CT2_Angel_Block',parry:'CT2_Angel_Block',death:'CT2_Angel_Death',keepModelOnUnsupportedCombat:true,skills:{angel_judicator_thrust:stab}},
 angel_sentinel:{idle:aim,walk:'CT2_WalkGround',fly:'CT2_Angel_Airborne',flightCycleMs:900,attack:bow,hurt:'CT2_Angel_Hurt',dodge:'CT2_Angel_Dodge',block:'CT2_Angel_Block',death:'CT2_Angel_Death',keepModelOnUnsupportedCombat:true,skills:{angel_sentinel_shot:bow,reina_command_shot:bow}},
 angel_soulkeeper:{idle:'CT2_ReadyGround',walk:'CT2_WalkGround',fly:'CT2_Angel_Airborne',flightCycleMs:900,attack:cast,hurt:'CT2_Angel_Hurt',dodge:'CT2_Angel_Dodge',block:'CT2_Angel_Block',death:'CT2_Angel_Death',keepModelOnUnsupportedCombat:true,skills:{angel_soulkeeper_bolt:cast,angel_rescue_wounded:'CT2_Angel_Airborne',angel_release_ally:'CT2_Angel_Airborne'}},
 angel_archer_hero:{proceduralHumanoidWater:true,idle:aim,fly:'CT2_Aelesia_Airborne',flightCycleMs:2000/4.45,skills:{angel_bow_shot:bow,angel_holy_shot:bow,angel_heal:raise,reina_command_shot:bow,angel_holy_arrow_rain:bow,angel_hymn:raise},
  // The bow hand holds full draw at .20. The existing volley launches at 280/410 ms.
  bowRelease:{skillId:'angel_holy_arrow_rain',clip:bow,phase:.22,socketBone:'hand_l'},
  skillSegments:{angel_holy_arrow_rain:{ranges:[[0,.15,.34]]},angel_hymn:gesture(.26)}},
 velsa:{proceduralHumanoidWater:true,idle:si,walk:sw,skills:{velsa_dimension_collapse:'CT2_Velsa_DimensionCollapse',velsa_arcane_bolt:'CT2_Velsa_DimensionCollapse',velsa_existence_breakdown:'CT2_Velsa_DimensionCollapse'},
  skillSegments:{velsa_arcane_bolt:gesture(.57),velsa_existence_breakdown:gesture(.57)}},
});
export const GROUND_GAIT=Object.freeze({
 darkelf_oathblade:{walk:"CT2_WalkGround",ready:"CT2_ReadyGround",travel:1.484303},
 darkelf_wayfarer:{walk:"CT2_WalkGround",ready:"CT2_ReadyGround",travel:1.484303},
 darkelf_hexarcher:{walk:"CT2_WalkGround",ready:"CT2_ReadyGround",travel:1.484303},
 darkelf_veilweaver:{walk:"CT2_WalkGround",ready:"CT2_ReadyGround",travel:1.484303},
 darkelf_bondbreaker:{walk:"CT2_WalkGround",ready:"CT2_ReadyGround",travel:1.484303},
 "demon_warrior": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "demon_succubus": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.483141
 },
 "felguard": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_swordsman": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_spearman": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_archer": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_heavy_guard": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_hammer": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "imperial_mage": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "elf_shapeshifter": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "elf_ranger": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "elf_guard": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "elf_priest": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "church_apprentice": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "church_templar": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "church_bishop": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "church_templar_hero": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.483141
 },
 "sea_merfolk_spearman": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "sea_crab_guard": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "sea_siren": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.483141
 },
 "sea_tide_mage": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.484303
 },
 "nereia": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.49747
 },
 "angel_archer_hero": {
  "walk": "CT2_WalkGround",
  "ready": "CT2_ReadyGround",
  "travel": 1.483141
 }
});
const avreshiForms=Object.freeze({avreshi_raven:'avreshi_raven',avreshi_cheetah:'avreshi_cheetah',avreshi_seal:'avreshi_seal',avreshi_human:'avreshi'});
export function resolveActor(unit){
 const id=unit?.characterId;if(!id)return null;
 if(id==='avreshi')return unit.visualId?(avreshiForms[unit.visualId]??null):null;
 if(id==='elf_shapeshifter'&&String(unit.currentForm).toUpperCase()==='BEAR')return 'elf_shapeshifter_bear';
 if(id==='angel_penitent'&&(String(unit.currentForm).toUpperCase()==='REDEEMED'||unit.visualId==='angel_penitent_redeemed'))return 'angel_penitent_redeemed';
 return id;
}
// Presentation receipts originate from UnitAnimationEngine.emit and retain
// type and sequence over the PvP bridge. A preview must never stand in for one.
export function isCommittedCombatMotion(state,event){
 return (state==='ATTACK'||state==='CAST')&&event?.type==='UNIT_ANIMATION'&&
  Number.isSafeInteger(event.sequence)&&event.sequence>0&&!event.preview;
}
function variantMotion(spec,event){
 const variants=spec?.skillVariantMotions?.[event?.skillId];
 return Object.hasOwn(variants??{},event?.alchemyVariant)?variants[event.alchemyVariant]:null;
}
function segmentAt(spec,event,beatIndex=0){
 const segment=variantMotion(spec,event)?.segment??(Object.hasOwn(spec?.skillSegments??{},event?.skillId)?spec.skillSegments[event.skillId]:null);
 if(!segment)return undefined;
 const ordinal=segment.perBeat?beatIndex+1:segment.ordinal?event[segment.ordinal]:1;
 return Number.isSafeInteger(ordinal)&&ordinal>0?(segment.ranges[segment.cycle?(ordinal-1)%segment.ranges.length:ordinal-1]??null):null;
}
// Shared contact ledger used by legacy and authored renderers. Stop
// replaying an attack clip when BattleResolution has ended the contacts.
export function motionBeat(event,progress){
 const count=Math.max(1,Math.floor(Number(event?.hitCount)||1)),t=Math.max(0,Math.min(1,Number(progress)||0))*count;
 const index=Math.min(count-1,Math.floor(t));
 return {index,phase:t-index,finished:index>=Number(event?.performedContacts??count)};
}
export function idleEffectMotion(spec,unit){
 if(unit?.verticalMode&&!['GROUND','GROUNDED','LAND'].includes(unit.verticalMode))return null;
 const effects=(unit?.effects??[]).filter(e=>e&&(e.remaining==null||Number(e.remaining)>0));
 const stance=effects.map(e=>spec?.stanceEffects?.[e.id]).find(Boolean);
 return stance??spec?.idleEffects?.find(rule=>effects.some(e=>e.id===rule.id&&e.type===rule.type))??null;
}
export function idleEffectLoopPhase(rule,chosen,marker,now){
 if(rule?.clip!==chosen||!(rule?.cycleMs>0)){marker.idleEffectLoop=null;return null;}
 if(marker.idleEffectLoop?.clip!==chosen)marker.idleEffectLoop={clip:chosen,startedAt:now};
 return (Math.max(0,now-marker.idleEffectLoop.startedAt)%rule.cycleMs)/rule.cycleMs;
}
export function sampleMotionPhase(spec,state,event,progress,unit){
 let p=Math.min(1,Math.max(0,progress));
 if(state==='IDLE'&&!mobilityMotion(spec,unit,state,event)){
  const stance=idleEffectMotion(spec,unit);if(Number.isFinite(stance?.phase))return stance.phase;
 }
 if(state==='WALK'&&spec?.travelPhase?.[event?.kind]){
  const [start,end]=spec.travelPhase[event.kind];
  return start+p*(end-start);
 }
 if(state!=='ATTACK'&&state!=='CAST')return p;
 let beatIndex=0;
 if(spec?.repeatSkills?.includes(event?.skillId)){
  const beat=motionBeat(event,p);
  if(beat.finished)return 1;
  beatIndex=beat.index;p=beat.phase;
 }
 const range=segmentAt(spec,event,beatIndex);
 if(range){
  const [start,contact,end]=range;
  return p<=.5?start+2*p*(contact-start):contact+2*(p-.5)*(end-contact);
 }
 const specificContact=spec?.skillContacts?.[event?.skillId];
 const g=(typeof specificContact==='object'?specificContact?.[state]:specificContact)??spec?.contact;
 return g==null?p:p<.5?p*2*g:g+(p-.5)*2*(1-g);
}
export function mobilityMotion(spec,unit,state,event={},support=false){
 if(!spec||unit?.heldObjectType||unit?.shieldRidingOn||unit?.aquaticStranded)return null;
 if(state==='WALK'&&spec.travelClips?.[event?.kind]&&(!event?.preview||spec.travelPhase?.[event.kind]))return spec.travelClips[event.kind];
 if(!spec.mobility)return null;
 if(support&&state==='IDLE')return spec.mobility.support??null;
 if(state==='WALK'&&(!event?.preview||spec.travelPhase?.[event.kind]))return spec.mobility.travel?.[event?.kind]??null;
 if(state==='IDLE')return spec.mobility.rest?.[unit?.shieldMobilityMode]??null;
 return null;
}
export function heldObjectMotion(spec,unit,state,event={}){
 const hold=spec?.heldObject;if(!hold||event.preview||unit?.shieldRidingOn||unit?.shieldPassengerId||unit?.aquaticStranded)return null;
 const object=event.presentationObject;
 if(state==='ATTACK'&&isCommittedCombatMotion(state,event)&&object?.type===hold.type&&object.id!=null)
  return hold.skills?.[event.skillId]??null;
 if(unit?.heldObjectType!==hold.type)return null;
 if(state==='IDLE'||['HURT','BLOCK','PARRY','DODGE'].includes(state))return hold.idle;
 if(state==='WALK'&&['UNIT','STATE_DELTA',null,undefined].includes(event.kind)&&!event.motion)return hold.walk;
 return null;
}
export function isWaveSweep(event){
 return event?.type==='UNIT_ANIMATION'&&event.state==='WALK'&&event.kind==='FORCED_MOVE'&&
  event.waveSweep===true&&!event.preview&&Array.isArray(event.path)&&event.path.length>=2;
}
export function isForcedDisplacement(event){
 return event?.state==='WALK'&&['FORCED_MOVE','AIRBORNE_FORCE','FALL'].includes(event.kind)&&Array.isArray(event.path)&&event.path.length>1;
}
export function selectMotion(spec,unit,state,event={},gait=null){
 const held=heldObjectMotion(spec,unit,state,event);
 if(held)return held;
 const mobility=mobilityMotion(spec,unit,state,event);
 if(mobility)return mobility;
 if(!spec||unit?.heldObjectType||unit?.shieldRidingOn||unit?.shieldPassengerId)return null;
 // A visual route only: canonical aquatic footing and ability restrictions still own the state.
 if(unit?.aquaticStranded)return ['IDLE','HURT'].includes(state)?spec.stranded??null:null;
 const vertical=unit?.verticalMode;
 if(state==='IDLE'){
  if(vertical==='FLYING')return spec.fly??null;
  if(['DIVING','SINKING','SWIMMING'].includes(vertical))return spec.swim??null;
  return idleEffectMotion(spec,unit)?.clip??spec.idle??gait?.ready??null;
 }
 if(state==='WALK'){
  if(isForcedDisplacement(event)&&!isWaveSweep(event))return spec.hurt??null;
  if(event.motion||(!['UNIT','STATE_DELTA',null,undefined].includes(event.kind)&&!spec.walkKinds?.includes(event.kind)))return null;
  if(vertical==='FLYING')return spec.fly??null;
  if(['DIVING','SWIMMING'].includes(vertical))return spec.swim??null;
  return spec.walkClips?.[event.kind]??spec.walk??gait?.walk??null;
 }
 if(state==='HURT')return spec.hurt??null;
 if(state==='DODGE')return spec.dodge??null;
 if(state==='PARRY')return spec.parry??null;
 if(state==='BLOCK')return spec.block??null;
 if(state==='DEATH')return spec.death??null;
 if(state!=='CAST'&&state!=='ATTACK')return null;
 const aquaticPreview=event.preview===true&&['DIVING','SINKING','SWIMMING'].includes(vertical)?spec.swim??null:null;
 const skill=event.skillId;
 // Do not borrow a visual for an unrelated skill or a later sub-hit of a baked combo.
 if(skill){
  if(spec.wholeSequence?.includes(skill)&&(event.danceStep!=null||event.deathDanceStep!=null||Number(event.hitCount||1)<=1))return null;
  const stateRoutes=spec.skillStateClips?.[skill];
  const authored=stateRoutes?(stateRoutes[state]??null):(variantMotion(spec,event)?.clip??(Object.hasOwn(spec.skills??{},skill)?spec.skills[skill]:null));
  const modes=spec.skillVerticalModes?.[skill];
  if(authored&&(!modes||modes.includes(vertical))&&(!spec.skillStates?.[skill]||spec.skillStates[skill]===state)&&segmentAt(spec,event)!==null)return authored;
  // An actual unsupported skill must keep its original animation (and its
  // procedural weapon socket), not be masked by a ready pose. Preview-only
  // placeholders may still hold their own native ready pose.
  if(isCommittedCombatMotion(state,event))return null;
  return aquaticPreview??(!['FLYING','DIVING','SINKING','SWIMMING'].includes(vertical)?gait?.ready??null:null);
 }
 return aquaticPreview??(state==='ATTACK'&&event.preview?spec.attack??gait?.ready??null:null);
}

export const rosterAssetId=id=>MODEL_ROUTES[id]?.assetId??id;
export const rosterVariantMeshHidden=(spec,name,clonePrefix="")=>Boolean(spec?.hiddenMeshPrefixes?.some(p=>{const n=String(name).startsWith(clonePrefix)?String(name).slice(clonePrefix.length):String(name);return n===p||n.startsWith(p+"_primitive");}));
