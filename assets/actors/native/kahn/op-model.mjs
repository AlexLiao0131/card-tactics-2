import {kahnBackpiece} from './baked-backpiece.mjs';
import {LOADOUTS} from './loadout-database.js';
import {createReferenceLivia,handBindFrame,parseGLB} from './lab/reference-model.js';
export function getOphiProfile(){
 const kit=LOADOUTS.kahn_default;
 if(kit.characterId!=='kahn'||kit.armorId!=='hunter_leather'||kit.weaponIds.kahn_hunter_bow!=='kahn_hunter_bow'||kit.weaponIds.hunting_knife!=='hunting_knife'||!kit.equipmentIds.includes('hunter_cloak')||!kit.equipmentIds.includes('hunter_bracers'))throw Error('Kahn loadout mismatch');
 return {kit,visual:{figure:{colors:{bow:'#704526',bowString:'#d9cbad',metal:'#727256'}}}};
}
export async function createOphi(scene,_progress,{hidden=false,rigidBattleCape=false}={}){
 const {kit,visual}=getOphiProfile(),B=BABYLON,model=await createReferenceLivia(scene,undefined,{hidden,bakedBackpiece:rigidBattleCape?kahnBackpiece():null,swordLead:'r',rangerProfile:{character:'kahn',figure:visual.figure,kit}});
 const r=await fetch(new URL('./lab/reference-assets/knife.glb',import.meta.url));if(!r.ok)throw Error('Knife asset missing');
 const buf=await r.arrayBuffer(), h=new TextEncoder().encode('blob '+buf.byteLength+'\0'), a=new Uint8Array(h.length+buf.byteLength);a.set(h);a.set(new Uint8Array(buf),h.length);
 const pin=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',a)),v=>v.toString(16).padStart(2,'0')).join('');
 if(pin!=='6f8f3ea5b7e22382dd05b69440500a17fb22db97')throw Error('Knife asset hash mismatch');
 const gltf=parseGLB(buf).j, p=gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
 if(p.max[1]<.4||p.min[1]>-.06)throw Error('Knife contact axes changed');
 const url=URL.createObjectURL(new Blob([buf],{type:'model/gltf-binary'}));
 try{
 const dr=await B.SceneLoader.ImportMeshAsync('','',url,scene,undefined,'.glb'),knife=new B.TransformNode('Kahn-hunting-knife-grip',scene);
 const hand=handBindFrame(model.rig.tn,model.rig.tw,'r'),Y=new B.Vector3(...hand.up),Z=new B.Vector3(...hand.forward).negate(),X=B.Vector3.Cross(Y,Z).normalize();
 knife.parent=model.contact.hiltPrimary;knife.rotationQuaternion=B.Quaternion.RotationQuaternionFromAxis(X,Y,Z);knife.scaling.setAll(.82);
 for(const m of dr.meshes.filter(x=>!x.parent))m.parent=knife;
 if(!dr.meshes.some(x=>x.getTotalVertices()>0))throw Error('Knife is empty');
 const old=model.sample;model.sample=(name,...args)=>{old(name,...args);knife.setEnabled(name==='Slash');};
 model.knife=knife;model.sample('Idle',0);return model;
 }finally{URL.revokeObjectURL(url);}
}
