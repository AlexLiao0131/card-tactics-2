import {leonBackpiece} from './baked-backpiece.mjs';
import {installLeonV29} from './leon-v29-slash.mjs';
import {LEON} from './loadout-source.js';
import {VISUALS} from './visual-database.js';
import {createReferenceLivia,handBindFrame,parseGLB} from './lab/reference-model.js';
export async function createLeon(scene,_progress,{hidden=false,rigidBattleCape=false}={}){
 const B=BABYLON,kit=LEON, figure=VISUALS.characters.leon_default.battle.figure;
 if(kit.characterId!=='leon'||kit.weaponIds.star_iron_sword!=='star_iron_sword'||kit.armorId!=='chainmail'||!kit.equipmentIds.includes('buckler')||!figure.twoHanded)throw Error('Leon official presentation missing or changed');
 const m=await createReferenceLivia(scene,undefined,{hidden,bakedBackpiece:rigidBattleCape?leonBackpiece():null,swordLead:'l',rangerProfile:{character:'leon',figure:{...figure,colors:{...figure.colors,bow:'#4c402f',bowString:'#c7c5b2'}}}});
 const raw=await (await fetch(new URL('./lab/reference-assets/star-iron-source.glb',import.meta.url))).arrayBuffer();
 const h=new TextEncoder().encode('blob '+raw.byteLength+'\0'),x=new Uint8Array(h.length+raw.byteLength);x.set(h);x.set(new Uint8Array(raw),h.length);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',x)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!=='d3f5c4b22bd73337b61c581f2f3302b1d04e8587')throw Error('Star Iron source hash mismatch');
 const doc=parseGLB(raw).j,p=doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION];if(p.max[1]<1.40||p.min[1]>-.14)throw Error('Greatsword binding geometry changed');
 const v=new B.Vector3(...handBindFrame(m.rig.tn,m.rig.tw,'l').up), z=new B.Vector3(...handBindFrame(m.rig.tn,m.rig.tw,'l').forward).negate(),xaxis=B.Vector3.Cross(v,z).normalize();
 const sword=new B.TransformNode('Leon-Star-Iron',scene);sword.parent=m.contact.hiltPrimary;sword.rotationQuaternion=B.Quaternion.RotationQuaternionFromAxis(xaxis,v,z);
 const glue=new B.TransformNode('Source grip calibration',scene);glue.parent=sword;glue.scaling.setAll(.84);glue.position.y=-.033;
 const url=URL.createObjectURL(new Blob([raw],{type:'model/gltf-binary'}));
 let parts;
 try{const r=await B.SceneLoader.ImportMeshAsync('','',url,scene,undefined,'.glb');for(const q of r.meshes.filter(x=>!x.parent))q.parent=glue; parts=r.meshes.filter(q=>q.getTotalVertices()>0);if(!parts.length)throw Error('no weapon mesh'); for(const q of parts){q.isPickable=false; q.alwaysSelectAsActiveMesh=true;}} finally {URL.revokeObjectURL(url);}
 const spine=m.loaded[0].map.get('pelvis'), buckler=new B.TransformNode('Leon carried buckler',scene);
 buckler.parent=spine;
 const pelvis=m.rig.tw[m.rig.tn.get('pelvis')], q0=new B.Quaternion(...pelvis.q), inv=q0.conjugate();
 const worldOffset=new B.Vector3(-.205,.035,.125);
 buckler.position.copyFrom(worldOffset.applyRotationQuaternion(inv));buckler.rotationQuaternion=inv.multiply(B.Quaternion.RotationAxis(B.Axis.Z,Math.PI*.39)); 
 const steel=new B.PBRMaterial('Gunmetal buckler',scene);steel.albedoColor=new B.Color3(.20,.21,.21);steel.metallic=.55;steel.roughness=.48;
 const disk=B.MeshBuilder.CreateCylinder('Stowed small buckler',{diameter:.31,height:.028,tessellation:40},scene);disk.parent=buckler;disk.material=steel;
 const boss=B.MeshBuilder.CreateSphere('Buckler center boss',{diameter:.096,segments:10},scene);boss.parent=buckler;boss.position.y=.033;boss.material=steel;
 m.leon={kit,figure,sword,parts,buckler,hash};await installLeonV29(m);m.sample('GreatSlash',0);return m;
}
