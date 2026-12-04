/* V14: Quaternius CC0 motion retarget; V13 weapon/mesh behavior preserved. */
const VERSION='20261204-native-v12';
const asset=(file)=>new URL('./native-assets/'+file+'?v='+VERSION,import.meta.url).href;
async function fetchChecked(url,kind){const r=await fetch(url);if(!r.ok)throw Error(`${r.status}: ${url}`);return r[kind]();}
export async function createNativeLivia(scene){
 const B=globalThis.BABYLON;
 const [data,bin]=await Promise.all([fetchChecked(asset('model.json'),'json'),fetchChecked(asset('model.bin'),'arrayBuffer')]);
 const read=v=>{if(v.offset%4||v.offset+v.length*4>bin.byteLength)throw Error('Invalid native data range');return v.type==='u32'?new Uint32Array(bin,v.offset,v.length):new Float32Array(bin,v.offset,v.length);};
 if(data.joints.length!==19)throw Error('Unexpected rig joint count');
 // Reflect ONLY the slash pose and drawn weapon; never mirror the character root,
 // outfit geometry, braid, quiver, cape, or the existing waist scabbard.
 const mirrorJoint=data.joints.map((j,i)=>{
  const opposite=j.name.endsWith('_L')?j.name.slice(0,-2)+'_R':j.name.endsWith('_R')?j.name.slice(0,-2)+'_L':j.name;
  const k=data.joints.findIndex(a=>a.name===opposite);if(k<0)throw Error('Missing mirrored joint: '+j.name);return k;
 });
 const bowHand=data.joints.findIndex(j=>j.name==='hand_L'),originalSwordHand=data.joints.findIndex(j=>j.name==='hand_R');
 if(bowHand<0||originalSwordHand<0||mirrorJoint[originalSwordHand]!==bowHand)throw Error('Invalid weapon hand mapping');
 for(let k=0;k<data.joints.length;k++){const a=data.joints[k],b=data.joints[mirrorJoint[k]];
  if(mirrorJoint[mirrorJoint[k]]!==k||(a.parent<0?b.parent!==-1:mirrorJoint[a.parent]!==b.parent)||a.rest.some((v,i)=>Math.abs(v-(i===0?-b.rest[i]:b.rest[i]))>1e-6))throw Error('Asymmetric rig rest: '+a.name);
 }
 const root=new B.TransformNode('livia-native-root',scene),skeleton=new B.Skeleton('livia-native','livia-native',scene);
 const bones=data.joints.map(j=>{const p=j.parent<0?null:skeleton.bones[j.parent];return new B.Bone(j.name,skeleton,p,B.Matrix.Translation(...j.rest));});
 const materials={};await Promise.all(Object.entries(data.materials).map(async ([id,info])=>{
  const m=new B.StandardMaterial('livia-'+info.name,scene);m.diffuseColor=B.Color3.White();m.specularColor=new B.Color3(.12,.12,.12);m.specularPower=32;m.backFaceCulling=false;
  await new Promise((resolve,reject)=>{const tex=new B.Texture(asset(info.texture),scene,false,false,B.Texture.TRILINEAR_SAMPLINGMODE,resolve,(message)=>reject(Error('材質載入失敗 '+info.texture+': '+message)));m.diffuseTexture=tex;});materials[id]=m;
 }));
 const meshes=data.parts.map(p=>{
  const mesh=new B.Mesh('livia-'+p.group+'-'+p.mode+'-'+p.material,scene),vd=new B.VertexData();
  vd.positions=read(p.position);vd.normals=read(p.normal);vd.uvs=read(p.uv);vd.indices=read(p.indices);vd.matricesIndices=read(p.joints);vd.matricesWeights=read(p.weights);
  if(p.group==='ranger_sword'&&p.mode===2){
   // Reflect bind-space sword vertices to the left grip and remap the skin
   // weights. Reflection reverses triangle winding: fix that as well.
   vd.positions=vd.positions.slice();vd.normals=vd.normals.slice();vd.indices=vd.indices.slice();vd.matricesIndices=vd.matricesIndices.slice();
   for(let k=0;k<vd.positions.length;k+=3){vd.positions[k]*=-1;vd.normals[k]*=-1;}
   for(let k=0;k<vd.indices.length;k+=3){const temp=vd.indices[k+1];vd.indices[k+1]=vd.indices[k+2];vd.indices[k+2]=temp;}
   for(let k=0;k<vd.matricesIndices.length;k++){if(vd.matricesWeights[k]>0&&vd.matricesIndices[k]!==originalSwordHand)throw Error('Unexpected sword bone');vd.matricesIndices[k]=mirrorJoint[vd.matricesIndices[k]];}
  }
  vd.applyToMesh(mesh);mesh.material=materials[p.material];mesh.skeleton=skeleton;mesh.numBoneInfluencers=2;mesh.parent=root;mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;return {mesh,group:p.group,mode:p.mode};
 });
 const clips=Object.fromEntries(Object.entries(data.animations).map(([name,c])=>[name,{...c,times:read(c.times),tracks:c.tracks.map(tr=>({translation:read(tr.translation),rotation:read(tr.rotation)}))}]));
 // Conjugating a rotation by X reflection: (x,y,z,w) -> (x,-y,-z,w).
 // Reflect local translation too and swap the L/R tracks. The original
 // authored full-body motion, foot placement and hand/blade alignment remain.
 const slash=clips.Slash,originalTracks=slash.tracks;
 slash.tracks=mirrorJoint.map(src=>{
  const t=originalTracks[src].translation.slice(),q=originalTracks[src].rotation.slice();
  for(let i=0;i<t.length;i+=3)t[i]*=-1;
  for(let i=0;i<q.length;i+=4){q[i+1]*=-1;q[i+2]*=-1;}
  return {translation:t,rotation:q};
 });
 // Animation-only source replacement. V13 original clips stay available for A/B testing.
 // Slash in retarget-v14.json is already mirrored to the left grip. Do NOT mirror twice.
 const useReference=new URLSearchParams(location.search).get('motion')!=='v13';
 if(useReference){
  const motion=await fetchChecked(new URL('./native-assets/retarget-v14.json?v=20261204-retarget-v14',import.meta.url).href,'json');
  if(motion.version!=='20261204-retarget-v14'||motion.joints.length!==bones.length||motion.joints.some((name,i)=>name!==data.joints[i].name))throw Error('V14 骨架動作資料與模型不相容');
  for(const name of ['Walk','Slash']){
   const c=motion.clips[name];if(!c||c.frames<2||c.times.length!==c.frames||c.tracks.length!==bones.length||c.times[0]!==0||Math.abs(c.times.at(-1)-c.duration)>1e-6||c.times.some((t,i)=>!Number.isFinite(t)||(i>0&&t<=c.times[i-1])))throw Error('V14 動作時間資料錯誤 '+name);
   const tracks=c.tracks.map(tr=>{
    if(tr.translation.length!==c.frames*3||tr.rotation.length!==c.frames*4||tr.translation.some(x=>!Number.isFinite(x))||tr.rotation.some(x=>!Number.isFinite(x)))throw Error('V14 動作軌道錯誤 '+name);
    return {translation:Float32Array.from(tr.translation),rotation:Float32Array.from(tr.rotation)};
   });
   clips[name]={duration:c.duration,frames:c.frames,times:Float32Array.from(c.times),tracks,source:c.source};
  }
 }
 const V=B.Vector3,Q=B.Quaternion,pos=new V(),qa=new Q(),qb=new Q(),rot=new Q();
 let outfit='ranger',drawn=false;
 function visibility(){for(const p of meshes){
  const belongs=p.group==='base'||(outfit==='ranger'?p.group.startsWith('ranger_'):p.group.startsWith('scout_'));
  // Instant swap at action boundaries, with no cross-fade or actual jump.
  // Bow disappears as the sword appears in that same hand. Keep the empty sheath.
  p.mesh.setEnabled(belongs&&!(drawn&&p.group==='ranger_bow')&&(p.mode===0||(drawn?p.mode===2:p.mode===1)));
 }}
 function setOutfit(v){outfit=v==='scout'?'scout':'ranger';visibility();}
 function sample(name,t){const c=clips[name]||clips.Idle;const attack=name==='Slash';t=attack?Math.max(0,Math.min(c.duration,t)):((t%c.duration)+c.duration)%c.duration;let i=Math.min(c.frames-2,Math.floor(t/c.duration*(c.frames-1)));while(i>0&&c.times[i]>t)i--;while(i<c.frames-2&&c.times[i+1]<t)i++;const f=Math.max(0,Math.min(1,(t-c.times[i])/(c.times[i+1]-c.times[i])));
  for(let k=0;k<bones.length;k++){const tr=c.tracks[k],p=tr.translation,q=tr.rotation,j=i*3,l=i*4;pos.set(p[j]+(p[j+3]-p[j])*f,p[j+1]+(p[j+4]-p[j+1])*f,p[j+2]+(p[j+5]-p[j+2])*f);qa.set(q[l],q[l+1],q[l+2],q[l+3]);qb.set(q[l+4],q[l+5],q[l+6],q[l+7]);Q.SlerpToRef(qa,qb,f,rot);bones[k].setPosition(pos,B.Space.LOCAL);bones[k].setRotationQuaternion(rot,B.Space.LOCAL);}
  if(attack!==drawn){drawn=attack;visibility();}
 }
 visibility();sample('Idle',0);
 return {root,skeleton,meshes,clips,sample,setOutfit,stats:data.stats,motionSource:useReference?'Quaternius':'V13'};
}
