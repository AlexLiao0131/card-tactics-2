import {getSceneGraphicsProfile} from "../../../../js/graphics-profile.js";
import {ownNativeMaterial} from '../native-resource-lifetime.mjs';
import {VISUALS} from './visual-database.js';
const scale=(a,s)=>a.map(v=>v*s),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),len=a=>Math.hypot(...a),unit=a=>scale(a,1/Math.max(1e-9,len(a))),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],inv=q=>[-q[0],-q[1],-q[2],q[3]],mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
const rgb=(B,c)=>B.Color3.FromHexString(c);
export function createColin(B,scene,r,src,target,{C,makeRetarget,fk,rest,hierarchy,battleClip=null,battleVfx=true,battleGait=null}){
 const def=VISUALS.characters.colin_default.battle.figure,c=def.colors,v=(a)=>new B.Vector3(...a);
 const clip=battleClip??(src.j.animations.length===1?src.j.animations[0].name:(new URLSearchParams(location.search).has('hammer')?'Melee_1H_Attack_Chop':'Melee_Block_Attack')),motion=makeRetarget(src,target,clip),ids=motion.ids,tn=motion.tn,tw=motion.tw;
 const shieldWhenStriking=clip==='Melee_1H_Attack_Chop'?makeRetarget(src,target,'Melee_Block_Attack'):null;
 const groundIds=ids.filter(i=>/^(pelvis|(thigh|calf|foot|ball)_[lr])$/.test(target.j.nodes[i].name));
 const shieldArmIds=ids.filter(i=>/^(clavicle|upperarm|lowerarm|hand)_l$/.test(target.j.nodes[i].name));
 
 const rigRoot=r.loaded[0].map.get('pelvis'), skinParent=rigRoot;
 const pos=n=>r.loaded[0].map.get(n), joint=n=>tw[tn.get(n)];
 const root=r.root, nodes=[];
 function mat(n,col,m=.25,rough=.5){const x=new B.PBRMaterial('colin-'+n,scene);ownNativeMaterial(root,scene,x);x.albedoColor=rgb(B,col);x.metallic=m;x.roughness=rough;return x;}
 const steel=mat('forged-steel',c.metal,.46,.42),shadow=mat('steel-edge',c.steelDark,.45,.59),ivory=mat('ivory-border',c.accent,.28,.59),gold=mat('aged-gold',c.gold,.40,.47),green=mat('forest-lacquer',c.cape,.13,.52),darkgreen=mat('cloth',c.tabard,.04,.92),leather=mat('leather',c.leatherDark,.05,.94),hair=mat('sandy-hair',c.hair,.04,.69),skin=mat('skin',c.skin,.0,.79),innerEar=mat('ear-ridge','#c08f79',.0,.83);
 const mail=mat('mail',c.chainmail,.31,.77);
 const dt=new B.DynamicTexture('mail-link-pattern',{width:128,height:128},scene);const ctx=dt.getContext();ctx.fillStyle='#4a4946';ctx.fillRect(0,0,128,128);
 for(let y=-8;y<144;y+=12)for(let x=-8;x<144;x+=16){ctx.beginPath();ctx.ellipse(x+((y+8)%24?8:0),y,5.9,4.1,.20,0,Math.PI*2);ctx.lineWidth=2.4;ctx.strokeStyle='#888880';ctx.stroke();ctx.lineWidth=1;ctx.strokeStyle='#b3b2a6';ctx.stroke();}
 dt.update();dt.uScale=8;dt.vScale=8;mail.albedoTexture=dt;
 
 function box(n,dim,p,material,parent=null){const m=B.MeshBuilder.CreateBox(n,{width:dim[0],height:dim[1],depth:dim[2]},scene);m.parent=parent;m.position=v(p);m.material=material;nodes.push(m);return m;}
 function ell(n,d,p,material,parent=null,seg=12){const m=B.MeshBuilder.CreateSphere(n,{diameter:1,segments:seg},scene);m.parent=parent;m.scaling=v(d);m.position=v(p);m.material=material;nodes.push(m);return m;}
 function cyl(n,d,L,p,material,parent=null,theta=0){const m=B.MeshBuilder.CreateCylinder(n,{height:L,diameter:d,tessellation:10},scene);m.parent=parent;m.position=v(p);m.rotation.z=theta;m.material=material;nodes.push(m);return m;}
 const aLeft=C.handBindFrame(tn,tw,'l'),aRight=C.handBindFrame(tn,tw,'r');
 for(const [side,hand] of [['l',aLeft],['r',aRight]]){
  const curl=scale(unit(cross(hand.up,hand.forward)),side==='r'?1:-1);
  hand.grip=add(add(hand.grip,scale(hand.forward,.039)),scale(curl,.018));
 }
 const bind=rest(target.j),fingerCorrections=[];
 for(const side of ['l','r']){
  const hand=side==='l'?aLeft:aRight,axisW=scale(rot(joint('hand_'+side).q,hand.up),side==='r'?1:-1);
  for(const finger of ['index','middle','ring','pinky']) for(let k=1;k<=3;k++){
    const n=finger+'_0'+k+'_'+side,j=tn.get(n);if(j==null)continue;
    const a=(k===1?47:k===2?69:40)*Math.PI/360,axis=rot(inv(tw[j].q),axisW);
    fingerCorrections.push([j,mul(bind[j].q,[...scale(axis,Math.sin(a)),Math.cos(a)])]);
  }
 }
 for(const p of r.props){
  const m=p.mesh,n=m.name;
  if(p.drawn||p.scabbard||p.bow||p.quiver||p.profile)m.setEnabled(false);
  if(p.cloak){m.material=darkgreen;} if(m.name.includes('V18-Cape')&&m.material===darkgreen)m.material=darkgreen;
  if(n.includes('-Knee-')||n.includes('test-pauldron'))m.material=steel;
 }
 const ml=r.loaded.flatMap(x=>x.r.meshes).filter(m=>m.getTotalVertices?.()>0);
 skin.albedoColor=skin.albedoColor.toLinearSpace(); innerEar.albedoColor=innerEar.albedoColor.toLinearSpace();
 let matchedSkin=0;
 for(const m of ml){
  if(/^Head(?:_primitive\d+)?$/.test(m.name)){m.material=skin;matchedSkin++;}
  if(/^Hair_/.test(m.name)){m.setEnabled(/^Hair_(SimpleParted|Buzzed(?:$|_primitive))/.test(m.name));m.material=hair;}
  if(/^Peasant_Arms/.test(m.name)){m.setEnabled(false);}
  if(/^Peasant_Body/.test(m.name))m.material=mail;
  if(/^Ranger_Arms/.test(m.name)&&m.material?.albedoColor&&m.name.includes('primitive0'))m.material=shadow;
  if(/^Ranger_Bracers|^Ranger_Feet/.test(m.name))m.material=steel;
  if(/^Ranger_Body/.test(m.name)&&!/^Ranger_Body_primitive/.test(m.name))m.material=mail;
  if(/^Ranger_Pauldron/.test(m.name))m.material=steel;
 }
 if(!matchedSkin)throw Error('Male Head mesh missing');
 const handAnchor=(n,offset)=>{const o=new B.TransformNode(n+'-gearAnchor',scene);o.parent=pos(n);o.position=v(offset);return o;};
 const shield=new B.TransformNode('colin-tower-shield',scene),hammer=handAnchor('hand_r',aRight.grip);
 if(battleGait)shield.parent=root;
 const shieldGuard=new B.TransformNode('colin-shield-plate-standoff',scene);shieldGuard.parent=shield;shieldGuard.position.z=Number(new URLSearchParams(location.search).get('gap')||.081);
 const hit=new B.TransformNode('shield-hit-socket',scene);hit.parent=shieldGuard;hit.position=v([0,.015,.15]);
 // Original main silhouette, in hand-relative units; the body is tapered down to the point.
 const shape=[[-.23,.84],[-.40,.70],[-.38,.37],[-.28,-.18],[0,-.55],[.28,-.18],[.38,.37],[.40,.70],[.23,.84],[0,.96]].map(([x,y])=>[x*.87,y*.84-.235]);
 function plate(n,outline,z0,z1,m){
  const ps=[...outline.flatMap(([x,y])=>[x,y,z0]),...outline.flatMap(([x,y])=>[x,y,z1])],is=[],N=outline.length;
  for(let i=1;i<N-1;i++)is.push(0,i+1,i,N,N+i,N+i+1);
  for(let i=0;i<N;i++){let j=(i+1)%N;is.push(i,j,N+i,N+i,j,N+j);}
  const ns=[],mesh=new B.Mesh(n,scene),d=new B.VertexData();B.VertexData.ComputeNormals(ps,is,ns);d.positions=ps;d.indices=is;d.normals=ns;d.applyToMesh(mesh);mesh.parent=shieldGuard;mesh.material=m;m.backFaceCulling=false;nodes.push(mesh);return mesh;
 }
 const shMesh=plate('tower-shield-steel',shape,.047,.096,steel);
 const inset=shape.map(([x,y])=>[x*.88,y*.92+.006]);plate('tower-shield-forest-field',inset,.095,.109,green);
 const rib=box('shield-rib',[.018,1.02,.022],[0,-.058,.127],gold,shieldGuard);
 const mobileOrnaments=Boolean(battleGait)&&getSceneGraphicsProfile(scene).id==='performance';
 for(const sign of [-1,1])for(let i=0;i<4;i++){
   let y=-.22+i*.148,leaf=ell('shield-laurel', [.16,.033,.018],[sign*.118,y,.125],gold,shieldGuard,mobileOrnaments?3:5);
   leaf.rotation.z=sign*.67;
 }
 ell('shield-boss',[.132,.132,.060],[0,.06,.134],steel,shieldGuard);
 const grip=cyl('shield-handgrip',.053,.17,[0,0,0],leather,shield);
 for(const yy of [-.081,.081])box('shield-handle-return',[.08,.028,.08+shieldGuard.position.z],[0,yy,.033+shieldGuard.position.z/2],shadow,shield);
 const shieldSocket=new B.TransformNode('shield-handle-grip-socket',scene);shieldSocket.parent=shield;
 const hammerSocket=new B.TransformNode('hammer-shaft-grip-socket',scene);hammerSocket.parent=hammer;
 function anchorPlate(n,label,offset,outline,depth,material,crest=0){
  const anchor=new B.TransformNode(label+'-mount',scene),w=joint(n);
  anchor.parent=pos(n);anchor.position=v(rot(inv(w.q),offset));anchor.rotationQuaternion=new B.Quaternion(...inv(w.q));
  const pts=[...outline.map(([x,y])=>[x,y,.012]),...outline.map(([x,y])=>[x,y,-depth]),[0,0,crest]];
  const N=outline.length,idx=[];
  for(let i=0;i<N;i++){const j=(i+1)%N;idx.push(2*N,j,i,i,j,N+i,j,N+j,N+i);if(i>0&&i<N-1)idx.push(N,N+i,N+i+1);}
  const normals=[],d=new B.VertexData(),m=new B.Mesh(label,scene);d.positions=pts.flat();d.indices=idx;B.VertexData.ComputeNormals(d.positions,idx,normals);d.normals=normals;d.applyToMesh(m);m.material=material;m.material.backFaceCulling=false;m.parent=anchor;return anchor;
 }
 function jointDetached(n,label,p,dim,m){
  const q=joint(n),anchor=pos(n),mesh=ell(label,dim,rot(inv(q.q),sub(p,q.p)),m,anchor);
  mesh.rotationQuaternion=new B.Quaternion(...inv(q.q));return mesh;
 }
 const chest=joint('spine_03');
 const capeParent=new B.TransformNode('male-cape-mount',scene);
 capeParent.parent=pos('spine_03');capeParent.position=v(rot(inv(chest.q),[0,0,-.135]));capeParent.rotationQuaternion=new B.Quaternion(...inv(chest.q));
 const cape=new B.Mesh('colin-male-cape',scene),capeData=new B.VertexData(),capeRows=15,capeCols=11;
 const capeOption=new URLSearchParams(location.search),capeTop=Number(capeOption.get('capeTop')||.173),capeOut=Number(capeOption.get('capeOut')||.465),capeZ=Number(capeOption.get('capeZ')||.183);
 capeParent.position.set(...rot(inv(chest.q),[0,0,-capeZ]));
 const cp=[],cn=[],ci=[],cuv=[];
 for(let i=0;i<capeRows;i++)for(let j=0;j<capeCols;j++){
  const f=i/(capeRows-1),x=j/(capeCols-1)*2-1,curv=Math.cos(x*Math.PI*2);cuv.push(j/(capeCols-1),1-f);
  cp.push(x*(capeTop+.177*f),.148-.98*f+.025*Math.pow(Math.abs(x),2)*f,-.013-capeOut*f-.07*(1-x*x)+f*.025*curv);
  if(i&&j){const a=i*capeCols+j,b=a-1,c=a-capeCols,d=c-1;ci.push(a,b,c,b,d,c);}
 }
 B.VertexData.ComputeNormals(cp,ci,cn);capeData.positions=cp;capeData.indices=ci;capeData.normals=cn;capeData.uvs=cuv;capeData.applyToMesh(cape);cape.parent=capeParent;
 const cloakMat=mat('pine-weave','#c6c9b4',.02,.91);
 const woven=new B.DynamicTexture('pine-weave', {width:192,height:320},scene),canvas=woven.getContext(),gd=canvas.createLinearGradient(0,0,192,0);
 gd.addColorStop(0,'#1d322a');gd.addColorStop(.18,'#456048');gd.addColorStop(.29,'#2a3a2f');gd.addColorStop(.5,'#4b6f4b');gd.addColorStop(.73,'#263b30');gd.addColorStop(.85,'#4c654b');gd.addColorStop(1,'#1c322e');canvas.fillStyle=gd;canvas.fillRect(0,0,192,320);
 for(let k=0;k<320;k+=3){canvas.strokeStyle=k%2?'#ffffff16':'#15231c30';canvas.beginPath();canvas.moveTo(0,k);canvas.lineTo(192,k);canvas.stroke();}
 canvas.strokeStyle='#9a9670';canvas.lineWidth=2;canvas.strokeRect(7,7,178,304);canvas.lineWidth=.8;canvas.strokeRect(12,12,168,294);
 woven.update();cloakMat.albedoTexture=woven;cape.material=cloakMat;cape.material.backFaceCulling=false;r.props.push({mesh:cape,cloak:true});
 
 for(const sign of [-1,1]){
  const ear=anchorPlate('Head','colin-elf-ear',[sign*.078,.092,.019],[[sign*-.009,-.03],[sign*.016,-.039],[sign*.041,-.011],[sign*.087,.072],[sign*.028,.041],[sign*.004,.025]],.024,skin,.019);
  anchorPlate('Head','colin-ear-inlay',[sign*.092,.092,.036],[[sign*-.006,-.016],[sign*.02,-.009],[sign*.054,.052],[sign*.008,.024]],.007,innerEar,.004);
 }
 // Hammer is bound to measured right palm. Keep a straight haft through its grip.
 const ht=new B.TransformNode('hammer-shaft-axis',scene);ht.parent=hammer;
 const Y=v([0,1,0]),axis=v(aRight.up);ht.rotationQuaternion=B.Quaternion.Identity();
 const wR0=motion.sample(0).world[tn.get('hand_r')],dR0=rot(wR0.q,aRight.up),faceUp=dot(dR0,[0,.58,1])>=0?1:-1;
 B.Quaternion.FromUnitVectorsToRef(Y,axis.scale(faceUp),ht.rotationQuaternion);
 cyl('hammer-haft',.056,.64,[0,.145,0],leather,ht);
 const hammerHead=box('hammer-head',[.18,.17,.29],[0,.439,0],steel,ht);
 box('hammer-impact-steel',[.179,.164,.019],[0,.439,.147],shadow,ht);
 box('hammer-back-bevel',[.151,.129,.046],[0,.439,-.143],steel,ht);
 for(const side of [-1,1]){
  box('hammer-side-captured',[.014,.112,.196],[.097*side,.439,-.012],green,ht);
  box('hammer-engraved-crest',[.02,.09,.04],[.107*side,.439,-.012],gold,ht);
 }
 cyl('hammer-neck-ring',.087,.05,[0,.337,0],gold,ht);
 cyl('hammer-pommel-ring',.082,.037,[0,-.174,0],gold,ht);
 const sparks=[]; const em=new B.StandardMaterial('shield-spark',scene);ownNativeMaterial(root,scene,em);em.emissiveColor=new B.Color3(.88,.70,.36);em.diffuseColor=em.emissiveColor;
 for(let i=0;battleVfx&&i<11;i++){const m=ell('shield-impact-chip',[.016,.016,.051],[0,0,0],em);sparks.push(m);}
 const halo=battleVfx?B.MeshBuilder.CreateTorus('shield-impact-ring',{diameter:.35,thickness:.022,tessellation:48},scene):null;if(halo){halo.rotation.x=Math.PI/2;halo.material=em;}
 const f=v(aLeft.grip);
 const mobilityClips=Object.freeze(Object.fromEntries(['ShieldBoat','ShieldSnowSled','ShieldIceSled','ShieldBoardReady','ShieldStepAssist'].map(name=>[name,{duration:1}])));
 const pivot=(out,bone,axis,angle)=>{
   const i=tn.get(bone);if(i==null)return;
   const local=rot(inv(tw[i].q),axis);
   const f=Math.sin(angle*.5),offset=[...scale(local,f),Math.cos(angle*.5)];
   out[i]={...out[i],q:mul(out[i].q,offset)};
 };
 const xAxis=[1,0,0],zAxis=[0,0,1];
 function setShieldStepHand(out,plateY,phase){
   const upper=tn.get('upperarm_l'),fore=tn.get('lowerarm_l'),hand=tn.get('hand_l');
   if([upper,fore,hand].some(i=>i==null)||!Number.isFinite(plateY))return;
   const u=fk(out,motion.th),a=u[upper].p,b=u[fore].p,c=u[hand].p;
   const grip=rot(u[hand].q,aLeft.grip),rise=phase<.5?phase*2:(1-phase)*2;
   const weight=Math.min(1,rise*1.6)**2;
   const liftX=0, liftZ=.21;
   const height=plateY-shieldGuard.position.z-.143;
   const wanted=sub([liftX,height,liftZ],grip),request=add(c,scale(sub(wanted,c),weight));
   const l1=len(sub(b,a)),l2=len(sub(c,b)),ray=sub(request,a),direction=unit(ray);
   if(l1<.02||l2<.02||len(ray)<.02)return;
   const d=Math.min(l1+l2-.002,Math.max(Math.abs(l1-l2)+.002,len(ray)));
   const end=add(a,scale(direction,d)),projection=sub(b,a);
   let bend=sub(projection,scale(direction,dot(projection,direction)));
   if(len(bend)<.01)bend=cross(direction,[0,0,1]);
   if(len(bend)<.01)bend=cross(direction,[0,1,0]);
   const along=(l1*l1+d*d-l2*l2)/(2*d),heightBend=Math.sqrt(Math.max(0,l1*l1-along*along));
   const elbow=add(add(a,scale(direction,along)),scale(unit(bend),heightBend));
   const aim=(from,to)=>{const q=B.Quaternion.Identity();B.Quaternion.FromUnitVectorsToRef(v(unit(from)),v(unit(to)),q);return q.asArray();};
   const rotate=(i,world,w)=>{const q=w[motion.th.parents[i]]?.q??[0,0,0,1];out[i]={...out[i],q:mul(inv(q),mul(world,w[i].q))};};
   rotate(upper,aim(sub(b,a),sub(elbow,a)),u);
   const articulated=fk(out,motion.th);
   rotate(fore,aim(sub(articulated[hand].p,articulated[fore].p),sub(end,articulated[fore].p)),articulated);
   const w=fk(out,motion.th);
   out[hand]={...out[hand],q:mul(inv(w[fore].q),u[hand].q)};
 }
 function sample(t,groundClip=null,context=null){
   const mobility=Boolean(battleGait&&mobilityClips[groundClip]),assist=groundClip==='ShieldStepAssist';
   const grounded=Boolean(mobility||groundClip&&battleGait?.clips[groundClip]);
   const poseT=grounded?0:t;
   const {out}=motion.sample(poseT*motion.duration);
   if(grounded){
    const base=mobility?'Idle':groundClip;
    const walk=battleGait.sample(base,mobility?0:t*battleGait.clips[base].duration).out;
    for(const i of groundIds)out[i]=walk[i];
   }
   if(shieldWhenStriking){
    const guard=shieldWhenStriking.sample(shieldWhenStriking.duration*.38);
    // Chamber and swing the hammer with the guard's left arm pose against the actual chest.
    for(const i of shieldArmIds)out[i].q=guard.out[i].q;
   }
 
   const stroke=Math.sin(2*Math.PI*t),pulse=Math.sin(Math.PI*t)**2;
   if(mobility){
    const boat=groundClip==='ShieldBoat',snow=groundClip==='ShieldSnowSled';
    const crouch=assist?.07+.42*pulse:boat?.17+.027*stroke:snow?.24:.20;
    const i=tn.get('pelvis');
    out[i]={...out[i],p:add(out[i].p,[0,-crouch,assist?-.022:.055])};
    for(const side of ['l','r']){
     const lean=assist?.36+.57*pulse:boat?.30:snow?.58:.45;
     pivot(out,'thigh_'+side,xAxis,-lean-(side==='l'?.09:0));
     pivot(out,'calf_'+side,xAxis,lean*1.52);
     pivot(out,'foot_'+side,xAxis,-lean*.52);
    }
    pivot(out,'spine_01',xAxis,assist?-.16*pulse:.15+.09*stroke);
    pivot(out,'spine_03',zAxis,assist?-.11*pulse:stroke*(boat?.12:.08));
    pivot(out,'upperarm_r',xAxis,boat?.41+.36*stroke:.12+.09*stroke);
    pivot(out,'lowerarm_r',xAxis,boat?-.22-.18*stroke:-.10);
    pivot(out,'upperarm_l',xAxis,assist?-.31-.48*pulse:.33);
    pivot(out,'upperarm_l',zAxis,assist?.15:-.19);
    pivot(out,'lowerarm_l',xAxis,assist?-.27*pulse:-.22);
   }
   if(assist)setShieldStepHand(out,context?.supportHeight,t);
   for(const [i,q] of fingerCorrections)out[i].q=q;
   const world=fk(out,motion.th);
   for(const {map} of (r.poseSets??r.loaded))for(const i of ids){
    const n=map.get(target.j.nodes[i].name),j=out[i];n.position.set(...j.p);n.rotationQuaternion??=B.Quaternion.Identity();n.rotationQuaternion.set(...j.q);
   }
   r.attachments.update(world,'Slash',0);
   for(const p of r.props)if(p.drawn||p.scabbard||p.bow||p.quiver||p.profile)p.mesh.setEnabled(false);
   const jRt=pos('hand_r');jRt.computeWorldMatrix(true);
   // Keep the striking plate normal on the opponent-facing side of the shaft;
   // axial twist does not move the shaft from the grip.
   const wristMatrix=jRt.getWorldMatrix(),wristInv=wristMatrix.clone().invert();
   root.computeWorldMatrix(true);
   const forward=battleGait?B.Vector3.TransformNormal(B.Axis.Z,root.getWorldMatrix()).normalize():B.Axis.Z;
   const localOpponent=B.Vector3.TransformNormal(forward,wristInv).normalize(),
         yv=axis.scale(faceUp).normalize(),zv=localOpponent.subtract(yv.scale(B.Vector3.Dot(localOpponent,yv))).normalize(),
         xv=B.Vector3.Cross(yv,zv).normalize();
   if(zv.lengthSquared()>.8)B.Quaternion.RotationQuaternionFromAxisToRef(xv,yv,zv,ht.rotationQuaternion);
   ht.computeWorldMatrix(true);
   const L=pos('hand_l');L.computeWorldMatrix(true);
   const leftPoint=B.Vector3.TransformCoordinates(f,L.getWorldMatrix());
   const upper=pos('upperarm_l').getAbsolutePosition();
   const n=pos('spine_03');n.computeWorldMatrix(true);
   // Choose shield face facing the opponent, independent from the flexion of the wrist.
   const inverse=battleGait?root.getWorldMatrix().clone().invert():null;
   shield.position.copyFrom(inverse?B.Vector3.TransformCoordinates(leftPoint,inverse):leftPoint);
   const shift=leftPoint.subtract(upper);
   const delta=inverse?B.Vector3.TransformNormal(shift,inverse):shift;
   const yaw=Math.atan2(delta.x,Math.max(.21,Math.abs(delta.z)))*.35;
   shield.rotationQuaternion=B.Quaternion.RotationYawPitchRoll(yaw, -.075+.13*Math.sin(poseT*Math.PI),-.09);
   if(mobility){
    const boat=groundClip==='ShieldBoat';
    if(!assist){
     // Vehicle is the shield itself; its face follows the boot midpoint.
     const left=world[tn.get('foot_l')].p,right=world[tn.get('foot_r')].p;
     shield.position.set((left[0]+right[0])*.5,Math.min(left[1],right[1])-(shieldGuard.position.z+.14), (left[2]+right[2])*.5+.04);
    }
    shield.rotationQuaternion=B.Quaternion.RotationYawPitchRoll(assist?yaw:0,-Math.PI*.5+(assist?.16*(1-pulse):boat?.028*stroke:.042*stroke),assist?0:.03*stroke);
   }
   shield.computeWorldMatrix(true);hit.computeWorldMatrix(true);hammerSocket.computeWorldMatrix(true);
   const j=pos('hand_r');j.computeWorldMatrix(true);const palmR=B.Vector3.TransformCoordinates(v(aRight.grip),j.getWorldMatrix());
   const palmL=leftPoint;
   const hammerMode=clip==='Melee_1H_Attack_Chop',hitP=hammerMode?nodes.find(n=>n.name==='hammer-head').getAbsolutePosition():hit.getAbsolutePosition(),w=battleVfx&&t>(hammerMode?.54:.36)&&t<(hammerMode?.73:.60),u=(t-(hammerMode?.54:.36))/(hammerMode?.19:.24);
   for(let i=0;i<sparks.length;i++){const a=i*2.399963;const m=sparks[i];m.setEnabled(w);if(w){m.position=hitP.add(new B.Vector3(Math.cos(a)*u*.49,Math.sin(a)*u*.47,u*.26));m.rotation.set(.42,i*.62,a);}}
   halo?.setEnabled(w);if(w&&halo){halo.position=hitP.add(new B.Vector3(0,0,.02+u*.17));halo.scaling.setAll(.7+u*2.0);}
   return {strikeFaceTowardOpponent:B.Vector3.Dot(B.Vector3.TransformNormal(new B.Vector3(0,0,1),ht.getWorldMatrix()).normalize(),forward),leftGrip:B.Vector3.Distance(shieldSocket.getAbsolutePosition(),palmL),rightGrip:B.Vector3.Distance(hammerSocket.getAbsolutePosition(),palmR),left:palmL.asArray(),right:palmR.asArray(),shield:shield.getWorldMatrix().toArray(),activeFx:w};
 }
 return {sample,mobilityClips,supportPoint:()=>B.Vector3.TransformCoordinates(v([0,0,shieldGuard.position.z+.143]),shield.computeWorldMatrix(true)),info:{name:'Colin / 寇林',clip,duration:motion.duration,rig:ids.length,mapped:motion.mapped,profile:'colin_default',mesh:'The Lost Storm / male Quaternius rig + Grab3D CC0 chainmail',gear:['colin_war_hammer','colin_full_body_shield'],state:'isolated-preview'},shMesh,nodes};
}
