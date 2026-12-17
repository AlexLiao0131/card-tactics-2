import test from 'node:test';
import assert from 'node:assert/strict';
import {importNativeParts,nativePaletteEdit,releaseDetachedNativeImports} from '../../assets/actors/native/native-resource-lifetime.mjs';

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
