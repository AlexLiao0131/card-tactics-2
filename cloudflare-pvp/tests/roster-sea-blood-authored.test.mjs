import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {MODEL_ROUTES,GROUND_GAIT,selectMotion} from '../../js/roster-battle-routes.js';
const mapping={
 sea_merfolk_spearman:{sea_trident_thrust:'Melee_2H_Attack_Stab',sea_trident_throw:'CT2_Trident_Throw'},
 nereia:{nereia_trident_thrust:'CT2_Trident_Thrust',nereia_trident_throw:'CT2_Trident_Throw',nereia_deep_drag:'CT2_Nereia_Whirlpool_Raise_Release',nereia_ocean_song:'Ranged_Magic_Raise',nereia_whirlpool:'CT2_Nereia_Whirlpool_Raise_Release',nereia_water_bullet:'Ranged_Magic_Spellcasting',nereia_tsunami:'Ranged_Magic_Spellcasting'},
 seraphina:{seraphina_rending_claw:'CT2_Seraphina_BloodRendingThrust',seraphina_blood_drain:'CT2_Seraphina_BloodRendingThrust',seraphina_blood_burst:'CT2_BloodBurst_Cast',seraphina_regeneration:'CT2_BloodRegen_Raise'},
 water_lurker:{water_tentacle:'TentacleReachCurl',claw:'TentacleReachCurl'}
};
const pilot=new URL('../../assets/actors/pilot/',import.meta.url);
for(const [actor,skills] of Object.entries(mapping)){
 const spec=MODEL_ROUTES[actor];
 test(actor+' official committed receipts select authored skills on land and in water',()=>{
  for(const [skillId,clip] of Object.entries(skills))for(const verticalMode of ['GROUND','SWIMMING','DIVING']){
   const unit={id:'a',characterId:actor,character:{id:actor},verticalMode,x:1,y:1};
   UnitAnimationEngine.clear();
   const skill=SkillDatabase.get(skillId);assert.ok(skill,skillId);
   const ev=UnitAnimationEngine.emitAction(unit,{id:'target',x:2,y:1},skill);
   assert.equal(selectMotion(spec,unit,ev.state,ev,GROUND_GAIT[actor]),clip);
  }
  UnitAnimationEngine.clear();
  // Existing water locomotion/terrain ownership remains intact.
  if(actor==='water_lurker'){
   assert.equal(selectMotion(spec,{verticalMode:'DIVING'},'WALK',{}),'Swim');
   assert.equal(selectMotion(spec,{aquaticStranded:true},'IDLE',{}),'Idle');
   assert.equal(selectMotion(spec,{aquaticStranded:true},'ATTACK',{skillId:'water_tentacle'}),null);
  }else{
   assert.equal(spec.proceduralHumanoidWater,true);
   assert.equal(selectMotion(spec,{verticalMode:'SWIMMING'},'WALK',{},GROUND_GAIT[actor]),null);
  }
 });
 test(actor+' every model variant has valid animated channels for all routes',()=>{
  const files=readdirSync(pilot).filter(f=>f===actor+'.glb'||(f.startsWith(actor+'-')&&f.endsWith('.glb')));
  assert.equal(files.length,actor==='water_lurker'?2:actor==='sea_merfolk_spearman'?3:4);
  for(const file of files){
   const b=readFileSync(new URL(file,pilot)),len=b.readUInt32LE(12);
   assert.equal(b.toString('ascii',0,4),'glTF');
   assert.equal(b.readUInt32LE(8),b.length);
   const j=JSON.parse(b.toString('utf8',20,20+len));
   for(const name of new Set(Object.values(skills))){
    const a=j.animations.find(x=>x.name===name);assert.ok(a,file+': '+name);
    assert.ok(a.channels.length>=25);
    for(const c of a.channels){
     const s=a.samplers[c.sampler],i=j.accessors[s.input],o=j.accessors[s.output];
     assert.ok(j.nodes[c.target.node]); assert.equal(i.type,'SCALAR');
     assert.equal(i.count,o.count); assert.ok(['VEC3','VEC4','SCALAR'].includes(o.type));
    }
   }
  }
 });
}
