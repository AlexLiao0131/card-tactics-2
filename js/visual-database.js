export const VISUALS={
  beast_foxkin_default:{portrait:"assets/images/cards/units/beast_foxkin.png",card:"assets/images/cards/units/beast_foxkin.png",battle:{kind:"FIGURE",height:1.85,baseFacing:"E",animations:{IDLE:{duration:1100,loop:true},WALK:{duration:260,loop:true},ATTACK:{duration:840},HURT:{duration:600},DEATH:{duration:1100}}}},
  beast_boarkin_default:{portrait:"assets/images/cards/units/beast_boarkin.png",card:"assets/images/cards/units/beast_boarkin.png",battle:{kind:"FIGURE",height:2.0,baseFacing:"E",animations:{IDLE:{duration:1100,loop:true},WALK:{duration:260,loop:true},ATTACK:{duration:720},HURT:{duration:600},DEATH:{duration:1100}}}},
  beast_catkin_default:{portrait:"assets/images/cards/units/beast_catkin.png",card:"assets/images/cards/units/beast_catkin.png",battle:{kind:"FIGURE",height:1.85,baseFacing:"E",animations:{IDLE:{duration:1100,loop:true},WALK:{duration:260,loop:true},ATTACK:{duration:720},HURT:{duration:600},DEATH:{duration:1100}}}},
  beast_moon_priest_default:{portrait:"assets/images/cards/units/beast_moon_priest.png",card:"assets/images/cards/units/beast_moon_priest.png",battle:{kind:"FIGURE",height:2.1,baseFacing:"E",animations:{IDLE:{duration:1100,loop:true},WALK:{duration:260,loop:true},ATTACK:{duration:500},CAST:{duration:650},HURT:{duration:600},DEATH:{duration:1100}}}},
  beast_wolfkin_default:{portrait:"assets/images/cards/units/beast_wolfkin.png",card:"assets/images/cards/units/beast_wolfkin.png",battle:{kind:"FIGURE",height:1.94,baseFacing:"E",animations:{IDLE:{duration:1100,loop:true},WALK:{duration:220,loop:true},ATTACK:{duration:720},HURT:{duration:260},DEATH:{duration:850}}}},
  characters:{
    beast_lion_king_default:{portrait:'assets/images/cards/units/beast_lion_king.png',card:'assets/images/cards/units/beast_lion_king.png',battle:{kind:'FIGURE',height:2.18,baseFacing:'E',figure:{},animations:{IDLE:{duration:1100,loop:true},WALK:{duration:260,loop:true},ATTACK:{duration:1000},CAST:{duration:1500},HURT:{duration:450},DEATH:{duration:1100}}}},
    // Mounted scale: authored native rider and horse match the standing human rig.
    // CAPSULE deliberately keeps the same cheap fallback, not a tall biped.
    imperial_cavalry_default:{battle:{kind:"CAPSULE",height:2.40}},
    church_heavy_knight_default:{battle:{kind:"CAPSULE",height:2.40}},
    beast_centaur_archer_default:{portrait:"assets/images/cards/units/beast_centaur_archer.png",card:"assets/images/cards/units/beast_centaur_archer.png",battle:{kind:"CAPSULE",height:2.45}},
    beast_centaur_axe_default:{portrait:"assets/images/cards/units/beast_centaur_axe.png",card:"assets/images/cards/units/beast_centaur_axe.png",battle:{kind:"CAPSULE",height:2.45}},
  angel_penitent_default:{"portrait":"assets/images/cards/units/angel_penitent.png","card":"assets/images/cards/units/angel_penitent.png","battle":{"kind":"FIGURE","height":1.84,"baseFacing":"E","figure":{"style":"HEAVY_GUARD","heavyArmor":true,"fieldGreatsword":true,"twoHanded":true,"angelWings":false,"colors":{"metal":"#6d7482","armor":"#414955","tabard":"#8d6667","weapon":"#a9a5ad"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":260,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":650,"procedural":"LUNGE"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":850,"procedural":"FALL"}}}},
  angel_penitent_redeemed:{"battle":{"kind":"FIGURE","height":1.84,"baseFacing":"E","figure":{"style":"HEAVY_GUARD","heavyArmor":true,"fieldGreatsword":true,"twoHanded":true,"angelWings":true,"angelHalo":true,"colors":{"metal":"#c0bbb1","armor":"#928a7f","tabard":"#d6cdc3","weapon":"#c5c3cd"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":260,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":650,"procedural":"LUNGE"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":850,"procedural":"FALL"}}}},
  angel_judicator_default:{"portrait":"assets/images/cards/units/angel_judicator.png","card":"assets/images/cards/units/angel_judicator.png","battle":{"kind":"FIGURE","height":1.86,"baseFacing":"E","figure":{"style":"CELESTIAL_ARCHER","angelWings":true,"angelHalo":true,"fieldSpear":true,"heavyArmor":true,"colors":{"metal":"#c6b884","armor":"#7c89a3","tabard":"#233a5b","weapon":"#dcd1a4"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":260,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":650,"procedural":"LUNGE"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":850,"procedural":"FALL"}}}},
  angel_sentinel_default:{"portrait":"assets/images/cards/units/angel_sentinel.png","card":"assets/images/cards/units/angel_sentinel.png","battle":{"kind":"FIGURE","height":1.75,"baseFacing":"E","figure":{"style":"CELESTIAL_ARCHER","angelWings":true,"angelHalo":true,"bow":true,"quiver":true,"colors":{"metal":"#a7b4bc","armor":"#6a8294","tabard":"#cedad9","bow":"#bba575"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":260,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":650,"procedural":"LUNGE"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":850,"procedural":"FALL"}}}},
  angel_soulkeeper_default:{"portrait":"assets/images/cards/units/angel_soulkeeper.png","card":"assets/images/cards/units/angel_soulkeeper.png","battle":{"kind":"FIGURE","height":1.73,"baseFacing":"E","figure":{"style":"DIMENSION_SCHOLAR","angelWings":true,"angelHalo":true,"arcaneStaff":true,"scholarRobe":true,"colors":{"metal":"#c2b083","tabard":"#efe9d9","shirt":"#67708e","weapon":"#d6bb70"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":260,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":650,"procedural":"LUNGE"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":850,"procedural":"FALL"}}}},
    campaign_captive_default:{portrait:"assets/images/campaign-captive.svg",battle:{kind:"FIGURE",baseFacing:"E",height:1.61,figure:{style:"WAYFARER",braid:false,sideSword:false,bow:false,quiver:false,cape:false,colors:{skin:"#b38e72",hair:"#4a3932",hairDark:"#30231d",shirt:"#a99570",pants:"#544d45",leather:"#7a6653",boots:"#513e2e",accent:"#c4a475"}},animations:{IDLE:{duration:1200,loop:true,procedural:"BREATHE"},WALK:{duration:285,loop:true,procedural:"STEP"},HURT:{duration:260,procedural:"RECOIL"},DEATH:{duration:780,procedural:"FALL"}}}},
    ancient_red_dragon_default:{battle:{kind:"FIGURE",baseFacing:"E",height:4.10,figure:{style:"WINGED_QUADRUPED",wingedQuadruped:true,creatureActions:{red_dragon_breath:"BREATH",red_dragon_aerial_breath:"BREATH",red_dragon_roar:"ROAR",red_dragon_tail:"TAIL",red_dragon_wing:"WINGS",red_dragon_claw:"CLAW"},wingMotion:{flightFlap:.32,flightSpread:.12,groundFold:.22,groundFlap:.028},colors:{skin:"#8d191e",scale:"#bb3b27",leatherDark:"#34171d",cape:"#952e26",capeDark:"#54232b",horn:"#392829",pearl:"#e7ba85",eyes:"#ffa624",arcane:"#ff6a0e",arcaneEmissive:"#ff520b"}},animations:{IDLE:{duration:1800,loop:true,procedural:"BREATHE"},WALK:{duration:500,loop:true,procedural:"STEP",figureMotion:{legSwing:.23,armSwing:.25,rootSway:0,bodyBob:.019,bodySway:0,torsoBob:0}},ATTACK:{duration:980,procedural:"LUNGE"},CAST:{duration:1020,procedural:"LUNGE"},HURT:{duration:350,procedural:"RECOIL"},DEATH:{duration:1450,procedural:"FALL"}}}},
    lava_stone_giant_default:{battle:{kind:"FIGURE",baseFacing:"E",height:3.9,figure:{stoneBody:true,sturdyBuild:true,colors:{skin:"#3c3032",leather:"#4e3b37",leatherDark:"#281e21",armor:"#5c4947",steelDark:"#31282c",eyes:"#ffc073",arcane:"#ef6023",arcaneEmissive:"#ff6a24"}},animations:{IDLE:{duration:2000,loop:true,procedural:"BREATHE"},WALK:{duration:600,loop:true,procedural:"STEP",figureMotion:{legSwing:.33,armSwing:.24,bodyBob:.03,rootSway:.012}},ATTACK:{duration:780,procedural:"LUNGE"},HURT:{duration:320,procedural:"RECOIL"},DEATH:{duration:1150,procedural:"FALL"}}}},
    ancient_treant_default:{battle:{kind:"FIGURE",baseFacing:"E",height:4.0,figure:{style:"TREANT",treeBark:true,cape:false,bow:false,quiver:false,sideSword:false,braid:false,colors:{skin:"#69503a",hair:"#52643a",hairDark:"#344529",leather:"#77573b",leatherDark:"#392b20",accent:"#91a652",eyes:"#d4e989",arcane:"#b7e974",arcaneEmissive:"#a3de58",gem:"#acd85f"}},animations:{IDLE:{duration:1600,loop:true,procedural:"BREATHE"},WALK:{duration:390,loop:true,procedural:"STEP",figureMotion:{legSwing:.24,armSwing:.18,bodyBob:.035,rootSway:.018,torsoBob:0,bodySway:0}},ATTACK:{duration:750,procedural:"LUNGE"},HURT:{duration:300,procedural:"RECOIL"},DEATH:{duration:1200,procedural:"FALL"}}}},
  demon_imp_default:{"battle":{"kind":"FIGURE","baseFacing":"E","height":1.12,"figure":{"style":"DEMON_IMP","demonHorns":true,"bow":false,"quiver":false,"sideSword":false,"braid":false,"colors":{"skin":"#a95342","hair":"#36232a","hairDark":"#26151e","shirt":"#4b302b","pants":"#393039","leather":"#48302b","gold":"#b78a54","metal":"#816557","accent":"#e36c31","gem":"#ff9d36","weapon":"#926249","horn":"#33242b","eyes":"#f4ba57"},"pointedEars":true,"arcaneStaff":true,"beltDetail":true},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":205,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":430,"procedural":"CAST"},"CAST":{"duration":500,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":780,"procedural":"FALL"}}}},
  demon_warrior_default:{"battle":{"kind":"FIGURE","baseFacing":"E","height":1.85,"figure":{"style":"DEMON_WARRIOR","demonHorns":true,"bow":false,"quiver":false,"sideSword":false,"braid":false,"colors":{"skin":"#87414b","hair":"#231f29","hairDark":"#17141d","shirt":"#403142","tabard":"#702e3d","pants":"#29252f","leather":"#442c33","metal":"#796571","armor":"#62505e","gold":"#ac8055","accent":"#a14c51","weapon":"#a8a1aa","horn":"#30212b","eyes":"#dfad6a"},"fieldWarAxe":true,"heavyArmor":true,"beltDetail":true,"sturdyBuild":true},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":280,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":600,"procedural":"LUNGE"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":780,"procedural":"FALL"}}}},
  demon_succubus_default:{"battle":{"kind":"FIGURE","baseFacing":"E","height":1.68,"figure":{"style":"DEMON_SUCCUBUS","demonHorns":true,"bow":false,"quiver":false,"sideSword":false,"braid":false,"colors":{"skin":"#c08791","hair":"#372036","hairDark":"#231522","shirt":"#4f253e","tabard":"#6c375b","skirt":"#402739","cape":"#5c2f4e","capeDark":"#2f1b2b","leather":"#462936","gold":"#b98c78","metal":"#aa839b","accent":"#d16dbe","gem":"#c96de0","weapon":"#ae899f","horn":"#3c233b","eyes":"#e3b6e8"},"pointedEars":true,"longHair":true,"skirtPanels":true,"scholarRobe":true,"cape":true,"clothSleeves":true,"arcaneStaff":true},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":235,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":440,"procedural":"CAST"},"CAST":{"duration":600,"procedural":"CAST"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":780,"procedural":"FALL"}}}},
  demon_hellhound_default:{"battle":{"kind":"QUADRUPED","baseFacing":"E","height":1.05,"quadruped":{"species":"HOUND","colors":{"fur":"#40252e","light":"#704137","mark":"#241c28","eye":"#ff9441","nose":"#221820"}},"animations":{"IDLE":{"duration":1100,"loop":true,"procedural":"BREATHE"},"WALK":{"duration":185,"loop":true,"procedural":"STEP"},"ATTACK":{"duration":620,"procedural":"LUNGE"},"HURT":{"duration":260,"procedural":"RECOIL"},"DEATH":{"duration":780,"procedural":"FALL"}}}},
    viola_default:{portrait:"assets/images/cards/heroes/viola.PNG",card:"assets/images/cards/heroes/viola.PNG",tactical:"assets/images/cards/heroes/viola.PNG",
      battle:{kind:"FIGURE",baseFacing:"E",height:1.70,figure:{style:"DIMENSION_SCHOLAR",longHair:true,pointedEars:true,cape:true,skirtPanels:true,scholarRobe:true,corsetDetail:true,arcaneStaff:true,bow:false,quiver:false,sideSword:false,clothSleeves:true,colors:{skin:"#a67967",hair:"#e4dce8",hairDark:"#8d809f",shirt:"#352047",tabard:"#573477",skirt:"#2c193e",cape:"#291936",capeDark:"#191021",leather:"#33263e",gold:"#d3ac6b",metal:"#d2aa72",accent:"#9c63d5",gem:"#ab65ee",weapon:"#c5a16d"}},animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},WALK:{duration:260,loop:true,procedural:"STEP"},ATTACK:{duration:500,procedural:"CAST"},CAST:{duration:650,procedural:"CAST"},HURT:{duration:260,procedural:"RECOIL"},DEATH:{duration:900,procedural:"FALL"}}}},
    felguard_default:{battle:{kind:"FIGURE",baseFacing:"E",height:2.05,figure:{style:"HEAVY_GUARD",heavyArmor:true,demonHorns:true,fieldWarAxe:true,bow:false,quiver:false,sideSword:false,beltDetail:true,colors:{skin:"#a64d4f",hair:"#2c1828",shirt:"#342638",tabard:"#3e233f",pants:"#241d29",leather:"#38262c",gold:"#ba9061",metal:"#63516d",accent:"#a56adb",weapon:"#8e819a"}},animations:{IDLE:{duration:1000,loop:true,procedural:"BREATHE"},WALK:{duration:330,loop:true,procedural:"STEP"},ATTACK:{duration:650,procedural:"LUNGE"},HURT:{duration:280,procedural:"RECOIL"},DEATH:{duration:900,procedural:"FALL"}}}},
    // Persistent articulated monster, owned by the same UnitRenderer as heroes.
    water_lurker_default:{battle:{kind:"AQUATIC_MONSTER",baseFacing:"S",height:2.5,width:3.04,
      animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},
        WALK:{duration:320,loop:true,procedural:"STEP"},
        ATTACK:{duration:800,loop:false,procedural:"LUNGE"},
        HURT:{duration:300,loop:false,procedural:"RECOIL"},
        DEATH:{duration:1050,loop:false,procedural:"FALL"}}}},
    safiya_default:{portrait:"assets/images/cards/heroes/safiya.PNG",
      card:"assets/images/cards/heroes/safiya.PNG",tactical:"assets/images/cards/heroes/safiya.PNG",
      expressions:{},battle:{kind:"FIGURE",baseFacing:"E",height:1.70,
        figure:{style:"SWORD_DANCER",longHair:true,braid:false,skirtPanels:true,bareArms:true,
          bareHands:true,sideSword:true,bow:false,quiver:false,neckAccessory:true,beltDetail:true,
          colors:{skin:"#dfb4a6",hair:"#493344",hairDark:"#291c2d",shirt:"#513253",
            tabard:"#8b66a5",pants:"#452d4f",skirt:"#9d76b2",cape:"#bfa6d5",
            capeDark:"#5a3e67",leather:"#553e52",leatherDark:"#352337",boots:"#6b455e",
            gold:"#dcb979",metal:"#cfaa69",accent:"#ce91cf",gem:"#9952b7",weapon:"#d7c5cf"}},
        animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},
          WALK:{duration:210,loop:true,procedural:"STEP"},
          ATTACK:{duration:430,loop:false,procedural:"LUNGE"},
          CAST:{duration:650,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}}}},
    alchemist_default:{
      portrait:"assets/images/cards/heroes/alchemist.PNG",
      card:"assets/images/cards/heroes/alchemist.PNG",
      tactical:"assets/images/cards/heroes/alchemist.PNG",
      expressions:{},
      battle:{kind:"FIGURE",baseFacing:"E",height:1.69,
        figure:{style:"TRAVEL_ALCHEMIST",longHair:true,braid:false,
          skirtPanels:true,cape:false,beltDetail:true,waistPouches:true,
          bootDetail:true,bareHands:true,bow:false,quiver:false,sideSword:false,
          colors:{skin:"#ebcbb5",hair:"#8d5e41",hairDark:"#503523",
            shirt:"#eee6da",tabard:"#e6e0cc",pants:"#4e5a46",
            skirt:"#566752",cape:"#596d56",capeDark:"#344332",
            leather:"#57402f",leatherDark:"#32251f",boots:"#442f28",
            metal:"#b99b65",gold:"#cfb76b",accent:"#799167",gem:"#8cc45a",weapon:"#a58660"}},
        animations:{IDLE:{duration:1240,loop:true,procedural:"BREATHE"},
          WALK:{duration:235,loop:true,procedural:"STEP"},
          ATTACK:{duration:440,loop:false,procedural:"LUNGE"},
          CAST:{duration:700,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}}}},
    avreshi_human:{
      portrait:"assets/images/cards/heroes/avreshi.png",
      card:"assets/images/cards/heroes/avreshi.png",
      battle:{kind:"FIGURE",baseFacing:"E",height:1.72,
        figure:{style:"MOON_FOREST_PRIESTESS",pointedEars:true,longHair:true,braid:true,
          midHair:true,fieldSpear:true,bow:false,quiver:false,sideSword:false,
          moonPriestessAttire:true,pendant:true,neckAccessory:true,
          beltDetail:true,bracerDetail:true,bareArms:true,bareHands:true,
          colors:{skin:"#edd3ae",hair:"#dec77d",hairDark:"#917245",cape:"#d6d1b3",capeDark:"#687a58",
            shirt:"#ded0ac",pants:"#624c3d",leather:"#895f40",leatherDark:"#493822",boots:"#5a4634",
            weapon:"#d8e7ee",metal:"#dce6e9",accent:"#d9e6e5",gold:"#d7d2b1",tabard:"#91a882"}},
        animations:{IDLE:{duration:1150,loop:true,procedural:"BREATHE"},WALK:{duration:240,loop:true,procedural:"STEP"},
          ATTACK:{duration:380,loop:false,procedural:"LUNGE"},CAST:{duration:520,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},DEATH:{duration:700,loop:false,procedural:"FALL"}}}},
    avreshi_raven:{battle:{kind:"BIRD",baseFacing:"E",height:.68,lift:.12,
      bird:{style:"MOON_RAVEN",species:"RAVEN",colors:{body:"#1c2430",wing:"#0d1420",light:"#26323e",head:"#202a35",beak:"#3d424b",eyes:"#dbe6ed",talons:"#444951"}},
      animations:{IDLE:{duration:900,loop:true,procedural:"FLAP"},WALK:{duration:220,loop:true,procedural:"FLAP"},
        ATTACK:{duration:320,loop:false,procedural:"FLAP"},CAST:{duration:420,loop:false,procedural:"FLAP"},
        HURT:{duration:230,loop:false,procedural:"RECOIL"},DEATH:{duration:650,loop:false,procedural:"FALL"}}}},
    avreshi_cheetah:{battle:{kind:"QUADRUPED",baseFacing:"E",height:.98,
      quadruped:{species:"CHEETAH",colors:{fur:"#d4ae6e",light:"#e9d7ac",mark:"#362b25",eye:"#d7e3d7",nose:"#2c2324"}},
      animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},WALK:{duration:205,loop:true,procedural:"STEP"},
        // Let the authored limb/teeth strikes read on screen; 340ms previously
        // ended while the existing bite/claw/shred VFX were still playing.
        ATTACK:{duration:760,loop:false,procedural:"LUNGE"},HURT:{duration:240,loop:false,procedural:"RECOIL"},DEATH:{duration:690,loop:false,procedural:"FALL"}}}},
    avreshi_seal:{battle:{kind:"QUADRUPED",baseFacing:"E",height:.82,
      quadruped:{species:"SEAL",colors:{fur:"#65737b",light:"#bac5c6",mark:"#45545c",eye:"#f0f5ef",nose:"#303941",wet:"#627881"}},
      animations:{IDLE:{duration:1200,loop:true,procedural:"BREATHE"},WALK:{duration:320,loop:true,procedural:"STEP"},
        ATTACK:{duration:490,loop:false,procedural:"LUNGE"},CAST:{duration:490,loop:false,procedural:"CAST"},
        HURT:{duration:270,loop:false,procedural:"RECOIL"},DEATH:{duration:750,loop:false,procedural:"FALL"}}}},

    imperial_swordsman_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.74,
        figure:{
          style:"IMPERIAL_FOOT_SWORDSMAN",
          braid:false,soldierHelm:true,darkGloves:true,messyHair:false,
          replaceBaseTorso:true,chainmail:true,mediumPlate:true,
          militaryTabard:true,cape:true,tatteredCape:true,
          bow:false,quiver:false,sideSword:false,armingSword:true,
          beltDetail:true,waistPouches:true,bootDetail:true,
          colors:{
            skin:"#d7b2a0",hair:"#665b53",hairDark:"#453b39",
            cape:"#713535",capeDark:"#472827",accent:"#933c43",
            tabard:"#dad4c8",shirt:"#d4caba",pants:"#393735",
            leather:"#60483a",leatherDark:"#352a25",boots:"#48382e",
            metal:"#777577",armor:"#94989a",chainmail:"#606569",
            steelDark:"#55585d",weapon:"#c6c8c7",gold:"#8a7760"
          }
        },
        animations:{
          IDLE:{duration:1240,loop:true,procedural:"BREATHE"},
          WALK:{duration:210,loop:true,procedural:"STEP",figureMotion:{
            legSwing:.38,armSwing:.24,bowSwing:0,bodySway:.015,
            torsoBob:.010,capeSwing:.12,capeTwist:.035,followLag:.65
          }},
          ATTACK:{duration:360,loop:false,procedural:"LUNGE"},
          CAST:{duration:460,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}
        }
      }
    },
    imperial_spearman_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.74,
        figure:{
          style:"IMPERIAL_FOOT_SPEARMAN",
          braid:false,soldierHelm:true,darkGloves:true,messyHair:false,
          replaceBaseTorso:true,chainmail:true,mediumPlate:true,
          militaryTabard:true,cape:true,tatteredCape:true,
          bow:false,quiver:false,sideSword:false,fieldSpear:true,
          beltDetail:true,waistPouches:true,bootDetail:true,
          colors:{
            skin:"#d7b2a0",hair:"#665b53",hairDark:"#453b39",
            cape:"#713535",capeDark:"#472827",accent:"#933c43",
            tabard:"#dad4c8",shirt:"#d4caba",pants:"#393735",
            leather:"#60483a",leatherDark:"#352a25",boots:"#48382e",
            metal:"#777577",armor:"#94989a",chainmail:"#606569",
            steelDark:"#55585d",weapon:"#c6c8c7",gold:"#8a7760"
          }
        },
        animations:{
          IDLE:{duration:1260,loop:true,procedural:"BREATHE"},
          WALK:{duration:225,loop:true,procedural:"STEP",figureMotion:{
            legSwing:.35,armSwing:.12,leftWeaponSwing:.025,bodySway:.012,
            torsoBob:.008,capeSwing:.11,capeTwist:.030,followLag:.65
          }},
          ATTACK:{duration:425,loop:false,procedural:"LUNGE"},
          CAST:{duration:460,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}
        }
      }
    },
    imperial_mage_default:{
      expressions:{},battle:{kind:"FIGURE",baseFacing:"E",height:1.74,
        figure:{style:"IMPERIAL_FOOT_MAGE",braid:false,scholarRobe:true,clothSleeves:true,skirtPanels:true,arcaneStaff:true,cape:true,bow:false,quiver:false,sideSword:false,beltDetail:true,
          colors:{skin:"#d7b2a0",hair:"#665b53",hairDark:"#453b39",cape:"#713535",capeDark:"#472827",tabard:"#dad4c8",shirt:"#d4caba",pants:"#393735",leather:"#60483a",leatherDark:"#352a25",boots:"#48382e",metal:"#777577",armor:"#94989a",weapon:"#c6c8c7",gold:"#8a7760",eyes:"#667e9b",gem:"#60b2df"}},
        animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},WALK:{duration:260,loop:true,procedural:"STEP"},ATTACK:{duration:500,procedural:"CAST"},CAST:{duration:650,procedural:"CAST"},HURT:{duration:260,procedural:"RECOIL"},DEATH:{duration:900,procedural:"FALL"}}}
    },
    imperial_archer_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.72,
        figure:{
          style:"IMPERIAL_FOOT_ARCHER",
          braid:false,soldierHelm:true,darkGloves:true,messyHair:false,
          replaceBaseTorso:true,chainmail:true,mediumPlate:true,
          militaryTabard:true,cape:true,tatteredCape:true,
          bow:false,fieldBow:true,quiver:true,quiverDetail:false,
          sideSword:false,beltDetail:true,waistPouches:true,bootDetail:true,
          colors:{
            skin:"#d7b2a0",hair:"#665b53",hairDark:"#453b39",
            cape:"#713535",capeDark:"#472827",accent:"#933c43",
            tabard:"#dad4c8",shirt:"#d4caba",pants:"#393735",
            leather:"#60483a",leatherDark:"#352a25",boots:"#48382e",
            metal:"#777577",armor:"#94989a",chainmail:"#606569",
            steelDark:"#55585d",weapon:"#c6c8c7",gold:"#8a7760",
            bow:"#614735",bowString:"#c7b9a1"
          }
        },
        animations:{
          IDLE:{duration:1220,loop:true,procedural:"BREATHE"},
          WALK:{duration:205,loop:true,procedural:"STEP",figureMotion:{
            legSwing:.42,armSwing:.20,bowSwing:.055,bodySway:.015,
            torsoBob:.010,capeSwing:.12,capeTwist:.035,followLag:.65
          }},
          ATTACK:{duration:420,loop:false,procedural:"LUNGE"},
          CAST:{duration:460,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}
        }
      }
    },
    magda_default:{
      portrait:"assets/images/cards/heroes/magda.png",
      card:"assets/images/cards/heroes/magda.png",
      tactical:"assets/images/cards/heroes/magda.png",
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.76,
        figure:{
          style:"ARENA_GLADIATOR",
          sturdyBuild:true,friendlySmile:true,
          braid:true,longHair:true,arenaBraidedCrown:true,
          replaceBaseTorso:true,scaleArmor:true,bareArms:true,
          arenaGladiatorArmor:true,arenaSkirt:true,arenaDrapes:true,
          cape:false,skirtPanels:false,
          bracerDetail:true,gloveDetail:true,darkGloves:true,
          legStraps:true,bootDetail:true,
          arenaGreatsword:true,twoHanded:true,
          sideSword:false,bow:false,quiver:false,
          colors:{
            skin:"#c98b70",hair:"#8a4938",hairDark:"#5b3028",eyes:"#a95b28",
            cape:"#9d1825",capeDark:"#68131d",accent:"#a91f2b",
            shirt:"#f1e7d9",tabard:"#f4ede3",pants:"#3b3030",boots:"#30272a",
            leather:"#5b392d",leatherDark:"#2b2020",metal:"#b58a4e",
            armor:"#80613d",chainmail:"#66513a",steelDark:"#373940",
            gold:"#d5ad5c",weapon:"#3d4149",scale:"#b18b50",scaleLight:"#e2c783",
            gem:"#d8a84e",holy:"#d5ad5c"
          }
        },
        animations:{
          IDLE:{duration:1220,loop:true,procedural:"BREATHE"},
          WALK:{duration:205,loop:true,procedural:"STEP",figureMotion:{
            bodyBob:.032,rootSway:.016,bodySway:.018,torsoBob:.010,
            legSwing:.42,armSwing:.24,bowSwing:0,capeSwing:.10,capeTwist:.035,
            braidSwing:.22,braidTwist:.085,followLag:.76
          }},
          ATTACK:{duration:520,loop:false,procedural:"LUNGE"},
          CAST:{duration:620,loop:false,procedural:"CAST"},
          HURT:{duration:280,loop:false,procedural:"RECOIL"},
          DEATH:{duration:800,loop:false,procedural:"FALL"}
        }
      }
    },
    livia_default:{
      portrait:"assets/images/cards/heroes/livia.png",
      card:"assets/images/cards/heroes/livia.png",
      tactical:"assets/images/cards/heroes/livia.png",
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.68,
        figure:{
          style:"HUNTER_SLIM",
          braid:true,
          midHair:true,
          cape:true,
          capeLayers:true,
          bow:true,
          bowDetail:true,
          quiver:true,
          quiverDetail:true,
          sideSword:true,
          sideSwordDetail:true,
          chestHarness:true,
          beltDetail:true,
          waistPouches:true,
          pendant:true,
          bracerDetail:true,
          bootDetail:true,
          colors:{
            skin:"#e9b99d",
            hair:"#5a342b",
            hairDark:"#3d241f",
            cape:"#294f99",
            capeDark:"#173568",
            leather:"#4a3025",
            leatherDark:"#2d1d18",
            shirt:"#eee5dc",
            pants:"#29282c",
            boots:"#493025",
            metal:"#a1846b",
            bow:"#74482c",
            bowString:"#d8c5a6",
            weapon:"#28262b",
            eyes:"#4b87df",
            accent:"#416fbd",
            gem:"#377bd8"
          }
        },
        animations:{
          IDLE:{duration:1200,loop:true,procedural:"BREATHE"},
          WALK:{
            duration:180,
            loop:true,
            procedural:"STEP",
            figureMotion:{
              bodyBob:.055,
              rootSway:.028,
              bodySway:.024,
              torsoBob:.015,
              legSwing:.50,
              armSwing:.34,
              bowSwing:.26,
              capeSwing:.12,
              capeTwist:.05,
              braidSwing:.17,
              braidTwist:.075,
              followLag:.68
            }
          },
          ATTACK:{duration:320,loop:false,procedural:"LUNGE"},
          CAST:{duration:480,loop:false,procedural:"CAST"},
          HURT:{duration:240,loop:false,procedural:"RECOIL"},
          DEATH:{duration:700,loop:false,procedural:"FALL"}
        }
      }
    },
    reina_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.78,
        figure:{
          style:"ELVEN_COURT_SWORD_CAPTAIN",
          braid:true,longHair:true,pointedEars:true,elfHairVines:true,
          cape:true,capeLayers:true,skirtPanels:true,skirtTrim:true,
          elfCourtArmor:true,elfCourtDrapes:true,
          upperBreastplate:true,mediumPlate:true,
          beltDetail:true,bracerDetail:true,gloveDetail:true,bootDetail:true,
          bow:false,quiver:false,sideSword:false,
          blessedGreatsword:true,twoHanded:true,
          colors:{
            skin:"#f3d6bf",hair:"#e3c47a",hairDark:"#b79559",eyes:"#6c9f61",
            cape:"#326448",capeDark:"#194633",accent:"#44855b",
            shirt:"#f3ecdf",tabard:"#faf4e8",pants:"#292c2c",
            leather:"#56402e",leatherDark:"#302922",boots:"#3b3028",
            metal:"#c5ae85",armor:"#c7c6b8",steelDark:"#59605e",
            gold:"#cfad66",weapon:"#eef1e5",gem:"#42ae76",
            holy:"#7be1a2",holyEmissive:"#51c989"
          }
        },
        animations:{
          IDLE:{duration:1260,loop:true,procedural:"BREATHE"},
          WALK:{duration:205,loop:true,procedural:"STEP",figureMotion:{
            bodyBob:.035,rootSway:.018,bodySway:.014,torsoBob:.009,
            legSwing:.40,armSwing:.22,bowSwing:0,
            capeSwing:.16,capeTwist:.055,braidSwing:.18,braidTwist:.065,followLag:.74
          }},
          ATTACK:{duration:435,loop:false,procedural:"LUNGE"},
          CAST:{duration:540,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:790,loop:false,procedural:"FALL"}
        }
      }
    },
    leon_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.78,
        figure:{
          style:"COMMONER_CHAMPION",
          braid:false,
          messyHair:true,
          cape:true,
          tatteredCape:true,
          chainmail:true,
          upperBreastplate:true,
          mediumPlate:true,
          chestHarness:true,
          beltDetail:true,
          waistPouches:true,
          bracerDetail:true,
          gloveDetail:true,
          bootDetail:true,
          bow:false,
          quiver:false,
          sideSword:false,
          fieldGreatsword:true,
          twoHanded:true,
          colors:{
            skin:"#d9ad91",
            hair:"#4a3026",
            hairDark:"#2f201a",
            cape:"#2b2d31",
            capeDark:"#17191c",
            leather:"#5a3b27",
            leatherDark:"#342318",
            shirt:"#665f55",
            pants:"#35312e",
            boots:"#493121",
            metal:"#9d9d98",
            armor:"#b6b7b4",
            chainmail:"#777b7c",
            steelDark:"#555a5b",
            weapon:"#c7c8c5",
            eyes:"#6a4b32",
            accent:"#5b4638",
            gem:"#6a4b32"
          }
        },
        animations:{
          IDLE:{duration:1180,loop:true,procedural:"BREATHE"},
          WALK:{duration:190,loop:true,procedural:"STEP",figureMotion:{bodyBob:.042,rootSway:.020,bodySway:.018,torsoBob:.011,legSwing:.48,armSwing:.26,bowSwing:0,capeSwing:.18,capeTwist:.070,braidSwing:.10,braidTwist:.040,followLag:.70}},
          ATTACK:{duration:390,loop:false,procedural:"LUNGE"},
          CAST:{duration:460,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:760,loop:false,procedural:"FALL"}
        }
      }
    },
    ophi_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.66,
        figure:{
          style:"ELVEN_RANGER",
          braid:false,
          longHair:true,
          pointedEars:true,
          cape:true,
          capeLayers:true,
          bow:true,
          bowDetail:true,
          quiver:true,
          quiverDetail:true,
          sideSword:false,
          chestHarness:true,
          beltDetail:true,
          waistPouches:true,
          bracerDetail:true,
          bootDetail:true,
          colors:{
            skin:"#efc6a7",
            hair:"#d8ab64",
            hairDark:"#b98746",
            cape:"#315d39",
            capeDark:"#1f4229",
            leather:"#4a3024",
            leatherDark:"#302019",
            shirt:"#eee9df",
            pants:"#40362f",
            boots:"#4a3026",
            metal:"#b28a4b",
            bow:"#5c3824",
            bowString:"#d8c7a8",
            eyes:"#56a85a",
            accent:"#6f8d4f"
          }
        },
        animations:{
          IDLE:{duration:1150,loop:true,procedural:"BREATHE"},
          WALK:{duration:170,loop:true,procedural:"STEP",figureMotion:{bodyBob:.050,rootSway:.024,bodySway:.020,torsoBob:.013,legSwing:.54,armSwing:.36,bowSwing:.29,capeSwing:.14,capeTwist:.055,braidSwing:.16,braidTwist:.065,followLag:.62}},
          ATTACK:{duration:360,loop:false,procedural:"LUNGE"},
          CAST:{duration:500,loop:false,procedural:"CAST"},
          HURT:{duration:240,loop:false,procedural:"RECOIL"},
          DEATH:{duration:720,loop:false,procedural:"FALL"}
        }
      }
    },
    colin_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.80,
        figure:{
          style:"FOREST_SHIELD_GUARD",
          braid:false,messyHair:true,pointedEars:true,friendlySmile:true,
          sturdyBuild:true,chainmail:true,mediumPlate:true,
          cape:true,capeLayers:false,militaryTabard:true,
          chestHarness:true,beltDetail:true,bracerDetail:true,gloveDetail:true,
          darkGloves:true,bootDetail:true,
          bow:false,quiver:false,sideSword:false,
          fieldTowerShield:true,fieldWarHammer:true,twoHanded:false,
          colors:{
            skin:"#ddb99e",hair:"#b6a17c",hairDark:"#887356",eyes:"#569269",
            cape:"#41694b",capeDark:"#24412f",accent:"#e3d5b5",
            shirt:"#344e3c",tabard:"#355941",pants:"#393a34",
            leather:"#614a38",leatherDark:"#342d27",boots:"#4b3c30",
            metal:"#a8a69c",armor:"#9a9d94",chainmail:"#5b6260",
            steelDark:"#505752",weapon:"#aeb0a7",gold:"#b7a68a",gem:"#438765"
          }
        },
        animations:{
          IDLE:{duration:1220,loop:true,procedural:"BREATHE"},
          WALK:{duration:200,loop:true,procedural:"STEP",figureMotion:{
            bodyBob:.027,rootSway:.011,bodySway:.014,torsoBob:.008,
            legSwing:.37,armSwing:.21,bowSwing:0,
            capeSwing:.095,capeTwist:.035,braidSwing:.03,braidTwist:.015,followLag:.70
          }},
          ATTACK:{duration:420,loop:false,procedural:"LUNGE"},
          CAST:{duration:460,loop:false,procedural:"CAST"},
          HURT:{duration:280,loop:false,procedural:"RECOIL"},
          DEATH:{duration:780,loop:false,procedural:"FALL"}
        }
      }
    },
    seraphina_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.69,
        figure:{
          style:"VAMPIRE_DUELIST",
          braid:false,
          longHair:true,
          hairRibbon:true,
          cape:true,
          capeLayers:true,
          bow:false,
          quiver:false,
          sideSword:false,
          rapier:true,
          rapierDetail:true,
          skirtPanels:true,
          skirtTrim:true,
          corsetDetail:true,
          beltDetail:true,
          legStraps:true,
          gloveDetail:true,
          bootDetail:true,
          neckAccessory:true,
          colors:{
            skin:"#ead0c7",
            hair:"#d8d1d3",
            hairDark:"#b7adb2",
            cape:"#211a20",
            capeDark:"#6e1725",
            leather:"#2b2022",
            leatherDark:"#171215",
            shirt:"#5f1b28",
            pants:"#33272b",
            boots:"#2b2022",
            metal:"#b78a58",
            weapon:"#e2e3e8",
            eyes:"#bd2436",
            accent:"#7a1728",
            gem:"#c1273c"
          }
        },
        animations:{
          IDLE:{duration:1250,loop:true,procedural:"BREATHE"},
          WALK:{duration:185,loop:true,procedural:"STEP",figureMotion:{bodyBob:.045,rootSway:.022,bodySway:.020,torsoBob:.012,legSwing:.46,armSwing:.28,bowSwing:0,capeSwing:.17,capeTwist:.070,braidSwing:.18,braidTwist:.080,followLag:.76}},
          ATTACK:{duration:380,loop:false,procedural:"LUNGE"},
          CAST:{duration:500,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:760,loop:false,procedural:"FALL"}
        }
      }
    },
    church_saint_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.68,
        figure:{
          style:"CEREMONIAL_SAINT",braid:false,longHair:true,ceremonialHairRibbon:true,
          pointedEars:false,catEars:false,seaFinEars:false,
          cape:true,capeLayers:true,ceremonialMantle:true,ceremonialRobe:true,
          robeEmbroidery:true,holyScepter:true,
          quiver:false,bow:false,sideSword:false,greatsword:false,
          rapier:false,dualDaggers:false,trident:false,skirtPanels:false,
          beltDetail:false,waistPouches:false,bracerDetail:false,
          gloveDetail:true,bootDetail:true,
          colors:{
            skin:"#efd0b9",hair:"#d3bdac",hairDark:"#b69c90",eyes:"#98634e",
            cape:"#f4eee5",capeDark:"#7a2632",accent:"#8d2838",
            shirt:"#f3eee8",tabard:"#faf5ee",pants:"#35292d",boots:"#433029",
            leather:"#4d352a",leatherDark:"#241c1d",metal:"#c79d59",
            gold:"#d6b268",weapon:"#d8c8a6",gem:"#a92e34",
            holy:"#fff0bd",holyEmissive:"#ffe4a1"
          }
        },
        animations:{
          IDLE:{duration:1240,loop:true,procedural:"BREATHE"},
          WALK:{duration:220,loop:true,procedural:"STEP",figureMotion:{bodyBob:.028,rootSway:.016,bodySway:.014,torsoBob:.006,legSwing:.38,armSwing:.17,bowSwing:0,capeSwing:.14,capeTwist:.045,braidSwing:.15,braidTwist:.035,followLag:.75}},
          ATTACK:{duration:420,loop:false,procedural:"LUNGE"},
          CAST:{duration:680,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:760,loop:false,procedural:"FALL"}
        }
      }
    },
    church_templar_hero_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.72,
        figure:{
          style:"DAWN_TEMPLAR_HEAVY",
          braid:true,
          longHair:true,
          hairRibbon:true,
          cape:true,
          bow:false,
          quiver:false,
          sideSword:false,
          heavyArmor:true,
          armorTrim:true,
          royalTabard:true,
          tabardDetail:true,
          capeLayers:true,
          beltDetail:true,
          gloveDetail:true,
          bootDetail:true,
          greatsword:true,
          greatswordDetail:true,
          twoHanded:true,
          colors:{
            skin:"#edcfc3",
            hair:"#d9d2ca",
            hairDark:"#bdb5ae",
            cape:"#263b65",
            capeDark:"#182948",
            leather:"#4b3a31",
            leatherDark:"#2f2724",
            shirt:"#f1ede4",
            tabard:"#f4f0e7",
            pants:"#34323a",
            boots:"#343139",
            metal:"#c4c6c8",
            armor:"#d5d7d8",
            gold:"#b89353",
            weapon:"#e5e7e8",
            holy:"#ffd563",
            holyEmissive:"#ffc93f",
            eyes:"#9a786d",
            accent:"#b89353",
            gem:"#f0c75e"
          }
        },
        animations:{
          IDLE:{duration:1280,loop:true,procedural:"BREATHE"},
          WALK:{duration:205,loop:true,procedural:"STEP",figureMotion:{bodyBob:.035,rootSway:.018,bodySway:.014,torsoBob:.010,legSwing:.42,armSwing:.22,bowSwing:0,capeSwing:.15,capeTwist:.060,braidSwing:.14,braidTwist:.060,followLag:.74}},
          ATTACK:{duration:430,loop:false,procedural:"LUNGE"},
          CAST:{duration:520,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:800,loop:false,procedural:"FALL"}
        }
      }
    },
    sea_merfolk_spearman_default:{portrait:"assets/images/cards/units/sea_merfolk_spearman.png",card:"assets/images/cards/units/sea_merfolk_spearman.png",battle:{kind:"FIGURE",baseFacing:"E",height:1.74,figure:{style:"SEA_MERFOLK_SPEARMAN",braid:false,messyHair:false,seaFinEars:true,scaleArmor:true,replaceBaseTorso:true,trident:true,cape:false,bow:false,quiver:false,sideSword:false,bracerDetail:true,colors:{skin:"#648f87",hair:"#244f51",hairDark:"#183a40",shirt:"#557d77",pants:"#203f49",boots:"#325762",leather:"#415c5c",leatherDark:"#263b42",metal:"#a1b9b6",armor:"#719f9c",scale:"#347d7b",scaleLight:"#78b6a8",gold:"#a5a48a",weapon:"#b3c9c8",eyes:"#e0d693",gem:"#3c99a1"}},animations:{IDLE:{duration:1260,loop:true,procedural:"BREATHE"},WALK:{duration:225,loop:true,procedural:"STEP"},ATTACK:{duration:425,procedural:"LUNGE"},CAST:{duration:460,procedural:"CAST"},HURT:{duration:250,procedural:"RECOIL"},DEATH:{duration:700,procedural:"FALL"}}}},
    sea_crab_guard_default:{portrait:"assets/images/cards/units/sea_crab_guard.png",card:"assets/images/cards/units/sea_crab_guard.png",battle:{kind:"FIGURE",baseFacing:"E",height:1.86,figure:{style:"SEA_CRAB_GUARD",sturdyBuild:true,braid:false,messyHair:false,heavyArmor:true,replaceBaseTorso:true,shellCarapace:true,crabClaw:true,fieldWarHammer:true,cape:false,bow:false,quiver:false,sideSword:false,colors:{skin:"#a75e47",hair:"#713f37",hairDark:"#542e2b",shirt:"#713e35",pants:"#443c3c",boots:"#633d37",leather:"#634842",leatherDark:"#3d2d2b",metal:"#a96f5b",armor:"#b2684e",scale:"#8b463a",scaleLight:"#d59b71",gold:"#bb926c",weapon:"#c78564",eyes:"#e7c49b",gem:"#e19d77"}},animations:{IDLE:{duration:1350,loop:true,procedural:"BREATHE"},WALK:{duration:300,loop:true,procedural:"STEP"},ATTACK:{duration:500,procedural:"LUNGE"},HURT:{duration:260,procedural:"RECOIL"},DEATH:{duration:780,procedural:"FALL"}}}},
    sea_siren_default:{portrait:"assets/images/cards/units/sea_siren.png",card:"assets/images/cards/units/sea_siren.png",battle:{kind:"FIGURE",baseFacing:"E",height:1.66,figure:{style:"SEA_SIREN",braid:false,longHair:true,seaFinEars:true,seaDrapes:true,scaleArmor:true,replaceBaseTorso:true,seaSandals:true,arcaneStaff:true,cape:false,bow:false,quiver:false,sideSword:false,colors:{skin:"#a6c4bd",hair:"#6c789f",hairDark:"#404f73",shirt:"#87a4bd",pants:"#435b79",boots:"#4d5f85",leather:"#3e556b",leatherDark:"#233b51",metal:"#b8bbbc",armor:"#a0b9cb",scale:"#547ba0",scaleLight:"#a0c7d9",gold:"#d5c5ab",weapon:"#8ab6cb",eyes:"#9ed7d4",gem:"#c9acd9",cape:"#627b9d",capeDark:"#38486f"}},animations:{IDLE:{duration:1350,loop:true,procedural:"BREATHE"},WALK:{duration:220,loop:true,procedural:"STEP"},ATTACK:{duration:390,procedural:"CAST"},CAST:{duration:540,procedural:"CAST"},HURT:{duration:250,procedural:"RECOIL"},DEATH:{duration:780,procedural:"FALL"}}}},
    sea_tide_mage_default:{portrait:"assets/images/cards/units/sea_tide_mage.png",card:"assets/images/cards/units/sea_tide_mage.png",battle:{kind:"FIGURE",baseFacing:"E",height:1.74,figure:{style:"SEA_TIDE_MAGE",braid:false,seaFinEars:true,scholarRobe:true,clothSleeves:true,skirtPanels:true,arcaneStaff:true,cape:true,bow:false,quiver:false,sideSword:false,colors:{skin:"#78a5a5",hair:"#476474",hairDark:"#293c50",shirt:"#3e707b",tabard:"#72b4b1",pants:"#233e55",boots:"#294a5e",leather:"#3e6064",leatherDark:"#283b44",metal:"#8eada9",armor:"#6e9a99",scale:"#398e91",scaleLight:"#a3cdd1",gold:"#c0b997",weapon:"#9fc9cc",eyes:"#8fe3dd",gem:"#3cd3cd",cape:"#276677",capeDark:"#183b54"}},animations:{IDLE:{duration:1100,loop:true,procedural:"BREATHE"},WALK:{duration:260,loop:true,procedural:"STEP"},ATTACK:{duration:500,procedural:"CAST"},CAST:{duration:650,procedural:"CAST"},HURT:{duration:260,procedural:"RECOIL"},DEATH:{duration:900,procedural:"FALL"}}}},
    nereia_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.70,
        figure:{
          style:"DEEP_SEA_QUEEN",
          braid:false,
          longHair:true,
          seaFinEars:true,
          scaleArmor:true,
          replaceBaseTorso:true,
          bareArms:true,
          seaDrapes:true,
          seaJewelry:true,
          seaSandals:true,
          cape:false,
          bow:false,
          quiver:false,
          sideSword:false,
          trident:true,
          bracerDetail:true,
          aquaticMotion:{surfacePitch:.16,divePitch:1.02,surfaceKick:.26,diveKick:.40,surfaceBob:.040,diveBob:.024,bodyRoll:.030,hairFloat:.38,drapeFloat:.34},
          colors:{
            skin:"#edc7b4",
            hair:"#5f86a8",
            hairDark:"#345b7b",
            cape:"#2e5d86",
            capeDark:"#183b61",
            leather:"#4b3a36",
            leatherDark:"#282126",
            shirt:"#edc7b4",
            pants:"#244665",
            boots:"#2e5573",
            metal:"#c5a05e",
            armor:"#7fb5c7",
            scale:"#356f91",
            scaleLight:"#9bd2da",
            pearl:"#edf2ef",
            gold:"#c4a15d",
            weapon:"#8cc6d9",
            eyes:"#78b8d6",
            accent:"#244f78",
            gem:"#2fa9da"
          }
        },
        animations:{
          IDLE:{duration:1350,loop:true,procedural:"BREATHE"},
          WALK:{duration:220,loop:true,procedural:"STEP",figureMotion:{bodyBob:.035,rootSway:.016,bodySway:.016,torsoBob:.010,legSwing:.40,armSwing:.24,bowSwing:0,capeSwing:.18,capeTwist:.060,braidSwing:.24,braidTwist:.090,followLag:.80}},
          ATTACK:{duration:390,loop:false,procedural:"LUNGE"},
          CAST:{duration:540,loop:false,procedural:"CAST"},
          HURT:{duration:250,loop:false,procedural:"RECOIL"},
          DEATH:{duration:780,loop:false,procedural:"FALL"}
        }
      }
    },
    cat_thief_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.62,
        figure:{
          style:"CATFOLK_THIEF",
          braid:false,
          midHair:true,
          catEars:true,
          catTail:true,
          hood:true,
          cape:true,
          bow:false,
          quiver:false,
          sideSword:false,
          skirtPanels:true,
          thiefGear:true,
          croppedTop:true,
          asymmetricLegwear:true,
          dualDaggers:true,
          capeLayers:true,
          beltDetail:true,
          bracerDetail:true,
          gloveDetail:true,
          bootDetail:true,
          colors:{
            skin:"#efc3b0",
            hair:"#c9c0bb",
            hairDark:"#9f9593",
            cape:"#27272d",
            capeDark:"#15161a",
            leather:"#332b2a",
            leatherDark:"#1a181b",
            shirt:"#27242a",
            pants:"#3a343b",
            boots:"#211f22",
            metal:"#a9825c",
            weapon:"#c8c4c3",
            eyes:"#8f82bd",
            accent:"#a25c78",
            gem:"#a782b4",
            tail:"#c7b9ae",
            tailTip:"#8e7b74",
            innerEar:"#c98f98"
          }
        },
        animations:{
          IDLE:{duration:1050,loop:true,procedural:"BREATHE"},
          WALK:{duration:150,loop:true,procedural:"STEP",figureMotion:{bodyBob:.062,rootSway:.034,bodySway:.030,torsoBob:.017,legSwing:.62,armSwing:.46,bowSwing:0,capeSwing:.20,capeTwist:.080,braidSwing:.18,braidTwist:.085,followLag:.58}},
          ATTACK:{duration:300,loop:false,procedural:"LUNGE"},
          CAST:{duration:420,loop:false,procedural:"CAST"},
          HURT:{duration:220,loop:false,procedural:"RECOIL"},
          DEATH:{duration:680,loop:false,procedural:"FALL"}
        }
      }
    },
    cassandra_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.70,
        figure:{
          style:"ARCANE_WITCH_MENTOR",
          braid:false,
          longHair:true,
          witchHat:true,
          cape:true,
          capeLayers:true,
          skirtPanels:true,
          skirtTrim:true,
          scholarRobe:true,
          scholarGear:true,
          corsetDetail:true,
          beltDetail:true,
          neckAccessory:true,
          clothSleeves:true,
          bareHands:true,
          bootDetail:true,
          arcaneStaff:true,
          friendlySmile:true,
          colors:{
            skin:"#eccabc",
            hair:"#d4ced7",
            hairDark:"#9a91a8",
            cape:"#5d3f7f",
            capeDark:"#271c33",
            leather:"#4a3734",
            leatherDark:"#241b22",
            shirt:"#efe8e0",
            pants:"#3c3340",
            boots:"#2f2630",
            metal:"#a88658",
            gold:"#b89055",
            weapon:"#4d404a",
            eyes:"#8f69b9",
            accent:"#7e5aa8",
            gem:"#9e63d8",
            arcane:"#9f6ae2",
            arcaneEmissive:"#8d4fe0"
          }
        },
        animations:{
          IDLE:{duration:1290,loop:true,procedural:"BREATHE"},
          WALK:{duration:188,loop:true,procedural:"STEP",figureMotion:{bodyBob:.041,rootSway:.019,bodySway:.017,torsoBob:.011,legSwing:.44,armSwing:.26,bowSwing:0,capeSwing:.19,capeTwist:.078,braidSwing:.22,braidTwist:.086,followLag:.79}},
          ATTACK:{duration:365,loop:false,procedural:"LUNGE"},
          CAST:{duration:575,loop:false,procedural:"CAST"},
          HURT:{duration:245,loop:false,procedural:"RECOIL"},
          DEATH:{duration:770,loop:false,procedural:"FALL"}
        }
      }
    },
    velsa_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",
        baseFacing:"E",
        height:1.67,
        figure:{
          style:"DIMENSION_SCHOLAR",
          braid:false,
          longHair:true,
          pointedEars:true,
          demonHorns:true,
          cape:true,
          capeLayers:true,
          bow:false,
          quiver:false,
          sideSword:false,
          skirtPanels:true,
          skirtTrim:true,
          scholarRobe:true,
          scholarGear:true,
          corsetDetail:true,
          beltDetail:true,
          neckAccessory:true,
          clothSleeves:true,
          bareHands:true,
          bootDetail:true,
          arcaneStaff:true,
          colors:{
            skin:"#efd0c2",
            hair:"#a98cc0",
            hairDark:"#745b8a",
            cape:"#30283a",
            capeDark:"#18151f",
            leather:"#3a2d31",
            leatherDark:"#21191e",
            shirt:"#eee6df",
            pants:"#3a3238",
            boots:"#2b2428",
            metal:"#9f805a",
            gold:"#ad8a58",
            weapon:"#4d414b",
            eyes:"#9a78c0",
            accent:"#6d4d92",
            gem:"#8652c7",
            horn:"#45353f",
            arcane:"#9d64e2",
            arcaneEmissive:"#8b42dd"
          }
        },
        animations:{
          IDLE:{duration:1280,loop:true,procedural:"BREATHE"},
          WALK:{duration:185,loop:true,procedural:"STEP",figureMotion:{bodyBob:.043,rootSway:.020,bodySway:.018,torsoBob:.012,legSwing:.46,armSwing:.28,bowSwing:0,capeSwing:.18,capeTwist:.075,braidSwing:.21,braidTwist:.085,followLag:.78}},
          ATTACK:{duration:360,loop:false,procedural:"LUNGE"},
          CAST:{duration:560,loop:false,procedural:"CAST"},
          HURT:{duration:245,loop:false,procedural:"RECOIL"},
          DEATH:{duration:760,loop:false,procedural:"FALL"}
        }
      }
    },
    angel_archer_default:{
      expressions:{},
      battle:{
        kind:"FIGURE",baseFacing:"E",height:1.73,
        figure:{
          style:"CELESTIAL_ARCHER",braid:false,longHair:true,pointedEars:true,
          angelHalo:true,angelWings:true,wingMotion:{flightFlap:.24,groundFlap:.035,flightSpread:.23,groundFold:.34,hoverBob:.045},
          celestialAttire:true,celestialDrapes:true,replaceBaseTorso:true,bareArms:true,
          cape:false,bow:false,holyBow:true,quiver:false,sideSword:false,skirtPanels:false,
          bracerDetail:true,bootDetail:false,seaSandals:true,
          colors:{
            skin:"#f3d1bf",hair:"#e9e0ce",hairDark:"#c6bca9",eyes:"#81b2df",
            cape:"#a7c4e3",capeDark:"#7d9ebe",shirt:"#f8f5ef",tabard:"#faf8f2",
            pants:"#e9d8c5",boots:"#eee8d9",leather:"#d6c19c",leatherDark:"#b89b75",
            gold:"#c9ac72",metal:"#d9c49e",armor:"#f3ede2",weapon:"#faf8f2",
            bow:"#f6f2e9",bowString:"#f9f6e9",pearl:"#fff9f0",gem:"#80abd7",
            accent:"#9cbadc",holy:"#fff4c9",holyEmissive:"#f9e2ad"
          }
        },
        animations:{
          IDLE:{duration:1220,loop:true,procedural:"BREATHE"},
          WALK:{duration:190,loop:true,procedural:"STEP",figureMotion:{bodyBob:.025,rootSway:.013,bodySway:.011,torsoBob:.009,legSwing:.32,armSwing:.22,bowSwing:.16,capeSwing:.22,capeTwist:.065,braidSwing:.21,braidTwist:.065,followLag:.74}},
          ATTACK:{duration:410,loop:false,procedural:"LUNGE"},
          CAST:{duration:540,loop:false,procedural:"CAST"},
          HURT:{duration:260,loop:false,procedural:"RECOIL"},
          DEATH:{duration:790,loop:false,procedural:"FALL"}
        }
      }
    },
    ophi_eagle:{
      battle:{
        kind:"BIRD",
        baseFacing:"E",
        height:.72,
        lift:.12,
        bird:{
          style:"EAGLE",
          colors:{body:"#6c4a31",wing:"#463024",light:"#d8c39b",head:"#e6e0d0",beak:"#c99637",eyes:"#d7a42f",talons:"#b88a43"}
        },
        animations:{
          IDLE:{duration:900,loop:true,procedural:"FLAP"},
          WALK:{duration:240,loop:true,procedural:"FLAP"},
          ATTACK:{duration:320,loop:false,procedural:"FLAP"},
          CAST:{duration:420,loop:false,procedural:"FLAP"},
          HURT:{duration:230,loop:false,procedural:"RECOIL"},
          DEATH:{duration:650,loop:false,procedural:"FALL"}
        }
      }
    }
  },
  cards:{
    darkelf_oathblade_card:{art:"assets/images/cards/units/darkelf_oathblade.png"},
    darkelf_wayfarer_card:{art:"assets/images/cards/units/darkelf_wayfarer.png"},
    darkelf_hexarcher_card:{art:"assets/images/cards/units/darkelf_hexarcher.png"},
    darkelf_veilweaver_card:{art:"assets/images/cards/units/darkelf_veilweaver.png"},
    darkelf_bondbreaker_card:{art:"assets/images/cards/units/darkelf_bondbreaker.png"},
    darkelf_veil_card:{art:"assets/images/cards/spells/darkelf_veil.png"},
    darkelf_sever_card:{art:"assets/images/cards/spells/darkelf_sever.png"},
    angel_penitent_card:{art:"assets/images/cards/units/angel_penitent.png"},
    angel_judicator_card:{art:"assets/images/cards/units/angel_judicator.png"},
    angel_sentinel_card:{art:"assets/images/cards/units/angel_sentinel.png"},
    angel_soulkeeper_card:{art:"assets/images/cards/units/angel_soulkeeper.png"},
    vampire_swordsman_card:{art:"assets/images/cards/units/vampire_swordsman.png"},
    vampire_assassin_card:{art:"assets/images/cards/units/vampire_assassin.png"},
    vampire_gargoyle_card:{art:"assets/images/cards/units/vampire_gargoyle.png"},
    vampire_blood_mage_card:{art:"assets/images/cards/units/vampire_blood_mage.png"},
    church_apprentice_card:{art:"assets/images/cards/units/church_apprentice.png"},
    church_heavy_knight_card:{art:"assets/images/cards/units/church_heavy_knight.png"},
    church_templar_card:{art:"assets/images/cards/units/church_templar.png"},
    church_bishop_card:{art:"assets/images/cards/units/church_bishop.png"},
    ophi_eagle_card:{art:"assets/images/cards/units/ophi_eagle.png"},
    felguard_card:{art:"assets/images/cards/units/felguard.png"},
    thunderstorm_card:{art:"assets/images/cards/spells/thunderstorm_card.png"},
    fog_card:{art:"assets/images/cards/spells/fog_card.png"},
    whirlpool_card:{art:"assets/images/cards/spells/whirlpool_card.png"},
    snow_card:{art:"assets/images/cards/spells/snow_card.png"},
    blizzard_card:{art:"assets/images/cards/spells/blizzard_card.png"},
    rain_card:{art:"assets/images/cards/spells/rain_card.png"},
    scorching_sun_card:{art:"assets/images/cards/spells/scorching_sun_card.png"},
    typhoon_card:{art:"assets/images/cards/spells/typhoon_card.png"},
    miracle_card:{art:"assets/images/cards/spells/miracle_card.png"},
    moon_goddess_blessing_card:{art:"assets/images/cards/spells/moon_goddess_blessing_card.png"},
    starfall_card:{art:"assets/images/cards/spells/starfall_card.png"},
    dragon_breath_card:{art:"assets/images/cards/spells/dragon_breath_card.png"},
    magic_field_card:{art:"assets/images/cards/spells/magic_field_card.png"},
    tornado_card:{art:"assets/images/cards/spells/tornado_card.png"},
    wildfire_card:{art:"assets/images/cards/spells/wildfire_card.png"},
    elf_guard_card:{art:"assets/images/cards/units/elf_guard.png"},
    elf_ranger_card:{art:"assets/images/cards/units/elf_ranger.png"},
    avalanche_card:{art:"assets/images/cards/spells/avalanche_card.png"},
    church_dispel_card:{art:"assets/images/cards/spells/church_dispel_card.png"},
    church_entrenchment_card:{art:"assets/images/cards/spells/church_entrenchment_card.png"},
    church_judgement_card:{art:"assets/images/cards/spells/church_judgement_card.png"},
    church_redemption_card:{art:"assets/images/cards/spells/church_redemption_card.png"},
    ancient_tree_heart_card:{art:"assets/images/cards/spells/ancient_tree_heart_card.png"},
    spell_elf_roots:{art:"assets/images/cards/spells/spell_elf_roots.png"},
    spell_elf_beacon:{art:"assets/images/cards/spells/spell_elf_beacon.png"},
    spell_imperial_hold_line:{art:"assets/images/cards/spells/spell_imperial_hold_line.png"},
    spell_imperial_flank_order:{art:"assets/images/cards/spells/spell_imperial_flank_order.png"},
    spell_sea_floodbank:{art:"assets/images/cards/spells/spell_sea_floodbank.png"},
    spell_sea_redirect:{art:"assets/images/cards/spells/spell_sea_redirect.png"},
    spell_angel_last_mercy:{art:"assets/images/cards/spells/spell_angel_last_mercy.png"},
    spell_angel_sky_edict:{art:"assets/images/cards/spells/spell_angel_sky_edict.png"},
    spell_vampire_blood_trace:{art:"assets/images/cards/spells/spell_vampire_blood_trace.png"},
    spell_vampire_pact_ward:{art:"assets/images/cards/spells/spell_vampire_pact_ward.png"},
    spell_demon_doom_mark:{art:"assets/images/cards/spells/spell_demon_doom_mark.png"},
    spell_demon_contract_call:{art:"assets/images/cards/spells/spell_demon_contract_call.png"},
    bear_trap_card:{art:"assets/images/cards/spells/bear_trap_card.png"},
    field_camp_card:{art:"assets/images/cards/spells/field_camp_card.png"},
    cheval_de_frise_card:{art:"assets/images/cards/spells/cheval_de_frise_card.png"},
    cassandra_blessing_card:{art:"assets/images/cards/spells/cassandra_blessing_card.png"},
    elf_priest_card:{art:"assets/images/cards/units/elf_priest.png"},
    elf_shapeshifter_card:{art:"assets/images/cards/units/elf_shapeshifter.png"},
    flood_card:{art:"assets/images/cards/spells/flood_card.png"},
    resurrection_card:{art:"assets/images/cards/spells/resurrection_card.png"},
    steal_hand_card:{art:"assets/images/cards/spells/steal_hand_card.png"},
    beast_centaur_archer_card:{art:"assets/images/cards/units/beast_centaur_archer.png",prototypeArt:true},
    beast_centaur_axe_card:{art:"assets/images/cards/units/beast_centaur_axe.png",prototypeArt:true},
    beast_foxkin_card:{art:"assets/images/cards/units/beast_foxkin.png",prototypeArt:true},
    beast_boarkin_card:{art:"assets/images/cards/units/beast_boarkin.png",prototypeArt:true},
    beast_catkin_card:{art:"assets/images/cards/units/beast_catkin.png",prototypeArt:true},
    beast_moon_priest_card:{art:"assets/images/cards/units/beast_moon_priest.png",prototypeArt:true},
    beast_wolfkin_card:{art:"assets/images/cards/units/beast_wolfkin.png",prototypeArt:true},
    demon_hellhound_card:{art:"assets/images/cards/units/demon_hellhound.png"},
    demon_imp_card:{art:"assets/images/cards/units/demon_imp.png"},
    demon_succubus_card:{art:"assets/images/cards/units/demon_succubus.png"},
    demon_warrior_card:{art:"assets/images/cards/units/demon_warrior.png"},
    imperial_swordsman_card:{art:"assets/images/cards/units/imperial_swordsman.png"},
    imperial_spearman_card:{art:"assets/images/cards/units/imperial_spearman.png"},
    imperial_archer_card:{art:"assets/images/cards/units/imperial_archer.png"},
    imperial_cavalry_card:{art:"assets/images/cards/units/imperial_cavalry.png"},
    imperial_hammer_card:{art:"assets/images/cards/units/imperial_hammer.png"},
    imperial_heavy_guard_card:{art:"assets/images/cards/units/imperial_heavy_guard.png"},
    imperial_mage_card:{art:"assets/images/cards/units/imperial_mage.png"}
  },
  terrainMaterials:{},
  objects:{},
  effects:{},
  animations:{},
  skills:{},
  equipment:{},
  maps:{prototype_field:{background:null}},
  presentation:{
    terrain:{PLAIN:{fill:0x405b49},MUD:{fill:0x6b573f},FOREST:{fill:0x2d6745,marker:{primitive:"TEXT",text:"🌲",fontSize:25,lift:18}},HIGH_GROUND:{fill:0x817243},WATER:{fill:0x2f91c2,alpha:.52,frontAlpha:.20,bedAlpha:.94,marker:{primitive:"TEXT",text:"≈",fontSize:23,color:"#c8f3ff"}},WALL:{fill:0x606873,marker:{primitive:"ROCK"}}},
    objects:{ROCK:{primitive:"ROCK"},TREE:{primitive:"TEXT",text:"🌳",fontSize:28},CORE:{primitive:"CRYSTAL"}},
    effects:{
      BURNING:{primitive:"TEXT",text:"🔥",fontSize:18},BOILING:{primitive:"TEXT",text:"🫧",fontSize:19},STEAM:{primitive:"TEXT",text:"♨",fontSize:17},TORNADO:{primitive:"TEXT",text:"🌪️",fontSize:27},FIRE_TORNADO:{primitive:"TEXT",text:"🌪️🔥",fontSize:24},ELECTRIFIED:{primitive:"TEXT",text:"⚡",fontSize:20},FRAGMENTS:{primitive:"TEXT",text:"◆",fontSize:16,color:"#d6d0c5"},TRAP:{primitive:"TEXT",text:"🪤",fontSize:20},
      SNOW:{primitive:"TEXT",text:"❄",fontSize:18,color:"#f3fbff"},ICE:{primitive:"TEXT",text:"🧊",fontSize:17},CURRENT:{primitive:"TEXT",text:"↡",fontSize:18,color:"#d8f4ff"}
    }
  }
};

// The Pages build substitutes only this data literal in its staged copy.
// The source tree (and local/branch deployments) remains PNG-compatible.
const CARD_ART_BUILD=/*__CT2_CARD_ART_MANIFEST__*/null;

// Use existing battle rig with this officer's own silhouette and palette.
{
  const base=VISUALS.characters.imperial_swordsman_default.battle;
  VISUALS.characters.campaign_gate_commander_default={
    portrait:"assets/images/campaign-commander.svg",
    battle:{...base,height:1.92,figure:{...base.figure,heavyArmor:true,
      colors:{...base.figure.colors,cape:"#40242c",capeDark:"#251820",armor:"#4a505a",metal:"#777173",gold:"#bc9257",tabard:"#6c2838"}}}
  };
}
// Campaign characters and soldiers use their own registered art on cards and dialogue.
const campaignArt="assets/images/campaign-";
const heroArt="assets/images/cards/heroes/";
for(const [id,rig,asset] of [
  ["campaign_seda_default","safiya_default","seda.svg"],
  ["campaign_deran_default","imperial_swordsman_default","deran.svg"],
  ["imperial_swordsman_default","imperial_swordsman_default","swordsman.svg"],
  ["imperial_spearman_default","imperial_spearman_default","spearman.svg"],
  ["imperial_archer_default","imperial_archer_default","archer.svg"]
]){
  VISUALS.characters[id]={...VISUALS.characters[id],battle:VISUALS.characters[rig].battle,card:campaignArt+asset,portrait:campaignArt+asset};
}
// Blood faction candidate uses independent GLB routes. The card icons still require final art; procedural fallback colors remain lightweight.
for(const [id,baseId,height,palette] of [
  ["darkelf_oathblade","imperial_swordsman_default",1.78,{"armor":"#3b354c","metal":"#807884"}],
  ["darkelf_wayfarer","cat_thief_default",1.71,{"cloth":"#292d3b","leather":"#394050"}],
  ["darkelf_hexarcher","imperial_archer_default",1.73,{"armor":"#413b57","leather":"#282839"}],
  ["darkelf_veilweaver","imperial_mage_default",1.74,{"robe":"#333d4c","cloth":"#34344f"}],
  ["darkelf_bondbreaker","imperial_mage_default",1.75,{"robe":"#443b4f","metal":"#8d777e"}],
  ["vampire_swordsman","imperial_swordsman_default",1.77,{armor:"#54252b",tabard:"#65171e",metal:"#6e696e"}],
  ["vampire_assassin","cat_thief_default",1.65,{cloth:"#291e32",leather:"#36222a",hair:"#34232d"}],
  ["vampire_gargoyle","demon_warrior_default",1.86,{skin:"#62636f",armor:"#4d4b56",metal:"#6a6973",wing:"#56515d"}],
  ["vampire_blood_mage","imperial_mage_default",1.73,{robe:"#591e31",cloth:"#5d172a",gold:"#a67559"}]
]){
  const base=VISUALS.characters[baseId]?.battle;
  const art=`assets/images/cards/units/${id}.png`;
  VISUALS.characters[id+"_default"]={portrait:art,card:art,prototypeArt:true,battle:{...base,height,
    figure:{...base?.figure,...(id==="vampire_gargoyle"?{fieldWarAxe:false,sideSword:false,bow:false,quiver:false,stoneBody:true}:{}),colors:{...base?.figure?.colors,...palette}}}};
}
const campaignSpeakers=Object.freeze({
  "瑟坦":"campaign_seda","德蘭":"campaign_deran","槍兵隊長":"imperial_spearman",
  "莉維亞":"livia","奧菲":"ophi","禁衛長":"campaign_gate_commander","帝國弓手":"imperial_archer","帝國劍兵":"imperial_swordsman"
});
const SKILL_ICON_SHEETS=Object.freeze(["assets/ui/skill-icons/skill-atlas-01-fca6d74f5dc5.webp","assets/ui/skill-icons/skill-atlas-02-35d2bb58590a.webp","assets/ui/skill-icons/skill-atlas-03-de38e96467b3.webp","assets/ui/skill-icons/skill-atlas-04-a2384c93eabc.webp","assets/ui/skill-icons/skill-atlas-05-c29baef98909.webp","assets/ui/skill-icons/skill-atlas-06-6abdfc4773ff.webp","assets/ui/skill-icons/skill-atlas-07-2140ea3120aa.webp","assets/ui/skill-icons/skill-atlas-08-94cdf6071086.webp","assets/ui/skill-icons/skill-atlas-09-34e07a7041a6.webp","assets/ui/skill-icons/skill-atlas-10-0d2e7c664158.webp","assets/ui/skill-icons/skill-atlas-11-640d8701ea92.webp","assets/ui/skill-icons/skill-atlas-12-6585c1f6232d.webp","assets/ui/skill-icons/skill-atlas-13-fa9133017bde.webp","assets/ui/skill-icons/skill-atlas-14-ffce8ee47311.webp","assets/ui/skill-icons/skill-atlas-15-2cefdc664147.webp","assets/ui/skill-icons/skill-atlas-16-8493066c0e9f.webp","assets/ui/skill-icons/skill-atlas-17-2919f5f62d81.webp","assets/ui/skill-icons/skill-atlas-18-0f064d4f1925.webp","assets/ui/skill-icons/skill-atlas-19-205681fe5562.webp","assets/ui/skill-icons/skill-atlas-20-00cffe454134.webp","assets/ui/skill-icons/skill-atlas-21-91075f1965fa.webp","assets/ui/skill-icons/skill-atlas-22-88201e02de09.webp","assets/ui/skill-icons/skill-atlas-23-5b1eb6a2d5d2.webp","assets/ui/skill-icons/skill-atlas-24-d3e1886d8f22.webp","assets/ui/skill-icons/skill-atlas-25-8fb88406186a.webp","assets/ui/skill-icons/skill-atlas-26-9daba601119b.webp","assets/ui/skill-icons/skill-atlas-27-efb65e0800d7.webp","assets/ui/skill-icons/skill-atlas-28-961b566b69f1.webp","assets/ui/skill-icons/skill-atlas-29-154be9b930a1.webp","assets/ui/skill-icons/skill-atlas-30-c17f6a5b6e7c.webp","assets/ui/skill-icons/skill-atlas-31-2a0ba54aa77a.webp","assets/ui/skill-icons/skill-atlas-32-f795f3dedf78.webp"]);
const SKILL_ICON_INDEX=Object.freeze({"ganfan":0,"ophi_triple_shot":1,"colin_full_shield_defense":2,"OFFENSE_DEFENSE_UNITY":3,"nereia_tsunami":4,"BLOOD_PACT":5,"AMBUSH":6,"WOLFKIN_MOON_FURY":7,"red_dragon_breath":8,"angel_redemption":9,"bow_shot":10,"black_slash":11,"shadow_step":12,"nether_slash":13,"elemental_enchant":14,"elemental_enchant:ENCHANT_FIRE":15,"elemental_enchant:ENCHANT_THUNDER":16,"shadow_step:purple":17,"ophi_healing_song":18,"ophi_forest_entangle":19,"ophi_backstep_shot":20,"MANA_SENSE":21,"CAPTAIN_HIGHEST_AUTHORITY":22,"nether_slash:blue":23,"nether_slash:purple":24,"ophi_elven_shot":25,"ophi_eagle_arc_shot":26,"ophi_forest_wrath":27,"FOREST_LANGUAGE":28,"FOREST_CHILD":29,"FOREST_SOUL_RESONANCE":30,"EAGLE_SHARED_VISION":31,"ELF_HIGH_POINT":32,"colin_ally_swap":33,"colin_armor_breaking_strike":34,"colin_shield_bash":35,"COLIN_LAST_LINE":36,"COLIN_SHIELD_MASTERY":37,"STRONG_PHYSIQUE":38,"leon_slash":39,"leon_thrust":40,"lion_flash":41,"FIRST_SWORD":42,"LEON_EXEMPLAR":43,"ELVEN_PATHFINDER":44,"ELF_FOREST_AMBUSH":45,"ELF_FOREST_CONCEALMENT":46,"ELF_BEAR_COORDINATION":47,"ELF_BEAR_ARCHER":48,"elf_to_bear":49,"elf_to_elf":50,"elf_bear_maul":51,"claw":52,"blessed_slash":53,"reina_blessed_slash":54,"reina_blessed_bow":55,"reina_command_shot":56,"reina_rally":57,"reina_supply":58,"reina_sentries":59,"RANGER_COMMANDER":60,"RANGER_STEADY":61,"slash":62,"thrust":63,"smash":64,"magic_bolt":65,"imperial_bow_shot":66,"cavalry_trample":67,"cavalry_slash":68,"GUARD_ALLY":69,"SHIELD_PHALANX":70,"SWORDSMAN":71,"POLEARM":72,"ARCHERY":73,"HEAVY_STRIKE":74,"ARCANE_TRAINING":75,"RIDING":76,"cavalry_charge":77,"kahn_precision":78,"kahn_snipe":79,"kahn_knife":80,"HUNTER_OF_THE_EDGE":81,"cassandra_magic_bolt":82,"cassandra_fire_burst":83,"cassandra_frost":84,"cassandra_dissolve":85,"HERETIC":86,"PERFECT_GENOME_5V":87,"NO_CHANT":88,"GUARDIAN_INSTINCT":89,"avreshi_moonfire":90,"avreshi_tornado":91,"avreshi_lightning":92,"avreshi_rejuvenation":93,"avreshi_starfall":94,"avreshi_spear_thrust":95,"avreshi_spear_throw":96,"avreshi_pounce":97,"avreshi_bite":98,"avreshi_claw":99,"avreshi_shred":100,"avreshi_swipe":101,"avreshi_hide":102,"avreshi_dive":103,"avreshi_surface":104,"avreshi_carry":105,"avreshi_release":106,"avreshi_whirlpool":107,"avreshi_press":108,"avreshi_share_vision":109,"avreshi_item_delivery":110,"avreshi_to_human":111,"avreshi_to_cheetah":112,"avreshi_to_seal":113,"avreshi_to_raven":114,"AVRESHI_NATURE_STRIKE":115,"AVRESHI_WOUND_INFECTION":116,"AVRESHI_NATURE_DOMINION":117,"AVRESHI_BARKSKIN":118,"magda_rage_slash":119,"magda_leap_quake":120,"magda_breaking_cleave":121,"magda_execution":122,"MAGDA_BATTLE_HUNGER":123,"MAGDA_GIANT_STRENGTH":124,"safiya_sword_attack":125,"safiya_sword_dance":126,"safiya_enchantment_dance":127,"safiya_inspiring_dance":128,"safiya_purifying_dance":129,"safiya_dance_of_death":130,"RHYTHM":131,"STAGE_FOCUS":132,"STANDING_OVATION":133,"beast_centaur_shot":134,"beast_centaur_cleave":135,"beast_centaur_charge":136,"beast_fox_javelin":137,"beast_boar_tusk":138,"beast_cat_stab":139,"beast_wolf_claw":140,"beast_moon_prayer":141,"BOARKIN_MUD_WALK":142,"WOLFKIN_PACK_HUNT":143,"WOLFKIN_BLOOD_TRAIL":144,"CENTAUR_CHARGE":145,"FELINE_NIGHT_VISION":146,"FELINE_BODY":147,"cat_dual_slash":148,"cat_feral_feast":149,"cat_backstab":150,"cat_poison_knife":151,"darkelf_smoke":152,"darkelf_unbind":153,"cat_smoke_bomb":154,"cat_pickpocket":155,"cat_hide":156,"DARK_ELF_SEVER":157,"DARK_ELF_IMPRINT":158,"DARK_ELF_HEX":159,"CAT_FERALITY":160,"CAT_OPENING_STEALTH":161,"church_slash":162,"church_heavy_slash":163,"church_holy_bolt":164,"church_bishop_heal":165,"church_bishop_dispel":166,"templar_holy_slash":167,"templar_charge":168,"templar_charge:CHARGE_ASSAULT":169,"templar_charge:CHARGE_RESCUE":170,"templar_holy_shield":171,"templar_healing":172,"templar_verdict":173,"saint_judgement":174,"saint_hero_heal":175,"saint_hero_dispel":176,"saint_hero_blessing":177,"saint_sanctuary":178,"CHURCH_BLESSED_BLADE":179,"CHURCH_OATH_GUARD":180,"FERVOR":181,"VENGEANCE":182,"STIGMATA":183,"angel_penitent_slash":184,"angel_judicator_thrust":185,"angel_sentinel_shot":186,"angel_soulkeeper_bolt":187,"angel_rescue_wounded":188,"angel_bow_shot":189,"angel_holy_shot":190,"angel_heal":191,"angel_lift_drop":192,"angel_drop_enemy":193,"angel_carry_ally":194,"angel_release_ally":195,"angel_holy_arrow_rain":196,"angel_holy_wing_barrier":197,"ANGEL_ATONEMENT":198,"ANGEL_SKY_WATCH":199,"angel_hymn":200,"sea_trident_thrust":201,"sea_trident_throw":202,"sea_pincer_crush":203,"sea_water_bolt":204,"sea_siren_song":205,"sea_siren_heal":206,"sea_siren_lure":207,"sea_tide_pool":208,"sea_tide_gather":209,"sea_tide_guide":210,"sea_tide_whirlpool":211,"nereia_trident_thrust":212,"nereia_trident_throw":213,"nereia_water_bullet":214,"nereia_whirlpool":215,"nereia_deep_drag":216,"sea_cataclysm_tsunami":217,"nereia_ocean_song":218,"SEA_AMPHIBIOUS":219,"SEA_WATER_AMBUSH":220,"SEA_DEEP_MUSTER":221,"SEA_SHELL_ARMOR":222,"DEEP_SEA_PHYSIQUE":223,"SEA_SOVEREIGN":224,"ABYSSAL_NIGHT_VISION":225,"water_tentacle":226,"vampire_bleeding_slash":227,"vampire_night_blades":228,"gargoyle_rend":229,"vampire_blood_needle":230,"vampire_blood_sacrifice":231,"seraphina_rending_claw":232,"seraphina_blood_drain":233,"seraphina_blood_burst":234,"seraphina_regeneration":235,"BLOOD_HUNT":236,"BLOOD_THIRST":237,"VAMPIRE_NIGHT_STEALTH":238,"GARGOYLE_STONE_BODY":239,"PATIENT":240,"NIGHT_VEIL":241,"demon_ember_bolt":242,"demon_imp_hex":243,"demon_axe_strike":244,"demon_hound_bite":245,"demon_dark_bolt":246,"demon_seduction":247,"demon_enfeeble":248,"viola_soul_drain":249,"viola_hellfire":250,"viola_firestorm":251,"viola_soul_harvest":252,"viola_weakness_curse":253,"viola_blood_curse":254,"viola_slow_curse":255,"felguard_cleave":256,"felguard_armor_break":257,"DEMON_CURSE_HUNTER":258,"DEMON_CURSE_TRACKER":259,"DEMON_BLOOD_SCENT":260,"DEMON_SUMMON":261,"SOUL_RETURN":262,"lava_giant_quake":263,"lava_giant_smash":264,"lava_giant_toss":265,"lava_giant_rock_smash":266,"lava_giant_rock":267,"treant_pickup":268,"red_dragon_aerial_breath":269,"red_dragon_roar":270,"red_dragon_wing":271,"red_dragon_tail":272,"red_dragon_claw":273,"treant_smash":274,"treant_boulder_throw":275,"treant_root_snare":276,"RED_DRAGON_FIRE_SCALES":277,"ANCIENT_BARK":278,"ANCIENT_ROOTS":279,"club":280,"alchemist_staff_strike":281,"alchemy_mana_stone":282,"alchemy_mana_stone:NORMAL":283,"alchemy_mana_stone:HIGH_NATURE":284,"alchemy_mana_stone:HIGH_WATER":285,"alchemy_mana_stone:HIGH_ICE":286,"alchemy_mana_stone:HIGH_FIRE":287,"alchemy_mana_stone:HIGH_THUNDER":288,"alchemy_mana_stone:HIGH_HOLY":289,"alchemy_mana_stone:HIGH_DARK":290,"alchemy_mana_stone:HIGH_STONE":291,"alchemy_healing_potion":292,"alchemy_healing_potion:NORMAL":293,"alchemy_healing_potion:HIGH_NATURE":294,"alchemy_healing_potion:HIGH_WATER":295,"alchemy_healing_potion:HIGH_ICE":296,"alchemy_healing_potion:HIGH_FIRE":297,"alchemy_healing_potion:HIGH_THUNDER":298,"alchemy_healing_potion:HIGH_HOLY":299,"alchemy_healing_potion:HIGH_DARK":300,"alchemy_healing_potion:HIGH_STONE":301,"alchemy_power_potion":302,"alchemy_power_potion:NORMAL":303,"alchemy_power_potion:HIGH_NATURE":304,"alchemy_power_potion:HIGH_WATER":305,"alchemy_power_potion:HIGH_ICE":306,"alchemy_power_potion:HIGH_FIRE":307,"alchemy_power_potion:HIGH_THUNDER":308,"alchemy_power_potion:HIGH_HOLY":309,"alchemy_power_potion:HIGH_DARK":310,"alchemy_power_potion:HIGH_STONE":311,"alchemy_hard_shell_potion":312,"alchemy_hard_shell_potion:NORMAL":313,"alchemy_hard_shell_potion:HIGH_NATURE":314,"alchemy_hard_shell_potion:HIGH_WATER":315,"alchemy_hard_shell_potion:HIGH_ICE":316,"alchemy_hard_shell_potion:HIGH_FIRE":317,"alchemy_hard_shell_potion:HIGH_THUNDER":318,"alchemy_hard_shell_potion:HIGH_HOLY":319,"alchemy_hard_shell_potion:HIGH_DARK":320,"alchemy_hard_shell_potion:HIGH_STONE":321,"alchemy_swiftness_potion":322,"alchemy_poison_potion":323,"alchemy_poison_potion:THROW":324,"alchemy_poison_potion:COAT":325,"alchemy_explosion":326,"alchemy_explosion:NORMAL":327,"alchemy_explosion:HIGH_NATURE":328,"alchemy_explosion:HIGH_WATER":329,"alchemy_explosion:HIGH_ICE":330,"alchemy_explosion:HIGH_FIRE":331,"alchemy_explosion:HIGH_THUNDER":332,"alchemy_explosion:HIGH_HOLY":333,"alchemy_explosion:HIGH_DARK":334,"alchemy_explosion:HIGH_STONE":335,"alchemy_world_transmutation":336,"alchemy_world_transmutation:WATER_TO_LAND":337,"alchemy_world_transmutation:FLOOD":338,"alchemy_world_transmutation:FREEZE":339,"alchemy_world_transmutation:MUD":340,"alchemy_world_transmutation:SHATTER":341,"alchemy_world_transmutation:WALL":342,"alchemy_world_transmutation:CLIFF":343,"ALCHEMIST_GATHERING":344,"velsa_arcane_bolt":345,"velsa_cognitive_corruption":346,"velsa_space_fold":347,"velsa_dimension_collapse":348,"velsa_existence_breakdown":349,"INCOMPLETE_HIGH_DIMENSION_CORRUPTION":350,"COGNITIVE_BACKLASH":351,"heavy_slash":352,"leon_strike":353,"tentacle_lash":360,"tentacle_bind":361,"tentacle_sink":362,"water_ink":363,"lion_fist":372,"lion_claw":373,"lion_bite":374,"lion_command":375,"lion_roar":376,"WILD_INSTINCT":377,"WILD_CLIMB":378,"HUNT_WOUNDS":379,"POWERFUL_JAWS":380});
export const VisualDatabase=(()=>{
  const artworkEntries=CARD_ART_BUILD?.entries||{};
  const optimizedOriginals=new Map();
  for(const entry of Object.values(artworkEntries)){
    for(const tier of ["hud","card","preview"]){
      const url=entry[tier];
      if(typeof url==="string"&&url.startsWith("assets/generated/card-art/")&&!optimizedOriginals.has(url))
        optimizedOriginals.set(url,entry.original);
    }
  }
  // Resolve only registered local artwork. Exact case wins when both originals
  // exist; an uppercase-only PNG is discovered without a failing HTTP request.
  function artworkKey(path){
    if(typeof path!=="string"||!path)return null;
    try{
      let relative=path;
      if(typeof document!=="undefined"){
        const root=new URL("./",document.baseURI),url=new URL(path,root);
        if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return null;
        relative=url.pathname.slice(root.pathname.length);
      }
      else relative=relative.replace(/^\.\//,"").split(/[?#]/,1)[0];
      return decodeURIComponent(relative);
    }catch(_error){return null;}
  }
  function artworkUrl(path,tier="card"){
    const key=artworkKey(path);if(!key)return path;
    if(!["hud","card","preview"].includes(tier))return path;
    let entry=Object.hasOwn(artworkEntries,key)?artworkEntries[key]:null;
    if(!entry&&/\.png$/i.test(key)){
      const stem=key.slice(0,-4);
      const alternate=[stem+".png",stem+".PNG"].find(candidate=>Object.hasOwn(artworkEntries,candidate));
      if(alternate)entry=artworkEntries[alternate];
    }
    return entry?.[tier]||entry?.original||path;
  }
  function originalArtworkFor(path){return optimizedOriginals.get(artworkKey(path))||null;}
  function group(name){return VISUALS[name]||null;}
  function get(groupName,id){return group(groupName)?.[id]||null;}
  function asset(groupName,id,key){return get(groupName,id)?.[key]??null;}
  function presentation(groupName,id){return VISUALS.presentation?.[groupName]?.[id]||null;}

  function register(groupName,id,definition){
    if(!groupName||!id||!definition)return null;
    VISUALS[groupName]=VISUALS[groupName]||{};
    VISUALS[groupName][id]={...(VISUALS[groupName][id]||{}),...definition};
    return VISUALS[groupName][id];
  }

  function character(id){return get("characters",id);}
  function characterArtDefinition(characterId){
    const id=globalThis.CHARACTERS?.[characterId]?.visualId;
    return id?character(id):null;
  }
  function registeredCharacterCardArt(characterId){
    const cardId=String(characterId||"")+"_card",definition=globalThis.CardDatabase?.get?.(cardId);
    return definition?.type==="CHARACTER"&&definition.characterId===characterId?card(cardId)?.art:null;
  }
  function characterCardArt(characterId){
    const art=characterArtDefinition(characterId);
    return registeredCharacterCardArt(characterId)||art?.card||art?.portrait||heroArtworkPath(characterId);
  }
  function campaignSpeakerArt(speaker){
    const id=campaignSpeakers[speaker], art=characterArtDefinition(id);
    const hero=heroArtworkPath(id);
    return hero?{src:hero,crop:true}:art?.portrait?{src:art.portrait,crop:false}:null;
  }
  function characterBattle(id){return character(id)?.battle||null;}
  // Use the exact checked-in filename for each approved hero illustration.
  // The Pages art manifest only selects a smaller rendition.
  const heroArtwork=Object.freeze({
    viola:"viola.PNG",safiya:"safiya.PNG",alchemist:"alchemist.PNG",
    avreshi:"avreshi.png",magda:"magda.png",livia:"livia.png",leon:"leon.png",cassandra:"cassandra.png",
    reina:"reina.png",ophi:"ophi.png",colin:"colin.png",kahn:"kahn.png",
    church_saint:"church_saint.png",church_templar_hero:"church_templar_hero.png",
    seraphina:"seraphina.png",nereia:"nereia.png",
    cat_thief_hero:"cat_thief_hero.png",angel_archer_hero:"angel_archer_hero.png",
    velsa:"velsa.png"
  });
  function heroArtworkPath(characterId){
    const id=String(characterId||"");
    return Object.hasOwn(heroArtwork,id)?heroArt+heroArtwork[id]:null;
  }
  const cardSceneRoot="assets/images/cards/backgrounds/";
  const characterScenes=Object.freeze({
    livia:"livia-snow-forest.webp",seraphina:"seraphina-gothic-castle.webp",
    viola:"viola-eclipse-sanctuary.webp",cassandra:"cassandra-observatory.webp",
    safiya:"safiya-moonlit-court.webp",alchemist:"alchemist-workshop.webp",
    magda:"magda-arena.webp",cat_thief_hero:"milah-rooftop-market.webp"
  });
  const factionScenes=Object.freeze({
    ELVEN:"elf-forest.webp",ELF_EMPIRE:"elf-forest.webp",IMPERIAL:"imperial-capital.webp",
    CHURCH:"church-cathedral.webp",DEMON:"demon-rift.webp",SEA_WORLD:"sea-coral-court.webp",
    DARK_ELF:"viola-eclipse-sanctuary.webp",ANGEL:"angel-sky-sanctuary.webp",HUNTER:"hunter-frontier.webp",BEAST:"hunter-frontier.webp",VAMPIRE:"seraphina-gothic-castle.webp"
  });
  function characterCardScenery(candidate){
    if(candidate?.type!=="CHARACTER")return null;
    const card=globalThis.CardDatabase?.get?.(candidate.id);
    if(card?.type!=="CHARACTER"||card.characterId!==candidate.characterId)return null;
    const scene=(Object.hasOwn(characterScenes,card.characterId)?characterScenes[card.characterId]:null)||
      (Object.hasOwn(factionScenes,card.faction)?factionScenes[card.faction]:null);
    return scene?cardSceneRoot+scene:null;
  }
  // Source-art-reviewed focus points in normalized source coordinates (x, y, square width fraction).
  // All current registered character images, including the campaign SVG busts.
  const HUD_PORTRAIT_FOCUS=Object.freeze({
    "beast_centaur_archer":[0.37,0.26,0.32],
    "beast_centaur_axe":[0.46,0.24,0.32],
    "beast_foxkin":[0.41,0.24,0.4],
    "beast_boarkin":[0.54,0.25,0.44],
    "beast_catkin":[0.63,0.15,0.35],
    "beast_moon_priest":[0.51,0.21,0.35],
    "beast_lion_king":[0.48,0.17,0.43],
    "beast_wolfkin":[0.58,0.15,0.34],
    "demon_imp":[0.61,0.27,0.34],
    "demon_warrior":[0.53,0.2,0.33],
    "demon_hellhound":[0.69,0.47,0.48],
    "demon_succubus":[0.49,0.18,0.32],
    "viola":[0.54,0.14,0.29],
    "felguard":[0.39,0.16,0.29],
    "alchemist":[0.51,0.15,0.33],
    "safiya":[0.51,0.18,0.31],
    "magda":[0.48,0.09,0.31],
    "livia":[0.49,0.09,0.3],
    "leon":[0.53,0.09,0.29],
    "kahn":[0.49,0.08,0.28],
    "cassandra":[0.53,0.11,0.3],
    "darkelf_oathblade":[0.54,0.17,0.3],
    "darkelf_wayfarer":[0.48,0.16,0.32],
    "darkelf_hexarcher":[0.46,0.14,0.3],
    "darkelf_veilweaver":[0.47,0.14,0.3],
    "darkelf_bondbreaker":[0.47,0.16,0.28],
    "imperial_swordsman":[0.57,0.14,0.32],
    "imperial_spearman":[0.48,0.19,0.29],
    "imperial_archer":[0.49,0.13,0.32],
    "imperial_heavy_guard":[0.49,0.16,0.32],
    "imperial_hammer":[0.64,0.22,0.34],
    "imperial_mage":[0.46,0.14,0.31],
    "imperial_cavalry":[0.46,0.22,0.31],
    "avreshi":[0.51,0.08,0.31],
    "reina":[0.53,0.09,0.28],
    "elf_shapeshifter":[0.51,0.25,0.35],
    "elf_ranger":[0.56,0.14,0.3],
    "elf_guard":[0.51,0.13,0.31],
    "elf_priest":[0.53,0.16,0.29],
    "ophi":[0.49,0.1,0.32],
    "ophi_eagle":[0.59,0.25,0.44],
    "colin":[0.5,0.09,0.28],
    "church_apprentice":[0.47,0.13,0.31],
    "church_heavy_knight":[0.46,0.24,0.31],
    "church_templar":[0.39,0.2,0.32],
    "church_bishop":[0.48,0.14,0.32],
    "church_templar_hero":[0.56,0.09,0.29],
    "church_saint":[0.53,0.14,0.31],
    "vampire_swordsman":[0.49,0.14,0.3],
    "vampire_assassin":[0.72,0.17,0.34],
    "vampire_gargoyle":[0.28,0.33,0.38],
    "vampire_blood_mage":[0.45,0.19,0.31],
    "seraphina":[0.56,0.1,0.29],
    "sea_merfolk_spearman":[0.55,0.17,0.35],
    "sea_crab_guard":[0.56,0.52,0.52],
    "sea_siren":[0.39,0.17,0.34],
    "sea_tide_mage":[0.64,0.27,0.44],
    "nereia":[0.58,0.11,0.32],
    "cat_thief_hero":[0.54,0.1,0.32],
    "angel_penitent":[0.53,0.18,0.35],
    "angel_judicator":[0.56,0.26,0.3],
    "angel_sentinel":[0.43,0.3,0.31],
    "angel_soulkeeper":[0.49,0.2,0.35],
    "angel_archer_hero":[0.54,0.07,0.31],
    "velsa":[0.56,0.1,0.31],
    "campaign_gate_commander":[0.5,0.42,0.76],
    "campaign_captive":[0.5,0.42,0.76],
    "campaign_road_civilian":[0.5,0.42,0.76],
    "campaign_seda":[0.5,0.42,0.76],
    "campaign_deran":[0.5,0.42,0.76],
    "campaign_road_sword_blocker":[0.5,0.42,0.76],
    "campaign_road_bow_blocker":[0.5,0.42,0.76],
    "imperial_spearman_test":[0.5,0.42,0.76]
  });
  function hudPortraitCrop(characterId,width,height){
    const focus=Object.hasOwn(HUD_PORTRAIT_FOCUS,characterId)?HUD_PORTRAIT_FOCUS[characterId]:null;
    if(!focus||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
    const [x,y,fraction]=focus,side=Math.min(width*fraction,width,height);
    const left=Math.max(0,Math.min(width-side,x*width-side/2));
    const top=Math.max(0,Math.min(height-side,y*height-side/2));
    return {width:100*width/side,height:100*height/side,left:-100*left/side,top:-100*top/side};
  }
  function applyHudPortraitCrop(image,characterId){
    const crop=hudPortraitCrop(characterId,image?.naturalWidth,image?.naturalHeight);
    if(!image?.style)return false;
    if(!crop){image.removeAttribute?.('data-portrait-crop');return false;}
    for(const [key,value] of Object.entries(crop))image.style.setProperty('--portrait-'+key,value+'%');
    image.setAttribute('data-portrait-crop','');
    return true;
  }
  function characterHudPortrait(characterId){
    if(!characterId)return null;
    // Confirm identity against the card catalog, then use the same registered
    // source as the card face. Presentation never invents an asset filename.
    const source=registeredCharacterCardArt(characterId);
    const path=source||heroArtworkPath(characterId)||characterCardArt(characterId);
    return path?artworkUrl(path,"hud"):null;
  }
  // Exact portrait-like visual lookup. IDs are canonical skill identities, never names or weapon guesses.
  // Same lazy DOM atlas owner, separate exact item ID catalogue.
  const ITEM_ICON_INDEX=Object.freeze({"hp_potion_small":0,"hp_potion_medium":1,"hp_potion_large":2,"mp_potion_small":3,"mp_potion_medium":4,"mp_potion_large":5,"expedition_resource_bottle":6,"stealth_potion":7,"underwater_breathing_herb":8,"angel_feather":9,"lightning_rod":10,"canoe":11,"torch":12});
  function itemIcon(itemId){
    if(typeof itemId!=="string"||!Object.hasOwn(ITEM_ICON_INDEX,itemId))return null;
    const slot=ITEM_ICON_INDEX[itemId];
    return {url:"assets/ui/item-icons/item-atlas-01-46ae33c1d999.webp",column:slot%4,row:Math.floor(slot/4),columns:4,rows:4};
  }
  function skillIcon(semanticId){
    if(typeof semanticId!=="string"||!Object.hasOwn(SKILL_ICON_INDEX,semanticId))return null;
    const index=SKILL_ICON_INDEX[semanticId],slot=index%12;
    return {url:SKILL_ICON_SHEETS[Math.floor(index/12)],column:slot%4,row:Math.floor(slot/4)};
  }
  function card(id){return get("cards",id);}
  function terrainMaterial(id){return get("terrainMaterials",id)||presentation("terrain",id);}
  function object(id){return get("objects",id)||presentation("objects",id);}
  function effect(id){return get("effects",id)||presentation("effects",id);}
  function animation(id){return get("animations",id);}

  return{
    group,get,asset,presentation,register,
    character,characterBattle,characterHudPortrait,hudPortraitCrop,applyHudPortraitCrop,characterCardArt,characterCardScenery,campaignSpeakerArt,artworkUrl,originalArtworkFor,skillIcon,itemIcon,card,terrainMaterial,object,effect,animation
  };
})();

globalThis.VISUALS=VISUALS;
globalThis.VisualDatabase=VisualDatabase;

// GitHub Pages is case-sensitive, while artwork may arrive as .png or .PNG.
// A single failed-IMG owner handles generated-art fallback and the existing
// local PNG case retry. Original authoring files and visual identities remain.
function installGamePngCaseFallback(){
  if(typeof document==="undefined"||typeof document.addEventListener!=="function")return;
  document.addEventListener("error",event=>{
    const image=event.target;
    if(image?.tagName!=="IMG"||!image.src)return;
    let requested;
    try{requested=new URL(image.src,document.baseURI);}catch(_error){return;}
    if(requested.origin!==new URL(document.baseURI).origin||
       !requested.pathname.split("/").includes("assets"))return;
    const original=VisualDatabase.originalArtworkFor(requested.href);
    if(original){
      // Shared card UI retries a transient optimized-art error before falling
      // back to a larger original. Other consumers (including HUD) are unchanged.
      const managedCard=image.classList?.contains("hero-card__figure")||
        image.classList?.contains("battle-card-art-image");
      if(managedCard&&image.dataset.ct2OptimizedRetry!=="1")return;
      image.src=new URL(original,document.baseURI).href;
      event.stopImmediatePropagation?.();
      return;
    }
    const extension=requested.pathname.slice(-4);
    if(extension!==".png"&&extension!==".PNG")return;
    // One alternate attempt per picture/path, including if its IMG node is
    // recycled later for a different character. Never oscillate on 404/403.
    const key=`${requested.origin}${requested.pathname.slice(0,-4)}${requested.search}`;
    if(image.dataset.ct2PngCaseTried===key)return;
    image.dataset.ct2PngCaseTried=key;
    // Remember the known authored request before trying alternate casing.
    if(!image.dataset.ct2ArtPreferredSrc)image.dataset.ct2ArtPreferredSrc=requested.href;
    requested.pathname=requested.pathname.slice(0,-4)+
      (extension===".png"?".PNG":".png");
    image.src=requested.href;
    // Do not let card/HUD missing-art handlers hide the first retry.
    event.stopImmediatePropagation?.();
  },true);
}
installGamePngCaseFallback();

