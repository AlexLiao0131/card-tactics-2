import {canWadeVolcanicLava,isDeepVolcanicLava} from "./map-database.js";
import {ColinShieldMobilityEngine} from "./colin-shield-mobility-engine.js";
export const VerticalMobilityEngine=(()=>{
  const MODE=Object.freeze({
    GROUND:"GROUND",
    WADING:"WADING",
    SWIMMING:"SWIMMING",
    DIVING:"DIVING",
    FLYING:"FLYING",
    BURROWED:"BURROWED",
    WATER_WALK:"WATER_WALK",
    ICE:"ICE",
    SINKING:"SINKING",
    SHIELD_BOAT:"SHIELD_BOAT"
  });

  const LAYER=Object.freeze({
    SURFACE:"SURFACE",
    WATER_SURFACE:"WATER_SURFACE",
    UNDERWATER:"UNDERWATER",
    AIR:"AIR",
    UNDERGROUND:"UNDERGROUND"
  });

  const WATER_MODES=new Set([MODE.WADING,MODE.SWIMMING,MODE.DIVING,MODE.SINKING]);
  const VALID_MODES=new Set(Object.values(MODE));
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value||0)));
  const traitsOf=unit=>new Set(unit?.character?.terrainTraits||[]);
  const profileOf=unit=>unit?.character?.verticalMobility||{};
  const bodyHeight=unit=>Math.max(.25,Number(unit?.character?.collision?.height??2));
  const wadingLimit=unit=>bodyHeight(unit);
  const groundZ=tile=>Number(tile?.elevation||0);
  const waterDepth=tile=>Math.max(0,Number(globalThis.HydrologyEngine?.waterDepth?.(tile)??tile?.waterDepth??0));
  const waterSurfaceZ=tile=>{
    const surface=globalThis.HydrologyEngine?.waterSurfaceZ?.(tile);
    return surface==null?(waterDepth(tile)>0?groundZ(tile)+waterDepth(tile):null):Number(surface);
  };
  const surfaceZ=tile=>{
    const water=waterSurfaceZ(tile);
    if(water!=null&&globalThis.ClimateEngine?.isSolidIce?.(tile))return water;
    return water==null?groundZ(tile):Math.max(groundZ(tile),water);
  };

  function capabilities(unit){
    const traits=traitsOf(unit),profile=profileOf(unit),explicit=new Set(profile.modes||profile.allowedModes||[]);
    const modes=new Set([MODE.GROUND,MODE.WADING,MODE.SWIMMING]);
    for(const mode of explicit)if(VALID_MODES.has(mode))modes.add(mode);
    if(traits.has("AQUATIC"))modes.add(MODE.SWIMMING);
    if(traits.has("DIVING")||profile.canDive)modes.add(MODE.DIVING);
    if(traits.has("FLYING")||profile.canFly)modes.add(MODE.FLYING);
    if(traits.has("BURROWING")||profile.canBurrow)modes.add(MODE.BURROWED);
    if(traits.has("WATER_WALK"))modes.add(MODE.WATER_WALK);
    return Object.freeze({
      modes:Object.freeze([...modes]),
      aquaticOnly:traits.has("AQUATIC")&&!traits.has("AMPHIBIOUS"),
      amphibious:traits.has("AMPHIBIOUS"),
      canFly:modes.has(MODE.FLYING),
      canDive:modes.has(MODE.DIVING),
      canBurrow:modes.has(MODE.BURROWED)
    });
  }

  // Pure swimmers need a column deep enough for their existing body height.
  // WaterDepth includes ice; snowmelt, sheet runoff and solid ice do not
  // substitute for liquid depth. This is independent of the terrain label.
  function canSwimAt(unit,tile){
    if(!tile||isDeepVolcanicLava(tile)||globalThis.TERRAINS?.[tile.terrain]?.passable===false)return false;
    const liquid=globalThis.HydrologyEngine?.liquidDepth?.(tile)??
      Math.max(0,waterDepth(tile)-Math.max(0,Number(tile.iceThickness||0)));
    return liquid>=bodyHeight(unit);
  }

  function hasAquaticFooting(unit,tile,map=unit?._runtimeMap){
    if(!canSwimAt(unit,tile))return false;
    const tactical=globalThis.TacticalEngine;
    if(!map||!tactical?.occupiedCells||!tactical?.tile)return true;
    return tactical.occupiedCells(unit,tile).every(cell=>canSwimAt(unit,tactical.tile(map,cell.x,cell.y)));
  }

  function defaultMode(unit,tile){
    const traits=traitsOf(unit),profile=profileOf(unit),caps=capabilities(unit);
    const requested=String(profile.defaultMode||"").toUpperCase();
    if(caps.aquaticOnly){
      if(!hasAquaticFooting(unit,tile))return MODE.GROUND;
      return requested===MODE.DIVING&&caps.canDive?MODE.DIVING:MODE.SWIMMING;
    }
    if(requested===MODE.DIVING&&caps.canDive&&canSwimAt(unit,tile))return MODE.DIVING;
    if(VALID_MODES.has(requested)&&requested!==MODE.DIVING&&caps.modes.includes(requested))return requested;
    if(traits.has("FLYING")&&caps.canFly)return MODE.FLYING;
    if(waterDepth(tile)>0)return waterStateMode(unit,tile);
    return MODE.GROUND;
  }

  function requestedMode(unit,tile){
    const requested=String(unit?.verticalState?.requestedMode||unit?.verticalState?.mode||defaultMode(unit,tile)).toUpperCase();
    return VALID_MODES.has(requested)?requested:MODE.GROUND;
  }

  function waterStateMode(unit,tile){
    const depth=waterDepth(tile);
    if(depth<=0)return MODE.GROUND;
    const state=String(unit?.waterInteraction?.state||"").toUpperCase(),traits=traitsOf(unit);
    if(state==="WATER_WALK"||traits.has("WATER_WALK"))return MODE.WATER_WALK;
    // A weather commit can publish newly load-bearing ice before the previous
    // water-contact receipt is refreshed. Match the current ice contact rule,
    // without overriding forced submersion or an aquatic actor's own footing.
    const climate=globalThis.ClimateEngine;
    const forced=Number(unit?.waterInteraction?.forcedSubmergeTurns||0)>0;
    if(state==="ICE"||!forced&&!traits.has("AQUATIC")&&climate?.isFrozen?.(tile)&&climate.iceSupports?.(unit,tile))return MODE.ICE;
    if(state==="SINKING")return MODE.SINKING;
    return depth<wadingLimit(unit)?MODE.WADING:MODE.SWIMMING;
  }

  function effectiveMode(unit,tile,{mode=null,aquaticStranded=null}={}){
    if(ColinShieldMobilityEngine.modeAt(unit,tile)==="BOAT"||
      unit?.shieldRidingOn&&unit.shieldRideSurfaceMode==="BOAT")return MODE.SHIELD_BOAT;
    const caps=capabilities(unit),requested=String(mode||requestedMode(unit,tile)).toUpperCase();
    if(requested===MODE.FLYING&&caps.canFly)return MODE.FLYING;
    if(requested===MODE.BURROWED&&caps.canBurrow)return MODE.BURROWED;
    if(requested===MODE.GROUND&&isDeepVolcanicLava(tile)&&canWadeVolcanicLava(unit.character))return MODE.GROUND;
    if(caps.aquaticOnly){
      if(aquaticStranded??!hasAquaticFooting(unit,tile))return MODE.GROUND;
      return requested===MODE.DIVING&&caps.canDive?MODE.DIVING:MODE.SWIMMING;
    }
    if(requested===MODE.DIVING&&caps.canDive&&canSwimAt(unit,tile))return MODE.DIVING;
    if(requested===MODE.WATER_WALK&&traitsOf(unit).has("WATER_WALK")&&waterDepth(tile)>0)return MODE.WATER_WALK;
    return waterStateMode(unit,tile);
  }

  function layerForMode(mode){
    if(mode===MODE.FLYING)return LAYER.AIR;
    if(mode===MODE.BURROWED)return LAYER.UNDERGROUND;
    if(mode===MODE.DIVING||mode===MODE.SINKING)return LAYER.UNDERWATER;
    if(mode===MODE.WADING||mode===MODE.SWIMMING||mode===MODE.SHIELD_BOAT)return LAYER.WATER_SURFACE;
    return LAYER.SURFACE;
  }

  function rememberedFlightAltitude(unit,explicit=null){
    const state=unit?.verticalState||{},profile=profileOf(unit);
    if(explicit!=null)return Number(explicit);
    if(Number.isFinite(Number(state.flightAltitude)))return Number(state.flightAltitude);
    if(state.mode===MODE.FLYING&&Number.isFinite(Number(state.altitude)))return Number(state.altitude);
    return Number(profile.flightAltitude??2);
  }

  function rememberedDiveDepth(unit,explicit=null){
    const state=unit?.verticalState||{},profile=profileOf(unit);
    if(explicit!=null)return Number(explicit);
    if(Number.isFinite(Number(state.diveDepth)))return Number(state.diveDepth);
    if(state.mode===MODE.DIVING&&Number.isFinite(Number(state.depth)))return Number(state.depth);
    return Number(profile.diveDepth??1.5);
  }

  function rememberedBurrowDepth(unit){
    const state=unit?.verticalState||{},profile=profileOf(unit);
    if(Number.isFinite(Number(state.burrowDepth)))return Number(state.burrowDepth);
    if(state.mode===MODE.BURROWED&&Number.isFinite(Number(state.depth)))return Number(state.depth);
    return Number(profile.burrowDepth??unit?.character?.collision?.height??2);
  }

  function flightAltitudeRange(unit){
    const profile=profileOf(unit),caps=capabilities(unit);
    if(!caps.canFly)return null;
    const min=Math.max(0,Number(profile.minFlightAltitude??0));
    const fallback=Math.max(min,Number(profile.flightAltitude??2));
    const max=Math.max(min,Number(profile.maxFlightAltitude??fallback));
    const step=Math.max(.25,Number(profile.flightAltitudeStep??1));
    return Object.freeze({min,max,step});
  }

  function describe(unit,tile,{mode=null,altitude=null,depth=null}={}){
    const profile=profileOf(unit),ground=groundZ(tile),waterDepthValue=waterDepth(tile),waterSurface=waterSurfaceZ(tile),surface=surfaceZ(tile);
    const caps=capabilities(unit);
    const requested=String(mode||requestedMode(unit,tile)).toUpperCase();
    const aquaticStranded=caps.aquaticOnly&&!(requested===MODE.FLYING&&caps.canFly)&&
      !(requested===MODE.BURROWED&&caps.canBurrow)&&!hasAquaticFooting(unit,tile);
    const effective=effectiveMode(unit,tile,{mode,aquaticStranded});
    const requestedAltitude=rememberedFlightAltitude(unit,altitude);
    const flight=flightAltitudeRange(unit)||{min:0,max:Math.max(0,Number(requestedAltitude||0)),step:1};
    const flightAltitude=clamp(requestedAltitude,flight.min,flight.max);
    const requestedDepth=depth==null?Math.max(rememberedDiveDepth(unit),bodyHeight(unit)):Number(depth);
    const maxDive=Math.max(0,Math.min(waterDepthValue,Number(profile.maxDiveDepth??waterDepthValue)));
    const diveDepth=clamp(requestedDepth,0,maxDive);
    const surfaceImmersion=Math.max(0,Number(profile.surfaceImmersion??(traitsOf(unit).has("AQUATIC")?1:.65)));
    const burrowDepth=Math.max(0,rememberedBurrowDepth(unit));

    let physicalZ=ground;
    if(effective===MODE.WATER_WALK||effective===MODE.ICE||effective===MODE.SHIELD_BOAT)physicalZ=surface;
    else if(effective===MODE.SWIMMING)physicalZ=Math.max(ground,(waterSurface??ground)-Math.min(waterDepthValue,surfaceImmersion));
    else if(effective===MODE.DIVING)physicalZ=Math.max(ground,(waterSurface??ground)-diveDepth);
    else if(effective===MODE.SINKING)physicalZ=ground;
    else if(effective===MODE.FLYING)physicalZ=surface+flightAltitude;
    else if(effective===MODE.BURROWED)physicalZ=ground-burrowDepth;
    else if(effective===MODE.WADING)physicalZ=ground;

    const immersionDepth=waterSurface==null?0:Math.max(0,waterSurface-physicalZ);
    return Object.freeze({
      mode:effective,
      aquaticStranded,
      requestedMode:requestedMode(unit,tile),
      groundZ:ground,
      surfaceZ:surface,
      waterSurfaceZ:waterSurface,
      waterDepth:waterDepthValue,
      altitude:effective===MODE.FLYING?flightAltitude:0,
      depth:effective===MODE.DIVING?diveDepth:effective===MODE.BURROWED?burrowDepth:0,
      flightAltitude,
      diveDepth,
      burrowDepth,
      immersionDepth,
      physicalZ,
      renderZ:physicalZ,
      layer:layerForMode(effective)
    });
  }

  function verticalSpan(unit,tile){
    const state=describe(unit,tile);
    const height=Math.max(.25,Number(unit?.character?.collision?.height??2));
    return Object.freeze({
      bottom:state.physicalZ,
      top:state.physicalZ+height,
      height,
      center:state.physicalZ+height*.5,
      layer:state.layer,
      mode:state.mode,
      groundZ:state.groundZ,
      waterSurfaceZ:state.waterSurfaceZ
    });
  }

  function syncUnit(unit,tile,options={}){
    if(!unit||!tile)return null;
    const next=describe(unit,tile,options);
    const previous=unit.verticalState||{};
    unit.z=next.physicalZ;
    unit.verticalState={
      requestedMode:options.mode||previous.requestedMode||next.requestedMode,
      mode:next.mode,
      aquaticStranded:next.aquaticStranded,
      layer:next.layer,
      altitude:next.altitude,
      depth:next.depth,
      flightAltitude:next.flightAltitude,
      diveDepth:next.diveDepth,
      burrowDepth:next.burrowDepth,
      immersionDepth:next.immersionDepth,
      groundZ:next.groundZ,
      surfaceZ:next.surfaceZ,
      waterSurfaceZ:next.waterSurfaceZ,
      waterDepth:next.waterDepth,
      physicalZ:next.physicalZ
    };
    if(previous.mode!==next.mode)globalThis.EffectEngine?.syncVerticalPassives?.(unit);
    return unit.verticalState;
  }

  function initialize(unit,map){
    const tile=map?.tiles?.find(t=>t.x===unit?.x&&t.y===unit?.y)||null;
    if(!tile)return null;
    unit.verticalState={requestedMode:defaultMode(unit,tile)};
    return syncUnit(unit,tile);
  }

  function setMode(unit,tile,mode,{altitude,depth}={}){
    if(!unit||!tile)return{ok:false,reason:"INVALID_TARGET"};
    const normalized=String(mode||"").toUpperCase(),caps=capabilities(unit);
    if(!VALID_MODES.has(normalized))return{ok:false,reason:"UNKNOWN_MODE"};
    if((normalized===MODE.FLYING&&!caps.canFly)||(normalized===MODE.DIVING&&!caps.canDive)||(normalized===MODE.BURROWED&&!caps.canBurrow))return{ok:false,reason:"MODE_NOT_AVAILABLE"};
    if(normalized===MODE.DIVING&&waterDepth(tile)<=0)return{ok:false,reason:"NO_WATER"};
    if(normalized===MODE.DIVING&&!canSwimAt(unit,tile))return{ok:false,reason:"WATER_TOO_SHALLOW",requiredDepth:bodyHeight(unit),waterDepth:waterDepth(tile)};
    if(caps.aquaticOnly&&[MODE.SWIMMING,MODE.DIVING].includes(normalized)&&!hasAquaticFooting(unit,tile))
      return{ok:false,reason:"WATER_TOO_SHALLOW",requiredDepth:bodyHeight(unit),waterDepth:waterDepth(tile)};
    if(isDeepVolcanicLava(tile)){
      const wades=normalized===MODE.GROUND&&canWadeVolcanicLava(unit.character)&&globalThis.TERRAINS?.[tile.terrain]?.passable!==false;
      const clears=normalized===MODE.FLYING&&describe(unit,tile,{mode:normalized,altitude}).physicalZ>groundZ(tile)+Number(tile.lavaDepth);
      if(!wades&&!clears)return {ok:false,reason:"DEEP_LAVA"};
    }
    // Native flight-to-ground transition must obey the same terrain/object
    // rules as any grounded unit; it cannot bypass a wall or solid prop.
    if(normalized===MODE.GROUND&&unit.verticalState?.mode===MODE.FLYING){
      const grounded={...unit,verticalState:{...unit.verticalState,requestedMode:MODE.GROUND,mode:MODE.GROUND}};
      if(!canOccupyTerrain(grounded,tile)||unit._runtimeMap&&globalThis.TacticalEngine?.isBlockedByObject?.(unit._runtimeMap,tile.x,tile.y,grounded))
        return{ok:false,reason:"GROUND_FOOTING_BLOCKED"};
    }
    unit.verticalState={
      ...(unit.verticalState||{}),
      requestedMode:normalized,
      ...(altitude==null?{}:{flightAltitude:Number(altitude)}),
      ...(depth==null?{}:{diveDepth:Number(depth)})
    };
    return{ok:true,state:syncUnit(unit,tile,{mode:normalized,altitude,depth})};
  }

  function setFlightAltitude(unit,tile,altitude){
    if(!unit||!tile)return{ok:false,reason:"INVALID_TARGET"};
    const range=flightAltitudeRange(unit);
    if(!range)return{ok:false,reason:"MODE_NOT_AVAILABLE"};
    const value=clamp(altitude,range.min,range.max);
    return setMode(unit,tile,MODE.FLYING,{altitude:value});
  }

  function adjustFlightAltitude(unit,tile,steps=1,{map=null,units=null}={}){
    const range=flightAltitudeRange(unit);
    if(!range)return{ok:false,reason:"MODE_NOT_AVAILABLE"};
    if(![-1,1].includes(steps))return{ok:false,reason:"INVALID_STEP"};
    const current=describe(unit,tile);
    if(steps>0&&current.mode===MODE.FLYING&&unit.effects?.some(e=>e.preventClimb))return{ok:false,reason:"CLIMB_BLOCKED"};
    // Ground-to-air and air-to-ground are native vertical transitions, not
    // auxiliary hero skills. Keep the same height controls at every altitude.
    if(current.mode!==MODE.FLYING){
      if(steps<0)return{ok:false,reason:"ALREADY_GROUNDED"};
      let altitude=Math.max(range.min,range.step);
      if(isDeepVolcanicLava(tile)){
        const lavaTop=groundZ(tile)+Number(tile.lavaDepth);
        // Take the first flight step that clears the measured lava surface.
        // Otherwise a grounded flyer can never press + a second time to get out.
        while(altitude<range.max&&describe(unit,tile,{mode:MODE.FLYING,altitude}).physicalZ<=lavaTop)
          altitude=Math.min(range.max,altitude+range.step);
      }
      return setMode(unit,tile,MODE.FLYING,{altitude});
    }
    if(steps<0&&current.flightAltitude<=range.min+1e-9){
      // Manual touchdown must validate the actual destination as a grounded
      // footprint, not as the flight mode that cleared the obstacle. Do not
      // mutate the live actor or relax ordinary ground occupancy rules.
      const tactical=globalThis.TacticalEngine,contact=map&&tactical?.tile?.(map,unit.x,unit.y);
      if(!contact||!Array.isArray(units)||!tactical?.canOccupyFootprint)
        return{ok:false,reason:"LANDING_CONTEXT_UNAVAILABLE"};
      if(isDeepVolcanicLava(contact)&&
         (!canWadeVolcanicLava(unit.character)||globalThis.TERRAINS?.[contact.terrain]?.passable===false))
        return{ok:false,reason:"DEEP_LAVA"};
      const projected=describe(unit,contact,{mode:MODE.GROUND});
      const probe={...unit,z:projected.physicalZ,verticalState:{...projected,requestedMode:MODE.GROUND}};
      if(!tactical.canOccupyFootprint(map,units,probe,unit.x,unit.y))
        return{ok:false,reason:"LANDING_BLOCKED"};
      return setMode(unit,contact,MODE.GROUND);
    }
    return setFlightAltitude(unit,tile,current.flightAltitude+steps*range.step);
  }

  function isMode(unit,...modes){return modes.includes(String(unit?.verticalState?.mode||""));}
  function isAirborne(unit){return isMode(unit,MODE.FLYING);}
  function isBurrowed(unit){return isMode(unit,MODE.BURROWED);}
  function isSubmerged(unit){return isMode(unit,MODE.DIVING,MODE.SINKING)||Number(unit?.verticalState?.immersionDepth||0)>0;}
  function ignoresWaterInteraction(unit){
    if(isAirborne(unit)||isBurrowed(unit)||unit?.shieldRidingOn&&unit.shieldRideSurfaceMode==="BOAT")return true;
    const m=unit?._runtimeMap||globalThis.CardTacticsRuntime?.getBattleMap?.();
    const t=m?.tiles?.find(t=>t.x===unit.x&&t.y===unit.y);
    return ColinShieldMobilityEngine.modeAt(unit,t)==="BOAT"||
      unit?.shieldMobilityMode==="BOAT"||unit?.verticalState?.mode===MODE.SHIELD_BOAT;
  }
  function ignoresCurrent(unit){return isAirborne(unit)||isBurrowed(unit)||isMode(unit,MODE.WATER_WALK,MODE.ICE);}
  function contactsWater(unit){return isMode(unit,MODE.WADING,MODE.SWIMMING,MODE.DIVING,MODE.SINKING)||String(unit?.waterInteraction?.state||"")==="AQUATIC";}
  function contactsGround(unit){return !isAirborne(unit)&&!isBurrowed(unit)&&!isMode(unit,MODE.SWIMMING,MODE.DIVING)&&!isMode(unit,MODE.WATER_WALK);}
  function ignoresFall(unit){return isAirborne(unit)||isBurrowed(unit);}
  function ignoresElevation(unit){return isAirborne(unit)||isBurrowed(unit);}
  function movementIgnoresTerrainCost(unit){return isAirborne(unit)||isBurrowed(unit)||traitsOf(unit).has("AQUATIC");}

  function canOccupyTerrain(unit,tile){
    if(!tile)return false;
    const caps=capabilities(unit);
    const mode=effectiveMode(unit,tile,{aquaticStranded:caps.aquaticOnly&&!canSwimAt(unit,tile)});
    if(isDeepVolcanicLava(tile)){
      if(mode!==MODE.FLYING)return mode===MODE.GROUND&&canWadeVolcanicLava(unit.character)&&globalThis.TERRAINS?.[tile.terrain]?.passable!==false;
      return describe(unit,tile).physicalZ>groundZ(tile)+Number(tile.lavaDepth);
    }
    if(mode===MODE.FLYING)return true;
    if(mode===MODE.BURROWED){
      const blocked=new Set(profileOf(unit).burrowBlockedTerrains||["WATER","WALL"]);
      return !blocked.has(tile.terrain);
    }
    if(caps.aquaticOnly)return canSwimAt(unit,tile);
    return globalThis.TERRAINS?.[tile.terrain]?.passable!==false;
  }

  function objectBlocks(unit,tile,object){
    if(!object||object.destroyed||object.blocksMovement!==true)return false;
    const state=describe(unit,tile);
    if(state.mode===MODE.FLYING){
      const height=Number(object.collisionHeight??99);
      return state.physicalZ<=groundZ(tile)+height;
    }
    if(state.mode===MODE.BURROWED){
      if(object.blocksBurrowing===true)return true;
      const type=String(object.type||object.material||"").toUpperCase();
      return type.includes("ROCK")||type.includes("STONE")||type.includes("WALL");
    }
    return true;
  }

  function traversalZ(unit,tile){
    const state=describe(unit,tile);
    // Moving between land and water compares the supporting surface, not
    // the rendering pose of an immersed body below the waterline.
    return state.layer===LAYER.WATER_SURFACE?state.surfaceZ:state.physicalZ;
  }
  function eyeZ(unit,tile){
    const state=describe(unit,tile),height=Math.max(.5,Number(unit?.character?.collision?.height??2));
    return state.physicalZ+height*.5;
  }

  return Object.freeze({
    MODE,LAYER,capabilities,defaultMode,effectiveMode,layerForMode,describe,verticalSpan,syncUnit,initialize,setMode,
    flightAltitudeRange,setFlightAltitude,adjustFlightAltitude,
    isAirborne,isBurrowed,isSubmerged,ignoresWaterInteraction,ignoresCurrent,contactsWater,contactsGround,
    ignoresFall,ignoresElevation,movementIgnoresTerrainCost,canOccupyTerrain,objectBlocks,traversalZ,eyeZ,
    groundZ,waterDepth,waterSurfaceZ,surfaceZ,bodyHeight,wadingLimit,canSwimAt,hasAquaticFooting
  });
})();
globalThis.VerticalMobilityEngine=VerticalMobilityEngine;
