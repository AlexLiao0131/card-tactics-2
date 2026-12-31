import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {UnitRenderer} from '../../js/unit-renderer.js';

function fixture(mobile) {
 const scene={animationGroups:[],meshes:[],morphTargetManagers:[]};
 const owner=Object.assign(Object.create(UnitRenderer.prototype),{
  scene,entries:new Map(),meshes:new Map(),formMorphs:new Map(),figureBuildStats:{entriesDisposed:0},
  animationQueues:new Map(),activeAnimations:new Map(),hideGroundMarker(){},restoreHeldBoulder(){}
 });
 const pilot=owner.rosterPilot=new RosterRenderPilot(owner);
 Object.assign(pilot,{enabled:true,mobileFogCache:mobile,graphicsProfile:{id:mobile?'performance':'high'}});
 return {owner,pilot,scene};
}

function manager(scene,targets) {
 const m={numTargets:targets.length,getTarget:i=>targets[i],dispose(){
  const i=scene.morphTargetManagers.indexOf(m);
  assert.notEqual(i,-1,'no double disposal');
  scene.morphTargetManagers.splice(i,1);
 }};
 scene.morphTargetManagers.push(m);
 return m;
}

// Read the shipped track counts. Stand-ins model references, not GPU resources.
function tracks(stem){
 const data=readFileSync(new URL('../../assets/actors/pilot/'+stem+'.glb',import.meta.url));
 const glb=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
 const nodes=glb.nodes.map(()=>({}));
 return glb.animations.map(a=>({targetedAnimations:a.channels.map(c=>({target:nodes[c.target.node]}))}));
}

test('retiring morphs preserves exact mesh and animation owners without flattening unrelated tracks',t=>{
 const {pilot,scene}=fixture(true);
 scene.animationGroups=tracks('reina-integrated-mobile512-rgba');
 const channels=scene.animationGroups.reduce((n,g)=>n+g.targetedAnimations.length,0);
 assert.ok(channels>0);
 let flattened=0;
 scene.animationGroups.flatMap=function(...args){
  const out=Array.prototype.flatMap.apply(this,args);
  flattened+=out.length;
  return out;
 };
 const linked={},bound=manager(scene,[{}]),animated=manager(scene,[{},linked]),other=manager(scene,[linked]);
 const unrelated=manager(scene,[{}]);
 scene.meshes.push({morphTargetManager:bound});
 scene.animationGroups.push({targetedAnimations:[{target:linked}]});
 const start=performance.now();
 for(let round=0;round<30;round++){
  const orphan=manager(scene,[{}]);
  pilot.drop({rosterPilot:{ownedMorphs:[orphan,animated,other,bound]}});
  assert.deepEqual(scene.morphTargetManagers,[bound,animated,other,unrelated]);
 }
 t.diagnostic(JSON.stringify({rounds:30,channels,flattened,ms:performance.now()-start}));
 scene.meshes.length=0;
 scene.animationGroups.pop();
 pilot.drop({rosterPilot:{ownedMorphs:[bound,animated,other]}});
 assert.deepEqual(scene.morphTargetManagers,[unrelated]);
 assert.equal(flattened,0,'no full-scene target arrays during retirement');
});

for(const mobile of [true,false])test('30 deployment, summon, fog and death cycles '+(mobile?'mobile':'desktop'),async t=>{
 const prev=globalThis.document;
 globalThis.document={createElement:()=>({}),head:{append:s=>queueMicrotask(()=>s.onload())}};
 t.after(()=>{if(prev===undefined)delete globalThis.document;else globalThis.document=prev;});
 const {pilot,owner,scene}=fixture(mobile);
 const counts={templates:0,released:0,instances:0,dropped:0,stopped:0,peak:0};
 pilot.loadRosterAsset=async()=>{
  counts.templates++;
  const template={live:true,dispose(){assert.ok(this.live);this.live=false;counts.released++;}};
  return template;
 };
 async function deploy(id){
  const rec=pilot.assetRecord('demon_imp');
  rec.users++;rec.fogIdleAt=null;
  const asset=await rec.promise;
  assert.ok(asset.live);
  counts.instances++;
  const group={stop(){counts.stopped++;}};
  scene.animationGroups.push(group);
  owner.entries.set(id,{rosterPilot:{id:'demon_imp',cacheRec:rec,active:group,
   imported:{dispose(){assert.ok(asset.live);counts.dropped++;scene.animationGroups.splice(scene.animationGroups.indexOf(group),1);}}}});
  counts.peak=Math.max(counts.peak,pilot.cache.size);
  return rec;
 }
 for(let n=0;n<30;n++){
  const first=await deploy('actor');
  assert.equal(await deploy('summon'),first);
  owner.retireInvisibleEntries(new Set(['actor']));
  assert.equal(first.users,1);
  assert.equal(await deploy('summon'),first);
  owner.retireInvisibleEntries(new Set());
  await Promise.resolve();
  assert.equal(pilot.cache.size,mobile?0:1);
  const returned=await deploy('actor');
  assert.equal(returned===first,!mobile);
  owner.animationQueues.set('actor',[{state:'DEATH'}]);
  owner.retireInvisibleEntries(new Set());
  assert.equal(returned.users,1);
  owner.disposeEntry('actor',{retireTemplate:true});
  await Promise.resolve();
  assert.equal(pilot.cache.size+owner.entries.size+owner.animationQueues.size+scene.animationGroups.length,0);
  assert.equal(counts.templates,counts.released);
 }
 t.diagnostic(JSON.stringify(counts));
 assert.equal(counts.templates,mobile?60:30);
 assert.equal(counts.instances,120);
 assert.equal(counts.instances,counts.dropped);
 assert.equal(counts.instances,counts.stopped);
 assert.equal(counts.peak,1);
});
