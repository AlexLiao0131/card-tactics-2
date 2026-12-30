import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
const rows=JSON.parse(readFileSync(new URL('../../handoff/templar_spell_asset_report.json',import.meta.url)));
const mul=(a,b)=>{const[x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z]};
const rot=(q,p)=>mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3),add=(a,b)=>a.map((v,i)=>v+b[i]),sc=(a,b)=>a.map((v,i)=>v*b[i]),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
for(const r of rows)test(`${r.file}: sword grip is unchanged; free palm casts, feet remain planted`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+r.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 assert.equal(createHash('sha256').update(b).digest('hex'),r.newSHA256);assert.equal(g.skins[0].joints.length,65);assert.ok(r.delta<47000);
 const ids=new Map(g.skins[0].joints.map(i=>[g.nodes[i].name,i]));ids.set('gear-broad',g.nodes.findIndex(n=>n.name==='gear-broad'));
 const parents=new Map(g.nodes.flatMap((n,i)=>(n.children||[]).map(c=>[c,i])));assert.equal(parents.get(ids.get('gear-broad')),ids.get('hand_r'));
 for(const record of r.clips){
  const clip=g.animations.find(a=>a.name===record.name);
  function values(i,k){const ac=g.accessors[i],v=g.bufferViews[ac.bufferView],w={SCALAR:1,VEC3:3,VEC4:4}[ac.type],o=(v.byteOffset??0)+(ac.byteOffset??0)+Math.min(k,ac.count-1)*(v.byteStride??w*4);return Array.from({length:w},(_,j)=>bin.readFloatLE(o+j*4));}
  function sample(frame){
   const pose=new Map(clip.channels.map(c=>{const s=clip.samplers[c.sampler],ac=g.accessors[s.output];return[c.target.node+'-'+c.target.path,values(s.output,ac.count===2&&frame<50?0:frame)];}));
   const world=i=>{if(i==null)return{p:[0,0,0],q:[0,0,0,1],s:[1,1,1]};const n=g.nodes[i],par=world(parents.get(i)),get=(k,d)=>pose.get(i+'-'+k)??n[k]??d;return{p:add(par.p,rot(par.q,sc(par.s,get('translation',[0,0,0])))),q:mul(par.q,get('rotation',[0,0,0,1])),s:sc(par.s,get('scale',[1,1,1]))};};
   return id=>world(ids.get(id));
  }
  const rest=sample(0),hit=sample(27),end=sample(50),grip=dist(rest('hand_r').p,rest('gear-broad').p);
  assert.ok(dist(hit('hand_l').p,record.contact.hand)<1e-5);
  assert.ok(hit('hand_l').p[2]-rest('hand_l').p[2]>.13);
  const gear=hit('gear-broad'),blade=add(gear.p,rot(gear.q,sc(gear.s,[0,1.44,0])));
  assert.ok(dist(blade,record.contact.bladeTip)<1e-4);
  for(let i=0;i<=50;i++){
   const p=sample(i),q=p('gear-broad').q;
   assert.ok(Math.abs(dist(p('hand_r').p,p('gear-broad').p)-grip)<1e-5);
   assert.ok(rot(q,[0,1,0])[1]>.96);
   for(const k of ['foot_l','foot_r'])assert.ok(dist(rest(k).p,p(k).p)<1e-5);
  }
  assert.ok(dist(rest('hand_l').p,end('hand_l').p)<1e-5);
 }
});
test('attack and rescue charge variants use distinct real body actions without changing the shared skill ID',()=>{
 const u={id:'templar-hero',characterId:'church_templar_hero',verticalMode:'GROUND'},spec=MODEL_ROUTES.church_templar_hero;
 const base=SkillDatabase.get('templar_charge');
 for(const [variant,clip,state,phase] of [['CHARGE_ASSAULT','Melee_2H_Attack_Slice','ATTACK',.5],['CHARGE_RESCUE','CT2_Templar_HolyGuard','CAST',.54]]){
  const e=UnitAnimationEngine.emitAction(u,{x:2,y:1},SkillDatabase.resolveVariant(base,variant));assert.equal(e.state,state);assert.equal(selectMotion(spec,u,e.state,e),clip);assert.equal(sampleMotionPhase(spec,e.state,e,.5),phase);
 }
 for(const [id,clip] of [['templar_holy_shield','CT2_Templar_HolyGuard'],['templar_healing','CT2_Templar_Blessing']]){
  const e=UnitAnimationEngine.emitAction(u,{x:2,y:1},SkillDatabase.get(id));assert.equal(selectMotion(spec,u,e.state,e),clip);
 }
 const t={id:'templar',characterId:'church_templar',verticalMode:'GROUND'},e=UnitAnimationEngine.emitAction(t,{x:2,y:1},SkillDatabase.get('church_holy_bolt'));
 assert.equal(selectMotion(MODEL_ROUTES.church_templar,t,e.state,e),'CT2_Templar_HolyBolt');
 UnitAnimationEngine.clear();
});
