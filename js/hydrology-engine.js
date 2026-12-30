import {TerrainMaterial} from "./terrain-database.js";
const BED_MATERIALS=TerrainMaterial.bedMaterials;
export const HydrologyEngine=(()=>{
  "use strict";

  const WATERLINE=0;
  const RAIN_FILL_PER_EVENT=.06,HEAVY_RAIN_FILL_PER_EVENT=.12,STORM_RAIN_FILL_PER_EVENT=.16,NATURAL_WATER_DEPTH=1;
  const SOIL_SATURATION_CAPACITY=.45,SAND_SOIL_CAPACITY=.22,DRYING_PER_CLEAR_TURN=.10,SAND_DRYING_PER_CLEAR_TURN=.16,EVAPORATION_PER_CLEAR_TURN=.06;
  // Surface-water infiltration is a physical flux per environment turn, not an
  // unlimited "fill soil to capacity" operation every numerical solver iteration.
  // The previous implementation could run this absorption hundreds of times inside
  // one redistribute() call, so a perennial spring pulse was consumed by a chain of
  // dry tiles before any visible surface stream could survive.
  const PLAIN_INFILTRATION_PER_TURN=.018,FOREST_INFILTRATION_PER_TURN=.022,MUD_INFILTRATION_PER_TURN=.008,SAND_INFILTRATION_PER_TURN=.034;
  const EPSILON=.0001,FLOW_EPSILON=.0005,MAX_FLOW_ITERATIONS=256,MAX_DRAIN_CYCLES=64,FLOW_RELAXATION=.5;
  // discharge is a river flow rate. This scale converts one discharge unit
  // into tile-volume per environment turn for budget/diagnostic accounting.
  const DISCHARGE_VOLUME_PER_TURN=.06,DEFAULT_SOURCE_DISCHARGE=1,MAX_BASE_FLOW_SPEED=3.2;
  const INITIAL_SOURCE_SETTLE_MAX_TURNS=64,INITIAL_SOURCE_SETTLE_STABLE_TURNS=3,INITIAL_SOURCE_SETTLE_STEP_TURNS=4;
  // An authored generated stream uses one actual transport step per settle turn.
  const GENERATED_RIVER_SETTLE_MAX_TURNS=192;
  const MIN_CHANNEL_CAPACITY_FACTOR=1.15,MAX_CHANNEL_CAPACITY_FACTOR=3.5;
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1]],FLOW_DIRS=[[1,0],[0,1]],key=(x,y)=>`${x},${y}`;
  const edgeDirectionId=(dx,dy)=>dx===1&&dy===0?"E":dx===-1&&dy===0?"W":dx===0&&dy===1?"S":dx===0&&dy===-1?"N":null;
  const compareTileOrder=(a,b)=>Number(a?.y||0)-Number(b?.y||0)||Number(a?.x||0)-Number(b?.x||0);

  const elevation=t=>Number(t?.elevation||0);
  const waterDepth=t=>Math.max(0,Number(t?.waterDepth||0));
  // iceThickness is the immobile part of the SAME existing water column.
  // Unlike visual snowDepth, it is not an additional independent water source.
  const frozenDepth=t=>Math.min(waterDepth(t),Math.max(0,Number(t?.iceThickness||0)));
  const liquidDepth=t=>Math.max(0,waterDepth(t)-frozenDepth(t));
  const waterSurfaceZ=t=>waterDepth(t)>EPSILON?elevation(t)+waterDepth(t):null;
  const isWater=t=>!!t&&waterDepth(t)>EPSILON;
  const canHoldWater=t=>!!t&&t.terrain!=="WALL";
  const clean=value=>Math.max(0,Math.round(Number(value||0)*10000)/10000);
  const roundSigned=value=>Math.round(Number(value||0)*10000)/10000;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value||0)));
  const baseTerrain=t=>TerrainMaterial.baseTerrain(t);
  // Preserve the existing effective bed coefficients. Gravel/silt previously
  // used the ordinary soil reservoir; no independent porosity calibration
  // exists. Area-weight that reservoir, rather than inventing one.
  const bedCapacity=Object.freeze({ROCK:0,GRAVEL:SOIL_SATURATION_CAPACITY,SILT:SOIL_SATURATION_CAPACITY,SOIL:SOIL_SATURATION_CAPACITY,SAND:SAND_SOIL_CAPACITY});
  const bedInfiltration=Object.freeze({ROCK:0,GRAVEL:.006,SILT:.013,SOIL:PLAIN_INFILTRATION_PER_TURN,SAND:SAND_INFILTRATION_PER_TURN});
  const weightedBed=(mix,v)=>(mix.ROCK||0)*v.ROCK+(mix.GRAVEL||0)*v.GRAVEL+(mix.SILT||0)*v.SILT+(mix.SOIL||0)*v.SOIL+(mix.SAND||0)*v.SAND;
  const soilCapacity=t=>{const bed=TerrainMaterial.bedComposition(t);return bed?clean(weightedBed(bed,bedCapacity)):TerrainMaterial.of(t)==="SAND"?SAND_SOIL_CAPACITY:SOIL_SATURATION_CAPACITY;};
  const soilMoisture=t=>hasSoil(t)?clamp(t?.soilMoisture??(t?.terrain==="MUD"?soilCapacity(t):0),0,soilCapacity(t)):0;
  const hasSoil=t=>TerrainMaterial.hasSoil(t);
  const infiltrationRate=t=>{
    if(!hasSoil(t))return 0;
    // Geological substrate is hydrology data, independent of the visible
    // MixMaterial and the WATER/dryTerrain presentation toggle.
    const bed=TerrainMaterial.bedComposition(t);
    if(bed)return weightedBed(bed,bedInfiltration);
    if(TerrainMaterial.of(t)==="SAND")return SAND_INFILTRATION_PER_TURN;
    switch(baseTerrain(t)){
      case "SAND":return SAND_INFILTRATION_PER_TURN;
      case "FOREST":return FOREST_INFILTRATION_PER_TURN;
      case "MUD":return MUD_INFILTRATION_PER_TURN;
      case "PLAIN":return PLAIN_INFILTRATION_PER_TURN;
      default:return PLAIN_INFILTRATION_PER_TURN;
    }
  };
  // Canonical suspended solid volume. Legacy saves are migrated from their
  // concentration once; waterTurbidity remains the derived optical value.
  const sedimentMass=t=>Math.max(0,Number(t?.suspendedSediment??(waterDepth(t)*clamp(t?.waterTurbidity||0,0,1)))||0);
  const turbidity=t=>waterDepth(t)>EPSILON?clamp(sedimentMass(t)/waterDepth(t),0,1):0;
  function setSediment(tile,mass){
    const amount=Math.max(0,Number(mass)||0);
    if(amount>0||tile.suspendedSediment!=null)tile.suspendedSediment=amount;
    tile.waterTurbidity=waterDepth(tile)>EPSILON?clamp(amount/waterDepth(tile),0,1):0;
  }
  function captureSediment(tile){const m=sedimentMass(tile);if(m>0||tile.suspendedSediment!=null)tile.suspendedSediment=m;return m;}
  function suspendSediment(tile,requested,events=[],source="MASS_FLOW",material="SOIL"){
    if(!tile||liquidDepth(tile)<=EPSILON)return 0;
    const prior=sedimentMass(tile),amount=Math.floor(Math.max(0,Math.min(Number(requested)||0,liquidDepth(tile)-prior))*10000+1e-7)/10000;
    if(!amount)return 0;
    setSediment(tile,prior+amount);
    events.push({type:"WATER_TURBIDITY_CHANGED",x:tile.x,y:tile.y,turbidity:tile.waterTurbidity,suspended:amount,material,source});return amount;
  }
  // The previous per-turn concentration loss now becomes actual bed volume.
  // Use the existing rate supplied by EnvironmentResolver; no new decay rate.
  function settleSediment(tile,rate,events=[],source="SEDIMENT_SETTLEMENT"){
    const prior=sedimentMass(tile);if(prior<=0)return 0;
    const depth=waterDepth(tile),requested=depth<=EPSILON?prior:Math.min(prior,Math.max(prior-depth,depth*Math.max(0,Number(rate)||0)));
    const before=elevation(tile),amount=Math.floor(requested*10000+1e-7)/10000;
    if(!amount)return 0;
    tile.elevation=roundSigned(before+amount);setSediment(tile,prior-amount);
    tile.sedimentDeposit=clean(Number(tile.sedimentDeposit||0)+amount);
    // A new fine-grained bed coating uses the existing soil-deposition
    // material transition threshold. A small deposit is not an entire rock bed.
    if(tile.sedimentDeposit>=.14){
      if(TerrainMaterial.bedComposition(tile))setGroundMaterial(tile,"SILT",events,source);
      else if(!TerrainMaterial.hasSoil(tile))setGroundMaterial(tile,"SOIL",events,source);
    }
    events.push({type:"ELEVATION_CHANGED",x:tile.x,y:tile.y,from:before,to:tile.elevation,deltaElevation:amount,erosion:0,deposit:amount,source,material:"SOIL"});
    events.push({type:"SEDIMENT_SETTLED",x:tile.x,y:tile.y,amount,turbidity:tile.waterTurbidity,source});
    return amount;
  }
  function remobilizeSediment(map,edgeNet,volumeScale,events){
    if(!(map.tiles||[]).some(t=>Number(t.sedimentDeposit||0)>EPSILON))return;
    const outgoing=new Map();
    for(const edge of edgeNet.values()){
      if(Math.abs(edge.net)<=EPSILON||edge.maxHead<=EPSILON)continue;
      const from=edge.net>0?edge.first:edge.second,k=key(from.x,from.y);
      outgoing.set(k,Number(outgoing.get(k)||0)+Math.abs(edge.net));
    }
    for(const tile of map.tiles||[]){
      const loose=Math.max(0,Number(tile.sedimentDeposit||0));if(loose<=EPSILON||liquidDepth(tile)<=EPSILON)continue;
      // Generated-river throughflow is measured separately from lake/land D
      // transfers. Use its actual outflow, not potential discharge capacity.
      const river=map.hydrology?.generatedRiverProfile===true&&tile.river===true?Math.max(0,Number(tile.hydrologyMeasuredOutflowRate||0))*volumeScale:0;
      const moved=Number(outgoing.get(key(tile.x,tile.y))||0)+river;
      if(moved<=EPSILON)continue;
      const portion=moved/(liquidDepth(tile)+moved),before=elevation(tile);
      const amount=suspendSediment(tile,loose*portion,events,"SEDIMENT_REENTRAINMENT","SOIL");if(!amount)continue;
      tile.sedimentDeposit=clean(Math.max(0,loose-amount));tile.elevation=roundSigned(before-amount);sync(tile,events);
      events.push({type:"ELEVATION_CHANGED",x:tile.x,y:tile.y,from:before,to:tile.elevation,deltaElevation:-amount,erosion:amount,deposit:0,source:"SEDIMENT_REENTRAINMENT",material:"SOIL"});
      events.push({type:"SEDIMENT_REENTRAINED",x:tile.x,y:tile.y,amount,source:"SEDIMENT_REENTRAINMENT"});
    }
  }
  function exportSediment(tile,amount,events,source){
    const prior=sedimentMass(tile),depth=waterDepth(tile),removed=depth>EPSILON?prior*Math.min(1,amount/depth):0;
    if(removed>0){setSediment(tile,prior-removed);events.push({type:"SEDIMENT_DRAINED_OFF_MAP",x:tile.x,y:tile.y,amount:removed,source});}
  }


  function tileAt(map,x,y){return map?.tiles?.find(t=>t.x===x&&t.y===y)||null}
  function surfaceWaterVolume(map){return(map?.tiles||[]).reduce((sum,t)=>sum+waterDepth(t),0)}
  function soilWaterVolume(map){return(map?.tiles||[]).reduce((sum,t)=>sum+(hasSoil(t)?soilMoisture(t):0),0)}
  function totalWater(map){return surfaceWaterVolume(map)+soilWaterVolume(map)}
  function waterInventory(map,environmentState=null){
    const tiles=map?.tiles||[];
    let surface=0,soil=0,snow=0,iceLocked=0;
    for(const tile of tiles){surface+=waterDepth(tile);if(hasSoil(tile))soil+=soilMoisture(tile);
      snow+=Math.max(0,Number(tile.snowWaterEquivalent??tile.snowDepth??0));iceLocked+=frozenDepth(tile);}
    // Water lifted by a vortex remains physical water, not a sink or a
    // second copy of the tile's D. Read the existing environment effect store.
    let tornadoWater=0;
    for(const effects of environmentState?.effects?.values?.()||[])
      for(const effect of effects)if(effect.type==="TORNADO"||effect.type==="FIRE_TORNADO")
        tornadoWater+=Math.max(0,Number(effect.entrainedWaterVolume)||0);
    return{surface,soil,snowWaterEquivalent:snow,iceLocked,tornadoWater,total:surface+soil+snow+tornadoWater,
      // Liquid water is surface minus frozen, not surface PLUS ice.
      surfaceLiquid:surface-iceLocked};
  }

  function sourceFedWaterKeys(map){
    const tiles=map?.tiles||[],by=new Map(tiles.map(t=>[key(t.x,t.y),t])),seen=new Set(),q=[];
    // Only real hydrology sources seed a permanent water network.
    // `river:true` describes channel topology; it is not itself an infinite source.
    for(const tile of tiles)if(tile?.hydrologySource===true)q.push(tile);
    while(q.length){
      const t=q.shift(),k=key(t.x,t.y);if(seen.has(k))continue;
      const source=t?.hydrologySource===true;
      if(!source&&!isWater(t))continue;
      seen.add(k);
      for(const[dx,dy]of DIRS){
        const n=by.get(key(t.x+dx,t.y+dy));if(!n||seen.has(key(n.x,n.y)))continue;
        if(isWater(n)||n.hydrologySource===true)q.push(n);
      }
    }
    return seen;
  }

  function riverComponents(map){
    const rivers=(map?.tiles||[]).filter(tile=>tile?.river===true);
    const by=new Map(rivers.map(tile=>[key(tile.x,tile.y),tile])),remaining=new Set(by.keys()),out=[];
    while(remaining.size){
      const first=remaining.values().next().value;
      remaining.delete(first);
      const q=[by.get(first)],component=[];
      while(q.length){
        const tile=q.shift();
        if(!tile)continue;
        component.push(tile);
        for(const[dx,dy]of DIRS){
          const k=key(tile.x+dx,tile.y+dy);
          if(!remaining.has(k))continue;
          remaining.delete(k);
          q.push(by.get(k));
        }
      }
      if(component.length)out.push(component);
    }
    return out;
  }

  function riverPrincipalVector(component){
    let sx=0,sy=0;
    for(const tile of component){
      sx+=Number(tile?.flowX||0);
      sy+=Number(tile?.flowY||0);
    }
    const length=Math.hypot(sx,sy);
    if(length>EPSILON)return{x:sx/length,y:sy/length};

    const xs=component.map(tile=>Number(tile.x||0)),ys=component.map(tile=>Number(tile.y||0));
    const spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys);
    return spanY>=spanX?{x:0,y:1}:{x:1,y:0};
  }

  function riverNeighbors(tile,by){
    const out=[];
    for(const[dx,dy]of DIRS){
      const neighbor=by.get(key(tile.x+dx,tile.y+dy));
      if(neighbor)out.push(neighbor);
    }
    return out;
  }

  function normalizeRiverComponent(component){
    if(!component.length)return null;
    const by=new Map(component.map(tile=>[key(tile.x,tile.y),tile]));
    const vector=riverPrincipalVector(component);
    const project=tile=>Number(tile.x||0)*vector.x+Number(tile.y||0)*vector.y;
    const leaves=component.filter(tile=>riverNeighbors(tile,by).length<=1);

    let drains=component.filter(tile=>tile?.hydrologyDrain===true);
    if(!drains.length){
      const pool=leaves.length?leaves:component;
      const maxProjection=Math.max(...pool.map(project));
      drains=pool.filter(tile=>Math.abs(project(tile)-maxProjection)<=EPSILON);
    }

    const drainKeys=new Set(drains.map(tile=>key(tile.x,tile.y)));
    const sources=component.filter(tile=>tile?.hydrologySource===true&&!drainKeys.has(key(tile.x,tile.y)));

    // Sources are explicit physical inputs (OFF_MAP_SOURCE / SPRING_SOURCE).
    // River geometry is never allowed to promote an upstream leaf into a source.
    // Rebuild source/drain markers deterministically from those formal inputs.
    for(const tile of component){
      tile.hydrologySource=false;
      tile.hydrologyDrain=false;
    }
    for(const tile of sources)tile.hydrologySource=true;
    for(const tile of drains)tile.hydrologyDrain=true;

    // Graph distance to the nearest outlet defines downstream topology.
    const distance=new Map(),q=[];
    for(const tile of drains){
      const k=key(tile.x,tile.y);
      if(distance.has(k))continue;
      distance.set(k,0);
      q.push(tile);
    }
    while(q.length){
      const tile=q.shift(),d=distance.get(key(tile.x,tile.y))||0;
      for(const neighbor of riverNeighbors(tile,by)){
        const k=key(neighbor.x,neighbor.y);
        if(distance.has(k))continue;
        distance.set(k,d+1);
        q.push(neighbor);
      }
    }

    const maxDistance=Math.max(1,...distance.values());
    // Gentle river grade: enough to establish one-way flow, but not an artificial
    // waterfall every tile. The whole river rises only ~0.2–0.45 elevation units.
    const totalRise=clamp(maxDistance*.025,.20,.45);
    const step=totalRise/maxDistance;

    const currentOutletSurfaces=drains
      .map(tile=>waterSurfaceZ(tile))
      .filter(value=>value!=null&&Number.isFinite(value));
    const outletSurface=currentOutletSurfaces.length?Math.min(...currentOutletSurfaces):WATERLINE;

    for(const tile of component){
      const d=Number(distance.get(key(tile.x,tile.y))||0);
      const surface=roundSigned(outletSurface+d*step);

      // A ford is shallow because its river bed rises toward the water surface.
      // The water surface itself never gets lifted above the upstream/downstream profile.
      const depth=tile.ford===true?.35:Math.max(.75,Math.min(2,waterDepth(tile)||NATURAL_WATER_DEPTH));
      tile.waterDepth=clean(depth);
      tile.elevation=roundSigned(surface-depth);
      tile.waterSurfaceZ=surface;
      tile.terrain="WATER";
      tile.dryTerrain??="PLAIN";
      tile.river=true;

      if(tile.hydrologyDrain===true){
        tile.flowX=0;tile.flowY=0;
      }else{
        const here=d;
        const downstream=riverNeighbors(tile,by)
          .filter(n=>Number(distance.get(key(n.x,n.y)))<here)
          .sort((a,b)=>
            Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y)))||
            project(b)-project(a)
          )[0]||null;
        tile.flowX=downstream?Math.sign(downstream.x-tile.x):0;
        tile.flowY=downstream?Math.sign(downstream.y-tile.y):0;
      }

    }

    // ----- Discharge conservation ------------------------------------------------
    // Each source contributes a real inflow rate. Rates are accumulated downstream;
    // therefore a confluence carries the sum of its tributaries.
    const sourceRates=new Map();
    for(const source of sources){
      const explicit=Number(
        source.hydrologySourceInflow ??
        source.sourceInflow ??
        source.baseDischarge ??
        source.discharge ??
        DEFAULT_SOURCE_DISCHARGE
      );
      const rate=Math.max(.05,Number.isFinite(explicit)?explicit:DEFAULT_SOURCE_DISCHARGE);
      sourceRates.set(key(source.x,source.y),rate);
      source.hydrologySourceInflow=clean(rate);
    }

    const accumulated=new Map(component.map(tile=>[key(tile.x,tile.y),0]));
    const ordered=[...component].sort((a,b)=>
      Number(distance.get(key(b.x,b.y))||0)-Number(distance.get(key(a.x,a.y))||0)||
      a.y-b.y||a.x-b.x
    );

    for(const tile of ordered){
      const k=key(tile.x,tile.y);
      let rate=Number(accumulated.get(k)||0)+Number(sourceRates.get(k)||0);
      rate=Math.max(0,rate);

      tile.baseDischarge=clean(rate);
      tile.discharge=tile.baseDischarge;
      tile.hydrologyInflowRate=tile.baseDischarge;

      if(tile.hydrologyDrain===true){
        tile.hydrologyOutflowRate=tile.baseDischarge;
      }else{
        const here=Number(distance.get(k)||0);
        const downstream=riverNeighbors(tile,by)
          .filter(n=>Number(distance.get(key(n.x,n.y)))<here)
          .sort((a,b)=>
            Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y)))||
            project(b)-project(a)
          )[0]||null;

        tile.hydrologyOutflowRate=tile.baseDischarge;
        if(downstream){
          const dk=key(downstream.x,downstream.y);
          accumulated.set(dk,Number(accumulated.get(dk)||0)+tile.baseDischarge);
          tile.flowX=Math.sign(downstream.x-tile.x);
          tile.flowY=Math.sign(downstream.y-tile.y);
        }
      }

      // Q = A * v (width is one tile here). A shallower ford keeps the same Q,
      // so its velocity increases instead of losing 20% of its water.
      const hydraulicDepth=Math.max(.20,waterDepth(tile));
      const baseSpeed=.62*(tile.baseDischarge||0)/hydraulicDepth;
      tile.baseFlowSpeed=clean(clamp(baseSpeed,.18,MAX_BASE_FLOW_SPEED));
      tile.flowSpeed=tile.baseFlowSpeed;
    }

    const sourceBaseInflow=clean([...sourceRates.values()].reduce((sum,value)=>sum+value,0));
    const outletBaseOutflow=clean(drains.reduce((sum,tile)=>sum+Number(tile.baseDischarge||0),0));

    return{
      tiles:component.length,
      sources:sources.map(tile=>({x:tile.x,y:tile.y,inflow:Number(tile.hydrologySourceInflow||0)})),
      drains:drains.map(tile=>({x:tile.x,y:tile.y,outflow:Number(tile.baseDischarge||0)})),
      maxDistance,
      outletSurface,
      sourceRise:totalRise,
      sourceBaseInflow,
      outletBaseOutflow,
      conservationDelta:clean(sourceBaseInflow-outletBaseOutflow)
    };
  }

  function normalizeRiverNetwork(map){
    if(!map?.tiles?.length||map?.hydrology?.preserveRiverProfile===true)return[];
    return riverComponents(map).map(normalizeRiverComponent).filter(Boolean);
  }

  function isBoundaryTile(map,tile){
    if(!map||!tile)return false;
    return tile.x===0||tile.y===0||tile.x===Number(map.width||0)-1||tile.y===Number(map.height||0)-1;
  }

  // A hydrologyDrain marker can terminate the *routing graph* without opening
  // an off-map hole. Only an authored drain or a real map-edge mouth can
  // remove stored water. Internal river termini are legitimate closed basins.
  function isPhysicalOutlet(map,tile){
    if(!tile)return false;
    if(tile.drain===true)return true;
    if(tile.river===true)return tile.hydrologyDrain===true&&isBoundaryTile(map,tile);
    return (map?.hydrology?.openBoundary===true||map?.generated===true)&&isBoundaryTile(map,tile);
  }

  // Terrain-grade access to the existing physical outlets; this does not
  // invent channel capacity, lower a rim or bypass the river solver. Minimax
  // spill height gives each tile the lowest terrain saddle on any outlet path.
  function outletSpillAudit(map){
    const tiles=(map?.tiles||[]).filter(canHoldWater);
    const by=new Map(tiles.map(tile=>[key(tile.x,tile.y),tile]));
    const saddle=new Map(),frontier=[];
    const push=entry=>{let i=frontier.length;frontier.push(entry);
      while(i>0){const parent=(i-1)>>1;
        if(frontier[parent].level<=entry.level)break;
        frontier[i]=frontier[parent];i=parent;
      }frontier[i]=entry;};
    const pop=()=>{const head=frontier[0],tail=frontier.pop();
      if(frontier.length){let i=0;
        while(i*2+1<frontier.length){let j=i*2+1;
          if(j+1<frontier.length&&frontier[j+1].level<frontier[j].level)j++;
          if(frontier[j].level>=tail.level)break;
          frontier[i]=frontier[j];i=j;
        }frontier[i]=tail;
      }return head;};
    const outlets=tiles.filter(tile=>isPhysicalOutlet(map,tile));
    for(const tile of outlets){const k=key(tile.x,tile.y),level=elevation(tile);
      saddle.set(k,level);push({tile,level});}
    // One environment-turn audit, not a per-frame renderer or a new flow solver.
    // A heap retains exact minimax Dijkstra ordering without resorting the
    // full frontier on every square of an XLARGE battlefield.
    while(frontier.length){
      const {tile,level}=pop(),k=key(tile.x,tile.y);
      if(level!==saddle.get(k))continue;
      for(const [dx,dy] of DIRS){
        const neighbor=by.get(key(tile.x+dx,tile.y+dy));if(!neighbor)continue;
        const nk=key(neighbor.x,neighbor.y),next=Math.max(level,elevation(neighbor));
        if(next>=Number(saddle.get(nk)??Infinity))continue;
        saddle.set(nk,next);push({tile:neighbor,level:next});
      }
    }
    let wetTiles=0,terrainAccessibleWetTiles=0,belowSillWetTiles=0,
      closedBasinWetTiles=0,liquidAccessible=0,liquidBelowSill=0,liquidNoRoute=0;
    for(const tile of tiles){
      const liquid=liquidDepth(tile);if(liquid<=EPSILON)continue;
      wetTiles++;
      const level=saddle.get(key(tile.x,tile.y));
      if(level===undefined){closedBasinWetTiles++;liquidNoRoute+=liquid;continue;}
      if(waterSurfaceZ(tile)+EPSILON>=level){terrainAccessibleWetTiles++;liquidAccessible+=liquid;}
      else{belowSillWetTiles++;liquidBelowSill+=liquid;}
    }
    return{physicalOutlets:outlets.length,
      interiorTerminalNodes:tiles.filter(tile=>tile.river===true&&tile.hydrologyDrain===true&&!isPhysicalOutlet(map,tile)).length,
      wetTiles,terrainAccessibleWetTiles,belowSillWetTiles,closedBasinWetTiles,
      liquidAccessible:clean(liquidAccessible),liquidBelowSill:clean(liquidBelowSill),liquidNoRoute:clean(liquidNoRoute),
      // The static saddle is necessary, NOT sufficient: river bank openings,
      // channel capacity, remaining flow head and ice still constrain drainage.
      scope:"TERRAIN_SADDLE_POTENTIAL_NOT_INSTANT_FLOW"};
  }

  function outletProfile(map,tile,by=null){
    if(!map||!tile)return null;
    const tiles=map.tiles||[];
    const lookup=by||new Map(tiles.map(entry=>[key(entry.x,entry.y),entry]));
    const boundary=isBoundaryTile(map,tile);
    const explicit=tile.hydrologyDrain===true||tile.drain===true;
    if(!boundary&&!explicit)return null;

    const width=Math.max(1,Number(map.width||0)),height=Math.max(1,Number(map.height||0));
    const exits=[];
    if(tile.x===0)exits.push({dx:-1,dy:0,tx:0,ty:1});
    if(tile.x===width-1)exits.push({dx:1,dy:0,tx:0,ty:1});
    if(tile.y===0)exits.push({dx:0,dy:-1,tx:1,ty:0});
    if(tile.y===height-1)exits.push({dx:0,dy:1,tx:1,ty:0});

    const naturalBase=Number(tile.hydrologyChannelBaseElevation??tile.elevation??0);
    const riverNeighborsList=DIRS
      .map(([dx,dy])=>lookup.get(key(tile.x+dx,tile.y+dy)))
      .filter(neighbor=>neighbor?.river===true&&neighbor!==tile);
    const inward=[];
    for(const exit of exits){
      const neighbor=lookup.get(key(tile.x-exit.dx,tile.y-exit.dy));
      if(neighbor)inward.push(neighbor);
    }
    const approachTiles=riverNeighborsList.length?riverNeighborsList:inward;
    const approachBase=approachTiles.length
      ?approachTiles.reduce((sum,neighbor)=>sum+Number(neighbor.hydrologyChannelBaseElevation??neighbor.elevation??0),0)/approachTiles.length
      :naturalBase;
    const approachSlope=roundSigned(approachBase-naturalBase);

    const tangentKeys=new Set([key(tile.x,tile.y)]);
    for(const exit of exits){
      for(const sign of [-1,1]){
        const tx=tile.x+exit.tx*sign,ty=tile.y+exit.ty*sign;
        const neighbor=lookup.get(key(tx,ty));
        if(!neighbor||!isBoundaryTile(map,neighbor)||neighbor.terrain==="WALL")continue;
        const neighborBase=Number(neighbor.hydrologyChannelBaseElevation??neighbor.elevation??0);
        if(neighborBase<=naturalBase+.5)tangentKeys.add(key(tx,ty));
      }
    }
    const openWidth=Math.max(1,tangentKeys.size);
    const widthFactor=clamp(openWidth/3,.25,1);
    const downhillFactor=clamp(.45+Math.max(0,approachSlope)*.55,.25,1);
    const adverseFactor=1/(1+Math.max(0,-approachSlope)*1.5);
    const blockers=DIRS.reduce((count,[dx,dy])=>{
      const neighbor=lookup.get(key(tile.x+dx,tile.y+dy));
      if(!neighbor)return count;
      const neighborBase=Number(neighbor.hydrologyChannelBaseElevation??neighbor.elevation??0);
      return count+(neighbor.terrain==="WALL"||neighborBase>naturalBase+1?1:0);
    },0);
    const obstructionFactor=clamp(1-blockers*.18,.35,1);
    const efficiency=clamp(widthFactor*downhillFactor*adverseFactor*obstructionFactor,.06,1);
    const surface=waterSurfaceZ(tile)??naturalBase;
    const head=Math.max(0,Number(surface)-Number(tile.elevation||0));

    return{
      boundary,
      explicit,
      exitFaces:Math.max(1,exits.length),
      openWidth,
      naturalBase:roundSigned(naturalBase),
      approachBase:roundSigned(approachBase),
      approachSlope,
      efficiency:roundSigned(efficiency),
      head:clean(head)
    };
  }

  function refreshOutletHydraulics(map){
    const tiles=map?.tiles||[],by=new Map(tiles.map(tile=>[key(tile.x,tile.y),tile]));
    for(const tile of tiles){
      if(!(tile?.hydrologyDrain===true||tile?.drain===true||isBoundaryTile(map,tile)))continue;
      const profile=outletProfile(map,tile,by);if(!profile)continue;
      tile.outletEfficiency=profile.efficiency;
      tile.outletApproachSlope=profile.approachSlope;
      tile.outletOpenWidth=profile.openWidth;
      tile.outletExitFaces=profile.exitFaces;
      if(tile.river===true&&tile.hydrologyDrain===true){
        const baseQ=Math.max(.05,Number(tile.baseDischarge||DEFAULT_SOURCE_DISCHARGE));
        const rawCapacity=Math.max(baseQ,Number(tile.channelCapacity||baseQ));
        const extraCapacity=Math.max(0,rawCapacity-baseQ);
        const bankElevation=Number(tile.channelBankElevation);
        const stageHead=Number.isFinite(bankElevation)&&waterSurfaceZ(tile)!=null
          ?Math.max(0,Number(waterSurfaceZ(tile))-bankElevation)
          :0;
        const headBoost=clamp(1+stageHead,1,1.5);
        const usableExtra=extraCapacity*clamp(profile.efficiency*headBoost,0,1);
        // An explicitly authored drain opening may be smaller than the
        // catchment's design Q. Never let the inherited baseDischarge erase
        // a real, narrower outlet (including a fully blocked one).
        const explicitLimit=tile.drainCapacity==null?NaN:Number(tile.drainCapacity);
        tile.outletEffectiveCapacity=clean(Number.isFinite(explicitLimit)
          ?Math.min(baseQ+usableExtra,Math.max(0,explicitLimit)):baseQ+usableExtra);
      }
    }
    return tiles.filter(tile=>tile?.hydrologyDrain===true||tile?.drain===true||isBoundaryTile(map,tile));
  }

  function boundaryDrainBudget(map,tile,fed,by,volumeScale=DISCHARGE_VOLUME_PER_TURN){
    const profile=outletProfile(map,tile,by);if(!profile)return 0;
    const floor=protectedDepth(tile,fed);
    const head=Math.max(0,waterDepth(tile)-floor);
    if(head<=EPSILON)return 0;
    if(tile.drain===true&&Number.isFinite(Number(tile.drainCapacity))){
      return clean(Math.max(0,Number(tile.drainCapacity))*Math.max(0,Number(volumeScale||0)));
    }
    // Broad-crested outlet approximation. Terrain controls width and efficiency;
    // the available hydraulic head controls how much can leave this turn.
    const rate=profile.openWidth*Math.pow(head,1.5)*profile.efficiency;
    return clean(rate*Math.max(0,Number(volumeScale||0)));
  }

  // Solve the existing outlet rating against the remaining water head:
  // v = C*dt*sqrt((D-v)/bankfull), bounded by liquid D and capacity.
  function generatedRiverOutletVolume(tile,depth,volumeScale){
    const capacity=Math.max(0,Number(tile.outletEffectiveCapacity??tile.channelCapacity??0));
    const bankfull=Math.max(.20,Number(tile.channelBankfullDepth??NATURAL_WATER_DEPTH));
    const cap=capacity*Math.max(0,Number(volumeScale||0));
    const d=Math.max(0,Number(depth||0));
    const available=Math.max(0,d-Math.max(baselineDepth(tile),frozenDepth(tile)));
    if(cap<=EPSILON||available<=EPSILON)return 0;
    const coefficient=cap*cap/bankfull;
    const release=2*d/(1+Math.sqrt(1+4*d/coefficient));
    return clean(Math.min(available,cap,release));
  }

  function outletDrainBudgets(map,fed=sourceFedWaterKeys(map),volumeScale=DISCHARGE_VOLUME_PER_TURN){
    const budgets=new Map(),by=new Map((map?.tiles||[]).map(tile=>[key(tile.x,tile.y),tile]));
    const openBoundary=map?.hydrology?.openBoundary===true||map?.generated===true;
    for(const tile of map?.tiles||[]){
      if(tile?.river===true&&tile?.hydrologyDrain===true&&isPhysicalOutlet(map,tile)){
        // Rated outlet capacity is a MAXIMUM, never proof that that much
        // water actually arrived. At low stage a partly dry outlet passes
        // less water; rising water restores the full authored capacity.
        const volume=map?.hydrology?.generatedRiverProfile===true
          ?generatedRiverOutletVolume(tile,waterDepth(tile),volumeScale)
          :clean(Math.max(0,Number(tile.hydrologyOutflowRate??tile.discharge??tile.baseDischarge??0))*Math.max(0,Number(volumeScale||0)));
        budgets.set(key(tile.x,tile.y),volume);
        continue;
      }
      const eligible=isPhysicalOutlet(map,tile);
      if(!eligible||waterDepth(tile)<=EPSILON)continue;
      budgets.set(key(tile.x,tile.y),boundaryDrainBudget(map,tile,fed,by,volumeScale));
    }
    return budgets;
  }

  function refreshRiverChannelCapacity(map){
    const tiles=map?.tiles||[],by=new Map(tiles.map(tile=>[key(tile.x,tile.y),tile]));
    for(const tile of tiles){
      if(tile?.river!==true)continue;

      // Channel design geometry comes from the authored riverbed, NEVER from
      // today's D. In particular an overflowing river must not raise its own
      // bankfull threshold or reduce its own design conveyance.
      const incision=Math.max(0,Number(tile.hydrologyChannelIncision||0));
      const designDepth=Math.max(.20,incision||Number(tile.hydrologyBaseWaterDepth||0)||NATURAL_WATER_DEPTH);
      const banks=[];

      for(const[dx,dy]of DIRS){
        const neighbor=by.get(key(tile.x+dx,tile.y+dy));
        if(!neighbor||neighbor.river===true)continue;
        // Use the same physical shared sill as a river/lake transfer.
        // A lower adjacent lake is an OPEN side, not a retaining bank
        // below the bed; the sill cannot be lower than the riverbed.
        banks.push(Math.max(elevation(tile),elevation(neighbor)));
      }

      const bankElevation=banks.length?Math.min(...banks):elevation(tile)+designDepth;
      const bankfullDepth=Math.max(0,bankElevation-elevation(tile));

      // Bankfull is a static terrain cross-section. Design capacity is the
      // maximum permitted Q; the moving D and hydraulic head independently
      // determine how much water can actually pass in the current step.
      const depthRatio=Math.max(1,bankfullDepth/designDepth);
      const capacityFactor=clamp(
        Math.pow(depthRatio,5/3),
        MIN_CHANNEL_CAPACITY_FACTOR,
        MAX_CHANNEL_CAPACITY_FACTOR
      );
      const baseQ=Math.max(.05,Number(tile.baseDischarge||DEFAULT_SOURCE_DISCHARGE));

      tile.channelBankElevation=roundSigned(bankElevation);
      tile.channelBankfullDepth=clean(bankfullDepth);
      tile.channelCapacity=clean(baseQ*capacityFactor);
    }
    return tiles.filter(tile=>tile?.river===true);
  }

  function sourceDemandRate(tile){
    // Dynamic watershed yield is an explicit physical boundary condition.
    // ClimateEngine can still update discharge for visual current speed, but
    // that must never silently replace the rate sampled for this turn.
    if(tile?.hydrologySourceYieldTurn!=null&&Number.isFinite(Number(tile.hydrologyRequestedSourceInflow)))
      return Math.max(0,Number(tile.hydrologyRequestedSourceInflow));
    const observed=Math.max(0,Number(tile?.discharge??tile?.baseDischarge??tile?.hydrologySourceInflow??DEFAULT_SOURCE_DISCHARGE));
    const lastOut=Number(tile?.hydrologyOutflowRate);
    let requested=Number(tile?.hydrologyRequestedSourceInflow);

    // ClimateEngine writes a new discharge onto river tiles when weather changes.
    // If the source's observed discharge differs from the last routed outflow, treat
    // that as a new external source-inflow demand. Otherwise preserve the previous
    // request so capacity limiting does not erase the storm inflow on the next pass.
    if(!Number.isFinite(requested) || !Number.isFinite(lastOut) || Math.abs(observed-lastOut)>FLOW_EPSILON){
      requested=observed;
    }

    tile.hydrologyRequestedSourceInflow=clean(requested);
    return tile.hydrologyRequestedSourceInflow;
  }

  function updateSourceYields(map,{environmentTurn=0,weather="CLEAR",precipitation="NONE",heat=0,events=[]}={}){
    if(!map?.tiles?.length)return events;
    const turn=Math.max(0,Number(environmentTurn||0));
    let changed=0;
    for(const tile of activeSourceTiles(map)){
      if(tile.hydrologyBaseSourceInflow==null){
        tile.hydrologyBaseSourceInflow=clean(Math.max(0,Number(tile.hydrologySourceInflow??tile.baseDischarge??DEFAULT_SOURCE_DISCHARGE)));
      }
      const spring=tile.sourceKind==="SPRING_SOURCE";
      const rainfall=precipitation==="HEAVY_RAIN"?.075:precipitation==="RAIN"?.04:precipitation==="SNOW"?.016:0;
      const depletion=Math.max(0,Number(heat||0))>0?.09:precipitation==="NONE"?.028:.003;
      const previous=Number(tile.hydrologyAquiferLevel??1);
      const recharge=rainfall-depletion;
      const aquifer=clamp(previous+recharge,spring?0:.28,1.75);
      const phase=(Number(map.seed||0)>>>0)*.000001+tile.x*1.817+tile.y*2.299;
      // Seeded, low-amplitude variation with continuity between adjacent turns.
      const variation=1+.075*Math.sin(turn*.61+phase)+.035*Math.sin(turn*.23+phase*1.7);
      const newRate=clean(Number(tile.hydrologyBaseSourceInflow)*aquifer*variation);
      const oldRate=Number(tile.hydrologySourceInflow||0);
      tile.hydrologyAquiferLevel=Number(aquifer.toFixed(5));
      tile.hydrologySourceInflow=newRate;
      tile.hydrologyRequestedSourceInflow=newRate;
      tile.hydrologySourceYieldTurn=turn;
      tile.discharge=newRate;
      if(Math.abs(newRate-oldRate)>FLOW_EPSILON)changed++;
    }
    if(changed){
      reconcileRiverDischarge(map,{events,applyOverflow:false,source:"SOURCE_YIELD_CYCLE"});
      events.push({type:"HYDROLOGY_SOURCE_YIELD_CHANGED",environmentTurn:turn,sourcesChanged:changed,weather});
    }
    return events;
  }

  function riverFlowBudget(map,{volumeScale=DISCHARGE_VOLUME_PER_TURN}={}){
    const rivers=(map?.tiles||[]).filter(tile=>tile?.river===true);
    const sources=rivers.filter(tile=>tile?.hydrologySource===true);
    const drains=rivers.filter(tile=>tile?.hydrologyDrain===true);
    const scale=Math.max(0,Number(volumeScale||0));

    const sourceInflowRate=clean(sources.reduce((sum,tile)=>
      sum+Math.max(0,Number(tile.hydrologyRequestedSourceInflow??tile.hydrologySourceInflow??tile.baseDischarge??0)),0));
    const outletOutflowRate=clean(drains.reduce((sum,tile)=>
      sum+Math.max(0,Number(map?.hydrology?.generatedRiverProfile===true
        ?tile.hydrologyMeasuredOutletRate||0:tile.hydrologyOutflowRate??tile.discharge??0)),0));
    const outletCapacityRate=clean(drains.reduce((sum,tile)=>
      sum+Math.max(0,Number(tile.outletEffectiveCapacity??tile.channelCapacity??0)),0));
    const overloadRate=clean(rivers.reduce((sum,tile)=>
      sum+Math.max(0,Number(tile.hydrologyOverflowRate||0)),0));
    const retainedRate=Math.max(0,Math.round((sourceInflowRate-outletOutflowRate)*10000)/10000);

    return{
      sourceInflowRate,
      outletOutflowRate,
      outletCapacityRate,
      overloadRate,
      retainedRate,
      netRate:Math.round((sourceInflowRate-outletOutflowRate)*10000)/10000,
      sourceInflowVolume:clean(sourceInflowRate*scale),
      outletOutflowVolume:clean(outletOutflowRate*scale),
      retainedVolume:clean(retainedRate*scale),
      netVolume:Math.round((sourceInflowRate-outletOutflowRate)*scale*10000)/10000,
      sourceCount:sources.length,
      outletCount:drains.length
    };
  }

  function reconcileRiverDischarge(map,{events=[],applyOverflow=false,volumeScale=DISCHARGE_VOLUME_PER_TURN,source="RIVER_FLOW"}={}){
    refreshRiverChannelCapacity(map);
    refreshOutletHydraulics(map);
    const components=riverComponents(map),reports=[];
    const scale=Math.max(0,Number(volumeScale||0));

    for(const component of components){
      const by=new Map(component.map(tile=>[key(tile.x,tile.y),tile]));
      const drains=component.filter(tile=>tile?.hydrologyDrain===true);
      if(!drains.length)continue;

      const distance=new Map(),q=[];
      for(const drain of drains){
        const k=key(drain.x,drain.y);
        if(distance.has(k))continue;
        distance.set(k,0);q.push(drain);
      }
      while(q.length){
        const tile=q.shift(),d=Number(distance.get(key(tile.x,tile.y))||0);
        for(const neighbor of riverNeighbors(tile,by)){
          const k=key(neighbor.x,neighbor.y);
          if(distance.has(k))continue;
          distance.set(k,d+1);q.push(neighbor);
        }
      }

      const sourceRates=new Map();
      for(const tile of component){
        if(tile?.hydrologySource!==true)continue;
        sourceRates.set(key(tile.x,tile.y),sourceDemandRate(tile));
      }

      const incoming=new Map(component.map(tile=>[key(tile.x,tile.y),0]));
      const ordered=[...component].sort((a,b)=>
        Number(distance.get(key(b.x,b.y))||0)-Number(distance.get(key(a.x,a.y))||0)||
        a.y-b.y||a.x-b.x
      );

      let retainedRate=0,retainedVolume=0;
      for(const tile of ordered){
        const k=key(tile.x,tile.y);
        const inflowRate=clean(Number(incoming.get(k)||0)+Number(sourceRates.get(k)||0));
        const rawCapacity=Math.max(.01,Number(tile.channelCapacity||inflowRate||.01));
        const capacity=tile.hydrologyDrain===true
          ?Math.max(0,Number(tile.outletEffectiveCapacity??rawCapacity))
          :rawCapacity;
        const currentDirX=Math.sign(Number(tile.flowX||0)),currentDirY=Math.sign(Number(tile.flowY||0));
        const candidateNext=tile.hydrologyDrain===true?null:
          by.get(key(tile.x+currentDirX,tile.y+currentDirY));
        const canTransport=tile.hydrologyDrain===true ||
          (candidateNext?.river===true&&
           (map?.hydrology?.generatedRiverProfile===true||riverRouteHasHead(tile,candidateNext)));
        const outflowRate=canTransport?clean(Math.min(inflowRate,capacity)):0;
        const overflowRate=clean(Math.max(0,inflowRate-outflowRate));

        tile.hydrologyInflowRate=inflowRate;
        tile.hydrologyOutflowRate=outflowRate;
        tile.hydrologyOverflowRate=overflowRate;
        tile.discharge=outflowRate;

        if(overflowRate>EPSILON){
          retainedRate+=overflowRate;
          const retained=clean(overflowRate*scale);
          retainedVolume+=retained;

          if(applyOverflow&&retained>EPSILON&&map?.hydrology?.generatedRiverProfile!==true){
            const before=waterDepth(tile);
            setWaterDepth(tile,before+retained,events,"RIVER_CHANNEL_OVERLOAD");
            events.push({
              type:"RIVER_CHANNEL_OVERLOAD",
              x:tile.x,y:tile.y,
              source,
              inflowRate,
              channelCapacity:capacity,
              rawChannelCapacity:rawCapacity,
              outletEfficiency:Number(tile.outletEfficiency||0),
              outletApproachSlope:Number(tile.outletApproachSlope||0),
              outletOpenWidth:Number(tile.outletOpenWidth||0),
              outflowRate,
              overflowRate,
              retainedVolume:retained,
              bankElevation:Number(tile.channelBankElevation),
              bankfullDepth:Number(tile.channelBankfullDepth),
              waterDepth:waterDepth(tile),
              waterSurfaceZ:waterSurfaceZ(tile)
            });
          }
        }

        if(tile.hydrologyDrain===true)continue;

        const here=Number(distance.get(k)||0);
        const downstream=riverNeighbors(tile,by)
          .filter(n=>Number(distance.get(key(n.x,n.y)))<here)
          .sort((a,b)=>
            Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y)))||
            a.y-b.y||a.x-b.x
          )[0]||null;
        if(!downstream)continue;

        tile.flowX=Math.sign(downstream.x-tile.x);
        tile.flowY=Math.sign(downstream.y-tile.y);
        const dk=key(downstream.x,downstream.y);
        incoming.set(dk,Number(incoming.get(dk)||0)+outflowRate);

        // Q = A * v. Channel constrictions keep the actual carried discharge but
        // increase velocity as hydraulic depth gets smaller.
        const baseQ=Math.max(.05,Number(tile.baseDischarge||DEFAULT_SOURCE_DISCHARGE));
        const flowFactor=Math.max(.1,outflowRate/baseQ);
        const hydraulicDepth=Math.max(.20,waterDepth(tile));
        const referenceDepth=Math.max(.20,Number(tile.hydrologyBaseWaterDepth||0)||hydraulicDepth);
        const depthFactor=referenceDepth/hydraulicDepth;
        tile.flowSpeed=clean(clamp(
          Number(tile.baseFlowSpeed||.62)*flowFactor*depthFactor,
          .05,
          MAX_BASE_FLOW_SPEED
        ));
      }

      const sourceRate=clean([...sourceRates.values()].reduce((sum,value)=>sum+value,0));
      const outletRate=clean(drains.reduce((sum,tile)=>sum+Number(tile.hydrologyOutflowRate||0),0));
      const outletCapacity=clean(drains.reduce((sum,tile)=>sum+Number(tile.channelCapacity||0),0));

      reports.push({
        tiles:component.length,
        sourceRate,
        outletRate,
        outletCapacity,
        retainedRate:clean(retainedRate),
        retainedVolume:clean(retainedVolume),
        overloaded:retainedRate>EPSILON
      });
    }

    map.hydrologyFlowBudget=riverFlowBudget(map,{volumeScale:scale});
    reconcilePersistentEdgeDischarge(map,{source,volumeScale:scale});
    return reports;
  }


  function sourceRecessionActive(map){
    return riverComponents(map).some(component=>
      component.some(tile=>waterDepth(tile)>EPSILON)&&
      !component.some(tile=>tile?.hydrologySource===true)
    );
  }

  function deactivateSource(map,x,y,{events=[],reason="SOURCE_DISABLED",objectId=null}={}){
    const priorPersistent=snapshotPersistentEdgeDischarge(map);
    const tile=tileAt(map,x,y);
    if(!tile||tile.hydrologySource!==true)return false;
    tile.hydrologySource=false;
    tile.hydrologySourceDisabled=true;
    tile.hydrologySourceInflow=0;
    tile.hydrologyRequestedSourceInflow=0;

    const component=riverComponents(map).find(group=>group.includes(tile))||[];
    if(component.length&&!component.some(entry=>entry?.hydrologySource===true)){
      for(const entry of component)entry.hydrologyBaseWaterDepth=0;
    }

    const ref=(map?.generatedRiverProfile?.sources||[]).find(source=>Number(source.x)===Number(x)&&Number(source.y)===Number(y));
    if(ref)ref.active=false;
    reconcileRiverDischarge(map,{events,applyOverflow:false,source:reason});
    reconcilePersistentEdgeDischarge(map,{source:reason,priorPersistent});
    clearSolverEdgeFlows(map);
    events.push({type:"HYDROLOGY_SOURCE_DISABLED",x:Number(x),y:Number(y),reason,objectId});
    return true;
  }

  function advanceSourceRecession(map,{events=[],source="SOURCE_RECESSION"}={}){
    if(!sourceRecessionActive(map))return events;
    redistribute(map,{source,events,riverPulse:false});
    if(!sourceRecessionActive(map))events.push({type:"RIVER_SOURCE_RECESSION_ENDED",source});
    return events;
  }

  const baselineDepth=t=>Math.max(0,Number(t?.hydrologyBaseWaterDepth||0));
  function captureSourceBaselines(map){
    const fed=sourceFedWaterKeys(map);
    // Baselines protect the authored river channel, not every wet tile connected to
    // a source. A spring-fed pond/basin must remain free to equalize with adjacent
    // lower terrain; otherwise its initial water becomes an immovable stencil.
    for(const tile of map?.tiles||[])tile.hydrologyBaseWaterDepth=
      (tile?.river===true&&tile.hydrologyTransportInitialized!==true&&fed.has(key(tile.x,tile.y)))
        ?clean(waterDepth(tile)):0;
    return fed;
  }
  function protectedDepth(tile,fed){
    const perennial=fed?.has(key(tile.x,tile.y))?Math.min(waterDepth(tile),baselineDepth(tile)):0;
    return Math.max(perennial,frozenDepth(tile));
  }

  function activeSourceTiles(map){
    return(map?.tiles||[]).filter(tile=>tile?.hydrologySource===true&&tile?.hydrologySourceDisabled!==true&&canHoldWater(tile));
  }

  // River waterDepth is the sole conserved tile-volume store. A reach does not
  // need a prescribed minimum depth before allowing transport: whatever cannot
  // leave this step remains in D naturally.
  function riverKineticHead(tile){
    // A through-flow carries a limited kinetic head on a near-level reach.
    // This is a physical routing condition, not an instruction to draw a
    // corridor; cliffs and genuine uphill dams still require stored water.
    const speed=clamp(Number(tile?.flowSpeed??tile?.baseFlowSpeed??0),0,MAX_BASE_FLOW_SPEED);
    return Math.min(.25,Math.max(.04,speed*speed/9.81));
  }
  // One transport interval uses the same mobility law in the initial
  // watershed time estimate and in every actual D transfer.
  function riverMobileFraction(tile,elapsed=1){
    const speed=Math.max(.05,Number(tile?.flowSpeed||tile?.baseFlowSpeed||.62));
    return clamp(1-Math.exp(-speed*1.6*Math.max(0,elapsed)),0,.85);
  }

  function riverRouteHasHead(from,to){
    if(!from||!to)return false;
    if(from.hydrologyTransportInitialized!==true)return true;
    // The authored river direction is routing topology, never evidence that
    // water can travel uphill. Base elevation and stored D together establish
    // the free surface; only a bounded kinetic head can sustain through-flow
    // against a small transient backwater difference.
    return elevation(from)+waterDepth(from)+riverKineticHead(from)+EPSILON
      >=elevation(to)+waterDepth(to);
  }

  // New source water enters only the source tile. The single canonical
  // conservative river step below moves snapshot D no farther than one reach
  // per physical step; it is also used by recession and initialization.
  function advanceSources(map,{events=[],source="SOURCE_INFLOW",volumeScale=DISCHARGE_VOLUME_PER_TURN,redistributeAfter=true}={}){
    if(!map?.tiles?.length)return events;
    const scale=Math.max(0,Number(volumeScale||0));
    let injectedVolume=0,sourceCount=0,storedVolume=0,drainedVolume=0;
    for(const tile of activeSourceTiles(map)){
      const rate=Math.max(0,sourceDemandRate(tile));
      const volume=clean(rate*scale);
      if(volume<=EPSILON)continue;
      injectedVolume=clean(injectedVolume+volume);sourceCount++;
      setWaterDepth(tile,waterDepth(tile)+volume,events,source);
      storedVolume=clean(storedVolume+volume);
      events.push({type:"HYDROLOGY_SOURCE_INFLOW",x:tile.x,y:tile.y,source,rate,volume,
        waterDepth:waterDepth(tile),waterSurfaceZ:waterSurfaceZ(tile)});
    }
    if(storedVolume>EPSILON&&redistributeAfter)redistribute(map,{source,events,riverPulse:false,volumeScale:scale});
    if(injectedVolume>EPSILON)events.push({type:"HYDROLOGY_SOURCES_ADVANCED",source,sourceCount,
      injectedVolume,drainedVolume,storedVolume});
    return events;
  }

  // Initial source history is estimated from actual routed Q, channel
  // residence storage and geometric basin storage, never from a target D.
  // The maximum default tile-step workload stays within that of the existing
  // largest preset at 192 steps. Explicit test/scenario limits remain exact.
  function initialSourcePlan(map){
    const tiles=map.tiles||[],sources=activeSourceTiles(map);
    const supply=sources.reduce((sum,t)=>sum+sourceDemandRate(t)*DISCHARGE_VOLUME_PER_TURN,0);
    const by=new Map(tiles.map(t=>[key(t.x,t.y),t])),reached=new Set();
    let travelTurns=0;
    for(const source of sources){
      const seen=new Set();let cursor=source,travel=0;
      while(cursor?.river&&!seen.has(cursor)){
        seen.add(cursor);reached.add(cursor);
        travel+=1/Math.max(EPSILON,riverMobileFraction(cursor));
        if(cursor.hydrologyDrain)break;
        cursor=by.get(key(cursor.x+Math.sign(cursor.flowX||0),cursor.y+Math.sign(cursor.flowY||0)));
      }
      travelTurns=Math.max(travelTurns,travel);
    }
    let storage=0;
    for(const tile of tiles){
      if(reached.has(tile)){
        const q=Math.max(0,Number(tile.hydrologyOutflowRate??tile.baseDischarge??0));
        storage+=Math.max(0,q*DISCHARGE_VOLUME_PER_TURN/Math.max(EPSILON,riverMobileFraction(tile))-waterDepth(tile));
      }else if(tile.hydrologyNaturalChannelPool===true){
        storage+=Math.max(0,Number(tile.hydrologyNaturalChannelPoolDepth||0)-waterDepth(tile));
      }else continue;
      if(hasSoil(tile))storage+=Math.max(0,soilCapacity(tile)-soilMoisture(tile));
    }
    const presets=Object.values(globalThis.MapGenerator?.SIZE_PRESETS||{});
    const largest=Math.max(tiles.length,...presets.map(p=>p.width*p.height));
    const workLimit=Math.max(GENERATED_RIVER_SETTLE_MAX_TURNS,Math.floor(GENERATED_RIVER_SETTLE_MAX_TURNS*largest/Math.max(1,tiles.length)));
    const estimatedTurns=supply>EPSILON?Math.ceil(travelTurns+storage/supply):GENERATED_RIVER_SETTLE_MAX_TURNS;
    return{estimatedTurns,travelTurns:clean(travelTurns),estimatedStorage:clean(storage),sourceVolumePerTurn:clean(supply),
      workLimit,capTurns:Math.max(GENERATED_RIVER_SETTLE_MAX_TURNS,Math.min(workLimit,estimatedTurns))};
  }

  function settleInitialSources(map,{maxTurns=null,stableTurns=INITIAL_SOURCE_SETTLE_STABLE_TURNS,stepTurns=null}={}){
    const generated=map?.hydrology?.generatedRiverProfile===true;
    const plan=generated?initialSourcePlan(map):null;
    const requestedTurns=maxTurns??(generated?plan.capTurns:INITIAL_SOURCE_SETTLE_MAX_TURNS);
    const requestedStep=stepTurns??(generated?1:INITIAL_SOURCE_SETTLE_STEP_TURNS);
    const beforeVolume=totalWater(map),capTurns=Math.max(1,Math.floor(Number(requestedTurns||0))),needStable=Math.max(1,Math.floor(Number(stableTurns||0))),step=Math.max(1,Math.floor(Number(requestedStep||0)));
    if(!activeSourceTiles(map).length)return{turns:0,steps:0,stable:true,beforeVolume,afterVolume:beforeVolume};
    let previous=beforeVolume,stable=0,turns=0,steps=0,injected=0,drained=0,lastNet=0,lastDepthDelta=0,lastSoilDelta=0,reachedOutlet=false;
    const tiles=map.tiles||[];
    while(turns<capTurns){
      const span=Math.min(step,capTurns-turns);
      const depths=generated?tiles.map(waterDepth):null,moisture=generated?tiles.map(soilMoisture):null,events=[];
      if(generated){
        for(let physicalStep=0;physicalStep<span;physicalStep++){
          advanceSources(map,{events,source:"SOURCE_INITIAL_SETTLE",volumeScale:DISCHARGE_VOLUME_PER_TURN,redistributeAfter:true});
        }
      }else{
        advanceSources(map,{events,source:"SOURCE_INITIAL_SETTLE",volumeScale:DISCHARGE_VOLUME_PER_TURN*span,redistributeAfter:true});
      }
      turns+=span;steps++;
      const now=totalWater(map),delta=Math.abs(now-previous);
      let stepIn=0,stepOut=0;
      for(const event of events){
        if(event.type==="HYDROLOGY_SOURCE_INFLOW")stepIn+=Number(event.volume||0);
        if(event.type==="RIVER_THROUGHFLOW_DRAINED"||event.type==="WATER_DRAINED_OFF_MAP")stepOut+=Number(event.amount||0);
      }
      injected+=stepIn;drained+=stepOut;lastNet=stepIn-stepOut;
      reachedOutlet=tiles.some(tile=>tile.river===true&&tile.hydrologyDrain===true&&Number(tile.hydrologyMeasuredOutletRate||0)>FLOW_EPSILON);
      if(generated){
        lastDepthDelta=0;lastSoilDelta=0;
        for(let i=0;i<tiles.length;i++){
          lastDepthDelta=Math.max(lastDepthDelta,Math.abs(waterDepth(tiles[i])-depths[i]));
          lastSoilDelta=Math.max(lastSoilDelta,Math.abs(soilMoisture(tiles[i])-moisture[i]));
        }
      }
      // An unchanged total is insufficient: water can still be moving between
      // cells, saturating soil, or accumulating behind an unresolved outlet.
      const settled=generated?reachedOutlet&&delta<=FLOW_EPSILON&&Math.abs(lastNet)<=FLOW_EPSILON&&lastDepthDelta<=FLOW_EPSILON&&lastSoilDelta<=FLOW_EPSILON:delta<=FLOW_EPSILON;
      stable=settled?stable+1:0;previous=now;
      if(stable>=needStable)break;
    }
    const afterVolume=totalWater(map);
    return{turns,steps,stable:stable>=needStable,beforeVolume,afterVolume,
      ...(generated?{plan,stopReason:stable>=needStable?"EQUILIBRIUM":maxTurns!=null?"CALLER_LIMIT":capTurns>=plan.workLimit?"WORK_LIMIT":"ESTIMATED_HISTORY_LIMIT",reachedOutlet,
        injectedVolume:clean(injected),drainedVolume:clean(drained),massBalanceError:roundSigned(beforeVolume+injected-drained-afterVolume),
        lastNetVolume:roundSigned(lastNet),maxDepthDelta:clean(lastDepthDelta),maxSoilDelta:clean(lastSoilDelta)}:{})};
  }

  function initializeMap(map){
    for(const tile of map?.tiles||[]){
      tile.waterTurbidity=clean(clamp(tile.waterTurbidity||0,0,1));
      if(tile.terrain==="MUD"){tile.soilMoisture=clean(tile.soilMoisture==null?(hasSoil(tile)?soilCapacity(tile):0):soilMoisture(tile));continue;}
      if(tile.terrain==="SAND")tile.soilMoisture=clean(Math.min(soilCapacity(tile),Number(tile.soilMoisture||0)));
      if(tile.terrain!=="WATER")continue;
      if(!Number.isFinite(Number(tile.waterDepth))||Number(tile.waterDepth)<=0){
        tile.waterDepth=NATURAL_WATER_DEPTH;
        tile.elevation=Number(tile.elevation||0)-NATURAL_WATER_DEPTH;
      }
      tile.waterDepth=clean(tile.waterDepth);
      tile.waterSurfaceZ=elevation(tile)+waterDepth(tile);
      tile.dryTerrain??="PLAIN";
    }
    map.hydrologyRiverProfiles=normalizeRiverNetwork(map);
    refreshRiverChannelCapacity(map);
    refreshOutletHydraulics(map);
    reconcileRiverDischarge(map);
    captureSourceBaselines(map);
    // Generated spring/source maps represent an already-running watershed at battle
    // start. Let the real Hydrology flow settle it instead of stamping extra WATER
    // tiles in the generator. This fills connected low basins and keeps the same
    // source -> volume -> flow path used during later environment turns.
    map.hydrologyInitialSourceSettle=settleInitialSources(map);
    captureSourceBaselines(map);
    refreshRiverChannelCapacity(map);
    refreshOutletHydraulics(map);
    reconcileRiverDischarge(map);
    map.hydrologyFlowBudget=riverFlowBudget(map);
    return map;
  }

  function connectedWaterBody(map,x,y){
    const start=tileAt(map,x,y);if(!isWater(start))return[];
    const by=new Map((map?.tiles||[]).map(t=>[key(t.x,t.y),t])),seen=new Set(),q=[start],out=[];
    while(q.length){const t=q.shift(),k=key(t.x,t.y);if(seen.has(k))continue;seen.add(k);if(!isWater(t))continue;out.push(t);for(const[dx,dy]of DIRS){const n=by.get(key(t.x+dx,t.y+dy));if(n&&!seen.has(key(n.x,n.y))&&isWater(n))q.push(n);}}
    return out;
  }

  function fillCapacity(tile){return Math.max(0,WATERLINE-elevation(tile))}

  function markMud(tile,events=[],source="SATURATION"){
    if(!tile||baseTerrain(tile)!=="PLAIN")return false;
    // Mud is a change to the underlying ground, even when surface water covers it.
    if(tile.terrain==="WATER")tile.dryTerrain="MUD";
    else tile.terrain="MUD";
    events.push({type:"MUD_CREATED",x:tile.x,y:tile.y,source,soilMoisture:soilMoisture(tile)});
    return true;
  }

  function saturateSoil(tile,amount,events=[],source="RAIN"){
    if(!tile||!hasSoil(tile)||amount<=0)return Math.max(0,Number(amount||0));
    const before=soilMoisture(tile),capacity=Math.max(0,soilCapacity(tile)-before),absorbed=Math.min(capacity,Math.max(0,Number(amount||0)));
    if(absorbed>0){
      tile.soilMoisture=Math.min(soilCapacity(tile),before+absorbed);
      // The existing soil capacity, not first contact or a new guessed threshold,
      // defines saturation-driven mud formation. Unsaturated soil stays wet ground.
      if(tile.soilMoisture>=soilCapacity(tile)-EPSILON)markMud(tile,events,source);
      events.push({type:"SOIL_MOISTURE_CHANGED",x:tile.x,y:tile.y,from:before,to:tile.soilMoisture,absorbed:tile.soilMoisture-before,source});
    }
    return Math.max(0,Number(amount||0)-(soilMoisture(tile)-before));
  }

  function sync(tile,events=[]){
    if(!tile)return;
    // EPSILON decides whether a column is visibly wet / mobile, not whether
    // stored water exists. Do not round or delete a physical reservoir.
    const d=waterDepth(tile);tile.waterDepth=d;
    tile.waterSurfaceZ=d>EPSILON?elevation(tile)+d:null;
    setSediment(tile,sedimentMass(tile));
    if(tile.waterDepth>EPSILON&&tile.terrain!=="WATER"){
      const base=tile.terrain,moisture=hasSoil(tile)?soilMoisture(tile):0;tile.dryTerrain=base;
      // Surface coverage and soil saturation are different stores. Converting a
      // visually wet tile to WATER must not manufacture subsurface water; only the
      // infiltration flux is allowed to increase soilMoisture.
      if(hasSoil(tile))tile.soilMoisture=moisture;
      tile.terrain="WATER";
      events.push({type:"BASIN_FILLED",x:tile.x,y:tile.y,elevation:elevation(tile),waterDepth:tile.waterDepth,waterSurfaceZ:tile.waterSurfaceZ,dryTerrain:tile.dryTerrain});
    }else if(tile.waterDepth<=EPSILON&&tile.terrain==="WATER"&&tile.dryTerrain){
      const base=tile.dryTerrain,moisture=hasSoil(tile)?soilMoisture(tile):0;
      if(base==="PLAIN"||base==="MUD"){tile.terrain=base;tile.soilMoisture=moisture;}
      else{tile.terrain=base;if(base==="SAND")tile.soilMoisture=Math.min(soilCapacity(tile),moisture);}
      delete tile.dryTerrain;
      events.push({type:"BASIN_DRAINED",x:tile.x,y:tile.y,elevation:elevation(tile),waterDepth:0,terrain:tile.terrain});
    }
  }

  // A genuine substrate conversion may displace existing pore water. Keep
  // that water in the same conserved D store instead of silently losing it.
  function setGroundMaterial(tile,material,events=[],source="GROUND_MATERIAL"){
    if(!tile)return false;
    const before=TerrainMaterial.of(tile),oldBed=TerrainMaterial.bedSignature(tile),stored=soilMoisture(tile);
    if(oldBed){
      if(!BED_MATERIALS.includes(material))return false;
      tile.hydrologyBedMaterial=material;
      delete tile.hydrologyBedComposition;
    }
    tile.material=material;
    if(before===TerrainMaterial.of(tile)&&oldBed===TerrainMaterial.bedSignature(tile))return true;
    const retained=hasSoil(tile)?Math.min(stored,soilCapacity(tile)):0;
    tile.soilMoisture=retained;
    if(stored-retained>0)setWaterDepth(tile,waterDepth(tile)+stored-retained,events,source);
    if(before!==TerrainMaterial.of(tile)||oldBed!==TerrainMaterial.bedSignature(tile))events.push({type:"GROUND_MATERIAL_CHANGED",x:tile.x,y:tile.y,from:before,to:TerrainMaterial.of(tile),source});
    return true;
  }

  function setWaterDepth(tile,nextDepth,events=[],source="HYDROLOGY"){
    if(!tile)return 0;const sediment=captureSediment(tile),before=waterDepth(tile),next=Math.max(frozenDepth(tile),Number(nextDepth||0));tile.waterDepth=next;setSediment(tile,sediment);
    if(Math.abs(next-before)>EPSILON)events.push({type:next>before?"WATER_ACCUMULATED":"WATER_REDUCED",x:tile.x,y:tile.y,elevation:elevation(tile),fromDepth:before,waterDepth:next,waterSurfaceZ:next>0?elevation(tile)+next:null,source});
    sync(tile,events);return waterDepth(tile)-before;
  }

  function pairTargetDepths(a,b,va=waterDepth(a),vb=waterDepth(b),minA=0,minB=0){
    if(!canHoldWater(a)||!canHoldWater(b))return{nextA:va,nextB:vb};
    const total=va+vb;if(total<=EPSILON)return{nextA:va,nextB:vb};
    minA=Math.min(va,Math.max(0,Number(minA||0)));minB=Math.min(vb,Math.max(0,Number(minB||0)));
    const ga=elevation(a),gb=elevation(b);let nextA=0,nextB=0;
    if(ga<=gb){const rise=gb-ga;if(total<=rise){nextA=total;nextB=0;}else{const level=(total+ga+gb)/2;nextA=level-ga;nextB=level-gb;}}
    else{const rise=ga-gb;if(total<=rise){nextA=0;nextB=total;}else{const level=(total+ga+gb)/2;nextA=level-ga;nextB=level-gb;}}
    nextA=Math.max(0,nextA,minA);nextB=Math.max(0,nextB,minB);
    let over=nextA+nextB-total;
    if(over>EPSILON){
      const reducibleA=Math.max(0,nextA-minA),reducibleB=Math.max(0,nextB-minB);
      if(reducibleA>=reducibleB){const take=Math.min(over,reducibleA);nextA-=take;over-=take;if(over>EPSILON)nextB-=Math.min(over,reducibleB);}
      else{const take=Math.min(over,reducibleB);nextB-=take;over-=take;if(over>EPSILON)nextA-=Math.min(over,reducibleA);}
    }
    return{nextA:Math.max(0,nextA),nextB:Math.max(0,nextB)};
  }

  function pairEquilibrium(a,b,minA=0,minB=0){
    if(!canHoldWater(a)||!canHoldWater(b))return 0;
    const va=waterDepth(a),vb=waterDepth(b),total=va+vb;if(total<=EPSILON)return 0;
    const sediment=sedimentMass(a)+sedimentMass(b);
    const{nextA,nextB}=pairTargetDepths(a,b,va,vb,minA,minB);
    const delta=Math.max(Math.abs(nextA-va),Math.abs(nextB-vb));a.waterDepth=nextA;b.waterDepth=nextB;
    setSediment(a,sediment*nextA/total);setSediment(b,sediment*nextB/total);
    return delta;
  }

  function canonicalEdge(from,to){
    const forward=compareTileOrder(from,to)<=0,first=forward?from:to,second=forward?to:from;
    return{key:`${key(first.x,first.y)}|${key(second.x,second.y)}`,first,second,sign:forward?1:-1};
  }

  function accumulateEdgeTransfer(edgeNet,from,to,amount,fromSurface,toSurface){
    const volume=Math.max(0,Number(amount||0));if(volume<=EPSILON||!from||!to)return;
    const edge=canonicalEdge(from,to);
    let entry=edgeNet.get(edge.key);
    if(!entry){entry={first:edge.first,second:edge.second,net:0,gross:0,maxHead:0,maxFromSurface:-Infinity,minToSurface:Infinity};edgeNet.set(edge.key,entry);}
    entry.net+=edge.sign*volume;entry.gross+=volume;
    const head=Math.max(0,Number(fromSurface)-Number(toSurface));
    entry.maxHead=Math.max(entry.maxHead,head);entry.maxFromSurface=Math.max(entry.maxFromSurface,Number(fromSurface));entry.minToSurface=Math.min(entry.minToSurface,Number(toSurface));
  }

  // A Jacobi flow solve reads the same fixed neighbour topology throughout one
  // redistribute() call. Resolve tile identity, coordinates and protected source
  // floors once per physical flow step; water depth/turbidity remain live inputs
  // on EVERY solver iteration. This is only a solver workspace, not a second
  // hydrology store or a persistent cache of changing map geometry.
  function flowTopology(map,by,fed){
    const tiles=map.tiles,index=new Map(tiles.map((tile,i)=>[tile,i]));
    const floors=tiles.map(tile=>protectedDepth(tile,fed));
    const edges=[];
    const authoredRiver=map.hydrology?.generatedRiverProfile===true;
    for(let i=0;i<tiles.length;i++){
      const tile=tiles[i];if(!canHoldWater(tile))continue;
      for(const [dx,dy]of FLOW_DIRS){
        const other=by.get(key(tile.x+dx,tile.y+dy));
        if(!other||!canHoldWater(other))continue;
        if(authoredRiver&&(tile.river===true||other.river===true))continue;
        const j=index.get(other);if(j!==undefined)edges.push([i,j]);
      }
    }
    return{tiles,floors,edges};
  }

  // Same proposal order, equilibrium calculation and floating-point arithmetic
  // as the original Jacobi solver. Indexed Float64 storage eliminates thousands
  // of string-key Map operations/temporary objects during long lake equalization.
  function flowIteration(map,by,fed,edgeNet,topology){
    const {tiles,floors,edges}=topology,n=tiles.length;
    const snapshots=tiles.map(tile=>({depth:waterDepth(tile),sediment:sedimentMass(tile)}));
    const proposals=[],outgoing=new Float64Array(n);
    for(const [ai,bi]of edges){
      const a=tiles[ai],b=tiles[bi],aSnap=snapshots[ai],bSnap=snapshots[bi];
      const target=pairTargetDepths(a,b,aSnap.depth,bSnap.depth,floors[ai],floors[bi]);
      const signed=(target.nextB-bSnap.depth)*FLOW_RELAXATION;
      if(Math.abs(signed)<=EPSILON)continue;
      const fromIndex=signed>0?ai:bi,toIndex=signed>0?bi:ai,amount=Math.abs(signed);
      const from=tiles[fromIndex],to=tiles[toIndex];
      const fromSnap=snapshots[fromIndex],toSnap=snapshots[toIndex];
      const fromSurface=elevation(from)+fromSnap.depth,toSurface=elevation(to)+(toSnap.depth>EPSILON?toSnap.depth:0);
      proposals.push({fromIndex,toIndex,amount,fromSurface,toSurface});
      outgoing[fromIndex]+=amount;
    }
    if(!proposals.length)return 0;

    const depthDelta=new Float64Array(n),sedimentDelta=new Float64Array(n);
    let maxDelta=0;
    for(const proposal of proposals){
      const fi=proposal.fromIndex,ti=proposal.toIndex,snap=snapshots[fi];
      const available=Math.max(0,snap.depth-floors[fi]);
      const requested=Math.max(EPSILON,outgoing[fi]);
      const scale=Math.min(1,available/requested),amount=proposal.amount*scale;
      if(amount<=EPSILON)continue;
      depthDelta[fi]-=amount;depthDelta[ti]+=amount;
      const sediment=snap.depth>EPSILON?amount*snap.sediment/snap.depth:0;
      sedimentDelta[fi]-=sediment;sedimentDelta[ti]+=sediment;
      accumulateEdgeTransfer(edgeNet,tiles[fi],tiles[ti],amount,proposal.fromSurface,proposal.toSurface);
    }

    for(let i=0;i<n;i++){
      const tile=tiles[i],snap=snapshots[i],delta=depthDelta[i];
      // Each edge has ALREADY passed the flux threshold. Even a tiny net
      // difference at an intermediate tile is the sum of real debits/credits.
      // Skipping it here discards one side of a completed transfer.
      if(delta===0&&sedimentDelta[i]===0)continue;
      const next=Math.max(floors[i],snap.depth+delta);
      tile.waterDepth=next;
      setSediment(tile,snap.sediment+sedimentDelta[i]);
      maxDelta=Math.max(maxDelta,Math.abs(next-snap.depth));
    }
    return maxDelta;
  }

  function clearSolverEdgeFlows(map){
    for(const tile of map?.tiles||[])delete tile.hydrologyEdgeOutflows;
    if(map)map.hydrologyEdgeFlowSummary={source:null,edges:0,totalVolume:0,totalRate:0};
  }

  function clearPersistentEdgeDischarge(map){
    for(const tile of map?.tiles||[])delete tile.hydrologyEdgeDischarge;
    if(map)map.hydrologyPersistentDischargeSummary={source:null,edges:0,totalRate:0};
  }

  function clearEdgeFlows(map){
    clearSolverEdgeFlows(map);
    clearPersistentEdgeDischarge(map);
  }

  function routingSurface(tile){
    if(!tile)return-Infinity;
    return waterDepth(tile)>EPSILON?Number(waterSurfaceZ(tile)):elevation(tile);
  }

  function persistentHintKey(tile,dir){return`${key(tile.x,tile.y)}:${dir}`}

  function snapshotPersistentEdgeDischarge(map){
    const snapshot=new Map();
    for(const tile of map?.tiles||[]){
      for(const[dir,record]of Object.entries(tile?.hydrologyEdgeDischarge||{})){
        const rate=Math.max(0,Number(record?.rate||0));
        if(rate<=EPSILON)continue;
        snapshot.set(persistentHintKey(tile,dir),{
          toX:Number(record.toX),toY:Number(record.toY),rate,
          routeKind:String(record.routeKind||"PERSISTENT")
        });
      }
    }
    return snapshot;
  }

  function writePersistentEdge(from,to,rate,{source="FLOW",routeKind="ROUTED",volumeScale=DISCHARGE_VOLUME_PER_TURN}={}){
    if(!from||!to||rate<=EPSILON)return null;
    const dx=Math.sign(Number(to.x)-Number(from.x)),dy=Math.sign(Number(to.y)-Number(from.y)),dir=edgeDirectionId(dx,dy);
    if(!dir||Math.abs(Number(to.x)-Number(from.x))+Math.abs(Number(to.y)-Number(from.y))!==1)return null;
    const fromSurface=routingSurface(from),toSurface=routingSurface(to);
    const bedDrop=elevation(from)-elevation(to);
    const naturalFrom=Number(from.hydrologyChannelBaseElevation??elevation(from));
    const naturalTo=Number(to.hydrologyChannelBaseElevation??elevation(to));
    const naturalDrop=naturalFrom-naturalTo;
    const record={
      toX:Number(to.x),toY:Number(to.y),dirX:dx,dirY:dy,
      source,routeKind,persistent:true,
      rate:clean(rate),
      transportVolume:clean(rate*Math.max(0,Number(volumeScale||0))),
      fromSurface:roundSigned(fromSurface),toSurface:roundSigned(toSurface),
      surfaceDrop:clean(Math.max(0,fromSurface-toSurface)),
      bedDrop:roundSigned(bedDrop),naturalDrop:roundSigned(naturalDrop),
      cliffDrop:roundSigned(Math.max(bedDrop,naturalDrop,Number(from.hydrologyCascadeDrop||0))),
      authored:authoredCascade(from,to)
    };
    (from.hydrologyEdgeDischarge??={})[dir]=record;
    return record;
  }

  function reconcilePersistentEdgeDischarge(map,{source="FLOW",priorPersistent=null,volumeScale=DISCHARGE_VOLUME_PER_TURN}={}){
    if(!map?.tiles?.length)return[];
    const prior=priorPersistent instanceof Map?priorPersistent:snapshotPersistentEdgeDischarge(map);
    clearPersistentEdgeDischarge(map);

    const by=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),tile]));
    // Generated rivers have already solved their directed source -> junction ->
    // outlet discharge in reconcileRiverDischarge(). That formal Q is the one
    // source of truth for persistent stream edges and every downstream consumer
    // (water sheet, waterfalls, diagnostics). Do NOT route it through a second
    // shortest-distance-from-sources graph: at a confluence the longer branch
    // can enter a cell closer to another source and silently lose all its Q.
    // Off-channel runoff remains represented by measured solver edge transfers.
    if(map.hydrology?.generatedRiverProfile===true){
      const routes=[];
      for(const tile of map.tiles){
        if(tile?.river!==true||tile.hydrologyDrain===true)continue;
        const rate=Math.max(0,Number(tile.hydrologyMeasuredOutflowRate||0));
        if(rate<=EPSILON)continue;
        const dx=Math.sign(Number(tile.flowX||0)),dy=Math.sign(Number(tile.flowY||0));
        if(Math.abs(dx)+Math.abs(dy)!==1)continue;
        const next=by.get(key(tile.x+dx,tile.y+dy));
        if(next?.river!==true)continue;
        // This Q was measured from D during the just-finished step, when
        // its hydraulic-head condition was evaluated. Do not cancel a real
        // transfer because its destination stage changed afterwards.
        const record=writePersistentEdge(tile,next,rate,{source,routeKind:"RIVER",volumeScale});
        if(record)routes.push({fromX:tile.x,fromY:tile.y,...record});
      }
      const active=activeSourceTiles(map);
      map.hydrologyPersistentDischargeSummary={
        source,edges:routes.length,
        totalRate:clean(routes.reduce((sum,route)=>sum+Number(route.rate||0),0)),
        sourceRate:clean(active.reduce((sum,tile)=>sum+sourceDemandRate(tile),0)),
        liveSourceCount:active.length,routedSourceCount:active.length,recession:false
      };
      return routes;
    }
    const graph=new Map();

    const addCandidate=(from,list,seen,to,{kind="GRADIENT",hint=0}={})=>{
      if(!to||!canHoldWater(to)||to===from)return;
      const dx=Math.sign(Number(to.x)-Number(from.x)),dy=Math.sign(Number(to.y)-Number(from.y)),dir=edgeDirectionId(dx,dy);
      if(!dir||Math.abs(Number(to.x)-Number(from.x))+Math.abs(Number(to.y)-Number(from.y))!==1)return;
      const id=key(to.x,to.y);if(seen.has(id))return;
      const head=routingSurface(from)-routingSurface(to);
      const hinted=kind!=="GRADIENT";
      // Equal-surface reaches may still carry a steady discharge. They are allowed
      // only when topology/solver history already establishes direction; discovery
      // without a hint remains strictly downhill.
      if((!hinted&&head<=FLOW_EPSILON)||
         (hinted&&head<-FLOW_EPSILON&&
          !(kind==="RIVER"&&from.hydrologyTransportInitialized===true&&riverRouteHasHead(from,to))))return;
      seen.add(id);
      list.push({to,dir,kind,hint:Math.max(0,Number(hint||0)),head:Math.max(0,head)});
    };

    for(const tile of map.tiles){
      if(!canHoldWater(tile))continue;
      const list=[],seen=new Set();

      // A river reach already owns a formal downstream topology and a channel
      // discharge solved by reconcileRiverDischarge(). Keep that as the primary
      // route even after local storage equalization reaches zero delta.
      const fx=Math.sign(Number(tile.flowX||0)),fy=Math.sign(Number(tile.flowY||0));
      if(tile.river===true&&Math.abs(fx)+Math.abs(fy)===1){
        addCandidate(tile,list,seen,by.get(key(tile.x+fx,tile.y+fy)),{
          kind:"RIVER",
          hint:Math.max(0,Number(tile.hydrologyOutflowRate??tile.discharge??0))
        });
      }

      // A generated river already has one sourced, slope-validated downstream
      // channel. Solver storage can spill into banks/lakes, but must NOT split
      // its perennial source Q into every neighboring low tile: those are
      // different water budgets. This previously lost trunk Q to lakes before
      // the formal off-map outlet even though the river itself was connected.
      const authoredChannel=map.hydrology?.generatedRiverProfile===true&&
        tile.river===true&&Math.abs(fx)+Math.abs(fy)===1;
      // Solver transfers establish real branch topology for non-river sheets,
      // basins, floodwater and newly-created source paths.
      for(const record of (authoredChannel?[]:Object.values(tile?.hydrologyEdgeOutflows||{}))){
        const solverRate=Math.max(0,Number(record?.rate||0));
        if(solverRate<=EPSILON)continue;
        addCandidate(tile,list,seen,by.get(key(record.toX,record.toY)),{kind:"SOLVER",hint:solverRate});
      }

      // Preserve an established continuous branch across subsequent equilibrium
      // passes, provided the current hydraulic surface has not reversed uphill.
      for(const dir of (authoredChannel?[]:["N","E","S","W"])){
        const hint=prior.get(persistentHintKey(tile,dir));if(!hint)continue;
        addCandidate(tile,list,seen,by.get(key(hint.toX,hint.toY)),{kind:"PERSISTENT",hint:hint.rate});
      }

      const cx=Number(tile.hydrologyCascadeToX),cy=Number(tile.hydrologyCascadeToY);
      if(Number.isFinite(cx)&&Number.isFinite(cy)){
        addCandidate(tile,list,seen,by.get(key(cx,cy)),{
          kind:"AUTHORED",
          hint:Math.max(0,Number(tile.hydrologyOutflowRate??tile.discharge??0))
        });
      }

      // Principal flow direction is a topology hint for authored/generated water
      // networks, not a substitute flow magnitude.
      if(Math.abs(fx)+Math.abs(fy)===1){
        addCandidate(tile,list,seen,by.get(key(tile.x+fx,tile.y+fy)),{kind:"PRINCIPAL"});
      }

      // Only an un-routed tile may discover a fresh path from hydraulic gradient.
      if(!list.length&&(waterDepth(tile)>EPSILON||tile.hydrologySource===true)){
        for(const[dx,dy]of DIRS)addCandidate(tile,list,seen,by.get(key(tile.x+dx,tile.y+dy)),{kind:"GRADIENT"});
      }
      if(list.length)graph.set(key(tile.x,tile.y),list);
    }

    const openBoundary=map?.hydrology?.openBoundary===true||map?.generated===true;
    const outletKeys=new Set((map.tiles||[]).filter(tile=>
      tile?.hydrologyDrain===true||tile?.drain===true||(openBoundary&&isBoundaryTile(map,tile))
    ).map(tile=>key(tile.x,tile.y)));
    const reverse=new Map();
    for(const[fromKey,candidates]of graph){
      for(const candidate of candidates){
        const toKey=key(candidate.to.x,candidate.to.y);
        if(!reverse.has(toKey))reverse.set(toKey,new Set());
        reverse.get(toKey).add(fromKey);
      }
    }
    const canReachOutlet=new Set(),outletQueue=[...outletKeys];
    while(outletQueue.length){
      const k=outletQueue.shift();if(canReachOutlet.has(k))continue;
      canReachOutlet.add(k);
      for(const previous of reverse.get(k)||[])if(!canReachOutlet.has(previous))outletQueue.push(previous);
    }

    // An authored source-fed river must be able to send Q INTO a closed
    // geological depression. Requiring an open outlet before routing any Q
    // stranded inflow upstream and prevented the depression from ever filling.
    // The edge network is still a DAG from the source and only downhill/head-
    // valid edges exist; a terminal sink stores the arriving volume in D.
    const storeAtRealSink=map.hydrology?.generatedRiverProfile===true;
    const allSources=activeSourceTiles(map),sources=allSources.filter(tile=>storeAtRealSink||canReachOutlet.has(key(tile.x,tile.y))),seedRates=new Map(),seedTiles=[];
    for(const tile of sources){
      const rate=Math.max(0,sourceDemandRate(tile));
      if(rate<=EPSILON)continue;
      const k=key(tile.x,tile.y);seedRates.set(k,clean(Number(seedRates.get(k)||0)+rate));seedTiles.push(tile);
    }

    // With no live source, retained water is allowed to finish draining through
    // the previously established discharge graph. Only graph roots are seeded and
    // the rate is capped by water physically stored there for this turn.
    if(!seedTiles.length&&prior.size){
      const incoming=new Map(),outgoing=new Map();
      for(const [edgeKey,hint] of prior){
        const fromKey=edgeKey.slice(0,edgeKey.lastIndexOf(':'));
        const toKey=key(hint.toX,hint.toY);
        outgoing.set(fromKey,Number(outgoing.get(fromKey)||0)+Math.max(0,Number(hint.rate||0)));
        incoming.set(toKey,Number(incoming.get(toKey)||0)+Math.max(0,Number(hint.rate||0)));
      }
      const scale=Math.max(EPSILON,Number(volumeScale||DISCHARGE_VOLUME_PER_TURN));
      for(const [fromKey,rate] of outgoing){
        if(Number(incoming.get(fromKey)||0)>EPSILON)continue;
        const tile=by.get(fromKey);if(!tile||waterDepth(tile)<=EPSILON||!canReachOutlet.has(fromKey))continue;
        const residual=Math.min(Math.max(0,rate),waterDepth(tile)/scale);
        if(residual<=EPSILON)continue;
        seedRates.set(fromKey,clean(residual));seedTiles.push(tile);
      }
    }

    const distance=new Map(),queue=[];
    for(const tile of seedTiles){
      const k=key(tile.x,tile.y);
      if(distance.has(k))continue;
      distance.set(k,0);queue.push(tile);
    }
    while(queue.length){
      const tile=queue.shift(),d=Number(distance.get(key(tile.x,tile.y))||0);
      for(const candidate of graph.get(key(tile.x,tile.y))||[]){
        const tk=key(candidate.to.x,candidate.to.y);
        if((!storeAtRealSink&&!canReachOutlet.has(tk))||distance.has(tk))continue;
        distance.set(tk,d+1);queue.push(candidate.to);
      }
    }

    const throughput=new Map(seedRates);

    const ordered=[...map.tiles]
      .filter(tile=>distance.has(key(tile.x,tile.y)))
      .sort((a,b)=>Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y))||0)||compareTileOrder(a,b));

    const routes=[];
    for(const tile of ordered){
      const k=key(tile.x,tile.y);
      let available=Math.max(0,Number(throughput.get(k)||0));
      if(available<=EPSILON)continue;

      if(tile.river===true&&sources.length){
        const formal=Math.max(0,Number(tile.hydrologyOutflowRate??tile.discharge??0));
        available=Math.min(available,formal);
      }
      if(available<=EPSILON)continue;

      const here=Number(distance.get(k)||0);
      const candidates=(graph.get(k)||[]).filter(candidate=>{
        const tk=key(candidate.to.x,candidate.to.y);
        return (storeAtRealSink||canReachOutlet.has(tk))&&Number(distance.get(tk))>here;
      });
      if(!candidates.length)continue;

      let weightTotal=0;
      for(const candidate of candidates){
        candidate.weight=candidate.hint>EPSILON
          ?candidate.hint
          :candidate.kind==="RIVER"||candidate.kind==="AUTHORED"||candidate.kind==="PRINCIPAL"
            ?1
            :Math.pow(Math.max(FLOW_EPSILON,candidate.head),1.5);
        weightTotal+=candidate.weight;
      }
      if(weightTotal<=EPSILON)continue;

      for(const candidate of candidates){
        const rate=clean(available*candidate.weight/weightTotal);
        if(rate<=EPSILON)continue;
        const record=writePersistentEdge(tile,candidate.to,rate,{source,routeKind:candidate.kind,volumeScale});
        if(!record)continue;
        routes.push({fromX:tile.x,fromY:tile.y,...record});
        const tk=key(candidate.to.x,candidate.to.y);
        throughput.set(tk,clean(Number(throughput.get(tk)||0)+rate));
      }
    }

    map.hydrologyPersistentDischargeSummary={
      source,
      edges:routes.length,
      totalRate:clean(routes.reduce((sum,route)=>sum+Number(route.rate||0),0)),
      sourceRate:clean([...seedRates.values()].reduce((sum,rate)=>sum+Number(rate||0),0)),
      liveSourceCount:allSources.length,
      routedSourceCount:sources.length,
      recession:!sources.length&&seedTiles.length>0
    };
    return routes;
  }

  function commitEdgeFlows(map,edgeNet,{source="FLOW",volumeScale=DISCHARGE_VOLUME_PER_TURN}={}){
    if(!map?.tiles?.length)return[];
    const priorPersistent=snapshotPersistentEdgeDischarge(map);
    clearSolverEdgeFlows(map);
    const scale=Math.max(EPSILON,Number(volumeScale||DISCHARGE_VOLUME_PER_TURN)),out=[];
    for(const entry of edgeNet.values()){
      const signed=Number(entry.net||0);if(Math.abs(signed)<=EPSILON)continue;
      const from=signed>0?entry.first:entry.second,to=signed>0?entry.second:entry.first,volume=clean(Math.abs(signed));
      if(volume<=EPSILON)continue;
      const dx=Math.sign(Number(to.x)-Number(from.x)),dy=Math.sign(Number(to.y)-Number(from.y)),dir=edgeDirectionId(dx,dy);if(!dir)continue;
      const fromSurface=waterDepth(from)>EPSILON?elevation(from)+waterDepth(from):Number.isFinite(entry.maxFromSurface)?entry.maxFromSurface:elevation(from);
      const toSurface=waterDepth(to)>EPSILON?elevation(to)+waterDepth(to):elevation(to);
      const bedDrop=elevation(from)-elevation(to),naturalFrom=Number(from.hydrologyChannelBaseElevation??elevation(from)),naturalTo=Number(to.hydrologyChannelBaseElevation??elevation(to)),naturalDrop=naturalFrom-naturalTo;
      const record={
        toX:Number(to.x),toY:Number(to.y),dirX:dx,dirY:dy,source,volume,rate:clean(volume/scale),
        surfaceDrop:clean(Math.max(0,entry.maxHead,fromSurface-toSurface)),fromSurface:roundSigned(fromSurface),toSurface:roundSigned(toSurface),
        bedDrop:roundSigned(bedDrop),naturalDrop:roundSigned(naturalDrop),cliffDrop:roundSigned(Math.max(bedDrop,naturalDrop)),grossVolume:clean(entry.gross)
      };
      (from.hydrologyEdgeOutflows??={})[dir]=record;out.push({fromX:from.x,fromY:from.y,...record});
    }
    map.hydrologyEdgeFlowSummary={
      source,edges:out.length,
      totalVolume:clean(out.reduce((sum,item)=>sum+Number(item.volume||0),0)),
      totalRate:clean(out.reduce((sum,item)=>sum+Number(item.rate||0),0))
    };
    reconcilePersistentEdgeDischarge(map,{source,priorPersistent,volumeScale:scale});
    return out;
  }

  function authoredCascade(from,to){
    return !!from&&!!to&&
      Number(from.hydrologyCascadeToX)===Number(to.x)&&
      Number(from.hydrologyCascadeToY)===Number(to.y)&&
      Number(from.hydrologyCascadeDrop||0)>EPSILON;
  }

  function storedEdgeFlow(from,to){
    if(!from||!to)return null;
    const dir=edgeDirectionId(Math.sign(Number(to.x)-Number(from.x)),Math.sign(Number(to.y)-Number(from.y)));
    const record=dir?from?.hydrologyEdgeOutflows?.[dir]:null;
    if(!record||Number(record.toX)!==Number(to.x)||Number(record.toY)!==Number(to.y))return null;
    return record;
  }

  function storedPersistentDischarge(from,to){
    if(!from||!to)return null;
    const dir=edgeDirectionId(Math.sign(Number(to.x)-Number(from.x)),Math.sign(Number(to.y)-Number(from.y)));
    const record=dir?from?.hydrologyEdgeDischarge?.[dir]:null;
    if(!record||Number(record.toX)!==Number(to.x)||Number(record.toY)!==Number(to.y))return null;
    return record;
  }

  // Canonical per-edge query. Storage equalization and continuous transport are
  // deliberately separate: hydrologyEdgeOutflows is the current solver transfer,
  // hydrologyEdgeDischarge is the sustained source-fed discharge.
  function edgeFlowState(a,b,{minCascadeDrop=.18,minCliffDrop=1.0001}={}){
    if(!a||!b)return null;
    const dx=Number(b.x)-Number(a.x),dy=Number(b.y)-Number(a.y);
    if(Math.abs(dx)+Math.abs(dy)!==1||!canHoldWater(a)||!canHoldWater(b))return null;

    const persistentAB=storedPersistentDischarge(a,b),persistentBA=storedPersistentDischarge(b,a);
    const solverAB=storedEdgeFlow(a,b),solverBA=storedEdgeFlow(b,a);

    let from=null,to=null,persistent=null,solver=null,authored=false;
    if(persistentAB||persistentBA){
      const aRate=Math.max(0,Number(persistentAB?.rate||0)),bRate=Math.max(0,Number(persistentBA?.rate||0));
      if(aRate>=bRate){from=a;to=b;persistent=persistentAB;solver=solverAB;}
      else{from=b;to=a;persistent=persistentBA;solver=solverBA;}
    }else if(solverAB||solverBA){
      const aRate=Math.max(0,Number(solverAB?.rate||0)),bRate=Math.max(0,Number(solverBA?.rate||0));
      if(aRate>=bRate){from=a;to=b;solver=solverAB;}
      else{from=b;to=a;solver=solverBA;}
    }else if(authoredCascade(a,b)){from=a;to=b;authored=true;}
    else if(authoredCascade(b,a)){from=b;to=a;authored=true;}
    else return{flowing:false,cascade:false,a,b,authored:false,reason:"NO_EDGE_FLUX"};

    authored=authored||authoredCascade(from,to)||persistent?.authored===true||solver?.authored===true;
    const fromDepth=waterDepth(from),toDepth=waterDepth(to);
    // Edge records capture the hydraulic head at the instant water crossed the edge.
    // Use that transport surface when storage has already drained from a steep slope;
    // otherwise a real through-flow would disappear visually just because it stores
    // almost no standing water on the intermediate tile.
    const recordedFrom=Number(persistent?.fromSurface??solver?.fromSurface);
    const recordedTo=Number(persistent?.toSurface??solver?.toSurface);
    const fromSurface=Number.isFinite(recordedFrom)?recordedFrom:(fromDepth>EPSILON?Number(waterSurfaceZ(from)):elevation(from));
    const toSurface=Number.isFinite(recordedTo)?recordedTo:(toDepth>EPSILON?Number(waterSurfaceZ(to)):elevation(to));
    const surfaceDrop=Math.max(0,fromSurface-toSurface);
    const bedDrop=elevation(from)-elevation(to);
    const naturalFrom=Number(from.hydrologyChannelBaseElevation??elevation(from));
    const naturalTo=Number(to.hydrologyChannelBaseElevation??elevation(to));
    const naturalDrop=naturalFrom-naturalTo;
    const cliffDrop=Math.max(Number(persistent?.cliffDrop||0),Number(solver?.cliffDrop||0),bedDrop,naturalDrop,authored?Number(from.hydrologyCascadeDrop||0):0);
    const persistentRate=Math.max(0,Number(persistent?.rate||0));
    const solverRate=Math.max(0,Number(solver?.rate||0));
    const solverVolume=Math.max(0,Number(solver?.volume||0));
    const resolvedRate=persistentRate>EPSILON?persistentRate:solverRate;
    const transportVolume=persistentRate>EPSILON
      ?Math.max(0,Number(persistent?.transportVolume||persistentRate*DISCHARGE_VOLUME_PER_TURN))
      :solverVolume;
    // The solver's edgeNet is a history of transfers within its last time
    // step, not proof that a dry, source-free edge still carries water now.
    // Perennial source Q is independent of storage (D may be zero); transient
    // solver flow must retain real water at at least one end of the edge.
    const flowing=persistentRate>EPSILON
      ?transportVolume>EPSILON||fromDepth>EPSILON||toDepth>EPSILON
      :(solverRate>EPSILON||solverVolume>EPSILON)&&fromDepth>EPSILON;
    const cascade=flowing&&
      surfaceDrop>=Math.max(0,Number(minCascadeDrop||0))&&
      (authored||cliffDrop>Math.max(0,Number(minCliffDrop||0)));
    // A non-cliff downhill transport edge is surface runoff. It is deliberately
    // separate from standing waterDepth so a thin moving film does not become a
    // gameplay-depth tile (drowning/buoyancy remain owned by actual storage).
    const sheetFlow=flowing&&!cascade&&surfaceDrop>FLOW_EPSILON&&bedDrop>FLOW_EPSILON;
    const hydraulicPower=clean(resolvedRate*Math.max(0,surfaceDrop));

    return{
      flowing,cascade,sheetFlow,authored,from,to,
      dirX:Math.sign(Number(to.x)-Number(from.x)),dirY:Math.sign(Number(to.y)-Number(from.y)),
      surfaceDrop:clean(surfaceDrop),bedDrop:roundSigned(bedDrop),naturalDrop:roundSigned(naturalDrop),cliffDrop:roundSigned(cliffDrop),
      volume:clean(solverVolume),transportVolume:clean(transportVolume),
      rate:clean(resolvedRate),edgeDischarge:clean(persistentRate),solverRate:clean(solverRate),persistentRate:clean(persistentRate),hydraulicPower,
      fromSurface:roundSigned(fromSurface),toSurface:roundSigned(toSurface),
      reason:persistentRate>EPSILON?"PERSISTENT_EDGE_DISCHARGE":solver?"MEASURED_EDGE_FLUX":authored?"AUTHORED_CASCADE":"NO_EDGE_FLUX"
    };
  }

  function createInfiltrationBudget(map,volumeScale=DISCHARGE_VOLUME_PER_TURN){
    const elapsedTurns=Math.max(0,Number(volumeScale||0))/Math.max(EPSILON,DISCHARGE_VOLUME_PER_TURN),budget=new Map();
    for(const tile of map?.tiles||[]){
      if(!hasSoil(tile))continue;
      const remaining=Math.max(0,soilCapacity(tile)-soilMoisture(tile));
      const allowance=Math.min(remaining,Math.max(0,infiltrationRate(tile))*elapsedTurns);
      if(allowance>EPSILON)budget.set(key(tile.x,tile.y),clean(allowance));
    }
    return budget;
  }

  function absorbStandingWater(map,events=[],source="INFILTRATION",fed=sourceFedWaterKeys(map),budget=null){
    let absorbed=0;
    for(const tile of map?.tiles||[]){
      if(waterDepth(tile)<=EPSILON||!hasSoil(tile))continue;
      const floor=protectedDepth(tile,fed),before=waterDepth(tile),available=Math.max(0,before-floor);if(available<=EPSILON)continue;
      const k=key(tile.x,tile.y),remainingBudget=budget instanceof Map?Math.max(0,Number(budget.get(k)||0)):Infinity;
      if(remainingBudget<=EPSILON)continue;
      const requested=Math.min(available,remainingBudget),excess=saturateSoil(tile,requested,events,source),used=requested-excess;
      if(used>0){
        const sediment=captureSediment(tile);tile.waterDepth=Math.max(floor,before-used);setSediment(tile,sediment);absorbed+=used;
        if(budget instanceof Map)budget.set(k,Math.max(0,remainingBudget-used));
        events.push({type:"WATER_INFILTRATED",x:tile.x,y:tile.y,amount:used,waterDepth:tile.waterDepth,remainingInfiltrationBudget:budget instanceof Map?Number(budget.get(k)||0):null,source});
      }
    }
    return clean(absorbed);
  }

  // Shared one-step conservative transfer for the authored river graph and
  // every lateral lake inlet. Channel and lake compete for exactly the same
  // initial D. A lake's intake is constrained by the shared terrain sill and
  // available opening width, not by a second, independent equilibrium loop.
  function releaseGeneratedRiverStorage(map,events,source,volumeScale,edgeNet=null){
    const by=new Map((map?.tiles||[]).map(tile=>[key(tile.x,tile.y),tile]));
    const rivers=(map?.tiles||[]).filter(tile=>tile?.river===true);
    const delta=new Map(),transfers=[],requests=[],requested=new Map();
    const elapsed=Math.max(0,Number(volumeScale||0))/DISCHARGE_VOLUME_PER_TURN;
    const stepVolume=Math.max(0,Number(volumeScale||0));
    const snap=new Map((map?.tiles||[]).map(tile=>[key(tile.x,tile.y),waterDepth(tile)]));
    const waterline=tile=>elevation(tile)+Number(snap.get(key(tile.x,tile.y))||0);
    // A continuous lake shoreline is NOT a new drain on every river tile.
    // Identify its actual inlet(s) from the connected off-channel water body
    // and the authored upstream-to-downstream river directions. A lake may
    // receive water through its entrance while the main channel carries on.
    const riverDistance=new Map(),riverBranch=new Map(),queue=[];
    for(const tile of rivers)if(tile.hydrologySource===true){
      const k=key(tile.x,tile.y);riverDistance.set(k,0);riverBranch.set(k,k);queue.push(tile);
    }
    for(let head=0;head<queue.length;head++){
      const tile=queue[head],depth=riverDistance.get(key(tile.x,tile.y));
      const next=by.get(key(tile.x+Math.sign(tile.flowX||0),tile.y+Math.sign(tile.flowY||0)));
      if(next?.river!==true)continue;
      const nk=key(next.x,next.y);
      if(!riverDistance.has(nk)||riverDistance.get(nk)>depth+1){
        riverDistance.set(nk,depth+1);
        riverBranch.set(nk,riverBranch.get(key(tile.x,tile.y)));
        queue.push(next);
      }
    }
    const lakeBodies=new Map(),mouths=new Set();
    let lakeId=0;
    for(const start of map?.tiles||[]){
      const startKey=key(start.x,start.y);
      if(start.river===true||!isWater(start)||lakeBodies.has(startKey))continue;
      const component=[],bodyQueue=[start];lakeBodies.set(startKey,lakeId);
      for(let i=0;i<bodyQueue.length;i++){
        const tile=bodyQueue[i];component.push(tile);
        for(const[dx,dy]of DIRS){
          const next=by.get(key(tile.x+dx,tile.y+dy)),nk=next&&key(next.x,next.y);
          if(!next||next.river===true||!isWater(next)||lakeBodies.has(nk))continue;
          lakeBodies.set(nk,lakeId);bodyQueue.push(next);
        }
      }
      const openings=[];
      for(const lakeTile of component)for(const[dx,dy]of DIRS){
        const riverTile=by.get(key(lakeTile.x+dx,lakeTile.y+dy));
        if(riverTile?.river!==true)continue;
        openings.push({lakeTile,riverTile,
          distance:riverDistance.get(key(riverTile.x,riverTile.y))??Number.MAX_SAFE_INTEGER,
          sill:Math.max(elevation(lakeTile),elevation(riverTile))});
      }
      // Choose the first upstream contact as the ordinary lake entrance.
      // Other shoreline segments may still accept D when the river actually
      // overtops their higher banks (the flood condition below).
      openings.sort((a,b)=>a.distance-b.distance||a.sill-b.sill||
        a.riverTile.y-b.riverTile.y||a.riverTile.x-b.riverTile.x||
        a.lakeTile.y-b.lakeTile.y||a.lakeTile.x-b.lakeTile.x);
      const activeBranchMouths=new Set();
      for(const port of openings){
        const origin=riverBranch.get(key(port.riverTile.x,port.riverTile.y))||"UNROUTED";
        if(activeBranchMouths.has(origin))continue;
        // Select an entrance that is actually open at THIS water level;
        // a dry upstream shoreline must not mask a submerged downstream mouth.
        const riverStage=waterline(port.riverTile),lakeStage=waterline(port.lakeTile);
        if(Math.max(riverStage,lakeStage)<=port.sill+EPSILON||
           Math.abs(riverStage-lakeStage)<=EPSILON)continue;
        mouths.add(`${key(port.riverTile.x,port.riverTile.y)}>${key(port.lakeTile.x,port.lakeTile.y)}`);
        activeBranchMouths.add(origin);
      }
      lakeId++;
    }
    const offer=(from,to,amount,kind)=>{
      if(!from||!to||amount<=EPSILON)return;
      const k=key(from.x,from.y);
      requests.push({from,to,amount,kind});
      requested.set(k,Number(requested.get(k)||0)+amount);
    };
    for(const tile of rivers)tile.hydrologyMeasuredOutflowRate=0;
    for(const tile of rivers){
      const available=Math.max(0,waterDepth(tile)-Math.max(baselineDepth(tile),frozenDepth(tile)));
      const mobile=riverMobileFraction(tile,elapsed);
      const mainBudget=available*mobile;
      const dx=Math.sign(Number(tile.flowX||0)),dy=Math.sign(Number(tile.flowY||0));
      const downstream=!tile.hydrologyDrain&&Math.abs(dx)+Math.abs(dy)===1
        ?by.get(key(tile.x+dx,tile.y+dy)):null;
      // Snapshot D bounds travel; the coupled final-stage solve below checks
      // hydraulic head after the network inflows/outflows, including outlets.
      if(downstream?.river===true&&available>EPSILON){
        const head=Math.max(0,waterline(tile)-waterline(downstream));
        const gravity=head>EPSILON?Math.sqrt(2*9.81*head)*.45:0;
        const planned=Math.max(0,Number(tile.hydrologyOutflowRate||0));
        const capacity=Math.max(0,Number(tile.channelCapacity||0));
        const rate=Math.min(capacity,Math.max(planned,gravity));
        offer(tile,downstream,Math.min(mainBudget,rate*stepVolume),"RIVER");
      }
      // Each side has its own physical entrance into an off-channel lake.
      // Dry banks only receive overbank water above the actual shared sill;
      // low lake surfaces receive through the opening. Backwater reverses the
      // same opening when the lake surface rises above the river.
      for(const[sideX,sideY]of DIRS){
        const other=by.get(key(tile.x+sideX,tile.y+sideY));
        if(!other||other.river===true||!canHoldWater(other))continue;
        const sill=Math.max(elevation(tile),elevation(other));
        const isLake=lakeBodies.has(key(other.x,other.y));
        const entrance=`${key(tile.x,tile.y)}>${key(other.x,other.y)}`;
        // The first authored mouth feeds a lake as ordinary throughflow.
        // Other connected shoreline cells are NOT independent full-strength
        // outlets: crossing the side sill also requires overtopping the static
        // carved shoulder (the bank/bed incision authored by MapGenerator).
        // Neither this threshold nor the bankfull geometry depends on live D.
        const bankLip=Math.max(sill,Number(tile.channelBankElevation??sill))+
          Math.max(0,Number(tile.hydrologyChannelIncision||0));
        // Real low basin openings do not have an artificial extra shoulder.
        // All openings still compete for the same conserved D.
        const openPool=other.hydrologyNaturalChannelPool===true&&elevation(other)<elevation(tile);
        if(isLake&&!openPool&&!mouths.has(entrance)&&
           waterline(tile)<=bankLip+EPSILON&&
           waterline(other)<=bankLip+EPSILON)continue;
        const difference=waterline(tile)-waterline(other);
        if(Math.abs(difference)<=EPSILON)continue;
        const from=difference>0?tile:other,to=difference>0?other:tile;
        const fromHead=waterline(from)-Math.max(sill,waterline(to));
        if(fromHead<=EPSILON)continue;
        // A lake inlet shares only the cross-section occupied by this
        // authored river; it is not a full-tile open pipe into every adjacent
        // lake cell. This width exists in the map-generator's geometry data.
        const inletWidth=clamp(Number(tile.hydrologyChannelWidthFraction??.4),.15,.85);
        const crossRate=inletWidth*Math.sqrt(2*9.81*fromHead)*.45;
        const bankBudget=Math.max(0,Number(snap.get(key(from.x,from.y))||0)-Math.max(baselineDepth(from),frozenDepth(from)));
        const bankMobile=riverMobileFraction(from,elapsed);
        offer(from,to,Math.min(bankBudget*bankMobile,crossRate*stepVolume),"LAKE_INLET");
      }
    }
    let moved=0,lakeExchanged=0,lakeInflow=0,lakeReturn=0;
    for(const transfer of requests){
      const {from,to,kind}=transfer;
      const fk=key(from.x,from.y),tk=key(to.x,to.y);
      const floor=Math.max(baselineDepth(from),frozenDepth(from));
      const available=Math.max(0,Number(snap.get(fk)||0)-floor);
      const want=Math.max(EPSILON,Number(requested.get(fk)||0));
      // A single physical travel interval bounds the TOTAL mobilized D,
      // whether it leaves downriver or through one or more lake inlets.
      const mobile=riverMobileFraction(from,elapsed);
      const amount=transfer.amount*Math.min(1,available*mobile/want);
      if(amount<=EPSILON)continue;
      delta.set(fk,Number(delta.get(fk)||0)-amount);
      delta.set(tk,Number(delta.get(tk)||0)+amount);
      transfers.push({...transfer,volume:amount});
      moved+=amount;
      if(kind==="LAKE_INLET"){
        lakeExchanged+=amount;
        if(from.river===true)lakeInflow+=amount;
        else lakeReturn+=amount;
        if(edgeNet)accumulateEdgeTransfer(edgeNet,from,to,amount,waterline(from),waterline(to));
      }else{
        from.hydrologyMeasuredOutflowRate=clean(Number(from.hydrologyMeasuredOutflowRate||0)+amount/Math.max(EPSILON,stepVolume));
      }
    }
    // Conservative, synchronous hydraulic correction of the proposed river
    // transport. Every reach can carry real throughput, but its outward flux
    // must not push the *final* head below the receiving reach's head. Solve
    // pressure against the complete network's inflows, outflows and lake mouths
    // rather than capping each edge in isolation (which dries through-flow).
    for(let iteration=0;iteration<Math.min(rivers.length,32);iteration++){
      let adjusted=false;
      for(const transfer of transfers){
        if(transfer.kind!=="RIVER"||transfer.volume<=EPSILON)continue;
        const {from,to}=transfer,fk=key(from.x,from.y),tk=key(to.x,to.y);
        const fromStage=elevation(from)+Number(snap.get(fk)||0)+Number(delta.get(fk)||0);
        const toDepth=Math.max(0,Number(snap.get(tk)||0)+Number(delta.get(tk)||0));
        // An actual outlet releases in this same physical interval, rather
        // than acting as a dam until the following turn.
        const toRelease=to.hydrologyDrain===true&&isPhysicalOutlet(map,to)
          ?generatedRiverOutletVolume(to,toDepth,stepVolume):0;
        const toStage=elevation(to)+toDepth-toRelease;
        const excess=toStage-fromStage-riverKineticHead(from);
        if(excess<=FLOW_EPSILON)continue;
        const reduced=Math.min(transfer.volume,excess*.5);
        if(reduced<=EPSILON)continue;
        transfer.volume=Math.max(0,transfer.volume-reduced);
        delta.set(fk,Number(delta.get(fk)||0)+reduced);
        delta.set(tk,Number(delta.get(tk)||0)-reduced);
        from.hydrologyMeasuredOutflowRate=clean(Math.max(0,Number(from.hydrologyMeasuredOutflowRate||0)-reduced/Math.max(EPSILON,stepVolume)));
        moved-=reduced;adjusted=true;
      }
      if(!adjusted)break;
    }
    // Use the corrected, actual transfer amounts, not the proposed river Q.
    const sedimentBefore=new Map([...by].map(([k,t])=>[k,sedimentMass(t)])),sedimentDelta=new Map();
    for(const {from,to,volume} of transfers){
      const fk=key(from.x,from.y),tk=key(to.x,to.y),depth=Number(snap.get(fk)||0);
      const amount=depth>EPSILON?volume*Number(sedimentBefore.get(fk)||0)/depth:0;
      sedimentDelta.set(fk,Number(sedimentDelta.get(fk)||0)-amount);sedimentDelta.set(tk,Number(sedimentDelta.get(tk)||0)+amount);
    }
    for(const [k,change] of delta){
      const tile=by.get(k);
      if(tile){setWaterDepth(tile,Math.max(0,Number(snap.get(k)||0)+change),events,source);setSediment(tile,Number(sedimentBefore.get(k)||0)+Number(sedimentDelta.get(k)||0));}
    }
    if(transfers.length)events.push({type:"RIVER_STORED_FLOW",source,edges:transfers.length,
      moved:clean(moved),lakeExchanged:clean(lakeExchanged),
      lakeInflow:clean(lakeInflow),lakeReturn:clean(lakeReturn),
      lakeInletCount:mouths.size,drained:0});
    return transfers.length?[{tiles:transfers.length,moved:clean(moved),
      lakeExchanged:clean(lakeExchanged),lakeInflow:clean(lakeInflow),
      lakeReturn:clean(lakeReturn),lakeInletCount:mouths.size,drained:0}]:[];
  }

  function releaseStoredRiverWater(map,events=[],source="RIVER_RECESSION",volumeScale=DISCHARGE_VOLUME_PER_TURN,edgeNet=null){
    if(map?.hydrology?.generatedRiverProfile===true)
      return releaseGeneratedRiverStorage(map,events,source,volumeScale,edgeNet);
    const reports=[];
    for(const component of riverComponents(map)){
      const by=new Map(component.map(tile=>[key(tile.x,tile.y),tile]));
      const drains=component.filter(tile=>tile?.hydrologyDrain===true);
      if(!drains.length)continue;

      const distance=new Map(),q=[];
      for(const drain of drains){
        const k=key(drain.x,drain.y);
        if(distance.has(k))continue;
        distance.set(k,0);q.push(drain);
      }
      while(q.length){
        const tile=q.shift(),d=Number(distance.get(key(tile.x,tile.y))||0);
        for(const neighbor of riverNeighbors(tile,by)){
          const k=key(neighbor.x,neighbor.y);
          if(distance.has(k))continue;
          distance.set(k,d+1);q.push(neighbor);
        }
      }

      const carried=new Map(component.map(tile=>[key(tile.x,tile.y),0])),carriedSediment=new Map();
      const ordered=[...component].sort((a,b)=>
        Number(distance.get(key(b.x,b.y))||0)-Number(distance.get(key(a.x,a.y))||0)||
        a.y-b.y||a.x-b.x
      );

      let drained=0,moved=0;
      for(const tile of ordered){
        const k=key(tile.x,tile.y);
        const incoming=Math.max(0,Number(carried.get(k)||0));
        // Only the genuine authored non-generated baseline is protected;
        // a hypothetical Q residence depth must not become a D floor.
        const floor=Math.max(Math.min(waterDepth(tile),baselineDepth(tile)),frozenDepth(tile));
        const localExtra=Math.max(0,waterDepth(tile)-floor);
        const available=incoming+localExtra;

        if(available<=0)continue;

        const routeCapacity=tile.hydrologyDrain===true
          ?Number(tile.outletEffectiveCapacity??tile.channelCapacity??0)
          :Number(tile.channelCapacity||0);
        const spareRate=tile.hydrologyDrain===true&&!isPhysicalOutlet(map,tile)
          ?0:Math.max(0,routeCapacity-Number(tile.hydrologyOutflowRate||0));
        const spareVolume=clean(spareRate*Math.max(0,Number(volumeScale||0)));
        const requestedPass=Math.min(available,spareVolume),pass=requestedPass>EPSILON?requestedPass:0;
        const retained=Math.max(0,available-pass);

        // Incoming stored floodwater joins this channel reach. Whatever cannot pass
        // its spare capacity remains here as elevated river stage.
        const prior=sedimentMass(tile)+Number(carriedSediment.get(k)||0);
        const sedimentPass=prior*pass/Math.max(EPSILON,waterDepth(tile)+incoming);
        tile.waterDepth=floor+retained;setSediment(tile,prior-sedimentPass);
        sync(tile,events);

        if(pass<=EPSILON)continue;
        moved+=pass;

        if(tile.hydrologyDrain===true){
          drained+=pass;
          if(sedimentPass>0)events.push({type:"SEDIMENT_DRAINED_OFF_MAP",x:tile.x,y:tile.y,amount:sedimentPass,source});
          events.push({
            type:"RIVER_FLOOD_WATER_DRAINED",
            x:tile.x,y:tile.y,
            source,
            amount:pass,
            spareCapacityRate:clean(spareRate),
            channelCapacity:Number(tile.channelCapacity||0),
            outletEffectiveCapacity:Number(tile.outletEffectiveCapacity??tile.channelCapacity??0),
            outletEfficiency:Number(tile.outletEfficiency||0),
            throughFlow:Number(tile.hydrologyOutflowRate||0)
          });
          continue;
        }

        const here=Number(distance.get(k)||0);
        const downstream=riverNeighbors(tile,by)
          .filter(n=>Number(distance.get(key(n.x,n.y)))<here)
          // A capacity spare is NOT hydraulic head. Generated river pools
          // retain stored D until the water actually reaches a spill rim.
          .filter(n=>tile.hydrologyTransportInitialized!==true||
            elevation(tile)+waterDepth(tile)+incoming+riverKineticHead(tile)+EPSILON>=elevation(n)+waterDepth(n))
          .sort((a,b)=>
            Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y)))||
            a.y-b.y||a.x-b.x
          )[0]||null;

        if(!downstream){
          // No valid downstream route: keep the water in this reach.
          tile.waterDepth=waterDepth(tile)+pass;setSediment(tile,prior);
          sync(tile,events);
          moved-=pass;
          continue;
        }

        const dk=key(downstream.x,downstream.y);
        carried.set(dk,Number(carried.get(dk)||0)+pass);carriedSediment.set(dk,Number(carriedSediment.get(dk)||0)+sedimentPass);
      }

      if(drained>EPSILON||moved>EPSILON){
        reports.push({tiles:component.length,moved:clean(moved),drained:clean(drained)});
      }
    }

    if(reports.length){
      events.push({
        type:"RIVER_FLOOD_RECESSION",
        source,
        moved:clean(reports.reduce((sum,r)=>sum+r.moved,0)),
        drained:clean(reports.reduce((sum,r)=>sum+r.drained,0)),
        components:reports
      });
    }
    return reports;
  }

  function riverDrainBudgets(map,volumeScale=DISCHARGE_VOLUME_PER_TURN){
    const budgets=new Map();
    for(const tile of map?.tiles||[]){
      if(tile?.river!==true||tile?.hydrologyDrain!==true)continue;
      const spareRate=Math.max(0,Number(tile.outletEffectiveCapacity??tile.channelCapacity??0)-Number(tile.hydrologyOutflowRate||0));
      budgets.set(key(tile.x,tile.y),clean(spareRate*Math.max(0,Number(volumeScale||0))));
    }
    return budgets;
  }

  function applyOutlets(map,events=[],source="DRAINAGE",fed=sourceFedWaterKeys(map),outletBudgets=null,volumeScale=DISCHARGE_VOLUME_PER_TURN){
    let drained=0;
    const by=new Map((map?.tiles||[]).map(tile=>[key(tile.x,tile.y),tile]));
    const budgets=outletBudgets||new Map();

    for(const tile of map?.tiles||[]){
      const outlet=isPhysicalOutlet(map,tile);
      if(!outlet||waterDepth(tile)<=EPSILON)continue;

      const floor=protectedDepth(tile,fed);
      const available=Math.max(0,waterDepth(tile)-floor);
      if(available<=EPSILON)continue;

      const k=key(tile.x,tile.y);
      if(!budgets.has(k))budgets.set(k,boundaryDrainBudget(map,tile,fed,by,volumeScale));
      const remaining=Math.max(0,Number(budgets.get(k)||0));
      if(remaining<=EPSILON)continue;

      const amount=Math.min(available,remaining);
      if(amount<=EPSILON)continue;
      budgets.set(k,Math.max(0,remaining-amount));
      exportSediment(tile,amount,events,source);const retained=sedimentMass(tile);tile.waterDepth=Math.max(floor,waterDepth(tile)-amount);setSediment(tile,retained);
      drained+=amount;
      if(tile.river===true&&tile.hydrologyDrain===true&&map?.hydrology?.generatedRiverProfile===true){
        tile.hydrologyMeasuredOutletVolume=clean(Number(tile.hydrologyMeasuredOutletVolume||0)+amount);
      }
      const profile=outletProfile(map,tile,by);
      if(profile){
        tile.outletEfficiency=profile.efficiency;
        tile.outletApproachSlope=profile.approachSlope;
        tile.outletOpenWidth=profile.openWidth;
      }
      events.push({
        type:tile.river===true&&tile.hydrologyDrain===true?"RIVER_THROUGHFLOW_DRAINED":"WATER_DRAINED_OFF_MAP",
        x:tile.x,y:tile.y,
        amount,
        source,
        protectedDepth:floor,
        capacityLimited:true,
        outletEfficiency:Number(profile?.efficiency||0),
        outletApproachSlope:Number(profile?.approachSlope||0),
        outletOpenWidth:Number(profile?.openWidth||0),
        remainingOutletBudget:Number(budgets.get(k)||0)
      });
    }
    return drained;
  }

  // A physical environment turn owns exactly ONE transport, infiltration and
  // outlet budget. Earlier, each rainfall / source / thaw / evaporation call
  // advanced a full river reach separately, while a snow-only turn could
  // advance none. This is a transient scope within the existing HydrologyEngine:
  // never a second water store, clock, engine or long-lived terrain state.
  const environmentSteps=new WeakMap();
  function beginEnvironmentTurn(map){
    if(!map||environmentSteps.has(map))throw new Error("HYDROLOGY_ENVIRONMENT_TURN_ALREADY_ACTIVE");
    environmentSteps.set(map,{requestedSources:new Set(),riverPulse:false,requestedCalls:0});
  }
  function abortEnvironmentTurn(map){environmentSteps.delete(map);}
  function endEnvironmentTurn(map,{events=[],source="ENVIRONMENT_TURN"}={}){
    const step=environmentSteps.get(map);
    if(!step)throw new Error("HYDROLOGY_ENVIRONMENT_TURN_NOT_ACTIVE");
    environmentSteps.delete(map);
    // Advance even if no water was injected this turn: flood recession does
    // not stop merely because snowfall, not rain, is the active weather.
    redistribute(map,{source,events,riverPulse:step.riverPulse});
    const drainage=outletSpillAudit(map);
    map.hydrologyDrainageAudit=drainage;
    events.push({type:"HYDROLOGY_OUTLET_CONNECTIVITY",source,...drainage});
    events.push({type:"HYDROLOGY_PHYSICAL_STEP",source,
      transportSteps:1,deferredRedistributions:step.requestedCalls,
      requestedSources:[...step.requestedSources]});
    return events;
  }

  function redistribute(map,{source="FLOW",events=[],riverPulse=false,volumeScale=DISCHARGE_VOLUME_PER_TURN}={}){
    if(!map?.tiles?.length)return events;
    const pending=environmentSteps.get(map);
    if(pending){
      pending.requestedCalls++;
      pending.requestedSources.add(source);
      pending.riverPulse ||= riverPulse;
      return events;
    }

    const profiler=globalThis.CardTacticsDiagnostics;
    const profileStart=profiler?.isEnabled?.()?globalThis.performance?.now?.():null;
    // Outlet accounting belongs to this one physical flow step.
    if(map?.hydrology?.generatedRiverProfile===true){
      for(const tile of map.tiles||[])if(tile.hydrologyDrain===true){
        tile.hydrologyMeasuredOutletVolume=0;
        tile.hydrologyMeasuredOutletRate=0;
      }
    }
    const riverReports=reconcileRiverDischarge(map,{
      events,
      applyOverflow:riverPulse,
      volumeScale:Math.max(0,Number(volumeScale||0)),
      source
    });

    const overloadedKeys=new Set();
    if(riverPulse){
      for(const tile of map.tiles){
        if(tile?.river===true&&Number(tile.hydrologyOverflowRate||0)>EPSILON){
          overloadedKeys.add(key(tile.x,tile.y));
        }
      }
    }

    const beforeDepth=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),waterDepth(tile)]));
    const beforeVolume=totalWater(map);
    const by=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),tile]));
    const fed=sourceFedWaterKeys(map);
    const outletBudgets=outletDrainBudgets(map,fed,volumeScale);
    const generatedOutlets=map.hydrology?.generatedRiverProfile===true
      ?map.tiles.filter(t=>t.river===true&&t.hydrologyDrain===true&&isPhysicalOutlet(map,t)):[];
    // River outlets are solved once, after same-step inflow. Other physical
    // outlets retain the existing shared drain budget.
    for(const tile of generatedOutlets)outletBudgets.set(key(tile.x,tile.y),0);
    // One infiltration budget per physical hydrology step. The flow solver may
    // iterate many times to converge, but those iterations do not advance time.
    const infiltrationBudget=createInfiltrationBudget(map,volumeScale);
    const edgeNet=new Map();
    const topology=flowTopology(map,by,fed);
    const initialOutletDrain=applyOutlets(map,events,source,fed,outletBudgets,volumeScale);
    const recession=releaseStoredRiverWater(map,events,source,volumeScale,edgeNet);
    let iterations=0,maxDelta=0,totalDrained=clean(initialOutletDrain+recession.reduce((sum,r)=>sum+r.drained,0)),totalAbsorbed=0;

    // flow -> infiltration -> capacity-limited outlet drainage -> flow again
    // The generated watershed already has a physical one-reach transport step.
    // Apply ONE synchronous lake/terrain equalization pass per environmental
    // step as well; 256 solver passes were silently spreading lake water across
    // the whole basin and pulling river D sideways in a single turn.
    const iterationLimit=map?.hydrology?.generatedRiverProfile===true?1:MAX_FLOW_ITERATIONS;
    for(;iterations<iterationLimit;iterations++){
      maxDelta=flowIteration(map,by,fed,edgeNet,topology);

      const absorbed=absorbStandingWater(map,events,source,fed,infiltrationBudget);
      for(const tile of generatedOutlets)outletBudgets.set(key(tile.x,tile.y),generatedRiverOutletVolume(tile,waterDepth(tile),volumeScale));
      const drained=applyOutlets(map,events,source,fed,outletBudgets,volumeScale);
      totalAbsorbed+=absorbed;
      totalDrained+=drained;

      if(maxDelta<FLOW_EPSILON&&absorbed<EPSILON&&drained<EPSILON)break;
    }

    let changed=0;
    const overbank=[];
    for(const tile of map.tiles){
      const sediment=captureSediment(tile);tile.waterDepth=waterDepth(tile);setSediment(tile,sediment);
      const old=Number(beforeDepth.get(key(tile.x,tile.y))||0),now=waterDepth(tile);

      if(Math.abs(now-old)>FLOW_EPSILON){
        changed++;
        events.push({
          type:"WATER_FLOW",
          x:tile.x,y:tile.y,
          fromDepth:old,
          waterDepth:now,
          waterSurfaceZ:now>0?elevation(tile)+now:null,
          source
        });
      }

      if(riverPulse&&tile.river!==true&&now>old+FLOW_EPSILON){
        const adjacentOverload=DIRS.some(([dx,dy])=>overloadedKeys.has(key(tile.x+dx,tile.y+dy)));
        if(adjacentOverload)overbank.push({x:tile.x,y:tile.y,fromDepth:old,waterDepth:now});
      }

      sync(tile,events);
    }

    if(map?.hydrology?.generatedRiverProfile===true){
      const time=Math.max(EPSILON,Number(volumeScale||0));
      for(const tile of map.tiles||[])if(tile.hydrologyDrain===true){
        tile.hydrologyMeasuredOutletRate=clean(Number(tile.hydrologyMeasuredOutletVolume||0)/time);
      }
    }
    remobilizeSediment(map,edgeNet,Math.max(0,Number(volumeScale)||0),events);
    commitEdgeFlows(map,edgeNet,{source,volumeScale});

    if(overbank.length){
      events.push({
        type:"RIVER_OVERBANK_FLOOD",
        source,
        floodedTiles:overbank.length,
        tiles:overbank
      });
    }

    const afterVolume=totalWater(map);
    if(changed||totalDrained>EPSILON||riverReports.some(report=>report.overloaded)){
      events.push({
        type:"HYDROLOGY_REBALANCED",
        source,
        changedTiles:changed,
        iterations:iterations+1,
        beforeVolume,
        afterVolume,
        surfaceWater:surfaceWaterVolume(map),
        soilWater:soilWaterVolume(map),
        drained:clean(totalDrained),
        absorbed:clean(totalAbsorbed),
        maxDelta,
        riverOverloaded:riverReports.some(report=>report.overloaded)
      });
    }

    reconcileRiverDischarge(map,{events,applyOverflow:false,source});
    const flowBudget=riverFlowBudget(map);
    map.hydrologyFlowBudget=flowBudget;
    if(flowBudget.sourceCount||flowBudget.outletCount){
      events.push({type:"RIVER_FLOW_BUDGET",source,...flowBudget});
    }
    if(profileStart!=null){const elapsed=globalThis.performance.now()-profileStart;profiler.recordHydrologyWork?.(elapsed,Math.min(iterations+1,iterationLimit),changed);profiler.recordPerf?.("hydrology.redistribute",elapsed);}
    return events;
  }

  function evaporateUnfedWater(map,{amount=EVAPORATION_PER_CLEAR_TURN,source="CLIMATE_EVAPORATION"}={}){
    const events=[];if(!map?.tiles?.length)return events;const fed=sourceFedWaterKeys(map),rate=Math.max(0,Number(amount||0));let evaporated=0,changedTiles=0;
    for(const tile of map.tiles){const before=waterDepth(tile);if(before<=EPSILON)continue;const floor=protectedDepth(tile,fed),removable=Math.max(0,before-floor);if(removable<=EPSILON)continue;
      // Evaporation is proportional to exposed water area. A narrow channel
      // occupies less area than a flooded tile; its width evolves with level.
      // The existing 3x3 terrain geometry remains the rendering authority.
      const bankHeight=Number(tile.channelBankElevation);
      const bankDepth=Number.isFinite(bankHeight)?Math.max(.15,bankHeight-elevation(tile)):1;
      const baseWidth=clamp(Number(tile.hydrologyChannelWidthFraction??.40),.15,.85);
      const wetFraction=tile.river===true?clamp(baseWidth+(1-baseWidth)*(before/bankDepth),baseWidth,1):1;
      // Climate exposure is a per-turn hydrologic rate. Convert that rate
      // through the SAME time-to-volume factor as real source discharge,
      // then apply the channel's actually exposed wetted surface fraction.
      // Otherwise a clear day evaporates more D per tile than a perennial
      // source can replenish along an entire river reach.
      const evaporatedVolume=rate*DISCHARGE_VOLUME_PER_TURN*wetFraction;
      const removed=Math.min(removable,evaporatedVolume);if(removed<=EPSILON)continue;
      const sediment=captureSediment(tile);tile.waterDepth=before-removed;setSediment(tile,sediment);evaporated+=before-tile.waterDepth;changedTiles++;events.push({type:"WATER_REDUCED",x:tile.x,y:tile.y,elevation:elevation(tile),fromDepth:before,waterDepth:tile.waterDepth,waterSurfaceZ:tile.waterDepth>0?elevation(tile)+tile.waterDepth:null,source});sync(tile,events);}
    if(changedTiles){redistribute(map,{source,events});events.push({type:"SURFACE_WATER_EVAPORATED",source,changedTiles,amount:evaporated});}return events;
  }

  function addWater(tile,amount,events=[]){if(!tile)return 0;const incoming=Math.max(0,Number(amount||0)),excess=saturateSoil(tile,incoming,events,"ACCUMULATION"),before=waterDepth(tile),next=before+excess;return Math.max(0,setWaterDepth(tile,next,events,"ACCUMULATION"));}
  function removeWater(tile,amount,events=[]){if(!tile)return 0;const before=waterDepth(tile),next=Math.max(frozenDepth(tile),before-Math.max(0,Number(amount||0)));setWaterDepth(tile,next,events,"DRAINAGE");return before-waterDepth(tile);}

  // Cardinal contact with an existing liquid column establishes the physical
  // flood reference. A dry isolated basin is still allowed; terrain/flow, not
  // a synthetic WATER flag or a unit-specific corridor, determines connection.
  function floodArea(map,tiles,{surfaceRise=1,source="FLOOD",intercept=null,maxVolume=Infinity,volumePerTile=null,absoluteSurface=null,compactReceipt=false}={}){
    const events=[],area=[...new Set((tiles||[]).filter(tile=>tile&&canHoldWater(tile)))];if(!area.length)return events;
    const by=new Map((map?.tiles||[]).map(t=>[key(t.x,t.y),t]));
    const existingSurfaces=area.map(waterSurfaceZ).filter(value=>value!=null&&Number.isFinite(value));
    for(const tile of area)for(const [dx,dy] of DIRS){
      const neighbor=by.get(key(tile.x+dx,tile.y+dy));
      if(!canHoldWater(neighbor)||liquidDepth(neighbor)<=EPSILON||globalThis.ClimateEngine?.isSolidIce?.(neighbor))continue;
      const surface=waterSurfaceZ(neighbor);
      if(surface>elevation(tile))existingSurfaces.push(surface);
    }
    const baseSurface=existingSurfaces.length?Math.max(...existingSurfaces):Math.min(...area.map(elevation)),
      targetSurface=Number.isFinite(absoluteSurface)?absoluteSurface:baseSurface+Math.max(0,Number(surfaceRise||0));let injectedVolume=0;
    const facilityContacts=globalThis.EnvironmentObjectEngine?.activeFacilities?.(map)?.length?[]:null;
    const ordered=volumePerTile==null?[...area].sort((a,b)=>elevation(a)-elevation(b)||a.y-b.y||a.x-b.x):area;
    for(const tile of ordered){
      const before=waterDepth(tile),required=Math.max(before,targetSurface-elevation(tile));
      const delivered=Math.min(maxVolume-injectedVolume,volumePerTile==null?Math.max(0,required-before):Math.max(0,Number(volumePerTile)||0));
      if(!delivered)continue;
      const remaining=typeof intercept==="function"?Math.max(0,Math.min(delivered,Number(intercept(tile,delivered,events)))):delivered;
      if(volumePerTile!=null||Number.isFinite(maxVolume)){if(remaining>0)addWater(tile,remaining,events);}
      else {const sediment=captureSediment(tile);tile.waterDepth=before+remaining;setSediment(tile,sediment);}
      if(facilityContacts&&remaining>0)facilityContacts.push(tile);
      injectedVolume+=delivered;
    }
    if(facilityContacts?.length)globalThis.EnvironmentObjectEngine.resolveFacilityWater(map,facilityContacts,{events,source});
    redistribute(map,{source,events});
    // A volume pulse (e.g. tsunami) has its own contact receipt already; avoid
    // allocating a second whole-board snapshot during that animation.
    if(volumePerTile==null)events.push({type:"FLOOD_AREA_RESOLVED",source,targetSurface,injectedVolume,tiles:compactReceipt?area.map(({x,y})=>({x,y})):(map?.tiles||[]).map(tile=>({x:tile.x,y:tile.y,elevation:elevation(tile),waterDepth:waterDepth(tile),waterSurfaceZ:waterSurfaceZ(tile),soilMoisture:soilMoisture(tile)}))});
    return events;
  }

  // Bounded, read-only transfer planning for real water. Gather uses the
  // selected basin cell; guide distributes into its lower cardinal neighbors.
  // All donors must touch a receiver and be able to reach its physical bed.
  // Source-fed baseline/ice and a shallow liquid connection are never drained.
  // Read-only planning for local water operations. Keep live tile references
  // for the immediate transaction only. No terrain or source data comes from clients.
  function planLocalWater(map,center,rule){
    if(!(rule?.volume>0)||!["GUIDE","FLOOD"].includes(rule.mode))return null;
    const tactical=globalThis.TacticalEngine;
    const at=(x,y)=>tactical?.tile?tactical.tile(map,x,y):tileAt(map,x,y);
    const usable=t=>canHoldWater(t)&&!(t.lavaDepth>0)&&!globalThis.ClimateEngine?.isSolidIce?.(t)&&
      !tactical?.isBlockedByObject?.(map,t.x,t.y);
    if(!usable(center))return null;
    const adjacent=t=>DIRS.map(([dx,dy])=>at(t.x+dx,t.y+dy))
      .filter(n=>usable(n)&&tactical?.passageContact?.(map,t,n)!==false);
    const level=t=>elevation(t)+waterDepth(t);
    const banks=adjacent(center),sources=banks.filter(t=>liquidDepth(t)>(rule.connectionDepth??.25)&&level(t)>level(center));
    if(!sources.length)return null;
    if(rule.mode==="GUIDE"){
      const plan=planWaterTransfer(map,center,rule);
      return plan?.transfers.every(({donor,receiver})=>adjacent(receiver).includes(donor)&&
        (receiver===center||banks.includes(receiver)))?plan:null;
    }
    const absoluteSurface=Math.max(...sources.map(level))+Math.max(0,rule.surfaceRise??1);
    const area=new Set([center]);
    let frontier=[center];
    for(let i=0;i<rule.radius&&frontier.length;i++){
      const next=[];
      for(const from of frontier)for(const tile of adjacent(from))if(!area.has(tile)&&elevation(tile)<absoluteSurface){
        area.add(tile);next.push(tile);
      }
      frontier=next;
    }
    return {area:[...area],absoluteSurface};
  }
  function applyLocalWater(map,center,rule,plan,options){
    if(rule.mode==="GUIDE")return transferWater(map,center,rule,options,plan);
    return floodArea(map,plan.area,{...options,maxVolume:rule.volume,absoluteSurface:plan.absoluteSurface});
  }
  function planWaterTransfer(map,center,{mode="GATHER",volume=2,connectionDepth=.25}={}){
    if(!map?.tiles||!center||!["GATHER","GUIDE"].includes(mode)||!(volume>0))return null;
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const target=by.get(key(center.x,center.y));
    const usable=t=>canHoldWater(t)&&!globalThis.ClimateEngine?.isSolidIce?.(t)&&!(Number(t.lavaDepth||0)>0);
    if(!usable(target))return null;
    const receivers=[target];
    if(mode==="GUIDE")for(const [dx,dy] of DIRS){
      const t=by.get(key(target.x+dx,target.y+dy));if(usable(t)&&elevation(t)<=elevation(target)&&liquidDepth(t)<connectionDepth)receivers.push(t);
    }
    const receiverKeys=new Set(receivers.map(t=>key(t.x,t.y))),fed=sourceFedWaterKeys(map),deductions=new Map(),transfers=[];
    let left=Number(volume);
    for(const receiver of receivers.sort((a,b)=>elevation(a)+waterDepth(a)-elevation(b)-waterDepth(b)||compareTileOrder(a,b))){
      const donors=DIRS.map(([dx,dy])=>by.get(key(receiver.x+dx,receiver.y+dy))).filter(t=>usable(t)&&!receiverKeys.has(key(t.x,t.y))&&liquidDepth(t)>connectionDepth&&waterSurfaceZ(t)>elevation(receiver))
        .sort((a,b)=>waterSurfaceZ(b)-waterSurfaceZ(a)||compareTileOrder(a,b));
      for(const donor of donors){
        if(left<=EPSILON)break;
        const floor=Math.max(protectedDepth(donor,fed),frozenDepth(donor)+connectionDepth);
        const available=Math.max(0,waterDepth(donor)-floor-(deductions.get(donor)||0));
        const amount=Math.min(left,available,mode==="GUIDE"?Number(volume)/receivers.length:Number(volume));
        if(amount<=EPSILON)continue;
        transfers.push({donor,receiver,amount});deductions.set(donor,(deductions.get(donor)||0)+amount);left-=amount;
      }
    }
    return transfers.length?{transfers,volume:Number(volume)-left}:null;
  }
  function transferWater(map,center,rule,{source="WATER_TRANSFER",intercept=null}={},plan=planWaterTransfer(map,center,rule)){
    if(!plan)return[];
    const events=[];let evaporated=0;
    for(const {donor,receiver,amount} of plan.transfers){
      const before=waterDepth(donor),sediment=captureSediment(donor),carried=before>0?sediment*amount/before:0;
      donor.waterDepth=before-amount;setSediment(donor,sediment-carried);
      const remaining=typeof intercept==="function"?Math.max(0,Math.min(amount,Number(intercept(receiver,amount,events)))):amount;
      const destSediment=captureSediment(receiver);
      receiver.waterDepth=waterDepth(receiver)+remaining;setSediment(receiver,destSediment+carried);
      evaporated+=amount-remaining;
      events.push({type:"WATER_TRANSFER",source,from:{x:donor.x,y:donor.y},to:{x:receiver.x,y:receiver.y},amount,deliveredVolume:remaining});
    }
    redistribute(map,{source,events});
    events.push({type:"WATER_TRANSFER_RESOLVED",source,mode:rule.mode,transferredVolume:plan.volume,interceptedVolume:evaporated,tiles:[...new Set(plan.transfers.flatMap(t=>[t.donor,t.receiver]))].map(({x,y})=>({x,y}))});
    return events;
  }

  // Several changes from the same impact are one terrain operation. Use the
  // same elevation event and one water redistribution, not one per melted tile.
  function deformTerrainBatch(map,edits,{source="TERRAIN_DEFORMATION"}={}){
    const events=[];
    for(const {x,y,deltaElevation=0,setElevation=null} of edits||[]){
      const tile=tileAt(map,x,y);if(!tile)continue;
      const before=elevation(tile),after=setElevation==null?before+Number(deltaElevation||0):Number(setElevation);
      if(!Number.isFinite(after)||after===before)continue;
      const beforeDepth=waterDepth(tile);tile.elevation=after;tile.waterDepth=beforeDepth;
      events.push({type:"ELEVATION_CHANGED",x,y,from:before,to:after,waterDepth:beforeDepth,source});
    }
    if(events.length)redistribute(map,{source,events});
    return events;
  }
  function deformTerrain(map,x,y,{deltaElevation=0,setElevation=null,source="TERRAIN_DEFORMATION"}={}){
    return deformTerrainBatch(map,[{x,y,deltaElevation,setElevation}],{source});
  }

  function applyRain(map,{heavy=false,amount=null,source=null,intercept=null}={}){
    const resolvedAmount=Math.max(0,Number(amount??(heavy?HEAVY_RAIN_FILL_PER_EVENT:RAIN_FILL_PER_EVENT))),events=[];amount=resolvedAmount;const rainSource=source||(heavy?"HEAVY_RAIN":"RAIN");
    let inputWater=0;
    for(const tile of map?.tiles||[]){
      if(!canHoldWater(tile))continue;
      // Climate precipitation is real volume. Fire can vaporize some before it
      // enters soil, runoff or standing water. Hydrology owns the remainder.
      const received=typeof intercept==="function"?Math.max(0,Math.min(amount,Number(intercept(tile,amount,events)))):amount;
      if(received<=0)continue;
      inputWater+=received;
      if(isWater(tile)){const sediment=captureSediment(tile),before=waterDepth(tile);tile.waterDepth=before+received;setSediment(tile,sediment);events.push({type:"WATER_ACCUMULATED",x:tile.x,y:tile.y,elevation:elevation(tile),fromDepth:before,waterDepth:tile.waterDepth,waterSurfaceZ:elevation(tile)+tile.waterDepth,source:rainSource});continue;}
      const excess=hasSoil(tile)&&!TerrainMaterial.bedComposition(tile)?saturateSoil(tile,received,events,rainSource):received;
      if(excess>0){const sediment=captureSediment(tile),before=waterDepth(tile);tile.waterDepth=before+excess;setSediment(tile,sediment);events.push({type:"SURFACE_RUNOFF",x:tile.x,y:tile.y,amount:excess,source:rainSource});}
    }
    events.push({type:"RAIN_PRECIPITATION_WATER_INPUT",source:rainSource,volume:inputWater});
    redistribute(map,{source:rainSource,events,riverPulse:true});return events;
  }

  function drySoil(map,{amount=DRYING_PER_CLEAR_TURN,source="DRYING"}={}){
    const events=[];
    for(const tile of map?.tiles||[]){if(waterDepth(tile)>EPSILON||!hasSoil(tile))continue;const before=soilMoisture(tile);if(before<=0)continue;const dryAmount=baseTerrain(tile)==="SAND"?Math.max(Number(amount||0),SAND_DRYING_PER_CLEAR_TURN):Math.max(0,Number(amount||0)),next=Math.max(0,before-dryAmount);tile.soilMoisture=next;if(next!==before)events.push({type:"SOIL_MOISTURE_CHANGED",x:tile.x,y:tile.y,from:before,to:next,source});if(tile.terrain==="MUD"&&next<=EPSILON&&!Number(tile.massFlowResidue||0)){tile.terrain="PLAIN";if(next===0)delete tile.soilMoisture;events.push({type:"MUD_DRY",x:tile.x,y:tile.y,source});}}
    if((map?.tiles||[]).some(tile=>tile?.river===true))redistribute(map,{source,events,riverPulse:false});
    return events;
  }

  return Object.freeze({
    WATERLINE,RAIN_FILL_PER_EVENT,HEAVY_RAIN_FILL_PER_EVENT,STORM_RAIN_FILL_PER_EVENT,NATURAL_WATER_DEPTH,
    SOIL_SATURATION_CAPACITY,SAND_SOIL_CAPACITY,DRYING_PER_CLEAR_TURN,SAND_DRYING_PER_CLEAR_TURN,EVAPORATION_PER_CLEAR_TURN,
    PLAIN_INFILTRATION_PER_TURN,FOREST_INFILTRATION_PER_TURN,MUD_INFILTRATION_PER_TURN,SAND_INFILTRATION_PER_TURN,
    EPSILON,FLOW_EPSILON,MAX_FLOW_ITERATIONS,MAX_DRAIN_CYCLES,FLOW_RELAXATION,DISCHARGE_VOLUME_PER_TURN,DEFAULT_SOURCE_DISCHARGE,MIN_CHANNEL_CAPACITY_FACTOR,MAX_CHANNEL_CAPACITY_FACTOR,
    initializeMap,normalizeRiverNetwork,isPhysicalOutlet,outletSpillAudit,refreshRiverChannelCapacity,refreshOutletHydraulics,outletProfile,outletDrainBudgets,reconcileRiverDischarge,releaseStoredRiverWater,riverFlowBudget,activeSourceTiles,updateSourceYields,advanceSources,settleInitialSources,sourceRecessionActive,deactivateSource,advanceSourceRecession,edgeFlowState,reconcilePersistentEdgeDischarge,clearEdgeFlows,tileAt,elevation,waterDepth,waterSurfaceZ,isWater,connectedWaterBody,sourceFedWaterKeys,captureSourceBaselines,fillCapacity,
    hasSoil,soilCapacity,soilMoisture,infiltrationRate,surfaceWaterVolume,soilWaterVolume,totalWater,waterInventory,frozenDepth,liquidDepth,
    beginEnvironmentTurn,endEnvironmentTurn,abortEnvironmentTurn,
    sedimentMass,suspendSediment,settleSediment,setGroundMaterial,setWaterDepth,addWater,removeWater,redistribute,evaporateUnfedWater,floodArea,planLocalWater,applyLocalWater,planWaterTransfer,transferWater,deformTerrain,deformTerrainBatch,applyRain,drySoil
  });
})();
globalThis.HydrologyEngine=HydrologyEngine;
