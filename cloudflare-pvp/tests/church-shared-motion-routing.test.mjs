import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
function route(actorId,skill){
 const actor={id:actorId+'-fixture',characterId:actorId,verticalMode:'GROUND'};
 const event=UnitAnimationEngine.emitAction(actor,{id:'target',x:2,y:1},skill);
 return [event.state,selectMotion(MODEL_ROUTES[actorId],actor,event.state,event)];
}
test('templar charge attack has sword swing; rescue cannot borrow an attack clip',()=>{
 const base=SkillDatabase.get('templar_charge');
 assert.deepEqual(route('church_templar_hero',SkillDatabase.resolveVariant(base,'CHARGE_ASSAULT')),['ATTACK','Melee_2H_Attack_Slice']);
 assert.deepEqual(route('church_templar_hero',SkillDatabase.resolveVariant(base,'CHARGE_RESCUE')),['CAST','CT2_Templar_HolyGuard']);
 assert.deepEqual(route('church_templar_hero',SkillDatabase.get('templar_verdict')),['CAST','Melee_2H_Attack_Slice']);
 UnitAnimationEngine.clear();
});
test('saint targeted healing, purification and blessing share her approved staff spell gesture',()=>{
 for(const skill of ['saint_hero_heal','saint_hero_dispel','saint_hero_blessing'])assert.deepEqual(route('church_saint',SkillDatabase.get(skill)),['CAST','CT2_Elise_SaintHeroHeal']);
 assert.equal(route('church_saint',SkillDatabase.get('saint_judgement'))[1],'CT2_Saint_Judgement');
 assert.equal(route('church_saint',SkillDatabase.get('saint_sanctuary'))[1],'CT2_Saint_Sanctuary');
 UnitAnimationEngine.clear();
});
for(const [id,clip,weapon] of [['church_saint','CT2_Elise_SaintHeroHeal',/saint_staff/],['church_templar_hero','Melee_2H_Attack_Slice',/greatsword/]])test(`${id}: every variant includes the genuine animation and associated equipped weapon`,()=>{
 const p=new URL('../../assets/actors/pilot/',import.meta.url),files=readdirSync(p).filter(f=>f===id+'.glb'||f.startsWith(id+'-'));
 assert.equal(files.length,4);
 for(const f of files){
  const b=readFileSync(new URL(f,p)),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()),a=j.animations.find(a=>a.name===clip);
  assert.ok(j.nodes.some(x=>weapon.test(x.name)),f);
  assert.ok(a?.channels.some(c=>c.target.path==='rotation'&&j.accessors[a.samplers[c.sampler].input].count>1&&/arm|hand/i.test(j.nodes[c.target.node].name)),f);
 }
});
