import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {staticMotionReceipt,finalClipCount} from './mobile-static-motion-receipt.mjs';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
const rows=JSON.parse(readFileSync(new URL('../../handoff/native_support_motion_asset_report.json',import.meta.url)));
const song=JSON.parse(readFileSync(new URL('../../handoff/elf_song_asset_report.json',import.meta.url)));
for(const r of rows)test(`${r.file}: verified native clip source keys, preserved budget and actual carried bow`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+r.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 const next=song.find(x=>x.file===r.file);if(next)assert.equal(next.oldSHA256,r.newSHA256);
 const staticReceipt=staticMotionReceipt(r.file,b,next?.newSHA256??r.newSHA256);
 assert.equal(createHash('sha256').update(b).digest('hex'),staticReceipt?.sha256After??next?.newSHA256??r.newSHA256);
 assert.equal(g.meshes.length,r.meshCount);assert.equal(g.skins.length,r.skinCount);assert.equal(g.materials.length,r.materialCount);assert.equal(g.textures.length,r.textureCount);assert.ok(r.delta<170000);
 const weights=i=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView],off=(v.byteOffset??0)+(a.byteOffset??0);return Array.from({length:a.count},(_,k)=>bin.readFloatLE(off+k*4));};
 for(const clip of r.clips){
  assert.ok(clip.maxSampleError<1e-6);
  const a=g.animations.find(a=>a.name===clip.name);assert.equal(a.channels.length,finalClipCount(staticReceipt,clip.name,clip.channels));
  const string=a.channels.find(c=>c.target.path==='weights'&&g.nodes[c.target.node].name.endsWith('Livia-bow-string'));
  assert.ok(string);assert.ok(weights(a.samplers[string.sampler].output).every(x=>x===0));
  const bow=a.channels.filter(c=>c.target.path==='scale'&&g.nodes[c.target.node].name.includes('Livia-ranger_bow'));
  assert.ok(bow.length>0);
  assert.ok(bow.every(c=>{const ac=g.accessors[a.samplers[c.sampler].output];const v=g.bufferViews[ac.bufferView],at=(v.byteOffset??0)+(ac.byteOffset??0);return bin.readFloatLE(at)>0;}));
  assert.ok(a.channels.some(c=>c.target.path==='rotation'&&/upperarm_[rl]/.test(g.nodes[c.target.node].name)&&g.accessors[a.samplers[c.sampler].input].count>2));
 }
});
function event(id,skill,detail={}){
 const actor={id:id+'-fixture',characterId:id,verticalMode:'GROUND',x:2,y:1,z:0,facing:'E'};
 return [actor,UnitAnimationEngine.emitAction(actor,{id:'target',x:3,y:1},SkillDatabase.get(skill),detail)];
}
test('Ophi committed basic backstep fires original shot from measured socket; only actual move jumps backwards',()=>{
 const [actor,e]=event('ophi','ophi_backstep_shot',{backstepLanding:{x:1,y:1,z:0}});
 const spec=NATIVE_ROUTES.ophi;
 assert.equal(selectMotion(spec,actor,e.state,e),'Shot');assert.equal(sampleMotionPhase(spec,e.state,e,.5),.63);assert.ok(spec.bowRelease.skillIds.includes(e.skillId));
 assert.equal(selectMotion(spec,actor,'WALK',{kind:'BACKSTEP',path:[{x:2,y:1},{x:1,y:1}]}),'CT2_Ophi_BackstepJump');
 assert.equal(selectMotion(spec,actor,'WALK',{kind:'UNIT'},spec.gait),'Walk');
 UnitAnimationEngine.clear();
});
test('native explicit shared spell casts bind for nature attack/entangle and Reina command auras; singing remains distinct',()=>{
 for(const [id,skill,clip] of [['ophi','ophi_forest_wrath','Cast'],['ophi','ophi_forest_entangle','Cast'],['reina','reina_supply','CT2_Reina_CommandAura'],['reina','reina_sentries','CT2_Reina_CommandAura']]){
  const [u,e]=event(id,skill);assert.equal(selectMotion(NATIVE_ROUTES[id],u,e.state,e),clip);
 }
 const [u,e]=event('ophi','ophi_healing_song');assert.equal(selectMotion(NATIVE_ROUTES.ophi,u,e.state,e),'CT2_Ophi_SongStart');
 UnitAnimationEngine.clear();
});

test('debug original reference rig uses its real source names while integrated play preserves verified baked aliases',async()=>{
 const {nativeBattleRoute}=await import('../../js/roster-native-factories.js');
 const {MOTION_PREVIEWS:ophi}=await import('../../assets/actors/native/ophi-v2/lab/reference-model.js');
 const {MOTION_PREVIEWS:reina}=await import('../../assets/actors/native/reina/reference-model.js');
 const expected=[['ophi','walkClips','BACKSTEP','CT2_Ophi_BackstepJump','Jump',ophi],['reina','skills','reina_supply','CT2_Reina_CommandAura','CastTwo',reina]];
 for(const [id,group,key,baked,source,options] of expected){
  assert.equal(nativeBattleRoute(id,true)[group][key],baked);
  assert.equal(nativeBattleRoute(id,false)[group][key],source);
  assert.ok(options[source]?.duration>0);
 }
 assert.equal(nativeBattleRoute('colin',false).skills.colin_shield_bash,undefined);
 assert.equal(nativeBattleRoute('colin',true).skills.colin_shield_bash,'TowerShield');
 assert.equal(nativeBattleRoute('livia',false).skills.ganfan,'Slash');
});
