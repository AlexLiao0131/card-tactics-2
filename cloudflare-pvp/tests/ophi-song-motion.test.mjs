import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {staticMotionReceipt,finalClipCount} from './mobile-static-motion-receipt.mjs';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {selectMotion,idleEffectMotion} from '../../js/roster-battle-routes.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {EffectEngine} from '../../js/effect-engine.js';
const rows=JSON.parse(readFileSync(new URL('../../handoff/elf_song_asset_report.json',import.meta.url)));
for(const r of rows)test(`${r.file}: dedicated chant body entry and seamless loop, unchanged model and actual carried bow`,()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/'+r.file,import.meta.url)),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 const staticReceipt=staticMotionReceipt(r.file,b,r.newSHA256);
 assert.equal(createHash('sha256').update(b).digest('hex'),staticReceipt?.sha256After??r.newSHA256);assert.equal(g.meshes.length,r.meshCount);assert.equal(g.skins.length,r.skinCount);assert.equal(g.materials.length,r.materialCount);assert.equal(g.textures.length,r.textureCount);assert.ok(r.delta<155000);
 const values=(i,k)=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView],w={SCALAR:1,VEC3:3,VEC4:4}[a.type],o=(v.byteOffset??0)+(a.byteOffset??0)+Math.min(k,a.count-1)*(v.byteStride??w*4);return Array.from({length:w},(_,j)=>bin.readFloatLE(o+j*4));};
 for(const record of r.clips){
  const a=g.animations.find(a=>a.name===record.name);assert.equal(a.channels.length,finalClipCount(staticReceipt,record.name,record.channels));
  const bow=a.channels.filter(c=>c.target.path==='scale'&&g.nodes[c.target.node].name.includes('Livia-ranger_bow'));
  assert.ok(bow.length>0&&bow.every(c=>values(a.samplers[c.sampler].output,0)[0]>0));
  assert.ok(a.channels.some(c=>/upperarm_r/.test(g.nodes[c.target.node].name)&&c.target.path==='rotation'&&g.accessors[a.samplers[c.sampler].input].count>2));
  assert.ok(a.channels.some(c=>/neck_01/.test(g.nodes[c.target.node].name)&&c.target.path==='rotation'&&g.accessors[a.samplers[c.sampler].input].count>2)||record.name.endsWith('Loop'));
  assert.ok(record.maxFootDrift<1e-6&&record.maxWristError<1e-5);
 }
 const start=r.clips.find(c=>c.name.endsWith('Start')),loop=r.clips.find(c=>c.name.endsWith('Loop'));
 const last=start.samples.at(-1),first=loop.samples[0],end=loop.samples.at(-1);
 assert.ok(Math.hypot(...last.hand.map((v,i)=>v-first.hand[i]))<1e-7);
 assert.ok(Math.hypot(...first.hand.map((v,i)=>v-end.hand[i]))<1e-7);
 assert.ok(first.hand[2]<-.15&&start.samples[0].hand[2]>.25,'actual hand moves to front of the torso, not the quiver');
});
test('only official ongoing healing-channel state sustains chant; movement/attack/expiry stop the idle loop',()=>{
 const u={id:'ophi-song-fixture',characterId:'ophi',character:{id:'ophi',attributes:{},combat:{}},verticalMode:'GROUND',alive:true,effects:[]},spec=NATIVE_ROUTES.ophi,skill=SkillDatabase.get('ophi_healing_song');
 assert.equal(selectMotion(spec,u,'IDLE'),'Idle');const e=UnitAnimationEngine.emitAction(u,u,skill);
 assert.equal(selectMotion(spec,u,e.state,e),'CT2_Ophi_SongStart');
 const effect=EffectEngine.apply({source:u,target:u,effect:skill.channel});assert.equal(effect.applied,true);
 assert.equal(idleEffectMotion(spec,u).clip,'CT2_Ophi_SongLoop');assert.equal(selectMotion(spec,u,'IDLE'),'CT2_Ophi_SongLoop');
 assert.equal(selectMotion(spec,u,'ATTACK',{skillId:'ophi_elven_shot'}),'Shot');
 assert.equal(selectMotion(spec,u,'WALK',{kind:'UNIT'},spec.gait),'Walk');
 assert.equal(selectMotion(spec,{...u,verticalMode:'DIVING'},'IDLE'),null);
 EffectEngine.interruptChannel(u,'ACTION');assert.equal(selectMotion(spec,u,'IDLE'),'Idle');
 const expired={...u,effects:[{...skill.channel,remaining:0}]};assert.equal(selectMotion(spec,expired,'IDLE'),'Idle');
 UnitAnimationEngine.clear();
});

test('continued channel begins its seamless loop at entry, resets on interruption, and never uses a fake source-only song',async()=>{
 const {idleEffectLoopPhase}=await import('../../js/roster-battle-routes.js');
 const {nativeBattleRoute}=await import('../../js/roster-native-factories.js');
 const marker={},rule=NATIVE_ROUTES.ophi.idleEffects[0],clip=rule.clip;
 assert.equal(idleEffectLoopPhase(rule,clip,marker,9793),0);
 assert.equal(idleEffectLoopPhase(rule,clip,marker,10893),.5);
 assert.equal(idleEffectLoopPhase(rule,clip,marker,11993),0);
 assert.equal(idleEffectLoopPhase(null,'Walk',marker,12000),null);
 assert.equal(idleEffectLoopPhase(rule,clip,marker,12017),0);
 assert.equal(nativeBattleRoute('ophi',false).skills.ophi_healing_song,undefined);
 assert.deepEqual(nativeBattleRoute('ophi',false).idleEffects,[]);
 assert.equal(nativeBattleRoute('ophi',true).skills.ophi_healing_song,'CT2_Ophi_SongStart');
});
