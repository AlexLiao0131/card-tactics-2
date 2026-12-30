import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {SKILLS} from '../../js/skill-database.js';
import {UnitAnimationEngine as A} from '../../js/unit-animation-engine.js';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {HolyVolleyVfx} from '../../js/holy-volley-vfx.js';
import '../../js/visual-database.js';

const skills={
 "demon_imp": [
  "demon_ember_bolt",
  "demon_imp_hex"
 ],
 "viola": [
  "viola_hellfire",
  "viola_firestorm",
  "viola_soul_harvest",
  "viola_weakness_curse",
  "viola_blood_curse",
  "viola_slow_curse"
 ],
 "angel_archer_hero": [
  "angel_holy_arrow_rain",
  "angel_hymn"
 ],
 "velsa": [
  "velsa_arcane_bolt",
  "velsa_existence_breakdown"
 ],
 "cassandra": [
  "cassandra_frost"
 ],
 "alchemist": [
  "alchemist_staff_strike",
  "alchemy_mana_stone",
  "alchemy_poison_potion",
  "alchemy_explosion",
  "alchemy_world_transmutation"
 ]
};
const contact={
 demon_imp:[.52,.71],viola:[.5,.41,.4,.33,.33,.33],angel_archer_hero:[.15,.26],
 velsa:[.57,.57],cassandra:[.48],alchemist:[10/64,10/64,.5,.5,.5]
};
const root=new URL('../../assets/actors/pilot/',import.meta.url);
for(const [id,ids] of Object.entries(skills)){
 const spec=MODEL_ROUTES[id];
 const unit={id:'actor',characterId:id,verticalMode:id==='angel_archer_hero'?'FLYING':'GROUND'};
 for(const [i,skill] of ids.entries())test(skill+' maps one real action and preserves the contact ledger',()=>{
  A.clear();
  const ev=A.emitAction(unit,{id:'target',x:2,y:0},SKILLS[skill]);
  assert.equal(ev.state,skill==='angel_holy_arrow_rain'?'ATTACK':'CAST');
  assert.deepEqual(A.contactLink(ev),{afterSequence:ev.sequence,afterProgress:.5});
  assert.equal(selectMotion(spec,unit,ev.state,ev),spec.skills[skill]);
  assert.equal(selectMotion(spec,{...unit,heldObjectType:'STONE'},ev.state,ev),null);
  const phases=[0,.5,1].map(p=>sampleMotionPhase(spec,ev.state,ev,p));
  assert.equal(phases[1],contact[id][i]);
  assert.ok(phases[0]<phases[1]&&phases[1]<phases[2]);
 });
 test(id+' animated targets exist on every variant',()=>{
  const files=readdirSync(root).filter(f=>f===id+'.glb'||f.startsWith(id+'-')&&f.endsWith('.glb'));
  assert.ok(files.includes(id+'.glb')&&files.includes(id+'-mobile512-rgba.glb'));
  for(const file of files){
   const b=readFileSync(new URL(file,root)),end=20+b.readUInt32LE(12);
   const j=JSON.parse(b.subarray(20,end));
   for(const name of new Set(ids.map(k=>spec.skills[k]))){
    const c=j.animations.find(a=>a.name===name);
    assert.ok(c?.channels.length&&name!==spec.idle,file+' '+name);
    assert.ok(c.channels.some(h=>/hand|arm/i.test(j.nodes[h.target.node].name)&&j.accessors[c.samplers[h.sampler].output].count>1));
   }
   if(id==='alchemist'){
    assert.ok(j.animations.reduce((n,c)=>n+c.channels.length,0)<=207);
    assert.ok(j.animations.reduce((n,c)=>n+c.samplers.reduce((t,s)=>t+j.accessors[s.output].count,0),0)<=20424);
    const clip=j.animations.find(a=>a.name===spec.skillVariantMotions.alchemy_poison_potion.THROW.clip);
    const flask=clip.channels.find(h=>h.target.path==='scale'&&j.nodes[h.target.node].name.includes('flask'));
    const acc=j.accessors[clip.samplers[flask.sampler].output];
    const scale=i=>b.readFloatLE(end+8+j.bufferViews[acc.bufferView].byteOffset+12*i);
    assert.deepEqual([0,10,20,32,44,49,54,64].map(scale),[0,0,0,0,0,1,0,0]);
   }
  }
 });
}
test('volley charges at the active grip and retains the legacy fallback',()=>{
 const spec=MODEL_ROUTES.angel_archer_hero;
 const cast={entry:{kind:'FIGURE',figureParts:{bow:{getAbsolutePosition:()=>({x:0,y:1,z:2,clone:()=>1})}},
  rosterPilot:{spec,status:'loaded',show:true,integratedBowSocket:()=>({x:1,y:2,z:3,clone:()=>2})}}};
 assert.equal(HolyVolleyVfx.prototype.getBowPosition(cast),2);
 cast.entry.rosterPilot.show=false;
 assert.equal(HolyVolleyVfx.prototype.getBowPosition(cast),1);
 assert.ok(Math.abs(sampleMotionPhase(spec,'ATTACK',{skillId:'angel_holy_arrow_rain'},280/410)-.22)<.001);
 const prior={x:4,y:5,z:6,clone:()=>3},now={x:7,y:8,z:9,clone:()=>4};
 cast.sequence=77;cast.entry.rosterPilot.bowReleaseSample={sequence:77,contacts:[{point:prior}]};
 assert.equal(HolyVolleyVfx.prototype.getReleasePosition(cast,now),3);
 cast.entry.rosterPilot.bowReleaseSample.sequence=78;
 assert.equal(HolyVolleyVfx.prototype.getReleasePosition(cast,now),4);
});


test('poison coating retains flask preparation while the accepted THROW variant uses its own contact',()=>{
 const spec=MODEL_ROUTES.alchemist,unit={id:'chemist',characterId:'alchemist',verticalMode:'GROUND'};
 for(const variant of ['COAT','THROW']){
  const ev=A.emitAction(unit,{id:'target',x:1,y:0},SKILLS.alchemy_poison_potion,{alchemyVariant:variant});
  assert.equal(selectMotion(spec,unit,ev.state,ev),variant==='COAT'?'CT2_Merlian_PrepareFlask':'CT2_Merlian_CastAndThrow');
  assert.equal(sampleMotionPhase(spec,ev.state,ev,.5),variant==='COAT'?.5:54/64);
 }
});
