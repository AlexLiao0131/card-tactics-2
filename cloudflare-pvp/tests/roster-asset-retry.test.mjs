import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

async function run(name,scriptOutcomes,assetOutcomes){
 globalThis.location={pathname:'/card-tactics-2/index.html',search:''};
 let scripts=0,loads=0;
 globalThis.document={createElement:()=>({}),head:{append(script){
  const ok=scriptOutcomes[scripts++]??true;
  queueMicrotask(()=>ok?script.onload():script.onerror());
 }}};
 const box={getTotalVertices:()=>12,isEnabled:()=>true,computeWorldMatrix(){},isVisible:true,name:'body'};
 const asset={instantiateModelsToScene(rename){
  return {rootNodes:[{}],animationGroups:['Idle_Loop','Walk_Loop','CT2_Safiya_SwordDance_ThreeBeat','VeilFlourish'].map(name=>({name:rename(name),stop(){}})),dispose(){}};
 },dispose(){}};
 globalThis.BABYLON={TransformNode:class{
  constructor(){this.scaling={setAll(){}}}
  getChildMeshes(){return [box]}
  setEnabled(){}
  dispose(){}
 },Mesh:{MinMax:()=>({min:{y:0},max:{y:1.7}})},SceneLoader:{async LoadAssetContainerAsync(){
  const next=assetOutcomes[loads++];
  if(next!=null){
   if(next==='malformed')throw Error('Invalid GLB');
   const error=Error('Unable to load');error.innerError={request:{status:next}};throw error;
  }
  return asset;
 }}};
 const {RosterRenderPilot}=await import('../../js/roster-render-pilot.js?case='+name);
 let onDispose;
 const entries=new Map(),pilot=new RosterRenderPilot({entries,scene:{onDisposeObservable:{add(f){onDispose=f;}}}});
 function add(id){
  const unit={id,characterId:'safiya'};
  const entry={lastUnit:unit,meshes:[box],height:1.7};
  entries.set(id,entry);pilot.create(entry,unit);return entry;
 }
 return {add,entries,pilot,onDispose,stats:()=>({scripts,loads})};
}
async function until(entry,status,max=3000){
 const end=Date.now()+max;
 while(entry.rosterPilot.status!==status&&Date.now()<end)await wait(10);
 assert.equal(entry.rosterPilot.status,status,entry.rosterPilot.error);
}
test('two visible units recover from temporary loader and asset failures, sharing requests',async()=>{
 const h=await run('transient',[false,true],[503,null]);
 const a=h.add('a'),b=h.add('b');
 await until(a,'retry_wait');
 assert.equal(h.pilot.cache.has('safiya'),false);
 await until(a,'loaded');
 await until(b,'loaded');
 assert.deepEqual(h.stats(),{scripts:2,loads:2});
 assert.equal(a.rosterPilot.cacheRec,b.rosterPilot.cacheRec);
 h.onDispose();
});
test('missing structural assets do not retry, and removed units do not retry or revive',async()=>{
 const h=await run('removed',[false,true],[404]);
 const cancelled=h.add('removed');
 await until(cancelled,'retry_wait');
 h.pilot.drop(cancelled);h.entries.delete('removed');
 const surviving=h.add('surviving');
 await until(surviving,'fallback');
 await wait(550);
 assert.equal(cancelled.rosterPilot.disposed,true);
 assert.equal(surviving.rosterPilot.retryTimer,undefined);
 assert.deepEqual(h.stats(),{scripts:2,loads:1});
 h.onDispose();
});
test('a repeated network error stops after three requests',async()=>{
 const h=await run('bounded',[true],[503,503,503,503]);
 const a=h.add('a');
 await until(a,'fallback');
 assert.equal(a.rosterPilot.retryTimer,undefined);
 assert.deepEqual(h.stats(),{scripts:1,loads:3});
 h.onDispose();
});