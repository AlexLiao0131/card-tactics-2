// Reuse only assets proved byte-identical to main. Keep actor-specific variants.
const site=new URL('../../../',import.meta.url);
const aliases=Object.freeze({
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
