import test from 'node:test';
import assert from 'node:assert/strict';
import {MOTION_PREVIEWS,authoredPose,authoredArmVector,handBindFrame,measurePreviewBow,bowSocketPoint,measurePreviewSword,swordSocketPoint} from './reference-model.js';
// Actual GLB bind transform + Idle_Loop first-frame retarget subset (7 decimals).
// woman.glb eeab0d9c5687d33438ff32807d7c5f830bd636e1
// humanoid.glb df5899e6b28f427b3f08968ba33e68ef7a568f62
// All articulated arm/leg bones and palm knuckle roots are included; mesh data excluded.
const rows=[
['Armature',null,[0,0,0],[0,0,0,1],[0,0,0,1]],
['root','Armature',[0,0,0],[-.7071068,0,0,.7071068],[-.7071068,0,0,.7071068]],
['pelvis','root',[0,.0457,.9318],[.7879696,0,0,.6157142],[.7533033,-.0879882,-.0756137,.6473599],[.0054045,.0826939,.8916212]],
['spine_01','pelvis',[0,.1265551,0],[-.0639316,.0000499,-.0000032,.9979543],[-.0606418,.0000499,-.000003,.9981596]],
['spine_02','spine_01',[0,.1103449,0],[-.0557286,-.0000499,-.0000028,.998446],[-.0309842,.0000644,.0001236,.9995199]],
['spine_03','spine_02',[0,.1264015,0],[-.1009976,0,0,.9948867],[.0562062,.0002781,.0004242,.9984191]],
['neck_01','spine_03',[0,.1981559,0],[.3088374,0,0,.9511148],[.1009058,-.000216,-.0002611,.9948959]],
['Head','neck_01',[0,.0711912,0],[-.2046747,0,0,.97883],[-.0082447,.0960301,-.0020212,.9953422]],
['clavicle_l','spine_03',[.0293,.1337032,.0448194],[-.5471324,-.3204276,-.3912778,.6669887],[-.5633587,-.3027914,-.3852846,.6652068]],
['upperarm_l','clavicle_l',[-.0016046,.141066,-.0122859],[.1723259,.6858593,-.1717943,.6858481],[-.2431281,.6847075,-.5287901,.4386859]],
['lowerarm_l','upperarm_l',[0,.2403421,0],[.0238022,.0000821,-.0000019,.9997167],[.2803038,.0429818,-.0049185,.9589359]],
['hand_l','lowerarm_l',[0,.249304,0],[-.022376,-.0000023,0,.9997496],[.0981173,.0065775,-.0256224,.9948232]],
['index_01_l','hand_l',[.0042,.0882365,.036205],[-.0033092,.7071019,-.0033092,.7070962],[.5264274,.484273,-.4621913,.5241498]],
['middle_01_l','hand_l',[.0018999,.0863416,.0106717],[-.0079799,.7070646,-.0079799,.7070589],[.548109,.4330143,-.5484608,.4596367]],
['pinky_01_l','hand_l',[.0038,.0699484,-.0339941],[-.0104478,.7070325,-.0104478,.7070267],[.3764939,.6090695,-.5966259,.3623869]],
['ring_01_l','hand_l',[.0022,.0804296,-.0138253],[.0025809,.7071049,.0025809,.7070992],[.5850186,.3925877,-.582295,.4056607]],
['thumb_01_l','hand_l',[.01,-.0028758,.0299581],[.2639973,.945014,.1882738,.0425078],[-.1639669,.98241,-.0893529,-.0012626]],
['clavicle_r','spine_03',[-.0293,.1337032,.0448194],[-.5471324,.3204276,.3912778,.6669887],[-.5928968,.2428595,.313813,.700724]],
['upperarm_r','clavicle_r',[.0016046,.141066,-.0122859],[.1723259,-.6858593,.1717943,.6858481],[-.2506077,-.6923451,.5031757,.4524028]],
['lowerarm_r','upperarm_r',[0,.2403421,0],[.0238022,-.0000821,.0000019,.9997167],[.3672561,-.1537834,.061707,.9152409]],
['hand_r','lowerarm_r',[0,.249304,0],[-.022376,.0000023,0,.9997496],[.108832,.0025629,.0447998,.9930468]],
['index_01_r','hand_r',[-.0042,.0882365,.036205],[-.0033092,-.7071019,.0033092,.7070962],[.4815377,-.525074,.4664143,.5242866]],
['middle_01_r','hand_r',[-.0018999,.0863416,.0106717],[-.0079799,-.7070646,.0079799,.7070589],[.5471947,-.4339845,.5482912,.4600133]],
['pinky_01_r','hand_r',[-.0038,.0699484,-.0339941],[-.0104478,-.7070325,.0104478,.7070267],[.3959128,-.5875758,.6257261,.3263044]],
['ring_01_r','hand_r',[-.0022,.0804296,-.0138253],[.0025809,-.7071049,-.0025809,.7070992],[.5334325,-.4513832,.5651261,.4385606]],
['thumb_01_r','hand_r',[-.01,-.0028758,.0299581],[.2639973,-.945014,-.1882738,.0425078],[-.1392628,-.9878641,.0687171,.0028949]],
['thigh_l','pelvis',[.1114,.0104601,-.008893],[.989375,0,0,.1453862],[.9648787,.1104431,-.0131613,.2379878]],
['calf_l','thigh_l',[0,.4098642,0],[.0712229,0,0,.9974604],[.1848509,-.1119728,.0212437,.9761357]],
['foot_l','calf_l',[0,.4661003,0],[-.5978578,0,0,.8016022],[-.4953965,.0227104,.0919971,.8634831]],
['ball_l','foot_l',[0,.1491698,0],[-.000033,.9816134,-.1908797,.0001695],[-.0000458,.9643068,-.2647875,.0001665]],
['thigh_r','pelvis',[-.1114,.0104601,-.008893],[.989375,0,0,.1453862],[.9932998,-.1145109,.013646,.0075146]],
['calf_r','thigh_r',[0,.4098642,0],[.0712229,0,0,.9974604],[.1146479,.3585319,-.044395,.9253863]],
['foot_r','calf_r',[0,.4661003,0],[-.5978578,0,0,.8016022],[-.5776026,-.0493605,-.1643382,.7980801]],
['ball_r','foot_r',[0,.1491698,0],[-.000033,.9816134,-.1908797,.0001695],[-.0000457,.9643068,-.2647874,.0001665]]];
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>Math.hypot(...a),unit=a=>scale(a,1/norm(a)),mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
const tn=new Map(rows.map((r,i)=>[r[0],i])),th={parents:rows.map(r=>tn.get(r[1])??-1),order:rows.map((_,i)=>i)};
function fk(loc){const w=[];for(const i of th.order){const p=th.parents[i],l=loc[i];w[i]=p<0?l:{p:add(w[p].p,rot(w[p].q,l.p)),q:unit(mul(w[p].q,l.q))};}return w;}
const bind=rows.map(r=>({p:r[2],q:unit(r[3])})),out=rows.map(r=>({p:r[5]||r[2],q:unit(r[4])})),tw=fk(bind),base={out,world:fk(out)};
// Exact extremal/midsection vertices read from model.bin (5 decimals).
const bow=measurePreviewBow([[.218,.906,.06],[.262,.906,.06],[.24,.906,.038],[.24,.906,.082],[.24,1.216,.197],[.24,.596,.197]],[[.232,.386,.025],[.248,.386,.025],[.232,1.426,.025],[.248,1.426,.025]]);
const left=handBindFrame(tn,tw,'l'),right=handBindFrame(tn,tw,'r');
const sword=measurePreviewSword([[.219,.887,-.047],[.261,.929,.123]],left,right);
const ctx={th,tn,tw,bind,bow,sword};
function pose(n,t){return authoredPose(n,t,base,ctx);}
function point(w,p){return add(w.p,rot(w.q,p));}
const dist=(a,b)=>norm(sub(a,b));
function wristMetrics(p,side){const w=p.world,hand=w[tn.get('hand_'+side)],elbow=w[tn.get('lowerarm_'+side)],frame=side==='l'?left:right;return dot(unit(sub(hand.p,elbow.p)),rot(hand.q,frame.forward));}
test('measured bow socket: bow grip is in palm, up crosses knuckles, string behind grip',()=>{assert.ok(dist(bow.grip,[.24,.906,.06])<1e-6);assert.ok(dot(bow.front,[0,0,1])>.99999);assert.ok(dist(bowSocketPoint(bow.grip,bow,left),left.grip)<1e-8);const top=bowSocketPoint(bow.top,bow,left),bottom=bowSocketPoint(bow.bottom,bow,left),mid=bowSocketPoint(bow.midpoint,bow,left);assert.ok(dot(unit(sub(top,bottom)),left.up)>.99999);assert.ok(dot(sub(left.grip,mid),left.forward)>0);});
test('actual rotated GLB arm fixture: all authored poses retain wrist translation, bounded flexion and finite transforms',()=>{let worst=1;for(const [n,d] of Object.entries(MOTION_PREVIEWS)){if(!d.duration)continue;for(let i=0;i<=120;i++){const p=pose(n,i/120);for(const side of ['l','r']){const hand=tn.get('hand_'+side);assert.deepEqual(p.out[hand].p,bind[hand].p,`${n} ${side}`);const w=wristMetrics(p,side);worst=Math.min(worst,w);assert.ok(w>.75,`${n} ${side} ${i}: wrist dot ${w}`);}for(const w of p.world)assert.ok([...w.p,...w.q].every(Number.isFinite));}}console.log('worst wrist dot',worst);});
test('full draw points front and upright in actual skeleton coordinates; string remains behind palm and touches the right draw socket',()=>{for(const n of ['Shot','TripleShot']){const count=n==='Shot'?1:3;for(let i=0;i<count;i++){const p=pose(n,(i+.60)/count),l=p.world[tn.get('hand_l')],r=p.world[tn.get('hand_r')],front=rot(l.q,left.forward),up=rot(l.q,left.up),grip=point(l,left.grip),nock=point(l,p.bowNock),pinch=point(r,right.pinch);console.log(n,i,{front,up,draw:dot(sub(grip,nock),front),contact:dist(nock,pinch)});assert.ok(front[2]>.8,'front');assert.ok(up[1]>.8,'up');assert.ok(dot(sub(grip,nock),front)>.035,'nock behind bow');assert.ok(dist(nock,pinch)<1e-6,'draw contact');}}});
test('actual sword handle positions fit both measured palms and stay on the hilt',()=>{assert.ok(sword.twoHandsFit);assert.ok(Math.abs(sword.length-.17)<1e-6);assert.ok(dist(swordSocketPoint(sword.primary,sword,left),left.grip)<1e-8);const second=swordSocketPoint(sword.secondary,sword,left);assert.ok(dot(sub(left.grip,second),left.up)>0);});

// V26: check the requested target independently of actual hand and string.
test('authored left/right convention uses real positive-left GLB shoulders, not the mirrored fixture',()=>{
 const l=tw[tn.get('upperarm_l')].p,r=tw[tn.get('upperarm_r')].p;
 assert.ok(l[0]>r[0]);assert.deepEqual(authoredArmVector([.3,-.4,.5],l,r),[-.3,-.4,.5]);
 assert.deepEqual(authoredArmVector([-.3,-.4,.5],l,r),[.3,-.4,.5]);
 assert.deepEqual(authoredArmVector([.3,-.4,.5],r,l),[.3,-.4,.5]);
});
test('reference shot sequence: behind shoulder retrieval, independent cheek anchor, contact through draw, release and natural idle endpoints',()=>{
 const idle=point(base.world[tn.get('hand_r')],right.pinch);
 for(const n of ['Shot','TripleShot']){const count=n==='Shot'?1:3;for(let i=0;i<count;i++){
  const p=f=>pose(n,(i+f)/count),start=p(0),retrieve=p(.17),full=p(.60),release=p(.74),end=p(1);
  assert.ok(dist(start.gripReport.actual,idle)<1e-6);
  assert.ok(dist(end.gripReport.actual,idle)<1e-6);
  assert.ok(retrieve.gripReport.actual[2]<retrieve.world[tn.get('upperarm_r')].p[2], 'reach behind shoulder');
  assert.ok(retrieve.gripReport.actual[1]>retrieve.world[tn.get('upperarm_r')].p[1], 'lift draw hand');
  assert.ok(full.gripReport.cheek[0]<full.world[tn.get('Head')].p[0], 'right side of face');
  assert.ok(dist(full.gripReport.actual,full.gripReport.cheek)<.001,'independent cheek target');
  for(let j=0;j<=60;j++){const q=p(.34+.29*j/60),g=q.gripReport;assert.ok(g.error<.001,`${n} phase ${g.phase} error ${g.error}`);assert.ok(dist(g.actual,g.drawn)<.001);}
  assert.equal(release.bowNock,null);assert.ok(release.gripReport.actual[2]<release.gripReport.cheek[2],'release travels behind cheek');
 }}
});
test('at rest the authored arm endpoints use the original imported idle arm rotations',()=>{
 for(const name of ['Shot','Hurt','Dodge','Thrust','Cast','CastTwo','Heal','Silence','SwordDance']){
  const p=pose(name,1);for(const side of ['l','r'])for(const bone of ['upperarm','lowerarm','hand']){
   const i=tn.get(bone+'_'+side);assert.ok(Math.abs(dot(p.out[i].q,base.out[i].q))>1-1e-8,`${name} ${bone}_${side}`);
  }
 }
});

// V27: approved V26 bow samples are immutable (same Node/V8 runtime).
// Reference data here is the real GLB bind/Idle transform subset above,
// not a test that moves the sword to the off-hand to make contact pass.
test('V26 approved Shot/TripleShot outputs are byte-identical on the measured rig fixture',async()=>{
 const {createHash}=await import('node:crypto');
 const expected={Shot:'4c38a6933d603a2ca71fad5427db148c61f22b3a19ffc024089d7c8427bd21cf',TripleShot:'452a85a58283327f00838dcee6532052172ce41a5249878d96cfe4196e3df5f1'};
 for(const name of Object.keys(expected))assert.equal(createHash('sha256').update(JSON.stringify(Array.from({length:121},(_,i)=>pose(name,i/120)))).digest('hex'),expected[name]);
});
test('Thrust keeps its measured sword tip aimed forward through extension and retraction, without moving the free right arm independently',()=>{
 const start=pose('Thrust',.25),impact=pose('Thrust',.49),retract=pose('Thrust',.82);
 assert.ok(impact.gripReport.actual[2]-start.gripReport.actual[2]>.15);
 assert.ok(impact.gripReport.actual[2]-retract.gripReport.actual[2]>.15);
 for(let i=0;i<=120;i++){
  const phase=.25+i*(.82-.25)/120,p=pose('Thrust',phase),h=p.world[tn.get('hand_l')];
  const socket=point(h,swordSocketPoint(sword.primary,sword,left));
  const ahead=point(h,swordSocketPoint(add(sword.primary,[0,0,.1]),sword,left));
  assert.ok(dot(unit(sub(ahead,socket)),[0,0,1])>.999999,`tip ${phase}`);
  assert.ok(p.gripReport.error<.001,`grip ${phase}`);
  for(const bone of ['upperarm','lowerarm','hand'])assert.ok(Math.abs(dot(p.out[tn.get(bone+'_r')].q,base.out[tn.get(bone+'_r')].q))>1-1e-8);
 }
});
test('two-handed attacks: both palms contact the actual hilt sockets for all 241 samples, including ready/recovery; blade follows its independent target',()=>{
 let worstGap=0,minWrist=1;
 for(const name of ['GreatSlash','GroundSmash','LionFlash'])for(let i=0;i<=240;i++){
  const p=pose(name,i/240),g=p.gripReport,h=p.world[tn.get('hand_l')],r=p.world[tn.get('hand_r')];
  const primary=point(h,swordSocketPoint(sword.primary,sword,left));
  const secondary=point(h,swordSocketPoint(sword.secondary,sword,left));
  const actualSupport=point(r,right.grip),gap=dist(secondary,actualSupport);
  worstGap=Math.max(worstGap,gap);minWrist=Math.min(minWrist,wristMetrics(p,'l'),wristMetrics(p,'r'));
  assert.ok(gap<.001,`${name} ${i}: secondary gap ${gap}`);
  assert.ok(dist(primary,g.desired)<.001,`${name} ${i}: primary target`);
  assert.ok(dot(unit(sub(primary,secondary)),g.desiredBlade)>.999999);
  assert.ok(wristMetrics(p,'l')>=Math.cos(35*Math.PI/180)-1e-4);
  assert.ok(wristMetrics(p,'r')>=Math.cos(35*Math.PI/180)-1e-4);
 }
 console.log('V27 measured hilt maximum gap',worstGap,'minimum wrist dot',minWrist);
 const raised=pose('GreatSlash',.27).gripReport,hit=pose('GreatSlash',.64).gripReport;
 assert.ok(raised.blade[1]>.8&&hit.blade[1]<-.6&&hit.blade[2]>.6);
 assert.ok(raised.actual[1]-hit.actual[1]>.2);
 assert.ok(pose('GroundSmash',.55).gripReport.blade[2]>.9,'downward swing passes forward, not behind body');
});
test('fixed anatomical elbow solution avoids single-frame branch flips in the new weapon actions',()=>{
 let worst=0;
 for(const name of ['Thrust','GreatSlash','GroundSmash','LionFlash','Parry','Block']){
  let prev=pose(name,0);
  for(let i=1;i<=240;i++){
   const p=pose(name,i/240);
   for(const side of ['l','r'])for(const joint of ['upperarm','lowerarm','hand']){
    const k=tn.get(joint+'_'+side),degrees=2*Math.acos(Math.min(1,Math.abs(dot(p.out[k].q,prev.out[k].q))))*180/Math.PI;
    worst=Math.max(worst,degrees);assert.ok(degrees<30,`${name} ${i} ${joint}_${side}: ${degrees}`);
   }
   prev=p;
  }
 }
 console.log('V27 maximum adjacent joint rotation at 240 samples',worst);
});
