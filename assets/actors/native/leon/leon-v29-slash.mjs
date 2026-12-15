import {verifyBlob,makeRetarget} from './motion-library-core.mjs';
import {makeBilateralGrip,LOCAL_MELEE} from './motion-library-v29.mjs';
import {handBindFrame,solvePreviewLimb} from './lab/reference-model.js';
const maleSha='573a307866ad59b58d4127665a92d7306eb78fef';
export async function installLeonV29(m){
 const load=async(path,sha)=>{const r=await fetch(new URL(path,import.meta.url));if(!r.ok)throw Error(path+': '+r.status);return verifyBlob(await r.arrayBuffer(),sha)};
 const [source,target]=await Promise.all([load('./reference-assets/motion-library/'+LOCAL_MELEE.filename,LOCAL_MELEE.gitBlobSha1),load('./lab/reference-assets/head.glb',maleSha)]);
 m.sample('GreatSlash',0);
 const basePose=new Map();
 for(const i of m.rig.ids){const n=target.j.nodes[i].name,q=m.loaded[0].map.get(n)?.rotationQuaternion;if(q)basePose.set(n,[q.x,q.y,q.z,q.w]);}
 const left=handBindFrame(m.rig.tn,m.rig.tw,'l'),right=handBindFrame(m.rig.tn,m.rig.tw,'r');
 // Use the already calibrated Leon left-hand hilt mounts, not an authored blade angle.
 const support=m.contact.hiltSecondary.position.asArray(),lead=m.contact.hiltPrimary.position.asArray();
 if(Math.hypot(...support.map((v,i)=>v-lead[i]))<.04)throw Error('Missing measured two-hand separation');
 const grip=makeBilateralGrip({left,right,sword:{twoHandsFit:true},solvePreviewLimb,swordSocketPoint:()=>support});
 const retarget=makeRetarget(source,target,'Melee_2H_Attack_Slice',{mirror:true,basePose,grip});
 const original=m.rig.sample.bind(m.rig),n=121;
 let maxError=0,maxCorrection=0,outliers=0,maxOrientationStep=0,prev=null;
 const qdot=(a,b)=>Math.abs(a.reduce((s,v,i)=>s+v*b[i],0));
 for(let i=0;i<n;i++){
  const pose=retarget.sample(i/(n-1)*retarget.sourceDuration),r=pose.gripReport;
  const q=pose.world[retarget.tn.get('hand_l')].q;
  if(prev)maxOrientationStep=Math.max(maxOrientationStep,Math.acos(Math.min(1,qdot(prev,q)))*360/Math.PI);
  prev=q;maxError=Math.max(maxError,r.secondaryError);maxCorrection=Math.max(maxCorrection,r.correction);if(!r.reachable)outliers++;
 }
 if(outliers||maxError>.001||maxOrientationStep>12)throw Error('V29 slash failed contact/continuity: '+JSON.stringify({outliers,maxError,maxOrientationStep}));
 m.rig.sample=(name,t)=>
  name!=='GreatSlash'?original(name,t):(()=>{const pose=retarget.sample(t);return {...pose,gripReport:{...pose.gripReport,twoHands:true}};})();
 m.clips.GreatSlash={duration:retarget.sourceDuration,loop:false,source:'Melee_2H_Attack_Slice'};
 m.leon.motionProof={source:'Melee_2H_Attack_Slice',sourceBlobSHA:LOCAL_MELEE.gitBlobSha1,rig:'Quaternius male',maleBlobSHA:maleSha,mapped:retarget.mapped,frames:n,duration:retarget.sourceDuration,maxError,maxCorrection,maxOrientationStep,gripSeparation:Math.hypot(...support.map((v,i)=>v-lead[i]))};
}
