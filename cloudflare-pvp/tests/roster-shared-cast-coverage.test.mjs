import test from 'node:test';
import assert from 'node:assert/strict';
import {openSync, readSync, closeSync, readdirSync} from 'node:fs';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase,isCommittedCombatMotion} from '../../js/roster-battle-routes.js';

const cases=[
 ['alchemist','alchemy_power_potion','CT2_Merlian_PrepareFlask'],
 ['alchemist','alchemy_swiftness_potion','CT2_Merlian_PrepareFlask'],
 ['alchemist','alchemy_hard_shell_potion','CT2_Merlian_PrepareFlask'],
 ['cassandra','cassandra_fire_burst','CT2_Cassandra_MagicBolt'],
 ['cassandra','cassandra_dissolve','CT2_Cassandra_MagicBolt'],
 ['church_bishop','church_bishop_dispel','Ranged_Magic_Raise'],
 ['nereia','nereia_water_bullet','Ranged_Magic_Spellcasting'],
 ['nereia','nereia_tsunami','Ranged_Magic_Spellcasting'],
];
for(const [actorId,skillId,clip] of cases)test(`${actorId}: committed single cast selects ${skillId} animation`,()=>{
 UnitAnimationEngine.clear();
 const actor={id:'cast-fixture',character:{id:actorId},characterId:actorId,verticalMode:'GROUND',x:0,y:0};
 const skill=SkillDatabase.get(skillId);
 assert.ok(skill);
 const event=UnitAnimationEngine.emitAction(actor,{id:'target',x:2,y:0},skill);
 assert.equal(event.state,'CAST');
 assert.equal(event.hitCount,1);
 assert.equal(isCommittedCombatMotion(event.state,event),true);
 const spec=MODEL_ROUTES[actorId];
 assert.equal(selectMotion(spec,actor,event.state,event),clip);
 assert.equal(sampleMotionPhase(spec,event.state,event,0),0);
 assert.equal(sampleMotionPhase(spec,event.state,event,1),1);
 let old=-1;
 for(let i=0;i<=20;i++){const p=sampleMotionPhase(spec,event.state,event,i/20);assert.ok(p>=old);old=p;}
 UnitAnimationEngine.clear();
});
const pilot=new URL('../../assets/actors/pilot/',import.meta.url);
function glbJson(file){
 const fd=openSync(new URL(file,pilot),'r');
 try{const header=Buffer.alloc(20);assert.equal(readSync(fd,header,0,20,0),20);
 assert.equal(header.toString('ascii',0,4),'glTF');assert.equal(header.toString('ascii',16,20),'JSON');
 const b=Buffer.alloc(header.readUInt32LE(12));assert.equal(readSync(fd,b,0,b.length,20),b.length);
 return JSON.parse(b.toString('utf8').trim());}finally{closeSync(fd);}
}
for(const [actor,clip] of new Map(cases.map(([a,_,c])=>[a,c])))test(`${actor}: desktop, compressed and both mobile GLBs include animated ${clip} tracks`,()=>{
 const files=readdirSync(pilot).filter(f=>f===actor+'.glb'||(f.startsWith(actor+'-')&&f.endsWith('.glb')));
 assert.equal(files.length,4);
 for(const file of files){
  const j=glbJson(file),a=j.animations.find(x=>x.name===clip);
  assert.ok(a,file);assert.ok(a.channels.length>0,file);
  assert.ok(a.channels.some(c=>['rotation','translation'].includes(c.target.path)&&j.accessors[a.samplers[c.sampler].input].count>1),file);
 }
});
test('stone and enemy poison throw use their dedicated segments instead of the basic potion clip',()=>{
 for(const [actor,id] of [['alchemist','alchemy_poison_potion'],['alchemist','alchemy_mana_stone']]){
  const unit={characterId:actor,verticalMode:'GROUND'};
  assert.equal(selectMotion(MODEL_ROUTES[actor],unit,'CAST',{type:'UNIT_ANIMATION',sequence:1,skillId:id,...(id==='alchemy_poison_potion'?{alchemyVariant:'THROW'}:{})}),'CT2_Merlian_CastAndThrow');
 }
 assert.equal(MODEL_ROUTES.nereia.skills.nereia_whirlpool,'CT2_Nereia_Whirlpool_Raise_Release');
});
