import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_ROUTES,resolveActor,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const rows=JSON.parse(readFileSync(new URL('../../handoff/elf_human_claw_asset_report.json',import.meta.url)));
function mul(a,b){const[x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z];}
const rot=(q,p)=>mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3),add=(a,b)=>a.map((v,i)=>v+b[i]),sc=(a,b)=>a.map((v,i)=>v*b[i]),subtract=(a,b)=>a.map((v,i)=>v-b[i]),unit=a=>a.map(x=>x/Math.hypot(...a)),dist=(a,b)=>Math.hypot(...subtract(a,b));
for(const r of rows)test(`${r.file}: original 65 bones, true open hooked finger sweep, planted feet and real palm contact`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+r.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 assert.equal(createHash('sha256').update(b).digest('hex'),r.newSHA256);assert.equal(g.skins[0].joints.length,65);assert.ok(r.delta<31000);
 const clip=g.animations.find(a=>a.name==='CT2_Elf_HumanClaw');assert.equal(clip.channels.length,66);
 const ids=new Map(g.skins[0].joints.map(i=>[g.nodes[i].name,i])),parents=new Map(g.nodes.flatMap((n,i)=>(n.children||[]).map(c=>[c,i])));
 function values(i,k){const a=g.accessors[i],v=g.bufferViews[a.bufferView],w={SCALAR:1,VEC3:3,VEC4:4}[a.type],off=(v.byteOffset??0)+(a.byteOffset??0)+Math.min(k,a.count-1)*(v.byteStride??w*4);return Array.from({length:w},(_,j)=>bin.readFloatLE(off+j*4));}
 function sample(frame){
  const pose=new Map(clip.channels.map(c=>{const s=clip.samplers[c.sampler],ac=g.accessors[s.output];return [c.target.node+'-'+c.target.path,values(s.output,ac.count===2&&frame<50?0:frame)];}));
  const world=i=>{
   if(i==null)return {p:[0,0,0],q:[0,0,0,1],s:[1,1,1]};
   const n=g.nodes[i],p=world(parents.get(i)),get=(k,d)=>pose.get(i+'-'+k)??n[k]??d;
   return {p:add(p.p,rot(p.q,sc(p.s,get('translation',[0,0,0])))),q:mul(p.q,get('rotation',[0,0,0,1])),s:sc(p.s,get('scale',[1,1,1]))};
  };
  return id=>world(ids.get(id)).p;
 }
 const rest=sample(0),hit=sample(27),end=sample(50);
 assert.ok(dist(hit('hand_r'),r.contact.hand)<1e-5);
 assert.ok(dist(rest('hand_r'),hit('hand_r'))>.45);
 for(const k of ['foot_l','foot_r'])assert.ok(dist(rest(k),hit(k))<1e-5&&dist(rest(k),end(k))<1e-5);
 for(const f of ['index','middle','ring','pinky']){
  const a=hit(f+'_01_r'),b=hit(f+'_02_r'),c=hit(f+'_03_r'),u=unit(subtract(b,a)),v=unit(subtract(c,b));
  const bend=Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0))))*180/Math.PI;
  assert.ok(bend>25&&bend<29);
 }
 assert.ok(dist(hit('index_04_leaf_r'),hit('pinky_04_leaf_r'))>.04);
 assert.ok(r.contact.frontTip[2]-r.rest.frontTip[2]>.3);
 assert.ok(dist(rest('hand_r'),end('hand_r'))<1e-5);
});
test('human claw and bear maul select separate genuine clips; no punch and no cross-form borrowing',()=>{
 const actor={id:'elf-human',characterId:'elf_shapeshifter',currentForm:'ELF',verticalMode:'GROUND'};
 const event=UnitAnimationEngine.emitAction(actor,{x:2,y:1},SkillDatabase.get('claw')),spec=MODEL_ROUTES[resolveActor(actor)];
 assert.equal(selectMotion(spec,actor,event.state,event),'CT2_Elf_HumanClaw');assert.equal(sampleMotionPhase(spec,event.state,event,.5),.54);
 const bear={...actor,currentForm:'BEAR'};
 assert.notEqual(selectMotion(MODEL_ROUTES[resolveActor(bear)],bear,event.state,event),'CT2_Elf_HumanClaw');
 assert.equal(selectMotion(spec,actor,'ATTACK',{...event,skillId:'elf_bear_maul'}),null);
 UnitAnimationEngine.clear();
});
