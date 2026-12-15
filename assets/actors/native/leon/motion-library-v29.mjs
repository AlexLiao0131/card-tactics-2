// V29: canonical existing motion IDs resolve to measured source clips, not a second preview panel.
// The same rig, mesh, attachments and playback clock are used; gameplay is not modified.
import {loadPack,verifyBlob,makeRetarget,hierarchy,rest,fk} from './motion-library-core.mjs?v=20261208-v28';
export const BUILD='V29';
const MELEE='kaykit-medium-combatmelee',GENERAL='kaykit-medium-general',ADV='kaykit-medium-movementadvanced',BASIC='kaykit-medium-movementbasic',RANGED='kaykit-medium-combatranged';
const binding=(pack,clip,weapon='none',extra={})=>Object.freeze({pack,clip,weapon,...extra});
export const BINDINGS=Object.freeze({
 GreatSlash:binding(MELEE,'Melee_2H_Attack_Slice','sword2h',{local:true}),
 Thrust:binding(MELEE,'Melee_1H_Attack_Stab','sword',{local:true}),
 GroundSmash:binding(MELEE,'Melee_2H_Attack_Chop','sword2h',{labOffset:true,note:'來源劈斬＋既有跳躍位移，待視覺驗收'}),
 LionFlash:binding(MELEE,'Melee_2H_Attack_Slice','sword2h',{local:true,labOffset:true,note:'橫斬素材＋既有衝刺位移'}),
 Parry:binding('ual2','Sword_Block','sword',{note:'持劍防禦候選，非盾牌'}),
 Block:binding('ual2','Sword_Block','sword',{note:'持劍防禦候選，非盾牌'}),
 Dodge:binding(ADV,'Dodge_Left'),
 Hurt:binding(GENERAL,'Hit_A'),
 Knockback:binding('ual2','Hit_Knockback','none',{labOffset:true}),
 Death:binding(GENERAL,'Death_A'),
 Swim:binding('ual1','Swim_Fwd_Loop','none',{labOffset:true}),
 CastTwo:binding(RANGED,'Ranged_Magic_Raise'),
 Heal:binding(RANGED,'Ranged_Magic_Spellcasting','none',{note:'施法候選，非專屬治療'}),
 Channel:binding('ual1','Spell_Simple_Idle_Loop'),
 Jump:binding(BASIC,'Jump_Full_Short'),
 WalkSlow:binding('ual1','Walk_Loop'),Sprint:binding('ual1','Sprint_Loop')
});
export const EXTRA_PREVIEWS=Object.freeze({WalkSlow:{label:'行走（原始步態）',loop:true,weapon:'none'},Sprint:{label:'衝刺跑（原始步態）',loop:true,weapon:'none'}});
export const PROTECTED=Object.freeze(['Slash','Shot','TripleShot','Idle','Walk']);
const HEAD={filename:'head.glb',gitBlobSha1:'eeab0d9c5687d33438ff32807d7c5f830bd636e1',urls:['https://raw.githubusercontent.com/marginsystems/the-lost-storm/008afecd53a8ca0e267ac9cb7122a48b84dfae26/public/models/characters/woman.glb','https://cdn.jsdelivr.net/gh/marginsystems/the-lost-storm@008afecd53a8ca0e267ac9cb7122a48b84dfae26/public/models/characters/woman.glb']};
export const LOCAL_MELEE={filename:'v29-melee-samples.glb',gitBlobSha1:'72a2313e5166876de1cccb115c732d222573c29f',sourceSha:'0ab63f221ca5d5c7c485a245199fb6107f1f3764',urls:[]};
const I=[0,0,0,1],Z=[0,0,0],add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),scale=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=a=>Math.hypot(...a),unit=a=>scale(a,1/Math.max(len(a),1e-12));
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
function align(a,b){a=unit(a);b=unit(b);if(len(a)<.5||len(b)<.5)return I;const d=dot(a,b);if(d<-.999999)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];return unit([...cross(a,b),1+d]);}
// Exact nearest point in the intersection of two maximum-reach balls.
// Radius is measured from the two bone lengths, not tuned per animation.
export function closestJointReach(p,a,r,b,s){
 const eps=1e-8,inside=(v,c,R)=>len(sub(v,c))<=R+eps;
 const project=(v,c,R)=>inside(v,c,R)?v:add(c,scale(unit(sub(v,c)),R));
 if(inside(p,a,r)&&inside(p,b,s))return {point:p,feasible:true};
 const x=project(p,a,r),y=project(p,b,s),candidates=[];
 if(inside(x,b,s))candidates.push(x);if(inside(y,a,r))candidates.push(y);
 if(candidates.length)return {point:candidates.sort((v,w)=>len(sub(v,p))-len(sub(w,p)))[0],feasible:true};
 const d=len(sub(b,a));if(d>r+s+eps||d<eps)return {point:p,feasible:false};
 const axis=scale(sub(b,a),1/d),along=(r*r-s*s+d*d)/(2*d),radius=Math.sqrt(Math.max(0,r*r-along*along)),center=add(a,scale(axis,along));
 let side=sub(sub(p,center),scale(axis,dot(sub(p,center),axis)));if(len(side)<eps)side=cross(axis,Math.abs(axis[0])<.8?[1,0,0]:[0,1,0]);
 const point=add(center,scale(unit(side),radius));return {point,feasible:inside(point,a,r)&&inside(point,b,s)};
}
// Keep the source blade orientation. If the old right-hand-only solve cannot
// reach, minimally translate the hilt to the intersection of both arm reaches.
// Apply IK to both limbs and report actual contact residual and correction distance.
export function makeBilateralGrip({left,right,sword,solvePreviewLimb,swordSocketPoint}){
 const secondaryLocal=swordSocketPoint(sword.secondary,sword,left);
 return ({out,world,th,tn,tw})=>{
  let w=world;const chain=side=>['upperarm_','lowerarm_','hand_'].map(n=>tn.get(n+side));const [la,le,lh]=chain('l'),[ra,re,rh]=chain('r');
  if([la,le,lh,ra,re,rh].some(i=>!Number.isInteger(i)))throw Error('雙手骨架掛點缺失');
  const qL=w[lh].q,axis=unit(rot(qL,left.up)),qR=unit(mul(align(rot(w[rh].q,right.up),axis),w[rh].q));
  const offL=rot(qL,left.grip),offR=rot(qR,right.grip),delta=rot(qL,sub(secondaryLocal,left.grip)),original=add(w[lh].p,offL);
  const lengths=(a,e,h)=>[len(sub(tw[e].p,tw[a].p)),len(sub(tw[h].p,tw[e].p))],ll=lengths(la,le,lh),rr=lengths(ra,re,rh);
  const poleL=sub(w[le].p,w[la].p),poleR=sub(w[re].p,w[ra].p),centerL=add(w[la].p,offL),centerR=add(w[ra].p,sub(offR,delta));
  const reach=closestJointReach(original,centerL,ll[0]+ll[1]-1e-6,centerR,rr[0]+rr[1]-1e-6),primary=reach.point,secondary=add(primary,delta);
  const setWorld=(i,q)=>{const p=th.parents[i];out[i].q=unit(mul(inv(p<0?I:w[p].q),q));w=fk(out,th);};
  function solve(a,e,h,target,q,pole,lengths){const sol=solvePreviewLimb(w[a].p,target,pole,...lengths);setWorld(a,mul(align(sub(w[e].p,w[a].p),sub(sol.elbow,w[a].p)),w[a].q));setWorld(e,mul(align(sub(w[h].p,w[e].p),sub(sol.end,w[e].p)),w[e].q));setWorld(h,q);}
  solve(la,le,lh,sub(primary,offL),qL,poleL,ll);solve(ra,re,rh,sub(secondary,offR),qR,poleR,rr);
  const actualPrimary=add(w[lh].p,rot(w[lh].q,left.grip)),actualSecondary=add(w[rh].p,rot(w[rh].q,right.grip)),actualSocket=add(w[lh].p,rot(w[lh].q,secondaryLocal));
  const error=len(sub(actualSecondary,actualSocket));return {out,world:w,gripReport:{primaryError:len(sub(actualPrimary,primary)),secondaryError:error,secondary:actualSocket,actual:actualSecondary,correction:len(sub(primary,original)),twoHandsFit:sword.twoHandsFit,reachable:reach.feasible&&error<.001}};
 };
}
const descendants=(n,root)=>{for(let p=n;p;p=p.parent)if(p===root)return true;return false;};
async function fetchOK(url){const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);try{const r=await fetch(url,{signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status+' '+url);return r;}finally{clearTimeout(timer);}}
async function verifiedLocal(path,sha){const r=await fetchOK(new URL(path,import.meta.url));return verifyBlob(await r.arrayBuffer(),sha);}
function buildNodeMap(scene,rig,target){const names=target.j.skins[0].joints.map(i=>target.j.nodes[i].name),nodeMap=new Map(names.map(n=>[n,new Set()]));
 for(const s of scene.skeletons||[])for(const bone of s.bones||[]){const n=bone.getTransformNode?.();if(n&&nodeMap.has(bone.name)&&descendants(n,rig.root))nodeMap.get(bone.name).add(n);}
 for(const n of scene.transformNodes||[])if(nodeMap.has(n.name)&&descendants(n,rig.root))nodeMap.get(n.name).add(n);
 const missing=names.filter(n=>!nodeMap.get(n).size);if(missing.length)throw Error('現有角色骨架掛點缺失：'+missing.join(', '));return nodeMap;
}
const representative=weapon=>weapon==='sword'||weapon==='sword2h'?'Slash':weapon==='bow'?'Shot':'Dodge';
export function createMotionLibrary({rig,scene,calibration,status=()=>{}}){
 const original=rig.sample.bind(rig),originalClips=new Map(Object.entries(rig.clips)),rawEntries=new Map();
 let current=null,displayed=false,target=null,nodeMap=null,grip=null,catalog=null,packCache=null,localMelee=null,loading=false;
 function restore(){if(current){if(originalClips.has(current.name))rig.clips[current.name]=originalClips.get(current.name);else delete rig.clips[current.name];}current=null;displayed=false;}
 async function getCatalog(){if(!catalog){const r=await fetchOK(new URL('./motion-library-catalog.json?v=28',import.meta.url));const data=await r.json();if(data.schema!==1||!Array.isArray(data.packs))throw Error('動作清冊格式不相容');catalog=data;}return catalog;}
 async function listRaw(){const data=await getCatalog();rawEntries.clear();for(const pack of data.packs)for(const clip of pack.clips)rawEntries.set('raw:'+clip.id,{pack:pack.id,clip:clip.name,weapon:clip.weapon==='unsupported-prop'||clip.weapon==='bow'?'none':clip.weapon,raw:true,rawWeapon:clip.weapon,loop:clip.loop,category:clip.category,group:pack.rig+' / '+pack.group,label:clip.name});return [...rawEntries].map(([id,entry])=>({id,...entry}));}
 function getBinding(name,legacy=false){return legacy?null:BINDINGS[name]||rawEntries.get(name)||null;}
 async function getSource(def){if(def.local){if(!localMelee)localMelee=await verifiedLocal('./reference-assets/motion-library/'+LOCAL_MELEE.filename,LOCAL_MELEE.gitBlobSha1);return {source:localMelee,description:'本地實際來源取樣｜15 Hz｜CC0'};}
  const data=await getCatalog(),pack=data.packs.find(p=>p.id===def.pack);if(!pack?.clips.some(c=>c.name===def.clip))throw Error('來源動作不在 V28 清冊：'+def.clip);
  if(packCache?.id!==pack.id){packCache=null;const source=await loadPack(pack);const names=source.j.animations.map(a=>a.name);if(names.length!==pack.clips.length||pack.clips.some(c=>!names.includes(c.name)))throw Error('來源動畫清單不符');packCache={id:pack.id,source};}
  return {source:packCache.source,description:pack.source+'｜原始 GLB SHA 已驗證'};
 }
 async function setupTarget(){if(!target){try{target=await verifiedLocal('./reference-assets/head.glb',HEAD.gitBlobSha1);}catch(_){target=await loadPack(HEAD);}}if(!nodeMap)nodeMap=buildNodeMap(scene,rig,target);}
 async function getGrip(){if(grip)return grip;const w=fk(rest(target.j),hierarchy(target.j)),tn=new Map(target.j.skins[0].joints.map(i=>[target.j.nodes[i].name,i])),left=calibration.handBindFrame(tn,w,'l'),right=calibration.handBindFrame(tn,w,'r');const [meta,binary]=await Promise.all([fetchOK(new URL('./native-assets/model.json',import.meta.url)).then(r=>r.json()),fetchOK(new URL('./native-assets/model.bin',import.meta.url)).then(r=>r.arrayBuffer())]);const part=meta.parts.find(p=>p.group==='ranger_sword'&&p.mode===2&&meta.materials[p.material]?.name==='darkleather');if(!part)throw Error('缺少黑劍實際握柄');const v=new Float32Array(binary,part.position.offset,part.position.length),points=Array.from({length:v.length/3},(_,i)=>[-v[i*3],v[i*3+1],v[i*3+2]]),sword=calibration.measurePreviewSword(points,left,right);grip=makeBilateralGrip({left,right,sword,solvePreviewLimb:calibration.solvePreviewLimb,swordSocketPoint:calibration.swordSocketPoint});return grip;}
 function captureBase(def){original(def.weapon==='sword2h'?'GreatSlash':representative(def.weapon),0);const map=new Map();for(const [name,nodes] of nodeMap){const q=[...nodes][0].rotationQuaternion;if(q)map.set(name,[q.x,q.y,q.z,q.w]);}original('Idle',0);return map;}
 async function prepare(name,{legacy=false}={}){
  if(loading)throw Error('動作正在載入');const def=getBinding(name,legacy);if(!def){restore();if(!originalClips.has(name))throw Error('原版無此動作');return {name,description:PROTECTED.includes(name)?'保留原版：已驗收／已校正基準':'保留原版：沒有通過對應來源校正'};}
  if(current?.name===name)return current.info;restore();loading=true;status('載入 '+def.clip+'…');try{
   const {source,description}=await getSource(def);await setupTarget();const gripSolver=def.weapon==='sword2h'?await getGrip():null,basePose=captureBase(def);
   const sampler=makeRetarget(source,target,def.clip,{mirror:def.weapon==='sword'||def.weapon==='sword2h',basePose,grip:gripSolver});
   let maxError=0,maxCorrection=0,unreachable=0;const count=Math.max(2,Math.ceil(sampler.duration*30)+1);
   for(let i=0;i<count;i++){const p=sampler.sample(sampler.duration*i/(count-1));for(const j of sampler.ids){if(![...p.out[j].p,...p.out[j].q].every(Number.isFinite)||Math.abs(len(p.out[j].q)-1)>.001)throw Error('骨架取樣無效：'+def.clip);}if(p.gripReport){maxError=Math.max(maxError,p.gripReport.secondaryError);maxCorrection=Math.max(maxCorrection,p.gripReport.correction);if(!p.gripReport.reachable||!p.gripReport.twoHandsFit)unreachable++;}}
   const info={name,source:def.clip,description:description+'｜'+def.clip+'｜'+sampler.mapped+' 關節｜待目視驗收'+(def.note?'｜'+def.note:'')+(def.rawWeapon==='bow'||def.rawWeapon==='unsupported-prop'?'｜原始道具無適配，以徒手顯示':''),maxError,maxCorrection,unreachable,frames:count};
   if(gripSolver)info.description+='｜握柄最大誤差 '+(maxError*100).toFixed(2)+' cm｜主手修正 '+(maxCorrection*100).toFixed(1)+' cm'+(unreachable?'｜'+unreachable+' 幀未達雙手接觸':'｜取樣握點通過');
   current={name,def,sampler,info};rig.clips[name]={duration:sampler.duration,loop:def.loop??false};displayed=false;return info;
  }catch(e){restore();throw e;}finally{loading=false;}
 }
 rig.sample=function(name,t,stepSeconds){if(!current||current.name!==name){displayed=false;return original(name,t,stepSeconds);}const {def,sampler}=current;if(!displayed){original(representative(def.weapon),0);displayed=true;}const pose=sampler.sample(t);for(const i of sampler.ids){const l=pose.out[i];for(const n of nodeMap.get(target.j.nodes[i].name)){n.position.set(...l.p);n.rotationQuaternion??=new BABYLON.Quaternion();n.rotationQuaternion.set(...l.q);}}
  rig.attachments?.update(pose.world,def.weapon==='sword'||def.weapon==='sword2h'?'Slash':name,stepSeconds);current.report=pose.gripReport||null;
 };
 return {prepare,listRaw,getBinding,ready:(name,legacy=false)=>legacy?!current&&originalClips.has(name):getBinding(name)?current?.name===name:originalClips.has(name),offset:(name,t,legacyOffset)=>current?.name===name&&!current.def.labOffset?[0,0,0]:legacyOffset?.(name,t)||[0,0,0],info:()=>current?.info||null,gripReport:()=>current?.report||null,restore};
}
