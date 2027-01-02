import {VOLCANO} from "./map-database.js";
import {TerrainMaterial} from "./terrain-database.js";
import {POISON_STATUS} from "./skill-database.js";
export const EnvironmentEngine=(()=>{
  const ELEMENT={NONE:"NONE",GRASS:"GRASS",WATER:"WATER",STONE:"STONE"};
  const FORCE={FIRE:"FIRE",HEAVY_FIRE:"HEAVY_FIRE",EXPLOSION:"EXPLOSION",WIND:"WIND",THUNDER:"THUNDER",IMPACT:"IMPACT",AVALANCHE_TRIGGER:"AVALANCHE_TRIGGER"};
  const EFFECT={BURNING:"BURNING",BOILING:"BOILING",STEAM:"STEAM",SULFUR_GAS:"SULFUR_GAS",SMOKE:"SMOKE",SKILL_SMOKE:"SKILL_SMOKE",FRAGMENTS:"FRAGMENTS",TORNADO:"TORNADO",FIRE_TORNADO:"FIRE_TORNADO",WHIRLPOOL:"WHIRLPOOL",ELECTRIFIED:"ELECTRIFIED",SNOW:"SNOW",ICE:"ICE",CURRENT:"CURRENT",TRAP:"TRAP"};
  const WEATHER={CLEAR:"CLEAR",FOG:"FOG",RAIN:"RAIN",HEAVY_RAIN:"HEAVY_RAIN",THUNDERSTORM:"THUNDERSTORM",TYPHOON:"TYPHOON",SNOW:"SNOW",BLIZZARD:"BLIZZARD",VOLCANIC:"VOLCANIC",SCORCHING_SUN:"SCORCHING_SUN"};
  const PRECIPITATION=Object.freeze({NONE:"NONE",RAIN:"RAIN",HEAVY_RAIN:"HEAVY_RAIN",SNOW:"SNOW"});
  const CLIMATE_CHANNEL=Object.freeze({PRECIPITATION:"PRECIPITATION",FOG:"FOG",THUNDER:"THUNDER",HEAT:"HEAT",TEMPERATURE:"TEMPERATURE",WIND:"WIND"});
  const WEATHER_RULES={THUNDERSTORM:{lightningChance:.35,lightningDamage:60,metalWeight:2,waterWeight:2,treeWeight:2},TYPHOON:{lightningChance:.46,lightningDamage:70,metalWeight:2,waterWeight:2.25,treeWeight:2}};
  const WEATHER_TURNS=Object.freeze({FOG:2,RAIN:3,HEAVY_RAIN:2,THUNDERSTORM:2,TYPHOON:2,SNOW:3,BLIZZARD:2,SCORCHING_SUN:3});
  // One environment turn is the only clock. Card weather can temporarily own
  // the climate, while natural seasons and the day/night clock continue to tick.
  const DAY_NIGHT_INTERVAL=4,NATURAL_WEATHER_INTERVAL=5;
  const NATURAL_TYPHOON_WEIGHT=3;
  const NATURAL_WEATHER_WEIGHTS=Object.freeze([
    [WEATHER.CLEAR,29],[WEATHER.FOG,15],[WEATHER.RAIN,20],
    [WEATHER.HEAVY_RAIN,10],[WEATHER.THUNDERSTORM,8],
    [WEATHER.SNOW,8],[WEATHER.BLIZZARD,4],[WEATHER.SCORCHING_SUN,6]
  ]);
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
  const WIND_DIRECTION=Object.freeze({CALM:"CALM",N:"N",NE:"NE",E:"E",SE:"SE",S:"S",SW:"SW",W:"W",NW:"NW"});
  const WIND_VECTORS=Object.freeze({N:{x:0,y:-1},NE:{x:1,y:-1},E:{x:1,y:0},SE:{x:1,y:1},S:{x:0,y:1},SW:{x:-1,y:1},W:{x:-1,y:0},NW:{x:-1,y:-1},CALM:{x:0,y:0}});
  const WIND_LABEL=Object.freeze({CALM:"無風",N:"北向",NE:"東北向",E:"東向",SE:"東南向",S:"南向",SW:"西南向",W:"西向",NW:"西北向"});
  const WIND_SCALE=Object.freeze({MIN:0,MAX:8,TYPHOON:5.5,TORNADO:7.5});
  const WIND_LEVELS=Object.freeze([Object.freeze({level:0,label:"靜風"}),Object.freeze({level:1,label:"微風"}),Object.freeze({level:2,label:"和風"}),Object.freeze({level:3,label:"強風"}),Object.freeze({level:4,label:"烈風"}),Object.freeze({level:5,label:"暴風"}),Object.freeze({level:6,label:"颱風級"}),Object.freeze({level:7,label:"極端風暴"}),Object.freeze({level:8,label:"龍捲風級"})]);
  const METAL_EQUIPMENT_IDS=new Set(["black_sword","imperial_sword","standard_sword","blessed_sword","imperial_spear","imperial_hammer","imperial_medium_armor","imperial_heavy_shield_armor","water_medium_armor","imperial_heavy_armor","imperial_heavy_plate","imperial_large_shield","nereia_royal_trident","beast_dual_daggers","beast_poison_throwing_knife"]);
  const HAZARD={BURNING_DAMAGE:20,BOILING_DAMAGE:30,FIRE_TORNADO_DAMAGE:45,ELECTRIC_DAMAGE:35};
  // Water conducts thunder, but a strike is not an infinite-area switch. Energy
  // decays on every cardinal step through actual water and shallow water loses
  // additional energy. Rain and mud remain non-conductive unless they contain
  // real Hydrology water.
  const ELECTRIC_CONDUCTION=Object.freeze({BASE_POWER:1,MAX_DISTANCE:4,MIN_POWER:.22,STEP_LOSS:.19,SHALLOW_EXTRA_LOSS:.07});
  const HYDROLOGY=Object.freeze({WATERLINE:HydrologyEngine.WATERLINE,RAIN_FILL_PER_EVENT:HydrologyEngine.RAIN_FILL_PER_EVENT,HEAVY_RAIN_FILL_PER_EVENT:HydrologyEngine.HEAVY_RAIN_FILL_PER_EVENT,STORM_RAIN_FILL_PER_EVENT:HydrologyEngine.STORM_RAIN_FILL_PER_EVENT});
  function key(x,y){return `${x},${y}`;}
  function tileAt(map,x,y){return map?.tiles?.find(t=>t.x===x&&t.y===y)||null;}
  function objectAt(map,x,y){return globalThis.EnvironmentObjectEngine?.activeObjectsAt?.(map,x,y)?.[0]||(map?.objects||[]).find(o=>!o.destroyed&&o.x===x&&o.y===y)||null;}
  const elevation=tile=>HydrologyEngine.elevation(tile);
  const waterDepth=tile=>HydrologyEngine.waterDepth(tile);
  function environmentAt(map,x,y){const object=objectAt(map,x,y);if(object?.environment)return object.environment;const tile=tileAt(map,x,y);return tile?.terrain!=="WATER"&&TerrainMaterial.isRock(tile)?ELEMENT.STONE:TERRAINS[tile?.terrain]?.environment||ELEMENT.NONE;}
  function windDirection(value={}){const strength=Math.max(0,Number(value?.strength||0));if(strength<=.001)return WIND_DIRECTION.CALM;const x=Math.sign(Number(value?.x||0)),y=Math.sign(Number(value?.y||0));return x===0&&y<0?WIND_DIRECTION.N:x>0&&y<0?WIND_DIRECTION.NE:x>0&&y===0?WIND_DIRECTION.E:x>0&&y>0?WIND_DIRECTION.SE:x===0&&y>0?WIND_DIRECTION.S:x<0&&y>0?WIND_DIRECTION.SW:x<0&&y===0?WIND_DIRECTION.W:x<0&&y<0?WIND_DIRECTION.NW:WIND_DIRECTION.CALM;}
  function windVector(direction="CALM"){return{...(WIND_VECTORS[String(direction||"CALM").toUpperCase()]||WIND_VECTORS.CALM)}}
  function windTier(value=0){const strength=Math.max(WIND_SCALE.MIN,Math.min(WIND_SCALE.MAX,Number(typeof value==="object"?value?.strength:value)||0)),level=Math.max(0,Math.min(8,Math.round(strength)));return{...WIND_LEVELS[level],strength};}
  // Presentation consumes the same 0-8 wind scale as the simulation. Individual
  // renderers may bound geometry displacement for mesh safety, but the weather
  // strength itself is never compressed (typhoon 5.8 stays 5.8, tornado 7.5 stays 7.5).
  function windVisualStrength(value=0){return Math.max(WIND_SCALE.MIN,Math.min(WIND_SCALE.MAX,Number(typeof value==="object"?value?.strength:value)||0));}
  function windLabel(value={}){const direction=typeof value==="string"?String(value).toUpperCase():windDirection(value);if(direction===WIND_DIRECTION.CALM)return WIND_LABEL.CALM;const strength=Math.max(0,Number(value?.strength||0)),tier=windTier(strength);return `${WIND_LABEL[direction]||direction}${strength>0?` ${strength.toFixed(2)}（${tier.label}）`:""}`;}
  function normalizeWind(value={}){
    const requestedDirection=String(value?.direction||"").toUpperCase(),vector=WIND_VECTORS[requestedDirection];
    let x=Number(value?.x??value?.windX??vector?.x??0),y=Number(value?.y??value?.windY??vector?.y??0),strength=Math.max(WIND_SCALE.MIN,Math.min(WIND_SCALE.MAX,Number(value?.strength??value?.windStrength??0)));
    if(!Number.isFinite(x))x=0;if(!Number.isFinite(y))y=0;if(!Number.isFinite(strength))strength=0;
    if(requestedDirection===WIND_DIRECTION.CALM||strength<=.001)return{x:0,y:0,strength:0,direction:WIND_DIRECTION.CALM,calm:true};
    x=Math.sign(x);y=Math.sign(y);if(x===0&&y===0)x=1;const normalized={x,y,strength};return{...normalized,direction:windDirection(normalized),calm:false};
  }
  function turns(value,fallback=null){if(value==null)return fallback;return Math.max(0,Number(value||0));}
  function seededFraction(seed,turn,salt=0){
    let h=(Number(seed)>>>0)^Math.imul((Number(turn)>>>0)+1,0x9e3779b9)^Math.imul(salt+1,0x85ebca6b);
    h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
    return((h^(h>>>16))>>>0)/4294967296;
  }
  function naturalWeather(map,turn,profile=false){
    if(map?.volcano)return WEATHER.VOLCANIC;
    let roll=seededFraction(map?.seed,turn,3)*100;
    // Split the original clear interval only; never shift another weather's seeded boundary.
    if(profile&&roll<NATURAL_TYPHOON_WEIGHT)return WEATHER.TYPHOON;
    for(const [weather,weight] of NATURAL_WEATHER_WEIGHTS){roll-=weight;if(roll<0)return weather;}
    return WEATHER.CLEAR;
  }
  // Prevailing wind is independent of the transient weather floor; use distinct deterministic salts.
  function naturalWind(seed,turn,weather){
    const tier=seededFraction(seed,turn,11),r=seededFraction(seed,turn,12),dirs=["N","NE","E","SE","S","SW","W","NW"];
    const direction=dirs[Math.floor(seededFraction(seed,turn,13)*dirs.length)];
    let strength=tier<.05?0:tier<.40?.1+r*1.39:tier<.75?1.5+r*.99:tier<.95?2.5+r*.99:3.5+r*.99;
    if(weather===WEATHER.FOG||weather===WEATHER.SNOW)strength=Math.min(strength,1.74);
    else if(weather===WEATHER.HEAVY_RAIN)strength=Math.max(strength,1.5+r*.5);
    else if(weather===WEATHER.THUNDERSTORM||weather===WEATHER.BLIZZARD||weather===WEATHER.TYPHOON)strength=Math.max(strength,2.1+r*1.4);
    return normalizeWind({direction,strength:Math.round(strength*100)/100});
  }
  const volcanoAtmosphere=()=>({ash:VOLCANO.atmosphere.backgroundAsh,phase:"ACTIVE"});
  function climateFromWeather(weather="CLEAR",duration=null){
    const w=WEATHER[weather]?weather:WEATHER.CLEAR,d=duration==null?WEATHER_TURNS[w]??null:Math.max(0,Number(duration||0));
    const climate={
      precipitation:{type:PRECIPITATION.NONE,intensity:0,turnsRemaining:null},
      fog:{intensity:0,turnsRemaining:null},
      thunder:{intensity:0,turnsRemaining:null},
      heat:{intensity:0,turnsRemaining:null},
      temperature:null,
      wind:null
    };
    if(w===WEATHER.FOG)climate.fog={intensity:1,turnsRemaining:d};
    else if(w===WEATHER.RAIN)climate.precipitation={type:PRECIPITATION.RAIN,intensity:1,turnsRemaining:d};
    else if(w===WEATHER.HEAVY_RAIN)climate.precipitation={type:PRECIPITATION.HEAVY_RAIN,intensity:1.5,turnsRemaining:d};
    else if(w===WEATHER.THUNDERSTORM){climate.precipitation={type:PRECIPITATION.HEAVY_RAIN,intensity:1.5,turnsRemaining:d};climate.thunder={intensity:1,turnsRemaining:d};}
    else if(w===WEATHER.TYPHOON){climate.precipitation={type:PRECIPITATION.HEAVY_RAIN,intensity:1.8,turnsRemaining:d};climate.thunder={intensity:1.25,turnsRemaining:d};}
    else if(w===WEATHER.SNOW)climate.precipitation={type:PRECIPITATION.SNOW,intensity:1,turnsRemaining:d};
    else if(w===WEATHER.BLIZZARD){climate.precipitation={type:PRECIPITATION.SNOW,intensity:1.6,turnsRemaining:d};}
    if(w===WEATHER.VOLCANIC)climate.volcanicAtmosphere=volcanoAtmosphere();
    if(w===WEATHER.SCORCHING_SUN)climate.heat={intensity:1,turnsRemaining:d};
    return climate;
  }
  function normalizeLayer(layer,{type=PRECIPITATION.NONE,intensity=0,turnsRemaining=null}={}){
    if(typeof layer==="string")return{type:layer,intensity:layer===PRECIPITATION.NONE?0:1,turnsRemaining};
    return{type:layer?.type??type,intensity:Math.max(0,Number((layer?.intensity??intensity)||0)),turnsRemaining:turns(layer?.turnsRemaining,turnsRemaining)};
  }
  function ensureClimate(state){
    if(!state)return null;
    const legacy=climateFromWeather(state.weather||WEATHER.CLEAR,state.weatherTurnsRemaining);
    const source=state.climate&&typeof state.climate==="object"?state.climate:{};
    const hasChannels=source.precipitation||source.fog||source.thunder||source.heat||source.temperature!=null||source.wind;
    if(!hasChannels){
      source.precipitation={...legacy.precipitation};source.fog={...legacy.fog};source.thunder={...legacy.thunder};source.heat={...legacy.heat};source.temperature=null;source.wind=legacy.wind?{...legacy.wind}:null;
    }else{
      source.precipitation=normalizeLayer(source.precipitation,{...legacy.precipitation});
      source.fog={intensity:Math.max(0,Number(source.fog?.intensity??0)),turnsRemaining:turns(source.fog?.turnsRemaining,null)};
      source.thunder={intensity:Math.max(0,Number(source.thunder?.intensity??0)),turnsRemaining:turns(source.thunder?.turnsRemaining,null)};
      if(source.temperature!=null&&!Number.isFinite(Number(source.temperature)))source.temperature=null;
    }
    source.heat={intensity:Math.max(0,Number(source.heat?.intensity??0)),turnsRemaining:turns(source.heat?.turnsRemaining,null)};
    source.turn=Math.max(0,Number(source.turn||0));
    state.climate=source;
    const sourceWind=source.wind||state.wind||legacy.wind||{};
    source.wind=normalizeWind(sourceWind);
    // The sky channels supply transient wind forcing without mutating the prevailing wind.
    state.wind=effectiveWind(source);
    syncLegacyWeather(state);
    return source;
  }
  // Prevailing wind has one owner: climate.wind. A weather channel may require
  // stronger wind while active, but never overwrites that ground-truth vector.
  // Once precipitation/thunder expires, its force disappears automatically.
  function effectiveWind(climate){
    const baseline=normalizeWind(climate?.wind||{}),precipitation=climate?.precipitation||{},thunder=Number(climate?.thunder?.intensity||0);
    let floor=0;
    if(precipitation.type===PRECIPITATION.HEAVY_RAIN&&thunder>=1.2)floor=5.8;
    else if(thunder>0)floor=1.85;
    else if(precipitation.type===PRECIPITATION.SNOW&&Number(precipitation.intensity||0)>=1.5)floor=2.1;
    if(baseline.strength>=floor)return baseline;
    return normalizeWind({x:baseline.x||1,y:baseline.y||0,strength:floor});
  }
  function windAt(state){const climate=ensureClimate(state);state.wind=effectiveWind(climate);return state.wind;}
  function setWind(state,value,{natural=false}={}){if(!state)return null;if(!natural&&state.naturalWindSchedule)state.naturalWindSchedule.locked=true;const climate=ensureClimate(state);climate.wind=normalizeWind(value);state.wind=effectiveWind(climate);syncLegacyWeather(state);return state.wind;}
  function localWindAt(state,x,y){const ambient=windAt(state),tornado=effectAt(state,x,y).find(effect=>effect.type===EFFECT.FIRE_TORNADO||effect.type===EFFECT.TORNADO);if(!tornado)return{...ambient,source:"AMBIENT",rotating:false,tier:windTier(ambient)};const strength=Math.max(Number(ambient.strength||0),Number(tornado.windStrength||tornado.baseWindStrength||WIND_SCALE.TORNADO));return{...ambient,strength:Math.min(WIND_SCALE.MAX,strength),source:"TORNADO",rotating:true,tier:windTier(strength)};}
  function precipitationAt(state){return ensureClimate(state)?.precipitation||{type:PRECIPITATION.NONE,intensity:0,turnsRemaining:null};}
  function fogAt(state){return ensureClimate(state)?.fog||{intensity:0,turnsRemaining:null};}
  function thunderAt(state){return ensureClimate(state)?.thunder||{intensity:0,turnsRemaining:null};}
  function isFog(state){return Number(fogAt(state).intensity||0)>0;}
  function hasThunder(state){return Number(thunderAt(state).intensity||0)>0;}
  function isRain(state){const type=precipitationAt(state).type;return type===PRECIPITATION.RAIN||type===PRECIPITATION.HEAVY_RAIN;}
  function isSnow(state){return precipitationAt(state).type===PRECIPITATION.SNOW;}
  function isBlizzard(state){return isSnow(state)&&Number(windAt(state).strength||0)>=1.75;}
  function legacyWeather(state){
    if(!state)return WEATHER.CLEAR;
    const precipitation=precipitationAt(state),wind=windAt(state);
    if(precipitation.type===PRECIPITATION.SNOW&&Number(wind.strength||0)>=1.75)return WEATHER.BLIZZARD;
    if(precipitation.type===PRECIPITATION.HEAVY_RAIN&&hasThunder(state)&&Number(wind.strength||0)>=WIND_SCALE.TYPHOON)return WEATHER.TYPHOON;
    if(hasThunder(state))return WEATHER.THUNDERSTORM;
    if(precipitation.type===PRECIPITATION.HEAVY_RAIN)return WEATHER.HEAVY_RAIN;
    if(precipitation.type===PRECIPITATION.RAIN)return WEATHER.RAIN;
    if(precipitation.type===PRECIPITATION.SNOW)return WEATHER.SNOW;
    if(isFog(state))return WEATHER.FOG;
    if(Number(state.climate?.heat?.intensity||0)>0)return WEATHER.SCORCHING_SUN;
    return state.climate?.volcanicAtmosphere?WEATHER.VOLCANIC:WEATHER.CLEAR;
  }
  function compatibilityRemaining(state){
    const climate=state?.climate;if(!climate)return null;
    const values=[climate.precipitation?.turnsRemaining,climate.fog?.turnsRemaining,climate.thunder?.turnsRemaining,climate.heat?.turnsRemaining].filter(v=>v!=null).map(Number).filter(Number.isFinite);
    return values.length?Math.max(...values):null;
  }
  function syncLegacyWeather(state){
    if(!state)return;
    const w=legacyWeatherRaw(state);state.weather=w;state.weatherTurnsRemaining=compatibilityRemaining(state);
  }
  function legacyWeatherRaw(state){
    const climate=state?.climate||{},precipitation=climate.precipitation||{},wind=effectiveWind(climate);
    if(precipitation.type===PRECIPITATION.SNOW&&Number(wind.strength||0)>=1.75)return WEATHER.BLIZZARD;
    if(precipitation.type===PRECIPITATION.HEAVY_RAIN&&Number(climate.thunder?.intensity||0)>0&&Number(wind.strength||0)>=WIND_SCALE.TYPHOON)return WEATHER.TYPHOON;
    if(Number(climate.thunder?.intensity||0)>0)return WEATHER.THUNDERSTORM;
    if(precipitation.type===PRECIPITATION.HEAVY_RAIN)return WEATHER.HEAVY_RAIN;
    if(precipitation.type===PRECIPITATION.RAIN)return WEATHER.RAIN;
    if(precipitation.type===PRECIPITATION.SNOW)return WEATHER.SNOW;
    if(Number(climate.fog?.intensity||0)>0)return WEATHER.FOG;
    if(Number(climate.heat?.intensity||0)>0)return WEATHER.SCORCHING_SUN;
    return climate.volcanicAtmosphere?WEATHER.VOLCANIC:WEATHER.CLEAR;
  }
  function climateSnapshot(state){
    const climate=ensureClimate(state),precipitation=climate.precipitation||{},fog=climate.fog||{},thunder=climate.thunder||{};
    return{
      precipitation:{type:precipitation.type||PRECIPITATION.NONE,intensity:Number(precipitation.intensity||0),turnsRemaining:precipitation.turnsRemaining??null},
      fog:{intensity:Number(fog.intensity||0),turnsRemaining:fog.turnsRemaining??null},
      thunder:{intensity:Number(thunder.intensity||0),turnsRemaining:thunder.turnsRemaining??null},
      heat:{intensity:Number(climate.heat?.intensity||0),turnsRemaining:climate.heat?.turnsRemaining??null},
      temperature:climate.temperature==null?null:Number(climate.temperature),
      wind:{...windAt(state)},
      ...(climate.volcanicAtmosphere?{volcanicAtmosphere:{...climate.volcanicAtmosphere}}:{}),
      legacyWeather:legacyWeatherRaw(state)
    };
  }
  function setClimateChannel(state,channel,value,{duration=null,intensity=null}={}){
    if(!state)return null;const climate=ensureClimate(state),name=String(channel||"").toUpperCase();
    if(name===CLIMATE_CHANNEL.PRECIPITATION){
      const input=typeof value==="object"?value:{type:value};const type=PRECIPITATION[input?.type]?input.type:PRECIPITATION.NONE;
      climate.precipitation={type,intensity:type===PRECIPITATION.NONE?0:Math.max(0,Number(input?.intensity??intensity??1)),turnsRemaining:type===PRECIPITATION.NONE?null:turns(input?.turnsRemaining,duration)};
      climate.lastPrecipitationPulseTurn=null;
    }else if(name===CLIMATE_CHANNEL.FOG){
      const input=typeof value==="object"?value:{intensity:value===false||value==="NONE"?0:Number(value)||1};const fogIntensity=Math.max(0,Number(input?.intensity??intensity??1));
      climate.fog={intensity:fogIntensity,turnsRemaining:fogIntensity<=0?null:turns(input?.turnsRemaining,duration)};
    }else if(name===CLIMATE_CHANNEL.THUNDER){
      const input=typeof value==="object"?value:{intensity:value===false||value==="NONE"?0:Number(value)||1};const thunderIntensity=Math.max(0,Number(input?.intensity??intensity??1));
      climate.thunder={intensity:thunderIntensity,turnsRemaining:thunderIntensity<=0?null:turns(input?.turnsRemaining,duration)};
    }else if(name===CLIMATE_CHANNEL.HEAT){
      const input=typeof value==="object"&&value?value:{intensity:Number(value)||0};
      const heatIntensity=Math.max(0,Number(input.intensity??intensity??1));
      climate.heat={intensity:heatIntensity,turnsRemaining:heatIntensity>0?turns(input.turnsRemaining,duration):null};
    }else if(name===CLIMATE_CHANNEL.TEMPERATURE){
      climate.temperature=value==null||!Number.isFinite(Number(value))?null:Number(value);
    }else if(name===CLIMATE_CHANNEL.WIND){
      setWind(state,value||{});
    }
    // Wet/obscured skies and heat are mutually exclusive; wind remains independent.
    if((name===CLIMATE_CHANNEL.PRECIPITATION&&climate.precipitation.type!==PRECIPITATION.NONE)||
       (name===CLIMATE_CHANNEL.FOG&&climate.fog.intensity>0)||
       (name===CLIMATE_CHANNEL.THUNDER&&climate.thunder.intensity>0))climate.heat={intensity:0,turnsRemaining:null};
    if(name===CLIMATE_CHANNEL.HEAT&&climate.heat.intensity>0){
      climate.precipitation={type:PRECIPITATION.NONE,intensity:0,turnsRemaining:null};
      climate.fog={intensity:0,turnsRemaining:null};climate.thunder={intensity:0,turnsRemaining:null};
      climate.temperature=null;
    }
    syncLegacyWeather(state);return climateSnapshot(state);
  }
  function applyClimatePreset(state,weather,{duration=null}={}){
    if(!state)return[];const climate=ensureClimate(state),resolved=WEATHER[weather]?weather:WEATHER.CLEAR,d=duration==null?WEATHER_TURNS[resolved]??null:Math.max(0,Number(duration||0)),touched=[];
    delete climate.waveFronts;
    climate.lastPrecipitationPulseTurn=null;
    // Changing a weather preset replaces the previous sky, rather than leaving
    // an expired rain/fog/thunder channel running behind the new preset.
    climate.precipitation={type:PRECIPITATION.NONE,intensity:0,turnsRemaining:null};
    climate.fog={intensity:0,turnsRemaining:null};
    climate.thunder={intensity:0,turnsRemaining:null};
    climate.heat={intensity:0,turnsRemaining:null};
    if(resolved===WEATHER.VOLCANIC){climate.volcanicAtmosphere??=volcanoAtmosphere();}
    else if(resolved===WEATHER.SCORCHING_SUN){setClimateChannel(state,CLIMATE_CHANNEL.HEAT,{intensity:1,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.HEAT);}
    else if(resolved===WEATHER.CLEAR){
      climate.precipitation={type:PRECIPITATION.NONE,intensity:0,turnsRemaining:null};climate.fog={intensity:0,turnsRemaining:null};climate.thunder={intensity:0,turnsRemaining:null};touched.push(CLIMATE_CHANNEL.PRECIPITATION,CLIMATE_CHANNEL.FOG,CLIMATE_CHANNEL.THUNDER);
    }else if(resolved===WEATHER.FOG){setClimateChannel(state,CLIMATE_CHANNEL.FOG,{intensity:1,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.FOG);}
    else if(resolved===WEATHER.RAIN){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.RAIN,intensity:1,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION);}
    else if(resolved===WEATHER.HEAVY_RAIN){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.HEAVY_RAIN,intensity:1.5,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION);}
    else if(resolved===WEATHER.THUNDERSTORM){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.HEAVY_RAIN,intensity:1.5,turnsRemaining:d});setClimateChannel(state,CLIMATE_CHANNEL.THUNDER,{intensity:1,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION,CLIMATE_CHANNEL.THUNDER);}
    else if(resolved===WEATHER.TYPHOON){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.HEAVY_RAIN,intensity:1.8,turnsRemaining:d});setClimateChannel(state,CLIMATE_CHANNEL.THUNDER,{intensity:1.25,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION,CLIMATE_CHANNEL.THUNDER);}
    else if(resolved===WEATHER.SNOW){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.SNOW,intensity:1,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION);}
    else if(resolved===WEATHER.BLIZZARD){setClimateChannel(state,CLIMATE_CHANNEL.PRECIPITATION,{type:PRECIPITATION.SNOW,intensity:1.6,turnsRemaining:d});touched.push(CLIMATE_CHANNEL.PRECIPITATION);}
    syncLegacyWeather(state);return touched;
  }
  const MOONLIGHT=Object.freeze({FULL:"FULL",PARTIAL:"PARTIAL",NONE:"NONE"});
  // World moon phases belong to the canonical environment clock, never to a hero.
  // Legacy FULL/PARTIAL/NONE remains a derived compatibility channel for FOV.
  const MOON_PHASES=Object.freeze([
    Object.freeze({id:"NEW",name:"新月",illumination:0}),
    Object.freeze({id:"WAXING_CRESCENT",name:"眉月",illumination:.15}),
    Object.freeze({id:"FIRST_QUARTER",name:"上弦月",illumination:.5}),
    Object.freeze({id:"WAXING_GIBBOUS",name:"盈凸月",illumination:.8}),
    Object.freeze({id:"FULL",name:"滿月",illumination:1}),
    Object.freeze({id:"WANING_GIBBOUS",name:"虧凸月",illumination:.8}),
    Object.freeze({id:"LAST_QUARTER",name:"下弦月",illumination:.5}),
    Object.freeze({id:"WANING_CRESCENT",name:"殘月",illumination:.15})
  ]);
  const MOON_PHASE_INTERVAL=DAY_NIGHT_INTERVAL*2; // one complete day/night pair
  const moonIndex=value=>{
    const key=String(value||"").toUpperCase();
    const normalized=key==="NONE"?"NEW":key==="PARTIAL"?"FIRST_QUARTER":key;
    const i=MOON_PHASES.findIndex(phase=>phase.id===normalized);
    return i<0?2:i;
  };
  const moonlightForPhase=value=>{
    const strength=MOON_PHASES[moonIndex(value)].illumination;
    return strength>=.9?MOONLIGHT.FULL:strength<=.01?MOONLIGHT.NONE:MOONLIGHT.PARTIAL;
  };
  function normalizeMoonlight(value){const key=String(value||"PARTIAL").toUpperCase();return MOONLIGHT[key]||MOONLIGHT.PARTIAL;}
  function setMoonPhase(state,value){
    if(!state)return false;
    const key=String(value||"").toUpperCase();
    if(!MOON_PHASES.some(p=>p.id===key)&&!MOONLIGHT[key])return false;
    state.moonPhase=MOON_PHASES[moonIndex(key)].id;
    state.moonlight=moonlightForPhase(state.moonPhase);
    return true;
  }
  // A single shared world ritual per natural night. The skill dispatcher
  // must authorize the caster and cost before committing this operation.
  function moonPrayerPreview(state){
    if(!state||state.timeOfDay!=="NIGHT")return {ok:false,reason:"DAYLIGHT"};
    const index=moonIndex(state.moonPhase),full=moonIndex("FULL");
    if(index===full)return {ok:false,reason:"FULL_MOON"};
    const night=Math.floor(Math.max(0,Number(state.climate?.turn)||0)/DAY_NIGHT_INTERVAL);
    if(state.moonPrayerNight===night)return {ok:false,reason:"NIGHT_RITUAL_USED"};
    return {ok:true,night,from:MOON_PHASES[index].id,moonPhase:MOON_PHASES[index+Math.sign(full-index)].id};
  }
  function prayMoon(state){
    const plan=moonPrayerPreview(state);
    if(!plan.ok)return plan;
    setMoonPhase(state,plan.moonPhase);
    state.moonPrayerNight=plan.night;
    return {...plan,type:"MOON_PHASE_CHANGED",source:"MOON_PRAYER",moonlight:state.moonlight,environmentTurn:Number(state.climate?.turn)||0};
  }
  function moonExposure(state){
    if(!state||state.timeOfDay!=="NIGHT")return 0;
    const light=MOON_PHASES[moonIndex(state.moonPhase)].illumination;
    if(!light)return 0;
    const weather=legacyWeatherRaw(state);
    const cloudTransmission={VOLCANIC:.40,CLEAR:1,SCORCHING_SUN:1,SNOW:.65,RAIN:.55,FOG:.25,HEAVY_RAIN:.18,THUNDERSTORM:.08,TYPHOON:.06,BLIZZARD:.06};
    return Math.max(0,Math.min(1,light*(cloudTransmission[weather]??1)));
  }
  function moonPhaseState(state){
    const phase=MOON_PHASES[moonIndex(state?.moonPhase)];
    return {...phase,phaseIndex:moonIndex(phase.id),moonlight:moonlightForPhase(phase.id),
      exposure:moonExposure(state),cycleInterval:MOON_PHASE_INTERVAL};
  }
  function create({timeOfDay="DAY",moonlight="PARTIAL",moonPhase=null,weather="CLEAR",weatherTurns=null,climate=null,wind=null,windX=null,windY=null,windStrength=null,temperature=null,naturalWindSchedule=null}={}){
    const legacy=climateFromWeather(weather,weatherTurns),baseClimate=climate&&typeof climate==="object"?JSON.parse(JSON.stringify(climate)):legacy;
    const resolvedWind=normalizeWind(wind||baseClimate.wind||{x:windX,y:windY,strength:windStrength});
    const state={timeOfDay,moonPhase:MOON_PHASES[moonIndex(moonPhase||moonlight)].id,moonlight:moonlightForPhase(moonPhase||moonlight),weather:WEATHER.CLEAR,weatherTurnsRemaining:null,wind:resolvedWind,effects:new Map(),destroyedObjects:new Set(),tornadoSerial:0,climate:{turn:0,...baseClimate,wind:resolvedWind},naturalWeather:WEATHER.CLEAR,cardClimateOverride:null};
    if(naturalWindSchedule)state.naturalWindSchedule={...naturalWindSchedule};
    if(temperature!=null&&Number.isFinite(Number(temperature)))state.climate.temperature=Number(temperature);
    ensureClimate(state);state.naturalWeather=legacyWeatherRaw(state);return state;
  }
  function setTimeOfDay(state,timeOfDay){state.timeOfDay=timeOfDay==="NIGHT"?"NIGHT":"DAY";}
  function setMoonlight(state,moonlight){return setMoonPhase(state,moonlight);}
  function advanceNaturalCycles(map,state,turn,events){
    if(turn>0&&turn%MOON_PHASE_INTERVAL===0){
      const before=state.moonPhase;
      state.moonPhase=MOON_PHASES[(moonIndex(before)+1)%MOON_PHASES.length].id;
      state.moonlight=moonlightForPhase(state.moonPhase);
      events.push({type:"MOON_PHASE_CHANGED",from:before,moonPhase:state.moonPhase,
        moonlight:state.moonlight,environmentTurn:turn});
    }
    if(turn>0&&turn%DAY_NIGHT_INTERVAL===0){
      setTimeOfDay(state,state.timeOfDay==="DAY"?"NIGHT":"DAY");
      events.push({type:"DAY_NIGHT_CHANGED",timeOfDay:state.timeOfDay,environmentTurn:turn});
    }
    if(turn>0&&turn%NATURAL_WEATHER_INTERVAL===0){
      state.naturalWeather=naturalWeather(map,turn,!!state.naturalWindSchedule);
      if(state.naturalWindSchedule)state.naturalWindSchedule.scheduledTurn=turn;
      events.push({type:"NATURAL_WEATHER_SCHEDULED",weather:state.naturalWeather,environmentTurn:turn});
    }
    // The natural schedule continues behind a card; only the card's climate is
    // authoritative until its own duration completes. No parallel climate state.
    if(state.cardClimateOverride?.remaining>0)return;
    if(state.cardClimateOverride){
      state.cardClimateOverride=null;
      const resumed=state.naturalWeather||WEATHER.CLEAR;
      applyClimatePreset(state,resumed,{duration:null});
      applyScheduledWind(map,state);
      events.push({type:"NATURAL_WEATHER_RESUMED",weather:resumed,environmentTurn:turn});
    }else if(turn>0&&turn%NATURAL_WEATHER_INTERVAL===0){
      applyClimatePreset(state,state.naturalWeather,{duration:null});
      applyScheduledWind(map,state);
      events.push({type:"NATURAL_WEATHER_CHANGED",weather:state.naturalWeather,environmentTurn:turn});
    }
  }
  function applyScheduledWind(map,state){
    const schedule=state.naturalWindSchedule;
    if(!schedule||schedule.locked||map?.volcano||schedule.scheduledTurn===schedule.appliedTurn)return;
    setWind(state,naturalWind(schedule.seed,schedule.scheduledTurn,state.naturalWeather),{natural:true});
    schedule.appliedTurn=schedule.scheduledTurn;
  }
  const fillCapacity=tile=>HydrologyEngine.fillCapacity(tile);
  const addWater=(tile,amount,events=[])=>HydrologyEngine.addWater(tile,amount,events);
  const removeWater=(tile,amount,events=[])=>HydrologyEngine.removeWater(tile,amount,events);
  const deformTerrain=(map,x,y,options={})=>HydrologyEngine.deformTerrain(map,x,y,options);

  function largeFireKeys(state){
    const burning=new Set();
    for(const [k,list] of state?.effects||[])if(list.some(e=>e.type===EFFECT.BURNING||e.type===EFFECT.FIRE_TORNADO))burning.add(k);
    const clustered=new Set();
    for(const k of burning){const [x,y]=k.split(",").map(Number);
      if(DIRS.some(([dx,dy])=>burning.has(key(x+dx,y+dy))))clustered.add(k);
    }
    return clustered;
  }
  // A burning effect owns its thermal reserve, measured in the SAME tile-depth
  // units as Hydrology's rainfall. Existing duration is the authored fire-size
  // budget: each remaining fire turn is one ordinary rain event. Heavy fire uses
  // the same 1.7 ratio already used for burning objects. No separate heat store.
  function fireHeatReserve(fire){
    const existing=Number(fire?.thermalWaterReserve);
    if(Number.isFinite(existing))return Math.max(0,existing);
    // Both map fire and unit BURN use the same authored remaining-turn budget.
    const turns=Math.max(1,Number(fire?.remaining??fire?.duration??1));
    return HydrologyEngine.RAIN_FILL_PER_EVENT*turns*
      (fire.type===EFFECT.FIRE_TORNADO||fire.fireIntensity==="HEAVY"?1.7:1);
  }
  function exchangeWaterFire(map,state,tile,volume,events,{source="WATER",precipitation=false,clusterKeys=null,fireOverride=null}={}){
    const incoming=Math.max(0,Number(volume||0));
    if(!tile||incoming<=0)return incoming;
    const active=effectAt(state,tile.x,tile.y),fire=fireOverride||active.find(e=>e.type===EFFECT.BURNING)||active.find(e=>e.type===EFFECT.FIRE_TORNADO);
    if(!fire)return incoming;
    const reserve=fireHeatReserve(fire),vaporized=Math.min(incoming,reserve);
    if(vaporized<=0)return incoming;
    const remainingHeat=Math.max(0,reserve-vaporized);
    fire.thermalWaterReserve=remainingHeat;
    const strongFire=fire.type===EFFECT.FIRE_TORNADO||fire.fireIntensity==="HEAVY"||
      (clusterKeys?clusterKeys.has(key(tile.x,tile.y)):
        DIRS.some(([dx,dy])=>isBurning(state,tile.x+dx,tile.y+dy)));
    const heavyContact=precipitation?precipitationAt(state).type===PRECIPITATION.HEAVY_RAIN
      :incoming>=HydrologyEngine.HEAVY_RAIN_FILL_PER_EVENT;
    events.push({type:"FIRE_WATER_EXCHANGE",x:tile.x,y:tile.y,source,contactWater:incoming,
      evaporatedWater:vaporized,remainingWater:incoming-vaporized,thermalBefore:reserve,thermalAfter:remainingHeat,precipitation});
    addSteam(state,tile.x,tile.y,events,{duration:2,reason:"FIRE_WATER_EXCHANGE"});
    // Sudden large-volume contact with a HEAVY fire causes an actual one-shot
    // event. The damage scale is the existing boiling hazard and vapor volume;
    // exposed cells define its contact area (no visual light-radius coupling).
    if(strongFire&&heavyContact){
      const damage=Math.round(HAZARD.BOILING_DAMAGE*vaporized/HydrologyEngine.HEAVY_RAIN_FILL_PER_EVENT);
      if(damage>0)events.push({type:"STEAM_BLAST",x:tile.x,y:tile.y,source,
        cells:[{x:tile.x,y:tile.y}],contactProfile:"AIR_COLUMN",evaporatedWater:vaporized,damage});
    }
    if(remainingHeat<=HydrologyEngine.EPSILON){
      removeEffect(state,tile.x,tile.y,fire.type);
      if(fire.type===EFFECT.FIRE_TORNADO&&!fireOverride){
        const {type,element,thermalWaterReserve,...rest}=fire;
        addEffect(state,tile.x,tile.y,{...rest,type:EFFECT.TORNADO,element:"AIR"});
      }
      events.push({type:"FIRE_EXTINGUISHED",x:tile.x,y:tile.y,source,from:fire.type});
    }else if(fire.fireIntensity==="HEAVY"&&remainingHeat<=HydrologyEngine.RAIN_FILL_PER_EVENT*Math.max(1,Number(fire.duration||1))){
      fire.fireIntensity="NORMAL";
      fire.damage=HAZARD.BURNING_DAMAGE;
      events.push({type:"FIRE_WEAKENED",x:tile.x,y:tile.y,source,thermalRemaining:remainingHeat});
    }
    return incoming-vaporized;
  }
  // Single point for both standing water (including a flood after real flow)
  // and water delivered by a targeted magic hit. Hydrology alone owns water.
  function resolveStandingWaterFire(map,state,events=[],{source="WATER_CONTACT"}={}){
    if(!map||!state?.effects)return events;
    let used=0;
    const clusterKeys=largeFireKeys(state);
    const byKey=new Map((map.tiles||[]).map(tile=>[key(tile.x,tile.y),tile]));
    for(const [k,active] of [...state.effects.entries()]){
      if(!active.some(e=>e.type===EFFECT.BURNING||e.type===EFFECT.FIRE_TORNADO))continue;
      const tile=byKey.get(k),volume=HydrologyEngine.liquidDepth(tile);
      if(volume<=0)continue;
      const remaining=exchangeWaterFire(map,state,tile,volume,events,{source,clusterKeys});
      const consumed=volume-remaining;
      if(consumed>0){HydrologyEngine.removeWater(tile,consumed,events);used+=consumed;}
    }
    if(used>0)HydrologyEngine.redistribute(map,{source:"FIRE_WATER_EVAPORATION",events});
    return events;
  }
  function waterImpact(map,state,x,y,{volume=HydrologyEngine.RAIN_FILL_PER_EVENT,source="WATER_MAGIC",intercept=null}={}){
    const tile=tileAt(map,x,y),events=[];
    if(!tile)return events;
    // One actual water delivery, ordered through its contacted recipient and
    // then the existing ground-fire / Hydrology authorities. An optional
    // recipient cannot duplicate water volume at the ground.
    const delivered=Math.max(0,Number(volume||0));
    const contacting=typeof intercept==="function"?Math.max(0,Math.min(delivered,Number(intercept(delivered,events))||0)):delivered;
    const leftover=exchangeWaterFire(map,state,tile,contacting,events,{source});
    if(leftover>0){HydrologyEngine.addWater(tile,leftover,events);HydrologyEngine.redistribute(map,{source,events});}
    return events;
  }
  function meltSnowByFire(map,state,events=[]){
    let waterChanged=false;
    const clusterKeys=largeFireKeys(state);
    const byKey=new Map((map?.tiles||[]).map(tile=>[key(tile.x,tile.y),tile]));
    for(const [k,list] of [...(state?.effects||new Map()).entries()]){
      const fire=list.find(e=>e.type===EFFECT.BURNING||e.type===EFFECT.FIRE_TORNADO);
      if(!fire)continue;
      const tile=byKey.get(k);if(!tile||Number(tile.snowDepth||0)<=0)continue;
      const {x,y}=tile;
      // Reuse ClimateEngine.applyHeat's authored melt-per-contact amounts.
      const melted=Math.min(Number(tile.snowDepth),fire.type===EFFECT.FIRE_TORNADO||fire.fireIntensity==="HEAVY"?2:1);
      const thaw=ClimateEngine.meltSnow(tile,melted);
      const liquid=exchangeWaterFire(map,state,tile,thaw.water,events,{source:"FIRE_SNOWMELT",clusterKeys});
      if(liquid>0)waterChanged=HydrologyEngine.addWater(tile,liquid,events)>HydrologyEngine.EPSILON||waterChanged;
      events.push({type:"SNOW_MELT",x,y,amount:melted,waterEquivalent:thaw.water,source:"FIRE_CONTACT"});
      globalThis.ClimateEngine?.syncTileVisuals?.(state,tile);
    }
    if(waterChanged)HydrologyEngine.redistribute(map,{source:"FIRE_SNOWMELT",events});
    return events;
  }
  function rainAmount(state){const precipitation=precipitationAt(state);if(hasThunder(state)&&precipitation.type===PRECIPITATION.HEAVY_RAIN)return Number(HydrologyEngine.STORM_RAIN_FILL_PER_EVENT??0.16);if(precipitation.type===PRECIPITATION.HEAVY_RAIN)return Number(HydrologyEngine.HEAVY_RAIN_FILL_PER_EVENT??0.12);return Number(HydrologyEngine.RAIN_FILL_PER_EVENT??0.06);}
  function applyRainToTerrain(map,state){
    const precipitation=precipitationAt(state),heavy=precipitation.type===PRECIPITATION.HEAVY_RAIN;
    const clusterKeys=largeFireKeys(state);
    return HydrologyEngine.applyRain(map,{heavy,amount:rainAmount(state),source:legacyWeatherRaw(state),
      intercept:(tile,volume,events)=>exchangeWaterFire(map,state,tile,volume,events,{source:legacyWeatherRaw(state),precipitation:true,clusterKeys})});
  }
  function weatherPulse(map,state,events=[]){
    if(isRain(state))events.push(...applyRainToTerrain(map,state));
    else if(!isSnow(state))events.push(...HydrologyEngine.drySoil(map,{amount:HydrologyEngine.DRYING_PER_CLEAR_TURN*Number(globalThis.ClimateEngine?.config?.(state)?.extraDrying||1),source:legacyWeatherRaw(state)}));
    if(globalThis.ClimateEngine)events.push(...ClimateEngine.advance(map,state));
    // A sky weather label does not inject water. Only the completed rain pulse
    // enables ambient wet exposure for this climate turn.
    if(isRain(state)&&state.climate)state.climate.lastPrecipitationPulseTurn=state.climate.turn;
    meltSnowByFire(map,state,events);
    resolveStandingWaterFire(map,state,events,{source:"HYDROLOGY_CONTACT"});
    advanceFireDryness(map,state,events);
    if(globalThis.EnvironmentObjectEngine?.resolveWind){const ambientWind=windAt(state),source=legacyWeatherRaw(state)===WEATHER.TYPHOON?"TYPHOON_WIND":"AMBIENT_WIND";EnvironmentObjectEngine.resolveWind(map,state,ambientWind,{events,source});}
    if(globalThis.EnvironmentResolver)events.push(...EnvironmentResolver.resolve(map,state,{source:"ENVIRONMENT_TICK"}));
    return events;
  }
  function climateChannels(){return[CLIMATE_CHANNEL.PRECIPITATION,CLIMATE_CHANNEL.FOG,CLIMATE_CHANNEL.THUNDER,CLIMATE_CHANNEL.HEAT];}
  function layerFor(state,channel){const climate=ensureClimate(state);if(channel===CLIMATE_CHANNEL.PRECIPITATION)return climate.precipitation;if(channel===CLIMATE_CHANNEL.FOG)return climate.fog;if(channel===CLIMATE_CHANNEL.THUNDER)return climate.thunder;if(channel===CLIMATE_CHANNEL.HEAT)return climate.heat;return null;}
  function expireClimate(state,events=[]){
    for(const channel of climateChannels()){
      const layer=layerFor(state,channel);if(!layer||layer.turnsRemaining!==0)continue;
      if(channel===CLIMATE_CHANNEL.PRECIPITATION){const ended=layer.type;layer.type=PRECIPITATION.NONE;layer.intensity=0;layer.turnsRemaining=null;events.push({type:"CLIMATE_ENDED",channel,climate:ended});}
      else{const endedIntensity=Number(layer.intensity||0);layer.intensity=0;layer.turnsRemaining=null;if(endedIntensity>0)events.push({type:"CLIMATE_ENDED",channel});}
    }
    syncLegacyWeather(state);return events;
  }
  function decrementClimate(state,only=null){
    const allowed=only?new Set(only):null;
    for(const channel of climateChannels()){
      if(allowed&&!allowed.has(channel))continue;const layer=layerFor(state,channel);if(layer?.turnsRemaining!=null&&layer.turnsRemaining>0)layer.turnsRemaining=Math.max(0,Number(layer.turnsRemaining)-1);
    }
    syncLegacyWeather(state);
  }
  function recordDestroyedObjects(state,events){if(!state?.destroyedObjects)return;for(const event of events||[])if(event?.type==="ENV_OBJECT_DESTROYED"&&event.objectId)state.destroyedObjects.add(event.objectId);}
  function addSmoke(state,x,y,{intensity=.8,duration=3,source="FIRE"}={}){
    if(!state?.effects)return null;const current=effectAt(state,x,y).find(effect=>effect.type===EFFECT.SMOKE),nextIntensity=Math.max(0,Math.min(2.5,Number(current?.intensity||0)+Math.max(0,Number(intensity||0))));
    if(nextIntensity<.12)return current||null;
    return addEffect(state,x,y,{type:EFFECT.SMOKE,duration:Math.max(Number(current?.duration||0),Number(duration||3)),intensity:nextIntensity,visionBlock:nextIntensity>=.45,source});
  }
  function gasWindOffset(state){
    const wind=windAt(state),steps=wind.strength<.25?0:wind.strength>=1.75?2:1;
    return {wind,x:Math.sign(Number(wind.x||0))*steps,y:Math.sign(Number(wind.y||0))*steps};
  }
  function gasDriftCell(map,x,y,offset,canEnter=null){
    const count=Math.max(Math.abs(offset.x),Math.abs(offset.y));
    const dx=Math.sign(offset.x),dy=Math.sign(offset.y);
    for(let i=1;i<=count;i++){
      const tile=tileAt(map,x+dx,y+dy);if(!tile)return null;
      if(tile.terrain==="WALL"||(canEnter&&!canEnter(tile,tileAt(map,x,y))))break;
      x+=dx;y+=dy;
    }
    return {x,y};
  }
  function syncSkillSmoke(state,cells){
    if(!state?.effects)return;
    const wanted=new Set(cells||[]);
    for(const [k,list] of state.effects){
      if(!wanted.has(k)&&list.some(e=>e.type===EFFECT.SKILL_SMOKE))
        removeEffect(state,...k.split(",").map(Number),EFFECT.SKILL_SMOKE);
    }
    for(const k of wanted){
      const [x,y]=k.split(",").map(Number);
      addEffect(state,x,y,{type:EFFECT.SKILL_SMOKE,source:"SKILL_SMOKE",intensity:.8,visionBlock:true});
    }
  }
  function sulfurPassable(tile){return !!tile&&tile.terrain!=="WALL"&&!tile.coveredPassage;}
  function sulphurRunout(map,state,volcano){
    const rules=VOLCANO.exteriorLava.sulfur,occupied=new Set();
    const stamp=(tile,intensity)=>{
      if(!sulfurPassable(tile))return;
      const {x,y}=tile,previous=effectAt(state,x,y).find(e=>e.type===EFFECT.SULFUR_GAS);
      addEffect(state,x,y,{type:EFFECT.SULFUR_GAS,duration:rules.duration,
        intensity:Math.max(intensity,Number(previous?.intensity||0)),visionBlock:true});
      occupied.add(key(x,y));
    };
    for(const outlet of volcano.outlets||[]){
      const start=tileAt(map,outlet.x,outlet.y);
      // Read the canonical downhill terrain route, without releasing rock,
      // eroding the ground or reserving an exclusive flow channel.
      const route=globalThis.MassFlowEngine?.trace?.(map,start,"ROCK",0,
        {maxSteps:rules.runoutSteps,canEnter:sulfurPassable})?.path||[];
      for(const point of route){
        const tile=tileAt(map,point.x,point.y);stamp(tile,rules.density);
        for(const [dx,dy] of DIRS){
          const bank=tileAt(map,point.x+dx,point.y+dy);
          if(sulfurPassable(bank)&&elevation(bank)<=elevation(tile))stamp(bank,rules.edgeDensity);
        }
      }
    }
    return occupied.size;
  }
  function applySulfurEndTurn({map,state,units=[],team=null,unitId=null,effect=globalThis.EffectEngine,onExposure=null}={}){
    if(!map?.volcano?.outlets?.length||!state?.effects||typeof effect?.apply!=="function"||
      ![...state.effects.values()].some(list=>list.some(e=>e.type===EFFECT.SULFUR_GAS)))return [];
    const applied=[];
    for(const unit of units){
      if(!unit?.alive||(team!=null&&unit.team!==team)||(unitId!=null&&unit.id!==unitId))continue;
      if((effect.state?.(unit)||unit.effects||[]).some(e=>e.id===POISON_STATUS.id))continue;
      const contacts=(globalThis.TacticalEngine?.occupiedCells?.(unit)||[unit]).some(({x,y})=>{
        if(!effectAt(state,x,y).some(e=>e.type===EFFECT.SULFUR_GAS))return false;
        const tile=tileAt(map,x,y),mode=globalThis.VerticalMobilityEngine?.describe?.(unit,tile);
        if(!sulfurPassable(tile))return false;
        return !mode||(!["FLYING","BURROWED","DIVING"].includes(mode.mode)||
          (mode.mode==="FLYING"&&mode.altitude<=VOLCANO.exteriorLava.sulfur.cloudHeight));
      });
      if(!contacts)continue;
      const outcome=effect.apply({source:null,target:unit,effect:{...POISON_STATUS}});
      if(outcome?.applied){applied.push(unit);onExposure?.(unit);}
    }
    return applied;
  }
  function advanceSmoke(map,state,events=[]){
    if(!map||!state?.effects)return events;const offset=gasWindOffset(state),{wind}=offset,existing=[],steam=[],sulfur=[],fires=[];
    for(const[k,list]of state.effects.entries()){
      const[x,y]=k.split(",").map(Number);
      for(const effect of list){if(effect.type===EFFECT.SMOKE)existing.push({x,y,effect:{...effect}});else if(effect.type===EFFECT.STEAM)steam.push({x,y,effect:{...effect}});else if(effect.type===EFFECT.SULFUR_GAS)sulfur.push({x,y,effect:{...effect}});}
      const fire=list.find(effect=>effect.type===EFFECT.FIRE_TORNADO)||list.find(effect=>effect.type===EFFECT.BURNING);if(fire)fires.push({x,y,fire});
    }
    for(const {x,y} of existing)removeEffect(state,x,y,EFFECT.SMOKE);
    const precipitation=precipitationAt(state),rainFactor=isSnow(state) ? .68 : precipitation.type===PRECIPITATION.HEAVY_RAIN ? .35 : precipitation.type===PRECIPITATION.RAIN ? .55 : 1;
    const dx=Math.sign(offset.x),dy=Math.sign(offset.y);
    let drifted=0,emitted=0;
    for(const entry of existing){
      const intensity=Number(entry.effect.intensity||.6)*.58*rainFactor;if(intensity<.14)continue;
      const destination=gasDriftCell(map,entry.x,entry.y,offset);if(!destination)continue;const{x,y}=destination;
      addSmoke(state,x,y,{intensity,duration:2,source:entry.effect.source==="VOLCANIC_ASH"?"VOLCANIC_ASH":"DRIFT"});drifted++;
    }
    if(dx||dy){
      for(const [gas,entries,canEnter] of [[EFFECT.STEAM,steam,null],
        [EFFECT.SULFUR_GAS,sulfur,(next,from)=>sulfurPassable(next)&&
          elevation(next)-elevation(from)<=VOLCANO.exteriorLava.sulfur.maxWindClimb]]){
        if(!entries.length)continue;
        let moved=0;
        for(const {x,y} of entries)removeEffect(state,x,y,gas);
        for(const entry of entries){
          const destination=gasDriftCell(map,entry.x,entry.y,offset,canEnter);if(!destination)continue;
          const {x,y}=destination,previous=effectAt(state,x,y).find(e=>e.type===gas);
          addEffect(state,x,y,{...entry.effect,x,y,duration:Math.max(entry.effect.duration,previous?.duration||0),
            ...(gas===EFFECT.SULFUR_GAS?{intensity:Math.max(entry.effect.intensity,previous?.intensity||0)}:{})});
          if(x!==entry.x||y!==entry.y)moved++;
        }
        if(moved)events.push({type:`${gas}_ADVECTED`,moved,wind:{...wind}});
      }
    }
    for(const {x,y,fire} of fires){
      const heavy=fire.type===EFFECT.FIRE_TORNADO||fire.fireIntensity==="HEAVY",base=(heavy?1.35:.9)*rainFactor;if(base<.12)continue;
      addSmoke(state,x,y,{intensity:base,duration:3,source:fire.type});emitted++;
      if(dx===0&&dy===0)continue;
      const plume=Math.max(1,Math.min(5,Math.round(1+Number(wind.strength||0)*1.7)));
      for(let step=1;step<=plume;step++){const tx=x+dx*step,ty=y+dy*step,next=tileAt(map,tx,ty);if(!next||next.terrain==="WALL")break;const intensity=base*Math.pow(.72,step);if(intensity<.16)break;addSmoke(state,tx,ty,{intensity,duration:3,source:"FIRE_PLUME"});}
    }
    if(emitted||drifted)events.push({type:"SMOKE_UPDATED",emitted,drifted,wind:{...wind}});
    return events;
  }
  function flammableAt(map,x,y){const tile=tileAt(map,x,y);if(!tile||HydrologyEngine.isWater(tile))return false;if(globalThis.EnvironmentObjectEngine?.flammableAt?.(map,x,y))return true;const object=objectAt(map,x,y);if(object&&(object.flammable===true||object.environment===ELEMENT.GRASS))return true;return TERRAINS[tile.terrain]?.environment===ELEMENT.GRASS;}
  // Environmental fuel state, shared by all weather. A reproducible roll depends
  // on map seed, tile and climate pulse, never on render order or Math.random().
  function fireRoll(map,state,tile){
    let h=2166136261;
    for(const c of `${map.seed??map.id??"MAP"}:${state.climate.turn}:${tile.x},${tile.y}:FIRE`){h=Math.imul(h^c.charCodeAt(0),16777619);}
    h=Math.imul(h^(h>>>16),0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  function advanceFireDryness(map,state,events=[]){
    const raining=isRain(state),snowing=isSnow(state),wind=windAt(state);
    // All spontaneous ignition and drying use ClimateEngine's shared solar
    // exposure. Fire spread from existing flames remains independent of sun.
    const sunlight=globalThis.ClimateEngine?.solarExposure?.(state)??0;
    for(const tile of map?.tiles||[]){
      const before=Math.max(0,Math.min(1,Number(tile.fireDryness||0)));
      const wet=waterDepth(tile)>0||Number(tile.snowDepth||0)>0||Number(tile.iceThickness||0)>0;
      const moisture=HydrologyEngine.soilMoisture(tile)/Math.max(.01,HydrologyEngine.soilCapacity(tile));
      const temperature=globalThis.ClimateEngine?.temperatureAt?.(state,tile)??7;
      // Ambient warmth continues drying exposed fuel after sunset, but the
      // extra radiant component vanishes with the sun. Existing dry fuel is
      // preserved; nightfall neither re-wets it nor extinguishes fire.
      const excessHeat=Math.max(0,temperature-10);
      const drying=.03+excessHeat*.006+sunlight*(.03+excessHeat*.008);
      tile.fireDryness=wet?0:raining||snowing?Math.max(0,before-.65):
        Math.max(0,Math.min(1,before+(moisture>.25?-.15*moisture:drying*(1-moisture))));
      if(wet||raining||snowing||moisture>.15||temperature<24||tile.fireDryness<.75||isBurning(state,tile.x,tile.y)||!flammableAt(map,tile.x,tile.y))continue;
      // Natural ignition needs solar energy as well as dry fuel. This is not a
      // blanket night-time fire ban: existing, magical and spreading flames
      // retain their own independent ignition mechanisms.
      const chance=Math.min(.12,(.025+(tile.fireDryness-.75)*.22)*(1+wind.strength*.12))*sunlight;
      if(fireRoll(map,state,tile)>=chance)continue;
      addEffect(state,tile.x,tile.y,{type:EFFECT.BURNING,duration:3,lightRadius:2,damage:HAZARD.BURNING_DAMAGE,damageType:"FIRE",fireIntensity:"NORMAL"});
      addSmoke(state,tile.x,tile.y,{intensity:.9,duration:3,source:"NATURAL_FIRE"});
      events.push({type:"IGNITE",x:tile.x,y:tile.y,effect:EFFECT.BURNING,source:"NATURAL_FIRE"});
    }
    return events;
  }
  function spreadFire(map,state){
    if(!map||!state||isRain(state)||isSnow(state))return[];
    const pending=new Map();
    for(const [k,list] of state.effects.entries()){
      if(!list.some(effect=>effect.type===EFFECT.BURNING||effect.type===EFFECT.FIRE_TORNADO))continue;
      const [x,y]=k.split(",").map(Number);
      for(const [dx,dy] of DIRS){const nx=x+dx,ny=y+dy,nk=key(nx,ny);if(pending.has(nk)||isBurning(state,nx,ny)||!flammableAt(map,nx,ny))continue;pending.set(nk,{x:nx,y:ny});}
    }
    const events=[];
    for(const {x,y} of pending.values()){addEffect(state,x,y,{type:EFFECT.BURNING,duration:3,lightRadius:2,damage:HAZARD.BURNING_DAMAGE,damageType:"FIRE",fireIntensity:"NORMAL"});addSmoke(state,x,y,{intensity:.9,duration:3,source:"FIRE_SPREAD"});events.push({type:"IGNITE",x,y,effect:EFFECT.BURNING,source:"FIRE_SPREAD"});}
    return events;
  }
  function tornadoGroups(map,state){
    if(!map||!state?.effects)return[];
    const cells=[];
    for(const[k,list]of state.effects.entries()){
      const vortices=list.filter(item=>item.type===EFFECT.TORNADO||item.type===EFFECT.FIRE_TORNADO);
      if(!vortices.length)continue;
      const effect=vortices.find(item=>item.type===EFFECT.FIRE_TORNADO)||vortices[0];
      // Both legacy effects can occupy one tile; the movement path removes
      // both. Preserve their actual water cargo exactly once in that cell.
      const entrainedWaterVolume=vortices.reduce((sum,item)=>sum+Math.max(0,Number(item.entrainedWaterVolume)||0),0);
      const[x,y]=k.split(",").map(Number);if(tileAt(map,x,y))cells.push({x,y,effect:{...effect,entrainedWaterVolume}});
    }
    const byKey=new Map(cells.map(cell=>[key(cell.x,cell.y),cell])),seen=new Set(),groups=[];
    for(const cell of cells){
      const start=key(cell.x,cell.y);if(seen.has(start))continue;
      const queue=[cell],group=[];seen.add(start);
      while(queue.length){
        const current=queue.shift();group.push(current);
        for(const[dx,dy]of DIRS){const nk=key(current.x+dx,current.y+dy),next=byKey.get(nk);if(!next||seen.has(nk))continue;seen.add(nk);queue.push(next);}
      }
      groups.push(group);
    }
    return groups;
  }
  function nextTornadoClusterId(state){
    state.tornadoSerial=Math.max(0,Number(state.tornadoSerial||0))+1;
    return`tornado-${state.tornadoSerial}`;
  }
  function tornadoClusterIds(group){return[...new Set((group||[]).map(entry=>entry.effect?.clusterId).filter(Boolean).map(String))].sort();}
  function tornadoClusterId(state,group){return tornadoClusterIds(group)[0]||nextTornadoClusterId(state);}
  function tornadoClusterStats(group,carriedOverride=null){
    const effects=(group||[]).map(entry=>entry.effect||{}),size=Math.max(1,group?.length||1);
    const maxBase=(field,fallback)=>Math.max(fallback,...effects.map(effect=>Math.max(0,Number(effect[`base${field}`]??effect[field.charAt(0).toLowerCase()+field.slice(1)]??fallback))));
    const basePushDistance=maxBase("PushDistance",2),baseLift=maxBase("Lift",3),baseWindStrength=maxBase("WindStrength",WIND_SCALE.TORNADO);
    const baseDamage=Math.max(20,...effects.map(effect=>Math.max(0,Number(effect.baseDamage??(effect.type===EFFECT.FIRE_TORNADO?20:effect.damage??20)))));
    const baseFireDamage=Math.max(HAZARD.FIRE_TORNADO_DAMAGE,...effects.map(effect=>Math.max(0,Number(effect.baseFireDamage??(effect.type===EFFECT.FIRE_TORNADO?effect.damage:HAZARD.FIRE_TORNADO_DAMAGE)??HAZARD.FIRE_TORNADO_DAMAGE))));
    const strength=Math.min(3.25,1+(size-1)*.45),tier=Math.min(3,Math.ceil((size-1)/2)),windStrength=Math.min(WIND_SCALE.MAX,baseWindStrength+Math.max(0,size-1)*.10);
    const carriedLogIds=[...new Set((carriedOverride||effects.flatMap(effect=>Array.isArray(effect.carriedLogIds)?effect.carriedLogIds:[])).map(String))];
    const pushDistance=Math.max(1,Math.round(basePushDistance+tier)),lift=Math.max(0,Math.round(baseLift+tier));
    const damage=Math.max(0,Math.round(baseDamage*(1+Math.min(.75,(size-1)*.22))));
    const fireDamage=Math.max(HAZARD.FIRE_TORNADO_DAMAGE,Math.round(baseFireDamage*(1+Math.min(.65,(size-1)*.18))));
    const debrisDamage=Math.min(42,carriedLogIds.length*10+Math.max(0,carriedLogIds.length-1)*3);
    return{size,strength,windStrength,baseWindStrength,basePushDistance,baseLift,baseDamage,baseFireDamage,pushDistance,lift,damage,fireDamage,carriedLogIds,carriedLogs:carriedLogIds.length,debrisDamage};
  }
  function tornadoSweepCells(map,group,dx,dy,steps){
    const seen=new Set(),out=[];
    const push=(x,y)=>{const tile=tileAt(map,x,y),k=key(x,y);if(!tile||seen.has(k))return;seen.add(k);out.push({x,y});};
    for(const entry of group)push(entry.x,entry.y);
    for(let step=1;step<=steps;step++)for(const entry of group)push(entry.x+dx*step,entry.y+dy*step);
    return out;
  }
  function tornadoNearbyCells(map,cells){
    const seen=new Set(),out=[];
    for(const point of cells||[])for(const[dx,dy]of [[0,0],...DIRS]){const x=point.x+dx,y=point.y+dy,k=key(x,y);if(seen.has(k)||!tileAt(map,x,y))continue;seen.add(k);out.push({x,y});}
    return out;
  }
  function rebindTornadoCargo(map,group,clusterId,events=[]){
    const engine=globalThis.EnvironmentObjectEngine;if(!engine)return[];
    const ids=new Set((group||[]).flatMap(entry=>Array.isArray(entry.effect?.carriedLogIds)?entry.effect.carriedLogIds.map(String):[]));
    for(const previousId of tornadoClusterIds(group))for(const object of engine.carriedObjects?.(map,previousId)||[]){
      if(String(engine.normalizeType?.(object.type)||object.type||"").toUpperCase()!=="LOG")continue;
      engine.carryObject?.(map,object,clusterId,{events,reason:previousId===clusterId?"TORNADO_CARRY":"TORNADO_MERGE"});ids.add(String(object.id));
    }
    for(const id of [...ids]){
      const object=(map?.objects||[]).find(item=>!item?.destroyed&&String(item.id)===id);if(!object)continue;
      if(String(engine.normalizeType?.(object.type)||object.type||"").toUpperCase()!=="LOG")continue;
      engine.carryObject?.(map,object,clusterId,{events,reason:"TORNADO_CARRY"});
    }
    return[...ids];
  }
  function resolveTornadoWindObjects(map,state,cells,clusterId,carriedLogIds,events,windStrength){
    const engine=globalThis.EnvironmentObjectEngine;if(!engine?.activeObjectsAt||!engine?.resolveWindAt)return carriedLogIds;
    const ids=new Set((carriedLogIds||[]).map(String)),strength=Math.max(WIND_SCALE.TORNADO,Number(windStrength||0));
    for(const point of cells||[]){
      engine.resolveWindAt(map,state,point.x,point.y,{x:0,y:0,strength},{events,source:"TORNADO_WIND"});
      for(const object of [...engine.activeObjectsAt(map,point.x,point.y)]){
        const type=String(engine.normalizeType?.(object.type)||object.type||"").toUpperCase();if(type!=="LOG")continue;
        if(strength<Math.max(0,Number(object.windCarryThreshold??engine.profile?.(type)?.windCarryThreshold??99)))continue;
        engine.carryObject?.(map,object,clusterId,{events,reason:"TORNADO_CARRY"});ids.add(String(object.id));
      }
    }
    return[...ids];
  }

  function releaseTornadoCargo(map,clusterId,carriedLogIds,cells,events,reason){
    const engine=globalThis.EnvironmentObjectEngine;if(!engine?.releaseObject)return 0;
    const dropCells=(cells||[]).filter(point=>tileAt(map,point.x,point.y));if(!dropCells.length)return 0;
    const ids=[...new Set([...(carriedLogIds||[]).map(String),...(engine.carriedObjects?.(map,clusterId)||[]).map(object=>String(object.id))])];let released=0;
    for(let i=0;i<ids.length;i++){
      const object=(map?.objects||[]).find(item=>!item?.destroyed&&String(item.id)===ids[i]);if(!object)continue;
      const point=dropCells[i%dropCells.length];if(engine.releaseObject(map,object,point.x,point.y,{events,reason}))released++;
    }
    return released;
  }
  // A vortex entrains one existing water-column budget, but the intake is a
  // connected footprint, never a single emptied grid column. Hydrology alone
  // owns D/ice/Q and all removals: no separate visual water reservoir.
  // The old single-column amount remains the transported cargo; distributing
  // it over actually connected wet cells prevents artificial square dry holes.
  function entrainTornadoWater(map,cells,events=[]){
    const contacted=tornadoNearbyCells(map,cells),wet=new Map();
    for(const point of contacted){
      const tile=tileAt(map,point.x,point.y);
      if(tile&&HydrologyEngine.liquidDepth(tile)>HydrologyEngine.EPSILON)wet.set(key(tile.x,tile.y),tile);
    }
    const first=contacted.map(point=>wet.get(key(point.x,point.y))).find(Boolean);
    if(!first)return 0;
    // Only hydraulic neighbors of the first contacted column participate.
    // Adjacent-but-disconnected pools must not be robbed by the same vortex.
    const connected=[],queue=[first],seen=new Set([key(first.x,first.y)]);
    for(let i=0;i<queue.length;i++){
      const tile=queue[i];connected.push(tile);
      for(const [dx,dy] of DIRS){
        const k=key(tile.x+dx,tile.y+dy),next=wet.get(k);
        if(!next||seen.has(k))continue;
        seen.add(k);queue.push(next);
      }
    }
    const budget=HydrologyEngine.liquidDepth(first);
    const available=connected.reduce((total,tile)=>total+HydrologyEngine.liquidDepth(tile),0);
    const fraction=available>0?Math.min(1,budget/available):0;
    let entrained=0;
    for(const tile of connected){
      const wanted=HydrologyEngine.liquidDepth(tile)*fraction;
      const removed=HydrologyEngine.removeWater(tile,wanted,events);
      if(removed>0){
        entrained+=removed;
        events.push({type:"TORNADO_WATER_ENTRAINED",x:tile.x,y:tile.y,volume:removed});
      }
    }
    return entrained;
  }
  function depositTornadoWater(map,point,volume,events,source){
    const tile=point&&tileAt(map,point.x,point.y);
    if(!tile||volume<=0)return false;
    HydrologyEngine.setWaterDepth(tile,waterDepth(tile)+volume,events,source);
    events.push({type:"TORNADO_WATER_DEPOSITED",x:tile.x,y:tile.y,volume,source});
    return true;
  }
  function contactWaterTornadoFire(map,state,cells,available,events){
    let remaining=available;
    const clusterKeys=largeFireKeys(state);
    for(const point of tornadoNearbyCells(map,cells)){
      if(remaining<=HydrologyEngine.EPSILON)break;
      const tile=tileAt(map,point.x,point.y);
      if(!tile||!isBurning(state,point.x,point.y))continue;
      const before=remaining;
      remaining=exchangeWaterFire(map,state,tile,remaining,events,{source:"WATER_TORNADO",clusterKeys});
      if(before>remaining)events.push({type:"TORNADO_WATER_FIRE_CONTACT",x:point.x,y:point.y,evaporated:before-remaining});
    }
    return remaining;
  }
  function stokeByFireTornado(map,state,cells,events){
    let count=0;
    for(const point of tornadoNearbyCells(map,cells)){
      const burning=effectAt(state,point.x,point.y).find(effect=>effect.type===EFFECT.BURNING);if(!burning)continue;
      const before=String(burning.fireIntensity||"NORMAL").toUpperCase();
      const previousHeat=fireHeatReserve(burning);
      burning.fireIntensity="HEAVY";burning.duration=Math.max(4,Number(burning.duration||0));
      burning.thermalWaterReserve=Math.max(previousHeat,HydrologyEngine.RAIN_FILL_PER_EVENT*burning.duration*1.7);
      burning.lightRadius=Math.max(3,Number(burning.lightRadius||0));burning.damage=Math.max(Number(burning.damage||0),Math.round(HAZARD.BURNING_DAMAGE*1.35));
      addSmoke(state,point.x,point.y,{intensity:1.35,duration:3,source:"FIRE_TORNADO_STOKE"});
      if(before!=="HEAVY"){count++;events.push({type:"FIRE_TORNADO_STOKED",x:point.x,y:point.y});}
    }
    return count;
  }
  function advanceTornadoes(map,state,events=[]){
    if(!map||!state?.effects)return events;
    const groups=tornadoGroups(map,state);if(!groups.length)return events;
    const wind=windAt(state),dx=Math.sign(Number(wind.x||0)),dy=Math.sign(Number(wind.y||0)),moveSteps=Number(wind.strength||0)<.25?0:(Number(wind.strength||0)>=2?2:1);
    const runtime=groups.map(group=>({group,clusterId:tornadoClusterId(state,group)}));
    let waterRelocated=false;
    for(const {group} of runtime)for(const entry of group){removeEffect(state,entry.x,entry.y,EFFECT.TORNADO);removeEffect(state,entry.x,entry.y,EFFECT.FIRE_TORNADO);}
    for(const {group,clusterId} of runtime){
      let carriedLogIds=rebindTornadoCargo(map,group,clusterId,events);const beforeStats=tornadoClusterStats(group,carriedLogIds),sweep=tornadoSweepCells(map,group,dx,dy,moveSteps);
      carriedLogIds=resolveTornadoWindObjects(map,state,sweep,clusterId,carriedLogIds,events,beforeStats.windStrength);
      const destination=group.map(entry=>({x:entry.x+dx*moveSteps,y:entry.y+dy*moveSteps,effect:entry.effect})).filter(entry=>tileAt(map,entry.x,entry.y));
      if(!destination.length){
        const drop=sweep.length?[sweep[sweep.length-1]]:group.map(entry=>({x:entry.x,y:entry.y}));releaseTornadoCargo(map,clusterId,carriedLogIds,drop,events,"TORNADO_LEFT_MAP");
        const cargo=group.reduce((total,entry)=>total+Math.max(0,Number(entry.effect.entrainedWaterVolume||0)),0);
        if(depositTornadoWater(map,drop[0],cargo,events,"TORNADO_LEFT_MAP"))waterRelocated=true;
        events.push({type:"TORNADO_DISSIPATED",clusterId,clusterSize:beforeStats.size,reason:"LEFT_MAP"});continue;
      }
      const hadWater=group.some(entry=>String(entry.effect.element||"").toUpperCase()==="WATER"),hadFire=group.some(entry=>entry.effect.type===EFFECT.FIRE_TORNADO||String(entry.effect.element||"").toUpperCase()==="FIRE");
      let entrainedWaterVolume=group.reduce((total,entry)=>total+Math.max(0,Number(entry.effect.entrainedWaterVolume||0)),0);
      if(entrainedWaterVolume<=HydrologyEngine.EPSILON){
        // Air vortex crossing water acquires one existing column of genuine
        // Hydrology water. Do not mint water from an animation or wind strength.
        entrainedWaterVolume+=entrainTornadoWater(map,sweep,events);
      }
      if(entrainedWaterVolume>HydrologyEngine.EPSILON){
        entrainedWaterVolume=contactWaterTornadoFire(map,state,sweep,entrainedWaterVolume,events);
        // FIRE_TORNADO effects were removed from the live map before movement;
        // resolve their carried heat through the SAME thermal-exchange function
        // using the original group snapshot, not a special "delete fire" rule.
        for(const entry of group.filter(item=>item.effect.type===EFFECT.FIRE_TORNADO)){
          if(entrainedWaterVolume<=HydrologyEngine.EPSILON)break;
          entrainedWaterVolume=exchangeWaterFire(map,state,tileAt(map,entry.x,entry.y),
            entrainedWaterVolume,events,{source:"WATER_TORNADO",fireOverride:entry.effect});
        }
      }
      const activeFireHeat=group.some(entry=>entry.effect.type===EFFECT.FIRE_TORNADO&&fireHeatReserve(entry.effect)>HydrologyEngine.EPSILON);
      const waterTouched=entrainedWaterVolume>HydrologyEngine.EPSILON;
      const fireTouched=!waterTouched&&(activeFireHeat||sweep.some(point=>effectAt(state,point.x,point.y).some(effect=>effect.type===EFFECT.BURNING)));
      const element=waterTouched?"WATER":fireTouched?"FIRE":"AIR",type=element==="FIRE"?EFFECT.FIRE_TORNADO:EFFECT.TORNADO;
      if(element==="FIRE")stokeByFireTornado(map,state,sweep,events);
      const stats=tornadoClusterStats(destination.map(entry=>({x:entry.x,y:entry.y,effect:entry.effect})),carriedLogIds),duration=Math.max(1,...group.map(entry=>Number(entry.effect.duration||1))),resolvedDamage=element==="FIRE"?stats.fireDamage:stats.damage;
      // On the final active turn, all remaining fluid returns to the actual
      // destination tile. The tornado effect keeps no duplicated cargo.
      if(duration<=1&&entrainedWaterVolume>0){
        if(depositTornadoWater(map,destination[0],entrainedWaterVolume,events,"TORNADO_EXPIRED"))waterRelocated=true;
        entrainedWaterVolume=0;
      }
      const liveFireHeat=group.filter(entry=>entry.effect.type===EFFECT.FIRE_TORNADO)
        .reduce((total,entry)=>total+fireHeatReserve(entry.effect),0);
      const explicitFireHeat=group.some(entry=>entry.effect.type===EFFECT.FIRE_TORNADO&&
        Number.isFinite(Number(entry.effect.thermalWaterReserve)));
      for(const entry of destination){
        const effect={type,duration,element,clusterId,clusterSize:stats.size,clusterStrength:stats.strength,windStrength:stats.windStrength,baseWindStrength:stats.baseWindStrength,basePushDistance:stats.basePushDistance,baseLift:stats.baseLift,baseDamage:stats.baseDamage,baseFireDamage:stats.baseFireDamage,pushDistance:stats.pushDistance,lift:stats.lift,damage:resolvedDamage,damageType:element==="FIRE"?"FIRE":element==="WATER"?"WATER":"PHYSICAL",resistAxes:{...(entry.effect.resistAxes||{horizontal:false,vertical:true})},visionBlock:false,carriedLogIds:[...carriedLogIds],carriedLogs:carriedLogIds.length,debrisDamage:stats.debrisDamage};
        if(element==="FIRE"&&explicitFireHeat)effect.thermalWaterReserve=liveFireHeat/destination.length;
        // The total cargo is represented once across current cluster cells.
        // Every cell owns an equal share, never a duplicate full-cluster amount.
        // Another vortex may have already reached the very same destination
        // on this tick. Merge its existing cargo instead of overwriting it.
        const previous=effectAt(state,entry.x,entry.y).find(item=>item.type===type);
        const carried=entrainedWaterVolume/destination.length+Math.max(0,Number(previous?.entrainedWaterVolume||0));
        // Keep tiny real shares too; the existing threshold still controls
        // whether the vortex is visibly/operationally classified as water.
        effect.entrainedWaterVolume=carried;
        if(carried>HydrologyEngine.EPSILON){
          effect.element="WATER";
          effect.damageType="WATER";
        }
        if(element==="FIRE")effect.lightRadius=3;addEffect(state,entry.x,entry.y,effect);
      }
      if(element==="WATER"&&!hadWater)events.push({type:"WATER_TORNADO_FORMED",clusterId,x:destination[0].x,y:destination[0].y,clusterSize:stats.size});
      if(element==="FIRE"&&!hadFire)events.push({type:"FIRE_TORNADO_CREATED",clusterId,x:destination[0].x,y:destination[0].y,effect:EFFECT.FIRE_TORNADO,source:"TORNADO_CONTACT_FIRE"});
      events.push({type:"TORNADO_ADVANCED",clusterId,path:sweep,from:group.map(entry=>({x:entry.x,y:entry.y})),to:destination.map(entry=>({x:entry.x,y:entry.y})),dx,dy,moved:moveSteps,wind:{...wind},windStrength:stats.windStrength,element,clusterSize:stats.size,clusterStrength:stats.strength,pushDistance:stats.pushDistance,lift:stats.lift,damage:resolvedDamage,damageType:element==="FIRE"?"FIRE":element==="WATER"?"WATER":"PHYSICAL",carriedLogs:carriedLogIds.length,debrisDamage:stats.debrisDamage,contactProfile:"AIR_COLUMN",height:stats.lift+3});
      if(duration<=1)releaseTornadoCargo(map,clusterId,carriedLogIds,destination,events,"TORNADO_EXPIRED");
    }
    if(events.some(event=>event.type==="TORNADO_WATER_ENTRAINED"))waterRelocated=true;
    if(waterRelocated)HydrologyEngine.redistribute(map,{source:"TORNADO_WATER_TRANSFER",events});
    if(globalThis.EnvironmentResolver&&events.some(event=>String(event?.reason||event?.source||"").includes("TORNADO_WIND")))events.push(...EnvironmentResolver.resolve(map,state,{source:"TORNADO_WIND"}));
    recordDestroyedObjects(state,events);return events;
  }
  function initializeVolcano(map,state){
    if(!map?.volcano||!state)return;
    state.climate.volcanicAtmosphere??=volcanoAtmosphere();
    for(const vent of map.volcano.vents){
      addSmoke(state,vent.x,vent.y,{intensity:VOLCANO.atmosphere.warningAsh,source:"VOLCANIC_ASH"});
    }
    for(const object of map.objects||[]){
      if(object.charred&&object.smoldering)apply({map,state,x:object.x,y:object.y,forces:[FORCE.FIRE]});
    }
    syncLegacyWeather(state);
  }

  function volcanicFalloutPlan(map,turn){
    const {outlets,vents,summit,lake,basins}=map.volcano;
    const rules=VOLCANO.exteriorLava.fallout,border=VOLCANO.geology.causewayInset;
    if(!outlets?.length||vents.length!==2||!summit)return[];
    const reflected=t=>({x:map.width-1-t.x,y:map.height-1-t.y});
    const wet=new Set((lake??basins?.flat()??vents).map(t=>key(t.x,t.y)));
    const distance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
    const valid=t=>t?.terrain==="HIGH_GROUND"&&!t.coveredPassage&&t.y>border&&t.y<map.height-1-border&&
      t.x>=summit.x-rules.range&&t.x<summit.x+summit.width+rules.range&&
      !wet.has(key(t.x,t.y))&&!(Number(t.lavaDepth)>0)&&!objectAt(map,t.x,t.y)&&
      !(t.x>=summit.x&&t.x<summit.x+summit.width&&t.y>=summit.y&&t.y<summit.y+summit.height);
    const candidates=map.tiles.filter(t=>valid(t)&&distance(t,vents[0])>=2&&distance(t,vents[0])<=rules.range&&
      distance(t,vents[0])<distance(t,vents[1])&&valid(tileAt(map,reflected(t).x,reflected(t).y)));
    candidates.sort((a,b)=>seededFraction(map.seed,turn,a.y*map.width+a.x)-seededFraction(map.seed,turn,b.y*map.width+b.x));
    return candidates.slice(0,rules.perVent).flatMap(t=>[t,reflected(t)].map((p,i)=>({
      x:p.x,y:p.y,fromX:vents[i].x,fromY:vents[i].y,height:distance(p,vents[i])
    })));
  }

  function advanceVolcano(map,state,turn,events){
    const volcano=map.volcano;if(!volcano)return;
    // Restore the next scheduled pulse if an older save or map import
    // missed the event. Advance along the original cadence, never replay
    // several eruptions on the same tick.
    const scheduled=Number(volcano.nextEruption),period=VOLCANO.period;
    const next=Number.isSafeInteger(scheduled)&&scheduled>0?scheduled:VOLCANO.firstEruption;
    const missed=Math.max(0,Math.ceil((turn-next)/period));
    const due=next+missed*period,erupt=turn===due,warning=turn===due-1;
    if(volcano.nextEruption!==due)volcano.nextEruption=due;
    const exterior=volcano.outlets?.length?VOLCANO.exteriorLava:null;
    const flow=!!exterior&&(erupt||turn>due-VOLCANO.period&&turn<due-VOLCANO.period+exterior.eruptionTurns);
    const base=VOLCANO.atmosphere,prior=Number(state.climate.volcanicAtmosphere?.ash||base.backgroundAsh);
    const ash=erupt?base.eruptionAsh:warning?base.warningAsh:
      Math.max(base.backgroundAsh,Math.round(prior*VOLCANO.ashDecay*1000)/1000);
    state.climate.volcanicAtmosphere={ash,phase:erupt||flow?"ERUPTING":warning?"WARNING":
      ash>base.backgroundAsh?"AFTERMATH":"ACTIVE"};
    syncLegacyWeather(state);
    const mouths=new Set(exterior?(volcano.lake??volcano.basins?.flat()??volcano.vents).map(v=>`${v.x},${v.y}`):[]);
    const canEnter=t=>t?.volcanic===true&&!t.coveredPassage&&!mouths.has(`${t.x},${t.y}`);
    const mass=globalThis.MassFlowEngine,flowFor=t=>mass.trace(map,t,"ROCK",VOLCANO.rockRelease,{canEnter});
    const wind=windAt(state),wet=precipitationAt(state).type!==PRECIPITATION.NONE;
    for(const [i,vent] of volcano.vents.entries()){
      const start=exterior?volcano.outlets[i]:vent;
      const tile=tileAt(map,start.x,start.y);if(!tile)continue;
      if(warning){
        const flow=flowFor(tile);
        if(flow?.path.length>1){
          if(flow.end?.surfaceDisruption?.rockCatchment===true)flow.cells=mass.previewGround(map,flow,{canEnter});
          events.push(mass.event(flow,{type:"MASS_FLOW_WARNING",source:"VOLCANIC_ERUPTION"}));
        }
      }
      if(!erupt)continue;
      const flow=flowFor(tile);
      if(flow?.path.length>1){
        const result=mass.apply(map,flow,{events,source:"VOLCANIC_ERUPTION",canEnter});
        if(result.changed&&flow.mass>0){
          // Use the existing rockfall damage and displacement curve.
          events.push(mass.rockfallEvent(flow,{source:"VOLCANIC_ERUPTION",terrainEvolution:result}));
        }
      }
      for(let distance=0;distance<=VOLCANO.ashReach;distance++){
        if(distance>0&&!wind.x&&!wind.y)break;
        const x=vent.x+wind.x*distance,y=vent.y+wind.y*distance;
        if(!tileAt(map,x,y))break;
        addSmoke(state,x,y,{intensity:VOLCANO.ashIntensity*VOLCANO.ashDecay**distance*(wet?.55:1),
          source:"VOLCANIC_ASH"});
      }
    }
    if(exterior&&warning){
      const shots=volcanicFalloutPlan(map,due);
      if(shots.length){
        volcano.fallout={turn:due,shots};
        events.push({type:"VOLCANIC_FALLOUT_WARNING",turn:due,count:shots.length});
      }
    }
    if(exterior&&erupt){
      const fallout=volcano.fallout;
      if(fallout?.turn===turn&&fallout.shots.length)events.push({type:"VOLCANIC_FALLOUT",
        shots:fallout.shots.map(p=>({...p})),damage:Math.round(mass.rockfallDamage(VOLCANO.rockRelease)),contactProfile:"AIR_COLUMN"});
      delete volcano.fallout;
    }
    const ordinal=1+Math.max(0,Math.floor((due-VOLCANO.firstEruption)/VOLCANO.period));
    const violent=!!exterior&&!map.dungeon?.interior&&ordinal%exterior.sulfur.strongEvery===0;
    if(warning)events.push({type:"VOLCANIC_ERUPTION_WARNING",turn,eruptionTurn:due,violent,vents:volcano.vents.map(v=>({...v}))});
    if(violent&&erupt){
      const cells=sulphurRunout(map,state,volcano);
      if(cells)events.push({type:"SULFUR_GAS_RELEASED",turn,cells});
    }
    if(erupt){
      volcano.nextEruption+=VOLCANO.period;
      events.push({type:"VOLCANIC_ERUPTION",turn,nextEruption:volcano.nextEruption,vents:volcano.vents.map(v=>({...v}))});
    }
    const lead=due===VOLCANO.firstEruption?VOLCANO.firstEruption:VOLCANO.period-(exterior?.eruptionTurns??0);
    const cycle=exterior?{flow,fill:exterior.restingFill+(1-exterior.restingFill)*
      Math.max(0,Math.min(1,1-(due-turn)/lead)),coolingTurns:Math.max(1,due-turn),
      charging:!flow&&due-turn<lead,receding:!flow&&due-turn===lead,erupting:erupt}:null;
    mass.advanceMolten(map,VOLCANO,{events,inflow:erupt||flow?VOLCANO.pulseVolume:0,wet,cycle});
  }
  function advanceEnvironmentTurn(map,state){
    if(!map||!state)return[];const events=[];ensureClimate(state);
    const waterBefore=HydrologyEngine.waterInventory(map,state);
    const wasReceding=HydrologyEngine.sourceRecessionActive(map);
    // Only this existing environment-clock entry point advances actual D/Q
    // transport. All intermediate weather effects modify their canonical
    // tile stores, and HydrologyEngine settles the completed step once.
    HydrologyEngine.beginEnvironmentTurn(map);
    try{
      const environmentTurn=Math.max(0,Number(state.climate?.turn||0))+1;
      advanceNaturalCycles(map,state,environmentTurn,events);
      // Expiration is disabled during a card override: the fixed card duration
      // below is its authoritative timer (ordinary natural channel timers still
      // expire normally when no card is active).
      if(!state.cardClimateOverride)expireClimate(state,events);
      if(globalThis.HydrologyEngine?.updateSourceYields)HydrologyEngine.updateSourceYields(map,{
        environmentTurn,weather:legacyWeatherRaw(state),precipitation:precipitationAt(state).type,
        heat:Number(state.climate?.heat?.intensity||0),events
      });
      // A hydrology source is a real volume source, not only a discharge label.
      // Inject it once per environment turn, then let the canonical Hydrology flow
      // decide where that water settles, overflows and drains.
      if(globalThis.HydrologyEngine?.advanceSources)HydrologyEngine.advanceSources(map,{events,source:"NATURAL_SOURCE_INFLOW"});
      weatherPulse(map,state,events);
      if(state.cardClimateOverride){
        state.cardClimateOverride.remaining=Math.max(0,state.cardClimateOverride.remaining-1);
      }else decrementClimate(state);
      advanceTornadoes(map,state,events);advanceWhirlpools(map,state,events);windDrivenWaterEvents(map,state,events);
      resolveStandingWaterFire(map,state,events,{source:"TORNADO_AND_FLOW_CONTACT"});
      events.push(...spreadFire(map,state));globalThis.EnvironmentObjectEngine?.tickBurning?.(map,state,events);advanceSmoke(map,state,events);recordDestroyedObjects(state,events);
      if(map.volcano)advanceVolcano(map,state,environmentTurn,events);
      else globalThis.MassFlowEngine?.advanceMolten?.(map,VOLCANO,{events,wet:precipitationAt(state).type!==PRECIPITATION.NONE});
      HydrologyEngine.endEnvironmentTurn(map,{events,source:"ENVIRONMENT_TURN"});
      const physicalStep=events[events.length-1];
      resolveMoltenWaterContact(map,state,events);
      if(wasReceding&&!HydrologyEngine.sourceRecessionActive(map))
        events.push({type:"RIVER_SOURCE_RECESSION_ENDED",source:"SPRING_SOURCE_RECESSION"});
      // One accounting record at the END of the physical environment step.
      // The actual inventory is authoritative; event sums are diagnostic inputs,
      // and any unexplained difference is exposed, never 'balanced' artificially.
      const after=HydrologyEngine.waterInventory(map,state),sum=(kind,field)=>events
        .filter(event=>event?.type===kind).reduce((total,event)=>total+Number(event?.[field]||0),0);
      const precipitation=sum("RAIN_PRECIPITATION_WATER_INPUT","volume")+
        sum("SNOW_PRECIPITATION_WATER_INPUT","volume");
      const sourceInflow=sum("HYDROLOGY_SOURCES_ADVANCED","injectedVolume");
      // Older authored rivers retain a separately injected channel-overload
      // pulse. Generated D/Q watersheds never take that branch.
      const legacyOverflowInflow=sum("RIVER_CHANNEL_OVERLOAD","retainedVolume");
      const offMapDrain=sum("RIVER_FLOOD_WATER_DRAINED","amount")+
        sum("RIVER_THROUGHFLOW_DRAINED","amount")+sum("WATER_DRAINED_OFF_MAP","amount");
      const evaporation=sum("SURFACE_WATER_EVAPORATED","amount")+
        sum("WATER_EVAPORATION","amount")+
        events.filter(event=>event?.type==="FIRE_WATER_EXCHANGE"&&!event.precipitation)
          .reduce((total,event)=>total+Number(event.evaporatedWater||0),0);
      const soilDrying=events.filter(event=>event?.type==="SOIL_MOISTURE_CHANGED"&&Number(event?.from)>Number(event?.to))
        .reduce((total,event)=>total+Number(event.from)-Number(event.to),0);
      const inventoryDelta=after.total-waterBefore.total;
      const explainedDelta=precipitation+sourceInflow+legacyOverflowInflow-offMapDrain-evaporation-soilDrying;
      const balance={type:"HYDROLOGY_CYCLE_BALANCE",mapId:map.id??null,environmentTurn,weather:legacyWeatherRaw(state),
        before:waterBefore,after,precipitation,sourceInflow,legacyOverflowInflow,offMapDrain,evaporation,soilDrying,
        tornadoWaterDelta:after.tornadoWater-waterBefore.tornadoWater,
        inventoryDelta,explainedDelta,unattributedDelta:inventoryDelta-explainedDelta,
        transportSteps:physicalStep.transportSteps,
        deferredRedistributions:physicalStep.deferredRedistributions,
        requestedTransportSources:physicalStep.requestedSources,
        outletConnectivity:map.hydrologyDrainageAudit||null,
        accounting:"SNOW_SWE_PLUS_SURFACE_INCLUDING_ICE_PLUS_SOIL_PLUS_TORNADO_CARGO"};
      events.push(balance);
      globalThis.CardTacticsDiagnostics?.recordHydrologyBalance?.(balance);
      return events;
    }finally{
      // Never leave an active transport scope after an exception. This does
      // not revert the canonical map data or create another runtime.
      HydrologyEngine.abortEnvironmentTurn(map);
    }
  }
  function setWeather(state,weather,map=null,{duration=null,applyPulse=true,source="MANUAL"}={}){
    if(!state)return[];const resolved=WEATHER[weather]?weather:WEATHER.CLEAR,touched=applyClimatePreset(state,resolved,{duration}),events=[];
    // Explicit weather spells and the existing test-console time controls take
    // precedence over the autonomous climate scheduler for their full duration.
    if(source!=="NATURAL"&&duration!=null)state.cardClimateOverride={weather:resolved,remaining:Math.max(1,Number(duration??WEATHER_TURNS[resolved]??1))};
    else if(source==="NATURAL")state.cardClimateOverride=null;
    // Changing a weather label does not inject water. An actual rainfall or
    // snowfall pulse drives all heat exchange, regardless of who changed it.
    if(map&&applyPulse){if(touched.includes(CLIMATE_CHANNEL.PRECIPITATION)||touched.includes(CLIMATE_CHANNEL.HEAT))weatherPulse(map,state,events);resolveMoltenWaterContact(map,state,events);decrementClimate(state,touched);}
    events.push({type:"WEATHER_SET",weather:resolved,duration:resolved===WEATHER.CLEAR?0:Number(duration??WEATHER_TURNS[resolved]??1),remaining:Number(state.weatherTurnsRemaining??0),climate:climateSnapshot(state)});
    for(const channel of touched)events.push({type:"CLIMATE_SET",channel,climate:climateSnapshot(state)});
    return events;
  }

  function waterComponents(map){
    const water=(map?.tiles||[]).filter(tile=>HydrologyEngine.isWater(tile)),byKey=new Map(water.map(tile=>[key(tile.x,tile.y),tile])),seen=new Set(),out=[];
    for(const tile of water){
      const start=key(tile.x,tile.y);if(seen.has(start))continue;
      const queue=[tile],group=[];seen.add(start);
      while(queue.length){
        const current=queue.shift();group.push(current);
        for(const[dx,dy]of DIRS){const nk=key(current.x+dx,current.y+dy),next=byKey.get(nk);if(!next||seen.has(nk))continue;seen.add(nk);queue.push(next);}
      }
      out.push(group);
    }
    return out;
  }
  function waterWindProfile(map,state,group){
    if(!group?.length||legacyWeatherRaw(state)!==WEATHER.TYPHOON)return null;
    const wind=windAt(state),length=Math.hypot(Number(wind.x||0),Number(wind.y||0));
    if(length<=.001||Number(wind.strength||0)<WIND_SCALE.TYPHOON)return null;
    const ux=Number(wind.x||0)/length,uy=Number(wind.y||0)/length,px=-uy,py=ux;
    const along=group.map(tile=>Number(tile.x)*ux+Number(tile.y)*uy),across=group.map(tile=>Number(tile.x)*px+Number(tile.y)*py);
    const fetch=Math.max(...along)-Math.min(...along)+1,crossSpan=Math.max(...across)-Math.min(...across)+1;
    const avgDepth=group.reduce((sum,tile)=>sum+waterDepth(tile),0)/group.length,avgFlow=group.reduce((sum,tile)=>sum+Math.max(0,Number(tile.flowSpeed||0)),0)/group.length;
    const windForce=Number(wind.strength||0)*(1+Math.min(fetch,10)*.12)*(.90+Math.min(avgDepth,1.5)*.22)+Math.min(avgFlow,3.2)*.35;
    const qualified=group.length>=8&&fetch>=4&&crossSpan>=2&&avgDepth>=.30&&windForce>=8.30;
    return{qualified,wind:{...wind},ux,uy,fetch,crossSpan,avgDepth,avgFlow,windForce};
  }
  function windDrivenWaterEvents(map,state,events=[]){
    if(!map||!state)return events;
    const climate=ensureClimate(state);
    if(legacyWeatherRaw(state)!==WEATHER.TYPHOON){delete climate.waveFronts;return events;}
    const candidates=waterComponents(map).map(group=>({group,profile:waterWindProfile(map,state,group)}))
      .filter(entry=>entry.profile?.qualified).sort((a,b)=>b.profile.windForce-a.profile.windForce).slice(0,2);
    const active={};
    const prior=climate.waveFronts||{};
    for(const {group,profile} of candidates){
      const along=tile=>tile.x*profile.ux+tile.y*profile.uy;
      const across=tile=>-tile.x*profile.uy+tile.y*profile.ux;
      const min=Math.min(...group.map(along)),max=Math.max(...group.map(along));
      const crossMid=group.reduce((sum,tile)=>sum+across(tile)*Math.max(.15,waterDepth(tile)),0)/
        group.reduce((sum,tile)=>sum+Math.max(.15,waterDepth(tile)),0);
      // The upwind-most connected water tile anchors an actual basin, not a random roll.
      const anchor=group.slice().sort((a,b)=>along(a)-along(b)||a.y-b.y||a.x-b.x)[0];
      const id=`${anchor.x},${anchor.y}|${Math.sign(profile.ux)},${Math.sign(profile.uy)}`;
      const front=prior[id]?.front??min-.5;
      // Travel distance depends on the wind force and the measured open-water fetch.
      const speed=Math.max(.8,Math.min(2.2,profile.windForce*.13));
      const nextFront=front+speed;
      active[id]={front:nextFront>max+.8?min-.5:nextFront};
      if(nextFront>max+.8)continue;
      const breadth=Math.max(1,Math.min(2.5,profile.crossSpan*.28));
      const cells=group.filter(tile=>Math.abs(along(tile)-nextFront)<=.85&&Math.abs(across(tile)-crossMid)<=breadth)
        .map(tile=>({x:Number(tile.x),y:Number(tile.y)}));
      if(!cells.length||cells.length>=group.length)continue;
      const force=profile.windForce,submergeTurns=force>=11?2:1,damage=Math.round(10+force*2);
      const waveHeight=Math.max(.38,Math.min(.82,.38+(force-8.3)*.09));
      const durationMs=Math.round(Math.max(1200,Math.min(2600,900+profile.fetch*140)));
      events.push({type:"ROGUE_WAVE",weather:WEATHER.TYPHOON,cells,dx:Math.sign(profile.ux),dy:Math.sign(profile.uy),
        pushDistance:Math.max(1,Math.min(3,Math.round(force/5))),
        windForce:Number(force.toFixed(2)),windStrength:Number(profile.wind.strength||0),fetch:Number(profile.fetch.toFixed(2)),crossSpan:Number(profile.crossSpan.toFixed(2)),
        averageDepth:Number(profile.avgDepth.toFixed(2)),averageFlow:Number(profile.avgFlow.toFixed(2)),submergeForce:Number(force.toFixed(2)),submergeTurns,damage,
        waveHeight:Number(waveHeight.toFixed(3)),durationMs,derivedFromWind:true,contactProfile:"WAVE_VOLUME"});
    }
    // This is physical wavefront progress belonging to the same climate state,
    // not an independent renderer, water store, or parallel weather runtime.
    climate.waveFronts=active;
    return events;
  }
  // Magic tsunami is a forward wave front, not a flood rectangle.
  // A single canonical footprint is consumed by combat, hydrology and visuals.
  function planTsunami(map,origin,target,{width=5,surfaceRise=1.25,fullMap=false}={}){
    if(fullMap&&map?.tiles?.length&&origin&&target){
      const heading=origin.facing,vector={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]}[heading];
      if(!vector)return {fronts:[],cells:[],dx:0,dy:0};
      const [dx,dy]=vector,steps=dx?map.width:map.height,lanes=dx?map.height:map.width;
      const by=new Map(map.tiles.map(t=>[`${t.x},${t.y}`,t])),fronts=[],cells=[],visualCells=[];
      // Full-width crest moves edge-to-edge; walls are not water columns.
      // Its surface is above the highest passable tile, so slopes do not
      // truncate the wave like the Queen's smaller five-lane spell.
      for(let step=0;step<steps;step++){
        const row=[];
        for(let lane=0;lane<lanes;lane++){
          const x=dx?(dx>0?step:steps-1-step):lane,y=dy?(dy>0?step:steps-1-step):lane;
          const t=by.get(`${x},${y}`);if(!t)continue;
          visualCells.push({x,y});
          if(TERRAINS[t.terrain]?.passable===false)continue;
          row.push({x,y});cells.push(t);
        }
        if(row.length)fronts.push(row);
      }
      const targetSurface=cells.length?Math.max(...cells.map(elevation))+Math.max(0,Number(surfaceRise||0)):0;
      return {fronts,cells,visualCells,dx,dy,width:lanes,targetSurface,fullMap:true};
    }
    if(!map||!origin||!target||width!==5)return{fronts:[],cells:[],dx:0,dy:0};
    const diffX=Number(target.x)-Number(origin.x),diffY=Number(target.y)-Number(origin.y);
    const steps=Math.max(Math.abs(diffX),Math.abs(diffY));
    if(steps<1)return{fronts:[],cells:[],dx:0,dy:0};
    const distance=Math.hypot(diffX,diffY),dx=diffX/distance,dy=diffY/distance;
    const leftX=-dy,leftY=dx,blocked=new Set(),fronts=[],all=[],seen=new Set();
    let previous=new Map();
    for(let step=1;step<=steps;step++){
      const row=[],current=new Map();
      for(let lane=-2;lane<=2;lane++){
        if(blocked.has(lane))continue;
        const x=Math.round(Number(origin.x)+diffX*step/steps+leftX*lane);
        const y=Math.round(Number(origin.y)+diffY*step/steps+leftY*lane);
        const tile=tileAt(map,x,y),from=previous.get(lane)||tileAt(map,
          Math.round(Number(origin.x)+leftX*lane),Math.round(Number(origin.y)+leftY*lane))||
          tileAt(map,origin.x,origin.y);
        const barrier=tile&&globalThis.TacticalEngine?.isBlockedByObject?.(map,x,y);
        const highStep=tile&&from&&elevation(tile)>elevation(from)+Math.max(0,Number(surfaceRise||0));
        if(!tile||TERRAINS[tile.terrain]?.passable===false||barrier||highStep){blocked.add(lane);continue;}
        current.set(lane,tile);
        const key=`${x},${y}`;
        if(!seen.has(key)){seen.add(key);row.push({x,y});all.push(tile);}
      }
      if(row.length)fronts.push(row);
      previous=current;
      if(blocked.size===5)break;
    }
    return{fronts,cells:all,dx,dy};
  }
  function nextWhirlpoolId(state){state.whirlpoolSerial=Math.max(0,Number(state.whirlpoolSerial||0))+1;return`whirlpool-${state.whirlpoolSerial}`;}
  function whirlpoolGroups(map,state){
    const byId=new Map();
    for(const [k,list] of state?.effects?.entries?.()||[]){
      const effect=list.find(item=>item.type===EFFECT.WHIRLPOOL);if(!effect)continue;
      const [x,y]=k.split(",").map(Number),id=String(effect.vortexId||`${effect.centerX},${effect.centerY}`);
      if(!byId.has(id))byId.set(id,[]);byId.get(id).push({x,y,effect});
    }
    return[...byId.entries()].map(([vortexId,cells])=>({vortexId,cells}));
  }
  function whirlpoolFootprint(map,x,y,radius){
    const center=tileAt(map,x,y);if(!center||!HydrologyEngine.isWater(center))return[];
    const r=Math.max(1,Number(radius||2)),connected=HydrologyEngine.connectedWaterBody?.(map,x,y)||waterComponents(map).find(group=>group.some(tile=>tile===center))||[center];
    return connected.filter(tile=>Math.hypot(Number(tile.x)-Number(x),Number(tile.y)-Number(y))<=r+.001);
  }
  function createWhirlpool(state,map,x,y,{duration=2,radius=2,strength=2.4,pullDistance=1,submergeTurns=1,damage=10,sourceTeam=null,sourceUnitId=null,onlyEnemies=false}={}){
    if(!state?.effects||!map)return[];const center=tileAt(map,x,y);
    if(!center||!HydrologyEngine.isWater(center))return[{type:"WHIRLPOOL_FAILED",x,y,reason:"NOT_WATER"}];
    const vortexId=nextWhirlpoolId(state),r=Math.max(1,Number(radius||2));
    const cells=whirlpoolFootprint(map,x,y,radius).map(tile=>({x:Number(tile.x),y:Number(tile.y),depth:Number(waterDepth(tile)||0)}));
    if(!cells.length)return[{type:"WHIRLPOOL_FAILED",x,y,reason:"NO_CONNECTED_WATER"}];
    const avgDepth=cells.reduce((sum,cell)=>sum+cell.depth,0)/cells.length,depthFactor=Math.max(.65,Math.min(1.45,.72+avgDepth*.42)),resolvedStrength=Math.max(.5,Number(strength||2.4))*depthFactor,resolvedPull=Math.max(1,Math.min(3,Math.round(Number(pullDistance||1)+(resolvedStrength>=3.2?1:0))));
    for(const cell of cells)addEffect(state,cell.x,cell.y,{type:EFFECT.WHIRLPOOL,duration:Math.max(1,Number(duration||2)),vortexId,centerX:Number(x),centerY:Number(y),radius:r,strength:Number(resolvedStrength.toFixed(2)),pullDistance:resolvedPull,submergeTurns:Math.max(1,Number(submergeTurns||1)),damage:Math.max(0,Number(damage||0)),contactProfile:"WAVE_VOLUME",waterOnly:true,sourceTeam,sourceUnitId,onlyEnemies});
    const pulse={type:"WHIRLPOOL_PULSE",vortexId,centerX:Number(x),centerY:Number(y),cells:cells.map(({x,y})=>({x,y})),radius:r,strength:Number(resolvedStrength.toFixed(2)),pullDistance:resolvedPull,submergeTurns:Math.max(1,Number(submergeTurns||1)),damage:Math.max(0,Number(damage||0)),contactProfile:"WAVE_VOLUME",waterOnly:true,sourceTeam,sourceUnitId,onlyEnemies};
    return[{...pulse,type:"WHIRLPOOL_CREATED"},pulse];
  }
  function advanceWhirlpools(map,state,events=[]){
    for(const group of whirlpoolGroups(map,state)){
      const valid=[];let sample=null;
      for(const entry of group.cells){
        const tile=tileAt(map,entry.x,entry.y);if(!tile||!HydrologyEngine.isWater(tile)){removeEffect(state,entry.x,entry.y,EFFECT.WHIRLPOOL);continue;}
        valid.push({x:entry.x,y:entry.y});sample??=entry.effect;
      }
      if(!sample||!valid.length)continue;
      events.push({type:"WHIRLPOOL_PULSE",vortexId:group.vortexId,centerX:Number(sample.centerX),centerY:Number(sample.centerY),cells:valid,radius:Number(sample.radius||2),strength:Number(sample.strength||2.4),pullDistance:Number(sample.pullDistance||1),submergeTurns:Number(sample.submergeTurns||1),damage:Number(sample.damage||0),contactProfile:"WAVE_VOLUME",waterOnly:true,sourceTeam:sample.sourceTeam??null,sourceUnitId:sample.sourceUnitId??null,onlyEnemies:sample.onlyEnemies===true});
    }
    return events;
  }
  function hasMetalEquipment(unit){return EquipmentDatabase.equippedItems(unit?.character).some(item=>item?.material==="METAL"||item?.conductive===true||METAL_EQUIPMENT_IDS.has(item?.id));}
  function lightningRisk(map,unit,rules=WEATHER_RULES.THUNDERSTORM,state=null){if(!unit?.alive)return{weight:0,reasons:[]};let weight=1;const reasons=[];if(hasMetalEquipment(unit)){weight*=rules.metalWeight;reasons.push("METAL");}const material=environmentAt(map,unit.x,unit.y);if(material===ELEMENT.WATER||waterTornadoAt(state,unit.x,unit.y)){weight*=rules.waterWeight;reasons.push("WATER");}if(material===ELEMENT.GRASS||globalThis.SkillDatabase?.passiveList?.(unit.character?.passives)?.some(p=>Number(p.elementIgnition?.THUNDER)>0)){weight*=rules.treeWeight;reasons.push("TREE");}return{weight,reasons};}
  function rollWeatherEvent({map,state,units=[],random=Math.random}){if(!state||!hasThunder(state))return[];const rules=legacyWeatherRaw(state)===WEATHER.TYPHOON?WEATHER_RULES.TYPHOON:WEATHER_RULES.THUNDERSTORM,intensity=Math.max(.1,Number(thunderAt(state).intensity||1)),chance=Math.min(.85,rules.lightningChance*intensity);if(random()>=chance)return[];const candidates=units.filter(u=>u?.alive).map(unit=>({unit,...lightningRisk(map,unit,rules,state)})).filter(x=>x.weight>0);if(!candidates.length)return[];let roll=random()*candidates.reduce((n,x)=>n+x.weight,0),chosen=candidates[candidates.length-1];for(const candidate of candidates){roll-=candidate.weight;if(roll<=0){chosen=candidate;break;}}return[{type:"LIGHTNING_STRIKE",unit:chosen.unit,x:chosen.unit.x,y:chosen.unit.y,damage:rules.lightningDamage,riskReasons:chosen.reasons,weight:chosen.weight}];}
  function effectAt(state,x,y){return state?.effects?.get(key(x,y))||[];}
  function addEffect(state,x,y,effect){const k=key(x,y),list=state.effects.get(k)||[],same=list.find(e=>e.type===effect.type);if(same)Object.assign(same,effect);else list.push({...effect,x,y});state.effects.set(k,list);return same||list[list.length-1];}
  function removeEffect(state,x,y,type){const k=key(x,y),next=(state.effects.get(k)||[]).filter(e=>e.type!==type);if(next.length)state.effects.set(k,next);else state.effects.delete(k);}
  function destroyStoneObject(map,state,object){if(!object?.destructible)return false;object.destroyed=true;map.plantObservationRevision=Number(map.plantObservationRevision||0)+1;state.destroyedObjects.add(object.id);const tile=tileAt(map,object.x,object.y);if(tile&&object.breaksIntoTerrain)tile.terrain=object.breaksIntoTerrain;return true;}
  function isBurning(state,x,y){return effectAt(state,x,y).some(e=>e.type===EFFECT.BURNING||e.type===EFFECT.FIRE_TORNADO);}
  function isBoiling(state,x,y){return effectAt(state,x,y).some(e=>e.type===EFFECT.BOILING);}
  function waterTornadoAt(state,x,y){return effectAt(state,x,y).some(effect=>effect.type===EFFECT.TORNADO&&effect.element==="WATER");}
  function isConductive(map,state,x,y){return HydrologyEngine.isWater(tileAt(map,x,y))||waterTornadoAt(state,x,y);}
  function conductivePropagation(map,state,x,y,{power=ELECTRIC_CONDUCTION.BASE_POWER,maxDistance=ELECTRIC_CONDUCTION.MAX_DISTANCE}={}){
    const origin=tileAt(map,x,y);if(!origin||!isConductive(map,state,x,y))return[];
    const startPower=Math.max(0,Number(power||0));if(startPower<ELECTRIC_CONDUCTION.MIN_POWER)return[];
    const limit=Math.max(0,Math.floor(Number(maxDistance||0))),queue=[{tile:origin,distance:0,power:startPower}],best=new Map([[key(x,y),startPower]]),out=[];
    while(queue.length){
      const current=queue.shift();out.push(current);if(current.distance>=limit)continue;
      for(const[dx,dy]of DIRS){
        const next=tileAt(map,current.tile.x+dx,current.tile.y+dy);
        if(!next||!isConductive(map,state,next.x,next.y))continue;
        const depth=waterDepth(next),shallowLoss=waterTornadoAt(state,next.x,next.y)?0:
          depth<.25?ELECTRIC_CONDUCTION.SHALLOW_EXTRA_LOSS:depth<.55?ELECTRIC_CONDUCTION.SHALLOW_EXTRA_LOSS*.5:0;
        const nextPower=Math.max(0,current.power-ELECTRIC_CONDUCTION.STEP_LOSS-shallowLoss),nextDistance=current.distance+1,nk=key(next.x,next.y);
        if(nextPower<ELECTRIC_CONDUCTION.MIN_POWER||nextDistance>limit||nextPower<=Number(best.get(nk)||0)+1e-6)continue;
        best.set(nk,nextPower);queue.push({tile:next,distance:nextDistance,power:nextPower});
      }
    }
    return out.sort((a,b)=>a.distance-b.distance||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
  }
  function conductiveRegion(map,state,x,y,options={}){return conductivePropagation(map,state,x,y,options).map(entry=>entry.tile);}

  function addSteam(state,x,y,events,{duration=2,reason="HEAT"}={}){const existed=effectAt(state,x,y).some(e=>e.type===EFFECT.STEAM);addEffect(state,x,y,{type:EFFECT.STEAM,duration,visionBlock:true});if(!existed)events.push({type:"STEAM_CREATED",x,y,effect:EFFECT.STEAM,reason});}
  // Liquid water reaching an active molten surface becomes steam, not
  // a second standing/boiling lake at the same coordinates. Wet crust stays
  // with the lava solver; record real removed water in the normal ledger.
  function resolveMoltenWaterContact(map,state,events=[],tiles=map?.tiles||[]){
    if(!map?.tiles||!state||!map.volcano&&!map.spellLavaProtectedCells)return events;
    const edits=[];
    for(const tile of tiles){
      if(!(Number(tile?.lavaDepth)>0))continue;
      removeEffect(state,tile.x,tile.y,EFFECT.BOILING);
      if(!HydrologyEngine.isWater(tile))continue;
      // Natural volcanic reservoirs retain their authored contact behavior.
      // Finite spell lava is quenched against an equal volume of surface water
      // or thawed ice: a thin film cannot evaporate a deep lake for free.
      const finite=tile.spellMolten===true&&!!globalThis.MassFlowEngine?.coolSpellMoltenContact;
      const requested=finite?Math.min(Number(tile.lavaDepth),waterDepth(tile)):waterDepth(tile);
      if(Number(tile.iceThickness)>0){
        const melt=finite?Math.max(0,Math.min(Number(tile.iceThickness),requested-HydrologyEngine.liquidDepth(tile))):Number(tile.iceThickness);
        tile.iceThickness=Math.max(0,Number(tile.iceThickness)-melt);
        if(finite&&melt>0)events.push({type:"ICE_MELT",x:tile.x,y:tile.y,amount:melt,remaining:tile.iceThickness,source:"MOLTEN_CONTACT"});
        globalThis.ClimateEngine?.syncTileVisuals?.(state,tile);
      }
      const amount=removeWater(tile,requested,events);
      if(amount<=0)continue;
      events.push({type:"WATER_EVAPORATION",x:tile.x,y:tile.y,amount,waterDepth:waterDepth(tile),source:"MOLTEN_CONTACT"});
      addSteam(state,tile.x,tile.y,events,{reason:"MOLTEN_CONTACT"});
      if(finite)globalThis.MassFlowEngine.coolSpellMoltenContact(map,tile,amount,{events,edits});
    }
    if(edits.length)events.push(...HydrologyEngine.deformTerrainBatch(map,edits,{source:"MOLTEN_WATER_CONTACT"}));
    return events;
  }
  function heatWater(map,state,x,y,events=[]){
    const tile=tileAt(map,x,y);if(!HydrologyEngine.isWater(tile)||Number(tile.lavaDepth)>0)return false;
    const existing=effectAt(state,x,y).find(e=>e.type===EFFECT.BOILING),heat=Number(existing?.heat||0)+1;
    addEffect(state,x,y,{type:EFFECT.BOILING,duration:2,heat,damage:HAZARD.BOILING_DAMAGE,damageType:"FIRE"});addSteam(state,x,y,events,{duration:existing?2:1,reason:existing?"BOILING":"BOILING_START"});
    if(!existing){events.push({type:"WATER_BOILING",x,y,effect:EFFECT.BOILING,heat,waterDepth:waterDepth(tile)});return true;}
    const removed=removeWater(tile,1,events);events.push({type:"WATER_EVAPORATION",x,y,amount:removed,heat,waterDepth:waterDepth(tile)});HydrologyEngine.redistribute(map,{source:"EVAPORATION",events});
    if(!HydrologyEngine.isWater(tile)){removeEffect(state,x,y,EFFECT.BOILING);events.push({type:"WATER_BOILED_DRY",x,y});}return true;
  }
  function conductThunder(map,state,x,y,events=[],{damagedUnitIds=[],power=ELECTRIC_CONDUCTION.BASE_POWER,maxDistance=ELECTRIC_CONDUCTION.MAX_DISTANCE}={}){
    const propagation=conductivePropagation(map,state,x,y,{power,maxDistance}),hitRegistry=[...new Set(damagedUnitIds.map(String))];
    for(const entry of propagation){
      const damage=Math.max(8,Math.round(HAZARD.ELECTRIC_DAMAGE*entry.power)),tile=entry.tile;
      addEffect(state,tile.x,tile.y,{type:EFFECT.ELECTRIFIED,duration:1,damage,damageType:"THUNDER",
        contactProfile:waterTornadoAt(state,tile.x,tile.y)?"AIR_COLUMN":"WATER_VOLUME",
        damagedUnitIds:hitRegistry,origin:{x,y},conductionPower:entry.power,conductionDistance:entry.distance});
    }
    if(propagation.length)events.push({type:"ELECTRIC_CONDUCTION",x,y,effect:EFFECT.ELECTRIFIED,origin:{x,y},regionSize:propagation.length,maxDistance:Math.max(...propagation.map(entry=>entry.distance)),tiles:propagation.map(entry=>({x:entry.tile.x,y:entry.tile.y,distance:entry.distance,power:Number(entry.power.toFixed(3)),damage:Math.max(8,Math.round(HAZARD.ELECTRIC_DAMAGE*entry.power))}))});
    return propagation.map(entry=>entry.tile);
  }

  function apply({map,state,x,y,forces=[]}){
    const forceSet=new Set(forces),events=[],burningBefore=isBurning(state,x,y),steamBefore=effectAt(state,x,y).some(e=>e.type===EFFECT.STEAM),smokeBefore=effectAt(state,x,y).some(e=>e.type===EFFECT.SMOKE),stoneObjectBefore=objectAt(map,x,y);
    if((forceSet.has(FORCE.FIRE)||forceSet.has(FORCE.HEAVY_FIRE))&&globalThis.ClimateEngine)events.push(...ClimateEngine.applyHeat(map,state,x,y,{heavy:forceSet.has(FORCE.HEAVY_FIRE)}));
    if(forceSet.has(FORCE.IMPACT))events.push(...deformTerrain(map,x,y,{deltaElevation:-1,source:"IMPACT"}));
    if(globalThis.EnvironmentObjectEngine)EnvironmentObjectEngine.applyForces(map,x,y,[...forceSet],{events});
    const impactTile=tileAt(map,x,y);
    if(Number(impactTile?.lavaDepth)>0&&(forceSet.has(FORCE.FIRE)||forceSet.has(FORCE.HEAVY_FIRE)))
      resolveMoltenWaterContact(map,state,events,[impactTile]);
    const environment=environmentAt(map,x,y);
    if(forceSet.has(FORCE.WIND)&&steamBefore){removeEffect(state,x,y,EFFECT.STEAM);events.push({type:"STEAM_DISPERSED",x,y});}
    if(forceSet.has(FORCE.WIND)&&smokeBefore){removeEffect(state,x,y,EFFECT.SMOKE);events.push({type:"SMOKE_DISPERSED",x,y});}
    if(forceSet.has(FORCE.WIND)&&burningBefore)events.push(createTornado(state,x,y,{map,duration:2}));
    if(environment===ELEMENT.GRASS&&forceSet.has(FORCE.FIRE)){addEffect(state,x,y,{type:EFFECT.BURNING,duration:3,lightRadius:2,damage:HAZARD.BURNING_DAMAGE,damageType:"FIRE",fireIntensity:"NORMAL"});addSmoke(state,x,y,{intensity:.9,duration:3,source:"IGNITE"});events.push({type:"IGNITE",x,y,effect:EFFECT.BURNING});}
    if(environment===ELEMENT.GRASS&&forceSet.has(FORCE.HEAVY_FIRE)){addEffect(state,x,y,{type:EFFECT.BURNING,duration:3,lightRadius:2,damage:HAZARD.BURNING_DAMAGE,damageType:"FIRE",fireIntensity:"HEAVY"});addSmoke(state,x,y,{intensity:1.35,duration:3,source:"HEAVY_IGNITE"});events.push({type:"IGNITE",x,y,effect:EFFECT.BURNING});}
    if(environment===ELEMENT.WATER){if(forceSet.has(FORCE.HEAVY_FIRE)){removeEffect(state,x,y,EFFECT.BURNING);const waterTile=tileAt(map,x,y);if(globalThis.ClimateEngine?.isFrozen?.(waterTile))events.push({type:"ICE_HEATED",x,y,iceThickness:ClimateEngine.iceThickness(waterTile)});else heatWater(map,state,x,y,events);}else if(forceSet.has(FORCE.FIRE)){removeEffect(state,x,y,EFFECT.BURNING);events.push({type:"FIRE_EXTINGUISHED",x,y});}}
    if(forceSet.has(FORCE.THUNDER)&&isConductive(map,state,x,y))conductThunder(map,state,x,y,events);
    const terrainEnvironment=TERRAINS[tileAt(map,x,y)?.terrain]?.environment||ELEMENT.NONE;
    if((environment===ELEMENT.STONE||terrainEnvironment===ELEMENT.STONE||stoneObjectBefore?.environment===ELEMENT.STONE)&&forceSet.has(FORCE.EXPLOSION)){
      addEffect(state,x,y,{type:EFFECT.FRAGMENTS,duration:1,damageType:"PHYSICAL",radius:1});let destroyed=false;
      if(globalThis.EnvironmentObjectEngine)destroyed=events.some(e=>e.type==="ENV_OBJECT_DESTROYED"&&e.objectId===stoneObjectBefore?.id);else destroyed=destroyStoneObject(map,state,stoneObjectBefore);
      events.push({type:"STONE_FRAGMENT",x,y,effect:EFFECT.FRAGMENTS,destroyed,objectId:stoneObjectBefore?.id||null});
    }
    if(forceSet.has(FORCE.AVALANCHE_TRIGGER)&&globalThis.ClimateEngine?.triggerAvalanche)events.push(...ClimateEngine.triggerAvalanche(map,x,y,{strength:1.6,source:"AVALANCHE_TRIGGER",state}));
    if(globalThis.EnvironmentResolver){const disturbance=forceSet.has(FORCE.EXPLOSION)?1.25:forceSet.has(FORCE.IMPACT)?1:0;if(disturbance>0){events.push(...EnvironmentResolver.disturb(map,x,y,disturbance,{state,source:forceSet.has(FORCE.EXPLOSION)?"EXPLOSION":"IMPACT"}));events.push(...EnvironmentResolver.resolve(map,state,{source:"DISTURBANCE"}));}}
    recordDestroyedObjects(state,events);return events;
  }

  function createTornado(state,x,y,{map=null,duration=2,pushDistance=2,lift=3,damage=20,fireDamage=45,resistAxes={horizontal:false,vertical:true}}={}){
    const clusterId=nextTornadoClusterId(state),sourceTile=map?tileAt(map,x,y):null;
    const existing=effectAt(state,x,y).find(effect=>effect.type===EFFECT.TORNADO);
    const alreadyEntrained=Math.max(0,Number(existing?.entrainedWaterVolume||0));
    const water=HydrologyEngine.liquidDepth(sourceTile)>HydrologyEngine.EPSILON||alreadyEntrained>HydrologyEngine.EPSILON;
    const burning=!water&&isBurning(state,x,y),base={duration,clusterId,basePushDistance:pushDistance,baseLift:lift,baseDamage:damage,baseFireDamage:fireDamage,baseWindStrength:WIND_SCALE.TORNADO,windStrength:WIND_SCALE.TORNADO,pushDistance,lift,resistAxes:{...resistAxes},clusterSize:1,clusterStrength:1,carriedLogIds:[],carriedLogs:0,debrisDamage:0,visionBlock:false};
    if(water){
      const entrainedWaterVolume=alreadyEntrained+entrainTornadoWater(map,[{x,y}]);
      addEffect(state,x,y,{...base,type:EFFECT.TORNADO,element:"WATER",damage,damageType:"WATER",entrainedWaterVolume});
      return{type:"WATER_TORNADO_FORMED",clusterId,x,y,effect:EFFECT.TORNADO,clusterSize:1,entrainedWaterVolume};
    }
    if(burning){addEffect(state,x,y,{...base,type:EFFECT.FIRE_TORNADO,element:"FIRE",lightRadius:3,damage:fireDamage,damageType:"FIRE"});return{type:"FIRE_TORNADO_CREATED",clusterId,x,y,effect:EFFECT.FIRE_TORNADO};}
    addEffect(state,x,y,{...base,type:EFFECT.TORNADO,element:"AIR",damage,damageType:"PHYSICAL"});return{type:"TORNADO_CREATED",clusterId,x,y,effect:EFFECT.TORNADO};
  }
  function createTrap(state,x,y,{duration=4,damage=25,sourceTeam=null,sourceUnitId=null,name="陷阱"}={}){if(!state?.effects)return null;return addEffect(state,x,y,{type:EFFECT.TRAP,duration,damage:Math.max(0,Number(damage||0)),damageType:"PHYSICAL",sourceTeam,sourceUnitId,name,contactProfile:"SURFACE"});}
  function triggerTrap(state,x,y,unit){const trap=effectAt(state,x,y).find(effect=>effect.type===EFFECT.TRAP);if(!trap||!unit?.alive||trap.sourceTeam===unit.team)return null;removeEffect(state,x,y,EFFECT.TRAP);return{type:"TRAP_TRIGGERED",x,y,trap:{...trap},unitId:unit.id,damage:Math.max(0,Number(trap.damage||0))};}
  function pathInteraction({state,x,y,kind="UNIT"}={}){
    const effects=effectAt(state,x,y),tornado=effects.find(e=>e.type===EFFECT.FIRE_TORNADO)||effects.find(e=>e.type===EFFECT.TORNADO);if(!tornado||kind==="SPACE")return{interrupted:false,effects:[]};if(kind==="PROJECTILE")return{interrupted:false,effects:[{type:"WIND_FIELD",effect:tornado}]};
    const debrisDamage=Math.max(0,Number(tornado.debrisDamage||0));
    return{interrupted:true,effects:[{type:"FORCED_MOVE",effect:tornado,distance:Number(tornado.pushDistance||2),lift:Number(tornado.lift||0),resistAxes:tornado.resistAxes||{horizontal:false,vertical:true},damage:Number(tornado.damage||0)+debrisDamage,debrisDamage,element:String(tornado.element||"AIR").toUpperCase()}]};
  }
  function tick(state){for(const [k,list] of [...state.effects.entries()]){const next=[];for(const effect of list){if(effect.duration==null){next.push(effect);continue;}const updated={...effect,duration:effect.duration-1};if(updated.duration>0)next.push(updated);}if(next.length)state.effects.set(k,next);else state.effects.delete(k);}}
  function lightSources(state){const out=[];for(const list of state.effects.values())for(const effect of list)if(effect.lightRadius>0)out.push({x:effect.x,y:effect.y,radius:effect.lightRadius,source:effect.type});return out;}
  function illuminationBonus(state,x,y,sources=null){
    let bonus=0;
    for(const light of sources??lightSources(state)){
      const distance=Math.abs(light.x-x)+Math.abs(light.y-y);
      if(distance<=light.radius)bonus=Math.max(bonus,Math.min(2,light.radius-distance+1));
      if(bonus===2)return bonus;
    }
    return bonus;
  }
  function isLit(state,x,y){if(state.timeOfDay!=="NIGHT")return true;return lightSources(state).some(light=>Math.abs(light.x-x)+Math.abs(light.y-y)<=light.radius);}
  function effectVisionModifier(effects){
    if(effects.some(e=>e.type===EFFECT.SULFUR_GAS))return{blocked:true,dark:true,reason:"SULFUR_GAS"};
    if(effects.some(e=>e.type===EFFECT.STEAM))return{blocked:true,reason:"STEAM"};
    const smoke=effects.find(e=>e.type===EFFECT.SKILL_SMOKE)||effects.find(e=>e.type===EFFECT.SMOKE);
    if(smoke){const intensity=Math.max(0,Number(smoke.intensity||0));
    if(intensity>=.45)return{blocked:true,dark:true,reason:"SMOKE",intensity};return{blocked:false,dark:true,reason:"SMOKE",intensity};}
    return null;
  }
  // Atmospheric darkness changes visibility range but never blocks a ray.
  function localVisionBlocked(state,x,y){return !!effectVisionModifier(effectAt(state,x,y))?.blocked;}
  function visionModifier(state,x,y){
    const local=effectVisionModifier(effectAt(state,x,y));
    if(local)return local;
    if(isBlizzard(state))return{blocked:false,dark:true,reason:"BLIZZARD"};if(isFog(state))return{blocked:false,dark:true,reason:"FOG",intensity:Number(fogAt(state).intensity||1)};if(state.timeOfDay==="NIGHT"&&!isLit(state,x,y))return{blocked:false,dark:true,reason:"NIGHT"};return{blocked:false,dark:false,reason:null};}
  function visionRange(state,{nightVisionRange=null}={}){
    let range=Infinity;
    if(isBlizzard(state))range=Math.min(range,3);
    if(isFog(state))range=Math.min(range,Number(fogAt(state).intensity||1)>=1.5?3:4);
    if(state?.timeOfDay==="NIGHT"){
      const moonRange=normalizeMoonlight(state.moonlight)==="FULL"?5:normalizeMoonlight(state.moonlight)==="NONE"?3:4;
      const ambient=Math.max(moonRange,state.climate?.volcanicAtmosphere?VOLCANO.nightLight.ambientSight:0);
      const nightLimit=Number(nightVisionRange);
      range=Math.min(range,Number.isFinite(nightLimit)&&nightLimit>0?Math.max(ambient,nightLimit):ambient);
    }
    return range;
  }

  return{ELEMENT,FORCE,EFFECT,HAZARD,fireHeatReserve,rainAmount,addSteam,ELECTRIC_CONDUCTION,WEATHER,PRECIPITATION,CLIMATE_CHANNEL,WIND_DIRECTION,WIND_VECTORS,WIND_LABEL,WIND_SCALE,WIND_LEVELS,WEATHER_RULES,WEATHER_TURNS,MOONLIGHT,MOON_PHASES,MOON_PHASE_INTERVAL,normalizeMoonlight,moonPhaseState,moonExposure,setMoonPhase,moonPrayerPreview,prayMoon,DAY_NIGHT_INTERVAL,NATURAL_WEATHER_INTERVAL,NATURAL_TYPHOON_WEIGHT,naturalWeather,HYDROLOGY,create,setTimeOfDay,setMoonlight,setWeather,setClimateChannel,largeFireKeys,exchangeWaterFire,resolveStandingWaterFire,resolveMoltenWaterContact,waterImpact,applyClimatePreset,climateFromWeather,climateSnapshot,legacyWeather,initializeVolcano,normalizeWind,naturalWind,windDirection,windVector,windTier,windVisualStrength,windLabel,windAt,localWindAt,setWind,precipitationAt,fogAt,thunderAt,isFog,hasThunder,isRain,isSnow,isBlizzard,advanceEnvironmentTurn,advanceTornadoes,advanceWhirlpools,planTsunami,gasWindOffset,gasDriftCell,syncSkillSmoke,advanceSmoke,spreadFire,waterComponents,waterWindProfile,windDrivenWaterEvents,whirlpoolFootprint,createWhirlpool,lightningRisk,rollWeatherEvent,environmentAt,effectAt,isBurning,isBoiling,isConductive,conductivePropagation,conductiveRegion,conductThunder,elevation,waterDepth,fillCapacity,addWater,removeWater,deformTerrain,apply,createTornado,createTrap,triggerTrap,pathInteraction,applySulfurEndTurn,tick,lightSources,illuminationBonus,isLit,effectVisionModifier,localVisionBlocked,visionModifier,visionRange};
})();
globalThis.EnvironmentEngine=EnvironmentEngine;
