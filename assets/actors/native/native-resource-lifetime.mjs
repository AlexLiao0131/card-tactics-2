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
