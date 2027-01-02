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
