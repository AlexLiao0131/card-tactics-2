import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {referenceWeapon} from '../../assets/actors/native/reference-battle-gear.mjs';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {selectMotion,isCommittedCombatMotion} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';

test('reference reactions keep last hand-held gear in battle, not in original previews',()=>{
 for(const motion of ['Hurt','Dodge','Death'])for(const weapon of ['bow','sword']){
  assert.equal(referenceWeapon(motion,'none',weapon,true),weapon);
  assert.equal(referenceWeapon(motion,'none',weapon,false),'none');
 }
 assert.equal(referenceWeapon('Shot','bow','sword',true),'bow');
 assert.equal(referenceWeapon('Cast','none','bow',true),'none');
});
test('the reference rigs bind their tested reactions; only Reina has the native sword parry',()=>{
 for(const id of ['livia','reina']){
  const spec=NATIVE_ROUTES[id],unit={characterId:id,verticalMode:'GROUND'};
  for(const [state,clip] of [['DODGE','Dodge'],['HURT','Hurt'],['DEATH','Death'],['BLOCK',null],['PARRY',id==='reina'?'Parry':null]]){
   assert.equal(selectMotion(spec,unit,state),clip,id);
  }
 }
});
test('both shipped motion GLBs actually include hit and death tracks for that rig',async()=>{
 for(const id of ['livia','reina']){
  const base=new URL('../../assets/actors/native/'+id+'/',import.meta.url);
  const {parseGLB,retarget}=await import(new URL('reference-model.js',base));
  const read=name=>{const bytes=readFileSync(new URL('reference-assets/'+name+'.glb',base));return parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));};
  const source=read('motion'),head=read('head'),rig=retarget(source,head);
  for(const [name,src] of [['Hurt','Hit_Chest'],['Death','Death01'],['Dodge',null]]){
   if(src)assert.ok(source.j.animations.some(a=>a.name===src),id);
   const last=rig.clips[name].duration;
   assert.ok(last>0);
   const a=rig.sample(name,last*.12).world,b=rig.sample(name,last*.83).world;
   for(const joint of ['pelvis','hand_l','hand_r']){
    const i=rig.tn.get(joint);
    assert.ok(a[i].p.every(Number.isFinite)&&b[i].p.every(Number.isFinite));
   }
   assert.notDeepEqual(a[rig.tn.get('pelvis')],b[rig.tn.get('pelvis')],id+' '+name);
  }
 }
});

test('Reina actual sword, counter and bow receipts select the matching native clips',()=>{
 const actor={id:'reina-fixture',characterId:'reina',visualId:'reina_default',verticalMode:'GROUND'};
 const target={id:'target',x:1,y:0};
 UnitAnimationEngine.clear();
 for(const [skillId,clip,role] of [['reina_blessed_slash','Slash','INITIATOR'],['reina_blessed_slash','Slash','COUNTER'],['reina_blessed_bow','Shot','INITIATOR']]){
  const skill=SkillDatabase.get(skillId);
  assert.ok(skill,skillId);
  const event=UnitAnimationEngine.emitAction(actor,target,skill,{role});
  assert.equal(event.state,'ATTACK');
  assert.equal(isCommittedCombatMotion(event.state,event),true);
  assert.equal(selectMotion(NATIVE_ROUTES.reina,actor,event.state,event),clip);
 }
 UnitAnimationEngine.drain();
 UnitAnimationEngine.emitOutcome(actor,'BLOCK',{defenseMethod:'PARRY'});
 const parry=UnitAnimationEngine.drain().find(e=>e.type==='UNIT_ANIMATION');
 assert.equal(parry.state,'PARRY');
 assert.equal(selectMotion(NATIVE_ROUTES.reina,actor,parry.state,parry),'Parry');
 UnitAnimationEngine.clear();
});
test('Reina shipped sword and parry clips move the correct hand and keep sword-specific gear',async()=>{
 const base=new URL('../../assets/actors/native/reina/',import.meta.url);
 const {parseGLB,retarget}=await import(new URL('reference-model.js',base));
 const read=name=>{const bytes=readFileSync(new URL('reference-assets/'+name+'.glb',base));return parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));};
 const source=read('motion'),rig=retarget(source,read('head'));
 assert.ok(source.j.animations.some(a=>a.name==='Sword_Attack'));
 for(const name of ['Slash','Parry']){
  const duration=rig.clips[name].duration,left=rig.tn.get('hand_l');
  const early=rig.sample(name,duration*.12).world[left].p,contact=rig.sample(name,duration*.51).world[left].p;
  assert.ok(duration>0&&early.every(Number.isFinite)&&contact.every(Number.isFinite),name);
  assert.notDeepEqual(early,contact,name);
  assert.equal(referenceWeapon(name,'sword','bow',true),'sword');
 }
});


test('Leon strike and line transit use his existing native poses with animation receipts',async()=>{
 const base=new URL('../../assets/actors/native/leon/lab/',import.meta.url);
 const {parseGLB,retarget}=await import(new URL('reference-model.js',base));
 const read=name=>{const bytes=readFileSync(new URL('reference-assets/'+name+'.glb',base));return parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));};
 const rig=retarget(read('motion'),read('head'));
 const actor={id:'leon-fixture',characterId:'leon',visualId:'leon_default',verticalMode:'GROUND'};
 UnitAnimationEngine.clear();
 for(const [skill,clip,detail] of [['leon_strike','Strike',{}],['lion_flash','LionFlash',{transitCommitted:true,path:[{x:0,y:0,z:0},{x:2,y:0,z:1}]}]]){
  const e=UnitAnimationEngine.emitAction(actor,{x:1,y:0},SkillDatabase.get(skill),detail);
  assert.equal(e.state,'ATTACK');
  assert.equal(selectMotion(NATIVE_ROUTES.leon,actor,'ATTACK',e),clip);
  if(detail.path)assert.deepEqual(e.path,detail.path);
  const duration=rig.clips[clip].duration;
  const wrist=rig.tn.get('hand_l');
  const a=rig.sample(clip,duration*.12).world[wrist].p,b=rig.sample(clip,duration*.53).world[wrist].p;
  assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));assert.notDeepEqual(a,b);
 }
 UnitAnimationEngine.clear();
});


test('Livia Ganfan initial and riposte events both use the actual black sword Slash clip',()=>{
 const actor={id:'livia-fixture',characterId:'livia',visualId:'livia_default',verticalMode:'GROUND'};
 const target={id:'target',x:1,y:0};
 UnitAnimationEngine.clear();
 for(const role of ['INITIATOR','GANFAN_FOLLOWUP']){
  const skill=SkillDatabase.get('ganfan');
  const e=UnitAnimationEngine.emitAction(actor,target,skill,{role});
  assert.equal(e.state,'ATTACK');
  assert.equal(isCommittedCombatMotion(e.state,e),true);
  assert.equal(selectMotion(NATIVE_ROUTES.livia,actor,e.state,e),'Slash');
  if(role==='GANFAN_FOLLOWUP')assert.equal(e.motion,'RIPOSTE');
 }
 const records=UnitAnimationEngine.drain();
 assert.equal(records.length,2);
 assert.ok(records[1].sequence>records[0].sequence);
 for(const suffix of ['integrated.glb','integrated-mobile512.glb','integrated-mobile512-rgba.glb']){
  const bytes=readFileSync(new URL('../../assets/actors/pilot/livia-'+suffix,import.meta.url));
  const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.ok(j.animations.some(a=>a.name==='Slash'&&a.channels.length>0),suffix);
 }
 UnitAnimationEngine.clear();
});
