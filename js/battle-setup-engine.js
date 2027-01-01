import {VOLCANIC_CONTEST,VOLCANIC_EXPEDITION} from "./stage-database.js";
import {DeploymentEngine} from "./deployment-engine.js";
import {VOLCANO} from "./map-database.js";
import {createInitialEscort} from "./campaign-escort.js";
export const BattleSetupEngine=(()=>{
  function hashSeed(seed){
    let h=2166136261>>>0;
    for(const ch of String(seed??"CARD_TACTICS")){
      h^=ch.charCodeAt(0);
      h=Math.imul(h,16777619)>>>0;
    }
    return h||0x6d2b79f5;
  }

  function createRandom(seed){
    let a=hashSeed(seed)>>>0;
    return()=>{
      a=(a+0x6D2B79F5)>>>0;
      let t=a;
      t=Math.imul(t^(t>>>15),t|1);
      t^=t+Math.imul(t^(t>>>7),t|61);
      return((t^(t>>>14))>>>0)/4294967296;
    };
  }

  function weightedChoice(entries,random){
    const valid=(entries||[]).filter(entry=>Number(entry?.weight||0)>0);
    if(!valid.length)return null;
    const total=valid.reduce((sum,entry)=>sum+Number(entry.weight||0),0);
    let roll=random()*total;
    for(const entry of valid){
      roll-=Number(entry.weight||0);
      if(roll<0)return entry;
    }
    return valid[valid.length-1];
  }

  function resolveEnvironment(stage,battleSetup={}){
    const source={...(stage?.environment||{})};
    const legacyPool=Array.isArray(source.weatherPool)?source.weatherPool:[];
    const climatePool=source.climatePool&&typeof source.climatePool==="object"?source.climatePool:null;
    delete source.weatherPool;delete source.climatePool;

    const battleSeed=
      battleSetup?.seed ??
      stage?.generatedBattlefield?.seed ??
      `${stage?.id||"stage"}:default`;

    const climateSeed=hashSeed(`${battleSeed}|${stage?.id||"stage"}|CLIMATE`),climateRandom=createRandom(climateSeed);
    const fogSeed=hashSeed(`${battleSeed}|${stage?.id||"stage"}|FOG`),fogRandom=createRandom(fogSeed);
    let climate=source.climate&&typeof source.climate==="object"?JSON.parse(JSON.stringify(source.climate)):null;
    let selectedPreset=null,selectedPrecipitation=null;
    const naturalWindEnabled=source.naturalWindProfile===true&&stage?.mode==="VERSUS"&&!!climatePool&&!source.wind&&!climate?.wind&&source.windX==null&&source.windY==null&&source.windStrength==null;

    if(climatePool){
      let precipitationEntries=Array.isArray(climatePool.precipitation)?climatePool.precipitation:[];
      if(naturalWindEnabled){
        // Transfer the natural typhoon weight from opening dry skies; use the same existing climate preset.
        const weight=EnvironmentEngine.NATURAL_TYPHOON_WEIGHT,base=EnvironmentEngine.climateFromWeather("TYPHOON");
        const dry=precipitationEntries.findIndex(entry=>entry.type==="NONE"&&Number(entry.weight)>=weight);
        if(dry>=0)precipitationEntries=precipitationEntries.flatMap((entry,i)=>i===dry?[
          {type:base.precipitation.type,weight,duration:base.precipitation.turnsRemaining,thunder:base.thunder.intensity,intensity:base.precipitation.intensity},
          {...entry,weight:Number(entry.weight)-weight}]:[entry]);
      }
      selectedPrecipitation=weightedChoice(precipitationEntries,climateRandom);
      climate=climate||{};
      if(selectedPrecipitation){
        climate.precipitation={
          type:selectedPrecipitation.type||"NONE",
          intensity:Number(selectedPrecipitation.intensity??(selectedPrecipitation.type==="HEAVY_RAIN"?1.5:selectedPrecipitation.type==="NONE"?0:1)),
          turnsRemaining:selectedPrecipitation.type==="NONE"?null:Math.max(1,Number(selectedPrecipitation.duration??EnvironmentEngine.WEATHER_TURNS?.[selectedPrecipitation.type]??2))
        };
        if(Number(selectedPrecipitation.thunder||0)>0){
          climate.thunder={intensity:Number(selectedPrecipitation.thunder||1),turnsRemaining:Math.max(1,Number(selectedPrecipitation.duration??2))};
        }
      }
      const fogChance=Math.max(0,Math.min(1,Number(climatePool.fogChance||0)));
      if(fogRandom()<fogChance){
        climate.fog={intensity:Number(climatePool.fogIntensity||1),turnsRemaining:Math.max(1,Number(climatePool.fogDuration||EnvironmentEngine.WEATHER_TURNS?.FOG||2))};
      }else if(!climate.fog){
        climate.fog={intensity:0,turnsRemaining:null};
      }
    }else{
      const valid=legacyPool.filter(entry=>EnvironmentEngine.WEATHER?.[entry?.weather]);
      if(valid.length){
        selectedPreset=weightedChoice(valid,climateRandom);
        if(selectedPreset)climate=EnvironmentEngine.climateFromWeather(selectedPreset.weather,selectedPreset.duration??EnvironmentEngine.WEATHER_TURNS?.[selectedPreset.weather]??null);
      }else if(!climate){
        climate=EnvironmentEngine.climateFromWeather(source.weather||"CLEAR",source.weatherTurns??null);
      }
    }

    climate=climate||EnvironmentEngine.climateFromWeather("CLEAR",null);

    const precipType=climate.precipitation?.type||"NONE",thunder=Number(climate.thunder?.intensity||0)>0,fog=Number(climate.fog?.intensity||0)>0;
    let baseStrength=precipType==="SNOW"?.85:precipType==="HEAVY_RAIN"?1.45:precipType==="RAIN"?1.0:fog?.45:.75;
    if(thunder)baseStrength=Math.max(baseStrength,1.85);
    if(Number(selectedPrecipitation?.windMin||0)>0)baseStrength=Math.max(baseStrength,Number(selectedPrecipitation.windMin));

    const windSeed=hashSeed(`${battleSeed}|${stage?.id||"stage"}|WIND`),windRandom=createRandom(windSeed),dirs=[
      {x:1,y:0},{x:1,y:1},{x:0,y:1},{x:-1,y:1},{x:-1,y:0},{x:-1,y:-1},{x:0,y:-1},{x:1,y:-1}
    ];
    const generatedDir=dirs[Math.floor(windRandom()*dirs.length)]||dirs[0],generatedStrength=Math.round((baseStrength*(.82+windRandom()*.36))*100)/100;
    const explicit=source.wind&&typeof source.wind==="object"?source.wind:null;
    const openingWeather=thunder?(Number(climate.thunder.intensity)>=1.2?"TYPHOON":"THUNDERSTORM"):precipType==="SNOW"?(selectedPrecipitation?.windMin>=2.1?"BLIZZARD":"SNOW"):precipType==="NONE"?(fog?"FOG":"CLEAR"):precipType;
    const wind=naturalWindEnabled?EnvironmentEngine.naturalWind(windSeed,0,openingWeather):EnvironmentEngine.normalizeWind?.(explicit||climate.wind||{x:source.windX??generatedDir.x,y:source.windY??generatedDir.y,strength:Math.max(Number(source.windStrength??0),generatedStrength)})||{x:generatedDir.x,y:generatedDir.y,strength:generatedStrength};
    climate.wind={...wind};

    // One seeded world moon cycle; an explicit stage moonPhase/moonlight wins.
    const moonSeed=hashSeed(`${battleSeed}|${stage?.id||"stage"}|MOONLIGHT`);
    const moonRoll=createRandom(moonSeed)();
    const phases=EnvironmentEngine.MOON_PHASES;
    const moonPhase=source.moonPhase||source.moonlight||phases[Math.floor(moonRoll*phases.length)].id;
    const environment={...source,climate,wind,moonPhase,...(naturalWindEnabled?{naturalWindSchedule:{seed:windSeed,scheduledTurn:0,appliedTurn:0,locked:false}}:{})};
    delete environment.weather;delete environment.weatherTurns;delete environment.windX;delete environment.windY;delete environment.windStrength;
    const preview=EnvironmentEngine.create(environment),snapshot=EnvironmentEngine.climateSnapshot(preview),weather=snapshot.legacyWeather,weatherTurns=preview.weatherTurnsRemaining;

    return{environment,meta:{weather,weatherTurns,weatherSeed:climateSeed,battleSeed,climateSeed,fogSeed,windSeed,moonSeed,
      moonPhase:preview.moonPhase,moonlight:preview.moonlight,wind:{...wind},climate:snapshot,selectedPreset:selectedPreset?.weather||null,selectedPrecipitation:selectedPrecipitation?{...selectedPrecipitation}:null}};
  }

  function expeditionSection(map,scenario){
    const {leg,section,chambers,patrolPads,routeEncounters,chests,bossAnchor}=map.dungeon;
    const campaign=VOLCANIC_EXPEDITION,boss=campaign.chamberBosses[leg];
    if(!boss)throw new Error("INVALID_EXPEDITION_SEGMENT");
    const last=leg===campaign.chamberBosses.length-1,definitions=[],clearIds=[],branchClearIds=[];
    if(section==="ARENA"){
      definitions.push({id:boss.id,monsterId:boss.monsterId,announcedAs:`王房 ${leg+1}｜${boss.name}`,
        trigger:{type:"BATTLE_START"},spawn:{tiles:[bossAnchor],dry:true,partySize:scenario.partySize}});
      clearIds.push(boss.id);
    }else{
      for(const [i,room] of chambers.entries()){
        const wave=campaign.routes[(i+leg)%campaign.routes.length],backup=wave.reinforcement;
        const id=`leg_${leg}_${wave.id}`,reinforcement=`leg_${leg}_${backup.id}`;
        const patrolId=`${id}_patrol`,guardId=`${id}_guard`;
        const side=i?"南側":"北側",residents=campaign.residentEncounters;
        const route=routeEncounters[room.id];
        const trigger=[];
        for(let y=room.y;y<room.y+room.height;y++)for(let x=room.x;x<room.x+room.width;x++)trigger.push({x,y});
        const spawn={tiles:patrolPads[room.id],territoryRadius:wave.territoryRadius,dry:true};
        definitions.push({id:patrolId,monsterId:wave.monsterId,announcedAs:`${side}巡邏`,
          trigger:{type:"BATTLE_START"},spawn:{tiles:[route.patrol[0]],dry:true,
            count:residents.patrolCount,territoryRadius:wave.territoryRadius,
            route:{kind:"PATROL",points:route.patrol}}});
        definitions.push({id:guardId,monsterId:backup.monsterId,announcedAs:`${side}守衛`,
          trigger:{type:"BATTLE_START"},spawn:{tiles:[route.guard],dry:true,
            count:residents.guardCount,territoryRadius:residents.guardTerritoryRadius,
            ...(leg===0?{defeatItemId:residents.firstMazeGuardDrop}:{}),
            route:{kind:"GUARD",points:[]}}});
        definitions.push({id,monsterId:wave.monsterId,announcedAs:`第 ${leg+1} 段｜${side}伏兵`,
          trigger:{type:"TILE_ENTER",team:"PLAYER",tiles:trigger},
          spawn:{...spawn,count:wave.counts[scenario.partySize-1]}});
        definitions.push({id:reinforcement,monsterId:backup.monsterId,announcedAs:"通道增援",
          trigger:{type:"ENCOUNTER_PROGRESS"},conditions:[{type:"ANY_ENCOUNTER_CLEARED",encounterIds:[id]}],
          spawn:{...spawn,count:backup.counts[scenario.partySize-1]}});
        clearIds.push(reinforcement);
        branchClearIds.push([patrolId,guardId,id,reinforcement]);
      }
    }
    const chestState=Object.fromEntries(chests.map(({lootKey,...site})=>{
      const itemId=lootKey==="arena"?boss.arenaLoot:campaign.chestLoot[lootKey];
      if(!globalThis.ItemDatabase?.get(itemId))throw new Error("INVALID_EXPEDITION_SUPPLY");
      return [site.id,{...site,itemId,opened:false}];
    }));
    return {definitions,chests:chestState,progress:{leg,section,title:section==="ARENA"?boss.name:`第 ${leg+1} 段｜熔岩迷宮`,
      finalArena:last&&section==="ARENA",clearIds,branchClearIds}};
  }
  function spawnExpeditionSection(definitions,context){
    const state=globalThis.EncounterEngine.create(definitions,{naturalEcology:false});
    globalThis.EncounterEngine.spawnInitial(state,context);
    return state;
  }
  function expeditionPortal(stageState,map,units,unit=null){
    const progress=stageState?.expedition;
    if(!progress||progress.finalArena||!map?.dungeon?.exit)return null;
    const {x,y}=map.dungeon.exit;
    const clear=ids=>ids.every(id=>globalThis.EncounterEngine?.isCleared?.(stageState.encounterState,id,units));
    const ready=progress.branchClearIds?.length?progress.branchClearIds.some(clear):progress.clearIds.some(id=>clear([id]));
    return {x,y,ready,reachable:!!unit?.alive&&Math.abs(unit.x-x)+Math.abs(unit.y-y)<=1,
      label:progress.section==="MAZE"?"進入王房":"進入下一段迷宮"};
  }

  function create({stageId,battleSetup,TEAM,random=Math.random,unitRuntime=globalThis.UnitRuntimeEngine,selectInitialEcology=null}){
    const stage=StageDatabase.get(stageId);
    if(!stage)throw new Error(`Unknown stage: ${stageId}`);

    const scenario=globalThis.MapGenerator?.normalizeRoomScenario(battleSetup?.scenario);
    if(scenario&&stage.mode!=="VERSUS")throw new Error("INVALID_VOLCANO_MATCH");
    const coop=scenario?.mode==="PVE_COOP";
    const volcanicContest=scenario?.mode==="PVPVE";
    const ids=battleSetup?.partyCards;
    if(coop&&(!Array.isArray(ids)||ids.length!==scenario.partySize||
       Array.from(ids).some(id=>!CardDatabase.partyCharacter(id))))
      throw new Error("INVALID_COOP_ROSTER");
    if(!coop&&ids!==undefined)throw new Error("INVALID_COOP_ROSTER");
    let map;
    if(stage.mode==="VERSUS"&&stage.battlefield?.type==="PROCEDURAL"){
      if(!globalThis.MapGenerator?.generateVersus)throw new Error("MapGenerator.generateVersus is not loaded.");

      const generated=MapGenerator.generateVersus({
        size:battleSetup?.mapSize||stage.battlefield.defaultSize||"MEDIUM",
        seed:battleSetup?.seed,scenario,dryBossTrial:battleSetup?.bossTrial===true,
        theme:battleSetup?.mapTheme??stage.battlefield.theme??null,
        coreRules:stage.coreRules||{},
        // Explicit test-only constraint; normal battles retain natural chance.
        springMode:battleSetup?.hydrologyTest===true?battleSetup?.springMode:"RANDOM"
      });

      map=generated.map;
      stage.cores=generated.cores;
      stage.deploymentPoints=generated.deploymentPoints;
      stage.generatedBattlefield=generated.meta;
      if(volcanicContest){
        stage.name=map.name;
        stage.competitiveObjective=VOLCANIC_CONTEST;
        stage.generatedBattlefield.competitiveObjective=stage.competitiveObjective;
        stage.victory=null;stage.defeat=null;stage.captureDamage=0;stage.scriptId=null;
        // Keep the two deployment areas and their existing local observation
        // strength, but remove the cores as objects, targets and objectives.
        for(const core of stage.cores){
          const point=stage.deploymentPoints.find(p=>p.owner===core.owner&&p.capturable===false);
          if(point)point.observationAnchor={x:core.x,y:core.y,range:stage.intelRules.coreVisionRange};
          const tile=globalThis.TacticalEngine.tile(map,core.x,core.y);
          if(tile)delete tile.core;
        }
        stage.cores=[];
        map.objects=map.objects.filter(object=>object.type!=="CORE");
      }
      if(generated.meta.theme===VOLCANO.id){
        stage.environment={...stage.environment,...VOLCANO.openingEnvironment};
        stage.naturalEcology=VOLCANO.naturalEcology;
      }

      if(battleSetup&&!battleSetup.seed)battleSetup.seed=generated.meta.seed;
      if(battleSetup&&!battleSetup.mapSize)battleSetup.mapSize=generated.meta.size;
    }else{
      map=MapDatabase.createMap(stage.mapId);
    }

    const dragonGoal=scenario?"volcano_dragon":null;
    if(!coop&&(dragonGoal||battleSetup?.bossTrial===true||battleSetup?.bossTrial==="ancient_red_dragon")){
      const monsterId=dragonGoal?"ancient_red_dragon":battleSetup.bossTrial===true?"boss_trial_treant":battleSetup.bossTrial;
      if(!MapGenerator.supportsLargeScenario(map)||!map.volcano?.summit)
        throw new Error("Boss 測試須使用大型火山地圖");
      const {x,y}=map.volcano.summit;
      stage.encounters=[...(stage.encounters||[]),{id:dragonGoal||"summit_boss_trial",monsterId,spawn:{tiles:[{x,y}],...(dragonGoal?{arenaPatrol:true}:{})}}];
    }

    const expedition=coop?expeditionSection(map,scenario):null;
    if(expedition){
      stage.name=map.name;stage.scriptId=null;
      stage.victory={...VOLCANIC_EXPEDITION.victory};stage.defeat={...VOLCANIC_EXPEDITION.defeat};
      stage.encounters=expedition.definitions;
    }

    if(globalThis.EnvironmentObjectEngine){
      EnvironmentObjectEngine.initializeMap(map,{seed:battleSetup?.seed??stage.generatedBattlefield?.seed??stage.id});
    }
    if(globalThis.HydrologyEngine)HydrologyEngine.initializeMap(map);

    const stageState=StageEngine.create(stage.scriptId,{
      victory:stage.victory,
      defeat:stage.defeat
    });

    if(volcanicContest){
      stageState.bossVictoryEncounter=dragonGoal;
      stageState.competitiveObjective=stage.competitiveObjective;
    }

    const cores=(stage.cores||[]).map(core=>({
      ...core,
      hp:Number(core.hp??core.maxHp??0),
      maxHp:Number(core.maxHp??core.hp??0),
      shield:Number(core.shield??core.maxShield??0),
      maxShield:Number(core.maxShield??core.shield??0)
    }));

    const resolvedEnvironment=resolveEnvironment(stage,battleSetup||{});
    const environmentState=globalThis.EnvironmentEngine
      ?EnvironmentEngine.create(resolvedEnvironment.environment)
      :null;
    if(environmentState)EnvironmentEngine.initializeVolcano(map,environmentState);

    if(resolvedEnvironment.meta){
      stage.generatedEnvironment={...resolvedEnvironment.meta};
      if(stage.generatedBattlefield){
        stage.generatedBattlefield.environment={...resolvedEnvironment.meta};
      }
      if(battleSetup){
        battleSetup.openingWeather=resolvedEnvironment.meta.weather;
        battleSetup.weatherSeed=resolvedEnvironment.meta.weatherSeed;
        battleSetup.openingClimate=JSON.parse(JSON.stringify(resolvedEnvironment.meta.climate));
        battleSetup.climateSeed=resolvedEnvironment.meta.climateSeed;
        battleSetup.openingWind={...resolvedEnvironment.meta.wind};
        battleSetup.windSeed=resolvedEnvironment.meta.windSeed;
      }
    }

    const units=[];
    if(globalThis.ClimateEngine&&environmentState){
      ClimateEngine.initializeMap(map,environmentState);
    }

    const createUnit=(id,team,characterId,x,y)=>
      unitRuntime.create({id,team,characterId,x,y,map,cores});

    const forcedHeroIds=new Set(
      (stage.playerSpawns||[])
        .filter(s=>s.source==="STAGE")
        .map(s=>s.characterId)
    );

    const requestedDeck=coop?[]:stage.fixedDeck?(stage.battleDeck||[]):
      Array.isArray(battleSetup?.deck)&&battleSetup.deck.length
        ?battleSetup.deck
        :stage.battleDeck||[];

    if(!coop&&!stage.fixedDeck&&Array.isArray(battleSetup?.deck)){
      const validation=DeckEngine.validate(battleSetup.deck);
      if(!validation.valid)throw new Error(`出擊牌組不合法：${validation.errors.join(" ")}`);
    }
    const battleDeck=requestedDeck.filter(cardId=>{
      const card=CardDatabase.get(cardId);
      return !(
        CardDatabase.isCharacter(card)&&
        card.unitType==="HERO"&&
        forcedHeroIds.has(card.characterId)
      );
    });

    const cardState=CardPhaseEngine.create({
      deck:battleDeck,
      startingCrystals:Number(stage.cardRules?.startingCrystals||4),
      maxCrystals:Number(stage.cardRules?.maxCrystals||10),
      crystalGrowth:Number(stage.cardRules?.crystalGrowth||1),
      handSize:Number(stage.cardRules?.handSize||5)
    });

    if(stage.fixedDeck)CardPhaseEngine.keepOpeningHand(cardState);

    // Same validated deck authority used by the player. AI is never allowed to
    // mutate the deck after BattleSetupEngine has created its own card zones.
    const autoOpponent=!coop&&stage.mode==="VERSUS"&&stage.ruleset==="CORE_CAPTURE"&&!Array.isArray(battleSetup?.enemyDeck);
    const requestedEnemyDeck=coop?[]:stage.fixedDeck?(stage.enemyDeck||[]):Array.isArray(battleSetup?.enemyDeck)?battleSetup.enemyDeck:autoOpponent?
      DeckEngine.buildOpponentDeck({random,startingCrystals:Number(stage.enemyCardRules?.startingCrystals??stage.cardRules?.startingCrystals??4)}):(stage.enemyDeck||[]);
    if(!coop&&!stage.fixedDeck&&(Array.isArray(battleSetup?.enemyDeck)||autoOpponent)){
      const validation=DeckEngine.validate(requestedEnemyDeck);
      if(!validation.valid)throw new Error(`敵方整備牌組不合法：${validation.errors.join(" ")}`);
    }
    const enemyCardState=CardPhaseEngine.create({
      deck:requestedEnemyDeck,
      startingCrystals:Number(stage.enemyCardRules?.startingCrystals||stage.cardRules?.startingCrystals||4),
      maxCrystals:Number(stage.enemyCardRules?.maxCrystals||stage.cardRules?.maxCrystals||10),
      crystalGrowth:Number(stage.enemyCardRules?.crystalGrowth||stage.cardRules?.crystalGrowth||1),
      handSize:Number(stage.enemyCardRules?.handSize||stage.cardRules?.handSize||5)
    });

    if(!stage.fixedDeck)DeckEngine.shuffle(cardState.zones,random);
    DeckEngine.shuffle(enemyCardState.zones,random);
    DeckEngine.draw(
      enemyCardState.zones,
      Number(stage.enemyCardRules?.handSize||stage.cardRules?.handSize||5)
    );

    (coop?[]:stage.playerSpawns||[]).forEach((u,i)=>
      units.push(createUnit(`p${i}`,TEAM.PLAYER,u.characterId,u.x,u.y))
    );
    (coop?[]:stage.enemySpawns||[]).forEach((u,i)=>
      units.push(createUnit(`e${i}`,TEAM.ENEMY,u.characterId,u.x,u.y))
    );
    // A fixed stage may start with a predeployed escort. Tutorial-driven
    // Chapter 2 keeps its existing post-deployment ledger path unchanged.
    if(!coop&&stage.escort?.initialRoster)stageState.escort=createInitialEscort(stage,units,1);

    const encounterState=globalThis.EncounterEngine?.create?.(
      stage.encounters||[],{naturalEcology:stage.naturalEcology!==false}
    )||null;

    if(encounterState){
      stageState.encounterState=encounterState;
      if(!coop)EncounterEngine.spawnInitial(encounterState,{map,units,createUnit,stage,selectInitialEcology});
    }

    if(coop){
      // Transport seat ownership stays in authority-only stage state, not in
      // the authored character data or public presentation unit projection.
      const partyUnits=ids.map((id,seat)=>{
        const cell=DeploymentEngine.area(stage,"PLAYER")
          .find(({x,y})=>DeploymentEngine.canDeploy({stage,map,units,owner:"PLAYER",x,y}));
        if(!cell)throw new Error("NO_COOP_DEPLOYMENT_CELL");
        const card=CardDatabase.partyCharacter(id);
        const unit=unitRuntime.createFromCard({id:`party_${seat}`,team:TEAM.PLAYER,card,...cell,map,cores});
        if(!unit)throw new Error("INVALID_COOP_ROSTER");
        unit.cardId=card.id;
        units.push(unit);
        return unit.id;
      });
      stageState.coopParty={unitIds:partyUnits,goalEncounter:dragonGoal};
      stageState.expeditionBriefing=VOLCANIC_EXPEDITION.briefing;
      stageState.expedition=expedition.progress;
      stageState.expeditionChests=expedition.chests;
      EncounterEngine.spawnInitial(encounterState,{map,units,createUnit,stage});
    }

    return{
      stage,
      map,
      stageState,
      cores,
      environmentState,
      units,
      cardState,
      enemyCardState,
      encounterState,
      unitSerial:0
    };
  }

  return Object.freeze({create,resolveEnvironment,expeditionSection,expeditionPortal,spawnExpeditionSection});
})();
globalThis.BattleSetupEngine=BattleSetupEngine;
