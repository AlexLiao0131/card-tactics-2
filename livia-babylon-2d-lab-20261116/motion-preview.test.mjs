import test from 'node:test';
import assert from 'node:assert/strict';
import {MOTION_PREVIEWS,previewDisplacement,solvePreviewLimb,retarget} from './reference-model.js';
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const nodes=[],sourceNodes=[],ids=[];
function add(name,source,parent,p){const i=nodes.length;nodes.push({name,translation:p,rotation:[0,0,0,1],children:[]});sourceNodes.push({name:source,translation:p,rotation:[0,0,0,1],children:[]});if(parent>=0){nodes[parent].children.push(i);sourceNodes[parent].children.push(i);}ids.push(i);return i;}
const root=add('pelvis','DEF-hips',-1,[0,.9,0]);let parent=root;
for(let i=1;i<=3;i++)parent=add('spine_0'+i,'DEF-spine.00'+i,parent,[0,.13,0]);
const neck=add('neck_01','DEF-neck',parent,[0,.13,0]);add('Head','DEF-head',neck,[0,.11,0]);
for(const side of ['l','r']){const sign=side==='l'?-1:1,S=side.toUpperCase(),n=(a,b,i,p)=>add(a+'_'+side,'DEF-'+b+'.'+S,i,p);const shoulder=n('clavicle','shoulder',parent,[sign*.1,.07,0]),upper=n('upperarm','upper_arm',shoulder,[sign*.08,0,0]),elbow=n('lowerarm','forearm',upper,[sign*.27,0,0]),hand=n('hand','hand',elbow,[sign*.24,0,0]);for(const [k,f] of ['index','middle','ring','pinky','thumb'].entries()){let i=hand;for(let j=1;j<=3;j++)i=add(f+'_0'+j+'_'+side,'DEF-'+(f==='thumb'?'':'f_')+f+'.0'+j+'.'+S,i,[sign*.03,0,j===1?(k-2)*.018:0]);}const thigh=n('thigh','thigh',root,[sign*.10,-.03,0]),calf=n('calf','shin',thigh,[0,-.41,0]),foot=n('foot','foot',calf,[0,-.40,0]);n('ball','toe',foot,[0,-.025,.12]);}
const buf=new Float32Array([0,1,0,.9,0,0,.9,0,0,0,0,1,0,0,0,1,0,0,0,1,0,.38268343,0,.92387953]).buffer;
const source={buf,bin:0,j:{nodes:sourceNodes,scenes:[{nodes:[0]}],accessors:[{bufferView:0,type:'SCALAR',componentType:5126,count:2},{bufferView:1,type:'VEC3',componentType:5126,count:2},{bufferView:2,type:'VEC4',componentType:5126,count:2},{bufferView:3,type:'VEC4',componentType:5126,count:2}],bufferViews:[{byteOffset:0},{byteOffset:8},{byteOffset:32},{byteOffset:64}],animations:['Idle_Loop','Jog_Fwd_Loop','Sword_Attack'].map(name=>({name,channels:[{sampler:0,target:{node:0,path:'translation'}},{sampler:1,target:{node:0,path:'rotation'}}],samplers:[{input:0,output:1},{input:0,output:name==='Sword_Attack'?3:2}]}))}};
const target={j:{nodes,scenes:[{nodes:[0]}],skins:[{joints:ids}]}};
const rig=retarget(source,target);
test('29 named previews sample real retarget API; all frames finite, rotations unit length, actual limb lengths preserved',()=>{assert.equal(Object.keys(rig.clips).length,29);let frames=0;for(const [name,clip] of Object.entries(rig.clips)){for(let k=0;k<=30;k++){const result=rig.sample(name,clip.duration*k/30);for(const i of ids){const w=result.world[i];assert.ok([...w.p,...w.q].every(Number.isFinite),name);assert.ok(Math.abs(Math.hypot(...w.q)-1)<1e-6,name);for(const j of nodes[i].children)if(j!==0)assert.ok(Math.abs(distance(w.p,result.world[j].p)-Math.hypot(...nodes[j].translation))<1e-6,`${name}:${i}->${j}`);}frames++;}}assert.equal(frames,899);});
test('one-shot death stays down; loop and seek are deterministic',()=>{assert.deepEqual(rig.sample('Death',5),rig.sample('Death',rig.clips.Death.duration));assert.notDeepEqual(rig.sample('Death',0),rig.sample('Death',5));for(const name of ['Stun','Swim','Drown'])assert.deepEqual(rig.sample(name,0),rig.sample(name,rig.clips[name].duration));const a=rig.sample('Ganfan',.5);rig.sample('Death',.9);assert.deepEqual(rig.sample('Ganfan',.5),a);});
test('parry and strike are different phases; attacks repeat their authored counts',()=>{assert.notDeepEqual(rig.sample('Ganfan',.4),rig.sample('Ganfan',1.15));for(const [name,count] of [['ShadowSlash',4],['SwordDance',3],['TripleShot',3]]){const d=rig.clips[name].duration;const a=rig.sample(name,d*.25/count),b=rig.sample(name,d*.75/count);assert.notDeepEqual(a,b);for(let i=1;i<count;i++){const c=rig.sample(name,d*(i+.25)/count);for(let k=0;k<c.out.length;k++)assert.ok(distance(a.out[k].q,c.out[k].q)<1e-7);}}});
test('two-link solver honors measured lengths even when unreachable',()=>{for(const target of [[0,-1,0],[8,2,3],[0,0,0],[.1,.15,0]]){const p=solvePreviewLimb([0,0,0],target,[0,0,1],.4,.3);assert.ok(Math.abs(Math.hypot(...p.elbow)-.4)<1e-8);assert.ok(Math.abs(distance(p.end,p.elbow)-.3)<1e-8);}});
test('only lab displacement, explicit forward/back and fall direction',()=>{assert.ok(previewDisplacement('LionFlash',1)[2]>0);assert.ok(previewDisplacement('Knockback',1)[2]<0);assert.ok(previewDisplacement('Fall',0)[1]>previewDisplacement('Fall',1)[1]);for(const n of Object.keys(MOTION_PREVIEWS))for(let k=0;k<=100;k++)assert.ok(previewDisplacement(n,k/100).every(Number.isFinite));});

test('existing GLB Hit_Chest, Death01 and Spell_Simple_Shoot are selected when present; one-shots hold final key',()=>{
 const animations=[...source.j.animations,...['Hit_Chest','Death01','Spell_Simple_Shoot'].map(name=>({...source.j.animations[0],name}))];
 const r=retarget({...source,j:{...source.j,animations}},target);
 assert.equal(Object.keys(r.clips).length,29);
 for(const name of ['Hurt','Death','Cast']){assert.notEqual(r.clips[name].authored,true);assert.deepEqual(r.sample(name,10),r.sample(name,r.clips[name].duration));}
});

test('multi-cut and counterattack use exactly the approved Slash pose during the active window',()=>{
 const reference=rig.sample('Slash',rig.clips.Slash.duration*.5);
 for(const [name,count] of [['ShadowSlash',4],['SwordDance',3]])for(let i=0;i<count;i++){
  const p=rig.sample(name,rig.clips[name].duration*(i+.5)/count);
  for(let k=0;k<p.out.length;k++){
   assert.ok(distance(p.out[k].q,reference.out[k].q)<1e-7);
   assert.ok(distance(p.out[k].p,reference.out[k].p)<1e-7);
  }
 }
 const p=rig.sample('Ganfan',rig.clips.Ganfan.duration*(.53+.47*.5));
 for(let k=0;k<p.out.length;k++)assert.ok(distance(p.out[k].q,reference.out[k].q)<1e-7);
 const boundary=rig.sample('Ganfan',rig.clips.Ganfan.duration*.43),next=rig.sample('Ganfan',rig.clips.Ganfan.duration*(.43+1e-8));
 for(let k=0;k<boundary.out.length;k++)assert.ok(distance(boundary.out[k].q,next.out[k].q)<1e-6);
});
