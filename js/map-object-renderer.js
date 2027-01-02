import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT,SURFACE_RENDER_ORDER } from "./coordinate-system.js";
import { VisualSurfaceResolver } from "./visual-surface-resolver.js";
import { getSceneGraphicsProfile,isMobileGraphicsDevice } from "./graphics-profile.js";
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
// The canonical row batch tracks which of its vertex buffers actually changed.
// Mesh membership and lighting still belong solely to staticBatches.
const BATCH_POSITION=1,BATCH_NORMAL=2,BATCH_COLOR=4;
const BATCH_ALL=BATCH_POSITION|BATCH_NORMAL|BATCH_COLOR;

// Compare the actual CPU source values; never quantize them for cache hits.
// The complete source array is retained by Babylon for context restoration.
function samePropValues(a,b){
  if(!a||a.length!==b.length)return false;
  for(let i=0;i<b.length;i++)if(a[i]!==b[i])return false;
  return true;
}
function updatePropBuffer(mesh,kind,values,updateExtends=false){
  const prior=mesh.getVerticesData(kind),buffer=mesh.getVertexBuffer?.(kind);
  if(buffer&&samePropValues(prior,values))return false;
  if(buffer?.isUpdatable?.()===true&&prior?.length===values.length)
    mesh.updateVerticesData(kind,values,updateExtends,false);
  else mesh.setVerticesData(kind,values,true);
  return true;
}

// Offline photo-derived low-frequency colour grain from Poly Haven CC0 bark and rock.
// CPU-only 2x256 samples; same baked vertex colour buffer / static row batches.
const AUTHORED_PROP_BARK=Object.freeze([106,53,64,74,90,143,159,223,149,181,186,143,149,175,159,112,90,42,58,101,117,175,202,191,122,207,202,127,122,159,159,37,80,122,74,112,143,165,202,191,175,175,196,170,122,138,122,85,96,48,69,117,154,175,196,202,175,165,170,154,154,154,96,112,74,58,58,112,143,154,181,186,154,154,202,138,149,154,159,138,85,96,80,69,85,133,117,154,181,186,191,143,127,133,149,117,85,53,58,64,80,149,106,143,159,196,181,138,154,154,154,106,69,106,64,58,90,143,138,149,186,207,196,127,143,138,175,106,74,64,64,64,74,112,175,154,175,186,186,127,143,149,154,96,42,27,69,37,101,127,138,138,181,207,181,138,133,133,149,106,11,32,53,53,101,96,122,165,165,186,133,159,143,170,154,101,0,21,80,48,90,165,175,165,170,181,127,133,165,165,133,74,0,69,74,64,85,138,143,175,181,186,175,117,154,127,138,64,37,85,69,58,64,85,117,165,196,191,170,138,143,170,133,74,64,101,64,48,117,127,80,159,165,181,175,159,149,170,149,42,106,74,42,64,101,143,122,202,165,202,212,154,143,149,149,117]);
const AUTHORED_PROP_ROCK=Object.freeze([136,153,136,136,162,179,162,145,145,102,85,85,145,170,213,221,60,111,136,136,153,162,170,187,153,162,162,145,170,196,230,128,85,102,102,94,102,111,196,145,60,170,187,145,187,221,247,170,153,145,111,102,145,128,162,187,187,238,136,145,136,128,196,179,153,128,94,119,102,111,111,111,153,204,170,213,145,119,145,170,255,230,145,94,94,111,102,119,111,128,85,94,162,153,230,213,153,170,111,94,102,128,94,85,153,179,128,128,136,145,187,111,111,136,136,128,102,111,111,119,145,136,153,128,111,68,9,60,136,179,153,136,77,102,111,119,94,102,77,102,77,77,68,119,102,102,102,102,94,111,119,136,145,68,102,111,77,60,77,102,128,68,94,77,102,119,102,128,94,60,60,51,34,111,111,94,136,94,77,128,111,128,128,145,179,119,85,94,102,136,162,196,102,85,102,119,102,119,136,153,162,128,85,60,94,136,153,170,102,119,145,119,94,102,102,77,85,9,94,94,85,128,119,94,68,128,102,111,153,94,94,77,94,221,204,162,94,119,111,204,77,119,94,77,162,179,136,128,111,170,230,204,162,102,145,213]);
function propGrain(table,u,v){
  const x=Math.floor(u*16)&15,y=Math.floor(v*16)&15;
  return table[y*16+x]/255;
}
// Blender-authored bounded geometry: three broadleaf lobes, branched trunk, Poly Haven rock_09 CC0 scan LOD.
const ART_CANOPY={"positions":[-0.3,0.98,0.08,0.04057,1.23428,-0.19738,-0.44311,1.23428,-0.33839,-0.72038,1.23428,0.08,-0.41669,1.23428,0.49839,0.03962,1.23428,0.35738,-0.15689,1.64572,-0.33839,-0.64057,1.64572,-0.19738,-0.63962,1.64572,0.35738,-0.18331,1.64572,0.49839,0.12038,1.64572,0.08,-0.3,1.9,0.08,0.33,1.08,0.1,0.64544,1.32875,-0.11737,0.18536,1.32875,-0.23765,-0.13906,1.32875,0.1,0.19994,1.32875,0.43765,0.64492,1.32875,0.31737,0.47464,1.73125,-0.29652,0.01456,1.73125,-0.1539,0.01508,1.73125,0.3539,0.46006,1.73125,0.49652,0.79906,1.73125,0.1,0.33,1.98,0.1,0.02,1.43,-0.12,0.3454,1.66217,-0.34718,-0.11762,1.66217,-0.49966,-0.47194,1.66217,-0.12,-0.12931,1.66217,0.25966,0.34583,1.66217,0.10718,0.15762,2.03783,-0.56905,-0.3054,2.03783,-0.39025,-0.30583,2.03783,0.15025,0.16931,2.03783,0.32905,0.51194,2.03783,-0.12,0.02,2.27,-0.12],"indices":[0,1,2,1,0,5,0,2,3,0,3,4,0,4,5,1,5,10,2,1,6,3,2,7,4,3,8,5,4,9,1,10,6,2,6,7,3,7,8,4,8,9,5,9,10,6,10,11,7,6,11,8,7,11,9,8,11,10,9,11,12,13,14,13,12,17,12,14,15,12,15,16,12,16,17,13,17,22,14,13,18,15,14,19,16,15,20,17,16,21,13,22,18,14,18,19,15,19,20,16,20,21,17,21,22,18,22,23,19,18,23,20,19,23,21,20,23,22,21,23,24,25,26,25,24,29,24,26,27,24,27,28,24,28,29,25,29,34,26,25,30,27,26,31,28,27,32,29,28,33,25,34,30,26,30,31,27,31,32,28,32,33,29,33,34,30,34,35,31,30,35,32,31,35,33,32,35,34,33,35]};
const ART_TRUNK={"positions":[-0.13998,0.00211,0.0,-0.04328,-0.00095,-0.13314,0.11323,-0.0027,-0.08228,0.11326,-0.00071,0.08228,-0.04323,0.00226,0.13314,-0.03999,1.66098,-0.02,0.0049,1.65956,-0.08181,0.07757,1.65875,-0.0582,0.07759,1.65967,0.0182,0.00493,1.66105,0.04181,-0.06911,0.59892,0.0,0.04777,0.65009,-0.07345,0.05134,0.641,0.07345,-0.36188,1.45355,0.06,-0.3,1.48063,0.02111,-0.29811,1.47582,0.09889,-0.04303,0.89158,0.02,0.06183,0.85028,-0.04461,0.05619,0.83813,0.08461,0.31372,1.57684,0.1,0.36964,1.55482,0.06554,0.36664,1.54834,0.13446],"indices":[0,1,5,1,6,5,1,2,6,2,7,6,2,3,7,3,8,7,3,4,8,4,9,8,4,0,9,0,5,9,0,2,1,5,6,7,0,3,2,5,7,8,0,4,3,5,8,9,10,11,13,11,14,13,11,12,14,12,15,14,12,10,15,10,13,15,16,17,19,17,20,19,17,18,20,18,21,20,18,16,21,16,19,21]};
const ART_ROCK={"positions":[-0.17467,0.57,-0.36716,-0.61,-0.21997,0.51365,-0.39717,-0.53543,-0.71,-0.61,-0.21997,0.51365,-0.0102,-0.49908,0.69054,-0.39717,-0.53543,-0.71,-0.17467,0.57,-0.36716,-0.45999,0.32343,0.53331,-0.61,-0.21997,0.51365,0.25584,-0.1332,0.71,-0.0102,-0.49908,0.69054,-0.45999,0.32343,0.53331,-0.0102,-0.49908,0.69054,-0.61,-0.21997,0.51365,-0.45999,0.32343,0.53331,-0.0102,-0.49908,0.69054,0.41886,-0.53626,0.43771,-0.39717,-0.53543,-0.71,-0.45999,0.32343,0.53331,0.37376,0.20067,0.60884,0.25584,-0.1332,0.71,0.41886,-0.53626,0.43771,0.08698,-0.57,-0.62385,-0.39717,-0.53543,-0.71,0.40376,-0.55987,-0.36847,0.08698,-0.57,-0.62385,0.41886,-0.53626,0.43771,0.25584,-0.1332,0.71,0.41886,-0.53626,0.43771,-0.0102,-0.49908,0.69054,0.08698,-0.57,-0.62385,-0.17467,0.57,-0.36716,-0.39717,-0.53543,-0.71,-0.45999,0.32343,0.53331,0.61,0.31922,0.20002,0.37376,0.20067,0.60884,0.61,0.31922,0.20002,0.40376,-0.55987,-0.36847,0.41886,-0.53626,0.43771,-0.17467,0.57,-0.36716,0.61,0.31922,0.20002,-0.45999,0.32343,0.53331,0.61,0.31922,0.20002,0.41886,-0.53626,0.43771,0.37376,0.20067,0.60884,0.41886,-0.53626,0.43771,0.25584,-0.1332,0.71,0.37376,0.20067,0.60884,0.61,0.31922,0.20002,0.54962,0.18748,-0.16462,0.40376,-0.55987,-0.36847,0.08698,-0.57,-0.62385,0.54962,0.18748,-0.16462,-0.17467,0.57,-0.36716,0.54962,0.18748,-0.16462,0.61,0.31922,0.20002,-0.17467,0.57,-0.36716,0.40376,-0.55987,-0.36847,0.54962,0.18748,-0.16462,0.08698,-0.57,-0.62385],"indices":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59]};
function authoredPropMesh(name,geometry,scene){
  const mesh=new BABYLON.Mesh(name,scene),positions=geometry.positions.slice(),indices=geometry.indices.slice(),normals=[];
  BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  const data=new BABYLON.VertexData();Object.assign(data,{positions,indices,normals});data.applyToMesh(mesh,true);return mesh;
}
const tileKey=(x,y)=>`${x},${y}`;
function canonicalType(object){return globalThis.EnvironmentObjectEngine?.normalizeType?.(object?.type)||String(object?.type||"").toUpperCase();}
function groundY(tile){return Number(tile?.elevation||0)*ELEVATION_HEIGHT;}
function objectY(tile,object){
  if(!tile)return 0;
  if(object.floatOnWater===true&&tile.waterSurfaceZ!=null)return Number(tile.waterSurfaceZ)*ELEVATION_HEIGHT;
  return groundY(tile);
}
function hash01(value){
  const text=String(value||"");let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
  return(h>>>0)/4294967295;
}
function mixColor(a,b,t){const amount=clamp(Number(t||0),0,1);return a.map((v,i)=>clamp(v+(b[i]-v)*amount,0,1));}

export class MapObjectRenderer{
  constructor(scene,terrainRenderer=null){
    this.scene=scene;
    this.nodes=new Map();
    this.passageMeshes=new Map();
    this.passageRockMaterial=null;
    // The original per-object meshes remain editable geometry sources for
    // terrain, snow tint, damage and wind; static faces render as shared
    // world-space batches rather than one draw call per original mesh.
    this.staticBatches=new Map();
    // The SAME world-space batch owner now also tracks animated foliage.
    // Individual leaves retain their original per-object sway buffers on CPU,
    // but draw and cast shadows through one updatable mesh per existing row,
    // opacity and physical-light membership instead of one GPU mesh each.
    this.batchedSwayMembers=new Map();
    this.staticBatchStats={groups:0,sourceMeshes:0,drawCallsAvoided:0,rebuilds:0,refreshed:0,
      windSwayGroups:0,windSwaySources:0};
    // Consume the terrain renderer's published geometry, matching WaterRenderer.
    // Standalone previews may still use a private resolver as a fallback.
    this.surfaceResolver=terrainRenderer?.surfaceResolver||new VisualSurfaceResolver();
    this.materials={
      trunk:this.mat("prop-trunk",new BABYLON.Color3(.28,.17,.09)),
      deadTrunk:this.mat("prop-dead-trunk",new BABYLON.Color3(.25,.23,.20)),
      foliage:this.mat("prop-foliage",new BABYLON.Color3(.18,.38,.10)),
      bush:this.mat("prop-bush",new BABYLON.Color3(.13,.39,.18)),
      rock:this.mat("prop-rock",new BABYLON.Color3(.48,.45,.40)),
      rubble:this.mat("prop-rubble",new BABYLON.Color3(.34,.33,.31)),
      spring:this.mat("prop-spring",new BABYLON.Color3(.13,.50,.62)),
      generic:this.mat("prop-generic",new BABYLON.Color3(.38,.34,.28))
    };
    this.surfaceMaterial=this.mat("prop-vertex-surface",BABYLON.Color3.White());
    this.gpuWindMaterial=this.makeGpuWindMaterial();
    // One shared emissive material for all four pieces, not one light per tile.
    this.holyWingWallMaterial=new BABYLON.StandardMaterial('holy-wing-wall',this.scene);
    this.holyWingWallMaterial.diffuseColor=new BABYLON.Color3(1,.88,.50);
    this.holyWingWallMaterial.emissiveColor=new BABYLON.Color3(.78,.65,.26);
    this.holyWingWallMaterial.alpha=.64;
    this.holyWingWallMaterial.backFaceCulling=false;
    this.holyWingWallMaterial.disableLighting=true;
    this.surfaceMaterial.specularColor=new BABYLON.Color3(.025,.025,.025);
    this.vegetationTime=0;this.vegetationFrameTime=0;this.vegetationWasCalm=true;this.vegetationWind=null;
    this.windBatchMetrics={positionUploads:0,boundsResolves:0,animatedGroups:0,
      directPositionUploads:0,fallbackPositionUploads:0,
      deferredSourceVertexWrites:0,sourcePoseSynchronizations:0,gpuGroups:0,gpuUniformTicks:0,gpuAttributeUploads:0};
    // Stage 12J: keep a direct registry of the few meshes that actually sway.
    // The old loop walked every map object and rebuilt an inverse world matrix
    // for every tree/bush at 30 Hz even though those transforms only change on sync.
    this.vegetationSways=new Set();
    this.vegetationObserver=scene.onBeforeRenderObservable.add(()=>this.updateVegetationWind(Math.min(.1,Math.max(0,scene.getEngine().getDeltaTime()/1000))));
    scene.onDisposeObservable.addOnce(()=>scene.onBeforeRenderObservable.remove(this.vegetationObserver));
  }

  makeGpuWindMaterial(){
    // A custom vertex program without the same shadow-depth deformation is not
    // safe. Fall back to the original CPU path when either API is unavailable.
    if(typeof BABYLON.CustomMaterial!=="function"||typeof BABYLON.ShadowDepthWrapper!=="function")return null;
    const material=new BABYLON.CustomMaterial("prop-vertex-wind",this.scene);
    this.gpuWindClock=new BABYLON.Vector4(0,0,0,0);
    material.diffuseColor=BABYLON.Color3.White();material.specularColor=new BABYLON.Color3(.025,.025,.025);
    material.AddUniform("propWindClock","vec4",this.gpuWindClock);
    for(const name of ["propWindLocal","propWindX","propWindZ"])material.AddAttribute(name);
    material.Vertex_Definitions(`attribute vec4 propWindLocal; attribute vec4 propWindX; attribute vec4 propWindZ;`);
    material.Vertex_Before_PositionUpdated(`{
      vec2 localWind=vec2(dot(propWindLocal.xy,propWindClock.yz),dot(propWindLocal.zw,propWindClock.yz));
      float localLength=length(localWind);
      if(localLength>0.0)localWind/=localLength;
      float strength=propWindClock.w;
      float primary=.58+.30*sin(propWindClock.x*(propWindZ.w+strength*.16)+propWindX.w);
      float gust=.12*sin(propWindClock.x*(3.4+strength*.22)+propWindX.w*1.73);
      positionUpdated.xyz+=strength*max(.18,primary+gust)*(propWindX.xyz*localWind.x+propWindZ.xyz*localWind.y);
    }`);
    material.shadowDepthWrapper=new BABYLON.ShadowDepthWrapper(material,this.scene);
    material.onError=(_effect,errors)=>{this.gpuWindCompileFailure=String(errors||"WIND_SHADER_ERROR").slice(0,240);};
    return material;
  }

  writeGpuWindMember(batch,member){
    if(!batch.windAttributes)return;
    const sway=member.mesh.metadata?.leafSway,m=member.worldMatrix;
    if(!sway||!m)return;
    const basis=sway.localWindBasis||{xx:1,xz:0,zx:0,zz:1};
    const {local,x,z}=batch.windAttributes;
    for(let i=0;i<member.count;i++){
      const o=(member.offset+i)*4,w=Number(sway.weights[i]||0)*Number(sway.amplitude??.022);
      local.set([basis.xx,basis.xz,basis.zx,basis.zz],o);
      x.set([m[0]*w,m[1]*w,m[2]*w,sway.phase],o);
      z.set([m[8]*w,m[9]*w,m[10]*w,sway.speed??1.9],o);
    }
  }

  uploadGpuWindAttributes(batch){
    if(!batch.windAttributes)return;
    for(const [kind,data] of [["propWindLocal",batch.windAttributes.local],["propWindX",batch.windAttributes.x],["propWindZ",batch.windAttributes.z]]){
      if(batch.mesh.getVertexBuffer?.(kind))batch.mesh.updateVerticesData(kind,data,false,false);
      else batch.mesh.setVerticesData(kind,data,true,4);
      this.windBatchMetrics.gpuAttributeUploads++;
    }
  }

  mat(name,color){const material=new BABYLON.StandardMaterial(name,this.scene);material.diffuseColor=color;material.specularColor=BABYLON.Color3.Black();return material;}
  setNodeVisibility(node,value){node.getChildMeshes?.().forEach(mesh=>mesh.visibility=value);}
  root(object){const root=new BABYLON.TransformNode(`map-object-${object.id}`,this.scene);root.metadata={kind:"map-object",objectId:object.id,objectType:canonicalType(object)};return root;}
  mesh(root,mesh,material){mesh.parent=root;mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;return mesh;}
  markMaterial(mesh,role){mesh.metadata={...(mesh.metadata||{}),visualMaterialRole:role};return mesh;}

  createTree(object,dead=false){
    const root=this.root(object),seed=hash01(object.id),trunkMat=dead?this.materials.deadTrunk:this.materials.trunk;
    const pine=!dead&&hash01(object.id+":tree-species")<.45;
    const trunk=this.markMaterial(this.mesh(root,(dead||pine)?BABYLON.MeshBuilder.CreateCylinder(`tree-trunk-${object.id}`,{height:1.25,diameter:.24,tessellation:7},this.scene):authoredPropMesh(`tree-trunk-${object.id}`,ART_TRUNK,this.scene),trunkMat),dead?"dead-wood":"live-bark");
    trunk.position.y=(dead||pine)?.625:0;
    if(!dead){
      let canopy;
      if(pine){
        const positions=[],indices=[],segments=7;
        let randomState=Math.floor(seed*4294967295);
        const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
        // Overlapping, asymmetric foliage tiers retain the existing tree footprint
        // and height. All tiers share one mesh rather than adding draw calls.
        for(let tier=0;tier<3;tier++){
          const base=positions.length/3,bottom=.81+tier*.32,height=.70-tier*.025;
          const radius=.58-tier*.13,angle=tier*1.1+random()*.4;
          const cx=(random()-.5)*.13,cz=(random()-.5)*.13;
          const sizes=Array.from({length:segments},()=>.84+random()*.25);
          for(let ring=0;ring<2;ring++)for(let i=0;i<segments;i++){
            const a=angle+i/segments*Math.PI*2,r=radius*sizes[i]*(ring?.62:1);
            positions.push(cx+Math.cos(a)*r,bottom+ring*height*.48+(random()-.5)*.055,cz+Math.sin(a)*r);
          }
          const tip=positions.length/3;positions.push(cx+.035,bottom+height,cz-.025);
          const centre=positions.length/3;positions.push(cx,bottom,cz);
          for(let i=0;i<segments;i++){
            const next=(i+1)%segments,a=base+i,b=base+next,c=base+segments+i,d=base+segments+next;
            indices.push(a,b,c,b,d,c,c,d,tip,centre,b,a);
          }
        }
        const normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,normals);
        canopy=this.mesh(root,new BABYLON.Mesh(`tree-canopy-${object.id}`,this.scene),this.materials.foliage);
        const data=new BABYLON.VertexData();Object.assign(data,{positions,indices,normals});data.applyToMesh(canopy,true);
        canopy.convertToFlatShadedMesh();
      }else{
        canopy=this.mesh(root,authoredPropMesh(`tree-canopy-${object.id}`,ART_CANOPY,this.scene),this.materials.foliage);
        // Subtle deterministic per-tree silhouette variation with no topology change.
        const positions=canopy.getVerticesData(BABYLON.VertexBuffer.PositionKind);
        for(let i=0;i<positions.length;i+=3){
          positions[i]*=.92+seed*.18;positions[i+2]*=1.08-seed*.14;
          positions[i+1]=1.20+(positions[i+1]-1.20)*(.96+seed*.08);
        }
        const normals=[];BABYLON.VertexData.ComputeNormals(positions,canopy.getIndices(),normals);
        canopy.updateVerticesData(BABYLON.VertexBuffer.PositionKind,positions,true,false);
        canopy.updateVerticesData(BABYLON.VertexBuffer.NormalKind,normals);
        canopy.convertToFlatShadedMesh();
      }
      const rest=new Float32Array(canopy.getVerticesData(BABYLON.VertexBuffer.PositionKind));
      const weights=Array.from({length:rest.length/3},(_,i)=>Math.pow(clamp((rest[i*3+1]-1)/1.2,0,1),1.5));
      canopy.metadata={leafSway:{rest,positions:new Float32Array(rest),weights,phase:seed*Math.PI*2,amplitude:.04,speed:1.25},visualMaterialRole:"foliage",treeSpecies:pine?"pine":"broadleaf"};
      const bounds=canopy.getBoundingInfo().boundingBox;
      canopy.setBoundingInfo(new BABYLON.BoundingInfo(bounds.minimum.subtract(new BABYLON.Vector3(.42,0,.42)),bounds.maximum.add(new BABYLON.Vector3(.42,0,.42))));
    }else{
      for(let i=0;i<2;i++){
        const branch=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`dead-branch-${object.id}-${i}`,{height:.62,diameter:.08,tessellation:6},this.scene),trunkMat),"dead-wood");
        branch.position.set((i?-.16:.16),1.05,0);branch.rotation.z=(i?-.7:.7);
      }
    }
    root.rotation.y=seed*Math.PI*2;root.scaling.setAll(.88+seed*.18);return root;
  }

  createStump(object){
    const root=this.root(object),stump=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`stump-${object.id}`,{height:.34,diameter:.48,tessellation:8},this.scene),this.materials.trunk),"cut-wood");
    stump.position.y=.17;root.rotation.y=hash01(object.id)*Math.PI*2;return root;
  }

  createLog(object){
    const root=this.root(object),log=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`log-${object.id}`,{height:1.05,diameter:.30,tessellation:8},this.scene),this.materials.trunk),"cut-wood");
    log.rotation.z=Math.PI/2;log.position.y=.18;root.rotation.y=hash01(object.id)*Math.PI*2;return root;
  }

  createBush(object){
    const root=this.root(object),positions=[],indices=[],weights=[],scrub=object.visualStyle==="VOLCANIC_SCRUB";
    // Broad pointed leaves around woody shoots distinguish shrubs from grass.
    // One leaf mesh and one merged stem mesh replace the three rounded blobs.
    let seed=Math.floor(hash01(object.id)*4294967295);
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const stems=[],fruit=[];
    for(let shoot=0;shoot<(scrub?5:7);shoot++){
      const angle=shoot*2.399+random()*(scrub?.75:.4);
      const radius=shoot===0?0:scrub?.13+random()*.30:.12+random()*.2;
      const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
      const height=scrub?(shoot===0?.39:.30)+random()*.20:.55+random()*.30;
      const stem=BABYLON.MeshBuilder.CreateCylinder(`bush-stem-${object.id}-${shoot}`,{height,diameterTop:.018,diameterBottom:.035,tessellation:5},this.scene);
      stem.position.set(x,height*.5,z);
      if(scrub){stem.rotation.x=Math.sin(angle)*.30;stem.rotation.z=-Math.cos(angle)*.30;}
      stems.push(stem);
      for(let leaf=0;leaf<5;leaf++){
        const a=angle+leaf*2.4,dx=Math.cos(a),dz=Math.sin(a),sideX=-dz,sideZ=dx;
        const y=height*(.28+leaf*.13),length=scrub?.18+random()*.14:.22+random()*.13;
        const width=scrub?.05+random()*.035:.06+random()*.045,rise=scrub?.64:1;
        const start=positions.length/3;
        positions.push(x,y,z,
          x+dx*length*.5+sideX*width,y+.07*rise,z+dz*length*.5+sideZ*width,
          x+dx*length*.5,y+.105*rise,z+dz*length*.5,
          x+dx*length*.5-sideX*width,y+.07*rise,z+dz*length*.5-sideZ*width,
          x+dx*length,y+.17*rise,z+dz*length);
        weights.push(0,.5,.5,.5,1);
        const faces=[0,1,2,0,2,3,1,4,2,2,4,3];
        for(let i=0;i<faces.length;i+=3){
          const a=start+faces[i],b=start+faces[i+1],c=start+faces[i+2];
          indices.push(a,b,c,c,b,a);
        }
      }
      if(scrub&&(shoot===1||shoot===3))
        fruit.push([x+Math.cos(angle)*.065,height*.77,z+Math.sin(angle)*.065]);
    }
    // Two small fruits in the same mesh/batch make the living scrub readable
    // without more materials or draw calls on mobile.
    const fruitStart=positions.length/3;
    for(const [x,y,z] of fruit){
      const i=positions.length/3,r=.065,h=.068;
      positions.push(x+r,y,z,x-r,y,z,x,y+h,z,x,y-h,z,x,y,z+r,x,y,z-r);
      weights.push(.76,.76,.76,.76,.76,.76);
      const faces=[2,4,0,2,1,4,2,5,1,2,0,5,3,0,4,3,4,1,3,1,5,3,5,0];
      for(let k=0;k<faces.length;k+=3){
        const a=i+faces[k],b=i+faces[k+1],c=i+faces[k+2];indices.push(a,b,c,c,b,a);
      }
    }
    const normals=[];
    // Calculate lighting normals from front faces, then retain reverse triangles
    // for opaque two-sided leaves without changing other props' material.
    const front=[];for(let i=0;i<indices.length;i+=6)front.push(...indices.slice(i,i+3));
    BABYLON.VertexData.ComputeNormals(positions,front,normals);
    for(let i=0;i<fruitStart*3;i+=3)if(normals[i+1]<0){normals[i]*=-1;normals[i+1]*=-1;normals[i+2]*=-1;}
    const leaves=this.mesh(root,new BABYLON.Mesh(`bush-leaves-${object.id}`,this.scene),this.materials.bush);
    const data=new BABYLON.VertexData();Object.assign(data,{positions,indices,normals});data.applyToMesh(leaves,true);
    leaves.metadata={fruitStart:scrub?fruitStart:null,leafSway:{rest:new Float32Array(positions),positions:new Float32Array(positions),weights,phase:random()*Math.PI*2},visualMaterialRole:scrub?"volcanic-scrub-leaf":"bush-leaf"};
    const bounds=leaves.getBoundingInfo().boundingBox;
    leaves.setBoundingInfo(new BABYLON.BoundingInfo(bounds.minimum.subtract(new BABYLON.Vector3(.24,0,.24)),bounds.maximum.add(new BABYLON.Vector3(.24,0,.24))));
    const stemMesh=BABYLON.Mesh.MergeMeshes(stems,true,true);
    if(stemMesh)this.markMaterial(this.mesh(root,stemMesh,this.materials.trunk),"live-bark");
    return root;
  }

  cacheVegetationWindBasis(mesh){
    const sway=mesh?.metadata?.leafSway;if(!sway)return;
    // Mesh/model transforms are static between sync() calls. Cache the inverse
    // XZ basis once after placement instead of allocating Matrix/Vector objects
    // for every vegetation mesh on every animation tick.
    const inverse=mesh.computeWorldMatrix(true).clone().invert(),m=inverse.m;
    sway.localWindBasis={xx:m[0],xz:m[8],zx:m[2],zz:m[10]};
  }

  ensureWindBatchBounds(batch,strength){
    if(batch.windBoundsStrength===strength&&!batch.windBoundsDirty)return;
    // Every leaf's 2D local displacement has magnitude bounded by its own
    // amplitude * wind strength * vertex weight. The trig envelope of the
    // existing bend expression is <= 1.0. Since the mesh positions may
    // already include a displacement, twice that radius bounds both the
    // existing pose and every future phase/direction at this wind strength.
    let dx=0,dy=0,dz=0;
    for(const member of batch.members){
      const sway=member.mesh.metadata?.leafSway,m=member.worldMatrix;
      if(!sway||!m)continue;
      let weight=0;
      for(const value of sway.weights)weight=Math.max(weight,Math.abs(Number(value)||0));
      const radius=strength*Math.abs(Number(sway.amplitude??.022))*weight*2;
      dx=Math.max(dx,radius*Math.hypot(m[0],m[8]));
      dy=Math.max(dy,radius*Math.hypot(m[1],m[9]));
      dz=Math.max(dz,radius*Math.hypot(m[2],m[10]));
    }
    batch.mesh.refreshBoundingInfo();
    const bounds=batch.mesh.getBoundingInfo().boundingBox;
    batch.mesh.setBoundingInfo(new BABYLON.BoundingInfo(
      new BABYLON.Vector3(bounds.minimum.x-dx,bounds.minimum.y-dy,bounds.minimum.z-dz),
      new BABYLON.Vector3(bounds.maximum.x+dx,bounds.maximum.y+dy,bounds.maximum.z+dz)
    ));
    batch.windBoundsStrength=strength;batch.windBoundsDirty=false;
    this.windBatchMetrics.boundsResolves++;
  }

  // Foliage source meshes are hidden while the canonical row batch renders.
  // Their CPU pose remains available to placement, weather and batch rebuilds,
  // but needs materializing only when one of those consumers actually reads it.
  // The visible batch receives the same float32-quantized positions every tick.
  syncVegetationSourcePose(mesh){
    const sway=mesh?.metadata?.leafSway;
    if(!sway?.sourcePoseDirty)return;
    const lx=sway.frameLocalX,lz=sway.frameLocalZ,bend=sway.frameBend;
    for(let v=0;v<sway.weights.length;v++){
      const offset=v*3,amount=bend*sway.weights[v];
      sway.positions[offset]=sway.rest[offset]+lx*amount;
      sway.positions[offset+2]=sway.rest[offset+2]+lz*amount;
    }
    sway.sourcePoseDirty=false;
    this.windBatchMetrics.sourcePoseSynchronizations++;
  }

  updateVegetationWind(dt){
    if(this.gpuWindCompileFailure&&this.gpuWindMaterial){
      // Shader compilation is device-dependent. Return every existing batch
      // to its original material and CPU deformation path as one transaction.
      for(const batch of this.staticBatches.values())if(batch.windAttributes){
        batch.windAttributes=null;batch.mesh.material=this.surfaceMaterial;
        for(const name of ["propWindLocal","propWindX","propWindZ"])batch.mesh.removeVerticesData?.(name);
        batch.windBoundsDirty=true;
      }
      this.gpuWindMaterial=null;this.gpuWindClock=null;this.vegetationWasCalm=false;
      this.windBatchMetrics.gpuGroups=0;
      globalThis.CardTacticsDiagnostics?.push?.("VEGETATION_GPU_FALLBACK",{reason:this.gpuWindCompileFailure});
    }
    this.vegetationTime+=dt;this.vegetationFrameTime+=dt;
    if(this.vegetationFrameTime<1/30)return;this.vegetationFrameTime=0;
    const wind=this.vegetationWind||{},rawStrength=Math.max(0,Number(wind.strength||0)),strength=globalThis.EnvironmentEngine?.windVisualStrength?.(rawStrength)??Math.min(8,rawStrength);
    if(strength===0&&this.vegetationWasCalm)return;
    this.vegetationWasCalm=strength===0;
    let wx=Number(wind.x||0),wz=Number(wind.y||0),length=Math.hypot(wx,wz);
    if(length>0){wx/=length;wz/=length;}else{wx=0;wz=0;}
    const measured=globalThis.CardTacticsDiagnostics?.isEnabled?.()===true;
    const start=measured?performance.now():0;
    const changedSwayBatches=new Set();
    if(this.gpuWindClock){
      this.gpuWindClock.set(this.vegetationTime,wx,wz,strength);
      let gpuGroups=0;
      for(const batch of this.staticBatches.values())if(batch.windAttributes){this.ensureWindBatchBounds(batch,strength);gpuGroups++;}
      this.windBatchMetrics.gpuGroups=gpuGroups;this.windBatchMetrics.gpuUniformTicks++;
    }
    for(const mesh of this.vegetationSways){
      if(mesh.isDisposed?.()||mesh.isEnabled?.()===false||Number(mesh.visibility??1)<=.001)continue;
      const sway=mesh.metadata?.leafSway;if(!sway)continue;
      if(this.batchedSwayMembers.get(mesh)?.batch?.windAttributes)continue;
      const basis=sway.localWindBasis;
      let lx=basis?wx*basis.xx+wz*basis.xz:wx,lz=basis?wx*basis.zx+wz*basis.zz:wz;
      const localLength=Math.hypot(lx,lz);if(localLength>0){lx/=localLength;lz/=localLength;}
      const primary=.58+.30*Math.sin(this.vegetationTime*((sway.speed??1.9)+strength*.16)+sway.phase),gust=.12*Math.sin(this.vegetationTime*(3.4+strength*.22)+sway.phase*1.73);
      const bend=strength*(sway.amplitude??.022)*Math.max(.18,primary+gust);
      // The canonical row batch owns the GPU positions, while each source
      // retains its exact local deformed vertices for subsequent terrain /
      // contact sync. Write both representations in ONE vertex visit rather
      // than walking all foliage a second time to project the same positions.
      // The cached member transform is refreshed only by syncStaticBatches().
      const membership=this.batchedSwayMembers.get(mesh);
      const batch=membership?.batch,member=membership?.member;
      const world=batch?.positions,m=member?.worldMatrix;
      const first=member?member.offset*3:0;
      if(world&&m){
        // The hidden original is not the GPU presentation owner. Calculate
        // exact float32-quantized leaf positions directly into the existing
        // row batch, without writing the duplicate per-object vertex arrays.
        // A later structural/placement sync materializes the latest source pose.
        sway.frameLocalX=lx;sway.frameLocalZ=lz;sway.frameBend=bend;
        sway.sourcePoseDirty=true;
        this.windBatchMetrics.deferredSourceVertexWrites+=sway.weights.length*2;
        for(let v=0;v<sway.weights.length;v++){
          const offset=v*3,amount=bend*sway.weights[v];
          const x=Math.fround(sway.rest[offset]+lx*amount)||0,
            y=sway.rest[offset+1]||0,
            z=Math.fround(sway.rest[offset+2]+lz*amount)||0,d=first+offset;
          world[d]=m[0]*x+m[4]*y+m[8]*z+m[12];
          world[d+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
          world[d+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
        }
        changedSwayBatches.add(batch);
      }else{
        // A source without an active row batch remains independently rendered.
        // Preserve the original CPU/GPU update contract for this fallback.
        for(let v=0;v<sway.weights.length;v++){
          const offset=v*3,amount=bend*sway.weights[v];
          sway.positions[offset]=sway.rest[offset]+lx*amount;
          sway.positions[offset+2]=sway.rest[offset+2]+lz*amount;
        }
        sway.sourcePoseDirty=false;
        mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,sway.positions,false,false);
      }
    }
    // Keep exactly one GPU upload for each affected existing row batch.
    // Normals / colours are unchanged by the CPU bend and are never rewritten.
    for(const batch of changedSwayBatches){
      // Babylon direct buffer updates avoid the extra geometry staging/copy
      // performed by updateVerticesData(). The row batch's Float32Array stays
      // the CPU source of truth; only animated positions are uploaded.
      // On a wind-strength or placement change, the existing bounding-box
      // owner must sample the CURRENT positions. Perform a normal update on
      // that transition; direct uploads are safe while the bounds envelope
      // stays unchanged. This prevents frustum/shadow culling regressions.
      const boundsChanging=batch.windBoundsStrength!==strength||batch.windBoundsDirty===true;
      const positionBuffer=batch.mesh.getVertexBuffer?.(BABYLON.VertexBuffer.PositionKind);
      const directOwner=typeof batch.mesh.updateVerticesDataDirectly==="function"?batch.mesh:
        typeof batch.mesh.geometry?.updateVerticesDataDirectly==="function"?batch.mesh.geometry:null;
      const direct=!boundsChanging&&!!positionBuffer&&!!directOwner&&
        positionBuffer.isUpdatable?.()!==false;
      if(direct){
        directOwner.updateVerticesDataDirectly(BABYLON.VertexBuffer.PositionKind,batch.positions,0,false);
        this.windBatchMetrics.directPositionUploads++;
      }else{
        batch.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,batch.positions,false,false);
        this.windBatchMetrics.fallbackPositionUploads++;
      }
      this.ensureWindBatchBounds(batch,strength);
      this.windBatchMetrics.positionUploads++;
    }
    this.windBatchMetrics.animatedGroups=changedSwayBatches.size;
    if(measured)globalThis.CardTacticsDiagnostics?.recordPerf?.("mapWind.frameUpdate",performance.now()-start);
  }

  createBoulder(object){
    const root=this.root(object),rock=this.markMaterial(this.mesh(root,authoredPropMesh(`boulder-${object.id}`,ART_ROCK,this.scene),this.materials.rock),"boulder"),seed=hash01(object.id);
    rock.scaling.set(1.02+seed*.12,.98+seed*.20,1.02+(1-seed)*.12);rock.rotation.set(seed*.13,seed*Math.PI*2,(1-seed)*.12);rock.position.y=.58;return root;
  }

  createSpring(object){
    const root=this.root(object);
    const basin=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`spring-basin-${object.id}`,{height:.08,diameter:.62,tessellation:18},this.scene),this.materials.spring),"spring-water");
    basin.position.y=.02;
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2+hash01(`${object.id}:spring`)*.35,r=.36,stone=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`spring-stone-${object.id}-${i}`,{type:2,size:.12+(i%2)*.025},this.scene),this.materials.rock),"boulder");
      stone.position.set(Math.cos(a)*r,.08,Math.sin(a)*r);stone.scaling.y=.65;stone.rotation.y=a;
    }
    return root;
  }

  createHolyWingWall(object){
    const root=this.root(object);
    const width=TILE_SIZE*.94,height=TILE_SIZE*1.65;
    const panel=this.mesh(root,BABYLON.MeshBuilder.CreateBox(`holy-wing-wall-${object.id}`,
      {width,height,depth:TILE_SIZE*.08},this.scene),this.holyWingWallMaterial);
    panel.position.y=height/2;
    panel.rotation.y=['E','W'].includes(object.facing)?Math.PI/2:0;
    panel.metadata={kind:'holy-wing-wall',castShadow:false};
    const growth=new BABYLON.Animation(`holy-wing-rise-${object.id}`,'scaling.y',30,
      BABYLON.Animation.ANIMATIONTYPE_FLOAT,BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
    const stagger=Number(object.barrierIndex||0)*2;
    growth.setKeys([{frame:0,value:.02},{frame:stagger+1,value:.02},
      {frame:stagger+10,value:1}]);
    this.scene.beginDirectAnimation(panel,[growth],0,stagger+10,false);
    const crest=this.mesh(root,BABYLON.MeshBuilder.CreateTorus(`holy-wing-crest-${object.id}`,
      {diameter:TILE_SIZE*.62,thickness:TILE_SIZE*.035,tessellation:16},this.scene),this.holyWingWallMaterial);
    crest.position.y=height*.58;crest.rotation.x=Math.PI/2;
    if(['E','W'].includes(object.facing))crest.rotation.y=Math.PI/2;
    crest.metadata={kind:'holy-wing-wall',castShadow:false};
    return root;
  }

  createGeneric(object){
    const root=this.root(object),mesh=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateBox(`prop-${object.id}`,{width:.8,height:.8,depth:.8},this.scene),this.materials.generic),"generic");mesh.position.y=.4;return root;
  }

  createExpeditionGroundItem(object){
    const root=this.root(object);
    // Offset within the same cell so the model stays visible beside its owner.
    this.expeditionGroundItemMaterial??=this.mat("expedition-ground-item",new BABYLON.Color3(1,.78,.29));
    const marker=this.mesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`ground-item-${object.id}`,
      {type:0,size:.28},this.scene),this.expeditionGroundItemMaterial);
    marker.position.set(.62,.31,.62);
    return root;
  }

  createSupplyCrate(object){
    const root=this.root(object);
    const body=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateBox(`supply-${object.id}`,
      {width:.57,height:.38,depth:.49},this.scene),this.materials.trunk),"cut-wood");body.position.y=.19;
    for(const x of [-.17,.17]){
      const brace=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateBox(`supply-band-${object.id}-${x}`,
        {width:.055,height:.401,depth:.51},this.scene),this.materials.generic),"generic");brace.position.set(x,.20,0);
    }
    if(object.lootChest){
      const lid=this.markMaterial(this.mesh(root,BABYLON.MeshBuilder.CreateBox(`supply-lid-${object.id}`,
        {width:.59,height:.10,depth:.52},this.scene),this.materials.trunk),"cut-wood");
      lid.position.set(0,object.opened?.51:.43,object.opened?.19:0);
      lid.rotation.x=object.opened?-1.12:0;
    }
    root.rotation.y=hash01(object.id)*Math.PI*2;return root;
  }

  createExpeditionPortal(object){
    const root=this.root(object),open=object.portalReady===true;
    // A one-cell gateway, not a tiny terrain prop. Keep the footprint legible
    // from high pitch and the upright rune readable when orbiting the camera.
    // No geometry is pickable; the original unit action still owns entry.
    const glow=(name,color,emission,alpha=1)=>{
      const material=this.mat(name,new BABYLON.Color3(...color));
      material.emissiveColor=new BABYLON.Color3(...emission);
      material.backFaceCulling=false;material.alpha=alpha;
      return material;
    };
    this.expeditionPortalMaterials??={
      foundation:glow("expedition-portal-foundation",[.13,.16,.21],[.035,.045,.07]),
      locked:glow("expedition-portal-amber",[.70,.38,.13],[.89,.48,.12]),
      open:glow("expedition-portal-cyan",[.15,.67,.78],[.12,.82,.97]),
      field:glow("expedition-portal-water",[.03,.30,.51],[.035,.36,.55],.82)
    };
    const materials=this.expeditionPortalMaterials,signal=open?materials.open:materials.locked;
    const face=new BABYLON.TransformNode(`expedition-facing-${object.id}`,this.scene);
    face.parent=root;face.position.y=TILE_SIZE*.66;
    face.billboardMode=BABYLON.TransformNode.BILLBOARDMODE_Y;
    const part=(parent,name,shape,options,material)=>{
      const mesh=this.mesh(parent,BABYLON.MeshBuilder[shape](`expedition-${name}-${object.id}`,options,this.scene),material);
      mesh.receiveShadows=false;mesh.metadata={castShadow:false};return mesh;
    };
    const base=part(root,"foundation","CreateCylinder",
      {diameter:TILE_SIZE*.90,height:TILE_SIZE*.095,tessellation:12},materials.foundation);
    base.position.y=TILE_SIZE*.045;
    const floor=part(root,"locator","CreateTorus",
      {diameter:TILE_SIZE*.74,thickness:TILE_SIZE*.038,tessellation:20},signal);
    floor.position.y=TILE_SIZE*.10;
    const rim=part(face,"rim","CreateTorus",
      {diameter:TILE_SIZE*.84,thickness:TILE_SIZE*.095,tessellation:24},signal);
    rim.rotation.x=Math.PI/2;
    // A small raised route beacon can peek above nearby walls in the normal
    // scene; it follows the same visibility and depth checks as the gate.
    const beacon=part(face,"beacon","CreateBox",
      {width:TILE_SIZE*.245,height:TILE_SIZE*.245,depth:TILE_SIZE*.065},signal);
    beacon.position.y=TILE_SIZE*1.24;beacon.rotation.z=Math.PI/4;
    const guide=part(face,"beacon-stem","CreateBox",
      {width:TILE_SIZE*.026,height:TILE_SIZE*.28,depth:TILE_SIZE*.026},signal);
    guide.position.y=TILE_SIZE*.98;
    if(open){
      part(face,"gateway","CreateDisc",{radius:TILE_SIZE*.375,tessellation:24},materials.field);
    }else{
      // A physical seal with an empty aperture distinguishes locked from open
      // without depending on hue or requiring a small label on a phone.
      for(const direction of [-1,1]){
        const seal=part(face,`seal-${direction}`,"CreateBox",
          {width:TILE_SIZE*.57,height:TILE_SIZE*.067,depth:TILE_SIZE*.059},signal);
        seal.rotation.z=direction*Math.PI/4;
      }
    }
    return root;
  }

  createFacility(object){
    const root=this.root(object),camp=canonicalType(object)==="FIELD_CAMP";
    const box=(id,width,height,depth,x,y,z,rotation=0,material=this.materials.trunk)=>{
      const mesh=this.mesh(root,BABYLON.MeshBuilder.CreateBox("facility-"+object.id+"-"+id,{width,height,depth},this.scene),material);
      mesh.position.set(x,y,z);mesh.rotation.z=rotation;return mesh;
    };
    if(camp){
      // Two low canvas roof panels, a ground roll and small supply crate.
      // Existing color batches absorb these four static meshes.
      box("roof-a",.50,.07,.90,-.18,.43,0,.85,this.materials.generic);
      box("roof-b",.50,.07,.90,.18,.43,0,-.85,this.materials.generic);
      box("bedroll",.52,.12,.65,0,.06,0,0,this.materials.deadTrunk);
      box("supply",.24,.21,.26,.34,.105,.28,0,this.materials.trunk);
      const flag=box("team-flag",.22,.16,.035,0,.72,.40,0,this.materials.generic);
      flag.metadata={...flag.metadata,facilityTeamColor:object.ownerTeam===(this.facilityViewerTeam||"P")?[.18,.42,.82]:[.80,.19,.16]};
    }else{
      for(const z of [-.29,.29]){
        box("stake-a"+z,.10,.67,.10,0,.27,z,-.64);
        box("stake-b"+z,.10,.67,.10,0,.27,z,.64);
      }
      const beam=box("beam",.11,.11,.91,0,.28,0,0,this.materials.deadTrunk);
      beam.metadata={...beam.metadata,facilityTeamColor:object.ownerTeam===(this.facilityViewerTeam||"P")?[.22,.40,.68]:[.65,.18,.14]};
    }
    return root;
  }

  createObject(object){
    switch(canonicalType(object)){
      case"TREE":return this.createTree(object,false);
      case"DEAD_TREE":return this.createTree(object,true);
      case"STUMP":return this.createStump(object);
      case"EXPEDITION_PORTAL":return this.createExpeditionPortal(object);
      case"EXPEDITION_GROUND_ITEM":return this.createExpeditionGroundItem(object);
      case"SUPPLY_CRATE":return this.createSupplyCrate(object);
      case"FIELD_CAMP":case"CHEVAL_DE_FRISE":return this.createFacility(object);
      case"LOG":return this.createLog(object);
      case"BUSH":return this.createBush(object);
      case"BOULDER":
      case"ROCK":return this.createBoulder(object);
      case"SPRING":return this.createSpring(object);
      default:return this.createGeneric(object);
    }
  }

  createRubble(object){
    const root=this.root(object),pieces=[];
    for(let i=0;i<4;i++){
      const h=hash01(`${object.id}:chip:${i}`),a=i*2.4+h;
      const chip=this.mesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`rubble-${object.id}-${i}`,{type:2,size:.11+h*.08},this.scene),this.materials.rubble);
      chip.position.set(Math.cos(a)*(.2+h*.27),.07,Math.sin(a)*(.2+h*.27));
      chip.scaling.set(1,.55+h*.2,.8);chip.rotation.y=a;pieces.push(chip);
    }
    const merged=BABYLON.Mesh.MergeMeshes(pieces,true,true);
    if(merged){merged.parent=root;merged.isPickable=false;merged.receiveShadows=true;merged.material=this.materials.rubble;this.markMaterial(merged,"rubble");}
    return root;
  }

  fallbackMaterialRole(type){
    if(type==="TREE")return"live-bark";
    if(type==="DEAD_TREE")return"dead-wood";
    if(type==="STUMP"||type==="LOG")return"cut-wood";
    if(type==="BUSH")return"bush-leaf";
    if(type==="BOULDER"||type==="ROCK")return"boulder";
    if(type==="SPRING")return"spring-water";
    if(type==="RUBBLE")return"rubble";
    return"generic";
  }

  createEntry(object){
    const type=canonicalType(object),node=this.root(object),model=type==="HOLY_WING_BARRIER"
      ?this.createHolyWingWall(object):type==="RUBBLE"?this.createRubble(object):this.createObject(object);
    model.parent=node;node.metadata.charred=object.charred===true;
    if(type==="HOLY_WING_BARRIER"||type==="EXPEDITION_PORTAL")return{node,model,signature:this.signature(object),detail:null,swayMeshes:[],
      placementSignature:null,tintSignature:null,detailSignature:null,visibility:null,groundGeometry:null};
    // One shared StandardMaterial remains the only draw material. Per-prop material
    // character is encoded into deterministic vertex colours, so Stage 12I does
    // not create texture requests or one material instance per object.
    const swayMeshes=[];
    for(const mesh of model.getChildMeshes()){
      const baseColor=mesh.metadata?.facilityTeamColor||mesh.material?.diffuseColor?.asArray?.()||this.materials.generic.diffuseColor.asArray();
      mesh.metadata={...(mesh.metadata||{}),baseColor,visualMaterialRole:mesh.metadata?.visualMaterialRole||this.fallbackMaterialRole(type),
        staticBatchSource:true};
      mesh.material=this.surfaceMaterial;mesh.useVertexColors=true;mesh.receiveShadows=true;
      if(mesh.metadata?.leafSway){swayMeshes.push(mesh);this.vegetationSways.add(mesh);}
    }
    return{node,model,signature:this.signature(object),detail:null,swayMeshes,
      placementSignature:null,tintSignature:null,detailSignature:null,visibility:null,groundGeometry:null};
  }

  disposeEntry(entry){
    for(const mesh of entry?.swayMeshes||[])this.vegetationSways.delete(mesh);
    entry?.node?.dispose();
  }

  groundProfile(object,tile,byKey,groundGeometry=null){
    // The actual Babylon terrain triangles are the height authority. Their
    // barycentric Y avoids a second approximated slope under rocks and trees.
    // The previous sampler remains a fallback for standalone/offscreen previews.
    const sample=(x,z)=>{
      if(!tile)return 0;
      const worldX=Number(tile.x)*TILE_SIZE+x,worldZ=Number(tile.y)*TILE_SIZE+z;
      const published=this.surfaceResolver.publishedSurfacePoint(tile,worldX,worldZ);
      return published?.y??this.surfaceResolver.sampleRenderedHeight(tile,byKey,x/TILE_SIZE,z/TILE_SIZE)*ELEVATION_HEIGHT;
    };
    const h=groundGeometry?.height??sample(0,0);
    const dx=groundGeometry?.dx??(sample(.25,0)-sample(-.25,0))/.5;
    const dz=groundGeometry?.dz??(sample(0,.25)-sample(0,-.25))/.5;
    const neighbors=[[0,0],[1,0],[-1,0],[0,1],[0,-1]].map(([x,y])=>byKey.get(tileKey(object.x+x,object.y+y))).filter(Boolean);
    const adjacentWater=neighbors.some(t=>Number(t.waterDepth||0)>0&&Math.abs(Number(t.elevation||0)-Number(tile?.elevation||0))<=1);
    return{height:h,dx,dz,tiltX:clamp(Math.atan(dz)*.45,-.12,.12),tiltZ:clamp(-Math.atan(dx)*.45,-.12,.12),
      wet:clamp(Math.max(Number(tile?.soilMoisture||0)/.45,Number(tile?.waterDepth||0)*2,adjacentWater?.55:0),0,1),
      forest:neighbors.some(t=>(t.dryTerrain||t.terrain)==="FOREST"),mud:tile?.terrain==="MUD",
      snow:clamp(Number(tile?.snowDepth||0)/.75,0,1),sample};
  }

  materialColor(entry,mesh,base,point,normal,worldNormal,vertexIndex){
    const role=entry.node.metadata?.charred?"charred-wood":mesh.metadata?.visualMaterialRole||"generic",objectId=entry.node.metadata?.objectId||"object";
    const seed=hash01(`${objectId}:${mesh.name}:material`),noise=hash01(`${objectId}:${mesh.name}:${vertexIndex}`);
    const angle=Math.atan2(point.z,point.x),up=clamp((worldNormal.y+1)*.5,0,1);
    let color=base;

    if(role==="charred-wood"){
      const split=.5+.5*Math.sin(angle*8+point.y*4.4+seed*9);
      color=mixColor([.075,.051,.041],[.29,.23,.19],.54*split+.13*noise);
    }else if(role==="live-bark"){
      // Vertical furrows are tied to the cylinder angle, with a slower height
      // modulation to keep trunks readable even on very low-poly geometry.
      const grain=propGrain(AUTHORED_PROP_BARK,angle/(Math.PI*2)*2+seed,point.y*.40+seed);
      const furrow=Math.pow(1-grain,1.7);
      color=mixColor(color,[.16,.085,.040],.12+.25*furrow+.08*noise);
      color=mixColor(color,[.38,.235,.115],.08+.13*grain);
    }else if(role==="dead-wood"){
      const split=.5+.5*Math.sin(angle*5.0+point.y*3.2+seed*9.0);
      color=mixColor(color,[.18,.17,.15],.20+.20*(1-split));
      color=mixColor(color,[.39,.36,.31],.08+.16*split+.06*noise);
    }else if(role==="cut-wood"){
      const cap=Math.abs(normal.y)>.72;
      if(cap){
        const radius=Math.sqrt(point.x*point.x+point.z*point.z),ring=.5+.5*Math.sin(radius*34+seed*10);
        color=mixColor([.48,.315,.16],[.29,.17,.085],.20+.40*ring+.12*noise);
        color=mixColor(color,[.62,.44,.24],.14*(1-ring));
      }else{
        const grain=.5+.5*Math.sin(angle*7.0+point.y*1.8+seed*11.0);
        color=mixColor(color,[.15,.08,.035],.12+.24*(1-grain));
        color=mixColor(color,[.38,.23,.11],.08+.12*grain);
      }
    }else if(role==="foliage"){
      const heightBand=clamp((point.y-1.0)/1.2,0,1),facet=clamp(.65*up+.35*heightBand,0,1);
      const season=hash01(objectId+":foliage-tone");
      color=mesh.metadata.treeSpecies==="pine"?mixColor([.04,.15,.09],[.20,.38,.21],facet*.83):mixColor([.075,.20,.07],[.49,.59,.17],facet*.78);
      color=mixColor(color,mesh.metadata.treeSpecies==="pine"?[.12,.29,.18]:[.26,.43,.09],season*.26+noise*.07);
    }else if(role==="bush-leaf"){
      const variation=.45+.55*noise,tip=clamp(point.y/.95,0,1);
      color=mixColor(color,[.07,.28,.10],.10+.13*(1-variation));
      color=mixColor(color,[.20,.47,.19],.06+.14*tip*variation);
    }else if(role==="volcanic-scrub-leaf"){
      const fruitStart=mesh.metadata?.fruitStart;
      if(Number.isInteger(fruitStart)&&vertexIndex>=fruitStart)
        color=mixColor([.25,.035,.045],[.56,.15,.105],.36*noise+.45*up);
      else {
        const tip=clamp(point.y/.63,0,1),newGrowth=hash01(`${objectId}:shoot:${Math.floor(vertexIndex/25)}`);
        color=mixColor([.15,.22,.11],[.48,.50,.29],.32*noise+.34*up+.14*tip);
        if(newGrowth>.75)color=mixColor(color,[.43,.285,.15],tip*.40);
      }
    }else if(role==="boulder"){
      const strata=propGrain(AUTHORED_PROP_ROCK,point.x+point.z*.29+seed,point.y+.23*point.z+seed);
      const face=clamp(Math.abs(worldNormal.y)*.65+noise*.35,0,1);
      color=mixColor(color,[.25,.24,.21],.18+.30*(1-strata));
      color=mixColor(color,[.68,.61,.49],.08+.33*strata*face);
      if(noise>.65)color=mixColor(color,[.34,.42,.18],.28*face);
    }else if(role==="spring-water"){
      const ripple=.5+.5*Math.sin((point.x+point.z)*18+seed*8);
      color=mixColor(color,[.08,.42,.54],.10+.18*ripple);
      color=mixColor(color,[.46,.82,.84],.08+.14*up);
    }else if(role==="rubble"){
      // Rubble is deliberately dustier and less coherent than an intact boulder.
      const chunk=.35+.65*noise,face=clamp(.25+.75*up,0,1);
      color=mixColor(color,[.26,.255,.245],.18+.18*(1-chunk));
      color=mixColor(color,[.44,.415,.37],.08+.12*chunk*face);
    }
    return color.map(value=>clamp(value,0,1));
  }

  tintModel(entry,profile,onChanged=null){
    for(const mesh of entry.model.getChildMeshes()){
      mesh.computeWorldMatrix(true);
      const positions=mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind)||[],normals=mesh.getVerticesData(BABYLON.VertexBuffer.NormalKind)||[],colors=new Array(positions.length/3*4);
      const base=mesh.metadata.baseColor,world=mesh.getWorldMatrix();
      for(let i=0;i<positions.length;i+=3){
        const localPoint=new BABYLON.Vector3(positions[i],positions[i+1],positions[i+2]);
        const localNormal=new BABYLON.Vector3(normals[i]||0,normals[i+1]||0,normals[i+2]||0).normalize();
        const point=BABYLON.Vector3.TransformCoordinates(localPoint,world);
        const normal=BABYLON.Vector3.TransformNormal(localNormal,world).normalize();
        const height=point.y-entry.node.position.y,foot=clamp(1-height/.65,0,1);
        let color=this.materialColor(entry,mesh,base,localPoint,localNormal,normal,i/3);
        // Environment colouring remains the final layer so wet soil, mud and snow
        // still affect every material without changing gameplay/environment state.
        color=mixColor(color,[.18,.23,.20],profile.wet*(.18+foot*.40));
        if(profile.forest)color=mixColor(color,[.20,.32,.12],foot*.55);
        if(profile.mud)color=mixColor(color,[.30,.23,.14],foot*.72);
        color=mixColor(color,[.87,.92,.94],profile.snow*clamp((normal.y-.15)/.55,0,1));
        const offset=i/3*4;
        colors[offset]=color[0];colors[offset+1]=color[1];colors[offset+2]=color[2];colors[offset+3]=1;
      }
      if(updatePropBuffer(mesh,BABYLON.VertexBuffer.ColorKind,colors))onChanged?.(mesh);
    }
  }

  updateGroundDetail(entry,object,tile,byKey,profile,floating){
    if(floating||!tile||canonicalType(object)==="RUBBLE"||canonicalType(object)==="HOLY_WING_BARRIER"){
      const hadDetail=!!entry.detail;
      entry.detail?.dispose();entry.detail=null;return hadDetail?BATCH_ALL:0;
    }
    // One low-poly, opaque mesh per prop: soft-coloured irregular contact region
    // and embedded chips/roots. It follows terrain, never changes gameplay tiles.
    const positions=[],indices=[],colors=[],normals=[],segments=12;
    const radius=canonicalType(object)==="BOULDER"?.82:canonicalType(object)==="BUSH"?.66:.53;
    const centerColor=profile.mud?[.30,.23,.15]:profile.forest?[.22,.30,.16]:[.34,.33,.27];
    const add=(x,z,color,lift=.014)=>{positions.push(x,profile.sample(x,z)-profile.height+lift,z);colors.push(...color,1);return positions.length/3-1;};
    const center=add(0,0,centerColor),ring=[];
    for(let i=0;i<segments;i++){
      const a=i/segments*Math.PI*2,r=radius*(.78+.22*hash01(`${object.id}:edge:${i}`)),x=Math.cos(a)*r,z=Math.sin(a)*r;
      ring.push(add(x,z,this.surfaceResolver.surfaceColorAt(tile,byKey,x/TILE_SIZE,z/TILE_SIZE)));
    }
    for(let i=0;i<segments;i++)indices.push(center,ring[i],ring[(i+1)%segments]);
    // Tiny faceted roots for vegetation, chips for stone, all in the same draw call.
    const rock=canonicalType(object)==="BOULDER";
    for(let i=0;i<3;i++){
      const a=i*2.4+hash01(object.id)*6.28,r=radius*.67,x=Math.cos(a)*r,z=Math.sin(a)*r,w=rock?.11:.06;
      const color=rock?[.36,.38,.36]:[.28,.20,.12];
      const v=[add(x-w,z-w,color),add(x+w,z-w,color),add(x+w,z+w,color),add(x-w,z+w,color),add(x,z,color,rock?.13:.07)];
      for(let j=0;j<4;j++)indices.push(v[j],v[(j+1)%4],v[4]);
    }
    // Ground contact keeps the same topology through wetness/tint changes.
    // Test actual source positions and indices before recomputing normals.
    // A colour-only change must not touch position, bounds or normal buffers.
    const previous=entry.detail,positionKind=BABYLON.VertexBuffer.PositionKind,
      normalKind=BABYLON.VertexBuffer.NormalKind,colorKind=BABYLON.VertexBuffer.ColorKind;
    if(previous&&!previous.isDisposed?.()&&previous.getTotalVertices()===positions.length/3&&
       samePropValues(previous.getIndices?.(),indices)){
      let flags=0;
      const positionChanged=updatePropBuffer(previous,positionKind,positions,true);
      if(positionChanged)flags|=BATCH_POSITION;
      const priorNormals=previous.getVerticesData(normalKind);
      if(positionChanged||!previous.getVertexBuffer?.(normalKind)||priorNormals?.length!==positions.length){
        BABYLON.VertexData.ComputeNormals(positions,indices,normals);
        if(updatePropBuffer(previous,normalKind,normals))flags|=BATCH_NORMAL;
      }
      if(updatePropBuffer(previous,colorKind,colors))flags|=BATCH_COLOR;
      return flags;
    }
    BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    previous?.dispose();
    const mesh=new BABYLON.Mesh(`ground-contact-${object.id}`,this.scene),data=new BABYLON.VertexData();
    Object.assign(data,{positions,indices,colors,normals});data.applyToMesh(mesh,true);this.mesh(entry.node,mesh,this.surfaceMaterial);
    mesh.useVertexColors=true;mesh.metadata={castShadow:false,staticBatchSource:true};entry.detail=mesh;
    return BATCH_ALL;
  }

  place(entry,object,tile,profile){
    const type=canonicalType(object);
    if(type==='HOLY_WING_BARRIER'||type==='EXPEDITION_PORTAL'){
      entry.node.position.set(object.x*TILE_SIZE,profile.height,object.y*TILE_SIZE);
      entry.model.position.set(0,0,0);entry.model.rotation.set(0,0,0);
      entry.model.scaling.setAll(1);return;
    }
    const floating=type!=="SPRING"&&object.floatOnWater===true&&Number(tile?.waterDepth||0)>0&&tile?.waterSurfaceZ!=null;
    const model=entry.model,seed=hash01(`${object.id}:pose`);
    entry.node.position.set(Number(object.x||0)*TILE_SIZE,floating?objectY(tile,object):profile.height,Number(object.y||0)*TILE_SIZE);
    model.position.set(0,0,0);model.rotation.set(floating?0:profile.tiltX,seed*Math.PI*2,floating?0:profile.tiltZ);
    model.scaling.setAll(.90+hash01(`${object.id}:scale`)*.18);
    const bounds=model.getHierarchyBoundingVectors(true),height=bounds.max.y-bounds.min.y;
    const sink=type==="BOULDER"?.10+seed*.08:type==="RUBBLE"?.08:type==="BUSH"?.09:.025;
    model.position.y=entry.node.position.y-bounds.min.y-height*(floating?.32:sink+(profile.mud?.025:0));
    entry.node.metadata={...entry.node.metadata,sinkRatio:sink,floating,groundHeight:profile.height};
    for(const mesh of entry.swayMeshes||[])this.cacheVegetationWindBasis(mesh);
  }

  // Geometry only: movement, weather and durability do not rebuild the body.
  signature(object){const type=canonicalType(object);if(type==="FIELD_CAMP"||type==="CHEVAL_DE_FRISE")return type+":"+object.ownerTeam+":"+(this.facilityViewerTeam||"P");return type==="EXPEDITION_PORTAL"?`${type}:${object.portalReady===true}`:type==="HOLY_WING_BARRIER"?`${type}:${object.facing}`:object.lootChest?`${type}:CHEST:${object.opened===true}`:object.charred?`${type}:CHARRED`:type==="BUSH"&&object.visualStyle==="VOLCANIC_SCRUB"?`${type}:VOLCANIC_SCRUB`:type;}

  placementSignature(object,tile){
    // World transform needs the actual published ground, a float-on-water
    // height, or a change to the muddy sink. Neighbouring wetness/fog cannot
    // alter an already placed tree's transform.
    const floating=object.floatOnWater===true&&this.signature(object)!=="SPRING"&&
      Number(tile?.waterDepth||0)>0&&tile?.waterSurfaceZ!=null;
    return[
      object.x,object.y,object.floatOnWater?1:0,floating?1:0,
      floating?tile?.waterSurfaceZ:"-",tile?.terrain==="MUD"?1:0,
      this.surfaceResolver.getRenderedSurfaceGeometry(tile)?.revision??null
    ].join(":");
  }

  tintProfileSignature(object,tile,byKey){
    const neighbors=[[0,0],[1,0],[-1,0],[0,1],[0,-1]]
      .map(([dx,dy])=>byKey.get(tileKey(object.x+dx,object.y+dy))).filter(Boolean);
    const adjacentWater=neighbors.some(t=>Number(t.waterDepth||0)>0&&
      Math.abs(Number(t.elevation||0)-Number(tile?.elevation||0))<=1);
    const wet=clamp(Math.max(Number(tile?.soilMoisture||0)/.45,
      Number(tile?.waterDepth||0)*2,adjacentWater?.55:0),0,1);
    return[wet,neighbors.some(t=>(t.dryTerrain||t.terrain)==="FOREST")?1:0,
      tile?.terrain==="MUD"?1:0,clamp(Number(tile?.snowDepth||0)/.75,0,1)].join(":");
  }

  detailSurfaceSignature(object,byKey){
    // Contact colours use the shared VisualSurfaceResolver, including the
    // 3x3 shoreline/soil/biome influences. Fog is display visibility only.
    const neighborhood=[];
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
      const tile=byKey.get(tileKey(object.x+x,object.y+y));
      neighborhood.push(tile?[tile.terrain,tile.dryTerrain,tile.material,
        tile.elevation,tile.waterSurfaceZ,tile.waterDepth,tile.soilMoisture,
        tile.debrisMass].join(":"):"-");
    }
    return neighborhood.join("|");
  }

  staticBatchMembers(lightBindings=null,verifyOnly=false){
    const groups=new Map();
    for(const [owner,entry] of this.nodes){
      // The source foliage retains independent CPU deformation and per-object
      // transforms. It now joins row batches ONLY with other sway meshes so
      // static trunks never need per-frame GPU vertex uploads.
      const children=entry.model?.getChildMeshes?.()||[];
      for(let i=0;i<=children.length;i++){
        const mesh=i===children.length?entry.detail:children[i];
        if(!mesh)continue;
        if(mesh.isDisposed?.()||mesh.material!==this.surfaceMaterial)continue;
        const indices=mesh.getIndices?.(),count=mesh.getTotalVertices?.()||0;
        if(!count||!indices?.length)continue;
        const casts=mesh.metadata?.castShadow!==false;
        // Babylon visibility is a mesh-level alpha. Keep fogged and visible
        // objects in separate batches; never bake a guessed per-vertex alpha
        // or silently force a semi-transparent prop to cast a hard shadow.
        const opacity=Number(entry.visibility??1);
        // Reuse the exact local-light membership SELECTED by EnvironmentRenderer
        // for the source mesh. Mixing props with distinct light sets into one
        // Babylon mesh would exhaust maxSimultaneousLights and change firelight.
        const lightNames=lightBindings?.get(mesh.uniqueId);
        const lightKey=lightNames?.length?JSON.stringify(lightNames):"[]";
        // One existing tactical-grid ROW is the spatial batch boundary.
        // Unlike one scene-wide giant mesh, unused rows can still be culled
        // by Babylon. No invented cell radius, shadow cutoff or chunk size.
        const windSway=!!mesh.metadata?.leafSway;
        const name=`ROW:${entry.gridRow??0}:${windSway?'WIND':'RIGID'}:${casts?'CAST':'CONTACT'}:${opacity}:${lightKey}`;
        // A clean publication still needs exact source order and group keys.
        // Use one cursor per existing batch, without building replacement members.
        if(verifyOnly){
          const batch=this.staticBatches.get(name),cursor=groups.get(batch)||0;
          const member=batch?.members[cursor];
          if(member?.mesh!==mesh||member.owner!==owner||mesh.isVisible!==false)return false;
          groups.set(batch,cursor+1);
          continue;
        }
        if(!groups.has(name))groups.set(name,{casts,opacity,lightNames:lightNames||[],windSway,members:[]});
        groups.get(name).members.push({owner,mesh,count,indices});
      }
    }
    if(verifyOnly){
      if(groups.size!==this.staticBatches.size)return false;
      for(const [batch,count] of groups)if(count!==batch.members.length)return false;
      return true;
    }
    return groups;
  }

  refreshBatchMemberTransform(member){
    // The only transform authority is the original scene mesh. Placement
    // changes refresh this cache; leaf deformation never moves the parent.
    member.worldMatrix=new Float32Array(member.mesh.computeWorldMatrix(true).m);
  }

  writeBatchMemberPositions(batch,member){
    const {mesh,count,offset}=member;
    // Reconstruct a hidden leaf source only when its row membership or
    // placement requires real CPU geometry. This is not a second animation.
    if(!batch.windAttributes)this.syncVegetationSourcePose(mesh);
    const positions=(batch.windAttributes?mesh.metadata?.leafSway?.rest:mesh.metadata?.leafSway?.positions)||mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind)||[];
    const m=member.worldMatrix;
    for(let i=0;i<count;i++){
      const p=i*3,d=(offset+i)*3,x=positions[p]||0,y=positions[p+1]||0,z=positions[p+2]||0;
      batch.positions[d]=m[0]*x+m[4]*y+m[8]*z+m[12];
      batch.positions[d+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
      batch.positions[d+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
    }
  }

  writeBatchMemberNormals(batch,member){
    const {mesh,count,offset}=member;
    const normals=mesh.getVerticesData(BABYLON.VertexBuffer.NormalKind)||[];
    const m=member.worldMatrix;
    for(let i=0;i<count;i++){
      const p=i*3,d=(offset+i)*3,nx=normals[p]||0,ny=normals[p+1]||0,nz=normals[p+2]||0;
      const x=m[0]*nx+m[4]*ny+m[8]*nz,
        y=m[1]*nx+m[5]*ny+m[9]*nz,
        z=m[2]*nx+m[6]*ny+m[10]*nz,
        length=Math.hypot(x,y,z)||1;
      batch.normals[d]=x/length;batch.normals[d+1]=y/length;batch.normals[d+2]=z/length;
    }
  }

  writeBatchMemberColors(batch,member){
    const {mesh,count,offset}=member;
    const colors=mesh.getVerticesData(BABYLON.VertexBuffer.ColorKind)||[];
    for(let i=0;i<count;i++){
      const c=i*4,d=(offset+i)*4;
      batch.colors[d]=colors[c]??1;batch.colors[d+1]=colors[c+1]??1;
      batch.colors[d+2]=colors[c+2]??1;batch.colors[d+3]=colors[c+3]??1;
    }
  }

  writeStaticMember(batch,member){
    this.refreshBatchMemberTransform(member);
    this.writeBatchMemberPositions(batch,member);
    this.writeGpuWindMember(batch,member);
    this.writeBatchMemberNormals(batch,member);
    this.writeBatchMemberColors(batch,member);
  }

  createStaticBatch(name,group){
    const members=group.members,vertexCount=members.reduce((n,m)=>n+m.count,0),
      indexCount=members.reduce((n,m)=>n+m.indices.length,0);
    const batch={members,positions:new Float32Array(vertexCount*3),
      normals:new Float32Array(vertexCount*3),colors:new Float32Array(vertexCount*4),
      indices:new (vertexCount>65535?Uint32Array:Uint16Array)(indexCount)};
    if(group.windSway&&this.gpuWindMaterial)batch.windAttributes={local:new Float32Array(vertexCount*4),x:new Float32Array(vertexCount*4),z:new Float32Array(vertexCount*4)};
    let vertex=0,index=0;
    for(const member of members){
      member.offset=vertex;
      this.writeStaticMember(batch,member);
      for(const local of member.indices)batch.indices[index++]=vertex+local;
      vertex+=member.count;
    }
    const mesh=new BABYLON.Mesh(`map-objects-batch-${name}`,this.scene),data=new BABYLON.VertexData();
    data.positions=batch.positions;data.normals=batch.normals;
    data.colors=batch.colors;data.indices=batch.indices;data.applyToMesh(mesh,true);
    mesh.material=batch.windAttributes?this.gpuWindMaterial:this.surfaceMaterial;mesh.isPickable=false;mesh.useVertexColors=true;
    mesh.hasVertexAlpha=false;mesh.receiveShadows=true;mesh.visibility=group.opacity;
    mesh.metadata={kind:"map-object-static-batch",castShadow:group.casts,
      windSwayBatch:group.windSway,localLightNames:group.lightNames,sourceMeshes:members.length};
    batch.mesh=mesh;
    if(batch.windAttributes){this.uploadGpuWindAttributes(batch);this.ensureWindBatchBounds(batch,this.gpuWindClock.w);}
    // Source meshes are never destroyed: weather, ground placement and
    // individual object interactions continue to modify the original buffers.
    for(const member of members)member.mesh.isVisible=false;
    return batch;
  }

  syncStaticBatches(dirty,lightBindings=null){
    if(!dirty.size&&this.staticBatches.size&&this.staticBatchMembers(lightBindings,true)){
      this.staticBatchStats={...this.staticBatchStats,rebuilds:0,removed:0,refreshed:0};
      return;
    }
    const groups=this.staticBatchMembers(lightBindings),allNames=new Set([...groups.keys(),...this.staticBatches.keys()]);
    let refreshed=0,rebuilds=0,removed=0,sourceMeshes=0;
    const matches=(prior,group)=>prior&&group?.members.length&&prior.members.length===group.members.length&&
      prior.members.every((member,i)=>member.mesh===group.members[i].mesh);
    // On mobile XL, retire all obsolete GPU batches before constructing any
    // replacements. Lighting can move one group into another name; an inline
    // dispose otherwise keeps the old group resident while building the new one.
    // Retain map entries for same-key replacement to preserve iteration order.
    if(this.retireObsoleteBatchesFirst){
      for(const [name,prior] of this.staticBatches){
        const group=groups.get(name);
        if(matches(prior,group))continue;
        prior.mesh?.dispose();
        if(!group?.members.length){this.staticBatches.delete(name);removed++;}
      }
    }
    for(const name of allNames){
      const group=groups.get(name),prior=this.staticBatches.get(name);
      if(!group?.members.length){if(prior){prior.mesh?.dispose();this.staticBatches.delete(name);removed++;}continue;}
      sourceMeshes+=group.members.length;
      const same=prior&&prior.members.length===group.members.length&&
        prior.members.every((member,i)=>member.mesh===group.members[i].mesh);
      if(!same){
        if(!this.retireObsoleteBatchesFirst)prior?.mesh?.dispose();
        this.staticBatches.set(name,this.createStaticBatch(name,group));
        rebuilds++;continue;
      }
      // Authoritative dirty reasons are produced by sync(): placement changes
      // geometry and normals, tint changes colours, contact changes geometry.
      // Wind is handled independently by updateVegetationWind() (position only).
      let positionChanged=false,normalChanged=false,colorChanged=false;
      for(const member of prior.members){
        // Placement affects the owner; colour/contact changes may affect only
        // one source mesh. Preserve owner-level flags for existing callers.
        const flags=(dirty.get(member.owner)||0)|(dirty.get(member.mesh)||0);
        if(!flags)continue;
        if(flags&BATCH_POSITION){
          this.refreshBatchMemberTransform(member);
          this.writeBatchMemberPositions(prior,member);this.writeGpuWindMember(prior,member);positionChanged=true;
        }
        if(flags&BATCH_NORMAL){this.writeBatchMemberNormals(prior,member);normalChanged=true;}
        if(flags&BATCH_COLOR){this.writeBatchMemberColors(prior,member);colorChanged=true;}
      }
      if(positionChanged){
        prior.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,prior.positions,false,false);
        prior.windBoundsDirty=true;
        if(prior.windAttributes){this.uploadGpuWindAttributes(prior);this.ensureWindBatchBounds(prior,this.gpuWindClock.w);}
        if(!group.windSway)prior.mesh.refreshBoundingInfo();
      }
      if(normalChanged)prior.mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind,prior.normals,false,false);
      if(colorChanged)prior.mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,prior.colors,false,false);
      if(positionChanged||normalChanged||colorChanged)refreshed++;
      // An eligible mesh created since the preceding sync becomes hidden
      // after a structural rebuild; stable entries remain invisible here.
      for(const member of prior.members)member.mesh.isVisible=false;
    }
    // Registry is fully rebuilt from the current canonical members; disposed
    // foliage cannot linger in the per-frame GPU update path.
    this.batchedSwayMembers.clear();
    let windSwayGroups=0,windSwaySources=0;
    for(const batch of this.staticBatches.values()){
      if(!batch.mesh.metadata?.windSwayBatch)continue;
      windSwayGroups++;
      for(const member of batch.members){
        // Membership and world basis share the one static batch lifecycle.
        this.batchedSwayMembers.set(member.mesh,{batch,member});windSwaySources++;
      }
    }
    this.windBatchMetrics.gpuGroups=[...this.staticBatches.values()].filter(b=>b.windAttributes).length;
    this.staticBatchStats={groups:this.staticBatches.size,sourceMeshes,
      drawCallsAvoided:sourceMeshes-this.staticBatches.size,rebuilds,removed,refreshed,
      windSwayGroups,windSwaySources};
  }

  createPassageTile(tile){
    const passage=tile.coveredPassage,key=tileKey(tile.x,tile.y);
    if(!this.passageRockMaterial){
      this.passageRockMaterial=this.mat("covered-passage-basalt",new BABYLON.Color3(.42,.385,.40));
      this.passageRockMaterial.ambientColor=new BABYLON.Color3(.25,.20,.22);
      this.passageRockMaterial.backFaceCulling=false;
    }
    // One open-ended stone arch per covered tile; no geometry participates in
    // battle picking. The canonical terrain below still owns clicks and pathing.
    const arch=new BABYLON.Mesh(`passage-roof-${key}`,this.scene);
    const walls=new BABYLON.Mesh(`passage-walls-${key}`,this.scene);
    const alongX=passage.axis==="X",h=UNIT_VISUAL_HEIGHT,b=groundY(tile);
    const outer=[[-.52,0],[-.55,.65],[-.51,1.03],[-.30,1.34],[-.08,1.45],[.23,1.38],[.49,1.12],[.55,.69],[.52,0]];
    const inner=[[-.40,0],[-.40,.62],[-.35,.86],[-.24,1.04],[-.06,1.11],[.18,1.06],[.34,.86],[.40,.62],[.40,0]];
    const reverse=hash01(passage.id)<.5?-1:1;
    const put=(buf,a,y,d)=>{
      const aWorld=a*TILE_SIZE*reverse,dWorld=d*TILE_SIZE;
      if(alongX)buf.push(tile.x*TILE_SIZE+dWorld,b+y*h,tile.y*TILE_SIZE+aWorld);
      else buf.push(tile.x*TILE_SIZE+aWorld,b+y*h,tile.y*TILE_SIZE+dWorld);
    };
    for(const [mesh,indicesWanted] of [[arch,[2,3,4,5]],[walls,[0,1,6,7]]]){
      const positions=[],indices=[],normals=[],colors=[];
      const push=(a,y,d,lum)=>{put(positions,a,y,d);colors.push(lum,.96*lum,.98*lum,1);};
      const quad=(points,lum)=>{
        const i=positions.length/3;for(const point of points)push(...point,lum);
        indices.push(i,i+1,i+2,i,i+2,i+3);
      };
      for(const i of indicesWanted){
        const [a,b]=[outer[i],outer[i+1]],[c,d]=[inner[i],inner[i+1]];
        const span=.501,light=.78+hash01(`${key}:${i}`)*.22;
        quad([[...a,-span],[...b,-span],[...b,span],[...a,span]],light);
        quad([[...c,span],[...d,span],[...d,-span],[...c,-span]],light*.61);
        for(const z of [-span,span])quad([[...a,z],[...c,z],[...d,z],[...b,z]],light*.88);
      }
      BABYLON.VertexData.ComputeNormals(positions,indices,normals);
      const data=new BABYLON.VertexData();Object.assign(data,{positions,indices,normals,colors});data.applyToMesh(mesh);
      mesh.material=this.passageRockMaterial;mesh.receiveShadows=true;mesh.isPickable=false;
      mesh.metadata={kind:"covered-passage",passageId:passage.id,tileX:tile.x,tileY:tile.y,
        part:mesh===arch?"roof":"wall"};
    }
    return {arch,walls,signature:`${passage.id}:${passage.axis}:${tile.elevation}`};
  }

  syncPassages(state,byKey){
    const covered=[...byKey.values()].filter(t=>t.coveredPassage);
    if(!covered.length&&!this.passageMeshes?.size)return;
    this.passageMeshes??=new Map();
    const cut=new Set();
    for(const u of state.units||[]){
      if(u.alive===false||u.friendlyToViewer!==true)continue;
      const at=byKey.get(tileKey(u.x,u.y))?.coveredPassage;
      if(at&&u.verticalLayer!=="AIR"&&u.verticalMode!=="FLYING")cut.add(at.id);
      // Selected friendly ground unit looking into an open mouth can click
      // through to the floor, but no hostile geometry controls the cutaway.
      if(!at&&u.selected===true&&u.verticalLayer!=="AIR"&&u.verticalMode!=="FLYING"){
        for(const t of covered){
          const p=t.coveredPassage;
          if(p.axis==="X"?t.y===u.y&&Math.abs(t.x-u.x)===1:t.x===u.x&&Math.abs(t.y-u.y)===1)cut.add(p.id);
        }
      }
    }
    const wanted=new Set();
    for(const tile of covered){
      const p=tile.coveredPassage,key=tileKey(tile.x,tile.y),signature=`${p.id}:${p.axis}:${tile.elevation}`;
      wanted.add(key);
      let entry=this.passageMeshes.get(key);
      if(entry?.signature!==signature){
        entry?.arch.dispose();entry?.walls.dispose();
        entry=this.createPassageTile(tile);this.passageMeshes.set(key,entry);
      }
      const opened=cut.has(p.id);
      entry.arch.visibility=opened?.11:1;
      entry.walls.visibility=opened?.48:1;
    }
    for(const [key,entry] of this.passageMeshes){
      if(wanted.has(key))continue;
      entry.arch.dispose();entry.walls.dispose();this.passageMeshes.delete(key);
    }
  }

  syncOpticalSilhouettes(state){
    const outlines=state?.presentation?.opticalSilhouettes||[];
    if(!outlines.length&&!this.opticalSilhouetteNodes?.size)return;
    this.opticalSilhouetteNodes??=new Map();
    const desired=new Set();
    for(const point of outlines){
      const {x,y,z,width,height}=point;
      if(![x,y,z,width,height].every(Number.isFinite))continue;
      const winged=point.contour==="WINGED_BOSS";
      const key=winged?`${tileKey(x,y)}:winged`:tileKey(x,y);desired.add(key);
      let mesh=this.opticalSilhouetteNodes.get(key);
      if(!mesh){
        this.opticalSilhouetteMaterial??=this.mat("optical-contact-grey",new BABYLON.Color3(.47,.48,.49));
        const mat=this.opticalSilhouetteMaterial;mat.disableLighting=true;mat.backFaceCulling=false;mat.alpha=.58;
        mat.emissiveColor=new BABYLON.Color3(.42,.43,.44);
        mesh=new BABYLON.TransformNode(`optical-silhouette-${key}`,this.scene);
        mesh.metadata={kind:"optical-silhouette"};
        const partMesh=(part)=>{
          part.parent=mesh;part.material=mat;
          // Blend after the gas layers, but leave the opaque terrain depth test
          // on. This is an unselectable outline, never an x-ray through cliffs.
          part.alphaIndex=SURFACE_RENDER_ORDER.SOURCE_GLOW;
          part.isPickable=false;part.receiveShadows=false;part.metadata={castShadow:false};
          return part;
        };
        const shape=(label,diameter,sx,sy,sz,h,px=0,pz=0)=>{
          const part=partMesh(BABYLON.MeshBuilder.CreateSphere(`optical-${key}-${label}`,{diameter,segments:6},this.scene));
          part.scaling.set(sx,sy,sz);part.position.set(px,h,pz);
        };
        if(winged){
          // Deliberately no model/ID/pose. The public encounter only carries
          // a generic broad wing/body/tail contour, not live combat data.
          shape("body",1,.85,.58,1.45,.53);
          shape("neck",1,.46,.86,.52,.9,0,.6);
          shape("head",1,.63,.42,.68,1.18,0,.84);
          shape("tail",1,.29,.31,1.25,.39,.1,-.86);
          for(const side of [-1,1]){
            const wing=partMesh(new BABYLON.Mesh(`optical-${key}-wing-${side}`,this.scene));
            const sign=side;
            const positions=[0,.58,.23,sign*.67,1.35,.12,sign*1.43,1.22,-.62,
              sign*.97,.84,-.4,sign*.42,.79,-.68,sign*.17,.53,-.47];
            const indices=[0,1,3,1,2,3,0,3,4,0,4,5];
            const normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,normals);
            const data=new BABYLON.VertexData();
            Object.assign(data,{positions,indices,normals});data.applyToMesh(wing);
          }
        }else{
          shape("body",.95,.82,1.22,.47,.77);
          shape("head",.42,1,1,.88,1.40);
        }
        this.opticalSilhouetteNodes.set(key,mesh);
      }
      const scale=Math.max(width,height);
      mesh.scaling.set(Math.max(1,width)*(winged?.62:.88),
        winged?Math.max(.25,Number(point.bodyHeight)||.25)*ELEVATION_HEIGHT/1.35:scale>1?1.35:1,
        Math.max(1,height)*.82);
      mesh.position.set((x+(width-1)/2)*TILE_SIZE,z*ELEVATION_HEIGHT,(y+(height-1)/2)*TILE_SIZE);
    }
    for(const [key,node] of this.opticalSilhouetteNodes)if(!desired.has(key)){
      node.dispose();this.opticalSilhouetteNodes.delete(key);
    }
  }

  syncBloodTrailMarkers(state){
    const marks=state?.presentation?.bloodTrailMarkers||[];
    if(!marks.length&&!this.bloodTrailMarkerNodes?.size)return;
    this.bloodTrailMarkerNodes??=new Map();
    const wanted=new Set(),tiles=state.map?.tiles||[];
    const width=Number(state.map?.width)||0;
    // Anonymous, non-pickable map overlays; no texture, rig, particles or
    // clone of any hidden actor. Update only when a snapshot is committed.
    for(const mark of marks){
      const {x,y,z}=mark;
      if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||!Number.isFinite(z))continue;
      const key=tileKey(x,y)+":"+String(mark.layer||"GROUND");
      wanted.add(key);let mesh=this.bloodTrailMarkerNodes.get(key);
      if(!mesh){
        this.bloodTrailMarkerMaterial??=this.mat("blood-trail-indicator",new BABYLON.Color3(.9,.05,.09));
        const mat=this.bloodTrailMarkerMaterial;
        mat.disableLighting=true;mat.emissiveColor=new BABYLON.Color3(.9,.03,.06);
        mat.alpha=.85;mat.backFaceCulling=false;mat.disableDepthWrite=true;
        mesh=BABYLON.MeshBuilder.CreateDisc("blood-trail-"+key,{radius:.20,tessellation:10},this.scene);
        mesh.material=mat;mesh.rotation.x=Math.PI/2;mesh.isPickable=false;
        mesh.receiveShadows=false;mesh.metadata={kind:"blood-trail-indicator",castShadow:false};
        mesh.alphaIndex=SURFACE_RENDER_ORDER.TACTICAL_OVERLAY;
        this.bloodTrailMarkerNodes.set(key,mesh);
      }
      const direct=tiles[y*width+x];
      const tile=direct?.x===x&&direct?.y===y?direct:null;
      // Surface glyph stays readable even for a submerged scent.
      const surface=Math.max(z,Number(tile?.elevation||0),Number(tile?.waterSurfaceZ??-Infinity));
      mesh.position.set(x*TILE_SIZE,surface*ELEVATION_HEIGHT+.08,y*TILE_SIZE);
    }
    for(const [key,mesh] of this.bloodTrailMarkerNodes)if(!wanted.has(key)){
      mesh.dispose();this.bloodTrailMarkerNodes.delete(key);
    }
  }

  sync(state){
    this.facilityViewerTeam=state?.presentation?.viewerOwner==="ENEMY"?"E":"P";
    this.syncOpticalSilhouettes(state);
    this.syncBloodTrailMarkers(state);
    this.vegetationWind=state?.presentation?.environment?.wind||null;
    const tiles=state?.map?.tiles||[],byKey=new Map(tiles.map(tile=>[tileKey(tile.x,tile.y),tile]));
    this.retireObsoleteBatchesFirst=tiles.length>=32*22&&
      getSceneGraphicsProfile(this.scene).id==="performance"&&isMobileGraphicsDevice();
    this.syncPassages(state,byKey);
    const objects=(state?.map?.objects||[]).filter(object=>!object.destroyed&&!object.carriedBy&&object.type!=="CORE");
    for(const tile of tiles)if(Number(tile.debrisMass||0)>.02)
      objects.push({id:`visual-debris:${tile.x},${tile.y}`,type:"RUBBLE",x:tile.x,y:tile.y});
    const alive=new Set();
    const updates={placed:0,tinted:0,contact:0,visibility:0};
    const dirtyBatches=new Map();
    const markBatch=(key,flags)=>dirtyBatches.set(key,(dirtyBatches.get(key)||0)|flags);
    for(const object of objects){
      const key=`OBJECT:${object.id}`,signature=this.signature(object),type=canonicalType(object);alive.add(key);
      let entry=this.nodes.get(key);
      if(!entry||entry.signature!==signature){
        this.disposeEntry(entry);entry=this.createEntry(object);this.nodes.set(key,entry);
        markBatch(key,BATCH_ALL);
      }
      const tile=byKey.get(tileKey(object.x,object.y));
      entry.gridRow=object.y;
      const placement=this.placementSignature(object,tile);
      const tint=this.tintProfileSignature(object,tile,byKey);
      const detail=this.detailSurfaceSignature(object,byKey);
      const positionChanged=entry.placementSignature!==placement;
      const tintChanged=positionChanged||entry.tintSignature!==tint;
      const detailChanged=positionChanged||entry.detailSignature!==detail;
      let detailMeshReplaced=false;
      if(positionChanged||tintChanged||detailChanged){
        if(positionChanged)markBatch(key,BATCH_POSITION|BATCH_NORMAL);
        // Soil/shore colour changes do not change the published terrain
        // triangle normals. Reuse the same geometric placement sample until
        // that actual terrain or the object's own position changes.
        const profile=this.groundProfile(object,tile,byKey,
          positionChanged?null:entry.groundGeometry);
        if(positionChanged){
          this.place(entry,object,tile,profile);
          entry.groundGeometry={height:profile.height,dx:profile.dx,dz:profile.dz};
          updates.placed++;
        }
        if(tintChanged&&type!=='HOLY_WING_BARRIER'&&type!=='EXPEDITION_PORTAL'){
          this.tintModel(entry,profile,mesh=>markBatch(mesh,BATCH_COLOR));updates.tinted++;
        }
        if(detailChanged&&type!=='EXPEDITION_PORTAL'){
          const floating=signature!=="SPRING"&&object.floatOnWater===true&&
            Number(tile?.waterDepth||0)>0&&tile?.waterSurfaceZ!=null;
          const previousDetailMesh=entry.detail;
          const flags=this.updateGroundDetail(entry,object,tile,byKey,profile,floating);
          detailMeshReplaced=previousDetailMesh!==entry.detail;
          if(flags&&entry.detail)markBatch(entry.detail,flags);
          updates.contact++;
        }
        entry.placementSignature=placement;
        entry.tintSignature=tint;
        entry.detailSignature=detail;
      }
      const visibility=type==="EXPEDITION_PORTAL"&&(!tile||tile.fogged)?0:(tile?.fogged?.24:1);
      // Newly created/replaced contact meshes must inherit existing LOS opacity.
      // An in-place colour/position update does not require rewalking all meshes.
      if(entry.visibility!==visibility||detailMeshReplaced){
        this.setNodeVisibility(entry.node,visibility);entry.visibility=visibility;updates.visibility++;
        // Membership/opacity is resolved by staticBatchMembers() below;
        // a fog-only change does not alter any vertex buffer.
      }
    }
    for(const[key,entry]of this.nodes){if(alive.has(key))continue;this.disposeEntry(entry);this.nodes.delete(key);}
    this.pendingBatchDirty=dirtyBatches;
    this.lastSyncUpdates=updates;
  }

  diagnostics(){
    const byType={};for(const entry of this.nodes.values()){const type=entry.node.metadata?.objectType||"UNKNOWN";byType[type]=(byType[type]||0)+1;}
    return{total:this.nodes.size,byType,lastSyncUpdates:this.lastSyncUpdates,
      staticBatch:{...this.staticBatchStats},windBatch:{...this.windBatchMetrics,gpuAvailable:!!this.gpuWindMaterial,gpuFailure:this.gpuWindCompileFailure??null},sharedSurfaceSampling:true,sharedVertexMaterial:true,proceduralPropMaterials:true,perObjectVisualCache:true,durabilityRebuild:false,springsTerrainAnchored:true};
  }
}
