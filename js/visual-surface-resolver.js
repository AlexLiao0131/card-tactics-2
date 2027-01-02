import {VOLCANIC_FACIES} from "./map-database.js";
import {TerrainMaterial} from "./terrain-database.js";
const BED_MATERIALS=TerrainMaterial.bedMaterials;
import { TILE_SIZE,ELEVATION_HEIGHT } from "./coordinate-system.js";

const EPSILON=1e-8;
// The existing HydrologyEngine considers stored water present at D > 0.0001.
// WaterRenderer and the Q-only sheet must agree on that same ownership boundary.
// Geometric EPSILON remains separate; it is for triangle clipping precision.
export const STORED_WATER_DEPTH_EPSILON=0.0001;
// D and measured Q use one published-rock test for a submerged cliff seam.
export const CONNECTED_STORED_WATER_MAX_DROP=.18;
export const hasStoredWaterDepth=tile=>waterDepthOf(tile)>STORED_WATER_DEPTH_EPSILON;
const MAX_VISUAL_SLOPE_DELTA=1.0001;
const WATERBED_DEPTH_RANGE=1.5;
const WATERBED_DEEP=Object.freeze([.13,.24,.25]);
const WET_GRASS=Object.freeze([.29,.43,.24]);
const WET_FOREST=Object.freeze([.14,.28,.18]);
const WET_SAND=Object.freeze([.48,.42,.29]);
const WET_MUD=Object.freeze([.24,.20,.15]);
const SILT_BANK=Object.freeze([.46,.39,.26]);
const SHORE_BANK=Object.freeze([.55,.45,.27]);
const FOREST_SOIL=Object.freeze([.24,.24,.12]);
const GRAVEL=Object.freeze([.52,.47,.37]);
const WET_ROCK=Object.freeze([.24,.30,.29]);
const PATCH_OFFSETS=Object.freeze([-.5,-1/6,1/6,.5]);
const CLIFF_EDGE_SEGMENTS=3;
const CLIFF_RUGGEDNESS=.13;

export const VISUAL_TERRAIN_COLORS=Object.freeze({
  PLAIN:[.45,.56,.25],
  FOREST:[.16,.30,.12],
  HIGH_GROUND:[.48,.44,.38],
  WATER:[.29,.37,.31],
  MUD:[.36,.28,.18],
  SAND:[.68,.60,.40],
  WALL:[.27,.28,.31],
  DEFAULT:[.35,.49,.27]
});

export const MICRO_REGION_LAYOUT=Object.freeze([
  Object.freeze({id:"NW",row:0,col:0,ox:-1/3,oz:-1/3,dirs:[[-1,0],[0,-1],[-1,-1]]}),
  Object.freeze({id:"N", row:0,col:1,ox:0,   oz:-1/3,dirs:[[0,-1]]}),
  Object.freeze({id:"NE",row:0,col:2,ox:1/3, oz:-1/3,dirs:[[1,0],[0,-1],[1,-1]]}),
  Object.freeze({id:"W", row:1,col:0,ox:-1/3,oz:0,   dirs:[[-1,0]]}),
  Object.freeze({id:"C", row:1,col:1,ox:0,   oz:0,   dirs:[]}),
  Object.freeze({id:"E", row:1,col:2,ox:1/3, oz:0,   dirs:[[1,0]]}),
  Object.freeze({id:"SW",row:2,col:0,ox:-1/3,oz:1/3, dirs:[[-1,0],[0,1],[-1,1]]}),
  Object.freeze({id:"S", row:2,col:1,ox:0,   oz:1/3, dirs:[[0,1]]}),
  Object.freeze({id:"SE",row:2,col:2,ox:1/3, oz:1/3, dirs:[[1,0],[0,1],[1,1]]})
]);

const BED_COLORS=Object.freeze({ROCK:VISUAL_TERRAIN_COLORS.HIGH_GROUND,GRAVEL,SILT:SILT_BANK,SOIL:VISUAL_TERRAIN_COLORS.MUD,SAND:VISUAL_TERRAIN_COLORS.SAND});
const BED_WET_COLORS=Object.freeze({...BED_COLORS,ROCK:WET_ROCK,SOIL:WET_MUD,SAND:WET_SAND});
const bedColor=(mix,palette)=>[0,1,2].map(i=>BED_MATERIALS.reduce((sum,k)=>sum+Number(mix[k]||0)*palette[k][i],0));
const keyOf=(x,y)=>`${x},${y}`;
const elevationOf=tile=>Number(tile?.elevation||0);
const waterDepthOf=tile=>Math.max(0,Number(tile?.waterDepth||0));
const clamp01=value=>Math.max(0,Math.min(1,Number(value||0)));
const smooth01=value=>{const t=clamp01(value);return t*t*(3-2*t);};
const average=values=>values.reduce((sum,value)=>sum+Number(value||0),0)/Math.max(1,values.length);
const hash01=value=>{const text=String(value||"");let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0)/4294967295;};
const mixColor=(a,b,t)=>{
  const q=clamp01(t);
  return[
    a[0]+(b[0]-a[0])*q,
    a[1]+(b[1]-a[1])*q,
    a[2]+(b[2]-a[2])*q
  ];
};
const averageColors=colors=>{
  const valid=(colors||[]).filter(Boolean);
  if(!valid.length)return VISUAL_TERRAIN_COLORS.DEFAULT;
  return[
    average(valid.map(color=>color[0])),
    average(valid.map(color=>color[1])),
    average(valid.map(color=>color[2]))
  ];
};

function baseTerrainOf(tile){
  const base=TerrainMaterial.baseTerrain(tile);
  if(base==="WALL")return "WALL";
  const bed=TerrainMaterial.bedLabel(tile);
  if(bed)return bed==="ROCK"||bed==="GRAVEL"?"HIGH_GROUND":bed==="SAND"?"SAND":"MUD";
  const material=TerrainMaterial.of(tile);
  if(material==="ROCK")return "HIGH_GROUND";
  if(material==="SAND")return "SAND";
  if(base==="HIGH_GROUND"&&material==="SOIL")return "PLAIN";
  return String(base||"DEFAULT");
}

function influenceSnapshot(tile,weight,direction){
  if(!tile)return null;
  return{
    tile,
    direction,
    weight,
    terrain:baseTerrainOf(tile),
    material:String(tile?.material||""),
    elevation:elevationOf(tile),
    waterDepth:waterDepthOf(tile),
    soilMoisture:Math.max(0,Number(tile?.soilMoisture||0)),
    snowDepth:Math.max(0,Number(tile?.snowDepth||0)),
    iceThickness:Math.max(0,Number(tile?.iceThickness||0)),
    river:tile?.river===true,
    flowX:Number(tile?.flowX||0),
    flowY:Number(tile?.flowY||0),
    flowSpeed:Math.max(0,Number(tile?.flowSpeed||0))
  };
}

function freshHeightPatch(resolver,tile,byKey,center){
  return {center,ring:resolver.ringSamples(tile,byKey,true),heights:new Array(16)};
}

export class VisualSurfaceResolver{
  constructor({maxVisualSlopeDelta=MAX_VISUAL_SLOPE_DELTA}={}){
    this.maxVisualSlopeDelta=Math.max(0,Number(maxVisualSlopeDelta||0));
    // Runtime geometry contract: TerrainRenderer is the sole owner of visible
    // terrain geometry. Water and other presentation systems consume the exact
    // world-space vertices that were submitted to Babylon instead of rebuilding
    // a second approximation from GridState.
    this.renderedSurfaceGeometry=new Map();
    this.renderedSurfaceGeometryRevision=0;
    this.renderedCliffGeometry=new Map();
    this.renderedCliffGeometryRevision=0;
    // Exact world-XZ samples are reused ONLY within the current presentation.
    // The registered terrain triangles remain the single height authority.
    this.publishedSurfaceSamples=new WeakMap();
    this.publishedSurfaceSampleStats={hits:0,misses:0};
    this.renderedHeightPatchCache=new WeakMap();
    // Directed routes over unchanged immutable terrain triangles remain valid
    // across D/Q solves. Cliff seams can depend on stored water, so bypass.
    this.transportRouteCache=new WeakMap();this.transportRouteStats={hits:0,misses:0,cliffBypasses:0};
  }

  beginPublishedSurfaceSampling(){
    this.publishedSurfaceSamples=new WeakMap();
    this.publishedSurfaceSampleStats={hits:0,misses:0};
    this.renderedHeightPatchCache=new WeakMap();
  }


  clearRenderedSurfaceGeometry(){
    this.renderedSurfaceGeometry.clear();
    this.renderedSurfaceGeometryRevision++;
    this.beginPublishedSurfaceSampling();
  }

  registerRenderedSurfaceGeometry(tile,geometry){
    if(!tile||!geometry)return null;
    const key=this.keyOf(tile.x,tile.y);
    const clonePoint=point=>({x:Number(point.x),y:Number(point.y),z:Number(point.z)});
    const triangles=(geometry.triangles||[])
      .filter(triangle=>Array.isArray(triangle)&&triangle.length===3)
      .map(triangle=>triangle.map(clonePoint));
    const stored={key,revision:this.renderedSurfaceGeometryRevision,triangles};
    this.renderedSurfaceGeometry.set(key,stored);
    // A replaced immutable geometry object receives a fresh weak cache key.
    return stored;
  }

  getRenderedSurfaceGeometry(tile){
    if(!tile)return null;
    return this.renderedSurfaceGeometry.get(this.keyOf(tile.x,tile.y))||null;
  }

  // The published Babylon terrain triangles are the sole world-space height
  // authority. Do not reconstruct a slope from tile elevation or patchGrid here.
  publishedSurfacePoint(tile,x,z){
    const geometry=this.getRenderedSurfaceGeometry(tile);
    if(!geometry?.triangles?.length)return null;
    const lookup=this.publishedSurfaceSamples;
    let values=lookup.get(geometry);
    if(!values){values=new Map();lookup.set(geometry,values);}
    // No coordinate rounding: a near-shore sample is not interchangeable
    // with an adjacent point on a different rendered terrain triangle.
    const sampleKey=`${Number(x)}:${Number(z)}`;
    if(values.has(sampleKey)){
      this.publishedSurfaceSampleStats.hits++;
      return values.get(sampleKey);
    }
    this.publishedSurfaceSampleStats.misses++;
    for(let triangleIndex=0;triangleIndex<geometry.triangles.length;triangleIndex++){
      const [a,b,c]=geometry.triangles[triangleIndex];
      const ax=b.x-a.x,az=b.z-a.z,bx=c.x-a.x,bz=c.z-a.z;
      const determinant=ax*bz-az*bx;
      if(Math.abs(determinant)<=EPSILON)continue;
      const px=Number(x)-a.x,pz=Number(z)-a.z;
      const u=(px*bz-pz*bx)/determinant,v=(ax*pz-az*px)/determinant,w=1-u-v;
      if(u < -EPSILON||v < -EPSILON||w < -EPSILON)continue;
      const result={x:Number(x),y:a.y+u*(b.y-a.y)+v*(c.y-a.y),z:Number(z),
        triangleIndex,barycentric:{a:w,b:u,c:v},tileKey:geometry.key,terrainRevision:geometry.revision};
      values.set(sampleKey,result);
      return result;
    }
    values.set(sampleKey,null);
    return null;
  }

  // The same published rock lip decides whether two REAL D surfaces meet above
  // a submerged cliff. Q-only flow may never use this exemption: exposed cliffs
  // and actual surface drops still need the waterfall/transport geometry.
  submergedStoredWaterCliff(from,to){
    if(!from||!to||!hasStoredWaterDepth(from)||!hasStoredWaterDepth(to))return null;
    const dx=Number(to.x)-Number(from.x),dy=Number(to.y)-Number(from.y);
    if(Math.abs(dx)+Math.abs(dy)!==1)return null;
    const cliff=this.getRenderedCliffGeometry(from,{dx,dy})||
      this.getRenderedCliffGeometry(to,{dx:-dx,dy:-dy});
    if(!cliff)return null;
    const surfaceA=this.waterSurfaceOf(from),surfaceB=this.waterSurfaceOf(to);
    if(!Number.isFinite(surfaceA)||!Number.isFinite(surfaceB)||
       Math.abs(surfaceA-surfaceB)>=CONNECTED_STORED_WATER_MAX_DROP)return null;
    const waterY=Math.min(surfaceA,surfaceB)*ELEVATION_HEIGHT;
    if(!Array.isArray(cliff.lip)||cliff.lip.length<2||
       cliff.lip.some(point=>!Number.isFinite(Number(point.y))||
         waterY<=Number(point.y)+EPSILON))return null;
    return{cliff,waterY,surfaceA,surfaceB};
  }

  // One edge has ONE set of XZ sample coordinates on both sides. A cliff is
  // not a sloping seam: its two independently published lip/foot heights must
  // not be averaged into a fictitious surface crossing.
  publishedSheetBoundary(from,to){
    if(!from||!to)return{ok:false,reason:"MISSING_TILE",samples:[]};
    const dx=Number(to.x)-Number(from.x),dz=Number(to.y)-Number(from.y);
    if(Math.abs(dx)+Math.abs(dz)!==1)return{ok:false,reason:"NON_ADJACENT",samples:[]};
    if(this.getRenderedCliffGeometry(from,{dx,dy:dz})||
       this.getRenderedCliffGeometry(to,{dx:-dx,dy:-dz})){
      const submerged=this.submergedStoredWaterCliff(from,to);
      if(submerged){
        // Two different terrain heights are NOT a terrain seam. The single
        // submerged-water surface is the join, over the existing published lip.
        return{ok:true,reason:"SUBMERGED_STORED_WATER_SEAM",
          samples:submerged.cliff.lip.map((point,i)=>({x:Number(point.x),
            y:submerged.waterY,z:Number(point.z),t:Number(point.t??i/Math.max(1,submerged.cliff.lip.length-1))})),
          terrainRevision:this.renderedSurfaceGeometryRevision,
          cliffRevision:this.renderedCliffGeometryRevision};
      }
      return{ok:false,reason:"REGISTERED_CLIFF_BOUNDARY",samples:[],
        terrainRevision:this.renderedSurfaceGeometryRevision,cliffRevision:this.renderedCliffGeometryRevision};
    }
    const samples=[];
    // Corners plus the THREE existing micro-region edge centres, sampled on
    // their exact world XZ coordinates, not a second tessellation.
    const edgeFractions=[0,1/6,.5,5/6,1];
    for(let i=0;i<edgeFractions.length;i++){
      const t=edgeFractions[i];
      const x=dx!==0?(Number(from.x)+dx*.5)*TILE_SIZE:(Number(from.x)-.5+t)*TILE_SIZE;
      const z=dz!==0?(Number(from.y)+dz*.5)*TILE_SIZE:(Number(from.y)-.5+t)*TILE_SIZE;
      const a=this.publishedSurfacePoint(from,x,z),b=this.publishedSurfacePoint(to,x,z);
      if(!a||!b)return{ok:false,reason:"MISSING_PUBLISHED_SURFACE",samples:[],
        terrainRevision:this.renderedSurfaceGeometryRevision,cliffRevision:this.renderedCliffGeometryRevision};
      // Distinct heights here mean no watertight smooth-terrain handoff exists.
      // Never draw a synthetic midpoint between the two surfaces.
      if(Math.abs(a.y-b.y)>EPSILON*100)return{ok:false,reason:"SURFACE_SEAM_HEIGHT_MISMATCH",samples:[],
        terrainRevision:this.renderedSurfaceGeometryRevision,cliffRevision:this.renderedCliffGeometryRevision,
        mismatch:{x,z,fromY:a.y,toY:b.y}};
      samples.push({x,y:a.y,z,fromTriangle:a.triangleIndex,toTriangle:b.triangleIndex,t});
    }
    return{ok:true,reason:"PUBLISHED_SURFACE_SEAM",samples,
      terrainRevision:this.renderedSurfaceGeometryRevision,cliffRevision:this.renderedCliffGeometryRevision};
  }

  // Read-only TILE-scale inventory of REAL hydrology edges. This deliberately
  // does not create microcell storage or a second water state. It will feed the
  // shared sheet-flow solve; every incident Q edge is represented once.
  sheetFlowBoundaryNetwork(tiles,edges){
    const nodes=new Map();
    for(const tile of tiles||[]){
      if(!tile)continue;
      const tileKey=this.keyOf(tile.x,tile.y);
      nodes.set(tileKey,{tileKey,waterDepth:waterDepthOf(tile),sourceRate:tile.hydrologySource===true&&tile.hydrologySourceDisabled!==true
        ?Math.max(0,Number(tile.hydrologySourceInflow||0)):0,
        incoming:[],outgoing:[],qIn:0,qOut:0});
    }
    const seen=new Set();
    for(const edge of edges||[]){
      const from=edge?.from,to=edge?.to;
      if(!from||!to)continue;
      const fromKey=this.keyOf(from.x,from.y),toKey=this.keyOf(to.x,to.y);
      const id=`${fromKey}->${toKey}`;
      if(seen.has(id))continue;
      seen.add(id);
      // HydrologyEngine separates sustained source Q from an actual per-turn
      // solver transfer. edgeDischarge is intentionally ZERO for a rain pulse;
      // nullish fallback (edgeDischarge ?? rate) therefore silently discarded
      // real, measured runoff. Never add the two rates: edgeFlowState already
      // gives one authoritative rate, with persistent transport taking priority.
      const persistentRate=Math.max(0,Number(edge.persistentRate||0),Number(edge.edgeDischarge||0));
      const transientRate=Math.max(0,Number(edge.solverRate||0),Number(edge.rate||0));
      const q=persistentRate>EPSILON?persistentRate:transientRate;
      if(q<=EPSILON)continue;
      const a=nodes.get(fromKey),b=nodes.get(toKey);
      if(!a||!b)continue;
      const seam=this.publishedSheetBoundary(from,to);
      const record={id,q,qKind:persistentRate>EPSILON?"PERSISTENT":"MEASURED",
        persistentRate,measuredRate:persistentRate>EPSILON?0:transientRate,
        fromKey,toKey,cascade:edge.cascade===true,
        transportVolume:Math.max(0,Number(edge.transportVolume??edge.volume??0)),
        geometryJoin:seam.reason,geometryJoinValid:seam.ok,terrainRevision:seam.terrainRevision,
        cliffRevision:seam.cliffRevision};
      a.outgoing.push(record);a.qOut+=q;b.incoming.push(record);b.qIn+=q;
    }
    for(const node of nodes.values()){
      node.incoming.sort((a,b)=>a.id.localeCompare(b.id));
      node.outgoing.sort((a,b)=>a.id.localeCompare(b.id));
    }
    return nodes;
  }

  // A single visible-water intersection contract for D, Q and their handoff.
  // D remains the real stored free-surface level; Q supplies only a transient
  // hydraulic FILM field, never gameplay waterDepth or another water mesh.
  // Every wet polygon is clipped against TerrainRenderer's published triangles
  // by the same intersection routine, regardless of its D/Q inputs.
  clipPublishedWaterTriangle(triangle,waterAt){
    if(!Array.isArray(triangle)||triangle.length!==3)return[];
    const vertices=triangle.map(point=>{
      const terrainY=Number(point.y),waterY=Number(waterAt(point));
      return{x:Number(point.x),y:terrainY,z:Number(point.z),terrainY,waterY,
        clearance:waterY-terrainY};
    });
    const polygon=[];
    for(let i=0;i<3;i++){
      const a=vertices[i],b=vertices[(i+1)%3];
      const insideA=a.clearance>0,insideB=b.clearance>0;
      if(insideA)polygon.push(a);
      if(insideA!==insideB){
        const t=a.clearance/(a.clearance-b.clearance);
        const lerp=(v,w)=>v+(w-v)*t;
        const terrainY=lerp(a.terrainY,b.terrainY),waterY=lerp(a.waterY,b.waterY);
        polygon.push({x:lerp(a.x,b.x),y:terrainY,z:lerp(a.z,b.z),
          terrainY,waterY,clearance:0});
      }
    }
    return polygon.map(point=>({x:point.x,y:point.terrainY,z:point.z,
      terrainY:point.terrainY,waterY:point.waterY,
      level:point.waterY/ELEVATION_HEIGHT,
      depth:Math.max(0,point.clearance/ELEVATION_HEIGHT),
      clipped:point.clearance<=EPSILON*ELEVATION_HEIGHT*2,
      mode:"PUBLISHED_DQ_INTERSECTION"}));
  }

  moltenFilmMasks(tile,ports){
    const depth=Number(tile.lavaDepth),phase=((tile.x*31+tile.y*17)%19)/19;
    const centerX=tile.x+.06*Math.sin(phase*2*Math.PI),centerZ=tile.y+.06*Math.cos(phase*2*Math.PI);
    // Only a shallow, canonically passable breath film gets this visual
    // footprint. A deep or naturally wet tile retains its full stored surface.
    const radius=.13+Math.min(.095,Math.sqrt(depth)*.135),pool=[];
    for(let i=0;i<7;i++){
      const a=(phase+i/7)*2*Math.PI,r=radius*(.79+((i*7+tile.x*3+tile.y*5)%11)/44);
      pool.push({x:(centerX+Math.cos(a)*r)*TILE_SIZE,z:(centerZ+Math.sin(a)*r)*TILE_SIZE});
    }
    const masks=[pool];
    for(const {dx,dz,volume} of ports){
      const half=.045+Math.min(.072,Math.sqrt(volume)*.13);
      const lateral=(x,z,sign)=>({
        x:(x-dz*half*sign)*TILE_SIZE,z:(z+dx*half*sign)*TILE_SIZE
      });
      const boundaryX=tile.x+dx*.5,boundaryZ=tile.y+dz*.5;
      masks.push([lateral(centerX,centerZ,-1),lateral(boundaryX,boundaryZ,-1),
        lateral(boundaryX,boundaryZ,1),lateral(centerX,centerZ,1)]);
    }
    // Clip a union of pool and arms, not the convex hull between alternate
    // exits, which would falsely flood across the bank at a bend or junction.
    return masks;
  }

  // Molten rock uses the same terrain intersection as stored water. It
  // supplies its own head and measured transfers, not waterDepth or a second
  // terrain model. This function is read-only and can run without Babylon.
  moltenSurfaceGeometry(tiles){
    const indexed=new Map(tiles.map(t=>[keyOf(t.x,t.y),t]));
    const wet=t=>Number(t?.lavaDepth||0)>0;
    const head=t=>(elevationOf(t)+Number(t.lavaDepth||0))*ELEVATION_HEIGHT;
    const polygons=[],falls=[],runoff=[],wetByTile=new Map();
    const continuous=(a,b)=>{
      if(!wet(a)||!wet(b))return false;
      const dx=b.x-a.x,dy=b.y-a.y;
      return !this.getRenderedCliffGeometry(a,{dx,dy})&&!this.getRenderedCliffGeometry(b,{dx:-dx,dy:-dy});
    };
    const ports=new Map();
    const port=(tile,other,volume)=>{
      if(!tile.lavaBreathFilm)return;
      const k=keyOf(tile.x,tile.y),dx=other.x-tile.x,dz=other.y-tile.y;
      if(!ports.has(k))ports.set(k,new Map());
      const list=ports.get(k),id=keyOf(dx,dz),prior=list.get(id)?.volume||0;
      if(volume>prior)list.set(id,{dx,dz,volume});
    };
    for(const from of tiles){
      if(!wet(from))continue;
      for(const edge of from.lavaOutflows||[]){
        const to=indexed.get(keyOf(edge.x,edge.y)),q=Number(edge.volume);
        if(!wet(to)||!(q>0)||Math.abs(from.x-to.x)+Math.abs(from.y-to.y)!==1||!continuous(from,to))continue;
        port(from,to,q);port(to,from,q);
      }
    }
    for(const tile of tiles){
      if(!wet(tile))continue;
      const terrain=this.getRenderedSurfaceGeometry(tile);if(!terrain)continue;
      const level=head(tile),edges=tile.lavaOutflows||[];
      const flow=edges.reduce((vector,e)=>{
        vector.x+=(e.x-tile.x)*e.volume;vector.z+=(e.y-tile.y)*e.volume;return vector;
      },{x:0,z:0});
      const sharedLevel=point=>{
        const u=point.x/TILE_SIZE-tile.x,v=point.z/TILE_SIZE-tile.y;
        const x=Math.abs(Math.abs(u)-.5)<EPSILON?Math.sign(u):0;
        const y=Math.abs(Math.abs(v)-.5)<EPSILON?Math.sign(v):0;
        if(!x&&!y)return level;
        const members=new Map([[keyOf(tile.x,tile.y),tile]]);
        const offsets=[[0,0],[x,0],[0,y],[x,y]];
        const neighbors=[...new Set(offsets.map(([dx,dy])=>indexed.get(keyOf(tile.x+dx,tile.y+dy))))].filter(wet);
        for(let i=0,queue=[tile];i<queue.length;i++)for(const n of neighbors){
          const a=queue[i],k=keyOf(n.x,n.y);
          if(members.has(k)||Math.abs(a.x-n.x)+Math.abs(a.y-n.y)!==1||!continuous(a,n))continue;
          members.set(k,n);queue.push(n);
        }
        const connected=[...members.values()].sort((a,b)=>a.y-b.y||a.x-b.x);
        return average(connected.map(head));
      };
      const key=keyOf(tile.x,tile.y);
      const masks=tile.lavaBreathFilm?this.moltenFilmMasks(tile,[...(ports.get(key)?.values()||[])]):null;
      for(const triangle of terrain.triangles){
        const fragments=masks?masks.flatMap((mask,k)=>{
          let clipped=triangle;
          for(let i=0;i<mask.length&&clipped.length>=3;i++)
            clipped=this.clipQPolygon(clipped,mask[i],mask[(i+1)%mask.length]);
          let remaining=clipped.length>=3?[clipped]:[];
          for(let i=0;i<k&&remaining.length;i++)
            remaining=remaining.flatMap(poly=>this.subtractQCorridor(poly,masks[i]));
          return remaining;
        }):[triangle];
        for(const fragment of fragments)for(let i=1;i<fragment.length-1;i++){
          const points=this.clipPublishedWaterTriangle([fragment[0],fragment[i],fragment[i+1]],sharedLevel);
          if(points.length<3)continue;
          const piece={tile,points,flow};
          polygons.push(piece);
          if(!wetByTile.has(key))wetByTile.set(key,[]);
          wetByTile.get(key).push(piece);
        }
      }
      for(const edge of edges){
        const next=indexed.get(keyOf(edge.x,edge.y));
        const dx=edge.x-tile.x,dy=edge.y-tile.y;
        if(!next||Math.abs(dx)+Math.abs(dy)!==1||!(edge.volume>0))continue;
        const wall=this.getRenderedCliffGeometry(tile,{dx,dy});
        if(!wall)continue;
        const bottom=head(next);
        if(level<=bottom+EPSILON)continue;
        for(const segment of wall.segments){
          if(level<Math.max(segment.topA.y,segment.topB.y))continue;
          // Follow the same real lip and foot used by waterfall geometry.
          // A descending free surface connects the high pool to its receiver.
          const lift=.014,ortho=Math.max(0,edge.volume);
          const vertex=(p,y)=>({x:p.x+segment.normal.x*lift,y,z:p.z+segment.normal.z*lift,
            waterY:y,depth:ortho});
          const endA=Math.max(bottom,segment.bottomA.y),endB=Math.max(bottom,segment.bottomB.y);
          if(level<=Math.max(endA,endB)+EPSILON)continue;
          falls.push({tile,points:[vertex(segment.topA,level),vertex(segment.topB,level),
            vertex(segment.bottomB,endB),vertex(segment.bottomA,endA)],flow:{x:dx*edge.volume,z:dy*edge.volume}});
        }
      }
    }
    // Rock re-forms between eruptions and can strand two thin visible pools
    // on opposite sides of their shared ramp even while a measured flux
    // connects them. Reuse the water Q corridor on the registered terrain,
    // only for a real, still-wet flowing edge whose stored surface leaves a gap.
    for(const from of tiles){
      if(!wet(from))continue;
      for(const edge of from.lavaOutflows||[]){
        const to=indexed.get(keyOf(edge.x,edge.y)),q=Number(edge.volume);
        if(!wet(to)||!continuous(from,to)||!(q>0))continue;
        const dx=to.x-from.x,dz=to.y-from.y;
        if(Math.abs(dx)+Math.abs(dz)!==1)continue;
        const axis=dx?"x":"z",seam=(dx?from.x+dx*.5:from.y+dz*.5)*TILE_SIZE;
        // A single vertex (or two disjoint wetted intervals) is not a
        // connected liquid surface. Require a continuous seam with actual
        // overlapping width and matching free-surface elevation.
        const lateral=dx?"z":"x",seamTolerance=TILE_SIZE*1e-6;
        const spans=tile=>{
          const result=[];
          for(const {points} of wetByTile.get(keyOf(tile.x,tile.y))||[]){
            for(let i=0;i<points.length;i++){
              let a=points[i],b=points[(i+1)%points.length];
              if(Math.abs(a[axis]-seam)>seamTolerance||Math.abs(b[axis]-seam)>seamTolerance)continue;
              if(a[lateral]>b[lateral])[a,b]=[b,a];
              if(b[lateral]-a[lateral]>seamTolerance)result.push({a,b});
            }
          }
          return result;
        };
        const heightAt=(span,t)=>span.a.waterY+(span.b.waterY-span.a.waterY)*
          (t-span.a[lateral])/(span.b[lateral]-span.a[lateral]);
        const fromSpans=spans(from),toSpans=spans(to);
        const connected=fromSpans.some(a=>toSpans.some(b=>{
          const low=Math.max(a.a[lateral],b.a[lateral]),high=Math.min(a.b[lateral],b.b[lateral]);
          if(high-low<=seamTolerance)return false;
          const middle=(low+high)*.5;
          return Math.abs(heightAt(a,middle)-heightAt(b,middle))<=seamTolerance;
        }));
        if(connected)continue;
        const fraction=Math.min(1,Math.sqrt(q/Math.max(q,Number(from.lavaDepth)+Number(to.lavaDepth))));
        const corridor=this.transportSurfaceFootprint({from,to,edgeDischarge:fraction,totalDischarge:1},{start:0,end:1});
        const depth=Math.min(Number(from.lavaDepth),Number(to.lavaDepth),q);
        for(const piece of corridor.polygons)runoff.push({
          tile:piece.tile,flow:{x:dx*q,z:dz*q},
          points:piece.points.map(p=>({...p,depth,waterY:p.y+Math.sqrt(depth)*.06}))
        });
      }
    }
    return {polygons,falls,runoff};
  }

  // Clip Q's footprint analytically against the REAL terrain triangles. The
  // previous Q solver sampled an implicit wet mask only at terrain vertices;
  // a narrow channel could miss every vertex, or a broad vertex hit could
  // fill the rest of a triangle into a square-shaped patch. Neither doubling
  // the triangle count nor fading its alpha fixes that topology mismatch.
  // These are pure world-XZ polygon operations, never new hydrology storage.
  clipQPolygon(poly,edgeA,edgeB,keepInside=true){
    if(poly.length<3)return[];
    const side=point=>(edgeB.x-edgeA.x)*(point.z-edgeA.z)-
      (edgeB.z-edgeA.z)*(point.x-edgeA.x);
    const output=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const da=side(a)*(keepInside?1:-1),db=side(b)*(keepInside?1:-1);
      const insideA=da>=-EPSILON,insideB=db>=-EPSILON;
      if(insideA)output.push(a);
      if(insideA!==insideB){
        const t=da/(da-db);
        output.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,
          z:a.z+(b.z-a.z)*t});
      }
    }
    return output;
  }

  // The cutter is a convex, counter-clockwise transport corridor. Return
  // disjoint convex remnants OUTSIDE it. This keeps overlapping incoming and
  // outgoing Q edges in one watertight surface without double-drawing water.
  subtractQCorridor(subject,cutter){
    let remaining=subject;
    const outside=[];
    for(let i=0;i<cutter.length&&remaining.length>=3;i++){
      const a=cutter[i],b=cutter[(i+1)%cutter.length];
      const fragment=this.clipQPolygon(remaining,a,b,false);
      if(fragment.length>=3)outside.push(fragment);
      remaining=this.clipQPolygon(remaining,a,b,true);
    }
    return outside;
  }

  // Reuse transportSurfacePath's published-microterrain route for the SAME
  // Q surface already owned by presentationWaterSurfaces. Real cliff edges
  // terminate at their registered lip/foot; terminal river ports terminate
  // at the published map boundary. No imaginary cross-cliff slope is added.
  qTransportSegments(tile,ports,all,pathCache){
    const center={x:Number(tile.x)*TILE_SIZE,z:Number(tile.y)*TILE_SIZE};
    const minX=(Number(tile.x)-.5)*TILE_SIZE,maxX=(Number(tile.x)+.5)*TILE_SIZE;
    const minZ=(Number(tile.y)-.5)*TILE_SIZE,maxZ=(Number(tile.y)+.5)*TILE_SIZE;
    const segments=[];
    for(const port of ports){
      const record=port.record;
      let path;
      if(port.boundaryExtension||record.cascade){
        path=[center,{x:port.x,z:port.z}];
      }else{
        if(!pathCache.has(record.id)){
          const from=all.get(record.fromKey),to=all.get(record.toKey);
          pathCache.set(record.id,from&&to?this.transportSurfacePath({from,to}):[]);
        }
        path=pathCache.get(record.id);
      }
      if(!path||path.length<2)continue;
      // Width is derived from the existing 3x3 hydrology cross-section and
      // recorded edge discharge, bounded by the already-authored riverbank.
      // This replaces the arbitrary tile-centre radius, not the flow rate.
      const from=all.get(record.fromKey);
      const hydraulicWidth=this.transportHalfWidth({from,edgeDischarge:record.q});
      const width=Math.min(hydraulicWidth,port.width);
      if(width<=EPSILON)continue;
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i];
        const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
        if(length<=EPSILON)continue;
        if(Math.max(a.x,b.x)+width<minX||Math.min(a.x,b.x)-width>maxX||
           Math.max(a.z,b.z)+width<minZ||Math.min(a.z,b.z)-width>maxZ)continue;
        const nx=-dz/length*width,nz=dx/length*width;
        const polygon=[{x:a.x-nx,z:a.z-nz},{x:b.x-nx,z:b.z-nz},
          {x:b.x+nx,z:b.z+nz},{x:a.x+nx,z:a.z+nz}];
        segments.push({a,b,port,width,polygon,
          minX:Math.min(a.x,b.x)-width,maxX:Math.max(a.x,b.x)+width,
          minZ:Math.min(a.z,b.z)-width,maxZ:Math.max(a.z,b.z)+width});
      }
    }
    return segments;
  }

  // Intersect each corridor with the exact published triangular terrain and
  // subtract previous corridors to form a non-overlapping union. Fan vertices
  // include a geometric interior point, so a wet path passing between all
  // terrain-mesh vertices is not mistakenly discarded as dry. There is no
  // guessed subdivision level, tile quad, alternative surface or alpha trick.
  clipPublishedQCorridors(triangle,segments,waterAt){
    const assigned=[],polygons=[];
    const tMinX=Math.min(...triangle.map(p=>p.x)),tMaxX=Math.max(...triangle.map(p=>p.x));
    const tMinZ=Math.min(...triangle.map(p=>p.z)),tMaxZ=Math.max(...triangle.map(p=>p.z));
    for(const corridor of segments){
      if(tMaxX<corridor.minX-EPSILON||tMinX>corridor.maxX+EPSILON||
         tMaxZ<corridor.minZ-EPSILON||tMinZ>corridor.maxZ+EPSILON)continue;
      let pieces=[triangle];
      for(let i=0;i<corridor.polygon.length;i++){
        const a=corridor.polygon[i],b=corridor.polygon[(i+1)%corridor.polygon.length];
        pieces=pieces.map(poly=>this.clipQPolygon(poly,a,b,true)).filter(poly=>poly.length>=3);
      }
      for(const prior of assigned)pieces=pieces.flatMap(poly=>this.subtractQCorridor(poly,prior));
      for(const piece of pieces){
        const area=Math.abs(piece.reduce((sum,p,i)=>{
          const n=piece[(i+1)%piece.length];return sum+p.x*n.z-p.z*n.x;
        },0));
        if(area<=EPSILON)continue;
        assigned.push(piece);
        const middle={x:average(piece.map(p=>p.x)),y:average(piece.map(p=>p.y)),
          z:average(piece.map(p=>p.z))};
        for(let i=0;i<piece.length;i++){
          const polygon=this.clipPublishedWaterTriangle([middle,piece[i],piece[(i+1)%piece.length]],waterAt);
          if(polygon.length>=3)polygons.push(polygon);
        }
      }
    }
    return polygons;
  }

  // One component-wide stored-depth projection over the existing terrain and
  // measured Q topology. Correct only the stored D head: preserve all actual
  // Q ports and registered cliff lip/foot coordinates. No gameplay state is
  // changed, and the same terrain triangle clipper publishes D and Q below.
  conservativeStoredComponents(tiles,all,network,storedLevelAtWorld,{previous,dirtyKeys,canJoinStored}={}){
    const directions=[[1,0],[-1,0],[0,1],[0,-1]],key=t=>this.keyOf(t.x,t.y),seams=new Map();
    const boundary=(a,b)=>{const k=`${key(a)}>${key(b)}`;if(!seams.has(k))seams.set(k,this.publishedSheetBoundary(a,b));return seams.get(k);};
    const smoothCache=new Map(),smooth=(a,b)=>{if(!a||!b||a.fogged!==b.fogged||Number(a.lavaDepth||0)>0||Number(b.lavaDepth||0)>0||!this.canSlope(a,b))return false;const ka=key(a),kb=key(b),k=ka<kb?`${ka}|${kb}`:`${kb}|${ka}`;if(!smoothCache.has(k))smoothCache.set(k,boundary(a,b).reason==="PUBLISHED_SURFACE_SEAM");return smoothCache.get(k);};
    const edgeRecords=new Map(),edges=t=>{const k=key(t);if(!edgeRecords.has(k)){const n=network?.get(k);edgeRecords.set(k,[...(n?.incoming||[]),...(n?.outgoing||[])]);}return edgeRecords.get(k);};
    const hasQ=t=>edges(t).some(e=>e.geometryJoinValid||e.cascade);
    const canJoin=(a,b)=>a.fogged===b.fogged&&(canJoinStored?canJoinStored(a,b):boundary(a,b).ok&&!edges(a).some(e=>e.cascade&&(e.fromKey===key(b)||e.toKey===key(b))));
    const neighbours=t=>directions.map(([dx,dz])=>all.get(this.keyOf(t.x+dx,t.y+dz))).filter(Boolean);
    const candidateCache=new Map(),candidates=t=>{const k=key(t);if(candidateCache.has(k))return candidateCache.get(k);const out=[];for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const n=all.get(this.keyOf(t.x+dx,t.y+dz));if(n)out.push(n);}candidateCache.set(k,out);return out;};
    const reach=(a,b)=>{if(a===b)return true;const dx=Math.abs(a.x-b.x),dz=Math.abs(a.y-b.y);if(dx+dz===1)return smooth(a,b);if(dx===1&&dz===1)return [all.get(this.keyOf(a.x,b.y)),all.get(this.keyOf(b.x,a.y))].some(m=>smooth(a,m)&&smooth(m,b));return false;};
    // Only reconstruct stored cells whose real, open dry seam is submerged.
    // A wet interior is already continuous and remains the authoritative
    // Dirichlet boundary of the shore solve. This avoids rebuilding a whole
    // lake or river because a small rainfall puddle touches its shore.
    const allStored=new Map(tiles.filter(t=>hasStoredWaterDepth(t)&&!t.fogged&&Number(t.lavaDepth||0)<=0).map(t=>[key(t),t]));
    const needsShore=t=>neighbours(t).some(n=>!hasStoredWaterDepth(n)&&!hasQ(n)&&smooth(t,n)&&boundary(t,n).samples.some(p=>Number(storedLevelAtWorld(t,p.x,p.z))*ELEVATION_HEIGHT>p.y+EPSILON));
    const stored=new Map([...allStored].filter(([,t])=>needsShore(t))),unseen=new Set(stored.keys()),groups=[],groupOf=new Map();
    while(unseen.size){const first=stored.get(unseen.values().next().value),wet=new Map([[key(first),first]]),queue=[first];unseen.delete(key(first));
      for(let i=0;i<queue.length;i++)for(const n of neighbours(queue[i])){const k=key(n);if(unseen.has(k)&&canJoin(queue[i],n)){unseen.delete(k);wet.set(k,n);queue.push(n);}}
      const id=[...wet.keys()].sort()[0],group={id,wet,region:new Map(wet)};groups.push(group);for(const k of wet.keys())groupOf.set(k,group);
    }
    const sourcesByTile=new Map();
    for(const t of tiles){if(t.fogged||Number(t.lavaDepth||0)>0)continue;const k=key(t),sources=candidates(t).filter(n=>allStored.has(key(n))&&reach(t,n));sourcesByTile.set(k,sources);
      if(stored.has(k)||hasStoredWaterDepth(t)||hasQ(t)||!sources.length)continue;const g=groupOf.get(key(sources[0]));if(g&&sources.every(n=>groupOf.get(key(n))===g))g.region.set(k,t);
    }
    // Invalidate the entire old/new D body when its local terrain, volume, or
    // competing dry support changes. Unchanged components retain publication.
    if(previous&&dirtyKeys){const old=new Map();for(const [k,v] of previous){if(v.conservativeGroup==null)continue;const a=old.get(v.conservativeGroup)||[];a.push(k);old.set(v.conservativeGroup,a);}for(const a of old.values())if(a.some(k=>dirtyKeys.has(k)))for(const k of a)dirtyKeys.add(k);}
    const output=new Map(),mid=(a,b)=>({x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,z:(a.z+b.z)*.5});
    const area=([a,b,c])=>Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))*.5;
    for(const {id,wet,region} of groups){
      if(previous&&dirtyKeys&&![...region.values()].some(t=>candidates(t).some(n=>dirtyKeys.has(key(n)))))continue;
      if(dirtyKeys)for(const k of wet.keys())dirtyKeys.add(k);
      const closed=new Set(),closeKey=(t,dx,dz)=>dx?`X:${t.x+(dx>0?0:-1)}:${t.y}`:`Z:${t.x}:${t.y+(dz>0?0:-1)}`;
      for(const t of region.values())for(const [dx,dz] of directions){const n=all.get(this.keyOf(t.x+dx,t.y+dz));if(n&&!region.has(key(n))&&smooth(t,n)&&!hasQ(n)&&!hasStoredWaterDepth(n))closed.add(closeKey(t,dx,dz));}
      const isClosed=p=>{const x=p.x/TILE_SIZE,z=p.z/TILE_SIZE,ix=Math.floor(x),iz=Math.floor(z),rx=Math.round(x),rz=Math.round(z),onX=Math.abs(x-ix-.5)<1e-6,onZ=Math.abs(z-iz-.5)<1e-6;
        return (onX&&(closed.has(`X:${ix}:${rz}`)||(onZ&&closed.has(`X:${ix}:${iz}`))))||(onZ&&(closed.has(`Z:${rx}:${iz}`)||(onX&&closed.has(`Z:${ix}:${iz}`))));};
      const target=[...wet.values()].reduce((sum,t)=>sum+waterDepthOf(t)*ELEVATION_HEIGHT*TILE_SIZE*TILE_SIZE,0),shapes=[],fields=new Map(),wetShapes=new Map(),dryOwners=new Map();let lower=Infinity,upper=-Infinity,valid=true;
      for(const t of region.values()){
        const k=key(t),isWet=wet.has(k),geometry=this.getRenderedSurfaceGeometry(t),sources=(sourcesByTile.get(k)||[]).filter(n=>isWet||wet.has(key(n)));
        if(!geometry?.triangles?.length||!sources.length){valid=false;break;}
        const pins=[];if(isWet)for(const [dx,dz] of directions){const n=all.get(this.keyOf(t.x+dx,t.y+dz));if(!n)continue;
          const edge=edges(t).find(e=>e.fromKey===key(n)||e.toKey===key(n)),own=this.getRenderedCliffGeometry(t,{dx,dy:dz}),other=this.getRenderedCliffGeometry(n,{dx:-dx,dy:-dz});
          if(edge?.cascade||edge?.geometryJoinValid&&!wet.has(key(n))||hasStoredWaterDepth(n)&&!wet.has(key(n))||own||other){const line=own?.lip||other?.foot||boundary(t,n).samples;if(line?.length>1)pins.push({line,port:!!(edge?.cascade||edge?.geometryJoinValid)});}}
        const samples=new Map(),read=p=>{const sampleKey=`${p.x}:${p.y}:${p.z}`;if(samples.has(sampleKey))return samples.get(sampleKey);let weight=0,weighted=0;for(const n of sources){const w=Math.max(0,1-Math.abs(p.x/TILE_SIZE-n.x))*Math.max(0,1-Math.abs(p.z/TILE_SIZE-n.y));if(w>0){weight+=w;weighted+=w*Number(storedLevelAtWorld(n,p.x,p.z))*ELEVATION_HEIGHT;}}
          let dist=Infinity,portDist=Infinity;for(const pin of pins){for(let j=0;j+1<pin.line.length;j++){const a=pin.line[j],b=pin.line[j+1],dx=b.x-a.x,dz=b.z-a.z,L=dx*dx+dz*dz,q=L>0?clamp01(((p.x-a.x)*dx+(p.z-a.z)*dz)/L):0,d=Math.hypot(p.x-a.x-q*dx,p.z-a.z-q*dz);dist=Math.min(dist,d);if(pin.port)portDist=Math.min(portDist,d);}}
          const free=Math.min(1,dist/(TILE_SIZE*.5)),raw0=weight>0?weighted/weight:Number(p.y),raw=isWet&&free<1?raw0*free+Number(storedLevelAtWorld(t,p.x,p.z))*ELEVATION_HEIGHT*(1-free):raw0;
          const closedHere=isClosed(p)&&portDist>1e-6,w=closedHere?0:weight+(1-weight)*(1-free),sample={a:w*free,b:w*(raw-Number(p.y)),closed:closedHere,pinned:free<1e-7&&w>0,qPinned:portDist<1e-6};samples.set(sampleKey,sample);return sample;};
        fields.set(k,read);
        if(!isWet)dryOwners.set(k,sources.slice().sort((a,b)=>Math.abs(a.x-t.x)+Math.abs(a.y-t.y)-Math.abs(b.x-t.x)-Math.abs(b.y-t.y)||key(a).localeCompare(key(b)))[0]);
        // Match the existing transport-port refinement on D. Dry support is
        // cut only at its centre axes; no positive depth can interpolate over
        // a canonical zero-depth centre or beyond its source support.
        const refine=isWet&&edges(t).some(e=>(e.geometryJoinValid||e.cascade)&&((t.river&&all.get(e.fromKey===k?e.toKey:e.fromKey)?.river)||(e.cascade&&e.fromKey===k)));
        const cx=t.x*TILE_SIZE,cz=t.y*TILE_SIZE,h=TILE_SIZE*.5,boxes=[[-h,0,-h,0],[0,h,-h,0],[-h,0,0,h],[0,h,0,h]].map(([x0,x1,z0,z1])=>[{x:cx+x0,z:cz+z0},{x:cx+x1,z:cz+z0},{x:cx+x1,z:cz+z1},{x:cx+x0,z:cz+z1}]);
        for(let i=0;i<geometry.triangles.length;i++){
          const tri=geometry.triangles[i];let pieces=[];
          if(isWet){if(refine){const [a,b,c]=tri,ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);pieces=[[a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]];}else pieces=[tri];}
          else {const minX=Math.min(...tri.map(p=>p.x)),maxX=Math.max(...tri.map(p=>p.x)),minZ=Math.min(...tri.map(p=>p.z)),maxZ=Math.max(...tri.map(p=>p.z));if((maxX<=cx+EPSILON||minX>=cx-EPSILON)&&(maxZ<=cz+EPSILON||minZ>=cz-EPSILON))pieces=[tri];else for(const box of boxes){if(maxX<box[0].x||minX>box[2].x||maxZ<box[0].z||minZ>box[2].z)continue;let fragment=tri;for(let j=0;j<4&&fragment.length>=3;j++)fragment=this.clipQPolygon(fragment,box[j],box[(j+1)%4]);for(let j=1;j+1<fragment.length;j++)pieces.push([fragment[0],fragment[j],fragment[j+1]]);}}
          for(const triangle of pieces){const surfaceArea=area(triangle);if(surfaceArea<1e-9)continue;const values=triangle.map(read);if(!isWet&&!values.some(v=>v.a>1e-9||Math.abs(v.b)>1e-9))continue;
            for(const v of values)if(v.a>1e-9){const level=-v.b/v.a;lower=Math.min(lower,level);upper=Math.max(upper,level);}
            const shape={k,t,triangle,values,area:surfaceArea,i};shapes.push(shape);if(isWet){const list=wetShapes.get(k)||[];list.push(shape);wetShapes.set(k,list);}
          }
        }
      }
      if(!valid||!shapes.length||!Number.isFinite(lower)||!Number.isFinite(upper))continue;
      // A shared published terrain vertex has one affine D head. Resolve its
      // coefficients BEFORE conserving volume, not by welding two different
      // levels afterward. Only actual smooth local contacts can share them;
      // separate upper/lower rock faces remain independent.
      const seamVertices=new Map();
      for(const shape of shapes)for(let i=0;i<3;i++){
        const p=shape.triangle[i],x=p.x/TILE_SIZE,z=p.z/TILE_SIZE;
        if(Math.abs(x-Math.floor(x)-.5)>1e-6&&Math.abs(z-Math.floor(z)-.5)>1e-6)continue;
        const k=`${p.x.toFixed(7)}:${p.y.toFixed(7)}:${p.z.toFixed(7)}`,a=seamVertices.get(k)||[],sample=shape.values[i];
        if(!a.some(v=>v.sample===sample))a.push({tile:shape.t,sample,wet:wet.has(shape.k)});seamVertices.set(k,a);
      }
      for(const list of seamVertices.values()){
        const remaining=new Set(list);while(remaining.size){const first=remaining.values().next().value,component=[first];remaining.delete(first);
          for(let i=0;i<component.length;i++)for(const v of [...remaining])if(reach(component[i].tile,v.tile)){remaining.delete(v);component.push(v);}
          if(component.length<2)continue;const selected=component.filter(v=>v.sample.qPinned),closedSamples=component.filter(v=>v.sample.closed),pinned=component.filter(v=>v.sample.pinned),storedSamples=component.filter(v=>v.wet);
          const owner=selected.length?selected:closedSamples.length?closedSamples:pinned.length?pinned:storedSamples.length?storedSamples:component;
          const a=owner.reduce((sum,v)=>sum+v.sample.a,0)/owner.length,b=owner.reduce((sum,v)=>sum+v.sample.b,0)/owner.length;for(const v of component){v.sample.a=a;v.sample.b=b;}
        }
      }
      lower=Infinity;upper=-Infinity;for(const shape of shapes)for(const v of shape.values)if(v.a>1e-9){const level=-v.b/v.a;lower=Math.min(lower,level);upper=Math.max(upper,level);}if(!Number.isFinite(lower)||!Number.isFinite(upper))continue;
      const volume=lambda=>{let sum=0;for(const shape of shapes){const v0=shape.values[0],v1=shape.values[1],v2=shape.values[2],a=v0.a*lambda+v0.b,b=v1.a*lambda+v1.b,c=v2.a*lambda+v2.b,A=shape.area,n=(a>0?1:0)+(b>0?1:0)+(c>0?1:0);if(n===3)sum+=A*(a+b+c)/3;else if(n===1){const p=a>0?a:b>0?b:c,x=a>0?b:a,y=c>0?b:c;sum+=A*p*p*p/(3*(p-x)*(p-y));}else if(n===2){const m=a<=0?a:b<=0?b:c,x=a<=0?b:a,y=c<=0?b:c;sum+=A*(a+b+c-m*m*m/((x-m)*(y-m)))/3;}}return sum;};
      const slope=shapes.reduce((sum,s)=>sum+s.area*s.values.reduce((q,v)=>q+v.a,0)/3,0);if(slope<1e-9)continue;
      const vh=volume(upper),vl=volume(lower);if(vl>target+Math.max(EPSILON,target*1e-5))continue;if(vh<target)upper+=(target-vh)/slope+EPSILON;
      for(let i=0;i<27;i++){const m=(lower+upper)*.5;if(volume(m)<target)lower=m;else upper=m;}const lambda=(lower+upper)*.5;
      const publication=new Map(),value=(k,p)=>{const r=fields.get(k)?.(p);return r?p.y+r.a*lambda+r.b:Number(p.y);};let actual=0;
      for(const [k,t] of wet){publication.set(k,{group:id,target,groupVolume:0,ownerVolume:0,shapes:wetShapes.get(k)||[],dryPolygons:[],waterAt:p=>value(k,p)});}
      for(const shape of shapes){const {k,t,triangle,i}=shape,polygon=this.clipPublishedWaterTriangle(triangle,p=>{const v=shape.values[triangle.indexOf(p)];return p.y+v.a*lambda+v.b;});if(polygon.length<3)continue;
        const owner=publication.get(wet.has(k)?k:key(dryOwners.get(k)));let v=0;for(let j=1;j+1<polygon.length;j++){const [a,b,c]=[polygon[0],polygon[j],polygon[j+1]];v+=area([a,b,c])*(a.waterY-a.terrainY+b.waterY-b.terrainY+c.waterY-c.terrainY)/3;}actual+=v;owner.ownerVolume+=v;
        if(!wet.has(k)){polygon.triangleIndex=i;for(const p of polygon){p.shoreTerrainKey=k;p.conservativeGroup=id;p.mode="PUBLISHED_CONSERVATIVE_STORED_POOL";}owner.dryPolygons.push(polygon);}
      }
      if(Math.abs(actual-target)>Math.max(EPSILON,target*1e-5))continue;
      for(const [k,v] of publication){v.groupVolume=actual;output.set(k,v);}
    }
    return output;
  }
  // One presentation solve, one published terrain triangulation, one clipper.
  // Hydraulic rate cannot uniquely determine a free surface. For Q-only we
  // explicitly approximate a shallow moving film. Its spread depends on rate,
  // local flow speed and where actual hydrology edges enter/leave each tile;
  // no fictitious retained water volume is integrated per gameplay square.
  // D/Q boundaries inherit the exact D waterline at the common rock/terrain
  // edge, rather than stitching separately constructed polygons afterwards.
  presentationWaterSurfaces(tiles,network,storedLevelAtWorld,{previous=null,dirtyKeys=null,previousNetwork=null,canJoinStored=null}={}){
    const result=new Map();
    const all=new Map((tiles||[]).map(tile=>[this.keyOf(tile.x,tile.y),tile]));
    const qPathCache=new Map(); // one published-geometry route per actual Q edge per solve
    const projections=this.conservativeStoredComponents(tiles||[],all,network,storedLevelAtWorld,{previous,dirtyKeys,canJoinStored});
    const widthFromRate=q=>TILE_SIZE*(.21+.19*clamp01(Math.log1p(q)/Math.log(32)));
    const filmHeight=(q,speed)=>ELEVATION_HEIGHT*(.033+.067*clamp01(Math.log1p(q)/Math.log(32)))
      /Math.sqrt(Math.max(.5,Math.min(2.5,Number(speed)||1)));
    // MapGenerator has ALREADY carved a persistent riverbed and authored its
    // hydraulic cross-section. That bed, not Q, determines the channel route
    // and maximum shallow-flow width. Greater discharge enters real D through
    // HydrologyEngine; it must not turn into an arbitrarily wide visual sheet.
    const riverHalfWidth=(tile,neighbor,q)=>{
      const nominal=widthFromRate(q);
      if(tile?.river!==true)return nominal;
      const fraction=value=>Math.max(.15,Math.min(.85,Number(value?.hydrologyChannelWidthFraction??.4)));
      const channelFraction=neighbor?.river===true
        ?Math.min(fraction(tile),fraction(neighbor)):fraction(tile);
      return Math.min(nominal,TILE_SIZE*channelFraction*.5);
    };
    const mapLimits=(tiles||[]).reduce((v,t)=>({
      minX:Math.min(v.minX,Number(t.x)),maxX:Math.max(v.maxX,Number(t.x)),
      minY:Math.min(v.minY,Number(t.y)),maxY:Math.max(v.maxY,Number(t.y))
    }),{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity});
    const exposedEdge=(tile,record)=>{
      const other=record.fromKey===this.keyOf(tile.x,tile.y)?record.toKey:record.fromKey;
      const neighbor=all.get(other);
      if(!neighbor)return null;
      const dx=Number(neighbor.x)-Number(tile.x),dz=Number(neighbor.y)-Number(tile.y);
      const q=Number(record.q||0);
      const speed=Math.max(.5,Number(tile.flowSpeed||1),Number(neighbor.flowSpeed||0));
      // A cascade terminates at TerrainRenderer's published, irregular lip/foot,
      // NOT at the nominal square tile boundary. The upstream film meets lip;
      // downstream film begins at foot. Both consume one rock geometry record.
      const upstream=all.get(record.fromKey),downstream=all.get(record.toKey);
      const wall=record.cascade&&upstream&&downstream
        ?this.getRenderedCliffGeometry(upstream,{dx:Number(downstream.x)-Number(upstream.x),
          dy:Number(downstream.y)-Number(upstream.y)}):null;
      const lipSide=record.fromKey===this.keyOf(tile.x,tile.y);
      const wallEdge=wall?.[lipSide?"lip":"foot"];
      let anchor=null;
      if(wallEdge?.length>=2){
        const lengths=[0];
        for(let i=1;i<wallEdge.length;i++)lengths.push(lengths.at(-1)+
          Math.hypot(Number(wallEdge[i].x)-Number(wallEdge[i-1].x),
                     Number(wallEdge[i].z)-Number(wallEdge[i-1].z)));
        const half=lengths.at(-1)*.5;
        for(let i=1;i<wallEdge.length;i++)if(half<=lengths[i]+EPSILON){
          const t=(half-lengths[i-1])/Math.max(EPSILON,lengths[i]-lengths[i-1]);
          anchor={x:Number(wallEdge[i-1].x)+(Number(wallEdge[i].x)-Number(wallEdge[i-1].x))*t,
            z:Number(wallEdge[i-1].z)+(Number(wallEdge[i].z)-Number(wallEdge[i-1].z))*t};
          break;
        }
      }
      return{record,neighbor,dx,dz,q,wall,wallEdge,
        x:anchor?.x??(Number(tile.x)+dx*.5)*TILE_SIZE,
        z:anchor?.z??(Number(tile.y)+dz*.5)*TILE_SIZE,
        width:riverHalfWidth(tile,neighbor,q),height:filmHeight(q,speed),
        stored:hasStoredWaterDepth(neighbor)};
    };
    // The OFF_MAP_SOURCE and formal outlet have no neighbouring map tile and
    // therefore no Q edge outside the grid. Their existing riverbed still runs
    // to the published map boundary. Extend only the same real, directed Q
    // corridor to that boundary; never invent an extra hydrology transfer.
    const riverTerminalPort=(tile,key,ports)=>{
      if(tile?.river!==true)return null;
      const isSource=tile.hydrologySource===true&&tile.hydrologySourceDisabled!==true&&tile.sourceKind==="OFF_MAP_SOURCE";
      const isDrain=tile.hydrologyDrain===true;
      if(!isSource&&!isDrain)return null;
      const edges=[
        {dx:-1,dz:0,on:tile.x===mapLimits.minX},
        {dx:1,dz:0,on:tile.x===mapLimits.maxX},
        {dx:0,dz:-1,on:tile.y===mapLimits.minY},
        {dx:0,dz:1,on:tile.y===mapLimits.maxY}
      ].filter(edge=>edge.on);
      if(!edges.length)return null;
      const directed=ports.filter(port=>port.neighbor?.river===true&&
        (isSource?port.record.fromKey===key:port.record.toKey===key));
      if(!directed.length)return null;
      const ordered=directed.flatMap(port=>edges.map(side=>({port,side,
        alignment:-port.dx*side.dx-port.dz*side.dz})))
        .sort((a,b)=>b.alignment-a.alignment||b.port.q-a.port.q);
      if(!ordered.length)return null;
      const {port,side}=ordered[0];
      return{...port,neighbor:null,dx:side.dx,dz:side.dz,
        x:(Number(tile.x)+side.dx*.5)*TILE_SIZE,
        z:(Number(tile.y)+side.dz*.5)*TILE_SIZE,
        stored:false,boundaryExtension:true,
        width:riverHalfWidth(tile,port.neighbor,port.q)};
    };
    for(const tile of tiles||[]){
      if(Number(tile.lavaDepth)>0)continue;
      if(!tile)continue;
      const key=this.keyOf(tile.x,tile.y),node=network?.get(key);
      // The caller compares exact published inputs, with a conservative
      // two-tile dependency halo for world-space D/Q shoreline sampling.
      // Reuse already clipped polygons ONLY when none of their inputs changed.
      // This remains the sole D/Q surface solver and terrain intersection.
      if(previous&&dirtyKeys&&!dirtyKeys.has(key)){
        // The original solver also writes per-tile Q diagnostics for dry
        // geometry. Preserve these even when a tile publishes no polygon.
        const oldNode=previousNetwork?.get(key);
        if(node&&oldNode){
          if(oldNode.sheetStatus!==undefined)node.sheetStatus=oldNode.sheetStatus;
          if(oldNode.sheetAcceptedEdges!==undefined)node.sheetAcceptedEdges=[...oldNode.sheetAcceptedEdges];
          if(oldNode.sheetRejectedEdges!==undefined)node.sheetRejectedEdges=[...oldNode.sheetRejectedEdges];
        }
        const retained=previous.get(key);
        if(retained)result.set(key,{...retained,tile,
          geometryRevision:this.getRenderedSurfaceGeometry(tile)?.revision,
          boundaryEdges:[...(node?.incoming||[]),...(node?.outgoing||[])]});
        continue;
      }
      const geometry=this.getRenderedSurfaceGeometry(tile);
      if(!geometry?.triangles?.length)continue;
      const stored=hasStoredWaterDepth(tile),projection=projections.get(key);
      const records=[...(node?.incoming||[]),...(node?.outgoing||[])];
      const ports=records.filter(record=>record.geometryJoinValid||record.cascade)
        .map(record=>exposedEdge(tile,record)).filter(Boolean);
      const terminal=riverTerminalPort(tile,key,ports);
      if(terminal)ports.push(terminal);
      // A real cliff is a terminal lip/foot for the Q film, not a horizontal
      // connection. Cascade mesh continues to own the vertical rock face.
      if(!stored&&!ports.length)continue;
      const center={x:Number(tile.x)*TILE_SIZE,z:Number(tile.y)*TILE_SIZE};
      const transportPorts=stored?ports.filter(port=>port.boundaryExtension||
        (tile.river===true&&port.neighbor?.river===true)||
        (port.record.cascade&&port.record.fromKey===key&&
          this.getRenderedCliffGeometry(tile,{dx:port.dx,dy:port.dz}))):[];
      const flowSegments=this.qTransportSegments(tile,stored?transportPorts:ports,all,qPathCache);
      const flowFilmAt=(point,wetPorts)=>{
        let depth=0;
        for(const segment of flowSegments){
          if(!wetPorts.includes(segment.port))continue;
          const {a,b,port,width}=segment;
          const vx=b.x-a.x,vz=b.z-a.z,length2=vx*vx+vz*vz;
          if(length2<=EPSILON)continue;
          const t=clamp01(((point.x-a.x)*vx+(point.z-a.z)*vz)/length2);
          const px=a.x+vx*t,pz=a.z+vz*t;
          const distance=Math.hypot(point.x-px,point.z-pz);
          const coverage=Math.max(0,1-(distance/width)**2);
          if(coverage<=0)continue;
          const channelBed=this.publishedSurfacePoint(tile,px,pz)?.y??Number(point.y);
          const bankRise=Math.max(0,Number(point.y)-channelBed);
          const bankY=Number(tile.channelBankElevation)*ELEVATION_HEIGHT;
          if(tile.river===true&&Number.isFinite(bankY)&&
             bankY>channelBed+EPSILON&&Number(point.y)>bankY+EPSILON)continue;
          depth=Math.max(depth,port.height*coverage-bankRise);
        }
        return Math.max(0,depth);
      };
      const waterAt=stored
        ?point=>{
          const dWaterY=projection?projection.waterAt(point):Number(storedLevelAtWorld(tile,point.x,point.z))*ELEVATION_HEIGHT;
          const terrainY=Number(point.y);
          // D owns ALL of its submerged river/lake geometry. Even a large
          // outgoing Q cascade cannot raise existing D water or recolour its
          // depth gradient with a transient transport film.
          if(dWaterY>=terrainY)return dWaterY;
          const film=flowFilmAt(point,transportPorts);
          if(film<=EPSILON)return dWaterY;
          // Q is only a shallow passage across the DRY shoulder separating
          // the real D waterline from a cliff lip. Taper its film to zero at
          // D's shoreline, without creating a second pooled-water elevation.
          const dryRise=terrainY-dWaterY;
          const taper=smooth01(dryRise/Math.max(film,EPSILON));
          return terrainY+film*taper;
        }
        :point=>{
          const depth=flowFilmAt(point,ports);
          // A nearby D waterline is NOT permission to flood the whole Q tile.
          // Only the actual wet river/transport footprint may meet that D.
          if(depth<=EPSILON)return Number(point.y);
          // D is authoritative at Q/D contact. Blend WORLD WATER HEIGHT,
          // not the stored edge's clearance above its own rock. Moving a
          // fixed clearance onto a sloping Q terrain lifts the water with
          // the hillside, producing a visible colour/depth step at the seam.
          // The same published triangles then determine depth on both sides.
          let storedWeight=0,storedWaterY=0;
          for(const port of ports){
            if(!port.stored||!port.record.geometryJoinValid)continue;
            const inward=port.dx!==0
              ?(port.x-point.x)*port.dx:(port.z-point.z)*port.dz;
            const transition=TILE_SIZE*.5;
            if(inward< -EPSILON||inward>transition)continue;
            const lateral=port.dx!==0?Math.abs(point.z-port.z):Math.abs(point.x-port.x);
            if(lateral>port.width+EPSILON)continue;
            const edgeX=port.dx!==0?port.x:point.x;
            const edgeZ=port.dz!==0?port.z:point.z;
            const edgeBed=this.publishedSurfacePoint(port.neighbor,edgeX,edgeZ);
            if(!edgeBed)continue;
            const level=Number(storedLevelAtWorld(port.neighbor,edgeX,edgeZ))*ELEVATION_HEIGHT;
            // A DRY D shoreline is not a real flood boundary to borrow from.
            if(!Number.isFinite(level)||level<=Number(edgeBed.y)+EPSILON)continue;
            const weight=1-smooth01(inward/transition);
            // The nearest connected D edge determines the handoff. A second
            // D neighbour at a corner cannot override the first one merely
            // because the input edge list happens to be ordered differently.
            if(weight>storedWeight){storedWeight=weight;storedWaterY=level;}
          }
          const qWaterY=Number(point.y)+depth;
          return qWaterY*(1-storedWeight)+storedWaterY*storedWeight;
        };
      // The vertical waterfall inherits the EXACT wet interval on the rock
      // lip from this same D/Q surface field. Sampling the registered curved
      // lip also detects a narrow Q channel that crosses between original
      // terrain vertices. No second flat-grid spill-width approximation.
      const cascadeLipSpans={};
      for(const port of ports){
        if(!port.record.cascade||port.record.fromKey!==key||!port.wall?.lip?.length)continue;
        const lip=port.wall.lip,spans=[];
        let distance=0;
        for(let i=0;i<lip.length-1;i++){
          const a=lip[i],b=lip[i+1];
          const length=Math.hypot(Number(b.x)-Number(a.x),Number(b.z)-Number(a.z));
          if(length<=EPSILON)continue;
          // 1/4 wall-column sampling resolves films thinner than a rock segment.
          const subdivisions=8,at=t=>({
            x:Number(a.x)+(Number(b.x)-Number(a.x))*t,
            y:Number(a.y)+(Number(b.y)-Number(a.y))*t,
            z:Number(a.z)+(Number(b.z)-Number(a.z))*t
          });
          const clearance=t=>{const p=at(t);return Number(waterAt(p))-p.y;};
          let prevT=0,prevClear=clearance(0);
          for(let j=1;j<=subdivisions;j++){
            const nextT=j/subdivisions,nextClear=clearance(nextT);
            const wetA=prevClear>EPSILON,wetB=nextClear>EPSILON;
            if(wetA||wetB){
              let start=prevT,end=nextT;
              if(wetA!==wetB){
                let lo=prevT,hi=nextT;
                for(let k=0;k<14;k++){
                  const mid=(lo+hi)*.5;
                  if((clearance(mid)>EPSILON)===wetA)lo=mid;
                  else hi=mid;
                }
                const cross=(lo+hi)*.5;
                if(wetA)end=cross;else start=cross;
              }
              if(end-start>EPSILON)spans.push({start:distance+length*start,end:distance+length*end});
            }
            prevT=nextT;prevClear=nextClear;
          }
          distance+=length;
        }
        const merged=[];
        for(const span of spans){
          const last=merged.at(-1);
          if(last&&span.start<=last.end+1e-5)last.end=Math.max(last.end,span.end);
          else merged.push({...span});
        }
        cascadeLipSpans[port.record.id]=merged;
      }

      const polygons=[];
      let wetArea=0,maxDepth=0,clippedPoints=0;
      // Stored D preserves its exact published-waterline clipping. Q is cut
      // by its true terrain-routed corridor; no midpoint sampling or guessed
      // multi-level refinement of square tiles can broaden its footprint.
      const refine=stored&&transportPorts.length>0;
      const mid=(a,b)=>({x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,z:(a.z+b.z)*.5});
      const addPolygon=(polygon,i)=>{if(polygon.length<3)return;polygon.triangleIndex=i;polygons.push(polygon);clippedPoints+=polygon.filter(point=>point.clipped).length;maxDepth=Math.max(maxDepth,...polygon.map(point=>point.depth));for(let j=1;j+1<polygon.length;j++){const a=polygon[0],b=polygon[j],c=polygon[j+1];wetArea+=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))*.5;}};
      if(projection){
        // The same triangles used to integrate D now publish the combined D/Q
        // surface. A genuine Q film can still appear where D has no coverage.
        for(const shape of projection.shapes){const polygon=this.clipPublishedWaterTriangle(shape.triangle,waterAt);for(const p of polygon)p.conservativeGroup=projection.group;addPolygon(polygon,shape.i);}
        for(const polygon of projection.dryPolygons)addPolygon(polygon,polygon.triangleIndex);
      }else for(let i=0;i<geometry.triangles.length;i++){
        const triangle=geometry.triangles[i];
        const triangles=stored?refine?(()=>{const[a,b,c]=triangle,ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);return[[a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]];})():[triangle]:[];
        const clipped=stored?triangles.map(part=>this.clipPublishedWaterTriangle(part,waterAt)):this.clipPublishedQCorridors(triangle,flowSegments,waterAt);
        for(const polygon of clipped)addPolygon(polygon,i);
      }
      if(!polygons.length){if(node)node.sheetStatus=stored?"STORED_DRY_GEOMETRY":"NO_WET_GEOMETRY";continue;}
      if(node){node.sheetStatus=stored?"STORED_D":"UNIFIED_Q_FILM";
        node.sheetAcceptedEdges=ports.map(port=>port.record.id);
        node.sheetRejectedEdges=records.filter(record=>!ports.some(port=>port.record===record)).map(record=>({id:record.id,reason:record.geometryJoin||"UNAVAILABLE"}));}
      result.set(key,{tile,key,polygons,wetArea,maxDepth,clippedPoints,stored,cascadeLipSpans,
        authoredRiverbed:tile.river===true,riverTerminalExtension:!!terminal,
        geometryRevision:geometry.revision,model:"PUBLISHED_UNIFIED_DQ",
        boundaryEdges:records,nominalTileArea:TILE_SIZE*TILE_SIZE,
        gameplayDepth:stored,conservativeVolume:projection?.ownerVolume??null,conservativeGroup:projection?.group??null,conservativeGroupVolume:projection?.groupVolume??null,conservativeTarget:projection?.target??null});
    }
    return result;
  }

  // Transport-only water has Q but no gameplay depth. This is a shared
  // PRESENTATION footprint, derived from the existing 3x3 sampling resolution
  // and the published terrain triangles. It does not create hydrology storage.
  // No Renderer may extrapolate a surface height outside these triangles.
  transportHalfWidth(edge){
    const from=edge?.from;
    const microWidth=TILE_SIZE/Math.sqrt(MICRO_REGION_LAYOUT.length);
    const discharge=Math.max(0,Number(edge?.edgeDischarge??edge?.persistentRate??edge?.rate??0));
    const outgoing=edge?.totalDischarge??Object.values(from?.hydrologyEdgeDischarge||{}).reduce((sum,item)=>sum+Math.max(0,Number(item?.rate||0)),0);
    return microWidth*.5*(outgoing>EPSILON?Math.min(1,discharge/outgoing):1);
  }

  // The authoritative Q graph is tile-scale, while actual land contours are
  // resolved on the existing 3x3 microregions. A straight line between tile
  // centres is NOT a stream bed. Resolve each Q edge onto the published terrain
  // height field before generating its visible wet footprint.
  transportSurfacePath(edge){
    const from=edge?.from,to=edge?.to;
    if(!from||!to)return [];
    const dx=Number(to.x)-Number(from.x),dz=Number(to.y)-Number(from.y);
    if(Math.abs(dx)+Math.abs(dz)!==1)return [];
    const fromGeometry=this.getRenderedSurfaceGeometry(from),toGeometry=this.getRenderedSurfaceGeometry(to);
    if(!fromGeometry?.triangles?.length||!toGeometry?.triangles?.length)return [];
    const cliff=this.getRenderedCliffGeometry(from,{dx,dy:dz})||this.getRenderedCliffGeometry(to,{dx:-dx,dy:-dz});
    if(cliff){this.transportRouteStats.cliffBypasses++;return this.solveTransportSurfacePath(from,to,dx,dz);}
    let routes=this.transportRouteCache.get(fromGeometry);
    if(!routes){routes=new WeakMap();this.transportRouteCache.set(fromGeometry,routes);}
    const prior=routes.get(toGeometry);
    if(prior){this.transportRouteStats.hits++;return prior.map(point=>({...point}));}
    this.transportRouteStats.misses++;
    const path=this.solveTransportSurfacePath(from,to,dx,dz);
    routes.set(toGeometry,path.map(point=>({...point})));return path;
  }
  solveTransportSurfacePath(from,to,dx,dz){
    const sampleY=(point,tile)=>this.publishedSurfacePoint(tile,point.x,point.z)?.y??null;
    const nodes=new Map(),links=new Map();
    const put=(id,x,z,tile)=>{
      const y=sampleY({x,z},tile);if(y==null)return;
      nodes.set(id,{id,x,y,z});links.set(id,[]);
    };
    const connect=(a,b)=>{
      if(!nodes.has(a)||!nodes.has(b))return;
      const p=nodes.get(a),q=nodes.get(b);
      const horizontal=Math.hypot(p.x-q.x,p.z-q.z);
      if(horizontal<=EPSILON)return;
      links.get(a).push({id:b,length:horizontal,rise:Math.max(0,q.y-p.y)});
      links.get(b).push({id:a,length:horizontal,rise:Math.max(0,p.y-q.y)});
    };
    const coords=[-1/3,0,1/3];
    for(let tileIndex=0;tileIndex<2;tileIndex++){
      const tile=tileIndex===0?from:to;
      for(let row=0;row<3;row++)for(let col=0;col<3;col++)
        put(`${tileIndex}:${row}:${col}`,(Number(tile.x)+coords[col])*TILE_SIZE,(Number(tile.y)+coords[row])*TILE_SIZE,tile);
      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        for(const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]){
          const rr=row+dr,cc=col+dc;
          if(rr>=0&&rr<3&&cc>=0&&cc<3)connect(`${tileIndex}:${row}:${col}`,`${tileIndex}:${rr}:${cc}`);
        }
      }
    }
    const seam=this.publishedSheetBoundary(from,to);
    if(!seam.ok)return [];
    for(let lateral=0;lateral<3;lateral++){
      // Shared boundary samples use the *same world XZ* for both tiles.
      // They are not guessed tile-centre crossings or separate water heights.
      const x=dx!==0?(Number(from.x)+dx*.5)*TILE_SIZE:(Number(from.x)+coords[lateral])*TILE_SIZE;
      const z=dz!==0?(Number(from.y)+dz*.5)*TILE_SIZE:(Number(from.y)+coords[lateral])*TILE_SIZE;
      const p=seam.samples[lateral+1];
      if(!p)continue;
      const id=`seam:${lateral}`;
      nodes.set(id,{id,x:p.x,z:p.z,y:p.y});links.set(id,[]);
      if(dx!==0){
        const fromCol=dx>0?2:0,toCol=dx>0?0:2;
        connect(`${0}:${lateral}:${fromCol}`,id);connect(id,`${1}:${lateral}:${toCol}`);
      }else{
        const fromRow=dz>0?2:0,toRow=dz>0?0:2;
        connect(`${0}:${fromRow}:${lateral}`,id);connect(id,`${1}:${toRow}:${lateral}`);
      }
    }
    const source='0:1:1',sink='1:1:1';if(!nodes.has(source)||!nodes.has(sink))return [];
    // Minimise uphill crossing before path length. This uses real world-space
    // terrain elevations; Q direction still owns which tile receives water.
    // No new hydrological storage, runoff rate, or guessed visual meander.
    const scores=new Map([[source,{rise:0,length:0}]]),previous=new Map(),settled=new Set();
    while(true){
      let current=null;
      for(const [id,score] of scores){
        if(settled.has(id))continue;
        if(current===null){current=id;continue;}
        const old=scores.get(current);
        if(score.rise<old.rise-EPSILON||(Math.abs(score.rise-old.rise)<=EPSILON&&score.length<old.length-EPSILON))current=id;
      }
      if(current===null||current===sink)break;
      settled.add(current);
      const base=scores.get(current);
      for(const link of links.get(current)||[]){
        const candidate={rise:base.rise+link.rise,length:base.length+link.length};
        const old=scores.get(link.id);
        if(!old||candidate.rise<old.rise-EPSILON||(Math.abs(candidate.rise-old.rise)<=EPSILON&&candidate.length<old.length-EPSILON)){
          scores.set(link.id,candidate);previous.set(link.id,current);
        }
      }
    }
    if(!scores.has(sink))return [];
    const result=[],seen=new Set();let current=sink;
    while(current&& !seen.has(current)){
      seen.add(current);result.push(nodes.get(current));current=previous.get(current);
    }
    return result.reverse();
  }

  transportSurfaceFootprint(edge,segment,{surfaceTriangles=null}={}){
    const from=edge?.from,to=edge?.to;
    if(!from||!to||!segment)return{polygons:[],halfWidth:0};
    const halfWidth=this.transportHalfWidth(edge);
    if(halfWidth<=EPSILON)return{polygons:[],halfWidth:0};
    const path=this.transportSurfacePath(edge);
    if(path.length<2)return{polygons:[],halfWidth,path:[]};
    const pathLengths=[0];
    for(let i=1;i<path.length;i++)pathLengths.push(pathLengths[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z));
    const startLength=Math.max(0,Number(segment.start))*pathLengths.at(-1),endLength=Math.min(1,Number(segment.end))*pathLengths.at(-1);
    const nearest=point=>{
      let best=null;
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],vx=b.x-a.x,vz=b.z-a.z,den=vx*vx+vz*vz;
        if(den<=EPSILON)continue;
        const t=Math.max(0,Math.min(1,((point.x-a.x)*vx+(point.z-a.z)*vz)/den));
        const x=a.x+vx*t,z=a.z+vz*t,dx=point.x-x,dz=point.z-z;
        const distance=Math.hypot(dx,dz),along=pathLengths[i-1]+Math.sqrt(den)*t;
        if(along<startLength-EPSILON||along>endLength+EPSILON)continue;
        if(!best||distance<best.distance)best={distance,along,across:(vx*dz-vz*dx)/Math.sqrt(den)};
      }
      return best||{distance:Infinity,along:0,across:Infinity};
    };
    const clip=(poly)=>{
      const result=[];
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length],da=halfWidth-a.distance,db=halfWidth-b.distance;
        const inA=da>=-EPSILON,inB=db>=-EPSILON;
        if(inA)result.push(a);
        if(inA!==inB){
          const t=da/(da-db),x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;
          const along=a.along+(b.along-a.along)*t;
          result.push({x,y,z,along,across:a.across+(b.across-a.across)*t,distance:halfWidth,
            ...(a.clearance!=null&&b.clearance!=null?{clearance:a.clearance+(b.clearance-a.clearance)*t}:{})});
        }
      }
      return result;
    };
    const polygons=[];
    // Refine each registered 3x3 triangle in its OWN plane, so even at a narrow
    // Q split there are vertices to resolve the wet edge. Every new XYZ is a
    // barycentric interpolation of actual TerrainRenderer mesh vertices.
    const subdivisions=Math.sqrt(MICRO_REGION_LAYOUT.length)*2;
    for(const tile of [from,to]){
      const terrain=this.getRenderedSurfaceGeometry(tile);
      const surfaces=typeof surfaceTriangles==='function'?surfaceTriangles(tile,terrain?.triangles||[]):terrain?.triangles||[];
      for(const polygon of surfaces){
        for(let fan=1;fan<polygon.length-1;fan++){
          const tri=[polygon[0],polygon[fan],polygon[fan+1]];
          const lattice=[];
          for(let i=0;i<=subdivisions;i++){
            const row=[];
            for(let j=0;j<=subdivisions-i;j++){
              const u=i/subdivisions,v=j/subdivisions,w=1-u-v;
              const point={x:tri[0].x*w+tri[1].x*u+tri[2].x*v,
                y:tri[0].y*w+tri[1].y*u+tri[2].y*v,
                z:tri[0].z*w+tri[1].z*u+tri[2].z*v};
              if(tri.every(p=>p.clearance!=null))point.clearance=tri[0].clearance*w+tri[1].clearance*u+tri[2].clearance*v;
              row.push({...point,...nearest(point)});
            }
            lattice.push(row);
          }
          const insert=(vertices)=>{
            if(!vertices.some(p=>p.distance<=halfWidth+EPSILON))return;
            const wet=clip(vertices);
            if(wet.length<3)return;
            const distinct=wet.filter((p,i)=>Math.hypot(p.x-wet[(i+wet.length-1)%wet.length].x,p.z-wet[(i+wet.length-1)%wet.length].z)>EPSILON);
            if(distinct.length<3)return;
            polygons.push({tile,points:distinct.map(p=>({...p,bankFade:Math.max(0,1-p.distance/halfWidth),along:p.along/TILE_SIZE}))});
          };
          for(let i=0;i<subdivisions;i++)for(let j=0;j<subdivisions-i;j++){
            insert([lattice[i][j],lattice[i+1][j],lattice[i][j+1]]);
            if(j<subdivisions-i-1)insert([lattice[i+1][j],lattice[i+1][j+1],lattice[i][j+1]]);
          }
        }
      }
    }
    return{polygons,halfWidth,path,revision:this.renderedSurfaceGeometryRevision};
  }

  cliffGeometryKey(tile,dir){
    const id=this.cliffDirectionId(dir);
    return tile&&id?`${Number(tile.x)},${Number(tile.y)}:${id}`:null;
  }

  clearRenderedCliffGeometry(){
    this.renderedCliffGeometry.clear();
    this.renderedCliffGeometryRevision++;
  }

  registerRenderedCliffGeometry(tile,dir,geometry){
    const key=this.cliffGeometryKey(tile,dir);if(!key||!geometry)return null;
    const cloneSeries=series=>(series||[]).map(point=>({
      x:Number(point.x),y:Number(point.y),z:Number(point.z),t:Number(point.t||0),
      ...(point.normal?{normal:{x:Number(point.normal.x||0),z:Number(point.normal.z||0)}}:{})
    }));
    const cloneSegment=segment=>({
      topA:{x:Number(segment.topA.x),y:Number(segment.topA.y),z:Number(segment.topA.z)},
      topB:{x:Number(segment.topB.x),y:Number(segment.topB.y),z:Number(segment.topB.z)},
      bottomA:{x:Number(segment.bottomA.x),y:Number(segment.bottomA.y),z:Number(segment.bottomA.z)},
      bottomB:{x:Number(segment.bottomB.x),y:Number(segment.bottomB.y),z:Number(segment.bottomB.z)},
      normal:{x:Number(segment.normal?.x||0),z:Number(segment.normal?.z||0)},
      // TerrainRenderer's exact submitted rock faces, not an inferred quad.
      faces:(segment.faces||[]).map(face=>({vertices:(face.vertices||[]).map(p=>({
        x:Number(p.x),y:Number(p.y),z:Number(p.z),u:Number(p.u),v:Number(p.v)
      }))}))
    });
    const stored={
      key,revision:this.renderedCliffGeometryRevision,
      lip:cloneSeries(geometry.lip),foot:cloneSeries(geometry.foot),
      segments:(geometry.segments||[]).map(cloneSegment),
      outward:{x:Number(geometry.outward?.x||0),z:Number(geometry.outward?.z||0)},
      drop:Number(geometry.drop||0)
    };
    this.renderedCliffGeometry.set(key,stored);return stored;
  }

  getRenderedCliffGeometry(tile,dir){
    const key=this.cliffGeometryKey(tile,dir);
    return key?this.renderedCliffGeometry.get(key)||null:null;
  }

  keyOf(x,y){return keyOf(x,y);}
  tileAt(byKey,x,y){return byKey?.get(keyOf(x,y))||null;}
  elevationOf(tile){return elevationOf(tile);}
  waterDepthOf(tile){return waterDepthOf(tile);}
  baseTerrainOf(tile){return baseTerrainOf(tile);}

  canSlope(a,b){
    return !!a&&!!b&&Math.abs(elevationOf(a)-elevationOf(b))<=this.maxVisualSlopeDelta;
  }

  dryColor(tile){
    const bed=TerrainMaterial.bedComposition(tile);return bed?bedColor(bed,BED_COLORS):VISUAL_TERRAIN_COLORS[baseTerrainOf(tile)]||VISUAL_TERRAIN_COLORS.DEFAULT;
  }

  surfaceBlendAmount(value){
    // One continuous appearance field between neighbouring tile centres.
    // Shared borders are exactly 50/50 and smoothstep removes visible grid seams.
    return .5*smooth01(clamp01(Math.abs(Number(value||0))*2));
  }

  materialWeightsAt(tile,byKey,ox=0,oz=0,baseWeights=null){
    // Texture identity only; moisture/depth/fog tint remains in surfaceColorAt.
    const computeWeights=(value,bed)=>{
      if(bed)return[0,(bed.SILT||0)+(bed.SOIL||0),(bed.ROCK||0)+(bed.GRAVEL||0),bed.SAND||0];
      const terrain=baseTerrainOf(value);
      if(terrain==="SAND")return[0,0,0,1];
      if(terrain==="HIGH_GROUND"||terrain==="WALL")return[0,0,1,0];
      if(terrain==="MUD"||terrain==="WATER")return[0,1,0,0];
      if(terrain==="FOREST")return[.72,.28,0,0];
      return[1,0,0,0];
    };
    const sample=value=>{
      let entry=baseWeights?.get(value);
      if(!entry){
        const bed=TerrainMaterial.bedComposition(value);
        entry={bed,weights:computeWeights(value,bed)};
        baseWeights?.set(value,entry);
      }
      return entry;
    };
    const weightsOf=baseWeights?value=>sample(value).weights:value=>computeWeights(value,TerrainMaterial.bedComposition(value));
    const bed=baseWeights?sample(tile).bed:TerrainMaterial.bedComposition(tile);
    const local=baseWeights?weightsOf(tile):computeWeights(tile,bed);

    // Keep submerged beds independent of neighbouring dry materials.
    if(bed||waterDepthOf(tile)>0)return local;

    const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
    const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
    const sx=Math.sign(px),sz=Math.sign(pz);
    const tx=this.surfaceBlendAmount(px),tz=this.surfaceBlendAmount(pz);
    const dryConnected=(from,to)=>!!to&&waterDepthOf(to)<=0&&this.canSlope(from,to);

    const rawX=sx?this.tileAt(byKey,tile.x+sx,tile.y):null;
    const rawZ=sz?this.tileAt(byKey,tile.x,tile.y+sz):null;
    const xTile=dryConnected(tile,rawX)?rawX:tile;
    const zTile=dryConnected(tile,rawZ)?rawZ:tile;

    let diagonal=tile;
    if(sx&&sz){
      const candidate=this.tileAt(byKey,tile.x+sx,tile.y+sz);
      const joinsX=candidate&&rawX&&dryConnected(rawX,candidate);
      const joinsZ=candidate&&rawZ&&dryConnected(rawZ,candidate);
      if(candidate&&waterDepthOf(candidate)<=0&&(joinsX||joinsZ))diagonal=candidate;
      else if(xTile!==tile)diagonal=xTile;
      else if(zTile!==tile)diagonal=zTile;
    }

    // Same sequential bilinear operations in the same order, but the two
    // intermediate four-element arrays are not retained or allocated.
    const xWeights=weightsOf(xTile),zWeights=weightsOf(zTile),diagonalWeights=weightsOf(diagonal);
    return local.map((value,i)=>{
      const near=value+(xWeights[i]-value)*tx;
      const far=zWeights[i]+(diagonalWeights[i]-zWeights[i])*tx;
      return near+(far-near)*tz;
    });
  }

  moistureAmount(tile){
    const terrain=baseTerrainOf(tile);
    const cap=Number(tile?.soilCapacity??(terrain==="SAND"?.22:.45));
    return clamp01(Math.max(0,Number(tile?.soilMoisture||0))/cap);
  }

  wetDryColor(tile,amount=this.moistureAmount(tile)){
    const terrain=baseTerrainOf(tile);
    const base=this.dryColor(tile);
    const wet=clamp01(amount);
    if(wet<=0)return base;
    const bed=TerrainMaterial.bedComposition(tile);if(bed)return mixColor(base,bedColor(bed,BED_WET_COLORS),wet);
    if(terrain==="SAND")return mixColor(base,WET_SAND,.72*wet);
    if(terrain==="FOREST")return mixColor(base,WET_FOREST,.58*wet);
    if(terrain==="HIGH_GROUND"||tile?.material==="ROCK")return mixColor(base,WET_ROCK,.48*wet);
    if(terrain==="MUD")return mixColor(base,WET_MUD,.65*wet);
    return mixColor(base,WET_GRASS,.62*wet);
  }

  submergedBedColor(tile,depth=waterDepthOf(tile)){
    const terrain=baseTerrainOf(tile);
    const base=this.dryColor(tile);
    const d=Math.max(0,Number(depth||0));
    let shallowTarget=SILT_BANK;
    if(terrain==="SAND")shallowTarget=WET_SAND;
    else if(terrain==="FOREST")shallowTarget=FOREST_SOIL;
    else if(terrain==="HIGH_GROUND"||tile?.material==="ROCK")shallowTarget=WET_ROCK;
    else if(terrain==="MUD")shallowTarget=SILT_BANK;

    const mix=TerrainMaterial.bedComposition(tile);if(mix)shallowTarget=bedColor(mix,BED_WET_COLORS);

    // Underwater material is derived from the bed itself, never from a dry
    // neighbour. This keeps grass colour from bleeding into submerged slopes.
    const shallow=smooth01(d/.30);
    const deep=smooth01(d/WATERBED_DEPTH_RANGE);
    const bed=mixColor(base,shallowTarget,.78*shallow);
    return mixColor(bed,WATERBED_DEEP,.70*deep);
  }

  colorOf(tile){
    const depth=waterDepthOf(tile);
    return depth>0?this.submergedBedColor(tile,depth):this.wetDryColor(tile);
  }

  mixTileColors(tiles){
    return averageColors((tiles||[]).filter(Boolean).map(tile=>this.colorOf(tile)));
  }

  slopeConnectedCornerTiles(tile,byKey,dx,dy){
    const candidates=[
      tile,
      this.tileAt(byKey,tile.x+dx,tile.y),
      this.tileAt(byKey,tile.x,tile.y+dy),
      this.tileAt(byKey,tile.x+dx,tile.y+dy)
    ].filter(Boolean);
    const result=[tile];
    const included=new Set([keyOf(tile.x,tile.y)]);
    let changed=true;
    while(changed){
      changed=false;
      for(const candidate of candidates){
        const candidateKey=keyOf(candidate.x,candidate.y);
        if(included.has(candidateKey))continue;
        const joins=result.some(member=>{
          const cardinal=Math.abs(member.x-candidate.x)+Math.abs(member.y-candidate.y)===1;
          return cardinal&&this.canSlope(member,candidate);
        });
        if(!joins)continue;
        included.add(candidateKey);result.push(candidate);changed=true;
      }
    }
    return result;
  }

  cornerSample(tile,byKey,dx,dy,heightOnly=false){
    const members=this.slopeConnectedCornerTiles(tile,byKey,dx,dy);
    const height=average(members.map(elevationOf));
    return heightOnly?{height}:{height,color:this.mixTileColors(members)};
  }

  edgeSample(tile,neighbor,heightOnly=false){
    if(!neighbor||!this.canSlope(tile,neighbor)){
      const height=elevationOf(tile);
      return heightOnly?{height}:{height,color:this.colorOf(tile)};
    }
    const height=(elevationOf(tile)+elevationOf(neighbor))/2;
    return heightOnly?{height}:{height,color:this.mixTileColors([tile,neighbor])};
  }

  ringSamples(tile,byKey,heightOnly=false){
    return[
      {ox:-.5,oz:-.5,...this.cornerSample(tile,byKey,-1,-1,heightOnly)},
      {ox:0,oz:-.5,...this.edgeSample(tile,this.tileAt(byKey,tile.x,tile.y-1),heightOnly)},
      {ox:.5,oz:-.5,...this.cornerSample(tile,byKey,1,-1,heightOnly)},
      {ox:.5,oz:0,...this.edgeSample(tile,this.tileAt(byKey,tile.x+1,tile.y),heightOnly)},
      {ox:.5,oz:.5,...this.cornerSample(tile,byKey,1,1,heightOnly)},
      {ox:0,oz:.5,...this.edgeSample(tile,this.tileAt(byKey,tile.x,tile.y+1),heightOnly)},
      {ox:-.5,oz:.5,...this.cornerSample(tile,byKey,-1,1,heightOnly)},
      {ox:-.5,oz:0,...this.edgeSample(tile,this.tileAt(byKey,tile.x-1,tile.y),heightOnly)}
    ];
  }

  cliffDirectionId(dir){
    if(dir?.id)return String(dir.id).toUpperCase();
    const dx=Math.sign(Number(dir?.dx||0)),dy=Math.sign(Number(dir?.dy||0));
    if(dx===0&&dy===-1)return"N";
    if(dx===1&&dy===0)return"E";
    if(dx===0&&dy===1)return"S";
    if(dx===-1&&dy===0)return"W";
    return null;
  }

  cliffEdgePoints(tile,dir){
    const id=this.cliffDirectionId(dir);
    if(!tile||!id)return[];
    const cx=Number(tile.x)*TILE_SIZE,cz=Number(tile.y)*TILE_SIZE,h=TILE_SIZE*.5;
    if(id==="N")return[{x:cx-h,z:cz-h,t:0},{x:cx+h,z:cz-h,t:1}];
    if(id==="E")return[{x:cx+h,z:cz-h,t:0},{x:cx+h,z:cz+h,t:1}];
    if(id==="S")return[{x:cx+h,z:cz+h,t:0},{x:cx-h,z:cz+h,t:1}];
    return[{x:cx-h,z:cz+h,t:0},{x:cx-h,z:cz-h,t:1}];
  }

  cliffSurfaceEdgeSamples(tile,dir,byKey){
    const id=this.cliffDirectionId(dir);
    if(!tile||!id)return[];
    // Cliff lips/feet consume exactly the height samples of the same 4x4
    // terrain patch. Do not materialize nine unused micro-region snapshots or
    // sixteen surface-colour evaluations for each side of every cliff.
    // The shared ring and sampleHeightFromRing() are also used by patchGrid().
    const ring=this.ringSamples(tile,byKey);
    const cx=Number(tile.x)*TILE_SIZE,cz=Number(tile.y)*TILE_SIZE;
    const offsets=id==="N"?PATCH_OFFSETS.map(ox=>[ox,PATCH_OFFSETS[0]])
      :id==="E"?PATCH_OFFSETS.map(oz=>[PATCH_OFFSETS[3],oz])
      :id==="S"?[...PATCH_OFFSETS].reverse().map(ox=>[ox,PATCH_OFFSETS[3]])
      :[...PATCH_OFFSETS].reverse().map(oz=>[PATCH_OFFSETS[0],oz]);
    const centerHeight=elevationOf(tile);
    return offsets.map(([ox,oz],index)=>({
      x:cx+ox*TILE_SIZE,z:cz+oz*TILE_SIZE,
      height:this.sampleHeightFromRing(centerHeight,ring,ox,oz),
      t:index/Math.max(1,offsets.length-1)
    }));
  }

  cliffRoughPolyline(tile,dir,{segments=CLIFF_EDGE_SEGMENTS,ruggedness=CLIFF_RUGGEDNESS}={}){
    const id=this.cliffDirectionId(dir),edge=this.cliffEdgePoints(tile,dir);
    if(!id||edge.length!==2)return[];
    const [{x:x1,z:z1},{x:x2,z:z2}]=edge,points=[];
    const dx=id==="E"?1:id==="W"?-1:0,dz=id==="S"?1:id==="N"?-1:0;
    const edgeKey=`${Math.min(x1,x2).toFixed(3)},${Math.min(z1,z2).toFixed(3)}:${Math.max(x1,x2).toFixed(3)},${Math.max(z1,z2).toFixed(3)}`;
    const count=Math.max(1,Math.floor(Number(segments||CLIFF_EDGE_SEGMENTS)));
    for(let i=0;i<=count;i++){
      const t=i/count,x=x1+(x2-x1)*t,z=z1+(z2-z1)*t;
      if(i===0||i===count){points.push({x,z,t});continue;}
      const envelope=Math.sin(Math.PI*t),irregular=.28+.72*hash01(`cliff:${edgeKey}:${i}`);
      const offset=TILE_SIZE*Math.max(0,Number(ruggedness||0))*envelope*irregular;
      points.push({x:x+dx*offset,z:z+dz*offset,t});
    }
    return points;
  }

  // No inferred cliff edge/spill geometry is exposed to water. TerrainRenderer
  // owns wall construction and publishes the exact generated vertices above.

  // Deliberately no inferred cliffSpillProfile here. The exact visible wall
  // geometry is registered by TerrainRenderer via registerRenderedCliffGeometry().

  sampleHeightFromRing(centerHeight,ring,ox,oz){
    const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
    const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
    if(Math.abs(px)<=EPSILON&&Math.abs(pz)<=EPSILON)return Number(centerHeight||0);
    const center=Number(centerHeight||0);
    for(let i=0;i<ring.length;i++){
      const b=ring[i],c=ring[(i+1)%ring.length];
      const bx=Number(b.ox),bz=Number(b.oz),cx=Number(c.ox),cz=Number(c.oz);
      const denom=(bz-cz)*(0-cx)+(cx-bx)*(0-cz);
      if(Math.abs(denom)<=EPSILON)continue;
      const wa=((bz-cz)*(px-cx)+(cx-bx)*(pz-cz))/denom;
      const wb=((cz-0)*(px-cx)+(0-cx)*(pz-cz))/denom;
      const wc=1-wa-wb;
      if(wa>=-1e-6&&wb>=-1e-6&&wc>=-1e-6){
        return wa*center+wb*Number(b.height)+wc*Number(c.height);
      }
    }
    return center;
  }

  sampleHeight(tile,byKey,ox,oz){
    if(!tile)return null;
    return this.sampleHeightFromRing(elevationOf(tile),this.ringSamples(tile,byKey,true),ox,oz);
  }

  // The height-only ring depends solely on the local 3x3 elevations and
  // maxVisualSlopeDelta. Cache one exact patch per live tile, not per sample.
  // Never assume that a byKey Map or tile object is immutable: check the
  // actual neighborhood, including added/removed cells, before reuse.
  // The WeakMap is also replaced at the existing surface-sampling boundary.
  heightPatchFor(tile,byKey){
    const center=elevationOf(tile),x=tile.x,y=tile.y;
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(center))return freshHeightPatch(this,tile,byKey,center);
    const previous=this.renderedHeightPatchCache.get(tile);
    const same=previous?.x===x&&previous?.y===y&&
      Object.is(previous.slope,this.maxVisualSlopeDelta)&&Object.is(previous.center,center);
    // A hit only reads the cached levels. On the first mismatch, copy
    // the verified prefix without rereading the grid or mutating the old patch.
    let levels=same?null:[],index=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dy)continue;
      const n=this.tileAt(byKey,x+dx,y+dy);
      // A noncanonical grid is not eligible for height-only reuse. The
      // original ring remains authoritative for such callers.
      if(n&&(n.x!==x+dx||n.y!==y+dy||!Number.isFinite(elevationOf(n))))return freshHeightPatch(this,tile,byKey,center);
      const level=n?elevationOf(n):null;
      if(!levels&&!Object.is(previous.levels[index],level))levels=previous.levels.slice(0,index);
      if(levels)levels.push(level);
      index++;
    }
    if(!levels)return previous;
    const patch={...freshHeightPatch(this,tile,byKey,center),x,y,slope:this.maxVisualSlopeDelta,levels};
    this.renderedHeightPatchCache.set(tile,patch);
    return patch;
  }

  // Sample the exact alternating triangles emitted by TerrainRenderer's 4x4 grid.
  // Props use this instead of inventing a second height field at sloped contacts.
  sampleRenderedHeight(tile,byKey,ox=0,oz=0){
    if(!tile)return 0;
    const x=Math.max(-.5,Math.min(.5,ox)),z=Math.max(-.5,Math.min(.5,oz));
    const col=Math.min(2,Math.floor((x+.5)*3)),row=Math.min(2,Math.floor((z+.5)*3));
    // Grass roots and shoreline contact only need elevations. Reuse exactly
    // the same slope joins and triangles without mixing unused surface colors.
    const u=(x-PATCH_OFFSETS[col])*3,v=(z-PATCH_OFFSETS[row])*3;
    const patch=this.heightPatchFor(tile,byKey);
    const height=(c,r)=>{
      const i=r*4+c;
      if(patch.heights[i]===undefined)
        patch.heights[i]=this.sampleHeightFromRing(patch.center,patch.ring,PATCH_OFFSETS[c],PATCH_OFFSETS[r]);
      return patch.heights[i];
    };
    const nw=height(col,row),ne=height(col+1,row),sw=height(col,row+1),se=height(col+1,row+1);
    if(((Number(tile.x)+Number(tile.y)+row+col)&1)===0)
      return u>=v?nw*(1-u)+ne*(u-v)+se*v:nw*(1-v)+se*u+sw*(v-u);
    return u+v<=1?nw*(1-u-v)+ne*u+sw*v:ne*(1-v)+se*(u+v-1)+sw*(1-u);
  }

  sampleHeightAtWorld(worldX,worldZ,byKey){
    const tx=Math.round(Number(worldX||0)/TILE_SIZE);
    const ty=Math.round(Number(worldZ||0)/TILE_SIZE);
    const tile=this.tileAt(byKey,tx,ty);
    if(!tile)return null;
    const ox=(Number(worldX||0)-tx*TILE_SIZE)/TILE_SIZE;
    const oz=(Number(worldZ||0)-ty*TILE_SIZE)/TILE_SIZE;
    return this.sampleHeight(tile,byKey,ox,oz);
  }

  edgeInfluence(value){
    // Colour/environment transitions use the same centre-to-centre span as
    // material weights instead of starting only in the outer third of a tile.
    return this.surfaceBlendAmount(value);
  }

  localInfluences(tile,byKey,ox,oz){
    const wx=this.edgeInfluence(ox),wz=this.edgeInfluence(oz);
    const sx=Math.sign(Number(ox||0)),sz=Math.sign(Number(oz||0));
    const out=[];
    const add=(dx,dy,weight,label)=>{
      if(weight<=EPSILON)return;
      const neighbor=this.tileAt(byKey,tile.x+dx,tile.y+dy);
      if(!neighbor)return;
      const snapshot=influenceSnapshot(neighbor,weight,label);
      if(snapshot)out.push(snapshot);
    };
    if(sx)add(sx,0,wx,`${sx},0`);
    if(sz)add(0,sz,wz,`0,${sz}`);
    if(sx&&sz)add(sx,sz,wx*wz*.55,`${sx},${sz}`);
    return out;
  }

  shoreContactAt(tile,byKey,ox=0,oz=0){
    // Presentation only. Build one continuous shoreline-contact field from the
    // four real shared water edges, then bridge only corners that are connected
    // to one of those edges. This keeps the hydrology/grid ownership unchanged
    // while preventing the wet-bank decoration from tracing a hard 90-degree
    // tile mask around lakes and rivers. A diagonal water tile alone can never
    // wet through a dry corner.
    if(!tile||waterDepthOf(tile)>0)return 0;
    const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
    const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
    let ground=null;
    const sampleGround=()=>ground==null?(ground=this.sampleRenderedHeight(tile,byKey,px,pz)):ground;
    const contactFor=(water,distance)=>{
      const level=this.waterSurfaceOf(water);
      if(level==null)return 0;
      const edge=1-smooth01(Math.max(0,distance)/.48);
      if(edge<=0)return 0;
      const height=1-smooth01(Math.abs(sampleGround()-level)/.65);
      const depth=smooth01(waterDepthOf(water)/.12);
      return clamp01(edge*height*depth);
    };

    // The four cardinal slots are fixed. Avoid a Map, four key strings, and
    // the temporary directions array for every terrain colour sample.
    const side=(dx,dy)=>{
      const water=this.tileAt(byKey,tile.x+dx,tile.y+dy);
      const distance=.5-px*dx-pz*dy;
      const amount=contactFor(water,distance);
      return amount>0?amount:0;
    };
    const east=side(1,0),west=side(-1,0),south=side(0,1),north=side(0,-1);
    if(!east&&!west&&!south&&!north)return 0;

    // Same probabilistic union and original E/W/S/N multiplication order.
    let dry=1;
    if(east>0)dry*=1-east;
    if(west>0)dry*=1-west;
    if(south>0)dry*=1-south;
    if(north>0)dry*=1-north;
    let contact=1-dry;

    // At a connected shoreline turn, use the real diagonal water level only to
    // round the outer decoration around the shared corner. Requiring at least one
    // adjacent cardinal wet edge prevents diagonal shortcuts across dry land.
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const sideX=sx===-1?west:east;
      const sideZ=sz===-1?north:south;
      if(sideX<=0&&sideZ<=0)continue;
      const diagonal=this.tileAt(byKey,tile.x+sx,tile.y+sz);
      if(this.waterSurfaceOf(diagonal)==null)continue;
      const dx=.5-px*sx,dz=.5-pz*sz;
      const radial=Math.hypot(Math.max(0,dx),Math.max(0,dz));
      const corner=contactFor(diagonal,radial)*Math.max(sideX,sideZ);
      contact=1-(1-contact)*(1-corner);
    }
    return clamp01(contact);
  }

  cliffWaterContact(tile,neighbor){
    // The lower neighbour touches this wall. Water on the upper tile alone
    // does not wet the whole exposed cliff (waterfalls have their own renderer).
    const level=this.waterSurfaceOf(neighbor);
    return level==null?{level:0,strength:0}:{level,strength:smooth01(waterDepthOf(neighbor)/.12)};
  }

  transitionColorAt(tile,byKey,ox=0,oz=0){
    if(!tile)return VISUAL_TERRAIN_COLORS.DEFAULT;
    const localDepth=waterDepthOf(tile);
    if(localDepth>0)return this.submergedBedColor(tile,localDepth);

    const terrain=baseTerrainOf(tile);
    let color=this.wetDryColor(tile);
    // Broad continuous meadow variation (view-space independent, no new texture or shader).
    // Samples align at shared vertices, with wetness, ash, snow and fog retaining existing ownership.
    if(terrain==="PLAIN"||terrain==="FOREST"){
      const x=tile.x+ox,z=tile.y+oz;
      const macro=.5+.5*Math.sin(x*.81+Math.sin(z*.63)*1.7+z*.39);
      const patch=.5+.5*Math.sin(x*2.1-z*1.17);
      color=mixColor(color,terrain==="PLAIN"?[.63,.60,.29]:[.28,.37,.15],macro*(.20+.18*patch));
      color=mixColor(color,terrain==="PLAIN"?[.25,.37,.15]:[.10,.21,.08],(1-macro)*.24);
    }
    const influences=this.localInfluences(tile,byKey,ox,oz);

    const waterInfluence=this.shoreContactAt(tile,byKey,ox,oz);
    let forestInfluence=0,rockInfluence=0;
    for(const item of influences){
      const w=clamp01(item.weight);
      if(item.terrain==="FOREST")forestInfluence=Math.max(forestInfluence,w);
      if(item.terrain==="HIGH_GROUND"||item.material==="ROCK")rockInfluence=Math.max(rockInfluence,w);
    }

    // Non-water biome contact is deliberately subtle; it softens the tile mask
    // without replacing the owning tile's material identity.
    if(terrain!=="FOREST"&&forestInfluence>0){
      color=mixColor(color,FOREST_SOIL,.24*forestInfluence);
    }
    if(terrain!=="HIGH_GROUND"&&tile?.material!=="ROCK"&&rockInfluence>0){
      color=mixColor(color,GRAVEL,.26*rockInfluence);
    }

    if(waterInfluence>0){
      const wet=clamp01(waterInfluence*1.20);
      if(terrain==="SAND"){
        color=mixColor(color,WET_SAND,.82*wet);
        color=mixColor(color,[.38,.33,.23],.22*wet*wet);
      }else if(terrain==="MUD"){
        color=mixColor(color,WET_MUD,.78*wet);
      }else if(terrain==="FOREST"){
        color=mixColor(color,WET_FOREST,.72*wet);
        color=mixColor(color,FOREST_SOIL,.34*smooth01((wet-.42)/.58));
      }else if(terrain==="HIGH_GROUND"||tile?.material==="ROCK"){
        color=mixColor(color,WET_ROCK,.70*wet);
      }else{
        color=mixColor(color,WET_GRASS,.70*wet);
        color=mixColor(color,SHORE_BANK,.88*smooth01((wet-.24)/.76));
      }
    }
    if(tile.basalt&&TerrainMaterial.isRock(tile)){
      const facies=VOLCANIC_FACIES[tile.volcanicFacies]??VOLCANIC_FACIES.BASALT;
      const x=tile.x+ox,z=tile.y+oz;
      const strata=.5+.5*Math.sin(x*5.7+Math.sin(z*2.3)*1.1+z*.75);
      const fracture=.5+.5*Math.sin(x*14.3-z*8.7+Math.sin(z*4.2));
      const scale=facies===VOLCANIC_FACIES.ASH?.86+.15*fracture:
        facies===VOLCANIC_FACIES.SCORIA?.76+.28*strata+.18*fracture:
        facies===VOLCANIC_FACIES.GLASS?.66+.44*smooth01((fracture-.66)/.34):
        .77+.21*strata+.21*fracture;
      color=mixColor(color,facies.top,.88).map(v=>v*scale);
    }
    return color;
  }

  surfaceColorAt(tile,byKey,ox=0,oz=0,edgeCache=null){
    const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
    const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
    const edgeX=Math.abs(Math.abs(px)-.5)<=1e-6?Math.sign(px):0;
    const edgeZ=Math.abs(Math.abs(pz)-.5)<=1e-6?Math.sign(pz):0;
    // The same edge sample contributes to both neighboring tiles.
    // Use a caller-owned, one-publication cache for deterministic transition color.
    const colors=[edgeX||edgeZ
      ?this.edgeTransitionColor(tile,byKey,px,pz,edgeCache)
      :this.transitionColorAt(tile,byKey,px,pz)];

    if(edgeX){
      const neighbor=this.tileAt(byKey,tile.x+edgeX,tile.y);
      if(neighbor&&this.canSlope(tile,neighbor))colors.push(this.edgeTransitionColor(neighbor,byKey,-edgeX*.5,pz,edgeCache));
    }
    if(edgeZ){
      const neighbor=this.tileAt(byKey,tile.x,tile.y+edgeZ);
      if(neighbor&&this.canSlope(tile,neighbor))colors.push(this.edgeTransitionColor(neighbor,byKey,px,-edgeZ*.5,edgeCache));
    }
    if(edgeX&&edgeZ){
      const diagonal=this.tileAt(byKey,tile.x+edgeX,tile.y+edgeZ);
      const sideX=this.tileAt(byKey,tile.x+edgeX,tile.y);
      const sideZ=this.tileAt(byKey,tile.x,tile.y+edgeZ);
      if(diagonal&&((sideX&&this.canSlope(sideX,diagonal))||(sideZ&&this.canSlope(sideZ,diagonal)))){
        colors.push(this.edgeTransitionColor(diagonal,byKey,-edgeX*.5,-edgeZ*.5,edgeCache));
      }
    }
    return averageColors(colors);
  }

  edgeTransitionColor(tile,byKey,px,pz,cache){
    if(!cache||!tile)return this.transitionColorAt(tile,byKey,px,pz);
    let samples=cache.get(tile);
    if(!samples)cache.set(tile,samples=new Map());
    const key=px+":"+pz;
    let color=samples.get(key);
    if(!color){color=this.transitionColorAt(tile,byKey,px,pz);samples.set(key,color);}
    return color;
  }

  sampleColorAtWorld(worldX,worldZ,byKey){
    const tx=Math.round(Number(worldX||0)/TILE_SIZE);
    const ty=Math.round(Number(worldZ||0)/TILE_SIZE);
    const tile=this.tileAt(byKey,tx,ty);
    if(!tile)return VISUAL_TERRAIN_COLORS.DEFAULT;
    const ox=(Number(worldX||0)-tx*TILE_SIZE)/TILE_SIZE;
    const oz=(Number(worldZ||0)-ty*TILE_SIZE)/TILE_SIZE;
    return this.surfaceColorAt(tile,byKey,ox,oz);
  }


  sharedScalarAt(tile,byKey,ox,oz,getter,{connect=null}={}){
    if(!tile||typeof getter!=="function")return 0;
    const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
    const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
    const local=Math.max(0,Number(getter(tile)||0));
    const onEdgeX=Math.abs(Math.abs(px)-.5)<=1e-6?Math.sign(px):0;
    const onEdgeZ=Math.abs(Math.abs(pz)-.5)<=1e-6?Math.sign(pz):0;
    const canJoin=(a,b)=>!connect?this.canSlope(a,b):!!connect(a,b);

    if(!onEdgeX&&!onEdgeZ)return local;

    const values=[local];
    if(onEdgeX){
      const neighbor=this.tileAt(byKey,tile.x+onEdgeX,tile.y);
      values.push(neighbor&&canJoin(tile,neighbor)?Math.max(0,Number(getter(neighbor)||0)):0);
    }
    if(onEdgeZ){
      const neighbor=this.tileAt(byKey,tile.x,tile.y+onEdgeZ);
      values.push(neighbor&&canJoin(tile,neighbor)?Math.max(0,Number(getter(neighbor)||0)):0);
    }
    if(onEdgeX&&onEdgeZ){
      const diagonal=this.tileAt(byKey,tile.x+onEdgeX,tile.y+onEdgeZ);
      const sideX=this.tileAt(byKey,tile.x+onEdgeX,tile.y);
      const sideZ=this.tileAt(byKey,tile.x,tile.y+onEdgeZ);
      const joins=diagonal&&(
        (sideX&&canJoin(sideX,diagonal))||
        (sideZ&&canJoin(sideZ,diagonal))
      );
      values.push(joins?Math.max(0,Number(getter(diagonal)||0)):0);
    }

    return Math.min(...values);
  }

  waterSurfaceOf(tile){
    const depth=waterDepthOf(tile);
    if(depth<=0)return null;
    return tile?.waterSurfaceZ==null
      ?elevationOf(tile)+depth
      :Number(tile.waterSurfaceZ);
  }

  microRegion(tile,byKey,layout,ring=null){
    const influences=[];
    for(const [dx,dy] of layout.dirs){
      const neighbor=this.tileAt(byKey,tile.x+dx,tile.y+dy);
      if(!neighbor)continue;
      const diagonal=Math.abs(dx)+Math.abs(dy)===2;
      const snapshot=influenceSnapshot(neighbor,diagonal?.48:1,`${dx},${dy}`);
      if(snapshot)influences.push(snapshot);
    }
    const localWater=waterDepthOf(tile);
    const totalWeight=influences.reduce((sum,item)=>sum+item.weight,0);
    const neighborWater=influences.reduce((sum,item)=>sum+item.waterDepth*item.weight,0)/Math.max(1,totalWeight);
    const waterInfluence=clamp01(Math.max(localWater,neighborWater)/.75);
    const soilMoisture=Math.max(0,Number(tile?.soilMoisture||0));
    const neighborMoisture=influences.reduce((sum,item)=>sum+item.soilMoisture*item.weight,0)/Math.max(1,totalWeight);
    const wetness=clamp01(Math.max(localWater/.3,soilMoisture/.45,neighborMoisture/.45,waterInfluence*.8));
    const rockInfluence=clamp01(influences.reduce((sum,item)=>sum+(item.material==="ROCK"||item.terrain==="HIGH_GROUND"?item.weight:0),0)/Math.max(1,totalWeight));
    const snowInfluence=clamp01(Math.max(Number(tile?.snowDepth||0),...influences.map(item=>item.snowDepth))/.5);
    const iceInfluence=clamp01(Math.max(Number(tile?.iceThickness||0),...influences.map(item=>item.iceThickness))/.5);
    return{
      id:layout.id,row:layout.row,col:layout.col,ox:layout.ox,oz:layout.oz,
      height:this.sampleHeightFromRing(elevationOf(tile),ring||this.ringSamples(tile,byKey),layout.ox,layout.oz),
      terrain:baseTerrainOf(tile),
      material:String(tile?.material||""),
      baseColor:this.colorOf(tile),
      visualColor:this.surfaceColorAt(tile,byKey,layout.ox,layout.oz),
      waterDepth:localWater,
      waterInfluence,
      soilMoisture,
      wetness,
      snowDepth:Math.max(0,Number(tile?.snowDepth||0)),
      snowInfluence,
      iceThickness:Math.max(0,Number(tile?.iceThickness||0)),
      iceInfluence,
      rockInfluence,
      river:tile?.river===true,
      flowX:Number(tile?.flowX||0),
      flowY:Number(tile?.flowY||0),
      flowSpeed:Math.max(0,Number(tile?.flowSpeed||0)),
      influences
    };
  }

  microGrid(tile,byKey,ring=null){
    const resolvedRing=ring||this.ringSamples(tile,byKey);
    return MICRO_REGION_LAYOUT.map(layout=>this.microRegion(tile,byKey,layout,resolvedRing));
  }

  patchGrid(tile,byKey,ring=null){
    const resolvedRing=ring||this.ringSamples(tile,byKey);
    const cx=Number(tile.x)*TILE_SIZE,cz=Number(tile.y)*TILE_SIZE;
    const rows=[];
    for(const oz of PATCH_OFFSETS){
      const row=[];
      for(const ox of PATCH_OFFSETS){
        row.push({
          ox,oz,
          x:cx+ox*TILE_SIZE,
          z:cz+oz*TILE_SIZE,
          height:this.sampleHeightFromRing(elevationOf(tile),resolvedRing,ox,oz),
          color:this.surfaceColorAt(tile,byKey,ox,oz)
        });
      }
      rows.push(row);
    }
    return rows;
  }

  resolveTile(tile,byKey){
    const ring=this.ringSamples(tile,byKey);
    return{
      tileX:Number(tile?.x||0),
      tileY:Number(tile?.y||0),
      centerHeight:elevationOf(tile),
      color:this.colorOf(tile),
      ring,
      microRegions:this.microGrid(tile,byKey,ring),
      patchGrid:this.patchGrid(tile,byKey,ring)
    };
  }

  diagnostics(){
    return{
      microGrid:"3x3",
      microRegionsPerTile:9,
      patchVerticesPerTile:16,
      sharedHeightSampling:true,
      sharedTerrainState:true,
      sharedEnvironmentScalarSampling:true,
      naturalMaterialTransitions:true,
      centreToCentreSurfaceBlend:true,
      sharedBorderMaterialWeights:true,
      submergedBedIsolation:true,
      gameplayGridSubdivision:false,
      renderedSurfaceGeometryRegistry:true,
      waterConsumesExactTerrainTriangles:true,
      renderedCliffGeometryRegistry:true,transportRoutes:{...this.transportRouteStats},
      waterConsumesExactCliffVertices:true,
      waterConsumesExactCliffFaces:true
    };
  }
}
