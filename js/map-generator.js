import {MassFlowEngine} from "./mass-flow-engine.js";
import {VOLCANO,isDeepVolcanicLava} from "./map-database.js";
import {TerrainMaterial} from "./terrain-database.js";
import {CharacterDatabase} from "./character-database.js";
const BED_MATERIALS=TerrainMaterial.bedMaterials;
export const MapGenerator=(()=>{
  "use strict";

  const SIZE_PRESETS=Object.freeze({
    SMALL:Object.freeze({id:"SMALL",label:"小型",width:14,height:10,minElevation:-2,maxElevation:4,forestClusters:3,rocks:4}),
    MEDIUM:Object.freeze({id:"MEDIUM",label:"中型",width:20,height:14,minElevation:-3,maxElevation:5,forestClusters:5,rocks:6}),
    LARGE:Object.freeze({id:"LARGE",label:"大型",width:26,height:18,minElevation:-4,maxElevation:6,forestClusters:7,rocks:8}),
    XLARGE:Object.freeze({id:"XLARGE",label:"超大型",width:32,height:22,minElevation:-4,maxElevation:7,forestClusters:10,rocks:11})
  });

  const DIRS=[[1,0],[-1,0],[0,1],[0,-1]],key=(x,y)=>`${x},${y}`;
  const RIVER_GENTLE_STEP=.008;
  const LAND_DRAINAGE_GRADE=.015;
  const RIVER_CASCADE_BED_DROP=1.0001;
  const HIGH_SPRING_SOURCE_CHANCE=.40;
  const HIGH_SPRING_MIN_ELEVATION=1;
  // Source strength is selected once from the map seed, not re-rolled every
  // environment turn. This supplies REAL Hydrology Q (not a visual-only width).
  // The two source types have distinct catchment sizes; low, normal and high
  // yield regimes preserve shallow creeks while allowing genuinely strong rivers.
  const SOURCE_YIELD_REGIMES=Object.freeze({
    // The old yields were different on paper, but the typical Q was almost
    // indistinguishable after a 1.0-rated downstream channel bottleneck. Keep
    // genuine small creeks; let the other watersheds have meaningful discharge.
    OFF_MAP_SOURCE:Object.freeze([[.60,1.30,.23],[1.80,3.60,.48],[4.50,7.50,.29]]),
    SPRING_SOURCE:Object.freeze([[.45,1.00,.34],[1.30,2.60,.48],[3.00,4.80,.18]])
  });
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const inBounds=(w,h,x,y)=>x>=0&&y>=0&&x<w&&y<h;
  const tileAt=(map,x,y)=>map.tiles.find(t=>t.x===x&&t.y===y)||null;

  function hashSeed(seed){let h=2166136261>>>0;for(const ch of String(seed??"CARD_TACTICS")){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}return h||0x6d2b79f5;}
  function createRandom(seed){let a=hashSeed(seed)>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
  function randomSeed(){if(globalThis.crypto?.getRandomValues){const a=new Uint32Array(1);globalThis.crypto.getRandomValues(a);return a[0]>>>0;}return((Date.now()>>>0)^Math.floor(Math.random()*0xffffffff))>>>0;}
  // Independent seeded stream: choosing a source strength cannot change terrain,
  // rocks, forest generation, or spring placement for the same map seed.
  function generatedSourceYield(map,tile,kind){
    const regimes=SOURCE_YIELD_REGIMES[kind];
    if(!regimes||!tile)return 0;
    const random=createRandom(`${Number(map?.seed)>>>0}:SOURCE_YIELD:${kind}:${tile.x},${tile.y}`);
    const choice=random();
    let cumulative=0;
    for(const [low,high,weight] of regimes){
      cumulative+=weight;
      if(choice<cumulative)return Math.round((low+(high-low)*random())*10000)/10000;
    }
    const last=regimes[regimes.length-1];
    return Math.round((last[0]+(last[1]-last[0])*random())*10000)/10000;
  }
  function preset(size){return SIZE_PRESETS[String(size||"MEDIUM").toUpperCase()]||SIZE_PRESETS.MEDIUM;}

  function roomMapPreset(scenario){
    const base=preset(scenario?.mapSize);
    if(scenario?.mode!=="PVE_COOP")return base;
    const spec=VOLCANO.dungeon.segments[base.id];
    if(!spec)return base;
    return {...base,width:spec.maze[0],height:spec.maze[1],arenaWidth:spec.arena[0],arenaHeight:spec.arena[1]};
  }

  function smooth(field,w,h,passes=4){
    let cur=field;
    for(let p=0;p<passes;p++){
      const next=Array.from({length:h},()=>Array(w).fill(0));
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let total=cur[y][x]*2,weight=2;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(!inBounds(w,h,nx,ny))continue;
          const ww=(dx===0||dy===0)?1:.55;total+=cur[ny][nx]*ww;weight+=ww;
        }
        next[y][x]=total/weight;
      }
      cur=next;
    }
    return cur;
  }

  function elevationField(w,h,cfg,rand){
    let f=Array.from({length:h},()=>Array.from({length:w},()=>rand()*2-1));
    f=smooth(f,w,h,5);
    const features=Math.max(6,Math.round(w*h/70));
    for(let n=0;n<features;n++){
      const cx=rand()*(w-1),cy=rand()*(h-1),radius=2.5+rand()*Math.max(2,Math.min(w,h)*.25);
      const amp=(rand()<.38?-1:1)*(1.5+rand()*3.8);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const d=Math.hypot(x-cx,y-cy);if(d>radius)continue;
        const q=1-d/radius,s=q*q*(3-2*q);f[y][x]+=amp*s;
      }
    }
    return f.map(row=>row.map(v=>clamp(Math.round(v*2.15+.65),cfg.minElevation,cfg.maxElevation)));
  }

  function setDry(tile,elevation=0,terrain=null){
    if(!tile)return;tile.elevation=Number(elevation||0);tile.terrain=terrain||"PLAIN";delete tile.material;delete tile.hydrologyBedMaterial;delete tile.hydrologyBedComposition;tile.waterDepth=0;tile.waterSurfaceZ=null;
    delete tile.dryTerrain;delete tile.soilMoisture;delete tile.river;delete tile.ford;delete tile.flowX;delete tile.flowY;delete tile.baseFlowSpeed;delete tile.flowSpeed;delete tile.discharge;delete tile.baseDischarge;
    delete tile.hydrologySource;delete tile.hydrologyDrain;delete tile.hydrologyChannelBaseElevation;delete tile.hydrologyCascadeToX;delete tile.hydrologyCascadeToY;delete tile.hydrologyCascadeDrop;delete tile.hydrologyAuthoredSource;delete tile.hydrologySourceInflow;delete tile.hydrologyRequestedSourceInflow;delete tile.hydrologySourceDisabled;delete tile.sourceKind;delete tile.sourceObjectId;
  }
  function setWater(tile,{bed=-1,depth=1,river=false,ford=false,flowX=0,flowY=1,flowSpeed=.6,discharge=1}={}){
    if(!tile)return;
    if(river){
      // Authored river tiles are a Q path, not a pre-filled standing lake.
      // bed+depth was the former free surface: retain the exact gameplay
      // crossing elevation as the stream grade, without inventing D=1.
      tile.elevation=Number(bed)+Number(depth);
      tile.terrain=tile.dryTerrain||"PLAIN";tile.waterDepth=0;tile.waterSurfaceZ=null;
      tile.dryTerrain=tile.terrain;
      tile.hydrologyTransportInitialized=true;
      tile.river=true;tile.ford=!!ford;tile.flowX=Number(flowX||0);tile.flowY=Number(flowY||0);
      tile.baseFlowSpeed=Number(flowSpeed||.6);tile.flowSpeed=tile.baseFlowSpeed;
      tile.baseDischarge=Number(discharge||1);tile.discharge=tile.baseDischarge;
    }else{
      tile.elevation=Number(bed);tile.terrain="WATER";
      tile.waterDepth=Math.max(.1,Number(depth));tile.waterSurfaceZ=tile.elevation+tile.waterDepth;
      tile.dryTerrain="PLAIN";
    }
  }

  function applyTerrain(map,field){
    for(const tile of map.tiles){
      const e=field[tile.y][tile.x];
      // Raw geological relief informs the river and watershed. Negative land
      // is not pre-filled WATER; source-connected basins receive real D later.
      setDry(tile,e,"PLAIN");
    }
  }

  function routeYs(map){return [Math.round(map.height*.23),Math.round(map.height*.5),Math.round(map.height*.77)].map(y=>clamp(y,2,map.height-3));}

  function carveBaseZones(map,protectedKeys){
    const mid=Math.floor(map.height/2),half=Math.max(2,Math.floor(map.height*.16)),depth=map.width>=26?3:2;
    const playerCore={x:0,y:mid},enemyCore={x:map.width-1,y:mid};
    for(let y=mid-half;y<=mid+half;y++)for(let i=0;i<depth;i++){
      for(const x of [i,map.width-1-i]){const t=tileAt(map,x,y);if(t){setDry(t,0,"PLAIN");protectedKeys.add(key(x,y));}}
    }
    return{mid,half,depth,playerCore,enemyCore};
  }

  function carveStrategicRoute(map,targetY,index,protectedKeys,rand){
    const startX=1,endX=map.width-2,path=[];let y=targetY,previousElevation=0;
    function carve(x,yy){
      const tile=tileAt(map,x,yy);if(!tile)return;
      const desired=clamp(Number(tile.elevation||0),previousElevation-1,previousElevation+1),passHeight=clamp(desired,0,1);
      setDry(tile,passHeight,"PLAIN");tile.routeId=`route_${index}`;protectedKeys.add(key(x,yy));path.push({x, y:yy});previousElevation=passHeight;
    }
    for(let x=startX;x<=endX;x++){
      let nextY=y;
      if(map.height>=14&&x>2&&x<endX-2&&rand()<.18){const toward=Math.sign(targetY-y),drift=rand()<.65?toward:(rand()<.5?-1:1);nextY=clamp(y+drift,targetY-2,targetY+2);}
      carve(x,y);
      if(nextY!==y){carve(x,nextY);y=nextY;}
      if(map.width>=26){
        const sideY=clamp(y+(index===1?1:(index===0?1:-1)),1,map.height-2),side=tileAt(map,x,sideY);
        if(side&&rand()<.72){setDry(side,clamp(previousElevation+(rand()<.5?0:1),0,1),"PLAIN");side.routeId=`route_${index}`;protectedKeys.add(key(x,sideY));}
      }
    }
    return path;
  }

  function connectRoutesToBases(map,routes,baseInfo,protectedKeys){
    routes.forEach((route,index)=>{
      const targets=[{x:1,y:route[0]?.y??baseInfo.mid},{x:map.width-2,y:route[route.length-1]?.y??baseInfo.mid}];
      for(const target of targets){
        let y=baseInfo.mid;
        while(true){
          const t=tileAt(map,target.x,y);if(t){setDry(t,0,"PLAIN");t.routeId=`route_${index}`;protectedKeys.add(key(t.x,t.y));}
          if(y===target.y)break;y+=Math.sign(target.y-y);
        }
      }
    });
  }

  function routeYAtX(route,x){
    let best=route[0],d=Infinity;for(const p of route){const q=Math.abs(p.x-x);if(q<d){best=p;d=q;}}return best?.y??0;
  }

  function finalizeGeneratedRiverProfile(map,protectedKeys,routeEdges){
    const rivers=(map.tiles||[]).filter(tile=>tile?.river===true);
    if(!rivers.length)return{sources:[],drains:[],cascades:[]};
    const by=new Map(rivers.map(tile=>[key(tile.x,tile.y),tile]));
    const neighbors=tile=>DIRS.map(([dx,dy])=>by.get(key(tile.x+dx,tile.y+dy))).filter(Boolean);
    const leaves=rivers.filter(tile=>neighbors(tile).length<=1);

    // Generated rivers are authored top-to-bottom. Keep the downstream boundary as
    // the outlet and let every other dead-end become a tributary/source.
    // Generated rivers are authored downstream toward increasing Y. Route/ford
    // connectors can create branches or loops, so leaf-only outlet detection can
    // accidentally promote the upstream spring to the drain. Always anchor the
    // outlet at the furthest downstream river row.
    const maxY=Math.max(...rivers.map(tile=>Number(tile.y||0)));
    const drains=rivers.filter(tile=>Number(tile.y||0)===maxY);
    const drainKeys=new Set(drains.map(tile=>key(tile.x,tile.y)));
    // Only the authored upstream basin seeds the generated river. Ford connector
    // branches are gameplay crossings, not magical tributary springs.
    // Sources are formal authored hydrology inputs. Never promote a river leaf or
    // projection edge into a magical source merely because it is upstream.
    const sources=rivers.filter(tile=>tile?.hydrologyAuthoredSource===true&&!drainKeys.has(key(tile.x,tile.y)));

    for(const tile of rivers){tile.hydrologySource=false;tile.hydrologyDrain=false;}
    for(const tile of sources)tile.hydrologySource=true;
    for(const tile of drains)tile.hydrologyDrain=true;

    // Distance from an outlet gives a deterministic downstream tree while still
    // allowing tributaries and confluences.
    const distance=new Map(),queue=[];
    for(const drain of drains){const k=key(drain.x,drain.y);distance.set(k,0);queue.push(drain);}
    for(let head=0;head<queue.length;head++){
      const tile=queue[head],d=Number(distance.get(key(tile.x,tile.y))||0);
      for(const next of neighbors(tile)){
        const k=key(next.x,next.y);if(distance.has(k))continue;
        distance.set(k,d+1);queue.push(next);
      }
    }

    const downstreamByKey=new Map();
    for(const tile of rivers){
      if(tile.hydrologyDrain===true)continue;
      const here=Number(distance.get(key(tile.x,tile.y))||0);
      const downstream=neighbors(tile)
        .filter(next=>Number(distance.get(key(next.x,next.y)))<here)
        .sort((a,b)=>Number(distance.get(key(a.x,a.y)))-Number(distance.get(key(b.x,b.y)))||a.y-b.y||a.x-b.x)[0]||null;
      if(downstream)downstreamByKey.set(key(tile.x,tile.y),downstream);
    }

    // A waterfall lifts every upstream river reach, not just its lip. Compute
    // the maximum crest that the *upstream tactical crossings* can support
    // before choosing any cascade. This is one constraint on the authored
    // profile, not a post-generation repair of roads or a second elevation.
    const upstreamByKey=new Map();
    for(const [upKey,downstream] of downstreamByKey){
      const k=key(downstream.x,downstream.y);
      if(!upstreamByKey.has(k))upstreamByKey.set(k,[]);
      upstreamByKey.get(k).push(by.get(upKey));
    }
    const upstreamCrossingCeiling=new Map();
    const crossingCeiling=tile=>{
      const k=key(tile.x,tile.y);
      if(upstreamCrossingCeiling.has(k))return upstreamCrossingCeiling.get(k);
      const roadBanks=DIRS.map(([dx,dy])=>tileAt(map,tile.x+dx,tile.y+dy))
        .filter(bank=>bank&&!bank.river&&(bank.routeId||bank.captureZone));
      let ceiling=roadBanks.length?Math.min(...roadBanks.map(bank=>Number(bank.elevation||0)+.19)):Infinity;
      if(tile.routeId||tile.captureZone)ceiling=Math.min(ceiling,Number(tile.elevation||0)+.19);
      for(const upper of upstreamByKey.get(k)||[])
        ceiling=Math.min(ceiling,crossingCeiling(upper)-RIVER_GENTLE_STEP);
      upstreamCrossingCeiling.set(k,ceiling);
      return ceiling;
    };
    for(const tile of rivers)crossingCeiling(tile);

    // A permanent stream's channel capacity must be sized for the catchment
    // which formed it. Historically only the entry carried its seeded yield;
    // every reach downstream still had baseDischarge=1 (.8 at a ford), choking
    // a strong spring-fed river into an identical tiny Q-only sheet. Propagate
    // *design capacity*, not a new water source or a second Q state. Actual Q
    // is still conserved and routed exclusively by HydrologyEngine.
    const catchmentDesign=new Map();
    for(const source of sources){
      const designRate=Math.max(0,Number(source.hydrologySourceInflow||source.baseDischarge||0));
      if(designRate<=0)continue;
      let current=source,visited=new Set();
      while(current&&!visited.has(key(current.x,current.y))){
        const currentKey=key(current.x,current.y);
        visited.add(currentKey);
        catchmentDesign.set(currentKey,(catchmentDesign.get(currentKey)||0)+designRate);
        current=downstreamByKey.get(currentKey)||null;
      }
    }
    for(const tile of rivers){
      const rate=catchmentDesign.get(key(tile.x,tile.y));
      if(rate>0)tile.baseDischarge=Math.max(Number(tile.baseDischarge||0),rate);
    }

    // Strategic roads cross the river at shallow fords. Every edge downstream of a
    // ford is therefore part of the navigable trunk and must remain a gentle reach;
    // otherwise a real terrain cliff farther downstream would lift every upstream
    // ford by the same waterfall drop and make the authored route impassable.
    // Tributaries and the reach upstream of the first ford may still preserve real
    // geological drops as cascades before they join the low-gradient trunk.
    const gentleTrunkEdges=new Set();
    for(const ford of rivers.filter(tile=>tile?.ford===true)){
      let cursor=ford,guard=0;
      while(cursor&&cursor.hydrologyDrain!==true&&guard++<=rivers.length){
        const downstream=downstreamByKey.get(key(cursor.x,cursor.y));
        if(!downstream)break;
        gentleTrunkEdges.add(`${key(cursor.x,cursor.y)}>${key(downstream.x,downstream.y)}`);
        cursor=downstream;
      }
    }

    // Build the authored water profile from the outlet upstream. Ordinary reaches
    // use a gentle grade. A real pre-carving terrain cliff becomes a cascade only
    // outside the ford-connected navigable trunk.
    const outletSurface=Math.min(...drains.map(tile=>Number(tile.waterSurfaceZ??0)))-.25;
    const surfaceByKey=new Map(drains.map(tile=>[key(tile.x,tile.y),outletSurface]));
    const cascades=[];
    const ordered=[...rivers].sort((a,b)=>Number(distance.get(key(a.x,a.y))||0)-Number(distance.get(key(b.x,b.y))||0)||a.y-b.y||a.x-b.x);

    for(const tile of ordered){
      const k=key(tile.x,tile.y);
      if(tile.hydrologyDrain===true){
        tile.elevation=outletSurface;
        tile.waterDepth=0;tile.waterSurfaceZ=null;
        tile.flowX=0;tile.flowY=0;
        delete tile.hydrologyCascadeToX;delete tile.hydrologyCascadeToY;delete tile.hydrologyCascadeDrop;
        continue;
      }
      const downstream=downstreamByKey.get(k);if(!downstream)continue;
      const dk=key(downstream.x,downstream.y);
      const downstreamSurface=Number(surfaceByKey.get(dk)??outletSurface);
      const upstreamBase=Number(tile.hydrologyChannelBaseElevation??tile.elevation??0);
      const downstreamBase=Number(downstream.hydrologyChannelBaseElevation??downstream.elevation??0);
      const bedDrop=upstreamBase-downstreamBase;
      const edgeId=`${k}>${dk}`;
      // A waterfall starts on a genuinely raised upstream geological reach.
      // An isolated ridge crossed by a long-eroded river is a CUT THROUGH
      // that ridge, not a dam which teleports the upstream stream bed uphill.
      // Preserve real upstream plateau cascades and their normal cliff geometry.
      const upperNeighbors=neighbors(tile).filter(n=>
        Number(distance.get(key(n.x,n.y)))>Number(distance.get(k)));
      const upstreamGeologySupportsLip=upperNeighbors.some(n=>
        Number(n.hydrologyChannelBaseElevation??n.elevation??0)>=upstreamBase-.75);
      // Border entry channels have no upstream cliff face on the battlefield:
      // a waterfall along the map edge would leave a suspended high river
      // above the surrounding land instead of an eroded creek bed.
      const interiorLip=tile.x>0&&tile.y>0&&tile.x<map.width-1&&tile.y<map.height-1&&
        downstream.x>0&&downstream.y>0&&downstream.x<map.width-1&&downstream.y<map.height-1;
      // The geological drop can form a waterfall without making every
      // upstream reach float above its banks. Limit the crest to what its
      // immediate bank shoulders can accommodate with at most one elevation
      // step of erosion/grading. Do not test the ENTIRE upstream network: that
      // blanket veto inadvertently removed every generated waterfall.
      const rim=DIRS.map(([dx,dy])=>tileAt(map,tile.x+dx,tile.y+dy))
        .filter(n=>n&&!n.river);
      // Tactical routes are fixed ford shoulders. A cascade must be cut back
      // instead of lifting those roads to the waterfall crest.
      const supportedCrest=rim.length?Math.min(...rim.map(n=>Number(n.elevation||0)+
        ((n.routeId||n.captureZone)?0.10:1.30))):Infinity;
      const boundedDrop=Math.min(bedDrop,Math.max(0,
        Math.min(supportedCrest,crossingCeiling(tile))-downstreamSurface-RIVER_GENTLE_STEP));
      // A waterfall is a cliff crossing, not a ford shoulder. Keep cascades
      // off the tactical corridor: a route between two river levels would
      // otherwise climb over one tile even though each local bank looks sound.
      const roadBesideLip=[tile,downstream].some(reach=>
        DIRS.some(([dx,dy])=>{
          const neighbor=tileAt(map,reach.x+dx,reach.y+dy);
          return neighbor&&(neighbor.routeId||neighbor.captureZone);
        }));
      const cascadeDrop=interiorLip&&!roadBesideLip&&!gentleTrunkEdges.has(edgeId)&&
        bedDrop>RIVER_CASCADE_BED_DROP&&upstreamGeologySupportsLip&&
        boundedDrop>RIVER_CASCADE_BED_DROP?boundedDrop:0;
      const surface=downstreamSurface+RIVER_GENTLE_STEP+cascadeDrop;
      surfaceByKey.set(k,surface);

      tile.elevation=surface;
      tile.waterDepth=0;
      tile.waterSurfaceZ=null;
      tile.flowX=Math.sign(downstream.x-tile.x);
      tile.flowY=Math.sign(downstream.y-tile.y);

      if(cascadeDrop>0){
        tile.hydrologyCascadeToX=downstream.x;
        tile.hydrologyCascadeToY=downstream.y;
        tile.hydrologyCascadeDrop=surface-downstreamSurface;
        cascades.push({x:tile.x,y:tile.y,toX:downstream.x,toY:downstream.y,drop:tile.hydrologyCascadeDrop});
      }else{
        delete tile.hydrologyCascadeToX;delete tile.hydrologyCascadeToY;delete tile.hydrologyCascadeDrop;
      }
    }

    // The stream graph is also a pre-existing eroded riverbed. Incision is an
    // actual gameplay elevation change, sampled by the existing 3x3 terrain
    // triangles, NOT a water mesh or a manufactured waterDepth. Preserve fords.
    const bankGeology=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),Number(tile.hydrologyChannelBaseElevation??tile.elevation??0)]));
    const {count:incised,adjustedBanks}=carveGeneratedRiverbeds(map,rivers,downstreamByKey,distance,routeEdges);
    // Pockets are continuous river-bed depressions, preferentially located in
    // spring tributaries. Their water must arrive from a real upstream source.
    const pools=carveNaturalRiverPools(map,rivers,downstreamByKey,protectedKeys,bankGeology);
    // Substrate and cross-section width are authored with the channel geology,
    // never inferred from its current WATER presentation or a material texture.
    for(const tile of rivers){
      const streamSize=Math.sqrt(Math.max(0,Number(tile.baseDischarge||0)));
      tile.hydrologyChannelWidthFraction=Number(clamp(.22+streamSize*.08,.23,.75).toFixed(4));
      const roll=createRandom(`${map.seed}:RIVERBED:${tile.x},${tile.y}`)();
      const rockLikelihood=tile.hydrologyChannelBaseElevation>=2?.62:.22;
      tile.hydrologyBedMaterial=roll<rockLikelihood?"ROCK":roll<rockLikelihood+.40?"GRAVEL":"SILT";
    }

    // The profile is fully authored here because only the map generator still knows
    // the terrain before the channel was carved. Hydrology's existing preserve flag
    // keeps this topology while still owning discharge, capacity, flooding and flow.
    map.hydrology={...(map.hydrology||{}),preserveRiverProfile:true,generatedRiverProfile:true};
    map.generatedRiverProfile={
      sources:sources.map(tile=>({x:tile.x,y:tile.y,kind:tile.sourceKind||"BASIN_SOURCE",active:tile.hydrologySourceDisabled!==true,objectId:tile.sourceObjectId||null})),
      drains:drains.map(tile=>({x:tile.x,y:tile.y})),
      cascades,pools,incised,adjustedBanks
    };
    return map.generatedRiverProfile;
  }

  // A generated channel is one erosional profile, not a chain of unrelated
  // pits. TerrainRenderer retains ownership of the existing 3x3 slopes.
  // WaterRenderer subsequently clips the stored free surface against those
  // registered world-space terrain triangles; this function makes ONLY terrain.
  function softenCarvedBanks(map,rivers,previous,routeEdges){
    const allBy=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const riverKeys=new Set(rivers.map(t=>key(t.x,t.y)));
    const originalLand=new Map(map.tiles.map(t=>[key(t.x,t.y),Number(t.elevation||0)]));
    const queue=[];
    for(const river of rivers){
      const oldRiver=Number(previous.get(key(river.x,river.y))??river.elevation);
      const geological=Number(river.hydrologyChannelBaseElevation??oldRiver);
      for(const[dx,dy] of DIRS){
        const bank=allBy.get(key(river.x+dx,river.y+dy));
        if(!bank||riverKeys.has(key(bank.x,bank.y))||bank.terrain==='WATER')continue;
        const smoothBefore=Math.abs(Number(bank.elevation||0)-oldRiver)<=1.0001;
        // Overlapping authored routes can overwrite a tile's display routeId.
        // Their actual consecutive path edges still require the existing ford
        // shoulder grading; unrelated neighboring routes are not inferred.
        const connectedRoad=(river.routeId&&river.routeId===bank.routeId)||
          (routeEdges.has(key(river.x,river.y)+">"+key(bank.x,bank.y))&&
            Math.abs(Number(bank.elevation||0)-Number(river.elevation||0))>1.0001);
        const roadCrossing=connectedRoad&&
          Math.abs(Number(bank.elevation||0)-geological)<=1.0001;
        if(!smoothBefore&&!roadCrossing)continue;
        const cap=Number(river.elevation||0)+.95;
        if(Number(bank.elevation||0)>cap+.0001)queue.push({bank,cap,steps:0});
      }
    }
    const changed=new Set();
    let iterations=0;
    while(queue.length&&iterations++<map.tiles.length*12){
      const {bank,cap,steps}=queue.shift();
      const bk=key(bank.x,bank.y);
      if(riverKeys.has(bk)||bank.core||bank.terrain==='WATER')continue;
      // The capture zone is a protected tactical footprint, but its passable
      // elevation may grade to the adjacent ford (never below level zero).
      const allowed=bank.captureZone?Math.max(0,cap):cap;
      if(Number(bank.elevation||0)<=allowed+.0001)continue;
      bank.elevation=Number(allowed.toFixed(4));changed.add(bk);
      // Preserve all *originally sloping* adjacent road/land contacts, too.
      // Lowering a riverbank in isolation could otherwise disconnect a road
      // behind it even if the water-edge slope looks correct.
      if(steps>=2)continue; // bank shoulders, never flatten distant mountains
      for(const[dx,dy]of DIRS){
        const next=allBy.get(key(bank.x+dx,bank.y+dy));
        if(!next||riverKeys.has(key(next.x,next.y))||next.core||next.terrain==='WATER')continue;
        const a=Number(originalLand.get(bk)),b=Number(originalLand.get(key(next.x,next.y)));
        if(Math.abs(a-b)>1.0001)continue;
        const limit=Number(bank.elevation||0)+.95;
        if(Number(next.elevation||0)>limit+.0001)queue.push({bank:next,cap:limit,steps:steps+1});
      }
    }
    return changed.size;
  }

  function carveGeneratedRiverbeds(map,rivers,downstreamByKey,distance,routeEdges){
    const previous=new Map(rivers.map(tile=>[key(tile.x,tile.y),Number(tile.elevation||0)]));
    // All normal reaches already have a monotone grade from the outlet-up
    // profile above. Incise coherently along that grade; importantly, NEVER
    // independently snap a river tile to its lowest bank or geological lake bed.
    // Those independent cuts caused the observed inverted sill at (22,2)->(23,2)
    // on seed 653294928 and stranded the source Q before the map outlet.
    for(const tile of rivers){
      const q=Math.max(0,Number(tile.baseDischarge||0));
      const incision=.19+Math.min(.16,Math.sqrt(q)*.07);
      tile.elevation=Number((Number(tile.elevation||0)-incision).toFixed(4));
      tile.hydrologyChannelIncision=Number(incision.toFixed(4));
      tile.waterDepth=0;tile.waterSurfaceZ=null;
    }
    // Confluences or differing stream strengths must not produce an accidental
    // uphill sill. Downstream basin/ford is the same erosion-connected river.
    const upstreamFirst=[...rivers].sort((a,b)=>
      Number(distance.get(key(b.x,b.y))||0)-Number(distance.get(key(a.x,a.y))||0));
    for(const tile of upstreamFirst){
      const next=downstreamByKey.get(key(tile.x,tile.y));if(!next)continue;
      const highestDownstream=Number(tile.elevation||0)-.0075;
      if(Number(next.elevation||0)>highestDownstream){
        next.elevation=Number(highestDownstream.toFixed(4));
        next.hydrologyChannelIncision=Number((Number(previous.get(key(next.x,next.y)))-next.elevation).toFixed(4));
      }
    }
    const banks=softenCarvedBanks(map,rivers,previous,routeEdges);
    return{count:rivers.length,bankSlopeFloors:new Map(),adjustedBanks:banks};
  }

  // Natural riverbed pockets use the pre-channel geology to choose locations.
  // They are real lower terrain elevations, NOT stamped waterDepth, and remain
  // subject to the canonical source Q, storage, outlet and drowning rules.
  function carveNaturalRiverPools(map,rivers,downstreamByKey,protectedKeys,bankGeology){
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const geologic=tile=>Number(bankGeology.get(key(tile.x,tile.y))??tile.hydrologyChannelBaseElevation??tile.elevation??0);
    const neighbors=tile=>DIRS.map(([dx,dy])=>by.get(key(tile.x+dx,tile.y+dy))).filter(Boolean);
    const bankLegal=tile=>tile&&!tile.river&&!tile.routeId&&!tile.captureZone&&!tile.core&&
      !protectedKeys.has(key(tile.x,tile.y))&&tile.terrain!=="WALL"&&
      tile.x>0&&tile.y>0&&tile.x<map.width-1&&tile.y<map.height-1;
    const downstreamReach=new Set();
    for(const source of rivers.filter(t=>t.hydrologySource===true)){
      const visited=new Set();let cursor=source;
      while(cursor&&!visited.has(key(cursor.x,cursor.y))){
        const k=key(cursor.x,cursor.y);visited.add(k);downstreamReach.add(k);
        cursor=downstreamByKey.get(k)||null;
      }
    }
    // Select low, laterally continuous terrain BEFORE incision, not a quota of
    // pools per map size. Existing erosion limits and local relief bound the cut.
    // The same two-bank-shoulder reach used by softenCarvedBanks bounds local
    // valley widening; a protected route, ridge or map edge ends the expansion.
    const candidates=[];
    for(const river of rivers){
      if(river.ford||river.routeId||river.hydrologyDrain||river.hydrologySource||
         river.captureZone||Number(river.hydrologyCascadeDrop||0)>0||
         !downstreamReach.has(key(river.x,river.y))||!downstreamByKey.has(key(river.x,river.y))||
         !inBounds(map.width-2,map.height-2,river.x-1,river.y-1))continue;
      const banks=neighbors(river).filter(bankLegal);
      if(!banks.length)continue;
      const relief=banks.reduce((sum,b)=>sum+geologic(b),0)/banks.length-geologic(river);
      const noise=createRandom(`${map.seed}:CHANNEL_POOL:${river.x},${river.y}`)();
      const depth=clamp(1.12+Math.max(-1,Math.min(3,relief))*.075+noise*.22,1.05,1.65);
      for(const bank of banks){
        if(geologic(bank)>geologic(river))continue;
        const footprint=new Map([[key(bank.x,bank.y),bank]]),queue=[{tile:bank,steps:0}];
        for(let i=0;i<queue.length;i++){
          const {tile,steps}=queue[i];if(steps>=2)continue;
          for(const n of neighbors(tile)){
            const nk=key(n.x,n.y);
            if(!bankLegal(n)||footprint.has(nk)||geologic(n)>geologic(bank)+.65)continue;
            const shoulderFloor=Number(river.elevation)-Math.max(.36,depth-.4-.1*steps);
            if(Number(n.elevation)-shoulderFloor>2.2)continue;
            footprint.set(nk,n);queue.push({tile:n,steps:steps+1});
          }
        }
        if(footprint.size<2)continue;
        // The lowest physical river contact determines the retaining sill.
        const ports=[...footprint.values()].flatMap(neighbors).filter(n=>n.river);
        if(ports.some(n=>n.ford||n.routeId||n.captureZone||n.hydrologySource||n.hydrologyDrain))continue;
        const outlet=ports.sort((a,b)=>a.elevation-b.elevation||a.y-b.y||a.x-b.x)[0];
        if(!outlet)continue;
        const sill=Number(outlet.elevation),cells=[];
        for(const tile of footprint.values()){
          const adjacent=neighbors(tile).filter(n=>footprint.has(key(n.x,n.y))||n.river).length;
          const interior=tile===bank||adjacent>=3;
          const floor=sill-(interior?depth:Math.max(.36,depth-.4));
          const bed=Math.min(Number(tile.elevation),floor),cut=Number(tile.elevation)-bed;
          if(cut>(tile===bank?3.6:2.2)){cells.length=0;break;}
          cells.push({tile,bed,cut,interior});
        }
        if(cells.length<2)continue;
        const storage=cells.reduce((sum,c)=>sum+sill-c.bed,0);
        const excavation=cells.reduce((sum,c)=>sum+c.cut,0);
        candidates.push({river,bank,outlet,sill,cells,storage,excavation,grade:storage/(1+excavation)+noise*.68});
      }
    }
    candidates.sort((a,b)=>b.grade-a.grade||a.river.y-b.river.y||a.river.x-b.river.x||a.bank.y-b.bank.y||a.bank.x-b.bank.x);
    const chosen=[],centers=[],reserved=new Set();
    for(const candidate of candidates){
      const {river,bank,outlet,sill,cells,storage,excavation}=candidate;
      if(cells.some(c=>reserved.has(key(c.tile.x,c.tile.y))||neighbors(c.tile).some(n=>reserved.has(key(n.x,n.y))))||
         centers.some(center=>Math.abs(center.x-river.x)+Math.abs(center.y-river.y)<4))continue;
      const before=Number(bank.elevation);
      for(const {tile,bed,interior} of cells){
        tile.elevation=Number(bed.toFixed(4));tile.waterDepth=0;tile.waterSurfaceZ=null;
        tile.hydrologyNaturalChannelPool=true;
        // Sheltered basin interiors retain fine sediment; the excavated
        // shoulders expose coarser bed material. No dependence on sea level.
        tile.hydrologyBedMaterial=interior?"SILT":"GRAVEL";
        tile.hydrologyNaturalChannelPoolDepth=Number((sill-tile.elevation).toFixed(4));
        reserved.add(key(tile.x,tile.y));
      }
      centers.push({x:river.x,y:river.y});
      chosen.push({x:bank.x,y:bank.y,bed:bank.elevation,originalBed:before,
        depth:bank.hydrologyNaturalChannelPoolDepth,excavation:Number(excavation.toFixed(4)),
        downstreamX:outlet.x,downstreamY:outlet.y,outletBed:sill,
        storageAtSpill:Number(storage.toFixed(4)),tributary:river.hydrologyTributary===true,sideBasin:true,
        shoulders:cells.filter(c=>c.tile!==bank).map(c=>({x:c.tile.x,y:c.tile.y,bed:c.tile.elevation,interior:c.interior}))});
    }
    return chosen;
  }

  // Final terrain hydrology is authored at generation time. Every catchment
  // has a physical path to the existing channel or open boundary. Deep natural
  // pockets may retain their bed ONLY when linked to the river mouth. Ordinary
  // enclosed hollows are breached (erosion) when possible, otherwise filled
  // minimally to their natural spill saddle (sediment), never turned into a
  // second artificial drain at a road or outpost.
  function authorGeneratedWatershed(map){
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const slope=LAND_DRAINAGE_GRADE;
    const atEdge=t=>t.x===0||t.y===0||t.x===map.width-1||t.y===map.height-1;
    const immutable=t=>t.river||t.hydrologyNaturalChannelPool||t.routeId||
      t.captureZone||t.core||t.mountainRamp;
    const bankFloor=t=>t.hydrologyNaturalChannelPool?Number(t.elevation||0):
      Math.max(Number(t.elevation||0),...DIRS.map(([dx,dy])=>
        by.get(key(t.x+dx,t.y+dy))).filter(n=>n?.river).map(n=>Number(n.elevation||0)+slope));

    const terrainRouting=()=>{
      const level=new Map(),frontier=[],done=new Set();
      const offer=(tile,h)=>{
        const k=key(tile.x,tile.y);
        if(h>=Number(level.get(k)??Infinity)-1e-8)return;
        level.set(k,h);frontier.push({tile,h});
      };
      // Only actual exits: the formal river graph and open map perimeter.
      for(const t of map.tiles)if(t.river||atEdge(t))offer(t,bankFloor(t));
      // A pool is not a drain, but it connects to its river at the physical
      // spill sill. Carry that level across the whole pooled side basin.
      for(const t of map.tiles){
        if(!t.hydrologyNaturalChannelPool)continue;
        const ports=DIRS.map(([dx,dy])=>by.get(key(t.x+dx,t.y+dy)))
          .filter(n=>n?.river);
        if(ports.length)offer(t,Math.min(...ports.map(n=>Number(n.elevation||0))));
      }
      while(frontier.length){
        frontier.sort((a,b)=>a.h-b.h||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
        const {tile,h}=frontier.shift(),k=key(tile.x,tile.y);
        if(done.has(k)||h>Number(level.get(k))+1e-8)continue;
        done.add(k);
        for(const [dx,dy] of DIRS){
          const n=by.get(key(tile.x+dx,tile.y+dy));
          if(!n||done.has(key(n.x,n.y))||n.river)continue;
          const next=n.hydrologyNaturalChannelPool?
            Math.max(Number(n.elevation||0),h):Math.max(bankFloor(n),h+slope);
          offer(n,next);
        }
      }
      if(done.size!==map.tiles.length)
        throw new Error("Generated watershed is not connected to physical outlets");
      return level;
    };

    // A depression may reach a lower real outlet more economically by eroding
    // a short gully rather than burying the whole valley. Search in terrain
    // space; do not excavate through strategic roads or the river's Q bed.
    const erosionPath=source=>{
      const start=key(source.x,source.y),open=[{tile:source,h:Number(source.elevation||0),
        cost:0,steps:0,path:[]}],best=new Map([[start,0]]);
      const maxSteps=Math.max(6,Math.min(14,Math.ceil(Math.sqrt(map.tiles.length)*.75)));
      while(open.length){
        open.sort((a,b)=>a.cost-b.cost||a.steps-b.steps||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
        const cur=open.shift(),ck=key(cur.tile.x,cur.tile.y);
        if(cur.cost>Number(best.get(ck))+1e-8)continue;
        if(cur.steps&&atEdge(cur.tile))return cur;
        if(cur.steps>=maxSteps)continue;
        for(const [dx,dy] of DIRS){
          const n=by.get(key(cur.tile.x+dx,cur.tile.y+dy));
          if(!n||n===source||n.hydrologyNaturalChannelPool)continue;
          const target=cur.h-slope;
          if(n.river){
            if(Number(n.elevation||0)<=target)
              return{...cur,exit:n};
            continue;
          }
          if(immutable(n))continue;
          const excavation=Math.max(0,Number(n.elevation||0)-target);
          if(excavation>1.8)continue; // avoid artificial rock shafts
          const nextCost=cur.cost+excavation*excavation+0.025;
          const nk=key(n.x,n.y);
          if(nextCost>=Number(best.get(nk)??Infinity)-1e-8)continue;
          const next={tile:n,h:Math.min(Number(n.elevation||0),target),
            cost:nextCost,steps:cur.steps+1,path:[...cur.path,{tile:n,bed:Math.min(Number(n.elevation||0),target)}]};
          best.set(nk,nextCost);open.push(next);
        }
      }
      return null;
    };
    let routing=terrainRouting(),breached=0,excavated=0;
    const hollows=map.tiles.filter(t=>!immutable(t)&&!atEdge(t)&&
      Number(routing.get(key(t.x,t.y)))-Number(t.elevation||0)>.8&&
      DIRS.every(([dx,dy])=>{
        const n=by.get(key(t.x+dx,t.y+dy));
        return !n||Number(n.elevation||0)>=Number(t.elevation||0)-.0001;
      })).sort((a,b)=>Number(a.elevation||0)-Number(b.elevation||0)||a.y-b.y||a.x-b.x);
    for(const hollow of hollows){
      const original=Number(hollow.elevation||0);
      const sediment=Number(routing.get(key(hollow.x,hollow.y)))-original;
      if(sediment<=.8)continue;
      const breach=erosionPath(hollow);
      if(!breach||breach.cost>sediment*2.2)continue;
      let didCut=false;
      for(const {tile,bed} of breach.path){
        if(bed<tile.elevation-1e-8){excavated+=tile.elevation-bed;
          tile.elevation=Number(bed.toFixed(4));didCut=true;}
      }
      if(didCut){breached++;routing=terrainRouting();}
    }
    let filled=0,sedimentVolume=0,maxFill=0;
    for(const t of map.tiles){
      if(t.river||t.hydrologyNaturalChannelPool)continue;
      const surface=Number(routing.get(key(t.x,t.y)));
      if(surface>Number(t.elevation||0)+1e-8){
        const delta=surface-Number(t.elevation||0);
        t.elevation=Number(surface.toFixed(4));filled++;
        sedimentVolume+=delta;maxFill=Math.max(maxFill,delta);
      }
    }
    return{conditionedTiles:filled,conditionedVolume:Number(sedimentVolume.toFixed(4)),
      maximumRaise:Number(maxFill.toFixed(4)),breachedChannels:breached,
      channelExcavation:Number(excavated.toFixed(4)),
      connectedDeepPools:map.tiles.filter(t=>t.hydrologyNaturalChannelPool).length};
  }

  function createRiver(map,routes,protectedKeys,rand,{springMode="RANDOM"}={}){
    const xBase=clamp(Math.round(map.width*(.42+rand()*.16)),4,map.width-5);
    const river=[],riverKeys=new Set(),routeCrossings=new Map();
    const tileMap=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),tile]));
    const getTile=(x,y)=>tileMap.get(key(x,y))||null;

    function riverTileAllowed(x,y,{allowGoal=false,goal=null}={}){
      const tile=getTile(x,y);
      if(!tile)return false;
      if(allowGoal&&goal&&x===goal.x&&y===goal.y)return true;
      return tile.captureZone!==true;
    }

    function naturalHeight(tile){
      return Number(tile?.hydrologyChannelBaseElevation??tile?.elevation??0);
    }

    function cardinalPath(start,goal){
      if(!start||!goal)return[];
      const startKey=key(start.x,start.y),goalKey=key(goal.x,goal.y);
      const queue=[{x:start.x,y:start.y}],seen=new Set([startKey]),parent=new Map();
      let head=0;

      while(head<queue.length){
        const current=queue[head++],currentKey=key(current.x,current.y);
        if(currentKey===goalKey)break;

        const steps=DIRS.map(([dx,dy])=>({x:current.x+dx,y:current.y+dy}))
          .filter(point=>inBounds(map.width,map.height,point.x,point.y))
          .filter(point=>point.x>=2&&point.x<=map.width-3)
          .filter(point=>riverTileAllowed(point.x,point.y,{allowGoal:true,goal}))
          .sort((a,b)=>
            (Math.abs(a.x-goal.x)+Math.abs(a.y-goal.y))-
            (Math.abs(b.x-goal.x)+Math.abs(b.y-goal.y))||
            Math.abs(a.x-start.x)-Math.abs(b.x-start.x)
          );

        for(const next of steps){
          const nextKey=key(next.x,next.y);
          if(seen.has(nextKey))continue;
          seen.add(nextKey);parent.set(nextKey,current);queue.push(next);
        }
      }

      if(!seen.has(goalKey))return[];
      const path=[];let cursor={x:goal.x,y:goal.y};
      while(true){
        path.push(cursor);
        const cursorKey=key(cursor.x,cursor.y);
        if(cursorKey===startKey)break;
        cursor=parent.get(cursorKey);
        if(!cursor)return[];
      }
      path.reverse();
      return path;
    }

    function chooseOffMapSource(){
      // An innate/pre-existing river may only enter from outside the battlefield.
      // Pick a boundary entry; do not invent an internal BASIN_SOURCE.
      const candidates=[];
      for(let x=2;x<=map.width-3;x++){
        const tile=getTile(x,0);
        if(!tile||tile.captureZone===true||protectedKeys.has(key(x,0)))continue;
        const next=getTile(x,1);
        const score=Number(tile.elevation||0)*2+Math.abs(x-xBase)*.45+Math.max(0,Number(tile.elevation||0)-Number(next?.elevation||0))*.2;
        candidates.push({tile,score});
      }
      candidates.sort((a,b)=>a.score-b.score||Math.abs(a.tile.x-xBase)-Math.abs(b.tile.x-xBase));
      return candidates[0]?.tile||getTile(clamp(xBase,2,map.width-3),0);
    }


    function chooseOffMapDrain(source){
      const candidates=[];
      for(let x=2;x<=map.width-3;x++){
        const tile=getTile(x,map.height-1);if(!tile||tile.captureZone===true)continue;
        const previous=getTile(x,map.height-2),height=naturalHeight(tile),approach=naturalHeight(previous);
        const score=height*2.5+Math.max(0,height-approach)*4+Math.abs(x-Number(source?.x??x))*.18;
        candidates.push({tile,score,height});
      }
      candidates.sort((a,b)=>a.score-b.score||a.height-b.height||a.tile.x-b.tile.x);
      return candidates[0]?.tile||getTile(clamp(Number(source?.x??xBase),2,map.width-3),map.height-1);
    }

    function naturalRiverPath(start,goal){
      if(!start||!goal)return[];
      const startKey=key(start.x,start.y),goalKey=key(goal.x,goal.y),cost=new Map([[startKey,0]]),parent=new Map(),open=[{x:start.x,y:start.y,g:0}];
      while(open.length){
        let best=0;for(let i=1;i<open.length;i++)if(open[i].g<open[best].g)best=i;
        const current=open.splice(best,1)[0],currentKey=key(current.x,current.y);
        if(current.g>Number(cost.get(currentKey))+1e-9)continue;
        if(currentKey===goalKey)break;
        const currentTile=getTile(current.x,current.y),currentHeight=naturalHeight(currentTile);
        for(const[dx,dy]of DIRS){
          const nx=current.x+dx,ny=current.y+dy,nk=key(nx,ny);
          if(!inBounds(map.width,map.height,nx,ny)||nx<2||nx>map.width-3)continue;
          const next=getTile(nx,ny);if(!next||next.captureZone===true)continue;
          const nextHeight=naturalHeight(next),uphill=Math.max(0,nextHeight-currentHeight),highland=Math.max(0,nextHeight-1),backtrack=Math.max(0,current.y-ny);
          const routePenalty=protectedKeys.has(nk)&&nk!==goalKey?8:0;
          const existingWater=Number(next.waterDepth||0)>0&&!next.river?-.35:0;
          const step=Math.max(.2,1+uphill*7+highland*1.8+backtrack*2.25+routePenalty+existingWater);
          const ng=current.g+step;
          if(ng+1e-9>=Number(cost.get(nk)??Infinity))continue;
          cost.set(nk,ng);parent.set(nk,{x:current.x,y:current.y});open.push({x:nx,y:ny,g:ng});
        }
      }
      if(!cost.has(goalKey))return[];
      const path=[];let cursor={x:goal.x,y:goal.y};
      while(true){path.push(cursor);const ck=key(cursor.x,cursor.y);if(ck===startKey)break;cursor=parent.get(ck);if(!cursor)return[];}
      path.reverse();return path;
    }

    function springCanReachOutlet(source){
      // A spring is not given a pre-carved river. We only reject placements whose
      // watershed cannot ever spill to an existing river or map boundary without
      // rising above the spring's own terrain level. Depressions/flats may fill first.
      const ceiling=Number(source.elevation||0)+1e-6,seen=new Set([key(source.x,source.y)]),queue=[source];
      while(queue.length){
        const current=queue.shift();
        if(current!==source&&(current.river===true||current.x===0||current.y===0||current.x===map.width-1||current.y===map.height-1))return true;
        for(const[dx,dy]of DIRS){
          const next=getTile(current.x+dx,current.y+dy),nk=next?key(next.x,next.y):null;
          if(!next||seen.has(nk)||next.captureZone===true||protectedKeys.has(nk)||Number(next.elevation||0)>ceiling)continue;
          seen.add(nk);queue.push(next);
        }
      }
      return false;
    }

    let plannedSpringPath=[];
    function placeNaturalSpring(){
      // Consume the normal random draw in every mode so a test toggle never
      // shifts subsequent forest/object generation for the same map seed.
      const naturalSpringRoll=rand();
      if(springMode==="NEVER")return null;
      if(springMode!=="ALWAYS"&&naturalSpringRoll>=HIGH_SPRING_SOURCE_CHANCE)return null;
      const candidates=[];
      for(let y=1;y<map.height-1;y++)for(let x=2;x<=map.width-3;x++){
        const tile=getTile(x,y),tileKey=key(x,y);
        if(!tile||tile.river===true||tile.captureZone===true||protectedKeys.has(tileKey)||Number(tile.waterDepth||0)>0)continue;
        const height=Number(tile.elevation||0);if(height<HIGH_SPRING_MIN_ELEVATION)continue;
        const neighbors=DIRS.map(([dx,dy])=>getTile(x+dx,y+dy)).filter(Boolean);
        const downhill=neighbors.filter(next=>Number(next.elevation||0)<height-1e-6);
        const gentleDownhill=downhill.filter(next=>height-Number(next.elevation||0)<=1.0001);
        const cliffFaces=downhill.filter(next=>height-Number(next.elevation||0)>1.0001).length;
        const supported=neighbors.filter(next=>Number(next.elevation||0)>=height-1e-6).length;
        // A natural spring should emerge on a shoulder / slope, not on top of an
        // isolated pillar. It needs at least one walkable-height downhill release,
        // enough lateral support, and at most one immediate cliff face.
        if(!gentleDownhill.length||supported<1||cliffFaces>1||!springCanReachOutlet(tile))continue;
        const lowest=Math.min(...downhill.map(next=>Number(next.elevation||0))),relief=height-lowest;
        const highPenalty=Math.max(0,height-3)*.9,cliffPenalty=cliffFaces*1.2;
        const score=Math.abs(x-xBase)*.12+y*.05+relief*.45+Math.abs(downhill.length-2)*.35+highPenalty+cliffPenalty;
        candidates.push({tile,score});
      }
      candidates.sort((a,b)=>a.score-b.score||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
      // A spring is authored only if an actual channel can join the main stem.
      // Search a small deterministic set of suitable geological outlets rather
      // than creating an orphan source with Q and no physical downstream path.
      let planned=null,shortConnector=null;
      const junctions=river.map(p=>getTile(p.x,p.y)).filter(t=>
        t&&!t.ford&&!t.routeId&&!t.hydrologyDrain&&t.y>=1&&t.y<map.height-2);
      for(const candidate of candidates.slice(0,18)){
        const sorted=[...junctions].sort((a,b)=>
          Math.abs(a.x-candidate.tile.x)+Math.abs(a.y-candidate.tile.y)-
          (Math.abs(b.x-candidate.tile.x)+Math.abs(b.y-candidate.tile.y))||a.y-b.y);
        for(const join of sorted.slice(0,10)){
          const path=naturalRiverPath(candidate.tile,join);
          if(path.length<2||path.length>Math.max(7,Math.round(map.height*.70)))continue;
          const blocked=path.slice(1,-1).some(p=>{
            const t=getTile(p.x,p.y);
            return !t||t.river||t.routeId||t.captureZone||protectedKeys.has(key(p.x,p.y));
          });
          if(blocked)continue;
          // A tributary joins the main river at EXACTLY ONE confluence.
          // An additional side contact creates a shortcut/cycle in the
          // existing river component BFS, which can re-route the main inlet
          // through the tributary pool and block the formal map outlet.
          const joinKey=key(join.x,join.y);
          const multipleJoins=path.slice(0,-1).some((p,i)=>DIRS.some(([dx,dy])=>{
            const adjacent=getTile(p.x+dx,p.y+dy);
            if(!adjacent?.river)return false;
            return key(adjacent.x,adjacent.y)!==joinKey||i!==path.length-2;
          }));
          if(multipleJoins)continue;
          if(path.length>=4){planned={tile:candidate.tile,path};break;}
          if(!shortConnector)shortConnector={tile:candidate.tile,path};
        }
        if(planned)break;
      }
      planned??=shortConnector;
      if(!planned)return null;
      plannedSpringPath=planned.path;
      const source=planned.tile;
      const sourceKey=key(source.x,source.y);
      source.hydrologySource=true;source.hydrologyAuthoredSource=true;source.sourceKind="SPRING_SOURCE";
      const springYield=generatedSourceYield(map,source,source.sourceKind);
      source.hydrologySourceInflow=springYield;source.hydrologyBaseSourceInflow=springYield;
      source.baseDischarge=springYield;source.discharge=springYield;
      source.sourceObjectId=`generated_spring_${source.x}_${source.y}`;source.hydrologySourceNaturalElevation=Number(source.elevation||0);
      // Source is a protected geological object footprint. The terrain remains
      // authored by the map elevation and terrain generators; Hydrology determines
      // its actual water/soil state and WaterRenderer draws the outlet footprint.
      source.springSourceFootprint=true;
      protectedKeys.add(sourceKey);
      return source;
    }


    function placeRiverTile(tx,ty){
      const tile=getTile(tx,ty);
      if(!tile||tile.captureZone===true)return null;

      if(!Number.isFinite(Number(tile.hydrologyChannelBaseElevation)))tile.hydrologyChannelBaseElevation=Number(tile.elevation||0);

      const routeIndex=typeof tile.routeId==="string"?Number(tile.routeId.split("_")[1]):null;
      const isRoute=Number.isInteger(routeIndex);
      const routeSurface=isRoute
        ?(tile.ford
          ?Number(tile.waterSurfaceZ??(Number(tile.elevation||0)+Number(tile.waterDepth||0)))
          :clamp(Number(tile.elevation||0),0,1))
        :0;

      setWater(tile,{
        bed:isRoute?routeSurface-.35:-1,
        depth:isRoute?.35:1,
        river:true,
        ford:isRoute,
        flowX:0,
        flowY:1,
        flowSpeed:isRoute?.45:.62,
        // Retain the real authored inflow on a spring/entry source. The river-bed
        // conversion must not reset its discharge to the generic 1.0.
        discharge:tile.hydrologyAuthoredSource===true&&Number.isFinite(Number(tile.hydrologySourceInflow))
          ?Math.max(0,Number(tile.hydrologySourceInflow)):(isRoute?.8:1)
      });

      const tileKey=key(tile.x,tile.y);
      if(!riverKeys.has(tileKey)){
        riverKeys.add(tileKey);
        river.push({x:tile.x,y:tile.y});
      }
      if(isRoute&&!routeCrossings.has(routeIndex)){
        routeCrossings.set(routeIndex,{x:tile.x,y:tile.y});
        protectedKeys.add(tileKey);
      }
      return tile;
    }

    function layPath(path){
      for(const point of path)placeRiverTile(point.x,point.y);
      return path.length?path[path.length-1]:null;
    }



    // A pre-existing river has one formal OFF_MAP_SOURCE at the map boundary.
    // On-map springs are separate sources and never receive a pre-carved connector.
    const sourceSeed=chooseOffMapSource();
    if(!sourceSeed)throw new Error("Off-map river source generation failed");
    const drainSeed=chooseOffMapDrain(sourceSeed),naturalPath=naturalRiverPath(sourceSeed,drainSeed);
    if(!drainSeed||!naturalPath.length)throw new Error("Terrain-aware off-map river routing failed");
    const authoredSource=placeRiverTile(sourceSeed.x,sourceSeed.y);
    if(authoredSource){
      authoredSource.hydrologyAuthoredSource=true;authoredSource.sourceKind="OFF_MAP_SOURCE";
      const inletYield=generatedSourceYield(map,authoredSource,authoredSource.sourceKind);
      authoredSource.hydrologySourceInflow=inletYield;
      authoredSource.hydrologyBaseSourceInflow=inletYield;
      authoredSource.baseDischarge=inletYield;
      authoredSource.discharge=inletYield;
    }
    layPath(naturalPath.slice(1));

    // Every strategic route receives a real ford connected to the existing river
    // through the same cardinal routing rule. Capture zones are obstacles rather
    // than silently shifting an individual river tile away from its neighbours.
    routes.forEach((route,index)=>{
      if(routeCrossings.has(index))return;
      let best=null;
      for(const rp of route){
        const rpTile=getTile(rp.x,rp.y);
        if(!rpTile||rpTile.captureZone===true)continue;
        for(const rv of river){
          const d=Math.abs(rp.x-rv.x)+Math.abs(rp.y-rv.y);
          if(!best||d<best.d)best={rp,rv,d};
        }
      }
      if(!best)return;

      const crossing=getTile(best.rp.x,best.rp.y);
      if(!crossing)return;
      crossing.routeId=`route_${index}`;
      const path=cardinalPath(best.rv,best.rp);
      if(!path.length)throw new Error(`River ford routing failed for route ${index}`);
      layPath(path.slice(1));

      const ford=getTile(best.rp.x,best.rp.y);
      if(ford){
        ford.routeId=`route_${index}`;
        if(!ford.ford){
          const surface=clamp(Number(ford.elevation||0)+Number(ford.waterDepth||0),0,1);
          setWater(ford,{bed:surface-.35,depth:.35,river:true,ford:true,flowX:0,flowY:1,flowSpeed:.45,discharge:.8});
        }
        ford.ford=true;
        ford.baseFlowSpeed=.45;ford.flowSpeed=.45;
        ford.baseDischarge=.8;ford.discharge=.8;
        routeCrossings.set(index,{x:ford.x,y:ford.y});
        protectedKeys.add(key(ford.x,ford.y));
      }
    });

    // Extra upstream entry mouths are real connected tributaries. The design
    // count and positions vary by seed, but no new inlet is authored without a
    // single downstream junction in the canonical river network.
    function additionalBoundaryInlets(){
      const random=createRandom(`${map.seed}:BOUNDARY_INLET_COUNT`);
      const desired=1+Math.floor(random()*(map.width>=26?3:2));
      const branches=[];
      if(desired<=1)return branches;
      const candidates=[];
      for(let x=2;x<=map.width-3;x++){
        const start=getTile(x,0);
        if(!start||start.river||protectedKeys.has(key(x,0))||Math.abs(x-sourceSeed.x)<4)continue;
        candidates.push({start,score:naturalHeight(start)*1.8+random()*2});
      }
      candidates.sort((a,b)=>a.score-b.score||a.start.x-b.start.x);
      function connect(start,join){
        const startKey=key(start.x,start.y),goal=key(join.x,join.y);
        const queue=[{tile:start,cost:0}],cost=new Map([[startKey,0]]),parent=new Map();
        while(queue.length){
          queue.sort((a,b)=>a.cost-b.cost||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
          const current=queue.shift(),here=key(current.tile.x,current.tile.y);
          if(current.cost>Number(cost.get(here))+1e-8)continue;
          if(here===goal)break;
          for(const[dx,dy]of DIRS){
            const next=getTile(current.tile.x+dx,current.tile.y+dy);
            if(!next||next.x<2||next.x>map.width-3||next.y>Math.ceil(map.height*.55))continue;
            const k=key(next.x,next.y),atGoal=k===goal;
            if(!atGoal&&(next.river||next.captureZone||next.routeId||protectedKeys.has(k)))continue;
            // There is only one contact between the new stream and its trunk.
            if(!atGoal&&DIRS.some(([ox,oy])=>{
              const near=getTile(next.x+ox,next.y+oy);
              return near?.river===true&&key(near.x,near.y)!==goal;
            }))continue;
            const uphill=Math.max(0,naturalHeight(next)-naturalHeight(current.tile));
            const step=1+uphill*2.5+Math.max(0,current.tile.y-next.y)*1.4;
            const nc=current.cost+step;
            if(nc>=Number(cost.get(k)??Infinity)-1e-8)continue;
            cost.set(k,nc);parent.set(k,here);queue.push({tile:next,cost:nc});
          }
        }
        if(!cost.has(goal))return null;
        const path=[];let cursor=goal;
        while(cursor){const[x,y]=cursor.split(',').map(Number);path.push({x,y});if(cursor===startKey)break;cursor=parent.get(cursor);}
        path.reverse();
        return path.length>=3&&path.length<=map.height+5?{path,cost:cost.get(goal)}:null;
      }
      for(const{start}of candidates){
        if(branches.length>=desired-1)break;
        if(branches.some(b=>Math.abs(b.start.x-start.x)<4))continue;
        const joins=river.map(p=>getTile(p.x,p.y)).filter(tile=>
          tile&&!tile.ford&&!tile.routeId&&!tile.captureZone&&
          tile.y>=2&&tile.y<=Math.floor(map.height*.55)&&!tile.hydrologySource)
          .sort((a,b)=>Math.abs(start.x-a.x)+a.y*.5-(Math.abs(start.x-b.x)+b.y*.5));
        let best=null;
        for(const join of joins.slice(0,24)){
          const candidate=connect(start,join);
          if(candidate&&(!best||candidate.cost<best.cost))best=candidate;
        }
        if(!best)continue;
        for(const point of best.path.slice(0,-1)){
          const tile=placeRiverTile(point.x,point.y);
          if(tile)tile.hydrologyInletBranch=true;
        }
        const inlet=getTile(start.x,start.y),rate=generatedSourceYield(map,inlet,"OFF_MAP_SOURCE");
        inlet.hydrologyAuthoredSource=true;inlet.sourceKind="OFF_MAP_SOURCE";
        inlet.hydrologySourceInflow=rate;inlet.hydrologyBaseSourceInflow=rate;
        inlet.baseDischarge=rate;inlet.discharge=rate;
        branches.push({start:{x:inlet.x,y:inlet.y},join:best.path.at(-1),length:best.path.length});
      }
      return branches;
    }
    const inletBranches=additionalBoundaryInlets();

    const spring=placeNaturalSpring();
    let tributary=[];
    if(spring&&plannedSpringPath.length>=2){
      tributary=plannedSpringPath.slice(0,-1).map(p=>{
        const tile=placeRiverTile(p.x,p.y);
        if(tile)tile.hydrologyTributary=true;
        return{x:p.x,y:p.y};
      });
      spring.hydrologySource=true;
    }
    // Preserve shared route connectivity even if a tile's single routeId was
    // reassigned while ensuring each route has a ford.
    const routeEdges=new Set();
    for(const route of routes)for(let i=1;i<route.length;i++){
      const a=key(route[i-1].x,route[i-1].y),b=key(route[i].x,route[i].y);
      routeEdges.add(a+">"+b);routeEdges.add(b+">"+a);
    }
    const profile=finalizeGeneratedRiverProfile(map,protectedKeys,routeEdges);
    profile.inletBranches=inletBranches;
    profile.tributaries=tributary.length?[{
      kind:"SPRING_FED",source:{x:spring.x,y:spring.y},
      cells:tributary,
      join:{x:tributary.at(-1).x+Number(getTile(tributary.at(-1).x,tributary.at(-1).y)?.flowX||0),
        y:tributary.at(-1).y+Number(getTile(tributary.at(-1).x,tributary.at(-1).y)?.flowY||0)}
    }]:[];
    const sourceObjects=spring?[{id:spring.sourceObjectId,x:spring.x,y:spring.y,type:"SPRING",environment:"WATER",destructible:true,blocksMovement:false,floatOnWater:false,hydrologySourceX:spring.x,hydrologySourceY:spring.y}]:[];
    return{tiles:river,crossings:[...routeCrossings.entries()].map(([routeIndex,p])=>({routeIndex,...p})),profile,sourceObjects};
  }

  function zoneTiles(map,x0,y0,w=2,h=2){const out=[];for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){const t=tileAt(map,x,y);if(t)out.push(t);}return out;}
  function areaAround(map,tiles,r=1){const seen=new Set(),out=[];for(const t of tiles)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const x=t.x+dx,y=t.y+dy,k=key(x,y);if(!inBounds(map.width,map.height,x,y)||seen.has(k))continue;seen.add(k);out.push({x,y});}return out;}

  function createCapturePoints(map,routes,protectedKeys){
    const labels=["北側","中央","南側"],ids=["north_outpost","center_outpost","south_outpost"],points=[];
    routes.forEach((route,i)=>{
      const center=route.reduce((best,p)=>Math.abs(p.x-map.width/2)<Math.abs(best.x-map.width/2)?p:best,route[0]);
      const x0=clamp(center.x-1,2,map.width-4),y0=clamp(center.y-(i===1?1:0),1,map.height-3),tiles=zoneTiles(map,x0,y0,2,2);
      tiles.forEach(t=>{setDry(t,Math.min(1,Math.max(0,Number(t.elevation||0))),"PLAIN");t.routeId=`route_${i}`;t.captureZone=true;protectedKeys.add(key(t.x,t.y));});
      points.push({id:ids[i],name:`${labels[i]}據點`,owner:"NEUTRAL",capturable:true,captureTiles:tiles.map(t=>({x:t.x,y:t.y})),area:areaAround(map,tiles,1)});
    });
    return points;
  }

  function paintForest(map,cx,cy,r,rand,protectedKeys){
    for(let y=Math.floor(cy-r);y<=Math.ceil(cy+r);y++)for(let x=Math.floor(cx-r);x<=Math.ceil(cx+r);x++){
      if(!inBounds(map.width,map.height,x,y)||protectedKeys.has(key(x,y)))continue;const t=tileAt(map,x,y);if(!t||t.river||Number(t.waterDepth||0)>0||t.elevation<0)continue;
      const d=Math.hypot((x-cx)/r,(y-cy)/(r*.78));if(d>1||d>.6+rand()*.52)continue;t.terrain="FOREST";
    }
  }
  function addForests(map,cfg,rand,protectedKeys){
    for(let i=0;i<cfg.forestClusters;i++){const cx=1+rand()*(map.width-2),cy=1+rand()*(map.height-2),r=2.2+rand()*Math.max(2,map.height*.15);paintForest(map,cx,cy,r,rand,protectedKeys);}
    const target=Math.round(map.tiles.length*.15);let count=map.tiles.filter(t=>t.terrain==="FOREST").length;
    const candidates=map.tiles.filter(t=>!protectedKeys.has(key(t.x,t.y))&&!t.river&&t.waterDepth<=0&&t.elevation>=0);
    for(const t of candidates){if(count>=target)break;if(rand()<.32){t.terrain="FOREST";count++;}}
  }

  function reachableTiles(map,objects,start){
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const seen=new Set(),q=[{x:start.x,y:start.y}];seen.add(key(start.x,start.y));
    for(let head=0;head<q.length;head++){
      const p=q[head],from=by.get(key(p.x,p.y));
      for(const[dx,dy]of DIRS){
        const x=p.x+dx,y=p.y+dy,k=key(x,y);if(seen.has(k))continue;
        const to=by.get(k);if(!normalPassable(map,objects,from,to))continue;
        seen.add(k);q.push({x,y});
      }
    }
    return seen;
  }

  function highGroundComponents(map){
    const candidates=new Set(map.tiles.filter(t=>Number(t.elevation||0)>=2&&Number(t.waterDepth||0)<=0).map(t=>key(t.x,t.y))),out=[];
    while(candidates.size){
      const first=candidates.values().next().value,[sx,sy]=first.split(",").map(Number),q=[tileAt(map,sx,sy)],component=[];candidates.delete(first);
      while(q.length){
        const t=q.shift();if(!t)continue;component.push(t);
        for(const[dx,dy]of DIRS){
          const k=key(t.x+dx,t.y+dy);if(!candidates.has(k))continue;
          candidates.delete(k);q.push(tileAt(map,t.x+dx,t.y+dy));
        }
      }
      out.push(component);
    }
    return out;
  }

  function rampSearch(map,start,reachable,protectedKeys){
    const startHeight=movementHeight(start),need=Math.max(1,Math.ceil(startHeight));
    const q=[{x:start.x,y:start.y,path:[start]}],seen=new Set([key(start.x,start.y)]);
    while(q.length){
      const cur=q.shift(),last=cur.path[cur.path.length-1];
      for(const[dx,dy]of DIRS){
        const n=tileAt(map,last.x+dx,last.y+dy);if(!n)continue;
        const k=key(n.x,n.y);if(seen.has(k))continue;
        const path=[...cur.path,n];
        if(reachable.has(k)&&path.length-1>=Math.max(1,Math.ceil(startHeight-movementHeight(n))))return path;
        // Natural connected deep pools cannot be rewritten as mountain ramps.
        if(n.river||n.hydrologyNaturalChannelPool===true||n.captureZone||protectedKeys.has(k))continue;
        seen.add(k);
        if(path.length<=need+Math.max(5,Math.ceil(Math.sqrt(map.tiles.length)/2)))q.push({x:n.x,y:n.y,path});
      }
    }
    return null;
  }

  function carveMountainRamp(path,protectedKeys,rampIndex){
    if(!path||path.length<2)return 0;
    const top=path[0],bottom=path[path.length-1],topH=movementHeight(top),bottomH=movementHeight(bottom);
    const grades=path.slice(1,-1).map((tile,index)=>({
      tile,desired:Math.max(bottomH,topH-index-1)
    }));
    const changed=grades.filter(({tile,desired})=>
      Math.abs(Number(tile.elevation||0)-desired)>.0001||Number(tile.waterDepth||0)>0).length;
    if(!changed)return 0; // No terrain mutation and no fake ramp flag.
    for(const {tile,desired} of grades){
      if(Math.abs(Number(tile.elevation||0)-desired)>.0001||Number(tile.waterDepth||0)>0)
        setDry(tile,desired,"PLAIN");
      tile.mountainRamp=true;tile.rampId=`mountain_ramp_${rampIndex}`;
      protectedKeys.add(key(tile.x,tile.y));
    }
    top.mountainRamp=true;top.rampId=`mountain_ramp_${rampIndex}`;
    // Both ends are part of the same access route. The lower endpoint may
    // already be a road or ford, so protect its coordinate without rewriting
    // its existing terrain/hydrology metadata.
    protectedKeys.add(key(top.x,top.y));
    protectedKeys.add(key(bottom.x,bottom.y));
    return changed;
  }

  function ensureMountainAccessibility(map,protectedKeys,baseInfo){
    const report={ramps:0,changedTiles:0,connectedComponents:0,remainingInaccessible:0};
    let guard=0;
    while(guard++<map.tiles.length){
      const reachable=reachableTiles(map,[],baseInfo.playerCore);
      const components=highGroundComponents(map).filter(component=>component.some(t=>!reachable.has(key(t.x,t.y))));
      if(!components.length)break;
      let connected=false;
      components.sort((a,b)=>b.length-a.length);
      for(const component of components){
        const unreachable=component.filter(t=>!reachable.has(key(t.x,t.y)));
        const edges=unreachable.filter(t=>DIRS.some(([dx,dy])=>!component.some(c=>c.x===t.x+dx&&c.y===t.y+dy)))
          .sort((a,b)=>movementHeight(a)-movementHeight(b));
        let best=null;
        for(const edge of edges){
          const path=rampSearch(map,edge,reachable,protectedKeys);
          if(path&&(!best||path.length<best.length))best=path;
        }
        if(!best)continue;
        const modified=carveMountainRamp(best,protectedKeys,report.ramps);
        // Repeating a no-op ramp cannot connect a mountain. The original
        // loop could run map.tiles.length times without altering the terrain.
        if(modified<=0)continue;
        report.changedTiles+=modified;
        report.ramps++;report.connectedComponents++;connected=true;break;
      }
      if(!connected)break;
    }
    const finalReachable=reachableTiles(map,[],baseInfo.playerCore);
    report.remainingInaccessible=highGroundComponents(map).filter(component=>!component.some(t=>finalReachable.has(key(t.x,t.y)))).length;
    return report;
  }

  // Use the same movement-height/passability graph as mountain ramp creation.
  // Baseline is taken AFTER watershed conditioning, before random obstacles.
  // Cores are actual blocking objects: seed from each own core (virtual exit),
  // never treat the opposite core as a walkable bridge.
  function mountainAccessBaseline(map,objects,starts){
    const fixed=[...objects,...starts.filter(c=>!objects.some(o=>o.blocksMovement&&o.x===c.x&&o.y===c.y))
      .map(c=>({x:c.x,y:c.y,blocksMovement:true}))];
    const components=highGroundComponents(map);
    const ramps=map.tiles.filter(t=>t.mountainRamp).map(t=>key(t.x,t.y));
    const sides=starts.map(start=>{
      const reachable=reachableTiles(map,fixed,start);
      return{start,groups:components.map(c=>c.map(t=>key(t.x,t.y)).filter(k=>reachable.has(k))).filter(g=>g.length),
        ramps:ramps.filter(k=>reachable.has(k))};
    });
    return{fixed,sides};
  }
  function mountainAccessLosses(map,baseline,rocks){
    const blocked=new Set(rocks.filter(o=>!o.destroyed&&o.blocksMovement).map(o=>key(o.x,o.y)));
    const losses=[];
    for(const {start,groups,ramps} of baseline.sides){
      const reachable=reachableTiles(map,[...baseline.fixed,...rocks],start);
      for(const group of groups){
        // A rock can occupy a mountain tile, but cannot isolate any remaining
        // previously reachable mountain tile or occupy the entire access area.
        const open=group.filter(k=>!blocked.has(k));
        if(!open.length)losses.push(`MOUNTAIN_ACCESS_CLOSED_${start.x}_${start.y}_${group[0]}`);
        else for(const k of open)if(!reachable.has(k))losses.push(`MOUNTAIN_ACCESS_LOST_${start.x}_${start.y}_${k}`);
      }
      for(const k of ramps)if(!reachable.has(k))losses.push(`MOUNTAIN_RAMP_BLOCKED_${start.x}_${start.y}_${k}`);
    }
    return losses;
  }
  function addRocks(map,cfg,rand,protectedKeys,baseInfo,fixedObjects=[]){
    const candidates=map.tiles.filter(t=>!protectedKeys.has(key(t.x,t.y))&&!t.mountainRamp&&!t.river&&!t.hydrologyNaturalChannelPool&&t.terrain==="PLAIN"&&t.waterDepth<=0&&DIRS.some(([dx,dy])=>{const n=tileAt(map,t.x+dx,t.y+dy);return n&&t.elevation>n.elevation;})),objects=[];
    const baseline=mountainAccessBaseline(map,fixedObjects,[baseInfo.playerCore,baseInfo.enemyCore]);
    while(objects.length<cfg.rocks&&candidates.length){
      const n=Math.floor(rand()*candidates.length),t=candidates.splice(n,1)[0];
      const rock={id:`generated_rock_${objects.length}`,x:t.x,y:t.y,type:"ROCK",environment:"STONE",destructible:true,blocksMovement:true,breaksIntoTerrain:"PLAIN"};
      // Test the cumulative set, not just the current rock in isolation. Two
      // otherwise safe rocks can jointly cut both entries to a mountain.
      if(mountainAccessLosses(map,baseline,[...objects,rock]).length)continue;
      t.material="ROCK";objects.push(rock);
    }
    return objects;
  }

  // Natural outcrops belong to the finished relief, not absolute altitude.
  // At a projecting rock spur (cliff faces on three or more sides), the
  // continuous rock substrate can outcrop. Ordinary cliff lips and
  // corners retain their soil cover to avoid widespread impermeable banks.
  // Keep established forest cover, engineered access and water geology intact.
  // Run after obstacle placement; this is passable substrate, not a new rock
  // object, and does not consume the map's random stream or change geometry.
  function exposeNaturalOutcrops(map,protectedKeys){
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    let count=0;
    for(const t of map.tiles){
      if(t.terrain!=="PLAIN"||t.material||t.river||t.hydrologyNaturalChannelPool||
         t.mountainRamp||t.routeId||t.captureZone||t.core||t.waterDepth>0||protectedKeys.has(key(t.x,t.y)))continue;
      const exposed=(dx,dy)=>{
        const n=by.get(key(t.x+dx,t.y+dy));
        return !!n&&n.terrain!=="WALL"&&Number(t.elevation||0)-Number(n.elevation||0)>1.0001;
      };
      if(DIRS.filter(([dx,dy])=>exposed(dx,dy)).length<3)continue;
      t.material="ROCK";count++;
    }
    return count;
  }

  function baseArea(map,owner,b){const out=[],left=owner==="PLAYER",core=left?b.playerCore:b.enemyCore;for(let y=b.mid-b.half;y<=b.mid+b.half;y++)for(let i=0;i<b.depth;i++){const x=left?i:map.width-1-i;if(inBounds(map.width,map.height,x,y)&&!(x===core.x&&y===core.y))out.push({x,y});}return out;}

  function movementHeight(tile){if(!tile)return 0;const depth=Math.max(0,Number(tile.waterDepth||0));return depth>0?Number(tile.elevation||0)+depth:Number(tile.elevation||0);}
  function normalPassable(map,objects,from,to){
    if(!to||!TERRAINS[to.terrain]?.passable||isDeepVolcanicLava(to))return false;
    if(objects.some(o=>!o.destroyed&&o.blocksMovement&&o.x===to.x&&o.y===to.y))return false;
    return Math.abs(movementHeight(to)-movementHeight(from))<=1.0001;
  }
  function hasPath(map,objects,start,goal){
    const q=[start],seen=new Set([key(start.x,start.y)]);
    while(q.length){const p=q.shift();if(p.x===goal.x&&p.y===goal.y)return true;const from=tileAt(map,p.x,p.y);for(const[dx,dy]of DIRS){const x=p.x+dx,y=p.y+dy,k=key(x,y);if(seen.has(k))continue;const to=tileAt(map,x,y);if(!normalPassable(map,objects,from,to))continue;seen.add(k);q.push({x,y});}}
    return false;
  }

  function riverComponentCount(map){
    const riverTiles=(map?.tiles||[]).filter(tile=>tile?.river===true);
    if(!riverTiles.length)return 0;
    const byKey=new Map(riverTiles.map(tile=>[key(tile.x,tile.y),tile]));
    const remaining=new Set(byKey.keys());
    let components=0;
    while(remaining.size){
      components++;
      const first=remaining.values().next().value;
      remaining.delete(first);
      const queue=[byKey.get(first)];
      while(queue.length){
        const tile=queue.shift();
        if(!tile)continue;
        for(const[dx,dy]of DIRS){
          const neighborKey=key(tile.x+dx,tile.y+dy);
          if(!remaining.has(neighborKey))continue;
          remaining.delete(neighborKey);
          queue.push(byKey.get(neighborKey));
        }
      }
    }
    return components;
  }

  function validateBattlefield(map,objects,cores,points,routes,river){
    const p=cores.find(c=>c.owner==="PLAYER"),e=cores.find(c=>c.owner==="ENEMY"),errors=[];
    const riverComponents=riverComponentCount(map);if(riverComponents!==1)errors.push(`RIVER_DISCONNECTED_${riverComponents}`);
    // Every interior non-lake land point must be able to descend to a real
    // river or open boundary. Roads and capture points have no exceptions.
    const byDrain=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    for(const tile of map.tiles){
      if(tile.river||tile.hydrologyNaturalChannelPool||tile.x===0||tile.y===0||
         tile.x===map.width-1||tile.y===map.height-1)continue;
      if(!DIRS.some(([dx,dy])=>Number(byDrain.get(key(tile.x+dx,tile.y+dy))?.elevation??Infinity)<Number(tile.elevation)-.0001))
        errors.push(`DRAINAGE_SINK_${tile.x}_${tile.y}`);
    }
    const by=new Map(map.tiles.map(tile=>[key(tile.x,tile.y),tile]));
    for(const tile of map.tiles.filter(t=>t.river))for(const [dx,dy] of DIRS){
      const bank=by.get(key(tile.x+dx,tile.y+dy));
      if(bank&&!bank.river&&!bank.hydrologyNaturalChannelPool&&
         Number(bank.elevation||0)<Number(tile.elevation||0)-.0001)
        errors.push(`RIVER_ABOVE_BANK_${tile.x}_${tile.y}`);
    }
    for(const tile of map.tiles){
      if(tile.hydrologyNaturalChannelPool===true){
        const seen=new Set([key(tile.x,tile.y)]),queue=[tile];let connected=false;
        for(let head=0;head<queue.length&&!connected;head++){
          const here=queue[head];
          for(const [dx,dy] of DIRS){
            const next=by.get(key(here.x+dx,here.y+dy));
            if(next?.river===true){connected=true;break;}
            if(!next?.hydrologyNaturalChannelPool||seen.has(key(next.x,next.y)))continue;
            seen.add(key(next.x,next.y));queue.push(next);
          }
        }
        if(!connected)errors.push(`POOL_UNCONNECTED_${tile.x}_${tile.y}`);
      }
    }
    // Independently validate the final obstacle layout against the actual
    // pre-rock access graph, including naturally traversable mountain slopes.
    const rocks=objects.filter(o=>o.type==="ROCK"&&o.blocksMovement&&!o.destroyed);
    const fixed=objects.filter(o=>!rocks.includes(o));
    const blockedRamps=new Set(rocks.map(o=>key(o.x,o.y)));
    for(const tile of map.tiles)if(tile.mountainRamp&&blockedRamps.has(key(tile.x,tile.y)))
      errors.push(`MOUNTAIN_RAMP_ROCK_${tile.x}_${tile.y}`);
    errors.push(...mountainAccessLosses(map,mountainAccessBaseline(map,fixed,[p,e]),rocks));
    if(!hasPath(map,objects,p,e))errors.push("CORE_TO_CORE");
    for(const point of points){const goal=point.captureTiles?.[0];if(goal&&!hasPath(map,objects,p,goal))errors.push(`PLAYER_TO_${point.id}`);if(goal&&!hasPath(map,objects,e,goal))errors.push(`ENEMY_TO_${point.id}`);}
    routes.forEach((route,i)=>{
      for(let n=1;n<route.length;n++){const a=tileAt(map,route[n-1].x,route[n-1].y),b=tileAt(map,route[n].x,route[n].y);if(!a||!b||Math.abs(movementHeight(a)-movementHeight(b))>1.0001){errors.push(`ROUTE_${i}_CLIMB`);break;}}
      const crossing=river.crossings.find(c=>c.routeIndex===i),ford=crossing&&tileAt(map,crossing.x,crossing.y);if(!ford?.river||!ford?.ford||Number(ford.waterDepth||0)>.6)errors.push(`ROUTE_${i}_FORD`);
    });
    return{ok:errors.length===0,errors};
  }

  function authorBedComposition(map){
    const by=new Map(map.tiles.map(t=>[key(t.x,t.y),t]));
    const beds=map.tiles.filter(t=>BED_MATERIALS.includes(t.hydrologyBedMaterial));
    const connected=(a,b)=>!!a&&!!b&&BED_MATERIALS.includes(b.hydrologyBedMaterial)&&
      Math.abs(Number(a.elevation)-Number(b.elevation))<=1.0001;
    for(const tile of beds){
      const counts={};
      const add=(t,area)=>{const k=t.hydrologyBedMaterial;counts[k]=(counts[k]||0)+area;};
      // Integrate the existing half-tile smoothstep seam over four equal
      // quadrants. Mean blend is 1/4 (integral of smoothstep is 1/2,
      // multiplied by 1/2 at the shared border). Bilinear areas are thus
      // 9/16, 3/16, 3/16, 1/16. These are geometry, NOT calibrated rates.
      // Never blend across a cliff or onto land outside the authored bed.
      for(const dx of [-1,1])for(const dy of [-1,1]){
        const rawX=by.get(key(tile.x+dx,tile.y)),rawY=by.get(key(tile.x,tile.y+dy)),corner=by.get(key(tile.x+dx,tile.y+dy));
        const x=connected(tile,rawX)?rawX:tile,y=connected(tile,rawY)?rawY:tile;
        const diagonal=(x!==tile&&connected(x,corner))||(y!==tile&&connected(y,corner))?corner:x!==tile?x:y;
        add(tile,9);add(x,3);add(y,3);add(diagonal,1);
      }
      tile.hydrologyBedComposition=Object.fromEntries(BED_MATERIALS.filter(k=>counts[k]).map(k=>[k,counts[k]/64]));
    }
  }

  function stats(map){const e=map.tiles.map(t=>Number(t.elevation||0));return{minElevation:Math.min(...e),maxElevation:Math.max(...e),waterTiles:map.tiles.filter(t=>t.waterDepth>0).length,riverTiles:map.tiles.filter(t=>t.river).length,fordTiles:map.tiles.filter(t=>t.ford).length,forestTiles:map.tiles.filter(t=>t.terrain==="FOREST").length,highGroundTiles:map.tiles.filter(t=>Number(t.elevation||0)>=2).length};}

  function finalizeObjectives(map,baseInfo,capturePoints,coreRules,objects=[]){
    const hp=Math.max(1,Number(coreRules.hp??600)),shield=Math.max(0,Number(coreRules.shield??0)),defense=Math.max(0,Number(coreRules.defense??0));
    const cores=[
      {id:"player_core",name:"我方 Core",owner:"PLAYER",x:baseInfo.playerCore.x,y:baseInfo.playerCore.y,hp,maxHp:hp,shield,maxShield:shield,defense},
      {id:"enemy_core",name:"敵方 Core",owner:"ENEMY",x:baseInfo.enemyCore.x,y:baseInfo.enemyCore.y,hp,maxHp:hp,shield,maxShield:shield,defense}
    ];
    map.objects=[...cores.map(c=>({id:`${c.id}_object`,x:c.x,y:c.y,type:"CORE",environment:"STONE",destructible:false,blocksMovement:true})),...objects];
    const deploymentPoints=[{id:"player_base",name:"我方本陣",owner:"PLAYER",capturable:false,captureTiles:[],area:baseArea(map,"PLAYER",baseInfo)},...capturePoints,{id:"enemy_base",name:"敵方本陣",owner:"ENEMY",capturable:false,captureTiles:[],area:baseArea(map,"ENEMY",baseInfo)}];
    return {cores,deploymentPoints};
  }

  // Authored terrain variant, not a transformation of a live river watershed.
  // A flat 4×4 summit is reserved for future encounters. Outer roads are outside
  // the active cone, and both sides climb the same cardinal elevation steps.
  // The public rule accepts only legitimate volcano sizes, never client
  // dimensions, terrain, seed, victory or boss parameters.
  function normalizeVolcanoMatch(value){
    if(value==null)return null;
    if(typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(",")!=="mapSize,mode"||
       value.mode!=="PVPVE"||!Object.hasOwn(SIZE_PRESETS,value.mapSize)||!supportsLargeScenario(SIZE_PRESETS[value.mapSize]))
      throw new Error("INVALID_VOLCANO_MATCH");
    return {mode:"PVPVE",mapSize:value.mapSize};
  }
  // Room capacity is a lobby setting, not a client-supplied battlefield rule.
  function normalizeCoopMatch(value){
    if(typeof value!=="object"||value===null||Array.isArray(value)||
       !["mapSize,mode,partySize","mapSize,mode,partner,partySize","humanSeats,mapSize,mode,partySize"].includes(Object.keys(value).sort().join(","))||
       (Object.hasOwn(value,"partner")&&(value.partner!=="AI"||value.partySize<2))||
       (Object.hasOwn(value,"humanSeats")&&(!Number.isInteger(value.humanSeats)||value.humanSeats<2||value.humanSeats>=value.partySize))||
       value.mode!=="PVE_COOP"||!Object.hasOwn(SIZE_PRESETS,value.mapSize)||
       !supportsLargeScenario(SIZE_PRESETS[value.mapSize])||
       !Number.isInteger(value.partySize)||value.partySize<1||value.partySize>4)
      throw new Error("INVALID_COOP_MATCH");
    return {mode:"PVE_COOP",mapSize:value.mapSize,partySize:value.partySize,...(value.partner==="AI"?{partner:"AI"}:Object.hasOwn(value,"humanSeats")?{humanSeats:value.humanSeats}:{})};
  }
  // Human seats are contiguous at the front. Existing all-human and
  // captain-plus-AI rooms retain their serialized scenario format.
  function coopHumanSeats(scenario){
    return scenario?.mode==="PVE_COOP"?(scenario.humanSeats??(scenario.partner==="AI"?1:scenario.partySize)):0;
  }
  function isCoopAiSeat(scenario,seat){
    return scenario?.mode==="PVE_COOP"&&Number.isInteger(seat)&&seat>=coopHumanSeats(scenario)&&seat<scenario.partySize;
  }
  function normalizeRoomScenario(value){
    return value?.mode==="PVE_COOP"?normalizeCoopMatch(value):normalizeVolcanoMatch(value);
  }
  function generateVolcano({seed=randomSeed(),coreRules={},size=VOLCANO.size,dryBossTrial=false}={}){
    const cfg=preset(size),resolvedSeed=Number(seed)>>>0;
    const map={id:`generated_volcano_${resolvedSeed}`,name:VOLCANO.label,width:cfg.width,height:cfg.height,seed:resolvedSeed,size:cfg.id,generated:true,tiles:[],objects:[]};
    const shape=VOLCANO.geology,span=VOLCANO.summitSpan;
    const left=(cfg.width-span)/2,top=(cfg.height-span)/2,right=left+span-1,bottom=top+span-1;
    const border=shape.causewayInset,summitHeight=top-border-1;
    const craterFloor=summitHeight-shape.terraceStep;
    const opposite=(x,y)=>({x:cfg.width-1-x,y:cfg.height-1-y});
    const rng=createRandom(`${resolvedSeed}:VOLCANIC_GEOLOGY`);
    const offset=rng()<.5?0:span-1,westVent=offset===0,outward=westVent?-1:1,
      north={x:left+offset+outward,y:top-2};
    const vents=[north,opposite(north.x,north.y)];
    const apron=elevationField(cfg.width,cfg.height,cfg,createRandom(`${resolvedSeed}:VOLCANIC_APRON`));
    // Paired ridges and collapsed benches are actual step heights. The broad
    // outer apron is bare basalt as well; elevation does not imply grass/soil.
    for(let y=0;y<cfg.height;y++)for(let x=0;x<cfg.width;x++){
      const dx=Math.max(0,left-x,x-right),dy=Math.max(0,top-y,y-bottom);
      const summit=dx===0&&dy===0;
      const polarX=y<cfg.height/2?x:cfg.width-1-x,polarY=Math.min(y,cfg.height-1-y);
      const distance=Math.max(dx,dy)+Math.floor(Math.min(dx,dy)/shape.terraceStep);
      const cone=Math.max(0,summitHeight-distance);
      const stepped=cone===0?0:Math.floor(cone/shape.terraceStep)*shape.terraceStep;
      const ridged=(polarX+polarY+offset)%shape.terraceStep===0;
      const ridgeEdge=left-shape.ridgeInset;
      const spur=polarX<=ridgeEdge&&polarX>ridgeEdge-shape.ridgeWidth&&polarY>=border+1&&polarY<=top+1;
      const ridge=spur?Math.max(0,summitHeight-1-Math.floor((polarY-border-1)/shape.ridgeWidth)):0;
      const shelf=clamp(apron[polarY][polarX],-1,shape.terraceStep);
      const legacyHeight=summit?craterFloor:cone===0&&ridge===0?shelf:
        Math.min(summitHeight-1,Math.max(ridge,stepped+(ridged?1:0)));
      // The live battlefield starts on a real radial flank, not on a plane
      // with a few added hills. The concave grade steepens toward the rim;
      // the seed perturbs it in eighth-tile steps without needing flat terraces.
      const radius=Math.hypot((x-(cfg.width-1)/2)/((cfg.width-1)/2),
        (y-(cfg.height-1)/2)/((cfg.height-1)/2));
      const grade=(summitHeight+shape.terraceStep*.5)*(1-Math.min(1.12,radius)**.70);
      const profileHeight=Math.round((grade+(.10*shelf)+(ridged?.16:0))*8)/8;
      const elevation=dryBossTrial?legacyHeight:summit?craterFloor:profileHeight;
      map.tiles.push({x,y,terrain:"HIGH_GROUND",elevation,waterDepth:0,waterSurfaceZ:null,
        basalt:true,volcanicFacies:summit?"GLASS":spur||ridged&&cone>0?"SCORIA":elevation>0?"BASALT":"ASH",...(cone>0&&elevation>0&&!summit?{volcanic:true}:{})});
    }
    map.volcano={vents,nextEruption:VOLCANO.firstEruption,summit:{x:left,y:top,width:span,height:span}};
    function rock(x,y,elevation,{hot=false,depth=0}={}){
      const t=tileAt(map,x,y);
      setDry(t,elevation,"HIGH_GROUND");t.basalt=true;
      t.volcanicFacies=hot?"GLASS":elevation>0?"BASALT":"ASH";
      if(hot)t.volcanic=true;else delete t.volcanic;
      if(depth>0)t.lavaDepth=depth;else delete t.lavaDepth;
    }
    function mirroredRock(x,y,elevation,options){
      rock(x,y,elevation,options);
      const pair=opposite(x,y);rock(pair.x,pair.y,elevation,options);
    }
    // A single drowned caldera with two low breaches. The public encounter's
    // central floor is lava; the explicit dry Treant test retains its dry pad.
    const basinBed=craterFloor-shape.terraceStep-1,lakeLip=craterFloor-1;
    const basin=[],rim=new Map();
    for(let y=top-3;y<top;y++){
      const bankInset=y===top-3?0:1;
      for(let x=left-bankInset;x<=right+bankInset;x++)basin.push({x,y});
    }
    const lakeKeys=new Set(basin.map(t=>key(t.x,t.y)));
    for(const t of basin)for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const x=t.x+dx,y=t.y+dy,k=key(x,y);
      if(y>=top||lakeKeys.has(k))continue;
      rim.set(k,{x,y});
    }
    for(const p of rim.values()){
      const narrow=p.x<left||p.x>right;
      const crest=narrow?summitHeight-1:summitHeight+(p.x+offset)%2;
      mirroredRock(p.x,p.y,crest);
      tileAt(map,p.x,p.y).volcanicFacies="SCORIA";
      const other=opposite(p.x,p.y);tileAt(map,other.x,other.y).volcanicFacies="SCORIA";
    }
    for(const p of basin)
      mirroredRock(p.x,p.y,basinBed,{hot:true,depth:(lakeLip-basinBed)*VOLCANO.exteriorLava.restingFill});
    // Cut an actual narrow spillway out through the broad rim. The channel
    // bends away from the fighting shelves and ends before the outer causeway.
    const lip={x:north.x+outward,y:north.y};
    mirroredRock(lip.x,lip.y,lakeLip,{hot:true});
    if(dryBossTrial){
      for(let y=border+1;y<=lip.y;y++){
        const drop=lip.y-y,z=Math.min(lakeLip-1-drop,shape.terraceStep);
        mirroredRock(lip.x+outward,y,z,{hot:true});
        if(drop>0)mirroredRock(lip.x,y,z,{hot:true});
        if(y<=border+shape.channelBankWidth)mirroredRock(lip.x+outward*2,y,z-1,{hot:true});
      }
    }else{
      // A continuous descending ravine turns along the inner shoulder of the
      // dry causeway into a low catch basin, not across the objective roads.
      const footY=border+1,feet=[];
      for(let y=lip.y-1;y>=footY;y--)feet.push({x:lip.x,y});
      for(let i=1;i<=shape.channelBankWidth+1;i++)feet.push({x:lip.x+outward*i,y:footY});
      feet.forEach(({x,y},i)=>{
        const depth=(lakeLip+shape.basementDepth)*(i+1)/feet.length;
        mirroredRock(x,y,Math.round((lakeLip-depth)*1000)/1000,{hot:true});
      });
      const end=feet.at(-1);
      map.volcano.runout={basins:[end,opposite(end.x,end.y)]};
    }
    map.volcano.outlets=[lip,opposite(lip.x,lip.y)];
    const reflected=basin.map(({x,y})=>opposite(x,y));
    if(dryBossTrial)map.volcano.basins=[basin,reflected];
    else{
      const center=[];
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        rock(x,y,basinBed,{hot:true,depth:(lakeLip-basinBed)*VOLCANO.exteriorLava.restingFill});
        center.push({x,y});
      }
      map.volcano.lake=[...basin,...center,...reflected];
    }
    // Karst-like erosion silhouette in volcanic rock, not a separate
    // limestone physics system. Deep slots and separated spires are real
    // ground heights. Keep this formation off both main approaches.
    const flank=westVent?right+1:left-1,flankDir=westVent?1:-1;
    for(let i=0;i<shape.spireCells;i++){
      const x=flank+flankDir*i,y=top-1-(i%2);
      if(!tileAt(map,x,y)?.lavaDepth)mirroredRock(x,y,summitHeight-1-(i%2));
      const slotY=y-1,slotX=x+flankDir;
      if(!tileAt(map,slotX,slotY)?.lavaDepth&&slotY>border)
        mirroredRock(slotX,slotY,-shape.gullyDepth);
    }
    const protectedKeys=new Set(),baseInfo=carveBaseZones(map,protectedKeys);
    map.volcano.raidBounds={left:baseInfo.depth,right:map.width-1-baseInfo.depth};
    for(const k of protectedKeys){const [x,y]=k.split(",").map(Number);mirroredRock(x,y,0);}
    const lanes=[border,cfg.height-1-border];
    const perimeter=lanes.map(y=>Array.from({length:cfg.width-2},(_,i)=>({x:i+1,y})));
    const routeSites=[];
    const bank=craterFloor+(dryBossTrial?0:.5);
    const shores=[{x:left-1,y:baseInfo.mid-1},opposite(left-1,baseInfo.mid-1)];
    if(dryBossTrial){
      for(const route of perimeter)for(const p of route)rock(p.x,p.y,0);
      for(let y=border;y<=cfg.height-1-border;y++){
        rock(1,y,0);rock(cfg.width-2,y,0);
      }
      for(let y=top;y<=bottom;y++){
        mirroredRock(left-1,y,bank);
        mirroredRock(left-2,y,bank-1);
      }
      for(let x=1;x<left;x++)
        mirroredRock(x,baseInfo.mid-1,Math.max(0,bank+1-(left-x)));
    }else{
      const road=border,profile=VOLCANO.exteriorLava.roadInterruption[cfg.id];
      const grading=(z)=>Math.round(z*1000)/1000;
      const grade=(x,y,z,flags={})=>{
        rock(x,y,grading(z));const t=tileAt(map,x,y);
        Object.assign(t,flags);routeSites.push({x,y});
        return t;
      };
      const gradeBoth=(x,y,z,flags={})=>{
        grade(x,y,z,flags);const p=opposite(x,y);grade(p.x,p.y,z,flags);
      };
      function walk(points){
        const line=[{...points[0]}];
        for(const end of points.slice(1)){
          const begin=line.at(-1);
          if(begin.x!==end.x&&begin.y!==end.y)throw new Error("Nonorthogonal volcano route");
          const dx=Math.sign(end.x-begin.x),dy=Math.sign(end.y-begin.y);
          const distance=Math.abs(end.x-begin.x)+Math.abs(end.y-begin.y);
          for(let n=1;n<=distance;n++)line.push({x:begin.x+dx*n,y:begin.y+dy*n});
        }
        return line;
      }
      function gradeRoute(line,levels,flags={}){
        for(let i=0;i<line.length;i++){
          const {x,y}=line[i];gradeBoth(x,y,levels(i,x,y),flags);
        }
      }
      // Side shoulders connect a few discrete traversable grades. The
      // elevated edges remain actual columns and never flatten to sea level.
      const flankStart=walk([{x:1,y:baseInfo.mid},{x:1,y:road},{x:4,y:road}]);
      const flankEnd=walk([{x:cfg.width-2,y:baseInfo.mid-1},{x:cfg.width-2,y:road},{x:cfg.width-5,y:road}]);
      for(const path of [flankStart,flankEnd])
        gradeRoute(path,(i,x,y)=>protectedKeys.has(key(x,y))?0:Math.min(.50,i*.075),
          {volcanicApproach:true});
      const roadLevel=x=>.5+.625*Math.sin(Math.PI*(x-4)/(cfg.width-9));
      for(let x=4;x<=cfg.width-5;x++)gradeBoth(x,road,roadLevel(x),{volcanicApproach:true});
      const ford=tileAt(map,lip.x,road);
      const fordFlag={volcanicApproach:true,surfaceDisruption:{lavaCrossing:true}};
      gradeBoth(ford.x,ford.y,-profile.crossingDepth,fordFlag);
      for(let dx=1;dx<=Math.ceil(profile.crossingDepth+1.125);dx++){
        for(const sx of [-1,1]){
          const x=ford.x+dx*sx;
          gradeBoth(x,road,Math.min(roadLevel(x),dx-profile.crossingDepth),{volcanicApproach:true});
        }
      }
      // A brittle shoulder sits on the inboard side of the lower route, not
      // over the high alternate. Capture actual falling volume in the notch.
      const slideX=lip.x-7*outward,slideFloor=roadLevel(slideX)-.20;
      const slideY=road+2,shoulderZ=slideFloor+shape.basementDepth+1;
      gradeBoth(slideX,slideY,shoulderZ,{rockMass:shape.basementDepth+1,rockCohesion:.6});
      for(const dx of [-1,1])gradeBoth(slideX+dx,slideY,shoulderZ-.25);
      gradeBoth(slideX,slideY+1,shoulderZ-.125);
      gradeBoth(slideX,road-1,slideFloor+.375);
      gradeBoth(slideX,road+1,slideFloor+2.5);
      for(const dx of [-1,1])gradeBoth(slideX+dx,road+1,slideFloor+2.25);
      gradeBoth(slideX,road,slideFloor,{volcanicApproach:true,surfaceDisruption:{rockCatchment:true}});
      // A short exposed ridge bends around both independent hazards. Its
      // center is the first contact/outpost, below the summit and on tiny
      // saddles, never a tunnel, portal, or second tile layer.
      const lowX=Math.min(ford.x,slideX)-3,highX=Math.max(ford.x,slideX)+3;
      const ridge=walk([{x:lowX,y:road},{x:lowX,y:road-1},{x:lowX+1,y:road-1},{x:lowX+1,y:road-2},
        {x:highX-1,y:road-2},{x:highX-1,y:road-1},{x:highX,y:road-1},{x:highX,y:road}]);
      const from=Number(tileAt(map,lowX,road).elevation),to=Number(tileAt(map,highX,road).elevation),
        lift=summitHeight*.32;
      gradeRoute(ridge,(i)=>{
        const u=i/(ridge.length-1);
        return from+(to-from)*u+Math.sin(Math.PI*u)*lift;
      },{volcanicRidge:true});
      const crest=ridge[Math.floor(ridge.length/2)];
      const meeting={x:crest.x,y:crest.y+1};
      gradeBoth(meeting.x,meeting.y,Number(tileAt(map,crest.x,crest.y).elevation)-.30,{volcanicRidge:true});
      map.volcano.routes=[{lavaCrossing:{x:ford.x,y:ford.y},rockShoulder:{x:slideX,y:slideY},
        rockCatchment:{x:slideX,y:road},ridge,meeting},
        {lavaCrossing:opposite(ford.x,ford.y),rockShoulder:opposite(slideX,slideY),
          rockCatchment:opposite(slideX,road),ridge:ridge.map(p=>opposite(p.x,p.y)),meeting:opposite(meeting.x,meeting.y)}];
      map.volcano.ridges=map.volcano.routes.map(r=>r.ridge);
      map.volcano.walkableSummitApproaches=shores.map(p=>({...p}));
      const {eruptionPulseScale,substeps}=profile;
      Object.assign(map.volcano.runout,{eruptionPulseScale,substeps});
      // The routed summit access climbs through several bends. Each real
      // cardinal step stays within ordinary movement limits, with a tight
      // final shore ledge, while the whole flank still shows the cone relief.
      const mid=baseInfo.mid-1,x=baseInfo.depth;
      const climb=walk([{x:x-1,y:mid},{x:x+2,y:mid},{x:x+2,y:mid-2},
        {x:left-3,y:mid-2},{x:left-3,y:mid},{x:left-1,y:mid}]);
      gradeRoute(climb,i=>bank*i/(climb.length-1),{volcanicRidge:true});
      map.volcano.summitSwitchbacks=[climb,climb.map(p=>opposite(p.x,p.y))];
      for(let y=top;y<=bottom;y++){
        if(y!==mid)gradeBoth(left-1,y,bank+(y===top||y===bottom?.125:0));
      }
    }
    function seedCharredWood(excluded){
      const fixed=new Set([...protectedKeys,...perimeter.flat().map(p=>key(p.x,p.y)),
        ...excluded.map(t=>key(t.x,t.y))]);
      const deadwood=[],grove=map.tiles.filter(t=>t.y>border+1&&t.y<top&&t.x>1&&t.x<cfg.width-2&&
        !t.lavaDepth&&t.elevation>=0&&t.elevation<summitHeight-1&&!fixed.has(key(t.x,t.y))&&
        !fixed.has(key(cfg.width-1-t.x,cfg.height-1-t.y))&& Math.abs(t.x-north.x)<=span*2)
        .map(t=>({t,roll:rng()})).sort((a,b)=>a.roll-b.roll);
      for(const {t} of grove){
        if(deadwood.some(o=>Math.abs(o.x-t.x)+Math.abs(o.y-t.y)<shape.channelBankWidth+1))continue;
        const stump=deadwood.length===0;
        for(const p of [t,opposite(t.x,t.y)])deadwood.push({id:`charred_${p.x}_${p.y}`,x:p.x,y:p.y,
          type:stump?"STUMP":"DEAD_TREE",charred:true,smoldering:stump,blocksMovement:false,name:stump?"焦黑樹樁":"燒焦的枯木"});
        if(deadwood.length>=shape.groveSize*2)break;
      }
      return deadwood;
    }
    const northOutpostX=westVent?right+3:left-4;
    const southOutpost=opposite(northOutpostX+1,border);
    const goals=dryBossTrial?[{x:northOutpostX,y:border-1},southOutpost]:map.volcano.routes.map(r=>r.meeting);
    const capturePoints=goals.map(({x,y},i)=>{
      const tiles=dryBossTrial?zoneTiles(map,x,y):[{x,y},{x,y:y+(i===0?-1:1)}];
      // The summit battlefield's outpost occupies a small switchback saddle,
      // and deployment expands only over adjacent compatible grades.
      const area=dryBossTrial?areaAround(map,tiles,1):areaAround(map,tiles,1).filter(p=>
        Math.abs(p.x-x)+Math.abs(p.y-y)<=1&&tileAt(map,p.x,p.y)?.volcanicRidge===true);
      if(dryBossTrial)for(const cell of area)rock(cell.x,cell.y,0);
      return {id:i===0?"north_outpost":"south_outpost",name:i===0?"北側據點":"南側據點",owner:"NEUTRAL",capturable:true,
        captureTiles:tiles.map(({x,y})=>({x,y})),area};
    });
    const deadwood=seedCharredWood([...routeSites,...capturePoints.flatMap(point=>point.area)]);
    // Pioneer scrub grows in pockets of old rock, not along the molten
    // channel or as a row on the approach. Match harvest access between
    // bases, not the coordinates or silhouette of their vegetation.
    const scrubOccupied=new Set([...routeSites,...deadwood,...capturePoints.flatMap(point=>point.area)]
      .map(p=>key(p.x,p.y)));
    const scrubReach=CharacterDatabase.get("ophi").resourceRules.forestSoul.collectionRadius;
    const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
    function scrubPockets(owner,after=[]){
      const home=owner==="PLAYER",side=x=>home?x:cfg.width-1-x;
      const core=home?baseInfo.playerCore:baseInfo.enemyCore;
      const anchor=home?{x:baseInfo.depth,y:baseInfo.mid-1}:opposite(baseInfo.depth,baseInfo.mid-1);
      const staging={x:side(baseInfo.depth-1),y:anchor.y};
      const deploy=baseArea(map,owner,baseInfo),reflect=new Set(after.map(p=>{
        const q=opposite(p.x,p.y);return key(q.x,q.y);
      }));
      const scrubRandom=createRandom(`${resolvedSeed}:VOLCANIC_SCRUB:${owner}`);
      const candidates=map.tiles.filter(t=>dist(anchor,t)<=scrubReach&&
        (home?t.x>=baseInfo.depth:t.x<cfg.width-baseInfo.depth)&&
        t.basalt&&!t.volcanic&&!t.lavaDepth&&!scrubOccupied.has(key(t.x,t.y))&&
        (t.volcanicFacies==="ASH"||t.volcanicFacies==="BASALT")&&hasPath(map,deadwood,core,t))
        .map(t=>{
          const lee=DIRS.map(([dx,dy])=>tileAt(map,t.x+dx,t.y+dy))
            .filter(n=>n?.basalt&&!n.volcanic&&n.elevation>t.elevation).length;
          return {t,rank:lee*2+Number(t.y!==anchor.y)+scrubRandom()};
        });
      let best=null;
      for(let a=0;a<candidates.length;a++)for(let b=a+1;b<candidates.length;b++)for(let c=b+1;c<candidates.length;c++){
        const group=[candidates[a],candidates[b],candidates[c]],points=group.map(p=>p.t);
        // The same two plants are in reach of each base's front staging tile;
        // the whole cluster needs one step onto the outer approach. Reject
        // three-in-a-row and reject placing the opposing cluster by reflection.
        if(points.filter(t=>dist(staging,t)<=scrubReach).length!==2||
          deploy.some(p=>points.every(t=>dist(p,t)<=scrubReach))||
          points.every(t=>t.x===points[0].x)||points.every(t=>t.y===points[0].y)||
          points.every(t=>reflect.has(key(t.x,t.y))))continue;
        const rank=group.reduce((sum,p)=>sum+p.rank,0);
        if(!best||rank>best.rank)best={points,rank};
      }
      if(best)return best.points;
      // The protected base shoulder and existing stairway are guaranteed dry
      // even if this seed's apron is too steep for a wild pocket. These two
      // bent groups preserve the same staging distances without cutting land.
      const fallback=[1,-1].map(dy=>[
        {x:staging.x,y:staging.y+dy*(scrubReach-1)},
        {x:side(baseInfo.depth+scrubReach-1),y:anchor.y},
        {x:side(baseInfo.depth+scrubReach),y:anchor.y}
      ]);
      return fallback.find(group=>!group.every(t=>reflect.has(key(t.x,t.y))))??fallback[0];
    }
    const westScrub=scrubPockets("PLAYER"),eastScrub=scrubPockets("ENEMY",westScrub);
    const shrubs=[...westScrub,...eastScrub].map(({x,y})=>({id:`ash_shrub_${x}_${y}`,type:"BUSH",
      name:"火山岩縫灌木",visualStyle:"VOLCANIC_SCRUB",x,y,blocksMovement:false}));
    const {cores,deploymentPoints}=finalizeObjectives(map,baseInfo,capturePoints,coreRules,[...deadwood,...shrubs]);
    const summit=dryBossTrial?zoneTiles(map,left,top,span,span):shores;
    if(perimeter.some(route=>route.some(p=>tileAt(map,p.x,p.y).volcanic))||
      cores.some(start=>!deploymentPoints.filter(p=>p.capturable).every(p=>p.captureTiles.some(end=>hasPath(map,map.objects,start,end))))||
      cores.some(start=>!summit.every(end=>hasPath(map,map.objects,start,end))))
      throw new Error("Volcano battlefield validation failed");
    return {map,cores,deploymentPoints,meta:{generated:true,seed:resolvedSeed,size:cfg.id,label:VOLCANO.label,
      width:map.width,height:map.height,theme:VOLCANO.id,routes:lanes.length,validation:"PASS",...stats(map)}};
  }

  // One independent live grid at a time. The room's future portal command
  // supplies the leg and section, not the player/client. Shared environment,
  // map terrain, motion, navigation and Babylon still consume standard tiles.
  function generateExpeditionSegment({size=VOLCANO.size,seed=0,leg=0,section="MAZE",bossFootprint=2}={}){
    const spec=VOLCANO.dungeon.segments[size];
    if(!spec||!Number.isSafeInteger(leg)||leg<0||leg>3||
       !["MAZE","ARENA"].includes(section)||![2,4].includes(bossFootprint))
      throw new Error("INVALID_EXPEDITION_SEGMENT");
    const [width,height]=spec[section==="MAZE"?"maze":"arena"];
    const serial=Number(seed)>>>0,random=createRandom(`${serial}:EXPEDITION:${leg}:${section}`);
    const middleY=height/2,centerX=width/2,backX=width-3;
    const map={id:`volcanic_segment_${serial}_${leg}_${section.toLowerCase()}`,
      name:VOLCANO.dungeon.name,width,height,size,seed:serial,generated:true,objects:[],tiles:[]};
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const t={x,y,basalt:true,volcanicFacies:"BASALT"};
      setDry(t,VOLCANO.dungeon.wallHeight+Number(random()<.18),"WALL");map.tiles.push(t);
    }
    function passage(x,y,w=1,h=1){
      for(const tile of zoneTiles(map,x,y,w,h)){
        if(tile.x<1||tile.y<1||tile.x>=width-1||tile.y>=height-1)continue;
        setDry(tile,0,"HIGH_GROUND");tile.volcanicFacies="ASH";
      }
    }
    const start={x:2,y:middleY},exit={x:backX,y:middleY};
    const safeRoster=[{x:1,y:middleY-1},{x:1,y:middleY+1},{x:2,y:middleY-2},{x:2,y:middleY+2}];
    passage(start.x-1,start.y-2,4,5);passage(exit.x-1,exit.y-1,3,3);
    // The portal entrance uses the existing dry forecourt, not the old
    // first-empty-tile order. Players lead, ground summons land in the rear,
    // and the middle cross-aisle plus front column are never spawn pads.
    const arrivalRows=[-1,1,-2,2].map(offset=>start.y+offset);
    const arrival=section==="ARENA"||leg>0?{
      heroes:arrivalRows.map(y=>({x:start.x+1,y})),
      support:arrivalRows.flatMap(y=>[{x:start.x-1,y},{x:start.x,y}]),
      lane:[...[-2,-1,0,1,2].map(offset=>({x:start.x+2,y:start.y+offset})),
        ...[-1,0,1].map(offset=>({x:start.x+offset,y:start.y}))]
    }:null;
    const chambers=[],patrolPads={},routeEncounters={},chests=[];
    let bossAnchor=null;
    if(section==="MAZE"){
      const n=2+(leg%2),s=height-3,west=3,east=width-4;
      const earlyBend=centerX-2+Math.floor(random()*2),lateBend=centerX+1+Math.floor(random()*2);
      passage(west,n,2,s-n+1);passage(east,n,2,s-n+1);
      // Each branch has a different wall turn and a side alcove. The exit
      // portal is connected by either route, not a hidden diagonal shortcut.
      passage(west,n,earlyBend-west+1,2);
      passage(earlyBend,n,2,3);
      passage(earlyBend,n+1,east-earlyBend+1,2);
      passage(west,s-1,lateBend-west+1,2);
      passage(lateBend,s-2,2,3);
      passage(lateBend,s-2,east-lateBend+1,2);
      for(const [branch,x,y,innerY] of [["north",earlyBend,n,1],["south",lateBend,s,-1]]){
        const roomY=innerY>0?y+1:y-3;
        passage(x-1,roomY,3,3);
        patrolPads[branch]=[{x:x-1,y:roomY+1},{x,y:roomY+1},{x:x+1,y:roomY+1}];
        // Distinct dry pads: a patrol loops the two-lane approach; a guard
        // waits in the back of the side alcove. Neither occupies the choke.
        const outerY=innerY>0?n:s-1;
        const approachX=Math.max(west,x-3);
        const patrol=[{x:approachX,y:outerY},{x:x-1,y:outerY},{x:x-1,y:roomY+1}];
        routeEncounters[branch]={patrol,guard:{x:x+1,y:roomY+2}};
        chests.push({id:`leg_${leg}_${branch}`,lootKey:branch,x:x+1,y:roomY,name:branch==="north"?"北側壁龕寶箱":"南側壁龕寶箱"});
        chambers.push({id:branch,x:x-1,y:roomY,width:3,height:3});
      }
    }else{
      passage(2,2,width-4,height-4);
      bossAnchor={x:centerX-Math.floor(bossFootprint/2),y:middleY-Math.floor(bossFootprint/2)};
      chambers.push({id:"arena",x:2,y:2,width:width-4,height:height-4});
      chests.push({id:`leg_${leg}_arena`,lootKey:"arena",x:backX-1,y:height-3,name:"王房寶箱"});
    }
    // Exposed seams give the common molten simulation its own cells without
    // making the portal, deployment or any listed fighting tile impassable.
    const pool=map.tiles.filter(t=>t.terrain==="WALL"&&t.x>3&&t.x<width-3&&t.y>0&&t.y<height-1)
      .sort((a,b)=>Math.abs(a.x-centerX)+Math.abs(a.y-middleY)-
        Math.abs(b.x-centerX)-Math.abs(b.y-middleY)||a.y-b.y||a.x-b.x).slice(0,4);
    for(const t of pool){setDry(t,-1,"HIGH_GROUND");t.volcanic=true;t.volcanicFacies="GLASS";t.lavaDepth=VOLCANO.geology.openingChannelDepth;}
    if(section==="ARENA"&&leg===0){
      const profile=VOLCANO.dungeon.stoneGiantArena;
      for(const y of [1,height-2])for(let x=4;x<=width-5;x++){
        const t=tileAt(map,x,y);
        if(t?.terrain!=="WALL")continue;
        setDry(t,-1,"HIGH_GROUND");t.volcanic=true;t.volcanicFacies="GLASS";t.lavaDepth=profile.poolDepth;
      }
      const sites=[{x:3,y:2},{x:width-4,y:2},{x:width-5,y:height-3}];
      for(const [i,site] of sites.slice(0,profile.boulders).entries()){
        map.objects.push({id:`magma_boulder_${i}`,type:"BOULDER",...site,blocksMovement:true,name:"熔爐巨岩"});
      }
    }
    map.volcano={vents:pool.slice(0,1).map(({x,y})=>({x,y})),nextEruption:VOLCANO.firstEruption,
      ...(bossAnchor?{summit:{...bossAnchor,width:bossFootprint,height:bossFootprint}}:{})};
    map.dungeon={interior:true,leg,section,...(section==="MAZE"?{intelMode:"DYNAMIC_INTEL"}:{}),start,exit,roster:safeRoster,...(arrival?{arrival}:{}),bossAnchor,chambers,patrolPads,routeEncounters,chests};
    const waypoints=[exit,...safeRoster,...(arrival?[...arrival.heroes,...arrival.support,...arrival.lane]:[]),...chests,...Object.values(patrolPads).flat(),
      ...Object.values(routeEncounters).flatMap(({patrol,guard})=>[...patrol,guard])];
    if(bossAnchor)waypoints.push(...zoneTiles(map,bossAnchor.x,bossAnchor.y,bossFootprint,bossFootprint));
    if(waypoints.some(t=>!hasPath(map,map.objects,start,t)))throw new Error("EXPEDITION_SEGMENT_NOT_CONNECTED");
    MassFlowEngine.initializeMoltenOutflows(map,VOLCANO);
    return map;
  }

  function expeditionBattlefield({size,seed=0,leg=0,section="MAZE",bossFootprint=2}={}){
    const map=generateExpeditionSegment({size,seed,leg,section,bossFootprint});
    return {map,cores:[],deploymentPoints:[{id:"player_base",name:"遠征入口",owner:"PLAYER",
      capturable:false,captureTiles:[],area:(map.dungeon.arrival?.support??map.dungeon.roster).map(p=>({...p}))}],
      meta:{generated:true,seed:map.seed,size:map.size,label:map.name,width:map.width,height:map.height,
        theme:VOLCANO.id,leg,section,validation:"PASS",...stats(map)}};
  }

  function generateVersus({size="MEDIUM",seed=randomSeed(),coreRules={},springMode="RANDOM",theme=null,scenario=null,dryBossTrial=false}={}){
    const volcanicMatch=normalizeRoomScenario(scenario);
    if(volcanicMatch?.mode==="PVE_COOP")return expeditionBattlefield({size:volcanicMatch.mapSize,seed});
    if(volcanicMatch)return generateVolcano({seed,coreRules,size:volcanicMatch.mapSize});
    if(theme===VOLCANO.id)return generateVolcano({seed,coreRules,dryBossTrial});
    if(theme!=null)throw new Error(`Unknown battlefield theme: ${theme}`);
    const cfg=preset(size),resolvedSeed=Number(seed)>>>0,rand=createRandom(resolvedSeed),map={id:`generated_versus_${cfg.id.toLowerCase()}_${resolvedSeed}`,name:`Generated ${cfg.label}`,width:cfg.width,height:cfg.height,tiles:[],objects:[],generated:true,seed:resolvedSeed,size:cfg.id};
    for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++)map.tiles.push({x,y,terrain:"PLAIN",elevation:0,waterDepth:0,waterSurfaceZ:null});
    applyTerrain(map,elevationField(map.width,map.height,cfg,rand));

    const protectedKeys=new Set(),baseInfo=carveBaseZones(map,protectedKeys),ys=routeYs(map),routes=ys.map((y,i)=>carveStrategicRoute(map,y,i,protectedKeys,rand));
    connectRoutesToBases(map,routes,baseInfo,protectedKeys);
    const capturePoints=createCapturePoints(map,routes,protectedKeys),river=createRiver(map,routes,protectedKeys,rand,{springMode});
    addForests(map,cfg,rand,protectedKeys);
    const mountainAccess=ensureMountainAccessibility(map,protectedKeys,baseInfo);
    const drainage=authorGeneratedWatershed(map);
    const rocks=addRocks(map,cfg,rand,protectedKeys,baseInfo,river.sourceObjects||[]);
    const naturalOutcropTiles=exposeNaturalOutcrops(map,protectedKeys);
    authorBedComposition(map);

    const {cores,deploymentPoints}=finalizeObjectives(map,baseInfo,capturePoints,coreRules,[...(river.sourceObjects||[]),...rocks]);

    const validation=validateBattlefield(map,[...(river.sourceObjects||[]),...rocks],cores,capturePoints,routes,river);
    if(!validation.ok)throw new Error(`Generated battlefield validation failed: ${validation.errors.join(",")}`);
    const summary=stats(map);
    const finalReachable=reachableTiles(map,map.objects,baseInfo.playerCore);
    const remainingInaccessible=highGroundComponents(map).filter(component=>!component.some(t=>finalReachable.has(key(t.x,t.y)))).length;
    return{map,cores,deploymentPoints,meta:{generated:true,seed:resolvedSeed,size:cfg.id,label:cfg.label,width:map.width,height:map.height,routes:routes.length,riverCrossings:river.crossings.length,naturalOutcropTiles,mountainRamps:mountainAccess.ramps,mountainRampTiles:mountainAccess.changedTiles,inaccessibleHighGround:remainingInaccessible,conditionedDrainageTiles:drainage.conditionedTiles,connectedDeepPools:drainage.connectedDeepPools,watershedExcavated:drainage.channelExcavation,watershedBreaches:drainage.breachedChannels,watershedMaxFill:drainage.maximumRaise,watershedFillVolume:drainage.conditionedVolume,validation:"PASS",...summary}};
  }

  function supportsLargeScenario(map){
    return Number.isSafeInteger(map?.width)&&Number.isSafeInteger(map.height)&&
      map.width>=SIZE_PRESETS.LARGE.width&&map.height>=SIZE_PRESETS.LARGE.height;
  }
  return Object.freeze({SIZE_PRESETS,preset,roomMapPreset,randomSeed,generateVersus,generateExpeditionSegment,expeditionBattlefield,validateBattlefield,supportsLargeScenario,normalizeVolcanoMatch,normalizeRoomScenario,coopHumanSeats,isCoopAiSeat});
})();
globalThis.MapGenerator=MapGenerator;
