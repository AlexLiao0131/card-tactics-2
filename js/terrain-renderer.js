import {VOLCANO,VOLCANIC_FACIES} from "./map-database.js";
import {TerrainMaterial} from "./terrain-database.js";
import { TILE_SIZE,ELEVATION_HEIGHT } from "./coordinate-system.js";
import { VisualSurfaceResolver,VISUAL_TERRAIN_COLORS } from "./visual-surface-resolver.js";

const DIRS=Object.freeze([
  {id:"N",dx:0,dy:-1},
  {id:"E",dx:1,dy:0},
  {id:"S",dx:0,dy:1},
  {id:"W",dx:-1,dy:0}
]);

const keyOf=(x,y)=>`${x},${y}`;
const tilesOf=state=>state?.map?.tiles||state?.grid?.tiles||[];
const NORMAL_EPSILON=1e-8;

const CLIFF_RUGGEDNESS=.13;
const CLIFF_EDGE_SEGMENTS=3;
const RELIEF_ELEVATION_STEP=.035;
// All profiles retain five vertices / three triangles per blade.
import {getSceneGraphicsProfile,isMobileGraphicsDevice} from "./graphics-profile.js";

const GRASS_PROFILES=Object.freeze([
  Object.freeze({height:.19,heightRange:.12,width:.040,widthRange:.020,waist:.72,mid:.48,curve:.035}),
  Object.freeze({height:.27,heightRange:.14,width:.025,widthRange:.016,waist:.46,mid:.61,curve:.065}),
  Object.freeze({height:.32,heightRange:.14,width:.029,widthRange:.018,waist:.57,mid:.54,curve:.10})
]);

function hash01(value){
  const text=String(value||"");let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
  return(h>>>0)/4294967295;
}

function mixColor(a,b,t){
  const q=Math.max(0,Math.min(1,Number(t||0)));
  return[
    a[0]+(b[0]-a[0])*q,
    a[1]+(b[1]-a[1])*q,
    a[2]+(b[2]-a[2])*q
  ];
}
function shade(color,factor){
  return color.map(value=>Math.max(0,Math.min(1,value*factor)));
}
function elevationShade(height){
  return Math.max(.84,Math.min(1.14,.96+Number(height||0)*RELIEF_ELEVATION_STEP));
}
function faceNormal(a,b,c){
  const abx=b.x-a.x,aby=b.y-a.y,abz=b.z-a.z;
  const acx=c.x-a.x,acy=c.y-a.y,acz=c.z-a.z;
  let nx=aby*acz-abz*acy;
  let ny=abz*acx-abx*acz;
  let nz=abx*acy-aby*acx;
  let length=Math.hypot(nx,ny,nz);
  if(length<=NORMAL_EPSILON)return null;
  nx/=length;ny/=length;nz/=length;
  return{x:nx,y:ny,z:nz};
}
function orientUp(a,b,c){
  let normal=faceNormal(a,b,c);
  if(!normal)return null;

  // Babylon uses a left-handed scene by default. For an upward-facing XZ
  // surface, the front-face winding produces a geometric cross-product with
  // negative Y. Keep that winding for culling, while supplying an outward
  // (+Y) lighting normal.
  if(normal.y>0){
    const tmp=b;b=c;c=tmp;
    normal={x:-normal.x,y:-normal.y,z:-normal.z};
  }

  return{
    a,b,c,
    normal:{x:-normal.x,y:-normal.y,z:-normal.z}
  };
}
function mix3(a,b,c){
  return[
    (a[0]+b[0]+c[0])/3,
    (a[1]+b[1]+c[1])/3,
    (a[2]+b[2]+c[2])/3
  ];
}

// Periodic detail fields: four small neutral textures retain the resolver's
// established palette. No external image fetches or per-frame canvas work.
function textureNoise(x,y,period,seed){
  const ix=Math.floor(x),iy=Math.floor(y),tx=x-ix,ty=y-iy;
  const smooth=t=>t*t*(3-2*t),u=smooth(tx),v=smooth(ty);
  const value=(a,b)=>{
    const px=((a%period)+period)%period,py=((b%period)+period)%period;
    // Avalanche adjacent lattice coordinates so neighbouring samples do not
    // inherit the correlations of string hashes (visible as bands).
    let h=(seed^Math.imul(px,374761393)^Math.imul(py,668265263))>>>0;
    h=Math.imul(h^(h>>>16),0x7feb352d);
    h=Math.imul(h^(h>>>15),0x846ca68b);
    return((h^(h>>>16))>>>0)/4294967295;
  };
  const a=value(ix,iy)*(1-u)+value(ix+1,iy)*u;
  const b=value(ix,iy+1)*(1-u)+value(ix+1,iy+1)*u;
  return a*(1-v)+b*v;
}

export class TerrainRenderer{
  constructor(scene){
    this.scene=scene;
    this.meshes=new Map();
    this.signatureValue="";
    this.surfaceGeometrySignature="";
    this.cliffGeometrySignature="";
    this.surfaceColorBindings=[];
    this.cliffColorBindings=[];
    // Exact tile colour signatures; shader/material/geometry still have one
    // original owner. No second terrain mesh or colour calculation is added.
    this.colorTileSignatures=new Map();
    this.materialTileSignatures=new Map();
    this.materialPixels=null;
    this.materialMapBounds=null;
    this.colorInvalidationAudit={changedTiles:0,affectedTiles:0,surfaceBindings:0,cliffBindings:0,mixPixels:0};
    this.surfaceColors=null;
    this.cliffColors=null;
    this.cliffWaterData=null;
    this.landformFragments={surface:new Map(),cliffs:new Map()};
    this.landformWork={surfaceRebuilt:0,surfaceReused:0,cliffRebuilt:0,cliffReused:0,topologyReused:0,topologyUploads:0};
    this.updateCounts={surfaceBuilds:0,cliffBuilds:0,colorUpdates:0,
      surfaceMeshReuses:0,cliffMeshReuses:0,grassMeshReuses:0,grassBufferUpdates:0};
    this.surfaceResolver=new VisualSurfaceResolver();
    this.textureSignature="";
    this.textureBounds=null;
    this.surfaceMaterial=this.makeSurfaceMaterial();
    this.cliffMaterial=this.makeCliffMaterial();
    this.grassSignature="";this.grassInputKey=null;this.grassMesh=null;this.grassBlades=[];
    this.grassInvalidation={checks:0,skipped:0,rebuilds:0,selectedClumps:0,dependencyTiles:0};
    this.grassTime=0;this.grassFrameTime=0;this.grassWasCalm=true;
    this.grassGpuWind=typeof BABYLON.CustomMaterial==="function";
    this.grassWindMetrics={uniformTicks:0,positionUploads:0,attributeUploads:0};
    this.grassMaterial=this.grassGpuWind?new BABYLON.CustomMaterial("terrain-grass",scene):new BABYLON.StandardMaterial("terrain-grass",scene);
    if(this.grassGpuWind){
      this.grassWindClock=new BABYLON.Vector4(0,0,0,0);
      const m=this.grassMaterial;
      m.AddUniform("grassWindClock","vec4",this.grassWindClock);m.AddAttribute("grassWindBlade");
      m.Vertex_Definitions(`attribute vec2 grassWindBlade;`);
      m.onError=(_effect,errors)=>{this.grassGpuFailure=String(errors||"GRASS_SHADER_ERROR").slice(0,240);};
      m.Vertex_Before_PositionUpdated(`{
        float strength=grassWindClock.w;
        float wave=.52+.32*sin(grassWindClock.x*(1.5+strength*.46)+grassWindBlade.y)+.16*sin(grassWindClock.x*(3.1+max(0.0,strength-2.0)*.52)+grassWindBlade.y*2.0);
        float bend=grassWindBlade.x*min(.92,strength*.145)*wave;
        positionUpdated.xz+=grassWindClock.yz*bend;
      }`);
    }
    this.grassMaterial.diffuseColor=BABYLON.Color3.White();
    this.grassMaterial.specularColor=BABYLON.Color3.Black();
    this.grassMaterial.backFaceCulling=false;this.grassMaterial.twoSidedLighting=true;
    this.grassMaterial.maxSimultaneousLights=8;
    this.grassObserver=scene.onBeforeRenderObservable.add(()=>this.animateGrass(Math.min(.1,Math.max(0,scene.getEngine().getDeltaTime()/1000))));
    scene.onDisposeObservable.addOnce(()=>scene.onBeforeRenderObservable.remove(this.grassObserver));
  }

  makeSurfaceMaterial(){
    const material=new BABYLON.MixMaterial("terrain-surface",this.scene);
    this.detailTextures=["grass","soil","rock","sand"].map(kind=>this.makeDetailTexture(kind));
    this.detailTextures.forEach((texture,index)=>{material[`diffuseTexture${index+1}`]=texture;});
    material.mixTexture1=BABYLON.RawTexture.CreateRGBATexture(new Uint8Array([255,0,0,255]),1,1,this.scene,false,false,BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    // Scene uses three base lights, lightning, and bounded local fire lights.
    material.maxSimultaneousLights=8;
    material.diffuseColor=BABYLON.Color3.White();
    // Neutral detail is multiplied by existing wet/depth/fog vertex colours.
    material.specularColor=new BABYLON.Color3(.018,.018,.018);
    material.specularPower=7;
    // Geometry has deterministic winding and face normals now.
    material.backFaceCulling=true;
    material.twoSidedLighting=false;
    return material;
  }

  makeDetailTexture(kind){
    const size=128,pixels=new Uint8Array(size*size*4);
    const seed=Math.floor(hash01(kind)*4294967295);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size,v=y/size;
      // Periodic domain warping breaks up the underlying noise lattice while
      // keeping repeat edges seamless. No axis-aligned seams or sine stripes.
      const wx=textureNoise(u*4,v*4,4,seed^101)-.5;
      const wy=textureNoise(u*4,v*4,4,seed^307)-.5;
      const coarse=textureNoise(u*8+wx,v*8+wy,8,seed);
      const fine=textureNoise(u*32+wx,v*32+wy,32,seed^911);
      let detail;
      if(kind==="grass")detail=.85+.10*coarse+.025*fine;
      else if(kind==="soil")detail=.82+.13*coarse+.05*fine;
      else if(kind==="rock")detail=.86+.11*coarse+.025*fine;
      else if(kind==="cliff")detail=.79+.17*coarse+.055*fine;
      else detail=.89+.06*coarse+.025*fine;
      const value=Math.round(Math.max(0,Math.min(1,detail))*255),offset=(y*size+x)*4;
      pixels[offset]=pixels[offset+1]=pixels[offset+2]=value;pixels[offset+3]=255;
    }
    const texture=BABYLON.RawTexture.CreateRGBATexture(pixels,size,size,this.scene,true,false,BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
    texture.name=`terrain-detail-${kind}`;texture.wrapU=texture.wrapV=BABYLON.Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel=2;
    return texture;
  }

  // Grass is owned by this terrain renderer, but its exact dependency domain
  // is NOT the entire flooded 704-tile map. The clump budget and positions are
  // deterministic; only the selected grass tiles and the two-cell neighbourhood
  // sampled by the existing slope/shore/material resolver may change their
  // geometry, eligibility or tint. No thresholds or source geometry change.
  grassClumpCount(tile){
    const terrain=this.surfaceResolver.baseTerrainOf(tile);
    if(!["PLAIN","FOREST"].includes(terrain)||tile.core||tile.capturePoint||
      Number(tile.waterDepth||0)>.001||Number(tile.iceThickness||0)>.01||
      Number(tile.snowDepth||0)>.03||Number(tile.debrisMass||0)>.02||
      (tile.effects||[]).some(e=>e==="BURNING"||e==="FIRE_TORNADO"))return 0;
    return terrain==="FOREST"?5:3;
  }
  grassTileDependencies(tile){
    return [tile.x,tile.y,tile.terrain,tile.dryTerrain,tile.material,TerrainMaterial.bedSignature(tile),
      tile.elevation,tile.waterDepth,tile.waterSurfaceZ,tile.snowDepth,tile.iceThickness,tile.soilMoisture,
      tile.debrisMass,tile.river,tile.flowX,tile.flowY,tile.flowSpeed];
  }
  grassBroadInputKey(tiles){
    // This broad gate is conservative: the existing precise selected clump
    // signature still decides rebuilds if ANY eligible cell/dependency changes.
    return JSON.stringify([this.surfaceResolver.renderedSurfaceGeometryRevision,
      tiles.map(tile=>[this.grassClumpCount(tile),...this.grassTileDependencies(tile)])]);
  }
  grassInputs(tiles){
    const byKey=new Map(tiles.map(t=>[keyOf(t.x,t.y),t]));
    const candidates=[];
    for(const tile of tiles){
      const clumps=this.grassClumpCount(tile);
      for(let i=0;i<clumps;i++)candidates.push({tile,i,rank:textureNoise(tile.x*7+i,tile.y*7,8192,701)});
    }
    candidates.sort((a,b)=>a.rank-b.rank);
    const selected=candidates.slice(0,getSceneGraphicsProfile(this.scene).grassClumpBudget);
    const dependencies=new Set();
    for(const {tile} of selected){
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)
        dependencies.add(keyOf(tile.x+dx,tile.y+dy));
    }
    const inputs=[];
    for(const tile of tiles){
      if(!dependencies.has(keyOf(tile.x,tile.y)))continue;
      inputs.push(this.grassTileDependencies(tile));
    }
    // The published terrain geometry registry remains the sole root-height
    // authority. A new geometry publication always invalidates grass roots.
    const signature=JSON.stringify([selected.map(({tile,i})=>[tile.x,tile.y,i,this.surfaceResolver.getRenderedSurfaceGeometry(tile)?.revision??null]),inputs]);
    return{signature,selected,byKey,dependencyTiles:inputs.length};
  }

  // Interior finishes are presentation-only; keep the underlying grid,
  // published triangles, material rules and water geometry unchanged.
  syncPalaceFinish(state){
    const palace=state?.map?.id==="campaign_palace";
    if(palace&&!this.palaceFloorMaterial){
      const B=BABYLON, scene=this.scene;
      const floor=this.palaceFloorMaterial=new B.StandardMaterial("palace-stone-underlay",scene);
      floor.diffuseColor=B.Color3.FromHexString("#85818a");
      floor.emissiveColor=B.Color3.FromHexString("#292632");
      floor.specularColor=B.Color3.FromHexString("#121116");
      floor.maxSimultaneousLights=8;
      const WallMaterial=B.CustomMaterial||B.StandardMaterial;
      const wall=this.palaceFoundationMaterial=new WallMaterial("palace-ashlar-foundation",scene);
      wall.diffuseColor=B.Color3.FromHexString("#90878a");
      wall.emissiveColor=B.Color3.FromHexString("#232128");
      wall.specularColor=B.Color3.FromHexString("#0f0e13");
      wall.maxSimultaneousLights=8;wall.backFaceCulling=false;wall.twoSidedLighting=true;
      // Lay three stone courses per authored elevation step, alternating
      // the vertical joints; use world coordinates so the courses line up.
      const course=ELEVATION_HEIGHT/3, block=TILE_SIZE/2;
      wall.Fragment_Custom_Diffuse?.(`
        float row=vPositionW.y/${course.toFixed(6)};
        float along=abs(normalW.x)>abs(normalW.z)?vPositionW.z:vPositionW.x;
        float col=along/${block.toFixed(6)}+0.5*mod(floor(row),2.0);
        vec2 cell=fract(vec2(col,row));
        vec2 edge=min(cell,1.0-cell);
        float stone=smoothstep(0.009,0.021,edge.x)*smoothstep(0.018,0.048,edge.y);
        float tint=0.94+0.065*sin(dot(floor(vec2(col,row)),vec2(17.13,3.71)));
        baseColor.rgb*=mix(0.44,tint,stone);
      `);
    }
    for(const [name,interior,exterior] of [
      ["surface",this.palaceFloorMaterial,this.surfaceMaterial],
      ["cliffs",this.palaceFoundationMaterial,this.cliffMaterial]
    ]){
      const mesh=this.meshes.get(name);
      if(!mesh)continue;
      const material=palace?interior:exterior;
      if(mesh.material!==material)mesh.material=material;
      if(mesh.useVertexColors===palace)mesh.useVertexColors=!palace;
    }
  }

  syncGrass(state,tiles){
    if(state?.map?.id==="campaign_palace"){
      this.grassMesh?.setEnabled(false);
      this.grassSignature="";this.grassInputKey=null;this.grassBlades=[];
      this.grassInvalidation.selectedClumps=0;
      this.grassInvalidation.dependencyTiles=0;
      return;
    }
    this.grassWind=state?.presentation?.environment?.wind||{x:0,y:0,strength:0};
    this.grassInvalidation.checks++;
    const broadKey=this.grassBroadInputKey(tiles);
    if(this.grassInputKey===broadKey&&this.grassSignature){
      this.grassInvalidation.skipped++;this.grassInvalidation.fastSkips=(this.grassInvalidation.fastSkips||0)+1;return;
    }
    const {signature,selected,byKey,dependencyTiles}=this.grassInputs(tiles);
    this.grassInvalidation.selectedClumps=selected.length;
    this.grassInvalidation.dependencyTiles=dependencyTiles;
    if(signature===this.grassSignature){this.grassInputKey=broadKey;this.grassInvalidation.skipped++;return;}
    this.grassInvalidation.rebuilds++;
    this.grassBlades=[];
    if(!selected.length){
      this.grassMesh?.setEnabled(false);this.grassInputKey=broadKey;this.grassSignature=signature;
      return;
    }
    const positions=[],colors=[],indices=[];
    const variantCounts=[0,0,0],clumpsByTerrain={PLAIN:0,FOREST:0};
    for(const {tile,i,rank} of selected){
      const random=salt=>textureNoise(tile.x*13+i,tile.y*13,8192,salt);
      const ox=(random(173)-.5)*.78,oz=(random(397)-.5)*.78;
      // Leave the tile centre legible for units and small props.
      if(Math.hypot(ox,oz)<.18)continue;
      // Keep roots and their maximum wind bend back from wet neighbouring cells.
      const nearWater=[[1,0],[-1,0],[0,1],[0,-1]].some(([x,y])=>
        Number(byKey.get(keyOf(tile.x+x,tile.y+y))?.waterDepth||0)>.001&&ox*x+oz*y>.20);
      if(nearWater)continue;
      const shore=this.surfaceResolver.shoreContactAt(tile,byKey,ox,oz);
      if(random(1597)<shore*.65)continue;
      const terrain=this.surfaceResolver.baseTerrainOf(tile);
      const dryness=1-this.surfaceResolver.moistureAmount(tile);
      const tint=mixColor(this.surfaceResolver.surfaceColorAt(tile,byKey,ox,oz),
        [.58,.49,.23],dryness*(terrain==="FOREST"?.26:.46));
      clumpsByTerrain[terrain]++;
      for(let blade=0;blade<3;blade++){
        const variant=Math.min(2,Math.floor(random(1201+blade*53)*GRASS_PROFILES.length));
        const profile=GRASS_PROFILES[variant];
        variantCounts[variant]++;
        const angle=random(613+blade*41)*Math.PI*2;
        const dx=Math.cos(angle),dz=Math.sin(angle),width=profile.width+random(883+blade)*profile.widthRange;
        const height=(profile.height+random(991+blade)*profile.heightRange)*(1-shore*.18);
        // Bend in an independent direction, not along every blade's width axis.
        const curveAngle=random(1409+blade*37)*Math.PI*2;
        const curve=profile.curve*(.65+random(1481+blade)*.35);
        const bx=Math.cos(curveAngle)*curve,bz=Math.sin(curveAngle)*curve;
        const cx=(tile.x+ox)*TILE_SIZE+dx*.055,cz=(tile.y+oz)*TILE_SIZE+dz*.055;
        const rootY=(x,z)=>this.surfaceResolver.sampleRenderedHeight(tile,byKey,x/TILE_SIZE-tile.x,z/TILE_SIZE-tile.y)*ELEVATION_HEIGHT+.004;
        const cy=rootY(cx,cz),base=positions.length/3;
        const vertices=[
          [cx-dx*width,rootY(cx-dx*width,cz-dz*width),cz-dz*width],
          [cx+dx*width,rootY(cx+dx*width,cz+dz*width),cz+dz*width],
          [cx-dx*width*profile.waist+bx*.3,cy+height*profile.mid,cz-dz*width*profile.waist+bz*.3],
          [cx+dx*width*profile.waist+bx*.3,cy+height*profile.mid,cz+dz*width*profile.waist+bz*.3],
          [cx+bx,cy+height,cz+bz]
        ];
        for(let v=0;v<5;v++){
          positions.push(...vertices[v]);
          const shade=v<2?.67:v<4?.95:1.15;
          colors.push(Math.min(1,tint[0]*shade*.85),Math.min(1,tint[1]*shade*1.08),Math.min(1,tint[2]*shade*.75),1);
        }
        indices.push(base,base+2,base+1,base+1,base+2,base+3,base+2,base+4,base+3);
        this.grassBlades.push({base:base*3,height,phase:rank*Math.PI*2+blade*.7});
      }
    }
    if(!positions.length){
      this.grassMesh?.setEnabled(false);this.grassInputKey=broadKey;this.grassSignature=signature;
      return;
    }
    // One mesh owns the grass buffers for its entire lifetime. Seasonal and
    // flooding changes replace buffers on that mesh, not the scene object.
    const mesh=this.grassMesh||new BABYLON.Mesh("terrain-grass",this.scene);
    const data=new BABYLON.VertexData();
    data.positions=positions;data.indices=indices;data.colors=colors;
    data.normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,data.normals);
    const existingIndices=this.grassMesh?.getIndices?.()||[];
    const sameTopology=!!this.grassMesh&&mesh.getTotalVertices?.()===positions.length/3&&
      existingIndices.length===indices.length&&indices.every((index,i)=>existingIndices[i]===index);
    if(sameTopology){
      mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,positions,true,false);
      mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind,data.normals,false,false);
      mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,colors,false,false);
      this.updateCounts.grassBufferUpdates++;
    }else data.applyToMesh(mesh,true);
    if(this.grassMesh)this.updateCounts.grassMeshReuses++;
    if(this.grassGpuWind){
      const weights=new Float32Array(positions.length/3*2);
      for(const blade of this.grassBlades)for(let v=0;v<5;v++){
        const offset=(blade.base/3+v)*2;weights[offset]=blade.height*(v<2?0:v===4?1:.42);weights[offset+1]=blade.phase;
      }
      mesh.setVerticesData("grassWindBlade",weights,true,2);this.grassWindMetrics.attributeUploads++;
    }
    mesh.setEnabled(true);
    mesh.material=this.grassMaterial;mesh.useVertexColors=true;mesh.isPickable=false;mesh.receiveShadows=true;
    mesh.metadata={kind:"terrain-grass",visualOnly:true,bladeCount:this.grassBlades.length,variantCounts,clumpsByTerrain};
    // Wind cannot move a tip further than this padded bound. Roots stay fixed.
    const bounds=mesh.getBoundingInfo().boundingBox;
    mesh.setBoundingInfo(new BABYLON.BoundingInfo(bounds.minimum.subtract(new BABYLON.Vector3(.5,0,.5)),bounds.maximum.add(new BABYLON.Vector3(.5,0,.5))));
    this.grassMesh=mesh;this.grassRest=new Float32Array(positions);this.grassPositions=new Float32Array(positions);
    this.animateGrass(0,true);
    this.grassInputKey=broadKey;this.grassSignature=signature;
  }

  animateGrass(dt,force=false){
    if(this.grassGpuFailure&&this.grassGpuWind){
      this.grassGpuWind=false;this.grassWasCalm=false;
      const material=new BABYLON.StandardMaterial("terrain-grass-cpu",this.scene);
      material.diffuseColor=BABYLON.Color3.White();material.specularColor=BABYLON.Color3.Black();
      material.backFaceCulling=false;material.twoSidedLighting=true;material.maxSimultaneousLights=8;
      this.grassMaterial=material;
      if(this.grassMesh){this.grassMesh.material=material;this.grassMesh.removeVerticesData?.("grassWindBlade");}
      globalThis.CardTacticsDiagnostics?.push?.("GRASS_GPU_FALLBACK",{reason:this.grassGpuFailure});
    }
    this.grassTime+=dt;this.grassFrameTime+=dt;
    if(!this.grassMesh||this.grassMesh.isEnabled?.()===false||(!force&&this.grassFrameTime<1/30))return;
    this.grassFrameTime=0;
    const wind=this.grassWind||{},rawStrength=Math.max(0,Number(wind.strength||0)),strength=globalThis.EnvironmentEngine?.windVisualStrength?.(rawStrength)??Math.min(8,rawStrength);
    // Calm really is calm; do not invent wind in the presentation layer.
    if(!force&&strength===0&&this.grassWasCalm)return;
    this.grassWasCalm=strength===0;
    const length=Math.hypot(Number(wind.x||0),Number(wind.y||0))||1;
    const wx=Number(wind.x||0)/length,wz=Number(wind.y||0)/length;
    if(this.grassGpuWind){this.grassWindClock.set(this.grassTime,wx,wz,strength);this.grassWindMetrics.uniformTicks++;return;}
    const out=this.grassPositions,rest=this.grassRest;
    for(const blade of this.grassBlades){
      const wave=.52+.32*Math.sin(this.grassTime*(1.5+strength*.46)+blade.phase)+.16*Math.sin(this.grassTime*(3.1+Math.max(0,strength-2)*.52)+blade.phase*2);
      const bend=blade.height*Math.min(.92,strength*.145)*wave;
      for(let vertex=2;vertex<5;vertex++){
        const offset=blade.base+vertex*3,weight=vertex===4?1:.42;
        out[offset]=rest[offset]+wx*bend*weight;
        out[offset+2]=rest[offset+2]+wz*bend*weight;
      }
    }
    this.grassMesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,out,false,false);
    this.grassWindMetrics.positionUploads++;
  }

  syncMaterialMap(tiles,byKey){
    const materialEntries=tiles.map(tile=>[keyOf(tile.x,tile.y),[
      tile.x,tile.y,tile.terrain,tile.dryTerrain,tile.material,TerrainMaterial.bedSignature(tile),
      this.surfaceResolver.elevationOf(tile),Number(tile.waterDepth||0)>0?1:0
    ].join(":" )]);
    const nextMaterialInputs=new Map(materialEntries);
    const signature=materialEntries.map(entry=>entry[1]).join("|");
    if(signature===this.textureSignature)return;
    const minX=Math.min(...tiles.map(t=>Number(t.x))),minY=Math.min(...tiles.map(t=>Number(t.y)));
    const spanX=Math.max(...tiles.map(t=>Number(t.x)))-minX+1,spanY=Math.max(...tiles.map(t=>Number(t.y)))-minY+1;
    const width=spanX*4,height=spanY*4;
    const sameLayout=this.materialPixels?.length===width*height*4&&
      this.materialMapBounds?.minX===minX&&this.materialMapBounds?.minY===minY&&
      this.materialMapBounds?.spanX===spanX&&this.materialMapBounds?.spanY===spanY;
    const dirty=sameLayout?this.dirtyMaterialKeys(this.materialTileSignatures,nextMaterialInputs).affected:null;
    // CPU sampling only for affected material micro-regions; the existing
    // RawTexture remains the one authoritative GPU owner. Full texture upload
    // preserves Babylon WebGL compatibility and exact previous pixels.
    const pixels=sameLayout?this.materialPixels.slice():new Uint8Array(width*height*4);
    // One snapshot only: do not hold obsolete terrain tiles or bed materials.
    const baseWeights=isMobileGraphicsDevice()&&getSceneGraphicsProfile(this.scene).id==="performance"?new Map():null;
    let evaluated=0;
    for(let py=0;py<height;py++)for(let px=0;px<width;px++){
      const gx=minX-.5+(px+.5)/4,gy=minY-.5+(py+.5)/4;
      const key=keyOf(Math.round(gx),Math.round(gy));
      if(dirty&&!dirty.has(key))continue;
      const tile=byKey.get(key);
      const w=tile?this.surfaceResolver.materialWeightsAt(tile,byKey,gx-tile.x,gy-tile.y,baseWeights):[0,1,0,0];
      const offset=(py*width+px)*4,first=w[0]+w[1],firstThree=first+w[2];
      // MixMaterial's original sequential blend contract is unchanged.
      pixels[offset]=255;
      pixels[offset+1]=Math.round(255*(first>0?w[1]/first:0));
      pixels[offset+2]=Math.round(255*(firstThree>0?w[2]/firstThree:0));
      pixels[offset+3]=Math.round(255*(1-w[3]));
      evaluated++;
    }
    const pixelsChanged=!sameLayout||pixels.some((value,i)=>value!==this.materialPixels[i]);
    this.materialPixels=pixelsChanged?pixels:this.materialPixels;
    this.materialTileSignatures=nextMaterialInputs;
    this.materialMapBounds={minX,minY,spanX,spanY};
    this.colorInvalidationAudit.mixPixels=evaluated;
    const previous=this.surfaceMaterial.mixTexture1,dimensions=previous.getSize();
    if(dimensions.width===width&&dimensions.height===height){
      if(pixelsChanged)previous.update(pixels);
    }
    else{
      const texture=BABYLON.RawTexture.CreateRGBATexture(pixels,width,height,this.scene,false,false,BABYLON.Texture.BILINEAR_SAMPLINGMODE);
      texture.name="terrain-material-mix";texture.wrapU=texture.wrapV=BABYLON.Texture.CLAMP_ADDRESSMODE;
      this.surfaceMaterial.mixTexture1=texture;previous.dispose();
    }
    for(const texture of this.detailTextures){texture.uScale=spanX/2;texture.vScale=spanY/2;}
    this.textureBounds={minX:minX-.5,minY:minY-.5,spanX,spanY};
    this.textureSignature=signature;
  }

  makeCliffMaterial(){
    // Keep the StandardMaterial lighting model that the rest of the terrain uses,
    // then replace only its diffuse sampling with world-space triplanar projection.
    // Babylon's stock TriPlanarMaterial has no ambient term, which makes vertical
    // faces go nearly black under this scene's mostly downward lighting.
    const material=new BABYLON.CustomMaterial("terrain-cliffs",this.scene);
    this.cliffDetailTexture=this.makeDetailTexture("cliff");
    material.AddUniform("cliffTexture","sampler2D",this.cliffDetailTexture);
    material.AddUniform("cliffTileSize","float",TILE_SIZE*1.5);
    material.AddUniform("cliffElevationHeight","float",ELEVATION_HEIGHT);
    material.AddAttribute("cliffWaterContact");
    material.Vertex_Definitions("attribute vec2 cliffWaterContact; varying vec2 vCliffWaterContact;");
    material.Vertex_MainEnd("vCliffWaterContact=cliffWaterContact;");
    material.Fragment_Definitions("varying vec2 vCliffWaterContact;");
    material.Fragment_Custom_Diffuse(`
      vec3 cliffNormal=normalize(normalW);
      vec3 cliffWeights=abs(cliffNormal);
      cliffWeights*=cliffWeights;
      cliffWeights/=max(cliffWeights.x+cliffWeights.y+cliffWeights.z,0.0001);
      vec3 cliffX=texture2D(cliffTexture,vPositionW.zy/cliffTileSize).rgb;
      vec3 cliffY=texture2D(cliffTexture,vPositionW.xz/cliffTileSize).rgb;
      vec3 cliffZ=texture2D(cliffTexture,vPositionW.xy/cliffTileSize).rgb;
      vec3 cliffDetail=cliffX*cliffWeights.x+cliffY*cliffWeights.y+cliffZ*cliffWeights.z;

      // Continuous world-height strata: the same layer wraps around corners,
      // including the wet/dry wall split. Reuse the three existing samples for
      // irregularity instead of adding texture reads or per-frame CPU work.
      float cliffHeight=vPositionW.y/cliffElevationHeight;
      float cliffWarp=(cliffDetail.r-0.88)*3.0;
      float cliffLayer=0.5+0.5*sin(cliffHeight*4.1+cliffWarp);
      float cliffStrata=smoothstep(0.18,0.82,cliffLayer);
      vec3 cliffLayerTint=mix(vec3(0.94,0.95,0.97),vec3(1.04,1.02,0.98),cliffStrata);
      float cliffHeightTone=mix(0.97,1.04,smoothstep(-1.0,8.0,cliffHeight));

      // A subtle mineral tone on sloping facets, not baked directional light.
      // abs keeps front/back faces identical under two-sided lighting.
      float cliffSlope=smoothstep(0.04,0.65,abs(cliffNormal.y));
      vec3 cliffSlopeTint=mix(vec3(1.0),vec3(1.035,1.025,0.985),cliffSlope);
      // Multiply the existing palette so wet bands and fog remain authoritative.
      baseColor.rgb*=cliffDetail*cliffLayerTint*cliffHeightTone*cliffSlopeTint;

      // Actual adjacent water level, in world units, on the existing wall mesh.
      // A soft damp strip and a narrow darker waterline; no overlay geometry.
      float cliffWaterDelta=(vPositionW.y-vCliffWaterContact.x)/cliffElevationHeight;
      float cliffDamp=(1.0-smoothstep(-0.06,0.24,cliffWaterDelta))*vCliffWaterContact.y;
      float cliffWaterline=(1.0-smoothstep(0.025,0.13,abs(cliffWaterDelta)))*vCliffWaterContact.y;
      baseColor.rgb*=mix(vec3(1.0),vec3(0.72,0.82,0.84),cliffDamp);
      baseColor.rgb*=1.0-0.10*cliffWaterline;
    `);
    material.maxSimultaneousLights=8;
    material.diffuseColor=BABYLON.Color3.White();
    material.ambientColor=new BABYLON.Color3(.32,.32,.32);
    material.specularColor=new BABYLON.Color3(.012,.012,.012);
    material.specularPower=5;
    // Cliff quads may expose either winding around rugged rims/aprons. Standard
    // two-sided lighting flips the normal for back faces before the same triplanar
    // and scene-lighting path is evaluated, without duplicating geometry.
    material.backFaceCulling=false;
    material.twoSidedLighting=true;
    return material;
  }

  disposeMeshes(){
    this.grassMesh?.dispose();this.grassMesh=null;this.grassBlades=[];this.grassSignature="";this.grassInputKey=null;
    this.surfaceResolver.clearRenderedSurfaceGeometry();
    this.surfaceResolver.clearRenderedCliffGeometry();
    this.landformFragments.surface.clear();this.landformFragments.cliffs.clear();
    for(const mesh of this.meshes.values())mesh.dispose();
    this.meshes.clear();
    this.signatureValue="";
    this.surfaceGeometrySignature="";
    this.cliffGeometrySignature="";
    this.surfaceColorBindings=[];
    this.cliffColorBindings=[];
    this.surfaceColors=null;
    this.cliffColors=null;
    this.cliffWaterData=null;
    this.textureSignature="";
    this.colorTileSignatures.clear();
    this.materialTileSignatures.clear();
    this.materialPixels=null;
    this.materialMapBounds=null;
  }

  tileColorSignature(tile){
    return [tile.x,tile.y,String(tile.terrain||""),String(tile.dryTerrain||""),
      String(tile.material||""),TerrainMaterial.bedSignature(tile),Number(tile.soilCapacity??0),Math.max(0,Number(tile.waterDepth||0)),
      this.surfaceResolver.waterSurfaceOf(tile),
      Math.max(0,Number(tile.soilMoisture||0)),tile.fogged?1:0,tile.basalt?1:0,tile.volcanicFacies??""].join(":");
  }

  // Rendering samples neighbouring tiles for shore/mud/biome blending. The
  // two-cell halo is conservative; unchanged bindings are never recomputed.
  dirtyMaterialKeys(previous,next,halo=2){
    const changed=new Set();
    for(const [key,value] of next)if(previous.get(key)!==value)changed.add(key);
    for(const key of previous.keys())if(!next.has(key))changed.add(key);
    const affected=new Set();
    for(const key of changed){
      const [x,y]=key.split(",").map(Number);
      for(let dy=-halo;dy<=halo;dy++)for(let dx=-halo;dx<=halo;dx++)
        affected.add(keyOf(x+dx,y+dy));
    }
    return{changed,affected};
  }

  signature(tiles){
    return tiles.map(tile=>this.tileColorSignature(tile)).sort().join("|");
  }


  geometrySignature(tiles){
    // Height sampling and cliff silhouettes depend on the grid and elevations,
    // not terrain colour, moisture or visibility. Sort both data and signatures
    // so presentation tile reordering cannot misalign cached colour bindings.
    return `${this.surfaceResolver.maxVisualSlopeDelta}|${tiles.some(t=>t.basalt)?VOLCANO.geology.basementDepth:0}|`+tiles.map(tile=>[
      tile.x,tile.y,this.surfaceResolver.elevationOf(tile)
    ].join(":")).join("|");
  }

  updateSurfaceColors(byKey,dirty=null){
    let updated=0;
    // Shared edge samples are deterministic within this snapshot only.
    // Do not retain any tile or moisture value across publications.
    const edgeColors=new Map();
    for(const binding of this.surfaceColorBindings){
      if(dirty&&!dirty.has(binding.key))continue;
      updated++;
      const tile=byKey.get(binding.key),fog=tile.fogged?.62:1;
      const colors=binding.samples.map(sample=>shade(
        this.surfaceResolver.surfaceColorAt(tile,byKey,sample.ox,sample.oz,edgeColors),
        fog*elevationShade(sample.height)
      ));
      for(const vertex of binding.vertices){
        const color=colors[vertex.sample],factor=vertex.lightFactor,i=vertex.offset;
        this.surfaceColors[i]=Math.max(0,Math.min(1,color[0]*factor));
        this.surfaceColors[i+1]=Math.max(0,Math.min(1,color[1]*factor));
        this.surfaceColors[i+2]=Math.max(0,Math.min(1,color[2]*factor));
        this.surfaceColors[i+3]=1;
      }
    }
    if(updated)this.meshes.get("surface").updateVerticesData(BABYLON.VertexBuffer.ColorKind,this.surfaceColors);
    this.colorInvalidationAudit.surfaceBindings=updated;
  }

  cliffPalette(tile,neighbor,dir,byKey,drop){
    const fog=tile.fogged?.62:1;
    // Cliff geometry exposes the rock substrate below the topsoil. Use the
    // existing rock palette; the upper surface keeps its own soil/forest color.
    // Actual adjacent water contact still drives the shared wet-wall shader.
    const facies=tile.basalt?(VOLCANIC_FACIES[tile.volcanicFacies]??VOLCANIC_FACIES.BASALT):null;
    const exposedRock=facies?.cliff??VISUAL_TERRAIN_COLORS.HIGH_GROUND;
    const wallColor=shade(exposedRock,Math.max(.76,.86-Math.min(.08,drop*.015))*fog);
    const bankWaterDepth=Math.max(this.surfaceResolver.waterDepthOf(tile),this.surfaceResolver.waterDepthOf(neighbor));
    const wetWallFactor=Math.max(0,Math.min(1,bankWaterDepth/.65));
    return{
      wallColor,wetWallFactor,
      basementRock:shade([.25,.21,.24],fog), bakedTuff:shade([.47,.30,.23],fog),
      ancientBasalt:shade([.32,.28,.32],fog),
      // Preserve the existing two-band geometry; the shader now locates wet
      // colour using water height instead of painting the bottom 46% uniformly.
      wetWallColor:[...wallColor]
    };
  }

  updateCliffColors(byKey,dirty=null){
    if(!this.meshes.has("cliffs"))return;
    let updated=0;
    for(const binding of this.cliffColorBindings){
      if(dirty&&!dirty.has(binding.key))continue;
      updated++;
      const tile=byKey.get(binding.key);
      const neighbor=this.surfaceResolver.tileAt(byKey,tile.x+binding.dir.dx,tile.y+binding.dir.dy);
      const palette=this.cliffPalette(tile,neighbor,binding.dir,byKey,binding.drop);
      const contact=this.surfaceResolver.cliffWaterContact(tile,neighbor);
      for(const range of binding.ranges){
        const color=palette[range.kind],level=contact.level*ELEVATION_HEIGHT;
        for(let i=range.start;i<range.end;i+=4){
          this.cliffColors[i]=color[0];
          this.cliffColors[i+1]=color[1];
          this.cliffColors[i+2]=color[2];
          this.cliffColors[i+3]=1;
          this.cliffWaterData[i/2]=level;
          this.cliffWaterData[i/2+1]=contact.strength;
        }
      }
    }
    if(updated){
      this.meshes.get("cliffs").updateVerticesData(BABYLON.VertexBuffer.ColorKind,this.cliffColors);
      this.meshes.get("cliffs").updateVerticesData("cliffWaterContact",this.cliffWaterData);
    }
    this.colorInvalidationAudit.cliffBindings=updated;
  }


  pushFace(out,a,b,c,colors){
    const oriented=orientUp(a,b,c);
    if(!oriented)return false;

    const points=[oriented.a,oriented.b,oriented.c];
    const sourceColors=oriented.b===b
      ?colors
      :[colors[0],colors[2],colors[1]];
    // Flat normals keep the low-poly geometry readable, while vertex colours are
    // allowed to interpolate across the face. That gives material transitions room
    // to blend without turning every 3x3 micro-region into another hard tile.
    const n=oriented.normal;
    const sunDot=Math.max(0,n.x*.49+n.y*.82+n.z*.29);
    const lightFactor=.94+sunDot*.06;
    const base=out.positions.length/3;

    points.forEach((point,index)=>{
      const color=shade(sourceColors[index],lightFactor);
      out.positions.push(point.x,point.y,point.z);
      out.normals.push(n.x,n.y,n.z);
      const bounds=this.textureBounds;
      out.uvs.push((point.x/TILE_SIZE-bounds.minX)/bounds.spanX,(point.z/TILE_SIZE-bounds.minY)/bounds.spanY);
      out.binding.vertices.push({sample:point.sample,offset:out.colors.length,lightFactor});
      out.colors.push(color[0],color[1],color[2],1);
    });
    out.indices.push(base,base+1,base+2);
    return true;
  }

  landformTileKey(tile,byKey,boundaryBase){
    const inputs=[];
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const other=byKey.get(keyOf(tile.x+dx,tile.y+dy));
      inputs.push(other?this.surfaceResolver.elevationOf(other):null);
    }
    const boundary=DIRS.some(d=>!byKey.has(keyOf(tile.x+d.dx,tile.y+d.dy)));
    return JSON.stringify([this.surfaceResolver.maxVisualSlopeDelta,boundary?boundaryBase:null,boundary&&tile.basalt===true,this.textureBounds,inputs]);
  }

  // Keep the same fragment order and double-precision CPU values. Allocate
  // exact merged lengths once instead of growing large boxed-number arrays
  // for every changed tile. Binding offsets use the same canonical ordering.
  mergeLandformFragments(fragments,kind){
    const names=["positions","normals","colors",kind==="surface"?"uvs":"waterContacts","indices"];
    const sizes=Object.fromEntries(names.map(name=>[name,0]));
    for(const fragment of fragments.values())for(const name of names)sizes[name]+=fragment.out[name].length;
    const target=Object.fromEntries(names.map(name=>[name,new Array(sizes[name])]));
    const offsets=Object.fromEntries(names.map(name=>[name,0]));
    for(const fragment of fragments.values())this.appendLandformFragment(target,fragment,kind,offsets);
    return target;
  }

  appendLandformFragment(target,fragment,kind,offsets){
    const vertex=offsets.positions/3,color=offsets.colors;
    for(const name of ["positions","normals","colors",kind==="surface"?"uvs":"waterContacts"]){
      const values=fragment.out[name],offset=offsets[name];
      for(let i=0;i<values.length;i++)target[name][offset+i]=values[i];
      offsets[name]+=values.length;
    }
    for(const i of fragment.out.indices)target.indices[offsets.indices++]=vertex+i;
    if(kind==="surface"){
      const b=fragment.binding;
      if(fragment.bindingOffset!==color||!fragment.committedBinding){
        fragment.bindingOffset=color;fragment.committedBinding={...b,vertices:b.vertices.map(v=>({...v,offset:v.offset+color}))};
      }
      this.surfaceColorBindings.push(fragment.committedBinding);
    }else{
      if(fragment.bindingOffset!==color||!fragment.committedBindings){
        fragment.bindingOffset=color;fragment.committedBindings=fragment.bindings.map(b=>({...b,ranges:b.ranges.map(r=>({...r,start:r.start+color,end:r.end+color}))}));
      }
      this.cliffColorBindings.push(...fragment.committedBindings);
    }
  }

  recolorLandformFragment(fragment,tile,byKey,kind){
    if(kind==="surface"){
      const b=fragment.binding,fog=tile.fogged?.62:1;
      const colors=b.samples.map(sample=>shade(this.surfaceResolver.surfaceColorAt(tile,byKey,sample.ox,sample.oz),fog*elevationShade(sample.height)));
      for(const v of b.vertices){const c=shade(colors[v.sample],v.lightFactor);for(let i=0;i<3;i++)fragment.out.colors[v.offset+i]=c[i];}
    }else for(const b of fragment.bindings){
      const neighbor=this.surfaceResolver.tileAt(byKey,tile.x+b.dir.dx,tile.y+b.dir.dy);
      const palette=this.cliffPalette(tile,neighbor,b.dir,byKey,b.drop),contact=this.surfaceResolver.cliffWaterContact(tile,neighbor);
      for(const r of b.ranges)for(let i=r.start;i<r.end;i+=4){
        const c=palette[r.kind];for(let j=0;j<3;j++)fragment.out.colors[i+j]=c[j];
        fragment.out.waterContacts[i/2]=contact.level*ELEVATION_HEIGHT;fragment.out.waterContacts[i/2+1]=contact.strength;
      }
    }
  }

  landformColorKey(tile,colorInputs){
    const values=[];for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)
      values.push(colorInputs.get(keyOf(tile.x+x,tile.y+y))??null);
    return JSON.stringify(values);
  }

  // Compare the complete CPU payload, not a rounded position hash. An
  // unchanged buffer keeps its original recovery data and Babylon owner.
  sameLandformBuffer(mesh,kind,values){
    const previous=mesh.getVerticesData?.(kind);
    if(!previous||previous.length!==values.length)return false;
    for(let i=0;i<values.length;i++){
      if(previous[i]!==values[i])return false;
    }
    return true;
  }

  commitLandformMesh(mesh,previousMesh,out,kind){
    const data=new BABYLON.VertexData();
    data.positions=out.positions;data.indices=out.indices;data.normals=out.normals;
    if(kind==="surface")data.uvs=out.uvs;
    const indices=previousMesh?.getIndices?.();
    const same=!!indices&&indices.length===out.indices.length&&previousMesh.getTotalVertices?.()===out.positions.length/3&&out.indices.every((v,i)=>indices[i]===v);
    if(same){
      // Keep the index buffer and existing mesh owner. Position/normal data
      // stay CPU-readable for Babylon bounds, lights and diagnostics.
      if(!this.sameLandformBuffer(mesh,BABYLON.VertexBuffer.PositionKind,out.positions))
        mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,out.positions,true,false);
      if(!this.sameLandformBuffer(mesh,BABYLON.VertexBuffer.NormalKind,out.normals))
        mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind,out.normals,false,false);
      if(kind==="surface"){
        const before=mesh.getVerticesData?.(BABYLON.VertexBuffer.UVKind);
        if(!before||before.length!==out.uvs.length||out.uvs.some((v,i)=>Math.fround(v)!==Math.fround(before[i])))
          mesh.updateVerticesData(BABYLON.VertexBuffer.UVKind,out.uvs,false,false);
      }
      this.landformWork.topologyReused++;
    }else{data.applyToMesh(mesh,true);this.landformWork.topologyUploads++;}
    return same;
  }

  buildSurface(tiles,byKey,previousMesh=null){
    this.surfaceResolver.clearRenderedSurfaceGeometry();
    this.surfaceColorBindings=[];
    this.updateCounts.surfaceBuilds++;
    let out;const previous=this.landformFragments.surface,next=new Map();
    const colorInputs=new Map(tiles.map(t=>[keyOf(t.x,t.y),this.tileColorSignature(t)]));
    const minElevation=tiles.length?Math.min(...tiles.map(tile=>this.surfaceResolver.elevationOf(tile))):0;
    const boundaryBase=minElevation-this.surfaceResolver.maxVisualSlopeDelta-.75-(tiles.some(t=>t.basalt)?VOLCANO.geology.basementDepth:0);
    let skippedDegenerate=0;
    let minNormalY=1;
    let ruggedSurfaceEdges=0;

    let currentTileTriangles=null;
    const addFace=(a,b,c,colors)=>{
      const beforeNormals=out.normals.length,beforePositions=out.positions.length;
      const ok=this.pushFace(out,a,b,c,colors);
      if(!ok){skippedDegenerate++;return;}
      for(let n=beforeNormals+1;n<out.normals.length;n+=3){
        minNormalY=Math.min(minNormalY,out.normals[n]);
      }
      if(currentTileTriangles){
        const p=out.positions.slice(beforePositions,beforePositions+9);
        currentTileTriangles.push([
          {x:p[0],y:p[1],z:p[2]},
          {x:p[3],y:p[4],z:p[5]},
          {x:p[6],y:p[7],z:p[8]}
        ]);
      }
    };

    for(const tile of tiles){
      const key=keyOf(tile.x,tile.y),geometryKey=this.landformTileKey(tile,byKey,boundaryBase),colorKey=this.landformColorKey(tile,colorInputs);
      let fragment=previous.get(key);
      if(fragment?.geometryKey===geometryKey){
        if(fragment.colorKey!==colorKey)this.recolorLandformFragment(fragment,tile,byKey,"surface");
        fragment.colorKey=colorKey;next.set(key,fragment);
        this.surfaceResolver.renderedSurfaceGeometry.set(key,fragment.published);
        ruggedSurfaceEdges+=fragment.ruggedSurfaceEdges;skippedDegenerate+=fragment.skippedDegenerate;minNormalY=Math.min(minNormalY,fragment.minNormalY);
        this.landformWork.surfaceReused++;continue;
      }
      out={positions:[],indices:[],normals:[],colors:[],uvs:[]};
      const edgeStart=ruggedSurfaceEdges,skipStart=skippedDegenerate;
      currentTileTriangles=[];
      const fog=tile.fogged?.62:1;
      // The surface consumes only the canonical 4x4 render patch. Computing
      // resolveTile() here would also construct nine unused micro-region
      // snapshots and their neighbourhood colour/height calculations.
      const patch=this.surfaceResolver.patchGrid(tile,byKey);
      const samples=patch.flat();
      out.binding={key:keyOf(tile.x,tile.y),samples,vertices:[]};
      const grid=patch.map((row,rowIndex)=>row.map((sample,colIndex)=>({
        point:{
          sample:rowIndex*4+colIndex,
          x:sample.x,
          y:sample.height*ELEVATION_HEIGHT,
          z:sample.z
        },
        color:shade(sample.color,fog*elevationShade(sample.height))
      })));

      // 4x4 shared samples describe nine visual micro-regions. They are still one
      // gameplay tile and all triangles are appended to the same terrain mesh.
      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const nw=grid[row][col],ne=grid[row][col+1];
        const sw=grid[row+1][col],se=grid[row+1][col+1];
        const alternate=(Number(tile.x)+Number(tile.y)+row+col)&1;
        if(alternate===0){
          addFace(nw.point,ne.point,se.point,[nw.color,ne.color,se.color]);
          addFace(nw.point,se.point,sw.point,[nw.color,se.color,sw.color]);
        }else{
          addFace(nw.point,ne.point,sw.point,[nw.color,ne.color,sw.color]);
          addFace(ne.point,se.point,sw.point,[ne.color,se.color,sw.color]);
        }
      }

      // A rugged cliff's upper shoulder belongs to the terrain surface, not the
      // cliff material. Extend the same surface mesh from the authored grid edge
      // to the visible rugged boundary, so there is no second-material cap pasted
      // over the square tile edge.
      for(const dir of DIRS){
        const neighbor=this.surfaceResolver.tileAt(byKey,tile.x+dir.dx,tile.y+dir.dy);
        const lower=neighbor?this.surfaceResolver.elevationOf(neighbor):boundaryBase;
        if(this.surfaceResolver.elevationOf(tile)-lower<=this.surfaceResolver.maxVisualSlopeDelta)continue;

        const edge=dir.id==="N"?grid[0]
          :dir.id==="E"?grid.map(row=>row[3])
          :dir.id==="S"?[...grid[3]].reverse()
          :[...grid].reverse().map(row=>row[0]);
        const rough=this.cliffRoughPolyline(tile,dir);
        const roughTop=rough.map((point,index)=>{
          const source=edge[index];
          const sourceSample=samples[source.point.sample];
          const sample=samples.length;
          samples.push({
            ox:point.x/TILE_SIZE-Number(tile.x),
            oz:point.z/TILE_SIZE-Number(tile.y),
            height:Number(sourceSample.height),
            color:sourceSample.color
          });
          return{
            point:{sample,x:point.x,y:source.point.y,z:point.z},
            color:source.color
          };
        });

        for(let i=0;i<roughTop.length-1;i++){
          const a=edge[i],b=edge[i+1],ra=roughTop[i],rb=roughTop[i+1];
          addFace(a.point,b.point,rb.point,[a.color,b.color,rb.color]);
          addFace(a.point,rb.point,ra.point,[a.color,rb.color,ra.color]);
        }
        ruggedSurfaceEdges++;
      }
      const published=this.surfaceResolver.registerRenderedSurfaceGeometry(tile,{triangles:currentTileTriangles});
      let localMinNormalY=1;for(let i=1;i<out.normals.length;i+=3)localMinNormalY=Math.min(localMinNormalY,out.normals[i]);
      fragment={geometryKey,colorKey,out,binding:out.binding,published,ruggedSurfaceEdges:ruggedSurfaceEdges-edgeStart,skippedDegenerate:skippedDegenerate-skipStart,minNormalY:localMinNormalY};
      next.set(key,fragment);this.landformWork.surfaceRebuilt++;
    }
    this.landformFragments.surface=next;out=this.mergeLandformFragments(next,"surface");
    currentTileTriangles=null;

    const mesh=previousMesh||new BABYLON.Mesh("terrain-surface",this.scene);
    const same=this.commitLandformMesh(mesh,previousMesh,out,"surface");
    this.surfaceColors=new Float32Array(out.colors);
    if(same){
      if(!this.sameLandformBuffer(mesh,BABYLON.VertexBuffer.ColorKind,this.surfaceColors))
        mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,this.surfaceColors,false,false);
    }else mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind,this.surfaceColors,true);

    mesh.material=this.surfaceMaterial;
    mesh.useVertexColors=true;
    mesh.isPickable=false;
    mesh.receiveShadows=true;
    mesh.metadata={
      kind:"terrain-surface",
      tileCount:tiles.length,
      polygonal:true,
      flatShaded:true,
      explicitFaceNormals:true,
      waterbedDepthTint:true,
      visualSurfaceResolver:true,
      microRegionsPerTile:9,
      microRegionGeometry:true,
      vertexColorTransitions:true,
      submergedBedIsolation:true,
      baseTrianglesPerTile:18,
      ruggedSurfaceExtensions:true,
      ruggedSurfaceEdges,
      renderedSurfaceGeometryRegistered:true,
      skippedDegenerate,
      minNormalY
    };
    return mesh;
  }

  cliffEdgePoints(tile,dir){
    return this.surfaceResolver.cliffEdgePoints(tile,dir).map(point=>[point.x,point.z]);
  }

  cliffSurfaceEdgeSamples(tile,dir,byKey){
    return this.surfaceResolver.cliffSurfaceEdgeSamples(tile,dir,byKey).map(sample=>({
      x:sample.x,z:sample.z,y:sample.height*ELEVATION_HEIGHT
    }));
  }

  cliffRoughPolyline(tile,dir){
    return this.surfaceResolver.cliffRoughPolyline(tile,dir);
  }


  pushCliffTriangle(out,a,b,c,color){
    const geometric=faceNormal(a,b,c);
    if(!geometric)return false;

    // Match Babylon's front-face winding: the lighting normal is opposite the
    // right-handed cross-product used by faceNormal(). The cliff custom material
    // uses these normals for both Standard lighting and triplanar blending.
    const normal={
      x:-geometric.x,
      y:-geometric.y,
      z:-geometric.z
    };

    const base=out.positions.length/3;
    for(const point of [a,b,c]){
      out.positions.push(point.x,point.y,point.z);
      out.normals.push(normal.x,normal.y,normal.z);
      out.colors.push(color[0],color[1],color[2],1);
      out.waterContacts.push(out.waterContact.level*ELEVATION_HEIGHT,out.waterContact.strength);
    }
    out.indices.push(base,base+1,base+2);
    return true;
  }

  pushCliffQuad(out,a,b,c,d,color){
    const start=out.colors.length;
    this.pushCliffTriangle(out,a,b,c,color);
    this.pushCliffTriangle(out,a,c,d,color);
    const kind=Object.keys(out.palette).find(key=>out.palette[key]===color);
    out.binding.ranges.push({start,end:out.colors.length,kind});
  }

  buildCliffs(tiles,byKey,previousMesh=null){
    this.surfaceResolver.clearRenderedCliffGeometry();
    this.cliffColorBindings=[];
    this.cliffColors=null;
    this.cliffWaterData=null;
    this.updateCounts.cliffBuilds++;
    let out;const previous=this.landformFragments.cliffs,next=new Map();
    const colorInputs=new Map(tiles.map(t=>[keyOf(t.x,t.y),this.tileColorSignature(t)]));
    // One region per authored cliff edge. This is geometry metadata for the
    // existing spatial light allocator, not another mesh or lighting pass.
    const lightRegions=[];
    const minElevation=tiles.length?Math.min(...tiles.map(tile=>this.surfaceResolver.elevationOf(tile))):0;
    const boundaryBase=minElevation-this.surfaceResolver.maxVisualSlopeDelta-.75-(tiles.some(t=>t.basalt)?VOLCANO.geology.basementDepth:0);
    const EH=ELEVATION_HEIGHT;

    // The gameplay grid remains the rule boundary, while rendering uses the same
    // rugged polyline as the surface extension above. Cliff geometry begins at
    // that shared visible edge and runs downward only; it no longer owns a top
    // cap or a lower apron laid over either terrain surface.

    let ruggedEdges=0;
    for(const tile of tiles){
      const key=keyOf(tile.x,tile.y),geometryKey=this.landformTileKey(tile,byKey,boundaryBase),colorKey=this.landformColorKey(tile,colorInputs);
      let fragment=previous.get(key);
      if(fragment?.geometryKey===geometryKey){
        if(fragment.colorKey!==colorKey)this.recolorLandformFragment(fragment,tile,byKey,"cliffs");
        fragment.colorKey=colorKey;next.set(key,fragment);
        for(const published of fragment.published)this.surfaceResolver.renderedCliffGeometry.set(published.key,published);
        lightRegions.push(...fragment.lightRegions);ruggedEdges+=fragment.published.length;
        this.landformWork.cliffReused++;continue;
      }
      out={positions:[],indices:[],normals:[],colors:[],waterContacts:[]};
      const bindings=[],published=[],regionStart=lightRegions.length;
      const top=this.surfaceResolver.elevationOf(tile);
      for(const dir of DIRS){
        const neighbor=this.surfaceResolver.tileAt(byKey,tile.x+dir.dx,tile.y+dir.dy);
        const lower=neighbor?this.surfaceResolver.elevationOf(neighbor):boundaryBase;
        const drop=top-lower;
        if(drop<=this.surfaceResolver.maxVisualSlopeDelta)continue;

        // Upper shoulder ends at the rugged lip, while the rock face ends at
        // the neighbouring lower surface's EXISTING edge. No additional apron.
        const topEdge=this.cliffSurfaceEdgeSamples(tile,dir,byKey);

        const rough=this.cliffRoughPolyline(tile,dir);
        // The lower ground is already built from its own 4x4 patch. A cliff
        // must terminate at those ACTUAL edge vertices, not at a rugged X/Z
        // extrapolated from the upper lip. Opposite edges have reverse winding.
        const lowEdge=neighbor?this.cliffSurfaceEdgeSamples(neighbor,{dx:-dir.dx,dy:-dir.dy},byKey).reverse():null;
        out.palette=this.cliffPalette(tile,neighbor,dir,byKey,drop);
        out.waterContact=this.surfaceResolver.cliffWaterContact(tile,neighbor);
        const {wallColor}=out.palette;
        out.binding={key:keyOf(tile.x,tile.y),dir,drop,ranges:[]};
        bindings.push(out.binding);

        // Build the exact rows once. These are the coordinates actually submitted
        // to the cliff mesh and therefore the only valid visual contract for water.
        const wallLip=[],wallFoot=[];
        for(let i=0;i<rough.length;i++){
          const point=rough[i],topY=topEdge[i].y;
          const bottom=lowEdge?.[i];
          const bottomY=bottom?Number(bottom.y):lower*EH;
          const t=i/Math.max(1,rough.length-1);
          wallLip.push({x:point.x,y:topY,z:point.z,t});
          wallFoot.push({x:bottom?Number(bottom.x):point.x,y:bottomY,z:bottom?Number(bottom.z):point.z,t});
        }
        const wallSegments=[];
        const faceStart=out.positions.length;
        for(let i=0;i<rough.length-1;i++){
          const a=wallLip[i],b=wallLip[i+1],af=wallFoot[i],bf=wallFoot[i+1];
          const aTop=a.y,bTop=b.y,aBot=af.y,bBot=bf.y;
          const tx=b.x-a.x,tz=b.z-a.z,length=Math.hypot(tx,tz)||1;
          let nx=tz/length,nz=-tx/length;
          if(nx*dir.dx+nz*dir.dy<0){nx=-nx;nz=-nz;}
          const actualFaces=[];
          wallSegments.push({
            topA:{x:a.x,y:aTop,z:a.z},topB:{x:b.x,y:bTop,z:b.z},
            bottomA:{x:af.x,y:aBot,z:af.z},bottomB:{x:bf.x,y:bBot,z:bf.z},
            normal:{x:nx,z:nz},faces:actualFaces
          });
          // Store the actual triangles SUBMITTED to the rock mesh, including its
          // wet-wall split and diagonal. The waterfall must not reconstruct a
          // different surface from only lip/foot and smoothed normals.
          const emitRegisteredWallQuad=(pa,pb,pc,pd,color,bottomV,topV)=>{
            const start=out.positions.length;
            this.pushCliffQuad(out,pa,pb,pc,pd,color);
            const tags=[[0,bottomV],[1,bottomV],[1,topV],
                        [0,bottomV],[1,topV],[0,topV]];
            for(let offset=start;offset+8<out.positions.length;offset+=9){
              const startTag=(offset-start)/3;
              actualFaces.push({vertices:[0,1,2].map(j=>({
                x:out.positions[offset+j*3],y:out.positions[offset+j*3+1],z:out.positions[offset+j*3+2],
                u:tags[startTag+j][0],v:tags[startTag+j][1]
              }))});
            }
          };

          // Water-contact cliffs use the same geometry, but the lower rock band
          // becomes damp instead of keeping a grass-derived wall colour all the way
          // down to the waterline.
          // The shader already evaluates the wet waterline against the
          // actual world Y supplied through cliffWaterContact. One actual
          // rock quad is sufficient in BOTH wet and dry states: no redundant
          // middle row, topology change, or extra shadow triangles.
          if(!neighbor&&tile.basalt){
            // The board's exposed cross-section. These are fixed world-height
            // layers so bands continue around corners and across tile seams.
            const rows=[[aBot,bBot]],colors=[];
            const floor=boundaryBase*EH;
            for(const [fraction,tint] of [[.38,"basementRock"],[.55,"bakedTuff"],[.83,"ancientBasalt"]]){
              const level=floor+VOLCANO.geology.basementDepth*fraction*EH;
              if(level<Math.min(aTop,bTop)){rows.push([level,level]);colors.push(out.palette[tint]);}
            }
            rows.push([aTop,bTop]);colors.push(wallColor);
            for(let row=0;row<colors.length;row++){
              const [ya,yb]=rows[row],[ta,tb]=rows[row+1];
              emitRegisteredWallQuad({x:af.x,y:ya,z:af.z},{x:bf.x,y:yb,z:bf.z},
                {x:b.x,y:tb,z:b.z},{x:a.x,y:ta,z:a.z},
                colors[row],1-(ya-aBot)/(aTop-aBot),1-(ta-aBot)/(aTop-aBot));
            }
          }else{
            emitRegisteredWallQuad(
              {x:af.x,y:aBot,z:af.z},{x:bf.x,y:bBot,z:bf.z},
              {x:b.x,y:bTop,z:b.z},{x:a.x,y:aTop,z:a.z},wallColor,1,0);
          }

        }
        const pointNormal=index=>{
          const adjacent=[];
          if(index>0)adjacent.push(wallSegments[index-1]?.normal);
          if(index<wallSegments.length)adjacent.push(wallSegments[index]?.normal);
          const nx=adjacent.reduce((sum,n)=>sum+Number(n?.x||0),0),nz=adjacent.reduce((sum,n)=>sum+Number(n?.z||0),0),length=Math.hypot(nx,nz)||1;
          return{x:nx/length,z:nz/length};
        };
        for(let i=0;i<wallLip.length;i++){
          wallLip[i].normal=pointNormal(i);wallFoot[i].normal=pointNormal(i);
        }
        // Exact submitted wall bounds, shared with the standard Babylon light
        // membership allocator. Calculate once when the cliff geometry changes.
        if(out.positions.length>faceStart){
          let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
          for(let offset=faceStart;offset<out.positions.length;offset+=3){
            const x=out.positions[offset],y=out.positions[offset+1],z=out.positions[offset+2];
            minX=Math.min(minX,x);minY=Math.min(minY,y);minZ=Math.min(minZ,z);
            maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);maxZ=Math.max(maxZ,z);
          }
          const cx=(minX+maxX)/2,cy=(minY+maxY)/2,cz=(minZ+maxZ)/2;
          lightRegions.push({x:cx,y:cy,z:cz,
            radius:Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)/2,
            tileX:Number(tile.x),tileY:Number(tile.y),
            neighborX:neighbor?Number(neighbor.x):null,neighborY:neighbor?Number(neighbor.y):null,
            outwardX:dir.dx,outwardZ:dir.dy});
        }
        published.push(this.surfaceResolver.registerRenderedCliffGeometry(tile,dir,{
          lip:wallLip,foot:wallFoot,segments:wallSegments,outward:{x:dir.dx,z:dir.dy},drop
        }));
        ruggedEdges++;
      }
      fragment={geometryKey,colorKey,out,bindings,published,lightRegions:lightRegions.slice(regionStart)};
      next.set(key,fragment);this.landformWork.cliffRebuilt++;
    }
    this.landformFragments.cliffs=next;out=this.mergeLandformFragments(next,"cliffs");

    if(!out.positions.length)return null;
    const mesh=previousMesh||new BABYLON.Mesh("terrain-cliffs",this.scene);
    const same=this.commitLandformMesh(mesh,previousMesh,out,"cliffs");
    this.cliffColors=new Float32Array(out.colors);
    this.cliffWaterData=new Float32Array(out.waterContacts);
    if(same){
      if(!this.sameLandformBuffer(mesh,BABYLON.VertexBuffer.ColorKind,this.cliffColors))
        mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,this.cliffColors,false,false);
      if(!this.sameLandformBuffer(mesh,"cliffWaterContact",this.cliffWaterData))
        mesh.updateVerticesData("cliffWaterContact",this.cliffWaterData,false,false);
    }
    else{mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind,this.cliffColors,true);mesh.setVerticesData("cliffWaterContact",this.cliffWaterData,true,2);}

    mesh.material=this.cliffMaterial;
    mesh.useVertexColors=true;
    mesh.isPickable=false;
    mesh.receiveShadows=true;
    mesh.metadata={
      kind:"terrain-cliffs",
      polygonal:true,
      explicitFaceNormals:true,
      surfaceMatchedEdges:true,
      ruggedNaturalWalls:true,
      erosionCap:false,
      lowerApronOverlay:false,
      ruggedEdges,
      sharedRuggedSurfaceBoundary:true,
      lowerSurfaceMatchedWall:true,
      renderedCliffFaceGeometryRegistered:true,
      sceneLightingPrimary:true,
      reducedBakedLighting:true,
      cliffTextureProjection:"triplanar-world-normal-blend",
      cliffHeightStrata:true,
      cliffSlopeTint:true,
      cliffTextureWorldSize:TILE_SIZE*1.5,
      cliffEdgeSegments:CLIFF_EDGE_SEGMENTS,
      cliffLightRegions:lightRegions
    };
    return mesh;
  }

  sync(state){
    const tiles=[...tilesOf(state)].sort((a,b)=>Number(a.y)-Number(b.y)||Number(a.x)-Number(b.x));
    if(!tiles.length){this.disposeMeshes();return;}
    this.colorInvalidationAudit.changedTiles=0;
    this.colorInvalidationAudit.affectedTiles=0;
    this.colorInvalidationAudit.surfaceBindings=0;
    this.colorInvalidationAudit.cliffBindings=0;
    this.colorInvalidationAudit.mixPixels=0;
    const colorInputs=new Map(tiles.map(tile=>[keyOf(tile.x,tile.y),this.tileColorSignature(tile)]));
    const signature=[...colorInputs.values()].sort().join("|");
    const geometry=this.geometrySignature(tiles);
    if(signature===this.signatureValue&&geometry===this.surfaceGeometrySignature){
      this.syncPalaceFinish(state);
      this.syncGrass(state,tiles);
      return;
    }

    const byKey=new Map(tiles.map(tile=>[keyOf(tile.x,tile.y),tile]));
    const invalidation=this.dirtyMaterialKeys(this.colorTileSignatures,colorInputs);
    this.colorInvalidationAudit.changedTiles=invalidation.changed.size;
    this.colorInvalidationAudit.affectedTiles=tiles.filter(tile=>
      invalidation.affected.has(keyOf(tile.x,tile.y))).length;
    this.syncMaterialMap(tiles,byKey);
    // Cliff topology follows published elevations alone. Wet/dry state
    // changes shader water contact and rock tint, never triangulation.
    const cliffGeometry=geometry;
    const rebuildSurface=geometry!==this.surfaceGeometrySignature;
    const rebuildCliffs=cliffGeometry!==this.cliffGeometrySignature;
    if(rebuildSurface){
      const previousSurface=this.meshes.get("surface");
      this.meshes.set("surface",this.buildSurface(tiles,byKey,previousSurface));
      if(previousSurface)this.updateCounts.surfaceMeshReuses++;
      this.surfaceGeometrySignature=geometry;
    }else this.updateSurfaceColors(byKey,invalidation.affected);

    if(rebuildCliffs){
      const previousCliffs=this.meshes.get("cliffs");
      const cliffs=this.buildCliffs(tiles,byKey,previousCliffs);
      if(cliffs&&previousCliffs)this.updateCounts.cliffMeshReuses++;
      if(!cliffs&&previousCliffs){previousCliffs.dispose();this.meshes.delete("cliffs");}
      if(cliffs)this.meshes.set("cliffs",cliffs);
      this.cliffGeometrySignature=cliffGeometry;
    }else this.updateCliffColors(byKey,invalidation.affected);

    if(!rebuildSurface||!rebuildCliffs)this.updateCounts.colorUpdates++;
    this.signatureValue=signature;
    this.colorTileSignatures=colorInputs;
    this.syncPalaceFinish(state);
    // Grass roots sample TerrainRenderer's exact published triangles, so this
    // must follow surface/cliff publication, not precede it.
    this.syncGrass(state,tiles);
  }

  diagnostics(){
    const surface=this.meshes.get("surface");
    return{
      meshes:this.meshes.size,
      updates:{...this.updateCounts},
      landformWork:{...this.landformWork},
      materialInvalidation:{...this.colorInvalidationAudit},
      surfaceMaterial:surface?.material===this.palaceFloorMaterial?"PalaceStone":"MixMaterial",
      cliffMaterial:"CustomMaterial(StandardLighting+TriPlanar)",
      detailTextureSize:128,
      grassBlades:this.grassBlades.length,
      grassClumpLimit:896,
      grassInvalidation:{...this.grassInvalidation},
      grassAnimationHz:30,grassWind:{...this.grassWindMetrics,gpuAvailable:this.grassGpuWind,gpuFailure:this.grassGpuFailure??null},
      materialMixSize:this.surfaceMaterial.mixTexture1.getSize(),
      polygonalSurface:true,
      tileBoxes:false,
      permanentGridLines:false,
      flatShaded:true,
      explicitFaceNormals:true,
      waterbedDepthTint:true,
      submergedBedIsolation:true,
      naturalMaterialTransitions:true,
      microRegionGeometry:true,
      vertexColorTransitions:true,
      wetCliffBands:true,
      shorelineHeightAware:true,
      cliffWaterlineFollowsWaterLevel:true,
      cliffTextureProjection:"triplanar-world-normal-blend",
      cliffHeightStrata:true,
      cliffSlopeTint:true,
      cliffTextureWorldSize:TILE_SIZE*1.5,
      reliefLighting:true,
      ruggedNaturalCliffs:true,
      sharedCliffEdgeProfile:true,
      cliffSurfaceEdgeMatched:true,
      surfaceOwnsRuggedCliffRim:true,
      cliffApronOverlay:false,
      cliffBottomMatchesRenderedLowerSurface:true,
      visualSurfaceResolver:this.surfaceResolver.diagnostics(),
      skippedDegenerate:surface?.metadata?.skippedDegenerate??null,
      minNormalY:surface?.metadata?.minNormalY??null
    };
  }
}
