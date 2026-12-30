import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {MODEL_ROUTES,resolveActor,selectMotion,sampleMotionPhase,isCommittedCombatMotion} from '../../js/roster-battle-routes.js';

const cases={
 avreshi:['avreshi_human','GROUND',{avreshi_tornado:'CT2_Avreshi_Moonfire_Cast',avreshi_lightning:'CT2_Avreshi_Moonfire_Cast',avreshi_rejuvenation:'CT2_Avreshi_Moonfire_Cast',avreshi_starfall:'CT2_Avreshi_Moonfire_Cast',avreshi_spear_throw:'CT2_Avreshi_SpearThrow'}],
 avreshi_cheetah:['avreshi_cheetah','GROUND',{avreshi_bite:'CT2_Cheetah_Bite',avreshi_claw:'CT2_Cheetah_Claw',avreshi_shred:'CT2_Cheetah_Shred',avreshi_swipe:'CT2_Cheetah_Swipe'}],
 avreshi_seal:['avreshi_seal','SWIMMING',{avreshi_press:'CT2_Seal_Press',avreshi_whirlpool:'CT2_Seal_Whirlpool'}],
 avreshi_raven:['avreshi_raven','FLYING',{avreshi_share_vision:'CT2_Raven_VisionCall'}],
 ancient_red_dragon:[null,'GROUND',{red_dragon_breath:'CT2_Dragon_Breath',red_dragon_aerial_breath:'CT2_Dragon_AerialBreath',red_dragon_claw:'CT2_Dragon_Claw',red_dragon_wing:'CT2_Dragon_WingBlast',red_dragon_tail:'CT2_Dragon_TailSweep'}],
 lava_stone_giant:[null,'GROUND',{lava_giant_quake:'CT2_Giant_Quake',lava_giant_toss:'CT2_Giant_Toss'}],
 ancient_treant:[null,'GROUND',{treant_root_snare:'CT2_Treant_RootSnare'}],
};
for(const [id,[visualId,verticalMode,skills]] of Object.entries(cases)){
 for(const [skillId,clip] of Object.entries(skills))test(id+' canonical receipt '+skillId,()=>{
  UnitAnimationEngine.clear();
  const charId=id.startsWith('avreshi')?'avreshi':id;
  const actor={id:'u',character:{id:charId},characterId:charId,visualId,verticalMode:skillId==='red_dragon_aerial_breath'?'FLYING':verticalMode,x:0,y:0};
  const skill=SkillDatabase.get(skillId);assert.ok(skill);
  const event=UnitAnimationEngine.emitAction(actor,{id:'target',x:1,y:1},skill);
  assert.ok(isCommittedCombatMotion(event.state,event));
  assert.equal(resolveActor(actor),id);
  assert.equal(selectMotion(MODEL_ROUTES[id],actor,event.state,event),clip);
  assert.equal(sampleMotionPhase(MODEL_ROUTES[id],event.state,event,.5),.5);
  UnitAnimationEngine.clear();
 });
}
const dir=new URL('../../assets/actors/pilot/',import.meta.url);
function read(file) {
 const b=readFileSync(new URL(file,dir)),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n));
 assert.equal(b.readUInt32LE(8),b.length);return [j,b.subarray(28+n)];
}
function values(j,b,i){
 const a=j.accessors[i],v=j.bufferViews[a.bufferView],dim={SCALAR:1,VEC3:3,VEC4:4}[a.type],off=(v.byteOffset||0)+(a.byteOffset||0);
 return Array.from({length:a.count},(_,k)=>Array.from({length:dim},(_,l)=>b.readFloatLE(off+k*(v.byteStride||4*dim)+4*l)));
}
for(const [id,[, ,skills]] of Object.entries(cases))test(id+' all GLB variants contain genuine finite changed tracks',()=>{
 const files=readdirSync(dir).filter(f=>f===id+'.glb'||f.startsWith(id+'-')&&f.endsWith('.glb'));
 assert.ok(files.length);
 for(const file of files){
  const [j,b]=read(file);
  for(const name of new Set(Object.values(skills))){
   const a=j.animations.find(m=>m.name===name);assert.ok(a,file+' '+name);
   const animated=new Set();
   for(const c of a.channels){
    const s=a.samplers[c.sampler],times=values(j,b,s.input).map(v=>v[0]),v=values(j,b,s.output);
    assert.ok(times.every((t,k)=>Number.isFinite(t)&&(k===0||t>times[k-1])),file+' '+name+' time');
    assert.ok(v.flat().every(Number.isFinite));assert.equal(v.length,times.length);
    if(c.target.path==='rotation'){
      assert.ok(v.every(q=>Math.abs(Math.hypot(...q)-1)<.015));
      if(v.some(q=>1-Math.abs(q.reduce((sum,x,i)=>sum+x*v[0][i],0))>.003))animated.add(j.nodes[c.target.node].name);
    }
   }
   assert.ok(animated.size>=2,file+' '+name+' lacks motion');
  }
 }
});
test('water and airborne skill motion cannot replace a grounded pose or bypass held objects',()=>{
 const event={type:'UNIT_ANIMATION',state:'ATTACK',sequence:1,skillId:'avreshi_press'};
 assert.equal(selectMotion(MODEL_ROUTES.avreshi_seal,{verticalMode:'GROUND'},'ATTACK',event),null);
 assert.equal(selectMotion(MODEL_ROUTES.avreshi_seal,{verticalMode:'DIVING'},'ATTACK',event),'CT2_Seal_Press');
 assert.equal(selectMotion(MODEL_ROUTES.ancient_red_dragon,{verticalMode:'GROUND'},'CAST',{...event,skillId:'red_dragon_aerial_breath'}),null);
 for(const skillId of ['red_dragon_breath','red_dragon_wing','red_dragon_tail','red_dragon_claw'])assert.equal(selectMotion(MODEL_ROUTES.ancient_red_dragon,{verticalMode:'FLYING'},'ATTACK',{...event,skillId}),null);
 assert.equal(selectMotion(MODEL_ROUTES.ancient_treant,{heldObjectType:'BOULDER'},'ATTACK',{...event,skillId:'treant_root_snare'}),null);
 assert.equal(selectMotion(MODEL_ROUTES.avreshi,{},'ATTACK',{...event,skillId:'avreshi_spear_throw'}),'CT2_Avreshi_SpearThrow');
 assert.equal(selectMotion(MODEL_ROUTES.lava_stone_giant,{},'ATTACK',{...event,skillId:'lava_giant_rock'}),null);
});

test('spear throw receipt schedules only visual contact after release without changing multi-hit contacts',()=>{
 UnitAnimationEngine.clear();
 const actor={id:'druid',character:{id:'avreshi'},characterId:'avreshi',visualId:'avreshi_human',verticalMode:'GROUND',x:0,y:0};
 const event=UnitAnimationEngine.emitAction(actor,{id:'target',x:3,y:0},SkillDatabase.get('avreshi_spear_throw'));
 assert.equal(event.presentationContactProgress,.9);
 assert.deepEqual(UnitAnimationEngine.contactLink(event),{afterSequence:event.sequence,afterProgress:.9});
 assert.equal(UnitAnimationEngine.contactLink(event,0,2).afterProgress,.25);
 const normal=UnitAnimationEngine.emitAction(actor,{id:'target',x:1,y:0},SkillDatabase.get('avreshi_spear_thrust'));
 assert.equal(UnitAnimationEngine.contactLink(normal).afterProgress,.5);
 UnitAnimationEngine.clear();
});
