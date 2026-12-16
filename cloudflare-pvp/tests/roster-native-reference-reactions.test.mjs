import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {referenceWeapon} from '../../assets/actors/native/reference-battle-gear.mjs';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {selectMotion} from '../../js/roster-battle-routes.js';

test('reference reactions keep last hand-held gear in battle, not in original previews',()=>{
 for(const motion of ['Hurt','Dodge','Death'])for(const weapon of ['bow','sword']){
  assert.equal(referenceWeapon(motion,'none',weapon,true),weapon);
  assert.equal(referenceWeapon(motion,'none',weapon,false),'none');
 }
 assert.equal(referenceWeapon('Shot','bow','sword',true),'bow');
 assert.equal(referenceWeapon('Cast','none','bow',true),'none');
});
test('the two reference rigs bind only their tested reactions; weapon-dependent defenses remain unbound',()=>{
 for(const id of ['livia','reina']){
  const spec=NATIVE_ROUTES[id],unit={characterId:id,verticalMode:'GROUND'};
  for(const [state,clip] of [['DODGE','Dodge'],['HURT','Hurt'],['DEATH','Death'],['BLOCK',null],['PARRY',null]]){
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