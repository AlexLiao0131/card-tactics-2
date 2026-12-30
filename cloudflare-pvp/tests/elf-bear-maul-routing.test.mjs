import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_ROUTES,resolveActor,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const rows=JSON.parse(readFileSync(new URL('../../handoff/elf_bear_maul_asset_report.json',import.meta.url)));
function mul(a,b){
 const [x,y,z,w]=a,[X,Y,Z,W]=b;
 return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z];
}
const rot=(q,p)=>mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const scale=(a,b)=>a.map((v,i)=>v*b[i]);
for(const row of rows)test(`${row.file}: encoded 29-bone maul has moving paw, exact planted supports and returns to original floor`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+row.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 assert.equal(createHash('sha256').update(b).digest('hex'),row.newSHA256);
 assert.ok(row.delta<12000);assert.equal(g.skins[0].joints.length,29);
 const a=g.animations.find(a=>a.name==='CT2_Bear_Maul');
 assert.equal(a.channels.length,27);
 const ids=new Map(g.nodes.map((n,i)=>[n.name,i])),parents=new Map(g.nodes.flatMap((n,i)=>(n.children||[]).map(c=>[c,i])));
 function read(i,k){
  const ac=g.accessors[i],v=g.bufferViews[ac.bufferView],width={SCALAR:1,VEC3:3,VEC4:4}[ac.type];
  k=Math.max(0,Math.min(ac.count-1,k));const o=(v.byteOffset??0)+(ac.byteOffset??0)+k*(v.byteStride??width*4);
  return Array.from({length:width},(_,x)=>bin.readFloatLE(o+x*4));
 }
 function positions(frame){
  const pose=new Map();
  for(const c of a.channels){
   const s=a.samplers[c.sampler],num=g.accessors[s.output].count;
   pose.set(c.target.node+'-'+c.target.path,read(s.output,num===2?(frame===50?1:0):frame));
  }
  const world=i=>{
   if(i==null)return {p:[0,0,0],q:[0,0,0,1],s:[1,1,1]};
   const n=g.nodes[i],par=world(parents.get(i)),get=(k,d)=>pose.get(i+'-'+k)??n[k]??d;
   return {p:add(par.p,rot(par.q,scale(par.s,get('translation',[0,0,0])))),q:mul(par.q,get('rotation',[0,0,0,1])),s:scale(par.s,get('scale',[1,1,1]))};
  };
  return Object.fromEntries(['Front_Paw_R','Front_Paw_L','Hind_Paw_L','Hind_Paw_R'].map(k=>[k,world(ids.get(k)).p]));
 }
 const rest=positions(0),end=positions(50);
 for(let i=0;i<=50;i++){
  const p=positions(i);
  for(const k of ['Front_Paw_L','Hind_Paw_L','Hind_Paw_R'])assert.ok(Math.hypot(...p[k].map((v,j)=>v-rest[k][j]))<1e-5);
  assert.ok(p.Front_Paw_R[1]>.09);
 }
 const hit=positions(28).Front_Paw_R;
 assert.ok(hit[2]>1.1&&hit[1]>.6);
 assert.ok(Math.hypot(...hit.map((v,j)=>v-row.contact.paw[j]))<1e-5);
 assert.ok(Math.hypot(...end.Front_Paw_R.map((v,j)=>v-rest.Front_Paw_R[j]))<1e-5);
 assert.ok(row.contact.tip[2]>row.rest.tip[2]+.6);
 assert.ok(row.minimumPawY>-.001);
});
test('canonical bear maul alone selects its own real paw strike and contact phase',()=>{
 const actor={id:'bear-test',characterId:'elf_shapeshifter',currentForm:'BEAR',verticalMode:'GROUND'};
 const e=UnitAnimationEngine.emitAction(actor,{x:1,y:1},SkillDatabase.get('elf_bear_maul')),spec=MODEL_ROUTES[resolveActor(actor)];
 assert.equal(selectMotion(spec,actor,e.state,e),'CT2_Bear_Maul');assert.equal(sampleMotionPhase(spec,e.state,e,.5),.56);
 assert.equal(selectMotion(MODEL_ROUTES.elf_shapeshifter,{...actor,currentForm:'ELF'},e.state,e),null);
 UnitAnimationEngine.clear();
});
