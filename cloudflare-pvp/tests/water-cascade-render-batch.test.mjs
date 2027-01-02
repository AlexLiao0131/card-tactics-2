import test from 'node:test';
import assert from 'node:assert/strict';
import {WaterRenderer} from '../../js/water-renderer.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';

test('cascade batch retire restores logical source visibility and owns only aggregate meshes',()=>{
 const renderer=Object.create(WaterRenderer.prototype);
 const source1={isVisible:false,isDisposed:()=>false};
 const source2={isVisible:false,isDisposed:()=>false};
 const dead={isVisible:false,isDisposed:()=>true};
 const calls=[];
 const aggregate={isDisposed:()=>false,dispose:(...args)=>calls.push(args)};
 renderer.cascadeRenderBatch={sources:[{mesh:source1,visible:true},{mesh:source2,visible:false},{mesh:dead,visible:true}],owned:[aggregate]};
 renderer.clearCascadeRenderBatch();
 assert.equal(renderer.cascadeRenderBatch,null);assert.equal(source1.isVisible,true);
 assert.equal(source2.isVisible,false);assert.equal(dead.isVisible,false);
 assert.deepEqual(calls,[[false,false]]);
 renderer.clearCascadeRenderBatch();assert.equal(calls.length,1);
});

test('clearing canonical cascade map retires render batch then source roots then prunes exact pool',()=>{
 const renderer=Object.create(WaterRenderer.prototype),history=[];
 const source={isVisible:false,isDisposed:()=>false};
 const geom={meshes:[source],isDisposed:()=>geom.meshes.length===0};
 const other={meshes:[{}],isDisposed:()=>false};
 renderer.cascadeImpactGeometries=new Map([['retire',geom],['live',other]]);
 renderer.cascadeRenderBatch={sources:[{mesh:source,visible:true}],owned:[{isDisposed:()=>false,dispose:()=>history.push('batch')}]};
 renderer.cascades=new Map([['edge',{root:{dispose:()=>{history.push('source');geom.meshes=[];assert.equal(source.isVisible,true);}}}]]);
 renderer.disposeMap(renderer.cascades);
 assert.deepEqual(history,['batch','source']);assert.equal(renderer.cascades.size,0);
 assert.equal(renderer.cascadeRenderBatch,null);assert.deepEqual([...renderer.cascadeImpactGeometries.keys()],['live']);
});

test('exact geometry pool distinguishes unrounded shape options and shares only live owned instances',()=>{
 const previous=globalThis.BABYLON;
 class Mesh {
  constructor(name){this.name=name;}
 }
 const geometry=(m)=>({meshes:[m],isDisposed(){return !this.meshes.length;},applyToMesh(v){v.geometry=this;this.meshes.push(v);}});
 let builds=0;
 globalThis.BABYLON={Mesh,MeshBuilder:{CreateTorus(name){builds++;const m=new Mesh(name);m.geometry=geometry(m);return m;}}};
 try{
  const renderer=Object.create(WaterRenderer.prototype);renderer.scene={};
  const options={diameter:1.12,thickness:0.021,tessellation:20};
  const a=renderer.createCascadeImpactRing('a',options),b=renderer.createCascadeImpactRing('b',{...options});
  assert.equal(builds,1);assert.equal(a.geometry,b.geometry);assert.notEqual(a,b);
  const c=renderer.createCascadeImpactRing('c',{...options,diameter:options.diameter+1e-13});
  assert.equal(builds,2);assert.notEqual(a.geometry,c.geometry);
  a.geometry.meshes=[];renderer.pruneCascadeImpactGeometry();
  assert.equal(renderer.cascadeImpactGeometries.size,1);
  const d=renderer.createCascadeImpactRing('d',options);
  assert.equal(builds,3);assert.notEqual(a.geometry,d.geometry);
 }finally{globalThis.BABYLON=previous;}
});



test('local light selection includes hidden logical cascade sources but never assigns unlit aggregate',()=>{
 const mesh=(id,x,metadata,isVisible)=>({uniqueId:id,name:'m'+id,metadata,isVisible,material:{maxSimultaneousLights:4},position:{x,y:0,z:0},isEnabled:()=>true,isDisposed:()=>false,computeWorldMatrix:()=>{},getBoundingInfo:()=>({boundingSphere:{centerWorld:{x,y:0,z:0},radiusWorld:.2}})});
 const near=mesh(1,0,{cascadeBatchSource:true},false),far=mesh(2,10,{cascadeBatchSource:true},false);
 const aggregate=mesh(3,0,{kind:'water-cascade-batch',localLightNames:[]},true);
 const foamAggregate=mesh(4,0,{kind:'water-cascade-foam-batch',localLightNames:[]},true);
 const lamp={name:'point',position:{x:0,y:0,z:0},range:2,metadata:{baseIntensity:1},intensity:1,enabled:true,includedOnlyMeshes:[],isDisposed:()=>false,isEnabled(){return this.enabled;},setEnabled(v){this.enabled=v;}};
 const scene={meshes:[near,far,aggregate,foamAggregate],lights:[lamp],getEngine:()=>({getCaps:()=>({maxUniformBuffersPerShaderStage:12})})};
 const r=Object.assign(Object.create(EnvironmentRenderer.prototype),{scene,fireLights:[lamp]});
 r.syncSpatialLightMembership();
 assert.deepEqual(r.cascadeSourceLightBindings.get(1),['point']);assert.deepEqual(r.cascadeSourceLightBindings.get(2),[]);
 assert.deepEqual(lamp.includedOnlyMeshes,[]);
 near.isVisible=true;r.syncSpatialLightMembership();assert.deepEqual(lamp.includedOnlyMeshes,[near]);
 near.isVisible=false;far.isVisible=true;lamp.position.x=10;r.syncSpatialLightMembership();
 assert.deepEqual(r.cascadeSourceLightBindings.get(1),[]);assert.deepEqual(r.cascadeSourceLightBindings.get(2),['point']);
 assert.deepEqual(lamp.includedOnlyMeshes,[far]);assert.equal(r.staticSourceLightBindings.size,0);
});

test('unsupported instancing capability always restores original sources rather than constructing a batch',()=>{
 const source={isVisible:false,isDisposed:()=>false};
 let disposed=0;const renderer=Object.assign(Object.create(WaterRenderer.prototype),{scene:{activeCamera:{},getEngine:()=>({getCaps:()=>({instancedArrays:false})})},cascadeRenderBatch:{sources:[{mesh:source,visible:true}],owned:[{isDisposed:()=>false,dispose:()=>disposed++}]}});
 assert.equal(renderer.syncCascadeRenderBatch(new Map()),true);
 assert.equal(renderer.cascadeRenderBatch,null);assert.equal(source.isVisible,true);assert.equal(disposed,1);
});


test('cascade render batches preserve exact local-light membership and rebuild when the binding changes',()=>{
 const prior=globalThis.BABYLON;
 const idMatrix={m:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],clone(){return this;},invert(){return this;},transpose(){return this;}};
 class Mesh {
  constructor(name){this.name=name;this.isVisible=true;}
  thinInstanceSetBuffer(){}
  isDisposed(){return this.disposed===true;}
  dispose(){this.disposed=true;}
 }
 class VertexData {applyToMesh(m){m.data=this;}}
 globalThis.BABYLON={Mesh,VertexData,VertexBuffer:{PositionKind:'p',NormalKind:'n',UVKind:'uv'}};
 try{
  const renderer=Object.assign(Object.create(WaterRenderer.prototype),{
   scene:{activeCamera:{},getEngine:()=>({getCaps:()=>({instancedArrays:true,uintIndices:true})})},
   cascades:new Map(),cascadeMaterial:{},foamMaterial:{},updateCascadeRenderBatch(){}
  });
  let id=0;
  const create=(shape)=>({
   uniqueId:++id,isVisible:true,cascadeBatchGeometryKey:shape,
   geometry:{copy:()=>({applyToMesh(){}})},getVerticesData(k){return k==='uv'?[0,0,1,0,0,1]:k==='n'?[0,1,0,0,1,0,0,1,0]:[0,0,0,1,0,0,0,0,1];},getIndices:()=>[0,1,2],
   computeWorldMatrix:()=>idMatrix,getWorldMatrix:()=>idMatrix,isDisposed:()=>false
  });
  const bindings=new Map(),original=[];
  for(let i=0;i<50;i++){
   const mesh=create(),foam=create('foam'),r1=create('rippleA'),r2=create(i===0?'unique-singleton':'rippleB');
   const sources=[mesh,foam,r1,r2];const names=i<25?['local-a']:['local-b'];
   for(const m of sources){bindings.set(m.uniqueId,names);original.push(m);}
   renderer.cascades.set(i,{mesh,impacts:[{foam,ripples:[r1,r2]}]});
  }
  assert.equal(renderer.syncCascadeRenderBatch(bindings),true);
  const first=renderer.cascadeRenderBatch;
  assert.equal(first.curtainGroups.length,2);assert.equal(first.groups.length,6);
  assert.equal(first.rings.length,149);assert.equal(first.curtains.length,50);
  assert.equal(original.filter(m=>m.isVisible).length,1);
  const verify=batch=>{
   for(const c of batch.curtainGroups)for(const row of c.rows)assert.deepEqual(c.mesh.metadata.localLightNames,bindings.get(row.m.uniqueId));
   for(const g of batch.groups)for(const m of g.members)assert.deepEqual(g.mesh.metadata.localLightNames,bindings.get(m.uniqueId));
  };
  verify(first);
  assert.equal(renderer.syncCascadeRenderBatch(bindings),false);assert.equal(renderer.cascadeRenderBatch,first);
  // Same mesh identity/order, different bound light: must not retain old group.
  for(const m of original.slice(0,20))bindings.set(m.uniqueId,['local-c']);
  assert.equal(renderer.syncCascadeRenderBatch(bindings),true);
  assert.notEqual(renderer.cascadeRenderBatch,first);assert(first.owned.every(m=>m.isDisposed()));
  verify(renderer.cascadeRenderBatch);assert.equal(renderer.cascadeRenderBatch.curtainGroups.length,3);
  renderer.clearCascadeRenderBatch();assert(original.every(m=>m.isVisible));assert.equal(renderer.cascadeRenderBatch,null);
 }finally{globalThis.BABYLON=prior;}
});


test('parametric cascade rings share tessellation and exact lighting while retaining original shape and depth-prepass material',()=>{
 const previous=globalThis.BABYLON;
 const idMatrix={m:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],clone(){return this;},invert(){return this;},transpose(){return this;}};
 class Vec {
  constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
  setAll(v){this.x=this.y=this.z=v;}
  scale(v){return new Vec(this.x*v,this.y*v,this.z*v);}
 }
 class Mesh{
  constructor(name){this.name=name;this.isVisible=true;this.buffers={};}
  setVerticesData(k,v){this.buffers[k]=v;}
  thinInstanceSetBuffer(k,v){this.buffers[k]=v;}
  isDisposed(){return this.disposed===true;}
  dispose(){this.disposed=true;}
 }
 class VertexData{
  applyToMesh(mesh){mesh.data=this;}
  static CreateTorus(opts){const x=new VertexData();x.options=opts;x.normals=[1,0,0];return x;}
 }
 class CustomMaterial{
  constructor(name){this.name=name;this.attrs=[];}
  AddAttribute(a){this.attrs.push(a);}
  Vertex_Definitions(code){this.definitions=code;}
  Vertex_Before_PositionUpdated(code){this.transform=code;}
 }
 globalThis.BABYLON={Mesh,VertexData,CustomMaterial,Vector3:Vec,Color3:Vec,VertexBuffer:{PositionKind:'p',NormalKind:'n',UVKind:'uv'}};
 try{
  const renderer=Object.assign(Object.create(WaterRenderer.prototype),{
   scene:{activeCamera:{},getEngine:()=>({webGLVersion:2,getCaps:()=>({instancedArrays:true,uintIndices:true,maxVertexAttribs:16})})},
   cascades:new Map(),cascadeMaterial:{},foamMaterial:{},updateCascadeRenderBatch(){}
  });
  let id=0;
  const create=(shape)=>({
   uniqueId:++id,isVisible:true,cascadeRingShape:shape,cascadeBatchGeometryKey:shape?JSON.stringify(shape):null,
   geometry:{copy:()=>({applyToMesh(){}})},getVerticesData(k){return k==='uv'?[0,0,1,0,0,1]:k==='n'?[0,1,0,0,1,0,0,1,0]:[0,0,0,1,0,0,0,0,1];},getIndices:()=>[0,1,2],
   computeWorldMatrix:()=>idMatrix,getWorldMatrix:()=>idMatrix,isDisposed:()=>false
  });
  const bindings=new Map();
  for(let i=0;i<50;i++){
   const mesh=create(),foam=create([.70+i*.006,.026+i*.0001,20]),r1=create([.85+i*.006,.02,18]),r2=create([1.00+i*.006,.02,18]);
   for(const m of [mesh,foam,r1,r2])bindings.set(m.uniqueId,i<25?['light-a']:['light-b']);
   renderer.cascades.set(i,{mesh,impacts:[{foam,ripples:[r1,r2]}]});
  }
  assert.equal(renderer.syncCascadeRenderBatch(bindings),true);
  const batch=renderer.cascadeRenderBatch;
  assert.equal(batch.groups.length,4);assert.equal(batch.rings.length,150);
  for(const g of batch.groups){
   assert.equal(g.mesh.metadata.parametricTorus,true);
   assert.equal(g.mesh.material.needDepthPrePass,true);
   assert.equal(g.mesh.material.alpha,.52);
   assert.equal(g.mesh.material.backFaceCulling,false);
   assert.deepEqual(g.mesh.material.attrs,['cascadeRingShape','cascadeRingTube']);
   assert.equal(g.mesh.data.options.diameter,1);assert.equal(g.mesh.data.options.thickness,.02);
   assert.equal(g.shape.length,g.members.length*2);
   assert(g.members.every(m=>m.cascadeRingShape[2]===g.mesh.data.options.tessellation));
   assert(g.members.every(m=>JSON.stringify(bindings.get(m.uniqueId))===JSON.stringify(g.mesh.metadata.localLightNames)));
  }
  const old=batch;renderer.clearCascadeRenderBatch();assert(old.owned.every(m=>m.isDisposed()));
 }finally{globalThis.BABYLON=previous;}
});

test('torus vertex reconstruction preserves radius and tube thickness across tessellation and dimensions',()=>{
 for(const seg of [18,20])for(let i=0;i<=seg;i++)for(let j=0;j<=seg;j++){
  const theta=i*Math.PI*2/seg-Math.PI/2,phi=j*Math.PI*2/seg+Math.PI;
  const normal=[Math.cos(phi)*Math.cos(theta),Math.sin(phi),-Math.cos(phi)*Math.sin(theta)];
  const center=[.5*Math.cos(theta),0,-.5*Math.sin(theta)];
  const p0=center.map((v,k)=>Math.fround(v+normal[k]*.01));
  for(const diameter of [.68,.83,1.04,1.24,1.5])for(const thickness of [.02,.031,.044]){
   const exact=center.map((v,k)=>Math.fround(v*diameter+normal[k]*thickness*.5));
   const reconstructed=p0.map((v,k)=>Math.fround((v-Math.fround(normal[k])*.01)*Math.fround(diameter)+Math.fround(normal[k])*Math.fround(thickness)*.5));
   assert(reconstructed.every((v,k)=>Math.abs(v-exact[k])<1e-6));
  }
 }
});
