import {importNativeParts,shareNativeActorSkeletons,verifiedMobile512NativePart} from '../native-resource-lifetime.mjs';
import {parseGLB,verifyBlob} from './lab/motion-library-core.mjs';
import {getMobileChainmail} from '../chainmail-profile.mjs';
export const MALE_ASSETS=Object.freeze({
 head:['head-male.glb','573a307866ad59b58d4127665a92d7306eb78fef'],
 outfit:['outfit-male.glb','d815b1e49cce65d4d09852fd78491d62b8d753dc'],
 hair:['hair-male.glb','526959a3a6f5ee8dae7ef48b7310dc2579a0ae21'],mail:['colin-mail.glb','2303cc4244dd3522e628ed3b5d5a64099c09e6d4']
});
const boneNames=j=>j.skins[0].joints.map(i=>j.nodes[i].name);
export async function loadMale(B,scene,{hidden=false,sharePose=false}={}){
 const glbs=Object.fromEntries(await Promise.all(Object.entries(MALE_ASSETS).map(async([id,[path,hash]])=>{
  const sized=await verifiedMobile512NativePart(scene,new URL('./lab/reference-assets/'+path,import.meta.url));
  if(sized)return [id,{...parseGLB(sized.buf),mobile:sized,original:async()=>{
   if(id==='mail'){const lighter=await getMobileChainmail(scene);if(lighter)return parseGLB(lighter);}
   const response=await fetch(new URL('./lab/reference-assets/'+path,import.meta.url));
   if(!response.ok)throw Error('Missing '+path);
   return verifyBlob(await response.arrayBuffer(),hash);
  }}];
  if(id==='mail'){const lighter=await getMobileChainmail(scene);if(lighter)return [id,parseGLB(lighter)];}
  const response=await fetch(new URL('./lab/reference-assets/'+path,import.meta.url));if(!response.ok)throw Error('Missing '+path);
  return [id,await verifyBlob(await response.arrayBuffer(),hash)];
 })));
 const target=glbs.head,j=target.j,base=boneNames(j), validate=(id,a)=>{
   const names=boneNames(a.j),same=base.length===names.length&&base.every((n,k)=>n===names[k]);
   if(!same)throw Error(id+' does not match male rig');
   for(let k=0;k<base.length;k++){
     const x=j.nodes[j.skins[0].joints[k]],y=a.j.nodes[a.j.skins[0].joints[k]];
     for(const [key,fallback] of [['translation',[0,0,0]],['rotation',[0,0,0,1]],['scale',[1,1,1]]]){
       const u=x[key]||fallback,v=y[key]||fallback, sign=key==='rotation'&&u.reduce((q,a,i)=>q+a*v[i],0)<0?-1:1;
       if(u.some((a,i)=>Math.abs(a-sign*v[i])>1e-5))throw Error(id+' bind pose '+base[k]+'.'+key+' mismatch');
     }
   }
 };
 for(const [id,a] of Object.entries(glbs))validate(id,a);
 const root=new B.TransformNode('colin-male-root',scene);if(hidden)root.setEnabled(false);
 async function load(a){
   const url=URL.createObjectURL(new Blob([a.buf],{type:'model/gltf-binary'}));
   try{
    const r=await importNativeParts(B,scene,url,root,a),map=new Map();
    for(const item of [...r.transformNodes,...r.meshes])if(!item.parent)item.parent=root;
    for(const skeleton of r.skeletons)for(const bone of skeleton.bones){const node=bone.getTransformNode?.();if(node)map.set(bone.name,node);}
    for(const name of base)if(!map.has(name))throw Error('Missing skeleton transform '+name);
    for(const g of r.animationGroups)g.stop();
    for(const m of r.meshes){
      if(/^Ranger_(Body|Pauldron)/.test(m.name)||m.name.includes('Hood')||m.name.startsWith('Hair_')&&!/^Hair_(SimpleParted|Buzzed(?:$|_primitive))/.test(m.name))m.setEnabled(false);
      m.alwaysSelectAsActiveMesh=true;m.isPickable=false;
    }
    return {r,map};
   }finally{URL.revokeObjectURL(url);}
 }
 const results=await Promise.allSettled(Object.values(glbs).map(load));
 const failure=results.find(x=>x.status==='rejected');
 if(failure){root.dispose(false,true);throw failure.reason;}
 const loaded=results.map(x=>x.value);
 const poseSets=sharePose?shareNativeActorSkeletons(root,scene,loaded):loaded;
 return {target,root,loaded,poseSets,props:[],attachments:{update(){}}};
}
