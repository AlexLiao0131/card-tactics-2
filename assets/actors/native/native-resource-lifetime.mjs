import {getSceneGraphicsProfile,isMobileGraphicsDevice} from "../../../js/graphics-profile.js";
// Native assets are assembled from separate glTF packs and recolored in place.
// Track imported resources by ownership instead of sweeping the shared battle scene.
const ledgers=new WeakMap();

function ledger(root,scene){
 let owned=ledgers.get(root);
 if(owned)return owned;
 owned={materials:new Set(),textures:new Set(),groups:new Set(),skeletons:new Set(),importMaterials:new Set(),importTextures:new Set()};
 ledgers.set(root,owned);
 root.onDisposeObservable.addOnce(()=>{
   for(const group of owned.groups)if(scene.animationGroups.includes(group))group.dispose();
   for(const skeleton of owned.skeletons)if(scene.skeletons.includes(skeleton))skeleton.dispose();
   for(const material of owned.materials)if(scene.materials.includes(material))material.dispose(false,false);
   for(const texture of owned.textures)if(scene.textures.includes(texture))texture.dispose();
   ledgers.delete(root);
 });
 return owned;
}

export function ownNativeMaterial(root,scene,material,...textures){
 const owned=ledger(root,scene);
 owned.materials.add(material);
 for(const texture of textures)if(texture)owned.textures.add(texture);
}


const nativeMobileRoot=new URL('./',import.meta.url);
const nativeMobileMaps=Object.freeze({"livia/reference-assets/head.glb":{"file":"livia/reference-assets/head-mobile-nr.glb","sha256":"8ec3b695808759d65c0e25cde3deeb8b9e929a08c0a2d9acfc40efff030f3b68","count":3},"livia/reference-assets/outfit.glb":{"file":"livia/reference-assets/outfit-mobile-nr.glb","sha256":"91c4aab0531f1ce03834586ad707e228af6e5b1ad76225b5160a94496588cf81","count":4},"livia/reference-assets/blouse.glb":{"file":"livia/reference-assets/blouse-mobile-nr.glb","sha256":"a08abfe3af4e353af98b722379c8869bbeff7186d72169f0abef29161c9d58f5","count":2},"livia/reference-assets/hair.glb":{"file":"livia/reference-assets/hair-mobile-nr.glb","sha256":"6a73bb293c968f36fc027707c271b179dcada2756415f65c6b56766b6b5351be","count":2},"leon/lab/reference-assets/head.glb":{"file":"leon/lab/reference-assets/head-mobile-nr.glb","sha256":"2836a28cf8b7a7a3530ab20873cd26e53d3b01f12d4c50e966ab705dda043bf7","count":3},"leon/lab/reference-assets/outfit.glb":{"file":"leon/lab/reference-assets/outfit-mobile-nr.glb","sha256":"cb049b0f48f8e8c527ebb7e1376b76c69c7c320ad0d59f303ca3fc8384f10374","count":4},"leon/lab/reference-assets/hair.glb":{"file":"leon/lab/reference-assets/hair-mobile-nr.glb","sha256":"b2f9384223d5ef6db9ff6605cf6a75d01bf28877860f80fda674bd3f19e14da2","count":2},"kahn/lab/reference-assets/head.glb":{"file":"kahn/lab/reference-assets/head-mobile-nr.glb","sha256":"2836a28cf8b7a7a3530ab20873cd26e53d3b01f12d4c50e966ab705dda043bf7","count":3},"kahn/lab/reference-assets/outfit.glb":{"file":"kahn/lab/reference-assets/outfit-mobile-nr.glb","sha256":"cb049b0f48f8e8c527ebb7e1376b76c69c7c320ad0d59f303ca3fc8384f10374","count":4},"kahn/lab/reference-assets/hair.glb":{"file":"kahn/lab/reference-assets/hair-mobile-nr.glb","sha256":"b2f9384223d5ef6db9ff6605cf6a75d01bf28877860f80fda674bd3f19e14da2","count":2}});
const failedNativeMobile=new WeakMap();

export async function verifiedMobileNativePart(scene,original){
 const caps=scene?.getEngine?.()?.getCaps?.();
 if(!scene||getSceneGraphicsProfile(scene).id!=='performance'||!(caps?.astc||caps?.bptc)||!globalThis.crypto?.subtle)return null;
 const url=new URL(original,nativeMobileRoot);
 if(url.origin!==nativeMobileRoot.origin||!url.pathname.startsWith(nativeMobileRoot.pathname))return null;
 const key=url.pathname.slice(nativeMobileRoot.pathname.length);
 if(!Object.hasOwn(nativeMobileMaps,key))return null;
 let failures=failedNativeMobile.get(scene);
 if(!failures){failures=new Set();failedNativeMobile.set(scene,failures);}
 if(failures.has(key))return null;
 const route=nativeMobileMaps[key],controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),22000);
 try{
  const response=await fetch(new URL(route.file,nativeMobileRoot),{cache:'default',signal:controller.signal});
  if(!response.ok)throw Error('Native mobile texture HTTP '+response.status);
  const buf=await response.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==route.sha256)throw Error('Native mobile texture checksum mismatch');
  return {buf,count:route.count,reject(){failures.add(key);}};
 }catch(error){
  failures.add(key);
  globalThis.CardTacticsDiagnostics?.resourceBoundary?.('NATIVE_TEXTURE_FETCH_FALLBACK',{character:key});
  return null;
 }finally{clearTimeout(timeout);}
}

export async function importNativeParts(B,scene,url,root,source=null){
 const load=(asset)=>B.SceneLoader.LoadAssetContainerAsync('',asset,scene,undefined,'.glb');
 let pack;
 if(source?.mobile?.plain512){
  try{pack=await load(url);}
  catch(error){
   source.mobile.reject();
   if(root.isDisposed()||scene.isDisposed)throw error;
   const original=await source.original();
   const retry=URL.createObjectURL(new Blob([original.buf],{type:'model/gltf-binary'}));
   try{pack=await load(retry);}finally{URL.revokeObjectURL(retry);}
  }
 }else if(source?.mobile){
  try{
   pack=await load(url);
   const compressed=new Set(pack.textures.map(t=>t.getInternalTexture?.()).filter(t=>t?._uploadedCompressedFormat));
   if(compressed.size<source.mobile.count)throw Error('Native mobile textures did not remain GPU compressed');
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('NATIVE_TEXTURE_COMPRESSED_READY',{character:root.name});
  }catch(error){
   pack?.dispose();pack=null;source.mobile.reject();
   if(root.isDisposed()||scene.isDisposed)throw error;
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('NATIVE_TEXTURE_IMPORT_FALLBACK',{character:root.name});
   const original=await source.original();
   const retry=URL.createObjectURL(new Blob([original.buf],{type:'model/gltf-binary'}));
   try{pack=await load(retry);}finally{URL.revokeObjectURL(retry);}
  }
 }else pack=await load(url);
 if(root.isDisposed()||scene.isDisposed){pack.dispose();throw Error('Native actor scene closed');}
 const owned=ledger(root,scene);
 for(const group of pack.animationGroups)owned.groups.add(group);
 for(const skeleton of pack.skeletons)owned.skeletons.add(skeleton);
 for(const material of pack.materials){owned.materials.add(material);owned.importMaterials.add(material);}
 for(const texture of pack.textures){owned.textures.add(texture);owned.importTextures.add(texture);}
 pack.addAllToScene();
 for(const node of [...pack.meshes,...pack.transformNodes])if(!node.parent)node.parent=root;
 return pack;
}

const paletteSlots=['albedoTexture','metallicTexture','ambientTexture','reflectivityTexture','diffuseTexture'];
function materialTextures(material){
 return new Set([...(material.getActiveTextures?.()||[]),...paletteSlots.map(k=>material[k])].filter(Boolean));
}

// Babylon clones material textures even when the palette replaces them. Clean
// only copies detached during this edit, not the original material's maps.
export function nativePaletteEdit(original,copy,mesh){
 const old=materialTextures(original);
 const cloned=new Set([...materialTextures(copy)].filter(t=>!old.has(t)));
 let owner;
 for(let node=mesh;node&&!owner;node=node.parent)owner=ledgers.get(node);
 owner?.materials.add(copy);
 return (discardAll=false)=>{
   const used=discardAll?new Set():materialTextures(copy);
   for(const texture of used)if(!old.has(texture))owner?.textures.add(texture);
   for(const texture of cloned)if(!used.has(texture))texture.dispose();
 };
}


// Battle actors have finished replacing imported source materials when their
// factory returns. Release only that actor's detached import resources, never
// the scene, shared materials, or equipment on a currently disabled mesh.
export function releaseDetachedNativeImports(root,scene){
 const owner=ledgers.get(root);
 const result={materials:0,textures:0};
 if(!owner||root.isDisposed?.()||scene.isDisposed||!Array.isArray(scene.meshes))return result;
 const bound=new Set();
 const bind=material=>{
  if(!material||bound.has(material))return;
  bound.add(material);
  for(const child of material.subMaterials||[])bind(child);
 };
 for(const mesh of scene.meshes)bind(mesh.material);
 for(const group of scene.animationGroups||[])
  for(const animation of group.targetedAnimations||[])bind(animation.target);
 const existingMaterials=new Set(scene.materials);
 const retired=new Set([...owner.importMaterials].filter(material=>existingMaterials.has(material)&&!bound.has(material)));
 const retainedTextures=new Set([scene.environmentTexture,scene.environmentBRDFTexture].filter(Boolean));
 for(const material of [...existingMaterials,...bound])if(!retired.has(material))
  for(const texture of materialTextures(material))retainedTextures.add(texture);
 for(const group of scene.animationGroups||[])
  for(const animation of group.targetedAnimations||[])retainedTextures.add(animation.target);
 for(const material of retired){
  material.dispose(false,false);owner.importMaterials.delete(material);owner.materials.delete(material);result.materials++;
 }
 const existingTextures=new Set(scene.textures);
 for(const texture of owner.importTextures)if(existingTextures.has(texture)&&!retainedTextures.has(texture)&&!texture.isRenderTarget){
  texture.dispose();owner.importTextures.delete(texture);owner.textures.delete(texture);result.textures++;
 }
 return result;
}

// These palette canvases are immutable after creation. Reuse a completed
// canvas only within its owning rig: Babylon may force-dispose a rig's
// materials, so sharing this wrapper between rigs would be unsafe.
const paletteUvProps=['wrapU','wrapV','coordinatesIndex','coordinatesMode','uOffset','vOffset','uScale','vScale','uAng','vAng','wAng','uRotationCenter','vRotationCenter','wRotationCenter','level'];
export function createNativePaletteTexture(B,scene,mesh,name,canvas,pixels,original){
 const config=[original.hasAlpha,...paletteUvProps.map(key=>original[key])];
 let own;
 for(let node=mesh;node&&!own;node=node.parent)own=ledgers.get(node);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.putImageData(pixels,0,0);
 const data=pixels.data;
 let key,bucket;
 if(own){
   const words=new Uint32Array(data.buffer,data.byteOffset,data.byteLength/4);
   let hash=2166136261;
   // This is only a bucket selector, never the equivalence test. Sample
   // evenly so unique atlases avoid a second full traversal at deployment.
   const stride=Math.max(1,Math.floor(words.length/64));
   for(let i=0;i<words.length;i+=stride)hash=Math.imul(hash^words[i],16777619);
   key=canvas.width+':'+canvas.height+':'+(hash>>>0);
   const palette=own.palette??=new Map();
   bucket=palette.get(key)??[];
   let rendered;
   for(const {texture,config:previous} of bucket){
     if(!scene.textures.includes(texture)||!config.every((value,i)=>Object.is(value,previous[i])))continue;
     if(!Object.is(texture.hasAlpha,config[0])||texture.gammaSpace!==true||
        paletteUvProps.some((key,i)=>config[i+1]!==undefined&&!Object.is(texture[key],config[i+1])))continue;
     const existing=texture.getContext().getImageData(0,0,canvas.width,canvas.height).data;
     rendered??=ctx.getImageData(0,0,canvas.width,canvas.height).data;
     if(existing.length===rendered.length&&existing.every((value,i)=>value===rendered[i]))return texture;
   }
 }
 const texture=new B.DynamicTexture(name,canvas,scene,true,B.Texture.TRILINEAR_SAMPLINGMODE);
 texture.update(false);
 texture.gammaSpace=true;
 texture.hasAlpha=original.hasAlpha;
 for(const k of paletteUvProps)if(original[k]!==undefined)texture[k]=original[k];
 if(own){bucket.push({texture,config});own.palette.set(key,bucket);}
 return texture;
}

// Only the GPU geometry is shared. Each mesh keeps its transform, material,
// skeleton, bounds and pose. Babylon releases a shared Geometry when its last
// mesh leaves; the scene lookup only holds weak references.
const nativeGeometryPools=new WeakMap();
const templateGeometryPools=new WeakMap();
const meshOwnedTemplateGeometry=new WeakSet();

function exactGeometrySnapshot(mesh){
 const g=mesh.geometry;
 if(!g?.isReady?.()||g.isDisposed?.()||mesh.morphTargetManager||mesh.hasInstances||
    mesh.thinInstanceCount||mesh.hasThinInstances||mesh.isUnIndexed||
    (mesh.skeleton&&mesh.computeBonesUsingShaders!==true))return null;
 const verts=mesh.getTotalVertices(),idx=g.getIndices();
 const part=mesh.subMeshes?.[0];
 // Keep the default single full draw. Intentional per-material slices,
 // alternate bounds and per-instance geometry stay outside this pool.
 if(!verts||!idx?.length||mesh.subMeshes?.length!==1||part.materialIndex!==0||
    part.verticesStart!==0||part.verticesCount!==verts||part.indexStart!==0||part.indexCount!==idx.length)return null;
 const kinds=g.getVerticesDataKinds().sort();
 const data=[],layout=[];
 for(const kind of kinds){
   const b=g.getVertexBuffer(kind);
   if(!b||b.isUpdatable?.()!==false||b.getIsInstanced?.())return null;
   const v=g.getVerticesData(kind);
   if(!v?.length)return null;
   data.push(v);
   layout.push([kind,b.type,b.normalized,b.getSize(),b.byteStride,b.byteOffset,v.length]);
 }
 if(!kinds.includes('position'))return null;
 data.push(idx);
 const bias=g.boundingBias;
 const index32=g.getIndexBuffer?.()?.is32Bits;
 // The sample is a cheap lookup only; all elements must match to reuse.
 const hints=data.map(v=>[v.length,v[0],v[v.length>>2],v[v.length>>1],v[v.length-1]]);
 return {g,data,key:JSON.stringify([verts,index32,bias?.x,bias?.y,layout,hints])};
}
const sameNativeGeometry=(a,b)=>a.length===b.length&&a.every((v,i)=>
 v.length===b[i].length&&v.every((value,j)=>Object.is(value,b[i][j])));

export function shareNativeRigGeometry(root,scene){
 if(!root?.getChildMeshes)return {shared:0,retired:0};
 return shareExactGeometry(root.getChildMeshes(false),scene,nativeGeometryPools);
}

// AssetContainer.dispose also disposes every geometry on its ownership list,
// even when another container still has a mesh using it. At the first share,
// transfer geometry to Babylon's scene/mesh lifetime instead. applyToMesh
// registers it with the scene so context restoration can still rebuild it.
export function shareRosterTemplateGeometry(container,scene){
 if(!Array.isArray(container?.meshes)||!Array.isArray(container.geometries)||
    !scene?.pushGeometry||scene.isDisposed)return {shared:0,retired:0};
 const mobile=getSceneGraphicsProfile(scene).id==='performance'&&isMobileGraphicsDevice();
 const pool=container.meshes.filter(m=>/^Ranger_(Feet|Bracers)(?:_primitive\d+)?$/.test(m.name)||
   (mobile&&/^ct2-(?:colin|leon|livia|reina|ophi)-\d+-(?:Colin_Hauberk_Grab3D_CC0|Ranger_(?:Arms(?:_primitive\d+)?|Body|Belt_2)|Peasant_Body|Livia-ranger_quiver-0)$/.test(m.name)));
 return shareExactGeometry(pool,scene,templateGeometryPools,geometry=>{
   if(meshOwnedTemplateGeometry.has(geometry))return ()=>{};
   const owner=geometry._parentContainer;
   if(owner?.scene!==scene||!Array.isArray(owner?.geometries)||!owner.geometries.includes(geometry))return null;
   return ()=>{
     const i=owner.geometries.indexOf(geometry);
     if(i!==-1)owner.geometries.splice(i,1);
     geometry._parentContainer=null;
     meshOwnedTemplateGeometry.add(geometry);
   };
 });
}

function shareExactGeometry(meshes,scene,pools,prepareTransfer){
 if(typeof WeakRef!=='function')return {shared:0,retired:0};
 let pool=pools.get(scene);
 if(!pool){pool=new Map();pools.set(scene,pool);}
 let shared=0,retired=0;
 for(const mesh of meshes){
   const next=exactGeometrySnapshot(mesh);
   if(!next)continue;
   const bucket=(pool.get(next.key)??[]).filter(ref=>{
     const model=ref.deref();
     return model?.geometry&&!model.geometry.isDisposed?.()&&!model.isDisposed?.();
   });
   pool.set(next.key,bucket);
   let matched=false;
   for(const ref of bucket){
     const match=ref.deref();
     if(!match)continue;
     const previous=exactGeometrySnapshot(match);
     if(!previous||previous.key!==next.key)continue;
     if(previous.g===next.g){matched=true;break;}
     if(!sameNativeGeometry(previous.data,next.data))continue;
     const transfer=prepareTransfer?.(previous.g);
     if(prepareTransfer&&!transfer)continue;
     const bounds=mesh.getBoundingInfo?.();
     previous.g.applyToMesh(mesh);
     if(mesh.geometry!==previous.g)continue;
     transfer?.();
     if(bounds)mesh.setBoundingInfo(bounds);
     shared++;matched=true;
     if(next.g.meshes?.length===0&&!next.g.isDisposed?.()){
       next.g.dispose();retired++;
     }else if(next.g.isDisposed?.())retired++;
     break;
   }
   // Index every live member so the cache survives the first actor's removal,
   // without retaining any actor solely as a cache owner.
   if(!matched||!bucket.some(ref=>ref.deref()===mesh))bucket.push(new WeakRef(mesh));
 }
 return {shared,retired};
}

// Native parts share an actor pose only when Babylon's actual skin contracts
// match. Never share across actors, and leave props and unmatched rigs alone.
export function shareNativeActorSkeletons(root,scene,loaded){
 const [main,...parts]=loaded;
 const master=main?.r.skeletons?.length===1?main.r.skeletons[0]:null;
 if(!master||master.needInitialSkinMatrix!==false||!Array.isArray(scene.meshes))return loaded;
 const owned=ledgers.get(root);
 if(!owned?.skeletons.has(master))return loaded;
 const kept=[main];
 const isOwned=node=>{
  for(let p=node;p;p=p.parent)if(p===root)return true;
  return false;
 };
 const equal=(a,b)=>a&&b&&a.length===b.length&&Array.from(a).every((x,i)=>Number.isFinite(x)&&x===b[i]);
 const matrix=(a,b)=>equal(a?.m,b?.m);
 const mainBones=master.bones;
 const mainNodes=mainBones.map(b=>b.getTransformNode());
 const masterNames=new Map(mainNodes.map((n,i)=>[n,i]));
 if(mainNodes.some(n=>!n||!isOwned(n))||masterNames.size!==mainBones.length)return loaded;
 for(const part of parts){
  const source=part.r.skeletons?.length===1?part.r.skeletons[0]:null;
  if(!source||source===master||source.needInitialSkinMatrix!==false||source.bones.length!==mainBones.length||!owned.skeletons.has(source)){kept.push(part);continue;}
  const srcNodes=source.bones.map(b=>b.getTransformNode());
  const srcNames=new Map(srcNodes.map((n,i)=>[n,i]));
  const bound=scene.meshes.filter(m=>m.skeleton===source);
  // Do not freeze linked transforms with a rigid prop or non-joint child.
  // A glTF armature wrapper can stay under its own import unchanged.
  const match=srcNames.size===srcNodes.length&&bound.length>0&&bound.every(isOwned)&&source.bones.every((b,i)=>{
   const a=mainBones[i],n=srcNodes[i],ref=mainNodes[i];
   if(!n||!isOwned(n)||part.map.get(b.name)!==n||main.map.get(a.name)!==ref||b.name!==a.name||b.getIndex()!==a.getIndex()
     ||n.getChildren().some(c=>!srcNames.has(c)))return false;
   if(srcNames.get(n.parent)!==masterNames.get(ref.parent)
     ||source.bones.indexOf(b.getParent())!==mainBones.indexOf(a.getParent()))return false;
   return matrix(n.computeWorldMatrix(true),ref.computeWorldMatrix(true))
     &&matrix(b.getBaseMatrix(),a.getBaseMatrix())
     &&matrix(b.getAbsoluteInverseBindMatrix(),a.getAbsoluteInverseBindMatrix());
  });
  if(!match){kept.push(part);continue;}
  // Check complete shader matrix palettes before retiring the source owner.
  // This happens once, not on an animation frame.
  source.prepare(true);master.prepare(true);
  if(!equal(source.getTransformMatrices(bound[0]),master.getTransformMatrices(bound[0]))){kept.push(part);continue;}
  for(const mesh of bound)mesh.skeleton=master;
  source.dispose();
  owned.skeletons.delete(source);
  part.r.skeletons.length=0;
 }
 return kept;
}

const native512 = {"livia/reference-assets/head.glb":{"file":"livia/reference-assets/head-mobile512.glb","sha":"9f7a4e36c550eaecd790d4f3957c7d7935bc042ea159f7fe2bd8a0f231f42c5f"},"livia/reference-assets/outfit.glb":{"file":"livia/reference-assets/outfit-mobile512.glb","sha":"e591eb4914c0823d46c12f28017acb52afaf7bc618c12c051cbf8de8031a8462"},"livia/reference-assets/hair.glb":{"file":"livia/reference-assets/hair-mobile512.glb","sha":"b1e45b4dafe7afdf906e83f461c6000e8d115b995588904439a54af2fbb4059f"},"livia/reference-assets/blouse.glb":{"file":"livia/reference-assets/blouse-mobile512.glb","sha":"e56cf4e574c30580e0b7ff7bb67216e34a1602db9809e6e111827358de811be4"},"livia/reference-assets/braid.glb":{"file":"livia/reference-assets/braid-mobile512.glb","sha":"b1172c581ed15624e8d9834d3c08fe8466555ad5b73fa383cdd2477043b7b079"},"leon/lab/reference-assets/head.glb":{"file":"leon/lab/reference-assets/head-mobile512.glb","sha":"0959f2f7c69ee815e6d3defc175c8d553ea4870235fd64e6f7dadb65ac61b1f2"},"leon/lab/reference-assets/outfit.glb":{"file":"leon/lab/reference-assets/outfit-mobile512.glb","sha":"ca6ec4c8793810a35fb3107063ce573b8847b72bbe1eaa884129b575aff56475"},"leon/lab/reference-assets/hair.glb":{"file":"leon/lab/reference-assets/hair-mobile512.glb","sha":"8374cc7e343f5732aebbcc026e13832d45592a4aecb4e295ea0b1cda147347ed"},"kahn/lab/reference-assets/head.glb":{"file":"kahn/lab/reference-assets/head-mobile512.glb","sha":"0959f2f7c69ee815e6d3defc175c8d553ea4870235fd64e6f7dadb65ac61b1f2"},"kahn/lab/reference-assets/outfit.glb":{"file":"kahn/lab/reference-assets/outfit-mobile512.glb","sha":"ca6ec4c8793810a35fb3107063ce573b8847b72bbe1eaa884129b575aff56475"},"kahn/lab/reference-assets/hair.glb":{"file":"kahn/lab/reference-assets/hair-mobile512.glb","sha":"8374cc7e343f5732aebbcc026e13832d45592a4aecb4e295ea0b1cda147347ed"},"colin/lab/reference-assets/head-male.glb":{"file":"colin/lab/reference-assets/head-male-mobile512.glb","sha":"0959f2f7c69ee815e6d3defc175c8d553ea4870235fd64e6f7dadb65ac61b1f2"},"colin/lab/reference-assets/outfit-male.glb":{"file":"colin/lab/reference-assets/outfit-male-mobile512.glb","sha":"ca6ec4c8793810a35fb3107063ce573b8847b72bbe1eaa884129b575aff56475"},"colin/lab/reference-assets/hair-male.glb":{"file":"colin/lab/reference-assets/hair-male-mobile512.glb","sha":"8374cc7e343f5732aebbcc026e13832d45592a4aecb4e295ea0b1cda147347ed"},"colin/lab/reference-assets/colin-mail.glb":{"file":"colin/lab/reference-assets/colin-mail-mobile512.glb","sha":"afee880068b71694751358a426122cb0f313d4fdf1a7d5439701ffbf81a6f185"}};
const failed512 = new WeakMap();
export async function verifiedMobile512NativePart(scene,original){
 if(!scene||!isMobileGraphicsDevice()||getSceneGraphicsProfile(scene).id!=='performance'||!globalThis.crypto?.subtle)return null;
 const root=new URL('./',import.meta.url),url=new URL(original,root);
 if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return null;
 const key=url.pathname.slice(root.pathname.length),route=native512[key];
 if(!Object.hasOwn(native512,key))return null;
 let failures=failed512.get(scene);
 if(!failures){failures=new Set();failed512.set(scene,failures);}
 if(failures.has(key))return null;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);
 try{
  const response=await fetch(new URL(route.file,root),{cache:'default',signal:controller.signal});
  if(!response.ok)throw Error('Native 512 HTTP '+response.status);
  const buf=await response.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==route.sha)throw Error('Native 512 asset mismatch');
  return {buf,plain512:true,reject(){failures.add(key);}};
 }catch(error){failures.add(key);return null;}
 finally{clearTimeout(timer);}
}
