// Reuse only assets proved byte-identical to main. Keep actor-specific variants.
const site=new URL('../../../',import.meta.url);
const aliases=Object.freeze({
  "assets/actors/native/reina/reference-assets/motion.glb": "assets/actors/native/livia/reference-assets/motion.glb",
  "assets/actors/native/reina/reference-assets/head.glb": "assets/actors/native/livia/reference-assets/head.glb",
  "assets/actors/native/reina/reference-assets/outfit.glb": "assets/actors/native/livia/reference-assets/outfit.glb",
  "assets/actors/native/reina/reference-assets/hair.glb": "assets/actors/native/livia/reference-assets/hair.glb",
  "assets/actors/native/reina/reference-assets/blouse.glb": "assets/actors/native/livia/reference-assets/blouse.glb",
  "assets/actors/native/reina/reference-assets/braid.glb": "assets/actors/native/livia/reference-assets/braid.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/motion.glb": "assets/actors/native/livia/reference-assets/motion.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/head.glb": "assets/actors/native/livia/reference-assets/head.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/outfit.glb": "assets/actors/native/livia/reference-assets/outfit.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/hair.glb": "assets/actors/native/livia/reference-assets/hair.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/blouse.glb": "assets/actors/native/livia/reference-assets/blouse.glb",
  "assets/actors/native/ophi-v2/lab/reference-assets/braid.glb": "assets/actors/native/livia/reference-assets/braid.glb",
  "assets/actors/native/kahn/lab/native-assets/blue.png": "livia-babylon-2d-lab-20261116/native-assets/blue.png",
  "assets/actors/native/kahn/lab/native-assets/darkleather.png": "livia-babylon-2d-lab-20261116/native-assets/darkleather.png",
  "assets/actors/native/kahn/lab/native-assets/darksteel.png": "livia-babylon-2d-lab-20261116/native-assets/darksteel.png",
  "assets/actors/native/kahn/lab/native-assets/feather.png": "livia-babylon-2d-lab-20261116/native-assets/feather.png",
  "assets/actors/native/kahn/lab/native-assets/gold.png": "livia-babylon-2d-lab-20261116/native-assets/gold.png",
  "assets/actors/native/kahn/lab/native-assets/leather.png": "livia-babylon-2d-lab-20261116/native-assets/leather.png",
  "assets/actors/native/kahn/lab/native-assets/model.bin": "livia-babylon-2d-lab-20261116/native-assets/model.bin",
  "assets/actors/native/kahn/lab/native-assets/model.json": "livia-babylon-2d-lab-20261116/native-assets/model.json",
  "assets/actors/native/kahn/lab/native-assets/steel.png": "livia-babylon-2d-lab-20261116/native-assets/steel.png",
  "assets/actors/native/kahn/lab/reference-assets/cape-lining.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-lining.png",
  "assets/actors/native/kahn/lab/reference-assets/cape-navy.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-navy.png",
  "assets/actors/native/kahn/lab/reference-assets/cape-source.json": "livia-babylon-2d-lab-20261116/reference-assets/cape-source.json",
  "assets/actors/native/leon/lab/native-assets/blue.png": "livia-babylon-2d-lab-20261116/native-assets/blue.png",
  "assets/actors/native/leon/lab/native-assets/darkleather.png": "livia-babylon-2d-lab-20261116/native-assets/darkleather.png",
  "assets/actors/native/leon/lab/native-assets/darksteel.png": "livia-babylon-2d-lab-20261116/native-assets/darksteel.png",
  "assets/actors/native/leon/lab/native-assets/feather.png": "livia-babylon-2d-lab-20261116/native-assets/feather.png",
  "assets/actors/native/leon/lab/native-assets/gold.png": "livia-babylon-2d-lab-20261116/native-assets/gold.png",
  "assets/actors/native/leon/lab/native-assets/leather.png": "livia-babylon-2d-lab-20261116/native-assets/leather.png",
  "assets/actors/native/leon/lab/native-assets/model.bin": "livia-babylon-2d-lab-20261116/native-assets/model.bin",
  "assets/actors/native/leon/lab/native-assets/model.json": "livia-babylon-2d-lab-20261116/native-assets/model.json",
  "assets/actors/native/leon/lab/native-assets/steel.png": "livia-babylon-2d-lab-20261116/native-assets/steel.png",
  "assets/actors/native/leon/lab/reference-assets/cape-lining.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-lining.png",
  "assets/actors/native/leon/lab/reference-assets/cape-navy.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-navy.png",
  "assets/actors/native/leon/lab/reference-assets/cape-source.json": "livia-babylon-2d-lab-20261116/reference-assets/cape-source.json",
  "assets/actors/native/livia/native-assets/blue.png": "livia-babylon-2d-lab-20261116/native-assets/blue.png",
  "assets/actors/native/livia/native-assets/darkleather.png": "livia-babylon-2d-lab-20261116/native-assets/darkleather.png",
  "assets/actors/native/livia/native-assets/darksteel.png": "livia-babylon-2d-lab-20261116/native-assets/darksteel.png",
  "assets/actors/native/livia/native-assets/feather.png": "livia-babylon-2d-lab-20261116/native-assets/feather.png",
  "assets/actors/native/livia/native-assets/gold.png": "livia-babylon-2d-lab-20261116/native-assets/gold.png",
  "assets/actors/native/livia/native-assets/leather.png": "livia-babylon-2d-lab-20261116/native-assets/leather.png",
  "assets/actors/native/livia/native-assets/model.bin": "livia-babylon-2d-lab-20261116/native-assets/model.bin",
  "assets/actors/native/livia/native-assets/model.json": "livia-babylon-2d-lab-20261116/native-assets/model.json",
  "assets/actors/native/livia/native-assets/steel.png": "livia-babylon-2d-lab-20261116/native-assets/steel.png",
  "assets/actors/native/livia/reference-assets/cape-lining.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-lining.png",
  "assets/actors/native/livia/reference-assets/cape-navy.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-navy.png",
  "assets/actors/native/livia/reference-assets/cape-source.json": "livia-babylon-2d-lab-20261116/reference-assets/cape-source.json",
  "assets/actors/native/ophi-v2/lab/native-assets/blue.png": "livia-babylon-2d-lab-20261116/native-assets/blue.png",
  "assets/actors/native/ophi-v2/lab/native-assets/darkleather.png": "livia-babylon-2d-lab-20261116/native-assets/darkleather.png",
  "assets/actors/native/ophi-v2/lab/native-assets/darksteel.png": "livia-babylon-2d-lab-20261116/native-assets/darksteel.png",
  "assets/actors/native/ophi-v2/lab/native-assets/feather.png": "livia-babylon-2d-lab-20261116/native-assets/feather.png",
  "assets/actors/native/ophi-v2/lab/native-assets/gold.png": "livia-babylon-2d-lab-20261116/native-assets/gold.png",
  "assets/actors/native/ophi-v2/lab/native-assets/leather.png": "livia-babylon-2d-lab-20261116/native-assets/leather.png",
  "assets/actors/native/ophi-v2/lab/native-assets/model.bin": "livia-babylon-2d-lab-20261116/native-assets/model.bin",
  "assets/actors/native/ophi-v2/lab/native-assets/model.json": "livia-babylon-2d-lab-20261116/native-assets/model.json",
  "assets/actors/native/ophi-v2/lab/native-assets/steel.png": "livia-babylon-2d-lab-20261116/native-assets/steel.png",
  "assets/actors/native/ophi-v2/lab/reference-assets/cape-lining.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-lining.png",
  "assets/actors/native/ophi-v2/lab/reference-assets/cape-navy.png": "livia-babylon-2d-lab-20261116/reference-assets/cape-navy.png",
  "assets/actors/native/ophi-v2/lab/reference-assets/cape-source.json": "livia-babylon-2d-lab-20261116/reference-assets/cape-source.json",
  "assets/actors/native/reina/native-assets/blue.png": "livia-babylon-2d-lab-20261116/native-assets/blue.png",
  "assets/actors/native/reina/native-assets/darkleather.png": "livia-babylon-2d-lab-20261116/native-assets/darkleather.png",
  "assets/actors/native/reina/native-assets/darksteel.png": "livia-babylon-2d-lab-20261116/native-assets/darksteel.png",
  "assets/actors/native/reina/native-assets/feather.png": "livia-babylon-2d-lab-20261116/native-assets/feather.png",
  "assets/actors/native/reina/native-assets/gold.png": "livia-babylon-2d-lab-20261116/native-assets/gold.png",
  "assets/actors/native/reina/native-assets/leather.png": "livia-babylon-2d-lab-20261116/native-assets/leather.png",
  "assets/actors/native/reina/native-assets/model.bin": "livia-babylon-2d-lab-20261116/native-assets/model.bin",
  "assets/actors/native/reina/native-assets/model.json": "livia-babylon-2d-lab-20261116/native-assets/model.json",
  "assets/actors/native/reina/native-assets/steel.png": "livia-babylon-2d-lab-20261116/native-assets/steel.png",
  "assets/actors/native/reina/reference-assets/cape-source.json": "livia-babylon-2d-lab-20261116/reference-assets/cape-source.json"
});
export function nativeSharedAsset(path,source){
 const original=new URL(path,source);
 if(original.origin!==site.origin||!original.pathname.startsWith(site.pathname))return original;
 const rel=original.pathname.slice(site.pathname.length);
 if(!Object.hasOwn(aliases,rel))return original;
 const asset=new URL(aliases[rel],site);
 asset.search=original.search;asset.hash=original.hash;
 return asset;
}

// Only material maps with verified identical decoded pixels opt in. Keep the
// PNG URLs for old clients, labs, and transport/decode failures.
const losslessMaps = new Set([
 ...['blue','darkleather','darksteel','feather','gold','leather','steel'].map(name=>'livia-babylon-2d-lab-20261116/native-assets/'+name+'.png'),
 ...['livia-babylon-2d-lab-20261116','assets/actors/native/reina'].flatMap(folder=>
   ['cape-navy.png','cape-lining.png'].map(file=>folder+'/reference-assets/'+file))
]);
const failedLosslessMaps = new WeakMap();
export function nativeLosslessTextureURL(original) {
 if(original.origin!==site.origin || !original.pathname.startsWith(site.pathname) ||
    !losslessMaps.has(original.pathname.slice(site.pathname.length))) return null;
 const result = new URL(original);
 result.pathname = result.pathname.slice(0,-4)+'.webp';
 result.search = '?ct2tex=lossless-v1';
 return result;
}

export async function loadNativeSharedTexture(B,scene,original,owner,{invertY,samplingMode=B.Texture.TRILINEAR_SAMPLINGMODE}={}) {
 const closed=()=>scene.isDisposed||owner?.isDisposed?.();
 const load=url=>new Promise((resolve,reject)=>{
  if(closed()) {reject(Error('Native texture owner closed'));return;}
  let texture,sceneDispose,ownerDispose,settled=false;
  const unsubscribe=()=>{
   if(sceneDispose)scene.onDisposeObservable.remove(sceneDispose);
   if(ownerDispose)owner.onDisposeObservable.remove(ownerDispose);
  };
  const finish=(error)=>{
   if(settled)return;
   settled=true;unsubscribe();
   if(error||closed()){texture?.dispose();reject(error||Error('Native texture owner closed'));}
   else resolve(texture);
  };
  const cancel=()=>finish(Error('Native texture owner closed'));
  sceneDispose=scene.onDisposeObservable.addOnce(cancel);
  ownerDispose=owner?.onDisposeObservable?.addOnce(cancel);
  try{
   texture=new B.Texture(url.href,scene,false,invertY,samplingMode,
     ()=>queueMicrotask(()=>finish()),
     (message,error)=>queueMicrotask(()=>finish(error||Error(message||'Native texture decode failed'))));
  }catch(error){finish(error);}
 });
 return withLosslessMap(scene,original,owner,load);
}

export function loadNativeSharedImage(scene,original){
 return withLosslessMap(scene,original,null,async url=>{
  const image=new Image();
  image.src=url.href;
  await image.decode();
  if(scene.isDisposed)throw Error('Native image scene closed');
  return image;
 });
}

async function withLosslessMap(scene,original,owner,load){
 const compressed=nativeLosslessTextureURL(original);
 if(compressed){
  let failed=failedLosslessMaps.get(scene);
  if(!failed){failed=new Set();failedLosslessMaps.set(scene,failed);}
  if(!failed.has(compressed.pathname)){
   try{return await load(compressed);}
   catch(error){
    if(scene.isDisposed||owner?.isDisposed?.())throw error;
    failed.add(compressed.pathname);
   }
  }
 }
 return load(original);
}
