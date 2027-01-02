import test from 'node:test';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';
import assert from 'node:assert/strict';
import {TerrainRenderer} from '../../js/terrain-renderer.js';
import {VisualSurfaceResolver} from '../../js/visual-surface-resolver.js';

test('real fixed-seed night optical haze does not raise dry terrain into a diagonal sheet',()=>{
const deck=Array(20).fill('imperial_swordsman_card'),seed=1234;
const g=createOpeningGame({decks:[deck,deck],serverSeed:seed});
for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
beginCanonicalPlayerCardPhase(g);
const scenes={};
for(const timeOfDay of ['DAY','NIGHT']){
 g.environmentState=EnvironmentEngine.create({timeOfDay,moonlight:'NONE',weather:'CLEAR'});
 scenes[timeOfDay]=projectCanonicalRendererSnapshot(g,0,5);
}
class Mesh {
  constructor(name){this.name=name;this.buffers={};this.indices=[];this.uploads=[];}
  setIndices(v){this.indices=Array.from(v);}
  refreshBoundingInfo(){}
  isDisposed(){return false;}
  setVerticesData(k,v){this.buffers[k]=Array.from(v);this.uploads.push(k);}
  updateVerticesData(k,v){this.setVerticesData(k,v);}
  getVerticesData(k){return this.buffers[k];}
  getIndices(){return this.indices;}
  getTotalVertices(){return (this.buffers.position||[]).length/3;}
}
class VertexData {applyToMesh(m){m.indices=Array.from(this.indices);m.setVerticesData('position',this.positions);if(this.normals)m.setVerticesData('normal',this.normals);if(this.colors)m.setVerticesData('color',this.colors);if(this.uvs)m.setVerticesData('uv',this.uvs);}}
globalThis.BABYLON={Mesh,VertexData,VertexBuffer:{PositionKind:'position',NormalKind:'normal',ColorKind:'color',UVKind:'uv'}};
const fakeTerrain=()=>Object.assign(Object.create(TerrainRenderer.prototype),{scene:{},surfaceResolver:new VisualSurfaceResolver(),surfaceMaterial:{},cliffMaterial:{},textureBounds:{minX:-.5,minY:-.5,spanX:12,spanY:12},landformFragments:{surface:new Map(),cliffs:new Map()},landformWork:{surfaceRebuilt:0,surfaceReused:0,cliffRebuilt:0,cliffReused:0,topologyReused:0,topologyUploads:0},updateCounts:{surfaceBuilds:0,cliffBuilds:0},surfaceColorBindings:[],cliffColorBindings:[]});
const index=t=>new Map(t.map(v=>[`${v.x},${v.y}`,v]));
const meshes=(r,t,previous=[])=>{const by=index(t);return[r.buildSurface(t,by,previous[0]),r.buildCliffs(t,by,previous[1])];};
let baseline;
const summary={seed};
for(const [name,state] of Object.entries(scenes)){
 const t=state.map.tiles,r=fakeTerrain(),[ground,wall]=meshes(r,t);
 const geometry=[ground,wall].map(m=>[m.indices,m.buffers.position,m.buffers.normal]);
 if(baseline)assert.deepEqual(geometry,baseline);else baseline=geometry;
 const signatures=new Set();
 let duplicates=0,invalidNormals=0;
 for(let j=0;j<wall.indices.length;j+=3){
  const ids=wall.indices.slice(j,j+3),pts=ids.map(k=>wall.buffers.position.slice(k*3,k*3+3));
  const signature=pts.map(a=>a.join()).sort().join('|');
  if(signatures.has(signature))duplicates++;
  signatures.add(signature);
  const [a,b,d]=pts.map(pt=>pt.map((x,k)=>x-pts[0][k]));
  const n=wall.buffers.normal.slice(ids[0]*3,ids[0]*3+3);
  if(!(n.reduce((sum,x,k)=>sum+x*(b[(k+1)%3]*d[(k+2)%3]-b[(k+2)%3]*d[(k+1)%3]),0)<0))invalidNormals++;
 }
 const env=Object.assign(Object.create(EnvironmentRenderer.prototype),{surfaceResolver:r.surfaceResolver,scene:{},visibilityHazeMetrics:{meshBuilds:0}});
 const profile=env.visibilityHazeProfile(state),mesh=profile&&env.buildVisibilityHaze(state,profile);
 const data=summary[name]={duplicates,invalidNormals,profile,cliffs:wall.indices.length/3,ground:ground.indices.length/3,visible:t.filter(u=>u.atmosphericVisible).length};
 if(!mesh)continue;
 const {position:v,color:c}=mesh.buffers,idx=mesh.metadata.fullIndices,rows=[];
 const by=index(t),submitted=new Set();
 for(let j=0;j<mesh.indices.length;j+=3)submitted.add(mesh.indices.slice(j,j+3).join());
 for(let i=0;i<mesh.metadata.topIndexCount;i+=3){
  if(!submitted.has(idx.slice(i,i+3).join()))continue;
  const tile=t[Math.floor(i/54)],patch=env.surfaceHeightPatch(tile,by).flat();
  const verts=idx.slice(i,i+3).map(k=>{
   const [x,y,z]=v.slice(k*3,k*3+3),p=patch.find(p=>Math.abs(x-p.x)<1e-6&&Math.abs(z-p.z)<1e-6);
   return {x,y,z,alpha:c[k*4+3],lift:y-profile.height-.8*p.height};
  });
  if(r.surfaceResolver.waterSurfaceOf(tile)==null&&!tile.waterDepth&&!tile.snowDepth&&verts.some(a=>a.alpha>.1)&&verts.some(a=>a.lift>.5)){
   rows.push({tile:[tile.x,tile.y],i:i/3,verts,range:Math.max(...verts.map(a=>a.y))-Math.min(...verts.map(a=>a.y))})
  }
 }
 Object.assign(data,{conflicts:mesh.metadata.candidateBoundaryHeightConflicts,max:mesh.metadata.maxBoundaryHeightConflict,raised:rows.length,worst:rows.sort((a,b)=>b.range-a.range)[0]});
}
assert.equal(summary.DAY.profile,null);assert.equal(summary.NIGHT.raised,0);assert.ok(summary.NIGHT.conflicts>0);
assert.ok(summary.NIGHT.cliffs>0);
});

test('optical haze welds coplanar shared samples, splits physical steps and updates same-sized topology',()=>{
 class Mesh {
  constructor(name){this.name=name;this.buffers={};this.indices=[];this.indexUploads=0;}
  setIndices(v){this.indices=Array.from(v);this.indexUploads++;}
  setVerticesData(k,v){this.buffers[k]=Array.from(v);}
  updateVerticesData(k,v){this.setVerticesData(k,v);}
  getVerticesData(k){return this.buffers[k];}
  getTotalVertices(){return this.buffers.position.length/3;}
  refreshBoundingInfo(){}
  isDisposed(){return false;}
 }
 class VertexData {applyToMesh(m){m.indices=Array.from(this.indices);m.setVerticesData('position',this.positions);m.setVerticesData('color',this.colors);}}
 globalThis.BABYLON={Mesh,VertexData,VertexBuffer:{PositionKind:'position',ColorKind:'color'}};
 const env=Object.assign(Object.create(EnvironmentRenderer.prototype),{scene:{},surfaceResolver:{keyOf:(x,y)=>x+','+y,waterSurfaceOf:()=>null},visibilityHazeMaterial:{},visibilityHazeMetrics:{meshBuilds:0,geometryUpdates:0},surfaceLayerAmount:()=>0,
 surfaceHeightPatch:tile=>Array.from({length:4},(_,row)=>Array.from({length:4},(_,col)=>({x:2*tile.x-1+col*2/3,z:2*tile.y-1+row*2/3,height:tile.elevation,ox:col/3-.5,oz:row/3-.5})))});
 const profile={alpha:.6,color:[.1,.1,.1],height:.4};
 const tiles=heights=>({map:{tiles:heights.map((h,x)=>({x,y:0,elevation:h,atmosphericVisible:false}))}});
 const flat=env.buildVisibilityHaze(tiles([0,0]),profile);
 assert.equal(flat.getTotalVertices(),28);assert.equal(flat.metadata.fullIndexCount,108);assert.equal(flat.metadata.seamTriangles,0);assert.equal(flat.metadata.maxBoundaryHeightConflict,0);
 const a=env.buildVisibilityHaze(tiles([0,0,4]),profile);
 assert.equal(a.getTotalVertices(),44);assert.ok(a.metadata.maxBoundaryHeightConflict>3);assert.equal(a.metadata.seamTriangles,6);assert.equal(a.metadata.fullIndexCount,a.metadata.topIndexCount+18);
 const first=a.metadata.fullIndices.slice(),oldUploads=a.indexUploads;
 const b=env.buildVisibilityHaze(tiles([0,4,4]),profile,a);
 assert.equal(b,a);assert.equal(b.getTotalVertices(),44);assert.equal(b.metadata.seamTriangles,6);assert.notDeepEqual(b.metadata.fullIndices,first);assert.ok(b.indexUploads>oldUploads);
 assert.ok(b.buffers.position.every(Number.isFinite));
 for(let i=b.metadata.topIndexCount;i<b.metadata.fullIndexCount;i+=3){const v=b.metadata.fullIndices.slice(i,i+3).map(k=>b.buffers.position.slice(k*3,k*3+3));const xz=new Set(v.map(p=>p[0]+':'+p[2]));assert.equal(xz.size,2,'only vertical exact shared edge');}
});

test('expired night veil is disposed even if an unrelated surface rebuild fails at clear dawn',()=>{
 let disposed=0;
 const env=Object.assign(Object.create(EnvironmentRenderer.prototype),{
  lastState:{map:{id:'same'},round:8,presentation:{environment:{timeOfDay:'NIGHT',weather:'CLEAR'}}},
  visibilityHazeMesh:{dispose(){disposed++}},visibilityHazeSamples:[{}],
  syncAtmosphere(){},syncSurfaceLayers(){throw Error('simulated unrelated surface failure')}
 });
 const dawn={map:{id:'same'},round:9,presentation:{environment:{timeOfDay:'DAY',weather:'CLEAR'}}};
 assert.throws(()=>env.sync(dawn),/simulated unrelated/);
 assert.equal(disposed,1);assert.equal(env.visibilityHazeMesh,null);
});

test('changing optical seam topology retires the prior mesh and clear dawn leaves no veil',()=>{
 const scene={meshes:[]};
 class Mesh{
  constructor(name,scene){this.name=name;this.scene=scene;this.buffers={};this.indices=[];this.disposed=false;scene.meshes.push(this);}
  setIndices(v){this.indices=Array.from(v);}
  setVerticesData(k,v){this.buffers[k]=Array.from(v);}
  updateVerticesData(k,v){this.setVerticesData(k,v);}
  getVerticesData(k){return this.buffers[k];}
  getTotalVertices(){return this.buffers.position.length/3;}
  refreshBoundingInfo(){}
  isDisposed(){return this.disposed;}
  dispose(){this.disposed=true;this.scene.meshes=this.scene.meshes.filter(m=>m!==this);}
 }
 let failUpload=false;class VertexData{applyToMesh(m){if(failUpload)throw Error('upload failed');m.indices=Array.from(this.indices);m.setVerticesData('position',this.positions);m.setVerticesData('color',this.colors);}}
 globalThis.BABYLON={Mesh,VertexData,VertexBuffer:{PositionKind:'position',ColorKind:'color'}};
 const env=Object.assign(Object.create(EnvironmentRenderer.prototype),{scene,surfaceResolver:{keyOf:(x,y)=>x+','+y,waterSurfaceOf:()=>null},visibilityHazeMaterial:{},visibilityHazeMetrics:{meshBuilds:0,geometryUpdates:0},surfaceLayerAmount:()=>0,
 surfaceHeightPatch:tile=>Array.from({length:4},(_,row)=>Array.from({length:4},(_,col)=>({x:2*tile.x-1+col*2/3,z:2*tile.y-1+row*2/3,height:tile.elevation,ox:col/3-.5,oz:row/3-.5})))});
 const state=(heights,timeOfDay='NIGHT',weather='CLEAR')=>({presentation:{environment:{timeOfDay,weather,moonlight:'NONE'}},map:{tiles:heights.map((h,x)=>({x,y:0,elevation:h,atmosphericVisible:false}))}});
 const count=()=>scene.meshes.filter(m=>m.name==='weather-visibility-haze').length;
 env.syncVisibilityHaze(state([0,0,0]));const flat=env.visibilityHazeMesh;assert.equal(count(),1);
 failUpload=true;assert.throws(()=>env.syncVisibilityHaze(state([0,0,4])),/upload failed/);assert.equal(env.visibilityHazeMesh,flat);assert.equal(count(),1);failUpload=false;
 env.syncVisibilityHaze(state([0,0,4]));const cliff=env.visibilityHazeMesh;assert.notEqual(flat,cliff);
 assert.equal(flat.isDisposed(),true,'prior veil retired');assert.equal(count(),1,'one optical veil after topology growth');
 env.syncVisibilityHaze(state([0,4,4]));assert.equal(env.visibilityHazeMesh,cliff);assert.equal(count(),1,'same mesh reused');
 env.syncVisibilityHaze(state([0,0,0],'NIGHT','BLIZZARD'));assert.equal(cliff.isDisposed(),true);assert.equal(count(),1);
 env.syncVisibilityHaze(state([0,0,0],'DAY','FOG'));assert.equal(count(),1,'legitimate daytime fog stays');
 env.syncVisibilityHaze(state([0,0,0],'DAY','CLEAR'));assert.equal(env.visibilityHazeMesh,null);assert.equal(count(),0,'clear dawn has no veil');
});
