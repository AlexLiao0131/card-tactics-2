import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';

const report=JSON.parse(readFileSync(new URL('../../handoff/elf_ranger_bow_release_asset_report.json',import.meta.url)));
function glb(file){
 const b=readFileSync(new URL('../../assets/actors/pilot/'+file,import.meta.url)),n=b.readUInt32LE(12);
 return {bytes:b,j:JSON.parse(b.subarray(20,n+20).toString()),bin:b.subarray(n+28)};
}
const widths={SCALAR:1,VEC3:3,VEC4:4};
function values(g,i){
 const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView],offset=(v.byteOffset??0)+(a.byteOffset??0),len=a.count*widths[a.type]*4;
 return g.bin.subarray(offset,offset+len);
}
function chan(g,a,c){const s=a.samplers[c.sampler];return {node:g.j.nodes[c.target.node],type:c.target.path,input:values(g,s.input),output:values(g,s.output)}}
for(const r of report)test(`${r.file}: same 65-joint bow motion as approved donor; switch weapon visibility, unchanged model budget`,()=>{
 const g=glb(r.file),src=glb(r.source);
 assert.equal(g.bytes.length,r.newBytes);assert.equal(createHash('sha256').update(g.bytes).digest('hex'),r.newSHA256);
 assert.equal(g.j.skins[0].joints.length,65);assert.ok(r.delta<65000);
 const clip=g.j.animations.find(a=>a.name==='Ranged_Bow_Release'),donor=src.j.animations.find(a=>a.name===clip.name);
 assert.equal(clip.channels.length,70);assert.equal(donor.channels.length,68);
 let bowRotation=false,bowTranslation=false,handL=false,handR=false;
 for(let i=0;i<donor.channels.length;i++){
  const a=chan(g,clip,clip.channels[i]),b=chan(src,donor,donor.channels[i]);
  assert.equal(a.node.name,b.node.name==='gear_imperial_bow'?'imperial-bow':b.node.name);
  assert.equal(a.type,b.type);assert.deepEqual(a.input,b.input);assert.deepEqual(a.output,b.output);
  if(a.node.name==='imperial-bow'){bowRotation||=a.type==='rotation';bowTranslation||=a.type==='translation';}
  handL||=a.node.name==='hand_l';handR||=a.node.name==='hand_r';
 }
 assert.ok(bowRotation&&bowTranslation&&handL&&handR);
 for(const [name,on] of [['imperial-bow',true],['gear-blessed',false]]){
  const ch=clip.channels.find(c=>g.j.nodes[c.target.node].name===name&&c.target.path==='scale');
  const all=chan(g,clip,ch).output;
  for(let o=0;o<all.length;o+=4)assert.ok(on?all.readFloatLE(o)>.99:all.readFloatLE(o)<.001);
 }
});
test('committed Elf Ranger attacks and Reina group volley resolve the genuine new clip',()=>{
 const actor={id:'elf-ranger-test',characterId:'elf_ranger',verticalMode:'GROUND'};
 for(const id of ['imperial_bow_shot','reina_command_shot']){
  const skill=SkillDatabase.get(id),e=UnitAnimationEngine.emitAction(actor,{x:3,y:1},{...skill,animationState:'ATTACK'});
  assert.equal(selectMotion(MODEL_ROUTES.elf_ranger,actor,e.state,e),'Ranged_Bow_Release');
 }
 const e=UnitAnimationEngine.emitAction(actor,{x:1,y:1},SkillDatabase.get('blessed_slash'));
 assert.equal(selectMotion(MODEL_ROUTES.elf_ranger,actor,e.state,e),'Melee_1H_Attack_Slice_Diagonal');
 UnitAnimationEngine.clear();
});
test('Ophi basic support shot has existing measured .63 clip contact',()=>{
 const actor={id:'ophi-test',characterId:'ophi',verticalMode:'GROUND'};
 const e=UnitAnimationEngine.emitAction(actor,{x:3,y:1},SkillDatabase.get('ophi_elven_shot'));
 assert.equal(selectMotion(NATIVE_ROUTES.ophi,actor,e.state,e),'Shot');
 assert.equal(sampleMotionPhase(NATIVE_ROUTES.ophi,e.state,e,.5),.63);
 assert.ok(NATIVE_ROUTES.ophi.bowRelease.skillIds.includes(e.skillId));
 UnitAnimationEngine.clear();
});

import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
const mul=(a,b)=>{const[x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z]};
const rot=(q,p)=>mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3);
const add=(a,b)=>a.map((v,i)=>v+b[i]),sc=(a,b)=>a.map((v,i)=>v*b[i]);
test('the actual copied release reaches peak draw at frame 4/41, and both routes capture the moving bow grip at midpoint',()=>{
 const g=glb(report[2].file),a=g.j.animations.find(a=>a.name==='Ranged_Bow_Release'),parents=new Map(g.j.nodes.flatMap((n,i)=>(n.children??[]).map(c=>[c,i]))),ids=new Map(g.j.nodes.map((n,i)=>[n.name,i]));
 const floats=b=>Array.from({length:b.length/4},(_,i)=>b.readFloatLE(i*4));
 const data=a.channels.map(c=>{const s=a.samplers[c.sampler];return {node:c.target.node,path:c.target.path,ts:floats(values(g,s.input)),vs:floats(values(g,s.output)),width:widths[g.j.accessors[s.output].type]};});
 const times=data.reduce((a,b)=>b.ts.length>a.length?b.ts:a,[]);
 assert.equal(times.length,42);
 const distances=[],bow=[];
 for(const t of times){
  const pose=new Map(data.map(c=>{
   const ix=c.ts.reduce((best,x,i)=>Math.abs(x-t)<Math.abs(c.ts[best]-t)?i:best,0);
   return [c.node+'-'+c.path,c.vs.slice(ix*c.width,(ix+1)*c.width)];
  }));
  const world=i=>{
   if(i==null)return {p:[0,0,0],q:[0,0,0,1],s:[1,1,1]};
   const n=g.j.nodes[i],par=world(parents.get(i)),get=(k,d)=>pose.get(i+'-'+k)??n[k]??d;
   return {p:add(par.p,rot(par.q,sc(par.s,get('translation',[0,0,0])))),q:mul(par.q,get('rotation',[0,0,0,1])),s:sc(par.s,get('scale',[1,1,1]))};
  };
  const l=world(ids.get('hand_l')).p,r=world(ids.get('hand_r')).p;distances.push(Math.hypot(...l.map((v,i)=>v-r[i])));
  bow.push(world(ids.get('imperial-bow')).p);
 }
 assert.equal(distances.indexOf(Math.max(...distances)),4);
 assert.ok(distances[4]>.92&&distances[21]<.4);
 assert.ok(Math.hypot(...bow[4].map((v,i)=>v-bow[21][i]))>.2);
 const spec=MODEL_ROUTES.elf_ranger,pilot=Object.create(RosterRenderPilot.prototype);
 assert.equal(spec.bowRelease.socketBone,'imperial-bow');assert.ok(a.channels.some(c=>c.target.node===ids.get('imperial-bow')&&c.target.path==='rotation'));
 for(const [i,id] of ['imperial_bow_shot','reina_command_shot'].entries()){
  const event={type:'UNIT_ANIMATION',sequence:i+1,skillId:id,hitCount:1},active={event,startedAt:100,duration:400},frames=[];
  assert.ok(Math.abs(sampleMotionPhase(spec,'ATTACK',event,.5)-4/41)<1e-10);
  const [x,y,z]=bow[4],point={x,y,z,clone(){return {x,y,z}}};
  const entry={rosterPilot:{status:'loaded',spec,integratedBowSocket:()=>point,activeTicket:active,clipName:'Ranged_Bow_Release',active:{from:0,to:41,goToFrame:f=>frames.push(f)}}};
  pilot.captureBowRelease(entry,active,300,1);
  assert.deepEqual(frames,[4]);assert.equal(pilot.bowReleaseCapture(entry,{sequence:event.sequence,shotIndex:0}).time,300);
  assert.deepEqual(pilot.bowReleaseCapture(entry,{sequence:event.sequence,shotIndex:0}).point,{x,y,z});
 }
});
