import {importNativeParts,nativePaletteEdit,ownNativeMaterial} from '../../native-resource-lifetime.mjs';
import {nativeSharedAsset} from "../../resolved-shared-assets.mjs";
function actorPartEnabled(node){for(let n=node;n;n=n.parent){if(n.metadata?.ct2BuildRoot)return true;if(!n.isEnabled(false))return false;}return true;}
/* V18 integrated V17 loader + source-mesh costume refit, based on V15. No regenerated body geometry.
 * Source metadata checked against Git blob SHA. No production engine changes. */
const SOURCE_COMMIT='008afecd53a8ca0e267ac9cb7122a48b84dfae26';
const BASES=[`https://raw.githubusercontent.com/marginsystems/the-lost-storm/${SOURCE_COMMIT}/public/models/`,`https://cdn.jsdelivr.net/gh/marginsystems/the-lost-storm@${SOURCE_COMMIT}/public/models/`];
const FILES={mail:['colin-mail.glb','2303cc4244dd3522e628ed3b5d5a64099c09e6d4'],head:['characters/man.glb','573a307866ad59b58d4127665a92d7306eb78fef'],outfit:['wear/man/ranger.glb','d815b1e49cce65d4d09852fd78491d62b8d753dc'],hair:['wear/man/hair.glb','526959a3a6f5ee8dae7ef48b7310dc2579a0ae21'],motion:['animations/humanoid.glb','df5899e6b28f427b3f08968ba33e68ef7a568f62']};
const EXTRA={blouse:{path:'wear/woman/peasant.glb',sha:'7292b4ccfb5aefdd0c4ea65b9ec7e620bdb81867',bases:BASES},braid:{path:'output/hair_braid01.glb',sha:'e793d1dc8317e161434e140ef51f68ea1a42f175',bases:['https://raw.githubusercontent.com/kblood/CharacterCreator/852e48f316b90a0937234886630e4fb4cdfd1f78/','https://cdn.jsdelivr.net/gh/kblood/CharacterCreator@852e48f316b90a0937234886630e4fb4cdfd1f78/']}};
const I=[0,0,0,1],Z=[0,0,0],add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),unit=a=>scale(a,1/Math.max(1e-12,Math.hypot(...a))),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
function align(a,b){a=unit(a);b=unit(b);const d=dot(a,b);if(d<-.999999)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];return unit([...cross(a,b),1+d]);}
function slerp(a,b,t){let d=dot(a,b);if(d<0){b=scale(b,-1);d=-d;}if(d>.9995)return unit(a.map((x,i)=>x+(b[i]-x)*t));const w=Math.acos(Math.max(-1,Math.min(1,d))),s=Math.sin(w);return a.map((x,i)=>(Math.sin((1-t)*w)*x+Math.sin(t*w)*b[i])/s);}
export function parseGLB(buf){const d=new DataView(buf);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==buf.byteLength)throw Error('GLB header invalid');const len=d.getUint32(12,true);return {j:JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len))),buf,bin:28+len};}
async function asset(key){
 const entry=EXTRA[key]||{path:FILES[key][0],sha:FILES[key][1],bases:BASES},errors=[];
 // A self-hosted identical asset is supported; otherwise use the two pinned mirrors.
 // Integrity checks remain identical for local and remote sources.
 const urls=[new URL('./reference-assets/'+key+'.glb',import.meta.url).href,...entry.bases.map(base=>base+entry.path)];
 for(const url of urls){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);try{
  const response=await fetch(url,{cache:'default',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);
  const buf=await response.arrayBuffer();const head=new TextEncoder().encode('blob '+buf.byteLength+'\0'),bytes=new Uint8Array(head.length+buf.byteLength);bytes.set(head);bytes.set(new Uint8Array(buf),head.length);
  if(!globalThis.crypto?.subtle)throw Error('瀏覽器無法驗證資產 SHA-1（需要 HTTPS）');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',bytes)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==entry.sha)throw Error('資產 SHA-1 不符：'+hash);return parseGLB(buf);
 }catch(e){errors.push(new URL(url).hostname+': '+e.message);}finally{clearTimeout(timer);}}
 throw Error('資產載入失敗 '+key+' / '+entry.path+'｜'+errors.join('；'));
}
function rest(j){return j.nodes.map(n=>({p:n.translation||Z,q:n.rotation||I}));}
function hierarchy(j){const parents=j.nodes.map(()=>-1),order=[];function visit(i){order.push(i);for(const c of j.nodes[i].children||[]){parents[c]=i;visit(c);}}for(const i of j.scenes[j.scene||0].nodes)visit(i);return {parents,order};}
function fk(loc,h){const w=[];for(const i of h.order){const p=h.parents[i],l=loc[i];w[i]=p<0?l:{p:add(w[p].p,rot(w[p].q,l.p)),q:unit(mul(w[p].q,l.q))};}return w;}
function accessor(g,i){const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4}[a.type];if(!n||a.componentType!==5126||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported raw animation accessor');const d=new DataView(g.buf),off=g.bin+(v.byteOffset||0)+(a.byteOffset||0);return Array.from({length:a.count},(_,k)=>Array.from({length:n},(_,l)=>d.getFloat32(off+k*(v.byteStride||n*4)+l*4,true)));}
function readClip(g,name){const a=g.j.animations.find(x=>x.name===name);if(!a)throw Error('Missing clip '+name);const tracks=a.channels.filter(x=>['rotation','translation'].includes(x.target.path)).map(c=>{const s=a.samplers[c.sampler];return {i:c.target.node,q:c.target.path==='rotation',step:s.interpolation==='STEP',t:accessor(g,s.input).flat(),v:accessor(g,s.output)};});return {duration:Math.max(...tracks.map(t=>t.t.at(-1))),tracks};}
function srcName(n){if(n==='pelvis')return 'DEF-hips';if(n==='Head')return 'DEF-head';if(n==='neck_01')return 'DEF-neck';if(/^spine_0[123]$/.test(n))return 'DEF-spine.00'+n.at(-1);const m=n.match(/^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$/);if(m)return 'DEF-'+({clavicle:'shoulder',upperarm:'upper_arm',lowerarm:'forearm',hand:'hand',thigh:'thigh',calf:'shin',foot:'foot',ball:'toe'}[m[1]])+'.'+m[2].toUpperCase();const f=n.match(/^(index|middle|ring|pinky|thumb)_0([123])_([lr])$/);if(f)return 'DEF-'+(f[1]==='thumb'?'':'f_')+f[1]+'.0'+f[2]+'.'+f[3].toUpperCase();return null;}
const opposite=n=>n.endsWith('.L')?n.slice(0,-2)+'.R':n.endsWith('.R')?n.slice(0,-2)+'.L':n;
// V24: lab-only authored skeletal poses. Existing imported clips are unchanged.
// Vectors are model-space directions (+Y up, +Z front), not joint Euler guesses.
// Limb lengths, rest rotations and chain hierarchy are taken from the actual GLB.
export const MOTION_PREVIEWS=Object.freeze({
 Idle:{label:'待機',loop:true},Walk:{label:'跑步',loop:true},Slash:{label:'單手斬擊',weapon:'sword'},
 GreatSlash:{label:'雙手重斬（黑劍代用）',duration:1.45,weapon:'sword'},Thrust:{label:'突刺',duration:.82,weapon:'sword'},
 Shot:{label:'射箭・拉弓放箭',duration:1.15,weapon:'bow'},TripleShot:{label:'連續三箭',duration:2.4,weapon:'bow'},
 Strike:{label:'破甲劍擊',duration:.96,weapon:'sword'},Parry:{label:'招架',duration:.65,weapon:'sword'},Block:{label:'格擋（黑劍代盾）',duration:.85,weapon:'sword'},
 Dodge:{label:'側身迴避',duration:.72,weapon:'none'},Hurt:{label:'受傷',duration:.68,weapon:'none'},
 Knockback:{label:'擊飛',duration:1.05,weapon:'none'},Fall:{label:'摔落',duration:1.15,weapon:'none'},Death:{label:'死亡倒地',duration:1.65,weapon:'none'},
 Stun:{label:'暈眩',duration:1.5,loop:true,weapon:'none'},Fear:{label:'恐懼',duration:1.25,loop:true,weapon:'none'},Silence:{label:'沉默・施法中斷',duration:1,weapon:'none'},
 Swim:{label:'游泳',duration:1.2,loop:true,weapon:'none'},Drown:{label:'溺水掙扎',duration:1.4,loop:true,weapon:'none'},
 Cast:{label:'單手施法',duration:1.2,weapon:'none'},CastTwo:{label:'雙手施法',duration:1.6,weapon:'none'},Heal:{label:'治療',duration:1.4,weapon:'none'},Channel:{label:'引導施法',duration:1.8,loop:true,weapon:'none'},
 Jump:{label:'跳躍',duration:.95,weapon:'none'},Ganfan:{label:'雁反・招架 → 返斬',duration:1.6,weapon:'sword'},
 LionFlash:{label:'奧義・獅子瞬斬（黑劍代用）',duration:1.35,weapon:'sword'},ShadowSlash:{label:'幽影連斬・四段',duration:2.1,weapon:'sword'},
 GroundSmash:{label:'跳躍震地斬',duration:1.35,weapon:'sword'},SwordDance:{label:'劍舞・三段',duration:2.0,weapon:'sword'}
});
const sat=x=>Math.max(0,Math.min(1,x)),ease=x=>{x=sat(x);return x*x*(3-2*x);},pulse=x=>Math.sin(Math.PI*sat(x));
const radians=x=>x*Math.PI/180;
function axisAngle(axis,degrees){const a=radians(degrees)/2;return [...scale(unit(axis),Math.sin(a)),Math.cos(a)];}
// Each row: time, body pitch, yaw, roll, pelvis lower (fraction of leg length),
// left hand / right hand targets relative to shoulders in arm lengths.
// The authored table uses negative X for anatomical left. Convert once using
// the actual bind shoulders; the source woman GLB has anatomical left at +X.
const neutral=[0,0,0,0,[0,-.96,.05],[0,-.96,.05]];
const ready=[12,-18,0,.09,[-.28,-.32,.65],[.3,-.42,.4]];
const parry=[-9,20,0,.10,[.35,.27,.65],[-.28,-.35,.5]];
const strike=[21,43,-9,.10,[.52,-.18,.72],[.55,-.35,-.22]];
const recoil=[-27,-15,12,.10,[-.48,-.25,.52],[.5,-.28,.47]];
const guard=[-8,0,0,.13,[.30,.12,.60],[-.25,.08,.64]];
const cast=[-5,0,0,0,[-.35,.62,.48],[.4,.30,.51]];
const cast2=[-7,0,0,.02,[-.22,.52,.70],[.22,.52,.70]];
const fear=[-16,0,9,.15,[.20,.45,.55],[-.20,.45,.55]];
const down=[65,8,18,.38,[-.3,-.60,.45],[.40,-.58,.45]];
const shot=[0,-72,0,.03,[0,.04,.45],[.10,.15,.48]];
const shotDraw=[-4,-76,0,.03,[0,.04,.89],[.10,.15,.16]];
const shotRelease=[0,-72,0,.03,[0,.04,.89],[.10,.15,.16]];
const poses={
 GreatSlash:[[0,neutral],[.25,[-15,-35,0,.16,[-.18,.70,.44],[-.65,.52,.38]]],[.46,[18,45,0,.18,[.4,-.18,.68],[-.4,-.12,.62]]],[.73,strike],[1,neutral]],
 Thrust:[[0,neutral],[.28,ready],[.49,[24,12,0,.12,[0,-.10,.99],[.42,-.30,-.20]]],[.70,strike],[1,neutral]],
 Shot:[[0,neutral],[.18,[0,-40,0,.015,[0,.04,.45],[.10,.15,.48]]],[.34,shot],[.60,shotDraw],[.76,shotRelease],[1,neutral]],
 Parry:[[0,ready],[.32,parry],[.56,guard],[1,neutral]],Block:[[0,neutral],[.28,guard],[.60,recoil],[1,neutral]],
 Dodge:[[0,neutral],[.22,ready],[.48,[19,18,-28,.28,[-.6,-.25,.32],[.55,-.30,.30]]],[.75,ready],[1,neutral]],
 Hurt:[[0,neutral],[.25,recoil],[.55,[-13,3,9,.12,[-.3,-.48,.24],[.4,-.48,.2]]],[1,neutral]],
 Knockback:[[0,neutral],[.24,recoil],[.52,[-57,-16,23,.02,[-.75,.30,.15],[.75,.38,.10]]],[.85,down],[1,neutral]],
 Fall:[[0,neutral],[.35,[-16,0,0,.04,[-.72,.3,.2],[.72,.3,.2]]],[.74,down],[1,neutral]],
 Death:[[0,neutral],[.22,recoil],[.55,down],[.85,[82,5,14,.43,[-.55,-.35,.2],[.55,-.38,.2]]],[1,[88,5,14,.48,[-.55,-.35,.2],[.55,-.38,.2]]]],
 Stun:[[0,[-6,-9,10,.10,[-.2,-.85,.1],[.2,-.85,.1]]],[.5,[10,9,-10,.16,[-.15,-.90,.15],[.15,-.9,.15]]],[1,[-6,-9,10,.10,[-.2,-.85,.1],[.2,-.85,.1]]]],
 Fear:[[0,fear],[.5,[-20,-7,-7,.17,[.22,.52,.5],[-.22,.51,.5]]],[1,fear]],
 Silence:[[0,cast],[.3,cast2],[.46,recoil],[.70,down],[1,neutral]],
 Cast:[[0,neutral],[.27,ready],[.56,cast],[.8,[-2,7,0,0,[-.28,.16,.88],[.35,-.42,.25]]],[1,neutral]],
 CastTwo:[[0,neutral],[.30,cast2],[.65,[-12,0,0,.03,[-.45,.78,.30],[.45,.78,.30]]],[.82,cast2],[1,neutral]],
 Heal:[[0,neutral],[.28,guard],[.64,cast2],[.86,cast],[1,neutral]],Channel:[[0,cast2],[.5,[-10,0,0,.02,[-.25,.72,.55],[.25,.72,.55]]],[1,cast2]],
 Jump:[[0,neutral],[.26,down],[.53,[-10,0,0,.12,[-.42,.40,.3],[.42,.40,.3]]],[.81,down],[1,neutral]],
 Strike:[[0,neutral],[.24,ready],[.53,strike],[.76,[-3,36,0,.05,[.48,-.5,.45],[.4,-.55,.0]]],[1,neutral]],
 Ganfan:[[0,ready],[.25,parry],[.43,guard],[.57,ready],[.72,strike],[1,neutral]],
 LionFlash:[[0,neutral],[.32,[28,-32,0,.22,[-.45,-.24,.5],[.32,-.5,-.2]]],[.52,strike],[.78,[14,38,0,.08,[.68,-.32,.55],[.4,-.45,-.2]]],[1,neutral]],
 GroundSmash:[[0,neutral],[.20,down],[.43,[-12,0,0,.03,[-.1,.90,.3],[-.50,.66,.3]]],[.69,[45,0,0,.34,[.06,-.5,.82],[-.34,-.5,.65]]],[1,neutral]]
};
function interpolatePose(name,t){const rows=poses[name];let i=0;while(i<rows.length-2&&t>rows[i+1][0])i++;const [a,v]=rows[i],[b,w]=rows[i+1],f=ease((t-a)/(b-a));return v.map((x,k)=>Array.isArray(x)?x.map((y,j)=>y+(w[k][j]-y)*f):x+(w[k]-x)*f);}
export function previewDisplacement(name,t){t=sat(t);const p=pulse(t);switch(name){case'Dodge':return [.43*p,0,0];case'Knockback':return [0,.75*p,-.85*ease(t)];case'Fall':return [0,.65*(1-ease(t)),0];case'Jump':return [0,.53*p,0];case'GroundSmash':return [0,.64*pulse((t-.18)/.54),.60*ease((t-.18)/.53)];case'LionFlash':return [0,0,1.65*ease((t-.30)/.45)];case'ShadowSlash':{const k=Math.min(3,Math.floor(t*4)),f=pulse(t*4-k);return [Math.sin(k*Math.PI/2)*.52*f,0,Math.cos(k*Math.PI/2)*.52*f];}case'SwordDance':return [Math.sin(t*Math.PI*2)*.43,0,.25*p];case'Drown':return [0,-.20-.12*Math.sin(t*Math.PI*2),0];case'Swim':return [0,-.30,0];default:return [0,0,0];}}
// V25: derive anatomical axes from actual hand bind joints. A wrist is a joint,
// not a weapon origin. The metacarpal socket is separate from the wrist.
const projectPlane=(v,n)=>sub(v,scale(n,dot(v,n)));
function frameRotation(a,b,c,d){
 a=unit(a);c=unit(c);const q=align(a,c),u=unit(projectPlane(rot(q,b),c)),v=unit(projectPlane(d,c));
 if(Math.hypot(...u)<.5||Math.hypot(...v)<.5)return q;
 return unit(mul(axisAngle(c,Math.atan2(dot(c,cross(u,v)),dot(u,v))*180/Math.PI),q));
}
export function handBindFrame(tn,tw,side){
 const w=tw[tn.get('hand_'+side)],j=name=>tw[tn.get(name+'_'+side)].p;
 const knuckles=['index_01','middle_01','ring_01','pinky_01'].map(j);
 const knuckle=scale(knuckles.reduce(add),1/knuckles.length);
 const f=unit(sub(knuckle,w.p)),u=unit(projectPlane(sub(j('index_01'),j('pinky_01')),f));
 if(Math.hypot(...f)<.5||Math.hypot(...u)<.5)throw Error('Invalid hand socket '+side);
 return {forward:rot(inv(w.q),f),up:rot(inv(w.q),u),width:Math.abs(dot(sub(j('index_01'),j('pinky_01')),u)),grip:rot(inv(w.q),scale(sub(knuckle,w.p),.5)),
   pinch:rot(inv(w.q),sub(scale(add(j('index_01'),j('thumb_01')),.5),w.p))};
}
// The source bow string is a separate straight tube; identify the actual
// central handle cross-section at its midpoint, not the old hand origin.
export function measurePreviewBow(body,string){
 const lo=Math.min(...string.map(v=>v[1])),hi=Math.max(...string.map(v=>v[1]));
 const mean=pts=>scale(pts.reduce(add),1/pts.length);
 const top=mean(string.filter(v=>Math.abs(v[1]-hi)<1e-5)),bottom=mean(string.filter(v=>Math.abs(v[1]-lo)<1e-5));
 const midpoint=scale(add(top,bottom),.5),up=unit(sub(top,bottom));
 const nearest=Math.min(...body.map(p=>Math.abs(dot(sub(p,midpoint),up))));
 const section=body.filter(p=>Math.abs(dot(sub(p,midpoint),up))<nearest+1e-5);
 const grip=[0,1,2].map(k=>(Math.min(...section.map(p=>p[k]))+Math.max(...section.map(p=>p[k])))/2);
 const front=unit(projectPlane(sub(grip,midpoint),up)),right=unit(cross(up,front));
 if(Math.hypot(...front)<.5||hi<=lo)throw Error('Invalid bow handle/string geometry');
 const radius=Math.max(...string.map(p=>Math.hypot(...projectPlane(sub(p,midpoint),up))));
 return {grip,up,front,right,top,bottom,midpoint,radius};
}
export function bowSocketPoint(p,bow,hand){
 const d=sub(p,bow.grip),x=unit(cross(hand.up,hand.forward));
 return add(hand.grip,add(scale(x,dot(d,bow.right)),add(scale(hand.up,dot(d,bow.up)),scale(hand.forward,dot(d,bow.front)))));
}
// Native drawn sword mesh uses +Z along its grip towards the blade. Its
// measured handle spans both palms; place the main hand at the blade end.
export function measurePreviewSword(points,left,right){
 const lo=[0,1,2].map(k=>Math.min(...points.map(p=>p[k]))),hi=[0,1,2].map(k=>Math.max(...points.map(p=>p[k]))),center=scale(add(lo,hi),.5),length=hi[2]-lo[2];
 if(length<=0)throw Error('Invalid sword grip geometry');
 const primary=add(center,[0,0,Math.max(0,(length-left.width)*.5)]),secondary=add(center,[0,0,-Math.max(0,(length-right.width)*.5)]);
 return {primary,secondary,length,twoHandsFit:length>=left.width+right.width};
}
export function swordSocketPoint(p,sword,hand){const d=sub(p,sword.primary),y=scale(hand.forward,-1),z=hand.up,x=unit(cross(y,z));return add(hand.grip,add(scale(x,d[0]),add(scale(y,d[1]),scale(z,d[2]))));}
// Direction for a joint is set in world space using its actual bind frame.
// This removes the arbitrary roll introduced by shortest-arc aim alone.
export function limbOrientation(bindA,bindB,bindNormal,poseA,poseB,poseNormal,bindQ){
 return unit(mul(frameRotation(sub(bindB,bindA),bindNormal,sub(poseB,poseA),poseNormal),bindQ));
}
// Solve a two-link chain in actual model units, preserving both segment lengths.
export function solvePreviewLimb(origin,target,pole,l1,l2){const delta=sub(target,origin),distance=Math.hypot(...delta),d=Math.max(Math.abs(l1-l2)+1e-6,Math.min(l1+l2-1e-6,distance)),dir=distance>1e-8?unit(delta):[0,-1,0];let bend=sub(pole,scale(dir,dot(pole,dir)));if(Math.hypot(...bend)<1e-8)bend=cross(dir,Math.abs(dir[0])<.8?[1,0,0]:[0,1,0]);bend=unit(bend);const along=(l1*l1-l2*l2+d*d)/(2*d);return {elbow:add(origin,add(scale(dir,along),scale(bend,Math.sqrt(Math.max(0,l1*l1-along*along))))),end:add(origin,scale(dir,d))};}
// Authored X is anatomical-left negative. The GLB is left-positive; don't
// send the right arm through the torso just because the table was tested on a
// mirrored synthetic skeleton. Derive the conversion from its actual shoulders.
export function authoredArmVector(v,leftShoulder,rightShoulder){
 const x=Math.sign(rightShoulder[0]-leftShoulder[0])||1;return [v[0]*x,v[1],v[2]];
}
export function authoredPose(name,t,base,ctx){const {th,tn,tw,bind,bow,sword}=ctx;const out=base.out.map(l=>({p:[...l.p],q:[...l.q]}));let world=fk(out,th);const index=n=>tn.get(n);
 function setWorld(n,q){const i=index(n);if(i==null)return;const p=th.parents[i];out[i].q=unit(mul(inv(p<0?I:world[p].q),q));world=fk(out,th);}
 function rotateWorld(n,q){const i=index(n);if(i!=null)setWorld(n,mul(q,world[i].q));}
 function limb(side,kind,target,pole){const names=(kind==='arm'?['upperarm','lowerarm','hand']:['thigh','calf','foot']).map(n=>n+'_'+side),[a,b,c]=names.map(index);if([a,b,c].some(i=>i==null))return;const l1=Math.hypot(...sub(tw[b].p,tw[a].p)),l2=Math.hypot(...sub(tw[c].p,tw[b].p));if(Math.min(l1,l2)<1e-6)return;
 const solved=solvePreviewLimb(world[a].p,target,pole,l1,l2);
 // Legs are outside this correction: retain V24's original aiming behavior.
 if(kind!=='arm'){const aim=(i,j,p)=>{const from=sub(world[j].p,world[i].p),to=sub(p,world[i].p);if(Math.hypot(...from)>1e-7&&Math.hypot(...to)>1e-7)rotateWorld(names[i===a?0:1],align(from,to));};aim(a,b,solved.elbow);aim(b,c,solved.end);return;}
 const first=sub(tw[b].p,tw[a].p),second=sub(tw[c].p,tw[b].p),n=cross(first,second),pn=cross(sub(solved.elbow,world[a].p),sub(solved.end,solved.elbow));
 const normal=Math.hypot(...n)>1e-6?unit(n):unit(cross(first,kind==='arm'?[0,0,1]:[1,0,0]));
 const poseNormal=Math.hypot(...pn)>1e-8?unit(pn):unit(cross(sub(solved.end,world[a].p),pole));
 setWorld(names[0],limbOrientation(tw[a].p,tw[b].p,normal,world[a].p,solved.elbow,poseNormal,tw[a].q));
 setWorld(names[1],limbOrientation(tw[b].p,tw[c].p,normal,world[b].p,solved.end,poseNormal,tw[b].q));
 // The hand retains its actual bind-local rotation and is
 // never independently translated or allowed to inherit the old Idle twist.
 if(bind){out[c].q=[...bind[c].q];world=fk(out,th);}
 }
 function handAim(side,forward,up,weight=1){const h=index('hand_'+side),e=index('lowerarm_'+side);if(h==null||e==null)return;
 const frame=handBindFrame(tn,tw,side),axis=unit(sub(world[h].p,world[e].p)),desired=unit(forward),angle=Math.acos(Math.max(-1,Math.min(1,dot(axis,desired))));
 // Presentation joint limit, not a grip offset: keep wrist flexion within 35°.
 const f=angle>radians(35)?rot(slerp(I,align(axis,desired),radians(35)/angle),axis):desired;
 const q=frameRotation(frame.forward,frame.up,f,up);setWorld('hand_'+side,slerp(world[h].q,q,weight));
 }
 function socket(side,local){const w=world[index('hand_'+side)];return add(w.p,rot(w.q,local));}

 let phase=t,kind=name;if(name==='TripleShot'){kind='Shot';phase=Math.min(1,t*3-Math.min(2,Math.floor(t*3)));}if(name==='ShadowSlash'||name==='SwordDance'){const count=name==='ShadowSlash'?4:3;phase=Math.min(1,t*count-Math.min(count-1,Math.floor(t*count)));kind='Strike';}
 let v;if(kind==='Swim'||kind==='Drown'){const q=t*Math.PI*2,w=Math.sin(q),c=Math.cos(q);v=kind==='Swim'?[64,0,8*w,.02,[-.34,.62*w,.64*c], [.34,-.62*w,-.64*c]]:[-12,0,10*w,.08,[-.55,.55+.24*w,.32],[.55,.55-.24*w,.32]];}else v=interpolatePose(kind,phase);
 const [pitch,yaw,roll,lower,left,right]=v,hip=index('pelvis'),thigh=index('thigh_l'),calf=index('calf_l'),foot=index('foot_l');const leg=thigh==null||calf==null||foot==null?0:Math.hypot(...sub(tw[calf].p,tw[thigh].p))+Math.hypot(...sub(tw[foot].p,tw[calf].p));
 if(hip!=null){const parent=th.parents[hip];out[hip].p=add(out[hip].p,rot(inv(parent<0?I:world[parent].q),[0,-leg*lower,0]));world=fk(out,th);}
 // Grounded clips bend spine while the pelvis remains a stance anchor.
 rotateWorld('spine_01',axisAngle([1,0,0],pitch*.40));rotateWorld('spine_02',axisAngle([1,0,0],pitch*.35));rotateWorld('spine_03',mul(axisAngle([0,1,0],yaw),mul(axisAngle([0,0,1],roll),axisAngle([1,0,0],pitch*.25))));
 const airborne=['Swim','Drown','Knockback','Fall','Jump','GroundSmash','Death'].includes(kind);if(airborne){rotateWorld('pelvis',axisAngle([1,0,0],kind==='Swim'?48:kind==='Death'?70*ease((t-.45)/.55):kind==='Knockback'?-28*pulse(t):0));}
 // Keep the actual imported idle arm shape at neutral keys. For other
 // authored keys map X to the anatomical side of the actual rig.
 const leftShoulder=tw[index('upperarm_l')].p,rightShoulder=tw[index('upperarm_r')].p;
 const rightSign=Math.sign(rightShoulder[0]-leftShoulder[0])||1;
 const armLen=side=>{const [a,b,c]=['upperarm','lowerarm','hand'].map(n=>index(n+'_'+side));return Math.hypot(...sub(tw[b].p,tw[a].p))+Math.hypot(...sub(tw[c].p,tw[b].p));};
 const idleWrist=side=>{const a=index('upperarm_'+side),h=index('hand_'+side);return add(world[a].p,rot(mul(world[a].q,inv(base.world[a].q)),sub(base.world[h].p,base.world[a].p)));};
 const armIdle={l:idleWrist('l'),r:idleWrist('r')};
 for(const [side,hand] of [['l',left],['r',right]]){
  const a=index('upperarm_'+side),b=index('lowerarm_'+side),c=index('hand_'+side);if([a,b,c].some(i=>i==null))continue;
  if(kind==='Shot'||['GreatSlash','GroundSmash','LionFlash','Thrust','Parry','Block','Ganfan','Strike'].includes(kind))continue;
  const length=armLen(side),sign=side==='r'?rightSign:-rightSign;
  const goal=add(world[a].p,scale(authoredArmVector(hand,leftShoulder,rightShoulder),length));
  const weight=ease(Math.hypot(...sub(hand,[0,-.96,.05]))/.28);
  if(weight>0){limb(side,'arm',goal,[sign,-.65,-.4]);for(const i of [a,b,c])out[i].q=slerp(base.out[i].q,out[i].q,weight);world=fk(out,th);}
 }
 for(const side of ['l','r']){const i=index('foot_'+side);if(i==null)continue;const step=kind==='Dodge'?(side==='l'?-.22:.22)*leg*pulse(t):kind==='LionFlash'?(side==='l'?.23:-.20)*leg*pulse(t):0;const kick=kind==='Swim'?(side==='l'?1:-1)*Math.sin(t*Math.PI*2)*leg*.22:0;const target=add(base.world[i].p,[step,airborne?leg*.22*pulse(t):0,kick+(kind==='LionFlash'?step:0)]);if(kind!=='Death'||t<.55)limb(side,'leg',target,[0,0,1]);}
 let bowNock=null,gripReport=null;
 if(kind==='Shot'){
  const h=index('hand_l'),r=index('upperarm_r'),rh=index('hand_r'),head=index('Head'),neck=index('neck_01');
  if([h,r,rh,head,neck].every(i=>i!=null)){
   // Reference sequence: carry -> reach over shoulder -> bring arrow to
   // string -> extend bow and anchor at the draw-side cheek -> release ->
   // recover. All positions below are landmark-relative, not wrist teleports.
   const lf=handBindFrame(tn,tw,'l'),rf=handBindFrame(tn,tw,'r'),L=armLen('l'),R=armLen('r');
   const shoulderSpan=Math.hypot(...sub(leftShoulder,rightShoulder)),headSpan=Math.hypot(...sub(tw[head].p,tw[neck].p));
   const up=[0,1,0],side=[rightSign,0,0];
   const reach=ease(phase/.17),nockIn=ease((phase-.17)/.17),draw=ease((phase-.34)/.26),release=ease((phase-.63)/.10),recover=ease((phase-.77)/.23);
   const aimWeight=reach*(1-recover);
   // Torso turns sideways; head looks towards the target rather than
   // following the chest and presenting the wrong cheek.
   setWorld('Head',slerp(world[head].q,base.world[head].q,aimWeight));
   const cheek=add(world[head].p,add(scale(side,shoulderSpan*.29),[0,-headSpan*.40,headSpan*.48]));
   const ls=world[index('upperarm_l')].p;
   const raised=add(ls,[-rightSign*L*.12,L*.56,L*.20]);
   const close=add(ls,[-rightSign*L*(ctx.clearBowChamber?.27:.10),L*.19,L*(ctx.clearBowChamber?.70:.39)]);
   const extended=add(ls,[-rightSign*L*.04,L*.21,L*.89]);
   const leftTarget=lerp3(lerp3(lerp3(armIdle.l,raised,reach),close,nockIn),extended,draw);
   limb('l','arm',lerp3(leftTarget,armIdle.l,recover),[-rightSign,-.8,-.2]);
   // The bow follows the measured left-hand grip. Lift at retrieval, then
   // align bow front with the shot line; keep the wrist on the forearm.
   const line=unit(sub(socket('l',lf.grip),cheek));
   handAim('l',unit(lerp3([0,1,0],line,nockIn)),unit(lerp3([0,0,-1],up,nockIn)),aimWeight);
   const l=world[h],grip=socket('l',lf.grip),direction=rot(l.q,lf.forward);
   const restString=bow?socket('l',bowSocketPoint(bow.midpoint,bow,lf)):grip;
   // The draw target is independent of the actual hand, and remains at
   // the anatomical right cheek. Moving the string to the wrong wrist would
   // hide exactly the failure reported by the user.
   const initialDraw=ctx.clearBowChamber?smooth(.25,.34,phase)*.57:0;
   const clearance=ctx.clearBowChamber?smooth(.255,.33,phase)*smooth(.60,.40,phase):0;
   const palmSide=.28;
   const drawn=add(lerp3(restString,cheek,initialDraw+(1-initialDraw)*draw),[rightSign*shoulderSpan*palmSide*clearance,0,0]),stringTarget=lerp3(drawn,restString,release);
   const rs=world[r].p;
   const retrieval=add(rs,add(scale(side,R*.25),[0,R*.42,-R*.33]));
   const outside=add(cheek,add(scale(side,shoulderSpan*(ctx.clearBowChamber?.60:.42)),[0,headSpan*.25,shoulderSpan*(ctx.clearBowChamber?.53:.72)]));
   const follow=add(cheek,[0,0,-headSpan*1.15]);
   const approach=phase<.17?lerp3(socket('r',rf.pinch),retrieval,reach):phase<.255?lerp3(retrieval,outside,ease((phase-.17)/.085)):lerp3(outside,drawn,ease((phase-.255)/.085));
   const desired=lerp3(approach,follow,release);
   const target=lerp3(desired,add(armIdle.r,rot(base.world[rh].q,rf.pinch)),recover);
   const pole=add(scale(side,1+clearance*.25),[0,.12+clearance*.25,-1]);
   // Use the measured palm socket, iterate its actual reachable wrist
   // position, and never mutate the hand translation or chase it with the bow.
   const rightDirection=unit(lerp3([0,1,-.45],direction,nockIn));
   for(let k=0;k<8;k++){
    handAim('r',rightDirection,up,aimWeight);
    limb('r','arm',sub(target,rot(world[rh].q,rf.pinch)),pole);
    handAim('r',rightDirection,up,aimWeight);
   }
   if(aimWeight<1){for(const side of ['l','r'])for(const n of ['upperarm','lowerarm','hand']){const i=index(n+'_'+side);out[i].q=slerp(base.out[i].q,out[i].q,aimWeight);}world=fk(out,th);}
   // No string deformation before nocking. The string is controlled by its
   // own target and springs back on release. Diagnostics expose the residual.
   const actual=socket('r',rf.pinch),leftNow=world[h];
   if(phase>=.34&&phase<.73){const p=phase<.63?drawn:stringTarget;bowNock=rot(inv(leftNow.q),sub(p,leftNow.p));}
   gripReport={phase,cheek,desired:target,actual,restString,drawn,stringTarget,error:Math.hypot(...sub(actual,target)),contact:phase>=.34&&phase<=.63};
  }
 }
 // The accepted Slash mounts the blade at the anatomical left palm, with
 // +Z of the mesh mapped to hand.up (index-to-pinky frame). Do not swap
 // that mount or the accepted bow. All other sword poses use the same frame.
 if(['GreatSlash','GroundSmash','LionFlash','Thrust','Parry','Block','Ganfan','Strike'].includes(kind)){
  const h=index('hand_l'),r=index('hand_r'),ls=index('upperarm_l'),rs=index('upperarm_r');
  if([h,r,ls,rs].every(i=>i!=null)){
   const lf=handBindFrame(tn,tw,'l'),rf=handBindFrame(tn,tw,'r'),L=armLen('l');
   const two=['GreatSlash','GroundSmash','LionFlash'].includes(kind);
   const center=scale(add(world[ls].p,world[rs].p),.5),side=[-rightSign,0,0];
   const idleGrip=add(base.world[h].p,rot(base.world[h].q,lf.grip)),idleAxis=rot(base.world[h].q,lf.up);
   const relative=(x,y,z)=>add(center,add(scale(side,x*L),[0,y*L,z*L]));
   // Position is the primary PALM, not the wrist. Blade is independently
   // aimed in the attack direction. Pull thrust back along the same line.
   const readyGrip=relative(.10,-.25,.32),readyAxis=[0,.84,.54];
   const start=[0,two?readyGrip:idleGrip,two?readyAxis:idleAxis],end=[1,two?readyGrip:idleGrip,two?readyAxis:idleAxis];
   const keysFor={
    Thrust:[start,[.25,relative(.32,-.38,.22),[0,0,1]],[.49,relative(.27,-.46,.63),[0,0,1]],[.60,relative(.27,-.46,.63),[0,0,1]],[.82,relative(.32,-.38,.22),[0,0,1]],end],
    GreatSlash:[start,[.27,relative(.13,.45,.23),[0,.86,-.5]],[.43,relative(.08,.41,.43),[0,1,0]],[.64,relative(.06,-.34,.53),[0,-.68,.73]],[.77,relative(.04,-.47,.40),[0,-.87,.49]],end],
    GroundSmash:[start,[.21,relative(.10,-.30,.27),[0,.80,-.6]],[.46,relative(.10,.47,.24),[0,.82,-.57]],[.55,relative(.08,.05,.45),[0,.15,1]],[.68,relative(.04,-.40,.62),[0,-.90,.44]],[.82,relative(.04,-.45,.40),[0,-.83,.55]],end],
    LionFlash:[start,[.30,relative(.12,-.28,.32),[-side[0],.70,-.10]],[.50,relative(.03,-.31,.49),[0,.10,1]],[.72,relative(.04,-.30,.36),[side[0],.60,.2]],end],
    Parry:[start,[.32,relative(.13,-.14,.48),[-side[0],.83,.18]],[.56,relative(.18,-.13,.38),[-side[0],.83,.18]],end],
    Block:[start,[.28,relative(.12,-.17,.45),[-side[0],.68,.1]],[.60,relative(.12,-.17,.36),[-side[0],.68,.1]],end],
    Ganfan:[start,[.25,relative(.13,-.14,.48),[-side[0],.83,.18]],[.43,relative(.18,-.13,.38),[-side[0],.83,.18]],[.57,relative(.36,.05,.20),[side[0],.70,-.2]],[.72,relative(-.10,-.12,.51),[-side[0],-.1,.7]],end],
    Strike:[start,[.24,relative(.38,.08,.19),[side[0],.75,-.25]],[.53,relative(.02,-.25,.48),[0,.10,1]],[.76,relative(-.10,-.25,.36),[-side[0],-.2,.35]],end]
   };
   const keys=keysFor[kind];let j=0;while(j<keys.length-2&&phase>keys[j+1][0])j++;
   const [a,pa,da]=keys[j],[b,pb,db]=keys[j+1],f=ease((phase-a)/(b-a));
   const blade=rot(slerp(I,align(unit(da),unit(db)),f),unit(da)),grip=lerp3(pa,pb,f);
   // Two hands must share one rigid hilt; choose a reachable stance for both.
   // Use measured palm widths/hilt length, not a second independent weapon.
   const separation=sword?Math.hypot(...sub(sword.primary,sword.secondary)):lf.width+rf.width;
   const weight=two?1:ease(phase/.12)*ease((1-phase)/.12);
   function gripArm(sideName,frame,target,axis){
    const a=index('upperarm_'+sideName),e=index('lowerarm_'+sideName),w=index('hand_'+sideName);
    const origin=world[a].p,sign=sideName==='l'?-rightSign:rightSign;
    // The hand knuckle axis is the blade axis. Choose palm-forward from
    // the reachable forearm plane and keep the elbow on its anatomical side.
    const l1=Math.hypot(...sub(tw[e].p,tw[a].p)),l2=Math.hypot(...sub(tw[w].p,tw[e].p));
    const normal=unit(cross(frame.forward,frame.up)),gf=dot(frame.grip,frame.forward),gu=dot(frame.grip,frame.up),gn=dot(frame.grip,normal);
    const offset=sub(sub(target,origin),scale(axis,gu)),projected=projectPlane(offset,axis),radius=Math.hypot(...projected),m=gf+l2,n=gn,reach=Math.hypot(m,n);
    let ref=radius>1e-7?unit(projected):unit(projectPlane([sign,-1,.1],axis));
    if(Math.hypot(...ref)<.5)ref=unit(projectPlane([0,0,1],axis));
    const cosAngle=(dot(offset,offset)+reach*reach-l1*l1)/(2*Math.max(1e-8,radius*reach));
    const angle=Math.acos(Math.max(-1,Math.min(1,cosAngle))),bias=Math.atan2(n,m);
    // Solve the palm roll analytically for the measured upper/lower-arm
    // lengths, then select the anatomical outward/down elbow solution.
    // Select a fixed anatomical branch; picking the locally best branch each
    // frame produces 180-degree elbow snaps even when both sockets coincide.
    const k=sign>0?-1:1;
    const forward=rot(axisAngle(axis,(bias+k*angle)*180/Math.PI),ref),q=frameRotation(frame.forward,frame.up,forward,axis);
    const wrist=sub(target,rot(q,frame.grip)),d=unit(sub(wrist,origin));
    let pole=scale(projectPlane(forward,d),-1);if(Math.hypot(...pole)<1e-6)pole=[sign,-.8,-.1];
    limb(sideName,'arm',wrist,pole);setWorld('hand_'+sideName,q);
    return {target,actual:socket(sideName,frame.grip),wristDot:dot(unit(sub(world[w].p,world[e].p)),rot(world[w].q,frame.forward))};
   }
   if(weight>0){
    const main=gripArm('l',lf,grip,blade);
    // Use the ACTUAL rigid left-hand socket after reach clamping for the
    // second hand. The authored primary target remains independently reported.
    const actualBlade=rot(world[h].q,lf.up),actualSupport=sub(main.actual,scale(actualBlade,separation));
    if(two)gripArm('r',rf,actualSupport,actualBlade);
    for(const s of two?['l','r']:['l'])for(const n of ['upperarm','lowerarm','hand']){const i=index(n+'_'+s);out[i].q=slerp(base.out[i].q,out[i].q,weight);}world=fk(out,th);
    const primary=socket('l',lf.grip),direction=rot(world[h].q,lf.up),secondary=sub(primary,scale(direction,separation));
    gripReport={kind,phase,weight,desired:grip,actual:primary,blade:direction,desiredBlade:blade,error:Math.hypot(...sub(primary,grip)),wristDot:main.wristDot,twoHands:two,secondary,secondaryActual:two?socket('r',rf.grip):null,secondaryError:two?Math.hypot(...sub(socket('r',rf.grip),secondary)):null,contact:weight>.999999};
   }
  }
 }
 if(kind==='Stun'||kind==='Fear'||kind==='Silence')rotateWorld('Head',axisAngle([0,0,1],kind==='Stun'?13*Math.sin(t*Math.PI*2):5*Math.sin(t*Math.PI*2)));
 return {out,world,bowNock,gripReport};}

export function retarget(source,target,{clearBowChamber=false}={}){const sj=source.j,tj=target.j,sh=hierarchy(sj),th=hierarchy(tj),sl=rest(sj),tl=rest(tj),sw=fk(sl,sh),tw=fk(tl,th),sn=new Map(sj.nodes.map((n,i)=>[n.name,i])),tn=new Map(tj.skins[0].joints.map(i=>[tj.nodes[i].name,i]));const ids=tj.skins[0].joints, mapping=new Map();for(const i of ids){const n=srcName(tj.nodes[i].name);if(n&&sn.has(n))mapping.set(i,sn.get(n));}if(mapping.size<50)throw Error('映射不足 '+mapping.size);const sm=new Set(mapping.values()),tm=new Set(mapping.keys());function direction(j,w,i,set){const c=(j.nodes[i].children||[]).filter(k=>set.has(k));return c.length===1?sub(w[c[0]].p,w[i].p):null;}
 const correction=new Map();for(const [ti,si] of mapping){const a=direction(tj,tw,ti,tm),b=direction(sj,sw,si,sm),q=a&&b?align(a,b):I;correction.set(ti,mul(mul(inv(sw[si].q),q),tw[ti].q));}
 const hip=tn.get('pelvis'),srcHip=sn.get('DEF-hips'),height=tw[hip].p[1]/sw[srcHip].p[1];const clips={Idle:readClip(source,'Idle_Loop'),Walk:readClip(source,'Jog_Fwd_Loop'),Slash:readClip(source,'Sword_Attack')};
 function sampleSource(name,t){const c=clips[name]||clips.Idle;t=MOTION_PREVIEWS[name]?.loop?((t%c.duration)+c.duration)%c.duration:Math.max(0,Math.min(c.duration,t));const local=sl.map(l=>({...l}));for(const tr of c.tracks){let i=0;while(i<tr.t.length-2&&tr.t[i+1]<t)i++;const f=tr.step?(t>=tr.t[i+1]?1:0):Math.max(0,Math.min(1,(t-tr.t[i])/(tr.t[i+1]-tr.t[i]||1))),a=tr.v[i],b=tr.v[Math.min(i+1,tr.v.length-1)];local[tr.i][tr.q?'q':'p']=tr.q?slerp(a,b,f):a.map((x,k)=>x+(b[k]-x)*f);}
 const w=fk(local,sh),out=tl.map(l=>({...l})),world=[];const mirror=name==='Slash';for(const i of th.order){const p=th.parents[i],parent=p<0?{p:Z,q:I}:world[p],si=mapping.get(i);let l=out[i];if(si!==undefined){let q=w[si].q;if(mirror){const oi=sn.get(opposite(sj.nodes[si].name));const k=oi??si,delta=mul(w[k].q,inv(sw[k].q));q=mul([delta[0],-delta[1],-delta[2],delta[3]],sw[si].q);}const g=unit(mul(q,correction.get(i)));l.q=unit(mul(inv(parent.q),g));if(i===hip){let d=sub(w[srcHip].p,sw[srcHip].p);if(mirror)d=[-d[0],d[1],d[2]];l.p=rot(inv(parent.q),sub(add(tw[i].p,scale(d,height)),parent.p));}}world[i]={q:unit(mul(parent.q,l.q)),p:add(parent.p,rot(parent.q,l.p))};}return {out,world};}
 const imported={Hurt:'Hit_Chest',Death:'Death01',Cast:'Spell_Simple_Shoot'};
 for(const [name,clip] of Object.entries(imported))if(sj.animations.some(a=>a.name===clip))clips[name]=readClip(source,clip);
 const sourceClips={...clips};for(const [name,def] of Object.entries(MOTION_PREVIEWS))if(def.duration&&!sourceClips[name])clips[name]={duration:def.duration,loop:!!def.loop,authored:true};
 let bow=null,sword=null;
 function blendSample(a,b,f){const out=a.out.map((l,i)=>({p:lerp3(l.p,b.out[i].p,f),q:slerp(l.q,b.out[i].q,f)}));return {out,world:fk(out,th)};}
 function sample(name,t){
  if(sourceClips[name])return sampleSource(name,t);
  const def=MOTION_PREVIEWS[name];if(!def?.duration)return sampleSource('Idle',t);
  const f=def.loop?((t%def.duration)+def.duration)%def.duration/def.duration:sat(t/def.duration),idle=sampleSource('Idle',0),ctx={th,tn,tw,bind:tl,bow,sword,clearBowChamber};
  // Reuse the exact approved, mirrored Sword_Attack source for successive
  // cuts. Blend only the cycle boundaries, not the contact trajectory.
  if(name==='ShadowSlash'||name==='SwordDance'){
   const count=name==='ShadowSlash'?4:3,phase=Math.min(1,f*count-Math.min(count-1,Math.floor(f*count)));
   const strike=sampleSource('Slash',phase*sourceClips.Slash.duration),w=ease(phase/.12)*ease((1-phase)/.12);
   return blendSample(idle,strike,w);
  }
  if(name==='Ganfan'){
   if(f<=.43)return authoredPose('Parry',f/.43*.56,idle,ctx);
   const guard=authoredPose('Parry',.56,idle,ctx);
   if(f<.53)return blendSample(guard,sampleSource('Slash',0),ease((f-.43)/.10));
   const phase=(f-.53)/.47,strike=sampleSource('Slash',phase*sourceClips.Slash.duration);
   return blendSample(strike,idle,ease((phase-.88)/.12));
  }
  return authoredPose(name,f,idle,ctx);
 }
 return {clips,sample,tw,tn,ids,mapped:mapping.size,setBowCalibration:value=>{bow=value;},setSwordCalibration:value=>{sword=value;}};}
async function importModel(B,scene,g,root){const url=URL.createObjectURL(new Blob([g.buf],{type:'model/gltf-binary'}));try{const r=await importNativeParts(B,scene,url,root);for(const a of r.animationGroups||[])a.stop();const imported=[...r.meshes,...r.transformNodes];for(const n of imported)if(!n.parent)n.parent=root;const map=new Map();for(const n of imported)if(!n.getTotalVertices||n.getTotalVertices()===0)map.set(n.name,n);for(const s of r.skeletons)for(const b of s.bones){const n=b.getTransformNode?.();if(n)map.set(b.name,n);}return {r,map};}finally{URL.revokeObjectURL(url);}}
// V16: recolor the embedded SOURCE UV atlas, not the model geometry.
// Keep the original normal/roughness/metallic maps and all skin weights.
const clamp=(x,a=0,b=255)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
function recolorPixel(r,g,b,kind,x,y){
 const l=.2126*r+.7152*g+.0722*b;
 if(kind==='eye'){
  // The inspected T_Eye_Brown atlas has a single central iris (r≈.108).
  const rad=Math.hypot(x-.5,y-.5),chroma=r-b;
  const mask=(1-smooth(.097,.112,rad))*smooth(7,26,chroma)*smooth(17,39,l);
  const blue=[l*.63+5,l*.99+11,l*1.43+18];
  return [mix(r,blue[0],mask),mix(g,blue[1],mask),mix(b,blue[2],mask)];
 }
 if(kind==='hair')return [l*.60+9,l*.37+5,l*.24+4];
 if(kind==='skin'){
  // Keep lipstick, highlights and texture detail; shift the warm skin atlas
  // toward the reference's warmer ivory, leaving very dark pixels alone.
  const m=smooth(60,112,l)*smooth(8,24,r-b);
  return [mix(r,r+(255-r)*.30,m),mix(g,g+(255-g)*.35,m),mix(b,b+(255-b)*.38,m)];
 }
 // Observed Ranger atlas: saturated green cloth, warm brown leather,
 // pale desaturated metal. The green cloth is remapped separately per mesh.
 const green=smooth(3,14,g-r)*smooth(4,18,g-b);
 const value=clamp(l/120,0,1.6);
 let target;
 if(kind==='linen'){
  // Preserve dark seams, but lift mid-tone green fabric to warm ivory.
  const f=Math.pow(clamp(l/115,0,1.45),.64);
  target=[40+179*f,35+166*f,29+146*f];
 }else if(kind==='pants')target=[16+49*value,15+46*value,18+48*value];
 else target=[24+87*value,17+56*value,14+40*value];
 const metal=smooth(90,150,l)*(1-smooth(12,35,Math.max(r,g,b)-Math.min(r,g,b)));
 const leather=[r*.82,g*.75,b*.72];
 return [mix(mix(leather[0],l*1.12,metal*.42),target[0],green),mix(mix(leather[1],l*.96,metal*.42),target[1],green),mix(mix(leather[2],l*.70,metal*.42),target[2],green)];
}
function embeddedImage(g,material){
 const m=g.j.materials.find(m=>m.name===material),t=g.j.textures[m?.pbrMetallicRoughness?.baseColorTexture?.index];
 const im=g.j.images[t?.extensions?.EXT_texture_webp?.source??t?.source],view=g.j.bufferViews[im?.bufferView];
 if(!im||!view||view.buffer!==0)throw Error('缺少內嵌 UV 材質：'+material);
 return new Blob([new Uint8Array(g.buf,g.bin+(view.byteOffset||0),view.byteLength)],{type:im.mimeType});
}
async function decodeImage(blob){
 if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob);}catch{}}
 const url=URL.createObjectURL(blob);try{return await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('UV 圖片解碼失敗'));i.src=url;});}finally{URL.revokeObjectURL(url);}
}
async function paletteTexture(B,scene,g,source,kind,original,palette=recolorPixel){
 const im=await decodeImage(embeddedImage(g,source)),canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);im.close?.();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),d=pixels.data,range=tonalRange(d);
 for(let i=0;i<d.length;i+=4){const k=i/4,x=(k%canvas.width+.5)/canvas.width,y=(Math.floor(k/canvas.width)+.5)/canvas.height;const p=palette===designPixel&&DESIGN_RGB[kind]?calibratedPixel(d[i],d[i+1],d[i+2],kind,range):palette(d[i],d[i+1],d[i+2],kind,x,y);d[i]=clamp(p[0]);d[i+1]=clamp(p[1]);d[i+2]=clamp(p[2]);}
 ctx.putImageData(pixels,0,0);
 const tex=new B.DynamicTexture('Livia-V16-'+source+'-'+kind,canvas,scene,true,B.Texture.TRILINEAR_SAMPLINGMODE);
 // glTF UV origin matches the original non-inverted source texture.
 tex.update(false);tex.gammaSpace=true;tex.hasAlpha=original.hasAlpha;
 for(const k of ['wrapU','wrapV','coordinatesIndex','coordinatesMode','uOffset','vOffset','uScale','vScale','uAng','vAng','wAng','uRotationCenter','vRotationCenter','wRotationCenter','level'])if(original[k]!==undefined)tex[k]=original[k];
 return tex;
}
function meshPart(m,g){for(let n=m;n;n=n.parent){const name=g.j.meshes.find(p=>n.name===p.name||n.name.startsWith(p.name+'_primitive'));if(name)return name.name;}return null;}
async function customizeAppearance(B,scene,sets,assets){
 const cache=new Map(),changes=[],warnings=[];
 for(let i=0;i<sets.length;i++){const set=sets[i],g=assets[i];for(const m of set.r.meshes){if(!actorPartEnabled(m)||!m.getTotalVertices?.()||!m.material?.albedoTexture)continue;
 const part=meshPart(m,g);if(!part)continue;
 const old=m.material,source=g.j.materials.find(x=>old.name===x.name||old.name.startsWith(x.name+'_'))?.name;
 if(!source){warnings.push('未辨識材質 '+old.name+' / '+part);continue;}
 let kind;
 if(source==='skin')kind='skin';else if(source==='MI_Eyes')kind='eye';else if(source.startsWith('MI_Hair'))kind='hair';
 else if(source==='MI_Ranger')kind=['Ranger_Arms','Ranger_Body'].includes(part)?'linen':part==='Ranger_Legs'?'pants':'leather';
 if(!kind)continue;
 const key=i+'|'+old.uniqueId+'|'+kind;
 try{if(!cache.has(key)){const mat=old.clone('Livia-V16-'+part+'-'+kind);const release=nativePaletteEdit(old,mat,m);try{mat.albedoTexture=await paletteTexture(B,scene,g,source,kind,old.albedoTexture);mat.albedoColor=new B.Color3(1,1,1);if(kind==='hair'||kind==='graphite'||kind==='ivory'){mat.metallic=0;mat.roughness=.8;mat.metallicTexture=null;}release();cache.set(key,mat);}catch(e){release(true);mat.dispose(false,false);throw e;}}m.material=cache.get(key);changes.push(part+':'+kind);}catch(e){warnings.push(part+': '+e.message);}
 }}
 if(!changes.length)warnings.push('沒有材質成功更新');return {changes,warnings};
}

async function accessories(B,scene,root,head,rig,custom,design=false,swordLead="l",hiltTravel=0){const [a,b]=await Promise.all([fetch(nativeSharedAsset('./native-assets/model.json',import.meta.url)),fetch(nativeSharedAsset('./native-assets/model.bin',import.meta.url))]);if(!a.ok||!b.ok)throw Error('V12 配件資料不存在');const data=await a.json(),bin=await b.arrayBuffer(),read=v=>v.type==='u32'?new Uint32Array(bin,v.offset,v.length):new Float32Array(bin,v.offset,v.length),old=[];for(let i=0;i<data.joints.length;i++){const j=data.joints[i];old[i]=j.parent<0?j.rest:add(old[j.parent],j.rest);}
 const rawPoints=p=>{const v=read(p.position);return Array.from({length:v.length/3},(_,i)=>Array.from(v.slice(3*i,3*i+3)));};
 const bowParts=data.parts.filter(p=>p.group==='ranger_bow'),stringPart=bowParts.find(p=>data.materials[p.material]?.name==='feather'),bodyPart=bowParts.find(p=>data.materials[p.material]?.name==='darkleather');
 if(!stringPart||!bodyPart)throw Error('Missing actual bow grip/string geometry');const bowGeometry=measurePreviewBow(rawPoints(bodyPart),rawPoints(stringPart)),bowHand=handBindFrame(rig.tn,rig.tw,'l');rig.setBowCalibration(bowGeometry);
 const swordPart=data.parts.find(p=>p.group==='ranger_sword'&&p.mode===2&&data.materials[p.material]?.name==='darkleather');
 if(!swordPart)throw Error('Missing actual sword hilt geometry');const swordHand=handBindFrame(rig.tn,rig.tw,swordLead), support=handBindFrame(rig.tn,rig.tw,swordLead==='r'?'l':'r'), swordGeometry=measurePreviewSword(rawPoints(swordPart).map(p=>[-p[0],p[1],p[2]-(p[2]<0?hiltTravel:0)]),swordHand,support);rig.setSwordCalibration(swordGeometry);
 const name='hand_l',hand=rig.tn.get(name),chest=rig.tn.get('spine_03'),hw=rig.tw[hand],cw=rig.tw[chest],hip=rig.tn.get('pelvis'),pw=rig.tw[hip],anchor=head.map.get(name),chestAnchor=head.map.get('spine_03'),hipAnchor=head.map.get('pelvis');if(!anchor||!chestAnchor)throw Error('模型武器掛點缺失');const mats=new Map(),meshes=[];
 for(const p of data.parts){const drawn=p.group==='ranger_sword'&&p.mode===2,bow=p.group==='ranger_bow',cloak=!design&&p.group==='ranger_cloak',quiver=p.group==='ranger_quiver';const scabbard=custom&&p.group==='ranger_sword'&&p.mode!==2,sheathed=scabbard&&p.mode===1;
 const braid=custom&&!design&&p.group==='base'&&['hair','hairlight','hairdark'].includes(data.materials[p.material]?.name);
 if(!(drawn||bow||cloak||quiver||scabbard||braid))continue;
 const held=drawn||bow,anchorNode=drawn?head.map.get('hand_'+swordLead):held?anchor:scabbard?hipAnchor:chestAnchor,w=held?hw:scabbard?pw:cw,oldOrigin=held?old[9]:scabbard?old[0]:old[2],v=read(p.position).slice(),n=read(p.normal).slice();let ind=read(p.indices).slice();
 if(braid){const joints=read(p.joints),weights=read(p.weights),keep=i=>{let sum=0;for(let k=0;k<4;k++)if(joints[i*4+k]===2)sum+=weights[i*4+k];return sum>.99;};const selected=[];for(let k=0;k<ind.length;k+=3)if(keep(ind[k])&&keep(ind[k+1])&&keep(ind[k+2]))selected.push(ind[k],ind[k+1],ind[k+2]);if(!selected.length)continue;ind=new Uint32Array(selected);}
for(let k=0;k<v.length;k+=3){let vv=Array.from(v.slice(k,k+3)),nn=Array.from(n.slice(k,k+3));if(drawn){vv[0]*=-1;nn[0]*=-1;if(p===swordPart&&vv[2]<0)vv[2]-=hiltTravel;}const d=sub(vv,oldOrigin);let local,norm;if(bow){local=bowSocketPoint(vv,bowGeometry,bowHand);norm=sub(bowSocketPoint(add(bowGeometry.grip,nn),bowGeometry,bowHand),bowHand.grip);}else if(drawn){local=swordSocketPoint(vv,swordGeometry,swordHand);norm=sub(swordSocketPoint(add(swordGeometry.primary,nn),swordGeometry,swordHand),swordHand.grip);}else{let offset=design&&quiver?[0,0,0]:[0,0,-.075];if(scabbard)offset=design?[0,0,0]:[-.035,0,0];if(braid){const desiredTop=rig.tw[rig.tn.get('Head')].p[1]-.035;offset=[.01,desiredTop-(cw.p[1]+1.58038-old[2][1]),mix(.025,.085,clamp((1.58038-vv[1])/.40,0,1))];}if(custom&&cloak)offset=[0,.025,-.095];local=rot(inv(w.q),add(d,offset));norm=rot(inv(w.q),nn);}v.set(local,k);n.set(norm,k);}if(drawn)for(let i=0;i<ind.length;i+=3){const t=ind[i+1];ind[i+1]=ind[i+2];ind[i+2]=t;}
  const mesh=new B.Mesh('Livia-'+(braid?'braid':p.group)+'-'+p.mode,scene),vd=new B.VertexData();vd.positions=v;vd.normals=n;vd.uvs=read(p.uv);vd.indices=ind;vd.applyToMesh(mesh);mesh.parent=anchorNode;mesh.isPickable=false;const m=data.materials[p.material];if(!mats.has(p.material)){const mat=new B.StandardMaterial('V15-accessory-'+m.name,scene);mat.diffuseTexture=new B.Texture(nativeSharedAsset('./native-assets/'+m.texture,import.meta.url).href,scene);ownNativeMaterial(root,scene,mat,mat.diffuseTexture);mat.backFaceCulling=false;mat.specularColor=new B.Color3(.12,.12,.12);mats.set(p.material,mat);}mesh.material=mats.get(p.material);if(p===stringPart){
   const top=bowSocketPoint(bowGeometry.top,bowGeometry,bowHand),bottom=bowSocketPoint(bowGeometry.bottom,bowGeometry,bowHand),middle=bowSocketPoint(bowGeometry.midpoint,bowGeometry,bowHand),path=[top,middle,bottom].map(v=>new B.Vector3(...v));
   const tube=B.MeshBuilder.CreateTube('Livia-bow-string',{path,radius:bowGeometry.radius,tessellation:6,updatable:true},scene);tube.parent=anchorNode;tube.material=mesh.material;tube.isPickable=false;mesh.dispose(false,false);
   let previous=middle;meshes.push({mesh:tube,bow:true,sourceMaterial:m.name,updateString(nock){const next=nock||middle;if(Math.hypot(...sub(next,previous))<1e-6)return;path[1].set(...next);B.MeshBuilder.CreateTube('Livia-bow-string',{path,radius:bowGeometry.radius,tessellation:6,instance:tube});previous=[...next];}});
 }else meshes.push({mesh,drawn,bow,cloak,sheathed,braid,quiver,scabbard,sourceMaterial:m.name});}
 const makeSocket=(label,parent,p)=>{const n=new B.TransformNode(label,scene);n.parent=parent;n.position.set(...p);return n;};
 const mainNode=head.map.get('hand_'+swordLead),offNode=head.map.get('hand_'+(swordLead==='r'?'l':'r'));
 const bowGrip=makeSocket('bow-grip',anchor,bowHand.grip);
 const restOffset=scale(bowHand.up,bowGeometry.radius*2.6);
 meshes.contact={bowGrip,bowPinch:makeSocket('bow-draw-right-pinch',head.map.get('hand_r'),handBindFrame(rig.tn,rig.tw,'r').pinch),bowRest:makeSocket('bow-arrow-rest',anchor,add(bowHand.grip,restOffset)),bowString:makeSocket('bow-rest-nock',anchor,bowSocketPoint(bowGeometry.midpoint,bowGeometry,bowHand)),hiltPrimary:makeSocket('hilt-primary',mainNode,swordSocketPoint(swordGeometry.primary,swordGeometry,swordHand)),hiltSecondary:makeSocket('hilt-secondary',mainNode,swordSocketPoint(swordGeometry.secondary,swordGeometry,swordHand)),palmPrimary:makeSocket('palm-primary',mainNode,swordHand.grip),palmSecondary:makeSocket('palm-secondary',offNode,support.grip)};
 return meshes;}
// V18: Fit existing licensed meshes to the design. Never regenerate the body or motion.
// Clothing and cape fitting values are appearance parameters, not gameplay values.
// V19: explicit sRGB base-color targets from the supplied Livia design. Use
// normalized source luminance for detail, not source hue or brightness as target.
const DESIGN_RGB=Object.freeze({hair:[89, 54, 38],leather:[52, 38, 32],graphite:[84, 74, 74],ivory:[231, 211, 190],navy:[51, 58, 78]});
function tonalRange(data){const hist=new Uint32Array(256);let count=0;for(let i=0;i<data.length;i+=4){if(data[i+3]<128)continue;hist[Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])]++;count++;}function at(f){let n=0;for(let i=0;i<256;i++){n+=hist[i];if(n>=count*f)return i;}return 255;}return [at(.1),at(.9)];}
function calibratedPixel(r,g,b,kind,range){const l=.2126*r+.7152*g+.0722*b,target=DESIGN_RGB[kind],t=clamp((l-range[0])/Math.max(1,range[1]-range[0]),0,1),gain=.62+.76*t;const color=target.map(v=>clamp(v*(kind==='ivory'?(.84+.25*t):gain)));if(kind==='leather'){const metal=smooth(100,153,l)*(1-smooth(13,42,Math.max(r,g,b)-Math.min(r,g,b)));return color.map((v,k)=>mix(v,[l*.94,l*.91,l*.84][k],metal*.9));}return color;}

function designPixel(r,g,b,kind,x,y){
 const l=.2126*r+.7152*g+.0722*b;
 if(kind==='eye'||kind==='skin')return recolorPixel(r,g,b,kind,x,y);
 if(kind==='hair'){const a=.28+.72*Math.sqrt(l/255);return [145*a,91*a,55*a];}
 const s=clamp(l/170,0,1.5),metal=smooth(100,153,l)*(1-smooth(13,42,Math.max(r,g,b)-Math.min(r,g,b)));
 if(kind==='ivory'){
  const a=.43+.57*Math.pow(s,.52);return [238*a,228*a,211*a];
 }
 if(kind==='graphite'){
  const a=.30+1.06*Math.sqrt(s);return [65*a,60*a,59*a];
 }
 const a=.32+1.05*Math.sqrt(s),leather=[98*a,67*a,47*a];
 const steel=[l*.94,l*.91,l*.84];
 return leather.map((c,i)=>mix(c,steel[i],metal*.92));
}
function verticesOf(B,m){const p=m.getVerticesData(B.VertexBuffer.PositionKind),idx=m.getIndices();if(!p?.length||!idx?.length)throw Error('缺少網格頂點／索引 '+m.name);return {p:Float32Array.from(p),idx:Uint32Array.from(idx)};}
function partMeshes(set,g,part){return set.r.meshes.filter(m=>m.getTotalVertices?.()>0&&meshPart(m,g)===part);}
function setGeometry(B,m,p,idx,updateNormals=false){
 if(!p.every(Number.isFinite)||!idx.length||idx.some(i=>i>=p.length/3))throw Error('網格不合法 '+m.name);
 const oldNormals=updateNormals?m.getVerticesData(B.VertexBuffer.NormalKind):null;
 m.makeGeometryUnique?.();m.setVerticesData(B.VertexBuffer.PositionKind,p,false);m.setIndices(idx,null,false);
 if(updateNormals){const n=new Float32Array(p.length);B.VertexData.ComputeNormals(p,idx,n);if(oldNormals){let d=0;for(let i=0;i<n.length;i++)d+=n[i]*oldNormals[i];if(d<0)for(let i=0;i<n.length;i++)n[i]*=-1;}m.setVerticesData(B.VertexBuffer.NormalKind,n,false);}
 m.refreshBoundingInfo?.();
}
// Intersect the actual source triangles with a waist plane. New seam vertices
// interpolate the source UVs, normals and normalized skin influences; no new
// garment surface is invented. The two existing garments overlap at the waist.
function trimAtWaist(B,m,y,above){
 const {p,idx}=verticesOf(B,m),vc=p.length/3,kinds=m.getVerticesDataKinds(),attrs=new Map();
 for(const kind of kinds){const a=m.getVerticesData(kind);if(!a)continue;const size=a.length/vc;if(!Number.isInteger(size)||size<1||size>4)throw Error('裁剪屬性格式不符 '+kind);attrs.set(kind,{size,values:Array.from(a)});}
 const posKind=B.VertexBuffer.PositionKind,ik=B.VertexBuffer.MatricesIndicesKind,wk=B.VertexBuffer.MatricesWeightsKind,ik2=B.VertexBuffer.MatricesIndicesExtraKind,wk2=B.VertexBuffer.MatricesWeightsExtraKind;
 if(!attrs.has(posKind)||!attrs.has(ik)||!attrs.has(wk))throw Error('服裝沒有可裁剪的蒙皮 '+m.name);
 const skinPairs=[[ik,wk],...(attrs.has(ik2)&&attrs.has(wk2)?[[ik2,wk2]]:[])],skinKinds=new Set(skinPairs.flat());
 const kept=[],edgeMap=new Map(),inside=i=>above?p[i*3+1]>=y:p[i*3+1]<=y;
 function intersection(a,b){const key=a<b?a+':'+b:b+':'+a;if(edgeMap.has(key))return edgeMap.get(key);const t=clamp((y-p[a*3+1])/(p[b*3+1]-p[a*3+1]),0,1);if(t<1e-7)return a;if(t>1-1e-7)return b;
  const i=attrs.get(posKind).values.length/3;
  for(const [kind,attr] of attrs){if(skinKinds.has(kind))continue;const q=Array.from({length:attr.size},(_,k)=>mix(attr.values[a*attr.size+k],attr.values[b*attr.size+k],t));if(kind===posKind)q[1]=y;
   if(kind===B.VertexBuffer.NormalKind||kind===B.VertexBuffer.TangentKind){const n=unit(q.slice(0,3));q.splice(0,3,...n);if(q.length===4)q[3]=q[3]<0?-1:1;}attr.values.push(...q);}
  const joints=new Map();for(const [vertex,factor] of [[a,1-t],[b,t]])for(const [ji,wi] of skinPairs){const j=attrs.get(ji),w=attrs.get(wi);for(let k=0;k<w.size;k++){const id=j.values[vertex*j.size+k],weight=w.values[vertex*w.size+k]*factor;if(weight>0)joints.set(id,(joints.get(id)||0)+weight);}}
  const cap=skinPairs.reduce((n,[ji])=>n+attrs.get(ji).size,0),sorted=[...joints].sort((a,b)=>b[1]-a[1]).slice(0,cap),total=sorted.reduce((n,x)=>n+x[1],0);if(total<1e-8)throw Error('服裝接縫蒙皮權重為零');while(sorted.length<cap)sorted.push([0,0]);let cursor=0;for(const [ji,wi] of skinPairs){const j=attrs.get(ji),w=attrs.get(wi);for(let k=0;k<j.size;k++){const x=sorted[cursor++];j.values.push(x[0]);w.values.push(x[1]/total);}}
  edgeMap.set(key,i);return i;
 }
 for(let k=0;k<idx.length;k+=3){const tri=[idx[k],idx[k+1],idx[k+2]],poly=[];for(let z=0;z<3;z++){const a=tri[z],b=tri[(z+1)%3],ia=inside(a),ib=inside(b);if(ia)poly.push(a);if(ia!==ib)poly.push(intersection(a,b));}const q=poly.filter((v,i)=>i===0||v!==poly[i-1]);if(q.length>1&&q[0]===q.at(-1))q.pop();for(let i=1;i+1<q.length;i++){const t=[q[0],q[i],q[i+1]];if(new Set(t).size===3)kept.push(...t);}}
 if(!kept.length||!edgeMap.size)throw Error('腰部裁剪未產生預期接縫 '+m.name);
 const count=attrs.get(posKind).values.length/3;if(kept.some(i=>i>=count))throw Error('腰部裁剪索引錯誤');
 m.makeGeometryUnique?.();for(const [kind,a] of attrs){if(a.values.length!==count*a.size||!a.values.every(Number.isFinite))throw Error('腰部接縫屬性長度錯誤 '+kind);m.setVerticesData(kind,Float32Array.from(a.values),false,a.size);}m.setIndices(count<65536?Uint16Array.from(kept):Uint32Array.from(kept),null,false);m.refreshBoundingInfo?.();return {triangles:kept.length/3,seamVertices:edgeMap.size};
}
const worldJoint=(rig,name)=>{const i=rig.tn.get(name),w=rig.tw[i];if(!w)throw Error('缺少目標關節 '+name);return w;};
function puffSleeves(B,m,rig){const {p,idx}=verticesOf(B,m);const axes={l:[worldJoint(rig,'upperarm_l').p,worldJoint(rig,'lowerarm_l').p,worldJoint(rig,'hand_l').p],r:[worldJoint(rig,'upperarm_r').p,worldJoint(rig,'lowerarm_r').p,worldJoint(rig,'hand_r').p]};let count=0;
 for(let i=0;i<p.length;i+=3){const v=Array.from(p.slice(i,i+3)),[shoulder,elbow,wrist]=axes[v[0]>=0?'l':'r'];const a=sub(elbow,shoulder),b=sub(wrist,elbow),u=dot(sub(v,shoulder),a)/dot(a,a);let center,bulge;
  if(u>=0&&u<=1){center=add(shoulder,scale(a,u));bulge=.50*Math.pow(Math.sin(Math.PI*u),.65)+.18*smooth(.35,.85,u);}
  else if(u>1){const t=dot(sub(v,elbow),b)/dot(b,b);if(t<0||t>.48)continue;center=add(elbow,scale(b,t));bulge=.18*(1-smooth(.12,.48,t));}else continue;
  const q=add(center,scale(sub(v,center),1+bulge));p.set(q,i);if(bulge>0)count++;
 }
 if(count<10)throw Error('未定位到襯衣袖子 '+m.name);setGeometry(B,m,p,idx,true);return count;
}
function slantBelt(B,m,rig){const {p,idx}=verticesOf(B,m);const width=Math.max(...Array.from({length:p.length/3},(_,i)=>Math.abs(p[i*3])));if(width<.01)return;for(let i=0;i<p.length;i+=3)p[i+1]+=.033*(p[i]/width);setGeometry(B,m,p,idx,true);}
async function recolorPart(B,scene,g,m,kind,cache){const old=m.material;if(!old?.albedoTexture)throw Error('缺少材質 '+m.name);const source=g.j.materials.find(x=>old.name===x.name||old.name.startsWith(x.name+'_'))?.name;if(!source)throw Error('未識別來源材質 '+m.name+' / '+old.name);const key=g.j.asset.generator+'|'+source+'|'+old.uniqueId+'|'+kind;
 if(!cache.has(key)){const mat=old.clone('Livia-V20-'+source+'-'+kind);const release=nativePaletteEdit(old,mat,m);try{mat.albedoTexture=await paletteTexture(B,scene,g,source,kind,old.albedoTexture,designPixel);mat.albedoColor=new B.Color3(1,1,1);if(kind==='hair'||kind==='graphite'||kind==='ivory'){mat.metallic=0;mat.roughness=.8;mat.metallicTexture=null;}if(kind==='ivory'){mat.ambientTexture=null;mat.ambientTextureStrength=0;mat.reflectivityTexture=null;mat.useAmbientOcclusionFromMetallicTextureRed=false;}release();cache.set(key,mat);}catch(e){release(true);mat.dispose(false,false);throw e;}}
 m.material=cache.get(key);if(kind==='ivory')m.useVertexColors=false;return source;
}
function rigidSourceMesh(B,scene,name,positions,indices,uv,anchor,w,material){const p=new Float32Array(positions.length);for(let k=0;k<positions.length;k+=3)p.set(rot(inv(w.q),sub(Array.from(positions.slice(k,k+3)),w.p)),k);const norm=new Float32Array(p.length);B.VertexData.ComputeNormals(p,indices,norm);const mesh=new B.Mesh(name,scene),vd=new B.VertexData();vd.positions=p;vd.normals=norm;vd.indices=indices;vd.uvs=uv;vd.applyToMesh(mesh);mesh.parent=anchor;mesh.material=material;mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;return mesh;}
function kneeGuards(B,scene,head,rig,source){const {p,idx}=verticesOf(B,source),uv=source.getVerticesData(B.VertexBuffer.UVKind);if(!uv)throw Error('護甲 UV 缺失');const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let k=0;k<p.length;k+=3)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p[k+a]);hi[a]=Math.max(hi[a],p[k+a]);}const c=lo.map((x,i)=>(x+hi[i])/2),span=hi.map((x,i)=>x-lo[i]);const out=[];
 for(const side of ['l','r']){const w=worldJoint(rig,'calf_'+side),a=head.map.get('calf_'+side);if(!a)throw Error('護膝骨架掛點缺失');const pos=new Float32Array(p.length);for(let k=0;k<p.length;k+=3){const x=(p[k]-c[0])/span[0],y=(p[k+1]-c[1])/span[1],z=(p[k+2]-c[2])/span[2];pos.set([w.p[0]+x*.135,w.p[1]+.01-z*.145,w.p[2]+.085+y*.085],k);}
  const mesh=rigidSourceMesh(B,scene,'Livia-V18-Knee-'+side,pos,idx,uv,a,w,source.material);out.push({mesh});}
 return out;}
// Actual 84-triangle KayKit cape, subdivided by splitting its existing faces.
// Source geometry/UVs are kept in a local JSON; no primitive cloak generator.
function subdivideCape(data,passes=2){let p=data.positions.slice(),uv=data.uv.slice(),idx=data.indices.slice();for(let pass=0;pass<passes;pass++){const edges=new Map(),next=[];function mid(a,b){const k=a<b?a+':'+b:b+':'+a;if(edges.has(k))return edges.get(k);const i=p.length/3;for(let j=0;j<3;j++)p.push((p[a*3+j]+p[b*3+j])/2);for(let j=0;j<2;j++)uv.push((uv[a*2+j]+uv[b*2+j])/2);edges.set(k,i);return i;}for(let k=0;k<idx.length;k+=3){const a=idx[k],b=idx[k+1],c=idx[k+2],ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);}idx=next;}return {p,uv,idx};}
async function loadLocal(B,scene,file){const url=nativeSharedAsset('./reference-assets/'+file+'?v=20261204-v20',import.meta.url).href;return await new Promise((resolve,reject)=>{let texture;texture=new B.Texture(url,scene,false,false,B.Texture.TRILINEAR_SAMPLINGMODE,()=>resolve(texture),m=>reject(Error('材質載入失敗 '+file+' '+m)));});}
// V19 screenshots show the rear lining instead of the exterior. Rear layers
// have the opposite facing from the front hip panel in the imported handedness.
// The opaque two-sided navy outer sheet also occludes lining from its outside.
function capeFaceIndices(idx,hip){const a=Uint32Array.from(idx),b=a.slice();for(let i=0;i<b.length;i+=3)[b[i+1],b[i+2]]=[b[i+2],b[i+1]];return hip?[a,b]:[b,a];}
async function sourceCapes(B,scene,head,rig,slimShoulder=false){const r=await fetch(nativeSharedAsset('./reference-assets/cape-source.json?v=20261204-v20',import.meta.url));if(!r.ok)throw Error('披風來源網格缺失 HTTP '+r.status);const data=await r.json();if(data.positions.length!==56*3||data.indices.length!==84*3||data.uv.length!==56*2)throw Error('披風來源網格版本錯誤');const {p,uv,idx}=subdivideCape(data,2),neck=worldJoint(rig,'neck_01').p,hips=worldJoint(rig,'pelvis').p,knee=worldJoint(rig,'calf_l').p,shoulder=worldJoint(rig,'upperarm_l').p;
 const outer=new B.PBRMaterial('Livia-V19-Navy-cloth',scene),inner=new B.PBRMaterial('Livia-V19-Cream-lining',scene);outer.albedoTexture=await loadLocal(B,scene,'cape-navy.png');inner.albedoTexture=await loadLocal(B,scene,'cape-lining.png');for(const m of [outer,inner]){m.albedoTexture.gammaSpace=true;m.backFaceCulling=true;m.metallic=0;m.roughness=.87;m.albedoColor=new B.Color3(1,1,1);}
 outer.backFaceCulling=false;outer.twoSidedLighting=true;
 const out=[];for(const layer of ['long','shoulder','hip']){const isHip=layer==='hip',joint=isHip?'pelvis':'spine_03',w=worldJoint(rig,joint),anchor=head.map.get(joint);if(!anchor)throw Error('披風掛點缺失 '+joint);const pos=new Float32Array(p.length),lining=new Float32Array(p.length);const length=layer==='long'?neck[1]-knee[1]+.13:isHip?(hips[1]-knee[1])*.96:(neck[1]-hips[1])*.58;for(let i=0;i<p.length;i+=3){const x=p[i],y=p[i+1],z=p[i+2],t=clamp((.0201-y)/1.141945,0,1),fr=Math.pow(t,1.5),edge=Math.abs(x)/.485389;const asym=layer==='long'?fr*(.09*x/.485):fr*.024*x/.485;const fold=.021*Math.sin(4*Math.PI*x/.97+1.5*t)*smooth(.12,.7,t);let q;if(isHip){q=[shoulder[0]+x*.25+.04*fr,hips[1]+.055-t*length+.06*x,.13+z*.12-.07*t+.025*edge];}else{const width=layer==='long'?.56:slimShoulder?.50:.67,back=layer==='long'?.055:slimShoulder?.042:.027,wrap=layer==='shoulder'?(slimShoulder?.067:.16)*Math.pow(edge,2.2)*(1-.3*t):.045*Math.pow(edge,2)*(1-t);q=[x*width+fr*.025,neck[1]+.02-t*length+asym,z*.64-back+fold+wrap];}pos.set(q,i);lining.set([q[0],q[1],q[2]+(isHip?-.002:.002)],i);}
 const [outsideIndices,insideIndices]=capeFaceIndices(idx,isHip);const a=rigidSourceMesh(B,scene,'Livia-V18-Cape-'+layer,pos,outsideIndices,uv,anchor,w,outer),b=rigidSourceMesh(B,scene,'Livia-V18-Lining-'+layer,lining,insideIndices,uv,anchor,w,inner);out.push({mesh:a,cloak:!isHip},{mesh:b,cloak:!isHip});}
 return out;}
function rawArray(g,i){const a=g.j.accessors[i],view=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],size={5126:4,5123:2,5125:4,5121:1}[a.componentType],method={5126:'getFloat32',5123:'getUint16',5125:'getUint32',5121:'getUint8'}[a.componentType];if(!n||!size||a.sparse||view.extensions?.EXT_meshopt_compression)throw Error('不支援的來源網格 accessor');const d=new DataView(g.buf),off=g.bin+(view.byteOffset||0)+(a.byteOffset||0),stride=view.byteStride||n*size;return Array.from({length:a.count*n},(_,k)=>d[method](off+Math.floor(k/n)*stride+(k%n)*size,true));}
// Fit the true MakeHuman braid tail to the existing V15 Hair_Long scalp.
// The scalp of the new source belongs to a different head shape and is intentionally not used.
// The observed source strand spans y=1.069..1.47; its cross-section is retained.
function fitBraid(source,rig){const p=source.p,uv=source.uv,idx=source.idx,cut=1.467,bottom=1.0686621666;const kept=[],map=new Map(),positions=[],tex=[],weights=[];const head=worldJoint(rig,'Head').p,neck=worldJoint(rig,'neck_01').p,shoulder=worldJoint(rig,'upperarm_l').p,chest=worldJoint(rig,'spine_03').p,waist=worldJoint(rig,'spine_02').p;
 // Anchor curve is fit to the target's real anatomical locations and the design's front-side braid.
 const curve=[[0,[head[0]+.042,head[1]+.055,head[2]-.100]],[.20,[shoulder[0]-.014,neck[1]+.085,neck[2]-.075]],[.43,[shoulder[0]+.012,shoulder[1]+.035,.040]],[.62,[shoulder[0]-.025,chest[1]+.090,.146]],[.84,[shoulder[0]-.038,waist[1]+.080,.163]],[1,[shoulder[0]-.058,waist[1]-.070,.145]]];
 const src=[[1.069,.003,-.067],[1.125,.002,-.076],[1.178,.005,-.082],[1.226,.007,-.087],[1.274,.007,-.088],[1.325,.003,-.082],[1.374,.003,-.076],[1.427,.009,-.058],[1.467,.004,-.036]];
 function lerpCurve(t){let i=0;while(i<curve.length-2&&curve[i+1][0]<t)i++;const a=curve[i],b=curve[i+1],f=clamp((t-a[0])/(b[0]-a[0]),0,1);return a[1].map((x,k)=>mix(x,b[1][k],f));}
 function center(y){let i=0;while(i<src.length-2&&src[i+1][0]<y)i++;const a=src[i],b=src[i+1],f=clamp((y-a[0])/(b[0]-a[0]),0,1);return [mix(a[1],b[1],f),mix(a[2],b[2],f)];}
 function get(i){if(map.has(i))return map.get(i);const k=positions.length/3,y=p[i*3+1],t=clamp((cut-y)/(cut-bottom),0,1),c=lerpCurve(t),before=lerpCurve(Math.max(0,t-.005)),after=lerpCurve(Math.min(1,t+.005)),tangent=unit(sub(after,before)),rotation=align([0,-1,0],tangent),s=center(y),radius=mix(.98,1.12,smooth(0,.55,t));const offset=rot(rotation,[(p[i*3]-s[0])*radius,0,(p[i*3+2]-s[1])*radius]);positions.push(...add(c,offset));tex.push(uv[i*2],uv[i*2+1]);const h=1-smooth(.10,.50,t);weights.push(h,1-h,0,0);map.set(i,k);return k;}
 for(let k=0;k<idx.length;k+=3){const a=idx[k],b=idx[k+1],c=idx[k+2];if(Math.max(p[a*3+1],p[b*3+1],p[c*3+1])<=cut)kept.push(get(a),get(b),get(c));}
 if(positions.length/3<1000||kept.length<3000||!positions.every(Number.isFinite)||kept.some(i=>i>=positions.length/3))throw Error('長辮來源拓樸不符');return {positions,uv:tex,indices:kept,weights};
}
// V19: Model-space attachment constraints. These are presentation-only. Fit from
// loaded, indexed, skinned source meshes, not from gameplay coordinates or offsets.
const SOCKET_CFG=Object.freeze({segments:4, clearanceFraction:.012, directionSteps:12});
const len=a=>Math.hypot(...a), lerp3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
function boundsOf(points){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const p of points)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}if(!lo.every(Number.isFinite))throw Error('空網格邊界');return {lo,hi};}
const centerOf=b=>lerp3(b.lo,b.hi,.5);
const toWorld=(w,p)=>add(w.p,rot(w.q,p)),toLocal=(w,p)=>rot(inv(w.q),sub(p,w.p));
const boxAt=(box,world)=>({...box,w:world[box.joint]});
function boxDistance(box,p){const q=toLocal(box.w,p),near=q.map((x,k)=>clamp(x,box.lo[k],box.hi[k])),d=sub(q,near);if(len(d)>1e-9)return len(d);return -Math.min(...q.flatMap((x,k)=>[x-box.lo[k],box.hi[k]-x]));}
// Exact segment vs expanded oriented box (slab test). Expansion is conservative
// at box corners; false positives prefer a little separation over visible overlap.
function segmentHitsBox(a,b,box,r=0){const p=toLocal(box.w,a),q=toLocal(box.w,b),d=sub(q,p);let lo=0,hi=1;for(let k=0;k<3;k++){const mn=box.lo[k]-r,mx=box.hi[k]+r;if(Math.abs(d[k])<1e-10){if(p[k]<mn||p[k]>mx)return false;continue;}let x=(mn-p[k])/d[k],y=(mx-p[k])/d[k];if(x>y)[x,y]=[y,x];lo=Math.max(lo,x);hi=Math.min(hi,y);if(lo>hi)return false;}return true;}
function segmentScore(a,b,r,boxes){let hits=0,depth=0;for(const box of boxes)if(segmentHitsBox(a,b,box,r)){hits++;for(let k=0;k<=6;k++)depth+=Math.max(0,r-boxDistance(box,lerp3(a,b,k/6)));}return hits*(1+r)+depth;}
function pushOutside(p,box,dir,margin){const q=toLocal(box.w,p),v=rot(inv(box.w.q),dir);if(q.some((x,k)=>x<=box.lo[k]-margin||x>=box.hi[k]+margin))return p;let exit=Infinity;for(let k=0;k<3;k++)if(Math.abs(v[k])>1e-8){const t=((v[k]>0?box.hi[k]+margin:box.lo[k]-margin)-q[k])/v[k];if(t>=0)exit=Math.min(exit,t);}return Number.isFinite(exit)?add(p,scale(dir,exit+1e-6)):p;}
const COLLISION_JOINTS=['Head','neck_01','spine_03','spine_02','spine_01','pelvis','upperarm_l','lowerarm_l','hand_l','upperarm_r','lowerarm_r','hand_r','thigh_l','calf_l','foot_l','thigh_r','calf_r','foot_r'];
function bodyJoint(n){if(COLLISION_JOINTS.includes(n))return n;if(/^clavicle_/.test(n))return 'spine_03';if(/^(index|middle|pinky|ring|thumb)_/.test(n))return 'hand_'+n.at(-1);if(/^ball_/.test(n))return 'foot_'+(n.includes('_l')?'l':'r');return null;}
function fitBody(B,loaded,rig){const groups=new Map(),scalp=[];for(const set of loaded)for(const m of set.r.meshes){if(!actorPartEnabled(m)||!m.skeleton||!m.getTotalVertices?.())continue;const p=m.getVerticesData(B.VertexBuffer.PositionKind),idx=m.getIndices(),j=m.getVerticesData(B.VertexBuffer.MatricesIndicesKind),w=m.getVerticesData(B.VertexBuffer.MatricesWeightsKind),je=m.getVerticesData(B.VertexBuffer.MatricesIndicesExtraKind),we=m.getVerticesData(B.VertexBuffer.MatricesWeightsExtraKind);if(!p||!idx||!j||!w)continue;const names=new Map(m.skeleton.bones.map((b,i)=>[b.getIndex?.()??i,b.name]));const used=new Set(idx);for(const i of used){const pt=Array.from(p.slice(i*3,i*3+3));if(/^Hair_(Long|SimpleParted)/.test(m.name))scalp.push(pt);const weights=new Map();for(const [ji,wi] of [[j,w],[je,we]])if(ji&&wi)for(let k=0;k<4;k++){const name=bodyJoint(names.get(ji[i*4+k])||'');if(name)weights.set(name,(weights.get(name)||0)+wi[i*4+k]);}const sorted=[...weights].sort((a,b)=>b[1]-a[1]);if(!sorted.length)continue;for(const [name,weight] of sorted){if(weight<=0||weight<sorted[0][1]*.5)continue;const id=rig.tn.get(name);if(id==null)continue;if(!groups.has(name))groups.set(name,[]);groups.get(name).push(toLocal(rig.tw[id],pt));}}}
 const boxes=[...groups].filter(([,p])=>p.length>=3).map(([name,p])=>({name,joint:rig.tn.get(name),...boundsOf(p)}));for(const name of ['Head','pelvis','spine_03','thigh_l','thigh_r','calf_l','calf_r'])if(!boxes.some(b=>b.name===name))throw Error('無法從蒙皮網格建立避碰體 '+name);if(!scalp.length)throw Error('無法定位原始頭髮表面');const headBox=boundsOf(scalp),span=headBox.hi.map((v,k)=>v-headBox.lo[k]);const preferred=[centerOf(headBox)[0],headBox.lo[1]+span[1]*.45,headBox.lo[2]];const rear=scalp.filter(p=>p[2]<headBox.lo[2]+span[2]*.35);const root=rear.reduce((best,p)=>len(sub(p,preferred))<len(sub(best,preferred))?p:best,rear[0]||scalp[0]);const margin=span[0]*SOCKET_CFG.clearanceFraction;return {boxes,root:toLocal(rig.tw[rig.tn.get('Head')],root),rear,headBox,margin,headWidth:span[0]};}
// Preserve source UV/triangles and measured cross sections; parameterize into four
// length-constrained segments by actual slice centroids. No new hair shape is invented.
function braidProfile(source){const {p,uv,idx,n}=source,cut=1.467,used=new Map(),positions=[],tex=[],norm=[],indices=[];function get(i){if(used.has(i))return used.get(i);const k=positions.length/3;used.set(i,k);positions.push(...p.slice(i*3,i*3+3));tex.push(...uv.slice(i*2,i*2+2));norm.push(...n.slice(i*3,i*3+3));return k;}
 for(let k=0;k<idx.length;k+=3){const tri=idx.slice(k,k+3);if(tri.every(i=>p[i*3+1]<=cut))indices.push(...tri.map(get));}if(!indices.length)throw Error('長辮來源裁切無資料');const pts=Array.from({length:positions.length/3},(_,i)=>positions.slice(i*3,i*3+3)),b=boundsOf(pts),length=b.hi[1]-b.lo[1],count=SOCKET_CFG.segments;const centers=Array.from({length:count+1},(_,i)=>{const y=b.hi[1]-length*i/count;let slice=pts.filter(p=>Math.abs(p[1]-y)<=length/count/2);if(!slice.length)slice=pts.slice().sort((a,b)=>Math.abs(a[1]-y)-Math.abs(b[1]-y)).slice(0,3);return [slice.reduce((s,p)=>s+p[0],0)/slice.length,y,slice.reduce((s,p)=>s+p[2],0)/slice.length];});const radii=Array(count).fill(0),offsets=[],params=[];for(const pt of pts){const t=clamp((b.hi[1]-pt[1])/length,0,1)*count,k=Math.min(count-1,Math.floor(t)),f=t-k,off=sub(pt,lerp3(centers[k],centers[k+1],f));radii[k]=Math.max(radii[k],len(off));offsets.push(...off);params.push(t);}return {positions,uv:tex,norm,indices,centers,radii,offsets,params,lengths:centers.slice(1).map((p,i)=>len(sub(p,centers[i])))};}
function chooseSegment(start,length,radius,boxes,preferred,back,side,last,down,minDown){const cand=[preferred,last,down].filter(Boolean);for(let i=0;i<SOCKET_CFG.directionSteps;i++){const a=i*Math.PI*2/SOCKET_CFG.directionSteps;for(const angle of [15,30,45]){const r=angle*Math.PI/180;cand.push(add(scale(down,Math.cos(r)),scale(add(scale(back,Math.cos(a)),scale(side,Math.sin(a))),Math.sin(r))));}}let best=null;for(const v of cand){if(len(v)<1e-8)continue;const d=unit(v);if(dot(d,down)<minDown-1e-9)continue;const end=add(start,scale(d,length)),collision=segmentScore(start,end,radius,boxes),cost=collision*1000+(1-dot(d,preferred))+(last?.12*(1-dot(d,unit(last))):0);if(!best||cost<best.cost)best={end,d,collision,cost};if(collision===0&&v===preferred)return best;}return best;}
function rearRayExit(p,dir,box,r=0){const o=toLocal(box.w,p),v=rot(inv(box.w.q),dir);let lo=0,hi=Infinity;for(let k=0;k<3;k++){const mn=box.lo[k]-r,mx=box.hi[k]+r;if(Math.abs(v[k])<1e-9){if(o[k]<mn||o[k]>mx)return 0;continue;}let a=(mn-o[k])/v[k],b=(mx-o[k])/v[k];if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi)return 0;}return Number.isFinite(hi)&&hi>0?hi:0;}
function solveBraid(profile,start,_down,back,_side,boxes,margin,previous=[]){
 const down=[0,-1,0];back=unit([back[0],0,back[2]]);if(len(back)<1e-8)back=[0,0,-1];const side=unit(cross(down,back));
 const reach=profile.lengths.reduce((a,b)=>a+b,0)+Math.max(...profile.radii)+margin;boxes=boxes.filter(b=>boxDistance(b,start)<=reach||rearRayExit(start,back,b,reach)>0);
 const occluders=boxes.filter(b=>b.name.startsWith('cape:')||b.name.startsWith('quiver:')||['Head','neck_01','spine_03','spine_02'].includes(b.name));
 // Beam search avoids the V20 greedy solution that selected a downward path UNDER the cape.
 // First link may leave the hair root through the scalp, subsequent links must remain visible from rear.
 let beam=[{nodes:[start],dirs:[],collisions:[],occluded:[],cost:0}];
 for(let k=0;k<profile.lengths.length;k++){
  const r=profile.radii[k]+margin,preferred=unit(add(down,scale(back,k===0?.8:.28))),obstacles=k===0?boxes.filter(b=>b.name!=='Head'):boxes;
  const candidates=[preferred,down,...(previous[k]?[previous[k]]:[])];
  for(const a of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI])for(const pitch of [Math.PI/6,Math.PI/3])candidates.push(add(scale(down,Math.cos(pitch)),scale(add(scale(back,Math.cos(a)),scale(side,Math.sin(a))),Math.sin(pitch))));
  const next=[];for(const state of beam){const a=state.nodes.at(-1);for(const v of candidates){const d=unit(v);if(dot(d,down)<.5-1e-8)continue;const b=add(a,scale(d,profile.lengths[k]));
   const collision=obstacles.reduce((n,o)=>n+(segmentHitsBox(a,b,o,r)?1:0),0);let hidden=0;for(const f of k===0?[1]:[.5,1]){const p=lerp3(a,b,f);hidden+=Math.max(0,...occluders.filter(o=>k!==0||o.name!=='Head').map(o=>rearRayExit(p,back,o,r)));}
   const bend=state.dirs.length?1-dot(d,state.dirs.at(-1)):0,cost=state.cost+hidden*180+collision*6+(1-dot(d,preferred))+.4*bend+(previous[k]?.08*(1-dot(d,previous[k])):0);
   next.push({nodes:[...state.nodes,b],dirs:[...state.dirs,d],collisions:collision>0?[...state.collisions,k]:state.collisions,occluded:hidden>margin?[...state.occluded,k]:state.occluded,cost});
  }}next.sort((a,b)=>a.cost-b.cost);beam=next.slice(0,2);
 }if(!beam.length)throw Error('髮辮沒有合法下垂路徑');return beam[0];
}

function deformBraid(profile,nodes,out,normals){const count=profile.lengths.length,qs=profile.lengths.map((_,k)=>align(sub(profile.centers[k+1],profile.centers[k]),sub(nodes[k+1],nodes[k])));for(let i=0;i<profile.params.length;i++){const t=profile.params[i],k=Math.min(count-1,Math.floor(t)),f=t-k,q=slerp(qs[k],qs[Math.min(count-1,k+1)],f*.5),c=lerp3(nodes[k],nodes[k+1],f);out.set(add(c,rot(q,profile.offsets.slice(i*3,i*3+3))),i*3);normals.set(rot(q,profile.norm.slice(i*3,i*3+3)),i*3);}}
function groupGeometry(B,items){return items.flatMap(p=>{const v=p.mesh.getVerticesData(B.VertexBuffer.PositionKind);return Array.from({length:v.length/3},(_,i)=>Array.from(v.slice(i*3,i*3+3)));});}
// Build a piecewise capsule cover from actual source vertices along their long axis.
function rigidProfile(points,axis){const c=points.reduce((s,p)=>add(s,p),[0,0,0]).map(x=>x/points.length);let u=unit(axis);for(let i=0;i<12;i++){const v=points.reduce((s,p)=>{const d=sub(p,c);return add(s,scale(d,dot(d,u)));},[0,0,0]);if(len(v)<1e-9)break;u=unit(v);}if(dot(u,axis)<0)u=scale(u,-1);const ts=points.map(p=>dot(sub(p,c),u)),lo=Math.min(...ts),hi=Math.max(...ts);if(hi-lo<1e-6)throw Error('配件長度無效');const r=Math.max(...points.map((p,i)=>len(sub(sub(p,c),scale(u,ts[i])))));return {parts:[{a:add(c,scale(u,lo)),b:add(c,scale(u,hi)),r}],axis:u,lo,hi};}
function profileScore(profile,transform,boxes,margin){return profile.parts.reduce((s,p)=>s+segmentScore(transform(p.a),transform(p.b),p.r+margin,boxes),0);}
function profileBoxes(profile,transform,world,name){return profile.parts.map((p,k)=>{const a=transform(p.a),b=transform(p.b),local=[toLocal(world,a),toLocal(world,b)],bb=boundsOf(local);return {name:name+k,w:world,lo:bb.lo.map(x=>x-p.r),hi:bb.hi.map(x=>x+p.r)};});}
function boxCorners(b){return Array.from({length:8},(_,i)=>toWorld(b.w,[i&1?b.hi[0]:b.lo[0],i&2?b.hi[1]:b.lo[1],i&4?b.hi[2]:b.lo[2]]));}
function measuredMountShift(m,points,boxes,dir,margin){if(!boxes.length)throw Error('掛點缺少身體表面 '+m.name);const surface=Math.max(...boxes.flatMap(b=>boxCorners(b).map(p=>dot(p,dir)))),edge=Math.min(...points.map(p=>dot(p,dir)));return rot(inv(m.w.q),scale(dir,Math.max(0,surface+margin-edge)));}
function collectBeltSurface(B,loaded,rig,accept=m=>/^Ranger_Belt_[12](?:$|_)/.test(m.name)){const result=[];for(const set of loaded)for(const m of set.r.meshes){if(!actorPartEnabled(m)||!accept(m)||!m.skeleton)continue;const p=m.getVerticesData(B.VertexBuffer.PositionKind),idx=m.getIndices(),j=m.getVerticesData(B.VertexBuffer.MatricesIndicesKind),w=m.getVerticesData(B.VertexBuffer.MatricesWeightsKind),je=m.getVerticesData(B.VertexBuffer.MatricesIndicesExtraKind),we=m.getVerticesData(B.VertexBuffer.MatricesWeightsExtraKind);if(!p||!idx||!j||!w)continue;const names=new Map(m.skeleton.bones.map((b,i)=>[b.getIndex?.()??i,b.name]));for(const k of new Set(idx)){const point=Array.from(p.slice(k*3,k*3+3)),influences=[];for(const [js,ws] of [[j,w],[je,we]])if(js&&ws)for(let a=0;a<4;a++){const wt=ws[k*4+a],id=rig.tn.get(names.get(js[k*4+a]));if(wt>0&&id!=null)influences.push({id,wt,local:toLocal(rig.tw[id],point)});}const sum=influences.reduce((x,y)=>x+y.wt,0);if(sum>0)result.push({point,influences:influences.map(a=>({...a,wt:a.wt/sum}))});}}if(!result.length)throw Error('缺少實際蒙皮定位表面');return result;}
function skinContact(c,world){return c.influences.reduce((s,a)=>add(s,scale(toWorld(world[a.id],a.local),a.wt)),[0,0,0]);}
function selectSheathContact(belt,mouth,pelvis){
 const bb=boundsOf(belt.map(v=>v.point)),half=(bb.hi[0]-bb.lo[0])/2;
 const side=belt.filter(b=>b.point[0]<pelvis.p[0]-half*.55&&b.point[2]<=pelvis.p[2]+(bb.hi[2]-bb.lo[2])*.15);
 const pool=side.length?side:belt.filter(b=>b.point[0]<pelvis.p[0]);
 if(!pool.length||!mouth.length)throw Error('無法定位右後腰劍鞘扣');
 const point=centerOf(boundsOf(mouth));let best=pool[0];for(const b of pool)if(len(sub(b.point,point))<len(sub(best.point,point)))best=b;
 return {belt:best,mouth:point,d:len(sub(best.point,point))};
}
function sheathEnds(points){const b=boundsOf(points),height=b.hi[1]-b.lo[1];if(height<=0)throw Error('劍鞘高度無效');const mouth=points.filter(p=>p[1]>=b.hi[1]-height*.08),tip=points.filter(p=>p[1]<=b.lo[1]+height*.08);return {mouth,tip:centerOf(boundsOf(tip)),center:centerOf(boundsOf(mouth))};}
// Fixed surface socket; candidate directions have to pass the anatomical orientation test BEFORE scoring.
function solvePinnedSheath(m,profile,w,boxes,anchor,back,side,margin){
 const base=m.pivot,localAnchor=toLocal(w,anchor),part=profile.parts[0],axis=unit(sub(m.tip,base)),span=len(sub(m.tip,base));
 const down=[0,-1,0];back=unit([back[0],0,back[2]]);if(len(back)<1e-8)back=[0,0,-1];side=unit([side[0],0,side[2]]);
 const sourceDir=unit(sub(toWorld(m.w,m.tip),toWorld(m.w,base))),slope=Math.acos(clamp(dot(sourceDir,down),-1,1));
 const baseAngle=clamp(slope,Math.PI/18,Math.PI/5),angles=[baseAngle,Math.PI/12,Math.PI/6,Math.PI/4];
 // Exclude the intentionally contacting mouth segment; test only the sheath shaft.
 const start=add(base,scale(axis,Math.min(span*.25,part.r*2))),bodyProfile={parts:[{a:start,b:m.tip,r:part.r}]};
 let best=null;for(const angle of angles)for(const lateral of [0,.25,.5,.75,1]){
  const h=unit(add(back,scale(side,lateral))),d=unit(add(scale(down,Math.cos(angle)),scale(h,Math.sin(angle))));
  if(dot(d,down)<Math.SQRT1_2-1e-8||dot(d,back)<=0)continue;
  const q=align(axis,directionLocal(w,d)),t=sub(localAnchor,rot(q,base)),transform=p=>toWorld(w,add(rot(q,p),t));
  const collision=profileScore(bodyProfile,transform,boxes,margin),gap=len(sub(transform(base),anchor)),direction=unit(sub(transform(m.tip),transform(base))),cost=collision*1000+Math.abs(angle-baseAngle)+lateral*.2;
  const result={q,t,transform,collision,gap,cost,down:dot(direction,down),rear:dot(direction,back)};
  if(!best||result.cost<best.cost)best=result;
 }
 if(!best)throw Error('劍鞘沒有合法朝下後方姿勢');return best;
}
// Two independent measurements: contact on the actual leather cylinder (not arrows),
// and a skinned torso vertex with the corresponding x/y footprint.
function quiverSection(points,indices,y){const section=[];for(let k=0;k<indices.length;k+=3){const tri=indices.slice(k,k+3);for(let j=0;j<3;j++){const a=points[tri[j]],b=points[tri[(j+1)%3]];if((a[1]-y)*(b[1]-y)>0||Math.abs(a[1]-b[1])<1e-9)continue;const t=(y-a[1])/(b[1]-a[1]);if(t>=0&&t<=1)section.push(lerp3(a,b,t));}}return section;}
function fitQuiverContact(m,leather,indices,torso,margin){
 const world=leather.map(p=>toWorld(m.w,p)),bb=boundsOf(world),height=bb.hi[1]-bb.lo[1],depth=bb.hi[2]-bb.lo[2];
 const torsoBounds=boundsOf(torso.map(v=>v.point)),rear=torso.filter(v=>v.point[2]<=centerOf(torsoBounds)[2]);if(!rear.length)throw Error('箭袋缺少背部蒙皮表面');
 const pairs=[];for(const fraction of [.35,.65]){const section=quiverSection(world,indices,bb.lo[1]+height*fraction);if(!section.length)throw Error('箭袋缺少實際三角面截線');const maxZ=Math.max(...section.map(p=>p[2])),contacts=section.filter(p=>p[2]>=maxZ-depth*.15);let best=null;
  for(const p of contacts)for(const c of rear){const dx=p[0]-c.point[0],dy=p[1]-c.point[1],cost=Math.hypot(dx,dy)+Math.abs(p[2]-c.point[2])*.05;if(!best||cost<best.cost)best={p,c,cost};}pairs.push({local:toLocal(m.w,best.p),contact:best.c});}
 const pivot=lerp3(pairs[0].local,pairs[1].local,.5);return {pivot,pairs,clearance:margin};
}
function solvePinnedQuiver(m,profile,w,body,back,world,margin){
 const contacts=m.pairs.map(p=>skinContact(p.contact,world)),center=lerp3(contacts[0],contacts[1],.5),target=add(center,scale(back,m.clearance));
 const sourceAxis=sub(m.pairs[1].local,m.pairs[0].local),targetAxis=sub(contacts[1],contacts[0]);const q=len(targetAxis)>1e-5?align(sourceAxis,directionLocal(w,targetAxis)):I,t=sub(toLocal(w,target),rot(q,m.pivot)),transform=p=>toWorld(w,add(rot(q,p),t));
 const gap=len(sub(transform(m.pivot),center)),endError=Math.max(...m.pairs.map((p,i)=>len(sub(transform(p.local),add(contacts[i],scale(back,m.clearance))))));
 // Contact midpoint stays fixed to the skinned back; two ends diagnose curvature or fit error.
 return {q,t,transform,gap,anchorError:Math.abs(gap-m.clearance),endError,collision:profileScore(profile,transform,body,margin)};
}
function createMount(B,scene,items,name,joint,rig){if(!items.length)throw Error('配件網格不存在 '+name);const anchor=items[0].mesh.parent;if(items.some(p=>p.mesh.parent!==anchor))throw Error('配件掛點不一致 '+name);const node=new B.TransformNode(name+'_mount',scene),socket=new B.TransformNode(name,scene);node.parent=anchor;socket.parent=anchor;node.rotationQuaternion=new B.Quaternion();for(const p of items)p.mesh.parent=node;const pts=groupGeometry(B,items),w=rig.tw[joint];return {name,joint,node,socket,pts,w,original:pts.map(p=>toWorld(w,p))};}
function setMount(m,q,t){m.node.position.set(...t);m.node.rotationQuaternion.set(...q);if(m.socket&&m.pivot)m.socket.position.set(...add(rot(q,m.pivot),t));}
function directionLocal(w,d){return rot(inv(w.q),d);}
function solveMount(m,profile,w,boxes,back,side,margin,kind){const localBack=directionLocal(w,back),localSide=directionLocal(w,side),identity=[0,0,0,1],base=m.pivot||profile.parts[0].a;const r=profile.parts[0].r,step=Math.max(margin,r/3),width=kind==='sheath'?8:8;const relevant=kind==='sheath'?boxes:boxes.filter(b=>!/^calf_|^foot_|^thigh_/.test(b.name));const evaluate=(q,t)=>{const transform=p=>toWorld(w,add(rot(q,p),t));return {q,t,transform,collision:profileScore(profile,transform,relevant,margin)};};
 // Keep a previously solved mount while valid; otherwise solve the current pose.
 // Candidate spacing comes from measured accessory radius, never a magic offset.
 const home=m.restShift||[0,0,0],original=evaluate(identity,home);if(!original.collision){m.previous={q:identity,t:home};return original;}if(m.previous){const old=evaluate(m.previous.q,m.previous.t);if(!old.collision){const relaxed=evaluate(slerp(identity,old.q,.85),lerp3(home,old.t,.85));if(!relaxed.collision){m.previous={q:relaxed.q,t:relaxed.t};return relaxed;}return old;}}
 const candidates=[];for(let a=0;a<=(kind==='sheath'?6:0);a++){const angle=a*Math.PI/24,axis=unit(cross(profile.axis,localSide)),q=a?[...scale(axis,Math.sin(angle/2)),Math.cos(angle/2)]:identity;for(let x=0;x<=(kind==='sheath'?width:2);x++)for(let z=0;z<=width;z++){const t=add(home,add(add(scale(localSide,x*step),scale(localBack,z*step)),sub(base,rot(q,base))));candidates.push({q,t,cost:Math.hypot(x*step,z*step)+angle*r});}}
 candidates.sort((a,b)=>a.cost-b.cost);let best=null;for(const c of candidates){const sol=evaluate(c.q,c.t);if(!best||sol.collision<best.collision)best=sol;if(!sol.collision)break;}m.previous={q:best.q,t:best.t};return best;}
function prepareCape(B,props,rig){const list=[];for(const p of props){if(!p.mesh.name.includes('Livia-V18-Cape-'))continue;const outer=p.mesh,inner=props.find(a=>a.mesh.name===outer.name.replace('-Cape-','-Lining-'))?.mesh;if(!inner)throw Error('披風內外層缺失');const joint=rig.tn.get(outer.parent.name),w=rig.tw[joint];if(!w)throw Error('披風掛點缺失');const original=Float32Array.from(outer.getVerticesData(B.VertexBuffer.PositionKind)),lining=Float32Array.from(inner.getVerticesData(B.VertexBuffer.PositionKind));const pos=original.slice(),ip=lining.slice();outer.setVerticesData(B.VertexBuffer.PositionKind,pos,true);inner.setVerticesData(B.VertexBuffer.PositionKind,ip,true);const on=Float32Array.from(outer.getVerticesData(B.VertexBuffer.NormalKind)),inn=Float32Array.from(inner.getVerticesData(B.VertexBuffer.NormalKind));outer.setVerticesData(B.VertexBuffer.NormalKind,on,true);inner.setVerticesData(B.VertexBuffer.NormalKind,inn,true);const world=Array.from({length:pos.length/3},(_,i)=>toWorld(w,Array.from(original.slice(i*3,i*3+3)))),bounds=boundsOf(world),cells=world.map(v=>[Math.min(2,Math.floor(3*clamp((v[0]-bounds.lo[0])/Math.max(1e-6,bounds.hi[0]-bounds.lo[0]),0,1))),Math.min(3,Math.floor(4*clamp((v[1]-bounds.lo[1])/Math.max(1e-6,bounds.hi[1]-bounds.lo[1]),0,1)))].join(':'));list.push({outer,inner,joint,original,lining,pos,ip,on,inn,cells,hip:outer.name.endsWith('-hip'),edgeSpan:capeEdgeSpan(original,outer.getIndices()),outerIndices:outer.getIndices(),innerIndices:inner.getIndices()});}return list;}
function solveCape(B,capes,world,body,back,side,margin){const result=[];for(const cape of capes){if(!actorPartEnabled(cape.outer)){cape.changed=0;cape.unresolved=0;continue;}const w=world[cape.joint],dir=cape.hip?side:back,d=rot(inv(w.q),dir),groups=new Map();const obstacles=body.filter(b=>!/^hand_|^foot_/.test(b.name)).map(b=>{const q=mul(inv(b.w.q),w.q),origin=toLocal(b.w,w.p),vx=rot(q,[1,0,0]),vy=rot(q,[0,1,0]),vz=rot(q,[0,0,1]),v=rot(q,d);return {...b,origin,vx,vy,vz,v};});
 const localPoint=(b,x,y,z)=>[b.origin[0]+b.vx[0]*x+b.vy[0]*y+b.vz[0]*z,b.origin[1]+b.vx[1]*x+b.vy[1]*y+b.vz[1]*z,b.origin[2]+b.vx[2]*x+b.vy[2]*y+b.vz[2]*z];let changed=0,unresolved=0,dirty=false;
 for(let i=0;i<cape.original.length;i+=3){const ox=cape.original[i],oy=cape.original[i+1],oz=cape.original[i+2];let x=ox,y=oy,z=oz;
 for(let pass=0;pass<2;pass++){let hit=false;for(const b of obstacles){const p=localPoint(b,x,y,z);if(p.some((v,k)=>v<=b.lo[k]-margin||v>=b.hi[k]+margin))continue;let exit=Infinity;for(let k=0;k<3;k++){if(Math.abs(b.v[k])<=1e-8)continue;const t=((b.v[k]>0?b.hi[k]+margin:b.lo[k]-margin)-p[k])/b.v[k];if(t>=0)exit=Math.min(exit,t);}if(Number.isFinite(exit)){exit+=1e-6;x+=d[0]*exit;y+=d[1]*exit;z+=d[2]*exit;hit=true;}}if(!hit)break;}

 if(obstacles.some(b=>localPoint(b,x,y,z).every((v,k)=>v>b.lo[k]+1e-6&&v<b.hi[k]-1e-6)))unresolved++;const dx=x-ox,dy=y-oy,dz=z-oz;if(Math.hypot(dx,dy,dz)>1e-5)changed++;if(Math.hypot(cape.pos[i]-x,cape.pos[i+1]-y,cape.pos[i+2]-z)>1e-6)dirty=true;cape.pos.set([x,y,z],i);cape.ip.set([cape.lining[i]+dx,cape.lining[i+1]+dy,cape.lining[i+2]+dz],i);const key=cape.cells[i/3];if(!groups.has(key))groups.set(key,[]);groups.get(key).push([x,y,z]);}
 if(dirty){cape.outer.updateVerticesData(B.VertexBuffer.PositionKind,cape.pos,false);cape.inner.updateVerticesData(B.VertexBuffer.PositionKind,cape.ip,false);B.VertexData.ComputeNormals(cape.pos,cape.outerIndices,cape.on);B.VertexData.ComputeNormals(cape.ip,cape.innerIndices,cape.inn);cape.outer.updateVerticesData(B.VertexBuffer.NormalKind,cape.on,false);cape.inner.updateVerticesData(B.VertexBuffer.NormalKind,cape.inn,false);}for(const [key,pts] of groups)if(pts.length>2){const b=boundsOf(pts);result.push({name:'cape:'+cape.outer.name+':'+key,w,lo:b.lo,hi:b.hi});}cape.changed=changed;cape.unresolved=unresolved;}return result;}
function makeDebug(B,scene,parent){const lines=new Map();let enabled=false;function show(name,points,color){if(!enabled)return;let m=lines.get(name);const p=points.map(v=>new B.Vector3(...v));if(m&&m._socketCount===p.length)B.MeshBuilder.CreateLines(name,{points:p,instance:m},scene);else{m?.dispose();m=B.MeshBuilder.CreateLines(name,{points:p,updatable:true},scene);m._socketCount=p.length;m.parent=parent;m.isPickable=false;m.color=new B.Color3(...color);m.renderingGroupId=2;lines.set(name,m);}m.setEnabled(true);}
 const toggle=v=>{enabled=Boolean(v);for(const m of lines.values())m.setEnabled(enabled);};function frame(boxes,nodes,mounts){if(!enabled)return;for(const m of lines.values())m.setEnabled(false);for(const b of boxes){const pts=[];for(let i=0;i<8;i++)pts.push(toWorld(b.w,[i&1?b.hi[0]:b.lo[0],i&2?b.hi[1]:b.lo[1],i&4?b.hi[2]:b.lo[2]]));show('box:'+b.name,[0,1,3,2,0,4,5,1,5,7,3,7,6,2,6,4].map(i=>pts[i]),b.name.startsWith('cape:')?[.3,.6,1]:b.name.startsWith('quiver')?[1,.65,0]:[.2,1,.4]);}if(nodes){show('hair_braid_chain',nodes,[1,.25,.8]);const p=nodes[0],s=.015;show('hair_braid_root',[add(p,[-s,0,0]),add(p,[s,0,0]),p,add(p,[0,s,0]),add(p,[0,-s,0])],[1,1,0]);}for(const [name,points] of mounts)show(name,points,[1,.8,.1]);}return {toggle,frame};}
// V22: hard accessories keep their solved bind-relative orientation. Do not
// choose discrete collision candidates every render frame. The moving belt
// contact remains authoritative; collision is measured rather than teleporting.
function fixedSheathPose(m,profile,w,boxes,anchor,back,side,margin,locked){
 const q=locked||solvePinnedSheath(m,profile,w,boxes,anchor,back,side,margin).q;
 const t=sub(toLocal(w,anchor),rot(q,m.pivot)),transform=p=>toWorld(w,add(rot(q,p),t));
 const d=unit(sub(transform(m.tip),transform(m.pivot))),axis=unit(sub(m.tip,m.pivot)),part=profile.parts[0];
 const shaft={parts:[{a:add(m.pivot,scale(axis,Math.min(len(sub(m.tip,m.pivot))*.25,part.r*2))),b:m.tip,r:part.r}]};
 return {q,t,transform,gap:len(sub(transform(m.pivot),anchor)),down:dot(d,[0,-1,0]),rear:dot(d,unit(back)),collision:profileScore(shaft,transform,boxes,margin)};
}
// Secondary motion uses a real time step; interpolate directions, not absolute
// endpoints, so neither the root socket nor any measured segment length drifts.
const BRAID_MOTION=Object.freeze({responseSeconds:.16,maxRadiansPerSecond:Math.PI});
function smoothBraidPose(profile,start,target,previous,boxes,back,margin,dt){
 const dirs=[],nodes=[start],collisions=[],occluded=[],down=[0,-1,0];
 const alpha=1-Math.exp(-Math.max(0,dt)/BRAID_MOTION.responseSeconds);
 const maxAngle=BRAID_MOTION.maxRadiansPerSecond*Math.max(0,dt);
 const occluders=boxes.filter(b=>b.name.startsWith('cape:')||b.name.startsWith('quiver:')||['Head','neck_01','spine_03','spine_02'].includes(b.name));
 back=unit([back[0],0,back[2]]);if(len(back)<1e-8)back=[0,0,-1];
 for(let k=0;k<profile.lengths.length;k++){
  const goal=unit(target.dirs[k]),old=previous[k];let d=goal;
  if(old){const theta=Math.acos(clamp(dot(unit(old),goal),-1,1)),f=theta<1e-8?1:Math.min(alpha,maxAngle/theta);d=unit(rot(slerp(I,align(old,goal),f),unit(old)));}
  // Both source and target are inside the downward cone. Guard against numerical error.
  if(dot(d,down)<.5){const horizontal=unit([d[0],0,d[2]]);d=add(scale(down,.5),scale(horizontal,Math.sqrt(.75)));}
  const a=nodes.at(-1),b=add(a,scale(d,profile.lengths[k])),r=profile.radii[k]+margin;
  if(boxes.some(o=>(k!==0||o.name!=='Head')&&segmentHitsBox(a,b,o,r)))collisions.push(k);
  if((k===0?[1]:[.5,1]).some(f=>occluders.some(o=>(k!==0||o.name!=='Head')&&rearRayExit(lerp3(a,b,f),back,o,r)>margin)))occluded.push(k);
  dirs.push(d);nodes.push(b);
 }return {nodes,dirs,collisions,occluded};
}
// A cape can hide a quiver WITHOUT intersecting it. In the chest's anatomical
// frame, keep cloth in front of the measured quiver projection, including arrows.
// Pad by the longest actual triangle edge so a triangle cannot bridge the opening.
function capeEdgeSpan(p,idx){let max=0;for(let k=0;k<idx.length;k+=3)for(let j=0;j<3;j++){const a=idx[k+j]*3,b=idx[k+(j+1)%3]*3;max=Math.max(max,Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]));}return max;}
function tuckCapeVertex(p,frame,bounds,edge,margin){const v=toLocal(frame,p),dx=Math.max(bounds.lo[0]-v[0],v[0]-bounds.hi[0],0),dy=Math.max(bounds.lo[1]-v[1],v[1]-bounds.hi[1],0),dist=Math.max(dx,dy),front=bounds.hi[2]+margin*2;
 if(dist>edge*2||v[2]>=front)return p;
 const weight=dist<=edge?1:1-smooth(edge,edge*2,dist);v[2]=mix(v[2],front,weight);return toWorld(frame,v);
}
// V23: cape is resolved against the body first, without any quiver input.
// In the anatomical chest frame +Z is front. Move the rigid quiver toward -Z
// only by the measured surface separation. At an XY overlap the rear cape
// surface must have z >= the front quiver surface + clearance. Both surfaces
// are piecewise linear; extrema occur at vertices of their projected overlap.
function projectedFaces(points,indices){
 const faces=[];for(let i=0;i<indices.length;i+=3){const p=indices.slice(i,i+3).map(k=>points[k]);const a=p[0],b=p[1],c=p[2],den=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(den)<1e-12)continue;
 const zx=((b[2]-a[2])*(c[1]-a[1])-(c[2]-a[2])*(b[1]-a[1]))/den,zy=((b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]))/den;
 faces.push({p,sign:Math.sign(den),lo:[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1]))],hi:[Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))],zx,zy,z0:a[2]-zx*a[0]-zy*a[1]});}return faces;
}
function overlapDepth(q,c){
 if(q.lo[0]>c.hi[0]||q.hi[0]<c.lo[0]||q.lo[1]>c.hi[1]||q.hi[1]<c.lo[1])return null;
 let poly=q.p.map(p=>[p[0],p[1]]);for(let k=0;k<3&&poly.length;k++){const a=c.p[k],b=c.p[(k+1)%3],d=p=>c.sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]));const out=[];let u=poly.at(-1),du=d(u);for(const v of poly){const dv=d(v);if((du>=0)!==(dv>=0)){const t=du/(du-dv);out.push([mix(u[0],v[0],t),mix(u[1],v[1],t)]);}if(dv>=0)out.push(v);u=v;du=dv;}poly=out;}
 if(!poly.length)return null;return Math.max(...poly.map(([x,y])=>(q.zx-c.zx)*x+(q.zy-c.zy)*y+q.z0-c.z0));
}
function capeLayerOffset(quiverFaces,capeFaces,margin){
 // Uniform bins in projected XY, sized from the actual face edge extents.
 // Index only cape faces; a face can occupy more than one bin.
 if(!quiverFaces.length||!capeFaces.length)return {shift:0,overlapPairs:0,maxDepth:null};
 const lo=[Math.min(...capeFaces.map(f=>f.lo[0])),Math.min(...capeFaces.map(f=>f.lo[1]))],hi=[Math.max(...capeFaces.map(f=>f.hi[0])),Math.max(...capeFaces.map(f=>f.hi[1]))],n=Math.max(1,Math.ceil(Math.sqrt(capeFaces.length))),span=hi.map((v,i)=>Math.max(1e-9,(v-lo[i])/n)),bins=new Map();
 const range=f=>[0,1].map(i=>[clamp(Math.floor((f.lo[i]-lo[i])/span[i]),0,n-1),clamp(Math.floor((f.hi[i]-lo[i])/span[i]),0,n-1)]);
 for(const f of capeFaces){const [[x0,x1],[y0,y1]]=range(f);for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const key=x*n+y;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(f);}}
 let max=-Infinity,overlapPairs=0;for(const q of quiverFaces){if(q.lo[0]>hi[0]||q.hi[0]<lo[0]||q.lo[1]>hi[1]||q.hi[1]<lo[1])continue;const [[x0,x1],[y0,y1]]=range(q),seen=new Set();for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const c of bins.get(x*n+y)||[]){if(seen.has(c))continue;seen.add(c);const depth=overlapDepth(q,c);if(depth!==null){max=Math.max(max,depth);overlapPairs++;}}}
 return {shift:Math.max(0,max+margin),overlapPairs,maxDepth:Number.isFinite(max)?max:null};
}
function capeSurfaceFaces(capes,world,frame){const faces=[];for(const c of capes){if(c.hip||!actorPartEnabled(c.outer))continue;const w=world[c.joint];for(const [pos,idx] of [[c.pos,c.outerIndices],[c.ip,c.innerIndices]]){const pts=Array.from({length:pos.length/3},(_,i)=>toLocal(frame,toWorld(w,Array.from(pos.slice(i*3,i*3+3)))));faces.push(...projectedFaces(pts,Array.from(idx)));}}return faces;}
function mountOutsideCape(q,profile,leather,indices,capeFaces,w,frame,back,body,margin){
 const faces=projectedFaces(leather.map(p=>toLocal(frame,q.transform(p))),indices),layer=capeLayerOffset(faces,capeFaces,margin),delta=scale(back,layer.shift),t=add(q.t,directionLocal(w,delta)),transform=p=>add(q.transform(p),delta);
 return {...q,t,transform,collision:profileScore(profile,transform,body,margin),capeShift:layer.shift,capeOverlapPairs:layer.overlapPairs,capeContactGap:layer.maxDepth===null?null:layer.shift-layer.maxDepth,bodyContactGap:q.gap+layer.shift};
}
// Fit the braid exactly once in Idle(0), then freeze its shape relative to the
// chest frame. The root still follows the head socket. There is no temporal
// state, no per-frame collision route search, and no secondary motion.
function freezeBraid(profile,pose,frame){const start=pose.nodes[0],pos=new Float32Array(profile.positions.length),norm=new Float32Array(profile.norm.length);deformBraid(profile,pose.nodes,pos,norm);const q=inv(frame.q);for(let i=0;i<pos.length;i+=3){pos.set(rot(q,sub(Array.from(pos.slice(i,i+3)),start)),i);norm.set(rot(q,Array.from(norm.slice(i,i+3))),i);}return {nodes:pose.nodes.map(p=>rot(q,sub(p,start))),pos,norm};}
function frozenBraidPose(profile,shape,start,frame,boxes,back,margin,out,norm){const q=frame.q,x=rot(q,[1,0,0]),y=rot(q,[0,1,0]),z=rot(q,[0,0,1]);for(let i=0;i<out.length;i+=3){for(let k=0;k<3;k++){out[i+k]=start[k]+x[k]*shape.pos[i]+y[k]*shape.pos[i+1]+z[k]*shape.pos[i+2];norm[i+k]=x[k]*shape.norm[i]+y[k]*shape.norm[i+1]+z[k]*shape.norm[i+2];}}const nodes=shape.nodes.map(p=>add(start,rot(q,p))),dirs=nodes.slice(1).map((p,i)=>unit(sub(p,nodes[i]))),collisions=[],occluded=[];
 const blockers=boxes.filter(b=>b.name.startsWith('cape:')||b.name.startsWith('quiver:')||['Head','neck_01','spine_03','spine_02'].includes(b.name));for(let k=0;k<dirs.length;k++){const a=nodes[k],b=nodes[k+1],r=profile.radii[k]+margin;if(boxes.some(o=>(k!==0||o.name!=='Head')&&segmentHitsBox(a,b,o,r)))collisions.push(k);if((k===0?[1]:[.5,1]).some(f=>blockers.some(o=>(k!==0||o.name!=='Head')&&rearRayExit(lerp3(a,b,f),back,o,r)>margin)))occluded.push(k);}return {nodes,dirs,collisions,occluded};}
// Preserve the user's accepted V22 sheath orientation exactly. The first-angle
// selection uses the former V22 collision bounds, reconstructed without touching
// the rendered cape. Once locked, only the original belt contact drives it.
function v22InitialSheathBoxes(capes,world,frame,quiverBounds,margin){const boxes=[];for(const c of capes){if(!actorPartEnabled(c.outer))continue;const w=world[c.joint],groups=new Map();for(let i=0;i<c.pos.length;i+=3){let p=Array.from(c.pos.slice(i,i+3));if(!c.hip)p=toLocal(w,tuckCapeVertex(toWorld(w,p),frame,quiverBounds,c.edgeSpan,margin));const key=c.cells[i/3];if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}for(const [key,pts] of groups)if(pts.length>2){const b=boundsOf(pts);boxes.push({name:'cape:'+c.outer.name+':'+key,w,lo:b.lo,hi:b.hi});}}return boxes;}
function createAttachmentSystem(B,scene,head,loaded,rig,props,braid,bodyFit,swordLead,allowSword=true){const pelvis=rig.tn.get('pelvis'),chest=rig.tn.get('spine_03'),headId=rig.tn.get('Head'),margin=bodyFit.margin,quiver=createMount(B,scene,props.filter(p=>p.quiver),'quiver_anchor',chest,rig),sheath=createMount(B,scene,props.filter(p=>p.scabbard),'sheath_anchor',pelvis,rig);const mouthPoints=groupGeometry(B,props.filter(p=>p.scabbard&&!p.sheathed)),mouthWorld=mouthPoints.map(p=>toWorld(sheath.w,p)),ends=sheathEnds(mouthWorld),beltContact=selectSheathContact(collectBeltSurface(B,loaded,rig),ends.mouth,rig.tw[pelvis]);sheath.pivot=toLocal(sheath.w,ends.center);sheath.tip=toLocal(sheath.w,ends.tip);
 const sp=rigidProfile(mouthPoints,rot(inv(sheath.w.q),[0,-1,0]));sheath.restShift=sub(toLocal(sheath.w,beltContact.belt.point),sheath.pivot);
 const leatherParts=props.filter(p=>p.quiver&&p.sourceMaterial==='leather'),leather=groupGeometry(B,leatherParts);if(leatherParts.length!==1||!leather.length)throw Error('箭袋皮革本體缺失或版本不符');const qp=rigidProfile(leather,rot(inv(quiver.w.q),[0,-1,0])),leatherIndices=Array.from(leatherParts[0].mesh.getIndices());
 const qfit=fitQuiverContact(quiver,leather,Array.from(leatherParts[0].mesh.getIndices()),collectBeltSurface(B,loaded,rig,m=>/^(?:Peasant_Body|Ranger_Body)(?:$|_)/.test(m.name)),margin);Object.assign(quiver,qfit);quiver.restShift=sub(toLocal(quiver.w,add(lerp3(qfit.pairs[0].contact.point,qfit.pairs[1].contact.point,.5),[0,0,-margin])),quiver.pivot);
 let root=bodyFit.root;if(bodyFit.rear?.length){const h=bodyFit.headBox,c=centerOf(h),qs=centerOf(boundsOf(quiver.original)),pref=[c[0]+Math.sign(c[0]-qs[0]||1)*(h.hi[0]-h.lo[0])*.25,h.lo[1]+(h.hi[1]-h.lo[1])*.58,h.lo[2]],point=bodyFit.rear.reduce((best,p)=>len(sub(p,pref))<len(sub(best,pref))?p:best,bodyFit.rear[0]);root=toLocal(rig.tw[headId],point);}const hairSocket=new B.TransformNode('hair_braid_root',scene);hairSocket.parent=head.map.get('Head');hairSocket.position.set(...root);const blade=props.filter(p=>p.drawn&&/-(?:steel|darksteel)$/.test(p.mesh.material?.name||'')),bladePoints=blade.length?groupGeometry(B,blade):[],bladeProfile=bladePoints.length?rigidProfile(bladePoints,[0,0,1]):null,hand=rig.tn.get('hand_'+swordLead);const capes=prepareCape(B,props,rig),debug=makeDebug(B,scene,braid?.mesh.parent||head.map.get('Head'));const shoulderCape=capes.find(c=>c.outer.name.endsWith('-shoulder'));const capeSockets=[];if(shoulderCape){const pts=Array.from({length:shoulderCape.original.length/3},(_,i)=>toWorld(rig.tw[shoulderCape.joint],Array.from(shoulderCape.original.slice(i*3,i*3+3)))),b=boundsOf(pts),top=pts.filter(p=>p[1]>=b.hi[1]-(b.hi[1]-b.lo[1])*.25);for(const side of ['l','r']){const j=rig.tn.get('clavicle_'+side),point=top.reduce((best,p)=>(side==='l'?p[0]>best[0]:p[0]<best[0])?p:best,top[0]),local=toLocal(rig.tw[j],point),node=new B.TransformNode('cape_anchor_'+side.toUpperCase(),scene);node.parent=head.map.get('clavicle_'+side);node.position.set(...local);capeSockets.push({j,local,name:node.name});}}let lockedHair=null,lockedSheath=null,report={};
 // Anatomical orientation is obtained by transforming the bind-space axes using
 // animated joint rotation relative to its bind rotation.
 const axis=(i,world,v)=>rot(mul(world[i].q,inv(rig.tw[i].q)),v);
 function update(world,pose,stepSeconds){const body=bodyFit.boxes.map(b=>boxAt(b,world)),back=unit(axis(chest,world,[0,0,-1])),side=unit(axis(chest,world,[1,0,0])),down=unit(axis(chest,world,[0,-1,0]));const frame={p:world[chest].p,q:unit(mul(world[chest].q,inv(rig.tw[chest].q)))},capeBoxes=solveCape(B,capes,world,body,back,side,margin),baseQ=solvePinnedQuiver(quiver,qp,world[chest],body,back,world,margin),q=mountOutsideCape(baseQ,qp,leather,leatherIndices,capeSurfaceFaces(capes,world,frame),world[chest],frame,back,body,margin);setMount(quiver,q.q,q.t);const quiverBoxes=profileBoxes(qp,q.transform,world[chest],'quiver:');const pback=unit(axis(pelvis,world,[0,0,-1])),pside=unit(axis(pelvis,world,[-1,0,0]));const belt=skinContact(beltContact.belt,world);if(!lockedSheath){const oldBounds=boundsOf(quiver.pts.map(p=>toLocal(frame,baseQ.transform(p)))),oldCape=v22InitialSheathBoxes(capes,world,frame,oldBounds,margin),oldQuiver=profileBoxes(qp,baseQ.transform,world[chest],'quiver:');lockedSheath=fixedSheathPose(sheath,sp,world[pelvis],[...body,...oldCape,...oldQuiver],belt,pback,pside,margin,null).q;}const s=fixedSheathPose(sheath,sp,world[pelvis],[...body,...capeBoxes,...quiverBoxes],belt,pback,pside,margin,lockedSheath);lockedSheath=s.q;setMount(sheath,s.q,s.t);const sb=allowSword?profileBoxes(sp,s.transform,world[pelvis],'sheath:'):[];const obstacles=[...body,...capeBoxes,...quiverBoxes,...sb],hairRoot=toWorld(world[headId],root),initialHair=lockedHair||!braid?null:solveBraid(braid.profile,hairRoot,down,back,side,obstacles,margin);if(initialHair)lockedHair=freezeBraid(braid.profile,initialHair,frame);const hair=braid?frozenBraidPose(braid.profile,lockedHair,hairRoot,frame,obstacles,back,margin,braid.pos,braid.norm):{nodes:null,dirs:[],collisions:[],occluded:[]};if(braid)braid.mesh.updateVerticesData(B.VertexBuffer.PositionKind,braid.pos,true);if(braid)braid.mesh.updateVerticesData(B.VertexBuffer.NormalKind,braid.norm,false);const bladeHits=pose==='Slash'&&bladeProfile?[...body,...capeBoxes].filter(box=>profileScore(bladeProfile,p=>toWorld(world[hand],p),[box],0)>0).map(b=>b.name):[];const bladeConflict=pose==='Slash'&&bladeProfile?profileScore(bladeProfile,p=>toWorld(world[hand],p),body,margin)>0:null;report={bladeHits,heldBladeConflict:bladeConflict,bodyBoxes:body.length,capeBoxes:capeBoxes.length,braidSegments:hair.dirs.length,braidVerticalDrop:braid?hair.nodes[0][1]-hair.nodes.at(-1)[1]:0,braidLength:braid?braid.profile.lengths.reduce((a,b)=>a+b,0):0,unresolvedBraidSegments:hair.collisions,braidOccludedSegments:hair.occluded,quiverContactGap:q.capeContactGap??q.gap,quiverBodyContactGap:q.bodyContactGap,quiverCapeShift:q.capeShift,quiverCapeOverlapPairs:q.capeOverlapPairs,quiverAnchorError:q.anchorError,quiverEndFitError:q.endError,braidSecondaryMotion:false,quiverConflict:q.collision>0||(q.capeContactGap!==null&&q.capeContactGap<margin-1e-7),sheathConflict:s.collision>0,sheathDownDot:s.down,sheathRearDot:s.rear,sheathAnchorGap:s.gap,sheathOffset:len(s.t),quiverOffset:len(q.t),capeUnresolvedVertices:capes.reduce((a,b)=>a+(b.unresolved||0),0),capeAdjustedVertices:capes.reduce((a,b)=>a+(b.changed||0),0),margin,socketFit:{sheathRestShift:len(sheath.restShift),quiverRestShift:len(quiver.restShift)},scope:'保守包圍盒／配件包絡線；非逐三角形碰撞'};debug.frame([...body,...capeBoxes,...quiverBoxes,...sb],hair.nodes,[['quiver_anchor',qp.parts.flatMap(p=>[q.transform(p.a),q.transform(p.b)])],['sheath_anchor',sp.parts.flatMap(p=>[s.transform(p.a),s.transform(p.b)])],...capeSockets.map(c=>{const p=toWorld(world[c.j],c.local);return [c.name,[add(p,[-margin*3,0,0]),add(p,[margin*3,0,0]),p,add(p,[0,margin*3,0])]];})]);}
 return {update,debug:debug.toggle,report:()=>({...report})};}

async function sourceBraid(B,scene,head,rig,g){const source=g.j.meshes.find(m=>m.name==='Hair_braid01')?.primitives[0];if(!source||g.j.accessors[source.attributes.POSITION].count!==4663||g.j.accessors[source.indices].count!==16554)throw Error('MakeHuman 辮髮網格版本不符');const profile=braidProfile({p:rawArray(g,source.attributes.POSITION),n:rawArray(g,source.attributes.NORMAL),uv:rawArray(g,source.attributes.TEXCOORD_0),idx:rawArray(g,source.indices)});const base=head.r.meshes.find(m=>m.getTotalVertices?.()>0&&m.name==='Head')||head.r.meshes.find(m=>m.getTotalVertices?.()>0);if(!base)throw Error('缺少模型座標參考');const mesh=new B.Mesh('Livia-V19-back-braid',scene),vd=new B.VertexData(),pos=Float32Array.from(profile.positions),norm=Float32Array.from(profile.norm);vd.positions=pos;vd.normals=norm;vd.uvs=Float32Array.from(profile.uv);vd.indices=Uint32Array.from(profile.indices);vd.applyToMesh(mesh,true);mesh.parent=base.parent;mesh.position.copyFrom(base.position);mesh.scaling.copyFrom(base.scaling);mesh.rotation.copyFrom(base.rotation);if(base.rotationQuaternion)mesh.rotationQuaternion=base.rotationQuaternion.clone();mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
 const m=new B.PBRMaterial('Livia-V19-Chestnut-braid',scene),blob=embeddedImage(g,'Hair_braid01'),im=await decodeImage(blob),can=document.createElement('canvas');can.width=im.width;can.height=im.height;const ctx=can.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);im.close?.();const pixels=ctx.getImageData(0,0,can.width,can.height),d=pixels.data,range=tonalRange(d);for(let i=0;i<d.length;i+=4){const c=calibratedPixel(d[i],d[i+1],d[i+2],'hair',range);d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];}ctx.putImageData(pixels,0,0);const tex=new B.DynamicTexture('Livia-V19-braid-atlas',can,scene,true,B.Texture.TRILINEAR_SAMPLINGMODE);tex.hasAlpha=true;tex.gammaSpace=true;tex.update(false);m.albedoTexture=tex;m.albedoColor=new B.Color3(1,1,1);m.useAlphaFromAlbedoTexture=true;m.transparencyMode=B.PBRMaterial.PBRMATERIAL_ALPHATEST;m.alphaCutOff=.35;m.metallic=0;m.roughness=.8;m.backFaceCulling=false;mesh.material=m;return {mesh,profile,pos,norm};}
async function designAppearance(B,scene,loaded,assets,rig,braidSource){const [head,clothes,hair,blouse]=loaded,[h,o,f,p]=assets,cache=new Map(),changes=[],props=[];
 // Head, iris and source hair geometry are never remeshed.
 for(const [set,g] of [[head,h],[hair,f]])for(const m of set.r.meshes){if(!actorPartEnabled(m)||!m.getTotalVertices?.()||!m.material?.albedoTexture)continue;const name=m.material.name;const kind=name.startsWith('MI_Eyes')?'eye':name.startsWith('MI_Hair')?'hair':name.startsWith('skin')?'skin':null;if(kind){await recolorPart(B,scene,g,m,kind,cache);changes.push(m.name+':'+kind);}}
 for(const m of partMeshes(clothes,o,'Ranger_Arms'))if(m.material?.name?.startsWith('skin')){await recolorPart(B,scene,o,m,'skin',cache);changes.push('Ranger_Arms:手部與臉部一致膚色');}
 const torso=partMeshes(clothes,o,'Ranger_Body'),shirts=partMeshes(blouse,p,'Peasant_Body'),arms=partMeshes(clothes,o,'Ranger_Arms').filter(m=>m.material?.name?.startsWith('MI_Ranger')),knee=partMeshes(clothes,o,'Ranger_Pauldron');if(!torso.length||!shirts.length||!arms.length||knee.length!==1)throw Error('來源服裝部件不完整');
 const chest=worldJoint(rig,'spine_03').p[1],waist=worldJoint(rig,'spine_02').p[1],cut=mix(waist,chest,.57);for(const m of torso){trimAtWaist(B,m,cut,false);await recolorPart(B,scene,o,m,'leather',cache);changes.push('Ranger_Body:保留束腰下段');}
 for(const m of blouse.r.meshes){if(!m.getTotalVertices?.())continue;const keep=shirts.includes(m);m.setEnabled(keep);if(keep){trimAtWaist(B,m,cut-.075,true);await recolorPart(B,scene,p,m,'ivory',cache);changes.push('Peasant_Body:獨立米白襯衣');}}
 for(const m of arms){puffSleeves(B,m,rig);await recolorPart(B,scene,o,m,'ivory',cache);changes.push('Ranger_Arms:原袖網格蓬袖');}
 for(const name of ['Ranger_Bracers','Ranger_Belt_1','Ranger_Belt_2','Ranger_Feet','Ranger_Legs','Ranger_Pauldron']){const parts=partMeshes(clothes,o,name);if(!parts.length)throw Error('缺少 '+name);for(const m of parts){await recolorPart(B,scene,o,m,name==='Ranger_Legs'?'graphite':'leather',cache);if(name==='Ranger_Belt_2')slantBelt(B,m,rig);changes.push(name+':'+(name==='Ranger_Legs'?'graphite':'leather'));}}
 props.push(...kneeGuards(B,scene,head,rig,knee[0]));knee[0].setEnabled(false);changes.push('Ranger_Pauldron:實體網格改為雙側護膝');props.push(...await sourceCapes(B,scene,head,rig));changes.push('KayKit Rogue_Cape:長披風、披肩及側腰布片／米白內襯／不對稱腰布');props.push(await sourceBraid(B,scene,head,rig,braidSource));changes.push('MakeHuman braid01:背後四節長辮／網格測量避碰');return {changes,props,warnings:[]};}

// Offline costume test built from the same source meshes and the main visual/loadout:
 // evergreen mantle, ivory cloth, bronze armor, longsword + longbow, no physical shield.
function reinaTestOutfit(B,scene,head,clothes,outfit,rig,props,loaded){
 const rgb=h=>B.Color3.FromHexString(h);
 const bronze=new B.PBRMaterial('Reina-test-gold-leaf',scene);bronze.albedoColor=rgb('#bb9861');bronze.metallic=.63;bronze.roughness=.48;
 const front=new B.PBRMaterial('Reina-test-chainmail',scene);front.albedoColor=rgb('#d3cbbb');front.metallic=.39;front.roughness=.65;
 const tex=new B.DynamicTexture('reina-mail-repeat',{width:128,height:128},scene);
 const ctx=tex.getContext();ctx.fillStyle='#8b8881';ctx.fillRect(0,0,128,128);
 for(let y=-8;y<144;y+=12)for(let x=-8;x<144;x+=16){
  const cx=x+((y+8)%24?8:0);
  ctx.beginPath();ctx.ellipse(cx,y,6,4.3,.23,0,2*Math.PI);
  ctx.strokeStyle='#585451';ctx.lineWidth=3.5;ctx.stroke();
  ctx.strokeStyle='#ddd6c5';ctx.lineWidth=1.2;ctx.stroke();
 }
 tex.update();tex.uScale=9;tex.vScale=9;front.albedoTexture=tex;
 for(const {r} of loaded)for(const m of r.meshes){
  if(!actorPartEnabled(m)||!m.getTotalVertices?.()||!m.material)continue;
  if(/^Hair_Long/.test(m.name)&&m.material.albedoColor)m.material.albedoColor=new B.Color3(1.76,1.40,1.05);
 }
 for(const p of props){
  if(p.mesh.name.startsWith('Livia-V18-Cape')){const m=p.mesh.material;m.albedoColor=rgb('#326448');m.albedoTexture.level=.56;}
  if(p.profile&&p.mesh.material.albedoColor)p.mesh.material.albedoColor=new B.Color3(1.75,1.43,1.07);
  if(p.mesh.name.includes('-Knee-'))p.mesh.material=bronze;
  if(p.drawn&&p.sourceMaterial==='gold')p.mesh.material=bronze;
 }
 for(const m of partMeshes(clothes,outfit,'Ranger_Body'))m.material=front;
 const plate=partMeshes(clothes,outfit,'Ranger_Pauldron')[0],{p,idx}=verticesOf(B,plate),uv=plate.getVerticesData(B.VertexBuffer.UVKind);
 const ref=Array.from({length:p.length/3},(_,i)=>Array.from(p.slice(i*3,i*3+3))),b=boundsOf(ref),c=centerOf(b);
 for(const side of ['l','r']){
  const j=rig.tn.get('upperarm_'+side),w=rig.tw[j],anchor=head.map.get('upperarm_'+side);
  const e=rig.tw[rig.tn.get('lowerarm_'+side)].p,L=len(sub(e,w.p)),sgn=Math.sign(w.p[0]-rig.tw[rig.tn.get('spine_03')].p[0]);
  const rest=ref.flatMap(v=>[w.p[0]+sgn*(L*.16+(v[0]-c[0])*L*.49/(b.hi[0]-b.lo[0])),w.p[1]+L*.12-(v[2]-c[2])*L*.57/(b.hi[2]-b.lo[2]),w.p[2]+(v[1]-c[1])*L*.50/(b.hi[1]-b.lo[1])]);
  const indices=idx.slice();if(sgn<0)for(let k=0;k<indices.length;k+=3)[indices[k+1],indices[k+2]]=[indices[k+2],indices[k+1]];
  const mesh=rigidSourceMesh(B,scene,'Reina-test-pauldron-'+side,Float32Array.from(rest),indices,uv,anchor,w,bronze);
  props.push({mesh,reinaArmor:true,joint:j});
 }
}


function rgbChannels(hex){return hex.slice(1).match(/../g).map(x=>parseInt(x,16));}
async function designElvenRanger(B,scene,loaded,assets,rig,profile){
 const [head,clothes,hair,blouse]=loaded,[h,o,f,p]=assets,C=profile.figure.colors;
 const props=[],changes=[];
 const palette=(base,amount=.42,kind='')=>{const target=rgbChannels(base);return (r,g,b)=>{const l=.2126*r+.7152*g+.0722*b,gain=(.55+.9*l/255);if(kind==='Eyes'&&Math.max(r,g,b)-Math.min(r,g,b)<14)return [r,g,b];return target.map((x,i)=>mix(x*gain,[r,g,b][i],amount));};};
 const jobs=[];
 const torso=partMeshes(clothes,o,'Ranger_Body'),shirts=partMeshes(blouse,p,'Peasant_Body');
 const chest=worldJoint(rig,'spine_03').p[1],waist=worldJoint(rig,'spine_02').p[1],cut=mix(waist,chest,.57);
 for(const m of torso)trimAtWaist(B,m,cut,false);
 for(const m of blouse.r.meshes){if(!m.getTotalVertices?.())continue;const keep=shirts.includes(m);m.setEnabled(keep);if(keep)trimAtWaist(B,m,cut-.075,true);}
 for(const m of partMeshes(clothes,o,'Ranger_Arms'))if(m.material?.name?.startsWith('MI_Ranger'))puffSleeves(B,m,rig);
 for(const m of partMeshes(hair,f,'Hair_Long')){
  const {p,idx}=verticesOf(B,m);
  const head=worldJoint(rig,'Head').p, neck=worldJoint(rig,'neck_01').p;
  const originalHairBottom=Math.min(...p.filter((_,i)=>i%3===1)), drop=(neck[1]-waist)*.52;
  for(let i=0;i<p.length;i+=3){
   const fall=smooth(neck[1]+.22,originalHairBottom,p[i+1])*smooth(head[2]+.025,head[2]-.16,p[i+2]);
   const sign=Math.sign(p[i]);p[i+1]-=drop*fall;p[i]+=sign*.035*fall;p[i+2]-=.025*fall;
  }
  setGeometry(B,m,p,idx,true);
 }
 for(const [set,glb] of [[head,h],[clothes,o],[hair,f],[blouse,p]])for(const m of set.r.meshes){
   if(!actorPartEnabled(m)||!m.getTotalVertices?.()||!m.material?.albedoTexture)continue;
   const old=m.material,name=old.name,part=meshPart(m,glb)||'';
   const isSkin=(part==='Head'||part==='Ranger_Arms')&&name.startsWith('skin');
   const mixColor=isSkin?[C.skin,.0]:name.startsWith('MI_Hair')?[C.hair,.08]:name.startsWith('MI_Eyes')?[C.eyes,.45]:
    /^Ranger_(?:Bracers|Belt|Feet)/.test(part)?[part==='Ranger_Feet'?C.boots:C.leather,.22]:
    part==='Peasant_Body'?['#ded2b9',.48]:part==='Ranger_Body'?[C.leatherDark,.19]:part==='Ranger_Legs'?[C.pants,.22]:
    part==='Ranger_Pauldron'?[C.metal,.22]:
    part==='Ranger_Arms'&&!name.startsWith('skin')?[C.shirt,.31]:null;
   if(!mixColor)continue;
   const source=glb.j.materials.find(x=>name===x.name||name.startsWith(x.name+'_'))?.name;
   if(!source)throw Error('Unknown Ophi texture '+name);
   jobs.push((async()=>{const mat=old.clone('Ophi-'+source+'-'+part);const release=nativePaletteEdit(old,mat,m);try{mat.albedoTexture=await paletteTexture(B,scene,glb,source,part,old.albedoTexture,isSkin?(r,g,b)=>{
  const lum=.2126*r+.7152*g+.0722*b,contrast=smooth(34,108,lum)*smooth(252,210,lum);
  const increments=[34,37,40]; // Restores source face/palm mid-tones while retaining UV color/detail.
  return [r,g,b].map((v,i)=>v+increments[i]*contrast);
 }:palette(...mixColor,part));mat.albedoColor=new B.Color3(1,1,1);release();m.material=mat;changes.push(part+':'+mixColor[0]);}catch(error){release(true);mat.dispose(false,false);throw error;}})());
 }
  for(const m of partMeshes(clothes,o,'Ranger_Pauldron'))m.setEnabled(false); // No broad plate in elf_light_armor.
 const palettes=await Promise.allSettled(jobs);
 const failed=palettes.find(x=>x.status==='rejected');if(failed)throw failed.reason;
 props.push(...await sourceCapes(B,scene,head,rig,true));
 // Swap actual material color emphasis, not source geometry, UV, or cape mount.
 const replaceCapeMap=async (tex,kind)=>{const im=new Image();im.src=nativeSharedAsset('./reference-assets/'+(kind==='outer'?'cape-navy.png':'cape-lining.png'),import.meta.url).href;await im.decode();const can=document.createElement('canvas');can.width=im.naturalWidth;can.height=im.naturalHeight;const g=can.getContext('2d');g.drawImage(im,0,0);const id=g.getImageData(0,0,can.width,can.height),D=id.data, range=tonalRange(D),target=rgbChannels(kind==='outer'?C.cape:C.capeDark);
 for(let k=0;k<D.length;k+=4){const l=.2126*D[k]+.7152*D[k+1]+.0722*D[k+2],gain=.69+.65*clamp((l-range[0])/Math.max(1,range[1]-range[0]),0,1);for(let a=0;a<3;a++)D[k+a]=clamp(target[a]*gain);}
 g.putImageData(id,0,0);
 if(kind==='outer'){
   // Edge embroidery is baked into the original cape UV; no floating decal or mesh.
   g.save();g.scale(can.width,can.height);
   g.strokeStyle='rgba(188,148,77,.83)';g.lineWidth=.005;
   for(const side of [-1,1]){
     const u=(f)=>side<0?f:1-f;
     g.beginPath();g.moveTo(u(.331),.29);g.bezierCurveTo(u(.199),.41,u(.217),.66,u(.343),.915);g.stroke();
     g.beginPath();g.moveTo(u(.341),.29);g.bezierCurveTo(u(.210),.41,u(.228),.66,u(.352),.915);g.stroke();
     for(let j=0;j<18;j++){
      const t=j/18,y=.36+t*.535,x=u(.221-.018*Math.sin(t*3.9)+.113*t**3),w=.041*Math.sin(Math.PI*t*.85)+.02;
      g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-side*w*.95,y-.026,x-side*w,y+.005);g.quadraticCurveTo(x-side*w*.7,y+.017,x,y);g.stroke();
     }
   }
   g.restore();
 }
 const revised=new B.DynamicTexture('Ophi-cape-'+kind,can,scene,true);revised.gammaSpace=true;revised.update(false);return revised;};
 const capeMaterials=new Map();for(const p of props){
   const role=p.mesh.name.includes('-Lining-')?'inner':'outer',m=p.mesh.material;
   if(role==='inner'&&!profile.figure.capeLayers)p.mesh.setEnabled(false);
   if(!capeMaterials.has(m)){capeMaterials.set(m,true);const prior=m.albedoTexture;m.albedoTexture=await replaceCapeMap(prior,role);prior.dispose();} 
 }
 // The GLB already has a real pinna. Extend those vertices, never make a second ear.
 const headMesh=head.r.meshes.find(m=>m.name==='Head'&&m.getTotalVertices?.()),eyeMesh=head.r.meshes.find(m=>m.name==='Eyes'&&m.getTotalVertices?.());
 if(!headMesh||!eyeMesh)throw Error('Ophi expects native head and eye geometry');
 const toPoints=p=>Array.from({length:p.length/3},(_,i)=>Array.from(p.slice(i*3,i*3+3)));
 const rows=verticesOf(B,headMesh),eye=boundsOf(toPoints(verticesOf(B,eyeMesh).p)),eyeLine=centerOf(eye),eyeWidth=eye.hi[0]-eye.lo[0];
 const changed=[0,0],original=rows.p.slice(), sides=[{min:[],tip:null},{min:[],tip:null}];
 for(let i=0;i<rows.p.length;i+=3){
   const [x,y,z]=original.slice(i,i+3),side=x<eyeLine[0]?-1:1,dx=Math.abs(x-eyeLine[0]),v=(y-eyeLine[1])/eyeWidth,depth=(z-eyeLine[2])/eyeWidth;
   // External ear sits just behind the eye plane and level with the upper cheek:
   // both ends of the original pinna, temple line and jaw stay bitwise unchanged.
   const w=smooth(.701,.885,dx/eyeWidth)*smooth(-.475,-.095,v)*smooth(.236,.061,v)*smooth(-1.42,-1.05,depth)*smooth(-.48,-.74,depth);
   if(w<.001)continue;
   const delta=[side*eyeWidth*.51*w,eyeWidth*.41*w,-eyeWidth*.23*w];
   rows.p.set(add([x,y,z],delta),i);
   const k=side<0?0:1;changed[k]++;sides[k].min.push(y);
   if(!sides[k].tip||w>sides[k].tip.weight)sides[k].tip={weight:w,before:[x,y,z],after:Array.from(rows.p.slice(i,i+3))};
 }
 if(changed.some(n=>n<3))throw Error('Native pinna not located from the eye line');
 setGeometry(B,headMesh,rows.p,rows.idx,true);
 const ears={method:'nativeHeadPinna',changed,sides:sides.map(s=>({rootY:Math.min(...s.min),tip:s.tip})),eyeLine,eyeWidth};
 changes.push('longHair', 'dualCape', 'pointedEars', 'elf_light_armor');
 return {props,changes,warnings:[],ears};
}

export async function createReferenceLivia(scene,progress=()=>{},{swordLead="l",reina=false,hiltTravel=0,rangerProfile=null,hidden:stageHidden=false}={}){
 const B=globalThis.BABYLON;if(!B.SceneLoader.IsPluginForExtensionAvailable('.glb'))throw Error('Babylon glTF loader 未載入');
 const look=new URLSearchParams(location.search).get('look'),design=look!=='v15'&&look!=='v16',custom=look==='v16';
 progress('下載及驗證 '+(design?'V22':'原版')+' GLB 資產');const [h,o,f,s,p,braid]=await Promise.all(['head','outfit','hair','motion','mail'].map(asset));progress('轉接共用骨架');const rig=retarget(s,h,{clearBowChamber:Boolean(rangerProfile)}),root=new B.TransformNode('Livia-V18-reference-root',scene),loaded=[];if(stageHidden){root.metadata={...(root.metadata||{}),ct2BuildRoot:true};root.setEnabled(false);}
 try{
  for(const [label,g] of [['臉部',h],['服裝',o],['頭髮',f],...(p?[['鎖子甲',p]]:[])]){progress('匯入 '+label+' GLB');try{loaded.push(await importModel(B,scene,g,root));}catch(e){throw Error('匯入 '+label+' GLB 失敗：'+e.message);}}
  const [head,clothes,hair,blouse]=loaded;
  for(const [set,g] of [[clothes,o],[hair,f],...(p?[[blouse,p]]:[])]){const names=g.j.skins[0].joints.map(i=>g.j.nodes[i].name),base=h.j.skins[0].joints.map(i=>h.j.nodes[i].name);if(names.length!==base.length||names.some((n,i)=>n!==base[i]))throw Error('服裝骨架順序不相容');
   for(let k=0;k<names.length;k++){const a=h.j.nodes[h.j.skins[0].joints[k]],b=g.j.nodes[g.j.skins[0].joints[k]];for(const [key,fallback] of [['translation',Z],['rotation',I],['scale',[1,1,1]]])if((a[key]||fallback).some((v,i)=>Math.abs(v-(key==='rotation'&&(a[key]||fallback).reduce((q,z,i)=>q+z*(b[key]||fallback)[i],0)<0?-1:1)*(b[key]||fallback)[i])>1e-5))throw Error('服裝綁定姿勢不同 '+names[k]);}}
  for(const set of loaded){for(const i of rig.ids){const name=h.j.nodes[i].name;if(!set.map.has(name))throw Error('Babylon missing linked joint '+name);}for(const m of set.r.meshes){m.isPickable=false;m.alwaysSelectAsActiveMesh=true;}}
  const hidden=new Set(['Ranger_Hood','Hair_SimpleParted','Hair_Buzzed','Hair_BuzzedFemale','Hair_Buns','Hair_Beard']);for(const m of [...clothes.r.meshes,...hair.r.meshes])if([...hidden].some(n=>m.name===n||m.name.startsWith(n+'_primitive')))m.setEnabled(false);
  let appearance={changes:[],warnings:[],props:[]};
  if(rangerProfile?.character==='leon'){
   const C=rangerProfile.figure.colors;
   for(const m of hair.r.meshes)if(m.getTotalVertices?.())m.setEnabled(/^Hair_(SimpleParted|Buzzed(?:$|_primitive))/.test(m.name));
   const all=await sourceCapes(B,scene,head,rig,true), props=all.filter(q=>q.mesh.name.endsWith('-long'));
   for(const q of all.filter(q=>!props.includes(q)))q.mesh.dispose(false,false);
   const metal=new B.PBRMaterial('Leon silver chest and shoulder armor',scene);metal.albedoColor=B.Color3.FromHexString(C.armor).toLinearSpace();metal.metallic=.57;metal.roughness=.44;
   const leather=new B.PBRMaterial('Leon charcoal leather and trousers',scene);leather.albedoColor=B.Color3.FromHexString(C.pants).toLinearSpace();leather.metallic=.02;leather.roughness=.88;
   const hairM=new B.PBRMaterial('Leon brown hair',scene);hairM.albedoColor=B.Color3.FromHexString(C.hair).toLinearSpace();hairM.roughness=.78;
   const color=(set,n,m)=>{for(const x of set.r.meshes.filter(x=>x.getTotalVertices?.()>0&&n.test(x.name)))x.material=m;};
   color(hair,/^Hair_/,hairM);
   for(const mesh of blouse.r.meshes){if(!mesh.getTotalVertices?.()||!mesh.material?.albedoTexture)continue;mesh.material.albedoColor=B.Color3.FromHexString('#b0b3b2').toLinearSpace();mesh.material.roughness=.70;}color(clothes,/^Ranger_(Body|Pauldron|Bracers|Feet)/,metal);color(clothes,/^Ranger_(Legs|Arms)/,leather);
   for(const q of props){q.mesh.material.albedoColor=B.Color3.FromHexString(C.cape).toLinearSpace();q.mesh.material.metallic=0;}
   // Keep the existing skinned upper cuirass, contrasting with the authored hauberk underlay and dark cloak.
   appearance={props,changes:['native male ranger cuirass, Grab3D chainmail underlay, KayKit cloak'],warnings:[]};
  }else if(design&&rangerProfile){appearance=await designElvenRanger(B,scene,loaded,[h,o,f,p],rig,rangerProfile);}
  else if(design){progress('原始網格裁切、蓬袖、束腰、長辮及雙層披風');appearance=await designAppearance(B,scene,loaded,[h,o,f,p],rig,braid);}
  else if(custom){progress('V16 試驗材質');appearance=await customizeAppearance(B,scene,loaded,[h,o,f]);appearance.props=[];}
  else for(const m of hair.r.meshes){if(m.name==='Hair_Long'&&m.material?.albedoColor)m.material.albedoColor=new B.Color3(.72,.43,.26);}
  progress('掛載既有武器及箭袋');let props,contact;try{const weapons=await accessories(B,scene,root,head,rig,custom||design,design,swordLead,hiltTravel);contact=weapons.contact;props=[...appearance.props,...weapons];}catch(e){throw Error('掛載配件失敗：'+e.message);}let cape=true,lastGripReport=null,lastBowNock=null;
 

 if(rangerProfile){for(const p of props.filter(p=>p.bow)){
   const base=p.mesh.material;p.mesh.material=base.clone('Ophi-'+p.mesh.name+'-'+p.sourceMaterial);
   const release=nativePaletteEdit(base,p.mesh.material,p.mesh);
   const isString=Boolean(p.updateString),target=isString?rangerProfile.figure.colors.bowString:p.sourceMaterial==='gold'?rangerProfile.figure.colors.metal:rangerProfile.figure.colors.bow;
   if(isString)p.mesh.material.diffuseTexture=null;
   p.mesh.material.diffuseColor=B.Color3.FromHexString(target);
   if(!isString){
    p.mesh.material.diffuseTexture=null;
    p.mesh.material.specularPower=38;
    p.mesh.material.specularColor=B.Color3.FromHexString(rangerProfile.figure.colors.metal).scale(.24);
   }
   release();
 }}
 if(reina)reinaTestOutfit(B,scene,head,clothes,o,rig,props,loaded);
 const bodyFit=fitBody(B,loaded,rig);
 for(const piece of props.filter(p=>p.reinaArmor)){
  const v=piece.mesh.getVerticesData(B.VertexBuffer.PositionKind),pts=Array.from({length:v.length/3},(_,i)=>Array.from(v.slice(i*3,i*3+3)));
  bodyFit.boxes.push({name:piece.mesh.name,joint:piece.joint,...boundsOf(pts)});
 }
 const attachments=design?createAttachmentSystem(B,scene,head,loaded,rig,props,props.find(p=>p.profile),bodyFit,swordLead,!rangerProfile):null;
 const bladePoints=groupGeometry(B,props.filter(p=>p.drawn&&/^(?:steel|darksteel)$/.test(p.sourceMaterial)));
 const blade=rigidProfile(bladePoints,[0,0,1]);
  function sample(name,t,stepSeconds){const {out,world,bowNock,gripReport}=rig.sample(name,t);lastGripReport=gripReport||null;lastBowNock=bowNock;for(const set of loaded)for(const i of rig.ids){const n=set.map.get(h.j.nodes[i].name),l=out[i];n.position.set(...l.p);n.rotationQuaternion??=new B.Quaternion();n.rotationQuaternion.set(...l.q);}const weapon=MOTION_PREVIEWS[name]?.weapon||'bow';for(const p of props){p.mesh.setEnabled(rangerProfile&&(p.scabbard||p.drawn||(rangerProfile.character==='leon'&&(p.quiver||p.bow)))?false:p.cloak?cape:p.drawn?weapon==='sword':p.bow?weapon==='bow':p.sheathed?weapon!=='sword':true);if(p.updateString&&weapon==='bow')p.updateString(bowNock);}attachments?.update(world,weapon==='sword'?'Slash':name,stepSeconds);}
  function setOutfit(v){cape=v!=='scout';for(const p of props)if(p.cloak)p.mesh.setEnabled(cape);}
  sample('Idle',0);const model=design?'V23 披風外側箭袋／固定髮辮':custom?'V16 莉維亞設計配色':'V15 Quaternius 65-joint reference mesh';
  return {root,bodyFit,contact,blade,bladePoints,props,rig,loaded,bowNock:()=>lastBowNock,clips:rig.clips,sample,setOutfit,attachments,gripReport:()=>lastGripReport,motionSource:model,stats:{ears:appearance.ears||null,joints:rig.ids.length,mapped:rig.mapped,triangles:[...loaded.flatMap(set=>set.r.meshes),...props.map(p=>p.mesh)].filter(m=>actorPartEnabled(m)&&m.getTotalIndices).reduce((sum,m)=>sum+m.getTotalIndices()/3,0),source:'CC0',appearance:{changes:appearance.changes,warnings:appearance.warnings}},skeleton:head.r.skeletons[0]};
 }catch(e){for(const set of loaded){for(const a of set.r.animationGroups||[])a.dispose();for(const s of set.r.skeletons||[])s.dispose();}root.dispose(false,true);throw e;}}
// Export pure geometry functions for the isolated regression tests.
export const V18DesignTest=Object.freeze({designPixel,subdivideCape,fitBraid,trimAtWaist});
export const V19SocketTest=Object.freeze({boundsOf,boxDistance,segmentHitsBox,segmentScore,pushOutside,rigidProfile,profileScore,solveMount,solveBraid,braidProfile,deformBraid,fitBody,calibratedPixel,tonalRange,DESIGN_RGB,toWorld,toLocal,prepareCape,solveCape,measuredMountShift});

export const V20Test=Object.freeze({capeFaceIndices,collectBeltSurface,skinContact,selectSheathContact,solvePinnedSheath,solveBraid,calibratedPixel,DESIGN_RGB});

export const V21Test=Object.freeze({quiverSection,fitQuiverContact,solvePinnedQuiver,sheathEnds,solvePinnedSheath,selectSheathContact,solveBraid,rearRayExit,skinContact,toWorld,toLocal,rigidProfile,profileBoxes,boxDistance,deformBraid});

export const V22Test=Object.freeze({fixedSheathPose,smoothBraidPose,tuckCapeVertex,capeEdgeSpan,BRAID_MOTION});

export const V23Test=Object.freeze({projectedFaces,overlapDepth,capeLayerOffset,capeSurfaceFaces,mountOutsideCape,freezeBraid,frozenBraidPose,v22InitialSheathBoxes});
