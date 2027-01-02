import test from 'node:test';
import assert from 'node:assert/strict';
import {TerrainRenderer} from '../../js/terrain-renderer.js';
import {VisualSurfaceResolver} from '../../js/visual-surface-resolver.js';
import {MapObjectRenderer} from '../../js/map-object-renderer.js';
import {BabylonRenderer} from '../../js/babylon-renderer.js';
class Mesh {
  constructor(name){this.name=name;this.buffers={};this.indices=[];this.uploads=[];}
  setVerticesData(k,v){this.buffers[k]=Array.from(v);this.uploads.push(k);}
  updateVerticesData(k,v){this.setVerticesData(k,v);}
  getVerticesData(k){return this.buffers[k];}
  getIndices(){return this.indices;}
  getTotalVertices(){return (this.buffers.position||[]).length/3;}
}
class VertexData {applyToMesh(m){m.indices=Array.from(this.indices);m.setVerticesData('position',this.positions);m.setVerticesData('normal',this.normals);if(this.uvs)m.setVerticesData('uv',this.uvs);}}
globalThis.BABYLON={Mesh,VertexData,VertexBuffer:{PositionKind:'position',NormalKind:'normal',ColorKind:'color',UVKind:'uv'}};
const fakeTerrain=()=>Object.assign(Object.create(TerrainRenderer.prototype),{scene:{},surfaceResolver:new VisualSurfaceResolver(),surfaceMaterial:{},cliffMaterial:{},textureBounds:{minX:-.5,minY:-.5,spanX:12,spanY:12},landformFragments:{surface:new Map(),cliffs:new Map()},landformWork:{surfaceRebuilt:0,surfaceReused:0,cliffRebuilt:0,cliffReused:0,topologyReused:0,topologyUploads:0},updateCounts:{surfaceBuilds:0,cliffBuilds:0},surfaceColorBindings:[],cliffColorBindings:[]});
function tiles(){return Array.from({length:144},(_,i)=>{const x=i%12,y=Math.floor(i/12);return{x,y,elevation:x===5&&y===5?4:x===5&&y===6?2:0,terrain:'PLAIN',material:'SOIL',waterDepth:0,soilMoisture:0};});}
const index=t=>new Map(t.map(v=>[`${v.x},${v.y}`,v]));
const meshes=(r,t,previous=[])=>{const by=index(t);return[r.buildSurface(t,by,previous[0]),r.buildCliffs(t,by,previous[1])];};
function equalMesh(actual,expected){assert.deepEqual(actual.indices,expected.indices);assert.deepEqual(actual.buffers,expected.buffers);assert.deepEqual(actual.metadata,expected.metadata);}
function geomContent(map){return [...map].map(([k,{revision,...data}])=>[k,data]).sort(([a],[b])=>a.localeCompare(b));}
test('one changed elevation rebuilds only the conservative two-cell halo, equals full cold geometry and retains unaffected registry identity',()=>{
  const t=tiles(),r=fakeTerrain(),old=meshes(r,t),untouched=r.surfaceResolver.getRenderedSurfaceGeometry(t[0]);
  const cliffKey=r.surfaceResolver.cliffGeometryKey(t[0],{id:'N'}),untouchedCliff=r.surfaceResolver.renderedCliffGeometry.get(cliffKey);
  t[5+5*12].elevation-=.12;
  const updated=meshes(r,t,old),fresh=fakeTerrain(),full=meshes(fresh,t);
  assert.equal(r.landformWork.surfaceRebuilt,144+25);assert.equal(r.landformWork.cliffRebuilt,144+25);
  assert.equal(r.landformWork.surfaceReused,119);assert.equal(r.landformWork.cliffReused,119);
  assert.equal(r.surfaceResolver.getRenderedSurfaceGeometry(t[0]),untouched);
  assert.equal(r.surfaceResolver.renderedCliffGeometry.get(cliffKey),untouchedCliff);
  assert.equal(updated[0],old[0]);assert.equal(updated[1],old[1]);
  assert.equal(r.landformWork.topologyReused,2);
  equalMesh(updated[0],full[0]);equalMesh(updated[1],full[1]);
  assert.deepEqual(geomContent(r.surfaceResolver.renderedSurfaceGeometry),geomContent(fresh.surfaceResolver.renderedSurfaceGeometry));
  assert.deepEqual(geomContent(r.surfaceResolver.renderedCliffGeometry),geomContent(fresh.surfaceResolver.renderedCliffGeometry));
});
test('material-only change outside changed height halo recolors cached geometry exactly and preserves its revision',()=>{
  const t=tiles(),r=fakeTerrain(),old=meshes(r,t),prior=r.surfaceResolver.getRenderedSurfaceGeometry(t[0]);
  t[0].terrain='MUD';t[0].soilMoisture=.45;t[0].fogged=true;t[5+5*12].elevation-=.1;
  const updated=meshes(r,t,old),fresh=fakeTerrain(),full=meshes(fresh,t);
  equalMesh(updated[0],full[0]);equalMesh(updated[1],full[1]);
  assert.equal(r.surfaceResolver.getRenderedSurfaceGeometry(t[0]),prior);
});
test('minimum elevation change invalidates boundary wall footprints and cliff topology crossing matches cold build',()=>{
  const t=tiles(),r=fakeTerrain(),old=meshes(r,t);t[5+5*12].elevation=.5;t[9+9*12].elevation=-.4;
  const updated=meshes(r,t,old),full=meshes(fakeTerrain(),t);
  equalMesh(updated[0],full[0]);equalMesh(updated[1],full[1]);assert.ok(r.landformWork.topologyUploads>=3);
});
test('GPU wind batches update only a mutable clock at animation time, not CPU vertices or buffers',()=>{
  let uploads=0,clock=null,bounds=0;
  const batch={windAttributes:{},mesh:{updateVerticesData:()=>uploads++}},source={metadata:{leafSway:{weights:[1]}},isEnabled:()=>true};
  const r=Object.assign(Object.create(MapObjectRenderer.prototype),{vegetationTime:0,vegetationFrameTime:0,vegetationWasCalm:true,vegetationWind:{strength:1,x:3,y:4},gpuWindClock:{set:(...v)=>clock=v},gpuWindMaterial:{},staticBatches:new Map([['a',batch]]),vegetationSways:new Set([source]),batchedSwayMembers:new Map([[source,{batch}]]),windBatchMetrics:{gpuGroups:0,gpuUniformTicks:0,positionUploads:0},ensureWindBatchBounds:()=>bounds++});
  r.updateVegetationWind(.04);assert.equal(uploads,0);assert.equal(r.windBatchMetrics.positionUploads,0);assert.deepEqual(clock,[.04,.6,.8,1]);assert.equal(bounds,1);
  r.vegetationWind={strength:0,x:0,y:0};r.updateVegetationWind(.04);assert.equal(clock[3],0);assert.equal(uploads,0);
});
test('GPU leaf attributes encode the original transformed, weighted displacement including default bush amplitude',()=>{
  const batch={windAttributes:{local:new Float32Array(4),x:new Float32Array(4),z:new Float32Array(4)}};
  const member={count:1,offset:0,worldMatrix:[2,0,0,0,0,1,0,0,0,0,3,0,0,0,0,1],mesh:{metadata:{leafSway:{weights:[.5],phase:1,localWindBasis:{xx:.5,xz:0,zx:0,zz:1/3}}}}};
  MapObjectRenderer.prototype.writeGpuWindMember(batch,member);
  assert.equal(batch.windAttributes.x[0],Math.fround(2*.5*.022));assert.equal(batch.windAttributes.z[2],Math.fround(3*.5*.022));
  assert.equal(batch.windAttributes.x[3],1);assert.equal(batch.windAttributes.z[3],Math.fround(1.9));
});
test('grass animation uses clock only on GPU path, with calm state resetting the bend',()=>{
  let writes=0,last=null;const r=Object.assign(Object.create(TerrainRenderer.prototype),{grassTime:0,grassFrameTime:0,grassWasCalm:true,grassGpuWind:true,grassWindClock:{set:(...a)=>last=a},grassWindMetrics:{uniformTicks:0},grassMesh:{isEnabled:()=>true,updateVerticesData:()=>writes++},grassWind:{strength:2,x:0,y:-1}});
  r.animateGrass(.04);assert.deepEqual(last,[.04,0,-1,2]);r.grassWind.strength=0;r.animateGrass(.04);assert.equal(last[3],0);assert.equal(writes,0);
});
test('single shadow target caches static frames, refreshes idle moving casters at 30 Hz and full-rate combat, invalidates on camera and snapshot changes',()=>{
  let resets=0;const target={refreshRate:1,resetRefreshCounter:()=>resets++,getSize:()=>({width:1024,height:1024})},cam={position:{x:0,y:0,z:0}},cache={dirty:true,lastRefreshAt:-Infinity,lastView:null,hasUnitCasters:false,hasWindCasters:false,scheduled:0,reused:0,fullRate:0,staticReuses:0};
  const r=Object.assign(Object.create(BabylonRenderer.prototype),{scene:{activeCamera:cam},sun:{},shadowGenerator:{getShadowMap:()=>target},shadowCache:cache,units:{activeAnimations:new Map(),animationQueues:new Map()}});
  r.prepareShadowRefresh(0);assert.equal(resets,1);assert.equal(target.refreshRate,0);
  r.prepareShadowRefresh(16);r.prepareShadowRefresh(100);assert.equal(resets,1);assert.equal(cache.staticReuses,2);
  cache.hasUnitCasters=true;r.prepareShadowRefresh(101);r.prepareShadowRefresh(117);r.prepareShadowRefresh(135);assert.equal(resets,3);
  r.units.activeAnimations.set('unit',{});r.prepareShadowRefresh(140);r.prepareShadowRefresh(145);assert.equal(resets,5);
  r.units.activeAnimations.clear();r.prepareShadowRefresh(146);assert.equal(resets,6);
  cam.position.x=1;r.prepareShadowRefresh(147);assert.equal(resets,7);
  cache.dirty=true;r.prepareShadowRefresh(148);assert.equal(resets,8);
});

test('mobile snapshots reuse only unchanged rigid shadows; wind, geometry, and moving cores invalidate',()=>{
 const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'iPhone'}});
 try{
  const material={uniqueId:1,alpha:1,getActiveTextures:()=>[]};
  const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const mesh={uniqueId:2,geometry:{uniqueId:3},material,computeWorldMatrix:()=>({m:matrix}),visibility:1};
  const target={renderList:[],getSize:()=>({width:512})};
  const r=Object.assign(Object.create(BabylonRenderer.prototype),{engine:{webGLVersion:2},scene:{},graphicsProfile:{id:'performance'},
   objectives:{cores:new Map([['core',mesh]])},shadowGenerator:{getShadowMap:()=>target},
   mapObjects:{staticBatchStats:{refreshed:0}},shadowCache:{dirty:true}});
  const step=()=>{r.shadowCache.dirty=false;r.syncShadows();return r.shadowCache.dirty;};
  assert.equal(step(),true);assert.equal(step(),false);
  matrix[12]=4;assert.equal(step(),true);assert.equal(step(),false);
  mesh.geometry={uniqueId:4};assert.equal(step(),true);assert.equal(step(),false);
  r.mapObjects.staticBatchStats.refreshed=1;assert.equal(step(),true);
  r.mapObjects.staticBatchStats.refreshed=0;assert.equal(step(),false);
  r.mapObjects.staticBatches=new Map([['leaf',{mesh:{...mesh,uniqueId:5,metadata:{windSwayBatch:true}}}]]);
  assert.equal(step(),true);assert.equal(step(),true);
 }finally{
  if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator;
 }
});

test('terrain lighting evidence reads only existing effect state, colors, textures and lights',()=>{
  const r=Object.assign(Object.create(BabylonRenderer.prototype),{
    scene:{getMeshByName:()=>({isEnabled:()=>true,material:{name:'terrain-surface',maxSimultaneousLights:8,mixTexture1:{name:'mix',isReady:()=>true},getEffect:()=>({isReady:()=>false,getCompilationError:()=> 'failed'}),isReady(){throw Error('must not force shader compilation');}},_lightSources:[{name:'sun',intensity:.82,isEnabled:()=>true}]}),activeCamera:{position:{x:1,y:2,z:3}}},
    lastState:{revision:17,presentation:{environment:{timeOfDay:'DAY',weather:'CLEAR'}}},terrain:{surfaceColors:new Float32Array([0,0,0,1,.5,.6,.7,1])},engine:{getCaps:()=>({maxUniformBuffersPerShaderStage:12}),_gl:{isContextLost:()=>false}},
    shadowCache:{actualPasses:5},environment:{visibilityHazeMesh:null,lightFieldCells:12}
  });
  const visual=r.captureTerrainLightingDiagnostics();
  assert.equal(visual.timeOfDay,'DAY');assert.equal(visual.terrain.effect.ready,false);
  assert.equal(visual.terrain.effect.error,'failed');assert.equal(visual.terrain.colors.dark,1);
  assert.equal(visual.terrain.colors.samples,2);assert.equal(visual.terrain.lights[0].name,'sun');
  assert.equal(visual.stageUniformCap,12);assert.equal(visual.haze,false);
});

test('clear dawn retains sunlight independent of the authoritative zero daytime moon exposure',()=>{
 const old=globalThis.BABYLON;
 class Color3{constructor(r,g,b){Object.assign(this,{r,g,b})}scale(n){return new Color3(this.r*n,this.g*n,this.b*n)}}
 globalThis.BABYLON={Color3};
 try{
  const r=Object.assign(Object.create(BabylonRenderer.prototype),{scene:{},hemi:{},sun:{},fill:{},shadowGenerator:{setDarkness(){}},visualDayNightBlend:0,visualDayNightTarget:0});
  const sync=(timeOfDay,exposure,blend,weather='CLEAR')=>{
   r.visualDayNightBlend=blend;r.visualDayNightTarget=timeOfDay==='DAY'?0:1;
   r.syncLighting({presentation:{environment:{timeOfDay,weather,moonlight:'PARTIAL',moonExposure:exposure}}});
   return r.sun.intensity;
  };
  assert.equal(sync('DAY',0,0),.82);
  assert.equal(sync('DAY',0,0,'HEAVY_RAIN'),.28);
  const night=sync('NIGHT',.5,1);
  assert.ok(Math.abs(night-.1*(.3+1.25*.5))<1e-12);
  assert.ok(Math.abs(sync('DAY',0,.5)-(.82+night)/2)<1e-12);
  assert.equal(sync('DAY',0,0),.82);
  assert.ok(Math.abs(sync('NIGHT',0,1)-.03)<1e-12);
  assert.equal(sync('DAY',0,0),.82);
 }finally{globalThis.BABYLON=old}
});

test('terrain diagnostics detects orphan haze even if the main handle was already cleared',()=>{
 const owned={name:'weather-visibility-haze',isDisposed:()=>false},orphan={name:owned.name,isDisposed:()=>false},retired={name:owned.name,isDisposed:()=>true};
 const r=Object.assign(Object.create(BabylonRenderer.prototype),{scene:{meshes:[owned,orphan,retired],getMeshByName:()=>({material:{name:'terrain-surface'}})},environment:{visibilityHazeMesh:owned},lastState:{presentation:{environment:{weather:'FOG',timeOfDay:'DAY'}}}});
 let v=r.captureTerrainLightingDiagnostics();
 assert.equal(v.hazeMeshCount,2);assert.equal(v.orphanHazeCount,1);
 assert.ok(v.flags.includes('ORPHAN_VISIBILITY_HAZE'));assert.ok(v.flags.includes('MULTIPLE_VISIBILITY_HAZE_MESHES'));
 r.scene.meshes=[orphan,retired];r.environment.visibilityHazeMesh=null;r.lastState.presentation.environment.weather='CLEAR';
 v=r.captureTerrainLightingDiagnostics();assert.equal(v.haze,false);assert.equal(v.hazeMeshCount,1);assert.equal(v.orphanHazeCount,1);
 assert.ok(v.flags.includes('DAY_CLEAR_HAZE_REMAINS'));
 r.scene.meshes=[retired];v=r.captureTerrainLightingDiagnostics();assert.equal(v.hazeMeshCount,0);assert.equal(v.orphanHazeCount,0);assert.deepEqual(v.flags,[]);
});
