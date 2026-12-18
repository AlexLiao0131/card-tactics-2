import test from 'node:test';
import assert from 'node:assert/strict';
import {ownNativeMaterial,importNativeParts,nativePaletteEdit,releaseDetachedNativeImports,shareNativeActorSkeletons,shareNativeRigGeometry} from '../../assets/actors/native/native-resource-lifetime.mjs';

const item=(list)=>{const o={dies:0,dispose(){this.dies++;list?.splice(list.indexOf(this),1);}};list?.push(o);return o;};
test('palette replacements release only cloned textures no longer used by the material',()=>{
 const source=item(),oldAlbedoClone=item(),stillUsed=item(),replacement=item();
 const original={albedoTexture:source,ambientTexture:source};
 const copy={albedoTexture:oldAlbedoClone,ambientTexture:source,metallicTexture:stillUsed,
   getActiveTextures(){return [this.albedoTexture,this.ambientTexture,this.metallicTexture];}};
 const complete=nativePaletteEdit(original,copy);
 copy.albedoTexture=replacement;complete();
 assert.deepEqual([source,oldAlbedoClone,stillUsed,replacement].map(o=>o.dies),[0,1,0,0]);
});
test('actor disposal releases its orphaned import resources but preserves another actor and the scene',async()=>{
 const scene={textures:[],materials:[],animationGroups:[],skeletons:[]};
 const unrelated=item(scene.textures),mesh={parent:null},otherMesh={parent:null};
 const own={texture:item(scene.textures),material:item(scene.materials),group:item(scene.animationGroups),skeleton:item(scene.skeletons)};
 const other={texture:item(scene.textures),material:item(scene.materials),group:item(scene.animationGroups),skeleton:item(scene.skeletons)};
 const packs=[[own,mesh],[other,otherMesh]].map(([x,node])=>({textures:[x.texture],materials:[x.material],animationGroups:[x.group],skeletons:[x.skeleton],meshes:[node],transformNodes:[],added:0,addAllToScene(){this.added++;}}));
 const B={SceneLoader:{LoadAssetContainerAsync:async()=>packs.shift()}};
 const actor=()=>({isDisposed:()=>false,onDisposeObservable:{addOnce(fn){this.fire=fn;}}});
 const a=actor(),b=actor();
 const returned=await importNativeParts(B,scene,'a.glb',a);
 await importNativeParts(B,scene,'b.glb',b);
 assert.equal(returned.added,1);
 assert.equal(mesh.parent,a);assert.equal(otherMesh.parent,b);
 a.onDisposeObservable.fire();
 assert.deepEqual(Object.values(own).map(o=>o.dies),[1,1,1,1]);
 assert.deepEqual(Object.values(other).map(o=>o.dies),[0,0,0,0]);
 assert.equal(unrelated.dies,0);
 b.onDisposeObservable.fire();
 assert.deepEqual(scene.textures,[unrelated]);
});
test('late imports into a closed scene are never attached',async()=>{
 const pack={added:false,disposed:false,dispose(){this.disposed=true;},addAllToScene(){this.added=true;}};
 const B={SceneLoader:{LoadAssetContainerAsync:async()=>pack}};
 await assert.rejects(importNativeParts(B,{isDisposed:true},'actor.glb',{isDisposed:()=>false}),/scene closed/);
 assert.equal(pack.disposed,true);
 assert.equal(pack.added,false);
});


test('release detached native imports without touching disabled gear, other actors or shared textures',async()=>{
 const scene={textures:[],materials:[],animationGroups:[],skeletons:[],meshes:[]};
 const abandoned=item(scene.textures),shared=item(scene.textures),visibleTex=item(scene.textures),external=item(scene.textures),animTex=item(scene.textures);
 const mat=(...t)=>Object.assign(item(scene.materials),{getActiveTextures:()=>t});
 const old=mat(abandoned,shared),sword=mat(shared),body=mat(visibleTex),other=mat(external),animated=mat(animTex);
 const inactive={material:sword,isEnabled:()=>false},active={material:body},externalMesh={material:other};
 scene.meshes.push(inactive,active,externalMesh);
 scene.animationGroups.push({targetedAnimations:[{target:animated}]});
 const root={isDisposed:()=>false,onDisposeObservable:{addOnce(fn){this.fire=fn;}}};
 const pack={textures:[abandoned,shared,visibleTex,animTex],materials:[old,sword,body,animated],animationGroups:[],skeletons:[],meshes:[inactive,active],transformNodes:[],addAllToScene(){}};
 await importNativeParts({SceneLoader:{LoadAssetContainerAsync:async()=>pack}},scene,'a.glb',root);
 assert.deepEqual(releaseDetachedNativeImports(root,scene),{materials:1,textures:1});
 assert.equal(old.dies,1);assert.equal(abandoned.dies,1);
 for(const o of [sword,body,other,animated,shared,visibleTex,external,animTex])assert.equal(o.dies,0);
 assert.deepEqual(releaseDetachedNativeImports(root,scene),{materials:0,textures:0});
});

test('palette canvases share only identical pixels and UVs within one rig',async()=>{
 const {createNativePaletteTexture}=await import('../../assets/actors/native/native-resource-lifetime.mjs');
 const scene={textures:[],materials:[],meshes:[],animationGroups:[],skeletons:[]};
 const B={Texture:{TRILINEAR_SAMPLINGMODE:3},DynamicTexture:class{
  constructor(name,canvas){this.name=name;this.canvas=canvas;scene.textures.push(this);}
  update(flip){this.flip=flip;}
  getContext(){return this.canvas.getContext();}
  dispose(){scene.textures.splice(scene.textures.indexOf(this),1);}
 }};
 const root=()=>({onDisposeObservable:{addOnce(cb){this.fire=cb;}}});
 const a=root(),b=root();
 for(const root of [a,b])ownNativeMaterial(root,scene,{});
 const build=(parent,rgba,opt={wrapU:1,hasAlpha:false})=>{
  let current;const canvas={width:1,height:1,getContext:()=>({putImageData(p){current=p;},getImageData(){return current;}})};
  return createNativePaletteTexture(B,scene,{parent},'palette',canvas,{data:new Uint8ClampedArray(rgba)},opt);
 };
 const red=build(a,[255,0,0,255]);assert.equal(red,build(a,[255,0,0,255]));
 assert.notEqual(red,build(a,[255,1,0,255]));
 assert.notEqual(red,build(a,[255,0,0,255],{wrapU:0,hasAlpha:false}));
 assert.notEqual(red,build(b,[255,0,0,255]));
 assert.equal(scene.textures.length,4);
 assert.equal(red.flip,false);
});

test('native geometry only shares exact data, preserves mesh state and survives first actor removal',()=>{
 const geom=(position,mutable=false)=>{
  const data=Float32Array.from(position),idx=Uint16Array.from([0,1,2]);
  return {meshes:[],dead:false,isReady:()=>true,isDisposed(){return this.dead;},
   getIndices:()=>idx,getIndexBuffer:()=>({is32Bits:false}),getVerticesDataKinds:()=>['position'],
   getVertexBuffer:()=>({type:5126,normalized:false,getSize:()=>3,byteStride:12,byteOffset:0,isUpdatable:()=>mutable}),
   getVerticesData:()=>data,applyToMesh(mesh){
    if(mesh.geometry)mesh.geometry.meshes=mesh.geometry.meshes.filter(m=>m!==mesh);
    this.meshes.push(mesh);mesh.geometry=this;mesh.bounds='new';
   },dispose(){this.dead=true;}};
 };
 const make=(g,material)=>{const mesh={geometry:g,material,skeleton:{},computeBonesUsingShaders:true,bounds:{},subMeshes:[{materialIndex:0,verticesStart:0,verticesCount:3,indexStart:0,indexCount:3}],getTotalVertices:()=>3,getBoundingInfo(){return this.bounds;},setBoundingInfo(v){this.bounds=v;},isDisposed(){return !!this.dead;}};
  g.meshes.push(mesh);return mesh;};
 const values=[0,1,2,3,4,5,6,7,8],a=make(geom(values),'A'),b=make(geom(values),'B');
 const different=values.slice();different[5]=99;
 const notSame=make(geom(different),'C'),mutable=make(geom(values,true),'D'),cpu=make(geom(values),'E');cpu.computeBonesUsingShaders=false;
 const scene={},run=mesh=>shareNativeRigGeometry({getChildMeshes:()=>[mesh]},scene);
 const old=b.geometry,bounds=b.bounds,skeleton=b.skeleton;run(a);
 assert.deepEqual(run(b),{shared:1,retired:1});assert.equal(b.geometry,a.geometry);assert.equal(old.dead,true);
 assert.equal(b.bounds,bounds);assert.equal(b.material,'B');assert.equal(b.skeleton,skeleton);
 for(const m of [notSame,mutable,cpu]){assert.equal(run(m).shared,0);assert.notEqual(m.geometry,b.geometry);}
 a.dead=true;a.geometry.meshes=a.geometry.meshes.filter(m=>m!==a);
 const replacement=make(geom(values),'F');assert.equal(run(replacement).shared,1);assert.equal(replacement.geometry,b.geometry);
});

test('only equivalent actor-owned skin palettes share one pose, and detached skins retire once',async()=>{
 const scene={textures:[],materials:[],animationGroups:[],skeletons:[],meshes:[]};
 const root=()=>({isDisposed:()=>false,onDisposeObservable:{addOnce(fn){this.fire=fn;}}});
 const owner=root(),other=root();
 const build=async(parent,{bind=1,palette=1,prop=false}={})=>{
  const matrix=x=>({m:Float32Array.of(x,0,0,1)});
  const joint={parent,computeWorldMatrix:()=>matrix(1),getChildren:()=>prop?[{}]:[]};
  const b={name:'spine',getIndex:()=>0,getTransformNode:()=>joint,getParent:()=>null,
    getBaseMatrix:()=>matrix(1),getAbsoluteInverseBindMatrix:()=>matrix(bind)};
  const skin=Object.assign(item(scene.skeletons),{bones:[b],needInitialSkinMatrix:false,
    prepare(){},getTransformMatrices:()=>matrix(palette).m});
  const mesh={parent,skeleton:skin};
  const pack={textures:[],materials:[],animationGroups:[],skeletons:[skin],meshes:[mesh],transformNodes:[joint],addAllToScene(){scene.meshes.push(mesh);}};
  await importNativeParts({SceneLoader:{LoadAssetContainerAsync:async()=>pack}},scene,'skin.glb',parent);
  return {r:pack,map:new Map([[b.name,joint]]),mesh,skin};
 };
 const a=await build(owner),compatible=await build(owner),wrongBind=await build(owner,{bind:2}),wrongPalette=await build(owner,{palette:.5}),rigid=await build(owner,{prop:true}),foreign=await build(other);
 assert.deepEqual(shareNativeActorSkeletons(owner,scene,[a,compatible,wrongBind,wrongPalette,rigid,foreign]),[a,wrongBind,wrongPalette,rigid,foreign]);
 assert.equal(compatible.mesh.skeleton,a.skin);
 assert.equal(compatible.skin.dies,1);
 assert.deepEqual(compatible.r.skeletons,[]);
 for(const p of [wrongBind,wrongPalette,rigid,foreign])assert.equal(p.mesh.skeleton,p.skin);
 owner.onDisposeObservable.fire();
 assert.equal(compatible.skin.dies,1);
 assert.equal(foreign.skin.dies,0);
});


test('mobile fog cache reduces idle templates without disposing live or warming models',async()=>{
 const {RosterRenderPilot}=await import('../../js/roster-render-pilot.js');
 const pilot=new RosterRenderPilot({scene:{}});
 pilot.mobileFogCache=true;
 const record=(users,fogIdleAt)=>{
  const asset=item();
  return {users,fogIdleAt,asset,promise:Promise.resolve(asset)};
 };
 const oldest=record(0,1000),recent=record(0,2000),latest=record(0,3000);
 const visible=record(1,500),warm=record(0,500);
 pilot.cache=new Map(Object.entries({oldest,recent,latest,visible,warm}));
 pilot.warming={rec:warm};
 try{
  pilot.pruneMobileFog(3100);
  await Promise.resolve();
  assert.deepEqual([...pilot.cache.keys()],['recent','latest','visible','warm']);
  assert.equal(oldest.asset.dies,1);
  recent.users=1;recent.fogIdleAt=null;
  pilot.pruneMobileFog(7500);
  await Promise.resolve();
  assert.equal(latest.asset.dies,1);
  assert.equal(recent.asset.dies,0);
  assert.equal(visible.asset.dies,0);
  assert.equal(warm.asset.dies,0);
  assert.equal(pilot.retireTemplate('latest',latest),false);
 }finally{clearTimeout(pilot.fogExpiryTimer);}
});
