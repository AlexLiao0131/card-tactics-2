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

export async function importNativeParts(B,scene,url,root){
 const pack=await B.SceneLoader.LoadAssetContainerAsync('',url,scene,undefined,'.glb');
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
 return shareExactGeometry(container.meshes.filter(m=>/^Ranger_(Feet|Bracers)(?:_primitive\d+)?$/.test(m.name)),scene,templateGeometryPools,geometry=>{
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
