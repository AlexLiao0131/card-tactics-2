import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const report=JSON.parse(readFileSync(new URL('../../handoff/saint_ritual_asset_report.json',import.meta.url)));
const mul=(a,b)=>{const[x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z]};
const rot=(q,p)=>mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3),add=(a,b)=>a.map((v,i)=>v+b[i]),sc=(a,b)=>a.map((v,i)=>v*b[i]),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
for(const r of report)test(`${r.file}: genuine distinct staff gestures preserve grip, feet, and crown travel`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+r.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 assert.equal(createHash('sha256').update(b).digest('hex'),r.newSHA256);assert.equal(g.skins[0].joints.length,65);assert.ok(r.delta<43000);
 const ids=new Map(g.skins[0].joints.map(i=>[g.nodes[i].name,i]));for(const x of ['church_royal_saint_staff','staff crown socket'])ids.set(x,g.nodes.findIndex(n=>n.name===x));
 const parents=new Map(g.nodes.flatMap((n,i)=>(n.children||[]).map(c=>[c,i])));
 assert.equal(parents.get(ids.get('church_royal_saint_staff')),ids.get('hand_r'));
 for(const record of r.clips){
  const a=g.animations.find(a=>a.name===record.name);
  function values(i,k){const ac=g.accessors[i],v=g.bufferViews[ac.bufferView],w={SCALAR:1,VEC3:3,VEC4:4}[ac.type],o=(v.byteOffset??0)+(ac.byteOffset??0)+Math.min(k,ac.count-1)*(v.byteStride??w*4);return Array.from({length:w},(_,j)=>bin.readFloatLE(o+j*4));}
  function sample(frame){const pose=new Map(a.channels.map(c=>{const s=a.samplers[c.sampler],ac=g.accessors[s.output];return[c.target.node+'-'+c.target.path,values(s.output,ac.count===2&&frame<50?0:frame)];}));
   const world=i=>{if(i==null)return{p:[0,0,0],q:[0,0,0,1],s:[1,1,1]};const n=g.nodes[i],par=world(parents.get(i)),get=(k,d)=>pose.get(i+'-'+k)??n[k]??d;return{p:add(par.p,rot(par.q,sc(par.s,get('translation',[0,0,0])))),q:mul(par.q,get('rotation',[0,0,0,1])),s:sc(par.s,get('scale',[1,1,1]))};};
   return id=>world(ids.get(id)).p;
  }
  const rest=sample(0),contact=sample(Math.round(record.contact.phase*50)),end=sample(50),tip=contact('staff crown socket');
  assert.ok(dist(tip,record.contact.crown)<1e-5);assert.ok(dist(rest('hand_r'),end('hand_r'))<1e-5);
  const grip=dist(rest('hand_r'),rest('church_royal_saint_staff'));
  for(let i=0;i<=50;i++){const p=sample(i);assert.ok(Math.abs(dist(p('hand_r'),p('church_royal_saint_staff'))-grip)<1e-5);for(const k of ['foot_l','foot_r'])assert.ok(dist(rest(k),p(k))<1e-5);}
  if(record.name.endsWith('Judgement'))assert.ok(tip[2]>.60);else assert.ok(tip[1]>2.21);
 }
});
test('judgement and sanctuary use their own verified staff contacts; ordinary heal remains distinct',()=>{
 const u={id:'saint-fixture',characterId:'church_saint',verticalMode:'GROUND'},spec=MODEL_ROUTES.church_saint;
 for(const [id,clip,phase] of [['saint_judgement','CT2_Saint_Judgement',.54],['saint_sanctuary','CT2_Saint_Sanctuary',.56],['saint_hero_heal','CT2_Elise_SaintHeroHeal',.5]]){
  const e=UnitAnimationEngine.emitAction(u,{x:2,y:1},SkillDatabase.get(id));
  assert.equal(selectMotion(spec,u,e.state,e),clip);assert.equal(sampleMotionPhase(spec,e.state,e,.5),phase);
 }
 UnitAnimationEngine.clear();
});
