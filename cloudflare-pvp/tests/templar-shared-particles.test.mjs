import test from 'node:test';
import {HolyRitualVfx} from '../../js/holy-ritual-vfx.js';
import {VfxDatabase} from '../../js/vfx-database.js';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';

for(const [characterId,skillId] of [['church_templar_hero','templar_healing'],['church_templar_hero','templar_holy_shield']]){
 test(skillId+' canonical cast starts one shared target burst',()=>{
 let g=createOpeningGame({decks:[Array(20).fill('imperial_archer_card'),Array(20).fill('imperial_swordsman_card')],serverSeed:777});
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 const spawn=(id,char,index)=>withCanonicalEngines(g,e=>{
  const u=e.unitRuntime.create({id,team:'P',characterId:char,x:p[index].x,y:p[index].y,map:g.battlefield.map,cores:g.battlefield.cores});
  const {_runtimeMap,...stored}=u;
  stored.acted=stored.moved=stored.waited=false;g.units.push(stored);return stored;
 });
 const a=spawn('caster',characterId,0),b=spawn('target','church_apprentice',1);
 b.hp-=40; const before={hp:b.hp,mp:a.mana},beforeSnapshot=projectCanonicalRendererSnapshot(g,0,1);
 const out=experimentalTacticalCore.reduce(g,{type:'CAST_EFFECT_SKILL',unitId:a.id,targetId:skillId.endsWith("shield")?a.id:b.id,skillId},{seat:0,revision:1});
 assert.equal(out.accepted,true);
 const afterSnapshot=projectCanonicalRendererSnapshot(g,0,2),after={hp:b.hp,mp:a.mana};
 assert.ok(after.mp<before.mp);
 if(skillId.endsWith('shield'))assert.ok(a.effects.some(e=>e.id==='HOLY_SHIELD'));
 else assert.equal(after.hp-before.hp,40);
 const receipt=afterSnapshot.presentation.battleEvents.find(e=>e.skillId===skillId&&e.type==='UNIT_ANIMATION');
 assert.equal(receipt.state,'CAST');
 const shield=skillId.endsWith('shield');
 assert.equal(receipt.targetId,shield?a.id:b.id);
 assert.equal(before.mp-after.mp,shield?20:22);
 const role=VfxDatabase.roleFor('holy-ritual',skillId);
 const point={},starts=[],shape=()=>({rotation:{},scaling:{setAll(){}}});
 const renderer=Object.assign(Object.create(HolyRitualVfx.prototype),{
  particles:{available:true,prepare:r=>assert.equal(r.atlas.id,'holy-bless-v1'),
   start:(recipe,target)=>{starts.push({recipe,target});return {};},advance(){}},
  createEffect:()=>({root:{position:{copyFrom(){}}},to:point}),ring:shape,orb:shape
 });
 const original=structuredClone(receipt);
 const fx=renderer.addCast(role,receipt,afterSnapshot,0);
 renderer.updateEffect(fx,0,0);assert.equal(starts.length,0);
 renderer.updateEffect(fx,200,.25);renderer.updateEffect(fx,500,.6);
 assert.equal(starts.length,1);assert.equal(starts[0].target,point);
 assert.deepEqual(receipt,original);
 });
}

test('Templar healing and shield share one atlas with disjoint exact frame ranges',()=>{
 const a=VfxDatabase.particleRecipe('holy-ritual','templar_healing'),b=VfxDatabase.particleRecipe('holy-ritual','templar_holy_shield');
 assert.equal(a.atlas.id,b.atlas.id);
 assert.deepEqual([a.atlas.firstFrame,a.atlas.frames,b.atlas.firstFrame,b.atlas.frames],[0,22,38,26]);
});

test('one bounded decoded source survives switching, releases only after manager disposal and closes on scene exit',async()=>{
 const old={BABYLON:globalThis.BABYLON,fetch:globalThis.fetch,createImageBitmap:globalThis.createImageBitmap};
 const {SharedMagicParticlePool}=await import('../../js/hero-combat-vfx-common.js');
 let resident=0,peak=0,requests=0,uploads=0,closed=0;
 const bitmap={width:2048,height:2048,close(){closed++;}};
 globalThis.fetch=async()=>{requests++;return {ok:true,blob:async()=>({})}};
 globalThis.createImageBitmap=async()=>bitmap;
 globalThis.BABYLON={Engine:{ALPHA_ADD:1},ParticleSystem:class{},Sprite:class{},
  SpriteManager:class{constructor(name,url){resident++;peak=Math.max(peak,resident);this.url=url;this.texture={isReady:()=>true};}
    dispose(){assert.equal(closed,0,'decoded source stays alive until GPU manager disposes');resident--;}},
  Texture:class{static TRILINEAR_SAMPLINGMODE=3;constructor(url,scene,noMip,invert,sampling,onLoad,onError,buffer){assert.equal(noMip,true);assert.equal(invert,false);assert.equal(buffer,bitmap);uploads++;}}
 };
 try{
  const pool=new SharedMagicParticlePool({},{}),holy=VfxDatabase.particleRecipe('holy-ritual','templar_healing'),fire=VfxDatabase.explosionRecipe();
  pool.syncDecodedSource(holy);pool.prepare(holy);pool.syncDecodedSource(holy);
  await new Promise(r=>setImmediate(r));
  assert.equal(requests,1);assert.equal(pool.diagnostics().decodedBytes,16*1024*1024);
  pool.prepare(fire);pool.prepare(holy);
  assert.equal(uploads,1);assert.equal(peak,1);assert.equal(resident,1);
  pool.syncDecodedSource(null);assert.equal(closed,0,'resident upload still owns restore buffer');
  pool.prepare(fire);assert.equal(closed,1);assert.equal(pool.diagnostics().decodedBytes,0);
  // The remaining fire manager does not own the bitmap.
  pool.atlas.manager.dispose=()=>resident--;
  pool.dispose();assert.equal(resident,0);
 }finally{Object.assign(globalThis,old);}
});

test('decoded preload failure is not retried every snapshot and stale async results close after disposal',async()=>{
 const old={BABYLON:globalThis.BABYLON,fetch:globalThis.fetch,createImageBitmap:globalThis.createImageBitmap};
 const {SharedMagicParticlePool}=await import('../../js/hero-combat-vfx-common.js');
 let requests=0,closed=0,resolve;
 globalThis.BABYLON={ParticleSystem:class{}};
 const holy=VfxDatabase.particleRecipe('holy-ritual','templar_healing');
 try{
  globalThis.fetch=async()=>{requests++;throw Error('offline')};
  globalThis.createImageBitmap=()=>{throw Error('unexpected decode')};
  const pool=new SharedMagicParticlePool({},{});
  pool.syncDecodedSource(holy);await new Promise(r=>setImmediate(r));pool.syncDecodedSource(holy);
  assert.equal(requests,1);assert.equal(pool.diagnostics().decodedBytes,0);
  pool.syncDecodedSource(null);
  globalThis.fetch=async()=>{requests++;return {ok:true,blob:async()=>({})}};
  globalThis.createImageBitmap=()=>new Promise(r=>{resolve=r;});
  pool.syncDecodedSource(holy);await new Promise(r=>setImmediate(r));assert.equal(requests,2);
  pool.dispose();resolve({width:2048,height:2048,close(){closed++;}});
  await new Promise(r=>setImmediate(r));assert.equal(closed,1);assert.equal(pool.diagnostics().decodedBytes,0);
 }finally{Object.assign(globalThis,old);}
});
